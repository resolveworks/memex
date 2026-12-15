import { randomUUID } from 'node:crypto';
import { BACKGROUND_CONTEXT as context } from '@earendil-works/chord/context';
import {
	ConversationBusy,
	createRegistry,
	defineExtension,
	Harness,
	type Conversation,
	type ConversationId,
	type Submission
} from '@earendil-works/pi-durable';
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node';
import { error } from '@sveltejs/kit';
import { MAX_USER_MESSAGES } from '$app/env/private';
import type { ChatKey, ChatRequest } from '#lib/chat.js';
import { ChatDoc } from './chat-doc';
import { models } from './llm';
import type { Memex } from './memexes';
import { greeting } from './prompt';
import { tools } from './tools';

let instance: Promise<Harness> | undefined;

async function start() {
	const registry = createRegistry();
	registry.install(defineExtension({ name: 'memex', tools }));
	const storage = await openNodeSqliteStorage('data/conversations.db');
	const harness = await Harness.open(storage, { models, registry }, context);
	harness.resume();
	return harness;
}

export function agent() {
	return (instance ??= start());
}

async function existing(harness: Harness, memexId: string, key: ChatKey) {
	const id = key.id as ConversationId;
	const doc = await harness.snapshot(ChatDoc, id, context);
	if (!doc || doc.memexId !== memexId || !doc.token || doc.token !== key.token)
		error(404, 'No such chat.');
	const conversation = await harness.conversation(id, context);
	if (!conversation) error(404, 'No such chat.');
	return conversation;
}

export interface Turn {
	harness: Harness;
	conversation: Conversation;
	key: ChatKey;
	content: string;
	opening: boolean;
}

export async function prepare(memex: Memex, locale: string, request: ChatRequest): Promise<Turn> {
	const harness = await agent();
	if (request.type === 'send') {
		const conversation = await existing(harness, memex.id, request.chat);
		return { harness, conversation, key: request.chat, content: request.text, opening: false };
	}
	if (request.previous) {
		const previous = await existing(harness, memex.id, request.previous);
		await previous.commit(async (tx) => {
			(await tx.doc(ChatDoc, previous.id)).token = '';
		}, context);
		await previous.abort(context);
	}
	const { instructions, trigger } = greeting(memex, locale, request.question);
	const token = randomUUID();
	const conversation = await harness.createConversation(
		{
			ownership: { kind: 'ownerless' },
			agent: { model: { provider: 'deepseek', modelId: 'deepseek-flash' }, instructions },
			init: async (tx, id) => {
				const chat = await tx.doc(ChatDoc, id);
				chat.memexId = memex.id;
				chat.token = token;
			}
		},
		context
	);
	return {
		harness,
		conversation,
		key: { id: conversation.id, token },
		content: trigger,
		opening: true
	};
}

/** Count only real user turns, in the same commit that accepts the input. */
export async function submit({
	harness,
	conversation,
	key,
	content,
	opening
}: Turn): Promise<Submission> {
	try {
		const id = await conversation.commit(async (tx) => {
			const chat = await tx.doc(ChatDoc, conversation.id);
			if (chat.token !== key.token) error(404, 'No such chat.');
			if (!opening) {
				if (chat.messages >= Number(MAX_USER_MESSAGES))
					error(429, `A chat can hold at most ${MAX_USER_MESSAGES} messages.`);
				chat.messages++;
			}
			return conversation.admit(tx, {
				type: 'input',
				content,
				whenBusy: 'reject',
				entry: opening ? { kind: 'memex.greeting' } : undefined
			});
		}, context);
		const submission = await harness.submission(id, context);
		if (!submission) throw new Error('Missing chat submission.');
		return submission;
	} catch (cause) {
		if (cause instanceof ConversationBusy) error(409, 'Chat is busy.');
		throw cause;
	}
}
