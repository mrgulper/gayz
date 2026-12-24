// Sillier zombies (2026-10-31, Gaymi: "make gayz more funny based instead
// of looking so cold"):
//
// - hats: about one zombie in HAT_EVERY wears a party hat, a traffic cone
//   or a tiny crown - or one of the players' own hats (2026-10-31, Gaymi:
//   "some zombies wear random player cosmetics, so players can show off
//   cosmetics"), and about one in CAPE_EVERY a cape (Cosmetics.js). Picked
//   from the zombie's id, so on a server everyone
//   sees the same hat on the same zombie without sending anything. Built
//   from boxes like everything else, in the body's own units (the head's
//   top is at y = HEAD_TOP), so it rides along when the body is copied
//   for its corpse and fades with it.
// - goofs: often a moan comes out as a burp, a hiccup, a raspberry, a
//   giggle, a snore or a yawn instead (GOOF_CHANCE; Audio.playZombieGoof).
//   The moans, bites and deaths are silly too (SillyVoices.js) - but not in
//   the story, which stays scary.
// - disco: the Disco Zombie (a shine, ZombieNames.js) dances instead of
//   walking with its arms out - one arm points up, then the other, and it
//   bobs to the beat (poseZombieLimbs).
import * as THREE from 'three'

export const HAT_EVERY = 7
export const HAT_KINDS = ['party', 'cone', 'crown', 'propeller', 'chicken']
export const CAPE_EVERY = 12
export const CAPE_KINDS = ['redCape', 'rainbowCape', 'goldCape']
export const GOOF_CHANCE = 0.45
const HEAD_TOP = 30

// Which hat (or null) a zombie wears: the same answer for the same id on
// every player's screen.
// Silly Setting of the Day "Hats for Everyone" (Wellbeing.js): every new
// zombie in my game wears one. Only how they look on this screen.
let allHats = false
export function setAllHats(on) {
  allHats = !!on
}

export function zombieHat(id) {
  const h = Math.imul((id | 0) ^ 0x5bd1e995, 0x27d4eb2d) >>> 0
  if (!allHats && h % HAT_EVERY !== 0) return null
  return HAT_KINDS[(h >>> 8) % HAT_KINDS.length]
}

// Which cape (or null) a zombie wears, the same way.
export function zombieCape(id) {
  const h = Math.imul((id | 0) ^ 0x1b873593, 0x85ebca6b) >>> 0
  if (h % CAPE_EVERY !== 0) return null
  return CAPE_KINDS[(h >>> 8) % CAPE_KINDS.length]
}

