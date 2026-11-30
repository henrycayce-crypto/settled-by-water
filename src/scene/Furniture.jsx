import { useMemo } from 'react'
import { CatmullRomCurve3, Quaternion, Vector2, Vector3 } from 'three'

// Polished gold: fully metallic, low roughness — it mirrors the room's
// environment lighting, which is what makes it read as shiny metal.
const gold = { color: '#f0c45a', metalness: 1, roughness: 0.14 }
/** Gallery bench: a Baroque gilt bench with a buttoned velvet seat (see Bench.jsx). */
export { default as Bench } from './Bench'

// Lathe profiles: [radius, height] pairs spun around the vertical axis.
// LatheGeometry is how you make anything turned on a lathe — bases, collars, cups.
const BASE_PROFILE = [[0, 0.015], [0.165, 0.015], [0.172, 0.022], [0.172, 0.036], [0.163, 0.048],
  [0.13, 0.058], [0.07, 0.064], [0.04, 0.072], [0.033, 0.088], [0, 0.09]]
const COLLAR_PROFILE = [[0.021, 0.088], [0.031, 0.094], [0.032, 0.112], [0.022, 0.13]]
const CUP_PROFILE = [[0.021, 0.872], [0.025, 0.89], [0.03, 0.915], [0.034, 0.93], [0.046, 0.943],
  [0.048, 0.952], [0.036, 0.958], [0.016, 0.962], [0, 0.962]]
export const ROPE_Y = 0.925 // where ropes hook onto the post

function Lathe({ profile, segments = 48, material = gold }) {
  const points = useMemo(() => profile.map(([r, y]) => new Vector2(r, y)), [profile])
  return (
    <mesh>
      <latheGeometry args={[points, segments]} />
      <meshStandardMaterial {...material} />
    </mesh>
  )
}

/** A polished gold stanchion post: rubber foot, domed base, collar, pole, top cup, ball finial. */
function Post({ x }) {
  return (
    <group position-x={x}>
      <mesh position-y={0.0075}>
        <cylinderGeometry args={[0.155, 0.155, 0.015, 40]} />
        <meshStandardMaterial color="#141414" roughness={0.9} />
      </mesh>
      <Lathe profile={BASE_PROFILE} />
      <Lathe profile={COLLAR_PROFILE} segments={32} />
      <mesh position-y={0.5}>
        <cylinderGeometry args={[0.021, 0.021, 0.8, 32]} />
        <meshStandardMaterial {...gold} />
      </mesh>
      <Lathe profile={CUP_PROFILE} segments={32} />
      <mesh position-y={0.968}>
        <cylinderGeometry args={[0.011, 0.014, 0.014, 20]} />
        <meshStandardMaterial {...gold} />
      </mesh>
      <mesh position-y={1.0}>
        <sphereGeometry args={[0.036, 32, 24]} />
        <meshStandardMaterial {...gold} />
      </mesh>
    </group>
  )
}

/**
 * A velvet rope hanging between x = a and x = b. The curve is a catenary
 * (the shape real rope hangs in — steep near the hooks, flatter at the
 * bottom), turned into a tube. meshPhysicalMaterial's "sheen" gives fabric
 * its soft glow at grazing angles, which is what makes it read as velvet.
 * Each end gets a gold cap and a hook over the post.
 */
function Rope({ a, b, y, sag = 0.3 }) {
  const { curve, ends } = useMemo(() => {
    const k = 2.4
    const pts = Array.from({ length: 33 }, (_, i) => {
      const t = i / 32
      const u = 2 * t - 1
      const drop = 1 - (Math.cosh(k * u) - 1) / (Math.cosh(k) - 1)
      return new Vector3(a + (b - a) * t, y - 0.03 - sag * drop, 0)
    })
    const c = new CatmullRomCurve3(pts)
    const up = new Vector3(0, 1, 0)
    const end = (t, sign) => {
      const tangent = c.getTangentAt(t).multiplyScalar(sign) // pointing into the rope
      const p = c.getPointAt(t)
      return {
        cap: p.clone().addScaledVector(tangent, 0.025).toArray(),
        quat: new Quaternion().setFromUnitVectors(up, tangent).toArray(),
        hook: [p.x - sign * 0.012, y, 0],
      }
    }
    return { curve: c, ends: [end(0, 1), end(1, -1)] }
  }, [a, b, y, sag])

  return (
    <group>
      <mesh>
        <tubeGeometry args={[curve, 64, 0.024, 14, false]} />
        <meshPhysicalMaterial color="#b3121c" roughness={0.85} sheen={1} sheenRoughness={0.45} sheenColor="#ff5a5a" />
      </mesh>
      {ends.map((e, i) => (
        <group key={i}>
          <mesh position={e.cap} quaternion={e.quat}>
            <cylinderGeometry args={[0.03, 0.03, 0.06, 24]} />
            <meshStandardMaterial {...gold} />
          </mesh>
          {/* hook: a small half-ring over the post's top collar */}
          <mesh position={e.hook} rotation-y={Math.PI / 2}>
            <torusGeometry args={[0.012, 0.004, 8, 16, Math.PI]} />
            <meshStandardMaterial {...gold} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/**
 * Stanchion barrier: `posts` posts spread over `span` metres, joined by
 * ropes. Museums rope off floor objects, not glazed works on the wall.
 */
export function Stanchions({ position, rotationY = 0, span = 1.6, posts = 2 }) {
  const xs = Array.from({ length: posts }, (_, i) => -span / 2 + (span * i) / (posts - 1))
  return (
    <group position={position} rotation-y={rotationY}>
      {xs.map((x) => <Post key={x} x={x} />)}
      {xs.slice(1).map((x, i) => <Rope key={x} a={xs[i] + 0.035} b={x - 0.035} y={ROPE_Y} />)}
    </group>
  )
}

/** Four posts at the corners of a square (centred on the origin), roped on all sides. */
export function StanchionSquare({ size = 1.5 }) {
  const h = size / 2
  return (
    <group>
      {[0, 1, 2, 3].map((side) => (
        // Each side is a 2-post run, rotated 90° around the square. Corner
        // posts are shared, so only draw the first post of each run.
        <group key={side} rotation-y={(side * Math.PI) / 2}>
          <group position={[0, 0, h]}>
            <Post x={-h} />
            <Rope a={-h + 0.035} b={h - 0.035} y={ROPE_Y} />
          </group>
        </group>
      ))}
    </group>
  )
}

/** Slim ceiling track rail (picture lights notionally hang from it). */
export function TrackRail({ position, rotationY, length }) {
  return (
    <mesh position={position} rotation-y={rotationY}>
      <boxGeometry args={[length, 0.025, 0.035]} />
      <meshStandardMaterial color="#d4d0c8" metalness={0.3} roughness={0.5} />
    </mesh>
  )
}
