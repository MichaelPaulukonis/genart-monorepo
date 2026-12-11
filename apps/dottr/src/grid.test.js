import { describe, it, expect } from 'vitest'
import { computeGrid, outputSize } from './grid.js'

const base = { imageWidth: 100, imageHeight: 60, cellsAcross: 10, outset: 0, margin: 0 }

const cellAt = (grid, col, row) => grid.cells.find(c => c.col === col && c.row === row)

describe('computeGrid', () => {
  describe('dimensions', () => {
    it('derives cellSize, cols and rows from image size and cellsAcross', () => {
      const g = computeGrid(base)
      expect(g.cellSize).toBe(10)
      expect(g.cols).toBe(10)
      expect(g.rows).toBe(6)
    })

    it('canvas matches source when outset and margin are 0', () => {
      const g = computeGrid(base)
      expect(g.canvasWidth).toBe(100)
      expect(g.canvasHeight).toBe(60)
    })

    it('returns one cell per col/row pair', () => {
      const g = computeGrid(base)
      expect(g.cells).toHaveLength(60)
    })

    it('drops partial rows at the bottom edge', () => {
      const g = computeGrid({ ...base, imageHeight: 65 })
      expect(g.rows).toBe(6)
    })
  })

  describe('margin and outset', () => {
    it('applies outset symmetrically on both axes (cols+1 / rows+1 gaps)', () => {
      const g = computeGrid({ ...base, outset: 4 })
      expect(g.canvasWidth).toBe(100 + 11 * 4)
      expect(g.canvasHeight).toBe(60 + 7 * 4)
    })

    it('applies margin on both sides of both axes', () => {
      const g = computeGrid({ ...base, margin: 5 })
      expect(g.canvasWidth).toBe(110)
      expect(g.canvasHeight).toBe(70)
    })

    it('combines margin and outset', () => {
      const g = computeGrid({ ...base, outset: 4, margin: 5 })
      expect(g.canvasWidth).toBe(154)
      expect(g.canvasHeight).toBe(98)
    })
  })

  describe('non-divisible widths', () => {
    it('drops the remainder when width is not a multiple of cellSize', () => {
      const g = computeGrid({ ...base, imageWidth: 103 })
      expect(g.cellSize).toBe(10)
      expect(g.cols).toBe(10)
      expect(g.canvasWidth).toBe(100)
    })

    it('derives cols from cellSize, so cols can exceed cellsAcross', () => {
      const g = computeGrid({ ...base, imageWidth: 105, cellsAcross: 20 })
      expect(g.cellSize).toBe(5)
      expect(g.cols).toBe(21)
      expect(g.canvasWidth).toBe(105)
    })

    it('sizes canvas from cols, not cellsAcross, with outset', () => {
      const g = computeGrid({ ...base, imageWidth: 105, cellsAcross: 20, outset: 2 })
      expect(g.canvasWidth).toBe(21 * 5 + 22 * 2)
    })
  })

  describe('cells', () => {
    it('maps source origin to col/row * cellSize', () => {
      const c = cellAt(computeGrid(base), 3, 2)
      expect(c.srcX).toBe(30)
      expect(c.srcY).toBe(20)
    })

    it('centres the first cell inside margin + outset', () => {
      const c = cellAt(computeGrid({ ...base, outset: 4, margin: 5 }), 0, 0)
      expect(c.cx).toBe(14)
      expect(c.cy).toBe(14)
    })

    it('steps centres by cellSize + outset on both axes', () => {
      const c = cellAt(computeGrid({ ...base, outset: 4, margin: 5 }), 2, 1)
      expect(c.cx).toBe(5 + 4 + 2 * 14 + 5)
      expect(c.cy).toBe(5 + 4 + 1 * 14 + 5)
    })

    it('leaves a symmetric gap after the last cell', () => {
      const g = computeGrid({ ...base, outset: 4, margin: 5 })
      const last = cellAt(g, g.cols - 1, g.rows - 1)
      expect(g.canvasWidth - (last.cx + g.cellSize / 2)).toBe(4 + 5)
      expect(g.canvasHeight - (last.cy + g.cellSize / 2)).toBe(4 + 5)
    })

    it('allows half-pixel centres for odd cell sizes', () => {
      const c = cellAt(computeGrid({ ...base, imageWidth: 99, cellsAcross: 11 }), 0, 0)
      expect(c.cx).toBe(4.5)
    })
  })

  describe('clamping', () => {
    it('clamps cellsAcross below 1 to 1', () => {
      for (const cellsAcross of [0, -5]) {
        const g = computeGrid({ ...base, cellsAcross })
        expect(g.cellSize).toBe(100)
        expect(g.cols).toBe(1)
        expect(g.rows).toBe(0)
      }
    })

    it('clamps cellsAcross above imageWidth so cellSize >= 1', () => {
      const g = computeGrid({ ...base, cellsAcross: 1000 })
      expect(g.cellSize).toBe(1)
      expect(g.cols).toBe(100)
      expect(g.rows).toBe(60)
    })
  })
})

describe('outputSize', () => {
  it('scales the canvas so its width equals outputWidth', () => {
    expect(outputSize({ canvasWidth: 606, canvasHeight: 900, outputWidth: 2000 }))
      .toEqual({ scale: 2000 / 606, width: 2000, height: Math.round(900 * 2000 / 606) })
  })

  it('preserves aspect ratio to within rounding', () => {
    const { width, height } = outputSize({ canvasWidth: 154, canvasHeight: 98, outputWidth: 3000 })
    expect(Math.abs(width / height - 154 / 98)).toBeLessThan(1 / height)
  })

  it('allows downscaling when outputWidth is smaller than the canvas', () => {
    expect(outputSize({ canvasWidth: 1000, canvasHeight: 500, outputWidth: 500 }))
      .toEqual({ scale: 0.5, width: 500, height: 250 })
  })

  it('is identity when outputWidth is missing (falls back to canvas size)', () => {
    expect(outputSize({ canvasWidth: 80, canvasHeight: 40 }))
      .toEqual({ scale: 1, width: 80, height: 40 })
  })

  it('never returns a dimension below 1px', () => {
    const { width, height } = outputSize({ canvasWidth: 1000, canvasHeight: 1, outputWidth: 10 })
    expect(width).toBe(10)
    expect(height).toBe(1)
  })
})
