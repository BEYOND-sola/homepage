import { cameraTime, orbitCamera, orbitDuration } from './orbit.js?v=return1'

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
export function filmLayout(local, aspect, stacked) {
  const time = cameraTime(local)
  const { globe, sun } = orbitCamera(local, gate, false)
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
  const settle = ease(21.96, 24, time)
  const free = ease(4.4, 7.2, time) * (1 - ease(8.2, 13.2, time))
  const close = Math.min(1, gate / aspect)
  const h = mix(close, fit, settle) + free * (Math.min(fit, 1.55) - close)
  const width = (h * aspect) / gate
  const anchorX = stacked ? mix(0.752, 0.5, w) : 0.752
  const follow = stacked ? 0.071 * ease(1.1, 4.9, time) * (1 - ease(14.6, 23.9, time)) : 0
  // Keep the lower edge at the bottom of the screen for the mast
  // entrance and the return pass.
  const left = Math.min(1 - width, 0.752 - anchorX * width - follow)
  const center = 0.5 - h * (0.5 + (stacked ? 0.155 * settle : 0))
  const top = free > 0 ? Math.min(1 - h, center) : center
  return {
    rect: [left, top, width, h],
    earth: [cx, cy, radius, w],
    sun: [cx + (dx * clearance) / gate, cy + dy * clearance],
    blend: ease(0.24, 1.78, time),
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

function openClip(file, refresh) {
  const movie = document.createElement('video')
  movie.muted = true
  movie.playsInline = true
  movie.preload = 'auto'
  movie.disablePictureInPicture = true
  const state = {
    movie,
    failed: false,
    sample,
    pause,
    release,
    prime,
    fail,
    get buffering() {
      return !movie.ended && movie.readyState < 3
    },
  }
  let presented = -1,
    primed = false,
    pending = false,
    callback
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
  if (movie.requestVideoFrameCallback) callback = movie.requestVideoFrameCallback(watch)
  const events = ['loadedmetadata', 'seeked', 'loadeddata', 'progress', 'canplay']
  for (const event of events) movie.addEventListener(event, refresh)
  movie.addEventListener('error', fail)
  movie.src = new URL('assets/' + file + '?v=return1', import.meta.url).href

  function pause(rewind = false) {
    if (!movie.paused) movie.pause()
    if (rewind) {
      if (movie.readyState >= 1 && movie.currentTime > 0) movie.currentTime = 0
      presented = -1
      primed = false
    }
  }
  function release() {
    pause()
    if (callback !== undefined) movie.cancelVideoFrameCallback(callback)
    for (const event of events) movie.removeEventListener(event, refresh)
    movie.removeEventListener('error', fail)
    movie.removeAttribute('src')
    movie.load()
  }
  // A restored bookmark may be far beyond the initial preload. Request
  // its range once, without skipping ahead to a different camera pose.
  function seek(time) {
    primed = true
    presented = -1
    movie.currentTime = time
  }
  function prime(time) {
    if (
      !primed &&
      !state.failed &&
      movie.readyState >= 1 &&
      !movie.seeking &&
      time > 0.2 &&
      !bufferedAhead(movie.buffered, time)
    )
      seek(time)
  }
  function sample(local, playing) {
    if (state.failed) return null
    if (!playing) pause()
    if (movie.readyState >= 1 && !movie.seeking) {
      const drift = local - movie.currentTime
      if (Math.abs(drift) > (playing ? 0.18 : 0.021)) {
        seek(local)
      } else if (playing) {
        const rate = Math.abs(drift) > 0.068 ? 1 + Math.sign(drift) * 0.045 : 1
        if (movie.playbackRate !== rate) movie.playbackRate = rate
      }
    }
    if (playing && movie.paused && !movie.ended && !pending) {
      pending = true
      movie
        .play()
        .catch((error) => {
          if (error.name !== 'AbortError') fail()
        })
        .finally(() => {
          pending = false
        })
    }
    if (movie.readyState < 2 || movie.seeking) return null
    const tracked = presented >= 0 && Math.abs(movie.currentTime - presented) < 0.12
    const time = tracked
      ? presented
      : Math.min(orbitDuration - 1 / fps, Math.floor(movie.currentTime * fps) / fps)
    return Math.abs(time - local) <= 0.18 ? time : null
  }
  return state
}

// All encodes contain the complete camera path. Keep the last uploaded
// frame and its exact matte coordinates until the next sample is ready.
export function createCycles(gl, refresh, quality = 'high') {
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  if (limit < 1920 || !document.createElement('video').canPlayType('video/mp4; codecs="avc1.640032"'))
    return null
  let stream,
    original,
    source,
    uploaded = -1,
    active = false,
    waiting = false
  let streamStart,
    low = false,
    starvedAt = null
  const highSupported = limit >= 2160
  // The 1440p colour image and full-size matte share a 2560 x 2880 texture.
  let qhd = quality === 'qhd' && limit >= 2880
  function startStream(small, covered) {
    stream?.release()
    // Free bandwidth for the smaller file when an HD transfer stalls.
    if (small && original && !original.failed && !covered) {
      original.release()
      original = null
    }
    low = small
    streamStart = performance.now()
    starvedAt = null
    stream = openClip(small ? 'orbit-low.mp4' : 'orbit-stream.mp4', refresh)
  }
  function prepare(t) {
    if (qhd && original?.failed) {
      original.release()
      original = null
      qhd = false
    }
    if (qhd) {
      original ??= openClip('orbit-2k.mp4', refresh)
      return
    }
    if (quality !== 'auto' && highSupported && !original?.failed) {
      original ??= openClip('orbit-cycles.mp4', refresh)
      return
    }
    const auto = quality === 'auto'
    const { saveData, downlink } = navigator.connection ?? {}
    const covered =
      original &&
      !original.failed &&
      canUseOriginal(bufferedAhead(original.movie.buffered, t), t, source === original)
    if (!stream) startStream(auto && (saveData || (downlink > 0 && downlink < 2)), covered)
    const now = performance.now()
    const ahead = bufferedAhead(stream.movie.buffered, t)
    if (auto && !low && !stream.failed && !covered && ahead < Math.min(1.5, orbitDuration - t - 0.05)) {
      starvedAt ??= now
      // A brief seek is normal. Only give up the 1080p stream if
      // neither decoder can build a usable lead for several seconds.
      if (now - starvedAt > 5000) {
        startStream(true, covered)
        return
      }
    } else starvedAt = null
    if (original || !highSupported) return
    // A cached or very fast download can disprove the browser's initial
    // bandwidth estimate. Keep playing the small rendition during warmup.
    const fast = ahead >= (low ? 24 : 7) && now - streamStart < 3500
    const complete = !low && ahead >= orbitDuration - t - 0.05
    if (stream.failed || (!saveData && (fast || complete))) original = openClip('orbit-cycles.mp4', refresh)
  }
  prepare(0)
  gl.activeTexture(gl.TEXTURE7)
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  function pause(rewind = false) {
    stream?.pause(rewind)
    original?.pause(rewind)
  }
  function release() {
    stream?.release()
    original?.release()
    gl.deleteTexture(texture)
  }
  function setQuality(mode) {
    const nextQhd = mode === 'qhd' && limit >= 2880
    if (qhd !== nextQhd) {
      // Cancel the old transfer but leave the displayed GPU texture intact.
      original?.release()
      original = null
      if (nextQhd) {
        stream?.release()
        stream = null
      }
      qhd = nextQhd
    }
    quality = mode
    starvedAt = null
    refresh()
  }
  function frame(local, playing, aspect, stacked) {
    waiting = false
    prepare(local ?? 0)
    if (local === null) {
      if (active) {
        active = false
        pause(true)
        uploaded = -1
        source = null
      }
      return null
    }
    active = true
    original?.prime(local)
    const adaptive = quality === 'auto' && !stream?.failed
    const high =
      original &&
      !original.failed &&
      (!adaptive ||
        (!navigator.connection?.saveData &&
          canUseOriginal(bufferedAhead(original.movie.buffered, local), local, source === original)))
    let clip = high ? original : stream
    let time = clip.sample(local, playing)
    if (high && adaptive && (time === null || (playing && clip.buffering))) {
      clip = stream
      time = clip.sample(local, playing)
    }
    if (time !== null) {
      if (clip === original) stream?.pause()
      else original?.pause()
    } else if (!adaptive) stream?.pause()

    gl.activeTexture(gl.TEXTURE7)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    if (time !== null && (clip !== source || uploaded !== time)) {
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, clip.movie)
        source = clip
        uploaded = time
      } catch {
        clip.fail()
        time = null
      }
    }
    // Stop the flight clock too. A network stall cannot skip any part
    // of the hold, skip the return, or cause a seek to chase wall time.
    const unavailable = stream?.failed && (!highSupported || original?.failed)
    // HAVE_CURRENT_DATA is enough to display a still, but advancing on
    // it would repeatedly seek into the unbuffered part of the video.
    waiting = !unavailable && (time === null || (playing && clip.buffering))
    if (uploaded < 0 || unavailable) return null
    return filmLayout(uploaded, aspect, stacked)
  }
  return {
    frame,
    pause,
    release,
    setQuality,
    get qhd() {
      return qhd
    },
    get waiting() {
      return waiting
    },
  }
}
