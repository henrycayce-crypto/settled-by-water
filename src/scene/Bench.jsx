import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  BoxGeometry, CatmullRomCurve3, ExtrudeGeometry, LatheGeometry, Matrix4, Object3D,
  PlaneGeometry, Shape, SphereGeometry, TubeGeometry, Vector2, Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// A Baroque gilt bench: a deep-buttoned red velvet cushion with crystal
// buttons and a row of brass nailheads, on a gilt frame with twisted rope
// moulding and an openwork apron of carved C-scrolls, volutes and acanthus
// leaves. Everything is procedural geometry: the scrolls are tubes swept
// along spiral curves, tapering as they curl in, like carved wood.
// Sizes in metres; origin on the floor at the bench's centre; front = +z.

const L = 1.8
const D = 0.46
const SLAB = { bottom: 0.29, top: 0.325 } // gilt board under the cushion
const CUSHION = { h: 0.075, dome: 0.03, inset: 0.01 }
const Z_FRONT = D / 2 - 0.03 // plane of the carved front (and, mirrored, back) apron
const X_END = L / 2 - 0.03 // plane of the carved end aprons
const LEG = { x: L / 2 - 0.04, z: D / 2 - 0.03 }

const gilt = { color: '#d9a441', metalness: 1, roughness: 0.3 }
// meshPhysicalMaterial "sheen" is a soft glow at grazing angles — what makes fabric read as velvet.
const velvet = { color: '#6e0710', roughness: 0.82, sheen: 1, sheenRoughness: 0.35, sheenColor: '#ff4050' }
const crystal = { color: '#ffffff', metalness: 0.1, roughness: 0.04, clearcoat: 1, envMapIntensity: 3, emissive: '#ffffff', emissiveIntensity: 0.12 }

// ---------------------------------------------------------------------------
// Carving helpers (2D motif coordinates are mapped onto an apron plane)

/** Points on a spiral round (cx, cy); radius shrinks smoothly from r0 to r1. */
function spiral(cx, cy, r0, r1, a0, a1, n = 48) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    const r = r0 - (r0 - r1) * Math.pow(t, 1.5) // holds its size for the outer loop, then curls in tight
    const a = a0 + (a1 - a0) * t
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]
  })
}

/**
 * A carved scroll: a tube swept along a smooth curve through `pts`, tapering
 * from r0 to r1, with a round end and a fat "eye" where a volute curls in.
 * TubeGeometry builds rings of vertices along the curve; we then shrink each
 * ring toward its centre to make the taper.
 */
function scroll(pts, map, r0, r1, { eye = 1.7, segs = 90 } = {}) {
  const curve = new CatmullRomCurve3(pts.map(([u, v]) => map(u, v)), false, 'centripetal')
  const radial = 10
  const g = new TubeGeometry(curve, segs, 1, radial, false)
  const pos = g.attributes.position
  const c = new Vector3()
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    curve.getPointAt(t, c)
    const r = r0 + (r1 - r0) * Math.pow(t, 0.8)
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j
      pos.setXYZ(k, c.x + (pos.getX(k) - c.x) * r, c.y + (pos.getY(k) - c.y) * r, c.z + (pos.getZ(k) - c.z) * r)
    }
  }
  const start = new SphereGeometry(r0, 12, 8).translate(...curve.getPointAt(0).toArray())
  const end = new SphereGeometry(r1 * eye, 14, 10).translate(...curve.getPointAt(1).toArray())
  return [g, start, end]
}

/** Acanthus leaf outline: broad base, lobed edges, rounded tip (base centre at origin, pointing +y). */
function leafShape(w, h) {
  const s = new Shape()
  const right = [[0.34, 0], [0.5, 0.22], [0.34, 0.3], [0.48, 0.5], [0.3, 0.58], [0.36, 0.76], [0.18, 0.84]]
  s.moveTo(-0.34 * w, 0)
  s.lineTo(0.34 * w, 0)
  for (let i = 1; i < right.length; i++) {
    const [x0, y0] = right[i - 1]
    const [x1, y1] = right[i]
    s.quadraticCurveTo(((x0 + x1) / 2 + 0.07) * w, ((y0 + y1) / 2) * h, x1 * w, y1 * h)
  }
  s.quadraticCurveTo(0.1 * w, h * 1.02, 0, h)
  s.quadraticCurveTo(-0.1 * w, h * 1.02, -0.18 * w, 0.84 * h)
  for (let i = right.length - 1; i > 0; i--) {
    const [x0, y0] = right[i]
    const [x1, y1] = right[i - 1]
    s.quadraticCurveTo(-((x0 + x1) / 2 + 0.07) * w, ((y0 + y1) / 2) * h, -x1 * w, y1 * h)
  }
  return s
}

