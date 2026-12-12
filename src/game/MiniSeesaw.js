// Seesaw in the Minigames tab, in 3D (2026-12-12, batch 11 of the Minigames
// move - docs/notes/minigames.md). It used to be a flat pop-up at a camp
// seesaw (CampSeesaw.js, 2026-12-05); the rules are the same.
//
// - A big wooden seesaw in a park. You (your own character) stand on the
//   left end, a stuffed zombie doll sits on the right seat. Tap (the stage,
//   Space / Enter or the button) to jump; when you land, your end slams
//   down and the doll flies up. The camera follows it up.
// - Timing: land right as the doll lands back on its seat (within GOOD_WIN
//   s either way) and the launch builds on the last one (`streak`, each
//   one PUMP faster, up to STREAK_MAX). Land while it's still high in the
//   air = a dud (streak gone). Land late = a small launch again. A ring
//   round you closes in as the doll comes down and goes green when it's
//   time to jump.
// - JUMPS jumps a go. The highest flight is your best (blocks, `peakOf`).
//   A flight past the star line (STAR_H blocks) is a star.
// - No coins (coins only exist inside a zombie run): your best and the
//   stars are kept on this device in SEESAW_KEY (the camp seesaw's key, so
//   old progress carries over; best in tenths of a block). Untrusted when
//   read.
// First person (2026-12-12, first person batch 11): you see through your
// own eyes from your end of the plank. Both hands hold your handle; a jump
// lets go and throws them out wide. Your head follows the doll up
// (game.head) and the timing ring hangs in front of you.
// The rules are pure (`newSeesaw`, `jump`, `stepSeesaw`). Every number is a
// guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'
import { makeWalker } from './MiniWalker.js'
import { DEFAULT_SKIN_DATA_URL } from './MenuAvatar3D.js'

export const SEESAW_KEY = 'gayz-seesaw-v1'
export const GRAV = 22 // blocks/s/s
export const JUMP_S = 0.6 // your jump, up and down (s)
export const GOOD_WIN = 0.15 // land this close to the doll landing = good (s)
export const BASE_V = 9 // a plain launch (blocks/s): about 1.8 blocks high
export const PUMP = 2.6 // each good one in a row adds this
export const STREAK_MAX = 8 // so the best launch is about 20 blocks high
export const JUMPS = 10
export const STAR_H = 10 // blocks
const MAX_N = 99999

// The 3D seesaw (units; 1 unit = 1 block, you are 2 tall).
const PIV_H = 1.2 // the bar the plank tips round
const HALF = 4 // half the plank
const TIP = Math.asin(PIV_H / HALF) // how far it tips (one end on the grass)
const END = HALF - 0.6 // where you / the doll sit, from the middle
const HOP = 1.3 // how high you jump
const POLE_X = HALF + 2.2 // the height pole beside the doll
const EYE = 1.75 // your eyes, over your feet (you're 2 tall)

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// How high (blocks) a launch at `v` goes.
export function peakOf(v) {
  return (v * v) / (2 * GRAV)
}

// The launch speed for a streak.
export function launchV(streak) {
  return BASE_V + PUMP * Math.max(0, Math.min(STREAK_MAX, streak))
}

// A seesaw: me = my jump (air s, -1 = on my end); doll = the rider (h
// blocks up, v up-speed, air, rest = s sitting since it landed).
export function newSeesaw() {
  return { me: -1, doll: { h: 0, v: 0, air: false, rest: 99 }, streak: 0, jumps: 0, best: 0, last: 0 }
}

// Time until the doll is back on its seat.
export function timeToLand(d) {
  if (!d.air) return 0
  return (d.v + Math.sqrt(d.v * d.v + 2 * GRAV * Math.max(0, d.h))) / GRAV
}

// One tap: jump if I'm on my end. -> true if I jumped.
export function jump(S) {
  if (S.me >= 0) return false
  S.me = 0
  S.jumps += 1
  return true
}

function launch(S, streak) {
  S.streak = streak
  const d = S.doll
  d.h = 0
  d.v = launchV(streak)
  d.air = true
  d.rest = 0
  const p = peakOf(d.v)
  S.last = p
  S.best = Math.max(S.best, p)
  return p
}

