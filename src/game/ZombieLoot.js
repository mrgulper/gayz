// Zombie Loot (2026-12-15, the first-5-minutes batch): the game's hook is
// "every zombie might drop something good". In normal games (not spin
// ring games - those drop ring items, RingLoot.js) about 1 in 4 zombies
// I take down drops something, and a boss always does:
//  - a coin burst (coins for the run; they're kept when you die, like
//    every coin earned in a game),
//  - now and then a gem (a rare jackpot; added to your gems when the
//    game ends, kept when you die),
//  - a quick power-up: Fire Bullets (hit harder), Super Speed or a
//    Shield (no damage), for POWER_S seconds. Lost when you die.
// Skins, hats and other looks are never dropped - they're shop only.
//
// Drops hop out, spin and glow, and fly into you when you walk near.
// Meshes only, never a light (CLAUDE.md).
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { COIN_PER_KILL } from './BuildCamp.js'
import { tune } from './LiveConfig.js'
import { NEW_PLAYER_KILLS } from './BuildSurvival.js'

// Guessed numbers (tune after playing).
export const DROP_CHANCE = 0.25
const GEM_SHARE = 0.06
const POWER_SHARE = 0.34
export const POWER_S = 10
const COINS_MIN = 3
const COINS_MAX = 6
const BOSS_COINS_X = 3
const BOSS_GEMS = 2

const LIFE_S = 30
const MAX = 40
const PICKUP_R = 2.4
const COLLECT_R = 0.5
const GRAVITY = 22
const WAIT_S = 0.4

export const POWERS = {
  fire: { color: 0xff5a1f, damage: 1.6 },
  speed: { color: 0x3fd0ff, speed: 1.35 },
  shield: { color: 0xb37bff, shield: true },
}
const POWER_IDS = Object.keys(POWERS)

export class ZombieLoot {
  constructor(survival) {
    this.s = survival
    this.list = []
    // Power-up id -> seconds left.
    this.active = {}
    // Gems picked up this game (paid when it ends, ProgressUI).
    this.gems = 0
  }

  get bm() {
    return this.s.bm
  }

  // A zombie I took down: maybe a drop. roll is for tests.
  dropFrom(z, roll = Math.random) {
    const at = [z.x, (z.y || 0) + 1, z.z]
    // A new player's first kill of a game always drops a power-up, with a
    // label (2nd first-5-minutes check, 2026-12-15: loot never seen).
    if (!z.boss && !this._firstGiven && this._newPlayer()) {
      this._firstGiven = true
      this.s._message(t('zlootFirstDrop'), 3)
      return [this.spawn({ kind: 'power', id: POWER_IDS[Math.floor(roll() * POWER_IDS.length) % POWER_IDS.length] }, ...at)]
    }
    const mult = (this.s.rewardMult ?? 1) * tune('drops')
    if (!z.boss && roll() >= DROP_CHANCE * mult) return []
    if (z.boss) {
      return [
        this.spawn({ kind: 'gem', n: BOSS_GEMS }, ...at),
        this.spawn({ kind: 'coins', n: this._coins(roll) * BOSS_COINS_X }, ...at),
        this.spawn({ kind: 'power', id: POWER_IDS[Math.floor(roll() * POWER_IDS.length) % POWER_IDS.length] }, ...at),
      ]
    }
    const r = roll()
    if (r < GEM_SHARE) return [this.spawn({ kind: 'gem', n: 1 }, ...at)]
    if (r < GEM_SHARE + POWER_SHARE) return [this.spawn({ kind: 'power', id: POWER_IDS[Math.floor(roll() * POWER_IDS.length) % POWER_IDS.length] }, ...at)]
    return [this.spawn({ kind: 'coins', n: this._coins(roll) }, ...at)]
  }

  // Under NEW_PLAYER_KILLS career kills, in a solo game from the homepage.
  _newPlayer() {
    const kills = Number(this.s.bm.game?.careerStats?.totalKills) || 0
    return !!this.s.fromMenu && !this.s.net && kills < NEW_PLAYER_KILLS
  }

  _coins(roll) {
    return COIN_PER_KILL * (COINS_MIN + Math.floor(roll() * (COINS_MAX - COINS_MIN + 1)))
  }

  spawn(item, x, y, z) {
    const mesh = this._mesh(item)
    mesh.name = 'zombie-loot'
    this.bm.scene.add(mesh)
    const a = Math.random() * Math.PI * 2
    const d = { item, mesh, x, y, z, vx: Math.cos(a) * 1.6, vy: 5.5, vz: Math.sin(a) * 1.6, age: 0, spin: a, onGround: false }
    this.list.push(d)
    while (this.list.length > MAX) this._remove(this.list[0])
    return d
  }

