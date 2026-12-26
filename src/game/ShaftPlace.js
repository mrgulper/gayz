// The Gold Fog, Chapter 5 Mission 1 (2026-12-25): the hole under the theme
// park, and the miners' old lift in it (GoingDown.js plays on it).
//   - The rim (x -86 to -15): the friends' camp, crates, lamps.
//   - The lift (the middle): a big wooden floor that never really moves.
//     The Shaft, a round wall of rock (meshes), slides up past it instead,
//     so nobody can fall off and zombies walk on plain blocks.
//   - The landing (x 15 to 92): the old mine at the bottom, east.
// A ring of rock stands round the lift with a gate each side; only the one
// you can use is open. Feet height 1 everywhere. dz: from LIFT_Z.
import * as THREE from 'three'
import { STORY_Y } from './StoryHeight.js'

const Y = STORY_Y
export const LIFT_Z = 3700
const S = LIFT_Z
export const RIM = { x0: -86, x1: -15, half: 15 }
export const DECK = 8 // the lift's floor: this far each way from the middle
const RING_R = 14
export const SHAFT_R = 12.4
export const LAND = { x0: 15, x1: 92, half: 13 }
export const LIFT_START = [-80.5, S + 0.5]
export const LEVER_AT = [2.6, S + 0.5]
export const MOTOR = [0, S] // the middle of its four blocks
export const LAND_END = [87.5, S + 0.5]
const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
const gate = (s) => span(13, 15).flatMap((r) => span(-2, 2).flatMap((dz) => span(1, 5).map((y) => [s * r, y, S + dz])))
const bridge = (s) => span(DECK + 1, 15).flatMap((r) => span(-2, 2).map((dz) => [s * r, 0, S + dz]))
const rail = (s) => span(-2, 2).map((dz) => [s * DECK, 1, S + dz])
// West (0) and east (1): what's shut, the way over, the rail over the gap.
export const GATES = [-1, 1].map(gate)
export const BRIDGES = [-1, 1].map(bridge)
export const RAILS = [-1, 1].map(rail)
export const onDeck = (p) => Math.abs(p.x - 0.5) < DECK + 1.2 && Math.abs(p.z - S - 0.5) < DECK + 1.2

