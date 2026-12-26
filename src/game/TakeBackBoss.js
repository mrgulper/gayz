// Take Back the City, batch 4 (2026-12-25): The Blackout, the last boss. The
// owner's answers: it comes at the end of EVERY city (the city never ends),
// it walks from street to street and puts your lights out, and if you lose it
// leaves, the streets it took stay dark, and it comes back with the health it
// had left plus a bit more. Owned by TakeBack (`takeBack.boss`).
//
// - All ten streets lit: after FIRST_S it walks in. It goes to the nearest lit
//   street, stands at the power box and eats the light for EAT_S seconds, then
//   that street is dark (what you built there breaks) and it goes on.
// - While it eats, every hit counts WEAK times (`zb.tbWeak`,
//   SurvivalZombies.damageZombie). Hurt it by LET_GO of its health there and
//   it lets go: that street stays lit, and it drops bullets and coins.
// - Beaten: every light it took comes back on, what it broke stands again, a
//   prize, and the next city can start (TakeBackCity.ask).
// - The whole city dark, or you go down (all of you, online): it leaves.
// - It's one of BossMoves' bosses (`made`, i = BLACKOUT), so the slam, the
//   rocks, the calls for help, the health bar and the trip to everyone else
//   online are the same as theirs; only where it walks is decided here (step).
//   Its lamps and cables are put on it here too (wear): one lamp lights up for
//   every street it has eaten.
// - Kept in TakeBackBuild's save (`boss: { c: which city, hp: 0-1, won }`).
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { bossLook, wearBoss } from './BossMoves.js'
import { BLACKOUT } from './BossPlans.js'
import { CHEST_LOOT } from './BuildSurvival.js'
import { ammoFor } from './PlayWeapons.js'
import { keepUnknown, storedObject } from './KeepUnknown.js'
import { BUILT_KEY } from './TakeBackBuild.js'
import { lookOf } from './TakeBackCity.js'
import { STREETS, streetAt } from './TakeBack.js'

// Guessed numbers, tried with a robot.
export const BOSS = {
  hp: 3600,
  friend: 0.6, // this much more health for each friend
  back: 0.1, // it comes back with this much more than it had left
  first: 14, // seconds from the last street lit to the boss
  again: 22, // ...from starting a game, or from winning the streets back
  eat: 10,
  weak: 2,
  letGo: 0.12,
  speed: 3.2,
  angry: 1.35, // faster from half its health on
  size: 3,
  call: 2,
  coins: 400, // in the first city, and so much more each city
  coinsMore: 100,
}
const WARN_S = 8
const LOOT_EVERY = 0.2 // a lamp breaks off (bullets, coins) each time it loses this much
const NEAR = 34 // it walks in about this far from you
const HIGH = 6 // blocks of open air it needs
const LAMPS = 10
const MAP = 122 // blocks across the city
const AMBER = 0xffc531
// How it looks in each kind of city (TakeBackCity.LOOK; '' = the first city):
// its skin, the light it eats, its two cables, and what's on its head. The
// skin goes to everyone with the boss itself, so that says which one it is.
const SKINS = {
  '': { color: '#5a6072', light: AMBER, wires: [0x2f6aa8, 0x7a1c18], hat: '' },
  fog: { color: '#8fa39a', light: 0x9dffe0, wires: [0x2b6b5c, 0xc8d4cc], hat: 'cone' },
  red: { color: '#7a2a2a', light: 0xff5a3a, wires: [0x1c1c22, 0xd9a13a], hat: 'crown' },
  snow: { color: '#b9d4e8', light: 0x6fd0ff, wires: [0x2a4f8f, 0xf2f7fb], hat: 'party' },
  night: { color: '#4a3a78', light: 0xd48aff, wires: [0x39d98a, 0x231a3d], hat: 'propeller' },
  dust: { color: '#a5824f', light: 0xffa040, wires: [0x5e3a1c, 0x2f7f86], hat: 'chicken' },
}
const skinOf = (color) => Object.values(SKINS).find((q) => q.color === color) || SKINS['']
const PARTS = ['', 'walk', 'eat']

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// What's kept: how much health it had left in this city, and if it's beaten.
export function loadBoss(city, raw = localStorage.getItem(BUILT_KEY)) {
  const v = storedObject(raw).boss
  if (!v || typeof v !== 'object' || v.c !== city) return { hp: 1, won: false }
  const hp = Number(v.hp)
  return { hp: hp > 0 && hp <= 1 ? hp : 1, won: v.won === true }
}

