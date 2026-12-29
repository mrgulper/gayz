// Try Map: your arms, the gun or food in your hand, and drawing them on top.
// Split out of BuildTryMode.js (2026-12-18, pure move); `tm` is the BuildTryMode.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { AIM_BACK, AIM_BACK_FOR, AIM_BACK_PER_LEN, AIM_DROP, AIM_LOWER_FOR, AIM_SIGHT_RISE, ARM_SHOULDERS, DUAL_GAP, HAND_ARM, HAND_BLOCK_POS, HAND_BLOCK_SIZE, HAND_LIGHT, SWING_TIME, TOP_BAND, buildArms, disposeArms } from './BuildTryMode.js'
import { handFov } from './GraphicsSettings.js'
import { myGunSkin, paintGun } from './GunSkins.js'
import { HeldFood, isHeldFood } from './HeldFood.js'
import { DEFAULT_SKIN_DATA_URL, loadSkinTexture } from './MenuAvatar3D.js'
import { addGunLights, cloneViewmodel } from './Viewmodels.js'
import { GunFx } from './GunFx.js'
import { gunStudio } from './GunPolish.js'

// --- The gun, drawn on top of the world in its own little scene, so it
// never pokes into a wall you're standing against. ---
export function _ensureGunScene(tm) {
  if (tm._gunScene) return
  tm._gunScene = new THREE.Scene()
  // What its metal mirrors (GunPolish.js).
  tm._gunScene.environment = gunStudio(tm.bm.renderer)
  // The same light as the guns' pictures (Viewmodels.addGunLights).
  addGunLights(tm._gunScene, [1, 2, 1], [-1.5, 1, -2], HAND_LIGHT)
  tm._gunCamera = new THREE.PerspectiveCamera(70, 1, 0.01, 10)
  // The muzzle flash, its light and smoke: there from the start, as a light
  // that comes later makes the graphics card prepare everything again.
  tm._fx = new GunFx(tm._gunScene)
}

// Prepares every gun for the graphics card while the run starts, so
// swapping to one doesn't freeze the game (2026-12-25 stutter hunt).
export function warmGuns(tm) {
  const guns = tm.bm.game?.weapons?.viewmodels
  const renderer = tm.bm.renderer
  if (!guns || !renderer?.compile) return
  tm._ensureGunScene()
  const all = new THREE.Group()
  // One of each kind of surface is enough: they share their shaders.
  const seen = new Set()
  for (const gun of Object.values(guns)) {
    gun?.traverse?.((o) => {
      if (!o.isMesh) return
      for (const m of [].concat(o.material)) {
        const kind = [m.type, !!m.map, !!m.normalMap, !!m.roughnessMap, !!m.metalnessMap, !!m.emissiveMap, !!m.aoMap, m.side, m.alphaTest > 0, m.transparent, m.vertexColors, Object.keys(o.geometry?.attributes || {}).sort()].join()
        if (seen.has(kind)) continue
        seen.add(kind)
        const one = new THREE.Mesh(o.geometry, m)
        all.add(one)
      }
    })
  }
  const toneMapping = renderer.toneMapping
  renderer.toneMapping = THREE.NoToneMapping // as they're drawn (_renderOnTop)
  try {
    renderer.compile(all, tm._gunCamera, tm._gunScene)
    renderer.compile(tm._gunScene, tm._gunCamera) // my hands, the smoke
  } catch { /* then as before: on the first swap */ }
  renderer.toneMapping = toneMapping
}

