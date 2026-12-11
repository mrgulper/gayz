// Pocket Orrery (Eighteenth idea list #6, 2026-12-11: "item - tiny sun +
// planets circling at true relative speeds; tap a planet for facts"). An
// inventory item (`orrery`, PlayInventory ITEMS `orrery`), never used up:
// Shop Items (ORRERY_COST, Player 1's only) or Crafting.
//
// Held + click: a pop-up (CampScreen.js) with the Sun in the middle and the
// eight planets going round it. Each one's speed is real compared with the
// others (one lap = its real year, PERIODS in Earth days), and they start
// roughly where they really are today (mean longitude from J2000, circles,
// no tilt). The rings are evenly spaced - distances are NOT to scale (the
// note says so). Speed button (or Space) cycles SPEEDS (seconds for one
// Earth year); Today puts them back. Tap a planet for its fact; the first
// read of each pays ORRERY_COINS (`gayz-orrery-v1`, device only). Not
// Stargazing or Rocket to the Moon. Every number past the real periods is a
// guess.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen } from './CampScreen.js'

export const ORRERY_COST = 30
export const ORRERY_KEY = 'gayz-orrery-v1'
export const ORRERY_COINS = 1
export const SIZE = 320
export const SPEEDS = [10, 3, 1, 40] // seconds for one Earth year
export const TAP_R = 18 // px (picture px) round a planet

// period = days for one lap; l0 = mean longitude at J2000 (degrees).
export const PLANETS = [
  { id: 'mercury', period: 87.97, l0: 252.25, r: 3, color: '#b8aca0' },
  { id: 'venus', period: 224.7, l0: 181.98, r: 4.5, color: '#e8c47a' },
  { id: 'earth', period: 365.256, l0: 100.46, r: 4.8, color: '#3a8fe8' },
  { id: 'mars', period: 686.98, l0: 355.45, r: 3.8, color: '#d8582e' },
  { id: 'jupiter', period: 4332.6, l0: 34.4, r: 9, color: '#d8a878' },
  { id: 'saturn', period: 10759.2, l0: 49.94, r: 7.5, color: '#e8d08a', ring: true },
  { id: 'uranus', period: 30688.5, l0: 313.23, r: 6, color: '#8ad8e0' },
  { id: 'neptune', period: 60182, l0: 304.88, r: 6, color: '#4a6ae8' },
]
export const PLANET_BY_ID = new Map(PLANETS.map((p) => [p.id, p]))

const J2000 = Date.UTC(2000, 0, 1, 12)
const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// ------------------------------------------------------------ pure rules

export function daysSinceJ2000(ms = Date.now()) {
  return (ms - J2000) / 86400000
}

// Ring radius (px) of planet i (evenly spaced, not to scale).
export function orbitR(i) {
  return 30 + i * 16.5
}

// Angle (rad, counter-clockwise from the right) of a planet on `day`.
export function angleAt(p, day) {
  const deg = p.l0 + (360 / p.period) * day
  return ((((deg % 360) + 360) % 360) * Math.PI) / 180
}

// Picture position of planet i on `day`.
export function planetPos(i, day) {
  const a = angleAt(PLANETS[i], day)
  const r = orbitR(i)
  return { x: SIZE / 2 + Math.cos(a) * r, y: SIZE / 2 - Math.sin(a) * r }
}

// The planet nearest picture point (x, y) within TAP_R, or null.
export function planetAt(day, x, y) {
  let best = null
  let bestD = TAP_R
  PLANETS.forEach((p, i) => {
    const q = planetPos(i, day)
    const d = Math.hypot(q.x - x, q.y - y)
    if (d < bestD) {
      bestD = d
      best = p
    }
  })
  return best
}

export function newOrrery(now = Date.now()) {
  return { day0: daysSinceJ2000(now), day: daysSinceJ2000(now), speed: 0, sel: null }
}

// Real seconds pass: the planets move.
export function stepOrrery(o, dt) {
  o.day += (365.256 / SPEEDS[o.speed]) * dt
  return o.day
}

export function nextSpeed(o) {
  o.speed = (o.speed + 1) % SPEEDS.length
  return SPEEDS[o.speed]
}

export function toToday(o, now = Date.now()) {
  o.day0 = daysSinceJ2000(now)
  o.day = o.day0
}

// Earth years since "today" (one decimal).
export function yearsPassed(o) {
  return Math.round(((o.day - o.day0) / 365.256) * 10) / 10
}

export function loadRead() {
  const set = new Set()
  try {
    const raw = JSON.parse(localStorage.getItem(ORRERY_KEY) || '[]')
    if (Array.isArray(raw)) for (const id of raw) if (typeof id === 'string' && PLANET_BY_ID.has(id)) set.add(id)
  } catch {
    // Junk: start over.
  }
  return set
}

function saveRead(set) {
  try {
    localStorage.setItem(ORRERY_KEY, JSON.stringify([...set]))
  } catch {
    // Not kept.
  }
}

// ------------------------------------------------------------ the picture

