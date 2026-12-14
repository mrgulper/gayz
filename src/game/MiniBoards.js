// The board games of the Minigames tab: Chess, Checkers, Connect Four and
// Tic-Tac-Toe vs the chess zombie. They used to be flat pop-ups at camp
// (CampArcade.js chess, CampBoardGames.js); the rules and bots are still
// ChessRules.js and BoardGamesRules.js.
//
// Walk-in (2026-12-11, Gaymi: "realistic 3D like you're in the game, your
// character too"): a giant board in a park. You walk round it as your own
// character (MiniWalker.js) and either tap a piece, then where it goes (its
// squares light up green), OR walk up to it, press Use to lift it over your
// head, carry it to a green square and press Use again. Chess pieces are
// as tall as you or taller; Connect Four is a giant wall you drop discs into;
// Tic-Tac-Toe X's and O's stand on a giant 3x3 floor. The zombie walks over
// and carries its own pieces. Every future board game gets the same.
//
// First person (2026-12-12, first person batch 10): you see through your
// own eyes (MiniStage view.fp, free look: drag to look around, WASD walks
// the way you look). Your own body isn't drawn; a piece you carry sits in
// your two hands (MiniHands carry), a tapped spot gets a reach of your
// right hand, and it reaches a little towards a piece you could lift.
//
// You move first (White in chess, red in checkers and Connect Four, X in
// Tic-Tac-Toe). No coins (coins only exist inside a zombie run) - wins
// against the bot are counted on this device instead (WINS_KEY). Played on
// MiniStage.js. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { GAMES, SQ, C4 } from './BoardGamesRules.js'
import { newChess, legal, play as chessPlay, inCheck, chessResult, aiMove, white } from './ChessRules.js'
import { makeWalker, makeWalkControls, WALK_SPEED, WALK_R } from './MiniWalker.js'
import { makeTouch, REST } from './MiniHands.js'
import { DEFAULT_SKIN_DATA_URL } from './MenuAvatar3D.js'

export const WINS_KEY = 'gayz-mini-wins'
export const BOT_WAIT_S = 0.6 // the bot "thinks" at least this long
export const SLIDE_S = 0.32 // a tapped piece hops to its square this long
export const LIFT_S = 0.25 // the zombie bends down for a piece this long
export const BOARD_IDS = ['chess', 'ck', 'c4', 'ttt']
export const ZOMBIE_SKIN = '/images/npc/zombie.png'

// Sizes (world units; you are 2 tall).
export const SQ_SIZE = 2.6 // a chess / checkers square
const PIECE_SCALE = 2.6 // chess pieces: pawn ~1.8 tall, king ~3.2
const CELL = 3.6 // a tic-tac-toe cell
const CW = 2.2 // Connect Four: hole to hole
const REACH = 0.85 // how near (in squares) a piece must be to pick it up
const AHEAD = 1.3 // you aim at the spot this far in front of you
const EYE = 1.75 // your eyes, over your feet (you're 2 tall)
const CARRY_SIZE = 0.2 // a carried piece's biggest side, in your hands' view

const sfx = (id) => {
  try { audioEngine.playSpecial?.(id) } catch { /* no audio */ }
}

export function loadWins() {
  try {
    const v = JSON.parse(localStorage.getItem(WINS_KEY) || '{}')
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

export function addWin(id) {
  const w = loadWins()
  w[id] = Math.min(1e6, (Number(w[id]) || 0) + 1)
  try { localStorage.setItem(WINS_KEY, JSON.stringify(w)) } catch { /* full */ }
}

export function gameTitle(id) {
  return id === 'chess' ? t('mgChess') : t(`bgGame_${id}`)
}

// --- shared bits --------------------------------------------------------

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}
const cellX = (i) => ((i % 8) - 3.5) * SQ_SIZE
const cellZ = (i) => (Math.floor(i / 8) - 3.5) * SQ_SIZE

// The park round every board: grass, a stone plaza, blocky trees, sky.
export function park(stage, half) {
  stage.scene.background = new THREE.Color(0x9fd3ff)
  stage.scene.fog = new THREE.Fog(0x9fd3ff, 45, 120)
  const grass = new THREE.Mesh(new THREE.CircleGeometry(90, 48), mat(0x5f9a45, { roughness: 1 }))
  grass.rotation.x = -Math.PI / 2
  grass.position.y = -0.12
  grass.receiveShadow = true
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 6, 0.2, half * 2 + 6), mat(0xb9b2a4, { roughness: 0.9 }))
  plaza.position.y = -0.16
  plaza.receiveShadow = true
  stage.root.add(grass, plaza)
  const trunk = mat(0x6b4426, { roughness: 0.9 })
  const leaf = mat(0x3f7f34, { roughness: 0.9 })
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2 + 0.2
    const r = half + 10 + (k % 3) * 5
    const h = 2.5 + (k % 4) * 0.6
    const tr = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.9, h, 0.9), trunk))
    tr.position.set(Math.sin(a) * r, h / 2 - 0.1, Math.cos(a) * r)
    const lf = shadowed(new THREE.Mesh(new THREE.BoxGeometry(3.4, 3, 3.4), leaf))
    lf.position.set(tr.position.x, h + 1.3, tr.position.z)
    stage.root.add(tr, lf)
  }
}

