# Virtual History Museum — project brief

This file briefs Claude Code on the project. Read it fully before doing anything, and keep following it in every session.

## What we're building

A browser-based 3D museum for a college history project. Visitors move through one or more gallery rooms, examine historical artifacts shown as photographs, read readable museum labels, and follow an argument carried by how the objects are arranged and interpreted.

Hard requirements:

- At least 5 artifacts, each with an image, an identification line and an interpretive label.
- Introductory wall text (title + thesis) and a conclusion.
- Enlarged, zoomable images ("Look closer").
- Straightforward navigation that works on a laptop and a phone.
- Built only from ordinary photographs — no 3D scans or 3D modelling.
- Deployed as a static site with a public link (GitHub Pages).

## How to work with me

- I'm comfortable with React and JavaScript but new to three.js. When you introduce a 3D concept (scene units, meshes, materials, lights, camera controls, `useFrame`), explain it in a sentence or two so I can describe how my project works.
- Build in the stages listed below. Each stage must end with something I can run and see. Stop after each stage, tell me how to check it, and wait for my go-ahead.
- Keep all exhibition content in `src/content/exhibition.json`. Never hard-code titles, labels or wall text in components.
- Don't add dependencies beyond the stack below without asking.
- Ask before large refactors or changes to the content schema.
- If the project is a git repo, commit after each working stage with a clear message.
- Before stage 1, ask me only for whatever the **Content** section is missing. If I don't have content yet, use clearly marked placeholders and continue.

## Tech stack (pinned)

- **Vite + React 19**, JavaScript (JSX). No TypeScript unless I ask.
- **three**, **@react-three/fiber v9**, **@react-three/drei v10**. Do not use the R3F v10 alpha.
- **maath** (optional) for easing.
- **yet-another-react-lightbox** with the Zoom and Captions plugins, for "Look closer". Check its peer dependencies support React 19; if not, tell me before choosing an alternative.
- No router library: a small custom hook that reads and writes the URL hash is enough.
- Node.js LTS.

## Reference implementations

Use these for patterns; don't copy them wholesale.

- pmndrs **Image Gallery** example — click-to-glide camera, reflective floor, per-object URLs: https://pmndrs.github.io/examples/image-gallery (source: github.com/pmndrs/examples, folder `demos/image-gallery`).
- **Drei docs**: CameraControls, MeshReflectorMaterial, Environment, Html, useTexture, Loader / useProgress — https://drei.docs.pmnd.rs
- **React Three Fiber docs and examples**: https://r3f.docs.pmnd.rs
- **Museum Engine** (MIT) for ideas only: spotlight pooling, inspect mode, labels — https://github.com/gecapistrano/museum-engine
- **Yet Another React Lightbox**: https://yet-another-react-lightbox.com/documentation

## Experience design

1. **Title screen.** HTML overlay with exhibition title, subtitle and thesis wall text, plus an "Enter the exhibition" button. The 3D room is visible, dimmed, behind it.
2. **Guided tour (primary navigation).** An ordered list of camera stops: room intros, then each object, then the conclusion. The camera glides smoothly between stops. No WASD walking in v1.
3. **At each object stop.** The camera faces the object at eye height. An HTML label panel shows the stop number, title, identification lines (date, maker, place, material, credit), the interpretive label, a "Look closer" button, and Previous / Next. On desktop the panel sits to the right; on phones it's a bottom sheet.
4. **Room intros.** Entering a room shows its title and short intro text as an overlay at that stop.
5. **Navigation.** Previous / Next buttons, ← / → keys, an "Object 3 of 7" counter, clicking an object jumps to its stop, and every stop has its own URL hash (for example `#/object/join-or-die`) so links and refresh work. Optional mini floor plan.
6. **Limited look-around.** At a stop, the visitor may drag to look around a little (clamp the angles with CameraControls limits), then snap back on Next.
7. **Look closer.** Opens the full-resolution image in the lightbox with zoom and a caption.
8. **Conclusion and credits.** A final stop with conclusion text, then a sources and image-credits screen.
9. **List view.** A toggle to a plain HTML page listing every object with its image and full label. Show it automatically if WebGL isn't available.

## Visual direction (starting point; I'll adjust)

- A calm, dark gallery: deep grey walls, a softly reflective floor (`MeshReflectorMaterial` with blur and low reflection strength), warm spotlights on each object, gentle environment lighting.
- Rooms built from simple boxes and planes in code; doorways cut between rooms. 1 unit = 1 metre; eye height 1.6 m; ceiling about 4 m; object centres about 1.5 m.
- Two object display modes:
  - `frame` — flat items (documents, prints, maps, paintings): photo on a plane sized to the image's aspect ratio, with a thin frame and mat.
  - `plinth` — three-dimensional artifacts (coins, pottery, tools): a background-removed PNG on a plane standing on a pedestal box, facing the stop.
- Fonts: Libre Caslon Display for titles, Libre Caslon Text for labels, Inter for interface text (Google Fonts). Placeholders only.
- All readable text lives in HTML overlays, never as 3D text. Body text at least 16 px; overlay contrast at least 4.5:1.

## Content

Fill these in. Until I do, use placeholders marked `[PLACEHOLDER]`.

