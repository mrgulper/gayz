// Deathmatch grappling hook (2026-11-28, Gaymi's picks): a gadget, not a
// weapon. Press G (Settings > Controls, "grapple") or the hook button on a
// phone, aiming at a block up to HOOK_RANGE blocks away: a rope shoots out
// and zips you there in a straight line at HOOK_SPEED. Then it waits
// HOOK_CD seconds (a small ring by the crosshair, and the phone button,
// fill back up). Jump lets go early.
//
// - Hooking the side of a roof near its top edge lands you ON the roof
//   (the spot moves up to the top - LEDGE_SNAP).
// - Stuck on the way (a wall in between) or longer than HOOK_MAX_S: it
//   lets go, with a little hop.
// - Bots use it too: now and then, to reach an enemy up high or far away.
// - Off in Sticks & Stones and Last Block Standing (HOOK_OFF).
//
// Online: your own hook moves you on your screen (like walking); the rope
// goes out with your player state (PlayNet `hk`) so everyone sees it. The
// host runs the bots' hooks and sends them in the sync (PartyDeathmatch
// snap/apply `gk`). Meshes only, never a light. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { heldAction } from './Keybinds.js'

export const HOOK_RANGE = 40
export const HOOK_SPEED = 26
export const HOOK_CD = 6
export const HOOK_MAX_S = 2.5
export const HOOK_OFF = ['sticks', 'lastBlock']
const MIN_DIST = 3 // closer than this isn't worth a hook
const LEDGE_SNAP = 1.6 // a side hit this close under an open top lands on top
const ARRIVE = 0.9
const STUCK_S = 0.25
const POP_UP = 6 // the hop when it lets go
const BOT_SPEED_SHARE = 0.85
const BOT_TRY_EVERY = [1.5, 3]
const BOT_CD = [HOOK_CD, HOOK_CD + 4]
const ROPE_COLOR = 0x2b2b2b
const HEAD_COLOR = 0xb8b8b8

const play = (fn) => {
  try { fn() } catch { /* no audio */ }
}
const rand = ([a, b]) => a + Math.random() * (b - a)

export class DeathmatchHook {
  // d: the Deathmatch (PartyDeathmatch).
  constructor(d) {
    this.d = d
    this.mine = null // { x, y, z (feet aim), ax, ay, az (rope end), t, top, lastX, lastY, lastZ, still }
    this.cd = 0 // my cooldown seconds left
    this._wasDown = false
    this.botHooks = new Map() // bot id -> { x, y, z, ax, ay, az, t } (where the game runs; from the sync on a guest)
    this._ropes = new Map() // who -> { rope, head }
    this._ui = null
  }

  get on() {
    return !HOOK_OFF.includes(this.d.mode)
  }

  // Can I use it right now?
  ready() {
    const d = this.d
    const pm = d.pm
    return this.on && pm.phase === 'play' && !d._cam && !d.isOut(pm.myId) && d.hp.has(pm.myId) && !d.s.dead
  }

  // A new round (or a death): everything lets go.
  reset() {
    this._letGo(false)
    this.cd = 0
    this.botHooks.clear()
  }

  // From a phone's hook button, or the key.
  fire() {
    if (!this.ready()) return false
    if (this.mine) {
      this._letGo(true)
      return true
    }
    if (this.cd > 0) return false
    const s = this.d.s
    const cam = s.bm.camera
    const B = this.d.B
    const dir = new THREE.Vector3()
    cam.getWorldDirection(dir)
    const from = { x: cam.position.x / B, y: cam.position.y / B, z: cam.position.z / B }
    const hit = this._cast(from, dir, HOOK_RANGE)
    const p = s.bm.tryMode.pos
    if (!hit || Math.hypot(hit.ax - p.x, hit.ay - p.y - 1, hit.az - p.z) < MIN_DIST) {
      s._message(t('dmHookMiss'), 1.2)
      return false
    }
    this.mine = { ...hit, t: 0, lastX: p.x, lastY: p.y, lastZ: p.z, still: 0 }
    this.cd = HOOK_CD
    s.bm.tryMode.pullVel = (pos, dt) => this._pull(pos, dt)
    play(() => audioEngine.playSpecial?.('whoosh'))
    return true
  }

