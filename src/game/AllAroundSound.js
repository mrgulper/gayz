// All-around Sound (2026-12-25, twenty-fourth idea list #6). Before, a
// sound only leaned to the left or right ear, so a zombie behind you
// sounded just like one in front.
//
// - A sound with a place (`Spot`, from BuildSurvival._panTo) plays through
//   the browser's own 3D sound (a PannerNode, HRTF): with headphones you
//   hear it in front, behind, above or below. It stays where it is in the
//   world while it plays, so turning your head finds it.
// - Because front and back are easy to mix up, a sound behind you is also
//   a little duller and softer, and one above you a little brighter.
// - Zombies further off are quieter (fade).
//
// Settings > Audio > All-around Sound; off (or Positional Audio off, Mono,
// Couch Co-op's two pairs of ears) goes back to left and right, or none.
// Only MAX_LIVE sounds at once are done this way, the rest left and right:
// it costs a slow device more. Everything here is in blocks. Numbers are
// guesses.

const MAX_LIVE = 10
const LIVE_MS = 2600 // longer than any sound that has a place
const OPEN = 20000 // hz: nothing taken away
const BEHIND = 2400 // ...straight behind you
const BEHIND_GAIN = 0.8
const ABOVE_DB = 6
const FADE_FROM = 6 // blocks
const FADE_LEAST = 0.45

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

// Where a sound is. Also works as the plain left/right number (-1..1) it
// used to be: `Math.max(-1, spot)`, `spot || 0` and `spot < 0` all still do.
export class Spot {
  constructor(pan, x, y, z) {
    this.pan = pan
    this.x = x
    this.y = y
    this.z = z
  }

  valueOf() {
    return this.pan
  }
}

const ears = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0 }
let on = true
let live = [] // { spot, low, gain, fade, until }
let warmed = null

export const allAround = {
  get on() { return on },
  get live() { return live.length },
  set(v) { on = !!v },
}

// How a sound at `spot` reaches me: d blocks away, ahead (1 in front, -1
// behind), up (1 straight above).
export function heard(spot, e = ears) {
  const dx = spot.x - e.x
  const dy = spot.y - e.y
  const dz = spot.z - e.z
  const d = Math.hypot(dx, dy, dz)
  if (d < 0.4) return { d, ahead: 1, up: 0 }
  return { d, ahead: (dx * e.fx + dy * e.fy + dz * e.fz) / d, up: dy / d }
}

// The extra help on top of the browser's 3D sound: { cut (hz), gain, db }.
export function shade(h, fade) {
  const behind = clamp(-h.ahead, 0, 1)
  const far = fade && h.d > FADE_FROM ? Math.max(FADE_LEAST, FADE_FROM / (FADE_FROM + 0.6 * (h.d - FADE_FROM))) : 1
  return {
    cut: OPEN * (BEHIND / OPEN) ** behind,
    gain: far * (1 - (1 - BEHIND_GAIN) * behind),
    db: ABOVE_DB * clamp(h.up, 0, 1),
  }
}

const put = (param, v) => { if (param) param.value = v }

function moveEars(ctx) {
  const l = ctx.listener
  if (l.positionX) {
    put(l.positionX, ears.x)
    put(l.positionY, ears.y)
    put(l.positionZ, ears.z)
    put(l.forwardX, ears.fx)
    put(l.forwardY, ears.fy)
    put(l.forwardZ, ears.fz)
    put(l.upX, ears.ux)
    put(l.upY, ears.uy)
    put(l.upZ, ears.uz)
  } else {
    // Older browsers.
    l.setPosition?.(ears.x, ears.y, ears.z)
    l.setOrientation?.(ears.fx, ears.fy, ears.fz, ears.ux, ears.uy, ears.uz)
  }
}

// Once a frame (BuildMode.update): my ears are where the camera is.
export function hearFrom(ctx, camera, blockSize) {
  const m = camera.matrixWorld.elements
  ears.x = camera.position.x / blockSize
  ears.y = camera.position.y / blockSize
  ears.z = camera.position.z / blockSize
  ears.fx = -m[8]
  ears.fy = -m[9]
  ears.fz = -m[10]
  ears.ux = m[4]
  ears.uy = m[5]
  ears.uz = m[6]
  if (!live.length || !ctx) return
  const now = performance.now()
  live = live.filter((n) => n.until > now)
  if (!live.length) return
  moveEars(ctx)
  for (const n of live) {
    const s = shade(heard(n.spot), n.fade)
    n.low.frequency.setTargetAtTime(s.cut, ctx.currentTime, 0.05)
    n.gain.gain.setTargetAtTime(s.gain, ctx.currentTime, 0.05)
  }
}

function panner(ctx) {
  const p = ctx.createPanner()
  p.panningModel = 'HRTF'
  p.rolloffFactor = 0 // how loud it is gets decided here (shade)
  return p
}

// The first 3D sound makes the browser load its ear shapes, and stays
// silent until it has: done once, early, with nothing to hear.
function warm(ctx) {
  if (warmed === ctx) return
  warmed = ctx
  const g = ctx.createGain()
  g.gain.value = 0
  const src = ctx.createBufferSource()
  src.buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate / 10), ctx.sampleRate)
  src.connect(panner(ctx)).connect(g).connect(ctx.destination)
  src.start()
}

export function warmAllAround(ctx) {
  try {
    if (on && ctx?.createPanner) warm(ctx)
  } catch { /* left and right, then */ }
}

// Where a sound goes on its way to `out`: a node to connect it to.
// pan: a Spot, or just left (-1) .. right (1). fade: quieter further off.
export function placeSound(ctx, out, pan, fade = false) {
  if (pan instanceof Spot && on && ctx.createPanner && live.length < MAX_LIVE) {
    const s = shade(heard(pan), fade)
    moveEars(ctx)
    const low = ctx.createBiquadFilter()
    low.type = 'lowpass'
    low.frequency.value = s.cut
    const gain = ctx.createGain()
    gain.gain.value = s.gain
    const p = panner(ctx)
    if (p.positionX) {
      put(p.positionX, pan.x)
      put(p.positionY, pan.y)
      put(p.positionZ, pan.z)
    } else p.setPosition(pan.x, pan.y, pan.z)
    let last = low
    if (s.db > 0.5) {
      const high = ctx.createBiquadFilter()
      high.type = 'highshelf'
      high.frequency.value = 5000
      high.gain.value = s.db
      last = last.connect(high)
    }
    last.connect(gain).connect(p).connect(out)
    live.push({ spot: pan, low, gain, fade, until: performance.now() + LIVE_MS })
    return low
  }
  const v = clamp(Number(pan) || 0, -1, 1)
  if (!v || !ctx.createStereoPanner) return out
  const p = ctx.createStereoPanner()
  p.pan.value = v
  p.connect(out)
  return p
}
