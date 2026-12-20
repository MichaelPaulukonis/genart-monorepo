import { describe, it, expect, beforeEach } from 'vitest'
import { parseTranslate, createInfoBox, renderKeyList } from './infobox.js'
import { KEY_HELP } from './controls.js'

describe('parseTranslate', () => {
  it('is 0,0 for none or unparseable', () => {
    expect(parseTranslate('none')).toEqual({ x: 0, y: 0 })
    expect(parseTranslate('')).toEqual({ x: 0, y: 0 })
    expect(parseTranslate(undefined)).toEqual({ x: 0, y: 0 })
  })

  it('reads the translation from a 2D matrix', () => {
    expect(parseTranslate('matrix(1, 0, 0, 1, -350, -42.5)')).toEqual({ x: -350, y: -42.5 })
  })

  it('reads the translation from a 3D matrix', () => {
    const m = 'matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 12, 34, 0, 1)'
    expect(parseTranslate(m)).toEqual({ x: 12, y: 34 })
  })
})

describe('createInfoBox', () => {
  let box
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="info-box" class="hidden"><button id="close-info-box">Close</button></div>`
    box = document.getElementById('info-box')
  })

  it('toggles the hidden class', () => {
    const info = createInfoBox(box)
    info.toggle()
    expect(box.classList.contains('hidden')).toBe(false)
    expect(info.isOpen()).toBe(true)
    info.toggle()
    expect(box.classList.contains('hidden')).toBe(true)
    expect(info.isOpen()).toBe(false)
  })

  it('closes from the close button', () => {
    createInfoBox(box).toggle()
    document.getElementById('close-info-box').click()
    expect(box.classList.contains('hidden')).toBe(true)
  })

  it('marks the box as a dialog', () => {
    createInfoBox(box)
    expect(box.getAttribute('role')).toBe('dialog')
  })
})

describe('renderKeyList', () => {
  it('renders one headed group per KEY_HELP group, one item per key, one <kbd> per key', () => {
    const div = document.createElement('div')
    renderKeyList(div, KEY_HELP)
    const groups = [...div.querySelectorAll('.key-group')]
    expect(groups).toHaveLength(KEY_HELP.length)
    groups.forEach((section, g) => {
      expect(section.querySelector('h5').textContent).toBe(KEY_HELP[g].group)
      const items = [...section.querySelectorAll('li')]
      expect(items).toHaveLength(KEY_HELP[g].keys.length)
      items.forEach((li, i) => {
        const [keys, desc] = KEY_HELP[g].keys[i]
        expect([...li.querySelectorAll('kbd')].map((k) => k.textContent)).toEqual(keys.split(' '))
        expect(li.textContent.endsWith(`- ${desc}`)).toBe(true)
      })
    })
  })

  it('replaces existing groups rather than appending', () => {
    const div = document.createElement('div')
    renderKeyList(div, KEY_HELP)
    renderKeyList(div, KEY_HELP)
    expect(div.children).toHaveLength(KEY_HELP.length)
  })
})