export function _showGun(tm) {
  const weapons = tm.bm.game?.weapons
  if (!weapons?.viewmodels) return
  // Playing: the gun picked for this run (BuildSurvival's picker).
  // Otherwise the first gun in the player's hotbar (not the knife), else
  // the rifle.
  const play = tm.bm.survival
  // Spin ring games (SpinRing.js): no gun in your hands at all.
  if (play?.active && play.ring) {
    if (tm._gun) tm._gun.visible = false
    return
  }
  const hotbar = tm.bm.game?.settings?.hotbar || []
  const gunIds = hotbar.filter((wid) => wid && weapons.viewmodels[wid] && !/melee|knife|tomahawk|boomerang/i.test(wid))
  const picked = play?.active && weapons.viewmodels[play.weaponId] ? play.weaponId : null
  const id = picked || gunIds[0] || (weapons.viewmodels.rifle ? 'rifle' : weapons.current?.id)
  const source = id && weapons.viewmodels[id]
  if (!source) return
  tm._ensureGunScene()
  if (tm._gunId !== id) {
    if (tm._gun) tm._gunScene.remove(tm._gun)
    // A copy of the game's own gun model (geometry/materials shared).
    const gun = cloneViewmodel(source)
    gun.visible = true
    tm._gun = new THREE.Group()
    tm._gun.add(gun)
    tm._gunScene.add(tm._gun)
    tm._gunId = id
    tm._gunModel = gun
    tm._gunSkin = ''
    // (A second pistol went with the old gun group - _syncDual.)
    tm._gun2 = null
    tm._gun2Model = null
    tm._armSpots = tm._findHandSpots(gun)
    tm._rebuildArms()
  }
  // My gun skin (GunSkins.js) - repainted when it changes.
  const skin = myGunSkin(tm.bm.game)
  if (tm._gunSkin !== skin) {
    paintGun(tm._gunModel, skin)
    if (tm._gun2Model) paintGun(tm._gun2Model, skin)
    tm._gunSkin = skin
  }
  tm._gun.visible = true
  tm._loadArms()
}

// Dual Pistols (DualPistols.js): a second copy of the pistol in the left
// hand while you own the Second Scrapper and hold the Scrapper; gone
// again when you don't. The left arm moves from the first gun's barrel
// to the second gun's grip. Checked every frame (cheap).
export function _syncDual(tm) {
  const play = tm.bm.survival
  const want = !!(tm._gun && tm._gunId === 'pistol' && play?.active && play.dual?.on)
  if (want === !!tm._gun2) return
  if (tm._gun2) {
    tm._gun2.parent?.remove(tm._gun2)
    tm._gun2 = null
    tm._gun2Model = null
    if (tm._oneGunSpots) tm._armSpots = tm._oneGunSpots
    tm._rebuildArms()
    return
  }
  const source = tm.bm.game?.weapons?.viewmodels?.[tm._gunId]
  if (!source || !tm._armSpots) return
  const gun = cloneViewmodel(source)
  gun.visible = true
  paintGun(gun, tm._gunSkin)
  tm._gun2 = new THREE.Group()
  tm._gun2.add(gun)
  tm._gun2.position.set(DUAL_GAP, 0, 0)
  tm._gun.add(tm._gun2)
  tm._gun2Model = gun
  tm._kick2 = 0
  tm.aiming = false
  tm._oneGunSpots = tm._armSpots
  const right = tm._armSpots[0]
  const grip = right.hand
  // The right arm mirrored across the middle of the two guns.
  tm._armSpots = [right, { limb: 'armL', shoulder: [DUAL_GAP + 2 * grip[0] - right.shoulder[0], right.shoulder[1], right.shoulder[2]], hand: [DUAL_GAP + grip[0], grip[1], grip[2]] }]
  tm._rebuildArms()
}

// The middle of the barrel's tip, in the gun group's space: the centre of
// the vertices in the front 4% of the gun (every gun points along -z).
export function _findMuzzle(_tm, gun, exact) {
  const front = exact.min.z + (exact.max.z - exact.min.z) * 0.04
  const tip = new THREE.Box3()
  const v = new THREE.Vector3()
  gun.traverse((o) => {
    const pos = o.isMesh && o.geometry.attributes.position
    if (!pos) return
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      if (o.isSkinnedMesh) o.applyBoneTransform(i, v)
      v.applyMatrix4(o.matrixWorld)
      if (v.z <= front) tip.expandByPoint(v)
    }
  })
  if (tip.isEmpty()) return new THREE.Vector3((exact.min.x + exact.max.x) / 2, exact.max.y - (exact.max.y - exact.min.y) * 0.3, exact.min.z)
  return tip.getCenter(new THREE.Vector3()).setZ(exact.min.z)
}

