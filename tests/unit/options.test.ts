import { describe, expect, it } from 'vitest';

import {
	buildModelConfig,
	DEFAULT_BASE_URL,
	DEFAULT_MAX_RETRIES,
	DEFAULT_TIMEOUT_MS,
} from '../../nodes/LmChatNexosAi/options';

const creds = { apiKey: 'sk-test', url: 'https://api.nexos.ai/v1' };

describe('buildModelConfig', () => {
	it('builds a Gateway config with only the required fields by default', () => {
		const config = buildModelConfig(creds, 'GPT 5.6 Sol');
		expect(config).toEqual({
			type: 'openai',
			baseUrl: 'https://api.nexos.ai/v1',
			apiKey: 'sk-test',
			model: 'GPT 5.6 Sol',
			temperature: undefined,
			topP: undefined,
			frequencyPenalty: undefined,
			presencePenalty: undefined,
			verbosity: undefined,
			timeout: DEFAULT_TIMEOUT_MS,
			maxRetries: DEFAULT_MAX_RETRIES,
			additionalParams: undefined,
		});
	});

	it('never injects sampling params the user did not add (nexos 400s on unsupported ones)', () => {
		const config = buildModelConfig(creds, 'm', {});
		expect(config.temperature).toBeUndefined();
		expect(config.topP).toBeUndefined();
		expect(config.frequencyPenalty).toBeUndefined();
		expect(config.presencePenalty).toBeUndefined();
	});

	it('forwards explicit sampling options, including zero values', () => {
		const config = buildModelConfig(creds, 'm', {
			temperature: 0,
			topP: 0.5,
			frequencyPenalty: -1,
			presencePenalty: 0,
			timeout: 1000,
			maxRetries: 0,
		});
		expect(config).toMatchObject({
			temperature: 0,
			topP: 0.5,
			frequencyPenalty: -1,
			presencePenalty: 0,
			timeout: 1000,
			maxRetries: 0,
		});
	});

	it.each([
		[-1, undefined],
		[0, undefined],
		[256, { max_completion_tokens: 256 }],
	])('maps maxTokens=%s to additionalParams=%j', (maxTokens, expected) => {
		const config = buildModelConfig(creds, 'm', { maxTokens });
		expect(config.additionalParams).toEqual(expected);
		expect(config.maxTokens).toBeUndefined();
		expect(config.maxCompletionTokens).toBeUndefined();
	});

	it('sends nexos-native fields through additionalParams (request body)', () => {
		const config = buildModelConfig(creds, 'm', {
			reasoningEffort: 'xhigh',
			responseFormat: 'json_object',
			maxTokens: 64,
		});
		expect(config.additionalParams).toEqual({
			reasoning_effort: 'xhigh',
			response_format: { type: 'json_object' },
			max_completion_tokens: 64,
		});
	});

	it('uses the SDK typed slot for verbosity', () => {
		expect(buildModelConfig(creds, 'm', { verbosity: 'low' }).verbosity).toBe('low');
	});

	it.each([undefined, '', '   '])('falls back to the default base URL for %j', (url) => {
		expect(buildModelConfig({ apiKey: 'k', url }, 'm').baseUrl).toBe(DEFAULT_BASE_URL);
	});

	it('strips trailing slashes from a custom base URL', () => {
		expect(buildModelConfig({ apiKey: 'k', url: 'https://gw.example.com/v1//' }, 'm').baseUrl).toBe(
			'https://gw.example.com/v1',
		);
	});
});
