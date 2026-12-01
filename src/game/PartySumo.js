// Sumo Push (2026-11-30, six party ideas batch 1: "everyone stands on a
// small round platform high in the sky and tries to bump the others off;
// last one standing wins" - a party mode, servers + bots like the others).
// Plugs into PartyMode (PartyModes.js) as its `ext`.
//
// A round ring of real blocks (BuildSurvival `_placed`, gone when the game
// ends) high in the sky (SUMO_Y), with a white edge. No weapons: fire
// (click / the fire button) is a shove - you lunge forward a little and
// whoever is right in front of you (SHOVE_REACH, a wide cone) flies away
// from you (SHOVE_PUSH). One shove every SHOVE_S. A missed shove still
// lunges, so swinging near the edge is a risk. After SHRINK_AFTER seconds
// the ring gets smaller every SHRINK_EVERY (its edge glows red WARN_S
// first), down to R_MIN. Fall off and you're out - you land on a viewing
// ledge to watch. The last one standing wins (the clock running out is a
// tie). Same idea as Deathmatch's Bonk Arena knock (DeathmatchModes.js),
// but bare hands, no coming back, and a shrinking ring.
//
// Who runs the round (alone, or a server's host) works out every shove:
// a guest's shove travels as a hit `s<who>` (like Laser Tag), and a shove
// on a guest goes back in the ext snapshot (`kn`, a string, numbered so
// each is used once). Meshes only (the sky glow under the ring), never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const SUMO_Y = 200
export const R0 = 9 // the ring's starting radius (blocks)
export const R_MIN = 4
export const ROUND = 150
export const SHRINK_AFTER = 40 // seconds into the round (guess)
export const SHRINK_EVERY = 10 // (guess)
export const WARN_S = 3
export const SHOVE_REACH = 2.8 // blocks (guess)
export const SHOVE_S = 0.8 // seconds between shoves (guess)
export const SHOVE_PUSH = 12 // blocks a second a shove throws you (guess)
export const SHOVE_UP = 4
export const LUNGE = 6 // my own step forward on a shove (guess)
const SHOVE_COS = Math.cos((40 * Math.PI) / 180) // the cone in front of you
const DECAY = 3 // how fast a knock slows (same as the player's)
const BOT_SHOVE = [0.9, 2.2] // seconds between a bot's shoves (guess)
const BOT_HIT = 0.6 // a bot's shove lands this often (guess)
const LEDGE_GAP = 6
const LEDGE_W = 5
const FLOOR = ['polishedblackstone', 'blackstone']
const EDGE = 'whiteconcrete'
const WARN = 'magmablock'

