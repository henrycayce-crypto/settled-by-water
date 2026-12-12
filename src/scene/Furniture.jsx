import { useMemo } from 'react'
import { CatmullRomCurve3, Color, Float32BufferAttribute, TubeGeometry, Vector3 } from 'three'
import { hempFibreTexture, weatheredWoodTexture } from './textures'

/** Gallery bench: a heavy weathered-timber shore bench with iron fittings (see Bench.jsx). */
export { default as Bench } from './Bench'

export const ROPE_Y = 0.925 // where ropes thread through the post

// ---------------------------------------------------------------------------

const POST_W = 0.085 // square timber post, 8.5 cm across
const POST_TOP = 1.0

/**
 * A squared, weathered wooden post: a heavy two-step timber base, the post
 * itself, and a low pyramid cap (cut so rain runs off, as on a pier piling).
 * The rope passes straight through a hole bored in the post at ROPE_Y.
 */
function Post({ x }) {
  const wood = weatheredWoodTexture()
  const mat = <meshStandardMaterial map={wood} color="#a8a6a2" roughness={0.92} />
  return (
    <group position-x={x}>
      {/* heavy base: a wide low block with a smaller block on top */}
      <mesh position-y={0.035}>
        <boxGeometry args={[0.3, 0.07, 0.3]} />
        {mat}
      </mesh>
      <mesh position-y={0.095}>
        <boxGeometry args={[0.17, 0.05, 0.17]} />
        {mat}
      </mesh>
      <mesh position-y={(0.12 + POST_TOP) / 2}>
        <boxGeometry args={[POST_W, POST_TOP - 0.12, POST_W]} />
        {mat}
      </mesh>
      {/* pyramid cap: a cone with only 4 sides is a pyramid; turned 45° so
          its faces line up with the square post */}
      <mesh position-y={POST_TOP + 0.022} rotation-y={Math.PI / 4}>
        <cylinderGeometry args={[0, POST_W * 0.78, 0.045, 4]} />
        {mat}
      </mesh>
      {/* a dark iron band just under the cap */}
      <mesh position-y={POST_TOP - 0.03}>
        <boxGeometry args={[POST_W + 0.006, 0.018, POST_W + 0.006]} />
        <meshStandardMaterial color="#2b2723" metalness={0.6} roughness={0.7} />
      </mesh>
    </group>
  )
}

/**
 * Three-strand twisted rope geometry. We start from a TubeGeometry (a circle
 * swept along a curve) and push each vertex in or out along its normal, so
 * the radius ripples in a helix: three bumps around the rope that rotate as
 * they travel along it. That is exactly what a laid rope's strands look like.
 * The grooves between strands are also darkened with vertex colours (a
 * colour stored on each vertex) so the twist reads even under flat light.
 */
function makeTwistedRope(curve, radius) {
  const length = curve.getLength()
  const tubular = Math.max(64, Math.round(length / 0.006))
  const radial = 24 // must be a multiple of 3 (three strands)
  const geo = new TubeGeometry(curve, tubular, radius, radial, false)
  const pos = geo.attributes.position
  const nrm = geo.attributes.normal
  const colors = new Float32Array(pos.count * 3)
  const lay = 0.11 // metres for one strand to go once around the rope
  const light = new Color('#d2c9b4') // greyed straw, so the rope reads sun-bleached, not gold
  const dark = new Color('#6b6250')
  const c = new Color()
  for (let i = 0; i <= tubular; i++) {
    const s = (i / tubular) * length
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j
      const theta = (j / radial) * Math.PI * 2
      // phase in [0,1): 0 = crest of a strand, 0.5 = the groove between two
      const phase = ((3 * theta) / (Math.PI * 2) - (3 * s) / lay) % 1
      const p = phase < 0 ? phase + 1 : phase
      const crest = Math.cos(p * Math.PI * 2) * 0.5 + 0.5 // 1 on crest, 0 in groove
      const bump = radius * (0.22 * Math.sqrt(crest) - 0.12)
      pos.setXYZ(k, pos.getX(k) + nrm.getX(k) * bump, pos.getY(k) + nrm.getY(k) * bump, pos.getZ(k) + nrm.getZ(k) * bump)
      c.copy(dark).lerp(light, 0.35 + 0.65 * Math.sqrt(crest))
      colors.set([c.r, c.g, c.b], k * 3)
    }
  }
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return geo
}

/**
 * A thick hemp rope hanging between x = a and x = b (both at post centres,
 * so each end disappears into its post). The curve is a catenary — the
 * shape real rope hangs in, steep near the posts and flatter at the bottom.
 * A short band of dark twine "whipping" binds the rope where it enters each post.
 */
function Rope({ a, b, y, sag = 0.16 }) {
  const { geometry, whips } = useMemo(() => {
    const k = 2.4
    const pts = Array.from({ length: 33 }, (_, i) => {
      const t = i / 32
      const u = 2 * t - 1
      const drop = 1 - (Math.cosh(k * u) - 1) / (Math.cosh(k) - 1)
      return new Vector3(a + (b - a) * t, y - sag * drop, 0)
    })
    const curve = new CatmullRomCurve3(pts)
    const len = curve.getLength()
    const off = (POST_W / 2 + 0.03) / len // just outside the post face
    const whip = (t) => {
      const p = curve.getPointAt(t)
      const tan = curve.getTangentAt(t)
      return { pos: p.toArray(), rotZ: Math.atan2(tan.y, tan.x) - Math.PI / 2 }
    }
    return { geometry: makeTwistedRope(curve, 0.026), whips: [whip(off), whip(1 - off)] }
  }, [a, b, y, sag])

  const fibre = useMemo(() => {
    const t = hempFibreTexture().clone()
    t.repeat.set(Math.max(1, Math.round(Math.abs(b - a) / 0.05)), 2)
    t.needsUpdate = true
    return t
  }, [a, b])

  return (
    <group>
      <mesh geometry={geometry}>
        {/* vertexColors multiplies the fibre texture by the strand shading */}
        <meshStandardMaterial map={fibre} vertexColors roughness={0.95} />
      </mesh>
      {whips.map((w, i) => (
        <mesh key={i} position={w.pos} rotation-z={w.rotZ}>
          <cylinderGeometry args={[0.03, 0.03, 0.035, 20]} />
          <meshStandardMaterial color="#4a3c2a" roughness={0.95} />
        </mesh>
      ))}
    </group>
  )
}

/**
 * Rope barrier: `posts` wooden posts spread over `span` metres, joined by
 * hemp ropes. Museums rope off floor objects, not glazed works on the wall.
 */
export function Stanchions({ position, rotationY = 0, span = 1.6, posts = 2 }) {
  const xs = Array.from({ length: posts }, (_, i) => -span / 2 + (span * i) / (posts - 1))
  return (
    <group position={position} rotation-y={rotationY}>
      {xs.map((x) => <Post key={x} x={x} />)}
      {xs.slice(1).map((x, i) => <Rope key={x} a={xs[i]} b={x} y={ROPE_Y} />)}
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
            <Rope a={-h} b={h} y={ROPE_Y} />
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
