// Boss Maker (2026-12-20, Gaymi picked it from the bigger owner-power
// ideas): the owner builds a boss - name, body, colour, hat, size, health,
// speed, how hard it hits, its moves and a prize - and sends it into one
// live game. No browser imports: the server (api/_lib/liveEvents.js) checks
// with the same lists; the fighting is BossMoves.js.
//
// One: { name, body, color, hat, size, hp, speed, hit, slam, throw, call,
//        rage, prize }
//   slam   1 = slams the ground: a red ring shows where, jump to dodge it
//   throw  '' | 'rock' | 'fire' at players further off
//   call   0 = never, else how many zombies come to help each time
//   rage   1 = angry at half health: glows red, faster, hits harder
//   prize  { coins, gems, ... } | null - for everyone who hurt it
// In a game: servers/{id}/bosses/{bid} { name, prize, at } until it's
// beaten; the boss itself is one of the host's zombies. Saved: bossPlans/{id}.
export const BOSS_NAME_MAX = 24
export const BLACKOUT = 'blackout' // Take Back the City's own (TakeBackBoss.js), not one of the owner's
export const BOSS_PLANS_MAX = 30
export const BOSSES_MAX = 4 // alive in one game

// (Every monster body but the spider - tests check them against ZombieKinds.js.)
export const BOSS_BODIES = {
  brute: 'Brute', hunched: 'Hunched Ghoul', blob: 'Blob', beast: 'Zombie Dog', crawler: 'Crawler', bloater: 'Bloater', skinny: 'Skinny', screamer: 'Screamer', lurker: 'Lurker', spitter: 'Spitter', burrower: 'Burrower', armored: 'Armored',
  angel: 'Angel', seraph: 'Seraph', archangel: 'Archangel', cherub: 'Cherub', imp: 'Imp', hellhound: 'Hellhound', demon: 'Demon', fiend: 'Fiend', drowned: 'Drowned', sharkman: 'Sharkman', jelly: 'Jelly', angler: 'Angler',
}
export const BOSS_HATS = { '': 'No hat', party: 'Party hat', cone: 'Traffic cone', crown: 'Crown', propeller: 'Propeller cap', chicken: 'Chicken' }
export const BOSS_COLORS = { '#b3352a': 'Red', '#e07ab8': 'Pink', '#7a4ab3': 'Purple', '#3a6ab3': 'Blue', '#6f8a4a': 'Green', '#d4a52c': 'Gold', '#8a8a8a': 'Grey', '#2a2a2a': 'Black' }
export const BOSS_THROWS = { '': 'Nothing', rock: 'Rocks', fire: 'Fireballs' }

// Each number: lowest, highest, normal, and the ready picks (menus add Custom).
export const BOSS_NUMBERS = {
  size: { lo: 1, hi: 6, n: 2.5, picks: [['Big', 1.5], ['Huge', 2.5], ['Giant', 4]] },
  hp: { lo: 100, hi: 100000, n: 3000, picks: [['Easy', 1000], ['Medium', 3000], ['Hard', 10000]] },
  speed: { lo: 0.3, hi: 3, n: 1, picks: [['Slow', 0.6], ['Normal', 1], ['Fast', 1.5]] },
  hit: { lo: 0.1, hi: 10, n: 1, picks: [['Soft', 0.5], ['Normal', 1], ['Hard', 2]] },
  call: { lo: 1, hi: 10, n: 3, picks: [['A few', 3], ['Many', 6]] },
}

export const READY_BOSSES = {
  mudking: { name: 'The Mud King', body: 'brute', color: '#6f8a4a', hat: 'crown', size: 2.5, hp: 3000, speed: 0.8, hit: 1, slam: 1, throw: 'rock', call: 0, rage: 1, prize: { coins: 300 } },
  firelord: { name: 'Fire Lord', body: 'demon', color: '#b3352a', hat: '', size: 4, hp: 10000, speed: 1, hit: 1.5, slam: 1, throw: 'fire', call: 3, rage: 1, prize: { coins: 1000, gems: 10 } },
  chicken: { name: 'Sir Clucks', body: 'blob', color: '#d4a52c', hat: 'chicken', size: 1.5, hp: 1000, speed: 1.5, hit: 0.5, slam: 0, throw: '', call: 6, rage: 0, prize: { coins: 100 } },
}

const pick = (list, v, or) => (typeof v === 'string' && Object.hasOwn(list, v) ? v : or)
export function bossNumber(id, v) {
  const b = BOSS_NUMBERS[id]
  const n = v === null || v === undefined || v === '' ? NaN : Number(v)
  return Math.round(Math.max(b.lo, Math.min(b.hi, Number.isFinite(n) ? n : b.n)) * 100) / 100
}

// Everything but the name and the prize (the server cleans those), or null.
export function cleanBossBody(v) {
  if (!v || typeof v !== 'object') return null
  return {
    body: pick(BOSS_BODIES, v.body, 'brute'),
    color: typeof v.color === 'string' && /^#[0-9a-f]{6}$/i.test(v.color) ? v.color.toLowerCase() : '#b3352a',
    hat: pick(BOSS_HATS, v.hat, ''),
    size: bossNumber('size', v.size),
    hp: Math.round(bossNumber('hp', v.hp)),
    speed: bossNumber('speed', v.speed),
    hit: bossNumber('hit', v.hit),
    slam: v.slam ? 1 : 0,
    throw: pick(BOSS_THROWS, v.throw, ''),
    call: Number(v.call) > 0 ? Math.round(bossNumber('call', v.call)) : 0,
    rage: v.rage ? 1 : 0,
  }
}

// The short form that goes round with the host's zombies (`bo`), checked:
// which boss, its numbers, whether it's angry, and how many slams / throws /
// calls it has begun (a page plays each one when the count goes up).
export function cleanBossSnap(v) {
  if (!v || typeof v !== 'object' || !/^[a-z0-9]{8}$/.test(v.i) || typeof v.n !== 'string') return null
  const body = cleanBossBody(v)
  const c = [0, 1, 2].map((i) => Math.max(0, Math.min(1e6, Math.floor(Number(v.c?.[i]) || 0))))
  // eslint-disable-next-line no-control-regex -- stripping control characters is the point
  return { ...body, i: v.i, n: v.n.replace(/[\u0000-\u001f<>]/g, '').slice(0, BOSS_NAME_MAX), an: v.an ? 1 : 0, c }
}
