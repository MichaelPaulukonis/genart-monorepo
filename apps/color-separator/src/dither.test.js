import { describe, it, expect } from 'vitest'
import { create } from './pixels.js'
import { ditherPixels, decodeTemplate, patternDither, DITHER_TYPES } from './dither.js'

// Grey image from a row-major list of grey levels.
const greys = (width, height, values) => {
  const p = create(width, height)
  values.forEach((v, i) => p.data.set([v, v, v, 255], i * 4))
  return p
}
const reds = (p) => Array.from({ length: p.width * p.height }, (_, i) => p.data[i * 4])
const fill = (w, h, v) => greys(w, h, new Array(w * h).fill(v))

const W = 255
const B = 0

// Synthetic 2x6 template: 3 stacked 2x2 tiles - all paper, checker, all ink.
const templatePixels = () => greys(2, 6, [
  W, W, W, W,
  B, W, W, B,
  B, B, B, B
])

describe('ditherPixels', () => {
  it('exports the legacy modes', () => {
    expect(DITHER_TYPES).toEqual(['none', 'bayer', 'floydsteinberg', 'atkinson'])
  })

  it('returns a new pixels object of the same size and leaves the input alone', () => {
    const src = greys(2, 1, [10, 200])
    const out = ditherPixels(src, 'none', 128)
    expect(out).not.toBe(src)
    expect(out.width).toBe(2)
    expect(out.height).toBe(1)
    expect(out.data.length).toBe(8)
    expect(reds(src)).toEqual([10, 200])
  })

  it('none: plain threshold on luma, grey output, alpha kept', () => {
    const src = greys(4, 1, [0, 79, 80, 255])
    src.data[3] = 7
    const out = ditherPixels(src, 'none', 80)
    expect(reds(out)).toEqual([0, 0, 255, 255])
    expect(Array.from(out.data.slice(0, 8))).toEqual([0, 0, 0, 7, 0, 0, 0, 255])
    expect(Array.from(out.data.slice(8, 12))).toEqual([255, 255, 255, 255])
  })

  it('none: a grey equal to the threshold is paper (regression: legacy floored 128 to 127)', () => {
    expect(reds(ditherPixels(greys(2, 1, [128, 127]), 'none', 128))).toEqual([255, 0])
  })

  it('none: uses Rec. 601 luma of colour pixels', () => {
    const src = create(2, 1)
    src.data.set([255, 0, 0, 255, 0, 255, 0, 255]) // luma 76.2 and 149.7
    expect(reds(ditherPixels(src, 'none', 100))).toEqual([0, 255])
  })

  it('bayer: 4x4 ordered map, mid grey gives half ink in a fixed pattern', () => {
    const out = reds(ditherPixels(fill(4, 4, 128), 'bayer', 128))
    expect(out.filter(v => v === 0).length).toBe(8)
    expect(out.slice(0, 4)).toEqual([0, 255, 0, 255]) // map column 0: 15, 195, 60, 240
    expect(out.slice(4, 8)).toEqual([255, 0, 255, 0]) // map column 1: 135, 75, 180, 120
  })

  it('bayer: threshold shifts the result', () => {
    const dark = reds(ditherPixels(fill(4, 4, 128), 'bayer', 200)).filter(v => v === 0).length
    expect(dark).toBe(16)
  })

  it('floydsteinberg: diffuses error along a row', () => {
    // 100 -> 0 (+43.75 right) -> 143.75 -> 255 (-48.67) -> 51.33 -> 0 (+22.46) -> 122.46 -> 0
    expect(reds(ditherPixels(fill(4, 1, 100), 'floydsteinberg', 128))).toEqual([0, 255, 0, 0])
  })

  it('floydsteinberg: right-edge error does not wrap to the next row', () => {
    // 1 px wide: only the 5/16 downward share reaches row 2 (90 + 31.25 < 129).
    // Legacy wrapped the 7/16 share too and gave 255.
    expect(reds(ditherPixels(greys(1, 2, [100, 90]), 'floydsteinberg', 128))).toEqual([0, 0])
  })

  it('floydsteinberg: cuts at the legacy fixed midpoint and ignores threshold', () => {
    const a = reds(ditherPixels(fill(5, 5, 128), 'floydsteinberg', 10))
    const b = reds(ditherPixels(fill(5, 5, 128), 'floydsteinberg', 250))
    expect(a).toEqual(b)
    expect(reds(ditherPixels(greys(2, 1, [128, 129]), 'floydsteinberg', 0))[0]).toBe(0)
  })

  it('floydsteinberg: preserves average tone on a large flat field', () => {
    const out = reds(ditherPixels(fill(32, 32, 64), 'floydsteinberg', 128))
    const mean = out.reduce((s, v) => s + v, 0) / out.length
    expect(Math.abs(mean - 64)).toBeLessThan(8)
  })

  it('atkinson: diffuses 1/8 to six neighbours', () => {
    // 120 -> 0 (+15, +15) -> 135 -> 255 (-15) -> 120 -> 0
    expect(reds(ditherPixels(fill(3, 1, 120), 'atkinson', 128))).toEqual([0, 255, 0])
  })

  it('rejects an unknown type', () => {
    expect(() => ditherPixels(fill(1, 1, 0), 'bogus', 128)).toThrow(/bogus/)
  })
})

