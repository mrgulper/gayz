// Deathmatch modes, batch 9 (2026-11-28, Gaymi's picks). Same rules-object
// hooks as DeathmatchModes.js (which lists them and makes these through
// makeDmRules); here because that file is long already.
//
// - infected (Infected, free for all): one player starts as a zombie
//   (zombie green, a knife only, runs INF_SPEED x as fast, takes INF_TAKES
//   of the damage, bites INF_BITE x harder). A human a zombie kills - or
//   one who falls into the void - turns zombie too. Zombies only fight
//   humans and humans only fight zombies (rules.foe). Nobody human left:
//   the zombies win (the one with the most infections). Time up: the
//   humans still standing win (the most kills among them). Someone who
//   joins mid-round comes in as a zombie.
// - vip (VIP, Team Deathmatch only): each team has a VIP - gold diamond,
//   gold dot on everyone's minimap, takes VIP_TAKES of the damage (double
//   health). Killing the enemy VIP scores VIP_PTS for your team (a kill is
//   1). A VIP who dies (or leaves) hands it to a new random teammate.
//   Bots go after the enemy VIP.
// - snowball (Snowball Fight, both): everyone holds snowballs (the knife,
//   made to look like one - like Bonk Arena's hammer). Every click throws
//   one (no aiming needed - BuildSurvival.shoot asks alwaysThrow); a hit
//   does SB_DMG (3 hits = a kill) and a small push. Bots throw from up to
//   SB_BOT_RANGE away; their snowballs fly on every screen (`sw`).
//
// All numbers here are guesses (not play-tested). Meshes only, never a
// light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { okId, bestOf, mapLine, ding, tintZombie, ZB_COLOR } from './DeathmatchModes.js'

// (Softer since 2026-12-28: at 1.15 / 0.6 / 1.5 everyone was a zombie in
// under half a minute. Robots: a round is now about 75-145 seconds.)
export const INF_SPEED = 1.05
export const INF_TAKES = 0.8
export const INF_BITE = 0.7
export const INF_HEAD_S = 8 // seconds the humans get before anyone can be bitten
export const VIP_TAKES = 0.5
export const VIP_PTS = 5
export const VIP_COLOR = 0xffd23f
const VIP_HUNT = 50 // blocks: bots go after the enemy VIP from this far
export const SB_DMG = 34
export const SB_BOT_RANGE = 22
export const SB_PUSH = 6
export const SB_UP = 3
const SB_FLY = 20 // blocks a second a bot's snowball flies (looks only)
const SB_DECAY = 3
const SB_BOT_GUN = { every: [0.9, 1.5], dmg: [SB_DMG, SB_DMG], range: SB_BOT_RANGE, hit: null }

function groupOf(d, id) {
  const pm = d.pm
  if (!id || id === pm.myId) return null
  return pm.bots.get(id)?.group || d.s.net?.players?.get(id)?.group || null
}

// --- Infected ---

export class Infected {
  constructor(d) {
    this.d = d
    this.z = new Set() // the zombies
    this.inf = {} // id -> humans they turned
    this.seen = new Set() // everyone in the round so far
    this.catches = [] // who turned someone, in order (the last one breaks a tie)
    this._wasZ = false
    this._lastShown = false
    this._tinted = new Map() // id -> group
    this._retint = 0
    this._prev = ''
    this.t = 0 // seconds into the round
  }

  // A zombie keeps the knife.
  get lockGun() {
    return this.z.has(this.d.pm.myId)
  }

  begin(people) {
    this.z.clear()
    this.inf = {}
    this.seen = new Set(people.map((p) => p.id))
    this.catches = []
    this.t = 0
    if (people.length >= 2) this._turn(people[Math.floor(Math.random() * people.length)].id)
  }

  rename(a, b) {
    for (const set of [this.z, this.seen]) if (set.delete(a)) set.add(b)
    this.catches = this.catches.map((id) => (id === a ? b : id))
    if (this.inf[a] !== undefined) {
      this.inf[b] = (this.inf[b] || 0) + this.inf[a]
      delete this.inf[a]
    }
  }

  _caught(by) {
    this.inf[by] = (this.inf[by] || 0) + 1
    this.catches.push(by)
  }

  _turn(id) {
    this.z.add(id)
    this.d.hp.set(id, this.d.plainHpFor(id))
    const b = this.d.pm.bots.get(id)
    if (b) b.w = 'melee'
  }

  foe(a, b) {
    return this.z.has(a) !== this.z.has(b)
  }

