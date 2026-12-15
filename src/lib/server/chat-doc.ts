import { defineDoc } from '@earendil-works/pi-durable';

// A Memex link grants access to the shared facts, not to another visitor's chat.
export const ChatDoc = defineDoc<{ memexId: string; token: string; messages: number }>({
	kind: 'memex.chat',
	version: 1,
	scope: 'conversation',
	history: 'latest',
	fork: 'initial',
	initial: () => ({ memexId: '', token: '', messages: 0 }),
	checkpointWhen: () => true
});
