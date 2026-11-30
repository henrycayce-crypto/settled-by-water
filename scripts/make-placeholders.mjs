// Generates placeholder images (number + title) for every object in
// exhibition.json whose image file doesn't exist yet. Real photos are never
// overwritten. Run with: npm run placeholders
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

const root = join(dirname(new URL(import.meta.url).pathname), '..')
const content = JSON.parse(readFileSync(join(root, 'src/content/exhibition.json'), 'utf8'))

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// Plinth objects stand in 3D, so their placeholder is a cut-out vessel
// silhouette on a transparent background (like a background-removed photo).
function vesselSvg(n) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1100" viewBox="0 0 800 1100">
  <path d="M310 60 h180 v40 q-10 30 -30 60 q140 120 170 330 q30 260 -120 500 q-30 50 -10 70 h-200 q20 -20 -10 -70 q-150 -240 -120 -500 q30 -210 170 -330 q-20 -30 -30 -60 z"
    fill="#b9895a" stroke="#7a5532" stroke-width="10"/>
  <path d="M175 420 q225 60 450 0 M150 560 q250 60 500 0" fill="none" stroke="#7a5532" stroke-width="8" opacity="0.6"/>
  <text x="400" y="760" text-anchor="middle" font-family="Georgia, serif" font-size="220" fill="#f4e6d2">${n}</text>
  <text x="400" y="840" text-anchor="middle" font-family="Helvetica, sans-serif" font-size="34" fill="#f4e6d2">PLACEHOLDER</text>
</svg>
`
}

content.objects.forEach((obj, i) => {
  // Alternate portrait / landscape so frame sizing is visible.
  const [w, h] = i % 2 === 0 ? [1200, 1500] : [1600, 1100]
  const title = obj.title.replace('[PLACEHOLDER] ', '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="100%" height="100%" fill="#d9cfbd"/>
  <rect x="40" y="40" width="${w - 80}" height="${h - 80}" fill="none" stroke="#8a7d68" stroke-width="6" stroke-dasharray="24 16"/>
  <text x="50%" y="45%" text-anchor="middle" font-family="Georgia, serif" font-size="${Math.round(h / 4)}" fill="#5a4f3e">${i + 1}</text>
  <text x="50%" y="62%" text-anchor="middle" font-family="Georgia, serif" font-size="${Math.round(h / 18)}" fill="#5a4f3e">${esc(title)}</text>
  <text x="50%" y="72%" text-anchor="middle" font-family="Helvetica, sans-serif" font-size="${Math.round(h / 32)}" fill="#7a6e5b">PLACEHOLDER IMAGE</text>
</svg>
`
  const out = obj.display === 'plinth' ? vesselSvg(i + 1) : svg
  for (const rel of [obj.image, obj.imageFull]) {
    if (!rel) continue
    const file = join(root, 'public', rel)
    if (existsSync(file)) continue
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, out)
    console.log('wrote', rel)
  }
})
