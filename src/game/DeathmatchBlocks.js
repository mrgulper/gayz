// Deathmatch's breakable maps (2026-11-28, Gaymi: "break and grow back
// also for all maps ... players can break by shooting depending on how
// hard the block is also by hand"). Every block of the arena breaks:
//
// - Shot: each shot takes the gun's damage off the block; a block holds
//   BuildMode.breakSeconds x HP_PER_S (glass one rifle shot, wood about 3,
//   stone about 4 - guesses). A hit block shows a crack until it breaks.
// - By hand: hold fire on it up close, like breaking blocks anywhere
//   (BuildTryMode digging - harder blocks take longer).
//
// Mode blocks (Jump Pads, Teleporter Pads...) and water never break. A
// broken block grows back REGROW_S later (not while someone stands in
// it), and every new round starts with the whole map back. Nothing goes
// into your inventory.
//
// Online: the host (where the game runs) keeps the list of broken blocks
// and sends it in the sync (snap/apply: `bk`, cells counted from the
// arena's middle). A guest breaks a block straight away on their own
// screen and tells the host (PlayNet hit `db:x_y_z`).
//
// Builder Wars (DeathmatchModes.js): blocks people build in the arena
// break the same way (shot or by hand) but never grow back; they travel
// as normal placed / broken blocks (BuildSurvival._recordEdit), and every
// new round clears them.

export const HP_PER_S = 60
export const REGROW_S = 20
const SNAP_MAX = 400 // broken blocks the sync carries at most
const MINE_GRACE_MS = 2500 // a guest's own break waits this long for the host to have it
const CELL = /^-?\d{1,3}_-?\d{1,3}_-?\d{1,3}$/

export class DeathmatchBlocks {
  // d: the Deathmatch (PartyDeathmatch); y: the arena floor's height.
  constructor(d, y) {
    this.d = d
    this.Y = y
    this.broken = new Map() // cell ('x_y_z' from the middle) -> { type, state, at }
    this.dmg = new Map() // block key -> damage taken from shots (this screen's own)
    this._mine = new Map() // cell -> when I broke it (a guest)
    this.ver = 0 // goes up on every change (bots' paths, PartyDeathmatch._navGrid)
    this._regrowIn = 1
  }

  get s() {
    return this.d.s
  }

  _home() {
    const h = this.d.pm.home
    return h ? [Math.floor(h.x), Math.floor(h.z)] : null
  }

  _cellOf(x, y, z) {
    const [hx, hz] = this._home()
    return `${x - hx}_${y - this.Y}_${z - hz}`
  }

  _abs(cell) {
    const [hx, hz] = this._home()
    const [x, y, z] = cell.split('_').map(Number)
    return [hx + x, this.Y + y, hz + z]
  }

  // A block of the arena that can break now (alive, in a round).
  _breakable(x, y, z) {
    const d = this.d
    const bm = this.s.bm
    if (d.pm.phase !== 'play' || !d.pm.home) return false
    const type = bm.getBlockAt(x, y, z)
    return !!type && (d._arenaKeys.has(bm._key(x, y, z)) || this.isBuilt(x, y, z)) && Number.isFinite(bm.breakSeconds(type))
  }

  // A block someone built in the arena (Builder Wars)?
  isBuilt(x, y, z) {
    const key = this.s.bm._key(x, y, z)
    return !!this.s._placed?.has(key) && !this.d._arenaKeys.has(key) && this.d.inBox(x, y, z)
  }

  // Does a shot at (x, y, z) hit a block of the arena (its own or built)?
  isHittable(x, y, z) {
    return this.isArena(x, y, z) || this.isBuilt(x, y, z)
  }

  // Takes every built block out (a new round, a new map). record: tell
  // the others too (where the game runs).
  clearBuilt(record) {
    const s = this.s
    if (!s._placed || !this._home()) return
    let n = 0
    for (const key of [...s._placed.keys()]) {
      const [x, y, z] = key.split(',').map(Number)
      if (!this.isBuilt(x, y, z)) continue
      this._unbuild(x, y, z, key, record)
      n++
    }
    if (n) this.ver++
  }

  _unbuild(x, y, z, key, record) {
    const s = this.s
    const bm = s.bm
    const was = bm._suppressUndoRecording
    bm._suppressUndoRecording = true
    bm.removeBlock(x, y, z)
    bm._suppressUndoRecording = was
    s._placed.delete(key)
    bm.tryMode?._broken?.delete(key)
    if (record) s._recordEdit?.(x, y, z, '')
  }

  // May I break (x, y, z)? (Not while watching the kill cam or spectating.)
  canBreak(x, y, z) {
    const d = this.d
    if (d._cam || this.s.spectating || !d.hp.has(d.pm.myId)) return false
    // (Paint Wars: shots paint, nothing breaks.)
    if (d.rules?.noBreak) return false
    return this._breakable(x, y, z)
  }

  // Is (x, y, z) one of the arena's own cells (built there)?
  isArena(x, y, z) {
    return this.d._arenaKeys.has(this.s.bm._key(x, y, z))
  }

  // My shot hit block `wall` (BuildMode._raycastGridAligned) for `damage`.
  shot(wall, damage) {
    let [x, y, z] = wall.existingBlock
    const bm = this.s.bm
    // A door's top half: the door is its bottom half.
    if (bm.shapeOf(bm.getBlockAt(x, y, z)) === 'doortop') y -= 1
    if (!this.canBreak(x, y, z) || !(damage > 0)) return
    const key = bm._key(x, y, z)
    const hp = bm.breakSeconds(bm.getBlockAt(x, y, z)) * HP_PER_S
    const got = (this.dmg.get(key) || 0) + damage
    if (got >= hp) {
      this._break(x, y, z, true)
      return
    }
    this.dmg.set(key, got)
    bm.tryMode.markCracked?.(x, y, z)
  }

