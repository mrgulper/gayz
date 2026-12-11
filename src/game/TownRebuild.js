// Rebuild the Town (2026-12-03; Gaymi's answers: the town you spawn in;
// hire worker bots to rebuild, you can help, and each time it can be built
// a different way; each building gives a helper and survivors move in;
// your own town, saved with your account). Owned by BuildSurvival
// (`s.town`).
//
// - Spawning in a real city's town (BuildSurvival._spawnAt) starts it. The
//   town's empty lots (Towns.js `plan.lots`) nearest where you start become
//   up to SITES.length building sites, one kind each: Clinic, Watchtower,
//   Armory, Market and two Houses. An unbuilt site shows rubble and a sign.
// - Walk onto a site and press Use: pay COST[kind] coins and WORKERS worker
//   bots (hard hats) come and put the building up block by block over
//   BUILD_S seconds. Use there again to help: HELP_BLOCKS blocks at once.
// - Every hire rolls a new design (`d`): the shape, walls, roof and trim
//   change, in the town's own style.
// - Done buildings help (on every screen, the tower only where the zombies
//   run): Clinic heals CLINIC_HEAL/s within CLINIC_R; Watchtower shoots the
//   nearest zombie within TOWER_R every TOWER_EVERY s; Armory gives ARMORY_AMMO
//   (rifle-sized) ammo each new wave; Market MARKET_COINS each new wave; each
//   House brings HOUSE_PEOPLE survivors who walk round it and pay
//   PERSON_COINS each new wave.
// - Saved per city (TOWN_KEY, a `gayz-` key so Cloud Save carries it) on
//   hire, every quarter of a build and when it's done - never per frame.
//   Come back to the same city and it's as you left it.
// - On a server the host's town is the town: the host sends `snapshot()`,
//   the others draw it (`applySnapshot`) and get its helpers, but can't hire.
// - Blocks go in through TempBlocks, so leaving the game puts the land back
//   and a saved run never keeps them; meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { TempBlocks } from './TempBlocks.js'
import { makePerson, disposePerson } from './NpcPeople.js'
import { nameTag } from './BuildCamp.js'
import { ammoFor } from './PlayWeapons.js'
import { getKeyFor, keyLabel } from './Keybinds.js'
import { showPill, hidePill } from './PlayPills.js'
import { TOWN_SPAWN } from './Towns.js'

// Guessed numbers.
export const SITES = ['clinic', 'tower', 'armory', 'market', 'house', 'house']
export const COST = { clinic: 300, tower: 400, armory: 350, market: 250, house: 150 }
export const BUILD_S = 90
export const WORKERS = 2
export const HELP_BLOCKS = 6
export const CLINIC_R = 10
export const CLINIC_HEAL = 3
export const TOWER_R = 24
export const TOWER_EVERY = 1.5
export const TOWER_DMG = 25
export const ARMORY_AMMO = 30
export const MARKET_COINS = 40
export const HOUSE_PEOPLE = 2
export const PERSON_COINS = 10
export const TOWN_KEY = 'gayz-townrebuild-v1'
const NEAR = 70 // sites this close get drawn
const USE_R = 2 // Use works this far outside a site
const HELP_GAP = 0.3
const SAVE_STEPS = 4

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

