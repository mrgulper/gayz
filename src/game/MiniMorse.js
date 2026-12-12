// Morse Radio in the Minigames tab, in 3D (2026-12-12, batch 9 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp radio (CampMorse.js, 2026-12-07); the rules are the same.
//
// - An old radio on the table with a speaker, knobs, an aerial and a lamp
//   (never a THREE.Light - only the lamp's colour changes), a big brass
//   tapping key in front of it and a cheat sheet standing beside it.
// - Press and hold the key (mouse, finger or Space): a short press = dot,
//   DASH_MS or longer = dash. The small round buttons tap a dot, a dash or
//   delete. A pause of LETTER_MS (or Next letter / N) ends a letter; what
//   you tapped floats over the radio as letters.
// - One secret word a day (WORDS, picked by the date), shown over the
//   radio in dots and dashes; Listen plays it. Tap it back to solve it.
// - No coins (coins only exist inside a zombie run): kept on this device
//   in MORSE_KEY ({ day, solved, days }, the camp radio's key, so today's
//   solve carries over; days = words solved so far). Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'
import { makeTouch } from './MiniHands.js'

export const MORSE_KEY = 'gayz-morse-v1'
export const DASH_MS = 250 // a press this long or longer = dash
export const LETTER_MS = 1100 // this long with no tap ends the letter
export const MAX_TEXT = 14
export const UNIT_MS = 110 // one dot when the radio plays a word
const TONE_HZ = 620
const MAX_DAYS = 99999

export const MORSE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..',
  J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.',
  S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
}
const BY_CODE = new Map(Object.entries(MORSE).map(([l, c]) => [c, l]))

// Short camp-and-world words; one a day.
export const WORDS = ['CAMP', 'SAFE', 'HELP', 'FIRE', 'WOLF', 'RAIN', 'MOON', 'STAR', 'BOAT', 'MAP', 'KEY', 'GOLD', 'SNOW', 'BEAR', 'RADIO', 'HOME', 'ROAD', 'TENT', 'SOS', 'FISH', 'TREE', 'WAVE', 'LAMP', 'ROPE', 'SUN', 'DUCK', 'BELL', 'HILL', 'NORTH', 'SOUTH', 'EAST', 'WEST', 'CAVE', 'SHIP', 'CODE', 'BRAVE', 'HERO', 'TRAIN', 'BOX', 'OWL']

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// Local day, e.g. 2026-12-7.
export function today(d = new Date()) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

// The word for a day (same all day, for everyone).
export function wordOf(day = today()) {
  let h = 7
  for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return WORDS[h % WORDS.length]
}

// '.-' -> 'A'; unknown -> '?'.
export function letterOf(code) {
  return BY_CODE.get(code) || '?'
}

// 'SOS' -> '... --- ...' (shown with · and −).
export function codeOf(word) {
  return [...word].map((l) => MORSE[l] || '').join(' ')
}

export const pretty = (code) => code.replace(/\./g, '·').replace(/-/g, '−')

export function loadMorse() {
  const out = { day: '', solved: false, days: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(MORSE_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.solved = v.solved === true
    const n = Math.floor(Number(v.days))
    out.days = Number.isFinite(n) ? Math.max(0, Math.min(MAX_DAYS, n)) : 0
    // A camp-radio solve from before `days` existed counts as one.
    if (out.solved && !out.days) out.days = 1
  } catch { /* junk: start over */ }
  return out
}

function saveMorse(v) {
  try {
    localStorage.setItem(MORSE_KEY, JSON.stringify({ day: v.day, solved: !!v.solved, days: v.days || 0 }))
  } catch { /* storage full or blocked */ }
}

export function solvedToday() {
  const v = loadMorse()
  return v.day === today() && v.solved
}

// A beep on the game's sound (follows the effects volume). -> stop().
function tone(ms = 0) {
  try {
    audioEngine.init?.()
    audioEngine.resume?.()
  } catch { /* no audio */ }
  const ctx = audioEngine.ctx
  const out = audioEngine.sfxGain
  if (!ctx || !out) return () => {}
  const now = ctx.currentTime
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = 'sine'
  o.frequency.value = TONE_HZ
  g.gain.setValueAtTime(0.0001, now)
  g.gain.exponentialRampToValueAtTime(0.18, now + 0.01)
  o.connect(g)
  g.connect(out)
  o.start(now)
  let done = false
  const stop = () => {
    if (done) return
    done = true
    const at = ctx.currentTime
    g.gain.cancelScheduledValues(at)
    g.gain.setValueAtTime(g.gain.value, at)
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.02)
    o.stop(at + 0.03)
  }
  if (ms) setTimeout(stop, ms)
  return stop
}

