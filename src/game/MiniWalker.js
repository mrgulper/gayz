// Walk-in board games (2026-12-11, Gaymi: "realistic 3D like you're in the
// game, your character too"): the people who walk round the giant boards
// in MiniBoards.js - you (your own skin) and the chess zombie - plus the
// controls: WASD / arrow keys or a phone stick to walk, the Use key (E by
// default, or Space) or the phone's Use button to pick up / drop a piece.
//
// A walker stands at its feet (pos.y = 0) and faces `face` (0 = +z, the
// way buildTexturedCharacter's face looks). Whatever is put in `carry`
// rides over its head, arms up.
import * as THREE from 'three'
import { t } from './i18n.js'
import { buildTexturedCharacter, loadSkinTexture } from './MenuAvatar3D.js'
import { getKeyFor, keyLabel } from './Keybinds.js'

export const WALK_H = 2 // how tall a walker is (pieces are as tall or taller)
export const WALK_SPEED = 7 // you, units a second
export const BOT_SPEED = 8 // the zombie
export const WALK_R = 0.45 // a walker's own round "body" for bumping into pieces
const EASE = 11 // how fast a walker gets up to speed / stops (higher = snappier)

// A person on the stage. -> { group, pos, face, carry, update(dt, vx, vz), walkTo(x, z, dt), cheer() }
// noBody: walks and bumps but isn't drawn (you, in first person - you see
// through its eyes, 2026-12-12).
export function makeWalker(stage, skinUrl, at, { noBody = false } = {}) {
  const group = new THREE.Group()
  const W = {
    group,
    pos: group.position,
    face: 0,
    carry: new THREE.Group(),
    body: null,
    phase: 0,
    cheerT: 0,
    speed: 0,
    vx: 0, // how it's really moving now (eases towards where it wants to go)
    vz: 0,
  }
  W.carry.position.y = WALK_H + 0.35
  group.add(W.carry)
  W.pos.set(at.x, 0, at.z)
  W.face = at.face || 0
  stage.root.add(group)
  if (!noBody) loadSkinTexture(skinUrl).then((skin) => {
    if (!stage.el) return
    const body = buildTexturedCharacter(skin)
    const sc = WALK_H / 32
    body.scale.setScalar(sc)
    body.position.y = 2 * sc
    body.traverse((m) => {
      if (m.isMesh) m.castShadow = true
    })
    group.add(body)
    W.body = body
    stage.warm?.()
  }).catch(() => {
    // No skin: the piece still floats where its hands would be.
  })

  // Want to walk at (vx, vz) units a second; the walker speeds up / slows
  // down to it over a moment (no jump from standing to full speed) and
  // turns to face the way it goes.
  W.update = (dt, wx = 0, wz = 0) => {
    const k = 1 - Math.exp(-dt * EASE)
    W.vx += (wx - W.vx) * k
    W.vz += (wz - W.vz) * k
    if (Math.hypot(W.vx, W.vz) < 0.02 && !wx && !wz) W.vx = W.vz = 0
    const vx = W.vx
    const vz = W.vz
    const sp = Math.hypot(vx, vz)
    if (sp > 0.01) {
      W.pos.x += vx * dt
      W.pos.z += vz * dt
      const want = Math.atan2(vx, vz)
      let d = want - W.face
      d = Math.atan2(Math.sin(d), Math.cos(d))
      W.face += d * Math.min(1, dt * 12)
    }
    W.speed = sp
    W.phase += sp * dt * 1.6
    W.cheerT = Math.max(0, W.cheerT - dt)
    group.rotation.y = W.face
    W.pos.y = W.cheerT > 0 ? Math.abs(Math.sin(W.cheerT * 9)) * 0.7 : 0
    const L = W.body?.limbPivots
    if (!L) return
    const swing = sp > 0.01 ? Math.sin(W.phase) * 0.7 : 0
    L.legR.rotation.x = swing
    L.legL.rotation.x = -swing
    const holding = W.carry.children.length > 0
    if (holding) {
      L.armR.rotation.x = L.armL.rotation.x = Math.PI * 0.95
    } else if (W.cheerT > 0) {
      L.armR.rotation.x = L.armL.rotation.x = Math.PI * 0.9
    } else {
      L.armR.rotation.x = -swing
      L.armL.rotation.x = swing
    }
  }

  // Head for (x, z) at `speed`, slowing down as it gets there; true once
  // it's there.
  W.walkTo = (x, z, dt, speed = BOT_SPEED) => {
    const dx = x - W.pos.x
    const dz = z - W.pos.z
    const d = Math.hypot(dx, dz)
    if (d <= Math.max(0.08, Math.hypot(W.vx, W.vz) * dt)) {
      W.pos.x = x
      W.pos.z = z
      W.vx = W.vz = 0
      W.update(dt)
      return true
    }
    const sp = Math.min(speed, 1.2 + d * 3.2)
    W.update(dt, (dx / d) * sp, (dz / d) * sp)
    return false
  }

  // Stop at once (put somewhere new, like a new game).
  W.halt = () => {
    W.vx = W.vz = 0
  }

  // A little jump for joy (a win).
  W.cheer = () => {
    W.cheerT = 1.6
  }

  // Turn to look at (x, z) at once.
  W.lookAt = (x, z) => {
    W.face = Math.atan2(x - W.pos.x, z - W.pos.z)
  }
  return W
}

