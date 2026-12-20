// Bosses, portals and missions in one live game (2026-12-20). The lists and
// limits are shared with the game: src/game/BossPlans.js, Portals.js,
// Missions.js (their headers say what is kept where). liveExtras.js hands
// its commands and syncs here.
//
//   servers/{id}/bosses/{bid}  { name, prize, at, seen } until it's beaten;
//                              the boss is one of the host's zombies (`bo`)
//   servers/{id}/bossNews      { n, name } the last one beaten
//   servers/{id}/pn            the newest change to the portals (like zn)
//   servers/{id}/mission, mprog   the job that's on, and how far each is
import { cleanAmounts } from '../../src/game/Currencies.js'
import { BOSS_NAME_MAX, BOSS_PLANS_MAX, BOSSES_MAX, cleanBossBody } from '../../src/game/BossPlans.js'
import { cleanPortal, PORTAL_KINDS, PORTAL_MINUTES_MAX, PORTAL_NAME_MAX, PORTAL_WORLDS, PORTALS_MAX } from '../../src/game/Portals.js'
import { cleanMissionJob, MISSION_DONE_MS, MISSION_KINDS, MISSION_TITLE_MAX, missionGoal, missionNeedsSpots, MISSIONS_MAX } from '../../src/game/Missions.js'
import { floorAt } from './cityBuild.js'
import { cleanGift, cleanText, newKey, num, OwnerError } from './ownerPowers.js'

const ID_RE = /^[a-z0-9]{8}$/
const SLOT_RE = /^[A-Za-z0-9]{4,40}$/
const NEWS_MS = 8000
// A boss the host never made (it changed right then, say) is forgotten.
const BOSS_LOST_MS = 70000
const KILLS_PER_SYNC = 40
const bad = () => new OwnerError('bad-request')
const newId = () => newKey().toLowerCase()
const obj = (v) => (v && typeof v === 'object' ? v : {})
const bump = (was, now) => Math.max(now, (Number(was) || 0) + 1)
const cleanPrize = (v) => {
  const gift = cleanGift({ ...obj(v), skins: [], text: '' }, new Set())
  return gift && cleanAmounts(gift)
}

// { name, body, ..., prize } inside the limits, or null.
export function cleanBoss(v) {
  const body = cleanBossBody(v)
  const name = cleanText(v?.name, BOSS_NAME_MAX)
  return body && name ? { name, ...body, prize: cleanPrize(v.prize) } : null
}

// { title, kind, how, ..., prize } inside the limits, or null.
export function cleanMission(v) {
  const job = cleanMissionJob(v)
  return job && { title: cleanText(v.title, MISSION_TITLE_MAX) || MISSION_KINDS[job.kind], ...job, prize: cleanPrize(v.prize) }
}

// --- what's there now ---

export function livePortals(server, now) {
  return Object.entries(obj(server?.portals))
    .filter(([id, p]) => ID_RE.test(id) && Object.hasOwn(PORTAL_KINDS, p?.k) && (!p.until || p.until > now))
    .sort(([, a], [, b]) => a.at - b.at)
    .map(([id, p]) => ({ id, k: p.k, name: p.name || '', a: p.a, ...(p.b ? { b: p.b } : {}), ...(p.w ? { w: p.w } : {}), left: p.until ? Math.ceil((p.until - now) / 1000) : 0 }))
}

const found = (v) => String(v || '').split('.').filter(Boolean).map(Number)
const missionReady = (m) => m && !missionNeedsSpots(m)

// Everyone's progress: { of(slot), team, got (team's items) }
function progress(m, prog) {
  const of = (slot) => (m.kind === 'find' ? found(prog[slot]).length : Number(prog[slot]) || 0)
  const all = Object.keys(prog)
  if (m.kind === 'find') {
    const got = [...new Set(all.flatMap((s) => found(prog[s])))]
    return { of, team: got.length, got }
  }
  return { of, team: m.kind === 'defend' ? Number(m.got) || 0 : all.reduce((n, s) => n + of(s), 0), got: [] }
}

