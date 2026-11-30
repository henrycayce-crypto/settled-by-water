import { useMemo } from 'react'
import { Shape, ExtrudeGeometry, LatheGeometry, TubeGeometry, Curve, Vector2, Vector3 } from 'three'

// A classical display column: round moulded base, fluted shaft, and a
// carved capital (two tiers of acanthus leaves, corner scrolls and
// rosettes) under a round rolled top. Built entirely from procedural
// geometry. All sizes in metres; origin on the floor at the column's centre.

const stone = { color: '#f4f1ea', roughness: 0.6 }
const SHAFT = { r: 0.2, bottom: 0.23, top: 0.74, flutes: 20, depth: 0.014 }
export const PEDESTAL_TOP = 1.07

/** Points of a circular arc in [r, y] profile space (angles in radians). */
function arc(cx, cy, rad, from, to, steps = 8) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps
    return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]
  })
}

// Lathe profiles ([radius, height]), spun around the vertical axis.
const BASE = [
  [0, 0], [0.29, 0], ...arc(0.29, 0.035, 0.035, -Math.PI / 2, Math.PI / 2, 10), // rounded plinth
  [0.27, 0.075], ...arc(0.255, 0.108, 0.033, -Math.PI / 2, Math.PI / 2, 10), // lower torus
  [0.24, 0.145], ...arc(0.248, 0.165, 0.018, -Math.PI / 2, -Math.PI * 1.5, 8).map(([r, y]) => [r - 0.03, y]), // scotia (concave)
  [0.232, 0.188], ...arc(0.22, 0.204, 0.016, -Math.PI / 2, Math.PI / 2, 8), // upper torus
  [0.205, 0.222], [SHAFT.r, SHAFT.bottom], [0, SHAFT.bottom],
]
const BELL = [[0, 0.75], [0.19, 0.75], [0.19, 0.78], [0.197, 0.85], [0.212, 0.92], [0.235, 0.972], [0.262, 1.008], [0, 1.008]]
const ABACUS = [[0, 1.006], [0.27, 1.006], ...arc(0.27, 1.038, 0.032, -Math.PI / 2, Math.PI / 2, 12), [0, PEDESTAL_TOP]]

/**
 * Radius and slope of the capital's bell at height y, read from the BELL
 * profile (piecewise linear). Decorations use these to sit flush on it.
 * Returns { r, tilt } where tilt is the surface's lean from vertical (radians).
 */
function bellAt(y) {
  const pts = BELL.filter(([r]) => r > 0)
  for (let i = 1; i < pts.length; i++) {
    const [r0, y0] = pts[i - 1]
    const [r1, y1] = pts[i]
    if (y <= y1 || i === pts.length - 1) {
      const t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0)))
      return { r: r0 + (r1 - r0) * t, tilt: Math.atan2(r1 - r0, y1 - y0) }
    }
  }
}

/**
 * Seat something flat on the bell: its local origin goes on the surface at
 * height y, rotated so local +z is the surface normal and local +y runs up
 * the slope. `lift` pushes it out along the normal.
 */
function onBell(y, lift = 0) {
  const { r, tilt } = bellAt(y)
  return { position: [0, y - Math.sin(tilt) * lift, r + Math.cos(tilt) * lift], tilt }
}

function Turned({ profile, segments = 64 }) {
  const geo = useMemo(() => new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), segments), [profile, segments])
  return (
    <mesh geometry={geo}>
      <meshStandardMaterial {...stone} />
    </mesh>
  )
}

/** Fluted shaft: a circle with concave grooves, extruded upward. */
function FlutedShaft() {
  const geo = useMemo(() => {
    const { r, flutes, depth, bottom, top } = SHAFT
    const s = new Shape()
    const per = 14 // samples per flute
    for (let f = 0; f < flutes; f++) {
      for (let i = 0; i < per; i++) {
        const u = i / per // 0..1 across one flute + fillet
        const a = ((f + u) / flutes) * Math.PI * 2
        const fluteU = u / 0.82 // groove occupies 82%, flat fillet the rest
        const rad = fluteU <= 1 ? r - depth * Math.sin(Math.PI * fluteU) : r
        const x = Math.cos(a) * rad
        const y = Math.sin(a) * rad
        f === 0 && i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)
      }
    }
    s.closePath()
    const g = new ExtrudeGeometry(s, { depth: top - bottom, bevelEnabled: false, curveSegments: 1 })
    g.rotateX(-Math.PI / 2) // extrude direction (z) → up (y)
    g.translate(0, bottom, 0)
    g.computeVertexNormals()
    return g
  }, [])
  return (
    <mesh geometry={geo}>
      <meshStandardMaterial {...stone} />
    </mesh>
  )
}

/** Acanthus leaf outline: broad base, lobed edges, rounded tip (local x/y, base centre at origin). */
function leafShape(w, h) {
  const s = new Shape()
  // [x, y] lobe points up the right edge; mirrored for the left.
  const right = [[0.34, 0], [0.5, 0.22], [0.36, 0.3], [0.5, 0.5], [0.33, 0.58], [0.4, 0.76], [0.2, 0.84]]
  s.moveTo(-0.34 * w, 0)
  s.lineTo(0.34 * w, 0)
  for (let i = 1; i < right.length; i++) {
    const [x0, y0] = right[i - 1]
    const [x1, y1] = right[i]
    s.quadraticCurveTo(((x0 + x1) / 2 + 0.06) * w, ((y0 + y1) / 2) * h, x1 * w, y1 * h)
  }
  s.quadraticCurveTo(0.12 * w, h * 1.02, 0, h)
  s.quadraticCurveTo(-0.12 * w, h * 1.02, -0.2 * w, 0.84 * h)
  for (let i = right.length - 1; i > 0; i--) {
    const [x0, y0] = right[i]
    const [x1, y1] = right[i - 1]
    s.quadraticCurveTo(-((x0 + x1) / 2 + 0.06) * w, ((y0 + y1) / 2) * h, -x1 * w, y1 * h)
  }
  return s
}

