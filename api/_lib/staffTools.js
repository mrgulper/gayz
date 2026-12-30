// The Staff page's extra tools (2026-12-30), used by roles.js staffCall:
//   I've Got This   a team member takes a report, so two people don't work
//                   on the same one. It lasts CLAIM_MS; a higher role can
//                   take it over.
//   Player's Past   earlier warnings, mutes, bans and team actions of a
//                   reported player. Never the owner's private notes.
//   Sound Vote      the owner asks the team to compare sounds: Old, New or
//                   Neither. It only counts votes, the owner decides.
//
// Realtime Database:
//   reportClaims/{reportId}  { by, byName, role, at }
//   soundVote                { open, at, from, groups: [{ title, sub,
//                              list: [{ id, name, note, old }] }] }
//                            `from` = the site the sound files are on; it
//                            never leaves the server (the files go through
//                            soundFile)
//   soundVotes/{pid}         { n: name, r: role, v: { soundId: 'new' | 'old' | 'none' } }
import { ServerError } from './servers.js'
import { validPid, cleanText, activeBan, activeMute } from './admin.js'
import { ROLE_BY_ID } from '../../src/game/RoleList.js'

export const CLAIM_MS = 60 * 60 * 1000
export const VOTE_CHOICES = ['new', 'old', 'none']
const PAST_LOG_MAX = 15
const SOUNDS_MAX = 400
const SOUND_BYTES_MAX = 400_000
const SOUND_ID = /^[A-Za-z0-9_-]{1,40}$/
const FROM_RE = /^https:\/\/[a-z0-9-]+\.vercel\.app$/

const entries = (o) => Object.entries(o && typeof o === 'object' ? o : {})

// --- I've Got This ---

export function liveClaim(c, now) {
  if (!c || !validPid(c.by) || !ROLE_BY_ID[c.role] || !(Number(c.at) > now - CLAIM_MS)) return null
  return { by: c.by, byName: cleanText(c.byName, 24), role: c.role, at: Number(c.at) }
}

// Taken by somebody else whose role isn't below mine?
export function claimBlocks(c, me, rank, now) {
  const live = liveClaim(c, now)
  return !!live && live.by !== me.pid && ROLE_BY_ID[live.role].rank >= rank
}

export async function claimReport(db, me, role, id, now) {
  const { committed } = await db.transaction(`reportClaims/${id}`, (cur) =>
    claimBlocks(cur, me, role.rank, now) ? undefined : { by: me.pid, byName: me.rec.nick || me.pid, role: role.id, at: now }
  )
  if (!committed) throw new ServerError(409, 'claimed')
  // Old ones nobody finished.
  const old = entries(await db.get('reportClaims')).filter(([, c]) => !liveClaim(c, now))
  if (old.length) await db.update(Object.fromEntries(old.map(([k]) => [`reportClaims/${k}`, null])))
  return { ok: true }
}

export async function letGoReport(db, me, role, id, now) {
  if (claimBlocks(await db.get(`reportClaims/${id}`), me, role.rank, now)) throw new ServerError(409, 'claimed')
  await db.update({ [`reportClaims/${id}`]: null })
  return { ok: true }
}

// --- Player's Past ---

export async function playerPast(db, pid, staffLog, now) {
  const [warnings, mute, ban] = await Promise.all([db.get(`warnings/${pid}`), db.get(`mutes/${pid}`), db.get(`bans/${pid}`)])
  const time = (rec, active) => (rec && typeof rec === 'object' ? { at: Number(rec.at) || 0, until: Number(rec.until) || 0, reason: cleanText(rec.reason, 120), on: !!active(rec, now), kick: rec.kick === true } : null)
  return {
    ok: true,
    warnings: entries(warnings)
      .map(([, w]) => ({ text: cleanText(w?.text, 300), at: Number(w?.at) || 0 }))
      .sort((a, b) => b.at - a.at),
    mute: time(mute, activeMute),
    ban: time(ban, activeBan),
    log: staffLog.filter((e) => e.target === pid && e.what !== 'report').slice(0, PAST_LOG_MAX),
  }
}

// --- Sound Vote ---

