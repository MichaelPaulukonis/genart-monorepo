import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderDots } from './renderer.js'
import { sampleCell } from './sampler.js'
import { valueNoise2D } from './noise.js'

// Pass-through spy so tests can count samples per cell.
vi.mock('./sampler.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, sampleCell: vi.fn(actual.sampleCell) }
})

// Pass-through wrapper: records the angle of every scribbleFilling call (the emitted spline
// geometry can't recover it). Tests clear the log before each render they inspect.
// Also records the gap of each fill and which outlines were drawn.
const { fillAngles, fillGaps, outlines } = vi.hoisted(() => ({ fillAngles: [], fillGaps: [], outlines: [] }))
vi.mock('./scribble.js', async (importOriginal) => {
  const actual = await importOriginal()
  const createScribble = (...args) => {
    const s = actual.createScribble(...args)
    const scribbleFilling = (xs, ys, gap, angle) => {
      fillAngles.push(angle)
      fillGaps.push(gap)
      return s.scribbleFilling(xs, ys, gap, angle)
    }
    const scribbleRect = (...a) => { outlines.push('rect'); return s.scribbleRect(...a) }
    const scribbleEllipse = (...a) => { outlines.push('ellipse'); return s.scribbleEllipse(...a) }
    return { ...s, scribbleFilling, scribbleRect, scribbleEllipse }
  }
  return { ...actual, createScribble }
})