  // Broken by hand (BuildTryMode digging). true: handled here.
  mine(x, y, z) {
    if (!this.isHittable(x, y, z)) return false
    if (this.canBreak(x, y, z)) this._break(x, y, z, true)
    return true
  }

  // Takes block (x, y, z) out (mine: my own break - a guest tells the host;
  // quiet: no bits flying - a car driving off, Cars.js).
  _break(x, y, z, mine, quiet = false) {
    const bm = this.s.bm
    const type = bm.getBlockAt(x, y, z)
    if (!type) return
    // A built one: just gone, for everyone (never grows back).
    if (this.isBuilt(x, y, z)) {
      const key = bm._key(x, y, z)
      this.dmg.delete(key)
      bm.tryMode.markCracked?.(x, y, z, false)
      this._unbuild(x, y, z, key, true)
      if (!quiet) bm.tryMode.breakEffects?.(x, y, z, type)
      this.ver++
      return
    }
    const cell = this._cellOf(x, y, z)
    this.broken.set(cell, { type, state: bm._blockStateOf(x, y, z), at: performance.now() })
    const key = bm._key(x, y, z)
    this.dmg.delete(key)
    bm.tryMode.markCracked?.(x, y, z, false)
    const was = bm._suppressUndoRecording
    bm._suppressUndoRecording = true
    bm.removeBlock(x, y, z)
    bm._suppressUndoRecording = was
    if (!quiet) bm.tryMode.breakEffects?.(x, y, z, type)
    this.ver++
    if (mine && !this.d.pm.runs) {
      this._mine.set(cell, performance.now())
      this.s.net?.queueHit(`db:${cell}`, 0)
    }
  }

  // Puts a broken block back (unless something else is there now).
  _grow(cell) {
    const b = this.broken.get(cell)
    this.broken.delete(cell)
    this._mine.delete(cell)
    if (!b || !this._home()) return
    const [x, y, z] = this._abs(cell)
    const bm = this.s.bm
    if (bm.getBlockAt(x, y, z)) return
    const was = bm._suppressUndoRecording
    bm._suppressUndoRecording = true
    bm.placeBlock(x, y, z, b.type, true, b.state)
    bm._suppressUndoRecording = was
    this.ver++
  }

  // Someone stands in cell (x, y, z) (a block can't grow back on them).
  _occupied(x, y, z) {
    for (const p of this.d.pm._people()) {
      if (Math.floor(p.x) !== x || Math.floor(p.z) !== z) continue
      const fy = Math.floor(p.y + 0.05)
      if (y >= fy - 1 && y <= fy + 1) return true
    }
    return false
  }

  // Where the game runs: broken blocks grow back after REGROW_S.
  update(dt) {
    // (Last Block Standing: nothing grows back.)
    if (!this.d.pm.runs || !this.broken.size || !this._home() || this.d.rules?.noRegrow) return
    this._regrowIn -= dt
    if (this._regrowIn > 0) return
    this._regrowIn = 0.5
    const now = performance.now()
    for (const [cell, b] of [...this.broken]) {
      if (now - b.at < REGROW_S * 1000) continue
      if (this._occupied(...this._abs(cell))) continue
      this._grow(cell)
    }
  }

  // A new round (or a new map): the whole map back, no cracks.
  reset() {
    this.clearBuilt(this.d.pm.runs)
    if (this._home()) for (const cell of [...this.broken.keys()]) this._grow(cell)
    this.broken.clear()
    this._mine.clear()
    this._uncrackAll()
  }

  // A different map is going up (or the game ended): the old list means
  // nothing now.
  forget() {
    this.clearBuilt(false)
    this.broken.clear()
    this._mine.clear()
    this._uncrackAll()
    this.ver++
  }

  _uncrackAll() {
    const tm = this.s.bm?.tryMode
    for (const key of this.dmg.keys()) {
      const [x, y, z] = key.split(',').map(Number)
      tm?.markCracked?.(x, y, z, false)
    }
    this.dmg.clear()
  }

  // A guest broke a block (on the host).
  remote(id) {
    const cell = id.slice(3)
    if (!CELL.test(cell) || !this._home()) return
    const [x, y, z] = this._abs(cell)
    if (this._breakable(x, y, z)) this._break(x, y, z, false)
  }

  snap() {
    return [...this.broken.keys()].slice(-SNAP_MAX).join(';')
  }

  // The host's list (a guest): break what it has broken, grow back what it
  // grew back (not my own break the host hasn't had yet).
  apply(list) {
    if (typeof list !== 'string' || !this._home() || !this.d._builtFor) return
    const want = new Set(list ? list.split(';').filter((c) => CELL.test(c)).slice(0, SNAP_MAX) : [])
    const half = this.d.map.half + 1
    const now = performance.now()
    for (const cell of want) {
      if (this.broken.has(cell)) continue
      const [x, , z] = cell.split('_').map(Number)
      if (Math.abs(x) > half || Math.abs(z) > half) continue
      const [ax, ay, az] = this._abs(cell)
      if (this.isArena(ax, ay, az) && this.s.bm.getBlockAt(ax, ay, az)) this._break(ax, ay, az, false)
    }
    // (Last Block Standing: nothing grows back - and the host's list may
    // be cut short at SNAP_MAX.)
    if (this.d.rules?.noRegrow) return
    for (const cell of [...this.broken.keys()]) {
      if (want.has(cell)) continue
      if (now - (this._mine.get(cell) || 0) < MINE_GRACE_MS) continue
      this._grow(cell)
    }
  }
}
