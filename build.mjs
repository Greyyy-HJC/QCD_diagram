import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
const read = (p) => readFile(p, 'utf8')
const [tpl, app, style, katex] = await Promise.all([
  read('src/index.html'),
  build({
    entryPoints: ['src/main.ts'],
    bundle: true,
    format: 'iife',
    target: 'es2021',
    minify: true,
    write: false,
    legalComments: 'inline',
  }),
  read('src/style.css'),
  read('node_modules/katex/dist/katex.min.css'),
])
// Keep only WOFF2, and inline every asset so file:// has no subrequests.
const math = katex.replace(
  /src:url\(([^)]+\.woff2)\)[^;}]+/g,
  'src:url(./node_modules/katex/dist/$1) format("woff2")',
)
const css = await build({
  stdin: { contents: math + '\n' + style, loader: 'css', resolveDir: process.cwd() },
  bundle: true,
  minify: true,
  write: false,
  loader: { '.woff2': 'dataurl' },
})
const packages = [
  'three',
  'katex',
  'lucide',
  'd3-contour',
  'd3-array',
  'internmap',
  '@fontsource-variable/inter',
  '@fontsource/ibm-plex-mono',
]
const notices = (
  await Promise.all(
    packages.map(async (name) => name + '\n' + (await read('node_modules/' + name + '/LICENSE'))),
  )
).join('\n\n')
const html = tpl
  .replace(
    '</body>',
    () => '<script type="text/plain" id="third-party-notices">' + notices + '</script>\n</body>',
  )
  .replace('/* STYLES */', () => css.outputFiles[0].text)
  .replace('/* APP */', () => app.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'))
await writeFile('QCD-Atlas.html', html)
console.log('QCD-Atlas.html', (Buffer.byteLength(html) / 1024 / 1024).toFixed(2), 'MiB')
