import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, Environment, Lightformer, ContactShadows, Center, useGLTF } from '@react-three/drei'
import { NeutralToneMapping } from 'three'
import { assetUrl } from '../content/loadContent'
import { ObjectLabel, identLines, shown } from './TextPanels'
import './ObjectViewer.css'

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Debug: ?vcam=x,y,z and ?vlook=x,y,z set the viewer's starting camera and
// the point it orbits around (for screenshots).
const debugVec = (key, fallback) =>
  new URLSearchParams(window.location.search).get(key)?.split(',').map(Number) ?? fallback
const startCamera = () => debugVec('vcam', [0, 0.02, 0.16])

function Model({ url }) {
  const { scene } = useGLTF(assetUrl(url), false, false)
  const object = useMemo(() => scene.clone(), [scene])
  // <Center> moves the model so its bounding box is centred on the origin,
  // which is where the orbit controls pivot.
  return (
    <Center>
      <primitive object={object} />
    </Center>
  )
}

/**
 * Full-screen 3D viewer for one object. OrbitControls let the visitor turn
 * the camera all the way around the object (no angle limits), zoom and pan.
 * The object is a real-size model (a 6 cm hook), so the camera works at
 * centimetre distances: near plane 5 mm, zoom range 5–50 cm.
 */
export default function ObjectViewer({ object, onClose }) {
  const controls = useRef()
  const closeButton = useRef()
  const [spinning, setSpinning] = useState(() => !reducedMotion())

  // Esc closes; focus starts on the close button so keyboard users can leave.
  useEffect(() => {
    closeButton.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const ident = identLines(object)

  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-labelledby="viewer-title">
      <Canvas
        className="viewer-canvas"
        dpr={[1, 2]}
        camera={{ position: startCamera(), fov: 35, near: 0.005, far: 10 }}
        onCreated={({ gl }) => {
          gl.toneMapping = NeutralToneMapping
        }}
        aria-label={`Interactive 3D view of ${object.title}. ${object.alt}`}
      >
        {/* Neutral studio lighting: the model's colours come from photographs,
            so white light keeps them true. */}
        <Environment resolution={256}>
          <Lightformer form="rect" intensity={2.2} position={[0, 3, 2]} scale={[4, 4, 1]} />
          <Lightformer form="rect" intensity={1.2} position={[-3, 1, -1]} rotation-y={Math.PI / 2} scale={[3, 3, 1]} />
          <Lightformer form="rect" intensity={1.2} position={[3, 1, -1]} rotation-y={-Math.PI / 2} scale={[3, 3, 1]} />
          <Lightformer form="rect" intensity={0.8} position={[0, -3, 0]} rotation-x={Math.PI / 2} scale={[4, 4, 1]} />
        </Environment>
        <directionalLight position={[0.3, 0.6, 0.5]} intensity={1.2} />

        <Suspense fallback={null}>
          <Model url={object.model} />
          {/* a soft shadow under the object gives it a sense of presence */}
          <ContactShadows position-y={-0.036} scale={0.2} resolution={512} blur={2.4} opacity={0.35} far={0.1} />
        </Suspense>

        <OrbitControls
          ref={controls}
          makeDefault
          target={debugVec('vlook', [0, 0, 0])}
          enableDamping
          minDistance={0.05}
          maxDistance={0.5}
          autoRotate={spinning}
          autoRotateSpeed={0.8}
          onStart={() => setSpinning(false)} // stop the slow spin once the visitor takes over
        />
      </Canvas>

      <header className="viewer-header">
        <div>
          <h2 id="viewer-title" className="viewer-title">{shown(object.title)}</h2>
          <p className="viewer-ident">{ident.join(' · ')}</p>
        </div>
        <div className="viewer-actions">
          <button type="button" className="viewer-button" onClick={() => controls.current?.reset()}>
            Reset view
          </button>
          <button type="button" className="viewer-button viewer-close" ref={closeButton} onClick={onClose}>
            Back to gallery <span aria-hidden="true">(Esc)</span>
          </button>
        </div>
      </header>

      <details className="viewer-label" open>
        <summary>Label</summary>
        <div className="viewer-label-body">
          <ObjectLabel object={object} showHeading={false} />
        </div>
      </details>

      <footer className="viewer-footer">
        <p className="viewer-hint">Drag to turn · Scroll or pinch to zoom · Right-drag or two fingers to move</p>
        {object.modelNote && <p className="viewer-note">{object.modelNote}</p>}
      </footer>
    </div>
  )
}