  hitAmount(amount, by, id) {
    if (this.z.has(id)) return amount * INF_TAKES
    return this.z.has(by) ? amount * INF_BITE : amount
  }

  weaponFor(id) {
    return this.z.has(id) ? 'melee' : null
  }

  speedFor(id) {
    return this.z.has(id) ? INF_SPEED : 1
  }

  onKill(id, by) {
    if (this.z.has(by) && !this.z.has(id)) {
      this._turn(id)
      this._caught(by)
    }
  }

  // The void turns you too.
  onFell(id) {
    if (!this.z.has(id)) this._turn(id)
  }

  // The first seconds of a round nobody human can be hurt: time to spread
  // out. (`prot`: bots leave them alone meanwhile.)
  _headStart(people, dt, secs) {
    this.t += dt || 0
    const left = secs - this.t
    if (left <= 0) return
    const { prot, hp } = this.d
    for (const p of people) if (!this.z.has(p.id) && hp.has(p.id)) prot.set(p.id, Math.max(prot.get(p.id) || 0, left))
  }

  run(people, dt) {
    const pm = this.d.pm
    if (pm.phase !== 'play') return
    this._headStart(people, dt, INF_HEAD_S)
    const ids = new Set(people.map((p) => p.id))
    for (const id of [...this.z]) if (!ids.has(id)) this.z.delete(id)
    // Someone new mid-round: a zombie.
    for (const p of people) {
      if (this.seen.has(p.id)) continue
      this.seen.add(p.id)
      if (this.z.size) this._turn(p.id)
    }
    if (people.length < 2) return
    // Every zombie left: a new one.
    if (!this.z.size) {
      this._turn(people[Math.floor(Math.random() * people.length)].id)
      return
    }
    const humans = people.filter((p) => !this.z.has(p.id))
    if (!humans.length) this._zombiesWin()
  }

  _zombiesWin() {
    const k = this.d._kills()
    // Level on people caught and kills: the last to catch someone, else (all
    // of them fell into the void) the first zombie. Never "a tie": the
    // zombies did win.
    const last = (id) => this.catches.lastIndexOf(id) / 1000
    const best = bestOf([...this.z], (id) => [this.inf[id] || 0, (k[id] || 0) + last(id)])
    this.d.pm._end(best === 'tie' ? [...this.z][0] : best)
  }

  // Time up: the humans still standing win (the most kills of them).
  timeUp() {
    const k = this.d._kills()
    const humans = this.d.pm._people().map((p) => p.id).filter((id) => !this.z.has(id))
    if (!humans.length) return this._zombiesWin()
    this.d.pm._end(bestOf(humans, (id) => [k[id] || 0, -(this.d.deaths[id] || 0)]))
  }

  markColor(id) {
    return this.z.has(id) ? ZB_COLOR : null
  }

  events() {
    const d = this.d
    const pm = d.pm
    const s = d.s
    const me = pm.myId
    const am = pm.phase === 'play' && this.z.has(me)
    if (am && s.weaponId !== 'melee') {
      this._prev = this._prev || s.weaponId
      s.forceWeapon?.('melee')
    } else if (!am && this._prev) {
      const prev = this._prev
      this._prev = ''
      if (s.weaponId === 'melee') s.forceWeapon?.(prev)
    }
    if (pm.phase !== 'play') {
      this._wasZ = false
      this._lastShown = false
      return
    }
    if (am && !this._wasZ) {
      s._message(t('infYou'), 2.5)
      ding()
      s._renderHud()
    }
    this._wasZ = am
    const humans = pm._people().filter((p) => !this.z.has(p.id))
    const last = humans.length === 1 && pm._people().length > 2
    if (last && !this._lastShown) s._message(humans[0].id === me ? t('infLastYou') : t('infLast', { name: pm._name(humans[0].id) }), 2.5)
    this._lastShown = last
  }

  // Zombies turn zombie green (on everyone else's screen).
  draw(dt) {
    const pm = this.d.pm
    const skip = new Set(pm._marks?.values?.() || [])
    const want = new Map()
    if (pm.phase === 'play' || pm.phase === 'end') for (const id of this.z) {
      const g = groupOf(this.d, id)
      if (g) want.set(id, g)
    }
    for (const [id, g] of this._tinted) {
      if (want.get(id) === g) continue
      tintZombie(g, false, skip)
      this._tinted.delete(id)
    }
    this._retint -= dt || 0.016
    const again = this._retint <= 0
    if (again) this._retint = 0.5
    for (const [id, g] of want) {
      if (this._tinted.has(id) && !again) continue
      tintZombie(g, true, skip)
      this._tinted.set(id, g)
    }
  }

