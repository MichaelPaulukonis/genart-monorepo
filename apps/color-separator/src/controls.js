// Tweakpane 4 settings panel (plan 07 step 10) plus the pure helpers it uses.
// Controls bind to a flat `ui` proxy, never to state.settings: every change goes through
// applySettings(patch), so the pattern-template guard and the chain re-edit always run.
import { Pane } from 'tweakpane'
import { INKS } from './inks.js'
import { OUTPUT_WIDTH, PATTERN_TEMPLATES, SAMPLES } from './config.js'
import { DITHER_TYPES } from './dither.js'
import { SHAPES } from './halftone.js'

export const CUSTOM_INK = 'custom'

// Inks that print nothing visible on white paper; the free colour field still allows them.
const HIDDEN_INKS = ['WHITE', 'CLEARMEDIUM']

// Riso names are run-together uppercase (FLUORESCENTPINK). Peel known leading words off, then
// title-case the rest. Ordered so longer words win (MEDIUM before nothing shorter, etc.).
const PREFIXES = ['FLUORESCENT', 'RASPBERRY', 'METALLIC', 'FEDERAL', 'BRIGHT', 'HUNTER', 'MEDIUM', 'MARINE', 'LIGHT', 'CLEAR', 'KELLY', 'SMOKY', 'OLIVE', 'DARK', 'FLAT', 'RISO', 'SKY', 'SEA']

const titleCase = (word) => word.charAt(0) + word.slice(1).toLowerCase()

export const inkLabel = (name) => {
  if (name !== name.toUpperCase() || name.startsWith('#')) return name
  const words = []
  let rest = name
  for (;;) {
    const prefix = PREFIXES.find((p) => rest.startsWith(p) && rest.length > p.length)
    if (!prefix) break
    words.push(prefix)
    rest = rest.slice(prefix.length)
  }
  words.push(rest)
  return words.map(titleCase).join(' ')
}

const FAMILY_LABELS = { process: 'Process', riso: 'Riso', neon: 'Neon' }

// [{ key: 'riso:FLUORESCENTPINK', label: 'Riso: Fluorescent Pink', rgb }] in INKS order.
export const INK_PRESETS = Object.entries(INKS).flatMap(([family, inks]) => inks
  .filter((ink) => !(family === 'riso' && HIDDEN_INKS.includes(ink.name)))
  .map((ink) => ({ key: `${family}:${ink.name}`, label: `${FAMILY_LABELS[family]}: ${inkLabel(ink.name)}`, rgb: ink.rgb })))

// Tweakpane list options. Duplicate colours (CRANBERRY = RASPBERRYRED) stay as separate entries.
export const inkOptions = () => [
  { text: '(custom)', value: CUSTOM_INK },
  ...INK_PRESETS.map((p) => ({ text: p.label, value: p.key }))
]

const sameRgb = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2]

export const presetKeyFor = (rgb) => {
  const found = INK_PRESETS.find((p) => sameRgb(p.rgb, rgb))
  return found ? found.key : CUSTOM_INK
}

export const toColor = ([r, g, b]) => ({ r, g, b })

const byte = (v) => Math.min(255, Math.max(0, Math.round(v)))
export const toRgb = ({ r, g, b }) => [byte(r), byte(g), byte(b)]

// Output width (longest side) clamped to OUTPUT_WIDTH and snapped to its step.
// `clamped` says whether the value was out of range, so the caller can show a status note.
export const clampOutputWidth = (value) => {
  const { min, max, step } = OUTPUT_WIDTH
  if (!Number.isFinite(value)) return { value: min, clamped: true }
  const bounded = Math.min(max, Math.max(min, value))
  return { value: Math.round(bounded / step) * step, clamped: bounded !== value }
}

// Combine two settings patches; halftone merges one level deep (as applySettings does).
export const mergePatch = (a, b) => {
  const out = { ...a, ...b }
  if (a.halftone || b.halftone) out.halftone = { ...a.halftone, ...b.halftone }
  return out
}

// Coalesce settings patches to one flush per animation frame. The batch is a preview only if
// every patch in it was (mid-drag), so a release (Tweakpane `last`) always renders full size.
export const createFrameBatcher = (flush, raf = (cb) => window.requestAnimationFrame(cb)) => {
  let pending = null
  let preview = true
  return (patch, opts = {}) => {
    // AND over the frame: any full-size request (a release, a list pick) wins over drag previews.
    preview = preview && Boolean(opts.preview)
    if (pending) {
      pending = mergePatch(pending, patch)
      return
    }
    pending = patch
    raf(() => {
      const batch = pending
      const batchPreview = preview
      pending = null
      preview = true
      flush(batch, { preview: batchPreview })
    })
  }
}

// Does any op in the chain read the global threshold? FS and Atkinson dithers ignore it
// (decision-color-separator-dither-threshold), as do rgb, original, patternDither and a halftone
// without snap. The threshold slider is disabled when this is false. An empty chain counts as
// in use, so threshold can be set before the first key.
export const thresholdInUse = (chain) => chain.length === 0 || chain.some(({ op, settings = {} }) => {
  switch (op) {
    case 'cmyk':
    case 'single':
    case 'target':
      return true
    case 'dither':
      return settings.type === 'none' || settings.type === 'bayer'
    case 'halftone':
      return Boolean(settings.threshold)
    default:
      return false
  }
})

// Sample list value for "the source is a dropped file". Picking it does nothing.
export const DROPPED_IMAGE = ''
export const sampleOptions = () => [
  { text: '(dropped image)', value: DROPPED_IMAGE },
  ...SAMPLES.map((name) => ({ text: name, value: name }))
]

