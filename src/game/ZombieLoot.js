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
// A new player (_newPlayer) gets more of it (5th first-5-minutes check,
// 2026-12-18: up to 50 s between drops, 3.5 minutes between power-ups,
// and out of bullets at 4.5 minutes): see the NEW_* numbers below.
// Skins, hats and other looks are never dropped - they're shop only.
//
// The Jackpot (2026-12-24, owner's yes): any normal zombie, about 1 in 300,
// bursts into a rain of coins and a few gems that fly to you by themselves.
// Not in the story, party modes, Tower Defense or raids.
//
// Drops hop out, spin and glow, and fly into you when you walk near. The
// beams, sparks, sounds and banners are LootFx.js's.
// Meshes only, never a light (CLAUDE.md).
import * as THREE from 'three'
import { t } from './i18n.js'
import { COIN_PER_KILL } from './BuildCamp.js'
import { tune } from './LiveConfig.js'
import { NEW_PLAYER_KILLS, EASE_KILLS, CHEST_LOOT } from './BuildSurvival.js'
import { ammoFor } from './PlayWeapons.js'
import { GEM_SHARE as GUARD_GEM } from './LuckyGuard.js'
import { popScale } from './LootFx.js'

// Guessed numbers (tune after playing).
export const DROP_CHANCE = 0.25
const GEM_SHARE = 0.06
const POWER_SHARE = 0.34
export const POWER_S = 10
const COINS_MIN = 3
const COINS_MAX = 6
const BOSS_COINS_X = 3
const BOSS_GEMS = 2

// New players: a better chance, never more than NEW_DRY_MAX empty kills in
// a row, a power-up at least every NEW_POWER_EVERY kills, and bullets when
// they're down to about NEW_LOW_AMMO (rifle amounts, PlayWeapons.ammoFor).
export const NEW_DROP_CHANCE = 0.4
export const NEW_DRY_MAX = 2
export const NEW_POWER_EVERY = 6
export const NEW_LOW_AMMO = 60
// ...and their drops stay longer and fly in from further away.
const NEW_LIFE_S = 60
const NEW_PICKUP_R = 4
// Bullet boxes come to you from anywhere near: one left lying out of reach
// meant an empty gun (and no second box).
const AMMO_PICKUP_R = 60

// The Jackpot: one in this many zombies, its piles (each worth JACKPOT_KILLS
// kills of coins) and gems. They come to you after JACKPOT_LIE_S.
export const JACKPOT_CHANCE = 1 / 300
export const JACKPOT_PILES = 12
export const JACKPOT_KILLS = 3
export const JACKPOT_GEMS = 3
const JACKPOT_PULL = 40
const JACKPOT_LIE_S = 1.5
const JACKPOT_UP = 4 // blocks, less under a roof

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
const GEM_COLOR = 0x35f0d8
const GOLD = 0xffc531
// Each kind's level (LootFx.js) and colour.
export const lootLevel = (item) => (item.kind === 'gem' ? 3 : item.kind === 'power' || item.kind === 'key' ? 1 : 0)
export const lootColor = (item) => (item.kind === 'gem' ? GEM_COLOR : item.kind === 'power' ? POWERS[item.id]?.color : item.kind === 'ammo' ? 0x7fe05a : GOLD)

export class ZombieLoot {
  constructor(survival) {
    this.s = survival
    this.list = []
    // Power-up id -> seconds left.
    this.active = {}
    // New players: kills since the last drop / the last power-up.
    this._dry = 0
    this._noPower = 0
    // Anything picked up yet this game (the first-drop tip is then over).
    this._gotOne = false
    // Gems picked up this game (paid when it ends, ProgressUI).
    this.gems = 0
  }

  get bm() {
    return this.s.bm
  }

