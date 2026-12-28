// Horde Boss (2026-11-30, Gaymi picked it from the big-ideas list: "one
// player is the zombie boss and drops zombies, the others survive";
// answers: a party mode, solo = pick a side, top-down view, survive the
// clock). A party mode, servers + bots. Plugs into PartyMode
// (PartyModes.js) as its `ext`.
//
// A walled square of ruined town in the sky (HB_Y) with some cover. One
// player is the Horde Boss: they sit on a throne beside it and look
// straight down at the arena (topView(): the camera is moved every frame
// in draw(); BuildMode skips the hand and third person like for the Scout
// Drone). Looking round (mouse / finger drag) or WASD slides the view;
// fire drops the picked zombie at the middle of the screen (click(): no
// bullet is used). Zombies cost goo, which fills up over time (faster
// near the end): Walker, Runner (fast, weak) and Tank (slow, tough) -
// keys 1 / 2 / 3 or the buttons. Never closer than SAFE_R to a survivor.
// Everyone else survives with their guns. A zombie that reaches a
// survivor knocks them down (PartyMode `out`); standing next to a downed
// friend for REVIVE_S picks them up. Anyone still up when the clock runs
// out: the survivors win. Everyone down first: the Boss wins.
// Who's the Boss: alone (only bots), you pick a side on a card while the
// round gets ready (keys B / V or the buttons). With other players they
// take turns, round by round. A bot Boss drops zombies near survivors.
// Zombies are this file's own meshes (not the game's waves), moved where
// the round runs and sent to the others in the ext snapshot. A guest's
// shot (h + zombie) and a guest Boss's drop (hd + kind_x_z) travel as
// hits. Real blocks for the arena (BuildSurvival `_placed`). Never a light.
// The Boss's homemade zombies (ZombieMaker.js) are extra drops (keys
// 4-9, CUSTOM_COST each): their speed and health from their levels, their
// look from their code (a guest Boss's drop carries it: hd + kind_x_z_code;
// the snapshot's hc gives each one's code). Specials don't count here.
// The snapshot's zombie list (hz) is one string - the server turns lists
// of lists into zeros.
// All the numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { MONSTER_KINDS } from './ZombieKinds.js'
import { loadDesigns, codeOf, fromCode, LEVEL_MULT, BUILDS, MAX_DESIGNS, makeCustomMonster } from './ZombieMaker.js'

export const HB_Y = 195
export const ROUND = 180
export const HALF = 20
export const GOO_START = 25
export const GOO_MAX = 100
const GOO_RATE = [5, 9] // goo a second, at the start and at the end
export const KINDS = [
  { id: 'walker', cost: 10, hp: 70, speed: 3.0, wide: 1 },
  { id: 'runner', cost: 20, hp: 40, speed: 5.4, wide: 0.85 },
  { id: 'tank', cost: 40, hp: 300, speed: 2.2, wide: 1.35 },
]
export const MAX_ZOMBIES = 20
export const CUSTOM_COST = 25
const CODE_PART = '([a-z]{2,12}\\.[0-9a-f]{6}\\.[a-z]{1,12}\\.[ntw]\\.[0-4]{3}\\.[0-4])'
const DROP_RE = new RegExp(`^hd([0-8])_(-?\\d{1,6})_(-?\\d{1,6})(?:_${CODE_PART})?$`)
const DROP_CD = 0.35
export const SAFE_R = 4
const TOUCH_R = 0.8
export const REVIVE_R = 1.8
export const REVIVE_S = 3
const DROP_H = 7 // zombies fall in from this high
const GRAVITY = 28
const JUMP = 8.6
const BOT_SHOT = [0.7, 1.3]
const BOT_AIM = 0.45
const BOT_RANGE = 14
const BOT_DMG = 34
const BOT_FLEE = 6
const BOT_BOSS_EVERY = [1.2, 2.6]
const CAM_H = 24 // the Boss's view, this high over the floor
const PAN = 28 // blocks per radian of looking round
const KEY_PAN = 16 // blocks a second with WASD
const ZOMBIE_COLORS = {
  walker: { skin: 0x6fae5a, shirt: 0x3f6f8f, pants: 0x3a3a5a, eye: 0x111111 },
  runner: { skin: 0x9fcf7a, shirt: 0xb8452f, pants: 0x4a3a2a, eye: 0xff3030 },
  tank: { skin: 0x4f7f3a, shirt: 0x6a3f9a, pants: 0x2a2a2a, eye: 0xffd040 },
}
const ROLE_KEY = 'gayz.hordeBossRole'
const BOSS_COLOR = 0xa040ff
const DOWN_COLOR = 0x777777

// Hay bales and barrels (1 high) and short walls (2 high), from the middle.
const BALES = [[-8, -3], [-8, -2], [9, 4], [10, 4], [3, -10], [4, -10], [-3, 11], [-2, 11], [14, -14], [-15, 13], [15, 9], [-14, -6]]
const BARRELS = [[6, 0], [-6, 1], [0, 7], [1, -7], [-11, 16], [12, -4]]
const WALLS = [[-12, -12, 1, 0], [10, -13, 0, 1], [10, 12, 1, 0], [-13, 9, 0, 1], [-1, -16, 1, 0], [-1, 16, 1, 0], [-17, -1, 0, 1], [17, -1, 0, 1]]

function rand([a, b]) {
  return a + Math.random() * (b - a)
}

