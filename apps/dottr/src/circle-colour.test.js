import { describe, it, expect } from 'vitest'
import { CIRCLE_COLOURS, luma, transformColour } from './circle-colour.js'

const close = (actual, expected) => {
  expect(actual).toHaveLength(3)
  actual.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 6))
}

describe('CIRCLE_COLOURS', () => {
  it('lists the transforms in UI order', () => {
    expect(CIRCLE_COLOURS).toEqual(['same', 'invert', 'complement', 'lighten', 'darken', 'contrast', 'fixed'])
  })
})

describe('luma', () => {
  it('is integer-weight Rec. 601 on 0-255', () => {
    expect(luma([0, 0, 0])).toBe(0)
    expect(luma([255, 255, 255])).toBe(255)
    expect(luma([128, 128, 128])).toBe(128)
    expect(luma([255, 0, 0])).toBeCloseTo(76.245, 10)
    expect(luma([0, 255, 0])).toBeCloseTo(149.685, 10)
    expect(luma([0, 0, 255])).toBeCloseTo(29.07, 10)
  })
})

describe('transformColour', () => {
  describe('same / unknown', () => {
    it('same returns the input values, floats preserved', () => {
      expect(transformColour([10.5, 20.25, 30.75], 'same')).toEqual([10.5, 20.25, 30.75])
    })

    it('unknown kind returns the input values, floats preserved', () => {
      expect(transformColour([10.5, 20.25, 30.75], 'bogus')).toEqual([10.5, 20.25, 30.75])
      expect(transformColour([1, 2, 3], undefined)).toEqual([1, 2, 3])
    })
  })

  describe('invert', () => {
    it('subtracts each channel from 255', () => {
      expect(transformColour([0, 128, 255], 'invert')).toEqual([255, 127, 0])
      expect(transformColour([10.5, 0, 0], 'invert')).toEqual([244.5, 255, 255])
    })
  })

  describe('complement', () => {
    it('rotates hue 180 for saturated colours', () => {
      close(transformColour([255, 0, 0], 'complement'), [0, 255, 255])
      close(transformColour([0, 0, 255], 'complement'), [255, 255, 0])
      close(transformColour([200, 100, 50], 'complement'), [50, 150, 200])
    })

    it('leaves greys unchanged (black, white, mid-grey)', () => {
      expect(transformColour([0, 0, 0], 'complement')).toEqual([0, 0, 0])
      expect(transformColour([255, 255, 255], 'complement')).toEqual([255, 255, 255])
      expect(transformColour([128, 128, 128], 'complement')).toEqual([128, 128, 128])
    })
  })

  describe('lighten / darken', () => {
    it('lighten mixes 40% toward white', () => {
      close(transformColour([0, 100, 255], 'lighten'), [102, 162, 255])
    })

    it('darken mixes 40% toward black', () => {
      close(transformColour([0, 100, 255], 'darken'), [0, 60, 153])
    })
  })

  describe('contrast', () => {
    it('returns black at or above the luma threshold', () => {
      expect(transformColour([128, 128, 128], 'contrast')).toEqual([0, 0, 0])
      expect(transformColour([255, 255, 0], 'contrast')).toEqual([0, 0, 0])
    })

    it('returns white below the luma threshold', () => {
      expect(transformColour([127, 127, 127], 'contrast')).toEqual([255, 255, 255])
      expect(transformColour([0, 0, 255], 'contrast')).toEqual([255, 255, 255])
    })
  })

  describe('fixed', () => {
    it('parses #rrggbb', () => {
      expect(transformColour([1, 2, 3], 'fixed', '#ff8000')).toEqual([255, 128, 0])
    })

    it('parses #rgb', () => {
      expect(transformColour([1, 2, 3], 'fixed', '#f80')).toEqual([255, 136, 0])
    })

    it('is case-insensitive', () => {
      expect(transformColour([1, 2, 3], 'fixed', '#FF8000')).toEqual([255, 128, 0])
      expect(transformColour([1, 2, 3], 'fixed', '#AbC')).toEqual([170, 187, 204])
    })

    it('falls back to white for missing or invalid ink', () => {
      const white = [255, 255, 255]
      expect(transformColour([1, 2, 3], 'fixed')).toEqual(white)
      expect(transformColour([1, 2, 3], 'fixed', '')).toEqual(white)
      expect(transformColour([1, 2, 3], 'fixed', 'ff8000')).toEqual(white)
      expect(transformColour([1, 2, 3], 'fixed', '#ff80')).toEqual(white)
      expect(transformColour([1, 2, 3], 'fixed', '#gggggg')).toEqual(white)
      expect(transformColour([1, 2, 3], 'fixed', 42)).toEqual(white)
    })
  })
})
