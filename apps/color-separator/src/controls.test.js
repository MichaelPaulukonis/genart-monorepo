import { describe, it, expect, vi } from 'vitest'
import {
  inkLabel,
  INK_PRESETS,
  inkOptions,
  presetKeyFor,
  toColor,
  toRgb,
  clampOutputWidth,
  mergePatch,
  createFrameBatcher,
  thresholdInUse,
  CUSTOM_INK,
  sampleOptions,
  DROPPED_IMAGE
} from './controls.js'
import { SAMPLES } from './config.js'
import { ALL_INKS } from './inks.js'

describe('inkLabel', () => {
  it('title-cases single-word Riso names', () => {
    expect(inkLabel('MAGENTA')).toBe('Magenta')
    expect(inkLabel('BUBBLEGUM')).toBe('Bubblegum')
  })

  it('splits known compound prefixes', () => {
    expect(inkLabel('FLUORESCENTPINK')).toBe('Fluorescent Pink')
    expect(inkLabel('BRIGHTOLIVEGREEN')).toBe('Bright Olive Green')
    expect(inkLabel('RISOFEDERALBLUE')).toBe('Riso Federal Blue')
    expect(inkLabel('LIGHTGRAY')).toBe('Light Gray')
    expect(inkLabel('MARINERED')).toBe('Marine Red')
    expect(inkLabel('MEDIUMBLUE')).toBe('Medium Blue')
  })

  it('does not split a name that is only a prefix', () => {
    expect(inkLabel('LIGHT')).toBe('Light')
  })

  it('leaves mixed-case and hex names alone', () => {
    expect(inkLabel('Cyan')).toBe('Cyan')
    expect(inkLabel('#00ff00')).toBe('#00ff00')
  })
})

describe('INK_PRESETS', () => {
  it('hides WHITE and CLEARMEDIUM (invisible on white paper)', () => {
    const names = INK_PRESETS.map((p) => p.key)
    expect(names).not.toContain('riso:WHITE')
    expect(names).not.toContain('riso:CLEARMEDIUM')
    expect(INK_PRESETS).toHaveLength(ALL_INKS.length - 2)
  })

  it('gives every preset a unique key and a family-prefixed label', () => {
    const keys = new Set(INK_PRESETS.map((p) => p.key))
    expect(keys.size).toBe(INK_PRESETS.length)
    expect(INK_PRESETS.find((p) => p.key === 'riso:FLUORESCENTPINK').label).toBe('Riso: Fluorescent Pink')
    expect(INK_PRESETS.find((p) => p.key === 'process:Cyan').label).toBe('Process: Cyan')
    expect(INK_PRESETS.find((p) => p.key === 'neon:#00ff00').label).toBe('Neon: #00ff00')
  })
})

describe('inkOptions', () => {
  it('starts with the custom entry, then every preset as { text, value }', () => {
    const opts = inkOptions()
    expect(opts[0]).toEqual({ text: '(custom)', value: CUSTOM_INK })
    expect(opts).toHaveLength(INK_PRESETS.length + 1)
    expect(opts[1]).toEqual({ text: INK_PRESETS[0].label, value: INK_PRESETS[0].key })
  })
})

describe('presetKeyFor', () => {
  it('finds the first preset with that rgb', () => {
    expect(presetKeyFor([255, 72, 176])).toBe('riso:FLUORESCENTPINK')
    expect(presetKeyFor([0, 174, 239])).toBe('process:Cyan')
  })

  it('returns custom for an rgb no preset has', () => {
    expect(presetKeyFor([1, 2, 3])).toBe(CUSTOM_INK)
  })

  it('never returns a hidden ink (white is custom)', () => {
    expect(presetKeyFor([255, 255, 255])).toBe(CUSTOM_INK)
  })
})

describe('toColor / toRgb', () => {
  it('converts between [r,g,b] and Tweakpane {r,g,b}', () => {
    expect(toColor([1, 2, 3])).toEqual({ r: 1, g: 2, b: 3 })
    expect(toRgb({ r: 1, g: 2, b: 3 })).toEqual([1, 2, 3])
  })

  it('rounds and clamps picker values to 0..255 integers', () => {
    expect(toRgb({ r: 10.6, g: -4, b: 300 })).toEqual([11, 0, 255])
  })
})

describe('clampOutputWidth', () => {
  it('passes in-range values through', () => {
    expect(clampOutputWidth(2000)).toEqual({ value: 2000, clamped: false })
  })

  it('clamps to min and max and says so', () => {
    expect(clampOutputWidth(100)).toEqual({ value: 500, clamped: true })
    expect(clampOutputWidth(9000)).toEqual({ value: 6000, clamped: true })
  })

  it('snaps to the 100 px step', () => {
    expect(clampOutputWidth(2049)).toEqual({ value: 2000, clamped: false })
    expect(clampOutputWidth(2050)).toEqual({ value: 2100, clamped: false })
  })

  it('treats non-numbers as the minimum', () => {
    expect(clampOutputWidth(NaN)).toEqual({ value: 500, clamped: true })
  })
})

