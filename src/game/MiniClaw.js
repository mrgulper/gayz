// The Claw Machine in the Minigames tab, in 3D (2026-12-11, batch 3 of the
// Minigames move - docs/notes/minigames.md). It used to be a station at
// the camp Plaza with a flat pop-up (CampClaw.js, 2026-12-02); the claw's
// rules are the same.
//
// - A red cabinet with a glass case on the stage's table: a pile of prize
//   capsules, a rail at the top, a claw on a cable, a chute on the left.
// - Press Play, then move the claw (Left/A, Right/D, the mouse over the
//   machine or a finger dragged on it), then Drop (Space / Enter / the
//   button, a click on the machine or lifting your finger) - or wait
//   MOVE_S seconds and it drops by itself. A press off the machine turns
//   the view. The claw sways WOBBLE pixels while you aim, so time the drop.
//   It goes down, closes and grabs the closest prize within GRAB_R of its
//   tip. How well it holds depends on how centred it was (`gripFor`); a bad
//   grip drops the prize halfway up. A good one carries it to the chute.
// - Prizes (`PRIZE_ODDS`): a gold capsule (just for the fun of it - coins
//   only exist inside a zombie run, so it's counted, not paid), a sticker
//   (one of STICKERS - 16 x 16 pictures in the spray format, so tapping
//   one under Stickers makes it your spray, Sprays.js), or the rare Plush
//   Zombie hat (Cosmetics.js need.shop 'claw', kept in game.shopCosmetics).
//   The hat is slippery (HAT_GRIP). A sticker or hat you already have is
//   just a "you already have it".
// - FREE_TRIES prize tries a day (local date). After that you can still
//   play, just for fun: what you win isn't kept.
// - Kept on this device in CLAW_KEY ({ day, used, st: [sticker ids], g:
//   gold capsules }, the camp machine's key, so old stickers carry over).
//   Untrusted when read.
// Every number is a guess. Rules units are the old cabinet's pixels (W x
// H, y down); the 3D cabinet is S units a pixel.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { saveSpray, sprayCanvas } from './Sprays.js'
import { ownsShopCosmetic } from './Cosmetics.js'
import { saveShopProgress } from './ProgressStore.js'

export const CLAW_KEY = 'gayz-claw-v1'
export const FREE_TRIES = 3
export const HAT = 'plushZombie'
export const PRIZE_ODDS = { coins: 0.55, sticker: 0.37, hat: 0.08 }
export const HAT_GRIP = 0.6
export const MOVE_S = 15
export const WOBBLE = 10
export const GRAB_R = 18

const W = 300
const H = 400
const TOP = 46 // where the claw hangs
const FLOOR = 352 // the prize pile's floor
const CHUTE_X = 45 // over the chute (left)
const MIN_X = 45
const MAX_X = 262
const BALL_R = 14
const MOVE_SPEED = 130 // px / s
const DROP_SPEED = 170
const BACK_SPEED = 140
const MAX_GOLD = 99999

const S = 1 / 45 // 3D units a pixel
const FOOT = 0.0 // the cabinet's bottom (y = H) on the table
const DEEP = 2.2 // the glass case, front to back

const sfx = (k) => {
  try { audioEngine.playSpecial?.(k) } catch { /* no audio */ }
}

// ------------------------------------------------------------- stickers