export function buildShaft(fog) {
  const put = (x, y, dz, id) => fog._put(x, Y + y, S + dz, id)
  const fill = (x0, x1, y0, y1, z0, z1, id) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) put(x, y, z, id)
  }
  // The rim: trampled dirt, a fence, tents, crates of the friends' things.
  for (let x = RIM.x0; x <= RIM.x1; x++) for (let dz = -RIM.half; dz <= RIM.half; dz++) {
    const edge = x === RIM.x0 || Math.abs(dz) === RIM.half
    put(x, 0, dz, Math.abs(dz) <= 1 ? 'dirtpath' : (x * 7 + dz * 11) % 9 === 0 ? 'gravel' : (x * 3 + dz * 5) % 7 === 0 ? 'coarsedirt' : 'dirt')
    if (edge) {
      put(x, 1, dz, 'cobblestone')
      put(x, 2, dz, (x + dz) % 4 === 0 ? 'cobblestone' : 'oakfence')
      put(x, 3, dz, 'oakfence')
    }
  }
  const tent = (x, dz, c) => {
    for (let k = 0; k < 6; k++) for (const [w, y] of [[2, 1], [2, 2], [1, 3], [0, 4]]) for (const d of new Set([-w, w])) put(x + k, y, dz + d, k % 2 ? 'whitewool' : `${c}wool`)
    fill(x + 1, x + 4, 1, 1, dz, dz, 'haybale')
  }
  tent(-79, -10, 'red')
  tent(-69, 10, 'blue')
  tent(-56, -10, 'yellow')
  for (const [x, dz, h] of [[-62, 5, 2], [-61, 6, 1], [-48, -6, 2], [-47, -7, 1], [-40, 8, 2], [-39, 7, 1], [-39, 9, 3], [-30, -9, 2], [-29, -8, 1], [-24, 7, 2]]) fill(x, x, 1, h, dz, dz, h > 2 ? 'barrel' : 'crate')
  for (const x of [-74, -52, -34, -20]) for (const dz of [-4, 4]) {
    fill(x, x, 1, 4, dz, dz, 'oakfence')
    put(x, 5, dz, 'redstonelamp')
  }
  // A digger's bucket and a heap of what came up out of the hole.
  for (let x = -47; x <= -37; x++) for (let dz = 8; dz <= 13; dz++) {
    const h = Math.round(3.4 - Math.hypot((x + 42) / 1.9, dz - 11))
    if (h > 0) fill(x, x, 1, h, dz, dz, (x + dz) % 5 === 0 ? 'goldore' : 'gravel')
  }
  // The lift: planks on iron, a rail all round, a post and a lamp each corner.
  for (let x = -DECK; x <= DECK; x++) for (let dz = -DECK; dz <= DECK; dz++) {
    const edge = Math.abs(x) === DECK || Math.abs(dz) === DECK
    put(x, 0, dz, edge ? 'metal' : Math.abs(x) === Math.abs(dz) ? 'darkoakplanks' : x % 4 === 0 ? 'spruceplanks' : 'oakplanks')
    if (edge) put(x, 1, dz, 'metal')
  }
  for (const x of [-DECK, DECK]) for (const dz of [-DECK, DECK]) {
    fill(x, x, 1, 5, dz, dz, 'metal')
    put(x, 6, dz, 'sealantern')
  }
  // The motor's four blocks.
  fill(-1, 0, 1, 2, -1, 0, 'copperblock')
  // The ring of rock round it.
  for (let x = -RING_R - 1; x <= RING_R + 1; x++) for (let dz = -RING_R - 1; dz <= RING_R + 1; dz++) {
    const r = Math.hypot(x, dz)
    if (r < RING_R - 1 || r > RING_R + 1.2) continue
    for (let y = -7; y <= 15; y++) put(x, y, dz, (x * 5 + y * 3 + dz * 7) % 11 === 0 ? 'cobblestone' : (x + y * 2 + dz) % 5 === 0 ? 'andesite' : 'stone')
  }
  // The landing: a long low hall of dark rock on old timber.
  for (let x = LAND.x0; x <= LAND.x1; x++) for (let dz = -LAND.half; dz <= LAND.half; dz++) {
    const wide = x > 74 ? 5 : LAND.half - 2 - Math.round(1.5 * Math.sin(x * 0.31) + 1.5)
    if (Math.abs(dz) > wide + 1) continue
    const high = x > 74 ? 6 : 9
    if (Math.abs(dz) > wide || x === LAND.x1) {
      fill(x, x, 0, high, dz, dz, (x * 3 + dz) % 6 === 0 ? 'deepslategoldore' : (x + dz) % 3 ? 'deepslate' : 'cobbleddeepslate')
      continue
    }
    put(x, 0, dz, dz === -1 || dz === 1 ? 'oakplanks' : (x * 5 + dz * 3) % 8 === 0 ? 'gravel' : 'cobbleddeepslate')
    put(x, high, dz, (x + dz * 3) % 9 === 0 ? 'mossycobblestone' : 'deepslate')
    if (x % 12 === 0 && (Math.abs(dz) === wide || dz === 0)) {
      if (dz) fill(x, x, 1, high - 1, dz, dz, 'darkoaklog')
      else put(x, high - 1, 0, 'redstonelamp')
    } else if (x % 12 === 0) put(x, high - 1, dz, 'darkoakplanks')
  }
  // Mine carts left standing on the old track, tools, a hut.
  for (const [x, full] of [[26, true], [44, false], [63, true]]) {
    fill(x, x + 2, 1, 1, -1, 1, 'metal')
    fill(x, x + 2, 2, 2, -1, 1, full ? 'rawgoldblock' : 'gravel')
  }
  fill(50, 54, 1, 3, 6, 8, 'darkoakplanks')
  put(50, 2, 7, 'glass')
  for (const [x, dz] of [[33, -7], [34, -7], [33, -6], [57, -6], [58, -7], [70, 5]]) put(x, 1, dz, 'crate')
  // The first of the glow, at the very end.
  for (const [x, dz, id] of [[78, -4, 'cyanconcrete'], [81, 4, 'sealantern'], [84, -4, 'shroomlight'], [88, 4, 'sealantern'], [89, -3, 'sealantern']]) {
    put(x, 1, dz, 'whitewool')
    put(x, 2, dz, id)
  }
}

// ---- The rock sliding past ----

const TALL = 72
const TOP = -TALL / 2 - 2 // where its middle is while you're still up at the rim
const COLORS = [0x9a8468, 0x7a7070, 0x5a6478, 0x4a4470]

