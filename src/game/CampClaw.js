// The Claw Machine (2026-12-02, the third idea list of that day, #3: "new
// game in the camp Arcade: grab a prize with a wobbly claw; a few free
// tries a day"). A fifth station at the camp's Plaza booth (CampPlaza.js),
// opened with Use as a pop-up (CampScreen.js), next to Pinball and Chess.
//
// Move the claw left and right (Left/A, Right/D, or hold the arrow
// buttons), then Drop (Space / the Drop button) - or wait MOVE_S seconds
// and it drops by itself. The claw sways WOBBLE pixels side to side while
// you aim, so time the drop. It goes down, closes and grabs the closest
// prize within GRAB_R of its tip. How well it holds depends on how
// centered it was (`gripFor`); a bad grip drops the prize halfway up.
// A good one carries it to the chute: you win it.
//
// Prizes (`PRIZE_ODDS`): coins (COINS_MIN..COINS_MAX, into this run like
// Pinball's), a sticker (one of STICKERS - 16 x 16 pictures in the spray
// format, so tapping one in My Stickers makes it your spray, Sprays.js),
// or the rare Plush Zombie hat (Cosmetics.js need.shop 'claw', kept in
// game.shopCosmetics like the Calendar's antlers). The hat is slippery
// (HAT_GRIP). A sticker or hat you already have pays SPARE_COINS instead.
//
// FREE_TRIES a day (local date), then a try costs EXTRA_COST run coins.
// Kept on this device in CLAW_KEY: { day, used, st: [sticker ids] }.
// Every number is a guess.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen } from './CampScreen.js'
import { saveSpray, sprayCanvas } from './Sprays.js'
import { ownsShopCosmetic } from './Cosmetics.js'
import { saveShopProgress } from './Game.js'

export const CLAW_KEY = 'gayz-claw-v1'
export const FREE_TRIES = 3
export const EXTRA_COST = 25
export const HAT = 'plushZombie'
export const COINS_MIN = 20
export const COINS_MAX = 80
export const SPARE_COINS = 40
export const PRIZE_ODDS = { coins: 0.55, sticker: 0.37, hat: 0.08 }
export const HAT_GRIP = 0.6
export const MOVE_S = 15
export const WOBBLE = 10
export const GRAB_R = 18

const W = 300
const H = 400
const TOP = 46 // where the claw hangs
const FLOOR = 352 // the prize pile's floor
const CHUTE_X = 45 // over the chute (left)
const MIN_X = 45
const MAX_X = 262
const BALL_R = 14
const MOVE_SPEED = 130 // px / s
const DROP_SPEED = 170
const BACK_SPEED = 140

const sfx = (k) => {
  try { audioEngine.playSpecial?.(k) } catch { /* no audio */ }
}

// ------------------------------------------------------------- stickers

// Left halves (8 of 16 columns, mirrored) in the spray's colour digits:
// 1 black, 2 white, 3 red, 4 orange, 5 yellow, 6 green, 8 blue, a purple,
// b pink, c brown, d grey. '.' = see-through.
const HALVES = {
  zombie: ['........', '..666666', '.6666666', '66666666', '66666666', '66111666', '66121666', '66111666', '66666666', '66666666', '66666666', '66333333', '66323233', '.6666666', '..666666', '........'],
  brain: ['........', '........', '...bbbbb', '..bbbaab', '.bbabbbb', '.bbbbbab', 'bbaabbba', 'bbbbabbb', 'bbbbbbba', 'bbabbbbb', '.bbaabba', '.bbbbbbb', '..bbbbbb', '........', '........', '........'],
  heart: ['........', '........', '..333...', '.33333..', '3322333.', '33233333', '33333333', '33333333', '.3333333', '..333333', '...33333', '....3333', '.....333', '......33', '........', '........'],
  star: ['.......4', '......45', '......45', '.....455', '.....455', '44444555', '45555555', '.4555555', '..455555', '...45555', '...45555', '..455554', '.45544..', '.444....', '........', '........'],
  skull: ['........', '...22222', '..222222', '.2222222', '.2222222', '.2211122', '.2211122', '.2211122', '.2222222', '..222212', '..222222', '...22222', '...21212', '...22222', '........', '........'],
  bone: ['........', '........', '........', '........', '........', '.dd.....', 'd22d....', 'd222dddd', '.d222222', '.d222222', 'd222dddd', 'd22d....', '.dd.....', '........', '........', '........'],
  eyeball: ['........', '........', '....2222', '..222222', '.2232222', '.2222888', '22228811', '22328811', '22228811', '22228811', '.2222888', '.2322222', '..222222', '....2222', '........', '........'],
  pumpkin: ['.......c', '.......c', '..444444', '.4444444', '44444444', '44414444', '44111444', '44444444', '44444444', '41444444', '44111411', '44411111', '.4444444', '..444444', '........', '........'],
}
export const STICKERS = Object.keys(HALVES)