export class PartyHorde {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.botGuns = true
    this.boss = ''
    this.goo = GOO_START
    this.kind = 0 // the zombie I'd drop (as the Boss)
    this.zombies = [] // { id, k, x, y, z, vy, yaw, hp, max, ... }
    this.revive = {} // downed id -> seconds being picked up
    this.elapsed = 0
    this._zn = 0
    this._dropAt = 0
    this._bossIn = 0
    this._builtFor = ''
    this._cam = null // { x, z, yaw, pitch } while I'm looking down
    this._geo = null
    this._mats = null
    let role = 'surv'
    try { role = localStorage.getItem(ROLE_KEY) === 'boss' ? 'boss' : 'surv' } catch { /* no storage */ }
    this.want = role
    this._keys = (e) => this._onKey(e)
    window.addEventListener('keydown', this._keys, true)
  }

  get B() {
    return this.s.B
  }

  home(me) {
    return { x: Math.round(me.x), y: HB_Y + 1, z: Math.round(me.z) }
  }

  // The Boss's throne: a little platform beside the arena.
  throne() {
    const h = this.pm.home
    return { x: h.x, y: HB_Y + 7, z: h.z - HALF - 4 }
  }

  get iAmBoss() {
    return !!this.boss && this.boss === this.pm.myId
  }

  // True while I'm the Boss looking down (BuildMode skips the hand).
  topView() {
    return this.pm.phase === 'play' && this.iAmBoss
  }

  // Playing alone (bots only): I pick my side on the card.
  get solo() {
    return !this.s.net || ![...(this.s.net.players || [])].some(([, p]) => p.seen)
  }

  survivors(people) {
    return people.filter((p) => p.id !== this.boss)
  }

  // A drop's numbers: one of KINDS, or a homemade one from its code
  // (null = not a real one).
  kd(k, code) {
    if (k < 3) return KINDS[k] || null
    const d = fromCode(code)
    if (!d) return null
    this._kds ||= new Map()
    if (!this._kds.has(code)) {
      this._kds.set(code, { id: 'custom', cost: CUSTOM_COST, hp: Math.round(KINDS[0].hp * LEVEL_MULT[d.hp]), speed: KINDS[0].speed * LEVEL_MULT[d.sp], wide: Math.min(1.6, (MONSTER_KINDS[d.body]?.wide || 1) * BUILDS[d.build]), design: d })
    }
    return this._kds.get(code)
  }

  // My homemade zombies' codes (Boss buttons 4-9).
  mine() {
    if (!this._mine) this._mine = loadDesigns().slice(0, MAX_DESIGNS).map((d) => ({ code: codeOf(d), name: d.name }))
    return this._mine
  }

  // The code of my drop k (k >= 3), or ''.
  _myCode(k) {
    return k >= 3 ? this.mine()[k - 3]?.code || '' : ''
  }

  begin(people) {
    const pm = this.pm
    this.zombies.forEach((z) => this._dropMesh(z))
    this.zombies = []
    this.revive = {}
    this._mine = null
    if (this.kind >= 3 + this.mine().length) this.kind = 0
    this.goo = GOO_START
    this.elapsed = 0
    this._bossIn = rand(BOT_BOSS_EVERY)
    const real = people.filter((p) => !p.bot).map((p) => p.id).sort()
    const bots = people.filter((p) => p.bot).map((p) => p.id)
    if (real.length <= 1) this.boss = this.want === 'boss' ? pm.myId : bots[0] || pm.myId
    else this.boss = real[(pm.round - 1) % real.length]
    for (const id of real.concat(bots)) pm.score[id] = 0
  }

  // The Boss left in the middle of a round: a bot takes over (the one left
  // when there's none), so zombies keep coming.
  _newBoss(people) {
    const pm = this.pm
    const p = people.find((q) => q.bot && pm.out.has(q.id)) || people.find((q) => q.bot) || people[0]
    if (!p) return
    this.boss = p.id
    pm.out.delete(p.id)
    delete this.revive[p.id]
    pm.score[p.id] = 0
    if (p.bot) this.placeBot(p.bot)
  }

  placeBot(b) {
    const h = this.pm.home
    if (b.id === this.boss) {
      const th = this.throne()
      b.x = b.tx = th.x + 0.5
      b.z = b.tz = th.z + 0.5
      b.y = b.ty = th.y + 1
      b.w = ''
    } else {
      b.x = b.tx = h.x + 0.5 + (Math.random() - 0.5) * 6
      b.z = b.tz = h.z + 0.5 + (Math.random() - 0.5) * 6
      b.y = b.ty = HB_Y + 1
      b.w = 'rifle'
    }
    b.vy = 0
    b.shotIn = rand(BOT_SHOT)
  }

  inArena(x, z) {
    const h = this.pm.home
    return !!h && Math.abs(x - (h.x + 0.5)) <= HALF - 0.5 && Math.abs(z - (h.z + 0.5)) <= HALF - 0.5
  }

  // Why a zombie can't go here ('' = it can).
  dropWhy(k, x, z, people = this.pm._people(), code = this._myCode(k)) {
    const kd = this.kd(k, code)
    if (!kd) return 'hordeNoGoo'
    if (!this.inArena(x, z)) return 'hordeOutside'
    if (this.zombies.length >= MAX_ZOMBIES) return 'hordeFull'
    if (this.goo < kd.cost) return 'hordeNoGoo'
    for (const p of this.survivors(people)) {
      if (!this.pm.out.has(p.id) && Math.hypot(p.x - x, p.z - z) < SAFE_R) return 'hordeTooClose'
    }
    return ''
  }

  // A zombie falls in (where the round runs). Returns why not, or ''.
  _drop(k, x, z, code = this._myCode(k)) {
    const why = this.dropWhy(k, x, z, this.pm._people(), code)
    if (why) return why
    const kd = this.kd(k, code)
    this.goo -= kd.cost
    this.zombies.push({ id: ++this._zn, k, ...(k >= 3 ? { cz: code } : {}), x, y: HB_Y + 1 + DROP_H, z, vy: 0, yaw: Math.random() * Math.PI * 2, hp: kd.hp, max: kd.hp, walk: 0 })
    return ''
  }

  run(people, dt) {
    const pm = this.pm
    if (pm.phase !== 'play') return
    this.elapsed += dt
    if (!people.some((p) => p.id === this.boss)) this._newBoss(people)
    const f = Math.min(1, this.elapsed / ROUND)
    this.goo = Math.min(GOO_MAX, this.goo + (GOO_RATE[0] + (GOO_RATE[1] - GOO_RATE[0]) * f) * dt)
    const surv = this.survivors(people)
    const up = surv.filter((p) => !pm.out.has(p.id))
    // A bot Boss drops zombies near someone still up.
    const bossBot = pm.bots.get(this.boss)
    if (bossBot && up.length) {
      this._bossIn -= dt
      if (this._bossIn <= 0) {
        this._bossIn = rand(BOT_BOSS_EVERY)
        const r = Math.random()
        const k = r < 0.55 ? 0 : r < 0.85 ? 1 : 2
        if (this.goo >= KINDS[k].cost) {
          const p = up[Math.floor(Math.random() * up.length)]
          for (let tries = 0; tries < 6; tries++) {
            const a = Math.random() * Math.PI * 2
            const d = SAFE_R + 1 + Math.random() * 4
            if (!this._drop(k, p.x + Math.cos(a) * d, p.z + Math.sin(a) * d)) break
          }
        }
      }
    }
    this._moveZombies(up, dt)
    // A zombie reaches a survivor: down.
    for (const z of this.zombies) {
      if (z.y > HB_Y + 3) continue
      for (const p of up) {
        if (pm.out.has(p.id)) continue
        if (Math.hypot(p.x - z.x, p.z - z.z) < TOUCH_R && Math.abs(p.y - z.y) < 1.5) {
          pm.out.add(p.id)
          delete this.revive[p.id]
          if (this.boss) pm.score[this.boss] = (pm.score[this.boss] || 0) + 1
        }
      }
    }
    // Picking a downed friend up.
    const stillUp = surv.filter((p) => !pm.out.has(p.id))
    for (const p of surv) {
      if (!pm.out.has(p.id)) continue
      const near = stillUp.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < REVIVE_R)
      this.revive[p.id] = near ? (this.revive[p.id] || 0) + dt : Math.max(0, (this.revive[p.id] || 0) - dt)
      if (this.revive[p.id] >= REVIVE_S) {
        pm.out.delete(p.id)
        delete this.revive[p.id]
      } else if (!this.revive[p.id]) delete this.revive[p.id]
    }
    this._botsShoot(people, dt)
    if (surv.length && surv.every((p) => pm.out.has(p.id))) pm._end(this.boss)
  }

  // Each zombie walks at the nearest survivor still up (jumping one block).
  _moveZombies(up, dt) {
    const s = this.s
    for (const z of this.zombies) {
      const kd = this.kd(z.k, z.cz) || KINDS[0]
      let dx = 0
      let dz = 0
      let best = null
      let bestD = Infinity
      for (const p of up) {
        const d = Math.hypot(p.x - z.x, p.z - z.z)
        if (d < bestD) {
          bestD = d
          best = p
        }
      }
      const ground = s._groundUnder(z.x, z.y + 0.05, z.z)
      const onGround = z.y <= ground + 0.01
      if (best && onGround && bestD > 0.2) {
        dx = (best.x - z.x) / bestD
        dz = (best.z - z.z) / bestD
        z.yaw = Math.atan2(dx, dz)
      }
      for (const [ax, az] of [[dx, 0], [0, dz]]) {
        if (!ax && !az) continue
        const nx = z.x + ax * kd.speed * dt
        const nz = z.z + az * kd.speed * dt
        const cx = Math.floor(nx + Math.sign(ax) * 0.3)
        const cz = Math.floor(nz + Math.sign(az) * 0.3)
        const fy = Math.floor(z.y + 0.05)
        if (s._solid(cx, fy, cz) || s._solid(cx, fy + 1, cz)) {
          if (onGround && !s._solid(cx, fy + 1, cz) && !s._solid(cx, fy + 2, cz)) z.vy = Math.max(z.vy, JUMP)
          continue
        }
        if (!this.inArena(nx, nz)) continue
        z.x = nx
        z.z = nz
      }
      z.vy -= GRAVITY * dt
      z.y += z.vy * dt
      const under = s._groundUnder(z.x, Math.max(z.y, ground) + 0.05, z.z)
      if (z.y <= under) {
        z.y = under
        z.vy = 0
      }
    }
    // They don't stand inside each other.
    for (let i = 0; i < this.zombies.length; i++) {
      for (let j = i + 1; j < this.zombies.length; j++) {
        const a = this.zombies[i]
        const b = this.zombies[j]
        const d = Math.hypot(a.x - b.x, a.z - b.z)
        if (d >= 0.7 || d < 0.001) continue
        const push = (0.7 - d) / 2 / d
        const px = (a.x - b.x) * push
        const pz = (a.z - b.z) * push
        a.x += px
        a.z += pz
        b.x -= px
        b.z -= pz
      }
    }
  }

  // Bot survivors shoot the nearest zombie now and then.
  _botsShoot(people, dt) {
    const pm = this.pm
    for (const p of people) {
      const b = p.bot
      if (!b || b.id === this.boss) continue
      b.faceT = Math.max(0, (b.faceT || 0) - dt)
      if (pm.out.has(b.id)) continue
      b.shotIn = (b.shotIn ?? 1) - dt
      if (b.shotIn > 0) continue
      b.shotIn = rand(BOT_SHOT)
      let best = null
      let bestD = BOT_RANGE
      for (const z of this.zombies) {
        const d = Math.hypot(z.x - b.x, z.z - b.z)
        if (d < bestD && z.y < HB_Y + 3) {
          bestD = d
          best = z
        }
      }
      if (!best) continue
      b.tyaw = Math.atan2(best.x - b.x, best.z - b.z)
      b.faceT = 0.5
      pm._botFired(b)
      if (Math.random() < BOT_AIM) this._hurt(best, BOT_DMG, b.id)
    }
  }

  // Damage to a zombie (where the round runs).
  _hurt(z, dmg, by) {
    z.hp -= dmg
    if (z.hp > 0) return
    this._puff(z)
    this._dropMesh(z)
    this.zombies.splice(this.zombies.indexOf(z), 1)
    if (by) this.pm.score[by] = (this.pm.score[by] || 0) + 1
  }

  _puff(z) {
    const s = this.s
    s._fx?.paint?.(z.x * this.B, (z.y + 1) * this.B, z.z * this.B, 0x6fbf3a)
    try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
  }

  botGoal(b, people) {
    const pm = this.pm
    if (b.id === this.boss || pm.out.has(b.id)) return { x: b.x, z: b.z, stay: true }
    const h = pm.home
    // Run from a zombie that's close.
    let near = null
    let nearD = BOT_FLEE
    for (const z of this.zombies) {
      const d = Math.hypot(z.x - b.x, z.z - b.z)
      if (d < nearD && z.y < HB_Y + 3) {
        nearD = d
        near = z
      }
    }
    if (near) {
      const d = nearD || 1
      const clamp = (v, c) => Math.max(c - HALF + 2, Math.min(c + HALF - 2, v))
      return { x: clamp(b.x + ((b.x - near.x) / d) * 4, h.x), z: clamp(b.z + ((b.z - near.z) / d) * 4, h.z) }
    }
    // Pick up a downed friend.
    const down = people.find((p) => p.id !== this.boss && p.id !== b.id && pm.out.has(p.id))
    if (down) {
      if (Math.hypot(down.x - b.x, down.z - b.z) < REVIVE_R * 0.6) return { x: b.x, z: b.z, stay: true }
      return { x: down.x, z: down.z }
    }
    if (!b.wander || Math.hypot(b.wander.x - b.x, b.wander.z - b.z) < 0.8 || Math.random() < 0.005) {
      b.wander = { x: h.x + 0.5 + (Math.random() - 0.5) * 16, z: h.z + 0.5 + (Math.random() - 0.5) * 16 }
    }
    return b.wander
  }

  // The Boss bot sits still on the throne; off it again between rounds.
  moveBot(b) {
    const pm = this.pm
    if (pm.phase === 'play' && b.id === this.boss) return true
    if (b.y > HB_Y + 4 && pm.home) {
      b.x = b.tx = pm.home.x + 0.5 + (Math.random() - 0.5) * 6
      b.z = b.tz = pm.home.z + 0.5 + (Math.random() - 0.5) * 6
      b.y = b.ty = HB_Y + 1
      b.vy = 0
      return true
    }
    return false
  }

  speed() {
    const pm = this.pm
    if (pm.phase !== 'play') return 1
    return this.iAmBoss || pm.out.has(pm.myId) ? 0 : 1
  }

  // Down: no shooting.
  noFire() {
    return this.pm.phase === 'play' && !this.iAmBoss && this.pm.out.has(this.pm.myId)
  }

  // Fire as the Boss: drop a zombie (BuildSurvival.tryFire; no bullet).
  click() {
    const pm = this.pm
    if (!this.topView() || !this._cam) return false
    const now = performance.now()
    if (now < this._dropAt) return true
    this._dropAt = now + DROP_CD * 1000
    const { x, z } = this._cam
    if (pm.runs) {
      const why = this._drop(this.kind, x, z)
      if (why) this._no(why)
      else try { audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
      return true
    }
    // A guest Boss asks the host (who keeps the goo).
    const why = this.dropWhy(this.kind, x, z)
    if (why) {
      this._no(why)
      return true
    }
    const code = this._myCode(this.kind)
    this.s.net?.queueHit(`hd${this.kind}_${Math.floor(x)}_${Math.floor(z)}${code ? `_${code}` : ''}`, 0)
    this.goo -= this.kd(this.kind, code).cost
    try { audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
    return true
  }

  _no(key) {
    this.s._message(t(key), 1.5)
    try { audioEngine.playSpecial?.('warn') } catch { /* no audio */ }
  }

  // My shot: the first zombie on the ray.
  shoot(ray, reach, wall, damage) {
    const pm = this.pm
    if (pm.phase !== 'play' || this.iAmBoss || pm.out.has(pm.myId)) return true
    const B = this.B
    const box = new THREE.Box3()
    const hit = new THREE.Vector3()
    let best = null
    let bestD = reach
    for (const z of this.zombies) {
      const w = 0.35 * (this.kd(z.k, z.cz) || KINDS[0]).wide
      box.min.set((z.x - w) * B, z.y * B, (z.z - w) * B)
      box.max.set((z.x + w) * B, (z.y + 2) * B, (z.z + w) * B)
      if (!ray.intersectBox(box, hit)) continue
      const d = hit.distanceTo(ray.origin)
      if (d < bestD) {
        bestD = d
        best = z
      }
    }
    if (!best) return false
    const dmg = Math.max(1, Math.min(500, Math.round(damage || BOT_DMG)))
    this.s._fx?.paint?.(hit.x, hit.y, hit.z, 0x6fbf3a)
    if (pm.runs) this._hurt(best, dmg, pm.myId)
    else {
      this.s.net?.queueHit(`h${best.id}`, dmg)
      best.hp = Math.max(1, best.hp - dmg)
    }
    return true
  }

  // A guest's shot (h + zombie) or a guest Boss's drop (hd + kind_x_z).
  remoteHit(h) {
    const id = String(h.id)
    const drop = DROP_RE.exec(id)
    if (drop) {
      if (this.pm.phase === 'play' && String(h.by || '') === this.boss) this._drop(Number(drop[1]), Number(drop[2]) + 0.5, Number(drop[3]) + 0.5, drop[4] || '')
      return
    }
    const m = /^h(\d{1,6})$/.exec(id)
    const z = m && this.zombies.find((q) => q.id === Number(m[1]))
    if (z) this._hurt(z, Math.max(0, Math.min(500, Number(h.dmg) || 0)), String(h.by || ''))
  }

  markColor(id) {
    const pm = this.pm
    if (pm.phase !== 'play') return null
    if (id === this.boss) return BOSS_COLOR
    return pm.out.has(id) ? DOWN_COLOR : null
  }

  // Where I stand when a round starts: the throne, or the middle.
  enter() {
    const pm = this.pm
    const tm = this.s.bm.tryMode
    if (pm.phase === 'play' && this.iAmBoss) {
      const th = this.throne()
      tm.pos.set(th.x + 0.5, th.y + 1, th.z + 0.5)
    } else {
      const h = pm.home
      tm.pos.set(h.x + 0.5 + (Math.random() - 0.5) * 3, HB_Y + 1, h.z + 0.5 + (Math.random() - 0.5) * 3)
    }
    tm.vel?.set(0, 0, 0)
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) this.enter()
    // Down off the throne while the next round gets ready.
    if (pm.phase === 'wait' && was.phase && was.phase !== 'wait' && this.s.bm.tryMode.pos.y > HB_Y + 4) this.enter()
    if (pm.phase !== 'play') return
    for (const id of pm.out) {
      if (was.out.has(id)) continue
      try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
      if (id === pm.myId) s._message(t('hordeYouDown'), 4)
      else s._message(t('hordeDown', { name: pm._name(id) }), 2.5)
    }
    for (const id of was.out) {
      if (pm.out.has(id) || !this.survivors(pm._people()).some((p) => p.id === id)) continue
      try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
      if (id === pm.myId) s._message(t('hordeYouUp'), 2.5)
    }
  }

  draw(dt = 1 / 60) {
    const pm = this.pm
    if (!pm.home) return
    const key = `${pm.home.x},${pm.home.z}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
    }
    this._drawZombies(Math.min(dt, 0.05))
    this._lieDown()
    this._view(Math.min(dt, 0.05))
    this._drawBar()
    this._drawRole()
  }

  // Downed people lie on their side.
  _lieDown() {
    const pm = this.pm
    const tip = (id, group) => {
      if (group) group.rotation.z = pm.phase === 'play' && pm.out.has(id) ? Math.PI / 2 : 0
    }
    for (const b of pm.bots.values()) tip(b.id, b.group)
    for (const [pid, p] of this.s.net?.players || []) tip(pid, p.group)
  }

  // --- zombies on screen ---

  _parts() {
    if (this._geo) return
    this._geo = new THREE.BoxGeometry(1, 1, 1)
    this._mats = {}
    for (const [k, c] of Object.entries(ZOMBIE_COLORS)) {
      this._mats[k] = Object.fromEntries(Object.entries(c).map(([part, color]) => [part, new THREE.MeshLambertMaterial({ color })]))
    }
  }

  // A blocky zombie, 2 blocks tall, facing +z, arms out in front.
  _mesh(z) {
    this._parts()
    const B = this.B
    const kd = this.kd(z.k, z.cz) || KINDS[0]
    if (kd.design) {
      // A homemade one: its own body (ZombieMaker.js), 2 blocks tall.
      const group = new THREE.Group()
      z.mon = makeCustomMonster(kd.design, 2 * B)
      group.add(z.mon.root)
      this.pm.arena.add(group)
      z.group = group
      return
    }
    const m = this._mats[kd.id]
    const group = new THREE.Group()
    const box = (mat, w, h, d, x, y, zz, parent = group) => {
      const mesh = new THREE.Mesh(this._geo, mat)
      mesh.scale.set(w * B, h * B, d * B)
      mesh.position.set(x * B, y * B, zz * B)
      parent.add(mesh)
      return mesh
    }
    const pivot = (x, y) => {
      const p = new THREE.Group()
      p.position.set(x * B, y * B, 0)
      group.add(p)
      return p
    }
    const legL = pivot(-0.12, 0.75)
    const legR = pivot(0.12, 0.75)
    box(m.pants, 0.22, 0.75, 0.24, 0, -0.375, 0, legL)
    box(m.pants, 0.22, 0.75, 0.24, 0, -0.375, 0, legR)
    box(m.shirt, 0.5, 0.75, 0.28, 0, 1.125, 0)
    const armL = pivot(-0.36, 1.42)
    const armR = pivot(0.36, 1.42)
    box(m.skin, 0.2, 0.7, 0.2, 0, -0.3, 0, armL)
    box(m.skin, 0.2, 0.7, 0.2, 0, -0.3, 0, armR)
    armL.rotation.x = armR.rotation.x = -Math.PI / 2
    box(m.skin, 0.48, 0.48, 0.48, 0, 1.74, 0)
    box(m.eye, 0.09, 0.07, 0.02, -0.11, 1.78, 0.245)
    box(m.eye, 0.09, 0.07, 0.02, 0.11, 1.78, 0.245)
    group.scale.set(kd.wide, 1, kd.wide)
    this.pm.arena.add(group)
    z.group = group
    z.legs = [legL, legR]
    z.arms = [armL, armR]
  }

  _dropMesh(z) {
    // Shared geometry and materials: only the group goes.
    z.group?.removeFromParent()
    z.group = null
    // A homemade one's materials are its own.
    z.mon?.dispose()
    z.mon = null
  }

  _drawZombies(dt) {
    const pm = this.pm
    const B = this.B
    const k = 1 - Math.exp(-12 * dt)
    for (const z of this.zombies) {
      if (!z.group) this._mesh(z)
      if (!pm.runs && z.tx !== undefined) {
        z.x += (z.tx - z.x) * k
        z.y += (z.ty - z.y) * k
        z.z += (z.tz - z.z) * k
      }
      const ox = z.group.position.x / B
      const oz = z.group.position.z / B
      z.group.position.set(z.x * B, z.y * B, z.z * B)
      let dy = z.yaw - z.group.rotation.y
      dy = Math.atan2(Math.sin(dy), Math.cos(dy))
      z.group.rotation.y += dy * k
      const speed = dt > 0 ? Math.hypot(z.x - ox, z.z - oz) / dt : 0
      z.walk += dt * Math.min(speed, 8) * 3.2
      if (z.mon) {
        z.mon.update(dt, speed)
        continue
      }
      const swing = Math.sin(z.walk) * Math.min(1, speed / 2) * 0.7
      z.legs[0].rotation.x = swing
      z.legs[1].rotation.x = -swing
      z.arms[0].rotation.x = -Math.PI / 2 + swing * 0.2
      z.arms[1].rotation.x = -Math.PI / 2 - swing * 0.2
    }
  }

  // For the health bars over them (MobHealthBars.js).
  *hpMobs() {
    for (const z of this.zombies) if (z.group) yield { m: z, hp: z.hp, max: z.max, group: z.group, tag: null, off: z.hp <= 0 }
  }

  // --- the Boss's view ---

  _view(dt) {
    const bm = this.s.bm
    const h = this.pm.home
    if (!this.topView()) {
      if (this._cam) {
        // Back to looking where I was.
        bm._yaw = this._cam.yaw
        bm._pitch = this._cam.pitch
        this._cam = null
        document.body.classList.remove('horde-boss')
      }
      if (this._ring) this._ring.visible = false
      return
    }
    if (!this._cam) {
      this._cam = { x: h.x + 0.5, z: h.z + 0.5, yaw: bm._yaw || 0, pitch: bm._pitch || 0 }
      document.body.classList.add('horde-boss')
    }
    const c = this._cam
    // Looking round slides the view (then the look is put back).
    c.x -= ((bm._yaw || 0) - c.yaw) * PAN
    c.z -= ((bm._pitch || 0) - c.pitch) * PAN
    bm._yaw = c.yaw
    bm._pitch = c.pitch
    const keys = bm._keys || new Set()
    const kx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0)
    const kz = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0)
    c.x += kx * KEY_PAN * dt
    c.z += kz * KEY_PAN * dt
    c.x = Math.max(h.x + 0.5 - HALF, Math.min(h.x + 0.5 + HALF, c.x))
    c.z = Math.max(h.z + 0.5 - HALF, Math.min(h.z + 0.5 + HALF, c.z))
    this._aim(bm.camera)
    const B = this.B
    // A ring on the floor where the zombie would land: red if it can't.
    if (!this._ring) {
      this._ring = new THREE.Mesh(new THREE.RingGeometry(0.55 * B, 0.8 * B, 24), new THREE.MeshBasicMaterial({ color: 0x7dff6a, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }))
      this._ring.rotation.x = -Math.PI / 2
      this.pm.arena.add(this._ring)
    }
    this._ring.visible = true
    this._ring.position.set(c.x * B, (HB_Y + 1.05) * B, c.z * B)
    this._ring.material.color.set(this.dropWhy(this.kind, c.x, c.z) ? 0xff4a3a : 0x7dff6a)
  }

  // How high the view is: higher on a tall, narrow screen (a phone held
  // upright) so about as much of the arena fits across.
  camH(camera) {
    const aspect = camera?.aspect || 1.5
    return CAM_H * Math.min(1.8, Math.max(1, 1 / (aspect * 1.25)))
  }

  // The camera straight over the middle of my view, looking down.
  _aim(cam) {
    const c = this._cam
    if (!c) return
    const B = this.B
    cam.position.set(c.x * B, (HB_Y + 1 + this.camH(cam)) * B, c.z * B)
    cam.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0, 'YXZ'))
    cam.updateMatrixWorld()
  }

  // Just before the picture is drawn (BuildMode.render): the view again
  // (the pause screen stops the game's frame, not the drawing) and the fog
  // pushed out so it doesn't hide the arena from up here. Returns how to
  // put the fog back.
  beforeDraw(scene, camera) {
    if (!this.topView()) return null
    this._aim(camera)
    const fog = scene.fog
    if (!fog || fog.far === undefined) return null
    const { near, far } = fog
    const h = this.camH(camera)
    const B = this.B
    fog.near = Math.max(near, (h + 15) * B)
    fog.far = Math.max(far, (h + 60) * B)
    return () => {
      fog.near = near
      fog.far = far
    }
  }

  // Keys 1 / 2 / 3 (Boss) and B / V (picking a side, alone).
  _onKey(e) {
    const pm = this.pm
    if (!this.s.active || e.repeat) return
    const n = /^Digit([1-9])$/.exec(e.code)
    if (this.topView() && n && Number(n[1]) <= 3 + this.mine().length) {
      this.kind = Number(n[1]) - 1
      e.preventDefault()
      e.stopPropagation()
      return
    }
    if (pm.phase === 'wait' && this.solo && (e.code === 'KeyB' || e.code === 'KeyV')) {
      this.pick(e.code === 'KeyB' ? 'boss' : 'surv')
      e.preventDefault()
      e.stopPropagation()
    }
  }

  pick(role) {
    this.want = role === 'boss' ? 'boss' : 'surv'
    try { localStorage.setItem(ROLE_KEY, this.want) } catch { /* no storage */ }
    this._roleKey = ''
  }

  // The Boss's bar: goo and the three zombies.
  _drawBar() {
    const show = this.topView()
    // My homemade zombies changed: new buttons.
    if (this._bar && this._bar.querySelectorAll('.horde-kind').length !== KINDS.length + this.mine().length) {
      this._bar.remove()
      this._bar = null
    }
    if (!this._bar) {
      // On the page itself, not in #build-play-hud: the phone's touch
      // layer (#touch-play) sits over the HUD and would eat every tap.
      const hud = document.body
      const el = document.createElement('div')
      el.id = 'horde-bar'
      for (const ev of ['pointerdown', 'mousedown', 'click', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation())
      el.innerHTML = '<div class="horde-goo"><span class="horde-goo-name"></span><span class="horde-goo-meter"><i></i></span><span class="horde-goo-n"></span></div><div class="horde-kinds"></div><div class="horde-tip"></div>'
      const kinds = el.querySelector('.horde-kinds')
      ;[...KINDS, ...this.mine()].forEach((kd, i) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'horde-kind'
        b.dataset.k = String(i)
        b.innerHTML = '<b></b><span class="horde-kind-name"></span><span class="horde-kind-cost"></span>'
        b.addEventListener('click', (e) => {
          e.stopPropagation()
          this.kind = i
        })
        kinds.appendChild(b)
      })
      hud.appendChild(el)
      this._bar = el
    }
    const el = this._bar
    el.style.display = show ? '' : 'none'
    if (!show) return
    el.querySelector('.horde-goo-name').textContent = t('hordeGoo')
    el.querySelector('.horde-goo-meter i').style.width = `${Math.round((this.goo / GOO_MAX) * 100)}%`
    el.querySelector('.horde-goo-n').textContent = String(Math.floor(this.goo))
    el.querySelectorAll('.horde-kind').forEach((b, i) => {
      const mine = this.mine()[i - 3]
      const kd = i < 3 ? KINDS[i] : this.kd(i, mine?.code)
      if (!kd) return
      b.querySelector('b').textContent = String(i + 1)
      b.querySelector('.horde-kind-name').textContent = i < 3 ? t(`horde_${kd.id}`) : mine.name
      b.classList.toggle('horde-kind-mine', i >= 3)
      b.querySelector('.horde-kind-cost').textContent = String(kd.cost)
      b.classList.toggle('on', this.kind === i)
      b.classList.toggle('poor', this.goo < kd.cost)
    })
    el.querySelector('.horde-tip').textContent = t('hordeTip')
    this._fit(el)
  }

  // Alone, while the round gets ready: Boss or survivor?
  _drawRole() {
    const pm = this.pm
    const show = pm.phase === 'wait' && this.solo
    if (!this._role) {
      // On the page itself, not in #build-play-hud: the phone's touch
      // layer (#touch-play) sits over the HUD and would eat every tap.
      const hud = document.body
      const el = document.createElement('div')
      el.id = 'horde-role'
      for (const ev of ['pointerdown', 'mousedown', 'click', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation())
      el.innerHTML = '<div class="horde-role-title"></div><div class="horde-role-btns"><button type="button" data-r="boss"></button><button type="button" data-r="surv"></button></div><div class="horde-role-keys"></div>'
      for (const b of el.querySelectorAll('button')) {
        b.addEventListener('click', (e) => {
          e.stopPropagation()
          this.pick(b.dataset.r)
        })
      }
      hud.appendChild(el)
      this._role = el
    }
    const el = this._role
    el.style.display = show ? '' : 'none'
    if (!show) return
    const key = `${this.want}`
    if (key !== this._roleKey) {
      this._roleKey = key
      el.querySelector('.horde-role-title').textContent = t('hordePickRole')
      const [boss, surv] = el.querySelectorAll('button')
      boss.textContent = t('hordeBeBoss')
      surv.textContent = t('hordeSurvive')
      boss.classList.toggle('on', this.want === 'boss')
      surv.classList.toggle('on', this.want !== 'boss')
      el.querySelector('.horde-role-keys').textContent = t('hordeRoleKeys')
    }
    this._fit(el)
  }

  // Near the bottom, above the health bar, the hotbar and (on a phone) the
  // touch buttons under it - away from the messages in the
  // middle. Checked twice a second.
  _fit(el) {
    const now = performance.now()
    if (now - (el._at || 0) < 500) return
    el._at = now
    const card = el.getBoundingClientRect()
    let bottom = innerHeight - 12
    const near = ['build-play-health', 'build-hotbar'].map((id) => document.getElementById(id))
    for (const b of document.querySelectorAll('#touch-play .tp-btn, #touch-play [class*="stick"]')) near.push(b)
    for (const e of near) {
      const r = e?.getBoundingClientRect()
      if (!r || !r.width || !r.height || r.top < innerHeight * 0.4) continue
      if (r.right > card.left && r.left < card.right) bottom = Math.min(bottom, r.top - 8)
    }
    el.style.top = `${Math.max(56, Math.round(bottom - card.height))}px`
  }

  // --- the arena ---

  _blocks() {
    const s = this.s
    const bm = s.bm
    const h = this.pm.home
    const put = (x, y, z, type) => {
      if (bm.getBlockAt(x, y, z) === type) return
      if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
      bm.placeBlock(x, y, z, type, true)
      s._placed.set(bm._key(x, y, z), type)
    }
    bm._suppressUndoRecording = true
    for (let x = -HALF - 1; x <= HALF + 1; x++) {
      for (let z = -HALF - 1; z <= HALF + 1; z++) {
        const edge = Math.abs(x) === HALF + 1 || Math.abs(z) === HALF + 1
        const n = Math.abs((x * 73856093) ^ (z * 19349663)) % 7
        put(h.x + x, HB_Y, h.z + z, edge ? 'cobblestone' : n === 0 ? 'mossycobblestone' : n === 1 ? 'cobblestone' : 'stonebricks')
        if (edge) for (let y = HB_Y + 1; y <= HB_Y + 2; y++) put(h.x + x, y, h.z + z, 'glass')
      }
    }
    for (const [x, z] of BALES) put(h.x + x, HB_Y + 1, h.z + z, 'haybale')
    for (const [x, z] of BARRELS) put(h.x + x, HB_Y + 1, h.z + z, 'barrel')
    for (const [x, z, dx, dz] of WALLS) {
      for (let i = 0; i < 3; i++) for (let y = 1; y <= 2; y++) put(h.x + x + dx * i, HB_Y + y, h.z + z + dz * i, 'stonebricks')
    }
    // The throne: 3 x 3 with a glass rail, the Boss in the middle.
    const th = this.throne()
    for (let x = -1; x <= 1; x++) {
      for (let z = -1; z <= 1; z++) {
        put(th.x + x, th.y, th.z + z, x || z ? 'obsidian' : 'purpleconcrete')
        if (x || z) put(th.x + x, th.y + 1, th.z + z, 'glass')
      }
    }
    bm._suppressUndoRecording = false
  }

  startText() {
    const pm = this.pm
    if (this.iAmBoss) return t('hordeStartBoss')
    return t('hordeStartSurv', { name: pm._name(this.boss), n: Math.round(ROUND / 60) })
  }

  hud() {
    const pm = this.pm
    const surv = this.survivors(pm._people())
    const up = surv.filter((p) => !pm.out.has(p.id)).length
    let mid = t('hordeHud', { name: pm._name(this.boss), n: up, max: surv.length })
    if (this.iAmBoss) mid += ` · ${t('hordeHudYouBoss')}`
    else if (pm.out.has(pm.myId)) {
      const r = this.revive[pm.myId] || 0
      mid += ` · ${r > 0 ? t('hordeHudReviving', { n: Math.round((r / REVIVE_S) * 100) }) : t('hordeHudDown')}`
    }
    return mid
  }

  won(me = this.pm.myId) {
    const w = this.pm.winner
    if (w === 's') return this.boss !== me
    return !!w && w === me
  }

  winText(w) {
    return w === 's' ? t('hordeSurvivorsWin') : t('hordeBossWins', { name: this.pm._name(w) })
  }

  timeUp() {
    const pm = this.pm
    const up = this.survivors(pm._people()).some((p) => !pm.out.has(p.id))
    pm._end(up ? 's' : this.boss || 'tie')
  }

  protects(x, y, z) {
    const h = this.pm.home
    if (!h) return false
    if (y >= HB_Y - 1 && y <= HB_Y + 3 && Math.abs(x - h.x) <= HALF + 2 && Math.abs(z - h.z) <= HALF + 2) return true
    const th = this.throne()
    return y >= th.y - 1 && y <= th.y + 2 && Math.abs(x - th.x) <= 2 && Math.abs(z - th.z) <= 2
  }

  snap() {
    const out = (id) => this.pm._out(id)
    return {
      hb: out(this.boss),
      hg: Math.round(this.goo),
      hz: this.zombies.slice(0, MAX_ZOMBIES).map((z) => [z.id, z.k, +z.x.toFixed(1), +z.y.toFixed(1), +z.z.toFixed(1), +z.yaw.toFixed(1), Math.max(0, Math.round(z.hp)), Math.round(z.max)].join(',')).join(';'),
      hc: this.zombies.slice(0, MAX_ZOMBIES).filter((z) => z.cz).map((z) => `${z.id}:${z.cz}`).join('|'),
      hr: Object.fromEntries(Object.entries(this.revive).map(([id, n]) => [out(id), +n.toFixed(1)])),
    }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && /^(?:b\d{1,4}|[A-Za-z0-9]{4,40}|me)$/.test(id)
    this.boss = ok(d.hb) ? d.hb : ''
    this.goo = Math.max(0, Math.min(GOO_MAX, Number(d.hg) || 0))
    const seen = new Set()
    const codes = new Map()
    for (const part of typeof d.hc === 'string' ? d.hc.split('|').slice(0, MAX_ZOMBIES) : []) {
      const [id, code] = part.split(':')
      if (fromCode(code)) codes.set(Number(id), code)
    }
    const list = typeof d.hz === 'string' ? d.hz.split(';').map((v) => v.split(',').map(Number)) : Array.isArray(d.hz) ? d.hz : []
    for (const v of list.slice(0, MAX_ZOMBIES)) {
      if (!Array.isArray(v) || v.length < 8 || !v.slice(0, 8).every(Number.isFinite)) continue
      const [id, k, x, y, z, yaw, hp, max] = v
      const cz = codes.get(id) || ''
      if (!this.kd(k, cz)) continue
      seen.add(id)
      let q = this.zombies.find((w) => w.id === id)
      if (!q) {
        q = { id, k, ...(cz ? { cz } : {}), x, y, z, vy: 0, yaw, hp, max, walk: 0 }
        this.zombies.push(q)
      }
      Object.assign(q, { tx: x, ty: y, tz: z, yaw, hp, max })
    }
    for (const q of [...this.zombies]) {
      if (seen.has(q.id)) continue
      this._puff(q)
      this._dropMesh(q)
      this.zombies.splice(this.zombies.indexOf(q), 1)
    }
    this.revive = {}
    for (const [id, n] of Object.entries(d.hr || {})) if (ok(id) && Number.isFinite(n)) this.revive[id] = n
  }

  dispose() {
    window.removeEventListener('keydown', this._keys, true)
    for (const z of this.zombies) this._dropMesh(z)
    this.zombies = []
    if (this._geo) {
      this._geo.dispose()
      for (const set of Object.values(this._mats)) for (const m of Object.values(set)) m.dispose()
      this._geo = null
    }
    if (this._ring) {
      this._ring.removeFromParent()
      this._ring.geometry.dispose()
      this._ring.material.dispose()
      this._ring = null
    }
    if (this._cam) {
      this.s.bm._yaw = this._cam.yaw
      this.s.bm._pitch = this._cam.pitch
      this._cam = null
    }
    document.body.classList.remove('horde-boss')
    this._bar?.remove()
    this._bar = null
    this._role?.remove()
    this._role = null
  }
}
