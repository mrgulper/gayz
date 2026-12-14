// Car Garage (2026-12-14, Twentieth idea list #9: "Car Garage - parts
// change driving"). Shop > Garage sells parts for the Zombie Survival
// go-kart (GoKart.js), bought once with coins like the other Shop cards
// (ShopEffects EFFECT_KINDS carEngine / carTires / carBumper / carArmor).
// One part per slot is fitted at a time (settings.carEngine etc.); click
// an owned one to fit it, click again to take it off. Inventory >
// Cosmetics has the same pickers.
//
// - Engine: higher top speed and faster pull-away.
// - Tires: sharper turns and harder brakes.
// - Bumper: hits zombies harder and loses less speed doing it (the Plow
//   also reaches further).
// - Armor: zombie bites hurt less while you drive (Tank Armor is heavy:
//   a bit slower).
//
// Parts only work in normal Zombie Survival runs. Party modes (Kart
// Racing, Deathmatch's Kart Arena) keep every kart the same, so it stays
// fair. Each fitted part also shows on the kart (blocky bits that keep
// their own colours under a ride paint), and on a server the others see
// them too (GoKart.snapshot `p`, Vehicles.drawRemote).
// Every number here is a guess (Gaymi can change them).
import * as THREE from 'three'
import { ownsShopCosmetic } from './Cosmetics.js'
import { t } from './i18n.js'

export const CAR_SLOTS = ['engine', 'tires', 'bumper', 'armor']
// Settings key for each slot.
export const SLOT_SETTING = { engine: 'carEngine', tires: 'carTires', bumper: 'carBumper', armor: 'carArmor' }

// lvl: 1-3 (the look, and the network code). speed/accel/turn/brake/ram:
// multipliers. keep: how much speed is kept per zombie hit (normal 0.85).
// reach: ram reach multiplier. cut: share of a bite's damage blocked.
export const CAR_PARTS = {
  engineTuned: { slot: 'engine', lvl: 1, price: 8000, speed: 1.15, accel: 1.2 },
  engineTurbo: { slot: 'engine', lvl: 2, price: 20000, speed: 1.3, accel: 1.45 },
  engineRocket: { slot: 'engine', lvl: 3, price: 50000, speed: 1.5, accel: 1.75 },
  tiresGrip: { slot: 'tires', lvl: 1, price: 6000, turn: 1.2, brake: 1.3 },
  tiresOffroad: { slot: 'tires', lvl: 2, price: 18000, turn: 1.35, brake: 1.55 },
  tiresSlick: { slot: 'tires', lvl: 3, price: 40000, turn: 1.55, brake: 1.85 },
  bumperSteel: { slot: 'bumper', lvl: 1, price: 8000, ram: 1.4, keep: 0.9 },
  bumperSpiked: { slot: 'bumper', lvl: 2, price: 20000, ram: 1.8, keep: 0.93 },
  bumperPlow: { slot: 'bumper', lvl: 3, price: 45000, ram: 2.4, keep: 0.96, reach: 1.35 },
  armorPlates: { slot: 'armor', lvl: 1, price: 10000, cut: 0.2 },
  armorCage: { slot: 'armor', lvl: 2, price: 25000, cut: 0.35 },
  armorTank: { slot: 'armor', lvl: 3, price: 50000, cut: 0.5, speed: 0.9 },
}
const idsOf = (slot) => Object.keys(CAR_PARTS).filter((id) => CAR_PARTS[id].slot === slot)
export const CAR_PART_IDS = Object.fromEntries(CAR_SLOTS.map((s) => [s, idsOf(s)]))
const itemsOf = (slot) => Object.fromEntries(idsOf(slot).map((id) => [id, CAR_PARTS[id]]))
export const CAR_PART_ITEMS = Object.fromEntries(CAR_SLOTS.map((s) => [s, itemsOf(s)]))

const cap = (id) => id.charAt(0).toUpperCase() + id.slice(1)
export const carPartName = (id) => t(`garage${cap(id)}`)

