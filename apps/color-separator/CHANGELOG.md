# Changelog

## [2.0.0] - 2026-12-13

Rewrite of the standalone Nuxt app (last at 1.0.65) as a monorepo p5 2.x app.

### Added

- **color-separator:** imported from [github.com/MichaelPaulukonis/color-separator](https://github.com/MichaelPaulukonis/color-separator) via git subtree (history preserved); original Nuxt code kept in `src/legacy/`, original README and notes in `docs/` for later review
- **color-separator:** ported to p5.js 2.x instance mode under Vite/Nx (dev port 5181)
- **color-separator:** separations, dither, halftone, composite and op history rewritten as pure, p5-free modules with Vitest coverage
- **color-separator:** renders to a full-resolution off-screen buffer; saves use it at a configurable output width (default 2000px, 500-6000); halftone redrawn at output scale so dots stay clean at any size
- **color-separator:** op history distinguishes from-source and chained ops; panel edits update the matching op in place instead of growing the undo stack
- **color-separator:** Tweakpane panel (threshold, dither type, pattern template, halftone, single channel, target colour, ink presets, output width, sample images)
- **color-separator:** composite panel overprints up to four CMYK/RGB channels in chosen inks and opacities; `x` exports one PNG per plate
- **color-separator:** draggable help dialog (`i`/`?`/`Esc`), drag-and-drop image loading anywhere on the page, keys ignored while typing in the panel or with Cmd/Ctrl/Alt held

### Fixed

- **color-separator:** legacy bugs fixed in the port and pinned by tests: pattern-dither pixel indexing (`x * y`), pattern brightness range (`0..100` -> `0..255` luma), single-colour channel offset, CMYK black special case (standard `rgb2cmyk`, no NaN), halftone angle in degrees not radians, halftone grid coverage at rotated angles
