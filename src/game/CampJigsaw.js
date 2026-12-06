// The camp's Photo Jigsaw table (2026-11-29, ten-ideas batch 7: "a camp
// puzzle table that cuts one of your Photo Mode pictures into pieces").
// Owned by BuildCamp (`camp.jigsaw`), only in Play.
//
// Gaymi's answers: the game keeps your last 6 Photo Mode pictures on this
// device (PhotoAlbum.js); sizes Easy 3x3 / Medium 4x4 / Hard 6x6 + Custom
// (rows and columns 2-8 each); a finish pays coins (more for more pieces,
// once a day per size) and your best time per size is kept.
//
// - Use the table: pick a photo (or the practice picture, always there) and
//   a size, Start. The pieces are shuffled so none starts in its place.
// - Tap a piece, then another: they swap. A piece in its right place locks
//   (green edge). Hold Peek to see the whole picture.
// - Saved in JIG_KEY (synced by Cloud Save, it's small):
//   { best: { "4x4": seconds }, paid: { "4x4": "2026-11-29" } }.
// - Coin numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen, closeScreen } from './CampScreen.js'
import { listPhotos, rememberPhoto, clearPhotos, MAX_PHOTOS } from './PhotoAlbum.js'

export const JIG_KEY = 'gayz-photo-jigsaw'
export const SIZES = [['easy', 3, 3], ['medium', 4, 4], ['hard', 6, 6]]
export const CUSTOM_MIN = 2
export const CUSTOM_MAX = 8
export const PRESET_COINS = { '3x3': 20, '4x4': 40, '6x6': 100 }
const USE_R = 2.4
const STATION_GAP = 4.5 // blocks from a small station's middle
const IMAGE_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export const sizeKey = (rows, cols) => `${rows}x${cols}`

// Coins for finishing a rows x cols puzzle (presets fixed, Custom by count).
export function coinsFor(rows, cols) {
  const k = sizeKey(rows, cols)
  if (PRESET_COINS[k]) return PRESET_COINS[k]
  return Math.max(10, Math.min(160, Math.round((rows * cols * 2.5) / 5) * 5))
}

export const validSize = (rows, cols) => [rows, cols].every((n) => Number.isInteger(n) && n >= CUSTOM_MIN && n <= CUSTOM_MAX)

