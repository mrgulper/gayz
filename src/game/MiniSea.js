// Sea Battle in the Minigames tab (2026-12-14, nineteenth idea list #4,
// Gaymi: "board vs a bot: hide 5 boats on a 10x10 grid, take turns
// guessing; walk-in board like chess"). A walk-in board game, like the
// ones in MiniBoards.js: you walk round in first person, the zombie walks
// over to take its own turns.
//
// - Two giant 10x10 seas side by side in a park, a wooden dock between
//   them. In front of you: the zombie's sea (its boats hidden). Behind
//   you: your sea, your 5 boats on it (5, 4, 3, 3, 2 squares long).
// - Your boats are hidden at random; Shuffle boats moves them until your
//   first shot.
// - Your turn: walk onto a square of the zombie's sea and press Use (or
//   tap any square of it). A shell drops there: a white peg = miss, a red
//   peg with a flame = hit. A sunk boat comes up out of the water.
// - Then the zombie walks over to your sea and fires at a square of it
//   (it hunts in a checker pattern, then follows a hit along the boat).
// - One shot each, turn about. Sink all 5 to win.
// - No coins: wins count on this device with the other board games
//   (MiniBoards WINS_KEY, id 'sea').
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'
import { makeWalker, makeWalkControls, WALK_SPEED, WALK_R } from './MiniWalker.js'
import { makeTouch, REST } from './MiniHands.js'
import { DEFAULT_SKIN_DATA_URL } from './MenuAvatar3D.js'
import { loadWins, addWin, park, ZOMBIE_SKIN, BOT_WAIT_S } from './MiniBoards.js'

export const N = 10
export const BOATS = [5, 4, 3, 3, 2]
export const SQ = 2 // a square's side in 3D (you are 2 tall)
export const GAP = 6 // the dock between the two seas
const HALF = (N * SQ) / 2
export const ZED_Z = -(GAP / 2 + HALF) // the zombie's sea's middle (in front of you)
export const ME_Z = GAP / 2 + HALF // your sea's middle (behind you)
const EYE = 1.75
const AHEAD = 1.3
const DROP_S = 0.45 // a shell falls this long
const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// ------------------------------------------------------------ pure rules

// Hide BOATS on an empty N x N sea at random. -> { at: Int8Array (boat index
// or -1), boats: [{ len, cells, hits, across }] }
export function hideFleet(rand = Math.random) {
  for (let tries = 0; tries < 500; tries++) {
    const at = new Int8Array(N * N).fill(-1)
    const boats = []
    let ok = true
    for (let b = 0; b < BOATS.length && ok; b++) {
      const len = BOATS[b]
      ok = false
      for (let k = 0; k < 200; k++) {
        const across = rand() < 0.5
        const r = Math.floor(rand() * (across ? N : N - len + 1))
        const c = Math.floor(rand() * (across ? N - len + 1 : N))
        const cells = []
        for (let s = 0; s < len; s++) cells.push(across ? r * N + c + s : (r + s) * N + c)
        if (cells.some((i) => at[i] >= 0)) continue
        for (const i of cells) at[i] = b
        boats.push({ len, cells, hits: 0, across })
        ok = true
        break
      }
    }
    if (ok) return { at, boats }
  }
  return null
}

// side 0 = you, 1 = the zombie. shots[side] = what that side fired at the
// other's sea: 0 not yet, 1 miss, 2 hit.
export function newSea(rand = Math.random) {
  return { fleet: [hideFleet(rand), hideFleet(rand)], shots: [new Int8Array(N * N), new Int8Array(N * N)], turn: 0, done: null, fired: 0 }
}

// `side` fires at square i of the other side's sea.
// -> null (not allowed) | { res: 'miss' | 'hit' | 'sunk', boat }
export function fire(S, side, i) {
  if (S.done || S.turn !== side || i < 0 || i >= N * N || S.shots[side][i]) return null
  const F = S.fleet[1 - side]
  const b = F.at[i]
  S.fired++
  let res = 'miss'
  if (b >= 0) {
    S.shots[side][i] = 2
    F.boats[b].hits++
    res = F.boats[b].hits >= F.boats[b].len ? 'sunk' : 'hit'
    if (F.boats.every((x) => x.hits >= x.len)) S.done = side === 0 ? 'win' : 'lose'
  } else S.shots[side][i] = 1
  S.turn = 1 - side
  return { res, boat: b }
}

