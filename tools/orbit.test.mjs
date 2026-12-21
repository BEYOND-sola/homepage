import test from 'node:test'
import assert from 'node:assert/strict'
import { orbitCamera, orbitDuration } from '../orbit.js'
import { filmLayout, bufferedAhead, canUseOriginal, resumePoint } from '../cycles.js'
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

test('the Cycles plate is undistorted and covers the frame during the fly-through', () => {
  const wide = 16 / 9
  for (const [aspect, stacked] of [
    [wide, false],
    [21 / 9, false],
    [4 / 3, false],
    [390 / 844, true],
    [320 / 820, true],
    [3 / 4, true],
  ]) {
    for (let i = 0; i < orbitDuration * 24; i++) {
      const t = i / 24
      const {
        rect: [x, y, w, h],
        earth: [cx, cy, r],
        sun,
        blend,
      } = filmLayout(t, aspect, stacked)
      assert.ok(Math.abs(w * wide - h * aspect) < 1e-6)
      assert.ok(Math.hypot((sun[0] - cx) * wide, sun[1] - cy) >= r - 1e-6)
      if (t === 0 || t > 37.8) assert.equal(blend, 0)
      if (t >= 1.8 && t <= 36.2) assert.equal(blend, 1)
      if (t >= 9.2 && t <= 21.9) {
        assert.ok(y + h <= 1 + 1e-6 && x + w <= 1 + 1e-6, 'Mast entrance is clipped')
        if (t >= 14) assert.ok(x >= -1e-6 && y >= -1e-6, 'Ring is clipped')
      }
      if (t >= 24 && t <= 31) {
        const ringX = (0.752 - x) / w,
          ringY = (0.5 - y) / h
        const radius = (0.209 * wide) / h
        assert.ok(
          ringX - (radius * 1.045) / aspect > (stacked ? 0 : 0.5) && ringX + (radius * 1.045) / aspect < 1,
        )
        assert.ok(ringY - radius * 1.045 > 0 && ringY + radius * 1.045 < 1)
        assert.ok((cx - x) / w < ringX)
        assert.ok(Math.abs(r / h - orbitCamera(t, aspect, stacked).globe[2]) < 1e-6)
      }
    }
  }
})

test('a bookmark needs contiguous data, not buffered seconds from a different shot', () => {
  const spans = [
    [0, 4.8],
    [9, 13],
    [24, 29.4],
  ]
  const ranges = { length: spans.length, start: (i) => spans[i][0], end: (i) => spans[i][1] }
  assert.equal(bufferedAhead(ranges, 6), 0)
  assert.equal(bufferedAhead(ranges, 13), 0)
  assert.equal(bufferedAhead(ranges, 10), 3)
  assert.ok(canUseOriginal(bufferedAhead(ranges, 25), 25, false))
  assert.ok(!canUseOriginal(bufferedAhead(ranges, 28), 28, false))
  assert.ok(canUseOriginal(bufferedAhead(ranges, 28), 28, true))
  assert.ok(!canUseOriginal(bufferedAhead(ranges, 29.3), 29.3, true))
  assert.ok(canUseOriginal(1.5, 36.5, false))
})

test('a slow resume fetches an upcoming keyframe without crossing the cut', () => {
  assert.equal(resumePoint(23.5, 0.75), 26)
  assert.equal(resumePoint(26.3, 0.9), 28)
  assert.equal(resumePoint(37.2, 1.1), 37.2)
  for (let i = 0; i < 38 * 24; i++) {
    const time = i / 24,
      cue = resumePoint(time, 4)
    assert.ok(cue >= time && cue < orbitDuration)
    if (cue !== time) assert.equal(cue % 2, 0)
  }
})
