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
- Off-screen buffer + fit-to-screen display (pattern used across the monorepo): dots render into a full-resolution `p5.Graphics` buffer; the on-screen canvas is sized to fit the window and `draw` scales the buffer onto it. Save writes the buffer, so it is clean and full-res. Future UI overlays (grid preview, hover marker) draw on the display canvas only and never reach saves; no overlays in MVP. Display canvas refits on window resize and when the buffer size changes.
- Redraw only on settings change (`noLoop()` + `redraw()`); slider-triggered redraws debounced (~100ms).

### `CONFIG` defaults

| Setting | Default | Range |
| --- | --- | --- |
| `outputWidth` (px) | 2000 | 500-6000, step 100 (saved/buffer width; height follows aspect) |
| `cellsAcross` | 40 | 2-200, step 1 |
| `inset` (%) | 0 | 0-99, step 1 |
| `outset` (px) | 4 | 0-100, step 1 |
| `margin` (px) | 0 | 0-200, step 1 |
| `circle` | true | - |
| `square` | false | - |
| `mode` | `average` | `centre` / `brightest` / `average` |
| `background` | `#000` | `#000` / `#fff` |

`outset`/`margin` are in source pixels, not output pixels, so the look is identical at any `outputWidth` - only bigger. The 6000 cap keeps a portrait source around 6000x8900 (~53 MP, ~210 MB RGBA), under browser canvas limits; measured on the default image, render time is driven by cell count, not output size (bead genart-monorepo-aeo).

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

p5 2.x: dottr is the first 2.x app. `p5@^2` as an app-level dependency, imported directly (`import p5 from 'p5'`, instance mode), not via p5js-wrapper (1.x). The buffer is created with `pixelDensity(1)` - otherwise on Retina it doubles its backing store, so saves come out 2x upscaled and sampling it sees `d^2` pixels. The display canvas keeps the default density so it stays sharp on Retina.

Buffer created with `p.createGraphics` directly in dottr. The shared `createOffscreenCanvas` in `@genart/p5-utils` is square-only and fixed-size; generalizing it is bead genart-monorepo-43o, not this work.

### Modules

| File | Kind | Responsibility |
| --- | --- | --- |
| `src/grid.js` | pure | `computeGrid({ imageWidth, imageHeight, cellsAcross, outset, margin })` returns `{ cellSize, cols, rows, canvasWidth, canvasHeight, cells: [{ col, row, srcX, srcY, cx, cy }] }`. `outputSize({ canvasWidth, canvasHeight, outputWidth })` returns `{ scale, width, height }` for the buffer. Math below. |
| `src/sampler.js` | pure | `sampleCell(pixels, imageWidth, imageHeight, srcX, srcY, cellSize, mode)` returns `[r, g, b]`. Reads the flat RGBA array directly; no p5 `color()` objects, no `dist()`. Rules below. |
| `src/renderer.js` | p5 | `renderDots(target, source, settings)`: `target` is the off-screen `p5.Graphics` buffer. `source.loadPixels()`, compute grid, compute `outputSize`, `target.resizeCanvas` if size changed, fill background, then inside `push()`/`pop()` set `noStroke()` and `rectMode(CENTER)` and draw one `circle`/`square` per cell at `(cx*scale, cy*scale)` with sampled colour. `source` is a `p5.Image` or `p5.Graphics` at pixel density 1. Phase 3 normalises video frames into a density-1 `p5.Graphics` at the boundary rather than changing this signature. |
| `src/sketch.js` | p5 | Instance-mode sketch: `CONFIG` defaults, state, image loading (default + drop), Tweakpane panel, key handling, save. |

**Grid math** (`grid.js`):

- `n = clamp(cellsAcross, 1, imageWidth)`
- `cellSize = Math.floor(imageWidth / n)`
- `cols = Math.floor(imageWidth / cellSize)`, `rows = Math.floor(imageHeight / cellSize)` - the source is covered by whole cells; up to `cellSize - 1` remainder pixels on the right/bottom edges are dropped (same as the old sketch). `cols` may exceed `n` by a little when `imageWidth` isn't divisible by `n`; canvas size is always derived from `cols`/`rows`, never from `n` (that mix was the old bug).
- `canvasWidth = 2*margin + cols*cellSize + (cols+1)*outset`, `canvasHeight = 2*margin + rows*cellSize + (rows+1)*outset`
- `srcX = col*cellSize`, `srcY = row*cellSize`
- `cx = margin + outset + col*(cellSize + outset) + cellSize/2`, `cy` likewise with `row`

**Buffer sizing** (`outputSize`): the grid stays in source pixels (sampling never changes); drawing is scaled. `scale = outputWidth / canvasWidth`, buffer = `round(canvasWidth*scale) x round(canvasHeight*scale)` (each at least 1). Downscaling (`outputWidth < canvasWidth`) is allowed - nothing breaks, it's just a smaller save. Missing `outputWidth` means `scale = 1`.

**Sampler rules** (`sampler.js`), with `r = cellSize/2` and the cell centre at `(srcX + r, srcY + r)`:

- `centre`: the pixel at the cell centre (floored, clamped to bounds). The old sketch sampled the cell's top-left corner; centre is a deliberate change.
- `average`: RMS per channel (`sqrt(mean(c^2))`, sighack method) over pixels inside the inscribed circle, using `dx*dx + dy*dy <= r*r` (no `sqrt` per pixel).
- `brightest`: the pixel with max Rec.601 luma (`0.299r + 0.587g + 0.114b`) inside the inscribed circle, starting from `-1` so all-black cells still return black. Deliberate change from p5 `brightness()` (HSB max-channel).
- If no pixel falls inside the circle (e.g. `cellSize === 1`), fall back to `centre`. Out-of-bounds pixels are skipped.

Dot size: `dotSize = max(1, cellSize * scale * (1 - inset/100))` - the 1px floor is in output pixels. Dots are unstroked - the old sketch's `strokeWeight(3)` added 3px to every dot.

### Data flow

Image loaded or setting changed -> `renderDots(state.buffer, state.image, state.settings)` -> grid -> per-cell sample -> draw into buffer -> `p.redraw()` -> `draw` scales buffer onto the display canvas. Save calls `saveWithFallback(p, state.buffer, namer() + '.png')` (verify `p5.Graphics.canvas` still exists in p5 2.x, which `saveWithFallback` relies on; use `buffer.elt` wrapper if not).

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
- (Exists) genart-monorepo-43o: generalize `createOffscreenCanvas` for non-square buffers; dottr migrates to it once done.

## Dependencies

- `p5@^2`, `tweakpane@^4`, `@genart/p5-utils` (`createFilenamer`, `datestring`, `saveWithFallback`, `showErrorMessage`).
- Dev: vitest, vite, eslint/standard per monorepo.
