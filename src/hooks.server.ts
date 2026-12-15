import { BACKGROUND_CONTEXT as context } from '@earendil-works/chord/context';
import { building } from '$app/env';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { readLocale } from '#lib/server/locale.js';

export const init: ServerInit = async () => {
	if (building) return;
	const { start } = await import('#lib/server/agent.js');
	const harness = await start();
	process.once('sveltekit:shutdown', () => harness.close(context));
};

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.locale = readLocale(event.cookies, event.request);
	const response = await resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%lang%', event.locals.locale)
	});
	if (event.route.id === '/[id=uuid]') {
		response.headers.append('Link', '</openapi.json>; rel="service-desc"');
	}
	return response;
};
