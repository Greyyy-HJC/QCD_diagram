import {
  defaults,
  defaultPoint,
  Flag,
  fromRapidity,
  rapidity,
  projector,
  type Axis,
  type Point,
  type View,
  type Params,
} from './physics'
export type { Axis, Point, View, Params }
export type Scale = 'log' | 'linear' | 'hybrid'
export type Vec = [number, number, number]
export interface Variable {
  name: string
  label: string
  unit: string
  range: [number, number]
  scale: Scale
  desc: string
}
function v(
  name: string,
  label: string,
  unit: string,
  range: [number, number],
  scale: Scale,
  desc: string,
): Variable {
  return { name, label, unit, range, scale, desc }
}
export const variables: Record<Axis, Variable> = {
  x: v('Parton fraction', 'x', '', [1e-6, 1], 'hybrid', 'Longitudinal momentum fraction'),
  xb: v('Bjorken x', 'xᴮ', '', [1e-6, 1], 'log', 'DIS scaling variable'),
  q2: v('Photon virtuality', 'Q²', 'GeV²', [0.1, 1e5], 'log', 'Hard scale of the scattering'),
  mu2: v('Factorization scale', 'μ²', 'GeV²', [0.1, 1e5], 'log', 'Scale of the parton distribution'),
  kt: v('Transverse momentum', 'k⊥', 'GeV', [0.01, 100], 'log', 'Parton transverse momentum'),
  bt: v('Transverse separation', 'bₜ', 'fm', [0.01, 2], 'log', 'Fourier conjugate to transverse momentum'),
  xi: v('Skewness', 'ξ', '', [0, 0.95], 'linear', 'Longitudinal momentum asymmetry'),
  t: v('Momentum transfer', '−t', 'GeV²', [0, 10], 'linear', 'Invariant momentum transfer, shown as −t'),
  y: v('Evolution rapidity', 'Y', '', [0, Math.log(1e4)], 'linear', 'Small-x rapidity ln(x₀/x)'),
  zeta: v('Rapidity scale', '√ζ', 'GeV', [1, 1e3], 'log', 'Collins–Soper rapidity scale'),
}
export const views: Record<
  View,
  { name: string; title: string; axes: Axis[]; available: Axis[]; layer: string[]; note: string }
> = {
  overview: {
    name: 'Overview',
    title: 'Kinematic space',
    axes: ['x', 'q2', 'kt'],
    available: ['x', 'xb', 'q2', 'mu2', 'kt', 'bt', 'xi', 't', 'y', 'zeta'],
    layer: ['direct', 'conditional', 'unknown', 'eic', 'saturation', 'dglap', 'bfkl', 'bk', 'jimwlk'],
    note: 'Schematic mapping · x ≈ xᴮ, μ ≈ Q',
  },
  pdf: {
    name: 'PDF',
    title: 'Parton distributions',
    axes: ['x', 'mu2'],
    available: ['x', 'mu2'],
    layer: ['direct', 'conditional', 'unknown', 'dglap'],
    note: 'Collinear PDFs · Reference scale μ₀',
  },
  gpd: {
    name: 'GPD',
    title: 'Generalized parton distributions',
    axes: ['x', 'xi', 'mu2'],
    available: ['x', 'xi', 'mu2', 't'],
    layer: ['direct', 'conditional', 'unknown', 'warning', 'dglap', 'erbl'],
    note: 'Nucleon GPD · Symmetric frame',
  },
  tmd: {
    name: 'TMD',
    title: 'Transverse momentum',
    axes: ['x', 'bt', 'mu2'],
    available: ['x', 'bt', 'kt', 'mu2', 'zeta'],
    layer: ['direct', 'conditional', 'unknown', 'cs', 'ope'],
    note: 'Unpolarized TMD · Impact parameter space',
  },
  smallx: {
    name: 'Small-x',
    title: 'The small-x frontier',
    axes: ['xb', 'q2', 'kt'],
    available: ['xb', 'q2', 'kt', 'y'],
    layer: ['eic', 'saturation', 'bfkl', 'bk', 'jimwlk'],
    note: 'High-energy DIS · Small-x evolution',
  },
}
export const layers: Record<
  string,
  { name: string; color: string; group: string; flag: number; guide?: string }
