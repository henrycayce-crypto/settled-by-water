import { useEffect, useMemo, useRef, useState } from 'react'
import { useThree } from '@react-three/fiber'
import { CanvasTexture, SRGBColorSpace } from 'three'
import { LABEL } from '../lib/layout'
import { shown, identLines } from '../lib/labelText'
import { softShadowTexture } from './textures'

// The label is drawn as text onto an off-screen 2D <canvas>, which becomes a
// texture (an image wrapped onto a 3D surface) on the card. The canvas is as
// tall as the text needs; the card shows a card-sized window of it, and
// scrolling moves that window.
const PX = 2400 // canvas pixels per metre of card
const W = Math.round(LABEL.w * PX)
const H = Math.round(LABEL.h * PX)
const PAD = 84
const MAX_H = 4096 // tallest texture most phones support
const INK = '#2a2622'
const MUTED = '#5d564c'
const ACCENT = '#8a6a2f'
const CARD = '#f7f2e8'

const FONTS = {
  kicker: '600 26px Inter, system-ui, sans-serif',
  title: '400 68px "Libre Caslon Display", Georgia, serif',
  ident: '400 31px "Libre Caslon Text", Georgia, serif',
  body: '400 35px "Libre Caslon Text", Georgia, serif',
  pending: 'italic 400 33px "Libre Caslon Text", Georgia, serif',
  credit: '400 24px Inter, system-ui, sans-serif',
  hint: '500 24px Inter, system-ui, sans-serif',
}

/** Resolves once the label fonts have loaded, so the canvas uses them. */
let fontsReady
function loadFonts() {
  fontsReady ??= Promise.all(Object.values(FONTS).map((f) => document.fonts?.load(f).catch(() => null)))
  return fontsReady
}

/** Break text into lines that fit `maxW` in the current canvas font. */
function wrap(ctx, text, maxW) {
  const lines = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word
      if (ctx.measureText(test).width > maxW && line) {
        lines.push(line)
        line = word
      } else line = test
    }
    lines.push(line)
  }
  return lines
}

/**
 * Lay out and draw the label. Returns the canvas and the height of its
 * content in pixels (at least the card's height).
 */
function drawLabel(object, number) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const maxW = W - PAD * 2
  const ops = [] // [font, colour, text, y]
  let y = PAD

  const block = (font, colour, text, lineH, after) => {
    ctx.font = font
    for (const line of wrap(ctx, text, maxW)) {
      y += lineH
      ops.push([font, colour, line, y])
    }
    y += after
  }

  if (number != null) block(FONTS.kicker, ACCENT, `DISPLAY ${number}`, 30, 22)
  block(FONTS.title, INK, shown(object.title) || 'Untitled', 74, 22)
  for (const line of identLines(object)) block(FONTS.ident, MUTED, line, 44, 0)
  y += 30
  const rule = y
  y += 34
  const body = shown(object.label)
  if (body) {
    for (const para of body.split('\n\n')) block(FONTS.body, INK, para, 56, 26)
  } else {
    block(FONTS.pending, MUTED, 'Interpretive label in progress.', 50, 26)
  }
  const credit = shown(object.credit)
  if (credit) block(FONTS.credit, MUTED, credit, 36, 0)
  y += PAD

  const contentH = Math.min(MAX_H, Math.max(H, Math.ceil(y)))
  canvas.width = W
  canvas.height = contentH
  ctx.fillStyle = CARD
  ctx.fillRect(0, 0, W, contentH)
  ctx.fillStyle = '#d8cdb8'
  ctx.fillRect(PAD, rule, 120, 3)
  ctx.textBaseline = 'alphabetic'
  for (const [font, colour, text, ly] of ops) {
    ctx.font = font
    ctx.fillStyle = colour
    ctx.fillText(text, PAD, ly)
  }
  return { canvas, contentH }
}

/** Dark iron post and base for a label standing on the floor. */
function Stand({ cardBottom }) {
  // Dark forged iron, matching the bands on the rope posts.
  const iron = { color: '#2b2723', metalness: 0.6, roughness: 0.7 }
  return (
    <group position-y={-cardBottom - LABEL.h / 2}>
      <mesh position-y={0.01}>
        <cylinderGeometry args={[0.16, 0.18, 0.02, 32]} />
        <meshStandardMaterial {...iron} />
      </mesh>
      <mesh position={[0, cardBottom / 2, -0.02]}>
        <cylinderGeometry args={[0.018, 0.018, cardBottom, 12]} />
        <meshStandardMaterial {...iron} />
      </mesh>
      {/* backing plate the card is mounted on */}
      <mesh position={[0, cardBottom + LABEL.h / 2, -0.012]}>
        <boxGeometry args={[LABEL.w + 0.03, LABEL.h + 0.03, 0.012]} />
        <meshStandardMaterial {...iron} />
      </mesh>
    </group>
  )
}

