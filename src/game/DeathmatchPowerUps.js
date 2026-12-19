// Power-up pickups (2026-11-28, Deathmatch batch 8, Gaymi's picks: Speed,
// Double Damage, Shield, Health). Owned by PartyDeathmatch (`dm.power`).
//
// PU_SLOTS pickups float over the map's waypoints (a spinning see-through
// block with a shape inside, one colour per kind). Walk into one to take
// it; it comes back PU_REGROW_S seconds later as a random kind.
//   Speed: run PU_SPEED times as fast for PU_BUFF_S seconds.
//   Double Damage: your hits do PU_DMG times the damage for PU_BUFF_S s.
//   Shield: soaks up the next PU_SHIELD damage.
//   Health: back to full at once.
// Batch 11 (2026-11-29, Gaymi's picks):
//   Double Jump: one more jump in the air for PU_JUMP_S seconds
//     (DeathmatchMoves.airJump).
//   Invisibility: for PU_INVIS_S seconds your enemies see only a faint
//     glassy shimmer where you are (your teammates still see you); firing
//     flickers you back into view. Bots ignore you unless you're closer
//     than PU_INVIS_SEE or just fired.
// Batch 6 of the nine ideas (2026-11-29, Gaymi: the Boomerang is "also a
//   Deathmatch pickup"): Boomerang: it's in your hand at once (even if you
//   never bought it) until you die or the round ends, then your own gun
//   is back. Only in plain Deathmatch / Team Deathmatch (Classic: no mode
//   picks the guns). A bot that takes one throws boomerangs until it dies.
// Off in Bonk Arena (no damage) and One in the Chamber (one-shot kills).
//
// Whoever runs the round keeps the pickups and everyone's buffs and sends
// them in the sync: `pu` (the pickups that are there), `pb` (buffs: id,
// speed s, damage s, shield, double jump s, invisible s), `pn` / `pw` (who took what lately, so every
// screen can say "Double Damage!"). Bots walk to a pickup close by. Bots
// don't run faster with Speed (only players do) - a known gap.
// Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { gunOk } from './GunRules.js'

// (New kinds go on the end: the sync sends a kind as its place here.)
export const PU_TYPES = ['speed', 'damage', 'shield', 'health', 'jump', 'invis', 'boomerang']
export const PU_SLOTS = 4
export const PU_REGROW_S = 20
export const PU_BUFF_S = 10
export const PU_SHIELD = 50
export const PU_SPEED = 1.35
export const PU_DMG = 2
export const PU_JUMP_S = 15
export const PU_INVIS_S = 10
export const PU_INVIS_SEE = 6 // bots see an invisible enemy this close
const SHOT_SHOW_S = 0.5 // firing shows you this long
// Guessed numbers above; these are how close counts.
const PU_REACH = 1.3
const PU_BOT_SEEK = 10 // a bot this close walks over to take it
const PU_COLORS = { speed: 0x3ad4ff, damage: 0xff4a3a, shield: 0x8a7bff, health: 0x3ad46a, jump: 0xffd23f, invis: 0xd8e4ff, boomerang: 0xd68a3a }
const GHOST_COLOR = 0xcfe6ff
const OFF_MODES = new Set(['bonk', 'oitc'])
const NEWS_N = 4
const TYPE_KEYS = { speed: 'dmPuSpeed', damage: 'dmPuDamage', shield: 'dmPuShield', health: 'dmPuHealth', jump: 'dmPuJump', invis: 'dmPuInvis', boomerang: 'dmPuBoomerang' }
const BUFF_KEYS = ['sp', 'dd', 'sh', 'dj', 'iv']
const emptyBuff = () => ({ sp: 0, dd: 0, sh: 0, dj: 0, iv: 0 })

const shuffle = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((p) => p[1])

export function puName(type) {
  return t(TYPE_KEYS[type] || 'dmPuHealth')
}

