import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { buildModel } from '../src/geometry.ts'
import { compatible, coordinate, family, hidden, state, views, type Axis, type View } from '../src/atlas.ts'
import { Flag } from '../src/physics.ts'

function view(name: View, axes: Axis[] = [...views[name].axes]) {
  state.view = name
  state.axes = axes
  state.mode = 'Slice'
  state.scales = {}
  state.enabled.overlap = false
}
test('axis transforms round-trip, with a continuous hybrid join and a signed GPD domain', () => {
  view('overview')
  for (const key of views.overview.available) {
    const c = coordinate(key)
    for (const u of [0, 0.01, 0.52, 0.56, 0.9, 1]) assert.ok(Math.abs(c.to(c.from(u)) - u) < 1e-10, key)
  }
  assert.equal(coordinate('x').from(0.56), 0.1)
  assert.ok(!compatible(['xi', 'bt', 'q2']))
  view('gpd')
  assert.equal(coordinate('x').from(0), -1)
})
test('a collapsed axis preserves the DIS probe, the exact reference input and the small-x flows', () => {
  view('overview', ['x', 'q2'])
  assert.deepEqual(hidden(), ['kt'])
  const model = buildModel()
  assert.ok(model.paths.some((p) => p.key === 'direct'))
  for (const key of ['bfkl', 'bk', 'jimwlk', 'dglap'])
    assert.ok(
      model.paths.some((p) => p.key === key && p.flow),
      key,
    )
  const k = model.ctx.a[0].to(0.4),
    y = model.ctx.a[1].to(4)
  assert.ok(model.ctx.evaluateAt([k, y, 0]) & Flag.Direct)
  view('overview', ['x', 'q2', 'xi'])
  assert.ok(buildModel().sheets.some((s) => s.key === 'eic'))
})
test('different transfer sections and saturation overlaps survive changes of axes', () => {
  for (const axes of [
    ['x', 'xi', 't'],
    ['t', 'x', 'xi'],
  ] as Axis[][]) {
    view('gpd', axes)
    const m = buildModel(),
      n = axes.indexOf('t')
    const levels = m.sheets.filter((v) => v.key === 'direct').map((s) => s.map(0.5, 0.5)[n])
    assert.deepEqual([...new Set(levels)], [0.05, 0.2, 0.5, 1])
  }
  view('smallx')
  state.enabled.overlap = true
  const model = buildModel()
  assert.ok(model.sheets.filter((s) => s.style === 'overlap').length >= 2)
  view('tmd', ['x', 'kt', 'mu2'])
  assert.ok(!buildModel().sheets.some((s) => s.key === 'direct'))
})
test('all compatible two- and three-coordinate sets produce finite boundaries and valid flow paths', () => {
  for (const v of Object.keys(views) as View[]) {
    const dims = views[v].available
    for (let i = 0; i < dims.length; i++)
      for (let j = i + 1; j < dims.length; j++)
        for (let k = j + 1; k <= dims.length; k++) {
          const axes = [dims[i], dims[j], dims[k]].filter(Boolean)
          if (new Set(axes.map(family)).size !== axes.length || !compatible(axes)) continue
          view(v, axes)
          const m = buildModel()
          const label = v + ' ' + axes.join(', ')
          for (const s of m.sheets)
            for (const r of s.rings)
              for (const p of r)
                assert.ok(
                  s.map(...p).every((n) => Number.isFinite(n) && n >= -1e-6 && n <= 1.000001),
                  label,
                )
          for (const path of m.paths)
            for (const pt of path.pts) {
              assert.ok(pt.every(Number.isFinite), label)
              if (path.flow) assert.ok(!(m.ctx.evaluateAt(pt) & Flag.Forbidden), label)
            }
          for (const tag of m.tags) assert.ok(tag.at.every(Number.isFinite), label)
        }
  }
})