// Today as "2026-11-29" (local time).
export function dayKey(d = new Date()) {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

// The saved best times and paid days, cleaned (anything odd is dropped).
export function loadJig() {
  const out = { best: {}, paid: {} }
  try {
    const raw = JSON.parse(localStorage.getItem(JIG_KEY) || '{}')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
    const okKey = (k) => /^[2-8]x[2-8]$/.test(k)
    for (const [k, v] of Object.entries(raw.best && typeof raw.best === 'object' ? raw.best : {})) {
      if (okKey(k) && Number.isFinite(v) && v > 0 && v < 1e6) out.best[k] = v
    }
    for (const [k, v] of Object.entries(raw.paid && typeof raw.paid === 'object' ? raw.paid : {})) {
      if (okKey(k) && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) out.paid[k] = v
    }
  } catch { /* a broken value starts over */ }
  return out
}

function saveJig(data) {
  try {
    localStorage.setItem(JIG_KEY, JSON.stringify(data))
  } catch { /* storage full or blocked */ }
}

// n pieces shuffled so none is in its own place (n >= 2).
export function shuffleOrder(n, rand = Math.random) {
  const order = [...Array(n).keys()]
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  // Any piece left in its place swaps with the next one along.
  for (let i = 0; i < n; i++) {
    if (order[i] !== i) continue
    const j = (i + 1) % n
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

export const solved = (order) => order.every((p, i) => p === i)

// Seconds as "1:05".
export const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

// The practice picture: a little camp scene drawn here, always on the list.
let _practice = null
export function practicePicture() {
  if (_practice) return _practice
  const c = document.createElement('canvas')
  c.width = 640
  c.height = 400
  const x = c.getContext('2d')
  const sky = x.createLinearGradient(0, 0, 0, 260)
  sky.addColorStop(0, '#4fa3e8')
  sky.addColorStop(1, '#bfe3ff')
  x.fillStyle = sky
  x.fillRect(0, 0, 640, 400)
  x.fillStyle = '#ffd23f'
  x.fillRect(510, 40, 70, 70)
  x.fillStyle = '#ffffff'
  for (const [cx, cy] of [[80, 70], [250, 50], [390, 95]]) {
    x.fillRect(cx, cy, 90, 22)
    x.fillRect(cx + 20, cy - 16, 50, 18)
  }
  x.fillStyle = '#5fae3c'
  x.fillRect(0, 250, 640, 150)
  x.fillStyle = '#7a4a24'
  x.fillRect(0, 330, 640, 70)
  // A blocky tree, a cabin and a campfire.
  x.fillStyle = '#6b3f1d'
  x.fillRect(90, 180, 24, 80)
  x.fillStyle = '#2f7d2a'
  x.fillRect(50, 120, 104, 70)
  x.fillStyle = '#b5773e'
  x.fillRect(300, 170, 170, 100)
  x.fillStyle = '#8a2f22'
  x.beginPath()
  x.moveTo(285, 175)
  x.lineTo(385, 110)
  x.lineTo(485, 175)
  x.fill()
  x.fillStyle = '#4a2e16'
  x.fillRect(365, 210, 40, 60)
  x.fillStyle = '#9fd8ff'
  x.fillRect(318, 195, 32, 28)
  x.fillRect(420, 195, 32, 28)
  x.fillStyle = '#555555'
  x.fillRect(540, 285, 60, 12)
  x.fillStyle = '#ff6a2a'
  x.fillRect(552, 255, 36, 30)
  x.fillStyle = '#ffd23f'
  x.fillRect(562, 265, 16, 20)
  _practice = { id: 'practice', url: c.toDataURL('image/jpeg', 0.9) }
  return _practice
}

// The free block furthest from every booth (see CampJigsaw._openBlock;
// the Mayor's podium uses it too, CampMayor.js).
// `gap`: how far from a small station's middle (STATION_GAP unless a new
// station squeezes in as a last try, CampJacks.js).
export function openCampBlock(camp, avoid, gap = STATION_GAP) {
  const zn = camp.zone
  const s = camp.s
  if (!zn) return null
  const npcs = Object.values(zn.npcSpots || {}).filter(Boolean)
  const free = (x, z) => {
    for (let y = 0; y < 3; y++) if (s._solid(x, y, z)) return false
    return !npcs.some(([nx, nz]) => Math.abs(nx - x) <= 1 && Math.abs(nz - z) <= 1)
  }
  const midX = (zn.x0 + zn.x1) / 2
  const midZ = (zn.z0 + zn.z1) / 2
  let best = null
  for (let x = zn.x0 + 2; x <= zn.x1 - 2; x++) {
    for (let z = zn.z0 + 2; z <= zn.z1 - 2; z++) {
      if (!free(x, z)) continue
      const cx = x + 0.5
      const cz = z + 0.5
      let score = Infinity
      for (const o of avoid) {
        const edge = Math.max(Math.abs(o.x - cx), Math.abs(o.z - cz)) - o.wide / 2
        if (edge < 0.5) score = -1
        if (o.wide <= 3 && Math.hypot(o.x - cx, o.z - cz) < gap) score = -1
        if (score < 0) break
        score = Math.min(score, edge)
      }
      if (score < 0) continue
      // The side to stand on: free, the one nearest the camp's middle.
      let face = null
      for (const rot of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const fx = Math.round(Math.sin(rot))
        const fz = Math.round(Math.cos(rot))
        if (!free(x + fx, z + fz)) continue
        const d = Math.hypot(x + fx - midX, z + fz - midZ)
        if (!face || d < face.d) face = { rot, d }
      }
      if (!face) continue
      if (!best || score > best.score) best = { score, x: cx - Math.sin(face.rot) * 0.5, z: cz - Math.cos(face.rot) * 0.5, rot: face.rot }
    }
  }
  return best && { x: best.x, z: best.z, rot: best.rot }
}

export class CampJigsaw {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.screen = null // { view: 'pick' | 'play', ... }
    this.photos = []
    this.pick = { photo: 'practice', size: 'easy', rows: 5, cols: 5 }
    this.puzzle = null // { url, rows, cols, order, sel, moves, start, end, aspect }
    this._clockText = ''
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  // Real time (tests swap it).
  now() {
    return performance.now()
  }

  // avoid: the booths already built. near: the Board Games table's spot -
  // the jigsaw goes beside it if there's room (a little games corner).
  build(avoid = [], near = null) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    // The camp is full (2026-11-29): a roomy spot if one is left (small
    // stations count as 5 wide, so their Use prompts never fight this
    // one), else the free block furthest from everything (_openBlock).
    const roomy = avoid.map((o) => (o.wide <= 2 ? { ...o, wide: 5 } : o))
    this.spot = (near && findCampSpot(this.camp, 1, 1, roomy, near)) || findCampSpot(this.camp, 1, 1, roomy) || this._openBlock(avoid)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const box = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return m
    }
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a5a2e })
    // A small table, a half-done puzzle on top and a framed picture on a stand.
    box(0.9, 0.06, 0.7, wood, 0, 0.78, 0)
    for (const [lx, lz] of [[-0.38, -0.28], [0.38, -0.28], [-0.38, 0.28], [0.38, 0.28]]) box(0.07, 0.76, 0.07, wood, lx, 0.38, lz)
    const colors = [0xe85a4f, 0x4fa3e8, 0x5fae3c, 0xffd23f, 0xb06ad8, 0xff9a3c]
    for (let i = 0; i < 6; i++) {
      box(0.2, 0.03, 0.16, new THREE.MeshLambertMaterial({ color: colors[i] }), -0.25 + (i % 3) * 0.22, 0.825, 0.05 + Math.floor(i / 3) * 0.18 - 0.09)
    }
    box(0.18, 0.03, 0.14, new THREE.MeshLambertMaterial({ color: colors[2] }), 0.33, 0.83, -0.22).rotation.y = 0.5
    box(0.6, 0.42, 0.04, new THREE.MeshLambertMaterial({ color: 0x3a2412 }), 0, 1.15, -0.3)
    box(0.52, 0.34, 0.02, new THREE.MeshBasicMaterial({ color: 0x9fd8ff }), 0, 1.15, -0.27)
    box(0.52, 0.12, 0.022, new THREE.MeshBasicMaterial({ color: 0x5fae3c }), 0, 1.04, -0.268)
    const sign = makeLabel(t('jigSign'), 512, 44, '#bfe3ff')
    sign.scale.set(1.8 * B, 0.34 * B, 1)
    sign.position.set(0, 1.75 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
  }

  _mid() {
    return spotCenter(this.spot)
  }

  // Every free block in camp (nothing solid head-high, a free block in
  // front to stand on, no NPC next to it, not inside a booth), scored by
  // how far it is from the nearest booth's edge; small stations (3 wide or
  // less) must be STATION_GAP away so the Use prompts don't overlap. The
  // table faces its free side nearest the camp's middle. -> spot or null.
  _openBlock(avoid) {
    return openCampBlock(this.camp, avoid)
  }

  near() {
    if (!this.group) return false
    const p = this.camp.bm.tryMode.pos
    const m = this._mid()
    const dx = m.x - p.x
    const dz = m.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > USE_R) return false
    if (d < 0.8) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  // The Use key (BuildCamp.use). -> true if it was the table.
  use() {
    if (!this.near()) return false
    this.open()
    return true
  }

  // The rows and columns picked right now.
  pickedSize() {
    const pre = SIZES.find(([id]) => id === this.pick.size)
    return pre ? { rows: pre[1], cols: pre[2] } : { rows: this.pick.rows, cols: this.pick.cols }
  }

  // --- The screen ---

  async open() {
    // A puzzle half done: straight back to it.
    if (this.puzzle && !this.puzzle.end) return this._openScreen('play')
    this.photos = await listPhotos().catch(() => [])
    if (!this.photos.some((p) => p.id === this.pick.photo)) this.pick.photo = this.photos[0]?.id ?? 'practice'
    this._openScreen('pick')
  }

  _openScreen(view) {
    const st = { view }
    this.screen = st
    openScreen(this.s, {
      title: t('jigTitle'),
      wide: true,
      onClose: () => { if (this.screen === st) this.screen = null },
      build: (body) => {
        st.body = body
        if (view === 'pick') this._buildPick(body)
        else this._buildPlay(body)
      },
    })
  }

  _pictures() {
    return [...this.photos, practicePicture()]
  }

  _buildPick(body) {
    const note = document.createElement('p')
    note.className = 'camp-screen-note'
    note.textContent = t(this.photos.length ? 'jigPickPhoto' : 'jigNoPhotos')
    body.appendChild(note)
    const list = document.createElement('div')
    list.className = 'jig-photos'
    list.setAttribute('role', 'radiogroup')
    for (const p of this._pictures()) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'jig-photo'
      b.dataset.photo = String(p.id)
      b.setAttribute('role', 'radio')
      b.setAttribute('aria-label', p.id === 'practice' ? t('jigPractice') : t('jigPhotoN', { n: this.photos.indexOf(p) + 1 }))
      const img = document.createElement('img')
      img.alt = ''
      if (IMAGE_RE.test(p.url)) img.src = p.url
      b.appendChild(img)
      if (p.id === 'practice') {
        const tag = document.createElement('span')
        tag.textContent = t('jigPractice')
        b.appendChild(tag)
      }
      b.addEventListener('click', () => {
        this.pick.photo = p.id
        this._paintPick()
      })
      list.appendChild(b)
    }
    body.appendChild(list)
    const sizes = document.createElement('div')
    sizes.className = 'jig-sizes'
    sizes.setAttribute('role', 'radiogroup')
    for (const id of [...SIZES.map(([s]) => s), 'custom']) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'jig-size'
      b.dataset.size = id
      b.setAttribute('role', 'radio')
      const pre = SIZES.find(([s]) => s === id)
      b.textContent = pre ? t('jigSizeN', { name: t(`jigSize_${id}`), n: pre[1] * pre[2] }) : t('jigSize_custom')
      b.addEventListener('click', () => {
        this.pick.size = id
        this._paintPick()
      })
      sizes.appendChild(b)
    }
    body.appendChild(sizes)
    const custom = document.createElement('div')
    custom.className = 'jig-custom'
    for (const k of ['rows', 'cols']) {
      const label = document.createElement('label')
      const name = document.createElement('span')
      name.textContent = t(k === 'rows' ? 'jigRows' : 'jigCols')
      const sel = document.createElement('select')
      sel.className = `jig-${k}`
      for (let n = CUSTOM_MIN; n <= CUSTOM_MAX; n++) {
        const o = document.createElement('option')
        o.value = String(n)
        o.textContent = String(n)
        sel.appendChild(o)
      }
      sel.value = String(this.pick[k])
      sel.addEventListener('change', () => {
        const n = Number(sel.value)
        if (Number.isInteger(n) && n >= CUSTOM_MIN && n <= CUSTOM_MAX) this.pick[k] = n
        this._paintPick()
      })
      label.append(name, sel)
      custom.appendChild(label)
    }
    body.appendChild(custom)
    const info = document.createElement('p')
    info.className = 'camp-screen-note jig-info'
    body.appendChild(info)
    const go = document.createElement('button')
    go.type = 'button'
    go.className = 'camp-screen-btn jig-start'
    go.textContent = t('jigStart')
    go.addEventListener('click', () => this.start())
    body.appendChild(go)
    this._paintPick()
  }

  _paintPick() {
    const body = this.screen?.body
    if (!body?.isConnected || this.screen.view !== 'pick') return
    for (const b of body.querySelectorAll('.jig-photo')) b.setAttribute('aria-checked', String(b.dataset.photo === String(this.pick.photo)))
    for (const b of body.querySelectorAll('.jig-size')) b.setAttribute('aria-checked', String(b.dataset.size === this.pick.size))
    body.querySelector('.jig-custom').hidden = this.pick.size !== 'custom'
    const { rows, cols } = this.pickedSize()
    const data = loadJig()
    const k = sizeKey(rows, cols)
    const best = data.best[k]
    const paidToday = data.paid[k] === dayKey()
    const coins = paidToday ? t('jigPaidToday') : t('jigCoins', { n: coinsFor(rows, cols) })
    body.querySelector('.jig-info').textContent = `${t('jigPieces', { n: rows * cols })} · ${best ? t('jigBest', { time: clock(best) }) : t('jigNoBest')} · ${coins}`
  }

  // Starts a puzzle with what's picked (or the given picture and size).
  async start({ url = null, rows = null, cols = null } = {}) {
    const size = rows && cols ? { rows, cols } : this.pickedSize()
    if (!validSize(size.rows, size.cols)) return false
    const pic = url || this._pictures().find((p) => p.id === this.pick.photo)?.url || practicePicture().url
    if (!IMAGE_RE.test(pic)) return false
    const aspect = await new Promise((resolve) => {
      const img = new Image()
      img.onload = () => resolve(img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1.6)
      img.onerror = () => resolve(1.6)
      img.src = pic
    })
    this.puzzle = {
      url: pic,
      rows: size.rows,
      cols: size.cols,
      order: shuffleOrder(size.rows * size.cols),
      sel: -1,
      moves: 0,
      start: this.now(),
      end: 0,
      aspect: Math.max(0.5, Math.min(2.4, aspect)),
      result: null,
    }
    if (this.screen) closeScreen(false)
    this._openScreen('play')
    sfx('pop')
    return true
  }

  _buildPlay(body) {
    const P = this.puzzle
    if (!P) return
    const status = document.createElement('p')
    status.className = 'camp-screen-note jig-status'
    body.appendChild(status)
    const board = document.createElement('div')
    board.className = 'jig-board'
    board.style.gridTemplateColumns = `repeat(${P.cols}, 1fr)`
    board.style.gridTemplateRows = `repeat(${P.rows}, 1fr)`
    board.style.aspectRatio = String(P.aspect)
    board.style.width = `min(480px, calc(100vw - 52px), calc(52vh * ${P.aspect.toFixed(3)}))`
    const whole = document.createElement('div')
    whole.className = 'jig-whole'
    whole.style.backgroundImage = `url("${P.url}")`
    for (let i = 0; i < P.order.length; i++) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'jig-piece'
      b.dataset.slot = String(i)
      b.style.backgroundImage = `url("${P.url}")`
      b.style.backgroundSize = `${P.cols * 100}% ${P.rows * 100}%`
      b.addEventListener('click', () => this.tap(i))
      board.appendChild(b)
    }
    board.appendChild(whole)
    body.appendChild(board)
    const row = document.createElement('div')
    row.className = 'jig-btns'
    const peek = document.createElement('button')
    peek.type = 'button'
    peek.className = 'camp-screen-btn jig-peek'
    peek.textContent = t('jigPeek')
    const show = (on) => board.classList.toggle('peek', on)
    peek.addEventListener('pointerdown', (e) => { e.preventDefault(); show(true) })
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) peek.addEventListener(ev, () => show(false))
    peek.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') show(true) })
    peek.addEventListener('keyup', () => show(false))
    const again = document.createElement('button')
    again.type = 'button'
    again.className = 'camp-screen-btn jig-new'
    again.textContent = t('jigNew')
    again.addEventListener('click', () => {
      this.puzzle = null
      closeScreen(false)
      this.open()
    })
    row.append(peek, again)
    body.appendChild(row)
    this._paintPlay()
  }

  _paintPlay() {
    const P = this.puzzle
    const body = this.screen?.body
    if (!P || !body?.isConnected || this.screen.view !== 'play') return
    const pieces = body.querySelectorAll('.jig-piece')
    pieces.forEach((b, i) => {
      const p = P.order[i]
      const r = Math.floor(p / P.cols)
      const c = p % P.cols
      b.style.backgroundPosition = `${P.cols > 1 ? (c / (P.cols - 1)) * 100 : 0}% ${P.rows > 1 ? (r / (P.rows - 1)) * 100 : 0}%`
      const ok = p === i
      b.classList.toggle('ok', ok)
      b.classList.toggle('sel', i === P.sel)
      b.disabled = ok || !!P.end
      b.setAttribute('aria-label', t('jigPieceLabel', { n: i + 1 }))
    })
    body.querySelector('.jig-board')?.classList.toggle('done', !!P.end)
    this._paintStatus()
  }

  _paintStatus() {
    const P = this.puzzle
    const el = this.screen?.body?.querySelector('.jig-status')
    if (!P || !el?.isConnected) return
    let text
    if (P.end) {
      const r = P.result || {}
      text = t('jigDone', { time: clock(r.sec || 0), moves: P.moves })
      if (r.coins) text += ` ${t('jigWonCoins', { n: r.coins })}`
      if (r.record) text += ` ${t('jigRecord')}`
    } else {
      const sec = (this.now() - P.start) / 1000
      const left = P.order.filter((p, i) => p !== i).length
      text = t('jigPlaying', { time: clock(sec), moves: P.moves, left })
    }
    if (text !== this._clockText || el.textContent !== text) {
      el.textContent = text
      this._clockText = text
    }
  }

  // Tap a board square: pick it, or swap it with the one picked.
  tap(i) {
    const P = this.puzzle
    if (!P || P.end || !Number.isInteger(i) || i < 0 || i >= P.order.length) return false
    if (P.order[i] === i) return false
    if (P.sel < 0 || P.sel === i) {
      P.sel = P.sel === i ? -1 : i
      this._paintPlay()
      return true
    }
    const j = P.sel
    ;[P.order[i], P.order[j]] = [P.order[j], P.order[i]]
    P.sel = -1
    P.moves++
    sfx(P.order[i] === i || P.order[j] === j ? 'chime' : 'pop')
    if (solved(P.order)) this._finish()
    this._paintPlay()
    return true
  }

  // Every piece home: the time, the best time and (once a day) coins.
  _finish() {
    const P = this.puzzle
    P.end = this.now()
    const sec = Math.max(0.1, Math.round((P.end - P.start) / 100) / 10)
    const k = sizeKey(P.rows, P.cols)
    const data = loadJig()
    const record = !data.best[k] || sec < data.best[k]
    if (record) data.best[k] = sec
    let coins = 0
    const today = dayKey()
    if (data.paid[k] !== today) {
      coins = coinsFor(P.rows, P.cols)
      data.paid[k] = today
      this.s._earn?.(coins, 'minigames')
      this.s._renderHud?.()
    }
    saveJig(data)
    P.result = { sec, coins, record }
    sfx('firework')
    this.s._message?.(t('jigDone', { time: clock(sec), moves: P.moves }), 3)
  }

  update() {
    if (this.screen?.view === 'play' && this.puzzle && !this.puzzle.end) this._paintStatus()
  }

  dispose() {
    if (this.screen) closeScreen(false)
    this.screen = null
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      for (const m of [].concat(o.material)) {
        m.map?.dispose?.()
        m.dispose()
      }
    })
    this.group = null
  }
}

// For tests driving the built game (`camp.jigsaw.lib`).
CampJigsaw.prototype.lib = { JIG_KEY, SIZES, PRESET_COINS, coinsFor, validSize, dayKey, loadJig, shuffleOrder, solved, clock, practicePicture, sizeKey, album: { rememberPhoto, listPhotos, clearPhotos, MAX_PHOTOS } }
