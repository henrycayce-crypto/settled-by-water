// Helpers for showing exhibition text: anything still marked [PLACEHOLDER]
// in exhibition.json is left out, so unfinished fields never appear.

/** The text with any "[PLACEHOLDER] …" part removed ('' if nothing is left). */
export function shown(text) {
  if (!text) return ''
  return text.replace(/\s*\[PLACEHOLDER\][^.]*\.?/g, '').trim()
}

/**
 * Tombstone lines in the course's fixed order: culture (`maker`), findspot
 * (`place`), date, materials, dimensions. The title comes before and the
 * credit line after.
 */
export function identLines(object) {
  return [object.maker, object.place, object.date, object.material, object.dimensions].map(shown).filter(Boolean)
}