// The streets as a giant sees them: the cells with open air 3 wide and HIGH
// tall. Nothing built up there moves, so once a fight is enough.
class GiantMap {
  constructor(s) {
    this.s = s
    this.open = new Map()
    this.room = new Map()
  }

  _open(x, z) {
    const key = x * 1000 + z
    let v = this.open.get(key)
    if (v !== undefined) return v
    const { s } = this
    v = !!streetAt(x, z) && s._solid(x, -1, z)
    for (let y = 0; v && y < HIGH; y++) if (s._solid(x, y, z)) v = false
    this.open.set(key, v)
    return v
  }

  fits(x, z) {
    const key = x * 1000 + z
    let v = this.room.get(key)
    if (v !== undefined) return v
    v = true
    for (let a = -1; v && a <= 1; a++) for (let b = -1; v && b <= 1; b++) v = this._open(x + a, z + b)
    this.room.set(key, v)
    return v
  }

  // Looks at the city a bit at a time while the warning is up, so the game
  // doesn't stop for a moment when it walks in.
  warm(n) {
    this._i ||= 0
    for (const end = Math.min(MAP * MAP, this._i + n); this._i < end; this._i++) this.fits((this._i % MAP) - MAP / 2, Math.floor(this._i / MAP) - MAP / 2)
  }

  // The cell it fits in that's closest to (x, z), at least `min` away.
  near(x, z, min = 0, r = 9) {
    const cx = Math.floor(x)
    const cz = Math.floor(z)
    let best = null
    let bd = Infinity
    for (let a = -r; a <= r; a++) {
      for (let b = -r; b <= r; b++) {
        const d = Math.hypot(a, b)
        if (d < min || d >= bd || !this.fits(cx + a, cz + b)) continue
        bd = d
        best = [cx + a, cz + b]
      }
    }
    return best
  }

  // Every cell it can walk to from here: "x,z" -> the one before it.
  from([x, z]) {
    const back = new Map([[`${x},${z}`, null]])
    const line = [[x, z, 0]]
    const far = new Map([[`${x},${z}`, 0]])
    for (let i = 0; i < line.length; i++) {
      const [a, b, d] = line[i]
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const key = `${a + ox},${b + oz}`
        if (back.has(key) || !this.fits(a + ox, b + oz)) continue
        back.set(key, [a, b])
        far.set(key, d + 1)
        line.push([a + ox, b + oz, d + 1])
      }
    }
    return { back, far }
  }

  // Straight from one to the other without leaving the open?
  clear([ax, az], [bx, bz]) {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) * 2))
    for (let i = 1; i <= n; i++) if (!this.fits(Math.round(ax + ((bx - ax) * i) / n), Math.round(az + ((bz - az) * i) / n))) return false
    return true
  }
}

export class TakeBackBoss {
  static BOSS = BOSS

  constructor(takeBack) {
    this.k = takeBack
    this.s = takeBack.s
    this.clearFight()
    const kept = takeBack.starter ? loadBoss(takeBack.city.n) : { hp: 1, won: false }
    this.left = kept.hp
    this.won = kept.won
    this.wait = BOSS.again
    this.balls = []
  }

  clearFight() {
    this.on = false
    this.zb = null
    this.part = ''
    this.at = null // the street it's going to, or eating
    this.p = 0
    this.eaten = []
    this.broke = []
    this.path = null
    this.warned = false
    this.map = null
  }

  // The whole city is lit and it hasn't been beaten: it's here, or coming.
  get due() {
    return this.on || (!this.won && this.k.allLit)
  }

  keep() {
    if (!this.k.starter) return
    try {
      const old = storedObject(localStorage.getItem(BUILT_KEY))
      localStorage.setItem(BUILT_KEY, JSON.stringify(keepUnknown(old, { boss: { c: this.k.city.n, hp: Math.round(Math.max(0.01, this.left) * 1000) / 1000, won: this.won } })))
    } catch { /* storage full */ }
  }

  // A new city (TakeBackCity.start): a new one, healthy.
  newCity() {
    this.clearFight()
    this.left = 1
    this.won = false
    this.wait = BOSS.first
  }

  // The last street was lit just now (TakeBack._wholeCity).
  soon() {
    this.wait = BOSS.first
    this.warned = false
  }

