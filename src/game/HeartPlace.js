// The Gold Fog, Chapter 5 Mission 10 (2026-12-26): inside the First Gem
// (WayHome.js), the very bottom of everything. A short crystal passage, then
// one big round cave with the broken heart in the middle. Round it, the four
// missing pieces and what's in the way of each:
//   blue  - in a whirl of fog that throws you out (Ice Dome)
//   green - on top of a tall pillar (Rocket)
//   red   - in the middle of melted gold (the gold boots)
//   white - in a lump of crystal (Comet)
// x along, dz across from the middle. No ceiling.
import * as THREE from 'three'
import { STORY_Y } from './StoryHeight.js'
import { makeFace } from './StormPlace.js'

const Y = STORY_Y
export const HEART_Z = 6000
export const CAVE_R = 27
export const HEART_START = [-46.5, HEART_Z + 0.5]
export const HEART = [0.5, HEART_Z + 0.5]
export const PIECES = [
  { id: 'blue', color: 0x3aa8ff, at: [-13.5, HEART_Z + 15.5], dy: 1, r: 5 },
  { id: 'green', color: 0x3aff8a, at: [14.5, HEART_Z - 13.5], dy: 11, r: 2 },
  { id: 'red', color: 0xff4a3a, at: [-13.5, HEART_Z - 13.5], dy: 1, r: 5.5 },
  { id: 'white', color: 0xf4fbff, at: [15.5, HEART_Z + 15.5], dy: 1, r: 2.6 },
]
// The doorways the voices call from: x, dz of the middle, which way out.
export const ARCHES = [[20, 0], [0, 20], [-20, 0], [0, -20]]
export const GIANT = [13.5, HEART_Z + 0.5]

const jag = (x, dz) => (((x * 7 + dz * 11) % 5) + 5) % 5
const wall = (x, y, dz) => {
  const v = (((x * 3 + dz * 2 + y * 5) % 23) + 23) % 23
  if (v === 7 && y % 3 === 1) return 'pearlescentfroglight'
  return v < 5 ? 'yellowstainedglass' : v % 4 === 0 ? 'gold' : v % 3 === 0 ? 'amethystblock' : 'smoothquartz'
}
const ground = (x, dz) => {
  const d = Math.hypot(x, dz)
  if (d < 2.6) return 'diamondblock'
  if (d < 4) return 'gold'
  if (Math.abs(d - 12) < 0.55) return 'gold'
  const v = Math.sin(x * 0.5 + dz * 0.3) + Math.sin(dz * 0.6 - x * 0.2)
  return v > 1.2 ? 'rawgoldblock' : v < -1.1 ? 'amethystblock' : 'smoothquartz'
}

export function buildHeart(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, HEART_Z + dz, id)
  for (let x = -52; x <= -CAVE_R + 1; x++) for (let dz = -4; dz <= 4; dz++) {
    if (Math.hypot(x, dz) <= CAVE_R) continue
    if (Math.abs(dz) === 4 || x === -52) for (let y = 0; y <= 8 + jag(x, dz); y++) put(x, y, dz, wall(x, y, dz))
    else put(x, 0, dz, Math.abs(dz) < 2 ? 'gold' : 'smoothquartz')
  }
  const R = CAVE_R
  for (let x = -R - 3; x <= R + 3; x++) for (let dz = -R - 3; dz <= R + 3; dz++) {
    const d = Math.hypot(x, dz)
    if (d <= R) put(x, 0, dz, ground(x, dz))
    else if (d <= R + 2.4 && !(x < 0 && Math.abs(dz) < 4)) for (let y = 0; y <= 14 + jag(x, dz) * 2; y++) put(x, y, dz, wall(x, y, dz))
  }
  // The pillar.
  for (let ox = -2; ox <= 2; ox++) for (let oz = -2; oz <= 2; oz++) for (let y = 1; y <= 10; y++) {
    const edge = Math.max(Math.abs(ox), Math.abs(oz))
    if (y < 9 && edge === 2) continue
    put(14 + ox, y, -14 + oz, y === 10 ? (edge === 2 ? 'gold' : 'smoothquartz') : 'quartzpillar')
  }
  // What the melted gold lies on.
  for (let ox = -6; ox <= 6; ox++) for (let oz = -6; oz <= 6; oz++) if (Math.hypot(ox, oz) <= 5.6) put(-14 + ox, 0, -14 + oz, 'gold')
  for (const [x, dz] of ARCHES) {
    const side = x === 0
    for (let k = -2; k <= 2; k++) for (let y = 1; y <= 5; y++) {
      if (Math.abs(k) < 2 && y < 5) continue
      put(side ? k : x, y, side ? dz : k, y === 5 ? 'gold' : 'quartzpillar')
    }
  }
}