function prng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let x = s
    x = Math.imul(x ^ (x >>> 15), x | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

const pick = (r, list) => list[Math.floor(r() * list.length)]

// Walls and roofs that fit each town style (Towns.js STYLE).
const WALLS = {
  modern: ['whiteconcrete', 'lightgrayconcrete', 'brick', 'grayconcrete'],
  european: ['brick', 'whiteterracotta', 'smoothsandstone', 'quartz'],
  asian: ['darkoakplanks', 'whiteconcrete', 'spruceplanks'],
  desert: ['smoothsandstone', 'sandstone', 'cutsandstone'],
  latin: ['yellowconcrete', 'pinkconcrete', 'lightblueconcrete', 'orangeconcrete', 'whiteconcrete'],
  rural: ['brick', 'terracotta', 'oakplanks', 'whiteterracotta'],
  american: ['oakplanks', 'birchplanks', 'whiteconcrete', 'brick'],
  nordic: ['redterracotta', 'yellowterracotta', 'whiteterracotta'],
  mediterranean: ['plaster', 'whiteconcrete', 'smoothsandstone'],
  eastern: ['lightgrayconcrete', 'plaster', 'yellowterracotta', 'sprucelog'],
  chinese: ['stonebricks', 'whiteconcrete', 'plaster'],
  seasian: ['yellowconcrete', 'lightblueconcrete', 'jungleplanks', 'whiteconcrete'],
  southasian: ['pinkterracotta', 'yellowconcrete', 'orangeterracotta', 'whiteconcrete'],
  african: ['mudbricks', 'packedmud', 'plaster'],
}
const ROOFS = {
  modern: ['smoothstone', 'grayconcrete'],
  european: ['redterracotta', 'blackconcrete', 'roofshingles'],
  asian: ['blackconcrete', 'darkoakplanks'],
  desert: ['smoothsandstone', 'cutsandstone'],
  latin: ['terracotta', 'redterracotta'],
  rural: ['thatch', 'iron', 'oakplanks'],
  american: ['roofshingles', 'slateshingles'],
  nordic: ['slateshingles', 'blackconcrete'],
  mediterranean: ['redterracotta', 'terracotta'],
  eastern: ['oxidizedcopper', 'grayconcrete'],
  chinese: ['deepslatetiles', 'blackconcrete'],
  seasian: ['thatch', 'whiteconcrete', 'redterracotta'],
  southasian: ['lightgrayconcrete', 'terracotta'],
  african: ['thatch', 'iron'],
}
const TRIMS = ['stonebricks', 'smoothstone', 'oaklog', 'darkoaklog', 'sprucelog', 'cobblestone']
const AWNINGS = [['redwool', 'whitewool'], ['bluewool', 'whitewool'], ['greenwool', 'yellowwool'], ['purplewool', 'lightbluewool']]
const RUBBLE = ['cobblestone', 'gravel', 'stonebricks', 'mossycobblestone', 'cobblestone']

// The blocks of one design, bottom to top, as [dx, dy, dz, type] on a 7x7
// footprint (dx, dz 0..6, dy 1 = the first block above the ground), door on
// the dz = 0 side. Same kind + design + style -> same blocks, everywhere.
export function designBlocks(kind, d, style) {
  const r = prng((d * 2654435761) ^ kind.length * 97)
  const st = (style || 'european').split('-')[0]
  const wall = pick(r, WALLS[st] || WALLS.european)
  const roof = pick(r, ROOFS[st] || ROOFS.european)
  const trim = pick(r, TRIMS)
  const out = []
  const put = (x, y, z, type) => out.push([x, y, z, type])
  // A box with corners in trim, windows on the 2nd row, a door in front.
  const box = (x0, z0, x1, z1, h, w, { glass = 'glass', door = true } = {}) => {
    const mx = Math.floor((x0 + x1) / 2)
    for (let y = 1; y <= h; y++) {
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const ex = x === x0 || x === x1
          const ez = z === z0 || z === z1
          if (!ex && !ez) continue
          if (door && z === z0 && x === mx && y <= 2) continue
          const corner = ex && ez
          const win = !corner && y === 2 && (ex ? z : x) % 2 === 1
          put(x, y, z, corner ? trim : win ? glass : w)
        }
      }
    }
  }
  const flat = (x0, z0, x1, z1, y, type) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) put(x, y, z, type)
  }
  // A roof that steps in from both long sides.
  const pitched = (x0, z0, x1, z1, y, type) => {
    for (let k = 0; z0 + k <= z1 - k; k++) {
      for (let x = x0; x <= x1; x++) {
        put(x, y + k, z0 + k, type)
        if (z1 - k !== z0 + k) put(x, y + k, z1 - k, type)
      }
    }
  }
  const shape = Math.floor(r() * 3)
  if (kind === 'clinic') {
    box(0, 0, 6, 6, 5, r() < 0.5 ? 'whiteconcrete' : wall)
    if (shape === 1) pitched(0, 0, 6, 6, 6, roof)
    else flat(0, 0, 6, 6, 6, roof)
    // A red cross over the door.
    for (const [x, y] of [[3, 3], [2, 4], [3, 4], [4, 4], [3, 5]]) put(x, y, -1, 'redconcrete')
    // ...and a little porch roof on the third design.
    if (shape === 2) for (let x = 2; x <= 4; x++) put(x, 3, -1, x === 3 ? 'redconcrete' : roof)
  } else if (kind === 'tower') {
    const h = 9 + Math.floor(r() * 3)
    if (shape === 0) {
      // Four log legs with a platform on top.
      for (const [x, z] of [[1, 1], [5, 1], [1, 5], [5, 5]]) for (let y = 1; y <= h; y++) put(x, y, z, pick(r, ['oaklog', 'sprucelog', 'darkoaklog']))
      for (let y = 3; y < h; y += 3) for (let k = 2; k <= 4; k++) {
        put(k, y, 1, 'oakplanks')
        put(k, y, 5, 'oakplanks')
      }
    } else {
      // A hollow stone or brick tower.
      box(1, 1, 5, 5, h, shape === 1 ? 'stonebricks' : wall, { glass: 'oakfence' })
    }
    flat(0, 0, 6, 6, h + 1, shape === 0 ? 'spruceplanks' : trim)
    for (let x = 0; x <= 6; x++) for (let z = 0; z <= 6; z++) if (x === 0 || x === 6 || z === 0 || z === 6) put(x, h + 2, z, 'oakfence')
    if (r() < 0.6) {
      for (const [x, z] of [[0, 0], [6, 0], [0, 6], [6, 6]]) put(x, h + 3, z, trim)
      flat(0, 0, 6, 6, h + 4, roof)
    }
  } else if (kind === 'armory') {
    const w = pick(r, ['grayconcrete', 'stonebricks', 'cobblestone', wall])
    box(0, 0, 6, 6, 4, w, { glass: shape === 0 ? 'iron' : 'glass' })
    flat(0, 0, 6, 6, 5, shape === 2 ? 'iron' : roof)
    // Iron bands round the top.
    for (let x = 0; x <= 6; x++) {
      put(x, 6, 0, 'iron')
      put(x, 6, 6, 'iron')
    }
  } else if (kind === 'market') {
    const [a, b] = pick(r, AWNINGS)
    const post = pick(r, ['oaklog', 'sprucelog', 'darkoaklog', trim])
    for (const [x, z] of [[0, 1], [6, 1], [0, 6], [6, 6]]) for (let y = 1; y <= 3; y++) put(x, y, z, post)
    // The counter, and a back wall on two of the three designs.
    const top = pick(r, ['oakplanks', 'spruceplanks', 'darkoakplanks'])
    for (let x = 1; x <= 5; x++) put(x, 1, 1, top)
    if (shape) for (let x = 0; x <= 6; x++) for (let y = 1; y <= 3; y++) put(x, y, 6, wall)
    // A striped awning, sloping down to the front.
    for (let z = 0; z <= 6; z++) for (let x = 0; x <= 6; x++) put(x, z < 3 ? 4 : 5, z, x % 2 ? a : b)
  } else {
    // A house: 7 by 5, a pitched roof, maybe a chimney.
    const h = 3 + Math.floor(r() * 2)
    box(0, 1, 6, 5, h, wall)
    if (shape === 0) flat(0, 1, 6, 5, h + 1, roof)
    else pitched(0, 1, 6, 5, h + 1, roof)
    if (shape === 2) for (let y = h + 1; y <= h + 4; y++) put(5, y, 4, 'brick')
  }
  // Bottom up, so it rises like a real build.
  out.sort((p, q) => p[1] - q[1])
  return out
}

