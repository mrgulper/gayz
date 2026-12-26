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
//   one: take it down again for half of what it cost.
// - Gun Turret: shoots the nearest zombie it can see. A street you're not at
//   holds out longer for each one (holds()). As many as you like.
// - Clinic (heals near it), Market (coins every minute) and Ammo Shop (fills
//   up your bullets): one of each a street.
// - Lose the street and they're rubble. Win it back, and each can be fixed
//   for half its price, or swapped for something else.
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
export const KINDS = {
  turret: { cost: 300, many: true },
  clinic: { cost: 200 },
  market: { cost: 200 },
  ammo: { cost: 150 },
}
export const KIND_IDS = Object.keys(KINDS)
export const FIX = 0.5 // of the price: fixing a broken one
export const BACK = 0.5 // of the price: taking one down
export const RISE_S = 2.2
export const REACH = 3 // Use works this far from the middle
export const TURRET_R = 16
export const TURRET_EVERY = 0.6
export const TURRET_DMG = 14
export const TURRET_HOLD = 0.5 // each: a street alone holds out this much longer
export const CLINIC_R = 7
export const CLINIC_HEAL = 6
export const MARKET_PAY = 20
export const AMMO_R = 3.4
export const AMMO_GAP_S = 30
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
export const BLOCKS = {
  turret: [...column(0, 0, 'iron', 2), ...ringOf('sandbag')],
  clinic: [...[-1, 0, 1].flatMap((dx) => column(dx, 1, 'whiteconcrete')), ...column(-1, -1, 'whiteconcrete'), ...column(1, -1, 'whiteconcrete'), ...flat(3, (dx, dz) => (dx === 0 || dz === 0 ? 'redwool' : 'whitewool'))],
  market: [...[-1, 1].flatMap((dx) => [...column(dx, 1, 'oaklog'), ...column(dx, -1, 'oaklog')]), [0, 0, -1, 'spruceplanks'], [-1, 0, 0, 'barrel'], [1, 0, 0, 'crate'], ...flat(3, (dx) => (dx ? 'greenwool' : 'whitewool'))],
  ammo: [...[-1, 0, 1].flatMap((dx) => column(dx, 1, 'stonebricks')), ...column(-1, -1, 'sprucelog'), ...column(1, -1, 'sprucelog'), [-1, 0, 0, 'crate'], [-1, 1, 0, 'crate'], [1, 0, 0, 'crate'], ...flat(3, 'greenterracotta')],
}
for (const list of Object.values(BLOCKS)) list.sort((a, b) => a[1] - b[1])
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

