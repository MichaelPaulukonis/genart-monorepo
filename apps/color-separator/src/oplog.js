// Op-chain undo. A chain is [{ op, settings }]: at most one from-source op
// followed by chained ops, with halftone strictly last. History is a stack of
// chain copies; replay rebuilds the image from the source, so undo never
// stores pixel snapshots. Pure: no p5.
import { clone } from './pixels.js'

export const FROM_SOURCE = ['rgb', 'cmyk', 'original', 'single', 'target', 'composite']
export const CHAINED = ['dither', 'patternDither', 'halftone']

const copyEntry = (entry) => ({ op: entry.op, settings: structuredClone(entry.settings) })
const copyChain = (chain) => chain.map(copyEntry)
const endsInHalftone = (chain) => chain.length > 0 && chain[chain.length - 1].op === 'halftone'

export const createHistory = ({ cap = 20 } = {}) => {
  let chain = []
  let past = []

  const current = () => copyChain(chain)

  const apply = (entry) => {
    const fromSource = FROM_SOURCE.includes(entry.op)
    if (!fromSource && !CHAINED.includes(entry.op)) throw new Error(`Unknown op: ${entry.op}`)
    if (!fromSource && endsInHalftone(chain)) return { ok: false, reason: 'after-halftone' }
    // One of each chained op per chain: edit() (and the sketch's chainEdits) address ops by name.
    if (!fromSource && chain.some((e) => e.op === entry.op)) return { ok: false, reason: 'already-in-chain' }

    past.push(copyChain(chain))
    if (past.length > cap) past.shift()
    chain = fromSource ? [copyEntry(entry)] : [...chain, copyEntry(entry)]
    return { ok: true }
  }

  // Control changes: replace the settings of the last entry with this op,
  // without pushing history, so slider drags neither fill the cap nor stack
  // duplicate ops, and a slider for one op never clobbers another op's settings.
  const edit = (op, settings) => {
    if (!FROM_SOURCE.includes(op) && !CHAINED.includes(op)) throw new Error(`Unknown op: ${op}`)
    const target = chain.findLast(entry => entry.op === op)
    if (!target) return { ok: false, reason: 'no-such-op' }
    target.settings = structuredClone(settings)
    return { ok: true }
  }

  const undo = () => {
    if (past.length === 0) return
    chain = past.pop()
  }

  const clear = () => {
    chain = []
    past = []
  }

  return { current, apply, edit, undo, clear }
}

// ops: { [opName]: (pixels, settings) => pixels }, halftone excluded.
// Returns { pixels, halftone: settings | null }; the renderer draws halftone.
export const replay = (source, chain, ops) => {
  let pixels = clone(source)
  let halftone = null
  chain.forEach((entry, i) => {
    if (entry.op === 'halftone') {
      if (i !== chain.length - 1) throw new Error('halftone must be the last op in a chain')
      halftone = entry.settings
      return
    }
    const fn = ops[entry.op]
    if (typeof fn !== 'function') throw new Error(`No op function for: ${entry.op}`)
    pixels = fn(pixels, entry.settings)
  })
  return { pixels, halftone }
}
