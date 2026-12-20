// Live City Builder (2026-12-18, Gaymi picked it from the owner-power
// ideas): the owner changes the city while people play. Two halves:
//   applyCity   - everyone's side: puts the owner's changes into the world
//                 (CityOps.js says what one is) and keeps people safe - who
//                 stands where a building goes is lifted on top of it.
//   CityBuilder - the owner's side, in the game: switched on in the Owner
//                 menu (OwnerPowers.js), shows what you're about to do as a
//                 see-through picture where you look, a click does it.
// Like every block placed while playing it's all gone when the game ends.
import * as THREE from 'three'
import { t } from './i18n.js'
import { addChatSystemLine } from './ChatUI.js'
import { inCity } from './OpenWorld.js'
import { BLOCK_BY_ID, BLOCK_TYPES } from './BlockTypes.js'
import { AREA_SIZES, AS_MAP, BLOCK_SIZES, BUILDINGS, CITY_FLOOR, CLEAR_HEIGHT, COPY_MAX, FILL_MAX, SIDE_MAX, building, cornerOf, eachCell, packCells, partsLookup, turned } from './CityOps.js'

const REACH = 120 // blocks
const LIFT_MAX = CLEAR_HEIGHT + 30
const LIFT_LIMIT = 40 // how far up or down the wheel moves it

// Whole blocks that just sit there (the server offers the same ones).
export const CITY_BLOCKS = BLOCK_TYPES.filter((b) => !b.shape && !b.game)

// --- everyone's side (PlayNet._apply) ---

// One op's cells as block changes, leaving out what's already so.
function changesOf(s, part) {
  const bm = s.bm
  const world = bm.world?.active ? bm.world : null
  const out = []
  eachCell(part, (x, y, z, b) => {
    if (b === '') {
      // (Empty land that hasn't grown here yet has to know, _applyRemoteEdits.)
      if (bm.getBlockAt(x, y, z) || (world && !inCity(x, z) && !world.columns.has(world._colKeyOfCell(x, z)))) out.push({ x, y, z, b })
    } else if (b === AS_MAP) {
      const key = bm._key(x, y, z)
      if (s._placed.has(key) || bm.tryMode._broken.has(key) || bm.shapeOf(bm.tryMode._broken.get(bm._key(x, y - 1, z))?.type) === 'door' || world?.removed.has(key)) out.push({ x, y, z, b })
    } else out.push({ x, y, z, b })
  })
  return out
}

// Out of any wall, straight up. o: { x, y, z }.
function liftOut(s, o) {
  const solid = () => s._solid(Math.floor(o.x), Math.floor(o.y + 0.1), Math.floor(o.z)) || s._solid(Math.floor(o.x), Math.floor(o.y + 1.1), Math.floor(o.z))
  if (!solid()) return
  for (let i = 0; i < LIFT_MAX && solid(); i++) o.y = Math.floor(o.y + 0.1) + 1
}

// The owner's changes this page hasn't had yet, in order.
// quiet: the first ones after joining - no news about them.
export function applyCity(net, builds, quiet = false) {
  const s = net.survival
  if (!s?.active || !builds?.length) return
  const tm = s.bm.tryMode
  for (const op of builds) {
    if (!(op.n > net._buildN)) continue
    net._buildN = op.n
    for (const part of op.parts || []) s._applyRemoteEdits(changesOf(s, part))
    // My own blocks there are gone, so they're never sent (again).
    const covers = partsLookup(op.parts)
    net._edits = net._edits.filter((e) => covers(e.x, e.y, e.z) === null)
    for (const key of [...(s._edits?.keys() || [])]) if (covers(...key.split(',').map(Number)) !== null) s._edits.delete(key)
    if (op.kind === 'rewind' && !quiet) {
      const text = t('rewindDone', { n: op.mins || 1 })
      s._message(text, 5)
      addChatSystemLine(net.game, text)
    }
  }
  if (!s.spectating) {
    const was = tm.pos.y
    for (let i = 0; i < LIFT_MAX && tm._hits(tm.pos.x, tm.pos.y, tm.pos.z); i++) tm.pos.y = Math.floor(tm.pos.y + 1e-4) + 1
    if (tm.pos.y !== was) tm.vel?.set(0, 0, 0)
    // The ground may be gone from under me: that landing never hurts.
    s.citySafe = performance.now() + 8000
  }
  for (const v of s.vehicles?.list || []) liftOut(s, v)
  if (net.isHost) {
    for (const z of s.zombies) if (!z.under) liftOut(s, z)
    for (const a of s.animals?.list || []) liftOut(s, a)
  }
}