export class Shaft {
  constructor(B) {
    this.B = B
    this.g = new THREE.Group()
    this.g.name = 'gf-shaft'
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 512
    const q = c.getContext('2d')
    q.fillStyle = '#8a8a8a'
    q.fillRect(0, 0, 512, 512)
    // Rough blocks of rock, in rows that meet at the edges.
    let n = 7
    const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647
    for (let y = 0; y < 512; y += 32) for (let x = 0; x < 512; x += 32) {
      const v = 96 + Math.floor(rnd() * 80)
      q.fillStyle = `rgb(${v},${v},${v})`
      q.fillRect(x + 1, y + 1, 30, 30)
      q.fillStyle = `rgba(0,0,0,${0.15 + rnd() * 0.2})`
      q.fillRect(x + 1, y + 25, 30, 6)
    }
    this.map = new THREE.CanvasTexture(c)
    this.map.wrapS = this.map.wrapT = THREE.RepeatWrapping
    this.map.repeat.set(5, TALL / 16)
    this.map.colorSpace = THREE.SRGBColorSpace
    this.mat = new THREE.MeshLambertMaterial({ map: this.map, emissive: 0x2a241c, side: THREE.BackSide })
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(SHAFT_R * B, SHAFT_R * B, TALL * B, 28, 1, true), this.mat)
    this.g.add(wall)
    this._t = new THREE.Object3D()
    this._color = new THREE.Color()
    const wood = new THREE.MeshLambertMaterial({ color: 0x6a4a2a, emissive: 0x1c120a })
    const lamp = new THREE.MeshBasicMaterial({ color: 0xffb84a })
    const crystal = new THREE.MeshBasicMaterial({ color: 0x8a6aff })
    // Things on the wall: every one has its own height, and comes round again.
    this.sets = [
      this._set(new THREE.BoxGeometry(0.7 * B, 0.7 * B, 4.6 * B), wood, 32, (i) => ({ a: (i % 8) * (Math.PI / 4), h: Math.floor(i / 8) * 18, out: 0.4 })),
      this._set(new THREE.BoxGeometry(0.35 * B, 0.7 * B, 0.35 * B), lamp, 8, (i) => ({ a: i * 2.4 + 0.4, h: i * 9 + 4, out: 0.7 })),
      this._set(new THREE.OctahedronGeometry(0.7 * B).scale(0.7, 1.8, 0.7), crystal, 26, (i) => ({ a: i * 1.7, h: (i * 11.3) % TALL, out: 0.5, deep: true })),
    ]
    // The way you came: a round bit of sky, smaller and smaller.
    this.sky = new THREE.Mesh(new THREE.CircleGeometry(SHAFT_R * 0.9 * B, 28).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xdfe8ff, fog: false }))
    this.sky.position.y = 30 * B
    this.g.add(this.sky)
    // The line of gold the lift cuts open, on the north wall.
    this.vein = new THREE.Group()
    const gold = new THREE.MeshBasicMaterial({ color: 0xffc83a, fog: false })
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry((0.35 + ((i * 7) % 5) * 0.09) * B), gold)
      const a = -Math.PI / 2 + Math.sin(i * 0.9) * 0.16
      m.position.set(Math.cos(a) * (SHAFT_R - 0.3) * B, (i * 0.75 - 10) * B, Math.sin(a) * (SHAFT_R - 0.3) * B)
      this.vein.add(m)
    }
    this.vein.visible = false
    this.g.add(this.vein)
    this.set(0, 0, 0)
  }

  _set(geo, mat, n, at) {
    const mesh = new THREE.InstancedMesh(geo, mat, n)
    mesh.frustumCulled = false
    this.g.add(mesh)
    return { mesh, list: Array.from({ length: n }, (_, i) => at(i)) }
  }

  // down: how far you've gone (blocks). arrive: 0, up to 1 as the rock slides
  // off over your head at the bottom. deep: 0 to 1, how deep that is.
  set(down, arrive, deep) {
    const B = this.B
    const mid = Math.min(0, TOP + down) + arrive * (TALL + 4)
    this.g.visible = down > 0.01 && arrive < 1
    this.g.position.y = mid * B
    // (The texture and the rest go on from where the wall itself stops.)
    const past = Math.max(0, down + TOP)
    this.map.offset.y = -(past / 16) % 1
    const k = Math.min(0.999, Math.max(0, deep)) * (COLORS.length - 1)
    this.mat.color.set(COLORS[Math.floor(k)]).lerp(this._color.set(COLORS[Math.floor(k) + 1]), k % 1)
    const o = this._t
    for (const { mesh, list } of this.sets) {
      list.forEach((q, i) => {
        const h = ((q.h + past) % TALL) - TALL / 2
        const r = SHAFT_R - q.out
        o.position.set(Math.cos(q.a) * r * B, h * B, Math.sin(q.a) * r * B)
        o.rotation.set(0, -q.a, 0)
        o.scale.setScalar(q.deep && deep < 0.45 ? 0.0001 : 1)
        o.updateMatrix()
        mesh.setMatrixAt(i, o.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  dispose() {
    this.map.dispose()
  }
}

// ---- What's hidden ----
export const SHAFT_EXTRAS = {
  coins: [[-83.5, S + 12.5, 1], [-73.5, S - 12.5, 1], [-58.5, S + 12.5, 1], [-49.5, S - 12.5, 1], [-34.5, S + 12.5, 1], [-18.5, S - 12.5, 1], [23.5, S - 5.5, 1], [40.5, S + 5.5, 1], [56.5, S + 6.5, 1], [71.5, S - 5.5, 1]],
  boxes: [[-83.5, S - 12.5, 1], [-44.5, S - 11.5, 1], [-26.5, S + 11.5, 1], [35.5, S - 6.5, 1], [60.5, S - 5.5, 1]],
  ambush: [[-50, S + 1, 7, 3]],
  mini: [],
}
