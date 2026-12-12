// Hopscotch in the Minigames tab, in 3D (2026-12-12, batch 8 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp chalk board (CampHopscotch.js, 2026-12-05); the rules are the same.
//
// - A big chalk board on a pavement, and YOU on it (your own skin, from
//   MiniWalker.js): 8 squares - 1, 2, 3 single, 4-5 side by side, 6 single,
//   7-8 side by side. A toss bar stands at the far end.
// - Toss: a pink marker runs back and forth along the bar's 8 parts; tap
//   (click, Space or the button) to toss. The stone flies onto that part's
//   square. It must land on the square you're on (`target`, 1 first), else
//   a miss.
// - Hop: tap the squares (or keys 1-8) in order up to the top and back
//   down, skipping the stone's square - your character hops there. Step on
//   the stone's square, the wrong one, or wait longer than HOP_S on a
//   square = you wobble off (a miss). Waiting HINT_S lights up the next
//   square; the square you're on goes red as time runs out.
// - Out and back clean = that square is done, the stone goes on the next
//   one. All 8 = a win. LIVES misses and the go is over.
// - No coins (coins only exist inside a zombie run): your best (squares
//   done) and wins are kept on this device in HOP_KEY (the camp board's
//   key, so old progress carries over); the card shows your best.
//   Untrusted when read.
// First person (2026-12-12, first person batch 11): you see through your
// own eyes. The stone sits in your right hand until you toss it; while you
// hop your arms go out for balance (and shake when you wobble); at the top
// you turn round and look back down the board (game.head).
// The rules are pure (`newHop`, `toss`, `hop`, `stepHop`). Every number is
// a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'
import { makeWalker } from './MiniWalker.js'
import { REST } from './MiniHands.js'
import { DEFAULT_SKIN_DATA_URL } from './MenuAvatar3D.js'

export const HOP_KEY = 'gayz-hopscotch-v1'
export const SQUARES = 8
export const LIVES = 3
export const HOP_S = 1.6 // longest wait on one square (s)
export const HINT_S = 0.9 // then the next square lights up
export const METER_V = 0.7 // the toss marker: bar lengths a second...
export const METER_UP = 0.05 // ...plus this for each square done
export const OFF = 0.03 // the very ends of the bar miss the board
const MAX_N = 99999

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// Which row each square is on (0 = the bottom) and its side (-1 left, 1
// right, 0 middle).
export const ROWS = [null, [0, 0], [1, 0], [2, 0], [3, -1], [3, 1], [4, 0], [5, -1], [5, 1]]

// Where the toss marker (0..1 along the bar) sends the stone: a square, or
// 0 off the board.
export function landOf(p) {
  if (!(p >= OFF && p <= 1 - OFF)) return 0
  return Math.max(1, Math.min(SQUARES, Math.floor(p * SQUARES) + 1))
}

// The hops for a stone on `stone`: up to the top, turn round, back down,
// never on the stone's square.
export function pathFor(stone) {
  const up = []
  for (let n = 1; n <= SQUARES; n++) if (n !== stone) up.push(n)
  return up.concat(up.slice(0, -1).reverse())
}

// A go: target = the square the stone must land on next (9 = all done);
// stone = where it lies (0 = in my hand); phase toss | hop | over | won;
// path + i = the hops and how many done; at = the square I'm on (0 = off
// the board); wait = s on this square; meter + dir = the toss marker.
export function newHop() {
  return { target: 1, stone: 0, phase: 'toss', path: [], i: 0, at: 0, wait: 0, lives: LIVES, misses: 0, meter: 0, dir: 1 }
}

function miss(S, why) {
  S.lives -= 1
  S.misses += 1
  S.stone = 0
  S.at = 0
  S.path = []
  S.i = 0
  S.wait = 0
  S.phase = S.lives <= 0 ? 'over' : 'toss'
  return why
}

