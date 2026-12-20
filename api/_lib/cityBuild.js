// Live City Builder + Server Rewind, the server's half (2026-12-18). What an
// op is and how a city adds up: src/game/CityOps.js.
//
//   servers/{id}/bn          the newest op's number
//   serverBuilds/{id}/b{n}   the ops - kept apart from servers/{id}, which
//                            every sync reads whole: a page only gets the
//                            ones after the last it has (`buildsAfter`)
//   servers/{id}/snapAt      when the last snapshot was taken
//   serverRewind/{id}/s{0..SNAP_SLOTS-1}  a snapshot a minute, the oldest
//                            written over: { at, b (the newest op then),
//                            e (the players' blocks, packed), w (the wave),
//                            p (where everyone was) }
// All of it goes when the game ends.
import { AS_MAP, BLOCK_SIZES, BOX_MAX, BUILDINGS, CITY_FLOOR, CLEAR_HEIGHT, COPY_MAX, FILL_MAX, REWIND_MAX, SIDE_MAX, building, cornerOf, eachCell, overlay, packCells, partsLookup, rewindParts, turned, undoParts } from '../../src/game/CityOps.js'
import { generateMap3 } from '../../src/game/Map3Generator.js'

export const OPS_MAX = 200 // per game
export const SNAP_EVERY_MS = 60000
export const SNAP_SLOTS = 16
const TYPE_RE = /^[a-z0-9]{1,40}$/
const CITY_HALF = 64

const int = (v, lo, hi) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, n)) : null
}

export class CityError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}

const keyOf = (x, y, z) => `${x},${y},${z}`
const editsOf = (server) => new Map(Object.entries(server.edits || {}).filter(([, e]) => e).map(([k, e]) => [k, e.b || '']))

// A box { x0, y0, z0, x1, y1, z1 } as sent ([6 numbers]) -> sorted, or null.
function cleanBox(q, max) {
  if (!Array.isArray(q) || q.length !== 6) return null
  const v = q.map((n, i) => (i % 3 === 1 ? int(n, -500, 520) : int(n, -1e5, 1e5)))
  if (v.includes(null)) return null
  const out = [0, 1, 2].map((i) => Math.min(v[i], v[i + 3])).concat([0, 1, 2].map((i) => Math.max(v[i], v[i + 3])))
  return (out[3] - out[0] + 1) * (out[4] - out[1] + 1) * (out[5] - out[2] + 1) <= max ? out : null
}

// A cells part a page sent (a copied building), checked cell by cell.
function cleanCells(part) {
  if (!part || !Array.isArray(part.o) || part.o.length !== 3 || !Array.isArray(part.p) || typeof part.c !== 'string' || part.c.length > COPY_MAX * 16) return null
  const o = [int(part.o[0], -1e5, 1e5), int(part.o[1], -500, 520), int(part.o[2], -1e5, 1e5)]
  const p = part.p.slice(0, 300)
  const list = part.c.split(';')
  if (o.includes(null) || !p.every((b) => TYPE_RE.test(b)) || list.length > COPY_MAX) return null
  for (const s of list) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s)
    if (!m || +m[4] >= p.length) return null
  }
  return { o, p, c: part.c }
}

async function allOps(db, serverId) {
  const all = (await db.get(`serverBuilds/${serverId}`)) || {}
  return Object.values(all).filter((o) => o && Number(o.n) > 0).sort((a, b) => a.n - b.n)
}

// The map's own blocks (Map 1), for copying a building from outside the game.
let mapCells = null
function mapBlock(x, y, z) {
  if (!mapCells) mapCells = new Map(generateMap3().blocks.map((b) => [keyOf(b.x, b.y, b.z), b.type]))
  return mapCells.get(keyOf(x, y, z)) || ''
}

const isCity = (server, x, z) => !server.world?.earth && Math.abs(x) < CITY_HALF && Math.abs(z) < CITY_HALF

// No height given (the owner's tools): the street in the city, else level
// with the nearest player.
export function floorAt(server, x, z) {
  if (isCity(server, x, z)) return CITY_FLOOR
  let best = null
  for (const p of Object.values(server.players || {})) {
    if (!p || p.ghost) continue
    const d = Math.hypot(p.x - x, p.z - z)
    if (!best || d < best.d) best = { d, y: Math.floor((Number(p.y) || 0) + 0.01) }
  }
  return best ? best.y : CITY_FLOOR
}

