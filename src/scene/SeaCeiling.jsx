import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { ShaderMaterial, Vector2 } from 'three'
import { ROOM } from '../lib/layout'

// The sea ceiling: looking UP at the ceiling feels like looking DOWN at the
// sea from a drone. Waves roll in from the far wall (the projection screen,
// +z) toward the entrance (-z). Along some stretches the crest breaks into
// white water and leaves lacy foam behind that thins into threads and
// fades; along others it stays a glassy turquoise ridge. Then the next one
// comes.
//
// Everything is painted by a small GPU program (a "shader"), with no image
// files. Some ideas used below:
//
// - Noise: a smooth random pattern. "Value noise" picks a random number at
//   each corner of a grid and blends smoothly between them.
// - fbm ("fractional Brownian motion"): add several layers ("octaves") of
//   noise, each twice as fine and half as strong. Big soft blobs plus finer
//   detail give that natural, cloud- or water-like texture.
// - Domain warping: before reading a noise pattern, shift the coordinates
//   by *another* noise pattern. Straight, blobby shapes become swirly and
//   organic, like currents in water.
// - Cellular (Voronoi) noise: scatter points, and measure how close each
//   pixel is to the nearest two. Pixels almost equally close to both lie on
//   a cell border; those borders form a net, which looks like the lacy
//   foam left behind a broken wave.
//
// Placement rules:
// - Size: the whole ceiling, room.width (x) by room.depth (z).
// - Height: SEA_DROP metres below the ceiling. The ceiling track rails
//   (y 3.9725-3.9975) and the projector's mount plate (y 3.98-4.0) hang
//   lower than the plane, so they stay visible in front of the sea.
// - Orientation: a plane faces +z when made; rotating +90° about x turns it
//   to face down (-y), so it's seen from below.
// - Unlit: the shader decides each pixel's final colour and ignores the
//   room's lights entirely, so the sea glows softly on its own, like a
//   lightbox. That's why it's kept dim: it is the room's sky, not a show.
const SEA_DROP = 0.004

// One full wave, from first appearing at the far wall to the next one, in
// seconds (copied into the shader below).
const CYCLE = 13

// Each wave gets its own random shape from a "seed" that repeats every
// SEEDS waves. The clock wraps back to 0 after WRAP seconds (a whole number
// of seed rounds, about 53 minutes), so the numbers never grow so big that
// the GPU's limited precision makes the picture jitter. The wave handover
// at the wrap is seamless; only the slow background drift of the water
// jumps very slightly, once every 53 minutes.
const SEEDS = 61
const WRAP = CYCLE * SEEDS * 4

// With reduced motion the clock stops here: a crest a little past
// mid-room with foam spreading behind it, a still photograph of the sea.
const STILL_TIME = CYCLE * 0.5

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)'
const reducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.(REDUCED_QUERY).matches

// The vertex shader runs once per corner of the plane. It hands the
// fragment (pixel) shader each pixel's position on the ceiling in world
// metres: x across the room, z from the door (-4.5) to the far wall (+4.5).
const vertexShader = /* glsl */ `
  varying vec2 vXZ;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vXZ = w.xz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`

