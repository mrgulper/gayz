// Music That Reacts (2026-12-14, idea list 20 #2). Background music made on
// the fly with Web Audio (no music files: nothing to download, works
// offline), playing in zombie games and changing with the danger:
//   0 calm    - soft chords and a slow plucked tune (nothing around)
//   1 uneasy  - a low bass pulse joins (a zombie within FAR blocks, or a
//               Blood Moon)
//   2 danger  - kick drum and hi-hats (a zombie within NEAR blocks, or you
//               were hurt in the last HURT_S seconds)
//   3 fight   - full drums, snare and a sharp lead (CROWD+ zombies within
//               NEAR, or a boss within BOSS_R)
// It goes up at once and comes down one level at a time after HOLD_S calm
// seconds. Plays through the Music slider (Audio.musicBus), fades out when
// a game ends, while dead, in modes without zombies, and while other music
// plays (the Piano Block, jukebox, Dance-Off... - Audio.otherMusicAt).
// Settings > Audio > Music That Reacts turns it off. Driven every frame by
// MoreSettings.survivalAudioTick; a hidden tab stops frames, so it stops too.
import { audioEngine } from './Audio.js'
import { NO_ZOMBIE_MODES } from './PlayRules.js'

const BPM = 92
const STEP = 60 / BPM / 4 // one 16th note
const AHEAD = 0.3 // seconds of notes booked ahead
const FAR = 30
const NEAR = 12
const CROWD = 5
const BOSS_R = 40
const HURT_S = 5
const HOLD_S = 6
const OTHER_MUSIC_S = 6
const MASTER = 0.55
// A minor: Am, F, Dm, E (one chord per bar, MIDI notes).
const CHORDS = [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]]
const ROOTS = [45, 41, 38, 40]
// How loud each layer is at each level (0..3).
const MIX = {
  pad: [1, 1, 0.8, 0.6],
  arp: [1, 0.6, 0.25, 0],
  bass: [0, 0.7, 1, 1],
  drums: [0, 0, 1, 1],
  lead: [0, 0, 0, 1],
}

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12)

let st = null // the running engine: nodes, clock, level

function build(ctx, out) {
  const master = ctx.createGain()
  master.gain.value = 0
  master.connect(out)
  const layers = {}
  for (const k of Object.keys(MIX)) {
    const g = ctx.createGain()
    g.gain.value = MIX[k][0]
    g.connect(master)
    layers[k] = g
  }
  const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return { ctx, out, master, layers, noise, next: ctx.currentTime + 0.1, step: 0, level: 0, calmFor: 0, hurtAt: -99, lastHealth: null, checkIn: 0, on: false }
}

function tone(m, type, at, len, vol, dest, { attack = 0.01, cutoff = 0 } = {}) {
  const ctx = st.ctx
  const osc = ctx.createOscillator()
  osc.type = type
  osc.frequency.value = hz(m)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.linearRampToValueAtTime(vol, at + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, at + len)
  let node = osc
  if (cutoff) {
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = cutoff
    node = osc.connect(f)
  }
  node.connect(g).connect(dest)
  osc.start(at)
  osc.stop(at + len + 0.05)
}

function hit(at, len, vol, dest, filterType, freq) {
  const ctx = st.ctx
  const src = ctx.createBufferSource()
  src.buffer = st.noise
  const f = ctx.createBiquadFilter()
  f.type = filterType
  f.frequency.value = freq
  const g = ctx.createGain()
  g.gain.setValueAtTime(vol, at)
  g.gain.exponentialRampToValueAtTime(0.0001, at + len)
  src.connect(f).connect(g).connect(dest)
  src.start(at)
  src.stop(at + len + 0.02)
}

function kick(at, dest) {
  const ctx = st.ctx
  const osc = ctx.createOscillator()
  osc.frequency.setValueAtTime(130, at)
  osc.frequency.exponentialRampToValueAtTime(45, at + 0.12)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.5, at)
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.25)
  osc.connect(g).connect(dest)
  osc.start(at)
  osc.stop(at + 0.3)
}

