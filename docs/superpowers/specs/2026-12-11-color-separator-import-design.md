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
6. **Don't drop behaviour.** Every legacy behaviour (halftone threshold, halftone ink tint, pattern dither) is carried over; where legacy was buggy the port fixes it rather than removing it.
7. **Revised after Antigravity review** (2026-12-12): mask polarity, undo, halftone fidelity, smoothing, composite tonality, export timing, controls, output cap, tests.

## Module layout (`apps/color-separator/src/`)

Pixel data everywhere in the core is `{ width, height, data: Uint8ClampedArray }` (RGBA, same shape as `ImageData`, density 1).

**Mask convention:** a mask is single-channel coverage `0..255` where `255` = full ink and `0` = paper. One convention across `separations`, `halftone` (darkness), `composite` and export. Legacy stored the inverse and flipped it back in `Riso.image()`; the port does not.

### Pure (Vitest, no p5)

| File | Responsibility |
| --- | --- |
| `pixels.js` | `create(w, h)`, `clone(px)`, `luma(r, g, b)`. Boundary helpers `fromImage(img)` / `toImage(p, px)` live here too and are the only p5-touching functions in the core (kept tiny; the rest of the file is pure). |
| `separations.js` | `rgbChannel(px, 'r'\|'g'\|'b')` (legacy complementary-split display). `cmykCoverage(px, channel)` returns a continuous `0..255` mask using standard `rgb2cmyk` (`(0,0,0)` -> `[0,0,0,255]`, no NaN, so the legacy `[0,0,0,0]` black special case is deleted). `threshold(mask, t)` snaps to `0/255`; the `c m y k` keys apply it (legacy look), composite does not. `rgbMask(px, channel)` = `255 - channelValue` for composite rows. `singleColor(px, channel, rgb)` with the legacy `['b','r','g']` offset bug fixed. `targetColor(px, targetRgb, threshold)` (deltaE in Lab, `rgb2lab` + `deltaE` moved from sketch). No multi-channel averaging (nothing uses it). |
| `dither.js` | Error-diffusion modes ported from `ditherImage` (Floyd-Steinberg, Bayer, `none` = plain threshold, and the others present). `patternDither(px, template, cellSize)` for the photo-dither path: indexing bug fixed (`(x + y*w)*4`), and brightness mapped over `0..255` luma (legacy mapped `0..100`) with the template level clamped to `[0, steps-1]`. All 7 legacy templates loaded and decoded once at startup; a template picker exposes them (legacy hardcoded index 1). |
| `halftone.js` | `halftoneCells(px, { gridSize, angle })` returns `[{ x, y, darkness }]` in source coordinates. Angle is in **degrees** (legacy never set `angleMode`, so its `45` was 45 radians; the port standardises on degrees and converts once in this module and in `renderer.js`). Rotation is maths: iterate a grid in rotated space covering the **rotated** bounding box (`|w cos| + |h sin|` by `|w sin| + |h cos|`, plus one `gridSize` of padding) so corners are never clipped, map each cell centre back to source, sample luma there, skip cells outside the image or with luma 255. Replaces the 2x rotated-canvas trick. Drawing is p5's job. |
| `oplog.js` | Undo is a stack of **chains**; a chain is an array of `{ op, settings }` (a few small objects, so copies are cheap). `createHistory({ cap = 20 })` with `current()`, `apply(entry)`, `edit(settings)`, `undo()`. `apply` pushes a copy of the current chain, then: a from-source op (`rgb cmyk original single target composite`) starts a new chain `[entry]`; a chained op (`dither patternDither halftone`) appends. `edit` (control changes) mutates the last entry's settings in place without pushing, so slider drags never fill the cap or stack duplicate ops. `undo` pops back to the previous chain (`c -> d -> m -> u` returns to `c -> d`); undo on empty history is a no-op. **Halftone is strictly terminal:** `d`/`p` after `h` are ignored with a status note, so `replay` stays pure. `replay(source, chain, ops)` folds pixel ops; if the chain ends in halftone it returns `{ pixels, halftone: settings }` for the renderer. |
| `composite.js` | `composite(layers, w, h)` where layers are `{ mask, ink: [r,g,b], opacity }` with continuous masks. Starts from paper white; per layer, `inked = lerp(255, ink, (mask/255) * opacity)` per channel, then multiply into the running result (`out = out * inked / 255`). Opacity 0 leaves paper white. Returns pixel data. |
| `inks.js` | Riso palette and neon list (from `colors.js`), plus named process inks (C M Y K). |

