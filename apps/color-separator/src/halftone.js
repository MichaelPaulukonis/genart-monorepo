// Pure halftone geometry. Drawing the shapes is the renderer's job (p5).
// Replaces the legacy 2x rotated-canvas trick: the grid is laid out in rotated space,
// each cell centre is mapped back to source coordinates and the luma sampled there.
import { luma } from './pixels.js'

export const SHAPES = ['line', 'square', 'circle', 'ellipse', 'cross']

// Cells of a halftone screen rotated `angle` DEGREES about the image centre.
// Legacy never set angleMode, so its default 45 was really 45 radians; we standardise on degrees.
// Returns [{ x, y, darkness }]: x, y = cell centre in source pixels, darkness 0..1.
// Cells whose centre falls outside the image, or that sample pure white, are skipped.
export const halftoneCells = (px, { gridSize, angle }) => {
  const { width: w, height: h, data } = px
  const g = gridSize
  const a = angle * Math.PI / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const cx = w / 2
  const cy = h / 2

  // Half-extents of the rotated bounding box plus one cell of padding, so corners are never clipped.
  const halfU = (Math.abs(w * cos) + Math.abs(h * sin)) / 2 + g
  const halfV = (Math.abs(w * sin) + Math.abs(h * cos)) / 2 + g
  const ni = Math.ceil(halfU / g)
  const nj = Math.ceil(halfV / g)

  const cells = []
  for (let i = -ni; i <= ni; i++) {
    for (let j = -nj; j <= nj; j++) {
      // u = (cos, sin), v = (-sin, cos): same sense as p5 rotate(+angle)
      const x = cx + i * g * cos - j * g * sin
      const y = cy + i * g * sin + j * g * cos
      if (x < 0 || x >= w || y < 0 || y >= h) continue
      const o = (Math.floor(x) + Math.floor(y) * w) * 4
      const l = luma(data[o], data[o + 1], data[o + 2])
      if (l >= 255) continue
      cells.push({ x, y, darkness: (255 - l) / 255 })
    }
  }
  return cells
}

// Legacy halftonePatterns size maths. Each part is drawn centred on the cell
// (rectMode/ellipseMode CENTER) and rotated with the screen.
export const shapeParts = (shape, darkness, gridSize) => {
  const g = gridSize
  const d = darkness
  switch (shape) {
    case 'line': return [{ kind: 'rect', w: g, h: g * d }]
    case 'square': return [{ kind: 'rect', w: g * d, h: g * d }]
    case 'circle': return [{ kind: 'ellipse', w: g * d, h: g * d }]
    case 'ellipse': return [{ kind: 'ellipse', w: g * d * 0.7, h: g * d }]
    case 'cross': return [{ kind: 'rect', w: g, h: g * d }, { kind: 'rect', w: g * d, h: g }]
    default: throw new Error(`unknown halftone shape: ${shape}`)
  }
}
