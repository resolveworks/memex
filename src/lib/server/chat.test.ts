import { BACKGROUND_CONTEXT as context } from '@earendil-works/chord/context';
import {
	contentText,
	fauxAssistantMessage as reply,
	fauxProvider,
	fauxText,
	fauxThinking,
	fauxToolCall,
	type TranscriptContext
} from '@earendil-works/pi-ai';
import type { ConversationId } from '@earendil-works/pi-durable';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { openChat, sendMessage, start, startChatSession, type Chat, type ChatInput } from './agent';
import { watchChat } from './chat-view';
import { models } from '#lib/server/llm.js';
import { create } from '#lib/server/memexes.js';
import { answer, forget, remember, revise, search, wonder } from '#lib/server/storage.js';
import { FakeCookies } from '../../tests/cookies';

vi.mock('$app/env/public', () => ({ MAX_USER_MESSAGES: 2, MAX_MESSAGE_WORDS: 5 }));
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
const harness = await start();
const cookies = new FakeCookies();
startChatSession(cookies);
afterAll(() => harness.close(context));

async function finished(chat: Chat) {
	for await (const view of watchChat(chat, cookies, new AbortController().signal)) {
		if (!view.busy) return view.messages;
	}
	throw new Error('Chat ended prematurely');
}
async function open(memexId: string, previous?: Chat) {
	const chat = await openChat({ memexId, previous: previous?.id }, cookies, 'sv');
	const messages = await finished(chat);
	return { chat, messages };
}
function submit(input: ChatInput, locale = 'en') {
	return sendMessage(input, cookies, locale);
}
async function send(chat: Chat, text: string) {
	await submit({ ...chat, text });
	return finished(chat);
}
function tool(name: string, args: Record<string, string | string[]>) {
	return reply(fauxToolCall(name, args), { stopReason: 'toolUse' });
}

