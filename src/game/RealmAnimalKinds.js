// Heaven and Demon Realm animals (2026-12-04, Gaymi: "heaven and demon
// have more pets design more and the higher above sky or ground rarer and
// better pets spawn there"; picked 10 each, and some demon ones bite).
// Same blocky body plans as WildAnimalKinds.js. Up in Heaven (HeavenRealm,
// y 300-500) and down in the Demon Realm (Underground, y -300 to -500)
// only these turn up, and the farther you go (higher up there, deeper down
// here) the more the rare ones take over (realmWeights). Rarer tiers are
// also stronger once caught (Creatures.js tier numbers), so "rarer" is
// "better" too.
import { PLANS } from './WildAnimalKinds.js'

const { q, pair, plus, cat, dog, rodent, antelope, songbird, raptor, frog, snake, bug, whale } = PLANS
const GOLD = 0xf0c840
const WHITE = 0xf8f8fc
const BONE = 0xe8e0c8
const FIRE = 0xff7a1a
// A gold ring floating over the head.
const halo = (y, w = 0.3) => [
  { on: 'head', size: [w, 0.03, 0.05], at: [0, y, w / 2 - 0.025], color: GOLD },
  { on: 'head', size: [w, 0.03, 0.05], at: [0, y, -w / 2 + 0.025], color: GOLD },
  { on: 'head', size: [0.05, 0.03, w], at: [w / 2 - 0.025, y, 0], color: GOLD },
  { on: 'head', size: [0.05, 0.03, w], at: [-w / 2 + 0.025, y, 0], color: GOLD },
]
// One wing each side of the body.
const wings = (w, l, y, color, z = 0) => pair('body', [w, 0.06, l], [w / 2 + 0.1, y, z], color)
// Two horns pointing up from the head.
const horns = (h, x, y, color = 0x1a1414) => pair('head', [0.06, h, 0.06], [x, y, -0.04], color)
// A horse-shaped body.
const horse = (c, more) => plus(q([0.7, 0.75, 1.5], 0.9, [0.35, 0.4, 0.7], [1.95, 0.95], c, {
  speed: 1.4,
  extras: [{ on: 'body', size: [0.32, 0.6, 0.38], at: [0, 1.75, 0.62], color: 'body' }],
}), more)

