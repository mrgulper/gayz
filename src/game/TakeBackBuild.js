// Take Back the City, batch 2 (2026-12-25): things you build in your
// streets. The owner's answers: marked building spots (not anywhere you
// like), four buildings, and when a street is lost they break and cost half
// to fix. Owned by TakeBack (`takeBack.build`).
//
// - SPOTS: up to three 3x3 spots a street, on the pavement or the grass,
//   never on a road or in front of a door. A street of yours shows its free
//   ones as blue squares.
// - Use on a spot opens the picker (#play-tb-build, in the perk cards' look).
//   Pay, and it goes up block by block over RISE_S seconds. Use on a finished
//   one: its three levels (batch 3; the owner's pick: coins, each stronger
//   and fancier), or take it down again for half of what it cost so far.
// - Gun Turret: shoots the nearest zombie it can see. A street you're not at
//   holds out longer for each one (holds()). As many as you like.
// - Clinic (heals near it), Market (coins every minute) and Ammo Shop (fills
//   up your bullets): one of each a street.
// - Player 2 (Couch Co-op, Equal) has the same choices in their own menu and
//   pays their own coins: rows(), shown by CouchGear.js (screen 'city').
// - Lose the street and they're rubble. Win it back, and each can be fixed
//   for half its price (it keeps its level), or swapped for something else.
//   A new city (TakeBackCity.js) breaks everything the same way.
// - Kept in BUILT_KEY, not in TakeBack's own save: a version of the game from
//   before this one rewrites that one and would drop them (Undo Update).
// - Blocks go in through TempBlocks, the finer parts are one merged mesh a
//   building; never a light. Leaving the game puts the city back.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { TempBlocks } from './TempBlocks.js'
import { makePerson, disposePerson, disposeGroup } from './NpcPeople.js'
import { nameTag } from './BuildCamp.js'
import { showPill, hidePill } from './PlayPills.js'
import { getKeyFor, keyLabel } from './Keybinds.js'
import { money } from './SocialSettings.js'
import { keepUnknown, storedObject } from './KeepUnknown.js'

export const BUILT_KEY = 'gayz-takeback-built'

// Each street's spots: the middle block (x, z) and which side faces the
// street. Changing Map 1's streets means checking these too (the spec does):
// 3x3 of open ground, reachable, and nothing walled off by them. (East End is
// small: two, on the camp's own pavement.)
export const SPOTS = {
  camp: [[19, -16, 'x1'], [19, -7, 'x1'], [19, -26, 'z0']],
  fountain: [[31, 20, 'z0'], [41, 13, 'z0'], [19, 21, 'z0']],
  east: [[44, 4, 'z1'], [48, 4, 'z1']],
  main: [[-2, 15, 'z1'], [-8, 20, 'z0'], [-18, 10, 'z1']],
  south: [[29, 33, 'x0'], [30, 27, 'x0'], [34, 31, 'x0']],
  north: [[-6, -37, 'z1'], [4, -37, 'z1'], [5, -43, 'z1']],
  park: [[12, 38, 'z0'], [7, 29, 'z1'], [18, 37, 'z0']],
  mill: [[-26, -29, 'z0'], [-26, -10, 'x0'], [-37, -28, 'x1']],
  crooked: [[-38, 24, 'z1'], [-42, 15, 'z0'], [-28, 29, 'z0']],
  sunset: [[-45, 2, 'z0'], [-56, 1, 'z0'], [-46, 8, 'z1']],
}

// Guessed numbers. (A robot that plays like a person earned about 370 coins
// in a minute of defending a street.)
// cost: level 1, then what each next level adds.
export const KINDS = {
  turret: { cost: [300, 400, 600], many: true },
  clinic: { cost: [200, 250, 400] },
  market: { cost: [200, 250, 400] },
  ammo: { cost: [150, 200, 300] },
}
export const KIND_IDS = Object.keys(KINDS)
const ORDER_S = 6 // online: the host answers within this, or you get your coins back
export const LEVELS = 3
export const FIX = 0.5 // of what it cost so far: fixing a broken one
export const BACK = 0.5 // of what it cost so far: taking one down
export const RISE_S = 2.2
export const REACH = 3 // Use works this far from the middle
// By level, from here on.
export const TURRET = { r: [16, 18, 21], every: [0.6, 0.5, 0.4], dmg: [14, 20, 28], high: [2, 3, 3] }
export const HOLD = [0.5, 0.75, 1] // each turret: a street alone holds out this much longer
export const GUARD = [0.04, 0.08, 0.13] // ...and takes down this many attackers a second
export const CLINIC = { r: [7, 9, 11], heal: [6, 9, 13] }
export const MARKET_PAY = [20, 45, 80]
export const AMMO = { fill: [1, 1.5, 2], gap: [30, 18, 8] }
export const AMMO_R = 3.4
const SEE = 80 // farther than this they aren't drawn
const TAG_R = 26
const FOLK_R = 45
const HEAR_R = 34
const BLUE = 0x46b4ff

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

const TURN = { z0: 0, z1: Math.PI, x0: Math.PI / 2, x1: -Math.PI / 2 }
// A design's cell (front = dz -1) on the map, its front turned to the street.
export function turned([x, z, side], dx, dz) {
  if (side === 'z1') return [x - dx, z - dz]
  if (side === 'x0') return [x + dz, z - dx]
  if (side === 'x1') return [x - dz, z + dx]
  return [x + dx, z + dz]
}

