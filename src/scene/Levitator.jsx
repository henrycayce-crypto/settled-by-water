import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Billboard } from '@react-three/drei'
import { AdditiveBlending, Color, DoubleSide, LatheGeometry, Vector2 } from 'three'
import { glowTexture } from './textures'

// A magnetic levitation stand: a dark polished disc with a glowing ring,
// and a soft blue haze of "force" rising from it to hold the object in the
// air. Local origin: centre of the disc's underside. Sizes in metres.

export const BASE = { r: 0.062, h: 0.016 }
export const FLOAT_GAP = 0.034 // empty air between the disc and the object's lowest point
const BOB = { amplitude: 0.0025, seconds: 3.2 }
const BLUE = '#4d7dff'

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * The haze is a custom shader on a bell-shaped shell. A ShaderMaterial lets
 * us compute each pixel's colour ourselves: the shell is most opaque where
 * we look straight through its middle and fades out toward its silhouette
 * and its top, so it reads as glowing air with no visible edges or lines.
 * Additive blending adds its light on top of whatever is behind it.
 */
const hazeShader = {
  vertexShader: /* glsl */ `
    varying vec3 vNormal;
    varying vec3 vView;
    varying float vH;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vNormal = normalize(normalMatrix * normal);
      vView = normalize(-mv.xyz);
      vH = uv.y; // 0 at the disc, 1 at the top of the bell
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uStrength;
    varying vec3 vNormal;
    varying vec3 vView;
    varying float vH;
    void main() {
      float facing = abs(dot(normalize(vNormal), vView));
      float body = pow(facing, 2.0);                       // soft, no hard rim
      float rise = smoothstep(0.0, 0.12, vH) * pow(1.0 - vH, 1.6); // fades in above the disc, out at the top
      float a = body * rise * 0.22 * uStrength;
      vec3 col = mix(uColor, vec3(0.85, 0.92, 1.0), 0.35 * (1.0 - vH)); // whiter near the source
      gl_FragColor = vec4(col * a, a);
    }`,
}

/** A bell profile (radius, height) spun around the vertical axis. */
function bell(bottomR, topR, height) {
  const pts = Array.from({ length: 24 }, (_, i) => {
    const t = i / 23
    // flares out at the bottom like the field above a magnet, narrows above
    const r = topR + (bottomR - topR) * Math.pow(1 - t, 1.8)
    return new Vector2(r, t * height)
  })
  return new LatheGeometry(pts, 48)
}

function Haze({ bottomR, topR, height, strength, materialRef }) {
  const geometry = useMemo(() => bell(bottomR, topR, height), [bottomR, topR, height])
  const uniforms = useMemo(
    () => ({ uColor: { value: new Color('#4d7dff') }, uStrength: { value: strength } }),
    [strength],
  )
  return (
    <mesh geometry={geometry}>
      <shaderMaterial ref={materialRef} args={[{ ...hazeShader, uniforms }]}
        transparent depthWrite={false} blending={AdditiveBlending} side={DoubleSide} />
    </mesh>
  )
}

/**
 * Children are drawn floating above the disc; `objectHalfHeight` is half the
 * object's height so its lowest point sits FLOAT_GAP above the disc.
 */
export default function Levitator({ objectHalfHeight, children }) {
  const still = useMemo(reducedMotion, [])
  const floater = useRef()
  const outer = useRef()
  const inner = useRef()
  const glow = useRef()
  const floatY = BASE.h + FLOAT_GAP + objectHalfHeight
  const hazeH = FLOAT_GAP + objectHalfHeight * 1.6

  // Gentle bob and a slow breathing of the haze. Off with reduced motion.
  useFrame(({ clock }) => {
    if (still) return
    const t = clock.elapsedTime
    if (floater.current) floater.current.position.y = floatY + Math.sin((t * 2 * Math.PI) / BOB.seconds) * BOB.amplitude
    const breathe = 0.85 + 0.15 * Math.sin(t * 1.3)
    if (outer.current) outer.current.uniforms.uStrength.value = breathe
    if (inner.current) inner.current.uniforms.uStrength.value = 1.3 * (0.9 + 0.1 * Math.sin(t * 1.7 + 1))
    if (glow.current) glow.current.opacity = 0.32 * breathe
  })

  return (
    <group>
      {/* the magnet: dark polished metal, catching the environment light */}
      <mesh position-y={BASE.h / 2}>
        <cylinderGeometry args={[BASE.r, BASE.r * 1.04, BASE.h, 64]} />
        <meshStandardMaterial color="#1a1c22" metalness={0.9} roughness={0.22} />
      </mesh>
      {/* glowing ring on its top face — meshBasicMaterial ignores lighting, so it looks lit from within */}
      <mesh position-y={BASE.h + 0.0005} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[BASE.r * 0.55, BASE.r * 0.72, 64]} />
        <meshBasicMaterial color="#9fbcff" toneMapped={false} />
      </mesh>
      {/* soft blue pool of light on the disc and the deck around it */}
      <mesh position-y={BASE.h + 0.001} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[BASE.r * 3.2, BASE.r * 3.2]} />
        <meshBasicMaterial color={BLUE} alphaMap={glowTexture()} transparent opacity={0.55}
          blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>

      {/* the force field: two nested hazes for depth */}
      <group position-y={BASE.h}>
        <Haze bottomR={BASE.r * 0.78} topR={0.03} height={hazeH} strength={1} materialRef={outer} />
        <Haze bottomR={BASE.r * 0.5} topR={0.016} height={hazeH * 0.9} strength={1.3} materialRef={inner} />
      </group>

      {/* the floating object, with a halo behind it so it seems held in the light */}
      <group ref={floater} position-y={floatY}>
        <Billboard>
          <mesh position-z={-0.01}>
            <planeGeometry args={[0.16, 0.16]} />
            <meshBasicMaterial ref={glow} color={BLUE} alphaMap={glowTexture()} transparent opacity={0.32}
              blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
        </Billboard>
        {children}
      </group>

      {/* a tiny blue light just above the disc, so the object's underside picks up the glow */}
      <pointLight position-y={BASE.h + 0.008} color="#5b8cff" intensity={0.006} distance={0.4} decay={2} />
    </group>
  )
}
