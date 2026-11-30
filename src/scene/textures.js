// Procedural textures drawn on a <canvas> at load time — no image files, and
// they stay sharp because they're generated at 2048 px. A CanvasTexture turns
// a canvas into something a material can use. All patterns wrap seamlessly so
// tiles repeat without visible lines.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, NoColorSpace } from 'three'

const SIZE = 2048
const cache = new Map()

// Small deterministic random so the textures look the same on every load.
function rng(seed) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}

function makeCanvas(size = SIZE) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  return [c, c.getContext('2d')]
}

function toTexture(canvas, { color = true, wrap = true } = {}) {
  const t = new CanvasTexture(canvas)
  if (wrap) t.wrapS = t.wrapT = RepeatWrapping
  t.anisotropy = 8 // keeps surfaces sharp at grazing angles
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace
  return t
}

function cached(key, make) {
  if (!cache.has(key)) cache.set(key, make())
  return cache.get(key)
}

/**
 * Painted brick, one tile = 2 m × 2 m (222 × 67 mm bricks). Returns
 * { map, bumpMap }. A bump map is a greyscale image that fakes small surface
 * relief: dark = recessed, so the mortar joints catch light like real ones.
 */
export const brickTextures = () => cached('brick', () => {
  const [c, g] = makeCanvas()
  const [bc, bg] = makeCanvas()
  const rand = rng(7)

  const cols = 9
  const rows = 30
  const bw = SIZE / cols
  const bh = SIZE / rows
  const mortar = 7

  // Per-brick values keyed by (row, column mod cols) so a brick crossing the
  // tile edge gets the same tone on both sides of the wrap.
  const props = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({
      tone: Math.round((rand() - 0.5) * 8),
      bump: 205 + Math.round(rand() * 25),
      jl: Math.round(rand() * 3),
      jr: Math.round(rand() * 3),
    })),
  )

  g.fillStyle = '#e3dfd8'
  g.fillRect(0, 0, SIZE, SIZE)
  bg.fillStyle = '#5a5a5a'
  bg.fillRect(0, 0, SIZE, SIZE)

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 ? bw / 2 : 0
    for (let k = -1; k <= cols; k++) {
      const p = props[r][((k % cols) + cols) % cols]
      const x = k * bw + offset + mortar / 2 + p.jl
      const y = r * bh + mortar / 2
      const w = bw - mortar - p.jl - p.jr
      const h = bh - mortar
      const t = p.tone
      g.fillStyle = `rgb(${243 + t},${241 + t},${236 + t})`
      g.fillRect(x, y, w, h)
      bg.fillStyle = `rgb(${p.bump},${p.bump},${p.bump})`
      bg.fillRect(x, y, w, h)
    }
  }

  // Large, soft unevenness in the paint (wrapped on all sides).
  for (let i = 0; i < 40; i++) {
    const cx = rand() * SIZE
    const cy = rand() * SIZE
    const rad = 150 + rand() * 350
    const dark = rand() < 0.5
    const a = 0.02 + rand() * 0.01
    for (const dx of [-SIZE, 0, SIZE]) {
      for (const dy of [-SIZE, 0, SIZE]) {
        const grd = g.createRadialGradient(cx + dx, cy + dy, 0, cx + dx, cy + dy, rad)
        grd.addColorStop(0, dark ? `rgba(90,80,65,${a})` : `rgba(255,255,255,${a})`)
        grd.addColorStop(1, 'rgba(0,0,0,0)')
        g.fillStyle = grd
        g.fillRect(cx + dx - rad, cy + dy - rad, rad * 2, rad * 2)
      }
    }
  }
  // Fine speckle so the paint doesn't look like flat plastic.
  for (let i = 0; i < 50000; i++) {
    const x = rand() * SIZE
    const y = rand() * SIZE
    const a = rand() * 0.04
    g.fillStyle = `rgba(0,0,0,${a})`
    g.fillRect(x, y, 2, 2)
    bg.fillStyle = `rgba(0,0,0,${a * 2.5})`
    bg.fillRect(x, y, 2, 2)
  }

  // One blur pass over the relief rounds the brick edges (filtering every
  // individual draw instead is very slow).
  const [bc2, bg2] = makeCanvas()
  bg2.filter = 'blur(1.5px)'
  bg2.drawImage(bc, 0, 0)

  return { map: toTexture(c), bumpMap: toTexture(bc2, { color: false }) }
})

export const WOOD_TILE_METERS = 4

