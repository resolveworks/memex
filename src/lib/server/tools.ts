import type { Context } from '@earendil-works/chord/context';
import {
	defineTool,
	type ToolExecutionApi,
	type ToolExecutionResult
} from '@earendil-works/pi-durable';
import { Type } from 'typebox';
import { ChatDoc } from './chat-doc';
import * as storage from './storage';

async function memexId(api: ToolExecutionApi, context: Context): Promise<string> {
	const chat = await api.snapshot(ChatDoc, api.conversationId, context);
	if (!chat?.memexId) throw new Error('Chat has no memex.');
	return chat.memexId;
}

function output(text: string, entityId?: string): ToolExecutionResult {
	return { output: [{ type: 'text', text }], details: entityId ? { entityId } : null };
}

function line(kind: storage.Kind, item: { id: string; updatedAt: string; text: string }): string {
	return `- ${item.updatedAt.slice(0, 10)} [${kind}] ${item.id}: ${item.text}`;
}

const remember = defineTool({
	name: 'remember',
	description:
		'Store a fact the user wants remembered as a new memory. Call it whenever the intent to persist is clear — don\'t wait for the word "remember".',
	parameters: Type.Object({
		text: Type.String({
			description: 'One self-contained fact in plain prose, e.g. "Prefers loose-leaf tea."'
		})
	}),
	execute: async ({ text }, api, context) => {
		const memory = storage.remember(await memexId(api, context), text);
		return output(`Remembered ${memory.id}.`, memory.id);
	}
});

const wonder = defineTool({
	name: 'wonder',
	description: 'Record a question the user asked that the memories cannot answer.',
	parameters: Type.Object({
		text: Type.String({ description: 'The open question, self-contained.' })
	}),
	execute: async ({ text }, api, context) => {
		const question = storage.wonder(await memexId(api, context), text);
		return output(`Recorded question ${question.id}.`, question.id);
	}
});

const answer = defineTool({
	name: 'answer',
	description: 'Store a fact that settles a recorded open question, linking the memory to it.',
	parameters: Type.Object({
		question: Type.String({
			description: 'Id of the question this answers, from search results.'
		}),
		text: Type.String({ description: 'One self-contained fact in plain prose.' })
	}),
	execute: async ({ question, text }, api, context) => {
		const memory = storage.answer(await memexId(api, context), question, text);
		return output(`Answered question ${question}: remembered ${memory.id}.`, memory.id);
	}
});

const revise = defineTool({
	name: 'revise',
	description:
		"Replace a memory's text, or reword a question, keeping its id and any question it answers. To update a fact, prefer this over remembering a near-copy.",
	parameters: Type.Object({
		id: Type.String({
			description: 'Id of the memory or question to revise, from search results.'
		}),
		text: Type.String({
			description: 'The new text in full — the current fact or question.'
		})
	}),
	execute: async ({ id, text }, api, context) => {
		storage.revise(await memexId(api, context), id, text);
		return output(`Revised ${id}.`, id);
	}
});

const forget = defineTool({
	name: 'forget',
	description: 'Remove a memory or dismiss a question by id.',
	parameters: Type.Object({
		id: Type.String({
			description: 'Id of the memory or question to remove, from search results.'
		})
	}),
	execute: async ({ id }, api, context) => {
		storage.forget(await memexId(api, context), id);
		return output(`Forgot ${id}.`, id);
	}
});

const search = defineTool({
	name: 'search',
	replay: 'safe',
	description:
		'Return every memory and open question containing any word in any of the queries. Put every angle into one call: distinctive words, key words, synonyms, broader and narrower terms. No hits: reword and search again.',
	parameters: Type.Object({
		queries: Type.Array(Type.String(), {
			description: 'Each is split into words; an entry containing any word of any query matches.'
		})
	}),
	outputLimits: { maxBytes: Infinity, maxLines: Infinity },
	execute: async ({ queries }, api, context) => {
		const { memories, questions } = storage.search(await memexId(api, context), queries);
		const lines = [
			...memories.map((memory) => line('memory', memory)),
			...questions.map((question) => line('question', question))
		];
		return output(lines.length === 0 ? 'Nothing matches that search.' : lines.join('\n'));
	}
});

export const tools = [remember, wonder, answer, revise, forget, search];
