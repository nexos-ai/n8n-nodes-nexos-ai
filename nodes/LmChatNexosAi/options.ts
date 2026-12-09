import type { OpenAiModel } from '@n8n/ai-node-sdk';

export const DEFAULT_BASE_URL = 'https://api.nexos.ai/v1';
export const DEFAULT_TIMEOUT_MS = 360000;
export const DEFAULT_MAX_RETRIES = 2;

export type ReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface NexosCredentials {
	apiKey: string;
	url?: string;
}

/** Shape of the node's "Options" collection. Every field is optional: only what the user adds is sent. */
export interface NexosChatModelOptions {
	reasoningEffort?: ReasoningEffort;
	verbosity?: 'low' | 'medium' | 'high';
	frequencyPenalty?: number;
	maxTokens?: number;
	responseFormat?: 'text' | 'json_object';
	presencePenalty?: number;
	temperature?: number;
	timeout?: number;
	maxRetries?: number;
	topP?: number;
}

/**
 * Translates node parameters into the SDK's model config for the nexos.ai Gateway.
 *
 * The Gateway speaks the OpenAI chat-completions protocol, which is what the SDK's `openai` config
 * targets, so the request body is built in that protocol's field names.
 *
 * Sampling parameters are forwarded only when the user explicitly added them: the Gateway rejects
 * parameters a model does not support (e.g. `temperature` on reasoning models) with a 400.
 *
 * Fields the SDK has no suitable typed slot for go through `additionalParams`, which is merged verbatim
 * into the request body: `reasoning_effort` (the typed slot lacks `xhigh`/`max`), `response_format`, and
 * `max_completion_tokens` (the Gateway deprecates `max_tokens` in favour of `max_completion_tokens`).
 */
export function buildModelConfig(
	credentials: NexosCredentials,
	modelName: string,
	options: NexosChatModelOptions = {},
): OpenAiModel {
	const additionalParams: Record<string, unknown> = {};
	if (options.reasoningEffort) additionalParams.reasoning_effort = options.reasoningEffort;
	if (options.responseFormat) additionalParams.response_format = { type: options.responseFormat };
	// -1 (the UI default) means "no limit"
	if (options.maxTokens !== undefined && options.maxTokens > 0) {
		additionalParams.max_completion_tokens = options.maxTokens;
	}

	return {
		type: 'openai',
		baseUrl: normalizeBaseUrl(credentials.url),
		apiKey: credentials.apiKey,
		model: modelName,
		temperature: options.temperature,
		topP: options.topP,
		frequencyPenalty: options.frequencyPenalty,
		presencePenalty: options.presencePenalty,
		verbosity: options.verbosity,
		timeout: options.timeout ?? DEFAULT_TIMEOUT_MS,
		maxRetries: options.maxRetries ?? DEFAULT_MAX_RETRIES,
		additionalParams: Object.keys(additionalParams).length > 0 ? additionalParams : undefined,
	};
}

function normalizeBaseUrl(url: string | undefined): string {
	const trimmed = (url ?? '').trim().replace(/\/+$/, '');
	return trimmed === '' ? DEFAULT_BASE_URL : trimmed;
}
