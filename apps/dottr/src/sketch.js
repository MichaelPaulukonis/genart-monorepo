import p5 from 'p5'

// Placeholder sketch (kwx.2): p5 2.x instance mode, draws the default image fit to window.
// Relative URL so it resolves under any deploy base path.
const DEFAULT_IMAGE = 'ciltone.jpeg'

const sketch = (p) => {
  let img = null

  const fitToWindow = () => {
    const scale = Math.min(p.windowWidth / img.width, p.windowHeight / img.height)
    return { w: Math.floor(img.width * scale), h: Math.floor(img.height * scale) }
  }

  p.setup = async () => {
    // p5 2.x: no preload; loadImage returns a promise
    img = await p.loadImage(DEFAULT_IMAGE)
    const { w, h } = fitToWindow()
    p.createCanvas(w, h)
    p.noLoop()
  }

  p.draw = () => {
    if (!img) return
    p.image(img, 0, 0, p.width, p.height)
  }

  p.windowResized = () => {
    if (!img) return
    const { w, h } = fitToWindow()
    p.resizeCanvas(w, h)
    p.redraw()
  }
}

new p5(sketch) // eslint-disable-line no-new
