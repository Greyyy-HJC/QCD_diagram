import assert from 'node:assert/strict'
import test from 'node:test'
import {
  defaults,
  eicBounds,
  evaluate,
  Flag,
  fromRapidity,
  project,
  projector,
  rapidity,
  saturation,
  tMin,
  type Axis,
  type Point,
  type Ranges,
  type View,
} from '../src/physics.ts'

const reach = Flag.Direct | Flag.Extended | Flag.Unknown
const bothScales = Flag.Direct | Flag.Extended

test('LaMET reference surface, endpoint cuts, and conditional scale extension', () => {
  for (const x of [0.01, 0.2, 0.8, 0.99]) {
    assert.equal(evaluate('pdf', { x, mu2: 4 }) & reach, Flag.Unknown)
  }
  for (const q2 of [2, 3.99, 3.999999]) {
    assert.equal(evaluate('overview', { x: 0.4, q2, kt: 0.01 }) & reach, Flag.Unknown)
  }
  assert.equal(evaluate('pdf', { x: 0.4, mu2: 4 }) & reach, Flag.Direct)
  assert.equal(evaluate('overview', { x: 0.4, q2: 4, kt: 100 }) & reach, Flag.Direct)
  assert.equal(
    evaluate('pdf', { x: 0.4, mu2: 4.001 }) & (reach | Flag.Conditional),
    Flag.Extended | Flag.Conditional,
  )
  assert.equal(evaluate('pdf', { x: 1e-5, mu2: 1e5 }) & reach, Flag.Unknown)
  assert.ok(evaluate('pdf', { mu2: 2 }) & Flag.DGLAP)
  assert.equal(evaluate('pdf', { mu2: 0.1 }) & Flag.DGLAP, 0)
  const changed = { ...defaults, xmin: 0.1, mu0: 3 }
  assert.equal(evaluate('pdf', { x: 0.15, mu2: 9 }, changed) & reach, Flag.Direct)
  assert.equal(evaluate('pdf', { x: 0.15, mu2: 4 }, changed) & reach, Flag.Unknown)
  assert.equal(evaluate('pdf', { x: 0, mu2: 4 }), Flag.Forbidden)
  assert.equal(evaluate('pdf', { x: 1.1 }), Flag.Forbidden)
})

test('GPD signed domains, crossover warning, and nucleon kinematic boundary', () => {
  const mask = (x: number, xi: number, t = 1) => evaluate('gpd', { x, xi, t, mu2: 4 })
  for (const sign of [-1, 1]) {
    assert.ok(mask(sign * 0.4, 0.2) & Flag.DGLAP)
    assert.ok(mask(sign * 0.02, 0.2) & Flag.ERBL)
    assert.equal(mask(sign * 0.95, 0.2) & reach, Flag.Unknown)
    assert.equal(mask(sign * 0.05, 0.05) & reach, Flag.Unknown)
    assert.equal(mask(sign * 0.05, 0.2) & reach, Flag.Direct)
    const edge = mask(sign * 0.2, 0.2)
    assert.equal(edge & (reach | Flag.Warning), Flag.Direct | Flag.Warning)
    assert.equal(edge & (Flag.ERBL | Flag.DGLAP), 0)
    assert.equal(mask(sign * 0.24, 0.2) & Flag.Warning, Flag.Warning)
    assert.equal(mask(sign * 0.26, 0.2) & Flag.Warning, 0)
  }
  assert.equal(mask(0.2, 0.6, tMin(0.6) - 0.001), Flag.Forbidden)
  assert.equal(mask(0.2, 0.6, tMin(0.6)) & reach, Flag.Direct)
  assert.equal(mask(0.1, 0.99, 2), Flag.Forbidden)
  assert.equal(mask(0, 0.3) & reach, Flag.Direct)
})

test('TMD reference, CS evolution, short-b OPE, k-space reconstruction and tails', () => {
  const at = (point: Partial<Point>) => evaluate('tmd', { x: 0.5, mu2: 4, ...point })
  assert.equal(at({ bt: 0.5, zeta: 2 }) & reach, Flag.Direct)
  assert.equal(at({ bt: 0.5, zeta: 5 }) & (reach | Flag.CS), Flag.Extended | Flag.CS)
  assert.equal(at({ bt: 0.05 }) & (reach | Flag.OPE), Flag.Extended | Flag.OPE)
  assert.equal(at({ bt: 1.2 }) & reach, Flag.Unknown)
  for (const kt of [0.01, 1, 100]) {
    assert.equal(at({ kt }) & (reach | Flag.Conditional | Flag.OPE), Flag.Extended | Flag.Conditional)
  }
  assert.equal(at({ kt: -1 }), Flag.Forbidden)
  assert.equal(at({ bt: 0 }), Flag.Forbidden)
  assert.equal(at({ bt: 0.6, zeta: 0 }), Flag.Forbidden)
  assert.equal(at({ bt: 0.05, x: 0.02 }) & reach, Flag.Unknown)
})

