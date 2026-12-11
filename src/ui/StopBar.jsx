import { useEffect, useRef } from 'react'
import { assetUrl } from '../content/loadContent'

/**
 * Bottom bar of viewing stops: "Overview", then one chip per wall picture.
 * The row scrolls sideways (swipe on a phone); the current chip is kept in view.
 * `stops` is [{ id, object, number }] with id null for the overview; number is
 * the object's place in exhibition.json, so it matches the walking order.
 */
export default function StopBar({ stops, index, onGo }) {
  const current = useRef(null)
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    current.current?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
  }, [index])

  const last = stops.length - 1
  return (
    <nav className="stop-bar" aria-label="Viewing positions">
      <button type="button" className="stop-step" onClick={() => onGo(index - 1)} disabled={index <= 0}
        aria-label="Previous position">‹</button>
      <ol className="stop-list">
        {stops.map((s, i) => (
          <li key={s.id ?? 'overview'}>
            <button type="button" ref={i === index ? current : null}
              className={`stop-chip${i === index ? ' is-current' : ''}`}
              aria-current={i === index ? 'location' : undefined} onClick={() => onGo(i)}>
              {s.object
                ? <img src={assetUrl(s.object.image)} alt="" />
                : <span className="stop-overview-icon" aria-hidden="true">{s.video ? '▶' : '⌂'}</span>}
              <span className="stop-text">
                <span className="stop-num">{s.number ?? ''}</span>
                <span className="stop-title">{s.object ? s.object.title : s.video ? 'Video' : 'Overview'}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <button type="button" className="stop-step" onClick={() => onGo(index + 1)} disabled={index >= last}
        aria-label="Next position">›</button>
    </nav>
  )
}
