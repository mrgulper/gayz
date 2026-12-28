// First-person minigames (2026-12-12, Gaymi: "make everything first
// person"): your own two arms (your skin's arm boxes) at the bottom of the
// screen, like you're standing at the game. MiniStage draws them in their
// own small scene after the game's scene, with the depth cleared, so they
// never poke into the game and are always on top.
//
// Each arm comes up from below the screen's corner to its hand. A game
// moves a hand with:
//   set(side, { x, y, push }) - the hand's spot on screen (-1..1, like
//                     the screen: x right, y up) and push 0..1 (reach in
//                     forward, like throwing or pressing a button)
//   aim(side, worldPoint, follow) - the hand goes `follow` of the way
//                     from its resting spot to where that 3D point is on screen
//   rest(side)      - back to its resting spot
//   hold(side, obj) - put a mesh in that hand (null = empty); the hand's
//                     own space: -y points out along the arm
//   show(side, on)  - hide / show one arm
//   toWorld(obj, cam, dist, out) - a held thing's spot in the game's world
//   carry(obj, size) - a big thing held in front of you in both hands
//                     (walk-in board games' pieces), shrunk so its biggest
//                     side is `size`; null = nothing. H.carried = it.
// side = 'R' (right) or 'L' (left).
import * as THREE from 'three'
import { buildTexturedCharacter, loadSkinTexture } from './MenuAvatar3D.js'

const SC = 0.022 // an arm box's pixel in this scene's units
const LEN = 12 * SC // shoulder to hand
const DEPTH = 0.7 // how far in front of you the hands are
const EASE = 14
export const REST = { R: { x: 0.66, y: -0.74 }, L: { x: -0.66, y: -0.74 } }