// Time passes. -> an event or null: { kind: 'good' | 'late' | 'dud', peak }
// when I land, { kind: 'doll' } when the doll lands.
export function stepSeesaw(S, dt) {
  const d = S.doll
  let ev = null
  if (d.air) {
    d.h += d.v * dt - 0.5 * GRAV * dt * dt
    d.v -= GRAV * dt
    if (d.h <= 0) {
      d.h = 0
      d.v = 0
      d.air = false
      d.rest = 0
      ev = { kind: 'doll' }
    }
  } else d.rest += dt
  if (S.me >= 0) {
    S.me += dt
    if (S.me >= JUMP_S) {
      S.me = -1
      if (d.air) {
        if (timeToLand(d) <= GOOD_WIN) return { kind: 'good', peak: launch(S, S.streak + 1) }
        S.streak = 0
        return { kind: 'dud', peak: 0 }
      }
      if (d.rest <= GOOD_WIN && S.jumps > 1) return { kind: 'good', peak: launch(S, S.streak + 1) }
      return { kind: 'late', peak: launch(S, 0) }
    }
  }
  return ev
}

export function loadSeesaw() {
  const out = { best: 0, stars: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(SEESAW_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, 300)
    out.stars = n(v.stars, MAX_N)
    // (day / paid were the camp's daily coin count; kept as they were.)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, 99)
  } catch { /* junk: start over */ }
  return out
}

