import type { Context } from '@earendil-works/chord/context';
import {
	defineTool,
	type ToolExecutionApi,
	type ToolExecutionResult
} from '@earendil-works/pi-durable';
import { ChatDoc } from './chat-doc';
import * as schema from './schemas';
import * as storage from './storage';

async function memexId(api: ToolExecutionApi, context: Context): Promise<string> {
	const chat = await api.snapshot(ChatDoc, api.conversationId, context);
	if (!chat?.memexId) throw new Error('Chat has no memex.');
	return chat.memexId;
}

export type ActivityDetails =
	{ entityId: string; text?: string } | { results: { id: string; text: string }[] };

function output(
	text: string,
	structuredOutput: ToolExecutionResult['structuredOutput'],
	details: ActivityDetails
): ToolExecutionResult {
	return {
		output: [{ type: 'text', text }],
		structuredOutput,
		details
	};
}

function line(kind: storage.Kind, item: { id: string; updatedAt: string; text: string }): string {
	return `- ${item.updatedAt.slice(0, 10)} [${kind}] ${item.id}: ${item.text}`;
}

const remember = defineTool({
	...schema.remember,
	execute: async ({ text }, api, context) => {
		const memory = storage.remember(await memexId(api, context), text);
		return output(`Remembered ${memory.id}.`, memory, { entityId: memory.id });
	}
});

const wonder = defineTool({
	...schema.wonder,
	execute: async ({ text }, api, context) => {
		const question = storage.wonder(await memexId(api, context), text);
		return output(`Recorded question ${question.id}.`, question, { entityId: question.id });
	}
});

const answer = defineTool({
	...schema.answer,
	execute: async ({ question, text }, api, context) => {
		const memory = storage.answer(await memexId(api, context), question, text);
		return output(`Answered question ${question}: remembered ${memory.id}.`, memory, {
			entityId: memory.id
		});
	}
});

const revise = defineTool({
	...schema.revise,
	execute: async ({ id, text }, api, context) => {
		const entry = storage.revise(await memexId(api, context), id, text);
		return output(`Revised ${id}.`, entry, { entityId: id });
	}
});

const forget = defineTool({
	...schema.forget,
	execute: async ({ id }, api, context) => {
		const text = storage.forget(await memexId(api, context), id);
		return output(`Forgot ${id}.`, undefined, { entityId: id, text });
	}
});

const search = defineTool({
	...schema.search,
	replay: 'safe',
	outputLimits: { maxBytes: Infinity, maxLines: Infinity },
	execute: async ({ queries }, api, context) => {
		const results = storage.search(await memexId(api, context), queries);
		const lines = [
			...results.memories.map((memory) => line('memory', memory)),
			...results.questions.map((question) => line('question', question))
		];
		return output(lines.length === 0 ? 'Nothing matches that search.' : lines.join('\n'), results, {
			results: [...results.memories, ...results.questions].map(({ id, text }) => ({ id, text }))
		});
	}
});

export const tools = [remember, wonder, answer, revise, forget, search];
