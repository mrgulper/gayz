// Morse Radio at camp (2026-12-07, the seventeenth idea list #6).
// Owned by BuildCamp (`camp.morse`), only in Play. Each player's own;
// nothing goes online. Never a light. "Just do them in order", so every
// choice is mine. Not the Zombie Radios (those are out in the world).
//
// - A little radio on a table with an aerial and a lamp, squeezed in on
//   one free block (the camp is full: openCampBlock with a smaller gap,
//   like the Souvenir Shelf).
// - Use it: a pop-up (CampScreen.js). Tap out dots and dashes: the big key
//   (short press = dot, hold DASH_MS or longer = dash), or the · and -
//   buttons. A pause of LETTER_MS (or "Next letter") ends a letter; what
//   you tapped is read back as letters. A cheat sheet shows every letter.
//   Keys: Space (hold for a dash), . and -, N = next letter, Backspace.
//   (Not Enter: Enter opens the chat everywhere.)
// - One secret word a day (WORDS, picked by the date): the radio shows it
//   in dots and dashes and can play it. Tap it back = MORSE_COINS run
//   coins, once a day.
// - Kept on this device in MORSE_KEY ({ day, solved }). Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'

export const MORSE_KEY = 'gayz-morse-v1'
export const MORSE_COINS = 15
export const DASH_MS = 250 // a press this long or longer = dash
export const LETTER_MS = 1100 // this long with no tap ends the letter
export const MAX_TEXT = 14
export const UNIT_MS = 110 // one dot when the radio plays a word
const TONE_HZ = 620
const USE_R = 1.8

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
  const out = { day: '', solved: false }
  try {
    const v = JSON.parse(localStorage.getItem(MORSE_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.solved = v.solved === true
  } catch { /* junk: start over */ }
  return out
}

function saveMorse(v) {
  try {
    localStorage.setItem(MORSE_KEY, JSON.stringify({ day: v.day, solved: !!v.solved }))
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

export class CampMorse {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.last = null
    this._lampMat = null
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
    // The camp is full: squeeze in a bit closer to the other stations.
    if (!this.spot) this.spot = openCampBlock(this.camp, closer(2), 3) || openCampBlock(this.camp, closer(2), 2.5) || openCampBlock(this.camp, closer(1), 2) || openCampBlock(this.camp, closer(1), 1.8) || openCampBlock(this.camp, closer(1), 1.6) || openCampBlock(this.camp, closer(1), 1.4)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const wood = new THREE.MeshLambertMaterial({ color: 0x7a4e2a })
    const body = new THREE.MeshLambertMaterial({ color: 0x3c4a3a })
    const metal = new THREE.MeshLambertMaterial({ color: 0x9a9a9a })
    const dark = new THREE.MeshLambertMaterial({ color: 0x1e1e1e })
    // A small table.
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.86 * B, 0.06 * B, 0.6 * B), wood)
    top.position.set(0, 0.7 * B, 0)
    g.add(top)
    for (const [x, z] of [[-0.36, -0.24], [0.36, -0.24], [-0.36, 0.24], [0.36, 0.24]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07 * B, 0.7 * B, 0.07 * B), wood)
      leg.position.set(x * B, 0.35 * B, z * B)
      g.add(leg)
    }
    // The radio: a box with a speaker grille, two knobs and a lamp.
    const radio = new THREE.Mesh(new THREE.BoxGeometry(0.6 * B, 0.36 * B, 0.32 * B), body)
    radio.position.set(0, 0.91 * B, -0.08 * B)
    g.add(radio)
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.26 * B, 0.22 * B, 0.01 * B), dark)
    grille.position.set(-0.12 * B, 0.91 * B, 0.085 * B)
    g.add(grille)
    for (const x of [0.12, 0.22]) {
      const knob = new THREE.Mesh(new THREE.BoxGeometry(0.06 * B, 0.06 * B, 0.04 * B), metal)
      knob.position.set(x * B, 0.86 * B, 0.09 * B)
      g.add(knob)
    }
    // The lamp: never a THREE.Light - only its colour changes.
    this._lampMat = new THREE.MeshLambertMaterial({ color: 0x552222, emissive: 0x000000 })
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.07 * B, 0.07 * B, 0.03 * B), this._lampMat)
    lamp.position.set(0.17 * B, 0.99 * B, 0.09 * B)
    g.add(lamp)
    const aerial = new THREE.Mesh(new THREE.BoxGeometry(0.02 * B, 0.5 * B, 0.02 * B), metal)
    aerial.position.set(0.22 * B, 1.34 * B, -0.14 * B)
    aerial.rotation.z = -0.25
    g.add(aerial)
    // The tapping key in front of the radio.
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.2 * B, 0.03 * B, 0.12 * B), dark)
    base.position.set(0, 0.745 * B, 0.18 * B)
    g.add(base)
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.04 * B, 0.03 * B, 0.12 * B), metal)
    lever.position.set(0, 0.775 * B, 0.19 * B)
    g.add(lever)
    const sign = makeLabel(t('mrSign'), 384, 44, '#ffe3a8')
    sign.scale.set(1.1 * B, 0.25 * B, 1)
    sign.position.set(0, 1.75 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
  }

  // The lamp on the 3D radio (lit while a tone plays).
  lamp(on) {
    if (!this._lampMat) return
    this._lampMat.color.setHex(on ? 0xff5040 : 0x552222)
    this._lampMat.emissive.setHex(on ? 0xaa2010 : 0x000000)
  }

  update() {}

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
    return solvedToday() ? t('mrPromptDone') : t('mrPrompt')
  }

  // The Use key (BuildCamp.use). -> true if it was the radio.
  use() {
    if (!this.near()) return false
    this.last = openMorseRadio(this.s, this)
    return true
  }

  dispose() {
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
    this.spot = null
    this._lampMat = null
  }
}

