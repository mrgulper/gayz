// The Gold Fog, Chapter 3 Mission 9 (2026-12-23): Goldmouth Manor. Up her
// golden house, one room for each gem power (the owner's pick):
//
//   - The hall: the staircase is broken. Super Jump to the landing.
//   - The fog corridor: fog blows down it so hard it throws you back.
//     Only inside the Fog Shield can you walk through.
//   - The dining room: her guests are solid gold and nothing hurts them.
//     Frozen, one hit smashes them (and any frozen one right next to it).
//     They get up a few at a time: keep away till Freeze is ready again.
//   - The ballroom: a Gem Blast under the giant chandelier breaks one of its
//     three chains; the last brings it down on whoever's there. Get out of the red ring.
//   - Two players: two floor plates at once open the way to the roof.
//   - The roof: Madam Goldmouth turns her machine up too far, and the fog
//     takes her too.
//
// Knocked out: you start again at the same room (`checkpoint`, the owner's
// pick, like the last boss's parts). GoldFog's `F.line` for the mission; the house is ManorPlace.js. The gems
// recharge faster in here. Numbers were set with a robot that gets hurt
// (2026-12-23), aiming for hard: a normal player needs 3 or more tries.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { zombieHealth } from './BuildSurvival.js'
import * as coop from './GoldFogCoop.js'
import { IslandPart } from './IslandPart.js'
import { movePlayer } from './GoldFogTeam.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { MANOR_Z, UP, BALL, ROOF, ROOF_R, ROOF_X, DOORS, STEPS, LEDGE, LANDING_X, FOG_IN, FOG_OUT, TABLE, CHANDELIER, FRONT_DZ, doorCells, setCells, buildMachine, makeGoldmouth, tintGold, shove, makePuffs } from './ManorPlace.js'

const Y = STORY_Y
const Z = MANOR_Z
const MID = Z + 0.5
const EAST = Math.PI / 2
export const MANOR_TESS = [-14, Z - 3]
export const MANOR_GAYMI = [-14, Z + 4]
export const GEM_RATE = 1.5 // the gems recharge this much faster

const BLOW = 11 // the corridor's fog throws you back this fast
const BLOW_DMG = 8
const BLOW_TICK_S = 0.5
const PUFFS = 90
// Zombies in the hall, and ones that walk out of the corridor's fog at you.
const HALL_ZOMBIES = [[14, -5], [14, 5], [9, -5], [9, 5], [16, 0]]
const FOG_ZOMBIES = [[41, 0], [40, 1], [41, -1], [39, 0]]

export const GUESTS = 8
const GUEST_HP = 1.4 // times a plain zombie's (never used up unless frozen)
const GUEST_PACE = 1.3
const GUEST_BITE = 1.6
const COURSE = 3 // they get up this many at a time
// Her house's zombies are quicker and bite harder than most.
const HOUSE_PACE = 1.2
const HOUSE_BITE = 1.3
const GUEST_ICE_S = 3.2 // they thaw sooner than most
const WAITERS = [[65, -6], [65, 6], [50, 6]] // plain zombies that come with them
const TURN_S = 1.6 // they all look at you this long first
const CRACK_R = 1.6 // a smashed one takes frozen ones this close with it
const CRACK_S = 0.12
const GUEST_COINS = 8

const COUPLES = 5
const DANCE_R = 6.2
const DANCE_V = 0.28
const NOTICE_R = 3.2
export const DROP_R = 7 // a blast this close to the middle shakes it loose
export const CHAINS = 3 // blasts it takes: one a chain
const CHAIN_ZOMBIES = [[82, -9], [98, 9], [82, 9], [98, -9], [90, -10], [90, 10]] // more come after each
const SHAKE_S = 1.8
const FALL_S = 0.5
export const CRUSH_R = 5
const CRUSH_DMG = 24
const RAIN = 32
const AFTER_S = 2.6
const HANG = 7.5 // how high it hangs over the floor
const TUNE = [262, 392, 392, 247, 392, 392, 220, 330, 330, 247, 392, 392, 262, 330, 392, 523, 494, 440, 392, 330, 294, 262, 0, 0]
const BEAT_S = 0.34