// A sticker as a spray picture (256 digits, 0 = see-through).
export function stickerPicture(id) {
  const rows = HALVES[id]
  if (!rows) return null
  return rows.map((r) => r + [...r].reverse().join('')).join('').replace(/\./g, '0')
}

// ----------------------------------------------------------------- saved

const today = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

export function loadClaw() {
  let v
  try { v = JSON.parse(localStorage.getItem(CLAW_KEY) || 'null') } catch { v = null }
  const day = today()
  const st = Array.isArray(v?.st) ? [...new Set(v.st.filter((id) => STICKERS.includes(id)))] : []
  const used = v?.day === day ? Math.max(0, Math.min(99, Math.floor(Number(v.used) || 0))) : 0
  return { day, used, st }
}

function saveClaw(c) {
  try { localStorage.setItem(CLAW_KEY, JSON.stringify(c)) } catch { /* not kept */ }
}

export const freeLeft = (c = loadClaw()) => Math.max(0, FREE_TRIES - c.used)

// ----------------------------------------------------------------- game

// How well the claw holds a prize dx pixels off its tip (0..1).
export function gripFor(dx, kind) {
  const g = 0.92 - 0.65 * Math.min(1, Math.abs(dx) / GRAB_R)
  return kind === 'hat' ? g * HAT_GRIP : g
}

function pickKind(rand) {
  const r = rand()
  if (r < PRIZE_ODDS.hat) return 'hat'
  if (r < PRIZE_ODDS.hat + PRIZE_ODDS.sticker) return 'sticker'
  return 'coins'
}

const COLORS = { coins: '#ffd23f', sticker: '#ff6fb5', hat: '#7dff8a' }

function newPrize(x, rand) {
  const kind = pickKind(rand)
  const hue = kind === 'sticker' ? ['#ff6fb5', '#3a8ee8', '#a35ce8', '#2bb3a3'][Math.floor(rand() * 4)] : COLORS[kind]
  return { kind, x, y: FLOOR - BALL_R, color: hue, held: false }
}

export function newClaw(rand = Math.random) {
  const prizes = []
  // Two rows: 7 on the floor, 6 resting in the dips between them.
  for (let i = 0; i < 7; i++) prizes.push(newPrize(88 + i * 29, rand))
  for (let i = 0; i < 6; i++) {
    const p = newPrize(102.5 + i * 29, rand)
    p.y = FLOOR - BALL_R - Math.sqrt(4 * BALL_R * BALL_R - 14.5 * 14.5)
    prizes.push(p)
  }
  return { x: MIN_X, y: TOP, phase: 'aim', time: 0, aimT: 0, wobble: WOBBLE, prize: null, slipAt: 0, open: 1, prizes, won: null, left: false, right: false, rand }
}

// The claw's tip, with the sway.
export const tipX = (C) => C.x + (C.phase === 'aim' ? Math.sin(C.time * 2.3) * C.wobble : 0)

// The top of the pile under x (where the claw stops going down).
function pileTop(C, x) {
  let top = FLOOR
  for (const p of C.prizes) if (!p.held && Math.abs(p.x - x) < BALL_R) top = Math.min(top, p.y - BALL_R)
  return top
}

