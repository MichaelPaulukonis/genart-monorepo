import { describe, it, expect } from 'vitest'
import { composite, compositeLayers, activeRows, rowMask, switchFamily, FAMILY_CHANNELS } from './composite.js'

const mask = (values) => ({ width: values.length, height: 1, data: new Uint8ClampedArray(values) })
const rgbAt = (px, i) => Array.from(px.data.slice(i * 4, i * 4 + 3))

describe('composite', () => {
  it('returns opaque pixel data of the requested size', () => {
    const out = composite([], 3, 2)
    expect(out.width).toBe(3)
    expect(out.height).toBe(2)
    expect(out.data).toBeInstanceOf(Uint8ClampedArray)
    expect(out.data.length).toBe(3 * 2 * 4)
    for (let i = 3; i < out.data.length; i += 4) expect(out.data[i]).toBe(255)
  })

  it('no layers is paper white', () => {
    const out = composite([], 2, 1)
    expect(rgbAt(out, 0)).toEqual([255, 255, 255])
    expect(rgbAt(out, 1)).toEqual([255, 255, 255])
  })

  it('opacity 0 leaves paper white', () => {
    const out = composite([{ mask: mask([255, 128]), ink: [0, 0, 0], opacity: 0 }], 2, 1)
    expect(rgbAt(out, 0)).toEqual([255, 255, 255])
    expect(rgbAt(out, 1)).toEqual([255, 255, 255])
  })

  it('mask 0 leaves paper white', () => {
    const out = composite([{ mask: mask([0]), ink: [10, 20, 30], opacity: 1 }], 1, 1)
    expect(rgbAt(out, 0)).toEqual([255, 255, 255])
  })

  it('full mask at opacity 1 is the ink', () => {
    const out = composite([{ mask: mask([255]), ink: [10, 20, 30], opacity: 1 }], 1, 1)
    expect(rgbAt(out, 0)).toEqual([10, 20, 30])
  })

  it('opacity 1 overprint is a plain multiply', () => {
    const a = [0, 174, 239]
    const b = [236, 0, 140]
    const out = composite([
      { mask: mask([255]), ink: a, opacity: 1 },
      { mask: mask([255]), ink: b, opacity: 1 }
    ], 1, 1)
    expect(rgbAt(out, 0)).toEqual(a.map((v, i) => Math.round(v * b[i] / 255)))
  })

  it('a continuous mask gives intermediate values', () => {
    const out = composite([{ mask: mask([0, 64, 128, 192, 255]), ink: [0, 0, 0], opacity: 1 }], 5, 1)
    const reds = [0, 1, 2, 3, 4].map(i => rgbAt(out, i)[0])
    expect(reds[0]).toBe(255)
    expect(reds[4]).toBe(0)
    for (let i = 1; i < reds.length; i++) expect(reds[i]).toBeLessThan(reds[i - 1])
    expect(reds[2]).toBe(Math.round(255 - 255 * 128 / 255))
  })

  it('partial opacity scales coverage', () => {
    const out = composite([{ mask: mask([255]), ink: [0, 100, 255], opacity: 0.5 }], 1, 1)
    expect(rgbAt(out, 0)).toEqual([128, 178, 255])
  })

  it('layer order does not matter', () => {
    const layers = [
      { mask: mask([255, 100, 0, 200]), ink: [0, 174, 239], opacity: 0.8 },
      { mask: mask([30, 255, 128, 200]), ink: [236, 0, 140], opacity: 1 },
      { mask: mask([90, 0, 255, 60]), ink: [255, 241, 0], opacity: 0.4 }
    ]
    const forward = composite(layers, 4, 1)
    const reversed = composite([...layers].reverse(), 4, 1)
    const shuffled = composite([layers[1], layers[2], layers[0]], 4, 1)
    expect(Array.from(reversed.data)).toEqual(Array.from(forward.data))
    expect(Array.from(shuffled.data)).toEqual(Array.from(forward.data))
  })

  it('handles 2-D masks row-major', () => {
    const m = { width: 2, height: 2, data: new Uint8ClampedArray([0, 255, 255, 0]) }
    const out = composite([{ mask: m, ink: [0, 0, 0], opacity: 1 }], 2, 2)
    expect([0, 1, 2, 3].map(i => rgbAt(out, i)[0])).toEqual([255, 0, 0, 255])
  })

  it('throws on a mask of the wrong size', () => {
    expect(() => composite([{ mask: mask([255]), ink: [0, 0, 0], opacity: 1 }], 2, 1)).toThrow()
  })
})

describe('composite rows', () => {
  const px = (...colors) => {
    const data = new Uint8ClampedArray(colors.length * 4)
    colors.forEach((c, i) => data.set([...c, 255], i * 4))
    return { width: colors.length, height: 1, data }
  }
  const rows = (...channels) => channels.map((channel) => ({ channel, ink: [0, 0, 0], opacity: 1, enabled: true }))

  it('FAMILY_CHANNELS lists cmyk and rgb channels', () => {
    expect(FAMILY_CHANNELS).toEqual({ cmyk: ['c', 'm', 'y', 'k'], rgb: ['r', 'g', 'b'] })
  })

  it('activeRows skips disabled rows and ignores row 4 in the rgb family', () => {
    const r = rows('r', 'g', 'b', 'r')
    r[1].enabled = false
    expect(activeRows({ family: 'rgb', rows: r }).map((x) => x.channel)).toEqual(['r', 'b'])
    expect(activeRows({ family: 'cmyk', rows: rows('c', 'm', 'y', 'k') })).toHaveLength(4)
  })

  it('rowMask uses continuous cmyk coverage or rgb inverse, scaled by opacity', () => {
    const src = px([0, 255, 255], [255, 255, 255], [128, 0, 0])
    expect(Array.from(rowMask(src, 'cmyk', 'c').data)).toEqual([255, 0, 0])
    expect(Array.from(rowMask(src, 'rgb', 'r').data)).toEqual([255, 0, 127])
    expect(Array.from(rowMask(src, 'rgb', 'r', 0.5).data)).toEqual([128, 0, 64])
  })

  it('rowMask throws on a channel outside the family', () => {
    expect(() => rowMask(px([0, 0, 0]), 'rgb', 'k')).toThrow()
    expect(() => rowMask(px([0, 0, 0]), 'nope', 'r')).toThrow()
  })

  it('compositeLayers builds one layer per active row with full-strength masks', () => {
    const r = rows('c', 'm', 'y', 'k')
    r[2].enabled = false
    r[0].opacity = 0.25
    const layers = compositeLayers(px([0, 255, 255]), { family: 'cmyk', rows: r })
    expect(layers).toHaveLength(3)
    expect(layers[0].opacity).toBe(0.25)
    expect(Array.from(layers[0].mask.data)).toEqual([255]) // opacity applied by composite(), not the mask
  })

  it('switchFamily resets row channels to the family order and keeps inks, opacity, enabled', () => {
    const r = rows('k', 'k', 'c', 'm')
    r[1].opacity = 0.3
    const out = switchFamily({ family: 'cmyk', rows: r }, 'rgb')
    expect(out.family).toBe('rgb')
    expect(out.rows.map((x) => x.channel)).toEqual(['r', 'g', 'b', 'm'])
    expect(out.rows[1].opacity).toBe(0.3)
    expect(r[0].channel).toBe('k') // input untouched
    expect(switchFamily(out, 'cmyk').rows.map((x) => x.channel)).toEqual(['c', 'm', 'y', 'k'])
  })
})
