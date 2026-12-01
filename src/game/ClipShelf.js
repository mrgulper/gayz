// Clip Shelf (2026-11-30, Movie Maker; Gaymi picked "both": clips the game
// keeps + video files from your device). Save Clip / Replay Clip still
// download the file as before; ClipMaker.js also hands each video here so
// Movie Maker (MovieMaker.js) can join them. Like the Photo Album
// (PhotoAlbum.js) they live in IndexedDB on this device only - videos are
// far too big for localStorage or Cloud Save. GIF clips are not kept
// (a movie needs video). No IndexedDB: kept until the page closes.
export const MAX_SHELF = 6 // guess: the last 6 clips
export const SHELF_MAX_BYTES = 60 * 1024 * 1024 // one clip at most (60 s at 4 Mbit is ~30 MB)
const DB_NAME = 'gayz-clip-shelf'
const STORE = 'clips'

let _mem = [] // the fallback: { id, ts, seconds, name, blob }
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

function run(db, mode, fn) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode)
      const out = fn(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(out?.result)
      tx.onerror = tx.onabort = () => resolve(undefined)
    } catch {
      resolve(undefined)
    }
  })
}

const isVideo = (b) => typeof Blob !== 'undefined' && b instanceof Blob && b.size > 0 && b.size <= SHELF_MAX_BYTES && /^video\//.test(b.type || 'video/webm')
const clean = (list) => (Array.isArray(list) ? list : []).filter((c) => c && Number.isFinite(c.id) && isVideo(c.blob))
  .map((c) => ({ id: c.id, ts: Number(c.ts) || 0, seconds: Math.max(0, Math.round(Number(c.seconds) || 0)), name: String(c.name || '').slice(0, 80), blob: c.blob }))

// Keeps a saved video clip; the oldest past MAX_SHELF go.
export async function keepClip(blob, seconds, name) {
  if (!isVideo(blob)) return false
  const item = { ts: Date.now(), seconds: Math.round(Number(seconds) || 0), name: String(name || ''), blob }
  const db = await openDb()
  if (!db) {
    _mem.push({ id: (_mem.at(-1)?.id || 0) + 1, ...item })
    _mem = _mem.slice(-MAX_SHELF)
    return true
  }
  await run(db, 'readwrite', (s) => s.add(item))
  const keys = ((await run(db, 'readonly', (s) => s.getAllKeys())) || []).sort((a, b) => a - b)
  const old = keys.slice(0, Math.max(0, keys.length - MAX_SHELF))
  if (old.length) await run(db, 'readwrite', (s) => { for (const k of old) s.delete(k) })
  return true
}

// The kept clips, newest first: [{ id, ts, seconds, name, blob }].
export async function listClips() {
  const db = await openDb()
  const list = db ? await run(db, 'readonly', (s) => s.getAll()) : _mem
  return clean(list).sort((a, b) => b.id - a.id).slice(0, MAX_SHELF)
}

export async function forgetClip(id) {
  _mem = _mem.filter((c) => c.id !== id)
  const db = await openDb()
  if (db) await run(db, 'readwrite', (s) => s.delete(id))
}

// Tests only: empty the shelf.
export async function clearClips() {
  _mem = []
  const db = await openDb()
  if (db) await run(db, 'readwrite', (s) => s.clear())
}
