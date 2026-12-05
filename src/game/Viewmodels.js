import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'

// Every weapon's 3D model (2026-10-10, Gaymi picked each one: "for all the
// guns can we go on sketchfab and find high quality gun models that are
// free"). Real models from Sketchfab/CC Attribution makers, credited in
// public/models/weapons/CREDITS.txt and the Credits page. They replaced
// the Quaternius pack guns and the procedural box-built ones.
//
// The files were run through a pipeline before committing (Sketchfab GLB
// -> dedup/join -> base color textures 512px, every other texture 256px,
// webp -> meshopt): ~5 MB on disk and ~57 MB of texture memory for all of
// them (the old pack was ~133 MB - see the "GLB texture resolution" note in
// CLAUDE.md). Two files had extra parts cut there: the AK file carries three
// stacked versions (normal, gold, worn - only normal is kept) and the M1911
// came with a loose magazine lying beside it.
//
// Each model arrives in its own maker's units and facing. `rot` turns it so
// the muzzle points along -z with the top up (Euler, `order`), `len` is its
// length along z in game units (matched to the old guns' sizes so Try Map's
// arms and the camera still fit), and the gun's back sits a fifth of its
// length behind the origin - the same layout every old gun had, which
// BuildTryMode._findHandSpots and the Inventory pictures expect.
const H = Math.PI / 2
const WEAPON_MODELS = {
  // Blades are tipped up (`tilt`, radians) so they read as held, not
  // poking straight away from the camera.
  melee: { rot: [H, H, 0], len: 0.34, tilt: 0.75 },
  // The AK model's barrel is turned ~7 degrees off its stock - `yaw`
  // straightens it so it points where you aim.
  rifle: { rot: [0, H, 0], len: 0.95, yaw: 0.12 },
  pistol: { rot: [0, Math.PI, 0], len: 0.3 },
  revolver: { rot: [H, -H, 0], len: 0.36 },
  minigun: { rot: [0, H, 0], len: 0.8 },
  shotgun: { rot: [0, H, 0], len: 0.95 },
  awp: { rot: [0, -H, 0], len: 1.2 },
  // `drop`: small loose pieces left out, by where they sit in the model's
  // own coordinates. The flamethrower's little sight on top (a dark, shiny
  // glass pane in a solid frame on a base) covered the crosshair when aiming
  // (2026-10-12, "there's something on it when aiming but I really like
  // this model") - its three pieces go, the rest of the model stays.
  flamethrower: { rot: [0, Math.PI, 0], len: 0.9, drop: [[0, 0.294, -0.519], [0, 0.292, -0.516], [0, 0.273, -0.517]] },
  rocket: { rot: [0, -H, 0], len: 1.1 },
  // Its limbs and string are skinned to bones that only sit right once
  // its own animation has posed them (frame 0 = loaded and ready).
  crossbow: { rot: [0, H, 0], len: 0.8, pose: 0 },
  launcher: { rot: [0, Math.PI, 0], len: 0.75 },
  suppressedsmg: { rot: [0, Math.PI, 0], len: 0.7 },
  // The rail-gun model ships with no colors at all (one white material) -
  // painted gunmetal with a violet glow, the Void Ripper's look.
  voidripper: { rot: [0, 0, 0], len: 0.95, paint: { color: 0x2a2633, metalness: 0.75, roughness: 0.35, emissive: 0x5b2a99, emissiveIntensity: 0.12 } },
  gpmg: { rot: [0, -H, 0], len: 1.1 },
  tomahawk: { rot: [-H, 0, H], order: 'ZXY', len: 0.45, tilt: 0.9 },
}

// Weapons with no model file: built from blocks here instead.
const BUILT_MODELS = { boomerang: makeBoomerang, slingshot: makeSlingshot, lasso: makeLasso, bow: makeBow, chainsaw: makeChainsaw }

