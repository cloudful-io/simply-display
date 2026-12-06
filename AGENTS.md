# Agent Instructions

Before modifying the repository:

1. Read `docs/development.md`.
2. Read the assigned GitHub Issue completely.
3. Read `docs/system-architecture.md` and other relevant documentation under `docs/`.
4. Determine the acceptance criteria.
5. Do not expand scope beyond the Issue.

Before creating a PR:

1. Run lint.
2. Run typecheck.
3. Run tests.
4. Verify the Issue acceptance criteria.
5. Report any deviations explicitly.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