  // A zombie I took down: maybe a drop. roll and lucky (the Jackpot's) are
  // for tests: with a roll of their own there's no surprise Jackpot.
  dropFrom(z, roll = Math.random, lucky = roll === Math.random ? Math.random : () => 1) {
    const at = [z.x, (z.y || 0) + 1, z.z]
    // A new player's first kill of a game always drops a power-up, with a
    // label (2nd first-5-minutes check, 2026-12-15: loot never seen).
    const fresh = !z.boss && this._newPlayer()
    // Lucky Guard (LuckyGuard.js): a long spell without a good drop ends.
    const guard = this.s.guard
    const power = () => {
      guard?.good()
      this._dry = 0
      this._noPower = 0
      return [this.spawn({ kind: 'power', id: POWER_IDS[Math.floor(roll() * POWER_IDS.length) % POWER_IDS.length] }, ...at)]
    }
    if (fresh && !this._firstGiven) {
      this._firstGiven = true
      this.s._lootMessage(t('zlootFirstDrop'), 3, () => this._gotOne)
      return power()
    }
    // Bullets when nearly out go on until EASE_KILLS (they stopped dead at
    // 100 kills and the gun ran dry - minutes 5-15 check, 2026-12-19).
    if (!z.boss && this._newPlayer(EASE_KILLS) && this._lowAmmo()) {
      this._dry = 0
      return [this.spawn({ kind: 'ammo', n: ammoFor(this.s.weaponId, CHEST_LOOT.ammo) }, ...at)]
    }
    if (fresh) {
      this._noPower++
      if (this._noPower >= NEW_POWER_EVERY) return power()
    }
    // A Loot Combo (LootCombo.js): more drops, more gems, bigger coin piles.
    const combo = this.s.combo
    // A zombie from a Wild Zone (WildZones.js) drops more too.
    const wild = this.s.wild
    const mult = (this.s.rewardMult ?? 1) * tune('drops') * (combo?.dropMult() ?? 1) * (wild?.dropMult(z) ?? 1)
    if (!z.boss && this.jackpotOk && lucky() < JACKPOT_CHANCE * mult) {
      this._dry = 0
      guard?.good()
      return this.jackpot(...at)
    }
    if (!fresh && !z.boss && guard?.due(mult)) {
      const drop = roll() < GUARD_GEM ? [this.spawn({ kind: 'gem', n: 1 }, ...at)] : power()
      this._dry = 0
      guard.good(true)
      return drop
    }
    const sure = z.boss || (fresh && this._dry >= NEW_DRY_MAX)
    if (!sure && roll() >= (fresh ? NEW_DROP_CHANCE : DROP_CHANCE) * mult) {
      this._dry++
      return []
    }
    this._dry = 0
    if (z.boss) {
      guard?.good()
      this.s.lootFx?.moment(4, GOLD, t('lootBigBoss'), at)
      return [
        this.spawn({ kind: 'gem', n: BOSS_GEMS }, ...at),
        this.spawn({ kind: 'coins', n: this._coins(roll, wild?.coinMult(z)) * BOSS_COINS_X }, ...at),
        this.spawn({ kind: 'power', id: POWER_IDS[Math.floor(roll() * POWER_IDS.length) % POWER_IDS.length] }, ...at),
      ]
    }
    const r = roll()
    const gems = GEM_SHARE * (combo?.gemMult() ?? 1)
    if (r < gems) {
      guard?.good()
      return [this.spawn({ kind: 'gem', n: 1 }, ...at)]
    }
    if (r < gems + POWER_SHARE) return power()
    return [this.spawn({ kind: 'coins', n: this._coins(roll, wild?.coinMult(z)) }, ...at)]
  }

  get jackpotOk() {
    const s = this.s
    return !s.goldFog && !s.party && !s.td && !s.raid && !s.training
  }

