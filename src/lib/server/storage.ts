import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { stopwords } from '#lib/languages.js';
import { PAGE_SIZE } from '#lib/page.js';
import { db } from './db';
import { revisions } from './db/schema';
import type { Memory, Question, SearchResults } from './schemas';
import { searchKey, tokenize } from './tokenize';

type Revision = typeof revisions.$inferSelect;

export type Kind = Revision['kind'];

/** One resolved entity as the contents view lists it. */
export interface Entry {
	id: string;
	kind: Kind;
	text: string;
	createdAt: string;
	updatedAt: string;
	deletedAt: string | null;
}

/** One revision of an entity, for the contents view's history. */
export interface RevisionView {
	seq: number;
	text: string;
	createdAt: string;
	deletedAt: string | null;
}

export interface TermCount {
	term: string;
	count: number;
}

interface Resolved {
	row: Revision;
	made: string;
}

function now(): string {
	return new Date().toISOString();
}

/**
 * A memex's revisions ranked per entity. `made` is the entity's first
 * timestamp; `rn` counts live rows before deleted ones and newest first, so
 * `rn = 1` is the revision that speaks for the entity.
 */
function ranked(memexId: string) {
	return sql`
		select
			r.seq,
			r.entity_id,
			r.memex_id,
			r.kind,
			r.text,
			r.answers,
			r.created_at,
			r.deleted_at,
			min(r.created_at) over (partition by r.entity_id) as made,
			row_number() over (
				partition by r.entity_id
				order by (r.deleted_at is null) desc, r.seq desc
			) as rn
		from revisions r
		where r.memex_id = ${memexId}
	`;
}

interface Choice {
	kind?: Kind;
	includeDeleted?: boolean;
	/** Restrict to entities whose text contains a word of any query. */
	queries?: string[];
	limit?: number;
	offset?: number;
	id?: string;
	/** Order arbitrarily rather than newest first; pair with `limit` to pick one. */
	random?: boolean;
}

/**
 * The speaking row of every entity matching a choice, shared by resolution and
 * counting so a page and its total always agree.
 */
function conditions({ id, kind, includeDeleted = false, queries = [] }: Choice) {
	const terms = queries.flatMap(tokenize).map(searchKey);
	return sql`
		w.rn = 1
		${id === undefined ? sql`` : sql`and w.entity_id = ${id}`}
		${kind === undefined ? sql`` : sql`and w.kind = ${kind}`}
		${includeDeleted ? sql`` : sql`and w.deleted_at is null`}
		and not exists (
			select 1 from revisions a
			where a.kind = 'memory' and a.answers = w.entity_id
		)
		${
			terms.length === 0
				? sql``
				: sql`and (${sql.join(
						terms.map((term) => sql`instr(casefold(w.text), ${term}) > 0`),
						sql` or `
					)})`
		}
	`;
}

/**
 * The revision that speaks for each entity: its latest live one, or its latest
 * revision overall when forgotten entities count and no live one remains.
 * Answered questions never resolve, whether their answer is live or forgotten.
 */
function resolve(memexId: string, choice: Choice = {}): Resolved[] {
	const { limit, offset, random } = choice;
	const rows = db.all<Revision & { made: string }>(sql`
		with ranked as (${ranked(memexId)})
		select
			w.seq,
			w.entity_id as entityId,
			w.memex_id as memexId,
			w.kind,
			w.text,
			w.answers,
			w.created_at as createdAt,
			w.deleted_at as deletedAt,
			w.made
		from ranked w
		where ${conditions(choice)}
		order by ${random ? sql`random()` : sql`w.seq desc`}
		${limit === undefined ? sql`` : sql`limit ${limit}`}
		${offset === undefined ? sql`` : sql`offset ${offset}`}
	`);
	return rows.map((row) => ({ row, made: row.made }));
}

function toMemory({ row, made }: Resolved): Memory {
	return {
		id: row.entityId,
		text: row.text,
		createdAt: made,
		updatedAt: row.createdAt,
		answers: row.answers,
		deletedAt: row.deletedAt
	};
}

function toQuestion({ row, made }: Resolved): Question {
	return {
		id: row.entityId,
		text: row.text,
		createdAt: made,
		updatedAt: row.createdAt,
		deletedAt: row.deletedAt
	};
}

function toEntry({ row, made }: Resolved): Entry {
	return {
		id: row.entityId,
		kind: row.kind,
		text: row.text,
		createdAt: made,
		updatedAt: row.createdAt,
		deletedAt: row.deletedAt
	};
}

