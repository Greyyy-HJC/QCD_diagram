// Run after npm run build. Chromium opens the standalone file with networking disabled.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const url = new URL('../QCD-Atlas.html', import.meta.url).href
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const errors = []

async function open({ mobile = false, fallback = false } = {}) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: mobile,
    isMobile: mobile,
    offline: true,
  })
  page.setDefaultTimeout(12_000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url())
  })
  if (fallback)
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind === 'webgl2' ? null : get.call(this, kind, ...args)
      }
    })
  await page.goto(url)
  const el = (sel) => page.locator(sel)
  const button = (name) => el(`[data-action="${name}"]`).first()
  const click = (name) => button(name).click()
  const frame = () =>
    page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
  const trace = async () => {
    await frame()
    const d = await el('.field svg path[d]').evaluateAll((paths) =>
      paths.map((p) => p.getAttribute('d')).join(''),
    )
    assert.ok(d.length > 100 && !/NaN|Infinity/.test(d), 'Plot needs finite SVG geometry')
    return d
  }
  await el('.field svg text').first().waitFor()
  return { page, el, button, click, frame, trace }
}

async function exportPNG({ page, click }) {
  const [file] = await Promise.all([page.waitForEvent('download'), click('export')])
  const bytes = await readFile(await file.path())
  assert.equal(bytes.toString('ascii', 1, 4), 'PNG')
  assert.ok(bytes.readUInt32BE(16) >= 2200 && bytes.readUInt32BE(20) > 800)
}

try {
  const desktop = await open()
  const { page, el, button, click, frame, trace } = desktop
  assert.ok(await el('.field canvas').isVisible())
  const start = await trace()
  assert.ok(
    await el('.field canvas').evaluate((canvas) => {
      const thumb = document.createElement('canvas')
      const ctx = thumb.getContext('2d')
      ctx.drawImage(canvas, 0, 0, 100, 100)
      return ctx.getImageData(0, 0, 100, 100).data.some((v, i) => i % 4 === 3 && v > 0)
    }),
    'WebGL layer is empty',
  )
  await click('play')
  const { x, y, width, height } = await el('.field').boundingBox()
  const mx = x + width / 2,
    my = y + height / 2
  await page.mouse.move(mx, my)
  await page.mouse.down()
  await page.mouse.move(mx + 77, my - 38, { steps: 6 })
  await page.mouse.up()
  assert.notEqual(await trace(), start)
  await click('directions')
  await click('camera:Front')
  const front = await trace()
  await click('plus')
  assert.notEqual(await trace(), front)
  await click('reset')
  await click('labels')
  await frame()
  assert.equal(await el('[data-tag]').count(), 0)
  await click('labels')
  await click('toggle:eic')
  assert.match(await button('toggle:eic').getAttribute('aria-label'), /Show/)
  await click('toggle:eic')
  await click('solo:direct')
  assert.equal(await el('.layer:not(.off)').count(), 1)
  await click('solo:direct')
  await click('settings')
  await click('target:Gold')
  assert.match(await el('#subtitle').textContent(), /89 GeV/)
  await el('#param-energy').fill('75')
  await frame()
  assert.match(await el('#subtitle').textContent(), /75 GeV/)
  await el('[data-key="overlap"]').check()
  await click('defaults')
  assert.match(await el('#subtitle').textContent(), /141 GeV/)
  await click('layers')
  await exportPNG(desktop)
  await click('guide:dglap')
  const topics = await el('#guide option').evaluateAll((opts) => opts.map((o) => o.value))
  assert.ok(topics.length >= 15)
  for (const topic of topics) {
    await el('#guide select').selectOption(topic)
    assert.ok(
      (await el('#guide .katex').count()) && (await el('#guide a[href^="https://"]').count()),
      topic,
    )
  }
  await click('close-guide')
  await click('view:gpd')
  await click('axis:2')
  await click('choose:2:t')
  await click('slice')
  await el('#sl-mu2-0').fill('0.4')
  await frame()
  const slice = await trace()
  await click('mode:Projection')
  await el('#sl-mu2-1').fill('0.85')
  assert.notEqual(await trace(), slice)
  await click('mode:Slice')
  await click('reset-slice')
  await page.keyboard.press('Escape')
  await click('view:tmd')
  await click('axis:1')
  await click('choose:1:kt')
  assert.match(await el('#subtitle').textContent(), /Fourier/)
  await click('dim:2D')
  assert.ok(await el('.field canvas').isHidden())
  await click('dim:3D')
  assert.ok(await el('.field canvas').isVisible())
  await click('view:smallx')
  await click('axis:0')
  await click('choose:0:y')
  assert.match(await button('axis:0').getAttribute('aria-label'), /rapidity/i)
  await trace()
  await click('view:pdf')
  await click('axis:0')
  await el('#popup select').selectOption('linear')
  await trace()
  await click('labels')
  await frame()
  await page.mouse.click(mx, my)
  assert.ok(await el('#inspector.pinned').isVisible())
  await click('unlock')
  await exportPNG(desktop)
  await page.close()

  const mobile = await open({ mobile: true })
  await mobile.button('expand').tap()
  assert.ok(await mobile.el('#panel').isVisible())
  await mobile.button('collapse').tap()
  await mobile.button('view:gpd').tap()
  await mobile.trace()
  assert.ok(await mobile.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await mobile.page.close()

  const fallback = await open({ fallback: true })
  for (const view of ['overview', 'gpd', 'tmd', 'smallx', 'pdf']) {
    await fallback.click('view:' + view)
    assert.ok(await fallback.button('dim:3D').isDisabled())
    assert.equal(await fallback.el('.axis-btn').count(), 2)
    await fallback.trace()
  }
  await fallback.page.close()
  assert.deepEqual(errors, [])
  console.log('Passed offline desktop, PNG, mobile and WebGL fallback tests.')
} finally {
  await browser.close()
}
