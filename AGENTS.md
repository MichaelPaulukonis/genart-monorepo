# AGENTS.md

Shared rulebook for every coding agent in this repo (Claude Code, Antigravity). Edit only this file - CLAUDE.md just imports it. Keep it under 12,000 bytes: Antigravity truncates a rule file at 24,000 bytes, and all rules (this file plus global ones) share a 20,000-token budget.

## Start of Session

1. Run `bd prime` before touching anything. Claude Code (`.claude/settings.json`) and Antigravity (`.agents/hooks.json`) do this via SessionStart hooks; if no `bd prime` output is in your context, run it yourself.
2. `bd ready`, pick a bead, `bd update <id> --claim`.
3. In sandboxed agents (Antigravity, Codex), prefix local `bd` commands with `DOLT_ROOT_PATH=/tmp` so embedded Dolt doesn't fail with `EPERM` on `~/.dolt/config_global.json`. Only `bd dolt push`/`pull`, `git fetch`/`push`, and `gh` need to run outside the sandbox (try sandboxed first, then retry one command at a time).

## Before You Stop (Handoff)

Always, even mid-task, leave a note on the bead you worked:

```bash
bd update <id> --append-notes "DONE: ... / NOT DONE: ... / NEXT: ..."
```

Use `--append-notes`, never `--notes` (it silently replaces). Questions for the maintainer go in the same note, prefixed `QUESTION:`.

## Decisions

Settled choices are stored as `bd remember --key decision-<slug> "..."` and show up in `bd prime`. Never change or `bd forget` a `decision-*` memory. If you disagree, say so in your handoff note and keep following it.

## Concurrency

One agent per working tree at a time. `--claim` locks a task, not files. Parallel work needs a separate git worktree (under `.worktrees/` inside the repo).

## Git Profile: Team-Maintainer (no git push)

This repo opts into `team-maintainer` for commits: agents may close beads, commit, and `bd dolt push` at session close. `git push` still needs the maintainer's go-ahead. A "don't commit" instruction in the current session wins. Never force-push.

## Beads Conventions

- Every bead gets a label: the app name (`duo-chrome`, `dragline`, ...) or `repo` for cross-cutting work.
- Tangents: when the maintainer drops an idea mid-session ("add a task for X - ..."), don't build it or switch focus. `bd create "<title>" -l <app|repo> -d "<their words verbatim>"` (P2 default), report the id, resume.

## Project

Generative art / creative coding monorepo: independent p5.js apps sharing libs and build tooling. Importing an old standalone repo: `docs/guides/importing-standalone-apps.md`.

- **Monorepo**: Nx + pnpm workspaces. **Build**: Vite. **Tests**: Vitest (unit), Playwright (E2E).
- **Creative coding**: p5.js (new/migrated apps use p5 2.x as a direct `p5@^2` dependency; older apps use p5js-wrapper).
- **Language**: JavaScript or TypeScript per app - respect the existing choice.
- **Lint**: ESLint + StandardJS + eslint-plugin-p5js (may be outdated; modernize when issues arise).

```text
apps/                     dev port
  duo-chrome/             5173
  crude-collage-painter/  5174
  those-shape-things/     5175
  computational-collage/  5176
  dragline/               5177
  monochromifier/         5178
  aggressive-text-waves/  5179
  dottr/                  5180
  color-separator/        5181   (new apps: 5182+)
libs/   p5-utils, color-palettes, version-display, version-utils  (@genart/<name>)
docs/   architecture/ guides/ plans/ deployment/ troubleshooting/
tools/  scripts/
```

Each app: `src/`, `docs/`, `public/`, `project.json` (Nx targets - source of truth), `package.json` (deps + non-Nx scripts only).

## Build & Run

- Always run through Nx from the repo root: `pnpm nx dev|build|test|lint|deploy <app>`, `pnpm nx run-many -t build`. Never `npm run build` / `vite` inside an app dir (no such scripts; fails with "Exit prior to config file resolving").
- Every Vite app needs a `tsconfig.json`, even pure JS (`allowJs: true`); without it the Nx Vite executor fails with "Cannot read properties of undefined (reading 'startsWith')".
- Build output: `dist/apps/<app>`. Deploy: each app's `deploy` target pushes the build to its own GitHub repo's `gh-pages` branch.

## Coding Standards

- Naming: `kebab-case` files/folders, `camelCase` vars/functions, `UPPER_SNAKE_CASE` constants.
- StandardJS: no semicolons, 2-space indent, single quotes, ~100 char lines.
- Follow the existing patterns of the app you're in; prefer simple over clever.
- Shared code goes in `libs/`, never duplicated across apps.
- p5.js: instance mode (`p.setup`, `p.draw`), `CONFIG` object for parameters, `randomSeed()` for reproducibility, a save key (`s`) using `createFilenamer` (+ `saveWithFallback`) from `@genart/p5-utils`.
- Docs: concise and practical; document why, not just what.

## Planning

Feature work and architectural changes need a plan file before code (exceptions: PRDs, docs-only changes, single-line fixes).

1. Check `docs/plans/` for a relevant plan. If one exists, ask whether to update it, create a new one, or proceed without; if none, ask whether to create one. Honor the choice.
2. Name: `NN.semantic-name.md`. Sections: Problem Statement, Requirements, Technical Approach, Implementation Steps, Testing Strategy, Risks & Mitigation, Dependencies.
3. Turn the steps into beads: an epic plus child tasks (`bd create ... --parent <epic>`), labelled per Beads Conventions. Add, never delete, existing beads.
   - If steps go to separate subagents, add a Contracts section (signatures, data shapes, defaults): each agent knows only the plan and spec.
