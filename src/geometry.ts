import { contours } from 'd3-contour'
import { Flag, saturation } from './physics'
import { makeContext, state, layers, shown, sector, clamp, type Vec, type Context } from './atlas'

export type XY = [number, number]
export type Sheet = {
  key: string
  rings: XY[][]
  map: (u: number, v: number) => Vec
  alpha: number
  style: string
  rim: number
}
export type Path = { key: string; pts: Vec[]; width: number; alpha: number; flow?: boolean; dash?: string }
export type Tag = { key: string; at: Vec; text: string; offset: XY; quiet?: boolean }
export interface Model {
  ctx: Context
  sheets: Sheet[]
  paths: Path[]
  tags: Tag[]
  cloud: Vec[]
  flat: boolean
}
const mid = (): Vec => [0.5, 0.5, 0.5]
// Marching squares gives the topology of the region. Refine each boundary
// crossing against the predicate, then simplify by less than a display pixel.
function simplify(r: XY[], eps = 0.00028): XY[] {
  if (r.length < 3) return r
  const [x, y] = r[0],
    [xb, yb] = r.at(-1)!,
    dx = xb - x,
    dy = yb - y
  let pick = -1,
    max = eps
  for (let i = 1; i < r.length - 1; i++) {
    const ux = r[i][0] - x,
      uy = r[i][1] - y
    const t = clamp((ux * dx + uy * dy) / (dx * dx + dy * dy || 1))
    const d = Math.hypot(ux - dx * t, uy - dy * t)
    if (d > max) {
      max = d
      pick = i
    }
  }
  return pick < 0
    ? [r[0], r.at(-1)!]
    : [...simplify(r.slice(0, pick + 1), eps).slice(0, -1), ...simplify(r.slice(pick), eps)]
}
function maskPolygons(grid: Int32Array, n: number, flag: number, test: (u: number, v: number) => number) {
  const binary = Array.from(grid, (v) => (v & flag ? 1 : 0))
  if (!binary.includes(1)) return []
  const refine = ([a, b]: number[]): XY => {
    const xy: XY = [a / n, b / n]
    if (a === 0 || a === n || b === 0 || b === n) return xy
    const d = Number.isInteger(a) ? 0 : 1
    let l = xy[d] - 0.5 / n,
      h = xy[d] + 0.5 / n
    xy[d] = l
    const lower = test(...xy) & flag
    for (let i = 0; i < 9; i++) {
      xy[d] = (l + h) / 2
      if ((test(...xy) & flag) === lower) l = xy[d]
      else h = xy[d]
    }
    return xy
  }
  return contours()
    .size([n, n])
    .smooth(false)
    .contour(binary, 0.5)
    .coordinates.map((poly) =>
      poly.map((ring) => simplify(ring.map(refine)).slice(0, -1)).filter((r) => r.length >= 3),
    )
    .filter((poly) => poly.length)
}
export function buildModel(): Model {
  const ctx = makeContext(),
    { a, indices, positions, evaluateAt: sample } = ctx
  const flat = a.length === 2,
    m: Model = { ctx, sheets: [], paths: [], tags: [], cloud: [], flat }
  const X = indices('x'),
    Q = indices('q2'),
    K = a.findIndex((r) => r.k === 'kt'),
    Z = indices('zeta')
  const p = state.params,
    ref = positions('q2', p.mu0 ** 2)
  const active = sector(),
    gpd = active === 'gpd',
    tmd = active === 'tmd'
  const line = (key: string, pts: Vec[], width = 1, alpha = 0.8, dash?: string) =>
    m.paths.push({ key, pts, width, alpha, dash })
  function tag(key: string, at: Vec, text: string, dx = 0, dy = 0, quiet = false) {
    m.tags.push({ key, at, text, offset: [dx, dy], quiet })
  }
  const layerMask = new Map<string, Int32Array>()
  function plane(
    key: string,
    flag: number,
    normal: number,
    level: number,
    alpha: number,
    style = 'fill',
    rim = 0.85,
    caption?: string,
  ) {
    if (level < 0 || level > 1 || !shown(key)) return
    const [u, v] = [0, 1, 2].filter((i) => i !== normal)
    const map = (x: number, y: number): Vec => {
      const z = mid()
      z[u] = x
      z[v] = y
      z[normal] = level
      return z
    }
    const n = flat ? 322 : 186,
      id = normal + '-' + level
    let data = layerMask.get(id)
    if (!data) {
      data = new Int32Array(n * n)
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) data[j * n + i] = sample(map((i + 0.5) / n, (j + 0.5) / n))
      layerMask.set(id, data)
    }
    const polys = maskPolygons(data, n, flag, (u, v) => sample(map(u, v)))
    for (const rings of polys) m.sheets.push({ key, rings, map, alpha, style, rim })
    if (caption && polys.length) {
      // Aim for a real interior point even when a face has a hole or two lobes.
      let score = Infinity,
        best = mid()
      for (let i = 0; i < data.length; i += 3)
        if (data[i] & flag) {
          const x = ((i % n) + 0.5) / n,
            y = (Math.floor(i / n) + 0.5) / n
          const target: XY =
            key === 'direct'
              ? [0.73, 0.36]
              : key === 'conditional'
                ? [0.79, 0.77]
                : key === 'erbl'
                  ? [0.5, 0.33]
                  : key === 'eic'
                    ? [0.41, 0.41]
                    : key === 'saturation'
                      ? [0.18, 0.12]
                      : key === 'ope'
                        ? [0.28, 0.25]
                        : [0.5, 0.52]
          const to = (x - target[0]) ** 2 + (y - target[1]) ** 2
          if (to < score) {
            score = to
            best = map(x, y)
          }
        }
      tag(key, best, caption)
    }
  }
  // Region footprints live on their native planes. An exact input has zero
  // thickness in scale, so sample that plane explicitly, never in a voxel bin.
  const dis = state.view === 'smallx' || state.view === 'overview'
  const transfer = indices('t'),
    xi = indices('xi')
  // Pick an actual physical reference wall, even when one axis is skewness.
  const wall = (normal: number) => (normal === xi ? 0 : 1)
  const base = flat ? 2 : [0, 1, 2].find((i) => i !== X && i !== Q)!
  const level = flat ? 0.5 : wall(base)
  if (flat) {
    plane('unknown', Flag.Unknown, 2, 0.5, 0.32, 'dot', 0)
    plane('eic', Flag.EIC, 2, 0.5, 0.31, 'blue', 0.9, 'EIC')
    plane('saturation', Flag.SatQ, 2, 0.5, 0.34, 'mesh', 0.9, 'Saturation · Q²')
    if (dis)
      plane(
        'saturation',
        Flag.SatK,
        2,
        0.5,
        K >= 0 ? 0.23 : 0.07,
        K >= 0 ? 'hatch' : 'fill',
        0.56,
        'k⊥ ≤ Qₛ',
      )
  } else {
    if (shown('unknown')) {
      // Sparse jittered samples give unknown space a light texture without concealing the data.
      let seed = 4351
      const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
      for (let i = 0; i < 5000; i++) {
        const pt: Vec = [rand(), rand(), rand()]
        if (sample(pt) & Flag.Unknown) m.cloud.push(pt)
      }
    }
    plane('eic', Flag.EIC, base, level, 0.43, 'blue', 0.95, K >= 0 && X >= 0 && Q >= 0 ? undefined : 'EIC')
    if (dis && X >= 0 && Q >= 0 && K >= 0) {
      plane('saturation', Flag.SatQ, K, 1, 0.29, 'mesh', 0.86)
      plane('saturation', Flag.SatK, Q, 0, 0.36, 'mesh', 0.88)
      // Two ruled surfaces, each showing one saturation threshold. Their common
      // edge is where k² = Q² = Qs². Restrict the extension to the shared corner.
      const start = a[X].k === 'y' ? 0 : positions('x', 1e-6)
      const end = a[X].k === 'y' ? 1 : positions('x', p.x0)
      const grid = (f: number, r: number, s: number) => {
        const w = mid(),
          x = start + f * (end - start)
        const qs = saturation(Math.max(1e-6, ctx.readX(x)), p)
        w[X] = x
        w[Q] = clamp(a[Q].to(qs)) * r
        w[K] = clamp(a[K].to(Math.sqrt(qs))) * s
        return w
      }
      for (const cap of [true, false]) {
        const map = (u: number, v: number) => grid(u, cap ? 1 : v, cap ? v : 1)
        const rings: XY[][] = [[]]
        for (let i = 0; i <= 60; i++) rings[0].push([i / 60, 0])
        for (let i = 60; i >= 0; i--) rings[0].push([i / 60, 1])
        m.sheets.push({ key: 'saturation', rings, map, alpha: cap ? 0.42 : 0.24, style: 'mesh', rim: 0.91 })
        for (let i = 1; i < 9; i++)
          line(
            'saturation',
            Array.from({ length: 31 }, (_, j) => map(j / 30, i / 9)),
            0.75,
            0.37,
          )
        for (let i = 1; i < 17; i++) line('saturation', [map(i / 17, 0), map(i / 17, 1)], 0.7, 0.41)
      }
      tag('saturation', grid(0.29, 1, 0.15), 'Saturation', -14, 29)
      let eic = mid()
      eic[X] = a[X].k === 'y' ? 0.21 : positions('x', 0.005)
      eic[Q] = a[Q].to(p.energy ** 2 * (p.ymin + p.ymax) * 0.5 * ctx.readX(eic[X]))
      eic[K] = 1
      if (eic[Q] >= 0 && eic[Q] <= 1) tag('eic', eic, 'EIC', -21, 21)
    } else {
      plane('saturation', Flag.SatQ, base, level, 0.25, 'mesh', 0.9, 'Saturation')
      if (K >= 0) {
        const n = [0, 1, 2].find((i) => i !== K && i !== X)!
        plane('saturation', Flag.SatK, n, n === transfer ? 1 : 0, 0.25, 'mesh', 0.9)
      }
    }
  }
  if (state.enabled.overlap && shown('eic') && shown('saturation')) {
    plane('saturation', Flag.EICSatQ, base, level, 0.8, 'overlap', 1, 'EIC ∩ Q² ≤ Qₛ²')
    if (K >= 0 && !flat && X >= 0 && Q >= 0) {
      // Trace the upper k edge of the saturated EIC band, k = Qs(x).
      const before = m.sheets.length
      plane('saturation', Flag.EICSatK, K, 0, 0.56, 'overlap', 1)
      for (const band of m.sheets.slice(before)) {
        const map = band.map
        band.map = (u, v) => {
          const pt = map(u, v)
          pt[K] = clamp(a[K].to(Math.sqrt(saturation(ctx.readX(pt[X]), p))))
          return pt
        }
      }
    } else if (K >= 0) plane('saturation', Flag.EICSatK, base, level, 0.48, 'overlap', 1)
  }
  // With μ hidden, show a stack of physical sections when −t varies.
  // The allowed ξ extent and the warning bands are reevaluated on every section.
  const stack = !flat && Q < 0 && gpd && transfer >= 0 && xi >= 0
  const nSlice = flat ? 2 : Q >= 0 ? Q : stack ? transfer : tmd && Z >= 0 ? Z : K >= 0 ? K : 2
  const sliceAt = flat ? 0.5 : Q >= 0 ? ref : stack ? 1 : wall(nSlice)
  function sections(
    key: string,
    flag: number,
    alpha: number,
    style: string,
    rim: number,
    caption?: string,
  ) {
    if (stack)
      for (const t of [0.05, 0.2, 0.5]) plane(key, flag, nSlice, t, alpha * 0.53, style, rim * 0.65)
    plane(key, flag, nSlice, sliceAt, alpha, style, rim, caption)
  }
  if (flat || Q < 0) {
    sections('conditional', Flag.Extended, 0.28, 'hatch', 0.82, 'Extended reach')
  } else {
    // The lattice window is an extrusion in μ². Use its exact upper profile
    // and connect the rim to μ₀² instead of relying on many translucent slices.
    plane('conditional', Flag.Extended, Q, 1, 0.12, 'hatch', 0.59)
    const tops = m.sheets.filter((s) => s.key === 'conditional')
    for (const top of tops)
      for (const ring of top.rings) {
        for (let j = 0; j < ring.length; j++) {
          const a0 = top.map(...ring[j]),
            b0 = top.map(...ring[(j + 1) % ring.length])
          const map = (u: number, v: number) => {
            const pt = a0.map((v0, i) => v0 + (b0[i] - v0) * u) as Vec
            pt[Q] = ref + v * (1 - ref)
            return pt
          }
          const major = Math.hypot(...b0.map((v, i) => v - a0[i])) > 0.05
          m.sheets.push({
            key: 'conditional',
            rings: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1],
              ],
            ],
            map,
            alpha: major ? 0.115 : 0.08,
            style: 'hatch',
            rim: major ? 0.46 : 0,
          })
        }
      }
  }
  const constraints: number[] = []
  if (Q >= 0) constraints.push(Q)
  if (tmd && Z >= 0) constraints.push(Z)
  const refAt = (i: number) => (i === Q ? ref : a[i].to(p.zeta0))
  if (!flat && constraints.length === 1) {
    plane('direct', Flag.Direct, constraints[0], refAt(constraints[0]), 0.52, 'mesh', 1, 'LaMET')
  } else if (!constraints.length) {
    sections('direct', Flag.Direct, 0.41, 'mesh', 1, 'LaMET')
  } else {
    const d = a.findIndex((_, i) => !constraints.includes(i))
    const anchor = mid()
    for (const axis of constraints) anchor[axis] = refAt(axis)
    if (d === -1 && sample(anchor) & Flag.Direct) {
      line('direct', [anchor, anchor], 6, 1)
      tag('direct', anchor, 'LaMET', 0, -23)
    } else if (d >= 0) {
      const run: Vec[] = []
      for (let j = 0; j <= 501; j++) {
        const u = j / 500,
          pt: Vec = [...anchor]
        pt[d] = u
        if (u <= 1 && sample(pt) & Flag.Direct) run.push(pt)
        else if (run.length) {
          line('direct', [run[0], run[run.length - 1]], 4.5, 1)
          tag('direct', run[Math.floor(run.length / 2)], 'LaMET', 0, 23)
          run.length = 0
        }
      }
    }
  }
  if (gpd || tmd) {
    sections('warning', Flag.Warning, 0.37, 'hatch', 0.97)
    sections('erbl', Flag.ERBL, 0.19, 'mesh', 0.83, 'ERBL')
    if (gpd) sections('dglap', Flag.DGLAP, 0.08, 'fill', 0.44, flat || Q < 0 ? 'DGLAP' : undefined)
    sections('ope', Flag.OPE, 0.28, 'mesh', 0.84, 'Small-bₜ OPE')
  }
  if (!flat && shown('conditional') && Q >= 0) {
    const pt = mid()
    pt[Q] = 0.86
    if (X >= 0) pt[X] = positions('x', gpd ? 0.5 : (p.xmin + p.xmax) / 2)
    if (sample(pt) & Flag.Extended) tag('conditional', pt, 'Extended reach', 38, -16)
  }
  addFlows(m)
  m.sheets = m.sheets.filter((o) => shown(o.key))
  m.paths = m.paths.filter((o) => shown(o.key))
  m.tags = m.tags.filter((o) => shown(o.key))
  return m
}

