// Bird Feeder (2026-12-05, the eleventh idea list #5: "camp - fill it with
// seeds; songbirds visit; tick each kind off in a bird book"). Owned by
// BuildCamp (`camp.feeder`), only in Play. Each player's own; nothing goes
// online. Never a light. "Just do them in order", so every choice is mine.
//
// - A little wooden feeder on a post on one free block at camp.
// - Use it: a pop-up (CampScreen.js) with the feeder up close and the bird
//   book (BIRDS, 12 kinds) under it. "Fill with seeds" tops it up to CAP
//   seeds (free).
// - While it has seeds, a bird drops by every VISIT_S seconds of real time
//   (even while you're away or the game is closed) and eats one seed. Which
//   bird = `pickBird` (by WEIGHT; the owl only at night, local time).
// - With the pop-up open, birds land live every LIVE_S[0]..LIVE_S[1] s.
//   At camp, the latest visitor sits on the 3D feeder for PERCH_S s.
// - Every kind is ticked off in the book the first time it comes: a new
//   kind pays NEW_COINS run coins; the whole book pays BOOK_COINS once.
// - Kept on this device in FEEDER_KEY ({ seeds, at, seen: {kind: count},
//   book, recent }). Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter, openCampBlock } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { glueStill } from './GlueStill.js'

export const FEEDER_KEY = 'gayz-birdfeeder-v1'
export const CAP = 12
export const VISIT_S = 60
export const LIVE_S = [5, 9]
export const PERCH_S = 8
export const NEW_COINS = 15
export const BOOK_COINS = 100
export const W = 300
export const H = 380
const USE_R = 2.6
const ROLL_EVERY = 10 // seconds between checks at camp (each check may save)
const MAX_N = 99999
const RECENT = 6

// The birds: [id, body, wing, head/breast, how common].
export const BIRDS = [
  { id: 'sparrow', body: 0x9a7650, wing: 0x6b4f33, head: 0xd8c8a8, w: 12 },
  { id: 'robin', body: 0x6b5a4c, wing: 0x4a3e34, head: 0xe0622e, w: 10 },
  { id: 'chickadee', body: 0xb8b8b0, wing: 0x6f7070, head: 0x222222, w: 10 },
  { id: 'bluejay', body: 0x3f7fd0, wing: 0x2a5aa8, head: 0xf0f4f8, w: 7 },
  { id: 'cardinal', body: 0xd02a2a, wing: 0xa81e1e, head: 0x222222, w: 6 },
  { id: 'goldfinch', body: 0xf2d230, wing: 0x222222, head: 0xf2d230, w: 6 },
  { id: 'wren', body: 0x8a6440, wing: 0x5e4430, head: 0xc8a878, w: 6 },
  { id: 'bluebird', body: 0x4a8ae0, wing: 0x2e64b8, head: 0xe08a4a, w: 4 },
  { id: 'oriole', body: 0xf08a1e, wing: 0x222222, head: 0x222222, w: 3 },
  { id: 'woodpecker', body: 0x2a2a2a, wing: 0xf0f0f0, head: 0xd82020, w: 3 },
  { id: 'hummingbird', body: 0x2ea86a, wing: 0x1e7a4a, head: 0xc82a6a, w: 1.5 },
  { id: 'owl', body: 0x8a7050, wing: 0x5e4a34, head: 0xf0e0b0, w: 2, night: true },
]
export const BIRD_IDS = BIRDS.map((b) => b.id)

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const hex = (c) => `#${c.toString(16).padStart(6, '0')}`

// Is it night (local time)? The owl only comes then.
export function isNight(date = new Date()) {
  const h = date.getHours()
  return h >= 20 || h < 6
}

// Which bird drops by.
export function pickBird(night = false, rand = Math.random) {
  const list = BIRDS.filter((b) => night || !b.night)
  let r = rand() * list.reduce((a, b) => a + b.w, 0)
  for (const b of list) {
    r -= b.w
    if (r < 0) return b.id
  }
  return list[list.length - 1].id
}