/**
 * A museum label card: on the wall beside a picture, or on a stand. Click
 * it to step up and read it (`onRead`); while `reading`, the mouse wheel,
 * a finger drag or the ↑ / ↓ keys scroll it.
 */
export default function WallLabel({ object, number, position, rotationY, stand = false, reading = false, onRead }) {
  const [drawn, setDrawn] = useState(null)
  const scroll = useRef(0) // canvas pixels scrolled from the top
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)

  // Draw once the fonts are ready (and again if the text changes).
  useEffect(() => {
    let live = true
    loadFonts().then(() => live && setDrawn(drawLabel(object, number)))
    return () => { live = false }
  }, [object, number])

  const texture = useMemo(() => {
    if (!drawn) return null
    const t = new CanvasTexture(drawn.canvas)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    t.repeat.set(1, H / drawn.contentH) // show a card-sized window...
    t.offset.set(0, 1 - H / drawn.contentH) // ...starting at the top
    return t
  }, [drawn])
  useEffect(() => () => texture?.dispose(), [texture])

  const maxScroll = drawn ? drawn.contentH - H : 0
  const thumb = useRef()

  const setScroll = (px) => {
    if (!texture) return
    scroll.current = Math.min(maxScroll, Math.max(0, px))
    texture.offset.y = 1 - (H + scroll.current) / drawn.contentH
    if (thumb.current && maxScroll > 0) {
      const travel = LABEL.h * (1 - H / drawn.contentH)
      thumb.current.position.y = LABEL.h / 2 - (LABEL.h * H / drawn.contentH) / 2 - travel * (scroll.current / maxScroll)
    }
    invalidate()
  }

  // Back to the top whenever the visitor steps away.
  useEffect(() => { if (!reading) setScroll(0) }, [reading]) // eslint-disable-line react-hooks/exhaustive-deps

  // While reading: wheel, drag and arrow keys scroll the card.
  useEffect(() => {
    if (!reading || maxScroll <= 0) return
    const el = gl.domElement
    const perScreenPx = () => H / (el.clientHeight * 0.85) // card fills ~85% of the screen height
    const onWheel = (e) => {
      e.preventDefault()
      setScroll(scroll.current + e.deltaY * perScreenPx())
    }
    let lastY = null
    const onDown = (e) => { lastY = e.clientY }
    const onMove = (e) => {
      if (lastY == null) return
      setScroll(scroll.current - (e.clientY - lastY) * perScreenPx())
      lastY = e.clientY
    }
    const onUp = () => { lastY = null }
    const onKey = (e) => {
      const step = { ArrowDown: 120, ArrowUp: -120, PageDown: H * 0.8, PageUp: -H * 0.8, ' ': H * 0.8 }[e.key]
      if (step == null) return
      e.preventDefault()
      setScroll(scroll.current + step)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', onKey)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKey)
    }
  }, [reading, maxScroll, gl]) // eslint-disable-line react-hooks/exhaustive-deps

  const handlers = {
    onClick: (e) => {
      if (e.delta > 6) return // a drag, not a click
      e.stopPropagation()
      onRead?.(reading ? null : object.id)
    },
    onPointerOver: (e) => { e.stopPropagation(); document.body.style.cursor = 'pointer' },
    onPointerOut: () => { document.body.style.cursor = '' },
  }

  const depth = 0.008
  const showThumb = reading && maxScroll > 0
  return (
    <group position={position} rotation-y={rotationY}>
      {stand && <Stand cardBottom={position[1] - LABEL.h / 2} />}
      {!stand && (
        <mesh position-z={0.001}>
          <planeGeometry args={[LABEL.w + 0.08, LABEL.h + 0.08]} />
          <meshBasicMaterial color="#000" alphaMap={softShadowTexture()} transparent opacity={0.22}
            depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-2} />
        </mesh>
      )}
      <mesh position-z={depth / 2} {...handlers}>
        <boxGeometry args={[LABEL.w, LABEL.h, depth]} />
        <meshStandardMaterial color={CARD} roughness={0.9} />
      </mesh>
      {texture && (
        <mesh position-z={depth + 0.0005} {...handlers}>
          <planeGeometry args={[LABEL.w, LABEL.h]} />
          {/* a little self-glow keeps the text readable beside the picture light */}
          <meshStandardMaterial map={texture} roughness={0.9}
            emissiveMap={texture} emissive="#ffffff" emissiveIntensity={0.35} />
        </mesh>
      )}
      {showThumb && (
        <mesh ref={thumb} position={[LABEL.w / 2 - 0.012, LABEL.h / 2 - (LABEL.h * H / drawn.contentH) / 2, depth + 0.001]}>
          <planeGeometry args={[0.006, LABEL.h * H / drawn.contentH]} />
          <meshBasicMaterial color={ACCENT} transparent opacity={0.7} toneMapped={false} />
        </mesh>
      )}
    </group>
  )
}
