// Mancala in the Minigames tab (2026-12-14, nineteenth idea list #5,
// Gaymi: "board vs a bot: the old seed-sowing game, with a real fact
// about where it comes from; walk-in board"). A walk-in board game like
// Sea Battle (MiniSea.js): you walk round in first person, the zombie
// walks along its side of the board to take its turns.
//
// - The rules are Kalah, the best-known version: 6 pits a side, 4 seeds in
//   each, a store at each end (yours on your right). Pick up every seed in
//   one of your pits and sow them one by one to the right, round the board
//   (into your store, never into the zombie's).
// - Last seed in your store: go again. Last seed in an empty pit of yours
//   with seeds across from it: you capture both into your store.
// - When one side's pits are all empty, the rest go to their owner's store
//   and the bigger store wins.
// - Your turn: stand at one of your pits and press Use (or tap one). The
//   zombie looks a few moves ahead (`botMove`).
// - A "Fact" button shows a real fact about where mancala comes from; a new
//   game starts with one.
// - No coins: wins count on this device with the other board games
//   (MiniBoards WINS_KEY, id 'mancala').
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'
import { makeWalker, makeWalkControls, WALK_SPEED, WALK_R } from './MiniWalker.js'
import { makeTouch, REST } from './MiniHands.js'
import { DEFAULT_SKIN_DATA_URL } from './MenuAvatar3D.js'
import { loadWins, addWin, park, ZOMBIE_SKIN, BOT_WAIT_S } from './MiniBoards.js'

export const PITS = 6
export const START = 4
export const MY_STORE = 6
export const ZED_STORE = 13
export const FACTS = 5 // mgMcFact1..5
export const BOT_DEPTH = 5 // moves the zombie looks ahead
export const SQ = 2.4 // pit to pit, in 3D (you are 2 tall)
const ROW = SQ * 0.55 // each row's distance from the middle line
const BOARD_H = 0.7
const BOARD_W = 8 * SQ + 1.2
const BOARD_D = 2 * ROW + SQ + 0.2
const EYE = 1.75
const AHEAD = 2.1
const HOP_S = 0.2 // one seed hops into the next pit
const END_S = 0.45 // a pause after a capture / the end sweep
const SEED_R = 0.17
const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// ------------------------------------------------------------ pure rules

// Pits 0-5 are yours (left to right as you face the board), 6 your store,
// 7-12 the zombie's (right to left from your side), 13 its store.
export function newMancala() {
  const p = new Array(14).fill(START)
  p[MY_STORE] = 0
  p[ZED_STORE] = 0
  return { p, turn: 0, done: null, moves: 0 }
}

export const isOwn = (side, i) => (side === 0 ? i >= 0 && i < PITS : i > MY_STORE && i < ZED_STORE)
export const storeOf = (side) => (side === 0 ? MY_STORE : ZED_STORE)
export const across = (i) => 12 - i
export const legal = (S, side) => {
  const out = []
  for (let i = 0; i < 14; i++) if (isOwn(side, i) && S.p[i] > 0) out.push(i)
  return out
}

// `side` sows the seeds of `pit`. -> null (not allowed) |
// { path: [pits a seed went into, in order], capture: { at, opp, n } | null,
//   extra (go again), sweep (true = the game ended and the rest went home) }
export function sow(S, side, pit) {
  if (S.done || S.turn !== side || !isOwn(side, pit) || !(S.p[pit] > 0)) return null
  let n = S.p[pit]
  S.p[pit] = 0
  let i = pit
  const path = []
  while (n > 0) {
    i = (i + 1) % 14
    if (i === storeOf(1 - side)) continue
    S.p[i]++
    path.push(i)
    n--
  }
  let capture = null
  if (isOwn(side, i) && S.p[i] === 1 && S.p[across(i)] > 0) {
    const opp = across(i)
    const got = S.p[opp] + 1
    S.p[storeOf(side)] += got
    S.p[i] = 0
    S.p[opp] = 0
    capture = { at: i, opp, n: got }
  }
  const extra = i === storeOf(side)
  S.moves++
  let sweep = false
  const empty = (sd) => legal(S, sd).length === 0
  if (empty(0) || empty(1)) {
    for (let k = 0; k < 14; k++) {
      if (k === MY_STORE || k === ZED_STORE || !S.p[k]) continue
      S.p[k < MY_STORE ? MY_STORE : ZED_STORE] += S.p[k]
      S.p[k] = 0
    }
    sweep = true
    const a = S.p[MY_STORE]
    const b = S.p[ZED_STORE]
    S.done = a > b ? 'win' : a < b ? 'lose' : 'draw'
  } else S.turn = extra ? side : 1 - side
  return { path, capture, extra, sweep }
}

