// Conga Line (2026-12-06, the thirteenth idea list #4: "party mode - lead
// your line round the dance floor, pick up loose dancers, don't bump into
// another line"). Plugs into PartyMode (PartyModes.js) as its `ext`;
// servers + bots like the others. "Just do them in order", so every choice
// is mine; every number a guess.
//
// A disco dance floor in the sky (CG_Y, FLOOR blocks each way from the
// middle, glass walls round it). DANCERS loose dancers wander it. Walk into
// one (GRAB_R) and it joins the back of your line; your line follows the
// path you walked, GAP blocks apart, kicking on every fourth beat. Walk
// into someone else's line (BUMP_R from one of their dancers) and yours
// breaks: all your dancers let go and wander off (nobody can grab them
// for LET_GO_S), and you get SAFE_S
// seconds before you can break again. Your score = your line's length;
// time up = the longest line wins.
//
// Whoever runs the round (alone, or a server's host) moves the dancers and
// checks grabs and bumps from everyone's synced spots (PlayNet.players).
// The dancers go to the others in the host's sync (snap / apply: owners
// `cl`, spots `cx` / `cz` in tenths of a block from the middle, owner
// index `co`), and they glide to them. No server hits needed. Real blocks
// for the floor and walls; meshes for the dancers and the disco ball.
// Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { MOB_HEIGHT } from './PlayRules.js'

export const CG_Y = 245
export const ROUND = 150
export const FLOOR = 14 // the floor runs -FLOOR..FLOOR round the middle (blocks)
export const DANCERS = 18
export const GRAB_R = 1.5
export const BUMP_R = 0.9
export const GAP = 1.1 // between dancers in a line (blocks)
export const STEP = 0.25 // a leader's path is kept every STEP blocks
export const SAFE_S = 3
export const WANDER = 0.9 // a loose dancer's speed (blocks/s)
export const BEAT_S = 0.42 // one conga beat (1, 2, 3, kick!)
export const BOT_SPEED = 0.68 // of the usual bot speed
export const LET_GO_S = 1.5 // a let-go dancer can't be grabbed this long
const BOT_SKILL = [0.4, 1]
const FLEE_R = 2.4
const WALL_H = 3
const COLORS = [0xe0302a, 0x2e7fd6, 0xf2c84b, 0x5bd05a, 0xb45ad0, 0xf29a2e, 0x2ec4c4, 0xe8829a]
const SHIRTS = [0xf2f0ea, 0xd9c7a8, 0xa8d0e6, 0xf0b8c8, 0xc8e6a8, 0xe6d8a8]
const TILES = ['pinkwool', 'cyanwool', 'limewool', 'purplewool', 'yellowwool', 'orangewool']
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// ------------------------------------------------------------ pure rules

// A loose dancer: x / z from the floor's middle, o = owner ('' = loose),
// k = place in the line (0 = right behind the leader).
export function newDancer(x, z) {
  return { x, z, o: '', k: 0, yaw: 0, head: Math.random() * Math.PI * 2, turn: 0, cool: 0 }
}

// Add a leader's new spot to their path (newest first), every STEP blocks.
export function pushTrail(trail, x, z, keep = (DANCERS + 2) * (GAP / STEP)) {
  // trail[0] is the leader right now; trail[1..] are kept spots, STEP apart.
  const kept = trail[1]
  if (kept && Math.hypot(kept.x - x, kept.z - z) < STEP) {
    trail[0].x = x
    trail[0].z = z
    return trail
  }
  trail.unshift({ x, z })
  if (trail.length > keep) trail.length = Math.ceil(keep)
  return trail
}

// The spot `dist` blocks back along a path (the path's end if it's short).
export function along(trail, dist) {
  if (!trail.length) return null
  let left = dist
  for (let i = 1; i < trail.length; i++) {
    const a = trail[i - 1]
    const b = trail[i]
    const d = Math.hypot(b.x - a.x, b.z - a.z)
    if (d >= left && d > 0) {
      const u = left / d
      return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u }
    }
    left -= d
  }
  const end = trail[trail.length - 1]
  return { x: end.x, z: end.z }
}

// How many dancers someone leads.
export function lineOf(dancers, id) {
  let n = 0
  for (const d of dancers) if (d.o === id) n++
  return n
}

