// The Gold Fog, Chapter 5 Mission 2 (2026-12-25): Glow Caves. Pretty, then
// creepy (the owner's pick):
//   - Giant mushrooms (CavePlace.js) light up when you come near, with a
//     note each. The first ones only have coins under them.
//   - From the third cave on, some light up what's asleep under them.
//   - The first miners' gold helmet (GoldArmor.js): the moment it's on, every
//     mushroom goes out, and the whole cave turns out to be full of treasure.
//   - It shows the cracked walls too: three rooms full of gold, and the
//     only way out.
// Two of you: two old mushrooms that only wake up together.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import * as coop from './GoldFogCoop.js'
import { CityPart } from './CityPart.js'
import { useKey } from './GemPowers.js'
import { STORY_Y } from './StoryHeight.js'
import { setCells } from './ManorPlace.js'
import { GoldHelmet, makeHelmet } from './GoldArmor.js'
import { GLOW_Z, GLOW_START, CAVES, SHROOMS, SHRINE, SECRETS, LOOK_AT, secretCells } from './CavePlace.js'

const Y = STORY_Y
const S = GLOW_Z
const EAST = Math.PI / 2
export const GLOW_TESS = [GLOW_START[0] - 1, S + 3.5]
export const GLOW_GAYMI = [GLOW_START[0] - 2, S - 3.5]
const LIGHT_R = 6.5 // a mushroom sees you this far off
const WAKE_R = 4.6 // and what's under it wakes this close
const WAKE_S = 0.55
const WAKE_MAX = 5 // no more get up with this many about
const DIM = 0.07 // asleep
const NOTE_GAP_S = 0.22
const USE_R = 3
const OUT_S = 3.4 // the helmet's on: everything goes dark for so long
const at = (list) => list.map(([x, dz, dy = 1]) => [x, S + dz, dy])
const cave = (i, dx = 0, dz = 0) => [CAVES[i][0] + dx + 0.5, S + CAVES[i][1] + dz + 0.5]

export const GLOW_STEPS = [
  { do: 'scene', lines: [['gaymi', 'gfC12a0'], ['tess', 'gfC12a1'], ['penny', 'gfC12a2']] },
  { do: 'goto', at: cave(1), r: 5, goal: 'gfGoalGlowIn', radio: 'gfRC12Pretty', tip: 'shrooms' },
  { do: 'goto', at: cave(2, -10, 4), r: 4, goal: 'gfGoalGlowOn', radio: 'gfRC12Quiet' },
  { do: 'kill', coins: 6, wake: true, at: at([[-14, -14], [-6, -4], [-2, -12], [-12, -2], [-7, -20], [-16, -8]]), goal: 'gfGoalUnder', radio: 'gfRC12Under' },
  // Team job: two old ones, that only wake up together.
  { do: 'team', job: 'spores', spots: [cave(2, 2, -8), cave(2, 4, 7)], r: 1.9, secs: 7, zombies: at([[-2, -10], [-10, -14], [-14, -4]]), goal: 'gfGoalTeam_spores', radio: 'gfRTeam_spores' },
  { do: 'goto', at: cave(3, -9, -4), r: 4, goal: 'gfGoalGlowOn', radio: 'gfRC12Dark', coins: 6, pre: at([[8, -8], [14, -7], [19, -2]]) },
  { do: 'kill', coins: 7, at: at([[26, 2], [34, 4], [38, 12], [30, 16], [24, 10], [40, 4], [32, 20]]), goal: 'gfGoalCreepy', radio: 'gfRC12Creepy' },
  { do: 'goto', at: cave(4, -8, 5), r: 4, goal: 'gfGoalShrine', radio: 'gfRC12Shrine', coins: 6, pre: at([[50, 7], [54, 7], [59, 2]]) },
  { do: 'helmet', goal: 'gfGoalHelmet', radio: 'gfRC12Helmet' },
  { do: 'kill', coins: 8, angry: true, at: at([[62, -8], [66, 0], [70, -14], [74, 2], [80, -2], [64, -2], [68, 4], [79, -10]]), goal: 'gfGoalAngry', radio: 'gfRC12Angry' },
  { do: 'secrets', need: 3, goal: 'gfGoalSecrets', radio: 'gfRC12Secrets', tip: 'helmet' },
  { do: 'wayout', goal: 'gfGoalWayOut', radio: 'gfRC12WayOut' },
  { do: 'goto', at: LOOK_AT, r: 3.5, goal: 'gfGoalLookOut' },
  { do: 'scene', lines: [['tess', 'gfC12b0'], ['gaymi', 'gfC12b1'], ['hunger', 'gfC12b2'], ['you', 'gfC12b3']] },
  { do: 'done' },
]
const no = (test) => GLOW_STEPS.findIndex(test)
const stepNo = (st) => GLOW_STEPS.indexOf(st)
const UNDER_NO = no((st) => st.wake)
const HELMET_NO = no((st) => st.do === 'helmet')
const SECRETS_NO = no((st) => st.do === 'secrets')
const OUT_NO = no((st) => st.do === 'wayout')
// Where you start each part again: the way in, the third cave, the fourth,
// the helmet's, after the fight there.
const PART_STEPS = [0, UNDER_NO, UNDER_NO + 2, HELMET_NO, SECRETS_NO]
const PART_AT = [GLOW_START, cave(2, -12, 5), [11.5, S - 7.5], cave(4, -9, 5), cave(4, -4, 2)]

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}

