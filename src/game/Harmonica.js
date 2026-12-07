// Harmonica (2026-12-06, the fourteenth idea list #6: "item - play notes,
// little tunes"). An inventory item (`harmonica`, PlayInventory ITEMS
// `harmonica`), never used up: Shop Items (HARP_COST, Player 1's only) or
// Crafting. Held + click opens a pop-up (CampScreen.js):
// - A 10-hole harmonica in C, like a real one: each hole has a Blow note
//   (top half) and a Draw note (bottom half) - BLOW_HZ / DRAW_HZ.
// - Tap / click a half and hold it: the note sounds while held (MAX_HOLD
//   at most). Keys: 1..0 = blow holes 1-10, Q..P = draw holes 1-10.
// - Tune button cycles Free play and TUNES (old public-domain songs). In a
//   tune the next hole to play glows (top = blow, bottom = draw); the
//   right note moves on, a wrong one counts as a slip. Finishing a tune
//   pays TUNE_COINS run coins, the first PAID_TUNES tunes each day only.
// - Kept on this device in HARP_KEY ({ tunes, clean: [ids], day, paid }),
//   untrusted when read, written once per finished tune.
// Sound goes through the game's effects volume (audioEngine.sfxGain).
// "Just do them in order", so every choice is mine; every number is a guess.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen } from './CampScreen.js'

export const HARP_KEY = 'gayz-harmonica-v1'
export const HARP_COST = 25
export const HOLES = 10
export const W = 320
export const H = 200
// Hole x: 20 px edge, then 28 px a hole.
export const HX = 20
export const HW = 28
export const HY = 70 // the holes' top (px)
export const HH = 80 // the holes' height: top half blow, bottom half draw
// A C harmonica (Richter tuning).
export const BLOW_HZ = [261.63, 329.63, 392, 523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093]
export const DRAW_HZ = [293.66, 392, 493.88, 587.33, 698.46, 880, 987.77, 1174.66, 1396.91, 1760]
// Tunes: hole numbers, + = blow, - = draw. Old songs, free to use.
export const TUNES = {
  twinkle: [4, 4, 6, 6, -6, -6, 6, -5, -5, 5, 5, -4, -4, 4],
  mary: [5, -4, 4, -4, 5, 5, 5, -4, -4, -4, 5, 6, 6, 5, -4, 4, -4, 5, 5, 5, 5, -4, -4, 5, -4, 4],
  ode: [5, 5, -5, 6, 6, -5, 5, -4, 4, 4, -4, 5, 5, -4, -4, 5, 5, -5, 6, 6, -5, 5, -4, 4, 4, -4, 5, -4, 4, 4],
  saints: [4, 5, -5, 6, 4, 5, -5, 6, 4, 5, -5, 6, 5, 4, 5, -4],
}
export const TUNE_IDS = Object.keys(TUNES)
export const TUNE_COINS = 4
export const PAID_TUNES = 3
export const MAX_HOLD = 3 // s a note can ring
const MAX_N = 99999
const BLOW_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0']
const DRAW_KEYS = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP']

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function loadHarp() {
  const out = { tunes: 0, clean: [], day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(HARP_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.tunes = n(v.tunes, MAX_N)
    out.clean = Array.isArray(v.clean) ? [...new Set(v.clean.filter((id) => TUNE_IDS.includes(id)))] : []
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_TUNES)
  } catch { /* junk: start over */ }
  return out
}

function saveHarp(v) {
  try { localStorage.setItem(HARP_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// A note: + hole = blow, - hole = draw (1..10). -> its pitch (Hz) or 0.
export function hzOf(note) {
  const i = Math.abs(note) - 1
  if (!Number.isInteger(i) || i < 0 || i >= HOLES) return 0
  return note > 0 ? BLOW_HZ[i] : DRAW_HZ[i]
}

// Which note a spot on the canvas is (px) -> +/- hole, or 0.
export function noteAt(x, y) {
  const i = Math.floor((x - HX) / HW)
  if (i < 0 || i >= HOLES || y < HY || y > HY + HH) return 0
  return y < HY + HH / 2 ? i + 1 : -(i + 1)
}

// Which note a key is -> +/- hole, or 0.
export function noteOfKey(code) {
  const b = BLOW_KEYS.indexOf(code)
  if (b >= 0) return b + 1
  const d = DRAW_KEYS.indexOf(code)
  return d >= 0 ? -(d + 1) : 0
}

export function newSong(id) {
  return { id, at: 0, slips: 0, done: false }
}

// A note was played in a tune. -> 'right' | 'wrong' | 'done' | null.
export function playIn(S, note) {
  if (!S || S.done) return null
  const tune = TUNES[S.id]
  if (!tune) return null
  if (note !== tune[S.at]) {
    S.slips += 1
    return 'wrong'
  }
  S.at += 1
  if (S.at >= tune.length) {
    S.done = true
    return 'done'
  }
  return 'right'
}

// ------------------------------------------------------------ the sound

// A reedy note: two detuned waves through a soft filter with a little
// wobble. -> { stop() }.
function voice(hz) {
  try {
    audioEngine.init?.()
    audioEngine.resume?.()
  } catch { /* no audio */ }
  const ctx = audioEngine.ctx
  const out = audioEngine.sfxGain
  if (!ctx || !out || !hz) return { stop() {} }
  const now = ctx.currentTime
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, now)
  g.gain.exponentialRampToValueAtTime(0.16, now + 0.04)
  const f = ctx.createBiquadFilter()
  f.type = 'lowpass'
  f.frequency.value = Math.min(4000, hz * 3)
  f.connect(g)
  g.connect(out)
  const lfo = ctx.createOscillator()
  lfo.frequency.value = 5.5
  const depth = ctx.createGain()
  depth.gain.value = hz * 0.004
  lfo.connect(depth)
  const oscs = [['sawtooth', 1], ['square', 1.004]].map(([type, k]) => {
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.value = hz * k
    depth.connect(o.frequency)
    o.connect(f)
    o.start(now)
    return o
  })
  lfo.start(now)
  let stopped = false
  return {
    stop() {
      if (stopped) return
      stopped = true
      const at = ctx.currentTime
      g.gain.cancelScheduledValues(at)
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), at)
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.12)
      for (const o of [...oscs, lfo]) o.stop(at + 0.15)
    },
  }
}

