import { useState } from 'react'
import { Billboard, useTexture } from '@react-three/drei'
import { Object3D, SRGBColorSpace } from 'three'
import { assetUrl } from '../content/loadContent'
import { StanchionSquare } from './Furniture'
import Pedestal, { PEDESTAL_TOP as TOP_Y } from './Pedestal'
import Vitrine, { CASE } from './Vitrine'
import TableSign from './TableSign'

/** A background-removed photo standing on the pedestal, turned to face the viewer. */
function PhotoCutout({ object, realLight }) {
  const texture = useTexture(assetUrl(object.image))
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  const w = object.widthMeters
  const h = w * (texture.image.height / texture.image.width)
  return (
    // <Billboard> turns (around the vertical axis only) to face the viewer —
    // a photo of a 3D object would look like cardboard seen edge-on.
    <Billboard position-y={TOP_Y + h / 2} lockX lockZ>
      <mesh>
        <planeGeometry args={[w, h]} />
        {/* transparent + alphaTest: see-through where the PNG is empty */}
        <meshStandardMaterial map={texture} transparent alphaTest={0.05} roughness={0.7}
          {...(realLight ? {} : { emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: 0.25 })} />
      </mesh>
    </Billboard>
  )
}

/**
 * Click + hover handlers for something that opens the object viewer. A
 * click that ends a drag (the visitor was looking around) is ignored:
 * e.delta is how far the pointer moved between press and release, in px.
 */
function clickable(onSelect) {
  if (!onSelect) return {}
  return {
    onClick: (e) => {
      e.stopPropagation()
      if (e.delta <= 4) onSelect()
    },
    onPointerOver: (e) => {
      e.stopPropagation()
      document.body.style.cursor = 'pointer'
    },
    onPointerOut: () => {
      document.body.style.cursor = ''
    },
  }
}

/**
 * "plinth" display mode: a pedestal inside a square of stanchions, showing
 * either a 3D model (`model` in the JSON) in a glass case, or a
 * background-removed photo.
 */
export default function PlinthObject({ object, position, rotationY, realLight = true, onSelect }) {
  const [target] = useState(() => new Object3D())
  const aimY = object.model ? TOP_Y + 0.12 : TOP_Y + 0.2
  // A photographed object is already colour-balanced: light it neutrally so
  // the gallery's warm light doesn't push the colours orange.
  const lightColor = object.model ? '#fff8f0' : '#ffe6c4'

  return (
    <group position={position} rotation-y={rotationY}>
      <Pedestal />
      {object.model ? (
        <group position-y={TOP_Y}>
          {/* the whole case is clickable: it opens the object viewer */}
          <group {...clickable(onSelect)}>
            <Vitrine object={object} />
          </group>
          {/* iron tent sign on the boulder's cut top, on the side facing the doorway
              (the back wall, −z), turned so its lettering faces visitors walking in */}
          <TableSign position-z={-(CASE.d / 2 + 0.06)} rotation-y={Math.PI} onSelect={onSelect} />
        </group>
      ) : (
        <PhotoCutout object={object} realLight={realLight} />
      )}
      <StanchionSquare size={1.5} />

      {realLight && (
        <>
          <primitive object={target} position={[0, aimY, 0]} />
          {/* overhead spot, slightly in front, like a ceiling track light */}
          <spotLight position={[0, 3.9, 1.1]} target={target} angle={0.32} penumbra={0.6}
            intensity={45} distance={6} decay={2} color={lightColor} />
        </>
      )}
    </group>
  )
}