  // Walks a ray through the blocks: where it lands and where to pull to.
  // from / dir in blocks.
  _cast(from, dir, range) {
    const s = this.d.s
    const step = 0.1
    let prev = null
    for (let k = 0; k < range; k += step) {
      const x = from.x + dir.x * k
      const y = from.y + dir.y * k
      const z = from.z + dir.z * k
      const cx = Math.floor(x)
      const cy = Math.floor(y)
      const cz = Math.floor(z)
      if (!s._solid(cx, cy, cz)) {
        prev = { x, y, z, cx, cy, cz }
        continue
      }
      const ax = from.x + dir.x * Math.max(0, k - 0.15)
      const ay = from.y + dir.y * Math.max(0, k - 0.15)
      const az = from.z + dir.z * Math.max(0, k - 0.15)
      // The top of what it hit: open, and close above the hit? Land on it.
      let top = cy + 1
      while (top - cy < 3 && s._solid(cx, top, cz)) top++
      const open = !s._solid(cx, top, cz) && !s._solid(cx, top + 1, cz)
      const fromTop = prev && prev.cy >= cy + 1 && prev.cx === cx && prev.cz === cz
      if (open && (fromTop || top - ay <= LEDGE_SNAP)) {
        // Feet go just over the top, a little way onto the block.
        return { ax, ay, az, x: cx + 0.5 + (ax - cx - 0.5) * 0.6, y: top + 0.05, z: cz + 0.5 + (az - cz - 0.5) * 0.6, top: true }
      }
      // A wall: the body hangs at the spot (feet a bit under it).
      return { ax, ay, az, x: ax - dir.x * 0.4, y: ay - 1, z: az - dir.z * 0.4, top: false }
    }
    return null
  }

  // BuildTryMode asks this every frame while I'm hooked: my speed, or
  // null to let go.
  _pull(pos, dt) {
    const h = this.mine
    if (!h || !this.ready()) {
      this._letGo(false)
      return null
    }
    h.t += dt
    const dx = h.x - pos.x
    const dy = h.y + (h.top ? 0.4 : 0) - pos.y
    const dz = h.z - pos.z
    const len = Math.hypot(dx, dy, dz)
    const moved = Math.hypot(pos.x - h.lastX, pos.y - h.lastY, pos.z - h.lastZ)
    h.lastX = pos.x
    h.lastY = pos.y
    h.lastZ = pos.z
    h.still = moved < HOOK_SPEED * dt * 0.25 ? h.still + dt : 0
    if (len < ARRIVE || h.t > HOOK_MAX_S || h.still > STUCK_S) {
      const done = { x: (dx / (len || 1)) * 4, y: POP_UP, z: (dz / (len || 1)) * 4 }
      this._letGo(false)
      return done
    }
    // Slows a touch at the very end so you don't fly past.
    const v = HOOK_SPEED * Math.min(1, 0.45 + len / 4)
    // Going onto a roof and bumped its wall (feet under the edge): straight
    // up over the lip, then on.
    if (h.top && pos.y < h.y && this.d.s.bm.tryMode._pushingWall) {
      h.still = 0
      return { x: (dx / len) * 2, y: HOOK_SPEED * 0.6, z: (dz / len) * 2 }
    }
    return { x: (dx / len) * v, y: (dy / len) * v, z: (dz / len) * v }
  }

  _letGo(byJump) {
    const tm = this.d.s?.bm?.tryMode
    if (tm && this.mine) tm.pullVel = null
    this.mine = null
    if (byJump && tm?.vel) tm.vel.y = Math.max(tm.vel.y, POP_UP)
  }

  // Every screen, every frame (PartyDeathmatch.draw): the key, my cooldown,
  // the ropes and the ring.
  update(dt) {
    const d = this.d
    const s = d.s
    const bm = s.bm
    this.cd = Math.max(0, this.cd - dt)
    const down = !!bm && heldAction(bm._keys, 'grapple')
    if (down && !this._wasDown && !bm.menuOpen) this.fire()
    this._wasDown = down
    // Jump lets go.
    if (this.mine && bm && heldAction(bm._keys, 'jump') && this.mine.t > 0.15) this._letGo(true)
    if (this.mine && !this.ready()) this._letGo(false)
    this._drawRopes()
    this._renderUi()
  }