export class DeathmatchPowerUps {
  constructor(dm, floorY) {
    this.dm = dm
    this.Y = floorY // the arena's floor height (DM_Y)
    // { i, wx, wz (the waypoint, from the map's middle), type, x, y, z, in }
    // `in` = seconds until it's back (0 = it's there).
    this.items = []
    this.buff = new Map() // id -> { sp, dd, sh, dj, iv }
    this._shotAt = new Map() // id -> when they last fired (performance.now, this screen)
    this._hidden = new Set() // bodies I hid (groups), shown again when it ends
    this._ghosts = new Map() // id -> a shimmer mesh
    this.news = [] // { n, id, type }
    this.newsN = 0
    this._seen = 0
    this._meshes = new Map() // key -> group
    this._geo = null
  }

  get on() {
    // (Batch 12: Game Mode > Deathmatch can switch them off - dm.powerOn.)
    return !OFF_MODES.has(this.dm.mode) && this.dm.powerOn !== false
  }

  // A random kind (the Boomerang only where no mode picks the guns).
  _randType() {
    const kinds = this.dm.rules || !gunOk(this.dm.s, 'boomerang') ? PU_TYPES.filter((k) => k !== 'boomerang') : PU_TYPES
    return kinds[Math.floor(Math.random() * kinds.length)]
  }

  // A new round (where it runs): fresh pickups, no buffs.
  reset() {
    this.buff.clear()
    this.items = []
    if (!this.on) return
    const ways = shuffle([...(this.dm.map.waypoints || [])]).slice(0, PU_SLOTS)
    ways.forEach(([wx, wz], i) => this.items.push({ i, wx, wz, type: this._randType(), x: 0, y: 0, z: 0, in: 0, placed: false }))
  }

  rename(from, to) {
    if (this.buff.has(from)) {
      this.buff.set(to, this.buff.get(from))
      this.buff.delete(from)
    }
    for (const n of this.news) if (n.id === from) n.id = to
  }

  // The top of the floor at (x, z): the lowest spot with room for a body.
  _floor(x, z) {
    const s = this.dm.s
    for (let y = this.Y - 2; y <= this.Y + 12; y++) {
      if (s._solid(x, y, z) && !s._solid(x, y + 1, z) && !s._solid(x, y + 2, z)) return y + 1
    }
    return null
  }

  _place(it) {
    const a = this.dm._abs(it.wx, it.wz)
    const y = this._floor(a.x, a.z)
    if (y === null) {
      it.in = 3 // the floor there is broken: try again soon
      return
    }
    it.x = a.x + 0.5
    it.z = a.z + 0.5
    it.y = y
    it.placed = true
  }

  // Where it runs, every frame of a round.
  run(people, dt) {
    const dm = this.dm
    const pm = dm.pm
    for (const [id, b] of this.buff) {
      b.sp = Math.max(0, b.sp - dt)
      b.dd = Math.max(0, b.dd - dt)
      b.dj = Math.max(0, (b.dj || 0) - dt)
      b.iv = Math.max(0, (b.iv || 0) - dt)
      if (!BUFF_KEYS.some((k) => b[k] > 0)) this.buff.delete(id)
    }
    if (!this.on || pm.phase !== 'play' || !pm.home) return
    for (const it of this.items) {
      if (it.in > 0) {
        it.in -= dt
        if (it.in <= 0) {
          it.in = 0
          it.type = this._randType()
          it.placed = false
        }
        continue
      }
      if (!it.placed) this._place(it)
      if (!it.placed) continue
      for (const p of people) {
        if (!dm.hp.has(p.id) || dm.isOut(p.id)) continue
        if (p.id === pm.myId && (dm.s.spectating || dm._cam)) continue
        if (Math.hypot(p.x - it.x, p.z - it.z) > PU_REACH || Math.abs(p.y - it.y) > 2) continue
        this._take(it, p.id)
        break
      }
    }
  }

  _take(it, id) {
    const b = this.buff.get(id) || emptyBuff()
    if (it.type === 'speed') b.sp = PU_BUFF_S
    else if (it.type === 'damage') b.dd = PU_BUFF_S
    else if (it.type === 'shield') b.sh = PU_SHIELD
    else if (it.type === 'jump') b.dj = PU_JUMP_S
    else if (it.type === 'invis') b.iv = PU_INVIS_S
    else if (it.type === 'boomerang') {
      // A bot throws them from now on (a player's own screen hands it over
      // - events()).
      const bot = this.dm.pm.bots.get(id)
      if (bot) bot.w = 'boomerang'
    } else this.dm.hp.set(id, this.dm.maxHpFor(id))
    if (BUFF_KEYS.some((k) => b[k] > 0)) this.buff.set(id, b)
    this.news.push({ n: ++this.newsN, id, type: it.type })
    this.news = this.news.slice(-NEWS_N)
    it.in = PU_REGROW_S
    it.placed = false
  }

