// Defaults (legacy values) - plan 07 Contracts "CONFIG defaults".
// Treat as read-only: the sketch works on a deep copy (state.settings).
import { INKS } from './inks.js'

export const CONFIG = {
  threshold: 80,
  ditherType: 'none',
  patternTemplate: '4x36.png',
  halftone: { shape: 'circle', gridSize: 5, angle: 45, threshold: true },
  ink: [255, 72, 176],
  singleChannel: 'b',
  targetColor: [3, 23, 6],
  // Applied to the longest side of the source.
  outputWidth: 2000,
  sample: 'small.cmyk.png',
  // Composite panel (plan 07 step 11): 4 fixed rows; process inks so the default reproduces the image.
  composite: {
    family: 'cmyk',
    rows: ['c', 'm', 'y', 'k'].map((channel, i) => ({ channel, ink: [...INKS.process[i].rgb], opacity: 1, enabled: true }))
  },
  // Pause between export-all downloads; browsers drop a burst of programmatic downloads.
  EXPORT_DELAY_MS: 100
}

export const OUTPUT_WIDTH = { min: 500, max: 6000, step: 100 }

// Legacy pattern-dither templates in public/dithers/, all decoded at startup.
export const PATTERN_TEMPLATES = [
  '4x28.png',
  '4x36.png',
  '4x68.png',
  '5x30 CIRCLES.png',
  '5x30 CIRCUITS.png',
  '5x45 DiagLines.png',
  '6x42 LINES.png'
]

// The sample-image dropdown: every file in public/images/ (config.test.js checks the list).
export const SAMPLES = [
  'small.cmyk.png',
  'CMYK-Chart.png',
  'CMYK_color_swatches.svg.png',
  'Rain_blo.jpg',
  'Rain_blo_1_cent_d.jpg',
  'rain-blo06.jpg',
  'black.square.jpeg',
  "fire 'n ice08.jpg",
  'groovy banana01.jpg',
  'joe.cool.jpeg',
  'nancy.bubblegum.jpg',
  'nancy.bw.00.jpg',
  'royal grape02.jpg',
  'sluggo.mine.png',
  'sour_sweets05.jpg'
]

// Display canvas inset from the window edges, in CSS px.
export const DISPLAY_MARGIN = 40

// Relative URLs (no leading slash) so they resolve under the GH Pages subpath;
// encodeURI because some names contain spaces and apostrophes.
export const sampleUrl = (name) => encodeURI(`images/${name}`)
export const templateUrl = (name) => encodeURI(`dithers/${name}`)
