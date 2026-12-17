// Draws the dot mosaic into an off-screen buffer. See docs/superpowers/specs/2026-12-11-dottr-import-design.md.
// `target` is a p5.Graphics at pixelDensity(1); `source` is a p5.Image or p5.Graphics at density 1
// (phase 3 video frames get normalised into one at the boundary rather than changing this signature).

import { computeGrid, outputSize } from './grid.js'
import { sampleCell } from './sampler.js'
import { luma, transformColour } from './circle-colour.js'
import { valueNoise2D } from './noise.js'
import { createScribble } from './scribble.js'
import { mulberry32 } from './rng.js'

// p5's CENTER constant; a plain string so this module needs no p5 instance.
const CENTER = 'center'

// Scribble sizes (gap, weight, wobble) are in px at this output width and scale with it,
// so the hand-drawn look is identical at any save size (like outset/margin).
const REFERENCE_WIDTH = 2000
const CIRCLE_SIDES = 24
// Added to the seed for the hatch-angle noise so it is uncorrelated with the percentile-jitter
// field (latticeValue hashes the seed with Math.imul + fmix32, so the wrap is harmless).
const ANGLE_SEED_OFFSET = 0x5bd1e995

// Fractional edges are anti-aliased: two neighbours each half-cover the shared pixel, and the
// background still shows through ((1-a)(1-b) > 0) as a faint grid line. Rounding each edge (not the
// centre or size) makes neighbours share an exact pixel boundary; size may vary by 1px per cell.
function drawSnappedSquare (target, x, y, size) {
  const half = size / 2
  const left = Math.round(x - half)
  const right = Math.round(x + half)
  const top = Math.round(y - half)
  const bottom = Math.round(y + half)
  const w = Math.max(1, right - left)
  const h = Math.max(1, bottom - top)
  const cx = left + w / 2
  const cy = top + h / 2
  if (w === h) target.square(cx, cy, w)
  else target.rect(cx, cy, w, h)
}

// Optional wobbly outline plus hachure, both in the current stroke colour, no fill.
function drawScribbleSquare (scribble, x, y, s, gap, angle, outline) {
  const h = s / 2
  if (outline) scribble.scribbleRect(x, y, s, s)
  scribble.scribbleFilling([x - h, x + h, x + h, x - h], [y - h, y - h, y + h, y + h], gap, angle)
}

function drawScribbleCircle (scribble, x, y, s, gap, angle, outline) {
  const r = s / 2
  const xs = []
  const ys = []
  for (let i = 0; i < CIRCLE_SIDES; i++) {
    const theta = i * 2 * Math.PI / CIRCLE_SIDES
    xs.push(x + r * Math.cos(theta))
    ys.push(y + r * Math.sin(theta))
  }
  if (outline) scribble.scribbleEllipse(x, y, s, s)
  scribble.scribbleFilling(xs, ys, gap, angle)
}

// constants: { EXCLUDE } (p.EXCLUDE, a Symbol) - required only when settings.scribble is true.
export function renderDots (target, source, settings, constants = {}) {
  if (!target || !source) return null

  const { cellsAcross, inset, outset, margin, circle, square, mode, background, outputWidth } = settings
  // Defaults reproduce the single-colour render, so callers without these keys are unchanged.
  const { circleMode = 'match', circleColour = 'same', ink = '#ffffff', swap = false } = settings
  const { percentile = 50, jitter = 0, jitterScale = 0.15, seed = 0, ring = false, seams = false } = settings
  const { scribble = false, roughness = 1, hachureGap = 3.5, hachureAngle = 135, scribbleWeight = 2 } = settings
  const { angleJitter = 0, angleScale = 0.15, circleAngleOffset = 0 } = settings
  const { squareOutline = false, circleOutline = true } = settings
  const { toneRange = 1, toneInvert = false } = settings
  // Fail fast: without EXCLUDE the splines would silently draw wrong.
  if (scribble && constants.EXCLUDE === undefined) {
    throw new Error('renderDots: constants.EXCLUDE (p.EXCLUDE) is required when scribble is on')
  }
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

  // Scribble: one scribbler and one rng per render; cells draw in grid order, so same seed = same render.
  const k = width / REFERENCE_WIDTH
  const gap = hachureGap * k
  let scribbler = null
  // Tone hatch: map the shape's luma to ink density (1 / gap), not to gap, so the range reads
  // evenly. t 0 = tight (plain gap), t 1 = sparse (gap * toneRange). The !(> 1) guard keeps the
  // default byte-identical and stops 0 / NaN from producing a NaN gap.
  const toneGap = (rgb) => {
    if (!(toneRange > 1)) return gap
    const l = luma(rgb) / 255
    const t = toneInvert ? 1 - l : l
    return gap / (1 - t * (1 - 1 / toneRange))
  }

  target.push()
  if (scribble) {
    target.noFill()
    target.strokeWeight(scribbleWeight * k)
    scribbler = createScribble(target, { rng: mulberry32(seed), roughness, maxOffset: 2 * k, exclude: constants.EXCLUDE })
  } else {
    target.noStroke()
    target.rectMode(CENTER)
  }
  // One shape in one colour. seams is ignored under scribble: snapping means nothing for wobbly lines.
  // Angles go to scribbleFilling raw (may be < 0 or > 180): it takes angle % 180 and the
  // hachure maths is sign-safe, so no normalization is needed.
  const drawShape = (shape, rgb, x, y, angle) => {
    if (scribble) {
      target.stroke(...rgb)
      const shapeGap = toneGap(rgb)
      if (shape === 'square') drawScribbleSquare(scribbler, x, y, dotSize, shapeGap, angle, squareOutline)
      else drawScribbleCircle(scribbler, x, y, dotSize, shapeGap, angle, circleOutline)
    } else {
      target.fill(...rgb)
      if (shape === 'circle') target.circle(x, y, dotSize)
      else if (seams) target.square(x, y, dotSize)
      else drawSnappedSquare(target, x, y, dotSize)
    }
  }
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
    // Hatch angle drifts per cell by its own noise field; both shapes share it. The circle
    // offset follows the circle shape, not its colour, so swap leaves angles alone.
    const cellAngle = scribble && angleJitter > 0
      ? hachureAngle + angleJitter * valueNoise2D(cell.col * angleScale, cell.row * angleScale, seed + ANGLE_SEED_OFFSET)
      : hachureAngle
    // Square first so the circle sits on top.
    if (square) drawShape('square', swap ? getCircle() : getSquare(), x, y, cellAngle)
    if (circle) drawShape('circle', swap ? getSquare() : getCircle(), x, y, cellAngle + circleAngleOffset)
  }
  target.pop()

  return grid
}