  // A hit's damage after Double Damage (by) and a Shield (on). Where it runs.
  hitAmount(amount, by, on) {
    if (!this.on) return amount
    if (this.buff.get(by)?.dd > 0) amount *= PU_DMG
    const b = this.buff.get(on)
    if (b?.sh > 0) {
      const soak = Math.min(b.sh, amount)
      b.sh -= soak
      amount -= soak
    }
    return amount
  }

  // Has `id` this buff on ('sp', 'dd', 'sh', 'dj', 'iv')?
  has(id, key) {
    return this.on && this.buff.get(id)?.[key] > 0
  }

  // `id` fired just now (seen on this screen): shows them through
  // Invisibility for a moment.
  _firing(id) {
    const pm = this.dm.pm
    if (id === pm.myId) return !!this.dm.s.bm?._fireHeld
    const b = pm.bots.get(id)
    if (b) return (b.fireT || 0) > 0
    return !!this.dm.s.net?.players?.get(id)?.firing
  }

  _shown(id, now = performance.now()) {
    if (this._firing(id)) this._shotAt.set(id, now)
    return now - (this._shotAt.get(id) ?? -1e9) < SHOT_SHOW_S * 1000
  }

  // Invisible to bot `b`'s eyes? (Where it runs: PartyDeathmatch._target.)
  hiddenFrom(b, p) {
    if (!this.has(p.id, 'iv') || this._shown(p.id)) return false
    return Math.hypot(p.x - b.x, p.z - b.z) > PU_INVIS_SEE
  }

  // My run speed share (Speed).
  speedFor(id) {
    return this.on && this.buff.get(id)?.sp > 0 ? PU_SPEED : 1
  }

  // A bot near a pickup walks over to it.
  botGoal(b) {
    if (!this.on) return null
    let best = null
    let bd = PU_BOT_SEEK
    for (const it of this.items) {
      if (it.in > 0 || !it.placed || Math.abs(it.y - b.y) > 2) continue
      const d = Math.hypot(it.x - b.x, it.z - b.z)
      if (d < bd) {
        bd = d
        best = it
      }
    }
    return best ? { x: best.x, z: best.z } : null
  }

  // The top bar's line for my buffs ("Speed 7s · Shield 32").
  topText(id) {
    const b = this.on ? this.buff.get(id) : null
    if (!b) return ''
    const out = []
    if (b.sp > 0) out.push(t('dmPuLeft', { name: puName('speed'), n: Math.ceil(b.sp) }))
    if (b.dd > 0) out.push(t('dmPuLeft', { name: puName('damage'), n: Math.ceil(b.dd) }))
    if (b.sh > 0) out.push(t('dmPuShieldLeft', { n: Math.ceil(b.sh) }))
    if (b.dj > 0) out.push(t('dmPuLeft', { name: puName('jump'), n: Math.ceil(b.dj) }))
    if (b.iv > 0) out.push(t('dmPuLeft', { name: puName('invis'), n: Math.ceil(b.iv) }))
    return out.join(' · ')
  }

  // Every screen: "Double Damage!" when I take one.
  events() {
    const dm = this.dm
    const me = dm.pm.myId
    for (const n of this.news) {
      if (n.n <= this._seen) continue
      if (n.id === me && n.type === 'boomerang') {
        this._giveBoomerang()
        dm.s._message(t('dmPuBoomerangGot'), 3)
        try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
      } else if (n.id === me) {
        dm.s._message(t('dmPuGot', { name: puName(n.type) }), 2)
        try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
      }
    }
    this._seen = Math.max(this._seen, this.newsN)
    // Between rounds: my own gun back.
    if (dm.pm.phase !== 'play') this.respawned()
  }

