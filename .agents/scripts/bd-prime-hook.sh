#!/bin/sh
# Antigravity SessionStart hook: inject `bd prime` output as a system message.
# Antigravity runs hooks from the dir holding hooks.json (.agents/), so the repo root is `..`.
# `bd prime --hook-json` emits Claude Code's format, which Antigravity ignores - hence this wrapper.
# Always exits 0 with valid JSON so a beads problem never blocks session start.
cd .. 2>/dev/null && [ -d .beads ] || { echo '{}'; exit 0; }
PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/go/bin:$PATH"
out=$(DOLT_ROOT_PATH=/tmp bd prime 2>/dev/null) && [ -n "$out" ] || { echo '{}'; exit 0; }
printf '%s' "$out" | /usr/bin/jq -Rs '{injectSteps:[{systemMessage:{systemMessage:.}}]}' || echo '{}'
