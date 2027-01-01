// The camp's December Door Calendar (2026-11-29, ten-ideas batch 1: "24
// doors at camp, Dec 1-24, one gift each"). Owned by BuildCamp
// (`camp.calendar`), only in Play.
//
// Gaymi's answers: a mix of gifts - coins most days, some potions and
// candy, a winter cosmetic (the Reindeer Antlers hat) behind door 24.
// Missed doors stay openable until Dec 31.
//
// - A wooden board with 24 numbered doors against a camp wall (open ground
//   when the walls are full). It shows up from TEASE_FROM in November
//   ("Opens Dec 1") to Dec 31, and is gone the rest of the year.
// - Use it: a screen with the 24 doors. Door N opens from Dec N (the
//   player's own local date) until Dec 31; each opens once a year.
// - Opened doors are kept in CAL_KEY as { "2026": { "1": true, ... } }.
//   It starts with `gayz-`, so Cloud Save carries it, and true-wins merging
//   joins doors opened on two devices. Untrusted when read back.
// - Coins go to the shop save (like the Lucky Wheel); potions and candy to
//   the bag; the hat to game.shopCosmetics (Cosmetics.js need.shop
//   'calendar'). Already have the hat (a second December): coins instead.
// - Each player has their own board; nothing goes online. Never a light.
//   Gift sizes are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel } from './CampTrophies.js'
import { openScreen, closeScreen } from './CampScreen.js'
import { saveShopProgress } from './Game.js'
import { ownsShopCosmetic } from './Cosmetics.js'
import { glueStill } from './GlueStill.js'

export const CAL_KEY = 'gayz-door-calendar'
export const DOORS = 24
export const TEASE_FROM = 24 // Nov 24: the board is up, doors still shut
export const HAT = 'reindeerAntlers'
export const HAT_AGAIN_COINS = 1000 // door 24 when the hat's already yours
const POTIONS = ['potionSpeed', 'potionInvis', 'potionGiant', 'potionTiny']
const WIDE = 4
const USE_R = 3.5
// Door N's gift (index N - 1).
export const GIFTS = [
  { id: 'coins', n: 100 }, { id: 'coins', n: 150 }, { id: 'candy', n: 5 }, { id: 'coins', n: 200 },
  { id: 'potion' }, { id: 'coins', n: 150 }, { id: 'coins', n: 250 }, { id: 'candy', n: 5 },
  { id: 'coins', n: 200 }, { id: 'potion' }, { id: 'coins', n: 300 }, { id: 'coins', n: 250 },
  { id: 'candy', n: 8 }, { id: 'coins', n: 300 }, { id: 'potion' }, { id: 'coins', n: 350 },
  { id: 'coins', n: 300 }, { id: 'candy', n: 8 }, { id: 'coins', n: 400 }, { id: 'potion' },
  { id: 'coins', n: 400 }, { id: 'coins', n: 500 }, { id: 'coins', n: 750 }, { id: 'hat' },
]

// Where the calendar stands on a date (the player's local time):
// 'off' (not shown), 'tease' (late November) or 'open' (December).
// today: the day of December (0 outside it).
export function calendarDay(date = new Date()) {
  const m = date.getMonth()
  const d = date.getDate()
  if (m === 11) return { phase: 'open', year: date.getFullYear(), today: d }
  if (m === 10 && d >= TEASE_FROM) return { phase: 'tease', year: date.getFullYear(), today: 0 }
  return { phase: 'off', year: date.getFullYear(), today: 0 }
}

// Can door n be opened on that day? (Missed ones stay open to Dec 31.)
export const canOpen = (n, today) => Number.isInteger(n) && n >= 1 && n <= DOORS && today >= n

// The doors opened in `year` -> a Set of numbers. Only whole 1-24 keys
// set to true count.
export function loadOpened(year) {
  try {
    const all = JSON.parse(localStorage.getItem(CAL_KEY) || '{}')
    const y = all && typeof all === 'object' && !Array.isArray(all) ? all[String(year)] : null
    const out = new Set()
    if (!y || typeof y !== 'object' || Array.isArray(y)) return out
    for (const [k, v] of Object.entries(y)) {
      const n = Number(k)
      if (v === true && Number.isInteger(n) && n >= 1 && n <= DOORS && String(n) === k) out.add(n)
    }
    return out
  } catch {
    return new Set()
  }
}

