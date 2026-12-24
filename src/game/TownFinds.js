// Hidden things in Goldmouth's company town (2026-12-23, Chapter 3 Missions
// 3 and 4; the owner played the story: "not enough to find"). Nobody has to
// find any of them.
//
//   - Gold swans (somebody folds everything into swans there): walk into
//     one, it bursts into coins. All of a mission's: a shower of gems.
//   - Strongboxes: the Use key. Coins, and a power-up, gems or bullets.
// (Online whoever runs the story sees who found what, everyone gets it.)
//
// `townMemory` keeps what's been found or opened when you're knocked out
// and start again at the same part (GoldFog is made new then), so nothing
// has to be searched, or can be paid out, twice.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import * as coop from './GoldFogCoop.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { TOWN_Z, UPSTAIRS, ROOF, MAZE_MID, house, at } from './CompanyTown.js'

const Y = STORY_Y
const S = TOWN_Z
const SWAN_R = 1.5
const SWAN_COINS = 15
const ALL_GEMS = 12
export const BOX_R = 2
const BOX_COINS = 25
const BOX_GEMS = 4
const PILL_S = 3.5

// [x, z, feet height].
export const STREET_FINDS = {
  swans: [
    at(house(0, false), 6.5, 15.5), at(house(1, true), 21.5, 6.5, UPSTAIRS), at(house(1, false), 22.5, 15.5), at(house(2, true), 4.5, 14.5, UPSTAIRS), at(house(4, false), 21.5, 14.5, UPSTAIRS),
    [-50.5, S - 41.5, 1], [-14.5, S - 52.5, 1], [38.5, S - 53.5, 1], [70.5, S - 48.5, 1], [-60.5, S + 49.5, 2], [-13.5, S + 55.5, 1], [38.5, S + 43.5, 1],
  ],
  boxes: [[-97.5, S - 41.5, 1], [3.5, S - 46.5, 1], [95.5, S - 44.5, 1], [MAZE_MID[0], MAZE_MID[1], 1], [-107.5, S + 50.5, 1], at(house(4, true), 5.5, 14.5, UPSTAIRS)],
}
const roof = (i, north, u, v) => at(house(i, north), u, v, ROOF)
export const PAYDAY_FINDS = {
  swans: [roof(4, true, 4.5, 2.5), roof(2, true, 18.5, 17.5), roof(1, true, 5.5, 17.5), roof(0, true, 23.5, 2.5), roof(0, false, 5.5, 17.5), roof(1, false, 23.5, 17.5), roof(3, false, 5.5, 2.5), roof(4, false, 18.5, 17.5)],
  boxes: [roof(3, true, 23.5, 17.5), roof(1, true, 23.5, 2.5), roof(0, false, 18.5, 2.5), roof(2, false, 5.5, 17.5), roof(4, false, 5.5, 17.5)],
}

