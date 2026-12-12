# color-separator import - design

Bead: `genart-monorepo-x5g` (children `x5g.1` subtree import, `x5g.2` off-screen renderer). Template: dottr import (`genart-monorepo-kwx`, `docs/superpowers/specs/2026-12-11-dottr-import-design.md`).

## Goal

Bring `github.com/MichaelPaulukonis/color-separator` (Nuxt 2 + Vue + p5 1.7, last touched 2025-05) into the monorepo as `apps/color-separator`, on p5 2.x with a pure, tested core. Then punch it up into a real separation tool: overprint composites, per-channel export, ink picker, and high-resolution output.

## Source app (what exists today)

One 1,000-line `src/sketch.js` plus Vue components.

| Key | Operation | Notes |
| --- | --- | --- |
| r g b | RGB channel | channel value written into the complementary-colour channels (r shows as magenta-ish split, etc.) |
| c m y k | CMYK channel | `rgb2cmyk`, averaged if several channels, thresholded to 0/255 mask, drawn via a Riso class (subclass of `p5.Graphics`) with multiply blend |
| o | original | |
| a | single colour | first letter of `params.channel`, tinted with `params.color` |
| e | target colour | deltaE (Lab) distance to `params.extractColor` under threshold |
| d | dither | Floyd-Steinberg, Bayer and other error-diffusion modes (adapted from meemoo) |
| h | halftone | rotates source onto a 2x canvas, samples luma per grid cell, draws pattern shapes, rotates back, crops, optional threshold. Works on current result |
| p | photo dither | template-PNG pattern dither on 5px cells. Works on current result. **Bug:** indexes pixels as `x * y` instead of `(x + y * w) * 4` |
| u | undo | 10 full-size snapshots |
| G | gallery | 7 sample images in a custom canvas grid; clashes conceptually with `g` |
| s | save | already saves the full-resolution storage layer, not the screen |
| ? | help | Vue modal |

`Layers` already keeps a full-resolution storage `p5.Graphics` and draws a scaled copy to the screen canvas. `pixelDensity(1)` is hardcoded with the comment "halftone (and other riso funcs) don't work with 2 NO IDEA".

## Decisions (from brainstorming)

1. **High-resolution saves** mean a chosen output width (multiplier of source). Halftone and pattern output is redrawn at that size so shapes stay crisp; pixel-wise separations are upscaled nearest-neighbour (blocky but faithful). Same `outputWidth` idea as dottr.
2. **Port scope:** every image operation carries over. Gallery is dropped in favour of a "load sample" dropdown. Undo becomes an operation log replayed from source instead of buffer snapshots.
3. **Punch-ups in this spec:** (A) overprint composite, (B) export all separations, (C) ink colour picker. Per-channel halftone screen angles (D) is a follow-up bead.
4. **Architecture:** pure pixel core with a thin p5 shell (dottr layout).
5. **Help:** dragline-style `#info-box` dialog, per repo decision `decision-help-screen`. Not a Tweakpane folder.

## Module layout (`apps/color-separator/src/`)

Pixel data everywhere in the core is `{ width, height, data: Uint8ClampedArray }` (RGBA, same shape as `ImageData`, density 1).

### Pure (Vitest, no p5)

| File | Responsibility |
| --- | --- |
| `pixels.js` | `create(w, h)`, `clone(px)`, `luma(r, g, b)`. Boundary helpers `fromImage(img)` / `toImage(p, px)` live here too and are the only p5-touching functions in the core (kept tiny; the rest of the file is pure). |
| `separations.js` | `rgbChannel(px, 'r'\|'g'\|'b')`, `cmykMask(px, channels, threshold)` returning a 0/255 mask (channels is one or more of `c m y k`, averaged as today), `singleColor(px, channel, rgb)`, `targetColor(px, targetRgb, threshold)` (deltaE in Lab, `rgb2lab` + `deltaE` moved from sketch). |
| `dither.js` | Error-diffusion modes ported from `ditherImage` (Floyd-Steinberg, Bayer, and the others present). `patternDither(px, template, cellSize)` for the photo-dither path with the indexing bug fixed. Templates decoded to pixel data once at load. |
| `halftone.js` | `halftoneCells(px, { gridSize, angle })` returns `[{ x, y, darkness }]` in source coordinates. Rotation is maths: iterate a grid in rotated space covering the image's bounding box, map each cell centre back to source, sample luma there, skip cells outside the image or with luma 255. Replaces the 2x rotated-canvas trick. `rasterize(cells, w, h, shape, scale)` is not here - drawing is p5's job. |
| `oplog.js` | `createLog({ cap = 20 })` with `push(entry)`, `undo()`, `entries()`. Entries are `{ op, settings }`. From-source ops (`rgb cmyk original single target composite`) reset the log to `[entry]`; chained ops (`dither halftone patternDither`) append. `replay(source, entries, ops)` folds the entries into a result. |
| `composite.js` | `composite(layers, w, h)` where layers are `{ mask, ink: [r,g,b], opacity }`. Starts from paper white, multiply-blends each ink where the mask is dark, weighted by opacity. Returns pixel data. |
| `inks.js` | Riso palette and neon list (from `colors.js`), plus named process inks (C M Y K). |

### p5 shell

