import { IcosahedronGeometry, Float32BufferAttribute, Color } from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { boulderStoneTextures } from './textures'

// A weathered upright boulder, like a standing stone on the shore, whose top
// has been cut flat to carry the glass case. Built procedurally: start from a
// finely divided sphere (an icosahedron) and push every vertex in or out with
// smooth random "noise", so the surface is lumpy like real rock rather than a
// perfect ball. All sizes in metres; origin on the floor at the stone's centre.

export const PEDESTAL_TOP = 1.07 // the flat top; the vitrine sits on it

const SHAPE = {
  rx: 0.42, // half-width across x at the widest (before noise)
  rz: 0.38, // half-depth across z
  cy: 0.6, // centre height of the underlying egg shape (its base is sunk below the floor)
  hy: 1.0, // half-height of the egg shape; the part above PEDESTAL_TOP is sliced off
  seed: 7,
}
// Broad flattened faces: [compass angle (radians), distance from the centre in m].
const FACES = [[0.35, 0.33], [2.55, 0.34], [4.3, 0.33]]
const TILE = 0.5 // metres per repeat of the grain texture

// --- Seeded 3D value noise --------------------------------------------------
// "Noise" is a smooth random field: nearby points get similar values, so it
// makes gentle lumps instead of spiky static. Several layers of it at
// increasing detail ("octaves") add big swells, then smaller knobs.

function hash3(x, y, z, seed) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 1442695041) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function valueNoise(x, y, z, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
  const fx = x - xi, fy = y - yi, fz = z - zi
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz)
  const lerp = (a, b, t) => a + (b - a) * t
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz, seed)
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), sx), lerp(c(0, 1, 0), c(1, 1, 0), sx), sy),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), sx), lerp(c(0, 1, 1), c(1, 1, 1), sx), sy),
    sz,
  ) * 2 - 1 // -1..1
}

function fbm(x, y, z, seed, octaves = 4) {
  let sum = 0, amp = 1, freq = 1, norm = 0
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(x * freq, y * freq, z * freq, seed + o * 17) * amp
    norm += amp
    amp *= 0.5
    freq *= 2.1
  }
  return sum / norm
}

// --- Geometry ---------------------------------------------------------------

