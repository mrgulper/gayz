// The Gold Fog's last fight (GoldFog.js, Mission 10 "The Collector"),
// batch 5 (2026-12-21). The Collector is one big real zombie (so every
// weapon hits him as usual) wearing his own look (GoldFogPlaces
// buildCollector). Three parts, by how much health he has left:
//   1. He stands on his treasure and throws coin bags at you. A gold ring
//      shows where one lands; coins spill out where it hits.
//   2. He calls his zombies. A gold shield covers him (no hits get
//      through) until they're all down; then he calls more a bit later.
//      With two of you (co-op batch 3): both stand on the two gold spots
//      at once and the shield breaks sooner (GoldFogTeam's TeamJob).
//   3. He gets angry (red eyes), comes down after you, and the cave falls
//      apart: rocks drop where red rings show (Gaymi's pick: dodge them).
// Gaymi only cheers and talks (Gaymi's pick: can't get hurt).
// When he falls he drops everything (the biggest loot burst in the story)
// and the Heart Gem.
// The numbers are first guesses, to tune after playing.
import * as THREE from 'three'
import { t } from './i18n.js'
import { bossHealth, nearest, standing, team, two } from './GoldFogCoop.js'
import { TeamJob } from './GoldFogTeam.js'
import { audioEngine } from './Audio.js'
import { zombieHealth } from './BuildSurvival.js'
import { MOB_HEIGHT } from './PlayRules.js'
import { STORY_Y, DEN, DEN_R, DEN_BOSS, DEN_ROOF, buildCollector } from './GoldFogPlaces.js'

const SIZE = 3
export const BOSS_HP = 40 // times a plain zombie's health (a guess)
const THROW_EVERY = [2.4, 3.4]
const FLY_S = 1.1
const THROW_DMG = 10
const THROW_R = 1.6
const SPILL = 0.5 // how often a landed bag spills coins
const CALL_N = 5
const CALL_AGAIN_S = 14
const RAGE = 1.3
const ROCK_EVERY = 1
const ROCK_WARN = 1.2
const ROCK_FALL = 0.35
const ROCK_DMG = 15
const ROCK_R = 1.4
// The big burst: coin piles and gem piles, a few each frame.
const BURST_COINS = 24
const BURST_COIN_N = 10
const BURST_GEMS = 10
const BURST_GEM_N = 2
const BURST_PER = 3
// Where his zombies come from: round the cave's edge.
const CALL_AT = [[-132, -20], [-132, 20], [-117, -14], [-117, 14], [-145, -16], [-145, 16]]
// The shield's team job (two of you): two spots either side of the cave.
// Online (GoldFogNet.js): the host's fight says what he does (`net`, and
// events for each throw, rock and the burst); everyone else's shows it, and
// each game hurts only its own player.
const MORE_SHOTS = 0.35 // more throws and rocks for each friend
const SHIELD_JOB = { job: 'shield', spots: [[-128.5, -7.5], [-128.5, 8.5]], r: 1.4, secs: 3, radio: 'gfRTeam_shield' }

export class CollectorFight {
  constructor(fog) {
    this.fog = fog
    this.part = 1
    this.shield = false
    this._throwT = 2
    this._callT = 0
    this._callN = 0
    this._rockT = 0
    this._flying = []
    this._rocks = []
    this._burst = null
    this._team = null
    // Where he fell, once he has (online).
    this.wonAt = null
    this.zb = fog.online?.mirror ? null : this._make()
  }

  get _busy() {
    return this.fog.online ? 1 + MORE_SHOTS * (team(this.fog) - 1) : 1
  }

  // Online: someone up, to throw at.
  _someone(p) {
    if (!this.fog.online) return p
    const up = standing(this.fog)
    return up[Math.floor(Math.random() * up.length)] || p
  }

  net() {
    return [this.part, this.shield ? 1 : 0]
  }

  // The host's boss on my screen.
  adopt(zb) {
    zb.size = SIZE
    zb.gfBoss = true
    this._dress(zb)
    this.zb = zb
    this._look()
    this.fog._renderBar()
  }

  // How the part he's in looks.
  _look() {
    if (!this.zb) return
    this._dome.visible = this.shield
    this.look.eyes.color.set(this.part === 3 ? 0xff3030 : this._eyes)
  }