- Exhibition title: [PLACEHOLDER]
- Subtitle: [PLACEHOLDER]
- Thesis (intro wall text, 80–150 words): [PLACEHOLDER]
- Rooms (one per step of the argument), each with a title and 40–80-word intro: [PLACEHOLDER]
- Objects, in argument order: [PLACEHOLDER]
- Conclusion (60–120 words): [PLACEHOLDER]
- Sources and image credits: [PLACEHOLDER]

### Content schema — `src/content/exhibition.json`

```json
{
  "title": "Exhibition title",
  "subtitle": "Subtitle",
  "thesis": "Intro wall text…",
  "conclusion": "Conclusion text…",
  "rooms": [
    { "id": "room-1", "title": "Room title", "intro": "Room intro text…" }
  ],
  "objects": [
    {
      "id": "object-slug",
      "room": "room-1",
      "title": "Object title",
      "date": "1754",
      "maker": "Maker or attribution",
      "place": "Place made or published",
      "material": "Material / medium",
      "credit": "Collection, image rights",
      "label": "Interpretive label, 50–150 words…",
      "alt": "Description of the image for screen readers",
      "image": "images/object-slug.webp",
      "imageFull": "images/full/object-slug.jpg",
      "display": "frame",
      "widthMeters": 0.8
    }
  ],
  "sources": ["Citation 1", "Citation 2"]
}
```

- Images live in `public/images/`: page-size versions at most 2048 px on the long edge (WebP), and optional full-resolution versions in `public/images/full/` for "Look closer".
- Object positions are computed automatically from room and order: objects hang along each room's walls in order, and each camera stop sits a fixed distance in front of its object. Allow optional manual overrides later (`wall`, `position`) so I can tune the arrangement — the arrangement carries the argument.
- Validate the JSON at load time and show a clear on-screen error if a field or image is missing.
- Until real photos exist, generate placeholder images showing the object number and title.

## Suggested structure

```
src/
  main.jsx
  App.jsx
  content/
    exhibition.json
    loadContent.js          validation and defaults
  lib/
    layout.js               room geometry, object positions, camera stops
    useTourHash.js          current stop <-> URL hash
  scene/
    Museum.jsx              Canvas, lights, environment, Suspense
    Room.jsx                floor, walls, ceiling, doorways
    ArtworkFrame.jsx        frame display mode
    PlinthObject.jsx        plinth display mode
    CameraRig.jsx           CameraControls and stop transitions
  ui/
    TitleScreen.jsx
    LabelPanel.jsx
    RoomIntro.jsx
    NavBar.jsx
    Minimap.jsx             optional
    LookCloser.jsx          lightbox
    ListView.jsx
    Loading.jsx
public/
  images/
  images/full/
```

## Performance budget

- At most about 6 real lights; shadows off, or one shadow-casting light at most.
- Textures at most 2048 px, preloaded with `useTexture` behind Suspense and a loading screen.
- Canvas `dpr={[1, 2]}`; reflector resolution 512–1024.
- Target 60 fps on a mid-range laptop and smooth enough on a recent phone. Test phones with `npm run dev -- --host`.

## Accessibility

- Every control is a real `<button>` or `<a>` with an accessible name; full keyboard support (← / →, Enter, Esc); visible focus.
- `prefers-reduced-motion`: camera jumps instead of gliding, and no ambient motion.
- `alt` text for every image; the List view contains all content.
- Overlay text contrast at least 4.5:1.

## Build stages (stop after each)

1. **Scaffold.** Vite + React, dependencies, folder structure, placeholder content and images. One room with floor and walls, one framed object, temporary orbit controls for debugging. Runs with `npm run dev`.
2. **Camera tour.** Stops computed in `layout.js`, CameraControls glides, Previous / Next buttons and arrow keys, URL hash per stop, click an object to go to it.
3. **Labels and wall text.** Title screen, LabelPanel, room intros, counter, conclusion stop.
4. **Full exhibition.** All rooms and doorways, auto-layout from the JSON, plinth display mode, spotlights, reflective floor, environment lighting.
5. **Look closer, List view, loading screen, WebGL fallback.**
6. **Polish.** Phone layout (bottom-sheet labels), reduced motion, performance pass, optional minimap, credits screen.
7. **Deploy.** Configure Vite `base` for GitHub Pages, add a GitHub Actions workflow that builds and deploys `dist`, and write a README explaining how to edit content and redeploy.

## Commands

- `npm install` — install dependencies
- `npm run dev` — local dev server (usually http://localhost:5173)
- `npm run dev -- --host` — also reachable from a phone on the same Wi-Fi
- `npm run build` — production build into `dist/`
- `npm run preview` — preview the production build locally

## Definition of done

- At least 5 objects with complete labels, plus intro, room intros and conclusion.
- Works in current Chrome, Safari and Firefox on desktop, and on a phone.
- Deployed to GitHub Pages with a working public link; refreshing on any stop works.
- All content editable through `exhibition.json` alone.
- List view and WebGL fallback work; no console errors.

## Out of scope for v1 (possible stretch goals)

- Free WASD / first-person walking (later: PointerLockControls or a character controller).
- Ambient audio or narration.
- VR / WebXR.
- 3D models or scans.
- Any backend, CMS or database.
