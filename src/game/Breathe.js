// The Gold Fog, Chapter 3 Mission 8 (2026-12-23): Breathe. Shut in the
// great vault, and fog's pouring in.
//
//   - Out the back door and through a winding service tunnel, with the fog
//     rolling after you (the owner's pick). Fall behind and it hurts; the
//     Fog Shield buys a few seconds. It never gets ahead of the one in front.
//   - Two players: hold the ice cave's door from both sides till your
//     friends are through.
//   - The Frost Giant (FrostGiantFight.js) with the white gem: Freeze.
//   - Victor breathes in the fog to hold the last door open and starts to
//     turn to gold. Freeze him in time, or the mission's lost.
//   - The coin store's wall breaks and a river of coins carries you out.
//
// Knocked out: you start again at the same part (`checkpoint`, the owner's
// pick). GoldFog's `F.line` for the mission.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import * as coop from './GoldFogCoop.js'
import { FREEZE_R } from './GemPowers.js'
import { FrostGiantFight } from './FrostGiantFight.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { VaultPart, VAULT_Z, MID, DOORS, CAVE_BOX, TUNNEL_END, pathAt, alongAt, halfAt } from './VaultPlace.js'
import { Beams, Crushers } from './VaultTraps.js'

const Y = STORY_Y
const V = VAULT_Z
const EAST = Math.PI / 2
export const BREATHE_START = { x: 47.5, z: MID, yaw: -Math.PI / 2 }
export const BREATHE_TESS = [52, V - 3]
export const BREATHE_GAYMI = [59, MID + 1.8]

// The fog: how far along it is (s, VaultPlace.pathAt), blocks a second.
const FOG_FROM = -4
const FOG_WAIT_S = 3
const FOG_V = 3.3
const FOG_V_FAR = 5.2 // when you're well ahead of it
const FOG_V_LOST = 8 // ...or out of sight of it
const FOG_GRACE_S = 0.6
const FOG_TICK_S = 0.5
export const FOG_DMG = 4 // each tick
const PUFF_LEN = 28 // it fills this much of the cave
// Zombies in the tunnel: once you're this far along, how many climb out.
const TUNNEL_ZOMBIES = [[20, 2], [38, 2], [54, 2], [72, 3], [90, 2], [100, 3]]
const AHEAD = 9
// Friends run in front of you.
const FRIEND_V = 8
const FRIEND_GAP = [4.5, 6.5, 8.5, 10.5]
const FRIEND_SIDE = [-0.9, 0.9, -0.7, 0.8]
export const TURN_S = 50 // Victor turns all the way to gold
const VIC_AT = [144.2, MID]
const VIC_CROWD = [[124, -6], [124, 7], [130, -9], [130, 9], [136, -8], [136, 8]]
const VIC_MORE = [[12, [[126, -7], [126, 7]]], [22, [[134, -9], [134, 9], [128, 0], [140, 7]]], [33, [[128, -6], [128, 6], [139, -7]]]] // seconds in, who comes
const GEM_COLD = 0.2 // how charged the white gem is when he starts to turn
const STORE_AT = [150.5, MID]
const RIVER_V = 9
const RIVER_OUT = 201
const RIVER_MAX_S = 20
const RIVER_COINS = 220
const RIVER_DROPS = 30
const GOLD = new THREE.Color(0xffc93a)
const ICY = new THREE.Color(0xbfeeff)

