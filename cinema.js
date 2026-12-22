import { filmVertex, filmFragment } from './lighting.js?v=return2'
import { createCycles } from './cycles.js?v=qhd1'
import { createWeather, weatherAt } from './weather.js?v=return2'
import { cameraTime, orbitCamera, orbitDuration, pullDuration, holdDuration } from './orbit.js?v=return1'
import { cloudFragment } from './clouds.js?v=weather'

const bookmark = 'beyond-flight-v2'
const route = [
  { still: 9, flight: 14 },
  { still: orbitDuration, flight: 14 },
  { still: 10, flight: 10 },
]
const orbitStart = route[0].still + route[0].flight
const cycle = route.reduce((sum, leg) => sum + leg.still + leg.flight, 0)

function position(time) {
  let local = time % cycle
  for (const [a, leg] of route.entries()) {
    if (local < leg.still + leg.flight) {
      const phase = Math.max(0, (local - leg.still) / leg.flight)
      const b = phase > 0 ? (a + 1) % route.length : a
      // Labels and meter change at the midpoint of each journey.
      const scene = phase < 0.5 ? a : b
      const inbound = route[(scene + route.length - 1) % route.length].flight / 2
      const elapsed = scene === a ? inbound + local : (phase - 0.5) * leg.flight
      const progress = elapsed / (inbound + route[scene].still + route[scene].flight / 2)
      return { a, b, phase, scene, progress }
    }
    local -= leg.still + leg.flight
  }
}

export function restoreTime(saved, version) {
  if (!Number.isFinite(saved) || saved < 0 || saved >= Number.MAX_SAFE_INTEGER) return 0
  if (version === 4) return saved
  if (version === 3) {
    // Scale only the former seven-second departure. Preserve the local
    // playhead in the launch, hold, descent and all subsequent laps.
    const turn = orbitStart + pullDuration + holdDuration
    const lap = saved % 95
    const offset = Math.min(1, Math.max(0, (lap - turn) / 7)) * (pullDuration - 7)
    return Math.floor(saved / 95) * cycle + lap + offset
  }
  const lap = saved % 66
  return Math.floor(saved / 66) * cycle + lap + (lap >= 32 ? orbitDuration - 9 : 0)
}

function readTime() {
  try {
    const { time, version } = JSON.parse(localStorage.getItem(bookmark)) || {}
    return restoreTime(time, version)
  } catch {
    /* Private browsing can deny access to storage. */
  }
  return 0
}

