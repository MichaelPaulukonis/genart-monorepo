import p5 from 'p5'
import { renderDots } from './renderer.js'

// Relative URL so it resolves under any deploy base path.
const DEFAULT_IMAGE = 'ciltone.jpeg'

// Spec defaults (docs/superpowers/specs/2026-12-11-dottr-import-design.md). UI/keys land in kwx.6.
const CONFIG = {
  cellsAcross: 40,
  inset: 0,
  outset: 4,
  margin: 0,
  circle: true,
  square: false,
  mode: 'average',
  background: '#000'
}

const sketch = (p) => {
  const state = {
    image: null,
    buffer: null,
    settings: { ...CONFIG }
  }

  // Display canvas: buffer aspect, fitted to the window. Keeps default pixel density so it's sharp on Retina.
  const fitDisplay = () => {
    const { width: bw, height: bh } = state.buffer
    const scale = Math.min(p.windowWidth / bw, p.windowHeight / bh)
    const w = Math.max(1, Math.floor(bw * scale))
    const h = Math.max(1, Math.floor(bh * scale))
    if (w !== p.width || h !== p.height) p.resizeCanvas(w, h, true)
  }

  // Re-render the dots into the buffer. Call after any image or settings change - never per frame.
  const rerender = () => {
    if (!state.image) return
    renderDots(state.buffer, state.image, state.settings)
    fitDisplay()
    p.redraw()
  }

  p.setup = async () => {
    p.createCanvas(p.windowWidth, p.windowHeight)
    // Buffer at density 1: otherwise Retina doubles the backing store and saves come out 2x upscaled.
    state.buffer = p.createGraphics(1, 1)
    state.buffer.pixelDensity(1)
    p.noLoop()

    try {
      // p5 2.x: no preload; loadImage returns a promise
      state.image = await p.loadImage(DEFAULT_IMAGE)
    } catch (err) {
      console.error('dottr: default image failed to load', err)
    }
    rerender()
  }

  p.draw = () => {
    if (!state.image) {
      p.background(0)
      p.fill(200)
      p.textAlign(p.CENTER, p.CENTER)
      p.text('Drop an image', p.width / 2, p.height / 2)
      return
    }
    p.clear()
    p.image(state.buffer, 0, 0, p.width, p.height)
  }

  p.windowResized = () => {
    if (state.image) fitDisplay()
    else p.resizeCanvas(p.windowWidth, p.windowHeight, true)
    p.redraw()
  }

  // Hook for kwx.6 (Tweakpane, keys, drop, save).
  p.dottr = { CONFIG, state, rerender }
}

new p5(sketch) // eslint-disable-line no-new
