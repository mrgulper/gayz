// The rules and bots for the Board Games (CampBoardGames.js until it left
// camp on 2026-12-11; now MiniBoards.js): Tic-Tac-Toe, Connect Four, Checkers.
//
// Every game has the same shape, so the table (and the server sync) never
// needs to know which one it is:
//   start() -> a new state (side 0 moves first)
//   moves(st) -> the legal moves, each a short string
//   play(st, mv) -> the next state (mv must be in moves(st))
//   result(st) -> null (still going), 0 or 1 (that side won) or 'draw'
//   bot(st, rnd) -> the bot's move
// A move is made of characters from SQ (one per cell / column / square),
// so a whole game is the moves joined by '.' (what `bg.m` carries online).
// Pure maths, no Three.js, no DOM.

export const SQ = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-'
export const MAX_MOVES = 300 // a game this long is a draw
const chr = (i) => SQ[i]
const idx = (c) => SQ.indexOf(c)

// Bots slip now and then so they can be beaten (guessed numbers).
export const TTT_SLIP = 0.3
export const C4_SLIP = 0.1
export const C4_DEPTH = 5
export const CK_DEPTH = 6
export const CK_SLIP = 0.15 // a weaker (random) move now and then

// --- Tic-Tac-Toe: 9 cells, row by row; -1 empty, else the side. ---

const TTT_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]]

function tttWinner(b) {
  for (const [a, c, d] of TTT_LINES) if (b[a] >= 0 && b[a] === b[c] && b[a] === b[d]) return b[a]
  return -1
}

export const TTT = {
  id: 'ttt',
  start: () => ({ b: Array(9).fill(-1), turn: 0, n: 0 }),
  moves(st) {
    if (TTT.result(st) !== null) return []
    const out = []
    for (let i = 0; i < 9; i++) if (st.b[i] < 0) out.push(chr(i))
    return out
  },
  play(st, mv) {
    const b = st.b.slice()
    b[idx(mv)] = st.turn
    return { b, turn: 1 - st.turn, n: st.n + 1 }
  },
  result(st) {
    const w = tttWinner(st.b)
    if (w >= 0) return w
    return st.b.every((v) => v >= 0) ? 'draw' : null
  },
  bot(st, rnd = Math.random) {
    const ms = TTT.moves(st)
    if (!ms.length) return null
    if (rnd() < TTT_SLIP) return ms[Math.floor(rnd() * ms.length)]
    // Perfect play otherwise (it's only 9 cells).
    const me = st.turn
    const score = (s, depth) => {
      const r = TTT.result(s)
      if (r === me) return 10 - depth
      if (r === 'draw') return 0
      if (r !== null) return depth - 10
      const vals = TTT.moves(s).map((m) => score(TTT.play(s, m), depth + 1))
      return s.turn === me ? Math.max(...vals) : Math.min(...vals)
    }
    return pickBest(ms, (m) => score(TTT.play(st, m), 1), rnd)
  },
}

// --- Connect Four: 7 columns x 6 rows, row 0 at the top. A move is the
// column; the piece drops to the lowest empty cell. ---

const C4_W = 7
const C4_H = 6

function c4Lines() {
  const out = []
  for (let r = 0; r < C4_H; r++) {
    for (let c = 0; c < C4_W; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        const er = r + dr * 3
        const ec = c + dc * 3
        if (er < 0 || er >= C4_H || ec < 0 || ec >= C4_W) continue
        out.push([0, 1, 2, 3].map((k) => (r + dr * k) * C4_W + c + dc * k))
      }
    }
  }
  return out
}
const C4_LINES = c4Lines()

function c4Winner(b) {
  for (const l of C4_LINES) {
    const v = b[l[0]]
    if (v >= 0 && b[l[1]] === v && b[l[2]] === v && b[l[3]] === v) return v
  }
  return -1
}

// How good the board looks for `me` (open lines of 2 and 3, the middle).
function c4Eval(b, me) {
  let sc = 0
  for (const l of C4_LINES) {
    let mine = 0
    let theirs = 0
    for (const i of l) {
      if (b[i] === me) mine++
      else if (b[i] >= 0) theirs++
    }
    if (mine && theirs) continue
    if (mine) sc += mine === 3 ? 6 : mine === 2 ? 2 : 0
    if (theirs) sc -= theirs === 3 ? 7 : theirs === 2 ? 2 : 0
  }
  for (let r = 0; r < C4_H; r++) {
    if (b[r * C4_W + 3] === me) sc += 1
    else if (b[r * C4_W + 3] >= 0) sc -= 1
  }
  return sc
}

