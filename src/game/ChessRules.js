// Chess rules and the chess zombie's bot (moved out of CampArcade.js on
// 2026-12-11, when Chess left camp for the Minigames tab: MiniBoards.js).
// You're White. Every rule: check, checkmate, stalemate, castling, en
// passant, and a pawn that reaches the far side becomes a Queen. The bot
// thinks CHESS_DEPTH moves ahead. Pure maths, no Three.js, no DOM.

export const CHESS_DEPTH = 2

const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 }
export const white = (p) => !!p && p === p.toUpperCase()
const sideOf = (p) => (p ? (white(p) ? 'w' : 'b') : null)

export function newChess() {
  const back = 'rnbqkbnr'
  const b = []
  for (let i = 0; i < 64; i++) b.push('')
  for (let c = 0; c < 8; c++) {
    b[c] = back[c]
    b[8 + c] = 'p'
    b[48 + c] = 'P'
    b[56 + c] = back[c].toUpperCase()
  }
  return { b, turn: 'w', castle: { K: true, Q: true, k: true, q: true }, ep: -1 }
}

// Is square i attacked by side `by`?
export function attacked(b, i, by) {
  const r = Math.floor(i / 8)
  const c = i % 8
  const at = (rr, cc) => (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 ? b[rr * 8 + cc] : null)
  const mine = (p, type) => p && sideOf(p) === by && p.toLowerCase() === type
  const pr = by === 'w' ? r + 1 : r - 1
  if (mine(at(pr, c - 1), 'p') || mine(at(pr, c + 1), 'p')) return true
  for (const [dr, dc] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) if (mine(at(r + dr, c + dc), 'n')) return true
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && mine(at(r + dr, c + dc), 'k')) return true
  for (const [dr, dc, a, z] of [[1, 0, 'r', 'q'], [-1, 0, 'r', 'q'], [0, 1, 'r', 'q'], [0, -1, 'r', 'q'], [1, 1, 'b', 'q'], [1, -1, 'b', 'q'], [-1, 1, 'b', 'q'], [-1, -1, 'b', 'q']]) {
    for (let k = 1; k < 8; k++) {
      const p = at(r + dr * k, c + dc * k)
      if (p === null) break
      if (!p) continue
      if (mine(p, a) || mine(p, z)) return true
      break
    }
  }
  return false
}

