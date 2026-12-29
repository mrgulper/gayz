// Zombie Boss (2026-12-14, twentieth idea list #4: "Zombie Boss player -
// one player controls a boss vs 4 survivors"). Owned by BuildSurvival
// (survival.zboss) when cfg.mode is 'zombieBoss' (server mode 'zboss', a
// NO_ZOMBIE_MODES mode: no waves). Built like Infection (Infection.js).
//
// A round: WAIT_S to get ready, then one player becomes the Boss - a
// giant zombie with lots of health - and everyone else is a Survivor with
// their gun and SURVIVOR_HP. Bots fill the empty spots up to TOTAL (one
// Boss + four Survivors).
// - The Boss: no gun. A click is a Smash (hits every Survivor close in
//   front of you), the Class Power key (`, or the phone's star button)
//   is a Roar (Survivors near you are slowed for a moment). Faster and
//   jumps higher than everyone.
// - Survivors shoot the Boss. A Survivor out of health is down for the
//   rest of the round.
// - The Boss wins by downing every Survivor; the Survivors win by taking
//   the Boss down, or by lasting until the ROUND_S clock runs out.
// Who is the Boss: alone, you on odd rounds and a bot on even rounds (so
// you get to play both sides); on a server, the real player who has been
// the Boss the fewest times (bots are never the Boss there).
//
// Whoever runs it (the solo player, or the server's host - see `runs`)
// keeps the round, the health, moves the bots and checks the hits. Its
// state goes to the others in the host's sync (snapshot / applySnapshot,
// `zb` in api/_lib/servers.js). A guest's shots, smashes and roars travel
// like Infection's stun shots (PlayNet.queueHit, 's' + who was hit, or
// 'sroar'); the host knows who sent each one (`by`).
import * as THREE from 'three'
import { buildTexturedCharacter, loadSkinTexture, DEFAULT_SKIN_DATA_URL } from './MenuAvatar3D.js'
import { nameTag } from './BuildCamp.js'
import { MOB_HEIGHT } from './PlayRules.js'
import { saveShopProgress } from './Game.js'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'
import { streamerName } from './SocialSettings.js'

// Guessed numbers.
export const TOTAL = 5
export const WAIT_S = 8
export const ROUND_S = 180
export const END_S = 7
export const SURVIVOR_HP = 100
// The Boss's health: a base, plus more for each Survivor (real players
// hit much harder than bots).
export const BOSS_HP_BASE = 2000
export const BOSS_HP_REAL = 2500
export const BOSS_HP_BOT = 600
export const BOSS_SCALE = 1.6 // x a normal body (about 3 blocks tall)
export const BOSS_SPEED = 1.15
export const BOSS_JUMP = 1.5
export const SMASH_DMG = 34
export const SMASH_R = 3.2
export const SMASH_CD = 0.9
export const ROAR_R = 12
export const ROAR_CD = 14
export const ROAR_SLOW_S = 2.5
export const SLOW_MULT = 0.45
export const MAX_HIT = 400 // the most one shot can take off the Boss
export const BOSS_WIN_COINS = 30
export const SURVIVOR_WIN_COINS = 25
const BOT_FIRE = 0.5
const BOT_DMG = 9
const BOT_RANGE = 26
const BOT_SPEED = 5.2
const BOT_BOSS_SPEED = 5.6
const BOT_KEEP = [8, 14] // how far a Survivor bot likes to stay from the Boss
const GRAVITY = 28
const JUMP = 8.6
const FOLLOW = 12
const ZOMBIE_SKIN_URL = '/images/npc/zombie.png'
const BOT_NAMES = ['Bean', 'Pickles', 'Noodle', 'Biscuit', 'Waffles', 'Sprout', 'Gizmo', 'Muffin', 'Tater', 'Pebble']
const ID_RE = /^(?:b\d{1,4}|me|[A-Za-z0-9]{4,40})$/

let _skins = null
function skins() {
  if (!_skins) {
    _skins = Promise.all([
      loadSkinTexture(DEFAULT_SKIN_DATA_URL).catch(() => null),
      loadSkinTexture(ZOMBIE_SKIN_URL).catch(() => null),
    ]).then(([human, zombie]) => ({ human, zombie }))
  }
  return _skins
}

