import { BACKGROUND_CONTEXT, withAbortSignal } from '@earendil-works/chord/context';
import { contentText, type ToolResultMessage } from '@earendil-works/pi-ai';
import type { ConversationView, LiveState } from '@earendil-works/pi-durable';
import type { Cookies } from '@sveltejs/kit';
import type { ActivityItem } from '#lib/Activity.svelte';
import type { ActivityDetails } from './tools';
import type { Item } from '#lib/ChatMessage.svelte';
import { existing, ReferenceEntry, type Chat } from './agent';

/** Only displayable chat data crosses the server boundary, never the raw watch or its deltas. */
function display(view: ConversationView) {
	const messages: Item[] = [];
	const calls = new Map<string, ActivityItem>();
	for (const entry of view.entries) {
		if (ReferenceEntry.is(entry)) {
			messages.push({ key: `user-${entry.id}`, kind: 'user', ...entry.data });
			continue;
		}
		for (const message of entry.model ?? []) {
			if (message.role === 'user' && entry.kind === 'pi.user') {
				messages.push({
					key: `user-${entry.id}`,
					kind: 'user',
					text: contentText(message.content)
				});
			}
			if (
				message.role === 'assistant' &&
				message.stopReason !== 'error' &&
				message.stopReason !== 'aborted'
			) {
				const text = contentText(message.content);
				if (text) messages.push({ key: `assistant-${entry.id}`, kind: 'assistant', text });
				for (const part of message.content) {
					if (part.type !== 'toolCall') continue;
					const { queries, text } = part.arguments;
					const call: Item = {
						key: `tool-${entry.id}-${part.id}`,
						kind: 'tool',
						name: part.name as ActivityItem['name'],
						status: 'running',
						text: Array.isArray(queries) ? queries.join(' · ') : (text as string | undefined)
					};
					calls.set(part.id, call);
					messages.push(call);
				}
			}
			if (message.role === 'toolResult') {
				const call = calls.get(message.toolCallId);
				if (!call) continue;
				call.status = message.isError ? 'failed' : 'done';
				if (!message.isError)
					Object.assign(call, (message as ToolResultMessage<ActivityDetails>).details);
			}
		}
	}
	const live = view.docs['pi.live'] as LiveState;
	if (live.runFailure) {
		messages.push({
			key: `error-${live.runFailure.taskId}`,
			kind: 'error',
			text: `Chat failed: ${live.runFailure.reason}.`
		});
	}
	const partial = live.generation?.message;
	return { messages, busy: !!live.run, streaming: partial ? contentText(partial.content) : '' };
}

export async function* watchChat(ref: Chat, cookies: Cookies, signal: AbortSignal) {
	const conversation = await existing(ref, cookies);
	// Chats are turn-limited. Reconnect with the entire chat, including long tool rounds.
	const watch = await conversation.watch(withAbortSignal(signal, BACKGROUND_CONTEXT), {
		min: Number.MAX_SAFE_INTEGER,
		max: Number.MAX_SAFE_INTEGER
	});
	const { readable, writable } = new TransformStream<ConversationView, ConversationView>();
	const writer = writable.getWriter();
	watch.start(async (call) => {
		if (call.kind === 'value') await writer.write(call.value);
	});
	void watch.closed.then((end) => {
		if (end.kind === 'stopped') return writer.abort();
		return 'error' in end ? writer.abort(end.error) : writer.close();
	});
	try {
		yield display(watch.value);
		for await (const view of readable.values({ preventCancel: true })) yield display(view);
	} finally {
		await watch.stop();
	}
}
