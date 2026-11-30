import { useMemo } from 'react'
import { RoundedBox, useTexture } from '@react-three/drei'
import { Shape, Path, ExtrudeGeometry, ShapeGeometry, SRGBColorSpace, AdditiveBlending } from 'three'
import { assetUrl } from '../content/loadContent'
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js'
import { softShadowTexture, glowTexture } from './textures'

// RectAreaLight needs some lookup tables loaded into the renderer once.
RectAreaLightUniformsLib.init()

// All sizes in metres. Local z = 0 is the wall surface; +z points into the room.
const MAT = 0.08 // mat margin (bottom margin is 1.2× — the traditional "weighted" mat)
const CORE = 0.004 // bright bevelled core visible around the mat window
const LIP_W = 0.012 // inner gilded lip
const MOLDING_W = 0.055 // main frame face width
const PLAQUE = { w: 0.2, h: 0.13, d: 0.006, centreY: 1.35 } // label centre at 1.35 m world

const gold = { color: '#e6c27a', metalness: 1, roughness: 0.3 }
const goldDark = { color: '#b8924a', metalness: 1, roughness: 0.4 }
const brass = { color: '#b8955a', metalness: 1, roughness: 0.35 }

/** Rectangle outline (centred) — used for shapes and holes. */
function rect(target, w, h) {
  target.moveTo(-w / 2, -h / 2)
  target.lineTo(w / 2, -h / 2)
  target.lineTo(w / 2, h / 2)
  target.lineTo(-w / 2, h / 2)
  target.closePath()
  return target
}
const ring = (outerW, outerH, innerW, innerH) => {
  const s = rect(new Shape(), outerW, outerH)
  s.holes.push(rect(new Path(), innerW, innerH))
  return s
}

/**
 * A picture-frame molding as ONE mesh: a rectangle with a rectangular hole,
 * extruded with a rounded bevel. That gives mitred corners and a curved
 * profile that catches highlights — flat boxes look like painted plastic.
 * (The bevel grows the outline by `bevel`, so we start that much smaller.)
 */
function useMolding(innerW, innerH, face, depth, bevel) {
  return useMemo(() => {
    const shape = ring(innerW + face * 2 - bevel * 2, innerH + face * 2 - bevel * 2, innerW + bevel * 2, innerH + bevel * 2)
    const g = new ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevel * 1.1,
      bevelSize: bevel,
      bevelSegments: 4,
      curveSegments: 1,
    })
    g.translate(0, 0, bevel * 1.1) // back face flush with z = 0
    return g
  }, [innerW, innerH, face, depth, bevel])
}

/** Soft fake drop shadow on the wall behind something. */
function DropShadow({ w, h, y = 0, opacity = 0.4 }) {
  return (
    <mesh position={[0, y, 0.001]}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial color="#000" alphaMap={softShadowTexture()} transparent opacity={opacity}
        depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-2} />
    </mesh>
  )
}

/**
 * Picture light: a brass bar light — a long rectangular hood on two arms,
 * with a glowing strip underneath, like the classic museum picture light.
 * The real light is a RectAreaLight: a light that glows from a flat
 * rectangle rather than a point, so instead of a spotlight's round pool it
 * throws a soft rectangular wash. It hangs ~0.9 m out, slightly above the
 * picture, sized a little larger than the frame and turned to face it.
 * A soft glow plane under the bar adds the bar's own wash on the frame top.
 */
function PictureLight({ frameTopY, outerW, outerH, realLight }) {
  const armY = frameTopY + 0.13
  const reach = 0.2
  const barL = Math.min(0.9, Math.max(0.35, outerW * 0.7))
  const armX = barL * 0.32
  const tilt = 0.55 // radians: turns the lit underside toward the picture
  return (
    <group>
      <DropShadow w={barL + 0.1} h={0.12} y={armY - 0.03} opacity={0.22} />
      {[-armX, armX].map((x) => (
        <group key={x}>
          {/* wall plate */}
          <mesh position={[x, armY, 0.006]}>
            <boxGeometry args={[0.045, 0.07, 0.012]} />
            <meshStandardMaterial {...brass} />
          </mesh>
          {/* arm, reaching out from the wall */}
          <mesh position={[x, armY, reach / 2]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.006, 0.006, reach, 8]} />
            <meshStandardMaterial {...brass} />
          </mesh>
        </group>
      ))}
      {/* the hood: a rounded brass bar, its underside tilted toward the picture */}
      <group position={[0, armY, reach]} rotation-x={tilt}>
        <RoundedBox args={[barL, 0.035, 0.075]} radius={0.012} smoothness={3}>
          <meshStandardMaterial {...gold} />
        </RoundedBox>
        {/* end caps */}
        {[-1, 1].map((sx) => (
          <mesh key={sx} position-x={sx * (barL / 2 + 0.004)} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.022, 0.022, 0.01, 20]} />
            <meshStandardMaterial {...goldDark} />
          </mesh>
        ))}
        {/* the glowing strip on the underside */}
        <mesh position-y={-0.0181} rotation-x={Math.PI / 2}>
          <planeGeometry args={[barL - 0.03, 0.04]} />
          <meshBasicMaterial color="#fff3dc" toneMapped={false} />
        </mesh>
      </group>
      {/* linear wash the bar throws onto the wall and frame top */}
      <mesh position={[0, frameTopY - 0.02, 0.025]}>
        <planeGeometry args={[barL * 1.6, 0.5]} />
        <meshBasicMaterial color="#ffe6c4" alphaMap={glowTexture()} transparent opacity={0.28}
          blending={AdditiveBlending} depthWrite={false} />
      </mesh>

      {/* The light pool: a soft-edged rectangle of added light on the wall
          (softShadowTexture is a blurred rectangle, used here as a mask). */}
      <mesh position={[0, -0.05, 0.0015]}>
        <planeGeometry args={[outerW * 1.75, outerH * 1.75]} />
        <meshBasicMaterial color="#ffe6c4" alphaMap={softShadowTexture()} transparent
          opacity={realLight ? 0.22 : 0.4} blending={AdditiveBlending} depthWrite={false} />
      </mesh>
      {realLight && (
        // The real light: a RectAreaLight glows from a flat rectangle, so it
        // lights the picture evenly with no round spotlight pool. A light
        // shines along its −z; tilting it about x aims it from 0.3 m up and
        // 0.6 m out at the picture. width × height is the glowing rectangle.
        <rectAreaLight position={[0, 0.3, 0.6]} rotation-x={-Math.atan2(0.35, 0.6)}
          width={outerW} height={outerH * 0.9} intensity={2.2} color="#ffe6c4" />
      )}
    </group>
  )
}

