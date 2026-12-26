// Take Back the City (2026-12-24, big idea; the owner's answers: the block
// city, "turn the power on" to win a street, zombies only take one back
// while you play, its own Game Mode). Owned by BuildSurvival (`s.takeBack`),
// only in the takeBack mode, alone (or Couch Co-op), from the homepage.
//
// - Map 1's city is cut into ten streets (STREETS), each round its own power
//   box. A cell belongs to the nearest box (streetAt); the camp is no street.
// - A dark street: its lamps are out, the world goes gloomy while you're in
//   it, a red beam stands on its box and zombies roam (_roam).
// - Use the box: the power starts up (a 'wake' job). It takes WAKE_S seconds
//   with someone within RING blocks; each zombie at the box slows it, JAM of
//   them stop it, and it drains while everyone's away. Zombies pour in.
// - Done: the lamps come back and windows light up from the box outwards,
//   the zombies left there burst, the first time in this city pays a Jackpot,
//   opened chests fill up again and two people move in.
// - From KEEP streets on, zombies sometimes attack one of yours (an 'attack'
//   job, never while you're away from the game): the box has HP, zombies at it
//   hurt it, and so does nobody coming. Take down all of them = saved; box at
//   0 = the street goes dark, and can be won again.
// - Lit streets heal you slowly and pay PAY coins each every PAY_S seconds.
// - Kept in TB_KEY (a `gayz-` key, so Cloud Save carries it; the newest one
//   wins, CloudMerge.js), written only when a street changes hands.
// - Lamps and windows go in through TempBlocks, so leaving the game puts the
//   city back. Meshes only, never a light.
// - What you build in your streets: TakeBackBuild.js (`this.build`).
// - All ten lit: a harder new city, TakeBackCity.js (`this.city`). From the
//   second one on, two streets can be attacked at once, so attacks are a list
//   (`jobs`; `job` = the first). A street's turrets fight on without you.
//   Before it opens you have to beat The Blackout: TakeBackBoss.js (`this.boss`).
// - With friends online (a 'city' server): TakeBackNet.js (`this.net`). One
//   game runs all of this, the others follow it (`mirror`). So whatever
//   happens once goes through tell(): it's shown here and in every other game
//   (show), and each player gets their own coins for it there.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { TempBlocks } from './TempBlocks.js'
import { makePerson, disposePerson, disposeGroup, boxIn } from './NpcPeople.js'
import { nameTag } from './BuildCamp.js'
import { inCityShape, inCampBlock } from './CityShape.js'
import { beamMaterial } from './LootFx.js'
import { showPill, hidePill } from './PlayPills.js'
import { getKeyFor, keyLabel } from './Keybinds.js'
import { money } from './SocialSettings.js'
import { MONSTER_KIND_IDS } from './BuildSurvival.js'
import { inView } from './SurvivalZombies.js'
import { TakeBackBuild } from './TakeBackBuild.js'
import { TakeBackCity, TWO_SHARE } from './TakeBackCity.js'
import { TakeBackBoss } from './TakeBackBoss.js'
import { TakeBackNet } from './TakeBackNet.js'
import { keepUnknown, storedObject } from './KeepUnknown.js'

export const TB_KEY = 'gayz-takeback'

// Each street's power box (block x, z on the pavement) and how tough it is
// (1-3). Changing Map 1's streets means checking these: in the open, inside
// the city and off the camp's block (streetAt gives null there).
export const STREETS = [
  { id: 'camp', x: 27, z: -16, tough: 1 },
  { id: 'fountain', x: 33, z: 15, tough: 1 },
  { id: 'east', x: 52, z: 9, tough: 1 },
  { id: 'main', x: -6, z: 11, tough: 2 },
  { id: 'south', x: 33, z: 36, tough: 2 },
  { id: 'north', x: -1, z: -36, tough: 2 },
  { id: 'park', x: 7, z: 37, tough: 2 },
  { id: 'mill', x: -29, z: -20, tough: 3 },
  { id: 'crooked', x: -41, z: 28, tough: 3 },
  { id: 'sunset', x: -50, z: 1, tough: 3 },
]
const BY_ID = Object.fromEntries(STREETS.map((q) => [q.id, q]))

// Guessed numbers.
export const WAKE_S = 40
export const RING = 13
export const USE_R = 3
export const BOX_R = 2.1 // a zombie this close is at the box
const BOX_SHARE = 0.4 // of the job's zombies go for the box, the rest for you
export const JAM = 3 // this many at the box: the power stops
export const KEEP = 2 // attacks start once you hold this many
export const ATTACK_FIRST_S = 100
export const ATTACK_GAP_S = [140, 220]
export const BOX_HP = 100
export const CHEW_DPS = 3 // each zombie at the box
export const ALONE_DPS = 1.1 // nobody near a street under attack
export const NEAR_R = 28
export const HEAL = 1.5
export const PAY = 4
export const PAY_S = 60
export const WIN_XP = 40
const COINS_AGAIN = 40 // winning a street again after losing it
const WINDOWS = 72 // lit windows a street, at most
const LIT = ['ochrefroglight', 'glowstone', 'ochrefroglight']
const LAMP_OFF = 'brownterracotta'
const GLOOM = 0.5
const PEOPLE = 2
const SPAWN_MIN = 20 // never closer to a player than this
const SPAWN_MAX = 42
const LIGHTS_AT_ONCE = 9 // the next few once those are drawn, or after
const LIGHTS_GAP_S = 0.45
const RED = 0xff3b30
const AMBER = 0xffb020
const GREEN = 0x6dff8a
const GOLD = 0xffc531
const FAR = 25 // further than this from a prize: it lands at your feet
const ALIVE_MAX = 34 // zombies in all (the server takes 40, the boss calls some too)

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

