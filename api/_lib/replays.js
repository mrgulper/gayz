// Game Replay (2026-12-20, the owner's bigger-features list, idea 10).
// Gaymi's picks: watch it as dots on the Console map AND in 3D in the game;
// the last 10 minutes of every server game are kept, and up to 20 saved.
//
//   replayLive/{serverId}/f/{slot}  one moment, every FRAME_MS, written by
//                  the host's sync (servers.js syncServer -> recordFrame);
//                  FRAME_SLOTS of them = the last 10 minutes, oldest
//                  written over. Cleared with the rest of a server.
//   replayLive/{serverId}/m         { name, mode, world, from } (now and then)
//   replayMeta/{id}  { name, mode, world, from, to, frames, at } - a saved one
//   replayData/{id}  [frame, ...] - its moments (read only when watched)
//   replayTickets/{ticket} { id | serverId, until } - one look in 3D: the
//                  game page (?replay=ticket) trades it for the moments
//                  once (api/live.js replay), within TICKET_MS.
//
// One moment (small on purpose: 1200 of them per game):
//   { at, w: wave, p: { slot: [x, y, z, yaw, dead 0/1, nick] },
//     z: [[id, x, y, z, turn, hp, max, boss 0/1, kind], ...] }
import { randomBytes } from 'node:crypto'

export const FRAME_MS = 500
export const FRAME_SLOTS = 1200 // 10 minutes
export const REPLAYS_MAX = 20
export const REPLAY_NAME_MAX = 30
const TICKET_MS = 10 * 60000
const ID_RE = /^[a-z0-9]{8}$/
const SID_RE = /^[A-Za-z0-9]{4,40}$/
const TICKET_RE = /^[A-Za-z0-9_-]{24}$/
const KIND_RE = /^[a-z][a-zA-Z0-9]{0,23}$/

export class ReplayError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}

const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10
const clip = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0))
const cleanNick = (v) => String(v ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 20)

// The host's sync: this moment of its game. zombies = the cleaned list
// it just sent (or what the server last had).
export function recordFrame({ server, serverId, me, playerId, state, zombies, wave, live }, updates, now) {
  const p = {}
  for (const pid of live) {
    const q = pid === playerId ? { ...me, ...state } : server.players?.[pid]
    if (!q || q.ghost || !Number.isFinite(Number(q.x))) continue
    p[pid] = [r1(q.x), r1(q.y), r1(q.z), Math.round((Number(q.yaw) || 0) * 100) / 100, q.dead ? 1 : 0, cleanNick(q.nick) || 'Survivor']
  }
  const z = []
  for (const [key, d] of Object.entries(zombies || {})) {
    const id = Number(key.slice(1))
    if (!Number.isInteger(id) || !d) continue
    z.push([id, r1(d.x), r1(d.y), r1(d.z), Math.round((Number(d.r) || 0) * 100) / 100, Math.round(Number(d.hp) || 0), Math.round(Number(d.max) || 1), d.boss ? 1 : 0, typeof d.k === 'string' ? d.k : ''])
  }
  const slot = Math.floor(now / FRAME_MS) % FRAME_SLOTS
  updates[`replayLive/${serverId}/f/${slot}`] = { at: now, w: Math.round(clip(wave, 0, 9999)), p, ...(z.length ? { z } : {}) }
  // Its name and land, every 10 seconds or so.
  if (slot % 20 === 0 || !server.rpm) {
    updates[`replayLive/${serverId}/m`] = { name: String(server.name || '').slice(0, 24), mode: typeof server.mode === 'string' ? server.mode : 'main', world: server.world || null, from: Number(server.createdAt) || now }
    if (!server.rpm) updates[`servers/${serverId}/rpm`] = 1
  }
}

// A moment as read back (anything odd left out), or null.
function cleanFrame(f) {
  if (!f || typeof f !== 'object' || !Number.isFinite(Number(f.at))) return null
  const p = {}
  for (const [pid, v] of Object.entries(f.p && typeof f.p === 'object' ? f.p : {})) {
    if (!SID_RE.test(pid) || !Array.isArray(v)) continue
    p[pid] = [r1(clip(v[0], -1e5, 1e5)), r1(clip(v[1], -520, 520)), r1(clip(v[2], -1e5, 1e5)), clip(v[3], -100, 100), v[4] ? 1 : 0, cleanNick(v[5]) || 'Survivor']
  }
  const z = (Array.isArray(f.z) ? f.z : Object.values(f.z || {})).filter(Array.isArray).slice(0, 60).map((v) => [
    Math.floor(clip(v[0], 0, 1e9)), r1(clip(v[1], -1e5, 1e5)), r1(clip(v[2], -520, 520)), r1(clip(v[3], -1e5, 1e5)), clip(v[4], -10, 10), Math.round(clip(v[5], 0, 1e6)), Math.max(1, Math.round(clip(v[6], 1, 1e6))), v[7] ? 1 : 0, typeof v[8] === 'string' && KIND_RE.test(v[8]) ? v[8] : '',
  ])
  return { at: Number(f.at), w: Math.round(clip(f.w, 0, 9999)), p, z }
}

const cleanWorld = (w) => (w && typeof w === 'object' && Number.isFinite(Number(w.seed)) ? { seed: Math.floor(clip(w.seed, 0, 4294967295)), earth: w.earth === true } : null)