/** Blank wall label beside the frame (the readable text lives in the HTML panel). */
function WallPlaque({ x, y }) {
  const bar = { color: '#6b665e', roughness: 0.8 }
  return (
    <group position={[x, y, 0]}>
      <DropShadow w={PLAQUE.w + 0.06} h={PLAQUE.h + 0.06} y={-0.01} opacity={0.22} />
      <mesh position-z={PLAQUE.d / 2}>
        <boxGeometry args={[PLAQUE.w, PLAQUE.h, PLAQUE.d]} />
        <meshStandardMaterial color="#f8f6f1" roughness={0.8} />
      </mesh>
      {[[0.035, 0.14, 0.012], [0.01, 0.15, 0.005], [-0.005, 0.16, 0.005], [-0.02, 0.12, 0.005]].map(([by, bw, bh]) => (
        <mesh key={by} position={[-PLAQUE.w / 2 + 0.02 + bw / 2, by, PLAQUE.d + 0.0005]}>
          <planeGeometry args={[bw, bh]} />
          <meshStandardMaterial {...bar} />
        </mesh>
      ))}
    </group>
  )
}

// "frame" display mode: the photo behind a window mat, a gilded molding with
// an inner lip, a picture light, a soft drop shadow and a wall label.
export default function ArtworkFrame({ object, position, rotationY, realLight = true }) {
  // useTexture loads the image as a GPU texture and suspends while loading.
  const texture = useTexture(assetUrl(object.image))
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8

  const w = object.widthMeters
  const h = w * (texture.image.height / texture.image.width)

  // Mat: equal margins on top and sides, 1.2× at the bottom. The photo is
  // centred on the hang line, so the mat (and frame) sit slightly lower.
  const matW = w + CORE * 2 + MAT * 2
  const matH = h + CORE * 2 + MAT * 2.2
  const matY = -MAT * 0.1
  const lipW = matW + LIP_W * 2
  const lipH = matH + LIP_W * 2
  const outerW = lipW + MOLDING_W * 2
  const outerH = lipH + MOLDING_W * 2

  const matGeo = useMemo(() => {
    const s = rect(new Shape(), matW, matH)
    const hole = new Path()
    const hx = (w + CORE * 2) / 2
    const hy = (h + CORE * 2) / 2
    hole.moveTo(-hx, -hy - matY)
    hole.lineTo(-hx, hy - matY)
    hole.lineTo(hx, hy - matY)
    hole.lineTo(hx, -hy - matY)
    hole.closePath()
    s.holes.push(hole)
    return new ShapeGeometry(s)
  }, [matW, matH, matY, w, h])
  const coreGeo = useMemo(() => new ShapeGeometry(ring(w + CORE * 2, h + CORE * 2, w, h)), [w, h])
  const lipGeo = useMolding(matW, matH, LIP_W, 0.022, 0.004)
  const moldGeo = useMolding(lipW, lipH, MOLDING_W, 0.02, 0.014)

  const plaqueY = Math.max(PLAQUE.centreY - position[1], matY - outerH / 2 + PLAQUE.h / 2)

  return (
    <group position={position} rotation-y={rotationY}>
      <group position-y={matY}>
        <DropShadow w={outerW + 0.18} h={outerH + 0.18} y={-0.045} />
        {/* backing board */}
        <mesh position-z={0.006}>
          <boxGeometry args={[lipW, lipH, 0.012]} />
          <meshStandardMaterial color="#1c1814" />
        </mesh>
        {/* window mat, in front of the photo */}
        <mesh geometry={matGeo} position-z={0.02}>
          <meshStandardMaterial color="#f3efe6" roughness={0.95} />
        </mesh>
        <mesh geometry={lipGeo}>
          <meshStandardMaterial {...goldDark} />
        </mesh>
        <mesh geometry={moldGeo}>
          <meshStandardMaterial {...gold} />
        </mesh>
      </group>
      {/* bright bevelled core lining the window, then the photo itself */}
      <mesh geometry={coreGeo} position-z={0.0185}>
        <meshStandardMaterial color="#fffdf8" roughness={0.9} />
      </mesh>
      <mesh position-z={0.017}>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial map={texture} roughness={0.85}
          {...(realLight ? {} : { emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: 0.25 })} />
      </mesh>

      <PictureLight frameTopY={matY + outerH / 2} outerW={outerW} outerH={outerH} realLight={realLight} />
      <WallPlaque x={outerW / 2 + 0.15 + PLAQUE.w / 2} y={plaqueY} />
    </group>
  )
}