// A giant 8x8 board with a frame. -> tiles[64]
function checkerBoard(stage, light, dark) {
  const g = new THREE.Group()
  const n = 8 * SQ_SIZE
  const frame = shadowed(new THREE.Mesh(new THREE.BoxGeometry(n + 1.6, 0.3, n + 1.6), mat(0x5a361c)))
  frame.position.y = -0.17
  g.add(frame)
  const tiles = []
  const tileGeo = new THREE.BoxGeometry(SQ_SIZE, 0.2, SQ_SIZE)
  for (let i = 0; i < 64; i++) {
    const dk = (Math.floor(i / 8) + (i % 8)) % 2 === 1
    const m = new THREE.Mesh(tileGeo, mat(dk ? dark : light, { emissive: 0x000000 }))
    m.position.set(cellX(i), -0.1, cellZ(i))
    m.receiveShadow = true
    stage.pickable(m, i)
    tiles.push(m)
    g.add(m)
  }
  stage.root.add(g)
  return tiles
}

// Light up tiles: pick = yellow, to = green, aim = blue (the Use spot).
function paintTiles(tiles, pick, to, aim = -1) {
  tiles.forEach((m, i) => {
    const c = i === pick ? 0x8a6a00 : to.includes(i) ? (i === aim ? 0x2fa83a : 0x1f6e1f) : i === aim ? 0x1d4a8a : 0x000000
    m.material.emissive.setHex(c)
  })
}

// --- chess pieces -------------------------------------------------------

const lathe = (pts, seg = 28) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg)
const BASE = [[0, 0], [0.36, 0], [0.36, 0.08], [0.3, 0.12], [0.24, 0.16]]

function chessPiece(type, m) {
  const g = new THREE.Group()
  const add = (geo, x = 0, y = 0, z = 0) => {
    const mesh = shadowed(new THREE.Mesh(geo, m))
    mesh.position.set(x, y, z)
    g.add(mesh)
    return mesh
  }
  if (type === 'p') {
    add(lathe([...BASE, [0.15, 0.35], [0.2, 0.4], [0, 0.42]]))
    add(new THREE.SphereGeometry(0.17, 20, 14), 0, 0.52)
  } else if (type === 'r') {
    add(lathe([...BASE, [0.22, 0.6], [0.3, 0.64], [0.3, 0.78], [0, 0.78]]))
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2
      add(new THREE.BoxGeometry(0.14, 0.14, 0.14), Math.sin(a) * 0.22, 0.85, Math.cos(a) * 0.22)
    }
  } else if (type === 'n') {
    add(lathe([...BASE, [0.22, 0.3], [0, 0.32]]))
    const neck = add(new THREE.BoxGeometry(0.26, 0.5, 0.36), 0, 0.52, 0.02)
    neck.rotation.x = -0.25
    const head = add(new THREE.BoxGeometry(0.24, 0.22, 0.46), 0, 0.78, -0.1)
    head.rotation.x = 0.35
    add(new THREE.ConeGeometry(0.05, 0.14, 8), 0.07, 0.95, 0.06)
    add(new THREE.ConeGeometry(0.05, 0.14, 8), -0.07, 0.95, 0.06)
  } else if (type === 'b') {
    add(lathe([...BASE, [0.13, 0.55], [0.2, 0.58], [0.1, 0.62], [0, 0.62]]))
    const mitre = add(new THREE.SphereGeometry(0.17, 20, 16), 0, 0.76)
    mitre.scale.y = 1.35
    add(new THREE.SphereGeometry(0.06, 10, 8), 0, 1.0)
  } else if (type === 'q') {
    add(lathe([...BASE, [0.15, 0.7], [0.25, 0.8], [0.22, 0.86], [0, 0.86]]))
    add(new THREE.TorusGeometry(0.2, 0.04, 8, 20), 0, 0.9).rotation.x = Math.PI / 2
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4
      add(new THREE.SphereGeometry(0.05, 8, 6), Math.sin(a) * 0.2, 0.96, Math.cos(a) * 0.2)
    }
    add(new THREE.SphereGeometry(0.08, 12, 8), 0, 1.02)
  } else {
    add(lathe([...BASE, [0.16, 0.76], [0.26, 0.84], [0.2, 0.94], [0, 0.94]]))
    add(new THREE.BoxGeometry(0.08, 0.3, 0.08), 0, 1.1)
    add(new THREE.BoxGeometry(0.24, 0.08, 0.08), 0, 1.12)
  }
  g.scale.setScalar(PIECE_SCALE)
  return g
}

// Pieces are copies of one ready-made piece per kind (makeBoardGame's
// `copyOf`): the copies share its shapes, so a new piece costs nearly
// nothing and the game never stutters making one (2026-12-12). The shapes
// are freed once, when the game closes.

// --- the games ------------------------------------------------------------

