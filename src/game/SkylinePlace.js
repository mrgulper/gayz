// The Gold Fog, Chapter 4 Mission 4 (2026-12-24): the tops of Lumen City's
// skyscrapers, sticking out of the gold fog (Skyline.js plays on them).
// West to east, along SKY_Z:
//   0 the mall's roof -> planks -> 1 water tanks -> the crane -> 2 a
//   building site -> the window cleaners' lift -> 3 a garden with a pool ->
//   the zip line -> 4 the helipad -> a fire ladder -> 5 the low roof ->
//   the ladder again -> 6 Captain Bell's.
// Blocks for the roofs; the city far below and around is meshes, only to
// look at. h: feet height on a roof (above STORY_Y). dz: from SKY_Z.
import * as THREE from 'three'
import { STORY_Y } from './GoldFogPlaces.js'

const Y = STORY_Y
export const SKY_Z = 2300
const S = SKY_Z
export const ROOFS = [
  { x0: -150, x1: -122, half: 9, h: 1, wall: 'brick' },
  { x0: -118, x1: -92, half: 10, h: 1, wall: 'grayconcrete' },
  { x0: -65, x1: -40, half: 10, h: 9, wall: 'lightgrayconcrete' },
  { x0: -36, x1: -8, half: 12, h: 23, wall: 'whiteconcrete' },
  { x0: 34, x1: 76, half: 19, h: 9, wall: 'grayconcrete' },
  { x0: 90, x1: 104, half: 9, h: 5, wall: 'brick' },
  { x0: 108, x1: 142, half: 11, h: 5, wall: 'lightgrayconcrete' },
]
// A glass balcony on the garden roof, over the street (for the fog hand).
export const BALCONY = { x0: -24, x1: -20, z0: S - 16, z1: S - 13, h: 23 }
const onBalcony = (p) => p.x >= BALCONY.x0 - 0.3 && p.x <= BALCONY.x1 + 1.3 && p.z >= BALCONY.z0 - 0.3 && p.z <= BALCONY.z1 + 1.3
const DEEP = 9 // how far down the walls are blocks
export const STREET = 34 // the streets, this far down

// Which roof is somebody at p standing over (and not far under), or -1.
export const roofOf = (p) => ROOFS.findIndex((r, i) => ((p.x >= r.x0 - 0.3 && p.x <= r.x1 + 1.3 && Math.abs(p.z - S - 0.5) <= r.half + 0.8) || (i === 3 && onBalcony(p))) && p.y > Y + r.h - 0.6 && p.y < Y + r.h + 7)

// Where you step on a ride, and off it: [x, z, h].
const CRANE = { x: -52.5, z: S - 6.5, top: 28 }
export const RIDES = [
  { id: 'crane', on: [-94.5, S + 0.5, 1], off: [-58.5, S + 5.5, 9], secs: 9, seat: 1.4 },
  { id: 'lift', on: [-41.5, S + 0.5, 9], off: [-33.5, S + 0.5, 23], secs: 10.5, seat: 1.2 },
  { id: 'zip', on: [-9.5, S + 0.5, 23], off: [37.5, S + 0.5, 9], secs: 4, seat: 0 },
]
export const CRANE_AT = CRANE
export const LIFT_X = -37.9
export const ZIP_WIRE = [[-8.5, 26.4], [36.5, 12]] // [x, height] of its ends

const ease = (k) => k * k * (3 - 2 * k)
const mix = (a, b, k) => a + (b - a) * k
// Feet at time t (0 to 1) of ride i: [x, z, h].
export function rideAt(i, t) {
  const { on, off } = RIDES[i]
  const k = Math.max(0, Math.min(1, t))
  if (i === 0) {
    // Up, round in a big swing, down.
    const turn = ease(Math.max(0, Math.min(1, (k - 0.2) / 0.62)))
    const a0 = Math.atan2(on[1] - CRANE.z, on[0] - CRANE.x)
    let a1 = Math.atan2(off[1] - CRANE.z, off[0] - CRANE.x)
    if (a0 - a1 > Math.PI) a1 += Math.PI * 2
    const r0 = Math.hypot(on[0] - CRANE.x, on[1] - CRANE.z)
    const r1 = Math.hypot(off[0] - CRANE.x, off[1] - CRANE.z)
    const a = mix(a0, a1, turn)
    const r = mix(r0, r1, ease(turn))
    const h = k < 0.25 ? mix(on[2], 15, ease(k / 0.25)) : k > 0.8 ? mix(15, off[2], ease((k - 0.8) / 0.2)) : 15
    return [CRANE.x + Math.cos(a) * r, CRANE.z + Math.sin(a) * r, h]
  }
  if (i === 1) {
    // On, up, stuck half way, up again, off.
    const x = k < 0.07 ? mix(on[0], LIFT_X, k / 0.07) : k > 0.93 ? mix(LIFT_X, off[0], (k - 0.93) / 0.07) : LIFT_X
    const h = k < 0.07 ? on[2] : k < 0.4 ? mix(on[2], 16, ease((k - 0.07) / 0.33)) : k < 0.64 ? 16 - Math.min(1, (k - 0.4) * 30) * 0.5 : k < 0.93 ? mix(15.5, off[2] + 0.05, ease((k - 0.64) / 0.29)) : off[2] + 0.05
    return [x, S + 0.5, h]
  }
  const e = k * k * (1.6 - 0.6 * k)
  return [mix(on[0], off[0], e), S + 0.5, mix(on[2] + 0.3, off[2] + 0.1, e) - Math.sin(e * Math.PI) * 1.6]
}
export const LIFT_STOP = [0.4, 0.64]

