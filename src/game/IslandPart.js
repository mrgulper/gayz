// The Gold Fog, Chapter 3 (2026-12-23): what every place on Goldmouth
// Island shares (the places in IslandMap.js). Nana comes in
// person and Victor's there, the gem powers (GemPowers.js), and little
// helpers for boxes and moving people about. One of these is GoldFog's
// `F.line` for a mission.
import * as THREE from 'three'
import { NPC_SKINS } from './BuildCamp.js'
import { t } from './i18n.js'
import * as coop from './GoldFogCoop.js'
import { GemPowers } from './GemPowers.js'
import { movePlayer } from './GoldFogTeam.js'
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
// The Heart Gems as they lie on the ground: blue, green, red, white.
const GEMS = [[0x3aa8ff, 'gf-blue-gem'], [0x3aff8a, 'gf-green-gem'], [0xff4a3a, 'gf-red-gem'], [0xf4fbff, 'gf-white-gem']]

// How close p was to something that went from (x0, z0) to (x1, z1).
export function passed(p, x0, z0, x1, z1) {
  const dx = x1 - x0
  const dz = z1 - z0
  const k = Math.max(0, Math.min(1, ((p.x - x0) * dx + (p.z - z0) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x0 + dx * k - p.x, z0 + dz * k - p.z)
}

export class IslandPart {
  constructor(fog) {
    this.F = fog
    this.mission = fog.mission
    this.magnetR = 0 // (the Loot Magnet stayed on the train)
    this.hush = false
    this._meshes = []
    this._said = {}
    this.gems = new GemPowers(fog)
    // Nana comes in person this time (back to her radio after).
    const nana = fog.nana
    this._nanaWas = nana && { p: nana.position.clone(), r: nana.rotation.y }
    this.vic = null
  }

  _victor(at) {
    return this.F._person(at, 'gfVictor', NPC_SKINS.trader, [
      [0.58, 0.62, 0.34, 0x2a2f45, 0, 1.12, 0],
      [0.1, 0.4, 0.04, 0xffd84a, 0, 1.2, 0.18],
    ], (o) => this.vic === o)
  }

  // (dy: their feet's height above STORY_Y, on a floor higher up.)
  _moveNana([x, z, dy = 1], heading) {
    const n = this.F.nana
    if (!n) return
    n.position.set(x * this.F.B, (Y + dy) * this.F.B, z * this.F.B)
    n.rotation.y = heading
  }

  _move(p, [x, z, dy = 1], heading) {
    if (!p) return
    p.x = x
    p.z = z
    p.g.position.set(x * this.F.B, (Y + dy) * this.F.B, z * this.F.B)
    p.g.rotation.y = heading
  }

  _add(g, name) {
    if (name) g.name = name
    this.F._group.add(g)
    this._meshes.push(g)
    return g
  }

  _box(parent, w, h, d, m, x, y, z) {
    const B = this.F.B
    const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
    o.position.set(x * B, y * B, z * B)
    parent.add(o)
    return o
  }

  // A flat gold ring on the ground: stand here (r blocks wide).
  _ring([x, z], r) {
    const B = this.F.B
    const m = new THREE.Mesh(new THREE.RingGeometry((r - 0.2) * B, r * B, 40), new THREE.MeshBasicMaterial({ color: 0xffe9a0, fog: false, side: THREE.DoubleSide, transparent: true, opacity: 0.7, depthWrite: false }))
    m.rotation.x = -Math.PI / 2
    m.position.set(x * B, (Y + 1.04) * B, z * B)
    return this._add(m)
  }

  // The players who are up, and how to hurt each. (Online a friend's own
  // game does that, for its own player: use mine() to hurt.)
  players() {
    const s = this.F.s
    const c = s.couch
    const on = this.F.online
    return coop.standing(this.F).map((p) => (on && !on.isMe(p)
      ? { p, p2: false, hurt: () => {} }
      : c?.p2 && p === c.p2
        ? { p, p2: true, hurt: (n) => c.hurtP2(n) }
        : { p, p2: false, hurt: (n) => s._hurtPlayer(n, null, 'boss') }))
  }

  // The ones playing on this screen.
  mine() {
    const on = this.F.online
    return on ? this.players().filter((o) => on.isMe(o.p)) : this.players()
  }

  // Nobody's left behind: the ones playing on this screen (knocked down
  // too) who are where `test` says go to at(i, j, p), a spot each.
  _bring(test, at) {
    const on = this.F.online
    this.everyone().forEach(({ p }, k) => {
      const i = on ? on.place : k
      if (test(p)) movePlayer(this.F, p, at(i % 4, Math.floor(i / 4) % 2, p))
    })
  }

  // The ones playing on this screen, the knocked down too (nothing more
  // hurts those).
  everyone() {
    const s = this.F.s
    if (s.dead) return []
    const up = this.mine()
    const c = s.couch
    return [s.bodyPos(), c?.active && c.joined ? c.p2 : null].filter(Boolean)
      .map((p) => up.find((o) => o.p === p) || { p, p2: p === c?.p2, down: true, hurt: () => {} })
  }

  // Is one of them where `test` says (what the Use key would do)?
  _here(test) {
    return this.mine().some((o) => test(o.p))
  }

  // ---- Online (GoldFogNet.js) ----

  get mirror() {
    return !!this.F.online?.mirror
  }

  // Said on everyone's radio.
  _cast(key) {
    this.F._radio(t(key))
    this.F.online?.event(key)
  }

  // From the host's game: its radio (1: said once a mission), a gem's look.
  on(kind, v) {
    if (!kind.startsWith('gf')) return this.gems.show(kind, v)
    if (v[0] && this._said[kind]) return true
    if (v[0]) this._said[kind] = true
    this.F._radio(t(kind))
    return true
  }

  // A friend used a gem.
  act(kind, nums, who) {
    this.gems.act(kind, who)
  }

  // Pressed Use while following the host: only what's mine, so far.
  ask(p) {
    return this.gems.use(p)
  }

  // A step's done, in the host's game.
  leave(st) {
    if (st.do === 'boss') this.F._fight?.over?.()
    if (st.do === 'pickup') this.gotGem?.()
  }

  // A Heart Gem the host's game dropped.
  item(i, [x, y, z]) {
    if (GEMS[i]) this.dropGem([x, y - 0.5, z], ...GEMS[i])
  }

  // Someone up at p is standing on the street within r of [x, z].
  _by(p, [x, z], r) {
    return Math.hypot(p.x - x, p.z - z) < r && Math.abs(p.y - (Y + 1)) < 2
  }

  // Super Jump is no way out: everyone's held between these walls.
  _hold(x0, x1, z0, z1) {
    const s = this.F.s
    for (const p of this.F.online ? (s.dead ? [] : [s.bodyPos()]) : coop.standing(this.F)) {
      if (p.y < Y - 4 || (p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1)) continue
      movePlayer(this.F, p, [Math.max(x0, Math.min(x1, p.x)), Math.max(z0, Math.min(z1, p.z)), Math.max(1, p.y - Y)])
    }
  }

  // This step's zombies hurry and bite harder (each one once).
  _hurry(pace, bite) {
    for (const zb of this.F._list) {
      if (zb.gfHurry) continue
      zb.gfHurry = true
      zb.paceMult *= pace
      zb.damageMult *= bite
    }
  }

  // Never stuck with an empty gun: a box of bullets when you're nearly out.
  _feedAmmo() {
    const s = this.F.s
    if (s.dead || !s.zloot?._lowAmmo()) return
    const p = s.bodyPos()
    s.zloot.spawn({ kind: 'ammo', n: 60 }, p.x + 1, p.y + 2, p.z)
  }

  // Said once a mission (mine: only here, not on the friends' radios).
  _tell(what, key, mine = false) {
    if (this._said[what] || this._said[key]) return
    this._said[what] = this._said[key] = true
    this.F._radio(t(key))
    if (!mine) this.F.online?.event(key, 1)
  }

  // A stolen Heart Gem, where the zombie that swallowed it fell.
  dropGem([x, y, z], color = GEMS[0][0], name = GEMS[0][1]) {
    const F = this.F
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.45 * F.B), new THREE.MeshBasicMaterial({ color, fog: false }))
    m.scale.y = 1.3
    m.name = name
    F._group.add(m)
    F._battery.push({ m, x, y: y + 0.5, z, age: 0, map: true, own: GEMS.findIndex((g) => g[1] === name) })
  }

  dispose() {
    this.gems.dispose()
    this.F._dropPerson(this.vic)
    this.vic = null
    if (this._nanaWas && this.F.nana) {
      this.F.nana.position.copy(this._nanaWas.p)
      this.F.nana.rotation.y = this._nanaWas.r
    }
    for (const g of this._meshes) this.F._dropMesh(g)
    this._meshes = []
  }
}
