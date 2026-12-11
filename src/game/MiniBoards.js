// The board games of the Minigames tab, in 3D (2026-12-11): Chess,
// Checkers, Connect Four and Tic-Tac-Toe. They used to be flat pop-ups at
// camp (CampArcade.js chess, CampBoardGames.js); the rules and bots are
// still ChessRules.js and BoardGamesRules.js.
//
// You play the bot: you move first (White in chess, red in checkers and
// Connect Four, X in Tic-Tac-Toe). Tap a piece, then where it goes (its
// squares light up green); in Connect Four tap a column. No coins (coins
// only exist inside a zombie run) - wins against the bot are counted on
// this device instead (WINS_KEY). Played on MiniStage.js. Numbers are
// guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { GAMES, SQ, C4 } from './BoardGamesRules.js'
import { newChess, legal, play as chessPlay, inCheck, chessResult, aiMove, white } from './ChessRules.js'

export const WINS_KEY = 'gayz-mini-wins'
export const BOT_WAIT_S = 0.6 // the bot "thinks" at least this long
export const SLIDE_S = 0.28 // a moved piece slides this long
export const BOARD_IDS = ['chess', 'ck', 'c4', 'ttt']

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

function addWin(id) {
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
const cellX = (i) => (i % 8) - 3.5
const cellZ = (i) => Math.floor(i / 8) - 3.5

// A wooden 8x8 board with a frame. -> { group, tiles[64] }
function checkerBoard(stage, light, dark) {
  const g = new THREE.Group()
  const frame = shadowed(new THREE.Mesh(new THREE.BoxGeometry(9, 0.35, 9), mat(0x5a361c)))
  frame.position.y = -0.2
  g.add(frame)
  const tiles = []
  const tileGeo = new THREE.BoxGeometry(1, 0.1, 1)
  for (let i = 0; i < 64; i++) {
    const dk = (Math.floor(i / 8) + (i % 8)) % 2 === 1
    const m = new THREE.Mesh(tileGeo, mat(dk ? dark : light, { emissive: 0x000000 }))
    m.position.set(cellX(i), 0, cellZ(i))
    m.receiveShadow = true
    m.userData.base = dk ? dark : light
    stage.pickable(m, i)
    tiles.push(m)
    g.add(m)
  }
  stage.root.add(g)
  return { group: g, tiles }
}

// Light up tiles: pick = yellow, to = green.
function paintTiles(tiles, pick, to) {
  tiles.forEach((m, i) => {
    const c = i === pick ? 0x8a6a00 : to.includes(i) ? 0x1f6e1f : 0x000000
    m.material.emissive.setHex(c)
  })
}

// --- chess pieces -------------------------------------------------------

const lathe = (pts, seg = 24) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg)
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
    add(new THREE.SphereGeometry(0.17, 18, 12), 0, 0.52)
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
    const mitre = add(new THREE.SphereGeometry(0.17, 18, 14), 0, 0.76)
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
  return g
}

// --- the games ------------------------------------------------------------

