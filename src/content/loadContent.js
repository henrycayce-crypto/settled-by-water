// Loads exhibition.json, fills defaults, and collects every problem so the
// app can show a clear on-screen error instead of a blank screen.
import raw from './exhibition.json'

const REQUIRED_TOP = ['title', 'subtitle', 'thesis', 'conclusion']
const REQUIRED_ROOM = ['id', 'title', 'intro']
const REQUIRED_OBJECT = [
  'id', 'room', 'title', 'date', 'maker', 'place', 'material',
  'credit', 'label', 'alt', 'image',
]
const DISPLAY_MODES = ['frame', 'plinth']

const isBlank = (v) => typeof v !== 'string' || v.trim() === ''

export function validateContent(data) {
  const errors = []

  for (const key of REQUIRED_TOP) {
    if (isBlank(data[key])) errors.push(`Missing "${key}"`)
  }
  if (!Array.isArray(data.rooms) || data.rooms.length === 0) errors.push('"rooms" must be a non-empty list')
  if (!Array.isArray(data.objects) || data.objects.length === 0) errors.push('"objects" must be a non-empty list')
  if (errors.length) return errors

  const roomIds = new Set()
  data.rooms.forEach((room, i) => {
    for (const key of REQUIRED_ROOM) {
      if (isBlank(room[key])) errors.push(`rooms[${i}]: missing "${key}"`)
    }
    if (roomIds.has(room.id)) errors.push(`rooms[${i}]: duplicate id "${room.id}"`)
    roomIds.add(room.id)
  })

  const objectIds = new Set()
  data.objects.forEach((obj, i) => {
    const where = `objects[${i}]${obj.id ? ` (${obj.id})` : ''}`
    for (const key of REQUIRED_OBJECT) {
      if (isBlank(obj[key])) errors.push(`${where}: missing "${key}"`)
    }
    if (obj.id && !/^[a-z0-9-]+$/.test(obj.id)) errors.push(`${where}: id must use only lowercase letters, numbers and hyphens (it becomes the URL)`)
    if (objectIds.has(obj.id)) errors.push(`${where}: duplicate id "${obj.id}"`)
    objectIds.add(obj.id)
    if (obj.room && !roomIds.has(obj.room)) errors.push(`${where}: room "${obj.room}" doesn't match any room id`)
    if (obj.display && !DISPLAY_MODES.includes(obj.display)) errors.push(`${where}: display must be "frame" or "plinth"`)
    if (obj.wall != null && !['door-right', 'right', 'left', 'door-left'].includes(obj.wall)) errors.push(`${where}: wall must be "door-right", "right", "left" or "door-left"`)
    if (obj.wall != null && obj.display === 'plinth') errors.push(`${where}: "wall" only applies to framed objects`)
    if (obj.widthMeters != null && !(obj.widthMeters > 0)) errors.push(`${where}: widthMeters must be a positive number`)
    if (obj.model != null && !/\.glb$/i.test(obj.model)) errors.push(`${where}: model must be a .glb file`)
    if (obj.model && obj.display !== 'plinth') errors.push(`${where}: a 3D model needs "display": "plinth"`)
    if (obj.modelScale != null && !(obj.modelScale > 0)) errors.push(`${where}: modelScale must be a positive number`)
  })

  return errors
}

function withDefaults(data) {
  return {
    ...data,
    sources: data.sources ?? [],
    objects: data.objects.map((obj) => ({
      display: 'frame',
      widthMeters: 0.8,
      modelScale: 1,
      imageFull: obj.image,
      ...obj,
    })),
  }
}

/** Resolve a path from exhibition.json against the site's base URL. */
export const assetUrl = (path) => import.meta.env.BASE_URL + path.replace(/^\//, '')

/** Check that every image and model file exists. Resolves to a list of errors. */
export async function checkImages(content) {
  const paths = content.objects.flatMap((o) => [o.image, o.imageFull])
  const unique = [...new Set(paths)]
  const models = content.objects.filter((o) => o.model).map((o) => o.model)
  const modelErrors = await Promise.all(
    models.map((m) =>
      fetch(assetUrl(m), { method: 'HEAD' })
        .then((r) => (r.ok ? null : `Model not found: public/${m}`))
        .catch(() => `Model not found: public/${m}`),
    ),
  )
  const results = await Promise.all(
    unique.map(
      (p) =>
        new Promise((resolve) => {
          const img = new Image()
          img.onload = () => resolve(null)
          img.onerror = () => resolve(`Image not found: public/${p}`)
          img.src = assetUrl(p)
        }),
    ),
  )
  return [...results, ...modelErrors].filter(Boolean)
}

export function loadContent() {
  const errors = validateContent(raw)
  return errors.length ? { content: null, errors } : { content: withDefaults(raw), errors: [] }
}
