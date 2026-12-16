import { describe, it, expect } from 'vitest'
import { valueNoise2D, latticeValue } from './noise.js'

// Samples over a grid that spans negative and positive coords at a non-integer step.
const grid = (seed = 0, step = 0.37) => {
  const out = []
  for (let y = -10; y < 10; y += step) {
    for (let x = -10; x < 10; x += step) out.push(valueNoise2D(x, y, seed))
  }
  return out
}

const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length

const correlation = (a, b) => {
  const ma = mean(a)
  const mb = mean(b)
  let cov = 0
  let va = 0
  let vb = 0
  for (let i = 0; i < a.length; i++) {
    cov += (a[i] - ma) * (b[i] - mb)
    va += (a[i] - ma) ** 2
    vb += (b[i] - mb) ** 2
  }
  return cov / Math.sqrt(va * vb)
}

describe('valueNoise2D', () => {
  it('is deterministic', () => {
    expect(grid(42)).toEqual(grid(42))
    expect(valueNoise2D(3.3, -7.1, 5)).toBe(valueNoise2D(3.3, -7.1, 5))
  })

  it('defaults seed to 0', () => {
    expect(valueNoise2D(1.5, 2.5)).toBe(valueNoise2D(1.5, 2.5, 0))
  })

  it('stays in [-1, 1], including negative coords', () => {
    for (const seed of [0, 1, 7, 123456]) {
      for (const v of grid(seed)) {
        expect(v).toBeGreaterThanOrEqual(-1)
        expect(v).toBeLessThanOrEqual(1)
      }
    }
  })

  it('is continuous: a small step gives a small change', () => {
    for (let x = -5; x < 5; x += 0.13) {
      const y = x * 0.7 - 1
      expect(Math.abs(valueNoise2D(x + 1e-4, y, 3) - valueNoise2D(x, y, 3))).toBeLessThan(1e-2)
      expect(Math.abs(valueNoise2D(x, y + 1e-4, 3) - valueNoise2D(x, y, 3))).toBeLessThan(1e-2)
    }
  })

  it('is continuous across lattice lines, including at negative integers', () => {
    for (const x of [-3, -1, 0, 1, 4]) {
      expect(Math.abs(valueNoise2D(x - 1e-9, 0.5, 9) - valueNoise2D(x, 0.5, 9))).toBeLessThan(1e-6)
    }
  })

  it('equals the corner hash at integer points', () => {
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [-1, -1], [5, -3], [-12, 8]]) {
      expect(valueNoise2D(x, y, 11)).toBe(latticeValue(x, y, 11))
    }
  })

  it('is not degenerate at seed 0 near the origin', () => {
    expect(latticeValue(0, 0, 0)).not.toBe(0)
    const v = grid(0)
    expect(new Set(v.map((n) => n.toFixed(6))).size).toBeGreaterThan(v.length / 2)
    expect(mean(v.map(Math.abs))).toBeGreaterThan(0.1)
  })

  it('gives different, uncorrelated fields for different (incl. consecutive) seeds', () => {
    const fields = [0, 1, 2, 1000].map((s) => grid(s))
    for (let i = 0; i < fields.length; i++) {
      for (let j = i + 1; j < fields.length; j++) {
        expect(Math.abs(correlation(fields[i], fields[j]))).toBeLessThan(0.2)
        const diff = mean(fields[i].map((v, k) => Math.abs(v - fields[j][k])))
        expect(diff).toBeGreaterThan(0.2)
      }
    }
  })

  it('has no diagonal correlation between neighbouring lattice corners', () => {
    const a = []
    const b = []
    for (let i = -200; i < 200; i++) {
      a.push(latticeValue(i, i, 0))
      b.push(latticeValue(i + 1, i + 1, 0))
    }
    expect(Math.abs(correlation(a, b))).toBeLessThan(0.2)
  })

  it('spreads values over a decent part of [-1, 1]', () => {
    const v = grid(5, 0.25)
    expect(Math.min(...v)).toBeLessThan(-0.6)
    expect(Math.max(...v)).toBeGreaterThan(0.6)
    expect(Math.abs(mean(v))).toBeLessThan(0.2)
  })
})
