// Pure per-cell colour sampler for dottr. See docs/superpowers/specs/2026-12-11-dottr-import-design.md.
// Reads the flat RGBA array by index - no p5 colour objects or per-pixel allocation,
// so it stays cheap enough for per-frame use (video, phase 3).
//
// Circle membership is tested at pixel centres (x + 0.5, y + 0.5) so the inscribed
// circle is symmetric within the cell (integer coords would bias it up-left).
//
// 'percentile' picks the pixel at a luma rank (0 darkest, 100 brightest) via a
// counting sort on integer luma; pixels in the same bin count as equal.
//
// `region` picks which pixels an area mode reads: 'disc' (the inscribed circle) or
// 'corners' (the cell minus the disc). Same pixel-centre test, so the two partition
// the cell exactly. Unknown values act as 'disc'; 'centre' ignores region. An empty
// region (e.g. corners at cellSize <= 3) falls back to the centre pixel.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

function centrePixel (pixels, imageWidth, imageHeight, cx, cy) {
  const x = clamp(Math.floor(cx), 0, imageWidth - 1)
  const y = clamp(Math.floor(cy), 0, imageHeight - 1)
  const i = (y * imageWidth + x) * 4
  return [pixels[i], pixels[i + 1], pixels[i + 2]]
}

// Reused across calls (sampleCell is synchronous). `first` needs no reset: a bin's
// entry is only written when its count is 0, and only read when its count is > 0.
const counts = new Uint32Array(256)
const first = new Int32Array(256)

export function sampleCell (pixels, imageWidth, imageHeight, srcX, srcY, cellSize, mode, pct = 50, region = 'disc') {
  const r = cellSize / 2
  const cx = srcX + r
  const cy = srcY + r

  if (mode !== 'average' && mode !== 'brightest' && mode !== 'darkest' && mode !== 'percentile') {
    return centrePixel(pixels, imageWidth, imageHeight, cx, cy)
  }

  const r2 = r * r
  const corners = region === 'corners'
  const x0 = Math.max(0, srcX)
  const y0 = Math.max(0, srcY)
  const x1 = Math.min(imageWidth, srcX + cellSize)
  const y1 = Math.min(imageHeight, srcY + cellSize)

  let count = 0
  let sr = 0
  let sg = 0
  let sb = 0
  const darkest = mode === 'darkest'
  const percentile = mode === 'percentile'
  if (percentile) counts.fill(0)
  let best = darkest ? Infinity : -1
  let bi = -1

  for (let y = y0; y < y1; y++) {
    const dy = y + 0.5 - cy
    for (let x = x0; x < x1; x++) {
      const dx = x + 0.5 - cx
      const inside = dx * dx + dy * dy <= r2
      if (inside === corners) continue
      const i = (y * imageWidth + x) * 4
      const pr = pixels[i]
      const pg = pixels[i + 1]
      const pb = pixels[i + 2]
      count++
      if (mode === 'average') {
        sr += pr * pr
        sg += pg * pg
        sb += pb * pb
      } else {
        const luma = 0.299 * pr + 0.587 * pg + 0.114 * pb
        if (percentile) {
          const bin = clamp(Math.round(luma), 0, 255)
          if (counts[bin] === 0) first[bin] = i
          counts[bin]++
        } else if (darkest ? luma < best : luma > best) {
          best = luma
          bi = i
        }
      }
    }
  }

  if (count === 0) return centrePixel(pixels, imageWidth, imageHeight, cx, cy)

  if (mode === 'average') {
    return [Math.sqrt(sr / count), Math.sqrt(sg / count), Math.sqrt(sb / count)]
  }
  if (percentile) {
    const p = clamp(Number.isFinite(pct) ? pct : 50, 0, 100)
    const k = Math.round(p / 100 * (count - 1))
    let acc = 0
    for (let b = 0; b < 256; b++) {
      if ((acc += counts[b]) > k) {
        bi = first[b]
        break
      }
    }
  }
  return [pixels[bi], pixels[bi + 1], pixels[bi + 2]]
}
