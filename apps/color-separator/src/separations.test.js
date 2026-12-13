import { describe, it, expect } from 'vitest'
import { create } from './pixels.js'
import {
  rgbChannel, cmykCoverage, rgbMask, threshold, singleColor, targetColor, rgb2lab, deltaE
} from './separations.js'

// Build a 1-row image from a list of [r,g,b] or [r,g,b,a] pixels.
const row = (...colors) => {
  const p = create(colors.length, 1)
  colors.forEach((c, i) => p.data.set(c.length === 4 ? c : [...c, 255], i * 4))
  return p
}
const pixel = (p, i) => Array.from(p.data.slice(i * 4, i * 4 + 4))
const mask = (...values) => ({ width: values.length, height: 1, data: Uint8ClampedArray.from(values) })

const WHITE = [255, 255, 255]
const BLACK = [0, 0, 0]
const CYAN = [0, 255, 255]
const MAGENTA = [255, 0, 255]
const YELLOW = [255, 255, 0]
const GREY = [128, 128, 128]

describe('cmykCoverage', () => {
  it('returns a one-byte-per-pixel mask of the same size', () => {
    const m = cmykCoverage(create(3, 2), 'c')
    expect(m.width).toBe(3)
    expect(m.height).toBe(2)
    expect(m.data).toBeInstanceOf(Uint8ClampedArray)
    expect(m.data.length).toBe(6)
  })

  it('white has zero coverage in every channel', () => {
    for (const ch of ['c', 'm', 'y', 'k']) expect(Array.from(cmykCoverage(row(WHITE), ch).data)).toEqual([0])
  })

  it('pure cyan, magenta, yellow land only in their own channel', () => {
    const img = row(CYAN, MAGENTA, YELLOW)
    expect(Array.from(cmykCoverage(img, 'c').data)).toEqual([255, 0, 0])
    expect(Array.from(cmykCoverage(img, 'm').data)).toEqual([0, 255, 0])
    expect(Array.from(cmykCoverage(img, 'y').data)).toEqual([0, 0, 255])
    expect(Array.from(cmykCoverage(img, 'k').data)).toEqual([0, 0, 0])
  })

  it('black is K 255 and CMY 0 (no NaN, no legacy special case)', () => {
    const img = row(BLACK)
    expect(Array.from(cmykCoverage(img, 'k').data)).toEqual([255])
    for (const ch of ['c', 'm', 'y']) expect(Array.from(cmykCoverage(img, ch).data)).toEqual([0])
  })

  it('mid-grey gives continuous K and no CMY', () => {
    const img = row(GREY)
    expect(cmykCoverage(img, 'k').data[0]).toBe(127)
    for (const ch of ['c', 'm', 'y']) expect(cmykCoverage(img, ch).data[0]).toBe(0)
  })

  it('treats transparent pixels as paper', () => {
    expect(Array.from(cmykCoverage(row([0, 0, 0, 0]), 'k').data)).toEqual([0])
  })
})

describe('threshold', () => {
  it('snaps to 0/255 with >= t as ink', () => {
    const out = threshold(mask(0, 79, 80, 81, 255), 80)
    expect(Array.from(out.data)).toEqual([0, 0, 255, 255, 255])
  })

  it('returns a new mask and leaves the input alone', () => {
    const m = mask(10, 200)
    const out = threshold(m, 100)
    expect(out).not.toBe(m)
    expect(Array.from(m.data)).toEqual([10, 200])
    expect(out.width).toBe(2)
    expect(out.height).toBe(1)
  })
})

describe('rgbMask', () => {
  it('is 255 - channel value', () => {
    const img = row([10, 20, 30])
    expect(Array.from(rgbMask(img, 'r').data)).toEqual([245])
    expect(Array.from(rgbMask(img, 'g').data)).toEqual([235])
    expect(Array.from(rgbMask(img, 'b').data)).toEqual([225])
  })

  it('polarity matches cmykCoverage (white = paper, complementary ink = full)', () => {
    const img = row(WHITE, CYAN, MAGENTA, YELLOW)
    expect(Array.from(rgbMask(img, 'r').data)).toEqual(Array.from(cmykCoverage(img, 'c').data))
    expect(Array.from(rgbMask(img, 'g').data)).toEqual(Array.from(cmykCoverage(img, 'm').data))
    expect(Array.from(rgbMask(img, 'b').data)).toEqual(Array.from(cmykCoverage(img, 'y').data))
  })

  it('treats transparent pixels as paper', () => {
    expect(Array.from(rgbMask(row([0, 0, 0, 0]), 'r').data)).toEqual([0])
  })
})

