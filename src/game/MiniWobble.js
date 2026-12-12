// Wobble Tower in the Minigames tab, in 3D (2026-12-11, batch 6 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp table (CampWobble.js, 2026-12-05); the rules are the same.
//
// - A wooden tower, ROWS rows of 3 sticks, each row crossways to the one
//   below. You, then bots Tippy and Teeter (standing by the table), take
//   turns.
// - Your turn: tap a stick (not in the top TOP_LOCK rows - those are
//   darker) to pick it; it slides half out, gold. Tap it again (or Space /
//   Pull!) to pull while the marker sweeps the bar in front (`sweepAt`):
//   the green middle is a clean pull, the ends shake it.
// - Each pull may topple the tower (`fallChance`): more likely the worse
//   the pull and the wobblier the tower (`towerWob`). A row left with just
//   one side stick (`rowRisk` 1) falls at once. The pulled stick goes on
//   top (a new row every 3). Whoever topples it loses.
// - No coins (coins only exist inside a zombie run): wins, games and your
//   most pulls in a game are kept on this device in WOBBLE_KEY (the camp
//   table's key, so old progress carries over); the card shows your wins.
//   Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'
import { makeTouch } from './MiniHands.js'

export const WOBBLE_KEY = 'gayz-wobble-v1'
export const BOT_IDS = ['tippy', 'teeter']
export const ROWS = 12
export const TOP_LOCK = 2 // the top rows you can't pull from
export const SWEEP_S = 1.3
const MAX_N = 99999
const BOT_THINK_S = 1.1

// The 3D sticks (units).
const LONG = 3
const TALL = 0.42
const WIDE = 0.96
const BAR_W = 6
// First person: the bar hangs over the tower's top, clear of your hands
// and the sticks (only shown while you pull, before any pop-up words).
const BAR_Y = 6.7
const BAR_Z = 0

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp01 = (v) => Math.max(0, Math.min(1, v))

// The pull marker at time tm (s): 0 -> 1 -> 0 over SWEEP_S.
export function sweepAt(tm) {
  const u = (tm / SWEEP_S) % 1
  return u < 0.5 ? u * 2 : 2 - u * 2
}

// How clean a pull at marker u is: 1 in the middle, 0 at the ends.
export function pullQuality(u) {
  return clamp01(1 - Math.abs(clamp01(u) - 0.5) * 2)
}

// A fresh tower: ROWS rows of [left, middle, right], all there.
export function newTower(rows = ROWS) {
  return Array.from({ length: rows }, () => [true, true, true])
}

// How shaky one row is (0 = solid, 1 = it can't hold anything up).
export function rowRisk(row) {
  const [l, m, r] = row
  const n = (l ? 1 : 0) + (m ? 1 : 0) + (r ? 1 : 0)
  if (n === 3) return 0
  if (n === 0) return 1
  if (n === 1) return m ? 0.3 : 1
  if (l && r) return 0.15
  return 0.4 // middle + one side: leans
}

// The whole tower's wobble (0..1): shaky rows count more the more is on
// them; `lean` = shaky pulls so far. The top row (still being built) is
// not counted.
export function towerWob(rows, lean = 0) {
  let w = lean
  const full = rows.length - 1
  for (let i = 0; i < full; i++) {
    const above = full - i
    w += rowRisk(rows[i]) * (0.05 + above * 0.012)
  }
  return clamp01(w)
}

// Can stick `slot` of row `row` be pulled?
export function canPull(rows, row, slot) {
  return row >= 0 && row < rows.length - TOP_LOCK && !!rows[row]?.[slot]
}

// The chance a pull of `quality` (0..1) topples a tower with `wob`.
export function fallChance(quality, wob) {
  const q = clamp01(quality)
  return clamp01(wob * 0.55 + (1 - q) * (1 - q) * 0.45 - 0.04)
}

