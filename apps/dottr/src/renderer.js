// Draws the dot mosaic into an off-screen buffer. See docs/superpowers/specs/2026-12-11-dottr-import-design.md.
// `target` is a p5.Graphics at pixelDensity(1); `source` is a p5.Image or p5.Graphics at density 1
// (phase 3 video frames get normalised into one at the boundary rather than changing this signature).

import { computeGrid } from './grid.js'
import { sampleCell } from './sampler.js'

// p5's CENTER constant; a plain string so this module needs no p5 instance.
const CENTER = 'center'

export function renderDots (target, source, settings) {
  if (!target || !source) return null

  const { cellsAcross, inset, outset, margin, circle, square, mode, background } = settings

  source.loadPixels()
  const { pixels, width: imageWidth, height: imageHeight } = source

  const grid = computeGrid({ imageWidth, imageHeight, cellsAcross, outset, margin })

  if (target.width !== grid.canvasWidth || target.height !== grid.canvasHeight) {
    target.resizeCanvas(grid.canvasWidth, grid.canvasHeight)
  }

  target.background(background)

  const dotSize = Math.max(1, grid.cellSize * (1 - inset / 100))

  target.push()
  target.noStroke()
  target.rectMode(CENTER)
  for (const cell of grid.cells) {
    const [r, g, b] = sampleCell(pixels, imageWidth, imageHeight, cell.srcX, cell.srcY, grid.cellSize, mode)
    target.fill(r, g, b)
    if (square) target.square(cell.cx, cell.cy, dotSize)
    if (circle) target.circle(cell.cx, cell.cy, dotSize)
  }
  target.pop()

  return grid
}
