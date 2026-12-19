// Titan Weekend (2026-11-30, big ideas; Gaymi picked "a giant boss on
// weekends": every Saturday and Sunday a huge Titan zombie walks into
// Zombie Survival - beat it for a big prize and a badge). Owned by
// BuildSurvival (`s.titan`), stepped from _updateWorld (alone, or as a
// server's host); the others on a server get a copy (like DragonBoss.js).
//
// On a weekend (the player's own Saturday or Sunday), FIRST_WAIT seconds
// after wave FROM_WAVE starts, the Titan appears SPAWN_DIST blocks away
// and walks after the nearest player. It's a boss, not a mob, so it's far
// taller than the 2-block rule for mobs (TITAN_SCALE x a zombie): it
// walks over walls rather than through paths, and never breaks blocks.
// - Stomp: near it (STOMP_R) it lifts a foot (a red ring on the ground
//   shows how far it reaches) and slams down: STOMP_DMG if you're on the
//   ground inside the ring. Jump to dodge it.
// - Boulders: further off it throws a rock at you every ROCK_EVERY s.
// - Shoot it: TITAN_HP health (head shots x2), in a boss bar. Beat it and
//   the first time this weekend pays BIG_COINS coins + BIG_GEMS gems + a
//   Titan badge for that weekend (shown in the camp Museum); after that
//   SMALL_COINS. An unbeaten Titan leaves after TITAN_LIFE s and comes
//   back BACK_AFTER s later; a beaten one is done for that run.
// Badges are kept on this device only (BADGES_KEPT weekends).
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { saveShopProgress } from './Game.js'
import { noteBoss } from './CampMuseum.js'

export const FROM_WAVE = 3
export const FIRST_WAIT = 20
export const BACK_AFTER = 300
export const TITAN_HP = 3000
export const TITAN_LIFE = 420
export const TITAN_SCALE = 4
export const SPEED = 2.4
export const STOMP_R = 9
export const STOMP_DMG = 25
export const STOMP_EVERY = 4
export const STOMP_WINDUP = 1.1
export const ROCK_EVERY = 4.5
export const ROCK_DMG = 18
export const BIG_COINS = 1000
export const BIG_GEMS = 10
export const SMALL_COINS = 200
export const BADGES_KEPT = 52
const SPAWN_DIST = 40
const STOP_R = 4
const ROCK_NEAR = 14
const ROCK_FAR = 60
const ROCK_TIME = 1.4
const ROCK_G = 18
const ROCK_HIT = 1.3
const KEY = 'gayz-titan-v1'
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

// -> this weekend's id (its Saturday, YYYY-MM-DD, the player's own
// time), or '' on a weekday.
export function weekendId(date = new Date()) {
  const day = date.getDay()
  if (day !== 0 && day !== 6) return ''
  const sat = new Date(date.getFullYear(), date.getMonth(), date.getDate() - (day === 0 ? 1 : 0))
  const two = (n) => String(n).padStart(2, '0')
  return `${sat.getFullYear()}-${two(sat.getMonth() + 1)}-${two(sat.getDate())}`
}

// The weekends a Titan was beaten (badges), oldest first. Untrusted.
export function loadTitanBadges() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || '{}')
    const list = Array.isArray(d?.badges) ? d.badges : []
    return [...new Set(list.filter((x) => typeof x === 'string' && DAY_RE.test(x)))].sort().slice(-BADGES_KEPT)
  } catch {
    return []
  }
}

function saveBadges(badges) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ badges }))
  } catch { /* not kept */ }
}

export class TitanBoss {
  constructor(survival) {
    this.s = survival
    this.d = null
    this.rocks = []
    this.rings = []
    // Tests: true / false to say it is / isn't a weekend (null: the clock).
    this.force = null
    this.clear()
  }

  get B() {
    return this.s.B
  }

  // This weekend's id, or '' (weekday).
  weekend() {
    if (this.force === true) return weekendId(new Date(2026, 10, 28))
    if (this.force === false) return ''
    return weekendId()
  }

  // Could it come now? (Waves going, alone or the host, no other boss,
  // not a new player's calm first 5 minutes - BuildSurvival._calmStart.)
  possible() {
    const s = this.s
    const net = s.net
    return !!this.weekend() && !this.d && !this.beaten && !s._calmStart?.('titan') && s.wave >= FROM_WAVE && !s.cfg?.noZombies && !s.td && !s.escape && !s.party && !s.moon?.on && !s.training && !s.speedrun && !s.dragon?.d && (!net || net.isHost)
  }