// Server Rewind put me back where I was.
export function goBack(s, c) {
  const spot = [c.x, c.y, c.z].map(Number)
  if (!spot.every(Number.isFinite) || s.dead || s.spectating) return
  s.kart?.leave()
  s.vehicles?.leave(true)
  s.passenger?.leave?.()
  const tm = s.bm.tryMode
  tm.pos.set(...spot)
  tm.vel?.set(0, 0, 0)
  for (let i = 0; i < LIFT_MAX && tm._hits(tm.pos.x, tm.pos.y, tm.pos.z); i++) tm.pos.y = Math.floor(tm.pos.y + 1e-4) + 1
  s.citySafe = performance.now() + 8000
}

// ...and the host the wave: its zombies go and it starts over.
export function backToWave(s, n) {
  if (!(n > 0) || n > s.wave || s.cfg?.noZombies || s.party || s.infection || s.td) return
  s._ownerClearZombies()
  s.wave = n - 1
  s._toSpawn = 0
  s._mix = null
  s._bossPending = 0
  s._breakTimer = 3
  s._renderHud()
}

// --- the owner's side ---

export class CityBuilder {
  constructor(survival, net) {
    this.s = survival
    this.net = net
    this.on = false
    this.tool = 'build' // build, clear, block, copy
    this.pick = BUILDINGS[0] // a building's id, or 'copy'
    this.area = [AREA_SIZES[1], AREA_SIZES[1]]
    this.block = 'stonebricks'
    this.size = BLOCK_SIZES[0]
    this.clear = true
    this.turn = 0
    this.lift = 0
    this.copied = null // { w, h, d, cells }
    this._ghost = null
    this._ghostKey = ''
    this._el = document.createElement('div')
    this._el.id = 'city-builder'
    this._el.className = 'owner-aim'
    this._el.hidden = true
    this._el.innerHTML = `
      <i class="owner-aim-dot" aria-hidden="true"></i>
      <div class="owner-aim-bar">
        <b id="city-builder-what" aria-live="polite"></b>
        <span class="god-hand-keys"></span>
        <div class="god-hand-btns">
          <button type="button" data-city="do"></button>
          <button type="button" data-city="turn"></button>
          <button type="button" data-city="down">−</button>
          <button type="button" data-city="up">+</button>
          <button type="button" data-city="undo"></button>
          <button type="button" data-city="off"></button>
        </div>
      </div>`
    const btn = (id) => this._el.querySelector(`[data-city="${id}"]`)
    btn('turn').textContent = t('cityTurn')
    btn('undo').textContent = t('cityUndo')
    btn('off').textContent = t('ownerDone')
    btn('up').setAttribute('aria-label', t('cityHigher'))
    btn('down').setAttribute('aria-label', t('cityLower'))
    this._el.addEventListener('click', (e) => {
      const act = e.target.closest('[data-city]')?.dataset.city
      if (act === 'do') this.click(0)
      else if (act === 'turn') this.click(2)
      else if (act === 'up') this.wheel(-60)
      else if (act === 'down') this.wheel(60)
      else if (act === 'undo') this.undo()
      else if (act === 'off') this.toggle(false)
    })
    for (const ev of ['pointerdown', 'touchstart']) this._el.querySelector('.owner-aim-bar').addEventListener(ev, (e) => e.stopPropagation(), { passive: true })
    document.body.appendChild(this._el)
  }

  toggle(on = !this.on) {
    this.on = on
    this._el.hidden = !on
    this.lift = 0
    if (on) this.show()
    else this._dropGhost()
  }

  dispose() {
    this.toggle(false)
    this._el.remove()
  }

  name() {
    if (this.tool === 'build') return t(`city_${this.pick}`)
    if (this.tool === 'block') return `${this.s.bm.blockName(this.block)} ${this.size.join('×')}`
    return `${t(this.tool === 'copy' ? 'cityCopy' : 'cityClear')} ${this.area.join('×')}`
  }

