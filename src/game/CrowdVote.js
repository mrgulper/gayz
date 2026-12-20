// Crowd Vote (2026-12-20, Gaymi picked it from the bigger owner-power
// ideas): everyone in one live game votes on what happens next, and the
// winner happens by itself. The owner picks the 2-4 choices, or "surprise"
// picks them, once or every few minutes. No browser imports: the server
// (api/_lib/liveExtras.js) runs the vote; the box is in LiveExtras.js.
//
//   servers/{id}/vote     { n, until, opts: [{ id, n }], done: { i, at } }
//   servers/{id}/voted/{n}/{slot} = the choice's number
//   servers/{id}/voteAuto { every, secs, count, next }

// What can be voted on -> the owner commands it becomes (ownerPowers.js).
// zombies: only in games with zombies. amount: [normal, highest].
const laws = (l) => [{ k: 'laws', laws: l, mins: 2 }]
export const VOTE_CHOICES = {
  boss: { zombies: true, cmds: [{ k: 'boss' }] },
  horde: { zombies: true, cmds: [{ k: 'horde', n: 10 }] },
  bigHorde: { zombies: true, cmds: [{ k: 'horde', n: 20 }] },
  clear: { zombies: true, cmds: [{ k: 'clear' }] },
  oneHit: { zombies: true, cmds: laws({ hit: 1 }) },
  fastZombies: { zombies: true, cmds: laws({ zs: 1.8 }) },
  safe: { zombies: true, cmds: laws({ safe: 1 }) },
  moon: { cmds: laws({ g: 0.2, j: 1.6 }) },
  fast: { cmds: laws({ ps: 1.6 }) },
  giant: { cmds: laws({ size: 2.5 }) },
  blizzard: { cmds: [{ k: 'sky', weather: 'blizzard' }] },
  storm: { cmds: [{ k: 'sky', weather: 'thunderstorm' }] },
  fog: { cmds: [{ k: 'sky', weather: 'fog' }] },
  night: { cmds: [{ k: 'sky', time: 'night' }] },
  day: { cmds: [{ k: 'sky', time: 'day', weather: 'clear' }] },
  coins: { amount: [100, 100000], gift: 'coins' },
  gems: { amount: [3, 1000], gift: 'gems' },
}
export const VOTE_MIN = 2
export const VOTE_MAX = 4
export const VOTE_SECONDS = [15, 30, 60]
export const VOTE_SECONDS_LO = 10
export const VOTE_SECONDS_HI = 120
export const VOTE_EVERY = [3, 5, 10] // minutes
export const VOTE_EVERY_LO = 3
export const VOTE_EVERY_HI = 60
// The result stays up (and is handed out) this long.
export const VOTE_DONE_MS = 8000

// The game modes (servers/{id}/mode) whose zombies the choices work on.
const ZOMBIE_MODES = ['main', 'zone']

// [{ id, n }]: known, different, 2 to 4 of them - or null.
export function cleanOpts(v) {
  const out = []
  for (const o of Object.values(v && typeof v === 'object' ? v : {})) {
    const id = typeof o === 'string' ? o : o?.id
    if (typeof id !== 'string' || !Object.hasOwn(VOTE_CHOICES, id) || out.some((x) => x.id === id)) continue
    const most = VOTE_CHOICES[id].amount
    const n = Math.floor(Number(o?.n))
    out.push(most ? { id, n: n >= 1 ? Math.min(most[1], n) : most[0] } : { id })
  }
  return out.length >= VOTE_MIN && out.length <= VOTE_MAX ? out : null
}

// `count` random choices that fit the game mode. rand: 0-1.
export function surpriseOpts(count, mode = 'main', rand = Math.random) {
  const pool = Object.keys(VOTE_CHOICES).filter((id) => !VOTE_CHOICES[id].zombies || ZOMBIE_MODES.includes(mode))
  const out = []
  const want = Math.max(VOTE_MIN, Math.min(VOTE_MAX, Math.round(Number(count)) || 3))
  while (out.length < want) out.push({ id: pool.splice(Math.floor(rand() * pool.length), 1)[0] })
  return cleanOpts(out)
}

// How many each choice has. votes: { slot: i }; live(slot): still here?
export function countVotes(opts, votes, live = () => true) {
  const counts = opts.map(() => 0)
  for (const [slot, i] of Object.entries(votes || {})) if (Number.isInteger(i) && i >= 0 && i < counts.length && live(slot)) counts[i]++
  return counts
}

// The winner's number (a tie: one of the tied at random), -1 = nobody voted.
export function voteWinner(counts, rand = Math.random) {
  const top = Math.max(0, ...counts)
  if (!top) return -1
  const tied = counts.flatMap((c, i) => (c === top ? [i] : []))
  return tied[Math.floor(rand() * tied.length)]
}
