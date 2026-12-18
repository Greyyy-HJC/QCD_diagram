type PlotExport = {
  canvas?: HTMLCanvasElement
  svg: SVGSVGElement
  subtitle: string
  labels: { name: string; color: string }[]
  note: string
}

const font = 'Inter, "Segoe UI", Arial, sans-serif'
const ink = '#ebf2ff'
const accent = '#5de2d2'
const background = '#080e1d'

// An SVG decoded as an image has its own document and cannot see the page's fonts.
function freezeOverlay(svg: SVGSVGElement, width: number, height: number) {
  const copy = svg.cloneNode(true) as SVGSVGElement
  copy.style.width = `${width}px`
  copy.style.height = `${height}px`
  copy.setAttribute('width', String(width))
  copy.setAttribute('height', String(height))
  copy.style.fontFamily = getComputedStyle(svg).fontFamily || font
  const faces: string[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet.href) continue
    for (const rule of Array.from(sheet.cssRules)) {
      if (
        rule instanceof CSSFontFaceRule &&
        rule.cssText.includes('data:') &&
        !rule.style.fontFamily.includes('KaTeX')
      )
        faces.push(rule.cssText)
    }
  }
  if (faces.length) {
    const style = document.createElementNS(svg.namespaceURI, 'style')
    style.textContent = faces.join('\n')
    copy.prepend(style)
  }
  const xml = new XMLSerializer().serializeToString(copy)
  return new Blob([xml], { type: 'image/svg+xml;charset=utf-8' })
}

function wrap(ctx: CanvasRenderingContext2D, text: string, available: number) {
  const lines: string[] = []
  let current = ''
  for (const word of text.trim().split(/\s+/)) {
    const next = current ? current + ' ' + word : word
    if (current && ctx.measureText(next).width > available) {
      lines.push(current)
      current = word
    } else current = next
  }
  if (current) lines.push(current)
  return lines
}

export async function exportPlot(input: PlotExport): Promise<void> {
  await document.fonts.ready
  const { svg, canvas, subtitle, labels, note } = input
  const box = svg.getBoundingClientRect()
  const w = box.width || svg.viewBox.baseVal.width
  const h = box.height || svg.viewBox.baseVal.height
  if (!(w > 0 && h > 0)) throw new Error('The plot has no visible area.')

  // Use a fixed typographic scale even when the plot is exported from a phone.
  const layout = 1200
  const margin = 38
  const chartHeight = (layout * h) / w
  const output = document.createElement('canvas')
  const ctx = output.getContext('2d')
  if (!ctx) throw new Error('PNG canvas unavailable.')
  ctx.font = `500 20px ${font}`
  const headings = wrap(ctx, subtitle, layout - margin - 250)
  const top = 84 + 26 * Math.max(0, headings.length - 1)
  const bottom = top + chartHeight
  let x = margin
  let y = bottom + 32
  ctx.font = `500 15px ${font}`
  const legend = labels.map((label) => {
    const width = 24 + ctx.measureText(label.name).width
    if (x > margin && x + width > layout - margin) {
      x = margin
      y += 30
    }
    const item = { ...label, x, y }
    x += width + 29
    return item
  })
  ctx.font = `400 14px ${font}`
  const notes = wrap(ctx, note, layout - margin * 2)
  const noteY = labels.length ? y + 33 : y
  const height = noteY + Math.max(0, notes.length - 1) * 21 + 29
  // Bound memory for very tall windows and high-DPI displays.
  const scale = Math.min(Math.max(2200, 2.5 * w), 4096, (5600 * layout) / height) / layout
  output.width = Math.ceil(layout * scale)
  output.height = Math.ceil(height * scale)
  ctx.scale(scale, scale)
  ctx.fillStyle = background
  ctx.fillRect(0, 0, layout + 1, height + 1)

  // Capture both layers in the same frame, before decoding the SVG asynchronously.
  if (canvas) ctx.drawImage(canvas, 0, top, layout, chartHeight)
  const overlay = freezeOverlay(svg, output.width, Math.round(chartHeight * scale))
  const src = URL.createObjectURL(overlay)
  try {
    const image = new Image()
    image.src = src
    await image.decode()
    ctx.drawImage(image, 0, top, layout, chartHeight)
  } finally {
    URL.revokeObjectURL(src)
  }

  ctx.textBaseline = 'middle'
  ctx.fillStyle = accent
  ctx.fillRect(margin, top / 2 - 14, 4, 28)
  ctx.fillStyle = ink
  ctx.font = `650 30px ${font}`
  ctx.fillText('QCD Atlas', margin + 17, top / 2)
  ctx.strokeStyle = '#2b394f'
  ctx.beginPath()
  ctx.moveTo(222, top / 2 - 14)
  ctx.lineTo(222, top / 2 + 14)
  for (const y of [top, bottom]) {
    ctx.moveTo(margin, y)
    ctx.lineTo(layout - margin, y)
  }
  ctx.stroke()
  ctx.fillStyle = '#afc3da'
  ctx.font = `500 20px ${font}`
  headings.forEach((line, i) => ctx.fillText(line, 250, 42 + i * 26))
  ctx.font = `500 15px ${font}`
  for (const item of legend) {
    ctx.fillStyle = item.color
    ctx.beginPath()
    ctx.arc(item.x + 6, item.y, 5.5, 0, 2 * Math.PI)
    ctx.fill()
    ctx.fillStyle = ink
    ctx.fillText(item.name, item.x + 20, item.y)
  }
  ctx.font = `400 14px ${font}`
  ctx.fillStyle = '#a1b4cb'
  notes.forEach((line, i) => ctx.fillText(line, margin, noteY + i * 21))

  const png = await new Promise<Blob>((resolve, reject) => {
    output.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed.'))), 'image/png')
  })
  const link = document.createElement('a')
  link.download = 'QCD-Atlas.png'
  link.href = URL.createObjectURL(png)
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
}
