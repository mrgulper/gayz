// Board Up (2026-12-07, seventeenth idea list #1: "nail planks over a
// house's doors at night; zombies rip planks off one by one; re-nail
// them"). Owned by BuildSurvival (`s.boards`).
//
// - Crouch and use (C + E, or the crouch + use buttons on phones) on a
//   closed door to nail a plank across it. Each plank costs one planks
//   block from your inventory (any wood planks - break wooden blocks to
//   get some). Up to MAX_PLANKS per door.
// - A boarded door won't open. Use it without crouching to pry one plank
//   off again (you get the plank back).
// - A zombie at a boarded door rips one plank off every RIP_S seconds,
//   then bashes the bare door open as usual (SurvivalZombies). Zombies
//   look for another way in first: every plank makes the door a longer
//   way round for them (SurvivalPaths._neighbors).
// - A door that's opened, broken or gone loses its planks.
// - Party modes and the spin ring are left out. On a server only the host
//   can board up (the host runs the zombies). Every number is a guess.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'

export const MAX_PLANKS = 3
export const RIP_S = 2.5 // a zombie takes this long per plank
export const PATH_EXTRA = 3 // each plank adds this much to the zombies' way through
const NAIL_COOLDOWN = 0.35
const CHECK_EVERY = 0.5
// The planks' heights over the door's bottom, and their slant.
const ROWS = [[0.45, 0.12], [1.05, -0.1], [1.6, 0.08]]

let plankGeo = null
let plankMat = null

const isPlanks = (id) => /planks$/.test(id || '')

export class BoardUp {
  constructor(survival) {
    this.s = survival
    this.doors = new Map() // "x,bottomY,z" -> { x, y, z, facing, n, meshes }
    this.nailed = 0
    this._nextAt = 0
    this._checkIn = 0
    this._told = false
  }

  get allowed() {
    const s = this.s
    return !!s.active && !s.party && !s.ring && (!s.net || s.net.isHost)
  }

  // The door at (x, y, z): its bottom half's cell and state, or null.
  _door(x, y, z) {
    const bm = this.s.bm
    const type = bm.getBlockAt(x, y, z)
    const shape = type && bm.constructor.blockShape(type)
    if (shape !== 'door' && shape !== 'doortop') return null
    const by = shape === 'doortop' ? y - 1 : y
    const state = bm._doorState.get(`${x},${by},${z}`)
    return state ? { x, y: by, z, state } : null
  }

  // How many planks are on the door whose bottom half is (x, by, z).
  planksAt(x, by, z) {
    if (!this.doors.size) return 0
    return this.doors.get(`${x},${by},${z}`)?.n || 0
  }

  // Use (E) on a door (BuildMode._tryUseFromCamera). -> true if handled
  // here (the door doesn't open/close).
  useDoor(x, y, z) {
    if (!this.allowed) return false
    const d = this._door(x, y, z)
    if (!d) return false
    const s = this.s
    const crouching = !!s.bm.tryMode?._crouch
    if (crouching) {
      if (d.state.open) {
        s._message(t('boardShutFirst'), 2.5)
        return true
      }
      this.nail(d.x, d.y, d.z)
      return true
    }
    if (this.planksAt(d.x, d.y, d.z) > 0) {
      this.pry(d.x, d.y, d.z)
      return true
    }
    // The first door you use in a game: how boarding works.
    if (!this._told) {
      this._told = true
      s._message(t('boardTip'), 5)
    }
    return false
  }

  // Nail one plank (from the inventory) on the closed door at (x, by, z).
  // -> true if one went on.
  nail(x, by, z) {
    const s = this.s
    const d = this._door(x, by, z)
    if (!this.allowed || !d || d.state.open) return false
    if (performance.now() < this._nextAt) return false
    const key = `${x},${by},${z}`
    const door = this.doors.get(key) || { x, y: by, z, facing: d.state.facing, n: 0, meshes: [] }
    if (door.n >= MAX_PLANKS) {
      s._message(t('boardFull'), 2.5)
      return false
    }
    if (!this._takePlank()) {
      s._message(t('boardNoPlanks'), 3.5)
      return false
    }
    this._nextAt = performance.now() + NAIL_COOLDOWN * 1000
    door.n++
    door.meshes.push(this._plankMesh(door, door.n - 1))
    this.doors.set(key, door)
    this.nailed++
    try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
    s._message(t('boardNailed', { n: door.n, max: MAX_PLANKS }), 2)
    s._renderHud?.()
    return true
  }

