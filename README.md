# Memex

**A memory for you — and for anyone you share it with.**

Memex is a simple conversational assistant that remembers things. Tell it something once, in ordinary language, and it can recall it later — in a new conversation or a different language. Use it just for yourself, or share the link so the people around you draw on the same memory.

## Why it exists

Everyone has small things they don't want to forget, and so does every group: a date, a place, a plan, who is bringing what, when the next thing is. That knowledge lives in scattered heads, notes, and old chats, and the moment you need one small answer, it can be hard to find.

Notes and pinned messages don't quite fix it. They're easy to lose, hard to search, and never in the same place for everyone.

Memex gives you one place that remembers. Add what's worth keeping, in ordinary language, and ask for it back whenever you need it.

## How it works

- **Add what matters:** dates, places, preferences, plans — the everyday facts a group relies on.
- **Ask in everyday language:** get it back without knowing a file name, folder, or exact wording.
- **Ask even when no one has added it yet:** Memex records the open question and brings it back into chat so you — or anyone you've shared with — can fill it in.
- **Continue across conversations:** memories stay available in the next chat.
- **Work across languages:** ask in your own language and get the answer in that language.
- **Stay in control:** browse, search, and delete memories and unanswered questions from their own pages.
- **Share if you want:** anyone with the link uses the same memory. Keep it to yourself if you'd rather.

## Who it's for

One person, or a group. A private memory for yourself, or a shared one for friends, families, clubs, colleagues, neighbours. Share the link, or don't — either way it's there when you need it.

## The idea in one sentence

**Say it once, and it stays — for you, or for everyone you share it with.**

## Using Memex from an agent

Give the agent the same link you'd share with a person. A `GET` with `Accept: application/json` returns the Memex title, language, counts, common terms and an `openapi` URL. Use `Accept: text/markdown` for the same summary in Markdown. The HTML page describes both options in `<noscript>`. The `Link` response header advertises the same URL as a Markdown alternative (`rel="alternate"`) and points to the OpenAPI description at `/openapi.json` (`rel="service-desc"`).

Use `search` without a query for all current memories and open questions, or repeat `q` to search for several terms. The other operations are `remember`, `revise`, `forget`, `wonder` and `answer`. Anyone with the link can change the shared contents.
