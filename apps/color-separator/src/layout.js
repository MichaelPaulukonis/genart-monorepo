// Pure size maths for the display canvas and the output buffer.

// Largest size with the buffer's aspect that fits the window minus `margin` on every side.
export const fitSize = (bufferW, bufferH, windowW, windowH, margin = 0) => {
  const availW = Math.max(1, windowW - margin * 2)
  const availH = Math.max(1, windowH - margin * 2)
  const scale = Math.min(availW / bufferW, availH / bufferH)
  return {
    width: Math.max(1, Math.floor(bufferW * scale)),
    height: Math.max(1, Math.floor(bufferH * scale))
  }
}

// Output pixels per source pixel, so the longest side comes out at `outputWidth`.
// Clamping outputWidth to its bounds is the caller's job (step 10 control, with a status note).
export const outputScale = (w, h, outputWidth) => outputWidth / Math.max(w, h)

// Longest side while a slider is being dragged: halftone at full output width redraws every
// cell per change and lags; the release event (Tweakpane `last`) renders at full width.
export const PREVIEW_WIDTH = 1000

export const renderWidth = (outputWidth, preview = false) =>
  preview ? Math.min(outputWidth, PREVIEW_WIDTH) : outputWidth
