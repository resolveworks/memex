import { BACKGROUND_CONTEXT as context } from '@earendil-works/chord/context';
import { contentText, type AssistantMessage } from '@earendil-works/pi-ai';
import type { LiveState } from '@earendil-works/pi-durable';
import type { ChatEvent } from '#lib/chat.js';
import type { Item } from '#lib/ChatMessage.svelte';
import { type Turn, submit } from './agent';

/** Keep model context, thinking and raw tool results on the server. */
function items(message: AssistantMessage, id: number): Item[] {
	const result: Item[] = [];
	const text = contentText(message.content);
	if (text) result.push({ key: `assistant-${id}`, kind: 'assistant', text });
	for (const part of message.content) {
		if (part.type !== 'toolCall') continue;
		result.push({
			key: `tool-${id}-${part.id}`,
			kind: 'tool',
			name: part.name,
			args: Object.entries(part.arguments).map(([key, value]) => ({
				key,
				value: Array.isArray(value) ? value.join(' · ') : String(value)
			}))
		});
	}
	return result;
}

export async function stream(turn: Turn) {
	const { harness, conversation, key, opening } = turn;
	const encoder = new TextEncoder();
	let controller: ReadableStreamDefaultController<Uint8Array>;
	let cancelled = false;
	const body = new ReadableStream<Uint8Array>({
		start(stream) {
			controller = stream;
		},
		cancel() {
			cancelled = true;
			return conversation.abort(context);
		}
	});
	function emit(event: ChatEvent) {
		if (!cancelled) controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
	}
	if (opening) emit({ type: 'chat', chat: key });
	// Observe only new output: attaching to a conversation must never replay its history.
	let last = 0;
	let partial = '';
	const observer = await harness.observeConversation(
		conversation.id,
		{
			advance(call) {
				if (call.kind !== 'value') return;
				const entry = call.value.entries.at(-1);
				if (entry && entry.id > last) {
					last = entry.id;
					const message = entry.model?.[0];
					if (
						message?.role === 'assistant' &&
						message.stopReason !== 'error' &&
						message.stopReason !== 'aborted'
					) {
						for (const item of items(message, entry.id)) emit({ type: 'item', item });
					}
				}
				const live = call.value.docs['pi.live'] as LiveState;
				const message = live?.generation?.message;
				const text = message ? contentText(message.content) : '';
				if (text !== partial) {
					partial = text;
					emit({ type: 'partial', text });
				}
			},
			end() {}
		},
		context,
		{ min: 1 }
	);
	last = observer.value.entries.at(-1)?.id ?? 0;
	const submission = await submit(turn).catch((cause) => {
		observer.detach();
		throw cause;
	});
	async function finish() {
		try {
			const result = await submission.wait(context);
			// The greeting trigger belongs in the archive, not in later requests to the model.
			if (opening && result.type === 'input' && result.entry) {
				await conversation.submit(
					{
						type: 'write',
						entry: { kind: 'memex.greeted', edits: [{ target: result.entry, action: 'omit' }] }
					},
					context
				);
			}
			if (result.status === 'unanswered')
				emit({
					type: 'item',
					item: { key: `error-${result.id}`, kind: 'error', text: `Chat failed: ${result.reason}.` }
				});
			emit({ type: 'done' });
			if (!cancelled) controller.close();
		} catch (cause) {
			if (!cancelled) controller.error(cause);
		} finally {
			observer.detach();
		}
	}
	void finish();
	return new Response(body, {
		headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' }
	});
}