test('EIC boundaries, rapidity aliases and nuclear enhancement are independent of the nucleon input', () => {
  const au = { ...defaults, target: 'Au' as const, energy: 89 }
  const xb = 0.0005
  const [min, max] = eicBounds(xb)
  assert.ok(Math.abs(max / (xb * 0.95 * 141 ** 2) - 1) < 1e-12)
  for (const q2 of [min, max]) assert.ok(evaluate('smallx', { xb, q2 }) & Flag.EIC)
  for (const q2 of [min * 0.9, max * 1.1]) assert.equal(evaluate('smallx', { xb, q2 }) & Flag.EIC, 0)
  assert.equal(evaluate('smallx', { xb, q2: max }, au) & Flag.EIC, 0)
  assert.ok(Math.abs(fromRapidity(rapidity(xb)) / xb - 1) < 1e-12)
  assert.equal(evaluate('smallx', { xb, q2: 1 }), evaluate('smallx', { y: rapidity(xb), q2: 1 }))
  assert.equal(saturation(defaults.xs), defaults.q0sq)
  assert.ok(Math.abs(saturation(xb, au) / saturation(xb) - Math.cbrt(197)) < 1e-12)
  assert.equal(evaluate('overview', { x: 0.5, q2: 4 }, au) & reach, Flag.Direct)
  assert.equal(evaluate('smallx', { xb: 0.5, q2: 4 }) & reach, 0)
})

test('saturation discriminates Q and k probes and their actual intersections with the EIC', () => {
  const xb = defaults.xs
  const lowQ = evaluate('smallx', { xb, q2: 0.5, kt: 2 })
  assert.ok(lowQ & Flag.SatQ)
  assert.ok(lowQ & Flag.EICSatQ)
  assert.ok(lowQ & Flag.BFKL)
  assert.equal(lowQ & (Flag.SatK | Flag.EICSatK), 0)
  const lowK = evaluate('smallx', { xb, q2: 2, kt: 0.5 })
  assert.ok(lowK & Flag.SatK)
  assert.ok(lowK & Flag.EICSatK)
  assert.equal(lowK & Flag.SatQ, 0)
  assert.equal(lowK & (Flag.BK | Flag.JIMWLK), Flag.BK | Flag.JIMWLK)
  const differentX = project('smallx', { q2: 2, kt: 1.5 }, { xb: [1e-6, 0.01] })
  assert.ok(differentX & Flag.SatQ)
  assert.ok(differentX & Flag.SatK)
  assert.ok(differentX & Flag.EIC)
  assert.equal(differentX & (Flag.EICSatQ | Flag.EICSatK), 0)
})

test('projections keep zero-thickness anchors, overlapping provenance and partial validity', () => {
  assert.equal(project('pdf', { x: 0.4 }, { mu2: [1e5, 0.01] }) & reach, reach)
  assert.equal(project('pdf', { x: 0.4 }, { mu2: [4, 20] }) & reach, bothScales)
  assert.equal(project('tmd', { x: 0.5 }, { bt: [0.1, 0.3], zeta: [1, 3] }) & reach, bothScales)
  assert.equal(project('tmd', { x: 0.5 }, { kt: [0.1, 1] }) & reach, Flag.Extended)
  assert.equal(project('gpd', { xi: 0.6 }, { t: [0, 1] }), Flag.Forbidden)
  assert.equal(project('gpd', { xi: 0.6 }, { t: [0, 5] }) & reach, Flag.Direct)
  const mask = project('gpd', { x: 0.3, t: 0.1 }, { xi: [0, 0.7] })
  assert.ok(mask & Flag.DGLAP)
  assert.equal(mask & (Flag.ERBL | Flag.Warning), 0)
  assert.equal(
    project('gpd', { xi: 0.3 }, { x: [-0.45, 0.45] }) & (Flag.DGLAP | Flag.ERBL),
    Flag.DGLAP | Flag.ERBL,
  )
  assert.equal(
    project('smallx', { q2: 1, kt: 1 }, { y: [0, Math.log(1e4)] }),
    project('smallx', { q2: 1, kt: 1 }, { xb: [1e-6, 0.01] }),
  )
})

test('each physical slice contributes all of its flags to the containing projection', () => {
  const cases: [View, Ranges][] = [
    ['overview', { x: [1e-5, 0.6], kt: [0.3, 3], q2: [0.1, 200] }],
    ['gpd', { x: [-0.95, 0.1], xi: [0.04, 0.8], t: [0.02, 5], mu2: [1, 7] }],
    ['tmd', { bt: [0.01, 1.3], x: [0.15, 0.45], zeta: [1, 10], mu2: [4, 50] }],
    ['smallx', { y: [0, 8], kt: [0.01, 5], q2: [0.2, 10] }],
  ]
  for (const [view, ranges] of cases) {
    const union = projector(view, ranges)({})
    const at = projector(view)
    const axes = Object.keys(ranges) as Axis[]
    const point: Partial<Point> = {}
    function sample(i: number) {
      if (i === axes.length) {
        const flags = at(point)
        if (flags !== Flag.Forbidden) assert.equal(flags & union, flags)
        return
      }
      const axis = axes[i]
      const [lo, hi] = ranges[axis]!
      for (const f of [0, 0.25, 0.5, 0.75, 1]) {
        point[axis] = (1 - f) * lo + f * hi
        sample(i + 1)
      }
    }
    sample(0)
  }
})
