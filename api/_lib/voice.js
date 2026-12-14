// Friends Voice Chat on servers (2026-12-14, Twentieth idea list #10;
// the browser side is src/game/FriendVoice.js). Gaymi's safety picks:
// signed-in players only (+ an "I am 13 or older" tick in the game),
// friends only, Mute + Report (no sound is ever recorded or stored), voice
// goes straight between the two friends' browsers (the Terms and Privacy
// Policy say so: each can see the other's internet address), open mic
// with an on/off button.
//
// This server never touches the sound. It only checks who may talk to
// whom and passes the browsers' "how to reach me" notes (WebRTC offers
// and answers) between them, riding along with each server sync:
//
//   body.voice = { on, tok?, fr: [friend uids], sig: [{ to, k, d }] }
//   out.voice  = { ok, peers: [{ pid, uid }], sig: [{ from, k, d }], need? }
//
// - A player's account (uid) comes from their Firebase sign-in token
//   (`tok`), checked with Google once and then remembered for this server -
//   so nobody can pretend to be someone else's friend.
// - Two players are voice peers only when BOTH have voice on, each lists
//   the other's account as a friend, and neither is muted by the team
//   (admin.js isMuted, like chat).
// - Notes only travel between voice peers.
//
// Layout: serverVoice/{serverId}/{pid} { uid, fr: [uid...], t, q: { key: { from, k, d } } }
// (cleared when the player leaves or the server goes, servers.js).
import { isMuted } from './admin.js'

// The game's public web key (the same one in src/game/CloudSync.js - it
// only names the project, it is not a secret).
const WEB_API_KEY = 'AIzaSyCCA9e3NAWk6MQJS-pnl-Lzq1Yn3nCZwVY'
// No voice sync for this long: that player's voice is off.
export const VOICE_STALE_MS = 15000
const UID_RE = /^[A-Za-z0-9:_-]{6,128}$/
const FRIENDS_MAX = 300
const SIG_MAX = 6
const SDP_MAX = 16000

// Tests swap this for a fake (tests/servers.spec.js).
let lookup = async (idToken) => {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${WEB_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  })
  if (!res.ok) return null
  const data = await res.json().catch(() => null)
  const user = data?.users?.[0]
  // Guest (anonymous) accounts don't count as signed in.
  if (!user || (!user.providerUserInfo?.length && !user.email && !user.customAuth)) return null
  return typeof user.localId === 'string' ? user.localId : null
}
export function setVoiceLookupForTests(fn) {
  lookup = fn
}

const cleanFriends = (v) => (Array.isArray(v) ? [...new Set(v.filter((u) => typeof u === 'string' && UID_RE.test(u)))].slice(0, FRIENDS_MAX) : [])
const key = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

// One sync's voice part. -> { out, updates } (updates go in the sync's
// own db.update).
export async function voiceSync(db, { serverId, playerId, server, live = null, voice, now = Date.now() }) {
  const base = `serverVoice/${serverId}`
  const updates = {}
  const all = (await db.get(base)) || {}
  const mine = all[playerId]
  if (!voice?.on || server.players?.[playerId]?.ghost) {
    if (mine) updates[`${base}/${playerId}`] = null
    return { out: { ok: false, peers: [], sig: [] }, updates }
  }
  // Muted by the team (Console): no voice either.
  const realPid = await db.get(`serverPids/${serverId}/${playerId}`)
  if (realPid && (await isMuted(db, realPid, now))) {
    if (mine) updates[`${base}/${playerId}`] = null
    return { out: { ok: false, peers: [], sig: [], need: 'muted' }, updates }
  }
  let uid = typeof mine?.uid === 'string' ? mine.uid : null
  if (!uid && typeof voice.tok === 'string' && voice.tok.length < 5000) uid = await lookup(voice.tok).catch(() => null)
  if (!uid) return { out: { ok: false, peers: [], sig: [], need: 'signin' }, updates }
  const fr = cleanFriends(voice.fr)
  updates[`${base}/${playerId}/uid`] = uid
  updates[`${base}/${playerId}/fr`] = fr
  updates[`${base}/${playerId}/t`] = now
  // Voice peers: both on, both alive in this server, friends both ways.
  const peers = []
  for (const [pid, v] of Object.entries(all)) {
    if (pid === playerId || !v || typeof v.uid !== 'string' || v.uid === uid) continue
    if (!(now - (Number(v.t) || 0) < VOICE_STALE_MS)) continue
    const p = server.players?.[pid]
    // (Someone who went quiet is being dropped in this same sync.)
    if (!p || p.ghost || (live && !live.has(pid))) continue
    if (!fr.includes(v.uid) || !Array.isArray(v.fr) || !v.fr.includes(uid)) continue
    peers.push({ pid, uid: v.uid })
  }
  const peerPids = new Set(peers.map((p) => p.pid))
  // Notes to send: only to voice peers.
  for (const s of (Array.isArray(voice.sig) ? voice.sig : []).slice(0, SIG_MAX)) {
    if (!s || !peerPids.has(s.to) || !['o', 'a', 'x'].includes(s.k)) continue
    const d = typeof s.d === 'string' ? s.d.slice(0, SDP_MAX) : ''
    updates[`${base}/${s.to}/q/${key()}`] = { from: playerId, k: s.k, d }
  }
  // Notes for me: hand over (from peers only) and clear.
  const sig = []
  for (const [k, n] of Object.entries(mine?.q || {})) {
    if (n && peerPids.has(n.from)) sig.push({ from: n.from, k: n.k, d: typeof n.d === 'string' ? n.d : '' })
    updates[`${base}/${playerId}/q/${k}`] = null
  }
  return { out: { ok: true, peers, sig }, updates }
}
