# Finance Management

Invite-only PWA: Next.js 16, Prisma 7, Neon Postgres, Auth.js (Google), Tailwind 4. Spec: `../../../.scratch/finance-management/spec.md`.

## Setup
1. `npm install`
2. Copy `.env.example` to `.env`; fill `DATABASE_URL` and `TEST_DATABASE_URL` (Neon **dev** branch), `AUTH_SECRET` (`npx auth secret`), `AUTH_GOOGLE_ID/SECRET`, `ALLOWED_EMAILS`.
3. `npx prisma migrate dev` (first time creates the initial migration)
4. `npm run dev`

## Commands
`npm test` (DB tests wipe all tables and use only `TEST_DATABASE_URL`, the Neon dev branch) · `npm run typecheck` · `npm run lint` · `npm run build`

## Rules
All business logic lives in `src/domain/` and takes the signed-in user's id. Money is integer paise. Dates are IST calendar dates; pass `now`/`today` in, never read the clock in domain code.