// Saves an op: numbered, the edits it covers moved into its `was`. server
// is kept in step (the same sync goes on using it).
async function saveOp(db, serverId, server, op, now, extra = {}) {
  if ((server.bn || 0) >= OPS_MAX) throw new CityError('city-full')
  const base = `servers/${serverId}`
  const covered = partsLookup(op.parts)
  const was = []
  const updates = { ...extra }
  for (const [key, b] of editsOf(server)) {
    const [x, y, z] = key.split(',').map(Number)
    if (covered(x, y, z) === null) continue
    was.push([x, y, z, b])
    updates[`${base}/edits/${key}`] = null
    delete server.edits[key]
  }
  const { value: n } = await db.transaction(`${base}/bn`, (v) => (Number(v) || 0) + 1)
  updates[`serverBuilds/${serverId}/b${n}`] = { ...op, n, at: now, ...(was.length ? { was: packCells(was) } : {}) }
  await db.update(updates)
  server.bn = n
  return { ok: true, n }
}

// { k: 'build', op, ... }:
//   stamp { id, r, x, y?, z, clear }   a ready-made building, its middle at x, z
//   cells { part, clear }              a building copied in the game
//   copy  { q, r, x, y?, z, clear }    copies a box of Map 1's city and puts it there
//   box   { q | x, y?, z, w, h, d, b } fills a box (b '' = knocks it down)
//   undo
export async function cityBuild(db, serverId, server, cmd, now = Date.now()) {
  if (cmd.op === 'undo') {
    const undo = undoParts(await allOps(db, serverId))
    if (!undo) throw new CityError('nothing-to-undo')
    return saveOp(db, serverId, server, { kind: 'undo', name: undo.op.name || '', parts: undo.parts }, now, { [`serverBuilds/${serverId}/b${undo.op.n}/undone`]: 1 })
  }
  const x = int(cmd.x, -1e5, 1e5)
  const z = int(cmd.z, -1e5, 1e5)
  const y = int(cmd.y, -500, 400)
  // Puts { w, h, d, cells } down with its middle at x, z - on cleared ground.
  const put = (bp, name) => {
    if (x === null || z === null) throw new CityError('bad-request')
    const [cx, cz] = cornerOf(bp, x, z)
    const cy = y ?? floorAt(server, x, z)
    const cells = packCells(bp.cells.map(([dx, dy, dz, b]) => [cx + dx, cy + dy, cz + dz, b]))
    const parts = cmd.clear ? [{ q: [cx, cy, cz, cx + bp.w - 1, Math.min(520, cy + CLEAR_HEIGHT - 1), cz + bp.d - 1], b: '' }, cells] : [cells]
    return saveOp(db, serverId, server, { kind: 'build', name, parts }, now)
  }
  if (cmd.op === 'stamp') {
    const bp = BUILDINGS.includes(cmd.id) ? building(cmd.id) : null
    if (!bp) throw new CityError('bad-request')
    return put(turned(bp, cmd.r), cmd.id)
  }
  if (cmd.op === 'cells') {
    const part = cleanCells(cmd.part)
    if (!part) throw new CityError('bad-request')
    const box = cmd.clear ? cleanBox(cmd.q, BOX_MAX) : null
    return saveOp(db, serverId, server, { kind: 'build', name: 'copy', parts: box ? [{ q: box, b: '' }, part] : [part] }, now)
  }
  if (cmd.op === 'copy') {
    const q = cleanBox(cmd.q, BOX_MAX)
    if (!q || !isCity(server, q[0], q[2]) || !isCity(server, q[3], q[5])) throw new CityError('bad-request')
    const look = overlay(await allOps(db, serverId), editsOf(server))
    const cells = []
    eachCell({ q }, (bx, by, bz) => {
      const v = look(bx, by, bz)
      const b = v === AS_MAP ? mapBlock(bx, by, bz) : v
      if (b && TYPE_RE.test(b)) cells.push([bx - q[0], by - q[1], bz - q[2], b])
    })
    if (!cells.length) throw new CityError('nothing-there')
    if (cells.length > COPY_MAX) throw new CityError('too-big')
    return put(turned({ w: q[3] - q[0] + 1, h: q[4] - q[1] + 1, d: q[5] - q[2] + 1, cells }, cmd.r), 'copy')
  }
  if (cmd.op === 'box') {
    const b = cmd.b === '' || cmd.b === undefined ? '' : TYPE_RE.test(cmd.b) ? cmd.b : null
    const max = b ? FILL_MAX : BOX_MAX
    let q = cleanBox(cmd.q, max)
    if (!q && x !== null && z !== null) {
      const w = int(cmd.w ?? BLOCK_SIZES[0][0], 1, SIDE_MAX)
      const d = int(cmd.d ?? cmd.w ?? BLOCK_SIZES[0][2], 1, SIDE_MAX)
      const h = int(cmd.h ?? (b ? 1 : CLEAR_HEIGHT), 1, CLEAR_HEIGHT)
      const [cx, cz] = cornerOf({ w, d }, x, z)
      const cy = y ?? floorAt(server, x, z)
      q = cleanBox([cx, cy, cz, cx + w - 1, cy + h - 1, cz + d - 1], max)
      if (!q) throw new CityError('too-big')
    }
    if (b === null || !q) throw new CityError('bad-request')
    return saveOp(db, serverId, server, { kind: b ? 'build' : 'clear', name: b, parts: [{ q, b }] }, now)
  }
  throw new CityError('bad-request')
}

