// The crowds of You Are the Horde (HordeMode.js, 2026-12-25): townspeople,
// guards and the zombies they turn into, up to about 130 at once.
//
// Drawing was the slow part when this was tried out (a normal body is a lot
// of triangles), so:
// - every body of one look is drawn together, one InstancedMesh per body
//   part, like the plain zombies (SurvivalZombies._zombieBatch);
// - the bodies are the same soft clay ones with fewer steps round the edges
//   (buildTexturedCharacter's `steps`).
// The looks are painted here on a normal 64 x 64 skin, each one twice: as a
// person and as the zombie that person becomes, in the same (torn) clothes.
import * as THREE from 'three'
import { buildTexturedCharacter } from './MenuAvatar3D.js'
import { MOB_HEIGHT } from './PlayRules.js'

// The townspeople's looks, then the guards', then the General's.
export const LOOKS = [
  { skin: '#e8b48f', hair: '#5a371f', top: '#d8453f', legs: '#2f4c7d', shoes: '#2a2a30', sleeves: 5 },
  { skin: '#8e5b3c', hair: '#1c1411', top: '#f0bf35', legs: '#3a3f4b', shoes: '#e9e6df', sleeves: 5 },
  { skin: '#f0c7a3', hair: '#c98a3a', top: '#3f78d6', legs: '#6b4a2f', shoes: '#2a2a30', sleeves: 12 },
  { skin: '#c98f68', hair: '#2b2220', top: '#38a266', legs: '#22324f', shoes: '#8a2f2f', sleeves: 12 },
]
export const GUARD = { skin: '#e0ac86', hair: '#2b2220', top: '#2f4263', legs: '#222a38', shoes: '#15171c', sleeves: 12, helmet: '#4a5c78', vest: '#1c2430' }
export const GENERAL = { skin: '#d9a27c', hair: '#8d8d8d', top: '#5c6b39', legs: '#454f2c', shoes: '#15171c', sleeves: 12, helmet: '#a3262b', vest: '#454f2c', medals: true }
// You: easy to find in the crowd.
export const LEADER = { skin: '#e8b48f', hair: '#1c1411', top: '#8a4fd1', legs: '#2b2350', shoes: '#f0bf35', sleeves: 12 }

const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16)
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * k)))
  return `rgb(${c(n >> 16)}, ${c((n >> 8) & 255)}, ${c(n & 255)})`
}
const GREEN_SKIN = '#7ba655'

// One look as a skin object (what loadSkinTexture gives), painted here.
export function paintSkin(look, zombie = false) {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  let seed = 7
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  // A block of colour with a little grain, so it isn't flat plastic.
  const fill = (x, y, w, h, hex, k = 1) => {
    for (let i = x; i < x + w; i++) {
      for (let j = y; j < y + h; j++) {
        ctx.fillStyle = shade(hex, k * (0.94 + rand() * 0.12))
        ctx.fillRect(i, j, 1, 1)
      }
    }
  }
  const skin = zombie ? GREEN_SKIN : look.skin
  const dirty = zombie ? 0.72 : 1
  // A part's whole block: its top and bottom, then the four sides round it.
  const part = (u, v, w, h, d, hex, k = 1) => {
    fill(u + d, v, w * 2, d, hex, k)
    fill(u, v + d, 2 * (w + d), h, hex, k)
  }

  // Head: hair on top, at the back and round the sides, a face in front.
  part(0, 0, 8, 8, 8, skin)
  fill(8, 0, 8, 8, look.hair, dirty)
  fill(24, 8, 8, 6, look.hair, dirty)
  fill(0, 8, 8, 3, look.hair, dirty)
  fill(16, 8, 8, 3, look.hair, dirty)
  fill(8, 8, 8, 1, look.hair, dirty)
  const dot = (x, y, color, w = 1, h = 1) => {
    ctx.fillStyle = color
    ctx.fillRect(8 + x, 8 + y, w, h)
  }
  if (zombie) {
    dot(1, 3, '#f6f0b8', 2, 2)
    dot(5, 3, '#f6f0b8', 2, 2)
    dot(2, 4, '#2a2a18')
    dot(5, 4, '#2a2a18')
    dot(2, 6, '#2b1a1a', 4, 1)
    dot(3, 6, '#f3efe2')
  } else {
    dot(1, 4, '#ffffff', 2, 1)
    dot(5, 4, '#ffffff', 2, 1)
    dot(2, 4, '#2b2320')
    dot(5, 4, '#2b2320')
    dot(3, 6, '#7c3b30', 2, 1)
  }

  // Body, arms and legs.
  part(16, 16, 8, 12, 4, look.top, dirty)
  if (look.vest) {
    fill(16, 20, 24, 8, look.vest, dirty)
    fill(22, 21, 2, 1, '#e8c33c', dirty)
  }
  if (look.medals) for (const x of [21, 23, 25]) fill(x, 23, 1, 2, '#f0c531', dirty)
  fill(16, 30, 24, 1, look.legs, dirty * 0.7)
  for (const [u, v] of [[40, 16], [32, 48]]) {
    part(u, v, 4, 12, 4, skin)
    fill(u + 4, v, 4, 4, look.top, dirty)
    fill(u, v + 4, 16, Math.min(9, look.sleeves), look.top, dirty)
  }
  for (const [u, v] of [[0, 16], [16, 48]]) {
    part(u, v, 4, 12, 4, look.legs, dirty)
    fill(u, v + 13, 16, 3, look.shoes, dirty)
    fill(u + 8, v, 4, 4, look.shoes, dirty * 0.8)
  }
  // A zombie's clothes have holes with green showing through.
  if (zombie) {
    for (const [x, y, w, h] of [[21, 25, 2, 3], [26, 21, 1, 2], [33, 24, 3, 2], [45, 24, 2, 2], [37, 57, 2, 2], [5, 27, 2, 2], [21, 60, 1, 2], [20, 30, 3, 1]]) fill(x, y, w, h, GREEN_SKIN, 0.95)
  }

  // The outer layer: a fringe of hair, or a helmet.
  const cap = look.helmet || look.hair
  const deep = look.helmet ? 4 : 2
  fill(40, 0, 8, 8, cap, dirty)
  fill(32, 8, 8, deep, cap, dirty)
  fill(48, 8, 8, deep + (look.helmet ? 1 : 2), cap, dirty)
  fill(56, 8, 8, deep + (look.helmet ? 1 : 3), cap, dirty)
  fill(40, 8, 8, look.helmet ? 3 : 1, cap, dirty)
  if (!look.helmet) fill(40, 9, 3, 1, cap, dirty)
  else fill(40, 10, 8, 1, '#f0c531', dirty * 0.9)

  const texture = new THREE.CanvasTexture(canvas)
  texture.magFilter = THREE.NearestFilter
  texture.minFilter = THREE.NearestFilter
  texture.flipY = false
  texture.colorSpace = THREE.SRGBColorSpace
  return { texture, width: 64, height: 64, scale: 1, overlayParts: new Set(['head']), slim: false, look: null }
}

