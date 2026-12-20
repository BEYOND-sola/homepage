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
  function quad(a, b, c, d, normal, material, endNormal = normal) {
    const first = vertices.length / 7
    vertices.push(
      ...a,
      ...normal,
      material,
      ...b,
      ...endNormal,
      material,
      ...c,
      ...endNormal,
      material,
      ...d,
      ...normal,
      material,
    )
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
  function block(center, axes, dimensions, material) {
    const h = axes.map((axis, i) => mul(axis, dimensions[i] / 2))
    // Only bevel the close-pass machinery. A real chamfer catches a
    // moving highlight along both the outline and the shadow terminator.
    const bevel =
      center[2] < -0.278 && Math.max(...dimensions) > 0.057 && Math.min(...dimensions) > 0.007
        ? Math.min(0.0027, Math.min(...dimensions) * 0.186)
        : 0
    const core = bevel ? h.map((v, i) => sub(v, mul(axes[i], bevel))) : h
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3,
        u = core[j],
        v = core[(i + 2) % 3]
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
        if (bevel)
          for (const t of [-1, 1]) {
            const a = add(p, mul(u, t))
            const b = add(add(center, mul(core[i], side)), mul(h[j], t))
            const n = unit(add(mul(axes[i], side), mul(axes[j], t)))
            quad(sub(a, v), add(a, v), add(b, v), sub(b, v), n, material)
          }
      }
    }
    if (bevel)
      for (const x of [-1, 1])
        for (const y of [-1, 1])
          for (const z of [-1, 1]) {
            const signs = [x, y, z],
              k = vertices.length / 7
            const corner = core.reduce((p, v, i) => add(p, mul(v, signs[i])), center)
            const normal = unit(axes.reduce((n, a, i) => add(n, mul(a, signs[i])), [0, 0, 0]))
            for (const [i, a] of axes.entries())
              vertices.push(...add(corner, mul(a, signs[i] * bevel)), ...normal, material)
            indices.push(k, k + 1, k + 2)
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
      const slope = (r0 - r1) / (z1 - z0)
      const normal = unit(polar(a, 1, slope))
      const p = point(a, r0, z0),
        q = point(b, r0, z0),
        u = point(b, r1, z1),
        v = point(a, r1, z1)
      quad(p, q, u, v, normal, material, unit(polar(b, 1, slope)))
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

// The working deck is a shallow dish. The solar cells, guard rails and
// habitation pods hang from the two faces of an open lattice.
function rim({ arc, box, beam, tube, lamp }) {
  const half = tau / 128
  const rail = (r, z, w, d, mat) => arc(r - w / 2, r + w / 2, z, d, -half, half, mat, 2)
  rail(1, 0.012, 0.015, 0.02, ceramic)
  rail(0.993, -0.026, 0.009, 0.009, titanium)
  rail(0.906, 0.014, 0.008, 0.015, iron)
  rail(0.828, 0.017, 0.026, 0.058, iron)
  rail(0.859, 0.041, 0.011, 0.014, titanium)
  rail(0.81, -0.017, 0.011, 0.011, titanium)
  rail(0.708, -0.056, 0.014, 0.016, iron)
  for (const side of [-1, 1]) {
    const a = side * half
    beam(polar(a, 0.995, 0.013), polar(-a, 0.9, 0.012), 0.004, titanium)
    beam(polar(a, 0.992, -0.026), polar(-a, 1, 0.012), 0.0035, iron)
    beam(polar(a, 0.903, 0.013), polar(0, 0.84, 0.042), 0.0055, titanium)
    beam(polar(a, 0.708, -0.056), polar(0, 0.82, 0.018), 0.005, iron)
  }
  beam(polar(half, 0.83, 0.019), polar(half, 1, 0.013), 0.006, titanium)
  beam(polar(half, 0.91, 0.01), polar(half, 0.995, -0.026), 0.004, iron)
  beam(polar(0, 0.697, -0.061), polar(0, 0.83, 0.01), 0.007, titanium)
  // Insulated pressure vessel, service panels, recessed warm strip windows.
  box(0, 0.834, 0.015, 0.072, 0.076, 0.078, titanium)
  box(0, 0.84, 0.047, 0.048, 0.059, 0.024, ceramic)
  box(0, 0.838, 0.061, 0.039, 0.042, 0.006, iron)
  box(0, 0.834, 0.065, 0.022, 0.035, 0.006, ceramic)
  box(0, 0.832, -0.029, 0.051, 0.06, 0.019, ceramic)
  box(0, 0.799, 0.016, 0.01, 0.071, 0.052, carbon)
  box(0, 0.806, 0.055, 0.013, 0.066, 0.013, glass)
  for (const a of [-0.026, -0.013, 0, 0.013, 0.026]) {
    box(a, 0.804, 0.061, 0.005, 0.007, 0.003, cabin)
    box(a, 0.793, 0.016, 0.003, 0.006, 0.015, cabin)
  }
  tube([0.879, 0, 0], -0.011, 0.034, 0.013, 0.013, foil, 8)
  tube([0.879, 0, 0], 0.033, 0.041, 0.012, 0.009, ceramic, 8)
  lamp(0, 0.806, 0.066, 1)
}

function ports({ box, beam, tube, lamp }) {
  box(0, 0.842, 0.016, 0.132, 0.071, 0.119, iron)
  box(0, 0.857, 0.023, 0.104, 0.054, 0.134, ceramic)
  box(0, 0.89, 0.026, 0.021, 0.058, 0.135, paint)
  box(0, 0.819, 0.069, 0.069, 0.09, 0.048, titanium)
  const dock = [0.818, 0, 0]
  tube(dock, 0.092, 0.106, 0.035, 0.029, ceramic, 12)
  tube(dock, 0.105, 0.114, 0.023, 0.023, carbon, 12)
  tube(dock, 0.113, 0.116, 0.017, 0.017, titanium, 12)
  for (const a of [-0.04, 0.04]) {
    box(a, 0.854, 0.058, 0.067, 0.01, 0.056, foil)
    beam(polar(a, 0.86, 0.078), polar(a, 0.969, 0.043), 0.004, titanium)
  }
  beam([0.98, 0, 0], [1.039, 0, 0], 0.004, titanium)
  lamp(0, 1.042, 0, 0)
}

function collectors({ arc, box, beam }) {
  const half = tau / 96
  // Recessed collectors step down towards the axis. Fine cells are shaded
  // per fragment. The open radial expansion joints are actual geometry.
  for (const [r, R, z] of [
    [0.477, 0.545, -0.172],
    [0.551, 0.618, -0.136],
    [0.624, 0.696, -0.102],
  ]) {
    arc(r, R, z, 0.011, -half + 0.0009, half - 0.0009, glass, 2)
    arc(r, r + 0.003, z, 0.014, -half, half, titanium, 2)
    for (const side of [-1, 1]) {
      const level = z + 0.007 * side
      beam(polar(half, r, level), polar(half, R, level), 0.003, iron)
      box(0, (R + r) / 2, level, R - r, 0.0015, 0.001, iron)
    }
  }
  arc(0.454, 0.466, -0.172, 0.016, -half, half, titanium, 2)
  arc(0.393, 0.403, -0.207, 0.013, -half, half, titanium, 2)
  beam(polar(0, 0.703, -0.059), polar(0, 0.399, -0.211), 0.004, titanium)
  beam(polar(-half, 0.397, -0.204), polar(half, 0.46, -0.17), 0.004, iron)
  beam(polar(0, 0.464, -0.168), polar(0, 0.693, -0.085), 0.003, iron)
}

function stays({ box, beam, lamp }) {
  for (const side of [-1, 1]) {
    const y = side * 0.012
    beam([0.031, y, -0.655], [0.837, y, -0.015], 0.009, titanium)
    beam([0.035, y, -0.431], [0.4, y, -0.205], 0.006, iron)
    beam([0.047, y, -0.614], [0.69, y, -0.07], 0.003, ceramic)
    for (let j = 0; j < 14; j++) {
      const r = 0.05 + j * 0.052,
        z = -0.64 + 0.797 * (r - 0.05)
      beam([r, y, z], [r + 0.052, -y, z + 0.0414], 0.003, iron)
    }
  }
  beam([0.05, 0, -0.642], [0.818, 0, -0.034], 0.012, ceramic, 0.024)
  for (const r of [0.093, 0.23, 0.409, 0.62, 0.739]) {
    box(0, r, -0.642 + 0.79 * (r - 0.05), 0.026, 0.038, 0.037, titanium)
  }
  box(0, 0.8, -0.042, 0.09, 0.058, 0.045, ceramic)
  lamp(0, 0.792, -0.068, 1)
}

function mast({ tube, lamp }) {
  const shaft = (from, to, r, R, mat) => tube([0, 0, 0], from, to, r, R, mat, 28)
  // The load bearing spar runs the full length, from the engine bell
  // past three tank platforms to the docking spire in the aperture.
  shaft(-3.14, -2.92, 0.103, 0.086, iron)
  shaft(-3.14, -3.127, 0.109, 0.109, titanium)
  shaft(-3.15, -3.14, 0.084, 0.084, plasma)
  shaft(-2.93, -2.842, 0.121, 0.113, ceramic)
  shaft(-2.842, -2.753, 0.11, 0.159, titanium)
  shaft(-2.753, -2.534, 0.155, 0.054, iron)
  shaft(-2.54, -2.467, 0.048, 0.031, foil)
  shaft(-2.47, -0.848, 0.046, 0.046, iron)
  shaft(-0.848, -0.614, 0.031, 0.031, ceramic)
  shaft(-0.648, -0.563, 0.074, 0.068, iron)
  shaft(-0.583, -0.392, 0.045, 0.045, titanium)
  shaft(-0.396, -0.327, 0.069, 0.062, ceramic)
  shaft(-0.327, -0.082, 0.036, 0.036, titanium)
  shaft(-0.082, 0.109, 0.023, 0.023, ceramic)
  shaft(0.106, 0.155, 0.027, 0.016, iron)
  shaft(0.155, 0.275, 0.005, 0.005, titanium)
  for (const z of [
    -3.071, -3.022, -2.976, -2.91, -2.846, -2.84, -2.82, -2.694, -2.49, -2.47, -1.146, -1.07, -0.948, -0.79,
    -0.706, -0.622, -0.6, -0.53, -0.4, -0.323, -0.219, -0.108, -0.044, 0.02, 0.098,
  ]) {
    const r =
      z < -2.92
        ? 0.109
        : z < -2.78
          ? 0.124
          : z < -2.6
            ? 0.143
            : z < -0.8
              ? 0.056
              : z < -0.66
                ? 0.042
                : z < -0.55
                  ? 0.078
                  : z < -0.324
                    ? 0.066
                    : z < -0.08
                      ? 0.043
                      : 0.029
    shaft(z, z + 0.009, r, r, titanium)
  }
  lamp(0, 0, 0.28, 0)
  lamp(0, 0, -3.158, 2)
}

function docking({ box, beam, tube, lamp }) {
  // Eight observation and escape modules around the service collar.
  box(0, 0.085, -0.868, 0.115, 0.107, 0.116, iron)
  box(0, 0.131, -0.871, 0.025, 0.095, 0.102, ceramic)
  box(0, 0.145, -0.88, 0.006, 0.084, 0.038, glass)
  box(0, 0.141, -0.832, 0.012, 0.075, 0.012, paint)
  box(0, 0.097, -0.806, 0.081, 0.069, 0.027, titanium)
  box(0, 0.095, -0.79, 0.059, 0.054, 0.008, iron)
  tube([0.092, 0, 0], -0.79, -0.783, 0.022, 0.022, titanium, 16)
  tube([0.092, 0, 0], -0.783, -0.781, 0.016, 0.016, carbon, 16)
  for (const a of [-0.225, 0.225]) {
    box(a, 0.1, -0.795, 0.061, 0.005, 0.025, ceramic)
    box(a, 0.13, -0.817, 0.015, 0.006, 0.028, foil)
  }
  box(0, 0.11, -0.932, 0.055, 0.05, 0.021, foil)
  tube([0.109, 0, 0], -0.958, -0.942, 0.021, 0.024, iron, 12)
  for (let k = -2; k <= 2; k++) box(k * 0.098, 0.149, -0.879, 0.005, 0.008, 0.016, cabin)
  for (const a of [-0.29, 0.29]) {
    beam(polar(a, 0.046, -0.725), polar(a, 0.122, -0.836), 0.006, titanium)
    beam(polar(a, 0.046, -1.003), polar(a, 0.106, -0.907), 0.006, iron)
    box(a, 0.137, -0.868, 0.02, 0.007, 0.096, titanium)
  }
  lamp(0, 0.158, -0.882, 1)
  beam([0.031, 0, -0.336], [0.031, 0, -0.099], 0.008, iron)
  box(0, 0.035, -0.258, 0.019, 0.022, 0.067, ceramic)
  box(0, 0.051, -0.414, 0.029, 0.021, 0.089, iron)
  box(0, 0.06, -0.392, 0.019, 0.019, 0.026, cabin)
  beam([0.034, 0, -0.106], [0.034, 0, 0.124], 0.002, iron)
}

// Three hexagonal cradles of cryogenic cylinders with separate necks,
// pressure bands, fuel lines and triangular braces. A fourth pack feeds
// the aft manifold without an exoskeleton.
function propellant({ box, beam, tube, lamp }) {
  for (const [base, r] of [
    [-2.455, 0.086],
    [-2.138, 0.117],
    [-1.818, 0.117],
    [-1.498, 0.117],
  ]) {
    const tank = [r, 0, 0],
      wide = 0.052
    const section = (a, b, x, y, m) => tube(tank, base + a, base + b, x, y, m, 24)
    section(0.003, 0.024, 0.012, 0.038, iron)
    section(0.007, 0.014, 0.024, 0.024, titanium)
    section(0.024, 0.057, 0.038, wide, titanium)
    section(0.056, 0.202, wide, wide, ceramic)
    section(0.201, 0.224, wide, 0.049, ceramic)
    section(0.224, 0.24, 0.049, 0.038, titanium)
    section(0.24, 0.243, 0.038, 0.032, titanium)
    section(0.242, 0.253, 0.032, 0.012, foil)
    section(0.253, 0.27, 0.012, 0.012, iron)
    for (const offset of [0.06, 0.089, 0.181, 0.207])
      section(offset, offset + 0.008, 0.054, 0.054, offset === 0.089 ? paint : titanium)
    box(0, r + 0.052, base + 0.143, 0.006, 0.019, 0.053, iron)
    box(0, r + 0.056, base + 0.142, 0.003, 0.012, 0.033, titanium)
    for (const y of [-0.039, 0.039])
      beam([r + 0.024, y, base + 0.017], [r + 0.024, y, base + 0.232], 0.005, iron)
    for (const side of [-1, 1]) {
      const y = side * 0.036
      beam([r + 0.04, y, base + 0.052], [r + 0.04, y, base + 0.214], 0.003, foil)
      beam([r + 0.04, y, base + 0.214], [r + 0.02, y * 0.65, base + 0.244], 0.003, titanium)
      beam([r + 0.02, y * 0.65, base + 0.244], [r + 0.01, y * 0.43, base + 0.255], 0.003, iron)
    }
    section(0.243, 0.249, 0.022, 0.022, iron)
    section(0.25, 0.254, 0.018, 0.018, ceramic)
    if (base < -2.2) continue
    for (const side of [-1, 1]) {
      const edge = (side * tau) / 12
      beam(polar(0, 0.045, base + 0.02), polar(edge, 0.226, base + 0.121), 0.006, titanium)
      beam(polar(edge, 0.225, base + 0.124), polar(0, 0.06, base + 0.254), 0.005, iron)
      box(side * 0.33, 0.188, base + 0.132, 0.022, 0.064, 0.061, titanium)
      box(side * 0.33, 0.201, base + 0.132, 0.01, 0.055, 0.042, foil)
      box(0, 0.205, base + 0.132 + 0.031 * side, 0.027, 0.23, 0.015, ceramic)
      box(0, 0.214, base + 0.132 + 0.019 * side, 0.017, 0.22, 0.008, titanium)
    }
    for (let i = -3; i <= 3; i++) {
      const y = i * 0.032
      beam([0.187, y, base + 0.165], [0.214, y, base + 0.165], 0.024, iron, 0.005)
      beam([0.188, y, base + 0.168], [0.209, y, base + 0.168], 0.021, i % 3 ? titanium : foil, 0.004)
      beam([0.21, y - 0.004, base + 0.168], [0.214, y - 0.004, base + 0.168], 0.003, carbon, 0.004)
    }
    box(0, 0.201, base + 0.132, 0.024, 0.22, 0.049, iron)
    for (let k = -5; k <= 5; k++) {
      const y = 0.019 * k
      beam([0.221, y - 0.0095, base + 0.106], [0.221, y + 0.0095, base + 0.158], 0.004, titanium)
      beam([0.221, y - 0.0095, base + 0.158], [0.221, y + 0.0095, base + 0.106], 0.003, titanium)
    }
    box(0, 0.224, base + 0.13, 0.011, 0.034, 0.053, ceramic)
    box(0, 0.23, base + 0.132, 0.004, 0.023, 0.017, paint)
    lamp(0, 0.226, base + 0.171, 1)
  }
  beam([0.054, 0, -2.433], [0.054, 0, -1.126], 0.007, foil)
  box(0, 0.128, -1.098, 0.169, 0.013, 0.016, titanium)
  box(0, 0.196, -1.098, 0.023, 0.014, 0.072, iron)
  lamp(0, 0.217, -1.1, 0)
}

function propulsion({ box, beam, tube, lamp }) {
  const tip = [0.067, 0, 0]
  tube(tip, -3.172, -3.057, 0.034, 0.025, iron, 16)
  tube(tip, -3.181, -3.171, 0.034, 0.034, titanium, 16)
  tube(tip, -3.183, -3.181, 0.026, 0.026, plasma, 16)
  box(0, 0.102, -3.034, 0.034, 0.036, 0.135, titanium)
  box(0, 0.121, -3.049, 0.008, 0.026, 0.09, iron)
  box(0, 0.107, -2.867, 0.038, 0.081, 0.084, iron)
  box(0, 0.128, -2.876, 0.011, 0.064, 0.053, cabin)
  for (const side of [-1, 1]) {
    const y = side * 0.055
    beam([0.106, y, -3.068], [0.176, y, -2.775], 0.01, titanium)
    beam([0.156, y, -2.762], [0.047, y, -2.502], 0.012, titanium)
    beam([0.154, y, -2.791], [0.36, side * 0.011, -2.856], 0.013, ceramic)
    beam([0.15, y, -2.626], [0.361, side * 0.011, -2.789], 0.014, titanium)
    beam([0.107, y, -2.862], [0.268, side * 0.03, -2.799], 0.008, iron)
    box(side * 0.22, 0.134, -2.747, 0.04, 0.036, 0.124, foil)
  }
  // Seven swept radiator vanes. Vary the chord towards the tip.
  for (let k = 0; k < 15; k++) {
    const s = k / 14
    box(
      0,
      0.166 + 0.013 * k,
      -2.703 - 0.119 * s,
      0.012,
      0.041 - 0.022 * s,
      0.176 - 0.112 * s,
      k % 3 === 0 ? iron : titanium,
    )
  }
  box(0, 0.363, -2.821, 0.019, 0.033, 0.084, ceramic)
  box(0, 0.347, -2.819, 0.011, 0.034, 0.08, paint)
  lamp(0, 0.38, -2.84, 0)
}

export function navigatorModel() {
  return [
    sector(64, 1, rim),
    sector(8, 1, ports),
    sector(48, 1, collectors),
    sector(4, 1, stays),
    sector(1, 0, mast),
    sector(8, 0, docking),
    sector(6, 0, propellant),
    sector(7, 0, propulsion),
  ]
}