describe('decodeTemplate', () => {
  it('reads tile size and step count from a vertical stack', () => {
    const t = decodeTemplate(templatePixels())
    expect(t.tile).toBe(2)
    expect(t.steps).toBe(3)
    expect(t.data.length).toBe(12)
  })

  it('white is paper (0), dark is ink (255)', () => {
    const t = decodeTemplate(templatePixels())
    expect(Array.from(t.data)).toEqual([
      0, 0, 0, 0,
      255, 0, 0, 255,
      255, 255, 255, 255
    ])
  })

  it('rejects a height that is not a whole number of tiles', () => {
    expect(() => decodeTemplate(greys(2, 5, new Array(10).fill(W)))).toThrow()
  })
})

describe('patternDither', () => {
  const template = decodeTemplate(templatePixels())

  it('returns pixels the size of the input', () => {
    const out = patternDither(fill(7, 3, 128), template, 5)
    expect(out.width).toBe(7)
    expect(out.height).toBe(3)
    expect(out.data.length).toBe(7 * 3 * 4)
  })

  it('maps luma 255 to the first tile (paper) and 0 to the last (ink)', () => {
    expect(reds(patternDither(fill(4, 4, 255), template, 2)).every(v => v === 255)).toBe(true)
    expect(reds(patternDither(fill(4, 4, 0), template, 2)).every(v => v === 0)).toBe(true)
  })

  it('maps luma 128 to the middle tile, one template pixel per cell', () => {
    const out = reds(patternDither(fill(4, 4, 128), template, 2))
    // cells (0,0) and (1,1) are ink (checker), each 2x2 output pixels
    expect(out).toEqual([
      0, 0, 255, 255,
      0, 0, 255, 255,
      255, 255, 0, 0,
      255, 255, 0, 0
    ])
  })

  it('samples each cell at its own origin (regression: legacy read pixel x * y)', () => {
    // 10x10 white, cell (1,0) origin pixel (5,0) is black. Legacy read index 5*0 = 0 (white).
    const src = fill(10, 10, 255)
    src.data.set([0, 0, 0, 255], 5 * 4)
    const out = reds(patternDither(src, template, 5))
    const at = (x, y) => out[x + y * 10]
    expect(at(5, 0)).toBe(0)
    expect(at(9, 4)).toBe(0)
    expect(at(0, 0)).toBe(255)
    expect(at(5, 5)).toBe(255)
    expect(out.filter(v => v === 0).length).toBe(25)
  })

  it('samples from a gradient by cell row and column', () => {
    // 4x2 cells of 1 px: columns 255, 128, 0, 0 - template tiles 0, 1, 2, 2.
    const src = greys(4, 2, [255, 128, 0, 0, 255, 128, 0, 0])
    const out = reds(patternDither(src, template, 1))
    // checker tile at (cx % 2, cy % 2): (1,0) paper, (1,1) ink
    expect(out).toEqual([255, 255, 0, 0, 255, 0, 0, 0])
  })

  it('stays in bounds and opaque at luma 0, 128, 255 with partial edge cells', () => {
    for (const v of [0, 128, 255]) {
      const out = patternDither(fill(7, 7, v), template, 5)
      for (let i = 0; i < out.data.length; i += 4) {
        expect([0, 255]).toContain(out.data[i])
        expect(out.data[i + 3]).toBe(255)
      }
    }
  })

  it('works with templates larger than the cell grid', () => {
    const t = decodeTemplate(greys(4, 4, new Array(16).fill(B)))
    expect(t.steps).toBe(1)
    expect(reds(patternDither(fill(3, 3, 200), t, 5)).every(v => v === 0)).toBe(true)
  })
})