export class ZombieBoss {
  constructor(survival) {
    this.s = survival
    this.phase = 'wait'
    this.left = WAIT_S
    this.round = 1
    this.winner = ''
    this.bossId = ''
    this.bossHp = 0
    this.bossMax = 1
    this.hp = new Map()
    this.slowed = new Map()
    this.turns = new Map()
    this.bots = new Map()
    this._botN = 0
    this._myId = 'me'
    this._smashAt = 0
    this._roarLeft = 0
    this._botRoar = 0
    this._botSmash = 0
    this._botFire = 0
    this._was = { phase: '', round: 0, hp: SURVIVOR_HP, boss: false }
    this._baseSpeed = survival.bm.tryMode.speedMult ?? 1
    this._skins = null
    skins().then((k) => { this._skins = k })
    this._vignette = document.createElement('div')
    this._vignette.id = 'zboss-vignette'
    document.body.appendChild(this._vignette)
    this._bar = document.createElement('div')
    this._bar.id = 'zboss-bar'
    this._bar.innerHTML = '<span class="zboss-name"></span><div class="zboss-track"><i></i></div>'
    document.body.appendChild(this._bar)
  }

  get runs() {
    const n = this.s.net
    return !n || n.isHost
  }

  get myId() {
    const id = (this.s.net || this.s.lobby)?.playerId || 'me'
    if (id !== this._myId) {
      const old = this._myId
      if (this.bossId === old) this.bossId = id
      for (const m of [this.hp, this.slowed, this.turns]) {
        if (m.has(old)) {
          m.set(id, m.get(old))
          m.delete(old)
        }
      }
      this._myId = id
    }
    return id
  }

  get meBoss() {
    return this.phase === 'play' && this.bossId === this.myId
  }

  get meDown() {
    return this.phase === 'play' && !this.meBoss && (this.hp.get(this.myId) ?? 1) <= 0
  }

  // The roar's cooldown left, 0-1 (the phone button's ring).
  roarCoolShare() {
    return this._roarLeft / ROAR_CD
  }

  // Everyone in the game: { id, x, y, z } in blocks (feet).
  _people() {
    const out = []
    const me = this.s.bodyPos()
    out.push({ id: this.myId, x: me.x, y: me.y, z: me.z, nick: '' })
    for (const [pid, p] of this.s.net?.players || []) if (p.seen) out.push({ id: pid, x: p.tx ?? p.x, y: p.ty ?? p.y, z: p.tz ?? p.z, nick: streamerName(this.s.bm.game?.settings, p.nick || 'Survivor') })
    for (const b of this.bots.values()) out.push({ id: b.id, x: b.x, y: b.y, z: b.z, bot: b, nick: b.name })
    return out
  }

  _boss(people = this._people()) {
    return people.find((p) => p.id === this.bossId) || null
  }

  _survivors(people = this._people()) {
    return people.filter((p) => p.id !== this.bossId)
  }

  _alive(id) {
    return id !== this.bossId && (this.hp.get(id) ?? 0) > 0
  }

  update(dt) {
    const s = this.s
    if (!s.active) return
    if (this.runs) this._run(dt)
    else this.left = Math.max(0, this.left - dt)
    for (const [id, left] of this.slowed) {
      if (left - dt <= 0) this.slowed.delete(id)
      else this.slowed.set(id, left - dt)
    }
    if (this._roarLeft > 0) this._roarLeft = Math.max(0, this._roarLeft - dt)
    for (const b of this.bots.values()) {
      if (this.runs) this._moveBot(b, dt)
      this._drawBot(b, dt)
    }
    this._dressPlayers()
    this._events()
    const me = this.myId
    const boss = this.meBoss
    s.bm.tryMode.speedMult = this._baseSpeed * (boss ? BOSS_SPEED : this.meDown ? 0 : this.slowed.has(me) ? SLOW_MULT : 1)
    s.bm.tryMode.jumpMult = boss ? BOSS_JUMP : this.meDown ? 0 : 1
    // The Boss has no gun.
    const gun = s.bm.tryMode._gun
    if (gun && boss && gun.visible) gun.visible = false
    else if (gun && !boss && this._hidGun && !gun.visible && !s.holding) gun.visible = true
    this._hidGun = boss
    const look = boss ? 'on boss' : this.meDown ? 'on down' : this.slowed.has(me) ? 'on slowed' : ''
    // A quick red flash when I'm smashed.
    const cls = performance.now() < (this._hitUntil || 0) ? `${look} hit`.trim() : look
    if (this._vignette.className !== cls) this._vignette.className = cls
    this._renderBar()
    if (Math.floor(this.left) !== this._lastShown) {
      this._lastShown = Math.floor(this.left)
      s._renderHud()
    }
  }

