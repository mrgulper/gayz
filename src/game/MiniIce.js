// Ice Runner in the Minigames tab (2026-12-12, owner's ask with batch 10 of
// the Minigames move: "add an ice runner game in the minigames"). Owner's
// answers: all three ideas (Run, Race, Rink) in one game, you play as your
// own character, events every ~30 seconds (a zombie may chase you...),
// in the Arcade group.
//
// Modes (bar buttons Run / Race / Rink, then Start):
// - Run: you run on a frozen river by yourself, faster and faster (RUN_*).
//   Three lanes: left / right (A / D, arrows, a swipe or the stick) slides
//   you over, jump (W / up / Space / Use / a tap or swipe up) clears cracks
//   and rocks. Snowmen can't be jumped. Grab snowflakes. Score = metres +
//   escape bonuses. Crash = over.
// - Race: a long slippery ice track (RACE_LEN). Steer with WASD / the
//   stick - ice keeps you sliding. Use / Space = a push (PUSH, every
//   PUSH_CD s). Snow piles slow you, snowflakes give a boost. Beat the
//   zombie racer to the finish. Best = your fastest time.
// - Rink: a round rink for RINK_S seconds. Skate round picking up
//   snowflakes while zombies skate after you; a bump knocks you away and
//   costs HIT_LOSE flakes. Best = most flakes.
// Events (all modes): the first at EVENT_FIRST s, then every EVENT_S s,
// each EVENT_LEN s: Zombie chase! (Run: it closes in, grab snowflakes to
// push it back, escape = ESCAPE_BONUS; Race: caught = frozen FROZEN_S s;
// Rink: an extra fast zombie), Blizzard! (thick fog and snow), Snowflake
// shower! (lots of flakes), and Slippery ice! (Race / Rink: even less grip)
// or Speed rush! (Run: RUSH x faster).
// No coins (coins only exist inside a zombie run). Kept on this device in
// ICE_KEY ({ run, race (tenths of a second), rink, wins, played }),
// untrusted when read, written once per round. Every number is a guess.
// First person (2026-12-12, first person batch 11): you see through your
// own eyes. Run: you look down the river, your arms pump as you run and go
// up on a jump. Race / Rink: drag to look all the way round (MiniStage
// fp.free) and WASD / the stick skate the way you look; your arms sway as
// you skate and thrust forward on a push. Floating words stay in front of
// you. (In Run the chasing zombie is behind you: the gap on the note line
// is your warning.)
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'
import { makeWalker, makeWalkControls } from './MiniWalker.js'
import { REST } from './MiniHands.js'
import { DEFAULT_SKIN_DATA_URL } from './MenuAvatar3D.js'

export const ICE_KEY = 'gayz-icerunner-v1'
export const MODES = ['run', 'race', 'rink']
export const EVENT_FIRST = 15
export const EVENT_S = 30
export const EVENT_LEN = 10
export const COUNT_S = 3 // the 3, 2, 1 before a round
// Run
export const LANES = [-2.6, 0, 2.6]
export const RUN_SPEED = 9
export const RUN_UP = 0.25 // faster each second
export const RUN_MAX = 22
export const RUSH = 1.35
export const JUMP_V = 9.5
export const GRAVITY = 26
export const ESCAPE_BONUS = 50
export const CHASE_GAP = 9 // how far behind the chasing zombie starts
export const CHASE_CLOSE = 1.1 // it gains this much a second
export const FLAKE_PUSH = 3 // a snowflake pushes it back this far
// Race / Rink skating
export const RACE_LEN = 300
export const TRACK_W = 6.5 // half the track's width
export const RACER_SPEED = 11
export const SKATE_MAX = 12
export const ACCEL = 16
export const DRAG = 0.55 // speed lost a second (a share)
export const SLIP_DRAG = 0.15
export const SLIP_ACCEL = 0.55
export const PUSH = 6
export const PUSH_CD = 1.5
export const BOOST = 5
export const FROZEN_S = 1.2
export const RACE_GIVEUP = 120
export const RINK_R = 15
export const RINK_S = 60
export const RINK_FLAKES = 3
export const ZED_SPEED = 6.5
export const HIT_LOSE = 2
const MAX_N = 99999
const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const ZOMBIE_SKIN = '/images/npc/zombie.png'
const EYE = 1.75 // your eyes, over your feet (you're 2 tall)