// Left halves (8 of 16 columns, mirrored) in the spray's colour digits:
// 1 black, 2 white, 3 red, 4 orange, 5 yellow, 6 green, 8 blue, a purple,
// b pink, c brown, d grey. '.' = see-through.
const HALVES = {
  zombie: ['........', '..666666', '.6666666', '66666666', '66666666', '66111666', '66121666', '66111666', '66666666', '66666666', '66666666', '66333333', '66323233', '.6666666', '..666666', '........'],
  brain: ['........', '........', '...bbbbb', '..bbbaab', '.bbabbbb', '.bbbbbab', 'bbaabbba', 'bbbbabbb', 'bbbbbbba', 'bbabbbbb', '.bbaabba', '.bbbbbbb', '..bbbbbb', '........', '........', '........'],
  heart: ['........', '........', '..333...', '.33333..', '3322333.', '33233333', '33333333', '33333333', '.3333333', '..333333', '...33333', '....3333', '.....333', '......33', '........', '........'],
  star: ['.......4', '......45', '......45', '.....455', '.....455', '44444555', '45555555', '.4555555', '..455555', '...45555', '...45555', '..455554', '.45544..', '.444....', '........', '........'],
  skull: ['........', '...22222', '..222222', '.2222222', '.2222222', '.2211122', '.2211122', '.2211122', '.2222222', '..222212', '..222222', '...22222', '...21212', '...22222', '........', '........'],
  bone: ['........', '........', '........', '........', '........', '.dd.....', 'd22d....', 'd222dddd', '.d222222', '.d222222', 'd222dddd', 'd22d....', '.dd.....', '........', '........', '........'],
  eyeball: ['........', '........', '....2222', '..222222', '.2232222', '.2222888', '22228811', '22328811', '22228811', '22228811', '.2222888', '.2322222', '..222222', '....2222', '........', '........'],
  pumpkin: ['.......c', '.......c', '..444444', '.4444444', '44444444', '44414444', '44111444', '44444444', '44444444', '41444444', '44111411', '44411111', '.4444444', '..444444', '........', '........'],
}
export const STICKERS = Object.keys(HALVES)

// A sticker as a spray picture (256 digits, 0 = see-through).
export function stickerPicture(id) {
  const rows = HALVES[id]
  if (!rows) return null
  return rows.map((r) => r + [...r].reverse().join('')).join('').replace(/\./g, '0')
}

// ----------------------------------------------------------------- saved

const today = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

export function loadClaw() {
  let v
  try { v = JSON.parse(localStorage.getItem(CLAW_KEY) || 'null') } catch { v = null }
  const day = today()
  const st = Array.isArray(v?.st) ? [...new Set(v.st.filter((id) => STICKERS.includes(id)))] : []
  const used = v?.day === day ? Math.max(0, Math.min(99, Math.floor(Number(v.used) || 0))) : 0
  const g = Math.max(0, Math.min(MAX_GOLD, Math.floor(Number(v?.g) || 0)))
  return { day, used, st, g }
}

function saveClaw(c) {
  try { localStorage.setItem(CLAW_KEY, JSON.stringify({ day: c.day, used: c.used, st: c.st, g: c.g })) } catch { /* not kept */ }
}

export const freeLeft = (c = loadClaw()) => Math.max(0, FREE_TRIES - c.used)

// ------------------------------------------------------------ the rules

// How well the claw holds a prize dx pixels off its tip (0..1).
export function gripFor(dx, kind) {
  const g = 0.92 - 0.65 * Math.min(1, Math.abs(dx) / GRAB_R)
  return kind === 'hat' ? g * HAT_GRIP : g
}

function pickKind(rand) {
  const r = rand()
  if (r < PRIZE_ODDS.hat) return 'hat'
  if (r < PRIZE_ODDS.hat + PRIZE_ODDS.sticker) return 'sticker'
  return 'coins'
}

const COLORS = { coins: 0xffd23f, sticker: 0xff6fb5, hat: 0x7dff8a }
const STICKER_HUES = [0xff6fb5, 0x3a8ee8, 0xa35ce8, 0x2bb3a3]

function newPrize(x, rand) {
  const kind = pickKind(rand)
  const color = kind === 'sticker' ? STICKER_HUES[Math.floor(rand() * 4)] : COLORS[kind]
  // `z`: how far back in the case it sits (looks only - the rules are flat).
  return { kind, x, y: FLOOR - BALL_R, color, held: false, z: (rand() - 0.5) * 0.9 }
}

export function newClaw(rand = Math.random) {
  const prizes = []
  // Two rows: 7 on the floor, 6 resting in the dips between them.
  for (let i = 0; i < 7; i++) prizes.push(newPrize(88 + i * 29, rand))
  for (let i = 0; i < 6; i++) {
    const p = newPrize(102.5 + i * 29, rand)
    p.y = FLOOR - BALL_R - Math.sqrt(4 * BALL_R * BALL_R - 14.5 * 14.5)
    prizes.push(p)
  }
  return { x: MIN_X, y: TOP, phase: 'aim', time: 0, aimT: 0, wobble: WOBBLE, prize: null, slipAt: 0, open: 1, prizes, won: null, left: false, right: false, rand }
}

// The claw's tip, with the sway.
export const tipX = (C) => C.x + (C.phase === 'aim' ? Math.sin(C.time * 2.3) * C.wobble : 0)

