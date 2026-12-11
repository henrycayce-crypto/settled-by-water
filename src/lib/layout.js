// Room geometry and object placement. Units are metres (1 three.js unit = 1 m).
//
// Coordinate system: x = left/right, y = up, z = depth. The room is centred
// on x = 0. The doorway is in the wall at z = -depth/2; a visitor spawns just
// inside it looking toward +z, so their left is +x and their right is -x.

export const EYE_HEIGHT = 1.6
export const OBJECT_CENTER_HEIGHT = 1.5 // museum hang line: 1.45–1.52 m
export const ROOM = { width: 12, depth: 9, height: 4 }

/** The arched doorway in the centre of the door wall (half-width, spring line height). */
export const DOOR = { halfWidth: 0.9, spring: 2.2 }

const WALL_MARGIN = 1.2 // keep objects this far from corners
const FRAME_ALLOWANCE = 0.3 // mat + molding added to widthMeters
const GAP_MIN = 1.2 // preferred clear space between frame edges
const GAP_FLOOR = 0.5 // squeeze down to this before overflowing
const GAP_MAX = 2.0
const WALL_INSET = 0.002 // object groups sit just off the wall surface

/**
 * Object labels: a card on the wall beside each picture (on the side the
 * visitor reaches first), or on a stand beside a platform. Sizes in metres;
 * centreY is the card's centre height.
 */
export const LABEL = { w: 0.46, h: 0.58, gap: 0.14, centreY: 1.42 }
const LABEL_SPAN = LABEL.w + LABEL.gap
const STAND_LABEL_Y = 1.25 // card centre on a platform stand

/**
 * The hanging walls, in visiting order: a counterclockwise walk (seen from
 * above) starting at the doorway. Wall names are as a visitor sees them on
 * entering:
 *   door-right – the doorway's wall, right of the door as you enter (behind
 *                you), run from the door to the corner
 *   right      – the right-hand wall, run from the door end to the far end
 *   left       – the left-hand wall, run from the far end back to the door end
 *   door-left  – the doorway's wall, left of the door, run from the corner
 *                back to the door (the walk ends beside the exit)
 * (The far wall holds the projection.) For each: its length, a function
 * mapping distance-along-wall to floor (x, z), the rotation that faces into
 * the room, and the inward normal.
 */
export function hangingWalls(room = ROOM) {
  const hw = room.width / 2
  const hd = room.depth / 2
  return [
    { id: 'door-right', length: hw - DOOR.halfWidth, at: (t) => [-DOOR.halfWidth - t, -hd + WALL_INSET], rotationY: 0, normal: [0, 1] },
    { id: 'right', length: room.depth, at: (t) => [-hw + WALL_INSET, -hd + t], rotationY: Math.PI / 2, normal: [1, 0] },
    { id: 'left', length: room.depth, at: (t) => [hw - WALL_INSET, hd - t], rotationY: -Math.PI / 2, normal: [-1, 0] },
    { id: 'door-left', length: hw - DOOR.halfWidth, at: (t) => [hw - t, -hd + WALL_INSET], rotationY: 0, normal: [0, 1] },
  ]
}

/** Split n objects across the [right, left] walls; the right wall takes the odd one. */
function allocate(n) {
  return [Math.ceil(n / 2), Math.floor(n / 2)]
}

/**
 * Hang wall objects on the wall named by their optional "wall"
 * ("door-right", "right", "left" or "door-left"); objects without one fill
 * the right then left walls, as evenly as possible. Plinth objects
 * go on pedestals down the middle. Each wall's group is centred on the wall
 * with even gaps between frames.
 * Returns [{ id, wall, position: [x,y,z], rotationY }] in object order.
 */
export function layoutObjects(objects, room = ROOM) {
  const placed = new Map([...layoutWallObjects(objects.filter((o) => o.display !== 'plinth'), room),
    ...layoutPlinths(objects.filter((o) => o.display === 'plinth'))].map((p) => [p.id, p]))
  return objects.map((o) => placed.get(o.id))
}

const PLINTH_SPACING = 2.6 // between plinth centres
const PLINTH_Z = -0.3 // centre line, slightly toward the door wall
const PLATFORM_LOOK_Y = 1.2 // just above the pedestal top (1.07 m), where the case sits
const PLATFORM_VIEW_WIDTH = 2.7 // the stanchion square (1.5 m) plus the label stand
const STAND_OFFSET = [-1.15, -0.55] // label stand, from the pedestal centre (x, z): visitor's right, toward the door

/**
 * Plinth objects stand on pedestals down the middle of the room, in order
 * from left to right, facing the entrance.
 */
function layoutPlinths(objects) {
  return objects.map((obj, i) => {
    const x = (i - (objects.length - 1) / 2) * PLINTH_SPACING
    return {
      id: obj.id,
      wall: null,
      position: [x, 0, PLINTH_Z],
      rotationY: 0,
      // the label stand faces the doorway side, where visitors approach
      label: { position: [x + STAND_OFFSET[0], STAND_LABEL_Y, PLINTH_Z + STAND_OFFSET[1]], rotationY: Math.PI, stand: true },
    }
  })
}