function leaf(x, y, z, w, h, rot = 0) {
  const g = new ExtrudeGeometry(leafShape(w, h), {
    depth: 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.002, bevelSegments: 2, curveSegments: 8,
  })
  g.translate(0, 0, -0.004)
  g.rotateZ(rot)
  g.translate(x, y, z)
  // midrib, so the leaf reads as carved rather than cut from sheet
  const rib = new BoxGeometry(0.006, h * 0.8, 0.008).translate(0, h * 0.42, 0.008).rotateZ(rot).translate(x, y, z)
  return [g, rib]
}

/**
 * Long front apron, drawn for the right half (x > 0) and mirrored:
 * A — a big scroll entering from the centre top and curling clockwise,
 * B — an opposing scroll coming in from the corner leg,
 * E — a small scroll rising from the centre bottom,
 * plus acanthus leaves: a central palmette, one between A and B, one on A.
 */
function frontApron() {
  const parts = []
  for (const s of [1, -1]) {
    const map = (u, v) => new Vector3(s * u, v, Z_FRONT)
    const A = [[0.04, 0.268], [0.2, 0.282], ...spiral(0.355, 0.163, 0.118, 0.028, Math.PI / 3, Math.PI / 3 - 2.3 * Math.PI, 64)]
    const B = [[0.84, 0.272], [0.74, 0.274], ...spiral(0.665, 0.163, 0.112, 0.026, (2 * Math.PI) / 3, (2 * Math.PI) / 3 + 2.3 * Math.PI, 64)]
    const E = [[0.02, 0.07], ...spiral(0.13, 0.13, 0.062, 0.017, -Math.PI / 2, -Math.PI / 2 + 1.9 * Math.PI, 40)]
    parts.push(...scroll(A, map, 0.03, 0.012, { segs: 120 }))
    parts.push(...scroll(B, map, 0.028, 0.011, { segs: 120 }))
    parts.push(...scroll(E, map, 0.017, 0.008, { segs: 70 }))
    // tall acanthus rising from the floor line between the two big scrolls
    parts.push(...leaf(s * 0.512, 0.035, Z_FRONT + 0.008, 0.085, 0.235))
    // leaf curling out of scroll A's stem
    parts.push(...leaf(s * 0.205, 0.2, Z_FRONT + 0.016, 0.055, 0.085, -s * 0.9))
  }
  parts.push(...leaf(0, 0.04, Z_FRONT + 0.012, 0.11, 0.25)) // centre palmette, floor line to frame
  parts.push(...leaf(0, 0.07, Z_FRONT + 0.018, 0.055, 0.05, Math.PI)) // pendant drop below it
  return parts
}

/** Short end apron: two scrolls meeting in a heart at the top centre, with a palmette between. */
function endApron() {
  const parts = []
  for (const s of [1, -1]) {
    const map = (u, v) => new Vector3(s * u, v, X_END)
    const S = [[0.0, 0.262], ...spiral(0.098, 0.158, 0.09, 0.022, 0.75 * Math.PI, 0.75 * Math.PI - 2.2 * Math.PI)]
    parts.push(...scroll(S, map, 0.025, 0.01, { segs: 90 }))
  }
  parts.push(...leaf(0, 0.04, X_END + 0.01, 0.07, 0.2))
  return parts
}

