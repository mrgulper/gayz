// The owner's bosses in the game (2026-12-20; what a boss can be:
// BossPlans.js; the server: api/_lib/liveEvents.js). `survival.madeBosses`,
// made with the first one. A boss is one of the host's zombies with `made` =
// its plan + { i (which), an (angry), c: [slams, throws, calls] begun }.
//
// The host decides when it does a move and counts it; that count goes round
// with the zombies (`bo`), so every page plays the same move and judges only
// its own player:
// - Slam: a red ring for SLAM_WIND seconds, then whoever is on the ground
//   inside it is hurt. Jump to dodge.
// - Throw: a rock or fireball at every player in range.
// - Call: more zombies beside it (the host makes them).
// - Angry at half health: faster, hits harder, glows red.
// Far from everyone it waits where it was put; once it has met somebody it
// catches up when they run away. Its prize goes to everyone who hurt it.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { BLACKOUT, cleanBossSnap } from './BossPlans.js'
import { cleanDesign, customLook } from './ZombieMaker.js'
import { standAt } from './LiveExtras.js'

const SLAM_WIND = 1.3
const SLAM_EVERY = 6
const SLAM_DMG = 25
const THROW_EVERY = 4.5
const THROW_NEAR = 6
const THROW_FAR = 50
const FLY_S = 1.3
const FLY_G = 18
const THROW_DMG = { rock: 18, fire: 14 }
const THROW_R = { rock: 1.3, fire: 2 }
const CALL_EVERY = 15
const ALIVE_MAX = 36 // zombies in all (the server takes 40)
const RAGE = 1.5
const WAKE = 60
const LOSE = 90
const BAR_FAR = 70

// Its name (The Blackout's in your own language).
const nameOf = (m) => (m.i === BLACKOUT ? t('tbBossName') : m.n || m.name)

export const slamReach = (size) => 5 + 1.5 * size

// The zombie body for one: { look, health }.
export function bossLook(plan) {
  const design = cleanDesign({ id: 'mboss', name: 'Boss', body: plan.body, color: plan.color, hat: plan.hat, build: 'n', sp: 2, hp: 2, hit: 2 })
  return { custom: customLook(design), size: plan.size, boss: nameOf(plan) }
}

// What goes round with the host's zombies.
export const bossSnap = (z) => (z.made ? { bo: z.made } : {})

// Puts the plan on a zombie (the host's own, or a page's copy).
export function wearBoss(s, z, plan) {
  const made = cleanBossSnap(plan)
  if (!made) return
  if (!s.madeBosses) s.madeBosses = new BossMoves(s)
  const was = z.made
  z.made = made
  // (Moves begun before I came aren't played.)
  if (!was) z.madeSeen = [...made.c]
  z.extra = true
  z.noSun = true
  z.speedMult = made.speed * (made.an ? RAGE : 1)
  z.damageMult = made.hit * (made.an ? RAGE : 1)
  if (made.an && was && !was.an) s.madeBosses.angry(z)
  if (made.i === BLACKOUT) s.takeBack?.boss.wear(z)
}

// The host: one comes in. c: { id, boss, x?, y?, z? }.
export function spawnBoss(s, c, spot) {
  const plan = cleanBossSnap({ ...c.boss, i: c.id, n: c.boss?.name, c: [] })
  if (!plan) return null
  const x = spot.x + (c.x === undefined ? 8 : 0)
  const y = standAt(s, x, spot.y + 1, spot.z)
  const z = s._makeZombie(++s._zid, x, y, spot.z, plan.hp, true, null, bossLook(plan))
  wearBoss(s, z, plan)
  s.madeBosses.hello(z)
  return z
}

// The host: one taken away (no id: all of them). No prize.
export function dropBosses(s, id) {
  for (const z of s.zombies.filter((o) => o.made && (!id || o.made.i === id))) {
    s._removeZombie(z)
    s.zombies = s.zombies.filter((o) => o !== z)
  }
}

