import { useMemo } from 'react'
import { MeshReflectorMaterial } from '@react-three/drei'
import { Shape, Path } from 'three'
import { ROOM, DOOR } from '../lib/layout'
import Doorway from './Doorway'
import { brickTextures, woodTextures, aoGradientTexture, withRepeat, WOOD_TILE_METERS } from './textures'

const BRICK_TILE = 2 // metres covered by one brick texture tile
const BASEBOARD_H = 0.12

// Laylights: recessed ceiling light panels. Centres match the Lightformers in Museum.jsx.
const PANEL = { w: 2.4, d: 1.4, recess: 0.15 }
const panelCentres = (room) =>
  [-1, 1].flatMap((sx) => [-1, 1].map((sz) => [sx * room.width * 0.2, sz * room.depth * 0.2]))

/**
 * Fake ambient occlusion: a black strip that fades out, laid along a crease
 * (wall/floor, wall/ceiling, corners). Real AO is expensive; this costs
 * almost nothing and stops the room looking like a box of flat planes.
 */
function AOStrip({ size, opacity = 0.35, ...props }) {
  return (
    <mesh {...props}>
      <planeGeometry args={size} />
      <meshBasicMaterial color="#000" alphaMap={aoGradientTexture()} transparent opacity={opacity}
        depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-2} />
    </mesh>
  )
}

/**
 * A painted-brick wall, optionally with an arched opening in its centre.
 * Built as a ShapeGeometry so the opening can be cut out; a shape's UVs are
 * its coordinates in metres, so the texture repeats once per BRICK_TILE.
 */
function Wall({ width, height, position, rotationY, opening = null }) {
  const { map, bumpMap } = brickTextures()
  const [m, b] = useMemo(
    () => [withRepeat(map, 1 / BRICK_TILE, 1 / BRICK_TILE), withRepeat(bumpMap, 1 / BRICK_TILE, 1 / BRICK_TILE)],
    [map, bumpMap],
  )
  const shape = useMemo(() => {
    const s = new Shape()
    s.moveTo(-width / 2, 0)
    if (opening) {
      const r = opening.halfWidth
      s.lineTo(-r, 0)
      s.lineTo(-r, opening.spring)
      s.absarc(0, opening.spring, r, Math.PI, 0, true)
      s.lineTo(r, 0)
    }
    s.lineTo(width / 2, 0)
    s.lineTo(width / 2, height)
    s.lineTo(-width / 2, height)
    s.closePath()
    return s
  }, [width, height, opening])

  // Runs along the bottom of the wall: split in two around an opening.
  const r = opening?.halfWidth ?? 0
  const runs = opening
    ? [[-width / 2, -r], [r, width / 2]].map(([a, b]) => ({ x: (a + b) / 2, len: b - a }))
    : [{ x: 0, len: width }]

  return (
    <group position={position} rotation-y={rotationY}>
      <mesh>
        <shapeGeometry args={[shape, 32]} />
        <meshStandardMaterial map={m} bumpMap={b} bumpScale={1.5} roughness={0.92} />
      </mesh>
      {runs.map(({ x, len }) => (
        <group key={x} position-x={x}>
          {/* Baseboard */}
          <mesh position={[0, BASEBOARD_H / 2, 0.01]}>
            <boxGeometry args={[len, BASEBOARD_H, 0.02]} />
            <meshStandardMaterial color="#ebe9e4" roughness={0.6} />
          </mesh>
          {/* AO: wall bottom and the floor along the wall */}
          <AOStrip size={[len, 0.35]} position={[0, 0.175, 0.022]} />
          <AOStrip size={[len, 0.35]} position={[0, 0.002, 0.175]} rotation={[-Math.PI / 2, 0, Math.PI]} opacity={0.3} />
        </group>
      ))}
      {/* Shadow gap where wall meets ceiling */}
      <mesh position={[0, height - 0.01, 0.001]}>
        <planeGeometry args={[width, 0.02]} />
        <meshStandardMaterial color="#9a958d" />
      </mesh>
      {/* AO: wall top and both corners */}
      <AOStrip size={[width, 0.4]} position={[0, height - 0.2, 0.002]} rotation-z={Math.PI} opacity={0.25} />
      <AOStrip size={[height, 0.3]} position={[-width / 2 + 0.15, height / 2, 0.002]} rotation-z={-Math.PI / 2} opacity={0.3} />
      <AOStrip size={[height, 0.3]} position={[width / 2 - 0.15, height / 2, 0.002]} rotation-z={Math.PI / 2} opacity={0.3} />
    </group>
  )
}