// The real blocks of each building: [dx, y, dz, type], bottom up.
const column = (dx, dz, type, h = 3) => Array.from({ length: h }, (_, y) => [dx, y, dz, type])
const flat = (y, type) => [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dz) => [dx, y, dz, typeof type === 'function' ? type(dx, dz) : type]))
const ringOf = (type) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([dx, dz]) => [dx, 0, dz, type])
const corner = (a, b) => (dx, dz) => (dx && dz ? a : b)
// Level 1 is BLOCKS; the ones after it swap some blocks for finer ones.
export const BLOCKS = {
  turret: [...column(0, 0, 'iron', 2), ...ringOf('sandbag')],
  clinic: [...[-1, 0, 1].flatMap((dx) => column(dx, 1, 'whiteconcrete')), ...column(-1, -1, 'whiteconcrete'), ...column(1, -1, 'whiteconcrete'), ...flat(3, (dx, dz) => (dx === 0 || dz === 0 ? 'redwool' : 'whitewool'))],
  market: [...[-1, 1].flatMap((dx) => [...column(dx, 1, 'oaklog'), ...column(dx, -1, 'oaklog')]), [0, 0, -1, 'spruceplanks'], [-1, 0, 0, 'barrel'], [1, 0, 0, 'crate'], ...flat(3, (dx) => (dx ? 'greenwool' : 'whitewool'))],
  ammo: [...[-1, 0, 1].flatMap((dx) => column(dx, 1, 'stonebricks')), ...column(-1, -1, 'sprucelog'), ...column(1, -1, 'sprucelog'), [-1, 0, 0, 'crate'], [-1, 1, 0, 'crate'], [1, 0, 0, 'crate'], ...flat(3, 'greenterracotta')],
}
const roofed = (kind, type) => [...BLOCKS[kind].filter((c) => c[1] !== 3), ...flat(3, type)]
const awning = (type) => (dx) => (dx ? type : 'whitewool')
const FINER = {
  turret: [[...column(0, 0, 'iron', 3), ...ringOf('stonebricks')], [...column(0, 0, 'iron', 3), ...ringOf('gold')]],
  clinic: [roofed('clinic', corner('lightbluewool', 'redwool')), roofed('clinic', corner('gold', 'redwool'))],
  market: [roofed('market', awning('bluewool')), roofed('market', awning('yellowwool'))],
  ammo: [roofed('ammo', 'grayconcrete'), roofed('ammo', corner('gold', 'blackconcrete'))],
}
for (const list of [...Object.values(BLOCKS), ...Object.values(FINER).flat()]) list.sort((a, b) => a[1] - b[1])
export const blocksOf = (kind, lv = 1) => (lv > 1 ? FINER[kind][lv - 2] : BLOCKS[kind])
const RUBBLE = [[-1, 0, -1, 'cobblestone'], [1, 0, 0, 'stonebricks'], [-1, 0, 1, 'cobblestone'], [-1, 1, 1, 'mossycobblestone'], [1, 0, 1, 'cobblestone']]

// --- the finer parts: boxes and tubes, merged into one mesh a building ---

const painted = (geo, color) => {
  const c = new THREE.Color(color)
  const n = geo.attributes.position.count
  const a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.toArray(a, i * 3)
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return geo
}
const placed = (geo, color, x, y, z, rx = 0, ry = 0, rz = 0) => painted(geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))).translate(x, y, z), color)
const box = (w, h, d, color, x, y, z, ...turn) => placed(new THREE.BoxGeometry(w, h, d), color, x, y, z, ...turn)
const tube = (r0, r1, h, color, x, y, z, ...turn) => placed(new THREE.CylinderGeometry(r0, r1, h, 12), color, x, y, z, ...turn)

