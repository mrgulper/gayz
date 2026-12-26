// The Gold Fog, Chapter 5 Mission 3 (2026-12-26): Lanternside. Dark and
// creepy, then cozy (the owner's pick):
//   - Every street lamp you light (LanternPlace.js) makes a warm, safe bit of
//     town: zombies stay out of it and you slowly heal in it. Lighting one
//     takes a while, and they come for you while it warms up.
//   - Its houses light up too, and the pay the miners never got to spend
//     comes flying out of their doors.
//   - Old Pick, a miner made of crystal, gives you a chip of the First Gem:
//     Shatter (GemPowers.js). Freeze, hit one, and they burst one after
//     another (the owner's pick: one button).
//   - The big lantern in the square: the whole town wakes up. Then the
//     first miners' painting: the First Gem, the fog asleep inside.
// The gold helmet's on from the start: it shows the pay office's wall.
// Two of you: two lamps at the same time.
// GoldFog's `F.line` for the mission. Numbers are guesses.
import * as THREE from 'three'
import { NPC_SKINS } from './BuildCamp.js'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import * as coop from './GoldFogCoop.js'
import { CityPart } from './CityPart.js'
import { useKey } from './GemPowers.js'
import { STORY_Y } from './StoryHeight.js'
import { setCells } from './ManorPlace.js'
import { GoldHelmet } from './GoldArmor.js'
import { paintFirstGem } from './FirstGemPainting.js'
import { LANTERN_Z, LANTERN_START, ALLEY_X, PICK_AT, HALL, PAINT_AT, WAY_OUT, LAMPS, HOUSES, OFFICE_IN, OFFICE_DOOR, OFFICE_VAULT, OFFICE_WALL, HALL_HOLE, WINDOWS, doorstep } from './LanternPlace.js'

const Y = STORY_Y
const S = LANTERN_Z
const EAST = Math.PI / 2
export const LANTERN_TESS = [LANTERN_START[0] - 1, S + 3.5]
export const LANTERN_GAYMI = [LANTERN_START[0] - 2, S - 3.5]
const BIG = 6 // the big lantern's number
const WARM_S = 7 // how long a lamp takes with somebody next to it
const BIG_S = 27
const NEAR_R = 4.6 // that close counts
const JAM_R = 3.2 // a zombie this close slows it down
const SAFE_R = 9.5 // a lit lamp keeps them out of this
const SAFE_PUSH = 5
const LIT_S = 4 // and one that can't get out of it starts to melt after this
const HEAL = 4 // health a second in the light
const USE_R = 3
const WAVE_MAX = 9 // no more come with this many about
const GEM_RATE = 1.5 // Shatter's ready again this many times faster than Freeze was
const at = (list) => list.map(([x, dz, dy = 1]) => [x, S + dz, dy])
const spot = (i) => [LAMPS[i][0] + 0.5, S + LAMPS[i][1] + 0.5]

// Who comes while each one warms up: [how full, where from].
const COME = [
  [[0, at([[-52, 0], [-54, 2]])], [0.5, at([[-50, -1], [-74, 0]])]],
  [[0, at([[-38, -8], [-34, 0], [-38, 7]])], [0.5, at([[-58, 2], [-36, 2]])]],
  [[0, at([[-38, 5], [-14, -1], [-12, 2]])], [0.5, at([[-38, -5], [-11, 0]])]],
  [[0, at([[4, -33], [5, -12], [2, -34]])], [0.45, at([[3, -10], [6, -33], [0, -12]])]],
  [[0, at([[4, 33], [3, 12], [6, 34]])], [0.45, at([[5, 10], [2, 33], [0, 11]])]],
  [[0, at([[22, 0], [52, 1], [54, -2]])], [0.45, at([[20, 2], [56, 0], [18, -1]])]],
  [[0, at([[-7, 0], [15, 1], [4, -11]])], [0.2, at([[4, 11], [16, -2], [-8, 3]])], [0.42, at([[-7, -3], [3, 12], [15, 4], [5, -12]])], [0.64, at([[4, -12], [-8, 0], [16, 0], [4, 12]])], [0.84, at([[-7, 4], [14, -4], [2, 12]])]],
]

