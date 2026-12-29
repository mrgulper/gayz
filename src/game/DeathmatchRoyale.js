// Zombie Battle Royale (2026-12-02, idea 8 of the second 12-02 list). A
// Deathmatch mode (free for all), built on Infected (DeathmatchModesMore.js).
// The list gave only the name; "don't ask me to choose", so every choice
// here is mine:
//
// - Everyone starts human with only a knife. BR_CRATES loot crates sit on
//   walkable floor round the map (new spots every round); walk into one
//   for a random gun from BR_GUNS (it replaces what you hold - no Switch
//   Weapon in this mode). Crates don't come back until the next round.
// - The zombie fog: after BR_FOG_WAIT seconds a green wall closes in on a
//   spot near the middle, down to BR_FOG_MIN blocks round, in BR_FOG_CLOSE
//   seconds (sooner in a short round). Humans outside it lose BR_FOG_DPS
//   health a second. Zombies don't mind it.
// - One life as a human: die in any way (shot, bitten, the fog, the void)
//   and you rise as a zombie - knife only, faster and tougher, like
//   Infected - and hunt the humans that are left. Zombies come back as
//   zombies. Zombies only fight humans; humans fight everyone.
// - The last human standing wins. Time up: the humans still standing
//   (most kills of them). Nobody human left: the one who lasted longest.
// - Joining after BR_JOIN_S seconds: you come in as a zombie.
//
// Where the round runs: crates, who took what (`bn` news), the fog's
// clock (`bt`) and end spot (`bc`) go in the sync; every screen draws the
// fog and crates itself and hands its own player the gun from the news.
// - Longer rounds (2026-12-28, they took under 35 seconds): nobody can be
//   hurt for BR_PEACE_S, humans take less damage, and human bots loot and
//   keep apart instead of hunting. Robots: a round is about 70-100 seconds.
// All numbers are guesses (tried with robots only). Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { Infected } from './DeathmatchModesMore.js'
import { BOT_GUNS } from './PartyDeathmatch.js'
// (Only used once the game runs - DeathmatchModes.js imports this file.)
import { okId, mapLine, ding, bestOf } from './DeathmatchModes.js'

export const BR_CRATES = 14
export const BR_GUNS = ['pistol', 'shotgun', 'rifle', 'gpmg', 'awp', 'voidripper', 'flamethrower', 'rocket']
// How often each gun turns up (same order as BR_GUNS): the big ones are rare.
const BR_GUN_WEIGHT = [4, 3, 3, 2, 2, 2, 2, 1]
export const BR_FOG_WAIT = 20 // seconds before the fog starts moving
export const BR_FOG_CLOSE = 80 // seconds it takes to close in
export const BR_FOG_MIN = 7 // blocks round at the end
export const BR_FOG_LAST = 45 // seconds the smallest circle holds before time up
export const BR_FOG_DPS = 10 // a human's health lost a second out in the fog
// One life each, so a human lasts longer than in a plain Deathmatch - and
// two bots don't finish each other off before you got anywhere.
export const BR_HUMAN_TAKES = 0.5 // share of the damage a human takes
export const BR_BOTS_TAKE = 0.2 // ...when a bot hits a bot
export const BR_ZOMBIE_TAKES = 1.5
export const BR_PEACE_S = 15 // nobody can be hurt this long: time to loot
export const BR_JOIN_S = 20 // joining after this: a zombie
export const BR_REACH = 1.4 // blocks from a crate that take it
const CRATE_GAP = 9 // crates at least this far apart (tried first)
const FOG_SPOT = 18 // blocks from the middle the fog's end spot can be
const FOG_TICK = 0.5 // seconds between fog damage
const FOG_TELL_MS = 3000 // "get inside" at most this often
const BOT_LOOT = 120 // a bot with only a knife walks this far for a crate
const BOT_LOOT_NEAR = 8 // ...one with a gun only this far
const BOT_KNIFE_NEAR = 6 // a human bot with a knife only fights someone this close
const BOT_GUN_NEAR = 16 // ...with a gun, this close
const NEWS_N = 6
const FOG_COLOR = 0x5fd35a // zombie green (DeathmatchModes ZB_COLOR)
const FOG_H = 60 // blocks tall