// Standing on a roof, to be seen from every side.
const big = (size, y, color) => [box(size, size / 3, size / 4, color, 0, y, 0.1), box(size / 3, size, size / 4, color, 0, y, 0.1)]
const cross = (y, z, size, color) => [box(size, size / 3, 0.08, color, 0, y, z), box(size / 3, size, 0.08, color, 0, y, z)]
const bullet = (x, y, z, k = 1) => [
  tube(0.17 * k, 0.17 * k, 0.62 * k, 0xd9a02c, x, y + 0.31 * k, z),
  tube(0.19 * k, 0.19 * k, 0.07 * k, 0xa87414, x, y + 0.04 * k, z),
  tube(0.02 * k, 0.165 * k, 0.34 * k, 0xb8683a, x, y + 0.79 * k, z),
]
const fruit = (color, x, y, z) => [[-0.13, -0.12], [0.13, -0.12], [0, 0.12], [-0.02, 0]].map(([ox, oz], i) => box(0.2, 0.2, 0.2, color, x + ox, y + (i === 3 ? 0.17 : 0), z + oz, 0, i * 0.5))
const STEEL = [0x59646d, 0x3b6c9c, 0x2b2f36]
const TRIM = [0xf2c418, 0xe8eef2, 0xffc531]
const GOLD = 0xffc531
// solid(lv): shaded like everything else. glow(lv): signs, readable at night.
const LOOKS = {
  turret: {
    solid: (lv) => {
      const h = TURRET.high[lv - 1]
      const [steel, trim] = [STEEL[lv - 1], TRIM[lv - 1]]
      return [
        tube(0.62, 0.72, 0.2, 0x3d444b, 0, h + 0.1, 0), box(1.06, h - 0.7, 1.06, steel, 0, h / 2 - 0.3, 0), box(1.1, 0.24, 1.1, trim, 0, h - 0.5, 0),
        ...(lv > 2 ? [box(1.1, 0.16, 1.1, trim, 0, 0.5, 0)] : []),
        ...[[0, -1, 0], [0, 1, 0], [-1, 0, 1], [1, 0, 1]].flatMap(([x, z, side]) => [-0.24, 0.24].map((o, i) => box(0.46, 0.26, 0.5, i ? 0xb39c6b : 0xc4ad7b, x + (side ? 0 : o), 0.13, z + (side ? o : 0), 0, side ? Math.PI / 2 : 0))),
      ]
    },
    // One green light a level.
    glow: (lv) => Array.from({ length: lv }, (_, i) => box(0.5, 0.12, 0.04, 0x6dff8a, 0, 1.1 + i * 0.24, -0.55)),
  },
  clinic: {
    solid: (lv) => [
      box(1.7, 1.1, 0.12, 0xf4f4f0, 0, 3.55, -1.55), box(0.5, 0.36, 0.34, 0xf4f4f0, -0.98, 0.18, -0.05), box(0.8, 0.3, 0.7, 0x9fb4c0, 1, 0.45, 0), box(0.8, 0.12, 0.7, 0xf4f4f0, 1, 0.66, 0),
      box(0.12, 0.3, 0.12, 0x6d767c, 1.25, 0.15, 0.2), box(0.12, 0.3, 0.12, 0x6d767c, 0.75, 0.15, -0.2),
      ...(lv > 1 ? [box(1.5, 0.16, 1.5, TRIM[lv - 1], 0, 4.08, 0.1), tube(0.09, 0.09, 0.5, 0x8d979d, 0, 4.4, 0.1)] : []),
      ...(lv > 2 ? [box(1.86, 0.1, 0.16, GOLD, 0, 4.14, -1.55), box(1.86, 0.1, 0.16, GOLD, 0, 2.98, -1.55), box(0.1, 1.2, 0.16, GOLD, -0.9, 3.55, -1.55), box(0.1, 1.2, 0.16, GOLD, 0.9, 3.55, -1.55)] : []),
    ],
    glow: (lv) => [
      ...cross(3.55, -1.64, 0.84, 0xff3b3b), ...cross(1.8, 0.46, 0.6, 0xff3b3b), box(0.16, 0.05, 0.02, 0xff3b3b, -0.98, 0.2, -0.23), box(0.05, 0.16, 0.02, 0xff3b3b, -0.98, 0.2, -0.23),
      ...(lv > 1 ? big(lv > 2 ? 1.5 : 1.1, 5.1, 0xff3b3b) : []),
    ],
  },
  market: {
    solid: (lv) => [
      box(1.04, 0.1, 1.1, 0x8a5a2c, 0, 1.03, -1), ...fruit(0xe04a3a, -0.28, 1.18, -1), ...fruit(0xffa531, 0.28, 1.18, -1), ...fruit(0x7fc64a, -1, 1.1, 0), ...fruit(0xf3d34a, 1, 1.1, 0),
      ...[-1, 0, 1].map((x) => box(0.98, 0.34, 0.1, x ? [0x3f7d3a, 0x3558a8, 0xe0a520][lv - 1] : 0xf0efe8, x, 2.92, -1.52)),
      // More to sell: a shelf, then sacks of coins.
      ...(lv > 1 ? [box(2, 0.08, 0.5, 0x8a5a2c, 0, 1.7, 1), ...fruit(0xc04ad0, -0.6, 1.86, 1), ...fruit(0x5cc7ff, 0, 1.86, 1), ...fruit(0xe04a3a, 0.6, 1.86, 1)] : []),
      ...(lv > 2 ? [-1, 1].flatMap((x) => [tube(0.2, 0.34, 0.5, 0xb98a4a, x * 0.62, 4.25, -0.7), tube(0.22, 0.22, 0.08, GOLD, x * 0.62, 4.54, -0.7)]) : []),
    ],
    // One big coin a level.
    glow: (lv) => Array.from({ length: lv }, (_, i) => (i - (lv - 1) / 2) * 1.02).flatMap((x) => [tube(0.46, 0.46, 0.1, GOLD, x, 4.5, 0, Math.PI / 2), box(0.12, 0.5, 0.14, 0xb07a10, x, 4.5, 0)]),
  },
  ammo: {
    solid: (lv) => [
      ...(lv < 2 ? [-0.62, 0, 0.62] : [-1.05, -0.55, 0, 0.55, 1.05]).flatMap((x) => bullet(x, 4, 0, x ? 1.15 : [1.5, 1.9, 2.4][lv - 1])), box(0.5, 0.34, 0.8, 0x4e5a35, 1, 1.17, 0), box(0.52, 0.06, 0.82, 0x39431f, 1, 1.36, 0),
      ...[-0.5, 0, 0.5].map((x) => box(0.34, 0.26, 0.2, 0x4e5a35, x, 1.5, 0.42)), box(1.3, 0.08, 0.3, 0x6b4a2c, 0, 1.34, 0.4),
      ...(lv > 1 ? [box(3.04, 0.14, 0.1, TRIM[lv - 1], 0, 3.9, -1.52), box(3.04, 0.14, 0.1, TRIM[lv - 1], 0, 3.1, -1.52)] : []),
    ],
    glow: (lv) => (lv < 2 ? [-0.34, 0, 0.34] : [-0.68, -0.34, 0, 0.34, 0.68]).map((x) => tube(0.05, 0.09, 0.3, GOLD, x, 2.6, -1.53)),
  },
  rubble: {
    solid: () => [
      box(2.2, 0.12, 0.34, 0x5b4630, 0.1, 0.5, -0.5, 0, 0.5, 0.32), box(1.8, 0.12, 0.3, 0x6b5238, -0.2, 0.75, 0.5, 0.2, -0.7, -0.4), box(0.5, 0.34, 0.5, 0x6d6d6a, 0.2, 0.17, 0.2, 0.3, 0.4, 0.2),
      box(0.36, 0.26, 0.4, 0x7d7d79, 0.4, 0.13, -1, 0.1, 1, 0.3), box(1.2, 0.05, 0.9, 0x3c3f42, 0, 0.24, 0.1, 0.15, 0.3, -0.2),
    ],
  },
}
// The gun on top: two barrels, four, then four long ones with gold on them.
const HEAD = (lv) => {
  const long = [1.1, 1.2, 1.5][lv - 1]
  const rows = lv > 1 ? [0.18, 0.48] : [0.34]
  return [
    box(0.86, 0.5, 0.9, [0x4c5a3a, 0x3b6c9c, 0x2b2f36][lv - 1], 0, 0.32, 0.05), box(0.5, 0.2, 0.5, [0x3a462b, 0x2d5379, GOLD][lv - 1], 0, 0.66, 0.1), box(0.96, lv > 1 ? 0.6 : 0.3, 0.3, 0x39424a, 0, 0.32, -0.38),
    ...[-0.24, 0.24].flatMap((x) => rows.flatMap((y) => [tube(0.085, 0.085, long, 0x22272b, x, y, -0.4 - long / 2, Math.PI / 2), tube(0.12, 0.12, 0.2, lv > 2 ? GOLD : 0x15181b, x, y, -0.36 - long, Math.PI / 2)])),
    ...(lv > 1 ? [-1, 1] : [1]).map((x) => tube(0.24, 0.24, 0.34, 0x2e363c, x * 0.6, 0.3, 0.1, 0, 0, Math.PI / 2)), box(0.1, 0.16, 0.34, 0xd9a02c, 0.47, 0.42, 0.1),
    ...(lv > 2 ? [tube(0.3, 0.06, 0.14, 0xe8eef2, 0, 1.02, 0.1, -0.5), tube(0.03, 0.03, 0.3, 0x8d979d, 0, 0.86, 0.16)] : []),
  ]
}

const ICONS = {
  turret: '<path d="M8 22h16v8H8zM12 14h16v9H12z"/><path d="M28 16h9v2.4h-9zM28 19.6h9V22h-9z"/><path d="M12 31h8l4 6H8z"/>',
  clinic: '<path d="M16 6h8v10h10v8H24v10h-8V24H6v-8h10z"/>',
  market: '<path d="M6 8h28l3 9a4 4 0 0 1-7 2 4.4 4.4 0 0 1-6.7 0 4.4 4.4 0 0 1-6.7 0 4.4 4.4 0 0 1-6.7 0A4 4 0 0 1 3 17z"/><path d="M7 23h4v9h18v-9h4v13H7z"/>',
  ammo: '<path d="M8 17c0-5 2-8 3.5-11C13 9 15 12 15 17v14H8zM17 17c0-5 2-8 3.5-11C22 9 24 12 24 17v14h-7zM26 17c0-5 2-8 3.5-11C31 9 33 12 33 17v14h-7z"/><path d="M7 33h27v3H7z"/>',
}
const icon = (kind) => `<svg class="tbb-icon" viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">${ICONS[kind]}</svg>`

