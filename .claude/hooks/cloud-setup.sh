#!/usr/bin/env bash
# Installs dependencies when a Claude Code session starts in the cloud, so lint,
# typecheck, tests and build work straight away. Does nothing on your own computer.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"
if [ ! -d node_modules ]; then
  npm ci --no-audit --no-fund >&2
fi
