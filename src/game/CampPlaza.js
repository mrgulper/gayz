// The camp's Plaza (2026-11-06, idea list 8): one booth along a
// camp wall holding stations, each opened with the Use key:
//
// - the Zombie Newspaper's newsstand (Newspaper.js),
// - the Lost & Found box (LostFound.js).
//
// Chess and Pinball (the old Camp Arcade) and the Claw Machine moved to the
// Minigames tab on 2026-12-11 (MiniBoards.js, MiniPinball.js, MiniClaw.js);
// the booth shrank from 8 blocks to 4 on 2026-12-12 so no empty spots are left.
//
// Owned by BuildCamp (`camp.plaza`), only in Play, built from its own
// meshes (nothing in the map changes) on the first free wall strip clear
// of the other booths. Walk up to a station: a prompt says what Use does.
// Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { findWallStrip, makeLabel } from './CampTrophies.js'
import { openNewspaper } from './Newspaper.js'
import { openLostFound, loadLost } from './LostFound.js'
import { glueStill } from './GlueStill.js'

export const WIDE = 4
const DEEP = 2
const USE_R = 1.7

// [id, a (along the wall), sign color]
const STATIONS = [
  ['news', -0.95, '#fff4c8'],
  ['lost', 0.95, '#ffd9a8'],
]

export class CampPlaza {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.stations = []
  }

  get B() {
    return this.camp.B
  }

  build(avoid = []) {
    if (this.group) return
    this.spot = findWallStrip(this.camp, WIDE, DEEP, avoid)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const box = (w, h, d, color, x, y, z, emissive = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), new THREE.MeshLambertMaterial({ color, emissive }))
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return m
    }
    // The booth: a back wall and a striped awning.
    box(WIDE, 3, 0.2, 0x6a4a2c, 0, 1.5, 0.1)
    for (let i = 0; i < WIDE; i++) box(1, 0.16, DEEP + 0.3, i % 2 ? 0xf2efe6 : 0x2e8a7a, -WIDE / 2 + 0.5 + i, 3.05, DEEP / 2)
    const sign = makeLabel(t('plazaSign'), 512, 44, '#ffe9a8')
    sign.scale.set(3.2 * B, 0.56 * B, 1)
    sign.position.set(0, 3.6 * B, (DEEP + 0.2) * B)
    g.add(sign)
    // Newsstand: a rack with a stack of papers.
    box(1.2, 1, 0.6, 0x3a5a8a, -0.95, 0.5, 0.6)
    box(1.0, 0.08, 0.5, 0xf4f0e2, -0.95, 1.04, 0.6)
    box(1.0, 0.6, 0.06, 0xf4f0e2, -0.95, 1.5, 0.32)
    // Lost & Found: a wooden crate with a lid.
    box(1.1, 0.8, 0.8, 0x9a6a3a, 0.95, 0.4, 0.7)
    box(1.2, 0.1, 0.9, 0x6a4422, 0.95, 0.85, 0.7)
    box(0.5, 0.2, 0.05, 0xffe08a, 0.95, 0.5, 1.12)
    this.stations = STATIONS.map(([id, a, color]) => {
      const lab = makeLabel(t(`plaza_${id}`), 384, 40, color)
      lab.scale.set(1.45 * B, 0.28 * B, 1)
      lab.position.set(a * B, 2.35 * B, 0.9 * B)
      g.add(lab)
      // Where you stand to use it, in world blocks.
      const c = Math.cos(this.spot.rot)
      const sn = Math.sin(this.spot.rot)
      const lz = 1.6
      return { id, x: this.spot.x + a * c + lz * sn, z: this.spot.z - a * sn + lz * c }
    })
    g.position.set(this.spot.x * B, 0, this.spot.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    glueStill(this, g)
  }

  // The station you're at (closest within USE_R).
  near() {
    if (!this.group) return null
    const p = this.camp.bm.tryMode.pos
    let best = null
    let bestD = USE_R
    for (const st of this.stations) {
      const d = Math.hypot(p.x - st.x, p.z - st.z)
      if (d < bestD && p.y < 3) {
        bestD = d
        best = st
      }
    }
    return best
  }

  // Use (BuildCamp.use). -> true when a station opened.
  use() {
    const st = this.near()
    if (!st) return false
    const s = this.camp.s
    // What it opened, kept for a test to look at.
    if (st.id === 'news') this.last = openNewspaper(s)
    else if (st.id === 'lost') this.last = openLostFound(s)
    return true
  }

  prompt(st) {
    if (st.id === 'lost') return t('plazaPrompt_lost', { n: loadLost().reduce((a, it) => a + it.n, 0) })
    return t(`plazaPrompt_${st.id}`)
  }

  dispose() {
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      o.material.map?.dispose?.()
      o.material.dispose()
    })
    this.group = null
    this.stations = []
    this.spot = null
  }
}