const pickGun = () => {
  let r = Math.random() * BR_GUN_WEIGHT.reduce((a, b) => a + b, 0)
  for (let i = 0; i < BR_GUNS.length; i++) {
    r -= BR_GUN_WEIGHT[i]
    if (r < 0) return i
  }
  return 0
}

// The fog's radius `t` seconds in, for a round of `roundS` seconds with a
// map `half` blocks from the middle to the edge.
export function fogRadius(tm, roundS, half) {
  const r0 = half * Math.SQRT2 + 2
  const end = BR_FOG_WAIT + Math.min(BR_FOG_CLOSE, Math.max(60, roundS - BR_FOG_LAST - BR_FOG_WAIT))
  const k = Math.max(0, Math.min(1, (tm - BR_FOG_WAIT) / (end - BR_FOG_WAIT)))
  return { r: r0 + (BR_FOG_MIN - r0) * k, k }
}

export class ZombieRoyale extends Infected {
  constructor(d) {
    super(d)
    this.t = 0 // seconds into the round
    this.fc = { x: 0, z: 0 } // the fog's end spot, from home
    this._fcSet = false
    this.crates = [] // { i, gi, x, y, z, took }
    this._cratesSet = false
    this.gun = {} // bots' guns (where it runs)
    this.order = [] // who turned, in order
    this.news = [] // { n, id, gi }
    this.newsN = 0
    this._seen = null
    this._fogAcc = 0
    this.myGun = ''
    this._moving = false
    this._fogTold = 0
    this._fogMesh = null
    this._crateMeshes = new Map()
  }

  // The game hands you your gun (crates; a zombie: the knife).
  get lockGun() {
    return true
  }

  begin(people) {
    this.z.clear()
    this.inf = {}
    this.seen = new Set(people.map((p) => p.id))
    this.t = 0
    this.gun = {}
    this.order = []
    this.crates = []
    this._cratesSet = false
    this.fc = { x: 0, z: 0 }
    this._fcSet = false
    this._fogAcc = 0
    for (const p of people) {
      const b = this.d.pm.bots.get(p.id)
      if (b) b.w = 'melee'
    }
  }

  rename(a, b) {
    super.rename(a, b)
    if (this.gun[a]) {
      this.gun[b] = this.gun[a]
      delete this.gun[a]
    }
    this.order = this.order.map((id) => (id === a ? b : id))
    for (const n of this.news) if (n.id === a) n.id = b
  }

  _turn(id) {
    if (!this.z.has(id)) this.order.push(id)
    delete this.gun[id]
    super._turn(id)
  }

  // Any death turns a human: shot or bitten (onKill), the void or the fog
  // (onFell).
  onKill(id, by) {
    if (!this.z.has(id)) {
      this._turn(id)
      if (this.z.has(by)) this._caught(by)
    }
  }

  onFell(id) {
    if (!this.z.has(id)) this._turn(id)
  }

  hitAmount(amount, by, id) {
    if (this.z.has(id)) return amount * BR_ZOMBIE_TAKES
    const bots = this.d._isBot(id) && this.d._isBot(by)
    return amount * (bots ? BR_BOTS_TAKE : BR_HUMAN_TAKES)
  }

  // Humans fight everyone; zombies only humans.
  foe(a, b) {
    return !(this.z.has(a) && this.z.has(b))
  }

  weaponFor(id) {
    if (this.z.has(id)) return 'melee'
    return this.d.pm.bots.has(id) ? this.gun[id] || 'melee' : null
  }

  // --- the fog ---

  fog() {
    const d = this.d
    const h = d.pm.home
    if (!h) return null
    const { r, k } = fogRadius(this.t, d.roundS(), d.map.half)
    const x = Math.floor(h.x) + 0.5 + this.fc.x * k
    const z = Math.floor(h.z) + 0.5 + this.fc.z * k
    return { x, z, r, y: h.y, moving: this.t >= BR_FOG_WAIT }
  }

  inFog(p, f = this.fog()) {
    return !!f && Math.hypot(p.x - f.x, p.z - f.z) > f.r
  }