  follow([part, shield], job) {
    const fog = this.fog
    if (part !== this.part || !!shield !== this.shield) {
      if (part !== this.part) {
        fog._radio(t(part === 3 ? 'gfR10Angry' : 'gfR10Call'))
        this.s._shake?.(part === 3 ? 12 : 8)
      } else fog._radio(t(shield ? 'gfR10Again' : 'gfR10Shield'))
      this.part = part
      this.shield = !!shield
      this._look()
      fog._renderBar()
    }
    if (job && !this._team) this._team = new TeamJob(fog, SHIELD_JOB)
    else if (!job && this._team) this._dropTeam()
  }

  on(kind, v) {
    if (kind === 'bag') this._throwAt(...v)
    else if (kind === 'rock') this._rockAt(...v)
    else if (kind === 'burst') this._bursts(...v)
    else return false
    return true
  }

  get s() {
    return this.fog.s
  }

  get B() {
    return this.fog.B
  }

  _make() {
    const s = this.s
    const [x, z] = DEN_BOSS
    const zb = s._makeZombie(++s._zid, x, STORY_Y + 1, z, zombieHealth(1) * BOSS_HP, true, null, { shine: 'gold', size: SIZE })
    if (!zb) return null
    zb.extra = true
    zb.noSun = true
    zb.gfStory = true
    zb.gfBoss = true
    // Couch Co-op: more health with two of you (GoldFogCoop.js).
    bossHealth(this.fog, zb)
    this._dress(zb)
    this.fog._list.push(zb)
    return zb
  }