// Which street a cell is in (its id), or null (the camp, out of the city).
export function streetAt(x, z) {
  const cx = Math.floor(x)
  const cz = Math.floor(z)
  if (!inCityShape(cx, cz) || inCampBlock(cx, cz)) return null
  let best = null
  let bd = Infinity
  for (const q of STREETS) {
    const d = (cx - q.x) ** 2 + (cz - q.z) ** 2
    if (d < bd) {
      bd = d
      best = q
    }
  }
  return best.id
}

// The save, cleaned: only real streets, only true / false.
export function loadCity(raw = localStorage.getItem(TB_KEY)) {
  let v = null
  try { v = JSON.parse(raw || 'null') } catch { /* broken: a new city */ }
  const pick = (list) => STREETS.map((q) => q.id).filter((id) => Array.isArray(list) && list.includes(id))
  return { own: new Set(pick(v?.own)), paid: new Set(pick(v?.paid)), done: v?.done === true }
}

export class TakeBack {
  // For tests (the page can't import a module by path on the built site).
  static streetAt = streetAt
  static STREETS = STREETS
  static Build = TakeBackBuild
  static City = TakeBackCity
  static Boss = TakeBackBoss

  constructor(survival) {
    this.s = survival
    this.tb = new TempBlocks(survival)
    this.net = survival.net ? new TakeBackNet(this) : null
    if (!this.net) TakeBackNet.forget()
    // (A friend's game never reads or writes their own city: `starter`.)
    Object.assign(this, loadCity(this.starter ? undefined : ''))
    this.jobs = [] // the power starting up (one), or one or two attacks
    this.ready = false
    this.boxes = new Map()
    this.lights = new Map()
    this.queue = []
    this.people = new Map()
    this.doomed = []
    this.party = 0
    this.here = null
    this._attackIn = ATTACK_FIRST_S
    this._payIn = PAY_S
    this._roamIn = 3
    this._spawnIn = 0
    this.build = new TakeBackBuild(this)
    this.city = new TakeBackCity(this)
    this.boss = new TakeBackBoss(this)
  }

  get B() {
    return this.s.B
  }

  get won() {
    return this.own.size
  }

  get allLit() {
    return this.won >= STREETS.length
  }

  get job() {
    return this.jobs[0] || null
  }

  jobAt(id) {
    return this.jobs.find((j) => j.id === id) || null
  }

  // Something's going on there: the power, an attack, or the boss.
  busy(id) {
    return !!this.jobAt(id) || (this.boss.on && this.boss.at === id)
  }

  // Someone else's game runs the city; mine follows it.
  get mirror() {
    return !!this.net?.mirror
  }

  // Is it my city (the one that's saved)?
  get starter() {
    return !this.net || this.net.starter
  }

  // How many are playing.
  get players() {
    return this.net?.count ?? 1
  }

  get mayStartCity() {
    return !this.mirror
  }

  // Something happened (only the game that runs the city says so).
  tell(kind, ...v) {
    this.show(kind, v)
    this.net?.event(kind, v)
  }

  name(id) {
    return t(`tbStreet_${id}`)
  }

  _save() {
    if (!this.starter) return
    try {
      localStorage.setItem(TB_KEY, JSON.stringify(keepUnknown(storedObject(localStorage.getItem(TB_KEY)), { own: [...this.own], paid: [...this.paid], done: this.done })))
    } catch { /* storage full */ }
  }

  // --- setting up: the boxes, and what lights up in each street ---