// The host: it's beaten (SurvivalZombies.damageZombie). by: who landed the
// last hit ('' = me).
export function bossDown(s, z, by) {
  if (z.made.i === BLACKOUT) {
    s.takeBack?.boss.down(z)
    return
  }
  const net = s.net || s.lobby
  if (!net) return
  const slots = new Set([...(z.hurtBy?.keys() || []), by || ''])
  net.bossSay = [...(net.bossSay || []), { i: z.made.i, by: [...slots].map((p) => p || net.playerId) }]
}

export class BossMoves {
  constructor(survival) {
    this.s = survival
    this.flying = [] // { p, v, mesh, left, kind, hit }
    this.rings = []
    this.winds = [] // { z, left }
  }

  get B() {
    return this.s.B
  }

  list() {
    return this.s.zombies.filter((z) => z.made)
  }

  hello(z) {
    this.s._message(t('bossComes', { name: nameOf(z.made) }), 6)
    sound('shout')
  }

  angry(z) {
    this.s._message(t('bossAngry', { name: nameOf(z.made) }), 4)
    sound('shout')
    z.lastRed = undefined
  }

  // --- the host, each of its zombies' turns (BuildSurvival._updateWorld) ---

  // best: squared blocks to the nearest player. -> false: it waits.
  hostStep(z, dt, target, best) {
    const s = this.s
    // (It walks by its own rules: TakeBackBoss.js.)
    if (z.made.i === BLACKOUT && s.takeBack) return s.takeBack.boss.step(z, dt, best)
    const far = Math.sqrt(best)
    if (!target) return false
    if (!z.woke) {
      if (far > WAKE) {
        z.vx = z.vz = 0
        return false
      }
      z.woke = true
      z.y = standAt(s, z.x, z.y + 1, z.z)
    }
    if (far > LOSE || z.y < target.y - 60) {
      const spot = s._botSpot(target, 18, 28)
      Object.assign(z, spot, { vx: 0, vy: 0, vz: 0 })
      return false
    }
    return this.attack(z, dt, far)
  }