export const boatsLeft = (S, side) => S.fleet[side].boats.filter((x) => x.hits < x.len).length

// The zombie's next square: follow hits on boats it hasn't sunk yet (along
// the line if two hits line up), else hunt in a checker pattern.
export function botShot(S, rand = Math.random) {
  const shots = S.shots[1]
  const F = S.fleet[0]
  const open = (i) => i >= 0 && i < N * N && !shots[i]
  const nbrs = (i) => {
    const r = Math.floor(i / N)
    const c = i % N
    return [r > 0 ? i - N : -1, r < N - 1 ? i + N : -1, c > 0 ? i - 1 : -1, c < N - 1 ? i + 1 : -1]
  }
  // Hits on boats still afloat (it can tell a boat sank: the game says so).
  const live = []
  for (let i = 0; i < N * N; i++) if (shots[i] === 2 && F.boats[F.at[i]].hits < F.boats[F.at[i]].len) live.push(i)
  if (live.length) {
    const set = new Set(live)
    // Two hits in a row: carry on along that line, both ways.
    for (const i of live) {
      for (const [step, ok] of [[1, (a, b) => Math.floor(a / N) === Math.floor(b / N)], [N, () => true]]) {
        if (!set.has(i + step) || !ok(i, i + step)) continue
        let a = i
        while (set.has(a - step) && ok(a, a - step)) a -= step
        let b = i
        while (set.has(b + step) && ok(b, b + step)) b += step
        const ends = [a - step, b + step].filter((x) => open(x) && ok(x, x === a - step ? a : b))
        if (ends.length) return ends[Math.floor(rand() * ends.length)]
      }
    }
    const next = []
    for (const i of live) for (const j of nbrs(i)) if (open(j)) next.push(j)
    if (next.length) return next[Math.floor(rand() * next.length)]
  }
  const hunt = []
  const any = []
  for (let i = 0; i < N * N; i++) {
    if (shots[i]) continue
    any.push(i)
    if ((Math.floor(i / N) + (i % N)) % 2 === 0) hunt.push(i)
  }
  const list = hunt.length ? hunt : any
  return list.length ? list[Math.floor(rand() * list.length)] : -1
}

// A square's name, like "C7" (letters down the side, numbers across).
export const squareName = (i) => `${'ABCDEFGHIJ'[Math.floor(i / N)]}${(i % N) + 1}`

// ---------------------------------------------------------------- the 3D game

// The middle of square i on a side's sea (0 = yours, 1 = the zombie's).
// Row A is the far edge of each sea, seen from the dock.
export function squareAt(side, i) {
  const r = Math.floor(i / N)
  const c = i % N
  const x = (c - (N - 1) / 2) * SQ
  return side === 1 ? [x, ZED_Z - ((N - 1) / 2 - r) * SQ] : [-x, ME_Z + ((N - 1) / 2 - r) * SQ]
}

export function seaCard() {
  return t('mgWins', { n: Number(loadWins().sea) || 0 })
}

