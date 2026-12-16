// 2D value noise in [-1, 1] for percentile jitter. Hand-rolled because the renderer is
// p5-free (pure, unit-tested) and p5's noise() is global, instance-bound and seeded through
// noiseSeed(); it is also multi-octave and returns 0-1. Murmur3's fmix32 finalizer keeps the
// lattice free of diagonal artifacts, (0,0,0) non-zero and consecutive seeds uncorrelated.

// Value at an integer lattice corner, in [-1, 1].
export const latticeValue = (ix, iy, seed = 0) => {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^
    Math.imul((seed | 0) + 0x3c6ef372, 0x9e3779b1)
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 0xffffffff * 2 - 1
}

const smooth = (t) => t * t * (3 - 2 * t)
const lerp = (a, b, t) => a + (b - a) * t

// Smoothstep bilinear interpolation between the four surrounding lattice corners.
export const valueNoise2D = (x, y, seed = 0) => {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const tx = smooth(x - ix)
  const ty = smooth(y - iy)
  const top = lerp(latticeValue(ix, iy, seed), latticeValue(ix + 1, iy, seed), tx)
  const bottom = lerp(latticeValue(ix, iy + 1, seed), latticeValue(ix + 1, iy + 1, seed), tx)
  return lerp(top, bottom, ty)
}