  get prize() {
    return { coins: BOSS.coins + BOSS.coinsMore * this.k.city.extra, gems: this.k.city.gems() }
  }

  // --- every frame (TakeBack.update) ---

  update(dt) {
    const { k, s } = this
    if (this.zb && !s.zombies.includes(this.zb)) this.zb = null
    if (k.mirror) this.zb ||= this._find()
    else if (this.on && !this.zb) this.leave('gone') // (the owner cleared the zombies)
    else if (!this.on) this._clock(dt)
    this._glow(dt)
  }

  _find() {
    return this.s.zombies.find((z) => z.made?.i === BLACKOUT) || null
  }

  _clock(dt) {
    const { k } = this
    if (this.won || !k.allLit || k.job || !k._around()) return
    this.wait -= dt
    if (!this.warned && this.wait <= WARN_S) {
      this.warned = true
      k.tell('bsoon')
      this.map = new GiantMap(this.s)
    }
    this.map?.warm(60)
    if (this.wait <= 0) this.come()
  }

  // --- it comes ---

  come() {
    const { k, s } = this
    const map = (this.map ||= new GiantMap(s))
    const at = this._door()
    if (!at) {
      // (Walled in somehow: it tries again.)
      this.wait = BOSS.again
      return false
    }
    const full = Math.round(BOSS.hp * k.city.bossHp * (1 + BOSS.friend * (k.players - 1)))
    const skin = SKINS[lookOf(k.city.n) || ''] || SKINS['']
    const plan = { i: BLACKOUT, n: 'The Blackout', body: 'brute', color: skin.color, hat: skin.hat, size: BOSS.size, hp: full, speed: 1, hit: k.city.dmg, slam: 1, throw: 'rock', call: BOSS.call, rage: 1, an: 0, c: [0, 0, 0] }
    const zb = s._makeZombie(++s._zid, at[0] + 0.5, 0, at[1] + 0.5, full, true, null, bossLook(plan))
    // (_makeZombie has put it in the list: once more and it does everything twice.)
    this.clearFight()
    this.map = map
    this.on = true
    this.zb = zb
    zb.health = full * (this.left < 1 ? Math.min(1, this.left + BOSS.back) : 1)
    zb.maxHealth = full
    zb.tb = BLACKOUT
    wearBoss(s, zb, plan)
    this.left = zb.health / full
    this._lootAt = this.left - LOOT_EVERY
    k.tell('bcome', this._streetNo(streetAt(...at) || STREETS[0].id))
    this.next()
    return true
  }

  // Where it walks in: near you, but not in your face, and from there it can
  // reach a power box.
  _door() {
    const ps = this.k._players()
    if (!ps.length) return null
    const box = STREETS.map((q) => this.map.near(q.x, q.z, 1.9)).find(Boolean)
    if (!box) return null
    let best = null
    let bs = Infinity
    for (const key of this.map.from(box).far.keys()) {
      const [x, z] = key.split(',').map(Number)
      const d = Math.min(...ps.map((p) => Math.hypot(p.x - x, p.z - z)))
      if (d < NEAR * 0.7) continue
      const score = Math.abs(d - NEAR) + Math.random() * 6
      if (score < bs) {
        bs = score
        best = [x, z]
      }
    }
    return best
  }

  _streetNo(id) {
    return Math.max(0, STREETS.findIndex((q) => q.id === id))
  }

  // --- where it goes ---

  // The closest lit street by foot; not the one it just let go of, if there's
  // another one.
  next(skip = null) {
    const { k, zb } = this
    this.part = 'walk'
    this.p = 0
    zb.tbWeak = 0
    const was = this.at
    const here = this.map.near(zb.x, zb.z)
    const walk = here && this.map.from(here)
    let best = null
    if (walk) {
      for (const q of STREETS) {
        if (!k.own.has(q.id)) continue
        const cell = this.map.near(q.x, q.z, 1.9)
        const d = cell ? walk.far.get(cell.join()) : undefined
        if (d === undefined) continue
        const score = d + (q.id === skip ? 1000 : 0)
        if (!best || score < best.score) best = { score, id: q.id, cell }
      }
    }
    if (!best && k.won) {
      // (No way there on foot, after a big push say: straight to the nearest.)
      const q = STREETS.filter((o) => k.own.has(o.id)).sort((a, b) => Math.hypot(a.x - zb.x, a.z - zb.z) - Math.hypot(b.x - zb.x, b.z - zb.z) || 0)[0]
      best = { id: q.id, cell: this.map.near(q.x, q.z, 1.9) || [q.x + 2, q.z] }
    }
    if (!best) {
      this.leave('dark')
      return
    }
    this.at = best.id
    const path = []
    for (let c = best.cell; c; c = walk?.back.get(c.join())) path.push(c)
    this.path = path.reverse()
    if (was) k._paint(was)
    k._paint(this.at)
  }