// A toss with the marker at `p` (0..1). -> { ok, sq } (sq 0 = off the board).
export function toss(S, p = S.meter) {
  if (S.phase !== 'toss') return null
  const sq = landOf(p)
  if (sq !== S.target) {
    miss(S, 'toss')
    return { ok: false, sq }
  }
  S.stone = sq
  S.phase = 'hop'
  S.path = pathFor(sq)
  S.i = 0
  S.at = 0
  S.wait = 0
  return { ok: true, sq }
}

// The square I should hop on next (0 = none).
export function nextSquare(S) {
  return S.phase === 'hop' ? S.path[S.i] || 0 : 0
}

// A hop onto square `n`. -> 'ok' | 'square' (that square done) | 'win' |
// 'stone' | 'wrong' (both a miss) | null (not hopping).
export function hop(S, n) {
  if (S.phase !== 'hop') return null
  if (n === S.stone) return miss(S, 'stone')
  if (n !== S.path[S.i]) return miss(S, 'wrong')
  S.i += 1
  S.at = n
  S.wait = 0
  if (S.i < S.path.length) return 'ok'
  // Out and back clean: picked up the stone on the way, that square's done.
  S.target += 1
  S.stone = 0
  S.at = 0
  S.path = []
  S.i = 0
  if (S.target > SQUARES) {
    S.phase = 'won'
    return 'win'
  }
  S.phase = 'toss'
  return 'square'
}

// Time passes: the toss marker runs, or I wobble on a square. -> 'slow' (a
// miss) or null.
export function stepHop(S, dt) {
  if (S.phase === 'toss') {
    const v = METER_V + METER_UP * (S.target - 1)
    S.meter += S.dir * v * dt
    if (S.meter >= 1) {
      S.meter = 2 - S.meter
      S.dir = -1
    } else if (S.meter <= 0) {
      S.meter = -S.meter
      S.dir = 1
    }
    S.meter = Math.max(0, Math.min(1, S.meter))
    return null
  }
  if (S.phase !== 'hop' || S.i === 0) return null
  S.wait += dt
  if (S.wait > HOP_S) return miss(S, 'slow')
  return null
}

// Squares done.
export function doneOf(S) {
  return Math.min(SQUARES, S.target - 1)
}

export function loadHop() {
  const out = { best: 0, wins: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(HOP_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, SQUARES)
    out.wins = n(v.wins, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, 99)
  } catch { /* junk: start over */ }
  return out
}