// The Boomerang (2026-11-29): a carved wooden V standing up (held like a
// blade, and its shape shows in the side-on pictures), a blue band painted
// near each tip. Its long arm points along -z like a gun's muzzle and its
// back end sits behind the origin like every other weapon, so the hands
// and the Inventory pictures fit it. A throw lays it flat (PlayThrow).
function makeBoomerang() {
  const group = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({ color: 0xb8743a, roughness: 0.75, metalness: 0 })
  const band = new THREE.MeshStandardMaterial({ color: 0x2f7fd6, roughness: 0.6, metalness: 0 })
  const elbow = new THREE.Vector3(0, 0.09, -0.02)
  const arm = (tip) => {
    const d = tip.clone().sub(elbow)
    const len = d.length()
    const tip2 = Math.atan2(-d.y, d.z)
    const piece = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.055, len + 0.05), wood)
    piece.position.copy(elbow).addScaledVector(d, 0.5)
    piece.rotation.x = tip2
    group.add(piece)
    const paint = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.06, 0.035), band)
    paint.position.copy(elbow).addScaledVector(d, 0.8)
    paint.rotation.x = tip2
    group.add(paint)
  }
  arm(new THREE.Vector3(0, -0.03, -0.3))
  arm(new THREE.Vector3(0, -0.06, 0.09))
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false
      o.frustumCulled = false
    }
  })
  return group
}

// The Slingshot (2026-11-29, ten ideas batch 2): a wooden Y held upright
// like a pistol grip, its fork pointing up and a little forward, a dark
// rubber band between the tips pulled back to a leather pouch with a
// pebble in it. Its front (the fork) is along -z like a gun's muzzle and
// the pouch sits behind the origin, so the hands and pictures fit it.
function makeSlingshot() {
  const group = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a6232, roughness: 0.8, metalness: 0 })
  const band = new THREE.MeshStandardMaterial({ color: 0x3a2a24, roughness: 0.9, metalness: 0 })
  const pouch = new THREE.MeshStandardMaterial({ color: 0x6e4a2c, roughness: 0.9, metalness: 0 })
  const stone = new THREE.MeshStandardMaterial({ color: 0x8c8c88, roughness: 0.95, metalness: 0 })
  const box = (w, h, d, mat, x, y, z, rx = 0, rz = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    m.position.set(x, y, z)
    m.rotation.set(rx, 0, rz)
    group.add(m)
    return m
  }
  // The grip, then the two arms of the fork leaning out.
  box(0.034, 0.13, 0.034, wood, 0, -0.06, -0.12)
  box(0.028, 0.09, 0.028, wood, -0.026, 0.035, -0.12, 0, 0.5)
  box(0.028, 0.09, 0.028, wood, 0.026, 0.035, -0.12, 0, -0.5)
  // The band from each tip back to the pouch.
  const tipL = new THREE.Vector3(-0.046, 0.075, -0.12)
  const tipR = new THREE.Vector3(0.046, 0.075, -0.12)
  const back = new THREE.Vector3(0, 0.06, 0.03)
  for (const tip of [tipL, tipR]) {
    const d = back.clone().sub(tip)
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, d.length()), band)
    strip.position.copy(tip).addScaledVector(d, 0.5)
    strip.lookAt(back)
    group.add(strip)
  }
  box(0.04, 0.026, 0.03, pouch, 0, 0.06, 0.03)
  box(0.022, 0.022, 0.022, stone, 0, 0.075, 0.028)
  // Its Y doesn't show side-on: the Inventory picture turns it (InventoryUI).
  group.userData.thumbYaw = 0.85
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false
      o.frustumCulled = false
    }
  })
  return group
}

