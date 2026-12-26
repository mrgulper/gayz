// You Are the Horde (2026-12-25, big idea; the owner's answers: take the city
// street by street with a last fight, camera behind and above, and when you
// fall you jump into another zombie of your horde). Owned by BuildSurvival
// (`s.horde`), only in the horde mode, alone, from the homepage, on Map 1.
//
// - You're one zombie, no gun. Click = Bite (a little lunge). Whoever is
//   bitten falls over and gets up as a zombie of yours, in the same clothes.
// - Your horde walks behind you and goes for people close by on its own. The
//   Howl (right click, the Class Power key, or the phone's star button)
//   sends all of it forward, faster, for a few seconds.
// - The city's ten streets are Take Back the City's (STREETS, streetAt). Each
//   holds some people and guards (TOUGH), more the more streets are yours (LEVEL). Turn them all and it's yours. Its
//   guards come once the alarm goes (ALARM of its people turned); in tougher
//   streets some already stand there.
// - Guards shoot you and your horde. Out of health, you jump into another of
//   your zombies (jump); with none left the game is over.
// - All ten: the General comes with his guards (the last fight, _boss*).
//
// Nobody here is in s.zombies: they're plain things of our own, drawn by
// HordeCrowd.js, so waves, loot, guns, pets and the Zombie Book never see
// them. Meshes only, never a light. Kept: only records, in HORDE_KEY.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { Crowd, LOOKS, GUARD, GENERAL, LEADER, paintSkin } from './HordeCrowd.js'
import { STREETS, streetAt } from './TakeBack.js'
import { nameTag } from './BuildCamp.js'
import { disposeGroup } from './NpcPeople.js'
import { beamMaterial } from './LootFx.js'
import { showPill, hidePill } from './PlayPills.js'
import { getKeyFor, keyLabel } from './Keybinds.js'
import { makeHat, disposeHat } from './FunnyZombies.js'
import { GRAVITY, JUMP, cellKey } from './BuildSurvival.js'
import { inView } from './SurvivalZombies.js'

export const HORDE_KEY = 'gayz-horde'

// Set with a robot that plays whole games: it won six out of six in 4 to 5
// minutes, lost 0 to 4 bodies and had 48 to 101 zombies when the General came.
// A step harder (13/10, 17/15) it loses half of them: change these with a robot.
export const CAP = 100 // zombies behind you (the speed test: 100 is fine)
export const CAP_TOUCH = 60
export const TOUGH = {
  1: { people: 9, guards: 4, hp: 5, out: 3, dmg: 1 },
  2: { people: 12, guards: 9, hp: 12, out: 6, dmg: 1 },
  3: { people: 16, guards: 14, hp: 16, out: 8, dmg: 2 },
} // (hp: a guard's; out: that many of them on the street at once; dmg: to a zombie of yours)
// How tough the next street is, by how many are yours: whichever way you go,
// the first three are easy (by place, new players died in the far west).
export const LEVEL = [1, 1, 1, 2, 2, 2, 2, 3, 3, 3]
export const ALARM = 0.35 // of a street's people turned: its guards come
export const PEOPLE_OUT = 10 // of a street's people on the street at once
export const BITE_R = 2.7
export const BITE_CD = 0.5
export const BITE_DMG = 2
export const HOWL_S = 6
export const HOWL_CD = 10
export const TURN_S = 1.5 // from bitten to one of yours
export const SHOT_DMG = 13 // to you
export const SHOT_GAP = 1.2
export const SHOT_R = 17
export const SAFE_S = 1.6 // after jumping into another zombie
export const BOSS = { hp: 1700, guardHp: 11, guardDmg: 1, first: 6, more: 3 } // (first, more: his guards when he comes, and each time he calls)
export const FINAL_WAIT = 7
export const STREET_COINS = 15
export const WIN_COINS = 100
export const WIN_GEMS = 10 // the first time only
const MEMBER_HP = 2
const HEAL = 5 // a second, a while after a hit
const EAT_HEAL = 8 // for your own bites
const HUNT_R = 8 // your horde goes for people this close by itself
const HUNT_HOWL = 24
export const MY_SPEED = 1.2 // x a player's: you catch people without the sprint key
const RUN = 4.3 // people
const TIRED = 2.8
const SCARED_R = 12
const FAR_AWAY = 46 // people and guards of a street you've left
const LOST_R = 34 // a zombie of yours this far back catches up out of sight
const LONELY_S = 25
const SWEEP_R = 13
const SWEEP_HALF = 0.55 // half its angle
const SWEEP_WARN = 1.4
// Keys for things a zombie hasn't got (their phone buttons are hidden in play-pause.css).
const NOT_MINE = ['reload', 'dropItem', 'shop', 'drone', 'bandage', 'nightVision', 'translator']
const RED = 0xff3b30
const GREEN = 0x6dff8a
const BY_ID = Object.fromEntries(STREETS.map((q) => [q.id, q]))

const sfx = (id, pan = 0) => { try { audioEngine.playSpecial?.(id, undefined, pan) } catch { /* no audio */ } }
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const turnTo = (from, to, k) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k
const pick = (list) => list[Math.floor(Math.random() * list.length)]

// The records, cleaned: whole numbers only.
export function loadRecords(raw = localStorage.getItem(HORDE_KEY)) {
  let v = null
  try { v = JSON.parse(raw || 'null') } catch { /* broken: none yet */ }
  const n = (x) => (Number.isFinite(x) && x > 0 ? Math.floor(x) : 0)
  return { best: n(v?.best), mostStreets: Math.min(STREETS.length, n(v?.mostStreets)), mostWins: n(v?.mostWins) }
}

export class HordeMode {
  // For tests (the page can't import a module by path on the built site).
  static STREETS = STREETS
  static TOUGH = TOUGH
  static BOSS = BOSS

  constructor(survival) {
    this.s = survival
    this.ready = false
    this.list = [] // my zombies
    this.folk = [] // people, guards and the General: { kind, street, hp, ... }
    this.turning = []
    this.own = new Set()
    this.streets = new Map(STREETS.map((q) => [q.id, this._fresh()]))
    this.cur = null
    this.boss = null
    this.finalIn = 0
    this.over = false
    this.bitten = 0
    this.most = 1
    this.howlLeft = 0
    this.howlCool = 0
    this.rec = loadRecords()
    this._n = 0
    this._warm = 0
    this._t = 0 // game seconds (stands still while the game is paused)
    this._biteAt = -9
    this._hurtAt = -9
    this._safeUntil = 0
    this._hint = 26
    this._grid = new Map()
    this._shots = []
    this.beams = new Map()
    this._oldView = survival.bm.tryMode.view || 0
    this.mySkin = paintSkin(LEADER, true)
    document.body.classList.add('horde-on')
  }