// The top of the pile under x (where the claw stops going down).
function pileTop(C, x) {
  let top = FLOOR
  for (const p of C.prizes) if (!p.held && Math.abs(p.x - x) < BALL_R) top = Math.min(top, p.y - BALL_R)
  return top
}

// Where prize p comes to rest: the floor, or sitting on a prize below.
function restY(C, p) {
  let land = FLOOR - BALL_R
  for (const q of C.prizes) {
    if (q === p || q.held || q.y <= p.y) continue
    const dx = Math.abs(q.x - p.x)
    if (dx < BALL_R * 2) land = Math.min(land, q.y - Math.sqrt(4 * BALL_R * BALL_R - dx * dx))
  }
  return land
}

export function drop(C) {
  if (C.phase !== 'aim') return false
  C.x = Math.max(MIN_X, Math.min(MAX_X, tipX(C)))
  C.phase = 'down'
  sfx('pop')
  return true
}

// One step (dt seconds). Returns the prize when it lands in the chute.
export function stepClaw(C, dt) {
  C.time += dt
  if (C.phase === 'aim') {
    C.aimT += dt
    const dir = (C.right ? 1 : 0) - (C.left ? 1 : 0)
    C.x = Math.max(MIN_X, Math.min(MAX_X, C.x + dir * MOVE_SPEED * dt))
    if (C.aimT >= MOVE_S) drop(C)
  } else if (C.phase === 'down') {
    C.y += DROP_SPEED * dt
    const stop = pileTop(C, C.x) - 4
    if (C.y >= stop) {
      C.y = stop
      C.phase = 'grab'
      C.wait = 0.45
    }
  } else if (C.phase === 'grab') {
    C.open = Math.max(0, C.open - dt / 0.4)
    C.wait -= dt
    if (C.wait <= 0) {
      let best = null
      let bestD = GRAB_R
      for (const p of C.prizes) {
        const d = Math.abs(p.x - C.x)
        if (d < bestD && !p.fall && Math.abs(p.y - (C.y + BALL_R)) < BALL_R * 1.2) {
          bestD = d
          best = p
        }
      }
      if (best) {
        best.held = true
        C.prize = best
        // A bad grip lets go somewhere on the way up.
        C.slipAt = C.rand() < gripFor(best.x - C.x, best.kind) ? -1 : TOP + (C.y - TOP) * (0.3 + C.rand() * 0.4)
        sfx('thud')
      }
      C.phase = 'up'
    }
  } else if (C.phase === 'up') {
    C.y = Math.max(TOP, C.y - DROP_SPEED * dt)
    if (C.prize && C.slipAt > 0 && C.y <= C.slipAt) {
      C.prize.held = false
      C.prize.x = C.x
      C.prize.fall = true
      C.prize = null
      sfx('scratch')
    }
    if (C.y <= TOP) {
      C.phase = C.prize ? 'back' : 'done'
      if (!C.prize) C.open = 1
    }
  } else if (C.phase === 'back') {
    C.x = Math.max(CHUTE_X, C.x - BACK_SPEED * dt)
    if (C.x <= CHUTE_X) {
      C.open = 1
      const p = C.prize
      C.prizes = C.prizes.filter((q) => q !== p)
      C.prize = null
      C.won = p
      C.phase = 'done'
      return p
    }
  }
  if (C.prize) {
    C.prize.x = C.x
    C.prize.y = C.y + BALL_R + 6
  }
  // Prizes with nothing under them (dropped, or the one below was won)
  // fall onto the pile.
  for (const p of C.prizes) {
    if (p.held) continue
    const land = restY(C, p)
    if (p.y < land - 0.5) {
      p.fall = true
      p.y = Math.min(land, p.y + DROP_SPEED * 1.5 * dt)
    } else p.fall = false
  }
  return null
}

// ------------------------------------------------------------- the game

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}
const TOPY = FOOT + H * S
const BX = (x) => (x - W / 2) * S
const BY = (y) => TOPY - y * S

