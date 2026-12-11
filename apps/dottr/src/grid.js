// Pure grid math for dottr. See docs/superpowers/specs/2026-12-11-dottr-import-design.md.
// Canvas size is always derived from cols/rows (never cellsAcross) so margin and
// outset stay symmetric on both axes - the legacy sketch mixed the two.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

export function computeGrid ({ imageWidth, imageHeight, cellsAcross, outset, margin }) {
  const n = clamp(cellsAcross, 1, imageWidth)
  const cellSize = Math.floor(imageWidth / n)
  const cols = Math.floor(imageWidth / cellSize)
  const rows = Math.floor(imageHeight / cellSize)
  const step = cellSize + outset
  const offset = margin + outset + cellSize / 2

  const cells = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      cells.push({
        col,
        row,
        srcX: col * cellSize,
        srcY: row * cellSize,
        cx: offset + col * step,
        cy: offset + row * step
      })
    }
  }

  return {
    cellSize,
    cols,
    rows,
    canvasWidth: 2 * margin + cols * cellSize + (cols + 1) * outset,
    canvasHeight: 2 * margin + rows * cellSize + (rows + 1) * outset,
    cells
  }
}

// Output (buffer) size for a grid canvas: width becomes `outputWidth`, height keeps the aspect.
// The grid itself stays in source pixels; the renderer multiplies every position and size by `scale`,
// so the look is identical at any output size. Downscaling (outputWidth < canvasWidth) is allowed -
// nothing breaks, it's just a smaller save. Missing outputWidth = scale 1 (buffer matches the grid).
export function outputSize ({ canvasWidth, canvasHeight, outputWidth = canvasWidth }) {
  const scale = outputWidth / canvasWidth
  return {
    scale,
    width: Math.max(1, Math.round(canvasWidth * scale)),
    height: Math.max(1, Math.round(canvasHeight * scale))
  }
}
