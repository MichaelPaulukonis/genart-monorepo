import { describe, it, expect, vi } from 'vitest'
import { applyKey, hasModifier, imageBaseName, debounce, MODES, KEY_HELP, allKeyHelp } from './controls.js'
import { CIRCLE_COLOURS } from './circle-colour.js'

const DEFAULTS = {
  cellsAcross: 40,
  inset: 0,
  outset: 4,
  margin: 0,
  circle: true,
  square: false,
  mode: 'average',
  percentile: 50,
  jitter: 0,
  jitterScale: 0.15,
  seed: 0,
  circleColour: 'same',
  swap: false,
  ring: false,
  seams: false,
  scribble: false,
  roughness: 1,
  hachureGap: 3.5,
  hachureAngle: 135,
  angleJitter: 0,
  angleScale: 0.15,
  circleAngleOffset: 0,
  squareOutline: false,
  circleOutline: true,
  scribbleWeight: 2,
  toneRange: 1,
  toneInvert: false,
  background: '#000'
}

describe('applyKey', () => {
  it('returns save for s/S without touching settings', () => {
    const s = { ...DEFAULTS }
    expect(applyKey('s', s, DEFAULTS)).toBe('save')
    expect(applyKey('S', s, DEFAULTS)).toBe('save')
    expect(s).toEqual(DEFAULTS)
  })

  it('toggles background between black and white', () => {
    const s = { ...DEFAULTS }
    applyKey('b', s, DEFAULTS)
    expect(s.background).toBe('#fff')
    applyKey('b', s, DEFAULTS)
    expect(s.background).toBe('#000')
  })

  it('cycles sampling mode and wraps', () => {
    const s = { ...DEFAULTS, mode: MODES[0] }
    const seen = []
    for (let i = 0; i < MODES.length; i++) {
      applyKey('f', s, DEFAULTS)
      seen.push(s.mode)
    }
    expect(seen).toEqual([...MODES.slice(1), MODES[0]])
  })

  it('cycles centre -> brightest -> average -> darkest -> percentile -> centre', () => {
    expect(MODES).toEqual(['centre', 'brightest', 'average', 'darkest', 'percentile'])
    const s = { ...DEFAULTS, mode: 'average' }
    applyKey('f', s, DEFAULTS)
    expect(s.mode).toBe('darkest')
    applyKey('f', s, DEFAULTS)
    expect(s.mode).toBe('percentile')
    applyKey('f', s, DEFAULTS)
    expect(s.mode).toBe('centre')
  })

  it('r/R reseeds jitter with an integer in [0, 1e6)', () => {
    const s = { ...DEFAULTS }
    const spy = vi.spyOn(Math, 'random').mockReturnValueOnce(0.123456789).mockReturnValueOnce(0.9999999)
    expect(applyKey('r', s, DEFAULTS)).toBe('changed')
    expect(s.seed).toBe(123456)
    expect(applyKey('R', s, DEFAULTS)).toBe('changed')
    expect(s.seed).toBe(999999)
    expect(Number.isInteger(s.seed)).toBe(true)
    spy.mockRestore()
  })

  it('1 toggles squares, 2 toggles circles', () => {
    const s = { ...DEFAULTS }
    expect(applyKey('1', s, DEFAULTS)).toBe('changed')
    expect(s.square).toBe(true)
    applyKey('2', s, DEFAULTS)
    expect(s.circle).toBe(false)
  })

  it('c/C cycles circle colour and wraps', () => {
    const s = { ...DEFAULTS, circleColour: CIRCLE_COLOURS[0] }
    const seen = []
    for (let i = 0; i < CIRCLE_COLOURS.length; i++) {
      expect(applyKey(i % 2 ? 'C' : 'c', s, DEFAULTS)).toBe('changed')
      seen.push(s.circleColour)
    }
    expect(seen).toEqual([...CIRCLE_COLOURS.slice(1), CIRCLE_COLOURS[0]])
  })

  it('x/X toggles swap', () => {
    const s = { ...DEFAULTS }
    expect(applyKey('x', s, DEFAULTS)).toBe('changed')
    expect(s.swap).toBe(true)
    applyKey('X', s, DEFAULTS)
    expect(s.swap).toBe(false)
  })

  it('o/O toggles ring on and back off', () => {
    const s = { ...DEFAULTS }
    expect(applyKey('o', s, DEFAULTS)).toBe('changed')
    expect(s.ring).toBe(true)
    expect(applyKey('O', s, DEFAULTS)).toBe('changed')
    expect(s.ring).toBe(false)
  })

  it('g/G toggles seams on and back off', () => {
    const s = { ...DEFAULTS }
    expect(applyKey('g', s, DEFAULTS)).toBe('changed')
    expect(s.seams).toBe(true)
    expect(applyKey('G', s, DEFAULTS)).toBe('changed')
    expect(s.seams).toBe(false)
  })

  it('z/Z toggles scribble on and back off', () => {
    const s = { ...DEFAULTS }
    expect(applyKey('z', s, DEFAULTS)).toBe('changed')
    expect(s.scribble).toBe(true)
    expect(applyKey('Z', s, DEFAULTS)).toBe('changed')
    expect(s.scribble).toBe(false)
    expect(s.toneRange).toBe(1)
    expect(s.toneInvert).toBe(false)
  })

  it('d resets scribble and its settings', () => {
    const s = { ...DEFAULTS, scribble: true, roughness: 3, hachureGap: 10, hachureAngle: 45, scribbleWeight: 6, toneRange: 6, toneInvert: true }
    expect(applyKey('d', s, DEFAULTS)).toBe('changed')
    expect(s).toEqual(DEFAULTS)
    expect(s.scribble).toBe(false)
    expect(s.toneRange).toBe(1)
    expect(s.toneInvert).toBe(false)
  })

  it('d resets every setting to defaults in place', () => {
    const s = { ...DEFAULTS, cellsAcross: 99, square: true, mode: 'percentile', percentile: 90, jitter: 20, jitterScale: 0.5, seed: 1234, circleColour: 'invert', swap: true, ring: true, seams: true, angleJitter: 40, angleScale: 0.8, circleAngleOffset: 90, background: '#fff' }
    const ref = s
    expect(applyKey('d', s, DEFAULTS)).toBe('changed')
    expect(s).toBe(ref)
    expect(s).toEqual(DEFAULTS)
    expect(s.ring).toBe(false)
    expect(s.angleJitter).toBe(0)
    expect(s.circleAngleOffset).toBe(0)
  })

  it('maps i, I, ? and Escape to help without touching settings', () => {
    const s = { ...DEFAULTS }
    for (const k of ['i', 'I', '?', 'Escape']) expect(applyKey(k, s, DEFAULTS)).toBe('help')
    expect(s).toEqual(DEFAULTS)
  })

  it('maps zoom keys to zoom results without touching settings', () => {
    const s = { ...DEFAULTS }
    expect(applyKey('0', s, DEFAULTS)).toBe('zoomActual')
    expect(applyKey('9', s, DEFAULTS)).toBe('zoomFit')
    expect(applyKey('=', s, DEFAULTS)).toBe('zoomIn')
    expect(applyKey('+', s, DEFAULTS)).toBe('zoomIn')
    expect(applyKey('-', s, DEFAULTS)).toBe('zoomOut')
    expect(s).toEqual(DEFAULTS)
  })

  it('leaves existing key results unchanged', () => {
    const results = { s: 'save', i: 'help', b: 'changed', 1: 'changed', 2: 'changed', z: 'changed', d: 'changed' }
    for (const [k, r] of Object.entries(results)) expect(applyKey(k, { ...DEFAULTS }, DEFAULTS)).toBe(r)
  })

  it('returns null for keys it does not own', () => {
    const s = { ...DEFAULTS }
    expect(applyKey('q', s, DEFAULTS)).toBe(null)
    expect(applyKey('Shift', s, DEFAULTS)).toBe(null)
    expect(s).toEqual(DEFAULTS)
  })
})