export function makeHands(skinUrl) {
  const scene = new THREE.Scene()
  // Lights made once with the scene, never added / removed after.
  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x404858, 1.7))
  const sun = new THREE.DirectionalLight(0xffffff, 1.8)
  sun.position.set(2, 4, 3)
  scene.add(sun)
  const camera = new THREE.PerspectiveCamera(50, 1, 0.01, 10)
  const H = { scene, camera, ready: false, arms: {} }
  for (const side of ['R', 'L']) {
    const g = new THREE.Group() // at the shoulder, turned along the arm
    const grip = new THREE.Group() // the hand: held things go here
    grip.position.y = -LEN * 0.92
    g.add(grip)
    scene.add(g)
    H.arms[side] = {
      side,
      g,
      grip,
      held: null,
      want: { ...REST[side], push: 0 },
      now: { ...REST[side], push: 0 },
    }
  }
  loadSkinTexture(skinUrl).then((skin) => {
    if (!H.scene) return
    const body = buildTexturedCharacter(skin)
    const L = body.limbPivots
    for (const [side, limb] of [['R', L.armR], ['L', L.armL]]) {
      limb.removeFromParent()
      limb.position.set(0, 0, 0)
      limb.scale.setScalar(SC)
      H.arms[side].g.add(limb)
    }
    H.ready = true
  }).catch(() => { /* no skin: no arms, the game still works */ })

  // Something big carried in both hands, low in the middle of the view.
  const carryG = new THREE.Group()
  scene.add(carryG)
  H.carried = null
  const box = new THREE.Box3()
  const mid = new THREE.Vector3()
  H.carry = (obj, size = 0.2) => {
    if (H.carried === obj) return
    if (H.carried) carryG.remove(H.carried)
    H.carried = obj
    if (!obj) return
    obj.position.set(0, 0, 0)
    obj.updateMatrixWorld(true)
    box.setFromObject(obj)
    const big = Math.max(...box.getSize(mid).toArray()) || 1
    obj.scale.multiplyScalar(size / big)
    obj.updateMatrixWorld(true)
    box.setFromObject(obj).getCenter(mid)
    obj.position.sub(mid)
    carryG.add(obj)
  }

  H.set = (side, p) => Object.assign(H.arms[side].want, p)
  H.rest = (side) => Object.assign(H.arms[side].want, REST[side], { push: 0 })
  H.show = (side, on) => {
    H.arms[side].g.visible = on
  }
  H.hold = (side, obj) => {
    const a = H.arms[side]
    if (a.held === obj) return
    if (a.held) a.grip.remove(a.held)
    a.held = obj
    if (obj) a.grip.add(obj)
  }
  const v = new THREE.Vector3()
  H.aim = (side, p, worldCam, follow = 0.7) => {
    v.copy(p).project(worldCam)
    if (v.z > 1) return H.rest(side) // behind you
    const r = REST[side]
    H.set(side, {
      x: Math.max(-0.95, Math.min(0.95, r.x + (v.x - r.x) * follow)),
      y: Math.max(-0.95, Math.min(0.2, r.y + (v.y - r.y) * follow)),
    })
  }

  // A point on screen (sx, sy) at depth d in front of this camera.
  const camPt = (sx, sy, d, out) => {
    const ty = Math.tan((camera.fov * Math.PI) / 360)
    return out.set(sx * ty * camera.aspect * d, sy * ty * d, -d)
  }
  const tip = new THREE.Vector3()
  const from = new THREE.Vector3()
  const dir = new THREE.Vector3()
  const DOWN = new THREE.Vector3(0, -1, 0)
  let bob = 0
  // Every frame: the same view angle as the game's camera.
  H.update = (dt, worldCam) => {
    camera.fov = worldCam.fov
    // (The whole screen's shape, also when the game's view leaves room for the bar.)
    const o = worldCam.view?.enabled ? worldCam.view : null
    camera.aspect = Math.max(0.55, o ? o.width / o.height : worldCam.aspect)
    camera.updateProjectionMatrix()
    const k = 1 - Math.exp(-dt * EASE)
    bob += dt
    // The carried thing sits between the hands, a little turned to show its shape.
    if (H.carried) {
      camPt(0, -0.5 + Math.sin(bob * 1.6) * 0.008, DEPTH + 0.2, carryG.position)
      carryG.rotation.set(0.25, 0.5, 0)
    }
    for (const a of Object.values(H.arms)) {
      for (const key of ['x', 'y', 'push']) a.now[key] += (a.want[key] - a.now[key]) * k
      const s = a.side === 'R' ? 1 : -1
      const b = Math.sin(bob * 1.6 + (s > 0 ? 0 : 1.4)) * 0.012
      camPt(a.now.x, a.now.y + b, DEPTH + a.now.push * 0.35, tip)
      // The arm comes up from below the screen's corner.
      camPt(s * 1.9, -2.2, 0.35, from)
      dir.subVectors(tip, from).normalize()
      a.g.quaternion.setFromUnitVectors(DOWN, dir)
      a.g.position.copy(tip).addScaledVector(dir, -LEN * 0.92)
    }
  }

  // Where something in your hand (like a rod's tip) is in the game's own
  // 3D world: the same spot on screen, `dist` in front of the game's
  // camera. Lets a game join its world to your hand (Hook a Duck's line).
  const ndc = new THREE.Vector3()
  H.toWorld = (obj, worldCam, dist, out) => {
    obj.getWorldPosition(ndc).project(camera)
    out.set(ndc.x, ndc.y, 0.5).unproject(worldCam).sub(worldCam.position).normalize()
    return out.multiplyScalar(dist).add(worldCam.position)
  }

  H.dispose = () => {
    scene.traverse((o) => {
      o.geometry?.dispose?.()
      const m = o.material
      for (const mm of Array.isArray(m) ? m : m ? [m] : []) {
        mm.map?.dispose?.()
        mm.dispose?.()
      }
    })
    H.scene = null
  }
  return H
}

// A quick reach to a spot (a tap on a card, piece or tile), for table
// games (2026-12-12, first person batch 3). touch(worldPoint) on a tap,
// then step(stage, dt) every frame from the game's update: -> true while
// the hand is still reaching (the game leaves that hand alone then).
export function makeTouch(side = 'R', { time = 0.35, push = 0.4, follow = 0.85 } = {}) {
  const at = new THREE.Vector3()
  let left = 0
  return {
    touch(p) {
      at.copy(p)
      left = time
    },
    touchObj(o) {
      if (!o) return
      o.getWorldPosition(at)
      left = time
    },
    step(stage, dt) {
      const H = stage?.hands
      if (!H || left <= 0) return false
      left -= dt
      H.aim(side, at, stage.camera, follow)
      H.set(side, { push })
      return true
    },
  }
}