// Pull stick `slot` of row `row` with `quality` -> 'fall' | 'shaky' | 'ok'
// (the tower changes: the stick goes on top; a shaky pull adds lean).
export function pullBlock(T, row, slot, quality, rand = Math.random) {
  if (!canPull(T.rows, row, slot)) return null
  T.rows[row][slot] = false
  if (rowRisk(T.rows[row]) >= 1) return 'fall'
  if (rand() < fallChance(quality, towerWob(T.rows, T.lean))) return 'fall'
  // On top: fill the top row, then start a new one.
  let top = T.rows[T.rows.length - 1]
  if (top.every(Boolean)) {
    top = [false, false, false]
    T.rows.push(top)
  }
  top[top.indexOf(false)] = true
  if (quality < 0.55) {
    T.lean += 0.03 + (0.55 - quality) * 0.08
    return 'shaky'
  }
  return 'ok'
}

// A bot's pick: the pull that leaves the tower least wobbly (a worse bot
// looks less carefully). -> [row, slot] or null.
export function botPick(T, skill, rand = Math.random) {
  let best = null
  let bestV = Infinity
  for (let r = 0; r < T.rows.length - TOP_LOCK; r++) {
    for (let k = 0; k < 3; k++) {
      if (!T.rows[r][k]) continue
      T.rows[r][k] = false
      const v = (rowRisk(T.rows[r]) >= 1 ? 9 : towerWob(T.rows, T.lean)) + rand() * 0.12 * (1.2 - skill)
      T.rows[r][k] = true
      if (v < bestV) {
        bestV = v
        best = [r, k]
      }
    }
  }
  return best
}

// How clean a bot pulls, skill 0..1.
export function botQuality(skill, rand = Math.random) {
  return clamp01(0.5 + skill * 0.45 + (rand() - 0.5) * 0.3)
}