describe('KEY_HELP', () => {
  // Keeps the help (dialog + Tweakpane) honest: every listed key does something, and every
  // single-character key applyKey owns is listed.
  const flat = allKeyHelp(KEY_HELP)
  const listed = flat.flatMap(([keys]) => keys.split(' ').map((k) => (k === 'Esc' ? 'Escape' : k)))

  it('lists z for scribble and r as new seed', () => {
    expect(flat.find(([k]) => k === 'z')).toBeTruthy()
    expect(flat.find(([k]) => k === 'r')[1]).toBe('new seed')
  })

  it('lists the zoom keys', () => {
    expect(flat).toContainEqual(['= + -', 'zoom in / out'])
    expect(flat).toContainEqual(['0', 'actual size (1:1)'])
    expect(flat).toContainEqual(['9', 'fit whole image'])
  })

  it('groups keys as shapes, colour, view, app, each key listed once', () => {
    expect(KEY_HELP.map((g) => g.group)).toEqual(['shapes', 'colour', 'view', 'app'])
    expect(new Set(listed).size).toBe(listed.length)
  })

  it('lists only keys applyKey handles', () => {
    for (const k of listed) expect(applyKey(k, { ...DEFAULTS }, DEFAULTS)).not.toBe(null)
  })

  it('lists every printable key applyKey handles', () => {
    const printable = ' abcdefghijklmnopqrstuvwxyz0123456789`-=[]\\;\',./~!@#$%^&*()_+{}|:"<>?'
    const owned = [...printable].filter((k) => applyKey(k, { ...DEFAULTS }, DEFAULTS) !== null)
    expect(owned.sort()).toEqual(listed.filter((k) => k.length === 1).sort())
  })
})

describe('hasModifier', () => {
  it('is true for meta, ctrl or alt, false for shift or none', () => {
    expect(hasModifier({ metaKey: true })).toBe(true)
    expect(hasModifier({ ctrlKey: true })).toBe(true)
    expect(hasModifier({ altKey: true })).toBe(true)
    expect(hasModifier({ shiftKey: true })).toBe(false)
    expect(hasModifier({})).toBe(false)
    // '+' needs Shift on US keyboards; Shift must not block zoom-in.
    expect(hasModifier({ shiftKey: true, key: '+' })).toBe(false)
  })
})

describe('imageBaseName', () => {
  it('strips the last extension only', () => {
    expect(imageBaseName('photo.final.jpg')).toBe('photo.final')
    expect(imageBaseName('ciltone.jpeg')).toBe('ciltone')
  })

  it('replaces filesystem-unfriendly characters', () => {
    expect(imageBaseName('my photo (1).png')).toBe('my_photo_1_')
  })

  it('falls back when the name is only an extension', () => {
    expect(imageBaseName('.png')).toBe('image')
  })
})

describe('debounce', () => {
  it('collapses rapid calls into one trailing call', () => {
    vi.useFakeTimers()
    const fn = vi.fn()
    const d = debounce(fn, 100)
    d(); d(); d()
    vi.advanceTimersByTime(99)
    expect(fn).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(fn).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
