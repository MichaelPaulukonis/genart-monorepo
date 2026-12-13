import { describe, it, expect } from 'vitest'
import { create, clone, luma, maskToPixels, pixelsToMask, fromImage, toImage, flattenOnWhite } from './pixels.js'

const px = (p, x, y) => Array.from(p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 4))

describe('create', () => {
  it('defaults to opaque white RGBA of length w*h*4', () => {
    const p = create(3, 2)
    expect(p.width).toBe(3)
    expect(p.height).toBe(2)
    expect(p.data).toBeInstanceOf(Uint8ClampedArray)
    expect(p.data.length).toBe(3 * 2 * 4)
    expect(Array.from(p.data).every((v) => v === 255)).toBe(true)
  })

  it('uses the given fill for every pixel', () => {
    const p = create(2, 2, [10, 20, 30, 40])
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 2; x++) expect(px(p, x, y)).toEqual([10, 20, 30, 40])
    }
  })
})

describe('clone', () => {
  it('copies dimensions and data', () => {
    const a = create(2, 1, [1, 2, 3, 4])
    const b = clone(a)
    expect(b.width).toBe(2)
    expect(b.height).toBe(1)
    expect(Array.from(b.data)).toEqual(Array.from(a.data))
  })

  it('is independent of the original', () => {
    const a = create(2, 1, [1, 2, 3, 4])
    const b = clone(a)
    b.data[0] = 99
    expect(a.data[0]).toBe(1)
    expect(b.data).not.toBe(a.data)
  })
})

describe('luma (Rec. 601)', () => {
  it('maps black to 0 and white to 255', () => {
    expect(luma(0, 0, 0)).toBe(0)
    expect(luma(255, 255, 255)).toBeCloseTo(255, 6)
  })

  it('weights primaries 0.299 / 0.587 / 0.114', () => {
    expect(luma(255, 0, 0)).toBeCloseTo(76.245, 6)
    expect(luma(0, 255, 0)).toBeCloseTo(149.685, 6)
    expect(luma(0, 0, 255)).toBeCloseTo(29.07, 6)
    expect(luma(100, 150, 200)).toBeCloseTo(0.299 * 100 + 0.587 * 150 + 0.114 * 200, 6)
  })
})

describe('maskToPixels', () => {
  const mask = (w, h, values) => ({ width: w, height: h, data: Uint8ClampedArray.from(values) })

  it('255 coverage is ink, 0 is paper (white), alpha opaque', () => {
    const p = maskToPixels(mask(2, 1, [255, 0]), [255, 72, 176])
    expect(p.width).toBe(2)
    expect(p.height).toBe(1)
    expect(p.data.length).toBe(2 * 4)
    expect(px(p, 0, 0)).toEqual([255, 72, 176, 255])
    expect(px(p, 1, 0)).toEqual([255, 255, 255, 255])
  })

  it('defaults to black ink and lerps by coverage', () => {
    const p = maskToPixels(mask(1, 1, [128]))
    const v = Math.round(255 - 255 * 128 / 255)
    expect(px(p, 0, 0)).toEqual([v, v, v, 255])
  })
})

describe('pixelsToMask', () => {
  it('is 255 - luma: black = full ink, white = paper', () => {
    const p = create(2, 1)
    p.data.set([0, 0, 0, 255], 0)
    const m = pixelsToMask(p)
    expect(m.width).toBe(2)
    expect(m.height).toBe(1)
    expect(m.data).toBeInstanceOf(Uint8ClampedArray)
    expect(m.data.length).toBe(2)
    expect(m.data[0]).toBe(255)
    expect(m.data[1]).toBe(0)
  })

  it('round-trips a mask through black-ink pixels', () => {
    const values = [0, 1, 64, 127, 128, 200, 254, 255]
    const m = { width: 4, height: 2, data: Uint8ClampedArray.from(values) }
    const back = pixelsToMask(maskToPixels(m))
    expect(Array.from(back.data)).toEqual(values)
  })
})

describe('p5 boundary', () => {
  // Minimal stand-in for p5.Image: width/height/pixels + loadPixels/updatePixels.
  const fakeImage = (w, h) => ({
    width: w,
    height: h,
    pixels: new Uint8ClampedArray(w * h * 4),
    loadPixels () {},
    updatePixels () { this.updated = true }
  })
  const fakeP5 = () => ({ createImage: (w, h) => fakeImage(w, h) })

  it('fromImage copies pixels out of a p5 image', () => {
    const img = fakeImage(1, 1)
    img.pixels.set([1, 2, 3, 4])
    const p = fromImage(img)
    expect(p.width).toBe(1)
    expect(p.height).toBe(1)
    expect(Array.from(p.data)).toEqual([1, 2, 3, 4])
    img.pixels[0] = 9
    expect(p.data[0]).toBe(1)
  })

  it('toImage writes pixels into a new image', () => {
    const p = create(2, 1, [5, 6, 7, 8])
    const img = toImage(fakeP5(), p)
    expect(img.width).toBe(2)
    expect(Array.from(img.pixels)).toEqual([5, 6, 7, 8, 5, 6, 7, 8])
    expect(img.updated).toBe(true)
  })

  it('toImage reuses `reuse` when dimensions match, else makes a new one', () => {
    const p = create(2, 1, [5, 6, 7, 8])
    const same = fakeImage(2, 1)
    expect(toImage(fakeP5(), p, same)).toBe(same)
    const other = fakeImage(3, 1)
    const made = toImage(fakeP5(), p, other)
    expect(made).not.toBe(other)
    expect(made.width).toBe(2)
  })
})

describe('flattenOnWhite', () => {
  it('composites over white and makes every pixel opaque', () => {
    const p = create(4, 1)
    p.data.set([0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 128, 200, 100, 50, 51])
    const out = flattenOnWhite(p)
    expect(px(out, 0, 0)).toEqual([255, 255, 255, 255]) // transparent black -> paper
    expect(px(out, 1, 0)).toEqual([0, 0, 0, 255]) // opaque unchanged
    expect(px(out, 2, 0)).toEqual([127, 127, 127, 255]) // half black over white
    // 200*0.2 + 255*0.8 = 244, 100*0.2 + 204 = 224, 50*0.2 + 204 = 214
    expect(px(out, 3, 0)).toEqual([244, 224, 214, 255])
  })

  it('returns a new buffer, leaving the input untouched', () => {
    const p = create(1, 1, [0, 0, 0, 0])
    const out = flattenOnWhite(p)
    expect(out.data).not.toBe(p.data)
    expect(px(p, 0, 0)).toEqual([0, 0, 0, 0])
    expect([out.width, out.height]).toEqual([1, 1])
  })
})