/** A recessed laylight: coffer sides, a glowing diffuser and a mullion grid. */
function Laylight({ x, z, height }) {
  const { w, d, recess } = PANEL
  const top = height + recess
  const side = { color: '#e9e6e0', roughness: 0.9 }
  return (
    <group position={[x, 0, z]}>
      {/* coffer sides */}
      {[-1, 1].map((s) => (
        <mesh key={`x${s}`} position={[s * w / 2, height + recess / 2, 0]}>
          <boxGeometry args={[0.01, recess, d]} />
          <meshStandardMaterial {...side} />
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={`z${s}`} position={[0, height + recess / 2, s * d / 2]}>
          <boxGeometry args={[w, recess, 0.01]} />
          <meshStandardMaterial {...side} />
        </mesh>
      ))}
      {/* diffuser */}
      <mesh rotation-x={Math.PI / 2} position-y={top}>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color="#f6f2ea" emissive="#fff8ee" emissiveIntensity={1.3} />
      </mesh>
      {/* mullions: 4 × 3 panes */}
      {[1, 2, 3].map((i) => (
        <mesh key={`mx${i}`} position={[-w / 2 + (w * i) / 4, top - 0.025, 0]}>
          <boxGeometry args={[0.035, 0.05, d]} />
          <meshStandardMaterial color="#d6d1c8" />
        </mesh>
      ))}
      {[1, 2].map((i) => (
        <mesh key={`mz${i}`} position={[0, top - 0.025, -d / 2 + (d * i) / 3]}>
          <boxGeometry args={[w, 0.05, 0.035]} />
          <meshStandardMaterial color="#d6d1c8" />
        </mesh>
      ))}
    </group>
  )
}

// The room: four painted-brick walls, an oiled-oak floor with a soft
// reflection, and a ceiling with recessed laylights.
export default function Room({ room = ROOM }) {
  const { width, depth, height } = room
  const wood = woodTextures()
  const [floorMap, floorRough] = useMemo(
    () => [
      withRepeat(wood.map, width / WOOD_TILE_METERS, depth / WOOD_TILE_METERS),
      withRepeat(wood.roughnessMap, width / WOOD_TILE_METERS, depth / WOOD_TILE_METERS),
    ],
    [wood, width, depth],
  )

  // Ceiling = a flat shape with rectangular holes where the laylights sit.
  const ceilingShape = useMemo(() => {
    const s = new Shape()
    s.moveTo(-width / 2, -depth / 2)
    s.lineTo(width / 2, -depth / 2)
    s.lineTo(width / 2, depth / 2)
    s.lineTo(-width / 2, depth / 2)
    s.closePath()
    for (const [x, z] of panelCentres(room)) {
      const h = new Path()
      h.moveTo(x - PANEL.w / 2, z - PANEL.d / 2)
      h.lineTo(x - PANEL.w / 2, z + PANEL.d / 2)
      h.lineTo(x + PANEL.w / 2, z + PANEL.d / 2)
      h.lineTo(x + PANEL.w / 2, z - PANEL.d / 2)
      h.closePath()
      s.holes.push(h)
    }
    return s
  }, [room, width, depth])

  // Lower reflection resolution on high-DPI / phone screens.
  const reflectorRes = typeof window !== 'undefined' && window.devicePixelRatio > 1.5 ? 512 : 1024

  return (
    <group>
      {/* Floor. MeshReflectorMaterial renders a blurred mirror image of the
          scene into the floor — the soft sheen of oiled wood. mixStrength is
          the reflection strength; blur softens it. */}
      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[width, depth]} />
        <MeshReflectorMaterial
          map={floorMap}
          roughnessMap={floorRough}
          roughness={1}
          metalness={0}
          blur={[300, 80]}
          resolution={reflectorRes}
          mixBlur={0.8}
          mixStrength={0.45}
          mixContrast={1}
          depthScale={1}
          minDepthThreshold={0.6}
          maxDepthThreshold={1.4}
          mirror={0}
        />
      </mesh>

      {/* Ceiling (ShapeGeometry is flat in x/y; rotating +90° about x makes it
          face down with shape-y mapped to world z). */}
      <mesh rotation-x={Math.PI / 2} position-y={height}>
        <shapeGeometry args={[ceilingShape]} />
        <meshStandardMaterial color="#f4f3ef" emissive="#f4f3ef" emissiveIntensity={0.4} roughness={1} />
      </mesh>
      {panelCentres(room).map(([x, z]) => <Laylight key={`${x},${z}`} x={x} z={z} height={height} />)}

      <Wall width={width} height={height} position={[0, 0, -depth / 2]} rotationY={0} opening={DOOR} />
      <group position-z={-depth / 2}>
        <Doorway />
      </group>
      <Wall width={width} height={height} position={[0, 0, depth / 2]} rotationY={Math.PI} />
      <Wall width={depth} height={height} position={[-width / 2, 0, 0]} rotationY={Math.PI / 2} />
      <Wall width={depth} height={height} position={[width / 2, 0, 0]} rotationY={-Math.PI / 2} />
    </group>
  )
}
