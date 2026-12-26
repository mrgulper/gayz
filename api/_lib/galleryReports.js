// Reports on what players wrote or posted: a Gallery post (a picture), a
// comment under one, a guestbook line, a bottle (2026-12-25). The game
// leaves out anything with GALLERY_HIDE_AT (GalleryUI.js: 10) reports until
// the owner has looked at it.
//
// POST /api/live { action: 'galleryReport', tok, ...which }
//   tok = their Firebase sign-in, checked with Google, so a report belongs to
//   a real account and each account counts once. Players can't touch the
//   counts themselves (Firestore's rules don't allow it); this writes them.
//   which: { post }, { post, comment }, { book (whose), entry } or { bottle }
//
// In Firestore, next to the thing itself (itemPath in firestoreRest.js):
//   .../reports/{uid}   { reportedAt }
//   and on it: reports (the count), hidden (the owner took it down)
// In the Realtime Database: galleryReportDay/{uid} { d: 'YYYY-MM-DD', n }
//
// For the owner (admin.js): one list with the map, build and TV reports
// (firestoreRest.reports, kinds GALLERY_KINDS; ids: post, post_comment,
// whose_writer_day, writer_day_n). Hide, Unhide (clears its reports, so it
// doesn't vanish again straight away) and Delete for good.
import { ServerError } from './servers.js'
import { accountUid } from './roles.js'
import { galleryReportAlert } from './inbox.js'

// A guess: enough for a real clean-up, too few to bury everybody's posts.
export const REPORTS_A_DAY = 30
export const KIND_WORDS = { gallery: 'Gallery post', comment: 'Gallery comment', guestbook: 'guestbook line', bottle: 'bottle' }
export const GALLERY_KINDS = Object.keys(KIND_WORDS)
const ID_RE = /^[A-Za-z0-9]{1,40}$/
const LINE_RE = /^[A-Za-z0-9]{1,40}_[0-9]{1,6}$/ // writer_day
const BOTTLE_RE = /^[A-Za-z0-9]{1,40}_[0-9]{1,6}_[1-3]$/ // writer_day_n
const matches = (re, v) => typeof v === 'string' && re.test(v)
const needFs = (fs) => { if (!fs) throw new ServerError(503, 'no-firestore') }

// { kind, id } from the owner's tools -> the item, as `which` above.
export function galleryItem({ kind, id } = {}) {
  const [first, ...rest] = String(id ?? '').split('_')
  const item = {
    gallery: { post: String(id ?? ''), comment: '' },
    comment: { post: first, comment: rest.join('_') },
    guestbook: { book: first, entry: rest.join('_') },
    bottle: { bottle: String(id ?? '') },
  }[kind]
  if (!item || !fits(item) || (kind === 'comment' && !item.comment)) throw new ServerError(400, 'bad-request')
  return item
}

function fits({ post, comment, book, entry, bottle }) {
  if (bottle !== undefined) return matches(BOTTLE_RE, bottle)
  if (book !== undefined) return matches(ID_RE, book) && matches(LINE_RE, entry)
  return matches(ID_RE, post) && (comment === '' || matches(ID_RE, comment))
}

export async function galleryReport(db, fs, { tok, post, comment = '', book, entry, bottle } = {}, now = Date.now()) {
  const item = bottle !== undefined ? { bottle } : book !== undefined ? { book, entry } : { post, comment }
  if (!fits(item)) throw new ServerError(400, 'bad-request')
  needFs(fs)
  const uid = await accountUid(tok)
  if (!uid) throw new ServerError(401, 'sign-in')
  const found = await fs.galleryGet(item, uid)
  if (!found) throw new ServerError(404, 'gone')
  if (found.by === uid) throw new ServerError(400, 'own')
  if (found.already) return { ok: true, already: true }
  // Today's share, taken before writing so two at once can't slip past it.
  const d = new Date(now).toISOString().slice(0, 10)
  let ok = false
  await db.transaction(`galleryReportDay/${uid}`, (cur) => {
    const n = cur?.d === d ? Math.max(0, Math.floor(Number(cur.n) || 0)) : 0
    ok = n < REPORTS_A_DAY
    return ok ? { d, n: n + 1 } : undefined
  })
  if (!ok) throw new ServerError(429, 'too-many')
  if (!(await fs.galleryAddReport(item, uid, now))) return { ok: true, already: true }
  const kind = item.bottle ? 'bottle' : item.book ? 'guestbook' : item.comment ? 'comment' : 'gallery'
  const id = Object.values(item).filter(Boolean).join('_')
  await galleryReportAlert(db, { key: `${kind}_${id}`, what: KIND_WORDS[kind], text: found.text, name: found.name, count: found.reports + 1 }, now).catch(() => {})
  return { ok: true }
}

// --- The owner's side ---

export async function galleryHide(db, fs, { kind, id, hide } = {}) {
  needFs(fs)
  const item = galleryItem({ kind, id })
  if (hide === false) {
    await fs.galleryClearReports(item)
    await db.update({ [`reportChecks/${kind}_${id}`]: null })
  } else {
    await fs.galleryTakeDown(item)
  }
  return { ok: true }
}

export async function galleryDelete(db, fs, { kind, id } = {}) {
  needFs(fs)
  await fs.galleryRemove(galleryItem({ kind, id }))
  await db.update({ [`reportChecks/${kind}_${id}`]: null })
  return { ok: true }
}