export function freshFeeder() {
  return { seeds: 0, at: 0, seen: {}, book: false, recent: [] }
}

export function loadFeeder() {
  const out = freshFeeder()
  try {
    const v = JSON.parse(localStorage.getItem(FEEDER_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.seeds = n(v.seeds, CAP)
    const at = Number(v.at)
    out.at = Number.isFinite(at) && at > 0 ? at : 0
    if (v.seen && typeof v.seen === 'object') {
      for (const id of BIRD_IDS) {
        const c = n(v.seen[id], MAX_N)
        if (c > 0) out.seen[id] = c
      }
    }
    out.book = v.book === true
    if (Array.isArray(v.recent)) out.recent = v.recent.filter((id) => BIRD_IDS.includes(id)).slice(0, RECENT)
  } catch { /* junk: start over */ }
  return out
}

export function saveFeeder(v) {
  try { localStorage.setItem(FEEDER_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// How many kinds are in the book.
export function bookCount(v) {
  return BIRD_IDS.filter((id) => (v.seen[id] || 0) > 0).length
}

// One bird eats a seed. -> { id, isNew, full } (full = this one finished
// the book for the first time).
export function addVisit(v, id) {
  v.seeds = Math.max(0, v.seeds - 1)
  const isNew = !(v.seen[id] > 0)
  v.seen[id] = Math.min(MAX_N, (v.seen[id] || 0) + 1)
  v.recent = [id, ...v.recent].slice(0, RECENT)
  let full = false
  if (!v.book && bookCount(v) === BIRD_IDS.length) {
    v.book = true
    full = true
  }
  return { id, isNew, full }
}

// The birds that came since `v.at` (one each VISIT_S while there were
// seeds), at time `now` (ms). Changes v. -> list of addVisit results.
export function rollVisits(v, now, rand = Math.random, night = false) {
  const out = []
  if (!v.at || now < v.at || v.seeds <= 0) {
    v.at = now
    return out
  }
  const n = Math.min(v.seeds, Math.floor((now - v.at) / (VISIT_S * 1000)))
  for (let i = 0; i < n; i++) out.push(addVisit(v, pickBird(night, rand)))
  v.at = v.seeds > 0 ? v.at + n * VISIT_S * 1000 : now
  return out
}

// Fill it up. -> how many seeds went in.
export function fillFeeder(v, now) {
  const add = CAP - v.seeds
  if (add <= 0) return 0
  if (v.seeds <= 0) v.at = now // the clock starts when there's food
  v.seeds = CAP
  return add
}

// Pay for new kinds (and a full book). -> coins paid.
function payFor(s, visits) {
  let coins = 0
  for (const r of visits) {
    if (r.isNew) coins += NEW_COINS
    if (r.full) coins += BOOK_COINS
  }
  if (coins > 0) {
    s._earn?.(coins, 'minigames')
    s._renderHud?.()
  }
  return coins
}

// A small blocky songbird (meshes; its own materials).
export function makeBird(kind, B) {
  const k = BIRDS.find((b) => b.id === kind) || BIRDS[0]
  const g = new THREE.Group()
  const mat = (c) => new THREE.MeshLambertMaterial({ color: c })
  const box = (w, h, d, c, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat(c))
    m.position.set(x * B, y * B, z * B)
    g.add(m)
    return m
  }
  const big = kind === 'owl' ? 1.6 : kind === 'hummingbird' ? 0.7 : 1
  box(0.14, 0.13, 0.2, k.body, 0, 0.09, 0)
  box(0.03, 0.09, 0.15, k.wing, -0.085, 0.1, 0.01)
  box(0.03, 0.09, 0.15, k.wing, 0.085, 0.1, 0.01)
  box(0.11, 0.11, 0.11, k.head, 0, 0.2, -0.08)
  box(0.04, 0.03, kind === 'hummingbird' ? 0.12 : 0.05, kind === 'owl' ? 0x3a3020 : 0xe8b020, 0, 0.19, kind === 'hummingbird' ? -0.19 : -0.16)
  box(0.08, 0.03, 0.1, k.wing, 0, 0.1, 0.14)
  g.scale.setScalar(big)
  g.userData.kind = kind
  return g
}

export class CampBirdFeeder {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.seedBox = null
    this.bird = null
    this.perchT = 0
    this.rollT = 1
    this.tm = 0
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    const roomy = avoid.map((o) => (o.wide <= 2 ? { ...o, wide: 5 } : o))
    const closer = (w) => avoid.map((o) => (o.wide <= 3 ? { ...o, wide: w } : o))
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4)) || openCampBlock(this.camp, closer(3))
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    const box = (w, h, d, color, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat(color))
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return m
    }
    // The post and its foot.
    box(0.12, 1.35, 0.12, 0x6b4a2a, 0, 0.675, 0)
    box(0.4, 0.08, 0.4, 0x5a3a20, 0, 0.04, 0)
    // The tray, the little glass seed box and a pointed roof.
    box(0.7, 0.05, 0.7, 0x8a5a30, 0, 1.37, 0)
    for (const [x, z, w, d] of [[0, 0.33, 0.7, 0.04], [0, -0.33, 0.7, 0.04], [0.33, 0, 0.04, 0.7], [-0.33, 0, 0.04, 0.7]]) box(w, 0.07, d, 0x7a4e28, x, 1.42, z)
    const glass = box(0.34, 0.36, 0.34, 0xcfe6f0, 0, 1.58, 0).material
    glass.transparent = true
    glass.opacity = 0.35
    this.seedBox = box(0.3, 0.32, 0.3, 0xd8b060, 0, 1.56, 0)
    this.seedBox.geometry.translate(0, 0.16 * B, 0)
    this.seedBox.position.y = 1.4 * B
    const roofL = box(0.56, 0.05, 0.6, 0xb84a2a, -0.18, 1.86, 0)
    roofL.rotation.z = 0.6
    const roofR = box(0.56, 0.05, 0.6, 0xb84a2a, 0.18, 1.86, 0)
    roofR.rotation.z = -0.6
    const sign = makeLabel(t('bfSign'), 384, 44, '#c8f0a8')
    sign.scale.set(1.4 * B, 0.3 * B, 1)
    sign.position.set(0, 2.35 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    glueStill(this, g)
    this._showSeeds(loadFeeder().seeds)
  }

  _showSeeds(n) {
    if (!this.seedBox) return
    this.seedBox.scale.y = Math.max(0.01, n / CAP)
    this.seedBox.visible = n > 0
  }

  _mid() {
    return spotCenter(this.spot)
  }

  near() {
    if (!this.group) return false
    const p = this.camp.bm.tryMode.pos
    const m = this._mid()
    const dx = m.x - p.x
    const dz = m.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > USE_R || p.y > 3) return false
    if (d < 0.8) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  prompt() {
    const v = this._cache && performance.now() - this._cacheAt < 1000 ? this._cache : loadFeeder()
    this._cache = v
    this._cacheAt = performance.now()
    return t('bfPrompt', { n: bookCount(v), of: BIRD_IDS.length, s: v.seeds })
  }

  use() {
    if (!this.near()) return false
    this.check()
    this.last = openFeeder(this.s, this)
    return true
  }

  // Birds that came since the last check (saved; pays for new kinds). A
  // visitor sits on the 3D feeder for a while.
  check(now = Date.now()) {
    const v = loadFeeder()
    const had = v.at
    const visits = rollVisits(v, now, Math.random, isNight())
    if (visits.length || v.at !== had) saveFeeder(v)
    this._cache = null
    this._showSeeds(v.seeds)
    if (!visits.length) return visits
    this.perch(visits[visits.length - 1].id)
    const coins = payFor(this.s, visits)
    const fresh = visits.filter((r) => r.isNew)
    if (fresh.length) this.s._message?.(t('bfNewKind', { name: t(`bfBird_${fresh[fresh.length - 1].id}`), c: coins }), 3)
    if (visits.some((r) => r.full)) this.s._message?.(t('bfBookDone', { c: BOOK_COINS }), 4)
    return visits
  }

  // Show `kind` on the 3D feeder's tray.
  perch(kind) {
    if (!this.group) return
    this._dropBird()
    this.bird = makeBird(kind, this.B)
    this.bird.position.set(0.22 * this.B, 1.4 * this.B, 0.22 * this.B)
    this.group.add(this.bird)
    this.perchT = PERCH_S
  }

  _dropBird() {
    if (!this.bird) return
    this.bird.removeFromParent()
    this.bird.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.dispose()
      o.material.dispose()
    })
    this.bird = null
  }

  update(dt) {
    if (!this.group) return
    this.tm += dt
    this.rollT -= dt
    if (this.rollT <= 0) {
      this.rollT = ROLL_EVERY
      this.check()
    }
    if (this.bird) {
      this.perchT -= dt
      // A little peck now and then.
      this.bird.rotation.x = Math.max(0, Math.sin(this.tm * 5)) * 0.4
      if (this.perchT <= 0) this._dropBird()
    }
  }

  dispose() {
    if (!this.group) return
    this._dropBird()
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      o.material.map?.dispose?.()
      o.material.dispose()
    })
    this.group = null
    this.seedBox = null
    this.spot = null
  }
}

