import { describe, expect, it } from 'vitest';
import { isRedirect, type Cookies, type Redirect } from '@sveltejs/kit';
import { create, get } from '#lib/server/memexes.js';
import { FakeCookies } from '../tests/cookies';
import { postForm } from '../tests/request';
import { load } from './+layout.server';
import { actions } from './+page.server';
import type { LayoutServerLoadEvent, RequestEvent } from './$types';

/** Runs the action and returns the redirect it threw, asserting it redirected. */
async function redirectOf(run: () => Promise<unknown>): Promise<Redirect> {
	try {
		await run();
	} catch (err) {
		if (isRedirect(err)) return err;
	}
	throw new Error('expected the action to redirect');
}

describe('root layout load', () => {
	it('offers a newly visited Memex alongside the ones already in the switcher', () => {
		const previous = create('Dinner plans', 'en');
		const id = create('Notes', 'en');
		const cookies: Cookies = new FakeCookies({ memexes: previous });
		const event = { cookies, params: { id }, locals: { locale: 'en' } } as LayoutServerLoadEvent;
		expect(load(event)).toMatchObject({ memexes: [{ id }, { id: previous }] });
	});

	it('returns the cookie-ordered memexes as { id, title } plus the locale', () => {
		const dinner = create('Dinner plans', 'en');
		const supper = create('Supper plans', 'en');
		const breakfast = create('Breakfast plans', 'en');
		const cookies: Cookies = new FakeCookies({ memexes: [dinner, breakfast, supper].join(',') });
		const event = { cookies, params: {}, locals: { locale: 'de' } } as LayoutServerLoadEvent;

		expect(load(event)).toEqual({
			locale: 'de',
			memexes: [
				{ id: dinner, title: 'Dinner plans' },
				{ id: breakfast, title: 'Breakfast plans' },
				{ id: supper, title: 'Supper plans' }
			]
		});
	});
});

describe('create action', () => {
	it('redirects (303) to the new memex, persisting its title and language', async () => {
		const request = postForm({ title: 'Dinner plans', language: 'de' });
		const event = { request } as RequestEvent;

		const redirect = await redirectOf(() => actions.default(event));

		expect(redirect.status).toBe(303);
		const id = redirect.location.slice(1);
		const memex = get(id)!;
		expect(memex.title).toBe('Dinner plans');
		expect(memex.language).toBe('de');
	});

	it('throws on a missing title', async () => {
		const request = postForm({ language: 'de' });
		const event = { request } as RequestEvent;
		await expect(actions.default(event)).rejects.toThrow('Missing memex title or language.');
	});

	it('throws on a missing language', async () => {
		const request = postForm({ title: 'Dinner plans' });
		const event = { request } as RequestEvent;
		await expect(actions.default(event)).rejects.toThrow('Missing memex title or language.');
	});

	it('throws on a non-string field', async () => {
		const data = new FormData();
		data.append('title', new File(['Dinner plans'], 'title.txt', { type: 'text/plain' }));
		data.append('language', 'de');
		const request = new Request('http://memex.test/', { method: 'POST', body: data });
		const event = { request } as RequestEvent;
		await expect(actions.default(event)).rejects.toThrow('Missing memex title or language.');
	});
});
