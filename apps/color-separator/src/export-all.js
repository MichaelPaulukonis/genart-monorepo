// Export-all (x key, plan 07 step 11): one PNG per separation channel, each drawn in its ink.
// Pure planning and orchestration here; the sketch supplies replay, the renderer and the save.
//
// Channels: the enabled composite rows if the chain starts with composite, else C M Y K in
// process inks. Each channel's mask goes through the rest of the chain on its own (dither,
// pattern dither; a trailing halftone is drawn per channel), so the files can differ from the
// merged on-screen preview.
import { INKS } from './inks.js'
import { FROM_SOURCE } from './oplog.js'
import { FAMILY_CHANNELS, activeRows, rowMask } from './composite.js'
import { maskToPixels, pixelsToMask } from './pixels.js'

const PROCESS_CHANNELS = FAMILY_CHANNELS.cmyk.map((channel, i) => ({
  family: 'cmyk', channel, ink: INKS.process[i].rgb, opacity: 1
}))

// Two rows on the same channel would overwrite each other's file: c, c-2, c-3.
const withNames = (channels) => {
  const seen = {}
  return channels.map((ch) => {
    seen[ch.channel] = (seen[ch.channel] || 0) + 1
    const n = seen[ch.channel]
    return { ...ch, name: n === 1 ? ch.channel : `${ch.channel}-${n}` }
  })
}

// chain: history.current(). Returns { channels: [{ name, family, channel, ink, opacity }], rest }
// where rest is the chain without its leading from-source op (the whole chain if it has none).
export const exportPlan = (chain) => {
  const [first] = chain
  const rest = first && FROM_SOURCE.includes(first.op) ? chain.slice(1) : chain
  const channels = first && first.op === 'composite'
    ? activeRows(first.settings).map((row) => ({
      family: first.settings.family, channel: row.channel, ink: row.ink, opacity: row.opacity
    }))
    : PROCESS_CHANNELS
  return {
    channels: withNames(channels.map((ch) => ({ ...ch, ink: [...ch.ink] }))),
    rest: structuredClone(rest)
  }
}

// stamp: one datestring per export run, so a second export never overwrites the first.
export const exportFilename = (stem, stamp, name) => `color-sep.${stem}.${stamp}.${name}.png`

// The channel as black-on-white pixels, so the chained ops see what they see in the preview.
// Opacity lightens the mask, matching how the row looks in the composite.
export const channelSource = (source, { family, channel, opacity }) =>
  maskToPixels(rowMask(source, family, channel, opacity))

// Pixel results come back black-on-white: re-ink them. Halftone results are tinted by the renderer.
export const tintResult = (result, ink) => result.halftone
  ? result
  : { pixels: maskToPixels(pixelsToMask(result.pixels), ink), halftone: null }

// Save channels one at a time with delayMs between saves (not after the last). A failing channel
// goes to onError and the rest continue. Returns the number saved.
export const runExport = async (channels, { exportOne, sleep, delayMs, onError }) => {
  let saved = 0
  for (let i = 0; i < channels.length; i++) {
    try {
      await exportOne(channels[i])
      saved++
    } catch (err) {
      onError(channels[i], err)
    }
    if (i < channels.length - 1) await sleep(delayMs)
  }
  return saved
}
