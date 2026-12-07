// The Kart Arena Deathmatch map (2026-11-29, nine-ideas batch 5 - Gaymi:
// "one new Kart Arena map (121 x 121)", karts parked round it you hop in
// and out of, shoot and ram from them; a raised ring track instead of an
// upside-down loop, which block physics can't drive). 121 x 121 like the
// others (half 60), the void round it, spawns and waypoints out in the
// ring. DeathmatchMaps.js lists it in DM_MAPS (kartArenaMap() below);
// DeathmatchKarts.js parks the karts (KART_PADS) and does the ramming.
//
// The middle is open asphalt: a stunt box (step up, drop off) and four
// kickers (two steps up, then a drop) pointing out at the ring. Round it
// the Ring: a raised track on pillars (its deck at y 3, so you drive on
// y 4 and can walk or drive under it), rails on both sides, a ramp up
// from the middle and a ramp down to the outside on each of the four
// axes, and a jump gap (3 blocks, a kart at speed flies over; on foot you
// drop to the floor) on each diagonal. Outside it: a carport with a kart
// in each corner, a grandstand on each axis, tyre stacks for cover.
//
// Coordinates: blocks round the arena's middle, x east, z south, y up
// from the floor (y 0 is the floor, people stand at y 1).

import { hash } from './DeathmatchMaps.js'

const H = 61
const R_IN = 32.5 // the Ring's deck: hypot(x, z) from R_IN up to R_OUT
const R_OUT = 40.5
const DECK = 3 // the deck's block height (you stand on y 4)
const GAP = 1.6 // half the jump gaps' length along the track (blocks)
const ramp = (r) => Math.abs(r) <= 2 // the ramps are 5 wide (|v| <= 2)

// The four ways round: (u along the axis, v across) -> (x, z).
const ROT = [(u, v) => [u, v], (u, v) => [-v, u], (u, v) => [-u, -v], (u, v) => [v, -u]]

// Where the karts are parked: [x, z, heading]. Heading 0 faces +z
// (GoKart). Four in the middle (pointing out, between the kickers) and one
// under each corner carport (pointing at the track).
export const KART_PADS = [
  [12, 12, Math.PI / 4], [-12, 12, -Math.PI / 4], [12, -12, (3 * Math.PI) / 4], [-12, -12, (-3 * Math.PI) / 4],
  [45, 45, (-3 * Math.PI) / 4], [-45, 45, (3 * Math.PI) / 4], [45, -45, -Math.PI / 4], [-45, -45, Math.PI / 4],
]

// [x, z, height of the floor under them]
const KART_SPAWNS = [
  // The corners round the carports.
  [50, 37, 0], [37, 50, 0], [52, 28, 0], [28, 52, 0],
  [-50, 37, 0], [-37, 50, 0], [-52, 28, 0], [-28, 52, 0],
  [50, -37, 0], [37, -50, 0], [52, -28, 0], [28, -52, 0],
  [-50, -37, 0], [-37, -50, 0], [-52, -28, 0], [-28, -52, 0],
  // The grandstands' top rows.
  [52, -6, 3], [-52, 6, 3], [6, 52, 3], [-6, -52, 3],
]

const KART_WAYS = [[0, -24], [0, 24], [24, 0], [-24, 0], [18, 18], [-18, -18], [18, -18], [-18, 18], [45, 38], [-45, -38], [38, -45], [-38, 45], [48, 12], [-48, -12]]

const rr = (x, z) => Math.hypot(x, z)
const onDeck = (x, z) => rr(x, z) >= R_IN && rr(x, z) < R_OUT
// Angle from the nearest diagonal (radians), for the jump gaps.
function offDiagonal(x, z) {
  const a = Math.atan2(z, x) - Math.PI / 4
  const q = Math.PI / 2
  return Math.abs(((a % q) + q * 1.5) % q - q / 2)
}
const inGap = (x, z) => onDeck(x, z) && offDiagonal(x, z) * rr(x, z) < GAP
// Within a ramp's width of an axis.
const nearAxis = (x, z) => ramp(Math.abs(x) <= Math.abs(z) ? x : z)

// A stack of tyres (black, a white band) - cover.
function tyres(b, x, z, h = 2) {
  for (let y = 1; y <= h; y++) b.put(x, y, z, y === 2 ? 'whiteconcrete' : 'blackconcrete')
}

