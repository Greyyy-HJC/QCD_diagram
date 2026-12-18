import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { buildModel, type Model, type XY, type Sheet } from './geometry'
import { clamp, fmt, layers, state, variable, type Vec } from './atlas'
const center: Vec = [0.5, 0.5, 0.5]
const path = (points: XY[]) =>
  points.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(2) + ',' + y.toFixed(2)).join('')
const len = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1])
const add = ([x, y]: XY, [a, b]: XY, s = 1): XY => [x + a * s, y + b * s]
const sub = (a: XY, b: XY) => add(a, b, -1)
const f = (n: number) => n.toFixed(2)
const dot = (a: XY, b: XY) => a[0] * b[0] + a[1] * b[1]
const unit = (a: XY): XY => [a[0] / Math.hypot(...a), a[1] / Math.hypot(...a)]
const vec = (a: Vec, i: number, x: number): Vec => a.map((v, k) => (k === i ? x : v)) as Vec
const color = (key: string) => layers[key].color
const text = (p: XY, s: string, size = 13, fill = '#abbad0', attrs = '') =>
  `<text x="${f(p[0])}" y="${f(p[1])}" font-size="${size}" fill="${fill}" dominant-baseline="central" text-anchor="middle" ${attrs}>${s}</text>`
const line = (points: XY[], c: string, width: number, opacity: number, extra = '') =>
  `<path d="${path(points)}" stroke="${c}" stroke-width="${width}" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}" ${extra}/>`