// Where the two hands go on this gun, in the gun group's space, from the
// gun's own size (every gun points along -z): the right hand on the grip
// near the back, the left hand under the barrel halfway along.
export function _findHandSpots(tm, gun) {
  const g = tm._gun
  g.position.set(0, 0, 0)
  g.rotation.set(0, 0, 0)
  g.updateMatrixWorld(true)
  const box = new THREE.Box3()
  const corner = new THREE.Vector3()
  gun.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.computeBoundingBox()
    const bb = o.geometry.boundingBox
    for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
      box.expandByPoint(corner.set(x, y, z).applyMatrix4(o.matrixWorld))
    }
  })
  if (box.isEmpty()) box.set(new THREE.Vector3(-0.03, -0.1, -0.6), new THREE.Vector3(0.03, 0.1, 0.05))
  const size = box.getSize(new THREE.Vector3())
  const cx = (box.min.x + box.max.x) / 2
  const grip = new THREE.Vector3(cx, box.min.y + size.y * 0.25, box.max.z - size.z * 0.12)
  const fore = new THREE.Vector3(cx, box.min.y + size.y * 0.35, box.max.z - size.z * 0.5)
  // Aiming needs the gun's real top, measured from its vertices - the
  // corners of a turned part's own box (above) can sit well above it.
  const exact = new THREE.Box3().setFromObject(gun, true)
  const len = exact.max.z - exact.min.z
  const back = AIM_BACK_FOR[tm._gunId] ?? AIM_BACK + AIM_BACK_PER_LEN * len
  // Centred on the gun's top line (its sights), not its whole box - a
  // charging handle or a magazine sticking out to one side used to pull
  // the AK off the middle (2026-10-13, "the aim feels wrong, not in the
  // middle").
  const sightX = tm._topLineX(gun, exact) ?? (exact.min.x + exact.max.x) / 2
  tm._muzzle = tm._findMuzzle(gun, exact)
  tm._aimOffset = new THREE.Vector3(-sightX, -exact.max.y - (back + len) * AIM_DROP + AIM_SIGHT_RISE - (AIM_LOWER_FOR[tm._gunId] || 0), -back - exact.max.z)
  return [
    { limb: 'armR', shoulder: ARM_SHOULDERS.armR, hand: grip.toArray() },
    { limb: 'armL', shoulder: ARM_SHOULDERS.armL, hand: fore.toArray() },
  ]
}

// Middle (x) of the gun's top band - the top TOP_BAND of its height,
// where the sights and top rib are - in the gun group's space.
export function _topLineX(_tm, gun, exact) {
  const cut = exact.max.y - (exact.max.y - exact.min.y) * TOP_BAND
  let lo = Infinity
  let hi = -Infinity
  const v = new THREE.Vector3()
  gun.updateMatrixWorld(true)
  gun.traverse((o) => {
    const pos = o.isMesh && o.geometry?.attributes?.position
    if (!pos) return
    const step = Math.max(1, Math.floor(pos.count / 4000))
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)
      if (v.y < cut) continue
      if (v.x < lo) lo = v.x
      if (v.x > hi) hi = v.x
    }
  })
  return lo <= hi ? (lo + hi) / 2 : null
}

// Loads the equipped skin (once per skin) and builds the arms from it.
export function _loadArms(tm) {
  const url = tm.bm.game?.settings?.customSkinDataUrl || DEFAULT_SKIN_DATA_URL
  if (tm._armsUrl === url) return
  tm._armsUrl = url
  loadSkinTexture(url).then((skin) => {
    if (tm._armsUrl !== url) return
    tm._armSkin = skin
    tm._rebuildArms()
  }).catch(() => {
    // Unreadable skin - the gun is shown without arms.
  })
}

