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

function prefersMarkdown(accept: string) {
	const ranges = accept
		.toLowerCase()
		.split(',')
		.map((part, index) => {
			const [type, ...params] = part.trim().split(/\s*;\s*/);
			const q = Number(params.find((p) => p.startsWith('q='))?.slice(2) ?? 1);
			return { type, q, index };
		});
	const find = (type: string) => ranges.find((range) => range.type === type);
	const markdown = find('text/markdown');
	if (!markdown || markdown.q <= 0) return false;

	return ['text/html', 'application/json'].every((type) => {
		const exact = find(type);
		if (exact)
			return markdown.q > exact.q || (markdown.q === exact.q && markdown.index < exact.index);
		const wildcard = find(type.split('/')[0] + '/*') ?? find('*/*');
		return markdown.q >= (wildcard?.q ?? 0);
	});
}

const noscript = `<noscript lang="en">
	<p>Memex chat requires JavaScript.</p>
	<p>For a summary of this Memex, request this URL with <code>Accept: text/markdown</code>
	or <code>Accept: application/json</code>.</p>
	<p>See the <a href="/openapi.json">OpenAPI description</a> to search and manage memories and open questions.</p>
</noscript>`;

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.locale = readLocale(event.cookies, event.request);
	const memex = event.route.id === '/[id=uuid]';
	const { method, headers } = event.request;
	if (memex && (method === 'GET' || method === 'HEAD')) {
		// SvelteKit chooses between text/html and a wildcard before the endpoint runs.
		const accept = headers.get('accept');
		if (accept && prefersMarkdown(accept)) headers.set('accept', 'text/markdown');
	}
	const response = await resolve(event, {
		transformPageChunk: ({ html }) =>
			html.replace('%lang%', event.locals.locale).replace('%noscript%', memex ? noscript : '')
	});
	if (memex) {
		response.headers.append('Link', `</${event.params.id}>; rel="alternate"; type="text/markdown"`);
		response.headers.append('Link', '</openapi.json>; rel="service-desc"');
	}
	return response;
};