export class PartySumo {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.r = R0 // the ring's radius now
    this.warn = false // its outer edge glowing (about to go)
    this.knocks = [] // { n, id, x, z } - shoves on guests, for the snapshot
    this.knockN = 0
    this._seenKnock = -1
    this._shoveAt = 0 // my next shove (performance.now ms)
    this._shrinkIn = 0
    this._clock = 0
    this._drawnR = -1
    this._drawnWarn = false
    this._ledgeFor = ''
    this._glow = null
    // You hold a big foam glove (the knife's swing): the knife looks like
    // it while the mode is on (every screen), like Bonk Arena's hammer.
    const w = this.s?.bm?.game?.weapons
    if (w?.viewmodels?.melee) {
      this._knife = w.viewmodels.melee
      this._gloveVm = makeGlove()
      this._gloveVm.visible = false
      w.viewmodels.melee = this._gloveVm
      this._redrawHands()
    }
  }

  _redrawHands() {
    const tm = this.s?.bm?.tryMode
    if (tm && tm._gunId === 'melee') tm._gunId = null
  }

  // Bare hands only: no guns, no throwing the glove.
  gunAllowed(id) {
    return id === 'melee'
  }

  // The knife is called the Foam Glove here (ammo box, messages).
  gunName(id) {
    return id === 'melee' ? t('sumoGlove') : null
  }

  get noThrow() {
    return true
  }

  // No gun picker at the start (BuildSurvival.start).
  get handsOnly() {
    return true
  }

  get B() {
    return this.s.B
  }

  _cx() {
    return Math.floor(this.pm.home.x) + 0.5
  }

  _cz() {
    return Math.floor(this.pm.home.z) + 0.5
  }

  home(me) {
    return { x: Math.round(me.x), y: SUMO_Y + 1, z: Math.round(me.z) }
  }

  // Is (x, z) on the ring (radius r)?
  onRing(x, z, r = this.r) {
    if (!this.pm.home) return false
    return Math.hypot(Math.floor(x) + 0.5 - this._cx(), Math.floor(z) + 0.5 - this._cz()) <= r + 0.01
  }

  // A spot round the ring, `i` of `n`, `f` of the way out.
  ringSpot(i, n, f = 0.6) {
    const a = (i / Math.max(1, n)) * Math.PI * 2
    return { x: this._cx() + Math.cos(a) * this.r * f, z: this._cz() + Math.sin(a) * this.r * f }
  }

  // Where out players stand: a ledge off the ring's east side.
  ledge() {
    return { x: this._cx() + R0 + LEDGE_GAP + LEDGE_W / 2, y: SUMO_Y + 1, z: this._cz() }
  }

  begin() {
    this.r = R0
    this.warn = false
    this.knocks = []
    this._shrinkIn = SHRINK_AFTER
    this._clock = 0
    // Everyone needs a moment to arrive (a guest's spot comes in their
    // next sync).
    this._grace = 3
  }

  placeBot(b) {
    const at = this.ringSpot(b.n || Math.floor(Math.random() * 8), 8)
    b.x = b.tx = at.x
    b.z = b.tz = at.z
    b.y = b.ty = SUMO_Y + 1
    b.vy = 0
    b.knock = null
    b.shotIn = BOT_SHOVE[0] + Math.random() * (BOT_SHOVE[1] - BOT_SHOVE[0])
  }

  // --- the round (where it runs) ---

  run(people, dt) {
    const pm = this.pm
    this._clock += dt
    this._grace -= dt
    // Anyone below the ring is out.
    for (const p of this._grace > 0 ? [] : people) {
      if (pm.out.has(p.id) || p.y > SUMO_Y - 1) continue
      pm.out.add(p.id)
      if (p.bot) this._toLedge(p.bot)
    }
    const alive = people.filter((p) => !pm.out.has(p.id))
    if (alive.length <= 1 && people.length > 1) return pm._end(alive[0]?.id || 'tie')
    if (!alive.length) return pm._end('tie')
    // The ring shrinks (its edge glows first).
    if (this.r <= R_MIN) return
    this._shrinkIn -= dt
    this.warn = this._shrinkIn <= WARN_S
    if (this._shrinkIn > 0) return
    this.r -= 1
    this.warn = false
    this._shrinkIn = SHRINK_EVERY
  }

  timeUp() {
    this.pm._end('tie')
  }

  // A shove from `by` on `id` (both in the round, not out).
  shove(id, by) {
    const pm = this.pm
    if (pm.phase !== 'play' || id === by || pm.out.has(id) || pm.out.has(by)) return false
    const people = pm._people()
    const a = people.find((p) => p.id === by)
    const v = people.find((p) => p.id === id)
    if (!a || !v || Math.hypot(v.x - a.x, v.z - a.z) > SHOVE_REACH + 1.5) return false
    let dx = v.x - a.x
    let dz = v.z - a.z
    let len = Math.hypot(dx, dz)
    if (len < 0.01) {
      const r = Math.random() * Math.PI * 2
      dx = Math.cos(r)
      dz = Math.sin(r)
      len = 1
    }
    const kx = (dx / len) * SHOVE_PUSH
    const kz = (dz / len) * SHOVE_PUSH
    const b = pm.bots.get(id)
    if (b) {
      b.knock = { x: kx, z: kz }
      b.vy = Math.max(b.vy || 0, SHOVE_UP)
    } else if (id === pm.myId) this._knockMe(kx, kz)
    else {
      this.knocks.push({ n: ++this.knockN, id, x: +kx.toFixed(2), z: +kz.toFixed(2) })
      this.knocks = this.knocks.slice(-8)
    }
    return true
  }

  _knockMe(kx, kz, up = SHOVE_UP) {
    const tm = this.s.bm.tryMode
    if (!tm?.vel) return
    tm.knock = new THREE.Vector2(kx, kz)
    tm.vel.x = kx
    tm.vel.z = kz
    if (up) tm.vel.y = Math.max(tm.vel.y, up)
    try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
  }

  // My shove (fire): a lunge forward, and whoever is right in front of me
  // flies.
  shoot(ray) {
    const pm = this.pm
    if (pm.phase !== 'play' || pm.out.has(pm.myId)) return false
    const now = performance.now()
    if (now < this._shoveAt) return false
    this._shoveAt = now + SHOVE_S * 1000
    let fx = ray.direction.x
    let fz = ray.direction.z
    const fl = Math.hypot(fx, fz) || 1
    fx /= fl
    fz /= fl
    this._knockMe(fx * LUNGE, fz * LUNGE, 0)
    const target = this.inFront(pm.myId, fx, fz)
    if (!target) return true
    if (pm.runs) this.shove(target.id, pm.myId)
    else this.s.net?.queueHit(`s${target.id}`, 0)
    return { block: true }
  }

  // The nearest one still in, within reach and in the cone in front of
  // `id` (facing fx, fz).
  inFront(id, fx, fz) {
    const pm = this.pm
    const people = pm._people()
    const me = people.find((p) => p.id === id)
    if (!me) return null
    let best = null
    let bestD = SHOVE_REACH
    for (const p of people) {
      if (p.id === id || pm.out.has(p.id) || Math.abs(p.y - me.y) > 2) continue
      const dx = p.x - me.x
      const dz = p.z - me.z
      const d = Math.hypot(dx, dz)
      if (d > bestD) continue
      if (d > 0.6 && (dx * fx + dz * fz) / d < SHOVE_COS) continue
      best = p
      bestD = d
    }
    return best
  }

  // A guest's shove (hit `s<who>`).
  remoteHit(h) {
    const id = String(h.id)
    if (id[0] === 's') this.shove(id.slice(1), String(h.by || ''))
  }

  // A bot: a knocked one flies; else it heads for someone and shoves, and
  // keeps off the edge.
  moveBot(b, dt) {
    const pm = this.pm
    if (pm.out.has(b.id)) return false
    if (pm.phase === 'play' && !b.knock) {
      b.shotIn -= dt
      if (b.shotIn <= 0) {
        b.shotIn = BOT_SHOVE[0] + Math.random() * (BOT_SHOVE[1] - BOT_SHOVE[0])
        const near = pm._people().filter((p) => p.id !== b.id && !pm.out.has(p.id) && Math.hypot(p.x - b.x, p.z - b.z) < SHOVE_REACH)
        const p = near[Math.floor(Math.random() * near.length)]
        if (p && Math.random() < BOT_HIT) {
          b.tyaw = Math.atan2(p.x - b.x, p.z - b.z)
          this.shove(p.id, b.id)
        }
      }
    }
    const k = b.knock
    if (!k) return false
    const s = this.s
    const fy = Math.floor(b.y + 0.05)
    const free = (x, z) => !s._solid(Math.floor(x), fy, Math.floor(z)) && !s._solid(Math.floor(x), fy + 1, Math.floor(z))
    const nx = b.x + k.x * dt
    if (free(nx, b.z)) b.x = nx
    const nz = b.z + k.z * dt
    if (free(b.x, nz)) b.z = nz
    const f = Math.exp(-DECAY * dt)
    k.x *= f
    k.z *= f
    if (Math.hypot(k.x, k.z) < 0.3) b.knock = null
    b.vy = (b.vy || 0) - 30 * dt
    b.y += b.vy * dt
    const under = s._groundUnder(b.x, b.y + 0.05, b.z)
    if (b.y <= under) {
      b.y = under
      b.vy = 0
    }
    b.tx = b.x
    b.ty = b.y
    b.tz = b.z
    return true
  }

  botGoal(b, people) {
    const pm = this.pm
    if (pm.out.has(b.id)) {
      const l = this.ledge()
      return Math.hypot(l.x - b.x, l.z - b.z) > 1.5 ? l : { x: b.x, z: b.z, stay: true }
    }
    // Too near the edge: back towards the middle.
    const fromMid = Math.hypot(b.x - this._cx(), b.z - this._cz())
    if (fromMid > this.r - 1.5) return { x: this._cx(), z: this._cz() }
    let best = null
    let bestD = Infinity
    for (const p of people || pm._people()) {
      if (p.id === b.id || pm.out.has(p.id)) continue
      const d = Math.hypot(p.x - b.x, p.z - b.z)
      if (d < bestD) {
        bestD = d
        best = p
      }
    }
    if (!best) return { x: b.x, z: b.z, stay: true }
    return bestD < 1.2 ? { x: b.x, z: b.z, stay: true } : { x: best.x, z: best.z }
  }

  // A careful bot doesn't walk off the ring (PartyModes._moveBot).
  stepOK(b, cx, fy, cz) {
    return this.pm.out.has(b.id) || this.onRing(cx + 0.5, cz + 0.5)
  }

  _toLedge(b) {
    const l = this.ledge()
    b.x = b.tx = l.x + (Math.random() - 0.5) * 2
    b.z = b.tz = l.z + (Math.random() - 0.5) * 3
    b.y = b.ty = l.y
    b.vy = 0
    b.knock = null
  }

  markColor(id) {
    return this.pm.out.has(id) ? 0x777777 : null
  }

  // --- every screen ---

  // The ring's blocks follow its radius; the ledge goes in once.
  draw() {
    const pm = this.pm
    if (!pm.home) return
    const bm = this.s.bm
    const key = `${pm.home.x},${pm.home.z}`
    bm._suppressUndoRecording = true
    if (this._ledgeFor !== key) {
      this._ledgeFor = key
      this._drawnR = -1
      const l = this.ledge()
      for (let x = Math.floor(l.x - LEDGE_W / 2); x < l.x + LEDGE_W / 2; x++) {
        for (let z = Math.floor(l.z - LEDGE_W); z <= l.z + LEDGE_W; z++) this._put(x, SUMO_Y, z, 'polishedtuff')
      }
    }
    if (this._drawnR !== this.r || this._drawnWarn !== this.warn) {
      const cx = this._cx()
      const cz = this._cz()
      for (let x = Math.floor(cx - R0 - 1); x <= cx + R0 + 1; x++) {
        for (let z = Math.floor(cz - R0 - 1); z <= cz + R0 + 1; z++) {
          const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz)
          if (d > this.r + 0.01) {
            if (d <= R0 + 1.5) this._take(x, SUMO_Y, z)
            continue
          }
          const edge = d > this.r - 1
          this._put(x, SUMO_Y, z, edge ? (this.warn ? WARN : EDGE) : FLOOR[(x + z) & 1])
        }
      }
      this._drawnR = this.r
      this._drawnWarn = this.warn
    }
    bm._suppressUndoRecording = false
    this._keepMe()
    // A shove on me from the host (a guest's screen).
    if (!pm.runs) {
      for (const k of this.knocks) {
        if (k.n <= this._seenKnock) continue
        this._seenKnock = k.n
        if (k.id === pm.myId) this._knockMe(k.x, k.z)
      }
    }
    if (this._glow) this._glow.material.opacity = 0.35 + Math.sin(performance.now() / 600) * 0.1
  }

  _put(x, y, z, type) {
    const s = this.s
    const bm = s.bm
    if (bm.getBlockAt(x, y, z) === type) return
    if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
    bm.placeBlock(x, y, z, type, true)
    s._placed.set(bm._key(x, y, z), type)
  }

  _take(x, y, z) {
    const s = this.s
    const bm = s.bm
    if (!bm.getBlockAt(x, y, z)) return
    bm.removeBlock(x, y, z)
    s._placed.delete(bm._key(x, y, z))
  }

  // Fell off: up onto the ledge (before the long fall ends).
  _keepMe() {
    const pm = this.pm
    const tm = this.s.bm.tryMode
    if (!tm?.active || pm.phase === 'wait') return
    if (tm.pos.y > SUMO_Y - 3 || tm.pos.y < SUMO_Y - 60) return
    const l = this.ledge()
    this._tp(l.x, l.z)
    tm.knock = null
  }

  _tp(x, z) {
    const s = this.s
    const tm = s.bm.tryMode
    tm.pos.set(x, SUMO_Y + 1, z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * this.B, (SUMO_Y + 1 + 1.62) * this.B, z * this.B)
  }

  // A soft glow far under the ring (so the drop looks deep).
  build() {
    const B = this.B
    const glow = new THREE.Mesh(new THREE.CircleGeometry(R0 * 2.2 * B, 40), new THREE.MeshBasicMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }))
    glow.rotation.x = -Math.PI / 2
    glow.position.set(this._cx() * B, (SUMO_Y - 30) * B, this._cz() * B)
    this.pm.arena.add(glow)
    this._glow = glow
  }

  // Onto the ring, my own spot round it.
  enter() {
    const people = this.pm._people()
    const i = Math.max(0, people.findIndex((p) => p.id === this.pm.myId))
    const at = this.ringSpot(i, Math.max(2, people.length))
    this._tp(at.x, at.z)
    // Face the middle.
    this.s.bm._yaw = Math.atan2(-(this._cx() - at.x), -(this._cz() - at.z))
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) {
      this._seenKnock = this.knocks.length ? this.knocks[this.knocks.length - 1].n : -1
      this.enter()
    }
    if (pm.phase !== 'play') return
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
    for (const id of pm.out) {
      if (was.out.has(id)) continue
      try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
      s._message(id === pm.myId ? t('sumoYouOut') : t('sumoOut', { name: pm._name(id) }), 3)
    }
    if (this.warn && !this._warned) s._message(t('sumoShrink'), 2)
    this._warned = this.warn
  }

  startText() {
    return t('sumoStart')
  }

  hud() {
    const pm = this.pm
    const left = pm._people().filter((p) => !pm.out.has(p.id)).length
    return `${t('sumoHud', { n: left })}${pm.out.has(pm.myId) ? ` · ${t('partyPotatoOutTag')}` : ''}`
  }

  // No building on the ring or the ledge.
  protects(x, y, z) {
    const pm = this.pm
    if (!pm.home || y < SUMO_Y - 2 || y > SUMO_Y + 8) return false
    const cx = this._cx()
    const cz = this._cz()
    return x >= cx - R0 - 2 && x <= cx + R0 + LEDGE_GAP + LEDGE_W + 2 && z >= cz - R0 - 2 && z <= cz + R0 + 2
  }

  snap() {
    // The shoves as one string (n:id:x:z|...): the server's cleanPartyExt
    // turns lists of lists into zeros.
    return { sr: this.r, sw: this.warn ? 1 : 0, kn: this.knocks.map((k) => `${k.n}:${this.pm._out(k.id)}:${k.x}:${k.z}`).join('|') }
  }

  apply(d) {
    if (Number.isInteger(d.sr) && d.sr >= R_MIN && d.sr <= R0) this.r = d.sr
    this.warn = d.sw === 1
    if (typeof d.kn !== 'string') return
    this.knocks = d.kn
      .split('|')
      .map((k) => k.split(':'))
      .filter((k) => k.length === 4 && /^\d{1,9}$/.test(k[0]) && /^[A-Za-z0-9]{1,40}$/.test(k[1]) && Number.isFinite(Number(k[2])) && Number.isFinite(Number(k[3])))
      .slice(-8)
      .map(([n, id, x, z]) => ({ n: Number(n), id, x: Math.max(-SHOVE_PUSH, Math.min(SHOVE_PUSH, Number(x))), z: Math.max(-SHOVE_PUSH, Math.min(SHOVE_PUSH, Number(z))) }))
  }

  dispose() {
    this._glow = null
    const w = this.s?.bm?.game?.weapons
    if (this._gloveVm && w?.viewmodels?.melee === this._gloveVm) {
      w.viewmodels.melee = this._knife
      this._redrawHands()
    }
    this._gloveVm?.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.dispose()
      o.material.dispose()
    })
  }
}

// A big blocky foam glove, laid out like the knife's model (points along
// -z, tipped up), so the knife's swing and hands fit it. Meshes only.
export function makeGlove() {
  const group = new THREE.Group()
  const tilted = new THREE.Group()
  tilted.rotation.x = 0.35
  group.add(tilted)
  const box = (w, h, l, color, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0 }))
    m.position.set(x, y, z)
    m.castShadow = false
    m.frustumCulled = false
    tilted.add(m)
    return m
  }
  box(0.2, 0.18, 0.22, 0xe8443a, 0, 0, -0.22) // the padded fist
  box(0.07, 0.08, 0.1, 0xe8443a, 0.12, -0.02, -0.18) // thumb
  box(0.16, 0.14, 0.12, 0xffffff, 0, 0, -0.05) // cuff
  tilted.scale.setScalar(0.8)
  group.userData.glove = true
  return group
}