export const BREATHE_STEPS = [
  { do: 'scene', lines: [['goldmouth', 'gfI8a0'], ['tess', 'gfI8a1'], ['gaymi', 'gfI8a2'], ['victor', 'gfI8a3'], ['nana', 'gfI8a4']] },
  { do: 'fogrun', goal: 'gfGoalFogrun', radio: 'gfRI8Run', coins: 3 },
  // Team job: the cave's door, one of you on each side.
  { do: 'team', job: 'holddoor', spots: [[116.8, MID], [122.4, MID]], r: 1.6, secs: 9, zombies: [[128, V - 5], [128, V + 6], [134, V]], goal: 'gfGoalTeam_holddoor', radio: 'gfRTeam_holddoor' },
  { do: 'boss', goal: 'gfGoalFrost', radio: 'gfRI8Frost', tip: 'frost' },
  { do: 'pickup', goal: 'gfGoalWhite' },
  { do: 'scene', lines: [['gaymi', 'gfI8b0'], ['tess', 'gfI8b1'], ['victor', 'gfI8b2'], ['nana', 'gfI8b3'], ['victor', 'gfI8b4']] },
  { do: 'freezevic', goal: 'gfGoalFreeze', radio: 'gfRI8Turn', coins: 4 },
  { do: 'goto', at: STORE_AT, r: 2.6, goal: 'gfGoalStore', radio: 'gfRI8Saved' },
  { do: 'scene', lines: [['victor', 'gfI8c0'], ['nana', 'gfI8c1'], ['gaymi', 'gfI8c2'], ['tess', 'gfI8c3']] },
  { do: 'river', goal: 'gfGoalRiver', radio: 'gfRI8River' },
  { do: 'scene', lines: [['gaymi', 'gfI8d0'], ['victor', 'gfI8d1'], ['nana', 'gfI8d2'], ['goldmouth', 'gfI8d3'], ['nana', 'gfI8d4']] },
  { do: 'done' },
]

