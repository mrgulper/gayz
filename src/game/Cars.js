// Cars you can drive (2026-12-24, Gaymi: "could we also make cars actually
// drivable instead of those models" - picked: Survival, the story's towns
// and the Deathmatch maps).
//
// - A parked car is still built from blocks (Map3Generator, DeathmatchMaps,
//   Brightwell...: a concrete body two wide with a black-glass cabin on
//   top, found by its shape - CarAlarms.findCar). Look at one close by and
//   press Use or right-click: its blocks go and a real car with doors,
//   seats, a steering wheel and turning front wheels stands there in the
//   same colour, with you at the wheel.
// - It drives like the go-kart (GoKart.js runs both): heavier, faster,
//   wider turns, and your view turns with it. Jump honks. It runs zombies
//   over harder. Get out and it stays where you left it; the last
//   LOT_MAX + 1 you drove stay in the world.
// - Garage parts (CarGarage.js) work on cars too, in normal runs.
// - Deathmatch: the block car grows back like any broken block
//   (DeathmatchBlocks), your car is gone when you die or the round ends,
//   and it rams people like a kart does (DeathmatchKarts).
// - Online: the blocks go for everyone and the others see your car
//   (`veh`, kind 'c' with its colour) and can ride along (RemoteRides).
// All the numbers are guesses.
import * as THREE from 'three'
import { BLOCK_BY_ID } from './BlockTypes.js'
import { carBlocks, editBlocks } from './GodHand.js'

export const CAR_REACH = 4 // blocks from your eyes to the car
export const LOT_MAX = 2
// How a car drives (GoKart's numbers are the go-kart's).
export const CAR = { top: 19, reverse: 7, accel: 11, brake: 30, turn: 1.75, turnAt: 7, reach: 2.1, ram: 1.4, keep: 0.93, wheel: 0.38, eye: 1.36, side: 0.4, back: -0.12, out: 1.75 }
// Where the body touches things: [sideways, forwards] from its middle.
const SPOTS = [[0, 0], [0.75, 1.6], [-0.75, 1.6], [0.75, 0], [-0.75, 0], [0.75, -1.6], [-0.75, -1.6], [0, 1.6], [0, -1.6]]

export const CAR_COLORS = ['redconcrete', 'blueconcrete', 'whiteconcrete', 'grayconcrete', 'orangeconcrete', 'greenconcrete', 'blackconcrete', 'yellowconcrete', 'pinkconcrete', 'lightblueconcrete', 'limeconcrete', 'lightgrayconcrete', 'cyanconcrete', 'purpleconcrete', 'magentaconcrete', 'brownconcrete']

// The body's points in the world, turned by heading h.
export function carSpots(x, z, h) {
  const s = Math.sin(h)
  const c = Math.cos(h)
  return SPOTS.map(([a, b]) => [x + c * a + s * b, z - s * a + c * b])
}

// May cars be taken here? (Not in the party modes other than Deathmatch,
// nor Escape Rooms, eras, the Moon...)
function allowed(s) {
  if (!s.active || s.dead || s.spectating || s.escape || s.training || s.time?.away || s.moon?.on || s.ufo?.aboard) return false
  if (!s.party) return true
  const dm = s.party.ext
  if (!dm?.karts) return false
  return dm.pm.phase === 'play' && dm.hp.has(dm.pm.myId) && !dm._cam && !dm.noFire?.() && !dm.rules?.noBreak
}

// The parked block car `cam` looks at from close by, or null.
// -> carBlocks' { x, y, z, w, d, world } with its `key` and colour `c`
export function aimedCar(s, cam) {
  if (!allowed(s) || !s.carAlarms) return null
  const B = s.B
  const from = cam.position
  const dir = cam.getWorldDirection(new THREE.Vector3())
  let last = ''
  for (let d = 0; d <= CAR_REACH; d += 0.1) {
    const x = Math.floor(from.x / B + dir.x * d)
    const y = Math.floor(from.y / B + dir.y * d)
    const z = Math.floor(from.z / B + dir.z * d)
    const key = `${x},${y},${z}`
    if (key === last) continue
    last = key
    if (!s.bm.getBlockAt(x, y, z)) continue
    return carAt(s, x, y, z)
  }
  return null
}

