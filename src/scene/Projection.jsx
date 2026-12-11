import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { useTexture, useVideoTexture } from '@react-three/drei'
import { BufferGeometry, CanvasTexture, Float32BufferAttribute, AdditiveBlending, DoubleSide, SRGBColorSpace } from 'three'
import { assetUrl } from '../content/loadContent'
import { glowTexture } from './textures'
import { SCREEN } from '../lib/layout'

const THROW = 5.5 // projector distance from the wall (m)
const LENS_Y = 3.55
const SLIDE_SECONDS = 7
const FADE_SECONDS = 0.9

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Fit an image of aspect `a` (w/h) inside the screen, like CSS object-fit: contain. */
function fit(a) {
  const pad = 0.92
  const sa = SCREEN.w / SCREEN.h
  return a > sa ? [SCREEN.w * pad, (SCREEN.w * pad) / a] : [SCREEN.h * pad * a, SCREEN.h * pad]
}

/**
 * The visible beam: a pyramid from the lens to the screen's corners, drawn
 * with additive blending at very low opacity so it reads as light in dusty
 * air. BufferGeometry lets us list the triangle corners directly.
 */
function Beam() {
  const geometry = useMemo(() => {
    const lens = [0, LENS_Y, THROW - 0.25]
    const hw = SCREEN.w / 2
    const b = SCREEN.centreY - SCREEN.h / 2
    const t = SCREEN.centreY + SCREEN.h / 2
    const c = [[-hw, b, 0.02], [hw, b, 0.02], [hw, t, 0.02], [-hw, t, 0.02]]
    const verts = []
    for (let i = 0; i < 4; i++) verts.push(...lens, ...c[i], ...c[(i + 1) % 4])
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(verts, 3))
    return g
  }, [])
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial color="#cfe0ff" transparent opacity={0.035} blending={AdditiveBlending}
        side={DoubleSide} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

/** Ceiling-mounted projector: drop pole, mount plate, body and a glowing lens. */
function Projector({ ceiling }) {
  const z = THROW
  const body = { color: '#e9e9e7', roughness: 0.5 }
  const dark = { color: '#2b2b2b', metalness: 0.5, roughness: 0.4 }
  return (
    <group position={[0, 0, z]}>
      <mesh position-y={ceiling - 0.01}>
        <cylinderGeometry args={[0.1, 0.1, 0.02, 24]} />
        <meshStandardMaterial {...dark} />
      </mesh>
      <mesh position-y={(ceiling + LENS_Y + 0.12) / 2}>
        <cylinderGeometry args={[0.02, 0.02, ceiling - LENS_Y - 0.12, 12]} />
        <meshStandardMaterial {...dark} />
      </mesh>
      <mesh position-y={LENS_Y + 0.02}>
        <boxGeometry args={[0.46, 0.16, 0.4]} />
        <meshStandardMaterial {...body} />
      </mesh>
      {/* lens barrel facing the wall (−z in this local space) */}
      <mesh position={[0, LENS_Y, -0.22]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.055, 0.06, 0.06, 32]} />
        <meshStandardMaterial {...dark} />
      </mesh>
      <mesh position={[0, LENS_Y, -0.251]} rotation-y={Math.PI}>
        <circleGeometry args={[0.045, 32]} />
        <meshBasicMaterial color="#eaf2ff" toneMapped={false} />
      </mesh>
    </group>
  )
}

/**
 * The slideshow: a slow crossfade through the exhibition's object images.
 * Shown when there's no video (or while the video is still loading).
 */
function Slideshow({ objects }) {
  const textures = useTexture(objects.map((o) => assetUrl(o.image)))
  textures.forEach((t) => (t.colorSpace = SRGBColorSpace))
  const [index, setIndex] = useState(0)
  const material = useRef()
  const still = useMemo(reducedMotion, [])
  const clock = useRef(0)

  // useFrame runs every rendered frame (delta = seconds since the last one).
  // Fade out → swap image → fade in. With reduced motion, the first image stays.
  useFrame((_, delta) => {
    if (still || textures.length < 2 || !material.current) return
    // Clamp delta so a long pause (background tab, slow frame) can't skip
    // straight past a slide and leave it faded out.
    clock.current += Math.min(delta, 0.1)
    if (clock.current >= SLIDE_SECONDS) {
      clock.current = 0
      setIndex((i) => (i + 1) % textures.length)
    }
    const t = clock.current
    const fadeOut = SLIDE_SECONDS - FADE_SECONDS
    const o = t < FADE_SECONDS ? t / FADE_SECONDS : t > fadeOut ? (SLIDE_SECONDS - t) / FADE_SECONDS : 1
    material.current.opacity = Math.max(0, Math.min(1, o))
  })

  const tex = textures[index]
  const [iw, ih] = fit(tex.image.width / tex.image.height)
  return (
    <mesh position={[0, SCREEN.centreY, 0.028]}>
      <planeGeometry args={[iw, ih]} />
      <meshBasicMaterial ref={material} map={tex} transparent toneMapped={false} color="#f2f2f2" />
    </mesh>
  )
}

