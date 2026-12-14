# color-separator

| Source | Cyan plate | Halftone in Riso Fluorescent Red |
| --- | --- | --- |
| [![Source image](docs/screenshots/readme/soursweets_00.jpg)](docs/screenshots/readme/soursweets_00.jpg) | [![Cyan separation](docs/screenshots/readme/soursweets_cyan.jpg)](docs/screenshots/readme/soursweets_cyan.jpg) | [![Halftone in Riso Fluorescent Red](docs/screenshots/readme/soursweets_halftone_fp.jpg)](docs/screenshots/readme/soursweets_halftone_fp.jpg) |

Splits an image into print-style colour separations: pull out an RGB or CMYK channel, a single channel in any ink, or everything close to a target colour; then dither, pattern-dither or halftone the result. A composite mode overprints up to four channels in chosen inks (Riso, neon, process), and export-all saves one PNG per plate.

Started in 2021 as a standalone Nuxt project ([color-separator](https://github.com/MichaelPaulukonis/color-separator)), imported into the monorepo via git subtree and ported to p5 2.x.

## Run

```bash
pnpm nx dev color-separator      # http://localhost:5181
pnpm nx build color-separator    # -> dist/apps/color-separator
pnpm nx test color-separator
pnpm nx lint color-separator
```

A sample image loads on start. Drop any image anywhere on the page to replace it, or pick another sample in the panel. Press `i` for the in-app help.

![In-app help over a neon halftone](docs/screenshots/readme/info.jpg)

## How operations combine

- **From-source** keys (`r g b c m y k o a e`, and the composite panel's Apply) start over from the original image.
- **Chained** keys (`d p h`) work on the current result, once each per chain. Halftone is always last: undo it before dithering.
- Panel changes edit the matching step in place and re-render live, so dragging a slider doesn't grow the undo history.

## Keys

Ignored while typing in a panel field, and when Cmd/Ctrl/Alt is held so browser shortcuts still work.

| Key | Action |
| --- | --- |
| `r` `g` `b` | RGB channel |
| `c` `m` `y` `k` | CMYK channel |
| `o` | Original image |
| `a` | Single channel in the chosen ink |
| `e` | Target colour |
| `d` | Dither (chained) |
| `p` | Pattern dither (chained) |
| `h` | Halftone (chained, last step) |
| `u` | Undo |
| `s` | Save the current result at output size |
| `x` | Export all separations |
| `i` `?` `Esc` | Toggle help |

## Output and saving

Rendering goes into an off-screen buffer at `pixelDensity(1)`; the visible canvas is that buffer scaled to fit the window. `s` saves the buffer, so the PNG's longest side is always `output width` (500-6000, default 2000) regardless of window size or Retina density. Pixel results scale nearest-neighbour so dithers stay crisp; halftone is redrawn at output scale (black shapes, optional threshold snap, then tinted), so dots are clean-edged at any size.

Export-all (`x`) saves the composite's enabled rows if the chain starts with a composite, else C/M/Y/K in process inks. Each plate runs through the rest of the chain on its own, so halftoned plates can differ from the merged preview. Downloads are spaced by `EXPORT_DELAY_MS` because browsers drop bursts of programmatic downloads.

Filenames: `color-sep.<image>.<datestring>-NNNNNN.png` for saves, `color-sep.<image>.<datestring>.<channel>.png` for exports.

## Layout

```text
src/
  pixels.js       plain { width, height, data } pixel arrays, masks, luma
  separations.js  RGB/CMYK/single-channel/target-colour extraction
  dither.js       threshold, Bayer, Floyd-Steinberg, Atkinson, pattern templates
  halftone.js     rotated grid cells + shape sizing (no drawing)
  composite.js    multiply-overprint of tinted masks
  inks.js         process, Riso and neon ink lists
  oplog.js        op history: from-source vs chained, edit in place, replay
  ops.js          op name -> pure function table for replay
  renderer.js     draws a replay result into the off-screen buffer
  export-all.js   per-plate export
  controls.js     Tweakpane panel
  actions.js      key -> action mapping
  infobox.js      draggable help dialog
  sketch.js       p5 instance: state, keys, drop, display fit, save
  legacy/         original Nuxt-era code, reference only (not built)
```

Everything except `renderer`, `controls` and `sketch` is p5-free and unit tested directly.

## Notes from the original project

The original README and notes are kept unedited for later review: [docs/original-readme-notes.md](docs/original-readme-notes.md), [docs/original-notes.md](docs/original-notes.md).

## Deploy

`pnpm nx deploy color-separator` builds with `DEPLOY_ENV=GH_PAGES` (base `/color-separator/`) and pushes `dist/apps/color-separator` to the `gh-pages` branch of the original repo, replacing the old Nuxt build.
