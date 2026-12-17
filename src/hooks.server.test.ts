import type { Cookies, RequestEvent } from '@sveltejs/kit';
import type { Handle, ResolveOptions } from '@sveltejs/kit/hooks';
import { describe, expect, it } from 'vitest';
import { handle } from './hooks.server';
import { FakeCookies } from './tests/cookies';

const page = '<html lang="%lang%"><body>Memex</body></html>';

function visit(cookies: Cookies, headers: Record<string, string> = {}, route = '/'): RequestEvent {
	return {
		cookies,
		route: { id: route },
		request: new Request('http://memex.test/', { headers }),
		locals: { locale: '' }
	} as RequestEvent;
}

/** Renders `page` as SvelteKit renders `app.html`: through the hook's chunk transform. */
const resolve: Parameters<Handle>[0]['resolve'] = async (_, opts) => {
	// The hook always passes its transform to `resolve`; treat the options as required.
	const { transformPageChunk } = opts as Required<ResolveOptions>;
	return new Response(await transformPageChunk({ html: page, done: true }));
};

describe('the server handle hook', () => {
	it.each([
		['text/markdown, text/html;q=0.9, */*;q=0.1', true],
		['text/html;q=0.5, text/markdown', true],
		['text/markdown, */*', true],
		['text/html, text/markdown', false],
		['text/markdown;q=0.5, application/json', false],
		['text/markdown;q=0, */*', false],
		['text/markdown;q=0.5, */*', false],
		['*/*', false]
	])(
		'only overrides SvelteKit routing when Markdown is preferred: %s',
		async (accept, markdown) => {
			const event = visit(new FakeCookies(), { accept }, '/[id=uuid]');
			const response = await handle({
				event,
				resolve: async ({ request }) => new Response(request.headers.get('accept'))
			});
			expect(await response.text()).toBe(markdown ? 'text/markdown' : accept);
		}
	);

	it('links the Memex URL to its machine-readable API description', async () => {
		const event = visit(new FakeCookies(), {}, '/[id=uuid]');
		const response = await handle({ event, resolve });
		expect(response.headers.get('link')).toBe('</openapi.json>; rel="service-desc"');
	});

	it('sets the locale from the cookie, preferring it over accept-language', async () => {
		const event = visit(new FakeCookies({ locale: 'cs' }), { 'accept-language': 'de' });
		const response = await handle({ event, resolve });
		expect(event.locals.locale).toBe('cs');
		expect(await response.text()).toBe('<html lang="cs"><body>Memex</body></html>');
	});

	it('falls back to accept-language when there is no cookie', async () => {
		const event = visit(new FakeCookies(), { 'accept-language': 'sv-SE,sv' });
		const response = await handle({ event, resolve });
		expect(event.locals.locale).toBe('sv');
		expect(await response.text()).toBe('<html lang="sv"><body>Memex</body></html>');
	});
});