// A lot's footprint cell for a design cell, door turned to the road.
function spin(lot, dx, dz) {
  const x0 = lot.x0 + 1
  const z0 = lot.z0 + 1
  if (lot.door === 'z1') return [x0 + 6 - dx, z0 + 6 - dz]
  if (lot.door === 'x0') return [x0 + dz, z0 + dx]
  if (lot.door === 'x1') return [x0 + 6 - dz, z0 + dx]
  return [x0 + dx, z0 + dz]
}

function loadAll() {
  try {
    const v = JSON.parse(localStorage.getItem(TOWN_KEY) || '{}')
    return v && typeof v === 'object' && v.cities && typeof v.cities === 'object' ? v : { cities: {} }
  } catch {
    return { cities: {} }
  }
}

// One saved site: [state 0 ruin / 1 building / 2 done, blocks placed, design].
function cleanRow(row) {
  if (!Array.isArray(row)) return [0, 0, 0]
  const st = [0, 1, 2].includes(row[0]) ? row[0] : 0
  const n = Number.isFinite(row[1]) ? Math.max(0, Math.min(5000, Math.round(row[1]))) : 0
  const d = Number.isFinite(row[2]) ? Math.max(0, Math.min(9999, Math.round(row[2]))) : 0
  return [st, n, d]
}

