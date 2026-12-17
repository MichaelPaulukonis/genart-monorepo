import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderDots } from './renderer.js'
import { sampleCell } from './sampler.js'

// Pass-through spy so tests can count samples per cell.
vi.mock('./sampler.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, sampleCell: vi.fn(actual.sampleCell) }
})

// Fake p5.Graphics: records every drawing call as [name, ...args].
const makeTarget = (width = 1, height = 1) => {
  const calls = []
  const target = { width, height, calls }
  const record = (name) => (...args) => { calls.push([name, ...args]) }
  for (const name of ['background', 'push', 'pop', 'noStroke', 'rectMode', 'fill', 'square', 'rect', 'circle']) {
    target[name] = record(name)
  }
  target.resizeCanvas = (w, h) => {
    calls.push(['resizeCanvas', w, h])
    target.width = w
    target.height = h
  }
  return target
}

// Fake p5.Image: solid colour, counts loadPixels calls.
const makeSource = (width, height, rgb = [10, 20, 30]) => {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = rgb[0]
    pixels[i + 1] = rgb[1]
    pixels[i + 2] = rgb[2]
    pixels[i + 3] = 255
  }
  const source = { width, height, pixels, loads: 0 }
  source.loadPixels = () => { source.loads++ }
  return source
}

const SETTINGS = {
  cellsAcross: 2,
  inset: 0,
  outset: 0,
  margin: 0,
  circle: true,
  square: false,
  mode: 'centre',
  background: '#000'
}

const named = (target, name) => target.calls.filter(([n]) => n === name)

