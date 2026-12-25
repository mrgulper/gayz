// The numbers the whole world shares: the World Goal, the World Outbreak
// map and the Weekly Story's vote (2026-12-24). Players used to write these
// straight into Firestore, signed in or not, so a script could push them up
// as fast as it liked. Now they ask here, and one internet connection can
// only add so much a day. Everyone still counts, signed in or not.
//
// POST /api/live { action: 'worldAdd', kind, ... } -> { ok, added }
//   { kind: 'goal', week: '2026-W52', n }
//   { kind: 'outbreak', season: '2026-12', country, n }
//   { kind: 'story', week, side: 'a' | 'b' }
// `added` can be less than asked (today's share is used up): the game keeps
// the rest on its pile and tries again later (WorldGoal.js, WorldOutbreak.js).
//
// Layout in the Realtime Database:
//   worldAdds/{YYYY-MM-DD, or the week for votes}/{ipKey}/{kind}: n
//   (ipKey = the scrambled internet address, handle.js). Old days are
//   dropped by the next person's first add.
import { ServerError } from './servers.js'
import { worldGoalForWeek } from '../../src/game/WorldGoal.js'
import { outbreakSeason, validCountry } from '../../src/game/WorldOutbreak.js'
import { _thisWeekStr } from '../../src/game/ProgressStore.js'

const DAY = 86400000
// The most one call may add: what the game sends at a time.
export const ADD_MAX = 20000
// Guesses. A family or a school shares one connection, so these are far
// above what one player does in a day.
export const GOAL_SHARE = 0.2 // of the week's target, per connection a day
export const OUTBREAK_PER_DAY = 10000
export const VOTES_PER_WEEK = 20

const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10)

// Weeks turn at midnight on each player's own clock, so for a day either
// side both weeks are right. `back` = how many days late is still fine.
function weekOk(week, now, back) {
  if (typeof week !== 'string' || !/^\d{4}-W\d{1,2}$/.test(week)) return false
  for (let d = -back; d <= 1; d++) if (_thisWeekStr(new Date(now + d * DAY)) === week) return true
  return false
}

function wholeNumber(n) {
  const v = Math.floor(Number(n))
  if (!(v > 0)) throw new ServerError(400, 'bad-request')
  return Math.min(v, ADD_MAX)
}

// Takes up to `want` from this connection's share. -> how much it got, and
// whether it was the first of the day (or week).
async function take(db, path, want, share) {
  let got = 0
  let first = false
  await db.transaction(path, (cur) => {
    const used = Math.max(0, Math.floor(Number(cur) || 0))
    first = !used
    got = Math.max(0, Math.min(want, share - used))
    return got ? used + got : undefined
  })
  return { got, first }
}

// What to add where, or an error for anything that isn't right.
function plan(body, now) {
  if (body.kind === 'goal') {
    // A pile from last week still counts for last week.
    if (!weekOk(body.week, now, 8)) throw new ServerError(400, 'bad-request')
    return { box: dayOf(now), want: wholeNumber(body.n), share: Math.ceil(worldGoalForWeek(body.week).target * GOAL_SHARE), doc: `worldGoal/${body.week}`, field: 'count' }
  }
  if (body.kind === 'outbreak') {
    const ok = [-DAY, 0, DAY].some((d) => outbreakSeason(new Date(now + d)) === body.season)
    if (!ok || !validCountry(body.country)) throw new ServerError(400, 'bad-request')
    return { box: dayOf(now), want: wholeNumber(body.n), share: OUTBREAK_PER_DAY, doc: `outbreak/${body.season}`, field: `c${body.country}` }
  }
  if (body.kind === 'story') {
    if (!weekOk(body.week, now, 1) || !['a', 'b'].includes(body.side)) throw new ServerError(400, 'bad-request')
    return { box: body.week, want: 1, share: VOTES_PER_WEEK, doc: `storyVotes/${body.week}`, field: body.side }
  }
  throw new ServerError(400, 'bad-request')
}

// Boxes nobody needs any more: days before yesterday, weeks before last.
async function dropOld(db, now) {
  const keep = new Set([0, 1].map((d) => dayOf(now - d * DAY)))
  for (let d = -1; d <= 8; d++) keep.add(_thisWeekStr(new Date(now - d * DAY)))
  const gone = {}
  for (let d = 2; d <= 30; d++) {
    for (const box of [dayOf(now - d * DAY), _thisWeekStr(new Date(now - d * DAY))]) if (!keep.has(box)) gone[`worldAdds/${box}`] = null
  }
  await db.update(gone)
}

// fs = firestoreRest.js; null on the test site and in local runs, which
// must never touch the real game's numbers.
export async function worldAdd(db, fs, body = {}, now = Date.now()) {
  const p = plan(body, now)
  if (!fs) throw new ServerError(503, 'not-set-up')
  const path = `worldAdds/${p.box}/${body._ip || 'unknown'}/${body.kind}`
  const { got: added, first } = await take(db, path, p.want, p.share)
  if (!added) throw new ServerError(429, 'slow-down')
  try {
    await fs.addToCount(p.doc, p.field, added)
  } catch (err) {
    // Not counted, so it doesn't use up the share either.
    await db.increment({ [path]: -added })
    throw err
  }
  if (first) await dropOld(db, now).catch(() => null)
  return { ok: true, added }
}
