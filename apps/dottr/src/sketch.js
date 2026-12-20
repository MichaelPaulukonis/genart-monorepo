import p5 from 'p5'
import { Pane } from 'tweakpane'
import '../../../libs/version-display/version-display.css'
import '../css/infobox.css'
import { createFilenamer, datestring, saveWithFallback, showErrorMessage } from '@genart/p5-utils'
import { renderDots } from './renderer.js'
import { fitSize, DISPLAY_MARGIN } from './layout.js'
import { applyKey, hasModifier, imageBaseName, debounce, MODES, BACKGROUNDS, KEY_HELP } from './controls.js'
import { createInfoBox, renderKeyList } from './infobox.js'
import { CIRCLE_COLOURS } from './circle-colour.js'
import {
  fitView, zoomLimits, clampView, sourceRect, zoomAt, zoomTo, panBy, wheelFactor, isCrisp,
  KEY_ZOOM_STEP
} from './viewport.js'

// Relative URL so it resolves under any deploy base path.
const DEFAULT_IMAGE = 'ciltone.jpeg'

// Spec: slider-triggered redraws debounced ~100ms.
const RERENDER_DEBOUNCE_MS = 100

// Output (saved) width bounds. Height follows the image aspect, so a portrait source at the max
// is ~6000x8900 (~53 MP, ~210 MB RGBA) - big enough for print, small enough to stay under browser
// canvas limits and keep re-renders tolerable.
const OUTPUT_WIDTH_MIN = 500
const OUTPUT_WIDTH_MAX = 6000

// Spec defaults (docs/superpowers/specs/2026-12-11-dottr-import-design.md).
const CONFIG = {
  outputWidth: 2000,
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
  circleMode: 'match',
  circleColour: 'same',
  ink: '#ffffff',
  swap: false,
  ring: false,
  seams: false,
  // Scribble (z): hand-drawn outline + hachure. Gap/weight are px at 2000 wide, scaled to outputWidth.
  scribble: false,
  roughness: 1,
  hachureGap: 3.5,
  hachureAngle: 135,
  // Per-cell hatch angle: swings up to angleJitter deg by noise of frequency angleScale.
  angleJitter: 0,
  angleScale: 0.15,
  circleAngleOffset: 0, // added to the circle's angle only; 90 = crosshatch vs the square
  squareOutline: false, // wobbly outline around the hatch; square looks better without
  circleOutline: true,
  scribbleWeight: 2,
  // Tone hatch: darkest shapes hatch at hachureGap, lightest at hachureGap * toneRange (1 = off).
  toneRange: 1,
  toneInvert: false, // light = tight, for dark backgrounds
  background: '#000'
}

// Namer per image: `dottr.<imageName>.<datestring()>-NNNNNN` so dropped images get their own names
// and a reload (new datestring) never overwrites earlier saves.
const namerFor = (imageName) => createFilenamer(`dottr.${imageName}.${datestring()}`)

