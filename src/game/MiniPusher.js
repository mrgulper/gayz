// Coin Pusher in the Minigames tab, in 3D (2026-12-11, batch 3 of the
// Minigames move - docs/notes/minigames.md). It used to be a camp booth
// with a flat pop-up seen from above (CampCoinPusher.js, 2026-12-05); the
// rules are the same.
//
// - A red arcade cabinet on the stage's table: a blue bed covered in gold
//   coins, a silver shelf (the pusher) sliding in and out at the back, a
//   gold tray below the front edge.
// - Aim (the mouse over the bed, press and drag a finger, or the arrow
//   keys / A D), then drop a token (a click, lifting your finger, Space,
//   Enter or the Drop button). A press off the bed turns the view. The
//   token falls in just in front of the shelf; the shelf shoves it into
//   the pile, and the pile pushes coins over the front edge.
// - TOKENS tokens a game. Every PRIZE_EVERY-th drop also drops a purple
//   gem. Over the edge: a coin = 1 point, a gem = PRIZE_PTS. When the
//   tokens are gone the shelf keeps going SETTLE_S s.
// - The pile is simple flat circles pushed apart (`stepBed`): no stacking,
//   side walls, so what goes in mostly comes out the front.
// - No coins for you (coins only exist inside a zombie run): your best
//   game is kept on this device in PUSHER_KEY ({ best, games }, the camp
//   booth's key, so an old best carries over) and shown on the card.
//   Untrusted when read.
// Every number is a guess. Rules units are the old top-down pixels (x
// across, y from the back to the front edge); the 3D bed is S units a pixel.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const PUSHER_KEY = 'gayz-pusher-v1'
export const W = 300
export const H = 380
export const SIDE = 30 // the side walls (px in from each edge)
export const COIN_R = 11
export const PRIZE_R = 13
export const PUSH_A = 70 // the shelf's front, pulled back
export const PUSH_B = 150 // ... and pushed out
export const PUSH_S = 2.4 // one in-and-out (s)
export const EDGE_Y = 300 // a middle past this falls off the front
export const BACK_Y = 140 // the starting pile reaches back to here
export const SKIP = 0.1 // gaps in the starting pile
export const TOKENS = 15
export const PRIZE_EVERY = 5
export const PRIZE_PTS = 5
export const START_PRIZES = 2
export const DROP_GAP = 0.45 // s between drops
export const FALL_S = 0.35 // a token falling onto the bed
export const SETTLE_S = 4
export const AIM_V = 170 // px/s with the arrow keys
export const SUB = 1 / 60 // physics step (s)
export const ITER = 4 // push-apart passes a step
export const MAX_SCORE = 999
const WARM_S = PUSH_S * 3 // a new bed runs this long first (settles)
const MAX_N = 99999

const S = 1 / 42 // 3D units a pixel
const BED_Y = 1.6 // the bed's top, above the table
const COIN_H = 0.09
const DROP_H = 2.6 // where a token starts, above the bed

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export function loadPusher() {
  const out = { best: 0, games: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(PUSHER_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_SCORE)
    out.games = n(v.games, MAX_N)
  } catch { /* junk: start over */ }
  return out
}

