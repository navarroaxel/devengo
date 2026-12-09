# Devengo — instructions for Claude Code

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
