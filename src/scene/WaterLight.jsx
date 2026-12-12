import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, RepeatWrapping, NoColorSpace, AdditiveBlending, Color, ShaderMaterial } from 'three'
import { ROOM, DOOR } from '../lib/layout'

// Water-light: the faint, slowly moving blue ripples you see on the
// underside of a pier, where sunlight bounces up off the water. No real
// light is added (lights are expensive); instead a see-through "film" hangs
// a few millimetres in front of the top of the walls, and *adds* a little
// blue brightness wherever the ripple pattern is bright. The ceiling has no
// film: it is painted as the sea itself (SeaCeiling*.jsx), so these ripples
// read as light thrown down onto the walls from the water above.

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const TEX = 512 // the pattern is soft, so a small texture is plenty
let cachedTexture = null

/**
 * A tileable "caustics" pattern: a network of thin bright lines like the
 * light on the bottom of a swimming pool. It's a Voronoi pattern — scatter
 * points, and light up the places that are almost equally close to two of
 * them (the borders between their cells). Drawn once, in greyscale.
 */
function causticsTexture() {
  if (cachedTexture) return cachedTexture
  const c = document.createElement('canvas')
  c.width = c.height = TEX
  const g = c.getContext('2d')
  const img = g.createImageData(TEX, TEX)

  // one jittered point per grid cell (seeded, so it's the same every load)
  const N = 7
  let s = 11
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  const pts = Array.from({ length: N * N }, (_, i) => [(i % N) + 0.15 + rand() * 0.7, Math.floor(i / N) + 0.15 + rand() * 0.7])

  for (let py = 0; py < TEX; py++) {
    for (let px = 0; px < TEX; px++) {
      const x = (px / TEX) * N
      const y = (py / TEX) * N
      const cx = Math.floor(x)
      const cy = Math.floor(y)
      let d1 = 9
      let d2 = 9
      // check the 3×3 neighbouring cells, wrapping round the edges so the
      // texture tiles without seams
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const gx = cx + ox
          const gy = cy + oy
          const p = pts[(((gy % N) + N) % N) * N + (((gx % N) + N) % N)]
          const dx = p[0] + (gx - (((gx % N) + N) % N)) - x
          const dy = p[1] + (gy - (((gy % N) + N) % N)) - y
          const d = Math.sqrt(dx * dx + dy * dy)
          if (d < d1) { d2 = d1; d1 = d } else if (d < d2) d2 = d
        }
      }
      const v = Math.round(255 * Math.exp(-(d2 - d1) * 9))
      const k = (py * TEX + px) * 4
      img.data[k] = img.data[k + 1] = img.data[k + 2] = v
      img.data[k + 3] = 255
    }
  }
  g.putImageData(img, 0, 0)

  const t = new CanvasTexture(c)
  t.wrapS = t.wrapT = RepeatWrapping
  t.colorSpace = NoColorSpace // a brightness mask, not a colour
  cachedTexture = t
  return t
}

