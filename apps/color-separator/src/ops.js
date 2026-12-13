// The pixel op functions replay() folds over: { [op]: (pixels, settings) => pixels }.
// Settings shapes come from settingsFor() in actions.js. Halftone is drawn by the renderer.
import { clone, maskToPixels } from './pixels.js'
import { rgbChannel, cmykCoverage, threshold, singleColor, targetColor } from './separations.js'
import { ditherPixels, patternDither } from './dither.js'
import { INKS } from './inks.js'
import { composite, compositeLayers } from './composite.js'

const riso = (name) => INKS.riso.find((ink) => ink.name === name).rgb

// The c m y k keys draw in the legacy Riso inks (legacy `new Riso('CYAN')` etc.).
export const CMYK_INKS = { c: riso('CYAN'), m: riso('MAGENTA'), y: riso('YELLOW'), k: riso('BLACK') }

// templates: { [filename]: decoded template } from decodeTemplate().
export const createOps = (templates) => ({
  rgb: (px, { channel }) => rgbChannel(px, channel),
  // Legacy inked where coverage >= 255 - threshold (it thresholded the inverse); keep that look.
  cmyk: (px, { channel, threshold: t }) =>
    maskToPixels(threshold(cmykCoverage(px, channel), 255 - t), CMYK_INKS[channel]),
  original: (px) => clone(px),
  single: (px, { channel, ink, threshold: t }) => singleColor(px, channel, ink, t),
  target: (px, { target, threshold: t }) => targetColor(px, target, t),
  composite: (px, settings) => composite(compositeLayers(px, settings), px.width, px.height),
  dither: (px, { type, threshold: t }) => ditherPixels(px, type, t),
  patternDither: (px, { template }) => {
    const decoded = templates[template]
    if (!decoded) throw new Error(`Pattern template not loaded: ${template}`)
    return patternDither(px, decoded)
  }
})
