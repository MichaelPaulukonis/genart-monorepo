// Draggable help dialog (#info-box), after color-separator's src/infobox.js (itself after dragline's)
// incl. the translate-baseline fix: a drag starts from the box's actual current translate (the CSS
// centering transform or a prior drag), not an assumed 0,0, so the first drag doesn't jump.

// CSS computed transform -> its translation. 'none' or anything unparseable -> 0,0.
export const parseTranslate = (transform) => {
  const match = String(transform || '').match(/matrix(3d)?\(([^)]+)\)/)
  if (!match) return { x: 0, y: 0 }
  const parts = match[2].split(',').map(Number)
  return match[1] ? { x: parts[12], y: parts[13] } : { x: parts[4], y: parts[5] }
}

// Fills `container` from controls.js KEY_HELP (the same list the Tweakpane help folder uses):
// one .key-group per group, each a heading plus a <ul> with one <kbd> per key.
export const renderKeyList = (container, keyHelp) => {
  container.replaceChildren(...keyHelp.map(({ group, keys }) => {
    const section = document.createElement('div')
    section.className = 'key-group'
    const heading = document.createElement('h5')
    heading.textContent = group
    const list = document.createElement('ul')
    list.append(...keys.map(([combo, desc]) => {
      const li = document.createElement('li')
      for (const k of combo.split(' ')) {
        const kbd = document.createElement('kbd')
        kbd.textContent = k
        li.append(kbd, ' ')
      }
      li.append(`- ${desc}`)
      return li
    }))
    section.append(heading, list)
    return section
  }))
}

// box: the #info-box element (starts with class 'hidden'). Wires its #close-info-box button and
// dragging. Returns { toggle, isOpen }.
export const createInfoBox = (box) => {
  let dragging = false
  let offsetX = 0
  let offsetY = 0

  box.setAttribute('role', 'dialog')

  const isOpen = () => !box.classList.contains('hidden')
  const toggle = () => box.classList.toggle('hidden')

  const closeButton = box.querySelector('#close-info-box')
  if (closeButton) closeButton.addEventListener('click', () => box.classList.add('hidden'))

  box.addEventListener('mousedown', (e) => {
    e.stopPropagation() // keep p5 from seeing it
    // Children are pointer-events: none (CSS) except links and the button, so this is a drag
    // only when the press lands on the box itself.
    if (e.target !== box) return
    const { x, y } = parseTranslate(window.getComputedStyle(box).transform)
    offsetX = e.clientX - x
    offsetY = e.clientY - y
    dragging = true
  })

  document.addEventListener('mousemove', (e) => {
    if (!dragging) return
    e.preventDefault()
    box.style.transform = `translate(${e.clientX - offsetX}px, ${e.clientY - offsetY}px)`
  })

  document.addEventListener('mouseup', () => { dragging = false })

  return { toggle, isOpen }
}