// Arms reaching from the bottom of the screen to this gun's hand spots.
export function _rebuildArms(tm) {
  if (!tm._armSkin || !tm._gun || !tm._armSpots) return
  tm._disposeArms()
  tm._arms = buildArms(tm._armSkin, tm._armSpots)
  tm._gun.add(tm._arms)
}

export function _disposeArms(tm) {
  if (!tm._arms) return
  disposeArms(tm._arms)
  tm._arms = null
}

// --- Building (not trying): the right arm holding the selected block in
// the corner, swinging on every place/break.
// Drawn in the same on-top scene as Try Map's gun. ---
export function swingHand(tm) {
  tm._swingT = 0
}

// inPlay: a block held from a game's inventory (2026-10-18, Gaymi: "I'm
// holding a leaf but I can't see it") - without it this returned while
// playing, so no held block was ever drawn.
// foodId: an animal drop held instead of a block (drawFood).
export function drawHand(tm, renderer, type, inPlay = false, foodId = null) {
  if (tm.active && !inPlay) return
  tm._ensureGunScene()
  if (tm._gun) tm._gun.visible = false
  if (!tm._hand) {
    tm._hand = new THREE.Group()
    tm._handHeld = new THREE.Group()
    tm._handHeld.position.set(...HAND_BLOCK_POS)
    tm._handHeld.rotation.set(0.12, 0.72, 0)
    tm._hand.add(tm._handHeld)
    tm._gunScene.add(tm._hand)
  }
  tm._loadHandArm()
  if (type !== tm._handType) {
    tm._handType = type
    tm._setHeldBlock(type)
  }
  // Swing: down and in toward the middle of the screen, then back.
  const now = performance.now()
  const dt = Math.min(0.05, (now - (tm._handAt || now)) / 1000)
  tm._handAt = now
  let swing = 0
  if (tm._swingT !== null && tm._swingT !== undefined) {
    tm._swingT += dt / SWING_TIME
    if (tm._swingT >= 1) tm._swingT = null
    else swing = Math.sin(tm._swingT * Math.PI)
  }
  if (foodId) {
    tm._ensureFood()
    const food = tm._food.group
    if (food.parent !== tm._hand) {
      // A little higher than a block, so the hands don't hide it.
      food.position.set(HAND_BLOCK_POS[0], HAND_BLOCK_POS[1] + 0.07, HAND_BLOCK_POS[2])
      food.scale.setScalar(1.15)
      tm._hand.add(food)
    }
    food.visible = true
    tm._handHeld.visible = false
    tm._food.update(dt, foodId, tm._hand, tm._gunScene)
  } else {
    if (tm._food) tm._food.group.visible = false
    tm._handHeld.visible = true
    tm._hand.rotation.set(-swing * 0.55, swing * 0.35, 0)
    tm._hand.position.set(-swing * 0.06, -swing * 0.03, 0)
  }
  tm._hand.visible = true
  tm._renderOnTop(renderer)
  tm._hand.visible = false
}

// Playing and holding an animal's body-part drop (HeldFood.js): its
// little 3D model between the hands, and the bites while one's being
// eaten. -> true if it drew (BuildMode.render then skips the gun/block).
export function drawFood(tm, renderer, heldId) {
  if (!tm.active || tm.view) return false
  const id = tm._food ? tm._food.showing(heldId) : isHeldFood(heldId) ? heldId : null
  if (!id) {
    tm._food?.clearCrumbs(tm._gunScene)
    return false
  }
  // (drawHand hides the gun; a gun picked mid-bite comes back after.)
  const gunShown = tm._gun?.visible
  tm.drawHand(renderer, null, true, id)
  if (tm._gun) tm._gun.visible = !!gunShown
  return true
}

// Eating one (PlayInventory.useHeld).
export function eatFood(tm, id) {
  if (!isHeldFood(id)) return
  tm._ensureFood().eat(id)
}

