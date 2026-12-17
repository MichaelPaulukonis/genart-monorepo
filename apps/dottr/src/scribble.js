/*
This file contains functions for drawing 2d primitives with a handy sketchy look in p5.js.

Author: Janneck Wullschleger in 07/2016
Web: http://itsjw.de
Mail: jw@itsjw.de

Updated: 24.02.2017 to use with a reference to the p5 instance.
Just put it in as param to the constructor.

Much of the source code is taken from the handy library for processing,
written by Jo Wood, giCentre, City University London based on an idea by Nikolaus Gradwohl.
The handy library is licensed under the GNU Lesser General Public License: http://www.gnu.org/licenses/.

Source: https://github.com/generative-light/p5.scribble.js (MIT)

dottr port (2026-12), see docs/plans/10.dottr-scribble.md:
- ES module factory; draws on an injected target (p5 instance or p5.Graphics).
- p5 2.x: curveVertex -> splineVertex, with splineProperty('ends', EXCLUDE) per shape so the
  first and last vertices are control points only (the p5 1.x curveVertex behaviour).
  scribbleLine is all-spline: in 2.x a leading vertex() would become a separate point and a
  trailing vertex() a straight tail.
- Randomness comes from an injected rng (deterministic renders).
- Hachure: duplicate intersections (hatch line through a polygon vertex) are dropped and
  zero-length pairs skipped; gap is clamped >= 0.5 (gap <= 0 never terminates).
- Fixed upstream typo in Segment.compare (collinear branch compared x against y).
- Removed scribbleCurve / scribbleRoundedRect (unused) and the window fallback.
*/

const Relation = { LEFT: 1, RIGHT: 2, INTERSECTS: 3, AHEAD: 4, BEHIND: 5, SEPARATE: 6, UNDEFINED: 7 }

const EPS = 0.00001
const DUP_EPS = 1e-4 // px: intersections closer than this are the same point
const MIN_GAP = 0.5