// ------------------------------------------------------------ the item

export class Harmonica {
  constructor(s) {
    this.s = s
    this.last = null
  }

  // Held + click (PlayInventory.useHeld). -> the game state.
  open() {
    this.last = openHarmonica(this.s)
    return this.last
  }
}

function drawGame(ctx, G) {
  ctx.fillStyle = '#1e1a24'
  ctx.fillRect(0, 0, W, H)
  // Tune strip: the notes still to play.
  ctx.font = 'bold 13px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = '#fff'
  const S = G.song
  if (S) {
    const tune = TUNES[S.id]
    ctx.fillText(t(`hrmTune_${S.id}`), 10, 16)
    ctx.textAlign = 'right'
    ctx.fillText(t('hrmProgress', { n: S.at, m: tune.length, s: S.slips }), W - 10, 16)
    ctx.textAlign = 'center'
    for (let k = 0; k < 9 && S.at + k < tune.length; k++) {
      const n = tune[S.at + k]
      ctx.fillStyle = k === 0 ? '#ffd23f' : 'rgba(255, 255, 255, 0.55)'
      ctx.fillText(`${Math.abs(n)}${n > 0 ? '↑' : '↓'}`, 30 + k * 33, 44)
    }
  } else {
    ctx.fillText(t('hrmFree'), 10, 16)
  }
  // The harmonica: steel covers, the comb with its holes.
  ctx.fillStyle = '#c9ccd2'
  ctx.fillRect(HX - 12, HY - 16, HOLES * HW + 24, 12)
  ctx.fillRect(HX - 12, HY + HH + 4, HOLES * HW + 24, 12)
  ctx.fillStyle = '#7a4a2a'
  ctx.fillRect(HX - 12, HY - 4, HOLES * HW + 24, HH + 8)
  const next = S && !S.done ? TUNES[S.id][S.at] : 0
  for (let i = 0; i < HOLES; i++) {
    const x = HX + i * HW
    for (const half of [1, -1]) {
      const note = half * (i + 1)
      const y = half > 0 ? HY : HY + HH / 2
      let fill = '#2a1a10'
      if (G.held.has(note)) fill = '#5bd05a'
      else if (note === next) fill = '#c79a1a'
      else if (G.wrong && G.wrong.note === note && G.t - G.wrong.at < 0.3) fill = '#c0392b'
      ctx.fillStyle = fill
      ctx.fillRect(x + 4, y + 4, HW - 8, HH / 2 - 8)
    }
    ctx.fillStyle = '#2b2016'
    ctx.font = 'bold 11px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(String(i + 1), x + HW / 2, HY - 10)
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
  ctx.font = '11px system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(t('hrmBlow'), HX - 10, HY + HH + 30)
  ctx.textAlign = 'right'
  ctx.fillText(t('hrmDraw'), W - HX + 10, HY + HH + 30)
  if (G.pop && G.t - G.pop.at < 1.4) {
    ctx.font = 'bold 18px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    ctx.strokeText(G.pop.text, W / 2, HY + HH / 2)
    ctx.fillStyle = '#ffd23f'
    ctx.fillText(G.pop.text, W / 2, HY + HH / 2)
  }
}

export function openHarmonica(s) {
  const G = { t: 0, mode: -1, song: null, held: new Map(), wrong: null, pop: null, paid: 0, notes: 0 }
  let raf = 0
  let last = 0
  let note = null
  let tuneBtn = null
  const show = () => {
    if (tuneBtn) tuneBtn.textContent = t('hrmTuneBtn', { name: G.mode < 0 ? t('hrmFree') : t(`hrmTune_${TUNE_IDS[G.mode]}`) })
    if (note) note.textContent = G.mode < 0 ? t('hrmHelp') : t('hrmHelpTune')
  }
  const finish = () => {
    const S = G.song
    const v = loadHarp()
    v.tunes = Math.min(MAX_N, v.tunes + 1)
    if (S.slips === 0 && !v.clean.includes(S.id)) v.clean.push(S.id)
    if (v.day !== today()) {
      v.day = today()
      v.paid = 0
    }
    let coins = 0
    if (v.paid < PAID_TUNES) {
      v.paid += 1
      coins = TUNE_COINS
      s._earn?.(coins, 'minigames')
      G.paid += coins
      s._renderHud?.()
    }
    saveHarp(v)
    G.pop = { at: G.t, text: S.slips ? t('hrmDone') : t('hrmClean') }
    if (note) note.textContent = coins ? t('hrmPaid', { c: coins, s: S.slips }) : t('hrmNoPay', { s: S.slips })
    try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
  }
  // Start a note (held until `up`). -> what it did in the tune.
  G.down = (n) => {
    if (!hzOf(n) || G.held.has(n)) return null
    G.held.set(n, { v: voice(hzOf(n)), at: G.t })
    G.notes += 1
    const r = playIn(G.song, n)
    if (r === 'wrong') G.wrong = { note: n, at: G.t }
    else if (r === 'done') finish()
    return r
  }
  G.up = (n) => {
    const h = G.held.get(n)
    if (!h) return
    h.v.stop()
    G.held.delete(n)
  }
  G.upAll = () => {
    for (const n of [...G.held.keys()]) G.up(n)
  }
  // Free play -> each tune -> Free play.
  G.nextTune = () => {
    G.upAll()
    G.mode = G.mode + 1 >= TUNE_IDS.length ? -1 : G.mode + 1
    G.song = G.mode < 0 ? null : newSong(TUNE_IDS[G.mode])
    G.pop = null
    show()
  }
  G.restart = () => {
    if (G.song) G.song = newSong(G.song.id)
    show()
  }
  G.step = (dt) => {
    G.t += dt
    for (const [n, h] of G.held) if (G.t - h.at > MAX_HOLD) G.up(n)
  }
  const onKey = (e, down) => {
    const n = noteOfKey(e.code)
    if (!n) return
    if (down) {
      if (!e.repeat) G.down(n)
    } else G.up(n)
  }
  G.state = openScreen(s, {
    title: t('hrmTitle'),
    onKey,
    onClose: () => {
      cancelAnimationFrame(raf)
      G.upAll()
    },
    build(body) {
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'arcade-canvas harp-canvas'
      const ctx = cv.getContext('2d')
      // Each finger holds its own note.
      const byPtr = new Map()
      const at = (e) => {
        const r = cv.getBoundingClientRect()
        return noteAt(((e.clientX - r.left) / (r.width || 1)) * W, ((e.clientY - r.top) / (r.height || 1)) * H)
      }
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        const n = at(e)
        if (!n) return
        byPtr.set(e.pointerId, n)
        G.down(n)
        try { cv.setPointerCapture(e.pointerId) } catch { /* fine */ }
      })
      // Sliding along the holes plays the next one.
      cv.addEventListener('pointermove', (e) => {
        const was = byPtr.get(e.pointerId)
        if (was === undefined) return
        const n = at(e)
        if (n === was) return
        G.up(was)
        byPtr.set(e.pointerId, n)
        if (n) G.down(n)
      })
      const end = (e) => {
        const n = byPtr.get(e.pointerId)
        if (n) G.up(n)
        byPtr.delete(e.pointerId)
      }
      cv.addEventListener('pointerup', end)
      cv.addEventListener('pointercancel', end)
      const row = document.createElement('div')
      row.className = 'harp-row'
      tuneBtn = document.createElement('button')
      tuneBtn.type = 'button'
      tuneBtn.className = 'camp-screen-btn'
      tuneBtn.addEventListener('click', () => G.nextTune())
      const again = document.createElement('button')
      again.type = 'button'
      again.className = 'camp-screen-btn'
      again.textContent = t('hrmRestart')
      again.addEventListener('click', () => G.restart())
      row.append(tuneBtn, again)
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      body.append(cv, row, note)
      show()
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        drawGame(ctx, G)
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests driving the built game (`s.harmonica.lib`).
Harmonica.prototype.lib = { HARP_KEY, HARP_COST, HOLES, HX, HW, HY, HH, BLOW_HZ, DRAW_HZ, TUNES, TUNE_IDS, TUNE_COINS, PAID_TUNES, MAX_HOLD, hzOf, noteAt, noteOfKey, newSong, playIn, loadHarp }
