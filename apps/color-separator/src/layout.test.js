import { describe, it, expect } from 'vitest'
import { fitSize, outputScale } from './layout.js'

describe('fitSize', () => {
  it('fits a landscape buffer inside the window minus the margin on each side', () => {
    expect(fitSize(2000, 1000, 1000, 800, 50)).toEqual({ width: 900, height: 450 })
  })

  it('fits a portrait buffer by height', () => {
    expect(fitSize(1000, 2000, 1000, 800, 50)).toEqual({ width: 350, height: 700 })
  })

  it('upscales a small buffer to fill the available space', () => {
    expect(fitSize(100, 100, 600, 400, 0)).toEqual({ width: 400, height: 400 })
  })

  it('never returns less than 1x1 (tiny window, huge margin)', () => {
    expect(fitSize(100, 100, 50, 50, 100)).toEqual({ width: 1, height: 1 })
  })
})

describe('outputScale', () => {
  it('scales the longest side to the output width', () => {
    expect(outputScale(200, 100, 2000)).toBe(10)
    expect(outputScale(100, 400, 2000)).toBe(5)
  })

  it('can scale down a large source', () => {
    expect(outputScale(4000, 3000, 2000)).toBe(0.5)
  })
})