// The drivable car block (x, y, z) is part of, or null.
export function carAt(s, x, y, z) {
  const found = s.carAlarms.findCar(x, y, z)
  if (!found) return null
  const car = carBlocks(s, found.key.replaceAll(',', '_'))
  // Two wide and four or five long, nothing missing underneath: a car, and
  // not some roof with black glass on it.
  if (!car || Math.min(car.w, car.d) !== 2 || Math.max(car.w, car.d) < 4 || Math.max(car.w, car.d) > 5) return null
  const count = {}
  let body = 0
  for (const [, , , b] of car.world) {
    if (!/concrete$/.test(b)) continue
    body++
    count[b] = (count[b] || 0) + 1
  }
  if (body < car.w * car.d - 1) return null
  // The concrete goes on along both sides: the middle of a roof or floor.
  const long = car.d >= car.w
  const x0 = car.x - car.w / 2
  const z0 = car.z - car.d / 2
  const side = (off) => {
    let n = 0
    for (let i = 0; i < Math.max(car.w, car.d); i++) {
      if (/concrete$/.test(s.bm.getBlockAt(long ? x0 + off : x0 + i, car.y, long ? z0 + i : z0 + off) || '')) n++
    }
    return n > 2
  }
  if (side(-1) && side(2)) return null
  const main = Object.keys(count).sort((a, b) => count[b] - count[a])[0]
  return { ...car, key: found.key, c: Math.max(0, CAR_COLORS.indexOf(main)) }
}

// Takes the block car out of the world.
export function liftBlocks(s, car) {
  const alarms = s.carAlarms
  // Its alarm stops, and it never goes off again.
  alarms.silence(car.key)
  const dm = s.party?.ext
  if (dm?.karts && dm.blocks) {
    for (const [x, y, z] of car.world) dm.blocks._break(x, y, z, true, true)
  } else editBlocks(s, car.world.map(([x, y, z]) => ({ x, y, z, b: '' })))
}

// --- the model: facing +z, about 4.2 long, 1.9 wide, 1.8 tall ---