const cross = (y, z, size, color) => [box(size, size / 3, 0.08, color, 0, y, z), box(size / 3, size, 0.08, color, 0, y, z)]
const bullet = (x, y, z, k = 1) => [
  tube(0.17 * k, 0.17 * k, 0.62 * k, 0xd9a02c, x, y + 0.31 * k, z),
  tube(0.19 * k, 0.19 * k, 0.07 * k, 0xa87414, x, y + 0.04 * k, z),
  tube(0.02 * k, 0.165 * k, 0.34 * k, 0xb8683a, x, y + 0.79 * k, z),
]
const fruit = (color, x, y, z) => [[-0.13, -0.12], [0.13, -0.12], [0, 0.12], [-0.02, 0]].map(([ox, oz], i) => box(0.2, 0.2, 0.2, color, x + ox, y + (i === 3 ? 0.17 : 0), z + oz, 0, i * 0.5))
// solid: shaded like everything else. glow: signs, readable at night.
const LOOKS = {
  turret: {
    solid: () => [
      tube(0.62, 0.72, 0.2, 0x3d444b, 0, 2.1, 0), box(1.06, 1.3, 1.06, 0x59646d, 0, 0.7, 0), box(1.1, 0.24, 1.1, 0xf2c418, 0, 1.5, 0),
      ...[[0, -1, 0], [0, 1, 0], [-1, 0, 1], [1, 0, 1]].flatMap(([x, z, side]) => [-0.24, 0.24].map((o, i) => box(0.46, 0.26, 0.5, i ? 0xb39c6b : 0xc4ad7b, x + (side ? 0 : o), 0.13, z + (side ? o : 0), 0, side ? Math.PI / 2 : 0))),
    ],
    glow: () => [box(0.5, 0.12, 0.04, 0x6dff8a, 0, 1.1, -0.55)],
  },
  clinic: {
    solid: () => [
      box(1.7, 1.1, 0.12, 0xf4f4f0, 0, 3.55, -1.55), box(0.5, 0.36, 0.34, 0xf4f4f0, -0.98, 0.18, -0.05), box(0.8, 0.3, 0.7, 0x9fb4c0, 1, 0.45, 0), box(0.8, 0.12, 0.7, 0xf4f4f0, 1, 0.66, 0),
      box(0.12, 0.3, 0.12, 0x6d767c, 1.25, 0.15, 0.2), box(0.12, 0.3, 0.12, 0x6d767c, 0.75, 0.15, -0.2),
    ],
    glow: () => [...cross(3.55, -1.64, 0.84, 0xff3b3b), ...cross(1.8, 0.46, 0.6, 0xff3b3b), box(0.16, 0.05, 0.02, 0xff3b3b, -0.98, 0.2, -0.23), box(0.05, 0.16, 0.02, 0xff3b3b, -0.98, 0.2, -0.23)],
  },
  market: {
    solid: () => [
      box(1.04, 0.1, 1.1, 0x8a5a2c, 0, 1.03, -1), ...fruit(0xe04a3a, -0.28, 1.18, -1), ...fruit(0xffa531, 0.28, 1.18, -1), ...fruit(0x7fc64a, -1, 1.1, 0), ...fruit(0xf3d34a, 1, 1.1, 0),
      ...[-1, 0, 1].map((x) => box(0.98, 0.34, 0.1, x ? 0x3f7d3a : 0xf0efe8, x, 2.92, -1.52)),
    ],
    glow: () => [tube(0.46, 0.46, 0.1, 0xffc531, 0, 4.5, 0, Math.PI / 2), box(0.12, 0.5, 0.14, 0xb07a10, 0, 4.5, 0)],
  },
  ammo: {
    solid: () => [
      ...[-0.62, 0, 0.62].flatMap((x, i) => bullet(x, 4, 0, i === 1 ? 1.5 : 1.15)), box(0.5, 0.34, 0.8, 0x4e5a35, 1, 1.17, 0), box(0.52, 0.06, 0.82, 0x39431f, 1, 1.36, 0),
      ...[-0.5, 0, 0.5].map((x) => box(0.34, 0.26, 0.2, 0x4e5a35, x, 1.5, 0.42)), box(1.3, 0.08, 0.3, 0x6b4a2c, 0, 1.34, 0.4),
    ],
    glow: () => [-0.34, 0, 0.34].map((x) => tube(0.05, 0.09, 0.3, 0xffc531, x, 2.6, -1.53)),
  },
  rubble: {
    solid: () => [
      box(2.2, 0.12, 0.34, 0x5b4630, 0.1, 0.5, -0.5, 0, 0.5, 0.32), box(1.8, 0.12, 0.3, 0x6b5238, -0.2, 0.75, 0.5, 0.2, -0.7, -0.4), box(0.5, 0.34, 0.5, 0x6d6d6a, 0.2, 0.17, 0.2, 0.3, 0.4, 0.2),
      box(0.36, 0.26, 0.4, 0x7d7d79, 0.4, 0.13, -1, 0.1, 1, 0.3), box(1.2, 0.05, 0.9, 0x3c3f42, 0, 0.24, 0.1, 0.15, 0.3, -0.2),
    ],
  },
}
const HEAD = () => [
  box(0.86, 0.5, 0.9, 0x4c5a3a, 0, 0.32, 0.05), box(0.5, 0.2, 0.5, 0x3a462b, 0, 0.66, 0.1), box(0.96, 0.3, 0.3, 0x39424a, 0, 0.3, -0.38),
  ...[-0.24, 0.24].flatMap((x) => [tube(0.085, 0.085, 1.1, 0x22272b, x, 0.34, -0.95, Math.PI / 2), tube(0.12, 0.12, 0.2, 0x15181b, x, 0.34, -1.46, Math.PI / 2)]),
  tube(0.24, 0.24, 0.34, 0x2e363c, 0.6, 0.3, 0.1, 0, 0, Math.PI / 2), box(0.1, 0.16, 0.34, 0xd9a02c, 0.47, 0.42, 0.1),
]

