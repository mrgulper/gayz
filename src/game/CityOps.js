// Live City Builder + Server Rewind (2026-12-18, Gaymi picked them from the
// owner-power ideas): the shared half. No imports - the server
// (api/_lib/cityBuild.js) and the game (CityBuilder.js) both use it.
//
// Everything the owner does to a live game's city is an "op":
//   { n, at, kind, name, parts, was, mins }
// and an op is a list of parts, done in order:
//   { q: [x0, y0, z0, x1, y1, z1], b }   every cell in a box
//   { o: [x, y, z], p: [types], c }      single cells: c = "dx.dy.dz.i;..."
// where a type is a block id, '' (empty) or '~' (as the map has it).
//
// What a game's city looks like = the map, then every op in order, then the
// players' own placed and broken blocks (servers/{id}/edits) on top. So an
// op takes the edits it covers away, and keeps them in `was` for Undo.

export const AS_MAP = '~'
export const CLEAR_HEIGHT = 64
export const BOX_MAX = 45000 // cells knocked down in one go
export const FILL_MAX = 8000 // blocks put down in one go
export const COPY_MAX = 6000 // blocks in a copied building
export const SIDE_MAX = 41
// The ready-made sizes (the menus add Custom).
export const AREA_SIZES = [5, 11, 21]
export const BLOCK_SIZES = [[1, 1, 1], [3, 3, 3], [5, 1, 5], [5, 3, 1]]
export const REWIND_MINUTES = [1, 3, 5, 10]
export const REWIND_MAX = 15
// The first free layer above the city's streets (Map3Generator: ground at -1).
export const CITY_FLOOR = 0

// [[x, y, z, type]] -> a cells part (null when there are none).
export function packCells(cells) {
  if (!cells.length) return null
  const o = [Infinity, Infinity, Infinity]
  for (const c of cells) for (let i = 0; i < 3; i++) if (c[i] < o[i]) o[i] = c[i]
  const p = []
  const at = new Map()
  const out = []
  for (const [x, y, z, b] of cells) {
    let i = at.get(b)
    if (i === undefined) {
      i = p.length
      p.push(b)
      at.set(b, i)
    }
    out.push(`${x - o[0]}.${y - o[1]}.${z - o[2]}.${i}`)
  }
  return { o, p, c: out.join(';') }
}

// fn(x, y, z, type) for every cell of a part.
export function eachCell(part, fn) {
  if (part?.q) {
    const [x0, y0, z0, x1, y1, z1] = part.q
    const b = part.b ?? ''
    // (Top down, so nothing is left hanging while it's knocked down.)
    for (let y = y1; y >= y0; y--) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) fn(x, y, z, b)
  } else if (part?.c) {
    const [ox, oy, oz] = part.o
    for (const s of part.c.split(';')) {
      const [x, y, z, i] = s.split('.')
      fn(ox + +x, oy + +y, oz + +z, part.p[+i] ?? '')
    }
  }
}

const keyOf = (x, y, z) => `${x},${y},${z}`

// A fast "what does this list of parts say about a cell" -> type or null.
export function partsLookup(parts) {
  const list = (parts || []).map((part) => {
    if (part.q) {
      const [x0, y0, z0, x1, y1, z1] = part.q
      const b = part.b ?? ''
      return (x, y, z) => (x >= x0 && x <= x1 && y >= y0 && y <= y1 && z >= z0 && z <= z1 ? b : null)
    }
    const m = new Map()
    eachCell(part, (x, y, z, b) => m.set(keyOf(x, y, z), b))
    return (x, y, z) => m.get(keyOf(x, y, z)) ?? null
  }).reverse()
  return (x, y, z) => {
    for (const f of list) {
      const b = f(x, y, z)
      if (b !== null) return b
    }
    return null
  }
}