// The Bow (2026-12-02): a wooden recurve bow held upright, its limbs
// curving away from you, a dark string behind and an arrow on the string
// pointing along -z like a gun's muzzle (its feathered end sits behind the
// origin so the hands and the side-on pictures fit it).
function makeBow() {
  const group = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5426, roughness: 0.75, metalness: 0 })
  const grip = new THREE.MeshStandardMaterial({ color: 0x3b2a20, roughness: 0.9, metalness: 0 })
  const cord = new THREE.MeshStandardMaterial({ color: 0x2e2a26, roughness: 0.9, metalness: 0 })
  const shaft = new THREE.MeshStandardMaterial({ color: 0xc89a5a, roughness: 0.8, metalness: 0 })
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.4, metalness: 0.6 })
  const fins = new THREE.MeshStandardMaterial({ color: 0xd9433a, roughness: 0.8, metalness: 0 })
  const BOW_Z = -0.14
  // The limbs: short pieces along a curve, up and down from the grip.
  const pts = []
  for (let i = -6; i <= 6; i++) {
    const u = i / 6
    pts.push(new THREE.Vector3(0, u * 0.24, BOW_Z - (1 - u * u) * 0.07 + u * u * u * u * 0.02))
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const d = b.clone().sub(a)
    const thick = 0.026 - Math.abs(i - 5.5) * 0.0022
    const piece = new THREE.Mesh(new THREE.BoxGeometry(0.03, d.length() + 0.006, thick), wood)
    piece.position.copy(a).addScaledVector(d, 0.5)
    piece.rotation.x = Math.atan2(d.z, d.y)
    group.add(piece)
  }
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.07, 0.034), grip)
  handle.position.copy(pts[6])
  group.add(handle)
  // The string from tip to tip, straight behind the limbs.
  const top = pts[pts.length - 1]
  const bottom = pts[0]
  const string = new THREE.Mesh(new THREE.BoxGeometry(0.008, top.y - bottom.y, 0.008), cord)
  string.position.set(0, 0, top.z)
  group.add(string)
  // The arrow on the string.
  const len = top.z - pts[6].z + 0.22
  const arrow = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, len), shaft)
  arrow.position.set(0, 0.004, top.z - len / 2)
  group.add(arrow)
  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.035), steel)
  tip.position.set(0, 0.004, top.z - len - 0.012)
  group.add(tip)
  for (const r of [0, Math.PI / 2]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.004, 0.05), fins)
    fin.position.set(0, 0.004, top.z - 0.04)
    fin.rotation.z = r
    group.add(fin)
  }
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false
      o.frustumCulled = false
    }
  })
  return group
}

// The Chainsaw (2026-12-05, ninth idea list #2): an orange engine body
// with a top handle and a back grip, and a long steel guide bar out front
// with a dark chain round it (little teeth on top). Bar along -z like a
// gun's muzzle; the back sits about a fifth of its length behind the
// origin like every other weapon.
function makeChainsaw() {
  const group = new THREE.Group()
  const orange = new THREE.MeshStandardMaterial({ color: 0xe8742a, roughness: 0.6, metalness: 0.05 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2b2e, roughness: 0.8, metalness: 0.1 })
  const steel = new THREE.MeshStandardMaterial({ color: 0xa8adb3, roughness: 0.35, metalness: 0.7 })
  const chain = new THREE.MeshStandardMaterial({ color: 0x4a4a4e, roughness: 0.5, metalness: 0.6 })
  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    m.position.set(x, y, z)
    group.add(m)
    return m
  }
  // The engine body and its dark side cover.
  box(0.12, 0.13, 0.22, orange, 0, 0, 0.03)
  box(0.126, 0.05, 0.12, dark, 0, -0.035, 0.05)
  // Top handle: a bar on two posts.
  box(0.03, 0.03, 0.17, dark, 0, 0.12, 0.02)
  box(0.03, 0.06, 0.03, dark, 0, 0.08, -0.05)
  box(0.03, 0.06, 0.03, dark, 0, 0.08, 0.09)
  // Back grip and the pull-start knob.
  box(0.04, 0.05, 0.08, dark, 0, -0.01, 0.17)
  box(0.02, 0.02, 0.03, dark, 0.07, 0.03, 0.06)
  // The guide bar, the chain round it and its teeth.
  const BAR_FROM = -0.08
  const BAR_TO = -0.56
  const len = BAR_FROM - BAR_TO
  const mid = (BAR_FROM + BAR_TO) / 2
  box(0.018, 0.07, len, steel, 0, -0.01, mid)
  box(0.026, 0.012, len, chain, 0, 0.031, mid)
  box(0.026, 0.012, len, chain, 0, -0.051, mid)
  box(0.026, 0.094, 0.014, chain, 0, -0.01, BAR_TO - 0.007)
  for (let z = BAR_FROM - 0.03; z > BAR_TO; z -= 0.045) box(0.03, 0.012, 0.014, steel, 0, 0.042, z)
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false
      o.frustumCulled = false
    }
  })
  return group
}

