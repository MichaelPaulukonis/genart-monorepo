// Pure key -> settings mapping and helpers. No p5, no DOM, so it's unit-testable.

import { CIRCLE_COLOURS } from './circle-colour.js'

export const MODES = ['centre', 'brightest', 'average', 'darkest', 'percentile']

export const BACKGROUNDS = { black: '#000', white: '#fff' }

// Single source for the key list: shown in the Tweakpane help folder and the help dialog (#info-box).
// Order is display order. A label with spaces lists several keys for one action.
export const KEY_HELP = [
  ['s', 'save PNG (full res)'],
  ['b', 'toggle background'],
  ['f', 'cycle sampling mode'],
  ['r', 'new seed'],
  ['1', 'toggle squares'],
  ['2', 'toggle circles'],
  ['c', 'cycle circle colour'],
  ['x', 'swap square/circle colours'],
  ['o', 'toggle core vs ring'],
  ['g', 'toggle seams (faint grid lines)'],
  ['z', 'toggle scribble (hand-drawn)'],
  ['= + -', 'zoom in / out'],
  ['0', 'actual size (1:1)'],
  ['9', 'fit whole image'],
  ['d', 'reset to defaults'],
  ['i ? Esc', 'toggle this help']
]

// Browser/OS shortcuts (Cmd+R, Ctrl+W, Alt+...) must reach the browser.
export const hasModifier = (e) => Boolean(e.metaKey || e.ctrlKey || e.altKey)

// Mutates `settings` for the given key. Returns 'save', 'help', 'changed', a zoom result
// ('zoomIn', 'zoomOut', 'zoomActual', 'zoomFit'; view state lives in the sketch, settings untouched),
// or null (key not ours).
export function applyKey (key, settings, defaults) {
  switch (key.toLowerCase()) {
    case 'i':
    case '?':
    case 'escape':
      return 'help'
    case 's':
      return 'save'
    case 'b':
      settings.background = settings.background === BACKGROUNDS.black ? BACKGROUNDS.white : BACKGROUNDS.black
      return 'changed'
    case 'f':
      settings.mode = MODES[(MODES.indexOf(settings.mode) + 1) % MODES.length]
      return 'changed'
    case 'r':
      settings.seed = Math.floor(Math.random() * 1e6)
      return 'changed'
    case '1':
      settings.square = !settings.square
      return 'changed'
    case '2':
      settings.circle = !settings.circle
      return 'changed'
    case 'c':
      settings.circleColour = CIRCLE_COLOURS[(CIRCLE_COLOURS.indexOf(settings.circleColour) + 1) % CIRCLE_COLOURS.length]
      return 'changed'
    case 'x':
      settings.swap = !settings.swap
      return 'changed'
    case 'o':
      settings.ring = !settings.ring
      return 'changed'
    case 'g':
      settings.seams = !settings.seams
      return 'changed'
    case 'z':
      settings.scribble = !settings.scribble
      return 'changed'
    case '=':
    case '+':
      return 'zoomIn'
    case '-':
      return 'zoomOut'
    case '0':
      return 'zoomActual'
    case '9':
      return 'zoomFit'
    case 'd':
      Object.assign(settings, defaults)
      return 'changed'
    default:
      return null
  }
}

// 'photo.final.jpg' -> 'photo.final'; strips path-unsafe chars so names stay filesystem-friendly.
export function imageBaseName (fileName) {
  const base = fileName.replace(/\.[^.]+$/, '') || 'image'
  return base.replace(/[^\w.-]+/g, '_')
}

export function debounce (fn, ms) {
  let timer = null
  return (...args) => {
    clearTimeout(timer)
    timer = setTimeout(() => fn(...args), ms)
  }
}