  // One turn of it on the host (BossMoves.hostStep). -> true: something else
  // is moving it (the owner's God Hand). best: squared blocks to the nearest
  // player.
  step(zb, dt, best) {
    const { k, s } = this
    if (zb !== this.zb || !this.on) return false
    if (zb.god || zb.fling) {
      this.path = null
      return true
    }
    // (_updateZombie isn't asked, so its burning and freezing count down here.)
    if (zb.burn > 0) {
      zb.burn -= dt
      zb.health -= 8 * dt
    }
    zb.bubble = null
    const cold = zb.frozen > 0
    if (cold) zb.frozen -= dt
    this.left = Math.max(0, zb.health / zb.maxHealth)
    if (this.left <= this._lootAt && zb.health > 0) {
      this._lootAt -= LOOT_EVERY
      this._drop()
    }
    let speed = 0
    if (k._around()) {
      const free = s.madeBosses.attack(zb, dt, Math.sqrt(best))
      for (const o of s.zombies) if (o.callOf === BLACKOUT) o.noSun = true
      if (!this.path) {
        zb.y = 0
        this.next()
      }
      if (!this.on) return false
      if (this.part === 'eat') this._eat(dt)
      else if (free) speed = this._walk(dt, BOSS.speed * (zb.made.an ? BOSS.angry : 1) * (cold ? 0.5 : 1))
    }
    zb.monster?.update(dt, speed)
    this._red(zb)
    return false
  }

  _walk(dt, speed) {
    const { zb, path } = this
    // The farthest cell it can go straight to: no zigzag from cell to cell.
    const here = [Math.floor(zb.x), Math.floor(zb.z)]
    while (path.length > 1 && (Math.hypot(path[0][0] + 0.5 - zb.x, path[0][1] + 0.5 - zb.z) < 0.7 || this.map.clear(here, path[1]))) path.shift()
    const [x, z] = path[0]
    const dx = x + 0.5 - zb.x
    const dz = z + 0.5 - zb.z
    const d = Math.hypot(dx, dz)
    if (d < 0.25) {
      if (path.length > 1) path.shift()
      else this._startEating()
      return 0
    }
    const go = Math.min(d, speed * dt)
    zb.x += (dx / d) * go
    zb.z += (dz / d) * go
    this._turn(Math.atan2(dx, dz), dt)
    return speed
  }

  _turn(to, dt) {
    const g = this.zb.group.rotation
    g.y += Math.atan2(Math.sin(to - g.y), Math.cos(to - g.y)) * (1 - Math.exp(-5 * dt))
  }

  // --- eating a street's light ---

  _startEating() {
    const { zb, k } = this
    this.part = 'eat'
    this.p = 0
    this.hpAt = zb.health
    zb.tbWeak = BOSS.weak
    k.tell('beat', this._streetNo(this.at))
    k._paint(this.at)
  }

  _eat(dt) {
    const { zb, k } = this
    const b = k.boxes.get(this.at)
    if (b) this._turn(Math.atan2(b.q.x + 0.5 - zb.x, b.q.z + 0.5 - zb.z), dt)
    if (this.hpAt - zb.health >= BOSS.letGo * zb.maxHealth) {
      const id = this.at
      this._drop()
      k.tell('blet', this._streetNo(id))
      this.next(id)
      return
    }
    this.p += dt / BOSS.eat
    if (this.p < 1) return
    const id = this.at
    this.eaten.push(id)
    this.broke.push(...k.eatenUp(id))
    k.tell('bate', this._streetNo(id))
    this.keep()
    if (k.won) this.next()
    else this.leave('dark')
  }

  // Bullets and coins for everyone, off its back.
  _drop() {
    const { zb } = this
    this.k.tell('bdrop', zb.x, zb.y + 3, zb.z)
  }

  // --- the end of it ---

