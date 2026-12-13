import p5 from 'p5'
import { createFilenamer, datestring, saveWithFallback, showErrorMessage } from '@genart/p5-utils'
import { CONFIG, PATTERN_TEMPLATES, DISPLAY_MARGIN, sampleUrl, templateUrl } from './config.js'
import { showStatus } from './status.js'
import { keyAction, entryFor, chainEdits, checkDrop, stemOf, dropMissingTemplate, MESSAGES } from './actions.js'
import { fitSize, outputScale } from './layout.js'
import { createOps } from './ops.js'
import { createHistory, replay } from './oplog.js'
import { createRenderer } from './renderer.js'
import { fromImage, flattenOnWhite } from './pixels.js'
import { decodeTemplate } from './dither.js'

// Filenames: color-sep.<stem>.<datestring>-NNNNNN.png. New datestring per source, so a
// reload or a new drop never overwrites earlier saves.
const namerFor = (stem) => createFilenamer(`color-sep.${stem}.${datestring()}`)

const sketch = (p) => {
  const state = {
    ready: false, // keys and drops are ignored until the sample and templates have loaded
    source: null, // Pixels of the loaded image
    stem: stemOf(CONFIG.sample),
    namer: null,
    history: createHistory({ cap: 20 }),
    settings: structuredClone(CONFIG), // live app settings; step 10 binds controls to this
    templates: {}, // { [filename]: decoded template }
    result: null, // last replay() result
    buffer: null // off-screen p5.Graphics at output scale, density 1
  }
  let renderer = null
  let ops = null

  // Display canvas: buffer aspect, fitted inside the window with a margin. Default pixel density,
  // so it stays sharp on Retina.
  const fitDisplay = () => {
    const { width, height } = fitSize(state.buffer.width, state.buffer.height, p.windowWidth, p.windowHeight, DISPLAY_MARGIN)
    if (width !== p.width || height !== p.height) p.resizeCanvas(width, height, true)
  }

  // Replay the chain from source, draw at output scale, show. Call after any change, never per frame.
  const rerender = () => {
    if (!state.source) return
    try {
      state.result = replay(state.source, state.history.current(), ops)
      const scale = outputScale(state.source.width, state.source.height, state.settings.outputWidth)
      renderer.draw(state.buffer, state.result, {
        scale,
        ink: state.settings.ink,
        threshold: state.settings.threshold
      })
      fitDisplay()
    } catch (err) {
      console.error('color-separator: render failed', err)
      showErrorMessage(`Render failed: ${err.message}`)
    }
    p.redraw()
  }

  // For controls (step 10): merge a settings patch (halftone merged one level deep), re-derive
  // the settings of every op in the current chain via history.edit (no history push), replay.
  // Controls that mutate state.settings in place can call it with no patch.
  const applySettings = (input = {}) => {
    const { patch, missing } = dropMissingTemplate(input, state.templates)
    if (missing) showStatus(MESSAGES.templateMissing(missing))
    const { halftone, ...rest } = patch
    Object.assign(state.settings, rest)
    if (halftone) Object.assign(state.settings.halftone, halftone)
    for (const [op, settings] of chainEdits(state.history.current(), state.settings)) {
      state.history.edit(op, settings)
    }
    rerender()
  }

  const setSource = (img, fileName) => {
    // Transparency -> paper once, here, so no op has to handle alpha.
    state.source = flattenOnWhite(fromImage(img))
    state.stem = stemOf(fileName)
    state.namer = namerFor(state.stem)
    state.history.clear()
    rerender()
  }

  const save = () => {
    if (!state.source) return
    saveWithFallback(p, state.buffer, `${state.namer()}.png`)
  }

  const runAction = (action) => {
    if (action.type === 'save') return save()
    if (!state.source) return
    if (action.type === 'undo') {
      state.history.undo()
      return rerender()
    }
    if (action.op === 'patternDither' && !state.templates[state.settings.patternTemplate]) {
      return showStatus(MESSAGES.templateMissing(state.settings.patternTemplate))
    }
    const outcome = state.history.apply(entryFor(action, state.settings))
    if (outcome.reason === 'after-halftone') return showStatus(MESSAGES.afterHalftone)
    if (outcome.reason === 'already-in-chain') return showStatus(MESSAGES.alreadyInChain(action.op))
    if (!outcome.ok) return
    rerender()
  }

  const onKeyDown = (e) => {
    // Held keys auto-repeat; one press = one op.
    if (!state.ready || e.repeat) return
    const focusTag = document.activeElement ? document.activeElement.tagName : ''
    const action = keyAction(e.key, e, focusTag)
    if (action) runAction(action)
  }

  const loadDroppedFile = async (file) => {
    const check = checkDrop(file)
    if (!check.accept) {
      if (check.message) showStatus(check.message)
      return
    }
    const url = URL.createObjectURL(file)
    try {
      // p5 2.x: loadImage returns a promise
      setSource(await p.loadImage(url), file.name)
    } catch (err) {
      console.error('color-separator: dropped image failed to load', err)
      showErrorMessage(`Could not load ${file.name}`)
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  // Window-level so a drop beside the inset canvas doesn't navigate the tab away.
  const installDrop = () => {
    window.addEventListener('dragover', (e) => e.preventDefault())
    window.addEventListener('drop', (e) => {
      e.preventDefault()
      if (!state.ready) return
      loadDroppedFile(e.dataTransfer && e.dataTransfer.files[0])
    })
  }

  // A failed template only disables that template for `p`; the rest of the app works.
  const loadTemplates = async () => {
    const results = await Promise.allSettled(PATTERN_TEMPLATES.map((name) => p.loadImage(templateUrl(name))))
    results.forEach((r, i) => {
      const name = PATTERN_TEMPLATES[i]
      try {
        if (r.status !== 'fulfilled') throw r.reason
        state.templates[name] = decodeTemplate(fromImage(r.value))
      } catch (err) {
        console.error(`color-separator: template ${name} failed`, err)
      }
    })
  }

  p.setup = async () => {
    p.createCanvas(p.windowWidth, p.windowHeight)
    // Buffer at density 1 (a new Graphics inherits the parent's density, 2 on Retina): its pixels
    // must map 1:1 to the pure pixel arrays, and saves must not come out 2x.
    state.buffer = p.createGraphics(1, 1)
    state.buffer.pixelDensity(1)
    renderer = createRenderer(p)
    p.noLoop()

    window.addEventListener('keydown', onKeyDown)
    installDrop()

    // p5 2.x: no preload; loadImage returns a promise
    const [sample] = await Promise.allSettled([p.loadImage(sampleUrl(CONFIG.sample)), loadTemplates()])
    ops = createOps(state.templates)
    if (sample.status === 'fulfilled') {
      setSource(sample.value, CONFIG.sample)
    } else {
      console.error('color-separator: default image failed to load', sample.reason)
      showErrorMessage('Default image failed to load - drop an image')
    }
    state.ready = true
    p.redraw()
  }

  p.draw = () => {
    if (!state.source) {
      p.background(34)
      p.fill(200)
      p.textAlign(p.CENTER, p.CENTER)
      p.text(state.ready ? 'Drop an image' : 'Loading...', p.width / 2, p.height / 2)
      return
    }
    p.clear()
    // Pixel results blit nearest-neighbour so dithers aren't blurred; halftone is smoothed.
    if (state.result && state.result.halftone) p.smooth()
    else p.noSmooth()
    p.image(state.buffer, 0, 0, p.width, p.height)
  }

  p.windowResized = () => {
    if (state.source) fitDisplay()
    else p.resizeCanvas(p.windowWidth, p.windowHeight, true)
    p.redraw()
  }

  // Debug/test handle; step 10 wires controls to applySettings.
  p.colorSep = { CONFIG, state, rerender, applySettings }
}

new p5(sketch) // eslint-disable-line no-new
