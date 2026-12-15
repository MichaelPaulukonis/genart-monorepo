# Changelog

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
