import { BACKGROUND_CONTEXT as context } from '@earendil-works/chord/context';
import {
	fauxAssistantMessage as reply,
	fauxProvider,
	fauxText,
	fauxThinking,
	fauxToolCall,
	type TranscriptContext
} from '@earendil-works/pi-ai';
import type { ConversationId } from '@earendil-works/pi-durable';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { ChatEvent, ChatKey } from '#lib/chat.js';
import { agent } from '#lib/server/agent.js';
import { models } from '#lib/server/llm.js';
import { create } from '#lib/server/memexes.js';
import { search, wonder } from '#lib/server/storage.js';
import { event, post } from '../../../../tests/request';
import { POST } from './+server';

vi.mock('$app/env/private', () => ({ MAX_USER_MESSAGES: '2', MAX_MESSAGE_WORDS: '5' }));
vi.mock('#lib/server/llm.js', async () => ({
	models: (await import('@earendil-works/pi-ai')).createModels()
}));
vi.mock('@earendil-works/pi-durable/storage/sqlite/node', async (importOriginal) => {
	const { openNodeSqliteStorage } =
		await importOriginal<typeof import('@earendil-works/pi-durable/storage/sqlite/node')>();
	return { openNodeSqliteStorage: () => openNodeSqliteStorage(':memory:') };
});
const faux = fauxProvider({
	provider: 'deepseek',
	models: [{ id: 'deepseek-flash' }],
	tokensPerSecond: 100000
});
models.setProvider(faux.provider);
afterAll(async () => {
	await (await agent()).close(context);
});

async function request(id: string, body: unknown) {
	const e = event(post(body), id);
	const response = await POST({ ...e, locals: { locale: 'sv' } });
	expect(response.headers.get('cache-control')).toBe('no-store');
	const events: ChatEvent[] = (await response.text())
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line));
	expect(events.at(-1)).toEqual({ type: 'done' });
	return events;
}
async function open(id: string, previous?: ChatKey, question?: string) {
	const [first, ...events] = await request(id, { type: 'open', previous, question });
	if (first.type !== 'chat') throw new Error('Missing chat key');
	return { chat: first.chat, events };
}
function send(id: string, chat: ChatKey, text: string) {
	return request(id, { type: 'send', chat, text });
}
function tool(name: string, args: Record<string, string | string[]>) {
	return reply(fauxToolCall(name, args), { stopReason: 'toolUse' });
}

