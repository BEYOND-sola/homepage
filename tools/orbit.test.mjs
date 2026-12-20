import test from 'node:test'
import assert from 'node:assert/strict'
import { orbitCamera, orbitDuration } from '../orbit.js'
import { navigatorModel } from '../navigator.js'

const parts = navigatorModel()
const desktop = (t) => orbitCamera(t, 16 / 9, false)

test('the planet pulls away before the mast enters and returns to the launch horizon', () => {
  assert.equal(desktop(0).globe[3], 0)
  assert.equal(desktop(orbitDuration).globe[3], 0)
  for (let t = 0; t <= 8; t += 0.1) assert.equal(desktop(t).visible, false)
  assert.equal(desktop(8).globe[3], 1)
  assert.equal(desktop(9).visible, true)
  assert.equal(desktop(orbitDuration).visible, false)
  assert.ok(desktop(15).eye[2] < 0)
  assert.ok(desktop(17).eye[2] > 0)
})

test('the final lens faces the ring and the mast projects straight down', () => {
  for (const [aspect, stacked] of [
    [16 / 9, false],
    [4 / 3, false],
    [21 / 9, false],
    [390 / 844, true],
  ]) {
    const frame = orbitCamera(24, aspect, stacked)
    const { eye, tilt, bank, focusX, focusY, focal, globe } = frame
    const r = focal / eye[2]
    const y = focusY - r * eye[1]
    assert.ok(Math.abs(tilt) + Math.abs(bank) + Math.abs(eye[0]) < 1e-6)
    assert.ok(eye[1] > 0 && globe[0] < focusX)
    assert.ok(focusX - (1.045 * r) / aspect > (stacked ? 0 : 0.5) && focusX + (1.045 * r) / aspect < 1)
    assert.ok(y - 1.045 * r > 0 && y + 1.045 * r < 1)
    const end = orbitCamera(31, aspect, stacked)
    assert.ok(end.spin > frame.spin)
    assert.deepEqual({ ...end, spin: frame.spin }, frame)
  }
})

// Check the actual triangles in the rotating assemblies. Project into
// screen-height units relative to the centre of the Earth. Each triangle
// must be separable from the disk by a face normal or a corner direction.
function clear(a, b, c, r) {
  const minX = Math.min(a[0], b[0], c[0]),
    maxX = Math.max(a[0], b[0], c[0])
  if (minX > r || maxX < -r) return true
  const minY = Math.min(a[1], b[1], c[1]),
    maxY = Math.max(a[1], b[1], c[1])
  if (minY > r || maxY < -r) return true
  function separated(x, y) {
    const reach = r * Math.hypot(x, y)
    const p = x * a[0] + y * a[1],
      q = x * b[0] + y * b[1],
      s = x * c[0] + y * c[1]
    return Math.min(p, q, s) > reach || Math.max(p, q, s) < -reach
  }
  for (const [v, w] of [
    [a, b],
    [b, c],
    [c, a],
  ]) {
    if (separated(v[0], v[1]) || separated(v[1] - w[1], w[0] - v[0])) return true
  }
  return false
}

test('Earth stays clear of the left aperture throughout the seven-second hold', () => {
  for (const { vertices, indices, count, spin } of parts) {
    for (let tick = 0; tick <= 7 * 12 * spin; tick++) {
      const { focusX, focusY, globe, focal, eye, spin: angle } = desktop(24 + tick / 12)
      const dx = ((focusX - globe[0]) * 16) / 9,
        dy = focusY - globe[1]
      for (let j = 0; j < count; j++) {
        const theta = angle * spin + (2 * Math.PI * j) / count
        const c = Math.cos(theta),
          s = Math.sin(theta)
        const points = []
        for (let k = 0; k < vertices.length; k += 7) {
          const x = vertices[k],
            y = vertices[k + 1],
            scale = focal / (eye[2] - vertices[k + 2])
          points.push([dx + (x * c - y * s) * scale, dy + (x * s + y * c - eye[1]) * scale])
        }
        for (let k = 0; k < indices.length; k += 3) {
          if (!clear(points[indices[k]], points[indices[k + 1]], points[indices[k + 2]], globe[2])) {
            assert.fail('Earth is occluded at ' + (24 + tick / 12) + 's')
          }
        }
      }
    }
  }
})
