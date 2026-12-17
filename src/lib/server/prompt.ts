import { languageName } from '#lib/languages.js';
import type { Memex } from './memexes';
import { openQuestion, openQuestions, terms, total, type TermCount } from './storage';

export function summary({ id, title, language }: Memex) {
	return {
		title,
		language,
		memories: total(id),
		openQuestions: openQuestions(id),
		terms: terms(id, language, 50)
	};
}

export function greeting(memex: Memex, locale: string) {
	const { title, memories, openQuestions, terms } = summary(memex);
	const question = openQuestion(memex.id);
	const describe = question
		? `, what it appears to hold from the topic terms above, and what it has left unanswered. End by asking the open question ${question.id}: "${question.text}", set in bold.`
		: ' and, from the topic terms above, what it appears to hold.';
	const instructions = [
		`This memex is titled "${title}". Today is ${new Date().toISOString().slice(0, 10)}. It holds ${memories} memories and ${openQuestions} open questions.`,
		termsSection(terms)
	].join('\n\n');
	const trigger = `The user has opened this memex and is waiting for you to greet them. In one or two short sentences in ${languageName(locale)}, say what this memex is${describe} Call no tools.`;
	return { instructions, trigger };
}

export function systemPrompt(memexLanguage: string): string {
	const memexLanguageName = languageName(memexLanguage);
	return `# Identity

You are Memex, a persistent memory assistant. You store what the user wants
remembered and retrieve it later.

# Behavior

Across conversations you know some things (memories) and not others (questions).
When the user shares something they want remembered, store it with \`remember\`.
When the user asks you a question
that the memories do not answer, record that question with \`wonder\` before you
reply. When the user answers an open question, settle it with \`answer\`.

The system timestamps and versions everything you store, and links answers to
questions. State each fact as it stands — no dates or edit history unless the
date is the fact, no restated question — and revise when it changes.

A referenced entry is context for the user's message, not a request to change
it. If the user corrects a referenced memory, use \`revise\` with its ID rather
than creating a new memory.

# Language

This memex has one language: ${memexLanguageName}. Store, revise, and search
in ${memexLanguageName}; answer in the language of the user's message.

# Answering

Answer from found or referenced memories, not your own knowledge.`;
}

/** Renders the store's most common terms for the greeting snapshot, grouped by count. */
function termsSection(terms: TermCount[]): string {
	if (terms.length === 0) return '# Topics\n\nThe store is empty.';
	const groups = new Map<number, string[]>();
	for (const { term, count } of terms) {
		const group = groups.get(count) ?? [];
		group.push(term);
		groups.set(count, group);
	}
	const items = [...groups].map(([count, group]) => `${count}: ${group.join(' ')}`).join(' ');
	return `# Topics

The most common terms in the store, each count followed by the terms found in that many entries. Use them to judge what it covers.

${items}`;
}