  // --- the round (only where it runs) ---

  _run(dt) {
    const people = this._people()
    const real = people.filter((p) => !p.bot).length
    if (this.phase === 'wait') {
      this._fillBots(Math.max(0, TOTAL - real))
      this.left -= dt
      if (this.left <= 0) this._begin(this._people())
      return
    }
    if (this.phase === 'end') {
      this.left -= dt
      if (this.left <= 0) {
        this.phase = 'wait'
        this.left = WAIT_S
        this.round++
        this.winner = ''
        this.bossId = ''
        this.hp.clear()
        this.slowed.clear()
      }
      return
    }
    // Playing. Whoever left isn't counted any more; the Boss leaving
    // ends the round for the Survivors.
    const ids = new Set(people.map((p) => p.id))
    for (const id of [...this.hp.keys()]) if (!ids.has(id)) this.hp.delete(id)
    if (!ids.has(this.bossId)) return this._end('s')
    // Someone who joined mid-round sits it out (down) until the next one.
    for (const p of people) if (p.id !== this.bossId && !this.hp.has(p.id)) this.hp.set(p.id, 0)
    const boss = this._boss(people)
    // Survivor bots shoot the Boss.
    this._botFire -= dt
    if (this._botFire <= 0) {
      this._botFire = BOT_FIRE
      for (const p of people) {
        if (!p.bot || !this._alive(p.id) || !boss) continue
        if (Math.hypot(boss.x - p.x, boss.z - p.z) < BOT_RANGE) this.hurtBoss(BOT_DMG)
      }
    }
    // A bot Boss smashes and roars.
    if (boss?.bot) {
      this._botSmash -= dt
      this._botRoar -= dt
      const near = people.filter((p) => this._alive(p.id) && Math.hypot(p.x - boss.x, p.z - boss.z) < SMASH_R * 0.85)
      if (near.length && this._botSmash <= 0) {
        this._botSmash = SMASH_CD * 1.3
        for (const p of near) this.hurtSurvivor(p.id, SMASH_DMG)
        this._swingFx(boss)
      }
      const roarable = people.some((p) => this._alive(p.id) && Math.hypot(p.x - boss.x, p.z - boss.z) < ROAR_R * 0.7)
      if (roarable && this._botRoar <= 0) {
        this._botRoar = ROAR_CD * 1.2
        this._roar(boss)
      }
    }
    this.left -= dt
    if (this.bossHp <= 0) this._end('s')
    else if (!people.some((p) => this._alive(p.id))) this._end('b')
    else if (this.left <= 0) this._end('s')
  }

  _begin(people) {
    this.phase = 'play'
    this.left = ROUND_S
    this.hp.clear()
    this.slowed.clear()
    let pick
    if (!this.s.net || this.s.net.closed) {
      // Alone: you on odd rounds, a bot on even ones.
      const bots = people.filter((p) => p.bot)
      pick = this.round % 2 === 1 || !bots.length ? people.find((p) => p.id === this.myId) : bots[Math.floor(Math.random() * bots.length)]
    } else {
      const real = people.filter((p) => !p.bot)
      const fewest = Math.min(...real.map((p) => this.turns.get(p.id) || 0))
      const pool = real.filter((p) => (this.turns.get(p.id) || 0) === fewest)
      pick = pool[Math.floor(Math.random() * pool.length)]
    }
    if (!pick) pick = people[0]
    this.bossId = pick.id
    this.turns.set(pick.id, (this.turns.get(pick.id) || 0) + 1)
    let max = BOSS_HP_BASE
    for (const p of people) {
      if (p.id === this.bossId) continue
      this.hp.set(p.id, SURVIVOR_HP)
      max += p.bot ? BOSS_HP_BOT : BOSS_HP_REAL
    }
    this.bossMax = max
    this.bossHp = max
    this._botSmash = 2
    this._botRoar = 6
  }