function draw(ctx, G) {
  const o = G.O
  const c = SIZE / 2
  ctx.clearRect(0, 0, SIZE, SIZE)
  // Night sky with a few fixed stars.
  ctx.fillStyle = '#0b0f22'
  ctx.beginPath()
  ctx.arc(c, c, c, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
  for (let i = 0; i < 40; i++) {
    const a = i * 2.399
    const r = 20 + ((i * 37) % 140)
    ctx.fillRect(c + Math.cos(a) * r, c + Math.sin(a) * r, 1, 1)
  }
  // Rings.
  ctx.lineWidth = 1
  PLANETS.forEach((p, i) => {
    ctx.strokeStyle = p.id === o.sel ? 'rgba(255, 220, 120, 0.8)' : 'rgba(180, 190, 230, 0.22)'
    ctx.beginPath()
    ctx.arc(c, c, orbitR(i), 0, Math.PI * 2)
    ctx.stroke()
  })
  // The Sun.
  const g = ctx.createRadialGradient(c, c, 2, c, c, 16)
  g.addColorStop(0, '#fff6c0')
  g.addColorStop(0.5, '#ffc030')
  g.addColorStop(1, 'rgba(255, 140, 0, 0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(c, c, 16, 0, Math.PI * 2)
  ctx.fill()
  // Planets.
  PLANETS.forEach((p, i) => {
    const q = planetPos(i, o.day)
    if (p.id === o.sel) {
      ctx.strokeStyle = '#ffdc78'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(q.x, q.y, p.r + 4, 0, Math.PI * 2)
      ctx.stroke()
    }
    if (p.ring) {
      ctx.strokeStyle = 'rgba(232, 208, 138, 0.85)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.ellipse(q.x, q.y, p.r * 1.8, p.r * 0.6, -0.4, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.fillStyle = p.color
    ctx.beginPath()
    ctx.arc(q.x, q.y, p.r, 0, Math.PI * 2)
    ctx.fill()
  })
  // The brass rim.
  ctx.strokeStyle = '#b8863a'
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.arc(c, c, c - 3, 0, Math.PI * 2)
  ctx.stroke()
}

// ------------------------------------------------------------ the item

export class PocketOrrery {
  constructor(s) {
    this.s = s
    this.last = null
  }

  // Held + click (PlayInventory.useHeld). -> the pop-up's state.
  open() {
    this.last = openOrrery(this.s)
    return this.last
  }
}

export function openOrrery(s) {
  const G = { O: newOrrery(), read: loadRead(), paid: 0 }
  let raf = 0
  let last = 0
  let ctx = null
  let head = null
  let note = null
  let sub = null
  let speedBtn = null
  const yearText = (p) => (p.period < 1000 ? t('orYearDays', { n: Math.round(p.period) }) : t('orYearYears', { n: Math.round((p.period / 365.256) * 10) / 10 }))
  G.say = () => {
    if (!note) return
    const p = G.O.sel && PLANET_BY_ID.get(G.O.sel)
    head.textContent = p ? `${t(`orName_${p.id}`)} · ${yearText(p)}` : t('orTitle')
    note.textContent = p ? t(`orF_${p.id}`) : t('orIntro')
    const count = t('orCount', { n: G.read.size, total: PLANETS.length })
    sub.textContent = `${t('orYears', { n: yearsPassed(G.O) })} · ${G.paid ? `${t('orPaid', { n: G.paid })} · ` : ''}${count}`
    speedBtn.textContent = t('orSpeed', { n: SPEEDS[G.O.speed] })
  }
  G.pick = (id) => {
    if (!PLANET_BY_ID.has(id)) return false
    G.O.sel = id
    G.paid = 0
    if (!G.read.has(id)) {
      G.read.add(id)
      saveRead(G.read)
      if (s?.active) {
        s._earn?.(ORRERY_COINS)
        s._renderHud?.()
        G.paid = ORRERY_COINS
      }
    }
    sfx('pebbleTick')
    G.say()
    return true
  }
  G.speed = () => {
    nextSpeed(G.O)
    G.say()
    return SPEEDS[G.O.speed]
  }
  G.today = () => {
    toToday(G.O)
    G.say()
  }
  G.step = (dt) => stepOrrery(G.O, dt)
  G.draw = () => ctx && draw(ctx, G)
  const onKey = (e, down) => {
    if (!down || e.repeat) return
    if (e.code === 'Space' || e.code === 'Enter') G.speed()
  }
  G.state = openScreen(s, {
    title: t('orTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = SIZE
      cv.height = SIZE
      cv.className = 'orrery-canvas'
      ctx = cv.getContext('2d')
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        const r = cv.getBoundingClientRect()
        const x = ((e.clientX - r.left) / (r.width || 1)) * SIZE
        const y = ((e.clientY - r.top) / (r.height || 1)) * SIZE
        const p = planetAt(G.O.day, x, y)
        if (p) G.pick(p.id)
      })
      head = document.createElement('b')
      head.className = 'orrery-head'
      note = document.createElement('p')
      note.className = 'camp-screen-note orrery-note'
      sub = document.createElement('p')
      sub.className = 'camp-screen-note orrery-sub'
      const row = document.createElement('div')
      row.className = 'orrery-row'
      speedBtn = document.createElement('button')
      speedBtn.type = 'button'
      speedBtn.className = 'camp-screen-btn'
      speedBtn.addEventListener('click', () => G.speed())
      const today = document.createElement('button')
      today.type = 'button'
      today.className = 'camp-screen-btn'
      today.textContent = t('orToday')
      today.addEventListener('click', () => G.today())
      row.append(speedBtn, today)
      const scale = document.createElement('p')
      scale.className = 'camp-screen-note orrery-scale'
      scale.textContent = t('orScale')
      body.append(cv, head, note, sub, row, scale)
      G.say()
      let tick = 0
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        G.draw()
        // The "years passed" line, a few times a second.
        tick += dt
        if (tick > 0.25) {
          tick = 0
          G.say()
        }
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests (`s.orrery.lib`).
PocketOrrery.prototype.lib = { ORRERY_COST, ORRERY_KEY, ORRERY_COINS, SIZE, SPEEDS, TAP_R, PLANETS, daysSinceJ2000, orbitR, angleAt, planetPos, planetAt, newOrrery, stepOrrery, nextSpeed, toToday, yearsPassed, loadRead }
