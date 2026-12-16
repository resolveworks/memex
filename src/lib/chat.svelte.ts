import { isHttpError } from '@sveltejs/kit';
import { MAX_USER_MESSAGES } from '$app/env/public';
import * as remote from './chat.remote';

let current: { memexId: string; question?: string } | undefined;
let ref = $state.raw<Awaited<ReturnType<typeof remote.open>>>();
let failure = $state<string>();
const live = $derived(ref && remote.transcript(ref));
const messages = $derived(live?.current?.messages ?? []);
const remaining = $derived(
	MAX_USER_MESSAGES - messages.filter((item) => item.kind === 'user').length
);

export const chat = {
	get messages() {
		return messages;
	},
	get remaining() {
		return remaining;
	},
	get full() {
		return remaining <= 0;
	},
	get streaming() {
		return live?.current?.streaming ?? '';
	},
	get error() {
		return failure ?? live?.error?.message;
	},
	get busy() {
		return !!(remote.open.pending || remote.send.pending || live?.loading || live?.current?.busy);
	},
	get ready() {
		return !!live?.current && !live.error && !this.busy && !this.full;
	}
};

function reason(cause: unknown) {
	return isHttpError(cause) ? cause.body.message : String(cause);
}

async function restart(memexId: string, question?: string) {
	const previous = ref?.memexId === memexId ? ref.id : undefined;
	const opening = { memexId, question };
	current = opening;
	ref = undefined;
	failure = undefined;
	try {
		const opened = await remote.open({ ...opening, previous });
		if (current === opening) ref = opened;
	} catch (cause) {
		if (current === opening) failure = reason(cause);
	}
}

export async function open(id: string, question?: string) {
	if (current?.memexId === id && current.question === question) return;
	await restart(id, question);
}

export async function clear() {
	// The locale can change before a chat has been opened.
	if (current) await restart(current.memexId);
}

export async function send(text: string) {
	if (!ref) throw new Error('No chat open.');
	const target = ref;
	failure = undefined;
	try {
		await remote.send({ ...target, text });
		return target === ref;
	} catch (cause) {
		if (target === ref) failure = reason(cause);
		return false;
	}
}