// Books one 16th-note step of every layer that is playing.
function playStep(i, at) {
  const L = st.layers
  const lv = st.level
  const bar = Math.floor(i / 16) % 4
  const s = i % 16
  const chord = CHORDS[bar]
  if (s === 0) for (const m of chord) tone(m, 'triangle', at, STEP * 16, 0.05, L.pad, { attack: 0.6, cutoff: 900 })
  if (lv <= 2 && s % 4 === 0) {
    const m = chord[(s / 4 + bar) % 3] + 12
    tone(m, 'sine', at, STEP * 3, 0.05, L.arp)
  }
  if (lv >= 1 && s % 2 === 0) tone(ROOTS[bar], 'sawtooth', at, STEP * 1.6, lv >= 2 ? 0.09 : 0.06, L.bass, { cutoff: 380 })
  if (lv >= 2) {
    const kickOn = lv >= 3 ? s % 4 === 0 : s === 0 || s === 8
    if (kickOn) kick(at, L.drums)
    if (lv >= 3 ? true : s % 2 === 0) hit(at, 0.04, lv >= 3 ? 0.06 : 0.04, L.drums, 'highpass', 7000)
    if (lv >= 3 && (s === 4 || s === 12)) hit(at, 0.16, 0.18, L.drums, 'bandpass', 1800)
  }
  if (lv >= 3 && (s === 0 || s === 3 || s === 6 || s === 10)) tone(chord[s % 3] + 24, 'square', at, STEP * 1.2, 0.025, L.lead, { cutoff: 2400 })
}

function setLevel(lv) {
  if (lv === st.level) return
  st.level = lv
  const now = st.ctx.currentTime
  for (const [k, g] of Object.entries(st.layers)) g.gain.setTargetAtTime(MIX[k][lv], now, 0.5)
}

// How dangerous it is right now (0..3).
export function dangerLevel(s, pos, now) {
  let far = 0
  let near = 0
  let boss = false
  if (pos) {
    for (const zb of s.zombies || []) {
      if (zb.dead) continue
      const d = Math.hypot(zb.x - pos.x, zb.z - pos.z)
      if (d < FAR) far++
      if (d < NEAR) near++
      if (zb.boss && d < BOSS_R) boss = true
    }
  }
  if (near >= CROWD || boss) return 3
  if (near > 0 || now - st.hurtAt < HURT_S) return 2
  if (far > 0 || s.bloodMoon) return 1
  return 0
}

function wanted(s, set) {
  if (!set.reactiveMusic || s.dead) return false
  if ((s.cfg?.noZombies && !s.takeBack) || NO_ZOMBIE_MODES.includes(s.cfg?.mode)) return false
  const ctx = audioEngine.ctx
  if (!ctx || ctx.state !== 'running' || !audioEngine.musicBus) return false
  return ctx.currentTime - (audioEngine.otherMusicAt ?? -99) > OTHER_MUSIC_S
}

function fadeTo(v, time = 1.2) {
  if (st) st.master.gain.setTargetAtTime(v * MASTER, st.ctx.currentTime, time / 3)
}

// Every frame of a game (MoreSettings.survivalAudioTick).
export function reactiveMusicTick(s, dt) {
  const set = s.bm?.game?.settings
  if (!set) return
  const on = wanted(s, set)
  if (!st && !on) return
  if (!st || st.ctx !== audioEngine.ctx) st = build(audioEngine.ctx, audioEngine.musicBus)
  const now = st.ctx.currentTime
  if (on !== st.on) {
    st.on = on
    fadeTo(on ? 1 : 0)
    // Coming back after a gap: start on the next beat, not in the past.
    if (on && st.next < now) st.next = now + 0.05
  }
  if (!st.on) return
  st.checkIn -= dt
  if (st.checkIn <= 0) {
    st.checkIn = 0.25
    const t = performance.now() / 1000
    if (st.lastHealth !== null && s.health < st.lastHealth) st.hurtAt = t
    st.lastHealth = s.health
    // Spectate: what's around the camera you're flying or watching through.
    const pos = s.spectating ? s.bm?.camera?.position : s.bodyPos?.()
    const want = dangerLevel(s, pos, t)
    if (want > st.level) { setLevel(want); st.calmFor = 0 }
    else if (want < st.level) {
      st.calmFor += 0.25
      if (st.calmFor >= HOLD_S) { setLevel(st.level - 1); st.calmFor = 0 }
    } else st.calmFor = 0
  }
  // A long stall (the tab was hidden): skip ahead rather than catch up.
  if (st.next < now - 0.5) st.next = now + 0.05
  while (st.next < now + AHEAD) {
    playStep(st.step, st.next)
    st.step++
    st.next += STEP
  }
}

// The game ended (no frames for a while): fade out, start calm next time.
export function stopReactiveMusic() {
  if (!st || !st.on) return
  st.on = false
  fadeTo(0)
  st.level = 0
  st.lastHealth = null
  for (const [k, g] of Object.entries(st.layers)) g.gain.setTargetAtTime(MIX[k][0], st.ctx.currentTime, 0.5)
}

// Tests: what's playing.
export function reactiveMusicState() {
  return st ? { on: st.on, level: st.level, step: st.step } : null
}
