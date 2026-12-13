import { describe, it, expect } from 'vitest'
import { create } from './pixels.js'
import { FROM_SOURCE, CHAINED, createHistory, replay } from './oplog.js'

const c = { op: 'cmyk', settings: { channel: 'c', threshold: 80 } }
const m = { op: 'cmyk', settings: { channel: 'm', threshold: 80 } }
const d = { op: 'dither', settings: { ditherType: 'bayer', threshold: 80 } }
const h = { op: 'halftone', settings: { shape: 'circle', gridSize: 5, angle: 45 } }
const ops = (chain) => chain.map(e => e.op)

describe('op lists', () => {
  it('names the from-source and chained ops', () => {
    expect(FROM_SOURCE).toEqual(['rgb', 'cmyk', 'original', 'single', 'target', 'composite'])
    expect(CHAINED).toEqual(['dither', 'patternDither', 'halftone'])
  })
})

describe('createHistory', () => {
  it('starts with an empty chain', () => {
    expect(createHistory().current()).toEqual([])
  })

  it('a from-source op starts a new chain', () => {
    const hist = createHistory()
    expect(hist.apply(c)).toEqual({ ok: true })
    hist.apply(d)
    hist.apply(m)
    expect(hist.current()).toEqual([m])
  })

  it('a chained op appends', () => {
    const hist = createHistory()
    hist.apply(c)
    hist.apply(d)
    expect(ops(hist.current())).toEqual(['cmyk', 'dither'])
  })

  it('c -> d -> m -> u returns to c -> d', () => {
    const hist = createHistory()
    hist.apply(c)
    hist.apply(d)
    hist.apply(m)
    hist.undo()
    expect(hist.current()).toEqual([c, d])
    hist.undo()
    expect(hist.current()).toEqual([c])
    hist.undo()
    expect(hist.current()).toEqual([])
  })

  it('undo on empty history is a no-op', () => {
    const hist = createHistory()
    expect(() => hist.undo()).not.toThrow()
    expect(hist.current()).toEqual([])
  })

  it('edit replaces the settings of the matching entry in place without pushing history', () => {
    const hist = createHistory()
    hist.apply(c)
    hist.apply(d)
    for (let t = 0; t < 50; t++) {
      expect(hist.edit('dither', { ditherType: 'bayer', threshold: t })).toEqual({ ok: true })
    }
    expect(hist.current()).toEqual([c, { op: 'dither', settings: { ditherType: 'bayer', threshold: 49 } }])
    hist.undo()
    expect(hist.current()).toEqual([c])
    hist.undo()
    expect(hist.current()).toEqual([])
  })

  it('edit replaces settings wholesale, no merge', () => {
    const hist = createHistory()
    hist.apply(c)
    hist.edit('cmyk', { channel: 'y' })
    expect(hist.current()[0].settings).toEqual({ channel: 'y' })
  })

  it('edit targets the named op, not the last entry (composite -> dither)', () => {
    const hist = createHistory()
    const comp = { op: 'composite', settings: { family: 'cmyk', rows: [1] } }
    hist.apply(comp)
    hist.apply(d)
    expect(hist.edit('composite', { family: 'rgb', rows: [2] })).toEqual({ ok: true })
    expect(hist.current()).toEqual([{ op: 'composite', settings: { family: 'rgb', rows: [2] } }, d])
  })

  it('edit on an op absent from the chain is a no-op', () => {
    const hist = createHistory()
    expect(hist.edit('dither', { threshold: 1 })).toEqual({ ok: false, reason: 'no-such-op' })
    expect(hist.current()).toEqual([])
    hist.apply(c)
    hist.apply(h)
    expect(hist.edit('dither', { threshold: 1 })).toEqual({ ok: false, reason: 'no-such-op' })
    expect(hist.current()).toEqual([c, h])
  })

  it('edit throws on an unknown op name', () => {
    const hist = createHistory()
    hist.apply(c)
    expect(() => hist.edit('bogus', {})).toThrow()
  })

  it('a chained op after halftone is refused and leaves the chain unchanged', () => {
    const hist = createHistory()
    hist.apply(c)
    hist.apply(h)
    expect(hist.apply(d)).toEqual({ ok: false, reason: 'after-halftone' })
    expect(hist.apply({ op: 'patternDither', settings: {} })).toEqual({ ok: false, reason: 'after-halftone' })
    expect(ops(hist.current())).toEqual(['cmyk', 'halftone'])
    hist.undo()
    expect(ops(hist.current())).toEqual(['cmyk'])
  })

  it('a chained op already in the chain is refused and leaves the chain unchanged', () => {
    const hist = createHistory()
    hist.apply(c)
    hist.apply(d)
    expect(hist.apply(d)).toEqual({ ok: false, reason: 'already-in-chain' })
    expect(ops(hist.current())).toEqual(['cmyk', 'dither'])
    expect(hist.apply({ op: 'patternDither', settings: {} })).toEqual({ ok: true })
    expect(hist.apply({ op: 'patternDither', settings: {} })).toEqual({ ok: false, reason: 'already-in-chain' })
    // refusal pushes no history: one undo drops patternDither
    hist.undo()
    expect(ops(hist.current())).toEqual(['cmyk', 'dither'])
  })

  it('a from-source op still starts a new chain, so the chained op can be applied again', () => {
    const hist = createHistory()
    hist.apply(c)
    hist.apply(d)
    hist.apply(m)
    expect(hist.apply(d)).toEqual({ ok: true })
    expect(ops(hist.current())).toEqual(['cmyk', 'dither'])
  })

  it('halftone after halftone reports after-halftone', () => {
    const hist = createHistory()
    hist.apply(c)
    hist.apply(h)
    expect(hist.apply(h)).toEqual({ ok: false, reason: 'after-halftone' })
  })

  it('a from-source op after halftone starts a new chain', () => {
    const hist = createHistory()
    hist.apply(c)
    hist.apply(h)
    expect(hist.apply(m)).toEqual({ ok: true })
    expect(hist.current()).toEqual([m])
  })

  it('throws on an unknown op', () => {
    expect(() => createHistory().apply({ op: 'bogus', settings: {} })).toThrow()
  })

  it('cap drops the oldest states', () => {
    const hist = createHistory({ cap: 20 })
    for (let i = 0; i < 25; i++) hist.apply({ op: 'cmyk', settings: { i } })
    for (let i = 0; i < 20; i++) hist.undo()
    expect(hist.current()).toEqual([{ op: 'cmyk', settings: { i: 4 } }])
    hist.undo()
    expect(hist.current()).toEqual([{ op: 'cmyk', settings: { i: 4 } }])
  })

  it('current() returns a copy that callers cannot use to mutate history', () => {
    const hist = createHistory()
    hist.apply(c)
    const chain = hist.current()
    chain.push(d)
    chain[0].settings.channel = 'k'
    expect(hist.current()).toEqual([c])
  })

  it('apply copies the entry, so later caller mutation does not leak in', () => {
    const hist = createHistory()
    const entry = { op: 'single', settings: { ink: [1, 2, 3] } }
    hist.apply(entry)
    entry.settings.ink[0] = 99
    expect(hist.current()[0].settings.ink).toEqual([1, 2, 3])
  })

  it('edit does not rewrite earlier history states', () => {
    const hist = createHistory()
    hist.apply(c)
    hist.apply(d)
    hist.apply(m)
    hist.edit('cmyk', { channel: 'y', threshold: 80 })
    hist.undo()
    expect(hist.current()).toEqual([c, d])
  })

  it('clear empties chain and history', () => {
    const hist = createHistory()
    hist.apply(c)
    hist.apply(d)
    hist.clear()
    expect(hist.current()).toEqual([])
    hist.undo()
    expect(hist.current()).toEqual([])
  })
})