/**
 * A looping video on the screen. useVideoTexture makes a hidden <video>
 * element and turns it into a VideoTexture, a texture that updates with
 * each new video frame. It must be muted to autoplay in browsers. With
 * reduced motion it stays paused on its first frame.
 */
function VideoScreen({ src }) {
  const still = useMemo(reducedMotion, [])
  const texture = useVideoTexture(src, { muted: true, loop: true, playsInline: true, start: !still, unsuspend: 'loadeddata' })
  const video = texture.image
  // Stop the video when the projector leaves the scene.
  useEffect(() => () => video.pause(), [video])
  const [iw, ih] = fit((video.videoWidth || 16) / (video.videoHeight || 9))
  return (
    <mesh position={[0, SCREEN.centreY, 0.028]}>
      <planeGeometry args={[iw, ih]} />
      <meshBasicMaterial map={texture} toneMapped={false} color="#f2f2f2" />
    </mesh>
  )
}

/**
 * A small caption plate under the screen, drawn on a canvas like the
 * object labels (light text on a dark plate).
 */
function Caption({ text }) {
  const PX = 1600 // canvas pixels per metre
  const w = 2.4
  const h = 0.13
  const texture = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = Math.round(w * PX)
    c.height = Math.round(h * PX)
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#1b1a18'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.fillStyle = '#e8e2d6'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // Shrink the font until the caption fits on two lines.
    let size = 44
    let lines
    for (; size > 20; size -= 2) {
      ctx.font = `italic 400 ${size}px "Libre Caslon Text", Georgia, serif`
      lines = []
      let line = ''
      for (const word of text.split(/\s+/)) {
        const test = line ? `${line} ${word}` : word
        if (ctx.measureText(test).width > c.width - 80 && line) { lines.push(line); line = word } else line = test
      }
      lines.push(line)
      if (lines.length <= 2) break
    }
    const lh = size * 1.35
    lines.forEach((l, i) => ctx.fillText(l, c.width / 2, c.height / 2 + (i - (lines.length - 1) / 2) * lh))
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    return t
  }, [text])
  useEffect(() => () => texture.dispose(), [texture])
  const y = SCREEN.centreY - SCREEN.h / 2 - SCREEN.border - 0.16
  return (
    <mesh position={[0, y, 0.01]}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  )
}

/**
 * Projection wall: a matte screen playing the exhibition's video, or, if
 * there isn't one, a slideshow of the object images. Local space: origin on
 * the wall surface at floor level, +z into the room.
 */
export default function Projection({ objects, video, caption, ceiling = 4 }) {
  return (
    <group>
      {/* soft spill of projector light on the wall around the screen */}
      <mesh position={[0, SCREEN.centreY, 0.004]}>
        <planeGeometry args={[SCREEN.w * 1.5, SCREEN.h * 1.6]} />
        <meshBasicMaterial color="#dfe8ff" alphaMap={glowTexture()} transparent opacity={0.1}
          blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      {/* screen: black border, then the projected field ("black" on a lit screen is dark grey) */}
      <mesh position={[0, SCREEN.centreY, 0.015]}>
        <boxGeometry args={[SCREEN.w + SCREEN.border * 2, SCREEN.h + SCREEN.border * 2, 0.02]} />
        <meshStandardMaterial color="#151515" roughness={0.8} />
      </mesh>
      <mesh position={[0, SCREEN.centreY, 0.026]}>
        <planeGeometry args={[SCREEN.w, SCREEN.h]} />
        <meshBasicMaterial color="#2c2c2e" toneMapped={false} />
      </mesh>
      {video ? (
        // Its own Suspense, so the gallery doesn't wait for the video to load.
        <Suspense fallback={null}>
          <VideoScreen src={assetUrl(video)} />
        </Suspense>
      ) : (
        <Slideshow objects={objects} />
      )}
      {caption && <Caption text={caption} />}
      <Beam />
      <Projector ceiling={ceiling} />
    </group>
  )
}
