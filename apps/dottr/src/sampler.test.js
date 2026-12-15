import { describe, it, expect } from 'vitest'
import { sampleCell } from './sampler.js'

// Build a flat RGBA array (alpha 255) from a per-pixel colour function.
const makePixels = (width, height, colourAt) => {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = colourAt(x, y)
      const i = (y * width + x) * 4
      pixels[i] = r
      pixels[i + 1] = g
      pixels[i + 2] = b
      pixels[i + 3] = 255
    }
  }
  return pixels
}

const solid = (rgb) => () => rgb
const BLACK = [0, 0, 0]

describe('sampleCell', () => {
  describe('centre', () => {
    it('returns the pixel at the cell centre, not the top-left corner', () => {
      // 4x4 cell, centre at (2, 2)
      const px = makePixels(4, 4, (x, y) => (x === 2 && y === 2 ? [10, 20, 30] : [200, 200, 200]))
      expect(sampleCell(px, 4, 4, 0, 0, 4, 'centre')).toEqual([10, 20, 30])
    })

    it('floors a fractional centre for odd cell sizes', () => {
      // 3x3 cell, centre at (1.5, 1.5) -> pixel (1, 1)
      const px = makePixels(3, 3, (x, y) => (x === 1 && y === 1 ? [1, 2, 3] : [9, 9, 9]))
      expect(sampleCell(px, 3, 3, 0, 0, 3, 'centre')).toEqual([1, 2, 3])
    })

    it('offsets by srcX/srcY for non-origin cells', () => {
      // 8x4 image, second cell (srcX 4) centre at (6, 2)
      const px = makePixels(8, 4, (x, y) => (x === 6 && y === 2 ? [7, 8, 9] : [0, 0, 0]))
      expect(sampleCell(px, 8, 4, 4, 0, 4, 'centre')).toEqual([7, 8, 9])
    })

    it('clamps a centre that lies outside the image to the nearest edge pixel', () => {
      // 4x4 image, cell at (4, 4) size 4 -> centre (6, 6) clamps to (3, 3)
      const px = makePixels(4, 4, (x, y) => (x === 3 && y === 3 ? [5, 6, 7] : [0, 0, 0]))
      expect(sampleCell(px, 4, 4, 4, 4, 4, 'centre')).toEqual([5, 6, 7])
    })
  })

  describe('average (RMS, sighack)', () => {
    it('returns the colour unchanged on a solid cell', () => {
      const px = makePixels(6, 6, solid([40, 80, 120]))
      const [r, g, b] = sampleCell(px, 6, 6, 0, 0, 6, 'average')
      expect(r).toBeCloseTo(40)
      expect(g).toBeCloseTo(80)
      expect(b).toBeCloseTo(120)
    })

    it('uses root-mean-square per channel, not the arithmetic mean', () => {
      // 2x2 cell: half 0, half 200 -> mean 100, RMS sqrt(20000) ~ 141.42
      const px = makePixels(2, 2, (x) => (x === 0 ? [0, 0, 0] : [200, 100, 0]))
      const [r, g, b] = sampleCell(px, 2, 2, 0, 0, 2, 'average')
      expect(r).toBeCloseTo(Math.sqrt((200 * 200) / 2))
      expect(g).toBeCloseTo(Math.sqrt((100 * 100) / 2))
      expect(b).toBeCloseTo(0)
    })

    it('ignores pixels in the cell corners outside the inscribed circle', () => {
      // 6x6 cell, r = 3: corner pixel (0, 0) centre is at distance ~3.54 > 3
      const px = makePixels(6, 6, (x, y) => (x === 0 && y === 0 ? [255, 255, 255] : [0, 0, 0]))
      expect(sampleCell(px, 6, 6, 0, 0, 6, 'average')).toEqual([0, 0, 0])
    })

    it('skips out-of-bounds pixels on an edge cell', () => {
      // 5x5 image, last cell (4, 4) size 2 only has one in-bounds pixel
      const px = makePixels(5, 5, (x, y) => (x === 4 && y === 4 ? [90, 60, 30] : [0, 0, 0]))
      const [r, g, b] = sampleCell(px, 5, 5, 4, 4, 2, 'average')
      expect(r).toBeCloseTo(90)
      expect(g).toBeCloseTo(60)
      expect(b).toBeCloseTo(30)
    })
  })

  describe('brightest', () => {
    it('returns the pixel with the highest Rec.601 luma inside the circle', () => {
      // pure green (luma 149.7) beats pure red (76.2) and pure blue (29.1)
      const px = makePixels(4, 4, (x, y) => {
        if (x === 1 && y === 1) return [255, 0, 0]
        if (x === 2 && y === 2) return [0, 255, 0]
        if (x === 2 && y === 1) return [0, 0, 255]
        return [0, 0, 0]
      })
      expect(sampleCell(px, 4, 4, 0, 0, 4, 'brightest')).toEqual([0, 255, 0])
    })

    it('uses luma, not HSB max-channel brightness', () => {
      // both have max channel 255; luma: blue 29.1 vs grey 128
      const px = makePixels(2, 2, (x) => (x === 0 ? [0, 0, 255] : [128, 128, 128]))
      expect(sampleCell(px, 2, 2, 0, 0, 2, 'brightest')).toEqual([128, 128, 128])
    })

    it('ignores a brighter pixel in a corner outside the circle', () => {
      const px = makePixels(6, 6, (x, y) => {
        if (x === 0 && y === 0) return [255, 255, 255]
        if (x === 3 && y === 3) return [50, 50, 50]
        return [0, 0, 0]
      })
      expect(sampleCell(px, 6, 6, 0, 0, 6, 'brightest')).toEqual([50, 50, 50])
    })

    it('returns black for an all-black cell', () => {
      const px = makePixels(4, 4, solid(BLACK))
      expect(sampleCell(px, 4, 4, 0, 0, 4, 'brightest')).toEqual([0, 0, 0])
    })

    it('only considers in-bounds pixels on the last row/col', () => {
      const px = makePixels(5, 5, (x, y) => (x === 4 && y === 4 ? [10, 20, 30] : [0, 0, 0]))
      expect(sampleCell(px, 5, 5, 4, 4, 2, 'brightest')).toEqual([10, 20, 30])
    })
  })

  describe('darkest', () => {
    it('returns the pixel with the lowest Rec.601 luma inside the circle', () => {
      // pure blue (luma 29.1) beats pure red (76.2) and pure green (149.7)
      const px = makePixels(4, 4, (x, y) => {
        if (x === 1 && y === 1) return [255, 0, 0]
        if (x === 2 && y === 2) return [0, 255, 0]
        if (x === 2 && y === 1) return [0, 0, 255]
        return [255, 255, 255]
      })
      expect(sampleCell(px, 4, 4, 0, 0, 4, 'darkest')).toEqual([0, 0, 255])
    })

    it('uses luma, not min-channel darkness', () => {
      // blue has min channel 0 but luma 29.1 beats grey 40
      const px = makePixels(2, 2, (x) => (x === 0 ? [0, 0, 255] : [40, 40, 40]))
      expect(sampleCell(px, 2, 2, 0, 0, 2, 'darkest')).toEqual([0, 0, 255])
    })

    it('ignores a darker pixel in a corner outside the circle', () => {
      const px = makePixels(6, 6, (x, y) => {
        if (x === 0 && y === 0) return [0, 0, 0]
        if (x === 2 && y === 3) return [50, 50, 50]
        return [255, 255, 255]
      })
      expect(sampleCell(px, 6, 6, 0, 0, 6, 'darkest')).toEqual([50, 50, 50])
    })

    it('returns white for an all-white cell', () => {
      const px = makePixels(4, 4, solid([255, 255, 255]))
      expect(sampleCell(px, 4, 4, 0, 0, 4, 'darkest')).toEqual([255, 255, 255])
    })
  })

  describe('cellSize === 1', () => {
    const px = makePixels(3, 3, (x, y) => [x * 10, y * 10, 99])

    for (const mode of ['centre', 'average', 'brightest', 'darkest']) {
      it(`${mode} returns the single pixel`, () => {
        const [r, g, b] = sampleCell(px, 3, 3, 2, 1, 1, mode)
        expect(r).toBeCloseTo(20)
        expect(g).toBeCloseTo(10)
        expect(b).toBeCloseTo(99)
      })
    }
  })

  describe('fallback to centre', () => {
    // Cell entirely outside the image: no in-bounds pixel in the circle,
    // so average/brightest/darkest fall back to the (clamped) centre pixel.
    const px = makePixels(4, 4, (x, y) => (x === 3 && y === 3 ? [11, 22, 33] : [0, 0, 0]))

    for (const mode of ['average', 'brightest', 'darkest']) {
      it(`${mode} falls back to the clamped centre pixel`, () => {
        expect(sampleCell(px, 4, 4, 8, 8, 4, mode)).toEqual([11, 22, 33])
      })
    }
  })

  describe('last row/col of a real grid', () => {
    it('samples the bottom-right cell without reading past the array', () => {
      // 10x10 image, cellSize 5: last cell at (5, 5)
      const px = makePixels(10, 10, (x, y) => (x >= 5 && y >= 5 ? [70, 70, 70] : [0, 0, 0]))
      for (const mode of ['centre', 'average', 'brightest', 'darkest']) {
        const [r, g, b] = sampleCell(px, 10, 10, 5, 5, 5, mode)
        expect(r).toBeCloseTo(70)
        expect(g).toBeCloseTo(70)
        expect(b).toBeCloseTo(70)
      }
    })
  })

  it('accepts a plain array as well as a typed array', () => {
    const px = Array.from(makePixels(2, 2, solid([1, 2, 3])))
    expect(sampleCell(px, 2, 2, 0, 0, 2, 'centre')).toEqual([1, 2, 3])
  })
})