// Let all of `id`'s dancers go (they step away a little). -> how many.
export function breakLine(dancers, id, rand = Math.random) {
  let n = 0
  for (const d of dancers) {
    if (d.o !== id) continue
    d.o = ''
    d.k = 0
    d.head = rand() * Math.PI * 2
    d.turn = 0.6
    d.cool = LET_GO_S
    n++
  }
  return n
}

// One leader at (x, z), relative to the middle: grab loose dancers close
// by, or break on another line. safe = seconds before they can break.
// -> { grabbed, broke } (broke = how many let go, 0 if none).
export function touch(dancers, id, x, z, safe = 0) {
  let grabbed = 0
  let broke = 0
  if (safe <= 0) {
    for (const d of dancers) {
      if (d.o && d.o !== id && Math.hypot(d.x - x, d.z - z) < BUMP_R) {
        broke = breakLine(dancers, id)
        if (broke) return { grabbed, broke }
        break
      }
    }
  }
  let n = lineOf(dancers, id)
  for (const d of dancers) {
    if (d.o || d.cool > 0 || Math.hypot(d.x - x, d.z - z) >= GRAB_R) continue
    d.o = id
    d.k = n++
    grabbed++
  }
  return { grabbed, broke }
}

// A loose dancer wanders round the floor (bounces off the walls).
export function wander(d, dt, rand = Math.random) {
  if (d.cool > 0) d.cool = Math.max(0, d.cool - dt)
  d.turn -= dt
  if (d.turn <= 0) {
    d.head += (rand() - 0.5) * 2.4
    d.turn = 1.5 + rand() * 2.5
  }
  const lim = FLOOR - 1
  let nx = d.x + Math.cos(d.head) * WANDER * dt
  let nz = d.z + Math.sin(d.head) * WANDER * dt
  if (Math.abs(nx) > lim) {
    d.head = Math.PI - d.head
    nx = clamp(nx, -lim, lim)
  }
  if (Math.abs(nz) > lim) {
    d.head = -d.head
    nz = clamp(nz, -lim, lim)
  }
  if (nx !== d.x || nz !== d.z) d.yaw = Math.atan2(nx - d.x, nz - d.z)
  d.x = nx
  d.z = nz
  return d
}

// Line `id`'s dancers stand along its path, GAP apart, in order.
export function follow(dancers, id, trail) {
  const mine = dancers.filter((d) => d.o === id).sort((a, b) => a.k - b.k)
  mine.forEach((d, i) => {
    d.k = i
    const at = along(trail, (i + 1) * GAP)
    if (!at) return
    const ahead = along(trail, i * GAP + 0.3) || at
    if (Math.hypot(ahead.x - at.x, ahead.z - at.z) > 0.01) d.yaw = Math.atan2(ahead.x - at.x, ahead.z - at.z)
    d.x = at.x
    d.z = at.z
  })
}

// ------------------------------------------------------------ the mode