  // Its moves, when someone's `far` blocks away. -> may it walk?
  attack(z, dt, far) {
    const s = this.s
    const m = z.made
    if (m.rage && !m.an && z.health <= z.maxHealth / 2) {
      m.an = 1
      z.speedMult = m.speed * RAGE
      z.damageMult = m.hit * RAGE
      this.angry(z)
    }
    if (z.frozen > 0 || z.bubble || z.god) return true
    const quick = m.an ? 0.75 : 1
    z.slamIn = (z.slamIn ?? 3) - dt
    if (m.slam && z.slamIn <= 0 && far < slamReach(m.size)) {
      z.slamIn = SLAM_EVERY * quick
      m.c[0]++
    }
    z.throwIn = (z.throwIn ?? 4) - dt
    if (m.throw && z.throwIn <= 0 && far > THROW_NEAR && far < THROW_FAR) {
      z.throwIn = THROW_EVERY * quick
      m.c[1]++
    }
    z.callIn = (z.callIn ?? 8) - dt
    if (m.call && z.callIn <= 0 && far < WAKE) {
      z.callIn = CALL_EVERY * quick
      const room = ALIVE_MAX - s.zombies.length
      const helpers = s.zombies.filter((o) => o.callOf === m.i).length
      const n = Math.min(m.call, room, m.call * 2 - helpers)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        const r = 2 + m.size
        const x = z.x + Math.cos(a) * r
        const zz = z.z + Math.sin(a) * r
        const help = s._extraZombie(x, s._groundUnder(x, z.y + 3, zz), zz)
        if (help) help.callOf = m.i
      }
      if (n > 0) m.c[2]++
    }
    // (It stands still while it winds up to slam.)
    return !this.winds.some((w) => w.z === z)
  }

  // --- every page, every frame ---

  update(dt) {
    const s = this.s
    const now = performance.now()
    for (const z of this.list()) {
      const m = z.made
      const seen = z.madeSeen || (z.madeSeen = [...m.c])
      if (m.c[0] > seen[0]) this._wind(z)
      if (m.c[1] > seen[1]) this._throw(z)
      if (m.c[2] > seen[2]) {
        s._message(t('bossCalls', { name: nameOf(m) }), 3)
        sound('warn')
      }
      z.madeSeen = [...m.c]
      if (m.an && z.monster && !(z.flash > 0)) {
        const glow = 0.28 + Math.sin(now / 160) * 0.14
        for (const mat of z.monster.materials) mat.emissive?.setRGB(glow, 0, 0)
        z.lastRed = undefined
      }
    }
    for (const w of this.winds) this._windStep(w, dt)
    this.winds = this.winds.filter((w) => w.left > 0)
    this._fly(dt)
    for (const r of this.rings) {
      r.left -= dt
      const k = Math.max(0, r.left / r.max)
      r.mesh.material.opacity = r.grow ? 0.7 * k : 0.35 + 0.2 * Math.sin(r.left * 18)
      if (r.grow) r.mesh.scale.setScalar(0.2 + 0.8 * (1 - k))
      if (r.left <= 0) drop(r.mesh)
    }
    this.rings = this.rings.filter((r) => r.left > 0)
    this._bar()
  }

  // Whoever here can be hurt by it: me, and Couch Co-op's Player 2.
  _mine() {
    const s = this.s
    const out = []
    if (!s.dead && !s.spectating && !s._picking && !s.ownerMode) {
      const p = s.bodyPos()
      out.push({ x: p.x, y: p.y, z: p.z, ground: s.bm.tryMode?.onGround !== false, hurt: (n, z) => s._hurtPlayer(n, z, 'boss') })
    }
    const p2 = s.couch?.joined ? s.couch.p2 : null
    if (p2 && !p2.isDown) out.push({ x: p2.x, y: p2.y, z: p2.z, ground: p2.onGround, hurt: (n) => s.couch.hurtP2(n) })
    return out
  }

  _wind(z) {
    const r = slamReach(z.made.size)
    this.winds.push({ z, left: SLAM_WIND, r, ring: this._ring(z, r, 0xff3a2a, SLAM_WIND) })
    sound('warn')
  }

  _windStep(w, dt) {
    const { z } = w
    const s = this.s
    w.left -= dt
    const root = z.monster?.root
    if (root && !w.base) w.base = root.scale.clone()
    const gone = !s.zombies.includes(z)
    if (w.ring?.mesh) w.ring.mesh.position.set(z.x * this.B, (z.y + 0.08) * this.B, z.z * this.B)
    // It crouches, then slams down.
    if (root) root.scale.set(w.base.x, w.base.y * (w.left > 0 ? 1 - 0.25 * (1 - w.left / SLAM_WIND) : 1), w.base.z)
    if (gone) w.left = 0
    if (w.left > 0 || gone) return
    if (root) root.scale.copy(w.base)
    this._ring(z, w.r, 0xffe0a0, 0.5, true)
    s._shake?.(5)
    sound('thud')
    for (const p of this._mine()) {
      if (p.ground && Math.hypot(p.x - z.x, p.z - z.z) < w.r && Math.abs(p.y - z.y) < 4) p.hurt(SLAM_DMG * z.damageMult, z)
    }
  }

  _ring(z, r, color, left, grow = false) {
    const B = this.B
    const mesh = new THREE.Mesh(new THREE.RingGeometry((r - 0.6) * B, r * B, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }))
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(z.x * B, (z.y + 0.08) * B, z.z * B)
    this.s.bm.scene.add(mesh)
    const ring = { mesh, left, max: left, grow }
    this.rings.push(ring)
    return ring
  }

  // One at every player in range: only the one at me can hurt me.
  _throw(z) {
    const s = this.s
    const B = this.B
    const kind = z.made.throw === 'fire' ? 'fire' : 'rock'
    const from = { x: z.x, y: z.y + 2 * z.size * (z.tall || 1) * 0.8, z: z.z }
    const others = (s.net && !s.net.closed ? s.net.targets() : []).map((p) => ({ x: p.x, y: p.y, z: p.z }))
    const size = 0.5 + 0.25 * z.size
    for (const p of [...this._mine(), ...others]) {
      const d = Math.hypot(p.x - z.x, p.z - z.z)
      if (d > THROW_FAR + 10) continue
      const mesh = new THREE.Mesh(
        kind === 'fire' ? new THREE.SphereGeometry(size * 0.6 * B, 10, 8) : new THREE.BoxGeometry(size * B, size * B, size * B),
        kind === 'fire' ? new THREE.MeshBasicMaterial({ color: 0xff7a1a }) : new THREE.MeshLambertMaterial({ color: 0x6e6a66 }),
      )
      if (kind === 'fire') {
        const glow = new THREE.Mesh(new THREE.SphereGeometry(size * B, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc23a, transparent: true, opacity: 0.35, depthWrite: false }))
        mesh.add(glow)
      }
      s.bm.scene.add(mesh)
      this.flying.push({ kind, mesh, left: 4, hit: THROW_DMG[kind] * z.damageMult, from: z, p: new THREE.Vector3(from.x, from.y, from.z), v: new THREE.Vector3((p.x - from.x) / FLY_S, (p.y + 1 - from.y + 0.5 * FLY_G * FLY_S * FLY_S) / FLY_S, (p.z - from.z) / FLY_S) })
    }
    sound('whoosh')
  }

  _fly(dt) {
    if (!this.flying.length) return
    const s = this.s
    const B = this.B
    const mine = this._mine()
    for (const r of this.flying) {
      r.left -= dt
      r.v.y -= FLY_G * dt
      r.p.addScaledVector(r.v, dt)
      r.mesh.position.set(r.p.x * B, r.p.y * B, r.p.z * B)
      if (r.kind === 'rock') r.mesh.rotation.set(r.left * 5, 0, r.left * 3)
      const at = (reach) => mine.filter((p) => Math.hypot(r.p.x - p.x, r.p.z - p.z) < reach && r.p.y > p.y - 1 && r.p.y < p.y + 2.3)
      const solid = r.v.y < 0 && s._solid(Math.floor(r.p.x), Math.floor(r.p.y), Math.floor(r.p.z))
      if (!solid && !at(1.1).length) continue
      for (const p of at(THROW_R[r.kind])) p.hurt(r.hit, r.from)
      s._fx?.confetti?.(r.p.x * B, r.p.y * B, r.p.z * B)
      sound('crumble')
      r.left = 0
    }
    for (const r of this.flying) if (r.left <= 0) drop(r.mesh)
    this.flying = this.flying.filter((r) => r.left > 0)
  }

  // The nearest one's name and health, at the top of the screen.
  _bar() {
    const s = this.s
    const me = s.spectating ? { x: s.bm.camera.position.x / this.B, z: s.bm.camera.position.z / this.B } : s.bodyPos()
    let near = null
    let best = BAR_FAR
    for (const z of this.list()) {
      // (The Blackout's is up wherever you are in the city.)
      const d = z.made.i === BLACKOUT ? 0 : Math.hypot(z.x - me.x, z.z - me.z)
      if (d < best) {
        best = d
        near = z
      }
    }
    if (!near) {
      if (this._barEl) this._barEl.style.display = 'none'
      return
    }
    if (!this._barEl) {
      const el = this._barEl = document.createElement('div')
      el.id = 'made-boss-bar'
      el.innerHTML = '<span></span><div class="made-boss-track"><i></i></div>'
      document.body.appendChild(el)
    }
    const el = this._barEl
    el.style.display = 'flex'
    const name = near.made.an ? t('bossAngryBar', { name: nameOf(near.made) }) : nameOf(near.made)
    if (el.firstChild.textContent !== name) el.firstChild.textContent = name
    el.classList.toggle('angry', !!near.made.an)
    // Under the Titan's bar when that one is up too.
    el.classList.toggle('lower', document.getElementById('titan-bar')?.style.display === 'flex')
    el.querySelector('i').style.width = `${Math.max(0, Math.min(100, (near.health / near.maxHealth) * 100))}%`
  }

  clear() {
    for (const r of [...this.flying, ...this.rings]) drop(r.mesh)
    this.flying = []
    this.rings = []
    this.winds = []
    this._barEl?.remove()
    this._barEl = null
  }
}

function sound(id) {
  try { audioEngine.playSpecial?.(id) } catch { /* no audio */ }
}

function drop(mesh) {
  mesh.removeFromParent()
  mesh.traverse((o) => {
    o.geometry?.dispose()
    o.material?.dispose()
  })
}