function makeBoulder() {
  const { rx, rz, cy, hy, seed } = SHAPE
  // detail 28 ≈ 17,000 triangles: fine enough for smooth lumps and a clean cut.
  let geo = new IcosahedronGeometry(1, 28)
  geo.deleteAttribute('normal')
  geo.deleteAttribute('uv')
  // The sphere comes as separate triangles; merging shared corners lets the
  // lighting blend smoothly across them (smooth shading).
  geo = mergeVertices(geo)

  const pos = geo.attributes.position
  const colors = new Float32Array(pos.count * 3)
  const col = new Color()
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i), dy = pos.getY(i), dz = pos.getZ(i) // unit direction
    // Big swells, then smaller knobs; mostly outward-or-inward along the direction.
    // The low-frequency "big" layer is strong so the outline itself is uneven,
    // not just the surface.
    const big = fbm(dx * 0.8, dy * 0.7, dz * 0.8, seed, 3)
    const mid = fbm(dx * 2.3, dy * 2.3, dz * 2.3, seed + 57, 2)
    const small = fbm(dx * 4.5, dy * 4.5, dz * 4.5, seed + 101, 4)
    // Uneven cross-section: the radius also varies with the compass angle
    // around the stone, so a slice through it is a lopsided oval, not an ellipse.
    const ang = Math.atan2(dz, dx)
    const around = 0.09 * Math.cos(2 * (ang - 0.6)) + 0.05 * Math.cos(3 * ang + 1.9)
      + 0.08 * fbm(Math.cos(ang) * 1.2 + 3, dy * 0.9, Math.sin(ang) * 1.2, seed + 303, 2)
    let y = cy + dy * hy * (1 + big * 0.06)
    const h = Math.min(1, Math.max(0, y / PEDESTAL_TOP)) // 0 at the floor, 1 at the top
    // Ease the big lumps off near the cut so the flat top stays wide enough
    // for the case and sign; the sides below keep their full irregularity.
    const ease = 1 - 0.7 * Math.min(1, Math.max(0, (h - 0.7) / 0.3)) ** 2
    const bump = 1 + (big * 0.3 + around) * ease + mid * 0.07 + small * 0.035
    // Broader at the foot, narrower towards the top.
    const taper = 1.12 - 0.19 * h + 0.1 * (1 - h) ** 2
    // A heavy shoulder on one side (+x) at about mid-height,
    // so the two sides of the silhouette are not mirror images; the top also
    // drifts a little sideways, so the stone leans rather than standing dead upright.
    const shoulder = 1 + 0.3 * Math.max(0, dx + 0.2 * dz) * Math.sin(Math.PI * Math.min(1, h * 1.15))
    let x = dx * rx * bump * taper * shoulder + 0.06 * h * h
    let z = dz * rz * bump * taper * (1 - 0.05 * h)
    // Three broad weathered faces: wherever the rock pokes out past an
    // imaginary plane, push most of it back, which flattens that side.
    for (const [fa, lim] of FACES) {
      const nx = Math.cos(fa), nz = Math.sin(fa)
      const over = x * nx + z * nz - lim * (1.06 - 0.12 * h)
      if (over > 0) { x -= nx * over * 0.8; z -= nz * over * 0.8 }
    }
    // The saw cut: everything above the top is sliced off to a level face.
    const cut = y >= PEDESTAL_TOP
    if (cut) y = PEDESTAL_TOP
    pos.setXYZ(i, x, y, z)

    // Large-scale colour mottling stored per vertex (a colour multiplier the
    // material blends with its texture): darker, damper towards the foot,
    // a fresher, slightly paler face where the top was cut.
    const m = fbm(dx * 2.4 + 5, dy * 2.4, dz * 2.4, seed + 202, 3)
    let v = 0.88 + m * 0.55
    v *= 0.62 + 0.38 * Math.min(1, Math.max(0, (y + 0.05) / 0.45))
    if (cut) v *= 1.12
    // The 1.03 on red warms the grey slightly, so the stone sits with the
    // warm-grey timber floor instead of reading as blue-grey concrete.
    col.setRGB(v * 1.03 * (1 + m * 0.04), v, v * (1 - m * 0.03))
    colors.set([col.r, col.g, col.b], i * 3)
  }
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()

  // Texture coordinates (UVs) say where on the texture each corner samples.
  // A sphere has no natural flat layout, so we wrap the texture around the
  // sides like a label on a can, and lay it flat across the cut top.
  geo = geo.toNonIndexed()
  const p = geo.attributes.position
  const uv = new Float32Array(p.count * 2)
  const turns = 4 // whole repeats around, so the wrap has no visible join
  for (let t = 0; t < p.count; t += 3) {
    const top = [0, 1, 2].every((k) => p.getY(t + k) >= PEDESTAL_TOP - 1e-6)
    const us = []
    for (let k = 0; k < 3; k++) {
      const x = p.getX(t + k), y = p.getY(t + k), z = p.getZ(t + k)
      if (top) {
        uv[(t + k) * 2] = x / TILE
        uv[(t + k) * 2 + 1] = z / TILE
      } else {
        us.push(((Math.atan2(z, x) / (Math.PI * 2)) + 0.5) * turns)
        uv[(t + k) * 2 + 1] = y / TILE
      }
    }
    if (!top) {
      // A triangle straddling the wrap point would smear the whole texture
      // across itself; shift its low-u corners up by one full wrap.
      const wrap = Math.max(...us) - Math.min(...us) > turns / 2
      us.forEach((u, k) => { uv[(t + k) * 2] = wrap && u < turns / 2 ? u + turns : u })
    }
  }
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return geo
}

let boulderGeo // built once and shared by every pedestal
const getBoulder = () => (boulderGeo ??= makeBoulder())

export default function Pedestal() {
  const geo = getBoulder()
  const { map, bumpMap } = boulderStoneTextures() // cached: drawn once
  return (
    <mesh geometry={geo}>
      {/* vertexColors multiplies the texture by the per-vertex mottling;
          a bump map fakes fine surface relief without extra triangles */}
      <meshStandardMaterial map={map} bumpMap={bumpMap} bumpScale={2.5} vertexColors
        color="#ffffff" roughness={0.93} metalness={0} />
    </mesh>
  )
}
