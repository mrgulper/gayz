// The Gold Fog, Chapter 5 Mission 9 (2026-12-26): the First Gem's court
// (EverybodyDown.js). Through the gates, down a passage, and there it is: a
// round old court with a great bell hung over the middle, and at its far end
// the First Gem itself, as big as a house, with a crack in it.
// x along, dz across from the middle. No ceiling.
import * as THREE from 'three'
import { STORY_Y } from './StoryHeight.js'

const Y = STORY_Y
export const GATE_Z = 5700
export const COURT = { x: 30, half: 22 }
export const GATE_START = [-55.5, GATE_Z + 0.5]
export const STONE_AT = [-13.5, GATE_Z + 0.5]
export const PICK_AT = [-14.5, GATE_Z - 3.5]
// The bell: its middle's height, and how high your feet have to be.
export const BELL = { x: 0.5, z: GATE_Z + 0.5, y: 14.6, feet: 11.5, r: 2.8 }
export const CRACK_X = 31
export const GATE_OUT = [42.5, GATE_Z + 0.5]
// Where they come from, round the edge: x, dz.
export const EDGES = [[-25, -13], [-25, 13], [-13, -20], [-13, 20], [7, -20], [7, 20], [19, -18], [19, 18], [27, -9], [27, 9], [-28, 0], [26, 0]]
// Where the fog's clouds hang (x, dz), and how high.
export const CLOUDS = [[-19, -10], [18, 11], [17, -11]]
export const CLOUD_Y = 12.5
// Broken pillars to get behind: x, dz, height.
export const PILLARS = [[-7, -14, 4], [-8, 13, 5], [9, -7, 3], [8, 7, 4], [22, -4, 3], [21, 4, 5], [-20, 4, 3]]

export const inCourt = (x, dz) => Math.abs(x) <= COURT.x && Math.abs(dz) <= COURT.half && Math.abs(x) + Math.abs(dz) <= 43
const jag = (x, dz) => (((x * 7 + dz * 11) % 5) + 5) % 5
const wall = (x, y, dz) => {
  const v = (((x * 3 + dz * 2 + y * 5) % 23) + 23) % 23
  if (v === 7 && y % 4 === 1) return 'pearlescentfroglight'
  return v < 4 ? 'gold' : v % 4 === 0 ? 'cobbleddeepslate' : v % 5 === 0 ? 'blackstone' : 'deepslate'
}
const floor = (x, dz) => {
  const d = Math.hypot(x, dz)
  if (d < 3) return 'gold'
  if (Math.abs(d - 9) < 0.6 || Math.abs(d - 17) < 0.6) return 'gold'
  if (Math.abs(dz) <= 1) return 'smoothquartz'
  return (x * 5 + dz * 3) % 11 === 0 ? 'rawgoldblock' : (x + dz) % 2 ? 'polishedandesite' : 'smoothstone'
}