// Who plays: here now, not the owner. fit: alive, and looking.
function players(server, live) {
  const all = Object.entries(obj(server.players)).filter(([slot, p]) => live(slot) && !p.ghost && !p.own)
  return { all, fit: all.filter(([, p]) => !p.dead && !p.away) }
}

// The mission for a page (slot), or for the owner's tools (slot '').
export function missionNow(server, now, live, slot = '', has = '') {
  const m = server?.mission
  if (!m?.id) return null
  const base = { id: m.id, title: m.title, kind: m.kind, how: m.how, goal: missionGoal(m), prize: m.prize ? 1 : 0, ...(m.zk ? { zk: m.zk } : {}) }
  if (m.done) return { ...base, done: { ok: m.done.ok ? 1 : 0, name: m.done.name || '', me: m.done.who === slot ? 1 : 0 } }
  if (!missionReady(m)) return { ...base, wait: 1 }
  const prog = obj(server.mprog?.[m.id])
  const p = progress(m, prog)
  const { all, fit } = players(server, live)
  const out = { ...base, ...(Number.isFinite(m.x) ? { x: m.x, y: m.y, z: m.z } : {}), ...(m.r ? { r: m.r } : {}), ...(m.until ? { left: Math.max(0, Math.ceil((m.until - now) / 1000)) } : {}) }
  if (m.kind === 'reach' && m.how === 'team') {
    out.goal = Math.max(1, fit.length)
    out.have = fit.filter(([s]) => p.of(s) > 0).length
  } else out.have = Math.floor(m.how === 'team' || !slot ? p.team : p.of(slot))
  if (slot && p.of(slot) > 0) out.mine = Math.floor(p.of(slot))
  if (m.how === 'race' && m.kind !== 'reach') {
    const best = all.filter(([s]) => s !== slot).map(([s, v]) => [p.of(s), v.nick]).sort((a, b) => b[0] - a[0])[0]
    if (best?.[0] > 0) out.lead = { name: best[1] || 'Survivor', have: Math.floor(best[0]) }
    if (!slot) out.have = out.lead?.have || 0
  }
  if (m.kind === 'find') {
    out.got = m.how === 'team' ? p.got : found(prog[slot])
    if (slot && has !== m.id) out.spots = m.spots
  }
  return out
}

export function eventsNow(server, now, live) {
  const hp = Object.fromEntries(Object.values(obj(server?.zombies)).filter((z) => z?.bo).map((z) => [z.bo.i, [z.hp, z.max]]))
  return {
    bosses: Object.entries(obj(server?.bosses)).map(([id, b]) => ({ id, name: b.name, ...(hp[id] ? { hp: hp[id][0], max: hp[id][1] } : {}) })),
    portals: livePortals(server, now),
    mission: missionNow(server, now, live),
  }
}

// A boss is alive or a mission is on: a game played alone must check in
// at full speed (servers.js `w`).
export const eventsBusy = (server) => !!server.mission || Object.keys(obj(server.bosses)).length > 0

// --- the owner's commands ---

// (Coordinates said by the owner's tools have no height: the floor there.)
const spotAt = (server, v) => {
  const [x, y, z] = [num(v.x, -1e5, 1e5), num(v.y, -520, 520), num(v.z, -1e5, 1e5)]
  return v.x === undefined || v.x === null || x === null || z === null ? null : { x, y: v.y === undefined || v.y === null || y === null ? floorAt(server, x, z) : y, z }
}