let memory = null
// What's been found this time through a mission (fresh: a new go at it).
export function townMemory(mission, fresh) {
  if (fresh || memory?.mission !== mission) memory = { mission, swans: new Set(), boxes: new Set(), cabinets: new Set(), last: null }
  return memory
}

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class TownFinds {
  constructor(line, { swans, boxes }, mem) {
    this.L = line
    this.F = line.F
    this.mem = mem
    this._pill = 0
    this._t = 0
    const B = this.F.B
    const gold = new THREE.MeshBasicMaterial({ color: 0xffd23a })
    const dark = new THREE.MeshBasicMaterial({ color: 0x8a5a14 })
    const iron = new THREE.MeshBasicMaterial({ color: 0x59616b })
    const put = (g, [x, z, dy], name) => {
      g.position.set(x * B, (Y + dy) * B, z * B)
      return line._add(g, name)
    }
    this.swans = swans.map((p, i) => {
      const g = new THREE.Group()
      const box = (...a) => line._box(g, ...a)
      box(0.34, 0.2, 0.55, gold, 0, 0.22, 0)
      box(0.1, 0.42, 0.1, gold, 0, 0.46, 0.24)
      box(0.13, 0.13, 0.2, gold, 0, 0.7, 0.29)
      box(0.06, 0.05, 0.12, dark, 0, 0.69, 0.44)
      for (const s of [-1, 1]) box(0.08, 0.24, 0.4, gold, s * 0.2, 0.32, -0.06)
      return { p, i, g: put(g, p, 'gf-swan'), got: mem.swans.has(i) }
    })
    this.boxes = boxes.map((p, i) => {
      const g = new THREE.Group()
      line._box(g, 1, 0.62, 0.7, iron, 0, 0.31, 0)
      const lid = line._box(g, 1.04, 0.16, 0.74, gold, 0, 0.7, 0)
      line._box(g, 0.2, 0.24, 0.06, gold, 0, 0.42, 0.37)
      const o = { p, i, lid, g: put(g, p, 'gf-strongbox'), open: false }
      if (mem.boxes.has(i)) this._lift(o)
      return o
    })
    for (const o of this.swans) o.g.visible = !o.got
  }

  // ---- Online: what's found and open, as text ----

  net() {
    return [this.swans.map((o) => (o.got ? 1 : 0)).join(''), this.boxes.map((o) => (o.open ? 1 : 0)).join('')]
  }

  follow([swans, boxes]) {
    this.swans.forEach((o, i) => {
      if (o.got || String(swans)[i] !== '1') return
      this._take(o)
    })
    this.boxes.forEach((o, i) => {
      if (o.open || String(boxes)[i] !== '1') return
      this._lift(o)
      this.mem.boxes.add(o.i)
      play('creak')
    })
  }

  _near(p, [x, z, dy], r) {
    return Math.hypot(p.x - x, p.z - z) < r && Math.abs(p.y - Y - dy) < 1.6
  }

  _lift(o) {
    o.open = true
    o.lid.rotation.x = -1.1
    o.lid.position.y += 0.3 * this.F.B
    o.lid.position.z -= 0.35 * this.F.B
  }

  get found() {
    return this.swans.filter((o) => o.got).length
  }

  // A closed strongbox this player could open.
  boxBy(p) {
    return this.boxes.find((o) => !o.open && this._near(p, o.p, BOX_R)) || null
  }

  // The Use key. -> true if it opened one.
  use(p) {
    const o = this.boxBy(p)
    if (!o) return false
    this._lift(o)
    this.mem.boxes.add(o.i)
    const [x, z, dy] = o.p
    const L = this.F.loot
    L.spawn({ kind: 'coins', n: BOX_COINS }, x, Y + dy + 1.2, z)
    if (o.i % 3 === 0) L.spawnPower(x, Y + dy + 1.2, z)
    else if (o.i % 3 === 1) L.spawn({ kind: 'gem', n: BOX_GEMS }, x, Y + dy + 1.2, z)
    else L.spawn({ kind: 'ammo', n: 90 }, x, Y + dy + 1.2, z)
    this.F.s._shake?.(3)
    play('creak')
    play('firework')
    return true
  }

  update(dt) {
    this._t += dt
    if (this._pill > 0 && (this._pill -= dt) <= 0) hidePill('gfswans')
    const ups = coop.standing(this.F)
    for (const o of this.swans) {
      if (o.got) continue
      o.g.rotation.y = this._t * 1.5 + o.i
      if (this.L.mirror || !ups.some((p) => this._near(p, o.p, SWAN_R))) continue
      this._take(o)
      const [x, z, dy] = o.p
      this.F.loot.spawn({ kind: 'coins', n: SWAN_COINS }, x, Y + dy + 1, z)
      if (this.found === this.swans.length) for (let k = 0; k < ALL_GEMS / 2; k++) this.F.loot.spawn({ kind: 'gem', n: 2 }, x + Math.cos(k) * 0.8, Y + dy + 1.4, z + Math.sin(k) * 0.8)
    }
  }

  // One swan found.
  _take(o) {
    o.got = true
    o.g.visible = false
    this.mem.swans.add(o.i)
    const n = this.found
    const all = n === this.swans.length
    showPill('gfswans', t('gfSwans', { n, max: this.swans.length }))
    this._pill = PILL_S
    if (all) this.F._radio(t('gfRI3SwansAll'))
    else this.L._tell('swan', 'gfRI3Swan', true)
    play(all ? 'firework' : 'chime')
  }

  dispose() {
    hidePill('gfswans')
  }
}