/** Twisted rope moulding: a tube round the frame whose radius ripples in a two-strand helix. */
function ropeMoulding(hx, hz, y, r0 = 0.011, pitch = 0.026) {
  const pts = []
  const cr = 0.025
  const corners = [[hx - cr, hz - cr, 0], [-hx + cr, hz - cr, Math.PI / 2], [-hx + cr, -hz + cr, Math.PI], [hx - cr, -hz + cr, 1.5 * Math.PI]]
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i <= 6; i++) {
      const a = a0 + (i / 6) * (Math.PI / 2)
      pts.push(new Vector3(cx + Math.cos(a) * cr, y, cz + Math.sin(a) * cr))
    }
  }
  // fill the straight runs with evenly spaced points so the curve stays straight
  const dense = []
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    const n = Math.max(1, Math.round(a.distanceTo(b) / 0.05))
    for (let k = 0; k < n; k++) dense.push(a.clone().lerp(b, k / n))
  }
  const curve = new CatmullRomCurve3(dense, true, 'centripetal')
  const total = curve.getLength()
  const twists = Math.round(total / pitch)
  pitch = total / twists // a whole number of twists, so the rope has no seam
  const segs = twists * 10
  const radial = 12
  const g = new TubeGeometry(curve, segs, 1, radial, true)
  const pos = g.attributes.position
  const c = new Vector3()
  for (let i = 0; i <= segs; i++) {
    const s = (i / segs) * total
    curve.getPointAt((i % segs) / segs, c)
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j
      const theta = (j / radial) * Math.PI * 2
      const r = r0 * (0.8 + 0.2 * Math.abs(Math.sin(theta + (2 * Math.PI * s) / pitch)))
      pos.setXYZ(k, c.x + (pos.getX(k) - c.x) * r, c.y + (pos.getY(k) - c.y) * r, c.z + (pos.getZ(k) - c.z) * r)
    }
  }
  g.computeVertexNormals()
  return g
}

/** Turned corner leg with a bun foot, and a square block under the frame. */
function leg(x, z) {
  const profile = [[0, 0], [0.03, 0], [0.042, 0.018], [0.04, 0.04], [0.027, 0.065], [0.021, 0.12],
    [0.025, 0.18], [0.033, 0.215], [0.03, 0.245], [0, 0.245]]
  const g = new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 32).translate(x, 0, z)
  const block = new BoxGeometry(0.075, 0.05, 0.075).translate(x, 0.265, z)
  return [g, block]
}

let giltCache
/** All the gilt parts merged into one geometry: one draw call per bench, built once and shared. */
function giltGeometry() {
  if (giltCache) return giltCache
  const front = mergeGeometries(frontApron().map((g) => g.index ? g.toNonIndexed() : g))
  const end = mergeGeometries(endApron().map((g) => g.index ? g.toNonIndexed() : g))
  const parts = [
    front, front.clone().rotateY(Math.PI),
    end.clone().rotateY(Math.PI / 2), end.clone().rotateY(-Math.PI / 2),
    new BoxGeometry(L + 0.02, SLAB.top - SLAB.bottom, D + 0.02).translate(0, (SLAB.top + SLAB.bottom) / 2, 0),
    new BoxGeometry(L + 0.03, 0.007, D + 0.03).translate(0, SLAB.top - 0.0035, 0), // top lip
    ropeMoulding(L / 2 + 0.006, D / 2 + 0.006, SLAB.bottom + 0.014),
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([sx, sz]) => leg(sx * LEG.x, sz * LEG.z)),
  ]
  giltCache = mergeGeometries(parts.map((g) => g.index ? g.toNonIndexed() : g))
  return giltCache
}

// ---------------------------------------------------------------------------
// Deep-buttoned cushion

const CL = L - 2 * CUSHION.inset
const CD = D - 2 * CUSHION.inset

/** Diamond tufting: three rows of buttons, the middle row offset by half a step. */
const BUTTONS = [-0.11, 0, 0.11].flatMap((z, row) => {
  const offset = row === 1 ? 0.08 : 0
  const n = row === 1 ? 9 : 10
  return Array.from({ length: n }, (_, i) => [-0.72 + offset + i * 0.16, z])
})

/** Crease lines: the diamond between buttons, plus pleats running out to the edges. */
const CREASES = (() => {
  const segs = []
  const mid = BUTTONS.filter(([, z]) => z === 0)
  for (const [x] of mid) {
    for (const dx of [-0.08, 0.08]) for (const z of [-0.11, 0.11]) segs.push([x, 0, x + dx, z])
  }
  for (const [x, z] of BUTTONS.filter(([, z]) => z !== 0)) segs.push([x, z, x, Math.sign(z) * CD / 2])
  for (const z of [-0.11, 0.11]) {
    segs.push([-0.72, z, -CL / 2, z])
    segs.push([0.72, z, CL / 2, z])
  }
  return segs
})()