/** The live revision that speaks for one entity, with the entity's first timestamp. */
function resolveById(memexId: string, entityId: string): Resolved | undefined {
	const row = db.get<Revision & { made: string }>(sql`
		select
			r.seq,
			r.entity_id as entityId,
			r.memex_id as memexId,
			r.kind,
			r.text,
			r.answers,
			r.created_at as createdAt,
			r.deleted_at as deletedAt,
			(
				select min(previous.created_at)
				from revisions previous
				where previous.memex_id = ${memexId} and previous.entity_id = ${entityId}
			) as made
		from revisions r
		where r.memex_id = ${memexId} and r.entity_id = ${entityId} and r.deleted_at is null
		order by r.seq desc
		limit 1
	`);
	return row ? { row, made: row.made } : undefined;
}

/** Total number of open questions in a memex. */
export function openQuestions(memexId: string): number {
	const row = db.get<{ count: number }>(sql`
		with ranked as (${ranked(memexId)})
		select count(*) as count
		from ranked
		where rn = 1 and kind = 'question' and deleted_at is null
			and not exists (
				select 1 from revisions a
				where a.kind = 'memory' and a.answers = ranked.entity_id
			)
	`);
	return row!.count;
}

/** A random open question for the greeting. */
export function openQuestion(memexId: string): Question | undefined {
	const [resolved] = resolve(memexId, {
		kind: 'question',
		random: true,
		limit: 1
	});
	return resolved ? toQuestion(resolved) : undefined;
}

/** Resolves a selected memory or question as it currently appears in live Contents. */
export function liveEntry(memexId: string, id: string): Entry | undefined {
	const [resolved] = resolve(memexId, { id, limit: 1 });
	return resolved ? toEntry(resolved) : undefined;
}

/** Total number of live memories in a memex. */
export function total(memexId: string): number {
	const row = db.get<{ count: number }>(sql`
		with ranked as (${ranked(memexId)})
		select count(*) as count
		from ranked
		where rn = 1 and kind = 'memory' and deleted_at is null
	`);
	return row!.count;
}

/** Stores a new fact. */
export function remember(memexId: string, text: string): Memory {
	const createdAt = now();
	const row = db
		.insert(revisions)
		.values({
			entityId: randomUUID(),
			memexId,
			kind: 'memory',
			text,
			answers: null,
			createdAt,
			deletedAt: null
		})
		.returning()
		.get();
	return toMemory({ row, made: createdAt });
}

/** Records a new open question. */
export function wonder(memexId: string, text: string): Question {
	const createdAt = now();
	const row = db
		.insert(revisions)
		.values({
			entityId: randomUUID(),
			memexId,
			kind: 'question',
			text,
			answers: null,
			createdAt,
			deletedAt: null
		})
		.returning()
		.get();
	return toQuestion({ row, made: createdAt });
}

export class QuestionAlreadySettled extends Error {}

/** Stores a fact and settles a recorded question in the same write. */
export function answer(memexId: string, question: string, text: string): Memory {
	const settlement = sql`
		select entity_id as id from revisions
		where memex_id = ${memexId} and kind = 'memory' and answers = ${question}
		order by seq desc limit 1
	`;
	const createdAt = now();
	const row = db
		.insert(revisions, 'entityId', 'memexId', 'kind', 'text', 'answers', 'createdAt')
		.select(
			sql`
			select ${randomUUID()}, ${memexId}, 'memory', ${text}, ${question}, ${createdAt}
			where exists (
				select 1 from revisions
				where memex_id = ${memexId} and entity_id = ${question}
					and kind = 'question' and deleted_at is null
			) and not exists (${settlement})
		`
		)
		.returning()
		.get();
	if (row) return toMemory({ row, made: createdAt });

	const memory = db.get<{ id: string }>(settlement);
	if (memory) {
		throw new QuestionAlreadySettled(
			`Question "${question}" is already settled by memory "${memory.id}".`
		);
	}
	throw new Error(`No question with id "${question}".`);
}

/** Replaces an entity's text with a new revision, keeping its identity. */
export function revise(memexId: string, id: string, text: string): Memory | Question {
	const current = resolveById(memexId, id);
	if (!current) throw new Error(`No memory or question with id "${id}".`);
	const row = db
		.insert(revisions)
		.values({
			entityId: id,
			memexId,
			kind: current.row.kind,
			text,
			answers: current.row.answers,
			createdAt: now(),
			deletedAt: null
		})
		.returning()
		.get();
	const resolved = { row, made: current.made };
	return row.kind === 'memory' ? toMemory(resolved) : toQuestion(resolved);
}