export class GlowCaves extends CityPart {
  constructor(fog) {
    super(fog)
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([GLOW_START[0] - 1, S - 6], EAST)
    this.open = SECRETS.map(() => false)
    this.cells = SECRETS.map((_, i) => secretCells(i))
    this.cells.forEach((list, i) => this._wall(i, false, list))
    this.fogColor = new THREE.Color(0x1a2350)
    this._outT = -1
    this._noteT = 0
    this._notes = 0
    this._waking = []
    this._buildShrooms()
    this._buildThings()
    this.helmet = new GoldHelmet(this, () => (this.F.step >= SECRETS_NO ? SECRETS.flatMap((o, i) => (this.open[i] || (i === 3 && this.F.step < OUT_NO) ? [] : [{ x: this._middle(i)[0], y: Y + 3, z: this._middle(i)[1] }])) : []))
    this.sparkle.give()
    const { x, z } = this.startAt
    this.bringPenny(x - 1, z + 1.2)
    if (this.firstStep > HELMET_NO) this._wear(false)
  }

  get startAt() {
    const [x, z] = PART_AT[this.checkpoint]
    return { x, z, dy: 1, yaw: -EAST }
  }

  get mapFloor() {
    return Y
  }

  _middle(i) {
    const list = this.cells[i]
    const sum = list.reduce((a, [x, , z]) => [a[0] + x, a[1] + z], [0, 0])
    return [sum[0] / list.length + 0.5, sum[1] / list.length + 0.5]
  }

  _wall(i, open, list = this.cells[i]) {
    const mossy = list.filter(([x, y, z]) => (x + y * 2 + z) % 3 === 0)
    const plain = list.filter((c) => !mossy.includes(c))
    setCells(this.F, mossy, open ? null : 'crackeddeepslatebricks')
    setCells(this.F, plain, open ? null : 'cobbleddeepslate')
  }

  // ---- The mushrooms ----