describe('server chat', () => {
	it('greets with an open question and accepts a reply to a different one in the same chat', async () => {
		const id = create('Tea Log', 'de');
		const second = create('Other', 'en');
		const greeting = wonder(id, 'Welche Farbe?');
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
		const { chat, messages } = await open(id);
		expect(messages).toMatchObject([{ kind: 'assistant', text: 'Hej!' }]);
		const question = wonder(id, 'Tee oder Kaffee?');
		const reference = { kind: 'question' as const, id: question.id, text: question.text };
		await submit({ ...chat, text: 'Black tea.', reference });
		const output = await finished(chat);
		expect(output[1]).toMatchObject({ kind: 'user', text: 'Black tea.', reference: question.text });
		expect(output.map((item) => (item.kind === 'tool' ? item.name : item.text))).toEqual([
			'Hej!',
			'Black tea.',
			'answer',
			'search',
			'Saved.'
		]);
		expect(output[2]).toMatchObject({ status: 'done', entityId: search(id, []).memories[0].id });
		expect(output[3]).toMatchObject({
			text: 'Tee',
			results: [{ id: search(id, []).memories[0].id, text: 'Schwarzer Tee.' }]
		});
		expect(JSON.stringify(output)).not.toContain(question.id);
		expect(JSON.stringify(output)).not.toContain('hidden');
		expect(JSON.stringify(output)).not.toContain('waiting for you to greet');
		expect(JSON.stringify(output)).not.toContain('Answered question');
		expect(JSON.stringify(contexts[0].messages)).toContain('svenska');
		expect(JSON.stringify(contexts[0].messages)).toContain(greeting.text);
		expect(JSON.stringify(contexts[1].messages)).toContain(`[question] ${question.id}`);
		expect(JSON.stringify(contexts[1].messages)).toContain(question.text);
		expect(JSON.stringify(contexts[1].messages)).not.toContain(greeting.id);
		expect(JSON.stringify(contexts[1].messages)).toContain('Tea Log');
		expect(JSON.stringify(contexts[1].messages)).toContain('Deutsch');
		expect(JSON.stringify(contexts[1].messages)).not.toContain('waiting for you to greet');
		expect(JSON.stringify(contexts[2].messages)).toContain('[memory]');
		expect(search(id, []).memories).toMatchObject([
			{ text: 'Schwarzer Tee.', answers: question.id }
		]);
		expect(search(second, []).memories).toHaveLength(0);
	});

	it('keeps the first answer if someone settles the question while chat is thinking', async () => {
		const id = create('Dinner', 'en');
		const question = wonder(id, 'When is dinner?');
		faux.setResponses([
			reply('Hi'),
			() => {
				answer(id, question.id, 'Dinner is at seven.');
				return tool('answer', { question: question.id, text: 'Dinner is at eight.' });
			},
			reply('Someone already answered.')
		]);
		const { chat } = await open(id);
		await submit({
			...chat,
			text: 'At eight.',
			reference: { kind: 'question', id: question.id, text: question.text }
		});
		expect(await finished(chat)).toContainEqual(
			expect.objectContaining({ name: 'answer', status: 'failed' })
		);
		expect(search(id, []).memories).toMatchObject([
			{ answers: question.id, text: 'Dinner is at seven.' }
		]);
	});

	it('gives the model the exact selected memory to discuss or correct in the same chat', async () => {
		const id = create('Dinner', 'en');
		const { id: entryId, text } = remember(id, 'Dinner is at "seven".\nBring dessert.');
		const reference = { kind: 'memory' as const, id: entryId, text };
		let discussed: string[] = [];
		faux.setResponses([
			reply('Hi'),
			(c) => {
				discussed = c.messages.filter((m) => m.role === 'user').map((m) => contentText(m.content));
				return reply('Dinner is at seven.');
			},
			tool('revise', { id: entryId, text: 'Dinner is at eight. Bring dessert.' }),
			reply('Updated.')
		]);
		const { chat } = await open(id);
		await submit({ ...chat, text: 'What time is that?', reference });
		await finished(chat);
		expect(discussed).toEqual([
			`Referenced [memory] ${entryId}: ${JSON.stringify(text)}\n\nWhat time is that?`
		]);
		expect(search(id, []).memories).toMatchObject([{ id: entryId, text }]);

		await submit({ ...chat, text: 'Now it is at eight.', reference });
		const output = await finished(chat);
		expect(output.filter((m) => m.kind === 'user')).toMatchObject([
			{ text: 'What time is that?', reference: text },
			{ text: 'Now it is at eight.', reference: text }
		]);
		expect(output).toContainEqual(expect.objectContaining({ name: 'revise', status: 'done' }));
		expect(search(id, []).memories).toMatchObject([
			{ id: entryId, text: 'Dinner is at eight. Bring dessert.' }
		]);
	});

	it.each([
		['question', wonder],
		['memory', remember]
	] as const)(
		'rejects stale, foreign or mismatched %s references without spending a turn',
		async (kind, record) => {
			const id = create('Dinner', 'en');
			const foreign = record(create('Other', 'en'), 'Noon');
			const deleted = record(id, 'Afternoon');
			const changed = record(id, 'Evening');
			const live = record(id, 'Morning');
			forget(id, deleted.id);
			revise(id, changed.id, 'Later');
			faux.setResponses([reply('Hi'), reply('One'), reply('Two')]);
			const { chat } = await open(id);
			const stale = [foreign, deleted, changed].map(({ id, text }) => ({ id, text, kind }));
			stale.push({
				id: live.id,
				text: live.text,
				kind: kind === 'question' ? 'memory' : 'question'
			});
			if (kind === 'question') {
				const closed = wonder(id, 'When?');
				const settled = answer(id, closed.id, 'At eight.');
				forget(id, settled.id);
				stale.push({ id: closed.id, text: closed.text, kind });
			}
			for (const reference of stale) {
				await expect(submit({ ...chat, text: 'Here', reference }, 'sv')).rejects.toMatchObject({
					status: 409,
					body: { message: 'Den här posten har ändrats eller är inte längre tillgänglig.' }
				});
			}
			await send(chat, 'First');
			const messages = await send(chat, 'Second');
			expect(messages.filter((m) => m.kind === 'user')).toMatchObject([
				{ text: 'First' },
				{ text: 'Second' }
			]);
		}
	);

	it('records, revises and dismisses questions without changing their identity', async () => {
		const id = create('Plans', 'en');
		faux.setResponses([reply('Hi'), tool('wonder', { text: 'When?' }), reply('Not sure.')]);
		const { chat } = await open(id);
		await send(chat, 'When?');
		const [question] = search(id, []).questions;
		expect(question.text).toBe('When?');
		faux.setResponses([
			tool('revise', { id: question.id, text: 'When is lunch?' }),
			tool('forget', { id: question.id }),
			reply('Dismissed.')
		]);
		const output = await send(chat, 'Clarify then dismiss.');
		expect(output).toContainEqual(
			expect.objectContaining({ name: 'forget', text: 'When is lunch?', entityId: question.id })
		);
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
		await send(chat, 'Private wording');
		const fresh = await open(id, chat);
		expect(fresh.chat).not.toEqual(chat);
		expect(next).not.toContain('Private wording');
		expect(search(id, []).memories).toMatchObject([{ text: 'Tea.' }]);
		await expect(send(chat, 'Again')).rejects.toMatchObject({ status: 404 });
		const old = await harness.conversation(chat.id as ConversationId, context);
		const history = await old!.entries({}, 20, undefined, context);
		expect(JSON.stringify(history)).toContain('Private wording');
		expect(JSON.stringify(history)).toContain('Remembered ');
	});

	it('stops work and revokes the old live view on explicit clear', async () => {
		const memexId = create('Clear', 'en');
		const started = Promise.withResolvers<void>();
		faux.setResponses([
			reply('Hi'),
			async (_, options) => {
				started.resolve();
				await new Promise<void>((resolve) =>
					options!.signal!.addEventListener('abort', () => resolve())
				);
				return tool('remember', { text: 'Too late' });
			},
			reply('Fresh')
		]);
		const { chat } = await open(memexId);
		await submit({ ...chat, text: 'Wait' });
		await started.promise;
		const fresh = await open(memexId, chat);
		expect(fresh.messages).toMatchObject([{ text: 'Fresh' }]);
		await expect(finished(chat)).rejects.toMatchObject({ status: 404 });
		expect(search(memexId, []).memories).toEqual([]);
	});

	it('keeps conversations private to the browser session and the right memex', async () => {
		const id = create('One', 'en');
		faux.setResponses([reply('Hi')]);
		const { chat } = await open(id);
		expect(Object.keys(chat).sort()).toEqual(['id', 'memexId']);
		const other = new FakeCookies();
		startChatSession(other);
		await expect(send({ ...chat, memexId: create('Other', 'en') }, 'Hi')).rejects.toMatchObject({
			status: 404
		});
		await expect(sendMessage({ ...chat, text: 'Hi' }, other, 'en')).rejects.toMatchObject({
			status: 404
		});
		await expect(watchChat(chat, other, new AbortController().signal).next()).rejects.toMatchObject(
			{ status: 404 }
		);
		await expect(openChat({ memexId: id, previous: chat.id }, other, 'sv')).rejects.toMatchObject({
			status: 404
		});
	});

	it('cannot write memories on opening even when the model asks to', async () => {
		const id = create('Welcome', 'en');
		faux.setResponses([tool('remember', { text: 'Unwanted' }), reply('Hello')]);
		const { messages } = await open(id);
		expect(search(id, []).memories).toEqual([]);
		expect(messages).toMatchObject([{ kind: 'tool', status: 'failed' }, { text: 'Hello' }]);
	});

	it('delivers the next reply on the same watch after the chat goes idle', async () => {
		const memexId = create('Plans', 'en');
		faux.setResponses([reply('Hi'), reply('At noon.')]);
		const chat = await openChat({ memexId }, cookies, 'en');
		const stream = watchChat(chat, cookies, new AbortController().signal);
		for await (const view of stream) {
			if (view.busy) continue;
			if (view.messages.length === 1) {
				await submit({ ...chat, text: 'When?' });
				continue;
			}
			expect(view.messages).toMatchObject([
				{ text: 'Hi' },
				{ text: 'When?' },
				{ text: 'At noon.' }
			]);
			return;
		}
		throw new Error('Watch ended between turns');
	});

	it('finishes after disconnect and reconnects with the current transcript', async () => {
		const id = create('Plans', 'en');
		const pending = Promise.withResolvers<ReturnType<typeof reply>>();
		faux.setResponses([reply('Hi'), () => pending.promise, reply('Saved')]);
		const { chat } = await open(id);
		await submit({ ...chat, text: 'Tea' });
		const controller = new AbortController();
		const stream = watchChat(chat, cookies, controller.signal);
		expect((await stream.next()).value).toMatchObject({ busy: true });
		controller.abort();
		expect((await stream.next()).done).toBe(true);
		pending.resolve(tool('remember', { text: 'Tea' }));
		await harness.waitForIdle(context);
		expect(search(id, []).memories).toMatchObject([{ text: 'Tea' }]);
		expect(await finished(chat)).toMatchObject([
			{ text: 'Hi' },
			{ text: 'Tea' },
			{ status: 'done' },
			{ text: 'Saved' }
		]);
	});

	it('rejects a second simultaneous turn without spending a message', async () => {
		const id = create('Queue', 'en');
		const pending = Promise.withResolvers<ReturnType<typeof reply>>();
		faux.setResponses([reply('Hi'), () => pending.promise, reply('Two')]);
		const { chat } = await open(id);
		await submit({ ...chat, text: 'One' });
		try {
			await expect(send(chat, 'Concurrent')).rejects.toMatchObject({ status: 409 });
		} finally {
			pending.resolve(reply('One'));
			await finished(chat);
		}
		await send(chat, 'Two');
	});

	it('enforces word and turn limits without counting the greeting', async () => {
		const id = create('Limits', 'en');
		faux.setResponses([reply('Hi'), reply('1'), reply('2')]);
		const { chat } = await open(id);
		await expect(send(chat, 'one two three four five six')).rejects.toMatchObject({ status: 413 });
		await send(chat, '  one  two\nthree\tfour five ');
		await send(chat, 'second');
		await expect(send(chat, 'third')).rejects.toMatchObject({ status: 429 });
	});
});
