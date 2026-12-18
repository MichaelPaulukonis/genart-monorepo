// Pure view maths for zoom/pan of the display canvas (no p5, no DOM). See plan 13.
//
// View state: { zoom, cx, cy } - zoom is a multiple of fit (1 = whole buffer visible),
// cx/cy the view centre in buffer px. Centre-based so resize and re-render stay stable.
// dims = { canvasW, canvasH, bufferW, bufferH } - canvas in CSS px, buffer in buffer px.
// The canvas has the buffer's aspect (layout.js fitSize), so the visible part of the buffer is
// a source rect stretched over the whole canvas. All functions return new objects.

export const MAX_CSS_PX_PER_BUFFER_PX = 16
export const KEY_ZOOM_STEP = 1.5
export const CRISP_EPSILON = 1e-6

// Wheel sensitivity: plain wheel vs trackpad pinch (ctrl-wheel sends small deltas).
const WHEEL_K = 0.002
const PINCH_K = 0.01
const DELTA_MODE_SCALE = [1, 16, 100] // pixels, lines, pages
const MIN_WHEEL_FACTOR = 0.5
const MAX_WHEEL_FACTOR = 2

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

export const fitView = (dims) => ({ zoom: 1, cx: dims.bufferW / 2, cy: dims.bufferH / 2 })

// zoom for a target CSS-px-per-buffer-px ratio r is r * bufferW / canvasW
export const zoomLimits = (dims) => {
  const perRatio = dims.bufferW / dims.canvasW
  const max = Math.max(1, MAX_CSS_PX_PER_BUFFER_PX * perRatio)
  return { min: 1, max, actual: clamp(perRatio, 1, max) }
}

const viewSize = (zoom, dims) => ({
  sw: Math.min(dims.bufferW, dims.bufferW / zoom),
  sh: Math.min(dims.bufferH, dims.bufferH / zoom)
})

// Clamp zoom to [min, max], then the centre so the source rect covers only buffer.
export const clampView = (view, dims, limits) => {
  const zoom = clamp(view.zoom, limits.min, limits.max)
  const { sw, sh } = viewSize(zoom, dims)
  return {
    zoom,
    cx: clamp(view.cx, sw / 2, dims.bufferW - sw / 2),
    cy: clamp(view.cy, sh / 2, dims.bufferH - sh / 2)
  }
}

// Visible buffer rect. Clamped independently of clampView so floating-point noise never
// yields an out-of-bounds drawImage source rect (Safari is picky).
export const sourceRect = (view, dims) => {
  const { sw, sh } = viewSize(view.zoom, dims)
  return {
    sx: clamp(view.cx - sw / 2, 0, dims.bufferW - sw),
    sy: clamp(view.cy - sh / 2, 0, dims.bufferH - sh),
    sw,
    sh
  }
}

// Zoom by `factor`, keeping the buffer point under canvas point (px, py) (CSS px) fixed.
export const zoomAt = (view, factor, px, py, dims, limits) => {
  const { sx, sy, sw, sh } = sourceRect(view, dims)
  const bx = sx + px * sw / dims.canvasW
  const by = sy + py * sh / dims.canvasH
  const zoom = clamp(view.zoom * factor, limits.min, limits.max)
  const next = viewSize(zoom, dims)
  const nsx = bx - px * next.sw / dims.canvasW
  const nsy = by - py * next.sh / dims.canvasH
  return clampView({ zoom, cx: nsx + next.sw / 2, cy: nsy + next.sh / 2 }, dims, limits)
}

// Zoom to an absolute level about the current centre (keys).
export const zoomTo = (view, zoom, dims, limits) =>
  clampView({ zoom, cx: view.cx, cy: view.cy }, dims, limits)

// Pan from the view captured at pointerdown by the total pointer delta (CSS px) since then.
export const panBy = (startView, dx, dy, dims, limits) => {
  const { sw, sh } = viewSize(startView.zoom, dims)
  return clampView({
    zoom: startView.zoom,
    cx: startView.cx - dx * sw / dims.canvasW,
    cy: startView.cy - dy * sh / dims.canvasH
  }, dims, limits)
}

// Zoom factor for one wheel event. exp() never goes negative for large deltas (unlike
// Mosaic's (h - deltaY) / h); clamped per event. 1 for horizontal-only scroll.
export const wheelFactor = (deltaY, deltaMode, ctrlKey) => {
  if (deltaY === 0) return 1
  const px = deltaY * (DELTA_MODE_SCALE[deltaMode] ?? 1)
  const k = ctrlKey ? PINCH_K : WHEEL_K
  return clamp(Math.exp(-px * k), MIN_WHEEL_FACTOR, MAX_WHEEL_FACTOR)
}

// density = canvas backing-store px per CSS px (p.canvas.width / p.width)
export const devicePxPerBufferPx = (view, dims, density) =>
  view.zoom * dims.canvasW * density / dims.bufferW

export const isCrisp = (view, dims, density) =>
  devicePxPerBufferPx(view, dims, density) >= 1 - CRISP_EPSILON
