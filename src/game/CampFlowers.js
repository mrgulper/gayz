// Flower Show (2026-12-03, the fourth 2026-12-03 idea list, #6: "weekly
// camp garden contest"). Owned by BuildCamp (`camp.flowers`), only in
// Play. Each player's own; nothing goes online. Never a light.
//
// - A wooden planter with three pots, on one free block at camp (the camp
//   is full, so like the Arm Wrestling table: a roomy spot if one's left,
//   else any free block, then a closer one). The flowers on it show how
//   far yours have grown, and droop when they're thirsty.
// - Use it: a pop-up (CampScreen.js). Tap a pot, pick a seed (FLOWERS) to
//   plant it. Flowers grow in real time - also while you're away or the
//   game is closed - but only while watered: one watering lasts WATER_S.
//   Seed -> sprout -> bud -> bloom takes FULL watered seconds.
// - The show is weekly (Monday to Sunday, this device's own week). Each
//   week has a Star Flower (from the week, the same for everyone). Enter
//   once a week: your garden's score (bloom size, + Star Flowers, + watered
//   now, + different kinds) against five bot gardeners whose scores come
//   from the week too. 1st / 2nd / 3rd win a ribbon and coins (PRIZES, run
//   coins, 'minigames'); anything else pays a small thank-you.
// - Dig Up (tap twice) empties a pot to plant something else.
// - Saved on this device in FLOWER_KEY { pots, week, score, rank,
//   ribbons, shows }. Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const FLOWER_KEY = 'gayz-flowershow-v1'
export const FLOWERS = [
  { id: 'daisy', color: '#ffffff', mid: '#ffd23f' },
  { id: 'rose', color: '#d8283a', mid: '#8a1020' },
  { id: 'tulip', color: '#ff8fc8', mid: '#d0508a' },
  { id: 'sunflower', color: '#ffc21f', mid: '#6b4321' },
  { id: 'bluebell', color: '#5a8af0', mid: '#2a4aa8' },
  { id: 'ghost', color: '#b8ffd0', mid: '#5bbf4a' },
]
export const POTS = 3
export const STAGE_S = 20 * 60 // watered seconds per stage
export const FULL = 3 * STAGE_S // seed -> sprout -> bud -> bloom
export const WATER_S = 30 * 60 // one watering lasts this long
export const BLOOM_PTS = 60 // a full bloom
export const STAR_PTS = 15 // the week's Star Flower
export const WET_PTS = 10 // watered right now
export const KIND_PTS = 10 // each kind past the first
// Coins for 1st, 2nd, 3rd, then everyone else.
export const PRIZES = [300, 150, 75, 25]
// Five bot gardeners, easy -> hard; scores somewhere in [lo, hi] each week.
export const BOTS = [
  { id: 'moss', lo: 60, hi: 110 },
  { id: 'pete', lo: 100, hi: 160 },
  { id: 'rosa', lo: 140, hi: 200 },
  { id: 'brady', lo: 170, hi: 230 },
  { id: 'thorn', lo: 190, hi: 240 },
]
const DIG_SURE_S = 3

