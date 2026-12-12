// Bubble Wrap in the Minigames tab, in 3D (2026-12-12, batch 10 of the
// Minigames move - docs/notes/minigames.md). It used to be an inventory
// item with a flat pop-up (BubbleWrap.js, 2026-12-06); the rules are the
// same. The item left the Shop and ITEMS (sheets still in a save are
// dropped on load; their coins are not refunded).
//
// - A sheet of COLS x ROWS clear bubbles lies on the table. Tap one to pop
//   it, or hold and drag across the sheet to pop every bubble you pass.
//   Space / Enter pops the next one in order.
// - Pops close together (within COMBO_S) build a combo; the best shows.
// - One LUCKY bubble per sheet flashes gold when popped.
// - Sheets never run out here: New sheet (or Space on a finished one).
// - No coins (coins only exist inside a zombie run): kept on this device in
//   WRAP_KEY ({ popped, sheets, fastest (s), combo }, the item's key, so old
//   progress carries over), untrusted when read, written once per sheet.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'
import { makeTouch } from './MiniHands.js'

export const WRAP_KEY = 'gayz-bubblewrap-v1'
export const COLS = 6
export const ROWS = 8
export const COMBO_S = 0.6
const MAX_N = 9999999
const MAX_S = 9999
const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export function loadWrap() {
  const out = { popped: 0, sheets: 0, fastest: 0, combo: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(WRAP_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.popped = n(v.popped, MAX_N)
    out.sheets = n(v.sheets, MAX_N)
    out.fastest = n(v.fastest, MAX_S)
    out.combo = n(v.combo, COLS * ROWS)
  } catch { /* junk: start over */ }
  return out
}

function saveWrap(v) {
  try { localStorage.setItem(WRAP_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

export function newSheet(rand = Math.random) {
  return { popped: new Array(COLS * ROWS).fill(false), left: COLS * ROWS, lucky: Math.floor(rand() * COLS * ROWS), combo: 0, best: 0, lastAt: -1e9, time: 0, done: false }
}

// Pop bubble i at time `now` (s). -> 0 nothing, 1 popped, 2 popped the lucky one.
export function pop(S, i, now) {
  if (S.done || i < 0 || i >= COLS * ROWS || S.popped[i]) return 0
  S.popped[i] = true
  S.left--
  S.combo = now - S.lastAt <= COMBO_S ? S.combo + 1 : 1
  S.lastAt = now
  S.best = Math.max(S.best, S.combo)
  if (S.left <= 0) S.done = true
  return i === S.lucky ? 2 : 1
}

// The next bubble still whole (Space / Enter), or -1.
export function nextBubble(S) {
  return S.popped.indexOf(false)
}

// ---------------------------------------------------------------- the 3D game

export const GAP = 1.15 // bubble to bubble in 3D
const R = 0.46 // a bubble's size
const PUFF_S = 0.35

export function makeWrap(rand = Math.random) {
  const G = {
    id: 'wrap', title: t('bwTitle'), help: t('mgBwHelp'), view: { fp: { eye: [0, 8.4, 8.2], at: [0, 0, 0.5], fov: 60, turn: 0.5 } }, stage: null, clock: 0,
    S: newSheet(rand), best: loadWrap(), puffs: [], line: '', lucky: 0,
  }
  G.lib = { WRAP_KEY, COLS, ROWS, COMBO_S, GAP, newSheet, pop, nextBubble, loadWrap }
  // First person (2026-12-12): you stand at the table, looking down at
  // the sheet. Your left hand holds the sheet's front-left corner; your
  // right hand waits low at the side and pokes each bubble that pops (a
  // tap, a drag or Space), so it follows your finger along a drag.
  const poke = makeTouch('R', { time: 0.25, push: 0.45, follow: 0.9 })
  const cornerAt = new THREE.Vector3()
  const bubbles = [] // i -> mesh
  let shared = null // the whole and lucky-flash materials
  let doneSp = null
  const at = (i) => ({ x: (i % COLS - (COLS - 1) / 2) * GAP, z: (Math.floor(i / COLS) - (ROWS - 1) / 2) * GAP })
  const finished = () => {
    const S = G.S
    const v = loadWrap()
    v.sheets = Math.min(MAX_N, v.sheets + 1)
    v.popped = Math.min(MAX_N, v.popped + COLS * ROWS)
    const secs = Math.max(1, Math.round(S.time))
    const fastest = !v.fastest || secs < v.fastest
    if (fastest) v.fastest = secs
    v.combo = Math.max(v.combo, S.best)
    G.best = v
    saveWrap(v)
    sfx('chime')
    G.line = t('bwWinNoPay', { s: secs }) + (fastest ? ` ${t('bwFastest')}` : '')
    show()
  }
  // Pop bubble i. -> what pop() said.
  G.pop = (i) => {
    const k = pop(G.S, i, G.clock)
    if (!k) return 0
    sfx('pop')
    poke.touchObj(bubbles[i])
    G.puffs.push({ i, t: 0, lucky: k === 2 })
    if (k === 2) {
      G.lucky += 1
      sfx('chime')
      G.line = t('mgBwLucky')
    }
    if (G.S.done) finished()
    return k
  }
  G.again = () => {
    G.S = newSheet(rand)
    G.puffs = []
    G.line = ''
    show()
    return true
  }
  G.step = (dt) => {
    G.clock += dt
    if (!G.S.done && G.S.left < COLS * ROWS) G.S.time += dt
    for (const p of G.puffs) p.t += dt
    G.puffs = G.puffs.filter((p) => p.t < PUFF_S)
  }
  // Press on a bubble and drag: every bubble you pass pops. A press off the
  // sheet turns the view.
  const presses = new Set()
  const bubbleAt = (x, y) => {
    const d = G.stage?.hit(x, y)
    return d && typeof d.b === 'number' ? d.b : -1
  }
  G.steer = (x, y, phase, id) => {
    if (phase === 'down') {
      const d = G.stage?.hit(x, y)
      if (!d || (typeof d.b !== 'number' && d !== 'sheet')) return false
      presses.add(id)
      if (typeof d.b === 'number') G.pop(d.b)
      return true
    }
    if (phase === 'move' && presses.has(id)) {
      G.pop(bubbleAt(x, y))
      return true
    }
    if (phase === 'up' || phase === 'cancel') presses.delete(id)
    return false
  }
  G.key = (e, down) => {
    if (e.code !== 'Space' && e.code !== 'Enter') return false
    if (down && !e.repeat) {
      if (G.S.done) G.again()
      else G.pop(nextBubble(G.S))
    }
    return true
  }
  const show = () => G.stage?.buttons([{ label: t('bwNew'), act: () => G.again(), on: G.S.done }])

  // --- the 3D sheet ---
  G.build = (stage) => {
    G.stage = stage
    const root = stage.root
    const w = COLS * GAP + 0.4
    const d = ROWS * GAP + 0.4
    const sheet = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), new THREE.MeshStandardMaterial({ color: 0xd6ecfa, transparent: true, opacity: 0.55, roughness: 0.25 }))
    sheet.position.y = 0.02
    sheet.receiveShadow = true
    stage.pickable(sheet, 'sheet')
    root.add(sheet)
    const geo = new THREE.SphereGeometry(R, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2)
    shared = {
      whole: new THREE.MeshPhysicalMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.55, roughness: 0.05, clearcoat: 1 }),
      flat: new THREE.MeshStandardMaterial({ color: 0xbcd8ea, transparent: true, opacity: 0.4, roughness: 0.7 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0x8a6a00, transparent: true, opacity: 0.9 }),
    }
    for (let i = 0; i < COLS * ROWS; i++) {
      const m = new THREE.Mesh(geo, shared.whole)
      const p = at(i)
      m.position.set(p.x, 0.04, p.z)
      m.castShadow = true
      stage.pickable(m, { b: i })
      root.add(m)
      bubbles.push(m)
    }
    doneSp = textSprite(t('bwDone'), { w: 512, h: 112, size: 64, back: null, scale: 5 })
    doneSp.position.set(0, 2.4, 0)
    root.add(doneSp)
    show()
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    const S = G.S
    const puff = new Map(G.puffs.map((p) => [p.i, p]))
    for (let i = 0; i < bubbles.length; i++) {
      const m = bubbles[i]
      const p = puff.get(i)
      if (!S.popped[i]) {
        m.material = shared.whole
        m.scale.set(1, 1, 1)
      } else if (p) {
        // A quick puff: it bulges, then goes flat.
        const k = p.t / PUFF_S
        m.material = p.lucky ? shared.gold : shared.whole
        const s = 1 + Math.sin(k * Math.PI) * 0.35
        m.scale.set(s, Math.max(0.08, 1 - k), s)
      } else {
        m.material = shared.flat
        m.scale.set(0.9, 0.08, 0.9)
      }
    }
    const parts = [t('bwLeft', { n: S.left })]
    if (S.combo > 1 && G.clock - S.lastAt <= COMBO_S) parts.push(t('bwCombo', { n: S.combo }))
    else if (G.best.combo) parts.push(t('bwBestCombo', { n: G.best.combo }))
    doneSp.visible = S.done
    // Your hands (see the note up top).
    const hands = G.stage.hands
    if (hands) {
      if (!poke.step(G.stage, dt)) hands.set('R', { x: 0.7, y: -0.8, push: 0.1 })
      cornerAt.set(-(COLS * GAP + 0.4) / 2, 0.05, (ROWS * GAP + 0.4) / 2)
      G.stage.root.localToWorld(cornerAt)
      hands.aim('L', cornerAt, G.stage.camera, 0.85)
      hands.set('L', { push: 0.15 })
    }
    parts.push(G.line || t('mgBwNote'))
    G.stage.note(parts.join('  ·  '))
  }
  G.dispose = () => {
    presses.clear()
    // (The flat / gold materials may not be on any bubble right now.)
    for (const m of Object.values(shared || {})) m.dispose()
    G.stage = null
    bubbles.length = 0
    shared = doneSp = null
  }
  return G
}

// The card's line: sheets popped and the fastest one.
export function wrapCard() {
  const v = loadWrap()
  return v.fastest ? t('mgBwCard', { n: v.sheets, s: v.fastest }) : t('mgBwCardNone')
}