describe('mergePatch', () => {
  it('later keys win', () => {
    expect(mergePatch({ threshold: 1, ditherType: 'none' }, { threshold: 2 })).toEqual({ threshold: 2, ditherType: 'none' })
  })

  it('merges halftone one level deep', () => {
    expect(mergePatch({ halftone: { gridSize: 4 } }, { halftone: { angle: 30 } }))
      .toEqual({ halftone: { gridSize: 4, angle: 30 } })
  })

  it('does not mutate its inputs', () => {
    const a = { halftone: { gridSize: 4 } }
    mergePatch(a, { halftone: { angle: 30 } })
    expect(a).toEqual({ halftone: { gridSize: 4 } })
  })
})

describe('createFrameBatcher', () => {
  const fakeRaf = () => {
    const queue = []
    const raf = vi.fn((cb) => { queue.push(cb) })
    const tick = () => queue.splice(0).forEach((cb) => cb())
    return { raf, tick }
  }

  it('flushes once per frame with all patches merged', () => {
    const { raf, tick } = fakeRaf()
    const flush = vi.fn()
    const push = createFrameBatcher(flush, raf)
    push({ threshold: 10 })
    push({ threshold: 20 })
    push({ halftone: { gridSize: 7 } })
    expect(raf).toHaveBeenCalledTimes(1)
    expect(flush).not.toHaveBeenCalled()
    tick()
    expect(flush).toHaveBeenCalledTimes(1)
    expect(flush).toHaveBeenCalledWith({ threshold: 20, halftone: { gridSize: 7 } }, { preview: false })
  })

  it('uses the latest preview flag (release after drag renders full)', () => {
    const { raf, tick } = fakeRaf()
    const flush = vi.fn()
    const push = createFrameBatcher(flush, raf)
    push({ threshold: 10 }, { preview: true })
    push({ threshold: 11 }, { preview: false })
    tick()
    expect(flush).toHaveBeenCalledWith({ threshold: 11 }, { preview: false })
    push({ threshold: 12 }, { preview: true })
    tick()
    expect(flush).toHaveBeenLastCalledWith({ threshold: 12 }, { preview: true })
  })

  it('any full-size request in a frame wins over later drag previews', () => {
    const { raf, tick } = fakeRaf()
    const flush = vi.fn()
    const push = createFrameBatcher(flush, raf)
    push({ threshold: 11 }, { preview: false }) // release of one slider
    push({ halftone: { angle: 30 } }, { preview: true }) // drag of another, same frame
    tick()
    expect(flush).toHaveBeenCalledWith({ threshold: 11, halftone: { angle: 30 } }, { preview: false })
  })

  it('resets the preview flag after each flush', () => {
    const { raf, tick } = fakeRaf()
    const flush = vi.fn()
    const push = createFrameBatcher(flush, raf)
    push({ threshold: 11 }, { preview: false })
    tick()
    push({ threshold: 12 }, { preview: true })
    tick()
    expect(flush).toHaveBeenLastCalledWith({ threshold: 12 }, { preview: true })
  })

  it('starts a fresh batch after each flush', () => {
    const { raf, tick } = fakeRaf()
    const flush = vi.fn()
    const push = createFrameBatcher(flush, raf)
    push({ threshold: 10 })
    tick()
    push({ ditherType: 'bayer' })
    tick()
    expect(raf).toHaveBeenCalledTimes(2)
    expect(flush).toHaveBeenLastCalledWith({ ditherType: 'bayer' }, { preview: false })
  })
})

describe('thresholdInUse', () => {
  const e = (op, settings = {}) => ({ op, settings })

  it('is true for an empty chain (threshold can be set before pressing a key)', () => {
    expect(thresholdInUse([])).toBe(true)
  })

  it('is false when only threshold-free ops are in the chain', () => {
    expect(thresholdInUse([e('rgb', { channel: 'r' }), e('patternDither', { template: 'x' })])).toBe(false)
    expect(thresholdInUse([e('original'), e('dither', { type: 'floydsteinberg' })])).toBe(false)
    expect(thresholdInUse([e('rgb', { channel: 'r' }), e('dither', { type: 'atkinson' })])).toBe(false)
    expect(thresholdInUse([e('rgb', { channel: 'r' }), e('halftone', { threshold: false })])).toBe(false)
  })

  it('is true for cmyk, single and target', () => {
    expect(thresholdInUse([e('cmyk', { channel: 'c', threshold: 80 })])).toBe(true)
    expect(thresholdInUse([e('single', { channel: 'b' })])).toBe(true)
    expect(thresholdInUse([e('target', {})])).toBe(true)
  })

  it('is true for dither none/bayer and halftone with snap on', () => {
    expect(thresholdInUse([e('rgb'), e('dither', { type: 'none' })])).toBe(true)
    expect(thresholdInUse([e('rgb'), e('dither', { type: 'bayer' })])).toBe(true)
    expect(thresholdInUse([e('rgb'), e('halftone', { threshold: true })])).toBe(true)
  })

  it('is true if any op in a mixed chain uses it', () => {
    expect(thresholdInUse([e('cmyk', { channel: 'c' }), e('dither', { type: 'atkinson' })])).toBe(true)
  })
})

describe('sampleOptions', () => {
  it('leads with a do-nothing dropped-image entry, then every sample', () => {
    const opts = sampleOptions()
    expect(opts[0]).toEqual({ text: '(dropped image)', value: DROPPED_IMAGE })
    expect(opts.slice(1).map((o) => o.value)).toEqual(SAMPLES)
  })
})
