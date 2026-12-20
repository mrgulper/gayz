// Owner powers (2026-11-15, Gaymi: "give bigger and more admin powers",
// picked: teleport + freeze, spawn / clear zombies, give to one player,
// server control - in the game AND from the owner's tools, owner only).
//
// Two doors in, both owner-only:
//   - in the game: a player the server marked `own` or `ghost` (dropped in
//     with the owner's pass, OwnerDropIn.js) sends `oc: [cmd]` with its
//     sync (servers.js syncServer). Nobody else's `oc` is ever read.
//   - the owner's tools: api/admin.js `serverCmd` (ADMIN_SECRET) and
//     `giveTo` (a Player ID, for someone who isn't in a server).
//
// A command becomes plain database writes, handed out on the next syncs:
//   servers/{id}/players/{slot}/oq/{key} { k: 'tp', x, y, z } |
//                  { k: 'give', coins, gems, skins, text } - for that player
//   servers/{id}/players/{slot}/frz  1 = frozen in place until unfrozen
//   servers/{id}/hq/{key} { k: 'horde' | 'boss' | 'clear' | 'sky', ... }
//                  - for whoever runs the zombies and the sky (the host)
//   servers/{id}/ann { n, text } - a big message on everyone's screen
//   servers/{id}/closed  when it was closed: every sync and join is
//                  refused ('closed') and it's off the list
//   playerGifts/{pid}/{id} { coins, gems, skins, text, at } - a gift for a
//                  Player ID, picked up by their page (api/live.js). Any
//                  currency in src/game/Currencies.js can be in it.
//                  `take: true` = those amounts are taken away instead
//                  (takeFromPid), handed out apart as `myTakes` so a page
//                  from before takes existed never adds them by mistake
//
// God Hand and Server Laws (2026-12-18, src/game/GodHand.js, ServerLaws.js):
//   servers/{id}/god { t, id, i, x, y, z, at } - what the owner is holding
//                  and where, sent again with every sync (older than
//                  GOD_KEEP_MS = let go). t: p player, z zombie, a animal,
//                  v a player's ride, c a parked city car. Only the page
//                  that moves that thing is handed it.
//   'drop' queues { k: 'fly', ... } for that page: let go there, flying
//                  off at vx, vy, vz (0 = just dropped).
//   servers/{id}/laws { ..., until, n } - the changed rules, for everyone.
//
// Live City Builder, Server Rewind, Show Director (2026-12-18): 'build' and
// 'rewind' are cityBuild.js. A show playing is servers/{id}/show { name,
// start, i (the next step), steps } - the host's syncs run what's due
// (runShow), so no tool has to stay open. Saved shows: shows/{id}.
//
// Be the Monster and Wave Maker (2026-12-20, src/game/BeMonster.js,
// WavePlans.js):
//   servers/{id}/mon { id, x, y, z, r, at } - the zombie the owner is and
//                  where, with every sync (like `god`), for the host.
//                  'monster' asks the host for a new one, 'bite' to bite.
//   servers/{id}/waves { n, name, loop, waves, now, from } - the waves the
//                  owner wrote; the host gets them once and says which wave
//                  number they begin at (`from`) or that they're over
//                  (wavesWord). Saved ones: wavePlans/{id}.
// Zones, characters and votes: liveExtras.js.
import { randomInt } from 'node:crypto'
import { CURRENCIES, CURRENCY_MAX, cleanAmounts, hasAmounts } from '../../src/game/Currencies.js'
import { cleanLaws, LAW_MINUTES_MAX } from '../../src/game/ServerLaws.js'
import { READY_SHOWS, SHOW_NAME_MAX, SHOW_SECONDS_MAX, SHOW_STEPS_MAX, SHOWS_MAX } from '../../src/game/Shows.js'
import { cleanPlan, planIndex, PLAN_NAME_MAX, PLANS_MAX, READY_WAVES } from '../../src/game/WavePlans.js'
import { cityBuild, cityRewind, CityError } from './cityBuild.js'
import { EXTRA_COMMANDS, extraCommand } from './liveExtras.js'