const DITHER_LABELS = { none: 'none (threshold)', bayer: 'Bayer', floydsteinberg: 'Floyd-Steinberg', atkinson: 'Atkinson' }
const listOf = (values, labels = {}) => values.map((v) => ({ text: labels[v] || v, value: v }))

// settings: the sketch's live state.settings (read once to seed the panel).
// applySettings(patch, { preview }): merge + re-edit chain + render. loadSample(name): reload source.
// showStatus(message): non-error note. Returns { pane, update(chain), setSample(name|null) } - call
// update after every render so the threshold slider's disabled state follows keys, undo and sample
// loads; setSample(null) after a drop, setSample(previous) after a failed sample load.
export const createControls = ({ settings, applySettings, loadSample, showStatus }) => {
  const pane = new Pane({ title: 'color-separator' })
  const ui = {
    threshold: settings.threshold,
    ditherType: settings.ditherType,
    patternTemplate: settings.patternTemplate,
    shape: settings.halftone.shape,
    gridSize: settings.halftone.gridSize,
    angle: settings.halftone.angle,
    snap: settings.halftone.threshold,
    singleChannel: settings.singleChannel,
    targetColor: toColor(settings.targetColor),
    inkPreset: presetKeyFor(settings.ink),
    ink: toColor(settings.ink),
    outputWidth: settings.outputWidth,
    sample: settings.sample
  }
  // True while we write the ui proxy from code, so the resulting change events are ignored.
  let syncing = false
  const sync = (binding, key, value) => {
    syncing = true
    ui[key] = value
    binding.refresh()
    syncing = false
  }

  // Bind ui[key]; toPatch(value) -> settings patch. Drag events (last: false) render a preview.
  const bind = (folder, key, params, toPatch) => {
    const binding = folder.addBinding(ui, key, params)
    binding.on('change', (ev) => {
      if (!syncing) push(toPatch(ev.value), { preview: !ev.last })
    })
    return binding
  }

  // A pattern template that failed to load is dropped by applySettings: show what's really in use.
  let templateBinding = null
  const push = createFrameBatcher((patch, opts) => {
    applySettings(patch, opts)
    if (ui.patternTemplate !== settings.patternTemplate) sync(templateBinding, 'patternTemplate', settings.patternTemplate)
  })

  const thresholdBinding = bind(pane, 'threshold', { min: 0, max: 255, step: 1 }, (v) => ({ threshold: v }))
  bind(pane, 'ditherType', { label: 'dither (d)', options: listOf(DITHER_TYPES, DITHER_LABELS) }, (v) => ({ ditherType: v }))
  templateBinding = bind(pane, 'patternTemplate', { label: 'pattern (p)', options: listOf(PATTERN_TEMPLATES) },
    (v) => ({ patternTemplate: v }))

  const colour = pane.addFolder({ title: 'colour' })
  bind(colour, 'singleChannel', { label: 'channel (a)', options: listOf(['r', 'g', 'b']) }, (v) => ({ singleChannel: v }))
  bind(colour, 'targetColor', { label: 'target (e)' }, (v) => ({ targetColor: toRgb(v) }))
  // Preset list and free colour field edit the same ink; each keeps the other in step.
  const inkColorBinding = colour.addBinding(ui, 'ink', { label: 'ink' })
  const presetBinding = colour.addBinding(ui, 'inkPreset', { label: 'ink preset', options: inkOptions() })
  presetBinding.on('change', (ev) => {
    if (syncing || ev.value === CUSTOM_INK) return
    const { rgb } = INK_PRESETS.find((p) => p.key === ev.value)
    sync(inkColorBinding, 'ink', toColor(rgb))
    push({ ink: [...rgb] })
  })
  inkColorBinding.on('change', (ev) => {
    if (syncing) return
    const rgb = toRgb(ev.value)
    sync(presetBinding, 'inkPreset', presetKeyFor(rgb))
    push({ ink: rgb }, { preview: !ev.last })
  })

  const halftone = pane.addFolder({ title: 'halftone (h)' })
  bind(halftone, 'shape', { options: listOf(SHAPES) }, (v) => ({ halftone: { shape: v } }))
  bind(halftone, 'gridSize', { label: 'grid size', min: 3, max: 100, step: 1 }, (v) => ({ halftone: { gridSize: v } }))
  bind(halftone, 'angle', { label: 'angle deg', min: 0, max: 180, step: 1 }, (v) => ({ halftone: { angle: v } }))
  bind(halftone, 'snap', { label: 'snap to threshold' }, (v) => ({ halftone: { threshold: v } }))

  const output = pane.addFolder({ title: 'output' })
  const widthBinding = output.addBinding(ui, 'outputWidth', { label: 'width px (longest side)', ...OUTPUT_WIDTH })
  widthBinding.on('change', (ev) => {
    if (syncing) return
    const { value, clamped } = clampOutputWidth(ev.value)
    if (value !== ev.value) sync(widthBinding, 'outputWidth', value)
    if (clamped) showStatus(`Output width clamped to ${value} px (longest side, ${OUTPUT_WIDTH.min}-${OUTPUT_WIDTH.max})`)
    push({ outputWidth: value }, { preview: !ev.last })
  })
  const sampleBinding = output.addBinding(ui, 'sample', { label: 'sample image', options: sampleOptions() })
  sampleBinding.on('change', (ev) => {
    if (!syncing && ev.value !== DROPPED_IMAGE) loadSample(ev.value)
  })
  // Show what's really loaded: null = a dropped file; after a failed load, the previous sample.
  const setSample = (name) => sync(sampleBinding, 'sample', name || DROPPED_IMAGE)

  const update = (chain) => {
    thresholdBinding.disabled = !thresholdInUse(chain)
  }

  return { pane, update, setSample }
}