// The way off a roof's edge, gap by gap: plank tops, half a block at a time.
const plank = (x0, x1, h0, h1) => {
  const out = []
  const n = x1 - x0 + 1
  for (let i = 0; i < n; i++) {
    const top = Math.round((h0 + ((h1 - h0) * (i + 1)) / (n + 1)) * 2) / 2
    for (const dz of [-1, 0, 1]) out.push(top % 1 ? [x0 + i, Math.floor(top), S + dz, 'brickslab'] : [x0 + i, top - 1, S + dz, 'brick'])
  }
  return out
}
export const LADDER = [...plank(77, 89, 9, 5), ...plank(105, 107, 5, 5)]
// Holes in the parapets: [roof, east side?].
const WAYS = [[0, 1], [1, 0], [1, 1], [2, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]]
// Shut till the ladder comes down.
export const LADDER_GATE = [[76, 9], [90, 5], [104, 5], [108, 5]].flatMap(([x, h]) => [-1, 0, 1].flatMap((dz) => [0, 1].map((y) => [x, h + y, S + dz])))

// Where to stand with the scope (dz).
export const LOOKOUTS = [-6, 6]
// Little roofs nobody can get to but Penny: [x, z, h].
export const SKY_SACKS = [[-104.5, S - 21.5, 3], [-51.5, S + 22.5, 11], [-7.5, S - 24.5, 24], [58.5, S + 31.5, 11]]

