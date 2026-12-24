// The zombies' silly voices (2026-12-24, Gaymi: "the sound for the zombies
// could be more funny" - picked: "funny, the story stays scary").
//
// - moan(): a normal moan, made silly. Mostly the real recordings bent
//   like a cartoon (sliding up into a question, wobbling, dropping like a
//   slowing record), sometimes a made-up "bluuuh" / "wuh-wuh" voice.
// - bite(): "nom nom nom", or a bent snarl. death(): a slide whistle down
//   and a thump, a balloon letting go, "bleeeh", or a sad "wah wah waaah".
// - goof(): what a zombie does instead of moaning (FunnyZombies.js):
//   raspberry, giggle, snore, yawn (burp and hiccup are Audio's own).
//
// The story (The Gold Fog) keeps the old scary growls: Audio.scary().
// Everything goes to the zombie sound slider. Made on the spot, so there
// is nothing to load and it works offline.

const rnd = (a, b) => a + Math.random() * (b - a)
const pick = (list) => list[Math.floor(Math.random() * list.length)]

// The real recordings bent: [time 0..1, speed] points and a wobble
// (times a second, how much).
const BENDS = [
  { rate: [[0, 1], [0.45, 0.85], [1, 1.75]] }, // "huuuuh?"
  { rate: [[0, 1.5], [0.3, 1.9], [1, 0.75]] }, // "wooaah"
  { rate: [[0, 1.55], [1, 1.45]], wobble: [7, 0.28] }, // a wobbly goat
  { rate: [[0, 1.2], [0.5, 1], [1, 0.4]] }, // a record slowing down
  { rate: [[0, 2.1], [1, 1.9]], wobble: [11, 0.12] }, // a tiny voice
]

// Where a sound goes: panned to where the zombie is.
function place(ctx, out, pan) {
  if (!pan || !ctx.createStereoPanner) return out
  const p = ctx.createStereoPanner()
  p.pan.value = Math.max(-1, Math.min(1, pan))
  p.connect(out)
  return p
}

function bent(ctx, out, buffer, gain, pitch = 1, bend = pick(BENDS)) {
  const src = ctx.createBufferSource()
  src.buffer = buffer
  const now = ctx.currentTime
  const avg = bend.rate.reduce((n, [, r]) => n + r, 0) / bend.rate.length
  const len = buffer.duration / (avg * pitch)
  bend.rate.forEach(([t, r], i) => (i ? src.playbackRate.linearRampToValueAtTime(r * pitch, now + t * len) : src.playbackRate.setValueAtTime(r * pitch, now)))
  if (bend.wobble) {
    const lfo = ctx.createOscillator()
    const depth = ctx.createGain()
    lfo.frequency.value = bend.wobble[0]
    depth.gain.value = bend.wobble[1] * pitch
    lfo.connect(depth).connect(src.playbackRate)
    lfo.start(now)
    lfo.stop(now + len + 1)
  }
  const g = ctx.createGain()
  g.gain.value = gain
  src.connect(g).connect(out)
  src.start(now)
}

// Mouth shapes: the two loudest tones of each vowel.
const VOWELS = { a: [760, 1180], e: [480, 1800], o: [450, 820], u: [320, 720], i: [300, 2200], m: [220, 600] }

// A made-up voice. pitch: [time, hz] points; mouth: [time, vowel] points;
// loud: [time, 0..1] points (all in seconds). rasp: how breathy.
function voice(ctx, out, { pitch, mouth, loud, gain = 0.5, rasp = 0.06, wobble = null }, at = 0) {
  const now = ctx.currentTime + at
  const len = loud[loud.length - 1][0]
  const env = ctx.createGain()
  env.gain.setValueAtTime(0.0001, now)
  for (const [t, v] of loud) env.gain.linearRampToValueAtTime(Math.max(0.0001, v * gain), now + t)
  env.connect(out)
  const osc = ctx.createOscillator()
  osc.type = 'sawtooth'
  pitch.forEach(([t, hz], i) => (i ? osc.frequency.exponentialRampToValueAtTime(hz, now + t) : osc.frequency.setValueAtTime(hz, now)))
  if (wobble) {
    const lfo = ctx.createOscillator()
    const depth = ctx.createGain()
    lfo.frequency.value = wobble[0]
    depth.gain.value = wobble[1]
    lfo.connect(depth).connect(osc.frequency)
    lfo.start(now)
    lfo.stop(now + len)
  }
  const breath = noise(ctx, len, rasp)
  for (const n of [0, 1]) {
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.Q.value = n ? 9 : 6
    mouth.forEach(([t, v], i) => (i ? f.frequency.linearRampToValueAtTime(VOWELS[v][n], now + t) : f.frequency.setValueAtTime(VOWELS[v][n], now)))
    osc.connect(f)
    breath.connect(f)
    const g = ctx.createGain()
    g.gain.value = n ? 0.7 : 1.3
    f.connect(g).connect(env)
  }
  osc.start(now)
  osc.stop(now + len + 0.02)
  breath.start(now)
  return len
}