function savePusher(v) {
  try { localStorage.setItem(PUSHER_KEY, JSON.stringify({ best: v.best, games: v.games })) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// The shelf's front edge (y, px) at time `tm`: smoothly in and out.
export function pusherAt(tm) {
  return PUSH_A + (PUSH_B - PUSH_A) * (0.5 - 0.5 * Math.cos((tm / PUSH_S) * Math.PI * 2))
}

export function clampAim(x, r = COIN_R) {
  return clamp(x, SIDE + r, W - SIDE - r)
}

// A fresh bed: a near-full pile of coins (a few gaps), START_PRIZES of
// them prizes, already pushed into place. Score etc. start at 0.
export function newBed(rand = Math.random, warm = true) {
  const P = { coins: [], tm: 0, score: 0, won: 0, prizes: 0, falls: [] }
  let row = 0
  for (let y = EDGE_Y - COIN_R - 3; y >= BACK_Y; y -= COIN_R * 2 - 3, row++) {
    const off = row % 2 ? COIN_R + 1 : 0
    for (let x = SIDE + COIN_R + 2 + off; x <= W - SIDE - COIN_R - 2; x += COIN_R * 2 + 1) {
      if (rand() < SKIP) continue
      P.coins.push({ x: x + (rand() - 0.5) * 3, y: y + (rand() - 0.5) * 3, r: COIN_R, prize: 0 })
    }
  }
  // Prizes sit in the back half (so they take a while to come out).
  const back = P.coins.filter((c) => c.y < (BACK_Y + EDGE_Y) / 2)
  for (let i = 0; i < START_PRIZES && back.length; i++) {
    const c = back.splice(Math.floor(rand() * back.length), 1)[0]
    c.prize = 1
  }
  if (warm) {
    for (let tm = 0; tm < WARM_S; tm += SUB) stepBed(P, SUB)
    Object.assign(P, { score: 0, won: 0, prizes: 0, falls: [] })
  }
  return P
}

// A token (or a prize) lands at x, just in front of the shelf.
export function dropCoin(P, x, prize = 0) {
  const r = prize ? PRIZE_R : COIN_R
  const c = { x: clampAim(x, r), y: pusherAt(P.tm) + r + 1, r, prize: prize ? 1 : 0 }
  P.coins.push(c)
  return c
}

// Time passes: the shelf moves, coins it touches go with it, coins
// overlapping each other are pushed apart (a coin against the shelf
// doesn't give), then anything past the front edge falls off and scores.
// -> what fell this step ([{ prize, x, c }]).
export function stepBed(P, dt) {
  P.tm += dt
  const py = pusherAt(P.tm)
  const C = P.coins
  for (const c of C) {
    c.pin = c.y - c.r < py
    if (c.pin) c.y = py + c.r
  }
  for (let it = 0; it < ITER; it++) {
    for (let i = 0; i < C.length; i++) {
      const a = C[i]
      for (let j = i + 1; j < C.length; j++) {
        const b = C[j]
        let dx = b.x - a.x
        let dy = b.y - a.y
        const m = a.r + b.r
        if (Math.abs(dx) >= m || Math.abs(dy) >= m) continue
        const d = Math.hypot(dx, dy)
        if (d >= m) continue
        if (d < 1e-6) {
          dx = 0
          dy = 1
        } else {
          dx /= d
          dy /= d
        }
        const o = m - d
        const wa = a.pin ? 0 : 1
        const wb = b.pin ? 0 : 1
        const sum = wa + wb || 1
        a.x -= (dx * o * wa) / sum
        a.y -= (dy * o * wa) / sum
        b.x += (dx * o * wb) / sum
        b.y += (dy * o * wb) / sum
      }
    }
    for (const c of C) {
      c.x = clamp(c.x, SIDE + c.r, W - SIDE - c.r)
      if (c.y - c.r < py) {
        c.y = py + c.r
        c.pin = true
      }
    }
  }
  const out = []
  for (let i = C.length - 1; i >= 0; i--) {
    const c = C[i]
    if (c.y <= EDGE_Y) continue
    C.splice(i, 1)
    out.push({ prize: c.prize, x: c.x, c })
    P.won += 1
    if (c.prize) {
      P.prizes += 1
      P.score += PRIZE_PTS
    } else P.score += 1
  }
  return out
}

// A whole game by a simple player (for sims and tests): `smart` aims at
// the fullest part of the bed, else anywhere. -> the score.
export function simGame(smart = true, rand = Math.random) {
  const P = newBed(rand)
  for (let d = 0; d < TOKENS; d++) {
    let x = SIDE + rand() * (W - 2 * SIDE)
    if (smart) {
      let best = -1
      for (let cx = 50; cx <= 250; cx += 10) {
        let n = 0
        for (const c of P.coins) if (Math.abs(c.x - cx) < 25) n++
        if (n > best) {
          best = n
          x = cx + (rand() - 0.5) * 20
        }
      }
    }
    dropCoin(P, x)
    if ((d + 1) % PRIZE_EVERY === 0) dropCoin(P, x + (x < W / 2 ? 40 : -40), 1)
    for (let tm = 0; tm < 0.8; tm += SUB) stepBed(P, SUB)
  }
  for (let tm = 0; tm < SETTLE_S; tm += SUB) stepBed(P, SUB)
  return P.score
}

// ------------------------------------------------------------- the game

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}
const MID_Y = 170 // the rules' y that sits over the table's middle
const BX = (x) => (x - W / 2) * S
const BZ = (y) => (y - MID_Y) * S
const FRONT = BZ(EDGE_Y)
const BED_W = (W - SIDE * 2) * S

export function makePusher() {
  const G = {
    id: 'pusher',
    title: t('cpTitle'),
    help: t('mgCpHelp'),
    // First person (2026-12-12): you stand in front, looking down at the
    // bed, a token in your hand.
    view: { fp: { eye: [0, BED_Y + 4.8, FRONT + 5.6], at: [0, BED_Y + 0.6, -0.8], fov: 58, turn: 0.45 } },
    lib: { PUSHER_KEY, W, SIDE, COIN_R, PRIZE_R, PUSH_A, PUSH_B, EDGE_Y, TOKENS, PRIZE_EVERY, PRIZE_PTS, DROP_GAP, FALL_S, SETTLE_S, MAX_SCORE, pusherAt, clampAim, newBed, dropCoin, stepBed, simGame, loadPusher },
    stage: null,
    t: 0,
    P: newBed(),
    phase: 'play', // play -> settle -> done
    aim: W / 2,
    left: TOKENS,
    dropped: 0,
    falling: [], // [{ x, at, r, prize, mesh }]
    tumbling: [], // coins going over the edge: [{ mesh, vy, vz, spin }]
    lastDrop: -9,
    settleAt: 0,
    best: loadPusher().best,
    newBest: false,
    line: '',
    keys: { l: false, r: false },
  }
  let bedGroup = null
  let shelf = null
  let ghost = null
  let tray = null
  let parts = null // shared shapes and colours for coins and gems
  let handCoin = null // the token in your hand (first person)
  const handAt = new THREE.Vector3()
  const buttons = () => G.stage?.buttons([{ label: G.phase === 'done' ? t('cpAgain') : t('cpDrop'), act: () => G.act(), on: G.phase !== 'settle' }])
  const finish = () => {
    G.phase = 'done'
    const pts = Math.min(MAX_SCORE, G.P.score)
    const v = loadPusher()
    v.games += 1
    G.newBest = pts > v.best
    v.best = Math.max(v.best, pts)
    G.best = v.best
    savePusher(v)
    G.line = G.newBest ? t('mgNewBest', { n: pts }) : t('mgRoundOver', { n: pts, b: v.best })
    sfx(G.newBest ? 'chime' : 'thud')
    buttons()
  }
  G.setAim = (x) => {
    if (G.phase !== 'play') return false
    G.aim = clampAim(x)
    return true
  }
  // A coin or gem mesh (shared shapes).
  const newPiece = (prize) => {
    if (!bedGroup) return null
    if (!parts) {
      parts = {
        coin: new THREE.CylinderGeometry(COIN_R * S, COIN_R * S, COIN_H, 20),
        gem: new THREE.OctahedronGeometry(PRIZE_R * S, 0),
        gold: mat(0xf2c04b, { metalness: 0.75, roughness: 0.3 }),
        purple: mat(0xb45ad0, { metalness: 0.2, roughness: 0.2, emissive: 0x3a0f4a }),
      }
    }
    const m = shadowed(new THREE.Mesh(prize ? parts.gem : parts.coin, prize ? parts.purple : parts.gold))
    if (prize) m.scale.y = 0.7
    bedGroup.add(m)
    return m
  }
  // Drop a token at the aim (every PRIZE_EVERY-th one brings a gem).
  G.drop = () => {
    if (G.phase !== 'play' || G.left <= 0 || G.t - G.lastDrop < DROP_GAP) return false
    G.left -= 1
    G.dropped += 1
    G.lastDrop = G.t
    const prize = G.dropped % PRIZE_EVERY === 0
    G.falling.push({ x: G.aim, at: G.t, r: COIN_R, prize: 0, mesh: newPiece(0) })
    if (prize) {
      const x = clampAim(G.aim + (G.aim < W / 2 ? 40 : -40), PRIZE_R)
      G.falling.push({ x, at: G.t + 0.1, r: PRIZE_R, prize: 1, mesh: newPiece(1) })
    }
    sfx('whoosh')
    G.line = G.left <= 0 ? t('cpLast') : ''
    return true
  }
  const clearMeshes = () => {
    for (const c of G.P.coins) c.mesh?.removeFromParent()
    for (const f of G.falling) f.mesh?.removeFromParent()
    for (const f of G.tumbling) f.mesh.removeFromParent()
  }
  G.again = () => {
    clearMeshes()
    Object.assign(G, { P: newBed(), phase: 'play', left: TOKENS, dropped: 0, falling: [], tumbling: [], lastDrop: -9, line: '', newBest: false })
    buttons()
  }
  G.act = () => (G.phase === 'done' ? G.again() : G.drop())
  G.step = (dt) => {
    G.t += dt
    if (G.phase === 'done') return
    if (G.phase === 'play') {
      const dir = (G.keys.r ? 1 : 0) - (G.keys.l ? 1 : 0)
      if (dir) G.aim = clampAim(G.aim + dir * AIM_V * dt)
    }
    // Falling tokens land on the bed.
    for (let i = G.falling.length - 1; i >= 0; i--) {
      const f = G.falling[i]
      if (G.t - f.at < FALL_S) continue
      G.falling.splice(i, 1)
      dropCoin(G.P, f.x, f.prize).mesh = f.mesh
      sfx('pebbleTick')
    }
    const steps = Math.max(1, Math.round(dt / SUB))
    for (let i = 0; i < steps; i++) {
      for (const f of stepBed(G.P, dt / steps)) {
        G.line = f.prize ? t('cpPrize', { p: PRIZE_PTS }) : '+1'
        sfx(f.prize ? 'chime' : 'pop')
        // Over the edge: it tips off and drops into the tray.
        if (f.c.mesh) G.tumbling.push({ mesh: f.c.mesh, vy: 0, vz: 1.2, spin: (Math.random() - 0.5) * 8, at: G.t })
      }
    }
    if (G.phase === 'play' && G.left <= 0 && !G.falling.length) {
      G.phase = 'settle'
      G.settleAt = G.t
      buttons()
    }
    if (G.phase === 'settle' && G.t - G.settleAt >= SETTLE_S) finish()
  }

  // --- the 3D cabinet ---

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    const red = mat(0xc8322a, { roughness: 0.5 })
    const gold = mat(0xf2c84b, { metalness: 0.6, roughness: 0.35 })
    const depth = (EDGE_Y + 20) * S
    // The cabinet under the bed, with the gold tray sticking out in front.
    const cab = shadowed(new THREE.Mesh(new THREE.BoxGeometry(W * S, BED_Y, depth + 0.6), red))
    cab.position.set(0, BED_Y / 2, BZ(EDGE_Y / 2) - 0.3)
    g.add(cab)
    const bed = new THREE.Mesh(new THREE.BoxGeometry(BED_W, 0.04, EDGE_Y * S), mat(0x2a4f9a, { roughness: 0.4 }))
    bed.position.set(0, BED_Y - 0.02, BZ(EDGE_Y / 2))
    bed.receiveShadow = true
    g.add(bed)
    const edge = new THREE.Mesh(new THREE.BoxGeometry(BED_W, 0.06, 0.08), gold)
    edge.position.set(0, BED_Y - 0.02, FRONT)
    g.add(edge)
    tray = shadowed(new THREE.Mesh(new THREE.BoxGeometry(BED_W, 0.12, 1.2), mat(0x3a2a12, { roughness: 0.8 })))
    tray.position.set(0, BED_Y * 0.45, FRONT + 0.7)
    const lip = shadowed(new THREE.Mesh(new THREE.BoxGeometry(BED_W + 0.2, 0.36, 0.1), gold))
    lip.position.set(0, BED_Y * 0.45 + 0.12, FRONT + 1.3)
    g.add(tray, lip)
    // Side walls (glass on top of red) and a tall back with a sign.
    for (const sx of [-1, 1]) {
      const wall = shadowed(new THREE.Mesh(new THREE.BoxGeometry(SIDE * S, 0.5, depth), red))
      wall.position.set(sx * (W / 2 - SIDE / 2) * S, BED_Y + 0.25, BZ(EDGE_Y / 2) - 0.1)
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.4, depth), new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.14, depthWrite: false }))
      glass.position.set(sx * (W / 2 - SIDE) * S, BED_Y + 1.2, BZ(EDGE_Y / 2) - 0.1)
      g.add(wall, glass)
    }
    const back = shadowed(new THREE.Mesh(new THREE.BoxGeometry(W * S, 3.4, 0.3), red))
    back.position.set(0, BED_Y + 1.7, BZ(-30))
    g.add(back)
    const cv = document.createElement('canvas')
    cv.width = 512
    cv.height = 128
    const ctx = cv.getContext('2d')
    ctx.fillStyle = '#2a1206'
    ctx.fillRect(0, 0, 512, 128)
    ctx.font = 'bold 64px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ffd23f'
    ctx.fillText(t('cpTitle'), 256, 68)
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(W * S * 0.86, W * S * 0.215), new THREE.MeshBasicMaterial({ map: tex }))
    sign.position.set(0, BED_Y + 2.6, BZ(-30) + 0.16)
    g.add(sign)
    // The silver shelf (its front edge is pusherAt), with stripes on top.
    shelf = new THREE.Group()
    const steel = mat(0xc0c6cc, { metalness: 0.7, roughness: 0.3 })
    const slab = shadowed(new THREE.Mesh(new THREE.BoxGeometry(BED_W - 0.02, 0.36, 4), steel))
    slab.position.set(0, 0.18, -2)
    shelf.add(slab)
    const stripe = mat(0x9aa1a8, { metalness: 0.7, roughness: 0.3 })
    for (let x = -BED_W / 2 + 0.3; x < BED_W / 2; x += 0.6) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 3.9), stripe)
      st.position.set(x, 0.37, -2)
      shelf.add(st)
    }
    shelf.position.y = BED_Y
    g.add(shelf)
    // The aim: a see-through token over where it will land.
    ghost = new THREE.Mesh(new THREE.CylinderGeometry(COIN_R * S, COIN_R * S, COIN_H, 20), new THREE.MeshStandardMaterial({ color: 0xffd23f, transparent: true, opacity: 0.5, depthWrite: false }))
    g.add(ghost)
    bedGroup = new THREE.Group()
    g.add(bedGroup)
    stage.root.add(g)
    for (const c of G.P.coins) c.mesh = newPiece(c.prize)
    buttons()
  }

  const say = () => {
    if (!G.stage) return
    const hud = `${t('cpTokens', { n: G.left })}  ·  ${t('cpPts', { p: G.P.score })}`
    G.stage.note(G.line ? `${G.line}  ·  ${hud}` : `${hud}  ·  ${t('mgBest', { n: G.best })}`)
  }

  G.update = (dt) => {
    G.step(dt)
    if (!bedGroup) return say()
    // Coins made before the meshes (a new bed) get theirs now.
    for (const c of G.P.coins) {
      if (!c.mesh) c.mesh = newPiece(c.prize)
      c.mesh.position.set(BX(c.x), BED_Y + (c.prize ? PRIZE_R * S * 0.7 : COIN_H / 2), BZ(c.y))
    }
    const py = pusherAt(G.P.tm)
    shelf.position.z = BZ(py)
    for (const f of G.falling) {
      if (!f.mesh) continue
      const u = clamp((G.t - f.at) / FALL_S, 0, 1)
      f.mesh.position.set(BX(f.x), BED_Y + COIN_H / 2 + DROP_H * (1 - u * u), BZ(py + f.r + 1))
      f.mesh.visible = G.t >= f.at
    }
    // Coins over the edge tip forward and drop into the tray.
    const trayTop = BED_Y * 0.45 + 0.1
    for (let i = G.tumbling.length - 1; i >= 0; i--) {
      const f = G.tumbling[i]
      f.vy -= 9.8 * dt
      f.mesh.position.y += f.vy * dt
      f.mesh.position.z = Math.min(FRONT + 1.1, f.mesh.position.z + f.vz * dt)
      f.mesh.rotation.x += f.spin * dt
      if (f.mesh.position.y <= trayTop) {
        f.mesh.position.y = trayTop
        // Sit in the tray a moment, then go.
        if (G.t - f.at > 1.6) {
          f.mesh.removeFromParent()
          G.tumbling.splice(i, 1)
        }
      }
    }
    if (tray) tray.material.emissive?.setHex(G.tumbling.length ? 0x2a1c00 : 0x000000)
    ghost.visible = G.phase === 'play' && G.left > 0
    ghost.material.opacity = G.t - G.lastDrop >= DROP_GAP ? 0.55 : 0.2
    ghost.position.set(BX(G.aim), BED_Y + DROP_H, BZ(py + COIN_R + 1))
    // Your right hand holds the next token over where it will drop and
    // pushes forward on a drop; the next token is in it once you can drop.
    const hands = G.stage?.hands
    if (hands) {
      if (!handCoin) {
        newPiece(0).removeFromParent() // makes the shared parts
        handCoin = new THREE.Mesh(parts.coin, parts.gold)
        handCoin.scale.setScalar(0.15)
        handCoin.rotation.z = Math.PI / 2
        handCoin.position.y = -0.03
      }
      hands.hold('R', handCoin)
      const since = G.t - G.lastDrop
      handCoin.visible = ghost.visible && since >= DROP_GAP
      handAt.copy(ghost.position)
      hands.aim('R', handAt, G.stage.camera, 0.8)
      // ...kept low, so the arm doesn't hide the bed.
      hands.set('R', { y: Math.min(hands.arms.R.want.y, -0.45), push: since < 0.25 ? 0.8 : 0.1 })
    }
    say()
  }

  // The pointer over the bed: aim there. A press on the cabinet drops a
  // token when let go; a press off it turns the view.
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BED_Y)
  let pressed = false
  const aimAt = (x, y) => {
    const p = G.stage?.onPlane(x, y, plane)
    if (!p) return false
    G.setAim(W / 2 + p.x / S)
    return Math.abs(p.x) < (W * S) / 2 + 0.4 && p.z > BZ(-40) && p.z < FRONT + 1.6
  }
  G.steer = (x, y, phase) => {
    if (phase === 'cancel') {
      pressed = false
      return true
    }
    if (phase === 'down') {
      if (G.phase !== 'play' || !aimAt(x, y)) return false
      pressed = true
      return true
    }
    if (phase === 'up') {
      if (pressed) {
        aimAt(x, y)
        G.drop()
      }
      pressed = false
      return true
    }
    aimAt(x, y)
    return true
  }

  G.key = (e, down) => {
    const c = e.code
    if (c === 'ArrowLeft' || c === 'KeyA') G.keys.l = down
    else if (c === 'ArrowRight' || c === 'KeyD') G.keys.r = down
    else if (c === 'Space' || c === 'Enter') {
      if (down && !e.repeat) G.act()
    } else return false
    return true
  }

  G.dispose = () => {
    // Shared coin parts: the stage frees what's in the scene; free these too.
    if (parts) for (const v of Object.values(parts)) v.dispose?.()
    G.stage = null
    bedGroup = null
    shelf = null
    ghost = null
    tray = null
  }
  return G
}

// The card's line: your best game.
export function pusherCard() {
  return t('mgBest', { n: loadPusher().best })
}