  // Coins shoot up out of the zombie and rain down, gems last. -> the drops.
  jackpot(x, y, z) {
    const s = this.s
    // Never through a roof: they'd land on top of it.
    let up = 0
    while (up < JACKPOT_UP && !s.bm.getBlockAt?.(Math.floor(x), Math.floor(y) + up + 1, Math.floor(z))) up++
    const drops = []
    for (let i = 0; i <= JACKPOT_PILES; i++) {
      const gems = i === JACKPOT_PILES
      const d = this.spawn(gems ? { kind: 'gem', n: JACKPOT_GEMS } : { kind: 'coins', n: COIN_PER_KILL * JACKPOT_KILLS }, x, y, z)
      const a = (i / JACKPOT_PILES) * Math.PI * 4
      const out = gems ? 0 : 1.5 + Math.random() * 3
      Object.assign(d, { vx: Math.cos(a) * out, vz: Math.sin(a) * out, vy: Math.sqrt(2 * GRAVITY * Math.max(0.3, up - Math.random() * 0.8)), age: -i * 0.07, pull: JACKPOT_PULL })
      d.mesh.visible = false
      drops.push(d)
    }
    s.lootFx?.moment(5, GOLD, t('lootBigJackpot'), [x, y, z])
    s.lootFx?.pillar(x, y - 1, z, 5, GOLD, 2.8)
    return drops
  }

  // Under `under` career kills, in a solo game from the homepage.
  _newPlayer(under = NEW_PLAYER_KILLS) {
    const kills = Number(this.s.bm.game?.careerStats?.totalKills) || 0
    return !!this.s.fromMenu && !this.s.net && kills < under
  }

  // Nearly out of bullets (magazine + spare), and none waiting on the
  // ground already. Never for melee (no bullets to run out of).
  _lowAmmo() {
    const { mag, reserve, weaponId } = this.s
    const low = ammoFor(weaponId, NEW_LOW_AMMO)
    return low > 0 && Number.isFinite(reserve) && (mag || 0) + reserve <= low && !this.list.some((d) => d.item.kind === 'ammo')
  }

  _coins(roll, wild = 1) {
    return Math.round(COIN_PER_KILL * (COINS_MIN + Math.floor(roll() * (COINS_MAX - COINS_MIN + 1))) * (this.s.combo?.coinMult() ?? 1) * wild)
  }

  // Any power-up (the Locked Chest's, LootKeys.js).
  spawnPower(x, y, z) {
    return this.spawn({ kind: 'power', id: POWER_IDS[Math.floor(Math.random() * POWER_IDS.length)] }, x, y, z)
  }

  spawn(item, x, y, z) {
    const mesh = this._mesh(item)
    mesh.name = 'zombie-loot'
    this.bm.scene.add(mesh)
    const a = Math.random() * Math.PI * 2
    const d = { item, mesh, x, y, z, vx: Math.cos(a) * 1.6, vy: 5.5, vz: Math.sin(a) * 1.6, age: 0, spin: a, onGround: false }
    this.list.push(d)
    this.s.lootFx?.dropped(d, lootLevel(item), lootColor(item), item.kind === 'gem' ? t('lootBigGem') : '')
    while (this.list.length > MAX) this._remove(this.list[0])
    return d
  }

