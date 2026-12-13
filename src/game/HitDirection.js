// Hit direction (2026-12-13 polish list, idea 3): when something hurts
// you, a red curved mark flashes near the screen edge on the side the hit
// came from, then fades (about 1s). Called from BuildSurvival._hurtPlayer
// with the attacker's spot ({x, z}, block units, same as tryMode.pos).
// Callers with no clear spot (meteors, disasters, camp turrets, server
// hits) pass nothing and get no mark - the full-screen red flash still
// shows. Setting: Settings > Gameplay > Hit Direction (`hitDirection`).
// Up to MAX_MARKS at once; the oldest goes first.
import * as THREE from 'three'

const MAX_MARKS = 4
const LIFE_MS = 1100
const _dir = new THREE.Vector3()

// Angle on screen, in radians: 0 = straight ahead (top of the screen),
// +PI/2 = to your right, PI = behind you (bottom).
export function hitAngle(camera, me, from) {
  const vx = from.x - me.x
  const vz = from.z - me.z
  if (Math.hypot(vx, vz) < 0.05) return null
  camera.getWorldDirection(_dir)
  const len = Math.hypot(_dir.x, _dir.z)
  // Looking straight up or down: no sensible "ahead".
  if (len < 0.01) return null
  const fx = _dir.x / len
  const fz = _dir.z / len
  return Math.atan2(vx * -fz + vz * fx, vx * fx + vz * fz)
}

export function showHitDirection(s, from) {
  if (!from || s.bm?.game?.settings?.hitDirection === false) return
  const box = document.getElementById('build-play-hitdir')
  const me = s.bm?.tryMode?.pos
  if (!box || !me || !s.bm.camera) return
  const a = hitAngle(s.bm.camera, me, from)
  if (a == null) return
  s._lastHitDir = a
  const mark = document.createElement('div')
  mark.className = 'hitdir-mark'
  mark.style.setProperty('--a', `${a}rad`)
  box.appendChild(mark)
  while (box.children.length > MAX_MARKS) box.firstElementChild.remove()
  setTimeout(() => mark.remove(), LIFE_MS)
}
