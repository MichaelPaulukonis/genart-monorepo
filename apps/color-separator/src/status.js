// Non-error status notes in the local #status element (index.html styles it).
// @genart/p5-utils' showErrorMessage is error-styled; use that for real errors only.
let timer = null

export const showStatus = (message, duration = 2500) => {
  const el = document.getElementById('status')
  if (!el) return
  el.textContent = message
  el.classList.add('visible')
  clearTimeout(timer)
  timer = setTimeout(() => el.classList.remove('visible'), duration)
}