export const REALM_KINDS = {
  // --- Heaven ---
  cloudSheep: q([0.9, 0.8, 1.2], 0.45, [0.42, 0.45, 0.45], null, [WHITE, 0xe4ecf6, 0xf0e4d8, 0xe0c8c0, 0xe4ecf6], {
    extras: [{ on: 'body', size: [1.05, 0.35, 1.0], at: [0, 1.2, 0.05], color: WHITE }, { on: 'body', size: [0.7, 0.25, 0.7], at: [0, 1.42, -0.1], color: 0xeef4fc }],
  }),
  haloBunny: q([0.32, 0.3, 0.45], 0.12, [0.26, 0.26, 0.26], [0.5, 0.25], [WHITE, 0xf0e8f4, WHITE, 0xf0b0c8, 0xf0e8f4], {
    legW: 0.08, speed: 1.3, extras: [...pair('head', [0.07, 0.28, 0.05], [0.07, 0.25, -0.04], WHITE), { on: 'body', size: [0.12, 0.12, 0.1], at: [0, 0.32, -0.26], color: 0xffffff }, ...halo(0.42, 0.26)],
  }),
  cherubPup: dog(0.8, [0xf4ecdc, 0xe8dcc4, 0xf4ecdc, 0xe8a0a8], { extras: wings(0.5, 0.3, 0.58, WHITE) }),
  starFinch: songbird(1.6, [GOLD, WHITE, GOLD, 0xff9a3a], { fly: 4, extras: [...wings(0.22, 0.14, 0.22, WHITE), { on: 'head', size: [0.04, 0.08, 0.04], at: [0, 0.1, 0], color: 0xfff4a0 }] }),
  angelCat: cat(1.1, [WHITE, 0xe8e8f2, WHITE, 0xf0b0c0], { extras: [...wings(0.55, 0.32, 0.5, 0xffffff, 0.05), ...halo(0.25, 0.26)] }),
  harpSwan: raptor(2.2, [WHITE, 0xf4f0e8, WHITE, GOLD], { fly: 5, speed: 1.1, extras: [{ on: 'body', size: [0.1, 0.45, 0.1], at: [0, 0.75, 0.38], color: WHITE }, { on: 'body', size: [0.05, 0.4, 0.3], at: [0, 0.8, -0.2], color: GOLD }] }),
  sunLion: cat(2.6, [0xf0c050, 0xe8a830, 0xf0c050, 0xfff0c0], {
    health: 140, meat: 3, speed: 1.1,
    extras: [{ on: 'head', size: [0.95, 0.95, 0.3], at: [0, 0, -0.18], color: 0xffb020 }, { on: 'head', size: [1.15, 0.2, 0.2], at: [0, 0, -0.3], color: 0xfff080 }, { on: 'head', size: [0.2, 1.15, 0.2], at: [0, 0, -0.3], color: 0xfff080 }],
  }),
  moonStag: antelope(1.5, [0xd8e0ec, 0xb8c4d8, 0xd8e0ec, 0x8a9ab8, 0xa8d8ff], 0.55, {
    health: 90, meat: 2, extras: [...pair('head', [0.3, 0.05, 0.05], [0.2, 0.7, -0.05], 0xa8d8ff), ...pair('head', [0.05, 0.25, 0.05], [0.32, 0.85, -0.05], 0xa8d8ff)],
  }),
  skyWhale: plus(whale(0.35, [0xb8d4f0, WHITE]), {
    alone: true, swim: false, fly: 6, speed: 0.6, health: 260, meat: 6,
    extras: [...wings(1.4, 0.8, 0.45, WHITE, 0.4), ...halo(0.6, 0.6)],
  }),
  seraphDragon: q([1.3, 1.1, 2.8], 1.0, [0.75, 0.65, 1.05], [2.5, 2.05], [WHITE, GOLD, WHITE, GOLD, 0xe8dcc0], {
    alone: true, legW: 0.38, health: 500, meat: 6, speed: 1.15,
    extras: [...wings(2.6, 1.4, 2.2, WHITE, 0.4), ...wings(1.8, 1.0, 1.9, 0xfff0b0, -0.8), { on: 'body', size: [0.6, 1.2, 0.7], at: [0, 2.1, 1.5], color: 'body' }, { on: 'body', size: [0.6, 0.6, 2.0], at: [0, 1.4, -2.3], color: 'body' }, ...pair('head', [0.1, 0.5, 0.1], [0.25, 0.5, -0.25], GOLD), ...halo(0.75, 0.8)],
  }),
  // --- Demon Realm ---
  emberRat: rodent(2.2, [0x3a1a14, 0x5a2418, 0x3a1a14, 0xff6a2a], { extras: [{ on: 'body', size: [0.05, 0.05, 0.45], at: [0, 0.18, -0.4], color: FIRE }] }),
  ashBeetle: bug(4, [0x2a2626, 0x1a1616, 0x2a2626, FIRE, 0x1a1616], { speed: 0.6, extras: [{ on: 'body', size: [0.06, 0.02, 0.5], at: [0, 0.37, 0], color: FIRE }, ...pair('head', [0.03, 0.15, 0.03], [0.06, 0.12, 0.05], 0x1a1616)] }),
  lavaToad: frog(3, [0x1e1414, FIRE, 0x2a1a14, 0xff4a1a], { extras: [...pair('body', [0.08, 0.02, 0.08], [0.1, 0.26, 0.05], FIRE), { on: 'body', size: [0.08, 0.02, 0.08], at: [0, 0.26, -0.12], color: 0xffd040 }] }),
  hellBat: songbird(2.4, [0x3a0e0e, 0x5a1a1a, 0x3a0e0e, 0xff3a1a], { fly: 4, speed: 1.4, extras: [...wings(0.5, 0.22, 0.25, 0x2a0a0a), ...horns(0.08, 0.05, 0.12)] }),
  shadowWolf: dog(1.4, [0x141018, 0x2a1e30, 0x141018, 0x3a1a3a], { hunts: true, bite: 9, huntRange: 10, health: 60, meat: 2, extras: [{ on: 'body', size: [0.16, 0.2, 0.9], at: [0, 1.05, 0.05], color: 0x5a2a7a }] }),
  magmaSnake: snake(1.6, [0x1e1414, FIRE, 0x2a1a14, 0xffb020], { stripes: true, hunts: true, bite: 8, huntRange: 7, health: 45, speed: 0.9 }),
  infernoBoar: q([0.75, 0.7, 1.2], 0.4, [0.5, 0.45, 0.5], null, [0x5a1a14, 0x3a0e0a, 0x5a1a14, 0x2a0a08, 0x3a0e0a], {
    hunts: true, bite: 14, huntRange: 10, health: 110, meat: 3, speed: 1.1,
    extras: [...pair('head', [0.06, 0.22, 0.06], [0.18, -0.05, 0.28], BONE), { on: 'body', size: [0.16, 0.3, 1.0], at: [0, 1.25, 0], color: FIRE }, { on: 'body', size: [0.08, 0.2, 0.8], at: [0, 1.45, 0], color: 0xffd040 }],
  }),
  bonePanther: cat(2.4, [0x2a2a2e, 0x1a1a1e, 0x2a2a2e, 0x4a2020], {
    hunts: true, bite: 16, huntRange: 12, health: 130, meat: 3, speed: 1.3,
    extras: [0.3, 0, -0.3].map((z) => ({ on: 'body', size: [0.1, 0.3, 0.12], at: [0, 1.15, z], color: BONE })).concat(pair('head', [0.05, 0.2, 0.05], [0.18, 0.35, -0.05], BONE)),
  }),
  nightmareSteed: horse([0x141010, 0x2a1010, 0x141010, 0xff3a1a, 0x1a1010], {
    alone: true, health: 160, meat: 3, speed: 1.6,
    extras: [{ on: 'body', size: [0.14, 0.8, 0.4], at: [0, 1.85, 0.5], color: FIRE }, { on: 'body', size: [0.14, 0.7, 0.14], at: [0, 1.3, -0.8], color: FIRE }, ...horns(0.3, 0.1, 0.3)],
  }),
  abyssDragon: q([1.4, 1.2, 3.0], 1.05, [0.8, 0.7, 1.15], [2.65, 2.2], [0x1a0e24, 0x4a1a6a, 0x1a0e24, 0xff3a1a, 0x140a1c], {
    alone: true, legW: 0.4, health: 550, meat: 6, speed: 1.1, hunts: true, bite: 26, huntRange: 14,
    extras: [...wings(2.9, 1.6, 2.4, 0x2a0a3a, 0.3), { on: 'body', size: [0.65, 1.3, 0.75], at: [0, 2.2, 1.6], color: 'body' }, { on: 'body', size: [0.7, 0.6, 2.2], at: [0, 1.5, -2.5], color: 'body' }, ...horns(0.65, 0.28, 0.55), ...[-1.0, -0.2, 0.6].map((z) => ({ on: 'body', size: [0.12, 0.45, 0.4], at: [0, 2.5, z], color: FIRE }))],
  }),
}