  // Alone or the host, every frame (BuildSurvival._updateWorld).
  update(dt) {
    const s = this.s
    if (this.mirror) return
    if (!this.announced && !s._calmStart?.('titan') && this.weekend() && s.wave >= 1 && !s.cfg?.noZombies && !s.party && !s.td && !s.escape && !s.training) {
      this.announced = true
      s._message(t('titanWeekendOn'), 6)
    }
    if (this.d) {
      if (!this._step(dt)) this._gone()
      return
    }
    if (!this.possible()) return
    this.wait -= dt
    if (this.wait <= 0) this.start()
  }

  // The Titan comes now. `at`: { x, z } there (tests). -> true if it came.
  start(at = null) {
    const s = this.s
    if (this.d) return false
    const me = s.bodyPos()
    let spot = at
    for (let i = 0; i < 12 && !spot; i++) {
      const a = Math.random() * Math.PI * 2
      const x = me.x + Math.cos(a) * SPAWN_DIST
      const z = me.z + Math.sin(a) * SPAWN_DIST
      if (s.camp?.inside?.(x, z, 6)) continue
      spot = { x, z }
    }
    if (!spot) spot = { x: me.x + SPAWN_DIST, z: me.z }
    this._make(spot.x, spot.z)
    s._message(t('titanAppears'), 6)
    return true
  }

  _make(x, z) {
    const s = this.s
    const me = s.bodyPos()
    const y = s._groundUnder(x, me.y + 40, z)
    this.d = { x, y, z, h: 0, hp: TITAN_HP, left: TITAN_LIFE, stompIn: 2, wind: 0, rockIn: 3, dying: 0, flash: 0, t: 0, walk: 0 }
    this._mesh()
    this._bar(true)
    try { audioEngine.playSpecial?.('shout') } catch { /* no audio */ }
  }

  // It went (left, or fell and finished falling).
  _gone() {
    const left = this.d && !this.d.dying
    this._remove()
    if (left) {
      this.s._message(t('titanLeaves'), 4)
      this.wait = BACK_AFTER
    }
  }

  // --- on a server ---

  snapshot() {
    const d = this.d
    if (!d || this.mirror) return null
    return { x: +d.x.toFixed(2), z: +d.z.toFixed(2), h: +d.h.toFixed(3), hp: Math.max(0, Math.round(d.hp)), dy: d.dying ? 1 : 0 }
  }

  applySnapshot(n) {
    if (!n) {
      if (this.mirror && this.d && !this.d.dying) this._remove()
      return
    }
    if (this.d && !this.mirror) return
    if (!this.d) {
      this.mirror = true
      this._make(n.x, n.z)
      this.s._message(t('titanAppears'), 6)
    }
    const d = this.d
    d.netX = n.x
    d.netZ = n.z
    d.netH = n.h
    if (!d.dying) d.hp = Math.min(d.hp, n.hp)
    if (n.dy && !d.dying) this._slain()
  }

  mirrorUpdate(dt) {
    if (!this.mirror || !this.d) return
    if (this.s.net?.isHost || !this._step(dt)) this._remove()
  }

  remoteHit(h) {
    const d = this.d
    if (!d || d.dying || this.mirror) return
    d.hp -= Number(h.dmg) || 0
    d.flash = 0.12
    if (d.hp <= 0) this._slain()
  }

  // --- the model ---

