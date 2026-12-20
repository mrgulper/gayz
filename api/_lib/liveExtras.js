// Zones, characters and votes in one live game (2026-12-20; bosses, portals
// and missions: liveEvents.js). The lists and
// limits are shared with the game: src/game/Zones.js, Talkers.js,
// CrowdVote.js (their headers say what is kept where). ownerPowers.js hands
// its commands here; servers.js calls extraDeliveries with every sync.
//
//   servers/{id}/zn, tn      the newest change to the zones / characters: a
//                            page says which it has (zh, th) and only gets
//                            the list when it's behind
//   servers/{id}/talkerGot/{tid}/{Player ID or slot} = 1: had its gift
import { randomInt } from 'node:crypto'
import { cleanAmounts } from '../../src/game/Currencies.js'
import { cleanZone, ZONE_MINUTES_MAX, ZONES_MAX } from '../../src/game/Zones.js'
import { CHARACTERS_MAX, GIFT_NEAR, SAY_MS, TALKER_LINE_MAX, TALKER_LINES_MAX, TALKER_LOOKS, TALKER_NAME_MAX, TALKERS_MAX } from '../../src/game/Talkers.js'
import { cleanOpts, countVotes, surpriseOpts, VOTE_CHOICES, VOTE_DONE_MS, VOTE_EVERY_HI, VOTE_EVERY_LO, VOTE_MAX, VOTE_MIN, VOTE_SECONDS_HI, VOTE_SECONDS_LO, voteWinner } from '../../src/game/CrowdVote.js'
import { floorAt } from './cityBuild.js'
import { cleanGift, cleanText, newKey, num, OwnerError } from './ownerPowers.js'
import { eventCommand, eventDeliveries, eventsNow } from './liveEvents.js'

export const EXTRA_COMMANDS = ['zone', 'zoneOff', 'talker', 'talkerOff', 'say', 'vote', 'voteAuto', 'voteStop', 'bigboss', 'bossOff', 'portal', 'portalOff', 'mission', 'missionStop']
const ID_RE = /^[a-z0-9]{8}$/
const bad = () => new OwnerError('bad-request')
const newId = () => newKey().toLowerCase()
// The next change number: always higher than the last.
const bump = (was, now) => Math.max(now, (Number(was) || 0) + 1)
const obj = (v) => (v && typeof v === 'object' ? v : {})

// --- what's there now ---

export function liveZones(server, now) {
  return Object.entries(obj(server?.zones))
    .map(([id, z]) => ({ id, at: Number(z?.at) || 0, until: Number(z?.until) || 0, zone: cleanZone(z) }))
    .filter((z) => z.zone && (!z.until || z.until > now))
    .sort((a, b) => a.at - b.at)
    .map(({ id, until, zone }) => ({ id, ...zone, left: until ? Math.ceil((until - now) / 1000) : 0 }))
}

// { name, look, lines, gift } inside the limits, or null.
// skinIds: the Market skins it may look like.
export function cleanTalker(v, skinIds) {
  if (!v || typeof v !== 'object') return null
  const name = cleanText(v.name, TALKER_NAME_MAX)
  if (!name) return null
  const look = Object.hasOwn(TALKER_LOOKS, v.look) || skinIds?.has(v.look) ? v.look : Object.keys(TALKER_LOOKS)[0]
  const lines = Object.values(obj(v.lines)).map((l) => cleanText(l, TALKER_LINE_MAX)).filter(Boolean).slice(0, TALKER_LINES_MAX)
  const gift = cleanGift({ ...obj(v.gift), skins: [], text: '' }, new Set())
  return { name, look, lines, gift: gift && cleanAmounts(gift) }
}

export function liveTalkers(server, now) {
  return Object.entries(obj(server?.talkers))
    .filter(([id, t]) => ID_RE.test(id) && t?.name)
    .map(([id, t]) => {
      const age = now - (Number(t.say?.n) || 0)
      return { id, name: t.name, look: t.look, lines: Object.values(obj(t.lines)), gift: t.gift ? 1 : 0, x: t.x, y: t.y, z: t.z, ...(t.say && age < SAY_MS ? { say: { n: t.say.n, text: t.say.text, left: Math.round((SAY_MS - age) / 100) / 10 } } : {}) }
    })
}

// The vote for a page (or the owner's tools): running, or just decided.
export function voteNow(server, now, live, slot = '') {
  const v = server?.vote
  const opts = v && cleanOpts(v.opts)
  if (!opts) return null
  if (v.done) return now - (Number(v.done.at) || 0) < VOTE_DONE_MS ? { n: v.n, opts, done: Number(v.done.i) } : null
  const votes = obj(server.voted?.[v.n])
  return { n: v.n, opts, left: Math.max(0, Math.ceil((v.until - now) / 100) / 10), counts: countVotes(opts, votes, live), ...(Number.isInteger(votes[slot]) ? { mine: votes[slot] } : {}) }
}

