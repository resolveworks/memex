import type { Item } from './ChatMessage.svelte';

export type ChatKey = { id: number; token: string };
export type ChatRequest =
	| { type: 'open'; question?: string; previous?: ChatKey }
	| { type: 'send'; chat: ChatKey; text: string };

export type ChatEvent =
	| { type: 'chat'; chat: ChatKey }
	| { type: 'partial'; text: string }
	| { type: 'item'; item: Item }
	| { type: 'done' };