export function makeCar(B, c = 0) {
  const paint = BLOCK_BY_ID.get(CAR_COLORS[c] || CAR_COLORS[0])?.color ?? 0xb0302a
  const g = new THREE.Group()
  const body = new THREE.Group()
  g.add(body)
  const mats = new Map()
  const mat = (color, o = {}) => {
    const key = `${color}${JSON.stringify(o)}`
    if (!mats.has(key)) mats.set(key, new THREE.MeshLambertMaterial({ color, ...o }))
    return mats.get(key)
  }
  const P = mat(paint)
  const dark = mat(0x1c1d20)
  const trim = mat(0x2c2e33)
  const chrome = mat(0xc9ced4)
  const seat = mat(0x5a4636)
  const glass = mat(0x9fc6d8, { transparent: true, opacity: 0.22, depthWrite: false })
  const box = (w, h, d, m, x, y, z, parent = body) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
    o.position.set(x * B, y * B, z * B)
    parent.add(o)
    return o
  }
  // The floor, and the lower body round it with gaps for the wheels.
  box(1.5, 0.16, 4.0, trim, 0, 0.36, 0)
  box(1.86, 0.42, 1.42, P, 0, 0.56, 0)
  box(1.86, 0.42, 0.34, P, 0, 0.56, 1.92)
  box(1.86, 0.42, 0.34, P, 0, 0.56, -1.92)
  for (const z of [1.23, -1.23]) box(1.34, 0.42, 1.04, dark, 0, 0.56, z)
  // Bonnet and boot (over the wheels too), a stripe of trim along the side.
  box(1.86, 0.2, 1.42, P, 0, 0.87, 1.38)
  box(1.5, 0.05, 1.1, P, 0, 0.99, 1.36)
  box(1.86, 0.24, 1.0, P, 0, 0.89, -1.59)
  // Doors: thin, so there's room inside; a line between them, handles.
  for (const s of [-1, 1]) {
    box(0.09, 0.26, 1.78, P, s * 0.885, 0.9, -0.21)
    box(0.02, 0.6, 0.03, dark, s * 0.935, 0.73, -0.22)
    for (const z of [0.12, -0.72]) box(0.03, 0.04, 0.16, chrome, s * 0.94, 0.93, z)
    box(0.04, 0.05, 1.42, trim, s * 0.935, 0.42, 0)
    // Mirrors.
    box(0.13, 0.09, 0.06, P, s * 0.99, 1.07, 0.6)
    // Windows, and the posts between them.
    box(0.02, 0.62, 1.66, glass, s * 0.88, 1.35, -0.2)
    for (const z of [0.63, -0.24, -1.07]) box(0.07, 0.66, 0.07, P, s * 0.875, 1.35, z)
  }
  box(1.68, 0.6, 0.02, glass, 0, 1.35, 0.65)
  box(1.68, 0.6, 0.02, glass, 0, 1.35, -1.08)
  // The roof, dark lining under it.
  box(1.82, 0.08, 1.8, P, 0, 1.74, -0.22)
  box(1.74, 0.02, 1.72, trim, 0, 1.69, -0.22)
  // Inside: dashboard, wheel, two seats and a back bench.
  box(1.68, 0.16, 0.26, trim, 0, 0.97, 0.56)
  box(0.34, 0.09, 0.02, mat(0x7fe0a0, { emissive: 0x2f7a48 }), CAR.side, 1.0, 0.425)
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.17 * B, 0.022 * B, 8, 20), dark)
  wheel.position.set(CAR.side * B, 1.02 * B, 0.34 * B)
  wheel.rotation.x = -0.45
  body.add(wheel)
  box(0.32, 0.03, 0.03, dark, 0, 0, 0, wheel)
  for (const s of [-1, 1]) {
    box(0.6, 0.12, 0.55, seat, s * CAR.side, 0.72, -0.18)
    box(0.6, 0.5, 0.12, seat, s * CAR.side, 1.0, -0.5)
  }
  box(1.6, 0.12, 0.3, seat, 0, 0.72, -0.8)
  // Lights, grille, bumpers, plates, exhaust.
  const lamp = mat(0xfff3c4, { emissive: 0xb8a25a })
  const stop = mat(0xc8201c, { emissive: 0x6a0a08 })
  for (const s of [-1, 1]) {
    box(0.36, 0.16, 0.04, lamp, s * 0.68, 0.72, 2.1)
    box(0.34, 0.15, 0.04, stop, s * 0.7, 0.74, -2.1)
    box(0.12, 0.07, 0.04, mat(0xf08a24, { emissive: 0x5a2c06 }), s * 0.86, 0.59, 2.1)
  }
  box(0.92, 0.16, 0.04, dark, 0, 0.7, 2.1)
  for (const y of [0.66, 0.74]) box(0.88, 0.02, 0.05, chrome, 0, y, 2.105)
  box(1.9, 0.14, 0.14, chrome, 0, 0.42, 2.12)
  box(1.9, 0.14, 0.14, chrome, 0, 0.42, -2.12)
  for (const s of [-1, 1]) box(0.44, 0.13, 0.03, mat(0xf2d24a), 0, 0.53, s * 2.105)
  box(0.09, 0.08, 0.2, chrome, -0.6, 0.31, -2.12)
  // Wheels: the front ones turn when you steer.
  const wheels = []
  const steer = []
  for (const [x, z] of [[0.8, 1.23], [-0.8, 1.23], [0.8, -1.23], [-0.8, -1.23]]) {
    const hub = new THREE.Group()
    hub.position.set(x * B, CAR.wheel * B, z * B)
    g.add(hub)
    const w = new THREE.Group()
    hub.add(w)
    const tyre = new THREE.CylinderGeometry(CAR.wheel * B, CAR.wheel * B, 0.28 * B, 20)
    tyre.rotateZ(Math.PI / 2)
    w.add(new THREE.Mesh(tyre, dark))
    const rim = new THREE.CylinderGeometry(0.22 * B, 0.22 * B, 0.3 * B, 8)
    rim.rotateZ(Math.PI / 2)
    w.add(new THREE.Mesh(rim, chrome))
    box(0.31, 0.1, 0.1, trim, 0, 0, 0, w)
    box(0.305, 0.05, 0.4, trim, 0, 0, 0, w)
    wheels.push(w)
    if (z > 0) steer.push(hub)
  }
  g.rotation.order = 'YXZ'
  g.userData = { wheels, body, steer, wheel }
  return g
}
