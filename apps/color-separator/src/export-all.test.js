import { describe, it, expect, vi } from 'vitest'
import { exportPlan, exportFilename, channelSource, tintResult, runExport } from './export-all.js'
import { INKS } from './inks.js'

const e = (op, settings = {}) => ({ op, settings })
const row = (channel, extra = {}) => ({ channel, ink: [10, 20, 30], opacity: 1, enabled: true, ...extra })
const comp = (family, rows) => e('composite', { family, rows })

describe('exportPlan', () => {
  it('uses C M Y K in process inks when the chain does not start with composite', () => {
    const plan = exportPlan([e('cmyk', { channel: 'm', threshold: 80 }), e('dither', { type: 'bayer', threshold: 80 })])
    expect(plan.channels.map((c) => c.name)).toEqual(['c', 'm', 'y', 'k'])
    expect(plan.channels.map((c) => c.ink)).toEqual(INKS.process.map((i) => i.rgb))
    expect(plan.channels.every((c) => c.family === 'cmyk' && c.opacity === 1)).toBe(true)
    expect(plan.rest).toEqual([e('dither', { type: 'bayer', threshold: 80 })])
  })

  it('applies the whole chain when it has no from-source op', () => {
    expect(exportPlan([]).rest).toEqual([])
    expect(exportPlan([e('halftone', { shape: 'circle' })]).rest).toEqual([e('halftone', { shape: 'circle' })])
  })

  it('uses the enabled composite rows when the chain starts with composite', () => {
    const plan = exportPlan([
      comp('cmyk', [row('c'), row('m', { enabled: false }), row('y', { opacity: 0.5 }), row('k')]),
      e('halftone', { shape: 'circle' })
    ])
    expect(plan.channels.map((c) => [c.name, c.opacity])).toEqual([['c', 1], ['y', 0.5], ['k', 1]])
    expect(plan.channels[0].ink).toEqual([10, 20, 30])
    expect(plan.rest).toEqual([e('halftone', { shape: 'circle' })])
  })

  it('ignores row 4 in the rgb family', () => {
    const plan = exportPlan([comp('rgb', [row('r'), row('g'), row('b'), row('r')])])
    expect(plan.channels.map((c) => c.name)).toEqual(['r', 'g', 'b'])
    expect(plan.channels[0].family).toBe('rgb')
  })

  it('gives duplicate channels unique names', () => {
    const plan = exportPlan([comp('cmyk', [row('c'), row('c'), row('k'), row('c')])])
    expect(plan.channels.map((c) => c.name)).toEqual(['c', 'c-2', 'k', 'c-3'])
  })

  it('returns copies of the inks', () => {
    const chain = [comp('cmyk', [row('c'), row('m'), row('y'), row('k')])]
    exportPlan(chain).channels[0].ink[0] = 99
    expect(chain[0].settings.rows[0].ink[0]).toBe(10)
  })
})

describe('exportFilename', () => {
  it('builds color-sep.<stem>.<stamp>.<channel>.png', () => {
    expect(exportFilename('photo', '20261213113000', 'c-2')).toBe('color-sep.photo.20261213113000.c-2.png')
  })
})

describe('channelSource', () => {
  it('draws the channel mask in black on white, scaled by opacity', () => {
    const src = { width: 2, height: 1, data: new Uint8ClampedArray([0, 255, 255, 255, 255, 255, 255, 255]) }
    const full = channelSource(src, { family: 'cmyk', channel: 'c', opacity: 1 })
    expect(Array.from(full.data)).toEqual([0, 0, 0, 255, 255, 255, 255, 255])
    const half = channelSource(src, { family: 'cmyk', channel: 'c', opacity: 0.5 })
    expect(half.data[0]).toBe(127)
  })
})

describe('tintResult', () => {
  it('tints a pixel result in the ink', () => {
    const pixels = { width: 2, height: 1, data: new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]) }
    const out = tintResult({ pixels, halftone: null }, [200, 0, 100])
    expect(Array.from(out.pixels.data)).toEqual([200, 0, 100, 255, 255, 255, 255, 255])
    expect(out.halftone).toBeNull()
  })

  it('leaves a halftone result alone (the renderer tints it)', () => {
    const result = { pixels: { width: 1, height: 1, data: new Uint8ClampedArray(4) }, halftone: { shape: 'circle' } }
    expect(tintResult(result, [1, 2, 3])).toBe(result)
  })
})

describe('runExport', () => {
  it('exports every channel in order, sleeping between saves but not after the last', async () => {
    const calls = []
    const exportOne = vi.fn(async (ch) => calls.push(`save ${ch.name}`))
    const sleep = vi.fn(async (ms) => calls.push(`sleep ${ms}`))
    const saved = await runExport([{ name: 'c' }, { name: 'm' }, { name: 'y' }], { exportOne, sleep, delayMs: 100, onError: vi.fn() })
    expect(saved).toBe(3)
    expect(calls).toEqual(['save c', 'sleep 100', 'save m', 'sleep 100', 'save y'])
  })

  it('reports a failed channel and continues with the rest', async () => {
    const onError = vi.fn()
    const exportOne = vi.fn(async (ch) => { if (ch.name === 'm') throw new Error('boom') })
    const saved = await runExport([{ name: 'c' }, { name: 'm' }, { name: 'y' }], { exportOne, sleep: async () => {}, delayMs: 0, onError })
    expect(saved).toBe(2)
    expect(exportOne).toHaveBeenCalledTimes(3)
    expect(onError).toHaveBeenCalledWith({ name: 'm' }, expect.objectContaining({ message: 'boom' }))
  })
})