function saveOpened(year, set) {
  try {
    let all = {}
    try {
      const raw = JSON.parse(localStorage.getItem(CAL_KEY) || '{}')
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) all = raw
    } catch { /* a broken value is replaced */ }
    // Only this year's doors are kept (last year's are done with).
    const y = {}
    for (const n of [...set].sort((a, b) => a - b)) y[String(n)] = true
    localStorage.setItem(CAL_KEY, JSON.stringify({ [String(year)]: { ...(all[String(year)] || {}), ...y } }))
  } catch { /* storage full or blocked */ }
}

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export class CampCalendar {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.screen = null
    // The clock (tests swap it for a fixed date).
    this.now = () => new Date()
    this._tick = 0
    this._painted = ''
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  day() {
    return calendarDay(this.now())
  }

  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    if (this.day().phase === 'off') return
    this.spot = findCampSpot(this.camp, WIDE, 1, avoid)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const wood = new THREE.MeshLambertMaterial({ color: 0x6b4321 })
    const box = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return m
    }
    // Two posts, the board between them, snow along the top.
    box(0.25, 3.6, 0.25, wood, -1.85, 1.8, 0.3)
    box(0.25, 3.6, 0.25, wood, 1.85, 1.8, 0.3)
    box(3.6, 2.5, 0.16, wood, 0, 2.05, 0.3)
    box(3.7, 0.18, 0.4, new THREE.MeshLambertMaterial({ color: 0xffffff }), 0, 3.38, 0.3)
    this._tex = new THREE.CanvasTexture(document.createElement('canvas'))
    this._tex.colorSpace = THREE.SRGBColorSpace
    const face = new THREE.Mesh(new THREE.PlaneGeometry(3.4 * B, 2.3 * B), new THREE.MeshLambertMaterial({ map: this._tex }))
    face.position.set(0, 2.05 * B, 0.39 * B)
    g.add(face)
    const sign = makeLabel(t('calSign'), 512, 44, '#9fd0ff')
    sign.scale.set(3 * B, 0.5 * B, 1)
    sign.position.set(0, 3.9 * B, 0.3 * B)
    g.add(sign)
    g.position.set(this.spot.x * B, 0, this.spot.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    glueStill(this, g)
    this._paint()
  }

  // The board's middle, in blocks.
  _mid() {
    const sp = this.spot
    return { x: sp.x + Math.sin(sp.rot) * 0.4, z: sp.z + Math.cos(sp.rot) * 0.4 }
  }

  near() {
    if (!this.group) return false
    const p = this.camp.bm.tryMode.pos
    const m = this._mid()
    const dx = m.x - p.x
    const dz = m.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > USE_R) return false
    if (d < 0.6) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  // How many doors can be opened right now (worked out in _paint, so the
  // prompt never reads storage every frame).
  ready() {
    return this._ready || 0
  }

  prompt() {
    const n = this.ready()
    return n ? t('calPromptReady', { n }) : t('calPrompt')
  }

  // The Use key (BuildCamp.use). -> true if it was the calendar.
  use() {
    if (!this.near()) return false
    this.open()
    return true
  }

  // --- The screen ---

  open() {
    const st = {}
    this.screen = st
    const { phase, year, today } = this.day()
    const opened = loadOpened(year)
    openScreen(this.s, {
      title: t('calTitle'),
      wide: true,
      onClose: () => { if (this.screen === st) this.screen = null },
      build: (body) => {
        const note = document.createElement('p')
        note.className = 'camp-screen-note cal-note'
        note.textContent = t(phase === 'open' ? 'calNote' : 'calNoteTease')
        body.appendChild(note)
        const grid = document.createElement('div')
        grid.className = 'cal-grid'
        for (let n = 1; n <= DOORS; n++) {
          const b = document.createElement('button')
          b.type = 'button'
          b.dataset.door = String(n)
          const isOpen = opened.has(n)
          const can = phase === 'open' && canOpen(n, today)
          b.className = `cal-door${isOpen ? ' opened' : can ? ' ready' : ' locked'}${n === today ? ' today' : ''}`
          const num = document.createElement('b')
          num.className = 'cal-num'
          num.textContent = String(n)
          const what = document.createElement('span')
          what.className = 'cal-what'
          what.textContent = isOpen ? this._giftName(n) : can ? t('calOpenMe') : t('calLocked')
          b.append(num, what)
          if (isOpen) b.title = this._giftName(n)
          else if (!can) b.title = t('calLockedDay', { n })
          b.disabled = isOpen || !can
          b.addEventListener('click', () => {
            if (this.openDoor(n)) this.open()
          })
          grid.appendChild(b)
        }
        body.appendChild(grid)
        const foot = document.createElement('p')
        foot.className = 'camp-screen-note'
        foot.textContent = t('calFoot', { n: opened.size, max: DOORS })
        body.appendChild(foot)
      },
    })
  }

  _giftName(n) {
    const g = GIFTS[n - 1]
    if (g.id === 'coins') return t('calGiftCoins', { n: g.n })
    if (g.id === 'candy') return t('calGiftCandy', { n: g.n })
    if (g.id === 'potion') return t('calGiftPotion')
    return t('calGiftHat')
  }

  // Opens door n and hands over its gift. -> true if it opened.
  openDoor(n) {
    const { phase, year, today } = this.day()
    if (phase !== 'open' || !canOpen(n, today)) return false
    const opened = loadOpened(year)
    if (opened.has(n)) return false
    opened.add(n)
    saveOpened(year, opened)
    this._give(GIFTS[n - 1])
    this._paint()
    return true
  }

  _coins(n) {
    const game = this.s.bm.game
    if (!game) return
    game.coins = (game.coins || 0) + n
    game._playStats?.countCoins?.('bankIn', 'wins', n)
    saveShopProgress(game)
    game._renderCurrencyBar?.()
  }

  _give(g) {
    const s = this.s
    let text
    if (g.id === 'coins') {
      this._coins(g.n)
      text = t('calWonCoins', { n: g.n })
    } else if (g.id === 'potion') {
      s.inv?.add({ kind: 'item', id: POTIONS[Math.floor(Math.random() * POTIONS.length)], n: 1 })
      text = t('calWonPotion')
    } else if (g.id === 'candy') {
      s.inv?.add({ kind: 'item', id: 'candy', n: g.n })
      text = t('calWonCandy', { n: g.n })
    } else if (ownsShopCosmetic(HAT)) {
      this._coins(HAT_AGAIN_COINS)
      text = t('calWonCoins', { n: HAT_AGAIN_COINS })
    } else {
      const game = s.bm.game
      if (game) {
        if (!game.shopCosmetics || typeof game.shopCosmetics !== 'object') game.shopCosmetics = {}
        game.shopCosmetics[HAT] = 1
        saveShopProgress(game)
      }
      text = t('calWonHat')
    }
    s._renderHud?.()
    s._message?.(text, 4)
    sfx(g.id === 'hat' ? 'firework' : 'chime')
  }

  // The board's picture: 6 x 4 doors, opened ones swung open with their
  // gift showing. Redrawn only when something changed.
  _paint() {
    if (!this.group) return
    const { phase, year, today } = this.day()
    const opened = loadOpened(year)
    let ready = 0
    if (phase === 'open') for (let i = 1; i <= DOORS; i++) if (canOpen(i, today) && !opened.has(i)) ready++
    this._ready = ready
    const key = `${phase}|${today}|${[...opened].join(',')}`
    if (key === this._painted) return
    this._painted = key
    const c = document.createElement('canvas')
    c.width = 768
    c.height = 520
    const g = c.getContext('2d')
    g.fillStyle = '#1f4a2e'
    g.fillRect(0, 0, c.width, c.height)
    // A few snowflakes in the gaps.
    g.fillStyle = 'rgba(255, 255, 255, 0.35)'
    for (let i = 0; i < 60; i++) g.fillRect((i * 137) % 768, (i * 89) % 520, 4, 4)
    const cols = 6
    const cw = 120
    const ch = 118
    const ox = (768 - cols * cw) / 2
    const oy = (520 - 4 * ch) / 2
    for (let n = 1; n <= DOORS; n++) {
      const x = ox + ((n - 1) % cols) * cw + 8
      const y = oy + Math.floor((n - 1) / cols) * ch + 8
      const w = cw - 16
      const h = ch - 16
      if (opened.has(n)) {
        g.fillStyle = '#120c06'
        g.fillRect(x, y, w, h)
        drawGift(g, GIFTS[n - 1].id, x + w / 2, y + h / 2)
        // The door, swung open to the left.
        g.fillStyle = '#a8402e'
        g.fillRect(x - 6, y, 14, h)
      } else {
        const can = phase === 'open' && canOpen(n, today)
        g.fillStyle = n % 2 ? '#c8352a' : '#d8a82a'
        g.fillRect(x, y, w, h)
        g.strokeStyle = can ? '#ffffff' : 'rgba(0, 0, 0, 0.45)'
        g.lineWidth = can ? 6 : 3
        g.strokeRect(x, y, w, h)
        g.fillStyle = '#ffffff'
        g.strokeStyle = 'rgba(0, 0, 0, 0.75)'
        g.lineWidth = 6
        g.font = 'bold 54px sans-serif'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.strokeText(String(n), x + w / 2, y + h / 2)
        g.fillText(String(n), x + w / 2, y + h / 2)
        // A little knob.
        g.fillStyle = '#f2e27a'
        g.fillRect(x + w - 16, y + h / 2 - 4, 8, 8)
      }
    }
    this._tex.image = c
    this._tex.needsUpdate = true
  }

  update(dt) {
    // Once a few seconds: a new day (midnight) lights up a new door.
    this._tick -= dt
    if (this._tick > 0) return
    this._tick = 5
    this._paint()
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
    this._tex = null
  }
}

