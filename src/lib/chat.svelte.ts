import { SvelteMap } from 'svelte/reactivity';
import { isHttpError } from '@sveltejs/kit';
import * as remote from './chat.remote';
import type { EntryReference } from './contents';

function reason(cause: unknown) {
	return isHttpError(cause) ? cause.body.message : String(cause);
}

export class Chat {
	readonly memexId: string;
	conversation = $state.raw<Awaited<ReturnType<typeof remote.open>>>();
	draft = $state('');
	reference = $state.raw<EntryReference>();
	failure = $state<string>();
	// Remote commands' pending counts span all Memexes, not just this one.
	pending = $state(false);

	constructor(memexId: string) {
		this.memexId = memexId;
	}

	async restart() {
		const previous = this.conversation?.id;
		this.conversation = undefined;
		this.failure = undefined;
		this.pending = true;
		try {
			this.conversation = await remote.open({ memexId: this.memexId, previous });
		} catch (cause) {
			this.failure = reason(cause);
		} finally {
			this.pending = false;
		}
	}

	async send() {
		if (!this.conversation) throw new Error('No chat open.');
		const { draft, reference } = this;
		this.failure = undefined;
		this.pending = true;
		try {
			await remote.send({ ...this.conversation, text: draft.trim(), reference });
			if (this.draft === draft) this.draft = '';
			if (this.reference === reference) this.reference = undefined;
		} catch (cause) {
			this.failure = reason(cause);
		} finally {
			this.pending = false;
		}
	}
}

// Live queries belong to the mounted view, not to the tab's retained drafts.
const chats = new SvelteMap<string, Chat>();

export function chatFor(id: string) {
	return chats.getOrInsertComputed(id, (key) => new Chat(key));
}
