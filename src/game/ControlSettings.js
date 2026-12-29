// Settings > Controls, ideas 11-24 of the 80-idea list (2026-11-11; the
// rows are in MoreSettingsList.js). Everything a game frame needs:
// - Controller (Xbox / PlayStation, any "standard" browser gamepad):
//   left stick walks, right stick looks, the buttons press the same keys
//   the keyboard does (so rebinding and every key path keep working).
// - Rumble, stick deadzone, aim sensitivity, mouse smoothing, gyro aim,
//   hold-to-interact.
// Only imports Keybinds on purpose (BuildMode/BuildTryMode/BuildSurvival
// import this, and MoreSettings - which imports Game.js - calls in here).
import { PAD_BUTTONS, getKeyFor, padHints, setPadHints } from './Keybinds.js'

const S = (bm) => bm?.game?.settings || {}
const PITCH_MAX = Math.PI / 2 - 0.01

function clampPitch(p) {
  return Math.max(-PITCH_MAX, Math.min(PITCH_MAX, p))
}

// ---------- Look ----------

// Aim Sensitivity (16): look speed while aiming down the sights, on top of
// the usual slow-down. aimAmount is 0 (not aiming) .. 1 (fully aimed).
export function aimSensScale(bm, aimAmount) {
  const a = (Number(S(bm).aimSensitivity) || 100) / 100
  return 1 + (a - 1) * (aimAmount || 0)
}

// Mouse Smoothing (17): mouse movement goes into a queue that the camera
// eats a share of every frame, so jerky hands give a gliding view.
export function lookBy(bm, dYaw, dPitch) {
  if ((Number(S(bm).mouseSmoothing) || 0) <= 0) {
    bm._yaw += dYaw
    bm._pitch = clampPitch(bm._pitch + dPitch)
    return
  }
  const q = (bm._lookQueue ||= { yaw: 0, pitch: 0 })
  q.yaw += dYaw
  q.pitch += dPitch
}

// 1% smoothing eats ~40x the queue per second, 100% ~6x (heavy glide).
const SMOOTH_FAST = 40
const SMOOTH_SLOW = 6

function drainLook(bm, dt) {
  const q = bm._lookQueue
  if (!q || (!q.yaw && !q.pitch)) return
  const s = Number(S(bm).mouseSmoothing) || 0
  const k = s <= 0 ? 1 : 1 - Math.exp(-(SMOOTH_FAST - (SMOOTH_FAST - SMOOTH_SLOW) * (s / 100)) * dt)
  const y = q.yaw * k
  const p = q.pitch * k
  bm._yaw += y
  bm._pitch = clampPitch(bm._pitch + p)
  q.yaw -= y
  q.pitch -= p
  if (Math.abs(q.yaw) < 1e-5 && Math.abs(q.pitch) < 1e-5) q.yaw = q.pitch = 0
}

// ---------- Controller (11, 12, 13) ----------

// Standard gamepad button numbers -> the keyboard action they press.
// 0 A/Cross, 1 B/Circle, 2 X/Square, 3 Y/Triangle, 10 left stick click,
// 11 right stick click, 12-15 the D-pad (up, down, left, right).
// (The list lives in Keybinds.js so hints can name the same buttons.)
const PAD_KEYS = PAD_BUTTONS
const PAD_LB = 4
const PAD_RB = 5
const PAD_LT = 6
const PAD_RT = 7
const PAD_BACK = 8
const PAD_START = 9
const PAD_L3 = 10
const PAD_R3 = 11
const TRIGGER_AT = 0.4
// Right stick look speed at 100% sensitivity, radians per second.
const PAD_LOOK = 3.4

const pad = { index: -1, down: new Set(), run: false, wasActive: false, acting: false }

// Couch Co-op (CouchCoop.js): Player 2's controller is theirs alone.
// 'waiting' = no controller for Player 1 until Player 2 has picked one;
// a number = Player 2's controller (Player 1 may use any other one).
let couchPad = null

export function setCouchPad(v) {
  couchPad = v
  pad.index = -1
}

function findPad() {
  if (couchPad === 'waiting') return null
  let list
  try { list = navigator.getGamepads?.() || [] } catch { return null }
  if (pad.index >= 0 && pad.index !== couchPad && list[pad.index]?.connected) return list[pad.index]
  for (const gp of list) {
    if (gp?.connected && gp.index !== couchPad) {
      pad.index = gp.index
      return gp
    }
  }
  pad.index = -1
  return null
}