// The camera runs independently of the content panels, including their
// scroll and dialog states. Save flight time, not a slide number or wall time.
export function createCinema(
  canvas,
  frames,
  autoPlay,
  announce,
  quality = 'high',
  onBuffering = () => {},
  onFallback = () => {},
) {
  const meter = document.querySelector('.meter')
  const layer = canvas.parentElement
  const ready = frames.map(() => false)
  const failed = new Set()
  let time = readTime()
  let lastSave = time
  let playing = autoPlay
  let shown = -1
  let buffering = false
  let renderer,
    pending = 0,
    previous = null,
    mappedAt = null
  const surfaces = ['earth', 'earth-clouds'].map((name) => {
    const image = new Image()
    image.src = 'assets/' + name + '.jpg'
    return image
  })
  let haveMaps = false

  function save() {
    try {
      localStorage.setItem(bookmark, JSON.stringify({ time, playing, version: 4 }))
    } catch {
      /* Playback still works when storage is disabled. */
    }
    lastSave = time
  }

  function display(scene) {
    if (shown === scene) return
    shown = scene
    announce(scene)
  }

  function available(id) {
    return ready[id] || (id === 1 && renderer)
  }
  let fallback = 0
  function showPlate(scene) {
    if (fallback === scene) return
    fallback = scene
    frames.forEach((frame, index) => frame.classList.toggle('current', index === scene))
  }

  function draw(now) {
    pending = 0
    if (document.hidden) return
    if (playing && previous !== null && now - previous < 14) {
      refresh()
      return
    }
    // Shader compilation on a cold start can block the first paint for
    // several seconds. Never count that delay as part of a restored shot.
    const elapsed = previous !== null && playing ? (now - previous) / 1000 : 0
    const next = time + Math.min(elapsed, 0.1)
    const { a, b, phase, scene, progress } = position(next)
    // Reentry is entirely sky until the first break in the cloud deck.
    // Allow the desert plate to keep downloading during those six seconds.
    const skyOnly = renderer && a === 1 && b === 2 && phase < 0.428
    const incoming = skyOnly || available(b)
    if ((!available(a) && !failed.has(a)) || (!incoming && !failed.has(b))) {
      // Resume from the last rendered frame on decode, even on a slow
      // connection. Never persist unseen seconds or flash the orbit still.
      previous = null
      return
    }
    time = next
    previous = now
    display(scene)
    let rendered = false
    if (renderer && available(a) && incoming) {
      // Keep the camera paused in place while maps load on a still frame.
      const mapped = haveMaps ? (playing ? Math.min(1, (time - mappedAt) / 0.85) : 1) : 0
      rendered = renderer.draw(a, b, phase, time, mapped, playing)
    }
    if (quality === 'qhd' && !renderer?.movie?.qhd && !glLost) {
      setQuality('high')
      onFallback()
    }
    const waiting = renderer?.movie?.waiting ?? false
    if (waiting) previous = null
    if (waiting !== buffering) {
      buffering = waiting
      onBuffering(waiting)
    }
    if (!rendered) showPlate(scene)
    canvas.classList.toggle('ready', rendered)
    meter.style.setProperty('--progress', (0.1 + 0.9 * progress).toFixed(3))
    if (time - lastSave >= 1) save()
    if (playing) refresh()
  }

  function refresh() {
    if (!pending && !document.hidden) pending = requestAnimationFrame(draw)
  }
  function setPlaying(enabled) {
    playing = enabled
    if (!playing) renderer?.movie?.pause()
    layer.classList.toggle('still', !enabled)
    previous = null
    save()
    refresh()
  }
  function setQuality(mode) {
    quality = mode
    renderer?.movie?.setQuality(mode)
    refresh()
  }
  let glLost = false
  function setup() {
    glLost = false
    try {
      renderer = createRenderer(canvas, frames, refresh, quality)
      if (!renderer) return
      frames.forEach((image, i) => {
        if (ready[i]) renderer.upload(i, image)
      })
      if (haveMaps) surfaces.forEach((image, i) => renderer.upload(3 + i, image))
    } catch (error) {
      console.warn('Using the photographic backgrounds.', error)
      renderer = null
    }
    refresh()
  }

  display(position(time).scene)
  layer.classList.toggle('still', !playing)
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    glLost = true
    renderer?.movie?.release()
    renderer = null
    showPlate(shown)
    canvas.classList.remove('ready')
  })
  canvas.addEventListener('webglcontextrestored', setup)
  frames.forEach((image, i) => {
    image
      .decode()
      .then(() => {
        ready[i] = true
        renderer?.upload(i, image)
        refresh()
      })
      .catch(() => {
        failed.add(i)
        refresh()
      })
  })
  Promise.all(surfaces.map((image) => image.decode()))
    .then(() => {
      surfaces.forEach((image, i) => renderer?.upload(3 + i, image))
      haveMaps = true
      mappedAt = time
      refresh()
    })
    .catch(() => {
      /* Retain the original terrain. */
    })
  setup()
  showPlate(renderer && shown === 1 ? -1 : shown)
  new ResizeObserver(() => {
    renderer?.resize()
    refresh()
  }).observe(canvas)

  function leave() {
    renderer?.movie?.pause()
    cancelAnimationFrame(pending)
    pending = 0
    previous = null
    save()
  }
  window.addEventListener('pagehide', leave)
  window.addEventListener('pageshow', refresh)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) leave()
    else refresh()
  })
  refresh()
  return { setPlaying, setQuality }
}

