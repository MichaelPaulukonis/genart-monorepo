# Dottr Import - Design Spec

**Date:** 2026-12-11
**Bead:** genart-monorepo-kwx
**Scope:** MVP port of dottr into `apps/dottr` on p5 2.x. Punch-ups, scribble, video and deploy are follow-up beads.
**Status:** Approved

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
- Keys: `s` save (via `createNamer` from `@genart/p5-utils`), `b` background, `f` cycle sampling mode, `1` toggle squares, `2` toggle circles, `d` reset to defaults.
- Controls via Tweakpane (monorepo convention). Help = keyboard list in a Tweakpane folder; old Vue modals dropped.
- View scaled to fit the window; save writes full resolution.
- Redraw only on settings change (`noLoop()` + `redraw()`).

### Non-goals (MVP)

- Scribble mode (deferred - p5.scribble uses `curveVertex`, renamed `splineVertex` in p5 2.x with different end-point semantics).
- Video, SVG export, palettes, variable radius, non-square grids.
- Deploy target / GitHub Pages repo.

## Technical Approach

### Import

`git subtree add --prefix apps/dottr https://github.com/MichaelPaulukonis/dottr.git master` (keeps history, same as duo-chrome). Then remove Nuxt/Vue/dat.gui/file-saver/vendored scribble from the app (scribble source stays retrievable from history for its bead). Keep `ciltone.jpeg` in `public/`.

### App shape

Standard monorepo app: `src/`, `public/`, `docs/`, `project.json`, `package.json`, `vite.config.js`, `tsconfig.json` (`allowJs: true`), `index.html`. Nx targets dev (port 5180), build, preview (4180), test (vitest), lint. Plain JS.

p5 2.x: dottr is the first 2.x app. `p5@^2` as an app-level dependency, imported directly (`import p5 from 'p5'`, instance mode), not via p5js-wrapper (1.x).

### Modules

| File | Kind | Responsibility |
| --- | --- | --- |
| `src/grid.js` | pure | `computeGrid({ imageWidth, imageHeight, cellsAcross, outset, margin })` returns `{ cellSize, cols, rows, canvasWidth, canvasHeight, cells: [{ col, row, srcX, srcY, cx, cy }] }`. `srcX/srcY` = cell origin in source pixels; `cx/cy` = dot centre on canvas. Fixes the old height/outset bug: width and height use the same formula (`margin*2 + n*cellSize + (n+1)*outset`). |
| `src/sampler.js` | pure | `sampleCell(pixels, imageWidth, imageHeight, cell, cellSize, mode)` returns `[r, g, b]`. Modes `centre`, `brightest`, `average`. Reads the flat RGBA array directly; no p5 `color()` objects in the loop. `average` = RMS over pixels inside the inscribed circle; `brightest` = max luma (0.299r + 0.587g + 0.114b) inside the circle. |
| `src/renderer.js` | p5 | `renderDots(p, source, settings)`: `loadPixels` on source, compute grid, resize canvas if needed, fill background, draw one `circle`/`square` per cell with sampled colour. `source` is any p5 image-like (later: video frame). |
| `src/sketch.js` | p5 | Instance-mode sketch: `CONFIG` defaults, state, image loading (default + drop), Tweakpane panel, key handling, save, fit-to-window CSS scaling. |
| `src/main.js` | entry | Mounts sketch. |

Dot size: `dotSize = cellSize * (1 - inset/100)`, minimum 1px.

### Data flow

Image loaded or setting changed -> `p.redraw()` -> `renderDots(p, state.image, state.settings)` -> grid -> per-cell sample -> draw. Save calls `p.saveCanvas(namer())` on the full-resolution canvas.

### Error handling

- Non-image drop: ignore, log a console warning.
- `cellsAcross` clamped so `cellSize >= 1`.
- Cells partly outside the source are clamped to source bounds in the sampler.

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

- `p5@^2`, `tweakpane@^4`, `@genart/p5-utils` (createNamer).
- Dev: vitest, vite, eslint/standard per monorepo.