// A ShaderMaterial is a material whose look we write ourselves as two tiny
// GPU programs: the vertex shader places each corner, the fragment shader
// picks each pixel's colour. Positions are in world metres so the walls
// line up at the corners.
//
// How the pixel shader makes the Voronoi net look like real water-light:
// 1. It reads the ripple texture twice, drifting in different directions,
//    and keeps the darker of the two (min): bright only where lines cross,
//    so the net shimmers and re-forms as it moves.
// 2. "Domain warping": before reading, it bends the coordinates with a slow,
//    large-scale wobble (also read from the texture). This turns the straight
//    cell edges into wavy, organic lines, as a moving water surface would.
// 3. It reads red, green and blue at slightly different spots, so line edges
//    get a faint rainbow fringe, the way water splits light.
const vertexShader = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uStrength;
  uniform float uFadeFrom; // walls: fade out below this height (m)
  uniform float uFadeTo;   // walls: full strength above this height (m)
  uniform vec3 uDoor;      // doorway in the back wall: half-width, top height, wall z
  varying vec3 vWorld;

  float caustic(vec2 uv) {
    float a = texture2D(uMap, uv + vec2(uTime * 0.013, uTime * 0.008)).r;
    float b = texture2D(uMap, uv * 1.27 + vec2(-uTime * 0.009, uTime * 0.014) + 0.37).r;
    float c = min(a, b);
    return c * c * 2.0 + c * 0.25;
  }

  void main() {
    // leave the doorway opening clear (no ripples floating over the sky)
    if (vWorld.z < uDoor.z + 0.1 && abs(vWorld.x) < uDoor.x && vWorld.y < uDoor.y) discard;

    // pattern coordinates: distance along the wall (x + z works for every
    // wall, since each runs along x or z) and height, stretched a little
    vec2 p = vec2(vWorld.x + vWorld.z, vWorld.y * 1.6);
    vec2 uv = p * 0.45;
    // domain warp: a slow, broad wobble bends the cell edges into wavy lines
    vec2 warp = vec2(
      texture2D(uMap, p * 0.11 + vec2(uTime * 0.006, 0.0)).r,
      texture2D(uMap, p * 0.11 + vec2(0.5, uTime * 0.005)).r
    ) - 0.5;
    uv += warp * 0.22;
    // a faint rainbow fringe: red, green and blue read slightly apart
    vec3 c = vec3(caustic(uv - 0.003), caustic(uv), caustic(uv + 0.003));
    // a broad, slow swell so some patches are brighter than others
    float swell = 0.55 + 0.45 * texture2D(uMap, p * 0.05 + uTime * 0.002).r;
    float fade = smoothstep(uFadeFrom, uFadeTo, vWorld.y);
    gl_FragColor = vec4(uColor * c * swell * fade * uStrength, 1.0);
  }
`

/**
 * Faint cool-blue ripples on the top 1.4 m of the walls. Additive blending
 * means the film only ever brightens what's behind it, so it reads as light
 * falling on the surface. Holds still when the visitor's system asks for
 * reduced motion.
 */
export default function WaterLight({ room = ROOM, strength = 0.28, color = '#7fb6d9' }) {
  const { width, depth, height } = room
  const hw = width / 2
  const hd = depth / 2
  const still = useRef(reducedMotion())

  // One material, made once and shared by the three wall meshes.
  const wall = useMemo(() => new ShaderMaterial({
    uniforms: {
      uMap: { value: causticsTexture() },
      uTime: { value: 0 },
      uColor: { value: new Color(color) },
      uStrength: { value: strength * 1.4 },
      uFadeFrom: { value: height - 1.3 },
      uFadeTo: { value: height - 0.15 },
      uDoor: { value: [DOOR.halfWidth + 0.05, DOOR.spring + DOOR.halfWidth + 0.05, -depth / 2] },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false, // a film of light shouldn't hide anything behind it
    blending: AdditiveBlending,
    toneMapped: false,
  }), [color, strength, height, depth])

  // useFrame runs every rendered frame; we just advance the clock the shader
  // reads. Reduced motion: time stays at 0, so the pattern is a still image.
  useFrame((_, delta) => {
    if (still.current) return
    wall.uniforms.uTime.value += Math.min(delta, 0.1)
  })

  const band = 1.4 // top of the walls the ripples reach down over
  const y = height - band / 2
  const inset = 0.012 // just in front of the wall, so it never flickers

  return (
    <group>
      {/* Upper walls: back (with the doorway), and both sides. The far wall
          holds the projection screen, so it's left alone. */}
      {[
        { pos: [0, y, -hd + inset], rot: 0, w: width },
        { pos: [-hw + inset, y, 0], rot: Math.PI / 2, w: depth },
        { pos: [hw - inset, y, 0], rot: -Math.PI / 2, w: depth },
      ].map(({ pos, rot, w }) => (
        <mesh key={rot} position={pos} rotation-y={rot} material={wall} renderOrder={2}>
          <planeGeometry args={[w, band]} />
        </mesh>
      ))}
    </group>
  )
}
