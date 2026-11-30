import { useMemo } from 'react'
import { Shape, ExtrudeGeometry, AdditiveBlending } from 'three'
import { DOOR } from '../lib/layout'
import { skyTextures, glowTexture } from './textures'

const stone = { color: '#ece8df', roughness: 0.6 }
const REVEAL_DEPTH = 0.3 // wall thickness seen inside the opening

/**
 * A horseshoe outline: an arched band between inner half-width r and outer
 * half-width R, open at the floor. Used for the reveal and the architrave.
 */
export function archBand(r, R, spring) {
  const s = new Shape()
  s.moveTo(-R, 0)
  s.lineTo(-R, spring)
  s.absarc(0, spring, R, Math.PI, 0, true) // over the top, left → right
  s.lineTo(R, 0)
  s.lineTo(r, 0)
  s.lineTo(r, spring)
  s.absarc(0, spring, r, 0, Math.PI, false) // back over the top, right → left
  s.lineTo(-r, 0)
  s.closePath()
  return s
}

function SkyLayer({ texture, z, width, height, y }) {
  return (
    <mesh position={[0, y, z]}>
      <planeGeometry args={[width, height]} />
      {/* meshBasicMaterial ignores lighting; toneMapped={false} lets it glow at full brightness */}
      <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

function Glow({ size, position, rotation, opacity }) {
  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={size} />
      <meshBasicMaterial color="#fff1d6" alphaMap={glowTexture()} transparent opacity={opacity}
        blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

/**
 * The arched doorway onto the sky. Local space: origin at the floor in the
 * centre of the back wall's surface; +z points into the room. The hole in the
 * wall itself is cut in Room.jsx.
 */
export default function Doorway() {
  const { halfWidth: r, spring } = DOOR
  const top = spring + r
  const sky = skyTextures()

  const reveal = useMemo(() => {
    const g = new ExtrudeGeometry(archBand(r, r + 0.06, spring), { depth: REVEAL_DEPTH, bevelEnabled: false, curveSegments: 32 })
    g.translate(0, 0, -REVEAL_DEPTH)
    return g
  }, [r, spring])
  const architrave = useMemo(
    () => new ExtrudeGeometry(archBand(r, r + 0.14, spring), {
      depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 3, curveSegments: 32,
    }),
    [r, spring],
  )

  return (
    <group>
      {/* Inside of the opening, faintly lit by the sky */}
      <mesh geometry={reveal}>
        <meshStandardMaterial {...stone} emissive="#fff2dc" emissiveIntensity={0.25} />
      </mesh>
      {/* Moulded stone surround and keystone */}
      <mesh geometry={architrave} position-z={0.012}>
        <meshStandardMaterial {...stone} />
      </mesh>
      <mesh position={[0, top + 0.08, 0.04]}>
        <boxGeometry args={[0.18, 0.26, 0.08]} />
        <meshStandardMaterial {...stone} />
      </mesh>
      {/* Threshold */}
      <mesh position={[0, 0.004, -REVEAL_DEPTH / 2]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[r * 2, REVEAL_DEPTH]} />
        <meshStandardMaterial color="#f4f1ea" roughness={0.4} />
      </mesh>

      {/* Heaven: far sky, mid clouds, near cloud tops (back to front) */}
      {/* far: horizon (62% down the texture) sits ~1 m up, just below eye level */}
      <SkyLayer texture={sky.far} z={-16} width={32} height={16} y={2.9} />
      <SkyLayer texture={sky.mid} z={-8} width={20} height={10} y={2} />
      <SkyLayer texture={sky.near} z={-2.6} width={11} height={5.5} y={0.4} />

      {/* Fake bloom: a soft haze in the opening and a halo on the wall around it */}
      <Glow size={[r * 2, top]} position={[0, top / 2, -REVEAL_DEPTH - 0.01]} opacity={0.06} />
      <Glow size={[4.2, 4.6]} position={[0, top / 2, 0.07]} opacity={0.12} />
      {/* Sunlight spilling across the floor into the room */}
      <Glow size={[2.8, 4.2]} position={[0, 0.005, 1.9]} rotation={[-Math.PI / 2, 0, 0]} opacity={0.32} />
    </group>
  )
}
