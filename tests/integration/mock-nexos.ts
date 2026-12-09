import { vi } from 'vitest';

export const BASE_URL = 'https://nexos.test/v1';
export const VALID_KEY = 'nexos-test-key';

export const MODELS = [
	{ id: 'GPT 5.6 Sol', object: 'model', owned_by: 'openai' },
	{ id: 'Claude Sonnet 5', object: 'model', owned_by: 'anthropic' },
	{ id: 'Gemini Pro', object: 'model', owned_by: 'google' },
];

export interface ChatBody {
	model?: string;
	stream?: boolean;
	temperature?: number;
	[key: string]: unknown;
}

export interface RecordedRequest {
	method: string;
	path: string;
	headers: Headers;
	body: ChatBody | undefined;
}

export type Scenario = 'text' | 'tool-call' | 'tool-call-empty-args';

export interface MockNexos {
	requests: RecordedRequest[];
	setScenario(scenario: Scenario): void;
	restore(): void;
}

/**
 * In-process imitation of the nexos.ai Gateway API (/v1/models and /v1/chat/completions, JSON + SSE).
 * It replaces globalThis.fetch, which is what @n8n/ai-node-sdk's `aiClientFetch` ultimately calls, so
 * the real node -> supplyModel -> LangChain -> OpenAI client code path runs unchanged.
 */
export function installMockNexos(): MockNexos {
	const requests: RecordedRequest[] = [];
	let scenario: Scenario = 'text';

	vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
		const url = new URL(input instanceof Request ? input.url : input.toString());
		const method = (
			init?.method ?? (input instanceof Request ? input.method : 'GET')
		).toUpperCase();
		const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : {}));
		const rawBody = typeof init?.body === 'string' ? init.body : undefined;
		const body = rawBody ? (JSON.parse(rawBody) as ChatBody) : undefined;
		requests.push({ method, path: url.pathname, headers, body });
		return respond(method, url.pathname, headers, body, scenario);
	});

	return {
		requests,
		setScenario: (s) => {
			scenario = s;
		},
		restore: () => vi.unstubAllGlobals(),
	};
}

function json(status: number, payload: unknown): Response {
	return new Response(JSON.stringify(payload), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

function respond(
	method: string,
	path: string,
	headers: Headers,
	body: ChatBody | undefined,
	scenario: Scenario,
): Response {
	if (headers.get('authorization') !== `Bearer ${VALID_KEY}`) {
		return json(401, { error: { message: 'Invalid API key', code: 'invalid_api_key' } });
	}

	if (method === 'GET' && path === '/v1/models') {
		return json(200, { object: 'list', data: MODELS, total: MODELS.length });
	}

	if (method === 'POST' && path === '/v1/chat/completions') {
		// nexos rejects sampling params that a model does not support instead of ignoring them
		if (body?.model === 'o-reasoner' && body.temperature !== undefined) {
			return json(400, {
				error: { message: "Unsupported parameter: 'temperature'", code: 'unsupported_parameter' },
			});
		}
		if (body?.model !== 'o-reasoner' && !MODELS.some((m) => m.id === body?.model)) {
			return json(404, { error: { message: `Model '${body?.model}' not found` } });
		}
		return body?.stream ? sse(body, scenario) : json(200, completion(body, scenario));
	}

	return json(404, { error: { message: `No route ${method} ${path}` } });
}

function toolCalls(scenario: Scenario) {
	if (scenario === 'text') return undefined;
	return [
		{
			id: 'call_1',
			type: 'function',
			function: {
				name: scenario === 'tool-call' ? 'get_weather' : 'get_time',
				arguments: scenario === 'tool-call' ? '{"city":"Vilnius"}' : '',
			},
		},
	];
}

function completion(body: ChatBody | undefined, scenario: Scenario) {
	const tool_calls = toolCalls(scenario);
	return {
		id: 'chatcmpl-1',
		object: 'chat.completion',
		created: 1,
		model: body?.model,
		choices: [
			{
				index: 0,
				finish_reason: tool_calls ? 'tool_calls' : 'stop',
				message: {
					role: 'assistant',
					content: tool_calls ? null : 'Hello from nexos',
					...(tool_calls ? { tool_calls } : {}),
				},
			},
		],
		usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 },
	};
}

function sse(body: ChatBody, scenario: Scenario): Response {
	const events: string[] = [];
	const chunk = (delta: object, finish_reason: string | null = null) =>
		events.push(
			JSON.stringify({
				id: 'chatcmpl-1',
				object: 'chat.completion.chunk',
				created: 1,
				model: body.model,
				choices: [{ index: 0, delta, finish_reason }],
			}),
		);

	if (scenario === 'text') {
		chunk({ role: 'assistant', content: '' });
		for (const part of ['Hello', ' from', ' nexos']) chunk({ content: part });
		chunk({}, 'stop');
	} else {
		const [call] = toolCalls(scenario) ?? [];
		chunk({ role: 'assistant', content: null, tool_calls: [{ index: 0, ...call }] });
		chunk({}, 'tool_calls');
	}
	events.push(
		JSON.stringify({
			id: 'chatcmpl-1',
			object: 'chat.completion.chunk',
			created: 1,
			model: body.model,
			choices: [],
			usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 },
		}),
	);

	const payload = events.map((e) => `data: ${e}\n\n`).join('') + 'data: [DONE]\n\n';
	return new Response(payload, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
