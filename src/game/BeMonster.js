// Be the Monster (2026-12-20, Gaymi picked it from the bigger owner-power
// ideas): the owner, dropped into a server (OwnerDropIn.js), plays as one of
// its zombies or bosses - a new one, or the one they look at. Walk, jump and
// bite; the players just see a zombie that's strangely clever. When it's
// beaten (or the owner stops) the camera flies free again.
//
// Two halves in this file, like the God Hand:
//   BeMonster    - the owner's side: moves the body here at once (the same
//                  walls as every zombie) and sends where it is with each
//                  sync ('mon'); bites go out as 'bite' orders
//                  (api/_lib/ownerPowers.js).
//   applyMonster... - the host's side: that zombie has `mon` (the spot to
//                  be at) and no brain of its own; the host does the biting,
//                  with the zombie's own damage. Not heard from for a few
//                  seconds: its brain comes back.
import * as THREE from 'three'
import { t } from './i18n.js'
import { getKeyFor } from './Keybinds.js'
import { SKELETON_KINDS } from './SkeletonModels.js'
import { MONSTER_KINDS } from './ZombieKinds.js'
import { WAVE_KINDS } from './WavePlans.js'
import { lawMult } from './ServerLaws.js'
import { BOTTOM } from './Underground.js'

export const MONSTER_PICKS = [...WAVE_KINDS, 'boss']
// How tough a new one is, times a normal one of its kind.
export const MONSTER_HP = [1, 3, 10]
export const MONSTER_HP_MAX = 50
const SPEED = 4.6 // blocks a second, about a player's walk
const GRAVITY = 25
const JUMP = 9
const FOLLOW = 12
const BITE_REACH = 2.4 // blocks
const BITE_EVERY = 0.9 // seconds
const CAM_BACK = 4.5
const CAM_UP = 1
const WAIT_S = 15 // a new one not seen by then isn't coming

// Its walking speed: quick kinds are quicker, slow ones not painfully slow.
export function monsterSpeed(kind) {
  return SPEED * Math.sqrt((MONSTER_KINDS[kind] || SKELETON_KINDS[kind])?.speed || 1)
}

// --- the host's side ---

// The owner asked for a new one (OwnerPowers.hostOrder).
export function newMonster(s, c, spot) {
  const kind = MONSTER_PICKS.includes(c.kind) ? c.kind : 'zombie'
  const y = s._groundUnder(spot.x, spot.y + 1, spot.z)
  const z = kind === 'boss' ? s._ownerBoss(spot.x, y, spot.z) : s._extraZombie(spot.x, y, spot.z, kind === 'zombie' ? null : kind)
  if (!z) return null
  z.extra = true
  z.health *= Math.max(1, Math.min(MONSTER_HP_MAX, Number(c.hp) || 1))
  z.maxHealth = z.health
  z.monTok = Number(c.tok) || 0
  return z
}

// Which zombie the owner is now, and where (each sync; null = none).
export function applyMonster(s, m) {
  const id = m ? Number(m.id) : 0
  for (const z of s.zombies) if (z.mon && z.id !== id) delete z.mon
  const z = m && s.zombies.find((o) => o.id === id)
  if (z && z.health > 0) z.mon = { x: Number(m.x) || 0, y: Number(m.y) || 0, z: Number(m.z) || 0, r: Number(m.r) || 0 }
}

// SurvivalZombies._updateZombie -> true: the owner is this one.
export function monsterZombie(s, z, dt) {
  if (!z.mon) return false
  z.attackCd -= dt
  z.rise = 0
  z.under = false
  z.hidden = false
  z.burn = 0
  const was = { x: z.x, z: z.z }
  // (Far off, after a fall or a lag: straight there.)
  const k = Math.hypot(z.mon.x - z.x, z.mon.y - z.y, z.mon.z - z.z) > 8 ? 1 : 1 - Math.exp(-FOLLOW * dt)
  z.x += (z.mon.x - z.x) * k
  z.y += (z.mon.y - z.y) * k
  z.z += (z.mon.z - z.z) * k
  z.vx = z.vz = z.vy = 0
  z.onGround = true
  if (z.y < BOTTOM - 16) {
    z.lost = true
    z.health = 0
  }
  s._drawZombie(z, dt, dt > 0 ? Math.hypot(z.x - was.x, z.z - was.z) / dt : 0)
  z.group.rotation.y = z.mon.r
  return true
}

// 'bite': the nearest player in reach, with the zombie's usual bite.
export function monsterBite(s, id) {
  const z = s.zombies.find((o) => o.id === Number(id) && o.health > 0)
  if (!z?.mon || z.attackCd > 0) return false
  const people = s._targets().filter((p) => !(p.remote && (s.net || s.lobby)?.players.get(p.remote)?.own))
    .map((p) => ({ p, d: Math.hypot(p.x - z.x, p.z - z.z) }))
    .filter(({ p, d }) => d < BITE_REACH * (z.size || 1) && Math.abs(p.y - z.y) < 2)
    .sort((a, b) => a.d - b.d)
  if (!people.length) return false
  z.attackCd = BITE_EVERY
  s._biteWith(z, people[0].p)
  return true
}

