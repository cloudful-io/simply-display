# Agent Development Rules

1. Read `docs/product-requirements.md` before beginning work.
2. Read `docs/system-architecture.md` before modifying architecture.
3. Read `docs/package-api.md` before changing public APIs.
4. Work only on the assigned GitHub Issue.
5. Do not expand scope without creating/updating an Issue.
6. Add or update tests with implementation changes.
7. Run lint, typecheck, and tests before creating a PR. Use the commands documented by the project.
8. Do not modify unrelated files.
9. Do not close Issues directly; the PR closes them.
10. Update documentation when changing public behavior.

## Project commands

- Install: `npm install`
- Dev server: `npm run dev` (http://localhost:3000, reachable from this computer only). It needs a database and the settings below.
- Lint: `npm run lint`
- Typecheck: `npm run typecheck`
- Tests: `npm test`
- Build: `npm run build`
- Database migrations: `npm run db:migrate` (needs `DATABASE_URL`; see below)
- Encryption key rotation: `npm run rotate-key` (see below)

## Local database

The app needs Postgres: without `DATABASE_URL`, `AUTH_SECRET` and the Google client settings, every page except the homepage and legal pages answers 503 naming what's missing.

- The tests don't need a database server: they run a real Postgres engine in-process (PGlite).
- To try migrations against a real database, run Postgres locally (Homebrew `postgresql@14` or newer, or Docker), create a database, and run:

  ```bash
  DATABASE_URL=postgres://localhost:5432/simply_display npm run db:migrate
  ```

  It applies pending files from `src/lib/db/migrations/` and is safe to run again. `db:migrate` also reads `DATABASE_URL` from `.env.local`.
- To run the app, set `DATABASE_URL`, `AUTH_SECRET` (`openssl rand -base64 32`), `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, run the migrations, then `npm run dev` and open http://localhost:3000/signin. Google only accepts the redirect URLs registered on the OAuth client, so use port 3000 and the `localhost` name, and sign in with an account on the consent screen's test-user list.
- To try calendars, also set `ENCRYPTION_KEY` (`openssl rand -base64 32`), make sure the Google Cloud project has the Google Calendar API enabled, then use **Connect Google Calendar** on http://localhost:3000/settings. For lists, the project also needs the Google Tasks API enabled; use **Connect Google Tasks** on the **Lists** tab.
- To try photos, also create a **private** Blob store in the Vercel project, put its `BLOB_READ_WRITE_TOKEN` in `.env.local`, enable the Google Photos Picker API in the Google Cloud project, then use **Connect Google Photos** on the settings page. Photos picked locally are stored in that Blob store.
- To rotate `ENCRYPTION_KEY`, set the new key as `ENCRYPTION_KEY` and the old one as `ENCRYPTION_KEY_PREVIOUS`, then run `npm run rotate-key` (it also reads `.env.local`). Remove `ENCRYPTION_KEY_PREVIOUS` once it reports no failures. See the architecture doc's *Rotating the encryption key*.
- Monitoring: production server errors are JSON lines in the Vercel project's runtime logs (search `request_error`); page views are in its Analytics tab, which must be enabled once per project. Neither runs in `npm run dev`.
- Schema changes go in a new numbered file (`0005_….sql`). Production's migrations are run by hand before the change is merged (see the architecture doc's Deployment), so a migration must also work with the code already deployed. Never edit a migration that has been applied: the runner refuses a changed file.
- Household data goes through `src/lib/db/households.ts`, whose helpers all take a household id. Only `src/lib/db/entry.ts` looks things up before a household is known.

## Continuous integration

`.github/workflows/ci.yml` runs lint, typecheck, tests and build on every pull request and every push to `main`, using Node 24 and no secrets. `main` is protected: changes land through a pull request, and that check ("Lint, typecheck, test and build") must pass before merging.

## Claude cloud sessions

Claude Code can work on this repository in the cloud (from claude.ai/code or the Claude mobile app), with no computer of yours running. It needs the Claude GitHub App installed on the repository. When a cloud session starts, `.claude/hooks/cloud-setup.sh` runs `npm ci` so lint, typecheck, tests and build work; on your own computer the hook does nothing. Cloud sessions get no secrets: never put Google client secrets, `ENCRYPTION_KEY` or database URLs in a cloud environment.
