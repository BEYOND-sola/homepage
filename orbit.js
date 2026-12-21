// Flight time is local to the end of the existing launch. All distances
// below are in outer-ring radii. Positive Y is down, positive Z is aft
// along the camera track, from the engine cluster towards open space.
export const pullDuration = 24
export const holdDuration = 7
export const orbitDuration = pullDuration * 2 + holdDuration

// The return plate uses exactly the same poses in reverse, down to
// the last cloud shadow. The environment clock always runs forward.
export function cameraTime(local) {
  return Math.min(local, orbitDuration - local)
}
const mix = (a, b, t) => a + (b - a) * t
function ease(a, b, t) {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * x * (10 + x * (6 * x - 15))
}

// Cubic Hermite keys (seconds, axial distance, velocity). Match the
// velocity at joins so that the camera never rests inside the structure.
const dolly = [
  [6.8, -3.72, 0],
  [9.7, -2.58, 0.51],
  [13.1, -0.934, 0.372],
  [15.6, -0.117, 0.286],
  [17.5, 0.505, 0.369],
  [20.7, 1.54, 0.23],
  [24, 1.91, 0],
]
function distance(t) {
  if (t <= dolly[0][0]) return dolly[0][1]
  for (let i = 1; i < dolly.length; i++) {
    const [b, end, v1] = dolly[i]
    if (t > b) continue
    const [a, start, v0] = dolly[i - 1]
    const u = (t - a) / (b - a)
    return mix(start, end, u * u * (3 - 2 * u)) + (b - a) * u * (1 - u) * ((1 - u) * v0 - u * v1)
  }
  return dolly[dolly.length - 1][1]
}

export function orbitCamera(local, aspect, stacked) {
  const t = cameraTime(local)
  const pull = ease(0, 8, t)
  const lift = ease(10.2, 16, t)
  const turn = ease(16.15, 23.9, t)
  const settle = ease(16.4, 24, t)
  const centerX = stacked ? 0.5 : 0.752
  const centerY = stacked ? 0.655 : 0.5
  const size = stacked ? Math.min(0.19, 0.415 * aspect) : Math.min(0.386, 0.209 * aspect)
  const focal = size * mix(3.08, 1.91, turn)
  // Pass through the open left sector. Level the lens as we come clear.
  // A vertical lens shift keeps the ring circular and shows the mast in
  // profile below its centre, without stretching any of the geometry.
  const tilt = 0.438 - 0.46 * lift + 0.022 * turn
  const bank = 1.1 - 0.69 * lift - 0.41 * turn
  // Ease the centrifuge to zero angular velocity at the turnaround.
  const remaining = orbitDuration / 2 - t
  const eased = remaining < 0.75 ? 0.375 + remaining ** 2 / 1.5 : remaining
  const spin = (-3 * Math.PI) / 4 - 0.034 * eased
  const angle = -2.98 + 0.89 * lift
  const offset = mix(0.542, 0.218, lift) * (1 - settle)
  const x = offset * Math.cos(angle),
    y = offset * Math.sin(angle)
  const z = distance(t)
  const shift = 0.53 * settle
  const yaw = tilt * (1 - ease(15.9, 17.6, t))
  const u = x * Math.cos(yaw) + z * Math.sin(yaw)
  const eye = [
    u * Math.cos(bank) - y * Math.sin(bank),
    u * Math.sin(bank) + y * Math.cos(bank) + shift,
    z * Math.cos(yaw) - x * Math.sin(yaw),
  ]
  const focusX = mix(stacked ? 0.5 : 0.708, centerX, turn)
  const focusY = mix(stacked ? 0.617 : 0.395, centerY, turn) + shift * size
  // The distant planet stays fixed in the gap as the four stays rotate.
  const earthX = centerX + (size * mix(-0.514, -0.224, ease(18.3, 23.7, t))) / aspect
  const earthY = centerY - size * mix(0.385, -0.073, ease(13.8, 18.6, t))
  const radius = size * mix(0.193, 0.089, ease(10, 19, t))
  const sunX = centerX - (size * 0.862) / aspect
  const sunY = centerY - size * 0.626
  return {
    visible: t > 8,
    tilt,
    bank,
    spin,
    eye,
    focusX,
    focusY,
    focal,
    globe: [earthX, earthY, radius, pull],
    sun: [sunX, sunY],
  }
}