  // Pry the top plank off yourself (you get it back). -> true if one came off.
  pry(x, by, z) {
    const door = this.doors.get(`${x},${by},${z}`)
    if (!door?.n) return false
    this._lose(door)
    this.s.inv?.add({ kind: 'block', id: 'oakplanks', n: 1 })
    try { audioEngine.playSpecial?.('clank') } catch { /* no audio */ }
    this.s._message(door.n ? t('boardPried', { n: door.n }) : t('boardOpen'), 2)
    this.s._renderHud?.()
    return true
  }

  // How long a zombie bashes this door before something gives
  // (SurvivalZombies), or null for a bare door.
  bashTime(x, by, z) {
    return this.planksAt(x, by, z) > 0 ? RIP_S : null
  }

  // A zombie's bash finished on this door. -> true if it ripped a plank off
  // (the door stays shut), false if there were none (open it as usual).
  bashed(x, by, z) {
    const door = this.doors.get(`${x},${by},${z}`)
    if (!door?.n) return false
    this._lose(door)
    try { audioEngine.playSpecial?.('crumble') } catch { /* no audio */ }
    // Splinters.
    const B = this.s.B
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2
      this.s._fx?.spark((door.x + 0.5) * B, (door.y + 0.4 + door.n * 0.55) * B, (door.z + 0.5) * B, { life: 0.5, from: 0.08, to: 0.03, gravity: 9, color: 0x9a6a3a, vel: new THREE.Vector3(Math.cos(a) * 2 * B, 2.5 * B, Math.sin(a) * 2 * B) })
    }
    return true
  }

  _lose(door) {
    door.n--
    const m = door.meshes.pop()
    if (m) m.removeFromParent()
    if (door.n <= 0) this.doors.delete(`${door.x},${door.y},${door.z}`)
  }

  // One planks block out of the hotbar or the grid.
  _takePlank() {
    const inv = this.s.inv
    if (!inv) return false
    for (const list of [inv.grid, inv.hotbar]) {
      const i = list.findIndex((it) => it?.kind === 'block' && isPlanks(it.id) && it.n > 0)
      if (i < 0) continue
      inv._take(list, i, 1)
      return true
    }
    return false
  }

  // A plank across the door's panel (facing: 0 = -z edge, 1 = -x, 2 = +z,
  // 3 = +x, like BuildMode._doorMatrix), a little thicker than the door so
  // it shows on both sides.
  _plankMesh(door, row) {
    const s = this.s
    const B = s.B
    if (!plankGeo) {
      plankGeo = new THREE.BoxGeometry(1.08, 0.2, 0.3)
      plankMat = new THREE.MeshLambertMaterial({ color: 0x9a6a3a })
    }
    const mesh = new THREE.Mesh(plankGeo, plankMat)
    const [h, tilt] = ROWS[row] || ROWS[0]
    const off = [[0, -0.41], [-0.41, 0], [0, 0.41], [0.41, 0]][door.facing] || [0, 0]
    mesh.position.set((door.x + 0.5 + off[0]) * B, (door.y + h) * B, (door.z + 0.5 + off[1]) * B)
    mesh.rotation.y = door.facing % 2 ? Math.PI / 2 : 0
    mesh.rotation.z = tilt
    mesh.scale.setScalar(B)
    s.bm.scene.add(mesh)
    return mesh
  }

  update(dt) {
    if (!this.doors.size || (this._checkIn -= dt) > 0) return
    this._checkIn = CHECK_EVERY
    // A door that's gone or open drops its planks.
    for (const door of [...this.doors.values()]) {
      const d = this._door(door.x, door.y, door.z)
      if (d && !d.state.open) continue
      while (door.n > 0) this._lose(door)
    }
  }

  // A new game.
  clear() {
    for (const door of [...this.doors.values()]) while (door.n > 0) this._lose(door)
    this.doors.clear()
    this.nailed = 0
    this._nextAt = 0
    this._told = false
  }
}

// The numbers, for tests driving the built game (`s.boards.lib`).
BoardUp.prototype.lib = { MAX_PLANKS, RIP_S, PATH_EXTRA }