  // why: 'dark' (the whole city), 'down' (all of you), 'gone' (taken away).
  leave(why) {
    if (!this.on) return
    const { k, s, zb } = this
    if (zb) {
      k.tell('bpuff', zb.x, zb.y + 2, zb.z)
      s._removeZombie(zb)
      s.zombies = s.zombies.filter((z) => z !== zb)
    }
    const { left, at } = this
    this.clearFight()
    this.left = left
    this.wait = BOSS.again
    this.keep()
    if (at) k._paint(at)
    if (why !== 'gone') k.tell('bgone', why === 'dark' ? 1 : 0)
    s._renderHud()
  }

  // Beaten (BossMoves.bossDown, right before its body goes).
  down(zb) {
    if (zb !== this.zb || !this.on) return
    const { k } = this
    const { eaten, broke, at } = this
    this.clearFight()
    this.won = true
    this.left = 1
    k.lightAgain(eaten, broke)
    this.keep()
    if (at) k._paint(at)
    k.tell('bdown', zb.x, zb.y + 3, zb.z)
  }

  // You left in the middle of it, or went down alone (TakeBack.dispose).
  dispose() {
    if (this.on) this.keep()
    this._noBalls()
    this.zb = null
    this.on = false
  }

  // --- what everyone sees ---

  // TakeBack.show: something of the boss's happened. -> true if it was.
  show(kind, v) {
    const { k, s } = this
    const name = () => k.name(STREETS[v[0]]?.id)
    if (kind === 'bsoon') {
      s._message(t('tbBossSoon'), 5)
      sfx('warn')
      s._shake?.(3)
    } else if (kind === 'bcome') {
      s._message(t('tbBossCome', { name: name() }), 6)
      s._message(t('tbBossHow'), 8, () => !this.on)
      sfx('bloodMoon')
      s._shake?.(5)
    } else if (kind === 'beat') {
      s._message(t('tbBossEats', { name: name() }), 5)
      sfx('warn')
    } else if (kind === 'blet') {
      s._message(t('tbBossLetGo', { name: name() }), 5)
      sfx('diamondZombie')
    } else if (kind === 'bate') {
      s._message(t('tbBossAte', { name: name(), n: k.won }), 6)
      sfx('blackout')
      s._shake?.(4)
    } else if (kind === 'bdrop') {
      if (!s.dead) {
        s.zloot?.spawn({ kind: 'ammo', n: ammoFor(s.weaponId, CHEST_LOOT.ammo) }, ...v)
        s.zloot?.spawn({ kind: 'coins', n: 25 }, ...v)
      }
      s.lootFx?.burst(v, 3, AMBER)
    } else if (kind === 'bpuff') s.lootFx?.burst(v, 5, 0x30303a)
    else if (kind === 'bgone') {
      s._message(t(v[0] ? 'tbBossGoneDark' : 'tbBossGone'), 8)
      sfx('blackout')
    } else if (kind === 'bdown') this._party(v)
    else return false
    return true
  }

  // The light it ate bursts out.
  _party(at) {
    const { k, s } = this
    const { coins, gems } = this.prize
    k.party = 12
    s.lootFx?.moment(5, AMBER, t('tbBossDown'), at)
    s.lootFx?.pillar(at[0], 0, at[2], 5, AMBER, 3)
    s.lootFx?.burst(at, 5, AMBER)
    const before = s._coinsEarned
    s._earn(coins, 'quests')
    let left = gems
    const each = Math.max(2, Math.ceil(left / 10))
    for (; left > 0; left -= each) s.zloot?.spawn({ kind: 'gem', n: Math.min(each, left) }, ...at)
    s._bonusXp = (s._bonusXp || 0) + 100
    s._message(t('tbBossWon', { n: s._coinsEarned - before }), 7)
    s._message(t(k.mayStartCity ? 'tbNextCity' : 'tbNextCityFriend'), 7, () => !k.allLit)
    s._shake?.(6)
    sfx('firework')
    s._renderHud()
  }

