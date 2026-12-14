// Pure size maths for the display canvas (same as color-separator's layout.js fitSize).

// Gap between the display canvas and the window edges, in CSS px. Display only - saves come
// from the full-res buffer and are unaffected.
export const DISPLAY_MARGIN = 40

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
