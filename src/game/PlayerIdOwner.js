// My Player ID belongs to my account (2026-12-26). Signed in, the game asks
// the server once per device to put the ID it uses on the account, right
// before the stats (which show it to everyone) go online. From then on only
// this account can report, vote, pick up gifts or read the team's answers
// with it (api/_lib/whoAsks.js).
import { liveCall } from './LiveConfig.js'

const CLAIMED_KEY = 'gayz-id-claimed'
const ID_RE = /^[A-Z0-9]{5,10}$/

// Firebase sign-in token of the signed-in account (null for guests).
export async function signInToken() {
  if (typeof window !== 'undefined' && window.__roleTokenForTests) return window.__roleTokenForTests
  try {
    const { ensureApp } = await import('./CloudSync.js')
    const { auth } = await ensureApp()
    return auth?.currentUser && !auth.currentUser.isAnonymous ? await auth.currentUser.getIdToken() : null
  } catch {
    return null
  }
}

// { tok } to go along with a call, {} for guests. Firebase is only loaded for
// somebody who's signed in.
export async function withToken(game) {
  const tok = game?._cloudUid ? await signInToken() : null
  return tok ? { tok } : {}
}

let asking = null
// Resolves true once it's settled (also when the ID turned out to be
// somebody else's: asked again the next day).
export function claimMyId(game) {
  if (asking) return asking
  asking = claim(game).catch(() => false).finally(() => { asking = null })
  return asking
}

async function claim(game) {
  const uid = game?._cloudUid
  const pid = game?.settings?.playerId
  if (!uid || typeof pid !== 'string' || !ID_RE.test(pid)) return false
  const mark = `${uid} ${pid}`
  const today = `${mark} ${new Date().toDateString()}`
  let had = null
  try { had = localStorage.getItem(CLAIMED_KEY) } catch { /* blocked: asked every time */ }
  if (had === mark || had === today) return true
  const tok = await signInToken()
  if (!tok) return false
  const r = await liveCall({ action: 'claimId', tok, pid })
  try { localStorage.setItem(CLAIMED_KEY, r?.ok && r.own !== false ? mark : today) } catch { /* blocked */ }
  return true
}

// The Shop's: a Player ID nobody has yet. Throws 'taken'.
export async function buyPlayerId(id) {
  const tok = await signInToken()
  if (!tok) throw new Error('signin')
  await liveCall({ action: 'claimId', tok, pid: id, buy: true })
}
