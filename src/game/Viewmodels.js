import * as THREE from 'three'
import { makeBoomerang, makeBow, makeChainsaw, makeLasso, makeSlingshot, makeSparkle } from './BuiltWeapons.js'
import { OWN_GUNS } from './OwnGuns.js'

// Every weapon's 3D model. Since 2026-12-29 all of them are our own, drawn
// from shapes when the game starts (Gaymi: "for the gun models can you make
// them instead"): OwnGuns.js the 15 that were downloaded models until then,
// BuiltWeapons.js the other six. No model files, no credits to give, and
// 4 MB less to load.
const MODELS = { ...OWN_GUNS, boomerang: makeBoomerang, slingshot: makeSlingshot, lasso: makeLasso, bow: makeBow, chainsaw: makeChainsaw, sparkle: makeSparkle }

const made = {}

// Makes every model, one at a time with a breath in between so the page
// never stops (WeaponCatalog swaps them in when this is done).
let modelsReady = null
export function preloadWeaponModels() {
  modelsReady ||= (async () => {
    for (const id of Object.keys(MODELS)) {
      await new Promise((r) => setTimeout(r, 0))
      try {
        made[id] ||= MODELS[id]()
      } catch (err) {
        console.warn(`Weapon model ${id} failed`, err)
      }
    }
  })()
  return modelsReady
}

function placeholder() {
  const g = new THREE.Group()
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.6), new THREE.MeshStandardMaterial({ color: 0x333333 })))
  return g
}

// A copy of a weapon to show somewhere else (Try Map's hands, the
// Inventory pictures, Inspect) - geometry and materials shared.
export function cloneViewmodel(vm) {
  return vm.clone(true)
}

// A stand-in box until preloadWeaponModels has made the real one.
export function buildViewmodel(weaponId) {
  return made[weaponId] ? cloneViewmodel(made[weaponId]) : placeholder()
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
