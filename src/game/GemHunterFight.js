// The Gold Fog, Chapter 3 Mission 2 (2026-12-23): the big zombie that
// swallowed the blue Heart Gem. It hides in the fog (the owner's pick): all
// you see is the gem's blue glow, circling you. The glow goes out, comes
// back somewhere else, then it charges.
//   - A charge that misses leaves it dazed for a moment: shoot.
//   - One that runs into the camp's big light dazes it for longer.
//   - Part 2: it calls zombies. Part 3: false glows, faster charges.
// One big real zombie, same shape as CollectorFight (GoldFog's `_fight`).
// Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { zombieHealth } from './BuildSurvival.js'
import { bossHealth } from './GoldFogCoop.js'
import { passed } from './IslandPart.js'
import { STORY_Y } from './GoldFogPlaces.js'

export const HUNTER_HP = 22 // times a plain zombie's health
const SIZE = 1.9
const FAR = 12 // how far off it circles
const STALK_S = 2.6
const DARK_S = 1.1
const WARN_S = [1.1, 1, 0.75] // the glow swells before a charge, by part
const SPEED = [10, 11, 13]
const PAST = 4 // it runs on past where you stood
const HIT_R = 1.9
const HIT_DMG = 18
export const LIGHT_R = 4.5
export const DAZE_S = 2.4
export const DAZE_LIGHT_S = 5
const CALL_N = 4
const COIN_DROPS = 12
const GEM_DROPS = 5