describe('rgbChannel (legacy complementary-split display)', () => {
  const img = row([10, 20, 30, 200])

  it('r shows the green channel on a magenta split', () => {
    expect(pixel(rgbChannel(img, 'r'), 0)).toEqual([255, 20, 255, 200])
  })

  it('g shows the blue channel on a yellow split', () => {
    expect(pixel(rgbChannel(img, 'g'), 0)).toEqual([255, 255, 30, 200])
  })

  it('b shows the red channel on a cyan split', () => {
    expect(pixel(rgbChannel(img, 'b'), 0)).toEqual([10, 255, 255, 200])
  })

  it('returns new pixels of the same size', () => {
    const out = rgbChannel(img, 'r')
    expect(out).not.toBe(img)
    expect(out.data.length).toBe(img.data.length)
    expect(pixel(img, 0)).toEqual([10, 20, 30, 200])
  })
})

describe('singleColor', () => {
  const INK = [255, 72, 176]
  // each pixel is dark (< 80) in exactly one channel
  const img = row([10, 200, 200, 255], [200, 10, 200, 128], [200, 200, 10, 64])

  it('uses the named channel (legacy [b,r,g] offset bug fixed)', () => {
    expect(pixel(singleColor(img, 'r', INK), 0)).toEqual([...INK, 255])
    expect(pixel(singleColor(img, 'r', INK), 1)).toEqual([255, 255, 255, 128])
    expect(pixel(singleColor(img, 'g', INK), 1)).toEqual([...INK, 128])
    expect(pixel(singleColor(img, 'g', INK), 0)).toEqual([255, 255, 255, 255])
    expect(pixel(singleColor(img, 'b', INK), 2)).toEqual([...INK, 64])
    expect(pixel(singleColor(img, 'b', INK), 0)).toEqual([255, 255, 255, 255])
  })

  it('channel value < threshold is ink, >= threshold is paper (default 80)', () => {
    const edge = row([79, 0, 0], [80, 0, 0])
    expect(pixel(singleColor(edge, 'r', INK), 0)).toEqual([...INK, 255])
    expect(pixel(singleColor(edge, 'r', INK), 1)).toEqual([255, 255, 255, 255])
    expect(pixel(singleColor(edge, 'r', INK, 100), 1)).toEqual([...INK, 255])
  })
})

describe('rgb2lab / deltaE', () => {
  it('white is L 100, black is L 0, neutral a/b ~ 0', () => {
    const w = rgb2lab(WHITE)
    expect(w[0]).toBeCloseTo(100, 1)
    expect(w[1]).toBeCloseTo(0, 1)
    expect(w[2]).toBeCloseTo(0, 1)
    expect(rgb2lab(BLACK)[0]).toBeCloseTo(0, 5)
  })

  it('identical colours are 0 apart; black/white ~ 100', () => {
    expect(deltaE([3, 23, 6], [3, 23, 6])).toBe(0)
    expect(deltaE(BLACK, WHITE)).toBeCloseTo(100, 0)
  })
})

describe('targetColor', () => {
  const TARGET = [3, 23, 6]
  const img = row([3, 23, 6, 255], [5, 25, 8, 200], [250, 250, 250, 255], [255, 0, 0, 100])

  it('keeps pixels near the target and whites out the rest', () => {
    const out = targetColor(img, TARGET, 80)
    expect(pixel(out, 0)).toEqual([3, 23, 6, 255])
    expect(pixel(out, 1)).toEqual([5, 25, 8, 200])
    expect(pixel(out, 2)).toEqual([255, 255, 255, 255])
    expect(pixel(out, 3)).toEqual([255, 255, 255, 100])
  })

  it('threshold is deltaE mapped 0..100 -> 0..255; distance at or past it is dropped', () => {
    // black vs white deltaE ~100 -> ~255: only a threshold above that keeps it
    const bw = row(WHITE)
    expect(pixel(targetColor(bw, BLACK, 250), 0)).toEqual([255, 255, 255, 255])
    const grey = row(GREY)
    expect(pixel(targetColor(grey, BLACK, 255), 0)).toEqual([128, 128, 128, 255])
    // exact match (distance 0) is dropped only at threshold 0
    expect(pixel(targetColor(row([1, 2, 3]), [1, 2, 3], 0), 0)).toEqual([255, 255, 255, 255])
  })

  it('does not mutate the input', () => {
    targetColor(img, TARGET, 80)
    expect(pixel(img, 2)).toEqual([250, 250, 250, 255])
  })
})
