import { describe, it, expect } from 'vitest'
import { fitSize } from './layout.js'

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

  it('defaults to no margin', () => {
    expect(fitSize(200, 100, 1000, 800)).toEqual({ width: 1000, height: 500 })
  })

  it('never returns less than 1x1 (tiny window, huge margin)', () => {
    expect(fitSize(100, 100, 50, 50, 100)).toEqual({ width: 1, height: 1 })
  })
})