  _end(winner) {
    this.phase = 'end'
    this.left = END_S
    this.winner = winner
  }

  // --- hits (where it runs) ---

  hurtBoss(dmg) {
    if (this.phase !== 'play') return
    this.bossHp = Math.max(0, this.bossHp - Math.min(MAX_HIT, Math.max(0, dmg)))
  }

  hurtSurvivor(id, dmg) {
    if (this.phase !== 'play' || !this._alive(id)) return
    this.hp.set(id, Math.max(0, this.hp.get(id) - dmg))
  }

  _roar(boss) {
    for (const p of this._people()) {
      if (!this._alive(p.id)) continue
      if (Math.hypot(p.x - boss.x, p.z - boss.z) <= ROAR_R) this.slowed.set(p.id, ROAR_SLOW_S)
    }
  }

  // A guest's shot, smash or roar (BuildSurvival._applyRemoteHits).
  remoteHit(h) {
    const id = String(h.id).slice(1)
    const by = String(h.by || '')
    if (this.phase !== 'play' || !by) return
    if (id === 'roar') {
      if (by === this.bossId) {
        const boss = this._boss()
        if (boss) this._roar(boss)
      }
    } else if (id === this.bossId && by !== this.bossId) {
      if (this._alive(by)) this.hurtBoss(Number(h.dmg) || 0)
    } else if (by === this.bossId) {
      this.hurtSurvivor(id, SMASH_DMG)
    }
  }

  // --- my actions ---

  // A click (SurvivalGuns.tryFire). -> true when it isn't a gun shot: the
  // Boss's smash, or nothing at all while down.
  fireClick() {
    if (this.meBoss) {
      this.smash()
      return true
    }
    return this.meDown
  }

  smash() {
    const now = performance.now() / 1000
    if (now - this._smashAt < SMASH_CD) return false
    this._smashAt = now
    const s = this.s
    const me = s.bodyPos()
    const yaw = s.bm._yaw
    const fx = -Math.sin(yaw)
    const fz = -Math.cos(yaw)
    let hit = 0
    for (const p of this._people()) {
      if (!this._alive(p.id)) continue
      const dx = p.x - me.x
      const dz = p.z - me.z
      const d = Math.hypot(dx, dz)
      if (d > SMASH_R || Math.abs(p.y - me.y) > 3 || (d > 0.8 && (dx * fx + dz * fz) / d < 0.2)) continue
      hit++
      if (this.runs) this.hurtSurvivor(p.id, SMASH_DMG)
      else s.net.queueHit(`s${p.id}`, SMASH_DMG)
    }
    try { audioEngine.playMelee?.() } catch { /* no sound */ }
    s._shake?.(hit ? 8 : 3)
    if (hit) s._hitFeedback?.({ amount: SMASH_DMG })
    return true
  }

  // The Class Power key: the Boss's roar. -> true when it was mine to use
  // (so the key does nothing else).
  power() {
    if (!this.meBoss) return false
    if (this._roarLeft > 0) {
      this.s._message(t('zbRoarCooling', { n: Math.ceil(this._roarLeft) }), 1.5)
      return true
    }
    this._roarLeft = ROAR_CD
    if (this.runs) this._roar(this.s.bodyPos())
    else this.s.net.queueHit('sroar', 0)
    try { audioEngine.playZombieScream?.(0) } catch { /* no sound */ }
    this.s._message(t('zbRoared'), 2)
    this.s._shake?.(6)
    return true
  }

  // My shot (SurvivalGuns.shoot): the Boss, if the ray finds it.
  shoot(ray, reach, damage) {
    if (this.phase !== 'play' || this.meBoss || this.meDown) return false
    const boss = this._boss()
    if (!boss) return false
    const B = this.s.B
    const half = 0.4 * BOSS_SCALE
    const box = new THREE.Box3(new THREE.Vector3((boss.x - half) * B, boss.y * B, (boss.z - half) * B), new THREE.Vector3((boss.x + half) * B, (boss.y + MOB_HEIGHT * BOSS_SCALE) * B, (boss.z + half) * B))
    const hit = new THREE.Vector3()
    if (!ray.intersectBox(box, hit) || hit.distanceTo(ray.origin) > reach) return false
    if (this.runs) this.hurtBoss(damage)
    else {
      this.s.net.queueHit(`s${this.bossId}`, Math.min(MAX_HIT, damage))
      // Shown at once here; the host's number comes back in its sync.
      this.bossHp = Math.max(0, this.bossHp - Math.min(MAX_HIT, damage))
    }
    return true
  }

