import { describe, it, expect } from 'vitest'
import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { SAMPLES, CONFIG, sampleUrl } from './config.js'

describe('SAMPLES', () => {
  it('lists exactly the images in public/images/', () => {
    // vitest runs from the app dir (project.json cwd); import.meta.url isn't file: under jsdom.
    const dir = resolve(process.cwd(), 'public/images')
    const files = readdirSync(dir).filter((f) => /\.(png|jpe?g)$/i.test(f)).sort()
    expect([...SAMPLES].sort()).toEqual(files)
  })

  it('includes the default sample', () => {
    expect(SAMPLES).toContain(CONFIG.sample)
  })

  it('encodes awkward names into URLs', () => {
    expect(sampleUrl("fire 'n ice08.jpg")).toBe("images/fire%20'n%20ice08.jpg")
  })
})