export const cleanCarPart = (slot, id) => (typeof id === 'string' && CAR_PARTS[id]?.slot === slot ? id : '')

// The parts I have fitted (and really own): { engine: id, ... }.
export function myCarParts(game) {
  const out = {}
  for (const slot of CAR_SLOTS) {
    const id = cleanCarPart(slot, game?.settings?.[SLOT_SETTING[slot]])
    out[slot] = id && ownsShopCosmetic(id) ? id : ''
  }
  return out
}

export const NO_PARTS = { speed: 1, accel: 1, turn: 1, brake: 1, ram: 1, keep: 0.85, reach: 1, cut: 0 }

// What the fitted parts do, all together.
export function kartStats(parts) {
  const out = { ...NO_PARTS }
  for (const slot of CAR_SLOTS) {
    const p = CAR_PARTS[parts?.[slot]]
    if (!p) continue
    for (const k of ['speed', 'accel', 'turn', 'brake', 'ram', 'reach']) if (p[k]) out[k] *= p[k]
    if (p.keep) out.keep = p.keep
    if (p.cut) out.cut = p.cut
  }
  return out
}

// Parts <-> a 4-digit code for the network ("0000" = none): each slot's lvl.
export function partsCode(parts) {
  return CAR_SLOTS.map((s) => CAR_PARTS[parts?.[s]]?.lvl || 0).join('')
}
export function partsFromCode(code) {
  const out = {}
  if (typeof code !== 'string' || !/^[0-3]{4}$/.test(code)) return out
  CAR_SLOTS.forEach((slot, i) => {
    const lvl = Number(code[i])
    out[slot] = idsOf(slot).find((id) => CAR_PARTS[id].lvl === lvl) || ''
  })
  return out
}

// One line for the Garage's "Your kart" box.
export function kartStatsLine(game) {
  const s = kartStats(myCarParts(game))
  const pct = (m) => `${m >= 1 ? '+' : ''}${Math.round((m - 1) * 100)}%`
  return t('garageStatsLine', {
    speed: pct(s.speed), accel: pct(s.accel), turn: pct(s.turn), brake: pct(s.brake), ram: pct(s.ram), armor: `${Math.round(s.cut * 100)}%`,
  })
}

// --- the look on the kart (blocky bits, own colours) ---