function noise(ctx, len, gain = 1) {
  const buf = ctx.createBuffer(1, Math.max(1, Math.ceil(ctx.sampleRate * len)), ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * gain
  const src = ctx.createBufferSource()
  src.buffer = buf
  return src
}

// A tone sliding between points, with its own loudness.
function slide(ctx, out, type, points, gain, at = 0, wobble = null) {
  const now = ctx.currentTime + at
  const len = points[points.length - 1][0]
  const osc = ctx.createOscillator()
  osc.type = type
  points.forEach(([t, hz], i) => (i ? osc.frequency.exponentialRampToValueAtTime(hz, now + t) : osc.frequency.setValueAtTime(hz, now)))
  if (wobble) {
    const lfo = ctx.createOscillator()
    const depth = ctx.createGain()
    lfo.frequency.value = wobble[0]
    depth.gain.value = wobble[1]
    lfo.connect(depth).connect(osc.frequency)
    lfo.start(now)
    lfo.stop(now + len)
  }
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, now)
  g.gain.linearRampToValueAtTime(gain, now + 0.02)
  g.gain.setValueAtTime(gain, now + len * 0.75)
  g.gain.linearRampToValueAtTime(0.0001, now + len)
  osc.connect(g).connect(out)
  osc.start(now)
  osc.stop(now + len + 0.02)
}

// Air flapping something loose (lips, a balloon's neck): noise and a buzz
// cut up `flap` times a second.
function flap(ctx, out, len, from, to, hz, gain) {
  const now = ctx.currentTime
  const env = ctx.createGain()
  env.gain.setValueAtTime(0.0001, now)
  env.gain.linearRampToValueAtTime(gain, now + 0.03)
  env.gain.setValueAtTime(gain, now + len * 0.6)
  env.gain.linearRampToValueAtTime(0.0001, now + len)
  env.connect(out)
  const chop = ctx.createGain()
  chop.gain.value = 0.5
  const lfo = ctx.createOscillator()
  lfo.type = 'square'
  lfo.frequency.setValueAtTime(from, now)
  lfo.frequency.exponentialRampToValueAtTime(to, now + len)
  const depth = ctx.createGain()
  depth.gain.value = 0.5
  lfo.connect(depth).connect(chop.gain)
  const band = ctx.createBiquadFilter()
  band.type = 'lowpass'
  band.frequency.value = hz * 5
  const buzz = ctx.createOscillator()
  buzz.type = 'sawtooth'
  buzz.frequency.setValueAtTime(hz, now)
  buzz.frequency.exponentialRampToValueAtTime(hz * 0.7, now + len)
  const air = noise(ctx, len, 0.5)
  buzz.connect(band)
  air.connect(band)
  band.connect(chop).connect(env)
  for (const n of [lfo, buzz]) {
    n.start(now)
    n.stop(now + len + 0.02)
  }
  air.start(now)
}

const MOANS = [
  // "Bluuuuuh?"
  (c, o, p) => voice(c, o, { pitch: [[0, 105 * p], [0.7, 88 * p], [1.2, 190 * p]], mouth: [[0, 'm'], [0.12, 'u'], [0.8, 'a'], [1.2, 'u']], loud: [[0.1, 0.9], [0.9, 0.8], [1.25, 0]] }),
  // "Wuh wuh wuh wuuuh."
  (c, o, p) => {
    let at = 0
    for (let i = 0; i < 4; i++) {
      const long = i === 3 ? 0.55 : 0.2
      voice(c, o, { pitch: [[0, (118 - i * 8) * p], [long, (84 - i * 5) * p]], mouth: [[0, 'u'], [long * 0.4, 'a'], [long, 'u']], loud: [[0.04, 0.9], [long * 0.6, 0.7], [long, 0]] }, at)
      at += long + 0.03
    }
  },
  // "Eeeeeh... oooh!"
  (c, o, p) => voice(c, o, { pitch: [[0, 150 * p], [0.5, 135 * p], [0.62, 260 * p], [1.1, 120 * p]], mouth: [[0, 'e'], [0.5, 'e'], [0.65, 'o'], [1.1, 'u']], loud: [[0.06, 0.8], [0.5, 0.6], [0.7, 1], [1.15, 0]], wobble: [6, 9] }),
]

// samples: the loaded zmoan recordings. scale -> pitch: bigger = deeper.
export function sillyMoan(ctx, out, pan, pitch, samples) {
  const to = place(ctx, out, pan)
  if (samples?.length && Math.random() < 0.6) bent(ctx, to, pick(samples), 0.45, pitch)
  else pick(MOANS)(ctx, to, pitch * rnd(0.9, 1.15))
}

