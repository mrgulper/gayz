// The story's extras (2026-12-23, "bigger for more fun"): things off the
// main way nobody has to find, for any story place.
//
//   coins  - lucky coins: walk into one. All of a mission's: a gem shower.
//   boxes  - strongboxes: walk up to one and it springs open (no key, so
//            it's the same on a phone).
//   ambush - [x, z, how close, how many, feet height]: zombies climb out
//            of the ground.
//   mini   - a big golden one that wakes when you come close; lots of loot.
//
// Coins and boxes can be in another zone than the one it starts in: [x, z,
// feet height, zone] (the train ride's).
//
// None of these zombies count for the mission's own steps (`gfSide`).
// `memory` keeps what's been found when you retry, so nothing pays twice.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { zombieHealth } from './BuildSurvival.js'
import * as coop from './GoldFogCoop.js'
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
// Guesses, all of them.
const COIN_R = 1.5
const COIN_PAY = 12
const BOX_R = 1.9
const BOX_PAY = 25
const ALL_GEMS = 12
const MINI_R = 10
const MINI_HP = 9
const MINI_SIZE = 1.5
const MINI_BITE = 1.6
const MAX_ABOUT = 12 // no ambush with this many zombies about already
const PILL_S = 3.5

let memory = null
export const forgetExtras = () => { memory = null }

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class StoryExtras {
  constructor(fog, { coins = [], boxes = [], ambush = [], mini = [] }) {
    this.F = fog
    this.zone = fog.zone
    if (memory?.mission !== fog.mission) memory = { mission: fog.mission, coins: new Set(), boxes: new Set(), mini: new Set() }
    this.mem = memory
    this.group = new THREE.Group()
    this.group.name = 'gf-extras'
    fog._group.add(this.group)
    this._t = 0
    this._pill = 0
    const B = fog.B
    const gold = new THREE.MeshBasicMaterial({ color: 0xffd23a })
    const dark = new THREE.MeshBasicMaterial({ color: 0xb07a14 })
    const iron = new THREE.MeshBasicMaterial({ color: 0x59616b })
    this.mats = [gold, dark, iron]
    const disc = new THREE.CylinderGeometry(0.36 * B, 0.36 * B, 0.1 * B, 16).rotateX(Math.PI / 2)
    const mark = new THREE.BoxGeometry(0.12 * B, 0.36 * B, 0.13 * B)
    const body = new THREE.BoxGeometry(B, 0.62 * B, 0.7 * B)
    const top = new THREE.BoxGeometry(1.04 * B, 0.16 * B, 0.74 * B)
    this.geos = [disc, mark, body, top]
    this.places = {}
    const at = ([x, z, dy, zone = this.zone], up) => {
      const g = new THREE.Group()
      g.position.set(x * B, (Y + dy + up) * B, z * B)
      if (!this.places[zone]) this.group.add(this.places[zone] = new THREE.Group())
      this.places[zone].add(g)
      return g
    }
    this.coins = coins.map((p, i) => {
      const g = at(p, 0.8)
      g.add(new THREE.Mesh(disc, gold), new THREE.Mesh(mark, dark))
      g.visible = !this.mem.coins.has(i)
      return { p, i, g }
    })
    this.boxes = boxes.map((p, i) => {
      const g = at(p, 0)
      const low = new THREE.Mesh(body, iron)
      low.position.y = 0.31 * B
      const lid = new THREE.Mesh(top, gold)
      lid.position.y = 0.7 * B
      g.add(low, lid)
      const o = { p, i, lid, open: false }
      if (this.mem.boxes.has(i)) this._lift(o)
      return o
    })
    this.traps = ambush.map(([x, z, r, n, dy = 1]) => ({ x, z, r, n, dy, done: false }))
    this.minis = mini.map((p, i) => ({ p, i, zb: null, done: this.mem.mini.has(i) }))
  }

  _near(p, [x, z, dy, zone = this.zone], r) {
    return zone === this.F.zone && Math.hypot(p.x - x, p.z - z) < r && Math.abs(p.y - Y - dy) < 1.7
  }

  _lift(o) {
    o.open = true
    o.lid.rotation.x = -1.1
    o.lid.position.y += 0.3 * this.F.B
    o.lid.position.z -= 0.35 * this.F.B
  }

  _coin(o) {
    const loot = this.F.loot
    o.g.visible = false
    this.mem.coins.add(o.i)
    const [x, z, dy] = o.p
    const n = this.mem.coins.size
    const all = n === this.coins.length
    loot?.spawn({ kind: 'coins', n: COIN_PAY }, x, Y + dy + 1, z)
    if (all) {
      for (let k = 0; k < ALL_GEMS / 2; k++) loot?.spawn({ kind: 'gem', n: 2 }, x + Math.cos(k) * 0.7, Y + dy + 1.4, z + Math.sin(k) * 0.7)
      this.F._radio(t('gfRLuckyAll'))
    }
    showPill('gflucky', t('gfLucky', { n, max: this.coins.length }))
    this._pill = PILL_S
    play(all ? 'firework' : 'chime')
  }

  _box(o) {
    const loot = this.F.loot
    this._lift(o)
    this.mem.boxes.add(o.i)
    const [x, z, dy] = o.p
    const y = Y + dy + 1.2
    loot?.spawn({ kind: 'coins', n: BOX_PAY }, x, y, z)
    if (o.i % 3 === 0) loot?.spawnPower?.(x, y, z)
    else if (o.i % 3 === 1) loot?.spawn({ kind: 'gem', n: 4 }, x, y, z)
    else loot?.spawn({ kind: 'ammo', n: 90 }, x, y, z)
    this.F.s._shake?.(2)
    play('creak')
  }

  // One extra zombie: up out of the ground, not one of the mission's.
  _side(x, z, dy) {
    const F = this.F
    const zb = F._spawnOne({ p: [x - 0.5, z - 0.5, dy], item: null, buddy: true, twin: true })
    if (!zb) return
    F._list = F._list.filter((o) => o !== zb)
    Object.assign(zb, { gfSide: true, gfFirst: false, gfPre: false, gfStorm: false, gfRide: false, gfCoins: 4 })
    F.breakout.rise(zb)
  }

  _spring(o) {
    o.done = true
    const bm = this.F.s.bm
    let left = o.n
    for (let k = 0; k < 12 && left; k++) {
      const a = (k / 12) * Math.PI * 2 + (k % 2) * 0.4
      const x = Math.floor(o.x + Math.cos(a) * (3 + (k % 3))) + 0.5
      const z = Math.floor(o.z + Math.sin(a) * (3 + (k % 3))) + 0.5
      const free = (y) => !bm.getBlockAt(Math.floor(x), Y + o.dy + y, Math.floor(z))
      if (!free(0) || !free(1) || free(-1)) continue
      if (coop.standing(this.F).some((p) => Math.hypot(p.x - x, p.z - z) < 2)) continue
      this._side(x, z, o.dy)
      left--
    }
    this.F._radio(t('gfRAmbush'))
    this.F.s._shake?.(4)
    play('warn')
  }

  _wake(o) {
    const F = this.F
    const s = F.s
    const [x, z, dy] = o.p
    const zb = s._makeZombie(++s._zid, x, Y + dy, z, zombieHealth(1) * MINI_HP * F.tough.hp, false, null, { shine: 'gold', size: MINI_SIZE })
    if (!zb) return
    Object.assign(zb, { extra: true, noSun: true, gfStory: true, gfSide: true, gfMini: o })
    zb.damageMult = (zb.damageMult || 1) * MINI_BITE * F.tough.bite
    o.zb = zb
    F.breakout.rise(zb)
    F._radio(t('gfRMini'))
    s._shake?.(7)
    play('goldZombie')
  }

  // A mini-boss down (GoldFog.onKill).
  down(zb, [x, y, z]) {
    const o = zb.gfMini
    if (o.done) return
    o.done = true
    this.mem.mini.add(o.i)
    const loot = this.F.loot
    for (let k = 0; k < 4; k++) loot?.spawn({ kind: 'coins', n: 15 }, x, y, z)
    for (let k = 0; k < 3; k++) loot?.spawn({ kind: 'gem', n: 2 }, x, y, z)
    loot?.spawnPower?.(x, y, z)
    this.F._radio(t('gfRMiniDown'))
    play('firework')
  }

  // Online (GoldFogNet.js): what's been found, '0110|01' (coins, boxes), and
  // the same on everyone else's screen.
  found() {
    return `${this.coins.map((o) => (o.g.visible ? 0 : 1)).join('')}|${this.boxes.map((o) => (o.open ? 1 : 0)).join('')}`
  }

  follow(text) {
    const [coins = '', boxes = ''] = text.split('|')
    for (const o of this.coins) if (coins[o.i] === '1' && o.g.visible) this._coin(o)
    for (const o of this.boxes) if (boxes[o.i] === '1' && !o.open) this._box(o)
  }

  big(zb) {
    zb.size = MINI_SIZE
    zb.group.scale.setScalar(MINI_SIZE)
  }

  // on: the game's running, nobody's talking.
  update(dt, on) {
    const F = this.F
    this._t += dt
    if (this._pill > 0 && (this._pill -= dt) <= 0) hidePill('gflucky')
    for (const zone in this.places) this.places[zone].visible = F.zone === zone
    if (!on) return
    for (const o of this.coins) o.g.rotation.y = this._t * 2 + o.i
    if (F.online?.mirror) return
    const ups = coop.standing(F)
    for (const o of this.coins) if (o.g.visible && ups.some((p) => this._near(p, o.p, COIN_R))) this._coin(o)
    for (const o of this.boxes) if (!o.open && ups.some((p) => this._near(p, o.p, BOX_R))) this._box(o)
    for (const o of this.minis) if (!o.done && !o.zb && ups.some((p) => this._near(p, o.p, MINI_R))) this._wake(o)
    if (F.s.zombies.length >= MAX_ABOUT) return
    for (const o of this.traps) if (!o.done && ups.some((p) => this._near(p, [o.x, o.z, o.dy], o.r))) this._spring(o)
  }

  dispose() {
    hidePill('gflucky')
    const s = this.F.s
    for (const zb of s.zombies.filter((o) => o.gfSide)) s._removeZombie(zb)
    s.zombies = s.zombies.filter((o) => !o.gfSide)
    this.group.removeFromParent()
    for (const o of [...this.geos, ...this.mats]) o.dispose()
  }
}
