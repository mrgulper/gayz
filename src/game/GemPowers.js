// The Gold Fog, Chapter 3's loot idea (2026-12-23): each Heart Gem you win
// back gives you a power, set off with the Use key (Player 2: Y), then it
// recharges on a timer (the owner's pick). So far:
//   shield - blue, the Fog Shield: a bubble round whoever set it off. It
//            pushes zombies out, nothing can hurt you inside, and the fog
//            jumps back while it's up.
//   jump   - green, the Super Jump: press Jump again in the air (the owner's
//            pick, 2026-12-23) for a huge leap. A clock of its own.
//   blast  - red, the Gem Blast: a key of its own (the owner's pick: G,
//            the hook's key; LB on a controller, its own button on a
//            phone). Everything close bursts and it rains loot.
//   freeze - white, Freeze: a key of its own too (F, the flashlight's key;
//            the right stick's click on a controller, its own button on a
//            phone). Every zombie near you stands still in ice.
// Chapter 5 mixes them: Shatter (freeze + blast) and Comet (shield + jump:
// press Jump a third time, up there, and you come down with a crash; the
// owner's pick, no button of its own), and the Ice Dome (shield + freeze: a
// bigger bubble for everyone, and whoever touches it turns to ice), and Rocket
// (jump + blast: hold Jump a moment, let go, and you shoot up; the owner's
// pick, no button of its own. Comet brings you down again).
// One gem between two players (online: one each). Meshes only, never a light. Owned by a
// Chapter 3 mission (IslandPart.js). Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { getKeyFor, keyLabel, padHints } from './Keybinds.js'

export const SHIELD_S = 5
export const RECHARGE_S = 20
export const SHIELD_R = 3.6
const PUSH = 9 // how fast it shoves them out (blocks a second)
const STUN_S = 1
export const JUMP_RECHARGE_S = 6
export const SUPER_V = 17 // up (a plain jump is 8.8): about 5 blocks more
export const SUPER_PUSH = 15 // and a shove the way you're going: a quick double tap still makes the roof
const RING_S = 0.45
export const BLAST_R = 8
export const BLAST_RECHARGE_S = 25
const BLAST_UP = 4 // this far above or below you still counts
const BLAST_BOSS = 0.08 // the share of a boss's health it takes
const BLAST_SHOW_S = 0.7
const RAIN_MAX = 28 // things it rains at most (ZombieLoot keeps 40)
const RAIN_COINS = 6
export const FREEZE_R = 10
export const FREEZE_S = 5
export const FREEZE_RECHARGE_S = 25
const FREEZE_BOSS_S = 1.5
const FREEZE_UP = 4
const FREEZE_SHOW_S = 0.8
// Shatter (Chapter 5): hit a frozen one and it bursts, then the next one
// near it, one after another. Guesses.
const SHATTER_GAP_S = 0.17
const SHATTER_R = 7.5 // this far from one to the next
const SHATTER_COINS = 6
const SHATTER_MINI = 0.35 // a mini-boss only cracks: this much of its health
const SHARDS = 90
const SHARD_S = 0.8
const SHELLS = 32 // blocks of ice you can see at once
// Comet (Chapter 5): guesses.
export const COMET_R = 7.5
const COMET_V = 34 // how fast down
const COMET_UP = 4
const COMET_HURT = 0.72 // the share of a zombie's health it takes
const COMET_BOSS = 0.06
const COMET_THROW = 16
const COMET_STUN_S = 1.6
const COMET_SAFE_S = 0.9 // nothing bites you while you're still in the hole
const COMET_SHOW_S = 0.65
// Ice Dome (Chapter 5, LostPiece.js): guesses.
export const DOME_R = 5.4
export const DOME_S = 6
export const DOME_RECHARGE_S = 24
const DOME_ICE_S = 3
// Rocket (Chapter 5, EverybodyDown.js): guesses.
export const ROCKET_HOLD_S = 0.6
export const ROCKET_V = 30 // up: about 16 blocks
export const ROCKET_RECHARGE_S = 9
const ROCKET_R = 5 // who's too close when you go
const ROCKET_HURT = 0.4
const ROCKET_HANG_V = 7 // slower than this up there and you hang a moment
const ROCKET_HANG = 0.4
const ROCKET_SHOW_S = 0.6
const _shell = new THREE.Object3D()

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export function useKey() {
  return document.body.classList.contains('touch-play-on') ? t('mgUse') : keyLabel(getKeyFor('use'))
}

// Gem Blast's button, as it's written on what you're playing with.
export function blastKey() {
  const pad = padHints()
  return pad ? (pad === 'ps' ? 'L1' : 'LB') : keyLabel(getKeyFor('grapple'))
}

// Freeze's.
export function freezeKey() {
  const pad = padHints()
  return pad ? (pad === 'ps' ? 'R3' : 'RS') : keyLabel(getKeyFor('flashlight'))
}

// Jump's.
export function jumpKey() {
  const pad = padHints()
  if (pad) return pad === 'ps' ? '✕' : 'A'
  return document.body.classList.contains('touch-play-on') ? t('gfJumpBtn') : keyLabel(getKeyFor('jump'))
}