// Adds the fitted parts' bits to a kart made by GoKart.makeKart.
// -> group.
export function dressKart(group, B, parts) {
  if (!group || !parts) return group
  const body = group.userData.body || group
  const box = (w, h, d, color, x, y, z, parent = body, emissive = 0) => {
    const mat = new THREE.MeshLambertMaterial({ color })
    if (emissive) mat.emissive = new THREE.Color(emissive)
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
    m.position.set(x * B, y * B, z * B)
    m.userData.noPaint = true
    parent.add(m)
    return m
  }
  const lvl = (slot) => CAR_PARTS[parts[slot]]?.lvl || 0
  const e = lvl('engine')
  if (e) {
    // A bigger engine block, twin pipes, and a spoiler from Turbo up.
    box(0.56, 0.18, 0.44, e === 3 ? 0xd9442b : 0x4a8fd9, 0, 0.75, -0.82)
    box(0.1, 0.1, 0.34, 0xc8c8c8, -0.18, 0.62, -1.08)
    if (e >= 2) {
      box(1.0, 0.06, 0.24, 0x222222, 0, 1.08, -0.95)
      box(0.06, 0.32, 0.06, 0x222222, -0.4, 0.92, -0.95)
      box(0.06, 0.32, 0.06, 0x222222, 0.4, 0.92, -0.95)
    }
    // Rocket: a little blue flame out of each pipe.
    if (e === 3) for (const x of [-0.18, 0.18]) box(0.08, 0.08, 0.16, 0x3fb7ff, x, 0.62, -1.3, body, 0x1c7fd6)
  }
  const ti = lvl('tires')
  if (ti) {
    // Fatter tyres with a coloured stripe (each wheel spins with it).
    const stripe = [0, 0xf2d24a, 0x8a5a2b, 0xe8e8e8][ti]
    for (const w of group.userData.wheels || []) {
      box(0.3, 0.54, 0.54, 0x101010, 0, 0, 0, w)
      box(0.32, 0.1, 0.56, stripe, 0, 0, 0, w)
      box(0.34, 0.16, 0.16, 0xcccccc, 0, 0, 0, w)
    }
  }
  const bu = lvl('bumper')
  if (bu) {
    box(1.3, 0.2, 0.14, 0x9aa0a6, 0, 0.42, 1.2)
    if (bu === 2) for (const x of [-0.45, -0.15, 0.15, 0.45]) box(0.08, 0.08, 0.22, 0xdadada, x, 0.42, 1.36)
    if (bu === 3) {
      // A wide wedge plough.
      box(1.7, 0.36, 0.1, 0xe0a020, 0, 0.34, 1.4).rotation.x = -0.35
      box(1.7, 0.06, 0.12, 0x333333, 0, 0.18, 1.46)
    }
  }
  const a = lvl('armor')
  if (a) {
    const col = [0, 0x6d7a84, 0x5a5f63, 0x4b5a3a][a]
    box(0.06, 0.3, 1.5, col, -0.58, 0.5, 0)
    box(0.06, 0.3, 1.5, col, 0.58, 0.5, 0)
    if (a >= 2) {
      // Roll cage bars over the seat.
      for (const x of [-0.36, 0.36]) box(0.06, 0.7, 0.06, 0x2b2b2b, x, 0.85, -0.45)
      box(0.78, 0.06, 0.06, 0x2b2b2b, 0, 1.2, -0.45)
    }
    if (a === 3) box(0.9, 0.08, 0.7, col, 0, 1.24, -0.2)
  }
  group.userData.partsCode = partsCode(parts)
  return group
}

// --- pictures for the Shop and Inventory cards (48 x 48, drawn once) ---

const icons = new Map()
export function carPartIcon(id) {
  if (icons.has(id)) return icons.get(id)
  const c = document.createElement('canvas')
  c.width = c.height = 48
  const g = c.getContext('2d')
  const p = CAR_PARTS[id]
  const r = (col, x, y, w, h) => {
    g.fillStyle = col
    g.fillRect(x, y, w, h)
  }
  if (p.slot === 'engine') {
    r(p.lvl === 3 ? '#d9442b' : '#4a8fd9', 8, 16, 28, 20)
    r('#2a2a2a', 12, 10, 20, 6)
    r('#c8c8c8', 36, 22, 8, 5)
    r('#c8c8c8', 36, 29, 8, 5)
    if (p.lvl >= 2) r('#222', 6, 6, 32, 4)
    if (p.lvl === 3) r('#3fb7ff', 44, 22, 4, 12)
  } else if (p.slot === 'tires') {
    r('#101010', 8, 8, 32, 32)
    r(['', '#f2d24a', '#8a5a2b', '#e8e8e8'][p.lvl], 8, 21, 32, 6)
    r('#bbbbbb', 19, 19, 10, 10)
  } else if (p.slot === 'bumper') {
    r('#9aa0a6', 4, 20, 40, 10)
    if (p.lvl === 2) for (const x of [8, 18, 28, 38]) r('#dadada', x, 12, 3, 8)
    if (p.lvl === 3) {
      r('#e0a020', 2, 12, 44, 14)
      r('#333', 2, 30, 44, 4)
    }
  } else {
    const col = ['', '#6d7a84', '#5a5f63', '#4b5a3a'][p.lvl]
    r(col, 8, 14, 32, 24)
    r('rgba(0,0,0,0.25)', 8, 25, 32, 2)
    for (const [x, y] of [[11, 17], [35, 17], [11, 33], [35, 33]]) r('#c8c8c8', x, y, 3, 3)
    if (p.lvl >= 2) r('#2b2b2b', 14, 4, 20, 4)
  }
  const url = c.toDataURL()
  icons.set(id, url)
  return url
}