export function extrasNow(server, now) {
  const live = (slot) => now - (Number(server?.players?.[slot]?.t) || 0) < 10000
  return {
    zones: liveZones(server, now),
    talkers: liveTalkers(server, now).map(({ id, name, gift, x, z }) => ({ id, name, gift, x, z })),
    vote: voteNow(server, now, live),
    voteAuto: server?.voteAuto ? { every: server.voteAuto.every } : null,
    ...eventsNow(server, now, live),
  }
}

// --- the owner's commands ---

function startVote(base, server, opts, secs, updates, now) {
  const n = bump(server.vote?.n, now)
  server.vote = updates[`${base}/vote`] = { n, until: now + Math.round(secs * 1000), opts }
  server.voted = updates[`${base}/voted`] = null
}
const voteSecs = (v) => Math.round(num(v ?? 30, VOTE_SECONDS_LO, VOTE_SECONDS_HI) ?? 30)

// Adds the command's database writes to `updates`; `server` is kept in step.
export async function extraCommand(db, serverId, server, cmd, updates, { skinIds, now, live }) {
  const base = `servers/${serverId}`
  const zonesChanged = () => { server.zn = updates[`${base}/zn`] = bump(server.zn, now) }
  const talkersChanged = () => { server.tn = updates[`${base}/tn`] = bump(server.tn, now) }
  switch (cmd.k) {
    case 'zone': {
      const zone = cleanZone(cmd.zone)
      if (!zone) throw bad()
      const on = new Set(liveZones(server, now).map((z) => z.id))
      if (on.size >= ZONES_MAX) throw new OwnerError('zones-full')
      server.zones = obj(server.zones)
      // (Run-out ones are tidied away here.)
      for (const id of Object.keys(server.zones)) {
        if (on.has(id)) continue
        updates[`${base}/zones/${id}`] = null
        delete server.zones[id]
      }
      const mins = num(cmd.mins, 0, ZONE_MINUTES_MAX) || 0
      const id = newId()
      server.zones[id] = updates[`${base}/zones/${id}`] = { ...zone, until: mins ? now + Math.round(mins * 60000) : 0, at: bump(server.zn, now) }
      return zonesChanged()
    }
    case 'zoneOff':
      // (No id = every zone.)
      if (cmd.id === undefined || cmd.id === null) server.zones = updates[`${base}/zones`] = null
      else {
        if (!ID_RE.test(cmd.id)) throw bad()
        updates[`${base}/zones/${cmd.id}`] = null
        if (server.zones) delete server.zones[cmd.id]
      }
      return zonesChanged()
    case 'talker': {
      const t = cleanTalker(cmd.talker, skinIds)
      if (!t) throw bad()
      server.talkers = obj(server.talkers)
      if (Object.keys(server.talkers).length >= TALKERS_MAX) throw new OwnerError('talkers-full')
      let [x, y, z] = [num(cmd.x, -1e5, 1e5), num(cmd.y, -520, 520), num(cmd.z, -1e5, 1e5)]
      if (cmd.x === undefined) {
        // No spot: beside a random player.
        const people = Object.entries(server.players || {}).filter(([slot, p]) => live(slot) && !p.ghost && !p.own)
        if (!people.length) throw new OwnerError('gone')
        const p = people[randomInt(people.length)][1]
        ;[x, y, z] = [(Number(p.x) || 0) + 2, Number(p.y) || 0, Number(p.z) || 0]
      }
      if (x === null || z === null) throw bad()
      if (cmd.x !== undefined && (cmd.y === undefined || y === null)) y = floorAt(server, x, z)
      const id = newId()
      server.talkers[id] = updates[`${base}/talkers/${id}`] = { ...t, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, z: Math.round(z * 100) / 100 }
      return talkersChanged()
    }
    case 'talkerOff':
      if (cmd.id === undefined || cmd.id === null) {
        server.talkers = updates[`${base}/talkers`] = null
        server.talkerGot = updates[`${base}/talkerGot`] = null
      } else {
        if (!ID_RE.test(cmd.id)) throw bad()
        updates[`${base}/talkers/${cmd.id}`] = null
        updates[`${base}/talkerGot/${cmd.id}`] = null
        if (server.talkers) delete server.talkers[cmd.id]
      }
      return talkersChanged()
    case 'say': {
      const text = cleanText(cmd.text, TALKER_LINE_MAX)
      if (!text || !ID_RE.test(cmd.id)) throw bad()
      if (!server.talkers?.[cmd.id]) throw new OwnerError('no-talker')
      server.talkers[cmd.id].say = updates[`${base}/talkers/${cmd.id}/say`] = { n: bump(server.talkers[cmd.id].say?.n, now), text }
      return talkersChanged()
    }
    case 'vote': {
      if (server.vote && !server.vote.done) throw new OwnerError('vote-on')
      const opts = cmd.surprise ? surpriseOpts(cmd.surprise, server.mode) : cleanOpts(cmd.opts)
      if (!opts) throw bad()
      return startVote(base, server, opts, voteSecs(cmd.secs), updates, now)
    }
    case 'voteAuto':
      server.voteAuto = updates[`${base}/voteAuto`] = {
        every: num(cmd.every ?? 5, VOTE_EVERY_LO, VOTE_EVERY_HI) ?? 5,
        secs: voteSecs(cmd.secs),
        count: Math.round(num(cmd.count ?? 3, VOTE_MIN, VOTE_MAX) ?? 3),
        next: now,
      }
      return
    case 'voteStop':
      server.vote = updates[`${base}/vote`] = null
      server.voted = updates[`${base}/voted`] = null
      server.voteAuto = updates[`${base}/voteAuto`] = null
      return
    default:
      return eventCommand(db, serverId, server, cmd, updates, { now })
  }
}

