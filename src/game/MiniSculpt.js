// Ice Sculpting in the Minigames tab (2026-12-14, nineteenth idea list #3,
// Gaymi: "chisel a big ice block to match a shown shape - zombie head,
// fish, star; score = how close"). First person, like every minigame.
//
// - A big block of ice stands on the table: COLS x ROWS columns, each
//   DEPTH cubes deep. A picture card beside it shows the shape to carve.
// - Tap the ice to chip the front cube off that column; hold and drag to
//   chip every column you pass (once per stroke). Undo puts the last
//   stroke back. Done scores it.
// - The picture has three shades: solid ice (keep both cubes), carved-in
//   (take only the front cube - eyes, mouth, gills) and empty (take all).
//   Each column scores 1 - |kept - wanted| / DEPTH; the score is how far
//   you got from the untouched block (0%) to a perfect match (100%).
// - Shape picks: Zombie head, Fish, Star, and Free carve (the Custom one:
//   no picture, no score - carve what you like).
// - No coins (coins only exist inside a zombie run): the best score per
//   shape and how many sculptures you've made stay on this device in
//   SCULPT_KEY, untrusted when read, written once per finished block.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'
import { makeTouch } from './MiniHands.js'

export const SCULPT_KEY = 'gayz-icesculpt-v1'
export const COLS = 12
export const ROWS = 12
export const DEPTH = 2
export const UNDO_MAX = 30
const MAX_N = 99999
const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// The shapes, top row first. '#' = keep both cubes, '+' = carve the front
// cube only, '.' = carve it all away.
export const SHAPES = {
  head: [
    '............',
    '..#.##.##...',
    '..########..',
    '..########..',
    '..#++##++#..',
    '..#++##++#..',
    '..########..',
    '..##++++##..',
    '..########..',
    '....####....',
    '....####....',
    '...######...',
  ],
  fish: [
    '............',
    '............',
    '....##......',
    '..#####....#',
    '.#######..##',
    '##+########.',
    '###########.',
    '.#######..##',
    '..#####....#',
    '............',
    '............',
    '............',
  ],
  star: [
    '.....##.....',
    '.....##.....',
    '....####....',
    '############',
    '.##########.',
    '..########..',
    '...######...',
    '...######...',
    '..###..###..',
    '..##....##..',
    '.##......##.',
    '............',
  ],
}
export const SHAPE_IDS = ['head', 'fish', 'star', 'free']