// --- what's kept ---

// 'turret', 'turret2' (level 2), 'turret2!' (broken) or ''. Something only a
// newer version of the game knows is carried along untouched (`other`).
function readSpot(v) {
  const text = typeof v === 'string' ? v : ''
  const [, kind, lv, broken] = /^([a-z]+)([2-3]?)(!?)$/.exec(text) || []
  if (KIND_IDS.includes(kind)) return { kind, lv: Number(lv) || 1, broken: !!broken, other: '' }
  return { kind: '', lv: 1, broken: false, other: text.slice(0, 40) }
}
const writeSpot = (q) => (q.kind ? `${q.kind}${q.lv > 1 ? q.lv : ''}${q.broken ? '!' : ''}` : q.other)

export function loadBuilt(raw = localStorage.getItem(BUILT_KEY)) {
  const v = storedObject(raw)
  return Object.fromEntries(Object.entries(SPOTS).map(([id, list]) => [id, list.map((_, i) => readSpot(Array.isArray(v[id]) ? v[id][i] : ''))]))
}

export class TakeBackBuild {
  // For tests (the page can't import a module by path on the built site).
  static SPOTS = SPOTS
  static KINDS = KINDS
  static blocksOf = blocksOf
  static LEVELS = LEVELS
  static turned = turned

  constructor(takeBack) {
    this.k = takeBack
    this.s = takeBack.s
    this.tb = new TempBlocks(this.s)
    this.spots = []
    this.open = null
    this.time = 0
    this._ammoAt = new Map()
    this._geo = {}
    this._onKey = (e) => this._key(e)
    const built = loadBuilt(takeBack.starter ? undefined : '')
    for (const [id, list] of Object.entries(SPOTS)) {
      list.forEach((at, i) => this.spots.push({ id, i, at, x: at[0] + 0.5, z: at[1] + 0.5, ...built[id][i], pending: null, look: null, tag: null, head: null, who: null, cool: 0, aim: 0 }))
    }
  }

  get B() {
    return this.s.B
  }

  _save() {
    if (!this.k.starter) return
    const out = {}
    for (const q of this.spots) (out[q.id] ||= []).push(writeSpot(q))
    try {
      localStorage.setItem(BUILT_KEY, JSON.stringify(keepUnknown(storedObject(localStorage.getItem(BUILT_KEY)), out)))
    } catch { /* storage full */ }
  }

  // TakeBack._begin: the city is ready, put everything up.
  begin() {
    // Lost while this wasn't looking (an older version of the game).
    for (const q of this.spots) if (q.kind && !this.k.own.has(q.id)) q.broken = true
    for (const q of this.spots) this._draw(q)
  }

  mine(q) {
    return this.k.own.has(q.id)
  }

  // Standing, finished and working.
  works(q, kind) {
    return q.kind === kind && !q.broken && !q.pending && this.mine(q)
  }

  has(id, kind) {
    return this.spots.some((q) => q.id === id && q.kind === kind && !q.broken)
  }

  get count() {
    return this.spots.filter((q) => q.kind && !q.broken).length
  }

  // What it does at a level.
  about(kind, lv = 1) {
    if (lv > 1 && kind !== 'market') return t(`tbUp_${kind}_${lv}`)
    return t(`tbAbout_${kind}`, { n: MARKET_PAY[lv - 1] })
  }

  // 'Gun Turret ★★'
  label(kind, lv = 1) {
    return `${t(`tbKind_${kind}`)} ${'★'.repeat(lv)}`
  }

  // All it has cost so far.
  worth(q) {
    return KINDS[q.kind].cost.slice(0, q.lv).reduce((a, n) => a + n, 0)
  }

  price(q, kind) {
    return q.broken && q.kind === kind ? Math.round(this.worth(q) * FIX) : KINDS[kind].cost[0]
  }

  // The next level's price; undefined at the last one.
  upPrice(q) {
    return KINDS[q.kind].cost[q.lv]
  }

  back(q) {
    return Math.round(this.worth(q) * BACK)
  }

  // Who pays (they both keep `coins`), and who's told.
  purse(who) {
    return (who === 'p2' && this.s.couch?.gear) || this.s
  }

  say(who, text, secs) {
    if (who === 'p2' && this.s.couch?.gear) this.s.couch.p2Message(text, secs)
    else this.s._message(text, secs)
  }

  // --- building, fixing, making better, taking down ---

  // -> true if it was paid for and is going up.
  make(q, kind, who = 'p1') {
    if (!KINDS[kind] || !this.mine(q) || q.pending || (q.kind && !q.broken)) return false
    if (!KINDS[kind].many && this.has(q.id, kind)) return false
    return this._raise(q, kind, q.kind === kind ? q.lv : 1, this.price(q, kind), who)
  }

  upgrade(q, who = 'p1') {
    if (!q.kind || q.broken || q.pending || !this.mine(q) || q.lv >= LEVELS) return false
    return this._raise(q, q.kind, q.lv + 1, this.upPrice(q), who)
  }

  _raise(q, kind, lv, cost, who) {
    const purse = this.purse(who)
    if (purse.coins < cost) return false
    purse.coins -= cost
    Object.assign(q, { kind, lv, broken: false, other: '' })
    this._save()
    this._start(q)
    if (this.k.mirror) this._order(q, cost, 'make', KIND_IDS.indexOf(kind), lv)
    this.say(who, t('tbBuildStart', { kind: this.label(kind, lv) }), 2.5)
    try { audioEngine.playUi?.('buy') } catch { /* no audio */ }
    this.s._renderHud()
    return true
  }

  _start(q) {
    this._clear(q)
    q.pending = blocksOf(q.kind, q.lv).slice()
    q.rate = q.pending.length / RISE_S
    q.acc = 0
    q.stuck = 0
  }

  // Only in the starter's own game, while it runs here: nobody else's page can
  // ask for it, so a friend with a changed game can't tear the city down.
  get mayTakeDown() {
    return this.k.starter && !this.k.mirror
  }

  // Half of what it cost comes back. (Not `_earn`: what you earn is kept
  // after the game, and building and taking down would make coins.)
  takeDown(q, who = 'p1') {
    if (!q.kind || q.broken || q.pending || !this.mayTakeDown) return false
    const n = this.back(q)
    const kind = t(`tbKind_${q.kind}`)
    q.kind = ''
    q.lv = 1
    this.purse(who).coins += n
    this._save()
    this._draw(q)
    this.say(who, t('tbTakenDown', { kind, n }), 3)
    sfx('hit')
    this.s._renderHud()
    return true
  }