export function createScribble (target, { rng = Math.random, roughness = 1, maxOffset = 2, exclude } = {}) {
  if (exclude === undefined) throw new Error('createScribble: exclude (p.EXCLUDE) is required')

  const bowing = 1
  const numEllipseSteps = 9
  const ellipseInc = (Math.PI * 2) / numEllipseSteps

  const getOffset = (minVal, maxVal) => roughness * (rng() * (maxVal - minVal) + minVal)

  const beginSpline = () => {
    target.beginShape()
    target.splineProperty('ends', exclude)
  }

  const buildEllipse = (cx, cy, rx, ry, offset, overlap) => {
    const radialOffset = getOffset(-0.5, 0.5) - Math.PI / 2

    beginSpline()
    target.splineVertex(getOffset(-offset, offset) + cx + 0.9 * rx * Math.cos(radialOffset - ellipseInc),
      getOffset(-offset, offset) + cy + 0.9 * ry * Math.sin(radialOffset - ellipseInc))

    for (let theta = radialOffset; theta < Math.PI * 2 + radialOffset - 0.01; theta += ellipseInc) {
      target.splineVertex(getOffset(-offset, offset) + cx + rx * Math.cos(theta),
        getOffset(-offset, offset) + cy + ry * Math.sin(theta))
    }

    target.splineVertex(getOffset(-offset, offset) + cx + rx * Math.cos(radialOffset + Math.PI * 2 + overlap * 0.5),
      getOffset(-offset, offset) + cy + ry * Math.sin(radialOffset + Math.PI * 2 + overlap * 0.5))

    target.splineVertex(getOffset(-offset, offset) + cx + 0.98 * rx * Math.cos(radialOffset + overlap),
      getOffset(-offset, offset) + cy + 0.98 * ry * Math.sin(radialOffset + overlap))

    target.splineVertex(getOffset(-offset, offset) + cx + 0.9 * rx * Math.cos(radialOffset + overlap * 0.5),
      getOffset(-offset, offset) + cy + 0.9 * ry * Math.sin(radialOffset + overlap * 0.5))
    target.endShape()
  }

  // Polygon-edge intersections of one hatch line, with duplicates (line through a vertex,
  // reported by both adjacent edges) dropped.
  const getIntersectingLines = (lineCoords, xCoords, yCoords) => {
    const intersections = []
    const s1 = new Segment(lineCoords[0], lineCoords[1], lineCoords[2], lineCoords[3])
    const n = xCoords.length

    for (let i = 0; i < n; i++) {
      const s2 = new Segment(xCoords[i], yCoords[i], xCoords[(i + 1) % n], yCoords[(i + 1) % n])

      if (s1.compare(s2) === Relation.INTERSECTS) {
        const x = s1.getIntersectionX()
        const y = s1.getIntersectionY()
        const dup = intersections.some(([px, py]) => Math.abs(px - x) < DUP_EPS && Math.abs(py - y) < DUP_EPS)
        if (!dup) intersections.push([x, y])
      }
    }
    return intersections
  }

  const scribbleLine = (x1, y1, x2, y2) => {
    const lenSq = (x1 - x2) * (x1 - x2) + (y1 - y2) * (y1 - y2)
    let offset = maxOffset

    if (maxOffset * maxOffset * 100 > lenSq) {
      offset = Math.sqrt(lenSq) / 10
    }

    const divergePoint = 0.2 + rng() * 0.2
    let midDispX = bowing * maxOffset * (y2 - y1) / 200
    let midDispY = bowing * maxOffset * (x1 - x2) / 200
    midDispX = getOffset(-midDispX, midDispX)
    midDispY = getOffset(-midDispY, midDispY)

    target.noFill()

    const pass = (o) => {
      beginSpline()
      target.splineVertex(x1 + getOffset(-o, o), y1 + getOffset(-o, o))
      target.splineVertex(x1 + getOffset(-o, o), y1 + getOffset(-o, o))
      target.splineVertex(midDispX + x1 + (x2 - x1) * divergePoint + getOffset(-o, o),
        midDispY + y1 + (y2 - y1) * divergePoint + getOffset(-o, o))
      target.splineVertex(midDispX + x1 + 2 * (x2 - x1) * divergePoint + getOffset(-o, o),
        midDispY + y1 + 2 * (y2 - y1) * divergePoint + getOffset(-o, o))
      target.splineVertex(x2 + getOffset(-o, o), y2 + getOffset(-o, o))
      target.splineVertex(x2 + getOffset(-o, o), y2 + getOffset(-o, o))
      target.endShape()
    }

    pass(offset)
    pass(offset / 2)
  }

  // Centre-based rectangle.
  const scribbleRect = (x, y, w, h) => {
    const halfWidth = w / 2
    const halfHeight = h / 2
    const left = Math.min(x - halfWidth, x + halfWidth)
    const right = Math.max(x - halfWidth, x + halfWidth)
    const top = Math.min(y - halfHeight, y + halfHeight)
    const bottom = Math.max(y - halfHeight, y + halfHeight)

    scribbleLine(left, top, right, top)
    scribbleLine(right, top, right, bottom)
    scribbleLine(right, bottom, left, bottom)
    scribbleLine(left, bottom, left, top)
  }

  const scribbleEllipse = (x, y, w, h) => {
    let rx = Math.abs(w / 2)
    let ry = Math.abs(h / 2)

    rx += getOffset(-rx * 0.05, rx * 0.05)
    ry += getOffset(-ry * 0.05, ry * 0.05)

    buildEllipse(x, y, rx, ry, 0.5 * maxOffset, ellipseInc * getOffset(0.1, getOffset(0.4, 1)))
    buildEllipse(x, y, rx, ry, 0.75 * maxOffset, 0)
  }

  const scribbleFilling = (xCoords, yCoords, gap, angle) => {
    if (xCoords == null || yCoords == null || xCoords.length === 0 || yCoords.length === 0) {
      return
    }

    const safeGap = Math.max(MIN_GAP, gap)
    const hachureAngle = (angle % 180) * Math.PI / 180
    const cosAngle = Math.cos(hachureAngle)
    const sinAngle = Math.sin(hachureAngle)
    const tanAngle = Math.tan(hachureAngle)

    let left = xCoords[0]
    let right = xCoords[0]
    let top = yCoords[0]
    let bottom = yCoords[0]

    for (let i = 1; i < xCoords.length; i++) {
      left = Math.min(left, xCoords[i])
      right = Math.max(right, xCoords[i])
      top = Math.min(top, yCoords[i])
      bottom = Math.max(bottom, yCoords[i])
    }

    const it = new HachureIterator(top - 1, bottom + 1, left - 1, right + 1, safeGap, sinAngle, cosAngle, tanAngle)
    let rectCoords = null

    while ((rectCoords = it.getNextLine()) != null) {
      const lines = getIntersectingLines(rectCoords, xCoords, yCoords)

      for (let i = 0; i + 1 < lines.length; i += 2) {
        const [ax, ay] = lines[i]
        const [bx, by] = lines[i + 1]
        if ((ax - bx) * (ax - bx) + (ay - by) * (ay - by) < 1e-4) continue
        scribbleLine(ax, ay, bx, by)
      }
    }
  }

  return { scribbleLine, scribbleRect, scribbleEllipse, scribbleFilling }
}

