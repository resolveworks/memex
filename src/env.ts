import { defineEnvVars } from '@sveltejs/kit/env';
import { building } from '$app/env';

// Runtime configuration, not build input: the container image builds without
// these, and the server rejects a missing one at startup.
function required(name: string, value: string | undefined): string | undefined {
	if (value !== undefined || building) return value;
	throw new Error(`${name} is required`);
}

function limit(value: string | undefined): number {
	const n = Number(value);
	if (!building && (!Number.isSafeInteger(n) || n < 1))
		throw new Error('Expected a positive integer');
	return n;
}

export const variables = defineEnvVars({
	DEEPSEEK_API_KEY: { schema: (value) => required('DEEPSEEK_API_KEY', value) },
	MAX_USER_MESSAGES: { public: true, schema: limit },
	MAX_MESSAGE_WORDS: { public: true, schema: limit }
});
