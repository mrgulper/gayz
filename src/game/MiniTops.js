// Spinning Tops in the Minigames tab, in 3D (2026-12-11, batch 7 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp dish (CampTops.js, 2026-12-05); the rules are the same.
//
// - A smooth wooden bowl on the table with three tops: yours (pink) and
//   two bots, Whirly and Buzz (a random skill each game).
// - Rip: a marker sweeps the bar in front (`sweepAt`); tap (the dish, the
//   button, Space / Enter) to pull the string. The middle is a perfect pull
//   (`powerOf` = 1) and gives the most spin (`spinFor`).
// - Battle: the tops slide round the bowl (it pulls them to the middle),
//   bump each other and slowly run down - they wobble as they slow. A bump
//   costs both spin; the faster one loses less (`bumpLoss`). Tap again to
//   Dash at the nearest top (DASH_CD s, costs DASH_COST spin; a green ring
//   under your top = ready). Under FALL_AT spin a top falls over: out.
// - Last top spinning wins.
// - No coins (coins only exist inside a zombie run): wins and games are
//   kept on this device in TOPS_KEY (the camp dish's key, so old progress
//   carries over); the card shows your wins. Untrusted when read.
// Every number is a guess. Dish units are the old canvas pixels; the 3D
// scene shows them at PX units a pixel.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'
import { makeTouch } from './MiniHands.js'

export const TOPS_KEY = 'gayz-tops-v1'
export const BOT_IDS = ['whirly', 'buzz']
export const SWEEP_S = 1.6 // the rip marker, left -> right -> left (s)
export const SPIN_MIN = 55
export const SPIN_MAX = 100
export const DRAIN = 4.5 // spin lost a second
export const FALL_AT = 6
export const BUMP_LOSS = 7 // spin a bump costs, shared by who's slower
export const DASH_CD = 1.5
export const DASH_COST = 3
export const DASH_V = 150 // px/s
export const WIN_COINS = 12
export const PAID_WINS = 3

export const W = 300
export const H = 340
export const DISH = { x: W / 2, y: 150, r: 120 }
export const TOP_R = 14
const PULL = 1.4 // the bowl pulls to the middle
const GLIDE = 0.35 // speed lost a second
const BUMP_V = 90
const MAX_N = 99999
const MAX_BATTLE_S = 60

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp01 = (v) => Math.max(0, Math.min(1, v))

// The rip marker at time tm (s): 0 -> 1 -> 0 over SWEEP_S.
export function sweepAt(tm) {
  const u = (tm / SWEEP_S) % 1
  return u < 0.5 ? u * 2 : 2 - u * 2
}

// How good a pull at marker u is: 1 in the middle, 0 at the ends.
export function powerOf(u) {
  return clamp01(1 - Math.abs(clamp01(u) - 0.5) * 2)
}

// Spin from a pull's power.
export function spinFor(power) {
  return SPIN_MIN + (SPIN_MAX - SPIN_MIN) * clamp01(power)
}

// How hard a bot pulls (before a little wobble), skill 0..1.
export function botPower(skill) {
  return 0.6 + skill * 0.35
}

// Spin a bump costs a top spinning `mine` against one spinning `theirs`:
// the faster one loses less.
export function bumpLoss(mine, theirs) {
  const sum = Math.max(1, mine + theirs)
  return BUMP_LOSS * 2 * (theirs / sum)
}

