/**
 * Readable text overlays: the exhibition's wall text at the overview
 * position (a <details> element, so visitors can fold it away), and the
 * object label used by the 3D viewer and the screen-reader copy of each
 * wall label. Content still marked [PLACEHOLDER] is left out.
 */

import { shown, identLines } from '../lib/labelText'

export { shown, identLines }

const paragraphs = (text, className) =>
  shown(text).split('\n\n').filter(Boolean).map((para) => <p className={className} key={para}>{para}</p>)

/** Title, identification lines, interpretive label and credit for one object. */
export function ObjectLabel({ object, number, showHeading = true }) {
  const credit = shown(object.credit)
  const body = paragraphs(object.label, 'panel-body')
  return (
    <>
      {showHeading && (
        <>
          {number != null && <p className="panel-kicker">Display {number}</p>}
          <h2 className="panel-title">{shown(object.title) || 'Untitled'}</h2>
          <p className="panel-ident">{identLines(object).map((l) => <span key={l}>{l}</span>)}</p>
        </>
      )}
      {body.length ? body : <p className="panel-pending">Interpretive label in progress.</p>}
      {credit && <p className="panel-credit">{credit}</p>}
    </>
  )
}

export function WallText({ content }) {
  return (
    <details className="text-panel wall-panel" open>
      <summary>Wall text</summary>
      <div className="panel-scroll">
        <h1 className="panel-title wall-title">{shown(content.title)}</h1>
        {shown(content.subtitle) && <p className="panel-subtitle">{shown(content.subtitle)}</p>}
        {paragraphs(content.thesis, 'panel-body')}
      </div>
    </details>
  )
}