// What each part starts with (checkpoints 1-3; 0 is the talk before).
const PART_STEPS = [0, ...['fogrun', 'boss', 'freezevic'].map((id) => BREATHE_STEPS.findIndex((st) => st.do === id))]

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class Breathe extends VaultPart {
  constructor(fog) {
    super(fog, ['three', 'back', 'cave', 'out'])
    this.front = FOG_FROM
    this._wait = FOG_WAIT_S
    this._in = new Map()
    this._sent = 0
    this._t = 0
    this._crowd = 0
    this.turn = 0 // Victor: 0 himself, 1 all gold
    this._flash = 0
    this._shown = -1
    this.saved = false
    this._river = 0
    this._drops = 0
    // (Knocked out: the same part again, no talking.)
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this._place = this.checkpoint > 1 ? 'cave' : 'vault' // where you'd come back to after a fall
    if (this.checkpoint > 1) this.front = TUNNEL_END - 2
    if (this.checkpoint > 2) this.gems.giveFreeze()
    this.vic = this._victor([54, V + 4])
    this._moveNana([50, V + 3], EAST)
    this.friends = FRIEND_GAP.map((_, i) => 14 + i * 2)
    this.crushers = new Crushers(this, [
      { x: 75, z: MID - 10, half: 2.5, t: 0 }, { x: 81, z: MID - 10, half: 2.5, t: 1.4 },
      { x: 91.5, z: MID + 8, half: 2.5, t: 0.6 }, { x: 97.5, z: MID + 8, half: 2.5, t: 2 },
    ])
    const across = { z0: V - 2, z1: V + 3 }
    this.beams = new Beams(this, [{ x: 107, kind: 'low', ...across }, { x: 111, kind: 'high', ...across }, { x: 115, kind: 'low', ...across }])
    this._buildFog()
    this._buildRiver()
    this._burstWall(true)
  }

  get startAt() {
    const [x, z] = { vault: [BREATHE_START.x, MID], cave: [123.5, MID], store: STORE_AT, out: [204, MID] }[this._place]
    return { x, z, yaw: BREATHE_START.yaw }
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.front, this.turn, this._river, this.beams._t, this.crushers._t]
  }

  follow([front, turn, river, beams, crush]) {
    const st = this.F.cur?.do
    this._frontTo = front
    if (st === 'freezevic') this.turn = turn
    if (st === 'river') this._drops = Math.max(this._drops, Math.min(RIVER_DROPS, Math.floor(river * 3)))
    this.beams.follow(beams)
    this.crushers.follow(crush)
  }

  leave(st) {
    super.leave(st)
    if (st.do === 'freezevic') this._savedLook()
    if (st.do === 'river') this._riverOver()
  }

  gotGem() {
    this.gems.giveFreeze()
  }

  // A new host: this part from its start.
  again(st) {
    if (st.do === 'fogrun') {
      this.front = Math.max(FOG_FROM, this._back - 14)
      this._wait = 1
    }
    if (st.do === 'freezevic') {
      this.turn = 0
      this._crowd = 0
    }
  }

  // ---- The fog behind you ----

  // Big soft puffs all the way along, in order: the fog shows the first ones.
  _buildFog() {
    const B = this.F.B
    const at = []
    for (let s = 0.5; s < TUNNEL_END + PUFF_LEN; s += 1.7) {
      const half = halfAt(s) - 0.3
      for (let side = -half; side <= half + 0.1; side += half > 4 ? 2.6 : half) {
        const [x, z] = pathAt(s, side + Math.sin(s * 7 + side) * 0.4)
        at.push({ s, x, z, y: 1.5 + Math.sin(s * 3 + side * 5) * 0.9, k: 0.85 + Math.sin(s * 5 + side) * 0.2 })
      }
    }
    this._puffs = at
    this.fogMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.5 * B, 1).scale(1.2, 0.95, 1.2), new THREE.MeshBasicMaterial({ color: 0xffb92e, transparent: true, opacity: 0.36, depthWrite: false }), at.length)
    const o = new THREE.Object3D()
    at.forEach((p, i) => {
      o.position.set(p.x * B, (Y + 1 + p.y) * B, p.z * B)
      o.scale.setScalar(p.k)
      o.updateMatrix()
      this.fogMesh.setMatrixAt(i, o.matrix)
    })
    this.fogMesh.frustumCulled = false
    this.fogMesh.count = 0
    this._add(this.fogMesh, 'gf-chasefog')
  }

  inFog(p) {
    return p.x < DOORS.out && alongAt(p.x, p.z) < this.front - 0.4
  }

  _showFog() {
    let n = this.fogMesh.count
    while (n < this._puffs.length && this._puffs[n].s <= this.front) n++
    while (n > 0 && this._puffs[n - 1].s > this.front) n--
    this.fogMesh.count = n
    this.fogMesh.position.y = Math.sin(this._t * 1.4) * 0.15 * this.F.B
  }

  _fogHurts(dt) {
    let any = false
    for (const o of this.mine()) {
      const bad = this.inFog(o.p) && !this.gems.covers(o.p)
      let time = bad ? (this._in.get(o.p2) || 0) + dt : 0
      if (bad) {
        any = true
        this._tell('fog', 'gfRI8Fog', true)
        if (time > FOG_GRACE_S + FOG_TICK_S) {
          time -= FOG_TICK_S
          o.hurt(FOG_DMG)
        }
      }
      this._in.set(o.p2, time)
    }
    if (any) showPill('gffog', t('gfFogRun'), true)
    else hidePill('gffog')
  }

  get lead() {
    return Math.max(0, ...coop.standing(this.F).map((p) => alongAt(p.x, p.z)))
  }

  // The last one of you.
  get _back() {
    const all = coop.standing(this.F).map((p) => alongAt(p.x, p.z))
    return all.length ? Math.min(...all) : 0
  }

  // (Online it goes by the middle of the group: nobody runs so far ahead
  // that the rest are swallowed.)
  get _pace() {
    return this.F.online ? (this.lead + this._back) / 2 : this.lead
  }

  _runStep(dt) {
    const F = this.F
    const lead = this.lead
    if (this.mirror) {
      this._friendsRun(dt, lead)
      return
    }
    if (this._wait > 0) this._wait -= dt
    else {
      const gap = this._pace - this.front
      const v = gap > 22 ? FOG_V_LOST : gap > 11 ? FOG_V_FAR : FOG_V
      this.front = Math.min(TUNNEL_END - 2, this.front + v * dt)
    }
    const next = TUNNEL_ZOMBIES[this._sent]
    if (next && lead >= next[0]) {
      this._sent++
      for (let i = 0; i < next[1]; i++) {
        const [x, z] = pathAt(Math.min(TUNNEL_END - 2, lead + AHEAD + i * 1.5), i % 2 ? 1 : -1)
        F._spawnQ.push({ p: [Math.floor(x), Math.floor(z)], item: null, buddy: true })
      }
    }
    this._friendsRun(dt, lead)
    if (coop.standing(F).some((p) => p.x > DOORS.cave + 2)) {
      F._clearLeft()
      F._next()
    }
  }

  // They keep just ahead of you, hopping along.
  _friendsRun(dt, lead) {
    const F = this.F
    const who = [F.keeper, F.tess, this.vic, F.nana && { g: F.nana }]
    who.forEach((o, i) => {
      if (!o) return
      const s0 = this.friends[i]
      const s = Math.min(TUNNEL_END + 14 + i, Math.max(s0, Math.min(s0 + FRIEND_V * dt, lead + FRIEND_GAP[i])))
      this.friends[i] = s
      const [x, z] = pathAt(s, FRIEND_SIDE[i])
      const [nx, nz] = pathAt(s + 0.6, FRIEND_SIDE[i])
      o.x = x
      o.z = z
      const run = s > s0 + 0.001
      o.g.position.set(x * F.B, (Y + 1 + (run ? Math.abs(Math.sin(this._t * 9 + i)) * 0.22 : 0)) * F.B, z * F.B)
      o.g.rotation.y = run ? Math.atan2(nx - x, nz - z) : Math.atan2(-1, 0)
    })
  }

  // ---- The cave ----

  makeFight() {
    return new FrostGiantFight(this.F, this, CAVE_BOX, [138, MID])
  }

  _shutIn() {
    const F = this.F
    this._bring((p) => p.x < DOORS.cave + 1.5, (i, j) => [122 + i, MID + j * 1.5, 1])
    this.setDoor('cave', true)
    this._place = 'cave'
    this.front = TUNNEL_END - 2
    F._moveTess([143.5, V - 8], -EAST)
    this._move(F.keeper, [144, V - 5], -EAST)
    this._move(this.vic, [144, V + 6], -EAST)
    this._moveNana([143.5, V + 9], -EAST)
  }

  // ---- Victor at the last door ----

  get bar() {
    if (this.F.cur?.do !== 'freezevic' || this.F.over) return null
    return { name: t('gfVictor'), k: 1 - this.turn, left: t('gfVicTurning') }
  }

  // (With a bar up GoldFog asks here: they all come for you.)
  target() {
    return null
  }

  get left() {
    return (1 - this.turn) * TURN_S
  }

  _holdDoor() {
    const F = this.F
    this.setDoor('out', false)
    this._move(this.vic, VIC_AT, -EAST)
    this._move(F.keeper, [149.5, V - 2], -EAST)
    F._moveTess([151, V + 3], -EAST)
    this._moveNana([152, V - 1], -EAST)
  }

  // His own colours, and the gold (or the frost) over them.
  _tint() {
    const v = this.vic
    if (!v) return
    for (const m of v.mats) {
      m.userData.was ||= m.color.clone()
      m.color.copy(m.userData.was).lerp(GOLD, this.turn).lerp(ICY, Math.min(1, this._flash))
    }
  }

  // Freeze went off (GemPowers).
  froze(p) {
    const F = this.F
    if (F.cur?.do !== 'freezevic' || this.saved) return
    if (Math.hypot(p.x - VIC_AT[0], p.z - VIC_AT[1]) > FREEZE_R) {
      this._cast('gfRI8Closer')
      return
    }
    this._savedLook()
    F._next()
    F._renderBar()
  }

  _savedLook() {
    const F = this.F
    this.saved = true
    this._flash = 1.6
    F.s._fx?.confetti(VIC_AT[0] * F.B, (Y + 3) * F.B, VIC_AT[1] * F.B)
    play('detectorFound')
  }

  _turnStep(dt) {
    const F = this.F
    this.turn = Math.min(1, this.turn + dt / TURN_S)
    if (!this.mirror) this.front = TUNNEL_END - 2 + this.turn * 16
    const more = !this.mirror && VIC_MORE[this._crowd]
    if (more && this.turn * TURN_S >= more[0]) {
      this._crowd++
      this._send(more[1])
    }
    if (this.turn > 0.55) this._tell('half', 'gfRI8Half', true)
    if (Math.ceil(this.left) !== this._shown) {
      this._shown = Math.ceil(this.left)
      F._goal()
      F._renderBar()
    }
    if (this.turn >= 1 && !this.mirror) F._fail('gfFailVictor')
  }

  // ---- The river of coins ----

  _buildRiver() {
    const B = this.F.B
    this.river = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3 * B, 0.3 * B, 0.1 * B, 10), new THREE.MeshBasicMaterial({ color: 0xffd23a }), RIVER_COINS)
    this._coins = Array.from({ length: RIVER_COINS }, (_, i) => ({ x: (i * 7.31) % 46, z: ((i * 2.17) % 6.4) - 3.2, y: 0.1 + ((i * 0.37) % 0.5), a: i }))
    this.river.frustumCulled = false
    this.river.visible = false
    this._add(this.river, 'gf-river')
  }

  _flow(dt) {
    const B = this.F.B
    const o = this._dummy || (this._dummy = new THREE.Object3D())
    this._coins.forEach((c, i) => {
      c.x = (c.x + dt * (RIVER_V + 1 + (i % 4))) % 46
      c.a += dt * 6
      o.position.set((154 + c.x) * B, (Y + 1 + c.y + Math.sin(c.a) * 0.12) * B, (MID + c.z) * B)
      o.rotation.set(c.a, c.a * 0.7, 0)
      o.updateMatrix()
      this.river.setMatrixAt(i, o.matrix)
    })
    this.river.instanceMatrix.needsUpdate = true
  }

  _startRiver() {
    const F = this.F
    this._river = 0
    this._burstWall(false)
    this.river.visible = true
    this._bring((p) => p.x < DOORS.out + 1, (i, j) => [150 + i, MID + j * 1.5, 1])
    for (let i = 0; i < 6; i++) F.s._fx?.smoke(154.5 * F.B, (Y + 1 + (i % 3)) * F.B, (V - 2 + i) * F.B)
    F.s._shake?.(16)
    play('crumble')
    play('thud')
    play('firework')
  }

  // Everyone's swept along; you can still steer.
  _riverStep(dt) {
    const F = this.F
    const s = F.s
    this._river += dt
    const all = coop.standing(F)
    for (const { p } of this.mine()) {
      if (p.x > RIVER_OUT) continue
      if (s.couch?.p2 && p === s.couch.p2) p.shove = new THREE.Vector2(RIVER_V, 0)
      else if (s.bm.tryMode.active) s.bm.tryMode.knock = new THREE.Vector2(RIVER_V, 0)
    }
    if (this.mirror) return
    const lead = Math.max(0, ...all.map((p) => p.x))
    while (this._drops < RIVER_DROPS && lead > 153 + this._drops * 1.5) {
      const i = this._drops++
      F.loot.spawn(i % 5 === 4 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 7 }, 158 + i * 1.5, Y + 3, MID + Math.sin(i * 1.9) * 2.4)
    }
    if (lead < RIVER_OUT && this._river < RIVER_MAX_S) return
    this._riverOver()
    F._next()
  }

  _riverOver() {
    this._river ||= 1
    this._bring((p) => p.x < 198, (i, j) => [202 + i, MID + j * 1.5, 1])
    this._place = 'out'
  }

  // ---- Its steps ----

  step(st) {
    const F = this.F
    if (st.radio && st.do !== 'team' && st.do !== 'boss') F._radio(t(st.radio))
    const part = PART_STEPS.indexOf(BREATHE_STEPS.indexOf(st))
    if (part > 0) this.checkpoint = part
    if (st.do === 'fogrun') {
      F._list = []
      this.setDoor('back', false)
      this.setDoor('cave', false)
      play('siren')
    } else if (st.do === 'team') this.doors.cave.turn = true
    else if (st.do === 'boss') this._shutIn()
    else if (st.do === 'scene' && this.gems.white && !this.saved) this._holdDoor()
    else if (st.do === 'freezevic') {
      this._holdDoor()
      F._list = []
      this.gems.iceCharge = Math.min(this.gems.iceCharge, GEM_COLD)
      F._spawnQ = VIC_CROWD.map(([x, dz]) => ({ p: [x, V + dz], item: null }))
      this.setDoor('cave', false)
      F._renderBar()
      play('siren')
    } else if (st.do === 'scene' && this._river) {
      F._moveTess([207, V - 3], -EAST)
      this._move(F.keeper, [209, V + 3], -EAST)
      this._move(this.vic, [208, V + 0.5], -EAST)
      this._moveNana([206.5, V + 4.5], -EAST)
    } else if (st.do === 'scene' && this.saved) {
      if (!this.mirror) F._clearLeft()
      this._bring((p) => p.x < DOORS.out + 1, (i, j) => [149 + i, MID + j * 1.5, 1])
      this.setDoor('out', true)
      this._place = 'store'
      this._move(this.vic, [148.4, V + 3], EAST)
    } else if (st.do === 'river') this._startRiver()
  }

  update(dt, on) {
    const F = this.F
    const st = F.cur
    if (F._gotMap && !this.gems.white) this.gotGem()
    // (Following: where the host's fog is.)
    if (this.mirror) this.front += ((this._frontTo ?? this.front) - this.front) * Math.min(1, dt * 6)
    this._t += dt
    this.gems.update(on ? dt : 0)
    this._doorStep(dt)
    this._showFog()
    this._flash = Math.max(0, this._flash - dt * 0.8)
    if (this.turn > 0) this._tint()
    const live = on && !F.over && !!st
    this.crushers.update(dt, live && st.do === 'fogrun')
    this.beams.update(dt, live && st.do === 'fogrun')
    if (this.river.visible) this._flow(dt)
    if (!F.over) this._hold(35.5, 220.5, V - 11.5, V + 12.5)
    if (!live) return
    this._feedAmmo()
    if (st.do === 'fogrun') this._runStep(dt)
    if (st.do === 'freezevic') this._turnStep(dt)
    if (st.do === 'fogrun' || st.do === 'freezevic' || (st.do === 'goto' && this.saved)) this._fogHurts(dt)
    else hidePill('gffog')
    if (st.do === 'river') this._riverStep(dt)
  }

  fogFar() {
    if (this._river) return 60
    if (this.gems.on) return 30
    return this.inFog(this.F.s.bodyPos()) ? 7 : this.F.cur?.do === 'fogrun' ? 22 : 32
  }

  dark() {
    return this._river ? 0.15 : this.gems.on ? 0.1 : this._place === 'vault' ? 0.4 : 0.25
  }

  // Round the tunnel's bends.
  route(st, p) {
    if (st.do !== 'fogrun') return null
    const [x, z] = pathAt(Math.min(TUNNEL_END + 5, alongAt(p.x, p.z) + 4.5))
    return { x, y: Y + 1, z }
  }

  guideTarget(st) {
    if (st.do === 'freezevic') return { x: VIC_AT[0] - 2, y: Y + 1, z: VIC_AT[1] }
    if (st.do === 'river') return { x: 205, y: Y + 1, z: MID }
    return null
  }

  dispose() {
    hidePill('gffog')
    super.dispose()
  }
}
