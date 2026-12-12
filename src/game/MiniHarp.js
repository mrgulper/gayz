// Harmonica in the Minigames tab, in 3D (2026-12-12, batch 9 of the
// Minigames move - docs/notes/minigames.md). It used to be an inventory
// item with a flat pop-up (Harmonica.js, 2026-12-06); the rules are the
// same. The item left the Shop, Crafting and ITEMS (one still in a save
// is dropped on load).
//
// - A big 10-hole harmonica in C lies on the table, its holes facing you:
//   steel covers, a wooden comb. Each hole has a Blow note (top half) and
//   a Draw note (bottom half) - BLOW_HZ / DRAW_HZ, like a real one.
// - Press a half and hold it: the note sounds while held (MAX_HOLD at
//   most); slide along for runs; each finger holds its own note. Keys:
//   1..0 = blow holes 1-10, Q..P = draw holes 1-10.
// - Tune button cycles Free play and TUNES (old public-domain songs). In a
//   tune the next half to play glows gold and the notes still to play
//   float over the harmonica; the right note moves on, a wrong one counts
//   as a slip and flashes red.
// - No coins (coins only exist inside a zombie run): kept on this device
//   in HARP_KEY ({ tunes, clean: [ids], day, paid }, the item's key, so
//   old progress carries over), untrusted when read, written once per
//   finished tune. The card shows tunes played and perfect ones.
// Sound goes through the game's effects volume (audioEngine.sfxGain).
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'

export const HARP_KEY = 'gayz-harmonica-v1'
export const HOLES = 10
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
export const MAX_HOLD = 3 // s a note can ring
const MAX_N = 99999
const BLOW_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0']
const DRAW_KEYS = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP']

// (day / paid are the item's old daily coin count: read and kept, unused.)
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
    out.paid = n(v.paid, 99)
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

// ---------------------------------------------------------------- the 3D game

export const CELL = 1.1 // a hole's width in 3D
const COMB_Y = 0.35 // the comb's bottom
const COMB_H = 1.7
const FRONT = 0.8 // the holes' face (z)
const tuneNote = (n) => `${Math.abs(n)}${n > 0 ? '↑' : '↓'}`

