// Pure key -> settings mapping and helpers. No p5, no DOM, so it's unit-testable.

export const MODES = ['centre', 'brightest', 'average']

export const BACKGROUNDS = { black: '#000', white: '#fff' }

// Shown in the Tweakpane help folder; order is display order.
export const KEY_HELP = [
  ['s', 'save PNG (full res)'],
  ['b', 'toggle background'],
  ['f', 'cycle sampling mode'],
  ['1', 'toggle squares'],
  ['2', 'toggle circles'],
  ['d', 'reset to defaults']
]

// Browser/OS shortcuts (Cmd+R, Ctrl+W, Alt+...) must reach the browser.
export const hasModifier = (e) => Boolean(e.metaKey || e.ctrlKey || e.altKey)

// Mutates `settings` for the given key. Returns 'save', 'changed', or null (key not ours).
export function applyKey (key, settings, defaults) {
  switch (key.toLowerCase()) {
    case 's':
      return 'save'
    case 'b':
      settings.background = settings.background === BACKGROUNDS.black ? BACKGROUNDS.white : BACKGROUNDS.black
      return 'changed'
    case 'f':
      settings.mode = MODES[(MODES.indexOf(settings.mode) + 1) % MODES.length]
      return 'changed'
    case '1':
      settings.square = !settings.square
      return 'changed'
    case '2':
      settings.circle = !settings.circle
      return 'changed'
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