export const OWNER_TIMES = ['day', 'night']
// Weather the owner can set (BuildSky SKY_WEATHERS ids).
export const OWNER_WEATHERS = ['clear', 'lightRain', 'thunderstorm', 'lightSnow', 'blizzard', 'fog', 'heatwave', 'sandstorm']
export const HORDE_SIZES = [5, 10, 20]
export const GIVE_MAX = { ...Object.fromEntries(CURRENCIES.map((c) => [c.id, CURRENCY_MAX])), skins: 5 }
export const ANN_MAX = 120
// How long an announcement stays up (and is still handed to someone who
// syncs late).
export const ANN_SHOW_MS = 8000
// A host command older than this is dropped (the host changed, say).
const HQ_KEEP_MS = 60000
const GIFTS_KEPT = 20
// Not heard from the God Hand for this long: it let go.
export const GOD_KEEP_MS = 2500
const THROW_MAX = 60 // blocks a second
const KEY_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export class OwnerError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}

export function newKey() {
  let k = ''
  for (let i = 0; i < 8; i++) k += KEY_CHARS[randomInt(KEY_CHARS.length)]
  return k
}

const validSlot = (v) => typeof v === 'string' && /^[A-Za-z0-9]{4,40}$/.test(v)

export function cleanText(v, max) {
  if (typeof v !== 'string') return ''
  // eslint-disable-next-line no-control-regex -- stripping control characters is the point
  return v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max)
}

export function num(v, lo, hi) {
  const n = Number(v)
  if (!Number.isFinite(n)) return null
  return Math.max(lo, Math.min(hi, n))
}

// A spot { x, y, z } or null.
function spotOf(v) {
  if (!v || typeof v !== 'object') return null
  const x = num(v.x, -1e5, 1e5)
  const y = num(v.y, -520, 520)
  const z = num(v.z, -1e5, 1e5)
  return x === null || y === null || z === null ? null : { x, y, z }
}

// What the God Hand holds: { t, id, i } or null, if it's there to hold.
function grabOf(cmd, live) {
  const id = String(cmd.id ?? '')
  const ok = cmd.t === 'p' || cmd.t === 'v' ? live(id)
    : cmd.t === 'z' ? /^\d{1,9}$/.test(id)
      : cmd.t === 'a' ? /^a\d{1,9}$/.test(id)
        : cmd.t === 'c' ? /^-?\d{1,6}_-?\d{1,3}_-?\d{1,6}$/.test(id) : false
  return ok ? { t: cmd.t, id, i: cmd.t === 'v' ? Math.round(num(cmd.i, 0, 9) || 0) : 0 } : null
}

// The changed rules still in force, or null.
export function liveLaws(server, now) {
  const l = server?.laws
  const until = Number(l?.until) || 0
  const laws = !until || until > now ? cleanLaws(l) : null
  return laws ? { ...laws, n: Number(l.n) || 0, left: until ? Math.ceil((until - now) / 1000) : 0 } : null
}

// What a gift gives, checked: { coins, gems, (other currencies), skins,
// text } or null.
// skinIds: the skins a gift may hold (admin.js GIFT_SKINS).
export function cleanGift(g, skinIds) {
  if (!g || typeof g !== 'object') return null
  const amounts = cleanAmounts(g)
  const skins = [...new Set(Array.isArray(g.skins) ? g.skins : [])].filter((id) => skinIds.has(id)).slice(0, GIVE_MAX.skins)
  if (!hasAmounts(amounts) && !skins.length) return null
  return { ...amounts, skins, text: cleanText(g.text, 120) }
}

