# Importing a Standalone App

How to bring one of the maintainer's old standalone repos (usually Nuxt 2 + Vue + p5 1.x) into `apps/<name>` with its history, on p5 2.x. Distilled from the dottr import (plan 06, `genart-monorepo-kwx`) and the color-separator import (plan 07, `genart-monorepo-x5g`). Use those two plans and specs as worked examples.

## Process

1. **Epic bead.** Usually exists already ("Import X into genart-monorepo + punch it up"). Check the local clone (`~/projects/<name>`) for unpushed commits and uncommitted work, and find the repo's real default branch (`git remote show origin | grep 'HEAD branch'`). Old repos are often on `master`.
2. **Read the source before asking anything.** Feature list (keys, help text), the main sketch's structure, what already works (color-separator already had a full-res storage layer), obvious bugs, and which notes or README content the maintainer will want kept.
3. **Brainstorm** (superpowers:brainstorming), one question at a time. The questions that mattered both times:
   - What "high-resolution saves" or other stated requirements actually mean for this app.
   - Port scope: full parity, port-and-trim, or minimal. Trimming is where expensive or clashing features go (snapshot undo at large output sizes, custom canvas galleries).
   - Which punch-ups go in this spec and which become follow-up beads.
   - Architecture: pure tested core plus a thin p5 shell has been the answer both times.
4. **Spec** in `docs/superpowers/specs/YYYY-MM-DD-<name>-import-design.md`. Include a "Source app" table (what exists today, with known bugs) and a "Decisions" list. Commit it.
5. **agy review of the spec** (`agy-review` skill). Inline the spec, `AGENTS.md` and the original source files. Verify each finding, agree fixes with the maintainer, revise, commit.
6. **Plan** `docs/plans/NN.<name>-import.md` in the repo format (see AGENTS.md Planning). Keep it short and point to the spec, but add a **Contracts** section: function signatures, data shapes, defaults (`CONFIG`), asset paths. Each step becomes a bead worked by a fresh subagent, which only knows what the plan and spec say.
7. **agy review of the plan**, same way, also inlining the template app's config files and the source repo's `git ls-files`.
8. **Child beads** under the epic, one per step, with `bd dep add` for the real dependency graph. Put the step-to-bead mapping in the plan (step numbers and bead numbers drift when some children already existed).
9. **Implement** one subagent per bead, sequentially. The subtree import needs network access, so run step 1 from the main thread.

## Import mechanics

- Work on `feat/<name>-import` off `main`, with a clean tree.
- `git subtree add --prefix=apps/<name> https://github.com/MichaelPaulukonis/<name>.git <default-branch>` keeps the history.
- The **strip commit** comes immediately after, with no pnpm or Nx commands in between. All paths under `apps/<name>/`:
  - Original `README.md` and any notes files go to `docs/original-readme-notes.md` and `docs/original-notes.md`. Kept for later review, not turned into beads.
  - Old source and Vue components go to `src/legacy/` (excluded from lint and tests), for reference while porting.
  - Assets (images, templates, `static/favicon.ico`) go to `public/`.
  - Delete Nuxt and old tooling: `nuxt.config.js`, `pages/`, `layouts/`, `plugins/`, `static/`, `package.json`, the lockfile, `jsconfig.json`, old ESLint config, `.editorconfig`, `.gitignore`. Check the source's `git ls-files` first: don't list files that aren't there.
- Merging (`decision-squash-merge`): first squash the branch's own work - keep the subtree-add merge and the strip commit, collapse everything after into one Conventional Commit (`git reset --soft <strip-commit> && git commit`). Then merge to `main` with `--no-ff`. A plain `--squash` would flatten the imported history; a plain `--no-ff` without the squash puts every per-bead commit on `main` (color-separator, 2026-12-13).

## App shell

Copy from `apps/dottr` and rename every `dottr`: `project.json` (name, `sourceRoot`, `outputPath`, `configFile`, test `cwd`, lint pattern, `buildTarget`s, dev and preview ports), `vite.config.js` (`base` under `DEPLOY_ENV=GH_PAGES`, `server.port`, `outDir`), `index.html` `<title>`, `package.json`. Keep `tsconfig.json` with `allowJs` (the Nx Vite executor fails without it). Direct `p5@^2` dependency, no p5js-wrapper.

- p5 2.x has no `preload`: use `async setup` and `await p.loadImage(...)`, and ignore keys and drops until loading finishes.
- Reference assets with relative URLs through `encodeURI` (`images/<name>`), never `/public/...`, so they work under the GitHub Pages subpath.
- Off-screen buffer and saving: see [offscreen-render-pattern.md](offscreen-render-pattern.md).
- Help screen: dragline-style `#info-box` per the `decision-help-screen` memory. App name is an HTML element, never drawn on the canvas (it would end up in saves).

## Deploy

The `deploy` target builds with `DEPLOY_ENV=GH_PAGES` and then runs `npx gh-pages -d dist/apps/<name> --repo https://github.com/michaelpaulukonis/<name>.git`. The existing repo's `gh-pages` branch usually holds the live old build, and deploying overwrites it. Only the maintainer runs the first deploy.
