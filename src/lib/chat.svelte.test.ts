import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatEvent } from './chat';
import { useFetchMock } from '../tests/fetch';

vi.mock('$app/navigation', () => ({ refreshAll: vi.fn() }));
const fetchMock = useFetchMock();
const key = { id: 42, token: 'private' };
const greeting: ChatEvent = { type: 'chat', chat: key };
function item(text: string): ChatEvent {
	return { type: 'item', item: { key: text, kind: 'assistant', text } };
}
function response(...events: ChatEvent[]) {
	return new Response([...events, { type: 'done' }].map((e) => JSON.stringify(e) + '\n').join(''));
}
let store: typeof import('./chat.svelte.js');
beforeEach(async () => {
	vi.resetModules();
	store = await import('./chat.svelte.js');
});

describe('chat', () => {
	it('opens the selected question only once and sends just the new turn and chat key', async () => {
		fetchMock
			.mockResolvedValueOnce(response(greeting, item('Hej!')))
			.mockResolvedValueOnce(response(item('Great.')));
		await store.open('one', 'q1');
		await store.open('one', 'q1');
		await store.send('Tea.');
		expect(
			fetchMock.mock.calls.map(([url, options]) => [url, JSON.parse(String(options?.body))])
		).toEqual([
			['/api/one/chat', { type: 'open', question: 'q1' }],
			['/api/one/chat', { type: 'send', chat: key, text: 'Tea.' }]
		]);
		expect(store.chat.messages.map((m) => m.text)).toEqual(['Hej!', 'Tea.', 'Great.']);
	});
	it('displays partial lines across chunks and discards a late response on clear', async () => {
		let controller!: ReadableStreamDefaultController<Uint8Array>;
		const stream = new ReadableStream<Uint8Array>({
			start(c) {
				controller = c;
			}
		});
		fetchMock
			.mockResolvedValueOnce(response(greeting, item('Welcome')))
			.mockResolvedValueOnce(new Response(stream))
			.mockResolvedValueOnce(
				response({ type: 'chat', chat: { id: 99, token: 'new' } }, item('Fresh'))
			);
		await store.open('one');
		const sent = store.send('Question');
		await store.send('ignored');
		const bytes = new TextEncoder().encode('{"type":"partial","text":"hé"}\n');
		controller.enqueue(bytes.slice(0, -4));
		controller.enqueue(bytes.slice(-4));
		await vi.waitFor(() => expect(store.chat.streaming).toBe('hé'));
		expect(store.chat.busy).toBe(true);
		const cleared = store.clear();
		expect(store.chat.messages).toHaveLength(0);
		controller.enqueue(new TextEncoder().encode(JSON.stringify(item('late')) + '\n'));
		controller.close();
		await Promise.all([cleared, sent]);
		expect(JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body))).toEqual({
			type: 'open',
			previous: key
		});
		expect(store.chat.messages.map((m) => m.text)).toEqual(['Fresh']);
		expect(store.chat.busy).toBe(false);
		expect(store.chat.streaming).toBe('');
	});
	it('does not send credentials from the last memex when switching', async () => {
		fetchMock
			.mockResolvedValueOnce(response(greeting, item('One')))
			.mockResolvedValueOnce(response(greeting, item('Two')));
		await store.open('one');
		await store.open('two');
		expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({ type: 'open' });
		expect(store.chat.messages.map((m) => m.text)).toEqual(['Two']);
	});
	it('shows rejected turns as errors and releases the composer', async () => {
		fetchMock
			.mockResolvedValueOnce(response(greeting, item('Welcome')))
			.mockResolvedValueOnce(Response.json({ message: 'Too long.' }, { status: 413 }));
		await store.open('one');
		await store.send('Long message');
		expect(store.chat.messages.at(-1)).toMatchObject({
			kind: 'error',
			text: expect.stringContaining('Too long.')
		});
		expect(store.chat.busy).toBe(false);
	});
});
