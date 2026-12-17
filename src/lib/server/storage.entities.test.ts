import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { create } from './memexes';
import { useFrozenClock } from '../../tests/clock';
import {
	answer,
	forget,
	remember,
	restore,
	revert,
	revise,
	revisionsOf,
	search,
	wonder
} from './storage';

const tick = useFrozenClock();

describe('entity storage', () => {
	let memex: string;

	beforeEach(() => {
		memex = create('Dinner plans', 'en');
	});

	describe('remember', () => {
		it('lists what was remembered as a fresh, unlinked memory', () => {
			const memory = remember(memex, 'Pizza on Friday');

			expect(memory.text).toBe('Pizza on Friday');
			expect(memory.answers).toBe(null);
			expect(memory.deletedAt).toBe(null);
			expect(memory.createdAt).toBe(memory.updatedAt);
			expect(search(memex, []).memories).toEqual([memory]);
		});

		it('yields two distinct entities for the same text, newest first, in the same millisecond', () => {
			const first = remember(memex, 'Pizza on Friday');
			const second = remember(memex, 'Pizza on Friday');

			expect(second.id).not.toBe(first.id);
			expect(search(memex, []).memories.map((memory) => memory.id)).toEqual([second.id, first.id]);
		});
	});

	describe('wonder', () => {
		it('records an open question', () => {
			const question = wonder(memex, 'When is pizza?');

			expect(question.text).toBe('When is pizza?');
			expect(question.deletedAt).toBe(null);
			expect(search(memex, []).questions).toEqual([question]);
		});
	});

	describe('answer', () => {
		it('stores a memory linked to the question, settling it', () => {
			const question = wonder(memex, 'When is pizza?');

			const memory = answer(memex, question.id, 'Pizza on Friday');

			expect(memory.answers).toBe(question.id);
			expect(search(memex, []).memories).toEqual([memory]);
			expect(search(memex, []).questions).toEqual([]);
		});

		it('rejects a second answer but lets a correction revise the first answer', () => {
			const question = wonder(memex, 'When is pizza?');
			const memory = answer(memex, question.id, 'Pizza on Friday');

			expect(() => answer(memex, question.id, 'Pizza on Saturday')).toThrow(
				`Question "${question.id}" is already settled by memory "${memory.id}".`
			);
			expect(search(memex, []).memories).toEqual([memory]);

			const revised = revise(memex, memory.id, 'Pizza on Saturday');

			expect(revised).toMatchObject({
				id: memory.id,
				text: 'Pizza on Saturday',
				answers: question.id
			});
			expect(search(memex, [])).toEqual({ memories: [revised], questions: [] });
		});

		it('cannot answer a question outside the memex, a dismissed question, or a memory', () => {
			const foreign = wonder(create('Other plans', 'en'), 'Who is cooking?');
			const dismissed = wonder(memex, 'When is pizza?');
			const memory = remember(memex, 'Pizza on Friday');
			forget(memex, dismissed.id);

			for (const { id } of [foreign, dismissed, memory]) {
				expect(() => answer(memex, id, 'Pizza on Saturday')).toThrow(
					`No question with id "${id}".`
				);
			}
			expect(search(memex, [])).toEqual({ memories: [memory], questions: [] });
		});

		it('throws for an unknown question id', () => {
			const id = randomUUID();
			expect(() => answer(memex, id, 'Pizza on Friday')).toThrow(`No question with id "${id}".`);
		});
	});

	describe('revise', () => {
		it('replaces the text while keeping identity and creation time', () => {
			const memory = remember(memex, 'Pizza on Friday');
			const revisedAt = tick();

			const revised = revise(memex, memory.id, 'Pizza on Saturday');

			expect(revised.id).toBe(memory.id);
			expect(revised.text).toBe('Pizza on Saturday');
			expect(revised.createdAt).toBe(memory.createdAt);
			expect(revised.updatedAt).toBe(revisedAt);
			expect(search(memex, []).memories).toEqual([revised]);
		});

		it('replaces the text of a question the same way', () => {
			const question = wonder(memex, 'When is pizza?');
			const revisedAt = tick();

			const revised = revise(memex, question.id, 'When is supper?');

			expect(revised.id).toBe(question.id);
			expect(revised.text).toBe('When is supper?');
			expect(revised.createdAt).toBe(question.createdAt);
			expect(revised.updatedAt).toBe(revisedAt);
			expect(search(memex, []).questions).toEqual([revised]);
		});

		it('keeps the latest revision when two arrive in the same millisecond', () => {
			const memory = remember(memex, 'Old text');
			revise(memex, memory.id, 'Middle text');
			revise(memex, memory.id, 'New text');

			expect(search(memex, []).memories.map((listed) => listed.text)).toEqual(['New text']);
		});
	});

	describe('forget', () => {
		it('hides a memory until deleted revisions are included', () => {
			const memory = remember(memex, 'Pizza on Friday');
			const deletedAt = tick();

			forget(memex, memory.id);

			expect(search(memex, []).memories).toEqual([]);

			const [gone] = search(memex, [], true).memories;
			expect(gone.id).toBe(memory.id);
			expect(gone.text).toBe('Pizza on Friday');
			expect(gone.deletedAt).toBe(deletedAt);
		});

		it('hides a question until deleted revisions are included', () => {
			const question = wonder(memex, 'When is pizza?');
			const deletedAt = tick();

			forget(memex, question.id);

			expect(search(memex, []).questions).toEqual([]);

			const [gone] = search(memex, [], true).questions;
			expect(gone.id).toBe(question.id);
			expect(gone.deletedAt).toBe(deletedAt);
		});

		it('keeps a question answered after its answering memory is forgotten', () => {
			const question = wonder(memex, 'When is pizza?');
			const memory = answer(memex, question.id, 'Pizza on Friday');

			forget(memex, memory.id);

			expect(() => answer(memex, question.id, 'Pizza on Saturday')).toThrow(
				`Question "${question.id}" is already settled by memory "${memory.id}".`
			);
			expect(search(memex, [])).toEqual({ memories: [], questions: [] });
		});
	});

	describe('restore', () => {
		it('revives a forgotten entity together with its history', () => {
			const memory = remember(memex, 'Pizza on Friday');
			revise(memex, memory.id, 'Pizza on Saturday');
			forget(memex, memory.id);
			expect(search(memex, []).memories).toEqual([]);

			restore(memex, memory.id);

			expect(search(memex, []).memories.map((listed) => listed.text)).toEqual([
				'Pizza on Saturday'
			]);
		});

		it('throws for an entity that is not forgotten', () => {
			const memory = remember(memex, 'Pizza on Friday');
			expect(() => restore(memex, memory.id)).toThrow(
				`No forgotten memory or question with id "${memory.id}".`
			);
		});
	});

	describe('revert', () => {
		it('brings a past revision back as a new, current one', () => {
			const memory = remember(memex, 'Pizza on Friday');
			tick();
			revise(memex, memory.id, 'Pizza on Saturday');
			const oldest = revisionsOf(memex, [memory.id]).at(-1)!;

			revert(memex, memory.id, oldest.seq);

			expect(search(memex, []).memories.map((listed) => listed.text)).toEqual(['Pizza on Friday']);
			expect(revisionsOf(memex, [memory.id]).map((revision) => revision.text)).toEqual([
				'Pizza on Friday',
				'Pizza on Saturday',
				'Pizza on Friday'
			]);
		});

		it('throws for a revision that does not belong to the entity', () => {
			const memory = remember(memex, 'Pizza on Friday');
			expect(() => revert(memex, memory.id, 99999)).toThrow(`No revision 99999 of "${memory.id}".`);
		});
	});

	it('throws when revising or forgetting an unknown id', () => {
		const id = randomUUID();
		expect(() => revise(memex, id, 'Pizza on Friday')).toThrow(
			`No memory or question with id "${id}".`
		);
		expect(() => forget(memex, id)).toThrow(`No memory or question with id "${id}".`);
	});

	it('keeps one memex from listing the entities of another', () => {
		const other = create('Dinner plans', 'en');
		const memory = remember(memex, 'Pizza on Friday');
		const otherMemory = remember(other, 'Pizza on Friday');

		expect(search(memex, []).memories.map((m) => m.id)).toEqual([memory.id]);
		expect(search(other, []).memories.map((m) => m.id)).toEqual([otherMemory.id]);

		expect(() => forget(memex, otherMemory.id)).toThrow(
			`No memory or question with id "${otherMemory.id}".`
		);
	});
});