const W = 300
const H = 180
const USE_R = 2.6
const REFRESH_S = 3

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// The Monday this week started on, on this device's own clock.
export function weekOf(now = Date.now()) {
  const d = new Date(now)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

function hash(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

// The week's Star Flower (index into FLOWERS).
export function starOf(week) {
  return hash(`star${week}`) % FLOWERS.length
}

// The bots' scores this week, in BOTS order.
export function botScores(week) {
  const r = rng(hash(`bots${week}`))
  return BOTS.map((b) => Math.round(b.lo + r() * (b.hi - b.lo)))
}

// Grow a pot up to `now`: only the watered part of the time counts.
export function settle(pot, now) {
  if (!pot) return pot
  const from = Math.min(pot.at, now)
  const wetTill = pot.w + WATER_S * 1000
  const grew = Math.max(0, Math.min(now, wetTill) - from) / 1000
  pot.g = Math.min(FULL, pot.g + grew)
  pot.at = now
  return pot
}

export function stageOf(pot) {
  return pot ? Math.min(3, Math.floor(pot.g / STAGE_S)) : -1
}

export function thirsty(pot, now) {
  return !!pot && now >= pot.w + WATER_S * 1000
}

// Watering left, 0..1.
export function wetLeft(pot, now) {
  if (!pot) return 0
  return Math.max(0, Math.min(1, (pot.w + WATER_S * 1000 - now) / (WATER_S * 1000)))
}

// Your garden's score now. -> { total, bloom, star, wet, kinds }
export function scoreGarden(pots, week, now) {
  const star = starOf(week)
  const out = { total: 0, bloom: 0, star: 0, wet: 0, kinds: 0 }
  const seen = new Set()
  for (const p of pots) {
    if (!p) continue
    seen.add(p.f)
    out.bloom += Math.round((BLOOM_PTS * p.g) / FULL)
    if (p.f === star) out.star += STAR_PTS
    if (!thirsty(p, now)) out.wet += WET_PTS
  }
  out.kinds = Math.max(0, seen.size - 1) * KIND_PTS
  out.total = out.bloom + out.star + out.wet + out.kinds
  return out
}

// Your place (1 = first) with `score` among the bots; ties go to you.
export function rankOf(score, week) {
  return 1 + botScores(week).filter((b) => b > score).length
}

export function loadFlowers(now = Date.now()) {
  const out = { pots: [null, null, null], week: '', score: -1, rank: 0, ribbons: [0, 0, 0], shows: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(FLOWER_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    if (Array.isArray(v.pots)) {
      for (let i = 0; i < POTS; i++) {
        const p = v.pots[i]
        if (!p || typeof p !== 'object') continue
        const f = Math.floor(Number(p.f))
        if (!(f >= 0 && f < FLOWERS.length)) continue
        out.pots[i] = { f, g: n(p.g, FULL), w: Math.min(n(p.w, 1e14), now), at: Math.min(n(p.at, 1e14), now) }
      }
    }
    out.week = typeof v.week === 'string' ? v.week.slice(0, 12) : ''
    out.score = out.week ? n(v.score, 1000) : -1
    out.rank = n(v.rank, BOTS.length + 1)
    out.ribbons = [0, 1, 2].map((i) => n(Array.isArray(v.ribbons) ? v.ribbons[i] : 0, 1e6))
    out.shows = n(v.shows, 1e6)
  } catch { /* broken = fresh */ }
  for (const p of out.pots) settle(p, now)
  return out
}

function saveFlowers(v) {
  try { localStorage.setItem(FLOWER_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

export class CampFlowers {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.plants = []
    this._t = 0
    this._refresh = 0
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
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4))
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const box = (w, h, d, color, x, y, z, parent = g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), new THREE.MeshLambertMaterial({ color }))
      m.position.set(x * B, y * B, z * B)
      parent.add(m)
      return m
    }
    // A long wooden planter full of soil, on short legs.
    box(0.94, 0.3, 0.4, 0x8a5a2b, 0, 0.35, 0)
    box(0.88, 0.04, 0.34, 0x4a3018, 0, 0.5, 0)
    for (const x of [-0.4, 0.4]) box(0.08, 0.2, 0.3, 0x6b4321, x, 0.1, 0)
    // Three plants: a stem and a flower head each, sized in refresh().
    this.plants = []
    for (let i = 0; i < POTS; i++) {
      const p = new THREE.Group()
      p.position.set((i - 1) * 0.3 * B, 0.52 * B, 0)
      const stem = box(0.04, 1, 0.04, 0x4f9a3a, 0, 0.5, 0, p)
      const head = box(0.16, 0.08, 0.16, 0xffffff, 0, 1, 0, p)
      const mid = box(0.07, 0.04, 0.07, 0xffd23f, 0, 1.05, 0, p)
      g.add(p)
      this.plants.push({ p, stem, head, mid })
    }
    const sign = makeLabel(t('flSign'), 384, 44, '#ffb8e0')
    sign.scale.set(1.4 * B, 0.3 * B, 1)
    sign.position.set(0, 1.6 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    this.refresh()
  }

  // Size the three plants from the save (empty pots show nothing).
  refresh(now = Date.now()) {
    if (!this.group) return
    const v = loadFlowers(now)
    const B = this.B
    v.pots.forEach((pot, i) => {
      const pl = this.plants[i]
      if (!pl) return
      pl.p.visible = !!pot
      if (!pot) return
      const k = Math.min(1, pot.g / FULL)
      const h = 0.08 + 0.42 * k // stem height in blocks
      pl.stem.scale.y = h
      pl.stem.position.y = (h / 2) * B
      const f = FLOWERS[pot.f]
      const open = stageOf(pot) >= 3 ? 1 : stageOf(pot) === 2 ? 0.55 : 0.3
      pl.head.scale.set(open, 1, open)
      pl.head.position.y = h * B
      pl.head.material.color.set(stageOf(pot) >= 2 ? f.color : '#6fbf4a')
      pl.mid.visible = stageOf(pot) >= 3
      pl.mid.position.y = (h + 0.05) * B
      pl.mid.material.color.set(f.mid)
      pl.droop = thirsty(pot, now) ? 0.5 : 0
    })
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
    const r = loadFlowers().ribbons
    return t('flPrompt', { n: r[0] + r[1] + r[2] })
  }

  // The Use key (BuildCamp.use). -> true if it was the flower planter.
  use() {
    if (!this.near()) return false
    this.last = openFlowerShow(this.s, () => this.refresh())
    return true
  }

  // The flowers sway (and hang their heads when thirsty); the save is
  // read again every few seconds so they grow while you watch.
  update(dt) {
    if (!this.group) return
    this._t += dt || 0
    this._refresh += dt || 0
    if (this._refresh > REFRESH_S) {
      this._refresh = 0
      this.refresh()
    }
    this.plants.forEach((pl, i) => {
      pl.p.rotation.z = (pl.droop || 0) + Math.sin(this._t * 1.4 + i * 2) * 0.06
    })
  }

  dispose() {
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      o.material.map?.dispose?.()
      o.material.dispose()
    })
    this.group = null
    this.plants = []
    this.spot = null
  }
}

