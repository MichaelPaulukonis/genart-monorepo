import { describe, it, expect } from 'vitest'
import { INKS, ALL_INKS } from './inks.js'

const isRgb = (rgb) => Array.isArray(rgb) && rgb.length === 3 &&
  rgb.every(v => Number.isInteger(v) && v >= 0 && v <= 255)

describe('inks', () => {
  it('has process, riso and neon lists', () => {
    expect(Object.keys(INKS)).toEqual(['process', 'riso', 'neon'])
    for (const list of Object.values(INKS)) expect(list.length).toBeGreaterThan(0)
  })

  it('process is C, M, Y, K in that order', () => {
    expect(INKS.process.map(i => i.name)).toEqual(['Cyan', 'Magenta', 'Yellow', 'Black'])
  })

  it('carries over the legacy Riso and neon lists', () => {
    expect(INKS.riso.length).toBe(82)
    expect(INKS.neon.length).toBe(35)
    expect(INKS.riso.find(i => i.name === 'FLUORESCENTPINK').rgb).toEqual([255, 72, 176])
  })

  it('every entry has a name and a valid [r,g,b]', () => {
    for (const ink of ALL_INKS) {
      expect(typeof ink.name).toBe('string')
      expect(ink.name.length).toBeGreaterThan(0)
      expect(isRgb(ink.rgb)).toBe(true)
    }
  })

  it('names are unique within each list', () => {
    for (const list of Object.values(INKS)) {
      expect(new Set(list.map(i => i.name)).size).toBe(list.length)
    }
  })

  it('ALL_INKS flattens the lists in order', () => {
    expect(ALL_INKS).toEqual([...INKS.process, ...INKS.riso, ...INKS.neon])
  })
})
