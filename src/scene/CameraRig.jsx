import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { MathUtils, Vector3 } from 'three'
import { EYE_HEIGHT, ROOM } from '../lib/layout'

const CAMERA_MARGIN = 0.3 // metres the camera keeps from walls, floor and ceiling
const MIN_VIEW = 1.6 // closest standing distance from a picture
const SIDE_MARGIN = 1.15 // picture fills at most ~1/1.15 of the screen width
const GLIDE = 3.5 // damping speed: higher = faster glide
const MAX_VIEW = 4.8 // furthest standing distance (narrow phone screens)

/** Clamp the orbit camera (and its target, which panning moves) to the inside of the room. */
function keepInsideRoom(e) {
  const { object: camera, target } = e.target
  const hw = ROOM.width / 2 - CAMERA_MARGIN
  const hd = ROOM.depth / 2 - CAMERA_MARGIN
  for (const v of [camera.position, target]) {
    v.x = MathUtils.clamp(v.x, -hw, hw)
    v.z = MathUtils.clamp(v.z, -hd, hd)
    v.y = MathUtils.clamp(v.y, CAMERA_MARGIN, ROOM.height - CAMERA_MARGIN)
  }
}

/**
 * Where to stand for a stop. A wall stop stands straight out from the
 * picture at eye height, far enough back that the framed picture fits the
 * screen's width (phones in portrait need to stand further back).
 */
function standingPoint(stop, fov, aspect) {
  if (!stop.normal) return { position: stop.position, target: stop.target }
  const halfH = MathUtils.degToRad(fov / 2)
  const halfW = Math.atan(Math.tan(halfH) * aspect) // horizontal half field of view
  const d = MathUtils.clamp((stop.width * SIDE_MARGIN) / 2 / Math.tan(halfW), MIN_VIEW, MAX_VIEW)
  const [x, y, z] = stop.target
  return { position: [x + stop.normal[0] * d, EYE_HEIGHT, z + stop.normal[1] * d], target: stop.target }
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * Camera controls plus stop-to-stop travel. OrbitControls lets the visitor
 * drag to look around (it orbits the camera round a target point). When
 * `stop` changes, useFrame — a function R3F runs every frame — eases the
 * camera and its target toward the new stop; dragging cancels the glide.
 */
export default function CameraRig({ stop, initial }) {
  const controls = useRef()
  const goal = useRef(null)
  const first = useRef(true)
  const camera = useThree((s) => s.camera)
  // re-aim when the screen's shape changes (window resize, phone rotation)
  const aspect = useThree((s) => s.size.width / s.size.height)

  useEffect(() => {
    // On page load the camera already stands at the overview; a stop from
    // the URL (a shared link or a refresh) is jumped to, not glided to.
    const jump = first.current || reducedMotion()
    const wasFirst = first.current
    first.current = false
    if (wasFirst && !stop.normal) return
    const { position, target } = standingPoint(stop, camera.fov, aspect)
    const g = { position: new Vector3(...position), target: new Vector3(...target) }
    if (jump) {
      camera.position.copy(g.position)
      controls.current.target.copy(g.target)
      controls.current.update()
    } else {
      goal.current = g
    }
  }, [stop, camera, aspect])

  useFrame((_, dt) => {
    const g = goal.current
    if (!g) return
    const c = controls.current
    for (const [v, to] of [[camera.position, g.position], [c.target, g.target]]) {
      v.set(MathUtils.damp(v.x, to.x, GLIDE, dt), MathUtils.damp(v.y, to.y, GLIDE, dt), MathUtils.damp(v.z, to.z, GLIDE, dt))
    }
    c.update()
    if (camera.position.distanceTo(g.position) < 0.005 && c.target.distanceTo(g.target) < 0.005) goal.current = null
  })

  return (
    <OrbitControls ref={controls} makeDefault target={initial} maxPolarAngle={Math.PI / 2 - 0.05}
      minDistance={0.5} maxDistance={MAX_VIEW + 0.5}
      onChange={keepInsideRoom} onStart={() => { goal.current = null }} />
  )
}
