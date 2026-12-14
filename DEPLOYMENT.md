# Deploy the PIWC portal on Netlify

Netlify serves the Vite frontend and runs the Express API in a Function. The
browser sends requests to `/api` on the same origin as the site. No external
backend, API origin, reverse proxy, or SQLite volume is required.

## Database and first sign-in

Netlify applies the Drizzle migrations in `netlify/database/migrations/` before
making a deploy available. Production and Deploy Previews use separate database
branches. The API checks the database at `/healthz` without exposing records.

Set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` for the Functions runtime
in each context that needs to bootstrap its first Admin. The password must be
at least 12 characters and no more than 72 bytes. The optional
`INITIAL_ADMIN_NAME` defaults to `Administrator`. On the first sign-in attempt
for the configured email, the API creates the account if no Admin exists; it
stores only a bcrypt hash and does not overwrite existing accounts. Changing
the bootstrap password does not reset the password of an existing Admin.

## Verification

1. Open the deploy with a Netlify account authorized to view it if the site is
   private. Confirm `/healthz` returns `200` with `{"status":"ok"}`.
2. Confirm `/api/auth/session` returns `401` JSON without a portal session;
   then sign in through `/login` and confirm the dashboard loads.
3. On a preview, verify a test member, attendance save, and sign-out. Remove
   any test records before using the preview with real data.

Use `npm test` to exercise the migration and API workflows against an isolated
PostgreSQL test database. For local development, use the Netlify CLI: apply the
migrations to your local database with `netlify database migrations apply`,
then run `npm run dev`. Use `.env` only for local bootstrap credentials and never
commit it.

## Existing records

The initial PostgreSQL migration creates tables; it does not copy records
from SQLite or seed departments. If an earlier installation used SQLite, retain
an encrypted backup and plan a separate import before making the new deploy
live. Validate counts, account access, and member/attendance relationships on
a preview first. Member exports and database backups contain sensitive data.
Provision any required departments before using them in member registration.
