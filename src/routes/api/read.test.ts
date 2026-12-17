import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { create } from '#lib/server/memexes.js';
import type { Memory, Question } from '#lib/server/schemas.js';
import type { TermCount } from '#lib/server/storage.js';
import { answer, forget, remember, wonder } from '#lib/server/storage.js';
import { urlEvent, type ApiEvent } from '../../tests/request';
import { thrown } from '../../tests/throws';
import { GET as summary } from '../[id=uuid]/+server';
import { GET as search } from './[id=uuid]/search/+server';

describe('unknown memex', () => {
	const handlers: Record<string, (event: ApiEvent) => unknown> = {
		'/:id': summary,
		'/api/:id/search': search
	};
	for (const [route, handler] of Object.entries(handlers)) {
		describe(`GET ${route}`, () => {
			it('rejects an unknown memex id with 404', () => {
				expect(thrown(() => handler(urlEvent(route, randomUUID())))).toMatchObject({
					status: 404,
					body: { message: 'No such memex.' }
				});
			});
		});
	}
});

describe('GET /:id', () => {
	it('describes the Memex and links to the API without sending chat or entry text', async () => {
		const id = create('Dinner plans', 'en');
		const settled = wonder(id, 'When is sushi day?');
		answer(id, settled.id, 'Sushi on Fridays');
		wonder(id, 'Which sushi?');
		forget(id, remember(id, 'Pasta on Sundays').id);

		const response = await summary(urlEvent(`/${id}`, id));
		expect(await response.json()).toEqual({
			title: 'Dinner plans',
			language: 'en',
			memories: 1,
			openQuestions: 1,
			terms: [
				{ term: 'sushi', count: 2 },
				{ term: 'fridays', count: 1 }
			],
			openapi: 'http://memex.test/openapi.json'
		});
	});

	it('serves the same summary and API link as Markdown without entry text', async () => {
		const id = create('Dinner plans', 'en');
		remember(id, 'Sushi on Fridays');
		wonder(id, 'Which sushi?');
		const event = urlEvent(`/${id}`, id);
		event.request.headers.set('accept', 'text/markdown');

		const response = await summary(event);
		expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
		const body = await response.text();
		expect(body).toContain('# Dinner plans');
		expect(body).toContain('Language: en');
		expect(body).toContain('Memories: 1');
		expect(body).toContain('Open questions: 1');
		expect(body).toContain('sushi (2)');
		expect(body).toContain('http://memex.test/openapi.json');
		expect(body).not.toContain('Sushi on Fridays');
		expect(body).not.toContain('Which sushi?');
	});

	it('filters terms with the memex language stopwords', async () => {
		const id = create('Essenspläne', 'de');
		remember(id, 'Der the Hund');

		const response = await summary(urlEvent(`/${id}`, id));

		const state = await response.json();
		expect(state.terms).toEqual([
			{ term: 'hund', count: 1 },
			{ term: 'the', count: 1 }
		]);
	});

	it('caps terms at 50, keeping the most common', async () => {
		const id = create('Glossary', 'en');
		const words = Array.from({ length: 55 }, (_, i) => `w${String(i + 1).padStart(2, '0')}`);
		remember(id, words.join(' '));
		remember(id, 'w03');

		const response = await summary(urlEvent(`/${id}`, id));

		const state = await response.json();
		expect(state.terms).toHaveLength(50);
		expect(state.terms[0]).toEqual({ term: 'w03', count: 2 });
		const shown = state.terms.map((term: TermCount) => term.term);
		expect(shown).not.toContain('w55');
	});
});

describe('GET /api/:id/search', () => {
	it('returns all current memories and open questions when q is omitted', async () => {
		const id = create('Dinner plans', 'en');
		const memory = remember(id, 'Sushi on Fridays');
		const settled = wonder(id, 'Who is cooking?');
		const cook = answer(id, settled.id, 'Jo is cooking');
		const open = wonder(id, 'Which wine?');
		forget(id, remember(id, 'Pasta on Sundays').id);

		const response = await search(urlEvent(`/api/${id}/search`, id));
		expect(await response.json()).toEqual({ memories: [cook, memory], questions: [open] });
	});

	it('unions repeated q params across memories and open questions', async () => {
		const id = create('Dinner plans', 'en');
		remember(id, 'Sushi on Fridays');
		remember(id, 'Cake on Saturdays');
		wonder(id, 'Which cake for dessert?');

		const response = await search(urlEvent('/api/search?q=sushi&q=cake', id));

		expect(response.status).toBe(200);
		const results = await response.json();
		expect(results.memories.map((memory: Memory) => memory.text).sort()).toEqual([
			'Cake on Saturdays',
			'Sushi on Fridays'
		]);
		expect(results.questions.map((question: Question) => question.text)).toEqual([
			'Which cake for dessert?'
		]);
	});

	it('narrows to a single q param', async () => {
		const id = create('Dinner plans', 'en');
		remember(id, 'Sushi on Fridays');
		remember(id, 'Cake on Saturdays');

		const response = await search(urlEvent('/api/search?q=sushi', id));

		const results = await response.json();
		expect(results.memories.map((memory: Memory) => memory.text)).toEqual(['Sushi on Fridays']);
	});
});
