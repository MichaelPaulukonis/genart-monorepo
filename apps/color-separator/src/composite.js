// Overprint composite: multiply inked layers over paper white.
// Layer: { mask, ink: [r,g,b], opacity } with a continuous 0..255 mask (255 = full ink).
// Per layer and channel: inked = lerp(255, ink, (mask/255) * opacity), out = out * inked / 255.
// Multiplication commutes, so layer order does not matter. Returns pixel data.
//
// Composite settings (the panel, CONFIG.composite, the chain entry):
// { family: 'cmyk' | 'rgb', rows: [{ channel, ink: [r,g,b], opacity: 0..1, enabled }] } - 4 fixed rows;
// the rgb family has 3 channels, so its row 4 is ignored.
import { cmykCoverage, rgbMask } from './separations.js'

export const FAMILY_CHANNELS = { cmyk: ['c', 'm', 'y', 'k'], rgb: ['r', 'g', 'b'] }

// The rows that take part: enabled, and within the family's channel count.
export const activeRows = ({ family, rows }) => rows
  .slice(0, FAMILY_CHANNELS[family].length)
  .filter((row) => row.enabled)

// Continuous coverage mask for one channel (cmykCoverage / rgbMask, never thresholded, so
// overprints keep their tonal range), optionally scaled by opacity (export-all uses that).
export const rowMask = (px, family, channel, opacity = 1) => {
  if (!FAMILY_CHANNELS[family] || !FAMILY_CHANNELS[family].includes(channel)) {
    throw new Error(`No channel ${channel} in family ${family}`)
  }
  const mask = family === 'cmyk' ? cmykCoverage(px, channel) : rgbMask(px, channel)
  if (opacity !== 1) {
    for (let i = 0; i < mask.data.length; i++) mask.data[i] = mask.data[i] * opacity
  }
  return mask
}

// Layers for composite(): full-strength masks, opacity applied by composite() itself.
export const compositeLayers = (px, settings) => activeRows(settings).map((row) => ({
  mask: rowMask(px, settings.family, row.channel),
  ink: row.ink,
  opacity: row.opacity
}))

// New settings for another family: row i gets the family's i-th channel (rgb row 4 keeps its
// channel - it is ignored); inks, opacity and enabled carry over. Input is not modified.
export const switchFamily = (settings, family) => {
  const channels = FAMILY_CHANNELS[family]
  if (!channels) throw new Error(`Unknown composite family: ${family}`)
  return {
    family,
    rows: settings.rows.map((row, i) => ({ ...row, ink: [...row.ink], channel: channels[i] || row.channel }))
  }
}

export const composite = (layers, w, h) => {
  const n = w * h
  const acc = new Float64Array(n * 3).fill(255)
  for (const { mask, ink, opacity } of layers) {
    if (mask.data.length !== n) {
      throw new Error(`composite: mask is ${mask.data.length} px, expected ${w}x${h}`)
    }
    for (let i = 0; i < n; i++) {
      const t = (mask.data[i] / 255) * opacity
      if (t === 0) continue
      const o = i * 3
      for (let c = 0; c < 3; c++) {
        const inked = 255 + (ink[c] - 255) * t
        acc[o + c] = acc[o + c] * inked / 255
      }
    }
  }
  const data = new Uint8ClampedArray(n * 4)
  for (let i = 0; i < n; i++) {
    data[i * 4] = acc[i * 3]
    data[i * 4 + 1] = acc[i * 3 + 1]
    data[i * 4 + 2] = acc[i * 3 + 2]
    data[i * 4 + 3] = 255
  }
  return { width: w, height: h, data }
}
