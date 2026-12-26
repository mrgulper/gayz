// Gallery reports (2026-12-25): a player reports a post (a picture) or a
// comment under one. The game leaves out anything with GALLERY_HIDE_AT
// (GalleryUI.js: 10) reports until the owner has looked at it.
//
// POST /api/live { action: 'galleryReport', tok, post, comment? }
//   tok = their Firebase sign-in, checked with Google, so a report belongs to
//   a real account and each account counts once. Players can't touch the
//   counts themselves (Firestore's rules don't allow it); this writes them.
//
// In Firestore, next to the post or the comment:
//   gallery/{post}/reports/{uid}                      { reportedAt }
//   gallery/{post}/comments/{comment}/reports/{uid}   { reportedAt }
//   and on the post or comment itself: reports (the count), hidden (the
//   owner took it down)
// In the Realtime Database: galleryReportDay/{uid} { d: 'YYYY-MM-DD', n }
//
// For the owner (admin.js): one list with the map, build and TV reports
// (firestoreRest.reports, kinds 'gallery' and 'comment'; a comment's id is
// post_comment). Hide, Unhide (clears its reports, so it doesn't vanish
// again straight away) and Delete for good.
import { ServerError } from './servers.js'
import { accountUid } from './roles.js'
import { galleryReportAlert } from './inbox.js'

// A guess: enough for a real clean-up, too few to bury everybody's posts.
export const REPORTS_A_DAY = 30
export const GALLERY_KINDS = ['gallery', 'comment']
const ID_RE = /^[A-Za-z0-9]{1,40}$/
const needFs = (fs) => { if (!fs) throw new ServerError(503, 'no-firestore') }

// { kind, id } from the owner's tools -> { post, comment ('' for a post) }.
export function galleryItem({ kind, id } = {}) {
  const [post, comment = '', ...more] = String(id ?? '').split('_')
  const ok = !more.length && ID_RE.test(post) && (kind === 'comment' ? ID_RE.test(comment) : kind === 'gallery' && !comment)
  if (!ok) throw new ServerError(400, 'bad-request')
  return { post, comment }
}

export async function galleryReport(db, fs, { tok, post, comment = '' } = {}, now = Date.now()) {
  const idOk = (id) => typeof id === 'string' && ID_RE.test(id)
  if (!idOk(post) || (comment !== '' && !idOk(comment))) throw new ServerError(400, 'bad-request')
  needFs(fs)
  const uid = await accountUid(tok)
  if (!uid) throw new ServerError(401, 'sign-in')
  const item = { post, comment }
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
  await galleryReportAlert(db, { ...item, text: found.text, name: found.name, count: found.reports + 1 }, now).catch(() => {})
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