/**
 * One tier of leaves around the bell, pressed flat against it. Each leaf's
 * midpoint sits on the bell surface and the leaf is tilted to the bell's
 * slope at that height, so it lies parallel to the flare.
 */
function LeafTier({ count, y, height, width, offset = 0, lift = 0.004 }) {
  const geo = useMemo(
    () => new ExtrudeGeometry(leafShape(width, height), {
      depth: 0.005, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 6,
    }),
    [width, height],
  )
  const mid = y + height / 2
  const { position: [, my, mz], tilt } = onBell(mid, lift)
  // Step back from the midpoint, down the slope, to the leaf's base.
  const base = [0, my - (height / 2) * Math.cos(tilt), mz - (height / 2) * Math.sin(tilt)]

  return Array.from({ length: count }, (_, i) => {
    const a = offset + (i / count) * Math.PI * 2
    return (
      // Rotating the group by `a` around y makes local +z point radially
      // outward; rotation-x = +tilt tips the top of the leaf outward,
      // matching the flare (rotating local +y about x gives (0, cos, sin)).
      <group key={i} rotation-y={a}>
        <group position={base} rotation-x={tilt}>
          <mesh geometry={geo}>
            <meshStandardMaterial {...stone} />
          </mesh>
          {/* midrib */}
          <mesh position={[0, height * 0.45, 0.009]}>
            <boxGeometry args={[0.008, height * 0.85, 0.004]} />
            <meshStandardMaterial {...stone} />
          </mesh>
          {/* tip rolling slightly forward */}
          <mesh position={[0, height * 0.97, 0.012]} rotation-y={Math.PI / 2}>
            <torusGeometry args={[0.014, 0.007, 10, 20, Math.PI * 1.2]} />
            <meshStandardMaterial {...stone} />
          </mesh>
        </group>
      </group>
    )
  })
}

/** A flat spiral, for the corner scrolls (volutes). */
class Spiral extends Curve {
  getPoint(t, target = new Vector3()) {
    const a = t * Math.PI * 3.2
    const r = 0.052 * (1 - t * 0.8)
    return target.set(Math.cos(a) * r, Math.sin(a) * r, 0)
  }
}

function Volutes({ y }) {
  const geo = useMemo(() => new TubeGeometry(new Spiral(), 64, 0.011, 8, false), [])
  const { position, tilt } = onBell(y, 0.011) // lifted by the tube radius so its back touches
  return [0, 1, 2, 3].map((i) => (
    <group key={i} rotation-y={Math.PI / 4 + (i * Math.PI) / 2}>
      <group position={position} rotation-x={tilt}>
        <mesh geometry={geo}>
          <meshStandardMaterial {...stone} />
        </mesh>
        <mesh position-z={0.004}>
          <sphereGeometry args={[0.015, 12, 10]} />
          <meshStandardMaterial {...stone} />
        </mesh>
      </group>
    </group>
  ))
}

/** Small carved flowers on each face, just under the top. */
function Rosettes({ y }) {
  const { position, tilt } = onBell(y, 0.012)
  return [0, 1, 2, 3].map((i) => (
    <group key={i} rotation-y={(i * Math.PI) / 2}>
      <group position={position} rotation-x={tilt}>
        <mesh scale={1.4}>
          <sphereGeometry args={[0.014, 14, 10]} />
          <meshStandardMaterial {...stone} />
        </mesh>
        {Array.from({ length: 6 }, (_, p) => {
          const a = (p / 6) * Math.PI * 2
          return (
            <mesh key={p} position={[Math.cos(a) * 0.03, Math.sin(a) * 0.03, -0.004]} scale={[1.4, 1.4, 0.7]}>
              <sphereGeometry args={[0.012, 10, 8]} />
              <meshStandardMaterial {...stone} />
            </mesh>
          )
        })}
      </group>
    </group>
  ))
}

export default function Pedestal() {
  return (
    <group>
      <Turned profile={BASE} />
      <FlutedShaft />
      {/* fillet ring hiding the flute ends at the bottom */}
      <mesh position-y={SHAFT.bottom + 0.006} rotation-x={Math.PI / 2}>
        <torusGeometry args={[SHAFT.r, 0.01, 8, 64]} />
        <meshStandardMaterial {...stone} />
      </mesh>
      {/* astragal ring where the shaft meets the capital */}
      <mesh position-y={SHAFT.top + 0.008} rotation-x={Math.PI / 2}>
        <torusGeometry args={[SHAFT.r, 0.014, 10, 64]} />
        <meshStandardMaterial {...stone} />
      </mesh>
      <Turned profile={BELL} />
      <LeafTier count={8} y={0.765} height={0.12} width={0.13} />
      {/* upper tier sits slightly proud so it overlaps the lower leaves cleanly */}
      <LeafTier count={8} y={0.835} height={0.12} width={0.14} offset={Math.PI / 8} lift={0.01} />
      <Volutes y={0.95} />
      <Rosettes y={0.955} />
      <Turned profile={ABACUS} />
    </group>
  )
}
