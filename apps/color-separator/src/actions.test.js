import { describe, it, expect } from 'vitest'
import { keyAction, settingsFor, entryFor, chainEdits, syncChain, checkDrop, stemOf, dropMissingTemplate } from './actions.js'
import { createHistory } from './oplog.js'
import { CONFIG } from './config.js'

const NONE = { metaKey: false, ctrlKey: false, altKey: false }

describe('keyAction', () => {
  it('maps r g b to the rgb op with the channel', () => {
    for (const ch of ['r', 'g', 'b']) {
      expect(keyAction(ch, NONE, 'BODY')).toEqual({ type: 'apply', op: 'rgb', channel: ch })
    }
  })

  it('maps c m y k to the cmyk op with the channel', () => {
    for (const ch of ['c', 'm', 'y', 'k']) {
      expect(keyAction(ch, NONE, 'BODY')).toEqual({ type: 'apply', op: 'cmyk', channel: ch })
    }
  })

  it('maps the remaining op keys', () => {
    expect(keyAction('o', NONE, 'BODY')).toEqual({ type: 'apply', op: 'original' })
    expect(keyAction('a', NONE, 'BODY')).toEqual({ type: 'apply', op: 'single' })
    expect(keyAction('e', NONE, 'BODY')).toEqual({ type: 'apply', op: 'target' })
    expect(keyAction('d', NONE, 'BODY')).toEqual({ type: 'apply', op: 'dither' })
    expect(keyAction('p', NONE, 'BODY')).toEqual({ type: 'apply', op: 'patternDither' })
    expect(keyAction('h', NONE, 'BODY')).toEqual({ type: 'apply', op: 'halftone' })
  })

  it('maps u to undo and s to save', () => {
    expect(keyAction('u', NONE, 'BODY')).toEqual({ type: 'undo' })
    expect(keyAction('s', NONE, 'BODY')).toEqual({ type: 'save' })
  })

  it('accepts upper case (caps lock / shift) as the same key', () => {
    expect(keyAction('C', NONE, 'BODY')).toEqual({ type: 'apply', op: 'cmyk', channel: 'c' })
  })

  it('maps x to export-all', () => {
    expect(keyAction('x', NONE, 'BODY')).toEqual({ type: 'export' })
    expect(keyAction('X', NONE, 'BODY')).toEqual({ type: 'export' })
  })

  it('maps i, I, ? and Escape to help', () => {
    for (const k of ['i', 'I', '?', 'Escape']) {
      expect(keyAction(k, NONE, 'BODY')).toEqual({ type: 'help' })
    }
  })

  it('leaves Escape alone while typing in a form field', () => {
    expect(keyAction('Escape', NONE, 'INPUT')).toBeNull()
  })

  it('returns null for keys it does not own', () => {
    for (const k of ['q', 'Shift', 'ArrowLeft', 'Enter']) {
      expect(keyAction(k, NONE, 'BODY')).toBeNull()
    }
  })

  it('returns null when a browser modifier is held (Cmd+R, Ctrl+S, Alt+...)', () => {
    expect(keyAction('r', { ...NONE, metaKey: true }, 'BODY')).toBeNull()
    expect(keyAction('s', { ...NONE, ctrlKey: true }, 'BODY')).toBeNull()
    expect(keyAction('c', { ...NONE, altKey: true }, 'BODY')).toBeNull()
  })

  it('returns null while typing in a form field (Tweakpane hex input etc.)', () => {
    for (const tag of ['INPUT', 'TEXTAREA', 'SELECT', 'input']) {
      expect(keyAction('c', NONE, tag)).toBeNull()
    }
  })

  it('tolerates missing modifiers and focus tag', () => {
    expect(keyAction('o')).toEqual({ type: 'apply', op: 'original' })
  })
})

describe('settingsFor', () => {
  const s = structuredClone(CONFIG)

  it('builds each op settings from CONFIG-shaped settings', () => {
    expect(settingsFor('rgb', s, 'g')).toEqual({ channel: 'g' })
    expect(settingsFor('cmyk', s, 'm')).toEqual({ channel: 'm', threshold: 80 })
    expect(settingsFor('original', s)).toEqual({})
    expect(settingsFor('single', s)).toEqual({ channel: 'b', ink: [255, 72, 176], threshold: 80 })
    expect(settingsFor('target', s)).toEqual({ target: [3, 23, 6], threshold: 80 })
    expect(settingsFor('dither', s)).toEqual({ type: 'none', threshold: 80 })
    expect(settingsFor('patternDither', s)).toEqual({ template: '4x36.png' })
    expect(settingsFor('halftone', s)).toEqual({ shape: 'circle', gridSize: 5, angle: 45, threshold: true })
    expect(settingsFor('composite', s)).toEqual(CONFIG.composite)
  })

  it('returns a deep copy of the composite settings', () => {
    const out = settingsFor('composite', s)
    out.rows[0].ink[0] = 1
    out.rows[1].opacity = 0
    expect(s.composite.rows[0].ink[0]).not.toBe(1)
    expect(s.composite.rows[1].opacity).toBe(1)
  })

  it('returns copies, never the live settings objects', () => {
    const out = settingsFor('halftone', s)
    out.gridSize = 99
    expect(s.halftone.gridSize).toBe(5)
    const single = settingsFor('single', s)
    single.ink[0] = 0
    expect(s.ink[0]).toBe(255)
  })

  it('throws on an unknown op', () => {
    expect(() => settingsFor('nope', s)).toThrow()
  })
})