// Arms up and flapping (running for their life), out in front (a zombie) or
// holding a gun up. e.walk: how far through its step it is.
function pose(lp, e, kind, now) {
  const swing = Math.sin(e.walk) * Math.min(1, (e.speed || 0) / 2) * 0.75
  lp.legR.rotation.x = swing
  lp.legL.rotation.x = -swing
  lp.armR.rotation.z = 0
  lp.armL.rotation.z = 0
  if (kind === 'zombie') {
    const chomp = e.chomp > 0 ? Math.sin(Math.min(1, e.chomp / 0.3) * Math.PI) * 0.7 : 0
    lp.armR.rotation.x = -Math.PI / 2 - chomp + swing * 0.25
    lp.armL.rotation.x = -Math.PI / 2 - chomp - swing * 0.25
  } else if (kind === 'guard') {
    lp.armR.rotation.x = -Math.PI / 2
    lp.armL.rotation.x = -Math.PI / 2
    lp.armL.rotation.z = -0.35
  } else if (e.scared) {
    lp.armR.rotation.x = Math.PI + Math.sin(now * 16 + e.n) * 0.35
    lp.armL.rotation.x = Math.PI - Math.sin(now * 16 + e.n) * 0.35
  } else {
    lp.armR.rotation.x = -swing
    lp.armL.rotation.x = swing
  }
}

export class Crowd {
  // kind: 'zombie', 'person' or 'guard' (how they hold their arms).
  constructor(scene, B, skin, size, kind) {
    this.scene = scene
    this.B = B
    this.kind = kind
    this.size = size
    this.skin = skin
    const body = buildTexturedCharacter(skin, { steps: 1 })
    this.sc = (MOB_HEIGHT * B) / 32
    body.scale.setScalar(this.sc)
    if (kind === 'guard') {
      const gun = new THREE.Mesh(new THREE.BoxGeometry(1.6, 9, 2.4), new THREE.MeshStandardMaterial({ color: 0x23262e, roughness: 0.6 }))
      gun.position.set(-0.5, -14, 0.6)
      body.limbPivots.armR.add(gun)
    }
    this.body = body
    this.root = new THREE.Group()
    this.root.rotation.order = 'YXZ'
    this.root.add(body)
    this.parts = []
    body.traverse((o) => { if (o.isMesh) this.parts.push(o) })
    this.meshes = this.parts.map((p) => {
      const mesh = new THREE.InstancedMesh(p.geometry, p.material, size)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3).fill(1), 3)
      mesh.count = 0
      // They're all over the street: their bounds aren't worth keeping.
      mesh.frustumCulled = false
      scene.add(mesh)
      return mesh
    })
  }

  // list: { x, y, z (blocks, feet), yaw, walk, speed, flash, tip (0 standing
  // .. 1 flat on its back), scale }.
  draw(list, now) {
    const { root, body, B, sc } = this
    const n = Math.min(this.size, list.length)
    for (let i = 0; i < n; i++) {
      const e = list[i]
      root.position.set(e.x * B, e.y * B, e.z * B)
      root.rotation.set(-(e.tip || 0) * 1.45, e.yaw || 0, 0)
      root.scale.setScalar(e.scale || 1)
      body.position.y = 2 * sc + Math.abs(Math.cos(e.walk)) * Math.min(1, (e.speed || 0) / 3) * 0.7 * sc
      pose(body.limbPivots, e, this.kind, now)
      root.updateMatrixWorld(true)
      for (let p = 0; p < this.parts.length; p++) {
        const mesh = this.meshes[p]
        mesh.setMatrixAt(i, this.parts[p].matrixWorld)
        if (e.flash > 0) mesh.instanceColor.setXYZ(i, 1, 0.4, 0.4)
        else mesh.instanceColor.setXYZ(i, 1, 1, 1)
      }
    }
    for (const mesh of this.meshes) {
      if (!n && !mesh.count) continue
      mesh.count = n
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor.needsUpdate = true
    }
  }

  dispose() {
    for (const mesh of this.meshes) {
      this.scene.remove(mesh)
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh.dispose()
    }
    this.meshes = []
    this.skin.texture.dispose()
  }
}