  // --- with friends online (TakeBackNet.js) ---

  // What stands on every spot, short.
  codes() {
    return this.spots.map((q) => (q.kind ? writeSpot(q).replace('!', '-') : '0'))
  }

  _read(code) {
    const c = readSpot(String(code ?? '0').replace('-', '!'))
    return { kind: c.kind, lv: c.lv, broken: c.broken }
  }

  // Before the city is up: just how it stands.
  load(codes) {
    this.spots.forEach((q, i) => Object.assign(q, this._read(codes[i])))
  }

  // I've put something up (or taken it down) and paid; the host's game has to
  // do the same. Till it has, what it says about this spot is old news.
  _order(q, cost, act, ...nums) {
    q.wait = q.paid = { cost, until: this.time + ORDER_S }
    this.k.net.act(act, this.spots.indexOf(q), ...nums)
  }

  // The host said no, or never answered.
  refund(i) {
    const q = this.spots[i]
    const paid = q?.paid
    if (!paid) return
    q.wait = q.paid = null
    if (!paid.cost) return
    this.s.coins += paid.cost
    this.s._message(t('tbNetNo', { n: paid.cost }), 5)
    this.s._renderHud()
  }

  // What stands in the host's game. won: streets that got their light just
  // now (what stands there is back at once). -> true if something changed.
  follow(codes, won) {
    let changed = false
    this.spots.forEach((q, i) => {
      const now = this._read(codes[i])
      const same = now.kind === q.kind && (!now.kind || (now.lv === q.lv && now.broken === q.broken))
      if (q.wait) {
        if (same) q.wait = null
        else if (this.time < q.wait.until) return
        else this.refund(i)
      }
      if (same) return
      changed = true
      Object.assign(q, now)
      if (now.kind && !now.broken && !won.includes(q.id)) this._start(q)
      else this._draw(q)
    })
    return changed
  }

  // The host: a friend has paid for this one. -> may it stand there?
  forFriend(i, no, lv) {
    const q = this.spots[i]
    const kind = KIND_IDS[no]
    if (!q || !kind || q.pending || !this.mine(q)) return false
    const free = !q.kind || q.broken
    if (free && ((!KINDS[kind].many && this.has(q.id, kind)) || lv !== (q.kind === kind ? q.lv : 1))) return false
    if (!free && (q.kind !== kind || lv !== q.lv + 1 || lv > LEVELS)) return false
    Object.assign(q, { kind, lv, broken: false, other: '' })
    this._save()
    this._start(q)
    return true
  }

  // A new city: all of it is rubble (nothing is lost, only broken).
  breakAll() {
    this.close()
    for (const q of this.spots) {
      if (q.kind) q.broken = true
      this._draw(q)
    }
    this._save()
  }

  // "Go to a blue square...": once a game, and only until something stands.
  hint() {
    if (this._hinted || this.count) return
    this._hinted = true
    this.s._message(t('tbBuildHint'), 7, () => this.count > 0)
  }

  // TakeBack._win: rubble you can fix, blue squares to build on.
  onWon(id) {
    const s = this.s
    const list = this.spots.filter((q) => q.id === id)
    for (const q of list) this._draw(q)
    if (list.some((q) => q.kind && q.broken)) s._message(t('tbFixHint'), 6)
    else this.hint()
  }

  // TakeBack._lose: all of it breaks. -> which spots. quiet: the boss did it,
  // that has its own words.
  onLost(id, quiet = false) {
    const broke = []
    for (const q of this.spots) {
      if (q.id !== id) continue
      if (q.kind && !q.broken) {
        q.broken = true
        broke.push(q)
        this.s.lootFx?.burst([q.x, 1.5, q.z], 3, 0x8a8a86)
      }
      this._draw(q)
    }
    if (!broke.length) return broke
    this._save()
    if (!quiet) this.s._message(t('tbBroke', { name: this.k.name(id) }), 6)
    return broke
  }

  _turrets(id, by) {
    return this.spots.reduce((n, q) => n + (q.id === id && this.works(q, 'turret') ? by[q.lv - 1] : 0), 0)
  }

  // How much longer a street holds out with nobody there (its turrets).
  holds(id) {
    return 1 + this._turrets(id, HOLD)
  }

  // Attackers its turrets take down a second with nobody there.
  guards(id) {
    return this._turrets(id, GUARD)
  }

  // Coins the markets add each time your streets pay (one a street).
  marketPay() {
    return this.spots.reduce((n, q) => n + (this.works(q, 'market') ? MARKET_PAY[q.lv - 1] : 0), 0)
  }

  // Nobody else's blocks go in or out of a spot (BuildSurvival._protects).
  protects(x, y, z) {
    return y >= -1 && y <= 4 && this.spots.some((q) => Math.abs(x - q.at[0]) <= 1 && Math.abs(z - q.at[1]) <= 1 && (q.kind || this.mine(q)))
  }

  // --- what it looks like ---

  _merged(key, parts, lv) {
    if (!this._geo[key]) {
      const list = parts(lv)
      this._geo[key] = mergeGeometries(list).scale(this.B, this.B, this.B)
      for (const g of list) g.dispose()
    }
    return this._geo[key]
  }

