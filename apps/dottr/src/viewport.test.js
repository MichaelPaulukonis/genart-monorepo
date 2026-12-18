import { describe, it, expect } from 'vitest'
import {
  MAX_CSS_PX_PER_BUFFER_PX,
  KEY_ZOOM_STEP,
  CRISP_EPSILON,
  fitView,
  zoomLimits,
  clampView,
  sourceRect,
  zoomAt,
  zoomTo,
  panBy,
  wheelFactor,
  devicePxPerBufferPx,
  isCrisp
} from './viewport.js'

// 2000 x 1000 buffer on a 1000 x 500 canvas: actual = 2, max = 32
const DIMS = { canvasW: 1000, canvasH: 500, bufferW: 2000, bufferH: 1000 }
const LIMITS = zoomLimits(DIMS)

// Buffer point under canvas point (px, py) for a view
const bufferPointAt = (view, px, py, dims) => {
  const { sx, sy, sw, sh } = sourceRect(view, dims)
  return { bx: sx + px * sw / dims.canvasW, by: sy + py * sh / dims.canvasH }
}

const expectInsideBuffer = (view, dims) => {
  const { sx, sy, sw, sh } = sourceRect(view, dims)
  expect(sx).toBeGreaterThanOrEqual(0)
  expect(sy).toBeGreaterThanOrEqual(0)
  expect(sx + sw).toBeLessThanOrEqual(dims.bufferW)
  expect(sy + sh).toBeLessThanOrEqual(dims.bufferH)
}

describe('constants', () => {
  it('match the plan contract', () => {
    expect(MAX_CSS_PX_PER_BUFFER_PX).toBe(16)
    expect(KEY_ZOOM_STEP).toBe(1.5)
    expect(CRISP_EPSILON).toBe(1e-6)
  })
})

describe('fitView / sourceRect at fit', () => {
  it('centres on the buffer at zoom 1', () => {
    expect(fitView(DIMS)).toEqual({ zoom: 1, cx: 1000, cy: 500 })
  })

  it('shows the whole buffer at zoom 1', () => {
    expect(sourceRect(fitView(DIMS), DIMS)).toEqual({ sx: 0, sy: 0, sw: 2000, sh: 1000 })
  })
})

describe('zoomLimits', () => {
  it('2000 px buffer on a 1000 px canvas: actual 2, max 32', () => {
    expect(zoomLimits(DIMS)).toEqual({ min: 1, max: 32, actual: 2 })
  })

  it('500 px buffer on a 1000 px canvas: actual clamps to 1, max 8', () => {
    const dims = { canvasW: 1000, canvasH: 1000, bufferW: 500, bufferH: 500 }
    expect(zoomLimits(dims)).toEqual({ min: 1, max: 8, actual: 1 })
  })

  it('500 px buffer on a 9000 px canvas: max clamps to 1', () => {
    const dims = { canvasW: 9000, canvasH: 9000, bufferW: 500, bufferH: 500 }
    expect(zoomLimits(dims)).toEqual({ min: 1, max: 1, actual: 1 })
  })
})

describe('clampView', () => {
  it('clamps zoom up to min', () => {
    expect(clampView({ zoom: 0.5, cx: 1000, cy: 500 }, DIMS, LIMITS).zoom).toBe(1)
  })

  it('clamps zoom down to max', () => {
    expect(clampView({ zoom: 100, cx: 1000, cy: 500 }, DIMS, LIMITS).zoom).toBe(32)
  })

  it('pulls the centre in so the source rect stays inside the buffer', () => {
    const v = clampView({ zoom: 4, cx: -50, cy: 5000 }, DIMS, LIMITS)
    // sw = 500, sh = 250
    expect(v).toEqual({ zoom: 4, cx: 250, cy: 875 })
    expectInsideBuffer(v, DIMS)
  })

  it('recentres at zoom 1', () => {
    expect(clampView({ zoom: 1, cx: 10, cy: 990 }, DIMS, LIMITS)).toEqual(fitView(DIMS))
  })

  it('returns a new object', () => {
    const v = { zoom: 2, cx: 1000, cy: 500 }
    expect(clampView(v, DIMS, LIMITS)).not.toBe(v)
  })
})

describe('sourceRect', () => {
  it('gives the expected rect zoomed in off-centre', () => {
    expect(sourceRect({ zoom: 4, cx: 600, cy: 300 }, DIMS))
      .toEqual({ sx: 350, sy: 175, sw: 500, sh: 250 })
  })

  it('stays inside the buffer when the centre is off by floating-point noise', () => {
    const v = { zoom: 4, cx: 2000 - 250 + 1e-13, cy: 125 - 1e-13 }
    expectInsideBuffer(v, DIMS)
    const lo = { zoom: 4, cx: 250 - 1e-13, cy: 1000 - 125 + 1e-13 }
    expectInsideBuffer(lo, DIMS)
  })

  it('never exceeds the buffer size below zoom 1', () => {
    expect(sourceRect({ zoom: 0.5, cx: 1000, cy: 500 }, DIMS))
      .toEqual({ sx: 0, sy: 0, sw: 2000, sh: 1000 })
  })
})