export function buildSkyline(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  const fill = (x0, x1, y0, y1, z0, z1, id) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) put(x, y, z, id)
  }
  const FLOORS = ['graywool', 'grayconcrete', 'lightgrayconcrete', 'limewool', 'grayconcrete', 'graywool', 'smoothstone']
  ROOFS.forEach((r, i) => {
    const y = r.h - 1
    for (let x = r.x0; x <= r.x1; x++) for (let dz = -r.half; dz <= r.half; dz++) {
      const edge = x === r.x0 || x === r.x1 || Math.abs(dz) === r.half
      if (i !== 3 || edge || Math.abs(dz) > 6 || x > -12 || x < -26) put(x, y, dz, FLOORS[i])
      if (!edge) continue
      // The wall below, lit windows here and there.
      const along = x === r.x0 || x === r.x1 ? dz : x
      for (let d = 1; d <= DEEP; d++) put(x, y - d, dz, d % 3 && along % 4 ? ((along * 7 + d * 5 + i) % 11 === 0 ? 'glowstone' : 'tintedglass') : r.wall)
      const gate = WAYS.some(([n, east]) => n === i && (east ? x === r.x1 : x === r.x0)) && Math.abs(dz) <= 1
      if (gate || (i === 3 && dz === -12 && x > BALCONY.x0 && x < BALCONY.x1)) continue
      put(x, r.h, dz, r.wall)
      // (Higher round the low roof: they don't just walk off it at you.)
      if (i === 5 || along % 5 === 0) put(x, r.h + 1, dz, r.wall)
    }
  })
  // 0: the way up from the mall, air conditioners.
  fill(-148, -145, 1, 3, -3, 1, 'whiteconcrete')
  fill(-145, -145, 1, 2, -1, -1, 'limeconcrete')
  for (const [x, dz] of [[-138, -5], [-131, 5], [-127, -6]]) {
    fill(x, x + 2, 1, 1, dz, dz + 1, 'metal')
    fill(x, x + 2, 2, 2, dz, dz + 1, 'stoneslab')
  }
  for (let x = -121; x <= -119; x++) for (const dz of [0, 1]) put(x, 0, dz, 'spruceplanks')
  // 1: water tanks on legs.
  for (const [x, dz] of [[-112, -7], [-104, 6], [-98, -7]]) {
    for (const ox of [0, 3]) for (const oz of [0, 3]) fill(x + ox, x + ox, 1, 2, dz + oz - 1, dz + oz - 1, 'oakfence')
    fill(x, x + 3, 3, 5, dz - 1, dz + 2, 'darkoakplanks')
    fill(x + 1, x + 2, 6, 6, dz, dz + 1, 'spruceplanks')
  }
  // 2: a building site: steel, bricks, sacks; the crane's foot.
  for (const x of [-62, -55, -48]) for (const dz of [-8, 8]) fill(x, x, 9, 13, dz, dz, 'orangeconcrete')
  for (const dz of [-8, 8]) fill(-62, -48, 13, 13, dz, dz, 'orangeconcrete')
  for (const [x, dz, id] of [[-60, -3, 'brick'], [-46, 4, 'brick'], [-50, -4, 'spruceplanks'], [-44, -6, 'metal']]) {
    fill(x, x + 2, 9, 9, dz, dz + 1, id)
    fill(x, x + 1, 10, 10, dz, dz + 1, id)
  }
  fill(-54, -52, 9, 9, -8, -6, 'smoothstone')
  // 3: a garden, a pool with floats, sun beds.
  for (let x = -26; x <= -12; x++) for (let dz = -6; dz <= 6; dz++) {
    put(x, 21, dz, 'cyanconcrete')
    if (Math.abs(dz) === 6 || x === -26 || x === -12) put(x, 22, dz, 'quartz')
  }
  for (let x = BALCONY.x0; x <= BALCONY.x1; x++) for (let z = BALCONY.z0; z <= BALCONY.z1; z++) {
    put(x, 22, z - S, 'glass')
    if (x === BALCONY.x0 || x === BALCONY.x1 || z === BALCONY.z0) put(x, 23, z - S, 'glass')
  }
  for (const [x, dz] of [[-34, -10], [-34, 9], [-29, -10], [-29, 9], [-10, -10], [-10, 9], [-21, 10], [-16, -10]]) {
    put(x, 23, dz, 'terracotta')
    put(x, 24, dz, 'azalealeaves')
    put(x, 25, dz, x % 2 ? 'cherryleaves' : 'azalealeaves')
  }
  for (const [x, dz, c] of [[-24, 9, 'red'], [-19, 8, 'yellow'], [-24, -9, 'lightblue'], [-18, -9, 'pink']]) {
    fill(x, x + 1, 23, 23, dz, dz, `${c}wool`)
    put(x - 1, 23, dz, 'whitewool')
  }
  // 4: the helipad: a big H, vents to duck behind.
  for (let x = 45; x <= 65; x++) for (let dz = -10; dz <= 10; dz++) {
    const d = Math.hypot(x - 55, dz)
    if (d < 10.5 && d > 9) put(x, 8, dz, 'yellowconcrete')
    else if (d <= 9 && ((Math.abs(x - 55) >= 3 && Math.abs(x - 55) <= 4 && Math.abs(dz) <= 5) || (Math.abs(x - 55) < 3 && Math.abs(dz) <= 1))) put(x, 8, dz, 'whiteconcrete')
  }
  for (const [x, dz] of [[40, -13], [40, 12], [68, -13], [68, 12]]) {
    fill(x, x + 2, 9, 10, dz, dz + 1, 'metal')
    fill(x, x + 2, 11, 11, dz, dz + 1, 'stoneslab')
  }
  // (Two steps by the east wall: from up there you see the low roof well.)
  for (const dz of LOOKOUTS) fill(74, 75, 9, 9, dz - 2, dz + 2, 'spruceplanks')
  // 5: nothing much. 6: tents, a fire, a wall of beds.
  for (const [x, dz, c] of [[128, -7, 'red'], [134, -7, 'blue'], [128, 7, 'orange'], [134, 7, 'lime'], [138, -2, 'yellow']]) {
    for (let k = -1; k <= 1; k++) {
      put(x + k, 5, dz - 1, `${c}wool`)
      put(x + k, 5, dz + 1, `${c}wool`)
      put(x + k, 6, dz, `${c}wool`)
    }
  }
  for (const [x, dz] of [[124, 0], [125, 1], [123, 1], [124, 2]]) put(x, 5, dz, 'cobblestone')
  put(124, 5, 1, 'glowstone')
  // The little roofs.
  for (const [x, z, h] of SKY_SACKS) {
    const cx = Math.floor(x)
    const cz = Math.floor(z) - S
    fill(cx - 1, cx + 1, h - DEEP, h - 1, cz - 1, cz + 1, 'grayconcrete')
  }
  // The zip line's posts.
  for (const [[x, top], h] of [[ZIP_WIRE[0], 23], [ZIP_WIRE[1], 9]]) for (const dz of [-2, 2]) fill(Math.floor(x), Math.floor(x), h, Math.ceil(top) - 1, dz, dz, 'metal')
  for (const [x, y, z] of LADDER_GATE) fog._put(x, Y + y, z, 'redconcrete')
}