export function loadSculpt() {
  const out = { best: { head: 0, fish: 0, star: 0 }, made: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(SCULPT_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    const b = v.best && typeof v.best === 'object' ? v.best : {}
    for (const id of Object.keys(out.best)) out.best[id] = n(b[id], 100)
    out.made = n(v.made, MAX_N)
  } catch { /* junk: start over */ }
  return out
}

function saveSculpt(v) {
  try { localStorage.setItem(SCULPT_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// The wanted cubes per column (0, 1 or 2) for a shape; null for Free carve.
export function targetOf(shape) {
  const rows = SHAPES[shape]
  if (!rows) return null
  const out = new Uint8Array(COLS * ROWS)
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const ch = rows[r][c]
      out[r * COLS + c] = ch === '#' ? DEPTH : ch === '+' ? 1 : 0
    }
  }
  return out
}

export function newBlock(shape = 'head') {
  return { shape, kept: new Uint8Array(COLS * ROWS).fill(DEPTH), strokes: [], chips: 0, done: false, score: -1 }
}

// Chip the front cube off column k. -> true if there was ice to chip.
export function chip(B, k) {
  if (B.done || k < 0 || k >= COLS * ROWS || B.kept[k] <= 0) return false
  B.kept[k]--
  B.chips++
  return true
}

// Put the last stroke back. -> how many cubes came back.
export function undo(B) {
  if (B.done) return 0
  const s = B.strokes.pop()
  if (!s) return 0
  for (const k of s) B.kept[k] = Math.min(DEPTH, B.kept[k] + 1)
  return s.length
}

// How alike the block and the shape are, 0..1 (1 = the same).
export function matchOf(kept, tgt) {
  let sum = 0
  for (let k = 0; k < kept.length; k++) sum += 1 - Math.abs(kept[k] - tgt[k]) / DEPTH
  return sum / kept.length
}

// The score, 0..100: 0 = the untouched block, 100 = a perfect match.
export function scoreOf(kept, tgt) {
  const m0 = matchOf(new Uint8Array(kept.length).fill(DEPTH), tgt)
  const m = matchOf(kept, tgt)
  return Math.round(100 * Math.max(0, Math.min(1, (m - m0) / (1 - m0))))
}

// ---------------------------------------------------------------- the 3D game

export const CUBE = 0.42 // a cube's side in 3D
const BASE_Y = 0.32 // the block stands on a wooden plinth this tall
const PIC = 2.3 // the picture card's side
const SHAPE_KEY = { head: 'mgIsHead', fish: 'mgIsFish', star: 'mgIsStar', free: 'mgIsFree' }

export function makeSculpt() {
  const G = {
    id: 'sculpt', title: t('mgIsTitle'), help: t('mgIsHelp'),
    view: { fp: { eye: [0.4, 4.6, 9.6], at: [-0.8, 2.5, 0], fov: 56, turn: 0.5 }, fitMax: 2.2 },
    stage: null, B: newBlock('head'), tgt: targetOf('head'), line: '', clock: 0,
  }
  G.lib = { SCULPT_KEY, COLS, ROWS, DEPTH, SHAPES, SHAPE_IDS, targetOf, newBlock, chip, undo, matchOf, scoreOf, loadSculpt }
  // First person: you stand at the table in front of the block. Your
  // right hand holds a chisel and reaches to every column you chip; your
  // left hand holds a little mallet and taps with each chip.
  const reach = makeTouch('R', { time: 0.22, push: 0.5, follow: 0.85 })
  let tapT = 0 // the mallet's tap, counting down
  const cubes = [] // column k -> [front, back] meshes
  const chips = [] // flying ice bits: { m, v, t }
  let picTex = null
  let picCtx = null
  let doneSp = null
  let iceMat = null
  let chiselG = null
  let malletG = null
  const colAt = (k) => ({ x: ((k % COLS) - (COLS - 1) / 2) * CUBE, y: BASE_Y + (ROWS - 1 - Math.floor(k / COLS) + 0.5) * CUBE })
  const shapeName = (id) => t(SHAPE_KEY[id] || 'mgIsFree')

  // Draw the shape on the picture card (a small canvas).
  const drawPic = () => {
    if (!picCtx) return
    const ctx = picCtx
    const S = 256
    ctx.fillStyle = '#f4efe2'
    ctx.fillRect(0, 0, S, S)
    const pad = 22
    const cell = (S - pad * 2) / COLS
    if (!G.tgt) {
      ctx.fillStyle = '#3a5f7a'
      ctx.font = 'bold 34px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(shapeName('free'), S / 2, S / 2, S - 20)
    } else {
      for (let k = 0; k < COLS * ROWS; k++) {
        const v = G.tgt[k]
        if (!v) continue
        ctx.fillStyle = v === DEPTH ? '#6fb6e8' : '#2c6c9e'
        ctx.fillRect(pad + (k % COLS) * cell, pad + Math.floor(k / COLS) * cell, cell + 0.5, cell + 0.5)
      }
    }
    ctx.strokeStyle = '#7a4f2c'
    ctx.lineWidth = 10
    ctx.strokeRect(5, 5, S - 10, S - 10)
    if (picTex) picTex.needsUpdate = true
  }

  const show = () => {
    const B = G.B
    const next = SHAPE_IDS[(SHAPE_IDS.indexOf(B.shape) + 1) % SHAPE_IDS.length]
    G.stage?.buttons([
      { label: t('mgIsShape', { s: shapeName(next) }), act: () => G.newBlock(next) },
      { label: t('mgIsUndo'), act: () => G.undo() },
      B.done ? { label: t('mgIsAgain'), act: () => G.newBlock(B.shape), on: true } : { label: t('mgIsDone'), act: () => G.finish() },
    ])
  }

  G.newBlock = (shape = G.B.shape) => {
    if (!SHAPE_IDS.includes(shape)) return false
    G.B = newBlock(shape)
    G.tgt = targetOf(shape)
    G.line = ''
    stroke = null
    drawPic()
    redraw()
    show()
    return true
  }

  // Chip column k (part of the stroke going on, or a stroke of its own).
  let stroke = null // { seen: Set, ks: [] }
  G.chip = (k) => {
    if (stroke?.seen.has(k)) return false
    const front = G.B.kept[k] === DEPTH
    if (!chip(G.B, k)) return false
    if (stroke) {
      stroke.seen.add(k)
      stroke.ks.push(k)
    } else {
      G.B.strokes.push([k])
      if (G.B.strokes.length > UNDO_MAX) G.B.strokes.shift()
    }
    const m = cubes[k]?.[front ? 0 : 1]
    if (m) {
      reach.touchObj(m)
      flyChip(m)
    }
    tapT = 0.18
    sfx('clank')
    redrawCol(k)
    return true
  }
  const endStroke = () => {
    if (stroke?.ks.length) {
      G.B.strokes.push(stroke.ks)
      if (G.B.strokes.length > UNDO_MAX) G.B.strokes.shift()
    }
    stroke = null
  }
  G.undo = () => {
    endStroke()
    const n = undo(G.B)
    if (n) {
      redraw()
      sfx('thud')
    }
    return n
  }

  // Done: score it (or, Free carve, just count it) and keep it.
  G.finish = () => {
    const B = G.B
    if (B.done) return -1
    endStroke()
    B.done = true
    const v = loadSculpt()
    v.made = Math.min(MAX_N, v.made + 1)
    if (G.tgt) {
      B.score = scoreOf(B.kept, G.tgt)
      const best = B.score > (v.best[B.shape] || 0)
      if (best) v.best[B.shape] = B.score
      G.line = t('mgIsScore', { n: B.score }) + (best ? ` ${t('mgIsBest')}` : '')
      doneSp?.setText(t('mgIsScoreBig', { n: B.score }))
    } else {
      G.line = t('mgIsFreeDone')
      doneSp?.setText(t('mgIsLovely'))
    }
    saveSculpt(v)
    sfx('chime')
    show()
    return B.score
  }

  // Tap or drag on the ice chips it; a press off the ice turns the view.
  const presses = new Set()
  const colUnder = (x, y) => {
    const d = G.stage?.hit(x, y)
    return d && typeof d.k === 'number' ? d.k : -1
  }
  G.steer = (x, y, phase, id) => {
    if (phase === 'down') {
      if (G.B.done) return false
      const k = colUnder(x, y)
      if (k < 0) return false
      presses.add(id)
      stroke = { seen: new Set(), ks: [] }
      G.chip(k)
      return true
    }
    if (phase === 'move' && presses.has(id)) {
      const k = colUnder(x, y)
      if (k >= 0) G.chip(k)
      return true
    }
    if ((phase === 'up' || phase === 'cancel') && presses.has(id)) {
      presses.delete(id)
      endStroke()
    }
    return false
  }
  G.key = (e, down) => {
    if (e.code === 'Enter') {
      if (down && !e.repeat) {
        if (G.B.done) G.newBlock()
        else G.finish()
      }
      return true
    }
    if (e.code === 'KeyZ' || e.code === 'Backspace') {
      if (down && !e.repeat) G.undo()
      return true
    }
    return false
  }

  // --- drawing ---

  const redrawCol = (k) => {
    const pair = cubes[k]
    if (!pair) return
    const n = G.B.kept[k]
    pair[0].visible = n >= DEPTH
    pair[1].visible = n >= 1
  }
  function redraw() {
    for (let k = 0; k < cubes.length; k++) redrawCol(k)
    if (doneSp) doneSp.visible = G.B.done
  }

  // A small ice bit flies off a chipped cube and falls.
  let chipGeo = null
  function flyChip(from) {
    if (!G.stage || !chipGeo) return
    let c = chips.find((x) => x.t <= 0)
    if (!c) {
      if (chips.length >= 24) c = chips[0]
      else {
        c = { m: new THREE.Mesh(chipGeo, iceMat), v: new THREE.Vector3(), t: 0 }
        G.stage.root.add(c.m)
        chips.push(c)
      }
    }
    c.m.position.copy(from.position)
    c.m.position.z += CUBE * 0.6
    c.v.set((Math.random() - 0.5) * 3, 1.5 + Math.random() * 1.5, 1.5 + Math.random())
    c.t = 0.9
    c.m.visible = true
  }

  G.build = (stage) => {
    G.stage = stage
    const root = stage.root
    // The wooden plinth under the block.
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a4f2c, roughness: 0.85 })
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(COLS * CUBE + 0.6, BASE_Y, DEPTH * CUBE + 0.8), wood)
    plinth.position.y = BASE_Y / 2
    plinth.castShadow = plinth.receiveShadow = true
    root.add(plinth)
    // The ice: one mesh per cube, all sharing a shape and a look.
    iceMat = new THREE.MeshPhysicalMaterial({ color: 0xcdeeff, roughness: 0.12, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.86 })
    const geo = new THREE.BoxGeometry(CUBE * 0.985, CUBE * 0.985, CUBE * 0.985)
    for (let k = 0; k < COLS * ROWS; k++) {
      const p = colAt(k)
      const pair = []
      for (let d = 0; d < DEPTH; d++) {
        const m = new THREE.Mesh(geo, iceMat)
        m.position.set(p.x, p.y, ((DEPTH - 1) / 2 - d) * CUBE)
        m.castShadow = true
        stage.pickable(m, { k })
        root.add(m)
        pair.push(m)
      }
      cubes.push(pair)
    }
    chipGeo = new THREE.BoxGeometry(CUBE * 0.35, CUBE * 0.35, CUBE * 0.35)
    // The picture card on a little stand, to the left, turned to you.
    const cv = document.createElement('canvas')
    cv.width = cv.height = 256
    picCtx = cv.getContext('2d')
    picTex = new THREE.CanvasTexture(cv)
    picTex.colorSpace = THREE.SRGBColorSpace
    const card = new THREE.Mesh(new THREE.PlaneGeometry(PIC, PIC), new THREE.MeshStandardMaterial({ map: picTex, roughness: 0.9 }))
    const stand = new THREE.Group()
    stand.position.set(-COLS * CUBE / 2 - 1.3, 0, 2.2)
    stand.rotation.y = 0.55
    card.position.y = 0.35 + PIC / 2
    card.rotation.x = -0.12
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.16), wood)
    leg.position.y = 0.25
    leg.castShadow = card.castShadow = true
    stand.add(card, leg)
    root.add(stand)
    G.card = card
    doneSp = textSprite('', { w: 512, h: 112, size: 60, back: null, scale: 4.2 })
    doneSp.position.set(0, BASE_Y + ROWS * CUBE + 0.9, 0.6)
    root.add(doneSp)
    // Your tools (in your hands' own space: -y points out along the arm).
    const steel = new THREE.MeshStandardMaterial({ color: 0xb8c2cc, metalness: 0.7, roughness: 0.3 })
    const handle = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.8 })
    chiselG = new THREE.Group()
    const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.07, 10), handle)
    ch.position.y = -0.02
    const cb = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.07, 0.007), steel)
    cb.position.y = -0.085
    chiselG.add(ch, cb)
    chiselG.rotation.x = -0.5
    malletG = new THREE.Group()
    const mh = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 8), handle)
    mh.position.y = -0.04
    const mhead = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.06, 12), handle)
    mhead.rotation.z = Math.PI / 2
    mhead.position.y = -0.095
    malletG.add(mh, mhead)
    malletG.rotation.x = -0.4
    drawPic()
    redraw()
    show()
  }

  const leftAt = new THREE.Vector3()
  G.update = (dt) => {
    G.clock += dt
    tapT = Math.max(0, tapT - dt)
    for (const c of chips) {
      if (c.t <= 0) continue
      c.t -= dt
      c.v.y -= 9.8 * dt
      c.m.position.addScaledVector(c.v, dt)
      c.m.rotation.x += dt * 6
      c.m.visible = c.t > 0
    }
    if (!G.stage) return
    const hands = G.stage.hands
    if (hands) {
      hands.hold('R', chiselG)
      hands.hold('L', malletG)
      if (!reach.step(G.stage, dt)) hands.set('R', { x: 0.55, y: -0.62, push: 0.12 })
      // The mallet follows the chisel a little and taps on each chip.
      leftAt.set(-1.2, BASE_Y + ROWS * CUBE * 0.45, 0.8)
      G.stage.root.localToWorld(leftAt)
      hands.aim('L', leftAt, G.stage.camera, 0.55)
      hands.set('L', { push: tapT > 0 ? 0.55 : 0.1 })
    }
    const B = G.B
    let msg = G.line
    if (!msg) msg = G.tgt ? t('mgIsNote', { s: shapeName(B.shape), n: B.chips }) : t('mgIsFreeNote', { n: B.chips })
    const best = loadBestCached(B.shape)
    G.stage.note(best ? `${msg}  ·  ${t('mgBest', { n: `${best}%` })}` : msg)
  }
  // The best score is read once per shape change / finish, not every frame.
  let bestFor = null
  let bestVal = 0
  let bestAt = -1
  function loadBestCached(shape) {
    if (shape === 'free') return 0
    if (bestFor !== shape || bestAt !== G.B.done) {
      bestFor = shape
      bestAt = G.B.done
      bestVal = loadSculpt().best[shape] || 0
    }
    return bestVal
  }

  G.dispose = () => {
    presses.clear()
    chiselG = malletG = null
    G.stage = null
    cubes.length = 0
    chips.length = 0
    picCtx = picTex = doneSp = iceMat = chipGeo = null
  }
  return G
}

// The card's line: the best score of any shape, or not yet.
export function sculptCard() {
  const v = loadSculpt()
  const best = Math.max(...Object.values(v.best))
  return v.made ? t('mgIsCard', { n: best, m: v.made }) : t('mgIsCardNone')
}
