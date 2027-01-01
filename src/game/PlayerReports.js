// Reporting what another player wrote (guestbook lines, bottles -
// SocialNotes.js). Whoever reports something never sees it again, from the
// first tap; REPORT_HIDE_AT different players hide it for everyone until the
// team looks at it. Counted on the server (api/_lib/galleryReports.js), one
// per account.
import { t } from './i18n.js'

export const REPORT_HIDE_AT = 10
const REPORTED_KEY = 'gayz-gallery-reported' // (its name from before)
const REPORTED_MAX = 300

export function reportedIds() {
  try {
    const list = JSON.parse(localStorage.getItem(REPORTED_KEY) || '[]')
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

function noteReported(id) {
  try { localStorage.setItem(REPORTED_KEY, JSON.stringify([...reportedIds().filter((x) => x !== id), id].slice(-REPORTED_MAX))) } catch { /* storage full or blocked */ }
}

// May everyone see it, and did this player not report it? `mine`: the ids
// from reportedIds(), read once for a whole list.
export const reportShown = (item, id, mine) => item.hidden !== true && (Number(item.reports) || 0) < REPORT_HIDE_AT && !mine.includes(id)

// `id`: its name on this device's list.
export async function reportOnce(game, id, send) {
  noteReported(id)
  if (!game._cloudUid) return game._showHomepageToast(t('galleryReportHidden'))
  let key = 'galleryReported'
  try {
    await send()
  } catch (err) {
    key = err?.code === 'too-many' ? 'galleryReportLimit' : 'galleryReportFailed'
  }
  game._showHomepageToast(t(key))
}