const ICONS = {
  turret: '<path d="M8 22h16v8H8zM12 14h16v9H12z"/><path d="M28 16h9v2.4h-9zM28 19.6h9V22h-9z"/><path d="M12 31h8l4 6H8z"/>',
  clinic: '<path d="M16 6h8v10h10v8H24v10h-8V24H6v-8h10z"/>',
  market: '<path d="M6 8h28l3 9a4 4 0 0 1-7 2 4.4 4.4 0 0 1-6.7 0 4.4 4.4 0 0 1-6.7 0 4.4 4.4 0 0 1-6.7 0A4 4 0 0 1 3 17z"/><path d="M7 23h4v9h18v-9h4v13H7z"/>',
  ammo: '<path d="M8 17c0-5 2-8 3.5-11C13 9 15 12 15 17v14H8zM17 17c0-5 2-8 3.5-11C22 9 24 12 24 17v14h-7zM26 17c0-5 2-8 3.5-11C31 9 33 12 33 17v14h-7z"/><path d="M7 33h27v3H7z"/>',
}
const icon = (kind) => `<svg class="tbb-icon" viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">${ICONS[kind]}</svg>`

// --- what's kept ---

// 'turret', 'turret!' (broken) or ''. Something only a newer version of the
// game knows is carried along untouched (`other`).
function readSpot(v) {
  const text = typeof v === 'string' ? v : ''
  const broken = text.endsWith('!')
  const kind = broken ? text.slice(0, -1) : text
  if (KIND_IDS.includes(kind)) return { kind, broken, other: '' }
  return { kind: '', broken: false, other: text.slice(0, 40) }
}

export function loadBuilt(raw = localStorage.getItem(BUILT_KEY)) {
  const v = storedObject(raw)
  return Object.fromEntries(Object.entries(SPOTS).map(([id, list]) => [id, list.map((_, i) => readSpot(Array.isArray(v[id]) ? v[id][i] : ''))]))
}