function buildKartArena(b) {
  // The floor: asphalt, a painted circle round the stunt box, kerbs
  // (red and white) under the Ring's edges.
  b.box(-H, -H, 2 * H + 1, 2 * H + 1, 0, 0, (x, z) => {
    const r = rr(x, z)
    if (Math.abs(r - 22) < 0.5) return 'whiteconcrete'
    if (r < 22) return hash(x * 5, z * 3) > 0.96 ? 'grayconcrete' : 'smoothstone'
    if (Math.abs(r - (R_IN - 1)) < 0.5 || Math.abs(r - (R_OUT + 0.5)) < 0.5) return ((Math.floor(Math.atan2(z, x) * 12)) & 1) ? 'redconcrete' : 'whiteconcrete'
    return hash(x * 7, z * 11) > 0.9 ? 'grayconcrete' : 'blackconcrete'
  })
  // The Ring's deck, its lane line, a chequered line in the north-east,
  // the jump gaps left open.
  b.box(-H, -H, 2 * H + 1, 2 * H + 1, DECK, DECK, (x, z) => {
    if (!onDeck(x, z) || inGap(x, z)) return null
    const r = rr(x, z)
    const a = Math.atan2(z, x)
    if (Math.abs(a + Math.PI / 4 + 0.39) * r < 1) return (x + z) & 1 ? 'whiteconcrete' : 'blackconcrete'
    if (Math.abs(r - 36.5) < 0.5 && (Math.floor(a * 30) & 1)) return 'whiteconcrete'
    return 'grayconcrete'
  })
  // Rails on both edges (gaps where the ramps meet them and at the jumps),
  // striped red and white, a lamp every so often on the outside.
  b.box(-H, -H, 2 * H + 1, 2 * H + 1, DECK + 1, DECK + 1, (x, z) => {
    if (!onDeck(x, z) || inGap(x, z) || nearAxis(x, z)) return null
    const r = rr(x, z)
    const outer = r >= R_OUT - 1
    if (!outer && r >= R_IN + 1) return null
    // The rail's cells along the jump: none 1 block either side of a gap.
    if (offDiagonal(x, z) * r < GAP + 1) return null
    const band = Math.floor(Math.atan2(z, x) * 16)
    if (outer && band % 6 === 0 && hash(x, z) > 0.5) return 'sealantern'
    return band & 1 ? 'redconcrete' : 'whiteconcrete'
  })
  // Pillars under the deck, between the axes and the diagonals.
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 8 + (k * Math.PI) / 4
    for (const r of [34, 39]) {
      const x = Math.round(Math.cos(a) * r)
      const z = Math.round(Math.sin(a) * r)
      for (let y = 1; y < DECK; y++) b.put(x, y, z, 'iron')
    }
  }
  for (let k = 0; k < 4; k++) {
    const P = (u, v, y, type) => {
      const [x, z] = ROT[k](u, v)
      b.put(x, y, z, type)
    }
    for (let v = -2; v <= 2; v++) {
      // The ramp up from the middle: 2 blocks per step (you stand on 2,
      // then 3, then the deck's 4).
      for (const [u0, top] of [[27, 1], [29, 2], [31, 3]]) {
        for (const u of [u0, u0 + 1]) for (let y = 1; y <= top; y++) P(u, v, y, y === top ? 'yellowconcrete' : 'grayconcrete')
      }
      // ...and down the outside.
      for (const [u0, top] of [[41, 3], [43, 2], [45, 1]]) {
        for (const u of [u0, u0 + 1]) for (let y = 1; y <= top; y++) P(u, v, y, y === top ? 'yellowconcrete' : 'grayconcrete')
      }
      // A kicker in the middle, pointing out: up 1, up 2, drop.
      for (const [u0, top] of [[13, 1], [15, 2]]) {
        for (const u of [u0, u0 + 1]) for (let y = 1; y <= top; y++) P(u, v, y, top === 2 && y === 2 ? 'orangeconcrete' : 'whiteconcrete')
      }
    }
    // A grandstand outside the ramp: three rows facing in.
    for (let v = -9; v <= 9; v++) {
      for (const [u, top] of [[50, 1], [51, 2], [52, 3]]) {
        for (let y = 1; y <= top; y++) P(u, v, y, y === top ? (k & 1 ? 'cyanconcrete' : 'limeconcrete') : 'grayconcrete')
      }
    }
    for (const v of [-9, 9]) for (let y = 4; y <= 5; y++) P(52, y, v, 'iron')
    // Tyre stacks in the middle and round the outside.
    for (const [u, v] of [[20, 8], [20, -8], [8, 20], [26, 14], [47, 18], [47, -18]]) {
      const [x, z] = ROT[k](u, v)
      tyres(b, x, z)
    }
  }
  // The stunt box in the middle: a step all round, a 7 x 7 top.
  b.box(-5, -5, 11, 11, 1, 1, 'whiteconcrete')
  b.box(-3, -3, 7, 7, 2, 2, (x, z) => ((x + z) & 1 ? 'orangeconcrete' : 'yellowconcrete'))
  // A carport in each corner over its kart: a roof on four posts (the
  // roof at y 4), a painted bay under it, a crate or two.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const P = (x, y, z, type) => b.put(sx * x, y, sz * z, type)
      for (let x = 42; x <= 48; x++) for (let z = 42; z <= 48; z++) {
        P(x, 4, z, 'iron')
        if (x >= 44 && x <= 46 && z >= 44 && z <= 46) P(x, 0, z, 'yellowconcrete')
      }
      for (const [x, z] of [[42, 42], [48, 42], [42, 48], [48, 48]]) for (let y = 1; y <= 3; y++) P(x, y, z, 'iron')
      P(48, 1, 46, 'crate')
      P(48, 1, 45, 'barrel')
    }
  }
}

// The map entry for DM_MAPS (called once there).
export function kartArenaMap() {
  return {
    kartArena: {
      key: 'dmMapKartArena',
      half: 60,
      wallH: 8,
      spawns: KART_SPAWNS,
      teamSpawns: {
        r: KART_SPAWNS.filter(([x]) => x < 0),
        b: KART_SPAWNS.filter(([x]) => x > 0),
      },
      waypoints: KART_WAYS,
      edge: { base: 3, max: 7, waves: [[2, 3, 0.4], [1.5, 5, 1.9], [1, 7, 2.8]], corner: 104 },
      karts: KART_PADS,
      build: buildKartArena,
    },
  }
}
