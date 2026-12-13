// Aim Assist (2026-12-13 polish list, idea 3): phones and controllers
// only - never the mouse. Settings > Controls > Aim Assist, 0-100%
// (0 = off, default 50%).
// Every frame (BuildMode.update, after controlsTick), while you play:
//   - finds the zombie nearest the crosshair inside ASSIST_CONE (wider
//     while aiming down the sights), within ASSIST_RANGE blocks, that a
//     wall doesn't hide (one ray, re-checked every LOS_EVERY seconds);
//   - pull: turns your view gently toward its chest, but only while you
//     are doing something (looking, walking, firing or aiming) - it
//     never aims for you while you stand still;
//   - slow-down: near the zombie, stick and finger look turn slower
//     (bm._assistFriction, read by ControlSettings.updatePad and
//     BuildTouch._lookBy), so the crosshair "sticks" a little.
// Zombies only: no assist in the party modes (Deathmatch and the rest -
// real players there use mice too, so it stays fair).
// No imports from the game's big files on purpose (BuildMode imports this).
import { MOB_HEIGHT } from './PlayRules.js'
import { SHOOT_THROUGH } from './SpecialBlocks.js'

const DEG = Math.PI / 180
const ASSIST_CONE = 7 * DEG
const ASSIST_CONE_AIM = 10 * DEG
const ASSIST_RANGE = 30
// How fast the pull closes the gap at 100% (share per second), and its top speed.
const PULL_RATE = 7
const PULL_MAX = 45 * DEG
// Slow-down at 100%: look turns this much slower right over a zombie.
const FRICTION = 0.45
const FRICTION_CONE = 3.5 * DEG
// A controller counts as "in use" this long after its last stick or button.
const PAD_RECENT_MS = 2000
// Doing something = looking/walking/firing within this long.
const ACTIVE_MS = 350
const LOS_EVERY = 0.15
const CHEST = 0.62
const PITCH_MAX = Math.PI / 2 - 0.01

const touchDevice = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none) and (pointer: coarse)').matches

export function aimAssistStrength(settings) {
  const v = Number(settings?.aimAssist)
  return Math.max(0, Math.min(100, Number.isFinite(v) ? v : 50)) / 100
}

// The phone or controller said "I'm being used" (look, walk, a button).
export function assistInput(bm) {
  if (bm) bm._assistInputAt = performance.now()
}

function wrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a))
}

// Can the eye see this point? (one ray through the blocks)
function canSee(bm, eye, tx, ty, tz, dist) {
  const rc = bm._raycaster
  if (!rc || !bm._raycastGridAligned) return true
  const o = rc.ray.origin.clone()
  const d = rc.ray.direction.clone()
  rc.ray.origin.copy(eye)
  rc.ray.direction.set(tx - eye.x, ty - eye.y, tz - eye.z).normalize()
  let wall
  try { wall = bm._raycastGridAligned(SHOOT_THROUGH) } catch { wall = null }
  rc.ray.origin.copy(o)
  rc.ray.direction.copy(d)
  return !wall || wall.t >= dist - 0.05
}

function stop(bm) {
  bm._assistFriction = 1
  bm._assistTarget = null
}

export function aimAssistTick(bm, dt) {
  const surv = bm.survival
  const k = aimAssistStrength(bm.game?.settings)
  const now = performance.now()
  if (!k || !dt || !bm.tryMode?.active || !surv?.active || surv.dead || surv.party || bm.menuOpen || bm.pickerOpen || bm.tryMode.view) return stop(bm)
  const touch = touchDevice()
  const padOn = now - (bm._assistInputAt || -1e9) < PAD_RECENT_MS
  if (!touch && !padOn) return stop(bm)
  const zs = surv.zombies
  if (!zs?.length) return stop(bm)
  const B = surv.B || 1
  const eye = bm.camera.position
  const yaw = bm._yaw
  const pitch = bm._pitch
  const cone = bm.tryMode.aiming ? ASSIST_CONE_AIM : ASSIST_CONE
  let best = null
  let bestOff = cone
  for (const z of zs) {
    if (!z || z.dead || z.hp <= 0) continue
    const h = MOB_HEIGHT * (z.size || 1) * (z.tall || 1)
    const tx = z.x * B
    const ty = (z.y + h * CHEST) * B
    const tz = z.z * B
    const dx = tx - eye.x
    const dy = ty - eye.y
    const dz = tz - eye.z
    const flat = Math.hypot(dx, dz)
    const dist = Math.hypot(flat, dy)
    if (dist < 0.01 || dist > ASSIST_RANGE * B) continue
    const wantYaw = Math.atan2(-dx, -dz)
    const wantPitch = Math.atan2(dy, flat)
    const offYaw = wrap(wantYaw - yaw)
    const offPitch = wantPitch - pitch
    const off = Math.hypot(offYaw * Math.cos(pitch), offPitch)
    if (off >= bestOff) continue
    bestOff = off
    best = { z, tx, ty, tz, dist, offYaw, offPitch, off }
  }
  if (!best) return stop(bm)
  // The wall check: kept for LOS_EVERY seconds per zombie.
  const prev = bm._assistTarget
  if (prev && prev.z === best.z && now - prev.at < LOS_EVERY * 1000) {
    best.seen = prev.seen
    best.at = prev.at
  } else {
    best.seen = canSee(bm, eye, best.tx, best.ty, best.tz, best.dist)
    best.at = now
  }
  bm._assistTarget = best
  if (!best.seen) return void (bm._assistFriction = 1)
  // Slow-down right over the zombie.
  bm._assistFriction = best.off < FRICTION_CONE ? 1 - FRICTION * k : 1
  // Pull, only while you're doing something.
  const busy = bm._fireHeld || bm.tryMode.aiming || bm._padMove || bm._touchMove || now - (bm._assistLookAt || -1e9) < ACTIVE_MS
  if (!busy) return
  const share = 1 - Math.exp(-PULL_RATE * k * dt)
  const cap = PULL_MAX * k * dt
  const clampStep = (v) => Math.max(-cap, Math.min(cap, v * share))
  bm._yaw += clampStep(best.offYaw)
  bm._pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, bm._pitch + clampStep(best.offPitch)))
}