// One board game on the stage. id: 'chess' | 'ck' | 'c4' | 'ttt'.
export function makeBoardGame(id) {
  const G = {
    id,
    title: gameTitle(id),
    view: id === 'c4' ? { yaw: 0, pitch: 0.22, dist: 16, y: 3.3 } : id === 'ttt' ? { yaw: 0, pitch: 1.0, dist: 7.5 } : { yaw: 0, pitch: 0.95, dist: 13.5 },
    stage: null,
    st: null, // the rules' state (chess: its own S)
    sel: -1, // the picked square (checkers/chess)
    done: null, // 'win' | 'lose' | 'draw'
    botIn: 0,
    slides: [], // [{ obj, from, to, t }]
    pieces: new THREE.Group(),
    hoverCol: -1,
  }
  const R = GAMES[id] // checkers / C4 / TTT rules (undefined for chess)
  const myTurn = () => !G.done && (id === 'chess' ? G.st.turn === 'w' : G.st.turn === 0)

  // Every move the player can make from square `from` (checkers/chess). -> [{ to, mv }]
  const movesFrom = (from) => {
    if (id === 'chess') return legal(G.st).filter((m) => m.from === from).map((m) => ({ to: m.to, mv: m }))
    return R.moves(G.st).filter((m) => SQ.indexOf(m[0]) === from).map((m) => ({ to: SQ.indexOf(m[m.length - 1]), mv: m }))
  }

  G.newGame = () => {
    G.st = id === 'chess' ? newChess() : R.start()
    G.sel = -1
    G.done = null
    G.botIn = 0
    G.slides = []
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
    }
    return true
  }

  // Make a move (either side). from/to: squares for the slide.
  G.move = (mv) => {
    const before = G.st
    G.st = id === 'chess' ? chessPlay(G.st, mv) : R.play(G.st, mv)
    G.sel = -1
    sfx('thud')
    G.redraw(before, mv)
    if (!settle() && !myTurn()) G.botIn = BOT_WAIT_S
    G.say()
    return true
  }

  G.update = (dt) => {
    for (const s of G.slides) {
      s.t = Math.min(1, s.t + dt / (s.dur || SLIDE_S))
      const k = s.drop ? s.t * s.t : 1 - (1 - s.t) * (1 - s.t)
      s.obj.position.lerpVectors(s.from, s.to, k)
      if (!s.drop) s.obj.position.y += Math.sin(s.t * Math.PI) * 0.5
    }
    G.slides = G.slides.filter((s) => s.t < 1)
    if (G.botIn > 0) {
      G.botIn -= dt
      if (G.botIn <= 0 && !G.done && !myTurn()) {
        const mv = id === 'chess' ? aiMove(G.st) : R.bot(G.st)
        if (mv) G.move(mv)
      }
    }
  }

  // --- drawing, per game ---

  let tiles = null
  let c4Ghost = null
  const tttCells = []
  const matA = id === 'chess' ? mat(0xf2e6cf, { roughness: 0.35 }) : id === 'ttt' ? mat(0xd8343a) : mat(0xc8242c, { roughness: 0.4 })
  const matB = id === 'chess' ? mat(0x2a2522, { roughness: 0.35 }) : id === 'ttt' ? mat(0x2f6fe0) : id === 'c4' ? mat(0xf5c518, { roughness: 0.4 }) : mat(0x1d1d1f, { roughness: 0.4 })
  const kingMat = mat(0xffd23f, { metalness: 0.6, roughness: 0.3 })

  const c4X = (c) => c - 3
  const c4Y = (r) => (C4.H - 1 - r) + 0.75
  const c4Disc = (side) => {
    const d = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 28), side ? matB : matA))
    d.rotation.x = Math.PI / 2
    return d
  }

  G.build = (stage) => {
    G.stage = stage
    stage.root.add(G.pieces)
    if (id === 'chess') tiles = checkerBoard(stage, 0xead8b5, 0x8b5a33).tiles
    else if (id === 'ck') tiles = checkerBoard(stage, 0xe9d6ad, 0x3f6b3a).tiles
    else if (id === 'ttt') {
      const base = shadowed(new THREE.Mesh(new THREE.BoxGeometry(4, 0.3, 4), mat(0x8a5a32)))
      base.position.y = -0.15
      stage.root.add(base)
      const bar = mat(0xf0e6d2)
      for (const k of [-0.6, 0.6]) {
        const a = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 3.6), bar))
        a.position.set(k, 0.07, 0)
        const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, 0.1), bar))
        b.position.set(0, 0.07, k)
        stage.root.add(a, b)
      }
      for (let i = 0; i < 9; i++) {
        const cell = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 1.1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }))
        cell.position.set((i % 3 - 1) * 1.2, 0.03, (Math.floor(i / 3) - 1) * 1.2)
        stage.pickable(cell, i)
        tttCells.push(cell)
        stage.root.add(cell)
      }
    } else {
      // Connect Four: a blue frame with round holes, front and back, on feet.
      const shape = new THREE.Shape()
      shape.moveTo(-3.8, 0)
      shape.lineTo(3.8, 0)
      shape.lineTo(3.8, C4.H + 0.5)
      shape.lineTo(-3.8, C4.H + 0.5)
      shape.lineTo(-3.8, 0)
      for (let r = 0; r < C4.H; r++) {
        for (let c = 0; c < C4.W; c++) {
          const hole = new THREE.Path()
          hole.absarc(c4X(c), c4Y(r), 0.4, 0, Math.PI * 2, true)
          shape.holes.push(hole)
        }
      }
      const plateGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false, curveSegments: 20 })
      const blue = mat(0x1d4fd0, { roughness: 0.4 })
      for (const z of [0.2, -0.32]) {
        const p = shadowed(new THREE.Mesh(plateGeo, blue))
        p.position.z = z
        stage.root.add(p)
      }
      for (const x of [-3.9, 3.9]) {
        const side = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.2, C4.H + 0.5, 0.64), blue))
        side.position.set(x, (C4.H + 0.5) / 2, 0)
        const foot = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 2.2), blue))
        foot.position.set(x, 0.1, 0)
        stage.root.add(side, foot)
      }
      for (let c = 0; c < C4.W; c++) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.98, C4.H + 1.6, 1), new THREE.MeshBasicMaterial({ visible: false }))
        col.position.set(c4X(c), (C4.H + 1.6) / 2, 0)
        stage.pickable(col, c)
        stage.root.add(col)
      }
      c4Ghost = c4Disc(0)
      c4Ghost.material = matA.clone()
      c4Ghost.material.transparent = true
      c4Ghost.material.opacity = 0.55
      c4Ghost.visible = false
      c4Ghost.castShadow = false
      stage.root.add(c4Ghost)
    }
    G.newGame()
  }

  // Put every piece where the state says. before/mv: the move just made,
  // so the moved piece slides (or a disc drops) instead of jumping.
  G.redraw = (before = null, mv = null) => {
    if (!G.stage) return
    // Old pieces: stop hitting them, free their shapes (materials are shared).
    for (const o of G.pieces.children) {
      G.stage.unpick(o)
      o.traverse((m) => m.geometry?.dispose())
    }
    G.pieces.clear()
    G.slides = []
    if (id === 'ttt') {
      G.st.b.forEach((v, i) => {
        if (v < 0) return
        const x = (i % 3 - 1) * 1.2
        const z = (Math.floor(i / 3) - 1) * 1.2
        let p
        if (v === 0) {
          p = new THREE.Group()
          for (const a of [Math.PI / 4, -Math.PI / 4]) {
            const bar = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.2, 0.2), matA))
            bar.rotation.y = a
            p.add(bar)
          }
        } else {
          p = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.1, 12, 28), matB))
          p.rotation.x = Math.PI / 2
        }
        p.position.set(x, 0.2, z)
        G.pieces.add(p)
        if (mv && SQ.indexOf(mv) === i) G.slides.push({ obj: p, from: new THREE.Vector3(x, 2, z), to: p.position.clone(), t: 0, drop: true, dur: 0.22 })
      })
      return
    }
    if (id === 'c4') {
      G.st.b.forEach((v, i) => {
        if (v < 0) return
        const r = Math.floor(i / C4.W)
        const c = i % C4.W
        const d = c4Disc(v)
        d.position.set(c4X(c), c4Y(r), -0.06)
        G.pieces.add(d)
        if (mv && before && before.b[i] < 0) G.slides.push({ obj: d, from: new THREE.Vector3(c4X(c), C4.H + 1.2, -0.06), to: d.position.clone(), t: 0, drop: true, dur: 0.12 + 0.06 * r })
      })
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
      let p
      if (id === 'chess') {
        if (!v) return
        p = chessPiece(v.toLowerCase(), white(v) ? matA : matB)
        // Black's pieces face White (the knights look across the board).
        p.rotation.y = white(v) ? 0 : Math.PI
      } else {
        const side = GAMES.ck.side(v)
        if (side < 0) return
        p = new THREE.Group()
        const disc = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.18, 28), side ? matB : matA))
        disc.position.y = 0.14
        p.add(disc)
        if (GAMES.ck.king(v)) {
          const top = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.18, 28), side ? matB : matA))
          top.position.y = 0.33
          const crown = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 8, 20), kingMat))
          crown.rotation.x = Math.PI / 2
          crown.position.y = 0.43
          p.add(top, crown)
        }
      }
      p.position.set(cellX(i), 0.05, cellZ(i))
      G.stage.pickable(p, i)
      G.pieces.add(p)
      if (i === movedTo && movedFrom >= 0) G.slides.push({ obj: p, from: new THREE.Vector3(cellX(movedFrom), 0.05, cellZ(movedFrom)), to: p.position.clone(), t: 0 })
    })
    paintTiles(tiles, G.sel, G.sel >= 0 ? movesFrom(G.sel).map((m) => m.to) : [])
  }

  // Connect Four: a see-through disc floats over the column under the mouse.
  G.hover = (d) => {
    if (id !== 'c4' || !c4Ghost) return
    G.hoverCol = typeof d === 'number' ? d : -1
    const ok = G.hoverCol >= 0 && myTurn() && C4.landing(G.st, G.hoverCol) >= 0
    c4Ghost.visible = ok
    if (ok) c4Ghost.position.set(c4X(G.hoverCol), C4.H + 1.1, -0.06)
  }

  // A tap on a square / cell / column.
  G.pick = (d) => G.tap(d)
  G.tap = (i) => {
    if (!myTurn() || G.slides.length) return false
    if (id === 'ttt') {
      const mv = SQ[i]
      return R.moves(G.st).includes(mv) ? G.move(mv) : false
    }
    if (id === 'c4') {
      const mv = SQ[i]
      return R.moves(G.st).includes(mv) ? G.move(mv) : false
    }
    if (G.sel >= 0) {
      const m = movesFrom(G.sel).find((x) => x.to === i)
      if (m) return G.move(m.mv)
    }
    G.sel = movesFrom(i).length ? i : -1
    paintTiles(tiles, G.sel, G.sel >= 0 ? movesFrom(G.sel).map((m) => m.to) : [])
    return false
  }

  G.dispose = () => {
    G.stage = null
  }
  return G
}