function layoutWallObjects(objects, room) {
  const walls = hangingWalls(room)
  // Objects with a "wall" in the JSON go on that wall; the rest fill the
  // right and left walls so both end up as even as possible. The door-wall
  // stretches only take objects pinned to them. Within a wall, JSON order is kept.
  const free = objects.filter((o) => !o.wall)
  const pinned = ['right', 'left'].map((id) => objects.filter((o) => o.wall === id).length)
  const sideTotal = free.length + pinned[0] + pinned[1]
  const rightTarget = allocate(sideTotal)[0]
  const rightFree = Math.min(free.length, Math.max(0, rightTarget - pinned[0], free.length - Math.max(0, sideTotal - rightTarget - pinned[1])))
  const auto = { right: new Set(free.slice(0, rightFree)), left: new Set(free.slice(rightFree)) }
  const groups = walls.map((wall) => objects.filter((o) => o.wall === wall.id || auto[wall.id]?.has(o)))
  const result = []

  walls.forEach((wall, wi) => {
    const group = groups[wi]
    if (!group.length) return

    // each object takes its framed width plus its label card and the gap between
    const widths = group.map((o) => o.widthMeters + FRAME_ALLOWANCE + LABEL_SPAN)
    const sum = widths.reduce((a, b) => a + b, 0)
    const available = wall.length - 2 * WALL_MARGIN
    // Even spacing, clamped to the preferred range; if the wall is too full
    // for that, squeeze the gaps (never below GAP_FLOOR).
    let gap = Math.min(GAP_MAX, Math.max(GAP_MIN, (available - sum) / (group.length + 1)))
    if (sum + gap * (group.length - 1) > available) {
      gap = Math.max(GAP_FLOOR, (available - sum) / Math.max(1, group.length - 1))
    }
    const span = sum + gap * (group.length - 1)

    let t = (wall.length - span) / 2
    group.forEach((obj, i) => {
      // The label comes first along the wall (lower t). Every wall runs so
      // that this is the picture's right-hand side as you face it.
      const [lx, lz] = wall.at(t + LABEL.w / 2)
      const [x, z] = wall.at(t + LABEL_SPAN + (widths[i] - LABEL_SPAN) / 2)
      const [vx, vz] = wall.at(t + widths[i] / 2) // centre of picture + label
      result.push({
        id: obj.id, wall: wall.id, position: [x, OBJECT_CENTER_HEIGHT, z], rotationY: wall.rotationY,
        label: { position: [lx, LABEL.centreY, lz], rotationY: wall.rotationY },
        viewCentre: [vx, OBJECT_CENTER_HEIGHT, vz], viewWidth: widths[i],
      })
      t += widths[i] + gap
    })
  })
  return result
}

/** Ceiling track rails, 1 m out from every wall that has objects. */
export function layoutRails(placements, room = ROOM) {
  return hangingWalls(room)
    .filter((w) => placements.some((p) => p.wall === w.id))
    .map((w) => {
      const [x, z] = w.at(w.length / 2)
      return {
        wall: w.id,
        position: [x + w.normal[0] * 1.0, room.height - 0.015, z + w.normal[1] * 1.0],
        rotationY: w.rotationY,
        length: w.length - 1.0,
      }
    })
}

const PLATFORM_HALF = 0.75 // half the stanchion square round the centre pedestal (PlinthObject size 1.5)
const BENCH_BIAS = 0.42 // 0.5 = midway between platform and wall; smaller = nearer the platform

/**
 * Two benches running parallel to the side walls, one each side of the
 * centre platform, level with it. Each sits between the platform's barrier
 * and the wall displays, a little nearer the platform, so a seated visitor
 * can take in the centrepiece (or turn to the wall). The bench is symmetric
 * front-to-back, so either seating side works.
 */
export function layoutBenches(room = ROOM) {
  const hw = room.width / 2
  const x = PLATFORM_HALF + (hw - PLATFORM_HALF) * BENCH_BIAS
  return [-1, 1].map((side) => ({
    key: side,
    position: [side * x, 0, PLINTH_Z],
    rotationY: Math.PI / 2, // long axis along z, parallel to the side walls
  }))
}

// ---------------------------------------------------------------------------
// Viewing stops: where the camera stands to look at each wall picture.

/** The starting view: just inside the doorway, looking into the room. */
export const OVERVIEW = { position: [0, EYE_HEIGHT, -ROOM.depth / 2 + 0.7], target: [0, 1.5, 0] }

/** The projection screen on the far wall (metres; 16:9). Projection.jsx draws it. */
export const SCREEN = { w: 4.8, h: 2.7, centreY: 2.25, border: 0.06 }

/** The stop for watching the video: facing the screen, far enough back to fit it. */
export const VIDEO_STOP = {
  id: 'video',
  video: true,
  target: [0, SCREEN.centreY, ROOM.depth / 2],
  normal: [0, -1],
  width: SCREEN.w + SCREEN.border * 2,
}

/**
 * One stop per object, in object order. A wall stop records the centre of
 * the picture and its label, the wall's inward direction and the framed width; the camera rig
 * works out the standing distance from the screen's shape. A platform stop
 * stands on the doorway side of the pedestal, looking at the case.
 */
export function layoutStops(objects, placements, room = ROOM) {
  const normals = Object.fromEntries(hangingWalls(room).map((w) => [w.id, w.normal]))
  return objects.flatMap((obj, i) => {
    const p = placements[i]
    if (!p) return []
    if (!p.wall) {
      const [x, , z] = p.position
      return [{ id: obj.id, target: [x + STAND_OFFSET[0] / 2, PLATFORM_LOOK_Y, z], normal: [0, -1], width: PLATFORM_VIEW_WIDTH }]
    }
    return [{ id: obj.id, target: p.viewCentre, normal: normals[p.wall], width: p.viewWidth }]
  })
}

/**
 * Where the camera stands to read an object's label up close: the card's
 * centre and the direction it faces (its local +z turned by rotationY).
 */
export function labelView(placement) {
  const { position, rotationY } = placement.label
  return { target: position, normal: [Math.sin(rotationY), Math.cos(rotationY)] }
}
