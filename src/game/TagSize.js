// Name tags and health bars up close (2026-12-26): right in front of you one
// filled the whole screen. Nearer than NEAR blocks it shrinks with the
// distance, so it never looks bigger than it does from there. Done as it's
// drawn, for whichever camera draws it (split screen, mirrors), so its own
// scale stays what the game set.
import * as THREE from 'three'

const NEAR = 5
const at = new THREE.Vector3()
const eye = new THREE.Vector3()

export function keepTagSmall(sprite, B) {
  sprite.onBeforeRender = (renderer, scene, camera) => {
    const m = sprite.matrixWorld
    const d = at.setFromMatrixPosition(m).distanceTo(eye.setFromMatrixPosition(camera.matrixWorld)) / B
    const k = Math.min(1, Math.max(0.02, d / NEAR))
    // From the scale it was given, not the matrix: it may be drawn twice a frame.
    const up = sprite.parent ? sprite.parent.matrixWorld.getMaxScaleOnAxis() : 1
    const e = m.elements
    for (let c = 0; c < 2; c++) {
      const i = c * 4
      const len = Math.hypot(e[i], e[i + 1], e[i + 2])
      if (!len) continue
      const want = (sprite.scale.getComponent(c) * up * k) / len
      e[i] *= want
      e[i + 1] *= want
      e[i + 2] *= want
    }
  }
  return sprite
}
