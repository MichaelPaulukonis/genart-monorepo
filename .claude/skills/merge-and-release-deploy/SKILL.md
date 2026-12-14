---
name: merge-and-release-deploy
description: Use when a feature branch is done and the user says "merge into main and publish <app>" (optionally "+ push to origin") - merges to main and runs the app's Nx release-deploy chain to its GitHub Pages sub-repo.
---

# Merge and Release-Deploy

Each app in this monorepo deploys to its own separate `<app>.git` GitHub Pages
repo via an Nx target chain, not a generic build script.

This skill covers the merge/deploy mechanics only - it does not override the
project's Git Commit Workflow (CLAUDE.md): the merge is still a commit, so
run `/code-review` on the feature branch's diff first, and don't push
without the user's explicit go-ahead if any step's outcome is ambiguous
(e.g. a conflict, or a validate-version failure).

## Steps

1. Make sure the working tree is clean (commit or stash first - `git checkout`
   will abort with "Please commit your changes or stash them before you
   switch branches" otherwise).
2. `git checkout main`
3. `git merge --squash <feature-branch>`, then `git commit` with one
   Conventional Commit summarizing the branch (multi-line body listing the
   main changes, not just "Merge branch X") - per `decision-squash-merge`.
   Exception: if the branch contains a `git subtree add`, first squash the
   branch's own work on the branch - keep the subtree-add merge and the strip
   commit, `git reset --soft <strip-commit> && git commit` everything after into
   one Conventional Commit - then `git merge <feature-branch> --no-ff` so the
   imported history survives. Never `--no-ff` an unsquashed branch.
   On conflict, stop and resolve with the user rather than force-resolving or
   aborting unilaterally - report which files conflict and ask how they want
   it handled.
4. Run the app's deploy target - prefer `pnpm nx run <app>:release-deploy` if
   it exists (chains `validate-version → nx release → build → gh-pages
   deploy`); fall back to `pnpm nx run <app>:deploy` for apps without a
   version-validated release target. Check `apps/<app>/project.json` targets
   if unsure which exists.
5. If the user asked to publish AND push, `git push --follow-tags` (not
   plain `git push`) - `nx release` creates a local `<app>@x.y.z` git tag
   (see `nx.json` `release.git.tag`), and a bare `push` leaves it local-only.

## Verification

Watch the target output for:

- `validate-version` (if present) reporting the version as `✅ Valid`
- the final `gh-pages` deploy log line confirming publish to the app's Pages
  repo (e.g. `https://michaelpaulukonis.github.io/<app>/`)

## Failure modes

- Uncommitted changes block the `git checkout main` step - commit or stash
  first, then retry.
- `release-deploy` depends on `validate-version` passing; a version mismatch
  will fail the chain before any deploy happens - fix the version first
  rather than re-running blindly.

## Notes

Forged by Lore from 3 sessions in genart-monorepo (2026-03-19 to 2026-06-19),
3✓/0✗ outcomes, confirmed across monochromifier, aggressive-text-waves, and
dragline.
