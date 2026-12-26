// The Gold Fog, Chapter 4 Mission 10 (2026-12-24): The Echo, the chapter's
// last. On top of the TV tower in a storm (EchoPlace.js), a golden copy of
// you (EchoFight.js). Then:
//   - It bursts, and all the city's treasure rains down past the edges.
//   - From the glass balcony: every light in the city comes back on, and the fog
//     drains away into a giant hole in the park.
//   - The radio, small and scared. On to Chapter 5.
// Knocked out in the fight: you start again at the part you'd got to (the
// owner's pick). Off the edge: you're back up, hurt.
// Two of you: two cables to hold, then two Echoes at first.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'
import { CityPart } from './CityPart.js'
import { movePlayer } from './GoldFogTeam.js'
import { STORY_Y } from './StoryHeight.js'
import { setCells } from './ManorPlace.js'
import { EchoFight } from './EchoFight.js'
import { ECHO_Z, ECHO_START, TOP, R, CABLES, EDGE, HOLE, GATE, onTop, makeBelow } from './EchoPlace.js'

const Y = STORY_Y
const S = ECHO_Z
const EAST = Math.PI / 2
export const ECHO_TESS = [ECHO_START[0] - 1, S + 3.5]
export const ECHO_GAYMI = [ECHO_START[0] - 1.5, S - 2.5]
const FALL_DMG = 20
const RAIN_S = 11 // the treasure
const DRAIN_S = 15
const LIGHTS_AT = 1.8 // into the drain: the city comes on
const PUFFS = 150
const DROPS = 420 // of rain
const DROP_H = 26
const TREASURE = 170
const NIGHT = new THREE.Color(0x1c2748)
const FLASH = new THREE.Color(0xffeebb)
const GOLD = new THREE.Color(0x6a5424) // the storm: dark gold

