// Bandits (2026-12-03, sixth idea list #4): a gang of armed raiders who
// loot crates. Owned by BuildSurvival (`s.bandits`), stepped from
// _updateWorld (alone, or as a server's host); the others on a server get
// a copy (snapshot `bandits`, like TitanBoss.js).
//
// - Homepage games from wave FROM_WAVE: each wave has a CHANCE of a gang
//   (GANG people, one more from BIG_FROM wave) arriving ARRIVE_AFTER s in,
//   SPAWN_DIST blocks away. They walk toward the nearest player and empty
//   every Loot Chest they pass (LOOT_R) - each one goes in their bag.
// - TALK_R blocks from you they stop and demand a toll (a card: Pay or
//   Fight, keys Y / N, tap on phones). Pay = they take the coins and walk
//   off. Fight (or no answer in ANSWER_S s, or a shot at one) = they keep
//   their distance and shoot at whoever is nearest, only with a clear line.
// - Beat them all: their bag is yours - coins (BAG_BASE + BAG_PER_CHEST
//   for every chest they emptied), ammo and health like a Loot Chest.
// - They're people, not mobs: 2 blocks tall, a camp person's skin with a
//   red mask and a gun, a name tag, a health bar after a hit (MobHealthBars).
//   Zombies leave them alone.
// - On a server: the host runs them and decides; the toll card is only
//   for the host (a gang that reaches a guest first just fights). Guests'
//   shots go to the host as hits `x4_<i>`.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { makePerson, disposePerson } from './NpcPeople.js'
import { ammoFor } from './PlayWeapons.js'
import { HEAD_MULT, ZOMBIE_HALF, ZOMBIE_HEIGHT, CHEST_LOOT } from './BuildSurvival.js'

// Guessed numbers.
export const FROM_WAVE = 2
export const CHANCE = 0.35
export const ARRIVE_AFTER = 20
export const GANG = 3
export const BIG_FROM = 6
export const HP = 80
export const SPEED = 3.2
export const TALK_R = 14
export const ANSWER_S = 15
export const TOLL_BASE = 50
export const TOLL_PER_WAVE = 20
export const GUN_RANGE = 30
export const SHOT_EVERY = 1.8 // seconds, +- a bit
export const SHOT_DMG = 7
export const SHOT_HIT = 0.5 // chance a shot with a clear line hits
export const LOOT_R = 6
export const BAG_BASE = 60
export const BAG_PER_CHEST = 40
const SPAWN_DIST = 38
const KEEP_NEAR = 9 // fighting: back off when closer than this...
const KEEP_FAR = 16 // ...close in when further than this
const LEAVE_S = 14
const LOOT_EVERY = 1
const DEAD_S = 2.2

export function tollFor(wave) {
  return TOLL_BASE + TOLL_PER_WAVE * Math.max(0, wave)
}

export class Bandits {
  constructor(survival) {
    this.s = survival
    this.list = []
    this.tracers = []
    this.mode = null // 'walk' | 'demand' | 'fight' | 'leave' (null: none)
    this.mirror = false
    // Tests: true / false forces the wave's roll.
    this.force = null
    this._card = null
    this._keys = (e) => this._onKey(e)
    window.addEventListener('keydown', this._keys, true)
    this.clear()
  }

  get B() {
    return this.s.B
  }

  // Can bandits come in this game at all?
  get allowed() {
    const s = this.s
    return !!s.fromMenu && !s.party && !s.td && !s.escape && !s.training && !s.goldFog && !s.speedrun && !s.cfg?.noZombies && !s.moon?.on && (!s.net || s.net.isHost)
  }

  get alive() {
    return this.list.filter((b) => !b.dead)
  }

  // --- alone or the host, every frame (BuildSurvival._updateWorld) ---

  update(dt) {
    const s = this.s
    if (this.mirror) return
    if (s.wave !== this._wave) {
      this._wave = s.wave
      this._rolled = false
      this.wait = ARRIVE_AFTER
    }
    if (this.list.length) {
      this._step(dt)
      return
    }
    if (!this.allowed || this._rolled || s.wave < FROM_WAVE) return
    // Not in a new player's calm first 5 minutes; the wait starts after.
    if (s._calmStart?.('bandits')) return
    this.wait -= dt
    if (this.wait > 0) return
    this._rolled = true
    if (this.force === false) return
    if (this.force === true || Math.random() < CHANCE) this.start()
  }