  _begin() {
    this.ready = true
    const bm = this.s.bm
    for (const q of STREETS) this.lights.set(q.id, [])
    const windows = new Map(STREETS.map((q) => [q.id, []]))
    const open = (x, y, z) => {
      for (let h = y; h < y + 14; h++) if (bm.getBlockAt(x, h, z)) return false
      return true
    }
    for (const b of bm._map3Base().map.blocks) {
      const lamp = b.type === 'redstonelamp'
      if (!lamp && !(b.y >= 0 && b.y <= 13 && /glass$/.test(b.type))) continue
      const id = streetAt(b.x, b.z)
      // (Broken or changed in the Map Editor: left alone.)
      if (!id || bm.getBlockAt(b.x, b.y, b.z) !== b.type) continue
      const c = { x: b.x, y: b.y, z: b.z, d: dist(b, BY_ID[id]), lamp }
      if (lamp) this.lights.get(id).push(c)
      else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oz]) => open(b.x + ox, b.y, b.z + oz))) windows.get(id).push(c)
    }
    for (const q of STREETS) {
      // Every few of them, not a solid wall of light: the same ones each time.
      const some = windows.get(q.id).filter((c) => Math.abs(Math.imul(c.x * 73 + c.y * 179 + c.z * 283, 2654435761) >> 8) % 5 < 3)
      some.sort((a, b) => a.d - b.d)
      const list = this.lights.get(q.id).concat(some.slice(0, WINDOWS)).sort((a, b) => a.d - b.d)
      this.lights.set(q.id, list)
      this._makeBox(q)
      this._light(q.id, this.own.has(q.id))
    }
    this._flushLights(Infinity)
    this.build.begin()
    this.city.dress()
    const s = this.s
    this.net?.hello()
    if (!this.starter) {
      if (!this.won) s._message(t('tbIntroHow'), 7, () => this.won > 0 || !!this.job)
    } else if (this.allLit) {
      s._message(t('tbIntroAll'), 6)
      if (this.boss.won) s._message(t(this.mayStartCity ? 'tbNextCity' : 'tbNextCityFriend'), 7, () => !this.allLit)
    } else if (this.won) s._message(t('tbIntroBack', { n: this.won, m: STREETS.length }), 6)
    else {
      s._message(t('tbIntro'), 6)
      s._message(t('tbIntroHow'), 7, () => this.won > 0 || !!this.job)
    }
    if (this.won && !this.build.count) s._message(t('tbBuildHint'), 7, () => this.build.count > 0)
    s._renderHud()
  }

  // A steel cabinet two blocks tall (a real block inside, so nobody walks
  // through it), a coloured lamp on top, its street's name and a tall beam.
  _makeBox(q) {
    const s = this.s
    const B = this.B
    // The pavement here (0), or on top of whatever was built on it.
    let y = 0
    while (y < 6 && s.bm.getBlockAt(q.x, y, q.z)) y++
    this.tb.put(q.x, y, q.z, 'iron')
    this.tb.put(q.x, y + 1, q.z, 'iron')
    const g = new THREE.Group()
    g.position.set((q.x + 0.5) * B, y * B, (q.z + 0.5) * B)
    boxIn(g, B, 1.06, 2.04, 1.06, 0x5c6670, 0, 1.02, 0)
    boxIn(g, B, 1.1, 0.22, 1.1, 0xf2c418, 0, 0.35, 0)
    boxIn(g, B, 0.7, 0.9, 1.12, 0x39424a, 0, 1.2, 0)
    boxIn(g, B, 1.12, 0.9, 0.7, 0x39424a, 0, 1.2, 0)
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5 * B, 0.3 * B, 0.5 * B), new THREE.MeshBasicMaterial({ color: RED }))
    lamp.position.y = 2.2 * B
    g.add(lamp)
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.4 * B, 0.4 * B, 46 * B, 10, 1, true), beamMaterial())
    beam.material.side = THREE.DoubleSide
    beam.position.y = 25 * B
    g.add(beam)
    // The ring to stay in while the power starts up.
    const ring = new THREE.Mesh(new THREE.RingGeometry((RING - 0.25) * B, RING * B, 64), new THREE.MeshBasicMaterial({ color: AMBER, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }))
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.06 * B
    ring.visible = false
    g.add(ring)
    const tag = nameTag(this.name(q.id), B)
    tag.position.y = 3 * B
    g.add(tag)
    s.bm.scene.add(g)
    this.boxes.set(q.id, { q, y, g, lamp, beam, ring })
    this._paint(q.id)
  }

  // Red: dark. Amber: starting up, or under attack. Green, no beam: yours.
  _paint(id) {
    const b = this.boxes.get(id)
    if (!b) return
    const job = this.jobAt(id)
    const busy = this.busy(id)
    const color = busy ? (job?.kind === 'wake' ? AMBER : RED) : this.own.has(id) ? GREEN : RED
    b.lamp.material.color.setHex(color)
    b.beam.material.color.setHex(color)
    b.beam.visible = busy || !this.own.has(id)
    b.ring.visible = job?.kind === 'wake'
    this._map = null
  }

  // --- lights ---

  // Puts a street's lights in line to change, nearest the box first.
  _light(id, on) {
    this.queue = this.queue.filter((c) => c.id !== id)
    for (const c of this.lights.get(id) || []) this.queue.push({ ...c, id, on })
  }

  // Each light redraws the chunks it shines on. All at once that froze the
  // picture (4 fps while a street lit up, 2026-12-25), so they go in the
  // world's own slow queue instead: a few ms a frame, nearest you first.
  _flushLights(n) {
    const bm = this.s.bm
    const ch = bm._chunks
    const before = new Set(ch?.dirty)
    for (let i = 0; i < n && this.queue.length; i++) {
      const c = this.queue.shift()
      const key = bm._key(c.x, c.y, c.z)
      // On: a lamp as it was, a window glowing. Off: the other way round.
      if (c.lamp === c.on) this.tb.back(key)
      else if (bm.getBlockAt(c.x, c.y, c.z)) this.tb.put(c.x, c.y, c.z, c.lamp ? LAMP_OFF : LIT[(c.x + c.y + c.z + 300) % LIT.length])
    }
    if (n === Infinity || !ch) return
    for (const key of [...ch.dirty]) {
      if (before.has(key)) continue
      ch.dirty.delete(key)
      ch.markLazy(key)
    }
  }

  // How gloomy it is where you are, 0-1 (Blackout.frame eases to it).
  gloom() {
    if (!this.ready || !this.here) return 0
    // (The boss is eating this street's light.)
    if (this.own.has(this.here)) return this.boss.part === 'eat' && this.boss.at === this.here ? GLOOM * this.boss.p : 0
    return GLOOM * (this.job?.kind === 'wake' && this.job.id === this.here ? 1 - this.job.p * 0.6 : 1)
  }

  // --- the players ---

  _players() {
    const s = this.s
    const list = s.dead || s.netDown ? [] : [s.bodyPos()]
    if (s.couch?.joined && s.couch.p2) list.push(s.couch.p2)
    if (this.net) list.push(...this.net.standing())
    return list
  }

  // In the city's own world, not on the Moon or far off in the wild.
  _around() {
    const s = this.s
    return this._players().some((p) => s._placeOf(p) === 'home' && Math.hypot(p.x, p.z) < 95)
  }

  boxNear(p, r = USE_R) {
    for (const b of this.boxes.values()) if (Math.hypot(p.x - b.q.x - 0.5, p.z - b.q.z - 0.5) < r && Math.abs(p.y - b.y) < 3) return b
    return null
  }

  // The Use key (BuildMode._tryUseFromCamera; Player 2: Y, with where they
  // are). -> true if ours.
  use(p2 = null) {
    const s = this.s
    if (!this.ready || s.dead || s.netDown) return false
    const p = p2 || s.bodyPos()
    const b = this.boxNear(p)
    if (!b) return this.build.use(p, !p2)
    const { id } = b.q
    if (this.boss.on) s._message(t('tbBossFirst'), 3)
    // (Only Player 1 starts a new city.)
    else if (this.allLit && !this.job && !p2) {
      if (this.boss.due) s._message(t('tbBossFirst'), 3)
      else if (this.mayStartCity) this.city.ask()
      else s._message(t('tbNextCityFriend'), 4)
    } else if (this.own.has(id)) s._message(t('tbBoxYours', { name: this.name(id) }), 3)
    else if (this.jobAt(id)) s._message(t('tbStay'), 3)
    else if (this.job) s._message(t('tbBusy', { name: this.name(this.job.id) }), 3)
    else if (this.mirror) this.net.act('wake', this.no(id))
    else this.wake(id)
    return true
  }

  // Its blocks stay put (BuildSurvival._protects).
  protects(x, y, z) {
    if (this.build.protects(x, y, z)) return true
    for (const b of this.boxes.values()) if (b.q.x === x && b.q.z === z && y >= b.y - 1 && y <= b.y + 1) return true
    return false
  }

  // --- turning the power on ---

  wake(id) {
    const q = BY_ID[id]
    if (!q || this.own.has(id) || this.job || this.boss.on) return false
    this.jobs = [{ kind: 'wake', id, p: 0, away: 0, boss: q.tough === 3 || this.city.extra > 0, alive: new Set() }]
    this._spawnIn = 1
    this._paint(id)
    this.tell('wake', this.no(id))
    this._bar()
    return true
  }

  _stepWake(dt) {
    const j = this.job
    const b = this.boxes.get(j.id)
    // (Not from inside the safe camp: Camp Road's box is close to it.)
    const near = this._players().some((p) => Math.hypot(p.x - b.q.x - 0.5, p.z - b.q.z - 0.5) < RING && !this.s.camp?.inside(p.x, p.z))
    j.at = this._atBox(b)
    j.near = near
    if (!near) j.p -= dt / WAKE_S / 1.5
    else if (j.at < JAM) j.p += dt / WAKE_S / (1 + j.at)
    if (j.p <= 0 && !near) {
      j.away += dt
      if (j.away > 4) {
        this.tell('off', this.no(j.id))
        this._endJob()
        return
      }
    } else j.away = 0
    j.p = Math.max(0, j.p)
    if (j.boss && j.p > 0.55) {
      j.boss = false
      if (this._spawn(b, true)) this.tell('giant')
    }
    // (The very first street stays gentle.)
    const cap = Math.min(10, (this.won ? 5 : 4) + BY_ID[j.id].tough + Math.floor(this.won / 3)) + this.city.crowd + this.friends
    this._spawnIn -= dt
    if (near && this._spawnIn <= 0 && j.alive.size < cap) {
      this._spawnIn = Math.max(1.5, 3 - 0.09 * this.won - 0.2 * BY_ID[j.id].tough) / (1 + 0.1 * this.city.crowd) / (1 + 0.15 * this.friends)
      this._spawn(b)
    }
    if (j.p >= 1) this._win(j.id)
  }

  // How many zombies are at a box. (They stand and thump it: target().)
  _atBox(b) {
    let n = 0
    for (const zb of this.s.zombies) {
      if (!(zb.health > 0) || !zb.tb || Math.hypot(zb.x - b.q.x - 0.5, zb.z - b.q.z - 0.5) > BOX_R || Math.abs(zb.y - b.y) > 2) continue
      n++
      zb.group.rotation.y = Math.atan2(b.q.x + 0.5 - zb.x, b.q.z + 0.5 - zb.z)
    }
    return n
  }

  _win(id) {
    const first = !this.paid.has(id)
    this.own.add(id)
    this.paid.add(id)
    this._save()
    this._light(id, true)
    // Whatever's left there bursts, one after another.
    this.doomed = [...(this.jobAt(id)?.alive || [])]
    this._endJob()
    this.tell('won', this.no(id), first ? 1 : 0)
    this.build.onWon(id)
    this._attackIn = Math.max(this._attackIn, 45)
    if (this.allLit) this._wholeCity(id)
    this.s._renderHud()
  }

  // Every street lit: the big party, its gems once, and here comes the boss.
  _wholeCity(id) {
    this.city.dress()
    this.boss.soon()
    this.tell('all', this.no(id), this.done ? 0 : this.city.gems(), this.boss.won ? 1 : 0)
    if (this.done) return
    this.done = true
    this._save()
  }

  // Lights that come on again by themselves, and what stood there (the boss
  // is beaten).
  lightAgain(ids, broke) {
    for (const id of ids) {
      this.own.add(id)
      this._light(id, true)
      this._paint(id)
    }
    for (const q of broke) q.broken = false
    for (const id of ids) this.build.onWon(id)
    this.build._save()
    this._save()
    this.city.dress()
    this._attackIn = ATTACK_GAP_S[1]
  }

  // A new city (TakeBackCity.start): every light out, every building broken.
  goDark() {
    this.own.clear()
    this.paid.clear()
    this.done = false
    this.party = 0
    this._save()
    this.build.breakAll()
    this.boss.newCity()
    for (const q of STREETS) {
      this._light(q.id, false)
      this._dropPeople(q.id)
      this._paint(q.id)
    }
    this.nearFirst()
    this._attackIn = ATTACK_FIRST_S
  }

  // The lights round you first, or it would be a while before you see it.
  nearFirst() {
    const me = this.s.bodyPos()
    this.queue.sort((a, b) => dist(a, me) - dist(b, me))
  }

  // Invite Friends in a game that began alone (ServerBrowser.makeGameJoinable).
  goOnline() {
    this.net = new TakeBackNet(this, true)
    this.net.synced = true
  }

  // --- attacks on a street of yours ---

  // One of yours next to a dark street (any, once the whole city is yours).
  // not: this one's taken already.
  _weakStreet(not = null) {
    const mine = STREETS.filter((q) => this.own.has(q.id) && q.id !== not)
    const dark = STREETS.filter((q) => !this.own.has(q.id))
    if (!mine.length) return null
    if (!dark.length) return mine[Math.floor(Math.random() * mine.length)].id
    const edge = mine.map((q) => [q.id, Math.min(...dark.map((o) => dist(o, q)))]).sort((a, b) => a[1] - b[1]).slice(0, 3)
    return edge[Math.floor(Math.random() * edge.length)][0]
  }

  attack(id = this._weakStreet(), other = this.city.two() ? this._weakStreet(id) : null) {
    if (!id || !this.own.has(id) || this.job || this.boss.on) return false
    const all = Math.min(36, Math.round((Math.min(24, 6 + 2 * this.won) + this.city.attackers) * (1 + 0.3 * this.friends)))
    const n = other ? Math.ceil(all * TWO_SHARE) : all
    this.jobs = [id, other].filter(Boolean).map((at) => ({ kind: 'attack', id: at, hp: BOX_HP, total: n, left: n, toSend: n, alone: 0, spawnIn: 0, alive: new Set() }))
    for (const j of this.jobs) {
      this._dropPeople(j.id)
      this._paint(j.id)
    }
    this.tell('atk', this.no(id), other ? this.no(other) : -1)
    this._bar()
    return true
  }

  _stepAttack(dt, j) {
    // Off on the Moon: it waits for you.
    if (!this._around()) return
    const b = this.boxes.get(j.id)
    j.near = this._players().some((p) => Math.hypot(p.x - b.q.x - 0.5, p.z - b.q.z - 0.5) < NEAR_R)
    j.at = this._atBox(b)
    j.hp -= (j.near ? j.at * CHEW_DPS : ALONE_DPS / this.build.holds(j.id)) * dt
    j.spawnIn -= dt
    if (j.near && j.toSend > 0 && j.spawnIn <= 0 && j.alive.size < 8 + this.friends) {
      j.spawnIn = 1.1 / (1 + 0.15 * this.friends)
      if (this._spawn(b, false, j)) j.toSend--
    }
    // You're somewhere else: its turrets take them down one by one.
    if (!j.near && (j.alone += this.build.guards(j.id) * dt) >= 1) {
      j.alone -= 1
      this._fallAlone(j)
    }
    if (j.hp <= 0) this._lose(j.id)
    else if (j.left <= 0) {
      this.tell('saved', this.no(j.id), j.near ? 1 : 0, this.won)
      this._endJob(j)
      this.s._renderHud()
    }
  }

  // One of them gone in a street you're not in.
  _fallAlone(j) {
    if (j.toSend > 0) {
      j.toSend--
      j.left--
      return
    }
    const [zb] = j.alive
    if (zb) this.s.damageZombie(zb, zb.health + 1)
  }

  _lose(id) {
    this._darken(id)
    // (The zombies there roam on: it's their street again.)
    this._endJob(this.jobAt(id))
    this.tell('lost', this.no(id))
    this.build.onLost(id)
    this.city.dress()
    this.s._renderHud()
  }

  _darken(id) {
    this.own.delete(id)
    this._save()
    this._light(id, false)
  }

  // The boss ate its light. -> what broke there.
  eatenUp(id) {
    this._darken(id)
    this._dropPeople(id)
    const broke = this.build.onLost(id, true)
    this.city.dress()
    this._paint(id)
    this.s._renderHud()
    return broke
  }

  _endJob(j = this.job) {
    for (const zb of j?.alive || []) zb.tb = null
    this.jobs = this.jobs.filter((x) => x !== j)
    this._attackIn = ATTACK_GAP_S[0] + Math.random() * (ATTACK_GAP_S[1] - ATTACK_GAP_S[0])
    if (j) this._paint(j.id)
    this._bar()
  }

  // --- what happened, on everyone's screen (tell) ---

  // How many friends are playing along: it's harder with each one.
  get friends() {
    return this.players - 1
  }

  no(id) {
    return STREETS.findIndex((q) => q.id === id)
  }

  // Where a prize falls: at the box, or at your feet if you're far off
  // (a friend on the other side of the city).
  _prizeAt(b) {
    const me = this.s.bodyPos()
    return Math.hypot(me.x - b.q.x, me.z - b.q.z) > FAR ? [me.x, me.y + 2, me.z] : [b.q.x + 0.5, b.y + 2.6, b.q.z + 0.5]
  }

  show(kind, v) {
    if (this.boss.show(kind, v)) return
    const s = this.s
    const b = this.boxes.get(STREETS[v[0]]?.id)
    const name = b ? this.name(b.q.id) : ''
    if (kind === 'giant') s._message(t('tbBoss'), 4)
    else if (kind === 'city') this.city.party()
    else if (kind === 'wipe') this.net?.wiped()
    else if (!b) return
    else if (kind === 'wake') {
      s._message(t('tbWake', { name }), 5)
      sfx('bell')
    } else if (kind === 'off') s._message(t('tbWakeOff', { name }), 4)
    else if (kind === 'won') {
      const at = [b.q.x + 0.5, b.y + 2.6, b.q.z + 0.5]
      // (Before the Jackpot, so the banner is the street's name.)
      s.lootFx?.moment(5, GOLD, t('tbWon', { name }), at)
      if (v[1]) s.zloot?.jackpot(...this._prizeAt(b))
      else s._earn(COINS_AGAIN, 'quests')
      s._message(t('tbWonMsg', { name, n: this.won, m: STREETS.length }), 6)
      s._bonusXp = (s._bonusXp || 0) + WIN_XP
      s._chestsUsed?.clear()
      s.couch?.gear?.chestsUsed?.clear()
      sfx('firework')
    } else if (kind === 'all') {
      this.party = 9
      s._message(t('tbAllWon'), 9)
      if (v[2]) s._message(t(this.mayStartCity ? 'tbNextCity' : 'tbNextCityFriend'), 7, () => !this.allLit)
      // (Ten of them at most to pick up, however many gems that is.)
      let left = v[1]
      const each = Math.max(2, Math.ceil(left / 10))
      for (; left > 0; left -= each) s.zloot?.spawn({ kind: 'gem', n: Math.min(each, left) }, ...this._prizeAt(b))
    } else if (kind === 'atk') {
      s._message(v[1] >= 0 ? t('tbTwo', { a: name, b: this.name(STREETS[v[1]].id) }) : t('tbAttack', { name }), 6)
      sfx('bloodMoon')
    } else if (kind === 'saved') {
      const before = s._coinsEarned
      s._earn((30 + 10 * v[2]) * (v[1] ? 1 : 0.5), 'quests')
      if (v[1]) s._bonusXp = (s._bonusXp || 0) + 15
      s._message(t(v[1] ? 'tbSaved' : 'tbHeld', { name, n: s._coinsEarned - before }), 5)
      sfx('diamondZombie')
      s._renderHud()
    } else if (kind === 'lost') {
      s._message(t('tbLost', { name }), 6)
      s._shake?.(3)
    }
  }

  // --- zombies ---

  // Somewhere they can walk to you from, at street level, out of sight if
  // there is such a place. ok(x, z): only cells it likes.
  _spot(ok) {
    const s = this.s
    const ps = this._players()
    const all = []
    for (const key of s._flow.keys()) {
      const [x, y, z] = s._cellOf(key)
      if (y < -1 || y > 2) continue
      const g = Math.min(...ps.map((p) => Math.hypot(p.x - x - 0.5, p.z - z - 0.5)))
      if (g < SPAWN_MIN || g > SPAWN_MAX || s.camp?.inside(x + 0.5, z + 0.5, 1) || !ok(x, z)) continue
      all.push([x, y, z])
    }
    if (!all.length) return null
    // A handful of tries beats checking every cell.
    for (let i = 0; i < 12; i++) {
      const c = all[Math.floor(Math.random() * all.length)]
      if (!inView(s, c[0] + 0.5, c[1], c[2] + 0.5)) return c
    }
    return all[Math.floor(Math.random() * all.length)]
  }

  // One zombie; the more streets you hold, the tougher.
  _make([x, y, z], tough, boss = false) {
    const s = this.s
    const special = !boss && this.won >= 2 && Math.random() < 0.1 + 0.015 * this.won
    const kind = special ? MONSTER_KIND_IDS[Math.floor(Math.random() * MONSTER_KIND_IDS.length)] : null
    const zb = s._extraZombie(x + 0.5, y, z + 0.5, kind)
    if (!zb) return null
    const k = (1 + 0.04 * this.won + 0.08 * (tough - 1)) * this.city.hp * (boss ? 5 : 1) * (1 + 0.12 * this.friends)
    zb.health *= k
    zb.maxHealth = zb.health
    zb.paceMult = (zb.paceMult || 1) * (1.05 + 0.03 * this.won) * this.city.pace
    zb.damageMult = (zb.damageMult || 1) * (1.2 + 0.08 * this.won) * this.city.dmg
    // It's their city, day and night: the sun doesn't burn them here.
    zb.noSun = true
    if (boss) {
      zb.damageMult *= 1.5
      zb.paceMult *= 0.85
    }
    return zb
  }

  // One for a job. Some go for the box, most for you.
  _spawn(b, boss = false, j = this.job) {
    if (this.s.zombies.length >= ALIVE_MAX) return false
    const c = this._spot((x, z) => Math.hypot(x - b.q.x, z - b.q.z) < SPAWN_MAX)
    const zb = c && this._make(c, b.q.tough, boss)
    if (!zb) return false
    zb.tb = j.id
    zb.tbBox = !boss && Math.random() < BOX_SHARE
    j.alive.add(zb)
    return true
  }

  // The ones that just roam the dark streets.
  _roam(dt) {
    this._roamIn -= dt
    if (this._roamIn > 0) return
    this._roamIn = 2.4
    const s = this.s
    const ps = this._players()
    if (!ps.length || !this._around() || ps.every((p) => s.camp?.inside(p.x, p.z))) return
    const dark = (!!this.here && !this.own.has(this.here)) || !!this.net?.standing().some((p) => {
      const id = streetAt(p.x, p.z)
      return !!id && !this.own.has(id)
    })
    const cap = this.job || this.boss.on ? 2 : dark ? 5 + Math.floor(this.won / 2) + this.friends : 2
    if (s.zombies.filter((zb) => !zb.tb).length >= cap) return
    const c = this._spot((x, z) => {
      const id = streetAt(x, z)
      return !!id && !this.own.has(id)
    })
    if (c) this._make(c, BY_ID[streetAt(c[0], c[2])].tough)
  }

  // Where a zombie of the job goes (BuildSurvival._updateWorld): straight at
  // the box once it's close, and it stands there thumping it. null = you.
  target(zb) {
    const j = zb.tb && zb.tbBox && this.jobAt(zb.tb)
    if (!j) return null
    const b = this.boxes.get(j.id)
    const d = Math.hypot(zb.x - b.q.x - 0.5, zb.z - b.q.z - 0.5)
    if (d > 8 || this._players().some((p) => Math.hypot(p.x - zb.x, p.z - zb.z) < 2.4)) return null
    if (d < BOX_R - 0.4) return { x: zb.x, y: zb.y, z: zb.z, idle: true }
    return { x: b.q.x + 0.5, y: b.y, z: b.q.z + 0.5, lure: true, idle: true }
  }

  // One is gone (SurvivalZombies._removeZombie).
  onGone(zb) {
    const j = this.jobAt(zb.tb)
    if (!j || !j.alive.delete(zb) || j.kind !== 'attack') return
    // Lost on the way (fell, left behind): another one comes instead.
    if (zb.lost) j.toSend++
    else j.left--
  }

  // --- the people who move back in ---

  _peopleStep(dt) {
    const s = this.s
    const me = s.bodyPos()
    for (const q of STREETS) {
      const list = this.people.get(q.id)
      const d = Math.hypot(me.x - q.x, me.z - q.z)
      if (list && (d > 60 || !this.own.has(q.id))) this._dropPeople(q.id)
      if (list || d > 45 || !this.own.has(q.id) || this.busy(q.id)) continue
      const b = this.boxes.get(q.id)
      const spots = [[2, 1], [-2, 1], [1, -2], [-1, -2], [2, -1], [-2, -1]].filter(([ox, oz]) => s._standable(q.x + ox, b.y, q.z + oz))
      this.people.set(q.id, spots.slice(0, PEOPLE).map(([ox, oz], i) => {
        const m = { limbs: null, wave: i * 2 }
        m.p = makePerson(s, { x: q.x + ox + 0.5, y: b.y, z: q.z + oz + 0.5 }, t('townSurvivor'), (body) => { m.limbs = body.limbPivots || null })
        return m
      }))
    }
    // They look at you, and wave when you walk up.
    for (const list of this.people.values()) {
      for (const m of list) {
        const near = Math.hypot(me.x - m.p.x, me.z - m.p.z)
        if (near < 14) m.p.group.rotation.y = Math.atan2(me.x - m.p.x, me.z - m.p.z)
        m.wave += dt * 7
        if (m.limbs?.armR) m.limbs.armR.rotation.x = near < 9 ? -2.6 + Math.sin(m.wave) * 0.35 : 0
      }
    }
  }

  _dropPeople(id) {
    for (const m of this.people.get(id) || []) disposePerson(m.p)
    this.people.delete(id)
  }

  // --- every frame (BuildSurvival.update) ---

  update(dt) {
    const s = this.s
    // (Online there's no dying, and a friend's game needs the city first.)
    if (this.net && s.active) this.net.update(dt)
    if (!s.active || s.dead || s._picking) return
    if (!this.ready) {
      if (this.mirror && !this.net.synced) return
      this._begin()
    }
    const me = s.bodyPos()
    const here = s._placeOf(me) === 'home' ? streetAt(me.x, me.z) : null
    if (here !== this.here) {
      this.here = here
      s._renderHud()
    }
    this._lightIn = (this._lightIn || 0) - dt
    if (this.queue.length && (this._lightIn <= 0 || !s.bm._chunks?.lazy.size)) {
      this._lightIn = LIGHTS_GAP_S
      this._flushLights(LIGHTS_AT_ONCE)
    }
    if (this.doomed.length && (this._doomIn = (this._doomIn || 0) - dt) <= 0) {
      this._doomIn = 0.14
      const zb = this.doomed.shift()
      if (zb.health > 0 && s.zombies.includes(zb)) s.damageZombie(zb, zb.health + 1)
    }
    if (!this.mirror) this._run(dt)
    this.boss.update(dt)
    this._peopleStep(dt)
    this.build.update(dt, me)
    this._perks(dt)
    this._party(dt, me)
    this._pill(me)
    this._bar()
    // The beam of the street in trouble pulses.
    for (const b of this.boxes.values()) if (this.busy(b.q.id)) b.beam.material.opacity = 0.45 + 0.3 * Math.sin(performance.now() / 160)
  }

  // The city itself: the jobs, the next attack, who roams the dark.
  _run(dt) {
    if (this.job?.kind === 'wake') this._stepWake(dt)
    else if (this.job) for (const j of [...this.jobs]) this._stepAttack(dt, j)
    else if (this.won >= KEEP && !this.boss.due && this._around()) {
      this._attackIn -= dt
      if (this._attackIn <= 0) this.attack()
    }
    this._roam(dt)
  }

  // Your lit streets heal you, and pay a little.
  _perks(dt) {
    const s = this.s
    if (this.here && this.own.has(this.here) && !this.busy(this.here) && !s.netDown && s.health < s.maxHealth) {
      s.health = Math.min(s.maxHealth, s.health + HEAL * dt)
    }
    if (!this.won) return
    this._payIn -= dt
    if (this._payIn > 0) return
    this._payIn = PAY_S
    const before = s._coinsEarned
    s._earn(PAY * this.won + this.build.marketPay(), 'other')
    s._message(t('tbPay', { n: s._coinsEarned - before }), 3)
    s._renderHud()
  }

  // Fireworks over your head for a while.
  _party(dt, me) {
    if (!(this.party > 0)) return
    this.party -= dt
    this._popIn = (this._popIn || 0) - dt
    if (this._popIn > 0) return
    this._popIn = 0.45
    const a = Math.random() * Math.PI * 2
    const r = 4 + Math.random() * 10
    this.s.lootFx?.burst([me.x + Math.cos(a) * r, me.y + 9 + Math.random() * 6, me.z + Math.sin(a) * r], 5, [GOLD, GREEN, 0x6ec6ff, 0xff7ad9][Math.floor(Math.random() * 4)])
    sfx('firework')
  }

  // --- what you see: the pill, the bar, the HUD line, the map ---

  _pill(me) {
    const b = this.boxNear(me)
    const next = this.allLit
    const show = b && (next ? this.mayStartCity && !this.boss.due : !this.own.has(b.q.id)) && !this.job && !this.boss.on && !this.build.open
    if (!show) {
      if (this._pillOn) hidePill('takeback')
      this._pillOn = false
      return
    }
    this._pillOn = true
    const k = this.s.bm.touch?.enabled ? t('townTap') : keyLabel(getKeyFor('use'))
    showPill('takeback', next ? t('tbUseCity', { k, n: this.city.n + 1 }) : t('tbUse', { k, name: this.name(b.q.id), stars: '★'.repeat(b.q.tough) }))
  }

  // A bar for each job: the second one (two attacks) sits under the first.
  _bar() {
    this._barEls ||= []
    const boss = this.boss.bar()
    const list = boss ? [boss] : this.jobs.map((j) => this._jobBar(j))
    list.forEach((x, i) => this._drawBar(x, this._barEls[i] ||= this._makeBar(i)))
    this._barEls.forEach((el, i) => { if (i >= list.length) el.style.display = 'none' })
    // (A phone on its side: the message line moves down for the second one.)
    document.body.classList.toggle('tb-two', list.length > 1)
    document.body.classList.toggle('tb-boss', !!boss)
  }

  _makeBar(i) {
    const el = document.createElement('div')
    el.id = i ? 'takeback-bar-2' : 'takeback-bar'
    el.className = 'gf-team-bar takeback-bar'
    el.innerHTML = '<b></b><i class="escort-track"><span></span></i><em class="escort-left"></em>'
    document.body.appendChild(el)
    return el
  }

  _jobBar(j) {
    const wake = j.kind === 'wake'
    const f = wake ? j.p : Math.max(0, j.hp / BOX_HP)
    return {
      name: t(wake ? 'tbBarWake' : 'tbBarAttack', { name: this.name(j.id) }),
      note: wake ? (j.near === false ? t('tbBarBack') : j.at ? t('tbBarBox') : `${Math.floor(j.p * 100)}%`) : t('tbBarLeft', { n: j.left }),
      f, low: wake ? !!j.at || j.near === false : f < 0.4,
    }
  }

  _drawBar(x, el) {
    const [name, track, note] = el.children
    const set = (e, text) => { if (e.textContent !== text) e.textContent = text }
    set(name, x.name)
    set(note, x.note)
    track.firstChild.style.width = `${(x.f * 100).toFixed(1)}%`
    el.classList.toggle('low', x.low)
    el.style.display = 'flex'
  }

  hudText() {
    const s = this.s
    const coins = t('campCoins', { n: money(s.bm.game?.settings, s.coins) })
    // (Touch: shorter, the buttons and the bars sit beside it.)
    if (s.bm.touch?.enabled) return `${this._cityText()}${this.city.extra ? `${this.won}/${STREETS.length}` : t('tbHud', { n: this.won, m: STREETS.length })} · ${coins}`
    const where = this.here ? ` · ${this.name(this.here)}` : ''
    return `${this._cityText()}${t('tbHud', { n: this.won, m: STREETS.length })}${where} · ${coins}`
  }

  // 'City 3 · ', from the second one on.
  _cityText() {
    return this.city.extra ? `${t('tbCity', { n: this.city.n })} · ` : ''
  }

  // You went down, alone (SurvivalDeath._die): the boss gets away.
  onDeath() {
    if (!this.net) this.boss.leave('down')
  }

  // The end card's words (SurvivalDeath._die).
  endText() {
    // (It got away while you were down.)
    const left = !this.boss.won && this.boss.left < 1 ? ` ${t('tbEndBoss', { n: Math.max(1, Math.round(this.boss.left * 100)) })}` : ''
    return { title: t('tbEndTitle'), text: this._cityText() + (this.won ? t('tbEndText', { n: this.won, m: STREETS.length }) : t('tbEndNone')) + left }
  }

  // Your streets warm, the dark ones dark, the one in trouble red, and every
  // box a dot (TryMap.js, minimap and big map).
  drawMap(ctx, ox, oz, k, s) {
    if (!this.ready) return
    if (!this._map) this._map = this._mapPicture()
    const smooth = ctx.imageSmoothingEnabled
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(this._map, (-64 - ox) * k, (-64 - oz) * k, 128 * k, 128 * k)
    ctx.imageSmoothingEnabled = smooth
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 180)
    for (const q of STREETS) {
      const busy = this.busy(q.id)
      ctx.beginPath()
      ctx.arc((q.x + 0.5 - ox) * k, (q.z + 0.5 - oz) * k, Math.max(2.5, s / 80, Math.min(k * 2.6, s / 50)) * (busy ? 1 + pulse * 0.6 : 1), 0, Math.PI * 2)
      ctx.fillStyle = busy ? '#ffb020' : this.own.has(q.id) ? '#6dff8a' : '#ff3b30'
      ctx.strokeStyle = '#10151a'
      ctx.lineWidth = Math.max(1, s / 160)
      ctx.fill()
      ctx.stroke()
    }
    this.build.drawMap(ctx, ox, oz, k, s)
    this.boss.drawMap(ctx, ox, oz, k, s)
  }

  _mapPicture() {
    if (!this._cells) {
      this._cells = new Uint8Array(128 * 128)
      for (let z = 0; z < 128; z++) for (let x = 0; x < 128; x++) {
        const id = streetAt(x - 64, z - 64)
        this._cells[z * 128 + x] = id ? STREETS.indexOf(BY_ID[id]) + 1 : 0
      }
    }
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 128
    const ctx = c.getContext('2d')
    const img = ctx.createImageData(128, 128)
    const looks = STREETS.map((q) => (this.jobAt(q.id)?.kind === 'attack' ? [255, 50, 40, 120] : this.own.has(q.id) ? [255, 200, 70, 70] : [10, 8, 30, 135]))
    this._cells.forEach((n, i) => {
      if (!n) return
      // A thin line between two streets.
      const edge = (i % 128 < 127 && this._cells[i + 1] !== n) || (i + 128 < this._cells.length && this._cells[i + 128] !== n)
      img.data.set(edge ? [255, 255, 255, 110] : looks[n - 1], i * 4)
    })
    ctx.putImageData(img, 0, 0)
    return c
  }

  // --- clean-up ---

  dispose() {
    this.boss.dispose()
    this.net?.dispose()
    this.jobs = []
    this.doomed = []
    this.queue = []
    for (const id of [...this.people.keys()]) this._dropPeople(id)
    for (const b of this.boxes.values()) disposeGroup(b.g)
    this.boxes.clear()
    this.build.dispose()
    this.city.dispose()
    this.tb.restore()
    for (const el of this._barEls || []) el.remove()
    this._barEls = null
    document.body.classList.remove('tb-two', 'tb-boss')
    if (this._pillOn) hidePill('takeback')
    this._pillOn = false
    this.ready = false
  }
}