function HachureIterator (top, bottom, left, right, gap, sinAngle, cosAngle, tanAngle) {
  let pos
  let deltaX, hGap
  let sLeft, sRight

  if (Math.abs(sinAngle) < 0.0001) {
    pos = left + gap
  } else if (Math.abs(sinAngle) > 0.9999) {
    pos = top + gap
  } else {
    deltaX = (bottom - top) * Math.abs(tanAngle)
    pos = left - Math.abs(deltaX)
    hGap = Math.abs(gap / cosAngle)
    sLeft = new Segment(left, bottom, left, top)
    sRight = new Segment(right, bottom, right, top)
  }

  this.getNextLine = function () {
    if (Math.abs(sinAngle) < 0.0001) {
      if (pos < right) {
        const line = [pos, top, pos, bottom]
        pos += gap
        return line
      }
    } else if (Math.abs(sinAngle) > 0.9999) {
      if (pos < bottom) {
        const line = [left, pos, right, pos]
        pos += gap
        return line
      }
    } else {
      let xLower = pos - deltaX / 2
      let xUpper = pos + deltaX / 2
      let yLower = bottom
      let yUpper = top

      if (pos < right + deltaX) {
        while ((xLower < left && xUpper < left) || (xLower > right && xUpper > right)) {
          pos += hGap
          xLower = pos - deltaX / 2
          xUpper = pos + deltaX / 2

          if (pos > right + deltaX) {
            return null
          }
        }

        const s = new Segment(xLower, yLower, xUpper, yUpper)

        if (s.compare(sLeft) === Relation.INTERSECTS) {
          xLower = s.getIntersectionX()
          yLower = s.getIntersectionY()
        }
        if (s.compare(sRight) === Relation.INTERSECTS) {
          xUpper = s.getIntersectionX()
          yUpper = s.getIntersectionY()
        }
        if (tanAngle > 0) {
          xLower = right - (xLower - left)
          xUpper = right - (xUpper - left)
        }

        const line = [xLower, yLower, xUpper, yUpper]
        pos += hGap
        return line
      }
    }
    return null
  }
}

