import {
  BookOpen,
  Download,
  Maximize,
  Minimize,
  Layers,
  PanelRightClose,
  ChevronDown,
  ChevronRight,
  Check,
  X,
  Plus,
  Minus,
  Eye,
  EyeOff,
  Pause,
  Play,
  SlidersHorizontal,
  RotateCcw,
  Box,
  Scan,
  Tags,
  Mouse,
  MousePointer2,
  Orbit,
  Grab,
  Crosshair,
  ExternalLink,
  Settings2,
  ArrowLeft,
  MoveRight,
  Info,
  type IconNode,
} from 'lucide'
import katex from 'katex'
import {
  state as s,
  views,
  variable,
  coordinate,
  activeLayers,
  shown,
  layers,
  family,
  hidden,
  sector,
  fmt,
  clamp,
  type View,
  type Axis,
  type Params,
  type Scale,
  compatible,
} from './atlas'
import { Flag, defaults, defaultPoint, saturation, fromRapidity } from './physics'
import { Plot, type Hit } from './plot'
import { guides } from './guide'
import { exportPlot } from './export'

const $ = <E extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<E>(selector)!
const icon = (name: IconNode, size = 18, weight = 1.7) => {
  const svg = name
    .map(
      ([tag, attrs]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(attrs)
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('')
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${svg}</svg>`
}
const symbol = (key: Axis) =>
  variable(key).label.replace('xᴮ', 'x<sub>B</sub>').replace('k⊥', 'k<sub>⊥</sub>')
const btn = (action: string, title: string, ico: IconNode, selected = false, extra = '', size = 18) =>
  `<button class="icon-button ${extra}${selected ? ' selected' : ''}" data-action="${action}" aria-label="${title}" title="${title}">${icon(ico, size)}</button>`
const divider = '<i class="divider"></i>'
const plot = new Plot($('.field'))
const panel = $('#panel'),
  popup = $('#popup'),
  guide = $<HTMLDialogElement>('#guide'),
  inspector = $('#inspector')
const narrow = matchMedia('(max-width:1010px)')
const collapse = (hide: boolean) => document.body.classList.toggle('collapsed', hide)
narrow.addEventListener('change', () => collapse(narrow.matches))
collapse(narrow.matches)
let settings = false,
  popKey = '',
  toastTimer = 0,
  lastZ: Axis | undefined
const toast = (msg: string) => {
  const el = $('#notice')
  el.textContent = msg
  el.hidden = false
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => (el.hidden = true), 3500)
}
const switcher = (
  title: string,
  options: string[],
  value: string,
  prefix: string,
  disabled: string[] = [],
) =>
  `<div class="switches" role="group" aria-label="${title}">${options
    .map(
      (x) =>
        `<button aria-pressed="${x === value}" class="${x === value ? 'selected' : ''}" data-action="${prefix}:${x}" ${disabled.includes(x) ? 'disabled' : ''}>${x}</button>`,
    )
    .join('')}</div>`
function top() {
  $('#views').innerHTML = Object.entries(views)
    .map(
      ([id, view]) =>
        `<button data-action="view:${id}" class="${s.view === id ? 'selected' : ''}" aria-pressed="${s.view === id}">${view.name}</button>`,
    )
    .join('')
  $('#actions').innerHTML =
    `<button class="guide-btn" data-action="guide:${s.view}" title="Field guide" aria-label="Field guide">${icon(BookOpen, 18)}<span>Field guide</span></button>` +
    divider +
    btn('export', 'Download PNG', Download) +
    btn(
      'fullscreen',
      document.fullscreenElement ? 'Exit full screen' : 'Full screen',
      document.fullscreenElement ? Minimize : Maximize,
    )
  $('#reopen').innerHTML = icon(Layers, 18) + 'Layers'
  $('#reopen').setAttribute('aria-label', 'Show layers')
  $('#heading').innerHTML =
    '<h1>' + views[s.view].title + '</h1>' + btn('guide:' + s.view, 'About this view', Info, false, '', 16)
  $('#axes').innerHTML =
    '<div class="axes-group">' +
    s.axes
      .map(
        (k, i) =>
          `<button class="axis-btn" data-action="axis:${i}" title="${variable(k).name} · ${coordinate(k).scale} scale" aria-label="${'XYZ'[i]} axis, ${variable(k).name}"><span class="axis-name">${'XYZ'[i]}</span><span class="sym">${symbol(k)}</span>${icon(ChevronDown, 14)}</button>`,
      )
      .join('') +
    '</div>' +
    switcher(
      'Dimensions',
      ['2D', '3D'],
      s.axes.length + 'D',
      'dim',
      s.view === 'pdf' || !plot.renderer ? ['3D'] : [],
    )
  context()
}
function context() {
  let note = views[s.view].note
  if (s.view === 'overview') note = 'Schematic · x ≈ x<sub>B</sub>, μ ≈ Q'
  if (s.view === 'overview' && sector() !== 'pdf') note += ' · ' + sector().toUpperCase()
  if (s.view === 'tmd' && s.axes.includes('kt'))
    note = 'Momentum space · Conditional Fourier reconstruction'
  if (s.view === 'pdf') note += ' = ' + fmt(s.params.mu0) + ' GeV'
  if (s.view === 'overview' || s.view === 'smallx')
    note += ' &nbsp;·&nbsp; e' + s.params.target + ' &nbsp;√s = ' + s.params.energy + ' GeV'
  if (
    s.axes.length === 3 &&
    s.axes.includes('t') &&
    s.axes.includes('xi') &&
    !s.axes.some((k) => family(k) === 'q2')
  )
    note += ' · −t sections at 0.5, 2, 5, 10 GeV²'
  $('#subtitle').innerHTML = note
  const extra = hidden(),
    project = s.mode === 'Projection'
  $('#context').innerHTML = extra.length
    ? `<button class="chip ${project ? 'active' : ''}" data-action="slice">${icon(Settings2, 15)}${s.mode} ${icon(ChevronDown, 13)}</button>` +
      extra
        .map((k) => {
          const [lo, hi] = s.ranges[k] ?? variable(k).range
          return `<button class="chip" data-action="slice"><span>${symbol(k)}</span> ${project ? '∈ [' + fmt(lo) + ', ' + fmt(hi) + ']' : '= ' + fmt(s.fixed[k])} ${variable(k).unit}</button>`
        })
        .join('')
    : ''
}
function toolbar() {
  $('#tools').innerHTML =
    btn('play', s.playing ? 'Pause evolution' : 'Animate evolution', s.playing ? Pause : Play, s.playing) +
    divider +
    btn('minus', 'Zoom out', Minus) +
    btn('plus', 'Zoom in', Plus) +
    btn('reset', 'Reset camera', RotateCcw) +
    (!plot.flat ? btn('directions', 'Camera views', Box) : '') +
    divider +
    btn('labels', s.labels ? 'Hide labels' : 'Show labels', Tags, s.labels) +
    btn('focus', 'Toggle controls', Scan, document.body.classList.contains('collapsed'))
  const isTouch = matchMedia('(pointer: coarse)').matches
  $('#hint').innerHTML =
    '<span>' +
    icon(plot.flat ? Grab : Orbit, 15) +
    'Drag to ' +
    (plot.flat ? 'pan' : 'rotate') +
    '</span><span>' +
    icon(Mouse, 14) +
    (isTouch ? (plot.flat ? 'Use + / −' : 'Pinch') : 'Scroll') +
    ' to zoom</span><span>' +
    icon(MousePointer2, 15) +
    (isTouch ? 'Tap' : 'Click') +
    ' to inspect</span>'
}
function group(title: string, body: string) {
  return `<div class="group"><h3>${title}</h3>${body}</div>`
}
function layerRow(id: string) {
  const l = layers[id],
    on = shown(id),
    isFlow = l.group.startsWith('Evolution')
  const absent =
    on &&
    !(id === 'unknown' && plot.model.cloud.length) &&
    ![...plot.model.paths, ...plot.model.sheets].some((o) => o.key === id)
  const swatch = `<span class="swatch ${id === 'conditional' ? 'hatch' : id === 'unknown' ? 'dot' : isFlow ? 'line' : ''}" style="--tint:${l.color}">${isFlow ? icon(MoveRight, 19, 2.35) : ''}</span>`
  return (
    `<div class="layer ${on ? '' : 'off'} ${absent ? 'absent' : ''}"><button class="layer-label" data-action="guide:${id}" title="${absent ? 'No visible region on these axes. ' : ''}About ${l.name}">${swatch}${l.name}</button>` +
    btn(
      'solo:' + id,
      s.solo === id ? 'Show all layers' : 'Isolate ' + l.name,
      Crosshair,
      s.solo === id,
      'solo',
      15,
    ) +
    btn('toggle:' + id, (on ? 'Hide ' : 'Show ') + l.name, on ? Eye : EyeOff, false, 'visibility', 17) +
    '</div>'
  )
}
type Numeric = Exclude<keyof Params, 'target'>
const fieldSpec: Partial<Record<Numeric, [string, number, number, number, string?]>> = {
  xmin: ['Lower x', 0.01, 0.48, 0.01],
  xmax: ['Upper x', 0.51, 0.99, 0.01],
  mu0: ['μ₀', 1, 5, 0.1, 'GeV'],
  muPert: ['Perturbative floor', 0.6, 3, 0.1, 'GeV'],
  lambdaQCD: ['Λ_QCD', 0.1, 0.5, 0.01, 'GeV'],
  zeta0: ['Reference √ζ', 1, 10, 0.1, 'GeV'],
  gpdSmall: ['Small |x| and ξ', 0.01, 0.3, 0.01],
  gpdEnd: ['Endpoint width', 0.01, 0.3, 0.01],
  crossWidth: ['Crossover half-width', 0, 0.2, 0.005],
  bMatch: ['Short-distance limit', 0.02, 0.45, 0.01, 'fm'],
  bMax: ['LaMET upper bₜ', 0.5, 2, 0.05, 'fm'],
  energy: ['√s per nucleon', 20, 141, 1, 'GeV'],
  ymin: ['Minimum y', 0.001, 0.3, 0.001],
  ymax: ['Maximum y', 0.35, 1, 0.01],
  x0: ['Small-x onset', 0.001, 0.1, 0.001],
  xs: ['GBW xₛ', 0.00001, 0.001, 0.000001],
  q0sq: ['Q₀²', 0.1, 3, 0.05, 'GeV²'],
  lambda: ['Exponent λ', 0.1, 0.5, 0.001],
}
function sliders(...names: Numeric[]) {
  return names
    .map((k) => {
      const [label, min, max, step, unit = ''] = fieldSpec[k]!
      return `<label class="form-row" for="param-${k}">${label}<output id="out-${k}">${fmt(s.params[k], 4)} ${unit}</output></label>
    <input type="range" id="param-${k}" data-param="${k}" aria-label="${label}" min="${min}" max="${max}" step="${step}" value="${s.params[k]}">`
    })
    .join('')
}
function settingsBody() {
  const isDIS = s.view === 'overview' || s.view === 'smallx'
  return (
    (isDIS
      ? group(
          'Collision system',
          '<div class="form-row">Target' +
            switcher('Target', ['Proton', 'Gold'], s.params.target === 'p' ? 'Proton' : 'Gold', 'target') +
            '</div>' +
            (s.params.target === 'Au'
              ? '<p>Gold uses an illustrative A¹ᐟ³ enhancement. LaMET inputs remain nucleon references.</p>'
              : '') +
            sliders('energy', 'ymin', 'ymax') +
            `<label class="form-row">EIC ∩ saturation<input type="checkbox" data-key="overlap" ${s.enabled.overlap ? 'checked' : ''}></label><p>Show the shared phase space of the two visible regions.</p>`,
        )
      : '') +
    group(
      'Reference scales',
      `<label class="form-row">Show scale guides<input type="checkbox" data-reference ${s.guides ? 'checked' : ''}></label><p>Dashed lines mark the perturbative floor and Λ<sub>QCD</sub> where they fall inside the plot.</p>` +
        sliders('muPert', 'lambdaQCD'),
    ) +
    (s.view === 'smallx'
      ? ''
      : group(
          'LaMET input',
          '<p>Illustrative windows for the matched input. Hatched extensions require additional information.</p>' +
            (s.view === 'gpd' ? '' : sliders('xmin', 'xmax')) +
            sliders('mu0'),
        )) +
    (sector() === 'tmd' || s.view === 'overview'
      ? group('TMD input', sliders('zeta0', 'bMatch', 'bMax'))
      : '') +
    (sector() === 'gpd' || s.view === 'overview'
      ? group('GPD input', sliders('gpdSmall', 'gpdEnd', 'crossWidth'))
      : '') +
    (isDIS ? group('Saturation model', sliders('x0', 'q0sq', 'xs', 'lambda')) : '')
  )
}
function controls(keep = false) {
  const previous = keep ? (panel.querySelector('.body-panel')?.scrollTop ?? 0) : 0
  const ids = activeLayers(),
    groups = Array.from(new Set(ids.map((k) => layers[k].group)))
  panel.innerHTML =
    `<div class="panel-heading"><h2>${settings ? icon(SlidersHorizontal, 19) + 'Parameters' : icon(Layers, 20) + 'Layers'}</h2>` +
    btn(
      settings ? 'layers' : 'collapse',
      settings ? 'Back to layers' : 'Collapse layers',
      settings ? X : PanelRightClose,
      false,
      '',
      18,
    ) +
    '</div>' +
    '<div class="body-panel">' +
    (settings
      ? settingsBody()
      : groups
          .map((g) =>
            group(
              g,
              ids
                .filter((k) => layers[k].group === g)
                .map(layerRow)
                .join(''),
            ),
          )
          .join('')) +
    '</div>' +
    '<div class="panel-footer">' +
    (settings
      ? `<button class="settings" data-action="layers">${icon(ArrowLeft, 17)}Layers</button><button class="settings" data-action="defaults">${icon(RotateCcw, 16)}Reset</button>`
      : `<button class="settings" data-action="settings">${icon(SlidersHorizontal, 17)}Physics parameters${icon(ChevronRight, 16)}</button>`) +
    '</div>'
  $('.body-panel').scrollTop = previous
}
function showGuide(key: string) {
  const k = layers[key]?.guide ?? key
  const g = guides[k]
  if (!g) return
  guide.innerHTML =
    '<div class="guide-top"><select aria-label="Field guide topic" class="topic">' +
    Object.entries(guides)
      .map(([id, v]) => `<option value="${id}" ${k === id ? 'selected' : ''}>${v.title}</option>`)
      .join('') +
    '</select>' +
    btn('close-guide', 'Close field guide', X) +
    '</div>' +
    '<div class="eyebrow">' +
    g.eyebrow +
    '</div><h2>' +
    g.title +
    '</h2><p>' +
    g.summary +
    '</p><div class="formula">' +
    katex.renderToString(g.formula, { displayMode: true, throwOnError: false }) +
    '</div><p>' +
    g.detail +
    '</p><h3>References</h3>' +
    g.sources
      .map(
        (src) =>
          `<a href="${src.url}" target="_blank" rel="noopener noreferrer">${icon(ExternalLink, 14)}${src.title}</a>`,
      )
      .join('')
  if (!guide.open) guide.showModal()
  guide.scrollTop = 0
}
function hidePopup() {
  popup.hidden = true
  popKey = ''
}
function showPopup(key: string, anchor: HTMLElement, content: string, sticky = false) {
  if (popKey === key && !sticky) {
    hidePopup()
    return
  }
  popKey = key
  popup.innerHTML = content
  popup.hidden = false
  const b = anchor.getBoundingClientRect()
  popup.style.left =
    clamp(b.left + b.width / 2 - popup.offsetWidth / 2, 9, innerWidth - popup.offsetWidth - 9) + 'px'
  popup.style.top =
    (b.bottom + popup.offsetHeight + 14 > innerHeight && b.top > popup.offsetHeight
      ? b.top - popup.offsetHeight - 8
      : clamp(b.bottom + 8, 6, innerHeight - popup.offsetHeight - 8)) + 'px'
}
function axesPopup(idx: number, anchor: HTMLElement) {
  const current = s.axes[idx],
    c = coordinate(current)
  const options = views[s.view].available
    .map(
      (k) =>
        `<button class="option ${k === current ? 'selected' : ''}" data-action="choose:${idx}:${k}" ${compatible(axesAfter(idx, k)) ? '' : 'disabled title="GPD and TMD require separate views"'}><span class="sym">${symbol(k)}</span>${variable(k).name}${k === current ? icon(Check, 15) : ''}</button>`,
    )
    .join('')
  const scales: Scale[] =
    c.lo <= 0
      ? ['linear']
      : current === 'x' || current === 'xb'
        ? ['hybrid', 'log', 'linear']
        : ['log', 'linear']
  const labels = { linear: 'Linear', log: 'Logarithmic', hybrid: 'Hybrid' }
  showPopup(
    'axis' + idx,
    anchor,
    `<h3>${'XYZ'[idx]} axis</h3>${options}<div class="section"><label class="form-row">Scale<select aria-label="Axis scale" data-scale="${current}">${scales.map((k) => `<option value="${k}" ${k === c.scale ? 'selected' : ''}>${labels[k]}</option>`).join('')}</select></label></div>` +
      `<p>${variable(current).desc}. ${c.scale === 'hybrid' ? 'Logarithmic up to x = 0.1, then linear.' : ''}</p>`,
  )
}
function slicePopup(anchor: HTMLElement, sticky = false) {
  const project = s.mode === 'Projection'
  const rows = hidden()
    .map((k) => {
      const c = coordinate(k)
      const arr = project ? (s.ranges[k] ?? variable(k).range) : [s.fixed[k]]
      return (
        `<div class="section"><h3>${variable(k).name}</h3>` +
        arr
          .map(
            (n, i) =>
              `<label class="form-row" for="sl-${k}-${i}">${project ? (i ? 'Maximum' : 'Minimum') : symbol(k)}<output>${fmt(n, 4)} ${variable(k).unit}</output></label><input id="sl-${k}-${i}" data-fixed="${k}" data-index="${i}" type="range" value="${c.to(n)}" min="0" max="1" step="0.0001">`,
          )
          .join('') +
        '</div>'
      )
    })
    .join('')
  showPopup(
    'slice',
    anchor,
    '<h3>Hidden coordinates</h3><div class="form-row">' +
      switcher('Hidden coordinates', ['Slice', 'Projection'], s.mode, 'mode') +
      '</div><p>' +
      (project
        ? 'Union over each selected interval. Colors can overlap at different hidden coordinates.'
        : 'Fix the remaining variables at the values below.') +
      '</p>' +
      rows +
      `<button class="option" data-action="reset-slice">${icon(RotateCcw, 15)}Reset hidden values</button>`,
    sticky,
  )
}
function inspect(hit?: Hit, pin = false) {
  inspector.hidden = !hit
  if (!hit) return
  const { v, flags } = hit
  const data = plot.model.ctx.values(v)
  const keys = activeLayers().filter((k) => flags & layers[k].flag)
  const sat =
    (flags & Flag.SatQ ? 'Q² ≤ Qₛ²' : '') +
    (flags & Flag.SatQ && flags & Flag.SatK ? ' · ' : '') +
    (flags & Flag.SatK ? 'k⊥ ≤ Qₛ' : '')
  const lines = keys
    .map((k) => `<span class="hit" style="color:${layers[k].color}">${layers[k].name}</span>`)
    .join('')
  const x = data.y !== undefined ? fromRapidity(data.y, s.params) : (data.xb ?? data.x)
  const q = data.q2 ?? data.mu2
  const extras: string[] = []
  if (pin) {
    if (flags & Flag.SmallX && x && x > 0) extras.push('Qₛ² = ' + fmt(saturation(x, s.params)) + ' GeV²')
    if (flags & Flag.EIC && x && q) extras.push('y = ' + fmt(q / (s.params.energy ** 2 * x)))
    if (q !== undefined && !(flags & Flag.Forbidden))
      extras.push(
        (data.q2 !== undefined ? 'Q ' : 'μ ') +
          (q < s.params.muPert ** 2 ? '&lt;' : '≥') +
          ' ' +
          fmt(s.params.muPert) +
          ' GeV',
      )
  }
  inspector.classList.toggle('pinned', pin)
  inspector.innerHTML =
    (pin ? btn('unlock', 'Unpin point', X, false, '', 15) : '') +
    '<div class="coords">' +
    s.axes
      .map((k) => '<span>' + symbol(k) + ' = ' + fmt(data[k]!, 4) + ' ' + variable(k).unit + '</span>')
      .join('') +
    '</div>' +
    (flags & Flag.Forbidden ? 'Kinematically forbidden' : lines || 'Outside the selected regions') +
    (sat ? '<div>' + sat + '</div>' : '') +
    (extras.length ? '<div>' + extras.join(' · ') + '</div>' : '') +
    (flags & Flag.Conditional ? '<div>Conditional on additional input</div>' : '') +
    (s.mode === 'Projection' && hidden().length ? '<div>Union over hidden coordinates</div>' : '')
}
plot.onHit = inspect
plot.onPickGuide = showGuide
const update = (reset = false) => {
  plot.update(reset)
  top()
  controls()
  toolbar()
}
function setView(v: View) {
  if ((s.view === 'gpd') !== (v === 'gpd')) {
    if (s.fixed.x <= 0) s.fixed.x = defaultPoint.x
    delete s.ranges.x
  }
  s.view = v
  s.axes = [...views[v].axes]
  s.solo = ''
  lastZ = undefined
  settings = false
  if (narrow.matches) collapse(true)
  update(true)
}
function axesAfter(idx: number, k: Axis) {
  const next = [...s.axes]
  const other = next.findIndex((a) => family(k) === family(a))
  if (other >= 0 && other !== idx) next[other] = next[idx]
  next[idx] = k
  return next
}
function choose(idx: number, k: Axis) {
  const next = axesAfter(idx, k)
  if (!compatible(next)) return
  s.axes = next
  s.solo = ''
  update(true)
}
function dimensions(d: string) {
  if (d === '2D' && !plot.flat) lastZ = s.axes.pop()
  if (d === '3D' && plot.flat && plot.renderer) {
    const third = [lastZ, ...views[s.view].axes, ...views[s.view].available].find(
      (k) => k && compatible([...s.axes, k]) && !s.axes.some((axis) => family(axis) === family(k)),
    )
    if (third) s.axes.push(third)
  }
  s.solo = ''
  update(true)
}
async function save() {
  const labels = activeLayers()
    .filter(
      (k) =>
        shown(k) &&
        ((k === 'unknown' && plot.model.cloud.length) ||
          [...plot.model.sheets, ...plot.model.paths].some((o) => o.key === k)),
    )
    .map((k) => layers[k])
  const names = s.axes.map((k) => variable(k).label.replace('xᴮ', 'x_B')).join(' × ')
  const note =
    $('#subtitle').textContent +
    '  ' +
    Array.from($('#context').children)
      .map((el) => el.textContent)
      .join('  ·  ') +
    (labels.some((l) => l === layers.conditional) ? '  •  Hatched reach requires additional input.' : '') +
    (s.view === 'overview' && sector() === 'pdf' && s.axes.includes('kt')
      ? ' PDF reach is independent of k⊥.'
      : '')
  try {
    await exportPlot({
      canvas: plot.capture(),
      svg: plot.svg,
      subtitle: views[s.view].title + '   /   ' + names,
      labels,
      note,
    })
    toast('PNG saved')
  } catch {
    toast('Export unavailable. Try resetting the camera.')
  }
}
let scheduled = false
const geometryChanged = () => {
  if (!scheduled) {
    scheduled = true
    requestAnimationFrame(() => {
      scheduled = false
      plot.update()
      context()
      if (!settings) controls(true)
    })
  }
}
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement
  if (el.dataset.param) {
    const key = el.dataset.param as Numeric
    const prior = s.params[key]
    s.params[key] = +el.value
    if (key === 'mu0' || key === 'zeta0') {
      const ax: Axis[] = key === 'mu0' ? ['q2', 'mu2'] : ['zeta']
      for (const k of ax)
        if (s.fixed[k] === prior ** (k === 'zeta' ? 1 : 2))
          s.fixed[k] = (+el.value) ** (k === 'zeta' ? 1 : 2)
    }
    $('#out-' + key).textContent = fmt(+el.value, 4) + ' ' + (fieldSpec[key]![4] ?? '')
    geometryChanged()
  }
  if (el.dataset.fixed) {
    const k = el.dataset.fixed as Axis,
      c = coordinate(k),
      i = +el.dataset.index!
    let n = c.from(+el.value)
    if (s.mode === 'Slice') {
      const reference = k === 'q2' || k === 'mu2' ? s.params.mu0 ** 2 : k === 'zeta' ? s.params.zeta0 : 0
      if (reference && Math.abs(c.to(reference) - +el.value) < 0.008) {
        n = reference
        el.value = String(c.to(n))
      }
      s.fixed[k] = n
    } else {
      const range = s.ranges[k] ?? ([...variable(k).range] as [number, number])
      range[i] = n = i ? Math.max(range[0], n) : Math.min(range[1], n)
      el.value = String(c.to(n))
      s.ranges[k] = range
    }
    el.previousElementSibling!.querySelector('output')!.textContent = fmt(n, 4) + ' ' + variable(k).unit
    geometryChanged()
  }
})
document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement
  if (el.hasAttribute('data-reference')) {
    s.guides = el.checked
    plot.dirty = true
  }
  if (el.dataset.key) {
    s.enabled[el.dataset.key] = el.checked
    if (el.checked) {
      s.solo = ''
      s.enabled.eic = s.enabled.saturation = true
    }
    plot.update()
  }
  if (el.classList.contains('topic')) showGuide(el.value)
  if (el.dataset.scale) {
    s.scales[el.dataset.scale as Axis] = el.value as Scale
    hidePopup()
    update()
  }
})
document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement
  const button = target.closest<HTMLElement>('[data-action]')
  if (target === guide) {
    const b = guide.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
      guide.close()
  }
  if (!button) {
    if (!popup.contains(target)) hidePopup()
    return
  }
  const [command, arg, extra] = button.dataset.action!.split(':')
  if (!['axis', 'slice', 'mode', 'reset-slice', 'directions'].includes(command)) hidePopup()
  switch (command) {
    case 'view':
      setView(arg as View)
      break
    case 'dim':
      dimensions(arg)
      break
    case 'axis':
      axesPopup(+arg, button)
      break
    case 'choose':
      choose(+arg, extra as Axis)
      break
    case 'slice':
      slicePopup(button)
      break
    case 'mode':
      s.mode = arg as typeof s.mode
      plot.update()
      context()
      if (!settings) controls(true)
      slicePopup($('#context button'), true)
      break
    case 'reset-slice':
      s.fixed = { ...defaultPoint, q2: s.params.mu0 ** 2, mu2: s.params.mu0 ** 2, zeta: s.params.zeta0 }
      s.ranges = {}
      plot.update()
      context()
      if (!settings) controls(true)
      slicePopup($('#context button'), true)
      break
    case 'collapse':
    case 'expand':
    case 'focus':
      collapse(!document.body.classList.contains('collapsed'))
      toolbar()
      break
    case 'settings':
    case 'layers':
      settings = command === 'settings'
      controls()
      break
    case 'guide':
      showGuide(arg)
      break
    case 'close-guide':
      guide.close()
      break
    case 'toggle':
      s.enabled[arg] = !shown(arg)
      s.solo = ''
      plot.update()
      controls(true)
      break
    case 'solo':
      s.solo = s.solo === arg ? '' : arg
      s.enabled[arg] = true
      plot.update()
      controls(true)
      break
    case 'target':
      s.params.target = arg === 'Gold' ? 'Au' : 'p'
      s.params.energy = arg === 'Gold' ? 89 : 141
      controls(true)
      plot.update()
      context()
      break
    case 'defaults':
      s.params = { ...defaults }
      s.enabled.overlap = false
      s.guides = false
      s.fixed = { ...defaultPoint }
      s.ranges = {}
      update()
      break
    case 'plus':
      plot.zoom(1.17)
      break
    case 'minus':
      plot.zoom(1 / 1.17)
      break
    case 'reset':
      plot.reset()
      plot.unlock()
      break
    case 'play':
      s.playing = !s.playing
      toolbar()
      break
    case 'labels':
      s.labels = !s.labels
      plot.dirty = true
      toolbar()
      break
    case 'directions':
      showPopup(
        'camera',
        button,
        '<h3>Camera view</h3>' +
          ['Oblique', 'Front', 'Top', 'Side']
            .map((k) => `<button class="option" data-action="camera:${k}">${k}</button>`)
            .join(''),
      )
      break
    case 'camera':
      plot.preset(arg)
      break
    case 'unlock':
      plot.unlock()
      break
    case 'fullscreen':
      ;(document.fullscreenElement
        ? document.exitFullscreen()
        : document.fullscreenEnabled
          ? document.documentElement.requestFullscreen()
          : Promise.reject()
      ).catch(() => toast('Full screen is unavailable in this window'))
      break
    case 'export':
      save()
      break
  }
})
document.addEventListener('fullscreenchange', top)
document.addEventListener('keydown', (e) => {
  if (guide.open) return
  if (e.key === 'Escape') {
    hidePopup()
    plot.unlock()
    if (narrow.matches) collapse(true)
  }
  if ((e.target as Element).matches('input, select, button')) return
  if (e.key === '+' || e.key === '=') plot.zoom(1.17)
  if (e.key === '-') plot.zoom(1 / 1.17)
  if (e.key === '0') plot.reset()
  if (e.key === ' ') {
    e.preventDefault()
    s.playing = !s.playing
    toolbar()
  }
})
window.addEventListener('resize', hidePopup)
update(true)
if (!plot.renderer) toast('WebGL 2 unavailable. Using the interactive 2D view.')