// Stick Deadzone (13): a stick nearer the middle than this counts as
// let go; past it the amount starts again from 0, so there's no jump.
export function applyDeadzone(x, y, dz) {
  const m = Math.hypot(x, y)
  if (m <= dz || m === 0) return { x: 0, y: 0, m: 0 }
  const scaled = Math.min(1, (m - dz) / (1 - dz))
  return { x: (x / m) * scaled, y: (y / m) * scaled, m: scaled }
}

function pressed(gp, i) {
  const b = gp.buttons[i]
  if (!b) return false
  return i === PAD_LT || i === PAD_RT ? b.value > TRIGGER_AT || (b.pressed && b.value === 0) : b.pressed
}

const fakeKey = (code) => ({ code, repeat: false, target: null, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault() {} })

function keyDown(bm, action) {
  const code = getKeyFor(action)
  if (code) bm._onKeyDown?.(fakeKey(code))
}

function keyUp(bm, action) {
  const code = getKeyFor(action)
  if (code) bm._onKeyUp?.(fakeKey(code))
}

// Lets go of every button the controller is holding.
function releasePad(bm) {
  for (const i of pad.down) {
    if (PAD_KEYS[i]) keyUp(bm, PAD_KEYS[i])
    if (i === PAD_RT) bm._fireHeld = bm._padFire = false
    if (i === PAD_LT) bm.tryMode?.setAim(false)
  }
  pad.down.clear()
  pad.run = false
  bm._padMove = null
}

function onPress(bm, i) {
  const play = bm.survival
  if (i === PAD_START) {
    if (play?.shop?.panelOpen) play.shop.closePanel()
    else bm.toggleMenu?.()
    return
  }
  // Any other screen up (Choose Your Weapon, the shop...): PadMenu.js has
  // the buttons.
  const own = bm.menuOpen || bm.pickerOpen
  const screen = own || !!bm.mouseScreenOpen?.(true)
  if (i === PAD_BACK) {
    if (own || !screen) bm.togglePicker?.()
    return
  }
  if (screen) return
  // The story's Freeze (GemPowers.js) takes the right stick's click.
  if (i === PAD_R3 && play?.active && play.goldFog?.line?.gems?.white) play.goldFog.freeze()
  else if (PAD_KEYS[i]) keyDown(bm, PAD_KEYS[i])
  else if (i === PAD_RT) {
    if (play?.active && play.holding?.kind === 'block') play.placeHeldBlock()
    else {
      bm._fireHeld = bm._padFire = true
      bm.tryMode.fire()
    }
  } else if (i === PAD_LT) {
    // You Are the Horde: the howl, like a right click (HordeMode.js).
    if (play?.active && play.horde) {
      play.horde.howl()
      return
    }
    if (play?.active && (play.kart?.rightClick() || play.vehicles?.rightClick())) return
    if (play?.active && play.holding?.kind === 'block') play.placeHeldBlock()
    else bm.tryMode.setAim(true)
  } else if (i === PAD_LB && play?.active && (play.goldFog?.line?.gems?.red || play.goldFog?.line?.gloves?.on)) {
    // The story's Gem Blast (GemPowers.js) or rock (GoldGloves.js); RB still changes weapon.
    play.goldFog.blast()
  } else if (i === PAD_LB || i === PAD_RB) {
    const dir = i === PAD_RB ? 1 : -1
    if (play?.active && play.inv) play.inv.select((((play.inv.active + dir) % 10) + 10) % 10)
    else bm._selectHotbarSlot?.((((bm.activeHotbarIndex + dir) % 10) + 10) % 10)
  } else if (i === PAD_L3) {
    // A click of the left stick runs until the stick is let go.
    pad.run = !pad.run
  }
}

function onRelease(bm, i) {
  if (PAD_KEYS[i]) keyUp(bm, PAD_KEYS[i])
  else if (i === PAD_RT) bm._fireHeld = bm._padFire = false
  else if (i === PAD_LT) bm.tryMode.setAim(false)
}

// Controller button icons (2026-12-13): once a controller is used, key
// hints name its buttons (PlayStation shapes for a Sony pad, Xbox letters
// for any other); a real key, mouse click/move or touch switches back.
function padStyleOf(gp) {
  return /054c|playstation|dualsense|dualshock|wireless controller/i.test(gp?.id || '') ? 'ps' : 'xbox'
}
// ---------- For PadMenu.js (menus with a controller) ----------