// A gift's little picture on the board (behind an opened door), drawn
// around (cx, cy), about 60 px across.
function drawGift(g, id, cx, cy) {
  g.save()
  g.lineJoin = 'round'
  if (id === 'coins') {
    g.fillStyle = '#d4a52c'
    g.beginPath()
    g.arc(cx, cy, 24, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#f2c94c'
    g.beginPath()
    g.arc(cx, cy, 17, 0, Math.PI * 2)
    g.fill()
  } else if (id === 'candy') {
    // A wrapped sweet: two twists and a round middle.
    g.fillStyle = '#ff6fb5'
    g.beginPath()
    g.moveTo(cx - 14, cy)
    g.lineTo(cx - 30, cy - 14)
    g.lineTo(cx - 30, cy + 14)
    g.closePath()
    g.moveTo(cx + 14, cy)
    g.lineTo(cx + 30, cy - 14)
    g.lineTo(cx + 30, cy + 14)
    g.closePath()
    g.fill()
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.arc(cx, cy, 16, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#ff4060'
    g.fillRect(cx - 4, cy - 16, 8, 32)
  } else if (id === 'potion') {
    g.fillStyle = '#c8d0d8'
    g.fillRect(cx - 6, cy - 28, 12, 14)
    g.fillStyle = '#6b4321'
    g.fillRect(cx - 7, cy - 32, 14, 6)
    g.fillStyle = '#6fe05a'
    g.beginPath()
    g.arc(cx, cy + 6, 20, 0, Math.PI * 2)
    g.fill()
  } else {
    // Antlers: two branching brown lines.
    g.strokeStyle = '#a8743c'
    g.lineWidth = 7
    g.lineCap = 'round'
    g.beginPath()
    for (const k of [-1, 1]) {
      g.moveTo(cx + k * 6, cy + 24)
      g.lineTo(cx + k * 14, cy - 4)
      g.lineTo(cx + k * 28, cy - 24)
      g.moveTo(cx + k * 14, cy - 4)
      g.lineTo(cx + k * 4, cy - 22)
    }
    g.stroke()
  }
  g.restore()
}

// The calendar's rules, for tests driving the built game (`camp.calendar.lib`).
CampCalendar.prototype.lib = { CAL_KEY, DOORS, GIFTS, HAT, HAT_AGAIN_COINS, calendarDay, canOpen, loadOpened }
