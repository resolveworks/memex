import { refreshAll } from '$app/navigation';
import type { ChatEvent, ChatKey, ChatRequest } from './chat';
import type { Item } from './ChatMessage.svelte';

export const chat = $state<{ messages: Item[]; streaming: string; busy: boolean; key?: ChatKey }>({
	messages: [],
	streaming: '',
	busy: false
});

let currentId: string | undefined;
let currentQuestion: string | undefined;
let running: AbortController | undefined;

async function run(id: string, request: ChatRequest) {
	const turn = new AbortController();
	running = turn;
	chat.busy = true;
	chat.streaming = '';
	try {
		const response = await fetch(`/api/${id}/chat`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', accept: 'application/json' },
			body: JSON.stringify(request),
			signal: turn.signal
		});
		if (!response.ok) throw new Error((await response.json()).message);
		if (!response.body) throw new Error('Empty chat response.');
		const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
		let buffer = '';
		while (true) {
			const { done, value } = await reader.read();
			if (turn.signal.aborted) return;
			if (done) throw new Error('Chat stream interrupted.');
			const lines = (buffer + value).split('\n');
			buffer = lines.pop()!;
			for (const line of lines) {
				const event: ChatEvent = JSON.parse(line);
				switch (event.type) {
					case 'chat':
						chat.key = event.chat;
						break;
					case 'item':
						chat.messages.push(event.item);
						chat.streaming = '';
						break;
					case 'partial':
						chat.streaming = event.text;
						break;
					case 'done':
						void refreshAll();
						return;
				}
			}
		}
	} catch (cause) {
		if (!turn.signal.aborted)
			chat.messages.push({
				key: `error-${chat.messages.length}`,
				kind: 'error',
				text: String(cause)
			});
	} finally {
		if (running === turn) {
			running = undefined;
			chat.busy = false;
			chat.streaming = '';
		}
	}
}

function restart(id: string, question?: string) {
	running?.abort();
	const previous = currentId === id ? chat.key : undefined;
	currentId = id;
	chat.key = undefined;
	chat.messages = [];
	return run(id, { type: 'open', question, previous });
}

export async function open(id: string, question?: string) {
	if (id === currentId && question === currentQuestion) return;
	currentQuestion = question;
	await restart(id, question);
}

export async function clear() {
	// App settings can change the locale before a chat has been opened.
	if (!currentId) return;
	await restart(currentId);
}

export async function send(text: string) {
	if (chat.busy) return;
	if (!currentId || !chat.key) throw new Error('No chat open.');
	chat.messages.push({ kind: 'user', text, key: `user-${chat.messages.length}` });
	await run(currentId, { type: 'send', chat: chat.key, text });
}
