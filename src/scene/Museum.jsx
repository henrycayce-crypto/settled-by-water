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
import WaterLight from './WaterLight'
import SeaCeiling from './SeaCeiling'
import WallLabel from './WallLabel'
import { Bench, TrackRail } from './Furniture'
import { layoutObjects, layoutRails, layoutBenches, labelView, OVERVIEW, ROOM, DOOR } from '../lib/layout'

// Real-light budget: one light per object + 1 hemisphere. Raised to 7 (8
// lights in all, over the brief's ~6) so all seven objects are lit alike;
// objects beyond this get a fake glow. If phones struggle, swap this for a
// small pool of lights that follow the tour.
const MAX_PICTURE_LIGHTS = 7

// Phones and tablets (a "coarse" pointer = a finger)
const TOUCH = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches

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
      // Pixel ratio: up to 2x on sharp laptop screens, but at most 1.5x on
      // touch devices (phones), because the sea-ceiling shader runs once per
      // pixel and a phone at 2x has a lot of pixels.
      dpr={TOUCH ? [1, 1.5] : [1, 2]}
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
          rectangles (Lightformers): one large, dim teal panel across the
          ceiling standing in for the sea overhead (so reflections match
          what the visitor sees up there), plus the walls and doorway. Shiny
          surfaces (metal fittings, the wet-sheen floor, glass) reflect it.
          It's tinted a little cool, like daylight off the sea, while each
          object keeps its own warm spotlight. It's rendered once, so it
          costs nothing per frame. */}
      <Environment resolution={256} environmentIntensity={0.6}>
        <color attach="background" args={['#bfc5c8']} />
        <Lightformer form="rect" intensity={1} color="#6f9ea3"
          position={[0, 4, 0]} rotation-x={Math.PI / 2} scale={[12, 9, 1]} />
        <Lightformer form="rect" intensity={0.6} color="#dfe6ea" position={[0, 2, -hd - 0.5]} scale={[12, 4, 1]} />
        {/* the sunlit doorway — bright and warm, so shiny surfaces pick up its glow */}
        <Lightformer form="rect" intensity={6} color="#fff4dc" position={[0, 1.6, -hd - 0.4]} scale={[1.8, 3.1, 1]} />
        <Lightformer form="rect" intensity={0.6} color="#dfe6ea" position={[0, 2, hd + 0.5]} rotation-y={Math.PI} scale={[12, 4, 1]} />
        <Lightformer form="rect" intensity={0.6} color="#e2e8eb" position={[-hw - 0.5, 2, 0]} rotation-y={Math.PI / 2} scale={[9, 4, 1]} />
        <Lightformer form="rect" intensity={0.6} color="#e2e8eb" position={[hw + 0.5, 2, 0]} rotation-y={-Math.PI / 2} scale={[9, 4, 1]} />
        {/* thin bright strips near the walls give metal and glass a crisp highlight */}
        <Lightformer form="rect" intensity={4} position={[-hw + 1, 3.9, 0]} rotation-x={Math.PI / 2} scale={[0.15, 8, 1]} />
        <Lightformer form="rect" intensity={4} position={[hw - 1, 3.9, 0]} rotation-x={Math.PI / 2} scale={[0.15, 8, 1]} />
        <Lightformer form="rect" intensity={4} position={[0, 3.9, -hd + 1]} rotation-x={Math.PI / 2} scale={[11, 0.15, 1]} />
        {/* below: a soft grey-blue bounce, as off weathered boards and water */}
        <Lightformer form="rect" intensity={0.4} color="#8f9aa0" position={[0, -0.5, 0]} rotation-x={-Math.PI / 2} scale={[12, 9, 1]} />
      </Environment>

      {/* One soft fill light: a cool sea-sky colour from above, a grey
          weathered-board bounce from below. */}
      <hemisphereLight args={['#eaf1f5', '#c9cdcf', 0.4]} />

      <Room />
      {/* The ceiling: an aerial, drone's-eye view of the sea, with waves
          rolling from the screen wall toward the door. It's painted by a
          shader on one unlit plane just under the ceiling and is the
          room's only "sky" light (see SeaCeiling.jsx). */}
      <SeaCeiling />
      {/* Faint blue ripples of water-light on the upper walls
          (no real light: a see-through additive film, see WaterLight.jsx) */}
      <WaterLight />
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
