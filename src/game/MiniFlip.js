// Bottle Flip in the Minigames tab, in 3D (2026-12-12, batch 10 of the
// Minigames move - docs/notes/minigames.md). It used to be an inventory
// item with a flat pop-up (BottleFlip.js, 2026-12-06); the rules are the
// same. The item left the Shop, Crafting and ITEMS (one still in a save is
// dropped on load).
//
// - A see-through water bottle stands on the table, a power bar beside it
//   with 1x and 2x marks.
// - Hold (Hold to flip, Space / Enter, or press on the table) = the bar
//   goes up and down (CHARGE_S each way). Let go = flip with that power.
// - Power turns into spin (TURNS_K turns at full power) plus a little
//   wobble (WOBBLE deg). Within UPRIGHT_DEG of standing = it stays up (two
//   turns = a double, counts 2). On its cap (within CAP_DEG of upside down)
//   = rare, counts 3. Too soft (under MIN_POWER) or anything else = it
//   falls over and the streak starts again.
// - No coins (coins only exist inside a zombie run): kept on this device in
//   FLIP_KEY ({ best, flips, upright, caps, day, paid }, the item's key, so
//   old progress carries over), untrusted when read, written once per flip.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'

export const FLIP_KEY = 'gayz-bottleflip-v1'
export const CHARGE_S = 1 // s for the bar to go from empty to full
export const TURNS_K = 2.4 // turns at full power
export const WOBBLE = 30 // +- deg of luck on every flip
export const UPRIGHT_DEG = 28
export const CAP_DEG = 7
export const MIN_POWER = 0.2
export const FLY_S = 0.85
export const FALL_S = 0.4
export const REST_S = 0.7 // s it lies there (or stands) before the next flip
const MAX_BEST = 999
const MAX_N = 99999
const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// (day / paid are the item's old daily coin count: read and kept, unused.)
export function loadFlip() {
  const out = { best: 0, flips: 0, upright: 0, caps: 0, day: '', paid: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(FLIP_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.best = n(v.best, MAX_BEST)
    out.flips = n(v.flips, MAX_N)
    out.upright = n(v.upright, MAX_N)
    out.caps = n(v.caps, MAX_N)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = n(v.paid, 99)
  } catch { /* junk: start over */ }
  return out
}

function saveFlip(v) {
  try { localStorage.setItem(FLIP_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

// The power bar after holding `held` seconds (0..1, up then down again).
export function chargeAt(held) {
  const x = (Math.max(0, held) / CHARGE_S) % 2
  return x < 1 ? x : 2 - x
}

// The power that makes exactly `n` turns.
export const powerFor = (n) => n / TURNS_K

// A flip with `power` (0..1). -> { deg (total spin), land, counts }.
// land: 'upright' | 'cap' | 'fall' | 'soft'; counts = streak added.
export function flipWith(power, rand = Math.random) {
  const p = Math.max(0, Math.min(1, Number(power) || 0))
  const deg = p * TURNS_K * 360 + (rand() * 2 - 1) * WOBBLE
  if (p < MIN_POWER) return { deg: Math.min(deg, 100), land: 'soft', counts: 0 }
  const ang = ((deg % 360) + 360) % 360
  const off = Math.min(ang, 360 - ang)
  const turns = Math.round(deg / 360)
  if (off <= UPRIGHT_DEG && turns >= 1) return { deg, land: 'upright', counts: turns >= 2 ? 2 : 1 }
  if (Math.abs(ang - 180) <= CAP_DEG) return { deg, land: 'cap', counts: 3 }
  return { deg, land: 'fall', counts: 0 }
}

// ---------------------------------------------------------------- the 3D game

const BOT_H = 2.4 // the bottle's height
const BOT_R = 0.45
const LIFT = 3.6 // how high it flies
// The power bar (bottom, height). First person: on the left, so your
// right arm never covers it.
const BAR = { x: -3.2, y: 0.3, h: 4 }

export function makeFlip(rand = Math.random) {
  const G = {
    id: 'flip', title: t('mgBfTitle'), help: t('mgBfHelp'), view: { fp: { eye: [0, 4.8, 7.4], at: [-0.5, 1.8, 0], fov: 58, turn: 0.5 } }, stage: null, t: 0,
    streak: 0, best: loadFlip().best, holding: false, held: 0, lastPower: 0, fly: null, rest: null, pop: null, line: '',
  }
  G.lib = { FLIP_KEY, CHARGE_S, TURNS_K, WOBBLE, UPRIGHT_DEG, CAP_DEG, MIN_POWER, FLY_S, FALL_S, REST_S, chargeAt, powerFor, flipWith, loadFlip }
  // First person (2026-12-12): you stand at the table. Your right hand
  // holds the bottle's neck while it stands; holding to charge pulls the
  // hand down and back (more power = further); letting go flicks it up and
  // in, then it waits low until the bottle is back up. Your left hand rests
  // on the table's front edge.
  const neckAt = new THREE.Vector3()
  const restL = new THREE.Vector3()
  let flickFor = 0
  let bottle = null
  let fill = null
  let popSp = null
  // The flip landed: count it, save.
  const landed = (res) => {
    const v = loadFlip()
    v.flips = Math.min(MAX_N, v.flips + 1)
    let best = false
    if (res.counts > 0) {
      G.streak = Math.min(MAX_BEST, G.streak + res.counts)
      v.upright = Math.min(MAX_N, v.upright + 1)
      if (res.land === 'cap') v.caps = Math.min(MAX_N, v.caps + 1)
      if (G.streak > v.best) {
        best = v.best > 0
        v.best = G.streak
      }
    } else G.streak = 0
    G.best = v.best
    saveFlip(v)
    const bad = res.counts <= 0
    G.pop = { at: G.t, bad, text: t(res.land === 'cap' ? 'bfCap' : res.land === 'soft' ? 'bfSoft' : bad ? 'bfFall' : res.counts >= 2 ? 'bfDouble' : 'bfUpright') }
    sfx(bad ? 'thud' : res.land === 'cap' || best ? 'chime' : 'pop')
    G.line = best ? t('mgBfBest', { n: G.streak }) : bad ? '' : t('bfKeepGoing')
    G.rest = { t: 0, land: res.land, from: ((res.deg * Math.PI) / 180) % (Math.PI * 2), dir: rand() < 0.5 ? -1 : 1 }
  }
  G.down = () => {
    if (G.fly || G.rest || G.holding) return false
    G.holding = true
    G.held = 0
    return true
  }
  // Let go: flip with the bar's power right now.
  G.up = () => {
    if (!G.holding) return null
    G.holding = false
    G.lastPower = chargeAt(G.held)
    return G.flip(G.lastPower)
  }
  G.flip = (power) => {
    if (G.fly || G.rest) return null
    const res = flipWith(power, rand)
    G.fly = { t: 0, res }
    flickFor = 0.3
    sfx('whoosh')
    return res
  }
  G.step = (dt) => {
    G.t += dt
    if (G.holding) G.held += dt
    if (G.fly) {
      G.fly.t += dt
      if (G.fly.t >= FLY_S) {
        const res = G.fly.res
        G.fly = null
        landed(res)
      }
    } else if (G.rest) {
      G.rest.t += dt
      if (G.rest.t >= REST_S + (G.rest.land === 'upright' ? 0 : FALL_S)) G.rest = null
    }
  }
  // A press on the table (the invisible pad) holds; anywhere else turns.
  const presses = new Set()
  G.steer = (x, y, phase, id) => {
    if (phase === 'down') {
      if (G.stage?.hit(x, y) !== 'pad') return false
      presses.add(id)
      G.down()
      return true
    }
    if ((phase === 'up' || phase === 'cancel') && presses.delete(id)) G.up()
    return false
  }
  G.key = (e, down) => {
    if (e.code !== 'Space' && e.code !== 'Enter') return false
    if (down) {
      if (!e.repeat) G.down()
    } else G.up()
    return true
  }

  // --- the 3D bottle ---
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o })
  G.build = (stage) => {
    G.stage = stage
    const root = stage.root
    // The bottle: its middle is the group's middle, so it spins round it.
    bottle = new THREE.Group()
    const plastic = new THREE.Mesh(new THREE.CylinderGeometry(BOT_R, BOT_R, BOT_H * 0.78, 24), mat(0xc8e6ff, { transparent: true, opacity: 0.38, roughness: 0.15 }))
    plastic.position.y = -BOT_H * 0.11
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(BOT_R * 0.42, BOT_R, BOT_H * 0.14, 24), plastic.material)
    neck.position.y = BOT_H * 0.35
    const water = new THREE.Mesh(new THREE.CylinderGeometry(BOT_R * 0.93, BOT_R * 0.93, BOT_H * 0.28, 24), mat(0x3f8fe0, { transparent: true, opacity: 0.85, roughness: 0.1 }))
    water.position.y = -BOT_H * 0.35
    const label = new THREE.Mesh(new THREE.CylinderGeometry(BOT_R * 1.02, BOT_R * 1.02, BOT_H * 0.2, 24, 1, true), mat(0xd8352a, { side: THREE.DoubleSide }))
    label.position.y = 0
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(BOT_R * 0.46, BOT_R * 0.46, BOT_H * 0.08, 16), mat(0x3a5fa8))
    cap.position.y = BOT_H * 0.46
    for (const m of [plastic, neck, water, label, cap]) {
      m.castShadow = true
      bottle.add(m)
    }
    bottle.position.y = BOT_H / 2
    root.add(bottle)
    // The power bar, 1x / 2x marks.
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.6, BAR.h + 0.2, 0.3), mat(0x22252c))
    back.position.set(BAR.x, BAR.y + BAR.h / 2, 0)
    fill = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1, 0.34), mat(0xffd23f, { emissive: 0x5a4000 }))
    fill.position.set(BAR.x, BAR.y, 0.02)
    root.add(back, fill)
    for (const n of [1, 2]) {
      const y = BAR.y + BAR.h * powerFor(n)
      const mark = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.07, 0.4), mat(0xffffff))
      mark.position.set(BAR.x, y, 0.04)
      const tag = textSprite(`${n}×`, { w: 128, h: 96, size: 64, back: null, scale: 0.8 })
      tag.position.set(BAR.x - 0.95, y, 0.2)
      root.add(mark, tag)
    }
    // An invisible lid over the table: a press anywhere on it holds.
    // (Small enough that your eye, in first person, is outside it.)
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 5.2, 24), new THREE.MeshBasicMaterial({ visible: false }))
    pad.position.y = 2.6
    stage.pickable(pad, 'pad')
    root.add(pad)
    popSp = textSprite('', { w: 512, h: 112, size: 64, back: null, scale: 4.6 })
    root.add(popSp)
    stage.buttons([{ label: t('bfHold'), hold: (d) => (d ? G.down() : G.up()) }])
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    // Where the bottle is: standing, flying, toppling or lying.
    const stand = BOT_H / 2
    let y = stand
    let rot = 0
    let x = 0
    const f = G.fly
    if (f) {
      const k = Math.min(1, f.t / FLY_S)
      y = stand + Math.sin(k * Math.PI) * LIFT
      rot = (f.res.deg * (1 - (1 - k) * (1 - k)) * Math.PI) / 180
    } else if (G.rest) {
      const r = G.rest
      if (r.land === 'upright') rot = Math.sin(r.t * 18) * Math.max(0, 0.12 - r.t * 0.2)
      else if (r.land === 'cap') {
        rot = Math.PI
        y = stand + BOT_H * 0.04
      } else {
        const k = Math.min(1, r.t / FALL_S)
        rot = r.from + (r.dir * Math.PI / 2 - r.from) * k
        y = stand + (BOT_R - stand) * k
        x = r.dir * 0.6 * k
      }
    }
    bottle.position.set(x, y, 0)
    bottle.rotation.z = -rot
    const p = G.holding ? chargeAt(G.held) : G.lastPower
    // Your hands (see the note up top).
    const hands = G.stage.hands
    if (hands) {
      flickFor = Math.max(0, flickFor - dt)
      if (flickFor > 0) {
        hands.set('R', { x: 0.1, y: 0.05, push: 0.55 })
      } else if (G.fly || (G.rest && G.rest.land !== 'upright')) {
        hands.rest('R')
      } else {
        bottle.updateMatrixWorld()
        neckAt.set(0, BOT_H * 0.3, 0)
        bottle.localToWorld(neckAt)
        hands.aim('R', neckAt, G.stage.camera, 0.88)
        if (G.holding) hands.set('R', { y: hands.arms.R.want.y - p * 0.18, push: 0.25 - p * 0.2 })
        else hands.set('R', { push: 0.25 })
      }
      restL.set(-1.8, 0.1, 4.2)
      G.stage.root.localToWorld(restL)
      hands.aim('L', restL, G.stage.camera, 0.8)
      hands.set('L', { push: 0.1 })
    }
    fill.scale.y = Math.max(0.001, p * BAR.h)
    fill.position.y = BAR.y + (p * BAR.h) / 2
    if (G.pop && G.t - G.pop.at < 1.2) {
      popSp.visible = true
      popSp.setText(G.pop.text, G.pop.bad ? '#ff8a8a' : '#ffd23f')
      popSp.position.set(2.4, 4.2 + (G.t - G.pop.at) * 0.5, 0)
    } else popSp.visible = false
    G.stage.note(`${t('bfStreak', { n: G.streak })}  ·  ${t('bfBest', { n: G.best })}  ·  ${G.line || t('mgBfNote')}`)
  }
  G.dispose = () => {
    G.holding = false
    flickFor = 0
    presses.clear()
    G.stage = null
    bottle = fill = popSp = null
  }
  return G
}

// The card's line: the best streak.
export function flipCard() {
  return t('mgBfCard', { n: loadFlip().best })
}