// How rare each is (NewAnimalKinds RARITIES). Every tier has some in each
// realm, so there's always something new to find deeper or higher.
export const REALM_TIERS = {
  mythic: 'seraphDragon abyssDragon',
  legendary: 'skyWhale nightmareSteed',
  epic: 'sunLion moonStag infernoBoar bonePanther',
  rare: 'angelCat harpSwan shadowWolf magmaSnake',
  uncommon: 'cherubPup starFinch lavaToad hellBat',
  common: 'cloudSheep haloBunny emberRat ashBeetle',
}
const TIER_OF = {}
for (const [tier, ids] of Object.entries(REALM_TIERS)) for (const id of ids.split(' ')) TIER_OF[id] = tier

export const REALM_ANIMALS = {
  heaven: ['cloudSheep', 'haloBunny', 'cherubPup', 'starFinch', 'angelCat', 'harpSwan', 'sunLion', 'moonStag', 'skyWhale', 'seraphDragon'],
  demon: ['emberRat', 'ashBeetle', 'lavaToad', 'hellBat', 'shadowWolf', 'magmaSnake', 'infernoBoar', 'bonePanther', 'nightmareSteed', 'abyssDragon'],
}
export const realmOfAnimal = (kind) => (REALM_ANIMALS.heaven.includes(kind) ? 'heaven' : REALM_ANIMALS.demon.includes(kind) ? 'demon' : null)

// Heaven starts at y 300 and tops out at 500; the Demon Realm starts at
// -300 and ends at bedrock (-500). Same numbers as HeavenRealm.js and
// Underground.js (not imported, so this file stays light).
const HEAVEN_FROM = 290
const HEAVEN_TO = 500
const DEMON_FROM = -300
const DEMON_TO = -500

// Which realm a height is in, and how far into it (0 at the edge, 1 at
// the very top of Heaven / the very bottom of the Demon Realm).
export function realmAt(y) {
  if (y >= HEAVEN_FROM) return { realm: 'heaven', depth: Math.min(1, (y - HEAVEN_FROM) / (HEAVEN_TO - HEAVEN_FROM)) }
  if (y < DEMON_FROM) return { realm: 'demon', depth: Math.min(1, (DEMON_FROM - y) / (DEMON_FROM - DEMON_TO)) }
  return null
}

// How often each tier turns up at a depth (guessed numbers). At the edge
// it's mostly Common; at the far end Common is gone and Epic, Legendary
// and Mythic are a lot more likely.
export const TIER_WEIGHT = {
  common: (d) => 10 * (1 - d),
  uncommon: (d) => 6 * (1 - d * 0.6),
  rare: (d) => 3 + 3 * d,
  epic: (d) => 1 + 4 * d,
  legendary: (d) => 0.3 + 2.7 * d,
  mythic: (d) => 0.05 + 1.15 * d,
}

// A pick table for a realm at a depth: { kind: weight }.
export function realmWeights(realm, depth) {
  const out = {}
  for (const id of REALM_ANIMALS[realm] || []) out[id] = TIER_WEIGHT[TIER_OF[id]](depth)
  return out
}
