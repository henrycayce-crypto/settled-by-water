import { Suspense, useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import { Environment, Lightformer, ContactShadows } from '@react-three/drei'
import { NeutralToneMapping } from 'three'
import Room from './Room'
import ArtworkFrame from './ArtworkFrame'
import PlinthObject from './PlinthObject'
import Projection from './Projection'
import { shown } from '../lib/labelText'
import CameraRig from './CameraRig'
import WallLabel from './WallLabel'
import { Bench, TrackRail } from './Furniture'
import { layoutObjects, layoutRails, layoutBenches, labelView, OVERVIEW, ROOM, DOOR } from '../lib/layout'

// Real-light budget: one light per object + 1 hemisphere. Raised to 7 (8
// lights in all, over the brief's ~6) so all seven objects are lit alike;
// objects beyond this get a fake glow. If phones struggle, swap this for a
// small pool of lights that follow the tour.
const MAX_PICTURE_LIGHTS = 7

// Starting view. Debug: ?cam=x,y,z&look=x,y,z overrides it (handy for
// screenshots). Removed when the guided tour arrives.
function debugView() {
  const p = new URLSearchParams(window.location.search)
  const parse = (k) => p.get(k)?.split(',').map(Number)
  return {
    // Default: standing just inside the doorway (centre of the back wall),
    // as if the visitor has just walked in, looking into the room.
    cam: parse('cam') ?? OVERVIEW.position,
    look: parse('look') ?? OVERVIEW.target,
  }
}

export default function Museum({ content, stop, readingId = null, onRead, onSelectObject, paused = false }) {
  const placements = useMemo(() => layoutObjects(content.objects), [content.objects])
  // where to stand to read the open label (null when not reading)
  const reading = useMemo(() => {
    const i = content.objects.findIndex((o) => o.id === readingId)
    return i >= 0 && placements[i].label ? labelView(placements[i]) : null
  }, [readingId, placements, content.objects])
  const rails = useMemo(() => layoutRails(placements), [placements])
  const view = useMemo(debugView, [])
  const hw = ROOM.width / 2
  const hd = ROOM.depth / 2

  return (
    <Canvas
      style={{ position: 'fixed', inset: 0 }}
      // While the object viewer is open, stop rendering the gallery
      // ('never' pauses the render loop) so phones aren't drawing two scenes.
      frameloop={paused ? 'never' : 'always'}
      dpr={[1, 2]}
      camera={{ position: view.cam, fov: 55, near: 0.05, far: 100 }}
      // Tone mapping converts the renderer's bright HDR values to screen
      // colours. "Neutral" keeps whites white and colours true (the default,
      // ACES, greys out pale walls and pushes wood orange).
      onCreated={({ gl }) => {
        gl.toneMapping = NeutralToneMapping
        gl.toneMappingExposure = 1.0
      }}
    >
      <color attach="background" args={['#e9e7e2']} />

      {/* Environment lighting (image-based lighting): instead of loading an
          HDR photo, we build a tiny virtual "light studio" from glowing
          rectangles (Lightformers) that roughly match the real room. Metals
          like the gilt frames reflect it — that's what makes gold read as
          gold. It's rendered once, so it costs nothing per frame. */}
      <Environment resolution={256} environmentIntensity={0.6}>
        <color attach="background" args={['#cfc9bf']} />
        {[-1, 1].map((sx) =>
          [-1, 1].map((sz) => (
            <Lightformer key={`${sx}${sz}`} form="rect" intensity={3} color="#fffaf0"
              position={[sx * 2.4, 4, sz * 1.8]} rotation-x={Math.PI / 2} scale={[2.4, 1.4, 1]} />
          )),
        )}
        <Lightformer form="rect" intensity={0.6} color="#f3e6d2" position={[0, 2, -hd - 0.5]} scale={[12, 4, 1]} />
        {/* the sunlit doorway — bright, so gilt and brass pick up its glow */}
        <Lightformer form="rect" intensity={6} color="#fff4dc" position={[0, 1.6, -hd - 0.4]} scale={[1.8, 3.1, 1]} />
        <Lightformer form="rect" intensity={0.6} color="#f3e6d2" position={[0, 2, hd + 0.5]} rotation-y={Math.PI} scale={[12, 4, 1]} />
        <Lightformer form="rect" intensity={0.6} color="#f3ece2" position={[-hw - 0.5, 2, 0]} rotation-y={Math.PI / 2} scale={[9, 4, 1]} />
        <Lightformer form="rect" intensity={0.6} color="#f3ece2" position={[hw + 0.5, 2, 0]} rotation-y={-Math.PI / 2} scale={[9, 4, 1]} />
        {/* thin bright strips near the walls give gilt a crisp highlight */}
        <Lightformer form="rect" intensity={4} position={[-hw + 1, 3.9, 0]} rotation-x={Math.PI / 2} scale={[0.15, 8, 1]} />
        <Lightformer form="rect" intensity={4} position={[hw - 1, 3.9, 0]} rotation-x={Math.PI / 2} scale={[0.15, 8, 1]} />
        <Lightformer form="rect" intensity={4} position={[0, 3.9, -hd + 1]} rotation-x={Math.PI / 2} scale={[11, 0.15, 1]} />
        <Lightformer form="rect" intensity={0.4} color="#c69a62" position={[0, -0.5, 0]} rotation-x={-Math.PI / 2} scale={[12, 9, 1]} />
      </Environment>

      {/* One soft fill light (sky colour above, warm wood bounce below). */}
      <hemisphereLight args={['#fff6ea', '#e2d6c4', 0.4]} />

      <Room />
      {rails.map((r) => <TrackRail key={r.wall} {...r} />)}
      {/* Benches against the back wall, either side of the doorway */}
      {[-1, 1].map((side) => (
        <Bench key={side} position={[side * (DOOR.halfWidth + 1.35), 0, -hd + 0.45]} />
      ))}
      {/* Benches parallel to the side walls, between the centre platform and the wall displays */}
      {layoutBenches().map(({ key, ...b }) => <Bench key={`mid${key}`} {...b} />)}

      <Suspense fallback={null}>
        {content.objects.map((obj, i) => {
          const Display = obj.display === 'plinth' ? PlinthObject : ArtworkFrame
          const onSelect = obj.model && onSelectObject ? () => onSelectObject(obj.id) : undefined
          return <Display key={obj.id} object={obj} {...placements[i]} realLight={i < MAX_PICTURE_LIGHTS} onSelect={onSelect} />
        })}
        {/* A label card for every object: on the wall beside it, or on a stand */}
        {content.objects.map((obj, i) => placements[i].label && (
          <WallLabel key={`label-${obj.id}`} object={obj} number={i + 1} {...placements[i].label}
            reading={readingId === obj.id} onRead={onRead} />
        ))}
        {/* Projection on the far wall (rotated to face into the room) */}
        <group position-z={hd} rotation-y={Math.PI}>
          <Projection objects={content.objects} video={content.projection?.video}
            caption={shown(content.projection?.caption ?? '')} ceiling={ROOM.height} />
        </group>
        {/* Contact shadows: a soft shadow on the floor under furniture —
            rendered once (frames={1}) after everything has loaded. */}
        <ContactShadows position-y={0.003} scale={[ROOM.width, ROOM.depth]} resolution={512}
          blur={2.2} opacity={0.55} far={1.2} frames={1} />
      </Suspense>

      {/* Drag to look around; glides to `stop` whenever it changes. */}
      <CameraRig stop={stop} reading={reading} initial={view.look} />
    </Canvas>
  )
}