// One owner command for server `serverId` -> the database writes.
// cmd: { k, to?, on?, n?, time?, weather?, text?, coins?, gems?, skins?,
// x?, y?, z? }. The spot (x, y, z) is where the owner is (in the game);
// from the owner's tools there is none, so the host picks a player.
// server: the server's data if it was just read; by: the owner's own slot
// (in the game) - a zombie they throw to its end is their kill.
export async function ownerCommand(db, serverId, cmd, { skinIds, now = Date.now(), server = null, by = '' }) {
  if (!validSlot(serverId) || !cmd || typeof cmd !== 'object') throw new OwnerError('bad-request')
  const base = `servers/${serverId}`
  if (!server) server = await db.get(base)
  if (!server || server.closed) throw new OwnerError('gone')
  const live = (slot) => validSlot(slot) && server.players?.[slot] && now - (Number(server.players[slot].t) || 0) < 10000
  const spot = spotOf(cmd)
  const updates = {}
  switch (cmd.k) {
    case 'pull': {
      if (!live(cmd.to) || !spot) throw new OwnerError('bad-request')
      updates[`${base}/players/${cmd.to}/oq/${newKey()}`] = { k: 'tp', ...spot }
      break
    }
    case 'freeze': {
      if (!live(cmd.to)) throw new OwnerError('bad-request')
      updates[`${base}/players/${cmd.to}/frz`] = cmd.on === false ? null : 1
      break
    }
    case 'give': {
      if (!live(cmd.to)) throw new OwnerError('bad-request')
      const gift = cleanGift(cmd, skinIds)
      if (!gift) throw new OwnerError('bad-request')
      updates[`${base}/players/${cmd.to}/oq/${newKey()}`] = { k: 'give', ...gift }
      break
    }
    case 'horde': {
      const n = HORDE_SIZES.includes(Number(cmd.n)) ? Number(cmd.n) : HORDE_SIZES[0]
      updates[`${base}/hq/${newKey()}`] = { k: 'horde', n, at: now, ...(spot || {}) }
      break
    }
    case 'boss':
      updates[`${base}/hq/${newKey()}`] = { k: 'boss', at: now, ...(spot || {}) }
      break
    case 'clear':
      updates[`${base}/hq/${newKey()}`] = { k: 'clear', at: now }
      break
    case 'sky': {
      const time = OWNER_TIMES.includes(cmd.time) ? cmd.time : null
      const weather = OWNER_WEATHERS.includes(cmd.weather) ? cmd.weather : null
      if (!time && !weather) throw new OwnerError('bad-request')
      updates[`${base}/hq/${newKey()}`] = { k: 'sky', at: now, ...(time ? { time } : {}), ...(weather ? { weather } : {}) }
      break
    }
    case 'ann': {
      const text = cleanText(cmd.text, ANN_MAX)
      if (!text) throw new OwnerError('bad-request')
      updates[`${base}/ann`] = { n: now, text }
      break
    }
    case 'hold': {
      const what = grabOf(cmd, live)
      if (!what || !spot) throw new OwnerError('bad-request')
      updates[`${base}/god`] = { ...what, ...spot, at: now }
      break
    }
    case 'drop': {
      const what = grabOf(cmd, live)
      if (!what || !spot) throw new OwnerError('bad-request')
      const v = (n) => num(n, -THROW_MAX, THROW_MAX) || 0
      const order = { k: 'fly', ...what, ...spot, vx: v(cmd.vx), vy: v(cmd.vy), vz: v(cmd.vz) }
      if (what.t === 'p' || what.t === 'v') updates[`${base}/players/${what.id}/oq/${newKey()}`] = order
      else updates[`${base}/hq/${newKey()}`] = { ...order, by, at: now }
      updates[`${base}/god`] = null
      break
    }
    case 'laws': {
      const laws = cleanLaws(cmd.laws)
      const mins = num(cmd.mins, 0, LAW_MINUTES_MAX) || 0
      updates[`${base}/laws`] = laws ? { ...laws, until: mins ? now + Math.round(mins * 60000) : 0, n: now } : null
      break
    }
    case 'build':
      return cityBuild(db, serverId, server, cmd, now).catch(cityFail)
    case 'rewind': {
      const r = await cityRewind(db, serverId, server, cmd, now).catch(cityFail)
      for (const [slot, p] of Object.entries(r.spots)) {
        if (live(slot) && Array.isArray(p)) updates[`${base}/players/${slot}/oq/${newKey()}`] = { k: 'back', ...spotOf({ x: p[0], y: p[1], z: p[2] }) }
      }
      if (r.wave > 0) updates[`${base}/hq/${newKey()}`] = { k: 'wave', n: r.wave, at: now }
      if (Object.keys(updates).length) await db.update(updates)
      return { ok: true, mins: r.mins }
    }
    case 'show': {
      const show = cleanShow(cmd.show || (Object.hasOwn(READY_SHOWS, cmd.id) ? READY_SHOWS[cmd.id] : SHOW_ID_RE.test(cmd.id) ? await db.get(`shows/${cmd.id}`) : null))
      if (!show) throw new OwnerError('bad-request')
      server.show = updates[`${base}/show`] = { ...show, start: now, i: 0 }
      break
    }
    case 'showStop':
      updates[`${base}/show`] = null
      delete server.show
      break
    case 'monster': {
      if (!spot) throw new OwnerError('bad-request')
      updates[`${base}/hq/${newKey()}`] = { k: 'monster', kind: typeof cmd.kind === 'string' && /^[a-z]{1,20}$/.test(cmd.kind) ? cmd.kind : 'zombie', hp: num(cmd.hp, 1, 50) || 1, tok: Math.round(num(cmd.tok, 0, 1e9) || 0), ...spot, at: now }
      break
    }
    case 'mon':
      if (!spot || !/^\d{1,9}$/.test(String(cmd.id))) throw new OwnerError('bad-request')
      updates[`${base}/mon`] = { id: String(cmd.id), ...spot, r: num(cmd.r, -10, 10) || 0, at: now }
      break
    case 'bite':
      if (!/^\d{1,9}$/.test(String(cmd.id))) throw new OwnerError('bad-request')
      updates[`${base}/hq/${newKey()}`] = { k: 'bite', id: String(cmd.id), at: now }
      break
    case 'waves': {
      // (Neither a plan nor one's id = the normal waves again.)
      if (!cmd.plan && !cmd.id) {
        server.waves = updates[`${base}/waves`] = null
        break
      }
      const plan = safePlan(cmd.plan || (Object.hasOwn(READY_WAVES, cmd.id) ? READY_WAVES[cmd.id] : SHOW_ID_RE.test(cmd.id) ? await db.get(`wavePlans/${cmd.id}`) : null))
      if (!plan) throw new OwnerError('bad-request')
      server.waves = updates[`${base}/waves`] = { ...plan, n: now, now: cmd.now === false ? 0 : 1 }
      break
    }
    case 'close':
      updates[`${base}/closed`] = now
      break
    default:
      if (!EXTRA_COMMANDS.includes(cmd.k)) throw new OwnerError('bad-request')
      await extraCommand(db, serverId, server, cmd, updates, { skinIds, now, live })
  }
  await db.update(updates)
  return { ok: true }
}

