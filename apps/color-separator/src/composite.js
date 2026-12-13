// Overprint composite: multiply inked layers over paper white.
// Layer: { mask, ink: [r,g,b], opacity } with a continuous 0..255 mask (255 = full ink).
// Per layer and channel: inked = lerp(255, ink, (mask/255) * opacity), out = out * inked / 255.
// Multiplication commutes, so layer order does not matter. Returns pixel data.

export const composite = (layers, w, h) => {
  const n = w * h
  const acc = new Float64Array(n * 3).fill(255)
  for (const { mask, ink, opacity } of layers) {
    if (mask.data.length !== n) {
      throw new Error(`composite: mask is ${mask.data.length} px, expected ${w}x${h}`)
    }
    for (let i = 0; i < n; i++) {
      const t = (mask.data[i] / 255) * opacity
      if (t === 0) continue
      const o = i * 3
      for (let c = 0; c < 3; c++) {
        const inked = 255 + (ink[c] - 255) * t
        acc[o + c] = acc[o + c] * inked / 255
      }
    }
  }
  const data = new Uint8ClampedArray(n * 4)
  for (let i = 0; i < n; i++) {
    data[i * 4] = acc[i * 3]
    data[i * 4 + 1] = acc[i * 3 + 1]
    data[i * 4 + 2] = acc[i * 3 + 2]
    data[i * 4 + 3] = 255
  }
  return { width: w, height: h, data }
}
