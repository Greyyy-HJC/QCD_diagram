/** Axis values are in GeV, GeV² or fm. t denotes −t, zeta denotes √ζ, y denotes Y. */
export type Axis = 'x' | 'xb' | 'q2' | 'mu2' | 'kt' | 'bt' | 'xi' | 't' | 'y' | 'zeta'
export type View = 'overview' | 'pdf' | 'gpd' | 'tmd' | 'smallx'
export type Point = Record<Axis, number>
export type Ranges = Partial<Record<Axis, readonly [number, number]>>
export interface Params {
  xmin: number
  xmax: number
  mu0: number
  zeta0: number
  muPert: number
  lambdaQCD: number
  gpdSmall: number
  gpdEnd: number
  crossWidth: number
  bMatch: number
  bMax: number
  x0: number
  xs: number
  lambda: number
  q0sq: number
  target: 'p' | 'Au'
  energy: number
  ymin: number
  ymax: number
}

export const defaults: Params = {
  xmin: 0.2,
  xmax: 0.8,
  mu0: 2,
  zeta0: 2,
  muPert: 1.3,
  lambdaQCD: 0.3,
  gpdSmall: 0.1,
  gpdEnd: 0.1,
  crossWidth: 0.05,
  bMatch: 0.2,
  bMax: 1.1,
  x0: 0.01,
  xs: 3.04e-4,
  lambda: 0.288,
  q0sq: 1,
  target: 'p',
  energy: 141,
  ymin: 0.01,
  ymax: 0.95,
}

export const defaultPoint: Point = {
  x: 0.3,
  xb: 1e-3,
  q2: 4,
  mu2: 4,
  kt: 1,
  bt: 0.4,
  xi: 0.2,
  t: 1,
  y: Math.log(10),
  zeta: 2,
}

/** A projected pixel can have several flags, even for mutually exclusive 4D regions. */
export const Flag = {
  Direct: 1 << 0,
  Extended: 1 << 1,
  Unknown: 1 << 2,
  Conditional: 1 << 3,
  Warning: 1 << 4,
  EIC: 1 << 5,
  SatQ: 1 << 6,
  SatK: 1 << 7,
  DGLAP: 1 << 8,
  ERBL: 1 << 9,
  BFKL: 1 << 10,
  BK: 1 << 11,
  JIMWLK: 1 << 12,
  CS: 1 << 13,
  OPE: 1 << 14,
  SmallX: 1 << 15,
  Forbidden: 1 << 16,
  Perturbative: 1 << 17,
  EICSatQ: 1 << 18,
  EICSatK: 1 << 19,
} as const

const nucleonMass = 0.938272
const hbarc = 0.1973269804 // GeV fm
const eps = 1e-12

export function tMin(xi: number): number {
  return Math.abs(xi) >= 1 ? Infinity : (4 * nucleonMass ** 2 * xi ** 2) / (1 - xi ** 2)
}

export function rapidity(x: number, p: Params = defaults): number {
  return Math.log(p.x0 / x)
}

export function fromRapidity(y: number, p: Params = defaults): number {
  return p.x0 * Math.exp(-y)
}

/** Qs², not Qs. GBW light-quark fit, with optional schematic nuclear enhancement. */
export function saturation(x: number, p: Params = defaults): number {
  return p.q0sq * (p.xs / x) ** p.lambda * (p.target === 'Au' ? Math.cbrt(197) : 1)
}

/** Q² edges at a fixed x_B, with s interpreted per nucleon for e–Au. */
export function eicBounds(xb: number, p: Params = defaults): [number, number] {
  const s = p.energy ** 2
  return [s * p.ymin * xb, s * p.ymax * xb]
}

function sorted(v: readonly [number, number] | undefined): [number, number] | undefined {
  if (!v) return undefined
  return v[0] <= v[1] ? [v[0], v[1]] : [v[1], v[0]]
}

/**
 * Compile a rectangular hidden-variable projection once per plot. Each bit is
 * an independent existential test on the physical part of the box. In particular,
 * a projected EIC bit and a projected saturation bit need not share a witness.
 * The tests use monotone boundaries and interval intersections, never random
 * samples. Thin reference-scale surfaces are retained even for wide projections.
 *
 * Supply one of x/xb/y, q2/mu2, and bt/kt per group. A range overrides a
 * point in the same group. Y is a reparametrization of x, not an extra axis.
 */
