# Devengo

Personal finance app for one person living with two currencies: expenses and
bills, investments, crypto, net worth and income, in Spanish and English.
Amounts are kept in their own currency and converted with the MEP rate of each
day, so ARS inflation does not distort the history.

## What it does

- **Dashboard**: net worth (ARS or USD), what is left to pay this month, upcoming
  bills and earn interest, and debts.
- **Transactions**: expenses and income by category, with CSV and card-statement
  importers, monthly summaries and a calendar feed (ICS) for bill due dates.
- **Bills**: recurring bills with due-date reminders by email and Telegram.
- **Income**: salary and invoicing plans, a ten-month projection, an estimate of
  next year's net result (net pay after contributions and income tax) and
  imported payslips.
- **Investments**: holdings by broker, cash-flow calendar, bond analytics (yield,
  duration, parity), exposure by underlying asset (CEDEARs counted as the stock
  they track), distribution by type, rent type and broker with a variable-income
  goal, and real return per position in dollars.
- **Crypto**: holdings, earn deposits and upcoming interest, stablecoin pegging.
- **Settings**: accounts, categories, instruments, base currency, backup export.

## Stack

Next.js 16 (App Router, server components and actions), TypeScript, Postgres
with Drizzle, Better Auth (Google sign-in for one allowed email), next-intl,
Tailwind CSS 4, Recharts, decimal.js for money, zod, Vitest and Playwright.

## Getting started

Requirements: Node.js 24+ and a Postgres database: either a local one
(`localhost`, `127.0.0.1` or `host.docker.internal` in `DATABASE_URL`) or a Neon
database. Any other remote Postgres host is not supported, because the app
uses Neon's HTTP driver for every non-local URL.

```bash
npm install
cp .env.example .env.local   # then fill it in, see below
npm run db:migrate           # apply the SQL migrations
npm run db:seed              # currencies; run again after your first login for categories
npm run dev                  # http://localhost:3000
```

Environment variables (`.env.example` lists them all):

| Variable                                                                | Purpose                                  |
| ----------------------------------------------------------------------- | ---------------------------------------- |
| `DATABASE_URL`                                                          | Local Postgres or Neon connection string |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`                                 | Session signing and the public URL       |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                              | Google OAuth                             |
| `ALLOWED_EMAIL`                                                         | The only account allowed to sign in      |
| `CRON_SECRET`                                                           | Bearer token the cron routes require     |
| `RESEND_API_KEY`, `RESEND_FROM`, `REMINDER_EMAIL_TO`, `REMINDER_LOCALE` | Bill reminder emails                     |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`                                | Bill reminders on Telegram (optional)    |
| `COINGECKO_API_KEY`                                                     | Crypto prices (optional)                 |

## Scripts

| Command                                   | What it does                                                       |
| ----------------------------------------- | ------------------------------------------------------------------ |
| `npm run dev` / `build` / `start`         | Run, build and serve the app                                       |
| `npm run lint` / `typecheck` / `format`   | ESLint, `tsc --noEmit`, Prettier                                   |
| `npm test`                                | Unit tests (Vitest)                                                |
| `npm run test:e2e`                        | End-to-end tests (Playwright, needs the dev server and a database) |
| `npm run db:generate` / `db:migrate`      | Create and apply Drizzle migrations                                |
| `npm run fx:backfill` / `prices:backfill` | Load historical exchange rates and prices                          |
| `npm run networth:backfill`               | Rebuild the net worth snapshots                                    |

Two cron routes run on Vercel (`vercel.json`): prices every night and bill
reminders every morning. Both check `Authorization: Bearer ${CRON_SECRET}`.

## Project layout

```text
src/app/[locale]/(app)/   pages: dashboard, transactions, income, bills,
                          investments, crypto, settings
src/app/api/              auth, cron, calendar feed and export routes
src/server/actions/       server actions (every one calls requireSession())
src/server/services/      database access and business logic
src/lib/                  pure logic and zod schemas, unit tested
messages/                 en.json and es.json (every string, both languages)
drizzle/                  SQL migrations
scripts/                  one-off importers and backfills
```

Conventions (money as `Decimal`, English code with next-intl strings, session
checks, small files) are in [AGENTS.md](AGENTS.md).

## Your data stays out of the repo

The repository holds code only. Bank and broker extracts, payslips, statements
and `.env*` files are git-ignored (`*.xlsx`, `*.pdf`, `*.zip`, `*.csv`), and the
importers in `scripts/` read them from your machine. Do not commit real data.

## CI

Every pull request to `main` runs `.github/workflows/ci.yml`: Prettier check,
ESLint, type check, unit tests and a production build.