// --- Server Rewind ---

// Once a minute, on whoever's sync it falls (servers.js): how the game is now.
export function takeSnapshot(server, serverId, live, updates, now) {
  if (now - (Number(server.snapAt) || 0) < SNAP_EVERY_MS) return
  const e = packCells([...editsOf(server)].map(([k, b]) => [...k.split(',').map(Number), b]))
  const p = {}
  for (const pid of live) {
    const q = server.players?.[pid]
    if (q && !q.ghost && !q.own && !q.dead && Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.z)) p[pid] = [q.x, q.y, q.z]
  }
  updates[`servers/${serverId}/snapAt`] = now
  updates[`serverRewind/${serverId}/s${Math.floor(now / SNAP_EVERY_MS) % SNAP_SLOTS}`] = { at: now, b: server.bn || 0, w: server.wave || 0, ...(e ? { e } : {}), p }
}

async function snapshots(db, serverId, server, now) {
  const all = (await db.get(`serverRewind/${serverId}`)) || {}
  return Object.values(all).filter((s) => s && Number(s.at) >= (server.createdAt || 0) && now - s.at <= (REWIND_MAX + 1) * 60000).sort((a, b) => b.at - a.at)
}

// What can be undone and rewound to, for the owner's tools.
export async function cityState(db, { serverId } = {}, now = Date.now()) {
  const server = typeof serverId === 'string' && /^[A-Za-z0-9]{4,40}$/.test(serverId) ? await db.get(`servers/${serverId}`) : null
  if (!server || server.closed) throw new CityError('gone')
  const ops = await allOps(db, serverId)
  return {
    at: now,
    ops: ops.filter((o) => o.kind !== 'undo').slice(-12).reverse().map((o) => ({ n: o.n, at: o.at, kind: o.kind, name: o.name || '', mins: o.mins || 0, undone: !!o.undone })),
    snaps: (await snapshots(db, serverId, server, now)).map((s) => ({ at: s.at, wave: s.w || 0, players: Object.keys(s.p || {}).length })),
  }
}

// { k: 'rewind', mins, city, wave, spots } -> the orders for the players
// (queued by ownerPowers.js): { n, mins, wave, spots: { pid: [x, y, z] } }.
export async function cityRewind(db, serverId, server, cmd, now = Date.now()) {
  const mins = Math.max(1, Math.min(REWIND_MAX, Number(cmd.mins) || 1))
  const list = await snapshots(db, serverId, server, now)
  if (!list.length) throw new CityError('no-snapshot')
  const snap = list.find((s) => s.at <= now - mins * 60000 + 2000) || list[list.length - 1]
  const ago = Math.max(1, Math.round((now - snap.at) / 60000))
  const parts = cmd.city === false ? [] : rewindParts(await allOps(db, serverId), editsOf(server), snap)
  // (Always an op, even an empty one: it's also how everyone is told.)
  const { n } = await saveOp(db, serverId, server, { kind: 'rewind', name: '', mins: ago, parts }, now)
  return { n, mins: ago, wave: cmd.wave === false ? 0 : Math.min(Number(snap.w) || 0, Number(server.wave) || 0), spots: cmd.spots === false ? {} : snap.p || {} }
}

// The ops a page hasn't had yet, for its sync.
export async function opsAfter(db, serverId, server, after) {
  const bn = Number(server.bn) || 0
  if (!(bn > after)) return []
  const list = bn - after <= 4
    ? await Promise.all(Array.from({ length: bn - after }, (_, i) => db.get(`serverBuilds/${serverId}/b${after + 1 + i}`)))
    : (await allOps(db, serverId)).filter((o) => o.n > after)
  return list.filter(Boolean).map(({ n, kind, name, mins, parts }) => ({ n, kind, name: name || '', mins: mins || 0, parts: parts || [] }))
}