// The pop-up. Returns its state (M) so tests can drive it:
// M.dot(), M.dash(), M.down()/M.up(ms), M.endLetter(), M.back(), M.clear(),
// M.text, M.cur, M.word, M.paid.
export function openMorseRadio(s, radio = null) {
  const word = wordOf()
  const M = { word, text: '', cur: '', paid: 0, solved: solvedToday(), timers: [], downAt: 0, stopTone: null }
  const el = {}
  const lamp = (on) => {
    el.lamp?.classList.toggle('on', on)
    radio?.lamp(on)
  }
  const later = (fn, ms) => {
    const id = setTimeout(fn, ms)
    M.timers.push(id)
    return id
  }
  const render = () => {
    if (!el.out) return
    el.text.textContent = M.text
    el.cur.textContent = pretty(M.cur)
    el.status.textContent = M.paid ? t('mrWin', { n: M.paid }) : M.solved ? t('mrSolved') : t('mrGoal', { n: MORSE_COINS })
    el.status.classList.toggle('won', M.solved)
  }
  const check = () => {
    if (!M.text.endsWith(word) || M.solved) return
    M.solved = true
    const v = { day: today(), solved: true }
    saveMorse(v)
    if (s?.active) {
      s._earn?.(MORSE_COINS, 'minigames')
      s._renderHud?.()
      M.paid = MORSE_COINS
    }
    sfx('chime')
  }
  M.endLetter = () => {
    clearTimeout(M.gapTimer)
    if (!M.cur) return
    M.text = (M.text + letterOf(M.cur)).slice(-MAX_TEXT)
    M.cur = ''
    check()
    render()
  }
  const add = (sym) => {
    if (M.cur.length >= 6) M.endLetter()
    M.cur += sym
    clearTimeout(M.gapTimer)
    M.gapTimer = later(M.endLetter, LETTER_MS)
    render()
  }
  M.dot = () => {
    tone(UNIT_MS)
    add('.')
  }
  M.dash = () => {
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
    if (M.cur) M.cur = M.cur.slice(0, -1)
    else M.text = M.text.slice(0, -1)
    render()
  }
  M.clear = () => {
    clearTimeout(M.gapTimer)
    M.text = ''
    M.cur = ''
    render()
  }
  // The radio plays today's word: beeps and the lamp.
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
  const onKey = (e, down) => {
    if (e.code === 'Space') {
      if (down && !e.repeat) M.down()
      else if (!down) M.up()
    } else if (!down) return
    else if (e.key === '.') M.dot()
    else if (e.key === '-') M.dash()
    else if (e.code === 'KeyN') M.endLetter()
    else if (e.key === 'Backspace') M.back()
  }
  const onClose = () => {
    for (const id of M.timers) clearTimeout(id)
    M.timers = []
    M.stopTone?.()
    radio?.lamp(false)
  }
  M.state = openScreen(s, {
    title: t('mrTitle'),
    onKey,
    onClose,
    build(body) {
      const top = document.createElement('div')
      top.className = 'mr-word'
      top.innerHTML = `<span class="mr-label"></span><b class="mr-code"></b><button type="button" class="mr-play"></button>`
      top.querySelector('.mr-label').textContent = t('mrToday')
      top.querySelector('.mr-code').textContent = pretty(codeOf(word))
      const play = top.querySelector('.mr-play')
      play.textContent = `▶ ${t('mrListen')}`
      play.addEventListener('click', () => M.play())
      el.status = document.createElement('p')
      el.status.className = 'camp-screen-note mr-status'
      el.out = document.createElement('div')
      el.out.className = 'mr-out'
      el.lamp = document.createElement('i')
      el.lamp.className = 'mr-lamp'
      el.text = document.createElement('span')
      el.text.className = 'mr-text'
      el.cur = document.createElement('span')
      el.cur.className = 'mr-cur'
      el.out.append(el.lamp, el.text, el.cur)
      const key = document.createElement('button')
      key.type = 'button'
      key.className = 'mr-key'
      key.textContent = t('mrKey')
      key.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        key.setPointerCapture?.(e.pointerId)
        M.down()
      })
      for (const ev of ['pointerup', 'pointercancel']) key.addEventListener(ev, () => M.up())
      const row = document.createElement('div')
      row.className = 'mr-row'
      const btn = (label, fn, aria) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = label
        if (aria) b.setAttribute('aria-label', aria)
        b.addEventListener('click', fn)
        row.append(b)
      }
      btn('·', M.dot, t('mrDot'))
      btn('−', M.dash, t('mrDash'))
      btn(t('mrNext'), M.endLetter)
      btn('⌫', M.back, t('mrBack'))
      btn(t('mrClear'), M.clear)
      const help = document.createElement('p')
      help.className = 'camp-screen-note'
      help.textContent = t('mrHelp')
      const sheet = document.createElement('div')
      sheet.className = 'mr-sheet'
      sheet.innerHTML = Object.entries(MORSE).map(([l, c]) => `<span><b>${l}</b> ${pretty(c)}</span>`).join('')
      body.append(top, el.status, el.out, key, row, help, sheet)
      render()
    },
  })
  return M
}

// For tests driving the built game (`camp.morse.lib`).
CampMorse.prototype.lib = { MORSE, WORDS, MORSE_KEY, MORSE_COINS, DASH_MS, wordOf, codeOf, letterOf, today, loadMorse }