// What the ops (and edits: Map key -> type) make of a cell ('~' = the map's own).
export function overlay(ops, edits = null) {
  const looks = ops.map((o) => partsLookup(o.parts)).reverse()
  return (x, y, z) => {
    const e = edits?.get(keyOf(x, y, z))
    if (e !== undefined) return e
    for (const f of looks) {
      const b = f(x, y, z)
      if (b !== null) return b
    }
    return AS_MAP
  }
}

// The parts that put every touched cell back to what valueOf says.
// touched: parts (their types don't matter) and extra cell keys.
// allMap: valueOf is '~' everywhere, so the boxes needn't be looked through.
function restoreParts(touched, keys, valueOf, allMap) {
  const boxes = touched.filter((p) => p.q)
  const out = boxes.map((p) => ({ q: p.q, b: AS_MAP }))
  const inBox = partsLookup(out)
  const cells = new Map()
  const look = (x, y, z) => {
    const k = keyOf(x, y, z)
    if (cells.has(k)) return
    const v = valueOf(x, y, z)
    if (v !== AS_MAP || inBox(x, y, z) === null) cells.set(k, [x, y, z, v])
  }
  for (const p of touched) if (!p.q || !allMap) eachCell(p, look)
  for (const k of keys) look(...k.split(',').map(Number))
  const part = packCells([...cells.values()])
  if (part) out.push(part)
  return out
}

const cellMap = (part) => {
  const m = new Map()
  eachCell(part, (x, y, z, b) => m.set(keyOf(x, y, z), b))
  return m
}

// Undo: the newest op not undone yet, and the parts that take it back.
export function undoParts(ops) {
  const op = [...ops].reverse().find((o) => o.kind !== 'undo' && o.parts?.length && !o.undone)
  if (!op) return null
  const was = cellMap(op.was)
  const before = ops.filter((o) => o.n < op.n && o.parts?.length)
  return { op, parts: restoreParts(op.parts, [], overlay(before, was), !before.length && !was.size) }
}

// Rewind to a snapshot { b: the last op then, e: the edits then (packed) }.
// edits: the edits now (Map key -> type).
export function rewindParts(ops, edits, snap) {
  const then = cellMap(snap.e)
  const before = ops.filter((o) => o.n <= (snap.b || 0) && o.parts?.length)
  const touched = ops.filter((o) => o.n > (snap.b || 0)).flatMap((o) => o.parts || [])
  const keys = []
  for (const [k, b] of edits) if (then.get(k) !== b) keys.push(k)
  for (const k of then.keys()) if (!edits.has(k)) keys.push(k)
  return restoreParts(touched, keys, overlay(before, then), !before.length && !then.size)
}

// --- ready-made buildings ---

// Each makes { w, h, d, cells: [[x, y, z, type]] }, standing on the ground
// (no floor of its own), its front at z = 0. Plain full blocks only.
function draw(w, h, d, fn) {
  const m = new Map()
  const put = (x, y, z, b) => {
    if (x < 0 || y < 0 || z < 0 || x >= w || y >= h || z >= d) return
    if (b) m.set(keyOf(x, y, z), [x, y, z, b])
    else m.delete(keyOf(x, y, z))
  }
  const fill = (x0, y0, z0, x1, y1, z1, b) => {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) put(x, y, z, b)
  }
  const walls = (x0, y0, z0, x1, y1, z1, b) => {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) { put(x, y, z0, b); put(x, y, z1, b) }
      for (let z = z0; z <= z1; z++) { put(x0, y, z, b); put(x1, y, z, b) }
    }
  }
  fn({ put, fill, walls })
  return { w, h, d, cells: [...m.values()] }
}

// The stepped top of a castle-like wall.
function teeth(put, x0, z0, x1, z1, y, b) {
  for (let x = x0; x <= x1; x++) if ((x - x0) % 2 === 0) { put(x, y, z0, b); put(x, y, z1, b) }
  for (let z = z0; z <= z1; z++) if ((z - z0) % 2 === 0) { put(x0, y, z, b); put(x1, y, z, b) }
}