function Segment (x1, y1, x2, y2) {
  let xi = Number.MAX_VALUE
  let yi = Number.MAX_VALUE

  const a = y2 - y1
  const b = x1 - x2
  const c = x2 * y1 - x1 * y2
  const undef = a === 0 && b === 0 && c === 0

  this.compare = function (otherSegment) {
    if (this.isUndefined() || otherSegment.isUndefined()) {
      return Relation.UNDEFINED
    }

    let grad1 = Number.MAX_VALUE
    let grad2 = Number.MAX_VALUE
    let int1 = 0
    let int2 = 0

    if (Math.abs(b) > EPS) {
      grad1 = -a / b
      int1 = -c / b
    }

    if (Math.abs(otherSegment.getB()) > EPS) {
      grad2 = -otherSegment.getA() / otherSegment.getB()
      int2 = -otherSegment.getC() / otherSegment.getB()
    }

    if (grad1 === Number.MAX_VALUE) {
      if (grad2 === Number.MAX_VALUE) {
        if (-c / a !== -otherSegment.getC() / otherSegment.getA()) {
          return Relation.SEPARATE
        }

        if ((y1 >= Math.min(otherSegment.getPy1(), otherSegment.getPy2())) &&
            (y1 <= Math.max(otherSegment.getPy1(), otherSegment.getPy2()))) {
          xi = x1
          yi = y1
          return Relation.INTERSECTS
        }

        if ((y2 >= Math.min(otherSegment.getPy1(), otherSegment.getPy2())) &&
            (y2 <= Math.max(otherSegment.getPy1(), otherSegment.getPy2()))) {
          xi = x2
          yi = y2
          return Relation.INTERSECTS
        }

        return Relation.SEPARATE
      }

      xi = x1
      yi = grad2 * xi + int2

      if (((y1 - yi) * (yi - y2) < -EPS) || ((otherSegment.getPy1() - yi) * (yi - otherSegment.getPy2()) < -EPS)) {
        return Relation.SEPARATE
      }

      if (Math.abs(otherSegment.getA()) < EPS) {
        if ((otherSegment.getPx1() - xi) * (xi - otherSegment.getPx2()) < -EPS) {
          return Relation.SEPARATE
        }
        return Relation.INTERSECTS
      }
      return Relation.INTERSECTS
    }

    if (grad2 === Number.MAX_VALUE) {
      xi = otherSegment.getPx1()
      yi = grad1 * xi + int1

      if (((otherSegment.getPy1() - yi) * (yi - otherSegment.getPy2()) < -EPS) || ((y1 - yi) * (yi - y2) < -EPS)) {
        return Relation.SEPARATE
      }

      if (Math.abs(a) < EPS) {
        if ((x1 - xi) * (xi - x2) < -EPS) {
          return Relation.SEPARATE
        }
        return Relation.INTERSECTS
      }
      return Relation.INTERSECTS
    }

    if (grad1 === grad2) {
      if (int1 !== int2) {
        return Relation.SEPARATE
      }

      if ((x1 >= Math.min(otherSegment.getPx1(), otherSegment.getPx2())) &&
        (x1 <= Math.max(otherSegment.getPx1(), otherSegment.getPx2()))) {
        xi = x1
        yi = y1
        return Relation.INTERSECTS
      }

      if ((x2 >= Math.min(otherSegment.getPx1(), otherSegment.getPx2())) &&
        (x2 <= Math.max(otherSegment.getPx1(), otherSegment.getPx2()))) {
        xi = x2
        yi = y2
        return Relation.INTERSECTS
      }

      return Relation.SEPARATE
    }

    xi = (int2 - int1) / (grad1 - grad2)
    yi = grad1 * xi + int1

    if (((x1 - xi) * (xi - x2) < -EPS) || ((otherSegment.getPx1() - xi) * (xi - otherSegment.getPx2()) < -EPS)) {
      return Relation.SEPARATE
    }
    return Relation.INTERSECTS
  }

  this.getPx1 = () => x1
  this.getPy1 = () => y1
  this.getPx2 = () => x2
  this.getPy2 = () => y2
  this.isUndefined = () => undef
  this.getA = () => a
  this.getB = () => b
  this.getC = () => c
  this.getIntersectionX = () => xi
  this.getIntersectionY = () => yi
}
