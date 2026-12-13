import p5 from 'p5'
import '../../../libs/version-display/version-display.css'
import '../css/infobox.css'
import { createFilenamer, datestring, saveWithFallback, showErrorMessage } from '@genart/p5-utils'
import { CONFIG, PATTERN_TEMPLATES, DISPLAY_MARGIN, sampleUrl, templateUrl } from './config.js'
import { showStatus } from './status.js'
import { keyAction, entryFor, syncChain, checkDrop, stemOf, dropMissingTemplate, MESSAGES } from './actions.js'
import { fitSize, outputScale, renderWidth } from './layout.js'
import { createControls } from './controls.js'
import { createOps } from './ops.js'
import { createHistory, replay } from './oplog.js'
import { createRenderer } from './renderer.js'
import { fromImage, flattenOnWhite } from './pixels.js'
import { exportPlan, exportFilename, channelSource, tintResult, runExport } from './export-all.js'
import { decodeTemplate } from './dither.js'
import { createInfoBox } from './infobox.js'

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
  let controls = null
  let sampleToken = 0 // newest source request (sample pick or drop) wins; older loads are dropped
  let exporting = false // one export-all at a time
  const infoBox = createInfoBox(document.getElementById('info-box'))
  // eslint-disable-next-line no-undef -- __APP_VERSION__ is injected by vite.config.js `define`
  document.getElementById('version-display').textContent = `v${__APP_VERSION__}`

  // Display canvas: buffer aspect, fitted inside the window with a margin. Default pixel density,
  // so it stays sharp on Retina.
  const fitDisplay = () => {
    const { width, height } = fitSize(state.buffer.width, state.buffer.height, p.windowWidth, p.windowHeight, DISPLAY_MARGIN)
    if (width !== p.width || height !== p.height) p.resizeCanvas(width, height, true)
  }

  // Replay the chain from source, draw at output scale, show. Call after any change, never per frame.
  // preview: a slider is mid-drag - draw at a capped width; the release renders full size.
  const rerender = ({ preview = false } = {}) => {
    if (controls) controls.update(state.history.current())
    if (!state.source) return
    try {
      state.result = replay(state.source, state.history.current(), ops)
      const width = renderWidth(state.settings.outputWidth, preview)
      const scale = outputScale(state.source.width, state.source.height, width)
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

  // For controls (step 10, rAF-coalesced there): merge a settings patch (halftone merged one level
  // deep), re-derive the settings of every op in the current chain via history.edit (no history
  // push), replay. opts.preview is passed to rerender.
  const applySettings = (input = {}, opts = {}) => {
    const { patch, missing } = dropMissingTemplate(input, state.templates)
    if (missing) showStatus(MESSAGES.templateMissing(missing))
    const { halftone, ...rest } = patch
    Object.assign(state.settings, rest)
    if (halftone) Object.assign(state.settings.halftone, halftone)
    syncChain(state.history, state.settings)
    rerender(opts)
  }

  const setSource = (img, fileName) => {
    // Transparency -> paper once, here, so no op has to handle alpha.
    state.source = flattenOnWhite(fromImage(img))
    state.stem = stemOf(fileName)
    state.namer = namerFor(state.stem)
    state.history.clear()
    rerender()
  }

  // Sample-image dropdown: same path as the startup sample (flatten, clear history).
  const loadSample = async (name) => {
    const token = ++sampleToken
    const previous = state.settings.sample
    try {
      const img = await p.loadImage(sampleUrl(name))
      if (token !== sampleToken) return
      state.settings.sample = name
      setSource(img, name)
    } catch (err) {
      console.error(`color-separator: sample ${name} failed to load`, err)
      showErrorMessage(`Could not load ${name}`)
      if (token === sampleToken && controls) controls.setSample(previous)
    }
  }

  const save = () => {
    if (!state.source) return
    saveWithFallback(p, state.buffer, `${state.namer()}.png`)
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  // x: one PNG per channel, each through the rest of the chain, at full output size, in its ink.
  // Snapshot source, stem and chain first, so a drop or key mid-export doesn't mix images.
  const exportAll = async () => {
    if (!state.source || exporting) return
    const { channels, rest } = exportPlan(state.history.current())
    if (channels.length === 0) return showStatus('Export: no composite rows enabled')
    exporting = true
    const source = state.source
    const stem = state.stem
    const stamp = datestring()
    const fromComposite = state.history.current()[0]?.op === 'composite'
    const { threshold, outputWidth } = state.settings
    const scale = outputScale(source.width, source.height, outputWidth)
    const buffer = p.createGraphics(1, 1)
    buffer.pixelDensity(1)
    // Only a composite exports its own rows; anything else exports process C/M/Y/K plates.
    showStatus(fromComposite
      ? `Exporting ${channels.length} composite separations...`
      : 'Exporting process C/M/Y/K plates (apply a composite to export its rows)...')
    try {
      const saved = await runExport(channels, {
        exportOne: async (ch) => {
          const result = tintResult(replay(channelSource(source, ch), rest, ops), ch.ink)
          renderer.draw(buffer, result, { scale, ink: ch.ink, threshold })
          await saveWithFallback(p, buffer, exportFilename(stem, stamp, ch.name))
        },
        sleep,
        delayMs: CONFIG.EXPORT_DELAY_MS,
        onError: (ch, err) => {
          console.error(`color-separator: export of ${ch.name} failed`, err)
          showStatus(`Export of ${ch.name} failed: ${err.message}`)
        }
      })
      if (saved === channels.length) showStatus(`Exported ${saved} separations`)
    } finally {
      buffer.remove()
      exporting = false
    }
  }

  const runAction = (action) => {
    if (action.type === 'save') return save()
    if (action.type === 'export') return exportAll()
    if (!state.source) return
    if (action.type === 'undo') {
      state.history.undo()
      // The restored snapshot holds pre-edit settings; the panel shows the current ones.
      syncChain(state.history, state.settings)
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
    if (e.repeat) return
    const focusTag = document.activeElement ? document.activeElement.tagName : ''
    const action = keyAction(e.key, e, focusTag)
    if (!action) return
    // Help works while loading too.
    if (action.type === 'help') return infoBox.toggle()
    if (state.ready) runAction(action)
  }

  const loadDroppedFile = async (file) => {
    const check = checkDrop(file)
    if (!check.accept) {
      if (check.message) showStatus(check.message)
      return
    }
    const token = ++sampleToken // cancels any in-flight sample load
    const url = URL.createObjectURL(file)
    try {
      // p5 2.x: loadImage returns a promise
      const img = await p.loadImage(url)
      if (token !== sampleToken) return
      state.settings.sample = null
      setSource(img, file.name)
      if (controls) controls.setSample(null)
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
    controls = createControls({
      settings: state.settings,
      applySettings,
      loadSample,
      showStatus,
      applyComposite: () => { if (state.ready) runAction({ type: 'apply', op: 'composite' }) }
    })
    controls.update(state.history.current())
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

  // Debug/test handle.
  p.colorSep = { CONFIG, state, rerender, applySettings, loadSample }
}

new p5(sketch) // eslint-disable-line no-new