  show() {
    this._el.querySelector('#city-builder-what').textContent = this.name() + (this.lift ? ` (${this.lift > 0 ? '+' : ''}${this.lift})` : '')
    this._el.querySelector('[data-city="do"]').textContent = t(this.tool === 'copy' ? 'cityCopy' : this.tool === 'clear' ? 'cityClear' : 'cityPlace')
    this._el.querySelector('.god-hand-keys').textContent = t('cityKeys')
  }

  // A mouse button while it's on (BuildInput). -> true: it was for this.
  click(button) {
    if (!this.on) return false
    if (button === 2) {
      this.turn = (this.turn + 1) % 4
      this.show()
    } else if (button === 0) this.act()
    return true
  }

  // Higher (up) or lower (down).
  wheel(delta) {
    if (!this.on) return false
    this._wheel = (this._wheel || 0) + delta
    const steps = Math.trunc(this._wheel / 60)
    if (steps) {
      this._wheel -= steps * 60
      this.lift = Math.max(-LIFT_LIMIT, Math.min(LIFT_LIMIT, this.lift - steps))
      this.show()
    }
    return true
  }

  undo() {
    this._send({ op: 'undo' })
  }

  _send(cmd) {
    this.net.ownerCommand({ k: 'build', ...cmd })
  }

  // The block I look at and the free cell in front of it.
  aim() {
    const bm = this.s.bm
    const cam = bm.camera
    cam.updateMatrixWorld()
    const from = cam.getWorldPosition(new THREE.Vector3()).divideScalar(this.s.B)
    const dir = cam.getWorldDirection(new THREE.Vector3())
    let free = null
    let last = ''
    for (let d = 0; d < REACH; d += 0.1) {
      const cell = [Math.floor(from.x + dir.x * d), Math.floor(from.y + dir.y * d), Math.floor(from.z + dir.z * d)]
      const key = cell.join()
      if (key === last) continue
      last = key
      const b = bm.getBlockAt(...cell)
      if (!b || bm._chunks.isLiquid(b)) free = cell
      // (Starting inside a block - flying through a wall - doesn't count.)
      else if (free) return { hit: cell, free }
    }
    return null
  }

  // What a click would do now: { box, cells?, w, h, d, x, y, z } or null.
  plan() {
    const at = this.aim()
    if (!at) return null
    if (this.tool === 'build' || this.tool === 'block') {
      const bp = this.tool === 'block' ? { w: this.size[0], h: this.size[1], d: this.size[2] } : this.pick === 'copy' ? this.copied : building(this.pick)
      if (!bp) return null
      const use = this._turned(bp)
      const [x, , z] = at.free
      const y = at.free[1] + this.lift
      const [cx, cz] = cornerOf(use, x, z)
      return { ...use, x, y, z, box: [cx, y, cz, cx + use.w - 1, y + use.h - 1, cz + use.d - 1] }
    }
    const [x, hy, z] = at.hit
    const one = this.area[0] === 1 && this.area[1] === 1
    // From the street up in the city; on the land from the block I look at
    // (or, looking down at the ground, the cell on top of it).
    const base = one ? hy : inCity(x, z) ? CITY_FLOOR : at.free[1] > hy ? hy + 1 : hy
    const y = base + this.lift
    const h = one ? 1 : CLEAR_HEIGHT
    const use = this._turned({ w: this.area[0], h, d: this.area[1] })
    const [cx, cz] = cornerOf(use, x, z)
    return { ...use, x, y, z, box: [cx, y, cz, cx + use.w - 1, y + h - 1, cz + use.d - 1] }
  }

  // (Kept: turning a big building every frame is a waste.)
  _turned(bp) {
    const r = this.turn
    if (!bp.cells) return r % 2 ? { w: bp.d, h: bp.h, d: bp.w } : bp
    if (this._turnOf !== bp || this._turnR !== r) {
      this._turnOf = bp
      this._turnR = r
      this._turnBp = turned(bp, r)
    }
    return this._turnBp
  }