// The Lasso (2026-11-29, ten ideas batch 4): a coil of tan rope held up
// in the hand, facing you, with the open loop hanging below it on a short
// tail. Front along -z like a gun's muzzle so the hands fit it.
function makeLasso() {
  const group = new THREE.Group()
  const rope = new THREE.MeshStandardMaterial({ color: 0xb08850, roughness: 0.95, metalness: 0 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x8a6438, roughness: 0.95, metalness: 0 })
  // The coil: three rings side by side.
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.009, 4, 12), i === 1 ? dark : rope)
    ring.position.set(0, 0.02, -0.1 - i * 0.014)
    group.add(ring)
  }
  // The tail down from the coil, and the open loop on it.
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.09, 0.012), rope)
  tail.position.set(0.05, -0.06, -0.12)
  tail.rotation.z = 0.35
  group.add(tail)
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 4, 12), rope)
  loop.position.set(0.075, -0.14, -0.12)
  loop.scale.set(1, 0.7, 1)
  group.add(loop)
  // Its rings face you: the Inventory picture turns it side-on.
  group.userData.thumbYaw = 1.2
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false
      o.frustumCulled = false
    }
  })
  return group
}

const MODEL_CACHE = {}

// Guns wear their models' own original colours and materials (2026-10-19,
// Gaymi: "for all guns change back to how the og skin was"). The flattened
// 10-colour, gunmetal, per-gun finish and worn/scratched passes
// (2026-10-17/18) were removed - see git history for simplifyMaterials.

// Loads every weapon model. A model that fails to load just leaves its
// weapon as a plain stand-in box (buildViewmodel) instead of stopping the
// game. Started by main.js but no longer waited for (2026-10-27 load-speed
// pass: the ~4 MB of guns held the homepage dead for seconds on a phone
// connection) - WeaponCatalog swaps the real models in when this resolves.
let modelsReady = null
export function preloadWeaponModels() {
  if (modelsReady) return modelsReady
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  modelsReady = Promise.all(Object.keys(WEAPON_MODELS).map(async (id) => {
    try {
      // Only the model and its animations are kept: the loader's own notes
      // (the file's raw data, ~9 MB across all guns) would otherwise stay
      // in memory for the whole game (2026-11-24, memory batch 4).
      const { scene, animations } = await loader.loadAsync(`/models/weapons/${id}.glb`)
      MODEL_CACHE[id] = { scene, animations }
    } catch (err) {
      console.warn(`Weapon model ${id} failed to load`, err)
    }
  }))
  return modelsReady
}

function placeholder() {
  const g = new THREE.Group()
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.6), new THREE.MeshStandardMaterial({ color: 0x333333 })))
  return g
}

// A copy of a built weapon to show somewhere else (Try Map's hands, the
// Inventory pictures, Inspect) - geometry and materials shared, skinned
// parts kept on their bones.
export function cloneViewmodel(vm) {
  return cloneSkinned(vm)
}