export function loadWobble() {
  const out = { wins: 0, games: 0, best: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(WOBBLE_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.wins = n(v.wins, MAX_N)
    out.games = n(v.games, MAX_N)
    out.best = n(v.best, 999)
    // (day / paid were the camp's daily coin count; kept as they were.)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, 99)
  } catch { /* junk: start over */ }
  return out
}

function saveWobble(v) {
  try { localStorage.setItem(WOBBLE_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

const COLORS = { me: 0xff6fb5, tippy: 0x46a8e8, teeter: 0xf2c23a }
const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}

// Where stick (row, slot) sits in the tower: { x, y, z, along } (along =
// 'x' for even rows, 'z' for odd ones).
export function stickAt(row, slot) {
  const off = (slot - 1) * (WIDE + 0.04)
  const y = (row + 0.5) * TALL
  return row % 2 ? { x: off, y, z: 0, along: 'z' } : { x: 0, y, z: off, along: 'x' }
}

export function makeWobble(rand = Math.random) {
  const G = {
    id: 'wobble',
    title: t('wbtTitle'),
    help: t('mgWbtHelp'),
    // First person (2026-12-12): you stand over the tower, looking down at
    // it; your right hand pinches the stick you picked and pulls it out.
    view: { fp: { eye: [0.4, 7, 10.8], at: [0, 2.6, 0], fov: 56, turn: 0.5 } },
    lib: { WOBBLE_KEY, BOT_IDS, ROWS, TOP_LOCK, SWEEP_S, sweepAt, pullQuality, newTower, rowRisk, towerWob, canPull, fallChance, pullBlock, botPick, botQuality, stickAt, loadWobble },
    stage: null,
    t: 0,
    phase: 'pick', // pick -> pull -> (bot) -> ... -> done
    order: ['me', ...BOT_IDS],
    turn: 0,
    tower: { rows: newTower(), lean: 0 },
    skill: {},
    chosen: null, // [row, slot] being pulled
    sweep0: 0,
    botT: 0,
    myPulls: 0,
    yankAt: null, // when your hand last yanked a stick out
    fallAt: null,
    fallDir: 1,
    pop: null,
    result: null,
    loser: null,
    wins: loadWobble().wins,
    line: '',
    rand,
  }
  const rollSkill = () => {
    for (const b of BOT_IDS) G.skill[b] = 0.3 + G.rand() * 0.6
  }
  rollSkill()
  let pivot = null
  let tower = null
  let sticks = [] // { mesh, r, k }
  let geoX = null
  let geoZ = null
  let mats = null
  let marker = null
  let bar = null
  let pop = null
  let drawn = '' // the tower as last drawn
  const tapR = makeTouch('R') // your right hand reaches to a stick you tap
  const endAt = new THREE.Vector3()
  const name = (id) => (id === 'me' ? t('wbtYou') : t(`wbtBot_${id}`))
  G.sweepNow = () => sweepAt(G.t - G.sweep0)
  const say = () => {
    if (G.phase === 'pick') G.line = t('wbtYourTurn')
    else if (G.phase === 'pull') G.line = t('wbtPullNow')
    else if (G.phase === 'bot') G.line = t('wbtBotTurn', { name: name(G.order[G.turn]) })
  }
  const buttons = () => {
    if (!G.stage) return
    if (G.phase === 'done') G.stage.buttons([{ label: t('wbtAgain'), act: () => G.again(), on: true }])
    else if (G.phase === 'pull') G.stage.buttons([{ label: t('wbtPull'), act: () => G.pullMe(), on: true }])
    else G.stage.buttons([])
  }
  const show = () => {
    say()
    buttons()
  }
  const finish = (loser) => {
    G.phase = 'done'
    G.loser = loser
    G.fallAt = G.t
    G.fallDir = G.rand() < 0.5 ? -1 : 1
    sfx('crumble')
    const v = loadWobble()
    v.games = Math.min(MAX_N, v.games + 1)
    v.best = Math.max(v.best, G.myPulls)
    if (loser !== 'me') {
      v.wins = Math.min(MAX_N, v.wins + 1)
      G.line = t('mgWbtWin', { name: name(loser) })
      sfx('chime')
    } else G.line = t('wbtLose', { n: G.myPulls })
    saveWobble(v)
    G.wins = v.wins
    G.result = loser === 'me' ? 'lose' : 'win'
    buttons()
  }
  const next = () => {
    G.turn = (G.turn + 1) % G.order.length
    G.chosen = null
    if (G.order[G.turn] === 'me') G.phase = 'pick'
    else {
      G.phase = 'bot'
      G.botT = BOT_THINK_S
    }
    show()
  }
  // Pull G.chosen with `quality` for whoever's turn it is.
  const doPull = (quality) => {
    const who = G.order[G.turn]
    const [r, k] = G.chosen
    const res = pullBlock(G.tower, r, k, quality, G.rand)
    if (!res) return null
    if (who === 'me') {
      G.myPulls++
      G.yankAt = G.t // your hand pulls back for a moment
    }
    if (res === 'fall') {
      G.chosen = null
      finish(who)
      return res
    }
    G.pop = { at: G.t, text: res === 'shaky' ? t('wbtShaky') : t('wbtClean') }
    sfx(res === 'shaky' ? 'clank' : 'pop')
    next()
    return res
  }
  // My turn: pick a stick (true if it can be pulled).
  G.pickMe = (row, slot) => {
    if ((G.phase !== 'pick' && G.phase !== 'pull') || G.order[G.turn] !== 'me') return false
    if (!canPull(G.tower.rows, row, slot)) return false
    G.chosen = [row, slot]
    if (G.phase !== 'pull') G.sweep0 = G.t
    G.phase = 'pull'
    show()
    return true
  }
  G.pullMe = (quality = pullQuality(G.sweepNow())) => {
    if (G.phase !== 'pull' || !G.chosen) return null
    return doPull(quality)
  }
  G.again = () => {
    Object.assign(G, { yankAt: null, phase: 'pick', turn: 0, tower: { rows: newTower(), lean: 0 }, chosen: null, myPulls: 0, fallAt: null, pop: null, result: null, loser: null })
    rollSkill()
    show()
    return true
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase !== 'bot') return
    G.botT -= dt
    const b = G.order[G.turn]
    if (!G.chosen) G.chosen = botPick(G.tower, G.skill[b], G.rand)
    if (!G.chosen) return finish(b) // nothing left to pull (never, really)
    if (G.botT <= 0) doPull(botQuality(G.skill[b], G.rand))
  }

  // --- the 3D tower ---

  // Lay the sticks out again from G.tower (only when it changed).
  const redraw = () => {
    const key = G.tower.rows.map((row) => row.map((b) => (b ? 1 : 0)).join('')).join('|')
    if (key === drawn) return
    drawn = key
    for (const s of sticks) {
      G.stage.unpick(s.mesh)
      s.mesh.removeFromParent()
    }
    sticks = []
    const rows = G.tower.rows
    rows.forEach((row, r) => {
      for (let k = 0; k < 3; k++) {
        if (!row[k]) continue
        const p = stickAt(r, k)
        const m = shadowed(new THREE.Mesh(p.along === 'x' ? geoX : geoZ, mats.wood[(r + k) % 2]))
        m.position.set(p.x, p.y, p.z)
        G.stage.pickable(m, { r, k })
        tower.add(m)
        sticks.push({ mesh: m, r, k, p })
      }
    })
  }

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    // A little square base the tower stands on.
    const base = shadowed(new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.2, 4.2), mat(0x5a3a20)))
    base.position.y = 0.1
    g.add(base)
    pivot = new THREE.Group()
    pivot.position.y = 0.2
    tower = new THREE.Group()
    pivot.add(tower)
    g.add(pivot)
    geoX = new THREE.BoxGeometry(LONG, TALL - 0.03, WIDE)
    geoZ = new THREE.BoxGeometry(WIDE, TALL - 0.03, LONG)
    mats = {
      wood: [mat(0xe0b878), mat(0xc89a5a)],
      locked: [mat(0xa88454), mat(0x94703e)],
      gold: mat(0xffd23f, { emissive: 0x4a3a00 }),
      bot: Object.fromEntries(BOT_IDS.map((b) => [b, mat(COLORS[b], { emissive: 0x202020 })])),
    }
    // The two bots stand beside the table, blocky, in their colours.
    BOT_IDS.forEach((b, i) => {
      const x = i ? 4.2 : -4.2
      const z = -1.5
      const body = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.3, 0.6), mat(COLORS[b])))
      body.position.set(x, 1.25, z)
      const head = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.75), mat(0x7fa36a)))
      head.position.set(x, 2.3, z)
      const legs = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.6, 0.45), mat(0x3a3f55)))
      legs.position.set(x, 0.3, z)
      const tag = textSprite(name(b), { w: 256, h: 64, size: 34, scale: 1.8 })
      tag.position.set(x, 3.2, z)
      g.add(body, head, legs, tag)
    })
    // The pull bar in front: red ends, yellow, a green middle.
    bar = new THREE.Group()
    const back = new THREE.Mesh(new THREE.BoxGeometry(BAR_W + 0.24, 0.36, 0.28), mat(0x1c1c22))
    bar.add(back)
    const seg = (w, x, color) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, 0.3), new THREE.MeshStandardMaterial({ color, roughness: 0.5 }))
      m.position.x = x
      bar.add(m)
    }
    seg(BAR_W * 0.2, -BAR_W * 0.4, 0xe0302a)
    seg(BAR_W * 0.2, BAR_W * 0.4, 0xe0302a)
    seg(BAR_W * 0.6, 0, 0xffd23f)
    seg(BAR_W * 0.28, 0, 0x5bbf4a)
    bar.children[bar.children.length - 1].scale.set(1, 1.08, 1.08)
    marker = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.7, 0.4), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    bar.add(marker)
    bar.position.set(0, BAR_Y, BAR_Z)
    g.add(bar)
    pop = textSprite('', { w: 512, h: 112, size: 64, back: null, scale: 3.2 })
    g.add(pop)
    stage.root.add(g)
    drawn = ''
    redraw()
    show()
  }

  // A tap on a stick: pick it; tap the picked one again to pull it.
  G.pick = (d) => {
    if (G.phase === 'done') return G.again()
    if (!d || G.order[G.turn] !== 'me') return false
    if (G.phase === 'pull' && G.chosen && G.chosen[0] === d.r && G.chosen[1] === d.k) return G.pullMe()
    tapR.touchObj(sticks.find((s) => s.r === d.r && s.k === d.k)?.mesh)
    return G.pickMe(d.r, d.k)
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    redraw()
    const rows = G.tower.rows
    const locked = rows.length - TOP_LOCK
    const who = G.order[G.turn]
    for (const s of sticks) {
      const on = G.chosen && G.chosen[0] === s.r && G.chosen[1] === s.k && G.phase !== 'done'
      s.mesh.material = on ? (who === 'me' ? mats.gold : mats.bot[who]) : s.r >= locked ? mats.locked[(s.r + s.k) % 2] : mats.wood[(s.r + s.k) % 2]
      // The picked stick slides half out towards you.
      const out = on ? 0.6 : 0
      s.mesh.position.set(s.p.x + (s.p.along === 'x' ? out : 0), s.p.y, s.p.z + (s.p.along === 'z' ? out : 0))
    }
    // Sway: more when wobbly; tipping over its edge when it fell.
    const wob = towerWob(rows, G.tower.lean)
    if (G.fallAt != null) {
      const edge = (LONG / 2) * G.fallDir
      pivot.position.x = edge
      tower.position.x = -edge
      pivot.rotation.z = -Math.min(1.35, (G.t - G.fallAt) ** 2 * 2.4) * G.fallDir
    } else {
      pivot.position.x = 0
      tower.position.x = 0
      pivot.rotation.z = Math.sin(G.t * (2 + wob * 5)) * wob * 0.05
      pivot.rotation.x = Math.sin(G.t * (1.6 + wob * 4) + 1) * wob * 0.03
    }
    bar.visible = G.phase === 'pull'
    // First person: your right hand pinches the picked stick's end (the
    // end sticking out to you) and yanks back on a pull; your left hand
    // waits, raised a little, while you pull. On the bots' turns, and once
    // it's fallen, your hands rest.
    const hands = G.stage.hands
    if (hands && !tapR.step(G.stage, dt)) {
      const pick = G.phase === 'pull' && who === 'me' && G.chosen ? sticks.find((s) => s.r === G.chosen[0] && s.k === G.chosen[1]) : null
      if (pick) {
        endAt.set(pick.p.along === 'x' ? LONG / 2 : 0, 0, pick.p.along === 'z' ? LONG / 2 : 0)
        pick.mesh.localToWorld(endAt)
        hands.aim('R', endAt, G.stage.camera, 0.95)
        hands.set('R', { push: 0.6 })
      } else if (G.yankAt != null && G.t - G.yankAt < 0.35 && G.fallAt == null) {
        hands.set('R', { y: Math.max(-0.95, hands.arms.R.want.y - dt * 1.2), push: 0 })
      } else hands.rest('R')
    }
    if (hands) {
      if (G.phase === 'pull' && who === 'me') hands.set('L', { x: -0.7, y: -0.66, push: 0.2 })
      else hands.rest('L')
    }
    marker.position.x = (G.sweepNow() - 0.5) * BAR_W
    if (G.pop && G.t - G.pop.at < 1.4) {
      const a = G.t - G.pop.at
      pop.visible = true
      pop.setText(G.pop.text, '#ffd23f')
      pop.position.set(0, rows.length * TALL + 1.2 + a * 0.5, 0)
    } else pop.visible = false
    const turns = G.order.map((id, i) => (i === G.turn && G.phase !== 'done' ? `▶ ${name(id)}` : name(id))).join(' · ')
    G.stage.note(`${turns}  ·  ${t('mgWbtWob', { n: Math.round(wob * 100) })}  ·  ${G.line}`)
  }

  G.key = (e, down) => {
    if (e.code !== 'Space' && e.code !== 'Enter') return false
    if (down && !e.repeat) {
      if (G.phase === 'pull') G.pullMe()
      else if (G.phase === 'done') G.again()
    }
    return true
  }

  G.dispose = () => {
    // (Stick geometries are shared: free them once here; the stage frees the rest.)
    for (const s of sticks) s.mesh.removeFromParent()
    geoX?.dispose()
    geoZ?.dispose()
    if (mats) for (const m of [...mats.wood, ...mats.locked, mats.gold, ...Object.values(mats.bot)]) m.dispose()
    sticks = []
    G.stage = null
    pivot = tower = marker = bar = pop = mats = geoX = geoZ = null
  }
  return G
}

// The card's line: your wins against the bots.
export function wobbleCard() {
  return t('mgWins', { n: loadWobble().wins })
}