// --- the owner's side ---

export class BeMonster {
  constructor(survival, net) {
    this.s = survival
    this.net = net
    this.on = false
    this.z = null // my zombie on this page
    this.me = null // its body: { x, y, z, vy, onGround }
    this._tok = 0
    this._el = document.createElement('div')
    this._el.id = 'be-monster'
    this._el.className = 'owner-aim'
    this._el.hidden = true
    this._el.innerHTML = `
      <div class="owner-aim-bar">
        <b id="be-monster-what" aria-live="polite"></b>
        <span class="god-hand-keys"></span>
        <div class="god-hand-btns">
          <button type="button" data-mon="bite"></button>
          <button type="button" data-mon="off"></button>
        </div>
      </div>`
    this._el.querySelector('.god-hand-keys').textContent = t('monKeys')
    this._el.querySelector('[data-mon="bite"]').textContent = t('monBite')
    this._el.querySelector('[data-mon="off"]').textContent = t('monStop')
    this._el.addEventListener('click', (e) => {
      const act = e.target.closest('[data-mon]')?.dataset.mon
      if (act === 'bite') this.bite()
      else if (act === 'off') this.stop()
    })
    for (const ev of ['pointerdown', 'touchstart']) this._el.querySelector('.owner-aim-bar').addEventListener(ev, (e) => e.stopPropagation(), { passive: true })
    document.body.appendChild(this._el)
  }

  // A new one, right below me.
  // spot: somewhere else (next to a player).
  become(kind, hp = 1, spot = null) {
    if (!this._begin()) return false
    const cam = this.s.bm.camera.position
    const B = this.s.B
    this._tok = 1 + Math.floor(Math.random() * 1e9)
    this._waitUntil = performance.now() + WAIT_S * 1000
    this.net.ownerCommand({ k: 'monster', kind, hp, tok: this._tok, ...(spot || { x: cam.x / B, y: cam.y / B, z: cam.z / B }) })
    this._show()
    return true
  }

  // The one under the dot (GodHand.aim).
  takeOver(hand) {
    const got = hand.aim()
    if (got?.t !== 'z') {
      this.s._message(t('monNoAim'), 3)
      return false
    }
    if (!this._begin()) return false
    this._take(got.obj)
    return true
  }

  _begin() {
    const s = this.s
    if (this.on) this.stop(true)
    if (!s.active || s.dead) return false
    // My own body (a visible owner's) waits where it is.
    if (!s.spectating) {
      s.bm.spectate.enter()
      if (!s.spectating) return false
      this._left = true
    }
    s.bm.spectate._watch = -1
    this.on = true
    this._el.hidden = false
    return true
  }

  _take(z) {
    this.z = z
    this.me = { x: z.x, y: z.y, z: z.z, vy: 0, onGround: false }
    this._tok = 0
    this._cd = 0
    // No gun, ammo or items either (the gun: TryArms.js).
    document.body.classList.add('being-monster')
    this._show()
  }

  stop(quiet = false) {
    if (!this.on) return
    this.on = false
    this.z = null
    this.me = null
    this._tok = 0
    document.body.classList.remove('being-monster')
    this._el.hidden = true
    if (this._left) this.s.bm.spectate?.exit()
    this._left = false
    if (!quiet) this.s._message(t('monDone'), 3)
  }

  dispose() {
    this.stop(true)
    this._el.remove()
  }

  _show() {
    const z = this.z
    const name = z ? t(`book_${z.boss ? 'boss' : z.kind || 'zombie'}`) : ''
    const text = z ? t('monNow', { name: name.startsWith('book_') ? t('godZombie') : name, hp: Math.max(0, Math.ceil(z.health)), max: Math.ceil(z.maxHealth) }) : t('monWait')
    const el = this._el.querySelector('#be-monster-what')
    if (el.textContent !== text) el.textContent = text
  }

  // With each sync (PlayNet): which one I am and where, or null.
  command() {
    if (!this.on || !this.z) return null
    const r = (n) => Math.round(n * 100) / 100
    const { x, y, z } = this.me
    return { k: 'mon', id: String(this.z.id), x: r(x), y: r(y), z: r(z), r: r(this._facing()) }
  }

  _facing() {
    const a = this.s.bm._yaw + Math.PI
    return Math.atan2(Math.sin(a), Math.cos(a))
  }

  // A mouse button (BuildInput). -> true: it was for the monster.
  click(button) {
    if (!this.on) return false
    if (button === 0) this.bite()
    return true
  }

  bite() {
    if (!this.z || this._cd > 0) return
    this._cd = BITE_EVERY
    this.z.skel?.play('attack', { once: true, fade: 0.08, timeScale: 1.4 })
    this._lunge = 0.18
    this.net.ownerCommand({ k: 'bite', id: String(this.z.id) })
  }