export const C4 = {
  id: 'c4',
  W: C4_W,
  H: C4_H,
  start: () => ({ b: Array(C4_W * C4_H).fill(-1), turn: 0, n: 0 }),
  moves(st) {
    if (C4.result(st) !== null) return []
    const out = []
    for (let c = 0; c < C4_W; c++) if (st.b[c] < 0) out.push(chr(c))
    return out
  },
  // The row a piece dropped in column c lands on (-1 = full).
  landing(st, c) {
    for (let r = C4_H - 1; r >= 0; r--) if (st.b[r * C4_W + c] < 0) return r
    return -1
  },
  play(st, mv) {
    const c = idx(mv)
    const b = st.b.slice()
    b[C4.landing(st, c) * C4_W + c] = st.turn
    return { b, turn: 1 - st.turn, n: st.n + 1 }
  },
  result(st) {
    const w = c4Winner(st.b)
    if (w >= 0) return w
    return st.b.slice(0, C4_W).every((v) => v >= 0) ? 'draw' : null
  },
  bot(st, rnd = Math.random) {
    const ms = C4.moves(st)
    if (!ms.length) return null
    const me = st.turn
    // Always take a win, always block one.
    for (const m of ms) if (C4.result(C4.play(st, m)) === me) return m
    for (const m of ms) if (C4.result(C4.play({ ...st, turn: 1 - me }, m)) === 1 - me) return m
    if (rnd() < C4_SLIP) return ms[Math.floor(rnd() * ms.length)]
    const search = (s, depth, a, bt) => {
      const r = C4.result(s)
      if (r === me) return 1000 + depth
      if (r === 'draw') return 0
      if (r !== null) return -1000 - depth
      if (depth === 0) return c4Eval(s.b, me)
      // Middle columns first: faster cut-offs.
      const order = C4.moves(s).sort((x, y) => Math.abs(idx(x) - 3) - Math.abs(idx(y) - 3))
      if (s.turn === me) {
        let v = -Infinity
        for (const m of order) {
          v = Math.max(v, search(C4.play(s, m), depth - 1, a, bt))
          a = Math.max(a, v)
          if (a >= bt) break
        }
        return v
      }
      let v = Infinity
      for (const m of order) {
        v = Math.min(v, search(C4.play(s, m), depth - 1, a, bt))
        bt = Math.min(bt, v)
        if (a >= bt) break
      }
      return v
    }
    return pickBest(ms, (m) => search(C4.play(st, m), C4_DEPTH - 1, -Infinity, Infinity), rnd)
  },
}

// --- Checkers (8x8, pieces on the dark squares). Side 0 starts at the
// bottom (rows 5-7) and moves up; side 1 starts at the top. Captures are a
// must, jumps chain, a man reaching the far row becomes a king (and its
// move ends there). No moves left = you lose. A move is the squares it
// visits, e.g. from + landing (+ more landings for a chain). ---

// 0 empty, 1 side-0 man, 2 side-0 king, 3 side-1 man, 4 side-1 king.
const ckSide = (v) => (v === 1 || v === 2 ? 0 : v === 3 || v === 4 ? 1 : -1)
const ckKing = (v) => v === 2 || v === 4
export const CK_QUIET = 80 // plies with no capture and no man moving = draw

function ckDirs(v) {
  if (ckKing(v)) return [[-1, -1], [-1, 1], [1, -1], [1, 1]]
  return ckSide(v) === 0 ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]]
}

function ckJumps(b, from, v, path, taken, out) {
  const r = Math.floor(from / 8)
  const c = from % 8
  let any = false
  for (const [dr, dc] of ckDirs(v)) {
    const mr = r + dr
    const mc = c + dc
    const lr = r + dr * 2
    const lc = c + dc * 2
    if (lr < 0 || lr > 7 || lc < 0 || lc > 7) continue
    const mid = mr * 8 + mc
    const land = lr * 8 + lc
    if (taken.includes(mid) || ckSide(b[mid]) !== 1 - ckSide(v) || b[land] !== 0) continue
    any = true
    const next = path + chr(land)
    const promotes = !ckKing(v) && (lr === 0 || lr === 7)
    if (promotes) {
      out.push(next)
      continue
    }
    // The piece leaves its square, so it can jump back over empty ground.
    const b2 = b.slice()
    b2[from] = 0
    b2[land] = v
    ckJumps(b2, land, v, next, [...taken, mid], out)
  }
  if (!any && path.length > 1) out.push(path)
}

