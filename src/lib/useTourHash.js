import { useCallback, useEffect, useState } from 'react'

/** Stop id from the URL hash: "#/object/<id>" → "<id>"; anything else → null (overview). */
function readHash() {
  const m = window.location.hash.match(/^#\/object\/(.+)$/)
  return m ? decodeURIComponent(m[1]) : null
}

/**
 * The current stop id, kept in sync with the URL hash so every stop has its
 * own link and refreshing stays put. Back / forward buttons move between stops.
 */
export default function useTourHash() {
  const [id, setId] = useState(readHash)
  useEffect(() => {
    const onHash = () => setId(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const go = useCallback((next) => {
    window.location.hash = next ? `/object/${encodeURIComponent(next)}` : '/'
  }, [])
  return [id, go]
}
