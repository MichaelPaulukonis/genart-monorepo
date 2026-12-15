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

  describe('outputWidth scaling', () => {
    it('resizes the buffer to outputWidth, keeping aspect', () => {
      const target = makeTarget()
      renderDots(target, makeSource(8, 4), { ...SETTINGS, outputWidth: 80 })
      expect(named(target, 'resizeCanvas')).toEqual([['resizeCanvas', 80, 40]])
    })

    it('scales centres and dot size by outputWidth / canvasWidth', () => {
      const target = makeTarget()
      renderDots(target, makeSource(8, 4), { ...SETTINGS, square: true, outputWidth: 80 })
      expect(named(target, 'circle')).toEqual([['circle', 20, 20, 40], ['circle', 60, 20, 40]])
      expect(named(target, 'square')).toEqual([['square', 20, 20, 40], ['square', 60, 20, 40]])
    })

    it('keeps outset/margin in source pixels, so the look is identical at any size', () => {
      const settings = { ...SETTINGS, cellsAcross: 4, outset: 2, margin: 3, square: true }
      const relative = (outputWidth) => {
        const target = makeTarget()
        renderDots(target, makeSource(40, 20), { ...settings, outputWidth })
        return target.calls
          .filter(([n]) => n === 'circle' || n === 'square')
          .map(([n, x, y, d]) => [n, x / target.width, y / target.height, d / target.width])
      }
      const small = relative(500)
      const large = relative(4000)
      expect(large).toHaveLength(small.length)
      large.forEach((call, i) => {
        expect(call[0]).toBe(small[i][0])
        for (let k = 1; k < 4; k++) expect(call[k]).toBeCloseTo(small[i][k], 2)
      })
    })

    it('downscales when outputWidth is smaller than the grid', () => {
      const target = makeTarget()
      renderDots(target, makeSource(8, 4), { ...SETTINGS, outputWidth: 4 })
      expect(target.width).toBe(4)
      expect(target.height).toBe(2)
      expect(named(target, 'circle')).toEqual([['circle', 1, 1, 2], ['circle', 3, 1, 2]])
    })

    it('applies the 1px dot floor in output pixels', () => {
      const target = makeTarget()
      renderDots(target, makeSource(8, 4), { ...SETTINGS, inset: 99, outputWidth: 4 })
      expect(named(target, 'circle')[0][3]).toBe(1)
    })
  })

  describe('per-shape colours', () => {
    // 4x4, one cell: centre pixel (2,2) is light grey; pixel (1,1) is the darkest in the circle.
    const makeTwoTone = () => {
      const source = makeSource(4, 4, [200, 200, 200])
      const i = (1 * 4 + 1) * 4
      source.pixels.set([10, 20, 30], i)
      return source
    }
    const ONE_CELL = { ...SETTINGS, cellsAcross: 1, square: true, circle: true }
    // Drawing calls in order, keeping only fills and shapes.
    const drawn = (target) => target.calls.filter(([n]) => ['fill', 'square', 'circle'].includes(n))

    it('renders legacy settings (no new keys) with the same single fill per circle', () => {
      const target = makeTarget(8, 4)
      renderDots(target, makeSource(8, 4), SETTINGS)
      expect(drawn(target)).toEqual([
        ['fill', 10, 20, 30], ['circle', 2, 2, 4],
        ['fill', 10, 20, 30], ['circle', 6, 2, 4]
      ])
    })

    it('legacy settings with both shapes fill both in the sampled colour', () => {
      const target = makeTarget(4, 4)
      renderDots(target, makeTwoTone(), { ...ONE_CELL, mode: 'darkest' })
      expect(drawn(target)).toEqual([
        ['fill', 10, 20, 30], ['square', 2, 2, 4],
        ['fill', 10, 20, 30], ['circle', 2, 2, 4]
      ])
    })

    it('draws the square in mode colour, then the circle in transformed circleMode colour', () => {
      const target = makeTarget(4, 4)
      renderDots(target, makeTwoTone(), { ...ONE_CELL, mode: 'centre', circleMode: 'darkest', circleColour: 'invert' })
      expect(drawn(target)).toEqual([
        ['fill', 200, 200, 200], ['square', 2, 2, 4],
        ['fill', 245, 235, 225], ['circle', 2, 2, 4]
      ])
    })

    it("treats circleMode 'match' as the square's mode", () => {
      const target = makeTarget(4, 4)
      renderDots(target, makeTwoTone(), { ...ONE_CELL, mode: 'darkest', circleMode: 'match', circleColour: 'invert' })
      expect(drawn(target)).toEqual([
        ['fill', 10, 20, 30], ['square', 2, 2, 4],
        ['fill', 245, 235, 225], ['circle', 2, 2, 4]
      ])
    })

    it('uses ink for the fixed circle colour', () => {
      const target = makeTarget(4, 4)
      renderDots(target, makeTwoTone(), { ...ONE_CELL, circleColour: 'fixed', ink: '#ff0080' })
      expect(drawn(target)[2]).toEqual(['fill', 255, 0, 128])
    })

    it('swap exchanges the square and circle fills', () => {
      const target = makeTarget(4, 4)
      renderDots(target, makeTwoTone(), { ...ONE_CELL, mode: 'centre', circleMode: 'darkest', circleColour: 'invert', swap: true })
      expect(drawn(target)).toEqual([
        ['fill', 245, 235, 225], ['square', 2, 2, 4],
        ['fill', 200, 200, 200], ['circle', 2, 2, 4]
      ])
    })

    it('swap with only the circle on shows the square (mode) colour', () => {
      const target = makeTarget(4, 4)
      renderDots(target, makeTwoTone(), { ...ONE_CELL, square: false, mode: 'centre', circleMode: 'darkest', circleColour: 'invert', swap: true })
      expect(drawn(target)).toEqual([['fill', 200, 200, 200], ['circle', 2, 2, 4]])
    })

    it('swap with only the square on shows the transformed circle colour', () => {
      const target = makeTarget(4, 4)
      renderDots(target, makeTwoTone(), { ...ONE_CELL, circle: false, mode: 'centre', circleMode: 'darkest', circleColour: 'invert', swap: true })
      expect(drawn(target)).toEqual([['fill', 245, 235, 225], ['square', 2, 2, 4]])
    })
  })
})