// Fake p5.Graphics: records every drawing call as [name, ...args].
const makeTarget = (width = 1, height = 1) => {
  const calls = []
  const target = { width, height, calls }
  const record = (name) => (...args) => { calls.push([name, ...args]) }
  const names = [
    'background', 'push', 'pop', 'noStroke', 'rectMode', 'fill', 'square', 'rect', 'circle',
    'noFill', 'stroke', 'strokeWeight', 'beginShape', 'splineVertex', 'splineProperty', 'endShape'
  ]
  for (const name of names) {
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

  describe('scribble', () => {
    const EXCLUDE = Symbol('exclude')
    const CONSTANTS = { EXCLUDE }
    const SCRIBBLE = { ...SETTINGS, square: true, circle: true, scribble: true, outputWidth: 2000 }
    const run = (settings, source = makeSource(8, 4)) => {
      const target = makeTarget()
      renderDots(target, source, settings, CONSTANTS)
      return target
    }
    // Splines drawn between consecutive stroke calls, i.e. per shape.
    const splinesPerStroke = (target) => {
      const counts = []
      for (const [n] of target.calls) {
        if (n === 'stroke') counts.push(0)
        else if (n === 'beginShape') counts[counts.length - 1]++
      }
      return counts
    }

    it('scribble: false gives the same call log as omitting it, even with constants', () => {
      const plain = makeTarget()
      renderDots(plain, makeSource(8, 4), { ...SETTINGS, square: true, outputWidth: 80 })
      const off = makeTarget()
      renderDots(off, makeSource(8, 4), { ...SETTINGS, square: true, outputWidth: 80, scribble: false }, CONSTANTS)
      expect(off.calls).toEqual(plain.calls)
      expect(named(off, 'splineVertex')).toEqual([])
    })

    it('draws outlines and hatching with strokes only, no fill or solid shapes', () => {
      const target = run(SCRIBBLE)
      for (const n of ['fill', 'square', 'rect', 'circle', 'noStroke']) expect(named(target, n)).toEqual([])
      expect(named(target, 'noFill').length).toBeGreaterThan(0)
      // 2 cells x (square + circle), each in the sampled colour
      expect(named(target, 'stroke')).toEqual(Array(4).fill(['stroke', 10, 20, 30]))
      const splines = named(target, 'beginShape').length
      expect(named(target, 'endShape')).toHaveLength(splines)
      expect(named(target, 'splineProperty')).toEqual(Array(splines).fill(['splineProperty', 'ends', EXCLUDE]))
      expect(target.calls.at(-1)).toEqual(['pop'])
    })

    it('circle-only draws the wobbly ellipse plus hatch lines', () => {
      const target = run({ ...SCRIBBLE, square: false })
      const counts = splinesPerStroke(target)
      expect(counts).toHaveLength(2)
      // scribbleEllipse = 2 splines; anything beyond is hatching (2 passes per line)
      for (const c of counts) {
        expect(c).toBeGreaterThan(2)
        expect((c - 2) % 2).toBe(0)
      }
    })

    it('square with outline = 4 outline lines (8 splines) plus hatching', () => {
      const counts = splinesPerStroke(run({ ...SCRIBBLE, circle: false, squareOutline: true }))
      expect(counts).toHaveLength(2)
      for (const c of counts) expect(c).toBeGreaterThan(8)
    })

    describe('outline toggles', () => {
      const drawn = (settings) => {
        outlines.length = 0
        fillAngles.length = 0
        run(settings)
        return { outlines: [...outlines], fills: fillAngles.length }
      }

      it('defaults: circle outline on, square outline off, both still hatched', () => {
        expect(drawn(SCRIBBLE)).toEqual({ outlines: ['ellipse', 'ellipse'], fills: 4 })
      })

      it('each toggle controls only its own shape', () => {
        expect(drawn({ ...SCRIBBLE, squareOutline: true }).outlines).toEqual(['rect', 'ellipse', 'rect', 'ellipse'])
        expect(drawn({ ...SCRIBBLE, circleOutline: false })).toEqual({ outlines: [], fills: 4 })
      })

      it('square outline off draws only hatching (2 splines per line)', () => {
        for (const c of splinesPerStroke(run({ ...SCRIBBLE, circle: false }))) {
          expect(c).toBeGreaterThan(0)
          expect(c % 2).toBe(0)
        }
      })

      it('scribble: false ignores both toggles', () => {
        const plain = makeTarget()
        renderDots(plain, makeSource(8, 4), { ...SETTINGS, square: true })
        const keyed = makeTarget()
        renderDots(keyed, makeSource(8, 4), { ...SETTINGS, square: true, squareOutline: true, circleOutline: false })
        expect(keyed.calls).toEqual(plain.calls)
      })
    })

    it('seams makes no difference', () => {
      expect(run({ ...SCRIBBLE, seams: true }).calls).toEqual(run({ ...SCRIBBLE, seams: false }).calls)
    })

    it('same seed gives identical calls, a different seed different ones', () => {
      expect(run({ ...SCRIBBLE, seed: 5 }).calls).toEqual(run({ ...SCRIBBLE, seed: 5 }).calls)
      expect(run({ ...SCRIBBLE, seed: 5 }).calls).not.toEqual(run({ ...SCRIBBLE, seed: 6 }).calls)
    })

    it('throws when EXCLUDE is missing and scribble is on', () => {
      const target = makeTarget()
      expect(() => renderDots(target, makeSource(8, 4), SCRIBBLE)).toThrow(/EXCLUDE/)
      expect(() => renderDots(target, makeSource(8, 4), SCRIBBLE, {})).toThrow(/EXCLUDE/)
    })

    it('scales weight and hatch gap with outputWidth', () => {
      const at = (outputWidth) => run({ ...SCRIBBLE, circle: false, outputWidth })
      const small = at(2000)
      const large = at(4000)
      expect(named(small, 'strokeWeight')).toEqual([['strokeWeight', 2]])
      expect(named(large, 'strokeWeight')).toEqual([['strokeWeight', 4]])
      // Gap scales with size, so the hatch count per square is the same at both sizes.
      expect(splinesPerStroke(large)).toEqual(splinesPerStroke(small))
    })

    it('settings drive weight and hatch density', () => {
      expect(named(run({ ...SCRIBBLE, scribbleWeight: 3 }), 'strokeWeight')).toEqual([['strokeWeight', 3]])
      const sparse = splinesPerStroke(run({ ...SCRIBBLE, circle: false, hachureGap: 20 }))
      const dense = splinesPerStroke(run({ ...SCRIBBLE, circle: false, hachureGap: 2 }))
      expect(dense[0]).toBeGreaterThan(sparse[0])
    })

    describe('hatch angle variation', () => {
      // 8 x 4 identical cells (solid source), so any angle difference comes from the field.
      const GRID = { ...SCRIBBLE, cellsAcross: 8, outputWidth: 400 }
      const angles = (settings) => {
        fillAngles.length = 0
        const grid = renderDots(makeTarget(), makeSource(16, 8), settings, CONSTANTS)
        return { all: [...fillAngles], grid }
      }
      // With square + circle on, the log alternates square, circle per cell.
      const split = (all) => ({
        squares: all.filter((_, i) => i % 2 === 0),
        circles: all.filter((_, i) => i % 2 === 1)
      })

      it('angleJitter 0 gives every shape hachureAngle (current render unchanged)', () => {
        const { all } = angles({ ...GRID, angleJitter: 0, angleScale: 0.9 })
        expect(all).toHaveLength(64)
        expect(all.every(a => a === 135)).toBe(true)
        expect(angles(GRID).all).toEqual(all)
      })

      it('angleJitter > 0 varies angles within hachureAngle +- angleJitter', () => {
        const { all } = angles({ ...GRID, angleJitter: 30, angleScale: 0.5 })
        expect(new Set(all).size).toBeGreaterThan(1)
        for (const a of all) {
          expect(a).toBeGreaterThanOrEqual(105)
          expect(a).toBeLessThanOrEqual(165)
        }
      })

      it('same seed gives the same angles, a different seed different ones', () => {
        const at = (seed) => angles({ ...GRID, angleJitter: 30, angleScale: 0.5, seed }).all
        expect(at(3)).toEqual(at(3))
        expect(at(3)).not.toEqual(at(4))
      })

      it('angle field is decorrelated from the percentile-jitter field', () => {
        const seed = 11
        const scale = 0.5
        const { all, grid } = angles({ ...GRID, square: true, circle: false, angleJitter: 1, angleScale: scale, seed })
        const angleField = all.map(a => a - 135)
        const pctField = grid.cells.map(c => valueNoise2D(c.col * scale, c.row * scale, seed))
        expect(angleField.map(Math.sign)).not.toEqual(pctField.map(Math.sign))
      })

      it('square and circle in a cell share the jittered angle when circleAngleOffset is 0', () => {
        const { squares, circles } = split(angles({ ...GRID, angleJitter: 30, angleScale: 0.5 }).all)
        expect(circles).toEqual(squares)
      })

      it('circleAngleOffset adds to the circle angle only', () => {
        const { squares, circles } = split(angles({ ...GRID, angleJitter: 30, angleScale: 0.5, circleAngleOffset: 40 }).all)
        circles.forEach((c, i) => expect(c).toBeCloseTo(squares[i] + 40, 10))
      })

      it('circleAngleOffset with angleJitter 0: squares at hachureAngle, circles offset', () => {
        const { squares, circles } = split(angles({ ...GRID, circleAngleOffset: 30 }).all)
        expect(squares.every(a => a === 135)).toBe(true)
        expect(circles.every(a => a === 165)).toBe(true)
      })

      it('swap moves colours, not angles: the circle shape keeps the offset', () => {
        const settings = { ...GRID, circleAngleOffset: 30, circleColour: 'invert' }
        expect(angles({ ...settings, swap: true }).all).toEqual(angles(settings).all)
      })

      it('wrap-triggering angles pass through raw', () => {
        const low = angles({ ...GRID, square: true, circle: false, hachureAngle: 0, angleJitter: 45, angleScale: 0.5 }).all
        expect(low.some(a => a < 0)).toBe(true)
        const high = split(angles({ ...GRID, hachureAngle: 135, circleAngleOffset: 90 }).all)
        expect(high.circles.every(a => a === 225)).toBe(true)
      })

      it('scribble: false ignores all three keys', () => {
        const plain = makeTarget()
        renderDots(plain, makeSource(16, 8), { ...GRID, scribble: false })
        const keyed = makeTarget()
        renderDots(keyed, makeSource(16, 8), { ...GRID, scribble: false, angleJitter: 45, angleScale: 0.9, circleAngleOffset: 90 })
        expect(keyed.calls).toEqual(plain.calls)
      })
    })

    describe('tone hatch', () => {
      // One cell, square + circle, outputWidth 2000 (k = 1), so the plain gap is hachureGap = 3.5.
      const ONE = { ...SCRIBBLE, cellsAcross: 1 }
      const GAP = 3.5
      const gaps = (settings, rgb = [10, 20, 30], width = 4) => {
        fillGaps.length = 0
        renderDots(makeTarget(), makeSource(width, width, rgb), settings, CONSTANTS)
        return [...fillGaps]
      }
      // Gap for a shape of luma l (0-255) at toneRange r, uninverted.
      const expected = (l, r) => GAP / (1 - (l / 255) * (1 - 1 / r))

      it('toneRange 1 (or omitted) gives every fill the plain gap', () => {
        for (const rgb of [[0, 0, 0], [255, 255, 255], [10, 20, 30]]) {
          expect(gaps({ ...ONE, toneRange: 1 }, rgb)).toEqual([GAP, GAP])
          expect(gaps({ ...ONE, toneRange: 1, toneInvert: true }, rgb)).toEqual([GAP, GAP])
          expect(gaps(ONE, rgb)).toEqual([GAP, GAP])
        }
      })

      it('bad toneRange values (<= 1, NaN) fall back to the plain gap', () => {
        for (const toneRange of [0, 0.5, -3, NaN, undefined]) {
          expect(gaps({ ...ONE, toneRange }, [255, 255, 255])).toEqual([GAP, GAP])
        }
      })

      it('toneRange 4: black at the plain gap, white at 4x, mid-grey by density', () => {
        expect(gaps({ ...ONE, toneRange: 4 }, [0, 0, 0])).toEqual([GAP, GAP])
        gaps({ ...ONE, toneRange: 4 }, [255, 255, 255]).forEach(g => expect(g).toBeCloseTo(4 * GAP, 10))
        // luma 51 -> t 0.2 -> density 1 - 0.2 * 0.75 = 0.85
        gaps({ ...ONE, toneRange: 4 }, [51, 51, 51]).forEach(g => expect(g).toBeCloseTo(GAP / 0.85, 10))
        gaps({ ...ONE, toneRange: 4 }, [128, 128, 128]).forEach(g => expect(g).toBeCloseTo(expected(128, 4), 10))
      })

      it('uses luma weights: pure green hatches sparser than pure blue', () => {
        const [green] = gaps({ ...ONE, toneRange: 4 }, [0, 255, 0])
        const [blue] = gaps({ ...ONE, toneRange: 4 }, [0, 0, 255])
        expect(green).toBeCloseTo(expected(149.685, 4), 10)
        expect(blue).toBeCloseTo(expected(29.07, 4), 10)
        expect(green).toBeGreaterThan(blue)
      })

      it('toneInvert swaps black and white and mirrors mid-tones', () => {
        const inv = { ...ONE, toneRange: 4, toneInvert: true }
        gaps(inv, [0, 0, 0]).forEach(g => expect(g).toBeCloseTo(4 * GAP, 10))
        expect(gaps(inv, [255, 255, 255])).toEqual([GAP, GAP])
        // inverted luma 51 (t 0.8) behaves like uninverted luma 204
        const mirrored = gaps({ ...ONE, toneRange: 4 }, [204, 204, 204])
        gaps(inv, [51, 51, 51]).forEach((g, i) => expect(g).toBeCloseTo(mirrored[i], 10))
      })

      it('square and circle hatch by their own colours; swap moves the gaps with the colours', () => {
        const settings = { ...ONE, toneRange: 4, circleColour: 'invert' }
        const [sq, ci] = gaps(settings, [0, 0, 0])
        expect(sq).toBe(GAP)
        expect(ci).toBeCloseTo(4 * GAP, 10)
        const [sq2, ci2] = gaps({ ...settings, swap: true }, [0, 0, 0])
        expect(sq2).toBeCloseTo(4 * GAP, 10)
        expect(ci2).toBe(GAP)
      })

      it('toned gap scales with outputWidth like the plain gap', () => {
        const full = gaps({ ...ONE, toneRange: 4 }, [51, 51, 51])
        const half = gaps({ ...ONE, toneRange: 4, outputWidth: 1000 }, [51, 51, 51])
        half.forEach((g, i) => expect(g).toBeCloseTo(full[i] / 2, 10))
        expect(full[0]).toBeGreaterThan(GAP)
      })

      it('scribble: false ignores both keys', () => {
        const plain = makeTarget()
        renderDots(plain, makeSource(8, 4), { ...SETTINGS, square: true, outputWidth: 80 })
        const keyed = makeTarget()
        renderDots(keyed, makeSource(8, 4), { ...SETTINGS, square: true, outputWidth: 80, toneRange: 8, toneInvert: true }, CONSTANTS)
        expect(keyed.calls).toEqual(plain.calls)
      })
    })

    describe('colours reach stroke', () => {
      // Same fixture as per-shape colours: light grey centre, dark (10,20,30) pixel at (1,1).
      const makeTwoTone = () => {
        const source = makeSource(4, 4, [200, 200, 200])
        source.pixels.set([10, 20, 30], (1 * 4 + 1) * 4)
        return source
      }
      const ONE = { ...SCRIBBLE, cellsAcross: 1, mode: 'centre', circleMode: 'darkest', circleColour: 'invert' }
      const strokes = (settings) => named(run(settings, makeTwoTone()), 'stroke').map(([, ...rgb]) => rgb)

      it('square in mode colour, circle in transformed circle colour', () => {
        expect(strokes(ONE)).toEqual([[200, 200, 200], [245, 235, 225]])
      })

      it('swap exchanges them', () => {
        expect(strokes({ ...ONE, swap: true })).toEqual([[245, 235, 225], [200, 200, 200]])
      })

      it('fixed circle colour uses ink', () => {
        expect(strokes({ ...ONE, circleColour: 'fixed', ink: '#ff0080' })[1]).toEqual([255, 0, 128])
      })

      it('ring samples corners for the square', () => {
        const ringed = strokes({ ...ONE, ring: true, mode: 'darkest' })
        expect(ringed[0]).toEqual([200, 200, 200]) // corners are all grey; the dark pixel is in the disc
        expect(ringed[1]).toEqual([245, 235, 225])
      })
    })
  })
})