  // A gang comes now. `at`: { x, z } (tests). -> true if it came.
  start(at = null, n = null) {
    const s = this.s
    if (this.list.length) return false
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
    const count = n ?? GANG + (s.wave >= BIG_FROM ? 1 : 0)
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2
      this._make(i, spot.x + Math.cos(a) * 1.6, spot.z + Math.sin(a) * 1.6, me.y)
    }
    this.mode = 'walk'
    this.chests = 0
    this.toll = tollFor(s.wave)
    this._lootIn = 0
    this._toldLoot = false
    s._message(t('banditsComing'), 6)
    try { audioEngine.playSpecial?.('shout') } catch { /* no audio */ }
    return true
  }

  _make(i, x, z, nearY) {
    const s = this.s
    const y = s._groundUnder(x, nearY + 30, z)
    const p = makePerson(s, { x, y, z }, t('banditName'), (body) => this._dress(b, body))
    const b = { i, x, y, z, h: 0, hp: HP, maxHealth: HP, p, group: p.group, tag: p.group.children[0] || null, shotIn: 1 + Math.random() * SHOT_EVERY, walk: 0, side: Math.random() < 0.5 ? 1 : -1, flash: 0, dead: 0, fired: 0 }
    this.list.push(b)
    return b
  }

  // The red mask and the gun in the right hand.
  _dress(b, body) {
    const head = body.children.find((c) => c.userData?.isHead)
    const red = new THREE.MeshLambertMaterial({ color: 0xb3202a })
    const black = new THREE.MeshLambertMaterial({ color: 0x1d1d22 })
    if (head) {
      const mask = new THREE.Mesh(new THREE.BoxGeometry(8.6, 3.4, 8.6), red)
      mask.position.y = -1.6
      head.add(mask)
    }
    const arm = body.limbPivots?.armR
    if (arm) {
      const gun = new THREE.Mesh(new THREE.BoxGeometry(2, 8, 3), black)
      gun.position.set(0, -14, 0.5)
      arm.add(gun)
      arm.rotation.x = -1.4
    }
    b.limbs = body.limbPivots || null
  }

  // Everything: walking in, looting, the toll, the fight, leaving.
  _step(dt) {
    const s = this.s
    const targets = s._targets?.() || []
    for (const b of this.list) {
      if (b.dead) {
        b.dead += dt
        continue
      }
      // The nearest player.
      let goal = null
      let best = Infinity
      for (const p of targets) {
        const d = Math.hypot(p.x - b.x, p.z - b.z)
        if (d < best) {
          best = d
          goal = p
        }
      }
      b.goal = goal
      b.dist = best
      let move = 0
      let dir = b.h
      if (this.mode === 'leave') {
        const me = s.bodyPos()
        dir = Math.atan2(b.x - me.x, b.z - me.z)
        move = SPEED
      } else if (goal) {
        dir = Math.atan2(goal.x - b.x, goal.z - b.z)
        if (this.mode === 'walk') move = best > TALK_R - 2 ? SPEED : 0
        else if (this.mode === 'fight') {
          if (best > KEEP_FAR) move = SPEED
          else if (best < KEEP_NEAR) move = -SPEED * 0.8
          else {
            // Sidestep while shooting.
            this._walk(b, dir + (Math.PI / 2) * b.side, SPEED * 0.4, dt)
            if (Math.random() < dt * 0.3) b.side = -b.side
          }
        }
        b.h = dir
      }
      if (move) this._walk(b, move > 0 ? dir : dir + Math.PI, Math.abs(move), dt)
      if (this.mode === 'leave') b.h = dir
      if (this.mode === 'fight' && goal && !s.dead) this._shootAt(b, goal, dt)
    }
    // Walking in: they empty the Loot Chests they pass, then stop and talk.
    if (this.mode === 'walk') {
      this._lootIn -= dt
      if (this._lootIn <= 0) {
        this._lootIn = LOOT_EVERY
        this._loot()
      }
      const near = this.alive.find((b) => b.goal && b.dist <= TALK_R)
      if (near) {
        // On a server, a gang that reaches a guest first just fights.
        if (near.goal.remote || s.dead) this.fight()
        else this._demand()
      }
    }
    if (this.mode === 'demand') {
      this.answerLeft -= dt
      this._drawCard()
      if (this.answerLeft <= 0) this.fight()
    }
    if (this.mode === 'leave') {
      this.leaveLeft -= dt
      if (this.leaveLeft <= 0) {
        this._remove()
        return
      }
    }
    this._tracersStep(dt)
    this._draw(dt)
    // All down: the bag is yours. (Bodies fade out first.)
    if (this.list.length && !this.alive.length && this.mode !== 'leave' && this.mode !== 'won') this._beaten()
    if (this.mode === 'won' && this.list.every((b) => b.dead > DEAD_S)) this._remove()
  }

  // A step along the ground: up a block at most; a wall turns them aside.
  _walk(b, dir, speed, dt) {
    const s = this.s
    const step = speed * dt
    for (const turn of [0, 0.9, -0.9, 1.8, -1.8]) {
      const nx = b.x + Math.sin(dir + turn) * step
      const nz = b.z + Math.cos(dir + turn) * step
      const gy = s._groundUnder(nx, b.y + 1.4, nz)
      if (gy > b.y + 1.2 || gy < b.y - 6) continue
      if (s._solid(Math.floor(nx), Math.floor(gy + 1), Math.floor(nz))) continue
      b.x = nx
      b.z = nz
      b.y += (gy - b.y) * Math.min(1, dt * 10)
      b.walk += dt * speed * 2.2
      return true
    }
    return false
  }

  _loot() {
    const s = this.s
    const bm = s.bm
    for (const b of this.alive) {
      const cx = Math.floor(b.x)
      const cy = Math.floor(b.y)
      const cz = Math.floor(b.z)
      for (let x = cx - LOOT_R; x <= cx + LOOT_R; x++) {
        for (let z = cz - LOOT_R; z <= cz + LOOT_R; z++) {
          for (let y = cy - 3; y <= cy + 4; y++) {
            const key = `${x},${y},${z}`
            if (bm._blocks.get(key) !== 'lootchest' || s._chestsUsed?.has(key) || s.keys?.chest === key) continue
            s._chestsUsed?.add(key)
            this.chests++
            s._message(t(this._toldLoot ? 'banditsLootedMore' : 'banditsLooted', { n: this.chests }), 3)
            this._toldLoot = true
          }
        }
      }
    }
  }

  // --- the toll ---

  _demand() {
    this.mode = 'demand'
    this.answerLeft = ANSWER_S
    this._cardKey = ''
    this._drawCard()
    try { audioEngine.playSpecial?.('warn') } catch { /* no audio */ }
    // The cursor is freed so the card's buttons can be clicked.
    try { document.exitPointerLock() } catch { /* not locked */ }
  }

  canPay() {
    return (this.s.coins || 0) >= this.toll
  }

  pay() {
    const s = this.s
    if (this.mode !== 'demand' || !this.canPay()) return false
    s.coins -= this.toll
    s._coinStat?.('campOut', 'bandits', this.toll)
    s._renderHud?.()
    s._message(t('banditsPaid', { c: this.toll }), 5)
    this.mode = 'leave'
    this.leaveLeft = LEAVE_S
    this._drawCard()
    this._relock()
    return true
  }

  fight() {
    if (this.mode === 'fight' || this.mode === 'won' || !this.list.length) return
    const was = this.mode
    this.mode = 'fight'
    this._drawCard()
    this.s._message(t('banditsFight'), 4)
    if (was === 'demand') this._relock()
  }

  _relock() {
    const s = this.s
    if (s.bm.pickerOpen || s.dead) return
    try { s.bm.renderer.domElement.requestPointerLock()?.catch(() => {}) } catch { /* not available */ }
  }

  _onKey(e) {
    if (this.mode !== 'demand' || this.mirror || e.repeat || !this.s.active) return
    if (e.code !== 'KeyY' && e.code !== 'KeyN') return
    e.preventDefault()
    e.stopPropagation()
    if (e.code === 'KeyY') {
      if (!this.pay()) this.s._message(t('banditsNoCoins'), 2.5)
    } else this.fight()
  }

  // The Pay / Fight card. On the page, over the phone's touch layer (z 18).
  _drawCard() {
    const show = this.mode === 'demand' && this.s.active && !this.s.dead
    if (!this._card && show) {
      const el = document.createElement('div')
      el.id = 'bandit-card'
      for (const ev of ['pointerdown', 'mousedown', 'click', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation())
      el.innerHTML = '<div class="bandit-title"></div><div class="bandit-say"></div><div class="bandit-btns"><button type="button" data-b="pay"></button><button type="button" data-b="fight"></button></div><div class="bandit-keys"></div>'
      for (const btn of el.querySelectorAll('button')) {
        btn.addEventListener('click', (e) => {
          e.stopPropagation()
          if (btn.dataset.b === 'pay') this.pay()
          else this.fight()
        })
      }
      document.body.appendChild(el)
      this._card = el
    }
    const el = this._card
    if (!el) return
    el.style.display = show ? '' : 'none'
    if (!show) return
    const left = Math.max(0, Math.ceil(this.answerLeft))
    const key = `${this.toll}|${this.canPay()}|${left}`
    if (key === this._cardKey) return
    this._cardKey = key
    el.querySelector('.bandit-title').textContent = t('banditsTitle')
    el.querySelector('.bandit-say').textContent = t('banditsDemand', { c: this.toll, n: this.chests })
    const [pay, fight] = el.querySelectorAll('button')
    pay.textContent = this.canPay() ? t('banditsPay', { c: this.toll }) : t('banditsNoCoins')
    pay.disabled = !this.canPay()
    fight.textContent = t('banditsFightBtn', { s: left })
    el.querySelector('.bandit-keys').textContent = t('banditsKeys')
  }

  // --- the fight ---

  _shootAt(b, goal, dt) {
    const s = this.s
    b.shotIn -= dt
    if (b.shotIn > 0 || b.dist > GUN_RANGE) return
    b.shotIn = SHOT_EVERY * (0.75 + Math.random() * 0.5)
    const from = { x: b.x, y: b.y + 1.5, z: b.z }
    const to = { x: goal.x, y: goal.y + 1.4, z: goal.z }
    if (!this._clear(from, to)) {
      b.shotIn = 0.5
      return
    }
    b.fired++
    const hit = Math.random() < SHOT_HIT
    // A miss goes a little wide.
    const end = hit ? to : { x: to.x + (Math.random() - 0.5) * 2.5, y: to.y + (Math.random() - 0.3) * 1.5, z: to.z + (Math.random() - 0.5) * 2.5 }
    this._tracer(from, end)
    try { audioEngine.playShot?.('pistol', b.dist > 15) } catch { /* no audio */ }
    if (!hit) return
    if (goal.remote) s.net?.queueHurt?.(goal.remote, SHOT_DMG)
    else s._hurtPlayer(SHOT_DMG, from, 'bandit')
  }

  // Nothing solid between two points (steps of half a block).
  _clear(a, b) {
    const s = this.s
    const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
    const n = Math.ceil(d / 0.5)
    for (let k = 1; k < n; k++) {
      const f = k / n
      if (s._solid(Math.floor(a.x + (b.x - a.x) * f), Math.floor(a.y + (b.y - a.y) * f), Math.floor(a.z + (b.z - a.z) * f))) return false
    }
    return true
  }

  _tracer(a, b) {
    const B = this.B
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x * B, a.y * B, a.z * B), new THREE.Vector3(b.x * B, b.y * B, b.z * B)])
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffd060, transparent: true, opacity: 0.9 }))
    this.s.bm.scene.add(line)
    this.tracers.push({ line, left: 0.09 })
  }

  _tracersStep(dt) {
    for (const tr of this.tracers) tr.left -= dt
    for (const tr of this.tracers.filter((x) => x.left <= 0)) {
      tr.line.removeFromParent()
      tr.line.geometry.dispose()
      tr.line.material.dispose()
    }
    this.tracers = this.tracers.filter((x) => x.left > 0)
  }

  // A shot (SurvivalGuns.shoot): did it hit a bandit before any zombie?
  // -> true if so.
  shoot(ray, reach, damage) {
    if (!this.list.length) return false
    const B = this.B
    const box = new THREE.Box3()
    const at = new THREE.Vector3()
    const half = ZOMBIE_HALF
    const tall = ZOMBIE_HEIGHT
    let near = null
    for (const b of this.alive) {
      box.min.set((b.x - half) * B, b.y * B, (b.z - half) * B)
      box.max.set((b.x + half) * B, (b.y + tall) * B, (b.z + half) * B)
      if (!ray.intersectBox(box, at)) continue
      const d = at.distanceTo(ray.origin)
      if (d < reach && (!near || d < near.d)) near = { b, d, head: at.y / B > b.y + tall * 0.76 }
    }
    if (!near) return false
    // A zombie in front takes it instead.
    for (const z of this.s.zombies || []) {
      const zh = ZOMBIE_HALF * (z.size || 1) * (z.wide || 1)
      const zt = ZOMBIE_HEIGHT * (z.size || 1) * (z.tall || 1)
      box.min.set((z.x - zh) * B, z.y * B, (z.z - zh) * B)
      box.max.set((z.x + zh) * B, (z.y + zt) * B, (z.z + zh) * B)
      if (ray.intersectBox(box, at) && at.distanceTo(ray.origin) < near.d) return false
    }
    const amount = damage * (near.head ? HEAD_MULT : 1)
    this.s.damageNumbers?.show?.(near.b.x, near.b.y + tall, near.b.z, amount)
    if (this.mirror) {
      near.b.flash = 0.12
      this.s.net?.queueHit?.(`x4_${near.b.i}`, amount)
      return { head: near.head, kill: false }
    }
    const killed = this.hurt(near.b, amount)
    return { head: near.head, kill: killed }
  }

  // -> true if that took it down.
  hurt(b, amount) {
    if (!b || b.dead) return false
    b.hp -= amount
    b.flash = 0.12
    // Shot at: no more talking.
    if (this.mode === 'walk' || this.mode === 'demand' || this.mode === 'leave') this.fight()
    if (b.hp > 0) return false
    b.hp = 0
    b.dead = 0.01
    this.s._earn?.(15, 'kills')
    return true
  }

  // A guest's shot (SurvivalNet._applyRemoteHits).
  remoteHit(h) {
    if (this.mirror) return
    const i = Number(String(h.id).split('_')[1])
    this.hurt(this.list.find((b) => b.i === i), Number(h.dmg) || 0)
  }

  _beaten() {
    const s = this.s
    this.mode = 'won'
    this._drawCard()
    const coins = BAG_BASE + BAG_PER_CHEST * this.chests
    s._earn?.(coins, 'bandits')
    const ammo = ammoFor(s.weaponId, CHEST_LOOT.ammo)
    if (Number.isFinite(s.reserve)) s.reserve += ammo
    s.health = Math.min(s.maxHealth, s.health + CHEST_LOOT.health)
    s._renderHud?.()
    s._message(t('banditsBeaten', { c: coins, ammo, hp: CHEST_LOOT.health }), 6)
    try { audioEngine.playSpecial?.('firework') } catch { /* no audio */ }
  }

  // --- drawing (everyone) ---

  _draw(dt) {
    const B = this.B
    for (const b of this.list) {
      const g = b.group
      g.position.set(b.x * B, b.y * B, b.z * B)
      if (b.dead) {
        g.rotation.set(-Math.min(Math.PI / 2, b.dead * 3), b.h, 0, 'YXZ')
        if (b.dead > DEAD_S) g.visible = false
        continue
      }
      g.rotation.set(0, b.h, 0)
      b.flash = Math.max(0, b.flash - dt)
      const L = b.limbs
      if (L) {
        const swing = Math.sin(b.walk) * 0.6
        L.legR.rotation.x = swing
        L.legL.rotation.x = -swing
        L.armL.rotation.x = -swing * 0.6
      }
      g.traverse((o) => {
        if (!o.isMesh || !o.material?.emissive) return
        if (b.flash > 0 && !o.userData.banditFlash) {
          o.userData.banditFlash = true
          o.material = o.material.clone()
        }
        if (o.userData.banditFlash) o.material.emissive.setHex(b.flash > 0 ? 0x661010 : 0)
      })
    }
  }

  // --- on a server ---

  snapshot() {
    if (!this.list.length || this.mirror) return null
    return { m: this.mode, l: this.list.map((b) => [b.i, +b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2), +b.h.toFixed(2), Math.max(0, Math.round(b.hp)), b.dead ? 1 : 0, b.fired % 100]) }
  }

  applySnapshot(n) {
    const s = this.s
    if (!n) {
      if (this.mirror) this._remove()
      return
    }
    if (this.list.length && !this.mirror) return
    if (!this.mirror) {
      this.mirror = true
      s._message(t('banditsComing'), 6)
    }
    if (n.m === 'fight' && this.mode !== 'fight') s._message(t('banditsFight'), 4)
    if (n.m === 'won' && this.mode !== 'won') s._message(t('banditsBeatenGuest'), 5)
    this.mode = n.m
    const me = s.bodyPos()
    for (const [i, x, y, z, h, hp, dead, fired] of n.l || []) {
      let b = this.list.find((o) => o.i === i)
      if (!b) {
        b = this._make(i, x, z, y)
        b.x = x
        b.y = y
        b.fired = fired
      }
      Object.assign(b, { nx: x, ny: y, nz: z, nh: h })
      if (!b.dead) b.hp = Math.min(b.hp, hp)
      if (dead && !b.dead) b.dead = 0.01
      // A new shot from it: a tracer toward me (near enough to show).
      if (fired !== b.fired) {
        b.fired = fired
        if (Math.hypot(me.x - b.x, me.z - b.z) < GUN_RANGE) this._tracer({ x: b.x, y: b.y + 1.5, z: b.z }, { x: me.x + (Math.random() - 0.5) * 2, y: me.y + 1.3, z: me.z + (Math.random() - 0.5) * 2 })
      }
    }
  }

  mirrorUpdate(dt) {
    if (!this.mirror) return
    if (this.s.net?.isHost) return this._remove()
    const k = Math.min(1, dt * 6)
    for (const b of this.list) {
      if (b.nx === undefined || b.dead) continue
      const moved = Math.hypot(b.nx - b.x, b.nz - b.z)
      b.x += (b.nx - b.x) * k
      b.y += (b.ny - b.y) * k
      b.z += (b.nz - b.z) * k
      b.h += Math.atan2(Math.sin(b.nh - b.h), Math.cos(b.nh - b.h)) * k
      if (moved > 0.02) b.walk += dt * SPEED * 2.2
    }
    for (const b of this.list) if (b.dead) b.dead += dt
    this._tracersStep(dt)
    this._draw(dt)
  }

  // Health bars (MobHealthBars.js).
  *hpMobs() {
    for (const b of this.list) yield { m: b, hp: b.hp, max: HP, group: b.group, tag: b.tag, off: !!b.dead }
  }

  // --- clean-up ---

  _remove() {
    for (const b of this.list) disposePerson(b.p)
    for (const tr of this.tracers) {
      tr.line.removeFromParent()
      tr.line.geometry.dispose()
      tr.line.material.dispose()
    }
    this.list = []
    this.tracers = []
    const wasLeave = this.mode === 'leave'
    this.mode = null
    this.mirror = false
    this._drawCard()
    if (wasLeave && this.s.active) this.s._message(t('banditsGone'), 3)
  }

  // I died (BuildSurvival._die): the card goes.
  onDeath() {
    if (this._card) this._card.style.display = 'none'
  }

  // A new run (BuildSurvival.start) or leaving it.
  clear() {
    this._remove()
    this._wave = -1
    this._rolled = false
    this.wait = ARRIVE_AFTER
    this.chests = 0
    this.toll = 0
  }
}
