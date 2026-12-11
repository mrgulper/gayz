// Your last Photo Mode pictures, kept on this device for the camp's Photo
// Jigsaw (MiniJigsaw.js in the Minigames tab; first a camp table, 2026-11-29, ten-ideas batch 7; Gaymi's pick:
// "keep the last 6 photos").
//
// Photo Mode still downloads every picture as before; PlaySpectate.savePhoto
// also hands a copy here (a smaller JPEG). They live in IndexedDB, not
// localStorage: a few photos would fill localStorage, and every `gayz-` key
// there goes up with Cloud Save. So these never leave the device. No
// IndexedDB (private window, very old browser): kept until the page closes.
export const MAX_PHOTOS = 6
export const PHOTO_WIDTH = 960 // pixels at most
const DB_NAME = 'gayz-photo-album'
const STORE = 'photos'
const IMAGE_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/

let _mem = [] // the fallback: { id, ts, url }
let _dbP = null

function openDb() {
  if (_dbP) return _dbP
  _dbP = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null)
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true })
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return _dbP
}

function all(db) {
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll()
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : [])
      req.onerror = () => resolve([])
    } catch {
      resolve([])
    }
  })
}

// Only real pictures count (anything else stored there is skipped).
const clean = (list) => list.filter((p) => p && Number.isFinite(p.id) && typeof p.url === 'string' && p.url.length < 4e6 && IMAGE_RE.test(p.url))

// A canvas -> a JPEG data URL no wider than PHOTO_WIDTH.
export function shrinkPhoto(canvas) {
  const w = Math.min(PHOTO_WIDTH, canvas.width)
  const c = document.createElement('canvas')
  c.width = w
  c.height = Math.max(1, Math.round((canvas.height * w) / canvas.width))
  c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85)
}

// Keeps a new photo (a canvas or a data URL); the oldest past MAX_PHOTOS go.
export async function rememberPhoto(pic) {
  let url
  try {
    url = typeof pic === 'string' ? pic : shrinkPhoto(pic)
  } catch {
    return false
  }
  if (!IMAGE_RE.test(url)) return false
  const ts = Date.now()
  const db = await openDb()
  if (!db) {
    _mem.push({ id: (_mem.at(-1)?.id || 0) + 1, ts, url })
    _mem = _mem.slice(-MAX_PHOTOS)
    return true
  }
  await new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).add({ ts, url })
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
  const list = (await all(db)).sort((a, b) => a.id - b.id)
  const old = list.slice(0, Math.max(0, list.length - MAX_PHOTOS))
  if (old.length) {
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite')
        for (const p of old) tx.objectStore(STORE).delete(p.id)
        tx.oncomplete = tx.onerror = tx.onabort = () => resolve()
      } catch {
        resolve()
      }
    })
  }
  return true
}

// The kept photos, newest first: [{ id, ts, url }].
export async function listPhotos() {
  const db = await openDb()
  const list = db ? await all(db) : _mem
  return clean(list).sort((a, b) => b.id - a.id).slice(0, MAX_PHOTOS)
}

// Tests only: empty the album.
export async function clearPhotos() {
  _mem = []
  const db = await openDb()
  if (!db) return
  await new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).clear()
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
}