// Player 1's controller, or null (none, or Controller Support is off).
export function menuPad(game) {
  return game?.settings?.controllerSupport === false ? null : findPad()
}
export const padDown = pressed
// A press a menu used: the game doesn't also get it when the menu closes.
export function eatPress(i) {
  pad.down.add(i)
}
// Clicks the controller makes on a menu aren't the mouse coming back.
export function whilePadActs(fn) {
  pad.acting = true
  try { fn() } finally { pad.acting = false }
}

let hintListeners = false
export function usePadHints(gp) {
  if (!padHints()) setPadHints(padStyleOf(gp))
  if (hintListeners || typeof window === 'undefined') return
  hintListeners = true
  const back = () => { if (padHints() && !pad.acting) setPadHints(null) }
  window.addEventListener('keydown', back, true)
  window.addEventListener('mousedown', back, true)
  window.addEventListener('touchstart', back, { capture: true, passive: true })
  window.addEventListener('mousemove', (e) => {
    if (Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0) > 3) back()
  }, { capture: true, passive: true })
}

// A screen that takes the controller is up (looked at a few times a second:
// it reads the page).
let screenAt = -1e9
let screenUp = false
function padScreen(bm) {
  const now = performance.now()
  if (now - screenAt > 100) {
    screenAt = now
    screenUp = !!bm.mouseScreenOpen?.(true)
  }
  return screenUp
}

function updatePad(bm, dt) {
  const set = S(bm)
  const gp = set.controllerSupport === false ? null : findPad()
  const playing = !!bm.tryMode?.active
  if (!gp || !playing) {
    if (pad.wasActive || pad.down.size) releasePad(bm)
    pad.wasActive = false
    return
  }
  pad.wasActive = true
  // Buttons: press on the way down, let go on the way up.
  const n = Math.min(gp.buttons.length, 16)
  for (let i = 0; i < n; i++) {
    const on = pressed(gp, i)
    if (on && !pad.down.has(i)) {
      pad.down.add(i)
      bm._assistInputAt = performance.now()
      usePadHints(gp)
      onPress(bm, i)
    } else if (!on && pad.down.has(i)) {
      pad.down.delete(i)
      onRelease(bm, i)
    }
  }
  if (bm.menuOpen || bm.pickerOpen || padScreen(bm)) {
    bm._padMove = null
    return
  }
  const dzRaw = Number(set.stickDeadzone)
  const dz = Math.max(0, Math.min(0.9, (Number.isFinite(dzRaw) ? dzRaw : 15) / 100))
  // Left stick: walk (pushed up = forward).
  const mv = applyDeadzone(gp.axes[0] || 0, gp.axes[1] || 0, dz)
  if (mv.m > 0) {
    bm._padMove = { x: mv.x, y: -mv.y, run: pad.run }
    bm._assistInputAt = performance.now()
    usePadHints(gp)
  }
  else {
    bm._padMove = null
    pad.run = false
  }
  // Right stick: look, on a curve so small pushes aim finely.
  const lk = applyDeadzone(gp.axes[2] || 0, gp.axes[3] || 0, dz)
  if (lk.m > 0) {
    // Aim Assist (AimAssist.js) sees you looking, and slows the turn near a zombie.
    bm._assistInputAt = bm._assistLookAt = performance.now()
    const curve = lk.m // direction (x, y) times m again: m * m overall
    const rate = PAD_LOOK * ((set.sensitivity ?? 100) / 100) * (bm.tryMode.aimLookScale?.() ?? 1) * (bm._assistFriction ?? 1) * dt
    bm._yaw -= lk.x * curve * rate
    bm._pitch = clampPitch(bm._pitch - lk.y * curve * rate * (set.invertY ? -1 : 1))
  }
}

// Controller Vibration (12): a short rumble (strength 0-1, ms long).
export function padRumble(bm, strength, ms) {
  if (!pad.wasActive || S(bm).controllerVibration === false) return
  const gp = findPad()
  const act = gp?.vibrationActuator
  if (!act?.playEffect) return
  try {
    act.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: Math.min(1, strength * 1.2) })?.catch?.(() => {})
  } catch { /* this controller can't rumble */ }
}