// ---------------------------------------------------------------- the 3D game

// The game. Tests drive it with M.dot(), M.dash(), M.down()/M.up(ms),
// M.endLetter(), M.back(), M.clear(), M.play(); M.text, M.cur, M.word.
export function makeMorse() {
  const word = wordOf()
  const M = {
    id: 'morse', title: t('mrTitle'), help: t('mgMrHelp'), view: { fp: { eye: [0, 7.2, 9.4], at: [0, 1.2, 0.2], fov: 58, turn: 0.5 } }, stage: null, t: 0,
    word, text: '', cur: '', solved: solvedToday(), won: false, timers: [], downAt: 0, stopTone: null, lit: false, gapTimer: 0,
  }
  M.lib = { MORSE, WORDS, MORSE_KEY, DASH_MS, LETTER_MS, wordOf, codeOf, letterOf, today, loadMorse, pretty }
  // First person (2026-12-12): you sit at the radio. Your right hand rests
  // on the big key's knob and presses it down while the key is held; your
  // left hand waits by the dot / dash buttons and reaches to each button
  // you press (the right hand reaches to delete).
  const tapL = makeTouch('L', { time: 0.25, push: 0.4, follow: 0.85 })
  const tapR = makeTouch('R', { time: 0.25, push: 0.4, follow: 0.85 })
  const knobAt = new THREE.Vector3()
  const restL = new THREE.Vector3()
  const tapBtn = (id) => {
    const b = btns.find((x) => x.userData.pick === id)
    if (!b) return
    b.userData.press = 0.15
    ;(id === 'back' ? tapR : tapL).touchObj(b)
  }
  let lampMat = null
  let lever = null
  let knobM = null
  let textSp = null
  let wordSp = null
  const btns = []
  const lamp = (on) => {
    M.lit = on
    if (!lampMat) return
    lampMat.color.setHex(on ? 0xff5040 : 0x552222)
    lampMat.emissive.setHex(on ? 0xcc2a14 : 0x000000)
  }
  const later = (fn, ms) => {
    const id = setTimeout(fn, ms)
    M.timers.push(id)
    return id
  }
  const check = () => {
    if (!M.text.endsWith(word) || M.solved) return
    M.solved = true
    M.won = true
    const v = loadMorse()
    saveMorse({ day: today(), solved: true, days: Math.min(MAX_DAYS, (v.day === today() && v.solved ? v.days : v.days + 1)) })
    sfx('chime')
  }
  M.endLetter = () => {
    clearTimeout(M.gapTimer)
    if (!M.cur) return
    M.text = (M.text + letterOf(M.cur)).slice(-MAX_TEXT)
    M.cur = ''
    check()
  }
  const add = (sym) => {
    if (M.cur.length >= 6) M.endLetter()
    M.cur += sym
    clearTimeout(M.gapTimer)
    M.gapTimer = later(M.endLetter, LETTER_MS)
  }
  M.dot = () => {
    tapBtn('dot')
    tone(UNIT_MS)
    add('.')
  }
  M.dash = () => {
    tapBtn('dash')
    tone(UNIT_MS * 3)
    add('-')
  }
  // The big key: press and hold.
  M.down = () => {
    if (M.downAt) return
    M.downAt = performance.now()
    clearTimeout(M.gapTimer)
    M.stopTone = tone()
    lamp(true)
  }
  M.up = (ms = performance.now() - M.downAt) => {
    if (!M.downAt) return
    M.downAt = 0
    M.stopTone?.()
    M.stopTone = null
    lamp(false)
    add(ms >= DASH_MS ? '-' : '.')
  }
  M.back = () => {
    tapBtn('back')
    if (M.cur) M.cur = M.cur.slice(0, -1)
    else M.text = M.text.slice(0, -1)
  }
  M.clear = () => {
    clearTimeout(M.gapTimer)
    M.text = ''
    M.cur = ''
  }
  // The radio plays today's word: beeps and the lamp. -> how long (ms).
  M.play = () => {
    let at = 0
    for (const [i, l] of [...word].entries()) {
      if (i) at += UNIT_MS * 3
      for (const [j, c] of [...MORSE[l]].entries()) {
        if (j) at += UNIT_MS
        const len = c === '.' ? UNIT_MS : UNIT_MS * 3
        later(() => {
          tone(len)
          lamp(true)
        }, at)
        later(() => lamp(false), at + len)
        at += len
      }
    }
    return at
  }
  M.pick = (d) => {
    if (d === 'dot') M.dot()
    else if (d === 'dash') M.dash()
    else if (d === 'back') M.back()
    else return false
    return true
  }
  // A press on the big key holds it down; anywhere else turns the view.
  M.steer = (x, y, phase) => {
    if (phase === 'down') {
      if (M.stage?.hit(x, y) !== 'key') return false
      M.down()
      return true
    }
    if (phase === 'up' || phase === 'cancel') M.up()
    return phase === 'move'
  }
  M.key = (e, down) => {
    if (e.code === 'Space') {
      if (down && !e.repeat) M.down()
      else if (!down) M.up()
      return true
    }
    if (!down) return e.key === '.' || e.key === '-' || e.code === 'KeyN' || e.key === 'Backspace'
    if (e.key === '.') M.dot()
    else if (e.key === '-') M.dash()
    else if (e.code === 'KeyN') M.endLetter()
    else if (e.key === 'Backspace') M.back()
    else return false
    return true
  }

  // --- the 3D radio ---
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o })
  const box = (w, h, d, m, x, y, z) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    b.position.set(x, y, z)
    b.castShadow = true
    b.receiveShadow = true
    return b
  }
  const cheatSheet = () => {
    const cv = document.createElement('canvas')
    cv.width = 512
    cv.height = 640
    const ctx = cv.getContext('2d')
    ctx.fillStyle = '#f4ecd8'
    ctx.fillRect(0, 0, 512, 640)
    ctx.strokeStyle = '#8a6a3a'
    ctx.lineWidth = 8
    ctx.strokeRect(4, 4, 504, 632)
    ctx.fillStyle = '#2a1e10'
    ctx.textBaseline = 'middle'
    Object.entries(MORSE).forEach(([l, c], i) => {
      const col = i < 13 ? 0 : 1
      const row = i % 13
      const x = 34 + col * 246
      const y = 40 + row * 46
      ctx.font = 'bold 34px system-ui, sans-serif'
      ctx.fillText(l, x, y)
      ctx.font = 'bold 36px system-ui, sans-serif'
      ctx.fillText(pretty(c), x + 44, y)
    })
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    return tex
  }
  M.build = (stage) => {
    M.stage = stage
    const root = stage.root
    const wood = mat(0x7a4e2a, { roughness: 0.75 })
    const body = mat(0x3c4a3a, { roughness: 0.55 })
    const metal = mat(0xb8b8b8, { metalness: 0.7, roughness: 0.3 })
    const dark = mat(0x1e1e1e, { roughness: 0.8 })
    const brass = mat(0xc9a13a, { metalness: 0.8, roughness: 0.3 })
    // The radio: a wooden-edged box, a speaker grille, a dial, two knobs, the lamp.
    root.add(box(5.4, 2.8, 2.3, body, 0, 1.4, -1.4))
    root.add(box(5.6, 0.25, 2.5, wood, 0, 2.9, -1.4), box(5.6, 0.25, 2.5, wood, 0, 0.12, -1.4))
    const grille = box(2.2, 1.7, 0.05, dark, -1.3, 1.45, -0.22)
    root.add(grille)
    for (let i = 0; i < 6; i++) root.add(box(2.1, 0.06, 0.04, metal, -1.3, 0.75 + i * 0.28, -0.18))
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.55, 32), mat(0xf4ecd8))
    dial.position.set(1.3, 1.9, -0.24)
    const needle = box(0.04, 0.5, 0.02, mat(0xc0392b), 1.3, 2, -0.22)
    needle.rotation.z = -0.5
    root.add(dial, needle)
    for (const x of [0.9, 1.7]) {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.2, 16), metal)
      knob.rotation.x = Math.PI / 2
      knob.position.set(x, 0.8, -0.15)
      root.add(knob)
    }
    lampMat = mat(0x552222, { emissive: 0x000000 })
    const lampM = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 10), lampMat)
    lampM.position.set(2.3, 2.45, -0.25)
    root.add(lampM)
    const aerial = box(0.06, 3.2, 0.06, metal, 2, 4.4, -2)
    aerial.rotation.z = -0.3
    root.add(aerial)
    // The big tapping key: a brass lever on a dark base, a black knob.
    const base = box(2.4, 0.3, 1.6, dark, 0, 0.15, 2.3)
    lever = new THREE.Group()
    lever.position.set(0, 0.45, 1.6) // pivots at the back
    const arm = box(0.4, 0.18, 2.1, brass, 0, 0, 0.95)
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 20), dark)
    knob.position.set(0, 0.2, 1.8)
    knob.castShadow = true
    knobM = knob
    lever.add(arm, knob)
    const keyG = new THREE.Group()
    keyG.add(base, lever)
    stage.pickable(keyG, 'key')
    root.add(keyG)
    // Small round buttons: dot, dash, delete.
    for (const [x, id, text] of [[-3.8, 'dot', '·'], [-2.5, 'dash', '−'], [3, 'back', '⌫']]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.3, 24), mat(id === 'back' ? 0x8a3a2a : 0x3a5a8a))
      b.position.set(x, 0.15, 2.4)
      b.castShadow = true
      stage.pickable(b, id)
      root.add(b)
      btns.push(b)
      const sp = textSprite(text, { w: 128, h: 96, size: 80, back: null, scale: 0.9 })
      sp.position.set(x, 0.95, 2.4)
      root.add(sp)
    }
    // The cheat sheet on a little stand beside the radio.
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(3, 3.75), new THREE.MeshStandardMaterial({ map: cheatSheet(), roughness: 0.9 }))
    sheet.position.set(5, 2.1, -0.6)
    sheet.rotation.set(-0.15, -0.55, 0)
    const stand = box(0.15, 1.8, 0.15, wood, 5.1, 0.9, -0.9)
    root.add(sheet, stand)
    // What you tapped, and today's word in dots and dashes, over the radio.
    textSp = textSprite('', { w: 768, h: 120, size: 76, back: 'rgba(0, 0, 0, 0.55)', scale: 5 })
    textSp.position.set(0, 4.55, -1.4)
    wordSp = textSprite('', { w: 768, h: 96, size: 52, back: null, scale: 6 })
    wordSp.position.set(0, 3.5, -1.4)
    root.add(textSp, wordSp)
    stage.buttons([{ label: `▶ ${t('mrListen')}`, act: () => M.play() }, { label: t('mrNext'), act: () => M.endLetter() }, { label: t('mrClear'), act: () => M.clear() }])
  }

  M.update = (dt) => {
    M.t += dt
    if (!M.stage) return
    // The lever dips while the key is down (or the radio plays).
    const target = M.downAt || M.lit ? 0.12 : 0
    lever.rotation.x += (target - lever.rotation.x) * Math.min(1, dt * 30)
    for (const b of btns) {
      b.userData.press = Math.max(0, (b.userData.press || 0) - dt)
      b.position.y = b.userData.press > 0 ? 0.07 : 0.15
    }
    // Your hands (see the note up top).
    const hands = M.stage.hands
    if (hands && !tapR.step(M.stage, dt)) {
      knobM.updateMatrixWorld()
      knobAt.set(0, 0.2, 0)
      knobM.localToWorld(knobAt)
      hands.aim('R', knobAt, M.stage.camera, 0.9)
      hands.set('R', { push: M.downAt ? 0.42 : 0.25 })
    }
    if (hands && !tapL.step(M.stage, dt)) {
      restL.set(-3.15, 0.3, 3.1)
      M.stage.root.localToWorld(restL)
      hands.aim('L', restL, M.stage.camera, 0.75)
      hands.set('L', { push: 0.1 })
    }
    const shown = `${M.text}${M.cur ? ` ${pretty(M.cur)}` : ''}`
    textSp.setText(shown || '…', M.won ? '#7dff8a' : '#ffd23f')
    wordSp.setText(pretty(codeOf(word)), '#ffffff')
    const status = M.won ? t('mgMrWin') : M.solved ? t('mgMrSolved') : t('mgMrGoal')
    M.stage.note(`${t('mrToday')} ${pretty(codeOf(word))}  ·  ${status}`)
  }
  M.dispose = () => {
    // (Everything still in the scene is freed by the stage.)
    for (const id of M.timers) clearTimeout(id)
    M.timers = []
    M.stopTone?.()
    M.downAt = 0
    M.stage = null
    lampMat = lever = knobM = textSp = wordSp = null
  }
  return M
}

// The card's line: today's word solved or not, and how many so far.
export function morseCard() {
  const v = loadMorse()
  return t(v.day === today() && v.solved ? 'mgMrCardDone' : 'mgMrCard', { n: v.days })
}
