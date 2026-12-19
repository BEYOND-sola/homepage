import { filmVertex, filmFragment, grainVertex, grainFragment } from './lighting.js'

const hold = 15
const dissolve = 2.4

// One playhead for the camera, the shader and the scene controls. A direction
// change during a dissolve can retrace the current shot without cutting away.
export function createCinema(canvas, frames, autoPlay, announce) {
  const meter = document.querySelector('.meter')
  const layer = canvas.parentElement
  const ready = frames.map(() => false)
  const failed = new Set()
  let from = 0,
    to = 0,
    target = 0,
    shown = 0
  let time = 0,
    travel = 0,
    elapsed = 0,
    previous = null
  let playing = autoPlay,
    visible = false,
    pending = 0
  let renderer,
    starting = false
  let surfaceStart = Infinity

  function display(index) {
    if (index === shown) return
    shown = index
    frames.forEach((frame, i) => frame.classList.toggle('current', index === i))
    announce(index)
  }

  function settle(index) {
    from = to = index
    travel = elapsed = 0
    display(index)
    startRenderer()
  }

  function step(offset) {
    if (failed.size === frames.length) return
    do {
      target = (target + offset + frames.length) % frames.length
    } while (failed.has(target))
    elapsed = 0
    if (ready[target] && !playing) settle(target)
    refresh()
  }

  function advance(dt) {
    if (from === to) {
      if (target === from && ready[from]) {
        elapsed += dt
        if (elapsed >= hold) step(1)
      }
      if (!ready[target] || target === from) return
      to = target
    }
    travel += (target === from ? -dt : dt) / dissolve
    if (travel <= 0) settle(from)
    else if (travel >= 1) settle(to)
    else display(travel < 0.5 ? from : to)
  }

  function draw(now) {
    pending = 0
    if (playing && previous !== null && now - previous < 14) {
      pending = requestAnimationFrame(draw)
      return
    }
    const dt = previous === null ? 0 : Math.min(0.1, (now - previous) * 0.001)
    previous = now
    if (playing) {
      time += dt
      advance(dt)
    }
    if (renderer && ready[from] && ready[to]) {
      renderer.draw(from, to, travel, time, Math.min(1, Math.max(0, time - surfaceStart)))
      canvas.classList.add('ready')
    }
    const progress = playing ? (shown === from ? 0.15 + Math.min(1, elapsed / hold) * 0.85 : 0.15) : 1
    meter.style.setProperty('--progress', progress.toFixed(3))
    if (playing && !pending) pending = requestAnimationFrame(draw)
  }

  function refresh() {
    if (!visible || document.hidden) {
      cancelAnimationFrame(pending)
      previous = null
      pending = 0
    } else if (!pending) pending = requestAnimationFrame(draw)
  }

  function startRenderer() {
    if (starting || !playing || !visible || !ready[shown]) return
    starting = true
    try {
      renderer = createRenderer(canvas, frames)
      if (!renderer) return // CSS still provides scene changes on non-WebGL devices.
      frames.forEach((image, i) => {
        if (ready[i]) renderer.upload(i, image)
      })
      const active = renderer
      const maps = ['earth', 'earth-clouds'].map((name) => {
        const image = new Image()
        image.src = 'assets/' + name + '.jpg'
        return image.decode().then(() => image)
      })
      Promise.all(maps)
        .then((images) => {
          if (renderer !== active) return
          images.forEach((image, i) => renderer.upload(3 + i, image))
          surfaceStart = time
          refresh()
        })
        .catch(() => {}) // The underlying planet remains visible without the maps.
    } catch (error) {
      console.warn('Using the photographic backgrounds.', error)
      renderer = null
    }
  }

  function setPlaying(enabled) {
    playing = enabled
    layer.classList.toggle('still', !enabled)
    if (!enabled) target = shown
    previous = null
    startRenderer()
    refresh()
  }
  setPlaying(autoPlay)
  frames.forEach((image, i) => {
    image
      .decode()
      .then(() => {
        ready[i] = true
        if (target === i && (!playing || failed.has(shown))) settle(i)
        if (renderer) renderer.upload(i, image)
        else startRenderer()
        refresh()
      })
      .catch(() => {
        failed.add(i)
        if (target === i) step(1)
        if (shown === i) {
          const fallback = ready.indexOf(true)
          if (fallback !== -1) settle(fallback)
        }
      })
  })
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    canvas.classList.remove('ready')
    renderer = null
    surfaceStart = Infinity
  })
  canvas.addEventListener('webglcontextrestored', () => {
    starting = false
    startRenderer()
    refresh()
  })
  new ResizeObserver(() => {
    renderer?.resize()
    refresh()
  }).observe(canvas)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    startRenderer()
    refresh()
  }).observe(canvas)
  document.addEventListener('visibilitychange', refresh)
  return { step, setPlaying }
}

function createRenderer(canvas, frames) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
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
  const grains = program(grainVertex, grainFragment)
  const u = film.uniforms
  gl.useProgram(film.result)
  ;[u.outgoing, u.incoming, u.earth, u.clouds, u.turbulence].forEach((slot, i) => gl.uniform1i(slot, i))

  const maps = Array.from({ length: 6 }, (_, i) => {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, i < 3 ? gl.CLAMP_TO_EDGE : gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, i === 5 ? gl.REPEAT : gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]))
    return texture
  })
  const noise = new Uint8Array(256 * 256)
  for (let i = 0; i < noise.length; i++) noise[i] = Math.floor(Math.random() * 256)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, noise)
  gl.generateMipmap(gl.TEXTURE_2D)
  function upload(index, image) {
    gl.bindTexture(gl.TEXTURE_2D, maps[index])
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.generateMipmap(gl.TEXTURE_2D)
  }

  // Reproduce CSS object-fit:cover in image space, including the extra sky
  // above the planet on short phones. Light anchors stay in source coordinates.
  let crop, pixelRatio
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    pixelRatio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2200000 / (w * h)))
    canvas.width = Math.round(w * pixelRatio)
    canvas.height = Math.round(h * pixelRatio)
    gl.viewport(0, 0, canvas.width, canvas.height)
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
  function draw(a, b, p, t, blend) {
    gl.useProgram(film.result)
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
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    const mix = p * p * (3 - 2 * p)
    const weight = (id) => (a === id ? 1 - mix : 0) + (b === id ? mix : 0)
    gl.useProgram(grains.result)
    gl.uniform4f(grains.uniforms.wind, t, weight(1), weight(2), pixelRatio)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
    gl.drawArrays(gl.POINTS, 0, 265)
    gl.disable(gl.BLEND)
  }
  return { resize, upload, draw }
}
