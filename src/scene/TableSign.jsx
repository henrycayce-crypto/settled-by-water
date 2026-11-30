import { useEffect, useMemo } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'

// A small folding brass "tent" sign that stands on a surface: two plates
// leaning against each other, with engraved lettering on the front.
// Local origin: on the surface, under the fold; the lettered face looks +z.
// This is interface text (a prompt), not exhibition content.

const SIGN = { w: 0.13, plate: 0.045, lean: 0.44, thickness: 0.0012 } // lean ≈ 25° from vertical
const TEXT = 'Click Here'
// Bold italic. Libre Caslon Text has no bold-italic cut, so we use its
// italic and thicken the strokes with a same-colour outline (EMBOLDEN, as a
// fraction of the text height) — crisper than the browser's fake bold.
const FONT = '"Libre Caslon Text", Georgia, serif'
const WEIGHT = 'italic'
const EMBOLDEN = 0.045
const brass = { color: '#c9a35a', metalness: 0.85, roughness: 0.32 }

/** Brushed brass with engraved (dark, inset) lettering, drawn on a canvas. */
function drawFace(canvas) {
  const g = canvas.getContext('2d')
  const { width: w, height: h } = canvas
  const base = g.createLinearGradient(0, 0, 0, h)
  base.addColorStop(0, '#e2c27f')
  base.addColorStop(0.5, '#c9a35a')
  base.addColorStop(1, '#a9843f')
  g.fillStyle = base
  g.fillRect(0, 0, w, h)
  // brushed-metal streaks
  for (let i = 0; i < 260; i++) {
    const y = (i * 97.3) % h
    g.strokeStyle = `rgba(${i % 2 ? '255,240,200' : '90,60,20'},${0.04 + ((i * 13) % 7) / 100})`
    g.lineWidth = 1 + (i % 3)
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(w, y + ((i % 5) - 2))
    g.stroke()
  }
  // engraving: a light lower edge under dark letters reads as cut into the metal
  const size = Math.round(h * 0.46)
  g.font = `${WEIGHT} ${size}px ${FONT}`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  g.lineWidth = size * EMBOLDEN
  const letters = (color, dy) => {
    g.fillStyle = g.strokeStyle = color
    g.fillText(TEXT, w / 2, h * 0.53 + dy)
    g.strokeText(TEXT, w / 2, h * 0.53 + dy)
  }
  letters('rgba(255,236,190,0.55)', 3)
  letters('#1d150b', 0)
}

function useFaceTexture() {
  const texture = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = Math.round(1024 * (SIGN.plate / SIGN.w))
    drawFace(c)
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    return t
  }, [])
  // Redraw once the web font has loaded (the first draw may use the fallback).
  useEffect(() => {
    document.fonts?.load(`${WEIGHT} 100px ${FONT}`).then(() => {
      drawFace(texture.image)
      texture.needsUpdate = true
    })
  }, [texture])
  return texture
}

/**
 * Rotating a plate by `a` about x turns its local +y to (0, cos a, sin a):
 * a negative angle leans the front plate back, a positive one leans the
 * back plate forward, so their top edges meet at the fold.
 */
export default function TableSign({ onSelect, ...props }) {
  const face = useFaceTexture()
  const half = SIGN.plate / 2
  const dz = Math.sin(SIGN.lean) * half
  const dy = Math.cos(SIGN.lean) * half

  // Pointer cursor on hover only when the sign does something.
  const hover = onSelect
    ? {
        onClick: (e) => { e.stopPropagation(); onSelect() },
        onPointerOver: (e) => { e.stopPropagation(); document.body.style.cursor = 'pointer' },
        onPointerOut: () => { document.body.style.cursor = '' },
      }
    : {}

  return (
    <group {...props} {...hover}>
      {/* front plate with the lettering */}
      <group position={[0, dy, dz]} rotation-x={-SIGN.lean}>
        <mesh>
          <boxGeometry args={[SIGN.w, SIGN.plate, SIGN.thickness]} />
          <meshStandardMaterial {...brass} />
        </mesh>
        <mesh position-z={SIGN.thickness / 2 + 0.0002}>
          <planeGeometry args={[SIGN.w, SIGN.plate]} />
          <meshStandardMaterial map={face} metalness={0.6} roughness={0.38} />
        </mesh>
      </group>
      {/* back plate */}
      <mesh position={[0, dy, -dz]} rotation-x={SIGN.lean}>
        <boxGeometry args={[SIGN.w, SIGN.plate, SIGN.thickness]} />
        <meshStandardMaterial {...brass} />
      </mesh>
    </group>
  )
}
