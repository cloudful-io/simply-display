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
- Dev server: `npm run dev` (http://localhost:3000, reachable from this computer only; auth is off in development when `ACCESS_TOKEN` is unset). To test from a tablet on your network, run `npx next dev -H 0.0.0.0` with a strong `ACCESS_TOKEN` set.
- Lint: `npm run lint`
- Typecheck: `npm run typecheck`
- Tests: `npm test`
- Build: `npm run build`

## Continuous integration

`.github/workflows/ci.yml` runs lint, typecheck, tests and build on every pull request and every push to `main`, using Node 24 and no secrets. `main` is protected: changes land through a pull request, and that check ("Lint, typecheck, test and build") must pass before merging.

## Claude cloud sessions

Claude Code can work on this repository in the cloud (from claude.ai/code or the Claude mobile app), with no computer of yours running. It needs the Claude GitHub App installed on the repository. When a cloud session starts, `.claude/hooks/cloud-setup.sh` runs `npm ci` so lint, typecheck, tests and build work; on your own computer the hook does nothing. Cloud sessions get no secrets: never put `ACCESS_TOKEN` or Google addresses in a cloud environment.
