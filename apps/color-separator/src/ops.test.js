import { describe, it, expect } from 'vitest'
import { createOps, CMYK_INKS } from './ops.js'
import { create } from './pixels.js'
import { replay } from './oplog.js'

const row = (...colors) => {
  const p = create(colors.length, 1)
  colors.forEach((c, i) => p.data.set([...c, 255], i * 4))
  return p
}
const pixel = (p, i) => Array.from(p.data.slice(i * 4, i * 4 + 3))

// 2x4 template (tile 2, steps 2): first tile paper, second all ink.
const template = { tile: 2, steps: 2, data: Uint8ClampedArray.from([0, 0, 0, 0, 255, 255, 255, 255]) }

describe('createOps', () => {
  const ops = createOps({ '4x36.png': template })

  it('has a function for every op except halftone', () => {
    for (const op of ['rgb', 'cmyk', 'original', 'single', 'target', 'composite', 'dither', 'patternDither']) {
      expect(typeof ops[op]).toBe('function')
    }
    expect(ops.halftone).toBeUndefined()
  })

  it('cmyk thresholds the inverse (legacy look) and inks in the channel colour', () => {
    // pure cyan: C coverage 255 -> ink; white: 0 -> paper
    const out = ops.cmyk(row([0, 255, 255], [255, 255, 255]), { channel: 'c', threshold: 80 })
    expect(pixel(out, 0)).toEqual(CMYK_INKS.c)
    expect(pixel(out, 1)).toEqual([255, 255, 255])
  })

  it('cmyk inks only where coverage >= 255 - threshold', () => {
    // grey 128: K coverage ~127, below 255 - 80 = 175 -> paper; at threshold 200 (cut 55) -> ink
    const grey = row([128, 128, 128])
    expect(pixel(ops.cmyk(grey, { channel: 'k', threshold: 80 }), 0)).toEqual([255, 255, 255])
    expect(pixel(ops.cmyk(grey, { channel: 'k', threshold: 200 }), 0)).toEqual(CMYK_INKS.k)
  })

  it('original returns an independent copy', () => {
    const src = row([10, 20, 30])
    const out = ops.original(src, {})
    expect(out.data).not.toBe(src.data)
    expect(pixel(out, 0)).toEqual([10, 20, 30])
  })

  it('single uses channel, ink and threshold', () => {
    const out = ops.single(row([0, 0, 0], [255, 255, 255]), { channel: 'b', ink: [1, 2, 3], threshold: 80 })
    expect(pixel(out, 0)).toEqual([1, 2, 3])
    expect(pixel(out, 1)).toEqual([255, 255, 255])
  })

  it('target keeps colours near the target', () => {
    const out = ops.target(row([3, 23, 6], [255, 255, 255]), { target: [3, 23, 6], threshold: 80 })
    expect(pixel(out, 0)).toEqual([3, 23, 6])
    expect(pixel(out, 1)).toEqual([255, 255, 255])
  })

  it('dither uses type and threshold', () => {
    const out = ops.dither(row([100, 100, 100]), { type: 'none', threshold: 80 })
    expect(pixel(out, 0)).toEqual([255, 255, 255])
  })

  it('patternDither looks the template up by name and throws for an unloaded one', () => {
    const out = ops.patternDither(row([0, 0, 0]), { template: '4x36.png' })
    expect(pixel(out, 0)).toEqual([0, 0, 0])
    expect(() => ops.patternDither(row([0, 0, 0]), { template: 'missing.png' })).toThrow(/missing\.png/)
  })

  it('works with replay', () => {
    const chain = [{ op: 'cmyk', settings: { channel: 'k', threshold: 80 } }, { op: 'dither', settings: { type: 'none', threshold: 80 } }]
    const { pixels, halftone } = replay(row([0, 0, 0]), chain, ops)
    expect(halftone).toBeNull()
    expect(pixel(pixels, 0)).toEqual([0, 0, 0])
  })

  it('composite multiplies the enabled rows over white', () => {
    const rows = [
      { channel: 'c', ink: [0, 255, 255], opacity: 1, enabled: true },
      { channel: 'm', ink: [255, 0, 255], opacity: 1, enabled: true },
      { channel: 'y', ink: [255, 255, 0], opacity: 1, enabled: false },
      { channel: 'k', ink: [0, 0, 0], opacity: 1, enabled: true }
    ]
    // pure blue = full C + full M -> cyan x magenta = blue; white -> paper
    const out = ops.composite(row([0, 0, 255], [255, 255, 255]), { family: 'cmyk', rows })
    expect(pixel(out, 0)).toEqual([0, 0, 255])
    expect(pixel(out, 1)).toEqual([255, 255, 255])
  })
})