export function _ensureFood(tm) {
  if (!tm._food) {
    tm._food = new HeldFood()
    tm._food.onBite = () => {
      try { audioEngine.playSpecial?.('crumble') } catch { /* no audio */ }
    }
  }
  return tm._food
}

export function _setHeldBlock(tm, type) {
  for (const child of [...tm._handHeld.children]) {
    tm._handHeld.remove(child)
    for (const m of [].concat(child.material)) m.dispose()
  }
  const parts = type && tm.bm._heldBlockParts(type)
  if (!parts) return
  // Own copies of the block's materials, toned for the bright scene
  // (the textures themselves are shared, never disposed here).
  const toned = [].concat(parts.material).map((m) => {
    const c = m.clone()
    c.color?.multiplyScalar(0.62)
    if (c.emissive && c.emissiveIntensity) c.emissiveIntensity *= 0.7
    return c
  })
  const mesh = new THREE.Mesh(parts.geometry, Array.isArray(parts.material) ? toned : toned[0])
  mesh.scale.setScalar(HAND_BLOCK_SIZE / tm.B)
  if (parts.turn) mesh.rotation.y = parts.turn
  mesh.frustumCulled = false
  tm._handHeld.add(mesh)
}

export function _loadHandArm(tm) {
  const url = tm.bm.game?.settings?.customSkinDataUrl || DEFAULT_SKIN_DATA_URL
  if (tm._handArmUrl === url) return
  tm._handArmUrl = url
  loadSkinTexture(url).then((skin) => {
    if (tm._handArmUrl !== url || !tm._hand) return
    if (tm._handArm) disposeArms(tm._handArm)
    tm._handArm = buildArms(skin, HAND_ARM)
    tm._hand.add(tm._handArm)
  }).catch(() => {
    // Unreadable skin - the block is shown without the arm.
  })
}

// Lying in the Hammock or steering a Bumper Boat: no gun in your hands, so
// no shooting either (BuildTryMode.fire).
export function handsBusy(tm) {
  const s = tm.bm.survival
  return !!s?.active && (!!s.camp?.hammock?.lying || !!s.camp?.boats?.riding)
}

export function _renderOnTop(tm, renderer) {
  // The owner playing as a zombie has no gun or hands (BeMonster.js).
  if (tm.bm.survival?.ownerPanel?.monster.z) return
  // Deathmatch's kill cam (PartyDeathmatch.js) watches someone else.
  // The emote camera is out in front of you: no gun in your eyes.
  // Looking through the camp Telescope (CampTelescope.js): no gun in the eyepiece.
  if (tm.hideGun || (tm._emoteCam || 0) > 0.05 || tm.bm.survival?.camp?.telescope?.looking || handsBusy(tm)) return
  const cam = tm.bm.camera
  tm._gunCamera.aspect = cam.aspect
  // Portrait phones (2026-10-27): at 70 degrees tall the view is only a
  // sliver wide, so the gun sat off the right edge and the arm filled
  // the corner as a big wedge - keep it at least as wide as a square
  // screen's view instead.
  // Settings > Graphics > Hand / Weapon FOV (70 = the old look).
  const fov = handFov()
  tm._gunCamera.fov = cam.aspect >= 1 ? fov : THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) / cam.aspect))
  tm._gunCamera.updateProjectionMatrix()
  const autoClear = renderer.autoClear
  renderer.autoClear = false
  renderer.clearDepth()
  // Drawn without the world's film-like tone mapping, like the gun's own
  // picture (InventoryUI._weaponThumbnails) - ACES greyed its colours.
  const toneMapping = renderer.toneMapping
  renderer.toneMapping = THREE.NoToneMapping
  renderer.render(tm._gunScene, tm._gunCamera)
  renderer.toneMapping = toneMapping
  renderer.autoClear = autoClear
}

export function drawGun(tm, renderer) {
  if (!tm.active || tm.view || !tm._gun?.visible) return
  if (tm._hand) tm._hand.visible = false
  tm._renderOnTop(renderer)
}