  // Where the game runs: bots decide and zip (PartyDeathmatch.run).
  botThink(b, people, dt) {
    const d = this.d
    if (!this.on || d.pm.phase !== 'play' || this.botHooks.has(b.id)) return
    b.hookCd = (b.hookCd ?? rand(BOT_TRY_EVERY)) - dt
    if (b.hookCd > 0) return
    b.hookCd = rand(BOT_TRY_EVERY)
    // The nearest enemy that's up high, or far off.
    let foe = null
    let fd = Infinity
    for (const p of people) {
      if (!d._foe(b.id, p.id) || !d.hp.has(p.id) || d.isOut(p.id)) continue
      const dist = Math.hypot(p.x - b.x, p.z - b.z)
      if (dist < fd) {
        fd = dist
        foe = p
      }
    }
    if (!foe) return
    const high = foe.y > b.y + 2.5
    const far = fd > 22 && Math.random() < 0.35
    if (!high && !far) return
    const from = { x: b.x, y: b.y + 1.5, z: b.z }
    const to = { x: foe.x - from.x, y: foe.y + 0.3 - from.y, z: foe.z - from.z }
    const len = Math.hypot(to.x, to.y, to.z)
    if (len < MIN_DIST) return
    const hit = this._cast(from, { x: to.x / len, y: to.y / len, z: to.z / len }, Math.min(HOOK_RANGE, len + 1))
    if (!hit || Math.hypot(hit.x - b.x, hit.y - b.y, hit.z - b.z) < MIN_DIST) return
    this.botHooks.set(b.id, { ...hit, t: 0, still: 0 })
    b.hookCd = rand(BOT_CD)
  }

  // Where the game runs: a hooked bot zips instead of walking
  // (PartyModes ext.moveBot). True while it's on the rope.
  moveBot(b, dt) {
    const h = this.botHooks.get(b.id)
    if (!h) return false
    const d = this.d
    if (!this.on || d.pm.phase !== 'play' || !d.hp.has(b.id)) {
      this.botHooks.delete(b.id)
      return false
    }
    h.t += dt
    const dx = h.x - b.x
    const dy = h.y + (h.top ? 0.4 : 0) - b.y
    const dz = h.z - b.z
    const len = Math.hypot(dx, dy, dz)
    const v = HOOK_SPEED * BOT_SPEED_SHARE * dt
    const s = d.s
    const nx = b.x + (dx / (len || 1)) * Math.min(v, len)
    const ny = b.y + (dy / (len || 1)) * Math.min(v, len)
    const nz = b.z + (dz / (len || 1)) * Math.min(v, len)
    const solidAt = (x, y, z) => s._solid(Math.floor(x), Math.floor(y + 0.5), Math.floor(z)) || s._solid(Math.floor(x), Math.floor(y + 1.5), Math.floor(z))
    let blocked = solidAt(nx, ny, nz)
    // Going onto a roof and its wall's in the way: up over the lip.
    if (blocked && h.top && b.y < h.y && !solidAt(b.x, b.y + v, b.z)) {
      b.y += v
      blocked = false
      b.vy = 0
      b.tx = b.x
      b.ty = b.y
      b.tz = b.z
      h.still = 0
      return true
    }
    h.still = blocked ? h.still + dt : 0
    if (len < ARRIVE || h.t > HOOK_MAX_S || h.still > STUCK_S) {
      this.botHooks.delete(b.id)
      b.vy = POP_UP
      return false
    }
    if (!blocked) {
      b.x = nx
      b.y = ny
      b.z = nz
    }
    b.vy = 0
    if (len > 0.5) b.tyaw = Math.atan2(dx, dz)
    b.tx = b.x
    b.ty = b.y
    b.tz = b.z
    return true
  }

  rename(a, b) {
    if (this.botHooks.has(a)) {
      this.botHooks.set(b, this.botHooks.get(a))
      this.botHooks.delete(a)
    }
  }

  // My rope for my player state (PlayNet `hk`): [x, y, z] or null.
  netState() {
    const h = this.mine
    if (!h) return null
    const r = (v) => Math.round(v * 10) / 10
    return [r(h.ax), r(h.ay), r(h.az)]
  }

  // --- drawing (every screen) ---