export class TakeBackBuild {
  // For tests (the page can't import a module by path on the built site).
  static SPOTS = SPOTS
  static KINDS = KINDS
  static BLOCKS = BLOCKS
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
    const built = loadBuilt()
    for (const [id, list] of Object.entries(SPOTS)) {
      list.forEach((at, i) => this.spots.push({ id, i, at, x: at[0] + 0.5, z: at[1] + 0.5, ...built[id][i], pending: null, look: null, tag: null, head: null, who: null, cool: 0, aim: 0 }))
    }
  }

  get B() {
    return this.s.B
  }

  _save() {
    const out = {}
    for (const q of this.spots) (out[q.id] ||= []).push(q.kind ? q.kind + (q.broken ? '!' : '') : q.other)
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

  about(kind) {
    return t(`tbAbout_${kind}`, { n: MARKET_PAY })
  }

  price(q, kind) {
    return Math.round(KINDS[kind].cost * (q.broken && q.kind === kind ? FIX : 1))
  }

  // --- building, fixing, taking down ---

  // -> true if it was paid for and is going up.
  make(q, kind) {
    const s = this.s
    if (!KINDS[kind] || !this.mine(q) || q.pending || (q.kind && !q.broken)) return false
    if (!KINDS[kind].many && this.has(q.id, kind)) return false
    const cost = this.price(q, kind)
    if (s.coins < cost) return false
    s.coins -= cost
    Object.assign(q, { kind, broken: false, other: '' })
    this._save()
    this._clear(q)
    q.pending = BLOCKS[kind].slice()
    q.rate = q.pending.length / RISE_S
    q.acc = 0
    q.stuck = 0
    s._message(t('tbBuildStart', { kind: t(`tbKind_${kind}`) }), 2.5)
    try { audioEngine.playUi?.('buy') } catch { /* no audio */ }
    s._renderHud()
    return true
  }

  // Half of what it cost comes back. (Not `_earn`: what you earn is kept
  // after the game, and building and taking down would make coins.)
  takeDown(q) {
    const s = this.s
    if (!q.kind || q.broken || q.pending) return false
    const n = Math.round(KINDS[q.kind].cost * BACK)
    const kind = t(`tbKind_${q.kind}`)
    q.kind = ''
    s.coins += n
    this._save()
    this._draw(q)
    s._message(t('tbTakenDown', { kind, n }), 3)
    sfx('hit')
    s._renderHud()
    return true
  }

  // TakeBack._win: rubble you can fix, blue squares to build on.
  onWon(id) {
    const s = this.s
    const list = this.spots.filter((q) => q.id === id)
    for (const q of list) this._draw(q)
    if (list.some((q) => q.kind)) s._message(t('tbFixHint'), 6)
    else if (this.count < 3) s._message(t('tbBuildHint'), 7, () => this.count >= 3)
  }

  // TakeBack._lose: all of it breaks.
  onLost(id) {
    let broke = false
    for (const q of this.spots) {
      if (q.id !== id) continue
      if (q.kind && !q.broken) {
        q.broken = true
        broke = true
        this.s.lootFx?.burst([q.x, 1.5, q.z], 3, 0x8a8a86)
      }
      this._draw(q)
    }
    if (!broke) return
    this._save()
    this.s._message(t('tbBroke', { name: this.k.name(id) }), 6)
  }

  // How much longer a street holds out with nobody there (its turrets).
  holds(id) {
    return 1 + TURRET_HOLD * this.spots.filter((q) => q.id === id && this.works(q, 'turret')).length
  }

  // Coins the markets add each time your streets pay.
  marketPay() {
    return MARKET_PAY * new Set(this.spots.filter((q) => this.works(q, 'market')).map((q) => q.id)).size
  }

  // Nobody else's blocks go in or out of a spot (BuildSurvival._protects).
  protects(x, y, z) {
    return y >= -1 && y <= 4 && this.spots.some((q) => Math.abs(x - q.at[0]) <= 1 && Math.abs(z - q.at[1]) <= 1 && (q.kind || this.mine(q)))
  }

  // --- what it looks like ---

  _merged(key, parts) {
    if (!this._geo[key]) {
      const list = parts()
      this._geo[key] = mergeGeometries(list).scale(this.B, this.B, this.B)
      for (const g of list) g.dispose()
    }
    return this._geo[key]
  }

  _mesh(key, parts, glow = false) {
    // (A copy: disposeGroup frees a mesh's geometry with it.)
    return new THREE.Mesh(this._merged(key, parts).clone(), glow ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true }))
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
      const g = this._group(q, mine ? t('tbBrokenTag', { kind: t(`tbKind_${q.kind}`) }) : '', 2.7)
      for (const c of RUBBLE) this._put(q, c)
      g.add(this._mesh('rubble', LOOKS.rubble.solid))
      return
    }
    for (const c of BLOCKS[q.kind]) this._put(q, c)
    this._finish(q)
  }

  // The blocks are up: the finer parts on top.
  _finish(q) {
    q.pending = null
    const kind = q.kind
    const g = this._group(q, t(`tbKind_${kind}`), kind === 'turret' ? 3.9 : 5.7)
    g.add(this._mesh(kind, LOOKS[kind].solid), this._mesh(`${kind}*`, LOOKS[kind].glow, true))
    if (kind !== 'turret') return
    q.head = new THREE.Group()
    q.head.position.y = 2.2 * this.B
    q.head.add(this._mesh('head', HEAD))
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
    this.s.lootFx?.burst([q.x, 3, q.z], 4, 0xffc531)
    this.s._message(t('tbBuildDone', { kind: t(`tbKind_${q.kind}`), about: this.about(q.kind) }), 5)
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

  // -> true if it was ours. me: Player 1 (Player 2 has no mouse to pick with).
  use(p, me = true) {
    const s = this.s
    const q = this.spotNear(p)
    if (!q) return false
    // (On a finished one their button does what it always does.)
    if (!me && q.kind && !q.broken) return false
    if (!me) s._message(t('tbP2Build'), 3)
    else if (q.pending) s._message(t('tbBuildStart', { kind: t(`tbKind_${q.kind}`) }), 2)
    else this.show(q)
    return true
  }

  // --- the picker ---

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
    if (!n) this.close(e.code !== 'Escape')
    else if (!this.open.kind || this.open.broken) this.pick(KIND_IDS[Number(n[1]) - 1])
  }

  pick(kind) {
    const q = this.open
    if (!q || !this.make(q, kind)) {
      if (q) try { audioEngine.playUi?.('error') } catch { /* no audio */ }
      return false
    }
    this.close(true)
    return true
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
      else if (e.target.closest('[data-down]')) {
        const spot = this.open
        this.close(true)
        this.takeDown(spot)
      } else if (e.target.closest('[data-close]')) this.close(true)
    }
    this._coins = s.coins
    const built = q.kind && !q.broken
    const num = (n) => money(s.bm.game?.settings, n)
    const hint = t('tbPickHint', { name: this.k.name(q.id), n: num(s.coins) })
    const card = (kind, i) => {
      const cost = this.price(q, kind)
      const have = !KINDS[kind].many && this.has(q.id, kind)
      const short = !have && s.coins < cost
      const note = have ? t('tbHave') : short ? t('tbNeed', { n: num(cost - s.coins) }) : ''
      const fix = q.broken && q.kind === kind
      return `<button type="button" class="pwp-weapon perk-card tbb-card${fix ? ' active' : ''}${have || short ? ' off' : ''}" data-kind="${kind}"${have || short ? ' aria-disabled="true"' : ''}>
        <span class="perk-key">${i + 1}</span>
        <span class="perk-icon">${icon(kind)}</span>
        <span class="pwp-name">${esc(t(`tbKind_${kind}`))}</span>
        <span class="perk-desc">${esc(this.about(kind))}</span>
        <span class="tbb-price">${esc(t(fix ? 'tbFixPrice' : 'tbPrice', { n: num(cost) }))}</span>
        <span class="tbb-note">${esc(note)}</span>
      </button>`
    }
    el.innerHTML = `<div class="pwp-card-box" role="dialog" aria-modal="true" aria-labelledby="tb-build-title">
      <h2 id="tb-build-title">${esc(built ? t(`tbKind_${q.kind}`) : t(q.broken ? 'tbFixTitle' : 'tbPickTitle'))}</h2>
      <p class="pwp-hint">${esc(hint)}</p>
      ${built ? `<div class="tbb-built">${icon(q.kind)}<span>${esc(this.about(q.kind))}</span></div>` : `<div class="pwp-grid perk-grid">${KIND_IDS.map(card).join('')}</div>`}
      <div class="pick-buttons">
        ${built ? `<button type="button" class="pwp-weapon" data-down>${esc(t('tbTakeDown', { n: num(Math.round(KINDS[q.kind].cost * BACK)) }))}</button>` : ''}
        <button type="button" class="pwp-weapon" data-close>${esc(t(built ? 'tbKeep' : 'tbPickClose'))}</button>
      </div>
    </div>`
    el.style.display = 'flex'
  }

  // --- every frame (TakeBack.update) ---

  update(dt, me) {
    const s = this.s
    this.time += dt
    if (this.open) {
      if (this.spotNear(me) !== this.open || this.open.pending || s.bm.menuOpen) this.close()
      else if (this._coins !== s.coins) this._render()
    }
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
    const on = q.kind && q.kind !== 'turret' && !q.broken && !q.pending && this.mine(q) && this.k.job?.id !== q.id && d < FOLK_R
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
    const from = { x: q.at[0], y: 2, z: q.at[1] }
    if (q.cool <= 0) {
      const near = s.zombies.filter((zb) => zb.health > 0 && !zb.lost && Math.hypot(zb.x - q.x, zb.z - q.z) < TURRET_R && Math.abs(zb.y) < 12)
      near.sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z))
      q.target = near.slice(0, 5).find((zb) => s.bm.specials._clearLine(from, zb)) || null
      q.cool = q.target ? TURRET_EVERY : 0.3
      if (q.target) {
        const zb = q.target
        if (d < SEE) s.bm.specials._trail(from, zb, 0xffe080)
        if (d < HEAR_R) sfx('turret')
        s.damageZombie(zb, TURRET_DMG)
      }
    }
    const zb = q.target
    if (zb?.health > 0) q.aim = Math.atan2(-(zb.x - q.x), -(zb.z - q.z))
    // Nothing to shoot: it looks round slowly.
    else q.aim += dt * 0.4
    q.head.rotation.y = q.aim - TURN[q.at[2]]
    q.head.position.z = zb && q.cool > TURRET_EVERY - 0.08 ? 0.08 * this.B : 0
  }

  // Clinics heal and Ammo Shops fill you up (Player 2 too).
  _help(dt) {
    const s = this.s
    const c = s.couch
    const p2 = c?.joined && c.p2 && !c.p2.isDown ? c.p2 : null
    const near = (p, kind, r) => this.spots.some((q) => this.works(q, kind) && Math.hypot(p.x - q.x, p.z - q.z) < r && Math.abs(p.y) < 5)
    if (!s.dead) {
      const me = s.bodyPos()
      if (s.health < s.maxHealth && near(me, 'clinic', CLINIC_R)) s.health = Math.min(s.maxHealth, s.health + CLINIC_HEAL * dt)
      const full = s._startReserve()
      if (Number.isFinite(full) && Number.isFinite(s.reserve) && (s.reserve < full || s.mag < s.magSize()) && near(me, 'ammo', AMMO_R) && this._ready('p1')) {
        s.mag = s.magSize()
        s.reserve = Math.max(s.reserve, full)
        this._filled()
      }
    }
    if (!p2) return
    if (p2.health < c.maxHealth && near(p2, 'clinic', CLINIC_R)) p2.health = Math.min(c.maxHealth, p2.health + CLINIC_HEAL * dt)
    const a = c._ammo()
    const full = c._weapon().reserve
    if (Number.isFinite(full) && Number.isFinite(a.reserve) && a.reserve < full && near(p2, 'ammo', AMMO_R) && this._ready('p2')) {
      a.reserve = full
      this._filled()
    }
  }

  _ready(who) {
    if (this.time < (this._ammoAt.get(who) ?? 0)) return false
    this._ammoAt.set(who, this.time + AMMO_GAP_S)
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
    const kind = q.kind && t(`tbKind_${q.kind}`)
    const text = !q.kind ? t('tbBuildPill', { k }) : q.broken ? t('tbFixPill', { k, kind, c: this.price(q, q.kind) }) : t('tbBuiltPill', { k, kind })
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