function saveSeesaw(v) {
  try { localStorage.setItem(SEESAW_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}

export function makeSeesaw({ skinUrl = null } = {}) {
  const blocks = (p) => p.toFixed(1)
  const G = {
    id: 'seesaw',
    title: t('mgSsTitle'),
    help: t('mgSsHelp'),
    // First person: on your end, looking along the plank at the doll.
    // (Eye spot is a guess.)
    view: { noTable: true, shadow: 11, fp: { eye: [-END, PIV_H + 1.5 + EYE, 0], at: [END, PIV_H + 1.2, 0], fov: 70, turn: 0.6 } },
    lib: { SEESAW_KEY, GRAV, JUMP_S, GOOD_WIN, BASE_V, PUMP, STREAK_MAX, JUMPS, STAR_H, peakOf, launchV, newSeesaw, jump, stepSeesaw, timeToLand, loadSeesaw },
    stage: null,
    t: 0,
    S: newSeesaw(),
    phase: 'play', // play -> done
    tilt: 1, // 1 = the doll's end down, -1 = mine
    tiltTo: 1,
    pop: null,
    stars: 0,
    result: null,
    line: t('mgSsTip'),
    me: null,
  }
  let plank = null
  let doll = null
  let ring = null
  let pop = null
  let camY = 3
  let lookUp = 0 // first person: how far your head tips up after the doll
  const grips = [] // your handle (first person: your hands hold it)
  const gripPt = new THREE.Vector3()
  const buttons = () => {
    if (!G.stage) return
    const label = G.phase === 'done' ? t('mgSsAgain') : t('mgSsJump')
    G.stage.buttons([{ label, act: () => G.tap(), on: true }])
  }
  const finish = () => {
    G.phase = 'done'
    const v = loadSeesaw()
    v.best = Math.max(v.best, Math.round(G.S.best * 10))
    v.stars = Math.min(MAX_N, v.stars + G.stars)
    saveSeesaw(v)
    G.result = G.stars
    G.line = G.stars ? t('mgSsDoneStars', { b: blocks(G.S.best), n: G.stars }) : t('mgSsDone', { b: blocks(G.S.best) })
    if (G.stars) {
      sfx('chime')
      G.me?.cheer()
    }
    buttons()
  }
  const onEvent = (ev) => {
    if (!ev) return
    if (ev.kind === 'doll') {
      G.tiltTo = 1
      sfx('thud')
      if (G.S.jumps >= JUMPS && G.S.me < 0) finish()
      return
    }
    G.tiltTo = -1
    if (ev.kind === 'dud') {
      G.pop = { at: G.t, text: t('mgSsEarly'), bad: true }
      sfx('thud')
    } else {
      const isStar = ev.peak >= STAR_H
      G.pop = { at: G.t, text: isStar ? t('mgSsStar', { b: blocks(ev.peak) }) : ev.kind === 'good' ? t('mgSsGood', { n: G.S.streak }) : t('mgSsLate'), star: isStar }
      if (isStar) {
        G.stars += 1
        sfx('chime')
      } else sfx('whoosh')
    }
    // The last jump was a dud: nothing left in the air, the go is over.
    if (G.S.jumps >= JUMPS && !G.S.doll.air) finish()
  }
  G.step = (dt) => {
    G.t += dt
    if (G.phase !== 'play') return
    onEvent(stepSeesaw(G.S, dt))
  }
  // Your tap: jump (or play again when the go is done).
  G.tap = () => {
    if (G.phase === 'done') return G.again()
    if (G.S.jumps >= JUMPS) return false
    return jump(G.S)
  }
  G.again = () => {
    Object.assign(G, { S: newSeesaw(), phase: 'play', tiltTo: 1, pop: null, stars: 0, result: null, line: t('mgSsTip') })
    G.stage?.resetLook?.()
    buttons()
    return true
  }

  // --- the 3D park ---

  // Where a spot `x` along the plank is in the world, the plank tipped by `rz`.
  const onPlank = (x, rz) => ({ x: x * Math.cos(rz), y: PIV_H + 0.12 + x * Math.sin(rz) })
  // The doll's seat when its end is up (where flights are measured from).
  const upSeat = onPlank(END, TIP)

  G.build = (stage) => {
    G.stage = stage
    const grass = new THREE.Mesh(new THREE.CircleGeometry(40, 48), mat(0x5d9a48, { roughness: 1 }))
    grass.rotation.x = -Math.PI / 2
    grass.receiveShadow = true
    // A pad of sand under the seesaw.
    const sand = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2 + 3, 0.08, 4), mat(0xd9c28a, { roughness: 1 }))
    sand.position.y = 0.04
    sand.receiveShadow = true
    stage.root.add(grass, sand)
    // Blocky trees round the edge.
    const trunk = mat(0x6b4426)
    const leaf = mat(0x3f7a34)
    for (const [x, z, s] of [[-11, -7, 2.4], [12, -9, 2.8], [-14, 4, 2], [15, 3, 2.2], [2, -16, 3]]) {
      const tr = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.6, s * 1.4, 0.6), trunk))
      tr.position.set(x, s * 0.7, z)
      const top = shadowed(new THREE.Mesh(new THREE.BoxGeometry(s * 1.4, s * 1.2, s * 1.4), leaf))
      top.position.set(x, s * 1.4 + s * 0.5, z)
      stage.root.add(tr, top)
    }
    // The stand: two red legs and a steel bar.
    const red = mat(0xc8322c)
    for (const z of [-0.55, 0.55]) {
      const leg = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.35, PIV_H, 0.3), red))
      leg.position.set(0, PIV_H / 2, z)
      stage.root.add(leg)
    }
    const bar = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.6, 12), mat(0x8c8f94, { metalness: 0.7, roughness: 0.35 })))
    bar.rotation.x = Math.PI / 2
    bar.position.y = PIV_H
    stage.root.add(bar)
    // The plank, a blue seat and a handle at each end.
    plank = new THREE.Group()
    plank.position.y = PIV_H
    stage.root.add(plank)
    const board = shadowed(new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, 0.16, 0.8), mat(0xb5823f)))
    board.position.y = 0.04
    plank.add(board)
    const steel = mat(0x8c8f94, { metalness: 0.6, roughness: 0.4 })
    for (const sx of [-1, 1]) {
      const seat = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1, 0.08, 0.86), mat(0x3f7ad8)))
      seat.position.set(sx * END, 0.16, 0)
      const post = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 0.1), steel))
      post.position.set(sx * (END - 0.9), 0.52, 0)
      const grip = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.7), steel))
      grip.position.set(sx * (END - 0.9), 0.92, 0)
      plank.add(seat, post, grip)
      if (sx < 0) grips.push(grip)
    }
    // The stuffed zombie doll.
    doll = new THREE.Group()
    const body = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.36), mat(0x4a7fb8)))
    body.position.y = 0.28
    const head = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat(0x6fae5a)))
    head.position.y = 0.8
    const eye = new THREE.MeshBasicMaterial({ color: 0xd8322c })
    for (const ex of [-0.12, 0.12]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.04), eye)
      e.position.set(ex, 0.86, 0.26)
      doll.add(e)
    }
    for (const ax of [-0.32, 0.32]) {
      const arm = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.5), mat(0x6fae5a)))
      arm.position.set(ax, 0.42, 0.22)
      doll.add(arm)
    }
    doll.add(body, head)
    doll.rotation.y = -Math.PI / 2 // looking at you along the plank
    stage.root.add(doll)
    // The height pole beside the doll: a mark every 2 blocks, the gold star line.
    // (First person: off to the left, so it isn't hidden behind the doll;
    // the star line reaches across the doll's flight.)
    const fp = !!stage.fp
    const PZ = fp ? -2.4 : 0
    const pole = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.22, 24, 0.22), mat(0xf4f1ea)))
    pole.position.set(POLE_X, 12, PZ)
    stage.root.add(pole)
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff })
    for (let b = 2; b <= 22; b += 2) {
      const y = upSeat.y + b
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 0.08), white)
      tick.position.set(POLE_X, y, PZ + 0.15)
      if (fp) tick.rotation.y = Math.PI / 2
      const num = textSprite(String(b), { w: 128, h: 96, size: 64, back: null, scale: 1.1 })
      if (fp) num.position.set(POLE_X, y, PZ - 1)
      else num.position.set(POLE_X + 1.1, y, 0.15)
      stage.root.add(tick, num)
    }
    const starLine = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: 0xffd23f }))
    const star = textSprite('★', { w: 128, h: 128, size: 96, color: '#ffd23f', back: null, scale: 1.3 })
    if (fp) {
      starLine.rotation.y = Math.PI / 2
      starLine.position.set(POLE_X - 1, upSeat.y + STAR_H, PZ + 1.8)
      star.position.set(POLE_X, upSeat.y + STAR_H + 1, PZ)
    } else {
      starLine.position.set(POLE_X - 1.2, upSeat.y + STAR_H, 0.15)
      star.position.set(POLE_X - 3.4, upSeat.y + STAR_H, 0.15)
    }
    stage.root.add(starLine, star)
    // The timing ring round you (green = jump now).
    ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }))
    ring.visible = false
    stage.root.add(ring)
    // You.
    // (First person: you're not drawn - your arms are the stage's hands.)
    G.me = makeWalker(stage, skinUrl || DEFAULT_SKIN_DATA_URL, { x: -END, z: 0, face: Math.PI / 2 }, { noBody: !!stage.fp })
    pop = textSprite('', { w: 512, h: 112, size: 64, back: null, scale: 5 })
    stage.root.add(pop)
    // A tap anywhere over the park (not a drag) = a jump.
    const tapPad = new THREE.Mesh(new THREE.BoxGeometry(30, 30, 0.1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))
    tapPad.position.set(0, 8, 2)
    if (stage.fp) {
      // First person: a wall far ahead of you (you look along the plank).
      tapPad.scale.set(2, 2, 1)
      tapPad.rotation.y = Math.PI / 2
      tapPad.position.set(14, 10, 0)
    }
    stage.pickable(tapPad, 'tap')
    stage.root.add(tapPad)
    buttons()
  }

  G.pick = (d) => {
    if (d === 'tap') G.tap()
  }

  // The camera rises with the doll.
  G.focus = () => ({ x: 1, y: camY, z: 0 })
  // First person: your eyes over your feet; your head tips up after the doll.
  G.eye = () => {
    const p = G.me?.pos
    return p ? { x: p.x, y: p.y + EYE, z: p.z } : null
  }
  G.head = () => ({ yaw: 0, pitch: lookUp })

  const green = new THREE.Color(0x2fae4a)
  const whiteC = new THREE.Color(0xffffff)
  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    const S = G.S
    const d = S.doll
    // The plank tips quickly to whichever end is down.
    G.tilt += (G.tiltTo - G.tilt) * Math.min(1, dt * 18)
    const rz = -G.tilt * TIP
    plank.rotation.z = rz
    // You: on your end, or in the air hopping; arms out while you're up.
    const me = G.me
    const mine = onPlank(-END, rz)
    const hop = S.me >= 0 ? 4 * (S.me / JUMP_S) * (1 - S.me / JUMP_S) * HOP : 0
    if (me) {
      me.update(dt)
      me.pos.x = mine.x
      me.pos.z = 0
      if (me.cheerT <= 0) me.pos.y = mine.y + hop
      else me.pos.y += mine.y
      const L = me.body?.limbPivots
      if (L) L.armR.rotation.z = L.armL.rotation.z = 0
      if (L && S.me >= 0) {
        L.armR.rotation.z = 1.1
        L.armL.rotation.z = -1.1
      }
    }
    // The doll: on its seat, or flying (tumbling a little).
    if (d.air) {
      doll.position.set(upSeat.x, upSeat.y + d.h, 0)
      doll.rotation.z = Math.sin(G.t * 9) * 0.3
    } else {
      const seat = onPlank(END, rz)
      doll.position.set(seat.x, seat.y, 0)
      doll.rotation.z = rz
    }
    // The camera follows the doll up (and drifts back down).
    const want = d.air ? 3 + Math.max(0, d.h - 3) * 0.85 : 3
    camY += (want - camY) * Math.min(1, dt * 6)
    // First person: your head follows the doll up.
    if (G.stage.fp && G.me) {
      const ey = G.me.pos.y + EYE
      const dy = (d.air ? upSeat.y + d.h + 0.5 : PIV_H + 1.2) - ey
      const want = Math.max(0, Math.atan2(dy, upSeat.x - G.me.pos.x) - G.stage._pitch0)
      lookUp += (want - lookUp) * Math.min(1, dt * 6)
    }
    // The timing ring: closes in on you as the doll comes down.
    const tl = d.air ? timeToLand(d) : 9
    ring.visible = G.phase === 'play' && S.me < 0 && d.air && tl < JUMP_S + 0.5
    if (ring.visible) {
      const r = 0.9 + Math.max(0, tl - JUMP_S) * 4
      ring.scale.setScalar(r)
      ring.position.set(mine.x, mine.y + 1, 0.2)
      if (G.stage.fp) {
        // First person: it hangs in front of your eyes, facing you.
        ring.scale.setScalar(r * 0.35)
        G.stage.ahead(4, -0.6, ring.position)
        ring.lookAt(G.stage.camera.position)
      }
      ring.material.color.copy(Math.abs(tl - JUMP_S) <= GOOD_WIN ? green : whiteC)
    }
    // The word that pops up, over the doll's end.
    if (G.pop && G.t - G.pop.at < 1.2) {
      const a = G.t - G.pop.at
      pop.visible = true
      pop.setText(G.pop.text, G.pop.bad ? '#ff7b6b' : G.pop.star ? '#ffd23f' : '#ffffff')
      if (G.stage.fp) G.stage.ahead(9, 1.8 + a * 0.5, pop.position)
      else pop.position.set(0, camY + 3 + a * 0.6, 1)
      pop.material.opacity = Math.min(1, (1.2 - a) * 2)
    } else pop.visible = false
    moveHands(dt)
    const board = t('mgSsBoard', { i: Math.min(S.jumps, JUMPS), n: JUMPS, b: blocks(S.best), r: S.streak, s: G.stars })
    G.stage.note(`${board}  ·  ${G.line}`)
  }

  // Your arms: both hands on your handle; out wide while you're in the air.
  function moveHands() {
    const H = G.stage?.hands
    if (!H) return
    if (G.S.me >= 0) {
      const up = Math.sin(Math.PI * Math.min(1, G.S.me / JUMP_S))
      H.set('L', { x: -0.9, y: -0.5 + up * 0.25, push: 0 })
      H.set('R', { x: 0.9, y: -0.5 + up * 0.25, push: 0 })
      return
    }
    const g = grips[0]
    if (!g) return
    for (const [side, z] of [['L', -0.25], ['R', 0.25]]) {
      g.localToWorld(gripPt.set(0, 0, z))
      H.aim(side, gripPt, G.stage.camera, 0.9)
      // (Kept above the note line at the bottom, reaching down to the handle.)
      H.set(side, { y: Math.max(H.arms[side].want.y, -0.62), push: 0.25 })
    }
  }

  G.key = (e, down) => {
    if (e.code !== 'Space' && e.code !== 'Enter') return false
    if (down && !e.repeat) G.tap()
    return true
  }

  G.dispose = () => {
    G.stage = null
    G.me = null
    plank = doll = ring = pop = null
  }
  return G
}

// The card's line: best launch + stars.
export function seesawCard() {
  const v = loadSeesaw()
  return t('mgSsCard', { b: (v.best / 10).toFixed(1), s: v.stars })
}
