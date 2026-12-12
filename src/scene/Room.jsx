import { useMemo } from 'react'
import { MeshReflectorMaterial } from '@react-three/drei'
import { Shape } from 'three'
import { ROOM, DOOR } from '../lib/layout'
import Doorway from './Doorway'
import { cedarTextures, dockTextures, aoGradientTexture, withRepeat, CEDAR_TILE_METERS, DOCK_TILE_METERS } from './textures'

const BASEBOARD_H = 0.12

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
 * A wall of dark, vertical split-cedar planks (a nod to Northwest Coast plank
 * houses), optionally with an arched opening in its centre. Built as a
 * ShapeGeometry so the opening can be cut out; a shape's UVs are its
 * coordinates in metres, so the texture repeats once per CEDAR_TILE_METERS.
 * Dark walls make the warmly lit objects stand out.
 */
function Wall({ width, height, position, rotationY, opening = null }) {
  const { map, bumpMap } = cedarTextures()
  const [m, b] = useMemo(
    () => [
      withRepeat(map, 1 / CEDAR_TILE_METERS, 1 / CEDAR_TILE_METERS),
      withRepeat(bumpMap, 1 / CEDAR_TILE_METERS, 1 / CEDAR_TILE_METERS),
    ],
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
        <meshStandardMaterial map={m} bumpMap={b} bumpScale={3} roughness={0.88} />
      </mesh>
      {runs.map(({ x, len }) => (
        <group key={x} position-x={x}>
          {/* Baseboard: a dark, plain sill board where planks meet the floor */}
          <mesh position={[0, BASEBOARD_H / 2, 0.01]}>
            <boxGeometry args={[len, BASEBOARD_H, 0.02]} />
            <meshStandardMaterial color="#1e1915" roughness={0.85} />
          </mesh>
          {/* AO: wall bottom and the floor along the wall */}
          <AOStrip size={[len, 0.35]} position={[0, 0.175, 0.022]} />
          <AOStrip size={[len, 0.35]} position={[0, 0.002, 0.175]} rotation={[-Math.PI / 2, 0, Math.PI]} opacity={0.3} />
        </group>
      ))}
      {/* Shadow gap where wall meets ceiling */}
      <mesh position={[0, height - 0.01, 0.001]}>
        <planeGeometry args={[width, 0.02]} />
        <meshStandardMaterial color="#141210" />
      </mesh>
      {/* AO: wall top and both corners */}
      <AOStrip size={[width, 0.4]} position={[0, height - 0.2, 0.002]} rotation-z={Math.PI} opacity={0.25} />
      <AOStrip size={[height, 0.3]} position={[-width / 2 + 0.15, height / 2, 0.002]} rotation-z={-Math.PI / 2} opacity={0.3} />
      <AOStrip size={[height, 0.3]} position={[width / 2 - 0.15, height / 2, 0.002]} rotation-z={Math.PI / 2} opacity={0.3} />
    </group>
  )
}

// The room: four split-cedar plank walls, a weathered brown dock-plank floor
// with a faint wet sheen, and a plain flat ceiling. The ceiling itself is
// just a dark backing: the painted sea (SeaCeiling*.jsx, mounted in
// Museum.jsx) hangs a few millimetres below it and is the room's skylight.
export default function Room({ room = ROOM }) {
  const { width, depth, height } = room
  const dock = dockTextures()
  const [floorMap, floorRough, floorBump] = useMemo(() => {
    const rx = width / DOCK_TILE_METERS
    const ry = depth / DOCK_TILE_METERS
    return [withRepeat(dock.map, rx, ry), withRepeat(dock.roughnessMap, rx, ry), withRepeat(dock.bumpMap, rx, ry)]
  }, [dock, width, depth])

  // Lower reflection resolution on high-DPI / phone screens.
  const reflectorRes = typeof window !== 'undefined' && window.devicePixelRatio > 1.5 ? 512 : 1024

  return (
    <group>
      {/* Floor. MeshReflectorMaterial renders a blurred mirror image of the
          scene into the floor. Here it is kept faint and very blurred, like
          the damp sheen on dock boards: spotlights and objects leave a soft
          smear, not a mirror image. mixStrength is the reflection strength;
          blur softens it. The bump map sinks the gaps between boards. */}
      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[width, depth]} />
        <MeshReflectorMaterial
          map={floorMap}
          roughnessMap={floorRough}
          bumpMap={floorBump}
          bumpScale={2}
          roughness={1}
          metalness={0}
          blur={[500, 140]}
          resolution={reflectorRes}
          mixBlur={1}
          mixStrength={0.2}
          mixContrast={1}
          depthScale={1}
          minDepthThreshold={0.6}
          maxDepthThreshold={1.4}
          mirror={0}
        />
      </mesh>

      {/* Ceiling: a plain solid plane. A plane faces +z when made; rotating
          +90° about x turns it to face down, into the room. */}
      <mesh rotation-x={Math.PI / 2} position-y={height}>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial color="#6f7a82" emissive="#3e4a54" emissiveIntensity={0.12} roughness={1} />
      </mesh>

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