  _swingFx(boss) {
    const me = this.s.bodyPos()
    if (Math.hypot(me.x - boss.x, me.z - boss.z) < 20) {
      try { audioEngine.playZombieAttack?.(1.4) } catch { /* no sound */ }
    }
  }

  // --- bots ---

  _fillBots(want) {
    while (this.bots.size > want) this._removeBot([...this.bots.keys()].pop())
    while (this.bots.size < want) {
      const me = this.s.bodyPos()
      this._addBot(`b${++this._botN}`, { ...this.s._botSpot(me, 6, 14), n: this._botN })
    }
  }

  _addBot(id, { x, y, z, n }) {
    const B = this.s.B
    const name = BOT_NAMES[(n - 1) % BOT_NAMES.length]
    const group = new THREE.Group()
    group.add(nameTag(name, B))
    this.s.bm.scene.add(group)
    const bot = { id, n, name, x, y, z, tx: x, ty: y, tz: z, vy: 0, yaw: 0, tyaw: 0, walk: 0, heading: Math.random() * Math.PI * 2, turnIn: 0, strafe: Math.random() < 0.5 ? 1 : -1, group, human: null, zombie: null }
    this.bots.set(id, bot)
    return bot
  }

  _removeBot(id) {
    const b = this.bots.get(id)
    if (!b) return
    this.bots.delete(id)
    this.hp.delete(id)
    this.s.bm.scene.remove(b.group)
    disposeTree(b.group)
  }

  _body(skin) {
    const B = this.s.B
    const body = buildTexturedCharacter(skin)
    const sc = (MOB_HEIGHT * B) / 32
    body.scale.setScalar(sc)
    body.position.y = 2 * sc
    body.userData.sc = sc
    return body
  }

  _sizeBoss(body, boss) {
    const sc = body.userData.sc * (boss ? BOSS_SCALE : 1)
    if (body.scale.x !== sc) {
      body.scale.setScalar(sc)
      body.position.y = 2 * sc
    }
  }

