// Pure dithering. Pixels in, black/white pixels out (see pixels.js for the shapes).
// Ported from legacy ditherImage (adapted from meemoo) and photoDither/ditherColor.

import { luma } from './pixels.js'

export const DITHER_TYPES = ['none', 'bayer', 'floydsteinberg', 'atkinson']

// Legacy 4x4 map, indexed [x % 4][y % 4] as legacy did.
const BAYER = [
  [15, 135, 45, 165],
  [195, 75, 225, 105],
  [60, 180, 30, 150],
  [240, 120, 210, 90]
]

// Error diffusion cuts at a fixed midpoint and ignores the threshold, as legacy did.
const MIDPOINT = 129

// [dx, dy, weight]
const KERNELS = {
  floydsteinberg: [[1, 0, 7 / 16], [-1, 1, 3 / 16], [0, 1, 5 / 16], [1, 1, 1 / 16]],
  atkinson: [[1, 0, 1 / 8], [2, 0, 1 / 8], [-1, 1, 1 / 8], [0, 1, 1 / 8], [1, 1, 1 / 8], [0, 2, 1 / 8]]
}

// Rounded, not floored: floor turns many greys into v - 1 through float error (legacy bug).
const greyLevels = ({ data }) => {
  const out = new Float32Array(data.length / 4)
  for (let i = 0; i < out.length; i++) {
    const o = i * 4
    out[i] = Math.round(luma(data[o], data[o + 1], data[o + 2]))
  }
  return out
}

// Error held in floats and kept inside the image: legacy accumulated into a clamped
// byte array and let right-edge error wrap onto the next row.
const diffuse = (levels, width, height, kernel) => {
  const out = new Uint8Array(levels.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = x + y * width
      const v = levels[i] < MIDPOINT ? 0 : 255
      const err = levels[i] - v
      out[i] = v
      for (const [dx, dy, wt] of kernel) {
        const nx = x + dx
        const ny = y + dy
        if (nx >= 0 && nx < width && ny < height) levels[nx + ny * width] += err * wt
      }
    }
  }
  return out
}

// type: 'none' (plain threshold), 'bayer', 'floydsteinberg', 'atkinson'.
// threshold applies to 'none' and 'bayer'. Grey output, source alpha kept.
export const ditherPixels = (px, type, threshold) => {
  const { width, height, data } = px
  const levels = greyLevels(px)
  let bw
  if (type === 'none') {
    bw = levels.map(v => v < threshold ? 0 : 255)
  } else if (type === 'bayer') {
    bw = levels.map((v, i) => {
      const map = Math.floor((v + BAYER[(i % width) % 4][Math.floor(i / width) % 4]) / 2)
      return map < threshold ? 0 : 255
    })
  } else if (KERNELS[type]) {
    bw = diffuse(levels, width, height, KERNELS[type])
  } else {
    throw new Error(`Unknown dither type: ${type}`)
  }
  const out = new Uint8ClampedArray(data.length)
  for (let i = 0; i < bw.length; i++) {
    const o = i * 4
    out[o] = out[o + 1] = out[o + 2] = bw[i]
    out[o + 3] = data[o + 3]
  }
  return { width, height, data: out }
}

// Legacy template PNG: square tiles of `tile` px stacked vertically, lightest first.
// data: one byte per pixel, mask convention (255 = ink, 0 = paper). White or transparent = paper.
export const decodeTemplate = (px) => {
  const { width, height, data } = px
  if (!width || height % width !== 0) {
    throw new Error(`Template height ${height} is not a multiple of width ${width}`)
  }
  const out = new Uint8ClampedArray(width * height)
  for (let i = 0; i < out.length; i++) {
    const o = i * 4
    const ink = data[o + 3] >= 128 && luma(data[o], data[o + 1], data[o + 2]) < 128
    out[i] = ink ? 255 : 0
  }
  return { tile: width, steps: height / width, data: out }
}

// Each cellSize square takes the luma of its top-left pixel, picks a template tile
// (255 -> first, 0 -> last) and is filled by the tile pixel at (cell x, cell y) mod tile.
// Legacy read pixel `x * y` and mapped brightness over 0..100, running off the template.
export const patternDither = (px, template, cellSize = 5) => {
  const { width, height, data } = px
  const { tile, steps } = template
  const out = new Uint8ClampedArray(width * height * 4)
  for (let y0 = 0, cy = 0; y0 < height; y0 += cellSize, cy++) {
    for (let x0 = 0, cx = 0; x0 < width; x0 += cellSize, cx++) {
      const o = (x0 + y0 * width) * 4
      const bright = luma(data[o], data[o + 1], data[o + 2])
      const level = Math.min(steps - 1, Math.max(0, Math.ceil(steps * (1 - bright / 255)) - 1))
      const ink = template.data[(cx % tile) + ((cy % tile) + level * tile) * tile] === 255
      const v = ink ? 0 : 255
      for (let y = y0; y < Math.min(y0 + cellSize, height); y++) {
        for (let x = x0; x < Math.min(x0 + cellSize, width); x++) {
          const p = (x + y * width) * 4
          out[p] = out[p + 1] = out[p + 2] = v
          out[p + 3] = 255
        }
      }
    }
  }
  return { width, height, data: out }
}