export function loadTops() {
  const out = { wins: 0, games: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(TOPS_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.wins = n(v.wins, MAX_N)
    out.games = n(v.games, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, PAID_WINS)
  } catch { /* junk: start over */ }
  return out
}

function saveTops(v) {
  try { localStorage.setItem(TOPS_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

const START_A = { me: Math.PI / 2, whirly: Math.PI / 2 + (Math.PI * 2) / 3, buzz: Math.PI / 2 + (Math.PI * 4) / 3 }

// A fresh top at its start spot, sent off sideways into the bowl.
function newTop(id, spin) {
  const a = START_A[id]
  const r = DISH.r * 0.7
  const tang = a + Math.PI / 2
  return { id, x: DISH.x + Math.cos(a) * r, y: DISH.y + Math.sin(a) * r, vx: Math.cos(tang) * 60 - Math.cos(a) * 30, vy: Math.sin(tang) * 60 - Math.sin(a) * 30, spin, ang: 0, out: false, outAt: 0, dashAt: -9 }
}

// One step of the battle (pure but for `rand`). -> ids that fell this step.
export function stepBattle(tops, dt, rand = Math.random) {
  const fell = []
  const live = tops.filter((p) => !p.out)
  for (const p of live) {
    p.vx += (DISH.x - p.x) * PULL * dt + (rand() - 0.5) * 40 * dt
    p.vy += (DISH.y - p.y) * PULL * dt + (rand() - 0.5) * 40 * dt
    p.vx *= 1 - GLIDE * dt
    p.vy *= 1 - GLIDE * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.spin -= DRAIN * dt
    p.ang += p.spin * dt * 0.25
    // The rim bounces it back in (and rubs a little spin off).
    const dx = p.x - DISH.x
    const dy = p.y - DISH.y
    const d = Math.hypot(dx, dy)
    const max = DISH.r - TOP_R
    if (d > max) {
      const nx = dx / d
      const ny = dy / d
      p.x = DISH.x + nx * max
      p.y = DISH.y + ny * max
      const vn = p.vx * nx + p.vy * ny
      if (vn > 0) {
        p.vx -= 1.8 * vn * nx
        p.vy -= 1.8 * vn * ny
        p.spin -= 1
      }
    }
  }
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i]
      const b = live[j]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy) || 0.01
      if (d >= TOP_R * 2) continue
      const nx = dx / d
      const ny = dy / d
      const push = (TOP_R * 2 - d) / 2
      a.x -= nx * push
      a.y -= ny * push
      b.x += nx * push
      b.y += ny * push
      // Only a real bump (moving together) costs spin.
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
      if (rel >= 0) continue
      // Luck: some bumps land square, some glance off.
      const la = bumpLoss(a.spin, b.spin) * (0.4 + rand() * 1.4)
      const lb = bumpLoss(b.spin, a.spin) * (0.4 + rand() * 1.4)
      a.spin -= la
      b.spin -= lb
      // The slower one gets knocked further.
      const ka = BUMP_V * (0.6 + la / BUMP_LOSS)
      const kb = BUMP_V * (0.6 + lb / BUMP_LOSS)
      a.vx -= nx * ka
      a.vy -= ny * ka
      b.vx += nx * kb
      b.vy += ny * kb
      a.bumped = b.bumped = true
    }
  }
  for (const p of live) {
    if (p.spin <= FALL_AT) {
      p.spin = 0
      p.out = true
      fell.push(p.id)
    }
  }
  return fell
}

// A dash: the top shoots at the nearest live rival. -> true if it went.
export function dash(tops, p, now) {
  if (!p || p.out || now - p.dashAt < DASH_CD || p.spin <= FALL_AT + DASH_COST) return false
  let best = null
  let bestD = Infinity
  for (const q of tops) {
    if (q === p || q.out) continue
    const d = Math.hypot(q.x - p.x, q.y - p.y)
    if (d < bestD) {
      bestD = d
      best = q
    }
  }
  if (!best) return false
  const d = bestD || 1
  p.vx = ((best.x - p.x) / d) * DASH_V
  p.vy = ((best.y - p.y) / d) * DASH_V
  p.spin -= DASH_COST
  p.dashAt = now
  return true
}

// ---------------------------------------------------------------- the 3D game

export const PX = 1 / 22 // 3D units a dish pixel
const BOWL_K = 0.65 / ((DISH.r * PX) ** 2) // the bowl's height: k x (distance from the middle)^2
const BAR_W = 6
const TOP_COLORS = { me: 0xff6fb5, whirly: 0x46a8e8, buzz: 0xf2c23a }
// Dish pixels -> 3D (x, y on the bowl, z).
export function to3(x, y) {
  const X = (x - DISH.x) * PX
  const Z = (y - DISH.y) * PX
  return { x: X, y: BOWL_K * (X * X + Z * Z), z: Z }
}

