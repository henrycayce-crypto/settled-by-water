/**
 * Readable text overlays (HTML, not 3D text): the exhibition's wall text at
 * the overview position, and an object label at each object's position.
 * Each is a <details> element, so visitors can fold it away to see the room.
 * Content still marked [PLACEHOLDER] in exhibition.json is left out.
 */

/** The text with any "[PLACEHOLDER] …" part removed ('' if nothing is left). */
export function shown(text) {
  if (!text) return ''
  return text.replace(/\s*\[PLACEHOLDER\][^.]*\.?/g, '').trim()
}

/** Identification lines: date, maker, place, material, dimensions. */
export function identLines(object) {
  return [object.maker, object.date, object.place, object.material, object.dimensions].map(shown).filter(Boolean)
}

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

export function LabelPanel({ object, number }) {
  return (
    <details className="text-panel label-panel" open>
      <summary>Label</summary>
      <div className="panel-scroll">
        <ObjectLabel object={object} number={number} />
      </div>
    </details>
  )
}
