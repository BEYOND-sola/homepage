// Model space uses the radius of the habitation ring as one unit. Each
// sector is uploaded once. WebGL repeats the sectors around the Z axis.
const tau = 2 * Math.PI
const Z = [0, 0, 1]
const add = (a, b) => a.map((n, i) => n + b[i])
const sub = (a, b) => a.map((n, i) => n - b[i])
const mul = (a, s) => a.map((n) => n * s)
const unit = (a) => mul(a, 1 / Math.hypot(...a))
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a]
const polar = (angle, r = 1, z = 0) => [Math.cos(angle) * r, Math.sin(angle) * r, z]
const [carbon, iron, titanium, ceramic, paint, foil, glass, cabin, plasma] = [0, 1, 2, 3, 4, 5, 6, 7, 8]

function sector(count, spin, build) {
  const vertices = [],
    indices = [],
    lights = []
  function quad(a, b, c, d, normal, material) {
    const first = vertices.length / 7
    for (const v of [a, b, c, d]) vertices.push(...v, ...normal, material)
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
  function block(center, axes, dimensions, material) {
    const h = axes.map((axis, i) => mul(axis, dimensions[i] / 2))
    for (let i = 0; i < 3; i++) {
      const u = h[(i + 1) % 3],
        v = h[(i + 2) % 3]
      for (const side of [-1, 1]) {
        const p = add(center, mul(h[i], side))
        quad(
          sub(sub(p, u), v),
          add(sub(p, v), u),
          add(add(p, u), v),
          add(sub(p, u), v),
          mul(axes[i], side),
          material,
        )
      }
    }
  }
  function box(angle, radius, z, radial, tangential, depth, material) {
    block(
      polar(angle, radius, z),
      [polar(angle), polar(angle + tau / 4), Z],
      [radial, tangential, depth],
      material,
    )
  }
  function beam(start, end, width, material, height = width) {
    const axis = unit(sub(end, start))
    const y = unit(cross(Math.abs(axis[2]) > 0.98 ? [1, 0, 0] : Z, axis))
    block(
      mul(add(start, end), 0.5),
      [axis, y, cross(axis, y)],
      [Math.hypot(...sub(end, start)), width, height],
      material,
    )
  }
  // Annular panel between two radii. Leave real gaps for the conduits,
  // allowing the inner edges to cast shadows on the lower decks.
  function arc(inner, outer, z, depth, start, end, material, segments = 6) {
    const lo = z - depth / 2,
      hi = z + depth / 2
    for (let i = 0; i < segments; i++) {
      const a = start + ((end - start) * i) / segments,
        b = start + ((end - start) * (i + 1)) / segments
      for (const r of [inner, outer]) {
        quad(
          polar(a, r, lo),
          polar(b, r, lo),
          polar(b, r, hi),
          polar(a, r, hi),
          polar((a + b) / 2, r === outer ? 1 : -1),
          material,
        )
      }
      for (const z of [lo, hi]) {
        quad(
          polar(a, inner, z),
          polar(b, inner, z),
          polar(b, outer, z),
          polar(a, outer, z),
          z === hi ? Z : mul(Z, -1),
          material,
        )
      }
    }
    for (const a of [start, end]) {
      quad(
        polar(a, inner, lo),
        polar(a, inner, hi),
        polar(a, outer, hi),
        polar(a, outer, lo),
        polar(a + ((a === end ? 1 : -1) * tau) / 4),
        material,
      )
    }
  }
  // Faceted, tapered modules, heat shields and engine bells.
  function tube(center, z0, z1, r0, r1, material, sides = 18) {
    const point = (angle, r, z) => add(center, polar(angle, r, z))
    for (let i = 0; i < sides; i++) {
      const a = (tau * i) / sides,
        b = (tau * (i + 1)) / sides
      const normal = unit(polar((a + b) / 2, 1, (r0 - r1) / (z1 - z0)))
      const p = point(a, r0, z0),
        q = point(b, r0, z0),
        u = point(b, r1, z1),
        v = point(a, r1, z1)
      quad(p, q, u, v, normal, material)
      for (const [f, g, z, n] of [
        [p, q, z0, mul(Z, -1)],
        [u, v, z1, Z],
      ]) {
        const origin = point(0, 0, z)
        const k = vertices.length / 7
        for (const corner of [f, g, origin]) vertices.push(...corner, ...n, material)
        indices.push(k, k + 1, k + 2)
      }
    }
  }
  const lamp = (angle, r, z, type) => lights.push(...polar(angle, r, z), type)
  build({ arc, box, beam, tube, lamp })
  return {
    count,
    spin,
    vertices: new Float32Array(vertices),
    indices: new Uint16Array(indices),
    lights: new Float32Array(lights),
  }
}

function habitat({ arc, box, beam, lamp }) {
  const half = tau / 24
  const band = (r, R, z, depth, mat) => arc(r, R, z, depth, -half, half, mat, 10)
  band(0.89, 0.984, 0, 0.154, iron)
  band(0.977, 1.001, 0, 0.073, carbon)
  band(0.805, 0.819, 0, 0.052, titanium)
  for (const side of [-1, 1]) {
    band(0.821, 0.831, side * 0.039, 0.018, iron)
    band(0.864, 0.878, side * 0.056, 0.019, titanium)
    band(0.93, 0.948, side * 0.098, 0.012, carbon)
    band(0.97, 0.986, side * 0.09, 0.023, titanium)
    band(0.994, 1.008, side * 0.023, 0.008, cabin)
    for (let j = 0; j < 10; j++) {
      const a = -half + (j * half) / 5,
        b = a + half / 5
      beam(polar(a, 0.817, side * 0.039), polar(b, 0.898, side * 0.057), 0.008, titanium)
      beam(polar(b, 0.817, side * 0.039), polar(a, 0.898, side * 0.057), 0.006, iron)
    }
    for (let j = 0; j < 4; j++) {
      const a = -half + (j * half) / 2,
        b = a + half / 2
      const surface = j === 2 ? titanium : ceramic
      arc(0.902, 0.999, side * 0.082, 0.027, a + 0.004, b - 0.004, surface, 3)
      arc(0.972, 1.018, side * 0.058, 0.052, a + 0.004, b - 0.004, surface, 3)
      arc(0.9, 0.913, side * 0.098, 0.012, a + 0.008, b - 0.008, iron, 3)
      arc(0.941, 0.967, side * 0.097, 0.014, a + 0.007, b - 0.007, glass, 3)
      for (let k = 1; k < 6; k++) {
        const pos = a + ((b - a) * k) / 6
        if ((j + k) % 4 !== 0) box(pos, 0.953, side * 0.105, 0.008, 0.014, 0.006, cabin)
        box(pos, 1.006, 0, 0.016, 0.005, 0.064, iron)
      }
    }
  }
  // Break up the silhouette with docking locks, service rails and
  // stabilisers straddling the pressure hull.
  for (const a of [-half, 0]) {
    box(a, 0.926, 0, 0.174, 0.036, 0.221, iron)
    box(a, 0.984, 0, 0.089, 0.062, 0.191, titanium)
    box(a, 0.904, 0.107, 0.074, 0.067, 0.028, ceramic)
    box(a, 0.918, 0.124, 0.022, 0.069, 0.008, paint)
    box(a, 1.038, 0, 0.028, 0.014, 0.138, carbon)
  }
  arc(0.924, 1.022, 0.065, 0.071, 0.049, 0.077, paint, 2)
  arc(0.924, 1.022, -0.065, 0.071, 0.049, 0.077, paint, 2)
  box(0.157, 1.027, -0.032, 0.03, 0.097, 0.132, titanium)
  box(0.168, 1.044, -0.036, 0.013, 0.046, 0.12, carbon)
  beam(polar(0.166, 1.04), polar(0.166, 1.107), 0.006, titanium)
  lamp(0.166, 1.114, 0, 0)
  lamp(-0.172, 0.956, 0.112, 1)
}

function spokes({ arc, box, beam, tube, lamp }) {
  for (const side of [-1, 1]) {
    const anchor = side * 0.054
    beam([0.132, anchor, 0.078], [0.823, anchor, 0.037], 0.018, titanium, 0.032)
    beam([0.132, anchor, -0.093], [0.823, anchor, -0.036], 0.015, iron, 0.034)
    beam([0.423, anchor, 0], polar(side * 0.203, 0.834), 0.014, titanium, 0.022)
    for (let i = 0; i < 8; i++) {
      const r = 0.17 + i * 0.08
      beam([r, anchor, 0.071 - i * 0.005], [r + 0.08, anchor, -0.08 + i * 0.005], 0.007, titanium)
      beam([r, anchor, 0], [r + 0.08, -anchor, 0], 0.006, iron)
    }
    beam([0.19, side * 0.015, 0.263], [0.64, anchor, 0.039], 0.006, titanium)
    beam([0.141, side * 0.01, -0.312], [0.76, anchor, -0.034], 0.005, iron)
    box(side * 0.046, 0.787, 0.012, 0.16, 0.044, 0.154, ceramic)
    box(side * 0.046, 0.787, 0.095, 0.096, 0.039, 0.014, glass)
  }
  box(0, 0.462, 0, 0.6, 0.046, 0.061, iron)
  for (const r of [0.26, 0.41, 0.58, 0.72]) box(0, r, 0, 0.028, 0.147, 0.118, titanium)
  box(0, 0.327, 0.06, 0.159, 0.092, 0.069, ceramic)
  box(0, 0.345, 0.095, 0.025, 0.095, 0.009, paint)
  arc(0.32, 0.331, 0, 0.029, -tau / 12, tau / 12, iron, 12)
  tube([0.742, 0, 0], -0.096, 0.099, 0.06, 0.051, titanium, 10)
  tube([0.742, 0, 0], 0.1, 0.115, 0.037, 0.032, glass, 10)
  lamp(0, 0.742, 0.119, 1)
}

function spine({ tube, lamp }) {
  // Bearings isolate the rotating centrifuge from the docking axis.
  const modules = [
    [-0.61, -0.43, 0.039, 0.078, iron],
    [-0.44, -0.36, 0.109, 0.145, titanium],
    [-0.36, -0.26, 0.118, 0.118, ceramic],
    [-0.26, -0.19, 0.126, 0.179, iron],
    [-0.19, -0.146, 0.186, 0.186, titanium],
    [-0.146, 0.146, 0.166, 0.166, carbon],
    [0.146, 0.178, 0.194, 0.194, titanium],
    [0.178, 0.228, 0.181, 0.141, ceramic],
    [0.228, 0.414, 0.115, 0.115, iron],
    [0.414, 0.489, 0.148, 0.176, titanium],
    [0.489, 0.804, 0.171, 0.171, carbon],
    [0.804, 1.012, 0.136, 0.136, iron],
    [1.012, 1.149, 0.197, 0.205, carbon],
    [1.149, 1.171, 0.195, 0.172, titanium],
    [1.171, 1.273, 0.052, 0.112, iron],
    [1.274, 1.281, 0.094, 0.094, plasma],
  ]
  for (const args of modules) tube([0, 0, 0], ...args, 32)
  lamp(0, 0, 1.292, 2)
  for (const z of [-0.51, -0.297, -0.063, 0.038, 0.102, 0.255, 0.314, 0.376, 0.864, 0.943]) {
    const r = z < -0.45 ? 0.077 : z < -0.18 ? 0.135 : z < 0.14 ? 0.181 : z < 0.5 ? 0.126 : 0.15
    tube([0, 0, 0], z, z + 0.019, r, r, titanium, 24)
  }
}

function engines({ tube, beam, box, lamp }) {
  const tank = [0.182, 0, 0],
    thruster = [0.206, 0, 0]
  tube(tank, 0.412, 0.495, 0.045, 0.09, titanium, 8)
  tube(tank, 0.496, 0.79, 0.096, 0.096, ceramic, 8)
  tube(tank, 0.562, 0.597, 0.098, 0.098, paint, 8)
  tube(tank, 0.756, 0.788, 0.099, 0.099, titanium, 8)
  tube(tank, 0.79, 0.844, 0.093, 0.061, iron, 8)
  box(0, 0.28, 0.677, 0.022, 0.074, 0.127, iron)
  for (const y of [-0.065, 0.065]) {
    beam([0.235, y, 0.793], [0.23, y, 1.106], 0.018, titanium)
    beam([0.132, y, 0.821], [0.23, y, 1.046], 0.012, iron)
  }
  // Pairs of radial radiator fins and the engine cluster.
  box(0, 0.292, 1.008, 0.21, 0.026, 0.152, iron)
  box(0, 0.389, 1.011, 0.027, 0.036, 0.168, ceramic)
  for (let i = 0; i < 6; i++) box(0, 0.277 + i * 0.018, 1.015, 0.006, 0.042, 0.147, titanium)
  tube(thruster, 1.024, 1.124, 0.1, 0.085, titanium, 12)
  tube(thruster, 1.124, 1.174, 0.063, 0.052, carbon, 12)
  tube(thruster, 1.174, 1.268, 0.052, 0.096, iron, 16)
  tube(thruster, 1.258, 1.281, 0.098, 0.098, titanium, 16)
  tube(thruster, 1.281, 1.285, 0.083, 0.083, carbon, 16)
  tube(thruster, 1.286, 1.29, 0.064, 0.064, plasma, 16)
  lamp(0, 0.206, 1.312, 2)
  lamp(0, 0.41, 1.08, 0)
  box(0, 0.153, -0.338, 0.041, 0.052, 0.197, ceramic)
  beam([0.153, 0, -0.42], [0.153, 0, -0.697], 0.008, titanium)
  lamp(0, 0.153, -0.699, 0)
}

export function navigatorModel() {
  return [sector(12, 1, habitat), sector(6, 1, spokes), sector(1, 0, spine), sector(6, 0, engines)]
}