export async function eventCommand(db, serverId, server, cmd, updates, { now }) {
  const base = `servers/${serverId}`
  const portalsChanged = () => { server.pn = updates[`${base}/pn`] = bump(server.pn, now) }
  switch (cmd.k) {
    case 'bigboss': {
      const boss = cleanBoss(cmd.boss)
      if (!boss) throw bad()
      server.bosses = obj(server.bosses)
      if (Object.keys(server.bosses).length >= BOSSES_MAX) throw new OwnerError('bosses-full')
      const id = newId()
      const { prize, ...body } = boss
      server.bosses[id] = updates[`${base}/bosses/${id}`] = { name: boss.name, prize, at: now }
      updates[`${base}/hq/${newKey()}`] = { k: 'bigboss', id, boss: body, at: now, ...(spotAt(server, cmd) || {}) }
      return
    }
    case 'bossOff':
      if (cmd.id !== undefined && cmd.id !== null && !ID_RE.test(cmd.id)) throw bad()
      for (const id of cmd.id ? [cmd.id] : Object.keys(obj(server.bosses))) {
        updates[`${base}/bosses/${id}`] = null
        if (server.bosses) delete server.bosses[id]
      }
      updates[`${base}/hq/${newKey()}`] = { k: 'bossOff', ...(cmd.id ? { id: cmd.id } : {}), at: now }
      return
    case 'portal': {
      const p = cleanPortal(cmd.portal)
      if (!p) throw bad()
      server.portals = obj(server.portals)
      const on = new Set(livePortals(server, now).map((o) => o.id))
      if (on.size >= PORTALS_MAX) throw new OwnerError('portals-full')
      let name = p.k === 'world' ? PORTAL_WORLDS[p.w] : ''
      if (p.k === 'game') {
        const to = p.to === serverId ? null : await db.get(`servers/${p.to}`)
        if (!to || to.closed) throw new OwnerError('portal-gone')
        name = cleanText(to.name, PORTAL_NAME_MAX)
      }
      for (const id of Object.keys(server.portals)) {
        if (on.has(id)) continue
        updates[`${base}/portals/${id}`] = null
        delete server.portals[id]
      }
      for (const door of [p.a, p.b]) if (door && door.y === null) door.y = floorAt(server, door.x, door.z)
      const mins = num(cmd.mins, 0, PORTAL_MINUTES_MAX) || 0
      const id = newId()
      server.portals[id] = updates[`${base}/portals/${id}`] = { ...p, name, until: mins ? now + Math.round(mins * 60000) : 0, at: bump(server.pn, now) }
      return portalsChanged()
    }
    case 'portalOff':
      // (No id = every portal.)
      if (cmd.id === undefined || cmd.id === null) server.portals = updates[`${base}/portals`] = null
      else {
        if (!ID_RE.test(cmd.id)) throw bad()
        updates[`${base}/portals/${cmd.id}`] = null
        if (server.portals) delete server.portals[cmd.id]
      }
      return portalsChanged()
    case 'mission': {
      if (server.mission && !server.mission.done) throw new OwnerError('mission-on')
      const m = cleanMission(cmd.mission)
      if (!m) throw bad()
      const at = m.kind === 'kill' ? null : spotAt(server, cmd)
      const full = { ...m, id: newId(), start: now, ...(at || {}) }
      if (missionReady(full) && m.mins) full.until = now + Math.round(m.mins * 60000)
      server.mission = updates[`${base}/mission`] = full
      server.mprog = updates[`${base}/mprog`] = null
      return
    }
    case 'missionStop':
      server.mission = updates[`${base}/mission`] = null
      server.mprog = updates[`${base}/mprog`] = null
      return
    default:
      throw bad()
  }
}

// --- with every sync ---

const prizeTo = (updates, base, slot, prize, from) => {
  if (prize) updates[`${base}/players/${slot}/oq/${newKey()}`] = { k: 'give', ...prize, skins: [], [from]: 1 }
}

// What this player did for the mission since: body.mp { id, v } - a count
// (zombies) or the items they picked up.
function takeProgress(server, base, playerId, body, updates) {
  const m = server.mission
  if (!m || m.done || !missionReady(m) || body.mp?.id !== m.id) return
  const prog = obj(server.mprog?.[m.id])
  let v = null
  if (m.kind === 'kill') {
    const was = Number(prog[playerId]) || 0
    v = Math.min(Math.max(was, Math.floor(num(body.mp.v, 0, 1e6) || 0)), was + KILLS_PER_SYNC)
  } else if (m.kind === 'find' && Array.isArray(body.mp.v)) {
    const mine = found(prog[playerId])
    const others = m.how === 'team' ? Object.entries(prog).flatMap(([s, x]) => (s === playerId ? [] : found(x))) : []
    v = [...new Set([...mine, ...body.mp.v.slice(0, 60).filter((i) => Number.isInteger(i) && i >= 0 && i < m.spots.length && !others.includes(i))])].join('.')
  }
  if (!v || v === prog[playerId]) return
  server.mprog = { [m.id]: { ...prog, [playerId]: v } }
  updates[`${base}/mprog/${m.id}/${playerId}`] = v
}

