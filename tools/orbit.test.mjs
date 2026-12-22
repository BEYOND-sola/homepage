import test from 'node:test'
import assert from 'node:assert/strict'
import { cameraTime, orbitCamera, orbitDuration } from '../orbit.js'
import { filmLayout, bufferedAhead, canUseOriginal, createCycles } from '../cycles.js'
import { restoreTime } from '../cinema.js'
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
    assert.ok(orbitCamera(orbitDuration / 2, aspect, stacked).spin > frame.spin)
    assert.deepEqual(end, frame)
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
      if (t === 0 || t > orbitDuration - 0.2) assert.equal(blend, 0)
      if (t >= 1.8 && t <= orbitDuration - 1.8) assert.equal(blend, 1)
      if (cameraTime(t) >= 9.2 && cameraTime(t) <= 21.9) {
        assert.ok(y + h <= 1 + 1e-6 && x + w <= 1 + 1e-6, 'Mast entrance is clipped')
        if (cameraTime(t) >= 14) assert.ok(x >= -1e-6 && y >= -1e-6, 'Ring is clipped')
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
  assert.ok(canUseOriginal(1.5, orbitDuration - 1.5, false))
})

test('each return frame retraces its outbound frame, including the matte and glint', () => {
  const pivot = orbitDuration / 2
  assert.equal(orbitDuration, 55)
  for (let i = 0; i <= pivot * 24; i++) {
    const t = i / 24,
      back = orbitDuration - t
    for (const [aspect, stacked] of [
      [16 / 9, false],
      [390 / 844, true],
    ]) {
      const values = (t) => Object.values(filmLayout(t, aspect, stacked)).flat()
      const outbound = values(t)
      values(back).forEach((x, index) => assert.ok(Math.abs(outbound[index] - x) < 1e-9))
    }
    assert.ok(Math.abs(desktop(t).spin - desktop(back).spin) < 1e-9)
  }
  assert.ok(Math.abs(desktop(pivot).spin - desktop(pivot - 1 / 24).spin) < 0.00005)
})

test('old bookmarks keep the same leg and new bookmarks keep the exact playhead', () => {
  for (const [old, next] of [
    [0, 0],
    [23, 23],
    [50, 50],
    [54, 54],
    [57.5, 66],
    [61, 78],
    [75, 92],
    [85, 102],
    [95, 112],
    [156, 190],
  ]) {
    assert.equal(restoreTime(old, 3), next)
    assert.equal(restoreTime(next, 4), next)
  }
  assert.equal(restoreTime(32, 2), 78)
  assert.equal(restoreTime(NaN, 4), 0)
  assert.equal(restoreTime(-10, 3), 0)
})

function playerFixture(t) {
  const videos = []
  const createElement = () => {
    const movie = Object.assign(new EventTarget(), {
      paused: true,
      seeking: false,
      currentTime: 0,
      readyState: 4,
      buffered: { length: 0 },
      canPlayType: () => 'probably',
      load() {},
      removeAttribute(name) {
        delete this[name]
      },
      play() {
        this.paused = false
        return Promise.resolve()
      },
      pause() {
        this.paused = true
      },
    })
    videos.push(movie)
    return movie
  }
  const old = globalThis.document
  globalThis.document = { createElement }
  t.after(() => {
    if (old) globalThis.document = old
    else delete globalThis.document
  })
  const calls = []
  const gl = {
    getParameter: () => 4096,
    activeTexture() {},
    createTexture() {},
    bindTexture() {},
    texParameteri() {},
    texImage2D(...args) {
      if (args.at(-1)) calls.push(args.at(-1))
    },
  }
  return { gl, calls, videos }
}