describe('zoomAt', () => {
  // canvas aspect differs slightly from the buffer's (as fitSize flooring does)
  const dims = { canvasW: 1000, canvasH: 499, bufferW: 2000, bufferH: 1000 }
  const limits = zoomLimits(dims)

  it('keeps the buffer point under the pointer fixed in x and y', () => {
    const start = { zoom: 2, cx: 900, cy: 450 }
    const px = 300
    const py = 120
    const before = bufferPointAt(start, px, py, dims)
    const after = zoomAt(start, 1.5, px, py, dims, limits)
    expect(after.zoom).toBeCloseTo(3, 12)
    const p = bufferPointAt(after, px, py, dims)
    expect(Math.abs(p.bx - before.bx)).toBeLessThan(1e-9)
    expect(Math.abs(p.by - before.by)).toBeLessThan(1e-9)
  })

  it('keeps the centre when zooming at the canvas centre', () => {
    const start = { zoom: 2, cx: 900, cy: 450 }
    const after = zoomAt(start, 2, dims.canvasW / 2, dims.canvasH / 2, dims, limits)
    expect(after.cx).toBeCloseTo(900, 9)
    expect(after.cy).toBeCloseTo(450, 9)
    expect(after.zoom).toBe(4)
  })

  it('clamps the zoom to [min, max]', () => {
    const v = fitView(dims)
    expect(zoomAt(v, 1000, 10, 10, dims, limits).zoom).toBe(limits.max)
    expect(zoomAt(v, 0.001, 10, 10, dims, limits).zoom).toBe(1)
  })

  it('recentres when zooming out to 1', () => {
    const start = { zoom: 3, cx: 400, cy: 300 }
    expect(zoomAt(start, 0.1, 50, 50, dims, limits)).toEqual(fitView(dims))
  })

  it('keeps the result inside the buffer near an edge', () => {
    const after = zoomAt(fitView(dims), 4, 0, 0, dims, limits)
    expectInsideBuffer(after, dims)
    const { sx, sy } = sourceRect(after, dims)
    expect(sx).toBeCloseTo(0, 9)
    expect(sy).toBeCloseTo(0, 9)
  })
})

describe('zoomTo', () => {
  it('keeps the centre when unclamped', () => {
    expect(zoomTo({ zoom: 2, cx: 900, cy: 400 }, 3, DIMS, LIMITS))
      .toEqual({ zoom: 3, cx: 900, cy: 400 })
  })

  it('clamps zoom and centre', () => {
    expect(zoomTo({ zoom: 8, cx: 200, cy: 100 }, 1000, DIMS, LIMITS).zoom).toBe(32)
    // zooming out from a corner pulls the centre in
    expect(zoomTo({ zoom: 8, cx: 125, cy: 62.5 }, 2, DIMS, LIMITS))
      .toEqual({ zoom: 2, cx: 500, cy: 250 })
  })
})

describe('panBy', () => {
  const start = { zoom: 4, cx: 1000, cy: 500 } // sw = 500, sh = 250

  it('drag right moves cx left by d * sw / canvasW', () => {
    expect(panBy(start, 100, 0, DIMS, LIMITS).cx).toBe(1000 - 100 * 500 / 1000)
  })

  it('drag down moves cy up by d * sh / canvasH', () => {
    expect(panBy(start, 0, 100, DIMS, LIMITS).cy).toBe(500 - 100 * 250 / 500)
  })

  it('clamps at the edges', () => {
    const v = panBy(start, 1e6, -1e6, DIMS, LIMITS)
    expect(v).toEqual({ zoom: 4, cx: 250, cy: 875 })
  })

  it('is a no-op at zoom 1', () => {
    expect(panBy(fitView(DIMS), 300, -200, DIMS, LIMITS)).toEqual(fitView(DIMS))
  })

  it('does not mutate the start view', () => {
    const s = { ...start }
    panBy(s, 50, 50, DIMS, LIMITS)
    expect(s).toEqual(start)
  })
})

describe('wheelFactor', () => {
  it('is 1 for deltaY 0', () => {
    expect(wheelFactor(0, 0, false)).toBe(1)
    expect(wheelFactor(0, 1, true)).toBe(1)
  })

  it('zooms out (< 1) for positive deltaY, in (> 1) for negative', () => {
    expect(wheelFactor(50, 0, false)).toBeLessThan(1)
    expect(wheelFactor(-50, 0, false)).toBeGreaterThan(1)
  })

  it('clamps huge deltas to [0.5, 2]', () => {
    expect(wheelFactor(1e6, 0, false)).toBe(0.5)
    expect(wheelFactor(-1e6, 0, false)).toBe(2)
  })

  it('scales line mode by 16 and page mode by 100', () => {
    expect(wheelFactor(1, 1, false)).toBeCloseTo(wheelFactor(16, 0, false), 12)
    expect(wheelFactor(1, 2, false)).toBeCloseTo(wheelFactor(100, 0, false), 12)
  })

  it('ctrlKey (pinch) gives a larger change for the same small delta', () => {
    expect(wheelFactor(-5, 0, true)).toBeGreaterThan(wheelFactor(-5, 0, false))
    expect(wheelFactor(5, 0, true)).toBeLessThan(wheelFactor(5, 0, false))
  })
})

describe('devicePxPerBufferPx / isCrisp', () => {
  it('2000 px buffer, 1000 px canvas, density 2, zoom 1 -> 1 and crisp', () => {
    const v = fitView(DIMS)
    expect(devicePxPerBufferPx(v, DIMS, 2)).toBe(1)
    expect(isCrisp(v, DIMS, 2)).toBe(true)
  })

  it('3000 px buffer at zoom 1 -> 0.667 and smoothed', () => {
    const dims = { canvasW: 1000, canvasH: 500, bufferW: 3000, bufferH: 1500 }
    const v = fitView(dims)
    expect(devicePxPerBufferPx(v, dims, 2)).toBeCloseTo(2 / 3, 9)
    expect(isCrisp(v, dims, 2)).toBe(false)
  })

  it('treats a ratio of 1 - 1e-9 (rounding noise) as crisp', () => {
    const v = { zoom: 1 - 1e-9, cx: 1000, cy: 500 }
    expect(devicePxPerBufferPx(v, DIMS, 2)).toBeLessThan(1)
    expect(isCrisp(v, DIMS, 2)).toBe(true)
  })
})
