// The Gold Fog, Chapter 4 Mission 10 (2026-12-24): the very top of the TV
// tower, in a storm (TheEcho.js plays on it). Along ECHO_Z:
//   the low deck (feet 1) -> steps -> the round top deck (feet TOP), the
//   mast in its middle, four boxes to get behind -> a glass balcony on its
//   east side, right over the park.
// Blocks; the city far below is meshes (SkylinePlace.makeCity).
import * as THREE from 'three'
import { STORY_Y } from './StoryHeight.js'
import { makeCity, STREET } from './SkylinePlace.js'

const Y = STORY_Y
export const ECHO_Z = 3500
const S = ECHO_Z
export const TOP = 7 // feet, on the top deck
export const DECK = { x0: -58, x1: -30, half: 9 }
export const R = 21 // the top deck
export const ECHO_START = [-54.5, S + 0.5]
export const BOXES = [[-10, -10], [9, -10], [-10, 9], [9, 9]]
export const STEPS_AT = [-31.5, S + 0.5]
export const EDGE = [23.5, S + 0.5] // out on the glass
// Two cables to hold (a team job), at the foot of the steps.
export const CABLES = [[-36.5, S - 6.5, 1], [-36.5, S + 7.5, 1]]
// How far under the roof the city is, and the hole in the park.
export const LOW = 26
export const HOLE = { x: 96, y: -STREET - LOW, r: 15 }
const mastAt = (x, dz) => Math.abs(x) <= 1 && Math.abs(dz) <= 1
// Shut while the fight's on: the top of the steps.
export const GATE = [-2, -1, 0, 1, 2].flatMap((dz) => [0, 1, 2].map((y) => [-20, TOP + y, S + dz]))
export const onTop = (x, z) => Math.hypot(x - 0.5, z - S - 0.5) < R - 1

export function buildEchoRoof(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  const fill = (x0, x1, y0, y1, z0, z1, id) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) put(x, y, z, id)
  }
  // The low deck.
  for (let x = DECK.x0; x <= DECK.x1; x++) for (let dz = -DECK.half; dz <= DECK.half; dz++) {
    const edge = x === DECK.x0 || Math.abs(dz) === DECK.half || (x === DECK.x1 && Math.abs(dz) > 2)
    put(x, 0, dz, Math.abs(dz) === 3 ? 'yellowconcrete' : (x + dz) % 2 ? 'smoothstone' : 'grayconcrete')
    if (!edge) continue
    put(x, -1, dz, 'metal')
    put(x, 1, dz, 'stonebricks')
    put(x, 2, dz, (x + dz) % 9 === 0 ? 'metal' : 'stonefence')
  }
  // The hut you came up through, dishes, an air box.
  fill(-57, -54, 1, 3, -8, -5, 'whiteconcrete')
  fill(-55, -55, 1, 2, -4, -4, 'metal')
  for (const [x, dz] of [[-48, 6], [-42, -7]]) {
    fill(x, x, 1, 2, dz, dz, 'metal')
    fill(x - 1, x + 1, 3, 3, dz - 1, dz + 1, 'quartz')
  }
  fill(-45, -43, 1, 1, 1, 3, 'metal')
  // Half steps up to the top deck.
  for (let i = 0; i < 12; i++) {
    const x = DECK.x1 + i - 1
    const h = (i + 1) / 2
    if (h >= 1) fill(x, x, 1, Math.floor(h), -2, 2, i % 4 < 2 ? 'smoothstone' : 'grayconcrete')
    if (h % 1) fill(x, x, Math.floor(h) + 1, Math.floor(h) + 1, -2, 2, 'stoneslab')
    for (const dz of [-3, 3]) fill(x, x, Math.max(1, Math.floor(h)), Math.floor(h) + 2, dz, dz, 'stonebricks')
  }
  // The top deck: round, ringed like a target, a rail all round.
  for (let x = -R; x <= R; x++) for (let dz = -R; dz <= R; dz++) {
    const d = Math.hypot(x, dz)
    if (d > R) continue
    const ring = Math.floor(d)
    put(x, TOP - 1, dz, ring === 6 || ring === 14 ? 'yellowconcrete' : ring > 17 ? 'grayconcrete' : (x + dz) % 2 ? 'smoothstone' : 'lightgrayconcrete')
    if (d <= R - 1.2) continue
    put(x, TOP - 2, dz, 'metal')
    if (x < 0 && Math.abs(dz) <= 2) continue
    // (Open to the glass balcony.)
    if (x > 0 && Math.abs(dz) <= 2) continue
    put(x, TOP, dz, 'stonebricks')
    put(x, TOP + 1, dz, 'stonefence')
    if ((x * 3 + dz * 5) % 11 === 0) put(x, TOP + 2, dz, 'redstonelamp')
  }
  for (let x = 21; x <= 25; x++) for (let dz = -3; dz <= 3; dz++) {
    if (Math.hypot(x, dz) <= R) continue
    const side = x === 25 || Math.abs(dz) === 3
    put(x, TOP - 1, dz, Math.abs(dz) === 3 ? 'metal' : 'glass')
    if (side) put(x, TOP, dz, 'glass')
  }
  for (const [x, dz] of BOXES) fill(x, x + 1, TOP, TOP + 1, dz, dz + 1, 'metal')
  // The mast, red and white.
  for (let y = TOP; y <= TOP + 22; y++) for (let x = -1; x <= 1; x++) for (let dz = -1; dz <= 1; dz++) {
    if (!mastAt(x, dz) || (y > TOP + 3 && (x !== 0) === (dz !== 0) && (x || dz)) || (y > TOP + 14 && (x || dz))) continue
    put(x, y, dz, y % 4 < 2 ? 'redconcrete' : 'whiteconcrete')
  }
  put(0, TOP + 23, 0, 'glowstone')
}

// The city down there, and the hole in the middle of its park.
export function makeBelow(B) {
  const c = makeCity(B, S, [])
  c.g.position.y = -LOW * B
  c.low.visible = true
  // (Bigger windows: you see them from far away.)
  c.mat.map.repeat.set(1, 3)
  const flat = (r, y, color) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r * B, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, fog: false }))
    m.position.set(HOLE.x * B, (Y + HOLE.y + y) * B, (S + 0.5) * B)
    return m
  }
  const hole = new THREE.Group()
  hole.name = 'gf-park-hole'
  const rim = flat(HOLE.r + 2, 0.5, 0xc88a1c)
  hole.add(flat(HOLE.r + 9, 0.3, 0x16301a), rim, flat(HOLE.r, 0.7, 0x050304))
  hole.visible = false
  // The tower itself, down to the street.
  const wall = new THREE.MeshLambertMaterial({ color: 0x3a3e48 })
  const tall = STREET + LOW
  const post = (w, x, top) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, tall * B, w * B), wall)
    m.position.set(x * B, (Y + top - tall / 2) * B, (S + 0.5) * B)
    return m
  }
  return { ...c, hole, rim, tower: [post(17, -43.5, -1), post(26, 0.5, TOP - 2)] }
}

// ---- What's hidden ----
export const ECHO_EXTRAS = {
  coins: [[-52.5, S + 6.5, 1], [-40.5, S + 7.5, 1], [-46.5, S - 6.5, 1], [-0.5, S - 16.5, TOP], [0.5, S + 17.5, TOP], [16.5, S - 5.5, TOP]],
  boxes: [[-51.5, S - 7.5, 1], [-33.5, S + 7.5, 1], [-13.5, S - 12.5, TOP], [13.5, S + 12.5, TOP]],
  ambush: [],
  mini: [],
}