/** Oiled oak planks (0.18 m boards), one tile = 4 m × 4 m. Returns { map, roughnessMap }. */
export const woodTextures = () => cached('wood', () => {
  const [c, g] = makeCanvas()
  const [rc, rg] = makeCanvas()
  const rand = rng(42)

  const planks = 22
  const pw = SIZE / planks
  rg.fillStyle = '#a0a0a0'
  rg.fillRect(0, 0, SIZE, SIZE)

  function drawBoard(x, y, len, seed) {
    const r = rng(seed)
    const h = 34 + (r() - 0.5) * 4
    const s = 36 + (r() - 0.5) * 10
    const l = 66 + (r() - 0.5) * 5
    g.fillStyle = `hsl(${h},${s}%,${l}%)`
    g.fillRect(x, y, pw, len)

    // Grain: long, slightly wavy lines along the board.
    const lines = 14 + Math.floor(r() * 8)
    for (let i = 0; i < lines; i++) {
      const gx = x + r() * pw
      const amp = 1 + r() * 3
      const freq = 0.003 + r() * 0.008
      const phase = r() * 10
      g.strokeStyle = `hsla(${h - 4},${s + 8}%,${l - 16 - r() * 10}%,${0.06 + r() * 0.14})`
      g.lineWidth = 0.6 + r() * 1.4
      g.beginPath()
      for (let yy = y; yy <= y + len; yy += 12) {
        const xx = gx + Math.sin(yy * freq + phase) * amp
        yy === y ? g.moveTo(xx, yy) : g.lineTo(xx, yy)
      }
      g.stroke()
    }
    if (r() < 0.18) {
      const kx = x + pw * (0.3 + r() * 0.4)
      const ky = y + len * r()
      for (let k = 4; k > 0; k--) {
        g.strokeStyle = `hsla(${h - 6},${s + 10}%,${l - 22}%,0.12)`
        g.lineWidth = 1.5
        g.beginPath()
        g.ellipse(kx, ky, k * 2, k * 5, 0, 0, Math.PI * 2)
        g.stroke()
      }
    }
    // Board end joint.
    g.fillStyle = 'rgba(70,45,20,0.35)'
    g.fillRect(x, y, pw, 2)
    // Slight per-board roughness difference so reflections break up.
    const rv = 150 + Math.round(r() * 40)
    rg.fillStyle = `rgb(${rv},${rv},${rv})`
    rg.fillRect(x, y + 2, pw, len - 2)
    rg.fillStyle = '#e0e0e0'
    rg.fillRect(x, y, pw, 2)
  }

  for (let p = 0; p < planks; p++) {
    const x = p * pw
    // Boards for this column cover exactly [y0, y0 + SIZE); drawing each at
    // y and y + SIZE makes the column wrap seamlessly.
    const y0 = -rand() * SIZE * 0.6
    let y = y0
    g.save()
    g.beginPath()
    g.rect(x, 0, pw, SIZE)
    g.clip()
    rg.save()
    rg.beginPath()
    rg.rect(x, 0, pw, SIZE)
    rg.clip()
    while (y < y0 + SIZE) {
      const len = Math.min(SIZE * (0.3 + rand() * 0.35), y0 + SIZE - y)
      const seed = Math.floor(rand() * 1e9)
      drawBoard(x, y, len, seed)
      drawBoard(x, y + SIZE, len, seed)
      y += len
    }
    g.restore()
    rg.restore()
    // Long seam between columns.
    g.fillStyle = 'rgba(70,45,20,0.35)'
    g.fillRect(x, 0, 2, SIZE)
    rg.fillStyle = '#e0e0e0'
    rg.fillRect(x, 0, 2, SIZE)
  }

  return { map: toTexture(c), roughnessMap: toTexture(rc, { color: false }) }
})

/** Soft blurred rectangle (white on black) — used as an alphaMap for fake drop shadows. */
export const softShadowTexture = () => cached('shadow', () => {
  const [c, g] = makeCanvas(256)
  g.fillStyle = '#000'
  g.fillRect(0, 0, 256, 256)
  g.filter = 'blur(20px)'
  g.fillStyle = '#fff'
  g.fillRect(40, 40, 176, 176)
  return toTexture(c, { color: false, wrap: false })
})

/** Vertical gradient (opaque at the bottom edge → clear at top) for ambient-occlusion strips. */
export const aoGradientTexture = () => cached('ao', () => {
  const [c, g] = makeCanvas(256)
  const grd = g.createLinearGradient(0, 256, 0, 0)
  grd.addColorStop(0, '#fff')
  grd.addColorStop(0.35, '#666')
  grd.addColorStop(1, '#000')
  g.fillStyle = grd
  g.fillRect(0, 0, 256, 256)
  return toTexture(c, { color: false, wrap: false })
})

/** Radial glow (white centre → black) for fake light pools on the wall. */
export const glowTexture = () => cached('glow', () => {
  const [c, g] = makeCanvas(256)
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  grd.addColorStop(0, '#fff')
  grd.addColorStop(0.5, '#777')
  grd.addColorStop(1, '#000')
  g.fillStyle = grd
  g.fillRect(0, 0, 256, 256)
  return toTexture(c, { color: false, wrap: false })
})

/** Clone a cached texture with its own repeat (so each surface tiles correctly). */
export function withRepeat(texture, x, y) {
  const t = texture.clone()
  t.repeat.set(x, y)
  t.needsUpdate = true
  return t
}