function cityFail(err) {
  throw err instanceof CityError ? new OwnerError(err.code) : err
}

// --- Show Director ---

const SHOW_ID_RE = /^[a-z0-9]{8}$/

// One step, checked: { at, k, ... } or null.
function cleanStep(v) {
  if (!v || typeof v !== 'object') return null
  const at = Math.round(num(v.at, 0, SHOW_SECONDS_MAX) ?? -1)
  if (at < 0) return null
  switch (v.k) {
    case 'ann': {
      const text = cleanText(v.text, ANN_MAX)
      return text ? { at, k: 'ann', text } : null
    }
    case 'sky': {
      const time = OWNER_TIMES.includes(v.time) ? v.time : null
      const weather = OWNER_WEATHERS.includes(v.weather) ? v.weather : null
      return time || weather ? { at, k: 'sky', ...(time ? { time } : {}), ...(weather ? { weather } : {}) } : null
    }
    case 'horde':
      return { at, k: 'horde', n: HORDE_SIZES.includes(Number(v.n)) ? Number(v.n) : HORDE_SIZES[0] }
    case 'boss':
    case 'clear':
      return { at, k: v.k }
    case 'laws': {
      // (No laws = back to normal.)
      const laws = cleanLaws(v.laws)
      return { at, k: 'laws', ...(laws ? { laws, mins: num(v.mins, 0, LAW_MINUTES_MAX) || 0 } : {}) }
    }
    default:
      return null
  }
}

// { name, steps } in order, or null when there's nothing to play.
export function cleanShow(v) {
  if (!v || typeof v !== 'object') return null
  const steps = Object.values(v.steps || {}).slice(0, SHOW_STEPS_MAX).map(cleanStep).filter(Boolean).sort((a, b) => a.at - b.at)
  return steps.length ? { name: cleanText(v.name, SHOW_NAME_MAX) || 'Show', steps } : null
}

// The saved ones: [{ id, name, steps }], newest first.
export async function savedShows(db) {
  return Object.entries((await db.get('shows')) || {})
    .map(([id, s]) => ({ id, at: Number(s?.at) || 0, ...cleanShow(s) }))
    .filter((s) => s.steps && SHOW_ID_RE.test(s.id))
    .sort((a, b) => b.at - a.at)
}

export async function saveShow(db, { id, show } = {}, now = Date.now()) {
  const clean = cleanShow(show)
  if (!clean || (id && !SHOW_ID_RE.test(id))) throw new OwnerError('bad-request')
  const all = (await db.get('shows')) || {}
  if (id && !all[id]) throw new OwnerError('gone')
  if (!id && Object.keys(all).length >= SHOWS_MAX) throw new OwnerError('full')
  const key = id || newKey().toLowerCase()
  await db.update({ [`shows/${key}`]: { ...clean, at: now } })
  return { ok: true, id: key }
}