const sketch = (p) => {
  const state = {
    image: null,
    buffer: null,
    settings: { ...CONFIG },
    namer: namerFor(imageBaseName(DEFAULT_IMAGE)),
    view: null, // { zoom, cx, cy } - see viewport.js; set to fit once the buffer exists
    drag: null // { id, x, y, view } while a pan drag is in progress
  }
  const infoBox = createInfoBox(document.getElementById('info-box'))
  renderKeyList(document.getElementById('info-keys'), KEY_HELP)
  // eslint-disable-next-line no-undef -- __APP_VERSION__ is injected by vite.config.js `define`
  document.getElementById('version-display').textContent = `v${__APP_VERSION__}`

  // Display canvas: buffer aspect, fitted inside the window with a margin. Default pixel density,
  // so it stays sharp on Retina.
  const fitDisplay = () => {
    const { width, height } = fitSize(state.buffer.width, state.buffer.height, p.windowWidth, p.windowHeight, DISPLAY_MARGIN)
    if (width !== p.width || height !== p.height) p.resizeCanvas(width, height, true)
  }

  // --- Zoom/pan view (plan 13). Canvas in CSS px, buffer in buffer px.
  const dims = () => ({
    canvasW: p.width,
    canvasH: p.height,
    bufferW: state.buffer.width,
    bufferH: state.buffer.height
  })
  const isZoomed = () => state.view.zoom > 1 + 1e-6
  const resetView = () => { state.view = fitView(dims()) }
  const clampCurrentView = () => {
    const d = dims()
    state.view = clampView(state.view, d, zoomLimits(d))
  }

  const updateCursor = () => {
    p.canvas.style.cursor = state.drag ? 'grabbing' : isZoomed() ? 'grab' : ''
  }

  // Called before anything else changes the view, so a stale drag start never snaps it back.
  const endDrag = () => {
    if (state.drag && p.canvas.hasPointerCapture(state.drag.id)) {
      p.canvas.releasePointerCapture(state.drag.id)
    }
    state.drag = null
    updateCursor()
  }

  // Pointer position in canvas CSS px. Not offsetLeft - wrong under the flex-centred body.
  const canvasPoint = (e) => {
    const r = p.canvas.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const onWheel = (e) => {
    if (!state.image || e.metaKey || e.altKey) return // leave to the browser
    e.preventDefault()
    endDrag()
    const factor = wheelFactor(e.deltaY, e.deltaMode, e.ctrlKey)
    if (factor === 1) return
    const { x, y } = canvasPoint(e)
    const d = dims()
    state.view = zoomAt(state.view, factor, x, y, d, zoomLimits(d))
    p.redraw()
  }

  const onPointerDown = (e) => {
    if (!state.image || e.button !== 0 || !isZoomed() || state.drag) return
    const { x, y } = canvasPoint(e)
    state.drag = { id: e.pointerId, x, y, view: state.view }
    p.canvas.setPointerCapture(e.pointerId)
    updateCursor()
  }

  const onPointerMove = (e) => {
    if (!state.drag || e.pointerId !== state.drag.id) return
    const { x, y } = canvasPoint(e)
    const d = dims()
    state.view = panBy(state.drag.view, x - state.drag.x, y - state.drag.y, d, zoomLimits(d))
    p.redraw()
  }

  const onPointerEnd = (e) => {
    if (state.drag && e.pointerId === state.drag.id) endDrag()
  }

  const installViewControls = () => {
    const c = p.canvas
    c.addEventListener('wheel', onWheel, { passive: false })
    c.addEventListener('pointerdown', onPointerDown)
    c.addEventListener('pointermove', onPointerMove)
    c.addEventListener('pointerup', onPointerEnd)
    c.addEventListener('pointercancel', onPointerEnd)
    c.addEventListener('lostpointercapture', onPointerEnd)
  }

  // Zoom keys: view only - no settings change, no rerender.
  const applyZoomKey = (result) => {
    if (!state.image) return
    endDrag()
    const d = dims()
    const limits = zoomLimits(d)
    if (result === 'zoomIn') state.view = zoomTo(state.view, state.view.zoom * KEY_ZOOM_STEP, d, limits)
    else if (result === 'zoomOut') state.view = zoomTo(state.view, state.view.zoom / KEY_ZOOM_STEP, d, limits)
    else if (result === 'zoomActual') state.view = zoomTo(state.view, limits.actual, d, limits)
    else if (result === 'zoomFit') state.view = fitView(d)
    p.redraw()
  }
  const ZOOM_RESULTS = ['zoomIn', 'zoomOut', 'zoomActual', 'zoomFit']

  // Re-render the dots into the buffer. Call after any image or settings change - never per frame.
  // The view survives unless the buffer size changes (then back to fit).
  const rerender = () => {
    if (!state.image) return
    const { width: oldW, height: oldH } = state.buffer
    // p.EXCLUDE is a Symbol the scribble splines need; p5.Graphics doesn't reliably expose it.
    renderDots(state.buffer, state.image, state.settings, { EXCLUDE: p.EXCLUDE })
    const sizeChanged = state.buffer.width !== oldW || state.buffer.height !== oldH
    fitDisplay()
    if (sizeChanged) {
      endDrag()
      resetView()
    }
    clampCurrentView()
    p.redraw()
  }
  const scheduleRerender = debounce(rerender, RERENDER_DEBOUNCE_MS)

  const buildPane = () => {
    const pane = new Pane({ title: 'dottr' })
    const s = state.settings
    pane.addBinding(s, 'cellsAcross', { label: 'cells across', min: 2, max: 200, step: 1 })
    pane.addBinding(s, 'inset', { label: 'inset %', min: 0, max: 99, step: 1 })
    pane.addBinding(s, 'outset', { label: 'outset px', min: 0, max: 100, step: 1 })
    pane.addBinding(s, 'margin', { label: 'margin px', min: 0, max: 200, step: 1 })
    pane.addBinding(s, 'outputWidth', { label: 'output width px', min: OUTPUT_WIDTH_MIN, max: OUTPUT_WIDTH_MAX, step: 100 })

    const shapes = pane.addFolder({ title: 'shapes' })
    shapes.addBinding(s, 'circle')
    shapes.addBinding(s, 'square')
    // seams: draw squares at raw fractional positions, so anti-aliasing leaves faint grid lines.
    shapes.addBinding(s, 'seams')

    pane.addBinding(s, 'mode', { options: Object.fromEntries(MODES.map((m) => [m, m])) })

    // Percentile mode: brightness rank (0 darkest, 100 brightest), plus a seeded noise wobble of
    // up to `jitter` percentile points whose patch size is `jitterScale` (fraction of the grid).
    const sampling = pane.addFolder({ title: 'sampling' })
    sampling.addBinding(s, 'percentile', { min: 0, max: 100, step: 1 })
    sampling.addBinding(s, 'jitter', { min: 0, max: 50, step: 1 })
    sampling.addBinding(s, 'jitterScale', { label: 'jitter scale', min: 0.01, max: 1, step: 0.01 })
    sampling.addBinding(s, 'seed', { step: 1 })

    // view: 'text' stops Tweakpane auto-detecting '#000' as a colour picker (which also rewrites it to
    // '#000000' and breaks the 'b' toggle); the string plugin then renders a list from `options`.
    pane.addBinding(s, 'background', { view: 'text', options: BACKGROUNDS })

    // Circle-on-top colour: own sampling mode ('match' = same as mode), a colour transform of
    // that sample, ink for the 'fixed' transform, and swap to trade square/circle colours.
    // ring: circle samples the inner disc, square the cell corners - only visible when the square
    // is drawn or swapped in, so it lives here rather than in 'sampling'.
    const listOf = (arr) => Object.fromEntries(arr.map((v) => [v, v]))
    const circle = pane.addFolder({ title: 'circle' })
    circle.addBinding(s, 'circleMode', { label: 'mode', options: listOf(['match', ...MODES]) })
    circle.addBinding(s, 'circleColour', { label: 'colour', options: listOf(CIRCLE_COLOURS) })
    circle.addBinding(s, 'ink')
    circle.addBinding(s, 'swap')
    circle.addBinding(s, 'ring', { label: 'core vs ring' })

    // Hand-drawn look: wobbly outline + parallel hatch lines in the shape's colour. seams is ignored.
    // Gap and weight are px at 2000 wide and scale with output width; seed also rerolls the wobble.
    const scribble = pane.addFolder({ title: 'scribble' })
    scribble.addBinding(s, 'scribble')
    scribble.addBinding(s, 'roughness', { min: 0, max: 5, step: 0.1 })
    scribble.addBinding(s, 'hachureGap', { label: 'hatch gap px', min: 1, max: 20, step: 0.5 })
    scribble.addBinding(s, 'hachureAngle', { label: 'hatch angle', min: 0, max: 180, step: 1 })
    scribble.addBinding(s, 'angleJitter', { label: 'angle jitter', min: 0, max: 90, step: 1 })
    scribble.addBinding(s, 'angleScale', { label: 'angle scale', min: 0.01, max: 1, step: 0.01 })
    scribble.addBinding(s, 'circleAngleOffset', { label: 'circle angle +', min: 0, max: 180, step: 1 })
    scribble.addBinding(s, 'squareOutline', { label: 'square outline' })
    scribble.addBinding(s, 'circleOutline', { label: 'circle outline' })
    scribble.addBinding(s, 'scribbleWeight', { label: 'weight px', min: 0.5, max: 8, step: 0.5 })
    scribble.addBinding(s, 'toneRange', { label: 'tone range', min: 1, max: 10, step: 0.5 })
    scribble.addBinding(s, 'toneInvert', { label: 'tone invert' })

    // One sub-folder per key group, one read-only row per key; label = key, value = what it does.
    const help = pane.addFolder({ title: 'help', expanded: false })
    for (const { group, keys } of KEY_HELP) {
      const folder = help.addFolder({ title: group })
      for (const [key, desc] of keys) {
        folder.addBinding({ v: desc }, 'v', { label: key, readonly: true, interval: 0 })
      }
    }
    help.addBinding({ v: 'image anywhere' }, 'v', { label: 'drop', readonly: true, interval: 0 })

    // Any binding change (slider drag, toggle, list, or pane.refresh after a key) -> one debounced render.
    pane.on('change', scheduleRerender)
    return pane
  }

  const save = () => {
    if (!state.image) return
    saveWithFallback(p, state.buffer, `${state.namer()}.png`)
  }

  const onKeyDown = (e) => {
    if (hasModifier(e)) return
    // Don't hijack typing in Tweakpane's number fields.
    const tag = e.target && e.target.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    const result = applyKey(e.key, state.settings, CONFIG)
    if (result === 'save') save()
    else if (result === 'help') infoBox.toggle()
    else if (ZOOM_RESULTS.includes(result)) applyZoomKey(result)
    else if (result === 'changed') {
      state.pane.refresh()
      scheduleRerender()
    }
  }

  const loadDroppedFile = async (file) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      showErrorMessage(`Not an image: ${file.name}`)
      return
    }
    const url = URL.createObjectURL(file)
    try {
      // p5 2.x: loadImage returns a promise (no callback form needed)
      state.image = await p.loadImage(url)
      state.namer = namerFor(imageBaseName(file.name))
      // New image always starts at fit, even at the same size (rerender only resets on a size change).
      endDrag()
      resetView()
      rerender()
    } catch (err) {
      console.error('dottr: dropped image failed to load', err)
      showErrorMessage(`Could not load ${file.name}`)
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  // Window-level so a drop beside a scaled-down canvas doesn't navigate the tab away.
  const installDrop = () => {
    window.addEventListener('dragover', (e) => e.preventDefault())
    window.addEventListener('drop', (e) => {
      e.preventDefault()
      loadDroppedFile(e.dataTransfer && e.dataTransfer.files[0])
    })
  }

  p.setup = async () => {
    p.createCanvas(p.windowWidth, p.windowHeight)
    // Buffer at density 1: otherwise Retina doubles the backing store and saves come out 2x upscaled.
    state.buffer = p.createGraphics(1, 1)
    state.buffer.pixelDensity(1)
    resetView()
    p.noLoop()

    state.pane = buildPane()
    window.addEventListener('keydown', onKeyDown)
    installDrop()
    installViewControls()

    try {
      // p5 2.x: no preload; loadImage returns a promise
      state.image = await p.loadImage(DEFAULT_IMAGE)
    } catch (err) {
      console.error('dottr: default image failed to load', err)
      showErrorMessage('Default image failed to load - drop an image')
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
    const d = dims()
    // Every draw: resizeCanvas resets context state. density = real backing store per CSS px.
    p.drawingContext.imageSmoothingEnabled = !isCrisp(state.view, d, p.canvas.width / p.width)
    updateCursor()
    const { sx, sy, sw, sh } = sourceRect(state.view, d)
    // Source rect is in buffer px only because the buffer is at pixelDensity(1).
    p.image(state.buffer, 0, 0, p.width, p.height, sx, sy, sw, sh)
  }

  p.windowResized = () => {
    if (state.image) {
      endDrag()
      fitDisplay()
      clampCurrentView()
    } else p.resizeCanvas(p.windowWidth, p.windowHeight, true)
    p.redraw()
  }

  // Debug/test handle.
  p.dottr = { CONFIG, state, rerender }
}

// Production: no Friendly Error System. p5 2.4 FES wrongly rejects a Graphics in the 9-arg image()
// and, in the minified build, then throws while formatting the warning (null stack frame),
// killing draw. In dev it only logs the bogus warning. Also skips per-call validation cost.
if (import.meta.env.PROD) p5.disableFriendlyErrors = true

new p5(sketch) // eslint-disable-line no-new