describe('entryFor', () => {
  it('turns an apply action into a history entry', () => {
    expect(entryFor({ type: 'apply', op: 'cmyk', channel: 'y' }, CONFIG))
      .toEqual({ op: 'cmyk', settings: { channel: 'y', threshold: 80 } })
  })
})

describe('chainEdits', () => {
  it('re-derives every op in the chain from settings, keeping each entry channel', () => {
    const chain = [
      { op: 'cmyk', settings: { channel: 'm', threshold: 80 } },
      { op: 'dither', settings: { type: 'none', threshold: 80 } },
      { op: 'halftone', settings: { shape: 'circle', gridSize: 5, angle: 45, threshold: true } }
    ]
    const s = { ...structuredClone(CONFIG), threshold: 120, ditherType: 'bayer' }
    s.halftone.angle = 15
    expect(chainEdits(chain, s)).toEqual([
      ['cmyk', { channel: 'm', threshold: 120 }],
      ['dither', { type: 'bayer', threshold: 120 }],
      ['halftone', { shape: 'circle', gridSize: 5, angle: 15, threshold: true }]
    ])
  })

  it('re-derives a composite entry from the live composite settings', () => {
    const s = structuredClone(CONFIG)
    s.composite.family = 'rgb'
    const chain = [{ op: 'composite', settings: structuredClone(CONFIG.composite) }]
    expect(chainEdits(chain, s)).toEqual([['composite', s.composite]])
  })

  it('returns nothing for an empty chain', () => {
    expect(chainEdits([], CONFIG)).toEqual([])
  })
})

describe('checkDrop', () => {
  const file = (name, type) => ({ name, type })

  it('ignores an empty drop silently', () => {
    expect(checkDrop(undefined)).toEqual({ accept: false })
  })

  it('accepts supported images', () => {
    expect(checkDrop(file('photo.jpg', 'image/jpeg'))).toEqual({ accept: true })
    expect(checkDrop(file('x.PNG', 'image/png'))).toEqual({ accept: true })
  })

  it('rejects non-images with a message', () => {
    const r = checkDrop(file('notes.txt', 'text/plain'))
    expect(r.accept).toBe(false)
    expect(r.message).toMatch(/notes\.txt/)
  })

  it('rejects unsupported image types with a message', () => {
    const r = checkDrop(file('vector.svg', 'image/svg+xml'))
    expect(r.accept).toBe(false)
    expect(r.message).toBeTruthy()
  })
})

describe('stemOf', () => {
  it('drops the extension and makes the name filename-safe', () => {
    expect(stemOf('small.cmyk.png')).toBe('small.cmyk')
    expect(stemOf("fire 'n ice08.jpg")).toBe('fire_n_ice08')
    expect(stemOf('')).toBe('image')
  })
})

describe('dropMissingTemplate', () => {
  const templates = { '4x36.png': {} }

  it('passes a patch with a loaded template through', () => {
    expect(dropMissingTemplate({ patternTemplate: '4x36.png', threshold: 9 }, templates))
      .toEqual({ patch: { patternTemplate: '4x36.png', threshold: 9 }, missing: null })
  })

  it('removes an unloaded template from the patch and names it', () => {
    expect(dropMissingTemplate({ patternTemplate: '4x28.png', threshold: 9 }, templates))
      .toEqual({ patch: { threshold: 9 }, missing: '4x28.png' })
  })

  it('leaves patches without a template alone', () => {
    expect(dropMissingTemplate({ threshold: 9 }, templates)).toEqual({ patch: { threshold: 9 }, missing: null })
  })
})

describe('syncChain', () => {
  it('re-edits every chain op from the global settings', () => {
    const h = createHistory()
    const s = structuredClone(CONFIG)
    h.apply(entryFor({ op: 'cmyk', channel: 'c' }, s))
    syncChain(h, { ...s, threshold: 120 })
    expect(h.current()[0].settings).toEqual({ channel: 'c', threshold: 120 })
  })

  it('after undo, keeps the current settings rather than the pre-edit snapshot', () => {
    const h = createHistory()
    const s = structuredClone(CONFIG)
    h.apply(entryFor({ op: 'cmyk', channel: 'm' }, s))
    h.apply(entryFor({ op: 'dither' }, s))
    s.threshold = 150 // slider moved after dither was applied
    syncChain(h, s)
    h.undo() // restores the snapshot taken before dither: cmyk at the old threshold 80
    expect(h.current()[0].settings.threshold).toBe(CONFIG.threshold)
    syncChain(h, s)
    expect(h.current()).toEqual([{ op: 'cmyk', settings: { channel: 'm', threshold: 150 } }])
  })
})