  _dress(zb) {
    const B = this.B
    // His own look over the zombie's: hide the zombie's body and glow, and
    // take its name tag off (the zombie loop shows tags again each frame).
    if (zb.body) zb.body.visible = false
    zb.tag?.removeFromParent()
    if (zb.shineFx) zb.shineFx.visible = false
    const look = buildCollector(this.fog)
    look.g.removeFromParent()
    look.g.position.set(0, 0, 0)
    look.g.scale.setScalar((MOB_HEIGHT * SIZE) / 6.6)
    zb.group.add(look.g)
    this.look = look
    this._eyes = look.eyes.color.getHex()
    // The gold shield (part 2).
    this._dome = new THREE.Mesh(new THREE.SphereGeometry(2.6 * B, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.25, depthWrite: false }))
    this._dome.position.y = 3 * B
    this._dome.visible = false
    zb.group.add(this._dome)
  }

  get hp() {
    const zb = this.zb
    return zb && zb.health > 0 ? zb.health / zb.maxHealth : 0
  }

  // Moves him (GoldFog.runStep): he stands and throws in parts 1 and 2
  // (true), then chases like any zombie (false).
  move(zb, dt) {
    if (zb !== this.zb || this.fog.over) return false
    if (this.part === 3) return false
    const s = this.s
    const p = (this.fog.online && nearest(this.fog, zb.x, zb.z)?.p) || s.bodyPos()
    zb.vx = 0
    zb.vz = 0
    zb.group.rotation.y = Math.atan2(p.x - zb.x, p.z - zb.z)
    s._drawZombie(zb, dt, 0)
    return true
  }

  // Each frame of the fight (GoldFog.update).
  update(dt, p) {
    const zb = this.zb
    this._flyStep(dt, p)
    this._rockStep(dt, p)
    if (this._burst) this._burstStep()
    if (!zb || this.fog._gone(zb)) return
    // Arms back down after a throw.
    for (const arm of this.look.arms) arm.rotation.x += (0 - arm.rotation.x) * Math.min(1, dt * 4)
    if (this.fog.online?.mirror) {
      this._team?.update(dt)
      return
    }
    const f = this.hp
    if (this.part === 1 && f <= 2 / 3) this._toPart2()
    else if (this.part === 2 && !this.shield && f <= 1 / 3) this._toPart3()
    if (this.part < 3) {
      this._throwT -= dt * this._busy
      if (this._throwT <= 0) {
        this._throwT = THROW_EVERY[this.part - 1]
        this._throw(this._someone(p))
      }
    }
    if (this.part === 2) this._callStep(dt)
    if (this.part === 3) {
      this._rockT -= dt * this._busy
      if (this._rockT <= 0) {
        this._rockT = ROCK_EVERY
        this._dropRock(this._someone(p))
      }
    }
  }

  _toPart2() {
    this.part = 2
    this._call()
    this.fog._radio(t('gfR10Call'))
    this.s._shake?.(8)
    try { audioEngine.playSpecial?.('warn') } catch { /* no audio */ }
    this.fog._renderBar()
  }

  _toPart3() {
    const zb = this.zb
    this._dropTeam()
    this.part = 3
    zb.speedMult = (zb.speedMult || 1) * RAGE
    zb.damageMult = (zb.damageMult || 1) * RAGE
    this.look.eyes.color.set(0xff3030)
    this.fog._radio(t('gfR10Angry'))
    this.s._shake?.(12)
    try { audioEngine.playSpecial?.('crumble') } catch { /* no audio */ }
    this.fog._renderBar()
  }

  // Part 2: his zombies come; the shield is up till they're all down.
  _call() {
    const fog = this.fog
    for (let k = 0; k < CALL_N; k++) {
      const [x, z] = CALL_AT[(k + this._callN) % CALL_AT.length]
      fog._spawnQ.push({ p: [x, z, 1, true], item: null, called: true })
    }
    this._callN += CALL_N
    this._setShield(true)
    for (const arm of this.look.arms) arm.rotation.x = -2.4
  }

  _callStep(dt) {
    const fog = this.fog
    const up = fog._spawnQ.some((q) => q.called) || fog._list.some((z) => z.gfCalled && !fog._gone(z))
    // Two of you: the shield's spots (broken = down even with zombies up).
    if (this.shield && two(fog) && !this._team) this._team = new TeamJob(fog, SHIELD_JOB)
    let broke = false
    if (this._team && (!this.shield || !two(fog) || (broke = this._team.update(dt)))) this._dropTeam()
    if (this.shield && (!up || broke)) {
      this._setShield(false)
      this._callT = CALL_AGAIN_S
      fog._radio(t(broke ? 'gfRTeam_shieldBroke' : 'gfR10Shield'))
      try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
      if (broke) this.s._shake?.(6)
    } else if (!this.shield && !up) {
      this._callT -= dt
      if (this._callT <= 0) {
        this._call()
        fog._radio(t('gfR10Again'))
      }
    }
  }

  _dropTeam() {
    this._team?.dispose()
    this._team = null
  }

  _setShield(on) {
    this.shield = on
    if (this.zb) this.zb.gfShield = on
    this._dome.visible = on
    this.fog._renderBar()
  }

  // A ring on the ground where something lands.
  _ring(x, y, z, color) {
    const B = this.B
    const ring = new THREE.Mesh(new THREE.RingGeometry(1 * B, 1.5 * B, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }))
    ring.rotation.x = -Math.PI / 2
    ring.position.set(x * B, (y + 0.05) * B, z * B)
    this.fog._group.add(ring)
    return ring
  }

  // Parts 1 and 2: a coin bag flies at where you are now.
  _throw(p) {
    if (this.s.dead) return
    this.fog.online?.event('bag', p.x, p.y, p.z)
    this._throwAt(p.x, p.y, p.z)
  }

  _throwAt(px, py, pz) {
    const zb = this.zb
    if (!zb) return
    const B = this.B
    const m = new THREE.Group()
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.3 * B, 0.3 * B, 0.1 * B, 12), new THREE.MeshBasicMaterial({ color: 0xffc531 }))
      c.position.y = i * 0.12 * B
      m.add(c)
    }
    this.fog._group.add(m)
    const to = { x: px, y: py, z: pz }
    this._flying.push({ m, ring: this._ring(to.x, to.y, to.z, 0xffd84a), from: { x: zb.x, y: zb.y + 4.5, z: zb.z }, to, t: 0 })
    this.look.arms[1].rotation.x = -2
  }

  _flyStep(dt, p) {
    const B = this.B
    const s = this.s
    for (const f of [...this._flying]) {
      f.t += dt
      const k = Math.min(1, f.t / FLY_S)
      f.m.position.set((f.from.x + (f.to.x - f.from.x) * k) * B, (f.from.y + (f.to.y - f.from.y) * k + 6 * k * (1 - k)) * B, (f.from.z + (f.to.z - f.from.z) * k) * B)
      f.m.rotation.x += dt * 8
      if (k < 1) continue
      this._flying = this._flying.filter((o) => o !== f)
      this._drop(f.m)
      this._drop(f.ring)
      if (!s.dead && Math.hypot(p.x - f.to.x, p.z - f.to.z) < THROW_R && Math.abs(p.y - f.to.y) < 2) s._hurtPlayer(THROW_DMG, this.zb, 'boss')
      if (Math.random() < SPILL) this.fog.loot.spawn({ kind: 'coins', n: 2 }, f.to.x, f.to.y + 0.5, f.to.z)
      try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
    }
  }

  // Part 3: a rock falls from the roof, near you or right on you.
  _dropRock(p) {
    if (this.s.dead) return
    let x = p.x
    let z = p.z
    if (Math.random() < 0.5) {
      const a = Math.random() * Math.PI * 2
      const d = 1.5 + Math.random() * 3
      x += Math.cos(a) * d
      z += Math.sin(a) * d
    }
    // Inside the cave.
    const dx = x - DEN[0]
    const dz = z - DEN[1]
    const d = Math.hypot(dx, dz)
    if (d > DEN_R - 1) {
      x = DEN[0] + (dx / d) * (DEN_R - 1)
      z = DEN[1] + (dz / d) * (DEN_R - 1)
    }
    this.fog.online?.event('rock', x, z)
    this._rockAt(x, z)
  }

  _rockAt(x, z) {
    const B = this.B
    const y = STORY_Y + 1
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.1 * B, 1.1 * B, 1.1 * B), new THREE.MeshLambertMaterial({ color: 0x5a5560 }))
    m.visible = false
    this.fog._group.add(m)
    this._rocks.push({ m, ring: this._ring(x, y, z, 0xff4040), x, y, z, t: 0 })
  }

  _rockStep(dt, p) {
    const B = this.B
    const s = this.s
    for (const r of [...this._rocks]) {
      r.t += dt
      const fall = (r.t - (ROCK_WARN - ROCK_FALL)) / ROCK_FALL
      if (fall > 0) {
        r.m.visible = true
        r.m.position.set(r.x * B, (DEN_ROOF + (r.y + 0.55 - DEN_ROOF) * Math.min(1, fall)) * B, r.z * B)
        r.m.rotation.y += dt * 3
      }
      if (r.t < ROCK_WARN) continue
      this._rocks = this._rocks.filter((o) => o !== r)
      this._drop(r.m)
      this._drop(r.ring)
      if (!s.dead && Math.hypot(p.x - r.x, p.z - r.z) < ROCK_R && Math.abs(p.y - r.y) < 2) s._hurtPlayer(ROCK_DMG, this.zb, 'boss')
      s._shake?.(3)
      try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
    }
  }

  // He's down (GoldFog.onKill): everything stops, the treasure bursts out.
  down(z) {
    const y = (z.y || STORY_Y + 1) + 1
    this._setShield(false)
    this.fog._clearLeft()
    this.fog.online?.event('burst', z.x, y, z.z)
    this._bursts(z.x, y, z.z)
  }

  _bursts(x, y, z) {
    this._clearShots()
    this._dropTeam()
    this.zb = null
    this.wonAt = [x, y, z]
    this.fog._renderBar()
    this._burst = { x, y, z, coins: BURST_COINS, gems: BURST_GEMS }
    this.s._shake?.(10)
    try { audioEngine.playSpecial?.('firework') } catch { /* no audio */ }
  }

  get bursting() {
    return !!this._burst
  }

  _burstStep() {
    const b = this._burst
    const s = this.s
    for (let i = 0; i < BURST_PER; i++) {
      const gem = b.gems > 0 && (b.coins <= 0 || i === 0)
      if (!gem && b.coins <= 0) break
      if (gem) b.gems--
      else b.coins--
      const a = Math.random() * Math.PI * 2
      const r = Math.random() * 2.5
      s.zloot?.spawn(gem ? { kind: 'gem', n: BURST_GEM_N } : { kind: 'coins', n: BURST_COIN_N }, b.x + Math.cos(a) * r, b.y, b.z + Math.sin(a) * r)
    }
    if (b.coins > 0 || b.gems > 0) return
    this._burst = null
    try { audioEngine.playSpecial?.('diamondZombie') } catch { /* no audio */ }
    if (!this.fog.online?.mirror) this.fog._fightWon([b.x, b.y, b.z])
  }

  _drop(m) {
    m.removeFromParent()
    m.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.dispose()
      o.material.dispose()
    })
  }

  _clearShots() {
    for (const f of this._flying) {
      this._drop(f.m)
      this._drop(f.ring)
    }
    for (const r of this._rocks) {
      this._drop(r.m)
      this._drop(r.ring)
    }
    this._flying = []
    this._rocks = []
  }

  dispose() {
    this._dropTeam()
    this._clearShots()
    this._burst = null
    const zb = this.zb
    if (zb && !this.fog._gone(zb)) {
      zb.gfShield = false
      this.s._removeZombie(zb)
      this.s.zombies = this.s.zombies.filter((o) => o !== zb)
    }
    this.zb = null
  }
}