// The fragment shader runs once per pixel and returns its colour.
// "Uniforms" are values we pass in from JavaScript that are the same for
// every pixel (here: the clock and the room size).
const fragmentShader = /* glsl */ `
  uniform float uTime;   // seconds, 0..WRAP (frozen for reduced motion)
  uniform vec2 uHalf;    // half the room's width and depth (m)
  uniform float uBright; // overall brightness: keep it low
  varying vec2 vXZ;

  #define CYCLE ${CYCLE.toFixed(1)}
  #define SEEDS ${SEEDS.toFixed(1)}

  // ---- noise helpers ------------------------------------------------
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  vec2 hash2(vec2 p) {
    float h = hash(p);
    return vec2(h, hash(p + h + 17.7));
  }
  // value noise: random values on a grid, blended smoothly (0..1)
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  // each octave is rotated a little so the grid never shows
  const mat2 ROT = mat2(1.6, 1.2, -1.2, 1.6);
  float fbm5(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = ROT * p; a *= 0.5; }
    return v;
  }
  float fbm4(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p = ROT * p; a *= 0.5; }
    return v / 0.9375;
  }
  // two octaves: enough for shapes that only vary slowly along one line
  float fbm2(vec2 p) {
    return (0.5 * noise(p) + 0.25 * noise(ROT * p)) / 0.75;
  }
  float fbm3(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { v += a * noise(p); p = ROT * p; a *= 0.5; }
    return v / 0.875;
  }
  // cellular noise: distance to the nearest (x) and second-nearest (y)
  // point (a fixed 3x3 search, so only 9 steps)
  vec2 cells(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    float d1 = 8.0, d2 = 8.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(float(x), float(y));
        vec2 o = 0.1 + 0.8 * hash2(i + g);
        float d = length(g + o - f);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
      }
    }
    return vec2(d1, d2);
  }

  // ---- one wave ------------------------------------------------------
  // s is this wave's own clock: 0..1 while its crest crosses the room,
  // 1..2 while its leftover foam fades out. Inputs: lace (blotchy fresh
  // foam pattern), edge (distance to a cell border, for old-foam threads),
  // breakup / cover (patchiness). Adds into foam and the shading terms.
  void wave(float s, float seed, vec2 p, float lace, float edge, float breakup, float cover,
            inout float foam, inout float face, inout float trough,
            inout float back, inout float milk) {
    float k = clamp(s, 0.0, 1.0);
    // nearly constant speed: a steady, slow roll (only a hint of easing)
    float e = mix(k, k * k * (3.0 - 2.0 * k), 0.2);
    // crest position along z: from just behind the far wall to past the
    // door (it starts and ends out of sight)
    float c = mix(uHalf.y + 1.2, -uHalf.y - 1.2, e) - max(s - 1.0, 0.0) * 0.8;

    // the crest isn't a straight line: bend it with slow, wide noise along x
    // (changing a little as the wave travels), plus small ragged detail
    float bend = (fbm2(vec2(p.x * 0.22 + seed, k * 1.3 + seed * 0.7)) - 0.5) * 2.4;
    float rag = (noise(vec2(p.x * 2.6, p.y * 2.6 + seed)) - 0.5) * 0.35;
    float d = p.y - c - bend - rag; // > 0: behind the crest (already passed)
    float behind = max(d, 0.0);
    float ahead = max(-d, 0.0);

    // the wave fades in at the far wall and its foam fades out at the end
    float alive = smoothstep(0.0, 0.12, s) * (1.0 - smoothstep(1.05, 1.95, s));

    // Real waves don't break all at once: some stretches of the crest
    // tumble into white water ("brk" near 1), others stay a smooth, glassy
    // ridge (near 0). This mask varies slowly along x and over the wave's
    // life.
    float brk = smoothstep(0.38, 0.62, fbm2(vec2(p.x * 0.22 + 7.0 + seed * 1.3, k * 0.9 + seed)));

    // the breaking crest: a band of white water, wider where it breaks hard
    float width = mix(0.12, 0.75, brk);
    float crest = smoothstep(-0.08, 0.06, d) * (1.0 - smoothstep(width * 0.4, width, d));
    // tear holes into it so it reads as broken white water
    crest *= smoothstep(0.18, 0.5, lace + 0.35 * brk);
    float white = crest * (0.55 + 0.45 * brk) * brk;
    // unbroken stretches only show a faint feathered lip on the ridge
    float lip = (1.0 - brk) * smoothstep(0.45, 0.0, ahead) * smoothstep(0.25, 0.0, behind)
              * smoothstep(0.35, 0.75, lace) * 0.45;

    // fresh foam behind: a dense blanket with frayed holes, right after the
    // crest, quickly thinning. Only where the crest actually broke.
    float density = smoothstep(0.0, 0.25, d) * exp(-d / 1.15)
                  * (1.0 - 0.75 * smoothstep(0.85, 1.5, s)) * brk;
    float fresh = smoothstep(1.0 - density, 1.0 - density + 0.25, lace) * (0.35 + 0.65 * density);

    // old foam: as it ages the blanket pulls apart into thin, broken
    // threads along the cell borders, which fade out well before the next
    // crest arrives. "age" is 0 at the crest and 1 about 7 m behind it.
    float age = clamp(behind / 7.0 + max(s - 1.0, 0.0) * 0.35, 0.0, 1.0);
    float tw = mix(0.45, 0.06, smoothstep(0.0, 0.45, age)) * (0.3 + 1.2 * cover);
    float strand = 1.0 - smoothstep(tw * 0.3, tw, edge);
    float threads = strand
                  * smoothstep(0.60, 0.78, breakup + 0.12 * (1.0 - age))
                  * smoothstep(0.46, 0.64, cover + 0.15 * (1.0 - age))
                  * smoothstep(0.03, 0.15, age) * smoothstep(0.50, 0.10, age)
                  * brk * 0.30;

    foam += max(max(white, lip), max(fresh * 0.62, threads)) * alive;

    // The wave's shape, as light shading (no extra foam):
    // just ahead of the crest the rising face is thin, lit-through
    // turquoise water (clearest where it hasn't broken); further ahead
    // lies a darker trough; behind the crest the long gentle back of the
    // wave stays a little lighter than the trough.
    face += smoothstep(-1.4, -0.05, d) * (1.0 - smoothstep(-0.05, 0.15, d)) * (0.7 + 0.3 * (1.0 - brk)) * alive;
    trough += smoothstep(-3.0, -1.2, d) * (1.0 - smoothstep(-1.2, -0.3, d)) * alive;
    back += step(0.0, d) * exp(-behind / 2.6) * alive;
    // water churned by a breaking crest is full of bubbles: milky
    milk += brk * step(0.0, d) * exp(-behind / 2.0) * alive;
  }

  void main() {
    vec2 p = vXZ;
    float t = uTime;

    // ---- the water itself ----
    // domain warp: two cheap noise fields bend the coordinates
    vec2 w = vec2(fbm3(p * 0.22 + vec2(0.0, t * 0.020)),
                  fbm3(p * 0.22 + vec2(5.2, 1.3) - t * 0.015)) - 0.5;
    // large colour variation in the water (stretched across the room, as
    // swells are long and narrow)
    float body = fbm5(p * vec2(0.28, 0.5) + w * 2.2 + vec2(t * 0.01, t * 0.02));
    // long swell bands across the room, rolling slowly toward the door
    float swell = 0.5 + 0.5 * sin(p.y * 1.9 + t * 0.45 + w.x * 5.0 + w.y * 2.0);
    // fine moving surface texture (wind chop)
    float chop = fbm4(p * vec2(2.0, 4.5) + w * 1.4 + vec2(0.0, t * 0.12));
    // "ridged" version of it: bright thin lines where the noise crosses its
    // middle value, which reads as small wavelets catching the light
    float ridge = 1.0 - abs(chop * 2.0 - 1.0);
    ridge *= ridge * ridge;

    // colours are display values (this material skips tone mapping), dim
    vec3 deep    = vec3(0.020, 0.075, 0.095); // deep blue-green
    vec3 mid     = vec3(0.030, 0.120, 0.135);
    vec3 shallow = vec3(0.060, 0.200, 0.200); // turquoise shallows
    // deeper toward the far wall, shallower toward the door (the "shore")
    float shore = smoothstep(uHalf.y + 1.0, -uHalf.y - 1.0, p.y);
    float depthMix = clamp(shore * 0.6 + (body - 0.5) * 0.5 + 0.18, 0.0, 1.0);
    vec3 col = mix(deep, mid, smoothstep(0.0, 0.55, depthMix));
    col = mix(col, shallow, smoothstep(0.5, 1.0, depthMix));
    col *= 0.86 + 0.22 * swell;          // swell bands catch the light
    col *= 0.9 + 0.2 * chop;             // surface texture
    col += vec3(0.025, 0.055, 0.058) * ridge * (0.4 + 0.6 * swell); // wavelets

    // ---- the foam patterns (shared by both waves) ----
    // soft foam patches, so the foam is broken up and never looks regular
    float blots = fbm3(p * vec2(0.9, 1.5) + w * 2.5 + vec2(3.1, t * 0.05));
    // the cells are stretched along x (foam streaks lie along the crest)
    // and bent by the warp, so no honeycomb shows
    vec2 lp = p * vec2(4.0, 6.0) + w * 5.0 + vec2(0.0, t * 0.11);
    // a second, finer warp squashes the cells into ragged shapes
    lp += (vec2(noise(lp * 0.8), noise(lp * 0.8 + 3.7)) - 0.5) * 1.3;
    vec2 cd = cells(lp);
    // how far this pixel is from a cell border (0 = on the border)
    float edge = cd.y - cd.x;
    // holes of dark water in the foam: mostly "far from a border" (ragged
    // shapes) with a little "far from a cell point" (round) mixed in, so
    // they are neither evenly spaced spots nor tidy tiles
    float holes = 0.3 * smoothstep(0.05, 0.6 + 0.25 * blots, cd.x)
                + 0.7 * (1.0 - smoothstep(0.0, 0.45 + 0.25 * blots, edge));
    // a pinch of fine noise frays the edges so they never look cut out
    float fray = noise(p * vec2(13.0, 18.0) + w * 6.0) - 0.5;
    float lace = clamp(blots * 0.85 + (holes - 0.5) * 0.38 + chop * 0.2 + fray * 0.40 - 0.12, 0.0, 1.0);
    // patchiness for the old threads: some strands break, some areas clear
    // (the fine fray noise chops strands into short wisps, so the cell
    // borders never join up into a tidy net of polygons)
    float breakup = fbm3(p * 2.7 + w * 1.5 + vec2(2.0, t * 0.05)) + fray * 0.45;
    float cover = fbm3(p * 0.45 + vec2(9.0, t * 0.03));

    // two waves at once: the current one (clock 0..1) and the previous
    // one (1..2) whose foam is still fading. When the clock rolls over,
    // the current becomes the previous with the same seed, so the loop is
    // seamless.
    float ph = fract(t / CYCLE);
    float n = floor(t / CYCLE);
    float foam = 0.0, face = 0.0, trough = 0.0, back = 0.0, milk = 0.0;
    wave(ph, mod(n, SEEDS) * 3.17, p, lace, edge, breakup, cover, foam, face, trough, back, milk);
    wave(ph + 1.0, mod(n - 1.0 + SEEDS, SEEDS) * 3.17, p, lace, edge, breakup, cover, foam, face, trough, back, milk);

    col *= 1.0 - 0.32 * clamp(trough, 0.0, 1.0);
    col = mix(col, mid * 1.2, 0.3 * clamp(back, 0.0, 1.0));
    col = mix(col, shallow * 1.35, 0.6 * clamp(face, 0.0, 1.0));
    col = mix(col, vec3(0.09, 0.20, 0.19), 0.45 * clamp(milk, 0.0, 1.0));
    // foam isn't flat white: the surface texture shows through it a little
    vec3 foamCol = vec3(0.50, 0.56, 0.56) * (0.75 + 0.3 * chop);
    col = mix(col, foamCol, clamp(foam, 0.0, 1.0));

    // ---- vignette: edges fade darker into the walls ----
    vec2 edgeD = uHalf - abs(p);
    float vig = smoothstep(0.0, 1.6, min(edgeD.x, edgeD.y));
    col *= mix(0.45, 1.0, vig);

    // never brighter than 0.6, so the sea can't outshine the spotlit labels
    gl_FragColor = vec4(min(col * uBright, vec3(0.6)), 1.0);
  }
`

