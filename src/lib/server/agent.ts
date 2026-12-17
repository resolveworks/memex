import { randomUUID } from 'node:crypto';
import { BACKGROUND_CONTEXT as context } from '@earendil-works/chord/context';
import {
	configure,
	ConversationBusy,
	createRegistry,
	defineEntry,
	defineExtension,
	GenerationTask,
	Harness,
	hook,
	section,
	type ConversationId,
	type InputSubmissionDraft
} from '@earendil-works/pi-durable';
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node';
import { error, type Cookies } from '@sveltejs/kit';
import { MAX_MESSAGE_WORDS, MAX_USER_MESSAGES } from '$app/env/public';
import { wordCount } from '#lib/chat-limits.js';
import { ChatDoc } from './chat-doc';
import { models } from './llm';
import { requireMemex } from './memexes';
import { greeting, systemPrompt } from './prompt';
import { openQuestion } from './storage';
import { tools } from './tools';

const session = 'chat-session';
let harness: Harness;

const memex = defineExtension({
	name: 'memex',
	tools,
	sections: [
		section(
			'memex',
			async ({ read, conversationId }, ctx) => {
				const chat = await read.snapshot(ChatDoc, conversationId, ctx);
				if (!chat) throw new Error('Chat has no memex.');
				return systemPrompt(requireMemex(chat.memexId).language);
			},
			{ tag: false }
		)
	],
	hooks: [
		hook(GenerationTask, {
			// The opening instruction belongs in the archive, not in subsequent model requests.
			async beforeRequest({ messages }, api, ctx) {
				const chat = await api.snapshot(ChatDoc, api.conversationId, ctx);
				if (!chat?.messages) return;
				const [opening] = (await api.entries({ order: 'ascending' }, 1, undefined, ctx)).items;
				const trigger = opening.model?.[0];
				if (opening.kind !== 'memex.greeting' || trigger?.role !== 'user') return;
				return {
					messages: messages.filter(
						(m) =>
							!(
								m.role === 'user' &&
								m.timestamp === trigger.timestamp &&
								m.content === trigger.content
							)
					)
				};
			}
		})
	]
});

export async function start() {
	const registry = createRegistry();
	registry.install(memex);
	const storage = await openNodeSqliteStorage('data/conversations.db');
	harness = await Harness.open(
		storage,
		{
			models,
			registry,
			// Diagnostics may include private messages or provider credentials.
			onReport: ({ kind }) => console.error('Memex Durable:', kind)
		},
		context
	);
	harness.resume();
	return harness;
}

export type Chat = { memexId: string; id: number };
export type Opening = { memexId: string; previous?: number };
export type ChatInput = Chat & { text: string; reply?: { id: string; text: string } };
export const ReplyEntry = defineEntry<{ text: string; question: string }>('memex.reply');

// Establish the cookie before navigation can launch overlapping first chats.
export function startChatSession(cookies: Cookies) {
	if (!cookies.get(session)) cookies.set(session, randomUUID(), { path: '/', httpOnly: true });
}

function check(chat: { memexId: string; token: string } | undefined, ref: Chat, cookies: Cookies) {
	if (!chat || chat.memexId !== ref.memexId || !chat.token || chat.token !== cookies.get(session))
		error(404, 'No such chat.');
}

export async function existing(ref: Chat, cookies: Cookies) {
	if (typeof ref?.memexId !== 'string' || !Number.isSafeInteger(ref.id) || ref.id < 1)
		error(400, 'Invalid chat.');
	const id = ref.id as ConversationId;
	check(await harness.snapshot(ChatDoc, id, context), ref, cookies);
	const conversation = await harness.conversation(id, context);
	if (!conversation) error(404, 'No such chat.');
	return conversation;
}

export async function openChat(input: Opening, cookies: Cookies, locale: string): Promise<Chat> {
	if (typeof input?.memexId !== 'string') error(400, 'Invalid chat.');
	const { memexId, previous } = input;
	const store = requireMemex(memexId);
	if (previous !== undefined) {
		const ref = { memexId, id: previous };
		const old = await existing(ref, cookies);
		await old.commit(async (tx) => {
			const chat = await tx.doc(ChatDoc, old.id);
			check(chat, ref, cookies);
			chat.token = '';
		}, context);
		await old.abort(context);
	}
	const token = cookies.get(session);
	if (!token) error(400, 'Missing chat session.');
	const { instructions, trigger } = greeting(store, locale);
	const conversation = await harness.createConversation(
		{
			ownership: { kind: 'ownerless' },
			agent: {
				model: { provider: 'deepseek', modelId: 'deepseek-flash' },
				instructions,
				tools: []
			},
			init: async (tx, id) => {
				const chat = await tx.doc(ChatDoc, id);
				chat.memexId = memexId;
				chat.token = token;
			}
		},
		context
	);
	await conversation.submit(
		{ type: 'input', content: trigger, entry: { kind: 'memex.greeting' } },
		context
	);
	return { memexId, id: conversation.id };
}

function userInput({ memexId, text, reply }: ChatInput): InputSubmissionDraft {
	const input = { type: 'input', content: text, whenBusy: 'reject' } as const;
	if (reply === undefined) return input;
	if (typeof reply?.id !== 'string' || typeof reply.text !== 'string') error(400, 'Invalid reply.');
	const question = openQuestion(memexId, reply.id);
	if (!question || question.text !== reply.text)
		error(409, 'This question has changed or is no longer open.');
	return {
		...input,
		content: `Reply to open question ${question.id}: ${JSON.stringify(question.text)}\n\n${text}`,
		entry: { kind: ReplyEntry.kind, data: { text, question: question.text } }
	};
}

export async function sendMessage(input: ChatInput, cookies: Cookies) {
	if (typeof input?.text !== 'string' || !input.text.trim()) error(400, 'Invalid chat message.');
	if (wordCount(input.text) > MAX_MESSAGE_WORDS)
		error(413, `A message can hold at most ${MAX_MESSAGE_WORDS} words.`);
	const conversation = await existing(input, cookies);
	try {
		await conversation.commit(async (tx) => {
			const chat = await tx.doc(ChatDoc, conversation.id);
			check(chat, input, cookies);
			if (chat.messages >= MAX_USER_MESSAGES)
				error(429, `A chat can hold at most ${MAX_USER_MESSAGES} messages.`);
			// Only a real user turn can enable tools. A rejected input rolls this back too.
			if (!chat.messages) await configure(tx, conversation.id, { tools: null });
			chat.messages++;
			await conversation.admit(tx, userInput(input));
		}, context);
	} catch (cause) {
		if (cause instanceof ConversationBusy) error(409, 'Chat is busy.');
		throw cause;
	}
}