export const LANTERN_STEPS = [
  { do: 'scene', lines: [['gaymi', 'gfC13a0'], ['tess', 'gfC13a1'], ['penny', 'gfC13a2']] },
  { do: 'lamps', ids: [0], need: 1, coins: 5, goal: 'gfGoalFirstLamp', radio: 'gfRC13First', tip: 'lamps' },
  { do: 'kill', coins: 6, at: at([[-50, 0], [-44, 2], [-40, -2], [-36, 1], [-55, -1], [-38, -7], [-38, 8]]), goal: 'gfGoalDarkStreet', radio: 'gfRC13Dark' },
  { do: 'lamps', ids: [1, 2], need: 2, coins: 6, goal: 'gfGoalStreetLamps', radio: 'gfRC13Two', tip: 'lamps' },
  { do: 'goto', at: PICK_AT, r: 4.5, goal: 'gfGoalTapping', radio: 'gfRC13Tap', coins: 6, pre: at([[-39, 11], [-36, 14]]) },
  { do: 'scene', lines: [['pick', 'gfC13b0'], ['you', 'gfC13b1'], ['pick', 'gfC13b2'], ['pick', 'gfC13b3'], ['gaymi', 'gfC13b4'], ['pick', 'gfC13b5']] },
  { do: 'kill', coins: 4, crowd: true, at: at([[-39, 10], [-36, 11], [-38, 13], [-40, 15], [-36, 16], [-37, 9], [-39, 17], [-35, 13], [-38, 7], [-36, 6]]), goal: 'gfGoalShatter', radio: 'gfRC13Shatter', tip: 'shatter' },
  // Team job: two lamps on the way that only light up together.
  { do: 'team', job: 'twolamps', spots: [[-10.5, S + 0.5], [18.5, S + 0.5]], r: 2, secs: 8, zombies: at([[-20, 0], [4, 10], [4, -10], [26, 1]]), goal: 'gfGoalTeam_twolamps', radio: 'gfRTeam_twolamps' },
  { do: 'lamps', ids: [3, 4, 5], need: 3, coins: 6, goal: 'gfGoalStreetLamps', radio: 'gfRC13Three', tip: 'lamps' },
  { do: 'office', goal: 'gfGoalOffice', radio: 'gfRC13Office', tip: 'office' },
  { do: 'lamps', ids: [BIG], need: 1, coins: 6, goal: 'gfGoalBigLantern', radio: 'gfRC13Big', tip: 'biglantern' },
  { do: 'goto', at: [66.5, S + 0.5], r: 4, goal: 'gfGoalHall', radio: 'gfRC13Hall' },
  { do: 'painting', goal: 'gfGoalPainting', radio: 'gfRC13Wall' },
  { do: 'scene', lines: [['pick', 'gfC13c0'], ['pick', 'gfC13c1'], ['hunger', 'gfC13c2'], ['you', 'gfC13c3'], ['penny', 'gfC13c4']] },
  { do: 'goto', at: WAY_OUT, r: 3, goal: 'gfGoalRumble', radio: 'gfRC13Rumble' },
  { do: 'scene', lines: [['tess', 'gfC13d0'], ['pick', 'gfC13d1'], ['gaymi', 'gfC13d2']] },
  { do: 'done' },
]
const no = (test) => LANTERN_STEPS.findIndex(test)
const stepNo = (st) => LANTERN_STEPS.indexOf(st)
const TAP_NO = no((st) => st.at === PICK_AT)
const CHIP_NO = no((st) => st.crowd)
const THREE_NO = no((st) => st.ids?.length === 3)
const OFFICE_NO = no((st) => st.do === 'office')
const BIG_NO = no((st) => st.ids?.[0] === BIG)
const PAINT_NO = no((st) => st.do === 'painting')
// Where you start each part again: the gate, the two lamps, Old Pick's,
// the three lamps, the big lantern.
const PART_STEPS = [0, 3, CHIP_NO, THREE_NO, BIG_NO]
const PART_AT = [LANTERN_START, [-61.5, S + 0.5], [-37.5, S + 20.5], [-24.5, S + 0.5], [4.5, S + 7.5]]

const DARK = new THREE.Color(0x10142a)
const WARM = new THREE.Color(0x6a4420)

