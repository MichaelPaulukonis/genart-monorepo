import { describe, it, expect } from 'vitest'
import { renderDots } from './renderer.js'

// Fake p5.Graphics: records every drawing call as [name, ...args].
const makeTarget = (width = 1, height = 1) => {
  const calls = []
  const target = { width, height, calls }
  const record = (name) => (...args) => { calls.push([name, ...args]) }
  for (const name of ['background', 'push', 'pop', 'noStroke', 'rectMode', 'fill', 'square', 'circle']) {
    target[name] = record(name)
  }
  target.resizeCanvas = (w, h) => {
    calls.push(['resizeCanvas', w, h])
    target.width = w
    target.height = h
  }
  return target
}

// Fake p5.Image: solid colour, counts loadPixels calls.
const makeSource = (width, height, rgb = [10, 20, 30]) => {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = rgb[0]
    pixels[i + 1] = rgb[1]
    pixels[i + 2] = rgb[2]
    pixels[i + 3] = 255
  }
  const source = { width, height, pixels, loads: 0 }
  source.loadPixels = () => { source.loads++ }
  return source
}

const SETTINGS = {
  cellsAcross: 2,
  inset: 0,
  outset: 0,
  margin: 0,
  circle: true,
  square: false,
  mode: 'centre',
  background: '#000'
}

const named = (target, name) => target.calls.filter(([n]) => n === name)

describe('renderDots', () => {
  it('returns early with no source', () => {
    const target = makeTarget()
    expect(renderDots(target, null, SETTINGS)).toBeNull()
    expect(target.calls).toEqual([])
  })

  it('loads source pixels once and resizes the buffer to the grid', () => {
    const target = makeTarget()
    const source = makeSource(8, 4)
    const grid = renderDots(target, source, SETTINGS)
    expect(source.loads).toBe(1)
    expect(named(target, 'resizeCanvas')).toEqual([['resizeCanvas', 8, 4]])
    expect(target.width).toBe(grid.canvasWidth)
    expect(target.height).toBe(grid.canvasHeight)
  })

  it('skips resize when the buffer is already the right size', () => {
    const target = makeTarget(8, 4)
    renderDots(target, makeSource(8, 4), SETTINGS)
    expect(named(target, 'resizeCanvas')).toEqual([])
  })

  it('fills background, then draws unstroked centred circles inside push/pop', () => {
    const target = makeTarget(8, 4)
    renderDots(target, makeSource(8, 4), SETTINGS)
    const names = target.calls.map(([n]) => n)
    expect(names.slice(0, 5)).toEqual(['background', 'push', 'noStroke', 'rectMode', 'fill'])
    expect(names.at(-1)).toBe('pop')
    expect(target.calls[0]).toEqual(['background', '#000'])
    expect(named(target, 'rectMode')).toEqual([['rectMode', 'center']])
    // 8x4 at 2 across: cellSize 4, 2x1 cells, centres (2,2) and (6,2)
    expect(named(target, 'circle')).toEqual([['circle', 2, 2, 4], ['circle', 6, 2, 4]])
    expect(named(target, 'square')).toEqual([])
    expect(named(target, 'fill')[0]).toEqual(['fill', 10, 20, 30])
  })

  it('draws squares and circles on the same centre when both are on', () => {
    const target = makeTarget(8, 4)
    renderDots(target, makeSource(8, 4), { ...SETTINGS, square: true })
    expect(named(target, 'square')).toEqual([['square', 2, 2, 4], ['square', 6, 2, 4]])
    expect(named(target, 'circle')).toHaveLength(2)
  })

  it('shrinks dots by inset percent, never below 1px', () => {
    const half = makeTarget(8, 4)
    renderDots(half, makeSource(8, 4), { ...SETTINGS, inset: 50 })
    expect(named(half, 'circle')[0][3]).toBe(2)

    const tiny = makeTarget(8, 4)
    renderDots(tiny, makeSource(8, 4), { ...SETTINGS, inset: 99 })
    expect(named(tiny, 'circle')[0][3]).toBe(1)
  })
})