export function buildGate(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, GATE_Z + dz, id)
  const { x: W, half: H } = COURT
  // The passage in.
  for (let x = -61; x < -W; x++) for (let dz = -5; dz <= 5; dz++) {
    if (Math.abs(dz) === 5 || x === -61) for (let y = 0; y <= 9 + jag(x, dz); y++) put(x, y, dz, wall(x, y, dz))
    else put(x, 0, dz, Math.abs(dz) < 2 ? 'gold' : 'smoothquartz')
    if (Math.abs(dz) === 4 && x % 8 === 0) {
      for (let y = 1; y <= 3; y++) put(x, y, dz, 'quartzpillar')
      put(x, 4, dz, 'glowstone')
    }
  }
  // The court, and its wall.
  for (let x = -W - 2; x <= W; x++) for (let dz = -H - 2; dz <= H + 2; dz++) {
    if (inCourt(x, dz)) {
      put(x, 0, dz, floor(x, dz))
      continue
    }
    // (The passage's mouth.)
    if (x < -W && Math.abs(dz) <= 4) {
      put(x, 0, dz, 'smoothquartz')
      continue
    }
    let near = false
    for (let ox = -2; ox <= 2 && !near; ox++) for (let oz = -2; oz <= 2 && !near; oz++) near = inCourt(x + ox, dz + oz)
    if (near) for (let y = 0; y <= 12 + jag(x, dz); y++) put(x, y, dz, wall(x, y, dz))
  }
  // The far side: the gem's wall, with the crack in it.
  for (let dz = -H - 2; dz <= H + 2; dz++) for (let x = CRACK_X; x <= CRACK_X + 2; x++) for (let y = 0; y <= 17 + jag(x, dz); y++) {
    if (Math.abs(dz) <= 2 && y > 0 && y <= 7 - Math.abs(dz)) continue
    put(x, y, dz, y > 0 && Math.abs(dz) <= 3 && y <= 9 ? 'gold' : (x + y * 2 + dz * 3) % 7 === 0 ? 'pearlescentfroglight' : (y + dz) % 3 ? 'yellowstainedglass' : 'gold')
  }
  for (let x = CRACK_X + 3; x <= 47; x++) for (let dz = -4; dz <= 4; dz++) for (let y = 0; y <= 9; y++) {
    if (!y) put(x, 0, dz, 'gold')
    else if (Math.abs(dz) === 4 || y === 9 || x === 47) put(x, y, dz, (x + y + dz) % 3 ? 'smoothquartz' : 'pearlescentfroglight')
  }
  // The arch the bell hangs from.
  for (const s of [-1, 1]) for (let y = 1; y <= 21; y++) for (const x of [0, 1]) for (const o of [0, 1]) put(x, y, s * 20 + (s > 0 ? o - 1 : o), y % 7 === 0 ? 'gold' : 'quartzpillar')
  for (let dz = -20; dz <= 20; dz++) for (const x of [0, 1]) put(x, 21, dz, dz % 5 ? 'smoothquartz' : 'gold')
  // Broken pillars.
  for (const [x, dz, h] of PILLARS) for (const ox of [0, 1]) for (const oz of [0, 1]) for (let y = 1; y <= h - ((ox + oz) % 2); y++) put(x + ox, y, dz + oz, y === 1 ? 'gold' : 'quartzpillar')
  for (const [x, dz] of [[-24, -7], [-23, 8], [13, -17], [14, 17], [25, 13]]) {
    put(x, 1, dz, 'crate')
    put(x + 1, 1, dz, 'barrel')
  }
  // The stone.
  for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) put(-14 + ox, 0, oz, ox || oz ? 'gold' : 'redstoneblock')
  put(-14, 1, 0, 'quartz')
}
// What shuts the crack.
export const CRACK_CELLS = [-2, -1, 0, 1, 2].flatMap((dz) => Array.from({ length: 7 - Math.abs(dz) }, (_, i) => [CRACK_X, i + 1, GATE_Z + dz, 'invisible']))

// ---- What stands in it ----

// The great bell, its middle at 0, about 4 wide.
export function makeBell() {
  const g = new THREE.Group()
  const gold = new THREE.MeshLambertMaterial({ color: 0xe0ac2c, emissive: 0x5a3c06, side: THREE.DoubleSide })
  const deep = new THREE.MeshLambertMaterial({ color: 0x8a6414, emissive: 0x2e1f04 })
  const shape = [[0.3, 2.1], [0.9, 2], [1.25, 1.4], [1.4, 0.2], [1.7, -1], [2.1, -1.6]].map(([x, y]) => new THREE.Vector2(x, y))
  g.add(new THREE.Mesh(new THREE.LatheGeometry(shape, 28), gold))
  for (const [r, y] of [[2.1, -1.6], [1.45, 0.1], [1.2, 1.5]]) {
    const o = new THREE.Mesh(new THREE.TorusGeometry(r, 0.13, 8, 28).rotateX(Math.PI / 2), deep)
    o.position.y = y
    g.add(o)
  }
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), deep)
  tongue.position.y = -1.7
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4.4, 8), deep)
  rope.position.y = 4.2
  g.add(tongue, rope)
  g.name = 'gf-great-bell'
  return g
}

// A cloud of the fog, with eyes: 3 wide, looking along +z.
export function makeCloud() {
  const g = new THREE.Group()
  const fog = new THREE.MeshBasicMaterial({ color: 0xb07a1e, transparent: true, opacity: 0.72, depthWrite: false, fog: false })
  const eye = new THREE.MeshBasicMaterial({ color: 0xfff0a8, fog: false })
  for (const [x, y, z, r] of [[0, 0, 0, 1.35], [-1.2, -0.2, 0, 0.95], [1.25, -0.1, 0.1, 1], [0.3, 0.8, -0.2, 0.9], [-0.6, 0.6, 0.3, 0.8]]) {
    const o = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), fog)
    o.position.set(x, y, z)
    g.add(o)
  }
  for (const s of [-1, 1]) {
    const o = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), eye)
    o.position.set(s * 0.5, 0.15, 1.25)
    o.scale.y = 1.4
    o.rotation.z = s * -0.35
    g.add(o)
  }
  g.name = 'gf-fog-cloud'
  return g
}

const spot = (list) => list.map(([x, dz]) => [x + 0.5, GATE_Z + dz + 0.5, 1])
export const GATE_EXTRAS = {
  coins: spot([[-59, 3], [-44, -3], [-34, 3], [-27, -14], [-15, 19], [-2, -17], [12, 19], [24, -14], [28, 11], [-22, 14]]),
  boxes: spot([[-50, 3], [-39, -3], [-26, 15], [15, -19], [28, -12]]),
  mini: [],
}