export function makeHarp() {
  const G = {
    id: 'harp', title: t('hrmTitle'), help: t('mgHrmHelp'), view: { fp: { eye: [0, 3.4, 12.5], at: [0, 1.6, 0], fov: 56, turn: 0.5 } }, stage: null, t: 0,
    mode: -1, song: null, held: new Map(), wrong: null, pop: null, notes: 0, line: '',
  }
  G.lib = { HARP_KEY, HOLES, BLOW_HZ, DRAW_HZ, TUNES, TUNE_IDS, MAX_HOLD, CELL, hzOf, noteOfKey, newSong, playIn, loadHarp }
  // First person (2026-12-12): you hold the harmonica up in front of you,
  // a hand on each end. While a note plays, the hand on that note's side
  // squeezes in a little (both hands for the middle two holes).
  const endAt = new THREE.Vector3()
  const halves = new Map() // note -> mesh
  const byPtr = new Map() // finger -> note
  let strip = null
  let pop = null
  const show = () => {
    if (!G.stage) return
    G.stage.buttons([
      { label: t('hrmTuneBtn', { name: G.mode < 0 ? t('hrmFree') : t(`hrmTune_${TUNE_IDS[G.mode]}`) }), act: () => G.nextTune(), on: G.mode >= 0 },
      { label: t('hrmRestart'), act: () => G.restart() },
    ])
  }
  const finish = () => {
    const S = G.song
    const v = loadHarp()
    v.tunes = Math.min(MAX_N, v.tunes + 1)
    if (S.slips === 0 && !v.clean.includes(S.id)) v.clean.push(S.id)
    saveHarp(v)
    G.pop = { at: G.t, text: S.slips ? t('hrmDone') : t('hrmClean') }
    G.line = t('mgHrmPlayed', { s: S.slips })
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
    byPtr.clear()
  }
  // Free play -> each tune -> Free play.
  G.nextTune = () => {
    G.upAll()
    G.mode = G.mode + 1 >= TUNE_IDS.length ? -1 : G.mode + 1
    G.song = G.mode < 0 ? null : newSong(TUNE_IDS[G.mode])
    G.pop = null
    G.line = ''
    show()
  }
  G.restart = () => {
    if (G.song) G.song = newSong(G.song.id)
    G.line = ''
    show()
  }
  G.step = (dt) => {
    G.t += dt
    for (const [n, h] of G.held) if (G.t - h.at > MAX_HOLD) G.up(n)
  }
  // The pointer: a press on a hole's half holds that note; sliding plays
  // the next one; a press off the holes turns the view.
  const noteAt = (x, y) => {
    const d = G.stage?.hit(x, y)
    return d && typeof d.n === 'number' ? d.n : 0
  }
  G.steer = (x, y, phase, id) => {
    if (phase === 'down') {
      const n = noteAt(x, y)
      if (!n) return false
      byPtr.set(id, n)
      G.down(n)
      return true
    }
    if (phase === 'move') {
      const was = byPtr.get(id)
      if (was === undefined) return false
      const n = noteAt(x, y)
      if (n === was) return true
      if (was) G.up(was)
      byPtr.set(id, n)
      if (n) G.down(n)
      return true
    }
    if (phase === 'up' || phase === 'cancel') {
      const n = byPtr.get(id)
      if (n) G.up(n)
      byPtr.delete(id)
    }
    return false
  }
  G.key = (e, down) => {
    const n = noteOfKey(e.code)
    if (!n) return false
    if (down) {
      if (!e.repeat) G.down(n)
    } else G.up(n)
    return true
  }

  // --- the 3D harmonica ---
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o })
  G.build = (stage) => {
    G.stage = stage
    const root = stage.root
    const len = HOLES * CELL + 1
    const steel = mat(0xd4d7dd, { metalness: 0.85, roughness: 0.25 })
    const box = (w, h, d, m, x, y, z) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
      b.position.set(x, y, z)
      b.castShadow = true
      b.receiveShadow = true
      return b
    }
    // The wooden comb, the steel covers top and bottom (a bit wider), their end folds.
    root.add(box(len, COMB_H, 1.5, mat(0x7a4a2a, { roughness: 0.8 }), 0, COMB_Y + COMB_H / 2, 0))
    root.add(box(len + 0.4, 0.22, 1.9, steel, 0, COMB_Y + COMB_H + 0.11, -0.05))
    root.add(box(len + 0.4, 0.22, 1.9, steel, 0, COMB_Y - 0.11, -0.05))
    for (const sx of [-1, 1]) root.add(box(0.22, COMB_H + 0.44, 1.9, steel, sx * (len / 2 + 0.2), COMB_Y + COMB_H / 2, -0.05))
    // The holes: a top (blow) and bottom (draw) half each, tappable.
    const halfH = COMB_H / 2 - 0.12
    const geo = new THREE.BoxGeometry(CELL - 0.3, halfH, 0.08)
    for (let i = 0; i < HOLES; i++) {
      const x = -((HOLES - 1) * CELL) / 2 + i * CELL
      for (const sign of [1, -1]) {
        const m = new THREE.Mesh(geo, mat(0x2a1a10, { emissive: 0x000000, roughness: 0.9 }))
        m.position.set(x, COMB_Y + COMB_H / 2 + sign * (halfH / 2 + 0.05), FRONT)
        stage.pickable(m, { n: sign * (i + 1) })
        root.add(m)
        halves.set(sign * (i + 1), m)
      }
      const num = textSprite(String(i + 1), { w: 96, h: 96, size: 64, back: null, scale: 0.7 })
      num.position.set(x, COMB_Y + COMB_H + 0.7, FRONT)
      root.add(num)
    }
    // Which half is which, on the table in front.
    const tag = textSprite(`${t('hrmBlow')} ↑   ·   ${t('hrmDraw')} ↓`, { w: 768, h: 80, size: 44, back: null, scale: 6 })
    tag.position.set(0, 0.35, 2.6)
    root.add(tag)
    // The notes still to play, over the harmonica.
    strip = textSprite('', { w: 1024, h: 110, size: 64, back: 'rgba(0, 0, 0, 0.55)', scale: 9 })
    strip.position.set(0, COMB_Y + COMB_H + 2, 0)
    pop = textSprite('', { w: 512, h: 112, size: 64, back: null, scale: 4.6 })
    root.add(strip, pop)
    show()
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    const S = G.song
    const next = S && !S.done ? TUNES[S.id][S.at] : 0
    for (const [n, m] of halves) {
      let c = 0x2a1a10
      let e = 0x000000
      if (G.held.has(n)) [c, e] = [0x5bd05a, 0x1e6a1e]
      else if (G.wrong && G.wrong.note === n && G.t - G.wrong.at < 0.3) [c, e] = [0xc0392b, 0x601010]
      else if (n === next) [c, e] = [0xc79a1a, 0x5a4000]
      m.material.color.setHex(c)
      m.material.emissive.setHex(e)
      m.position.z = G.held.has(n) ? FRONT - 0.05 : FRONT
    }
    if (S) {
      const tune = TUNES[S.id]
      strip.visible = !S.done
      strip.setText(tune.slice(S.at, S.at + 9).map(tuneNote).join('  '), '#ffd23f')
    } else strip.visible = false
    if (G.pop && G.t - G.pop.at < 1.4) {
      pop.visible = true
      pop.setText(G.pop.text, '#ffd23f')
      pop.position.set(0, 4.6 + (G.t - G.pop.at) * 0.4, 0)
    } else pop.visible = false
    // Your hands (see the note up top).
    const hands = G.stage.hands
    if (hands) {
      const len = HOLES * CELL + 1
      const sq = { R: 0, L: 0 }
      for (const n of G.held.keys()) {
        const i = Math.abs(n)
        if (i >= HOLES / 2) sq.R = 1
        if (i <= HOLES / 2 + 1) sq.L = 1
      }
      for (const [side, sx] of [['R', 1], ['L', -1]]) {
        endAt.set(sx * (len / 2 + 0.2), COMB_Y + COMB_H * 0.4, 0.2)
        G.stage.root.localToWorld(endAt)
        hands.aim(side, endAt, G.stage.camera, 0.92)
        hands.set(side, { push: 0.2 + sq[side] * 0.12 })
      }
    }
    const parts = S ? [t(`hrmTune_${S.id}`), t('hrmProgress', { n: S.at, m: TUNES[S.id].length, s: S.slips })] : [t('hrmFree')]
    if (G.line) parts.push(G.line)
    G.stage.note(parts.join('  ·  '))
  }
  G.dispose = () => {
    // (Everything still in the scene is freed by the stage.)
    G.upAll()
    G.stage = null
    halves.clear()
    strip = pop = null
  }
  return G
}

// The card's line: tunes played and perfect ones.
export function harpCard() {
  const v = loadHarp()
  return t('mgHrmCard', { n: v.tunes, c: v.clean.length, m: TUNE_IDS.length })
}