  hud() {
    const pm = this.d.pm
    const people = pm._people()
    const zs = people.filter((p) => this.z.has(p.id)).length
    const you = this.z.has(pm.myId) ? t('infYouZombie') : t('infYouHuman')
    return `${t('dmModeInfected')} · ${t('infHud', { h: people.length - zs, z: zs })} · ${you}`
  }

  startText() {
    return mapLine(this.d, `${t('infStart')} ${t('dmPeace', { n: INF_HEAD_S })}`)
  }

  snap(out) {
    return { iz: [...this.z].map(out).join(',') }
  }

  apply(x) {
    if (typeof x?.iz === 'string') this.z = new Set(x.iz ? x.iz.split(',').filter(okId) : [])
  }

  dispose() {
    const skip = new Set(this.d.pm._marks?.values?.() || [])
    for (const g of this._tinted.values()) tintZombie(g, false, skip)
    this._tinted.clear()
    if (this._prev && this.d.s.weaponId === 'melee') this.d.s.forceWeapon?.(this._prev)
    this._prev = ''
  }
}

// --- VIP ---

export class Vip {
  constructor(d) {
    this.d = d
    this.vip = { r: '', b: '' }
    this._shown = { r: '', b: '' }
  }

  begin(people) {
    this.vip = { r: '', b: '' }
    for (const tm of ['r', 'b']) this._pick(tm, people, '')
    this._shown = { ...this.vip }
  }

  rename(a, b) {
    for (const tm of ['r', 'b']) if (this.vip[tm] === a) this.vip[tm] = b
  }

  _isVip(id) {
    return !!id && (this.vip.r === id || this.vip.b === id)
  }

  // A random teammate (not `not`, if anyone else is there).
  _pick(tm, people, not) {
    const d = this.d
    const team = people.filter((p) => d._teamOf(p.id) === tm)
    const pool = team.filter((p) => p.id !== not)
    const list = pool.length ? pool : team
    this.vip[tm] = list.length ? list[Math.floor(Math.random() * list.length)].id : ''
    if (this.vip[tm]) d.hp.set(this.vip[tm], d.plainHpFor(this.vip[tm]))
  }

  hitAmount(amount, by, id) {
    return this._isVip(id) ? amount * VIP_TAKES : amount
  }

  // The enemy VIP down: VIP_PTS for the killer's team (the kill itself
  // is already 1 of them).
  onKill(id, by) {
    const d = this.d
    const tm = d._teamOf(id)
    if (!tm || this.vip[tm] !== id) return
    const mine = d._teamOf(by)
    if (mine && mine !== tm) d.pm.score[mine] = (d.pm.score[mine] || 0) + VIP_PTS - 1
    this._pick(tm, d.pm._people(), id)
  }

  onFell(id) {
    const tm = this.d._teamOf(id)
    if (tm && this.vip[tm] === id) this._pick(tm, this.d.pm._people(), id)
  }

  run(people) {
    const d = this.d
    if (d.pm.phase !== 'play') return
    for (const tm of ['r', 'b']) {
      const id = this.vip[tm]
      if (!id || !people.some((p) => p.id === id) || d._teamOf(id) !== tm) this._pick(tm, people, '')
    }
  }

  // Bots go after the enemy VIP.
  botGoal(b, people) {
    const d = this.d
    const tm = d._teamOf(b.id)
    const foeTm = tm === 'r' ? 'b' : tm === 'b' ? 'r' : ''
    const id = foeTm && this.vip[foeTm]
    if (!id || !d.hp.has(id)) return null
    const v = people.find((p) => p.id === id)
    if (!v) return null
    const dist = Math.hypot(v.x - b.x, v.z - b.z)
    if (dist < 8 || dist > VIP_HUNT) return null
    return d._navStep(b, v, d.pm._dt || 1 / 60) || v
  }

  markColor(id) {
    return this._isVip(id) ? VIP_COLOR : null
  }

  // Both VIPs on everyone's minimap (not my own dot).
  mapDots() {
    const pm = this.d.pm
    if (pm.phase !== 'play') return []
    return pm._people().filter((p) => this._isVip(p.id) && p.id !== pm.myId).map((p) => ({ x: p.x, z: p.z, color: VIP_COLOR, r: 1.4 }))
  }