// The spots the host found: body.ms { id, x, y, z, spots }.
function takeSpots(m, s) {
  const spot = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? [num(p[0], -1e5, 1e5), num(p[1], -520, 520), num(p[2], -1e5, 1e5)].map((n) => Math.round(n * 10) / 10) : null
  if (m.kind === 'find') {
    const list = (Array.isArray(s.spots) ? s.spots : []).slice(0, m.n).map(spot).filter(Boolean)
    if (!list.length) return false
    m.spots = list
    m.n = list.length
    return true
  }
  const at = spot([s.x, s.y, s.z])
  if (!at) return false
  ;[m.x, m.y, m.z] = at
  return true
}

// The host's sync (one at a time, so a prize is never given twice).
function runMission(server, base, body, live, updates, now) {
  const m = server.mission
  if (!m) return
  if (m.done) {
    if (now - m.done.at < MISSION_DONE_MS) return
    server.mission = updates[`${base}/mission`] = null
    updates[`${base}/mprog`] = null
    server.mprog = null
    return
  }
  if (!missionReady(m)) {
    if (body.ms?.id !== m.id || !takeSpots(m, body.ms)) return
    if (m.mins) m.until = now + Math.round(m.mins * 60000)
    updates[`${base}/mission`] = m
    return
  }
  const prog = obj(server.mprog?.[m.id])
  const set = (slot, v) => {
    prog[slot] = v
    server.mprog = { [m.id]: prog }
    updates[`${base}/mprog/${m.id}/${slot}`] = v
  }
  const { all, fit } = players(server, live)
  const far = ([, p]) => Math.hypot(Number(p.x) - m.x, Number(p.z) - m.z)
  const inside = Number.isFinite(m.x) && m.r ? fit.filter((p) => far(p) <= m.r) : []
  let won = null // null = not yet, '' = together, or a slot
  if (m.kind === 'reach') {
    if (m.how === 'race') won = inside.sort((a, b) => far(a) - far(b))[0]?.[0] ?? null
    else {
      for (const [slot] of inside) if (!prog[slot]) set(slot, 1)
      if (fit.length && fit.every(([slot]) => prog[slot])) won = ''
    }
  } else {
    if (m.kind === 'defend') {
      const dt = Math.max(0, Math.min(2000, now - (Number(m.t) || now))) / 1000
      m.t = updates[`${base}/mission/t`] = now
      if (inside.length && dt) {
        m.got = updates[`${base}/mission/got`] = Math.round(((Number(m.got) || 0) + dt) * 100) / 100
        for (const [slot] of inside) set(slot, Math.round(((Number(prog[slot]) || 0) + dt) * 100) / 100)
      }
    }
    const p = progress(m, prog)
    const goal = missionGoal(m)
    if (m.how === 'team') won = p.team >= goal ? '' : null
    else won = all.map(([slot]) => [p.of(slot), slot]).filter(([n]) => n >= goal).sort((a, b) => b[0] - a[0])[0]?.[1] ?? null
  }
  const late = m.until && now >= m.until
  if (won === null && !late) return
  if (won !== null) for (const [slot] of all) if (won ? slot === won : prog[slot]) prizeTo(updates, base, slot, m.prize, 'mission')
  m.done = { at: now, ok: won !== null ? 1 : 0, who: won || '', name: won ? cleanText(server.players[won]?.nick, 20) || 'Survivor' : '' }
  delete updates[`${base}/mission/t`]
  delete updates[`${base}/mission/got`]
  updates[`${base}/mission`] = m
}

