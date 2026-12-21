import { orbitCamera, orbitDuration } from './orbit.js?v=alloy'

const fps = 24,
  gate = 16 / 9
const mix = (a, b, w) => a + (b - a) * w
const ease = (a, b, x) => {
  const w = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return w * w * (3 - 2 * w)
}

// The PNG plates were rendered on a 16:9 gate. Use the presentation
// timestamp (including on dropped frames) to anchor the atmosphere and
// diffraction to the sphere in the *decoded* picture.
export function filmLayout(time, aspect, stacked) {
  const { globe, sun } = orbitCamera(time, gate, false)
  const [x, y, r, w] = globe
  const drift = (23 + time) * 0.135 + 1.65
  const scale = 1.019 + 0.014 * Math.sin(drift)
  const fx = 0.68 + 0.1 * Math.cos(0.83 * drift),
    fy = 0.47 + 0.11 * Math.sin(0.78 * drift)
  const ax = fx + (((0.61443 - 0.7 * (1 - gate / 2)) * 2) / gate - fx) * scale
  const ay = fy + (0.64262 - fy) * scale
  const radius = 3.21067 * scale * (r / (3.21067 * scale)) ** w
  const cx = mix(ax + (radius * (1.09929 - 0.61443) * 2) / 3.21067 / gate, x, w)
  const cy = mix(ay + (radius * (3.70606 - 0.64262)) / 3.21067, y, w)
  const dx = (mix(ax, sun[0], w) - cx) * gate,
    dy = mix(ay, sun[1], w) - cy
  const clearance = Math.max(1, radius / Math.hypot(dx, dy))

  // Preserve a circular silhouette. Close passes cover the viewport;
  // ease down to the space below the heading on narrow phones once
  // the whole rim is inside the master. All sizes use one focal scale.
  const size = stacked ? Math.min(0.19, 0.415 * aspect) : Math.min(0.386, 0.209 * aspect)
  const fit = (0.209 * gate) / size
  // The rim clears all four edges at 21.92 s. Before that, filling
  // the screen prevents the edge of the render from cutting a truss.
  const settle = ease(21.96, 24, time) * (1 - ease(31, 32.6, time))
  const free = ease(4.4, 7.2, time) * (1 - ease(8.2, 13.2, time))
  const close = Math.min(1, gate / aspect)
  const h = mix(close, fit, settle) + free * (Math.min(fit, 1.55) - close)
  const width = (h * aspect) / gate
  const anchorX = stacked ? mix(0.752, 0.5, w) : 0.752
  const follow = stacked
    ? 0.071 * ease(1.1, 4.9, time) * (1 - ease(14.6, 23.9, time)) +
      0.049 * ease(31, 33.8, time) * (1 - ease(34, 37.7, time))
    : 0
  // Keep the lower edge at the bottom of the screen for the mast
  // entrance, and anchor the right edge as the station leaves frame.
  const left = Math.min(1 - width, 0.752 - anchorX * width - follow)
  const center = 0.5 - h * (0.5 + (stacked ? 0.155 * settle : 0))
  const top = free > 0 ? Math.min(1 - h, center) : center
  return {
    rect: [left, top, width, h],
    earth: [cx, cy, radius, w],
    sun: [cx + (dx * clearance) / gate, cy + dy * clearance],
    blend: ease(0.24, 1.78, time) * (1 - ease(orbitDuration - 1.78, orbitDuration - 0.24, time)),
  }
}

// Keep the flight clock authoritative. Fetch bytes while still on the
// ice, and keep the original 3D renderer available while seeking or
// buffering. The source has neither an audio stream nor player controls.
export function createCycles(gl, refresh) {
  const movie = document.createElement('video')
  if (!movie.canPlayType('video/mp4; codecs="avc1.640032"') || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 2160)
    return null
  movie.muted = true
  movie.playsInline = true
  movie.preload = 'auto'
  movie.disablePictureInPicture = true
  gl.activeTexture(gl.TEXTURE7)
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)

  let presented = -1,
    uploaded = -1,
    attempt = null,
    lastSeek = -Infinity,
    active = false,
    failed = false,
    callback
  const canTrack = 'requestVideoFrameCallback' in movie
  function watch(_, info) {
    presented = info.mediaTime
    callback = movie.requestVideoFrameCallback(watch)
    if (active && movie.paused) refresh()
  }
  if (canTrack) callback = movie.requestVideoFrameCallback(watch)
  movie.addEventListener('loadedmetadata', refresh)
  movie.addEventListener('seeked', refresh)
  movie.addEventListener('loadeddata', refresh)
  movie.addEventListener('error', () => {
    failed = true
    refresh()
  })
  movie.src = new URL('assets/orbit-cycles.mp4', import.meta.url).href

  function pause() {
    if (!movie.paused) movie.pause()
  }
  function release() {
    active = false
    pause()
    if (canTrack) movie.cancelVideoFrameCallback(callback)
    movie.removeEventListener('loadedmetadata', refresh)
    movie.removeEventListener('seeked', refresh)
    movie.removeEventListener('loadeddata', refresh)
    movie.removeAttribute('src')
    movie.load()
    gl.deleteTexture(texture)
  }
  function frame(local, playing, aspect, stacked) {
    if (failed) return null
    if (local === null) {
      if (active) {
        active = false
        pause()
        if (movie.readyState >= 1) movie.currentTime = 0
        lastSeek = -Infinity
      }
      return null
    }
    active = true
    if (!playing) pause()
    if (playing && movie.paused && !movie.ended && !attempt) {
      attempt = movie
        .play()
        .catch((e) => {
          if (e.name !== 'AbortError') failed = true
        })
        .finally(() => {
          attempt = null
        })
    }
    if (movie.readyState < 1) return null
    const drift = local - movie.currentTime
    // A slow range request may take many frames. Let it land before
    // seeking again, and correct small deviations without dropping a GOP.
    if (!movie.seeking) {
      const now = performance.now()
      if (!playing ? Math.abs(drift) > 0.021 : Math.abs(drift) > 0.26 && now - lastSeek > 1400) {
        lastSeek = now
        presented = -1
        movie.currentTime = local
      } else if (playing) {
        const rate = Math.abs(drift) > 0.068 ? 1 + Math.sign(drift) * 0.045 : 1
        if (movie.playbackRate !== rate) movie.playbackRate = rate
      }
    }
    const ready = movie.readyState >= 2 && !movie.seeking
    let time = uploaded
    if (ready) {
      const tracked = canTrack && presented >= 0 && Math.abs(movie.currentTime - presented) < 0.12
      time = tracked ? presented : Math.floor(movie.currentTime * fps) / fps
    }
    if (time < 0 || Math.abs(time - local) > 0.32) return null
    const framing = filmLayout(time, aspect, stacked)
    if (framing.blend === 0) return null
    gl.activeTexture(gl.TEXTURE7)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    if (uploaded !== time) {
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, movie)
      } catch {
        failed = true
        pause()
        return null
      }
      uploaded = time
    }
    return framing
  }
  return { frame, pause, release }
}
