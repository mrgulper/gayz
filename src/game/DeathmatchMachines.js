// Moving map parts and traps (2026-11-29, nine-ideas batch 3). Owned by
// PartyDeathmatch (`dm.machines`); only maps with a `machines` list have
// any (the Factory - DeathmatchFactory.js says where everything goes).
//
// Moving parts are real blocks that move a block at a time:
//   Elevators: wait at the bottom, ride up to `top`, wait, ride down.
//   Sliders: slide across a trench and back.
//   The spinning bridge: turns 45 degrees round the Pit's middle every
//   `every` seconds (along x, corner to corner, along z, the other corners).
// Whoever stands on a part moves with it (each screen moves its own
// player; where the game runs, the bots too). Someone a block lands on is
// put on top of it.
//
// Every part's place is worked out from the machines' clock (`t`, seconds
// since the round started), so every screen moves them the same way; the
// host sends its clock now and then and a guest catches up.
//
// Traps: shoot (or hit) a red button. A trapdoor opens under whoever is on
// it for DOOR_OPEN_S; the spike floor warns for SPIKE_WARN_S, then its
// spikes are up for SPIKE_S and hurt whoever is on it (SPIKE_HIT every
// SPIKE_TICK_S). Then the button is grey for TRAP_COOL_S. A trap kill (a
// fall within TRAP_CREDIT_S of the trapdoor, or the spikes) counts for
// whoever pressed it - only on their enemies. Bots press a button when an
// enemy of theirs is on its trap. A guest's press goes to the host
// (PlayNet hit `dmx:<trap>`); the host sends the traps in the sync (`mx`).
//
// The parts' cells never break (the arena's breakable blocks are the
// rest). Bots don't plan routes over moving parts (they walk round).
// Meshes only (the spikes), never a light. All numbers below are guesses.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'

export const ELEV_STEP_S = 0.45
export const ELEV_WAIT_S = 3
export const SLIDE_STEP_S = 0.5
export const SLIDE_WAIT_S = 2
export const DOOR_OPEN_S = 3
export const SPIKE_WARN_S = 0.6
export const SPIKE_S = 3
export const SPIKE_HIT = 20
export const SPIKE_TICK_S = 0.5
export const TRAP_COOL_S = 15
export const TRAP_CREDIT_S = 8
const BOT_PRESS_R = 30 // a bot this close to a button may press it
const BOT_PRESS_RATE = 0.8 // how likely a second, while an enemy is on the trap
const PRESS_SEND_MS = 400 // a guest asks the host at most this often
const RESYNC_S = 0.3 // a guest's clock this far off the host's jumps to it

const ELEV_TYPE = 'yellowconcrete'
const SLIDE_TYPE = 'orangeconcrete'
const BRIDGE_TYPE = 'iron'
const DOOR_TYPE = 'iron'
const BUTTON_ON = 'redconcrete'
const BUTTON_OFF = 'grayconcrete'
const BODY_H = 1.7
const SPIKE_UP = 0.75 // how far the spikes come out (blocks)
const SPIKE_PEEK = 0.22 // ...while warning

const COS45 = Math.SQRT1_2

// Steps (0..n) of something that waits, goes n steps, waits, comes back.
function bounce(time, n, step, wait) {
  const period = 2 * wait + 2 * n * step
  let ph = ((time % period) + period) % period
  if (ph < wait) return 0
  ph -= wait
  if (ph < n * step) return Math.min(n, Math.floor(ph / step) + 1)
  ph -= n * step
  if (ph < wait) return n
  ph -= wait
  return n - Math.min(n, Math.floor(ph / step) + 1)
}

// The bridge's cells along one of its four ways (0: along x, 1: corner to
// corner, 2: along z, 3: the other corners), 3 wide.
function bridgeCells(r, k) {
  const out = []
  for (let x = -r; x <= r; x++) {
    for (let z = -r; z <= r; z++) {
      const on = k === 0 ? Math.abs(z) <= 1 : k === 1 ? Math.abs(x - z) <= 1 : k === 2 ? Math.abs(x) <= 1 : Math.abs(x + z) <= 1
      if (on) out.push([x, 0, z, BRIDGE_TYPE])
    }
  }
  return out
}

function patch(x0, z0, w, d, y, type) {
  const out = []
  for (let x = x0; x < x0 + w; x++) for (let z = z0; z < z0 + d; z++) out.push([x, y, z, type])
  return out
}