const play = (kind, pan = 0) => {
  try { audioEngine.playSpecial?.(kind, undefined, pan) } catch { /* no audio */ }
}

export class Lanternside extends CityPart {
  constructor(fog) {
    super(fog)
    this.checkpoint = Math.max(0, Math.min(PART_STEPS.length - 1, fog.from | 0))
    this.firstStep = PART_STEPS[this.checkpoint]
    this._moveNana([LANTERN_START[0] - 1, S - 6], EAST)
    this.lit = LAMPS.map(() => false)
    this.warm = -1 // the one warming up
    this.fill = 0
    this._wave = 0
    this.open = false // the pay office's wall
    this.out = false // the hall's
    this.shown = false // the painting
    this.fogColor = DARK.clone()
    this._glowK = 0
    this._heal = 0
    this._buildThings()
    for (let i = 0; i < LAMPS.length; i++) this._blocks(i, false)
    setCells(this.F, OFFICE_WALL, 'crackeddeepslatebricks')
    setCells(this.F, HALL_HOLE, 'crackeddeepslatebricks')
    this.pick = this._someone(PICK_AT, 'gfOldPick', NPC_SKINS.ammo, [], Math.PI)
    this._crystals(this.pick.g)
    this.helmet = new GoldHelmet(this, () => (this.open ? [] : [{ x: OFFICE_IN[0], y: Y + 2.5, z: S - 18.5 }]))
    this.helmet.wear()
    this.sparkle.give()
    this._upTo(this.firstStep, false)
    const { x, z } = this.startAt
    this.bringPenny(x - 1, z + 1.2)
  }

  get startAt() {
    const [x, z] = PART_AT[this.checkpoint]
    return { x, z, dy: 1, yaw: this.checkpoint === 2 ? 0 : -EAST }
  }

  get mapFloor() {
    return Y
  }

  // Everything a step finds already done (starting again, joining late).
  _upTo(n, fun) {
    LANTERN_STEPS.slice(0, n).forEach((st) => st.ids?.forEach((i) => this._light(i, fun)))
    if (n >= CHIP_NO && !this.gems.shatter) {
      this.gems.giveShatter()
      this.gems.rate = GEM_RATE
    }
    if (n > OFFICE_NO) this._openOffice(fun)
    if (n > PAINT_NO) this._show(fun)
    if (n > PAINT_NO + 1) this._breakOut(fun)
    if (n > BIG_NO) this._move(this.pick, [PAINT_AT[0] - 1, S + 3.5], -EAST)
  }

  // ---- What stands about ----

