import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { DoubleSide } from 'three'
import { assetUrl } from '../content/loadContent'
import Levitator from './Levitator'

// A small museum display case for a 3D object: the object floats above a
// magnetic levitation stand under a frameless glass hood.
// Local origin: centre of the case's base.
export const CASE = { w: 0.34, d: 0.26, deck: 0.045, hood: 0.26 }
const SPIN_SECONDS = 24 // one full turn around the vertical axis
// Half the model's height (metres, from the .glb's bounding box; it is centred on its origin).
const MODEL_HALF_HEIGHT = 0.0288

const glass = {
  color: '#ffffff', transparent: true, opacity: 0.12, roughness: 0.04, metalness: 0,
  depthWrite: false, side: DoubleSide,
}
const glassEdge = { color: '#d7e6e2', transparent: true, opacity: 0.5, roughness: 0.1, depthWrite: false }

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * A .glb model loaded with useGLTF (glTF is the standard 3D format for the
 * web). We pass false, false so drei doesn't set up Draco/Meshopt decoders —
 * our file isn't compressed, so nothing is fetched from a CDN.
 */
function Model({ url, scale }) {
  const { scene } = useGLTF(assetUrl(url), false, false)
  const object = useMemo(() => scene.clone(), [scene])
  return <primitive object={object} scale={scale} />
}

export default function Vitrine({ object }) {
  const swing = useRef()
  const still = useMemo(reducedMotion, [])
  useFrame(({ clock }) => {
    if (!still && swing.current) {
      swing.current.rotation.y = (clock.elapsedTime * 2 * Math.PI) / SPIN_SECONDS
    }
  })

  const deckTop = CASE.deck
  const half = CASE.hood / 2

  return (
    <group>
      {/* deck */}
      <mesh position-y={CASE.deck / 2}>
        <boxGeometry args={[CASE.w, CASE.deck, CASE.d]} />
        <meshStandardMaterial color="#2b2a2c" roughness={0.95} />
      </mesh>

      {/* glass hood: five panes plus faint edges so it reads as a case */}
      <group position-y={deckTop + half}>
        {[-1, 1].map((sx) => (
          <mesh key={`x${sx}`} position-x={(sx * CASE.w) / 2} rotation-y={Math.PI / 2}>
            <planeGeometry args={[CASE.d, CASE.hood]} />
            <meshStandardMaterial {...glass} />
          </mesh>
        ))}
        {[-1, 1].map((sz) => (
          <mesh key={`z${sz}`} position-z={(sz * CASE.d) / 2}>
            <planeGeometry args={[CASE.w, CASE.hood]} />
            <meshStandardMaterial {...glass} />
          </mesh>
        ))}
        <mesh position-y={half} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[CASE.w, CASE.d]} />
          <meshStandardMaterial {...glass} />
        </mesh>
        {[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([sx, sz]) => (
          <mesh key={`v${sx}${sz}`} position={[(sx * CASE.w) / 2, 0, (sz * CASE.d) / 2]}>
            <boxGeometry args={[0.003, CASE.hood, 0.003]} />
            <meshStandardMaterial {...glassEdge} />
          </mesh>
        ))}
        {[-1, 1].map((sz) => (
          <mesh key={`tx${sz}`} position={[0, half, (sz * CASE.d) / 2]}>
            <boxGeometry args={[CASE.w, 0.003, 0.003]} />
            <meshStandardMaterial {...glassEdge} />
          </mesh>
        ))}
        {[-1, 1].map((sx) => (
          <mesh key={`tz${sx}`} position={[(sx * CASE.w) / 2, half, 0]}>
            <boxGeometry args={[0.003, 0.003, CASE.d]} />
            <meshStandardMaterial {...glassEdge} />
          </mesh>
        ))}
      </group>

      {/* magnetic levitation stand; the object floats above it, spinning slowly */}
      <group position-y={deckTop}>
        <Levitator objectHalfHeight={MODEL_HALF_HEIGHT * (object.modelScale ?? 1)}>
          <group ref={swing}>
            <Model url={object.model} scale={object.modelScale} />
          </group>
        </Levitator>
      </group>
    </group>
  )
}