// `game` = the Game (for the hat: game.shopCosmetics).
export function makeClaw(game = null) {
  const G = {
    id: 'claw',
    title: t('clawTitle'),
    help: t('mgClawHelp'),
    // First person (2026-12-12): you stand at the machine, right hand on
    // the joystick, left hand by the drop button.
    view: { fp: { eye: [0, 5.2, DEEP / 2 + 10], at: [0, 4.1, 0], fov: 60, turn: 0.45 } },
    lib: { CLAW_KEY, FREE_TRIES, HAT, STICKERS, GRAB_R, gripFor, stickerPicture, loadClaw, freeLeft, newClaw, stepClaw },
    stage: null,
    C: null,
    rand: null, // tests: a steady luck
    wobble: null, // tests: no sway
    fun: false, // this try is just for fun (no prize tries left)
    target: null, // where the pointer wants the claw (px), or null
    keys: { l: false, r: false },
    line: '',
    lastWin: null,
    book: false, // the sticker strip is open
  }
  let parts = null // shared capsule shapes
  let capsules = null
  let claw = null
  let cable = null
  let prongs = []
  let strip = null
  let stick = null // the joystick (tilts left / right)
  let knob = null
  let button = null // the drop button (sinks when pressed)
  let clock = 0
  let pressAt = -9
  let lastPhase = null
  const tries = () => freeLeft()
  G.tries = tries
  const buttons = () => {
    if (!G.stage) return
    const C = G.C
    const playing = C && C.phase !== 'done'
    const free = tries()
    const main = playing
      ? { label: t('clawDrop'), act: () => G.drop(), on: C.phase === 'aim' }
      : { label: free > 0 ? t('mgClawPlay', { n: free }) : t('mgClawFun'), act: () => G.start(), on: true }
    G.stage.buttons([main, { label: t('mgStickers'), act: () => G.toggleBook(), on: G.book }])
  }

  // Start a try: a prize try, or just for fun when they're used up.
  G.start = () => {
    if (G.C && G.C.phase !== 'done') return false
    const c = loadClaw()
    G.fun = freeLeft(c) <= 0
    if (!G.fun) {
      c.used++
      saveClaw(c)
    }
    const old = G.C
    G.C = newClaw(G.rand || Math.random)
    // Keep the same pile between tries (less a won prize); a new prize
    // drops in on top for each one won.
    if (old) {
      G.C.prizes = old.prizes.filter((p) => !p.held).map((p) => ({ ...p, held: false }))
      while (G.C.prizes.length < 13) {
        const p = newPrize(88 + Math.floor(G.C.rand() * 7) * 29, G.C.rand)
        p.y = 30
        G.C.prizes.push(p)
      }
    }
    if (G.wobble != null) G.C.wobble = G.wobble
    G.line = G.fun ? t('mgClawFunNote') : t('clawAim')
    buttons()
    return true
  }
  G.drop = () => {
    const ok = G.C ? drop(G.C) : false
    if (ok) G.line = ''
    buttons()
    return ok
  }
  G.act = () => (G.C && G.C.phase === 'aim' ? G.drop() : G.start())

  // What a prize gives. -> the line to show.
  const give = (p) => {
    if (G.fun) return t('mgClawFunWin')
    const saved = loadClaw()
    if (p.kind === 'hat') {
      if (ownsShopCosmetic(HAT) || !game) return t('mgClawHatDupe')
      if (!game.shopCosmetics || typeof game.shopCosmetics !== 'object') game.shopCosmetics = {}
      game.shopCosmetics[HAT] = 1
      saveShopProgress(game)
      sfx('firework')
      return t('clawWonHat')
    }
    if (p.kind === 'sticker') {
      const left = STICKERS.filter((id) => !saved.st.includes(id))
      if (!left.length) return t('mgClawDupe')
      const id = left[Math.floor(G.C.rand() * left.length)]
      saved.st.push(id)
      saveClaw(saved)
      G.newSticker = id
      fillBook()
      return t('mgClawSticker', { name: t(`clawSt_${id}`) })
    }
    saved.g = Math.min(MAX_GOLD, saved.g + 1)
    saveClaw(saved)
    return t('mgClawGold', { n: saved.g })
  }
  const landed = (p) => {
    const line = give(p)
    G.lastWin = { kind: p.kind, line }
    G.line = line
    if (p.kind !== 'hat' || G.fun) sfx('chime')
    buttons()
  }
  G.step = (dt) => {
    if (!G.C) return null
    const C = G.C
    if (C.phase === 'aim') {
      // Keys win; else steer toward where the pointer is.
      let l = G.keys.l
      let r = G.keys.r
      if (!l && !r && G.target != null) {
        const d = G.target - C.x
        l = d < -3
        r = d > 3
      }
      C.left = l
      C.right = r
    }
    const was = C.phase
    const p = stepClaw(C, dt)
    if (p) landed(p)
    else if (C.phase === 'done' && was !== 'done') {
      G.line = t('clawMissed')
      buttons()
    } else if (C.phase !== was) buttons()
    return p
  }

  // --- stickers: a strip of buttons over the note; tap one you have to
  // make it your spray ---

  const fillBook = () => {
    if (!strip) return
    const have = loadClaw().st
    strip.textContent = ''
    for (const id of STICKERS) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = `mini-sticker${have.includes(id) ? ' found' : ''}`
      const img = document.createElement('img')
      img.alt = ''
      img.src = sprayCanvas(stickerPicture(id), 3).toDataURL()
      const name = document.createElement('span')
      name.textContent = have.includes(id) ? t(`clawSt_${id}`) : '?'
      b.append(img, name)
      b.disabled = !have.includes(id)
      b.addEventListener('click', () => G.useSticker(id))
      strip.appendChild(b)
    }
  }
  G.toggleBook = (on = !G.book) => {
    G.book = on
    if (strip) strip.hidden = !on
    if (on) fillBook()
    buttons()
  }
  G.useSticker = (id) => {
    if (!loadClaw().st.includes(id)) return false
    saveSpray(stickerPicture(id))
    G.line = t('clawSprayed', { name: t(`clawSt_${id}`) })
    sfx('chime')
    return true
  }

  // --- the 3D cabinet ---

  const capsule = (p) => {
    if (!parts) {
      parts = {
        bottom: new THREE.SphereGeometry(BALL_R * S, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
        top: new THREE.SphereGeometry(BALL_R * S, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        clear: new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, roughness: 0.1, depthWrite: false }),
        mats: new Map(),
      }
    }
    if (!parts.mats.has(p.color)) parts.mats.set(p.color, mat(p.color, { roughness: 0.35, side: THREE.DoubleSide, emissive: p.kind === 'hat' ? 0x1a5520 : 0x000000 }))
    const g = new THREE.Group()
    const lo = shadowed(new THREE.Mesh(parts.bottom, parts.mats.get(p.color)))
    const hi = new THREE.Mesh(parts.top, parts.clear)
    hi.castShadow = true
    g.add(lo, hi)
    // A little tilt each, so the pile doesn't look stamped.
    g.rotation.set((Math.random() - 0.5) * 0.8, Math.random() * 6, (Math.random() - 0.5) * 0.8)
    capsules.add(g)
    return g
  }

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    const red = mat(0xc8282e, { roughness: 0.45 })
    const dark = mat(0x20122e, { roughness: 0.9 })
    const steel = mat(0xc8d0d8, { metalness: 0.7, roughness: 0.3 })
    const cw = W * S
    const floorY = BY(FLOOR)
    // The base up to the prize floor, a purple floor, the chute on the left.
    const base = shadowed(new THREE.Mesh(new THREE.BoxGeometry(cw, floorY - FOOT, DEEP + 0.2), red))
    base.position.set(0, (floorY + FOOT) / 2, 0)
    g.add(base)
    const floor = new THREE.Mesh(new THREE.BoxGeometry(cw - BX(70) - cw / 2 - 0.1, 0.04, DEEP), mat(0x3a2450))
    floor.position.set((BX(70) + cw / 2) / 2, floorY + 0.02, 0)
    floor.receiveShadow = true
    g.add(floor)
    const hole = new THREE.Mesh(new THREE.BoxGeometry(BX(68) - BX(14), 0.06, DEEP - 0.3), mat(0x050308, { roughness: 1 }))
    hole.position.set((BX(14) + BX(68)) / 2, floorY + 0.03, 0)
    const rim = new THREE.Mesh(new THREE.BoxGeometry(BX(68) - BX(14) + 0.1, 0.5, 0.06), mat(0xffd23f, { metalness: 0.5, emissive: 0x332200 }))
    rim.position.set((BX(14) + BX(68)) / 2, floorY + 0.25, DEEP / 2 - 0.1)
    g.add(hole, rim)
    // The prize door at the bottom front of the chute.
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.05), dark)
    door.position.set((BX(14) + BX(68)) / 2, FOOT + 0.7, DEEP / 2 + 0.11)
    g.add(door)
    // The control panel in front: the joystick (right) and the drop button.
    const panel = shadowed(new THREE.Mesh(new THREE.BoxGeometry(cw * 0.62, 0.22, 0.8), dark))
    panel.position.set(0.7, floorY - 0.14, DEEP / 2 + 0.5)
    g.add(panel)
    stick = new THREE.Group()
    stick.position.set(1.7, floorY - 0.03, DEEP / 2 + 0.55)
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.42, 8), steel)
    shaft.position.y = 0.21
    knob = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), red))
    knob.position.y = 0.46
    stick.add(shaft, knob)
    button = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.1, 16), mat(0xff3b3b, { emissive: 0x440000 })))
    button.position.set(0.1, floorY + 0.02, DEEP / 2 + 0.55)
    g.add(stick, button)
    // The glass case (back wall dark so the prizes stand out), corner posts.
    const glassTop = BY(20)
    const caseH = glassTop - floorY
    const back = new THREE.Mesh(new THREE.PlaneGeometry(cw, caseH), dark)
    back.position.set(0, floorY + caseH / 2, -DEEP / 2)
    g.add(back)
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.12, roughness: 0.05, depthWrite: false })
    const front = new THREE.Mesh(new THREE.PlaneGeometry(cw, caseH), glassMat)
    front.position.set(0, floorY + caseH / 2, DEEP / 2)
    g.add(front)
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(DEEP, caseH), glassMat)
      side.rotation.y = Math.PI / 2
      side.position.set((sx * cw) / 2, floorY + caseH / 2, 0)
      g.add(side)
      for (const sz of [-1, 1]) {
        const post = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.14, caseH, 0.14), red))
        post.position.set((sx * cw) / 2, floorY + caseH / 2, (sz * DEEP) / 2)
        g.add(post)
      }
    }
    // The lit top with the name.
    const topBox = shadowed(new THREE.Mesh(new THREE.BoxGeometry(cw + 0.2, 0.9, DEEP + 0.3), red))
    topBox.position.set(0, glassTop + 0.45, 0)
    g.add(topBox)
    const cv = document.createElement('canvas')
    cv.width = 512
    cv.height = 96
    const ctx = cv.getContext('2d')
    ctx.fillStyle = '#ffe9a8'
    ctx.fillRect(0, 0, 512, 96)
    ctx.font = 'bold 56px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#a01820'
    ctx.fillText(t('clawTitle'), 256, 52)
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(cw * 0.9, cw * 0.17), new THREE.MeshBasicMaterial({ map: tex }))
    sign.position.set(0, glassTop + 0.45, DEEP / 2 + 0.16)
    g.add(sign)
    // The rail.
    const rail = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.3, 0.1, 0.16), steel)
    rail.position.set(0, BY(29), 0)
    g.add(rail)
    // The claw: a carriage on the rail, a cable, a head and three prongs.
    claw = new THREE.Group()
    const carriage = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.4), steel))
    carriage.name = 'carriage'
    claw.add(carriage)
    cable = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 6), steel)
    claw.add(cable)
    const head = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.22, 12), steel))
    head.name = 'head'
    claw.add(head)
    prongs = []
    for (let i = 0; i < 3; i++) {
      const pivot = new THREE.Group()
      pivot.rotation.y = (i / 3) * Math.PI * 2
      const arm = new THREE.Group()
      const upper = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.32, 0.05), steel))
      upper.position.y = -0.16
      const tip = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.05), steel))
      tip.position.set(-0.05, -0.38, 0)
      tip.rotation.z = -0.5
      arm.add(upper, tip)
      arm.position.x = 0.14
      pivot.add(arm)
      prongs.push({ pivot, arm })
      head.add(pivot)
    }
    g.add(claw)
    capsules = new THREE.Group()
    g.add(capsules)
    stage.root.add(g)
    // The sticker strip (hidden until Stickers is pressed).
    strip = document.createElement('div')
    strip.className = 'mini-strip'
    strip.hidden = true
    stage.el.appendChild(strip)
    // A pile to look at before the first try.
    G.C = newClaw(G.rand || Math.random)
    G.C.phase = 'done'
    G.line = t('clawHelp')
    buttons()
  }

  const say = () => {
    if (!G.stage) return
    const free = tries()
    const left = free > 0 ? t('mgClawLeft', { n: free }) : t('mgClawNone')
    G.stage.note(G.line ? `${G.line}  ·  ${left}` : left)
  }

  const handAt = new THREE.Vector3()
  G.update = (dt) => {
    G.step(dt)
    const C = G.C
    if (claw && C) {
      // Capsules: make missing ones, drop ones no longer in the machine.
      const live = new Set()
      for (const p of C.prizes) {
        if (!p.mesh || p.mesh.parent !== capsules) p.mesh = capsule(p)
        live.add(p.mesh)
        p.mesh.position.set(BX(p.x), BY(p.y), p.held ? 0 : p.z || 0)
      }
      for (const m of [...capsules.children]) if (!live.has(m)) m.removeFromParent()
      const x = BX(tipX(C))
      const railY = BY(29)
      const headY = BY(C.y - 6)
      claw.children[0].position.set(BX(C.x), railY - 0.1, 0)
      cable.position.set((BX(C.x) + x) / 2, (railY + headY) / 2, 0)
      cable.scale.y = Math.max(0.01, railY - headY)
      cable.rotation.z = Math.atan2(x - BX(C.x), railY - headY)
      const head = claw.children[2]
      head.position.set(x, headY, 0)
      for (const pr of prongs) pr.arm.rotation.z = 0.15 + C.open * 0.55
    }
    // Your hands: the right one on the joystick (it tilts the way the claw
    // goes), the left one presses the drop button.
    clock += dt
    if (C && lastPhase === 'aim' && C.phase === 'down') pressAt = clock
    lastPhase = C?.phase ?? null
    const pressed = clock - pressAt < 0.3
    if (stick) {
      const dir = C?.phase === 'aim' ? (C.right ? 1 : 0) - (C.left ? 1 : 0) : 0
      stick.rotation.z += (-dir * 0.4 - stick.rotation.z) * Math.min(1, dt * 12)
      button.position.y = BY(FLOOR) + (pressed ? -0.03 : 0.02)
    }
    const hands = G.stage?.hands
    if (hands && knob) {
      knob.getWorldPosition(handAt)
      hands.aim('R', handAt, G.stage.camera, 0.9)
      hands.set('R', { push: 0.1 })
      button.getWorldPosition(handAt)
      hands.aim('L', handAt, G.stage.camera, 0.9)
      hands.set('L', { push: pressed ? 0.45 : 0.05 })
    }
    say()
  }

  // The pointer over the machine moves the claw there; a press on it drops
  // when let go (while aiming); a press off it turns the view.
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
  let pressed = false
  const aimAt = (x, y) => {
    const p = G.stage?.onPlane(x, y, plane)
    if (!p) return false
    const on = Math.abs(p.x) < (W * S) / 2 + 0.4 && p.y > FOOT - 0.2 && p.y < TOPY + 0.6
    if (on && G.C?.phase === 'aim') G.target = Math.max(MIN_X, Math.min(MAX_X, W / 2 + p.x / S))
    return on
  }
  G.steer = (x, y, phase) => {
    if (phase === 'cancel') {
      pressed = false
      return true
    }
    if (phase === 'down') {
      if (G.C?.phase !== 'aim' || !aimAt(x, y)) return false
      pressed = true
      return true
    }
    if (phase === 'up') {
      if (pressed) {
        aimAt(x, y)
        G.target = null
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
    if (c === 'ArrowLeft' || c === 'KeyA') {
      G.keys.l = down
      G.target = null
    } else if (c === 'ArrowRight' || c === 'KeyD') {
      G.keys.r = down
      G.target = null
    } else if (c === 'Space' || c === 'Enter' || c === 'ArrowDown' || c === 'KeyS') {
      if (down && !e.repeat) G.act()
    } else return false
    return true
  }

  G.dispose = () => {
    if (parts) {
      parts.bottom.dispose()
      parts.top.dispose()
      parts.clear.dispose()
      for (const m of parts.mats.values()) m.dispose()
    }
    strip?.remove()
    G.stage = null
    capsules = null
    claw = null
    cable = null
    strip = null
    stick = null
    knob = null
    button = null
  }
  return G
}

// The card's line: how many stickers you've found.
export function clawCard() {
  const c = loadClaw()
  return t('mgClawCard', { n: c.st.length, m: STICKERS.length })
}