function createRenderer(canvas, frames, refresh, quality) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    depth: true,
    stencil: false,
    powerPreference: 'low-power',
  })
  if (!gl) return null
  function program(vertex, fragment) {
    const result = gl.createProgram()
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(result, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(result)
    if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(result))
    const uniforms = {}
    for (let i = 0; i < gl.getProgramParameter(result, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(result, i)
      uniforms[name] = gl.getUniformLocation(result, name)
    }
    return { result, uniforms }
  }
  const film = program(filmVertex, filmFragment)
  const banks = program(filmVertex, cloudFragment)
  const weather = createWeather(gl, program)
  const u = film.uniforms
  gl.useProgram(film.result)
  ;[u.outgoing, u.incoming, u.earth, u.clouds, u.turbulence, u.atmosphere].forEach((slot, i) =>
    gl.uniform1i(slot, i),
  )

  const maps = Array.from({ length: 6 }, (_, i) => {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, i < 3 ? gl.CLAMP_TO_EDGE : gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, i === 5 ? gl.REPEAT : gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]))
    return texture
  })
  // Repeatable fields keep the same storm and shafts of light on reload.
  let seed = 1459
  function randomByte() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed >>> 24
  }
  const noise = Uint8Array.from({ length: 256 * 256 }, randomByte)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, noise)
  gl.generateMipmap(gl.TEXTURE_2D)
  const density = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_3D, density)
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texImage3D(
    gl.TEXTURE_3D,
    0,
    gl.R8,
    64,
    64,
    64,
    0,
    gl.RED,
    gl.UNSIGNED_BYTE,
    Uint8Array.from({ length: 64 ** 3 }, randomByte),
  )
  const vapor = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, vapor)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE)
  const buffer = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, vapor, 0)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  function upload(index, image) {
    gl.bindTexture(gl.TEXTURE_2D, maps[index])
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.generateMipmap(gl.TEXTURE_2D)
  }

  // Reproduce CSS object-fit:cover in image space, including the extra sky
  // above the planet on short phones. Light anchors stay in source coordinates.
  let crop, stacked, cloudWidth, cloudHeight
  let qhdCanvas = false
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    stacked = getComputedStyle(canvas).getPropertyValue('--stacked').trim() === '1'
    const budget = qhdCanvas ? 2560 * 1440 : 1920 * 1080
    const pixelRatio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(budget / (w * h)))
    canvas.width = Math.round(w * pixelRatio)
    canvas.height = Math.round(h * pixelRatio)
    gl.viewport(0, 0, canvas.width, canvas.height)
    // The volume only contains low frequency detail. Keep the rest of the
    // frame at full resolution, including project typography and stars.
    const ratio = Math.min(0.5, Math.sqrt(112000 / (canvas.width * canvas.height)))
    cloudWidth = Math.max(1, Math.round(canvas.width * ratio))
    cloudHeight = Math.max(1, Math.round(canvas.height * ratio))
    gl.bindTexture(gl.TEXTURE_2D, vapor)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cloudWidth, cloudHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    crop = frames.map((image) => {
      const [x, y] = getComputedStyle(image)
        .objectPosition.split(' ')
        .map((n) => parseFloat(n) / 100)
      const height = image.clientHeight
      const scale = Math.max(w / 2, height)
      return [
        (1 - w / (2 * scale)) * x,
        (1 - height / scale) * y - image.offsetTop / scale,
        w / (2 * scale),
        h / scale,
      ]
    })
  }
  resize()
  const movie = createCycles(gl, refresh, quality)
  function draw(a, b, p, t, blend, playing) {
    const useQhd = a === 1 && b === 1 && Boolean(movie?.qhd)
    if (qhdCanvas !== useQhd) {
      qhdCanvas = useQhd
      resize()
    }
    if (!crop) return false
    const air = weatherAt(a, b, p)
    const inCloud =
      air.snow + air.dust > 0 || (a !== b && (a === 0 ? p < 0.625 : a === 1 ? p > 0.19 && p < 0.92 : true))
    if (inCloud) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
      gl.viewport(0, 0, cloudWidth, cloudHeight)
      gl.useProgram(banks.result)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_3D, density)
      gl.uniform1i(banks.uniforms.field, 0)
      gl.uniform3f(banks.uniforms.leg, a, p, canvas.width / canvas.height)
      gl.uniform3f(banks.uniforms.storm, t, air.snow, air.dust)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, canvas.width, canvas.height)
    }
    const aspect = canvas.width / canvas.height
    const local = a === 1 && b === 1 ? (t % cycle) - orbitStart : null
    const insert = movie?.frame(local, playing, aspect, stacked)
    // Only the horizon is procedural. A cold seek without a decoded
    // picture uses the Cycles still until its matching frame arrives.
    if (local !== null && !insert && cameraTime(local) >= 1.78) return false
    gl.useProgram(film.result)
    gl.uniform1i(u.negative, 7)
    gl.uniform1f(u.exposureMix, insert?.blend ?? 0)
    if (insert) {
      gl.uniform4fv(u.gate, insert.rect)
      gl.uniform4fv(u.sphere, insert.earth)
      gl.uniform2fv(u.sourceSun, insert.sun)
    }
    const orbit = local !== null ? orbitCamera(local, aspect, stacked) : null
    if (orbit) {
      gl.uniform4fv(u.globe, orbit.globe)
      gl.uniform2fv(u.sunEnd, orbit.sun)
    }
    ;[a, b, 3, 4, 5].forEach((index, i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, maps[index])
    })
    gl.uniform4fv(u.rectA, crop[a])
    gl.uniform4fv(u.rectB, crop[b])
    gl.uniform2i(u.shots, a, b)
    gl.uniform1f(u.clock, t)
    gl.uniform1f(u.phase, p)
    gl.uniform1f(u.mapped, blend)
    gl.activeTexture(gl.TEXTURE5)
    gl.bindTexture(gl.TEXTURE_2D, vapor)
    gl.uniform1i(u.inCloud, inCloud ? 1 : 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    weather(air, t, insert)
    return true
  }
  return { resize, upload, draw, movie }
}
