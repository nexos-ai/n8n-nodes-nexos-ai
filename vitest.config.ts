import { defineConfig } from 'vitest/config';

export default defineConfig({
	resolve: {
		alias: {
			// @n8n/backend-network ships only its CJS build, but its `import` export condition points at
			// unshipped sources. Resolve the shipped build so tests share the SDK's module instance.
			'@n8n/backend-network/egress': new URL(
				'./node_modules/@n8n/backend-network/dist/egress.js',
				import.meta.url,
			).pathname,
		},
	},
	test: {
		include: ['tests/**/*.test.ts'],
		environment: 'node',
		testTimeout: 20000,
	},
});