const at = (list) => list.map(([x, dz, dy = 1]) => [x, S + dz, dy])
export const ECHO_STEPS = [
  { do: 'scene', lines: [['nana', 'gfC10a0'], ['gaymi', 'gfC10a1'], ['you', 'gfC10a2']] },
  { do: 'goto', at: [-46.5, S + 0.5], r: 3, goal: 'gfGoalEchoGo', radio: 'gfRC10Go', coins: 6, pre: at([[-41, -4], [-39, 5], [-37, 0]]) },
  { do: 'kill', coins: 7, at: at([[-40, -6], [-39, 6], [-36, 2], [-35, -4], [-46, -6], [-33, 5]]), goal: 'gfGoalEchoDeck', radio: 'gfRC10Deck' },
  // Team job: the storm's got two cables loose.
  { do: 'team', job: 'cables', spots: CABLES, r: 1.8, secs: 8, zombies: at([[-46, 4], [-47, -4], [-49, 1]]), goal: 'gfGoalTeam_cables', radio: 'gfRTeam_cables' },
  { do: 'goto', at: [-15.5, S + 0.5], r: 3, up: TOP - 0.6, goal: 'gfGoalEchoTop', radio: 'gfRC10Top' },
  { do: 'scene', lines: [['echo', 'gfC10b0'], ['you', 'gfC10b1'], ['echo', 'gfC10b2']] },
  { do: 'boss', goal: 'gfGoalEcho', radio: 'gfRC10Start', tip: 'echo' },
  { do: 'windfall', goal: 'gfGoalWindfall', radio: 'gfRC10Rain' },
  { do: 'scene', lines: [['penny', 'gfC10c0'], ['tess', 'gfC10c1'], ['gaymi', 'gfC10c2']] },
  { do: 'goto', at: EDGE, r: 1.7, up: TOP - 0.6, goal: 'gfGoalEchoEdge', radio: 'gfRC10Edge' },
  { do: 'drain', radio: 'gfRC10Drain' },
  { do: 'scene', lines: [['nana', 'gfC10d0'], ['hunger', 'gfC10d1'], ['gaymi', 'gfC10d2'], ['hunger', 'gfC10d3']] },
  { do: 'done' },
]
const no = (what) => ECHO_STEPS.findIndex((st) => st.do === what)
const stepNo = (st) => ECHO_STEPS.indexOf(st)
const BOSS_NO = no('boss')
const FALL_NO = no('windfall')
const DRAIN_NO = no('drain')
// Where you start again: the low deck, the fight's three parts, after it.
const PART_STEPS = [0, BOSS_NO, BOSS_NO, BOSS_NO, FALL_NO + 1]
const RING_IN = [-14.5, S + 0.5]

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class TheEcho extends CityPart {
  constructor(fog) {
    super(fog)
    this.fightY = TOP
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([ECHO_START[0] - 1.5, S + 6], EAST)
    this._treasureT = -1
    this._drainT = -1
    this._boltT = 5
    this._flash = 0
    this.fogColor = null
    setCells(fog, GATE, null)
    this._buildSky()
    this.sparkle.give()
    const { x, z, dy } = this.startAt
    this.bringPenny(x - 1, z + 1.2, dy)
    if (this.checkpoint > 3) this._comeUp()
  }

  get startAt() {
    const [x, z, dy] = this.checkpoint ? [...RING_IN, TOP] : [...ECHO_START, 1]
    return { x, z, dy, yaw: -EAST }
  }

  // The little map: the two decks, not the mast.
  get mapFloor() {
    return Y
  }

  // The others come up to the top deck, after.
  _comeUp() {
    const F = this.F
    this._move(F.tess, [16.5, S + 5, TOP], EAST)
    this._move(F.keeper, [16.5, S - 4.5, TOP], EAST)
    this._moveNana([14, S + 7, TOP], EAST)
  }

  // ---- The storm, the city, what comes down ----

  _buildSky() {
    const B = this.F.B
    this.below = makeBelow(B)
    this._add(this.below.g, 'gf-city')
    this._add(this.below.hole)
    for (const m of this.below.tower) this._add(m)
    this._lit = false
    // Rain round you: two boxes of lines, one above the other, falling.
    const pts = []
    for (let i = 0; i < DROPS; i++) {
      const x = (Math.random() - 0.5) * 34
      const y = Math.random() * DROP_H
      const z = (Math.random() - 0.5) * 34
      for (const k of [0, DROP_H]) pts.push(x * B, (y + k) * B, z * B, (x + 0.12) * B, (y + k + 0.75) * B, z * B)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xbfd0e6, transparent: true, opacity: 0.38, depthWrite: false, fog: false }))
    this.rain.frustumCulled = false
    this._add(this.rain, 'gf-rain')
    // Lightning, far off.
    const line = []
    let x = 0
    for (let y = 30; y > -10; y -= 3) {
      const to = x + (((y * 7) % 5) - 2) * 0.9
      line.push([x, y, to, y - 3])
      if (y % 4 === 0) line.push([to, y - 3, to + 3, y - 6])
      x = to
    }
    this.bolt = new THREE.Group()
    const white = new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false })
    for (const [x0, y0, x1, y1] of line) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.32 * B, Math.hypot(x1 - x0, y1 - y0) * B, 0.32 * B), white)
      m.position.set(((x0 + x1) / 2) * B, ((y0 + y1) / 2) * B, 0)
      m.rotation.z = Math.atan2(x0 - x1, y0 - y1) * -1
      this.bolt.add(m)
    }
    this.bolt.visible = false
    this._add(this.bolt, 'gf-lightning')
    // The city's treasure.
    const some = (geo2, mat, n) => {
      const m = new THREE.InstancedMesh(geo2, mat, n)
      m.frustumCulled = false
      m.visible = false
      return this._add(m, 'gf-treasure-rain')
    }
    this.falling = [
      some(new THREE.CylinderGeometry(0.28 * B, 0.28 * B, 0.08 * B, 14), new THREE.MeshBasicMaterial({ color: 0xffd23a, fog: false }), TREASURE),
      some(new THREE.OctahedronGeometry(0.3 * B), new THREE.MeshBasicMaterial({ color: 0x5ee8ff, fog: false }), TREASURE / 5),
      some(new THREE.OctahedronGeometry(0.34 * B), new THREE.MeshBasicMaterial({ color: 0xff5aa0, fog: false }), TREASURE / 5),
    ]
    this.puffs = new THREE.InstancedMesh(new THREE.SphereGeometry(B, 12, 8), new THREE.MeshLambertMaterial({ color: 0xc88a1c, emissive: 0x7a5210, transparent: true, opacity: 0.8, fog: false, depthWrite: false }), PUFFS)
    this.puffs.frustumCulled = false
    this.puffs.visible = false
    this._add(this.puffs, 'gf-fog-drain')
    this._o = new THREE.Object3D()
  }

  _stormStep(dt) {
    const F = this.F
    const B = F.B
    const over = this._drainT > 4 || F.step > DRAIN_NO
    const cam = F.s.bm.camera.position
    this.rain.visible = !over
    this.rain.position.set(cam.x, cam.y - (12 + ((this._t * 27) % DROP_H)) * B, cam.z)
    this._flash = Math.max(0, this._flash - dt)
    this.bolt.visible = this._flash > 0.12
    if (over) return
    this._boltT -= dt
    if (this._boltT > 0) return
    this._boltT = 7 + Math.random() * 8
    this._flash = 0.42
    const a = Math.random() * Math.PI * 2
    const far = this.fogFar() * 0.9
    this.bolt.position.set(cam.x + Math.cos(a) * far * B, cam.y, cam.z + Math.sin(a) * far * B)
    this.bolt.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a))
    try { audioEngine.playThunder?.({ gain: 0.6, soft: Math.random() < 0.5 }) } catch { /* no audio */ }
  }

  // Coins and gems as big as plates, falling past.
  _treasureStep(dt) {
    if (this._treasureT < 0) return
    this._treasureT += dt
    const T = this._treasureT
    const on = T < RAIN_S + 2
    const B = this.F.B
    const o = this._o
    this.falling.forEach((m, j) => {
      m.visible = on
      if (!on) return
      for (let i = 0; i < m.count; i++) {
        const a = i * 2.399 + j
        // (Most of it past the edges, some of it down on the deck.)
        const r = i % 6 === 0 ? 4 + ((i * 7) % 13) : R + 1.5 + ((i * 13) % 26)
        const low = r < R ? TOP + 0.1 : TOP - 34
        const top = TOP + 24
        const go = T * (11 + (i % 5) * 1.6) - ((i * 17) % 60)
        const y = go < 0 ? 999 : top - (go % (top - low))
        const gone = T > RAIN_S && y > TOP + 14
        o.position.set((0.5 + Math.cos(a) * r) * B, (Y + y) * B, (S + 0.5 + Math.sin(a) * r) * B)
        o.rotation.set(T * (2 + (i % 4)) + i, i, T * 1.7)
        o.scale.setScalar(go < 0 || gone ? 0 : 1)
        o.updateMatrix()
        m.setMatrixAt(i, o.matrix)
      }
      m.instanceMatrix.needsUpdate = true
    })
    if (this.mirror) return
    this._spillT = (this._spillT || 0) - dt
    if (T < RAIN_S && this._spillT <= 0) {
      this._spillT = 0.42
      const k = this._spillN = (this._spillN || 0) + 1
      const p = this.F.s.bodyPos()
      const a = k * 2.4
      const x = p.x + Math.cos(a) * (2 + (k % 4))
      const z = p.z + Math.sin(a) * (2 + (k % 4))
      if (onTop(x, z)) this.F.loot.spawn(k % 5 === 0 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 8 }, x, Y + TOP + 9, z)
    }
    if (this.F.cur?.do === 'windfall' && T >= RAIN_S) this.F._next()
  }

  // Every window in the city.
  _lightsOn() {
    if (this._lit) return
    this._lit = true
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const x = c.getContext('2d')
    x.fillStyle = '#000'
    x.fillRect(0, 0, 64, 64)
    for (let i = 0; i < 8; i++) for (let k = 0; k < 8; k++) {
      if ((i * 3 + k * 5) % 7 === 0) continue
      x.fillStyle = ['#ffb72e', '#ff9d1c', '#ffd060', '#7ec4ff'][(i * 5 + k * 3) % 11 === 0 ? 3 : (i + k) % 3]
      x.fillRect(i * 8 + 2, k * 8 + 2, 4, 5)
    }
    const { mat } = this.below
    const map = new THREE.CanvasTexture(c)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    map.magFilter = THREE.NearestFilter
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.repeat.copy(mat.map.repeat)
    Object.assign(mat, { emissiveMap: map, emissiveIntensity: 0, fog: false })
    mat.emissive.set(0xffffff)
    mat.needsUpdate = true
    this._litMap = map
  }

  // The fog runs down the hole like bath water.
  _drainStep(dt) {
    if (this._drainT < 0) return
    const was = this._drainT
    this._drainT += dt
    const T = this._drainT
    const B = this.F.B
    const past = (s) => was < s && T >= s
    if (T < 2.4) this._lookDown(dt)
    if (past(0.4)) play('rumble')
    if (past(LIGHTS_AT)) {
      play('chime')
      play('bell')
      this._tell('lights', 'gfRC10Lights', true)
    }
    if (past(5)) play('whoosh')
    if (past(8.5)) play('whoosh')
    if (past(9)) this._tell('hole', 'gfRC10Hole', true)
    if (past(12.6)) play('thud')
    if (T > LIGHTS_AT) this._lightsOn()
    if (this._lit) {
      // (On, off, on: like old lamps.)
      const k = Math.max(0, Math.min(1, (T - LIGHTS_AT) / 2.2))
      this.below.mat.emissiveIntensity = k < 1 && Math.sin(T * 34) < -0.4 ? k * 0.3 : k * 1.15
    }
    this.below.hole.visible = true
    const on = T < 13.4
    this.puffs.visible = on
    if (on) {
      const o = this._o
      for (let i = 0; i < PUFFS; i++) {
        // Each goes in at its own time.
        const end = 5 + (i / PUFFS) * 8
        const k = Math.max(0, Math.min(1, 1 - T / end))
        const r = (22 + ((i * 37) % 95)) * k ** 0.75
        const a = i * 2.399 + (1 - k) * 9
        const y = k > 0.12 ? HOLE.y + 3 + ((i * 11) % 26) * k : HOLE.y + 3 - (0.12 - k) * 60
        o.position.set((HOLE.x + Math.cos(a) * r) * B, (Y + y) * B, (S + 0.5 + Math.sin(a) * r) * B)
        const s = k <= 0 ? 0 : (3 + (i % 5) * 1.5) * (0.35 + 0.65 * k)
        o.rotation.set(0, 0, 0)
        o.scale.set(s * 1.5, s * 0.6, s * 1.5)
        o.updateMatrix()
        this.puffs.setMatrixAt(i, o.matrix)
      }
      this.puffs.instanceMatrix.needsUpdate = true
    }
    if (T >= DRAIN_S && !this.mirror && this.F.cur?.do === 'drain') this.F._next()
  }

  // Heads turn: down, to the park.
  _lookDown(dt) {
    const s = this.F.s
    const k = Math.min(1, dt * 4)
    for (const { p, p2 } of this.mine()) {
      const want = Math.atan2(p.x - HOLE.x, p.z - S - 0.5)
      const turn = (yaw) => yaw + Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * k
      const pitch = -0.6
      if (p2) Object.assign(p, { yaw: turn(p.yaw), pitch: p.pitch + (pitch - p.pitch) * k })
      else {
        s.bm._yaw = turn(s.bm._yaw)
        s.bm._pitch += (pitch - s.bm._pitch) * k
      }
    }
  }

  // Its colour: gold, a flash of lightning, then a clear night.
  _fogStep() {
    const past = this.F.step > DRAIN_NO ? 1 : this._drainT < 0 ? 0 : Math.max(0, Math.min(1, (this._drainT - 5) / 7))
    this._color ||= new THREE.Color()
    if (past > 0) this.fogColor = this._color.copy(GOLD).lerp(NIGHT, past)
    else this.fogColor = this._flash > 0 ? this._color.copy(GOLD).lerp(FLASH, this._flash / 0.42) : GOLD
  }

  fogFar() {
    const n = this.F.step
    if (this._drainT >= 0 || n >= DRAIN_NO) return 235
    if (n === DRAIN_NO - 1) return 90
    return n >= BOSS_NO ? 48 : 36
  }

  dark() {
    const n = this.F.step
    if (this._flash > 0.1) return 0.1
    return n >= DRAIN_NO ? 0.2 : n > BOSS_NO ? 0.4 : 0.64
  }

  // ---- The fight ----

  makeFight() {
    this.fight = new EchoFight(this.F, this, Math.max(1, Math.min(3, this.checkpoint)))
    return this.fight
  }

  // It's got to this part (EchoFight): that's where you'd start again.
  partOf(part) {
    if (this.F.cur?.do === 'boss') this.checkpoint = Math.max(this.checkpoint, part)
  }

  // I fired (LoudGuns.js).
  shotHeard() {
    this.fight?.heard()
  }

  dress(zb, k) {
    // (Seen before the fight's begun here: next time.)
    if (!this.F._fight?.dressUp) {
      zb.gfMark = null
      return
    }
    zb.gfDress = k
    this.F._fight.dressUp(zb)
  }

  onKill(z, spot) {
    super.onKill(z, spot)
    if (z.gfCopy) this.fight?.fake(z)
  }

  wanderStep(zb, dt) {
    const W = zb.gfWander
    if (W && (W.second || W.copy !== undefined)) return this.fight ? this.fight.copyStep(zb, dt) : false
    return super.wanderStep(zb, dt)
  }

  // Off to the real one, and hiccups at it till somebody's got it.
  _pennyStep(dt) {
    const penny = this.penny
    if (!penny) return
    const zb = !this.F.over && this.F._fight === this.fight ? this.fight?.hint : null
    if (!zb) {
      if (penny.state === 'hint') penny.state = 'follow'
      return
    }
    if (penny.job) penny._endJob()
    if (penny.state !== 'hint') {
      penny.state = 'hint'
      play('squeak')
      this._tell('pennyhint', 'gfRC10Hic', true)
    }
    // By its feet, on your side of it.
    const p = this.F.s.bodyPos()
    const d = Math.hypot(p.x - zb.x, p.z - zb.z) || 1
    const tx = zb.x + ((p.x - zb.x) / d) * 1.3
    const tz = zb.z + ((p.z - zb.z) / d) * 1.3
    const dx = tx - penny.x
    const dz = tz - penny.z
    const far = Math.hypot(dx, dz)
    const go = Math.min(far, 13 * dt)
    if (far > 0.01) {
      penny.x += (dx / far) * go
      penny.z += (dz / far) * go
    }
    penny.y = Y + TOP
    penny.heading = far > 0.6 ? Math.atan2(dx, dz) : Math.atan2(zb.x - penny.x, zb.z - penny.z)
    this._hicT = (this._hicT || 0) - dt
    if (far > 1.5 || this._hicT > 0) return
    this._hicT = 0.8
    penny._hop = 0.35
    play('hiccup')
    this.F.s._fx?.confetti(penny.x * this.F.B, (penny.y + 1.2) * this.F.B, penny.z * this.F.B)
  }

  // ---- Off the edge ----

  // (GoldFog and GoldFogCoop ask, for anyone far under the street.)
  fell(p) {
    movePlayer(this.F, p, this.F.step >= BOSS_NO ? [...RING_IN, TOP] : [-44.5, S + 0.5, 1])
    const s = this.F.s
    const p2 = s.couch?.p2 === p
    const from = p2 ? p : s
    if (from.health > 1) {
      if (p2) p.hurtFlash = 0.45
      from.health = Math.max(1, from.health - FALL_DMG)
      try { audioEngine.playPlayerHurt?.() } catch { /* no audio */ }
      s._renderHud?.()
      s.couch?._renderHud?.()
    }
    s._shake?.(10)
    play('boingBig')
    return true
  }

  // ---- Its steps ----

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i] && (i < 2 || i > 3)) this.checkpoint = i
    if (st.radio && st.do !== 'team' && st.do !== 'boss') F._radio(t(st.radio))
    if (st.do === 'boss') {
      this._bring((p) => p.x < -17 || p.y < Y + TOP - 0.7, (i, j) => [RING_IN[0] - j * 1.5, S - 1.5 + i, TOP])
      setCells(F, GATE, 'metal')
      play('clank')
      play('echo')
    } else if (n > BOSS_NO) setCells(F, GATE, null)
    if (st.do === 'windfall') this._treasureT = 0
    if (n > FALL_NO) this._comeUp()
    if (n >= DRAIN_NO - 1) this.below.hole.visible = true
    if (st.do === 'drain') this._drainT = 0
    // (Skipped ahead: the lights are on.)
    if (n > DRAIN_NO && this._drainT < 0) {
      this._drainT = DRAIN_S
      this._lightsOn()
    }
  }

  update(dt, on) {
    super.update(dt, on)
    // (No sniffing about in the middle of a fight.)
    if (this.F.cur?.do === 'boss') this._sniffT = 6
    this._pennyStep(dt)
    this._stormStep(dt)
    this._treasureStep(dt)
    this._drainStep(dt)
    this._fogStep()
    const st = this.F.cur
    if (on && !this.mirror && !this.F.over && (st?.do === 'kill' || st?.do === 'boss')) this._feedAmmo()
  }

  // Up the steps, not straight at it.
  route(st, p) {
    if (st.do === 'boss' && this.fight?.state === 'many' && !this.fight.hint) return { x: 0.5, y: Y + TOP + 4, z: S + 0.5 }
    if (st.do === 'goto' && st.up && p.y < Y + TOP - 1.5 && p.x < -32) return { x: -31.5, y: Y + 1, z: S + 0.5 }
    return null
  }

  guideTarget() {
    return null
  }

  dispose() {
    setCells(this.F, GATE, null)
    this._litMap?.dispose()
    super.dispose()
  }
}