// One board game on the stage. id: 'chess' | 'ck' | 'c4' | 'ttt'.
// skinUrl: your character's skin (Settings' skin; default skin if none).
export function makeBoardGame(id, { skinUrl = null } = {}) {
  const sq = id === 'chess' || id === 'ck'
  const half = sq ? 4 * SQ_SIZE : id === 'ttt' ? 1.5 * CELL : 3.5 * CW + 0.6
  // Where your character and the zombie start (you on your side, facing in).
  const homeMe = sq ? { x: -1.3, z: half + 2.2, face: Math.PI } : id === 'ttt' ? { x: -1.3, z: half + 2.4, face: Math.PI } : { x: 0, z: 9, face: Math.PI }
  const homeZed = sq ? { x: 1.3, z: -half - 2.2, face: 0 } : id === 'ttt' ? { x: 1.3, z: -half - 2.4, face: 0 } : { x: 0, z: -4, face: 0 }
  // You start looking straight ahead (-z): down at the board a little, or up
  // at the Connect Four wall. (Eye spots are guesses.)
  const look = id === 'c4' ? 0.45 : -0.4
  const G = {
    id,
    title: gameTitle(id),
    view: {
      noTable: true,
      shadow: sq ? 17 : id === 'ttt' ? 11 : 14,
      fp: {
        eye: [homeMe.x, EYE, homeMe.z],
        at: [homeMe.x, EYE + Math.tan(look) * homeMe.z, 0],
        fov: 72,
        free: true,
      },
    },
    stage: null,
    st: null, // the rules' state (chess: its own S)
    sel: -1, // the picked square (checkers/chess)
    hold: null, // what you carry: { from, obj } (from = -1: a new X / O / disc)
    done: null, // 'win' | 'lose' | 'draw'
    botIn: 0,
    bot: null, // the zombie's move in progress: { mv, phase, from, to, t }
    slides: [], // [{ obj, from, to, t }]
    pieces: new THREE.Group(),
    pieceAt: new Map(), // square / cell -> its piece object
    hoverCol: -1,
    aim: -1, // the Use spot (square / cell / column), -1 = none
    me: null, // your walker
    zed: null, // the zombie's walker
    ctl: null,
  }
  const R = GAMES[id] // checkers / C4 / TTT rules (undefined for chess)
  // One ready-made piece per kind; new pieces are copies sharing its shapes.
  const made = new Map()
  const copyOf = (kind, make) => {
    if (!made.has(kind)) made.set(kind, make())
    const o = made.get(kind).clone()
    o.userData.kind = kind
    return o
  }
  const myTurn = () => !G.done && (id === 'chess' ? G.st.turn === 'w' : G.st.turn === 0)
  const busy = () => G.slides.length > 0 || !!G.bot

  const touch = makeTouch('R')
  const tttPos = (i) => [((i % 3) - 1) * CELL, (Math.floor(i / 3) - 1) * CELL]
  const c4X = (c) => (c - 3) * CW
  const c4Y = (r) => (C4.H - 1 - r) * CW + 1.3
  const wallTop = c4Y(0) + CW / 2 + 0.4

  // The middle of a square / cell, or the front of a Connect Four column.
  const spot = (i) => (sq ? [cellX(i), cellZ(i)] : id === 'ttt' ? tttPos(i) : [c4X(i), 1.8])

  // Every move the player can make from square `from` (checkers/chess). -> [{ to, mv }]
  // (The rules make a new state every move, so the list is kept per state:
  // the Use spot asks every frame.)
  let movesOf = null
  let movesList = []
  const allMoves = () => {
    if (movesOf !== G.st) {
      movesOf = G.st
      movesList = id === 'chess' ? legal(G.st) : R.moves(G.st)
    }
    return movesList
  }
  const movesFrom = (from) => {
    if (id === 'chess') return allMoves().filter((m) => m.from === from).map((m) => ({ to: m.to, mv: m }))
    return allMoves().filter((m) => SQ.indexOf(m[0]) === from).map((m) => ({ to: SQ.indexOf(m[m.length - 1]), mv: m }))
  }
  const mine = (i) => {
    const v = G.st.b[i]
    if (id === 'chess') return !!v && white(v)
    return GAMES.ck.side(v) === 0
  }

  G.newGame = () => {
    dropHold(false)
    G.st = id === 'chess' ? newChess() : R.start()
    G.sel = -1
    G.done = null
    G.botIn = 0
    G.bot = null
    G.slides = []
    if (G.me) {
      G.me.pos.set(homeMe.x, 0, homeMe.z)
      G.me.face = homeMe.face
      G.me.halt()
      G.zed.pos.set(homeZed.x, 0, homeZed.z)
      G.zed.face = homeZed.face
      G.zed.halt()
    }
    G.stage?.resetLook?.()
    G.redraw()
    G.say()
  }

  G.say = () => {
    const s = G.stage
    if (!s) return
    const wins = loadWins()[id] || 0
    let msg
    if (G.done === 'win') msg = id === 'chess' ? t('mgChessWin') : t('mgWin')
    else if (G.done === 'lose') msg = id === 'chess' ? t('chessLose') : t('bgLose')
    else if (G.done === 'draw') msg = id === 'chess' ? t('chessStale') : t('bgDraw')
    else if (!myTurn()) msg = id === 'chess' ? t('chessThinking') : t('bgBotThinking')
    else if (G.hold) msg = t(sq ? 'mgCarry' : 'mgCarryDrop', { use: G.ctl?.useLabel() || 'E' })
    else if (id === 'chess') msg = inCheck(G.st) ? t('chessCheck') : t('mgChessYourMove')
    else {
      const jump = id === 'ck' && R.moves(G.st).some((m) => m.length > 2 || Math.abs(Math.floor(SQ.indexOf(m[0]) / 8) - Math.floor(SQ.indexOf(m[1]) / 8)) === 2)
      msg = t(jump ? 'bgMustJump' : 'bgYourMove', { side: t(`bgSide_${id}_0`) })
    }
    s.note(`${msg}  ·  ${t('mgWins', { n: wins })}`)
    s.buttons([{ label: G.done ? t('bgAgain') : t('bgNew'), act: () => G.newGame(), on: !!G.done }])
  }

  // Is the game over? Sets G.done, counts a win.
  const settle = () => {
    let res
    if (id === 'chess') {
      const r = chessResult(G.st)
      res = !r ? null : r === 'stale' ? 'draw' : G.st.turn === 'b' ? 'win' : 'lose'
    } else {
      const r = R.result(G.st)
      res = r === null ? (R.moves(G.st).length ? null : 'draw') : r === 'draw' ? 'draw' : r === 0 ? 'win' : 'lose'
    }
    if (!res) return false
    G.done = res
    if (res === 'win') {
      addWin(id)
      sfx('chime')
      G.me?.cheer()
    } else if (res === 'lose') G.zed?.cheer()
    return true
  }

  // Make a move (either side). placed = it was carried there (no hop).
  G.move = (mv, placed = false) => {
    const before = G.st
    G.st = id === 'chess' ? chessPlay(G.st, mv) : R.play(G.st, mv)
    G.sel = -1
    sfx('thud')
    G.redraw(before, mv, placed)
    if (!settle() && !myTurn()) G.botIn = BOT_WAIT_S
    G.say()
    return true
  }

  // --- carrying -----------------------------------------------------------

  // Put whatever you carry back down (back on its square). redraw = rebuild.
  function dropHold(redraw = true) {
    if (!G.hold) return
    G.hold = null
    G.sel = -1
    if (redraw && G.stage) {
      G.redraw()
      G.say()
    }
  }

  // Lift your piece on square i (or a new X / O / disc) over your head.
  function lift(i) {
    let obj
    if (i >= 0) {
      obj = G.pieceAt.get(i)
      if (!obj) return false
      G.stage.unpick(obj)
      G.pieceAt.delete(i)
      G.sel = i
    } else obj = newPiece(0)
    obj.position.set(0, 0, 0)
    obj.rotation.set(0, 0, 0)
    // In your two hands, in front of you (first person).
    if (G.stage.hands) G.stage.hands.carry(obj, CARRY_SIZE)
    else {
      obj.scale.multiplyScalar(id === 'c4' ? 0.8 : 0.55)
      if (id === 'c4') obj.rotation.x = Math.PI / 2
      G.me.carry.add(obj)
    }
    G.hold = { from: i, obj }
    sfx('pop')
    G.redrawTiles()
    G.say()
    return true
  }

  // Where you aim: the spot just in front of you.
  const aimAt = () => {
    const m = G.me
    return [m.pos.x + Math.sin(m.face) * AHEAD, m.pos.z + Math.cos(m.face) * AHEAD]
  }
  // The nearest of `list` (indexes) to your aim spot (or your feet), within reach.
  const nearest = (list, reach) => {
    const [ax, az] = aimAt()
    const m = G.me.pos
    let best = -1
    let bd = Infinity
    for (const i of list) {
      const [x, z] = spot(i)
      const d = Math.min(Math.hypot(x - ax, z - az), Math.hypot(x - m.x, z - m.z) + 0.4)
      if (d < reach && d < bd) {
        bd = d
        best = i
      }
    }
    return best
  }

  // What a Use press now would do it to: a square / cell / column, or -1.
  const useSpot = () => {
    if (!G.me || !myTurn() || busy()) return -1
    if (id === 'c4') {
      if (!G.hold || G.me.pos.z > 9.5) return -1
      const c = Math.round(G.me.pos.x / CW + 3)
      return c >= 0 && c < C4.W && C4.landing(G.st, c) >= 0 ? c : -1
    }
    if (id === 'ttt') {
      if (!G.hold) return -1
      return nearest(G.st.b.map((v, i) => (v < 0 ? i : -1)).filter((i) => i >= 0), CELL * 0.7)
    }
    if (G.hold) return nearest([G.hold.from, ...movesFrom(G.hold.from).map((m) => m.to)], SQ_SIZE * 0.75)
    const froms = new Set(allMoves().map((m) => (id === 'chess' ? m.from : SQ.indexOf(m[0]))))
    return nearest([...froms].filter(mine), SQ_SIZE * REACH + 0.6)
  }

  // A Use press: pick up, or put down.
  G.use = () => {
    if (!G.me) return false
    if (!myTurn() || busy()) return false
    const i = useSpot()
    if (!G.hold) {
      if (sq) return i >= 0 ? lift(i) : false
      return lift(-1)
    }
    if (i < 0) {
      if (G.stage) G.stage.note(t('mgNotThere'))
      return false
    }
    if (sq) {
      if (i === G.hold.from) {
        dropHold()
        return false
      }
      const m = movesFrom(G.hold.from).find((x) => x.to === i)
      G.hold = null
      return m ? G.move(m.mv, true) : false
    }
    G.hold = null
    return G.move(SQ[i], id === 'ttt')
  }

  // --- the zombie's turn -----------------------------------------------------

  // Where the zombie stands to reach spot i (just on its side of it).
  const zedStand = (i) => {
    const [x, z] = spot(i)
    if (id === 'c4') return [x, -2.4]
    return [x, z - (sq ? SQ_SIZE * 0.55 : CELL * 0.45)]
  }

  function botStep(dt) {
    const B = G.bot
    const Z = G.zed
    if (B.phase === 'go') {
      if (!Z.walkTo(...zedStand(B.from), dt)) return
      if (!sq) {
        B.phase = 'carry'
        return
      }
      B.phase = 'lift'
      B.t = 0
      Z.lookAt(...spot(B.from))
    } else if (B.phase === 'lift') {
      Z.update(dt)
      B.t += dt
      if (B.t < LIFT_S) return
      const obj = G.pieceAt.get(B.from)
      if (obj) {
        G.stage.unpick(obj)
        G.pieceAt.delete(B.from)
        obj.position.set(0, 0, 0)
        obj.rotation.set(0, 0, 0)
        obj.scale.multiplyScalar(0.55)
        Z.carry.add(obj)
      }
      sfx('pop')
      B.phase = 'carry'
    } else if (B.phase === 'carry') {
      if (!Z.walkTo(...zedStand(B.to), dt)) return
      Z.lookAt(spot(B.to)[0], id === 'c4' ? 0 : spot(B.to)[1])
      G.bot = null
      // c4: the disc goes in at the top and drops; the rest are put down.
      G.move(B.mv, id !== 'c4')
    }
  }

  function startBot() {
    const mv = id === 'chess' ? aiMove(G.st) : R.bot(G.st)
    if (!mv) return
    let from
    let to
    if (id === 'chess') {
      from = mv.from
      to = mv.to
    } else if (id === 'ck') {
      from = SQ.indexOf(mv[0])
      to = SQ.indexOf(mv[mv.length - 1])
    } else {
      from = to = SQ.indexOf(mv)
      // It brings a new O / disc of its own.
      const obj = newPiece(1)
      obj.scale.multiplyScalar(id === 'c4' ? 0.8 : 0.55)
      if (id === 'c4') obj.rotation.x = Math.PI / 2
      G.zed.carry.add(obj)
    }
    G.bot = { mv, phase: 'go', from, to, t: 0 }
  }

  // Bump out of pieces, the zombie and the wall; stay in the park.
  const bump = (p) => {
    const keepOut = (x, z, r) => {
      const dx = p.x - x
      const dz = p.z - z
      const d = Math.hypot(dx, dz)
      if (d >= r || d < 1e-6) return
      p.x = x + (dx / d) * r
      p.z = z + (dz / d) * r
    }
    // Twice, so squeezing between two pieces settles instead of shaking.
    for (let pass = 0; pass < 2; pass++) {
      if (sq || id === 'ttt') {
        // (Chess: a bit less than a piece's foot, so you can squeeze between them.)
        const pr = id === 'chess' ? 0.72 : id === 'ck' ? 1.0 : 1.35
        for (const i of G.pieceAt.keys()) keepOut(...spot(i), pr + WALK_R)
      }
      if (G.zed) keepOut(G.zed.pos.x, G.zed.pos.z, WALK_R * 2)
    }
    const lim = half + 9
    p.x = Math.max(-lim, Math.min(lim, p.x))
    p.z = Math.max(id === 'c4' ? 1.1 : -lim, Math.min(lim, p.z))
  }

  // Your eyes (first person), over your feet - a win's jump lifts them too.
  G.eye = () => {
    const p = G.me?.pos
    return p ? { x: p.x, y: p.y + EYE, z: p.z } : null
  }

  // A spot's middle in the world (where a hand reaches for it).
  const spotPt = (i, out) => {
    if (id === 'c4') {
      const r = C4.landing(G.st, i)
      return out.set(c4X(i), r >= 0 ? c4Y(r) : wallTop, 0.3)
    }
    const [x, z] = spot(i)
    return out.set(x, sq && G.pieceAt.has(i) ? 1.2 : 0.2, z)
  }
  const handPt = new THREE.Vector3()

  // Your arms: both hands round a carried piece; else the right hand reaches
  // a little towards a piece you could lift, or to a tapped spot for a
  // moment. Walking bobs them.
  function moveHands(dt) {
    const H = G.stage?.hands
    if (!H || !G.me) return
    const b = G.me.speed > 0.5 ? Math.sin(G.me.phase * 2) * 0.035 : 0
    if (G.hold) {
      H.set('L', { x: -0.2, y: -0.6 + b, push: 0.3 })
      H.set('R', { x: 0.2, y: -0.6 + b, push: 0.3 })
      return
    }
    H.set('L', { x: REST.L.x, y: REST.L.y + b, push: 0 })
    if (touch.step(G.stage, dt)) return
    if (G.aim >= 0 && sq) {
      H.aim('R', spotPt(G.aim, handPt), G.stage.camera, 0.3)
      H.set('R', { push: 0.15 })
    } else H.set('R', { x: REST.R.x, y: REST.R.y - b, push: 0 })
  }

  G.key = (e, down) => G.ctl?.key(e, down) || false

  let lastAim = null
  G.update = (dt) => {
    for (const s of G.slides) {
      s.t = Math.min(1, s.t + dt / (s.dur || SLIDE_S))
      const k = s.drop ? s.t * s.t : 1 - (1 - s.t) * (1 - s.t)
      s.obj.position.lerpVectors(s.from, s.to, k)
      if (!s.drop) s.obj.position.y += Math.sin(s.t * Math.PI) * 2.2
    }
    G.slides = G.slides.filter((s) => s.t < 1)
    if (G.me && G.stage) {
      // Walk the way you look (MiniWalker's dir wants the camera's "behind" angle).
      const yaw = G.stage.lookYaw()
      const [dx, dz] = G.ctl.dir(yaw + Math.PI)
      const p = G.me.pos
      const x0 = p.x
      const z0 = p.z
      G.me.update(dt, dx * WALK_SPEED, dz * WALK_SPEED)
      const x1 = p.x
      const z1 = p.z
      bump(p)
      // Pushed back by a piece: drop the speed that went into it, so you
      // slide along it softly instead of pushing and bouncing.
      if (dt > 0 && (p.x !== x1 || p.z !== z1)) {
        G.me.vx = (p.x - x0) / dt
        G.me.vz = (p.z - z0) / dt
      }
      // You face where you look (your Use spot is in front of your eyes).
      G.me.face = yaw
    }
    if (G.bot) botStep(dt)
    else {
      G.zed?.update(dt)
      if (G.botIn > 0) {
        G.botIn -= dt
        if (G.botIn <= 0 && !G.done && !myTurn()) startBot()
      }
    }
    // Light up the Use spot when it changes.
    G.aim = useSpot()
    const key = `${G.aim}/${G.sel}/${!!G.hold}`
    if (key !== lastAim) {
      lastAim = key
      G.redrawTiles()
    }
    moveHands(dt)
  }

  // --- drawing, per game ---

  let tiles = null
  let c4Ghost = null
  const tttCells = []
  const matA = id === 'chess' ? mat(0xf2e6cf, { roughness: 0.35 }) : id === 'ttt' ? mat(0xd8343a) : mat(0xc8242c, { roughness: 0.4 })
  const matB = id === 'chess' ? mat(0x2a2522, { roughness: 0.35 }) : id === 'ttt' ? mat(0x2f6fe0) : id === 'c4' ? mat(0xf5c518, { roughness: 0.4 }) : mat(0x1d1d1f, { roughness: 0.4 })
  const kingMat = mat(0xffd23f, { metalness: 0.6, roughness: 0.3 })

  // A new piece for side 0 (you) / 1 (the zombie): X / O, a disc, a checker
  // (a copy of the ready-made one).
  function newPiece(side, king = false) {
    const kind = id === 'ttt' ? `t${side}` : id === 'c4' ? `d${side}` : `c${side}${king ? 'k' : ''}`
    return copyOf(kind, () => newPieceShape(side, king))
  }

  // Makes the ready-made piece itself.
  function newPieceShape(side, king = false) {
    if (id === 'ttt') {
      const p = new THREE.Group()
      if (side === 0) {
        for (const a of [Math.PI / 4, -Math.PI / 4]) {
          const bar = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.1, 0.6), matA))
          bar.rotation.z = a
          bar.position.y = 1.6
          p.add(bar)
        }
      } else {
        const o = shadowed(new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.32, 14, 32), matB))
        o.position.y = 1.4
        p.add(o)
      }
      return p
    }
    if (id === 'c4') {
      const d = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 0.42, 32), side ? matB : matA))
      d.rotation.x = Math.PI / 2
      const g = new THREE.Group()
      g.add(d)
      return g
    }
    const p = new THREE.Group()
    const m = side ? matB : matA
    const disc = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.08, 0.5, 32), m))
    disc.position.y = 0.25
    p.add(disc)
    if (king) {
      const top = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.08, 0.5, 32), m))
      top.position.y = 0.78
      const crown = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.13, 10, 24), kingMat))
      crown.rotation.x = Math.PI / 2
      crown.position.y = 1.08
      p.add(top, crown)
    }
    return p
  }

  G.build = (stage) => {
    G.stage = stage
    park(stage, half)
    stage.root.add(G.pieces)
    if (id === 'chess') tiles = checkerBoard(stage, 0xead8b5, 0x8b5a33)
    else if (id === 'ck') tiles = checkerBoard(stage, 0xe9d6ad, 0x3f6b3a)
    else if (id === 'ttt') {
      const base = shadowed(new THREE.Mesh(new THREE.BoxGeometry(3 * CELL + 1, 0.3, 3 * CELL + 1), mat(0x8a5a32)))
      base.position.y = -0.15
      stage.root.add(base)
      const bar = mat(0xf0e6d2)
      for (const k of [-CELL / 2, CELL / 2]) {
        const a = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 3 * CELL), bar))
        a.position.set(k, 0.15, 0)
        const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(3 * CELL, 0.3, 0.3), bar))
        b.position.set(0, 0.15, k)
        stage.root.add(a, b)
      }
      for (let i = 0; i < 9; i++) {
        const cell = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.9, 0.05, CELL * 0.9), new THREE.MeshBasicMaterial({ color: 0x7fd0ff, transparent: true, opacity: 0, depthWrite: false }))
        const [x, z] = tttPos(i)
        cell.position.set(x, 0.04, z)
        stage.pickable(cell, i)
        tttCells.push(cell)
        stage.root.add(cell)
      }
    } else {
      // Connect Four: a giant blue wall with round holes, front and back, on feet.
      const w = 3.5 * CW + 0.5
      const shape = new THREE.Shape()
      shape.moveTo(-w, 0)
      shape.lineTo(w, 0)
      shape.lineTo(w, wallTop)
      shape.lineTo(-w, wallTop)
      shape.lineTo(-w, 0)
      for (let r = 0; r < C4.H; r++) {
        for (let c = 0; c < C4.W; c++) {
          const hole = new THREE.Path()
          hole.absarc(c4X(c), c4Y(r), 0.9, 0, Math.PI * 2, true)
          shape.holes.push(hole)
        }
      }
      const plateGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false, curveSegments: 24 })
      const blue = mat(0x1d4fd0, { roughness: 0.4 })
      for (const z of [0.28, -0.5]) {
        const p = shadowed(new THREE.Mesh(plateGeo, blue))
        p.position.z = z
        stage.root.add(p)
      }
      for (const x of [-w - 0.2, w + 0.2]) {
        const side = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.4, wallTop, 1.0), blue))
        side.position.set(x, wallTop / 2, 0)
        const foot = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 4.4), blue))
        foot.position.set(x, 0.25, 0)
        stage.root.add(side, foot)
      }
      for (let c = 0; c < C4.W; c++) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(CW * 0.98, wallTop + 3, 1.4), new THREE.MeshBasicMaterial({ visible: false }))
        col.position.set(c4X(c), (wallTop + 3) / 2, 0)
        stage.pickable(col, c)
        stage.root.add(col)
      }
      c4Ghost = newPiece(0)
      c4Ghost.children[0].material = matA.clone()
      c4Ghost.children[0].material.transparent = true
      c4Ghost.children[0].material.opacity = 0.55
      c4Ghost.children[0].castShadow = false
      c4Ghost.visible = false
      stage.root.add(c4Ghost)
    }
    // You and the chess zombie.
    // (First person: you're not drawn - you see through your eyes, your
    // arms are MiniStage's hands.)
    G.me = makeWalker(stage, skinUrl || DEFAULT_SKIN_DATA_URL, homeMe, { noBody: !!stage.fp })
    G.zed = makeWalker(stage, ZOMBIE_SKIN, homeZed)
    G.ctl = makeWalkControls(stage, () => G.use())
    stage.setHelp(G.ctl.touch() ? t('mgWalkHelpTouch') : t('mgWalkHelp', { use: G.ctl.useLabel() }))
    G.newGame()
  }

  // Put every piece where the state says. before/mv: the move just made,
  // so the moved piece hops (or a disc drops) instead of jumping; placed =
  // it was carried there (it's set down gently). Pieces that didn't change
  // stay as they are - only the moved / new / taken ones change (2026-12-12).
  G.redraw = (before = null, mv = null, placed = false) => {
    if (!G.stage) return
    // Carried pieces go (the state puts them back where they belong).
    for (const w of [G.me, G.zed]) w?.carry.clear()
    G.stage.hands?.carry(null)
    G.hold = null
    G.slides = []
    const old = new Map(G.pieceAt)
    G.pieceAt.clear()
    // The piece for spot i (kept if it's the same kind and didn't move).
    const put = (i, kind, make, x, y, z, fresh = false) => {
      let p = old.get(i)
      if (p && p.userData.kind === kind && !fresh) old.delete(i)
      else {
        p = make()
        G.pieces.add(p)
        if (sq) G.stage.pickable(p, i)
      }
      p.position.set(x, y, z)
      G.pieceAt.set(i, p)
      return p
    }
    const gentle = (p, h) => G.slides.push({ obj: p, from: new THREE.Vector3(p.position.x, p.position.y + h, p.position.z), to: p.position.clone(), t: 0, drop: true, dur: 0.18 })
    const done = () => {
      // Taken (or moved) pieces that are no longer on the board.
      for (const p of old.values()) {
        G.stage.unpick(p)
        G.pieces.remove(p)
      }
    }
    if (id === 'ttt') {
      const at = mv ? SQ.indexOf(mv) : -1
      G.st.b.forEach((v, i) => {
        if (v < 0) return
        const [x, z] = tttPos(i)
        const p = put(i, `t${v}`, () => newPiece(v), x, 0, z, i === at)
        if (i !== at) return
        if (placed) gentle(p, 1.4)
        else G.slides.push({ obj: p, from: new THREE.Vector3(x, 5, z), to: p.position.clone(), t: 0, drop: true, dur: 0.3 })
      })
      done()
      G.redrawTiles()
      return
    }
    if (id === 'c4') {
      G.st.b.forEach((v, i) => {
        if (v < 0) return
        const r = Math.floor(i / C4.W)
        const c = i % C4.W
        const fresh = !!before && before.b[i] < 0
        const d = put(i, `d${v}`, () => newPiece(v), c4X(c), c4Y(r), -0.11, fresh)
        if (fresh) G.slides.push({ obj: d, from: new THREE.Vector3(c4X(c), wallTop + 1.5, -0.11), to: d.position.clone(), t: 0, drop: true, dur: 0.16 + 0.07 * r })
      })
      done()
      G.hover(G.hoverCol)
      return
    }
    // Checkers and chess: pieces on squares.
    let movedTo = -1
    let movedFrom = -1
    if (mv) {
      movedFrom = id === 'chess' ? mv.from : SQ.indexOf(mv[0])
      movedTo = id === 'chess' ? mv.to : SQ.indexOf(mv[mv.length - 1])
    }
    G.st.b.forEach((v, i) => {
      let kind
      let make
      if (id === 'chess') {
        if (!v) return
        kind = v
        make = () => {
          const p = copyOf(v, () => chessPiece(v.toLowerCase(), white(v) ? matA : matB))
          // Black's pieces face White (the knights look across the board).
          p.rotation.y = white(v) ? 0 : Math.PI
          return p
        }
      } else {
        const side = GAMES.ck.side(v)
        if (side < 0) return
        const king = GAMES.ck.king(v)
        kind = `c${side}${king ? 'k' : ''}`
        make = () => copyOf(kind, () => newPieceShape(side, king))
      }
      const p = put(i, kind, make, cellX(i), 0, cellZ(i), i === movedTo)
      if (i !== movedTo || movedFrom < 0) return
      if (placed) gentle(p, 1.6)
      else G.slides.push({ obj: p, from: new THREE.Vector3(cellX(movedFrom), 0, cellZ(movedFrom)), to: p.position.clone(), t: 0 })
    })
    done()
    G.redrawTiles()
  }

  // Light up the picked square, where it can go, and the Use spot.
  G.redrawTiles = () => {
    if (tiles) paintTiles(tiles, G.sel, G.sel >= 0 ? movesFrom(G.sel).map((m) => m.to) : [], G.aim)
    tttCells.forEach((c, i) => {
      c.material.opacity = i === G.aim ? 0.35 : 0
    })
    if (id === 'c4') G.hover(G.aim >= 0 ? G.aim : G.hoverCol)
  }

  // Connect Four: a see-through disc sits in the hole it would land in, in
  // the column under the mouse (or the one you stand in front of, carrying
  // a disc). First person: it's where you can see it, not over the top.
  G.hover = (d) => {
    if (id !== 'c4' || !c4Ghost) return
    if (d !== G.aim) G.hoverCol = typeof d === 'number' ? d : -1
    const col = G.aim >= 0 ? G.aim : G.hoverCol
    const ok = col >= 0 && myTurn() && !busy() && C4.landing(G.st, col) >= 0
    c4Ghost.visible = ok
    if (ok) c4Ghost.position.set(c4X(col), c4Y(C4.landing(G.st, col)), -0.11)
  }

  // A tap on a square / cell / column.
  G.pick = (d) => {
    if (G.stage) touch.touch(spotPt(d, handPt))
    return G.tap(d)
  }
  G.tap = (i) => {
    if (!myTurn() || busy()) return false
    if (id === 'ttt' || id === 'c4') {
      const mv = SQ[i]
      if (!R.moves(G.st).includes(mv)) return false
      G.hold = null
      return G.move(mv)
    }
    if (G.sel >= 0) {
      const m = movesFrom(G.sel).find((x) => x.to === i)
      if (m) {
        G.hold = null
        return G.move(m.mv)
      }
    }
    // Carrying something and tapped another piece: put it back first.
    if (G.hold) dropHold()
    G.sel = movesFrom(i).length ? i : -1
    G.redrawTiles()
    return false
  }

  G.dispose = () => {
    G.ctl?.dispose()
    for (const o of made.values()) o.traverse((m) => m.geometry?.dispose())
    made.clear()
    G.stage = null
  }
  return G
}