4. When all its beads close: annotate the plan as complete and `git mv` it to `docs/plans/completed/`.

## Commit Workflow

Agents may commit without waiting for approval (see Git Profile). In order:

0. Code changes: run `/code-review` first (Claude Code) or an equivalent self-review, unless the maintainer says they've reviewed. Commits with no code (config, docs, generated files) may skip review but get a cheap sanity check: `git show --stat`, `jq empty` on touched JSON, `bd doctor` if beads were touched.
1. `git status`, `git diff --staged`.
2. Check `.github/changelog-management.md`. Monorepo `CHANGELOG.md` = infra, shared libs, Nx/build, cross-app; `apps/<app>/CHANGELOG.md` = app features, fixes, UI.
3. If the change qualifies, ask "Should I create a changelog entry for these changes?" and say which changelog.
4. Write a Conventional Commits message (`type(scope): description`). Scopes: `libs/p5-utils`, `nx`, `build`, `monorepo`, or the app name (`fix(dragline): ...`). `feat` = minor bump, `fix` = patch, `!`/`BREAKING CHANGE` = major; release tags are `<app>@<version>`.
5. Stage only your own changes (plus the changelog if modified) and commit. Never stage unrelated dirty files.

Feature work goes on a branch off `main`, never directly on `main`.

## Duo-Chrome Images

- `public/images_production/` (tracked) holds the official images. `public/images/` is git-ignored and holds local working images.
- `pnpm nx build duo-chrome` copies `images_production/` into `images/` automatically (backing up local ones to `images_dev_backup/`). To change deployed images, update `images_production/` and commit.
- Never run `images:work`, `images:commit`, or `scripts/swap-duo-chrome-images.js`, and never touch image directories, unless the maintainer asks.

<!-- nx configuration start-->
<!-- Leave the start & end comments to automatically receive updates. -->

## General Guidelines for working with Nx

- For navigating/exploring the workspace, invoke the `nx-workspace` skill first - it has patterns for querying projects, targets, and dependencies
- When running tasks (for example build, lint, test, e2e, etc.), always prefer running the task through `nx` (i.e. `nx run`, `nx run-many`, `nx affected`) instead of using the underlying tooling directly
- Prefix nx commands with the workspace's package manager (e.g., `pnpm nx build`, `npm exec nx test`) - avoids using globally installed CLI
- You have access to the Nx MCP server and its tools, use them to help the user
- For Nx plugin best practices, check `node_modules/@nx/<plugin>/PLUGIN.md`. Not all plugins have this file - proceed without it if unavailable.
- NEVER guess CLI flags - always check nx_docs or `--help` first when unsure

## Scaffolding & Generators

- For scaffolding tasks (creating apps, libs, project structure, setup), ALWAYS invoke the `nx-generate` skill FIRST before exploring or calling MCP tools

## When to use nx_docs

- USE for: advanced config options, unfamiliar flags, migration guides, plugin configuration, edge cases
- DON'T USE for: basic generator syntax (`nx g @nx/react:app`), standard commands, things you already know
- The `nx-generate` skill handles generator discovery internally - don't call nx_docs just to look up generator syntax


<!-- nx configuration end-->

<!-- BEGIN BEADS INTEGRATION v:1 profile:minimal hash:46cd31e7 -->
## Beads Issue Tracker

This project uses **bd (beads)** for issue tracking. Run `bd prime` to see full workflow context and commands.

### Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --claim  # Claim work
bd close <id>         # Complete work
```

### Rules

- Use `bd` for ALL task tracking — do NOT use TodoWrite, TaskCreate, or markdown TODO lists
- Run `bd prime` for detailed command reference and session close protocol
- Use `bd remember` for persistent knowledge — do NOT use MEMORY.md files

**Architecture in one line:** issues live in a local Dolt DB; sync uses `refs/dolt/data` on your git remote; `.beads/issues.jsonl` is a passive export. See https://github.com/gastownhall/beads/blob/main/docs/core-concepts/sync-concepts.md for details and anti-patterns.

## Agent Context Profiles

The managed Beads block is task-tracking guidance, not permission to override repository, user, or orchestrator instructions.

- **Conservative (default)**: Use `bd` for task tracking. Do not run git commits, git pushes, or Dolt remote sync unless explicitly asked. At handoff, report changed files, validation, and suggested next commands.
- **Minimal**: Keep tool instruction files as pointers to `bd prime`; use the same conservative git policy unless active instructions say otherwise.
- **Team-maintainer**: Only when the repository explicitly opts in, agents may close beads, run quality gates, commit, and push as part of session close. A current "do not commit" or "do not push" instruction still wins.

## Session Completion

This protocol applies when ending a Beads implementation workflow. It is subordinate to explicit user, repository, and orchestrator instructions.

1. **File issues for remaining work** - Create beads for anything that needs follow-up
2. **Run quality gates** (if code changed) - Tests, linters, builds
3. **Update issue status** - Close finished work, update in-progress items
4. **Handle git/sync by active profile**:
   ```bash
   # Conservative/minimal/default: report status and proposed commands; wait for approval.
   git status

   # Team-maintainer opt-in only, unless current instructions forbid it:
   git pull --rebase
   bd dolt push
   git push
   git status
   ```
5. **Hand off** - Summarize changes, validation, issue status, and any blocked sync/commit/push step

**Critical rules:**
- Explicit user or orchestrator instructions override this Beads block.
- Do not commit or push without clear authority from the active profile or the current user request.
- If a required sync or push is blocked, stop and report the exact command and error.
<!-- END BEADS INTEGRATION -->