export function projector(
  view: View,
  ranges: Ranges = {},
  p: Params = defaults,
  probe: 'auto' | 'dis' = 'auto',
) {
  const isDIS = view === 'overview' || view === 'smallx'
  const yRange = sorted(ranges.y)
  const xr = yRange
    ? [fromRapidity(yRange[1], p), fromRapidity(yRange[0], p)]
    : sorted(isDIS ? (ranges.xb ?? ranges.x) : (ranges.x ?? ranges.xb))
  const qr = sorted(isDIS ? (ranges.q2 ?? ranges.mu2) : (ranges.mu2 ?? ranges.q2))
  const xiRange = sorted(ranges.xi)
  const tr = sorted(ranges.t)
  const kr = sorted(ranges.kt)
  const br = sorted(ranges.bt)
  const zr = sorted(ranges.zeta)
  const reference = p.mu0 ** 2
  const floor = Math.max(p.muPert, p.lambdaQCD) ** 2
  const inputOk = reference >= floor
  const minSlope = p.energy ** 2 * p.ymin
  const maxSlope = p.energy ** 2 * p.ymax
  const bShort = Math.min(p.bMatch, hbarc / p.lambdaQCD)
  const xDefault = view === 'smallx' ? defaultPoint.xb : defaultPoint.x

  return (point: Partial<Point>): number => {
    const gpd =
      view === 'gpd' ||
      (view === 'overview' && (xiRange != null || tr != null || point.xi != null || point.t != null))
    const tmd =
      view === 'tmd' ||
      (!gpd && view === 'overview' && (br != null || zr != null || point.bt != null || point.zeta != null))
    const inK = kr != null || (br == null && point.kt != null && point.bt == null)
    const x =
      point.y != null
        ? fromRapidity(point.y, p)
        : ((isDIS ? (point.xb ?? point.x) : (point.x ?? point.xb)) ?? xDefault)
    const xLo = Math.max(gpd ? -1 : 0, xr?.[0] ?? x)
    const xHi = Math.min(1, xr?.[1] ?? x)
    const q = (isDIS ? (point.q2 ?? point.mu2) : (point.mu2 ?? point.q2)) ?? reference
    const qLo = Math.max(0, qr?.[0] ?? q)
    const qHi = qr?.[1] ?? q
    if (!(xLo <= xHi && (gpd || xHi > 0) && qHi > 0 && qLo <= qHi)) return Flag.Forbidden

    let flags = qHi >= floor ? Flag.Perturbative : 0
    const kLo = Math.max(0, kr?.[0] ?? point.kt ?? defaultPoint.kt)
    const kHi = kr?.[1] ?? point.kt ?? defaultPoint.kt
    if (inK && !(kHi >= 0)) return Flag.Forbidden

    if (isDIS && xHi > 0) {
      const partonLo = Math.max(0, xLo)
      if (qLo <= maxSlope * xHi && qHi >= minSlope * partonLo) flags |= Flag.EIC
      if (partonLo <= p.x0) {
        flags |= Flag.SmallX
        const largest = saturation(partonLo, p)
        const smallest = saturation(Math.min(xHi, p.x0), p)
        if (qLo <= largest) flags |= Flag.SatQ
        if (inK && kLo ** 2 <= largest) flags |= Flag.SatK
        // In a projection there must be at least one common witness. The
        // smallest EIC-accessible x maximizes Qs² and minimizes the required Q².
        if (flags & Flag.EIC) {
          const first = Math.max(partonLo, qLo / maxSlope)
          if (first <= p.x0 && first <= xHi * (1 + eps) && minSlope * first <= qHi * (1 + eps)) {
            const available = saturation(first, p)
            if (Math.max(qLo, minSlope * first) <= available) flags |= Flag.EICSatQ
            if (inK && kLo ** 2 <= available) flags |= Flag.EICSatK
          }
        }
        // The momentum-space and inclusive-DIS tests are distinct projections.
        // Highlight the nonlinear domain with respect to the active probe scale.
        const probeLo = inK && probe !== 'dis' ? kLo ** 2 : qLo
        const probeHi = inK && probe !== 'dis' ? kHi ** 2 : qHi
        if (probeHi > smallest && probeHi >= floor) flags |= Flag.BFKL
        if (probeLo <= largest) flags |= Flag.BK | Flag.JIMWLK
      }
    }
    if (view === 'smallx') return flags

    let inside = xLo < p.xmax && xHi > p.xmin && p.xmin < p.xmax
    let outside = xLo <= p.xmin || xHi >= p.xmax
    if (gpd) {
      const tHi = tr?.[1] ?? point.t ?? defaultPoint.t
      const xiLo = Math.max(0, xiRange?.[0] ?? point.xi ?? defaultPoint.xi)
      if (!(tHi >= 0 && xiLo < 1 && tHi + eps >= tMin(xiLo))) return Flag.Forbidden
      const xiHi = Math.min(
        xiRange?.[1] ?? point.xi ?? defaultPoint.xi,
        Math.sqrt(tHi / (4 * nucleonMass ** 2 + tHi)),
      )
      if (xiHi + eps < xiLo) return Flag.Forbidden
      const absLo = Math.max(xLo, -xHi, 0)
      const absHi = Math.max(Math.abs(xLo), Math.abs(xHi))
      const end = 1 - p.gpdEnd
      inside = absLo < end && (xiHi >= p.gpdSmall || (absHi >= p.gpdSmall && p.gpdSmall < end))
      outside = absHi >= end || (absLo < p.gpdSmall && xiLo < p.gpdSmall)
      if (absLo <= xiHi + p.crossWidth + eps && absHi >= xiLo - p.crossWidth - eps) flags |= Flag.Warning
      if (qHi >= floor && absHi > xiLo + eps) flags |= Flag.DGLAP
      if (qHi >= floor && absLo + eps < xiHi) flags |= Flag.ERBL
    } else if (!tmd && qHi >= floor) {
      flags |= Flag.DGLAP
    }

    const anchor = qLo <= reference * (1 + eps) && qHi >= reference * (1 - eps)
    const higher = qHi > reference * (1 + eps)
    let hasDirect = anchor
    let hasExtension = higher
    let missing = outside || qLo < reference * (1 - eps) || !inputOk
    if (tmd) {
      const zLo = zr?.[0] ?? point.zeta ?? p.zeta0
      const zHi = zr?.[1] ?? point.zeta ?? p.zeta0
      if (!(zHi > 0)) return Flag.Forbidden
      if (qHi >= floor) flags |= Flag.CS
      if (inK) {
        // The Fourier integral requires both short-distance matching and
        // information outside the finite lattice b interval, at every k.
        hasDirect = false
        hasExtension = higher || anchor
      } else {
        const bLo = Math.max(0, br?.[0] ?? point.bt ?? defaultPoint.bt)
        const bHi = br?.[1] ?? point.bt ?? defaultPoint.bt
        if (!(bHi > 0)) return Flag.Forbidden
        const short = bLo <= bShort
        const native = bLo <= p.bMax && bHi > bShort && p.bMax > bShort
        const refZ = zLo <= p.zeta0 + eps && zHi >= p.zeta0 - eps
        const otherZ = zLo < p.zeta0 - eps || zHi > p.zeta0 + eps
        if (short && qHi >= floor) flags |= Flag.OPE
        hasDirect = anchor && native && refZ
        hasExtension = (anchor || higher) && (short || (native && (higher || otherZ)))
        missing ||= bHi > Math.max(p.bMax, bShort)
      }
    }
    if (inside && inputOk && hasDirect) flags |= Flag.Direct
    // A finite x window cannot close an evolution convolution by itself.
    if (inside && inputOk && hasExtension) flags |= Flag.Extended | Flag.Conditional
    if (missing || !(flags & (Flag.Direct | Flag.Extended))) flags |= Flag.Unknown
    return flags
  }
}

export function evaluate(view: View, point: Partial<Point>, p: Params = defaults): number {
  return projector(view, {}, p)(point)
}

export function project(view: View, point: Partial<Point>, ranges: Ranges, p: Params = defaults): number {
  return projector(view, ranges, p)(point)
}
