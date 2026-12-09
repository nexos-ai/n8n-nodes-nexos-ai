import { NodeConnectionTypes } from 'n8n-workflow';
import type { INodeProperties } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { LmChatNexosAi } from '../../nodes/LmChatNexosAi/LmChatNexosAi.node';

const { description } = new LmChatNexosAi();
const prop = (name: string) =>
	description.properties.find((p) => p.name === name) as INodeProperties;
const option = (name: string) =>
	(prop('options').options as INodeProperties[]).find((o) => o.name === name) as INodeProperties;

describe('LmChatNexosAi description', () => {
	it('is a sub-node supplying a language model', () => {
		expect(description.name).toBe('lmChatNexosAi');
		expect(description.displayName).toBe('nexos.ai Chat Model');
		expect(description.inputs).toEqual([]);
		expect(description.outputs).toEqual([NodeConnectionTypes.AiLanguageModel]);
		expect(description.outputNames).toEqual(['Model']);
	});

	it('is listed under AI > Language Models > Chat Models', () => {
		expect(description.codex).toMatchObject({
			categories: ['AI'],
			subcategories: {
				AI: ['Language Models', 'Root Nodes'],
				'Language Models': ['Chat Models (Recommended)'],
			},
		});
	});

	it('requires the nexosAiApi credential', () => {
		expect(description.credentials).toEqual([{ name: 'nexosAiApi', required: true }]);
	});

	it('resolves routing requests against the credential base URL', () => {
		expect(description.requestDefaults).toMatchObject({
			ignoreHttpStatusErrors: true,
			baseURL: '={{ $credentials?.url }}',
		});
	});

	it('loads the model list from GET /models and maps data[].id to options', () => {
		const model = prop('model');
		expect(model.type).toBe('options');
		const routing = model.typeOptions?.loadOptions?.routing;
		expect(routing?.request).toEqual({ method: 'GET', url: '/models' });
		expect(routing?.output?.postReceive).toEqual([
			{ type: 'rootProperty', properties: { property: 'data' } },
			{
				type: 'setKeyValue',
				properties: { name: '={{$responseItem.id}}', value: '={{$responseItem.id}}' },
			},
			{ type: 'sort', properties: { key: 'name' } },
		]);
	});

	it('offers the sampling options plus the nexos-native ones', () => {
		const names = (prop('options').options as INodeProperties[]).map((o) => o.name);
		expect(names.sort()).toEqual(
			[
				'frequencyPenalty',
				'maxRetries',
				'maxTokens',
				'presencePenalty',
				'reasoningEffort',
				'responseFormat',
				'temperature',
				'timeout',
				'topP',
				'verbosity',
			].sort(),
		);
	});

	it('exposes the documented defaults and limits', () => {
		expect(option('temperature')).toMatchObject({
			default: 0.7,
			typeOptions: { minValue: 0, maxValue: 2 },
		});
		expect(option('topP')).toMatchObject({ default: 1, typeOptions: { minValue: 0, maxValue: 1 } });
		expect(option('frequencyPenalty')).toMatchObject({ default: 0 });
		expect(option('presencePenalty')).toMatchObject({ default: 0 });
		expect(option('timeout')).toMatchObject({ default: 360000 });
		expect(option('maxRetries')).toMatchObject({ default: 2 });
		expect(option('maxTokens')).toMatchObject({ default: -1 });
		expect(option('responseFormat').options?.map((o) => (o as { value: string }).value)).toEqual([
			'text',
			'json_object',
		]);
	});

	it('supports every reasoning effort nexos accepts', () => {
		const values = (option('reasoningEffort').options as { value: string }[]).map((o) => o.value);
		expect(values.sort()).toEqual(['high', 'low', 'max', 'medium', 'minimal', 'none', 'xhigh']);
	});

	it('warns about the "json" prompt requirement only when JSON mode is selected', () => {
		expect(prop('jsonNotice')).toMatchObject({
			type: 'notice',
			displayOptions: { show: { '/options.responseFormat': ['json_object'] } },
		});
	});
});