  get B() {
    return this.s.B
  }

  get cap() {
    return this.s.bm.touch?.enabled ? CAP_TOUCH : CAP
  }

  // Everyone in the horde, you too.
  get size() {
    return this.list.length + 1
  }

  // A street's numbers.
  _k(id) {
    return TOUGH[this.streets.get(id).tough]
  }

  name(id) {
    return t(`tbStreet_${id}`)
  }

  _fresh(tough = 1) {
    const k = TOUGH[tough]
    return { tough, people: k.people, guards: k.guards, total: k.people + k.guards, alarm: false, met: false, cells: null }
  }

  // --- setting up ---

  _begin() {
    this.ready = true
    const s = this.s
    const { scene } = s.bm
    const B = this.B
    const lead = this.cap + 24
    this.crowds = {
      people: LOOKS.map((k) => new Crowd(scene, B, paintSkin(k), 24, 'person')),
      zombies: [...LOOKS, GUARD].map((k) => new Crowd(scene, B, paintSkin(k, true), lead, 'zombie')),
      guard: new Crowd(scene, B, paintSkin(GUARD), 24, 'guard'),
      boss: new Crowd(scene, B, paintSkin(GENERAL), 1, 'guard'),
      bossZombie: new Crowd(scene, B, paintSkin(GENERAL, true), 1, 'zombie'),
    }
    for (const q of STREETS) this._makeBeam(q)
    // The guards' shots: thin yellow streaks.
    this.tracers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05 * B, 0.05 * B, 1), new THREE.MeshBasicMaterial({ color: 0xffe27a }), 32)
    this.tracers.count = 0
    this.tracers.frustumCulled = false
    scene.add(this.tracers)
    // Where I am in the crowd.
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.62 * B, 0.78 * B, 28), new THREE.MeshBasicMaterial({ color: 0xb98cff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }))
    this.ring.rotation.x = -Math.PI / 2
    scene.add(this.ring)
    s.bm.tryMode.speedMult = (s.cfg.moveMult || 1) * MY_SPEED
    this._start()
    s._message(t('hdIntro'), 5)
    s._message(t('hdIntroHow'), 7, () => this.bitten > 0)
    s._renderHud()
  }

  // Out on Camp Road straight away, looking along it: people to bite, no
  // wandering out of the camp first.
  _start() {
    const s = this.s
    const q = STREETS[0]
    const far = ([x, , z]) => Math.hypot(x - q.x, z - q.z)
    const cells = this._cells(q.id).filter((c) => s._flow.get(cellKey(...c)) !== undefined).sort((a, b) => far(a) - far(b))
    const c = cells.find((k) => far(k) > 2)
    if (!c) return
    const tm = s.bm.tryMode
    tm.pos.set(c[0] + 0.5, c[1] + 0.01, c[2] + 0.5)
    tm.vel.set(0, 0, 0)
    // The way with the most street in front.
    let best = 0
    let most = -1
    for (let i = 0; i < 16; i++) {
      const yaw = (i / 16) * Math.PI * 2
      const n = cells.filter(([x, , z]) => {
        const d = Math.hypot(x - c[0], z - c[2])
        return d > 3 && d < 24 && (-(x - c[0]) * Math.sin(yaw) - (z - c[2]) * Math.cos(yaw)) / d > 0.92
      }).length
      if (n > most) {
        most = n
        best = yaw
      }
    }
    s.bm._yaw = best
    s.bm._pitch = 0
  }

  _makeBeam(q) {
    const s = this.s
    const B = this.B
    let y = 0
    while (y < 6 && s.bm.getBlockAt(q.x, y, q.z)) y++
    const g = new THREE.Group()
    g.position.set((q.x + 0.5) * B, y * B, (q.z + 0.5) * B)
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.4 * B, 0.4 * B, 46 * B, 10, 1, true), beamMaterial())
    beam.material.side = THREE.DoubleSide
    beam.material.color.setHex(RED)
    beam.position.y = 23 * B
    g.add(beam)
    const tag = nameTag(this.name(q.id), B)
    tag.position.y = 4 * B
    g.add(tag)
    s.bm.scene.add(g)
    this.beams.set(q.id, { g, y })
  }

  _dropBeam(id) {
    const b = this.beams.get(id)
    if (!b) return
    disposeGroup(b.g)
    this.beams.delete(id)
  }

  // A street's open ground: every cell you can stand in under the sky.
  _cells(id) {
    const st = this.streets.get(id)
    if (st.cells) return st.cells
    const s = this.s
    const q = BY_ID[id]
    const out = []
    for (let x = q.x - 26; x <= q.x + 26; x++) {
      for (let z = q.z - 26; z <= q.z + 26; z++) {
        if (streetAt(x, z) !== id) continue
        for (let y = 0; y <= 2; y++) {
          if (!s._standable(x, y, z)) continue
          if (s._skyAbove(x, y + 1, z)) out.push([x, y, z])
          break
        }
      }
    }
    st.cells = out
    return out
  }

  // A spot in a street that can be walked to from here, min..max blocks from
  // me, out of my sight if one turns up. -> { x, y, z } or null.
  _spot(id, min, max) {
    const s = this.s
    const me = s.bodyPos()
    const cells = this._cells(id)
    let seen = null
    for (let i = 0; i < 40 && cells.length; i++) {
      const [x, y, z] = pick(cells)
      const d = Math.hypot(x + 0.5 - me.x, z + 0.5 - me.z)
      if (d < min || d > max || s._flow.get(cellKey(x, y, z)) === undefined) continue
      const at = { x: x + 0.5, y, z: z + 0.5 }
      if (!inView(s, at.x, at.y, at.z)) return at
      if (!seen) seen = at
    }
    return seen
  }

  _body(kind, at, extra = {}) {
    return { kind, n: ++this._n, x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0, onGround: true, yaw: Math.random() * 6.28, walk: Math.random() * 6, speed: 0, flash: 0, think: Math.random() * 0.4, dodge: 0, side: Math.random() < 0.5 ? 1 : -1, stuck: 0, ...extra }
  }

  _addPerson(id) {
    const at = this._spot(id, 9, 34)
    if (!at) return null
    const p = this._body('person', at, { street: id, hp: 1, look: Math.floor(Math.random() * LOOKS.length), scared: false, puff: 5 + Math.random() * 3 })
    this.folk.push(p)
    return p
  }

  _addGuard(id, min = 14, max = 30) {
    const at = this._spot(id, min, max)
    if (!at) return null
    const g = this._body('guard', at, { street: id, hp: this._k(id).hp, gap: 1 + Math.random() * SHOT_GAP })
    this.folk.push(g)
    return g
  }

  _addZombie(at, look) {
    if (this.list.length >= this.cap) return null
    const z = this._body('zombie', at, { look, hp: MEMBER_HP, atk: 0, chomp: 0, tgt: null })
    this.list.push(z)
    this.most = Math.max(this.most, this.size)
    return z
  }

  // --- what I do ---

  _can() {
    const s = this.s
    return this.ready && !this.over && !s.dead && !s.spectating && !s._picking
  }

  // The fire button (SurvivalGuns.tryFire). Always ours: there's no gun.
  bite() {
    if (!this._can() || this._t - this._biteAt < BITE_CD) return false
    this._biteAt = this._t
    const s = this.s
    const tm = s.bm.tryMode
    const me = s.bodyPos()
    const fx = -Math.sin(s.bm._yaw)
    const fz = -Math.cos(s.bm._yaw)
    tm.vel.x += fx * 5
    tm.vel.z += fz * 5
    const near = this.folk
      .map((f) => ({ f, d: flat(f, me) - (f.kind === 'boss' ? 0.8 : 0) }))
      .filter(({ f, d }) => d < BITE_R && Math.abs(f.y - me.y) < 2.2 && (d < 1.1 || ((f.x - me.x) * fx + (f.z - me.z) * fz) / Math.max(0.01, flat(f, me)) > 0.15))
      .sort((a, b) => a.d - b.d)
      .slice(0, 2)
    for (const { f } of near) this.hurt(f, BITE_DMG, true)
    if (near.length) audioEngine.playZombieAttack?.(1)
    else audioEngine.playMelee?.()
    return near.length > 0
  }

  // Right click, the Class Power key, or the phone's star button.
  howl() {
    if (!this._can()) return false
    const s = this.s
    if (this.howlCool > 0) {
      s._message(t('hdHowlWait', { n: Math.ceil(this.howlCool) }), 1.5)
      return false
    }
    this.howlLeft = HOWL_S
    this.howlCool = HOWL_CD
    this._howlYaw = s.bm._yaw
    for (const z of this.list) z.think = 0
    audioEngine.playZombieScream?.(0)
    s._shake?.(5)
    return true
  }

  // A key that does nothing here (BuildSurvival.onKeyDown).
  ignores(code) {
    return code !== getKeyFor('classPower') && NOT_MINE.some((k) => getKeyFor(k) === code)
  }

  // The howl's wait left, 0-1 (the phone button's ring).
  howlShare() {
    return this.howlCool / HOWL_CD
  }

  // My arms: out in front, snapping shut on a bite (BuildTryMode._updateBody).
  poseMe(lp, swing) {
    const k = 1 - Math.min(1, (this._t - this._biteAt) / 0.3)
    const chomp = Math.sin(k * Math.PI) * 0.8
    lp.armR.rotation.set(-Math.PI / 2 - chomp + swing * 0.25, 0, 0)
    lp.armL.rotation.set(-Math.PI / 2 - chomp - swing * 0.25, 0, 0)
  }

  // My crown, so I can find myself.
  dress(char) {
    if (this._crown) disposeHat(this._crown)
    this._crown = makeHat('crown')
    char.add(this._crown)
  }

  // I'm out of health (SurvivalDeath): into the nearest zombie of mine.
  // -> true if there was one.
  jump() {
    if (!this.ready || this.over) return false
    const s = this.s
    const tm = s.bm.tryMode
    let best = null
    for (const z of this.list) if (!best || flat(z, tm.pos) < flat(best, tm.pos)) best = z
    if (!best) return false
    this._poof(tm.pos.x, tm.pos.y, tm.pos.z)
    this.list.splice(this.list.indexOf(best), 1)
    tm.pos.set(best.x, best.y + 0.01, best.z)
    tm.vel.set(0, 0, 0)
    s.health = s.maxHealth
    this._safeUntil = this._t + SAFE_S
    sfx('pop')
    s._message(t('hdJump', { n: this.size }), 3)
    s._renderHud()
    return true
  }

  // --- biting ---

  hurt(f, n, mine = false) {
    if (!(f.hp > 0)) return
    f.hp -= n
    f.flash = 0.16
    if (f.hp <= 0) this._turn(f, mine)
  }

  _turn(f, mine = false) {
    const s = this.s
    this.folk.splice(this.folk.indexOf(f), 1)
    f.turn = 0
    f.tip = 0
    f.speed = 0
    this.turning.push(f)
    this.bitten++
    this._lastBite = this._t
    if (mine) s.health = Math.min(s.maxHealth, s.health + EAT_HEAL)
    if (flat(f, s.bodyPos()) < 24) sfx('pop', s._panTo?.(f.x, f.z) || 0)
    const st = this.streets.get(f.street)
    if (f.kind === 'boss') this._bossDown(f)
    else if (st && !this.own.has(f.street)) {
      if (f.kind === 'guard') st.guards = Math.max(0, st.guards - 1)
      else st.people = Math.max(0, st.people - 1)
      if (!st.alarm && st.guards > 0 && st.people <= this._k(f.street).people * (1 - ALARM)) this._alarm(f.street)
      if (st.people + st.guards <= 0) this._winStreet(f.street, f)
    }
    s._renderHud()
  }

  // Over backwards, a green puff, and up again as one of mine.
  _stepTurning(dt) {
    for (const f of [...this.turning]) {
      const before = f.turn
      f.turn += dt / TURN_S
      f.tip = f.turn < 0.35 ? f.turn / 0.35 : f.turn < 0.6 ? 1 : Math.max(0, 1 - (f.turn - 0.6) / 0.4)
      f.flash = 0
      if (before < 0.55 && f.turn >= 0.55) this._poof(f.x, f.y, f.z)
      if (f.turn < 1) continue
      if (f.kind === 'boss') {
        f.tip = 0
        continue
      }
      this.turning.splice(this.turning.indexOf(f), 1)
      const z = this._addZombie(f, f.kind === 'guard' ? LOOKS.length : f.look)
      if (z) z.yaw = f.yaw
      else if (!this._fullSaid) {
        this._fullSaid = true
        this.s._message(t('hdFull', { n: this.size }), 4)
      }
      this.s._renderHud()
    }
  }

  _poof(x, y, z) {
    const fx = this.s._fx
    try {
      for (let i = 0; i < 3; i++) fx?.slime?.(x + (Math.random() - 0.5) * 0.6, y + 0.5 + i * 0.5, z + (Math.random() - 0.5) * 0.6)
    } catch { /* no effects */ }
  }

  // --- the streets ---

  _alarm(id) {
    const st = this.streets.get(id)
    st.alarm = true
    this.s._message(t('hdAlarm', { name: this.name(id) }), 4)
    sfx('bell')
  }

  _stepStreets(dt) {
    const s = this.s
    const me = s.bodyPos()
    const here = s._placeOf(me) === 'home' ? streetAt(me.x, me.z) : null
    this.here = here
    if (this.boss || this.finalIn > 0) return
    if (here && !this.own.has(here) && here !== this.cur) {
      this.cur = here
      this._cameAt = this._t
      const st = this.streets.get(here)
      if (!st.met) {
        // (Its numbers are set now, its open ground may be looked up already.)
        Object.assign(st, this._fresh(LEVEL[Math.min(this.own.size, LEVEL.length - 1)]), { met: true, cells: st.cells })
        s._message(t('hdStreet', { name: this.name(here), n: st.people, g: st.guards }), 4)
      }
    }
    // Whoever's far behind goes back in the count (they're met again there).
    for (const f of [...this.folk]) if (f.street !== this.cur && flat(f, me) > FAR_AWAY) this.folk.splice(this.folk.indexOf(f), 1)
    this._fillIn = (this._fillIn || 0) - dt
    if (this._fillIn > 0 || !this.cur || this.own.has(this.cur)) return
    this._fillIn = 0.35
    const st = this.streets.get(this.cur)
    const out = this.folk.filter((f) => f.street === this.cur)
    // The last few who ran far away turn up closer again.
    for (const f of out) if (flat(f, me) > FAR_AWAY) this.folk.splice(this.folk.indexOf(f), 1)
    // Nobody bitten for a good while: whoever is out of sight, or up where I
    // can't get at them, turns up somewhere better.
    if (this._t - Math.max(this._lastBite || 0, this._cameAt || 0) > LONELY_S) {
      this._lastBite = this._t
      for (const f of out) if (Math.abs(f.y - me.y) > 2 || !inView(s, f.x, f.y, f.z)) this.folk = this.folk.filter((o) => o !== f)
    }
    const people = this.folk.filter((f) => f.street === this.cur && f.kind === 'person').length
    if (people < Math.min(PEOPLE_OUT, st.people)) this._addPerson(this.cur)
    const posted = st.alarm || st.people <= 0 ? st.guards : st.tough > 1 ? Math.min(st.guards, Math.floor(this._k(this.cur).guards / 3)) : 0
    const guards = this.folk.filter((f) => f.street === this.cur && f.kind === 'guard').length
    if (guards < Math.min(posted, this._k(this.cur).out)) this._addGuard(this.cur)
  }

  _winStreet(id, at) {
    const s = this.s
    this.own.add(id)
    this.cur = null
    this._dropBeam(id)
    s.health = s.maxHealth
    s.lootFx?.moment(4, GREEN, t('hdWon', { name: this.name(id) }), [at.x, at.y + 1.5, at.z])
    s._earn(STREET_COINS * this.streets.get(id).tough, 'quests')
    s._bonusXp = (s._bonusXp || 0) + 25
    sfx('firework')
    this._record()
    if (this.own.size >= STREETS.length) {
      this.finalIn = FINAL_WAIT
      s._message(t('hdAllStreets'), 6)
    } else s._message(t('hdWonMsg', { n: this.own.size, m: STREETS.length }), 4)
    s._renderHud()
  }

  _record(won = false) {
    const r = this.rec
    this.newBest = this.newBest || this.most > r.best
    r.best = Math.max(r.best, this.most)
    r.mostStreets = Math.max(r.mostStreets, this.own.size)
    if (won) r.mostWins++
    try { localStorage.setItem(HORDE_KEY, JSON.stringify(r)) } catch { /* storage full */ }
  }

  // --- the General ---

  // The street with the most room that isn't on top of me.
  _arena() {
    const me = this.s.bodyPos()
    let best = null
    let most = -1
    for (const q of STREETS) {
      const d = Math.hypot(q.x - me.x, q.z - me.z)
      if (d > 60) continue
      const n = this._cells(q.id).filter(([x, , z]) => Math.hypot(x - q.x, z - q.z) < 9).length - Math.max(0, d - 25) * 2
      if (n > most) {
        most = n
        best = q
      }
    }
    return best || STREETS[1]
  }

  _bossComes() {
    const s = this.s
    const q = this._arena()
    this.final = q
    const cells = this._cells(q.id).slice().sort((a, b) => Math.hypot(a[0] - q.x, a[2] - q.z) - Math.hypot(b[0] - q.x, b[2] - q.z))
    const me = s.bodyPos()
    const c = cells.find((k) => Math.hypot(k[0] - me.x, k[2] - me.z) > 10) || cells[0] || [q.x + 1, 0, q.z]
    this.boss = this._body('boss', { x: c[0] + 0.5, y: c[1], z: c[2] + 0.5 }, { street: '', hp: BOSS.hp, scale: 1.7, sweepIn: 4, sweep: 0, slamIn: 6, callIn: 15 })
    this.folk.push(this.boss)
    this._escort(BOSS.first)
    this._makeBeam(q)
    s._message(t('hdBoss', { name: this.name(q.id) }), 6)
    sfx('bell')
    s._renderHud()
  }

  _escort(n) {
    const out = this.folk.filter((f) => f.kind === 'guard').length
    for (let i = 0; i < n && out + i < 8; i++) {
      const g = this._addGuard(this.final.id, 7, 40)
      if (g) {
        g.street = ''
        g.hp = BOSS.guardHp
      }
    }
  }

  // Three tricks: a hail of bullets over a red patch you can see coming, a
  // stamp that throws back whoever hangs on to him, and more guards.
  _stepBoss(b, dt) {
    const s = this.s
    const me = s.bodyPos()
    b.slamIn -= dt
    b.callIn -= dt
    if (b.callIn <= 0) {
      b.callIn = 18
      this._escort(BOSS.more)
      s._message(t('hdBossCall'), 3)
    }
    const all = [...this.list, me]
    const close = all.filter((z) => flat(z, b) < 3).length
    if (b.slamIn <= 0 && close >= 5) {
      b.slamIn = 8
      for (const z of all) {
        const d = flat(z, b)
        if (d > 5) continue
        const k = (9 * (1.4 - d / 5)) / Math.max(0.3, d)
        const v = z === me ? s.bm.tryMode.vel : z
        if (z === me) {
          v.x += (z.x - b.x) * k
          v.z += (z.z - b.z) * k
        } else {
          z.vx = (z.x - b.x) * k
          z.vz = (z.z - b.z) * k
          z.vy = 5
          z.onGround = false
          z.thrown = 0.7
        }
      }
      s._shake?.(9)
      sfx('thud')
    }
    if (b.sweep > 0) {
      b.sweep -= dt
      if (this.patch) this.patch.material.opacity = 0.25 + 0.25 * Math.abs(Math.sin(b.sweep * 9))
      if (b.sweep <= 0) this._fireSweep(b)
      return true
    }
    b.sweepIn -= dt
    if (b.sweepIn <= 0 && all.some((z) => flat(z, b) < SWEEP_R)) {
      // Where most of us are.
      let best = b.yaw
      let most = 0
      for (let i = 0; i < 12; i++) {
        const yaw = (i / 12) * Math.PI * 2
        const n = all.filter((z) => this._inSweep(b, yaw, z)).length
        if (n > most) {
          most = n
          best = yaw
        }
      }
      b.yaw = best
      b.sweep = SWEEP_WARN
      b.sweepIn = 6.5
      this._showPatch(b)
    }
    return false
  }

  _inSweep(b, yaw, z) {
    const d = flat(z, b)
    if (d > SWEEP_R || d < 0.01 || Math.abs(z.y - b.y) > 3) return false
    return ((z.x - b.x) * Math.sin(yaw) + (z.z - b.z) * Math.cos(yaw)) / d > Math.cos(SWEEP_HALF)
  }

  _showPatch(b) {
    const B = this.B
    if (!this.patch) {
      this.patch = new THREE.Mesh(new THREE.CircleGeometry(SWEEP_R * B, 24, Math.PI / 2 - SWEEP_HALF, SWEEP_HALF * 2), new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }))
      this.patch.rotation.order = 'YXZ'
      this.s.bm.scene.add(this.patch)
    }
    this.patch.position.set(b.x * B, (b.y + 0.08) * B, b.z * B)
    // (Flat on the ground, its middle along +z.)
    this.patch.rotation.set(Math.PI / 2, b.yaw, 0)
    this.patch.visible = true
  }

  _fireSweep(b) {
    if (this.patch) this.patch.visible = false
    audioEngine.playShot?.('minigun')
    for (let i = 0; i < 9; i++) {
      const a = b.yaw + (i / 8 - 0.5) * 2 * SWEEP_HALF
      this._tracer(b, { x: b.x + Math.sin(a) * SWEEP_R, y: b.y, z: b.z + Math.cos(a) * SWEEP_R }, 2.1)
    }
    for (const z of [...this.list]) if (this._inSweep(b, b.yaw, z)) this._hitZombie(z, 2)
    if (this._inSweep(b, b.yaw, this.s.bodyPos())) this._hitMe(34, b)
  }

  _bossDown(b) {
    const s = this.s
    this.over = true
    this.boss = null
    if (this.patch) this.patch.visible = false
    this._dropBeam(this.final.id)
    s.lootFx?.moment(5, 0xffc531, t('hdWinTitle'), [b.x, b.y + 2.5, b.z])
    s._earn(WIN_COINS, 'quests')
    s._bonusXp = (s._bonusXp || 0) + 150
    if (!this.rec.mostWins && s.zloot) s.zloot.gems = (s.zloot.gems || 0) + WIN_GEMS
    this._record(true)
    // His guards give up.
    for (const f of [...this.folk]) this._turn(f)
    s._message(t('hdBossJoins'), 5)
    this._endIn = 5
  }

  // --- moving ---

  // Shoved apart where they stand too close: looked up by cell, not everyone
  // against everyone.
  _fillGrid() {
    this._grid.clear()
    for (const e of this.list) this._put(e)
    for (const e of this.folk) this._put(e)
  }

  _put(e) {
    const key = Math.floor(e.x) * 4096 + Math.floor(e.z)
    const c = this._grid.get(key)
    if (c) c.push(e)
    else this._grid.set(key, [e])
  }

  _spread(e, dt) {
    const cx = Math.floor(e.x)
    const cz = Math.floor(e.z)
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let z = cz - 1; z <= cz + 1; z++) {
        for (const o of this._grid.get(x * 4096 + z) || []) {
          if (o === e) continue
          const dx = e.x - o.x
          const dz = e.z - o.z
          const d = Math.hypot(dx, dz)
          const room = o.kind === 'boss' ? 1.2 : 0.65
          if (d < 0.001 || d > room) continue
          e.vx += (dx / d) * (room - d) * 60 * dt
          e.vz += (dz / d) * (room - d) * 60 * dt
        }
      }
    }
  }

  // One step the way it wants to go (vx, vz blocks a second): walls, half
  // steps, hops up one block, falling.
  _walk(e, wx, wz, dt) {
    const s = this.s
    if (e.thrown > 0) e.thrown -= dt
    else {
      // Round a corner: sideways for a moment.
      if (e.dodge > 0) {
        e.dodge -= dt
        const k = e.side * 0.95
        ;[wx, wz] = [wx * 0.35 - wz * k, wz * 0.35 + wx * k]
      }
      e.vx = THREE.MathUtils.damp(e.vx, wx, 10, dt)
      e.vz = THREE.MathUtils.damp(e.vz, wz, 10, dt)
      this._spread(e, dt)
    }
    e.vy = Math.max(e.vy - GRAVITY * dt, -40)
    let blocked = false
    for (const axis of ['x', 'z']) {
      const n = e[`v${axis}`] * dt
      if (!s._moveZombieAxis(e, axis, n)) continue
      const q = { x: e.x, y: e.y + 0.55, z: e.z }
      q[axis] += n
      if (e.onGround && !s._zombieHits(q.x, q.y, q.z)) {
        e.y += 0.55
        e[axis] = q[axis]
        s._moveZombieAxis(e, 'y', -0.55)
      } else blocked = true
    }
    const want = Math.hypot(wx, wz)
    if (blocked && want > 0.5) {
      e.stuck += dt
      const ax = e.x + (wx / want) * 0.6
      const az = e.z + (wz / want) * 0.6
      if (e.onGround && !s._zombieHits(ax, e.y + 1.05, az) && !s._zombieHits(e.x, e.y + 1.05, e.z)) {
        e.vy = JUMP
        e.onGround = false
      } else if (e.stuck > 0.25 && !(e.dodge > 0)) {
        e.dodge = 0.5
        if (Math.random() < 0.4) e.side = -e.side
      }
    } else e.stuck = Math.max(0, e.stuck - dt)
    const falling = e.vy <= 0
    const hit = s._moveZombieAxis(e, 'y', e.vy * dt)
    e.onGround = hit && falling
    if (hit) e.vy = 0
    e.speed = Math.hypot(e.vx, e.vz)
    e.walk += dt * e.speed * 3.2
    if (e.flash > 0) e.flash -= dt
    if (e.chomp > 0) e.chomp -= dt
  }

  // The way to me round corners: the zombies' own path map (s._flow).
  _path(e) {
    const s = this.s
    const cx = Math.floor(e.x)
    const cz = Math.floor(e.z)
    let cy = Math.floor(e.y + 0.01)
    let here = s._flow.get(cellKey(cx, cy, cz))
    for (let d = 1; d <= 3 && here === undefined; d++) here = s._flow.get(cellKey(cx, --cy, cz))
    if (here === undefined) return null
    let best = here
    let to = null
    for (const [x, y, z] of s._neighbors(cx, cy, cz, this._nb || (this._nb = []))) {
      const d = s._flow.get(cellKey(x, y, z))
      if (d !== undefined && d < best) {
        best = d
        to = { x: x + 0.5, z: z + 0.5 }
      }
    }
    return to
  }

  _stepZombie(z, i, dt, me, back) {
    z.think -= dt
    if (z.think <= 0) {
      z.think = 0.35 + Math.random() * 0.3
      z.tgt = this._prey(z, me)
    }
    z.atk -= dt
    // The General's red patch: two in three run out of it in time.
    const b = this.boss
    if (b?.sweep > 0 && z.n % 3 && this._inSweep(b, b.yaw, z)) {
      const a = Math.atan2(z.x - b.x, z.z - b.z)
      const side = Math.sin(a - b.yaw) >= 0 ? 1 : -1
      this._walk(z, Math.cos(a) * side * 7.5, -Math.sin(a) * side * 7.5, dt)
      z.yaw = turnTo(z.yaw, Math.atan2(z.vx, z.vz), Math.min(1, dt * 12))
      return
    }
    const p = z.tgt?.hp > 0 ? z.tgt : null
    const howling = this.howlLeft > 0
    let speed = howling ? 7.6 : 6.1
    let gx
    let gz
    let near = 0.3
    if (p) {
      const d = flat(z, p)
      const reach = p.kind === 'boss' ? 1.75 : 1.2
      if (d < reach && Math.abs(p.y - z.y) < 1.9) {
        z.yaw = turnTo(z.yaw, Math.atan2(p.x - z.x, p.z - z.z), Math.min(1, dt * 12))
        if (z.atk <= 0) {
          z.atk = 0.8
          z.chomp = 0.3
          this.hurt(p, 1)
        }
        this._walk(z, 0, 0, dt)
        return
      }
      gx = p.x
      gz = p.z
    } else {
      // My place in the crowd behind the leader: a spiral, so it fills up evenly.
      const a = i * 2.39996
      const r = 1.2 + 0.62 * Math.sqrt(i)
      gx = back.x + Math.cos(a) * r
      gz = back.z + Math.sin(a) * r
      const far = flat(z, me)
      if (far > LOST_R || z.y < me.y - 14 || (far > 12 && z.stuck > 3)) {
        this._catchUp(z)
        return
      }
      if (far > 9 || z.stuck > 0.5) {
        const to = this._path(z)
        if (to) {
          gx = to.x
          gz = to.z
          near = 0.05
        }
      }
      speed = Math.min(far > 9 ? 8 : speed, Math.max(1.2, Math.hypot(gx - z.x, gz - z.z) * (near < 0.1 ? 20 : 2.6)))
    }
    const dx = gx - z.x
    const dz = gz - z.z
    const d = Math.hypot(dx, dz)
    if (d < near) this._walk(z, 0, 0, dt)
    else this._walk(z, (dx / d) * speed, (dz / d) * speed, dt)
    if (z.speed > 0.6) z.yaw = turnTo(z.yaw, Math.atan2(z.vx, z.vz), Math.min(1, dt * 12))
  }

  // Who a zombie of mine goes for: close by, or (after a howl) far ahead.
  _prey(z, me) {
    const howling = this.howlLeft > 0
    const fx = -Math.sin(this._howlYaw || 0)
    const fz = -Math.cos(this._howlYaw || 0)
    let best = null
    let score = Infinity
    for (const f of this.folk) {
      const dy = Math.abs(f.y - z.y)
      if (dy > 5) continue
      let d = flat(f, z)
      if (howling) {
        // Ahead of where I looked counts as closer.
        const m = flat(f, me)
        if (m > HUNT_HOWL + 6) continue
        if (((f.x - me.x) * fx + (f.z - me.z) * fz) / Math.max(0.1, m) < 0.3) d += 14
        if (d > HUNT_HOWL + 14) continue
      } else if (d > HUNT_R || flat(f, me) > HUNT_R + 8) continue
      // Not all of them after the same one.
      d += (f.chased || 0) * (f.kind === 'boss' ? 0.15 : 1.2)
      if (d < score) {
        score = d
        best = f
      }
    }
    if (best) best.chased = (best.chased || 0) + 1
    return best
  }

  // Left behind: it comes out from round a corner near me instead.
  _catchUp(z) {
    const s = this.s
    const me = s.bodyPos()
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2
      const r = 8 + Math.random() * 9
      const x = Math.floor(me.x + Math.cos(a) * r)
      const zz = Math.floor(me.z + Math.sin(a) * r)
      for (let y = Math.floor(me.y) + 1; y >= Math.floor(me.y) - 2; y--) {
        if (s._flow.get(cellKey(x, y, zz)) === undefined || !s._standable(x, y, zz)) continue
        if (i < 9 && inView(s, x + 0.5, y, zz + 0.5)) break
        z.x = x + 0.5
        z.y = y
        z.z = zz + 0.5
        z.vx = z.vy = z.vz = 0
        z.stuck = 0
        return
      }
    }
    z.stuck = 0
    z.speed = 0
  }

  // The nearest of us to someone, you included. -> { z, d }
  // (Guards know the crown: you count as closer, `mine` below 1.)
  _nearest(f, me, mine = 1) {
    let z = me
    let d = flat(f, me) * mine
    for (const o of this.list) {
      const k = flat(f, o)
      if (k < d) {
        d = k
        z = o
      }
    }
    return { z, d: z === me ? flat(f, me) : d }
  }

  _stepPerson(p, dt, me) {
    p.think -= dt
    if (p.think <= 0) {
      p.think = 0.3 + Math.random() * 0.15
      const { z, d } = this._nearest(p, me)
      if (d < SCARED_R) {
        if (!p.scared && flat(p, me) < 20 && Math.random() < 0.5) p.shout = 1.2
        p.scared = true
        // Eight ways to run: away from us, open, and never far from their street.
        const q = BY_ID[p.street]
        let best = -Infinity
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + Math.random() * 0.3
          const dx = Math.sin(a)
          const dz = Math.cos(a)
          let open = 0
          for (const r of [1, 2.5, 4]) {
            if (this.s._zombieHits(p.x + dx * r, p.y + 1.02, p.z + dz * r)) break
            open++
          }
          const nx = p.x + dx * 4
          const nz = p.z + dz * 4
          const score = Math.hypot(nx - z.x, nz - z.z) + Math.hypot(nx - me.x, nz - me.z) * 0.4 + open * 2.4 - (streetAt(nx, nz) === p.street ? 0 : 5) - (q ? Math.max(0, Math.hypot(nx - q.x, nz - q.z) - 20) * 1.6 : 0) + Math.random()
          if (score > best) {
            best = score
            p.dx = dx
            p.dz = dz
          }
        }
      } else {
        if (d > SCARED_R + 8) p.scared = false
        if (!p.scared && Math.random() < 0.25) {
          const a = Math.random() * Math.PI * 2
          p.dx = Math.random() < 0.4 ? 0 : Math.sin(a)
          p.dz = p.dx ? Math.cos(a) : 0
        }
      }
    }
    // Nobody can sprint for ever.
    let v = 1.2
    if (p.scared) {
      p.puff -= dt
      if (p.puff < -3) p.puff = 5 + Math.random() * 3
      v = p.puff > 0 ? RUN : TIRED
    }
    this._walk(p, (p.dx || 0) * v, (p.dz || 0) * v, dt)
    if (p.speed > 0.4) p.yaw = turnTo(p.yaw, Math.atan2(p.vx, p.vz), Math.min(1, dt * 10))
  }

  _stepGuard(g, dt, me) {
    g.think -= dt
    if (g.think <= 0) {
      g.think = 0.4 + Math.random() * 0.2
      const { z, d } = this._nearest(g, me, 0.6)
      g.foe = d < 40 ? z : null
      g.sees = d < SHOT_R && this._clear(g, z)
    }
    const foe = g.foe && (g.foe === me || g.foe.hp > 0) ? g.foe : null
    let wx = 0
    let wz = 0
    if (foe) {
      const d = Math.max(0.1, flat(g, foe))
      const dx = (foe.x - g.x) / d
      const dz = (foe.z - g.z) / d
      // Closer if they can't see us, back a little when we're on them.
      const k = !g.sees || d > 12 ? 3.2 : d < 5 ? -2.4 : 0
      wx = dx * k
      wz = dz * k
      g.yaw = turnTo(g.yaw, Math.atan2(dx, dz), Math.min(1, dt * 9))
      g.gap -= dt
      if (g.gap <= 0 && g.sees) {
        g.gap = SHOT_GAP * (0.8 + Math.random() * 0.5)
        this._shoot(g, foe, d)
      }
    }
    this._walk(g, wx, wz, dt)
  }

  _stepGeneral(b, dt, me) {
    if (this._stepBoss(b, dt)) {
      this._walk(b, 0, 0, dt)
      return
    }
    const d = Math.max(0.1, flat(b, me))
    const k = d > 7 ? 2.2 : 0
    const to = d > 12 ? this._path(b) : null
    const gx = to ? to.x : me.x
    const gz = to ? to.z : me.z
    const n = Math.max(0.1, Math.hypot(gx - b.x, gz - b.z))
    b.yaw = turnTo(b.yaw, Math.atan2(me.x - b.x, me.z - b.z), Math.min(1, dt * 3))
    this._walk(b, ((gx - b.x) / n) * k, ((gz - b.z) / n) * k, dt)
  }

  // Nothing solid between two chests.
  _clear(a, b) {
    const n = Math.ceil(flat(a, b) * 2)
    for (let i = 1; i < n; i++) {
      const k = i / n
      if (this.s.bm._cellSolidTop(Math.floor(a.x + (b.x - a.x) * k), Math.floor(a.y + 1.4 + (b.y - a.y) * k), Math.floor(a.z + (b.z - a.z) * k)) > 0.5) return false
    }
    return true
  }

  // --- shots ---

  _shoot(g, foe, d) {
    const s = this.s
    const me = s.bodyPos()
    this._tracer(g, foe)
    const now = performance.now()
    if (flat(g, me) < 30 && now - (this._bangAt || 0) > 130) {
      this._bangAt = now
      audioEngine.playShot?.('pistol', true)
    }
    if (Math.random() < 0.12 + d * 0.025) return // missed
    if (foe === me) this._hitMe(SHOT_DMG, g)
    else this._hitZombie(foe, g.street ? this._k(g.street).dmg : BOSS.guardDmg)
  }

  _tracer(a, b, high = 1.4) {
    this._shots.push({ a: [a.x, a.y + high, a.z], b: [b.x, b.y + 1.2, b.z], left: 0.09 })
    if (this._shots.length > 32) this._shots.shift()
  }

  _drawTracers(dt) {
    const B = this.B
    const o = this._dummy || (this._dummy = new THREE.Object3D())
    this._shots = this._shots.filter((k) => (k.left -= dt) > 0)
    this._shots.forEach((k, i) => {
      const [ax, ay, az] = k.a
      const [bx, by, bz] = k.b
      o.position.set(((ax + bx) / 2) * B, ((ay + by) / 2) * B, ((az + bz) / 2) * B)
      o.lookAt(bx * B, by * B, bz * B)
      o.scale.set(1, 1, Math.hypot(ax - bx, ay - by, az - bz) * B)
      o.updateMatrix()
      this.tracers.setMatrixAt(i, o.matrix)
    })
    this.tracers.count = this._shots.length
    this.tracers.instanceMatrix.needsUpdate = true
  }

  _hitZombie(z, n) {
    z.hp -= n
    z.flash = 0.16
    if (z.hp > 0) return
    const i = this.list.indexOf(z)
    if (i < 0) return
    this.list.splice(i, 1)
    this._poof(z.x, z.y, z.z)
    this.s._renderHud()
  }

  _hitMe(n, from) {
    if (this.over || this._t < this._safeUntil) return
    this._hurtAt = this._t
    this.s._hurtPlayer(n, from, 'guard')
  }

  // --- every frame ---

  update(dt) {
    const s = this.s
    if (!s.active) return
    if (!this.ready) {
      // The path map comes first: people are put where it reaches.
      if (s._picking || s._flow.size < 200) return
      this._begin()
    }
    const tm = s.bm.tryMode
    if (!s.spectating && tm.view !== 1) {
      tm.view = 1
      tm._applyMapMode?.()
    }
    if (s.dead || s.bm.menuOpen) return
    this._t += dt
    // Each street's open ground is looked up one a frame, not all at once later.
    if (this._warm < STREETS.length) this._cells(STREETS[this._warm++].id)
    const me = s.bodyPos()
    this.howlLeft = Math.max(0, this.howlLeft - dt)
    this.howlCool = Math.max(0, this.howlCool - dt)
    this._hint -= dt
    if (!this.over) {
      if (this.finalIn > 0 && (this.finalIn -= dt) <= 0) this._bossComes()
      this._stepStreets(dt)
    } else if (this._endIn > 0 && (this._endIn -= dt) <= 0) {
      s._win()
      return
    }
    this._chaseIn = (this._chaseIn || 0) - dt
    if (this._chaseIn <= 0) {
      this._chaseIn = 0.5
      for (const f of this.folk) f.chased = 0
      for (const z of this.list) if (z.tgt?.hp > 0) z.tgt.chased = (z.tgt.chased || 0) + 1
    }
    this._fillGrid()
    const yaw = s.bm._yaw
    const back = { x: me.x + Math.sin(yaw) * 1.6, z: me.z + Math.cos(yaw) * 1.6 }
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i]) this._stepZombie(this.list[i], i, dt, me, back)
    for (const f of [...this.folk]) {
      if (!(f.hp > 0)) continue
      if (f.kind === 'person') this._stepPerson(f, dt, me)
      else if (f.kind === 'guard') this._stepGuard(f, dt, me)
      else this._stepGeneral(f, dt, me)
      if (f.y < -30) this.folk.splice(this.folk.indexOf(f), 1)
    }
    this._stepTurning(dt)
    if (s.health < s.maxHealth && this._t - this._hurtAt > 4) s.health = Math.min(s.maxHealth, s.health + HEAL * dt)
    this._drawTracers(dt)
    this._bar()
    this._pill()
  }

  // Just before the picture is drawn (BuildSurvival.drawZombies).
  draw() {
    if (!this.ready || !this.crowds) return
    const now = performance.now() / 1000
    const { people, zombies, guard, boss, bossZombie } = this.crowds
    const up = this.turning.filter((f) => f.turn >= 0.55)
    const down = this.turning.filter((f) => f.turn < 0.55)
    people.forEach((c, i) => c.draw([...this.folk, ...down].filter((f) => f.kind === 'person' && f.look === i), now))
    zombies.forEach((c, i) => c.draw([...this.list.filter((z) => z.look === i), ...up.filter((f) => f.kind !== 'boss' && (f.kind === 'guard' ? LOOKS.length : f.look) === i)], now))
    guard.draw([...this.folk, ...down].filter((f) => f.kind === 'guard'), now)
    boss.draw([...this.folk, ...down].filter((f) => f.kind === 'boss'), now)
    bossZombie.draw(up.filter((f) => f.kind === 'boss'), now)
    const me = this.s.bodyPos()
    this.ring.position.set(me.x * this.B, (me.y + 0.05) * this.B, me.z * this.B)
    this.ring.visible = !this.s.dead
  }

  // --- the screen ---

  hudText() {
    return t('hdTopLine', { n: this.size, a: this.own.size, m: STREETS.length })
  }

  _bar() {
    const boss = this.boss
    const st = this.cur && !this.own.has(this.cur) ? this.streets.get(this.cur) : null
    if (!boss && !st) {
      if (this._barEl) this._barEl.style.display = 'none'
      return
    }
    if (!this._barEl) {
      this._barEl = document.createElement('div')
      this._barEl.id = 'swarm-bar' // (Horde Boss has its own #horde-bar.)
      this._barEl.className = 'gf-team-bar'
      this._barEl.innerHTML = '<b></b><i class="escort-track"><span></span></i><em class="escort-left"></em>'
      document.body.appendChild(this._barEl)
    }
    const [name, track, note] = this._barEl.children
    const set = (el, text) => { if (el.textContent !== text) el.textContent = text }
    const left = st ? st.people + st.guards : 0
    const f = boss ? boss.hp / BOSS.hp : 1 - left / st.total
    set(name, boss ? t('hdGeneral') : this.name(this.cur))
    set(note, boss ? `${Math.max(0, Math.ceil(f * 100))}%` : t('hdLeft', { n: left }))
    track.firstChild.style.width = `${(Math.max(0, f) * 100).toFixed(1)}%`
    this._barEl.classList.toggle('low', !!boss)
    this._barEl.style.display = 'flex'
  }

  _pill() {
    const touch = this.s.bm.touch?.enabled
    const k = keyLabel(getKeyFor('classPower'))
    const text = this.howlCool > 0 ? t('hdHowlIn', { n: Math.ceil(this.howlCool) }) : this._hint > 0 && this.bitten < 6 ? t(touch ? 'hdHelpTouch' : 'hdHelp', { k }) : t(touch ? 'hdHowlTouch' : 'hdHowl', { k })
    showPill('horde', text)
  }

  // Dots on the map: people blue, guards orange, my horde green, streets
  // still to take red.
  drawMap(ctx, ox, oz, k, s) {
    if (!this.ready) return
    const dot = (x, z, r, color) => {
      ctx.beginPath()
      ctx.arc((x - ox) * k, (z - oz) * k, r, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
    }
    const small = Math.max(1.4, s / 130)
    for (const q of STREETS) if (this.beams.has(q.id)) dot(q.x + 0.5, q.z + 0.5, small * 2, '#ff3b30')
    for (const z of this.list) dot(z.x, z.z, small, '#6dff8a')
    for (const f of this.folk) dot(f.x, f.z, f.kind === 'boss' ? small * 2.4 : small * 1.4, f.kind === 'person' ? '#7fd0ff' : '#ffb020')
  }

  endText(won) {
    this._record()
    const n = { n: this.most, a: this.own.size, m: STREETS.length, b: this.bitten }
    return { title: t(won ? 'hdWinTitle' : 'hdLostTitle'), text: `${t(won ? 'hdWinText' : 'hdLostText')} ${t('hdEndText', n)} ${this.newBest ? t('hdNewBest') : t('hdBest', { n: this.rec.best })}` }
  }

  dispose() {
    document.body.classList.remove('horde-on')
    const { scene } = this.s.bm
    for (const c of Object.values(this.crowds || {}).flat()) c.dispose()
    this.crowds = null
    for (const id of [...this.beams.keys()]) this._dropBeam(id)
    for (const m of [this.ring, this.patch, this.tracers]) {
      if (!m) continue
      scene.remove(m)
      m.geometry.dispose()
      m.material.dispose()
      m.dispose?.()
    }
    if (this._crown) disposeHat(this._crown)
    this.mySkin.texture.dispose()
    this._barEl?.remove()
    hidePill('horde')
    const tm = this.s.bm.tryMode
    tm._disposeBody?.()
    if (tm.view === 1) tm.view = this._oldView
    this.list = []
    this.folk = []
    this.turning = []
    this.ready = false
  }
}