function cleanGroups(raw) {
  const seen = new Set()
  return (Array.isArray(raw) ? raw : [])
    .map((g) => ({
      title: cleanText(g?.title, 60),
      sub: cleanText(g?.sub, 300),
      list: (Array.isArray(g?.list) ? g.list : [])
        .filter((s) => SOUND_ID.test(s?.id) && cleanText(s.name, 60) && !seen.has(s.id) && seen.size < SOUNDS_MAX && seen.add(s.id))
        .map((s) => ({ id: s.id, name: cleanText(s.name, 60), note: cleanText(s.note, 100), old: s.old === true })),
    }))
    .filter((g) => g.title && g.list.length)
}

const soundsOf = (vote) => new Map(cleanGroups(vote?.groups).flatMap((g) => g.list.map((s) => [s.id, s])))
const cleanVotes = (v, sounds) => Object.fromEntries(entries(v).filter(([id, c]) => sounds.has(id) && VOTE_CHOICES.includes(c)))

export async function soundVoteOpen(db) {
  return (await db.get('soundVote/open')) === true
}

// The owner starts one: a new list, no votes yet.
export async function startSoundVote(db, { groups, from } = {}, now = Date.now()) {
  const list = cleanGroups(groups)
  if (!list.length || !FROM_RE.test(from)) throw new ServerError(400, 'bad-request')
  await db.update({ soundVote: { open: true, at: now, from, groups: list }, soundVotes: null })
  return { ok: true, sounds: list.reduce((n, g) => n + g.list.length, 0) }
}

// Stopping keeps the votes, to look at.
export async function stopSoundVote(db) {
  if (await db.get('soundVote')) await db.update({ 'soundVote/open': false })
  return { ok: true }
}

// The owner's view: who picked what, per sound.
export async function soundVoteState(db) {
  const [vote, all] = await Promise.all([db.get('soundVote'), db.get('soundVotes')])
  const sounds = soundsOf(vote)
  const votes = {}
  let people = 0
  for (const [pid, rec] of entries(all)) {
    const mine = validPid(pid) ? entries(cleanVotes(rec?.v, sounds)) : []
    if (mine.length) people++
    for (const [id, choice] of mine) ((votes[id] ||= {})[choice] ||= []).push(cleanText(rec.n, 24) || pid)
  }
  return { open: vote?.open === true, at: Number(vote?.at) || 0, people, votes }
}

async function openVote(db) {
  const vote = await db.get('soundVote')
  if (vote?.open !== true) throw new ServerError(404, 'vote-over')
  return vote
}

export async function soundList(db, me) {
  const vote = await openVote(db)
  const mine = cleanVotes(await db.get(`soundVotes/${me.pid}/v`), soundsOf(vote))
  return { ok: true, groups: cleanGroups(vote.groups), mine }
}

export async function castSoundVote(db, me, role, { id, choice } = {}) {
  const sound = soundsOf(await openVote(db)).get(id)
  if (!sound || !(choice === null || VOTE_CHOICES.includes(choice)) || (choice === 'old' && !sound.old)) throw new ServerError(400, 'bad-request')
  await db.update({ [`soundVotes/${me.pid}/n`]: me.rec.nick || me.pid, [`soundVotes/${me.pid}/r`]: role.id, [`soundVotes/${me.pid}/v/${id}`]: choice })
  return { ok: true }
}

// One sound file, only from the list the owner made.
export async function soundFile(db, { id, which } = {}, get = fetch) {
  const vote = await openVote(db)
  const sound = soundsOf(vote).get(id)
  if (!sound || !['new', 'old'].includes(which) || (which === 'old' && !sound.old) || !FROM_RE.test(vote.from)) throw new ServerError(400, 'bad-request')
  const res = await get(`${vote.from}/newsounds/${id}-${which}.mp3`, { redirect: 'error', signal: AbortSignal.timeout(8000) }).catch(() => null)
  if (!res?.ok || !String(res.headers.get('content-type')).startsWith('audio/')) throw new ServerError(404, 'no-sound')
  const buf = Buffer.from(await res.arrayBuffer())
  if (!buf.length || buf.length > SOUND_BYTES_MAX) throw new ServerError(404, 'no-sound')
  return { ok: true, mp3: buf.toString('base64') }
}