export function makeSea({ skinUrl = null, rand = Math.random } = {}) {
  const homeMe = { x: -1.5, z: 1.2, face: Math.PI }
  const homeZed = { x: 3, z: GAP / 2 + 0.6, face: 0 }
  const G = {
    id: 'sea', title: t('mgSbTitle'),
    view: { noTable: true, shadow: 26, fp: { eye: [homeMe.x, EYE, homeMe.z], at: [homeMe.x, EYE - 0.3 * 8, homeMe.z - 8], fov: 72, free: true } },
    stage: null, S: newSea(rand), aim: -1, botIn: 0, bot: null, drops: [], me: null, zed: null, ctl: null, line: '',
  }
  G.lib = { N, BOATS, SQ, hideFleet, newSea, fire, botShot, boatsLeft, squareName, squareAt }
  const touch = makeTouch('R')
  const myTurn = () => !G.S.done && G.S.turn === 0 && !G.bot && !G.drops.some((d) => d.side === 0)
  // tiles[side][i], pegs[side][i] (on that side's sea), boat meshes per side.
  const tiles = [[], []]
  const pegs = [new Map(), new Map()]
  const boatMesh = [[], []]
  let shared = null
  let shell = null // the shell in your right hand
  let words = null // the floating "Hit!" over the last shot
  let wordsT = 0

  // --- the sea, the boats, the pegs ---

  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...extra })
  function makeBoat(len, across) {
    const g = new THREE.Group()
    const L = len * SQ - 0.5
    const hull = new THREE.Mesh(shared.hullGeo, shared.hull)
    hull.scale.set(1.3, 0.7, L)
    hull.position.y = 0.35
    const deck = new THREE.Mesh(shared.hullGeo, shared.deck)
    deck.scale.set(1.0, 0.12, L - 0.4)
    deck.position.y = 0.74
    const cabin = new THREE.Mesh(shared.hullGeo, shared.cabin)
    cabin.scale.set(0.8, 0.6, Math.min(2.2, L * 0.3))
    cabin.position.set(0, 1.08, L * 0.12)
    for (const m of [hull, deck, cabin]) {
      m.castShadow = true
      m.receiveShadow = true
    }
    g.add(hull, deck, cabin)
    // (Across = along a row: a boat drawn along z is turned to lie along x.)
    if (across) g.rotation.y = Math.PI / 2
    return g
  }
  function placeBoat(side, b) {
    const B = G.S.fleet[side].boats[b]
    const g = makeBoat(B.len, B.across)
    const a = squareAt(side, B.cells[0])
    const z = squareAt(side, B.cells[B.cells.length - 1])
    g.position.set((a[0] + z[0]) / 2, 0, (a[1] + z[1]) / 2)
    G.stage.root.add(g)
    boatMesh[side][b] = g
    return g
  }
  // A sunk zombie boat comes up, dark and tipped, so you can see it.
  function showSunk(b) {
    if (boatMesh[1][b]) return
    const g = placeBoat(1, b)
    g.rotation.z = 0.18
    g.position.y = -0.25
    g.traverse((m) => {
      if (m.isMesh) m.material = shared.wreck
    })
  }
  function clearBoats() {
    for (const side of [0, 1]) {
      for (const g of boatMesh[side]) if (g) G.stage.root.remove(g)
      boatMesh[side] = []
    }
  }
  function putPeg(side, i, hit) {
    const p = new THREE.Group()
    const peg = new THREE.Mesh(shared.pegGeo, hit ? shared.red : shared.white)
    peg.position.y = 0.55
    peg.castShadow = true
    p.add(peg)
    if (hit) {
      const fl = new THREE.Mesh(shared.flameGeo, shared.flame)
      fl.position.y = 1.45
      p.add(fl)
    }
    const [x, z] = squareAt(side, i)
    p.position.set(x, 0, z)
    G.stage.root.add(p)
    pegs[side].set(i, p)
  }

  // Lay out a whole game (a new one, or shuffled boats).
  function redraw() {
    if (!G.stage) return
    clearBoats()
    for (const side of [0, 1]) {
      for (const p of pegs[side].values()) G.stage.root.remove(p)
      pegs[side].clear()
    }
    G.S.fleet[0].boats.forEach((_, b) => placeBoat(0, b))
    for (const d of G.drops) G.stage.root.remove(d.obj)
    G.drops = []
  }

  G.newGame = () => {
    G.S = newSea(rand)
    G.bot = null
    G.botIn = 0
    G.line = ''
    if (G.me) {
      G.me.pos.set(homeMe.x, 0, homeMe.z)
      G.me.face = homeMe.face
      G.me.halt()
      G.zed.pos.set(homeZed.x, 0, homeZed.z)
      G.zed.face = homeZed.face
      G.zed.halt()
      G.zed.carry.clear()
    }
    G.stage?.resetLook?.()
    redraw()
    G.say()
    return true
  }
  // Move your boats (only before your first shot).
  G.shuffle = () => {
    if (G.S.fired) return false
    G.S.fleet[0] = hideFleet(rand)
    redraw()
    sfx('pop')
    G.say()
    return true
  }

  G.say = () => {
    const s = G.stage
    if (!s) return
    const S = G.S
    let msg
    if (S.done === 'win') msg = t('mgSbWin')
    else if (S.done === 'lose') msg = t('mgSbLose')
    else if (G.line) msg = G.line
    else msg = S.turn === 0 ? t('mgSbYourTurn', { use: G.ctl?.useLabel() || 'E' }) : t('mgSbZedTurn')
    s.note(`${msg}  ·  ${t('mgSbLeft', { me: boatsLeft(S, 0), zed: boatsLeft(S, 1) })}  ·  ${t('mgWins', { n: Number(loadWins().sea) || 0 })}`)
    const btns = []
    if (!S.fired) btns.push({ label: t('mgSbShuffle'), act: () => G.shuffle() })
    btns.push({ label: S.done ? t('bgAgain') : t('bgNew'), act: () => G.newGame(), on: !!S.done })
    s.buttons(btns)
  }

  // A shell drops on square i of `side`'s target sea (side = who fired).
  function dropShell(side, i) {
    const target = 1 - side
    const [x, z] = squareAt(target, i)
    const obj = new THREE.Mesh(shared.shellGeo, shared.shell)
    obj.position.set(x, 9, z)
    obj.castShadow = true
    G.stage.root.add(obj)
    G.drops.push({ side, i, obj, t: 0 })
    sfx('whoosh')
  }

  // The shell landed: the rules decide, the pegs and words show it.
  function landed(d) {
    G.stage.root.remove(d.obj)
    const r = fire(G.S, d.side, d.i)
    if (!r) return
    const target = 1 - d.side
    putPeg(target, d.i, r.res !== 'miss')
    sfx(r.res === 'miss' ? 'skipPlunk' : 'crumble')
    if (r.res === 'sunk') {
      sfx('chime')
      if (d.side === 0) showSunk(r.boat)
    }
    const who = d.side === 0 ? 'mgSbYou' : 'mgSbZed'
    G.line = t(`${who}_${r.res}`, { sq: squareName(d.i) })
    if (words) {
      const [x, z] = squareAt(target, d.i)
      words.position.set(x, 3.2, z)
      words.setText(t(`mgSbWord_${r.res}`), r.res === 'miss' ? '#ffffff' : '#ff6a4a')
      words.visible = true
      wordsT = 1.4
    }
    if (G.S.done === 'win') {
      addWin('sea')
      sfx('chime')
      G.me?.cheer()
    } else if (G.S.done === 'lose') G.zed?.cheer()
    else if (G.S.turn === 1) G.botIn = BOT_WAIT_S
    G.say()
  }

  // You fire at square i of the zombie's sea. -> true if a shell went.
  G.fire = (i) => {
    if (!myTurn() || i < 0 || G.S.shots[0][i]) return false
    dropShell(0, i)
    G.line = ''
    G.say()
    return true
  }

  // The square of the zombie's sea in front of you (the Use spot), or -1.
  const useSpot = () => {
    if (!G.me || !myTurn()) return -1
    const m = G.me
    const ax = m.pos.x + Math.sin(m.face) * AHEAD
    const az = m.pos.z + Math.cos(m.face) * AHEAD
    const c = Math.round(ax / SQ + (N - 1) / 2)
    const r = Math.round((az - ZED_Z) / SQ + (N - 1) / 2)
    if (c < 0 || c >= N || r < 0 || r >= N) return -1
    const i = r * N + c
    return G.S.shots[0][i] ? -1 : i
  }
  G.use = () => G.fire(useSpot())

  // A tap on a square of the zombie's sea fires there.
  const pt = new THREE.Vector3()
  G.pick = (d) => {
    if (!d || d.side !== 1) return false
    const [x, z] = squareAt(1, d.i)
    touch.touch(pt.set(x, 0.2, z))
    return G.fire(d.i)
  }

  // --- the zombie's turn: walk beside the square, then fire ---
  function startBot() {
    const i = botShot(G.S, rand)
    if (i < 0) return
    const [x, z] = squareAt(0, i)
    const sh = new THREE.Mesh(shared.shellGeo, shared.shell)
    sh.scale.setScalar(1.4)
    G.zed.carry.add(sh)
    G.bot = { i, phase: 'go', to: [x + SQ * 0.55, z], t: 0 }
  }
  function botStep(dt) {
    const B = G.bot
    const Z = G.zed
    if (B.phase === 'go') {
      if (!Z.walkTo(B.to[0], B.to[1], dt)) return
      Z.lookAt(...squareAt(0, B.i))
      B.phase = 'throw'
      B.t = 0
    } else {
      Z.update(dt)
      B.t += dt
      if (B.t < 0.3) return
      Z.carry.clear()
      G.bot = null
      dropShell(1, B.i)
    }
  }

  // Bump out of your own boats and the zombie; stay in the park.
  const bump = (p) => {
    const keepOut = (x, z, r) => {
      const dx = p.x - x
      const dz = p.z - z
      const d = Math.hypot(dx, dz)
      if (d >= r || d < 1e-6) return
      p.x = x + (dx / d) * r
      p.z = z + (dz / d) * r
    }
    for (let pass = 0; pass < 2; pass++) {
      for (const side of [0, 1]) {
        G.S.fleet[side].boats.forEach((b, k) => {
          if (!boatMesh[side][k]) return
          for (const i of b.cells) keepOut(...squareAt(side, i), 0.75 + WALK_R)
        })
      }
      if (G.zed) keepOut(G.zed.pos.x, G.zed.pos.z, WALK_R * 2)
    }
    const limX = HALF + 7
    const limZ = GAP / 2 + N * SQ + 7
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
    // A shell in your right hand while it's your turn.
    if (shell) shell.visible = myTurn()
    if (touch.step(G.stage, dt)) return
    if (G.aim >= 0) {
      const [x, z] = squareAt(1, G.aim)
      H.aim('R', aimPt.set(x, 0.2, z), G.stage.camera, 0.3)
      H.set('R', { push: 0.15 })
    } else H.set('R', { x: REST.R.x, y: REST.R.y - b, push: 0 })
  }

  let lastAim = -2
  G.update = (dt) => {
    for (const d of G.drops) {
      d.t += dt
      const k = Math.min(1, d.t / DROP_S)
      d.obj.position.y = 9 * (1 - k * k) + 0.3 * k
    }
    const landedNow = G.drops.filter((d) => d.t >= DROP_S)
    G.drops = G.drops.filter((d) => d.t < DROP_S)
    for (const d of landedNow) landed(d)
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
        if (G.botIn <= 0 && !G.S.done && G.S.turn === 1) startBot()
      }
    }
    if (words && wordsT > 0) {
      wordsT -= dt
      words.visible = wordsT > 0
    }
    // Light up the Use spot when it changes.
    G.aim = useSpot()
    if (G.aim !== lastAim) {
      if (lastAim >= 0) tiles[1][lastAim].material = shared.water
      if (G.aim >= 0) tiles[1][G.aim].material = shared.aim
      lastAim = G.aim
    }
    moveHands(dt)
  }

  G.build = (stage) => {
    G.stage = stage
    park(stage, GAP / 2 + N * SQ)
    shared = {
      water: mat(0x2e7fc2, { roughness: 0.25, metalness: 0.1 }),
      water2: mat(0x2a6faa, { roughness: 0.25, metalness: 0.1 }),
      aim: mat(0x2e7fc2, { emissive: 0x2fa83a, roughness: 0.25 }),
      hull: mat(0x6c7680, { roughness: 0.6 }),
      deck: mat(0xb08a5a, { roughness: 0.8 }),
      cabin: mat(0xe9e4d8),
      wreck: mat(0x3a3430, { roughness: 0.9 }),
      red: mat(0xd8343a),
      white: mat(0xf2f2f2),
      flame: new THREE.MeshBasicMaterial({ color: 0xffa02a }),
      shell: mat(0x2a2a2e, { metalness: 0.5, roughness: 0.4 }),
      hullGeo: new THREE.BoxGeometry(1, 1, 1),
      pegGeo: new THREE.CylinderGeometry(0.28, 0.28, 1.1, 14),
      flameGeo: new THREE.ConeGeometry(0.3, 0.7, 10),
      shellGeo: new THREE.SphereGeometry(0.35, 14, 10),
    }
    // The two seas: a stone rim, water squares (lines between them), and
    // the letters / numbers round the zombie's sea.
    const rim = mat(0x8c8678, { roughness: 0.9 })
    const tileGeo = new THREE.BoxGeometry(SQ * 0.94, 0.12, SQ * 0.94)
    for (const side of [0, 1]) {
      const cz = side ? ZED_Z : ME_Z
      const base = new THREE.Mesh(new THREE.BoxGeometry(N * SQ + 1.2, 0.2, N * SQ + 1.2), rim)
      base.position.set(0, -0.12, cz)
      base.receiveShadow = true
      stage.root.add(base)
      for (let i = 0; i < N * N; i++) {
        const m = new THREE.Mesh(tileGeo, side ? shared.water : shared.water2)
        const [x, z] = squareAt(side, i)
        m.position.set(x, -0.02, z)
        m.receiveShadow = true
        stage.pickable(m, { side, i })
        stage.root.add(m)
        tiles[side].push(m)
      }
    }
    for (let k = 0; k < N; k++) {
      const num = textSprite(String(k + 1), { w: 128, h: 96, size: 64, back: null, scale: 0.8 })
      const [x] = squareAt(1, k)
      num.position.set(x, 0.35, ZED_Z + HALF + 0.75)
      const let_ = textSprite('ABCDEFGHIJ'[k], { w: 128, h: 96, size: 64, back: null, scale: 0.8 })
      const [, z] = squareAt(1, k * N)
      let_.position.set(-HALF - 0.75, 0.35, z)
      stage.root.add(num, let_)
    }
    // The dock between them.
    const dock = new THREE.Mesh(new THREE.BoxGeometry(N * SQ + 1.2, 0.2, GAP - 1.2), mat(0x9a6a3c, { roughness: 0.85 }))
    dock.position.y = -0.1
    dock.receiveShadow = true
    stage.root.add(dock)
    // Signs over each sea: whose it is.
    const mine = textSprite(t('mgSbMySea'), { w: 512, h: 96, size: 52, scale: 5 })
    mine.position.set(0, 4.5, ME_Z + HALF + 1)
    const theirs = textSprite(t('mgSbZedSea'), { w: 512, h: 96, size: 52, scale: 5 })
    theirs.position.set(0, 4.5, ZED_Z - HALF - 1)
    words = textSprite('', { w: 384, h: 112, size: 72, back: null, scale: 3.4 })
    words.visible = false
    stage.root.add(mine, theirs, words)
    // You and the zombie.
    G.me = makeWalker(stage, skinUrl || DEFAULT_SKIN_DATA_URL, homeMe, { noBody: !!stage.fp })
    G.zed = makeWalker(stage, ZOMBIE_SKIN, homeZed)
    G.ctl = makeWalkControls(stage, () => G.use())
    stage.setHelp(G.ctl.touch() ? t('mgSbHelpTouch') : t('mgSbHelp', { use: G.ctl.useLabel() }))
    if (stage.hands) {
      shell = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), shared.shell)
      shell.position.y = -0.03
      stage.hands.hold('R', shell)
    }
    G.newGame()
  }

  G.dispose = () => {
    G.ctl?.dispose()
    G.stage = null
    for (const side of [0, 1]) {
      tiles[side].length = 0
      pegs[side].clear()
      boatMesh[side] = []
    }
    // (Shared shapes / looks may sit on nothing right now: free them all.)
    for (const v of Object.values(shared || {})) v.dispose?.()
    shared = shell = words = null
  }
  return G
}
