import { describe, it, expect } from 'vitest'
import { create } from './pixels.js'
import { halftoneCells, shapeParts, SHAPES } from './halftone.js'

const solid = (w, h, v) => create(w, h, [v, v, v, 255])
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps
const key = (c) => `${c.x.toFixed(6)},${c.y.toFixed(6)}`

describe('SHAPES', () => {
  it('lists the legacy halftone shapes', () => {
    expect(SHAPES).toEqual(['line', 'square', 'circle', 'ellipse', 'cross'])
  })
})

describe('halftoneCells', () => {
  it('angle 0 gives a plain axis-aligned grid at gridSize spacing, anchored on the image centre', () => {
    const cells = halftoneCells(solid(20, 10, 0), { gridSize: 5, angle: 0 })
    const xs = [...new Set(cells.map(c => c.x))].sort((a, b) => a - b)
    const ys = [...new Set(cells.map(c => c.y))].sort((a, b) => a - b)
    expect(xs).toEqual([0, 5, 10, 15])
    expect(ys).toEqual([0, 5])
    expect(cells).toHaveLength(8)
    // centre (10, 5) is a cell
    expect(cells.some(c => near(c.x, 10) && near(c.y, 5))).toBe(true)
  })

  it('treats angle as degrees: 45 differs from 45 radians', () => {
    const px = solid(40, 40, 0)
    const deg = halftoneCells(px, { gridSize: 5, angle: 45 })
    const rad = halftoneCells(px, { gridSize: 5, angle: 45 * 180 / Math.PI })
    const a = new Set(deg.map(key))
    const b = new Set(rad.map(key))
    expect([...a].every(k => b.has(k))).toBe(false)
  })

  it('45 degrees puts neighbouring cells on the diagonal, gridSize apart', () => {
    const cells = halftoneCells(solid(40, 40, 0), { gridSize: 5, angle: 45 })
    const step = 5 / Math.SQRT2
    // centre (20, 20) and its rotated-u neighbour (20 + step, 20 + step)
    expect(cells.some(c => near(c.x, 20) && near(c.y, 20))).toBe(true)
    expect(cells.some(c => near(c.x, 20 + step) && near(c.y, 20 + step))).toBe(true)
    // no cell on the plain axis-aligned neighbour
    expect(cells.some(c => near(c.x, 25) && near(c.y, 20))).toBe(false)
  })

  it('a 100x40 image at 45 deg has cells within gridSize of all four corners', () => {
    const g = 5
    const cells = halftoneCells(solid(100, 40, 0), { gridSize: g, angle: 45 })
    const corners = [[0, 0], [100, 0], [0, 40], [100, 40]]
    corners.forEach(([cx, cy]) => {
      const d = Math.min(...cells.map(c => Math.hypot(c.x - cx, c.y - cy)))
      expect(d).toBeLessThan(g)
    })
  })

  it('every cell centre lies inside the image', () => {
    const cells = halftoneCells(solid(37, 23, 0), { gridSize: 4, angle: 30 })
    expect(cells.length).toBeGreaterThan(0)
    cells.forEach(c => {
      expect(c.x).toBeGreaterThanOrEqual(0)
      expect(c.x).toBeLessThan(37)
      expect(c.y).toBeGreaterThanOrEqual(0)
      expect(c.y).toBeLessThan(23)
    })
  })

  it('darkness is (255 - luma) / 255 of the sampled pixel', () => {
    const px = create(10, 10, [200, 100, 50, 255])
    const cells = halftoneCells(px, { gridSize: 5, angle: 0 })
    const expected = (255 - (0.299 * 200 + 0.587 * 100 + 0.114 * 50)) / 255
    expect(cells.length).toBeGreaterThan(0)
    cells.forEach(c => expect(c.darkness).toBeCloseTo(expected, 10))
    expect(halftoneCells(solid(10, 10, 0), { gridSize: 5, angle: 0 })[0].darkness).toBe(1)
  })

  it('samples the pixel under each cell centre', () => {
    // left half black, right half white: only left-half cells survive
    const px = solid(20, 10, 255)
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) px.data.set([0, 0, 0, 255], (x + y * 20) * 4)
    const cells = halftoneCells(px, { gridSize: 5, angle: 0 })
    expect(cells.map(c => c.x).sort((a, b) => a - b)).toEqual([0, 0, 5, 5])
    cells.forEach(c => expect(c.darkness).toBe(1))
  })

  it('skips luma-255 (paper) cells', () => {
    expect(halftoneCells(solid(30, 30, 255), { gridSize: 5, angle: 20 })).toEqual([])
  })
})

describe('shapeParts', () => {
  const g = 10
  const d = 0.5
  it('line: one full-width rect, height scaled by darkness', () => {
    expect(shapeParts('line', d, g)).toEqual([{ kind: 'rect', w: 10, h: 5 }])
  })
  it('square: rect scaled by darkness both ways', () => {
    expect(shapeParts('square', d, g)).toEqual([{ kind: 'rect', w: 5, h: 5 }])
  })
  it('circle: ellipse scaled by darkness', () => {
    expect(shapeParts('circle', d, g)).toEqual([{ kind: 'ellipse', w: 5, h: 5 }])
  })
  it('ellipse: 0.7 aspect', () => {
    expect(shapeParts('ellipse', d, g)).toEqual([{ kind: 'ellipse', w: 3.5, h: 5 }])
  })
  it('cross: two crossing rects', () => {
    expect(shapeParts('cross', d, g)).toEqual([
      { kind: 'rect', w: 10, h: 5 },
      { kind: 'rect', w: 5, h: 10 }
    ])
  })
  it('throws on an unknown shape', () => {
    expect(() => shapeParts('star', d, g)).toThrow(/star/)
  })
})