// A live game's last 10 minutes, oldest first.
async function liveFrames(db, serverId, now) {
  if (!SID_RE.test(serverId || '')) throw new ReplayError('bad-request')
  const [rec, server] = await Promise.all([db.get(`replayLive/${serverId}`), db.get(`servers/${serverId}`)])
  if (!rec || !server) throw new ReplayError('gone')
  const from = Number(server.createdAt) || 0
  const frames = Object.values(rec.f || {}).map(cleanFrame).filter((f) => f && f.at >= from && now - f.at <= FRAME_SLOTS * FRAME_MS + 5000).sort((a, b) => a.at - b.at)
  const m = rec.m || {}
  // sid: a game's land comes from its id when it has no world of its own.
  return { sid: serverId, name: String(m.name || server.name || '').slice(0, 24), mode: String(m.mode || server.mode || 'main').slice(0, 20), world: cleanWorld(m.world || server.world), frames }
}

// The Console's Replays tab: the saved ones (no moments).
export async function replayList(db) {
  const all = (await db.get('replayMeta')) || {}
  return Object.entries(all)
    .filter(([id, v]) => ID_RE.test(id) && v)
    .map(([id, v]) => ({ id, name: String(v.name || '').slice(0, REPLAY_NAME_MAX), game: String(v.game || '').slice(0, 24), mode: String(v.mode || ''), from: Number(v.from) || 0, to: Number(v.to) || 0, frames: Number(v.frames) || 0, at: Number(v.at) || 0 }))
    .sort((a, b) => b.at - a.at)
}

// The moments to watch: a live game's (serverId) or a saved one's (id).
export async function replayGet(db, { id, serverId } = {}, now = Date.now()) {
  if (serverId) return liveFrames(db, serverId, now)
  if (!ID_RE.test(id || '')) throw new ReplayError('bad-request')
  const [m, data] = await Promise.all([db.get(`replayMeta/${id}`), db.get(`replayData/${id}`)])
  if (!m || !data) throw new ReplayError('gone')
  return { sid: SID_RE.test(m.sid || '') ? m.sid : '', name: String(m.name || ''), mode: String(m.mode || 'main'), world: cleanWorld(m.world), frames: (Array.isArray(data) ? data : Object.values(data)).map(cleanFrame).filter(Boolean).sort((a, b) => a.at - b.at) }
}

// Keep a live game's last 10 minutes (or the part from..to of them).
export async function replaySave(db, { serverId, name, from, to } = {}, now = Date.now()) {
  const all = (await db.get('replayMeta')) || {}
  if (Object.keys(all).length >= REPLAYS_MAX) throw new ReplayError('full')
  const rec = await liveFrames(db, serverId, now)
  const lo = Number(from) || 0
  const hi = Number(to) || Infinity
  const frames = rec.frames.filter((f) => f.at >= lo && f.at <= hi)
  if (frames.length < 2) throw new ReplayError('empty')
  let id = ''
  for (let i = 0; i < 9; i++) {
    id = randomBytes(8).toString('base64').replace(/[^a-z0-9]/gi, '').toLowerCase().padEnd(8, '0').slice(0, 8)
    if (!all[id]) break
  }
  // eslint-disable-next-line no-control-regex
  const label = String(name ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, REPLAY_NAME_MAX) || rec.name || 'Replay'
  await db.update({
    [`replayMeta/${id}`]: { name: label, game: rec.name, sid: rec.sid, mode: rec.mode, world: rec.world, from: frames[0].at, to: frames[frames.length - 1].at, frames: frames.length, at: now },
    [`replayData/${id}`]: frames,
  })
  return { ok: true, id }
}

export async function replayDelete(db, { id } = {}) {
  if (!ID_RE.test(id || '')) throw new ReplayError('bad-request')
  await db.update({ [`replayMeta/${id}`]: null, [`replayData/${id}`]: null })
  return { ok: true }
}

// Watch it in 3D: a one-time pass for the game page (?replay=...).
export async function replayTicket(db, { id, serverId } = {}, now = Date.now()) {
  if (serverId ? !SID_RE.test(serverId) : !ID_RE.test(id || '')) throw new ReplayError('bad-request')
  if (!(await db.get(serverId ? `replayLive/${serverId}/m` : `replayMeta/${id}`))) throw new ReplayError('gone')
  const ticket = randomBytes(18).toString('base64url')
  const all = (await db.get('replayTickets')) || {}
  const updates = { [`replayTickets/${ticket}`]: { ...(serverId ? { serverId } : { id }), until: now + TICKET_MS } }
  for (const [k, v] of Object.entries(all)) if (!(Number(v?.until) > now)) updates[`replayTickets/${k}`] = null
  await db.update(updates)
  return { ok: true, path: `/?replay=${ticket}` }
}

// The game page trading its pass (once) for the moments.
export async function replayByTicket(db, { ticket } = {}, now = Date.now()) {
  if (typeof ticket !== 'string' || !TICKET_RE.test(ticket)) return { error: 'none' }
  const t = await db.get(`replayTickets/${ticket}`)
  if (!t || !(Number(t.until) > now)) return { error: 'none' }
  await db.update({ [`replayTickets/${ticket}`]: null })
  try {
    return { ok: true, ...(await replayGet(db, t.serverId ? { serverId: t.serverId } : { id: t.id }, now)) }
  } catch (err) {
    if (err instanceof ReplayError) return { error: 'none' }
    throw err
  }
}