export async function deleteShow(db, { id } = {}) {
  if (!SHOW_ID_RE.test(id)) throw new OwnerError('bad-request')
  await db.update({ [`shows/${id}`]: null })
  return { ok: true }
}

// The host's sync (one at a time, so a step never runs twice): what's due.
export async function runShow(db, serverId, server, now) {
  const show = server.show
  const steps = Object.values(show?.steps || {})
  let i = Number(show?.i) || 0
  const due = []
  while (i < steps.length && (Number(show.start) || 0) + steps[i].at * 1000 <= now) due.push(steps[i++])
  if (!due.length) return
  await db.update(i >= steps.length ? { [`servers/${serverId}/show`]: null } : { [`servers/${serverId}/show/i`]: i })
  for (const step of due) {
    try {
      await ownerCommand(db, serverId, step, { skinIds: new Set(), now, server })
    } catch (err) {
      if (!(err instanceof OwnerError)) throw err
    }
  }
}

// --- Wave Maker ---

function safePlan(v) {
  const plan = cleanPlan(v)
  return plan && { ...plan, name: cleanText(plan.name, PLAN_NAME_MAX) || 'My waves' }
}

// The saved ones: [{ id, name, loop, waves }], newest first.
export async function savedPlans(db) {
  return Object.entries((await db.get('wavePlans')) || {})
    .map(([id, p]) => ({ id, at: Number(p?.at) || 0, ...safePlan(p) }))
    .filter((p) => p.waves && SHOW_ID_RE.test(p.id))
    .sort((a, b) => b.at - a.at)
}

export async function savePlan(db, { id, plan } = {}, now = Date.now()) {
  const clean = safePlan(plan)
  if (!clean || (id && !SHOW_ID_RE.test(id))) throw new OwnerError('bad-request')
  const all = (await db.get('wavePlans')) || {}
  if (id && !all[id]) throw new OwnerError('gone')
  if (!id && Object.keys(all).length >= PLANS_MAX) throw new OwnerError('full')
  const key = id || newKey().toLowerCase()
  await db.update({ [`wavePlans/${key}`]: { ...clean, at: now } })
  return { ok: true, id: key }
}

export async function deletePlan(db, { id } = {}) {
  if (!SHOW_ID_RE.test(id)) throw new OwnerError('bad-request')
  await db.update({ [`wavePlans/${id}`]: null })
  return { ok: true }
}

// The host's word on the waves it's playing: where they began, or that
// the last one is done.
export function wavesWord(server, base, word, updates) {
  const w = server.waves
  if (!w || !word || typeof word !== 'object' || Number(word.n) !== Number(w.n)) return
  if (word.over) server.waves = updates[`${base}/waves`] = null
  else if (Number.isFinite(Number(word.from)) && w.from === undefined) w.from = updates[`${base}/waves/from`] = Math.round(num(word.from, 0, 1e5))
}

// What's on, for the owner's tools: { name, loop, i (0 = not begun), n }
// or null.
export function wavesNow(server) {
  const plan = safePlan(server?.waves)
  if (!plan) return null
  const from = Number(server.waves.from)
  const i = Number.isFinite(from) ? planIndex({ ...plan, from }, Number(server.wave) || 0) : -1
  return { name: plan.name, loop: plan.loop, i: i === null ? plan.waves.length : i + 1, n: plan.waves.length }
}

// What's playing, for the owner's tools: { name, i, n, left } or null.
export function showNow(server, now) {
  const steps = Object.values(server?.show?.steps || {})
  if (!steps.length) return null
  return { name: cleanText(server.show.name, SHOW_NAME_MAX), i: Number(server.show.i) || 0, n: steps.length, left: Math.max(0, Math.ceil(((Number(server.show.start) || 0) + steps[steps.length - 1].at * 1000 - now) / 1000)) }
}

