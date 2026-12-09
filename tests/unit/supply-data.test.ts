import type { ISupplyDataFunctions } from 'n8n-workflow';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const supplyModel = vi.hoisted(() =>
	vi.fn((_ctx: unknown, model: unknown) => ({ response: model })),
);
vi.mock('@n8n/ai-node-sdk', () => ({ supplyModel }));

import { LmChatNexosAi } from '../../nodes/LmChatNexosAi/LmChatNexosAi.node';

function makeCtx(params: Record<string, unknown>, credentials: Record<string, unknown>) {
	return {
		getCredentials: vi.fn().mockResolvedValue(credentials),
		getNodeParameter: vi.fn(
			(name: string, _i: number, fallback?: unknown) => params[name] ?? fallback,
		),
	} as unknown as ISupplyDataFunctions & {
		getCredentials: ReturnType<typeof vi.fn>;
		getNodeParameter: ReturnType<typeof vi.fn>;
	};
}

describe('LmChatNexosAi.supplyData', () => {
	beforeEach(() => supplyModel.mockClear());

	it('reads the nexosAiApi credential and hands a Gateway config to the SDK', async () => {
		const ctx = makeCtx(
			{ model: 'Claude Sonnet', options: { temperature: 0.2, reasoningEffort: 'high' } },
			{ apiKey: 'sk-abc', url: 'https://api.nexos.ai/v1' },
		);

		await new LmChatNexosAi().supplyData.call(ctx, 3);

		expect(ctx.getCredentials).toHaveBeenCalledWith('nexosAiApi');
		expect(ctx.getNodeParameter).toHaveBeenCalledWith('model', 3);
		expect(supplyModel).toHaveBeenCalledTimes(1);
		const [passedCtx, config] = supplyModel.mock.calls[0];
		expect(passedCtx).toBe(ctx);
		expect(config).toMatchObject({
			type: 'openai',
			baseUrl: 'https://api.nexos.ai/v1',
			apiKey: 'sk-abc',
			model: 'Claude Sonnet',
			temperature: 0.2,
			additionalParams: { reasoning_effort: 'high' },
		});
	});

	it('works when no options were added', async () => {
		const ctx = makeCtx({ model: 'm' }, { apiKey: 'k', url: 'https://api.nexos.ai/v1' });
		await new LmChatNexosAi().supplyData.call(ctx, 0);
		expect(supplyModel.mock.calls[0][1]).toMatchObject({ model: 'm', temperature: undefined });
	});
});