describe('replay', () => {
  const source = create(2, 1, [10, 20, 30, 255])
  const stubOps = {
    cmyk: (px, s) => ({ ...px, data: px.data.map(v => v + s.add), trace: [...(px.trace || []), 'cmyk'] }),
    dither: (px, s) => ({ ...px, data: px.data.map(v => v * s.mul), trace: [...(px.trace || []), 'dither'] })
  }

  it('empty chain returns a clone of the source', () => {
    const result = replay(source, [], stubOps)
    expect(result.halftone).toBeNull()
    expect(result.pixels).toEqual(source)
    expect(result.pixels.data).not.toBe(source.data)
  })

  it('folds ops in order, passing each entry settings', () => {
    const chain = [{ op: 'cmyk', settings: { add: 1 } }, { op: 'dither', settings: { mul: 2 } }]
    const result = replay(source, chain, stubOps)
    expect(result.pixels.trace).toEqual(['cmyk', 'dither'])
    expect(Array.from(result.pixels.data.slice(0, 4))).toEqual([22, 42, 62, 255])
    expect(result.halftone).toBeNull()
  })

  it('does not mutate the source', () => {
    const mutating = { cmyk: (px) => { px.data[0] = 0; return px } }
    replay(source, [{ op: 'cmyk', settings: {} }], mutating)
    expect(source.data[0]).toBe(10)
  })

  it('a trailing halftone returns its settings instead of running', () => {
    const chain = [{ op: 'cmyk', settings: { add: 1 } }, h]
    const result = replay(source, chain, stubOps)
    expect(result.halftone).toEqual(h.settings)
    expect(Array.from(result.pixels.data.slice(0, 4))).toEqual([11, 21, 31, 255])
  })

  it('throws on a missing op function or a non-terminal halftone', () => {
    expect(() => replay(source, [{ op: 'rgb', settings: {} }], stubOps)).toThrow()
    expect(() => replay(source, [h, { op: 'dither', settings: { mul: 1 } }], stubOps)).toThrow()
  })
})
