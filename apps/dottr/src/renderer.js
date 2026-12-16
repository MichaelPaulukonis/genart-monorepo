// Draws the dot mosaic into an off-screen buffer. See docs/superpowers/specs/2026-12-11-dottr-import-design.md.
// `target` is a p5.Graphics at pixelDensity(1); `source` is a p5.Image or p5.Graphics at density 1
// (phase 3 video frames get normalised into one at the boundary rather than changing this signature).

import { computeGrid, outputSize } from './grid.js'
import { sampleCell } from './sampler.js'
import { transformColour } from './circle-colour.js'
import { valueNoise2D } from './noise.js'

// p5's CENTER constant; a plain string so this module needs no p5 instance.
const CENTER = 'center'

export function renderDots (target, source, settings) {
  if (!target || !source) return null

  const { cellsAcross, inset, outset, margin, circle, square, mode, background, outputWidth } = settings
  // Defaults reproduce the single-colour render, so callers without these keys are unchanged.
  const { circleMode = 'match', circleColour = 'same', ink = '#ffffff', swap = false } = settings
  const { percentile = 50, jitter = 0, jitterScale = 0.15, seed = 0, ring = false } = settings
  // Resolve 'match' first: under ring the sameMode shortcut is off, and sampleCell
  // would treat 'match' as unknown and return the centre pixel.
  const circleSampleMode = circleMode === 'match' ? mode : circleMode
  // Ring: square reads the corners, circle the disc, so they never share a sample.
  const sameMode = !ring && circleSampleMode === mode
  const squareRegion = ring ? 'corners' : 'disc'

  source.loadPixels()
  const { pixels, width: imageWidth, height: imageHeight } = source

  const grid = computeGrid({ imageWidth, imageHeight, cellsAcross, outset, margin })

  // Sampling stays in source space; drawing is scaled up (or down) to the output size.
  const { scale, width, height } = outputSize({ ...grid, outputWidth })
  if (target.width !== width || target.height !== height) {
    target.resizeCanvas(width, height)
  }

  target.background(background)

  const dotSize = Math.max(1, grid.cellSize * scale * (1 - inset / 100))

  target.push()
  target.noStroke()
  target.rectMode(CENTER)
  for (const cell of grid.cells) {
    // Lazy so a shape that is off (after swap) costs no sampling.
    let squareRGB = null
    // Percentile rank drifts per cell by smooth noise; only computed when a drawn shape needs it.
    const cellPct = () => {
      const offset = jitter > 0 ? jitter * valueNoise2D(cell.col * jitterScale, cell.row * jitterScale, seed) : 0
      return Math.min(100, Math.max(0, percentile + offset))
    }
    const sample = (m, region) => sampleCell(
      pixels, imageWidth, imageHeight, cell.srcX, cell.srcY, grid.cellSize, m,
      m === 'percentile' ? cellPct() : undefined, region
    )
    const getSquare = () => (squareRGB ??= sample(mode, squareRegion))
    const getCircle = () => transformColour(sameMode ? getSquare() : sample(circleSampleMode, 'disc'), circleColour, ink)
    const x = cell.cx * scale
    const y = cell.cy * scale
    // Square first so the circle sits on top.
    if (square) {
      target.fill(...(swap ? getCircle() : getSquare()))
      target.square(x, y, dotSize)
    }
    if (circle) {
      target.fill(...(swap ? getSquare() : getCircle()))
      target.circle(x, y, dotSize)
    }
  }
  target.pop()

  return grid
}