function pattern(key: string, style: string) {
  const c = color(key)
  return (
    `<pattern id="pat-${key}-${style}" width="10" height="10" patternUnits="userSpaceOnUse">` +
    (style === 'dot'
      ? `<circle r="1.1" cx="4" cy="4" fill="${c}" opacity=".55"/>`
      : style === 'mesh'
        ? `<path d="M0 0V10H10" stroke="${c}" stroke-width=".7" fill="none" opacity=".45"/>`
        : `<path d="M-1 1L1 -1M0 10L10 0M9 11L11 9" stroke="${c}" stroke-width=".8" opacity=".44"/>`) +
    '</pattern>'
  )
}
export type Hit = { v: Vec; flags: number; key?: string }
export class Plot {
  canvas: HTMLCanvasElement
  svg: SVGSVGElement
  renderer?: T.WebGLRenderer
  camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.01, 100)
  scene = new T.Scene()
  controls?: OrbitControls
  model!: Model
  dims: Vec = [1.98, 1.03, 1.09]
  w = 1
  h = 1
  dirty = true
  zoom2 = 1
  pan: XY = [0, 0]
  drag?: XY
  start?: XY
  locked?: Hit
  onHit: (hit?: Hit, pin?: boolean) => void = () => {}
  onPickGuide: (key: string) => void = () => {}
  private tags: XY[] = []
  private tagWidths: number[] = []
  private motionTime = 0
  private changed = 0
  private lastMove = 0
  private ray = new T.Raycaster()
  constructor(public root: HTMLElement) {
    this.svg = root.querySelector('svg')!
    this.canvas = root.querySelector('canvas')!
    try {
      const context = this.canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
      })
      if (context) {
        this.renderer = new T.WebGLRenderer({
          canvas: this.canvas,
          context,
          alpha: true,
          antialias: true,
          preserveDrawingBuffer: true,
        })
        this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
        this.controls = new OrbitControls(this.camera, this.canvas)
        this.controls.enableDamping = true
        this.controls.dampingFactor = 0.14
        this.controls.minZoom = 0.45
        this.controls.maxZoom = 6
        this.controls.zoomSpeed = 0.8
        this.controls.addEventListener('change', () => {
          this.dirty = true
        })
      }
    } catch (e) {
      console.warn('Falling back to SVG', e)
    }
    this.events()
    new ResizeObserver(() => this.resize()).observe(root)
    this.reset()
    this.frame(0)
  }
  get flat() {
    return state.axes.length === 2
  }
  private physical = ([x, y, z]: Vec) =>
    new T.Vector3((x - 0.5) * this.dims[0], (y - 0.5) * this.dims[1], (0.5 - z) * this.dims[2])
  screen = (v: Vec): XY => {
    if (this.flat)
      return [
        this.w * 0.5 + 12 + (v[0] - 0.5) * (this.w - (this.w < 550 ? 88 : 155)) * this.zoom2 + this.pan[0],
        this.h * 0.5 - 7 + (0.5 - v[1]) * (this.h - 106) * this.zoom2 + this.pan[1],
      ]
    const p = this.physical(v).project(this.camera)
    return [((p.x + 1) * this.w) / 2, ((1 - p.y) * this.h) / 2]
  }
  private resize() {
    this.w = Math.max(1, this.root.clientWidth)
    this.h = Math.max(1, this.root.clientHeight)
    this.svg.setAttribute('viewBox', `0 0 ${this.w} ${this.h}`)
    this.renderer?.setSize(this.w, this.h, false)
    const ratio = this.w / this.h
    const portrait = this.w < 600
    const width = clamp(1.34 * ratio, 1.39, 2.55)
    const prev = this.dims[0]
    const nextY = portrait ? clamp(1.22 / ratio, 1.08, 2.3) : 1.03
    const nextZ = portrait ? 0.94 : 1.09
    const changed = prev !== width || this.dims[1] !== nextY
    this.dims = [width, nextY, nextZ]
    const aspect = Math.max(
      ((width * 0.907 + nextZ * 0.422) * this.h) / Math.max(100, this.w - (portrait ? 91 : 130)),
      ((0.955 * nextY + width * 0.139 + 0.303 * nextZ) * this.h) / Math.max(120, this.h - 98),
    )
    Object.assign(this.camera, {
      left: (-aspect * ratio) / 2,
      right: (aspect * ratio) / 2,
      top: aspect / 2,
      bottom: -aspect / 2,
    })
    this.camera.updateProjectionMatrix()
    if (!this.flat && changed && this.model) this.meshes()
    this.dirty = true
  }
  update(reset = false) {
    if (!this.renderer && state.axes.length === 3) state.axes = state.axes.slice(0, 2)
    this.locked = undefined
    this.onHit()
    this.model = buildModel()
    this.canvas.style.display = this.flat ? 'none' : 'block'
    if (this.controls) this.controls.enabled = !this.flat
    if (reset) this.reset()
    this.resize()
    this.meshes()
    this.dirty = true
  }
  reset() {
    this.camera.position.set(4.25, 3.55, 9.15)
    this.camera.up.set(0, 1, 0)
    this.camera.zoom = 1
    this.camera.lookAt(0, 0, 0)
    this.controls?.target.set(0, 0, 0)
    this.controls?.update()
    this.camera.updateProjectionMatrix()
    this.zoom2 = 1
    this.pan = [0, 0]
    this.dirty = true
  }
  preset(face: string) {
    this.reset()
    if (face === 'Front') this.camera.position.set(0, 0, 9)
    if (face === 'Side') this.camera.position.set(9, 0, 0)
    if (face === 'Top') this.camera.position.set(0, 9, 0.0001)
    this.controls?.update()
    this.dirty = true
  }
  zoom(factor: number) {
    if (this.flat) this.zoom2 = clamp(this.zoom2 * factor, 0.5, 6)
    else {
      this.camera.zoom = clamp(this.camera.zoom * factor, 0.45, 6)
      this.camera.updateProjectionMatrix()
    }
    this.dirty = true
  }
  // Capture raster geometry at the PNG scale. SVG labels and paths remain vector until composition.
  capture() {
    const gl = this.renderer
    if (this.flat || !gl) return
    const before = gl.getPixelRatio()
    const setRatio = (r: number) => {
      gl.setPixelRatio(r)
      this.scene.children.forEach((obj) => {
        if (obj instanceof T.Mesh && obj.material.uniforms?.pixels) obj.material.uniforms.pixels.value = r
      })
    }
    try {
      setRatio(Math.min(3, 4096 / this.w, 4096 / this.h))
      gl.render(this.scene, this.camera)
      const copy = document.createElement('canvas')
      copy.width = this.canvas.width
      copy.height = this.canvas.height
      copy.getContext('2d')!.drawImage(this.canvas, 0, 0)
      return copy
    } finally {
      setRatio(before)
      gl.render(this.scene, this.camera)
    }
  }
  unlock() {
    this.locked = undefined
    this.onHit()
    this.dirty = true
  }
  private tagAt(p: XY) {
    return this.tags.findIndex(
      (q, i) => Math.abs(q[0] - p[0]) <= this.tagWidths[i] && Math.abs(q[1] - p[1]) <= 13,
    )
  }
  private events() {
    const root = this.root
    const get = (e: PointerEvent): XY => {
      const box = root.getBoundingClientRect()
      return [e.clientX - box.left, e.clientY - box.top]
    }
    root.addEventListener('pointerdown', (e) => {
      this.start = this.drag = get(e)
      if (this.flat) root.setPointerCapture(e.pointerId)
      root.classList.add('dragging')
    })
    root.addEventListener('pointermove', (e) => {
      const xy = get(e)
      if (this.drag && e.buttons) {
        if (this.flat) {
          this.pan = add(this.pan, sub(xy, this.drag))
          this.dirty = true
        }
        this.drag = xy
        if (!this.locked) this.onHit()
      } else if (!this.locked && performance.now() - this.lastMove > 38 && e.pointerType !== 'touch') {
        this.lastMove = performance.now()
        const overTag = this.tagAt(xy) >= 0
        root.style.cursor = overTag ? 'pointer' : ''
        this.onHit(overTag ? undefined : this.pick(xy))
      }
    })
    const clear = () => {
      this.drag = undefined
      this.start = undefined
      root.classList.remove('dragging')
    }
    root.addEventListener('pointerup', (e) => {
      const p = get(e)
      if (this.start && len(this.start, p) < 4 && e.button === 0) {
        const tag = this.tagAt(p)
        if (tag >= 0) {
          this.onPickGuide(this.model.tags[tag].key)
        } else {
          this.locked = this.pick(p)
          this.onHit(this.locked, !!this.locked)
          this.dirty = true
        }
      }
      clear()
    })
    root.addEventListener('pointercancel', clear)
    root.addEventListener('pointerleave', () => {
      if (!this.locked) this.onHit()
    })
    root.addEventListener(
      'wheel',
      (e) => {
        if (this.flat) {
          e.preventDefault()
          this.zoom(Math.exp(-e.deltaY * 0.001))
        }
      },
      { passive: false },
    )
    root.addEventListener('dblclick', () => {
      this.reset()
      this.unlock()
    })
  }
  private pick([x, y]: XY): Hit | undefined {
    const { ctx } = this.model
    let v: Vec, key: string | undefined
    if (this.flat) {
      const a = this.screen([0, 0, 0]),
        b = this.screen([1, 1, 0])
      v = [(x - a[0]) / (b[0] - a[0]), (y - a[1]) / (b[1] - a[1]), 0.5]
    } else {
      this.ray.setFromCamera(new T.Vector2((2 * x) / this.w - 1, 1 - (2 * y) / this.h), this.camera)
      const intersects = this.ray.intersectObjects(
        this.scene.children.filter((obj) => obj.userData.sheet),
        false,
      )
      const hit = intersects[0]
      key = hit?.object.userData.sheet
      const point =
        hit?.point ??
        this.ray.ray.intersectBox(
          new T.Box3(this.physical([0, 0, 1]), this.physical([1, 1, 0])),
          new T.Vector3(),
        )
      if (!point) return
      v = [point.x / this.dims[0] + 0.5, point.y / this.dims[1] + 0.5, 0.5 - point.z / this.dims[2]]
    }
    if (v.some((n) => n < -0.00001 || n > 1.00001)) return
    v = v.map((n) => clamp(n)) as Vec
    const q = ctx.indices('q2'),
      z = ctx.indices('zeta')
    for (const idx of [q, z])
      if (idx >= 0) {
        const t = ctx.a[idx].to(idx === q ? state.params.mu0 ** 2 : state.params.zeta0)
        if (Math.abs(v[idx] - t) < (this.flat ? 0.011 : 0.00001)) v[idx] = t
      }
    return { v, flags: ctx.evaluateAt(v), key }
  }
  private meshes() {
    this.scene.traverse((child) => {
      if (child instanceof T.Mesh || child instanceof T.Points || child instanceof T.LineSegments) {
        child.geometry.dispose()
        child.material.dispose()
      }
    })
    this.scene.clear()
    if (this.flat || !this.renderer) return
    const { cloud, sheets } = this.model
    if (cloud.length) {
      const points = new T.BufferGeometry().setFromPoints(cloud.map(this.physical))
      const dots = new T.Points(
        points,
        new T.PointsMaterial({
          size: 1.6,
          sizeAttenuation: false,
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
          color: color('unknown'),
        }),
      )
      this.scene.add(dots)
    }
    sheets.forEach((sheet, index) => {
      const rings = sheet.rings.map((ring) => ring.map(([x, y]) => new T.Vector2(x, y)))
      const tris = T.ShapeUtils.triangulateShape(rings[0], rings.slice(1)).flat()
      const uvs = rings.flat(),
        world = uvs.map(({ x, y }) => this.physical(sheet.map(x, y)))
      const geo = new T.BufferGeometry().setFromPoints(world)
      geo.setIndex(tris)
      geo.setAttribute(
        'uv',
        new T.Float32BufferAttribute(
          uvs.flatMap((q) => [q.x, q.y]),
          2,
        ),
      )
      const mat = new T.ShaderMaterial({
        uniforms: {
          pixels: { value: this.renderer!.getPixelRatio() },
          tint: { value: new T.Color(sheet.style === 'overlap' ? '#f2d5ff' : color(sheet.key)) },
          opacity: { value: sheet.alpha },
          kind: {
            value:
              sheet.style === 'hatch' ? 1 : sheet.style === 'mesh' ? 2 : sheet.style === 'blue' ? 3 : 0,
          },
        },
        vertexShader: `varying vec2 uvPos;void main(){uvPos=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
        fragmentShader: `
          varying vec2 uvPos;uniform float pixels;uniform vec3 tint;uniform float opacity;uniform int kind;
          float grid(float n){return 1.-smoothstep(0.,min(0.48,fwidth(n)*.92),abs(fract(n+.5)-.5));}
          void main(){
            vec2 uv=uvPos;
            float intensity=opacity*(.65+.55*uv.y);
            if(kind==1){ intensity+=grid((gl_FragCoord.x-gl_FragCoord.y)/(11.*pixels))*.105; }
            if(kind==2||kind==3){
              float g=max(grid(uv.x*29.),grid(uv.y*21.));
              intensity+=g*(kind==2?.16:.10);
            }
            gl_FragColor=vec4(tint,intensity);
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: T.DoubleSide,
        forceSinglePass: true,
      })
      const mesh = new T.Mesh(geo, mat)
      mesh.userData.sheet = sheet.key
      mesh.renderOrder = index + 1
      this.scene.add(mesh)
    })
  }
  private frame = (now: number) => {
    requestAnimationFrame(this.frame)
    if (this.controls?.enabled) this.controls.update()
    if (!this.model) return
    if (this.dirty) {
      this.camera.updateMatrixWorld()
      if (!this.flat) this.renderer?.render(this.scene, this.camera)
      this.overlay()
      this.dirty = false
    }
    if (state.playing && now - this.changed > 32) {
      this.motionTime += Math.min(now - this.changed, 75) / 26
      this.changed = now
      const el = this.svg.querySelector<SVGGElement>('[data-flow]')
      if (el) el.setAttribute('stroke-dashoffset', String(-this.motionTime % 45))
    }
  }
  private behind: string = ''
  private rulers() {
    const { a } = this.model.ctx
    let grid = '',
      axes = ''
    const corners: Vec[] = []
    for (let x = 0; x <= 1; x++)
      for (let y = 0; y <= 1; y++) for (let z = 0; z <= (this.flat ? 0 : 1); z++) corners.push([x, y, z])
    const origin = this.screen(center)
    const far = this.camera.position.clone().sub(this.controls?.target ?? new T.Vector3())
    const walls = [far.x > 0 ? 0 : 1, far.y > 0 ? 0 : 1, far.z > 0 ? 1 : 0]
    const taken: XY[] = []
    a.forEach((axis, i) => {
      const r = variable(axis.k),
        orient = this.flat
          ? i === 0
            ? [0, 1]
            : [-1, 0]
          : [
              [0, 1],
              [-1, 0],
              [0.87, 0.5],
            ][i]
      let best = -Infinity,
        start: Vec = [0, 0, 0]
      for (const corner of corners.filter((c) => c[i] === 0)) {
        const other = vec(corner, i, 1),
          p = this.screen(corner),
          q = this.screen(other)
        const dist = sub(this.screen(vec(corner, i, 0.5)), origin)
        const score = dot(dist, orient as XY)
        if (score > best) {
          best = score
          start = corner
        }
        if (!this.flat && len(p, q) > 1) {
          const back = corner.some((n, k) => k !== i && n === walls[k])
          grid += line([p, q], '#7e9cc9', 1, back ? 0.37 : 0.32, back ? '' : 'stroke-dasharray="4 5"')
        }
      }
      for (let j = 0; j < (this.flat ? 1 : 3); j++) {
        const normal = this.flat ? 2 : j
        if (normal === i) continue
        const dir = 3 - normal - i
        for (const n of axis.ticks) {
          const pos = axis.to(n)
          if (pos < 0 || pos > 1) continue
          const from = vec(vec(vec(center, normal, walls[normal]), i, pos), dir, 0)
          grid += line(
            [this.screen(from), this.screen(vec(from, dir, 1))],
            '#7595c2',
            0.88,
            this.flat ? 0.32 : 0.26,
          )
        }
      }
      const from = this.screen(start),
        to = this.screen(vec(start, i, 1))
      if (len(from, to) < 32) return
      const d = unit(sub(to, from))
      let norm: XY = [-d[1], d[0]]
      if (dot(norm, orient as XY) < 0) norm = [-norm[0], -norm[1]]
      axes += line([from, to], '#93accd', 1.35, 0.97)
      if (state.guides) {
        const p = state.params
        const refs: [number, string][] =
          axis.k === 'q2' || axis.k === 'mu2'
            ? [
                [p.muPert ** 2, 'μₚ²'],
                [p.lambdaQCD ** 2, 'Λ²'],
              ]
            : axis.k === 'kt'
              ? [[p.lambdaQCD, 'Λ']]
              : axis.k === 'bt'
                ? [[0.19732698 / p.lambdaQCD, 'ℏc / Λ']]
                : []
        for (const [val, name] of refs) {
          const r = axis.to(val)
          if (r <= 0 || r >= 1) continue
          const anchor = vec(start, i, r)
          for (let j = 0; j < a.length; j++)
            if (j !== i) {
              const end = vec(anchor, j, 1 - anchor[j])
              axes += line(
                [this.screen(anchor), this.screen(end)],
                '#d7ecff',
                1.2,
                0.84,
                'stroke-dasharray="5 5"',
              )
            }
          const label = add(this.screen(anchor), norm, -23)
          axes += text(label, name, 14, '#f9fbfe', 'font-weight="600"')
        }
      }
      const ticks = [axis.ticks[0], axis.ticks.at(-1)!, ...axis.ticks.slice(1, -1)]
      if (axis.scale === 'hybrid' && len(from, to) < 630) ticks.splice(ticks.indexOf(0.1), 1)
      const small = this.w < 600
      for (const tick of ticks) {
        const at = this.screen(vec(start, i, axis.to(tick)))
        const pos = add(at, norm, Math.abs(norm[0]) > 0.67 ? 24 : 17)
        const str = fmt(tick, 3)
        axes += line([at, add(at, norm, 5)], '#afc6e5', 1, 0.9)
        if (
          pos[0] > 5 &&
          pos[0] < this.w - 6 &&
          pos[1] > 7 &&
          pos[1] < this.h - 5 &&
          taken.every(
            (p) =>
              Math.abs(p[0] - pos[0]) > Math.max(26, str.length * 7 + 7) || Math.abs(p[1] - pos[1]) > 16,
          )
        ) {
          axes += text(pos, str, small ? 11 : 13, '#b0c2da', 'font-family="Plex, Inter, sans-serif"')
          taken.push(pos)
        }
      }
      let axisCenter = add(this.screen(vec(start, i, 0.5)), norm, Math.abs(norm[0]) > 0.67 ? 55 : 42)
      if (i === 1 && !this.flat) axisCenter = add(to, [0, -1], 24)
      if (i === 2) {
        axisCenter = add(this.screen(vec(start, i, 0.5)), norm, small ? 56 : 65)
        if (taken.some(([x, y]) => Math.abs(axisCenter[0] - x) < 58 && Math.abs(axisCenter[1] - y) < 19))
          axisCenter = add(to, [0, 1], 43)
      }
      const axisLabel = r.label
        .replace('xᴮ', 'x<tspan baseline-shift="sub" font-size="13">B</tspan>')
        .replace('k⊥', 'k<tspan baseline-shift="sub" font-size="14">⊥</tspan>')
      const axisText =
        '<tspan font-family="KaTeX_Main, Georgia, serif" font-style="italic" font-weight="500">' +
        axisLabel +
        '</tspan>' +
        (r.unit ? `<tspan font-size="${small ? 11 : 14}" fill="#c2d1e6">  (${r.unit})</tspan>` : '')
      axisCenter = [
        clamp(axisCenter[0], r.unit ? 46 : 16, this.w - (r.unit ? 46 : 16)),
        clamp(axisCenter[1], 12, this.h - 14),
      ]
      axes += text(
        axisCenter,
        axisText,
        small ? 17 : 21,
        '#f1f6ff',
        this.flat && i === 1 ? `transform="rotate(-90 ${axisCenter.join(' ')})"` : '',
      )
    })
    this.behind = grid
    return axes
  }
  private sheet2d(s: Sheet) {
    const d = s.rings.map((r) => path(r.map(([u, v]) => this.screen(s.map(u, v)))) + 'Z').join('')
    const c = s.style === 'overlap' ? '#f2d5ff' : color(s.key)
    return (
      (this.flat
        ? `<path d="${d}" fill-rule="evenodd" fill="${c}" fill-opacity="${s.style === 'dot' ? 0 : s.alpha}"/>` +
          (['hatch', 'mesh', 'dot'].includes(s.style)
            ? `<path d="${d}" fill-rule="evenodd" fill="url(#pat-${s.key}-${s.style})"/>`
            : '')
        : '') +
      (s.rim
        ? `<path d="${d}" fill="none" stroke="${c}" stroke-opacity="${s.rim}" stroke-linejoin="round" stroke-width="${s.rim > 0.8 ? 1.65 : 1}"/>`
        : '')
    )
  }
  private overlay() {
    const { sheets, paths, tags } = this.model
    const axes = this.rulers()
    const defs = [...new Set(sheets.map((s) => pattern(s.key, s.style)))].join('')
    let g = `<defs>${defs}</defs>` + this.behind + sheets.map((s) => this.sheet2d(s)).join('') + axes
    let flow = ''
    for (const p of paths) {
      const points = p.pts.map(this.screen),
        c = color(p.key)
      if (p.flow) {
        if (len(points[0], points.at(-1)!) < 13) continue
        const tip = points.at(-1)!,
          v = unit(sub(tip, points.at(-3)!)),
          normal: XY = [-v[1], v[0]]
        if (!v.every(Number.isFinite)) continue
        const tail = add(tip, v, -(p.width * 3 + 6))
        g += line(points, c, p.width + 6, 0.055) + line(points, c, p.width + 2, 0.15)
        g += line(points, c, p.width, p.alpha)
        g += `<path d="${path([tip, add(tail, normal, p.width + 2.3), add(tail, v, 2), add(tail, normal, -p.width - 2.3)])}Z" fill="${c}"/>`
        flow += line(points, '#ffffff', p.width * 0.88, p.alpha * 0.9, 'stroke-dasharray="1.5 43.5"')
      } else {
        if (p.width > 3) g += line(points, c, p.width + 7, 0.11)
        g += line(points, c, p.width, p.alpha, p.dash ? `stroke-dasharray="${p.dash}"` : '')
      }
    }
    g += '<g data-flow="" stroke-dashoffset="' + (-this.motionTime % 45) + '">' + flow + '</g>'
    this.tags = []
    const boxes: number[][] = []
    if (state.labels)
      tags.forEach((tag, i) => {
        const pt = this.screen(tag.at),
          c = color(tag.key)
        const small = this.w < 620
        const size = small ? 11 : tag.quiet ? 13 : 14
        const half = (tag.text.length * size * 0.57 + 18) / 2
        this.tagWidths[i] = half
        const opts: XY[] = [
          tag.offset,
          [0, -26],
          [0, 27],
          [48, -18],
          [-48, 19],
          [12, 46],
          [-5, -49],
          [0, -66],
          [0, 66],
        ]
        const to = opts
          .map((d) => add(pt, d))
          .find(
            ([x, y]) =>
              x > half + 2 &&
              x < this.w - half - 2 &&
              y > 14 &&
              y < this.h - 14 &&
              boxes.every(([u, v, w]) => Math.abs(x - u) > w + half + 6 || Math.abs(y - v) > 29),
          )
        this.tags[i] = to ?? [-100, -100]
        if (!to) return
        const [x, y] = to
        boxes.push([x, y, half])
        if (
          !tag.quiet &&
          len(pt, to) > 13 &&
          !boxes.slice(0, -1).some(([x, y, w]) => Math.abs(x - pt[0]) < w + 4 && Math.abs(y - pt[1]) < 17)
        ) {
          g += line([pt, to], c, 1, 0.75) + `<circle cx="${pt[0]}" cy="${pt[1]}" r="3" fill="${c}"/>`
        }
        g +=
          `<g data-tag="${tag.key}"><rect x="${x - half}" y="${y - 12.5}" rx="5" width="${2 * half}" height="25" fill="#091324" fill-opacity=".93" stroke="${c}" stroke-opacity="${tag.quiet ? 0.22 : 0.55}"/>` +
          text(to, tag.text, size, c, 'font-weight="600"') +
          '</g>'
      })
    if (this.locked) {
      const { v } = this.locked,
        pt = this.screen(v)
      for (let i = 0; i < state.axes.length; i++)
        g += line([pt, this.screen(vec(v, i, 0))], '#e3f9ff', 1, 0.8, 'stroke-dasharray="3 4"')
      g += `<circle cx="${pt[0]}" cy="${pt[1]}" r="8" fill="#e1f9ff" fill-opacity=".12" stroke="#f0fdff"/><circle cx="${pt[0]}" cy="${pt[1]}" r="3" fill="white"/>`
    }
    this.svg.innerHTML = g
  }
}