// Where prize p comes to rest: the floor, or sitting on a prize below.
function restY(C, p) {
  let land = FLOOR - BALL_R
  for (const q of C.prizes) {
    if (q === p || q.held || q.y <= p.y) continue
    const dx = Math.abs(q.x - p.x)
    if (dx < BALL_R * 2) land = Math.min(land, q.y - Math.sqrt(4 * BALL_R * BALL_R - dx * dx))
  }
  return land
}

export function drop(C) {
  if (C.phase !== 'aim') return false
  C.x = Math.max(MIN_X, Math.min(MAX_X, tipX(C)))
  C.phase = 'down'
  sfx('pop')
  return true
}

// One step (dt seconds). Returns the prize when it lands in the chute.
export function stepClaw(C, dt) {
  C.time += dt
  if (C.phase === 'aim') {
    C.aimT += dt
    const dir = (C.right ? 1 : 0) - (C.left ? 1 : 0)
    C.x = Math.max(MIN_X, Math.min(MAX_X, C.x + dir * MOVE_SPEED * dt))
    if (C.aimT >= MOVE_S) drop(C)
  } else if (C.phase === 'down') {
    C.y += DROP_SPEED * dt
    const stop = pileTop(C, C.x) - 4
    if (C.y >= stop) {
      C.y = stop
      C.phase = 'grab'
      C.wait = 0.45
    }
  } else if (C.phase === 'grab') {
    C.open = Math.max(0, C.open - dt / 0.4)
    C.wait -= dt
    if (C.wait <= 0) {
      let best = null
      let bestD = GRAB_R
      for (const p of C.prizes) {
        const d = Math.abs(p.x - C.x)
        if (d < bestD && !p.fall && Math.abs(p.y - (C.y + BALL_R)) < BALL_R * 1.2) {
          bestD = d
          best = p
        }
      }
      if (best) {
        best.held = true
        C.prize = best
        // A bad grip lets go somewhere on the way up.
        C.slipAt = C.rand() < gripFor(best.x - C.x, best.kind) ? -1 : TOP + (C.y - TOP) * (0.3 + C.rand() * 0.4)
        sfx('thud')
      }
      C.phase = 'up'
    }
  } else if (C.phase === 'up') {
    C.y = Math.max(TOP, C.y - DROP_SPEED * dt)
    if (C.prize && C.slipAt > 0 && C.y <= C.slipAt) {
      C.prize.held = false
      C.prize.x = C.x
      C.prize.fall = true
      C.prize = null
      sfx('scratch')
    }
    if (C.y <= TOP) C.phase = C.prize ? 'back' : 'done'
  } else if (C.phase === 'back') {
    C.x = Math.max(CHUTE_X, C.x - BACK_SPEED * dt)
    if (C.x <= CHUTE_X) {
      C.open = 1
      const p = C.prize
      C.prizes = C.prizes.filter((q) => q !== p)
      C.prize = null
      C.won = p
      C.phase = 'done'
      return p
    }
  }
  if (C.prize) {
    C.prize.x = C.x
    C.prize.y = C.y + BALL_R + 6
  }
  // Prizes with nothing under them (dropped, or the one below was won)
  // fall onto the pile.
  for (const p of C.prizes) {
    if (p.held) continue
    const land = restY(C, p)
    if (p.y < land - 0.5) {
      p.fall = true
      p.y = Math.min(land, p.y + DROP_SPEED * 1.5 * dt)
    } else p.fall = false
  }
  return null
}