/** Revives a forgotten entity by clearing the deletion on all its revisions. */
export function restore(memexId: string, id: string): void {
	const { changes } = db
		.update(revisions)
		.set({ deletedAt: null })
		.where(
			and(
				eq(revisions.memexId, memexId),
				eq(revisions.entityId, id),
				isNotNull(revisions.deletedAt)
			)
		)
		.run();
	if (changes === 0) {
		throw new Error(`No forgotten memory or question with id "${id}".`);
	}
}

/** Brings back a past revision's text as a new, current revision. */
export function revert(memexId: string, id: string, seq: number): Memory | Question {
	const past = db.get<Revision>(sql`
		select text from revisions
		where memex_id = ${memexId} and entity_id = ${id} and seq = ${seq}
	`);
	if (!past) throw new Error(`No revision ${seq} of "${id}".`);
	return revise(memexId, id, past.text);
}

/** Soft-deletes every live revision of a memory or question, so the entity disappears. */
export function forget(memexId: string, id: string): string {
	const current = resolveById(memexId, id);
	if (!current) throw new Error(`No memory or question with id "${id}".`);
	db.update(revisions)
		.set({ deletedAt: now() })
		.where(
			and(eq(revisions.memexId, memexId), eq(revisions.entityId, id), isNull(revisions.deletedAt))
		)
		.run();
	return current.row.text;
}

/** Searches a memex's live memories and open questions; forgotten ones only when asked for. */
export function search(memexId: string, queries: string[], includeDeleted = false): SearchResults {
	return {
		memories: resolve(memexId, { kind: 'memory', includeDeleted, queries }).map(toMemory),
		questions: resolve(memexId, { kind: 'question', includeDeleted, queries }).map(toQuestion)
	};
}

/** Every revision of a memex, in insertion order, for a complete backup. */
export function allRevisions(memexId: string): Revision[] {
	return db
		.select()
		.from(revisions)
		.where(eq(revisions.memexId, memexId))
		.orderBy(revisions.seq)
		.all();
}

/** Every revision of the given entities, newest first. */
export function revisionsOf(
	memexId: string,
	ids: string[]
): (RevisionView & { entityId: string })[] {
	if (ids.length === 0) return [];
	return db.all<RevisionView & { entityId: string }>(sql`
		select
			seq,
			entity_id as entityId,
			text,
			created_at as createdAt,
			deleted_at as deletedAt
		from revisions
		where memex_id = ${memexId} and ${inArray(revisions.entityId, ids)}
		order by seq desc
	`);
}

/** Chat links follow an answered question to its answer, even after removal. */
export function locate(memexId: string, id: string) {
	const row = db.get<{ id: string; deleted: number; position: number }>(sql`
		with ranked as (${ranked(memexId)}), positions as (
			select w.entity_id as id, w.answers, w.seq, w.deleted_at is not null as deleted,
				case when w.deleted_at is null then count(*) filter (where w.deleted_at is null) over (order by w.seq desc)
				else row_number() over (order by w.seq desc) end as position
			from ranked w
			where ${conditions({ includeDeleted: true })}
		)
		select id, deleted, position from positions
		where id = ${id} or answers = ${id}
		order by deleted, seq desc limit 1
	`);
	if (!row) return;
	return { id: row.id, includeDeleted: !!row.deleted, page: Math.ceil(row.position / PAGE_SIZE) };
}

/** One page of a memex's contents, interleaved newest first. */
export function list(memexId: string, choice: Choice = {}): Entry[] {
	return resolve(memexId, { ...choice, limit: PAGE_SIZE }).map(toEntry);
}

/** How many entities a listing holds, so a viewer can page through it. */
export function count(memexId: string, choice: Choice = {}): number {
	const row = db.get<{ count: number }>(sql`
		with ranked as (${ranked(memexId)})
		select count(*) as count
		from ranked w
		where ${conditions(choice)}
	`);
	return row!.count;
}

/** Most common terms across a memex's live memories and open questions, by number of entries containing each. */
export function terms(memexId: string, language: string, limit: number): TermCount[] {
	const stop = stopwords[language];
	if (!stop) throw new Error(`No stopwords for language "${language}".`);

	const counts = new Map<string, number>();
	for (const { row } of resolve(memexId)) {
		for (const term of new Set(tokenize(row.text.toLowerCase()))) {
			if (stop.has(term)) continue;
			counts.set(term, (counts.get(term) ?? 0) + 1);
		}
	}

	return [...counts]
		.map(([term, count]) => ({ term, count }))
		.sort((a, b) => b.count - a.count || a.term.localeCompare(b.term))
		.slice(0, limit);
}