export function loadIce() {
  const out = { run: 0, race: 0, rink: 0, wins: 0, played: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(ICE_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.run = n(v.run, MAX_N)
    out.race = n(v.race, MAX_N)
    out.rink = n(v.rink, 999)
    out.wins = n(v.wins, MAX_N)
    out.played = n(v.played, MAX_N)
  } catch { /* junk: start over */ }
  return out
}

function saveIce(v) {
  try { localStorage.setItem(ICE_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// How many events are due `t` seconds into a round.
export function eventsDue(t) {
  return t < EVENT_FIRST ? 0 : 1 + Math.floor((t - EVENT_FIRST) / EVENT_S)
}

// The events a mode can have.
export function eventsFor(mode) {
  return ['chase', 'blizzard', 'shower', mode === 'run' ? 'rush' : 'slippery']
}

// The next event: never the same one twice in a row.
export function pickEvent(mode, last, rand = Math.random) {
  const list = eventsFor(mode).filter((e) => e !== last)
  return list[Math.floor(rand() * list.length) % list.length]
}

// Run: does `kind` hit you `y` up in the air (feet)? Cracks need a jump,
// rocks a higher one, snowmen can't be jumped.
export function hitsAt(kind, y) {
  if (kind === 'crack') return y < 0.35
  if (kind === 'rock') return y < 0.9
  return true
}

export function runSpeed(t, rush = false) {
  return Math.min(RUN_MAX, RUN_SPEED + RUN_UP * t) * (rush ? RUSH : 1)
}

// One skating step: v ({ x, z }) towards `dir` ([x, z], length 0-1) on ice.
export function skate(v, dir, dt, slip = false, max = SKATE_MAX) {
  const a = ACCEL * (slip ? SLIP_ACCEL : 1)
  v.x += dir[0] * a * dt
  v.z += dir[1] * a * dt
  const k = Math.exp(-(slip ? SLIP_DRAG : DRAG) * dt)
  v.x *= k
  v.z *= k
  const sp = Math.hypot(v.x, v.z)
  if (sp > max) {
    v.x *= max / sp
    v.z *= max / sp
  }
  return v
}

// ---------------------------------------------------------------- the 3D game

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o })

// A canvas picture of ice: pale blue with white scratches.
function iceTexture(rep) {
  const cv = document.createElement('canvas')
  cv.width = cv.height = 256
  const ctx = cv.getContext('2d')
  ctx.fillStyle = '#cfe9f7'
  ctx.fillRect(0, 0, 256, 256)
  let s = 7
  const r = () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.3 + r() * 0.5})`
    ctx.lineWidth = 1 + r() * 2
    ctx.beginPath()
    const x = r() * 256
    const y = r() * 256
    ctx.moveTo(x, y)
    ctx.lineTo(x + (r() - 0.5) * 120, y + (r() - 0.5) * 40)
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(rep[0], rep[1])
  return tex
}

export function makeIce({ skinUrl = null, rand = Math.random } = {}) {
  const G = {
    id: 'ice', title: t('mgIrTitle'), help: t('mgIrHelpRun'), view: { noTable: true, shadow: 20, fp: { eye: [0, EYE, 0], at: [0, EYE - 1.7, -10], fov: 74, free: true } }, stage: null,
    mode: 'run', phase: 'ready', t: 0, count: 0, ev: null, evDone: 0, lastEv: null, line: '', pop: null, best: loadIce(),
    // Run
    lane: 1, vy: 0, y: 0, dist: 0, bonus: 0, flakes: 0, spawnZ: 0, gap: 0,
    // Race / Rink
    v: { x: 0, z: 0 }, pushCd: 0, frozen: 0, boost: 0, zedDone: 0, invuln: 0,
  }
  G.lib = { ICE_KEY, MODES, EVENT_FIRST, EVENT_S, EVENT_LEN, COUNT_S, LANES, RUN_SPEED, RUN_MAX, JUMP_V, ESCAPE_BONUS, CHASE_GAP, CHASE_CLOSE, FLAKE_PUSH, RACE_LEN, RINK_R, RINK_S, HIT_LOSE, FROZEN_S, eventsDue, eventsFor, pickEvent, hitsAt, runSpeed, skate, loadIce }
  let me = null
  let C = null
  const zeds = [] // [racer / chaser, rink zombies...] walkers
  const worlds = {}
  const pools = { crack: [], rock: [], snowman: [], flake: [], tree: [], pile: [] }
  let ground = null
  let banks = null
  let sun = null
  let snow = null
  let banner = null
  let stickLane = 0 // the stick's last lane push (Run)
  // The way the stick / WASD mean: the camera's "behind" angle (first
  // person: the way you look, turned round).
  const camYaw = () => (G.stage?.fp ? G.stage.lookYaw() + Math.PI : G.stage?.yaw || 0)

  // ---- pools: made once, put to use / put away (never added or removed)
  const take = (kind) => {
    const it = pools[kind].find((o) => !o.on)
    if (!it) return null
    it.on = true
    it.mesh.visible = true
    return it
  }
  const putAway = (it) => {
    it.on = false
    it.mesh.visible = false
  }
  const clearPools = () => {
    for (const k of Object.keys(pools)) for (const it of pools[k]) putAway(it)
  }

  // ---- rounds
  const show = () => {
    if (!G.stage) return
    const list = MODES.map((m) => ({ label: t(`mgIrMode_${m}`), act: () => G.setMode(m), on: G.mode === m }))
    list.push({ label: G.phase === 'over' ? t('mgIrAgain') : t('mgIrStart'), act: () => G.start() })
    G.stage.buttons(list)
    G.stage.setHelp(t(G.mode === 'run' ? 'mgIrHelpRun' : G.mode === 'race' ? 'mgIrHelpRace' : 'mgIrHelpRink'))
  }
  G.setMode = (m) => {
    if (!MODES.includes(m)) return false
    G.mode = m
    reset()
    show()
    return true
  }
  // Put everything back at the start line of this mode.
  const reset = () => {
    G.phase = 'ready'
    G.t = 0
    G.count = 0
    G.ev = null
    G.evDone = 0
    G.lastEv = null
    G.line = ''
    G.pop = null
    G.lane = 1
    G.vy = G.y = 0
    G.dist = G.bonus = G.flakes = 0
    G.v.x = G.v.z = 0
    G.pushCd = G.frozen = G.boost = G.invuln = 0
    G.zedDone = 0
    stickLane = 0
    if (!G.stage) return
    clearPools()
    for (const z of zeds) z.group.visible = false
    for (const m of MODES) worlds[m].visible = m === G.mode
    setFog(false)
    snow.visible = false
    if (G.mode === 'run') {
      me.pos.set(LANES[1], 0, 0)
      me.face = Math.PI
      G.spawnZ = -32
      spawnTrees(0)
    } else if (G.mode === 'race') {
      me.pos.set(-2.5, 0, 2)
      me.face = Math.PI
      placeRace()
      const z = zeds[0]
      z.group.visible = true
      z.pos.set(3.8, 0, 2)
      z.face = Math.PI
      z.halt()
    } else {
      me.pos.set(0, 0, 0)
      me.face = Math.PI
      // Two rink zombies start at the far ends (zeds[1] is only the event's chaser).
      for (const [i, zz] of [[2, -1], [3, 1]]) {
        const z = zeds[i]
        z.group.visible = true
        z.pos.set(0, 0, zz * (RINK_R - 3))
        z.v = { x: 0, z: 0 }
        z.halt()
      }
      for (let i = 0; i < RINK_FLAKES; i++) rinkFlake()
    }
    me.halt()
    G.stage.yaw = 0
    G.stage.resetLook?.()
  }
  G.start = () => {
    reset()
    G.phase = 'count'
    G.count = COUNT_S
    G.best = loadIce()
    show()
    return true
  }
  const over = (why) => {
    if (G.phase !== 'go') return
    G.phase = 'over'
    const v = loadIce()
    v.played = Math.min(MAX_N, v.played + 1)
    let best = false
    if (G.mode === 'run') {
      const sc = G.score()
      best = sc > v.run
      v.run = Math.max(v.run, sc)
      G.line = t(why === 'caught' ? 'mgIrCaught' : 'mgIrCrash', { n: sc })
    } else if (G.mode === 'race') {
      const tenths = Math.round(G.t * 10)
      const won = why === 'finish' && !G.zedDone
      if (won) v.wins = Math.min(MAX_N, v.wins + 1)
      if (why === 'finish') {
        best = !v.race || tenths < v.race
        if (best) v.race = tenths
      }
      G.line = why === 'finish' ? t(won ? 'mgIrRaceWin' : 'mgIrRaceLose', { s: (tenths / 10).toFixed(1) }) : t('mgIrGiveUp')
      if (won) me.cheer()
    } else {
      best = G.flakes > v.rink
      v.rink = Math.max(v.rink, Math.min(999, G.flakes))
      G.line = t('mgIrRinkDone', { n: G.flakes })
    }
    if (best) G.line += ` ${t('mgIrBest')}`
    saveIce(v)
    G.best = v
    sfx(best || why === 'finish' ? 'chime' : 'thud')
    endEvent()
    show()
  }
  G.score = () => Math.floor(G.dist) + G.bonus
  G.event = (id) => {
    if (G.phase !== 'go') return false
    endEvent()
    startEvent(id)
    return true
  }

  // ---- events
  const setFog = (thick) => {
    const f = G.stage?.scene.fog
    if (!f) return
    f.near = thick ? 4 : 60
    f.far = thick ? 28 : 160
  }
  // (want: a given event, for tests: G.event('chase').)
  const startEvent = (want = null) => {
    const id = eventsFor(G.mode).includes(want) ? want : pickEvent(G.mode, G.lastEv, rand)
    G.lastEv = id
    G.ev = { id, t: 0, gap: CHASE_GAP, caught: false }
    G.pop = { text: t(`mgIrEv_${id}`), at: G.t, gold: true }
    sfx('warn')
    if (id === 'blizzard') {
      setFog(true)
      snow.visible = true
    } else if (id === 'chase') {
      const z = zeds[1]
      z.group.visible = true
      z.halt()
      if (G.mode === 'run') z.pos.set(me.pos.x, 0, me.pos.z + CHASE_GAP)
      else if (G.mode === 'race') z.pos.set(me.pos.x, 0, me.pos.z + 10)
      else {
        const a = Math.atan2(me.pos.x, me.pos.z) + Math.PI
        z.pos.set(Math.sin(a) * (RINK_R - 2), 0, Math.cos(a) * (RINK_R - 2))
        z.v = { x: 0, z: 0 }
      }
    } else if (id === 'shower') {
      if (G.mode === 'race') for (let i = 1; i <= 5; i++) raceFlake(me.pos.z - 12 - i * 9)
      if (G.mode === 'rink') for (let i = 0; i < 6; i++) rinkFlake(true)
    }
  }
  function endEvent() {
    const e = G.ev
    if (!e) return
    G.ev = null
    setFog(false)
    if (snow) snow.visible = false
    if (e.id === 'chase') {
      const z = zeds[1]
      if (z) z.group.visible = false
    }
    if (e.id === 'shower' && G.mode === 'rink') for (const it of pools.flake) if (it.on && it.extra) putAway(it)
  }

  // ---- Run
  const flakeAt = (x, y, z) => {
    const it = take('flake')
    if (!it) return
    it.x = x
    it.y = y
    it.z = z
    it.extra = false
    it.mesh.position.set(x, y, z)
  }
  const spawnRow = (z) => {
    const free = Math.floor(rand() * 3)
    const shower = G.ev?.id === 'shower'
    for (let l = 0; l < 3; l++) {
      if (l === free) continue
      if (rand() > 0.55) {
        if (shower) flakeAt(LANES[l], 1, z)
        continue
      }
      const r = rand()
      const kind = r < 0.4 ? 'crack' : r < 0.7 ? 'rock' : 'snowman'
      const it = take(kind)
      if (!it) continue
      it.lane = l
      it.z = z
      it.mesh.position.set(LANES[l], 0, z)
      if (shower && kind !== 'snowman') flakeAt(LANES[l], 2.6, z)
    }
    if (shower || rand() < 0.5) for (let k = 0; k < 3; k++) flakeAt(LANES[free], 1, z + 2 - k * 2)
  }
  const spawnTrees = (z0) => {
    let i = 0
    for (const it of pools.tree) {
      it.on = true
      it.mesh.visible = true
      const side = i % 2 ? 1 : -1
      it.mesh.position.set(side * (9 + (i * 7) % 5), 0.7, z0 + 8 - Math.floor(i / 2) * 9)
      i++
    }
  }
  G.laneTo = (d) => {
    if (G.mode !== 'run' || G.phase !== 'go') return false
    const l = Math.max(0, Math.min(2, G.lane + d))
    if (l === G.lane) return false
    G.lane = l
    sfx('whoosh')
    return true
  }
  G.jump = () => {
    if (G.mode !== 'run' || G.phase !== 'go' || G.y > 0.01) return false
    G.vy = JUMP_V
    return true
  }
  const stepRun = (dt) => {
    const sp = runSpeed(G.t, G.ev?.id === 'rush')
    me.vx = 0
    me.vz = -sp
    me.update(dt, 0, -sp)
    // Slide over to the lane (ice: a quick glide, not a jump across).
    me.pos.x += (LANES[G.lane] - me.pos.x) * (1 - Math.exp(-dt * 12))
    G.vy -= GRAVITY * dt
    G.y = Math.max(0, G.y + G.vy * dt)
    if (G.y === 0) G.vy = 0
    me.pos.y = G.y
    G.dist = -me.pos.z
    // New rows ahead, old things behind put away.
    while (G.spawnZ > me.pos.z - 70) {
      spawnRow(G.spawnZ)
      G.spawnZ -= Math.max(9, 17 - sp * 0.3)
    }
    for (const k of ['crack', 'rock', 'snowman', 'flake']) {
      for (const it of pools[k]) {
        if (!it.on) continue
        if (it.mesh.position.z > me.pos.z + 8) {
          putAway(it)
          continue
        }
        const dz = Math.abs(it.mesh.position.z - me.pos.z)
        const dx = Math.abs(it.mesh.position.x - me.pos.x)
        if (k === 'flake') {
          it.mesh.rotation.y += dt * 3
          if (dz < 0.9 && dx < 1.1 && Math.abs(G.y + 1 - it.y) < 1.3) {
            putAway(it)
            G.flakes += 1
            if (G.ev?.id === 'chase') G.ev.gap += FLAKE_PUSH
            sfx('pop')
          }
        } else if (dz < 0.7 && dx < 1.1 && hitsAt(k, G.y)) {
          sfx('thud')
          over('crash')
          return
        }
      }
    }
    for (const it of pools.tree) if (it.mesh.position.z > me.pos.z + 12) it.mesh.position.z -= Math.ceil(pools.tree.length / 2) * 9
    // The ice and banks follow you in steps the ice picture repeats at.
    const snap = Math.round(me.pos.z / 8) * 8
    ground.position.z = snap - 40
    banks.position.z = snap - 40
    // A chasing zombie closes in.
    const e = G.ev
    if (e?.id === 'chase' && !e.caught) {
      e.gap = Math.min(CHASE_GAP + 6, e.gap - CHASE_CLOSE * dt)
      const z = zeds[1]
      z.vx = 0
      z.vz = -sp
      z.update(dt, 0, -sp)
      z.pos.set(z.pos.x + (me.pos.x - z.pos.x) * Math.min(1, dt * 4), 0, me.pos.z + Math.max(0, e.gap))
      if (e.gap <= 0.8) {
        e.caught = true
        over('caught')
      }
    }
  }

  // ---- Race
  const raceFlake = (z) => {
    const it = take('flake')
    if (!it) return
    it.x = -5 + rand() * 7
    it.y = 1
    it.extra = false
    it.mesh.position.set(it.x, 1, z)
  }
  const placeRace = () => {
    let i = 0
    for (const it of pools.pile) {
      it.on = true
      it.mesh.visible = true
      // Piles keep out of the zombie racer's lane (x near +3.8).
      it.mesh.position.set(-5.5 + rand() * 7.5, 0, -22 - i * ((RACE_LEN - 40) / pools.pile.length) - rand() * 6)
      i++
    }
    for (let k = 0; k < 10; k++) raceFlake(-30 - k * 26)
  }
  const pushDir = () => {
    const d = C.dir(camYaw())
    if (Math.hypot(d[0], d[1]) > 0.1) return d
    const sp = Math.hypot(G.v.x, G.v.z)
    return sp > 0.5 ? [G.v.x / sp, G.v.z / sp] : G.mode === 'race' ? [0, -1] : [Math.sin(me.face), Math.cos(me.face)]
  }
  G.push = () => {
    if (G.mode === 'run' || G.phase !== 'go' || G.pushCd > 0 || G.frozen > 0) return false
    const d = pushDir()
    G.v.x += d[0] * PUSH
    G.v.z += d[1] * PUSH
    G.pushCd = PUSH_CD
    sfx('whoosh')
    return true
  }
  const slip = () => G.ev?.id === 'slippery'
  const skateMe = (dt) => {
    const dir = G.frozen > 0 ? [0, 0] : C.dir(camYaw())
    skate(G.v, dir, dt, slip(), SKATE_MAX + (G.boost > 0 ? BOOST : 0) + (G.pushCd > PUSH_CD - 0.5 ? PUSH : 0))
    if (G.frozen > 0) {
      G.v.x = G.v.z = 0
      G.frozen = Math.max(0, G.frozen - dt)
    }
    me.vx = G.v.x
    me.vz = G.v.z
    me.update(dt, G.v.x, G.v.z)
    // First person: you face where you look (a push with no stick goes there).
    if (G.stage.fp) me.face = G.stage.lookYaw()
  }
  const stepRace = (dt) => {
    skateMe(dt)
    // Walls bounce you back a little.
    if (Math.abs(me.pos.x) > TRACK_W - 0.5) {
      me.pos.x = Math.sign(me.pos.x) * (TRACK_W - 0.5)
      G.v.x *= -0.4
    }
    if (me.pos.z > 4) {
      me.pos.z = 4
      G.v.z = Math.min(0, G.v.z)
    }
    for (const it of pools.pile) {
      const dx = me.pos.x - it.mesh.position.x
      const dz = me.pos.z - it.mesh.position.z
      const d = Math.hypot(dx, dz)
      if (d < 1.4 && d > 0.001) {
        me.pos.x = it.mesh.position.x + (dx / d) * 1.4
        me.pos.z = it.mesh.position.z + (dz / d) * 1.4
        if (!it.hit) {
          G.v.x *= 0.35
          G.v.z *= 0.35
          sfx('thud')
        }
        it.hit = true
      } else it.hit = false
    }
    for (const it of pools.flake) {
      if (!it.on) continue
      it.mesh.rotation.y += dt * 3
      if (Math.hypot(me.pos.x - it.mesh.position.x, me.pos.z - it.mesh.position.z) < 1.2) {
        putAway(it)
        G.flakes += 1
        G.boost = 1.2
        G.v.z -= BOOST
        G.pop = { text: t('mgIrBoost'), at: G.t }
        sfx('pop')
      }
    }
    // The zombie racer: steady, with a little sway.
    const z = zeds[0]
    if (z.pos.z > -RACE_LEN - 6) {
      const sp = RACER_SPEED * (1 + 0.08 * Math.sin(G.t * 0.7))
      const wx = (3.8 + Math.sin(G.t * 0.9) * 0.6 - z.pos.x) * 2
      z.vx = wx
      z.vz = -sp
      z.update(dt, wx, -sp)
      if (!G.zedDone && z.pos.z <= -RACE_LEN) {
        G.zedDone = G.t
        G.pop = { text: t('mgIrZedFirst'), at: G.t }
      }
    } else z.update(dt)
    // A chasing zombie: caught = frozen for a moment.
    const e = G.ev
    if (e?.id === 'chase' && !e.caught) {
      const c = zeds[1]
      const dx = me.pos.x - c.pos.x
      const dz = me.pos.z - c.pos.z
      const d = Math.hypot(dx, dz) || 1
      const sp = Math.max(9, Math.hypot(G.v.x, G.v.z) + 2)
      c.vx = (dx / d) * sp
      c.vz = (dz / d) * sp
      c.update(dt, c.vx, c.vz)
      if (d < 1.1) {
        e.caught = true
        G.frozen = FROZEN_S
        G.pop = { text: t('mgIrFrozen'), at: G.t }
        sfx('thud')
        c.group.visible = false
      }
    }
    G.dist = Math.max(0, -me.pos.z)
    if (me.pos.z <= -RACE_LEN) over('finish')
    else if (G.t > RACE_GIVEUP) over('giveup')
  }

  // ---- Rink
  function rinkFlake(extra = false) {
    const it = take('flake')
    if (!it) return
    const a = rand() * Math.PI * 2
    const r = 2 + rand() * (RINK_R - 4)
    it.extra = extra
    it.y = 1
    it.mesh.position.set(Math.sin(a) * r, 1, Math.cos(a) * r)
  }
  const inRink = (p, v) => {
    const r = Math.hypot(p.x, p.z)
    if (r <= RINK_R - 0.6) return
    const nx = p.x / r
    const nz = p.z / r
    p.x = nx * (RINK_R - 0.6)
    p.z = nz * (RINK_R - 0.6)
    const out = v.x * nx + v.z * nz
    if (out > 0) {
      v.x -= nx * out * 1.5
      v.z -= nz * out * 1.5
    }
  }
  const stepRink = (dt) => {
    skateMe(dt)
    inRink(me.pos, G.v)
    G.invuln = Math.max(0, G.invuln - dt)
    for (const it of pools.flake) {
      if (!it.on) continue
      it.mesh.rotation.y += dt * 3
      if (Math.hypot(me.pos.x - it.mesh.position.x, me.pos.z - it.mesh.position.z) < 1.2) {
        const extra = it.extra
        putAway(it)
        G.flakes += 1
        sfx('pop')
        if (!extra) rinkFlake()
      }
    }
    // Zombies skate after you (slippery too); a bump knocks you away.
    for (let i = 1; i < zeds.length; i++) {
      const z = zeds[i]
      if (!z.group.visible || (i === 1 && !(G.ev?.id === 'chase'))) continue
      const fast = i === 1
      const dx = me.pos.x - z.pos.x
      const dz = me.pos.z - z.pos.z
      const d = Math.hypot(dx, dz) || 1
      z.v = z.v || { x: 0, z: 0 }
      skate(z.v, [dx / d * 0.5, dz / d * 0.5], dt, slip(), fast ? 9 : ZED_SPEED)
      z.vx = z.v.x
      z.vz = z.v.z
      z.update(dt, z.v.x, z.v.z)
      inRink(z.pos, z.v)
      if (d < 1.0 && G.invuln <= 0) {
        G.v.x = (dx / d) * 13
        G.v.z = (dz / d) * 13
        z.v.x = z.v.z = 0
        G.invuln = 1.2
        const lost = Math.min(G.flakes, HIT_LOSE)
        G.flakes -= lost
        G.pop = { text: lost ? t('mgIrOuch', { n: lost }) : t('mgIrBump'), at: G.t }
        sfx('thud')
      }
    }
    if (G.t >= RINK_S) over('time')
  }

  // ---- every frame
  G.step = (dt) => {
    if (!G.stage) return
    if (G.phase === 'count') {
      const before = Math.ceil(G.count)
      G.count -= dt
      if (Math.ceil(G.count) !== before && G.count > 0) sfx('pop')
      if (G.count <= 0) {
        G.phase = 'go'
        G.pop = { text: t('mgIrGo'), at: 0, gold: true }
        sfx('chime')
      }
      me.update(dt)
      for (const z of zeds) if (z.group.visible) z.update(dt)
      return
    }
    if (G.phase !== 'go') {
      me.update(dt)
      for (const z of zeds) if (z.group.visible) z.update(dt)
      return
    }
    G.t += dt
    G.pushCd = Math.max(0, G.pushCd - dt)
    G.boost = Math.max(0, G.boost - dt)
    if (G.ev) {
      G.ev.t += dt
      if (G.ev.t >= EVENT_LEN) {
        const e = G.ev
        endEvent()
        if (e.id === 'chase' && G.mode === 'run' && !e.caught && G.phase === 'go') {
          G.bonus += ESCAPE_BONUS
          G.pop = { text: t('mgIrEscaped', { n: ESCAPE_BONUS }), at: G.t, gold: true }
          sfx('chime')
        }
      }
    } else if (eventsDue(G.t) > G.evDone) {
      G.evDone = eventsDue(G.t)
      startEvent()
    }
    // The stick in Run: push it left / right for a lane, up for a jump.
    if (G.mode === 'run') {
      const d = C.dir(0)
      const side = d[0] > 0.6 ? 1 : d[0] < -0.6 ? -1 : 0
      if (side && side !== stickLane) G.laneTo(side)
      stickLane = Math.abs(d[0]) < 0.3 ? 0 : side || stickLane
      stepRun(dt)
    } else if (G.mode === 'race') stepRace(dt)
    else stepRink(dt)
  }

  // ---- input
  const swipes = new Map()
  G.steer = (x, y, phase, id) => {
    if (G.mode !== 'run' || G.phase !== 'go') return false
    if (phase === 'down') {
      swipes.set(id, { x, y })
      return true
    }
    if (phase === 'up') {
      const s = swipes.get(id)
      swipes.delete(id)
      if (!s) return false
      const dx = x - s.x
      const dy = y - s.y
      if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy)) G.laneTo(dx > 0 ? 1 : -1)
      else G.jump()
    }
    if (phase === 'cancel') swipes.delete(id)
    return false
  }
  const onUse = () => {
    if (G.phase === 'ready' || G.phase === 'over') G.start()
    else if (G.mode === 'run') G.jump()
    else G.push()
  }
  G.key = (e, down) => {
    if (e.code === 'Enter') {
      if (down && !e.repeat && (G.phase === 'ready' || G.phase === 'over')) G.start()
      return true
    }
    if (G.mode === 'run') {
      const L = { KeyA: -1, ArrowLeft: -1, KeyD: 1, ArrowRight: 1 }
      if (L[e.code]) {
        if (down && !e.repeat) G.laneTo(L[e.code])
        return true
      }
      if (e.code === 'KeyW' || e.code === 'ArrowUp') {
        if (down && !e.repeat) G.jump()
        return true
      }
      if (e.code === 'KeyS' || e.code === 'ArrowDown') return true
    }
    return C ? C.key(e, down) : false
  }
  // (Run: look a little ahead of you, so more of the river shows.)
  G.focus = () => (me ? { x: me.pos.x, y: 1.3, z: me.pos.z - (G.mode === 'run' ? 5 : 0) } : { x: 0, y: 1.3, z: 0 })

  // ---- the 3D world
  G.build = (stage) => {
    G.stage = stage
    const root = stage.root
    stage.scene.fog = new THREE.Fog(0xe4f1fa, 60, 160)
    sun = stage.scene.children.find((o) => o.isDirectionalLight) || null
    if (sun) stage.scene.add(sun.target)
    const sky = new THREE.Mesh(new THREE.SphereGeometry(170, 24, 12), new THREE.MeshBasicMaterial({ color: 0xbcdcf2, side: THREE.BackSide, fog: false }))
    root.add(sky)
    worlds.sky = sky
    // Run: a long frozen river with snow banks, following you.
    const run = new THREE.Group()
    ground = new THREE.Mesh(new THREE.PlaneGeometry(9, 112), mat(0xffffff, { map: iceTexture([1.5, 14]), roughness: 0.15, metalness: 0.1 }))
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    banks = new THREE.Group()
    const snowMat = mat(0xf6fbff, { roughness: 0.9 })
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(30, 0.8, 112), snowMat)
      b.position.set(sx * 19.5, 0.3, 0)
      b.receiveShadow = true
      banks.add(b)
    }
    run.add(ground, banks)
    root.add(run)
    worlds.run = run
    // Race: a straight ice track with banks, start and finish lines.
    const race = new THREE.Group()
    const len = RACE_LEN + 60
    const track = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_W * 2, len), mat(0xffffff, { map: iceTexture([2, len / 8]), roughness: 0.15, metalness: 0.1 }))
    track.rotation.x = -Math.PI / 2
    track.position.z = -len / 2 + 20
    track.receiveShadow = true
    race.add(track)
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(30, 1.1, len), snowMat)
      b.position.set(sx * (TRACK_W + 15), 0.45, -len / 2 + 20)
      b.receiveShadow = true
      race.add(b)
    }
    const line = (z, color) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(TRACK_W * 2, 0.03, 0.8), mat(color))
      m.position.set(0, 0.02, z)
      race.add(m)
      return m
    }
    line(0, 0x3a7bd5)
    line(-RACE_LEN, 0xffffff)
    // Checks on the finish line and a banner over it.
    for (let i = 0; i < 13; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(1, 0.04, 0.4), mat(0x1a1a1a))
      c.position.set(-TRACK_W + 0.5 + i, 0.03, -RACE_LEN + (i % 2 ? 0.2 : -0.2))
      race.add(c)
    }
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5, 0.4), mat(0x8a5a2a))
      p.position.set(sx * (TRACK_W + 0.3), 2.5, -RACE_LEN)
      race.add(p)
    }
    const flag = textSprite(t('mgIrFinish'), { w: 768, h: 128, size: 80, back: 'rgba(30, 60, 120, 0.85)', scale: TRACK_W * 2 })
    flag.position.set(0, 5.2, -RACE_LEN)
    race.add(flag)
    root.add(race)
    worlds.race = race
    // Rink: a round rink with a low wall, snow round it.
    const rink = new THREE.Group()
    const ice = new THREE.Mesh(new THREE.CircleGeometry(RINK_R, 64), mat(0xffffff, { map: iceTexture([4, 4]), roughness: 0.12, metalness: 0.1 }))
    ice.rotation.x = -Math.PI / 2
    ice.receiveShadow = true
    const wall = new THREE.Mesh(new THREE.TorusGeometry(RINK_R + 0.2, 0.35, 10, 64), mat(0xd8352a))
    wall.rotation.x = Math.PI / 2
    wall.position.y = 0.6
    const field = new THREE.Mesh(new THREE.RingGeometry(RINK_R + 0.5, 120, 64), snowMat)
    field.rotation.x = -Math.PI / 2
    field.position.y = 0.01
    field.receiveShadow = true
    rink.add(ice, wall, field)
    root.add(rink)
    worlds.rink = rink
    // The pools of things on the ice.
    const crackMat = mat(0x24507e, { roughness: 0.2 })
    const crackGeo = new THREE.BoxGeometry(2.2, 0.05, 1)
    const rockGeo = new THREE.DodecahedronGeometry(0.62)
    const rockMat = mat(0x7d8490, { roughness: 0.9 })
    const ballGeo = new THREE.SphereGeometry(1, 16, 12)
    const coalMat = mat(0x1a1a1a)
    const carrotMat = mat(0xf07a1a)
    const flakeGeo = new THREE.OctahedronGeometry(0.38)
    const flakeMat = mat(0x9fe3ff, { emissive: 0x2a8ac0, roughness: 0.2 })
    const coneGeo = new THREE.ConeGeometry(1.4, 3.6, 8)
    const pine = mat(0x2f6a3a, { roughness: 0.9 })
    const trunkGeo = new THREE.BoxGeometry(0.4, 1, 0.4)
    const trunkMat = mat(0x5a3a1a)
    const add = (kind, n, make) => {
      for (let i = 0; i < n; i++) {
        const mesh = make()
        mesh.visible = false
        mesh.traverse((m) => {
          if (m.isMesh) m.castShadow = true
        })
        root.add(mesh)
        pools[kind].push({ mesh, on: false })
      }
    }
    add('crack', 10, () => {
      const g = new THREE.Group()
      const m = new THREE.Mesh(crackGeo, crackMat)
      m.position.y = 0.03
      const m2 = new THREE.Mesh(crackGeo, crackMat)
      m2.scale.set(0.6, 1, 0.5)
      m2.rotation.y = 0.5
      m2.position.set(0.5, 0.04, 0.2)
      g.add(m, m2)
      return g
    })
    add('rock', 10, () => {
      const m = new THREE.Mesh(rockGeo, rockMat)
      m.position.y = 0.45
      const g = new THREE.Group()
      g.add(m)
      return g
    })
    add('snowman', 10, () => {
      const g = new THREE.Group()
      for (const [r, y] of [[0.75, 0.7], [0.55, 1.75], [0.38, 2.5]]) {
        const b = new THREE.Mesh(ballGeo, snowMat)
        b.scale.setScalar(r)
        b.position.y = y
        g.add(b)
      }
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.4, 8), carrotMat)
      nose.rotation.x = Math.PI / 2
      nose.position.set(0, 2.5, 0.5)
      for (const sx of [-0.13, 0.13]) {
        const eye = new THREE.Mesh(ballGeo, coalMat)
        eye.scale.setScalar(0.06)
        eye.position.set(sx, 2.6, 0.34)
        g.add(eye)
      }
      g.add(nose)
      return g
    })
    add('flake', 34, () => new THREE.Mesh(flakeGeo, flakeMat))
    add('tree', 24, () => {
      const g = new THREE.Group()
      const c = new THREE.Mesh(coneGeo, pine)
      c.position.y = 2.8
      const tr = new THREE.Mesh(trunkGeo, trunkMat)
      tr.position.y = 0.5
      g.add(c, tr)
      return g
    })
    add('pile', 14, () => {
      const m = new THREE.Mesh(ballGeo, snowMat)
      m.scale.set(1.1, 0.7, 1.1)
      return m
    })
    // Falling snow (the blizzard).
    const pts = new Float32Array(600 * 3)
    for (let i = 0; i < 600; i++) {
      pts[i * 3] = (rand() - 0.5) * 50
      pts[i * 3 + 1] = rand() * 20
      pts[i * 3 + 2] = (rand() - 0.5) * 50
    }
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.BufferAttribute(pts, 3))
    snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.25, transparent: true, opacity: 0.9 }))
    snow.frustumCulled = false
    snow.visible = false
    root.add(snow)
    // You, the zombie racer / chaser and the rink zombies.
    // (First person: you're not drawn - your arms are the stage's hands.)
    me = makeWalker(stage, skinUrl || DEFAULT_SKIN_DATA_URL, { x: 0, z: 0, face: Math.PI }, { noBody: !!stage.fp })
    for (let i = 0; i < 4; i++) {
      const z = makeWalker(stage, ZOMBIE_SKIN, { x: 0, z: 0, face: Math.PI })
      z.group.visible = false
      zeds.push(z)
    }
    G.me = me
    G.zeds = zeds
    C = makeWalkControls(stage, onUse)
    banner = textSprite('', { w: 768, h: 128, size: 76, back: null, scale: 4.6 })
    root.add(banner)
    reset()
    show()
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    if (G.mode === 'run') G.stage.yaw = 0
    moveHands()
    // The sun (and its shadows) follow you.
    if (sun) {
      sun.position.set(me.pos.x + 8, 20, me.pos.z + 12)
      sun.target.position.set(me.pos.x, 0, me.pos.z)
      sun.target.updateMatrixWorld()
    }
    if (snow.visible) {
      snow.position.set(me.pos.x, 0, me.pos.z)
      const p = snow.geometry.attributes.position
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - dt * 7
        if (y < 0) y += 20
        p.setY(i, y)
        p.setX(i, p.getX(i) - dt * 3 > -25 ? p.getX(i) - dt * 3 : p.getX(i) + 50)
      }
      p.needsUpdate = true
    }
    worlds.sky.position.set(me.pos.x, 0, me.pos.z)
    // The floating word: countdown, Go!, events, bumps.
    let text = ''
    let color = '#ffffff'
    if (G.phase === 'count') text = String(Math.max(1, Math.ceil(G.count)))
    else if (G.pop && G.t - G.pop.at < 1.6) {
      text = G.pop.text
      color = G.pop.gold ? '#ffd23f' : '#ffffff'
    }
    banner.visible = !!text
    if (text) {
      banner.setText(text, color)
      if (G.stage.fp) G.stage.ahead(7, 1.3, banner.position)
      else banner.position.set(me.pos.x, 3.4, me.pos.z - (G.mode === 'run' ? 3 : 0))
    }
    G.stage.note(G.status())
  }
  // First person: your eyes, over your feet (a jump lifts them).
  G.eye = () => (me ? { x: me.pos.x, y: me.pos.y + EYE, z: me.pos.z } : null)
  // Your arms: pumping as you run, up on a jump; swaying as you skate,
  // thrust forward on a push; up and shaking when frozen; up on a win.
  function moveHands() {
    const H = G.stage?.hands
    if (!H || !me) return
    if (me.cheerT > 0) {
      H.set('L', { x: -0.5, y: 0.1, push: 0.3 })
      H.set('R', { x: 0.5, y: 0.1, push: 0.3 })
      return
    }
    if (G.phase !== 'go') {
      H.rest('L')
      H.rest('R')
      return
    }
    if (G.mode === 'run') {
      if (G.y > 0.01) {
        H.set('L', { x: -0.8, y: -0.3, push: 0.1 })
        H.set('R', { x: 0.8, y: -0.3, push: 0.1 })
        return
      }
      const sw = Math.sin(G.t * runSpeed(G.t) * 0.9)
      H.set('L', { x: REST.L.x + 0.1, y: REST.L.y + 0.1 + sw * 0.12, push: Math.max(0, sw) * 0.3 })
      H.set('R', { x: REST.R.x - 0.1, y: REST.R.y + 0.1 - sw * 0.12, push: Math.max(0, -sw) * 0.3 })
      return
    }
    if (G.frozen > 0) {
      const f = Math.sin(G.t * 30) * 0.03
      H.set('L', { x: -0.35 + f, y: -0.05, push: 0.2 })
      H.set('R', { x: 0.35 - f, y: -0.05, push: 0.2 })
      return
    }
    if (G.pushCd > PUSH_CD - 0.3) {
      H.set('L', { x: -0.3, y: -0.45, push: 0.8 })
      H.set('R', { x: 0.3, y: -0.45, push: 0.8 })
      return
    }
    // Skating: the arms sway side to side with your stride.
    const sp = Math.min(1, Math.hypot(G.v.x, G.v.z) / SKATE_MAX)
    const sw = Math.sin(me.phase * 1.2) * sp
    H.set('L', { x: REST.L.x + sw * 0.18, y: REST.L.y + 0.05 + Math.abs(sw) * 0.1, push: 0.1 })
    H.set('R', { x: REST.R.x + sw * 0.18, y: REST.R.y + 0.05 + Math.abs(sw) * 0.1, push: 0.1 })
  }
  // The line under the bar.
  G.status = () => {
    const b = G.best
    if (G.phase === 'ready') return t('mgIrReady', { mode: t(`mgIrMode_${G.mode}`) })
    if (G.phase === 'over') return G.line
    const parts = []
    if (G.mode === 'run') {
      parts.push(t('mgIrDist', { n: G.score() }), `❄ ${G.flakes}`, t('mgIrBestRun', { n: b.run }))
      if (G.ev?.id === 'chase' && !G.ev.caught) parts.push(t('mgIrGap', { n: Math.max(0, G.ev.gap).toFixed(1) }))
    } else if (G.mode === 'race') {
      parts.push(t('mgIrTime', { s: G.t.toFixed(1) }), t('mgIrLeft', { n: Math.max(0, Math.round(RACE_LEN + me.pos.z)) }))
      parts.push(zeds[0].pos.z < me.pos.z ? t('mgIrZedAhead') : t('mgIrYouAhead'))
    } else {
      parts.push(`❄ ${G.flakes}`, t('mgIrTimeLeft', { s: Math.max(0, Math.ceil(RINK_S - G.t)) }), t('mgIrBestRink', { n: b.rink }))
    }
    if (G.ev) parts.push(t(`mgIrEv_${G.ev.id}`))
    return parts.join('  ·  ')
  }
  G.dispose = () => {
    C?.dispose()
    swipes.clear()
    G.stage = null
    me = C = ground = banks = sun = snow = banner = null
    zeds.length = 0
  }
  return G
}

// The card's line: your bests.
export function iceCard() {
  const v = loadIce()
  return t('mgIrCard', { r: v.run, s: v.race ? (v.race / 10).toFixed(1) : '-', k: v.rink })
}