// The host's bosses: body.bk [{ i, by: [slots] }] = beaten, and by whom.
// One that's no longer among its zombies is forgotten.
function runBosses(server, base, playerId, body, live, updates, now) {
  if (!server.bosses) return
  for (const k of (Array.isArray(body.bk) ? body.bk : []).slice(0, BOSSES_MAX)) {
    const b = typeof k?.i === 'string' && ID_RE.test(k.i) ? server.bosses[k.i] : null
    if (!b) continue
    const { all } = players(server, live)
    const by = new Set((Array.isArray(k.by) ? k.by : []).filter((s) => typeof s === 'string' && SLOT_RE.test(s)))
    for (const [slot] of all) if (by.has(slot)) prizeTo(updates, base, slot, b.prize, 'boss')
    server.bossNews = updates[`${base}/bossNews`] = { n: bump(server.bossNews?.n, now), name: b.name }
    updates[`${base}/bosses/${k.i}`] = null
    delete server.bosses[k.i]
  }
  if (!body.zombies || typeof body.zombies !== 'object') return
  const on = new Set(Object.values(body.zombies).map((z) => z?.bo?.i))
  for (const [id, b] of Object.entries(server.bosses)) {
    if (on.has(id)) {
      if (!b.seen) b.seen = updates[`${base}/bosses/${id}/seen`] = 1
    } else if (b.seen || now - b.at > BOSS_LOST_MS) {
      updates[`${base}/bosses/${id}`] = null
      delete server.bosses[id]
    }
  }
}

// canJoin(serverId, playerPid) -> '' when they can walk in, or why not.
export async function eventDeliveries(db, { serverId, server, playerId, isHost, plays, live, body, updates, out, now, canJoin }) {
  const base = `servers/${serverId}`
  if (plays) takeProgress(server, base, playerId, body, updates)
  if (isHost) {
    runBosses(server, base, playerId, body, live, updates, now)
    runMission(server, base, body, live, updates, now)
  }
  if (server.pn) out.portals = { n: server.pn, ...(Number(body.ph) === server.pn ? {} : { list: livePortals(server, now) }) }
  if (server.bossNews && now - server.bossNews.n < NEWS_MS) out.bd = server.bossNews
  const mission = missionNow(server, now, live, playerId, body.mh)
  if (mission) out.mission = { ...mission, ...(mission.wait && isHost ? { far: server.mission.far, count: server.mission.n, x: server.mission.x, y: server.mission.y, z: server.mission.z } : {}) }
  // Said yes at a door into another game (body.pg = which door).
  if (plays && typeof body.pg === 'string' && ID_RE.test(body.pg)) {
    const p = server.portals?.[body.pg]
    const why = p?.k !== 'game' || (p.until && p.until <= now) ? 'gone' : await canJoin(p.to, await db.get(`serverPids/${serverId}/${playerId}`))
    out.pgo = { id: body.pg, ...(why ? { why } : { to: p.to }) }
  }
}

// --- the saved bosses and missions (the same list, two paths) ---

const KINDS = { bossPlans: { clean: cleanBoss, max: BOSS_PLANS_MAX }, missions: { clean: cleanMission, max: MISSIONS_MAX } }

export async function savedEvents(db, path) {
  return Object.entries(obj(await db.get(path)))
    .map(([id, v]) => ({ id, at: Number(v?.at) || 0, ...KINDS[path].clean(v) }))
    .filter((v) => (v.name || v.title) && ID_RE.test(v.id))
    .sort((a, b) => b.at - a.at)
}

export async function saveEvent(db, path, { id, item } = {}, now = Date.now()) {
  const clean = KINDS[path].clean(item)
  if (!clean || (id && !ID_RE.test(id))) throw bad()
  const all = obj(await db.get(path))
  if (id && !all[id]) throw new OwnerError('gone')
  if (!id && Object.keys(all).length >= KINDS[path].max) throw new OwnerError('full')
  const key = id || newId()
  await db.update({ [`${path}/${key}`]: { ...clean, at: now } })
  return { ok: true, id: key }
}

export async function deleteEvent(db, path, { id } = {}) {
  if (!ID_RE.test(id)) throw bad()
  await db.update({ [`${path}/${id}`]: null })
  return { ok: true }
}