describe('server chat', () => {
	it('greets once with the selected question and runs tools against the right memex', async () => {
		const id = create('Tea Log', 'de');
		const second = create('Other', 'en');
		const question = wonder(id, 'Tee oder Kaffee?');
		wonder(id, 'Welche Farbe?');
		const contexts: TranscriptContext[] = [];
		faux.setResponses([
			(c) => {
				contexts.push(c);
				return reply('Hej!');
			},
			(c) => {
				contexts.push(c);
				return tool('answer', { question: question.id, text: 'Schwarzer Tee.' });
			},
			tool('search', { queries: ['Tee'] }),
			(c) => {
				contexts.push(c);
				return reply([fauxThinking('hidden'), fauxText('Saved.')]);
			}
		]);
		const { chat, events } = await open(id, undefined, question.id);
		expect(events).toContainEqual({
			type: 'item',
			item: expect.objectContaining({ kind: 'assistant', text: 'Hej!' })
		});
		const output = await send(id, chat, 'Black tea.');
		expect(output.filter((e) => e.type === 'item').map((e) => e.item.name ?? e.item.text)).toEqual([
			'answer',
			'search',
			'Saved.'
		]);
		expect(JSON.stringify(output)).not.toContain('hidden');
		expect(JSON.stringify(output)).not.toContain('Answered question');
		expect(JSON.stringify(contexts[0].messages)).toContain('svenska');
		expect(JSON.stringify(contexts[0].messages)).toContain(question.text);
		expect(JSON.stringify(contexts[1].messages)).toContain('Tea Log');
		expect(JSON.stringify(contexts[1].messages)).toContain('Deutsch');
		expect(JSON.stringify(contexts[1].messages)).not.toContain('waiting for you to greet');
		expect(JSON.stringify(contexts[2].messages)).toContain('[memory]');
		expect(search(id, []).memories).toMatchObject([
			{ text: 'Schwarzer Tee.', answers: question.id }
		]);
		expect(search(second, []).memories).toHaveLength(0);
	});

	it('records, revises and dismisses questions without changing their identity', async () => {
		const id = create('Plans', 'en');
		faux.setResponses([reply('Hi'), tool('wonder', { text: 'When?' }), reply('Not sure.')]);
		const { chat } = await open(id);
		await send(id, chat, 'When?');
		const [question] = search(id, []).questions;
		expect(question.text).toBe('When?');
		faux.setResponses([
			tool('revise', { id: question.id, text: 'When is lunch?' }),
			tool('forget', { id: question.id }),
			reply('Dismissed.')
		]);
		await send(id, chat, 'Clarify then dismiss.');
		expect(search(id, []).questions).toHaveLength(0);
		expect(search(id, [], true).questions).toMatchObject([
			{ id: question.id, text: 'When is lunch?' }
		]);
	});

	it('keeps the transcript after clear without making it part of the next conversation', async () => {
		const id = create('Notes', 'en');
		let next = '';
		faux.setResponses([
			reply('Hi'),
			tool('remember', { text: 'Tea.' }),
			reply('Noted.'),
			(c) => {
				next = JSON.stringify(c.messages);
				return reply('Hello');
			}
		]);
		const { chat } = await open(id);
		await send(id, chat, 'Private wording');
		const fresh = await open(id, chat);
		expect(fresh.chat).not.toEqual(chat);
		expect(next).not.toContain('Private wording');
		await expect(send(id, chat, 'Again')).rejects.toMatchObject({ status: 404 });
		const old = await (await agent()).conversation(chat.id as ConversationId, context);
		const history = await old!.entries({}, 20, undefined, context);
		expect(JSON.stringify(history)).toContain('Private wording');
		expect(JSON.stringify(history)).toContain('Remembered ');
	});

	it('requires the private chat key as well as the correct memex link', async () => {
		const id = create('One', 'en');
		faux.setResponses([reply('Hi')]);
		const { chat } = await open(id);
		await expect(send(create('Two', 'en'), chat, 'Hi')).rejects.toMatchObject({ status: 404 });
		await expect(send(id, { ...chat, token: 'other' }, 'Hi')).rejects.toMatchObject({
			status: 404
		});
	});

	it('rejects a second simultaneous turn without spending a message', async () => {
		const id = create('Queue', 'en');
		const pending = Promise.withResolvers<ReturnType<typeof reply>>();
		faux.setResponses([reply('Hi'), () => pending.promise, reply('Two')]);
		const { chat } = await open(id);
		const first = await POST({
			...event(post({ type: 'send', chat, text: 'One' }), id),
			locals: { locale: 'en' }
		});
		try {
			await expect(send(id, chat, 'Concurrent')).rejects.toMatchObject({ status: 409 });
		} finally {
			pending.resolve(reply('One'));
			await first.text();
		}
		await send(id, chat, 'Two');
	});

	it('enforces word and turn limits without counting the greeting or accepting a proxy payload', async () => {
		const id = create('Limits', 'en');
		faux.setResponses([reply('Hi'), reply('1'), reply('2')]);
		const { chat } = await open(id);
		await expect(request(id, { context: { messages: [] } })).rejects.toMatchObject({ status: 400 });
		await expect(send(id, chat, 'one two three four five six')).rejects.toMatchObject({
			status: 413
		});
		await send(id, chat, 'first');
		await send(id, chat, 'second');
		await expect(send(id, chat, 'third')).rejects.toMatchObject({ status: 429 });
	});
});
