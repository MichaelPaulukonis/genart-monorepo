// Pure circle-colour transforms for dottr: derive the circle's fill from the sampled
// cell colour. No p5, no DOM. Returns numbers in 0-255; floats are fine (p5 fill()
// accepts them, and 'average' sampling already yields floats).

export const CIRCLE_COLOURS = ['same', 'invert', 'complement', 'lighten', 'darken', 'contrast', 'fixed']

const LIGHTEN_AMOUNT = 0.4
const CONTRAST_THRESHOLD = 128
const WHITE = [255, 255, 255]
const BLACK = [0, 0, 0]

// Integer weights / 1000: the float form (0.299 * r + ...) gives 127.999... for
// [128,128,128], which would put exact mid-grey on the wrong side of the threshold.
export const luma = ([r, g, b]) => (299 * r + 587 * g + 114 * b) / 1000

const mix = (rgb, target, t) => rgb.map((c, i) => c + (target[i] - c) * t)

// Rotating HSL hue by 180 while keeping s and l is equivalent to (max + min) - c per
// channel, so no HSL round-trip is needed. Greys (max === min) come back unchanged.
const complement = (rgb) => {
  const sum = Math.max(...rgb) + Math.min(...rgb)
  return rgb.map(c => sum - c)
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

const parseInk = (ink) => {
  const m = typeof ink === 'string' && ink.match(HEX)
  if (!m) return [...WHITE]
  const hex = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1]
  return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16))
}

export function transformColour (rgb, kind, ink) {
  switch (kind) {
    case 'invert': return rgb.map(c => 255 - c)
    case 'complement': return complement(rgb)
    case 'lighten': return mix(rgb, WHITE, LIGHTEN_AMOUNT)
    case 'darken': return mix(rgb, BLACK, LIGHTEN_AMOUNT)
    case 'contrast': return luma(rgb) >= CONTRAST_THRESHOLD ? [...BLACK] : [...WHITE]
    case 'fixed': return parseInk(ink)
    default: return [...rgb]
  }
}