test('high is the default and buffering or changing quality keeps the last Cycles image', (t) => {
  const { gl, calls, videos } = playerFixture(t)
  const movie = createCycles(gl, () => {})
  const high = videos.find((video) => video.src)
  assert.match(high.src, /orbit-cycles\.mp4/)
  const draw = (time) => movie.frame(time, true, 16 / 9, false)
  high.currentTime = 27
  const held = draw(27)
  assert.equal(held.blend, 1)
  high.readyState = 2
  assert.deepEqual(draw(27), held)
  assert.equal(movie.waiting, true)
  high.readyState = 1
  assert.deepEqual(draw(27.5), held)
  assert.equal(movie.waiting, true)
  assert.equal(calls.length, 1)
  movie.setQuality('auto')
  draw(27.5)
  const stream = videos.at(-1)
  assert.match(stream.src, /orbit-stream\.mp4/)
  assert.equal(calls.at(-1), stream)
  assert.equal(movie.waiting, false)
  movie.setQuality('high')
  draw(27.5)
  assert.equal(movie.waiting, true)
  assert.equal(calls.at(-1), stream)
  high.readyState = 4
  draw(27.5)
  assert.equal(calls.at(-1), high)
  assert.equal(movie.waiting, false)
  assert.equal(draw(null), null)
  high.readyState = 1
  assert.equal(draw(0), null)
})

test('auto tolerates a brief seek and can switch to 540p on a persistently slow link', (t) => {
  const { gl, calls, videos } = playerFixture(t)
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const movie = createCycles(gl, () => {}, 'auto')
  const stream = videos.at(-1)
  stream.currentTime = 28
  const shot = movie.frame(28, true, 16 / 9, false)
  stream.readyState = 1
  now = 900
  assert.deepEqual(movie.frame(28, true, 16 / 9, false), shot)
  assert.match(stream.src, /orbit-stream\.mp4/)
  now = 5600
  assert.deepEqual(movie.frame(28, true, 16 / 9, false), shot)
  assert.match(calls.at(-1).src, /orbit-low\.mp4/)
  assert.equal(stream.src, undefined)
  assert.equal(movie.waiting, false)
  movie.setQuality('high')
  movie.frame(28, true, 16 / 9, false)
  assert.match(calls.at(-1).src, /orbit-cycles\.mp4/)
})

test('2K is opt-in, preserves the held shot and stops downloads when leaving the mode', (t) => {
  const { gl, calls, videos } = playerFixture(t)
  const movie = createCycles(gl, () => {})
  const high = videos.at(-1)
  const draw = () => movie.frame(28, false, 16 / 9, false)
  const held = draw()
  assert.equal(movie.qhd, false)
  assert.equal(videos.filter((v) => v.src).length, 1)
  movie.setQuality('qhd')
  assert.equal(high.src, undefined)
  assert.deepEqual(draw(), held)
  const qhd = calls.at(-1)
  assert.match(qhd.src, /orbit-2k\.mp4/)
  assert.equal(qhd.currentTime, 28)
  qhd.readyState = 1
  assert.deepEqual(draw(), held)
  assert.equal(movie.waiting, true)
  movie.setQuality('auto')
  assert.deepEqual(draw(), held)
  assert.equal(qhd.src, undefined)
  assert.equal(movie.qhd, false)
  assert.equal(movie.waiting, false)
})

test('a small texture limit or a 2K decode failure uses the matching 1080p frame', (t) => {
  const { gl, calls, videos } = playerFixture(t)
  const movie = createCycles(gl, () => {}, 'qhd')
  assert.equal(movie.qhd, true)
  assert.equal(videos.filter((v) => v.src).length, 1)
  const frame = movie.frame(43, true, 16 / 9, false)
  const qhd = videos.at(-1)
  qhd.dispatchEvent(new Event('error'))
  assert.deepEqual(movie.frame(43, true, 16 / 9, false), frame)
  assert.equal(movie.qhd, false)
  assert.equal(qhd.src, undefined)
  assert.match(calls.at(-1).src, /orbit-cycles\.mp4/)
  gl.getParameter = () => 2560
  const smaller = createCycles(gl, () => {}, 'qhd')
  assert.equal(smaller.qhd, false)
  assert.match(videos.at(-1).src, /orbit-cycles\.mp4/)
})