// Phone Buzz (2026-12-13): a tiny buzz when my shot lands, a bigger one
// on a kill, and one when I get hurt. Phones only: Android browsers can
// buzz; iPhones (Safari) can't, so the setting row hides there and on
// computers (phoneBuzzWorks). Hits are spaced out so a fast gun doesn't
// buzz non-stop.
const BUZZ = { hit: [12, 90], kill: [35, 0], hurt: [60, 250] }
const buzzLast = {}
export function phoneBuzzWorks() {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' && !!window.matchMedia?.('(pointer: coarse)').matches
  } catch { return false }
}
export function phoneBuzz(game, kind) {
  const b = BUZZ[kind]
  if (!b || game?.settings?.phoneVibration === false || document.hidden || !phoneBuzzWorks()) return
  const now = performance.now()
  if (b[1] && now - (buzzLast[kind] || -1e9) < b[1]) return
  buzzLast[kind] = now
  try { navigator.vibrate(b[0]) } catch { /* this phone can't buzz */ }
}

export function padConnected() {
  return !!findPad()
}

// ---------- Hold to Interact (22) ----------

// Use pressed: straight away, or after holding it the chosen time
// (a ring fills round the crosshair meanwhile).
export function startUse(bm) {
  const need = Number(S(bm).holdToInteract) || 0
  if (need <= 0) {
    bm._tryUseFromCamera()
    return
  }
  bm._useHold = { t: 0, need }
}

export function endUse(bm) {
  bm._useHold = null
  showRing(0)
}

let ringEl = null

function showRing(p) {
  if (!p) {
    if (ringEl) ringEl.style.display = 'none'
    return
  }
  if (!ringEl) {
    ringEl = document.createElement('div')
    ringEl.id = 'use-hold-ring'
    ringEl.setAttribute('aria-hidden', 'true')
    document.body.appendChild(ringEl)
  }
  ringEl.style.display = 'block'
  ringEl.style.setProperty('--p', `${Math.round(p * 100)}%`)
}

function updateUseHold(bm, dt) {
  const h = bm._useHold
  if (!h) return
  if (!bm.tryMode?.active || bm.menuOpen || bm.pickerOpen) {
    endUse(bm)
    return
  }
  h.t += dt
  if (h.t >= h.need) {
    endUse(bm)
    bm._tryUseFromCamera()
    return
  }
  showRing(h.t / h.need)
}

// ---------- Gyro Aim (20, phones) ----------

let gyro = null
let gyroListening = false
let gyroAsked = false

function onMotion(e) {
  const r = e.rotationRate
  if (r) gyro = { beta: r.beta || 0, gamma: r.gamma || 0, at: performance.now() }
}

// Starts listening to the phone's turning. iPhones ask first, and only
// from a tap - so this is also called on the first touch of a game.
export function ensureGyro(on) {
  if (!on) {
    if (gyroListening) window.removeEventListener('devicemotion', onMotion)
    gyroListening = false
    gyro = null
    return
  }
  if (gyroListening || typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return
  const start = () => {
    if (gyroListening) return
    window.addEventListener('devicemotion', onMotion)
    gyroListening = true
  }
  const ask = window.DeviceMotionEvent.requestPermission
  if (typeof ask === 'function') {
    if (gyroAsked) return
    gyroAsked = true
    ask.call(window.DeviceMotionEvent).then((r) => {
      if (r === 'granted') start()
      else gyroAsked = false
    }).catch(() => { gyroAsked = false })
  } else start()
}

const DEG = Math.PI / 180
// Phone turning (degrees per second) -> look speed at 100% sensitivity.
const GYRO_SCALE = 1

// Turning the phone turns the view (BuildTouch.update, while playing).
export function gyroLook(bm, dt) {
  const set = S(bm)
  if (!set.gyroAim || !gyro || performance.now() - gyro.at > 400) return
  const angle = Number(screen.orientation?.angle ?? window.orientation ?? 0)
  let yaw
  let pitch
  // Which way the phone is held changes which of its axes is "up".
  if (angle === 90) { yaw = gyro.beta; pitch = -gyro.gamma }
  else if (angle === 270 || angle === -90) { yaw = -gyro.beta; pitch = gyro.gamma }
  else if (angle === 180) { yaw = -gyro.gamma; pitch = -gyro.beta }
  else { yaw = gyro.gamma; pitch = gyro.beta }
  const k = DEG * GYRO_SCALE * ((set.sensitivity ?? 100) / 100) * (bm.tryMode.aimLookScale?.() ?? 1) * dt
  bm._yaw += yaw * k
  bm._pitch = clampPitch(bm._pitch + pitch * k * (set.invertY ? -1 : 1))
}

// ---------- Every frame (BuildMode.update, before the camera turns) ----------

export function controlsTick(bm, dt) {
  try {
    updatePad(bm, dt)
  } catch { /* a strange controller never stops the game */ }
  drainLook(bm, dt)
  updateUseHold(bm, dt)
}