  _mesh() {
    const B = this.B
    const g = new THREE.Group()
    const body = new THREE.Group()
    body.scale.setScalar(TITAN_SCALE)
    g.add(body)
    this._mats = []
    const mat = (color, basic = false) => {
      const m = basic ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color })
      if (!basic) this._mats.push(m)
      return m
    }
    const skin = mat(0x5f8a4a)
    const dark = mat(0x3f6232)
    const shirt = mat(0x6a3a2a)
    const pants = mat(0x34305a)
    const stone = mat(0x77757a)
    const eye = mat(0xff3a2a, true)
    const box = (w, h, dd, m, x, y, z, parent = body) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, dd * B), m)
      mesh.position.set(x * B, y * B, z * B)
      parent.add(mesh)
      return mesh
    }
    const pivot = (x, y, z) => {
      const p = new THREE.Group()
      p.position.set(x * B, y * B, z * B)
      body.add(p)
      return p
    }
    // Legs on hip pivots (they swing as it walks).
    this._legs = [-0.24, 0.24].map((x) => {
      const p = pivot(x, 0.8, 0)
      box(0.4, 0.8, 0.42, pants, 0, -0.4, 0, p)
      box(0.44, 0.14, 0.5, dark, 0, -0.75, 0.04, p)
      return p
    })
    // Body: a torn shirt, a belt, rocky shoulder plates.
    box(1, 0.82, 0.56, shirt, 0, 1.2, 0)
    box(1.02, 0.1, 0.58, dark, 0, 0.84, 0)
    box(0.3, 0.2, 0.05, skin, 0.2, 1.05, 0.29)
    for (const x of [-0.58, 0.58]) box(0.36, 0.22, 0.62, stone, x, 1.62, 0)
    // Head: big jaw, glowing red eyes, a stony crown.
    const head = new THREE.Group()
    head.position.set(0, 1.62 * B, 0.04 * B)
    body.add(head)
    box(0.58, 0.56, 0.56, skin, 0, 0.3, 0, head)
    box(0.5, 0.14, 0.5, dark, 0, 0.04, 0.06, head)
    for (const x of [-0.13, 0.13]) box(0.12, 0.08, 0.02, eye, x, 0.38, 0.29, head)
    for (const x of [-0.2, 0, 0.2]) box(0.1, 0.16, 0.1, stone, x, 0.64, 0, head)
    this._head = head
    // Arms on shoulder pivots, held out in front like a zombie.
    this._arms = [-0.64, 0.64].map((x) => {
      const p = pivot(x, 1.55, 0)
      box(0.3, 0.86, 0.32, skin, 0, -0.4, 0, p)
      box(0.32, 0.3, 0.34, shirt, 0, -0.05, 0, p)
      p.rotation.x = -1.25
      return p
    })
    this._group = g
    this.s.bm.scene.add(g)
  }

  _bar(on) {
    let el = this._barEl
    if (!el && on) {
      el = this._barEl = document.createElement('div')
      el.id = 'titan-bar'
      const name = document.createElement('span')
      name.className = 'titan-name'
      const track = document.createElement('div')
      track.className = 'titan-track'
      track.appendChild(document.createElement('i'))
      el.append(name, track)
      document.body.appendChild(el)
    }
    if (!el) return
    el.style.display = on ? 'flex' : 'none'
    if (!on || !this.d) return
    el.firstChild.textContent = t('titanName')
    el.querySelector('i').style.width = `${Math.max(0, (this.d.hp / TITAN_HP) * 100)}%`
  }

  // --- every frame ---

  // -> false when it's gone (left, or done falling).
  _step(dt) {
    const d = this.d
    if (!d) return false
    const s = this.s
    const B = this.B
    d.t += dt
    if (d.dying) {
      // It topples over backwards.
      d.dying += dt
      this._group.rotation.x = -Math.min(Math.PI / 2, d.dying * 1.2)
      this._rocks(dt)
      this._ringsStep(dt)
      if (d.dying > 1.3 && !d.thud) {
        d.thud = true
        s._shake?.(8)
        try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
      }
      if (d.dying > 3) {
        this._group.visible = false
        this._bar(false)
      }
      return d.dying < 4
    }
    if (!this.mirror) d.left -= dt
    const me = s.bodyPos()
    const meDist = Math.hypot(me.x - d.x, me.z - d.z)
    // Walking: after the nearest player (a copy follows the host's).
    let moving = false
    if (this.mirror) {
      if (d.netX !== undefined) {
        const k = Math.min(1, dt * 4)
        moving = Math.hypot(d.netX - d.x, d.netZ - d.z) > 0.05
        d.x += (d.netX - d.x) * k
        d.z += (d.netZ - d.z) * k
        d.h += Math.atan2(Math.sin(d.netH - d.h), Math.cos(d.netH - d.h)) * k
      }
    } else if (!d.wind) {
      let goal = null
      let best = Infinity
      for (const p of s._targets?.() || []) {
        const dist = Math.hypot(p.x - d.x, p.z - d.z)
        if (dist < best) {
          best = dist
          goal = p
        }
      }
      if (goal) {
        d.h = Math.atan2(goal.x - d.x, goal.z - d.z)
        if (best > STOP_R) {
          const step = Math.min(best - STOP_R, SPEED * dt)
          d.x += Math.sin(d.h) * step
          d.z += Math.cos(d.h) * step
          moving = true
        }
      }
    }
    // Stand on the ground under it (eased, so steps aren't jumps).
    const gy = s._groundUnder(d.x, d.y + 12, d.z)
    d.y += (gy - d.y) * Math.min(1, dt * 5)
    if (moving) d.walk += dt * 3.2
    const swing = moving ? Math.sin(d.walk) * 0.45 : 0
    this._legs[0].rotation.x = swing
    this._legs[1].rotation.x = -swing
    // Stomp: lift a foot (the ring shows how far), then slam it down.
    d.stompIn -= dt
    if (!d.wind && d.stompIn <= 0 && meDist < STOMP_R && !s.dead) {
      d.wind = STOMP_WINDUP
      d.stompIn = STOMP_EVERY
      this._warnRing = this._ring(STOMP_R, 0xff3a2a, 0.35, STOMP_WINDUP)
      try { audioEngine.playSpecial?.('warn') } catch { /* no audio */ }
    }
    if (d.wind) {
      d.wind = Math.max(0, d.wind - dt)
      this._legs[1].rotation.x = -0.9 * (1 - d.wind / STOMP_WINDUP)
      for (const a of this._arms) a.rotation.x = -1.25 - 0.8 * (1 - d.wind / STOMP_WINDUP)
      if (!d.wind) this._stomp()
    } else {
      for (const [i, a] of this._arms.entries()) a.rotation.x = -1.25 + Math.sin(d.t * 2 + i) * 0.12
    }
    // Boulders at you when you keep your distance.
    d.rockIn -= dt
    if (d.rockIn <= 0 && !d.wind && !s.dead && meDist > ROCK_NEAR && meDist < ROCK_FAR) {
      d.rockIn = ROCK_EVERY
      this._throw(me)
    }
    this._rocks(dt)
    this._ringsStep(dt)
    d.flash = Math.max(0, d.flash - dt)
    for (const m of this._mats) m.emissive?.setHex(d.flash > 0 ? 0x5a1a00 : 0)
    this._group.position.set(d.x * B, d.y * B, d.z * B)
    this._group.rotation.set(0, d.h, 0)
    this._bar(!s.dead)
    return d.left > 0
  }

  _stomp() {
    const s = this.s
    const d = this.d
    const me = s.bodyPos()
    this._ring(STOMP_R, 0xffe0a0, 0.7, 0.5, true)
    s._shake?.(6)
    try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
    // On the ground inside the ring: hurt. In the air: safe.
    if (!s.dead && Math.hypot(me.x - d.x, me.z - d.z) < STOMP_R && s.bm.tryMode?.onGround !== false) s._hurtPlayer(STOMP_DMG, d, 'titan')
  }

  // A flat ring on the ground round it. grow: it spreads out from the foot.
  _ring(r, color, opacity, life, grow = false) {
    const d = this.d
    const B = this.B
    const mesh = new THREE.Mesh(new THREE.RingGeometry((r - 0.6) * B, r * B, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }))
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(d.x * B, (d.y + 0.08) * B, d.z * B)
    this.s.bm.scene.add(mesh)
    const ring = { mesh, life, max: life, grow, opacity }
    this.rings.push(ring)
    return ring
  }

  _ringsStep(dt) {
    for (const r of this.rings) {
      r.life -= dt
      const k = Math.max(0, r.life / r.max)
      r.mesh.material.opacity = r.grow ? r.opacity * k : r.opacity * (0.6 + 0.4 * Math.sin(r.life * 18))
      if (r.grow) r.mesh.scale.setScalar(0.2 + 0.8 * (1 - k))
    }
    for (const r of this.rings.filter((x) => x.life <= 0)) this._drop(r.mesh)
    this.rings = this.rings.filter((x) => x.life > 0)
  }

  _throw(me) {
    const d = this.d
    const B = this.B
    const from = new THREE.Vector3(d.x, d.y + 2.2 * TITAN_SCALE, d.z)
    const v = new THREE.Vector3((me.x - from.x) / ROCK_TIME, (me.y + 1 - from.y + 0.5 * ROCK_G * ROCK_TIME * ROCK_TIME) / ROCK_TIME, (me.z - from.z) / ROCK_TIME)
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.2 * B, 1.2 * B, 1.2 * B), new THREE.MeshLambertMaterial({ color: 0x6e6a66 }))
    this.s.bm.scene.add(mesh)
    this.rocks.push({ p: from, v, mesh, left: 4 })
    for (const a of this._arms) a.rotation.x = -2.6
    try { audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
  }

  _rocks(dt) {
    const s = this.s
    const B = this.B
    const me = s.bodyPos()
    for (const r of this.rocks) {
      r.left -= dt
      r.v.y -= ROCK_G * dt
      r.p.addScaledVector(r.v, dt)
      r.mesh.position.set(r.p.x * B, r.p.y * B, r.p.z * B)
      r.mesh.rotation.x += dt * 5
      r.mesh.rotation.z += dt * 3
      const hit = !s.dead && Math.hypot(r.p.x - me.x, r.p.z - me.z) < ROCK_HIT && r.p.y > me.y - 0.4 && r.p.y < me.y + 2.3
      const solid = r.v.y < 0 && s._solid(Math.floor(r.p.x), Math.floor(r.p.y), Math.floor(r.p.z))
      if (hit) s._hurtPlayer(ROCK_DMG, r.p, 'titan')
      if (hit || solid) {
        r.left = 0
        s._fx?.confetti?.(r.p.x * B, r.p.y * B, r.p.z * B)
        try { audioEngine.playSpecial?.('crumble') } catch { /* no audio */ }
      }
    }
    for (const r of this.rocks.filter((x) => x.left <= 0)) this._drop(r.mesh)
    this.rocks = this.rocks.filter((x) => x.left > 0)
  }

  // A shot (BuildSurvival.shoot): did it hit the Titan? -> true if so.
  shoot(ray, reach, damage) {
    const d = this.d
    if (!d || d.dying) return false
    const B = this.B
    const S = TITAN_SCALE
    const head = this._head.getWorldPosition(new THREE.Vector3())
    head.y += 0.3 * S * B
    const body = new THREE.Vector3(d.x * B, (d.y + 1.05 * S) * B, d.z * B)
    const hits = [[body, 0.75 * S], [head, 0.36 * S]].map(([c, r]) => {
      const p = ray.intersectSphere(new THREE.Sphere(c, r * B), new THREE.Vector3())
      return p ? p.distanceTo(ray.origin) : Infinity
    })
    const dist = Math.min(...hits)
    if (dist > reach) return false
    const amount = damage * (hits[1] <= hits[0] ? 2 : 1)
    d.hp -= amount
    d.flash = 0.12
    this.s.damageNumbers?.show(d.x, d.y + 2.2 * S, d.z, amount)
    if (this.mirror) {
      this.s.net?.queueHit?.('x2', amount)
      return true
    }
    if (d.hp <= 0) this._slain()
    return true
  }

  _slain() {
    const s = this.s
    const d = this.d
    d.dying = 0.01
    d.wind = 0
    this.beaten = true
    this._warnRing && (this._warnRing.life = 0)
    // The first Titan this weekend: the big prize and a badge.
    const week = this.weekend() || weekendId()
    const badges = loadTitanBadges()
    const first = !!week && !badges.includes(week)
    const coins = first ? BIG_COINS : SMALL_COINS
    const gems = first ? BIG_GEMS : 0
    if (first) saveBadges([...badges, week].slice(-BADGES_KEPT))
    s.coins = (s.coins || 0) + coins
    s._coinStat?.('campIn', 'places', coins)
    s._renderHud?.()
    const game = s.bm.game
    if (game && gems) {
      game.gems = (game.gems || 0) + gems
      saveShopProgress(game)
      game._renderCurrencyBar?.()
    }
    s.bosses = (s.bosses || 0) + 1
    noteBoss('titan')
    s._message(first ? t('titanSlainBadge', { c: coins, g: gems }) : t('titanSlain', { c: coins }), 7)
    try { audioEngine.playSpecial?.('firework') } catch { /* no audio */ }
    s._fx?.confetti?.(d.x * this.B, (d.y + 4) * this.B, d.z * this.B)
  }

  _drop(mesh) {
    mesh.removeFromParent()
    mesh.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.dispose()
      o.material.dispose()
    })
  }

  // The Titan, its rocks and rings go (the run's state stays).
  _remove() {
    for (const r of this.rocks) this._drop(r.mesh)
    for (const r of this.rings) this._drop(r.mesh)
    this.rocks = []
    this.rings = []
    this._warnRing = null
    if (this._group) this._drop(this._group)
    this._group = null
    this._bar(false)
    this.d = null
    this.mirror = false
  }

  // I died (BuildSurvival._die): the boss bar isn't drawn over the end
  // card; on a server it's back when I respawn (_step shows it).
  onDeath() {
    this._bar(false)
  }

  // A new run (BuildSurvival.start) or leaving it.
  clear() {
    this._remove()
    this.wait = FIRST_WAIT
    this.beaten = false
    this.announced = false
  }
}
