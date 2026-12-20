// Achievement Maker (2026-12-20): the owner's own achievements. The lists
// and limits are shared with the game: src/game/AchievementMaker.js (its
// header says what is kept where). admin.js hands the Console's actions
// here and adds the list to every page's publicConfig; live.js passes a
// player's prize claim.
//
//   madeAch/{id}           one achievement (cleanAchBody + prize + at)
//   achGiven/{pid}/{id}    the owner gave it to this player (when)
//   achPaid/{id}/{pid}     its prize was paid to this player (when)
import { cleanAmounts, hasAmounts } from '../../src/game/Currencies.js'
import { ACH_LATE_MS, ACH_MAX, achState, cleanAchBody } from '../../src/game/AchievementMaker.js'
import { cleanGift, newKey, OwnerError } from './ownerPowers.js'

const ID_RE = /^[a-z0-9]{8}$/
const PID_RE = /^[A-Za-z0-9]{4,40}$/
const LIVE_MS = 10000
// "Everyone playing now" stops here (one write each).
export const ACH_GIVE_MOST = 500
const bad = () => new OwnerError('bad-request')
const obj = (v) => (v && typeof v === 'object' ? v : {})
const cleanPrize = (v) => {
  const gift = cleanGift({ ...obj(v), skins: [], text: '' }, new Set())
  return gift && hasAmounts(cleanAmounts(gift)) ? cleanAmounts(gift) : null
}

// One achievement as saved, or null.
export function cleanMadeAch(v) {
  const body = cleanAchBody(v)
  return body && { ...body, prize: cleanPrize(v.prize) }
}

// The owner's list for the Console, newest first.
export async function savedAch(db) {
  return Object.entries(obj(await db.get('madeAch')))
    .filter(([id]) => ID_RE.test(id))
    .map(([id, v]) => ({ id, at: Number(v?.at) || 0, given: Number(v?.given) || 0, paid: Number(v?.paid) || 0, ...cleanMadeAch(v) }))
    .filter((a) => a.name)
    .sort((a, b) => b.at - a.at)
}

export async function saveAch(db, { id, item } = {}, now = Date.now()) {
  const clean = cleanMadeAch(item)
  if (!clean || (id && !ID_RE.test(id))) throw bad()
  const all = obj(await db.get('madeAch'))
  if (id && !all[id]) throw new OwnerError('gone')
  if (!id && Object.keys(all).length >= ACH_MAX) throw new OwnerError('full')
  const key = id || newKey().toLowerCase()
  // Counts carry over an edit.
  const keep = id ? { given: Number(all[id]?.given) || 0, paid: Number(all[id]?.paid) || 0 } : {}
  await db.update({ [`madeAch/${key}`]: { ...clean, ...keep, at: now } })
  return { ok: true, id: key }
}

// Deleting it takes it out of everyone's list (and who got its prize).
export async function deleteAch(db, { id } = {}) {
  if (!ID_RE.test(id)) throw bad()
  await db.update({ [`madeAch/${id}`]: null, [`achPaid/${id}`]: null })
  return { ok: true }
}

// Everyone in a live game now (solo ones too): their Player IDs.
async function playingNow(db, now) {
  const [servers, pids] = await Promise.all([db.get('servers'), db.get('serverPids')])
  const out = new Set()
  for (const [id, s] of Object.entries(obj(servers))) {
    if (!s || s.closed) continue
    for (const [slot, p] of Object.entries(obj(s.players))) {
      const pid = pids?.[id]?.[slot]
      if (p && !p.ghost && !p.own && now - (Number(p.t) || 0) < LIVE_MS && PID_RE.test(pid || '')) out.add(pid)
    }
  }
  return [...out].slice(0, ACH_GIVE_MOST)
}

// The owner hands one out: to one Player ID, or (everyone) to all who are
// playing right now. Their page picks it up with its next config check.
export async function giveAch(db, { id, pid, everyone } = {}, now = Date.now()) {
  if (!ID_RE.test(id)) throw bad()
  const a = await db.get(`madeAch/${id}`)
  if (!cleanMadeAch(a)) throw new OwnerError('gone')
  const to = everyone === true ? await playingNow(db, now) : PID_RE.test(pid || '') ? [pid] : null
  if (!to) throw bad()
  if (!to.length) return { ok: true, n: 0 }
  const updates = { [`madeAch/${id}/given`]: (Number(a.given) || 0) + to.length }
  for (const p of to) updates[`achGiven/${p}/${id}`] = now
  await db.update(updates)
  return { ok: true, n: to.length }
}

// What every page gets (publicConfig): the achievements that have started
// (ended ones too, so a player who earned one keeps seeing it), and which
// ones the owner gave this player.
export function publicAch(all, given, now = Date.now()) {
  const list = Object.entries(obj(all))
    .filter(([id]) => ID_RE.test(id))
    .map(([id, v]) => {
      const a = cleanMadeAch(v)
      return a && achState(a, now) !== 'soon' ? { id, ...a, prize: a.prize ? 1 : 0 } : null
    })
    .filter(Boolean)
    .sort((a, b) => a.from - b.from || a.id.localeCompare(b.id))
  return { madeAch: list, myAch: Object.keys(obj(given)).filter((id) => ID_RE.test(id) && list.some((a) => a.id === id)) }
}

// A player's page earned one: its prize, once per Player ID (the server
// keeps who was paid). A given one needs the owner's gift on record; a
// time-limited one is paid up to ACH_LATE_MS after it ends.
export async function claimAch(db, { pid, id } = {}, now = Date.now()) {
  if (!PID_RE.test(pid || '') || !ID_RE.test(id || '')) throw bad()
  const v = await db.get(`madeAch/${id}`)
  const a = cleanMadeAch(v)
  if (!a || !a.prize) return { error: 'none' }
  if (a.from && now < a.from) return { error: 'none' }
  if (a.until && now >= a.until + ACH_LATE_MS) return { error: 'over' }
  if (a.goal.k === 'given' && !(await db.get(`achGiven/${pid}/${id}`))) return { error: 'none' }
  // (Firebase may first run this on an empty guess: it only ever sets it.)
  const res = await db.transaction(`achPaid/${id}/${pid}`, (was) => (was ? undefined : now))
  if (!res.committed) return { error: 'already' }
  await db.update({ [`madeAch/${id}/paid`]: (Number(v.paid) || 0) + 1 }).catch(() => {})
  return { ok: true, ...a.prize, skins: [], text: '' }
}