export function sillyBite(ctx, out, pan, pitch, samples) {
  const to = place(ctx, out, pan)
  if (samples?.length && Math.random() < 0.45) return bent(ctx, to, pick(samples), 0.5, pitch * 1.25, { rate: [[0, 1], [1, 1.5]], wobble: [14, 0.2] })
  // "Nom nom nom."
  for (let i = 0; i < 3; i++) voice(ctx, to, { pitch: [[0, 165 * pitch], [0.13, 115 * pitch]], mouth: [[0, 'm'], [0.05, 'o'], [0.13, 'm']], loud: [[0.02, 1], [0.09, 0.8], [0.14, 0]], gain: 0.6 }, i * 0.17)
}

const DEATHS = [
  // A slide whistle down, and a thump.
  (c, o) => {
    slide(c, o, 'sine', [[0, 1150], [0.62, 210]], 0.12, 0, [9, 14])
    slide(c, o, 'triangle', [[0, 130], [0.16, 45]], 0.32, 0.64)
  },
  // A balloon let go.
  (c, o) => flap(c, o, rnd(0.6, 0.85), 34, 90, rnd(230, 320), 0.24),
  // "Bleeeeh."
  (c, o, p) => voice(c, o, { pitch: [[0, 205 * p], [0.25, 180 * p], [0.85, 74 * p]], mouth: [[0, 'm'], [0.08, 'e'], [0.55, 'a'], [0.85, 'u']], loud: [[0.05, 1], [0.5, 0.8], [0.9, 0]], wobble: [13, 12] }),
  // A high "ow!" and a boing.
  (c, o, p) => {
    voice(c, o, { pitch: [[0, 330 * p], [0.12, 470 * p], [0.3, 210 * p]], mouth: [[0, 'a'], [0.15, 'a'], [0.3, 'u']], loud: [[0.03, 1], [0.2, 0.8], [0.32, 0]] })
    slide(c, o, 'triangle', [[0, 190], [0.09, 420], [0.5, 150]], 0.2, 0.3, [24, 46])
  },
]
// "Wah wah wah waaaah": now and then, or it gets old.
const SAD_TROMBONE = 0.05

export function sillyDeath(ctx, out, pan, pitch, samples) {
  const to = place(ctx, out, pan)
  if (Math.random() < SAD_TROMBONE) {
    ;[[233, 0.24], [220, 0.24], [208, 0.24], [196, 0.8]].forEach(([hz, len], i) => slide(ctx, to, 'sawtooth', [[0, hz * 0.97], [0.04, hz], [len, hz * (i === 3 ? 0.9 : 0.98)]], 0.12, i * 0.29, i === 3 ? [6, 7] : null))
    return
  }
  if (samples?.length && Math.random() < 0.35) return bent(ctx, to, pick(samples), 0.5, pitch, { rate: [[0, 1.7], [0.35, 1.9], [1, 0.45]] })
  pick(DEATHS)(ctx, to, pitch)
}

export const GOOFS = ['burp', 'hiccup', 'raspberry', 'giggle', 'snore', 'yawn']

// raspberry / giggle / snore / yawn -> true when it was one of these.
export function sillyGoof(ctx, out, pan, kind) {
  const to = place(ctx, out, pan)
  const p = rnd(0.85, 1.2)
  if (kind === 'raspberry') flap(ctx, to, rnd(0.55, 0.9), 30, 19, 125 * p, 0.26)
  else if (kind === 'giggle') {
    // "Huh huh huh huh."
    for (let i = 0; i < 5; i++) voice(ctx, to, { pitch: [[0, (175 - i * 9) * p], [0.11, (135 - i * 8) * p]], mouth: [[0, 'u'], [0.05, 'a'], [0.11, 'u']], loud: [[0.02, 0.9], [0.07, 0.6], [0.12, 0]], rasp: 0.2, gain: 0.75 }, i * 0.155)
  } else if (kind === 'snore') {
    // "Hhhhonk... mimimi."
    voice(ctx, to, { pitch: [[0, 58 * p], [0.7, 82 * p]], mouth: [[0, 'o'], [0.7, 'e']], loud: [[0.25, 0.7], [0.65, 1], [0.75, 0]], rasp: 0.7, wobble: [27, 16], gain: 0.7 })
    for (let i = 0; i < 4; i++) slide(ctx, to, 'triangle', [[0, (560 - i * 40) * p], [0.09, (520 - i * 40) * p]], 0.1, 0.95 + i * 0.13)
  } else if (kind === 'yawn') {
    voice(ctx, to, { pitch: [[0, 120 * p], [0.55, 265 * p], [1.5, 82 * p]], mouth: [[0, 'u'], [0.5, 'a'], [1.1, 'o'], [1.5, 'm']], loud: [[0.3, 0.6], [0.6, 0.95], [1.1, 0.5], [1.55, 0]], rasp: 0.18 })
  } else return false
  return true
}