describe('renderDots', () => {
  it('returns early with no source', () => {
    const target = makeTarget()
    expect(renderDots(target, null, SETTINGS)).toBeNull()
    expect(target.calls).toEqual([])
  })

  it('loads source pixels once and resizes the buffer to the grid', () => {
    const target = makeTarget()
    const source = makeSource(8, 4)
    const grid = renderDots(target, source, SETTINGS)
    expect(source.loads).toBe(1)
    expect(named(target, 'resizeCanvas')).toEqual([['resizeCanvas', 8, 4]])
    expect(target.width).toBe(grid.canvasWidth)
    expect(target.height).toBe(grid.canvasHeight)
  })

  it('skips resize when the buffer is already the right size', () => {
    const target = makeTarget(8, 4)
    renderDots(target, makeSource(8, 4), SETTINGS)
    expect(named(target, 'resizeCanvas')).toEqual([])
  })

  it('fills background, then draws unstroked centred circles inside push/pop', () => {
    const target = makeTarget(8, 4)
    renderDots(target, makeSource(8, 4), SETTINGS)
    const names = target.calls.map(([n]) => n)
    expect(names.slice(0, 5)).toEqual(['background', 'push', 'noStroke', 'rectMode', 'fill'])
    expect(names.at(-1)).toBe('pop')
    expect(target.calls[0]).toEqual(['background', '#000'])
    expect(named(target, 'rectMode')).toEqual([['rectMode', 'center']])
    // 8x4 at 2 across: cellSize 4, 2x1 cells, centres (2,2) and (6,2)
    expect(named(target, 'circle')).toEqual([['circle', 2, 2, 4], ['circle', 6, 2, 4]])
    expect(named(target, 'square')).toEqual([])
    expect(named(target, 'fill')[0]).toEqual(['fill', 10, 20, 30])
  })

  it('draws squares and circles on the same centre when both are on', () => {
    const target = makeTarget(8, 4)
    renderDots(target, makeSource(8, 4), { ...SETTINGS, square: true })
    expect(named(target, 'square')).toEqual([['square', 2, 2, 4], ['square', 6, 2, 4]])
    expect(named(target, 'circle')).toHaveLength(2)
  })

  it('shrinks dots by inset percent, never below 1px', () => {
    const half = makeTarget(8, 4)
    renderDots(half, makeSource(8, 4), { ...SETTINGS, inset: 50 })
    expect(named(half, 'circle')[0][3]).toBe(2)

    const tiny = makeTarget(8, 4)
    renderDots(tiny, makeSource(8, 4), { ...SETTINGS, inset: 99 })
    expect(named(tiny, 'circle')[0][3]).toBe(1)
  })

  describe('seams', () => {
    // 9px source, 3 cells, output 10px: scale 10/9, so raw square edges fall mid-pixel.
    const run = (extra) => {
      const target = makeTarget()
      renderDots(target, makeSource(9, 3), { ...SETTINGS, cellsAcross: 3, square: true, circle: false, outputWidth: 10, ...extra })
      return target.calls.filter(([n]) => n === 'square' || n === 'rect')
    }
    // [left, right] pixel edges of each drawn square/rect (rectMode CENTER).
    const edges = (calls) => calls.map(([, x, , w]) => [x - w / 2, x + w / 2])

    it('by default snaps square edges to whole pixels and shares them between neighbours', () => {
      expect(edges(run({}))).toEqual([[0, 3], [3, 7], [7, 10]])
    })

    it('seams: true draws at raw fractional positions (anti-aliased edges show the background)', () => {
      const calls = run({ seams: true })
      expect(calls.every(([n]) => n === 'square')).toBe(true)
      expect(calls[1][1]).toBeCloseTo(5)
      expect(calls[1][3]).toBeCloseTo(10 / 3)
    })
  })

  describe('outputWidth scaling', () => {
    it('resizes the buffer to outputWidth, keeping aspect', () => {
      const target = makeTarget()
      renderDots(target, makeSource(8, 4), { ...SETTINGS, outputWidth: 80 })
      expect(named(target, 'resizeCanvas')).toEqual([['resizeCanvas', 80, 40]])
    })

    it('scales centres and dot size by outputWidth / canvasWidth', () => {
      const target = makeTarget()
      renderDots(target, makeSource(8, 4), { ...SETTINGS, square: true, outputWidth: 80 })
      expect(named(target, 'circle')).toEqual([['circle', 20, 20, 40], ['circle', 60, 20, 40]])
      expect(named(target, 'square')).toEqual([['square', 20, 20, 40], ['square', 60, 20, 40]])
    })

    it('keeps outset/margin in source pixels, so the look is identical at any size', () => {
      const settings = { ...SETTINGS, cellsAcross: 4, outset: 2, margin: 3, square: true }
      const relative = (outputWidth) => {
        const target = makeTarget()
        renderDots(target, makeSource(40, 20), { ...settings, outputWidth })
        return target.calls
          .filter(([n]) => ['circle', 'square', 'rect'].includes(n))
          // Edge snapping may turn a square into a rect 1px off square; same shape for this check.
          .map(([n, x, y, d]) => [n === 'rect' ? 'square' : n, x / target.width, y / target.height, d / target.width])
      }
      const small = relative(500)
      const large = relative(4000)
      expect(large).toHaveLength(small.length)
      large.forEach((call, i) => {
        expect(call[0]).toBe(small[i][0])
        for (let k = 1; k < 4; k++) expect(call[k]).toBeCloseTo(small[i][k], 2)
      })
    })

    it('downscales when outputWidth is smaller than the grid', () => {
      const target = makeTarget()
      renderDots(target, makeSource(8, 4), { ...SETTINGS, outputWidth: 4 })
      expect(target.width).toBe(4)
      expect(target.height).toBe(2)
      expect(named(target, 'circle')).toEqual([['circle', 1, 1, 2], ['circle', 3, 1, 2]])
    })

    it('applies the 1px dot floor in output pixels', () => {
      const target = makeTarget()
      renderDots(target, makeSource(8, 4), { ...SETTINGS, inset: 99, outputWidth: 4 })
      expect(named(target, 'circle')[0][3]).toBe(1)
    })
  })

  describe('per-shape colours', () => {
    // 4x4, one cell: centre pixel (2,2) is light grey; pixel (1,1) is the darkest in the circle.
    const makeTwoTone = () => {
      const source = makeSource(4, 4, [200, 200, 200])
      const i = (1 * 4 + 1) * 4
      source.pixels.set([10, 20, 30], i)
      return source
    }
    const ONE_CELL = { ...SETTINGS, cellsAcross: 1, square: true, circle: true }
    // Drawing calls in order, keeping only fills and shapes.
    const drawn = (target) => target.calls.filter(([n]) => ['fill', 'square', 'circle'].includes(n))

    it('renders legacy settings (no new keys) with the same single fill per circle', () => {
      const target = makeTarget(8, 4)
      renderDots(target, makeSource(8, 4), SETTINGS)
      expect(drawn(target)).toEqual([
        ['fill', 10, 20, 30], ['circle', 2, 2, 4],
        ['fill', 10, 20, 30], ['circle', 6, 2, 4]
      ])
    })

    it('legacy settings with both shapes fill both in the sampled colour', () => {
      const target = makeTarget(4, 4)
      renderDots(target, makeTwoTone(), { ...ONE_CELL, mode: 'darkest' })
      expect(drawn(target)).toEqual([
        ['fill', 10, 20, 30], ['square', 2, 2, 4],
        ['fill', 10, 20, 30], ['circle', 2, 2, 4]
      ])
    })

    it('draws the square in mode colour, then the circle in transformed circleMode colour', () => {
      const target = makeTarget(4, 4)
      renderDots(target, makeTwoTone(), { ...ONE_CELL, mode: 'centre', circleMode: 'darkest', circleColour: 'invert' })
      expect(drawn(target)).toEqual([
        ['fill', 200, 200, 200], ['square', 2, 2, 4],
        ['fill', 245, 235, 225], ['circle', 2, 2, 4]
      ])
    })

    it("treats circleMode 'match' as the square's mode", () => {
      const target = makeTarget(4, 4)
      renderDots(target, makeTwoTone(), { ...ONE_CELL, mode: 'darkest', circleMode: 'match', circleColour: 'invert' })
      expect(drawn(target)).toEqual([
        ['fill', 10, 20, 30], ['square', 2, 2, 4],
        ['fill', 245, 235, 225], ['circle', 2, 2, 4]
      ])
    })

    it('uses ink for the fixed circle colour', () => {
      const target = makeTarget(4, 4)
      renderDots(target, makeTwoTone(), { ...ONE_CELL, circleColour: 'fixed', ink: '#ff0080' })
      expect(drawn(target)[2]).toEqual(['fill', 255, 0, 128])
    })

    it('swap exchanges the square and circle fills', () => {
      const target = makeTarget(4, 4)
      renderDots(target, makeTwoTone(), { ...ONE_CELL, mode: 'centre', circleMode: 'darkest', circleColour: 'invert', swap: true })
      expect(drawn(target)).toEqual([
        ['fill', 245, 235, 225], ['square', 2, 2, 4],
        ['fill', 200, 200, 200], ['circle', 2, 2, 4]
      ])
    })

    it('swap with only the circle on shows the square (mode) colour', () => {
      const target = makeTarget(4, 4)
      renderDots(target, makeTwoTone(), { ...ONE_CELL, square: false, mode: 'centre', circleMode: 'darkest', circleColour: 'invert', swap: true })
      expect(drawn(target)).toEqual([['fill', 200, 200, 200], ['circle', 2, 2, 4]])
    })

    it('swap with only the square on shows the transformed circle colour', () => {
      const target = makeTarget(4, 4)
      renderDots(target, makeTwoTone(), { ...ONE_CELL, circle: false, mode: 'centre', circleMode: 'darkest', circleColour: 'invert', swap: true })
      expect(drawn(target)).toEqual([['fill', 245, 235, 225], ['square', 2, 2, 4]])
    })
  })

  describe('core vs ring', () => {
    // 10x10, one cell: white disc (pixel centres inside the inscribed circle), black corners.
    // Pixel (3,1) sits inside the disc but off-centre; it is grey so a disc 'darkest'
    // differs from the (white) centre pixel.
    const SIZE = 10
    const makeCoreRing = () => {
      const source = makeSource(SIZE, SIZE, [0, 0, 0])
      const r = SIZE / 2
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const dx = x + 0.5 - r
          const dy = y + 0.5 - r
          if (dx * dx + dy * dy <= r * r) source.pixels.set([255, 255, 255], (y * SIZE + x) * 4)
        }
      }
      source.pixels.set([100, 100, 100], (1 * SIZE + 3) * 4)
      return source
    }
    const ONE_CELL = { ...SETTINGS, cellsAcross: 1, square: true, circle: true }
    const fills = (settings) => {
      const target = makeTarget(SIZE, SIZE)
      renderDots(target, makeCoreRing(), settings)
      return named(target, 'fill').map(([, ...rgb]) => rgb)
    }

    beforeEach(() => { sampleCell.mockClear() })

    it('square gets the corner colour, circle the disc colour', () => {
      const [square, circle] = fills({ ...ONE_CELL, mode: 'brightest', circleMode: 'brightest', ring: true })
      expect(square).toEqual([0, 0, 0])
      expect(circle).toEqual([255, 255, 255])
    })

    it("circleMode 'match' or omitted samples the disc, not the centre pixel", () => {
      for (const extra of [{ circleMode: 'match' }, {}]) {
        const [square, circle] = fills({ ...ONE_CELL, mode: 'darkest', ring: true, ...extra })
        expect(square).toEqual([0, 0, 0])
        expect(circle).toEqual([100, 100, 100])
      }
    })

    it('does not share one sample between shapes when modes match', () => {
      fills({ ...ONE_CELL, mode: 'average', circleMode: 'average', ring: true })
      expect(sampleCell).toHaveBeenCalledTimes(2)
      expect(sampleCell.mock.calls.map((args) => args[8]).sort()).toEqual(['corners', 'disc'])
    })

    it('transforms the disc sample, then swap moves it to the square', () => {
      const [square, circle] = fills({
        ...ONE_CELL, mode: 'brightest', circleMode: 'brightest', circleColour: 'darken', swap: true, ring: true
      })
      expect(square.map(Math.round)).toEqual([153, 153, 153]) // darkened white disc
      expect(circle).toEqual([0, 0, 0]) // untransformed black corners
      const [sq2, ci2] = fills({ ...ONE_CELL, mode: 'darkest', circleColour: 'lighten', swap: true, ring: true })
      expect(sq2.map(Math.round)).toEqual([162, 162, 162]) // lighten(100 grey disc darkest)
      expect(ci2).toEqual([0, 0, 0])
    })

    it('ring off (or omitted) gives the existing output', () => {
      for (const mode of ['centre', 'average', 'brightest', 'darkest', 'percentile']) {
        const base = { ...ONE_CELL, mode, circleMode: 'match', circleColour: 'invert' }
        expect(fills({ ...base, ring: false })).toEqual(fills(base))
        const [square, circle] = fills(base)
        expect(circle).toEqual(square.map((c) => 255 - c))
      }
    })

    it('centre mode under ring gives the same square colour as before', () => {
      expect(fills({ ...ONE_CELL, mode: 'centre', ring: true })[0]).toEqual(fills({ ...ONE_CELL, mode: 'centre' })[0])
    })
  })

  describe('percentile jitter', () => {
    // 64x64, 4x4 cells of 16px. Every cell holds the same horizontal grey ramp
    // (0, 16, ... 240), so cells only differ if the percentile rank differs.
    const CELL = 16
    const makeRamp = () => {
      const source = makeSource(64, 64)
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          const v = (x % CELL) * 16
          source.pixels.set([v, v, v], (y * 64 + x) * 4)
        }
      }
      return source
    }
    const BASE = { ...SETTINGS, cellsAcross: 4, mode: 'percentile' }
    const JITTERY = { ...BASE, jitter: 50, jitterScale: 1 }
    const fills = (settings) => {
      const target = makeTarget(64, 64)
      renderDots(target, makeRamp(), settings)
      return named(target, 'fill').map(([, ...rgb]) => rgb)
    }
    const distinct = (list) => new Set(list.map(String)).size

    beforeEach(() => { sampleCell.mockClear() })

    it('jitter 0 gives one uniform fill across identical cells', () => {
      const out = fills({ ...BASE, percentile: 80 })
      expect(out).toHaveLength(16)
      expect(distinct(out)).toBe(1)
    })

    it('percentile choice visibly changes the colour', () => {
      expect(fills({ ...BASE, percentile: 10 })[0]).not.toEqual(fills({ ...BASE, percentile: 90 })[0])
    })

    it('jitter > 0 varies fills across identical cells', () => {
      expect(distinct(fills(JITTERY))).toBeGreaterThan(1)
    })

    it('same seed gives identical fills, a different seed different fills', () => {
      expect(fills({ ...JITTERY, seed: 7 })).toEqual(fills({ ...JITTERY, seed: 7 }))
      expect(fills({ ...JITTERY, seed: 7 })).not.toEqual(fills({ ...JITTERY, seed: 8 }))
    })

    it('jitter has no effect in non-percentile modes', () => {
      for (const mode of ['centre', 'average', 'brightest', 'darkest']) {
        expect(fills({ ...JITTERY, mode, seed: 3 })).toEqual(fills({ ...BASE, mode }))
      }
    })

    it("circleMode 'percentile' jitters only the circle when the square uses another mode", () => {
      const settings = { ...JITTERY, mode: 'centre', circleMode: 'percentile', square: true }
      const out = fills(settings)
      const squares = out.filter((_, i) => i % 2 === 0)
      const circles = out.filter((_, i) => i % 2 === 1)
      expect(distinct(squares)).toBe(1)
      expect(distinct(circles)).toBeGreaterThan(1)

      // swap exchanges which shape gets the jittered colour
      const swapped = fills({ ...settings, swap: true })
      expect(swapped.filter((_, i) => i % 2 === 0)).toEqual(circles)
      expect(swapped.filter((_, i) => i % 2 === 1)).toEqual(squares)
    })

    it('both shapes in percentile share one sample per cell', () => {
      const out = fills({ ...JITTERY, square: true, circleMode: 'percentile' })
      expect(sampleCell).toHaveBeenCalledTimes(16)
      for (let i = 0; i < out.length; i += 2) expect(out[i]).toEqual(out[i + 1])
    })

    it('skips sampling for shapes that are off', () => {
      fills({ ...JITTERY, circle: false, square: false })
      expect(sampleCell).not.toHaveBeenCalled()
    })

    it('legacy settings without the new keys sample at the 50th percentile', () => {
      expect(fills(BASE)).toEqual(fills({ ...BASE, percentile: 50, jitter: 0, jitterScale: 0.15, seed: 0 }))
      expect(sampleCell.mock.calls.every((args) => args[7] === 50)).toBe(true)
    })
  })
})