// [width, height, depth, y, colour] boxes stacked up from the head's top,
// all centred over it (body units: the head is 8 across).
const HAT_BOXES = {
  party: [
    [6, 2, 6, 1, 0xff5ca8], [4.6, 2, 4.6, 3, 0x5cc8ff], [3.2, 2, 3.2, 5, 0xffd23f],
    [1.8, 2, 1.8, 7, 0xff5ca8], [1.6, 1.6, 1.6, 8.8, 0xffffff],
  ],
  cone: [
    [9, 1, 9, 0.5, 0x2a2a2a], [6, 2.5, 6, 2.25, 0xff7a1a], [4.6, 1.5, 4.6, 4.25, 0xffffff],
    [3.6, 2.5, 3.6, 6.25, 0xff7a1a], [2.2, 1.5, 2.2, 8.25, 0xff7a1a],
  ],
  crown: [
    [5, 1.4, 5, 0.7, 0xf2c94c],
    [1, 1.6, 1, 2.2, 0xf8d870, -2, -2], [1, 1.6, 1, 2.2, 0xf8d870, 2, -2],
    [1, 1.6, 1, 2.2, 0xf8d870, -2, 2], [1, 1.6, 1, 2.2, 0xf8d870, 2, 2],
    [1, 1, 1, 1, 0xe0284f, 0, -2.6],
  ],
  // The players' own hats (Cosmetics.js) - zombies wear these too.
  propeller: [
    [8.4, 2, 8.4, 1, 0xe0284f], [8.4, 0.6, 3, 0.3, 0x2a62d8, 0, 5], [0.8, 1.4, 0.8, 2.7, 0xffd23f],
    [7, 0.4, 1, 3.6, 0x5cc8ff, 0, 0, 'spin'],
  ],
  chicken: [
    [7, 4, 7, 2, 0xf6f4ee], [1.4, 1.6, 4, 4.8, 0xe0284f], [2, 1, 2, 2.5, 0xf2b234, 0, 4.4],
    [1, 1, 1, 3.2, 0x1a1a1a, -2.4, 3.2], [1, 1, 1, 3.2, 0x1a1a1a, 2.4, 3.2],
  ],
  // World Goal rewards (Cosmetics.js, 2026-11-19) - players only, not in
  // HAT_KINDS, so zombies never wear them.
  hunterHat: [
    [10, 0.8, 10, 0.4, 0x5a3a1e], [7, 3, 7, 2.3, 0x7a5230], [7.2, 0.8, 7.2, 1.2, 0x2a1a0e],
  ],
  targetHat: [
    [8.4, 2.4, 8.4, 1.2, 0xe0284f], [6.2, 1.6, 6.2, 3.2, 0xffffff], [4, 1.6, 4, 4.8, 0xe0284f],
    [1.8, 1.4, 1.8, 6.3, 0xffffff],
  ],
  coinHat: [
    [7, 1, 7, 0.5, 0xd4a52c], [6.6, 1, 6.6, 1.5, 0xf2c94c], [7, 1, 7, 2.5, 0xd4a52c],
    [6.6, 1, 6.6, 3.5, 0xf2c94c], [7, 1, 7, 4.5, 0xd4a52c], [6.6, 1, 6.6, 5.5, 0xf8d870],
  ],
  // Shop > Bundles (ShopBundles.js, 2026-11-25) - players only.
  santaHat: [
    [8.4, 1.4, 8.4, 0.7, 0xffffff], [7, 2, 7, 2.4, 0xd0202a], [5.2, 2, 5.2, 4.4, 0xd0202a],
    [3.4, 1.8, 3.4, 6.3, 0xd0202a, 0.8], [1.9, 1.9, 1.9, 7.8, 0xffffff, 2],
  ],
  // The December Door Calendar's door 24 (CampCalendar.js) - players only.
  reindeerAntlers: [
    [1, 3, 1, 1.5, 0x8a5a2b, -2.4], [2.2, 1, 1, 3.4, 0x8a5a2b, -3.3], [1, 1.8, 1, 4.6, 0xa8743c, -4.2], [1, 1.4, 1, 4.4, 0xa8743c, -2.2],
    [1, 3, 1, 1.5, 0x8a5a2b, 2.4], [2.2, 1, 1, 3.4, 0x8a5a2b, 3.3], [1, 1.8, 1, 4.6, 0xa8743c, 4.2], [1, 1.4, 1, 4.4, 0xa8743c, 2.2],
    [8.4, 1, 1.2, 0.5, 0xd0202a], [1.2, 1.2, 1.2, 0.5, 0xf2c94c, 0, 0.9],
  ],
  // The Minigames Claw Machine's rare prize (MiniClaw.js) - players only: a
  // little plush zombie head sitting on top, with a stitched mouth.
  plushZombie: [
    [5, 4.4, 5, 2.2, 0x6fc23a], [1.2, 1.2, 0.4, 2.8, 0x1a1a1a, -1.2, 2.5], [1.2, 1.2, 0.4, 2.8, 0x1a1a1a, 1.2, 2.5],
    [2.8, 0.6, 0.4, 1.2, 0xd0202a, 0, 2.5], [0.4, 1, 0.4, 1.2, 0xf2efe6, 0, 2.7],
    [1.4, 1.4, 0.8, 4, 0x5aa02a, -2.6], [1.4, 1.4, 0.8, 4, 0x5aa02a, 2.6],
  ],
  fireHelmet: [
    [9.6, 0.8, 11, 0.4, 0xb81c24, 0, -0.6], [7.4, 3, 7.4, 2.3, 0xd0202a],
    [1.2, 1, 6.6, 4.2, 0x8e141a], [3, 3, 0.6, 2.6, 0xf2c94c, 0, 3.8],
  ],
  dragonHorns: [
    [1.4, 2, 1.4, 1, 0xe8e0c8, -2.6], [1.2, 2, 1.2, 2.8, 0xd8cfb0, -3, -0.5], [0.9, 1.6, 0.9, 4.4, 0xc8bf9e, -3.3, -1.1],
    [1.4, 2, 1.4, 1, 0xe8e0c8, 2.6], [1.2, 2, 1.2, 2.8, 0xd8cfb0, 3, -0.5], [0.9, 1.6, 0.9, 4.4, 0xc8bf9e, 3.3, -1.1],
    [1, 1.2, 1, 0.6, 0x2e8a3a, 0, -1.5], [1, 1.2, 1, 0.6, 0x2e8a3a, 0, 1],
  ],
  // Shop > Hats (ShopCosmetics.js, 2026-11-25) - players only.
  topHat: [
    [10, 0.8, 10, 0.4, 0x1a1a1a], [6, 5, 6, 3.3, 0x1a1a1a], [6.2, 1, 6.2, 1.4, 0xc8282e],
  ],
  cowboyHat: [
    [12, 0.8, 10, 0.4, 0x8a5a2e], [7, 3, 6, 2.3, 0x9a6a3a], [7.2, 0.8, 6.2, 1.2, 0x3a2414],
    [5, 0.6, 4, 4.1, 0x9a6a3a],
  ],
  wizardHat: [
    [11, 0.6, 11, 0.3, 0x2a2a7a], [7, 2.5, 7, 1.85, 0x3a3a9a], [5, 2.5, 5, 4.35, 0x3a3a9a],
    [3, 2.5, 3, 6.85, 0x3a3a9a, 0.6], [1.6, 2, 1.6, 9, 0x3a3a9a, 1.4],
    [1.4, 1.4, 0.4, 2.2, 0xffd23f, 0, 3.6], [1, 1, 0.4, 4.6, 0xffd23f, -1, 2.6],
  ],
  vikingHelmet: [
    [8.6, 3, 8.6, 1.5, 0x8a929c], [9, 0.8, 9, 0.4, 0x6a4a2a], [1, 3.2, 1, 1.6, 0x6a4a2a, 0, 4.2],
    [1.4, 1.4, 1.4, 2, 0xe8e0c8, -5], [1.2, 1.8, 1.2, 3.4, 0xe8e0c8, -5.6], [1, 1.6, 1, 4.9, 0xd8cfb0, -5.4],
    [1.4, 1.4, 1.4, 2, 0xe8e0c8, 5], [1.2, 1.8, 1.2, 3.4, 0xe8e0c8, 5.6], [1, 1.6, 1, 4.9, 0xd8cfb0, 5.4],
  ],
  chefHat: [
    [8, 2, 8, 1, 0xffffff], [9.4, 3, 9.4, 3.5, 0xf6f4ee], [8, 1, 8, 5.5, 0xffffff],
  ],
  beanie: [
    [8.8, 1, 8.8, 0.5, 0x1f6a44], [8.4, 2.4, 8.4, 2.2, 0x2a8a5a], [2, 2, 2, 4.4, 0xffffff],
  ],
  pirateHat: [
    [11, 1.2, 6, 0.6, 0x1a1a1a], [8, 2.6, 5, 2.5, 0x1a1a1a], [9, 0.6, 5.4, 3.9, 0xd4a52c],
    [1.6, 1.6, 0.4, 2.2, 0xffffff, 0, 2.7],
  ],
  halo: [
    [6, 0.6, 1, 3, 0xffe14d, 0, -2.5], [6, 0.6, 1, 3, 0xffe14d, 0, 2.5],
    [1, 0.6, 4, 3, 0xffe14d, -2.5], [1, 0.6, 4, 3, 0xffe14d, 2.5],
  ],
  bunnyEars: [
    [8.4, 0.8, 1.4, 0.4, 0xff5ca8], [1.6, 5, 1, 3.3, 0xffffff, -2], [1.6, 5, 1, 3.3, 0xffffff, 2],
    [0.8, 3.6, 0.2, 3.4, 0xffb3c8, -2, 0.55], [0.8, 3.6, 0.2, 3.4, 0xffb3c8, 2, 0.55],
  ],
  headphones: [
    [9.6, 0.8, 1.2, 0.8, 0x2a2a2a], [0.8, 3.6, 1.2, -1.2, 0x2a2a2a, -4.6], [0.8, 3.6, 1.2, -1.2, 0x2a2a2a, 4.6],
    [1.4, 3, 3, -3.6, 0xff5ca8, -4.8], [1.4, 3, 3, -3.6, 0xff5ca8, 4.8],
  ],
}
// Hats that sit straight (round ones, or ones that hug the head).
const STRAIGHT_HATS = new Set(['halo', 'headphones', 'vikingHelmet', 'chefHat', 'reindeerAntlers', 'plushZombie'])
// The boxes of a hat, for its Inventory picture (Cosmetics.cosmeticIcon).
export const HAT_BOX_COLORS = (kind) => HAT_BOXES[kind] || []