// ---------------------------------------------------------------- the pop-up

function drawGarden(ctx, G) {
  const now = G.clock()
  const v = G.v
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = '#20301c'
  ctx.fillRect(0, 0, W, H)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  // The Star Flower banner.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.fillStyle = '#ffd23f'
  ctx.fillText(t('flStar', { f: t(`flF_${FLOWERS[starOf(G.week)].id}`) }), W / 2, 14)
  const pw = 80
  for (let i = 0; i < POTS; i++) {
    const cx = 50 + i * 100
    const pot = v.pots[i]
    // The pot (picked one has a gold edge).
    ctx.fillStyle = '#b5652e'
    ctx.beginPath()
    ctx.moveTo(cx - pw / 2 + 6, 126)
    ctx.lineTo(cx + pw / 2 - 6, 126)
    ctx.lineTo(cx + pw / 2 - 14, 160)
    ctx.lineTo(cx - pw / 2 + 14, 160)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#4a3018'
    ctx.fillRect(cx - pw / 2 + 8, 122, pw - 16, 6)
    if (i === G.pick) {
      ctx.strokeStyle = '#ffd23f'
      ctx.lineWidth = 3
      ctx.strokeRect(cx - pw / 2, 28, pw, 140)
    }
    if (!pot) {
      ctx.font = '12px system-ui, sans-serif'
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
      ctx.fillText(t('flEmpty'), cx, 100)
      continue
    }
    const f = FLOWERS[pot.f]
    const st = stageOf(pot)
    const k = Math.min(1, pot.g / FULL)
    const top = 122 - (12 + 66 * k)
    const lean = thirsty(pot, now) ? 14 : 0
    ctx.strokeStyle = '#4f9a3a'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(cx, 122)
    ctx.quadraticCurveTo(cx, top + 10, cx + lean, top)
    ctx.stroke()
    const hx = cx + lean
    if (st >= 3) {
      ctx.fillStyle = f.color
      for (let a = 0; a < 6; a++) {
        ctx.beginPath()
        ctx.arc(hx + Math.cos((a * Math.PI) / 3) * 10, top + Math.sin((a * Math.PI) / 3) * 10, 8, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = f.mid
      ctx.beginPath()
      ctx.arc(hx, top, 7, 0, Math.PI * 2)
      ctx.fill()
    } else if (st === 2) {
      ctx.fillStyle = f.color
      ctx.beginPath()
      ctx.ellipse(hx, top, 6, 9, 0, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.fillStyle = '#6fbf4a'
      ctx.beginPath()
      ctx.ellipse(hx - 6, top + 4, 7, 3, -0.5, 0, Math.PI * 2)
      ctx.ellipse(hx + 6, top + 4, 7, 3, 0.5, 0, Math.PI * 2)
      ctx.fill()
    }
    // Name + stage under the pot, the water bar inside it.
    ctx.font = '11px system-ui, sans-serif'
    ctx.fillStyle = '#fff'
    ctx.fillText(`${t(`flF_${f.id}`)} · ${t(`flStage${st}`)}`, cx, 172)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
    ctx.fillRect(cx - 24, 138, 48, 6)
    ctx.fillStyle = thirsty(pot, now) ? '#ff6b6b' : '#6ab8ff'
    ctx.fillRect(cx - 24, 138, 48 * Math.max(0.04, wetLeft(pot, now)), 6)
  }
}

export function openFlowerShow(s, onChange = null) {
  const G = {
    clock: () => Date.now(),
    pick: 0,
    dig: -1, // when Dig Up was first tapped (G.t), -1 = not
    t: 0,
    paid: 0,
  }
  G.week = weekOf(G.clock())
  G.v = loadFlowers(G.clock())
  let raf = 0
  let last = 0
  let note = null
  let seeds = null
  let waterBtn = null
  let digBtn = null
  let enterBtn = null
  let board = null
  const save = () => {
    saveFlowers(G.v)
    onChange?.()
  }
  const say = (line) => {
    G.lastLine = line
    if (note) note.textContent = line
  }
  // Bring growth up to now (and the week, if it ticked over).
  G.sync = () => {
    const now = G.clock()
    G.week = weekOf(now)
    for (const p of G.v.pots) settle(p, now)
    return now
  }
  G.entered = () => G.v.week === G.week && G.v.score >= 0
  const show = () => {
    if (!note) return
    const now = G.clock()
    const pot = G.v.pots[G.pick]
    seeds.querySelectorAll('button').forEach((b) => { b.disabled = !!pot })
    waterBtn.disabled = !G.v.pots.some(Boolean)
    digBtn.disabled = !pot
    digBtn.textContent = G.dig >= 0 ? t('flDigSure') : t('flDig')
    enterBtn.disabled = G.entered() || !G.v.pots.some(Boolean)
    enterBtn.textContent = G.entered() ? t('flEnteredBtn') : t('flEnter')
    // The week's board: always six rows (the bots and you).
    const you = G.entered() ? G.v.score : scoreGarden(G.v.pots, G.week, now).total
    const rows = BOTS.map((b, i) => ({ name: t(`flBot_${b.id}`), score: botScores(G.week)[i], me: false }))
    rows.push({ name: G.entered() ? t('flYou') : t('flYouNow'), score: you, me: true })
    rows.sort((a, b) => b.score - a.score || (a.me ? -1 : b.me ? 1 : 0))
    board.replaceChildren(...rows.map((r, i) => {
      const li = document.createElement('li')
      if (r.me) li.className = 'me'
      const a = document.createElement('span')
      a.textContent = `${i + 1}. ${r.name}`
      const b = document.createElement('b')
      b.textContent = String(r.score)
      li.append(a, b)
      return li
    }))
  }
  G.select = (i) => {
    if (!(i >= 0 && i < POTS)) return
    G.pick = i
    G.dig = -1
    const pot = G.v.pots[i]
    if (!pot) say(t('flPickSeed'))
    else say(t('flPotLine', { f: t(`flF_${FLOWERS[pot.f].id}`), s: t(`flStage${stageOf(pot)}`), p: Math.round((100 * pot.g) / FULL) }))
    show()
  }
  // Plant flower f in the picked pot (watered, so it starts growing).
  G.plant = (f) => {
    if (!(f >= 0 && f < FLOWERS.length) || G.v.pots[G.pick]) return false
    const now = G.sync()
    G.v.pots[G.pick] = { f, g: 0, w: now, at: now }
    save()
    sfx('pop')
    say(t('flPlanted', { f: t(`flF_${FLOWERS[f].id}`) }))
    show()
    return true
  }
  G.water = () => {
    if (!G.v.pots.some(Boolean)) return false
    const now = G.sync()
    for (const p of G.v.pots) if (p) p.w = now
    save()
    sfx('squirt')
    say(t('flWatered'))
    show()
    return true
  }
  // Dig Up: the first tap asks, a second within DIG_SURE_S empties the pot.
  G.digUp = () => {
    if (!G.v.pots[G.pick]) return false
    if (G.dig < 0 || G.t - G.dig > DIG_SURE_S) {
      G.dig = G.t
      say(t('flDigAsk'))
      show()
      return false
    }
    G.sync()
    G.v.pots[G.pick] = null
    G.dig = -1
    save()
    sfx('crumble')
    say(t('flDug'))
    show()
    return true
  }
  // Enter this week's show. -> your place, or 0 if you can't.
  G.enter = () => {
    const now = G.sync()
    if (G.entered() || !G.v.pots.some(Boolean)) return 0
    const score = scoreGarden(G.v.pots, G.week, now).total
    const rank = rankOf(score, G.week)
    const coins = PRIZES[Math.min(rank, PRIZES.length) - 1]
    G.v.week = G.week
    G.v.score = score
    G.v.rank = rank
    G.v.shows += 1
    if (rank <= 3) G.v.ribbons[rank - 1] += 1
    save()
    s._earn?.(coins, 'minigames')
    G.paid += coins
    s._renderHud?.()
    sfx(rank === 1 ? 'firework' : rank <= 3 ? 'chime' : 'pop')
    say(rank <= 3 ? t(`flWin${rank}`, { n: score, c: coins }) : t('flWinNone', { n: score, r: rank, c: coins }))
    show()
    return rank
  }
  G.state = openScreen(s, {
    title: t('flTitle'),
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas fl-canvas'
      const ctx = cv.getContext('2d')
      // Tap a pot to pick it (mouse or finger).
      cv.addEventListener('pointerdown', (e) => {
        const r = cv.getBoundingClientRect()
        const x = ((e.clientX - r.left) / Math.max(1, r.width)) * W
        G.select(Math.max(0, Math.min(POTS - 1, Math.floor(x / 100))))
        e.preventDefault()
      })
      seeds = document.createElement('div')
      seeds.className = 'saf-tabs fl-seeds'
      FLOWERS.forEach((f, i) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.style.setProperty('--saf-rarity', f.color)
        b.textContent = t(`flF_${f.id}`)
        b.addEventListener('click', () => G.plant(i))
        seeds.appendChild(b)
      })
      const row = document.createElement('div')
      row.className = 'fl-row'
      const mk = (fn) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'camp-screen-btn'
        b.addEventListener('click', fn)
        row.appendChild(b)
        return b
      }
      waterBtn = mk(() => G.water())
      waterBtn.textContent = t('flWater')
      digBtn = mk(() => G.digUp())
      enterBtn = mk(() => G.enter())
      note = document.createElement('p')
      note.className = 'camp-screen-note fl-note'
      board = document.createElement('ol')
      board.className = 'fl-board'
      body.append(cv, seeds, row, note, board)
      G.select(Math.max(0, G.v.pots.findIndex((p) => !p)))
      if (G.entered()) say(t('flEnteredLine', { r: G.v.rank, n: G.v.score }))
      else if (G.v.pots.some((p) => thirsty(p, G.clock()))) say(t('flThirsty'))
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.t += dt
        if (G.dig >= 0 && G.t - G.dig > DIG_SURE_S) {
          G.dig = -1
          show()
        }
        drawGarden(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The show's rules, for tests driving the built game (`camp.flowers.lib`).
CampFlowers.prototype.lib = { FLOWER_KEY, FLOWERS, POTS, STAGE_S, FULL, WATER_S, BLOOM_PTS, STAR_PTS, WET_PTS, KIND_PTS, PRIZES, BOTS, weekOf, starOf, botScores, settle, stageOf, thirsty, scoreGarden, rankOf, loadFlowers }