// ---------------------------------------------------------------- the pop-up

const BOOK_Y = 196
const CELL_W = 72
const CELL_H = 56

// Where book card i is: { x, y, w, h }.
export function cardRect(i) {
  const col = i % 4
  const row = Math.floor(i / 4)
  return { x: 6 + col * (CELL_W + 1.5), y: BOOK_Y + 8 + row * (CELL_H + 4), w: CELL_W, h: CELL_H }
}

// A bird from the side (2D): body, wing, head, beak, tail.
function drawBird(ctx, kind, x, y, sc, flap = 0, hidden = false) {
  const k = BIRDS.find((b) => b.id === kind) || BIRDS[0]
  const c = (v) => (hidden ? '#3a3a3a' : hex(v))
  const big = kind === 'owl' ? 1.3 : kind === 'hummingbird' ? 0.75 : 1
  const s = sc * big
  ctx.fillStyle = c(k.wing)
  ctx.fillRect(x + 8 * s, y - 2 * s, 8 * s, 4 * s) // tail
  ctx.fillStyle = c(k.body)
  ctx.fillRect(x - 8 * s, y - 6 * s, 17 * s, 12 * s)
  ctx.fillStyle = c(k.head)
  ctx.fillRect(x - 14 * s, y - 13 * s, 10 * s, 10 * s)
  ctx.fillStyle = hidden ? '#3a3a3a' : kind === 'owl' ? '#3a3020' : '#e8b020'
  ctx.fillRect(x - 18 * s, y - 9 * s, kind === 'hummingbird' ? 6 * s : 4 * s, 3 * s)
  ctx.fillStyle = c(k.wing)
  ctx.fillRect(x - 4 * s, y - (6 + flap * 6) * s, 10 * s, (6 + flap * 2) * s) // wing
  if (!hidden) {
    ctx.fillStyle = '#111'
    ctx.fillRect(x - 11 * s, y - 10 * s, 2 * s, 2 * s) // eye
  }
}

