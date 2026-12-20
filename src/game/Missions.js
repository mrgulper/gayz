// Live Missions (2026-12-20, Gaymi picked it from the bigger owner-power
// ideas): a job the owner gives everyone in one live game, with a prize.
// One at a time. No browser imports: the server (api/_lib/liveEvents.js)
// checks with the same lists and decides who did it; the box, the marker
// and the items are LiveMission.js.
//   kill    beat n zombies (any, bosses, or one kind)
//   reach   get to a spot
//   find    find n glowing items hidden around a spot
//   defend  stay in a circle for `secs` seconds while zombies come
// how: 'team' one bar for everyone, all who helped get the prize;
//      'race' everyone has their own bar, the first to finish gets it.
//
// One: { title, kind, how, zk, n, secs, r, far, mins, prize }. In a game:
// servers/{id}/mission, the same plus { id, start, until, x, y, z, spots,
// t, done }, and servers/{id}/mprog/{id}/{slot}: how far each player is.
// Saved ones: missions/{id}.
import { LOBBY_ZOMBIES } from './LobbyRules.js'

export const MISSION_KINDS = { kill: 'Beat zombies', reach: 'Reach a place', find: 'Find items', defend: 'Defend a spot' }
export const MISSION_HOW = { team: 'Together', race: 'Race' }
export const MISSION_TARGETS = ['any', 'boss', ...Object.keys(LOBBY_ZOMBIES)]
export const MISSION_TITLE_MAX = 40
export const MISSIONS_MAX = 30 // saved
export const MISSION_MINUTES = [3, 5, 10]
export const MISSION_MINUTES_MAX = 120
export const MISSION_DONE_MS = 9000
// How close (blocks) picks an item up.
export const ITEM_NEAR = 1.8

// For each kind: the numbers it uses - lowest, highest, normal, ready picks.
//   far = how far off a spot nobody picked is; for find, how spread out.
export const MISSION_NUMBERS = {
  kill: { n: { lo: 1, hi: 500, n: 25, picks: [10, 25, 50] } },
  reach: { far: { lo: 10, hi: 300, n: 60, picks: [30, 60, 100] }, r: { lo: 2, hi: 30, n: 5, picks: [3, 5, 10] } },
  find: { n: { lo: 1, hi: 30, n: 5, picks: [5, 10, 20] }, far: { lo: 8, hi: 150, n: 40, picks: [20, 40, 80] } },
  defend: { secs: { lo: 10, hi: 1200, n: 60, picks: [30, 60, 120] }, r: { lo: 3, hi: 50, n: 8, picks: [5, 8, 15] }, far: { lo: 5, hi: 200, n: 20, picks: [10, 20, 60] } },
}

export const READY_MISSIONS = {
  clean: { title: 'Zombie Clean-Up', kind: 'kill', how: 'team', zk: 'any', n: 25, mins: 0, prize: { coins: 200 } },
  dash: { title: 'Treasure Dash', kind: 'find', how: 'race', n: 5, far: 40, mins: 5, prize: { coins: 500 } },
  sprint: { title: 'Run For It', kind: 'reach', how: 'race', far: 100, r: 5, mins: 3, prize: { coins: 300 } },
  hold: { title: 'Hold The Line', kind: 'defend', how: 'team', secs: 60, r: 8, far: 20, mins: 0, prize: { coins: 400, gems: 5 } },
}

// Everything but the title and the prize (the server cleans those), or null.
export function cleanMissionJob(v) {
  if (!v || typeof v !== 'object' || !Object.hasOwn(MISSION_KINDS, v.kind)) return null
  const out = { kind: v.kind, how: v.how === 'race' ? 'race' : 'team' }
  for (const [id, b] of Object.entries(MISSION_NUMBERS[v.kind])) {
    const n = v[id] === null || v[id] === undefined || v[id] === '' ? NaN : Number(v[id])
    out[id] = Math.round(Math.max(b.lo, Math.min(b.hi, Number.isFinite(n) ? n : b.n)))
  }
  if (v.kind === 'kill') out.zk = MISSION_TARGETS.includes(v.zk) ? v.zk : 'any'
  out.mins = Math.round(Math.max(0, Math.min(MISSION_MINUTES_MAX, Number(v.mins) || 0)) * 10) / 10
  return out
}

// How much there is to do (zombies, items, seconds; reach: 1).
export const missionGoal = (m) => (m.kind === 'defend' ? m.secs : m.kind === 'reach' ? 1 : m.n)

// Does a beaten zombie count? kind: null for a plain one.
export const missionKill = (m, kind, boss) => (m.zk === 'any' ? true : m.zk === 'boss' ? !!boss : !boss && (kind || 'zombie') === m.zk)

// Needs the host to look for spots (nobody picked one, or items to hide).
export const missionNeedsSpots = (m) => m.kind === 'find' ? !m.spots : m.kind !== 'kill' && !Number.isFinite(m.x)