const OVER_S = 7

const G = (x, dz) => [x, Z + dz, 1]
export const MANOR_STEPS = [
  { do: 'scene', lines: [['tess', 'gfI9a0'], ['gaymi', 'gfI9a1'], ['goldmouth', 'gfI9a2'], ['nana', 'gfI9a3'], ['victor', 'gfI9a4']] },
  { do: 'kill', at: [G(-7, -4), G(-5, 3), G(-4, -2), G(-8, 5), G(-5, 6), G(-4, -5), G(-10, -6)], goal: 'gfGoalGarden', coins: 3 },
  { do: 'hop', goal: 'gfGoalHop', radio: 'gfRI9Hall' },
  { do: 'foghall', goal: 'gfGoalFoghall', radio: 'gfRI9Fog' },
  { do: 'guests', goal: 'gfGoalGuests', need: GUESTS, radio: 'gfRI9Dinner' },
  { do: 'chandelier', goal: 'gfGoalChandelier', need: CHAINS, radio: 'gfRI9Ball' },
  // Team job: a plate in each far corner of the ballroom.
  { do: 'team', job: 'plates', spots: [[98.5, Z - 7.5, BALL + 1], [98.5, Z + 8.5, BALL + 1]], r: 1.5, secs: 5, goal: 'gfGoalTeam_plates', radio: 'gfRTeam_plates' },
  { do: 'goto', at: [ROOF_X - 11, MID], up: ROOF + 0.5, r: 3, goal: 'gfGoalRoof', radio: 'gfRI9Up' },
  { do: 'scene', lines: [['goldmouth', 'gfI9b0'], ['victor', 'gfI9b1'], ['goldmouth', 'gfI9b2'], ['nana', 'gfI9b3'], ['goldmouth', 'gfI9b4']] },
  { do: 'overload', goal: 'gfGoalOverload', radio: 'gfRI9Over' },
  { do: 'scene', lines: [['gaymi', 'gfI9c0'], ['nana', 'gfI9c1'], ['goldmouth', 'gfI9c2'], ['tess', 'gfI9c3'], ['nana', 'gfI9c4']] },
  { do: 'done' },
]

// Which step each room starts with (checkpoints 1-4; 0 is the garden).
const ROOM_STEPS = [null, 'hop', 'foghall', 'guests', 'chandelier']

const play = (kind) => {
  try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
}

