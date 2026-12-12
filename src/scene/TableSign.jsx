import { useEffect, useMemo } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'

// A small folding "tent" sign of blackened iron that stands on a surface:
// two plates leaning against each other, with pale engraved lettering on the
// front (cut lines in dark iron show the bright metal underneath).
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
// Same dark iron as the bands on the rope posts.
const iron = { color: '#2b2723', metalness: 0.6, roughness: 0.7 }

/** Blackened iron with pale engraved lettering, drawn on a canvas. */
function drawFace(canvas) {
  const g = canvas.getContext('2d')
  const { width: w, height: h } = canvas
  g.fillStyle = '#2e2a26'
  g.fillRect(0, 0, w, h)
  // soft patina: faint lighter and rust-brown blotches (deterministic)
  let seed = 9
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
  for (let i = 0; i < 70; i++) {
    g.fillStyle = rand() < 0.6 ? `rgba(120,112,100,${0.04 + rand() * 0.05})` : `rgba(96,58,34,${0.05 + rand() * 0.07})`
    g.beginPath()
    g.arc(rand() * w, rand() * h, 8 + rand() * 40, 0, Math.PI * 2)
    g.fill()
  }
  // a thin engraved border line
  g.strokeStyle = 'rgba(206,196,176,0.55)'
  g.lineWidth = 3
  g.strokeRect(h * 0.1, h * 0.1, w - h * 0.2, h - h * 0.2)
  // engraving: a dark upper lip over pale letters reads as cut into the metal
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
  letters('rgba(10,8,6,0.8)', -3)
  letters('#e6dcc8', 0)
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
          <meshStandardMaterial {...iron} />
        </mesh>
        <mesh position-z={SIGN.thickness / 2 + 0.0002}>
          <planeGeometry args={[SIGN.w, SIGN.plate]} />
          <meshStandardMaterial map={face} metalness={0.35} roughness={0.75} />
        </mesh>
      </group>
      {/* back plate */}
      <mesh position={[0, dy, -dz]} rotation-x={SIGN.lean}>
        <boxGeometry args={[SIGN.w, SIGN.plate, SIGN.thickness]} />
        <meshStandardMaterial {...iron} />
      </mesh>
    </group>
  )
}
