import p5 from 'p5'
import { showErrorMessage } from '@genart/p5-utils'

// Placeholder shell (plan 07 step 2): load the default sample and show it fitted to the window.
// Relative URL through encodeURI so it works under the GH Pages subpath and with odd filenames.
const DEFAULT_IMAGE = encodeURI('images/small.cmyk.png')

const sketch = (p) => {
  let img = null

  const fit = () => {
    if (!img) return p.resizeCanvas(p.windowWidth, p.windowHeight, true)
    const scale = Math.min(p.windowWidth / img.width, p.windowHeight / img.height)
    p.resizeCanvas(Math.max(1, Math.floor(img.width * scale)), Math.max(1, Math.floor(img.height * scale)), true)
  }

  p.setup = async () => {
    p.createCanvas(p.windowWidth, p.windowHeight)
    p.noLoop()
    try {
      // p5 2.x: no preload; loadImage returns a promise
      img = await p.loadImage(DEFAULT_IMAGE)
    } catch (err) {
      console.error('color-separator: default image failed to load', err)
      showErrorMessage('Default image failed to load')
    }
    fit()
    p.redraw()
  }

  p.draw = () => {
    p.background(255)
    if (img) p.image(img, 0, 0, p.width, p.height)
  }

  p.windowResized = () => {
    fit()
    p.redraw()
  }
}

new p5(sketch) // eslint-disable-line no-new
