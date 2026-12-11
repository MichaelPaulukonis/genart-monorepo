# Dottr Import - Design Spec

**Date:** 2026-12-11
**Bead:** genart-monorepo-kwx
**Scope:** MVP port of dottr into `apps/dottr` on p5 2.x. Punch-ups, scribble, video and deploy are follow-up beads.
**Status:** Approved; revised after Antigravity review 2026-12-11

## Problem Statement

[dottr](https://github.com/MichaelPaulukonis/dottr) pixelates images into dots ("like pixels but round"). It is a 2021 Nuxt 2 + Vue + p5 0.10.2 app cloned from pixl8r, and its README admits it never fully worked. It should live in the monorepo like duo-chrome, on p5 2.x, working, and structured so later phases (colour-dot punch-ups, video) can build on it.

Dottr is not monochromifier. Monochromifier's halftone is a B/W WebGL tool built to feed duo-chrome. Dottr is the colour, vector-ish, decorative dot-mosaic tool.

## Phases

1. **MVP port (this spec):** port, fix, p5 2.x.
2. **Punch-ups:** colour variable-radius dots, palettes, grid types, SVG export.
3. **Video:** offline render (decode, dot each frame, encode with audio) via mediabunny/WebCodecs in the browser, no server. Live preview (webcam/playback) is secondary. Fallback if browser encoding falls short: PNG sequence via `tools/local-save-server` + external ffmpeg.

MVP decisions must not block phase 3: the renderer takes any image-like source, and sampling is fast enough for per-frame use.

## Requirements (MVP)

- Load image via drag-and-drop; bundled default image (`ciltone.jpeg`).
- Controls: cells across, inset (dot shrink within cell, %), outset (gap between cells, px), margin (px).
- Shapes: circles and/or squares, both centred on the same cell centre.
- Colour sampling modes: centre pixel, brightest, RMS average (sighack method).
- Background toggle black/white.
- Keys: `s` save, `b` background, `f` cycle sampling mode, `1` toggle squares, `2` toggle circles, `d` reset all settings to `CONFIG` defaults. Key handlers ignore events with Cmd/Ctrl/Alt held (old sketch returned `false` unconditionally and swallowed Cmd+R/Cmd+W). Every key change calls `pane.refresh()` so Tweakpane stays in sync.
- Save via `saveWithFallback` + `createFilenamer`/`datestring` from `@genart/p5-utils` (local-save-server if running, browser download otherwise). Namer rebuilt on each image load as `dottr.<imageName>.<datestring()>` so dropped images get their own names and reloads don't overwrite.
- Controls via Tweakpane (monorepo convention). Help = keyboard list in a Tweakpane folder; old Vue modals dropped.
- Image drop accepted anywhere in the window (window-level `dragover`/`drop`, default prevented), not only on the canvas - a drop outside a scaled-down canvas would otherwise navigate the tab away.
- View fit to window with CSS (`max-width: 100%; max-height: 100%; width/height: auto` on the canvas), so it tracks margin/outset growth and window resizes; save writes full resolution.
- Redraw only on settings change (`noLoop()` + `redraw()`); slider-triggered redraws debounced (~100ms).

### `CONFIG` defaults

| Setting | Default | Range |
| --- | --- | --- |
| `cellsAcross` | 40 | 2-200, step 1 |
| `inset` (%) | 0 | 0-99, step 1 |
| `outset` (px) | 4 | 0-100, step 1 |
| `margin` (px) | 0 | 0-200, step 1 |
| `circle` | true | - |
| `square` | false | - |
| `mode` | `average` | `centre` / `brightest` / `average` |
| `background` | `#000` | `#000` / `#fff` |

(The old sketch effectively booted with squares on because of an object-spread ordering bug; dottr is about dots, so circles default on.)

### Non-goals (MVP)

- Scribble mode (deferred - p5.scribble uses `curveVertex`, renamed `splineVertex` in p5 2.x with different end-point semantics).
- Video, SVG export, palettes, variable radius, non-square grids.
- Deploy target / GitHub Pages repo.

## Technical Approach

### Import

`git subtree add --prefix apps/dottr https://github.com/MichaelPaulukonis/dottr.git master` (default branch is `master`; keeps history, same as duo-chrome). Immediately after, before running any Nx/pnpm command, remove Nuxt/Vue/dat.gui/file-saver/vendored scribble, `package-lock.json`, `nuxt.config.js` and old lint config (scribble source stays retrievable from history for its bead). Keep `ciltone.jpeg` in `public/`.

### App shape

Template is `apps/aggressive-text-waves` (current conventions; monochromifier is legacy). Files: `src/`, `public/`, `docs/`, `index.html` (loads `/src/sketch.js` directly - no separate `main.js`), `project.json`, `package.json` (`"private": true`, `"version": "0.1.0"`), `vite.config.js` (with `server.fs.allow` for `../..` and `../../node_modules` so `libs/` imports resolve), `vitest.config.js`, `tsconfig.json` (`allowJs: true`), `.eslintrc.json` (`new-cap` exception for `p5`, as in aggressive-text-waves). Nx targets dev (port 5180), build, preview (4180), test (vitest), lint. Plain JS.

p5 2.x: dottr is the first 2.x app. `p5@^2` as an app-level dependency, imported directly (`import p5 from 'p5'`, instance mode), not via p5js-wrapper (1.x). Setup calls `p.pixelDensity(1)` - without it a Retina display doubles the backing store, so saves come out 2x upscaled and sampling a `p5.Graphics` sees `d^2` pixels.

### Modules

| File | Kind | Responsibility |
| --- | --- | --- |
| `src/grid.js` | pure | `computeGrid({ imageWidth, imageHeight, cellsAcross, outset, margin })` returns `{ cellSize, cols, rows, canvasWidth, canvasHeight, cells: [{ col, row, srcX, srcY, cx, cy }] }`. Math below. |
| `src/sampler.js` | pure | `sampleCell(pixels, imageWidth, imageHeight, srcX, srcY, cellSize, mode)` returns `[r, g, b]`. Reads the flat RGBA array directly; no p5 `color()` objects, no `dist()`. Rules below. |
| `src/renderer.js` | p5 | `renderDots(p, source, settings)`: `source.loadPixels()`, compute grid, resize canvas if size changed, fill background, then inside `push()`/`pop()` set `noStroke()` and `rectMode(CENTER)` and draw one `circle`/`square` per cell at `(cx, cy)` with sampled colour. `source` is a `p5.Image` or `p5.Graphics` at pixel density 1. Phase 3 normalises video frames into a density-1 `p5.Graphics` at the boundary rather than changing this signature. |
| `src/sketch.js` | p5 | Instance-mode sketch: `CONFIG` defaults, state, image loading (default + drop), Tweakpane panel, key handling, save. |

**Grid math** (`grid.js`):

- `n = clamp(cellsAcross, 1, imageWidth)`
- `cellSize = Math.floor(imageWidth / n)`
- `cols = Math.floor(imageWidth / cellSize)`, `rows = Math.floor(imageHeight / cellSize)` - the source is covered by whole cells; up to `cellSize - 1` remainder pixels on the right/bottom edges are dropped (same as the old sketch). `cols` may exceed `n` by a little when `imageWidth` isn't divisible by `n`; canvas size is always derived from `cols`/`rows`, never from `n` (that mix was the old bug).
- `canvasWidth = 2*margin + cols*cellSize + (cols+1)*outset`, `canvasHeight = 2*margin + rows*cellSize + (rows+1)*outset`
- `srcX = col*cellSize`, `srcY = row*cellSize`
- `cx = margin + outset + col*(cellSize + outset) + cellSize/2`, `cy` likewise with `row`

**Sampler rules** (`sampler.js`), with `r = cellSize/2` and the cell centre at `(srcX + r, srcY + r)`:

- `centre`: the pixel at the cell centre (floored, clamped to bounds). The old sketch sampled the cell's top-left corner; centre is a deliberate change.
- `average`: RMS per channel (`sqrt(mean(c^2))`, sighack method) over pixels inside the inscribed circle, using `dx*dx + dy*dy <= r*r` (no `sqrt` per pixel).
- `brightest`: the pixel with max Rec.601 luma (`0.299r + 0.587g + 0.114b`) inside the inscribed circle, starting from `-1` so all-black cells still return black. Deliberate change from p5 `brightness()` (HSB max-channel).
- If no pixel falls inside the circle (e.g. `cellSize === 1`), fall back to `centre`. Out-of-bounds pixels are skipped.

Dot size: `dotSize = max(1, cellSize * (1 - inset/100))`. Dots are unstroked - the old sketch's `strokeWeight(3)` added 3px to every dot.

### Data flow

Image loaded or setting changed -> `p.redraw()` -> `renderDots(p, state.image, state.settings)` -> grid -> per-cell sample -> draw. Save calls `saveWithFallback` with `namer()` and explicit `png` format on the full-resolution canvas.

### Error handling

- Default image load: `await p.loadImage(...)` in async `setup` wrapped in `try/catch`; on failure show a "drop an image" message. `draw`/`renderDots` return early while `state.image` is null.
- Dropped images loaded with `await p.loadImage(...)` (p5 2.x promise form, not the 1.x callback). Non-image drop (checked on native `File.type`): ignore, show the shared `showErrorMessage`.
- `cellsAcross` clamped so `cellSize >= 1`.

Not doing in MVP: caching the grid between frames. It's cheap for still images; revisit in Phase 3 if per-frame cost shows up.

## Testing Strategy

- Vitest unit tests: `grid.js` (dimensions, symmetric outset/margin for width and height, cell centres, clamping) and `sampler.js` (each mode on synthetic pixel arrays, edge clamping).
- Manual browser check: default image renders; drag a new image; each slider; each key; save produces a full-res PNG.
- `pnpm nx build dottr` and `pnpm nx lint dottr` pass.

## Risks & Mitigation

- **First p5 2.x app:** API differences (e.g. `preload` removed in 2.x - use async `setup` with `await p.loadImage`). Mitigation: no p5js-wrapper; check 2.x docs for each API used.
- **Mixed p5 versions in workspace:** root has `p5@1.x`. Mitigation: app-level `p5@^2`; verify resolved version in the built bundle.
- **Subtree brings unwanted files:** removed in the follow-up commit; history keeps them.

## Follow-up Beads

- Scribble mode on p5 2.x (patch vendored p5.scribble `curveVertex` -> `splineVertex`).
- Punch-ups: colour variable-radius dots, palettes, grid types (hex, offset), SVG export.
- Video: offline render via mediabunny with audio passthrough; live preview second.
- Deploy: `dottr` GitHub repo + gh-pages deploy target.

## Dependencies

- `p5@^2`, `tweakpane@^4`, `@genart/p5-utils` (`createFilenamer`, `datestring`, `saveWithFallback`, `showErrorMessage`).
- Dev: vitest, vite, eslint/standard per monorepo.
