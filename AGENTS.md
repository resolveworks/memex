# Working with Memex

Memex is a deliberately minimal browser chat agent. "Dumb and simple" is a
design goal — resist scope creep.

## Upstream ownership

Implement only what’s specific to Memex. Prefer the standard APIs and defaults
of Pi Durable, SvelteKit, Svelte and the web platform, including experimental
APIs when they fit. Don’t duplicate their state, lifecycle, streaming,
scheduling, persistence or recovery.

Check the installed version’s docs and implementation before building a custom
mechanism. Investigate suspected upstream defects there first. Keep exceptions
narrow and explain the concrete Memex requirement behind them.

## Commands

- `pnpm install` — install deps.
- `pnpm dev` — dev server; requires `.env` with `DEEPSEEK_API_KEY`.
- `pnpm check` — svelte-check / type check.
- `pnpm test` — Vitest (in-memory SQLite, rolled back per test).
- `pnpm build` — production build.

Never commit or log `DEEPSEEK_API_KEY`. `.env` is gitignored; keep it that way.

## Code rules

- Svelte 5 runes only: `$state` / `$props` / `$effect`, no legacy stores, no
  `on:` directives.
- No fallbacks, no defensive guards. Invalid state throws with a clear error.
- Comments carry intent only — nothing the code already shows.
- Define tool parameters with typebox `Type.Object`.

## Testing

Test behaviour, not implementation: assert observable results through public
interfaces, not private helpers or call order. Trust upstream to test its
documented behaviour. Test what Memex decides at the boundary.

- Vitest, split into a `server` project (node) and a `client` project (jsdom +
  `@testing-library/svelte`).
- Server tests run on an in-memory SQLite database with a transaction rolled
  back after each test; they never touch `data/memex.db`.
- `pnpm test` runs once; `pnpm test:unit` watches.

## Reference

- Stopword lists in `src/lib/i18n/*.json` are copied verbatim from spaCy's
  `spacy/lang/<lang>/stop_words.py` (contraction forms included). Don't hand-edit
  or "fix" them.
- Installed `node_modules/@earendil-works/*` `.d.ts` files are the API source
  of truth. `~/Projects/pi` may be ahead of the installed version.
- Svelte: `~/Projects/svelte`. SvelteKit: `~/Projects/kit`.