function saveHop(v) {
  try { localStorage.setItem(HOP_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ---------------------------------------------------------------- the 3D game

export const SQ = 2 // a square's size in 3D
const Z0 = 5.4 // the bottom edge of square 1
const HOP_T = 0.26 // s a hop takes in the air
const BAR_W = 9
const BAR_Z = -Z0 - 1.6 // just past the top squares
export const START = { x: 0, z: Z0 + 1.3 } // where you stand off the board
const EYE = 1.75 // your eyes, over your feet (you're 2 tall)

// A square's middle in 3D (x, z).
export function squareAt3(n) {
  const [row, side] = ROWS[n]
  return { x: side * SQ * 0.5, z: Z0 - (row + 0.5) * SQ }
}

// A square's chalk picture: an outline and its number, on mid grey (the
// tile's colour tints it: green = done, gold = the hint, red = hurry).
function chalkTile(n) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#9a9ca0'
  ctx.fillRect(0, 0, 128, 128)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 9
  ctx.strokeRect(6, 6, 116, 116)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 72px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(n), 64, 68)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// skinUrl: your character's skin (Settings' skin; default skin if none).
export function makeHop({ skinUrl = null } = {}) {
  // First person: you stand off the board looking down it at the toss bar.
  // (Eye spot is a guess.)
  const view = { noTable: true, shadow: 11, fp: { eye: [START.x, EYE, START.z], at: [0, EYE - 3.1, START.z - 10], fov: 72, turn: 0.6 } }
  const G = { id: 'hop', title: t('hopTitle'), help: t('mgHopHelp'), view, stage: null, t: 0, S: newHop(), phase: 'play', pop: null, flash: null, result: null, line: '', hopAt: 0 }
  G.lib = { HOP_KEY, SQUARES, LIVES, HOP_S, HINT_S, landOf, pathFor, newHop, toss, hop, stepHop, nextSquare, doneOf, loadHop, squareAt3 }
  const tiles = [] // [n] = mesh
  let stone = null
  let handStone = null // the stone in your right hand (first person)
  let headYaw = 0 // first person: 0 = looking up the board, PI = back down it
  let tossAt = -9
  const handPt = new THREE.Vector3()
  let marker = null
  let slots = []
  let pop = null
  let shown = ''
  // My hop / the stone's flight: from -> to over a short time.
  const jump = { from: { ...START }, to: { ...START }, f: 1, dur: HOP_T, high: 0.9 }
  const fly = { from: { ...START }, to: { ...START }, f: 1, on: false }
  const over = () => G.S.phase === 'over' || G.S.phase === 'won'
  const show = () => {
    if (!G.stage) return
    const S = G.S
    const l = over() ? t('hopAgain') : S.phase === 'toss' ? t('hopToss') : t('hopHopping')
    if (l === shown) return
    shown = l
    G.stage.buttons([{ label: l, act: () => G.tap(), on: S.phase !== 'hop' }])
  }
  const hopTo = (p, dur = HOP_T, high = 0.9) => {
    const me = G.me
    jump.from = me ? { x: me.pos.x, z: me.pos.z } : { ...START }
    jump.to = { x: p.x, z: p.z }
    jump.f = 0
    jump.dur = dur
    jump.high = high
    me?.lookAt(p.x, p.z)
  }
  const finish = () => {
    const S = G.S
    G.phase = 'done'
    const v = loadHop()
    v.best = Math.max(v.best, doneOf(S))
    if (S.phase === 'won') {
      v.wins = Math.min(MAX_N, v.wins + 1)
      G.result = 'win'
      G.line = t('hopWin')
      G.me?.cheer()
    } else {
      G.result = 'lose'
      G.line = t('hopOver', { n: doneOf(S) })
    }
    saveHop(v)
    show()
  }
  const missText = { toss: 'hopMissToss', stone: 'hopMissStone', wrong: 'hopMissWrong', slow: 'hopMissSlow' }
  const onMiss = (why, n = 0) => {
    G.pop = { at: G.t, text: t(missText[why]), bad: true }
    if (n) G.flash = { at: G.t, n, bad: true }
    sfx('thud')
    // Back off the board (a slow, sad hop).
    hopTo(START, 0.5, 0.4)
    if (why !== 'toss') fly.on = false // (a missed toss still flies, then goes)
    if (G.S.phase === 'over') finish()
    show()
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase !== 'play') return
    const why = stepHop(G.S, dt)
    if (why) onMiss(why)
  }
  // Toss (or play again when the go is over).
  G.tap = () => {
    const S = G.S
    if (over()) return G.again()
    if (S.phase !== 'toss') return false
    const r = toss(S)
    if (!r) return false
    // The stone flies from your hand to where it landed (off the board: just past it).
    // (First person: from by your right hand.)
    if (G.stage?.fp) {
      const h = G.stage.ahead(0.8, -0.4, handPt)
      fly.from = { x: h.x + 0.3 * Math.cos(headYaw), z: h.z - 0.3 * Math.sin(headYaw) }
      tossAt = G.t
    } else fly.from = G.me ? { x: G.me.pos.x, z: G.me.pos.z } : { ...START }
    fly.to = r.sq ? squareAt3(r.sq) : { x: (S.meter - 0.5) * BAR_W, z: -Z0 - 0.6 }
    fly.f = 0
    fly.on = true
    if (r.ok) {
      G.pop = { at: G.t, text: t('hopLanded', { n: r.sq }) }
      G.flash = { at: G.t, n: r.sq }
      G.hopAt = G.t
      sfx('click')
    } else onMiss('toss', r.sq)
    show()
    return r.ok
  }
  // A hop onto square n (tap it or press its number).
  G.hop = (n) => {
    if (G.phase !== 'play') return null
    const r = hop(G.S, n)
    if (!r) return null
    if (r === 'stone' || r === 'wrong') {
      onMiss(r, n)
      return r
    }
    G.flash = { at: G.t, n }
    if (r === 'square' || r === 'win') {
      // Back down and off the board, stone in hand.
      hopTo(START)
      fly.on = false
    } else hopTo(squareAt3(n))
    if (r === 'square') {
      G.pop = { at: G.t, text: t('hopSquare', { n: G.S.target - 1 }) }
      sfx('chime')
    } else if (r === 'win') {
      G.pop = { at: G.t, text: t('hopWinPop') }
      sfx('chime')
      finish()
    } else sfx('click')
    show()
    return r
  }
  G.again = () => {
    Object.assign(G, { S: newHop(), phase: 'play', pop: null, flash: null, result: null, line: '', hopAt: 0 })
    G.stage?.resetLook?.()
    fly.on = false
    hopTo(START, 0.3, 0.3)
    show()
    return true
  }
  G.pick = (d) => {
    if (G.phase === 'done') return G.again()
    if (G.S.phase === 'toss') return G.tap()
    if (d && typeof d.sq === 'number') return G.hop(d.sq) !== null
    return false
  }
  G.key = (e, down) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      if (down && !e.repeat) G.tap()
      return true
    }
    const m = /^(?:Digit|Numpad)([1-8])$/.exec(e.code || '')
    if (!m) return false
    if (down && !e.repeat) G.hop(Number(m[1]))
    return true
  }

  // --- the 3D pavement ---
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...o })
  G.build = (stage) => {
    G.stage = stage
    const grass = new THREE.Mesh(new THREE.CircleGeometry(30, 40), mat(0x5d9a48, { roughness: 1 }))
    grass.rotation.x = -Math.PI / 2
    grass.position.y = -0.05
    grass.receiveShadow = true
    const pave = new THREE.Mesh(new THREE.BoxGeometry(12, 0.1, 21), mat(0x6f7277))
    pave.position.set(0, 0, -0.6)
    pave.receiveShadow = true
    // A tap on the pavement tosses (when it's time to toss).
    stage.pickable(pave, 'pad')
    stage.root.add(grass, pave)
    // A few blocky bushes round the edge.
    const leaf = mat(0x3f7a34)
    for (const [x, z, s] of [[-8, 6, 1.6], [8.5, 3, 1.3], [-9, -6, 1.8], [8, -8, 1.5], [0, -14, 2]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), leaf)
      b.position.set(x, s / 2, z)
      b.castShadow = true
      stage.root.add(b)
    }
    // The 8 chalk squares (tap one to hop there).
    const geo = new THREE.BoxGeometry(SQ * 0.98, 0.04, SQ * 0.98)
    for (let n = 1; n <= SQUARES; n++) {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: chalkTile(n), roughness: 1 }))
      const p = squareAt3(n)
      m.position.set(p.x, 0.07, p.z)
      m.receiveShadow = true
      stage.pickable(m, { sq: n })
      stage.root.add(m)
      tiles[n] = m
    }
    // The toss bar: a long board on two posts, 8 parts, a pink marker.
    const bar = new THREE.Group()
    const wood = mat(0x7a4f2c)
    for (const x of [-BAR_W / 2 - 0.2, BAR_W / 2 + 0.2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.6, 0.3), wood)
      post.position.set(x, 1.3, 0)
      post.castShadow = true
      bar.add(post)
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(BAR_W + 0.7, 1.1, 0.2), mat(0x24262c))
    back.position.set(0, 2.2, -0.05)
    bar.add(back)
    slots = []
    for (let n = 1; n <= SQUARES; n++) {
      const s = textSprite(String(n), { w: 128, h: 128, size: 80, back: null, scale: 0.9 })
      const box = new THREE.Mesh(new THREE.BoxGeometry(BAR_W / SQUARES - 0.08, 0.9, 0.1), mat(0x4a4d55))
      box.position.set(-BAR_W / 2 + (n - 0.5) * (BAR_W / SQUARES), 2.2, 0.08)
      s.position.set(box.position.x, 2.2, 0.3)
      bar.add(box, s)
      slots[n] = box
    }
    marker = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.4, 0.3), new THREE.MeshBasicMaterial({ color: 0xff6fb5 }))
    marker.position.set(0, 2.2, 0.25)
    bar.add(marker)
    // (Tapping the bar tosses too: first person, you look right at it.)
    stage.pickable(back, 'pad')
    bar.position.set(0, 0, BAR_Z)
    stage.root.add(bar)
    // The stone.
    stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28), mat(0x4b4e53, { roughness: 0.7 }))
    stone.scale.set(1.2, 0.5, 1)
    stone.castShadow = true
    stone.visible = false
    stage.root.add(stone)
    // You.
    // (First person: you're not drawn - your arms are the stage's hands.)
    G.me = makeWalker(stage, skinUrl || DEFAULT_SKIN_DATA_URL, { x: START.x, z: START.z, face: Math.PI }, { noBody: !!stage.fp })
    if (stage.hands) {
      handStone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.05), mat(0x4b4e53, { roughness: 0.7 }))
      handStone.scale.set(1.2, 0.5, 1)
      handStone.position.y = -0.02
    }
    pop = textSprite('', { w: 512, h: 112, size: 64, back: null, scale: 5 })
    stage.root.add(pop)
    show()
  }

  const white = new THREE.Color(0xffffff)
  const done = new THREE.Color(0xb8f0a0)
  const gold = new THREE.Color(0xffe07a)
  const red = new THREE.Color(0xff6a5a)
  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    const S = G.S
    // You: a hop in an arc, a wobble when you've waited too long.
    const me = G.me
    if (me) {
      me.update(dt)
      if (jump.f < 1) jump.f = Math.min(1, jump.f + dt / jump.dur)
      const f = jump.f
      me.pos.x = jump.from.x + (jump.to.x - jump.from.x) * f
      me.pos.z = jump.from.z + (jump.to.z - jump.from.z) * f
      if (me.cheerT <= 0) me.pos.y = 0.05 + Math.sin(f * Math.PI) * jump.high
      const late = S.phase === 'hop' && S.at ? Math.max(0, S.wait - HINT_S) : 0
      me.group.rotation.z = Math.sin(G.t * 18) * late * 0.25
      // Arms out for balance while hopping.
      const L = me.body?.limbPivots
      if (L && S.phase === 'hop' && me.cheerT <= 0) {
        L.armR.rotation.z = 1.1
        L.armL.rotation.z = -1.1
        L.legL.rotation.x = 0.9 // one foot up: it's hopscotch
      } else if (L) L.armR.rotation.z = L.armL.rotation.z = 0
    }
    // The stone: flying, lying on its square, or in your hand (hidden).
    if (fly.on) {
      fly.f = Math.min(1, fly.f + dt / 0.5)
      const f = fly.f
      stone.visible = true
      stone.position.set(fly.from.x + (fly.to.x - fly.from.x) * f, 0.15 + 1.5 + Math.sin(f * Math.PI) * 3 - 1.5 * f, fly.from.z + (fly.to.z - fly.from.z) * f)
      stone.rotation.y += dt * 9
      if (f >= 1 && !S.stone) fly.on = false // a miss: it stays a moment, then goes
    } else if (S.stone) {
      const p = squareAt3(S.stone)
      stone.visible = true
      stone.position.set(p.x + 0.4, 0.15, p.z + 0.4)
    } else stone.visible = false
    // Squares: done = green, the next one lit after a wait, yours goes red.
    const next = nextSquare(S)
    const hint = S.phase === 'hop' && (S.wait >= HINT_S || (S.i === 0 && G.t - G.hopAt > HINT_S))
    for (let n = 1; n <= SQUARES; n++) {
      const c = tiles[n].material.color
      c.copy(n < S.target ? done : white)
      if (hint && n === next) c.copy(gold)
      if (S.phase === 'hop' && n === S.at && S.i > 0) c.lerp(red, Math.min(1, S.wait / HOP_S))
      if (G.flash && G.flash.n === n && G.t - G.flash.at < 0.4) c.copy(G.flash.bad ? red : gold)
    }
    // The toss bar.
    marker.visible = S.phase === 'toss' && G.phase === 'play'
    marker.position.x = (S.meter - 0.5) * BAR_W
    for (let n = 1; n <= SQUARES; n++) slots[n].material.color.setHex(n === S.target && S.phase === 'toss' ? 0xd6a92a : 0x4a4d55)
    // The big words (first person: in front of your eyes).
    if (G.pop && G.t - G.pop.at < 1.2) {
      pop.visible = true
      pop.setText(G.pop.text, G.pop.bad ? '#ff7b6b' : '#ffd23f')
      if (G.stage.fp) G.stage.ahead(9, 1.6 + (G.t - G.pop.at) * 0.4, pop.position)
      else pop.position.set(0, 4.5 + (G.t - G.pop.at) * 0.4, 1)
    } else pop.visible = false
    moveHands(dt)
    const parts = [t('hopBoard', { n: doneOf(S), max: SQUARES, l: Math.max(0, S.lives) })]
    if (G.line) parts.push(G.line)
    G.stage.note(parts.join('  ·  '))
  }
  // Your eyes (first person), over your feet - hops lift them.
  G.eye = () => {
    const p = G.me?.pos
    return p ? { x: p.x, y: p.y + EYE, z: p.z } : null
  }
  // Your head: turned round on the way back down, a little shake when you wobble.
  G.head = () => {
    const S = G.S
    const late = S.phase === 'hop' && S.at ? Math.max(0, S.wait - HINT_S) : 0
    return { yaw: headYaw + Math.sin(G.t * 18) * late * 0.06, pitch: 0 }
  }
  // Your arms: the stone in your right hand to toss; out wide while hopping.
  function moveHands(dt) {
    const H = G.stage?.hands
    if (!H) return
    const S = G.S
    // Turn round once you're on the top square (and back for the next toss).
    const back = S.phase === 'hop' && S.i >= SQUARES - 1
    headYaw += ((back ? Math.PI : 0) - headYaw) * (1 - Math.exp(-dt * 6))
    const late = S.phase === 'hop' && S.at ? Math.max(0, S.wait - HINT_S) : 0
    const shake = Math.sin(G.t * 22) * late * 0.12
    if (S.phase === 'hop' && G.phase === 'play') {
      H.hold('R', null)
      H.set('L', { x: -0.92, y: -0.4 + shake, push: 0 })
      H.set('R', { x: 0.92, y: -0.4 - shake, push: 0 })
      return
    }
    H.rest('L')
    const tossing = G.t - tossAt < 0.25
    H.hold('R', S.phase === 'toss' && G.phase === 'play' && !tossing ? handStone : null)
    if (tossing) H.set('R', { x: 0.4, y: -0.3, push: 0.8 })
    else if (S.phase === 'toss' && G.phase === 'play') {
      // Follows the toss marker a little (left end of the bar = hand to the left).
      H.set('R', { x: REST.R.x - 0.25 + (S.meter - 0.5) * 0.3, y: -0.62, push: 0.1 })
    } else H.rest('R')
  }
  G.dispose = () => {
    // (Everything still in the scene is freed by the stage.)
    G.stage = null
    G.me = null
    stone = marker = pop = handStone = null
    slots = []
  }
  return G
}

// The card's line: your best (squares done).
export function hopCard() {
  return t('mgHopCard', { n: loadHop().best, m: SQUARES })
}