| File | Responsibility |
| --- | --- |
| `renderer.js` | `draw(buffer, result, { scale, halftone })`. Resizes the buffer to `round(w*scale) x round(h*scale)` when needed. Pixel results: `toImage`, `noSmooth()`, image at scale. Halftone results: background white, draw each cell's shape (circle, square, line, etc. as in `halftonePatterns`) at `(x*scale, y*scale)` with size from darkness and `gridSize*scale`, rotated by the angle. |
| `controls.js` | Tweakpane 4: operation params (threshold, dither type, halftone shape/size/angle), composite panel (2-4 channel rows: channel, ink with Riso/neon presets plus free hex picker, opacity), output width, sample-image dropdown. Settings only - no help here. |
| `infobox.js` | Dragline's draggable `#info-box` (with the translate-baseline fix). |
| `sketch.js` | p5 instance mode. State, keys, window-level drop, fit-to-screen display canvas, save and export-all via `@genart/p5-utils` (`createFilenamer`, `saveWithFallback`). |

`legacy/` keeps the original `sketch.js`, `colors.js`, `layers.js`, `undo.js` and Vue components for reference; excluded from lint and tests.

Bugs fixed in the port: photo-dither pixel indexing; the `pixelDensity(1)` hack (buffer is created at density 1 explicitly, display canvas keeps default density so it is sharp on Retina).

## State and data flow

State: `{ source, log, result, settings, outputWidth }`.

- `source`: loaded image as pixel data. Drop or sample load replaces it and clears the log.
- Key or control change creates an entry, pushes it to the log, then `result = replay(source, log)`.
- Halftone produces cells, not pixels, so it is terminal for display: if a chained op follows a halftone, it receives the halftone rasterized at 1x (via an offscreen draw at scale 1) as input. Display and save use the crisp redraw when halftone is last.
- `u` pops the log and replays. Cap 20. Replay from source at source resolution is cheap enough; no buffers stored.
- After replay: `renderer.draw(buffer, result, scale)` then `p.redraw()`; `draw()` fits the buffer onto the display canvas (inset from window edges).

### Composite (punch-up A)

Composite panel: pick a family (CMYK or RGB) and 2-4 channel rows, each with an ink and opacity. Masks come from `cmykMask` / `rgbChannel` (converted to a mask by luma) on the source. `composite()` multiplies them over white. Logged as one from-source entry `{ op: 'composite', settings }`, so dither or halftone can chain after it.

### Export all (punch-up B)

`x` key. Channels: the composite rows if composite is the current from-source op, else C M Y K. Each channel's mask is rendered in its ink at output size and saved as its own PNG via `saveWithFallback`, named `color-sep.<stem>.<channel>.png`. If the chain contains a halftone, each channel is halftoned with the same settings before export (hook for follow-up D: per-channel angles). Saves run sequentially (await each) to avoid the browser's multiple-download blocking.

### Ink picker (punch-up C)

Tweakpane colour field plus preset list (Riso, neons, process). Used by composite rows and by single-colour (`a`).

## Keys

| Key | Action |
| --- | --- |
| r g b | RGB channel |
| c m y k | CMYK channel |
| o | original |
| a | single colour |
| e | target colour |
| d | dither |
| h | halftone (chained) |
| p | photo/pattern dither (chained) |
| u | undo |
| s | save current result at output size |
| x | export all separations |
| i ? Esc | toggle help |

Gallery (`G`) removed.

## Help and layout

Per `decision-help-screen`: `#info-box` dialog in `index.html`, toggled by `i` / `?` / Esc plus a close button, draggable. Contains the title, short usage (drop an image; from-source vs chained ops; composite; export-all), the full key list, links to home and GitHub. Main canvas inset from screen edges; app name on screen.

## Import mechanics (`x5g.1`)

- Branch `feat/color-separator-import`.
- `git subtree add --prefix=apps/color-separator https://github.com/MichaelPaulukonis/color-separator.git main` (keep history). Merge to main with `--no-ff` (subtree exception to `decision-squash-merge`).
- `README.md` -> `apps/color-separator/docs/original-readme-notes.md`; `notes/notes.md` -> `docs/original-notes.md`. Preserved for later review, not turned into beads. `TONKOTSU.md` and `study/` -> `legacy/`.
- Delete Nuxt: `nuxt.config.js`, `pages/`, `layouts/`, `plugins/`, `package-lock.json`, `jsconfig.json`. Vue components move to `legacy/`.
- Sample images and dither templates from `assets/` to `public/`.

## App shell

Copied from dottr: `project.json` (Nx targets incl. deploy to the app's own repo `gh-pages`), `vite.config`, `tsconfig.json` with `allowJs`, Vitest, ESLint/StandardJS. Deps: `p5@^2`, `tweakpane@^4`, `@genart/p5-utils`. Dev port 5181. Add to the AGENTS.md app table.

## Error handling

- Non-image drop: status message, state unchanged.
- Output width clamped so the longest side is at most 16,384 px, with a status note.
- Export-all failures for one channel are reported and the rest continue.

## Testing

Test-first for the pure modules (Vitest):

- `separations`: white -> CMYK zero mask; pure cyan -> full C mask; black behaviour matches legacy (`[0,0,0,0]` special case); RGB channel values; deltaE target hits/misses.
- `dither`: tiny fixed inputs give deterministic Floyd-Steinberg and Bayer output; pattern dither indexes correctly (regression for the `x * y` bug).
- `halftone`: cell count and positions for given grid/angle; angle 0 matches a plain grid; darkness from luma; cells outside the image skipped.
- `oplog`: from-source resets, chained appends, undo pops, cap holds, replay folds in order.
- `composite`: multiply over white, opacity weighting, order independence of multiply.
- `renderer`: scale maths and halftone vs pixel path with a mocked `p5.Graphics` (as dottr's `renderer.test`).

Manual browser check: 4x halftone save has crisp dots; export-all writes 4 PNGs; undo through a chain; help dialog toggles and drags.

## Out of scope (follow-up beads)

- (D) Per-channel halftone screen angles (C 15, M 75, Y 0, K 45) in export-all and composite.
- Acting on the preserved README/notes research links.
- Video input.