export class GemPowers {
  constructor(fog) {
    this.F = fog
    this.rate = 1 // they recharge this many times faster
    this.shield = false // you have the blue gem
    this.charge = 1
    this.left = 0 // the bubble's seconds
    this._p2 = false // Player 2 set it off
    const B = fog.B
    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(SHIELD_R * B, 24, 16), new THREE.MeshBasicMaterial({ color: 0x4ab8ff, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, fog: false }))
    this.bubble.name = 'gf-shield'
    this.bubble.visible = false
    fog._group.add(this.bubble)
    this._theirs = new Map() // friends' bubbles, online
    this.jump = false // you have the green gem
    this.jumpCharge = 1
    this._ringT = 0
    // The green ring it leaves in the air.
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.5 * B, 0.75 * B, 32), new THREE.MeshBasicMaterial({ color: 0x3aff8a, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, fog: false }))
    this.ring.name = 'gf-jump-ring'
    this.ring.rotation.x = -Math.PI / 2
    this.ring.visible = false
    fog._group.add(this.ring)
    this.red = false // you have the red gem
    this.blastCharge = 1
    this.blasts = 0
    this._blastT = 0
    this._buildBlast()
    this.white = false // you have the white gem
    this.iceCharge = 1
    this.freezes = 0
    this._iceT = 0
    this._iced = []
    this._buildIce()
    this.shatter = false // the white one breaks them too (Old Pick's chip)
    this._chain = [] // where one burst: the next goes in t seconds
    this._shards = []
    this.bursts = 0
    this.best = 0 // the longest chain
    this.dome = false // the blue one freezes too (LostPiece.js)
    this.comet = false // the green one crashes down too (GlassGarden.js)
    this.comets = 0
    this._air = [0, 0] // me, Player 2: 1 = up there, 2 = on the way down
    this._airT = [0, 0]
    this._cometT = 0
    this.rocket = false // hold Jump, let go: up (EverybodyDown.js)
    this.rocketCharge = 1
    this.rockets = 0
    this._hold = [0, 0] // how long Jump's been held: me, Player 2
    this._flew = [false, false]
    this._rocketT = 0
  }

  _buildIce() {
    const B = this.F.B
    const mat = (opacity) => new THREE.MeshBasicMaterial({ color: 0xbfeeff, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, fog: false })
    this.frost = new THREE.Mesh(new THREE.RingGeometry(0.8 * B, B, 48), mat(0.9))
    this.frost.rotation.x = -Math.PI / 2
    this.frost.name = 'gf-freeze'
    this.frost.visible = false
    // The ice round each one it caught.
    this.shells = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1 * B, 2.15 * B, 1.1 * B), mat(0.45), SHELLS)
    this.shells.name = 'gf-ice-shells'
    this.shells.count = 0
    this.shells.frustumCulled = false
    this.F._group.add(this.frost, this.shells)
  }

  // Made with the rest, so the first blast doesn't freeze the game.
  _buildBlast() {
    const B = this.F.B
    const mat = (opacity) => new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, fog: false })
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(B, 24, 16), mat(0.4))
    this.wave = new THREE.Mesh(new THREE.RingGeometry(0.86 * B, B, 48), mat(0.9))
    this.wave.rotation.x = -Math.PI / 2
    this.ball.name = 'gf-blast'
    for (const m of [this.ball, this.wave]) {
      m.visible = false
      this.F._group.add(m)
    }
  }

  give() {
    this.shield = true
    this.charge = 1
  }

  giveJump() {
    this.jump = true
    this.jumpCharge = 1
  }

  giveBlast() {
    this.red = true
    this.blastCharge = 1
  }

  giveFreeze() {
    this.white = true
    this.iceCharge = 1
  }

  // Old Pick's chip (Lanternside.js): Freeze, and a hit bursts them.
  giveShatter() {
    this.giveFreeze()
    this.shatter = true
    if (this.shards) return
    const B = this.F.B
    this.shards = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.17 * B), new THREE.MeshBasicMaterial({ color: 0xc9f6ff, transparent: true, opacity: 0.9, fog: false }), SHARDS)
    this.shards.name = 'gf-shards'
    this.shards.count = 0
    this.shards.frustumCulled = false
    this.F._group.add(this.shards)
  }

  // The two gems on the garden's stone: Super Jump, and a crash.
  giveComet() {
    this.giveJump()
    this.comet = true
    if (this.crater) return
    const B = this.F.B
    const mat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, fog: false })
    this.crater = new THREE.Mesh(new THREE.RingGeometry(0.82 * B, B, 48).rotateX(-Math.PI / 2), mat(0x7dfff0, 0.9))
    this.dust = new THREE.Mesh(new THREE.SphereGeometry(B, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x4ad8ff, 0.35))
    this.tail = new THREE.Mesh(new THREE.ConeGeometry(0.75 * B, 5 * B, 18, 1, true), mat(0x7dfff0, 0.5))
    for (const m of [this.crater, this.dust, this.tail]) {
      m.name = 'gf-comet'
      m.visible = false
      m.frustumCulled = false
      this.F._group.add(m)
    }
  }

  // The gates' stone: the green gem and the red one at once.
  giveRocket() {
    this.rocket = true
    this.rocketCharge = 1
    if (this.flame) return
    const B = this.F.B
    const mat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, fog: false })
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.55 * B, 4 * B, 18, 1, true).rotateX(Math.PI), mat(0xff9a2a, 0.65))
    this.puff = new THREE.Mesh(new THREE.RingGeometry(0.7 * B, B, 40).rotateX(-Math.PI / 2), mat(0xffc24a, 0.9))
    this.wind = new THREE.Mesh(new THREE.TorusGeometry(0.7 * B, 0.06 * B, 6, 32).rotateX(Math.PI / 2), mat(0xffd84a, 0.9))
    for (const m of [this.flame, this.puff, this.wind]) {
      m.name = 'gf-rocket'
      m.visible = false
      m.frustumCulled = false
      this.F._group.add(m)
    }
  }

  // The storm's stone: the blue gem and the white one at once.
  giveDome() {
    this.give()
    this.dome = true
    this.bubble.material.color.set(0xbff2ff)
    if (this.ribs) return
    // (Ice all over it.)
    const B = this.F.B
    this.ribs = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(SHIELD_R * B * 0.995, 2), 1), new THREE.LineBasicMaterial({ color: 0xeaffff, transparent: true, opacity: 0.55, fog: false }))
    this.bubble.add(this.ribs)
  }

  // How big it is, how long it stays, how long till the next.
  get _r() {
    return this.dome ? DOME_R : SHIELD_R
  }

  get _secs() {
    return this.dome ? DOME_S : SHIELD_S
  }

  get _again() {
    return this.dome ? DOME_RECHARGE_S : RECHARGE_S
  }

  _brittle(zb) {
    if (this.shatter && !zb.gfBoss) zb.gfBrittle = zb.gfMini ? SHATTER_MINI : 1
  }

  // (host) One went down while frozen: it bursts, the next one's turn.
  shattered(zb, n = 1) {
    if (!this.shatter || !zb.gfBrittle || !(zb.frozen > 0)) return false
    const { x, y, z } = zb
    const link = zb.gfLink || n
    this.bursts++
    this.best = Math.max(this.best, link)
    this._burst(x, y, z, link)
    this.F.online?.event('shatter', x, y, z, link)
    this.F.loot.spawn(link % 3 === 0 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: SHATTER_COINS }, x, y + 1.6, z)
    this._chain.push({ t: SHATTER_GAP_S, x, y, z, link: link + 1, by: zb.lastBy || null })
    this.F.line?.burst?.(link)
    return true
  }

  _burst(x, y, z, link) {
    play(link % 2 ? 'chime' : 'snowSplat')
    play('pop')
    this.F.s._shake?.(Math.min(7, 2 + link * 0.6))
    for (let i = 0; i < 9; i++) {
      if (this._shards.length >= SHARDS) this._shards.shift()
      const a = i * 2.4 + link
      this._shards.push({ x, y: y + 0.5 + (i % 4) * 0.4, z, vx: Math.cos(a) * (3 + (i % 3)), vy: 3 + (i % 3) * 1.6, vz: Math.sin(a) * (3 + (i % 3)), t: SHARD_S, r: a })
    }
  }

  _shatterStep(dt) {
    if (!this.shards) return
    const { s, B } = this.F
    const mirror = this.F.online?.mirror
    for (const c of [...this._chain]) {
      c.t -= dt
      if (c.t > 0) continue
      this._chain.splice(this._chain.indexOf(c), 1)
      if (mirror) continue
      let best = null
      let bd = SHATTER_R
      for (const zb of s.zombies) {
        if (!(zb.health > 0) || !(zb.frozen > 0) || zb.gfBrittle !== 1) continue
        const d = Math.hypot(zb.x - c.x, zb.z - c.z)
        if (d < bd && Math.abs(zb.y - c.y) < 4) {
          bd = d
          best = zb
        }
      }
      if (!best) continue
      best.gfLink = c.link
      s.damageZombie(best, best.health + 1, null, c.by)
    }
    if (!this._shards.length && !this.shards.count) return
    this._shards = this._shards.filter((o) => (o.t -= dt) > 0)
    this.shards.count = this._shards.length
    this._shards.forEach((o, i) => {
      o.vy -= 14 * dt
      o.x += o.vx * dt
      o.y += o.vy * dt
      o.z += o.vz * dt
      _shell.position.set(o.x * B, o.y * B, o.z * B)
      _shell.rotation.set(o.r + o.t * 9, o.r, o.t * 7)
      _shell.scale.setScalar(o.t / SHARD_S)
      _shell.updateMatrix()
      this.shards.setMatrixAt(i, _shell.matrix)
    })
    _shell.rotation.set(0, 0, 0)
    this.shards.instanceMatrix.needsUpdate = true
  }

  // A gem goes back in the machine (LastFog.js): its power's gone.
  take(id) {
    if (id === 'blue') {
      this.shield = false
      this.left = 0
      this.bubble.visible = false
      hidePill('gfgem')
    } else if (id === 'green') {
      this.jump = false
      this.ring.visible = false
      hidePill('gfjump')
    } else if (id === 'red') {
      this.red = false
      this.ball.visible = this.wave.visible = false
      hidePill('gfblast')
    } else {
      this.white = false
      this.frost.visible = false
      this.shells.count = 0
      hidePill('gffreeze')
    }
  }

  // ---- Online: the zombies are the host's, so a friend's blast and freeze
  // are done there; what they look like goes to everyone. ----

  act(kind, who) {
    if (kind === 'blast') this._blastFrom(who, who.pid)
    else if (kind === 'freeze') this._freezeFrom(who)
    else if (kind === 'comet') this._cometFrom(who, who.pid)
    else if (kind === 'rocket') this._rocketFrom(who, who.pid)
  }

  // -> true if that was one of these.
  show(kind, [x, y, z, link]) {
    if (kind === 'shatter') {
      this._burst(x, y, z, link || 1)
      return true
    }
    const me = this.F.s.bodyPos()
    if (kind === 'comet') {
      // (Mine I've seen already.)
      if (Math.hypot(me.x - x, me.z - z) > 3 || !(this._cometT > 0)) this._cometLook({ x, y, z })
      return true
    }
    if (kind === 'rocket') {
      if (Math.hypot(me.x - x, me.z - z) > 3 || !(this._rocketT > 0)) this._rocketLook({ x, y, z })
      return true
    }
    if (kind !== 'blast' && kind !== 'freeze') return false
    const p = { x, y, z }
    const own = Math.hypot(me.x - x, me.z - z) < 8 && (kind === 'blast' ? this.red && this.blastCharge < 0.1 : this.white && this.iceCharge < 0.1)
    if (kind === 'blast') {
      if (!own) this._blastLook(p)
    } else {
      if (!own) this._freezeLook(p)
      for (const zb of this._freezable(p)) {
        zb.frozen = FREEZE_S
        if (!zb.gfBoss && !this._iced.includes(zb)) this._iced.push(zb)
      }
    }
    return true
  }

  // Freeze, from someone at p. -> true if it went off.
  freeze(p) {
    if (!this.white || this.iceCharge < 1 || this.F.over) return false
    this.iceCharge = 0
    if (this.F.online?.mirror) {
      this._freezeLook(p)
      this.F.online.act('freeze')
    } else this._freezeFrom(p)
    return true
  }

  // (Not one still climbing out: it would hang there.)
  _freezable(p) {
    return this.F.s.zombies.filter((zb) => zb.health > 0 && !zb.gfOut && !zb.gfLeap && Math.abs(zb.y - p.y) <= FREEZE_UP && Math.hypot(zb.x - p.x, zb.z - p.z) <= FREEZE_R)
  }

  _freezeLook(p) {
    const { s, B } = this.F
    this._iceT = FREEZE_SHOW_S
    this.frost.position.set(p.x * B, (p.y + 0.12) * B, p.z * B)
    s._shake?.(5)
    play('snowSplat')
    play('chime')
    play('whoosh')
  }

  _freezeFrom(p) {
    this.freezes++
    this._freezeLook(p)
    this.F.online?.event('freeze', p.x, p.y, p.z)
    for (const zb of this._freezable(p)) {
      zb.frozen = Math.max(zb.frozen || 0, zb.gfBoss ? FREEZE_BOSS_S : FREEZE_S)
      this._brittle(zb)
      if (!zb.gfBoss && !this._iced.includes(zb)) this._iced.push(zb)
    }
    this.F.line?.froze?.(p)
  }

  _iceStep(dt) {
    if (!this.white && !(this._iceT > 0) && !this._iced.length && !this.shells.count) return
    const B = this.F.B
    if (this.F.online?.mirror) for (const zb of this._iced) zb.frozen -= dt
    if (this._iceT > 0) {
      this._iceT = Math.max(0, this._iceT - dt)
      const k = 1 - this._iceT / FREEZE_SHOW_S
      this.frost.visible = this._iceT > 0
      this.frost.scale.setScalar(Math.max(0.01, FREEZE_R * (1 - (1 - k) ** 3)))
      this.frost.material.opacity = 0.9 * (1 - k)
    }
    if (this._iced.length || this.shells.count) {
      this._iced = this._iced.filter((zb) => zb.frozen > 0 && !this.F._gone(zb))
      this.shells.count = Math.min(SHELLS, this._iced.length)
      for (let i = 0; i < this.shells.count; i++) {
        const zb = this._iced[i]
        _shell.position.set(zb.x * B, (zb.y + 1.05) * B, zb.z * B)
        _shell.rotation.y = zb.group.rotation.y
        _shell.scale.setScalar(zb.size || 1)
        _shell.updateMatrix()
        this.shells.setMatrixAt(i, _shell.matrix)
      }
      this.shells.instanceMatrix.needsUpdate = true
    }
    if (!this.white) return
    if (this.iceCharge < 1) {
      this.iceCharge = Math.min(1, this.iceCharge + (dt * this.rate) / FREEZE_RECHARGE_S)
      if (this.iceCharge >= 1) play('chime')
    }
    // (A phone has the ice button, with a ring that fills.)
    if (this.F.over || document.body.classList.contains('touch-play-on')) hidePill('gffreeze')
    else showPill('gffreeze', this.iceCharge < 1 ? t(this.shatter ? 'gfShatterCharge' : 'gfFreezeCharge', { n: Math.ceil(((1 - this.iceCharge) * FREEZE_RECHARGE_S) / this.rate) }) : t(this.shatter ? 'gfShatterReady' : 'gfFreezeReady', { key: freezeKey() }))
  }

  // The Gem Blast, from someone at p. -> true if it went off.
  blast(p) {
    if (!this.red || this.blastCharge < 1 || this.F.over) return false
    this.blastCharge = 0
    if (this.F.online?.mirror) {
      this._blastLook(p)
      this.F.online.act('blast')
    } else this._blastFrom(p)
    return true
  }

  _blastLook(p) {
    const { s, B } = this.F
    this._blastT = BLAST_SHOW_S
    for (const m of [this.ball, this.wave]) m.position.set(p.x * B, (p.y + (m === this.wave ? 0.1 : 0.6)) * B, p.z * B)
    s._shake?.(14)
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('diamondZombie')
  }

  // by: the friend whose blast it is.
  _blastFrom(p, by = null) {
    const { s } = this.F
    this.blasts++
    this._blastLook(p)
    this.F.online?.event('blast', p.x, p.y, p.z)
    let rain = 0
    for (const zb of [...s.zombies]) {
      if (!(zb.health > 0) || zb.gfShield || Math.abs(zb.y - p.y) > BLAST_UP) continue
      const dx = zb.x - p.x
      const dz = zb.z - p.z
      const d = Math.hypot(dx, dz)
      if (d > BLAST_R) continue
      const { x, y, z } = zb
      s.damageZombie(zb, zb.gfBoss ? zb.maxHealth * BLAST_BOSS : zb.health + 1, { x: dx / (d || 1), y: 0, z: dz / (d || 1) }, by)
      if (zb.health > 0) continue
      // It rains: coins from high up, a gem now and then.
      for (let i = 0; i < 2 && rain < RAIN_MAX; i++, rain++) {
        this.F.loot.spawn(rain % 6 === 5 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: RAIN_COINS }, x + (Math.random() - 0.5) * 3, y + 5 + Math.random() * 3, z + (Math.random() - 0.5) * 3)
      }
    }
    if (rain) play('firework')
    this.F.line?.blasted?.(p)
  }

  _blastStep(dt) {
    if (this._blastT > 0) {
      this._blastT = Math.max(0, this._blastT - dt)
      const k = 1 - this._blastT / BLAST_SHOW_S
      const r = BLAST_R * (1 - (1 - k) ** 3)
      this.ball.visible = this.wave.visible = this._blastT > 0
      this.ball.scale.setScalar(Math.max(0.01, r))
      this.wave.scale.setScalar(Math.max(0.01, r))
      this.ball.material.opacity = 0.4 * (1 - k)
      this.wave.material.opacity = 0.9 * (1 - k)
    }
    if (!this.red) return
    if (this.blastCharge < 1) {
      this.blastCharge = Math.min(1, this.blastCharge + (dt * this.rate) / BLAST_RECHARGE_S)
      if (this.blastCharge >= 1) play('chime')
    }
    // (A phone has the red button, with a ring that fills.)
    if (this.F.over || document.body.classList.contains('touch-play-on')) hidePill('gfblast')
    else showPill('gfblast', this.blastCharge < 1 ? t('gfBlastCharge', { n: Math.ceil(((1 - this.blastCharge) * BLAST_RECHARGE_S) / this.rate) }) : t('gfBlastReady', { key: blastKey() }))
  }

  // Jump pressed in the air (BuildTryMode, CouchCoop) by someone at p.
  // -> how fast up, 0 if it isn't ready. Comet: once more, and it's down
  // (less than 0).
  leap(p) {
    const i = this.F.s.couch?.p2 === p ? 1 : 0
    if (this.comet && this._air[i] === 1 && !this.F.over) {
      this._air[i] = 2
      play('whoosh')
      play('whistle')
      return -COMET_V
    }
    if (!this.jump || this.jumpCharge < 1 || this.F.over) return 0
    this.jumpCharge = 0
    this._ringT = RING_S
    if (this.comet) {
      this._air[i] = 1
      this._airT[i] = 0
    }
    const B = this.F.B
    this.ring.position.set(p.x * B, (p.y + 0.05) * B, p.z * B)
    play('boingBig')
    play('chime')
    return SUPER_V
  }

  // Someone at p has Jump down, or not (BuildTryMode, CouchCoop; every step).
  // -> how fast up, now they've let go; -1: held, so no hopping; 0: nothing.
  lift(p, held, ground, dt) {
    const i = this.F.s.couch?.p2 === p ? 1 : 0
    if (!this.rocket || this.F.over || this.rocketCharge < 1) {
      this._hold[i] = 0
      return 0
    }
    if (held) {
      // (It starts with your feet on the ground; the first press still hops.)
      if (!ground && !this._hold[i]) return 0
      const was = this._hold[i]
      this._hold[i] += dt
      if (was < ROCKET_HOLD_S && this._hold[i] >= ROCKET_HOLD_S) play('chime')
      return -1
    }
    const ready = this._hold[i] >= ROCKET_HOLD_S
    this._hold[i] = 0
    if (!ready) return 0
    this.rocketCharge = 0
    this._air[i] = 1
    this._airT[i] = 0
    this._flew[i] = true
    this.rockets++
    if (this.F.online?.mirror) {
      this._rocketLook(p)
      this.F.online.act('rocket')
    } else this._rocketFrom(p)
    return ROCKET_V
  }

  // Up there you hang a moment (time to shoot). -> times gravity.
  floats(p, vy) {
    const i = this.F.s.couch?.p2 === p ? 1 : 0
    return this._flew[i] && this._air[i] === 1 && Math.abs(vy) < ROCKET_HANG_V ? ROCKET_HANG : 1
  }

  _rocketLook(p) {
    const { s, B } = this.F
    this._rocketT = ROCKET_SHOW_S
    this.puff?.position.set(p.x * B, (p.y + 0.1) * B, p.z * B)
    s._shake?.(9)
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('whoosh')
    play('firework')
  }

  // (host) Whoever stood too close.
  _rocketFrom(p, by = null) {
    const { s } = this.F
    this._rocketLook(p)
    this.F.online?.event('rocket', p.x, p.y, p.z)
    for (const zb of [...s.zombies]) {
      const dx = zb.x - p.x
      const dz = zb.z - p.z
      const d = Math.hypot(dx, dz) || 1
      if (!(zb.health > 0) || zb.gfShield || zb.gfBoss || d > ROCKET_R || Math.abs(zb.y - p.y) > 3) continue
      s.damageZombie(zb, (zb.maxHealth * ROCKET_HURT) / (zb.gfMini ? 3 : 1), { x: dx / d, y: 0, z: dz / d }, by)
      if (!(zb.health > 0) || zb.gfLeap || zb.gfOut) continue
      zb.vx += (dx / d) * 11
      zb.vz += (dz / d) * 11
      zb.frozen = Math.max(zb.frozen || 0, 1)
    }
    this.F.line?.launched?.(p)
  }

  _rocketStep(dt) {
    if (!this.rocket) return
    const s = this.F.s
    const B = this.F.B
    const T = performance.now() / 1000
    this.flame.visible = this.wind.visible = false
    for (const i of [0, 1]) {
      const p = i ? s.couch?.p2 : s.bm.tryMode.pos
      if (!p) continue
      if (this._flew[i] && !this._air[i]) this._flew[i] = false
      // Fire under your feet, on the way up.
      if (this._flew[i] && this._air[i] === 1 && this._airT[i] < 0.9) {
        this.flame.visible = true
        this.flame.position.set(p.x * B, (p.y - 1.9) * B, p.z * B)
        this.flame.scale.set(1, 0.8 + Math.sin(T * 50) * 0.2, 1)
      }
      // Winding up: rings round your feet.
      if (this._hold[i] > 0.15) {
        const k = Math.min(1, this._hold[i] / ROCKET_HOLD_S)
        this.wind.visible = true
        this.wind.position.set(p.x * B, (p.y + 0.15 + ((T * 2.4) % 1) * 0.8 * k) * B, p.z * B)
        this.wind.scale.setScalar(1.5 - k * 0.6)
        this.wind.material.color.setHex(k >= 1 ? 0x7dff8a : 0xffd84a)
      }
    }
    if (this._rocketT > 0) {
      this._rocketT = Math.max(0, this._rocketT - dt)
      const k = 1 - this._rocketT / ROCKET_SHOW_S
      this.puff.visible = this._rocketT > 0
      this.puff.scale.setScalar(Math.max(0.01, ROCKET_R * (1 - (1 - k) ** 3)))
      this.puff.material.opacity = 0.9 * (1 - k)
    }
    if (this.rocketCharge < 1) {
      this.rocketCharge = Math.min(1, this.rocketCharge + (dt * this.rate) / ROCKET_RECHARGE_S)
      if (this.rocketCharge >= 1) play('chime')
    }
    if (this.F.over) hidePill('gfrocket')
    else showPill('gfrocket', this.rocketCharge < 1 ? t('gfRocketCharge', { n: Math.ceil(((1 - this.rocketCharge) * ROCKET_RECHARGE_S) / this.rate) }) : t(this._hold[0] >= ROCKET_HOLD_S ? 'gfRocketGo' : this._hold[0] > 0.15 ? 'gfRocketHold' : 'gfRocketReady', { key: jumpKey() }))
  }

  // Up there, coming down, and there.
  _cometStep(dt) {
    if (!this.comet) return
    const s = this.F.s
    const B = this.F.B
    this.tail.visible = false
    for (const i of [0, 1]) {
      if (!this._air[i]) continue
      const p = i ? s.couch?.p2 : s.bm.tryMode.pos
      if (!p) {
        this._air[i] = 0
        continue
      }
      this._airT[i] += dt
      if (this._air[i] === 2) {
        this.tail.visible = true
        this.tail.position.set(p.x * B, (p.y + 3.4) * B, p.z * B)
      }
      if (!(i ? p.onGround : s.bm.tryMode.onGround) || (this._airT[i] < 0.12 && this._air[i] === 1)) continue
      const down = this._air[i] === 2
      this._air[i] = 0
      if (down) this._land(p, i)
    }
    if (!(this._cometT > 0)) return
    this._cometT = Math.max(0, this._cometT - dt)
    const k = 1 - this._cometT / COMET_SHOW_S
    const r = COMET_R * (1 - (1 - k) ** 3)
    this.crater.visible = this.dust.visible = this._cometT > 0
    this.crater.scale.setScalar(Math.max(0.01, r))
    this.dust.scale.set(Math.max(0.01, r), Math.max(0.01, r * 0.4), Math.max(0.01, r))
    this.crater.material.opacity = 0.9 * (1 - k)
    this.dust.material.opacity = 0.35 * (1 - k)
  }

  _land(p, i) {
    if (!i) this.F.s._biteSafeUntil = performance.now() + COMET_SAFE_S * 1000
    if (this.F.online?.mirror) {
      this._cometLook(p)
      this.F.online.act('comet')
    } else this._cometFrom(p)
  }

  _cometLook(p) {
    const { s, B } = this.F
    this.comets++
    if (!this.crater) return
    this._cometT = COMET_SHOW_S
    for (const m of [this.crater, this.dust]) m.position.set(p.x * B, (p.y + 0.12) * B, p.z * B)
    s._shake?.(15)
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('crumble')
    play('thud')
  }

  // (host) Everything close is thrown back, hurt. by: the friend who did.
  _cometFrom(p, by = null) {
    const { s } = this.F
    this._cometLook(p)
    this.F.online?.event('comet', p.x, p.y, p.z)
    for (const zb of [...s.zombies]) {
      const dx = zb.x - p.x
      const dz = zb.z - p.z
      const d = Math.hypot(dx, dz) || 1
      if (!(zb.health > 0) || zb.gfShield || d > COMET_R || Math.abs(zb.y - p.y) > COMET_UP) continue
      s.damageZombie(zb, zb.maxHealth * (zb.gfBoss ? COMET_BOSS : zb.gfMini ? COMET_HURT / 3 : COMET_HURT), { x: dx / d, y: 0, z: dz / d }, by)
      if (!(zb.health > 0) || zb.gfBoss || zb.gfLeap || zb.gfOut) continue
      zb.vx += (dx / d) * COMET_THROW
      zb.vz += (dz / d) * COMET_THROW
      zb.frozen = Math.max(zb.frozen || 0, COMET_STUN_S)
    }
    this.F.line?.crashed?.(p)
  }

  _jumpStep(dt) {
    this._cometStep(dt)
    this._rocketStep(dt)
    if (!this.jump) return
    if (this._ringT > 0) {
      this._ringT = Math.max(0, this._ringT - dt)
      this.ring.visible = this._ringT > 0
      this.ring.scale.setScalar(1 + (1 - this._ringT / RING_S) * 2.5)
      this.ring.material.opacity = 0.8 * (this._ringT / RING_S)
    }
    if (this.jumpCharge < 1) {
      this.jumpCharge = Math.min(1, this.jumpCharge + (dt * this.rate) / JUMP_RECHARGE_S)
      if (this.jumpCharge >= 1) play('chime')
    }
    if (this.F.over) hidePill('gfjump')
    else if (this.comet && this._air[0] === 1) showPill('gfjump', t('gfCometNow'))
    else showPill('gfjump', this.jumpCharge < 1 ? t(this.comet ? 'gfCometCharge' : 'gfJumpCharge', { n: Math.ceil(((1 - this.jumpCharge) * JUMP_RECHARGE_S) / this.rate) }) : t(this.comet ? 'gfCometReady' : 'gfJumpReady'))
  }

  get on() {
    return this.left > 0
  }

  // Where the bubble is: round the one who set it off.
  _at() {
    const s = this.F.s
    return this._p2 && s.couch?.p2 ? s.couch.p2 : s.bodyPos()
  }

  // The friends whose bubble is up (online).
  _friends() {
    return this.F.online?.standing().filter((q) => q.gf?.b) || []
  }

  // Somebody's bubble is up.
  get anyOn() {
    return this.on || this._friends().length > 0
  }

  // Is someone standing at p safe inside one?
  covers(p) {
    return [...(this.on ? [this._at()] : []), ...this._friends()].some((c) => Math.hypot(p.x - c.x, p.z - c.z) < this._r && Math.abs(p.y - c.y) < this._r)
  }

  // The Use key, when nothing closer wanted it. -> true if it went off.
  use(p) {
    if (!this.shield || this.on || this.charge < 1 || this.F.over || (this.F.online && !this.F.online.isMe(p))) return false
    const s = this.F.s
    this._p2 = !!s.couch?.p2 && p === s.couch.p2
    this.left = this._secs
    this.charge = 0
    this._stun(p)
    s._shake?.(4)
    play('bubbleBlow')
    play('chime')
    return true
  }

  _stun(p) {
    if (this.F.online?.mirror) return
    for (const zb of this.F.s.zombies) {
      if (zb.health > 0 && !zb.gfBoss && !zb.gfLeap && Math.hypot(zb.x - p.x, zb.z - p.z) < this._r + 1) zb.frozen = Math.max(zb.frozen || 0, STUN_S)
    }
  }

  // Friends' bubbles; the host's game keeps the zombies out of them.
  _friendStep(dt) {
    const B = this.F.B
    const up = this._friends()
    for (const [pid, o] of this._theirs) if (!up.some((q) => q.pid === pid)) {
      o.m.removeFromParent()
      o.m.material.dispose()
      this._theirs.delete(pid)
    }
    for (const q of up) {
      let o = this._theirs.get(q.pid)
      if (!o) {
        o = { m: this.bubble.clone(), age: 0 }
        o.m.material = this.bubble.material.clone()
        o.m.material.opacity = 0.2
        o.m.visible = true
        this.F._group.add(o.m)
        this._theirs.set(q.pid, o)
        this._stun(q)
        play('bubbleBlow')
      }
      o.age += dt
      o.m.position.set(q.x * B, (q.y + 0.9) * B, q.z * B)
      o.m.scale.setScalar((Math.min(1, 0.15 + o.age * 4) * this._r) / SHIELD_R)
      if (!this.F.online.mirror) this._push(dt, q)
    }
  }

  _push(dt, c = this._at()) {
    const s = this.F.s
    for (const zb of s.zombies) {
      if (!(zb.health > 0) || zb.gfBoss || zb.gfLeap || Math.abs(zb.y - c.y) > this._r) continue
      const dx = zb.x - c.x
      const dz = zb.z - c.z
      const d = Math.hypot(dx, dz)
      if (d >= this._r + 0.3) continue
      // (The dome's cold: it freezes them to its side.)
      if (this.dome && !zb.gfOut && !(zb.frozen > 0.5)) {
        zb.frozen = DOME_ICE_S
        this._brittle(zb)
        if (!this._iced.includes(zb)) this._iced.push(zb)
        play('chime')
      }
      const step = Math.min(PUSH * dt, this._r + 0.3 - d)
      const x = zb.x + (d > 0.01 ? dx / d : 1) * step
      const z = zb.z + (d > 0.01 ? dz / d : 0) * step
      // (Never into a wall.)
      const y = Math.floor(zb.y + 0.1)
      if (s.bm.getBlockAt(Math.floor(x), y, Math.floor(z)) || s.bm.getBlockAt(Math.floor(x), y + 1, Math.floor(z))) continue
      zb.x = x
      zb.z = z
    }
  }

  // Each frame; dt is 0 while someone's talking.
  update(dt) {
    this._jumpStep(dt)
    this._blastStep(dt)
    this._iceStep(dt)
    this._shatterStep(dt)
    if (this.F.online) this._friendStep(dt)
    if (!this.shield) return
    if (this.on) {
      this.left = Math.max(0, this.left - dt)
      const c = this._at()
      const age = this._secs - this.left
      const B = this.F.B
      this.bubble.visible = this.on
      this.bubble.position.set(c.x * B, (c.y + 0.9) * B, c.z * B)
      this.bubble.scale.setScalar((Math.min(1, 0.15 + age * 4) * this._r) / SHIELD_R)
      // Thinner as it runs out.
      this.bubble.material.opacity = 0.08 + 0.16 * Math.min(1, this.left)
      if (!this.F.online?.mirror) this._push(dt, c)
      if (!this.on) play('pop')
    } else if (this.charge < 1) {
      this.charge = Math.min(1, this.charge + (dt * this.rate) / this._again)
      if (this.charge >= 1) play('chime')
    }
    if (this.F.over) hidePill('gfgem')
    else showPill('gfgem', this.on ? t(this.dome ? 'gfDomeOn' : 'gfShieldOn', { n: Math.ceil(this.left) }) : this.charge < 1 ? t(this.dome ? 'gfDomeCharge' : 'gfShieldCharge', { n: Math.ceil(((1 - this.charge) * this._again) / this.rate) }) : t(this.dome ? 'gfDomeReady' : 'gfShieldReady', { key: useKey() }))
  }

  dispose() {
    hidePill('gfgem')
    hidePill('gfjump')
    hidePill('gfblast')
    hidePill('gffreeze')
    hidePill('gfrocket')
    this.left = 0
    this.shield = false
    this.dome = false
    this.jump = false
    this.comet = false
    this.rocket = false
    this.red = false
    this.white = false
    this._iced = []
    for (const o of this._theirs.values()) o.m.removeFromParent()
    this._theirs.clear()
    if (this.shards) this.F._dropMesh(this.shards)
    if (this.crater) for (const m of [this.crater, this.dust, this.tail]) this.F._dropMesh(m)
    if (this.flame) for (const m of [this.flame, this.puff, this.wind]) this.F._dropMesh(m)
    this.F._dropMesh(this.frost)
    this.F._dropMesh(this.shells)
    this.F._dropMesh(this.bubble)
    this.F._dropMesh(this.ring)
    this.F._dropMesh(this.ball)
    this.F._dropMesh(this.wave)
  }
}