// ---- The city below, meshes only ----

// Dark towers out in the fog, their windows, the streets. `low` is only
// there while the fog thins (Skyline.js `look`).
// (z, roofs: round somewhere else, Mission 10's tower.)
export function makeCity(B, z = S, roofs = ROOFS) {
  const g = new THREE.Group()
  const low = new THREE.Group()
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')
  x.fillStyle = '#23262f'
  x.fillRect(0, 0, 64, 64)
  for (let i = 0; i < 8; i++) for (let k = 0; k < 8; k++) {
    x.fillStyle = (i * 5 + k * 3) % 13 === 0 ? '#e8c060' : (i + k) % 3 ? '#171a22' : '#2e3442'
    x.fillRect(i * 8 + 2, k * 8 + 2, 4, 5)
  }
  const map = new THREE.CanvasTexture(c)
  map.magFilter = THREE.NearestFilter
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(2, 6)
  const box = new THREE.BoxGeometry(B, B, B)
  const mat = new THREE.MeshLambertMaterial({ map })
  const at = (list, to) => {
    const m = new THREE.InstancedMesh(box, mat, list.length)
    const o = new THREE.Object3D()
    list.forEach(([px, py, pz, w, h, d], i) => {
      o.position.set(px * B, py * B, pz * B)
      o.scale.set(w, h, d)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    m.frustumCulled = false
    to.add(m)
  }
  // Around you, on both sides: some lower, some higher than the roofs.
  const near = []
  for (let i = 0; i < 26; i++) for (const s of [-1, 1]) {
    const w = 11 + ((i * 7) % 5)
    const top = -6 + ((i * 13 + (s > 0 ? 5 : 0)) % 34)
    const h = top + STREET
    near.push([-165 + i * 13.5, Y - STREET + h / 2, z + s * (44 + ((i * 11) % 17)), w, h, w])
  }
  // The rest of the buildings you're on, down to the street.
  for (const r of roofs) {
    const top = r.h - 1 - DEEP
    near.push([(r.x0 + r.x1 + 1) / 2, Y - STREET + (top + STREET) / 2, z + 0.5, r.x1 - r.x0 + 0.9, top + STREET, r.half * 2 + 0.9])
  }
  at(near, g)
  const far = []
  for (let i = 0; i < 24; i++) for (let k = 0; k < 3; k++) for (const s of [-1, 1]) {
    const h = 8 + ((i * 5 + k * 11) % 16)
    far.push([-170 + i * 15, Y - STREET + h / 2, z + s * (76 + k * 17), 10, h, 11])
  }
  at(far, low)
  const road = new THREE.Mesh(new THREE.PlaneGeometry(420 * B, 260 * B).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x1a1c22 }))
  road.position.set(-5 * B, (Y - STREET) * B, z * B)
  low.add(road)
  const lamp = []
  for (let i = 0; i < 46; i++) for (const s of [-1, 1]) lamp.push([-160 + i * 7, Y - STREET + 0.1, z + s * 27, 2, 0.1, 0.5])
  const dash = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: 0xc9a030 }), lamp.length)
  const o = new THREE.Object3D()
  lamp.forEach(([px, py, pz, w, h, d], i) => {
    o.position.set(px * B, py * B, pz * B)
    o.scale.set(w, h, d)
    o.updateMatrix()
    dash.setMatrixAt(i, o.matrix)
  })
  dash.frustumCulled = false
  low.add(dash)
  low.visible = false
  g.add(low)
  return { g, low, mat }
}

// ---- What's hidden ----
const spot = (i, x, dz) => [x + 0.5, S + dz + 0.5, ROOFS[i].h]
const onRide = (i, k) => {
  const [x, z, h] = rideAt(i, k)
  return [x, z, h]
}
export const SKY_EXTRAS = {
  coins: [spot(0, -136, 6), onRide(0, 0.45), spot(1, -115, 8), onRide(0, 0.66), onRide(1, 0.8), spot(3, -31, 0), onRide(2, 0.45), onRide(2, 0.75), spot(4, 73, 16), spot(6, 139, 8)],
  boxes: [spot(0, -148, 6), spot(1, -94, 8), spot(2, -42, 8), spot(3, -10, -6), spot(4, 36, -16), spot(5, 102, -7)],
  ambush: [[-103.5, S + 0.5, 4, 2, 1], [-30.5, S + 6.5, 4, 3, 23]],
  mini: [[-46.5, S - 0.5, 9]],
}