  // A walkable spot near the middle for the fog to end on.
  _pickEnd() {
    const d = this.d
    const g = d._navGrid()
    if (!g) return
    this._fcSet = true
    const half = d.map.half
    const n = half * 2 + 1
    for (let tries = 0; tries < 200; tries++) {
      const x = Math.round((Math.random() * 2 - 1) * FOG_SPOT)
      const z = Math.round((Math.random() * 2 - 1) * FOG_SPOT)
      if (Math.hypot(x, z) > FOG_SPOT) continue
      let walk = 0
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) walk += g[(x + i + half) * n + (z + j + half)] || 0
      if (walk >= 7) {
        this.fc = { x, z }
        return
      }
    }
  }

  // Crates on walkable floor, spread out.
  _placeCrates() {
    const d = this.d
    const g = d._navGrid()
    const h = d.pm.home
    if (!g || !h) return
    this._cratesSet = true
    const half = d.map.half
    const n = half * 2 + 1
    const reach = half - 4
    const spots = []
    for (let gap = CRATE_GAP; gap >= 3 && spots.length < BR_CRATES; gap -= 3) {
      for (let tries = 0; tries < 600 && spots.length < BR_CRATES; tries++) {
        const i = Math.round((Math.random() * 2 - 1) * reach)
        const j = Math.round((Math.random() * 2 - 1) * reach)
        if (!g[(i + half) * n + (j + half)]) continue
        if (spots.some(([a, b]) => Math.hypot(a - i, b - j) < gap)) continue
        spots.push([i, j])
      }
    }
    this.crates = spots.map(([i, j], k) => ({ i: k, gi: pickGun(), x: Math.floor(h.x) + i + 0.5, y: Math.round(h.y), z: Math.floor(h.z) + j + 0.5, took: false }))
  }

  _take(c, id) {
    c.took = true
    const b = this.d.pm.bots.get(id)
    if (b) {
      this.gun[id] = BR_GUNS[c.gi]
      b.w = BR_GUNS[c.gi]
      b.shotIn = Math.min(b.shotIn || 1, 1)
    }
    this.news.push({ n: ++this.newsN, id, gi: c.gi })
    this.news = this.news.slice(-NEWS_N)
  }

  run(people, dt) {
    const d = this.d
    const pm = d.pm
    if (pm.phase !== 'play') return
    this._headStart(people, dt, BR_PEACE_S)
    if (!this._fcSet) this._pickEnd()
    if (!this._cratesSet) this._placeCrates()
    const ids = new Set(people.map((p) => p.id))
    for (const id of [...this.z]) if (!ids.has(id)) this.z.delete(id)
    for (const p of people) {
      if (this.seen.has(p.id)) continue
      this.seen.add(p.id)
      if (this.t > BR_JOIN_S) this._turn(p.id)
    }
    // Crates: a human walks into one.
    for (const c of this.crates) {
      if (c.took) continue
      for (const p of people) {
        if (this.z.has(p.id) || !d.hp.has(p.id)) continue
        if (p.id === pm.myId && (d.s.spectating || d._cam)) continue
        if (Math.hypot(p.x - c.x, p.z - c.z) > BR_REACH || Math.abs(p.y - c.y) > 2) continue
        this._take(c, p.id)
        break
      }
    }
    // The fog bites humans outside it.
    this._fogAcc += dt
    if (this._fogAcc >= FOG_TICK) {
      const step = this._fogAcc
      this._fogAcc = 0
      const f = this.fog()
      for (const p of people) {
        if (this.z.has(p.id) || !d.hp.has(p.id) || d.prot.has(p.id) || !this.inFog(p, f)) continue
        if (p.id === pm.myId && d.s.spectating) continue
        const hp = d.hp.get(p.id) - BR_FOG_DPS * step
        if (hp > 0) d.hp.set(p.id, hp)
        else {
          d._fellW = 'fog'
          d._fell(p.id)
          d._fellW = ''
        }
      }
    }
    if (people.length < 2) return
    const humans = people.filter((p) => !this.z.has(p.id))
    if (humans.length === 1) pm._end(humans[0].id)
    else if (!humans.length) pm._end(this.order[this.order.length - 1] || 'tie')
  }

  timeUp() {
    const d = this.d
    const k = d._kills()
    const humans = d.pm._people().map((p) => p.id).filter((id) => !this.z.has(id))
    if (!humans.length) return d.pm._end(this.order[this.order.length - 1] || 'tie')
    d.pm._end(bestOf(humans, (id) => [k[id] || 0, d.hp.get(id) || 0]))
  }

  // Human bots: out of the fog first, then loot, then the usual hunt.
  // Zombies hunt as usual (only humans are their foes).
  botGoal(b, people = []) {
    const d = this.d
    if (this.z.has(b.id) || d.pm.phase !== 'play') return null
    const f = this.fog()
    if (f && Math.hypot(b.x - f.x, b.z - f.z) > f.r - 3) {
      const mid = { id: 'brmid', x: f.x, z: f.z }
      return d._navStep(b, mid, d.pm._dt || 1 / 60) || mid
    }
    const far = this.gun[b.id] ? BOT_LOOT_NEAR : BOT_LOOT
    let best = null
    let bd = far
    for (const c of this.crates) {
      if (c.took || Math.abs(c.y - b.y) > 2) continue
      if (f && Math.hypot(c.x - f.x, c.z - f.z) > f.r - 2) continue
      const dd = Math.hypot(c.x - b.x, c.z - b.z)
      if (dd < bd) {
        bd = dd
        best = c
      }
    }
    if (!best) return this._keepAway(b, people, f)
    const to = { id: `brc${best.i}`, x: best.x, z: best.z }
    return d._navStep(b, to, d.pm._dt || 1 / 60) || to
  }

  // (Human bots save their bullets for someone close.)
  botGun(b) {
    const gun = BOT_GUNS[b.w]
    if (!gun || gun.melee || this.z.has(b.id)) return null
    return { ...gun, range: Math.min(gun.range, BOT_GUN_NEAR) }
  }

  // Nothing to loot: a human who sees nobody (or has only a knife and nobody
  // close) walks from spot to spot inside the fog's circle. They used to
  // hunt each other straight away, and it was all over in half a minute.
  _keepAway(b, people, f) {
    const d = this.d
    const dt = d.pm._dt || 1 / 60
    const foe = d.brain._look(b, people, dt)
    const reach = this.gun[b.id] ? BOT_GUN_NEAR : BOT_KNIFE_NEAR
    if (foe && Math.hypot(foe.x - b.x, foe.z - b.z) < reach) return null
    if (!f) return null
    const at = b.brWay
    if (!at || this.t > at.until || this.t < at.from || Math.hypot(at.x - b.x, at.z - b.z) < 2 || Math.hypot(at.x - f.x, at.z - f.z) > f.r - 3) {
      const g = d._navGrid()
      const r = Math.min(f.r - 4, d.map.half - 6)
      for (let tries = 0; tries < 30; tries++) {
        const a = Math.random() * Math.PI * 2
        const far = Math.sqrt(Math.random()) * Math.max(1, r)
        const x = f.x + Math.cos(a) * far
        const z = f.z + Math.sin(a) * far
        const c = d._cell(x, z)
        if (c < 0 || (g && !g[c])) continue
        b.brWay = { id: `brw${Math.round(x)},${Math.round(z)}`, x, z, from: this.t, until: this.t + 12 }
        break
      }
    }
    if (!b.brWay) return null
    return d._navStep(b, b.brWay, dt) || b.brWay
  }

  // Every screen: my gun from the news, knife as a zombie, messages.
  events() {
    const d = this.d
    const pm = d.pm
    const s = d.s
    const me = pm.myId
    const top = this.news.reduce((m, x) => Math.max(m, x.n), 0)
    if (this._seen === null) this._seen = pm.runs ? 0 : top
    for (const n of this.news) {
      if (n.n <= this._seen || n.id !== me || pm.phase !== 'play' || this.z.has(me)) continue
      this.myGun = BR_GUNS[n.gi] || ''
      s._message(t('brGot', { name: this._gunLabel(this.myGun) }), 2)
      ding()
    }
    this._seen = Math.max(this._seen, top)
    if (pm.phase !== 'play') {
      this.myGun = ''
      this._moving = false
      this._wasZ = false
      this._lastShown = false
      if (this._prev) {
        const prev = this._prev
        this._prev = ''
        s.forceWeapon?.(prev)
      }
      return
    }
    const am = this.z.has(me)
    if (am) this.myGun = ''
    const want = am ? 'melee' : this.myGun || 'melee'
    if (s.weaponId !== want) {
      this._prev = this._prev || s.weaponId
      s.forceWeapon?.(want)
    }
    if (am && !this._wasZ) {
      s._message(t('brYouZombie'), 2.5)
      ding()
      s._renderHud()
    }
    this._wasZ = am
    const f = this.fog()
    if (f?.moving && !this._moving) {
      s._message(t('brFogMoving'), 2)
      ding()
    }
    this._moving = !!f?.moving
    if (!am && f && d.hp.has(me)) {
      const p = pm._people().find((q) => q.id === me)
      const now = performance.now()
      if (p && this.inFog(p, f) && now - this._fogTold > FOG_TELL_MS) {
        this._fogTold = now
        s._message(t('brInFog'), 1.5)
      }
    }
    const humans = pm._people().filter((p) => !this.z.has(p.id))
    const last = humans.length === 2 && pm._people().length > 2
    if (last && !this._lastShown) s._message(t('brLastTwo'), 2.5)
    this._lastShown = last
  }

  _gunLabel(id) {
    const key = this.d.s.bm.game?.weapons?.getSummary?.().find((w) => w.id === id)?.nameKey
    return key ? t(key) : id
  }

  // --- looks ---

  draw(dt) {
    super.draw(dt)
    const d = this.d
    const pm = d.pm
    if (!pm.runs && pm.phase === 'play') this.t += dt || 0
    const on = pm.phase === 'play' || pm.phase === 'end'
    this._drawFog(on ? this.fog() : null)
    this._drawCrates(on, dt || 0.016)
  }

  _drawFog(f) {
    const d = this.d
    const B = d.B
    if (!f) {
      if (this._fogMesh) this._fogMesh.visible = false
      return
    }
    if (!this._fogMesh) {
      this._fogGeo = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true)
      this._fogMat = new THREE.MeshBasicMaterial({ color: FOG_COLOR, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
      this._fogMesh = new THREE.Mesh(this._fogGeo, this._fogMat)
      this._fogMesh.frustumCulled = false
      this._fogMesh.renderOrder = 2
      this._fogMesh.userData.dmZone = true
      d.s.bm.scene.add(this._fogMesh)
    }
    this._fogMat.opacity = 0.2 + Math.sin(performance.now() / 400) * 0.05
    this._fogMesh.visible = true
    this._fogMesh.scale.set(f.r * B, FOG_H * B, f.r * B)
    this._fogMesh.position.set(f.x * B, (f.y - 20 + FOG_H / 2) * B, f.z * B)
  }

  _crateMesh() {
    const B = this.d.B
    if (!this._boxGeo) {
      this._boxGeo = new THREE.BoxGeometry(1, 1, 1)
      this._woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.85 })
      this._bandMat = new THREE.MeshStandardMaterial({ color: 0xffc93a, roughness: 0.5, metalness: 0.3 })
    }
    const g = new THREE.Group()
    const box = new THREE.Mesh(this._boxGeo, this._woodMat)
    box.scale.setScalar(0.7 * B)
    g.add(box)
    for (const [sx, sz] of [[0.74, 0.12], [0.12, 0.74]]) {
      const band = new THREE.Mesh(this._boxGeo, this._bandMat)
      band.scale.set(sx * B, 0.74 * B, sz * B)
      g.add(band)
    }
    g.userData.dmCrate = true
    return g
  }

  _drawCrates(on, dt) {
    const d = this.d
    const B = d.B
    const want = new Set()
    if (on) {
      const now = performance.now() / 1000
      for (const c of this.crates) {
        if (c.took) continue
        const key = `${c.i}|${c.x}|${c.z}`
        want.add(key)
        let g = this._crateMeshes.get(key)
        if (!g) {
          g = this._crateMesh()
          d.s.bm.scene.add(g)
          this._crateMeshes.set(key, g)
        }
        g.position.set(c.x * B, (c.y + 0.55 + Math.sin(now * 2 + c.i) * 0.08) * B, c.z * B)
        g.rotation.y += dt * 0.8
      }
    }
    for (const [key, g] of this._crateMeshes) {
      if (want.has(key)) continue
      g.removeFromParent()
      this._crateMeshes.delete(key)
    }
  }

  // The fog's edge on the minimap (a ring of dots).
  mapDots() {
    const f = this.d.pm.phase === 'play' ? this.fog() : null
    if (!f) return []
    const out = []
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2
      out.push({ x: f.x + Math.cos(a) * f.r, z: f.z + Math.sin(a) * f.r, color: FOG_COLOR, r: 0.8 })
    }
    return out
  }

  hud() {
    const pm = this.d.pm
    const people = pm._people()
    const zs = people.filter((p) => this.z.has(p.id)).length
    const f = this.fog()
    const fog = !f || f.moving ? t('brFogR', { n: Math.max(0, Math.round(f?.r || 0)) }) : t('brFogSoon', { s: Math.max(0, Math.ceil(BR_FOG_WAIT - this.t)) })
    const you = this.z.has(pm.myId) ? t('infYouZombie') : t('infYouHuman')
    return `${t('dmModeRoyale')} · ${t('brHud', { h: people.length - zs, z: zs })} · ${fog} · ${you}`
  }

  startText() {
    return mapLine(this.d, `${t('brStart')} ${t('dmPeace', { n: BR_PEACE_S })}`)
  }

  snap(out) {
    return {
      ...super.snap(out),
      bt: Math.round(this.t * 10) / 10,
      bc: `${this.fc.x},${this.fc.z}`,
      bx: this.crates.filter((c) => !c.took).map((c) => `${c.i},${c.gi},${c.x},${c.y},${c.z}`).join(';'),
      bn: this.news.map((n) => `${n.n},${out(n.id)},${n.gi}`).join(';'),
    }
  }

  apply(x) {
    super.apply(x)
    if (Number.isFinite(x?.bt)) this.t = x.bt
    if (typeof x?.bc === 'string') {
      const [a, b] = x.bc.split(',').map(Number)
      if (Number.isFinite(a) && Number.isFinite(b) && Math.hypot(a, b) <= FOG_SPOT + 1) this.fc = { x: a, z: b }
    }
    const num = (v) => Number(v)
    if (typeof x?.bx === 'string') {
      this.crates = x.bx ? x.bx.split(';').slice(0, BR_CRATES).map((r) => r.split(',').map(num)).filter((a) => a.length === 5 && a.every(Number.isFinite) && BR_GUNS[a[1]]).map(([i, gi, cx, cy, cz]) => ({ i, gi, x: cx, y: cy, z: cz, took: false })) : []
    }
    if (typeof x?.bn === 'string') {
      this.news = x.bn ? x.bn.split(';').map((r) => r.split(',')).filter((a) => a.length === 3 && okId(a[1]) && BR_GUNS[Number(a[2])]).map(([n, id, gi]) => ({ n: num(n) || 0, id, gi: num(gi) })).slice(-NEWS_N) : []
      this.newsN = this.news.reduce((m, n) => Math.max(m, n.n), this.newsN)
    }
  }

  dispose() {
    const s = this.d.s
    if (this._prev && s.weaponId !== this._prev) s.forceWeapon?.(this._prev)
    this._prev = ''
    super.dispose()
    if (this._fogMesh) this._fogMesh.removeFromParent()
    this._fogMesh = null
    this._fogGeo?.dispose()
    this._fogMat?.dispose()
    for (const g of this._crateMeshes.values()) g.removeFromParent()
    this._crateMeshes.clear()
    this._boxGeo?.dispose()
    this._woodMat?.dispose()
    this._bandMat?.dispose()
    this._boxGeo = null
  }
}