  // Its lamps and cables (BossMoves.wearBoss, on every page).
  wear(zb) {
    const m = zb.monster
    if (!m?.nodes || zb.tbKit) return
    const skin = skinOf(zb.made?.color)
    const off = new THREE.MeshLambertMaterial({ color: 0x9aa4a6 })
    const on = new THREE.MeshBasicMaterial({ color: skin.light })
    const metal = new THREE.MeshLambertMaterial({ color: 0x6b737c })
    const wire = new THREE.MeshLambertMaterial({ color: skin.wires[0] })
    const red = new THREE.MeshLambertMaterial({ color: skin.wires[1] })
    const geos = []
    const add = (node, geo, mat, x, y, z, rx = 0, rz = 0) => {
      geos.push(geo)
      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.set(x, y, z)
      mesh.rotation.set(rx, 0, rz)
      m.nodes[node].add(mesh)
      return mesh
    }
    const lamps = []
    // A glass on a metal cap, stuck in its back, arms and shoulders.
    const lamp = (node, x, y, z, rx = 0, rz = 0) => {
      const cap = add(node, new THREE.CylinderGeometry(0.1, 0.12, 0.1, 8), metal, x, y, z, rx, rz)
      const glass = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), off)
      geos.push(glass.geometry)
      glass.position.y = 0.14
      cap.add(glass)
      lamps.push(glass)
    }
    lamp('torso', -0.34, 0.62, 0.38, Math.PI / 2)
    lamp('torso', 0.3, 0.44, 0.38, Math.PI / 2)
    lamp('torso', 0.02, 0.22, 0.38, Math.PI / 2)
    lamp('torso', -0.42, 0.98, 0.16)
    lamp('torso', 0.42, 0.98, 0.16)
    lamp('armL', -0.02, -0.35, 0.24, Math.PI / 2)
    lamp('armR', 0.02, -0.6, 0.24, Math.PI / 2)
    lamp('armL', -0.24, -0.8, 0, 0, Math.PI / 2)
    lamp('armR', 0.24, -0.3, 0, 0, -Math.PI / 2)
    // The street lamp it tore out, still stuck in its back.
    const pole = add('torso', new THREE.CylinderGeometry(0.05, 0.06, 1.5, 8), metal, 0.12, 1.2, -0.36, -0.35, -0.3)
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.09), metal)
    arm.position.set(0.2, 0.72, 0)
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.18), off)
    glass.position.set(0.4, 0.62, 0)
    geos.push(arm.geometry, glass.geometry)
    pole.add(arm, glass)
    lamps.push(glass)
    // Cables hanging from lamp to lamp.
    const cable = (node, pts, mat, r = 0.035) => add(node, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 14, r, 6), mat, 0, 0, 0)
    cable('torso', [[-0.55, 0.95, 0.1], [-0.3, 0.4, 0.44], [0.1, 0.32, 0.46], [0.5, 0.9, 0.2]], wire)
    cable('torso', [[-0.6, 0.6, 0.2], [-0.2, 0.05, 0.46], [0.35, 0.1, 0.44], [0.62, 0.5, 0.1]], red)
    cable('torso', [[-0.5, 0.96, -0.2], [0, 0.5, -0.5], [0.3, 0, -0.46], [0.2, -0.3, -0.3]], wire, 0.045)
    cable('torso', [[0.45, 0.95, -0.2], [0.7, 0.4, -0.42], [0.5, -0.1, -0.44], [0.6, -0.4, -0.25]], red)
    cable('armL', [[-0.24, 0, 0.1], [-0.3, -0.5, 0.2], [-0.1, -0.9, 0.26], [0, -1.35, 0.1]], wire)
    cable('armR', [[0.24, 0, 0.1], [0.3, -0.4, 0.22], [0.1, -0.8, 0.26], [0.05, -1.4, 0.12]], red)
    // Eyes you can see from the other end of the street.
    for (const x of [-0.11, 0.11]) add('head', new THREE.BoxGeometry(0.09, 0.06, 0.03), on, x, 0.22, 0.22)
    zb.tbKit = { lamps, on, off, lit: -1 }
    const { dispose } = m
    m.dispose = () => {
      dispose()
      for (const g of geos) g.dispose()
      for (const x of [off, on, metal, wire, red]) x.dispose()
    }
  }

  _red(zb) {
    const red = zb.flash > 0 ? 0.6 : 0
    if (zb.lastRed === red) return
    for (const m of zb.monster?.materials || []) m.emissive?.setRGB(red, 0, 0)
    zb.lastRed = red
  }

  // Its lamps, and the light flowing out of the box into its mouth.
  _glow(dt) {
    const { zb } = this
    const kit = zb?.tbKit
    if (kit && kit.lit !== this.eaten.length) {
      kit.lit = this.eaten.length
      kit.lamps.forEach((l, i) => { l.material = i < Math.min(LAMPS, kit.lit) ? kit.on : kit.off })
    }
    const b = this.on && this.part === 'eat' && zb ? this.k.boxes.get(this.at) : null
    if (zb) zb.tbWeak = b ? BOSS.weak : 0
    if (!b) {
      this._noBalls()
      return
    }
    const { B } = this.k
    if (!this.balls.length) {
      const mat = new THREE.MeshBasicMaterial({ color: skinOf(zb.made?.color).light, transparent: true, opacity: 0.9 })
      for (let i = 0; i < 9; i++) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.2 * B, 8, 6), mat)
        this.s.bm.scene.add(m)
        this.balls.push(m)
      }
    }
    this._ballT = ((this._ballT || 0) + dt * 0.9) % 1
    this.balls.forEach((m, i) => {
      const f = (this._ballT + i / this.balls.length) % 1
      const x = b.q.x + 0.5 + (zb.x - b.q.x - 0.5) * f
      const z = b.q.z + 0.5 + (zb.z - b.q.z - 0.5) * f
      const y = b.y + 2.4 + (zb.y + 4.6 - b.y - 2.4) * f + Math.sin(f * Math.PI) * 1.2
      m.position.set(x * B, y * B, z * B)
      m.scale.setScalar(0.5 + f)
    })
  }

  _noBalls() {
    if (!this.balls.length) return
    this.balls[0].material.dispose()
    for (const m of this.balls) {
      m.removeFromParent()
      m.geometry.dispose()
    }
    this.balls = []
  }

  // A bar like the streets' own (TakeBack._bar), or null.
  bar() {
    if (!this.on || !this.at) return null
    const name = this.k.name(this.at)
    if (this.part !== 'eat') return { name: t('tbBossBarWalk', { name }), f: 1, note: '', low: false }
    return { name: t('tbBossBarEat', { name }), f: 1 - this.p, note: t('tbBossBarShoot'), low: true }
  }

  // On the map: a big dark dot with a ring that beats.
  drawMap(ctx, ox, oz, k, s) {
    const { zb } = this
    if (!this.on || !zb) return
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 160)
    const x = (zb.x - ox) * k
    const y = (zb.z - oz) * k
    const r = Math.max(4, s / 42)
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = '#17141f'
    ctx.fill()
    ctx.lineWidth = Math.max(2, s / 110)
    ctx.strokeStyle = '#ffc531'
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(x, y, r * (1.3 + pulse * 0.7), 0, Math.PI * 2)
    ctx.lineWidth = Math.max(1, s / 200)
    ctx.strokeStyle = `rgba(255, 74, 42, ${1 - pulse * 0.7})`
    ctx.stroke()
  }

  // --- online (TakeBackNet.js) ---

  state() {
    const mask = this.eaten.reduce((m, id) => m | (1 << this._streetNo(id)), 0)
    return [this.on ? 1 : 0, PARTS.indexOf(this.part), this.at ? this._streetNo(this.at) : -1, Math.round(this.p * 1000) / 1000, Math.round(this.left * 1000) / 1000, mask, this.won ? 1 : 0]
  }

  follow([on, part, at, p, left, mask, won]) {
    const was = this.at
    const key = [on, mask, on ? 0 : left, won].join()
    this.on = !!on
    this.part = PARTS[part] || ''
    this.at = STREETS[at]?.id || null
    this.p = Number(p) || 0
    this.left = left > 0 && left <= 1 ? left : 1
    this.eaten = STREETS.filter((_, i) => (mask >> i) & 1).map((q) => q.id)
    this.won = !!won
    if (key !== this._kept) this.keep()
    this._kept = key
    if (was !== this.at) for (const id of [was, this.at]) if (id) this.k._paint(id)
  }

  // The one who ran the game left: it's mine to run now.
  takeOver() {
    if (!this.on) return
    this.zb = this._find()
    if (!this.zb) {
      this.leave('gone')
      return
    }
    // (What it broke isn't sent round: all that's broken where it ate.)
    this.broke = this.k.build.spots.filter((q) => q.kind && q.broken && this.eaten.includes(q.id))
    this.map = new GiantMap(this.s)
    this.zb.tb = BLACKOUT
    this.hpAt = this.zb.health
    this._lootAt = this.left - LOOT_EVERY
    this.path = this.part === 'eat' ? [] : null
  }
}
