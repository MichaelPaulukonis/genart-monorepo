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

  describe('percentile', () => {
    const luma = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b

    // 2x2 cell (all 4 pixels inside the circle), greys 10/20/30/40 in shuffled order
    const ramp4 = makePixels(2, 2, (x, y) => {
      const v = [30, 10, 40, 20][y * 2 + x]
      return [v, v, v]
    })

    it('picks rank 0 / middle / last at p0 / p50 / p100', () => {
      expect(sampleCell(ramp4, 2, 2, 0, 0, 2, 'percentile', 0)).toEqual([10, 10, 10])
      // k = round(0.5 * 3) = 2 -> third darkest
      expect(sampleCell(ramp4, 2, 2, 0, 0, 2, 'percentile', 50)).toEqual([30, 30, 30])
      expect(sampleCell(ramp4, 2, 2, 0, 0, 2, 'percentile', 100)).toEqual([40, 40, 40])
    })

    it('ranks a larger horizontal grey ramp', () => {
      // 5x1 image of greys 0..200; cell (0, -2) size 5 has centre (2.5, 0.5),
      // so the only in-bounds row is row 0 and all 5 pixels lie within r = 2.5
      const px = makePixels(5, 1, (x) => [x * 50, x * 50, x * 50])
      expect(sampleCell(px, 5, 1, 0, -2, 5, 'percentile', 0)).toEqual([0, 0, 0])
      expect(sampleCell(px, 5, 1, 0, -2, 5, 'percentile', 25)).toEqual([50, 50, 50])
      expect(sampleCell(px, 5, 1, 0, -2, 5, 'percentile', 50)).toEqual([100, 100, 100])
      expect(sampleCell(px, 5, 1, 0, -2, 5, 'percentile', 75)).toEqual([150, 150, 150])
      expect(sampleCell(px, 5, 1, 0, -2, 5, 'percentile', 100)).toEqual([200, 200, 200])
    })

    it('p0 / p100 match darkest / brightest luma within 1', () => {
      const px = makePixels(8, 8, (x, y) => [(x * 37 + y * 11) % 256, (x * 13 + y * 59) % 256, (x * 71 + y * 7) % 256])
      const p0 = sampleCell(px, 8, 8, 0, 0, 8, 'percentile', 0)
      const p100 = sampleCell(px, 8, 8, 0, 0, 8, 'percentile', 100)
      expect(Math.abs(luma(p0) - luma(sampleCell(px, 8, 8, 0, 0, 8, 'darkest')))).toBeLessThanOrEqual(1)
      expect(Math.abs(luma(p100) - luma(sampleCell(px, 8, 8, 0, 0, 8, 'brightest')))).toBeLessThanOrEqual(1)
    })

    it('counts tied luma bins cumulatively', () => {
      // 4 pixels: three at 50, one at 200 -> ranks 0..2 are 50, rank 3 is 200
      const px = makePixels(2, 2, (x, y) => (x === 1 && y === 1 ? [200, 200, 200] : [50, 50, 50]))
      expect(sampleCell(px, 2, 2, 0, 0, 2, 'percentile', 0)).toEqual([50, 50, 50])
      expect(sampleCell(px, 2, 2, 0, 0, 2, 'percentile', 60)).toEqual([50, 50, 50]) // k = 2
      expect(sampleCell(px, 2, 2, 0, 0, 2, 'percentile', 90)).toEqual([200, 200, 200]) // k = 3
    })

    it('never returns an empty bin at p0 / p100 when bins 0 and 255 are empty', () => {
      const px = makePixels(2, 2, (x) => (x === 0 ? [90, 90, 90] : [160, 160, 160]))
      expect(sampleCell(px, 2, 2, 0, 0, 2, 'percentile', 0)).toEqual([90, 90, 90])
      expect(sampleCell(px, 2, 2, 0, 0, 2, 'percentile', 100)).toEqual([160, 160, 160])
    })

    it('resets counts between consecutive calls on different cells', () => {
      // left cell all dark, right cell all light: a stale count would leak the dark bin
      const px = makePixels(4, 2, (x) => (x < 2 ? [5, 5, 5] : [250, 250, 250]))
      expect(sampleCell(px, 4, 2, 0, 0, 2, 'percentile', 0)).toEqual([5, 5, 5])
      expect(sampleCell(px, 4, 2, 2, 0, 2, 'percentile', 0)).toEqual([250, 250, 250])
      expect(sampleCell(px, 4, 2, 0, 0, 2, 'percentile', 100)).toEqual([5, 5, 5])
    })

    it('treats NaN / non-finite pct as 50 and clamps out-of-range pct', () => {
      expect(sampleCell(ramp4, 2, 2, 0, 0, 2, 'percentile', NaN)).toEqual([30, 30, 30])
      expect(sampleCell(ramp4, 2, 2, 0, 0, 2, 'percentile', Infinity)).toEqual([30, 30, 30])
      expect(sampleCell(ramp4, 2, 2, 0, 0, 2, 'percentile', -50)).toEqual([10, 10, 10])
      expect(sampleCell(ramp4, 2, 2, 0, 0, 2, 'percentile', 500)).toEqual([40, 40, 40])
    })

    it('defaults pct to 50 when omitted', () => {
      expect(sampleCell(ramp4, 2, 2, 0, 0, 2, 'percentile')).toEqual([30, 30, 30])
    })

    it('handles plain-array pixel values over 255 without reading out of bounds', () => {
      const px = [1000, 1000, 1000, 255, 400, 0, 0, 255, 0, 0, 0, 255, 10, 10, 10, 255]
      for (const pct of [0, 50, 100, NaN, -1, 101]) {
        const rgb = sampleCell(px, 2, 2, 0, 0, 2, 'percentile', pct)
        expect(rgb).toHaveLength(3)
        rgb.forEach((v) => expect(Number.isFinite(v)).toBe(true))
        const cellPixels = [[1000, 1000, 1000], [400, 0, 0], [0, 0, 0], [10, 10, 10]]
        expect(cellPixels).toContainEqual(rgb)
      }
      expect(sampleCell(px, 2, 2, 0, 0, 2, 'percentile', 100)).toEqual([1000, 1000, 1000])
    })

    it('always returns a real pixel from inside the cell circle', () => {
      const px = makePixels(6, 6, (x, y) => [(x * 40 + y * 3) % 256, (y * 45) % 256, (x * y * 9) % 256])
      const inCircle = []
      for (let y = 0; y < 6; y++) {
        for (let x = 0; x < 6; x++) {
          const dx = x + 0.5 - 3
          const dy = y + 0.5 - 3
          if (dx * dx + dy * dy <= 9) {
            const i = (y * 6 + x) * 4
            inCircle.push([px[i], px[i + 1], px[i + 2]])
          }
        }
      }
      for (let pct = 0; pct <= 100; pct += 5) {
        expect(inCircle).toContainEqual(sampleCell(px, 6, 6, 0, 0, 6, 'percentile', pct))
      }
    })
  })

  describe('cellSize === 1', () => {
    const px = makePixels(3, 3, (x, y) => [x * 10, y * 10, 99])

    for (const mode of ['centre', 'average', 'brightest', 'darkest', 'percentile']) {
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

    for (const mode of ['average', 'brightest', 'darkest', 'percentile']) {
      it(`${mode} falls back to the clamped centre pixel`, () => {
        expect(sampleCell(px, 4, 4, 8, 8, 4, mode)).toEqual([11, 22, 33])
      })
    }
  })

  describe('last row/col of a real grid', () => {
    it('samples the bottom-right cell without reading past the array', () => {
      // 10x10 image, cellSize 5: last cell at (5, 5)
      const px = makePixels(10, 10, (x, y) => (x >= 5 && y >= 5 ? [70, 70, 70] : [0, 0, 0]))
      for (const mode of ['centre', 'average', 'brightest', 'darkest', 'percentile']) {
        const [r, g, b] = sampleCell(px, 10, 10, 5, 5, 5, mode)
        expect(r).toBeCloseTo(70)
        expect(g).toBeCloseTo(70)
        expect(b).toBeCloseTo(70)
      }
    })
  })

  describe('region', () => {
    const AREA_MODES = ['average', 'brightest', 'darkest', 'percentile']
    const WHITE = [255, 255, 255]
    const inDisc = (x, y, size) => {
      const r = size / 2
      const dx = x + 0.5 - r
      const dy = y + 0.5 - r
      return dx * dx + dy * dy <= r * r
    }

    for (const size of [7, 8]) {
      it(`disc and corners partition a ${size}x${size} cell exactly`, () => {
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const px = makePixels(size, size, (u, v) => (u === x && v === y ? WHITE : BLACK))
            const discSees = sampleCell(px, size, size, 0, 0, size, 'brightest', 50, 'disc')[0] === 255
            const cornersSee = sampleCell(px, size, size, 0, 0, size, 'brightest', 50, 'corners')[0] === 255
            expect(discSees !== cornersSee).toBe(true)
            expect(discSees).toBe(inDisc(x, y, size))
          }
        }
      })
    }

    describe('white disc on black corners (10x10)', () => {
      const px = makePixels(10, 10, (x, y) => (inDisc(x, y, 10) ? WHITE : BLACK))

      for (const mode of AREA_MODES) {
        it(`${mode}: disc is white, corners are black`, () => {
          const disc = sampleCell(px, 10, 10, 0, 0, 10, mode, 50, 'disc')
          const corners = sampleCell(px, 10, 10, 0, 0, 10, mode, 50, 'corners')
          disc.forEach((v) => expect(v).toBeCloseTo(255))
          corners.forEach((v) => expect(v).toBeCloseTo(0))
        })
      }
    })

    it('brightest over corners ignores a brighter disc pixel', () => {
      const px = makePixels(6, 6, (x, y) => {
        if (x === 3 && y === 3) return WHITE
        if (x === 0 && y === 0) return [50, 50, 50]
        return BLACK
      })
      expect(sampleCell(px, 6, 6, 0, 0, 6, 'brightest', 50, 'corners')).toEqual([50, 50, 50])
    })

    it('darkest over corners ignores a darker disc pixel', () => {
      const px = makePixels(6, 6, (x, y) => {
        if (x === 3 && y === 3) return BLACK
        if (x === 5 && y === 0) return [50, 50, 50]
        return WHITE
      })
      expect(sampleCell(px, 6, 6, 0, 0, 6, 'darkest', 50, 'corners')).toEqual([50, 50, 50])
    })

    it('percentile over corners ranks only corner pixels', () => {
      // 4x4 cell: corners are exactly (0,0) (3,0) (0,3) (3,3); greys 10/20/30/40, disc white
      const cornerGrey = { '0,0': 30, '3,0': 10, '0,3': 40, '3,3': 20 }
      const px = makePixels(4, 4, (x, y) => {
        const v = cornerGrey[`${x},${y}`]
        return v === undefined ? WHITE : [v, v, v]
      })
      expect(sampleCell(px, 4, 4, 0, 0, 4, 'percentile', 0, 'corners')).toEqual([10, 10, 10])
      expect(sampleCell(px, 4, 4, 0, 0, 4, 'percentile', 50, 'corners')).toEqual([30, 30, 30])
      expect(sampleCell(px, 4, 4, 0, 0, 4, 'percentile', 100, 'corners')).toEqual([40, 40, 40])
    })

    for (const size of [1, 2, 3]) {
      it(`cellSize ${size} has no corners and falls back to the centre pixel`, () => {
        const c = Math.floor(size / 2)
        const px = makePixels(size, size, (x, y) => (x === c && y === c ? [11, 22, 33] : WHITE))
        for (const mode of AREA_MODES) {
          expect(sampleCell(px, size, size, 0, 0, size, mode, 50, 'corners')).toEqual([11, 22, 33])
        }
      })
    }

    it('cellSize 4 corners are exactly the 4 corner pixels', () => {
      const isCorner = (x, y) => (x === 0 || x === 3) && (y === 0 || y === 3)
      const px = makePixels(4, 4, (x, y) => (isCorner(x, y) ? [60, 60, 60] : WHITE))
      for (const mode of AREA_MODES) {
        const rgb = sampleCell(px, 4, 4, 0, 0, 4, mode, 50, 'corners')
        rgb.forEach((v) => expect(v).toBeCloseTo(60))
      }
    })

    it('edge-clipped cell with disc pixels but no in-bounds corners falls back to the centre pixel', () => {
      // 2x2 image, cell (-2, -2) size 6: centre (1, 1), all 4 in-bounds pixels are in the disc
      const px = makePixels(2, 2, (x, y) => (x === 1 && y === 1 ? [11, 22, 33] : WHITE))
      for (const mode of AREA_MODES) {
        expect(sampleCell(px, 2, 2, -2, -2, 6, mode, 50, 'corners')).toEqual([11, 22, 33])
      }
      // the disc does see pixels there (brightest picks white, not the centre pixel)
      expect(sampleCell(px, 2, 2, -2, -2, 6, 'brightest', 50, 'disc')).toEqual(WHITE)
    })

    it('treats an unknown region as disc', () => {
      const px = makePixels(10, 10, (x, y) => (inDisc(x, y, 10) ? WHITE : BLACK))
      for (const mode of AREA_MODES) {
        expect(sampleCell(px, 10, 10, 0, 0, 10, mode, 50, 'bogus'))
          .toEqual(sampleCell(px, 10, 10, 0, 0, 10, mode, 50, 'disc'))
      }
    })

    it('centre ignores region', () => {
      const px = makePixels(4, 4, (x, y) => (x === 2 && y === 2 ? [10, 20, 30] : WHITE))
      expect(sampleCell(px, 4, 4, 0, 0, 4, 'centre', 50, 'corners')).toEqual([10, 20, 30])
      expect(sampleCell(px, 4, 4, 0, 0, 4, 'centre', 50, 'disc')).toEqual([10, 20, 30])
    })

    it('defaults to disc when region is omitted', () => {
      const px = makePixels(8, 8, (x, y) => [(x * 37 + y * 11) % 256, (x * 13 + y * 59) % 256, (x * 71 + y * 7) % 256])
      for (const mode of AREA_MODES) {
        expect(sampleCell(px, 8, 8, 0, 0, 8, mode, 30))
          .toEqual(sampleCell(px, 8, 8, 0, 0, 8, mode, 30, 'disc'))
        expect(sampleCell(px, 8, 8, 0, 0, 8, mode, 30))
          .not.toEqual(sampleCell(px, 8, 8, 0, 0, 8, mode, 30, 'corners'))
      }
    })
  })

  it('accepts a plain array as well as a typed array', () => {
    const px = Array.from(makePixels(2, 2, solid([1, 2, 3])))
    expect(sampleCell(px, 2, 2, 0, 0, 2, 'centre')).toEqual([1, 2, 3])
  })
})