  // A Survivor bot keeps BOT_KEEP away from the Boss (circling it); a
  // Boss bot goes for the nearest Survivor still up; down ones lie still.
  _moveBot(b, dt) {
    const s = this.s
    let dx = 0
    let dz = 0
    const playing = this.phase === 'play'
    const isBoss = playing && b.id === this.bossId
    if (playing && !isBoss && !this._alive(b.id)) {
      b.vy -= GRAVITY * dt
      b.y += b.vy * dt
      const under = s._groundUnder(b.x, b.y + 0.05, b.z)
      if (b.y <= under) {
        b.y = under
        b.vy = 0
      }
      b.ty = b.y
      return
    }
    if (playing) {
      const people = this._people()
      if (isBoss) {
        let best = null
        let bestD = Infinity
        for (const p of people) {
          if (!this._alive(p.id)) continue
          const d = Math.hypot(p.x - b.x, p.z - b.z)
          if (d < bestD) {
            bestD = d
            best = p
          }
        }
        if (best && bestD > 1.2) {
          dx = (best.x - b.x) / bestD
          dz = (best.z - b.z) / bestD
        }
        if (best) b.tyaw = Math.atan2(best.x - b.x, best.z - b.z)
      } else {
        const boss = this._boss(people)
        if (boss) {
          const d = Math.hypot(boss.x - b.x, boss.z - b.z) || 1
          const ax = (boss.x - b.x) / d
          const az = (boss.z - b.z) / d
          const toward = d < BOT_KEEP[0] ? -1 : d > BOT_KEEP[1] ? 1 : 0
          b.turnIn -= dt
          if (b.turnIn <= 0) {
            b.strafe = -b.strafe
            b.turnIn = 2 + Math.random() * 3
          }
          dx = ax * toward + -az * b.strafe * 0.7
          dz = az * toward + ax * b.strafe * 0.7
          const len = Math.hypot(dx, dz) || 1
          dx /= len
          dz /= len
          b.tyaw = Math.atan2(ax, az)
        }
      }
    }
    if (!dx && !dz && !playing) {
      b.turnIn -= dt
      if (b.turnIn <= 0) {
        b.heading = Math.random() * Math.PI * 2
        b.turnIn = 2 + Math.random() * 3
      }
      dx = Math.cos(b.heading) * 0.5
      dz = Math.sin(b.heading) * 0.5
    }
    const speed = (isBoss ? BOT_BOSS_SPEED : BOT_SPEED) * (this.slowed.has(b.id) ? SLOW_MULT : 1)
    const ground = s._groundUnder(b.x, b.y + 0.05, b.z)
    const onGround = b.y <= ground + 0.01
    for (const [ax, az] of [[dx, 0], [0, dz]]) {
      if (!ax && !az) continue
      const nx = b.x + ax * speed * dt
      const nz = b.z + az * speed * dt
      const cx = Math.floor(nx + Math.sign(ax) * 0.3)
      const cz = Math.floor(nz + Math.sign(az) * 0.3)
      const fy = Math.floor(b.y + 0.05)
      if (s._solid(cx, fy, cz) || s._solid(cx, fy + 1, cz)) {
        if (onGround && !s._solid(cx, fy + 1, cz) && !s._solid(cx, fy + 2, cz)) b.vy = JUMP
        else b.turnIn = 0
        continue
      }
      // Never off the map's edge.
      if (!s._hasFloor(nx, b.y + 0.05, nz)) {
        b.turnIn = 0
        continue
      }
      b.x = nx
      b.z = nz
    }
    b.vy -= GRAVITY * dt
    b.y += b.vy * dt
    const under = s._groundUnder(b.x, Math.max(b.y, ground) + 0.05, b.z)
    if (b.y <= under) {
      b.y = under
      b.vy = 0
    }
    if (!playing && (dx || dz)) b.tyaw = Math.atan2(dx, dz)
    b.tx = b.x
    b.ty = b.y
    b.tz = b.z
  }

  _drawBot(b, dt) {
    const B = this.s.B
    const k = 1 - Math.exp(-FOLLOW * dt)
    if (!this.runs) {
      b.x += (b.tx - b.x) * k
      b.y += (b.ty - b.y) * k
      b.z += (b.tz - b.z) * k
    }
    let dy = b.tyaw - b.yaw
    dy = Math.atan2(Math.sin(dy), Math.cos(dy))
    b.yaw += dy * k
    const ox = b.group.position.x / B
    const oz = b.group.position.z / B
    b.group.position.set(b.x * B, b.y * B, b.z * B)
    b.group.rotation.y = b.yaw
    if (this._skins && !b.human) {
      if (this._skins.human) b.group.add(b.human = this._body(this._skins.human))
      if (this._skins.zombie) b.group.add(b.zombie = this._body(this._skins.zombie))
    }
    const isBoss = this.phase === 'play' && b.id === this.bossId
    const down = this.phase === 'play' && !isBoss && !this._alive(b.id)
    if (b.human) {
      b.human.visible = !isBoss
      b.human.rotation.x = down ? -Math.PI / 2 : 0
    }
    if (b.zombie) {
      b.zombie.visible = isBoss
      this._sizeBoss(b.zombie, true)
    }
    // The name tag rides above the Boss's head.
    const tag = b.group.children[0]
    if (tag) tag.position.y = (isBoss ? MOB_HEIGHT * BOSS_SCALE + 0.4 : MOB_HEIGHT + 0.4) * B
    const body = isBoss ? b.zombie : b.human
    const lp = body?.limbPivots
    if (lp && !down) {
      const speed = dt > 0 ? Math.hypot(b.x - ox, b.z - oz) / dt : 0
      b.walk += dt * Math.min(speed, 8) * 3.2
      const swing = Math.sin(b.walk) * Math.min(1, speed / 2) * 0.7
      lp.legR.rotation.x = swing
      lp.legL.rotation.x = -swing
      if (isBoss) {
        lp.armR.rotation.x = -Math.PI / 2 + swing * 0.2
        lp.armL.rotation.x = -Math.PI / 2 - swing * 0.2
      } else {
        // Survivors hold their arms up, aiming.
        lp.armR.rotation.x = this.phase === 'play' ? -Math.PI / 2 : -swing
        lp.armL.rotation.x = this.phase === 'play' ? -Math.PI / 2.4 : swing
      }
    }
  }

