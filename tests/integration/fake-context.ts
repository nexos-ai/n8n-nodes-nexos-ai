import { passthroughEgressFilter } from '@n8n/backend-network/egress';
import type { INode, ISupplyDataFunctions } from 'n8n-workflow';
import { vi } from 'vitest';

export const NODE: INode = {
	id: 'node-1',
	name: 'nexos.ai Chat Model',
	type: '@nexos-ai-dev/n8n-nodes-nexos-ai.lmChatNexosAi',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

/** The slice of n8n's ISupplyDataFunctions that LmChatNexosAi.supplyData and the SDK's tracing touch. */
export function makeSupplyContext(opts: {
	credentials: Record<string, unknown>;
	params: Record<string, unknown>;
}) {
	const tracing = {
		addInputData: vi.fn(() => ({ index: 0 })),
		addOutputData: vi.fn(),
		setMetadata: vi.fn(),
	};
	const ctx = {
		getCredentials: vi.fn(async () => opts.credentials),
		getNodeParameter: vi.fn(
			(name: string, _itemIndex: number, fallback?: unknown) => opts.params[name] ?? fallback,
		),
		getNode: () => NODE,
		getNextRunIndex: () => 0,
		helpers: { getSecureEgressFilter: () => passthroughEgressFilter },
		logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
		...tracing,
	} as unknown as ISupplyDataFunctions;
	return { ctx, tracing };
}
