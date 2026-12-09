import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { LmChatNexosAi } from '../../nodes/LmChatNexosAi/LmChatNexosAi.node';
import { makeSupplyContext } from './fake-context';
import { BASE_URL, installMockNexos, VALID_KEY } from './mock-nexos';
import type { MockNexos } from './mock-nexos';

/** The few LangChain chat-model members these tests use (avoids importing @langchain/* in a community node). */
interface AiMessage {
	content: unknown;
	tool_calls?: Array<{ name: string; args: Record<string, unknown> }>;
	usage_metadata?: { input_tokens: number; output_tokens: number; total_tokens: number };
	concat(other: AiMessage): AiMessage;
}
interface ChatModel {
	invoke(input: string): Promise<AiMessage>;
	stream(input: string): Promise<AsyncIterable<AiMessage>>;
	bindTools(tools: object[]): ChatModel;
}

/**
 * Drives the real node through the real @n8n/ai-node-sdk `supplyModel` -> HTTP path against an in-process
 * mock of the nexos.ai Gateway API (global fetch is stubbed), and asserts on the requests it receives.
 */
describe('LmChatNexosAi against a mock nexos.ai Gateway', () => {
	let nexos: MockNexos;

	beforeAll(() => {
		nexos = installMockNexos();
	});
	afterAll(() => {
		nexos.restore();
	});
	beforeEach(() => {
		nexos.requests.length = 0;
		nexos.setScenario('text');
	});

	async function supply(
		params: { model: string; options?: Record<string, unknown> },
		credentials: Record<string, unknown> = { apiKey: VALID_KEY, url: BASE_URL },
	) {
		const { ctx, tracing } = makeSupplyContext({ credentials, params });
		const { response } = await new LmChatNexosAi().supplyData.call(ctx, 0);
		return { model: response as unknown as ChatModel, tracing };
	}

	const chatRequests = () => nexos.requests.filter((r) => r.path === '/v1/chat/completions');

	it('completes a chat request: bearer auth, model id with spaces, messages, correct URL', async () => {
		const { model } = await supply({ model: 'GPT 5.6 Sol' });

		const result = await model.invoke('Say hi');

		expect(result.content).toBe('Hello from nexos');
		const [req] = chatRequests();
		expect(req.method).toBe('POST');
		expect(req.headers.get('authorization')).toBe(`Bearer ${VALID_KEY}`);
		expect(req.body).toMatchObject({
			model: 'GPT 5.6 Sol',
			messages: [{ role: 'user', content: 'Say hi' }],
		});
	});

	it('sends no sampling/optional parameters when the user added no options', async () => {
		const { model } = await supply({ model: 'GPT 5.6 Sol' });
		await model.invoke('hi');

		const body = chatRequests()[0].body!;
		for (const key of [
			'temperature',
			'top_p',
			'frequency_penalty',
			'presence_penalty',
			'max_tokens',
			'max_completion_tokens',
			'reasoning_effort',
			'verbosity',
			'response_format',
		]) {
			expect(body, `unexpected "${key}" in request`).not.toHaveProperty(key);
		}
	});

	it('forwards explicit options with the right wire names', async () => {
		const { model } = await supply({
			model: 'GPT 5.6 Sol',
			options: {
				temperature: 0.3,
				topP: 0.9,
				frequencyPenalty: 0.5,
				presencePenalty: -0.5,
				maxTokens: 128,
				reasoningEffort: 'xhigh',
				verbosity: 'low',
				responseFormat: 'json_object',
			},
		});
		await model.invoke('respond with json');

		expect(chatRequests()[0].body).toMatchObject({
			temperature: 0.3,
			top_p: 0.9,
			frequency_penalty: 0.5,
			presence_penalty: -0.5,
			max_completion_tokens: 128,
			reasoning_effort: 'xhigh',
			verbosity: 'low',
			response_format: { type: 'json_object' },
		});
	});

	it('treats maxTokens = -1 (UI default) as "no limit"', async () => {
		const { model } = await supply({ model: 'GPT 5.6 Sol', options: { maxTokens: -1 } });
		await model.invoke('hi');
		const body = chatRequests()[0].body!;
		expect(body).not.toHaveProperty('max_tokens');
		expect(body).not.toHaveProperty('max_completion_tokens');
	});

	it('streams tokens', async () => {
		const { model } = await supply({ model: 'Claude Sonnet 5' });

		const parts: string[] = [];
		for await (const chunk of await model.stream('hi')) parts.push(String(chunk.content));

		expect(parts.join('')).toBe('Hello from nexos');
		expect(chatRequests()[0].body).toMatchObject({ stream: true });
	});

	it('reports token usage', async () => {
		const { model } = await supply({ model: 'GPT 5.6 Sol' });
		const result = await model.invoke('hi');
		expect(result.usage_metadata).toMatchObject({
			input_tokens: 7,
			output_tokens: 3,
			total_tokens: 10,
		});
	});

	it('records the call with n8n tracing (input and output data)', async () => {
		const { model, tracing } = await supply({ model: 'GPT 5.6 Sol' });
		await model.invoke('hi');
		expect(tracing.addInputData).toHaveBeenCalled();
		expect(tracing.addOutputData).toHaveBeenCalled();
	});

	it('supports tool calling (agent use case)', async () => {
		nexos.setScenario('tool-call');
		const { model } = await supply({ model: 'GPT 5.6 Sol' });

		const withTools = model.bindTools([
			{
				name: 'get_weather',
				description: 'Weather lookup',
				schema: { type: 'object', properties: { city: { type: 'string' } } },
			},
		]);
		const result = await withTools.invoke('Weather in Vilnius?');

		expect(chatRequests()[0].body).toMatchObject({
			tools: [{ type: 'function', function: { name: 'get_weather' } }],
		});
		expect(result.tool_calls).toEqual([
			expect.objectContaining({ name: 'get_weather', args: { city: 'Vilnius' } }),
		]);
	});

	// KNOWN LIMITATION: a tool that takes no parameters can come back with `arguments: ""` instead of
	// `"{}"`. @n8n/ai-node-sdk's `supplyModel` has no fetch hook, and the model is rebuilt on bindTools(),
	// so patching the instance does not survive. `it.fails` documents this: when it starts failing
	// (the SDK now handles it), delete the marker and keep the assertion.
	it.fails(
		'non-streaming: a tool call with empty-string arguments is NOT normalised (SDK limitation)',
		async () => {
			nexos.setScenario('tool-call-empty-args');
			const { model } = await supply({ model: 'GPT 5.6 Sol' });
			const withTools = model.bindTools([
				{
					name: 'get_time',
					description: 'Current time',
					schema: { type: 'object', properties: {} },
				},
			]);

			const result = await withTools.invoke('What time is it?');

			expect(result.tool_calls?.[0]).toMatchObject({ name: 'get_time', args: {} });
		},
	);

	it('copes with empty-string tool arguments when streaming too', async () => {
		nexos.setScenario('tool-call-empty-args');
		const { model } = await supply({ model: 'GPT 5.6 Sol' });
		const withTools = model.bindTools([
			{ name: 'get_time', description: 'Current time', schema: { type: 'object', properties: {} } },
		]);

		let merged: AiMessage | undefined;
		for await (const chunk of await withTools.stream('What time is it?')) {
			merged = merged ? merged.concat(chunk) : chunk;
		}

		expect(merged?.tool_calls?.[0]).toMatchObject({ name: 'get_time', args: {} });
	});

	it('uses the credential base URL and normalises trailing slashes', async () => {
		const { model } = await supply(
			{ model: 'GPT 5.6 Sol' },
			{ apiKey: VALID_KEY, url: `${BASE_URL}/` },
		);
		await model.invoke('hi');
		expect(chatRequests()).toHaveLength(1);
	});

	it('surfaces nexos API errors (unknown model -> 404) instead of hanging', async () => {
		const { model } = await supply({ model: 'does-not-exist', options: { maxRetries: 0 } });
		await expect(model.invoke('hi')).rejects.toThrow(/could not be found|not found|404/i);
	});

	it('surfaces auth failures (401) with a wrong key', async () => {
		const { model } = await supply(
			{ model: 'GPT 5.6 Sol', options: { maxRetries: 0 } },
			{ apiKey: 'wrong', url: BASE_URL },
		);
		await expect(model.invoke('hi')).rejects.toThrow(/authorization failed|401|invalid api key/i);
	});

	it('surfaces nexos 400s for unsupported params (explicit temperature on a reasoning model)', async () => {
		const { model } = await supply({
			model: 'o-reasoner',
			options: { temperature: 0.7, maxRetries: 0 },
		});
		await expect(model.invoke('hi')).rejects.toThrow(/bad request|temperature|400/i);
	});

	it('succeeds on the same reasoning model when the user adds no temperature', async () => {
		const { model } = await supply({ model: 'o-reasoner', options: { reasoningEffort: 'high' } });
		await expect(model.invoke('hi')).resolves.toBeTruthy();
		expect(chatRequests()[0].body).toMatchObject({ reasoning_effort: 'high' });
	});
});
