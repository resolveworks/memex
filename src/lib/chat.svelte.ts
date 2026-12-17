import { SvelteMap } from 'svelte/reactivity';
import { isHttpError } from '@sveltejs/kit';
import * as remote from './chat.remote';

function reason(cause: unknown) {
	return isHttpError(cause) ? cause.body.message : String(cause);
}

export class Chat {
	readonly memexId: string;
	ref = $state.raw<Awaited<ReturnType<typeof remote.open>>>();
	draft = $state('');
	reply = $state.raw<{ id: string; text: string }>();
	failure = $state<string>();
	// Remote commands' pending counts span all Memexes, not just this one.
	pending = $state(false);

	constructor(memexId: string) {
		this.memexId = memexId;
	}

	async restart() {
		const previous = this.ref?.id;
		this.ref = undefined;
		this.failure = undefined;
		this.pending = true;
		try {
			this.ref = await remote.open({ memexId: this.memexId, previous });
		} catch (cause) {
			this.failure = reason(cause);
		} finally {
			this.pending = false;
		}
	}

	async send() {
		if (!this.ref) throw new Error('No chat open.');
		const { draft, reply } = this;
		this.failure = undefined;
		this.pending = true;
		try {
			await remote.send({ ...this.ref, text: draft.trim(), reply });
			if (this.draft === draft) this.draft = '';
			if (this.reply === reply) this.reply = undefined;
		} catch (cause) {
			this.failure = reason(cause);
		} finally {
			this.pending = false;
		}
	}
}

// Only the browser's chat page and the Contents reply action access this map.
// Live queries belong to the mounted view, not to the tab's retained drafts.
const chats = new SvelteMap<string, Chat>();

export function chatFor(id: string) {
	return chats.getOrInsertComputed(id, (key) => new Chat(key));
}