  // Each frame instead of the flying camera (PlaySpectate.update).
  // -> false: nothing to play yet (or any more), fly on.
  update(dt, keys) {
    if (!this.on) return false
    const s = this.s
    if (!this.z) {
      const z = s.zombies.find((o) => o.monTok === this._tok && o.health > 0)
      if (z) this._take(z)
      else if (performance.now() > this._waitUntil) {
        this.stop(true)
        s._message(t('monNoShow'), 3)
      }
      if (!this.z) return false
    }
    if (!s.zombies.includes(this.z) || this.z.health <= 0) {
      this.stop(true)
      s._message(t('monBeaten'), 4)
      return false
    }
    dt = Math.min(dt, 0.1)
    this._cd = Math.max(0, this._cd - dt)
    this._lunge = Math.max(0, (this._lunge || 0) - dt)
    this._walk(dt, keys)
    // This page's copy goes where I am, not where the host last saw it.
    const { z, me } = this
    if (z.tx !== undefined) {
      z.tx = me.x
      z.ty = me.y
      z.tz = me.z
      z.tr = this._facing()
      z._vx = z._vz = 0
    }
    this._camera()
    this._show()
    return true
  }

  _walk(dt, keys) {
    const { s, me } = this
    const bm = s.bm
    const stick = bm._touchMove || bm._padMove
    let f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) + (stick?.y || 0)
    let r = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + (stick?.x || 0)
    const len = Math.hypot(f, r)
    if (len > 1) {
      f /= len
      r /= len
    }
    if (this._lunge > 0) f = 1.6
    const speed = monsterSpeed(this.z.kind) * lawMult(s, 'zs')
    const sin = Math.sin(bm._yaw)
    const cos = Math.cos(bm._yaw)
    const move = { x: (-sin * f + cos * r) * speed * dt, z: (-cos * f - sin * r) * speed * dt }
    const wet = bm._cellIsLiquid(Math.floor(me.x), Math.floor(me.y + 0.6), Math.floor(me.z))
    const jump = keys.has('Space') || keys.has(getKeyFor('jump'))
    me.vy = wet ? (jump ? 3 : -1.5) : Math.max(-40, me.vy - GRAVITY * lawMult(s, 'g') * dt)
    if (jump && me.onGround && !wet) me.vy = JUMP
    for (const axis of ['x', 'z']) {
      if (!s._moveZombieAxis(me, axis, move[axis])) continue
      // Half a block up happens by itself, like every zombie.
      const q = { x: me.x, y: me.y + 0.55, z: me.z }
      q[axis] += move[axis]
      if (me.onGround && !s._zombieHits(q.x, q.y, q.z)) {
        me.y += 0.55
        me[axis] = q[axis]
        s._moveZombieAxis(me, 'y', -0.55)
      }
    }
    // Not landed yet and no ground here (still loading): wait for it.
    if (!me.landed && !s._hasFloor(me.x, me.y + 0.5, me.z)) me.vy = 0
    const down = me.vy <= 0
    const hit = s._moveZombieAxis(me, 'y', me.vy * dt)
    me.onGround = hit && down
    if (me.onGround) me.landed = true
    if (hit) me.vy = 0
  }

  // Behind its shoulder, never inside a wall.
  _camera() {
    const { s, me } = this
    const bm = s.bm
    const B = s.B
    const tall = s.zombieHeight * (this.z.size || 1)
    const cam = bm.camera
    cam.rotation.set(0, 0, 0)
    cam.rotateY(bm._yaw)
    cam.rotateX(bm._pitch)
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(cam.quaternion)
    const from = { x: me.x, y: me.y + tall * 0.85, z: me.z }
    const far = CAM_BACK * (this.z.size || 1)
    let d = 0.3
    const at = (n) => [from.x + back.x * n, from.y + back.y * n + CAM_UP * (n / far), from.z + back.z * n]
    while (d < far) {
      const [x, y, z] = at(d + 0.4)
      const b = bm.getBlockAt(Math.floor(x), Math.floor(y), Math.floor(z))
      if (b && !bm._chunks.isLiquid(b)) break
      d += 0.15
    }
    const [x, y, z] = at(d)
    cam.position.set(x * B, y * B, z * B)
    // The land grows and the map follows where I am.
    bm.tryMode.pos.set(me.x, me.y, me.z)
    bm.tryMode.vel?.set(0, 0, 0)
    bm.tryMode._drawMap(performance.now())
    bm.tryMode._setUnderwater(false)
  }

  // Just before each frame is drawn: its body is where I am at once.
  place() {
    if (!this.on || !this.z?.group) return
    const { z, me } = this
    const B = this.s.B
    z.x = me.x
    z.y = me.y
    z.z = me.z
    z.group.position.set(me.x * B, me.y * B, me.z * B)
    z.group.rotation.y = this._facing()
  }
}