  // My Boomerang pickup: into my hand, my gun kept for later.
  _giveBoomerang() {
    const s = this.dm.s
    if (s.weaponId === 'boomerang') return
    this._boomPrev = s.weaponId
    s.forceWeapon?.('boomerang')
  }

  // I respawned (or the round ended): a picked-up Boomerang goes, my own
  // gun is back (unless I switched to another one meanwhile).
  respawned() {
    const prev = this._boomPrev
    if (!prev) return
    this._boomPrev = ''
    const s = this.dm.s
    if (s.weaponId === 'boomerang') s.forceWeapon?.(prev)
  }

  // Every screen: the pickups that are there.
  draw() {
    const dm = this.dm
    const B = dm.B
    const show = this.on && dm.pm.phase === 'play' && dm.pm.home
    const want = new Set()
    const now = performance.now() / 1000
    if (show) {
      for (const it of this.items) {
        if (it.in > 0 || !it.placed) continue
        const key = `${it.i}:${it.type}:${it.x},${it.y},${it.z}`
        want.add(key)
        let g = this._meshes.get(key)
        if (!g) {
          g = this._make(it.type)
          dm.s.bm.scene.add(g)
          this._meshes.set(key, g)
        }
        g.position.set(it.x * B, (it.y + 0.9 + Math.sin(now * 2 + it.i) * 0.15) * B, it.z * B)
        g.rotation.y = now * 1.5 + it.i
      }
    }
    for (const [key, g] of this._meshes) {
      if (want.has(key)) continue
      this._drop(g)
      this._meshes.delete(key)
    }
    this._drawInvis(now)
  }

  // Every screen: an invisible enemy's body is hidden, with a faint glassy
  // shimmer where they are (firing shows them for a moment). Teammates
  // (and you yourself) still see them.
  _drawInvis(now) {
    const dm = this.dm
    const pm = dm.pm
    const B = dm.B
    const ms = now * 1000
    const hide = new Set()
    const ghosts = new Set()
    if (this.on && pm.phase === 'play') {
      for (const [id, b] of this.buff) {
        if (!(b.iv > 0) || id === pm.myId || !dm._foe(pm.myId, id) || !dm.hp.has(id)) continue
        const group = pm.bots.get(id)?.group || dm.s.net?.players?.get(id)?.group
        if (!group) continue
        if (this._shown(id, ms)) continue
        hide.add(group)
        ghosts.add(id)
        let m = this._ghosts.get(id)
        if (!m) {
          this._geo = this._geo || new THREE.BoxGeometry(1, 1, 1)
          m = new THREE.Mesh(this._geo, new THREE.MeshBasicMaterial({ color: GHOST_COLOR, transparent: true, opacity: 0.1, depthWrite: false }))
          m.renderOrder = 2
          dm.s.bm.scene.add(m)
          this._ghosts.set(id, m)
        }
        const wob = Math.sin(now * 9 + id.length) * 0.04
        m.position.set(group.position.x, group.position.y + 1 * B, group.position.z)
        m.rotation.y = group.rotation.y
        m.scale.set((0.6 + wob) * B, 2 * B, (0.4 - wob) * B)
        m.material.opacity = 0.07 + 0.05 * Math.sin(now * 5 + id.length)
      }
    }
    for (const g of hide) g.visible = false
    for (const g of this._hidden) if (!hide.has(g)) g.visible = true
    this._hidden = hide
    for (const [id, m] of this._ghosts) {
      if (ghosts.has(id)) continue
      m.removeFromParent()
      m.material.dispose()
      this._ghosts.delete(id)
    }
  }