  // Coins: a short gold stack. Gem: a cyan diamond. Power-up: a glowing
  // cube in its colour.
  _mesh(item) {
    const B = this.s.B
    const g = new THREE.Group()
    const mat = (color, glow) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, roughness: 0.35, metalness: 0.4 })
    if (item.kind === 'coins') {
      for (let i = 0; i < 3; i++) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * B, 0.2 * B, 0.06 * B, 14), mat(0xffc531, 0.35))
        c.position.set((i - 1) * 0.12 * B, i * 0.07 * B, 0)
        c.rotation.x = Math.PI / 2
        g.add(c)
      }
    } else if (item.kind === 'gem') {
      g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.26 * B), mat(0x35f0d8, 0.7)))
    } else {
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.34 * B, 0.34 * B, 0.34 * B), mat(POWERS[item.id].color, 0.8))
      cube.rotation.set(Math.PI / 4, 0, Math.PI / 4)
      g.add(cube)
    }
    return g
  }

  _remove(d) {
    this.bm.scene.remove(d.mesh)
    d.mesh.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose()
        o.material.dispose()
      }
    })
    this.list = this.list.filter((o) => o !== d)
  }

  update(dt) {
    for (const id of Object.keys(this.active)) {
      this.active[id] -= dt
      if (this.active[id] <= 0) {
        delete this.active[id]
        if (this.s.active && !this.s.dead) this.s._message(t('zlootPowerOver', { name: t(`zlootPower_${id}`) }), 1.5)
      }
    }
    if (!this.list.length) return
    const s = this.s
    const B = s.B
    // My body picks up (in Spectate the camera flies, not the body).
    const p = s.bodyPos()
    for (const d of [...this.list]) {
      d.age += dt
      if (d.age > LIFE_S) {
        this._remove(d)
        continue
      }
      const py = p.y + 0.8
      const dist = Math.hypot(p.x - d.x, py - d.y, p.z - d.z)
      if (dist < PICKUP_R && d.age > WAIT_S && !s.dead) {
        const k = Math.min(1, dt * 10)
        d.x += (p.x - d.x) * k
        d.y += (py - d.y) * k
        d.z += (p.z - d.z) * k
        if (dist < COLLECT_R) {
          this.collect(d)
          continue
        }
      } else {
        d.vy -= GRAVITY * dt
        d.x += d.vx * dt
        d.z += d.vz * dt
        d.y += d.vy * dt
        d.vx *= Math.max(0, 1 - dt * 3)
        d.vz *= Math.max(0, 1 - dt * 3)
        const ground = s._groundUnder ? s._groundUnder(d.x, d.y + 0.5, d.z) : 0
        if (d.y <= ground + 0.35) {
          d.y = ground + 0.35
          d.vy = 0
          d.vx = 0
          d.vz = 0
          d.onGround = true
        }
      }
      d.spin += dt * 2.2
      const bob = d.onGround ? 0.12 + Math.sin(d.age * 3) * 0.08 : 0
      d.mesh.position.set(d.x * B, (d.y + bob) * B, d.z * B)
      d.mesh.rotation.y = d.spin
    }
  }

  collect(d) {
    this._remove(d)
    const s = this.s
    const it = d.item
    let sound = 'tab'
    if (it.kind === 'coins') {
      const before = s._coinsEarned
      s._earn(it.n, 'kills')
      s._message(t('zlootCoins', { n: s._coinsEarned - before }), 1.5)
    } else if (it.kind === 'gem') {
      this.gems += it.n
      s._message(t('zlootGem', { n: it.n }), 3)
      sound = 'unbox'
    } else {
      this.active[it.id] = POWER_S
      s._message(t('zlootPower', { name: t(`zlootPower_${it.id}`), n: POWER_S }), 2.5)
      sound = 'unbox'
    }
    // The very first drop of a brand-new player's first game says what it is.
    let tell = false
    // Skipped when the first-kill drop already said it (zlootFirstDrop).
    if (!this._told && !this._firstGiven && this.s.bm.game?.careerStats && !(this.s.bm.game.careerStats.totalKills > 50)) {
      this._told = tell = true
      setTimeout(() => s.active && !s.dead && s._message(t('zlootFirst'), 4), 1600)
    }
    // Ticks the "Next up" loot step after the drop's own message(s) have shown.
    if (s.firstSteps?.on && !s.firstSteps.doneIds.includes('loot')) {
      setTimeout(() => s.active && !s.dead && s.firstSteps?.done('loot'), tell ? 6000 : 2000)
    }
    try { audioEngine.playUi?.(sound) } catch { /* no audio */ }
    s._renderHud?.()
  }

  // What my power-ups do (BuildSurvival._damageMult, _hurtPlayer,
  // BuildTryMode's walk speed).
  damageMult() {
    return this.active.fire > 0 ? POWERS.fire.damage : 1
  }

  speedMult() {
    return this.active.speed > 0 ? POWERS.speed.speed : 1
  }

  shielded() {
    return this.active.shield > 0
  }

  // Dying ends power-ups (gems and coins are kept).
  onDeath() {
    this.active = {}
  }

  clear() {
    for (const d of [...this.list]) this._remove(d)
    this.list = []
    this.active = {}
    this._firstGiven = false
  }
}