const copy = (S) => ({ p: S.p.slice(), turn: S.turn, done: S.done, moves: S.moves })

// The zombie's pit: look `depth` moves ahead (a free turn counts as a move),
// best store difference for the zombie. Ties picked at random.
export function botMove(S, depth = BOT_DEPTH, rand = Math.random) {
  const score = (s) => s.p[ZED_STORE] - s.p[MY_STORE]
  const look = (s, d, lo, hi) => {
    if (s.done || d <= 0) return score(s)
    const side = s.turn
    let best = side === 1 ? -Infinity : Infinity
    for (const m of legal(s, side)) {
      const c = copy(s)
      sow(c, side, m)
      const v = look(c, d - 1, lo, hi)
      if (side === 1) {
        best = Math.max(best, v)
        lo = Math.max(lo, v)
      } else {
        best = Math.min(best, v)
        hi = Math.min(hi, v)
      }
      if (lo >= hi) break
    }
    return best
  }
  const moves = legal(S, 1)
  for (let k = moves.length - 1; k > 0; k--) {
    const j = Math.floor(rand() * (k + 1))
    ;[moves[k], moves[j]] = [moves[j], moves[k]]
  }
  let best = -Infinity
  let pick = -1
  for (const m of moves) {
    const c = copy(S)
    sow(c, 1, m)
    const v = look(c, depth - 1, -Infinity, Infinity)
    if (v > best) {
      best = v
      pick = m
    }
  }
  return pick
}

// ---------------------------------------------------------------- the 3D game

// The middle of pit i on the board.
export function pitAt(i) {
  if (i === MY_STORE) return [3.5 * SQ + 0.15, 0]
  if (i === ZED_STORE) return [-(3.5 * SQ + 0.15), 0]
  if (i < MY_STORE) return [(i - 2.5) * SQ, ROW]
  return [(2.5 - (i - 7)) * SQ, -ROW]
}

// Where seed k of a pile sits, from the pit's middle (a little spiral,
// stacked when it gets crowded; a store's pile is long).
function pileSpot(k, store) {
  const ring = k % 9
  const layer = Math.floor(k / 9)
  const a = ring * 2.39996 + layer * 0.7
  const r = ring === 0 ? 0 : 0.17 + Math.sqrt(ring) * 0.14
  return [Math.cos(a) * r * (store ? 0.8 : 1), SEED_R + layer * SEED_R * 1.3, Math.sin(a) * r * (store ? 2.3 : 1)]
}

export function mancalaCard() {
  return t('mgWins', { n: Number(loadWins().mancala) || 0 })
}