function distToSeg(px, pz, [ax, az, bx, bz]) {
  const dx = bx - ax
  const dz = bz - az
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)))
  return Math.hypot(px - ax - t * dx, pz - az - t * dz)
}

/** Height of the cushion's top surface at (x, z), above the top of its sides. */
function cushionHeight(x, z) {
  const ex = 1 - Math.pow(Math.abs(x) / (CL / 2), 8)
  const ez = 1 - Math.pow(Math.abs(z) / (CD / 2), 5)
  const roll = Math.pow(Math.max(0, ex * ez), 0.35) // dome that rolls down to the edges
  let dimple = 0
  for (const [bx, bz] of BUTTONS) {
    const d2 = (x - bx) ** 2 + (z - bz) ** 2
    dimple += 0.024 * Math.exp(-d2 / (2 * 0.013 ** 2))
  }
  let crease = 0
  for (const s of CREASES) crease = Math.max(crease, 0.008 * Math.exp(-(distToSeg(x, z, s) ** 2) / (2 * 0.0045 ** 2)))
  return CUSHION.dome * roll - dimple * roll - crease * Math.min(1, roll * 2.5)
}

let cushionCache
function cushionGeometry() {
  if (cushionCache) return cushionCache
  const top = new PlaneGeometry(CL, CD, 220, 60).rotateX(-Math.PI / 2)
  const pos = top.attributes.position
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, CUSHION.h + cushionHeight(pos.getX(i), pos.getZ(i)))
  }
  top.computeVertexNormals()
  // the sides: a plain box whose top edge meets the top surface's rim exactly
  const sides = new BoxGeometry(CL, CUSHION.h, CD).translate(0, CUSHION.h / 2, 0)
  cushionCache = mergeGeometries([top.toNonIndexed(), sides.toNonIndexed()])
  return cushionCache
}

const NAILS = (() => {
  const out = []
  const y = SLAB.top + 0.011
  const step = 0.022
  for (let x = -CL / 2 + 0.01; x <= CL / 2 - 0.009; x += step) out.push([x, y, CD / 2 + 0.0015], [x, y, -CD / 2 - 0.0015])
  for (let z = -CD / 2 + 0.01; z <= CD / 2 - 0.009; z += step) out.push([CL / 2 + 0.0015, y, z], [-CL / 2 - 0.0015, y, z])
  return out
})()

const BUTTON_POINTS = BUTTONS.map(([x, z]) => [x, SLAB.top + CUSHION.h + cushionHeight(x, z) + 0.003, z])

/**
 * Many copies of one small mesh in a single draw call. An InstancedMesh
 * stores one transform matrix per copy; we set them once here.
 */
function Studs({ points, radius, children }) {
  const ref = useRef()
  useLayoutEffect(() => {
    const o = new Object3D()
    points.forEach((p, i) => {
      o.position.set(...p)
      o.updateMatrix()
      ref.current.setMatrixAt(i, o.matrix)
    })
    ref.current.instanceMatrix.needsUpdate = true
  }, [points])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, points.length]}>
      <sphereGeometry args={[radius, 10, 8]} />
      {children}
    </instancedMesh>
  )
}

export default function Bench({ position, rotationY = 0 }) {
  const gilded = useMemo(giltGeometry, [])
  const cushion = useMemo(cushionGeometry, [])
  return (
    <group position={position} rotation-y={rotationY}>
      <mesh geometry={gilded}>
        <meshStandardMaterial {...gilt} />
      </mesh>
      <mesh geometry={cushion} position-y={SLAB.top}>
        <meshPhysicalMaterial {...velvet} />
      </mesh>
      <Studs points={NAILS} radius={0.0045}>
        <meshStandardMaterial color="#c8973c" metalness={1} roughness={0.25} />
      </Studs>
      <Studs points={BUTTON_POINTS} radius={0.0075}>
        <meshPhysicalMaterial {...crystal} />
      </Studs>
    </group>
  )
}