// The host's sync (one at a time, so a vote is never counted twice): ends a
// vote that's up and does what won; starts the next one of "every few
// minutes". command(cmd) runs an owner command.
export async function runVote(db, serverId, server, now, live, command) {
  const base = `servers/${serverId}`
  const v = server.vote
  if (v && !v.done) {
    const opts = cleanOpts(v.opts)
    if (opts && now < v.until) return
    const i = opts ? voteWinner(countVotes(opts, server.voted?.[v.n], live)) : -1
    v.done = { i, at: now }
    await db.update({ [`${base}/vote/done`]: v.done })
    if (i < 0) return
    const choice = VOTE_CHOICES[opts[i].id]
    if (choice.gift) {
      for (const [slot, p] of Object.entries(server.players || {})) if (live(slot) && !p.ghost && !p.own) await command({ k: 'give', to: slot, [choice.gift]: opts[i].n })
    } else for (const cmd of choice.cmds) await command(cmd)
    return
  }
  const a = server.voteAuto
  if (!a || now < a.next) return
  const updates = { [`${base}/voteAuto/next`]: (a.next = now + a.every * 60000) }
  startVote(base, server, surpriseOpts(a.count, server.mode), a.secs, updates, now)
  await db.update(updates)
}

// --- with every sync ---

// Puts zones, characters and the vote into `out` for this page; takes its
// vote (body.vt { n, i }) and hands it a character's gift (body.tg = which).
export async function extraDeliveries(db, ctx) {
  const { serverId, server, playerId, plays, live, body, updates, out, now } = ctx
  await eventDeliveries(db, ctx)
  const base = `servers/${serverId}`
  if (server.zn) out.zones = { n: server.zn, ...(Number(body.zh) === server.zn ? {} : { list: liveZones(server, now) }) }
  if (server.tn) out.talkers = { n: server.tn, ...(Number(body.th) === server.tn ? {} : { list: liveTalkers(server, now) }) }
  const v = server.vote
  if (plays && v && !v.done && now < v.until && Number(body.vt?.n) === v.n && Number.isInteger(body.vt.i) && body.vt.i >= 0 && body.vt.i < (cleanOpts(v.opts) || []).length && server.voted?.[v.n]?.[playerId] !== body.vt.i) {
    server.voted = { [v.n]: { ...obj(server.voted?.[v.n]), [playerId]: body.vt.i } }
    updates[`${base}/voted/${v.n}/${playerId}`] = body.vt.i
  }
  const vote = voteNow(server, now, live, playerId)
  if (vote) out.vote = vote
  if (plays && ID_RE.test(body.tg)) {
    const t = server.talkers?.[body.tg]
    const me = obj(body.state)
    const gift = t?.gift && cleanGift({ ...t.gift, skins: [] }, new Set())
    // (A little further than the page asks from: they may be walking.)
    if (gift && Math.hypot(Number(me.x) - t.x, Number(me.z) - t.z) < GIFT_NEAR + 3) {
      const key = (await db.get(`serverPids/${serverId}/${playerId}`)) || playerId
      if (!server.talkerGot?.[body.tg]?.[key]) {
        updates[`${base}/talkerGot/${body.tg}/${key}`] = 1
        out.oq.push({ k: 'give', ...gift, talker: 1 })
      }
      out.tgot = body.tg
    }
  }
}

// --- the saved characters ---

export async function savedCharacters(db, skinIds) {
  return Object.entries(obj(await db.get('characters')))
    .map(([id, c]) => ({ id, at: Number(c?.at) || 0, ...cleanTalker(c, skinIds) }))
    .filter((c) => c.name && ID_RE.test(c.id))
    .sort((a, b) => b.at - a.at)
}

export async function saveCharacter(db, { id, talker } = {}, skinIds, now = Date.now()) {
  const clean = cleanTalker(talker, skinIds)
  if (!clean || (id && !ID_RE.test(id))) throw bad()
  const all = obj(await db.get('characters'))
  if (id && !all[id]) throw new OwnerError('gone')
  if (!id && Object.keys(all).length >= CHARACTERS_MAX) throw new OwnerError('full')
  const key = id || newId()
  await db.update({ [`characters/${key}`]: { ...clean, at: now } })
  return { ok: true, id: key }
}

export async function deleteCharacter(db, { id } = {}) {
  if (!ID_RE.test(id)) throw bad()
  await db.update({ [`characters/${id}`]: null })
  return { ok: true }
}