  events() {
    const d = this.d
    const pm = d.pm
    if (pm.phase !== 'play') return
    for (const tm of ['r', 'b']) {
      const id = this.vip[tm]
      if (id === this._shown[tm]) continue
      const had = this._shown[tm]
      this._shown[tm] = id
      if (!id) continue
      if (id === pm.myId) {
        d.s._message(t('vipYou', { n: VIP_PTS }), 2.5)
        ding()
      } else if (had) d.s._message(t('vipNew', { team: t(tm === 'b' ? 'partyBlue' : 'partyRed'), name: pm._name(id) }), 2)
      d.s._renderHud()
    }
  }

  hud(base) {
    const pm = this.d.pm
    const id = pm.myTeam ? this.vip[pm.myTeam] : ''
    const name = !id ? t('jugNone') : id === pm.myId ? t('zbYouShort') : pm._name(id)
    return `${t('dmModeVip')} · ${base} · ${t('vipHud', { name })}`
  }

  startText() {
    return mapLine(this.d, t('vipStart', { n: VIP_PTS }))
  }

  snap(out) {
    return { vi: `${this.vip.r ? out(this.vip.r) : ''},${this.vip.b ? out(this.vip.b) : ''}` }
  }

  apply(x) {
    if (typeof x?.vi !== 'string') return
    const [r = '', b = ''] = x.vi.split(',')
    this.vip = { r: okId(r) ? r : '', b: okId(b) ? b : '' }
  }
}

// --- Snowball Fight ---

// A snowball, laid out where the knife's blade is (so the knife's hands
// fit it). Meshes only.
export function makeSnowball() {
  const group = new THREE.Group()
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.9, metalness: 0 }))
  ball.position.set(0, 0.02, -0.18)
  ball.castShadow = false
  ball.frustumCulled = false
  group.add(ball)
  group.userData.snowball = true
  return group
}

let BALL_GEO = null
let BALL_MAT = null

export class SnowballFight {
  constructor(d) {
    this.d = d
    this.alwaysThrow = true
    this.knocks = [] // { n, id, x, z } - for guests: pushes on them
    this.knockN = 0
    this._seenKnock = null
    this.shots = [] // { n, id (bot), to } - bots' throws, for the looks
    this.shotN = 0
    this._seenShot = null
    this.flying = [] // { mesh, from, to, t, dur, arc }
    const w = d.s?.bm?.game?.weapons
    if (w?.viewmodels?.melee) {
      this._knife = w.viewmodels.melee
      this._ball = makeSnowball()
      this._ball.visible = false
      w.viewmodels.melee = this._ball
      this._redrawHands()
    }
  }

  _redrawHands() {
    const tm = this.d.s?.bm?.tryMode
    if (tm && tm._gunId === 'melee') tm._gunId = null
  }

  begin() {
    this.knocks = []
    this.shots = []
  }

  gunAllowed(id) {
    return id === 'melee'
  }

  gunName(id) {
    return id === 'melee' ? t('dmSnowball') : null
  }

  weaponFor(id) {
    return this.d.pm.bots.has(id) ? 'melee' : null
  }

  botGun() {
    return SB_BOT_GUN
  }

  // Every hit is SB_DMG and a small push away from the thrower.
  hitAmount(amount, by, id) {
    this._push(id, by)
    return SB_DMG
  }

  _push(id, by) {
    const pm = this.d.pm
    const people = pm._people()
    const a = people.find((p) => p.id === by)
    const v = people.find((p) => p.id === id)
    if (!a || !v) return
    const dx = v.x - a.x
    const dz = v.z - a.z
    const len = Math.hypot(dx, dz) || 1
    const kx = (dx / len) * SB_PUSH
    const kz = (dz / len) * SB_PUSH
    const b = pm.bots.get(id)
    if (b) {
      b.knock = { x: kx, z: kz }
      b.vy = Math.max(b.vy || 0, SB_UP)
    } else if (id === pm.myId) this._knockMe(kx, kz)
    else {
      this.knocks.push({ n: ++this.knockN, id, x: kx, z: kz })
      this.knocks = this.knocks.slice(-8)
    }
  }

  _knockMe(kx, kz) {
    const tm = this.d.s?.bm?.tryMode
    if (!tm?.vel) return
    tm.knock = new THREE.Vector2(kx, kz)
    tm.vel.x = kx
    tm.vel.z = kz
    tm.vel.y = Math.max(tm.vel.y, SB_UP)
    try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
  }

  knockBot(b, dt) {
    const k = b.knock
    if (!k) return
    const s = this.d.s
    const fy = Math.floor(b.y + 0.05)
    const free = (x, z) => !s._solid(Math.floor(x), fy, Math.floor(z)) && !s._solid(Math.floor(x), fy + 1, Math.floor(z))
    const nx = b.x + k.x * dt
    if (free(nx, b.z)) b.x = nx
    else k.x = 0
    const nz = b.z + k.z * dt
    if (free(b.x, nz)) b.z = nz
    else k.z = 0
    const f = Math.exp(-SB_DECAY * dt)
    k.x *= f
    k.z *= f
    if (Math.hypot(k.x, k.z) < 0.3) b.knock = null
  }

