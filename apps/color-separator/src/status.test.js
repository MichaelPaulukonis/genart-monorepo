import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { showStatus } from './status.js'

describe('showStatus', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="status"></div>'
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it('shows the message, then hides it after the duration', () => {
    showStatus('hello', 1000)
    const el = document.getElementById('status')
    expect(el.textContent).toBe('hello')
    expect(el.classList.contains('visible')).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(el.classList.contains('visible')).toBe(false)
  })

  it('a new message restarts the timer', () => {
    showStatus('one', 1000)
    vi.advanceTimersByTime(800)
    showStatus('two', 1000)
    vi.advanceTimersByTime(800)
    const el = document.getElementById('status')
    expect(el.textContent).toBe('two')
    expect(el.classList.contains('visible')).toBe(true)
  })

  it('is a no-op without a #status element', () => {
    document.body.innerHTML = ''
    expect(() => showStatus('x')).not.toThrow()
  })
})