const MOVE_KEYS = {
  KeyW: [0, 1], ArrowUp: [0, 1],
  KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
}

// Keys and the phone stick + Use button. onUse() runs on a Use press.
// -> { key(e, down), dir(yaw) -> [x, z] (length 0-1), dispose() }
export function makeWalkControls(stage, onUse) {
  const held = new Set()
  const stick = { x: 0, y: 0, id: null }
  const C = {}

  C.key = (e, down) => {
    const useCode = getKeyFor('use') || 'KeyE'
    if (e.code === useCode || e.code === 'Space') {
      if (down && !e.repeat) onUse()
      return true
    }
    if (!MOVE_KEYS[e.code]) return false
    if (down) held.add(e.code)
    else held.delete(e.code)
    return true
  }

  // Which way to walk, in the world, for a camera turned `yaw` (MiniStage).
  C.dir = (yaw) => {
    let ix = stick.x
    let iy = stick.y
    for (const k of held) {
      ix += MOVE_KEYS[k][0]
      iy += MOVE_KEYS[k][1]
    }
    const len = Math.hypot(ix, iy)
    if (len < 0.08) return [0, 0]
    if (len > 1) {
      ix /= len
      iy /= len
    }
    // Forward = from the camera towards your character.
    const fx = -Math.sin(yaw)
    const fz = -Math.cos(yaw)
    return [Math.cos(yaw) * ix + fx * iy, -Math.sin(yaw) * ix + fz * iy]
  }

  // Phone: a stick bottom-left, a Use button bottom-right (CSS shows them on
  // touch screens only).
  const pad = document.createElement('div')
  pad.className = 'mini-stick'
  pad.innerHTML = '<i></i>'
  const knob = pad.firstChild
  const use = document.createElement('button')
  use.type = 'button'
  use.className = 'mini-use'
  use.textContent = t('mgUse')
  stage.el.append(pad, use)
  const R = 46
  const setStick = (e) => {
    const r = pad.getBoundingClientRect()
    let dx = e.clientX - (r.left + r.width / 2)
    let dy = e.clientY - (r.top + r.height / 2)
    const d = Math.hypot(dx, dy)
    if (d > R) {
      dx = (dx / d) * R
      dy = (dy / d) * R
    }
    stick.x = dx / R
    stick.y = -dy / R
    knob.style.transform = `translate(${dx}px, ${dy}px)`
  }
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    e.stopPropagation()
    try { pad.setPointerCapture?.(e.pointerId) } catch { /* not a live pointer */ }
    stick.id = e.pointerId
    setStick(e)
  })
  pad.addEventListener('pointermove', (e) => {
    if (e.pointerId === stick.id) setStick(e)
  })
  const end = (e) => {
    if (e.pointerId !== stick.id) return
    stick.id = null
    stick.x = stick.y = 0
    knob.style.transform = ''
  }
  pad.addEventListener('pointerup', end)
  pad.addEventListener('pointercancel', end)
  use.addEventListener('pointerdown', (e) => e.stopPropagation())
  use.addEventListener('click', () => onUse())

  // Phones say "Use" (the button); keyboards say the Use key.
  C.touch = () => !!window.matchMedia?.('(pointer: coarse)').matches
  C.useLabel = () => (C.touch() ? t('mgUse') : keyLabel(getKeyFor('use') || 'KeyE'))
  C.dispose = () => {
    held.clear()
  }
  return C
}