  onPlaced(b) {
    b.knock = null
  }

  onBotFired(b) {
    if (!b.aim) return
    this.shots.push({ n: ++this.shotN, id: b.id, to: b.aim })
    this.shots = this.shots.slice(-12)
  }

  events() {
    const d = this.d
    const s = d.s
    if (d.pm.phase !== 'play') return
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
  }

  // Bots' snowballs fly on every screen.
  draw(dt) {
    const d = this.d
    const pm = d.pm
    const B = d.B
    const top = this.shots.reduce((m, x) => Math.max(m, x.n), 0)
    if (this._seenShot === null) this._seenShot = pm.runs ? 0 : top
    if (top > this._seenShot) {
      const people = pm._people()
      for (const sh of this.shots) {
        if (sh.n <= this._seenShot) continue
        const a = people.find((p) => p.id === sh.id)
        const v = people.find((p) => p.id === sh.to)
        if (!a || !v) continue
        if (!BALL_GEO) {
          BALL_GEO = new THREE.SphereGeometry(0.16, 10, 8)
          BALL_MAT = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.9 })
        }
        const mesh = new THREE.Mesh(BALL_GEO, BALL_MAT)
        mesh.frustumCulled = false
        d.s.bm.scene.add(mesh)
        const from = new THREE.Vector3(a.x, a.y + 1.4, a.z)
        const to = new THREE.Vector3(v.x, v.y + 1.2, v.z)
        const dist = from.distanceTo(to)
        this.flying.push({ mesh, from, to, t: 0, dur: Math.max(0.1, dist / SB_FLY), arc: dist * 0.08 })
      }
      this._seenShot = top
    }
    this.flying = this.flying.filter((f) => {
      f.t += dt || 0.016
      const k = Math.min(1, f.t / f.dur)
      f.mesh.position.set((f.from.x + (f.to.x - f.from.x) * k) * B, (f.from.y + (f.to.y - f.from.y) * k + Math.sin(k * Math.PI) * f.arc) * B, (f.from.z + (f.to.z - f.from.z) * k) * B)
      if (k < 1) return true
      f.mesh.parent?.remove(f.mesh)
      return false
    })
  }

  hud(base) {
    return `${t('dmModeSnowball')} · ${base}`
  }

  startText() {
    return mapLine(this.d, t('sbStart'))
  }

  snap(out) {
    return {
      sk: this.knocks.map((k) => `${k.n},${out(k.id)},${k.x.toFixed(2)},${k.z.toFixed(2)}`).join(';'),
      sw: this.shots.map((x) => `${x.n},${out(x.id)},${out(x.to)}`).join(';'),
    }
  }

  // A guest: pushes on me, and the bots' throws to show.
  apply(x) {
    const me = this.d.pm.myId
    if (typeof x?.sk === 'string') {
      const list = x.sk ? x.sk.split(';').map((r) => r.split(',')).filter((a) => a.length === 4 && okId(a[1])).map(([n, id, kx, kz]) => ({ n: Number(n) || 0, id, x: Number(kx) || 0, z: Number(kz) || 0 })) : []
      const top = list.reduce((m, k) => Math.max(m, k.n), 0)
      if (this._seenKnock === null) this._seenKnock = top
      for (const k of list) {
        if (k.n <= this._seenKnock || k.id !== me) continue
        const len = Math.hypot(k.x, k.z)
        const sc = len > SB_PUSH ? SB_PUSH / len : 1
        this._knockMe(k.x * sc, k.z * sc)
      }
      this._seenKnock = Math.max(this._seenKnock, top)
    }
    if (typeof x?.sw === 'string') {
      this.shots = x.sw ? x.sw.split(';').map((r) => r.split(',')).filter((a) => a.length === 3 && okId(a[1]) && okId(a[2])).map(([n, id, to]) => ({ n: Number(n) || 0, id, to })).slice(-12) : []
    }
  }

  dispose() {
    const w = this.d.s?.bm?.game?.weapons
    if (this._ball && w?.viewmodels?.melee === this._ball) {
      w.viewmodels.melee = this._knife
      this._redrawHands()
    }
    this._ball?.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.dispose()
      o.material.dispose()
    })
    for (const f of this.flying) f.mesh.parent?.remove(f.mesh)
    this.flying = []
  }
}
