import { describe, expect, it } from 'vitest';

import { NexosAiApi } from '../../credentials/NexosAiApi.credentials';

describe('NexosAiApi credential', () => {
	const credential = new NexosAiApi();
	const prop = (name: string) => credential.properties.find((p) => p.name === name);

	it('has the expected identity', () => {
		expect(credential.name).toBe('nexosAiApi');
		expect(credential.displayName).toBe('nexos.ai API');
	});

	it('exposes only the API key to the user, as a password field', () => {
		const visible = credential.properties.filter((p) => p.type !== 'hidden');
		expect(visible.map((p) => p.name)).toEqual(['apiKey']);
		expect(prop('apiKey')).toMatchObject({
			type: 'string',
			required: true,
			default: '',
			typeOptions: { password: true },
		});
	});

	it('keeps the base URL hidden and defaulted to the nexos.ai API', () => {
		expect(prop('url')).toMatchObject({ type: 'hidden', default: 'https://api.nexos.ai/v1' });
	});

	it('authenticates with a bearer token header', () => {
		expect(credential.authenticate).toEqual({
			type: 'generic',
			properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
		});
	});

	it('tests the credential against GET {baseUrl}/models', () => {
		expect(credential.test.request).toMatchObject({
			baseURL: '={{ $credentials.url }}',
			url: '/models',
		});
	});
});