export class DeathmatchMachines {
  constructor(dm, floorY) {
    this.dm = dm
    this.Y = floorY
    this.t = 0
    this.parts = [] // { kind, state, want(t), cells(state), carry?(body, from, to, home) }
    this.traps = [] // { kind, x0, z0, w, d, button, on, cool, by, tick, mesh, rise }
    this.held = new Map() // block key -> type: the blocks the machines hold now
    this._nav = new Set() // 'x,z' (from the middle): floor cells bots don't plan over
    this.drop = new Map() // id -> { by, at }: who was over an open trapdoor
    this._sentAt = 0
    this._home = null
  }

  get s() {
    return this.dm.s
  }

  get on() {
    return this.parts.length > 0
  }

  // The map is up (PartyDeathmatch.draw): its machines go in.
  build(map) {
    this.clear()
    const M = map?.machines
    const h = this.dm.pm.home
    if (!M || !h) return
    this._home = [Math.floor(h.x), Math.floor(h.z)]
    for (const e of M.elevators || []) {
      this.parts.push({
        kind: 'elevator',
        state: null,
        want: (t) => bounce(t + (e.offset || 0), e.top, ELEV_STEP_S, ELEV_WAIT_S),
        cells: (st) => patch(e.x0, e.z0, e.w, e.d, st, ELEV_TYPE),
        carry: (p, from, to) => { p.y += to - from },
      })
      for (const [x, , z] of patch(e.x0, e.z0, e.w, e.d, 0)) this._nav.add(`${x},${z}`)
    }
    for (const s of M.sliders || []) {
      this.parts.push({
        kind: 'slider',
        state: null,
        want: (t) => bounce(t + (s.offset || 0), s.n, SLIDE_STEP_S, SLIDE_WAIT_S),
        cells: (st) => patch(s.x0 + s.dx * st, s.z0, s.w, s.d, 0, SLIDE_TYPE),
        carry: (p, from, to) => { p.x += s.dx * (to - from) },
      })
      for (let k = 0; k <= s.n; k++) for (const [x, , z] of patch(s.x0 + s.dx * k, s.z0, s.w, s.d, 0)) this._nav.add(`${x},${z}`)
    }
    if (M.bridge) {
      const { r, every } = M.bridge
      this.parts.push({
        kind: 'bridge',
        state: null,
        want: (t) => Math.floor(Math.max(0, t) / every) % 4,
        cells: (st) => bridgeCells(r, st),
        // Turned round the middle of the Pit's middle cell, 45 degrees a step.
        carry: (p, from, to, [hx, hz]) => {
          const steps = (((to - from) % 4) + 4) % 4
          for (let i = 0; i < steps; i++) {
            const x = p.x - hx - 0.5
            const z = p.z - hz - 0.5
            p.x = hx + 0.5 + (x - z) * COS45
            p.z = hz + 0.5 + (x + z) * COS45
          }
        },
      })
      for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) this._nav.add(`${x},${z}`)
    }
    for (const tr of M.traps || []) {
      const trap = { ...tr, on: 0, cool: 0, by: '', tick: 0, mesh: null, rise: 0 }
      this.traps.push(trap)
      if (tr.kind === 'door') {
        this.parts.push({ kind: 'door', state: null, want: () => (trap.on > 0 ? 1 : 0), cells: (st) => (st ? [] : patch(tr.x0, tr.z0, tr.w, tr.d, 0, DOOR_TYPE)) })
      } else this._spikeMesh(trap)
      this.parts.push({ kind: 'button', state: null, want: () => (trap.cool > 0 ? 0 : 1), cells: (st) => [[...tr.button, st ? BUTTON_ON : BUTTON_OFF]] })
    }
    this.t = 0
    this._step(false)
  }

  // A different map (or the game ended): the machines' blocks go.
  clear() {
    const bm = this.s?.bm
    if (bm) {
      const was = bm._suppressUndoRecording
      bm._suppressUndoRecording = true
      for (const [key, type] of this.held) {
        const [x, y, z] = key.split(',').map(Number)
        if (bm.getBlockAt(x, y, z) === type) bm.removeBlock(x, y, z)
      }
      bm._suppressUndoRecording = was
    }
    this.held.clear()
    for (const tr of this.traps) this._dropMesh(tr)
    this.parts = []
    this.traps = []
    this._nav.clear()
    this.drop.clear()
    this._home = null
  }

  dispose() {
    this.clear()
  }

  // A new round (every screen): the clock back to 0, every part home,
  // every trap ready.
  reset() {
    this.t = 0
    for (const tr of this.traps) {
      tr.on = 0
      tr.cool = 0
      tr.by = ''
      tr.tick = 0
    }
    this.drop.clear()
    this._step(false)
  }

  // --- the blocks ---

  _abs(c) {
    const [hx, hz] = this._home
    return [hx + c[0], this.Y + c[1], hz + c[2]]
  }

  _set(c) {
    const bm = this.s.bm
    const [x, y, z] = this._abs(c)
    const was = bm.getBlockAt(x, y, z)
    if (was === c[3]) {
      this.held.set(bm._key(x, y, z), c[3])
      return
    }
    // (Builder Wars: a block someone built in its way goes.)
    if (was) {
      bm.removeBlock(x, y, z)
      this.s._placed?.delete(bm._key(x, y, z))
    }
    bm.placeBlock(x, y, z, c[3], true)
    this.held.set(bm._key(x, y, z), c[3])
  }

  _unset(c) {
    const bm = this.s.bm
    const [x, y, z] = this._abs(c)
    const key = bm._key(x, y, z)
    if (bm.getBlockAt(x, y, z) === c[3]) bm.removeBlock(x, y, z)
    this.held.delete(key)
  }

  // The bodies this screen moves: my own (not while watching), and the
  // bots where the game runs.
  _bodies() {
    const dm = this.dm
    const out = []
    const tm = this.s.bm?.tryMode
    if (tm?.pos && !this.s.spectating && !dm._cam) out.push({ p: tm.pos, me: true })
    if (dm.pm.runs) for (const b of dm.pm.bots.values()) out.push({ p: b })
    return out
  }

  // Moves `part` to `want`; carry: take whoever stands on it along.
  _move(part, want, carry) {
    const bm = this.s.bm
    const key = (c) => `${c[0]},${c[1]},${c[2]}`
    const oldC = part.state === null ? [] : part.cells(part.state)
    const newC = part.cells(want)
    const oldM = new Map(oldC.map((c) => [key(c), c]))
    const newM = new Map(newC.map((c) => [key(c), c]))
    const [hx, hz] = this._home
    const bodies = this._bodies()
    const riders = []
    if (carry && part.carry) {
      for (const b of bodies) {
        const cx = Math.floor(b.p.x) - hx
        const cz = Math.floor(b.p.z) - hz
        for (const c of oldC) {
          if (c[0] !== cx || c[2] !== cz) continue
          const top = this.Y + c[1] + 1
          if (b.p.y >= top - 0.15 && b.p.y <= top + 0.8) riders.push(b)
          break
        }
      }
    }
    const was = bm._suppressUndoRecording
    bm._suppressUndoRecording = true
    for (const c of oldC) {
      const n = newM.get(key(c))
      if (!n || n[3] !== c[3]) this._unset(c)
    }
    for (const b of riders) part.carry(b.p, part.state, want, this._home)
    const placed = []
    for (const c of newC) {
      const o = oldM.get(key(c))
      if (o && o[3] === c[3]) continue
      this._set(c)
      placed.push(c)
    }
    bm._suppressUndoRecording = was
    part.state = want
    // Someone a block just landed in: on top of it.
    for (const b of bodies) {
      const cx = Math.floor(b.p.x) - hx
      const cz = Math.floor(b.p.z) - hz
      for (const c of placed) {
        if (c[0] !== cx || c[2] !== cz) continue
        const cy = this.Y + c[1]
        if (b.p.y < cy + 1 && b.p.y + BODY_H > cy) {
          b.p.y = cy + 1
          if (b.me) this.s.bm.tryMode.vel?.set?.(0, 0, 0)
          else if ('vy' in b.p) b.p.vy = 0
        }
      }
    }
  }

  // Every part where its clock says.
  _step(carry) {
    if (!this._home || !this.s?.bm) return
    for (const part of this.parts) {
      const want = part.want(this.t)
      if (want === part.state) continue
      // (A big jump - a guest catching up - moves nobody.)
      const near = part.state !== null && (part.kind === 'bridge' ? (((want - part.state) % 4) + 4) % 4 === 1 : Math.abs(want - part.state) === 1)
      this._move(part, want, carry && near)
    }
  }

  // Every frame, every screen.
  update(dt) {
    if (!this.on || !this._home) return
    dt = Number.isFinite(dt) ? Math.min(0.25, Math.max(0, dt)) : 0
    this.t += dt
    for (const tr of this.traps) {
      tr.on = Math.max(0, tr.on - dt)
      tr.cool = Math.max(0, tr.cool - dt)
    }
    this._step(true)
    this._drawSpikes(dt)
  }

  // --- traps ---

  _over(tr, p) {
    const [hx, hz] = this._home
    const x = Math.floor(p.x) - hx
    const z = Math.floor(p.z) - hz
    return x >= tr.x0 && x < tr.x0 + tr.w && z >= tr.z0 && z < tr.z0 + tr.d
  }

  // Where the game runs, every frame of a round.
  run(people, dt) {
    const dm = this.dm
    if (!this.traps.length || !this._home || dm.pm.phase !== 'play') return
    for (const tr of this.traps) {
      if (tr.on > 0 && tr.kind === 'door') {
        // Over the open trapdoor: falling now is the presser's kill.
        for (const p of people) if (this._over(tr, p) && p.y < this.Y + 1.6) this.drop.set(p.id, { by: tr.by, at: dm._clock || 0 })
      } else if (tr.on > 0 && tr.on <= SPIKE_S) {
        tr.tick -= dt
        if (tr.tick > 0) continue
        tr.tick = SPIKE_TICK_S
        for (const p of people) {
          if (!this._over(tr, p) || p.y < this.Y + 0.9 || p.y > this.Y + 1.9) continue
          dm._killW = 'trap'
          dm._hit(p.id, SPIKE_HIT, tr.by)
          dm._killW = ''
        }
      }
    }
    this._botsPress(people, dt)
  }

  // A bot near a ready button with an enemy (and no friend) on its trap.
  _botsPress(people, dt) {
    const dm = this.dm
    for (let i = 0; i < this.traps.length; i++) {
      const tr = this.traps[i]
      if (tr.cool > 0) continue
      const on = people.filter((p) => this._over(tr, p) && dm.hp.has(p.id) && !dm.isOut(p.id) && p.y < this.Y + 2)
      if (!on.length) continue
      const [hx, hz] = this._home
      const bx = hx + tr.button[0] + 0.5
      const bz = hz + tr.button[2] + 0.5
      for (const b of dm.pm.bots.values()) {
        if (!dm.hp.has(b.id) || dm.isOut(b.id) || dm.prot.has(b.id)) continue
        if (Math.hypot(b.x - bx, b.z - bz) > BOT_PRESS_R) continue
        if (!on.every((p) => dm._foe(b.id, p.id))) continue
        if (Math.random() > BOT_PRESS_RATE * dt) continue
        b.tyaw = Math.atan2(bx - b.x, bz - b.z)
        b.faceT = 0.7
        this.press(i, b.id)
        break
      }
    }
  }

  // Trap i's button pressed by `by` (where the game runs).
  press(i, by) {
    const dm = this.dm
    const tr = this.traps[i]
    if (!tr || tr.cool > 0 || dm.pm.phase !== 'play' || !dm.hp.has(by) || dm.isOut(by)) return false
    tr.on = tr.kind === 'door' ? DOOR_OPEN_S : SPIKE_WARN_S + SPIKE_S
    tr.cool = TRAP_COOL_S
    tr.by = by
    tr.tick = 0
    try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
    this._step(true)
    return true
  }

  // A guest pressed trap i (on the host).
  remote(id, by) {
    const i = Number(id.slice(4))
    if (Number.isInteger(i)) this.press(i, by)
  }

  _buttonAt(x, y, z) {
    if (!this._home) return -1
    const [hx, hz] = this._home
    return this.traps.findIndex((tr) => hx + tr.button[0] === x && this.Y + tr.button[1] === y && hz + tr.button[2] === z)
  }

  // Is (x, y, z) one of the machines' blocks now (they never break)?
  isPart(x, y, z) {
    return this.held.has(this.s.bm._key(x, y, z))
  }

  isButton(x, y, z) {
    return this._buttonAt(x, y, z) >= 0
  }

  // My shot or my hand hit (x, y, z): a button presses. true: it was one
  // of the machines' blocks.
  hitAt(x, y, z) {
    if (!this.isPart(x, y, z)) return false
    const i = this._buttonAt(x, y, z)
    if (i < 0) return true
    const dm = this.dm
    const pm = dm.pm
    if (pm.runs) this.press(i, pm.myId)
    else if (this.traps[i].cool <= 0 && performance.now() - this._sentAt > PRESS_SEND_MS) {
      this._sentAt = performance.now()
      this.s.net?.queueHit(`dmx:${i}`, 0)
    }
    return true
  }

  // `id` fell into the void: off an open trapdoor not long ago = the
  // presser's kill (their enemies only).
  fellBy(id) {
    const r = this.drop.get(id)
    this.drop.delete(id)
    const dm = this.dm
    if (!r || (dm._clock || 0) - r.at > TRAP_CREDIT_S || r.by === id || !dm._foe(r.by, id)) return ''
    return r.by
  }

  rename(from, to) {
    if (this.drop.has(from)) {
      this.drop.set(to, this.drop.get(from))
      this.drop.delete(from)
    }
    for (const r of this.drop.values()) if (r.by === from) r.by = to
    for (const tr of this.traps) if (tr.by === from) tr.by = to
  }

  // Bots don't plan a way over a moving part's floor cell.
  navBlocked(x, z) {
    return this._nav.has(`${x},${z}`)
  }

  // --- the spikes ---

  _spikeMesh(tr) {
    const bm = this.s?.bm
    if (!bm?.scene) return
    const B = this.dm.B
    const geo = new THREE.ConeGeometry(0.13 * B, SPIKE_UP * B, 6)
    const mat = new THREE.MeshLambertMaterial({ color: 0xb8bcc4 })
    const mesh = new THREE.InstancedMesh(geo, mat, tr.w * tr.d * 4)
    mesh.visible = false
    mesh.frustumCulled = false
    bm.scene.add(mesh)
    tr.mesh = mesh
    tr.rise = -1
  }

  _dropMesh(tr) {
    if (!tr.mesh) return
    tr.mesh.parent?.remove(tr.mesh)
    tr.mesh.geometry.dispose()
    tr.mesh.material.dispose()
    tr.mesh = null
  }

  _drawSpikes(dt) {
    const B = this.dm.B
    const [hx, hz] = this._home
    const m = new THREE.Matrix4()
    for (const tr of this.traps) {
      if (!tr.mesh) continue
      const goal = tr.on > SPIKE_S ? SPIKE_PEEK : tr.on > 0 ? SPIKE_UP : 0
      const rise = tr.rise < 0 ? goal : goal > tr.rise ? Math.min(goal, tr.rise + dt * 8) : Math.max(goal, tr.rise - dt * 3)
      if (rise === tr.rise) continue
      tr.rise = rise
      tr.mesh.visible = rise > 0.01
      if (!tr.mesh.visible) continue
      let n = 0
      for (let x = 0; x < tr.w; x++) {
        for (let z = 0; z < tr.d; z++) {
          for (const [ox, oz] of [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]]) {
            m.makeTranslation((hx + tr.x0 + x + ox) * B, (this.Y + 1 - SPIKE_UP / 2 + rise) * B, (hz + tr.z0 + z + oz) * B)
            tr.mesh.setMatrixAt(n++, m)
          }
        }
      }
      tr.mesh.instanceMatrix.needsUpdate = true
    }
  }

  // --- the sync ---

  // "clock;on,cool;on,cool..." (tenths of a second).
  snap() {
    if (!this.on) return ''
    return [Math.round(this.t * 10), ...this.traps.map((tr) => `${Math.round(tr.on * 10)},${Math.round(tr.cool * 10)}`)].join(';')
  }

  apply(str) {
    if (typeof str !== 'string' || !str || !this.on) return
    const [t, ...rest] = str.split(';').slice(0, 1 + this.traps.length)
    const tt = Number(t) / 10
    if (Number.isFinite(tt) && tt >= 0 && Math.abs(tt - this.t) > RESYNC_S) this.t = tt
    rest.forEach((r, i) => {
      const [on, cool] = r.split(',').map((v) => Number(v) / 10)
      const tr = this.traps[i]
      if (!tr) return
      if (Number.isFinite(on)) tr.on = Math.max(0, Math.min(SPIKE_WARN_S + SPIKE_S, on))
      if (Number.isFinite(cool)) tr.cool = Math.max(0, Math.min(TRAP_COOL_S, cool))
    })
  }
}