const MAKE = {
  house: () => draw(11, 10, 9, ({ fill, walls }) => {
    walls(1, 0, 1, 9, 3, 7, 'brick')
    for (const x of [1, 9]) for (const z of [1, 7]) fill(x, 0, z, x, 3, z, 'oaklog')
    for (const x of [3, 7]) for (const z of [1, 7]) fill(x, 1, z, x, 2, z, 'glass')
    for (const x of [1, 9]) fill(x, 1, 3, x, 2, 5, 'glass')
    fill(5, 0, 1, 5, 1, 1, '')
    // The roof goes up from the front and the back and hangs over the edge.
    for (let i = 0; i <= 4; i++) {
      fill(0, 4 + i, i, 10, 4 + i, i, 'darkoakplanks')
      fill(0, 4 + i, 8 - i, 10, 4 + i, 8 - i, 'darkoakplanks')
      if (i > 1) for (const x of [1, 9]) fill(x, 4, i, x, 3 + i, 8 - i, 'brick')
    }
    for (const x of [1, 9]) fill(x, 4, 1, x, 4, 7, 'brick')
    fill(8, 6, 6, 8, 9, 6, 'cobblestone')
  }),
  tower: () => draw(9, 24, 9, ({ put, fill, walls }) => {
    walls(1, 0, 1, 7, 19, 7, 'stonebricks')
    for (let y = 4; y < 19; y += 5) for (const i of [0, 8]) { fill(4, y, i ? 7 : 1, 4, y + 1, i ? 7 : 1, 'glass'); fill(i ? 7 : 1, y, 4, i ? 7 : 1, y + 1, 4, 'glass') }
    fill(4, 0, 1, 4, 1, 1, '')
    fill(0, 20, 0, 8, 20, 8, 'stonebricks')
    walls(0, 21, 0, 8, 21, 8, 'cobblestone')
    teeth(put, 0, 0, 8, 8, 22, 'cobblestone')
    // Steps round the inside, all the way up through the roof.
    const ring = []
    for (let x = 2; x < 6; x++) ring.push([x, 6])
    for (let z = 6; z > 2; z--) ring.push([6, z])
    for (let x = 6; x > 2; x--) ring.push([x, 2])
    for (let z = 2; z < 6; z++) ring.push([2, z])
    for (let y = 0; y <= 20; y++) {
      const [x, z] = ring[y % ring.length]
      put(x, y, z, 'planks')
      if (y >= 16 && y < 20) put(x, 20, z, '')
    }
  }),
  shop: () => draw(13, 7, 10, ({ put, fill, walls }) => {
    walls(1, 0, 2, 11, 4, 9, 'whiteconcrete')
    fill(1, 5, 2, 11, 5, 9, 'grayconcrete')
    walls(1, 6, 2, 11, 6, 9, 'redconcrete')
    fill(2, 1, 2, 10, 2, 2, 'glass')
    fill(5, 0, 2, 7, 2, 2, '')
    for (let x = 0; x <= 12; x++) for (let z = 0; z <= 1; z++) put(x, 3, z, x % 2 ? 'whitewool' : 'redwool')
    fill(2, 0, 8, 4, 2, 8, 'bookshelf')
    fill(8, 0, 8, 10, 2, 8, 'bookshelf')
    fill(8, 0, 5, 10, 0, 5, 'planks')
    put(2, 0, 4, 'barrel')
    put(2, 0, 5, 'barrel')
    put(2, 1, 4, 'barrel')
  }),
  bridge: () => draw(5, 7, 27, ({ fill }) => {
    for (let z = 0; z < 27; z++) {
      const y = Math.min(4, z, 26 - z)
      fill(0, y, z, 4, y, z, 'stonebricks')
      for (const x of [0, 4]) fill(x, y + 1, z, x, y + 1, z, 'cobblestone')
      // Solid ends, an open middle with two pairs of legs.
      if (y < 4) fill(0, 0, z, 4, y, z, 'stonebricks')
      else if (z === 9 || z === 17) for (const x of [0, 4]) fill(x, 0, z, x, 3, z, 'stonebricks')
    }
  }),
  wall: () => draw(21, 8, 3, ({ put, fill }) => {
    fill(0, 0, 0, 20, 5, 2, 'stonebricks')
    for (let x = 0; x <= 20; x++) if (x % 2 === 0) put(x, 6, 0, 'stonebricks')
  }),
  arena: () => draw(29, 6, 29, ({ walls, fill }) => {
    for (let i = 0; i < 5; i++) for (let y = 0; y <= 4 - i; y++) walls(i, y, i, 28 - i, y, 28 - i, i === 0 ? 'stonebricks' : i % 2 ? 'smoothstone' : 'redconcrete')
    walls(0, 5, 0, 28, 5, 28, 'stonebricks')
    for (const [x0, z0, x1, z1] of [[13, 0, 15, 4], [13, 24, 15, 28], [0, 13, 4, 15], [24, 13, 28, 15]]) fill(x0, 0, z0, x1, 5, z1, '')
  }),
  castle: () => draw(25, 14, 25, ({ put, fill, walls }) => {
    walls(2, 0, 2, 22, 6, 22, 'stonebricks')
    teeth(put, 2, 2, 22, 22, 7, 'stonebricks')
    for (const x of [0, 20]) for (const z of [0, 20]) {
      walls(x, 0, z, x + 4, 10, z + 4, 'cobblestone')
      fill(x, 11, z, x + 4, 11, z + 4, 'stonebricks')
      teeth(put, x, z, x + 4, z + 4, 12, 'stonebricks')
    }
    fill(10, 0, 2, 14, 4, 2, 'oaklog')
    fill(11, 0, 2, 13, 3, 2, '')
    // The keep in the middle.
    walls(8, 0, 9, 16, 8, 17, 'stonebricks')
    fill(8, 9, 9, 16, 9, 17, 'stonebricks')
    teeth(put, 8, 9, 16, 17, 10, 'cobblestone')
    for (const x of [10, 14]) fill(x, 4, 9, x, 6, 9, 'glass')
    fill(12, 0, 9, 12, 1, 9, '')
  }),
  pyramid: () => draw(21, 11, 21, ({ put, fill, walls }) => {
    for (let y = 0; y <= 10; y++) walls(y, y, y, 20 - y, y, 20 - y, y === 10 ? 'gold' : 'sandstone')
    for (let y = 0; y < 10; y++) walls(y + 1, y, y + 1, 19 - y, y, 19 - y, 'sandstone')
    for (let z = 0; z <= 4; z++) for (const x of [9, 11]) fill(x, 0, z, x, 2, z, 'sandstone')
    fill(10, 0, 0, 10, 1, 5, '')
    for (let z = 0; z <= 2; z++) put(10, 2, z, 'sandstone')
  }),
}
export const BUILDINGS = Object.keys(MAKE)

const made = new Map()
export function building(id) {
  if (!Object.hasOwn(MAKE, id)) return null
  if (!made.has(id)) made.set(id, MAKE[id]())
  return made.get(id)
}

// Turned a quarter round, r times.
export function turned(bp, r = 0) {
  let out = bp
  for (let i = 0; i < (((Math.round(r) || 0) % 4) + 4) % 4; i++) {
    const { d } = out
    out = { w: out.d, h: out.h, d: out.w, cells: out.cells.map(([x, y, z, b]) => [d - 1 - z, y, x, b]) }
  }
  return out
}

// Where a building's corner goes so its middle stands on a cell.
export const cornerOf = (bp, x, z) => [x - Math.floor(bp.w / 2), z - Math.floor(bp.d / 2)]