  // The other players: the Boss wears a giant zombie body, a downed
  // Survivor lies on the ground.
  _dressPlayers() {
    for (const [pid, p] of this.s.net?.players || []) {
      const isBoss = this.phase === 'play' && pid === this.bossId
      const down = this.phase === 'play' && !isBoss && !this._alive(pid)
      if (isBoss && !p.zbBody && this._skins?.zombie && p.body) {
        p.zbBody = this._body(this._skins.zombie)
        this._sizeBoss(p.zbBody, true)
        p.group.add(p.zbBody)
      }
      if (p.body) {
        p.body.visible = !isBoss
        if (down || p._zbDown) p.body.rotation.x = down ? -Math.PI / 2 : 0
        p._zbDown = down
      }
      if (p.zbBody) {
        p.zbBody.visible = isBoss
        const lp = p.zbBody.limbPivots
        if (lp && p.body?.limbPivots) {
          lp.legR.rotation.x = p.body.limbPivots.legR.rotation.x
          lp.legL.rotation.x = p.body.limbPivots.legL.rotation.x
          lp.armR.rotation.x = -Math.PI / 2
          lp.armL.rotation.x = -Math.PI / 2
        }
      }
    }
  }

  // --- what happened, shown on every screen ---

  _events() {
    const s = this.s
    const was = this._was
    const boss = this.meBoss
    const hp = this.hp.get(this.myId) ?? SURVIVOR_HP
    if (this.phase !== was.phase || this.round !== was.round) {
      if (this.phase === 'wait') s._message(t('zbGetReady'), 4)
      else if (this.phase === 'play') {
        // A new round: a full gun for the Survivors.
        if (!boss && Number.isFinite(s.mag)) {
          s.mag = s.magSize()
          s.reserve = s._startReserve()
        }
        const name = this._boss()?.nick || '?'
        s._message(boss ? t('zbYouAreBoss', { key: this._roarKey() }) : t('zbBossIs', { name }), 5)
      } else if (this.phase === 'end') this._roundOver(was.boss)
      was.hp = hp
      s._renderHud()
    } else if (this.phase === 'play' && !boss && hp < was.hp) {
      try { audioEngine.playPlayerHurt?.() } catch { /* no sound */ }
      s._shake?.(10)
      this._hitUntil = performance.now() + 250
      if (hp <= 0) s._message(t('zbYouAreDown'), 4)
      s._renderHud()
    }
    was.phase = this.phase
    was.round = this.round
    was.hp = hp
    was.boss = boss || (this.phase === 'end' && was.boss)
    if (this.phase === 'wait') was.boss = false
  }

  _roarKey() {
    if (this.s.bm.touch?.enabled) return t('coopKeyTouch')
    return t('zbRoarKey')
  }

  _roundOver(wasBoss) {
    const game = this.s.bm.game
    const won = (this.winner === 'b' && wasBoss) || (this.winner === 's' && !wasBoss)
    const coins = !won ? 0 : wasBoss ? BOSS_WIN_COINS : SURVIVOR_WIN_COINS
    if (coins && game) {
      game.coins = (game.coins || 0) + coins
      game._playStats?.countCoins?.('bankIn', 'wins', coins)
      saveShopProgress(game)
      game._renderCurrencyBar?.()
    }
    const key = this.winner === 'b' ? (won ? 'zbBossWinsYou' : 'zbBossWins') : (won ? 'zbSurvivorsWinYou' : 'zbSurvivorsWin')
    this.s._message(t(key, { n: coins }), END_S - 1)
  }

  _renderBar() {
    const on = this.phase === 'play' && !!this.bossId && !this.s.dead
    this._bar.style.display = on ? 'flex' : 'none'
    document.body.classList.toggle('zboss-on', on)
    if (!on) return
    const name = this.meBoss ? t('zbBarYou') : t('zbBar', { name: this._boss()?.nick || '?' })
    const label = this._bar.firstChild
    if (label.textContent !== name) label.textContent = name
    this._bar.querySelector('i').style.width = `${Math.max(0, Math.min(100, (this.bossHp / (this.bossMax || 1)) * 100))}%`
  }