const STATES = ['dark', 'stalk', 'warn', 'charge', 'dazed']

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class GemHunterFight {
  // area: { x0, x1, z0, z1 } it stays in; light: [x, z].
  constructor(fog, line, area, light) {
    this.fog = fog
    this.L = line
    this.area = area
    this.light = light
    this.nameKey = 'gfHunter'
    this.part = 1
    this.shield = false
    this.state = 'dark'
    this._t = 0
    this._left = DARK_S
    this._stalks = 0
    this._turn = 1
    this._a = 0
    this._go = null
    this._fakes = []
    this._from = null // where the charge was last frame (online)
    this._hit = new Set()
    this.zb = this.mirror ? null : this._make()
    if (this.zb) this._show(false, false)
  }

  get s() {
    return this.fog.s
  }

  // ---- Online (GoldFogNet.js): the host's fight, on everyone's screen ----

  get mirror() {
    return !!this.fog.online?.mirror
  }

  net() {
    const B = this.fog.B
    return [this.part, STATES.indexOf(this.state), ...this._fakes.flatMap((m) => [m.position.x / B, m.position.z / B])]
  }

  adopt(zb) {
    zb.size = SIZE
    zb.gfBoss = true
    zb.tag?.removeFromParent()
    this.zb = zb
    this._gemOn(zb)
    this._show(false, false)
    this.fog._renderBar()
  }

  follow([part, state, ...fakes]) {
    if (part !== this.part) this._partLook(part)
    const now = STATES[state] || this.state
    if (now !== this.state) {
      this.state = now
      if (now === 'stalk') play('mirrorGhost')
      else if (now === 'warn') play('warn')
      else if (now === 'charge') {
        play('stinger')
        this._hit.clear()
        this._from = null
      } else if (now === 'dazed') play('thud')
    }
    while (this._fakes.length > fakes.length / 2) this.fog._dropMesh(this._fakes.pop())
    for (let i = 0; i * 2 + 1 < fakes.length; i++) {
      if (!this._fakes[i]) this.fog._group.add(this._fakes[i] = this._glow(0.34))
      this._putFake(this._fakes[i], fakes[i * 2], fakes[i * 2 + 1])
    }
  }

  on(kind) {
    if (kind !== 'burst') return false
    this._downLook()
    return true
  }

  // Gone, one way or another.
  over() {
    this._dropFakes()
    this.zb = null
    this.fog._renderBar()
  }

  // On a friend's screen: what it looks like, and does it run into me?
  _mirrorStep(dt) {
    const zb = this.zb
    this._t += dt
    this._gemSpin(dt)
    this._show(this.state !== 'dark', this.state === 'charge' || this.state === 'dazed')
    if (this.state !== 'charge') return
    const [x, z] = this._from || [zb.x, zb.z]
    if (Math.hypot(zb.x - x, zb.z - z) < 5) this._runInto(x, z)
    this._from = [zb.x, zb.z]
  }

  _runInto(x, z) {
    const zb = this.zb
    for (const o of this.L.mine()) {
      if (this._hit.has(o.p2) || passed(o.p, x, z, zb.x, zb.z) > HIT_R || Math.abs(o.p.y - zb.y) > 2) continue
      this._hit.add(o.p2)
      o.hurt(HIT_DMG)
      this.s._shake?.(8)
    }
  }

  _gemSpin(dt) {
    this.gem.rotation.y += dt * 3
    this.gem.scale.setScalar(this.state === 'warn' ? 1.3 + Math.sin(this._t * 9) * 0.35 : 1)
  }

  get hp() {
    const zb = this.zb
    return zb && zb.health > 0 ? zb.health / zb.maxHealth : 0
  }

  _glow(r) {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(r * this.fog.B), new THREE.MeshBasicMaterial({ color: 0x3aa8ff, fog: false }))
    const halo = new THREE.Mesh(new THREE.SphereGeometry(r * 2.2 * this.fog.B, 14, 10), new THREE.MeshBasicMaterial({ color: 0x3aa8ff, transparent: true, opacity: 0.28, depthWrite: false, fog: false }))
    m.add(halo)
    return m
  }

  _make() {
    const s = this.s
    const { x1, z0, z1 } = this.area
    const zb = s._makeZombie(++s._zid, x1 - 2, STORY_Y + 1, (z0 + z1) / 2, zombieHealth(1) * HUNTER_HP, true, null, { size: SIZE })
    if (!zb) return null
    zb.extra = true
    zb.noSun = true
    zb.gfStory = true
    zb.gfBoss = true
    bossHealth(this.fog, zb)
    zb.maxHealth ||= zb.health
    zb.tag?.removeFromParent()
    this._gemOn(zb)
    this.fog._list.push(zb)
    return zb
  }

  _gemOn(zb) {
    this.gem = this._glow(0.34)
    this.gem.position.set(0, 1.9 * this.fog.B, 0.75 * this.fog.B)
    zb.group.add(this.gem)
  }

  // What you see of it: the glow, and (close up) all of it.
  _show(glow, body) {
    this.gem.visible = glow
    const zb = this.zb
    if (!zb) return
    // (Zombies are drawn all together, SurvivalZombies.drawZombies: that
    // skips a gfHidden one. Its hat or cape goes with the body.)
    zb.gfHidden = !body
    if (zb.body) zb.body.visible = body
    if (zb.glow) zb.glow.visible = body
    // Glow and body both gone: nothing to hit.
    zb.gfShield = !glow && !body
  }

  _closest() {
    const zb = this.zb
    let best = null
    let bd = Infinity
    for (const { p } of this.L.players()) {
      const d = Math.hypot(p.x - zb.x, p.z - zb.z)
      if (d < bd) {
        bd = d
        best = p
      }
    }
    return best
  }

  // A spot FAR from p at angle a, inside its area.
  _spot(p, a) {
    const { x0, x1, z0, z1 } = this.area
    return [Math.max(x0, Math.min(x1, p.x + Math.cos(a) * FAR)), Math.max(z0, Math.min(z1, p.z + Math.sin(a) * FAR))]
  }

  _set(state, left) {
    this.state = state
    this._left = left
  }

  // Moves it (GoldFog.runStep), all the time.
  move(zb, dt) {
    if (zb !== this.zb || this.fog.over) return false
    const p = this._closest()
    zb.y = STORY_Y + 1
    zb.vx = 0
    zb.vy = 0
    zb.vz = 0
    if (p && this.state !== 'charge' && this.state !== 'dazed') zb.group.rotation.y = Math.atan2(p.x - zb.x, p.z - zb.z)
    this.s._drawZombie(zb, dt, this.state === 'charge' ? 6 : 0)
    return true
  }

  // Each frame of the fight (GoldFog.update).
  update(dt) {
    const zb = this.zb
    if (!zb || this.fog._gone(zb)) return
    if (this.mirror) {
      this._mirrorStep(dt)
      return
    }
    this._t += dt
    this._left -= dt
    this._parts()
    const p = this._closest()
    if (!p) return
    const k = this.part - 1
    this._gemSpin(dt)
    if (this.state === 'dark') {
      this._show(false, false)
      if (this._left > 0) return
      // Back somewhere else.
      this._a = Math.random() * Math.PI * 2
      this._turn = Math.random() < 0.5 ? -1 : 1
      ;[zb.x, zb.z] = this._spot(p, this._a)
      this._setFakes(p)
      this._stalks++
      this._set('stalk', STALK_S)
      play('mirrorGhost')
    } else if (this.state === 'stalk') {
      this._show(true, false)
      this._a += this._turn * dt * 0.35
      ;[zb.x, zb.z] = this._spot(p, this._a)
      this._fakes.forEach((f, i) => this._placeFake(f, p, this._a + ((i + 1) * Math.PI * 2) / (this._fakes.length + 1)))
      if (this._left > 0) return
      // It goes dark once, then the next time it comes.
      if (this._stalks % 2) {
        this._dropFakes()
        this._set('dark', DARK_S)
      } else {
        this._set('warn', WARN_S[k])
        play('warn')
      }
    } else if (this.state === 'warn') {
      this._show(true, false)
      if (this._left > 0) return
      this._dropFakes()
      const dx = p.x - zb.x
      const dz = p.z - zb.z
      const d = Math.hypot(dx, dz) || 1
      this._go = { dx: dx / d, dz: dz / d, left: d + PAST }
      this._hit.clear()
      this._set('charge', 0)
      play('stinger')
    } else if (this.state === 'charge') this._charge(zb, dt, k)
    else if (this.state === 'dazed') {
      this._show(true, true)
      zb.group.rotation.y += Math.sin(this._t * 12) * 0.02
      if (this._left <= 0) this._set('dark', DARK_S)
    }
  }

  _charge(zb, dt, k) {
    this._show(true, true)
    const g = this._go
    const { x0, x1, z0, z1 } = this.area
    // (Small steps, so a slow frame can't jump it over you.)
    let move = Math.min(g.left, SPEED[k] * dt)
    while (move > 0) {
      const step = Math.min(0.5, move)
      move -= step
      g.left -= step
      const { x, z } = zb
      zb.x += g.dx * step
      zb.z += g.dz * step
      this._runInto(x, z)
      if (Math.hypot(zb.x - this.light[0], zb.z - this.light[1]) < LIGHT_R) {
        // Straight into the light.
        this._set('dazed', DAZE_LIGHT_S)
        play('zap')
        this.L._tell('dazzled', 'gfRI2Dazzled')
        return
      }
      if (zb.x < x0 || zb.x > x1 || zb.z < z0 || zb.z > z1) g.left = 0
      if (g.left <= 0) break
    }
    zb.group.rotation.y = Math.atan2(g.dx, g.dz)
    if (g.left > 0) return
    zb.x = Math.max(x0, Math.min(x1, zb.x))
    zb.z = Math.max(z0, Math.min(z1, zb.z))
    this._set('dazed', DAZE_S)
    play('thud')
  }

  // Part 2 calls zombies, part 3 brings the false glows.
  _parts() {
    const part = this.hp > 2 / 3 ? 1 : this.hp > 1 / 3 ? 2 : 3
    if (part <= this.part) return
    this._partLook(part)
    if (part === 3) return
    const [lx, lz] = this.light
    for (let i = 0; i < CALL_N; i++) {
      const a = (i / CALL_N) * Math.PI * 2 + 0.6
      this.fog._spawnQ.push({ p: [Math.round(lx + Math.cos(a) * 9), Math.round(lz + Math.sin(a) * 9)], item: null, called: true })
    }
  }

  _partLook(part) {
    this.part = part
    this.fog._renderBar()
    this.s._shake?.(6)
    if (part > 1) this.fog._radio(t(part === 3 ? 'gfRI2Fakes' : 'gfRI2Calls'))
  }

  _setFakes(p) {
    this._dropFakes()
    if (this.part < 3) return
    for (let i = 0; i < 2; i++) {
      const m = this._glow(0.34)
      this.fog._group.add(m)
      this._fakes.push(m)
      this._placeFake(m, p, this._a + ((i + 1) * Math.PI * 2) / 3)
    }
  }

  _placeFake(m, p, a) {
    this._putFake(m, ...this._spot(p, a))
  }

  _putFake(m, x, z) {
    const B = this.fog.B
    m.position.set(x * B, (STORY_Y + 2.9) * B, z * B)
  }

  _dropFakes() {
    for (const m of this._fakes) this.fog._dropMesh(m)
    this._fakes = []
  }

  // It's down (GoldFog.onKill): a big burst, and the blue gem.
  down(z) {
    const fog = this.fog
    fog._clearLeft()
    for (let i = 0; i < COIN_DROPS + GEM_DROPS; i++) {
      const a = (i / (COIN_DROPS + GEM_DROPS)) * Math.PI * 2
      const r = 1 + (i % 3)
      fog.loot.spawn(i < GEM_DROPS ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 6 }, z.x + Math.cos(a) * r, STORY_Y + 3, z.z + Math.sin(a) * r)
    }
    this.L.dropGem([z.x, STORY_Y + 1, z.z])
    fog.online?.event('burst')
    this._downLook()
    fog._next()
  }

  _downLook() {
    this.over()
    this.s._shake?.(10)
    play('firework')
    this.fog._radio(t('gfRI2Down'))
  }

  dispose() {
    this._dropFakes()
    const zb = this.zb
    if (zb && !this.fog._gone(zb)) {
      zb.gfShield = false
      this.s._removeZombie(zb)
      this.s.zombies = this.s.zombies.filter((o) => o !== zb)
    }
    this.zb = null
  }
}
