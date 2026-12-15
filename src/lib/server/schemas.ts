import { Type } from 'typebox';

const id = Type.String({ format: 'uuid' });
const timestamp = Type.String({ format: 'date-time' });
const entry = {
	id,
	text: Type.String(),
	createdAt: timestamp,
	updatedAt: timestamp,
	deletedAt: Type.Union([timestamp, Type.Null()])
};

export const Memory = Type.Object({
	...entry,
	answers: Type.Union([id, Type.Null()], {
		description: 'The question this memory answers, or null.'
	})
});
export type Memory = Type.Static<typeof Memory>;

export const Question = Type.Object(entry, { additionalProperties: false });
export type Question = Type.Static<typeof Question>;

const fact = Type.String({
	description: 'One self-contained fact in plain prose, e.g. "Prefers loose-leaf tea."'
});
const entryId = Type.String({
	format: 'uuid',
	description: 'Memory or question ID from search results.'
});

export const remember = {
	name: 'remember',
	description:
		'Store a new fact when the intent to persist is clear. Use revise instead for a changed fact, or answer if it settles an open question.',
	parameters: Type.Object({ text: fact }),
	structuredOutputSchema: Memory
};

export const wonder = {
	name: 'wonder',
	description:
		'Record a question the user asked only if the memories cannot answer it and it is not already open.',
	parameters: Type.Object({
		text: Type.String({ description: 'The open question, self-contained.' })
	}),
	structuredOutputSchema: Question
};

export const answer = {
	name: 'answer',
	description:
		'Store a fact that settles an open question, linking the memory to it. Forgetting the answer does not reopen the question.',
	parameters: Type.Object({
		question: Type.String({ format: 'uuid', description: 'Open question ID from search results.' }),
		text: fact
	}),
	structuredOutputSchema: Memory
};

export const revise = {
	name: 'revise',
	description:
		"Replace a memory's text, or reword a question, keeping its ID, history and any question it answers. Do not also remember the same fact.",
	parameters: Type.Object({
		id: entryId,
		text: Type.String({ description: 'The new text in full — the current fact or question.' })
	}),
	structuredOutputSchema: Type.Union([Memory, Question])
};

export const forget = {
	name: 'forget',
	description:
		'Remove a memory or dismiss a question for everyone sharing the Memex. Its history is retained for restoration.',
	parameters: Type.Object({ id: entryId })
};

export const search = {
	name: 'search',
	description:
		'Return live memories and open questions, most recently updated first. Put distinctive words, synonyms, broader and narrower terms in one search. No hits: reword and search again.',
	parameters: Type.Object({
		queries: Type.Array(Type.String(), {
			description:
				'An entry matches if its text contains any word from any query. An empty list returns everything.'
		})
	}),
	structuredOutputSchema: Type.Object({
		memories: Type.Array(Memory),
		questions: Type.Array(Question)
	})
};
export type SearchResults = Type.Static<typeof search.structuredOutputSchema>;