  // A see-through block with a shape inside that tells the kinds apart
  // without the colour: chevrons (Speed), two blocks (Double Damage), a
  // wide plate (Shield), a plus (Health), a spring (Double Jump), an empty
  // frame (Invisibility).
  _make(type) {
    const B = this.dm.B
    this._geo = this._geo || new THREE.BoxGeometry(1, 1, 1)
    const color = PU_COLORS[type]
    const g = new THREE.Group()
    const shell = new THREE.Mesh(this._geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false }))
    shell.scale.setScalar(0.7 * B)
    shell.renderOrder = 2
    g.add(shell)
    const solid = new THREE.MeshBasicMaterial({ color })
    const part = (x, y, z, sx, sy, sz) => {
      const m = new THREE.Mesh(this._geo, solid)
      m.position.set(x * B, y * B, z * B)
      m.scale.set(sx * B, sy * B, sz * B)
      g.add(m)
    }
    if (type === 'speed') for (const y of [-0.14, 0.02, 0.18]) part(0, y, 0, 0.36, 0.06, 0.1)
    else if (type === 'damage') { part(-0.1, 0, 0, 0.14, 0.3, 0.14); part(0.1, 0, 0, 0.14, 0.3, 0.14) }
    else if (type === 'shield') part(0, 0, 0, 0.4, 0.4, 0.08)
    else if (type === 'jump') { part(0, -0.14, 0, 0.3, 0.06, 0.3); part(0, 0.02, 0, 0.3, 0.06, 0.3); part(0, -0.06, 0, 0.08, 0.2, 0.08) }
    else if (type === 'boomerang') { part(-0.08, 0.06, 0, 0.08, 0.3, 0.06); part(0.06, -0.08, 0, 0.3, 0.08, 0.06) }
    else if (type === 'invis') { part(0, 0.17, 0, 0.4, 0.05, 0.05); part(0, -0.17, 0, 0.4, 0.05, 0.05); part(0.17, 0, 0, 0.05, 0.4, 0.05); part(-0.17, 0, 0, 0.05, 0.4, 0.05) }
    else { part(0, 0, 0, 0.38, 0.12, 0.12); part(0, 0, 0, 0.12, 0.38, 0.12) }
    return g
  }

  _drop(g) {
    g.removeFromParent()
    const mats = new Set()
    g.traverse((m) => m.material && mats.add(m.material))
    for (const m of mats) m.dispose()
  }

  snap(out) {
    const idx = (type) => PU_TYPES.indexOf(type)
    return {
      pu: this.items.filter((it) => !it.in && it.placed).map((it) => `${it.i},${idx(it.type)},${it.x},${it.y},${it.z}`).join(';'),
      pb: [...this.buff].map(([id, b]) => `${out(id)},${BUFF_KEYS.map((k) => Math.ceil(b[k] || 0)).join(',')}`).join(';'),
      pn: this.newsN,
      pw: this.news.map((n) => `${n.n},${out(n.id)},${idx(n.type)}`).join(';'),
    }
  }

  apply(d, ok) {
    if (!d || typeof d !== 'object') return
    const num = (v) => Number.isFinite(Number(v)) ? Number(v) : NaN
    if (typeof d.pu === 'string') {
      this.items = d.pu ? d.pu.split(';').slice(0, PU_SLOTS).map((r) => r.split(',').map(num)).filter((a) => a.length === 5 && a.every(Number.isFinite) && PU_TYPES[a[1]]).map(([i, ti, x, y, z]) => ({ i, type: PU_TYPES[ti], x, y, z, in: 0, placed: true })) : []
    }
    if (typeof d.pb === 'string') {
      // (Older copies send 4 parts - no Double Jump or Invisibility.)
      this.buff = new Map(d.pb ? d.pb.split(';').map((r) => r.split(',')).filter((a) => a.length >= 4 && a.length <= 6 && ok(a[0])).map(([id, ...v]) => [id, Object.fromEntries(BUFF_KEYS.map((k, i) => [k, Math.max(0, num(v[i]) || 0)]))]) : [])
    }
    if (Number.isFinite(d.pn)) this.newsN = d.pn
    if (typeof d.pw === 'string') {
      this.news = d.pw ? d.pw.split(';').map((r) => r.split(',')).filter((a) => a.length === 3 && ok(a[1]) && PU_TYPES[Number(a[2])]).map(([n, id, ti]) => ({ n: num(n) || 0, id, type: PU_TYPES[Number(ti)] })).slice(-NEWS_N) : []
    }
  }

  dispose() {
    this._boomPrev = ''
    for (const g of this._meshes.values()) this._drop(g)
    this._meshes.clear()
    for (const g of this._hidden) g.visible = true
    this._hidden.clear()
    for (const m of this._ghosts.values()) {
      m.removeFromParent()
      m.material.dispose()
    }
    this._ghosts.clear()
    this._geo?.dispose()
    this._geo = null
  }
}
