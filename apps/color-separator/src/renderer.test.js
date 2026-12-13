import { describe, it, expect } from 'vitest'
import { createRenderer } from './renderer.js'
import { create } from './pixels.js'

// Fake p5.Graphics: records drawing calls as [name, ...args]; holds a real RGBA pixels array.
// resizeCanvas mimics a browser that resets density to 2 (worst case), so the renderer must re-assert 1.
const makeBuffer = (width = 1, height = 1, density = 1) => {
  const calls = []
  const buffer = { width, height, calls, density, pixels: new Uint8ClampedArray(width * height * 4) }
  const record = (name) => (...args) => { calls.push([name, ...args]) }
  for (const name of [
    'background', 'push', 'pop', 'translate', 'rotate', 'fill', 'noStroke',
    'rectMode', 'ellipseMode', 'rect', 'ellipse', 'image', 'smooth', 'noSmooth', 'loadPixels', 'updatePixels'
  ]) {
    buffer[name] = record(name)
  }
  buffer.resizeCanvas = (w, h) => {
    calls.push(['resizeCanvas', w, h])
    buffer.width = w
    buffer.height = h
    buffer.density = 2
    buffer.pixels = new Uint8ClampedArray(w * h * 4)
  }
  buffer.pixelDensity = (v) => {
    if (v === undefined) return buffer.density
    calls.push(['pixelDensity', v])
    buffer.density = v
    return buffer
  }
  return buffer
}

// Fake p5 instance: createImage returns a fake p5.Image.
const makeP = () => {
  const p = { created: 0 }
  p.createImage = (width, height) => {
    p.created++
    return {
      width,
      height,
      pixels: new Uint8ClampedArray(width * height * 4),
      loadPixels () {},
      updatePixels () {}
    }
  }
  return p
}

const named = (buffer, name) => buffer.calls.filter(([n]) => n === name)
const names = (buffer) => buffer.calls.map(([n]) => n)

// 4x2 mid-grey source: every cell has darkness > 0.
const GREY = create(4, 2, [128, 128, 128, 255])
const HALFTONE = { shape: 'circle', gridSize: 2, angle: 0, threshold: false }

