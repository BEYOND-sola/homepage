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

// TimeRanges can have holes after restoring a bookmark. Only count
// contiguous data that the decoder can actually use at this playhead.
export function bufferedAhead(ranges, time) {
  for (let i = 0; i < ranges.length; i++) {
    if (ranges.start(i) > time + 0.001) break
    if (ranges.end(i) > time) return ranges.end(i) - time
  }
  return 0
}

// Give the small 1080p stream a head start. The original can take over
// when it has a safe lead. A short seek should not switch quality twice.
export function canUseOriginal(ahead, time, selected) {
  return ahead >= Math.min(selected ? 0.55 : 4, Math.max(0.01, orbitDuration - time - 0.01))
}

// On a slow, uncached resume, fetch the next independently decodable
// frame before the flight reaches it. Both encodes use two-second GOPs.
export function resumePoint(time, latency) {
  // The fly-through has more motion and needs a longer buffer.
  const lead = Math.min(4.5, latency + (time >= 8 && time < 23 ? 1.9 : 0.8))
  const keyframe = 2 * Math.ceil((time + lead) / 2)
  return keyframe < orbitDuration ? keyframe : time
}

function openClip(file, refresh) {
  const opened = performance.now()
  const movie = document.createElement('video')
  movie.muted = true
  movie.playsInline = true
  movie.preload = 'auto'
  movie.disablePictureInPicture = true
  let cue = 0,
    latency = 0,
    presented = -1,
    attempt = null,
    lastSeek = -Infinity,
    callback
  const state = { movie, failed: false, sample, pause, release, prime }
  const canTrack = 'requestVideoFrameCallback' in movie
  function watch(_, info) {
    presented = info.mediaTime
    callback = movie.requestVideoFrameCallback(watch)
    if (movie.paused) refresh()
  }
  function fail() {
    state.failed = true
    pause()
    refresh()
  }
  if (canTrack) callback = movie.requestVideoFrameCallback(watch)
  movie.addEventListener(
    'loadedmetadata',
    () => {
      latency = (performance.now() - opened) / 1000
    },
    { once: true },
  )
  const events = ['loadedmetadata', 'seeked', 'loadeddata', 'progress']
  for (const event of events) movie.addEventListener(event, refresh)
  movie.addEventListener('error', fail)
  movie.src = new URL('assets/' + file, import.meta.url).href

  function pause(rewind = false) {
    if (!movie.paused) movie.pause()
    if (rewind) {
      if (movie.readyState >= 1 && movie.currentTime > 0) movie.currentTime = 0
      presented = -1
      lastSeek = -Infinity
      cue = 0
    }
  }
  function release() {
    pause()
    if (canTrack) movie.cancelVideoFrameCallback(callback)
    for (const event of events) movie.removeEventListener(event, refresh)
    movie.removeEventListener('error', fail)
    movie.removeAttribute('src')
    movie.load()
  }
  // Browsers cap speculative media downloads. For a restored bookmark
  // prime its range once, instead of waiting for all the preceding bytes.
  function prime(time) {
    if (
      lastSeek === -Infinity &&
      time > 0.26 &&
      movie.readyState >= 1 &&
      !movie.seeking &&
      bufferedAhead(movie.buffered, time) === 0
    ) {
      lastSeek = performance.now()
      presented = -1
      movie.currentTime = time
    }
  }
  function sample(local, playing) {
    if (state.failed) return null
    if (!playing) {
      cue = 0
      pause()
    }
    if (cue > local + 0.025) return null
    if (playing && movie.paused && !movie.ended && !attempt) {
      attempt = movie
        .play()
        .catch((e) => {
          if (e.name !== 'AbortError') fail()
        })
        .finally(() => {
          attempt = null
        })
    }
    if (movie.readyState < 1 || movie.seeking) return null
    const drift = local - movie.currentTime
    const now = performance.now()
    if (!playing ? Math.abs(drift) > 0.021 : Math.abs(drift) > 0.26 && now - lastSeek > 1400) {
      // Request a missing range once on resume. Chasing a moving target
      // on a slow link would constantly cancel the download in progress.
      const ahead = bufferedAhead(movie.buffered, local)
      if (lastSeek === -Infinity || !playing || ahead > 0.25) {
        const cold = playing && lastSeek === -Infinity && latency > 0.25 && ahead === 0
        cue = cold ? resumePoint(local, latency) : local
        if (cue > local) pause()
        lastSeek = now
        presented = -1
        movie.currentTime = cue
      }
      return null
    }
    if (playing) {
      const rate = Math.abs(drift) > 0.068 ? 1 + Math.sign(drift) * 0.045 : 1
      if (movie.playbackRate !== rate) movie.playbackRate = rate
    }
    if (movie.readyState < 2) return null
    const tracked = canTrack && presented >= 0 && Math.abs(movie.currentTime - presented) < 0.12
    const time = tracked ? presented : Math.floor(movie.currentTime * fps) / fps
    return Math.abs(time - local) <= 0.18 ? time : null
  }
  return state
}

// Decode at most one stream in steady state. During handoff keep the
// current picture until the other decoder presents a matching frame.
export function createCycles(gl, refresh) {
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  if (limit < 1920 || !document.createElement('video').canPlayType('video/mp4; codecs="avc1.640032"'))
    return null
  const stream = openClip('orbit-stream.mp4', refresh)
  const start = performance.now()
  const allowOriginal = limit >= 2160 && !navigator.connection?.saveData
  let original,
    source,
    uploaded = -1,
    active = false
  gl.activeTexture(gl.TEXTURE7)
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  function pause(rewind = false) {
    stream.pause(rewind)
    original?.pause(rewind)
  }
  function release() {
    stream.release()
    original?.release()
    gl.deleteTexture(texture)
  }
  function frame(local, playing, aspect, stacked) {
    const t = local ?? 0
    if (!original && limit >= 2160) {
      const ahead = bufferedAhead(stream.movie.buffered, t)
      const fast = ahead >= 7 && performance.now() - start < 3500
      const complete = ahead >= orbitDuration - t - 0.05
      if (
        stream.failed ||
        (allowOriginal && (fast || complete || (!playing && local !== null && ahead >= 0.5)))
      ) {
        original = openClip('orbit-cycles.mp4', refresh)
      }
    }
    if (local === null) {
      if (active) {
        active = false
        pause(true)
      }
      return null
    }
    active = true
    if (original && !original.failed) original.prime(local)
    const high =
      original &&
      !original.failed &&
      (stream.failed ||
        !playing ||
        canUseOriginal(bufferedAhead(original.movie.buffered, local), local, source === original))
    let clip = high ? original : stream
    let time = clip.sample(local, playing)
    if (time === null && high && !stream.failed) {
      clip = stream
      time = stream.sample(local, playing)
    } else if (time !== null) {
      if (high) stream.pause()
      else original?.pause()
    }
    if (time === null) {
      if (uploaded < 0 || Math.abs(uploaded - local) > 0.18) return null
      time = uploaded
      clip = source
    }
    const framing = filmLayout(time, aspect, stacked)
    if (framing.blend === 0) return null
    gl.activeTexture(gl.TEXTURE7)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    if (source !== clip || uploaded !== time) {
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, clip.movie)
      } catch {
        clip.failed = true
        clip.pause()
        refresh()
        return null
      }
      source = clip
      uploaded = time
    }
    return framing
  }
  return { frame, pause, release }
}