  _mesh(key, parts, lv = 1, glow = false) {
    // (A copy: disposeGroup frees a mesh's geometry with it.)
    return new THREE.Mesh(this._merged(`${key}${lv}`, parts, lv).clone(), glow ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true }))
  }

  _clear(q) {
    for (const [x, y, z] of q.cells || []) this.tb.back(this.s.bm._key(x, y, z))
    q.cells = []
    q.pending = null
    if (q.look) disposeGroup(q.look)
    q.look = q.tag = q.head = q.mat = null
    if (q.who) disposePerson(q.who.p)
    q.who = null
  }

  _put(q, [dx, y, dz, type]) {
    const [x, z] = turned(q.at, dx, dz)
    q.cells.push([x, y, z])
    this.tb.put(x, y, z, type)
  }

  _group(q, tagText, tagY) {
    const B = this.B
    const g = new THREE.Group()
    g.position.set(q.x * B, 0, q.z * B)
    g.rotation.y = TURN[q.at[2]]
    if (tagText) {
      q.tag = nameTag(tagText, B)
      q.tag.position.y = tagY * B
      g.add(q.tag)
    }
    this.s.bm.scene.add(g)
    q.look = g
    return g
  }

  // Everything about a spot from scratch: free, broken or built.
  _draw(q) {
    this._clear(q)
    const mine = this.mine(q)
    if (!q.kind) {
      if (mine) this._marker(q)
      return
    }
    if (q.broken) {
      const g = this._group(q, mine ? t('tbBrokenTag', { kind: this.label(q.kind, q.lv) }) : '', 2.7)
      for (const c of RUBBLE) this._put(q, c)
      g.add(this._mesh('rubble', LOOKS.rubble.solid))
      return
    }
    for (const c of blocksOf(q.kind, q.lv)) this._put(q, c)
    this._finish(q)
  }

  // The blocks are up: the finer parts on top.
  _finish(q) {
    q.pending = null
    const { kind, lv } = q
    const high = kind === 'turret' ? TURRET.high[lv - 1] : 0
    const g = this._group(q, this.label(kind, lv), high ? high + 1.9 : kind === 'clinic' && lv > 1 ? 6.6 : kind === 'ammo' && lv > 2 ? 7 : 5.7)
    g.add(this._mesh(kind, LOOKS[kind].solid, lv), this._mesh(`${kind}*`, LOOKS[kind].glow, lv, true))
    if (!high) return
    q.head = new THREE.Group()
    q.head.position.y = (high + 0.2) * this.B
    q.head.add(this._mesh('head', HEAD, lv))
    g.add(q.head)
  }

  // A free spot: a blue square with a plus in it.
  _marker(q) {
    const B = this.B
    const g = this._group(q, t('tbBuildTag'), 2.2)
    const mat = new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.8, depthWrite: false })
    const bar = (w, d, x, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, 0.06 * B, d * B), mat)
      m.position.set(x * B, 0.05 * B, z * B)
      g.add(m)
    }
    bar(3, 0.16, 0, -1.42)
    bar(3, 0.16, 0, 1.42)
    bar(0.16, 2.7, -1.42, 0)
    bar(0.16, 2.7, 1.42, 0)
    bar(1.2, 0.26, 0, 0)
    bar(0.26, 1.2, 0, 0)
    q.mat = mat
  }

  // Someone stands right there: that block waits.
  _inWay(x, y, z) {
    const s = this.s
    const hit = (p) => Math.abs(p.x - x - 0.5) < 0.82 && Math.abs(p.z - z - 0.5) < 0.82 && p.y < y + 1 && p.y + 1.9 > y
    return this.k._players().some(hit) || s.zombies.some((zb) => zb.health > 0 && hit(zb))
  }

  _rise(q, dt) {
    q.acc += q.rate * dt
    const later = []
    let put = 0
    while (q.pending.length && q.acc >= 1) {
      const c = q.pending.shift()
      const [x, z] = turned(q.at, c[0], c[2])
      if (this._inWay(x, c[1], z)) {
        later.push(c)
        if (later.length > 8) break
        continue
      }
      q.acc -= 1
      this._put(q, c)
      put++
    }
    q.pending.unshift(...later)
    q.acc = Math.min(q.acc, 2)
    if (put) {
      q.stuck = 0
      sfx('hit')
    } else if ((q.stuck += dt) > 2.5) {
      q.stuck = -4
      this.s._message(t('tbStepOff'), 3)
    }
    if (q.pending.length) return
    this._finish(q)
    this.s.lootFx?.burst([q.x, 3, q.z], 3 + q.lv, GOLD)
    this.s._message(t('tbBuildDone', { kind: this.label(q.kind, q.lv), about: this.about(q.kind, q.lv) }), 5)
    sfx('firework')
  }

  // --- the Use key ---

  spotNear(p) {
    let best = null
    let bd = Infinity
    for (const q of this.spots) {
      if (Math.max(Math.abs(p.x - q.x), Math.abs(p.z - q.z)) >= REACH) continue
      const d = Math.hypot(p.x - q.x, p.z - q.z)
      if (d < bd && p.y > -1 && p.y < 5 && this.mine(q)) {
        bd = d
        best = q
      }
    }
    return best
  }

  // -> true if it was ours. me: Player 1. Player 2 picks from their own menu;
  // a Buddy (no coins of their own) can't.
  use(p, me = true) {
    const q = this.spotNear(p)
    if (!q) return false
    const who = me ? 'p1' : 'p2'
    const gear = me ? null : this.s.couch?.gear
    // (On a finished one a Buddy's button does what it always does.)
    if (!me && !gear && q.kind && !q.broken) return false
    if (q.pending) this.say(who, t('tbBuildStart', { kind: this.label(q.kind, q.lv) }), 2)
    else if (me) this.show(q)
    else if (gear) {
      gear.citySpot = q
      gear.open('city')
    } else this.s._message(t('tbP2Build'), 3)
    return true
  }

  // Player 2's menu (CouchGear._rows): the same choices as the cards.
  rows(q) {
    if (!q || q.pending || !this.mine(q)) return []
    const { coins } = this.purse('p2')
    const row = (name, detail, cost, act, have = '') => ({ name, detail, btn: have || t('tbPrice', { n: money(this.s.bm.game?.settings, cost) }), off: !!have || coins < cost, act })
    if (!q.kind || q.broken) {
      return KIND_IDS.map((kind) => {
        const lv = q.broken && q.kind === kind ? q.lv : 1
        const have = !KINDS[kind].many && this.has(q.id, kind) ? t('tbHave') : ''
        return row(this.label(kind, lv), this.about(kind, lv), this.price(q, kind), () => this.make(q, kind, 'p2'), have)
      })
    }
    const next = q.lv < LEVELS
      ? row(this.label(q.kind, q.lv + 1), this.about(q.kind, q.lv + 1), this.upPrice(q), () => this.upgrade(q, 'p2'))
      : { name: this.label(q.kind, q.lv), detail: t('tbMax'), off: true, act: () => {} }
    return [next, { name: t('tbTakeDown', { n: money(this.s.bm.game?.settings, this.back(q)) }), act: () => this.takeDown(q, 'p2') }]
  }

  // --- the picker ---

  // The same panel with a question on it: { title, lines, yes, go }
  // (TakeBackCity.ask).
  ask(question) {
    this.show({ ask: question })
  }

  show(q) {
    this.open = q
    this._render()
    document.addEventListener('keydown', this._onKey, true)
    try { document.exitPointerLock() } catch { /* not locked */ }
  }

  close(back = false) {
    if (!this.open) return
    this.open = null
    document.removeEventListener('keydown', this._onKey, true)
    const el = document.getElementById('play-tb-build')
    if (el) el.style.display = 'none'
    const bm = this.s.bm
    if (!back || bm.pickerOpen || bm.menuOpen) return
    // The click is a real gesture: the mouse can be caught again.
    try { bm.renderer.domElement.requestPointerLock()?.catch(() => {}) } catch { /* not available */ }
  }

  _key(e) {
    if (!this.open || this.s.bm.menuOpen || e.repeat) return
    const n = /^(?:Digit|Numpad)([1-4])$/.exec(e.code)
    if (e.code !== 'Escape' && e.code !== getKeyFor('use') && !n) return
    e.preventDefault()
    e.stopPropagation()
    const q = this.open
    if (!n) this.close(e.code !== 'Escape')
    else if (q.ask) return
    else if (!q.kind || q.broken) this.pick(KIND_IDS[Number(n[1]) - 1])
    else if (Number(n[1]) === q.lv + 1) this.better()
  }

  pick(kind) {
    return this._bought(!!this.open && this.make(this.open, kind))
  }

  better() {
    return this._bought(!!this.open && this.upgrade(this.open))
  }

  _bought(ok) {
    if (ok) this.close(true)
    else if (this.open) try { audioEngine.playUi?.('error') } catch { /* no audio */ }
    return ok
  }

  _render() {
    const s = this.s
    const q = this.open
    let el = document.getElementById('play-tb-build')
    if (!el) {
      el = document.createElement('div')
      el.id = 'play-tb-build'
      document.body.appendChild(el)
    }
    el.onclick = (e) => {
      const card = e.target.closest('[data-kind]')
      if (card) this.pick(card.dataset.kind)
      else if (e.target.closest('[data-up]')) this.better()
      else if (e.target.closest('[data-go]')) {
        const { go } = this.open.ask
        this.close(true)
        go()
      } else if (e.target.closest('[data-down]')) {
        const spot = this.open
        this.close(true)
        this.takeDown(spot)
      } else if (e.target.closest('[data-close]')) this.close(true)
    }
    this._coins = s.coins
    const num = (n) => money(s.bm.game?.settings, n)
    const button = (what, text) => `<button type="button" class="pwp-weapon" ${what}>${esc(text)}</button>`
    // data: what a click on it means ('' = nothing: it's off, or not for sale).
    const card = ({ data = '', key, pic, name, desc, price = '', note = '', on = false, off = false }) => `<button type="button" class="pwp-weapon perk-card tbb-card${on ? ' active' : ''}${off ? ' off' : ''}" ${data}${data && !off ? '' : ' aria-disabled="true"'}>
        <span class="perk-key">${key}</span>
        <span class="perk-icon">${pic}</span>
        <span class="pwp-name">${esc(name)}</span>
        <span class="perk-desc">${esc(desc)}</span>
        <span class="tbb-price">${esc(price)}</span>
        <span class="tbb-note">${esc(note)}</span>
      </button>`
    const kindCard = (kind, i) => {
      const cost = this.price(q, kind)
      const have = !KINDS[kind].many && this.has(q.id, kind)
      const short = !have && s.coins < cost
      const fix = q.broken && q.kind === kind
      const lv = fix ? q.lv : 1
      return card({
        data: `data-kind="${kind}"`, key: i + 1, pic: icon(kind), name: fix ? this.label(kind, lv) : t(`tbKind_${kind}`), desc: this.about(kind, lv),
        price: t(fix ? 'tbFixPrice' : 'tbPrice', { n: num(cost) }), note: have ? t('tbHave') : short ? t('tbNeed', { n: num(cost - s.coins) }) : '', on: fix, off: have || short,
      })
    }
    // Its three levels: the one it has, the next one to buy.
    const levelCard = (_, i) => {
      const lv = i + 1
      const cost = KINDS[q.kind].cost[i]
      const next = lv === q.lv + 1
      const short = next && s.coins < cost
      return card({
        data: next ? 'data-up' : '', key: lv, pic: `<span class="tbb-stars">${'★'.repeat(lv)}</span>`, name: t('tbLevel', { n: lv }), desc: this.about(q.kind, lv),
        price: lv > q.lv ? t('tbPrice', { n: num(cost) }) : '', note: lv === q.lv ? t('tbMine') : short ? t('tbNeed', { n: num(cost - s.coins) }) : lv > q.lv && !next ? t('tbFirst', { n: lv - 1 }) : '',
        on: lv === q.lv, off: short || (lv !== q.lv && !next),
      })
    }
    const built = q.kind && !q.broken
    const title = q.ask ? q.ask.title : built ? this.label(q.kind, q.lv) : t(q.broken ? 'tbFixTitle' : 'tbPickTitle')
    const body = q.ask
      ? `<div class="tbb-ask">${q.ask.lines.map((x) => `<p>${esc(x)}</p>`).join('')}</div>`
      : `<p class="pwp-hint">${esc(t('tbPickHint', { name: this.k.name(q.id), n: num(s.coins) }))}</p>
      <div class="pwp-grid perk-grid${built ? ' tbb-levels' : ''}">${built ? Array.from({ length: LEVELS }, levelCard).join('') : KIND_IDS.map(kindCard).join('')}</div>`
    const buttons = q.ask
      ? button('data-go', q.ask.yes) + button('data-close', t('tbPickClose'))
      : (built && this.mayTakeDown ? button('data-down', t('tbTakeDown', { n: num(this.back(q)) })) : '') + button('data-close', t(built ? 'tbKeep' : 'tbPickClose'))
    el.innerHTML = `<div class="pwp-card-box" role="dialog" aria-modal="true" aria-labelledby="tb-build-title">
      <h2 id="tb-build-title">${esc(title)}</h2>
      ${body}
      <div class="pick-buttons">${buttons}</div>
    </div>`
    el.style.display = 'flex'
  }

  // --- every frame (TakeBack.update) ---

  update(dt, me) {
    const s = this.s
    this.time += dt
    if (this.open?.ask) {
      if (!this.k.boxNear(me) || !this.k.allLit || this.k.job || this.k.boss.due || s.bm.menuOpen) this.close()
    } else if (this.open) {
      if (this.spotNear(me) !== this.open || this.open.pending || s.bm.menuOpen) this.close()
      else if (this._coins !== s.coins) this._render()
    }
    const gear = s.couch?.gear
    if (gear?.menu?.screen === 'city' && (gear.citySpot.pending || this.spotNear(s.couch.p2) !== gear.citySpot)) gear.close()
    const shine = 0.6 + 0.3 * Math.sin(this.time * 3)
    for (const q of this.spots) {
      if (q.pending) this._rise(q, dt)
      if (!q.look) continue
      const d = Math.hypot(me.x - q.x, me.z - q.z)
      q.look.visible = d < SEE
      if (q.tag) q.tag.visible = d < TAG_R
      if (!q.kind && q.mat) q.mat.opacity = shine
      this._folk(q, d, me)
      if (this.works(q, 'turret')) this._shoot(q, dt, d)
    }
    this._help(dt)
    this._pill(me)
  }

  // Someone minds each shop, not while the street is under attack.
  _folk(q, d, me) {
    const on = q.kind && q.kind !== 'turret' && !q.broken && !q.pending && this.mine(q) && !this.k.busy(q.id) && d < FOLK_R
    if (!on) {
      if (q.who) disposePerson(q.who.p)
      q.who = null
      return
    }
    if (!q.who) {
      const w = { limbs: null }
      q.who = w
      w.p = makePerson(this.s, { x: q.x, y: 0, z: q.z }, '', (body) => { w.limbs = body.limbPivots || null })
    }
    q.who.p.group.rotation.y = d < 14 ? Math.atan2(me.x - q.x, me.z - q.z) : TURN[q.at[2]] + Math.PI
    if (q.who.limbs?.armR) q.who.limbs.armR.rotation.x = d < 6 ? -2.6 + Math.sin(this.time * 7) * 0.35 : 0
  }

  // The nearest zombie it can see.
  _shoot(q, dt, d) {
    q.cool -= dt
    const s = this.s
    const lv = q.lv - 1
    const from = { x: q.at[0], y: TURRET.high[lv], z: q.at[1] }
    if (q.cool <= 0) {
      const near = s.zombies.filter((zb) => zb.health > 0 && !zb.lost && Math.hypot(zb.x - q.x, zb.z - q.z) < TURRET.r[lv] && Math.abs(zb.y) < 12)
      near.sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z))
      q.target = near.slice(0, 5).find((zb) => s.bm.specials._clearLine(from, zb)) || null
      q.cool = q.target ? TURRET.every[lv] : 0.3
      if (q.target) {
        const zb = q.target
        if (d < SEE) s.bm.specials._trail(from, zb, lv > 1 ? 0xffb020 : 0xffe080)
        if (d < HEAR_R) sfx('turret')
        // (Online every game shows it, only the host's hurts them.)
        if (!this.k.mirror) s.damageZombie(zb, TURRET.dmg[lv])
      }
    }
    const zb = q.target
    if (zb?.health > 0) q.aim = Math.atan2(-(zb.x - q.x), -(zb.z - q.z))
    // Nothing to shoot: it looks round slowly.
    else q.aim += dt * 0.4
    q.head.rotation.y = q.aim - TURN[q.at[2]]
    q.head.position.z = zb && q.cool > TURRET.every[lv] - 0.08 ? 0.08 * this.B : 0
  }

  // The best working one of a kind you're close enough to: its level - 1,
  // or -1.
  _nearest(p, kind, r) {
    return this.spots.reduce((best, q) => (this.works(q, kind) && Math.hypot(p.x - q.x, p.z - q.z) < r[q.lv - 1] && Math.abs(p.y) < 5 ? Math.max(best, q.lv - 1) : best), -1)
  }

  // Clinics heal and Ammo Shops fill you up (Player 2 too).
  _help(dt) {
    const s = this.s
    const c = s.couch
    const p2 = c?.joined && c.p2 && !c.p2.isDown ? c.p2 : null
    const heal = (p) => (CLINIC.heal[this._nearest(p, 'clinic', CLINIC.r)] || 0) * dt
    const shop = (p) => this._nearest(p, 'ammo', [AMMO_R, AMMO_R, AMMO_R])
    if (!s.dead && !s.netDown) {
      const me = s.bodyPos()
      if (s.health < s.maxHealth) s.health = Math.min(s.maxHealth, s.health + heal(me))
      const lv = shop(me)
      const full = Math.round(s._startReserve() * AMMO.fill[Math.max(0, lv)])
      if (lv >= 0 && Number.isFinite(full) && Number.isFinite(s.reserve) && (s.reserve < full || s.mag < s.magSize()) && this._ready('p1', lv)) {
        s.mag = s.magSize()
        s.reserve = Math.max(s.reserve, full)
        this._filled()
      }
    }
    if (!p2) return
    if (p2.health < c.maxHealth) p2.health = Math.min(c.maxHealth, p2.health + heal(p2))
    const a = c._ammo()
    const lv = shop(p2)
    const full = Math.round(c._weapon().reserve * AMMO.fill[Math.max(0, lv)])
    if (lv >= 0 && Number.isFinite(full) && Number.isFinite(a.reserve) && a.reserve < full && this._ready('p2', lv)) {
      a.reserve = full
      this._filled()
    }
  }

  _ready(who, lv) {
    if (this.time < (this._ammoAt.get(who) ?? 0)) return false
    this._ammoAt.set(who, this.time + AMMO.gap[lv])
    return true
  }

  _filled() {
    this.s._message(t('tbAmmoFull'), 2.5)
    try { audioEngine.playReload?.() } catch { /* no audio */ }
    this.s._renderHud()
  }

  _pill(me) {
    const q = this.open || this.k.boxNear(me) ? null : this.spotNear(me)
    if (!q || q.pending) {
      if (this._pillOn) hidePill('tbbuild')
      this._pillOn = false
      return
    }
    this._pillOn = true
    const k = this.s.bm.touch?.enabled ? t('townTap') : keyLabel(getKeyFor('use'))
    const kind = q.kind && this.label(q.kind, q.lv)
    const text = !q.kind ? t('tbBuildPill', { k }) : q.broken ? t('tbFixPill', { k, kind, c: this.price(q, q.kind) }) : t(q.lv < LEVELS ? 'tbUpPill' : 'tbBuiltPill', { k, kind })
    showPill('tbbuild', text)
  }

  // Little squares on the map: blue = free, white = built, grey = broken.
  drawMap(ctx, ox, oz, k, s) {
    const r = Math.max(1.8, s / 110, Math.min(k * 1.5, s / 70))
    ctx.lineWidth = Math.max(1, s / 220)
    ctx.strokeStyle = '#10151a'
    for (const q of this.spots) {
      if (!this.mine(q)) continue
      ctx.fillStyle = !q.kind ? '#46b4ff' : q.broken ? '#8a8a86' : '#ffffff'
      const x = (q.x - ox) * k - r
      const y = (q.z - oz) * k - r
      ctx.fillRect(x, y, r * 2, r * 2)
      ctx.strokeRect(x, y, r * 2, r * 2)
    }
  }

  dispose() {
    this.close()
    for (const q of this.spots) this._clear(q)
    this.tb.restore()
    for (const g of Object.values(this._geo)) g.dispose()
    this._geo = {}
    if (this._pillOn) hidePill('tbbuild')
    this._pillOn = false
  }
}