export function makeMancala({ skinUrl = null, rand = Math.random } = {}) {
  const homeMe = { x: 0, z: BOARD_D / 2 + 3.4, face: Math.PI }
  const homeZed = { x: 0, z: -(BOARD_D / 2 + 1.4), face: 0 }
  const G = {
    id: 'mancala', title: t('mgMcTitle'),
    view: { noTable: true, shadow: 20, fp: { eye: [homeMe.x, EYE, homeMe.z], at: [0, BOARD_H, 0], fov: 72, free: true } },
    stage: null, S: newMancala(), aim: -1, botIn: 0, bot: null, anim: null, me: null, zed: null, ctl: null, line: '', fact: 0,
  }
  G.lib = { PITS, START, MY_STORE, ZED_STORE, FACTS, newMancala, isOwn, storeOf, across, legal, sow, botMove, pitAt }
  const touch = makeTouch('R')
  const myTurn = () => !G.S.done && G.S.turn === 0 && !G.bot && !G.anim
  // Which seeds (0..47) sit in which pit, as drawn - follows the rules a hop
  // at a time while seeds are being sown.
  let lists = []
  let seeds = []
  let counts = []
  let pitMesh = []
  let shared = null
  let words = null
  let wordsT = 0
  let dirty = true
  let falling = -1 // the seed that just hopped in (drops onto its pile)
  let fallT = 0

  const deal = () => {
    lists = Array.from({ length: 14 }, () => [])
    let k = 0
    for (let i = 0; i < 14; i++) if (i !== MY_STORE && i !== ZED_STORE) for (let s = 0; s < START; s++) lists[i].push(k++)
    dirty = true
  }

  // Put every seed where `lists` says (only when something moved).
  function placeSeeds() {
    if (!dirty || !seeds.length) return
    dirty = false
    for (let i = 0; i < 14; i++) {
      const [x, z] = pitAt(i)
      const store = i === MY_STORE || i === ZED_STORE
      lists[i].forEach((sd, k) => {
        const [dx, dy, dz] = pileSpot(k, store)
        seeds[sd].position.set(x + dx, BOARD_H - 0.12 + dy, z + dz)
        seeds[sd].userData.y = seeds[sd].position.y
      })
      counts[i]?.setText(String(lists[i].length))
    }
  }

  G.newGame = () => {
    G.S = newMancala()
    G.bot = null
    G.botIn = 0
    G.anim = null
    G.line = t(`mgMcFact${G.fact + 1}`)
    G.fact = (G.fact + 1) % FACTS
    if (G.me) {
      G.me.pos.set(homeMe.x, 0, homeMe.z)
      G.me.face = homeMe.face
      G.me.halt()
      G.zed.pos.set(homeZed.x, 0, homeZed.z)
      G.zed.face = homeZed.face
      G.zed.halt()
    }
    G.stage?.resetLook?.()
    deal()
    placeSeeds()
    G.say()
    return true
  }
  // The next fact about mancala on the note line.
  G.showFact = () => {
    G.line = t(`mgMcFact${G.fact + 1}`)
    G.fact = (G.fact + 1) % FACTS
    G.say()
    return true
  }

  G.say = () => {
    const s = G.stage
    if (!s) return
    const S = G.S
    let msg
    if (S.done) msg = t(`mgMc_${S.done}`)
    else if (G.line) msg = G.line
    else if (G.anim) msg = G.anim.side === 0 ? t('mgMcSowing') : t('mgMcZedSowing')
    else msg = S.turn === 0 ? t('mgMcYourTurn', { use: G.ctl?.useLabel() || 'E' }) : t('mgMcZedTurn')
    s.note(`${msg}  ·  ${t('mgMcStores', { me: S.p[MY_STORE], zed: S.p[ZED_STORE] })}  ·  ${t('mgWins', { n: Number(loadWins().mancala) || 0 })}`)
    s.buttons([
      { label: t('mgMcFactBtn'), act: () => G.showFact() },
      { label: S.done ? t('bgAgain') : t('bgNew'), act: () => G.newGame(), on: !!S.done },
    ])
  }

  // Start sowing: the rules move at once, the seeds follow a hop at a time.
  function play(side, pit) {
    const before = G.S.p.slice()
    const r = sow(G.S, side, pit)
    if (!r) return false
    G.anim = { side, pit, r, hand: lists[pit].splice(0), step: 0, t: HOP_S * 0.6, end: 0, before }
    dirty = true
    G.line = ''
    sfx('pop')
    G.say()
    return true
  }

  function animStep(dt) {
    const A = G.anim
    A.t -= dt
    if (A.t > 0) return
    if (A.step < A.r.path.length) {
      const to = A.r.path[A.step++]
      const sd = A.hand.shift()
      lists[to].push(sd)
      falling = sd
      fallT = HOP_S
      dirty = true
      A.t = HOP_S
      sfx('pebbleTick')
      if (A.step === A.r.path.length) A.t = A.r.capture || A.r.sweep ? END_S : HOP_S
      return
    }
    // The capture, then (at the end) every pit's leftovers go home.
    if (A.r.capture && !A.capDone) {
      const c = A.r.capture
      const store = storeOf(A.side)
      lists[store].push(...lists[c.at].splice(0), ...lists[c.opp].splice(0))
      A.capDone = true
      dirty = true
      sfx('chime')
      showWords(store, t('mgMcCapture', { n: c.n }))
      A.t = A.r.sweep ? END_S : HOP_S
      return
    }
    if (A.r.sweep && !A.swept) {
      for (let k = 0; k < 14; k++) {
        if (k === MY_STORE || k === ZED_STORE) continue
        lists[k < MY_STORE ? MY_STORE : ZED_STORE].push(...lists[k].splice(0))
      }
      A.swept = true
      dirty = true
      A.t = HOP_S
      return
    }
    // Done: the drawn seeds match the rules (re-deal from the counts if not).
    G.anim = null
    if (lists.some((l, i) => l.length !== G.S.p[i])) {
      let k = 0
      lists = G.S.p.map((n) => Array.from({ length: n }, () => k++))
      dirty = true
    }
    if (A.r.extra && !G.S.done) {
      showWords(storeOf(A.side), t('mgMcAgain'))
      G.line = A.side === 0 ? t('mgMcYouAgain') : t('mgMcZedAgain')
    }
    if (G.S.done === 'win') {
      addWin('mancala')
      sfx('chime')
      G.me?.cheer()
    } else if (G.S.done === 'lose') G.zed?.cheer()
    else if (G.S.turn === 1) G.botIn = BOT_WAIT_S
    G.say()
  }

  function showWords(i, text) {
    if (!words) return
    const [x, z] = pitAt(i)
    words.position.set(x, BOARD_H + 2.6, z)
    words.setText(text, '#ffd23f')
    words.visible = true
    wordsT = 1.6
  }

  // You sow from pit i. -> true if it went.
  G.pickPit = (i) => {
    if (!myTurn() || !isOwn(0, i) || !G.S.p[i]) return false
    return play(0, i)
  }

  // Your pit in front of you (the Use spot), or -1.
  const useSpot = () => {
    if (!G.me || !myTurn()) return -1
    const m = G.me
    const ax = m.pos.x + Math.sin(m.face) * AHEAD
    const az = m.pos.z + Math.cos(m.face) * AHEAD
    let best = -1
    let bestD = SQ * 0.75
    for (let i = 0; i < PITS; i++) {
      const [x, z] = pitAt(i)
      const d = Math.hypot(ax - x, az - z)
      if (d < bestD && G.S.p[i] > 0) {
        best = i
        bestD = d
      }
    }
    return best
  }
  G.use = () => G.pickPit(useSpot())

  // A tap on one of your pits sows it.
  const pt = new THREE.Vector3()
  G.pick = (d) => {
    if (!d || typeof d.i !== 'number' || !isOwn(0, d.i)) return false
    const [x, z] = pitAt(d.i)
    touch.touch(pt.set(x, BOARD_H, z))
    return G.pickPit(d.i)
  }

  // --- the zombie's turn: walk to its pit, look, then sow ---
  function startBot() {
    const i = botMove(G.S, BOT_DEPTH, rand)
    if (i < 0) return
    const [x] = pitAt(i)
    G.bot = { i, phase: 'go', to: [x, -(BOARD_D / 2 + 0.9)], t: 0 }
  }
  function botStep(dt) {
    const B = G.bot
    const Z = G.zed
    if (B.phase === 'go') {
      if (!Z.walkTo(B.to[0], B.to[1], dt)) return
      Z.lookAt(...pitAt(B.i))
      B.phase = 'reach'
      B.t = 0
    } else {
      Z.update(dt)
      B.t += dt
      if (B.t < 0.35) return
      G.bot = null
      play(1, B.i)
    }
  }

  // Bump out of the board and the zombie; stay in the park.
  const bump = (p) => {
    const hx = BOARD_W / 2 + WALK_R
    const hz = BOARD_D / 2 + WALK_R
    if (Math.abs(p.x) < hx && Math.abs(p.z) < hz) {
      const ox = hx - Math.abs(p.x)
      const oz = hz - Math.abs(p.z)
      if (ox < oz) p.x = Math.sign(p.x || 1) * hx
      else p.z = Math.sign(p.z || 1) * hz
    }
    if (G.zed) {
      const dx = p.x - G.zed.pos.x
      const dz = p.z - G.zed.pos.z
      const d = Math.hypot(dx, dz)
      const r = WALK_R * 2
      if (d < r && d > 1e-6) {
        p.x = G.zed.pos.x + (dx / d) * r
        p.z = G.zed.pos.z + (dz / d) * r
      }
    }
    const limX = BOARD_W / 2 + 9
    const limZ = BOARD_D / 2 + 9
    p.x = Math.max(-limX, Math.min(limX, p.x))
    p.z = Math.max(-limZ, Math.min(limZ, p.z))
  }

  G.eye = () => {
    const p = G.me?.pos
    return p ? { x: p.x, y: p.y + EYE, z: p.z } : null
  }
  G.key = (e, down) => G.ctl?.key(e, down) || false

  const aimPt = new THREE.Vector3()
  function moveHands(dt) {
    const H = G.stage?.hands
    if (!H || !G.me) return
    const b = G.me.speed > 0.5 ? Math.sin(G.me.phase * 2) * 0.035 : 0
    H.set('L', { x: REST.L.x, y: REST.L.y + b, push: 0 })
    if (touch.step(G.stage, dt)) return
    // Sowing: your right hand follows the seeds round the board.
    const A = G.anim
    const at = A && A.side === 0 ? A.r.path[Math.max(0, A.step - 1)] : G.aim
    if (at >= 0) {
      const [x, z] = pitAt(at)
      H.aim('R', aimPt.set(x, BOARD_H, z), G.stage.camera, 0.3)
      H.set('R', { push: A ? 0.25 : 0.12 })
    } else H.set('R', { x: REST.R.x, y: REST.R.y - b, push: 0 })
  }

  let lastAim = -2
  G.update = (dt) => {
    if (G.anim) animStep(dt)
    placeSeeds()
    if (falling >= 0 && seeds[falling]) {
      fallT = Math.max(0, fallT - dt)
      const s = seeds[falling]
      s.position.y = s.userData.y + (fallT / HOP_S) * 0.9
      if (fallT <= 0) falling = -1
    }
    if (G.me && G.stage) {
      const yaw = G.stage.lookYaw()
      const [dx, dz] = G.ctl.dir(yaw + Math.PI)
      const p = G.me.pos
      const x0 = p.x
      const z0 = p.z
      G.me.update(dt, dx * WALK_SPEED, dz * WALK_SPEED)
      const x1 = p.x
      const z1 = p.z
      bump(p)
      if (dt > 0 && (p.x !== x1 || p.z !== z1)) {
        G.me.vx = (p.x - x0) / dt
        G.me.vz = (p.z - z0) / dt
      }
      G.me.face = yaw
    }
    if (G.bot) botStep(dt)
    else {
      G.zed?.update(dt)
      if (G.botIn > 0) {
        G.botIn -= dt
        if (G.botIn <= 0 && !G.S.done && G.S.turn === 1 && !G.anim) startBot()
      }
    }
    if (words && wordsT > 0) {
      wordsT -= dt
      words.visible = wordsT > 0
    }
    // Light up the pit you'd sow from.
    G.aim = useSpot()
    if (G.aim !== lastAim) {
      if (lastAim >= 0 && pitMesh[lastAim]) pitMesh[lastAim].material = shared.pit
      if (G.aim >= 0 && pitMesh[G.aim]) pitMesh[G.aim].material = shared.aim
      lastAim = G.aim
    }
    moveHands(dt)
  }

  G.build = (stage) => {
    G.stage = stage
    park(stage, BOARD_W / 2 + 4)
    const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra })
    shared = {
      wood: mat(0x9a6434, { roughness: 0.8 }),
      rim: mat(0x6e4422, { roughness: 0.85 }),
      pit: mat(0x3e2614, { roughness: 0.95 }),
      aim: mat(0x3e2614, { emissive: 0x2fa83a, roughness: 0.9 }),
      seedGeo: new THREE.SphereGeometry(SEED_R, 12, 9),
      pitGeo: new THREE.CylinderGeometry(SQ * 0.4, SQ * 0.4, 0.06, 28),
      seedMats: [0xe8d6a0, 0x9a4a2a, 0x3a6a3a, 0xd8a030, 0x5a4a8a, 0xc85a4a].map((c) => mat(c, { roughness: 0.35 })),
    }
    // The board: one big wooden block on legs, the pits and stores dark
    // hollows on top.
    const board = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W, 0.4, BOARD_D), shared.wood)
    board.position.y = BOARD_H - 0.2
    board.castShadow = true
    board.receiveShadow = true
    stage.root.add(board)
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, BOARD_H - 0.4, 0.5), shared.rim)
      leg.position.set(x * (BOARD_W / 2 - 0.6), (BOARD_H - 0.4) / 2, z * (BOARD_D / 2 - 0.6))
      stage.root.add(leg)
    }
    pitMesh = []
    counts = []
    for (let i = 0; i < 14; i++) {
      const [x, z] = pitAt(i)
      const store = i === MY_STORE || i === ZED_STORE
      const m = new THREE.Mesh(shared.pitGeo, shared.pit)
      if (store) m.scale.set(0.9, 1, 2.6)
      m.position.set(x, BOARD_H + 0.005, z)
      m.receiveShadow = true
      stage.pickable(m, { i })
      stage.root.add(m)
      pitMesh[i] = m
      // How many seeds: a small number beside it.
      // (Low and small at the board's edge, so they never hide the pits.)
      const n = textSprite('0', { w: 128, h: 96, size: 64, scale: 0.55 })
      n.position.set(x, BOARD_H + (store ? 1.1 : 0.35), store ? 0 : z + (i < MY_STORE ? 1 : -1) * SQ * 0.52)
      stage.root.add(n)
      counts[i] = n
    }
    seeds = []
    for (let k = 0; k < 12 * START; k++) {
      const s = new THREE.Mesh(shared.seedGeo, shared.seedMats[k % shared.seedMats.length])
      s.castShadow = true
      stage.root.add(s)
      seeds.push(s)
    }
    // Signs: whose store is whose.
    const mine = textSprite(t('mgMcMyStore'), { w: 384, h: 96, size: 52, scale: 2.6 })
    const [mx] = pitAt(MY_STORE)
    mine.position.set(mx, BOARD_H + 2.2, 0)
    const theirs = textSprite(t('mgMcZedStore'), { w: 384, h: 96, size: 52, scale: 2.6 })
    theirs.position.set(-mx, BOARD_H + 2.2, 0)
    words = textSprite('', { w: 384, h: 112, size: 64, back: null, scale: 3.2 })
    words.visible = false
    stage.root.add(mine, theirs, words)
    G.me = makeWalker(stage, skinUrl || DEFAULT_SKIN_DATA_URL, homeMe, { noBody: !!stage.fp })
    G.zed = makeWalker(stage, ZOMBIE_SKIN, homeZed)
    G.ctl = makeWalkControls(stage, () => G.use())
    stage.setHelp(G.ctl.touch() ? t('mgMcHelpTouch') : t('mgMcHelp', { use: G.ctl.useLabel() }))
    G.newGame()
  }

  G.dispose = () => {
    G.ctl?.dispose()
    G.stage = null
    for (const v of Object.values(shared || {})) {
      if (Array.isArray(v)) v.forEach((m) => m.dispose())
      else v.dispose?.()
    }
    shared = words = null
    seeds = []
    counts = []
    pitMesh = []
  }
  return G
}