/**
 * The painted sea across the whole ceiling. One plane, one shader:
 * JavaScript only advances a clock each frame.
 *
 * Cost per pixel (honest count): about 37 value-noise reads (each = 4
 * hashes, so ~150 hashes) plus the 3x3 cell search (18 hashes). Of those,
 * ~10 reads come from the two waves (bend, brk, rag, run once per wave).
 * The ceiling can fill much of the screen, so this is the scene's
 * heaviest shader; Museum.jsx caps the pixel ratio on touch screens to
 * keep phones smooth. Not yet measured on a real phone.
 */
export default function SeaCeiling({ room = ROOM, brightness = 1.0 }) {
  const { width, depth, height } = room
  const still = useRef(reducedMotion())

  const material = useMemo(() => new ShaderMaterial({
    uniforms: {
      uTime: { value: STILL_TIME },
      uHalf: { value: new Vector2(width / 2, depth / 2) },
      uBright: { value: brightness },
    },
    vertexShader,
    fragmentShader,
    // the colours above are chosen as final screen colours, so skip the
    // renderer's tone mapping (like the other glowing parts of the room)
    toneMapped: false,
  }), [width, depth, brightness])

  // If the visitor turns "reduce motion" on or off while the page is open,
  // follow it: freeze on the still frame, or start moving again.
  useEffect(() => {
    const mq = window.matchMedia?.(REDUCED_QUERY)
    if (!mq?.addEventListener) return
    const onChange = () => {
      still.current = mq.matches
      if (mq.matches) material.uniforms.uTime.value = STILL_TIME
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [material])

  // Free GPU memory for the shader when the ceiling is removed.
  useEffect(() => () => material.dispose(), [material])

  // useFrame runs every rendered frame: just move the clock forward (no new
  // objects are created, so nothing for the garbage collector). Delta is
  // capped so a frozen tab doesn't jump the wave on return, and the clock
  // wraps at WRAP (see above).
  useFrame((_, delta) => {
    if (still.current) return
    const u = material.uniforms.uTime
    u.value = (u.value + Math.min(delta, 0.1)) % WRAP
  })

  return (
    <mesh rotation-x={Math.PI / 2} position-y={height - SEA_DROP} material={material}>
      <planeGeometry args={[width, depth]} />
    </mesh>
  )
}
