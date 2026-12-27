// The Gold Fog (moved out of LastFog.js 2026-12-26): the long table in the
// middle of Brightwell's street, for the ends of Chapter 3 and Chapter 5
// (WayHome.js: longer, and with one very small chair).
import * as THREE from 'three'
import { STORY_Y } from './StoryHeight.js'
import { setCells } from './ManorPlace.js'

const Y = STORY_Y

// One long table down the middle of the street, dinner on it. x0-x1: its
// blocks, side: chairs on each side, tiny: a small chair by the end one.
export function layTable(part, { x0, x1, z, side, tiny = false }) {
  const F = part.F
  const cells = []
  for (let x = x0; x <= x1; x++) cells.push([x, 1, z])
  setCells(F, cells, 'oakplanks')
  const g = new THREE.Group()
  const mats = [0xf6f1e4, 0x7a5433, 0xffffff, 0xd98a4a, 0x5ac06a, 0xd94a4a, 0xffe27a, 0x9aa0a6].map((color) => new THREE.MeshLambertMaterial({ color }))
  const [cloth, wood, plate, pie, green, red, light, metal] = mats
  const mid = z + 0.5
  const seat = x1 + 2.1
  part._box(g, x1 - x0 + 1.1, 0.05, 1.12, cloth, (x0 + x1 + 1) / 2, Y + 2.03, mid)
  for (let i = 0; i < side; i++) {
    const x = x0 + 0.8 + i * 2.1
    for (const s of [-1, 1]) {
      part._box(g, 0.42, 0.04, 0.32, plate, x, Y + 2.08, mid + s * 0.33)
      part._box(g, 0.2, 0.12, 0.18, i % 2 ? pie : green, x, Y + 2.15, mid + s * 0.33)
      part._box(g, 0.7, 0.5, 0.6, wood, x, Y + 1.25, mid + s * 1.15)
    }
    part._box(g, 0.34, 0.24, 0.34, [pie, red, light, green][i % 4], x + 1, Y + 2.17, mid)
  }
  for (const x of [x0 - 0.9, seat]) {
    part._box(g, 0.7, 0.5, 0.7, wood, x, Y + 1.25, mid)
    part._box(g, 0.12, 1.2, 0.7, wood, x + (x < 0 ? -0.35 : 0.35), Y + 1.6, mid)
  }
  if (tiny) {
    // Long legs, a red cushion: she can just see over the table.
    const at = mid - 1.05
    for (const [ox, oz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) part._box(g, 0.07, 0.72, 0.07, wood, seat + ox, Y + 1.36, at + oz)
    part._box(g, 0.46, 0.08, 0.46, wood, seat, Y + 1.74, at)
    part._box(g, 0.38, 0.08, 0.38, red, seat, Y + 1.81, at)
    part._box(g, 0.07, 0.6, 0.46, wood, seat + 0.22, Y + 2.05, at)
  }
  // Her radio, by her plate.
  part._box(g, 0.34, 0.3, 0.2, metal, x0 + 0.2, Y + 2.2, mid + 0.2)
  part._box(g, 0.03, 0.4, 0.03, metal, x0 + 0.32, Y + 2.5, mid + 0.2)
  // Little flags over the street.
  for (let i = 0; i < 24; i++) part._box(g, 0.26, 0.3, 0.03, [red, light, green, plate][i % 4], -11.5 + i, Y + 5.2 - Math.sin(((i % 12) / 12) * Math.PI) * 0.7, mid)
  return part._add(g, 'gf-table')
}

// Someone in a chair at [x, z].
export function sitAt(part, g, [x, z], heading) {
  if (!g) return
  const B = part.F.B
  g.position.set(x * B, (Y + 0.92) * B, z * B)
  g.rotation.y = heading
  g.traverse((o) => {
    if (o.limbPivots) for (const leg of ['legL', 'legR']) o.limbPivots[leg].rotation.x = -1.45
  })
}