  // The line at the top of the screen.
  hudText() {
    const time = `${Math.floor(this.left / 60)}:${String(Math.floor(this.left % 60)).padStart(2, '0')}`
    const mode = t('topBarModeZombieBoss')
    if (this.phase === 'wait') return `${mode} · ${t('zbStartsIn', { n: Math.ceil(this.left) })}`
    const people = this._people()
    const up = this._survivors(people).filter((p) => this._alive(p.id)).length
    const all = this._survivors(people).length
    // (The Boss: the bar already says so.)
    const mine = this.meBoss ? '' : ` · ${t('zbYourHp', { n: Math.ceil(this.hp.get(this.myId) ?? 0) })}`
    return `${mode} · ${t('zbCounts', { up, all })}${mine} · ${time}`
  }

  // --- the server ---

  snapshot() {
    const bots = {}
    for (const b of this.bots.values()) bots[b.id] = { x: +b.x.toFixed(2), y: +b.y.toFixed(2), z: +b.z.toFixed(2), h: +b.tyaw.toFixed(2), n: b.n }
    const hp = {}
    for (const [id, v] of this.hp) hp[id === 'me' ? this.myId : id] = Math.round(v)
    const sl = {}
    for (const [id, v] of this.slowed) sl[id === 'me' ? this.myId : id] = +v.toFixed(1)
    return { ph: this.phase, t: +this.left.toFixed(1), r: this.round, w: this.winner, b: this.bossId === 'me' ? this.myId : this.bossId, bh: Math.round(this.bossHp), bm: Math.round(this.bossMax), hp, sl, bots }
  }

  applySnapshot(d) {
    if (!d || typeof d !== 'object') return
    this.phase = ['wait', 'play', 'end'].includes(d.ph) ? d.ph : 'wait'
    this.left = Number(d.t) || 0
    this.round = Number(d.r) || 1
    this.winner = d.w === 'b' || d.w === 's' ? d.w : ''
    this.bossId = typeof d.b === 'string' && ID_RE.test(d.b) ? d.b : ''
    this.bossMax = Math.max(1, Number(d.bm) || 1)
    this.bossHp = Math.max(0, Math.min(this.bossMax, Number(d.bh) || 0))
    this.hp = new Map(Object.entries(d.hp || {}).filter(([id]) => ID_RE.test(id)).map(([id, v]) => [id, Math.max(0, Number(v) || 0)]))
    this.slowed = new Map(Object.entries(d.sl || {}).filter(([id]) => ID_RE.test(id)).map(([id, v]) => [id, Math.max(0, Number(v) || 0)]))
    const seen = new Set()
    for (const [id, v] of Object.entries(d.bots || {})) {
      if (!/^b\d{1,4}$/.test(id) || !v) continue
      seen.add(id)
      const b = this.bots.get(id) || this._addBot(id, { x: v.x, y: v.y, z: v.z, n: Number(v.n) || 1 })
      b.tx = v.x
      b.ty = v.y
      b.tz = v.z
      b.tyaw = Number(v.h) || 0
      this._botN = Math.max(this._botN, Number(id.slice(1)))
    }
    for (const id of [...this.bots.keys()]) if (!seen.has(id)) this._removeBot(id)
  }

  dispose() {
    for (const id of [...this.bots.keys()]) this._removeBot(id)
    for (const p of this.s.net?.players?.values?.() || []) {
      if (p.zbBody) {
        p.group.remove(p.zbBody)
        disposeTree(p.zbBody)
        p.zbBody = null
      }
      if (p.body) {
        p.body.visible = true
        p.body.rotation.x = 0
      }
    }
    const tm = this.s.bm.tryMode
    tm.speedMult = this._baseSpeed
    tm.jumpMult = 1
    if (tm._gun && this._hidGun) tm._gun.visible = true
    this._vignette.remove()
    this._bar.remove()
    document.body.classList.remove('zboss-on')
  }
}

function disposeTree(root) {
  root.traverse((o) => {
    if (!o.isMesh && !o.isSprite) return
    o.geometry?.dispose?.()
    for (const m of [].concat(o.material)) {
      if (o.isSprite) m.map?.dispose?.()
      m.dispose?.()
    }
  })
}