// Moves that might leave your own king in check: { from, to, promo, ep, castle }.
function pseudo(S) {
  const { b, turn } = S
  const out = []
  const enemy = turn === 'w' ? 'b' : 'w'
  for (let i = 0; i < 64; i++) {
    const p = b[i]
    if (!p || sideOf(p) !== turn) continue
    const r = Math.floor(i / 8)
    const c = i % 8
    const type = p.toLowerCase()
    const add = (to, extra = {}) => out.push({ from: i, to, ...extra })
    const ok = (rr, cc) => rr >= 0 && rr < 8 && cc >= 0 && cc < 8
    if (type === 'p') {
      const dir = turn === 'w' ? -1 : 1
      const start = turn === 'w' ? 6 : 1
      const last = turn === 'w' ? 0 : 7
      const one = (r + dir) * 8 + c
      if (ok(r + dir, c) && !b[one]) {
        add(one, r + dir === last ? { promo: true } : {})
        const two = (r + 2 * dir) * 8 + c
        if (r === start && !b[two]) add(two, { double: true })
      }
      for (const dc of [-1, 1]) {
        if (!ok(r + dir, c + dc)) continue
        const to = (r + dir) * 8 + c + dc
        if (b[to] && sideOf(b[to]) === enemy) add(to, r + dir === last ? { promo: true } : {})
        else if (to === S.ep) add(to, { ep: true })
      }
    } else if (type === 'n' || type === 'k') {
      const steps = type === 'n' ? [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
      for (const [dr, dc] of steps) {
        if (!ok(r + dr, c + dc)) continue
        const to = (r + dr) * 8 + c + dc
        if (!b[to] || sideOf(b[to]) === enemy) add(to)
      }
      if (type === 'k') {
        const row = turn === 'w' ? 7 : 0
        const K = turn === 'w' ? 'K' : 'k'
        const Q = turn === 'w' ? 'Q' : 'q'
        const rook = turn === 'w' ? 'R' : 'r'
        if (i === row * 8 + 4 && !attacked(b, i, enemy)) {
          if (S.castle[K] && b[row * 8 + 7] === rook && !b[row * 8 + 5] && !b[row * 8 + 6] && !attacked(b, row * 8 + 5, enemy)) add(row * 8 + 6, { castle: 'k' })
          if (S.castle[Q] && b[row * 8] === rook && !b[row * 8 + 1] && !b[row * 8 + 2] && !b[row * 8 + 3] && !attacked(b, row * 8 + 3, enemy)) add(row * 8 + 2, { castle: 'q' })
        }
      }
    } else {
      const dirs = type === 'r' ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : type === 'b' ? [[1, 1], [1, -1], [-1, 1], [-1, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
      for (const [dr, dc] of dirs) {
        for (let k = 1; k < 8; k++) {
          if (!ok(r + dr * k, c + dc * k)) break
          const to = (r + dr * k) * 8 + c + dc * k
          if (!b[to]) add(to)
          else {
            if (sideOf(b[to]) === enemy) add(to)
            break
          }
        }
      }
    }
  }
  return out
}

export function play(S, m) {
  const b = S.b.slice()
  const p = b[m.from]
  const castle = { ...S.castle }
  b[m.to] = m.promo ? (white(p) ? 'Q' : 'q') : p
  b[m.from] = ''
  if (m.ep) b[m.to + (white(p) ? 8 : -8)] = ''
  if (m.castle) {
    const row = Math.floor(m.from / 8) * 8
    if (m.castle === 'k') {
      b[row + 5] = b[row + 7]
      b[row + 7] = ''
    } else {
      b[row + 3] = b[row]
      b[row] = ''
    }
  }
  if (p === 'K') castle.K = castle.Q = false
  if (p === 'k') castle.k = castle.q = false
  for (const [sq, key] of [[63, 'K'], [56, 'Q'], [7, 'k'], [0, 'q']]) if (m.from === sq || m.to === sq) castle[key] = false
  return { b, turn: S.turn === 'w' ? 'b' : 'w', castle, ep: m.double ? (m.from + m.to) / 2 : -1 }
}

export function legal(S) {
  return pseudo(S).filter((m) => {
    const n = play(S, m)
    const k = n.b.indexOf(S.turn === 'w' ? 'K' : 'k')
    return !attacked(n.b, k, n.turn)
  })
}

export function inCheck(S) {
  return attacked(S.b, S.b.indexOf(S.turn === 'w' ? 'K' : 'k'), S.turn === 'w' ? 'b' : 'w')
}

// 'mate' (the side to move lost), 'stale' or null.
export function chessResult(S) {
  if (legal(S).length) return null
  return inCheck(S) ? 'mate' : 'stale'
}

function evaluate(b) {
  let v = 0
  for (let i = 0; i < 64; i++) {
    const p = b[i]
    if (!p) continue
    const r = Math.floor(i / 8)
    const c = i % 8
    const centre = 3.5 - Math.max(Math.abs(r - 3.5), Math.abs(c - 3.5))
    const val = VAL[p.toLowerCase()] + (p.toLowerCase() === 'k' ? 0 : centre * 6)
    v += white(p) ? val : -val
  }
  return v
}

function search(S, depth, alpha, beta) {
  const moves = legal(S)
  if (!moves.length) return inCheck(S) ? (S.turn === 'w' ? -100000 - depth : 100000 + depth) : 0
  if (depth === 0) return evaluate(S.b)
  // Captures first: more cut-offs.
  moves.sort((a, z) => (S.b[z.to] ? VAL[S.b[z.to].toLowerCase()] : 0) - (S.b[a.to] ? VAL[S.b[a.to].toLowerCase()] : 0))
  if (S.turn === 'w') {
    let best = -Infinity
    for (const m of moves) {
      best = Math.max(best, search(play(S, m), depth - 1, alpha, beta))
      alpha = Math.max(alpha, best)
      if (alpha >= beta) break
    }
    return best
  }
  let best = Infinity
  for (const m of moves) {
    best = Math.min(best, search(play(S, m), depth - 1, alpha, beta))
    beta = Math.min(beta, best)
    if (alpha >= beta) break
  }
  return best
}

// The zombie's move (it plays Black).
export function aiMove(S, depth = CHESS_DEPTH) {
  const moves = legal(S)
  if (!moves.length) return null
  let best = null
  let bestV = Infinity
  for (const m of moves) {
    const v = search(play(S, m), depth - 1, -Infinity, Infinity) + Math.random() * 8
    if (v < bestV) {
      bestV = v
      best = m
    }
  }
  return best
}