  _drawRopes() {
    const d = this.d
    const pm = d.pm
    const s = d.s
    const scene = s.bm?.scene
    if (!scene) return
    const want = new Map() // who -> { from, to }
    const play = pm.phase === 'play'
    if (play && this.mine) {
      const p = s.bm.tryMode.pos
      want.set('me', { from: { x: p.x, y: p.y + 1.2, z: p.z }, to: { x: this.mine.ax, y: this.mine.ay, z: this.mine.az } })
    }
    if (play) {
      for (const [id, h] of this.botHooks) {
        const b = pm.bots.get(id)
        if (b) want.set(id, { from: { x: b.x, y: b.y + 1.2, z: b.z }, to: { x: h.ax, y: h.ay, z: h.az } })
      }
      for (const [pid, p] of s.net?.players || []) {
        if (!p.seen || !Array.isArray(p.hk)) continue
        const [x, y, z] = p.hk
        want.set(pid, { from: { x: p.x, y: p.y + 1.2, z: p.z }, to: { x, y, z } })
      }
    }
    for (const [who, fx] of this._ropes) {
      if (want.has(who)) continue
      this._ropes.delete(who)
      this._dropMesh(scene, fx)
    }
    const B = d.B
    const a = new THREE.Vector3()
    const c = new THREE.Vector3()
    for (const [who, w] of want) {
      let fx = this._ropes.get(who)
      if (!fx) {
        const rope = new THREE.Mesh(new THREE.BoxGeometry(0.06 * B, 0.06 * B, 1), new THREE.MeshBasicMaterial({ color: ROPE_COLOR }))
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.25 * B, 0.25 * B, 0.25 * B), new THREE.MeshBasicMaterial({ color: HEAD_COLOR }))
        scene.add(rope, head)
        fx = { rope, head }
        this._ropes.set(who, fx)
      }
      a.set(w.from.x * B, w.from.y * B, w.from.z * B)
      c.set(w.to.x * B, w.to.y * B, w.to.z * B)
      const len = a.distanceTo(c)
      fx.rope.position.copy(a).lerp(c, 0.5)
      fx.rope.scale.set(1, 1, Math.max(0.001, len))
      fx.rope.lookAt(c)
      fx.head.position.copy(c)
    }
  }

  _dropMesh(scene, fx) {
    for (const m of [fx.rope, fx.head]) {
      scene.remove(m)
      m.geometry.dispose()
      m.material.dispose()
    }
  }

  // The small ring by the crosshair: full = ready, filling = cooling down.
  // Part of the 3D view (like the hit marker), so the same in every theme.
  _renderUi() {
    const show = this.on && this.d.pm.phase === 'play' && !this.d._cam && !!this.d.s.bm?.tryMode?.active
    if (!this._ui && !show) return
    if (!this._ui) {
      const el = document.createElement('div')
      el.id = 'dm-hook-ring'
      document.body.appendChild(el)
      this._ui = el
    }
    const p = this.cd > 0 ? 1 - this.cd / HOOK_CD : 1
    const key = show ? `${Math.round(p * 40)}|${this.mine ? 1 : 0}` : 'off'
    if (key === this._uiKey) return
    this._uiKey = key
    this._ui.style.display = show ? 'block' : 'none'
    this._ui.style.setProperty('--p', p.toFixed(3))
    this._ui.classList.toggle('ready', p >= 1)
    this._ui.classList.toggle('on', !!this.mine)
    // The phone button shows the same fill.
    const btn = document.querySelector('#touch-play .tp-hook')
    if (btn) {
      btn.style.setProperty('--p', p.toFixed(3))
      btn.classList.toggle('cooling', p < 1)
    }
  }

  // The bots' hooks for the sync (where the game runs).
  snap(out) {
    const r = (v) => Math.round(v * 10) / 10
    return [...this.botHooks].map(([id, h]) => `${out(id)},${r(h.ax)},${r(h.ay)},${r(h.az)}`).join(';')
  }

  // A guest: the host's bot hooks (only the rope ends - they're drawn).
  apply(v, ok) {
    if (typeof v !== 'string') return
    this.botHooks = new Map(v.split(';').map((s) => s.split(',')).filter((p) => p.length === 4 && ok(p[0]) && p.slice(1).every((n) => Number.isFinite(Number(n)))).map(([id, x, y, z]) => [id, { ax: +x, ay: +y, az: +z }]))
  }

  dispose() {
    this._letGo(false)
    const scene = this.d.s?.bm?.scene
    for (const fx of this._ropes.values()) if (scene) this._dropMesh(scene, fx)
    this._ropes.clear()
    this._ui?.remove()
    this._ui = null
  }
}

// Remote players' rope end from their state: [x, y, z] or null.
export function cleanHook(v) {
  if (!Array.isArray(v) || v.length !== 3) return null
  const n = v.map(Number)
  return n.every((x) => Number.isFinite(x) && Math.abs(x) < 1e6) ? n : null
}