export class PartyConga {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.dancers = []
    this.trails = new Map() // leader id -> path (relative, newest first)
    this.safe = new Map() // id -> seconds
    this._meshes = []
    this._ball = null
    this._t = 0
    this._builtFor = ''
    this._myLast = 0
  }

  get B() {
    return this.s.B
  }

  playing() {
    return this.pm.phase === 'play'
  }

  gunAllowed(id) {
    return id === 'melee'
  }

  get noThrow() {
    return true
  }

  get handsOnly() {
    return true
  }

  home(me) {
    return { x: Math.round(me.x), y: CG_Y + 1, z: Math.round(me.z) }
  }

  _spread(rand = Math.random) {
    const lim = FLOOR - 2
    return { x: (rand() * 2 - 1) * lim, z: (rand() * 2 - 1) * lim }
  }

  begin(people) {
    this.dancers = []
    for (let i = 0; i < DANCERS; i++) {
      const p = this._spread()
      this.dancers.push(newDancer(p.x, p.z))
    }
    this.trails.clear()
    this.safe.clear()
    this._myLast = 0
    for (const p of people) this.pm.score[p.id] = 0
  }

  placeBot(b) {
    b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    const h = this.pm.home
    if (!h) return
    const p = this._spread()
    b.x = b.tx = h.x + p.x
    b.z = b.tz = h.z + p.z
    b.y = b.ty = CG_Y + 1
    b.vy = 0
  }

  botSpeed() {
    return BOT_SPEED
  }

  // Bots head for the closest loose dancer and keep away from other lines.
  botGoal(b) {
    const pm = this.pm
    const h = pm.home
    if (!this.playing() || !h) return null
    const x = b.x - h.x
    const z = b.z - h.z
    let danger = null
    let dd = FLEE_R
    for (const d of this.dancers) {
      if (!d.o || d.o === b.id) continue
      const k = Math.hypot(d.x - x, d.z - z)
      if (k < dd) {
        dd = k
        danger = d
      }
    }
    const lim = FLOOR - 1.5
    if (danger && !(this.safe.get(b.id) > 0)) return { x: h.x + clamp(x * 2 - danger.x, -lim, lim), z: h.z + clamp(z * 2 - danger.z, -lim, lim) }
    // Weaker bots dither now and then.
    if (Math.random() > (b.skill ?? 1) && Math.random() < 0.02) return null
    let best = null
    let bd = Infinity
    for (const d of this.dancers) {
      if (d.o) continue
      const k = Math.hypot(d.x - x, d.z - z)
      if (k < bd) {
        bd = k
        best = d
      }
    }
    return best ? { x: h.x + best.x, z: h.z + best.z } : null
  }

  // --- the round (where it runs) ---

  run(people, dt) {
    const pm = this.pm
    const h = pm.home
    if (!h || !this.playing()) return
    dt = Math.min(dt || 0, 0.1)
    for (const [id, left] of this.safe) {
      if (left - dt <= 0) this.safe.delete(id)
      else this.safe.set(id, left - dt)
    }
    const here = new Set(people.map((p) => p.id))
    // Someone left: their dancers go loose.
    for (const d of this.dancers) if (d.o && !here.has(d.o)) breakLine(this.dancers, d.o)
    for (const id of [...this.trails.keys()]) if (!here.has(id)) this.trails.delete(id)
    for (const p of people) {
      if (Math.abs(p.y - (CG_Y + 1)) > 3) continue
      const x = p.x - h.x
      const z = p.z - h.z
      let tr = this.trails.get(p.id)
      if (!tr) this.trails.set(p.id, (tr = []))
      pushTrail(tr, x, z)
      const r = touch(this.dancers, p.id, x, z, this.safe.get(p.id) || 0)
      if (r.broke) this.safe.set(p.id, SAFE_S)
    }
    for (const d of this.dancers) if (!d.o) wander(d, dt)
    for (const [id, tr] of this.trails) follow(this.dancers, id, tr)
    for (const p of people) pm.score[p.id] = lineOf(this.dancers, p.id)
  }

  // --- my side ---

  _tp(x, y, z) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(x, y, z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * this.B, (y + 1.62) * this.B, z * this.B)
  }

  enter() {
    const h = this.pm.home
    if (!h) return
    this._blocks()
    const p = this._spread()
    this._tp(h.x + p.x, CG_Y + 1, h.z + p.z)
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this._myLast = 0
      this.enter()
    }
    if (!this.playing()) {
      if (pm.phase === 'end' && was.phase === 'play') s._message(t('cgDone', { n: pm.score[pm.myId] || 0 }), 3)
      this._myLast = 0
      return
    }
    // My line grew or broke (the score is synced, so guests see it too).
    const n = pm.score[pm.myId] || 0
    if (n > this._myLast) {
      sfx('pop')
      s._message(t('cgJoin', { n }), 1.5)
    } else if (n < this._myLast && n === 0) {
      sfx('warn')
      s._message(t('cgBroke'), 2.5)
    }
    this._myLast = n
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
  }

  // Each line's leader has their own colour (their dancers' shirts too).
  colorOf(id) {
    let h = 0
    for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0
    return COLORS[h % COLORS.length]
  }

  markColor(id) {
    return this.colorOf(id)
  }

  // A blocky dancer, 2 blocks tall: legs, a shirt, arms held out in front
  // (on the shoulders of the one ahead), a head.
  _makeDancer(i) {
    const B = this.B
    const g = new THREE.Group()
    const skin = new THREE.MeshLambertMaterial({ color: [0xf0c9a0, 0xc68a5a, 0x8a5a3a, 0xe8b490][i % 4] })
    const shirt = new THREE.MeshLambertMaterial({ color: SHIRTS[i % SHIRTS.length] })
    const pants = new THREE.MeshLambertMaterial({ color: 0x2b3550 })
    const legGeo = new THREE.BoxGeometry(0.22 * B, 0.8 * B, 0.22 * B).translate(0, -0.4 * B, 0)
    const legs = []
    for (const sx of [-0.13, 0.13]) {
      const l = new THREE.Mesh(legGeo, pants)
      l.position.set(sx * B, 0.8 * B, 0)
      g.add(l)
      legs.push(l)
    }
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.55 * B, 0.7 * B, 0.3 * B), shirt)
    body.position.y = 1.15 * B
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.45 * B, 0.45 * B, 0.45 * B), skin)
    head.position.y = (MOB_HEIGHT - 0.225) * B
    const armGeo = new THREE.BoxGeometry(0.16 * B, 0.16 * B, 0.6 * B).translate(0, 0, 0.3 * B)
    g.add(body, head)
    for (const sx of [-0.33, 0.33]) {
      const a = new THREE.Mesh(armGeo, shirt)
      a.position.set(sx * B, 1.42 * B, 0)
      g.add(a)
    }
    g.userData = { legs, body, shirt, base: SHIRTS[i % SHIRTS.length], gx: null, gz: null }
    return g
  }

  draw(dt = 0) {
    const pm = this.pm
    const h = pm.home
    if (!h) return
    const key = `${h.x},${h.z}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
    }
    const B = this.B
    const on = this.playing() || pm.phase === 'end'
    this._t += dt
    while (this._meshes.length < this.dancers.length) {
      const m = this._makeDancer(this._meshes.length)
      pm.arena.add(m)
      this._meshes.push(m)
    }
    const beat = Math.floor(this._t / BEAT_S) % 4
    const u = (this._t % BEAT_S) / BEAT_S
    this._meshes.forEach((m, i) => {
      const d = this.dancers[i]
      m.visible = on && !!d
      if (!m.visible) return
      const ud = m.userData
      // Glide to where the host says (snaps on a big jump).
      if (ud.gx === null || Math.hypot(ud.gx - d.x, ud.gz - d.z) > 4) {
        ud.gx = d.x
        ud.gz = d.z
      } else {
        const k = Math.min(1, dt * 12)
        ud.gx += (d.x - ud.gx) * k
        ud.gz += (d.z - ud.gz) * k
      }
      m.position.set((h.x + ud.gx) * B, (CG_Y + 1) * B, (h.z + ud.gz) * B)
      m.rotation.y = d.yaw
      const col = d.o ? this.colorOf(d.o) : ud.base
      if (ud.shirt.color.getHex() !== col) ud.shirt.color.setHex(col)
      // 1, 2, 3, kick! (lines in step; loose ones just sway)
      ud.body.rotation.z = Math.sin(this._t * Math.PI * 2 / (BEAT_S * 2)) * 0.12
      const kick = d.o && beat === 3 ? Math.sin(u * Math.PI) * 0.9 : 0
      const side = d.k % 2 ? 1 : 0
      ud.legs[0].rotation.z = side ? 0 : -kick
      ud.legs[1].rotation.z = side ? kick : 0
    })
    this._drawBall(dt, on)
  }

  // The disco ball over the middle, with turning beams (see-through cones).
  _drawBall(dt, on) {
    const pm = this.pm
    const h = pm.home
    const B = this.B
    if (!this._ball) {
      const g = new THREE.Group()
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 * B, 1), new THREE.MeshLambertMaterial({ color: 0xdfe6ee, flatShading: true }))
      const string = new THREE.Mesh(new THREE.BoxGeometry(0.06 * B, 3 * B, 0.06 * B), new THREE.MeshLambertMaterial({ color: 0x333333 }))
      string.position.y = 2.6 * B
      g.add(ball, string)
      const beams = new THREE.Group()
      COLORS.slice(0, 4).forEach((c, i) => {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(1.6 * B, 8 * B, 10, 1, true).translate(0, -4 * B, 0), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide }))
        cone.rotation.z = 0.7
        const arm = new THREE.Group()
        arm.rotation.y = (i / 4) * Math.PI * 2
        arm.add(cone)
        beams.add(arm)
      })
      g.add(beams)
      g.userData = { ball, beams }
      this._ball = g
      pm.arena.add(g)
    }
    this._ball.visible = on
    if (!on) return
    this._ball.position.set(h.x * B, (CG_Y + 9) * B, h.z * B)
    this._ball.userData.ball.rotation.y += dt * 0.8
    this._ball.userData.beams.rotation.y -= dt * 0.6
  }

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
    const W = FLOOR + 1
    for (let x = -W; x <= W; x++) {
      for (let z = -W; z <= W; z++) {
        const edge = Math.abs(x) === W || Math.abs(z) === W
        // A disco checkerboard: black squares between bright ones.
        const tile = (Math.floor((x + W) / 2) + Math.floor((z + W) / 2)) % 2 ? 'blackconcrete' : TILES[(((Math.floor((x + W) / 2) * 7 + Math.floor((z + W) / 2) * 3) % TILES.length) + TILES.length) % TILES.length]
        put(h.x + x, CG_Y, h.z + z, edge ? 'oakplanks' : tile)
        if (edge) for (let y = 1; y <= WALL_H; y++) put(h.x + x, CG_Y + y, h.z + z, 'glass')
      }
    }
    bm._suppressUndoRecording = false
  }

  startText() {
    return t('cgStart')
  }

  hud() {
    const pm = this.pm
    let best = ''
    let top = 0
    for (const [id, n] of Object.entries(pm.score)) {
      if (n > top) {
        top = n
        best = id
      }
    }
    const loose = this.dancers.filter((d) => !d.o).length
    let out = t('cgHud', { n: pm.score[pm.myId] || 0, loose })
    if (best && top > 0) out += ` · ${t('cgLeader', { name: pm._name(best), n: top })}`
    return out
  }

  // No building or digging on the floor or its walls.
  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < CG_Y - 1 || y > CG_Y + WALL_H + 2) return false
    return Math.abs(x - h.x) <= FLOOR + 1 && Math.abs(z - h.z) <= FLOOR + 1
  }

  // Nobody shoots in a conga line.
  shoot() {
    return { block: true }
  }

  snap() {
    const cl = []
    const idx = new Map()
    const co = []
    const cx = []
    const cz = []
    for (const d of this.dancers) {
      let i = -1
      if (d.o) {
        const out = this.pm._out(d.o)
        if (!idx.has(out)) {
          idx.set(out, cl.length)
          cl.push(out)
        }
        i = idx.get(out)
      }
      co.push(i)
      cx.push(Math.round(d.x * 10))
      cz.push(Math.round(d.z * 10))
    }
    return { cl, co, cx, cz }
  }

  apply(d) {
    if (!d || !Array.isArray(d.cx) || !Array.isArray(d.cz) || !Array.isArray(d.co)) return
    const n = Math.min(DANCERS, d.cx.length, d.cz.length, d.co.length)
    const cl = Array.isArray(d.cl) ? d.cl.map((id) => (typeof id === 'string' && ID_RE.test(id) ? id : '')) : []
    // Up to the glass rail: a line follows its leader's path, which can
    // run past the last floor block (clamping at FLOOR made them jump).
    const lim = (FLOOR + 1) * 10
    const out = []
    const k = new Map()
    for (let i = 0; i < n; i++) {
      const x = Number(d.cx[i])
      const z = Number(d.cz[i])
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue
      const old = this.dancers[i] || newDancer(0, 0)
      const nx = clamp(x, -lim, lim) / 10
      const nz = clamp(z, -lim, lim) / 10
      if (Math.hypot(nx - old.x, nz - old.z) > 0.02) old.yaw = Math.atan2(nx - old.x, nz - old.z)
      old.x = nx
      old.z = nz
      const oi = Number(d.co[i])
      old.o = Number.isInteger(oi) && oi >= 0 && cl[oi] ? cl[oi] : ''
      if (old.o) {
        old.k = k.get(old.o) || 0
        k.set(old.o, old.k + 1)
      } else old.k = 0
      out.push(old)
    }
    this.dancers = out
  }

  dispose() {
    const drop = (g) => {
      g.removeFromParent()
      g.traverse((o) => {
        o.geometry?.dispose()
        o.material?.dispose()
      })
    }
    for (const m of this._meshes) drop(m)
    this._meshes = []
    if (this._ball) drop(this._ball)
    this._ball = null
    this.dancers = []
    this.trails.clear()
  }
}

// The rules, for tests driving the built game (`ext.lib`).
PartyConga.prototype.lib = { CG_Y, ROUND, FLOOR, DANCERS, GRAB_R, BUMP_R, GAP, STEP, SAFE_S, LET_GO_S, newDancer, pushTrail, along, lineOf, breakLine, touch, wander, follow }