function drawFeeder(ctx, G, v) {
  // Sky and a hedge.
  ctx.fillStyle = '#9fd4f0'
  ctx.fillRect(0, 0, W, BOOK_Y)
  ctx.fillStyle = '#4f8a3a'
  ctx.fillRect(0, BOOK_Y - 30, W, 30)
  // The post, tray, seed box, roof.
  ctx.fillStyle = '#6b4a2a'
  ctx.fillRect(W / 2 - 6, 120, 12, BOOK_Y - 120)
  ctx.fillStyle = '#8a5a30'
  ctx.fillRect(W / 2 - 80, 112, 160, 10)
  ctx.fillStyle = '#cfe6f0'
  ctx.fillRect(W / 2 - 30, 60, 60, 52)
  const lvl = 48 * (v.seeds / CAP)
  ctx.fillStyle = '#d8b060'
  ctx.fillRect(W / 2 - 27, 110 - lvl, 54, lvl)
  // A few seeds on the tray.
  if (v.seeds > 0) {
    ctx.fillStyle = '#a8803a'
    for (let i = 0; i < 9; i++) ctx.fillRect(W / 2 - 70 + i * 16 + (i % 2) * 4, 108, 4, 4)
  }
  ctx.fillStyle = '#b84a2a'
  ctx.beginPath()
  ctx.moveTo(W / 2 - 44, 62)
  ctx.lineTo(W / 2, 30)
  ctx.lineTo(W / 2 + 44, 62)
  ctx.closePath()
  ctx.fill()
  // The live visitor: flies in, pecks, flies off.
  const L = G.live
  if (L) {
    const u = G.t - L.at
    let x = W / 2 + 52 * L.side
    let y = 100
    let flap = 0
    if (u < 0.8) {
      const f = 1 - u / 0.8
      x += L.side * f * 140
      y -= f * 70
      flap = Math.abs(Math.sin(u * 30))
    } else if (u > L.stay - 0.8) {
      const f = (u - (L.stay - 0.8)) / 0.8
      x += L.side * f * 140
      y -= f * 80
      flap = Math.abs(Math.sin(u * 30))
    } else y += Math.max(0, Math.sin(u * 6)) * 3
    ctx.save()
    if (L.side < 0) {
      ctx.translate(x, 0)
      ctx.scale(-1, 1)
      ctx.translate(-x, 0)
    }
    drawBird(ctx, L.id, x, y, 1.6, flap)
    ctx.restore()
  }
  // Seeds left.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
  ctx.fillRect(6, 6, 130, 22)
  ctx.fillStyle = '#fff'
  ctx.fillText(t('bfSeeds', { n: v.seeds, of: CAP }), 12, 17)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
  ctx.fillRect(W - 96, 6, 90, 22)
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'right'
  ctx.fillText(t('bfBookCount', { n: bookCount(v), of: BIRD_IDS.length }), W - 12, 17)
  if (G.pop && G.t - G.pop.at < 1.8) {
    ctx.font = 'bold 18px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    const py = 150 - (G.t - G.pop.at) * 10
    ctx.strokeText(G.pop.text, W / 2, py)
    ctx.fillStyle = '#ffd23f'
    ctx.fillText(G.pop.text, W / 2, py)
  }
}