> = {
  direct: { name: 'LaMET input', color: '#41e7bc', group: 'Lattice reach', flag: Flag.Direct },
  conditional: { name: 'Extended reach', color: '#ffbe61', group: 'Lattice reach', flag: Flag.Extended },
  unknown: { name: 'Unconstrained', color: '#8899b6', group: 'Lattice reach', flag: Flag.Unknown },
  warning: {
    name: 'Crossover caution',
    color: '#ff899e',
    group: 'Kinematic regions',
    flag: Flag.Warning,
    guide: 'gpd',
  },
  eic: { name: 'EIC coverage', color: '#599bff', group: 'Kinematic regions', flag: Flag.EIC },
  saturation: {
    name: 'Saturation',
    color: '#bc8afa',
    group: 'Kinematic regions',
    flag: Flag.SatQ | Flag.SatK,
  },
  dglap: { name: 'DGLAP', color: '#ffca75', group: 'Evolution & matching', flag: Flag.DGLAP },
  erbl: { name: 'ERBL', color: '#ff8aa3', group: 'Evolution & matching', flag: Flag.ERBL },
  bfkl: { name: 'BFKL', color: '#65c7ff', group: 'Evolution & matching', flag: Flag.BFKL },
  bk: { name: 'BK', color: '#c795ff', group: 'Evolution & matching', flag: Flag.BK },
  jimwlk: { name: 'JIMWLK', color: '#ef94e8', group: 'Evolution & matching', flag: Flag.JIMWLK },
  cs: { name: 'Collins–Soper + RG', color: '#72ceff', group: 'Evolution & matching', flag: Flag.CS },
  ope: { name: 'Small-bₜ OPE', color: '#c795ff', group: 'Evolution & matching', flag: Flag.OPE },
}
export interface State {
  view: View
  axes: Axis[]
  scales: Partial<Record<Axis, Scale>>
  fixed: Point
  ranges: Partial<Record<Axis, [number, number]>>
  params: Params
  mode: 'Slice' | 'Projection'
  enabled: Record<string, boolean>
  solo: string
  labels: boolean
  playing: boolean
  guides: boolean
}
export const state: State = {
  view: 'overview',
  axes: [...views.overview.axes],
  scales: {},
  fixed: { ...defaultPoint },
  ranges: {},
  params: { ...defaults },
  mode: 'Slice',
  enabled: Object.fromEntries(Object.keys(layers).map((k) => [k, true])),
  solo: '',
  labels: true,
  guides: false,
  playing: typeof matchMedia === 'undefined' || !matchMedia('(prefers-reduced-motion: reduce)').matches,
}
export function family(a: Axis) {
  return (
    ['x', 'xb', 'y'].includes(a)
      ? 'x'
      : ['q2', 'mu2'].includes(a)
        ? 'q2'
        : ['kt', 'bt'].includes(a)
          ? 'kt'
          : a
  ) as Axis
}
export function compatible(axes: Axis[]) {
  const gpd = axes.some((k) => k === 'xi' || k === 't')
  const tmd = axes.some((k) => k === 'bt' || k === 'zeta')
  return !(gpd && tmd)
}
export const has = (a: Axis) => state.axes.some((b) => family(b) === family(a))
export function sector() {
  if (state.view !== 'overview') return state.view
  if (has('xi') || has('t')) return 'gpd'
  if (state.axes.includes('bt') || has('zeta')) return 'tmd'
  return 'pdf'
}
export function hidden() {
  const a: Axis[] = state.view === 'overview' ? ['x', 'q2', 'kt'] : [...views[state.view].axes]
  if (sector() === 'gpd') a.push('xi', 't')
  if (sector() === 'tmd') a.push('bt', 'zeta')
  return [...new Set(a)].filter((k) => !has(k) && !(k === 'kt' && sector() === 'tmd'))
}
export function activeLayers() {
  const out = [...views[state.view].layer]
  if (state.view === 'overview' && sector() !== 'pdf') {
    const extra = views[sector()].layer
    return Object.keys(layers).filter(
      (k) => extra.includes(k) || ['eic', 'saturation', 'bfkl', 'bk', 'jimwlk'].includes(k),
    )
  }
  return out
}
export function shown(id: string) {
  return state.enabled[id] && (!state.solo || state.solo === id) && activeLayers().includes(id)
}
const superChars: Record<string, string> = {
  '-': '⁻',
  0: '⁰',
  1: '¹',
  2: '²',
  3: '³',
  4: '⁴',
  5: '⁵',
  6: '⁶',
  7: '⁷',
  8: '⁸',
  9: '⁹',
}
export const exponent = (n: number) => '10' + [...String(n)].map((x) => superChars[x]).join('')
export function fmt(n: number, digits = 3) {
  if (!n) return '0'
  const e = Math.floor(Math.log10(Math.abs(n)) + 1e-9)
  if (e <= -3 || e >= 4) {
    const m = Number((n / 10 ** e).toPrecision(digits))
    return (m === 1 ? '' : m + '×') + exponent(e)
  }
  return String(Number(n.toPrecision(digits))).replace('-', '−')
}
export function variable(k: Axis) {
  const field = { ...variables[k] }
  if (k === 'x' && state.view === 'gpd') {
    field.range = [-1, 1]
    field.scale = 'linear'
  }
  if (k === 'y') field.range = [0, rapidity(1e-6, state.params)]
  field.scale = state.scales[k] ?? field.scale
  if (field.range[0] <= 0) field.scale = 'linear'
  return field
}
export const clamp = (x: number, min = 0, max = 1) => Math.min(max, Math.max(min, x))
export function coordinate(k: Axis) {
  const {
    scale,
    range: [lo, hi],
  } = variable(k)
  const log = scale === 'log',
    hybrid = scale === 'hybrid'
  const to = (n: number) =>
    hybrid
      ? n < 0.1
        ? (0.56 * Math.log10(n / lo)) / 5
        : 0.56 + (0.44 * (n - 0.1)) / 0.9
      : log
        ? Math.log(n / lo) / Math.log(hi / lo)
        : (n - lo) / (hi - lo)
  const from = (q: number) =>
    hybrid
      ? q < 0.56
        ? lo * 10 ** ((5 * q) / 0.56)
        : 0.1 + (0.9 * (q - 0.56)) / 0.44
      : log
        ? lo * (hi / lo) ** q
        : lo + (hi - lo) * q
  const ticks = hybrid
    ? [1e-6, 1e-5, 1e-4, 1e-3, 0.01, 0.1, 0.2, 0.4, 0.6, 0.8, 1]
    : log
      ? Array.from({ length: Math.floor(Math.log10(hi / lo)) + 1 }, (_, i) => lo * 10 ** i)
      : Array.from({ length: 6 }, (_, i) => from(i / 5))
  if (k === 'x' && lo < 0) ticks.splice(0, ticks.length, -1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1)
  if (k === 'xi') ticks.splice(0, ticks.length, 0, 0.2, 0.4, 0.6, 0.8, 0.95)
  if (k === 'bt' && log) ticks.splice(0, ticks.length, 0.01, 0.03, 0.1, 0.3, 1, 2)
  return { k, lo, hi, scale, to, from, ticks }
}
export function makeContext() {
  const a = state.axes.map(coordinate)
  const indices = (k: Axis) => a.findIndex((r) => family(r.k) === family(k))
  const fixed: Partial<Point> = {},
    ranges: State['ranges'] = {}
  for (const h of hidden()) {
    const domain = variable(h).range
    if (state.mode === 'Projection') ranges[h] = state.ranges[h] ?? domain
    else fixed[h] = clamp(state.fixed[h], ...domain)
  }
  const get = projector(state.view, ranges, state.params, state.axes.includes('kt') ? 'auto' : 'dis')
  const values = (p: Vec) => {
    const point = { ...fixed }
    for (let i = 0; i < a.length; i++) point[a[i].k] = a[i].from(p[i])
    return point
  }
  const evaluateAt = (p: Vec) => get(values(p))
  const positions = (k: Axis, n: number) => {
    const axis = a[indices(k)]
    return axis ? axis.to(axis.k === 'y' ? rapidity(n, state.params) : n) : 0
  }
  const readX = (n: number) => {
    const axis = a[indices('x')]
    return axis.k === 'y' ? fromRapidity(axis.from(n), state.params) : axis.from(n)
  }
  return { a, indices, values, evaluateAt, positions, readX, ranges, fixed }
}
export type Context = ReturnType<typeof makeContext>
