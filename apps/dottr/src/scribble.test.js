import { describe, it, expect } from 'vitest'
import { createScribble } from './scribble.js'
import { mulberry32 } from './rng.js'

const EXCLUDE = Symbol('exclude')

// Fake p5 target that records every call.
const makeTarget = () => {
  const calls = []
  const rec = (name) => (...args) => { calls.push([name, ...args]) }
  return {
    calls,
    beginShape: rec('beginShape'),
    endShape: rec('endShape'),
    splineProperty: rec('splineProperty'),
    splineVertex: rec('splineVertex'),
    noFill: rec('noFill')
  }
}

// Split the call log into shapes: arrays of [x, y] spline vertices.
const shapes = (calls) => {
  const out = []
  let cur = null
  for (const [name, ...args] of calls) {
    if (name === 'beginShape') cur = []
    else if (name === 'splineVertex') cur.push(args)
    else if (name === 'endShape') { out.push(cur); cur = null }
  }
  return out
}

const make = (opts = {}) => {
  const target = makeTarget()
  const s = createScribble(target, { rng: mulberry32(42), exclude: EXCLUDE, ...opts })
  return { target, s }
}

describe('createScribble', () => {
  it('throws without exclude', () => {
    expect(() => createScribble(makeTarget(), { rng: mulberry32(1) })).toThrow(/exclude/)
  })

  it('scribbleLine emits two all-spline passes with ends EXCLUDE', () => {
    const { target, s } = make()
    s.scribbleLine(0, 0, 100, 50)
    const names = target.calls.map(c => c[0])
    expect(names).not.toContain('vertex')
    expect(names).not.toContain('curveVertex')
    const pass = ['beginShape', 'splineProperty', ...Array(6).fill('splineVertex'), 'endShape']
    expect(names).toEqual(['noFill', ...pass, ...pass])
    const props = target.calls.filter(c => c[0] === 'splineProperty')
    expect(props).toEqual([['splineProperty', 'ends', EXCLUDE], ['splineProperty', 'ends', EXCLUDE]])
  })

  it('splineProperty comes right after every beginShape', () => {
    const { target, s } = make()
    s.scribbleRect(50, 50, 40, 40)
    s.scribbleEllipse(50, 50, 40, 40)
    target.calls.forEach((c, i) => {
      if (c[0] === 'beginShape') expect(target.calls[i + 1]).toEqual(['splineProperty', 'ends', EXCLUDE])
    })
  })

  it('same seed gives identical calls; different seed differs', () => {
    const run = (seed) => {
      const target = makeTarget()
      const s = createScribble(target, { rng: mulberry32(seed), exclude: EXCLUDE })
      s.scribbleRect(50, 50, 40, 40)
      s.scribbleEllipse(120, 50, 40, 40)
      s.scribbleFilling([30, 70, 70, 30], [30, 30, 70, 70], 3.5, 135)
      return target.calls
    }
    expect(run(7)).toEqual(run(7))
    expect(run(7)).not.toEqual(run(8))
  })

  it('scribbleRect draws 4 lines (8 spline shapes)', () => {
    const { target, s } = make()
    s.scribbleRect(50, 50, 40, 20)
    expect(shapes(target.calls)).toHaveLength(8)
  })

  it('scribbleEllipse draws 2 spline shapes', () => {
    const { target, s } = make()
    s.scribbleEllipse(50, 50, 40, 20)
    expect(shapes(target.calls)).toHaveLength(2)
  })
})

describe('scribbleFilling', () => {
  // roughness 0 -> no jitter, so each hatch line's first/last vertex are its exact endpoints.
  const hatch = (xs, ys, gap, angle) => {
    const { target, s } = make({ roughness: 0 })
    s.scribbleFilling(xs, ys, gap, angle)
    const all = shapes(target.calls)
    expect(all.length % 2).toBe(0)
    return all.filter((_, i) => i % 2 === 0).map(v => [v[0], v[v.length - 1]])
  }

  const size = 40
  const square = [[0, size, size, 0], [0, 0, size, size]]
  const r = 20
  const gon = [[], []]
  for (let i = 0; i < 24; i++) {
    const t = i * 2 * Math.PI / 24
    gon[0].push(r * Math.cos(t))
    gon[1].push(r * Math.sin(t))
  }
  const gap = 3.5

  const cases = [
    ['square', 0, square, size],
    ['square', 90, square, size],
    ['square', 135, square, size * Math.SQRT2],
    ['24-gon', 0, gon, 2 * r],
    ['24-gon', 90, gon, 2 * r],
    ['24-gon', 135, gon, 2 * r]
  ]

  // The 24-gon cases hit hatch lines through polygon vertices (duplicate intersections).
  it.each(cases)('%s at %i deg: non-zero lines, none dropped', (_, angle, [xs, ys], extent) => {
    const lines = hatch(xs, ys, gap, angle)
    for (const [[ax, ay], [bx, by]] of lines) {
      expect(Math.hypot(ax - bx, ay - by)).toBeGreaterThan(0.01)
    }
    expect(Math.abs(lines.length - extent / gap)).toBeLessThanOrEqual(1)
  })

  it('gap larger than the shape draws 0 or 1 lines', () => {
    expect(hatch(...square, 1000, 135).length).toBeLessThanOrEqual(1)
    expect(hatch(...square, 1000, 0).length).toBeLessThanOrEqual(1)
  })

  it('gap 0 terminates (clamped)', () => {
    for (const angle of [0, 90, 135]) {
      const lines = hatch(...square, 0, angle)
      expect(lines.length).toBeGreaterThan(0)
    }
  })

  // The renderer passes jittered angles through raw (no normalization), so these must work.
  it('negative angle draws the same lines as its +180 equivalent', () => {
    for (const [xs, ys] of [square, gon]) {
      const neg = hatch(xs, ys, gap, -45)
      const pos = hatch(xs, ys, gap, 135)
      expect(neg).toHaveLength(pos.length)
      neg.forEach((line, i) => line.forEach((pt, j) => pt.forEach((v, k) => {
        expect(v).toBeCloseTo(pos[i][j][k], 6)
      })))
    }
  })

  it.each([0, 89, 90, 90.5, 180, 37.3])('square and 24-gon at %s deg draw lines without throwing', (angle) => {
    for (const [xs, ys] of [square, gon]) {
      expect(hatch(xs, ys, gap, angle).length).toBeGreaterThan(0)
    }
  })

  it('empty coords draw nothing', () => {
    expect(hatch([], [], gap, 0)).toEqual([])
  })
})

describe('mulberry32', () => {
  it('is deterministic', () => {
    const a = mulberry32(123)
    const b = mulberry32(123)
    for (let i = 0; i < 50; i++) expect(a()).toBe(b())
  })

  it('returns values in [0, 1)', () => {
    const r = mulberry32(9)
    for (let i = 0; i < 10000; i++) {
      const v = r()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })

  it('works with negative and fractional seeds', () => {
    const v = mulberry32(-5)()
    expect(Number.isFinite(v)).toBe(true)
    expect(mulberry32(-5)()).toBe(v)
    expect(mulberry32(2.7)()).toBe(mulberry32(2)())
  })

  it('different seeds differ', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)())
  })
})
