// Gets the graphics card ready for things that first show up in the middle
// of a fight (2026-12-22 lag hunt): the first zombie taken down froze the
// game for 0.4 seconds, and a hat, a cape or some loot for up to 0.1 each.
// The card prepares a "shader" the first time each kind of surface is drawn
// - and three.js throws it away again when the last one goes, so it froze
// again and again. One hidden copy of each kind, kept for the whole run,
// stops both. BuildSurvival._warmShaders adds it before it compiles.
// Some cards only finish the job at the first real draw, so the kit is
// really drawn for its first DRAW_FRAMES frames, far below the world.
import * as THREE from 'three'
import { makeHat } from './FunnyZombies.js'
import { beamGeometry, beamMaterial } from './LootFx.js'

const DRAW_FRAMES = 5

export function makeWarmKit(surv) {
  const g = new THREE.Group()
  g.name = 'warm-kit'
  g.position.y = -5000
  const box = new THREE.BoxGeometry(0.01, 0.01, 0.01)
  // (The shape counts too: one without normals gets a shader of its own.)
  const add = (mat, geo = box) => g.add(new THREE.Mesh(geo, mat))
  // Loot: coins, gems, bullets, power-ups (ZombieLoot._mesh).
  add(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, roughness: 0.35, metalness: 0.4 }))
  // A rare drop's beam of light (LootFx.js).
  const beam = beamGeometry()
  add(beamMaterial(), beam)
  // A hat (a cape's the same kind), and the same see-through (as it fades).
  const hat = makeHat('party')
  if (hat) g.add(hat)
  add(new THREE.MeshLambertMaterial({ color: 0xffffff }))
  add(new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true }))
  // Plain glowing boxes: things carried or dropped, in the fog and not.
  add(new THREE.MeshBasicMaterial({ color: 0xffffff }))
  add(new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }))
  // A zombie's body lying there: its own see-through copy of the skin
  // (SurvivalCorpses._spawnCorpse).
  const body = surv._zBatch?.template.clone()
  if (body) {
    body.traverse((o) => {
      if (!o.isMesh) return
      const mats = [].concat(o.material).map((m) => {
        const c = m.clone()
        c.transparent = true
        return c
      })
      o.material = mats.length === 1 ? mats[0] : mats
      o.userData.shared = true
    })
    g.add(body)
  }
  // A zombie's name tag.
  const c = document.createElement('canvas')
  c.width = c.height = 4
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }))
  g.add(tag)
  // Smoke and sparks (PlayFx.js): the same, but the fog hides them.
  g.add(new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })))
  // Something dropped on the ground (PlayDrops.js): cut out, not see-through.
  g.add(new THREE.Sprite(new THREE.SpriteMaterial({ map, alphaTest: 0.5 })))
  // Third person: your own body, and the gun it holds (HeldWeapon.js).
  add(new THREE.MeshStandardMaterial({ map, roughness: 0.9 }))
  add(new THREE.MeshStandardMaterial({ map, roughness: 0.9, alphaTest: 0.5 }))
  add(new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide }))
  add(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }))
  // Our own guns are painted corner by corner (GunKit.js), with a picture
  // and without; in somebody's hands they're plain like this (HeldWeapon.js).
  const painted = new THREE.BoxGeometry(0.01, 0.01, 0.01)
  painted.setAttribute('color', new THREE.BufferAttribute(new Float32Array(painted.attributes.position.count * 3).fill(1), 3))
  add(new THREE.MeshLambertMaterial({ map, vertexColors: true }), painted)
  add(new THREE.MeshLambertMaterial({ vertexColors: true }), painted)
  // Drawn even though it's nowhere near the view, then hidden for good.
  g.traverse((o) => { o.frustumCulled = false })
  let left = DRAW_FRAMES
  tag.onBeforeRender = () => { if (--left <= 0) g.visible = false }
  g.userData.box = box
  g.userData.beam = beam
  g.userData.painted = painted
  g.userData.map = map
  return g
}

export function dropWarmKit(g) {
  if (!g) return
  g.removeFromParent()
  g.traverse((o) => {
    if (o.isMesh || o.isSprite) for (const m of [].concat(o.material)) m.dispose()
  })
  g.userData.box.dispose()
  g.userData.beam.dispose()
  g.userData.painted.dispose()
  g.userData.map.dispose()
}