export const CK = {
  id: 'ck',
  start() {
    const b = Array(64).fill(0)
    for (let i = 0; i < 64; i++) {
      const r = Math.floor(i / 8)
      if ((r + (i % 8)) % 2 !== 1) continue
      if (r <= 2) b[i] = 3
      else if (r >= 5) b[i] = 1
    }
    return { b, turn: 0, n: 0, quiet: 0 }
  },
  side: ckSide,
  king: ckKing,
  dark: (i) => (Math.floor(i / 8) + (i % 8)) % 2 === 1,
  moves(st) {
    if (st.quiet >= CK_QUIET || st.n >= MAX_MOVES) return []
    const jumps = []
    const steps = []
    for (let i = 0; i < 64; i++) {
      const v = st.b[i]
      if (ckSide(v) !== st.turn) continue
      ckJumps(st.b, i, v, chr(i), [], jumps)
      const r = Math.floor(i / 8)
      const c = i % 8
      for (const [dr, dc] of ckDirs(v)) {
        const nr = r + dr
        const nc = c + dc
        if (nr < 0 || nr > 7 || nc < 0 || nc > 7 || st.b[nr * 8 + nc] !== 0) continue
        steps.push(chr(i) + chr(nr * 8 + nc))
      }
    }
    return jumps.length ? jumps : steps
  },
  play(st, mv) {
    const b = st.b.slice()
    const sq = Array.from(mv, idx)
    let v = b[sq[0]]
    b[sq[0]] = 0
    let took = false
    for (let k = 1; k < sq.length; k++) {
      const a = sq[k - 1]
      const z = sq[k]
      if (Math.abs(Math.floor(z / 8) - Math.floor(a / 8)) === 2) {
        b[(a + z) / 2] = 0
        took = true
      }
    }
    const end = sq[sq.length - 1]
    const er = Math.floor(end / 8)
    const man = !ckKing(v)
    if (v === 1 && er === 0) v = 2
    if (v === 3 && er === 7) v = 4
    b[end] = v
    return { b, turn: 1 - st.turn, n: st.n + 1, quiet: took || man ? 0 : st.quiet + 1 }
  },
  result(st) {
    if (st.quiet >= CK_QUIET || st.n >= MAX_MOVES) return 'draw'
    return CK.moves(st).length ? null : 1 - st.turn
  },
  bot(st, rnd = Math.random) {
    const ms = CK.moves(st)
    if (!ms.length) return null
    if (ms.length === 1) return ms[0]
    if (rnd() < CK_SLIP) return ms[Math.floor(rnd() * ms.length)]
    const me = st.turn
    const evalB = (b) => {
      let sc = 0
      for (let i = 0; i < 64; i++) {
        const v = b[i]
        if (!v) continue
        const r = Math.floor(i / 8)
        // Kings count more; men a little more the further they've come.
        const val = ckKing(v) ? 1.7 : 1 + (ckSide(v) === 0 ? 7 - r : r) * 0.04
        sc += ckSide(v) === me ? val : -val
      }
      return sc
    }
    const search = (s, depth, a, bt) => {
      const r = CK.result(s)
      if (r === me) return 100 + depth
      if (r === 'draw') return 0
      if (r !== null) return -100 - depth
      if (depth === 0) return evalB(s.b)
      const list = CK.moves(s)
      if (s.turn === me) {
        let v = -Infinity
        for (const m of list) {
          v = Math.max(v, search(CK.play(s, m), depth - 1, a, bt))
          a = Math.max(a, v)
          if (a >= bt) break
        }
        return v
      }
      let v = Infinity
      for (const m of list) {
        v = Math.min(v, search(CK.play(s, m), depth - 1, a, bt))
        bt = Math.min(bt, v)
        if (a >= bt) break
      }
      return v
    }
    return pickBest(ms, (m) => search(CK.play(st, m), CK_DEPTH - 1, -Infinity, Infinity), rnd)
  },
}

// The best-scoring move, a random one of the equal best.
function pickBest(ms, score, rnd) {
  let best = -Infinity
  let pick = []
  for (const m of ms) {
    const v = score(m)
    if (v > best + 1e-9) {
      best = v
      pick = [m]
    } else if (Math.abs(v - best) <= 1e-9) pick.push(m)
  }
  return pick[Math.floor(rnd() * pick.length)] || ms[0]
}

export const GAMES = { ttt: TTT, c4: C4, ck: CK }
export const GAME_IDS = Object.keys(GAMES)

// A whole game from its moves, checking each one. -> the state, or null
// if any move isn't legal (a broken or cheating sync).
export function replay(g, moves) {
  const R = GAMES[g]
  if (!R || !Array.isArray(moves) || moves.length > MAX_MOVES) return null
  let st = R.start()
  for (const m of moves) {
    if (!R.moves(st).includes(m)) return null
    st = R.play(st, m)
  }
  return st
}
