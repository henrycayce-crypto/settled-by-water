import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Museum from './scene/Museum'
import ObjectViewer from './ui/ObjectViewer'
import StopBar from './ui/StopBar'
import { ObjectLabel, WallText, shown } from './ui/TextPanels'
import { loadContent, checkImages } from './content/loadContent'
import { layoutObjects, layoutStops, OVERVIEW, VIDEO_STOP } from './lib/layout'
import useTourHash from './lib/useTourHash'

const { content, errors: schemaErrors } = loadContent()

function ContentError({ errors }) {
  return (
    <div className="content-error" role="alert">
      <h1>Exhibition content has problems</h1>
      <p>Fix these in <code>src/content/exhibition.json</code> or <code>public/images/</code>:</p>
      <ul>
        {errors.map((e) => <li key={e}>{e}</li>)}
      </ul>
    </div>
  )
}

export default function App() {
  const [imageErrors, setImageErrors] = useState([])
  const [imagesChecked, setImagesChecked] = useState(false)
  // id of the object open in the 3D viewer. Debug: ?view=<id> opens it on load
  // (handy for screenshots; replaced by URL hashes in stage 2).
  const [viewing, setViewing] = useState(() => new URLSearchParams(window.location.search).get('view'))
  const closeViewer = useCallback(() => setViewing(null), [])

  // Viewing positions: the overview, then one at each object in walking order.
  const stops = useMemo(() => {
    if (!content) return []
    const placements = layoutObjects(content.objects)
    const objectStops = layoutStops(content.objects, placements).map((s) => {
      const i = content.objects.findIndex((o) => o.id === s.id)
      return { ...s, object: content.objects[i], number: i + 1, wall: placements[i].wall } // number = place in the walking order
    })
    // The video screen is on the far wall, so its stop comes where the walk
    // turns from the right wall to the left wall (when there is a video).
    const at = objectStops.findIndex((s) => s.wall === 'left')
    if (content.projection?.video) objectStops.splice(at < 0 ? objectStops.length : at, 0, VIDEO_STOP)
    return [{ id: null, ...OVERVIEW }, ...objectStops]
  }, [])
  const [stopId, goToId] = useTourHash()
  const index = Math.max(0, stops.findIndex((s) => s.id === stopId))
  // id of the object whose wall label the visitor has stepped up to read
  // Debug: ?read=<id> opens that label on load (for screenshots).
  const [readingId, setReadingId] = useState(() => new URLSearchParams(window.location.search).get('read'))
  const goTo = useCallback((i) => {
    if (i < 0 || i >= stops.length) return
    setReadingId(null)
    goToId(stops[i].id)
  }, [stops, goToId])
  // Clicking a label (anywhere in the room) goes to that object and reads it.
  const read = useCallback((id) => {
    setReadingId(id)
    if (id) goToId(id)
  }, [goToId])
  // Leaving the stop another way (browser Back, a link) closes the label.
  useEffect(() => {
    setReadingId((r) => (r && r !== stopId ? null : r))
  }, [stopId])

  // ← / → step through the positions (not while the object viewer is open).
  useEffect(() => {
    const onKey = (e) => {
      if (viewing || e.altKey || e.metaKey || e.ctrlKey) return
      if (e.key === 'Escape' && readingId) setReadingId(null)
      else if (e.key === 'ArrowRight') goTo(index + 1)
      else if (e.key === 'ArrowLeft') goTo(index - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [viewing, index, goTo, readingId])

  useEffect(() => {
    if (!content) return
    checkImages(content).then((errs) => {
      setImageErrors(errs)
      setImagesChecked(true)
    })
  }, [])

  if (schemaErrors.length) return <ContentError errors={schemaErrors} />
  if (imageErrors.length) return <ContentError errors={imageErrors} />
  if (!imagesChecked) return null

  return (
    <>
      <Museum content={content} stop={stops[index]} readingId={readingId} onRead={read}
        onSelectObject={setViewing} paused={viewing !== null} />
      <div className="debug-badge">Drag to look around · scroll to zoom</div>
      {stops[index].object ? (
        <>
          {/* the label is drawn on the wall; this button reaches it by keyboard */}
          <div className="read-controls">
            {readingId
              ? <>
                  <span className="read-hint">Scroll or drag to read</span>
                  <button type="button" className="read-button" onClick={() => setReadingId(null)}>Step back <span aria-hidden="true">(Esc)</span></button>
                </>
              : <button type="button" className="read-button" onClick={() => read(stops[index].id)}>Read the label</button>}
          </div>
          {/* screen readers get the label as text */}
          <section className="sr-only" aria-live="polite" aria-label="Object label">
            <ObjectLabel object={stops[index].object} number={stops[index].number} />
          </section>
        </>
      ) : stops[index].video ? (
        shown(content.projection?.caption) && <p className="video-caption">{shown(content.projection.caption)}</p>
      ) : <WallText content={content} />}
      <StopBar stops={stops} index={index} onGo={goTo} />
      {viewing && (
        <Suspense fallback={null}>
          <ObjectViewer object={content.objects.find((o) => o.id === viewing)} onClose={closeViewer} />
        </Suspense>
      )}
    </>
  )
}