  // Coins: a short gold stack. Gem: a cyan diamond. Power-up: a glowing
  // cube in its colour. Bullets: a green box with three brass tips.
  // Key (LootKeys.js): a big gold key standing up.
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
    } else if (item.kind === 'ammo') {
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.42 * B, 0.24 * B, 0.28 * B), mat(0x4f9a3a, 0.5)))
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * B, 0.04 * B, 0.18 * B, 8), mat(0xffc531, 0.4))
        b.position.set((i - 1) * 0.12 * B, 0.18 * B, 0)
        g.add(b)
      }
    } else if (item.kind === 'key') {
      const bit = (geo, x, y) => {
        const m = new THREE.Mesh(geo, mat(0xffc531, 0.6))
        m.position.set(x * B, y * B, 0)
        g.add(m)
      }
      bit(new THREE.TorusGeometry(0.13 * B, 0.045 * B, 8, 16), 0, 0.26)
      bit(new THREE.BoxGeometry(0.08 * B, 0.42 * B, 0.08 * B), 0, -0.07)
      bit(new THREE.BoxGeometry(0.14 * B, 0.07 * B, 0.07 * B), 0.09, -0.12)
      bit(new THREE.BoxGeometry(0.14 * B, 0.07 * B, 0.07 * B), 0.09, -0.24)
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
        if (this.s.active && !this.s.dead) this.s._message(t('zlootPowerOver', { name: t(`zlootPower_${id}`) }), 1.5, () => this.active[id] > 0)
      }
    }
    if (!this.list.length) return
    const s = this.s
    const B = s.B
    // My body picks up (in Spectate the camera flies, not the body).
    const p = s.bodyPos()
    const fresh = this._newPlayer()
    const life = fresh ? NEW_LIFE_S : LIFE_S
    // (The story's Loot Magnet pulls it in from further, GrandJunction.js.)
    const reach = Math.max(fresh ? NEW_PICKUP_R : PICKUP_R, s.goldFog?.magnetR || 0)
    for (const d of [...this.list]) {
      // (Penny's got it, Penny.js.)
      if (d.held) continue
      d.age += dt
      // (A Jackpot's coins come out one after another.)
      if (d.age < 0) continue
      d.mesh.visible = true
      if (d.age > life && !d.called) {
        this._remove(d)
        continue
      }
      const py = p.y + 0.8
      const dist = Math.hypot(p.x - d.x, py - d.y, p.z - d.z)
      const far = d.called ? Infinity : d.item.kind === 'ammo' ? AMMO_PICKUP_R : d.pull && d.age > JACKPOT_LIE_S ? d.pull : reach
      if (dist < far && d.age > WAIT_S && !s.dead) {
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
      d.mesh.scale.setScalar(popScale(d.age))
    }
  }

  // A story mission is done: what still lies about flies to me...
  callAll() {
    for (const d of this.list) d.called = true
  }

  // ...and what hasn't arrived when the next one starts is mine too.
  sweep() {
    this.callAll()
    for (const d of [...this.list]) if (!d.held) this.collect(d)
  }

  collect(d) {
    this._remove(d)
    const s = this.s
    const it = d.item
    // (Called in as a mission ended: "Mission 1 complete!" stays up.)
    const say = (...m) => { if (!d.called) s._lootMessage(...m) }
    this._gotOne = true
    // (The story's golden gun runs on loot, OldSparkle.js.)
    s.goldFog?.line?.onLoot?.(it)
    const fx = s.lootFx
    const p = s.bodyPos()
    const at = [d.x, Math.min(d.y, p.y + 0.9), d.z]
    if (it.kind === 'coins') {
      const before = s._coinsEarned
      s._earn(it.n, 'kills')
      // Several quickly: one line counting up.
      const n = s._coinsEarned - before
      const total = fx ? fx.coins(n, at) : n
      say(t('zlootCoins', { n: total }), 1.5, () => !!fx && fx.coinTotal !== total)
    } else if (it.kind === 'gem') {
      this.gems += it.n
      say(t('zlootGem', { n: it.n }), 3)
    } else if (it.kind === 'key') {
      s.keys?.add()
    } else if (it.kind === 'ammo') {
      // For the gun in hand now (it may have been swapped since the drop).
      const n = ammoFor(s.weaponId, CHEST_LOOT.ammo)
      s.reserve += n
      if (n) say(t('zlootAmmo', { n }), 2)
    } else {
      this.active[it.id] = POWER_S
      say(t('zlootPower', { name: t(`zlootPower_${it.id}`), n: POWER_S }), 2.5, () => !(this.active[it.id] > 0))
    }
    if (it.kind !== 'coins') fx?.took(lootLevel(it), lootColor(it), at, it.kind === 'power' ? it.id : '')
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
    this._gotOne = false
    this._dry = 0
    this._noPower = 0
  }
}
