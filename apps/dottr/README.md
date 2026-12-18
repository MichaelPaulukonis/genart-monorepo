# dottr

<a href="docs/screenshots/readme/circles_00.jpg"><img src="docs/screenshots/readme/circles_00.jpg" alt="Circle mosaic of a yellow-and-red image, 19 cells across, with the Tweakpane panel" width="480"></a>

Turns an image into a colour dot mosaic: the image is cut into a square grid, each cell is sampled for one colour, and a circle (and/or square) of that colour is drawn in its place. Unlike `monochromifier`, which does black-and-white halftone, dottr keeps the source colours - the result reads as a coarse, bead-like version of the original.

Started in 2021 as a standalone Nuxt project (`pixel8tr`, later [dottr](https://github.com/MichaelPaulukonis/dottr)), imported into the monorepo via git subtree and ported to p5 2.x.

## Run

```bash
pnpm nx dev dottr      # http://localhost:5180
pnpm nx build dottr    # -> dist/apps/dottr
pnpm nx test dottr
pnpm nx lint dottr
```

A default image loads on start. Drop any image anywhere on the page to replace it. Press `i` for the in-app help.

<a href="docs/screenshots/readme/squares_info.jpg"><img src="docs/screenshots/readme/squares_info.jpg" alt="In-app help over a square mosaic" width="480"></a>

## Controls

Tweakpane panel (top right):

| Control | What it does |
| --- | --- |
| cells across | Grid columns (2-200). Rows follow the image aspect. |
| inset % | Shrinks each dot inside its cell (0 = dot fills the cell). |
| outset px | Gap between cells, in source pixels. |
| margin px | Border around the whole mosaic, in source pixels. |
| output width px | Width of the saved image (500-6000, default 2000). |
| shapes: circle / square / seams | Which shape(s) to draw per cell. `seams` (off by default) draws squares at fractional positions, so anti-aliasing leaves faint background-coloured grid lines between touching squares (broken where circles cover them). Off, square edges snap to whole pixels and touch cleanly. |
| mode | Sampling mode (see below). |
| sampling: percentile / jitter / jitter scale / seed | Percentile mode settings (see below). |
| background | Black or white. |
| circle: mode / colour / ink / swap / core vs ring | Circle colour (see below). |
| help | Key map. |

Keys (ignored while typing in a pane field, and when Cmd/Ctrl/Alt is held so browser shortcuts still work):

| Key | Action |
| --- | --- |
| `s` | Save PNG (full res) |
| `b` | Toggle background black/white |
| `f` | Cycle sampling mode |
| `r` | New jitter seed (percentile mode) |
| `1` | Toggle squares |
| `2` | Toggle circles |
| `c` | Cycle circle colour |
| `x` | Swap square/circle colours |
| `o` | Toggle core vs ring |
| `g` | Toggle seams (faint grid lines between squares) |
| `z` | Toggle scribble (hand-drawn) |
| `d` | Reset all settings to defaults |
| `=` `+` `-` | Zoom in / out |
| `0` | Actual size (1:1) |
| `9` | Fit whole image |
| `i` `?` `Esc` | Toggle help |

Mouse: scroll (or trackpad pinch) over the image to zoom around the pointer; drag to pan when zoomed in.

## Sampling modes

- **centre** - the single pixel at the cell centre. Fastest, noisiest; shows fine detail as speckle.
- **brightest** - the brightest pixel inside the cell's inscribed circle, by Rec.601 luma (`0.299R + 0.587G + 0.114B`). Pops highlights.
- **average** (default) - RMS average over the inscribed circle (square each channel, mean, square root). A plain mean of sRGB values comes out too dark; RMS is a cheap approximation of averaging in linear light. Sampling the inscribed circle rather than the full cell matches the shape that gets drawn.
- **darkest** - the darkest pixel inside the inscribed circle, by the same Rec.601 luma as brightest. Pops shadows and dark lines.
- **percentile** - the pixel at a brightness rank inside the inscribed circle: 0 is (about) darkest, 50 the median, 100 (about) brightest. Always a real pixel from the cell, and less outlier-prone than the extremes at e.g. 10 or 90. *jitter* (0-50 points) wobbles the rank per cell using smooth seeded value noise, so the variation forms patches rather than static; *jitter scale* sets the patch size and *seed* (or `r`) picks the noise field. Flat areas barely change - every rank is the same colour there - so variation shows up at edges and texture.

## Circle colour

With both shapes on, each cell draws the square first and the circle on top, so the circle reads as a dot inside its square. By default both use the same sample; the `circle` folder gives the circle its own colour:

- **mode** - the circle's sampling mode. `match` (default) reuses the square's sample; any other mode samples the cell again (e.g. square `average`, circle `brightest`).
- **colour** (`c` cycles) - a transform of the circle's sample: `same`, `invert`, `complement` (hue rotated 180), `lighten`, `darken`, `contrast` (black or white by luma), or `fixed` (always the ink colour).
- **ink** - the colour used by `fixed`.
- **swap** (`x`) - trades the square's and circle's colours.
- **core vs ring** (`o`) - splits the cell: the circle samples the inner disc, the square the corners outside it (same sampling mode for both unless the circle has its own). Flat areas merge into one colour; edges and texture show as circles. Only visible when squares or swap are on. In `centre` mode both shapes get the centre pixel. At cell sizes of 3 source pixels or less the corners are empty and the square falls back to the centre pixel.

## Output and saving

Rendering goes into an off-screen buffer at `pixelDensity(1)`; the on-screen canvas is just that buffer scaled to fit the window. `s` saves the buffer, not the screen, so the PNG is always `output width` pixels wide (height follows the aspect) regardless of window size or Retina density.

The grid is computed in source pixels and every position and size is multiplied by one scale factor, so changing output width changes resolution only - the look is identical at 500px and 6000px. The 6000px cap keeps portrait images under browser canvas limits.

Filenames: `dottr.<image>.<datestring>-NNNNNN.png`, where `<image>` is the source file name without extension (path-unsafe characters replaced with `_`). The datestring is fixed per page load and per dropped image, and the counter increments per save, so a reload never overwrites earlier saves.

## Layout

```text
src/
  grid.js           pure grid math: cell positions, canvas size, output scale
  sampler.js        pure per-cell colour sampling over the flat RGBA array (no p5 objects, no per-pixel allocation)
  noise.js          pure seeded 2D value noise for percentile jitter
  renderer.js       draws the mosaic into the buffer using grid + sampler
  circle-colour.js  pure circle colour transforms
  controls.js       pure key -> settings mapping, key help, filename helpers
  sketch.js         p5 instance: Tweakpane, keys, drag-drop, display fit, save
  legacy/           original 2021 code, kept for reference only (not built)
```

`grid`, `sampler` and `controls` have no p5 or DOM dependencies, which is why they're unit tested directly. The sampler avoids allocation so it stays fast enough for per-frame use once video lands.

## Status / next

Follow-up beads:

- `genart-monorepo-cyi` - scribble (hand-drawn) mode on p5 2.x; `legacy/p5.scribble.js` is the old implementation
- `genart-monorepo-49a` - punch-ups: colour-driven radius, palettes, other grid types, SVG export
- `genart-monorepo-1kp` - video processing (offline render first, live preview second)
- `genart-monorepo-am1` - deploy (own GitHub repo + gh-pages target)

## Research (from the original project)

- [p5js-grid (musa11971)](https://github.com/musa11971/p5js-grid), [p5js-grid (temchik76)](https://github.com/temchik76/p5js-grid)
- [Average colour of an image region](https://stackoverflow.com/questions/44556692/javascript-get-average-color-from-a-certain-area-of-an-image/44557266)
- [Averaging RGB colours the right way](https://sighack.com/post/averaging-rgb-colors-the-right-way) - basis for the RMS average
- [Rasterisation](https://en.wikipedia.org/wiki/Rasterisation)
- Dan Gries: [imperfect rectangles](https://codepen.io/RectangleWorld/pen/uznqf), [imperfect circles](https://codepen.io/RectangleWorld/pen/murei)
- [Faster pixel ops in p5](https://medium.com/@pasquini/lets-build-digital-sand-paintings-with-p5js-a44a3d8587e7)
- [Theory behind a pixelate algorithm](https://stackoverflow.com/questions/4047031/help-with-the-theory-behind-a-pixelate-algorithm)
- [8bitartwork](https://8bitartwork.co.uk/) - iOS retro-image app with palette lists
