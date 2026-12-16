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

export const remember = {
	name: 'remember',
	description:
		'Store a fact the user wants remembered as a new memory. Call it whenever the intent to persist is clear — don\'t wait for the word "remember".',
	parameters: Type.Object({
		text: Type.String({
			description: 'One self-contained fact in plain prose, e.g. "Prefers loose-leaf tea."'
		})
	}),
	structuredOutputSchema: Memory
};

export const wonder = {
	name: 'wonder',
	description: 'Record a question the user asked that the memories cannot answer.',
	parameters: Type.Object({
		text: Type.String({ description: 'The open question, self-contained.' })
	}),
	structuredOutputSchema: Question
};

export const answer = {
	name: 'answer',
	description: 'Store a fact that settles a recorded open question, linking the memory to it.',
	parameters: Type.Object({
		question: Type.String({
			format: 'uuid',
			description: 'Id of the question this answers, from search results.'
		}),
		text: Type.String({ description: 'One self-contained fact in plain prose.' })
	}),
	structuredOutputSchema: Memory
};

export const revise = {
	name: 'revise',
	description:
		"Replace a memory's text, or reword a question, keeping its id and any question it answers. To update a fact, prefer this over remembering a near-copy.",
	parameters: Type.Object({
		id: Type.String({
			format: 'uuid',
			description: 'Id of the memory or question to revise, from search results.'
		}),
		text: Type.String({
			description: 'The new text in full — the current fact or question.'
		})
	}),
	structuredOutputSchema: Type.Union([Memory, Question])
};

export const forget = {
	name: 'forget',
	description: 'Remove a memory or dismiss a question by id.',
	parameters: Type.Object({
		id: Type.String({
			format: 'uuid',
			description: 'Id of the memory or question to remove, from search results.'
		})
	})
};

export const search = {
	name: 'search',
	description:
		'Return every memory and open question containing any word in any of the queries. Put every angle into one call: distinctive words, key words, synonyms, broader and narrower terms. No hits: reword and search again.',
	parameters: Type.Object({
		queries: Type.Array(Type.String(), {
			description: 'Each is split into words; an entry containing any word of any query matches.'
		})
	}),
	structuredOutputSchema: Type.Object({
		memories: Type.Array(Memory),
		questions: Type.Array(Question)
	})
};
export type SearchResults = Type.Static<typeof search.structuredOutputSchema>;