// ---------------------------------------------------------------------------
// Sky beyond the doorway: three painted layers (far sky, mid clouds, near
// cloud tops). Placed at different distances they shift against each other
// as the camera moves (parallax), which reads as real depth.

/** One fluffy cumulus: a cluster of soft puffs with a cool shadow underneath and a warm sunlit top. */
function drawCumulus(g, rand, cx, cy, scale) {
  const puffs = []
  const n = 14 + Math.floor(rand() * 10)
  for (let i = 0; i < n; i++) {
    const t = rand()
    const x = cx + (rand() - 0.5) * 2.2 * scale
    // puffs pile up into a dome: higher near the middle
    const dome = 1 - Math.abs(x - cx) / (1.2 * scale)
    const y = cy - rand() * dome * 0.9 * scale
    puffs.push([x, y, scale * (0.28 + t * 0.32) * (0.6 + dome * 0.5)])
  }
  const blob = (x, y, r, inner, outer) => {
    const grd = g.createRadialGradient(x, y, 0, x, y, r)
    grd.addColorStop(0, inner)
    grd.addColorStop(0.55, inner)
    grd.addColorStop(1, outer)
    g.fillStyle = grd
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  for (const [x, y, r] of puffs) blob(x, y + r * 0.3, r * 1.08, 'rgba(172,189,216,0.9)', 'rgba(172,189,216,0)')
  for (const [x, y, r] of puffs) blob(x, y, r, 'rgba(255,255,255,0.95)', 'rgba(255,255,255,0)')
  for (const [x, y, r] of puffs) blob(x - r * 0.2, y - r * 0.25, r * 0.6, 'rgba(255,248,232,0.8)', 'rgba(255,248,232,0)')
}

/** A dense band of puffs — a sea of clouds — between y0 and the bottom. */
function drawCloudSea(g, rand, w, y0, h, scale) {
  for (let y = y0; y < h + scale; y += scale * 0.35) {
    for (let x = -scale; x < w + scale; x += scale * (0.5 + rand() * 0.4)) {
      drawCumulus(g, rand, x, y + rand() * scale * 0.3, scale * (0.6 + rand() * 0.5))
    }
  }
}

// The doorway only shows a narrow slice of each layer (roughly the middle
// fifth horizontally), so the clouds that matter are painted near the centre.
export const skyTextures = () => cached('sky', () => {
  const W = 2048
  const H = 1024
  const rand = rng(99)
  const canvas = () => {
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    return [c, c.getContext('2d')]
  }

  // Far layer: deep blue overhead → pale at the horizon (62% down), a sun
  // high to the right, distant cumulus, and a sea of clouds below.
  const [fc, f] = canvas()
  const sky = f.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#3a86dc')
  sky.addColorStop(0.3, '#64aaee')
  sky.addColorStop(0.5, '#a3cff5')
  sky.addColorStop(0.6, '#e4f1fb')
  sky.addColorStop(0.64, '#fbf1e0')
  sky.addColorStop(0.75, '#e2e9f2')
  sky.addColorStop(1, '#c9d7ea')
  f.fillStyle = sky
  f.fillRect(0, 0, W, H)
  const sx = W * 0.6
  const sy = H * 0.2
  const sun = f.createRadialGradient(sx, sy, 0, sx, sy, H * 0.4)
  sun.addColorStop(0, 'rgba(255,255,248,1)')
  sun.addColorStop(0.06, 'rgba(255,250,228,0.95)')
  sun.addColorStop(0.25, 'rgba(255,238,200,0.3)')
  sun.addColorStop(1, 'rgba(255,238,200,0)')
  f.fillStyle = sun
  f.fillRect(0, 0, W, H)
  for (let i = 0; i < 6; i++) drawCumulus(f, rand, rand() * W, H * (0.4 + rand() * 0.15), 30 + rand() * 40)
  ;[[0.43, 0.5, 45], [0.55, 0.46, 38], [0.5, 0.56, 55]].forEach(([x, y, sc]) => drawCumulus(f, rand, W * x, H * y, sc))
  drawCloudSea(f, rand, W, H * 0.62, H, 55)

  // Mid layer: big cumulus towers either side of centre (transparent background).
  const [mc, m] = canvas()
  ;[[0.41, 0.6, 110], [0.6, 0.57, 130], [0.2, 0.62, 170], [0.8, 0.6, 180]].forEach(([x, y, sc]) =>
    drawCumulus(m, rand, W * x, H * y, sc))
  drawCloudSea(m, rand, W, H * 0.8, H, 90)

  // Near layer: cloud tops right outside the threshold.
  const [nc, n] = canvas()
  drawCloudSea(n, rand, W, H * 0.5, H, 150)

  const tex = (c) => toTexture(c, { wrap: false })
  return { far: tex(fc), mid: tex(mc), near: tex(nc) }
})
