// Quicksand (2026-12-14, Gaymi's nineteenth idea list #1: "new special
// block + sandy patches in desert areas: you sink slowly, jump/mash to
// climb out; zombies sink too - lure them in").
//
// The block: `quicksand` (SpecialBlocks.js, `sink: true`). It isn't solid
// (BuildMode._cellSolidTop gives 0), so you and zombies go into it - but
// slowly, not like falling:
//   - You: walk at WALK speed, sink SINK blocks a second. Each NEW press of
//     Jump (mashing, not holding) pushes you up MASH_UP; pressing Jump
//     against the edge with your head out climbs you out (like leaving a
//     pool). Head under: the screen goes sandy and, while playing, you
//     lose SMOTHER hp each SMOTHER_EVERY seconds.
//   - Zombies: walk at Z_WALK, sink Z_SINK, only little hops (Z_JUMP), and
//     lose Z_SMOTHER_DPS a second once their head is under - lure them in
//     (a kill like any other).
// The open world puts pits of it (two blocks deep) in deserts
// (OpenWorld.js, quicksandAt). Works in Try Map and Play. Every number is
// a guess.

import { t } from './i18n.js'

export const QUICKSAND = 'quicksand'
export const SINK = 0.35
export const MASH_UP = 3.4
export const DRAG = 14
export const WALK = 0.3
export const EXIT_UP = 9.8
export const SMOTHER = 5
export const SMOTHER_EVERY = 1
export const Z_WALK = 0.25
export const Z_SINK = 0.5
export const Z_JUMP = 2.5
export const Z_SMOTHER_DPS = 12
// Desert pits: one chance per GRID x GRID cells of desert, R_MIN..R_MAX wide.
export const GRID = 24
export const CHANCE = 0.3
export const R_MIN = 2
export const R_MAX = 4.5

// Whether (x, z) is in a desert pit. `hash` is OpenWorld's seeded hash2.
// Each pit sits well inside its own grid cell, so a column only checks
// its own cell.
export function quicksandAt(x, z, hash) {
  const gx = Math.floor(x / GRID)
  const gz = Math.floor(z / GRID)
  if (hash(gx, gz, 611) >= CHANCE) return false
  const room = GRID - 2 * (R_MAX + 1)
  const cx = gx * GRID + R_MAX + 1 + hash(gx, gz, 612) * room
  const cz = gz * GRID + R_MAX + 1 + hash(gx, gz, 613) * room
  const r = R_MIN + hash(gx, gz, 614) * (R_MAX - R_MIN)
  // A bit lumpy round the edge, not a perfect circle.
  const lump = 0.8 + 0.35 * hash(x, z, 615)
  return Math.hypot(x + 0.5 - cx, z + 0.5 - cz) <= r * lump
}

// Your up/down speed in quicksand this step. mash = a fresh Jump press,
// climb = pressing Jump against the edge with your head out.
export function sandVel(vy, mash, climb, dt) {
  if (climb) return Math.max(vy, EXIT_UP)
  if (mash) return Math.max(vy, MASH_UP)
  return Math.max(vy - DRAG * dt, -SINK)
}

// Each frame while playing: a "mash Jump" hint the first time you step in
// (again after HINT_GAP), and with your head under, SMOTHER every
// SMOTHER_EVERY seconds. tm = BuildTryMode (keeps the timers).
export const HINT_GAP = 30
export function smother(tm, headIn, dt) {
  const s = tm.bm.survival
  const now = performance.now() / 1000
  if (tm._inSand && s?.active && !s.dead && !s.spectating && !(now < (tm._sandHintAt || 0))) {
    tm._sandHintAt = now + HINT_GAP
    s._message(t('qsHint'), 3)
  }
  if (!headIn || !s?.active || s.dead || s.spectating) {
    tm._sandT = 0
    return
  }
  tm._sandT = (tm._sandT || 0) + dt
  if (tm._sandT < SMOTHER_EVERY) return
  tm._sandT -= SMOTHER_EVERY
  s._hurtPlayer(SMOTHER, null, 'quicksand')
}

// A zombie in quicksand? -> 0 no, 1 yes, 2 head under too. Checked
// once a step, before its speed is used (speed x Z_WALK).
export function zombieSandAt(bm, zb, height) {
  const x = Math.floor(zb.x)
  const z = Math.floor(zb.z)
  const feet = bm.getBlockAt(x, Math.floor(zb.y + 0.05), z) === QUICKSAND
  const head = bm.getBlockAt(x, Math.floor(zb.y + height * 0.85), z) === QUICKSAND
  return head ? 2 : feet ? 1 : 0
}

// ...and after its jump and gravity were worked out, before it moves up or
// down: slow sinking, small hops, smothering once its head is under.
export function zombieSand(zb, sand, dt) {
  zb.vy = zb.vy > 0 ? Math.min(zb.vy, Z_JUMP) : Math.max(zb.vy, -Z_SINK)
  if (sand < 2) return
  zb.health -= Z_SMOTHER_DPS * dt
  zb.flash = Math.max(zb.flash || 0, 0.05)
}