function addFlows(m: Model) {
  const { ctx, flat } = m,
    { a, indices, positions, evaluateAt: sample } = ctx,
    p = state.params
  const X = indices('x'),
    Q = indices('q2'),
    K = a.findIndex((r) => r.k === 'kt'),
    Z = indices('zeta')
  const base = positions('q2', p.mu0 ** 2),
    sectorId = sector()
  const candidates: Record<string, Vec[][]> = {}
  function curve(key: string, fn: (t: number) => Vec, weight: number) {
    if (!shown(key)) return
    const runs: Vec[][] = []
    let run: Vec[] = []
    for (let j = 0; j <= 64; j++) {
      const v = fn(j / 64)
      const valid = v.every((n) => n >= 0 && n <= 1) && sample(v) & layers[key].flag
      if (valid) run.push(v)
      if (!valid || j === 64) {
        if (run.length >= 9) runs.push(run)
        run = []
      }
    }
    for (const pts of runs) {
      if (Math.hypot(...pts[0].map((n, i) => pts.at(-1)![i] - n)) < 0.06) continue
      m.paths.push({ key, pts, width: weight, alpha: weight > 1.7 ? 0.98 : 0.68, flow: true })
      ;(candidates[key] ??= []).push(pts)
    }
  }
  if (Q >= 0 || (Z >= 0 && sectorId === 'tmd')) {
    const axis = Q >= 0 ? Q : Z
    const gpd = sectorId === 'gpd',
      tmd = sectorId === 'tmd'
    const slots = gpd ? [-0.61, -0.29, 0, 0.29, 0.61] : [0.16, 0.5, 0.84]
    for (const s of slots) {
      for (const key of tmd ? ['cs'] : gpd ? ['dglap', 'erbl'] : ['dglap']) {
        curve(
          key,
          (t) => {
            const v = mid()
            v[axis] = (Q >= 0 ? base : a[Z].to(p.zeta0)) * (1 - t) + t * 0.94
            if (X >= 0) {
              const frac = gpd ? s : p.xmin + (p.xmax - p.xmin) * s
              v[X] = positions('x', frac)
              // Schematic DGLAP convolution can sample larger parent fractions.
              if (key === 'dglap' && !gpd && a[X].k !== 'y') v[X] -= 0.06 * t * t
            }
            if (gpd && indices('xi') >= 0) v[indices('xi')] = a[indices('xi')].to(0.23)
            if (tmd && a.some((r) => r.k === 'bt')) v[indices('bt')] = a[indices('bt')].to(0.38)
            if (X < 0) v[a.findIndex((_, i) => axis !== i)] = Math.abs(s)
            if (K >= 0 && X >= 0 && !flat) v[K] = 0.28 + Math.abs(s) * 0.38
            return v
          },
          s === 0.5 || gpd ? 2.3 : 1.5,
        )
      }
    }
    if (tmd && Z >= 0 && Q >= 0)
      curve(
        'cs',
        (t) => {
          const v = mid()
          v[Z] = a[Z].to(p.zeta0) * (1 - t) + t * 0.97
          v[Q] = base
          if (X >= 0) v[X] = positions('x', 0.43)
          return v
        },
        2.3,
      )
  }
  if (X >= 0) {
    for (const key of ['bfkl', 'bk', 'jimwlk']) {
      const hard = key === 'bfkl',
        bk = key === 'bk'
      for (const j of hard ? [-1, 0, 1] : [0]) {
        curve(
          key,
          (t) => {
            const v = mid()
            v[X] = a[X].k === 'y' ? 0.08 + 0.86 * t : positions('x', p.x0) * (1 - 0.94 * t)
            if (Q >= 0)
              v[Q] = hard
                ? 0.6 + 0.115 * Math.sin(t * 2.4) + j * 0.076
                : (K >= 0 ? 0.24 : 0.048) + t * (bk ? 0.13 : 0.08)
            if (K >= 0) v[K] = hard ? 0.73 + j * 0.049 : bk ? 0.37 + 0.06 * t : 0.12 + 0.09 * t
            if (K < 0 && !hard && Q >= 0) {
              const scale = saturation(ctx.readX(v[X]), p)
              v[Q] = a[Q].to(scale * (bk ? 0.71 : 0.35))
            }
            return v
          },
          j ? 1.4 : 2.3,
        )
      }
    }
  }
  for (const [key, runs] of Object.entries(candidates)) {
    if (m.tags.some((t) => t.key === key)) continue
    const pts = runs[Math.floor(runs.length / 2)]
    const at = pts[Math.floor(pts.length * (key === 'dglap' ? 0.53 : 0.6))]
    m.tags.push({
      key,
      at,
      text: key === 'cs' ? 'CS + RG' : layers[key].name,
      offset: key === 'dglap' ? [30, -8] : [0, key === 'jimwlk' ? 21 : -21],
      quiet: true,
    })
  }
}
