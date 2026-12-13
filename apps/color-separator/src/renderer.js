// Draws a replay result into the off-screen buffer at output scale.
// See docs/superpowers/specs/2026-12-11-color-separator-import-design.md (renderer.js row) and plan 07 step 8.
// `buffer` is a p5.Graphics kept at pixelDensity(1), so its pixels map 1:1 to the pure pixel arrays.
// `result` is replay()'s `{ pixels, halftone }`: halftone settings, if any, are drawn last at output scale.

import { fromImage, toImage, pixelsToMask, maskToPixels } from './pixels.js'
import { ditherPixels } from './dither.js'
import { halftoneCells, shapeParts } from './halftone.js'

// p5's CENTER constant; a plain string so this module needs no p5 constants.
const CENTER = 'center'
const BLACK = [0, 0, 0]
// CONFIG.threshold's legacy default; the sketch passes the live value.
const DEFAULT_THRESHOLD = 80

const fitBuffer = (buffer, w, h, scale) => {
  const width = Math.max(1, Math.round(w * scale))
  const height = Math.max(1, Math.round(h * scale))
  if (buffer.width !== width || buffer.height !== height) buffer.resizeCanvas(width, height)
  // Graphics.pixelDensity(n) itself resizes (and clears) the canvas, so only call it when it differs.
  if (buffer.pixelDensity() !== 1) buffer.pixelDensity(1)
}

const drawHalftone = (buffer, pixels, settings, scale) => {
  const { shape, gridSize, angle } = settings
  const rotation = angle * Math.PI / 180
  buffer.smooth()
  buffer.background(255)
  buffer.push()
  buffer.noStroke()
  buffer.fill(0)
  buffer.rectMode(CENTER)
  buffer.ellipseMode(CENTER)
  for (const { x, y, darkness } of halftoneCells(pixels, { gridSize, angle })) {
    buffer.push()
    buffer.translate(x * scale, y * scale)
    buffer.rotate(rotation)
    for (const part of shapeParts(shape, darkness, gridSize * scale)) {
      buffer[part.kind](0, 0, part.w, part.h)
    }
    buffer.pop()
  }
  buffer.pop()
}

// Snap (optional) then tint, on the drawn black-on-white halftone.
// Black first matters: snapping shapes already drawn in a light ink (yellow, neon) would erase them.
const snapAndTint = (buffer, { snap, threshold, ink }) => {
  let px = fromImage(buffer)
  if (snap) px = ditherPixels(px, 'none', threshold)
  const tinted = maskToPixels(pixelsToMask(px), ink)
  buffer.pixels.set(tinted.data)
  buffer.updatePixels()
}

export const createRenderer = (p) => {
  let scratch = null

  // scale: output pixels per source pixel. ink: halftone ink [r,g,b] (pixel path ignores it:
  // pixel ops already produced their colour). threshold: halftone snap level when halftone.threshold is on.
  const draw = (buffer, result, { scale = 1, ink = BLACK, threshold = DEFAULT_THRESHOLD } = {}) => {
    const { pixels, halftone } = result
    fitBuffer(buffer, pixels.width, pixels.height, scale)

    if (halftone) {
      drawHalftone(buffer, pixels, halftone, scale)
      snapAndTint(buffer, { snap: Boolean(halftone.threshold), threshold, ink })
    } else {
      // Set after the resize: resizing can reset canvas state. Nearest-neighbour keeps dithers crisp.
      buffer.noSmooth()
      // Clear first: a same-size buffer is not reset, so a transparent source would show the last render.
      buffer.background(255)
      scratch = toImage(p, pixels, scratch)
      buffer.image(scratch, 0, 0, buffer.width, buffer.height)
    }
    return buffer
  }

  return { draw }
}