  // Old Pick: crystals growing out of his shoulders, back and hat.
  _crystals(g) {
    const B = this.F.B
    const colors = [0x8ff0ff, 0xb79bff, 0xd6fbff]
    ;[[-0.34, 1.5, 0, 0.3, 0.5], [0.36, 1.46, -0.04, 0.26, -0.6], [0, 1.35, -0.26, 0.36, 0], [-0.16, 1.08, -0.24, 0.24, 0.3], [0, 2.12, 0, 0.3, 0], [0.17, 2.06, 0.06, 0.2, -0.4], [-0.16, 2.04, -0.08, 0.22, 0.5], [0, 1.52, 0.27, 0.17, 3.14], [0.1, 1.55, 0.25, 0.13, 2.8], [-0.1, 1.55, 0.25, 0.13, 3.4]].forEach(([x, y, z, r, tilt], i) => {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.5 * B), new THREE.MeshLambertMaterial({ color: colors[i % 3], emissive: 0x2a6a8a }))
      m.scale.y = 1.9
      m.position.set(x * B, y * B, z * B)
      m.rotation.z = tilt
      g.add(m)
    })
  }

  _buildThings() {
    const B = this.F.B
    const cv = document.createElement('canvas')
    cv.width = cv.height = 64
    const q = cv.getContext('2d')
    const grad = q.createRadialGradient(32, 32, 2, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,255,255,0.8)')
    grad.addColorStop(0.6, 'rgba(255,255,255,0.28)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    q.fillStyle = grad
    q.fillRect(0, 0, 64, 64)
    this._glowMap = new THREE.CanvasTexture(cv)
    const glass = new THREE.MeshBasicMaterial({ color: 0xffd98a, fog: false, transparent: true, opacity: 0.35, depthWrite: false })
    this.lamps = LAMPS.map(([x, dz], i) => {
      const big = i === BIG
      const g = new THREE.Group()
      g.position.set((x + 0.5) * B, Y * B, (S + dz + 0.5) * B)
      // Warm light on the ground, a glow round the glass.
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-EAST), new THREE.MeshBasicMaterial({ map: this._glowMap, color: 0xffa94a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -40 }))
      pool.scale.setScalar((big ? 34 : SAFE_R * 2.3) * B)
      pool.position.y = 1.05 * B
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this._glowMap, color: 0xffc766, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
      halo.scale.setScalar((big ? 9 : 4.5) * B)
      halo.position.y = (big ? 6.5 : 5.5) * B
      const shell = new THREE.Mesh(new THREE.CylinderGeometry((big ? 1.3 : 0.75) * B, (big ? 0.95 : 0.6) * B, (big ? 2.4 : 1.25) * B, 8), glass.clone())
      shell.position.y = halo.position.y
      const cap = new THREE.Mesh(new THREE.ConeGeometry((big ? 1.6 : 0.95) * B, (big ? 1.1 : 0.6) * B, 8), new THREE.MeshLambertMaterial({ color: 0x3a2f22, emissive: 0x14100a }))
      cap.position.y = halo.position.y + (big ? 1.75 : 0.92) * B
      // The ring you stand in while it warms up: grows as it fills.
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48).rotateX(-EAST), new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, fog: false }))
      ring.position.y = 1.08 * B
      ring.visible = false
      g.add(pool, halo, shell, cap, ring)
      this._add(g, big ? 'gf-big-lantern' : 'gf-lamp')
      return { x: x + 0.5, z: S + dz + 0.5, r: big ? 15 : SAFE_R, pool, halo, ring, k: 0 }
    })
    // Crystals in the roof: like stars, once the big lantern's lit.
    const n = 260
    this.stars = this._add(new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.2 * B), new THREE.MeshBasicMaterial({ color: 0xbfe9ff, fog: false, transparent: true, opacity: 0 }), n), 'gf-roof-stars')
    this.stars.frustumCulled = false
    const o = new THREE.Object3D()
    for (let i = 0; i < n; i++) {
      const a = i * 2.399
      const r = Math.sqrt(i / n)
      o.position.set((-12 + Math.cos(a) * r * 82) * B, (Y + 24 + (i * 7) % 9) * B, (S + Math.sin(a) * r * 44) * B)
      o.scale.setScalar(0.6 + ((i * 5) % 7) * 0.22)
      o.updateMatrix()
      this.stars.setMatrixAt(i, o.matrix)
    }
    this.stars.visible = false
    // The painting, under a hundred years of dust.
    this._paintMap = paintFirstGem()
    const wall = new THREE.Group()
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.2 * B, 8 * B, 13 * B), new THREE.MeshLambertMaterial({ color: 0x8a6420, emissive: 0x2a1c06 }))
    this.painting = new THREE.Mesh(new THREE.PlaneGeometry(12.2 * B, 7.2 * B).rotateY(-EAST), new THREE.MeshBasicMaterial({ map: this._paintMap, color: 0x14110e, fog: false }))
    this.painting.position.x = -0.12 * B
    wall.add(frame, this.painting)
    wall.position.set((HALL.x1 - 0.12) * B, (Y + 5.4) * B, (S + 0.5) * B)
    this._add(wall, 'gf-painting')
  }

  // ---- The lamps ----

  _blocks(i, on) {
    const [x, dz] = LAMPS[i]
    setCells(this.F, [[x, i === BIG ? 6 : 5, S + dz]], on ? 'glowstone' : 'redstonelamp')
    setCells(this.F, WINDOWS[i], on ? 'glowstone' : 'glass')
  }

  _light(i, fun = true) {
    if (this.lit[i]) return
    this.lit[i] = true
    if (this.warm === i) this.warm = -1
    this._blocks(i, true)
    if (!fun) {
      this.lamps[i].k = 1
      return
    }
    const { F, lamps } = this
    const o = lamps[i]
    const { s, B } = F
    play('chime')
    play('whoosh')
    play(i === BIG ? 'bell' : 'firework')
    s._shake?.(i === BIG ? 10 : 4)
    s._fx?.confetti(o.x * B, (Y + 6) * B, o.z * B)
    if (this.mirror) return
    // The ones close by don't survive it.
    for (const zb of [...s.zombies]) {
      if (!(zb.health > 0) || zb.gfOut) continue
      const d = Math.hypot(zb.x - o.x, zb.z - o.z)
      if (i === BIG || d < o.r + 7) s.damageZombie(zb, zb.gfMini ? zb.maxHealth * 0.5 : zb.health + 1)
    }
    if (i === BIG) F._spawnQ = []
    this._pay(i)
  }

  // Out of every house of that lamp: a hundred years of pay.
  _pay(i) {
    const { F } = this
    const list = i === BIG ? HOUSES.filter((h) => Math.abs(h.x) < 40) : HOUSES.filter((h) => h.lamp === i)
    list.forEach((h, k) => {
      const [x, z] = doorstep(h)
      for (let n = 0; n < (i === BIG ? 2 : 3); n++) F.loot.spawn((k + n) % 5 === 4 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 7 }, x + 0.5 + Math.cos(n * 2.1 + k) * 0.8, Y + 2.5 + n * 0.5, z + 0.5 + Math.sin(n * 2.1 + k) * 0.8)
    })
  }

  // The ones this step wants that are still dark.
  _left(st = this.F.cur) {
    return st?.do === 'lamps' ? st.ids.filter((i) => !this.lit[i]) : []
  }

  _startWarm(i) {
    this.warm = i
    this.fill = 0
    this._wave = 0
    play('creak')
    play('hum')
    this.F._renderBar()
  }

  _warmStep(dt) {
    const i = this.warm
    if (i < 0) return
    const F = this.F
    const o = this.lamps[i]
    const near = coop.standing(F).filter((p) => Math.hypot(p.x - o.x, p.z - o.z) < NEAR_R && Math.abs(p.y - Y - 1) < 3)
    const jam = F.s.zombies.some((zb) => zb.health > 0 && !zb.gfOut && !(zb.frozen > 0) && Math.hypot(zb.x - o.x, zb.z - o.z) < JAM_R)
    const secs = i === BIG ? BIG_S : WARM_S
    this.fill = Math.max(0, this.fill + (near.length ? (jam ? 0.55 : 1) : -0.25) * (dt / secs))
    if (!near.length && this.fill > 0.02) this._tell(`left${i}`, 'gfRC13Stay')
    const next = COME[i][this._wave]
    if (next && this.fill >= next[0] && F.s.zombies.filter((zb) => Math.hypot(zb.x - o.x, zb.z - o.z) < 26).length < WAVE_MAX) {
      this._wave++
      F._spawnQ.push(...next[1].map((p) => ({ p, item: null })))
      if (this._wave > 1) play('warn')
    }
    if (this.fill < 1) return
    this._light(i)
    F._got = F.cur.ids.length - this._left().length
    F._radio(t(`gfRC13Lamp${i}`))
    F.online?.event(`gfRC13Lamp${i}`)
    F._goal()
    F._renderBar()
    if (!this._left().length) F._next()
  }

  get bar() {
    if (this.warm < 0 || this.F.over) return null
    return { name: t(this.warm === BIG ? 'gfBigLantern' : 'gfStreetLamp'), k: this.fill, left: t('gfLampFull', { n: Math.floor(this.fill * 100) }) }
  }

  // (Only the bar's own: they always come for you.)
  target() {
    return null
  }

  // How much light someone at p stands in, 0-1.
  lightAt(p) {
    let k = 0
    for (const o of this.lamps) if (o.k > 0) k = Math.max(k, o.k * Math.min(1, Math.max(0, 1.25 - Math.hypot(p.x - o.x, p.z - o.z) / o.r)))
    return Math.min(1, k * 1.4)
  }

  // (host) Out of the light with them.
  _keepOut(dt) {
    const s = this.F.s
    for (const zb of [...s.zombies]) {
      if (!(zb.health > 0) || zb.gfOut || zb.gfMini) continue
      // Can't get out of the light, or up on a roof: it doesn't last.
      const caught = zb.y > Y + 3 || this.lamps.some((o, i) => this.lit[i] && Math.hypot(zb.x - o.x, zb.z - o.z) < o.r - 0.3)
      zb.gfLit = caught ? (zb.gfLit || 0) + dt : 0
      if (zb.gfLit > LIT_S) {
        zb.gfLit = LIT_S - 0.5
        s.damageZombie(zb, zb.maxHealth * 0.35)
        if (!(zb.health > 0)) continue
      }
      for (const [i, o] of this.lamps.entries()) {
        if (!this.lit[i]) continue
        const dx = zb.x - o.x
        const dz = zb.z - o.z
        const d = Math.hypot(dx, dz)
        if (d >= o.r) continue
        const go = Math.min(SAFE_PUSH * dt, o.r - d)
        // (Not into a wall: along it.)
        const y = Math.floor(zb.y + 0.1)
        const free = (x, z) => !s.bm.getBlockAt(Math.floor(x), y, Math.floor(z)) && !s.bm.getBlockAt(Math.floor(x), y + 1, Math.floor(z))
        const nx = zb.x + (d > 0.01 ? dx / d : 1) * go
        const nz = zb.z + (d > 0.01 ? dz / d : 0) * go
        if (free(nx, zb.z)) zb.x = nx
        if (free(zb.x, nz)) zb.z = nz
        break
      }
    }
  }

  _healStep(dt) {
    this._heal += dt
    if (this._heal < 0.5) return
    const n = this._heal * HEAL
    this._heal = 0
    const s = this.F.s
    for (const { p, p2 } of this.mine()) {
      if (this.lightAt(p) < 0.6) continue
      const max = p2 ? s.couch.maxHealth : s.maxHealth || 100
      const who = p2 ? s.couch.p2 : s
      if (who.health >= max) continue
      who.health = Math.min(max, who.health + n)
      this._tell('cozy', 'gfRC13Cozy', true)
      s._renderHud?.()
    }
  }

  // ---- The pay office, the painting, the way out ----

  _openOffice(fun = true) {
    if (this.open) return
    this.open = true
    setCells(this.F, OFFICE_WALL, null)
    if (!fun) return
    const F = this.F
    play('crumble')
    play('firework')
    F.s._shake?.(8)
    F.s._fx?.confetti(OFFICE_IN[0] * F.B, (Y + 3) * F.B, (S - 18) * F.B)
    if (this.mirror) return
    for (let k = 0; k < 18; k++) F.loot.spawn(k % 4 === 3 ? { kind: 'gem', n: 1 } : { kind: 'coins', n: 10 }, OFFICE_VAULT[0] + Math.cos(k * 2.4) * 2.2, Y + 3, OFFICE_VAULT[1] + 1 + Math.sin(k * 2.4) * 1.6)
    F.loot.spawnPower(OFFICE_VAULT[0], Y + 3, OFFICE_VAULT[1] + 1)
  }

  _show(fun = true) {
    if (this.shown) return
    this.shown = true
    if (!fun) {
      this.painting.material.color.set(0xffffff)
      return
    }
    play('whoosh')
    play('chime')
    this.F.s._shake?.(3)
  }

  _breakOut(fun = true) {
    if (this.out) return
    this.out = true
    setCells(this.F, HALL_HOLE, null)
    if (!fun) return
    play('crumble')
    play('thud')
    this.F.s._shake?.(14)
  }

  // ---- Online (GoldFogNet.js) ----

  net() {
    return [this.lit.map(Number).join(''), this.warm, Math.round(this.fill * 100) / 100, this.open ? 1 : 0, this.shown ? 1 : 0]
  }

  follow([lit, warm, fill, open, shown]) {
    const o = String(lit).padStart(LAMPS.length, '0')
    LAMPS.forEach((_, i) => { if (o[i] === '1') this._light(i) })
    const was = this.warm
    this.warm = Number(warm)
    this.fill = Number(fill) || 0
    if (this.warm >= 0 && was !== this.warm) play('hum')
    if (Number(open)) this._openOffice()
    if (Number(shown)) this._show()
    if (this.F.cur?.do === 'lamps') {
      const got = this.F.cur.ids.length - this._left().length
      if (got !== this.F._got) {
        this.F._got = got
        this.F._goal()
      }
    }
  }

  // ---- Its steps ----

  // What p could do here now: 'lamp:N', 'office', 'painting' or ''.
  _can(p) {
    const st = this.F.cur
    if (st?.do === 'lamps') {
      const i = this.warm < 0 ? this._left(st).find((k) => this._by(p, spot(k), USE_R + (k === BIG ? 0.8 : 0))) : undefined
      return i === undefined ? '' : `lamp:${i}`
    }
    if (st?.do === 'office') return this._by(p, OFFICE_IN, USE_R) ? 'office' : ''
    if (st?.do === 'painting') return this._by(p, PAINT_AT, USE_R + 0.8) ? 'painting' : ''
    return ''
  }

  use(p) {
    const what = this._can(p)
    if (!what) return super.use(p)
    if (what === 'office') this._openOffice()
    if (what === 'painting') this._show()
    if (what.startsWith('lamp')) this._startWarm(Number(what.slice(5)))
    else this.F._next()
    return true
  }

  ask(p) {
    return this._can(p) ? this.F.online.askUse() : super.ask(p)
  }

  // A new host: the lamps that were lit stay lit.
  again() {
    this.warm = -1
    this.fill = 0
  }

  step(st) {
    const F = this.F
    const n = stepNo(st)
    for (let i = this.checkpoint + 1; i < PART_STEPS.length; i++) if (n >= PART_STEPS[i]) this.checkpoint = i
    if (st.radio && st.do !== 'team') F._radio(t(st.radio))
    this._upTo(n, true)
    if (st.do === 'lamps') {
      F._list = []
      F._got = st.ids.length - this._left(st).length
      this.warm = -1
    }
    if (st.crowd) {
      this.gems.iceCharge = 1
      play('stinger')
    }
    if (n === OFFICE_NO + 1) this._feedAmmo()
    if (n === TAP_NO) play('clank')
    if (n === BIG_NO + 1) play('tune')
    F._renderBar()
  }

  _pills() {
    const F = this.F
    const quiet = F.over || F._waitScene
    const me = quiet ? null : this.mine().find((o) => this._can(o.p))
    const what = me ? this._can(me.p) : ''
    const text = !what ? '' : t(what === 'office' ? 'gfSecretPress' : what === 'painting' ? 'gfPaintPress' : 'gfStreetPress', { key: useKey() })
    this._pressed = !!what
    if (text === this._text) return
    this._text = text
    if (text) showPill('gfpress', text)
    else hidePill('gfpress')
  }

  update(dt, on) {
    super.update(dt, on)
    const F = this.F
    const st = F.cur
    const live = on && !!st && !F.over
    this.gems.update(on ? dt : 0)
    this.helmet.update(dt)
    this._pills()
    // Old Pick: blue all over, taps his pick now and then.
    if (this.pick.mats.length && !this.pick.blue) {
      this.pick.blue = true
      for (const m of this.pick.mats) {
        m.color?.set(0x9fe6ff)
        m.emissive?.set(0x123a4a)
      }
    }
    if (st && stepNo(st) === TAP_NO && live && Math.floor(this._t / 1.4) !== this._tap) {
      this._tap = Math.floor(this._t / 1.4)
      play('clank', F.s._panTo?.(PICK_AT[0], PICK_AT[1]) ?? 0)
    }
    this.lamps.forEach((o, i) => {
      const warming = this.warm === i
      const want = this.lit[i] ? 1 : warming ? this.fill * 0.3 : 0
      o.k += (want - o.k) * Math.min(1, dt * 3)
      const beat = 1 + Math.sin(this._t * 5 + i) * 0.03
      o.pool.material.opacity = o.k * 0.55 * beat
      o.halo.material.opacity = (this.lit[i] ? 0.85 : o.k) * beat * (o.k > 0.01 ? 1 : 0)
      const mark = !this.lit[i] && st?.do === 'lamps' && st.ids.includes(i)
      o.ring.visible = mark && !F.over
      o.ring.scale.setScalar(NEAR_R * F.B * (warming ? 1 - this.fill * 0.75 : 1))
    })
    const starry = this.lamps[BIG].k
    this.stars.visible = starry > 0.02
    this.stars.material.opacity = starry * (0.75 + 0.25 * Math.sin(this._t * 1.7))
    const c = this.painting.material.color
    if (this.shown && c.r < 1) c.setScalar(Math.min(1, c.r + dt * 0.4))
    this._glowK += (this.lightAt(F.s.bodyPos()) - this._glowK) * Math.min(1, dt * 2)
    this.fogColor.copy(DARK).lerp(WARM, Math.max(this._glowK * 0.55, starry * 0.5))
    if (live) this._healStep(dt)
    const shown = this.bar ? Math.round(this.fill * 100) : -1
    if (shown !== this._shownBar) {
      this._shownBar = shown
      F._renderBar()
    }
    if (!live || this.mirror) return
    this._keepOut(dt)
    if (st.do === 'lamps') this._warmStep(dt)
    if (st.do === 'kill' || st.do === 'lamps') this._feedAmmo()
  }

  fogFar() {
    if (this.lit[BIG]) return 62
    return 21 + this._glowK * 13
  }

  dark() {
    if (this.lit[BIG]) return 0.08
    return 0.8 - this._glowK * 0.45
  }

  // (The town's safe now: no more jumping out at people.)
  get noScares() {
    return this.lit[BIG] || this._glowK > 0.5
  }

  guideTarget(st, p) {
    const to = ([x, z]) => ({ x, y: Y + 1, z })
    if (st.do === 'office') return to(OFFICE_IN)
    if (st.do === 'painting') return to(PAINT_AT)
    if (st.do !== 'lamps') return null
    if (this.warm >= 0) return to(spot(this.warm))
    // (The nearest; halfway between two, always the same one.)
    const left = this._left(st).map((i, n) => [...spot(i), n * 5])
    left.sort((a, b) => Math.hypot(a[0] - p.x, a[1] - p.z) + a[2] - Math.hypot(b[0] - p.x, b[1] - p.z) - b[2])
    return left.length ? to(left[0]) : null
  }

  // Along the streets, not through the houses.
  route(st, p) {
    const goal = st.do === 'goto' ? { x: st.at[0], z: st.at[1] } : this.guideTarget(st, p)
    if (!goal) return null
    const way = (x, dz) => ({ x, y: Y + 1, z: S + dz })
    const dzP = p.z - S
    const dzG = goal.z - S
    const arm = (x, dz) => (Math.abs(dz) <= 12.5 || x > 60 ? null : x < -20 ? ALLEY_X + 0.5 : 4.5)
    const from = arm(p.x, dzP)
    const into = arm(goal.x, dzG)
    // (The pay office: through its door from the square.)
    if (st.do === 'office') {
      if (dzP < -13 && p.x < -2 && p.x > -11) return null
      if (from !== null && (from !== 4.5 || dzP > 0)) return way(from, Math.sign(dzP) * 8)
      if (dzP < -13) return way(4.5, -10.5)
      return Math.hypot(p.x - OFFICE_DOOR[0], p.z - OFFICE_DOOR[1]) > 1.6 ? { x: OFFICE_DOOR[0], y: Y + 1, z: OFFICE_DOOR[1] } : null
    }
    if (from !== null && from === into && Math.sign(dzP) === Math.sign(dzG)) return null
    if (from !== null) return way(from, Math.sign(dzP) * (from > 0 ? 8 : 0))
    if (into !== null) {
      if (Math.abs(p.x - into) > 2.2) return Math.abs(dzP) > 4 && Math.abs(p.x - 4) > 13 ? way(p.x, 0) : way(into, into > 0 ? Math.sign(dzG) * 8 : 0)
      return null
    }
    // The hall's hole is in its south wall.
    if (goal.z === WAY_OUT[1] && p.x > 62 && dzP < 8 && Math.abs(p.x - 73.5) > 1.5) return way(73.5, 4.5)
    // Round the big lantern's foot.
    if ((p.x - 4.5) * (goal.x - 4.5) < 0 && Math.abs(goal.x - 4.5) > 6 && Math.abs(dzP) < 3 && Math.abs(p.x - 4.5) < 9 && Math.abs(p.x - 4.5) > 1.5) return way(4.5, 4.5)
    return null
  }

  dispose() {
    hidePill('gfpress')
    this.helmet.dispose()
    this._glowMap.dispose()
    this._paintMap.dispose()
    super.dispose()
  }
}