  _buildShrooms() {
    const B = this.F.B
    const n = SHROOMS.length
    const mat = () => new THREE.MeshBasicMaterial({ color: 0xffffff })
    const inst = (geo, m, name) => {
      const mesh = new THREE.InstancedMesh(geo, m, n)
      mesh.frustumCulled = false
      return this._add(mesh, name)
    }
    // A round cap, frills under it, dots on top, and light on the ground.
    this.caps = inst(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 1.9), mat(), 'gf-shroom-cap')
    this.frills = inst(new THREE.CylinderGeometry(0.94, 0.3, 0.3, 20), mat(), 'gf-shroom-frill')
    const dots = []
    for (let i = 0; i < 6; i++) dots.push([i * 1.047 + (i % 2) * 0.3, i % 2 ? 0.95 : 0.5])
    this.dots = this._add(new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 8, 6), mat(), n * dots.length), 'gf-shroom-dots')
    this.dots.frustumCulled = false
    const glow = document.createElement('canvas')
    glow.width = glow.height = 64
    const q = glow.getContext('2d')
    const grad = q.createRadialGradient(32, 32, 2, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,255,255,0.75)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    q.fillStyle = grad
    q.fillRect(0, 0, 64, 64)
    this._glowMap = new THREE.CanvasTexture(glow)
    this.pools = inst(new THREE.PlaneGeometry(1, 1).rotateX(-EAST), new THREE.MeshBasicMaterial({ map: this._glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 'gf-shroom-pool')
    const o = new THREE.Object3D()
    this.shrooms = SHROOMS.map(([x, dz, tall, r, hue, under], i) => {
      const [px, pz] = [(x + 0.5) * B, (S + dz + 0.5) * B]
      const top = (Y + tall + 1) * B
      o.rotation.set(0, i, 0)
      o.position.set(px, top - 0.1 * B, pz)
      o.scale.set(r * B, r * 0.72 * B, r * B)
      o.updateMatrix()
      this.caps.setMatrixAt(i, o.matrix)
      o.position.y = top - 0.24 * B
      o.scale.set(r * B, B, r * B)
      o.updateMatrix()
      this.frills.setMatrixAt(i, o.matrix)
      o.position.set(px, (Y + 1.03) * B, pz)
      o.scale.set(r * 5 * B, 1, r * 5 * B)
      o.updateMatrix()
      this.pools.setMatrixAt(i, o.matrix)
      dots.forEach(([a, k], j) => {
        o.position.set(px + Math.cos(a) * Math.sin(k) * r * B, top - 0.1 * B + Math.cos(k) * r * 0.72 * B, pz + Math.sin(a) * Math.sin(k) * r * B)
        o.scale.set(r * B, r * 0.6 * B, r * B)
        o.updateMatrix()
        this.dots.setMatrixAt(i * dots.length + j, o.matrix)
      })
      return { x: x + 0.5, z: S + dz + 0.5, color: new THREE.Color(hue), under, lit: false, done: false, v: DIM, shown: -1 }
    })
    this._dotN = dots.length
    this._c = new THREE.Color()
    this._white = new THREE.Color(0xffffff)
    this._paint(true)
  }

  _paint(all = false) {
    let any = false
    this.shrooms.forEach((o, i) => {
      if (!all && Math.abs(o.v - o.shown) < 0.012) return
      any = true
      o.shown = o.v
      this.caps.setColorAt(i, this._c.copy(o.color).multiplyScalar(o.v))
      this.pools.setColorAt(i, this._c.copy(o.color).multiplyScalar(Math.max(0, o.v - DIM) * 0.8))
      this.frills.setColorAt(i, this._c.copy(o.color).lerp(this._white, 0.55).multiplyScalar(o.v))
      this._c.copy(o.color).lerp(this._white, 0.8).multiplyScalar(Math.min(1, o.v * 1.3))
      for (let j = 0; j < this._dotN; j++) this.dots.setColorAt(i * this._dotN + j, this._c)
    })
    if (any) for (const m of [this.caps, this.pools, this.frills, this.dots]) m.instanceColor.needsUpdate = true
  }

  _shroomStep(dt, live) {
    const F = this.F
    const ps = coop.standing(F).filter((p) => p.z > S - 60)
    this._noteT -= dt
    const out = this._outT >= 0
    this.shrooms.forEach((o, i) => {
      let d = Infinity
      for (const p of ps) d = Math.min(d, Math.hypot(p.x - o.x, p.z - o.z))
      const near = !out && d < LIGHT_R
      if (near && !o.lit && live) {
        o.lit = true
        if (this._noteT <= 0) {
          this._noteT = NOTE_GAP_S
          this._note(o)
        }
      } else if (!near && o.lit && (out || d > LIGHT_R + 3)) o.lit = false
      // (One you've been to stays a little bit on.)
      const want = out ? 0.01 : o.lit ? 1 : o.done ? 0.3 : DIM + 0.03 * Math.sin(this._t * 1.5 + i)
      o.v += (want - o.v) * Math.min(1, dt * (out ? 9 : o.lit ? 5 : 1.5))
      if (!live || o.done || !near || d > WAKE_R) return
      o.done = true
      if (this.mirror) return
      if (o.under === 'loot') {
        for (let k = 0; k < 3; k++) F.loot.spawn({ kind: 'coins', n: 6 }, o.x + Math.cos(k * 2.1 + i) * 1.3, Y + 2.6, o.z + Math.sin(k * 2.1 + i) * 1.3)
        if (i % 3 === 0) F.loot.spawn({ kind: 'gem', n: 1 }, o.x + 1.2, Y + 3, o.z)
      } else if (o.under === 'zombie') this._waking.push({ o, t: WAKE_S })
    })
    this._paint()
  }

  // A note for each, up a scale and round again.
  _note(o) {
    const pan = this.F.s._panTo?.(o.x, o.z) ?? 0
    this._notes++
    const creepy = this.F.step >= UNDER_NO && this.F.step < SECRETS_NO
    play(creepy ? (this._notes % 3 ? 'coo' : 'whisper') : 'chime', pan)
  }

  // (host) What was asleep under it gets up.
  _wakeStep(dt) {
    if (!this._waking.length) return
    for (const w of [...this._waking]) {
      w.t -= dt
      if (w.t > 0) continue
      this._waking.splice(this._waking.indexOf(w), 1)
      if (this.F.s.zombies.length >= WAKE_MAX || !this.F.extras) continue
      const p = coop.nearest(this.F, w.o.x, w.o.z)?.p || this.F.s.bodyPos()
      const a = Math.atan2(p.z - w.o.z, p.x - w.o.x) + 0.7
      this.F.extras._side(w.o.x + Math.cos(a) * 1.4, w.o.z + Math.sin(a) * 1.4, 1)
      play('stinger', this.F.s._panTo?.(w.o.x, w.o.z) ?? 0)
      this.F.s._shake?.(3)
      this._tell('asleep', 'gfRC12Asleep')
    }
  }

  // ---- The helmet, and the town below ----

  _buildThings() {
    const B = this.F.B
    const h = makeHelmet()
    h.scale.setScalar(0.09 * B)
    h.position.set(SHRINE[0] * B, (Y + 2.2) * B, SHRINE[1] * B)
    this.prize = this._add(h, 'gf-helmet-prize')
    // Beyond the window: far down, a town with nobody in it.
    const town = new THREE.Group()
    const box = new THREE.BoxGeometry(1, 1, 1)
    const wall = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: 0x0b0914, fog: false }), 40)
    const lit = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: 0xffc46a, fog: false }), 80)
    const o = new THREE.Object3D()
    for (let i = 0; i < 40; i++) {
      const x = 26 + Math.floor(i / 8) * 9 + (i % 3)
      const z = (i % 8) * 8 - 28 + ((i * 5) % 4)
      const tall = 4 + ((i * 7) % 5) + Math.floor(i / 8)
      const y = -5 - Math.floor(i / 8) * 0.5 + tall / 2
      o.position.set(x * B, y * B, z * B)
      o.scale.set(5 * B, tall * B, 5 * B)
      o.updateMatrix()
      wall.setMatrixAt(i, o.matrix)
      for (let k = 0; k < 2; k++) {
        o.position.set((x - 2.55) * B, (y + (k ? 1 : -0.6)) * B, (z + (k ? 1.2 : -1)) * B)
        // (Most of them dark: only a few lamps are still on.)
        o.scale.setScalar((i * 3 + k) % 3 ? 0.0001 : 1.1 * B)
        o.updateMatrix()
        lit.setMatrixAt(i * 2 + k, o.matrix)
      }
    }
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(90 * B, 110 * B).rotateX(-EAST), new THREE.MeshBasicMaterial({ color: 0x120f1e, fog: false }))
    floor.position.set(55 * B, -8 * B, 0)
    town.add(wall, lit, floor)
    town.position.set(112 * B, Y * B, (S + 4) * B)
    wall.frustumCulled = lit.frustumCulled = false
    town.visible = false
    this.town = this._add(town, 'gf-lanternside')
  }

  _wear(fun = true) {
    this.helmet.wear()
    this.prize.visible = false
    if (!fun) return
    this._outT = 0
    play('clank')
    play('whoosh')
    this.F.s._shake?.(4)
  }

  // On your head: all goes dark, then gold, everywhere.
  _outStep(dt) {
    if (this._outT < 0) return
    const from = this._outT
    this._outT += dt
    const cue = (s) => from < s && this._outT >= s
    if (cue(1.1)) play('heartbeat')
    if (cue(1.9)) play('breath')
    if (this._outT < OUT_S) return
    this._outT = -1
    play('firework')
    play('chime')
    this.F._radio(t('gfRC12Full'))
  }

  // ---- The cracked walls ----

  _break(i, fun = true) {
    if (this.open[i]) return
    this.open[i] = true
    this._wall(i, true)
    if (!fun) return
    const F = this.F
    play('crumble')
    play('firework')
    F.s._shake?.(8)
    const [x, z] = this._middle(i)
    F.s._fx?.confetti(x * F.B, (Y + 3) * F.B, z * F.B)
    if (this.mirror || !SECRETS[i].room) return
    const [rx, rz] = SECRETS[i].room
    for (let k = 0; k < 16; k++) F.loot.spawn(k % 4 === 3 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 9 }, rx + 0.5 + Math.cos(k * 2.4) * 2.4, Y + 3, S + rz + 0.5 + Math.sin(k * 2.4) * 2.4)
    if (i === 1) F.loot.spawnPower(rx + 0.5, Y + 3, S + rz + 0.5)
  }

  get found() {
    return this.open.slice(0, 3).filter(Boolean).length
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.open.map(Number).join('')]
  }

  follow([open]) {
    const o = String(open).padStart(4, '0')
    SECRETS.forEach((_, i) => { if (o[i] === '1') this._break(i) })
  }

  // ---- Its steps ----

  // What p could do here now: 'helmet', a wall's number, or ''.
  _can(p) {
    const st = this.F.cur
    if (Math.abs(p.y - Y - 1) > 2.5) return ''
    if (st?.do === 'helmet') return Math.hypot(p.x - SHRINE[0], p.z - SHRINE[1]) < USE_R ? 'helmet' : ''
    const i = st?.do === 'secrets' ? [0, 1, 2].find((k) => this._by(p, SECRETS[k].at, USE_R + 0.6) && !this.open[k]) : st?.do === 'wayout' && this._by(p, SECRETS[3].at, USE_R + 0.6) ? 3 : undefined
    return i === undefined ? '' : String(i)
  }

  use(p) {
    const what = this._can(p)
    if (!what) return super.use(p)
    if (what === 'helmet') {
      this.F._next()
      return true
    }
    this._break(Number(what))
    this.F._got = this.found
    this.F._goal()
    if (what === '3' || this.found >= 3) this.F._next()
    return true
  }

  ask(p) {
    return this._can(p) ? this.F.online.askUse() : super.ask(p)
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    if (n > HELMET_NO && !this.helmet.on) this._wear(n === HELMET_NO + 1)
    if (st.wake) {
      play('stinger')
      F.s._shake?.(5)
    }
    if (st.do === 'secrets') {
      F._list = []
      F._got = this.found
    }
    if (n > OUT_NO) this._break(3, n === OUT_NO + 1)
    this.town.visible = n >= OUT_NO
  }

  _pills() {
    const F = this.F
    const quiet = F.over || F._waitScene
    const me = quiet ? null : this.mine().find((o) => this._can(o.p))
    const what = me ? this._can(me.p) : ''
    const text = what ? t(what === 'helmet' ? 'gfHelmetPress' : 'gfSecretPress', { key: useKey() }) : ''
    this._pressed = !!what
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfpress', text)
    else hidePill('gfpress')
  }

  update(dt, on) {
    super.update(dt, on)
    this.hush = this._outT >= 0
    const F = this.F
    const st = F.cur
    const live = on && !!st && !F.over
    this._shroomStep(dt, live)
    this._outStep(dt)
    this._pills()
    this.helmet.update(dt)
    if (this.prize.visible) {
      this.prize.rotation.y += dt
      this.prize.position.y = (Y + 2.35 + Math.sin(this._t * 2) * 0.1) * F.B
    }
    if (this.mirror && st?.do === 'secrets' && F._got !== this.found) {
      F._got = this.found
      F._goal()
    }
    if (!live || this.mirror) return
    this._wakeStep(dt)
    if (st.do === 'kill') this._feedAmmo()
  }

  // Bright where they're lit, dark where they aren't.
  get _shine() {
    const p = this.F.s.bodyPos()
    let k = 0
    for (const o of this.shrooms) {
      const d = Math.hypot(p.x - o.x, p.z - o.z)
      if (d < 16) k += Math.max(0, o.v - DIM) * (1 - d / 16)
    }
    return Math.min(1, k * 0.7)
  }

  fogFar() {
    if (this.F.step > OUT_NO) return 60
    return this._outT >= 0 ? 14 : 30 + this._shine * 8
  }

  dark() {
    if (this._outT >= 0) return 0.92
    return 0.62 - this._shine * 0.3
  }

  guideTarget(st, p) {
    const to = ([x, z]) => ({ x, y: Y + 1, z })
    if (st.do === 'helmet') return to(SHRINE)
    if (st.do === 'wayout') return to(SECRETS[3].at)
    if (st.do !== 'secrets') return null
    const left = [0, 1, 2].filter((i) => !this.open[i]).map((i) => SECRETS[i].at)
    left.sort((a, b) => Math.hypot(a[0] - p.x, a[1] - p.z) - Math.hypot(b[0] - p.x, b[1] - p.z))
    return left.length ? to(left[0]) : null
  }

  // Round the bends of the tunnels, a cave at a time.
  route(st, p) {
    if (st.do !== 'goto' && st.do !== 'secrets') return null
    const goal = st.do === 'goto' ? st.at : this.guideTarget(st, p) && [this.guideTarget(st, p).x, this.guideTarget(st, p).z]
    if (!goal) return null
    // (The bends, west to east.)
    const bends = [[-62, 0], [-46, 10], [-28, 6], [-10, -10], [12, -8], [30, 8], [52, 8], [70, -6], [90, -8], [106, 4]]
    const east = goal[0] > p.x
    const on = (east ? bends : [...bends].reverse()).find(([x]) => (east ? x > p.x + 2.5 && x < goal[0] - 3 : x < p.x - 2.5 && x > goal[0] + 3))
    return on ? { x: on[0] + 0.5, y: Y + 1, z: S + on[1] + 0.5 } : null
  }

  dispose() {
    hidePill('gfpress')
    this.helmet.dispose()
    this._glowMap.dispose()
    super.dispose()
  }
}