const geoCache = new Map()
function boxGeo(w, h, d) {
  const key = `${w}|${h}|${d}`
  if (!geoCache.has(key)) geoCache.set(key, new THREE.BoxGeometry(w, h, d))
  return geoCache.get(key)
}

// A hat for a zombie's body (child of the body, in its units). Each hat
// has its own materials, so fading one corpse never fades another hat;
// the geometry is shared (userData.shared: never disposed).
export function makeHat(kind) {
  const boxes = HAT_BOXES[kind]
  if (!boxes) return null
  const hat = new THREE.Group()
  hat.name = 'zombieHat'
  // Tipped a little, at a jaunty angle.
  hat.rotation.z = STRAIGHT_HATS.has(kind) ? 0 : kind === 'crown' ? 0.12 : -0.18
  hat.position.y = HEAD_TOP
  for (const [w, h, d, y, color, x = 0, z = 0, spin] of boxes) {
    const mesh = new THREE.Mesh(boxGeo(w, h, d), new THREE.MeshLambertMaterial({ color }))
    mesh.position.set(x, y, z)
    mesh.userData.shared = true
    // A propeller turns all by itself (a frame behind - nobody can tell).
    if (spin) mesh.onBeforeRender = () => { mesh.rotation.y = performance.now() / 90 }
    hat.add(mesh)
  }
  return hat
}