// Leaves out each small loose piece of a mesh (one not joined to anything
// else, a few triangles) whose middle is at one of `points` - changes the
// loaded model itself, so every copy of it goes without.
const DROP_NEAR = 0.02
const DROP_MAX_TRIANGLES = 24
function dropPieces(geometry, points) {
  const pos = geometry.attributes.position
  const index = geometry.index
  if (!pos || !index) return
  // Triangles touching the same spot (same position) belong together.
  const parent = new Int32Array(pos.count).map((_, i) => i)
  const find = (a) => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]]
    return a
  }
  const at = new Map()
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`
    if (at.has(k)) parent[find(i)] = find(at.get(k))
    else at.set(k, i)
  }
  for (let t = 0; t < index.count; t += 3) {
    const a = find(index.getX(t))
    parent[find(index.getX(t + 1))] = a
    parent[find(index.getX(t + 2))] = a
  }
  const pieces = new Map()
  for (let t = 0; t < index.count; t += 3) {
    const root = find(index.getX(t))
    const piece = pieces.get(root) || { tris: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
    piece.tris++
    for (let k = 0; k < 3; k++) {
      const v = index.getX(t + k)
      const p = [pos.getX(v), pos.getY(v), pos.getZ(v)]
      for (let d = 0; d < 3; d++) {
        piece.min[d] = Math.min(piece.min[d], p[d])
        piece.max[d] = Math.max(piece.max[d], p[d])
      }
    }
    pieces.set(root, piece)
  }
  const drop = new Set()
  for (const [root, piece] of pieces) {
    if (piece.tris > DROP_MAX_TRIANGLES) continue
    const mid = piece.min.map((v, d) => (v + piece.max[d]) / 2)
    if (points.some((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]) < DROP_NEAR)) drop.add(root)
  }
  if (!drop.size) return
  const kept = []
  for (let t = 0; t < index.count; t += 3) {
    if (drop.has(find(index.getX(t)))) continue
    kept.push(index.getX(t), index.getX(t + 1), index.getX(t + 2))
  }
  geometry.setIndex(kept)
  geometry.userData.droppedPieces = drop.size
}

export function buildViewmodel(weaponId) {
  if (BUILT_MODELS[weaponId]) return BUILT_MODELS[weaponId]()
  const cfg = WEAPON_MODELS[weaponId]
  const source = MODEL_CACHE[weaponId]
  if (!cfg || !source) return placeholder()
  // SkeletonUtils' clone keeps skinned parts (the crossbow's limbs and
  // string) bound to their own bones - a plain clone(true) leaves them
  // floating where the bones' rest pose was.
  if (cfg.drop && !source.dropped) {
    source.dropped = true
    source.scene.traverse((o) => { if (o.isMesh) dropPieces(o.geometry, cfg.drop) })
  }
  const model = cloneSkinned(source.scene)
  if (cfg.pose !== undefined && source.animations[0]) {
    const mixer = new THREE.AnimationMixer(model)
    mixer.clipAction(source.animations[0]).play()
    // Left posed: stopping the action would put the bones back.
    mixer.setTime(cfg.pose)
  }
  model.rotation.set(cfg.rot[0], cfg.rot[1], cfg.rot[2], cfg.order || 'YXZ')
  if (cfg.yaw) model.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), cfg.yaw))
  model.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = false
    o.frustumCulled = false
    if (cfg.paint) o.material = new THREE.MeshStandardMaterial(cfg.paint)
  })
  const group = new THREE.Group()
  group.add(model)
  group.updateMatrixWorld(true)
  // Turns are quarter turns (plus a small `yaw`), so the box around the
  // turned model is (close to) exact.
  const box = new THREE.Box3().setFromObject(group)
  const size = box.getSize(new THREE.Vector3())
  const scale = cfg.len / Math.max(size.z, 1e-6)
  model.scale.setScalar(scale)
  const center = box.getCenter(new THREE.Vector3()).multiplyScalar(scale)
  model.position.set(-center.x, -center.y, -center.z - cfg.len * 0.3)
  if (cfg.tilt) {
    const tilted = new THREE.Group()
    tilted.rotation.x = cfg.tilt
    tilted.add(model)
    group.add(tilted)
  }
  return group
}

// The studio light every gun is shown in - the Inventory / weapon picker
// pictures and the gun in your hands (BuildTryMode's gun view), so the gun
// you hold looks the same as its picture (2026-10-18, Gaymi: "the new skin
// should be useable in game too" - the hand's dimmer light made every gun
// look much darker in game). `strength` scales it: the gun in your hands
// is seen close up from above, where the sky light falls straight on it, so
// it uses a little less to read the same as its side-on picture. Added
// once per scene, never toggled.
export function addGunLights(scene, keyAt = [4, 3, 1], rimAt = [-2, 2, -3], strength = 1) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a9a, 2.6 * strength))
  const key = new THREE.DirectionalLight(0xffffff, 3 * strength)
  key.position.set(...keyAt)
  scene.add(key)
  const rim = new THREE.DirectionalLight(0xffffff, 1.2 * strength)
  rim.position.set(...rimAt)
  scene.add(rim)
}