// ---- What stands in it ----

// All it ever took, in one body: from the waist up, out of a heap of gold.
// { g, head, crown, hands: [{ g }], face, mats }: sizes in blocks, looking
// along -x (towards the way in).
export function makeGiant() {
  const g = new THREE.Group()
  const gold = new THREE.MeshLambertMaterial({ color: 0xffc531, emissive: 0x6a4406 })
  const deep = new THREE.MeshLambertMaterial({ color: 0xb87d14, emissive: 0x3a2404 })
  const lit = new THREE.MeshBasicMaterial({ color: 0xffe9a0, fog: false })
  const o3 = new THREE.Object3D()
  // Lumps of treasure on a ball of r: chests, bars, big coins.
  const heap = (parent, n, r, size, sy = 1, half = false) => {
    const shapes = [new THREE.BoxGeometry(1, 0.7, 0.8), new THREE.CylinderGeometry(0.55, 0.55, 0.2, 14), new THREE.IcosahedronGeometry(0.6, 1)]
    shapes.forEach((geo, k) => {
      const m = new THREE.InstancedMesh(geo, k === 1 ? gold : k ? deep : gold, n)
      for (let i = 0; i < n; i++) {
        const q = i * 3 + k
        const y = half ? (q + 0.5) / (n * 3) : 1 - (2 * (q + 0.5)) / (n * 3)
        const a = q * 2.4
        const w = Math.sqrt(1 - y * y)
        o3.position.set(Math.cos(a) * w * r, y * r * sy, Math.sin(a) * w * r)
        o3.rotation.set(a, q * 1.7, a * 0.5)
        o3.scale.setScalar(size * (0.75 + ((q * 7) % 5) * 0.14))
        o3.updateMatrix()
        m.setMatrixAt(i, o3.matrix)
      }
      m.frustumCulled = false
      parent.add(m)
    })
    const core = new THREE.Mesh(new THREE.SphereGeometry(r * 0.97, 24, 16), deep)
    core.scale.y = sy
    parent.add(core)
  }
  heap(g, 26, 5.6, 1.7, 0.42, true)
  const body = new THREE.Group()
  body.position.y = 4.6
  heap(body, 30, 3.5, 1.5, 1.15)
  g.add(body)
  const head = new THREE.Group()
  head.position.y = 10.6
  heap(head, 16, 2.1, 0.9)
  const face = makeFace()
  face.g.scale.setScalar(0.42)
  face.g.position.x = -1.7
  face.g.rotation.y = -Math.PI / 2
  face.mats[0].opacity = 0.75
  face.mats[1].opacity = face.mats[2].opacity = 1
  head.add(face.g)
  const crown = new THREE.Group()
  crown.position.y = 2.3
  crown.add(new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.55, 0.9, 24, 1, true), new THREE.MeshLambertMaterial({ color: 0xffd23a, emissive: 0x8a5c08, side: THREE.DoubleSide })))
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const p = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.2, 8), gold)
    p.position.set(Math.cos(a) * 1.65, 0.95, Math.sin(a) * 1.65)
    const o = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), lit)
    o.position.set(Math.cos(a) * 1.65, 1.65, Math.sin(a) * 1.65)
    crown.add(p, o)
  }
  head.add(crown)
  g.add(head)
  const hands = [-1, 1].map(() => {
    const h = new THREE.Group()
    heap(h, 9, 1.45, 0.8, 0.8)
    for (let i = -1; i <= 1; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.8, 0.75), gold)
      f.position.set(-1.7, -0.3, i * 0.95)
      h.add(f)
    }
    return { g: h }
  })
  g.name = 'gf-hunger-giant'
  return { g, body, head, crown, hands, face, mats: [gold, deep] }
}

// The broken heart: its middle, dull, waiting for four pieces.
export function makeHeart() {
  const g = new THREE.Group()
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.5), new THREE.MeshBasicMaterial({ color: 0x8a6a2a, fog: false }))
  core.scale.y = 1.35
  g.add(core)
  const slots = PIECES.map((o, i) => {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.62), new THREE.MeshBasicMaterial({ color: o.color, fog: false }))
    m.scale.y = 1.4
    m.position.set(Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7)
    m.visible = false
    g.add(m)
    return m
  })
  g.name = 'gf-heart'
  return { g, core, slots }
}

const spot = (list) => list.map(([x, dz]) => [x + 0.5, HEART_Z + dz + 0.5, 1])
export const HEART_EXTRAS = {
  coins: spot([[-49, 2], [-41, -2], [-34, 2], [-22, 8], [-21, -9], [4, 24], [6, -24], [24, 6], [23, -8]]),
  boxes: spot([[-50, -2], [-38, 2], [-9, 23], [9, -23], [24, 9]]),
  mini: [],
}