function drawClaw(ctx, C) {
  ctx.fillStyle = '#20122e'
  ctx.fillRect(0, 0, W, H)
  // Glass, floor and the chute on the left.
  ctx.fillStyle = 'rgba(150, 220, 255, 0.08)'
  ctx.fillRect(12, 20, W - 24, FLOOR - 20)
  ctx.fillStyle = '#3a2450'
  ctx.fillRect(70, FLOOR, W - 82, H - FLOOR)
  ctx.fillStyle = '#0a0610'
  ctx.fillRect(14, FLOOR - 4, 54, H - FLOOR + 4)
  ctx.fillStyle = '#ffd23f'
  ctx.font = 'bold 11px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('▼', CHUTE_X, FLOOR + 22)
  ctx.strokeStyle = '#8a7ab0'
  ctx.lineWidth = 3
  ctx.strokeRect(12, 20, W - 24, H - 32)
  // The rail.
  ctx.fillStyle = '#8a7ab0'
  ctx.fillRect(20, 26, W - 40, 6)
  // Prizes: capsules (coins gold, stickers coloured, the hat green and starred).
  for (const p of C.prizes) {
    ctx.fillStyle = p.color
    ctx.beginPath()
    ctx.arc(p.x, p.y, BALL_R, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
    ctx.beginPath()
    ctx.arc(p.x, p.y, BALL_R, Math.PI, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#16110a'
    ctx.font = 'bold 12px system-ui, sans-serif'
    ctx.fillText(p.kind === 'coins' ? '$' : p.kind === 'hat' ? '★' : '✿', p.x, p.y + 4)
  }
  // The claw: a cable, a head and two prongs that open and close.
  const x = tipX(C)
  ctx.strokeStyle = '#c8d0d8'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(C.x, 32)
  ctx.lineTo(x, C.y - 8)
  ctx.stroke()
  ctx.fillStyle = '#c8d0d8'
  ctx.fillRect(x - 9, C.y - 10, 18, 8)
  ctx.lineWidth = 4
  const spread = 6 + C.open * 10
  for (const s of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(x + s * 6, C.y - 3)
    ctx.lineTo(x + s * spread, C.y + 10)
    ctx.lineTo(x + s * (spread - 6), C.y + 20)
    ctx.stroke()
  }
}

// What a prize gives. -> the line to show.
function give(s, p, C) {
  const game = s.bm?.game
  const saved = loadClaw()
  const coins = (n) => {
    s._earn(n, 'minigames')
    return t('clawWonCoins', { n })
  }
  if (p.kind === 'hat') {
    if (ownsShopCosmetic(HAT) || !game) return coins(SPARE_COINS)
    if (!game.shopCosmetics || typeof game.shopCosmetics !== 'object') game.shopCosmetics = {}
    game.shopCosmetics[HAT] = 1
    saveShopProgress(game)
    sfx('firework')
    return t('clawWonHat')
  }
  if (p.kind === 'sticker') {
    const left = STICKERS.filter((id) => !saved.st.includes(id))
    if (!left.length) return coins(SPARE_COINS)
    const id = left[Math.floor(C.rand() * left.length)]
    saved.st.push(id)
    saveClaw(saved)
    C.newSticker = id
    return t('clawWonSticker', { name: t(`clawSt_${id}`) })
  }
  return coins(COINS_MIN + Math.floor(C.rand() * (COINS_MAX - COINS_MIN + 1)))
}

export function openClaw(s) {
  const G = { C: null }
  let raf = 0
  let last = 0
  let note = null
  let btn = null
  let book = null
  const tries = () => freeLeft()
  // Start a try: a free one, or EXTRA_COST run coins.
  const start = () => {
    if (G.C && G.C.phase !== 'done') return false
    const c = loadClaw()
    if (freeLeft(c) <= 0) {
      if ((s.coins || 0) < EXTRA_COST) {
        note.textContent = t('clawBroke', { n: EXTRA_COST })
        return false
      }
      s.coins -= EXTRA_COST
      s._coinStat?.('campOut', 'minigames', EXTRA_COST)
      s._renderHud?.()
    } else {
      c.used++
      saveClaw(c)
    }
    const old = G.C
    G.C = newClaw(G.rand || Math.random)
    // Keep the same pile between tries (less a won prize).
    if (old) {
      G.C.prizes = old.prizes.filter((p) => !p.held).map((p) => ({ ...p, held: false }))
      // A new prize drops in on top for the one won.
      while (G.C.prizes.length < 13) {
        const p = newPrize(88 + Math.floor(G.C.rand() * 7) * 29, G.C.rand)
        p.y = 30
        G.C.prizes.push(p)
      }
    }
    if (G.wobble != null) G.C.wobble = G.wobble
    show()
    return true
  }
  const show = () => {
    if (!note) return
    const C = G.C
    const free = tries()
    if (!C || C.phase === 'done') {
      btn.textContent = free > 0 ? t('clawPlay', { n: free }) : t('clawPlayPaid', { n: EXTRA_COST })
      btn.dataset.do = 'start'
      if (!C) note.textContent = t('clawHelp')
    } else {
      btn.textContent = t('clawDrop')
      btn.dataset.do = 'drop'
      note.textContent = C.phase === 'aim' ? t('clawAim') : ''
    }
    btn.disabled = !!C && C.phase !== 'done' && C.phase !== 'aim'
  }
  const fillBook = () => {
    if (!book) return
    const have = loadClaw().st
    book.textContent = ''
    for (const id of STICKERS) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = `saf-page${have.includes(id) ? ' found' : ''}`
      b.style.setProperty('--saf-rarity', '#ff6fb5')
      const img = document.createElement('img')
      img.alt = ''
      img.src = sprayCanvas(stickerPicture(id), 3).toDataURL()
      const name = document.createElement('span')
      name.textContent = have.includes(id) ? t(`clawSt_${id}`) : '?'
      b.append(img, name)
      b.addEventListener('click', () => G.useSticker(id))
      book.appendChild(b)
    }
  }
  // Tap a sticker you have: it becomes your spray.
  G.useSticker = (id) => {
    if (!loadClaw().st.includes(id)) return false
    const pic = stickerPicture(id)
    saveSpray(pic)
    s.sprays?.setPicture?.(pic)
    if (note) note.textContent = t('clawSprayed', { name: t(`clawSt_${id}`) })
    sfx('chime')
    return true
  }
  const act = () => {
    if (btn.dataset.do === 'drop') {
      if (G.C) drop(G.C)
      show()
    } else start()
  }
  const landed = (p) => {
    const line = give(s, p, G.C)
    G.lastWin = { kind: p.kind, line }
    s._renderHud?.()
    note.textContent = line
    if (p.kind !== 'hat') sfx('chime')
    fillBook()
    show()
  }
  G.start = start
  G.drop = () => (G.C ? drop(G.C) : false)
  G.step = (dt) => {
    if (!G.C) return null
    const was = G.C.phase
    const p = stepClaw(G.C, dt)
    if (p) landed(p)
    else if (G.C.phase === 'done' && was !== 'done') {
      note.textContent = t('clawMissed')
      show()
    } else if (G.C.phase !== was) show()
    return p
  }
  G.tries = tries
  const key = (e, down) => {
    const c = e.code
    if (c === 'ArrowLeft' || c === 'KeyA') { if (G.C) G.C.left = down }
    else if (c === 'ArrowRight' || c === 'KeyD') { if (G.C) G.C.right = down }
    else if (down && !e.repeat && (c === 'Space' || c === 'ArrowDown' || c === 'Enter' || c === 'KeyS')) act()
  }
  openScreen(s, {
    title: t('clawTitle'),
    onKey: key,
    onClose: () => cancelAnimationFrame(raf),
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas claw-canvas'
      const ctx = cv.getContext('2d')
      const row = document.createElement('div')
      row.className = 'claw-row'
      const hold = (side, label) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'claw-move'
        b.textContent = label
        b.setAttribute('aria-label', t(side === 'left' ? 'clawLeft' : 'clawRight'))
        const set = (on) => (e) => {
          if (G.C) G.C[side] = on
          e.preventDefault()
        }
        b.addEventListener('pointerdown', set(true))
        for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, set(false))
        return b
      }
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'camp-screen-btn'
      btn.addEventListener('click', act)
      row.append(hold('left', '◀'), btn, hold('right', '▶'))
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      const head = document.createElement('p')
      head.className = 'camp-screen-note'
      head.textContent = t('clawMyStickers')
      book = document.createElement('div')
      book.className = 'saf-book claw-book'
      body.append(cv, row, note, head, book)
      // A pile to look at before the first try.
      G.C = newClaw()
      G.C.phase = 'done'
      show()
      note.textContent = t('clawHelp')
      fillBook()
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawClaw(ctx, G.C)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}
