// Pure key/drop decisions and op-settings mapping. No p5, no DOM: unit-tested.
import { validateImageFile } from '@genart/p5-utils'

const OP_KEYS = {
  r: { op: 'rgb', channel: 'r' },
  g: { op: 'rgb', channel: 'g' },
  b: { op: 'rgb', channel: 'b' },
  c: { op: 'cmyk', channel: 'c' },
  m: { op: 'cmyk', channel: 'm' },
  y: { op: 'cmyk', channel: 'y' },
  k: { op: 'cmyk', channel: 'k' },
  o: { op: 'original' },
  a: { op: 'single' },
  e: { op: 'target' },
  d: { op: 'dither' },
  p: { op: 'patternDither' },
  h: { op: 'halftone' }
}

const FORM_TAGS = ['INPUT', 'TEXTAREA', 'SELECT']

export const MESSAGES = {
  afterHalftone: 'Halftone is the last step - undo (u) first',
  alreadyInChain: (op) => `${op} is already applied - undo (u) or start from a channel key`,
  templateMissing: (name) => `Pattern template "${name}" did not load`
}

// key: KeyboardEvent.key; modifiers: { metaKey, ctrlKey, altKey }; focusTag: document.activeElement.tagName.
// Returns { type: 'apply', op, channel? } | { type: 'undo' } | { type: 'save' } | { type: 'export' }
// | { type: 'help' } | null (not ours).
export const keyAction = (key, modifiers = {}, focusTag = '') => {
  // Browser/OS shortcuts (Cmd+R, Ctrl+S, Alt+...) must reach the browser.
  if (modifiers.metaKey || modifiers.ctrlKey || modifiers.altKey) return null
  // Don't hijack typing in Tweakpane fields.
  if (FORM_TAGS.includes(String(focusTag).toUpperCase())) return null
  if (key === 'Escape' || key === '?') return { type: 'help' }
  if (typeof key !== 'string' || key.length !== 1) return null
  const k = key.toLowerCase()
  if (k === 'u') return { type: 'undo' }
  if (k === 's') return { type: 'save' }
  if (k === 'x') return { type: 'export' }
  if (k === 'i') return { type: 'help' }
  const mapped = OP_KEYS[k]
  return mapped ? { type: 'apply', ...mapped } : null
}

// An op's full settings, from CONFIG-shaped app settings. `channel` only matters for rgb/cmyk
// (it comes from the key, not from settings). Always fresh copies, never live objects.
export const settingsFor = (op, s, channel) => {
  switch (op) {
    case 'rgb': return { channel }
    case 'cmyk': return { channel, threshold: s.threshold }
    case 'original': return {}
    case 'single': return { channel: s.singleChannel, ink: [...s.ink], threshold: s.threshold }
    case 'target': return { target: [...s.targetColor], threshold: s.threshold }
    case 'dither': return { type: s.ditherType, threshold: s.threshold }
    case 'patternDither': return { template: s.patternTemplate }
    case 'halftone': return { ...s.halftone }
    case 'composite': return structuredClone(s.composite)
    default: throw new Error(`No settings for op: ${op}`)
  }
}

export const entryFor = (action, s) => ({ op: action.op, settings: settingsFor(action.op, s, action.channel) })

// After a settings change: [op, settings] pairs for history.edit(), one per chain entry,
// each keeping its own channel (composite takes the whole live composite panel).
export const chainEdits = (chain, s) => chain
  .map((entry) => [entry.op, settingsFor(entry.op, s, entry.settings.channel)])

// Re-derive every chain op's settings from the global settings, in place (history.edit, no push).
// Run after a settings change and after undo: undo restores a past chain snapshot whose settings
// predate later control edits, but settings are global and undo only removes ops.
export const syncChain = (history, s) => {
  for (const [op, settings] of chainEdits(history.current(), s)) history.edit(op, settings)
}

// A settings patch must not select a template that failed to load (every replay would throw).
// Returns { patch } without patternTemplate in that case, and the missing name (else null).
export const dropMissingTemplate = (patch, templates) => {
  const name = patch.patternTemplate
  if (name === undefined || templates[name]) return { patch, missing: null }
  const rest = { ...patch }
  delete rest.patternTemplate
  return { patch: rest, missing: name }
}

// file: DOM File (or undefined). Returns { accept } or { accept: false, message }.
export const checkDrop = (file) => {
  if (!file) return { accept: false }
  const [kind, subtype = ''] = String(file.type || '').split('/')
  if (kind !== 'image') return { accept: false, message: `Not an image: ${file.name}` }
  // validateImageFile expects p5.File's `subtype`; a DOM File only has `type`.
  const result = validateImageFile({ subtype, name: file.name })
  return result.valid ? { accept: true } : { accept: false, message: result.message }
}

// 'photo.final.jpg' -> 'photo.final'; path-unsafe characters become '_'.
export const stemOf = (fileName) => {
  const base = String(fileName).replace(/\.[^.]+$/, '') || 'image'
  return base.replace(/[^\w.-]+/g, '_')
}
