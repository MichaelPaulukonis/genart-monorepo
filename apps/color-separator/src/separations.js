// Pure colour separations. Pixels in, pixels or masks out (see pixels.js for the shapes).
// Mask convention: 255 = full ink, 0 = paper.

const RGB_INDEX = { r: 0, g: 1, b: 2 }
const CMYK_INDEX = { c: 0, m: 1, y: 2, k: 3 }
const PAPER = [255, 255, 255]

// Legacy complementary-split display: each key shows one source channel on its
// complementary plate (r -> green on magenta, g -> blue on yellow, b -> red on cyan).
const SPLITS = {
  r: { from: 1, base: [255, 0, 255] },
  g: { from: 2, base: [255, 255, 0] },
  b: { from: 0, base: [0, 255, 255] }
}

const mapPixels = (px, fn) => {
  const { width, height, data } = px
  const out = new Uint8ClampedArray(data.length)
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = fn(data[i], data[i + 1], data[i + 2])
    out[i] = r
    out[i + 1] = g
    out[i + 2] = b
    out[i + 3] = data[i + 3]
  }
  return { width, height, data: out }
}

// Coverage scaled by alpha, so transparent pixels are paper (legacy Riso.image did the same).
const mapMask = (px, fn) => {
  const { width, height, data } = px
  const out = new Uint8ClampedArray(width * height)
  for (let i = 0; i < out.length; i++) {
    const o = i * 4
    out[i] = fn(data[o], data[o + 1], data[o + 2]) * (data[o + 3] / 255)
  }
  return { width, height, data: out }
}

// Standard RGB -> CMYK, each 0..255. Black is [0,0,0,255]: the k === 1 guard avoids 0/0.
export const rgb2cmyk = (r, g, b) => {
  r /= 255
  g /= 255
  b /= 255
  const k = 1 - Math.max(r, g, b)
  if (k === 1) return [0, 0, 0, 255]
  const c = (1 - r - k) / (1 - k)
  const m = (1 - g - k) / (1 - k)
  const y = (1 - b - k) / (1 - k)
  return [c * 255, m * 255, y * 255, k * 255]
}

export const rgbChannel = (px, channel) => {
  const { from, base } = SPLITS[channel]
  return mapPixels(px, (...rgb) => base.map((v) => (v === 0 ? rgb[from] : v)))
}

export const cmykCoverage = (px, channel) => {
  const idx = CMYK_INDEX[channel]
  return mapMask(px, (r, g, b) => rgb2cmyk(r, g, b)[idx])
}

export const rgbMask = (px, channel) => {
  const idx = RGB_INDEX[channel]
  return mapMask(px, (...rgb) => 255 - rgb[idx])
}

export const threshold = (mask, t) => ({
  width: mask.width,
  height: mask.height,
  data: mask.data.map((v) => (v >= t ? 255 : 0))
})

// Ink where the named channel is darker than `t`, paper elsewhere.
export const singleColor = (px, channel, ink, t = 80) => {
  const idx = RGB_INDEX[channel]
  return mapPixels(px, (...rgb) => (rgb[idx] < t ? ink : PAPER))
}

// from https://stackoverflow.com/a/52453462/41153 (moved from the legacy sketch)
export const rgb2lab = (rgb) => {
  const lin = (v) => {
    v /= 255
    return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92
  }
  const f = (v) => (v > 0.008856 ? Math.pow(v, 1 / 3) : 7.787 * v + 16 / 116)
  const r = lin(rgb[0])
  const g = lin(rgb[1])
  const b = lin(rgb[2])
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047)
  const y = f((r * 0.2126 + g * 0.7152 + b * 0.0722) / 1.00000)
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

// CIE94-style distance between two Lab colours, as legacy.
const deltaELab = (labA, labB) => {
  const deltaL = labA[0] - labB[0]
  const deltaA = labA[1] - labB[1]
  const deltaB = labA[2] - labB[2]
  const c1 = Math.sqrt(labA[1] * labA[1] + labA[2] * labA[2])
  const c2 = Math.sqrt(labB[1] * labB[1] + labB[2] * labB[2])
  const deltaC = c1 - c2
  let deltaH = deltaA * deltaA + deltaB * deltaB - deltaC * deltaC
  deltaH = deltaH < 0 ? 0 : Math.sqrt(deltaH)
  const sc = 1.0 + 0.045 * c1
  const sh = 1.0 + 0.015 * c1
  const deltaCkcsc = deltaC / sc
  const deltaHkhsh = deltaH / sh
  const i = deltaL * deltaL + deltaCkcsc * deltaCkcsc + deltaHkhsh * deltaHkhsh
  return i < 0 ? 0 : Math.sqrt(i)
}

export const deltaE = (rgbA, rgbB) => deltaELab(rgb2lab(rgbA), rgb2lab(rgbB))

// Keep pixels within `t` of the target (deltaE 0..100 mapped to 0..255), white out the rest.
export const targetColor = (px, targetRgb, t) => {
  const target = rgb2lab(targetRgb) // once, not per pixel
  return mapPixels(px, (...rgb) => (deltaELab(target, rgb2lab(rgb)) * 255 / 100 >= t ? PAPER : rgb))
}
