import { useMemo } from 'react'
import { BoxGeometry, Color, CylinderGeometry, Float32BufferAttribute } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { weatheredWoodTexture, weatheredBoardTexture } from './textures'

// A heavy shore bench, like the plank seats on a fish pier: three thick
// weathered boards (with gaps between them) resting on two squared-timber
// trestles, tied by a low stretcher rail and held with dark iron bolts and
// straps. Same weathered timber as the rope-barrier posts, so the room reads
// as one set of furniture.
// Sizes in metres; origin on the floor at the bench's centre; front = +z.

const L = 1.8 // overall length (same footprint as before)
const D = 0.46 // overall depth
const SEAT_TOP = 0.42 // sitting height
const BOARD_T = 0.065 // board thickness
const GAP = 0.012 // gap between seat boards
const BOARD_W = (D - 2 * GAP) / 3
const SEAT_BOTTOM = SEAT_TOP - BOARD_T

const TRESTLE_X = L / 2 - 0.24 // trestles sit in from the ends, so the seat overhangs
const CAP = { w: 0.1, h: 0.08, d: D - 0.02 } // cross beam under the seat
const SILL = { w: 0.12, h: 0.06, d: D - 0.04 } // foot beam on the floor
const LEG = { w: 0.09, z: 0.13 } // square legs, two per trestle
const STRETCHER = { y: 0.15, h: 0.08, d: 0.07 } // long rail between the trestles

const IRON = { color: '#2a2622', metalness: 0.55, roughness: 0.75 }

// ---------------------------------------------------------------------------
// Geometry helpers. Each piece is one small box; they're merged into a single
// geometry per material, so a whole bench costs three draw calls.

/**
 * A timber box with slightly rounded edges (real sawn wood never has razor
 * edges, and the rounding catches a thin highlight). `tint` is stored as a
 * vertex colour (a colour per vertex that multiplies the texture), so each
 * board can be a slightly different grey without needing its own material.
 */
function timber(w, h, d, x, y, z, tint) {
  const g = new RoundedBoxGeometry(w, h, d, 2, 0.006).toNonIndexed()
  g.translate(x, y, z)
  const c = new Color(tint)
  const colors = new Float32Array(g.attributes.position.count * 3)
  for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i)
  g.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return g
}

let cache
function benchGeometry() {
  if (cache) return cache

  // Seat: three boards running the length of the bench. Slightly different
  // lengths, heights and tints, as if cut and laid by hand.
  const boards = [
    [-1, 0.006, 0.0, '#c9c6c0'],
    [0, -0.004, -0.0015, '#b8b4ad'],
    [1, 0.0, 0.001, '#d2cec7'],
  ].map(([i, dl, dy, tint]) =>
    timber(L + dl, BOARD_T, BOARD_W, dl / 2, SEAT_TOP - BOARD_T / 2 + dy, i * (BOARD_W + GAP), tint))

  // Frame: two trestles (cap beam, two legs, foot sill, cross-rail) and a
  // stretcher running between the cross-rails.
  const frame = []
  for (const sx of [-1, 1]) {
    const x = sx * TRESTLE_X
    frame.push(timber(CAP.w, CAP.h, CAP.d, x, SEAT_BOTTOM - CAP.h / 2, 0, '#bdb9b2'))
    frame.push(timber(SILL.w, SILL.h, SILL.d, x, SILL.h / 2, 0, '#a9a59e'))
    const legH = SEAT_BOTTOM - CAP.h - SILL.h
    for (const sz of [-1, 1]) {
      frame.push(timber(LEG.w, legH + 0.004, LEG.w, x, SILL.h + legH / 2, sz * LEG.z, '#c4c0b9'))
    }
    // cross-rail joining the two legs, which the stretcher below is tenoned into
    frame.push(timber(LEG.w * 0.8, STRETCHER.h, 2 * LEG.z, x, STRETCHER.y, 0, '#b8b4ad'))
  }
  frame.push(timber(2 * TRESTLE_X + LEG.w, STRETCHER.h, STRETCHER.d, 0, STRETCHER.y, 0, '#b3afa8'))

  // Iron: square-headed bolts through each board into the trestle caps, a
  // flat strap on each end of the cap beams, and a washer plate where the
  // stretcher's ends pass through the trestle cross-rails.
  const iron = []
  for (const sx of [-1, 1]) {
    const x = sx * TRESTLE_X
    for (const i of [-1, 0, 1]) {
      // A cylinder with 4 sides is a square prism: a forged square bolt head.
      iron.push(new CylinderGeometry(0.011, 0.012, 0.006, 4).rotateY(Math.PI / 4)
        .translate(x, SEAT_TOP + 0.003, i * (BOARD_W + GAP)))
    }
    for (const sz of [-1, 1]) {
      // flat strap across the end face of the cap beam
      iron.push(new BoxGeometry(0.05, CAP.h + 0.002, 0.006).translate(x, SEAT_BOTTOM - (CAP.h + 0.002) / 2, sz * (CAP.d / 2 + 0.003)))
    }
    // washer plate and nut on the stretcher's end, just proud of the cross-rail
    iron.push(new BoxGeometry(0.006, 0.06, 0.06).translate(x + sx * (LEG.w / 2 + 0.003), STRETCHER.y, 0))
    iron.push(new CylinderGeometry(0.009, 0.009, 0.012, 6).rotateZ(Math.PI / 2)
      .translate(x + sx * (LEG.w / 2 + 0.009), STRETCHER.y, 0))
  }

  const merge = (parts) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))
  cache = { boards: merge(boards), frame: merge(frame), iron: merge(iron) }
  return cache
}

export default function Bench({ position, rotationY = 0 }) {
  const geo = useMemo(benchGeometry, [])
  // The board texture is the weathered-wood one turned 90°, so its grain runs
  // along the boards; the upright frame uses it as is (grain runs up the legs).
  const boardMap = weatheredBoardTexture()
  const frameMap = weatheredWoodTexture()
  return (
    <group position={position} rotation-y={rotationY}>
      <mesh geometry={geo.boards}>
        <meshStandardMaterial map={boardMap} vertexColors roughness={0.9} />
      </mesh>
      <mesh geometry={geo.frame}>
        <meshStandardMaterial map={frameMap} vertexColors roughness={0.92} />
      </mesh>
      <mesh geometry={geo.iron}>
        <meshStandardMaterial {...IRON} />
      </mesh>
    </group>
  )
}