export function makeTops(rand = Math.random) {
  const G = {
    id: 'tops',
    title: t('tpTitle'),
    help: t('mgTpHelp'),
    // First person (2026-12-12): you stand over the bowl. Your left hand
    // holds your top on its spot, your right hand the string's handle; a
    // rip yanks it back. A dash: your hand points at your top.
    view: { fp: { eye: [0, 7, 10], at: [0, 0.6, 0], fov: 58, turn: 0.5 } },
    lib: { TOPS_KEY, BOT_IDS, SWEEP_S, SPIN_MIN, SPIN_MAX, FALL_AT, DASH_CD, DASH_COST, DISH, PX, botPower, sweepAt, powerOf, spinFor, bumpLoss, stepBattle, dash, loadTops, to3 },
    stage: null,
    t: 0,
    phase: 'rip', // rip -> spin -> done
    order: ['me', ...BOT_IDS],
    tops: {},
    skill: {},
    sweep0: 0,
    sparks: [],
    fallOrder: [],
    pop: null,
    result: null,
    winner: null,
    battleT: 0,
    ripAt: null, // when you pulled the string
    line: '',
    wins: loadTops().wins,
    rand,
  }
  const rollSkill = () => {
    for (const b of BOT_IDS) G.skill[b] = 0.3 + G.rand() * 0.6
  }
  rollSkill()
  let tops3 = {} // id -> group (with .spinner)
  let bar = null
  let marker = null
  let ring = null
  let sparks = []
  let pop = null
  let handle = null // the string's handle, in your right hand
  const tapR = makeTouch('R', { time: 0.25, push: 0.6, follow: 0.85 })
  const topAt = new THREE.Vector3()
  const name = (id) => (id === 'me' ? t('tpYou') : t(`tpBot_${id}`))
  G.sweepNow = () => sweepAt(G.t - G.sweep0)
  let shown = ''
  const show = () => {
    if (!G.stage) return
    const label = G.phase === 'done' ? t('tpAgain') : G.phase === 'rip' ? t('tpRip') : t('tpDash')
    const off = G.phase === 'spin' && !!G.tops.me?.out
    const key = `${label}|${off}`
    if (key === shown) return
    shown = key
    G.stage.buttons(off ? [] : [{ label, act: () => G.tap(), on: true }])
  }
  const finish = () => {
    if (G.phase === 'done') return
    G.phase = 'done'
    const live = G.order.filter((id) => !G.tops[id].out)
    // Last one spinning (or, if the last ones fell together, the most spin left).
    const winner = live.length ? live.reduce((a, b) => (G.tops[b].spin > G.tops[a].spin ? b : a)) : G.fallOrder[G.fallOrder.length - 1]
    const v = loadTops()
    v.games = Math.min(MAX_N, v.games + 1)
    if (winner === 'me') {
      v.wins = Math.min(MAX_N, v.wins + 1)
      G.line = t('mgTpWin')
      sfx('chime')
    } else G.line = t('tpLose', { name: name(winner) })
    saveTops(v)
    G.wins = v.wins
    G.result = winner === 'me' ? 'win' : 'lose'
    G.winner = winner
    show()
  }
  // Pull the string: my power (0..1); the bots pull theirs too.
  G.ripMe = (power) => {
    if (G.phase !== 'rip') return false
    G.tops = { me: newTop('me', spinFor(power)) }
    for (const b of BOT_IDS) {
      const r = (G.rand() + G.rand() - 1) * 0.35 * (1.1 - G.skill[b])
      G.tops[b] = newTop(b, spinFor(botPower(G.skill[b]) + r))
    }
    G.phase = 'spin'
    G.battleT = 0
    G.ripAt = G.t
    G.pop = { at: G.t, text: power >= 0.9 ? t('tpPerfect') : `${Math.round(spinFor(power))}` }
    G.line = t('tpGo')
    sfx('whoosh')
    show()
    return true
  }
  G.list = () => G.order.map((id) => G.tops[id])
  G.dashMe = () => {
    if (G.phase !== 'spin') return false
    const ok = dash(G.list(), G.tops.me, G.t)
    if (ok) {
      sfx('whoosh')
      tapR.touchObj(tops3.me)
    }
    return ok
  }
  G.tap = () => {
    if (G.phase === 'rip') return G.ripMe(powerOf(G.sweepNow()))
    if (G.phase === 'spin') return G.dashMe()
    if (G.phase === 'done') G.again()
    return false
  }
  G.again = () => {
    Object.assign(G, { ripAt: null, phase: 'rip', tops: {}, sweep0: G.t, sparks: [], fallOrder: [], pop: null, result: null, winner: null, line: '' })
    rollSkill()
    show()
    return true
  }
  G.step = (dt) => {
    G.t += dt
    G.sparks = G.sparks.filter((k) => G.t - k.at < 0.4)
    if (G.phase !== 'spin') return
    G.battleT += dt
    // Bots dash now and then, more often when they're steady.
    for (const b of BOT_IDS) {
      const p = G.tops[b]
      if (!p.out && G.rand() < dt * 0.35 * G.skill[b]) dash(G.list(), p, G.t)
    }
    const list = G.list()
    for (const p of list) p.bumped = false
    const fell = stepBattle(list, dt, G.rand)
    for (const p of list) {
      if (p.bumped) {
        G.sparks.push({ x: p.x, y: p.y, at: G.t })
        if (G.sparks.length < 3) sfx('clank')
      }
    }
    for (const id of fell) {
      G.fallOrder.push(id)
      G.pop = { at: G.t, text: t('tpOut', { name: name(id) }) }
      sfx('thud')
    }
    const live = list.filter((p) => !p.out)
    if (live.length <= 1 || G.battleT > MAX_BATTLE_S) finish()
    show()
  }
  // Any tap on the dish (or the button, Space / Enter) = pull / dash / again.
  G.pick = () => G.tap()
  G.key = (e, down) => {
    if (e.code !== 'Space' && e.code !== 'Enter') return false
    if (down && !e.repeat) G.tap()
    return true
  }

  // --- the 3D dish ---
  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra })
  // A wooden top: a lathe body in its colour, a white band, a stem, and
  // three marks round the rim so you can see it spin.
  const makeTop = (id) => {
    const g = new THREE.Group()
    const spinner = new THREE.Group()
    const s = TOP_R * PX * 1.25
    const pts = [[0, 0], [0.18, 0.08], [0.42, 0.3], [0.56, 0.5], [0.6, 0.58], [0.5, 0.7], [0.16, 0.8], [0, 0.82]].map(([x, y]) => new THREE.Vector2(x * s * 1.6, y * s * 1.6))
    const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), mat(TOP_COLORS[id], { roughness: 0.3 }))
    body.castShadow = true
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.6 * s * 1.6, 0.035, 6, 28), mat(0xffffff))
    band.rotation.x = Math.PI / 2
    band.position.y = 0.56 * s * 1.6
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.45, 10), mat(0x6b4426))
    stem.position.y = 0.82 * s * 1.6 + 0.2
    spinner.add(body, band, stem)
    for (let i = 0; i < 3; i++) {
      const mark = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.1), mat(0x1c1c22))
      const a = (i / 3) * Math.PI * 2
      mark.position.set(Math.cos(a) * 0.58 * s * 1.6, 0.58 * s * 1.6, Math.sin(a) * 0.58 * s * 1.6)
      spinner.add(mark)
    }
    g.add(spinner)
    g.spinner = spinner
    const tag = textSprite(name(id), { w: 256, h: 64, size: 34, scale: 1.6 })
    tag.position.y = 2.1
    g.add(tag)
    return g
  }
  G.build = (stage) => {
    G.stage = stage
    const R = DISH.r * PX
    // The bowl: a smooth wooden dish (a lathe of the k x d^2 curve) with a rim.
    const pts = []
    for (let i = 0; i <= 24; i++) {
      const x = (i / 24) * R
      pts.push(new THREE.Vector2(x, BOWL_K * x * x))
    }
    pts.push(new THREE.Vector2(R + 0.35, BOWL_K * R * R + 0.12), new THREE.Vector2(R + 0.45, 0))
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(pts, 64), mat(0xc89a5a, { roughness: 0.6, side: THREE.DoubleSide }))
    bowl.receiveShadow = true
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.2, 0.16, 8, 64), mat(0x8a5a32, { roughness: 0.7 }))
    rim.rotation.x = Math.PI / 2
    rim.position.y = BOWL_K * R * R + 0.06
    stage.root.add(bowl, rim)
    // An invisible lid over the dish: a tap anywhere on it counts.
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.6, R + 0.6, 1.2, 24), new THREE.MeshBasicMaterial({ visible: false }))
    pad.position.y = 0.4
    stage.pickable(pad, 'pad')
    stage.root.add(pad)
    for (const id of G.order) {
      tops3[id] = makeTop(id)
      stage.root.add(tops3[id])
    }
    // My dash ring: green when a dash is ready.
    ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.06, 6, 32), new THREE.MeshBasicMaterial({ color: 0x5bff6a, transparent: true, opacity: 0.85 }))
    ring.rotation.x = Math.PI / 2
    stage.root.add(ring)
    // Sparks: a few little flashes, reused.
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true })
    sparks = Array.from({ length: 6 }, () => {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), sparkMat)
      stage.root.add(m)
      return m
    })
    // The rip bar in front: red ends, yellow, a green middle.
    bar = new THREE.Group()
    bar.add(new THREE.Mesh(new THREE.BoxGeometry(BAR_W + 0.24, 0.36, 0.28), mat(0x1c1c22)))
    const seg = (w, x, color, grow = 1) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3 * grow, 0.3 * grow), mat(color))
      m.position.x = x
      bar.add(m)
    }
    seg(BAR_W * 0.2, -BAR_W * 0.4, 0xe0302a)
    seg(BAR_W * 0.2, BAR_W * 0.4, 0xe0302a)
    seg(BAR_W * 0.6, 0, 0xffd23f)
    seg(BAR_W * 0.2, 0, 0x5bbf4a, 1.08)
    marker = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.7, 0.4), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    bar.add(marker)
    // First person: the bar hangs up past the far side of the bowl, where
    // your hands never cover it.
    bar.position.set(0, 3.6, -R - 1.2)
    stage.root.add(bar)
    pop = textSprite('', { w: 512, h: 112, size: 64, back: null, scale: 4.2 })
    stage.root.add(pop)
    show()
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    for (const id of G.order) {
      const g = tops3[id]
      const p = G.tops[id]
      let pos
      if (!p) {
        // Waiting to be pulled: standing still at its start spot.
        const a = START_A[id]
        pos = to3(DISH.x + Math.cos(a) * DISH.r * 0.7, DISH.y + Math.sin(a) * DISH.r * 0.7)
        g.rotation.set(0, 0, 0)
      } else {
        pos = to3(p.x, p.y)
        if (p.out) {
          // Fallen over on its side.
          g.rotation.set(0, (id.length * 1.7) % 6, 1.2)
          pos.y += 0.25
        } else {
          g.spinner.rotation.y = p.ang * 6
          // Running down: it starts to wobble round.
          const tilt = p.spin < 28 ? (1 - p.spin / 28) * 0.4 : 0.02
          const w = G.t * (4 + p.spin * 0.05)
          g.rotation.set(Math.cos(w) * tilt, 0, Math.sin(w) * tilt)
        }
      }
      g.position.set(pos.x, pos.y, pos.z)
      g.children[1].visible = !p?.out
    }
    const me = G.tops.me
    ring.visible = G.phase === 'spin' && !!me && !me.out
    if (ring.visible) {
      const p = to3(me.x, me.y)
      ring.position.set(p.x, p.y + 0.06, p.z)
      ring.material.color.setHex(G.t - me.dashAt >= DASH_CD ? 0x5bff6a : 0x666a70)
    }
    sparks.forEach((m, i) => {
      const k = G.sparks[G.sparks.length - 1 - i]
      m.visible = !!k
      if (!k) return
      const a = (G.t - k.at) / 0.4
      const p = to3(k.x, k.y)
      m.position.set(p.x, p.y + 0.5 + a * 0.4, p.z)
      m.scale.setScalar(0.6 + a)
      m.rotation.y = a * 4
    })
    // First person: your hands (see the view's note up top).
    const hands = G.stage.hands
    if (hands) {
      if (!handle) {
        handle = new THREE.Group()
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.1, 8), mat(0xc0392b))
        grip.rotation.z = Math.PI / 2
        const string = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.14, 4), mat(0xf4ecd8))
        string.position.y = -0.07
        handle.add(grip, string)
      }
      hands.hold('R', handle) // kept in the hand's scene, so it's freed with it
      handle.visible = G.phase !== 'done'
      const yank = G.ripAt != null && G.t - G.ripAt < 0.35
      if (!tapR.step(G.stage, dt)) {
        if (G.phase === 'rip') hands.set('R', { x: 0.42, y: -0.5, push: 0.3 })
        else if (yank) hands.set('R', { x: 0.88, y: -0.85, push: 0 })
        else hands.rest('R')
      }
      if (G.phase === 'rip') {
        tops3.me.getWorldPosition(topAt)
        topAt.y += 0.6
        hands.aim('L', topAt, G.stage.camera, 0.9)
        hands.set('L', { push: 0.35 })
      } else hands.rest('L')
    }
    bar.visible = G.phase === 'rip'
    marker.position.x = (G.sweepNow() - 0.5) * BAR_W
    if (G.pop && G.t - G.pop.at < 1.2) {
      pop.visible = true
      pop.setText(G.pop.text, '#ffd23f')
      pop.position.set(0, 3.4 + (G.t - G.pop.at) * 0.4, 0)
    } else pop.visible = false
    const spins = G.order.map((id) => `${name(id)} ${G.tops[id] ? Math.max(0, Math.round(G.tops[id].spin)) : '-'}`).join(' · ')
    G.stage.note(`${spins}${G.line ? `  ·  ${G.line}` : ''}`)
  }
  G.dispose = () => {
    // (Everything still in the scene is freed by the stage.)
    tops3 = {}
    sparks = []
    G.stage = null
    bar = marker = ring = pop = handle = null
  }
  return G
}

// The card's line: your wins against the bots.
export function topsCard() {
  return t('mgWins', { n: loadTops().wins })
}