// What a sync hands out (servers.js): this player's own queue, whether
// they're frozen, the announcement, and (for the host) the host's queue.
// Adds the clearing writes to `updates`.
// hasPlan: the `n` of the waves this page already has.
export function ownerDeliveries(server, base, playerId, isHost, updates, now, hasPlan = 0) {
  const me = server.players?.[playerId] || {}
  const out = { oq: [], frz: me.frz ? 1 : 0, hq: [], ann: null, god: null, laws: liveLaws(server, now), mon: null, waves: null }
  const m = server.mon
  if (isHost && m && typeof m === 'object' && now - (Number(m.at) || 0) < GOD_KEEP_MS) out.mon = { id: m.id, x: m.x, y: m.y, z: m.z, r: m.r }
  const w = server.waves && safePlan(server.waves)
  if (w) out.waves = { n: Number(server.waves.n) || 0, name: w.name, ...(isHost && Number(hasPlan) !== Number(server.waves.n) ? { loop: w.loop, waves: w.waves, now: server.waves.now ? 1 : 0, ...(server.waves.from === undefined ? {} : { from: Number(server.waves.from) }) } : {}) }
  const g = server.god
  if (g && typeof g === 'object' && now - (Number(g.at) || 0) < GOD_KEEP_MS && (g.t === 'p' || g.t === 'v' ? g.id === playerId : isHost)) out.god = { t: g.t, id: g.id, i: g.i || 0, x: g.x, y: g.y, z: g.z }
  for (const [key, c] of Object.entries(me.oq || {})) {
    if (c && typeof c === 'object') out.oq.push(c)
    updates[`${base}/players/${playerId}/oq/${key}`] = null
  }
  if (isHost) {
    for (const [key, c] of Object.entries(server.hq || {})) {
      if (c && typeof c === 'object' && now - (Number(c.at) || 0) < HQ_KEEP_MS) out.hq.push(c)
      updates[`${base}/hq/${key}`] = null
    }
  }
  const a = server.ann
  if (a && typeof a === 'object' && now - (Number(a.n) || 0) < ANN_SHOW_MS && a.text) out.ann = { n: Number(a.n), text: String(a.text) }
  return out
}

// A gift for a Player ID who may not be in a server (the owner's tools,
// Player card). The newest GIFTS_KEPT wait for them.
export async function giveToPid(db, pid, g, skinIds, now = Date.now()) {
  return leaveForPid(db, pid, cleanGift(g, skinIds), now)
}

// Takes currency away (never skins): their page subtracts it, stopping at 0.
export async function takeFromPid(db, pid, g, now = Date.now()) {
  const take = cleanGift({ ...g, skins: [] }, new Set())
  return leaveForPid(db, pid, take && { ...take, take: true }, now)
}

async function leaveForPid(db, pid, gift, now) {
  if (!validSlot(pid) || !gift) throw new OwnerError('bad-request')
  const all = (await db.get(`playerGifts/${pid}`)) || {}
  const updates = { [`playerGifts/${pid}/${now}${newKey().slice(0, 4)}`]: { ...gift, at: now } }
  const ids = Object.keys(all).sort((a, b) => (all[a]?.at || 0) - (all[b]?.at || 0))
  for (const old of ids.slice(0, Math.max(0, ids.length - GIFTS_KEPT + 1))) updates[`playerGifts/${pid}/${old}`] = null
  await db.update(updates)
  return { ok: true }
}

// The gifts (or, with `takes`, the amounts to take away) waiting for a
// player (api/live.js publicConfig): [{ id, ... }].
export function waitingGifts(all, skinIds, takes = false) {
  return Object.entries(all && typeof all === 'object' ? all : {})
    .filter(([, g]) => (g?.take === true) === takes)
    .map(([id, g]) => ({ id, ...cleanGift(g, skinIds) }))
    .filter((g) => g.coins !== undefined && /^[A-Za-z0-9]{4,40}$/.test(g.id))
    .slice(0, 10)
}

// The player's page picks one up: it's taken off the list in one step, so
// it can only be had once.
export async function claimPidGift(db, { pid, id } = {}, skinIds) {
  if (!validSlot(pid) || typeof id !== 'string' || !/^[A-Za-z0-9]{4,40}$/.test(id)) throw new OwnerError('bad-request')
  // (Firebase may first run this on an empty guess and again on the real
  // value, so it never says "leave it" - an empty one stays empty.)
  let got = null
  const res = await db.transaction(`playerGifts/${pid}/${id}`, (g) => {
    got = g || null
    return null
  })
  if (!res.committed || !got) return { error: 'gone' }
  const gift = cleanGift(got, skinIds)
  return gift ? { ok: true, ...gift, ...(got.take === true ? { take: true } : {}) } : { error: 'gone' }
}