  act() {
    const p = this.plan()
    if (!p) {
      this.s._message(t(this.tool === 'build' && this.pick === 'copy' && !this.copied ? 'cityNoCopy' : 'cityNoAim'), 2)
      return false
    }
    if (this.tool === 'build' && this.pick !== 'copy') this._send({ op: 'stamp', id: this.pick, r: this.turn, x: p.x, y: p.y, z: p.z, clear: this.clear })
    else if (this.tool === 'build') {
      const [x0, y0, z0, x1, , z1] = p.box
      this._send({ op: 'cells', part: packCells(p.cells.map(([x, y, z, b]) => [x0 + x, y0 + y, z0 + z, b])), ...(this.clear ? { clear: true, q: [x0, y0, z0, x1, y0 + CLEAR_HEIGHT - 1, z1] } : {}) })
    } else if (this.tool === 'block') this._send({ op: 'box', q: p.box, b: this.block })
    else if (this.tool === 'clear') this._send({ op: 'box', q: p.box, b: '' })
    else return this._copy(p)
    this.s._message(t('ownerSent'), 2)
    return true
  }

  _copy(p) {
    const bm = this.s.bm
    const cells = []
    const [x0, y0, z0] = p.box
    eachCell({ q: p.box }, (x, y, z) => {
      const b = bm.getBlockAt(x, y, z)
      const type = BLOCK_BY_ID.get(b)
      // (Whole blocks and slabs; a door or stairs would lose which way it faces.)
      if (type && !bm._chunks.isLiquid(b) && (!type.shape || type.shape === 'slab')) cells.push([x - x0, y - y0, z - z0, b])
    })
    if (!cells.length || cells.length > COPY_MAX) {
      this.s._message(t(cells.length ? 'cityTooBig' : 'cityNothingThere'), 3)
      return false
    }
    const h = Math.max(...cells.map((c) => c[1])) + 1
    this.copied = { w: p.w, h, d: p.d, cells }
    this.tool = 'build'
    this.pick = 'copy'
    this.turn = 0
    this.lift = 0
    this.show()
    this.s._message(t('cityCopied', { n: cells.length }), 3)
    return true
  }

  _dropGhost() {
    const g = this._ghost
    this._ghost = null
    this._ghostKey = ''
    if (!g) return
    g.removeFromParent()
    g.traverse((o) => {
      o.geometry?.dispose()
      o.material?.dispose()
      o.dispose?.()
    })
  }

  _makeGhost(p) {
    const B = this.s.B
    const group = new THREE.Group()
    const color = this.tool === 'clear' ? 0xff4d4d : this.tool === 'copy' ? 0x4da3ff : 0xffd23a
    const box = new THREE.BoxGeometry(p.w * B * 1.002, p.h * B * 1.002, p.d * B * 1.002)
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color }))
    const mid = [(p.w / 2) * B, (p.h / 2) * B, (p.d / 2) * B]
    edges.position.set(...mid)
    group.add(edges)
    if (p.cells) {
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(B * 0.96, B * 0.96, B * 0.96), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false }), p.cells.length)
      const m = new THREE.Matrix4()
      const c = new THREE.Color()
      p.cells.forEach(([x, y, z, b], i) => {
        mesh.setMatrixAt(i, m.makeTranslation((x + 0.5) * B, (y + 0.5) * B, (z + 0.5) * B))
        mesh.setColorAt(i, c.set(BLOCK_BY_ID.get(b)?.color ?? 0xffffff))
      })
      mesh.frustumCulled = false
      group.add(mesh)
      box.dispose()
    } else {
      const shade = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }))
      shade.position.set(...mid)
      group.add(shade)
    }
    this.s.bm.scene.add(group)
    return group
  }

  // Just before each frame is drawn: the see-through picture follows my look.
  place() {
    if (!this.on) return
    const p = this.plan()
    if (!p) {
      if (this._ghost) this._ghost.visible = false
      return
    }
    const key = [this.tool, this.pick, this.turn, p.w, p.h, p.d, this.tool === 'build' && this.pick === 'copy' ? this.copied.cells.length : ''].join()
    if (key !== this._ghostKey) {
      this._dropGhost()
      this._ghost = this._makeGhost(p)
      this._ghostKey = key
    }
    this._ghost.visible = true
    this._ghost.position.set(p.box[0] * this.s.B, p.box[1] * this.s.B, p.box[2] * this.s.B)
  }
}

// A size typed or picked, inside the limits: a number or null.
export function citySide(v) {
  const n = Math.round(Number(v))
  return v !== '' && n >= 1 && n <= SIDE_MAX ? n : null
}
export { FILL_MAX, SIDE_MAX }
