// Pure pixel buffers shared by every image op.
// Pixels: { width, height, data: Uint8ClampedArray } RGBA, length w*h*4, density 1.
// Mask:   { width, height, data: Uint8ClampedArray } one byte per pixel, 255 = full ink, 0 = paper.

const PAPER = [255, 255, 255]

export const create = (width, height, fill = [255, 255, 255, 255]) => {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) data.set(fill, i)
  return { width, height, data }
}

export const clone = (px) => ({ width: px.width, height: px.height, data: new Uint8ClampedArray(px.data) })

// Rec. 601, same weights as the legacy halftone.
export const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b

// Paper white where coverage is 0, ink where 255, linear in between.
export const maskToPixels = (mask, ink = [0, 0, 0]) => {
  const { width, height } = mask
  const out = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < mask.data.length; i++) {
    const t = mask.data[i] / 255
    const o = i * 4
    out[o] = PAPER[0] + (ink[0] - PAPER[0]) * t
    out[o + 1] = PAPER[1] + (ink[1] - PAPER[1]) * t
    out[o + 2] = PAPER[2] + (ink[2] - PAPER[2]) * t
    out[o + 3] = 255
  }
  return { width, height, data: out }
}

// Darkness as coverage: black -> 255 (ink), white -> 0 (paper).
export const pixelsToMask = (px) => {
  const { width, height, data } = px
  const out = new Uint8ClampedArray(width * height)
  for (let i = 0; i < out.length; i++) {
    const o = i * 4
    out[i] = 255 - luma(data[o], data[o + 1], data[o + 2])
  }
  return { width, height, data: out }
}

// Composite over white paper, fully opaque. Applied once to each loaded source, so every op
// (halftone, dither, pattern) treats transparency as paper. Saves have no transparency.
export const flattenOnWhite = (px) => {
  const { width, height, data } = px
  const out = new Uint8ClampedArray(data.length)
  for (let o = 0; o < data.length; o += 4) {
    const a = data[o + 3] / 255
    out[o] = data[o] * a + 255 * (1 - a)
    out[o + 1] = data[o + 1] * a + 255 * (1 - a)
    out[o + 2] = data[o + 2] * a + 255 * (1 - a)
    out[o + 3] = 255
  }
  return { width, height, data: out }
}

// p5 boundary. Images are assumed density 1 (p5.Image always is; set pixelDensity(1) on Graphics).
export const fromImage = (img) => {
  img.loadPixels()
  return { width: img.width, height: img.height, data: new Uint8ClampedArray(img.pixels) }
}

// Reuses `reuse` when its dimensions match, so repeated redraws don't allocate a new image each time.
export const toImage = (p, px, reuse) => {
  const img = reuse && reuse.width === px.width && reuse.height === px.height
    ? reuse
    : p.createImage(px.width, px.height)
  img.loadPixels()
  img.pixels.set(px.data)
  img.updatePixels()
  return img
}