export class TownRebuild {
  // For tests (the page can't import a module by path on the built site).
  static designBlocks = designBlocks

  constructor(survival) {
    this.s = survival
    this.tb = new TempBlocks(survival)
    this.sites = []
    this.city = ''
    this.style = ''
    this.mirror = false
    this.tracers = []
    this.clear()
  }

  get B() {
    return this.s.B
  }

  get on() {
    return this.sites.length > 0
  }

  // _spawnAt made a town (plan from OpenWorld.addTown) for `city`.
  start(plan, city) {
    this.clear()
    const s = this.s
    if (!plan?.lots?.length || !city?.name) return false
    if (!s.fromMenu || s.party || s.td || s.escape || s.training || s.speedrun) return false
    this.city = String(city.name).slice(0, 60)
    this.style = city.style || 'european'
    const home = { x: plan.cx, z: plan.cz + TOWN_SPAWN }
    const lots = [...plan.lots].sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - home.x, (a.z0 + a.z1) / 2 - home.z) - Math.hypot((b.x0 + b.x1) / 2 - home.x, (b.z0 + b.z1) / 2 - home.z))
    // A guest draws the host's town (applySnapshot), never its own save.
    this.mirror = !!(s.net && !s.net.isHost)
    const saved = this.mirror ? [] : loadAll().cities[this.city]?.v || []
    this.sites = lots.slice(0, SITES.length).map((lot, i) => this._site(i, lot, cleanRow(saved[i])))
    if (!this.mirror) {
      const left = this.sites.filter((q) => q.st !== 2).length
      setTimeout(() => {
        if (this.on && s.active && !s.dead) s._message(left ? t('townIntro', { city: this.city, n: left }) : t('townAllDone', { city: this.city }), 6)
      }, 7000)
    }
    return true
  }

  _site(i, lot, [st, n, d]) {
    const kind = SITES[i]
    return { i, kind, lot, st, n, d, blocks: st ? designBlocks(kind, d, this.style) : null, drawn: false, shown: 0, rubble: [], tag: null, workers: [], people: [], cx: (lot.x0 + lot.x1 + 1) / 2, cz: (lot.z0 + lot.z1 + 1) / 2 }
  }

  _save() {
    if (this.mirror || !this.city) return
    try {
      const all = loadAll()
      all.cities[this.city] = { v: this.sites.map((q) => [q.st, q.n, q.d]) }
      localStorage.setItem(TOWN_KEY, JSON.stringify(all))
    } catch { /* storage full */ }
  }

  // The site you're standing on (or next to).
  siteAt(p) {
    for (const q of this.sites) {
      const { x0, z0, x1, z1 } = q.lot
      if (p.x >= x0 - USE_R && p.x <= x1 + 1 + USE_R && p.z >= z0 - USE_R && p.z <= z1 + 1 + USE_R && Math.abs(p.y - (q.lot.y + 1)) < 8) return q
    }
    return null
  }

  // The Use key (BuildMode._tryUseFromCamera). -> true if it was ours.
  use() {
    const s = this.s
    if (!this.on || s.dead) return false
    const q = this.siteAt(s.bodyPos())
    if (!q) return false
    if (this.mirror) {
      s._message(t('townHostTown'), 3)
      return true
    }
    if (q.st === 0) return this.hire(q) || true
    if (q.st === 1) {
      const now = performance.now() / 1000
      if (now - (this._helpAt || 0) < HELP_GAP) return true
      this._helpAt = now
      this._advance(q, HELP_BLOCKS)
      sfx('hit')
      return true
    }
    s._message(t('townBuilt', { kind: t(`townKind_${q.kind}`), perk: this._perk(q.kind) }), 3)
    return true
  }

  // Pay and the workers come. -> true if hired.
  hire(q, design = null) {
    const s = this.s
    if (!q || q.st !== 0 || this.mirror) return false
    const cost = COST[q.kind]
    if ((s.coins || 0) < cost) {
      s._message(t('townNoCoins', { c: cost, kind: t(`townKind_${q.kind}`) }), 3)
      return false
    }
    s.coins -= cost
    s._renderHud?.()
    q.st = 1
    q.n = 0
    q.d = design ?? Math.floor(Math.random() * 10000)
    q.blocks = designBlocks(q.kind, q.d, this.style)
    q.rate = q.blocks.length / BUILD_S
    q.acc = 0
    this._clearRubble(q)
    this._workersFor(q)
    this._drawTag(q)
    this._save()
    s._message(t('townHired', { kind: t(`townKind_${q.kind}`), n: WORKERS }), 4)
    sfx('coin')
    return true
  }

  // k more blocks of a site going up.
  _advance(q, k) {
    if (q.st !== 1 || !q.blocks) return
    const before = Math.floor((q.n / q.blocks.length) * SAVE_STEPS)
    q.n = Math.min(q.blocks.length, q.n + k)
    this._place(q)
    if (q.n >= q.blocks.length) return this._finish(q)
    if (Math.floor((q.n / q.blocks.length) * SAVE_STEPS) !== before) this._save()
  }

  _finish(q) {
    const s = this.s
    q.st = 2
    q.n = q.blocks.length
    this._place(q)
    for (const w of q.workers) disposePerson(w.p)
    q.workers = []
    this._drawTag(q)
    this._peopleFor(q)
    this._save()
    s._message(t('townDone', { kind: t(`townKind_${q.kind}`), perk: this._perk(q.kind) }), 6)
    sfx('firework')
  }

  _perk(kind) {
    if (kind === 'market') return t('townPerk_market', { n: MARKET_COINS })
    if (kind === 'house') return t('townPerk_house', { n: HOUSE_PEOPLE, c: PERSON_COINS })
    return t(`townPerk_${kind}`)
  }

  // --- drawing ---

  _loaded(q) {
    const bm = this.s.bm
    return !!bm.getBlockAt(Math.floor(q.cx), q.lot.lo, Math.floor(q.cz))
  }

  // Ground under the footprint up to the lot's top, then the blocks so far.
  _place(q) {
    if (!q.drawn) return
    const bm = this.s.bm
    const base = q.lot.y
    if (!q.founded && q.st) {
      q.founded = true
      for (let dx = 0; dx <= 6; dx++) for (let dz = 0; dz <= 6; dz++) {
        const [x, z] = spin(q.lot, dx, dz)
        for (let y = q.lot.lo; y <= base; y++) if (!bm.getBlockAt(x, y, z)) this.tb.put(x, y, z, y === base ? 'dirt' : 'stone')
      }
    }
    const me = this.s.bodyPos()
    while (q.shown < q.n) {
      const [dx, dy, dz, type] = q.blocks[q.shown]
      const [x, z] = spin(q.lot, dx, dz)
      const y = base + dy
      // Never on top of you: wait till you step out of the way.
      if (Math.floor(me.x) === x && Math.floor(me.z) === z && y >= Math.floor(me.y) && y <= Math.floor(me.y) + 1) break
      this.tb.put(x, y, z, type)
      q.shown++
    }
  }

  _drawSite(q) {
    q.drawn = true
    if (q.st === 0) this._rubble(q)
    else this._place(q)
    this._drawTag(q)
    if (q.st === 1 && !this.mirror) this._workersFor(q)
    if (q.st === 2) this._peopleFor(q)
  }

  _rubble(q) {
    const r = prng(q.i * 7919 + 13)
    const bm = this.s.bm
    for (let k = 0; k < 10; k++) {
      const [x, z] = spin(q.lot, Math.floor(r() * 7), Math.floor(r() * 7))
      let y = q.lot.y + 2
      while (y > q.lot.lo - 1 && !bm.getBlockAt(x, y - 1, z)) y--
      const tall = k < 2 ? 2 : 1
      for (let j = 0; j < tall; j++) if (this.tb.put(x, y + j, z, pick(r, RUBBLE))) q.rubble.push(bm._key(x, y + j, z))
    }
  }

  _clearRubble(q) {
    for (const key of q.rubble) this.tb.back(key)
    q.rubble = []
  }

  _drawTag(q) {
    if (!q.drawn) return
    if (q.tag) {
      q.tag.removeFromParent()
      q.tag.material.map?.dispose()
      q.tag.material.dispose()
    }
    const name = t(`townKind_${q.kind}`)
    const text = q.st === 0 ? t('townTagRuin', { kind: name, c: COST[q.kind] }) : q.st === 1 ? t('townTagBuilding', { kind: name }) : name
    q.tag = nameTag(text, this.B)
    const top = q.st === 2 && q.blocks?.length ? Math.max(...q.blocks.map((b) => b[1])) : 2
    q.tag.position.set(q.cx * this.B, (q.lot.y + top + 2.5) * this.B, q.cz * this.B)
    this.s.bm.scene.add(q.tag)
  }

  // Hard-hatted workers at two corners of the lot.
  _workersFor(q) {
    if (q.workers.length || !q.drawn) return
    for (let k = 0; k < WORKERS; k++) {
      const corner = k % 2 ? [q.lot.x1 + 1.5, q.lot.z1 + 1.5] : [q.lot.x0 - 0.5, q.lot.z0 - 0.5]
      const p = makePerson(this.s, { x: corner[0], y: q.lot.y + 1, z: corner[1] }, t('townWorker'), (body) => {
        const head = body.children.find((c) => c.userData?.isHead)
        if (head) {
          const hat = new THREE.Mesh(new THREE.BoxGeometry(9.2, 2.4, 9.2), new THREE.MeshLambertMaterial({ color: 0xf2c418 }))
          hat.position.y = 4.6
          head.add(hat)
        }
        w.limbs = body.limbPivots || null
      })
      const w = { p, a: (k * Math.PI) + q.i, swing: Math.random() * 6, limbs: null }
      q.workers.push(w)
    }
  }

  // A finished House: its survivors walk round it.
  _peopleFor(q) {
    if (q.kind !== 'house' || q.people.length || !q.drawn) return
    for (let k = 0; k < HOUSE_PEOPLE; k++) {
      const p = makePerson(this.s, { x: q.cx, y: q.lot.y + 1, z: q.cz - 6 }, t('townSurvivor'), (body) => { m.limbs = body.limbPivots || null })
      const m = { p, a: k * Math.PI + q.i, walk: 0, limbs: null }
      q.people.push(m)
    }
  }

  // Workers circle the lot hammering; survivors stroll round their house.
  _animate(q, dt) {
    const B = this.B
    const ring = (o, r, speed) => {
      o.a += dt * speed
      const x = q.cx + Math.cos(o.a) * r
      const z = q.cz + Math.sin(o.a) * r
      const y = this.s._groundUnder(x, q.lot.y + 3, z)
      o.p.group.position.set(x * B, y * B, z * B)
      o.p.group.rotation.y = Math.atan2(q.cx - x, q.cz - z)
    }
    for (const w of q.workers) {
      ring(w, 5.6, 0.25)
      w.swing += dt * 9
      if (w.limbs?.armR) w.limbs.armR.rotation.x = -1.2 + Math.sin(w.swing) * 0.7
    }
    for (const m of q.people) {
      ring(m, 6.2, 0.12)
      m.p.group.rotation.y += Math.PI / 2
      m.walk += dt * 3
      if (m.limbs?.legR) {
        m.limbs.legR.rotation.x = Math.sin(m.walk) * 0.5
        m.limbs.legL.rotation.x = -Math.sin(m.walk) * 0.5
      }
    }
  }

  // --- every frame (BuildSurvival._updateWorld; everyone) ---

  update(dt) {
    const s = this.s
    if (!this.on || !s.active) return
    const me = s.bodyPos()
    for (const q of this.sites) {
      const d = Math.hypot(me.x - q.cx, me.z - q.cz)
      if (!q.drawn && d < NEAR && this._loaded(q)) this._drawSite(q)
      if (!q.drawn) continue
      if (q.st === 1 && !this.mirror) {
        q.acc = (q.acc || 0) + (q.rate || q.blocks.length / BUILD_S) * dt
        const k = Math.floor(q.acc)
        if (k) {
          q.acc -= k
          this._advance(q, k)
        }
      }
      if (q.shown < q.n) this._place(q)
      this._animate(q, dt)
    }
    this._helpers(dt, me)
    this._pill(me)
    this._tracersStep(dt)
  }

  _done(kind) {
    return this.sites.filter((q) => q.kind === kind && q.st === 2)
  }

  _helpers(dt, me) {
    const s = this.s
    if (s.dead) return
    // Clinic: heal nearby.
    if (s.health < s.maxHealth && this._done('clinic').some((q) => Math.hypot(me.x - q.cx, me.z - q.cz) < CLINIC_R)) {
      s.health = Math.min(s.maxHealth, s.health + CLINIC_HEAL * dt)
      this._hudIn = (this._hudIn || 0) - dt
      if (this._hudIn <= 0) {
        this._hudIn = 0.5
        s._renderHud?.()
      }
    }
    // Watchtower: where the zombies run (alone, or the host).
    if (!s.net || s.net.isHost) {
      for (const q of this._done('tower')) {
        q.cool = (q.cool || 0) - dt
        if (q.cool > 0) continue
        const top = { x: q.cx, y: q.lot.y + 11, z: q.cz }
        let best = null
        let bd = TOWER_R
        for (const z of s.zombies || []) {
          if (!(z.health > 0)) continue
          const dd = Math.hypot(z.x - top.x, z.z - top.z)
          if (dd < bd) {
            bd = dd
            best = z
          }
        }
        if (!best) continue
        q.cool = TOWER_EVERY
        this._tracer(top, { x: best.x, y: best.y + 1.2, z: best.z })
        s.damageZombie(best, TOWER_DMG)
      }
    }
    // A new wave: the Market, the Armory and the townspeople pay out.
    if (s.wave !== this._wave) {
      const first = this._wave === -1
      this._wave = s.wave
      if (!first && s.wave > 0) this.payWave()
    }
  }

  // -> { coins, ammo } given (also called by tests).
  payWave() {
    const s = this.s
    const coins = this._done('market').length * MARKET_COINS + this._done('house').length * HOUSE_PEOPLE * PERSON_COINS
    const ammo = this._done('armory').length ? ammoFor(s.weaponId, ARMORY_AMMO) : 0
    if (!coins && !ammo) return { coins: 0, ammo: 0 }
    if (coins) s._earn?.(coins, 'other')
    if (ammo && Number.isFinite(s.reserve)) s.reserve += ammo
    s._renderHud?.()
    s._message(t('townWave', { c: coins, a: ammo }), 4)
    return { coins, ammo }
  }

  _pill(me) {
    const q = this.s.dead ? null : this.siteAt(me)
    if (!q) {
      if (this._pillOn) hidePill('town')
      this._pillOn = false
      return
    }
    this._pillOn = true
    const k = this.s.bm.touch?.enabled ? t('townTap') : keyLabel(getKeyFor('use'))
    const kind = t(`townKind_${q.kind}`)
    let text
    if (this.mirror) text = t('townHostTown')
    else if (q.st === 0) text = t('townHire', { kind, k, c: COST[q.kind] })
    else if (q.st === 1) text = t('townBuilding', { kind, k, p: Math.floor((q.n / q.blocks.length) * 100) })
    else text = t('townBuilt', { kind, perk: this._perk(q.kind) })
    showPill('town', text, q.st === 0 && (this.s.coins || 0) < COST[q.kind])
  }

  _tracer(a, b) {
    const B = this.B
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x * B, a.y * B, a.z * B), new THREE.Vector3(b.x * B, b.y * B, b.z * B)])
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffd060, transparent: true, opacity: 0.9 }))
    this.s.bm.scene.add(line)
    this.tracers.push({ line, left: 0.09 })
  }

  _tracersStep(dt) {
    if (!this.tracers.length) return
    for (const tr of this.tracers) tr.left -= dt
    for (const tr of this.tracers.filter((x) => x.left <= 0)) {
      tr.line.removeFromParent()
      tr.line.geometry.dispose()
      tr.line.material.dispose()
    }
    this.tracers = this.tracers.filter((x) => x.left > 0)
  }

  // --- on a server ---

  snapshot() {
    if (!this.on || this.mirror) return null
    return { c: this.city, l: this.sites.map((q) => [q.st, q.n, q.d]) }
  }

  // The host's town, drawn here (only when I spawned in the same city).
  applySnapshot(n) {
    if (!n || !this.on || n.c !== this.city || !Array.isArray(n.l)) return
    this.mirror = true
    n.l.slice(0, this.sites.length).forEach((row, i) => {
      const [st, num, d] = cleanRow(row)
      const q = this.sites[i]
      if (st && (!q.blocks || q.d !== d)) {
        if (q.shown) this._takeDown(q)
        q.d = d
        q.blocks = designBlocks(q.kind, d, this.style)
      }
      if (st && !q.st) this._clearRubble(q)
      const was = q.st
      q.st = st
      q.n = q.blocks ? Math.min(q.blocks.length, num) : 0
      if (was !== st) {
        this._drawTag(q)
        if (st === 2) this._peopleFor(q)
      }
    })
  }

  _takeDown(q) {
    for (const [dx, dy, dz] of q.blocks.slice(0, q.shown)) {
      const [x, z] = spin(q.lot, dx, dz)
      this.tb.back(this.s.bm._key(x, q.lot.y + dy, z))
    }
    q.shown = 0
  }

  // --- clean-up ---

  // A new run (BuildSurvival.start) or leaving it: the land comes back.
  clear() {
    if (this.sites?.length && !this.mirror) this._save()
    for (const q of this.sites || []) {
      for (const w of q.workers) disposePerson(w.p)
      for (const m of q.people) disposePerson(m.p)
      if (q.tag) {
        q.tag.removeFromParent()
        q.tag.material.map?.dispose()
        q.tag.material.dispose()
      }
    }
    for (const tr of this.tracers || []) {
      tr.line.removeFromParent()
      tr.line.geometry.dispose()
      tr.line.material.dispose()
    }
    this.tracers = []
    this.tb?.restore()
    this.sites = []
    this.city = ''
    this.mirror = false
    this._wave = -1
    if (this._pillOn) hidePill('town')
    this._pillOn = false
  }
}
