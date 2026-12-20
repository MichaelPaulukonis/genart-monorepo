# Changelog

## [Unreleased]

## [2.7.0] - 2026-12-20

### Changed

- **dottr:** help dialog decluttered - keys come first, grouped (shapes, colour, view, app) in columns; the longer explanations moved into collapsible sections (sampling modes, circle colour, scribble and tone, grid). The panel's help folder uses the same groups

## [2.6.1] - 2026-12-19

### Fixed

- **dottr:** deployed build showed no canvas (2.6.0 regression). p5 2.4's Friendly Error System wrongly rejects a Graphics in the zoomed 9-argument `image()` and, in the minified build, crashed while formatting that warning. Friendly errors are now off in production builds

## [2.6.0] - 2026-12-18

### Added

- **dottr:** zoom and pan the preview - mouse wheel or trackpad pinch zooms at the cursor, drag pans when zoomed in; `0` actual size (1:1), `9` fit whole image, `=` `+` `-` step zoom. Pixels render crisp at 1 device px per buffer px and above. View survives setting changes and window resize, resets on a new image or output-width change. Saves unaffected
- Help dialog and README updated

## [2.5.0] - 2026-12-17

### Added

- **dottr:** scribble mode (`z`, or the scribble folder) draws every shape hand-drawn style: parallel hatch lines in its colour plus a wobbly outline, deterministic per seed. Folder sets roughness, hatch gap, hatch angle and line weight; sizes scale with output width so saves match the preview
- **dottr:** scribble hatch-angle variation - `angle jitter` lets each cell's hatch angle drift on a noise field (`angle scale`: low = smooth flow, high = cell-to-cell chaos), `circle angle +` turns the circle's hatching against the square's (90 = crosshatch); `r` rerolls the angles
- **dottr:** per-shape scribble outline toggles - `circle outline` on, `square outline` off by default (squares are hatch-only)
- **dottr:** scribble tone hatch - `tone range` shades by density: darkest shapes hatch at the gap, lightest up to that many times sparser (1 = off, default); `tone invert` flips it (light = tight) for dark backgrounds
- Help dialog updated

## [2.4.0] - 2026-12-16

### Fixed

- **dottr:** faint grid lines between touching squares. Fractional square edges (from output-width scaling) were anti-aliased, letting the background bleed through shared edge pixels; square edges now snap to whole pixels

### Added

- **dottr:** `seams` toggle (`g`, or the checkbox in the shapes folder) brings the faint grid lines back as an effect; off by default. Help dialog and README updated

## [2.3.0] - 2026-12-16

### Added

- **dottr:** core vs ring - the circle samples the cell's inner disc and the square the corners outside it, so flat areas merge and edges and texture show as circles. Toggle with `o` or the "core vs ring" checkbox in the circle folder; visible when squares or swap are on. Help dialog and README updated

## [2.2.0] - 2026-12-15

### Added

- **dottr:** `percentile` sampling mode - picks the pixel at a brightness rank (0 darkest, 50 median, 100 brightest) inside the inscribed circle; less outlier-prone than brightest/darkest and always a real pixel from the cell. `f` now cycles centre, brightest, average, darkest, percentile
- **dottr:** percentile jitter - smooth seeded value noise wobbles the rank per cell (jitter 0-50, jitter scale, seed), so variation forms patches rather than static; new "sampling" pane folder, `r` picks a new seed; help dialog and README updated

## [2.1.0] - 2026-12-14

### Added

- **dottr:** squares and circles together with distinct colours, circle drawn on top. New "circle" pane folder: circle sampling mode (`match` or its own mode), circle colour transform (same, invert, complement, lighten, darken, contrast, fixed ink), ink colour picker, and swap
- **dottr:** `c` cycles circle colour, `x` swaps square/circle colours; help dialog and README updated
- **dottr:** `darkest` sampling mode (lowest Rec.601 luma in the inscribed circle); `f` now cycles centre, brightest, average, darkest

## [2.0.0] - 2026-12-14

First monorepo release. Major bump because the standalone Nuxt app (last at 1.0.4) deploys to the same gh-pages site.

### Added

- **dottr:** draggable help dialog (`i`, `?`, `Esc`) with usage notes, key list, version, and home/GitHub links
- **dottr:** app title on screen; canvas inset 40px from the window edges
- **dottr:** `deploy` target publishing to github.com/MichaelPaulukonis/dottr gh-pages

## [0.1.0] - 2026-12-11

### Added

- **dottr:** imported from [github.com/MichaelPaulukonis/dottr](https://github.com/MichaelPaulukonis/dottr) via git subtree (history preserved); original 2021 Nuxt code kept in `src/legacy/` for reference
- **dottr:** ported to p5.js 2.x instance mode under Vite/Nx (dev port 5180)
- **dottr:** grid math and per-cell colour sampler rewritten as pure, p5-free modules with Vitest coverage; sampling modes centre, brightest (Rec.601 luma) and RMS average over the inscribed circle
- **dottr:** mosaic renders to a full-resolution off-screen buffer; saves use that buffer at a configurable output width (default 2000px, 500-6000), so the look is identical at any size
- **dottr:** Tweakpane UI with key-map help, keyboard shortcuts (`s` save, `b` background, `f` mode, `1`/`2` shapes, `d` reset) and drag-and-drop image loading anywhere on the page
- **dottr:** save filenames `dottr.<image>.<datestring>-NNNNNN.png` via `createFilenamer` + `saveWithFallback`