describe('createRenderer', () => {
  describe('scale maths', () => {
    it('resizes the buffer to round(w*scale) x round(h*scale)', () => {
      const buffer = makeBuffer()
      createRenderer(makeP()).draw(buffer, { pixels: create(10, 3), halftone: null }, { scale: 2.55 })
      expect(named(buffer, 'resizeCanvas')).toEqual([['resizeCanvas', 26, 8]])
    })

    it('skips resize when the buffer is already the right size', () => {
      const buffer = makeBuffer(8, 4)
      createRenderer(makeP()).draw(buffer, { pixels: GREY, halftone: null }, { scale: 2 })
      expect(named(buffer, 'resizeCanvas')).toEqual([])
    })

    it('re-asserts pixelDensity(1) after a resize', () => {
      const buffer = makeBuffer()
      createRenderer(makeP()).draw(buffer, { pixels: GREY, halftone: null }, { scale: 2 })
      const n = names(buffer)
      expect(n.indexOf('pixelDensity')).toBeGreaterThan(n.indexOf('resizeCanvas'))
      expect(buffer.pixelDensity()).toBe(1)
    })

    it('never resizes below 1px', () => {
      const buffer = makeBuffer(5, 5)
      createRenderer(makeP()).draw(buffer, { pixels: create(1, 1), halftone: null }, { scale: 0.1 })
      expect(named(buffer, 'resizeCanvas')).toEqual([['resizeCanvas', 1, 1]])
    })
  })

  describe('pixel path', () => {
    it('calls noSmooth after the resize, then draws the image at buffer size', () => {
      const buffer = makeBuffer()
      createRenderer(makeP()).draw(buffer, { pixels: GREY, halftone: null }, { scale: 2 })
      const n = names(buffer)
      expect(n.indexOf('noSmooth')).toBeGreaterThan(n.indexOf('resizeCanvas'))
      expect(n.indexOf('noSmooth')).toBeLessThan(n.indexOf('image'))
      expect(named(buffer, 'smooth')).toEqual([])
      const [[, img, x, y, w, h]] = named(buffer, 'image')
      expect([img.width, img.height, x, y, w, h]).toEqual([4, 2, 0, 0, 8, 4])
      expect(Array.from(img.pixels.slice(0, 4))).toEqual([128, 128, 128, 255])
    })

    it('clears to white before drawing, even when the size is unchanged (transparent sources)', () => {
      const buffer = makeBuffer(8, 4)
      createRenderer(makeP()).draw(buffer, { pixels: GREY, halftone: null }, { scale: 2 })
      const n = names(buffer)
      expect(named(buffer, 'background')).toEqual([['background', 255]])
      expect(n.indexOf('background')).toBeLessThan(n.indexOf('image'))
    })

    it('reuses the scratch image while dimensions match, recreates when they change', () => {
      const p = makeP()
      const renderer = createRenderer(p)
      const buffer = makeBuffer()
      renderer.draw(buffer, { pixels: GREY, halftone: null }, { scale: 2 })
      renderer.draw(buffer, { pixels: GREY, halftone: null }, { scale: 3 })
      expect(p.created).toBe(1)
      renderer.draw(buffer, { pixels: create(5, 5), halftone: null }, { scale: 1 })
      expect(p.created).toBe(2)
    })

    it('does not apply ink (pixel ops already produced colour)', () => {
      const buffer = makeBuffer()
      createRenderer(makeP()).draw(buffer, { pixels: GREY, halftone: null }, { scale: 1, ink: [255, 0, 0] })
      const [[, img]] = named(buffer, 'image')
      expect(Array.from(img.pixels.slice(0, 4))).toEqual([128, 128, 128, 255])
      expect(named(buffer, 'updatePixels')).toEqual([])
    })
  })

  describe('halftone path', () => {
    it('smooth after resize, white background, black unstroked CENTER shapes', () => {
      const buffer = makeBuffer()
      createRenderer(makeP()).draw(buffer, { pixels: GREY, halftone: HALFTONE }, { scale: 2 })
      const n = names(buffer)
      expect(n.indexOf('smooth')).toBeGreaterThan(n.indexOf('resizeCanvas'))
      expect(n.indexOf('smooth')).toBeLessThan(n.indexOf('background'))
      expect(named(buffer, 'noSmooth')).toEqual([])
      expect(named(buffer, 'background')).toEqual([['background', 255]])
      expect(named(buffer, 'fill')).toEqual([['fill', 0]])
      expect(named(buffer, 'noStroke')).toHaveLength(1)
      expect(named(buffer, 'rectMode')).toEqual([['rectMode', 'center']])
      expect(named(buffer, 'ellipseMode')).toEqual([['ellipseMode', 'center']])
      expect(named(buffer, 'image')).toEqual([])
    })

    it('per cell: push, translate to scaled centre, rotate in radians, draw scaled shape at origin, pop', () => {
      const buffer = makeBuffer()
      createRenderer(makeP()).draw(buffer, { pixels: GREY, halftone: { ...HALFTONE, angle: 90 } }, { scale: 2 })
      const translates = named(buffer, 'translate')
      const rotates = named(buffer, 'rotate')
      const ellipses = named(buffer, 'ellipse')
      expect(translates.length).toBeGreaterThan(0)
      expect(rotates).toHaveLength(translates.length)
      expect(ellipses).toHaveLength(translates.length)
      rotates.forEach(([, a]) => expect(a).toBeCloseTo(Math.PI / 2))
      // darkness of luma 128 = 127/255; size = gridSize * scale * darkness
      const d = 2 * 2 * (127 / 255)
      ellipses.forEach(([, x, y, w, h]) => {
        expect([x, y]).toEqual([0, 0])
        expect(w).toBeCloseTo(d)
        expect(h).toBeCloseTo(d)
      })
      // each shape sits inside its own push/translate/rotate/.../pop
      const seq = names(buffer).filter(nm => ['push', 'translate', 'rotate', 'ellipse', 'pop'].includes(nm))
      const outer = seq.slice(1, -1) // first push / last pop wrap the whole screen
      for (let i = 0; i < outer.length; i += 5) {
        expect(outer.slice(i, i + 5)).toEqual(['push', 'translate', 'rotate', 'ellipse', 'pop'])
      }
    })

    it('scales cell centres by scale', () => {
      const buffer = makeBuffer()
      createRenderer(makeP()).draw(buffer, { pixels: GREY, halftone: HALFTONE }, { scale: 3 })
      // angle 0, gridSize 2 on 4x2, origin at centre (2,1): centres x in {0, 2}, y = 1
      const xs = named(buffer, 'translate').map(([, x, y]) => [x, y])
      expect(xs).toContainEqual([6, 3])
      expect(xs).toContainEqual([0, 3])
    })

    it('draws each shape part (cross = two rects)', () => {
      const buffer = makeBuffer()
      createRenderer(makeP()).draw(buffer, { pixels: GREY, halftone: { ...HALFTONE, shape: 'cross' } }, { scale: 1 })
      expect(named(buffer, 'rect')).toHaveLength(named(buffer, 'translate').length * 2)
      expect(named(buffer, 'ellipse')).toEqual([])
    })

    // Buffer pixels after drawing are whatever the fake holds: a dark grey (luma 50) pixel
    // and a light grey (luma 100) pixel, so threshold 80 splits them.
    const seed = (buffer) => {
      buffer.pixels.set([50, 50, 50, 255, 100, 100, 100, 255])
    }
    const drawSeeded = (threshold, ink) => {
      const buffer = makeBuffer(2, 1)
      const origLoad = buffer.loadPixels
      let seeded = false
      buffer.loadPixels = (...a) => { origLoad(...a); if (!seeded) { seed(buffer); seeded = true } }
      createRenderer(makeP()).draw(
        buffer,
        { pixels: create(2, 1, [0, 0, 0, 255]), halftone: { ...HALFTONE, threshold } },
        { scale: 1, ink, threshold: 80 }
      )
      return buffer
    }

    it('threshold on: snaps to 1-bit first, then tints dark -> ink, light -> paper', () => {
      // Yellow ink: if the tint came first, its high luma would be snapped to white.
      const buffer = drawSeeded(true, [255, 255, 0])
      expect(Array.from(buffer.pixels)).toEqual([255, 255, 0, 255, 255, 255, 255, 255])
      const n = names(buffer)
      expect(n.indexOf('loadPixels')).toBeGreaterThan(n.lastIndexOf('pop'))
      expect(n.indexOf('updatePixels')).toBeGreaterThan(n.indexOf('loadPixels'))
    })

    it('threshold off: tints continuously (no snap)', () => {
      const buffer = drawSeeded(false, [255, 0, 0])
      const px = Array.from(buffer.pixels)
      // luma 50: coverage 205 -> r 255, g/b = 255 - 205 = 50
      expect(px.slice(0, 4)).toEqual([255, 50, 50, 255])
      expect(px.slice(4, 8)).toEqual([255, 100, 100, 255])
    })

    it('defaults ink to black', () => {
      const buffer = makeBuffer(2, 1)
      buffer.loadPixels = () => buffer.pixels.set([50, 50, 50, 255, 100, 100, 100, 255])
      createRenderer(makeP()).draw(buffer, { pixels: create(2, 1, [0, 0, 0, 255]), halftone: { ...HALFTONE, threshold: true } }, { scale: 1 })
      // default threshold 80: luma 50 -> black, luma 100 -> white
      expect(Array.from(buffer.pixels)).toEqual([0, 0, 0, 255, 255, 255, 255, 255])
    })
  })
})