export function disposeHat(hat) {
  hat?.traverse((o) => {
    if (o.isMesh) for (const m of [].concat(o.material)) m.dispose()
  })
}

// A zombie body's arms and legs this frame. swing: the walk's swing.
// disco: the Disco Zombie, dancing (t: seconds, id: its own offset).
// -> how far its body bobs up (body units), 0 when not dancing.
export function poseZombieLimbs(lp, swing, disco = false, t = 0, id = 0) {
  if (!disco) {
    lp.legR.rotation.x = swing
    lp.legL.rotation.x = -swing
    lp.armR.rotation.x = -Math.PI / 2 + swing * 0.2
    lp.armL.rotation.x = -Math.PI / 2 - swing * 0.2
    lp.armR.rotation.z = 0
    lp.armL.rotation.z = 0
    return 0
  }
  const beat = t * 4.2 + id
  // Point up on one side, hand on hip on the other, then swap.
  const up = Math.sin(beat * 0.5) > 0
  lp.armR.rotation.x = up ? -Math.PI * 0.95 : -0.3
  lp.armL.rotation.x = up ? -0.3 : -Math.PI * 0.95
  lp.armR.rotation.z = up ? 0.35 : -0.5
  lp.armL.rotation.z = up ? 0.5 : -0.35
  const step = Math.sin(beat) * 0.35
  lp.legR.rotation.x = step + swing * 0.5
  lp.legL.rotation.x = -step - swing * 0.5
  return Math.abs(Math.sin(beat)) * 1.2
}