export class Manor extends IslandPart {
  constructor(fog) {
    super(fog)
    this.noScares = true
    this.gems.give()
    this.gems.giveJump()
    this.gems.giveBlast()
    this.gems.giveFreeze()
    this.gems.rate = GEM_RATE
    this._t = 0
    this._in = new Map()
    this.guests = null
    this._sitters = []
    this._cracks = []
    this.dancers = null
    this.lamp = null
    this._note = 0
    this._beat = 0
    this._over = 0
    // (Knocked out: the same room again, no talking.)
    this._room = this.checkpoint = Math.max(0, Math.min(ROOM_STEPS.length - 1, fog.from | 0))
    this.firstStep = this._room ? MANOR_STEPS.findIndex((st) => st.do === ROOM_STEPS[this._room]) : 0
    this._blowing = this._room < 3
    this.vic = this._victor([-12.5, Z - 4.5])
    tintGold(this.vic, 0.25)
    this._moveNana([-12.5, Z + 2.5], EAST)
    this._move(fog.keeper, MANOR_GAYMI, EAST)
    this._move(this.vic, [-12.5, Z - 4.5], EAST)
    for (const name of ['front', 'landing', 'dining', 'stairs', 'roof']) this.setDoor(name, true, true)
    // (The way into the room you start in is open.)
    if (this._room > 1) this.setDoor(['landing', 'dining', 'stairs'][this._room - 2], false, true)
    this._puffs = makePuffs(this, PUFFS, 'gf-foghall')
    this.lamp = this._buildLamp()
    this.machine = buildMachine(this, ROOF_X, Z, ROOF)
    this.her = makeGoldmouth(fog, [ROOF_X + 0.5, Z + FRONT_DZ + 1.6], (o) => this.her === o, Y + ROOF + 1)
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this._stare || 0]
  }

  follow([stare]) {
    const was = this._stare || 0
    this._stare = stare
    if (stare > 0 && !was) this._stareLook()
    if (stare < 0 && was >= 0) this._risen()
  }

  on(kind, v) {
    if (kind === 'chain') this._chainLook(v[0])
    else if (kind === 'shake') this._shakeLook()
    else return super.on(kind, v)
    return true
  }

  leave(st) {
    super.leave(st)
    if (st.do === 'hop') this._landed()
    if (st.do === 'foghall') this._through()
    if (st.do === 'guests') {
      this.setDoor('stairs', false)
      this._sitters = []
    }
    if (st.do === 'chandelier') {
      this._lampState = 'down'
      this.lamp.visible = this._warn.visible = false
    }
  }

  // A gold guest, on a friend's screen.
  dress(zb) {
    zb.gfGuest = true
    zb.tag?.removeFromParent()
    if (zb.shineFx) zb.shineFx.visible = false
    this._sitters.push(zb)
  }

  // (Down on their chairs, and thawing as soon as in the host's game.)
  _sitStep() {
    for (const zb of this._sitters) {
      if (zb.frozen > GUEST_ICE_S) zb.frozen = GUEST_ICE_S
      if (Math.abs(zb.y - (Y + UP + 0.55)) < 0.2) this._bend(zb)
    }
  }

  // A new host: this room from its start.
  again(st) {
    this._sitters = []
    if (st.do === 'guests') this.guests = null
    if (st.do === 'overload') this._over = 0
    if (st.do !== 'chandelier') return
    if (this._lampState === 'down') {
      this.dancers = []
      this._rained = RAIN
      return
    }
    this.dancers = null
    this._lampState = 'up'
    this._warn.visible = false
    this._chain.visible = true
    this.lamp.rotation.z = 0
    this._placeLamp(this.lamp, HANG)
  }

  // Where you'd come back to after a fall.
  get startAt() {
    const [x, dy] = [[-13.5, 1], [2, 1], [21, UP + 1], [this._stare ? 49 : 44.5, UP + 1], [80.5, BALL + 1], [ROOF_X - 13, ROOF + 1]][this._room]
    return { x, z: MID, dy, yaw: -Math.PI / 2 }
  }

  setDoor(name, shut, quiet = false) {
    setCells(this.F, doorCells(name), shut ? 'gold' : null)
    if (quiet) return
    this.F.s._shake?.(4)
    play('creak')
    play('bell')
  }

  // Zombies for a room, [x, dz] each, floor: their feet's height.
  _send(at, floor) {
    for (const [x, dz] of at) this.F._spawnQ.push({ p: [x, Z + dz, floor], item: null, called: true })
  }

  // Nobody's left behind when the next room starts.
  _along(minX, at) {
    this._bring((p) => p.x < minX, (i, j) => [at[0] + Math.floor(i / 2) * 1.2 + j * 2.4, at[1] + (i % 2) * 1.2, at[2]])
  }

  // ---- The hall ----

  _hopStep() {
    if (this.mirror || !coop.standing(this.F).some((p) => p.x > LANDING_X && p.y > Y + UP + 0.9)) return
    this._landed()
    this.F._clearLeft()
    this.F._next()
  }

  _landed() {
    this.setDoor('landing', false)
    this._room = 2
  }

  // ---- The fog corridor ----

  _fogStep(dt) {
    const F = this.F
    for (const o of this.mine()) {
      const bad = o.p.x > FOG_IN && o.p.x < FOG_OUT + 1 && o.p.y > Y + UP && !this.gems.covers(o.p)
      let time = bad ? (this._in.get(o.p2) || 0) + dt : 0
      if (bad) {
        shove(F, o, -BLOW, 0)
        this._tell('blown', 'gfRI9Blown', true)
        if (time > BLOW_TICK_S) {
          time -= BLOW_TICK_S
          o.hurt(BLOW_DMG)
        }
      }
      this._in.set(o.p2, time)
    }
    if (this.mirror || !coop.standing(F).some((p) => p.x > FOG_OUT + 1 && p.y > Y + UP)) return
    F._clearLeft()
    this._through()
    F._next()
  }

  _through() {
    this._blowing = false
    this._along(FOG_OUT, [FOG_OUT + 1, MID - 0.6, UP + 1])
    this.setDoor('dining', false)
    this._room = 3
  }

  _showFog() {
    const m = this._puffs.mesh
    m.visible = this._blowing && this._room < 3
    if (!m.visible) return
    const len = FOG_OUT - FOG_IN
    for (let i = 0; i < PUFFS; i++) {
      const x = FOG_OUT - ((i * 3.37 + this._t * (5 + (i % 3))) % len)
      const edge = Math.min(1, (x - FOG_IN) / 1.5, (FOG_OUT - x) / 1.5)
      this._puffs.at(i, x, Y + UP + 1 + ((i * 1.7) % 3.6), MID + ((i * 2.3) % 4.2) - 2.1, (0.75 + (i % 4) * 0.12) * edge)
    }
  }

  // ---- The dining room ----

  _seatGuests() {
    const F = this.F
    const s = F.s
    this.guests = []
    for (let i = 0; i < GUESTS; i++) {
      const side = i % 2 ? 1 : -1
      const x = TABLE.x0 + 1.5 + Math.floor(i / 2) * 2.9
      const zb = s._makeZombie(++s._zid, x, Y + UP + 1, MID + side * 1.25, zombieHealth(1) * GUEST_HP, false, null, { shine: 'gold' })
      if (!zb) continue
      zb.extra = true
      zb.noSun = true
      zb.gfStory = true
      zb.gfGuest = true
      zb.gfDress = 0
      zb.gfShield = true
      zb.gfCoins = GUEST_COINS
      zb.paceMult = (zb.paceMult || 1) * GUEST_PACE
      zb.damageMult = (zb.damageMult || 1) * GUEST_BITE
      zb.gfWander = { seat: side }
      zb.tag?.removeFromParent()
      if (zb.shineFx) zb.shineFx.visible = false
      this.guests.push(zb)
      F._list.push(zb)
    }
  }

  _guestStep(dt) {
    const F = this.F
    if (this.mirror) {
      this._sitStep()
      return
    }
    if (!this.guests) {
      if (F.s._skin) this._seatGuests()
      return
    }
    if (!this._stare && coop.standing(F).some((p) => p.x > DOORS.dining[0] + 1.5 && p.y > Y + UP)) {
      // They all stop eating and look at you.
      this._stare = TURN_S
      this._stareLook()
    } else if (this._stare > 0 && (this._stare -= dt) <= 0) {
      this._stare = -1
      this._risen()
      this._getUp()
    }
    // Solid gold, till they're frozen: then one hit does it.
    let left = 0
    for (const zb of this.guests) {
      if (F._gone(zb)) continue
      left++
      if (zb.frozen > GUEST_ICE_S) zb.frozen = GUEST_ICE_S
      const ice = zb.frozen > 0 && !zb.gfWander
      zb.gfShield = !ice
      zb.health = ice ? Math.min(zb.health, 1) : zb.maxHealth
      if (ice) this._tell('brittle', 'gfRI9Brittle')
    }
    for (const c of [...this._cracks]) {
      if ((c.t -= dt) > 0) continue
      this._cracks.splice(this._cracks.indexOf(c), 1)
      if (!F._gone(c.zb) && c.zb.frozen > 0) F.s.damageZombie(c.zb, c.zb.health + 1)
    }
    if (GUESTS - left !== F._got) {
      F._got = GUESTS - left
      F._goal()
    }
    if (left) {
      // That lot's smashed: the next ones get up.
      if (this._stare === -1 && this.guests.every((zb) => zb.gfWander || F._gone(zb))) {
        this._getUp()
        this._cast('gfRI9Course')
        play('shout')
      }
      return
    }
    F._clearLeft()
    this.setDoor('stairs', false)
    F._next()
  }

  _stareLook() {
    this.F._radio(t('gfRI9Guests'))
    play('stinger')
  }

  // They're after you, and the door's shut.
  _risen() {
    this._along(DOORS.dining[0] + 1, [47.9, MID, UP + 1])
    this.setDoor('dining', true)
    play('shout')
  }

  _getUp() {
    for (const zb of this.guests.filter((o) => o.gfWander && !this.F._gone(o)).slice(0, COURSE)) {
      zb.gfWander = null
      zb.y = Y + UP + 1
    }
    this._send(WAITERS, UP + 1)
    if (this.F.online?.count > 4) this._send(WAITERS, UP + 1)
  }

  onKill(z) {
    if (!z.gfGuest) return
    play('clank')
    this.F.s._fx?.confetti(z.x * this.F.B, (z.y + 1) * this.F.B, z.z * this.F.B)
    for (const zb of this.guests) {
      if (zb !== z && zb.frozen > 0 && !this.F._gone(zb) && Math.hypot(zb.x - z.x, zb.z - z.z) < CRACK_R && !this._cracks.some((c) => c.zb === zb)) this._cracks.push({ zb, t: CRACK_S })
    }
  }

  // Seated guests and dancers, every frame (GoldFog.runStep). -> false:
  // the usual zombie.
  wanderStep(zb, dt) {
    const F = this.F
    const W = zb.gfWander
    const s = F.s
    if (W.dance != null) {
      const near = coop.nearest(F, zb.x, zb.z)
      if (!F._waitScene && !F.over && (zb.health < W.hp0 || this._lampState !== 'up' || F._got || W.pair.some((o) => !o.gfWander) || (near && near.d < NOTICE_R && Math.abs(near.p.y - zb.y) < 2))) {
        zb.gfWander = null
        return false
      }
      if (zb.frozen > 0) zb.frozen -= dt
      else {
        const a = this._t * DANCE_V + (W.dance / COUPLES) * Math.PI * 2
        const turn = this._t * 1.7 + W.dance + (W.side > 0 ? 0 : Math.PI)
        zb.x = CHANDELIER[0] + Math.cos(a) * DANCE_R + Math.cos(turn) * 0.55
        zb.z = CHANDELIER[1] + Math.sin(a) * DANCE_R + Math.sin(turn) * 0.55
        zb.vx = zb.vz = 0
        s._drawZombie(zb, dt, 0.15)
        zb.group.rotation.y = Math.atan2(-Math.cos(turn), -Math.sin(turn))
      }
      return true
    }
    if (!W.seat) return false
    zb.frozen = 0 // (no freezing them before they get up)
    zb.y = Y + UP + 0.55
    s._drawZombie(zb, dt, 0)
    this._bend(zb)
    const p = this._stare > 0 ? coop.nearest(F, zb.x, zb.z)?.p : null
    zb.group.rotation.y = p ? Math.atan2(p.x - zb.x, p.z - zb.z) : W.seat > 0 ? Math.PI : 0
    return true
  }

  _bend(zb) {
    for (const leg of ['legL', 'legR']) if (zb.body?.limbPivots) zb.body.limbPivots[leg].rotation.x = -1.45
  }

  // ---- The ballroom ----

  _buildLamp() {
    const F = this.F
    const B = F.B
    const g = new THREE.Group()
    const m = (color, fog = true) => new THREE.MeshBasicMaterial({ color, fog })
    const gold = m(0xe8b923)
    const warm = m(0xfff3b0, false)
    const glass = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, fog: false })
    for (const [r, y, n] of [[3.4, 0, 14], [2.3, 0.9, 10], [1.2, 1.7, 6]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * B, 0.13 * B, 8, 36), gold)
      ring.rotation.x = Math.PI / 2
      ring.position.y = y * B
      g.add(ring)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        this._box(g, 0.12, 0.4, 0.12, warm, Math.cos(a) * r, y + 0.3, Math.sin(a) * r)
        const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.17 * B), glass)
        drop.scale.y = 1.8
        drop.position.set(Math.cos(a) * r * B, (y - 0.4) * B, Math.sin(a) * r * B)
        g.add(drop)
      }
    }
    for (let i = 0; i < 4; i++) this._box(g, 6.8, 0.1, 0.1, gold, 0, 0, 0).rotation.y = (i * Math.PI) / 4
    const heart = new THREE.Mesh(new THREE.OctahedronGeometry(0.7 * B), glass)
    heart.position.y = -0.7 * B
    g.add(heart)
    this._chain = this._box(g, 0.16, 4, 0.16, gold, 0, 3.6, 0)
    this._add(g, 'gf-chandelier')
    this._lampState = 'up'
    this._lampT = 0
    // Where it lands: not there!
    this._warn = this._ring(CHANDELIER, CRUSH_R)
    this._warn.material.color.set(0xff4040)
    this._warn.position.y = (Y + BALL + 1.05) * B
    this._warn.visible = false
    this._placeLamp(g, HANG)
    return g
  }

  _placeLamp(g, up) {
    const B = this.F.B
    g.position.set(CHANDELIER[0] * B, (Y + BALL + 1 + up) * B, CHANDELIER[1] * B)
  }

  _startDance() {
    const F = this.F
    this.dancers = []
    for (let i = 0; i < COUPLES; i++) {
      const pair = []
      for (const side of [-1, 1]) {
        const zb = F._spawnOne({ p: [CHANDELIER[0], CHANDELIER[1], BALL + 1], item: null, buddy: true, twin: true })
        if (!zb) continue
        zb.gfWander = { dance: i, side, pair, hp0: zb.health }
        pair.push(zb)
        this.dancers.push(zb)
      }
    }
  }

  // The Gem Blast went off (GemPowers).
  blasted(p) {
    const F = this.F
    if (F.cur?.do !== 'chandelier' || this._lampState !== 'up') return
    if (Math.hypot(p.x - CHANDELIER[0], p.z - CHANDELIER[1]) > DROP_R || Math.abs(p.y - (Y + BALL + 1)) > 5) {
      this._cast('gfRI9Closer')
      return
    }
    // Three chains hold it: more zombies come after each.
    F._got++
    F._goal()
    if (F._got < CHAINS) {
      this._chainLook(F._got)
      F.online?.event('chain', F._got)
      this._send(CHAIN_ZOMBIES, BALL + 1)
      return
    }
    this._shakeLook()
    F.online?.event('shake')
  }

  _chainLook(n) {
    this.lamp.rotation.z = n % 2 ? 0.14 : -0.14
    this.F._radio(t(n === 1 ? 'gfRI9Chain1' : 'gfRI9Chain2'))
    this.F.s._shake?.(10)
    play('creak')
    play('clank')
  }

  _shakeLook() {
    this._lampState = 'shake'
    this._lampT = 0
    this._chain.visible = false
    this.F._radio(t('gfRI9Run'))
    play('creak')
    play('warn')
  }

  _lampStep(dt) {
    const F = this.F
    if (!this.dancers && !this.mirror) {
      if (F.s._skin) this._startDance()
      return
    }
    if (this._lampState === 'up') {
      this._beat -= dt
      if (this._beat <= 0) {
        this._beat = BEAT_S
        const hz = TUNE[this._note++ % TUNE.length]
        try { if (hz) audioEngine.playNote?.(hz, audioEngine.sfxGain, 0.4) } catch { /* no audio */ }
      }
      return
    }
    this._lampT += dt
    if (this._lampState === 'shake') {
      this._warn.visible = Math.sin(this._lampT * 16) > -0.5
      this.lamp.rotation.z = Math.sin(this._lampT * 30) * 0.05
      this.lamp.rotation.y += dt * 0.6
      if (this._lampT < SHAKE_S) return
      this._lampState = 'fall'
      this._lampT = 0
      play('whoosh')
    } else if (this._lampState === 'fall') {
      const k = Math.min(1, this._lampT / FALL_S)
      this._placeLamp(this.lamp, HANG + (0.7 - HANG) * k * k)
      if (k >= 1) this._crash()
    } else {
      while (this._rained < RAIN && this._lampT > this._rained * 0.05) {
        const i = this._rained++
        const a = i * 2.4
        const r = 1 + (i % 5)
        F.loot.spawn(i % 5 === 4 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 7 }, CHANDELIER[0] + Math.cos(a) * r, Y + BALL + 5, CHANDELIER[1] + Math.sin(a) * r)
      }
      const k = Math.min(1, this._lampT / 0.8)
      this.lamp.scale.set(1 + k * 0.4, Math.max(0.05, 1 - k), 1 + k * 0.4)
      this.lamp.visible = k < 1
      if (this._lampT < AFTER_S || this.mirror) return
      F._clearLeft()
      F._next()
    }
  }

  _crash() {
    const F = this.F
    const s = F.s
    this._lampState = 'down'
    this._lampT = 0
    this._rained = 0
    this._warn.visible = false
    for (const o of this.mine()) if (Math.hypot(o.p.x - CHANDELIER[0], o.p.z - CHANDELIER[1]) < CRUSH_R && o.p.y < Y + BALL + 4 && !this.gems.covers(o.p)) o.hurt(CRUSH_DMG)
    if (!this.mirror) for (const zb of [...F._list]) if (!F._gone(zb) && Math.hypot(zb.x - CHANDELIER[0], zb.z - CHANDELIER[1]) < CRUSH_R + 2.5) s.damageZombie(zb, zb.health + 1)
    for (let i = 0; i < 6; i++) s._fx?.confetti((CHANDELIER[0] + Math.cos(i) * 3) * F.B, (Y + BALL + 2) * F.B, (CHANDELIER[1] + Math.sin(i) * 3) * F.B)
    s._shake?.(18)
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('crumble')
    play('firework')
    F._radio(t('gfRI9Down'))
  }

  // ---- The roof ----

  _allUp() {
    const f = ROOF + 1
    this._moveNana([ROOF_X - 14, Z - 2.5, f], EAST)
    this._move(this.F.tess, [ROOF_X - 14.5, Z + 3, f], EAST)
    this._move(this.F.keeper, [ROOF_X - 13, Z + 4.5, f], EAST)
    this._move(this.vic, [ROOF_X - 12.5, Z - 4.5, f], EAST)
    this._along(ROOF_X - 16, [ROOF_X - 12, MID, f])
  }

  _overStep(dt) {
    const F = this.F
    const B = F.B
    const was = this._over
    if (was >= 1) return
    this._over = Math.min(1, this._over + dt / OVER_S)
    const k = this._over
    this.machine.speed = 1 + k * 9
    if (Math.floor(was * 8) !== Math.floor(k * 8)) {
      F.s._shake?.(4 + k * 10)
      play(k > 0.6 ? 'crumble' : 'clank')
    }
    if (was < 0.45 && k >= 0.45) F._radio(t('gfRI9Stop'))
    // The fog pours out of the horn, round and round and into her.
    const [hx, hz] = [ROOF_X + 0.5, Z + FRONT_DZ + 1.6]
    this._puffs.mesh.visible = true
    for (let i = 0; i < PUFFS; i++) {
      const u = (this._t * 0.35 + i / PUFFS) % 1
      const a = i * 2.4 + this._t * 2
      const r = Math.sin(u * Math.PI) * (3 + k * 5)
      this._puffs.at(i, hx + Math.cos(a) * r, Y + ROOF + 8 - u * 6.5, hz - 3 * (1 - u) + Math.sin(a) * r, k * (0.5 + (i % 4) * 0.16))
    }
    tintGold(this.her, k)
    this.her.g.position.y = (Y + ROOF + 1 + k * 1.2) * B
    this.her.g.rotation.y = Math.sin(this._t * 30 * k) * 0.12 * k
    this.her.g.scale.setScalar(1 + k * 0.4)
    if (k < 1) return
    try { audioEngine.playExplosion?.() } catch { /* no audio */ }
    play('stinger')
    F.s._shake?.(18)
    F._next()
  }

  // ---- Its steps ----

  use(p) {
    return this.gems.use(p)
  }

  step(st) {
    const F = this.F
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    const room = ROOM_STEPS.indexOf(st.do)
    if (room > 0) this.checkpoint = this._room = room
    if (st.do === 'hop') {
      this.setDoor('front', false)
      F._list = []
      this._send(HALL_ZOMBIES, 1)
    } else if (st.do === 'foghall') {
      F._list = []
      this._send(FOG_ZOMBIES, UP + 1)
    } else if (st.do === 'guests') {
      F._list = []
      F._got = 0
    } else if (st.do === 'chandelier') {
      F._list = []
      F._got = 0
    } else if (st.do === 'goto') this.setDoor('roof', false)
    else if (st.do === 'overload') play('siren')
    else if (st.do === 'scene' && F.step > 3) {
      this._room = 5
      if (!this._over) this._allUp()
    }
  }

  update(dt, on) {
    const F = this.F
    const st = F.cur
    this._t += dt
    this.gems.update(on ? dt : 0)
    this.machine.step(dt)
    if (this._over < 1 && !(st?.do === 'overload')) this._showFog()
    if (!F.over) {
      this._hold(-15.5, 145.5, Z - ROOF_R, Z + ROOF_R + 1)
      // (The roof's round.)
      for (const { p } of this.mine()) {
        const dx = p.x - ROOF_X - 0.5
        const dz = p.z - MID
        const d = Math.hypot(dx, dz)
        if (p.y > Y + ROOF && p.x > ROOF_X - 14 && d > ROOF_R - 0.3) movePlayer(F, p, [ROOF_X + 0.5 + (dx / d) * (ROOF_R - 0.6), MID + (dz / d) * (ROOF_R - 0.6), Math.max(ROOF + 1, p.y - Y)])
      }
    }
    if (!on || !st || F.over) return
    this._feedAmmo()
    if (!this.mirror) for (const zb of F._list) {
      if (zb.gfHouse || zb.gfGuest) continue
      zb.gfHouse = true
      zb.paceMult *= HOUSE_PACE
      zb.damageMult *= HOUSE_BITE
    }
    if (st.do === 'hop') this._hopStep()
    else if (st.do === 'foghall') this._fogStep(dt)
    else if (st.do === 'guests') this._guestStep(dt)
    else if (st.do === 'chandelier') this._lampStep(dt)
    else if (st.do === 'overload') this._overStep(dt)
  }

  fogFar() {
    const d = this.F.cur?.do
    if (d === 'foghall') return this.gems.on ? 26 : 18
    return this._room === 5 ? 40 : this._room === 4 ? 44 : this._room ? 34 : 28
  }

  dark() {
    return this._room === 5 ? 0.45 + this._over * 0.3 : this._room ? 0.12 : 0.35
  }

  guideTarget(st, p) {
    const F = this.F
    if (st.do === 'hop') return p.x < LEDGE.x0 - 0.5 && p.y < Y + LEDGE.h + 0.9 ? { x: p.x < STEPS.x0 ? STEPS.x0 : LEDGE.x1, y: Y + 1, z: MID } : { x: LANDING_X + 1.5, y: Y + UP + 1, z: MID }
    if (st.do === 'foghall') return { x: FOG_OUT + 2, y: Y + UP + 1, z: MID }
    if (st.do === 'chandelier') return p.x < DOORS.ball[0] ? { x: DOORS.ball[0] + 1, y: Y + BALL + 1, z: MID } : this._lampState === 'up' ? { x: CHANDELIER[0], y: Y + BALL + 1, z: CHANDELIER[1] } : null
    if (st.do !== 'guests') return null
    let best = null
    let bd = Infinity
    for (const zb of this.guests || this._sitters) {
      const d = Math.hypot(zb.x - p.x, zb.z - p.z)
      if (!F._gone(zb) && d < bd) {
        bd = d
        best = { x: zb.x, y: Y + UP + 1, z: zb.z }
      }
    }
    return best || { x: DOORS.dining[0] + 3, y: Y + UP + 1, z: MID }
  }

  dispose() {
    const her = this.her
    this.her = null
    this.F._dropPerson(her)
    super.dispose()
  }
}
