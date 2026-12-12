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

// Width and height default to a square SIZE; pass both for a non-square canvas.
function makeCanvas(size = SIZE, height = size) {
  const c = document.createElement('canvas')
  c.width = size
  c.height = height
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

// ---------------------------------------------------------------------------
// Shore materials: split-cedar wall planks and a weathered dock floor.

/** Split a strip of `total` px into boards of random width (min..max px) that sum exactly to total. */
function boardWidths(rand, total, min, max) {
  const w = []
  let sum = 0
  while (sum < total) {
    const next = min + rand() * (max - min)
    w.push(next)
    sum += next
  }
  const k = total / sum // stretch/shrink every board a little so they fill the tile exactly
  return w.map((x) => x * k)
}

/** A long grain line running down the tile that wraps seamlessly top-to-bottom. */
function grainLine(ctx, x, amp, waves, phase, step = 16) {
  ctx.beginPath()
  for (let y = 0; y <= SIZE; y += step) {
    // `waves` is a whole number, so the line ends exactly where it started (seamless).
    const xx = x + Math.sin((y / SIZE) * Math.PI * 2 * waves + phase) * amp
    y === 0 ? ctx.moveTo(xx, y) : ctx.lineTo(xx, y)
  }
  ctx.stroke()
}

export const CEDAR_TILE_METERS = 2.4

/**
 * Dark split-cedar wall planks, standing vertically (one tile = 2.4 m square,
 * boards 0.12–0.32 m wide). Returns { map, bumpMap }. Hand-split boards are
 * ridged along the grain, so the bump map is strongest there, and the seams
 * between boards are deep and dark.
 */
export const cedarTextures = () => cached('cedar', () => {
  const [c, g] = makeCanvas()
  const [bc, bg] = makeCanvas()
  const rand = rng(1717)
  const px = SIZE / CEDAR_TILE_METERS // pixels per metre
  const widths = boardWidths(rand, SIZE, 0.12 * px, 0.32 * px)
  const seam = 5

  let x = 0
  for (const w of widths) {
    const r = rng(Math.floor(rand() * 1e9))
    // Weathered red cedar gone dark: deep brown with a hint of red, each board its own shade.
    const h = 18 + (r() - 0.5) * 8
    const s = 18 + (r() - 0.5) * 10
    const l = 16 + (r() - 0.5) * 6
    g.fillStyle = `hsl(${h},${s}%,${l}%)`
    g.fillRect(x, 0, w, SIZE)
    const base = 150 + Math.round((r() - 0.5) * 40) // boards sit at slightly different depths
    bg.fillStyle = `rgb(${base},${base},${base})`
    bg.fillRect(x, 0, w, SIZE)

    g.save(); g.beginPath(); g.rect(x, 0, w, SIZE); g.clip()
    bg.save(); bg.beginPath(); bg.rect(x, 0, w, SIZE); bg.clip()

    // Soft vertical streaks of lighter and darker wood across the board.
    for (let i = 0; i < 6; i++) {
      const sx = x + r() * w
      const sw = w * (0.1 + r() * 0.35)
      const lighter = r() < 0.5
      g.fillStyle = lighter ? `hsla(${h + 4},${s}%,${l + 8}%,${0.12 + r() * 0.12})` : `hsla(${h - 4},${s}%,${l - 6}%,0.18)`
      g.fillRect(sx - sw / 2, 0, sw, SIZE)
    }
    // Grain: many fine, slightly wavy lines; ridges and grooves in the relief.
    const lines = Math.round(w / 4)
    for (let i = 0; i < lines; i++) {
      const gx = x + r() * w
      const amp = 0.5 + r() * 3
      const waves = 1 + Math.floor(r() * 4)
      const phase = r() * 10
      const dark = r() < 0.65
      g.strokeStyle = dark ? `hsla(${h - 5},${s + 5}%,${l - 8}%,${0.2 + r() * 0.35})` : `hsla(${h + 6},${s - 4}%,${l + 12}%,${0.08 + r() * 0.15})`
      g.lineWidth = 0.6 + r() * 1.8
      grainLine(g, gx, amp, waves, phase)
      const v = dark ? 90 + Math.round(r() * 40) : 190 + Math.round(r() * 40)
      bg.strokeStyle = `rgba(${v},${v},${v},${0.35 + r() * 0.4})`
      bg.lineWidth = 1 + r() * 3
      grainLine(bg, gx, amp, waves, phase)
    }
    // An occasional long split or check in the board.
    if (r() < 0.35) {
      const cx = x + w * (0.2 + r() * 0.6)
      const y0 = r() * SIZE
      const len = SIZE * (0.1 + r() * 0.3)
      for (const off of [0, -SIZE, SIZE]) {
        g.fillStyle = 'rgba(8,4,2,0.7)'
        g.fillRect(cx, y0 + off, 2, len)
        bg.fillStyle = 'rgba(0,0,0,0.9)'
        bg.fillRect(cx, y0 + off, 2, len)
      }
    }
    // Edges of each board darken and dip toward the seam (split boards are rounded off).
    for (const [ex, dir] of [[x, 1], [x + w, -1]]) {
      const grd = g.createLinearGradient(ex, 0, ex + dir * 14, 0)
      grd.addColorStop(0, 'rgba(0,0,0,0.45)')
      grd.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = grd
      g.fillRect(Math.min(ex, ex + dir * 14), 0, 14, SIZE)
      const bgrd = bg.createLinearGradient(ex, 0, ex + dir * 14, 0)
      bgrd.addColorStop(0, 'rgba(0,0,0,0.6)')
      bgrd.addColorStop(1, 'rgba(0,0,0,0)')
      bg.fillStyle = bgrd
      bg.fillRect(Math.min(ex, ex + dir * 14), 0, 14, SIZE)
    }
    g.restore(); bg.restore()

    // The seam: a near-black gap between boards.
    g.fillStyle = '#080504'
    g.fillRect(x - seam / 2, 0, seam, SIZE)
    bg.fillStyle = '#000'
    bg.fillRect(x - seam / 2, 0, seam, SIZE)
    x += w
  }
  // The seam at x = 0 also has to show at the right edge so the tile wraps.
  g.fillStyle = '#080504'
  g.fillRect(SIZE - seam / 2, 0, seam, SIZE)
  bg.fillStyle = '#000'
  bg.fillRect(SIZE - seam / 2, 0, seam, SIZE)

  // Soften the relief slightly so ridges look rounded, not pixel-sharp.
  const [bc2, bg2] = makeCanvas()
  bg2.filter = 'blur(1px)'
  bg2.drawImage(bc, 0, 0)
  return { map: toTexture(c), bumpMap: toTexture(bc2, { color: false }) }
})

export const DOCK_TILE_METERS = 4

/**
 * Weathered brown dock planks, like an old pier deck: 0.18–0.28 m boards with
 * open gaps, deep furrowed grain that bends round knots, the odd split, and
 * rows of silver nail heads where the boards cross the joists underneath.
 * One tile = 4 m square. Returns { map, roughnessMap, bumpMap }. The bump map
 * is what makes the grain read as furrows: light = raised, dark = sunk.
 */
export const dockTextures = () => cached('dock2', () => {
  const [c, g] = makeCanvas()
  const [rc, rg] = makeCanvas()
  const [bc, bg] = makeCanvas()
  const rand = rng(2025)
  const px = SIZE / DOCK_TILE_METERS
  const widths = boardWidths(rand, SIZE, 0.18 * px, 0.28 * px)
  const gap = 7
  const JOISTS = 7 // nail rows per tile (about every 0.57 m); a whole number keeps the tile seamless

  rg.fillStyle = '#e4e4e4'
  rg.fillRect(0, 0, SIZE, SIZE)
  bg.fillStyle = '#000'
  bg.fillRect(0, 0, SIZE, SIZE)
  g.fillStyle = '#0d0907'
  g.fillRect(0, 0, SIZE, SIZE) // the dark showing through the gaps

  function drawBoard(x, y, w, len, seed) {
    const r = rng(seed)
    const h = 24 + r() * 8 // warm brown, each board a little different
    const s = 28 + r() * 14
    const l = 30 + r() * 10
    g.fillStyle = `hsl(${h},${s}%,${l}%)`
    g.fillRect(x, y, w, len)
    const rough = 215 + Math.round(r() * 35)
    rg.fillStyle = `rgb(${rough},${rough},${rough})`
    rg.fillRect(x, y, w, len)
    bg.fillStyle = '#9a9a9a'
    bg.fillRect(x, y, w, len)

    // Knots: grain lines are pushed sideways around them.
    const knots = []
    const nk = r() < 0.35 ? 0 : 1 + Math.floor(r() * 2.4)
    for (let i = 0; i < nk; i++) {
      knots.push({ x: x + w * (0.2 + r() * 0.6), y: y + len * (0.1 + r() * 0.8), rx: 6 + r() * 10, ry: 9 + r() * 14 })
    }
    const deflect = (gx, yy) => {
      let d = 0
      for (const k of knots) {
        const dy = (yy - k.y) / (k.ry * 3.2)
        const side = gx < k.x ? -1 : 1
        const near = Math.max(0, 1 - Math.abs(gx - k.x) / (k.rx * 5))
        d += side * near * k.rx * 2.2 * Math.exp(-dy * dy)
      }
      return d
    }

    // Furrowed grain: many long lines, dark grooves with lighter ridges beside them.
    const lines = 45 + Math.floor(r() * 30)
    for (let i = 0; i < lines; i++) {
      const gx = x + 2 + r() * (w - 4)
      const amp = 0.6 + r() * 3
      const freq = 0.003 + r() * 0.008
      const phase = r() * 10
      const dark = r() < 0.62
      const a = dark ? 0.18 + r() * 0.35 : 0.08 + r() * 0.16
      g.strokeStyle = dark ? `hsla(${h},${s}%,${l - 20}%,${a})` : `hsla(${h + 4},${s - 6}%,${l + 18}%,${a})`
      g.lineWidth = dark ? 0.8 + r() * 2.2 : 0.6 + r() * 1.4
      bg.strokeStyle = dark ? `rgba(20,20,20,${Math.min(1, a * 2.2)})` : `rgba(220,220,220,${a * 1.5})`
      bg.lineWidth = g.lineWidth + 0.6
      // Some grooves stop part-way, as weathered grain does.
      const y1 = r() < 0.3 ? y + r() * len * 0.5 : y
      const y2 = r() < 0.3 ? y + len * (0.5 + r() * 0.5) : y + len
      for (const ctx of [g, bg]) {
        ctx.beginPath()
        for (let yy = y1; yy <= y2; yy += 8) {
          const xx = gx + Math.sin(yy * freq + phase) * amp + deflect(gx, yy)
          yy === y1 ? ctx.moveTo(xx, yy) : ctx.lineTo(xx, yy)
        }
        ctx.stroke()
      }
    }
    // The knots themselves: a dark core with rings, sunk in the bump map.
    for (const k of knots) {
      for (let ring = 4; ring >= 0; ring--) {
        const f = 1 + ring * 0.45
        g.strokeStyle = `hsla(${h - 4},${s}%,${l - 14 - ring}%,${0.35 - ring * 0.04})`
        g.lineWidth = 1.5
        g.beginPath(); g.ellipse(k.x, k.y, k.rx * f, k.ry * f, 0, 0, Math.PI * 2); g.stroke()
      }
      g.fillStyle = `hsla(${h - 6},${s}%,${l - 20}%,0.85)`
      g.beginPath(); g.ellipse(k.x, k.y, k.rx * 0.8, k.ry * 0.8, 0, 0, Math.PI * 2); g.fill()
      bg.fillStyle = 'rgba(10,10,10,0.9)'
      bg.beginPath(); bg.ellipse(k.x, k.y, k.rx * 0.6, k.ry * 0.6, 0, 0, Math.PI * 2); bg.fill()
    }
    // An occasional split running along the grain.
    if (r() < 0.4) {
      const sx = x + w * (0.15 + r() * 0.7)
      const sy = y + r() * len * 0.8
      const sl = 40 + r() * 160
      for (const [ctx, col] of [[g, 'rgba(15,10,8,0.9)'], [bg, '#000']]) {
        ctx.strokeStyle = col
        ctx.lineWidth = 2 + r() * 2
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (r() - 0.5) * 8, sy + sl); ctx.stroke()
      }
    }
    // Sun-bleached and darker patches.
    for (let i = 0; i < 4; i++) {
      const py = y + r() * len
      const pl = len * (0.08 + r() * 0.25)
      g.fillStyle = r() < 0.5 ? `rgba(225,190,150,${0.04 + r() * 0.06})` : `rgba(20,12,8,${0.06 + r() * 0.1})`
      g.fillRect(x, py, w, pl)
    }
    // Board ends: a dark butt joint.
    g.fillStyle = '#0d0907'
    g.fillRect(x, y, w, 4)
    bg.fillStyle = '#000'
    bg.fillRect(x, y, w, 4)
    rg.fillStyle = '#ffffff'
    rg.fillRect(x, y, w, 4)
  }

  /** A round galvanised nail head: dark rim, silver dome, bright highlight; raised in the bump map. */
  function nail(nx, ny) {
    for (const oy of [0, SIZE]) {
      const yy = ny + oy
      g.fillStyle = 'rgba(30,22,18,0.8)'
      g.beginPath(); g.arc(nx, yy, 6.5, 0, Math.PI * 2); g.fill()
      const grd = g.createRadialGradient(nx - 1.5, yy - 1.5, 0.5, nx, yy, 5)
      grd.addColorStop(0, '#e8ecef')
      grd.addColorStop(0.5, '#8d949a')
      grd.addColorStop(1, '#3b3f43')
      g.fillStyle = grd
      g.beginPath(); g.arc(nx, yy, 5, 0, Math.PI * 2); g.fill()
      bg.fillStyle = '#fff'
      bg.beginPath(); bg.arc(nx, yy, 5, 0, Math.PI * 2); bg.fill()
      rg.fillStyle = '#707070' // smoother metal catches a little more light
      rg.beginPath(); rg.arc(nx, yy, 5, 0, Math.PI * 2); rg.fill()
    }
  }

  let x = 0
  for (const w of widths) {
    // Boards for this column cover exactly [y0, y0 + SIZE); drawing each at
    // y and y + SIZE makes the column wrap seamlessly.
    const y0 = -rand() * SIZE * 0.6
    let y = y0
    for (const ctx of [g, rg, bg]) { ctx.save(); ctx.beginPath(); ctx.rect(x + gap / 2, 0, w - gap, SIZE); ctx.clip() }
    while (y < y0 + SIZE) {
      const len = Math.min(SIZE * (0.4 + rand() * 0.45), y0 + SIZE - y)
      const seed = Math.floor(rand() * 1e9)
      drawBoard(x + gap / 2, y, w - gap, len, seed)
      drawBoard(x + gap / 2, y + SIZE, w - gap, len, seed)
      y += len
    }
    // Nails where the board crosses each joist, slightly irregular.
    for (let j = 0; j < JOISTS; j++) {
      const jy = (j + 0.5) * (SIZE / JOISTS)
      for (const f of [0.28, 0.72]) {
        if (rand() < 0.15) continue // the odd nail is missing
        nail(x + w * f + (rand() - 0.5) * 6, jy + (rand() - 0.5) * 14)
      }
    }
    for (const ctx of [g, rg, bg]) ctx.restore()
    x += w
  }

  const [bc2, bg2] = makeCanvas()
  bg2.filter = 'blur(1px)'
  bg2.drawImage(bc, 0, 0)
  return {
    map: toTexture(c),
    roughnessMap: toTexture(rc, { color: false }),
    bumpMap: toTexture(bc2, { color: false }),
  }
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

// ---------------------------------------------------------------------------
// Rope-barrier textures (used by Furniture.jsx), shared by every post and rope.

/**
 * Weathered timber: silver-grey wood with long vertical grain lines, darker
 * checks (drying cracks) and a little warm brown left in the grain — the look
 * of a dock post that has stood in salt air for years.
 */
export const weatheredWoodTexture = () => cached('weatheredWood', () => {
  const w = 256
  const h = 1024
  const [c, g] = makeCanvas(w, h)
  const rand = rng(11)
  g.fillStyle = '#8b8780'
  g.fillRect(0, 0, w, h)
  // broad tonal streaks
  for (let i = 0; i < 40; i++) {
    const x = rand() * w
    const l = 40 + rand() * 25
    g.fillStyle = `hsla(${30 + rand() * 10}, ${4 + rand() * 8}%, ${l}%, 0.25)`
    g.fillRect(x, 0, 4 + rand() * 18, h)
  }
  // fine grain lines that wander slightly
  for (let i = 0; i < 140; i++) {
    let x = rand() * w
    g.strokeStyle = rand() < 0.5 ? 'rgba(50,40,32,0.28)' : 'rgba(210,200,185,0.18)'
    g.lineWidth = 0.6 + rand() * 1.2
    g.beginPath()
    g.moveTo(x, 0)
    for (let y = 0; y <= h; y += 32) {
      x += (rand() - 0.5) * 1.6
      g.lineTo(x, y)
    }
    g.stroke()
  }
  // checks: short dark cracks along the grain
  for (let i = 0; i < 18; i++) {
    const x = rand() * w
    const y = rand() * h
    g.strokeStyle = 'rgba(25,20,16,0.6)'
    g.lineWidth = 1 + rand() * 1.5
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + (rand() - 0.5) * 3, y + 40 + rand() * 140)
    g.stroke()
  }
  return toTexture(c)
})

/**
 * Hemp fibre: fine strands laid diagonally, so the twisted rope looks hairy
 * and matte rather than smooth plastic. U runs along the rope, V around it.
 */
export const hempFibreTexture = () => cached('hemp', () => {
  const w = 256
  const h = 256
  const [c, g] = makeCanvas(w, h)
  const rand = rng(23)
  g.fillStyle = '#b5a888' // grey, sun-bleached straw rather than golden tan
  g.fillRect(0, 0, w, h)
  for (let i = 0; i < 900; i++) {
    const x = rand() * w
    const y = rand() * h
    const len = 10 + rand() * 30
    const l = rand()
    g.strokeStyle = l < 0.5 ? `rgba(110,85,50,${0.15 + rand() * 0.25})` : `rgba(240,225,190,${0.1 + rand() * 0.15})`
    g.lineWidth = 0.6 + rand() * 0.9
    // drawn twice, offset by the tile size, so strands wrap seamlessly
    for (const [ox, oy] of [[0, 0], [-w, 0], [0, -h], [-w, -h]]) {
      g.beginPath()
      g.moveTo(x + ox, y + oy)
      g.lineTo(x + ox + len, y + oy + len * 0.55)
      g.stroke()
    }
  }
  return toTexture(c)
})

/**
 * The weathered-wood texture turned 90° (used by Bench.jsx), so its grain
 * runs along a horizontal board instead of up a post. A cloned texture shares
 * the same image; only how it's laid on the surface (rotation) differs.
 */
export const weatheredBoardTexture = () => cached('weatheredBoard', () => {
  const t = weatheredWoodTexture().clone()
  t.center.set(0.5, 0.5)
  t.rotation = Math.PI / 2
  t.needsUpdate = true
  return t
})

/**
 * Weathered boulder stone, one tile = about 0.5 m, wrapping seamlessly.
 * Returns { map, bumpMap }. The colour map is a dark grey-brown with fine
 * mineral grains and faint pale/dark weathering blotches; the bump map adds
 * a granular, slightly pitted surface so the rock doesn't look polished.
 * (Large-scale mottling is done per vertex in Pedestal.jsx instead.)
 */
export const boulderStoneTextures = () => cached('boulderStone', () => {
  const s = 1024
  const rand = rng(53)
  const [c, g] = makeCanvas(s, s)
  const [bc, b] = makeCanvas(s, s)
  // Draw a shape 4 times, offset by the tile size, so it wraps seamlessly.
  const wrapped = (ctx, x, y, r, style) => {
    ctx.fillStyle = style
    for (const ox of [0, -s, s]) {
      for (const oy of [0, -s, s]) {
        if (x + ox + r < 0 || x + ox - r > s || y + oy + r < 0 || y + oy - r > s) continue
        ctx.beginPath()
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  g.fillStyle = '#58524c'
  g.fillRect(0, 0, s, s)
  b.fillStyle = '#808080'
  b.fillRect(0, 0, s, s)
  // soft weathering blotches
  for (let i = 0; i < 160; i++) {
    const x = rand() * s
    const y = rand() * s
    const r = 20 + rand() * 90
    const pale = rand() < 0.45
    wrapped(g, x, y, r, pale ? `rgba(150,142,130,${0.04 + rand() * 0.06})` : `rgba(40,34,30,${0.05 + rand() * 0.08})`)
    wrapped(b, x, y, r, pale ? 'rgba(160,160,160,0.05)' : 'rgba(90,90,90,0.06)')
  }
  // mineral grains: dark specks, pale feldspar flecks, a few warm iron-stained ones
  for (let i = 0; i < 22000; i++) {
    const x = rand() * s
    const y = rand() * s
    const r = 0.6 + rand() * rand() * 3.2
    const k = rand()
    const col = k < 0.7 ? `rgba(28,25,23,${0.25 + rand() * 0.35})`
      : k < 0.93 ? `rgba(160,152,140,${0.12 + rand() * 0.2})`
        : `rgba(120,86,58,${0.25 + rand() * 0.3})`
    wrapped(g, x, y, r, col)
    const v = 90 + Math.floor(rand() * 90)
    wrapped(b, x, y, r * 1.2, `rgba(${v},${v},${v},0.55)`)
  }
  // small weathering pits: dark in both maps
  for (let i = 0; i < 900; i++) {
    const x = rand() * s
    const y = rand() * s
    const r = 1.5 + rand() * 4
    wrapped(g, x, y, r, 'rgba(30,27,25,0.35)')
    wrapped(b, x, y, r, 'rgba(20,20,20,0.6)')
  }
  return { map: toTexture(c), bumpMap: toTexture(bc, { color: false }) }
})
