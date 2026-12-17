import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { create } from '#lib/server/memexes.js';
import { list } from '#lib/server/storage.js';
import { event, post, type ApiEvent } from '../../tests/request';
import { POST as answer } from './[id=uuid]/answer/+server';
import { POST as forget } from './[id=uuid]/forget/+server';
import { POST as remember } from './[id=uuid]/remember/+server';
import { POST as revise } from './[id=uuid]/revise/+server';
import { POST as wonder } from './[id=uuid]/wonder/+server';

const handlers: Record<string, (event: ApiEvent) => unknown> = {
	remember,
	wonder,
	answer,
	revise,
	forget
};

describe('unknown memex', () => {
	for (const [route, handler] of Object.entries(handlers)) {
		describe(`POST /api/:id/${route}`, () => {
			it('rejects an unknown memex id with 404', async () => {
				const request = post({});
				await expect(handler(event(request, randomUUID()))).rejects.toMatchObject({
					status: 404,
					body: { message: 'No such memex.' }
				});
			});
		});
	}
});

describe('invalid requests', () => {
	it('rejects malformed JSON', async () => {
		const id = create('Dinner plans', 'en');
		const request = new Request('http://memex.test/api', { method: 'POST', body: '{' });
		await expect(remember(event(request, id))).rejects.toMatchObject({ status: 400 });
	});

	it('rejects non-string facts without writing them', async () => {
		const id = create('Dinner plans', 'en');
		await expect(remember(event(post({ text: 42 }), id))).rejects.toMatchObject({
			status: 400,
			body: { message: expect.stringContaining('text') }
		});
		expect(list(id)).toEqual([]);
	});

	it('rejects a malformed question ID', async () => {
		const id = create('Dinner plans', 'en');
		const request = post({ question: 'when', text: 'Fridays' });
		await expect(answer(event(request, id))).rejects.toMatchObject({ status: 400 });
	});
});

describe('POST /api/:id/remember', () => {
	it('stores the fact and returns it as 201 JSON', async () => {
		const id = create('Dinner plans', 'en');
		const response = await remember(event(post({ text: 'Sushi on Fridays' }), id));

		expect(response.status).toBe(201);
		const memory = await response.json();
		expect(memory.text).toBe('Sushi on Fridays');
	});
});

describe('POST /api/:id/wonder', () => {
	it('records the question and returns it as 201 JSON', async () => {
		const id = create('Dinner plans', 'en');
		const response = await wonder(event(post({ text: 'When is sushi day?' }), id));

		expect(response.status).toBe(201);
		const question = await response.json();
		expect(question.text).toBe('When is sushi day?');
	});
});

describe('POST /api/:id/answer', () => {
	it('stores a memory answering the question and returns it as 201 JSON', async () => {
		const id = create('Dinner plans', 'en');
		const asked = await wonder(event(post({ text: 'When is sushi day?' }), id));
		const question = await asked.json();

		const response = await answer(event(post({ question: question.id, text: 'Fridays' }), id));

		expect(response.status).toBe(201);
		const memory = await response.json();
		expect(memory.text).toBe('Fridays');
		expect(memory.answers).toBe(question.id);
	});

	it('returns 409 to a second submitter, identifying the answering memory', async () => {
		const id = create('Dinner plans', 'en');
		const asked = await wonder(event(post({ text: 'When is sushi day?' }), id));
		const { id: question } = await asked.json();
		const response = await answer(event(post({ question, text: 'Fridays' }), id));
		const memory = await response.json();

		await expect(answer(event(post({ question, text: 'Saturdays' }), id))).rejects.toMatchObject({
			status: 409,
			body: { message: `Question "${question}" is already settled by memory "${memory.id}".` }
		});
		expect(list(id)).toMatchObject([{ id: memory.id, kind: 'memory', text: 'Fridays' }]);
	});

	it('rejects an unknown question id', async () => {
		const id = create('Dinner plans', 'en');
		const unknown = randomUUID();
		const request = post({ question: unknown, text: 'Fridays' });
		await expect(answer(event(request, id))).rejects.toThrow(`No question with id "${unknown}".`);
	});
});

describe('POST /api/:id/revise', () => {
	it('returns the revised memory as JSON, keeping its identity', async () => {
		const id = create('Dinner plans', 'en');
		const stored = await remember(event(post({ text: 'Sushi on Fridays' }), id));
		const memory = await stored.json();

		const response = await revise(event(post({ id: memory.id, text: 'Sushi on Saturdays' }), id));

		expect(response.status).toBe(200);
		const revised = await response.json();
		expect(revised.id).toBe(memory.id);
		expect(revised.text).toBe('Sushi on Saturdays');
	});
});

describe('POST /api/:id/forget', () => {
	it('deletes the entity and returns 204 with an empty body', async () => {
		const id = create('Dinner plans', 'en');
		const stored = await remember(event(post({ text: 'Sushi on Fridays' }), id));
		const memory = await stored.json();

		const response = await forget(event(post({ id: memory.id }), id));

		expect(response.status).toBe(204);
		expect(await response.text()).toBe('');
		expect(list(id)).toEqual([]);
	});
});