### p5 shell

| File | Responsibility |
| --- | --- |
| `renderer.js` | `draw(buffer, result, { scale })`. Resizes the buffer to `round(w*scale) x round(h*scale)` when needed (buffer created at `pixelDensity(1)`, re-asserted after resize). Smoothing is set **after** every resize because resizing resets canvas state: pixel path calls `noSmooth()` then draws via a reused scratch `p5.Image` (recreated only when dimensions change); halftone path calls `smooth()`, fills white, and draws each cell's shape (all `halftonePatterns` shapes) in black, each `push/translate(x*scale, y*scale)/rotate(angle)/pop` around its own centre with `ellipseMode(CENTER)` and `rectMode(CENTER)`, size from darkness and `gridSize*scale`. Then, if `threshold` is set (legacy default), the halftone is snapped to 1-bit (`dither 'none'`) at output scale, as legacy did, so edges are clean; ink tint is applied after the snap (legacy piped halftone through `Riso(params.color)`). Black-first matters: thresholding shapes already drawn in a light ink (yellow, neon) would erase them. Cross-step contracts (signatures, mask layout, CONFIG defaults) live in plan 07. |
| `controls.js` | Tweakpane 4: threshold, dither type, pattern template, halftone shape/size/angle(deg)/threshold on-off, channel for `a`, target colour for `e` (colour field; the legacy eyedropper was a random-RGB stub and is not ported), ink colour (Riso/neon/process presets plus free picker) used by `a` and halftone, composite panel (family CMYK/RGB, 2-4 rows: channel, ink, opacity), output width, sample-image dropdown. Control changes call `history.edit` and replay throttled to one per animation frame. Settings only - no help here. |
| `infobox.js` | Dragline's draggable `#info-box` (with the translate-baseline fix). |
| `sketch.js` | p5 instance mode, `async setup` (p5 2.x has no `preload`): await the default image and the 7 dither templates, and ignore keys and drops until loading finishes. State, keys, window-level drop, fit-to-screen display canvas (drawn with `noSmooth()` for pixel results, `smooth()` for halftone, so the fitted preview isn't blurred), save and export-all via `@genart/p5-utils` (`createFilenamer`, `saveWithFallback`). |

`src/legacy/` keeps the original `sketch.js`, `colors.js`, `layers.js`, `undo.js` and Vue components for reference; excluded from lint and tests.

Bugs fixed in the port: photo-dither pixel indexing; the `pixelDensity(1)` hack (buffer is created at density 1 explicitly, display canvas keeps default density so it is sharp on Retina).

## State and data flow

State: `{ source, log, result, settings, outputWidth }`.

- `source`: loaded image as pixel data. Drop or sample load replaces it and clears the log.
- A key calls `history.apply(entry)`; a control change calls `history.edit(settings)`. Either way `result = replay(source, history.current())`.
- Halftone is strictly terminal (see `oplog.js`). It is the one op that benefits from output scale, and keeping it last keeps the core pure.
- `u` calls `history.undo()` and replays. Cap 20.
- **Why an op log, not image snapshots** (the maintainer's usual undo, from polychrometext): there the stack grew with every paint stroke, so replay got long and slow. Here a chain is at most one from-source op plus a couple of chained ops, so replay cost is bounded by chain length, not history length. Snapshots would also be 20 full-size buffers at up to 6000 px output.
- After replay: `renderer.draw(buffer, result, scale)` then `p.redraw()`; `draw()` fits the buffer onto the display canvas (inset from window edges).

### Composite (punch-up A)

Composite panel: pick a family (CMYK or RGB) and 2-4 channel rows, each with an ink and opacity. Masks are continuous (`cmykCoverage` / `rgbMask`) so overprints keep tonal range rather than posterising. `composite()` multiplies them over white. Logged as one from-source entry `{ op: 'composite', settings }`, so dither or halftone can chain after it. Until follow-up D, `composite -> h` previews as one halftone of the merged composite in the selected ink; export-all differs (below).

### Export all (punch-up B)

`x` key. Channels: the composite rows if composite is the current from-source op, else C M Y K. Each channel's mask is rendered in its ink at output size and saved as its own PNG via `saveWithFallback`, named `color-sep.<stem>.<channel>.png`. The rest of the current chain is applied per channel: dither/pattern dither on each mask, and if the chain ends in halftone, each channel is halftoned with the same settings (hook for follow-up D: per-channel angles). So export-all output can differ from the merged on-screen preview; the help text says so.

**Timing:** `saveWithFallback` is only awaitable on the local-save-server path (a `fetch`); its browser fallback calls `saveCanvas`, which fires `toBlob` and returns immediately. Browsers drop or block several programmatic downloads started in one burst, so export-all waits about 100 ms between channels. `setTimeout(0)` would queue them as separate tasks but still within the same few milliseconds, which is the burst the browser reacts to. Chrome will still ask once per site to "allow multiple downloads". The exact delay is tuned in the manual browser check.

### Ink picker (punch-up C)

Tweakpane colour field plus preset list (Riso, neons, process). Used by composite rows, single-colour (`a`) and halftone ink.

## Keys

| Key | Action |
| --- | --- |
| r g b | RGB channel |
| c m y k | CMYK channel |
| o | original |
| a | single colour |
| e | target colour |
| d | dither |
| h | halftone (chained, terminal) |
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
- `git subtree add --prefix=apps/color-separator https://github.com/MichaelPaulukonis/color-separator.git master` (keep history). Merge to main with `--no-ff` (subtree exception to `decision-squash-merge`).
- `README.md` -> `apps/color-separator/docs/original-readme-notes.md`; `notes/notes.md` -> `docs/original-notes.md`. Preserved for later review, not turned into beads. `TONKOTSU.md` and `study/` -> `src/legacy/`.
- Delete Nuxt: `nuxt.config.js`, `pages/`, `layouts/`, `plugins/`, `package-lock.json`, `jsconfig.json`. Vue components move to `src/legacy/`.
- Sample images and dither templates from `assets/` to `public/`.

## App shell

Copied from dottr: `project.json` (Nx targets incl. deploy to the app's own repo `gh-pages`), `vite.config`, `tsconfig.json` with `allowJs`, Vitest, ESLint/StandardJS. Deps: `p5@^2`, `tweakpane@^4`, `@genart/p5-utils`. Dev port 5181. Add to the AGENTS.md app table.

## Error handling

- Non-image drop: status message, state unchanged.
- Output width clamped so the longest side is at most 6000 px (dottr's `OUTPUT_WIDTH_MAX`; a 16k RGBA buffer is ~1 GB), with a status note. Status notes use a non-error style (check what `@genart/p5-utils` offers; add an info variant if it only has error toasts).
- `d`/`p` after `h`: ignored with a status note.
- Large dropped photos: control-driven replays are throttled to one per frame; `targetColor` (Lab per pixel) is the slowest op and is measured in the manual check.
- Export-all failures for one channel are reported and the rest continue.

## Testing

Test-first for the pure modules (Vitest):

- `separations`: white -> all coverage 0; pure cyan -> C 255, others 0; black -> K 255, CMY 0 (no NaN); mid-grey gives continuous K; `threshold` snaps; `rgbMask` polarity matches `cmykCoverage`; `singleColor` channel offsets; deltaE target hits/misses.
- `dither`: tiny fixed inputs give deterministic Floyd-Steinberg, Bayer and `none` output; pattern dither indexes correctly (regression for `x * y`) and stays in bounds at luma 0, 128, 255.
- `halftone`: cell count and positions for given grid/angle; angle 0 matches a plain grid; angle in degrees (45 differs from 45 rad); darkness from luma; a 100x40 image at 45 deg has cells covering all four corners; cells outside the image skipped.
- `oplog`: from-source starts a new chain; chained appends; `c -> d -> m -> u` returns to `c -> d`; undo on empty is a no-op; `edit` mutates in place and does not push (a 50-step slider drag leaves history length unchanged); `d` after `h` ignored; cap holds; replay folds in order.
- `composite`: opacity 0 stays white; opacity 1 equals plain multiply; continuous masks give intermediate values; multiply is order-independent.
- `renderer`: scale maths; pixel path calls `noSmooth()` after `resizeCanvas`; halftone path calls `smooth()`, uses CENTER modes, rotates per cell, applies threshold then tint; `pixelDensity(1)` survives resize. Mocked `p5.Graphics` as in dottr's `renderer.test`.
- `sketch` (light): keys and drop ignored before load completes; non-image drop leaves state unchanged.

Manual browser check: 4x halftone save has crisp, clean-edged dots in the chosen ink; export-all writes 4 PNGs (tune the inter-save delay); undo through `c -> d -> m -> u`; slider drag on a large photo stays responsive; help dialog toggles and drags.

## Out of scope (follow-up beads)

- (D) Per-channel halftone screen angles (C 15, M 75, Y 0, K 45) in export-all and composite.
- Acting on the preserved README/notes research links.
- Video input.