function drawBook(ctx, G, v) {
  ctx.fillStyle = '#f2e6c8'
  ctx.fillRect(0, BOOK_Y, W, H - BOOK_Y)
  ctx.fillStyle = '#7a5230'
  ctx.fillRect(0, BOOK_Y, W, 4)
  BIRDS.forEach((b, i) => {
    const r = cardRect(i)
    const seen = (v.seen[b.id] || 0) > 0
    ctx.fillStyle = G.sel === i ? '#ffe9a0' : seen ? '#fffaf0' : '#d8cdb0'
    ctx.fillRect(r.x, r.y, r.w, r.h)
    ctx.strokeStyle = 'rgba(90, 60, 30, 0.6)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1)
    drawBird(ctx, b.id, r.x + r.w / 2 + 2, r.y + 26, 1, 0, !seen)
    ctx.font = 'bold 10px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = seen ? '#3a2a1a' : '#6a6050'
    ctx.fillText(seen ? t(`bfBird_${b.id}`) : '?', r.x + r.w / 2, r.y + r.h - 9, r.w - 4)
    if (seen) {
      ctx.fillStyle = '#3a9a3a'
      ctx.fillText('✓', r.x + r.w - 8, r.y + 8)
    }
  })
}

export function openFeeder(s, owner = null) {
  const G = {
    t: 0,
    v: loadFeeder(),
    live: null,
    liveT: LIVE_S[0],
    pop: null,
    sel: -1,
    paid: 0,
  }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  const show = () => {
    if (!btn) return
    btn.textContent = G.v.seeds >= CAP ? t('bfFull') : t('bfFill')
    btn.disabled = G.v.seeds >= CAP
    if (!note) return
    if (G.sel >= 0) {
      const id = BIRD_IDS[G.sel]
      const n = G.v.seen[id] || 0
      note.textContent = n ? t('bfCard', { name: t(`bfBird_${id}`), n }) : t(BIRDS[G.sel].night ? 'bfCardNight' : 'bfCardUnseen')
    } else if (G.v.seeds <= 0) note.textContent = t('bfEmpty')
    else if (G.v.recent.length) note.textContent = t('bfRecent', { list: G.v.recent.slice(0, 4).map((id) => t(`bfBird_${id}`)).join(', ') })
    else note.textContent = t('bfWaiting')
  }
  G.fill = () => {
    const v = loadFeeder()
    const add = fillFeeder(v, Date.now())
    G.v = v
    if (!add) return 0
    saveFeeder(v)
    owner?._showSeeds?.(v.seeds)
    if (owner) owner._cache = null
    G.pop = { at: G.t, text: t('bfFilled') }
    sfx('pop')
    G.liveT = Math.min(G.liveT, LIVE_S[0])
    show()
    return add
  }
  // A bird lands right now (eats a seed). -> the addVisit result or null.
  G.landNow = (kind = pickBird(isNight())) => {
    const v = loadFeeder()
    if (v.seeds <= 0) return null
    const r = addVisit(v, kind)
    v.at = Date.now() // the next one is a whole VISIT_S away
    saveFeeder(v)
    G.v = v
    owner?._showSeeds?.(v.seeds)
    if (owner) owner._cache = null
    G.live = { id: kind, at: G.t, stay: 4.5, side: Math.random() < 0.5 ? -1 : 1 }
    const coins = payFor(s, [r])
    G.paid += coins
    if (r.full) G.pop = { at: G.t, text: t('bfBookDone', { c: BOOK_COINS }) }
    else if (r.isNew) G.pop = { at: G.t, text: t('bfNewKind', { name: t(`bfBird_${kind}`), c: coins }) }
    sfx(r.isNew ? 'chime' : 'pop')
    show()
    return r
  }
  G.tapAt = (x, y) => {
    for (let i = 0; i < BIRDS.length; i++) {
      const r = cardRect(i)
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        G.sel = G.sel === i ? -1 : i
        show()
        return true
      }
    }
    G.sel = -1
    show()
    return false
  }
  G.step = (dt) => {
    G.t += dt
    if (G.live && G.t - G.live.at > G.live.stay) G.live = null
    if (G.live || G.v.seeds <= 0) return
    G.liveT -= dt
    if (G.liveT > 0) return
    G.liveT = LIVE_S[0] + Math.random() * (LIVE_S[1] - LIVE_S[0])
    G.landNow()
  }
  const onKey = (e, down) => {
    if (!down || e.repeat) return
    if (e.code === 'Space' || e.code === 'Enter') G.fill()
  }
  G.state = openScreen(s, {
    title: t('bfTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas feeder-canvas'
      const ctx = cv.getContext('2d')
      cv.addEventListener('pointerdown', (e) => {
        const r = cv.getBoundingClientRect()
        G.tapAt(((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H)
        e.preventDefault()
      })
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', () => G.fill())
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      body.append(cv, btn, note)
      show()
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawFeeder(ctx, G, G.v)
        drawBook(ctx, G, G.v)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests driving the built game (`camp.feeder.lib`).
CampBirdFeeder.prototype.lib = { FEEDER_KEY, CAP, VISIT_S, NEW_COINS, BOOK_COINS, BIRDS, BIRD_IDS, isNight, pickBird, freshFeeder, loadFeeder, saveFeeder, bookCount, addVisit, rollVisits, fillFeeder, cardRect }
