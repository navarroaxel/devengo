# Devengo — instructions for coding agents

## Language

- All code, identifiers, comments, commit messages and docs: **English**.
- User-facing strings: never hardcode. Always use next-intl messages in
  `messages/en.json` and `messages/es.json`. Add both keys in the same change.

## Money and numbers

- Store amounts as Postgres `numeric(20,8)`; handle them in TS as `Decimal`
  (decimal.js) or strings. Never use `number` for money.
- Every amount has an explicit currency code. No implicit currency.
- Format with `Intl.NumberFormat` using the active locale.

## Dates

- Store timestamps as `timestamptz` (UTC). Store pure dates (due dates,
  expense dates) as `date`.
- Business timezone: America/Argentina/Buenos_Aires.

## Security

- Every server action and route handler calls `requireSession()` first.
  Middleware is not enough on its own.
- Cron routes check `Authorization: Bearer ${CRON_SECRET}`.
- No secrets in client components. No broker credentials stored anywhere.

## Code style

- Server components by default; `"use client"` only when needed.
- Mutations via server actions in `src/server/actions/*`.
- DB access only in `src/server/db/*` and `src/server/services/*`.
- Zod schemas live in `src/lib/schemas/*` and are reused by forms,
  actions and importers.
- Small, focused files. Comments explain _why_, not _what_.

## Workflow

- Before finishing a task: `npm run lint && npm run typecheck && npm test`.
- New DB changes: `npm run db:generate` then review the SQL migration.
- One phase of plan.md at a time; update the checklist there.

## Git, PRs and production

- Commits are GPG-signed: never `--no-gpg-sign`. After every commit check it was
  created (`git log --oneline -1`); signing can time out.
- Open PRs against `main` with `--reviewer @copilot`. The owner merges; agents
  never do.
- Production is read-only unless the owner explicitly authorizes a write. Never
  print or store connection strings or session tokens; `.env*` files hold
  secrets.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
