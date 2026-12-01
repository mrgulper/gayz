// Song Maker (2026-11-30, big idea; Gaymi picked "beat grid: tap squares
// for drums/bass/notes, loop, save, play in camp"). The songs, the sounds
// and the player that loops them. The screen and the camp's jukebox are
// CampJukebox.js.
//
// Gaymi's answers: made at a jukebox in camp; the grid is 16 steps wide
// with 4 drum rows, 1 bass row and 8 note rows; songs also play for the
// Boombox Dance-Off (DanceOff.js), friends can hear your shared song (on
// your profile and when they raid your camp), and in a server you can
// play one for everyone at camp; no reward (just for fun).
//
// - A step is half a beat, so 16 steps = 8 beats (two bars).
// - The 8 note rows are a five-note scale (C D E G A), so any squares you
//   tap sound fine together. The bass row plays the lowest note on in that
//   step two octaves down (or the last bass note, starting on C).
// - Songs live in SONGS_KEY (a gayz- key, so Cloud Save carries it):
//   { list: [song], jukebox: id, boombox: id }. A song is
//   { id, name, bpm, inst, g }; g is the grid packed as 52 hex letters
//   (4 per row, one bit per step), small enough to send to a server.
// - All sounds are made here with the Web Audio clock (no sound files),
//   through Settings' Music volume.
import { audioEngine } from './Audio.js'

export const SONGS_KEY = 'gayz-songs'
export const STEPS = 16
// Top to bottom on the screen: 8 notes (high to low), bass, 4 drums.
export const ROW_IDS = ['n7', 'n6', 'n5', 'n4', 'n3', 'n2', 'n1', 'n0', 'bass', 'hat', 'clap', 'snare', 'kick']
export const ROWS = ROW_IDS.length
export const NOTE_ROWS = 8
export const BASS_ROW = 8
export const DRUM_ROWS = { hat: 9, clap: 10, snare: 11, kick: 12 }
// C4 D4 E4 G4 A4 C5 D5 E5 (n0..n7).
export const NOTE_HZ = [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25]
export const NOTE_NAMES = ['C', 'D', 'E', 'G', 'A', 'C', 'D', 'E']
export const INSTS = ['piano', 'synth', 'bells']
export const TEMPOS = [['slow', 90], ['medium', 120], ['fast', 150]]
export const BPM_MIN = 60
export const BPM_MAX = 180
export const MAX_SONGS = 12
export const NAME_MAX = 24
const GRID_RE = /^[0-9a-f]{52}$/
const ID_RE = /^[a-z0-9]{1,16}$/
const LOOKAHEAD_S = 0.2
const TICK_MS = 25

// Seconds per step (half a beat).
export const stepSeconds = (bpm) => 30 / bpm

export const emptyGrid = () => new Array(ROWS).fill(0)

export function packGrid(grid) {
  return grid.map((m) => ((m >>> 0) & 0xffff).toString(16).padStart(4, '0')).join('')
}

// -> an array of ROWS step masks, or null when the text isn't a grid.
export function unpackGrid(str) {
  if (typeof str !== 'string' || !GRID_RE.test(str)) return null
  const out = []
  for (let r = 0; r < ROWS; r++) out.push(parseInt(str.slice(r * 4, r * 4 + 4), 16))
  return out
}

export const isOn = (grid, row, step) => !!(grid[row] & (1 << step))

export function toggle(grid, row, step, on = !isOn(grid, row, step)) {
  if (on) grid[row] |= 1 << step
  else grid[row] &= ~(1 << step) & 0xffff
  return on
}

export const isEmpty = (grid) => grid.every((m) => !m)

export const clampBpm = (n) => Math.max(BPM_MIN, Math.min(BPM_MAX, Math.round(Number(n) || 120)))

export function newId() {
  return (Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36)).slice(-16)
}

// Anything saved, synced or sent -> a clean song or null.
export function cleanSong(raw) {
  if (!raw || typeof raw !== 'object') return null
  const g = typeof raw.g === 'string' ? raw.g.toLowerCase() : ''
  if (!unpackGrid(g)) return null
  const id = typeof raw.id === 'string' && ID_RE.test(raw.id) ? raw.id : newId()
  const name = String(raw.name ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) || 'Song'
  const bpm = Number.isFinite(Number(raw.bpm)) ? clampBpm(raw.bpm) : 120
  const inst = INSTS.includes(raw.inst) ? raw.inst : 'piano'
  return { id, name, bpm, inst, g }
}

// The example beat (the Example button): kick on 1 and 3, snare on 2 and
// 4, hats on every step, a little tune and bass.
export function exampleSong(name = 'Camp Groove') {
  const g = emptyGrid()
  for (const s of [0, 4, 8, 11, 12]) toggle(g, DRUM_ROWS.kick, s, true)
  for (const s of [2, 6, 10, 14]) toggle(g, DRUM_ROWS.snare, s, true)
  for (let s = 0; s < STEPS; s++) toggle(g, DRUM_ROWS.hat, s, true)
  toggle(g, DRUM_ROWS.clap, 14, true)
  // n index -> row: n7 is row 0, n0 is row 7.
  const tune = [[0, 2], [2, 4], [3, 5], [4, 4], [6, 3], [8, 0], [10, 2], [11, 3], [12, 4], [14, 2]]
  for (const [s, n] of tune) toggle(g, 7 - n, s, true)
  for (const s of [0, 3, 6, 8, 11, 14]) toggle(g, BASS_ROW, s, true)
  return { id: newId(), name, bpm: 112, inst: 'piano', g: packGrid(g) }
}

// --- saved songs ---

export function loadSongs() {
  const out = { list: [], jukebox: '', boombox: '' }
  try {
    const raw = JSON.parse(localStorage.getItem(SONGS_KEY) || '{}')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
    const seen = new Set()
    for (const s of Array.isArray(raw.list) ? raw.list : []) {
      const c = cleanSong(s)
      if (!c || seen.has(c.id)) continue
      seen.add(c.id)
      out.list.push(c)
      if (out.list.length >= MAX_SONGS) break
    }
    if (seen.has(raw.jukebox)) out.jukebox = raw.jukebox
    if (seen.has(raw.boombox)) out.boombox = raw.boombox
  } catch { /* a broken value starts over */ }
  return out
}

export function saveSongs(data) {
  try {
    localStorage.setItem(SONGS_KEY, JSON.stringify({ list: data.list.slice(0, MAX_SONGS), jukebox: data.jukebox || '', boombox: data.boombox || '' }))
    return true
  } catch {
    return false
  }
}

// The song picked for the Boombox (DanceOff.js), or null.
export function boomboxSong() {
  const d = loadSongs()
  return d.list.find((s) => s.id === d.boombox) || null
}

// --- server sync (PlayNet `sm`, api/_lib/servers.js checks it too) ---

// -> { n, g, b, i, x, z } or null.
export function cleanSm(v) {
  if (!v || typeof v !== 'object') return null
  const n = Number(v.n)
  const g = typeof v.g === 'string' ? v.g : ''
  const x = Number(v.x)
  const z = Number(v.z)
  if (!Number.isInteger(n) || n < 0 || !unpackGrid(g) || !Number.isFinite(x) || !Number.isFinite(z)) return null
  if (Math.abs(x) > 1e5 || Math.abs(z) > 1e5) return null
  return { n, g, b: clampBpm(v.b), i: INSTS.includes(v.i) ? v.i : 'piano', x: +x.toFixed(2), z: +z.toFixed(2) }
}

// --- the sounds ---

let _noise = null
function noiseBuffer(ctx) {
  if (_noise && _noise.ctx === ctx) return _noise.buf
  const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  _noise = { ctx, buf }
  return buf
}

function env(ctx, out, at, peak, len) {
  const g = ctx.createGain()
  g.gain.setValueAtTime(peak, at)
  g.gain.exponentialRampToValueAtTime(0.0001, at + len)
  g.connect(out)
  return g
}

function tone(ctx, out, at, type, hz, peak, len, toHz = 0) {
  const osc = ctx.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(hz, at)
  if (toHz) osc.frequency.exponentialRampToValueAtTime(toHz, at + len)
  osc.connect(env(ctx, out, at, peak, len))
  osc.start(at)
  osc.stop(at + len + 0.02)
  return osc
}

function noise(ctx, out, at, type, hz, peak, len, q = 1) {
  const src = ctx.createBufferSource()
  src.buffer = noiseBuffer(ctx)
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = hz
  f.Q.value = q
  src.connect(f).connect(env(ctx, out, at, peak, len))
  src.start(at, Math.random() * 0.5)
  src.stop(at + len + 0.02)
}

const DRUM = {
  kick: (ctx, out, at) => tone(ctx, out, at, 'sine', 150, 0.9, 0.32, 45),
  snare: (ctx, out, at) => {
    noise(ctx, out, at, 'highpass', 1500, 0.35, 0.16)
    tone(ctx, out, at, 'triangle', 190, 0.25, 0.1)
  },
  hat: (ctx, out, at) => noise(ctx, out, at, 'highpass', 7000, 0.16, 0.05),
  clap: (ctx, out, at) => {
    for (const d of [0, 0.012, 0.024]) noise(ctx, out, at + d, 'bandpass', 1200, 0.32, 0.09, 2)
  },
}

function note(ctx, out, at, inst, hz, len) {
  if (inst === 'synth') {
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = 2200
    f.connect(out)
    tone(ctx, f, at, 'square', hz, 0.07, Math.min(0.4, len))
    tone(ctx, f, at, 'sawtooth', hz * 1.005, 0.04, Math.min(0.4, len))
  } else if (inst === 'bells') {
    tone(ctx, out, at, 'sine', hz * 2, 0.12, 1.1)
    tone(ctx, out, at, 'sine', hz * 5.52, 0.03, 0.5)
  } else {
    tone(ctx, out, at, 'triangle', hz, 0.16, 0.7)
    tone(ctx, out, at, 'triangle', hz * 2, 0.04, 0.35)
  }
}

function bass(ctx, out, at, hz, len) {
  const f = ctx.createBiquadFilter()
  f.type = 'lowpass'
  f.frequency.value = 500
  f.connect(out)
  tone(ctx, f, at, 'sawtooth', hz, 0.3, Math.max(0.12, len * 0.9))
}

// The bass note (Hz) for each step: the lowest note on in that step, two
// octaves down, else the last one (starting from C).
export function bassLine(grid) {
  const out = []
  let last = NOTE_HZ[0] / 4
  for (let pass = 0; pass < 2; pass++) {
    for (let s = 0; s < STEPS; s++) {
      for (let n = 0; n < NOTE_ROWS; n++) {
        if (isOn(grid, 7 - n, s)) {
          last = NOTE_HZ[n] / 4
          break
        }
      }
      if (pass) out.push(last)
    }
  }
  return out
}

// Plays one step of a song at `at` (audio time; default now) into `out`.
// grid/bassHz: unpacked once by the caller.
export function playStep({ grid, bassHz, inst, bpm }, step, out, at = 0) {
  const ctx = audioEngine.ctx
  if (!ctx || !out) return
  const when = Math.max(at || 0, ctx.currentTime)
  const len = stepSeconds(bpm)
  try {
    for (const [id, row] of Object.entries(DRUM_ROWS)) if (isOn(grid, row, step)) DRUM[id](ctx, out, when)
    if (isOn(grid, BASS_ROW, step)) bass(ctx, out, when, bassHz[step], len)
    for (let n = 0; n < NOTE_ROWS; n++) if (isOn(grid, 7 - n, step)) note(ctx, out, when, inst, NOTE_HZ[n], len)
  } catch { /* audio not ready */ }
}

// A song made ready to play (grid unpacked, bass worked out). -> or null.
export function prepare(song) {
  const c = cleanSong(song)
  if (!c) return null
  const grid = unpackGrid(c.g)
  return { ...c, grid, bassHz: bassLine(grid) }
}

// The output chain for a player: volume -> a soft limiter -> Music volume.
export function makeOut() {
  const ctx = audioEngine.ctx
  if (!ctx) return null
  const vol = ctx.createGain()
  vol.gain.value = 0
  let comp = null
  try {
    comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.ratio.value = 6
  } catch { /* old browser: no limiter */ }
  if (comp) vol.connect(comp).connect(audioEngine.musicGain || audioEngine.sfxGain)
  else vol.connect(audioEngine.musicGain || audioEngine.sfxGain)
  return { vol, comp }
}

// Loops a song on the audio clock. Used by the Song Maker screen, the
// camp's jukebox, a server's party song and a friend's song.
export class SongPlayer {
  constructor() {
    this.song = null
    this.out = null
    this.volume = 1
    this.loops = 0 // 0 = forever
    this._timer = null
    this._queue = [] // [audio time, step] scheduled
    this._step = 0
    this._next = 0
    this._played = 0
    this.onEnd = null
  }

  get playing() {
    return !!this.song
  }

  // song: a saved/clean song. -> true if it started.
  play(song, { volume = 1, loops = 0 } = {}) {
    const p = prepare(song)
    if (!p) return false
    this.stop()
    this.song = p
    this.loops = loops
    this.volume = volume
    this._step = 0
    this._played = 0
    try { audioEngine.init?.() } catch { /* no audio */ }
    const ctx = audioEngine.ctx
    if (ctx) {
      this.out = makeOut()
      this.out.vol.gain.setValueAtTime(volume, ctx.currentTime)
      this._next = ctx.currentTime + 0.06
    }
    this._timer = setInterval(() => this._tick(), TICK_MS)
    this._tick()
    return true
  }

  // Keeps playing with new squares/tempo (the screen while you edit).
  swap(song) {
    if (!this.song) return this.play(song, { volume: this.volume, loops: this.loops })
    const p = prepare(song)
    if (p) this.song = p
    return !!p
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v))
    const ctx = audioEngine.ctx
    if (this.out && ctx) this.out.vol.gain.setTargetAtTime(this.volume, ctx.currentTime, 0.1)
  }

  stop() {
    if (this._timer) clearInterval(this._timer)
    this._timer = null
    this.song = null
    this._queue = []
    const out = this.out
    this.out = null
    const ctx = audioEngine.ctx
    if (out && ctx) {
      // A short fade so it doesn't click, then let it go.
      try {
        out.vol.gain.setTargetAtTime(0, ctx.currentTime, 0.03)
        setTimeout(() => { try { out.vol.disconnect(); out.comp?.disconnect() } catch { /* gone */ } }, 400)
      } catch { /* gone */ }
    }
  }

  // The step you're hearing now (for the moving line), or -1.
  heardStep() {
    const ctx = audioEngine.ctx
    if (!this.song || !ctx) return this.song ? this._step % STEPS : -1
    const now = ctx.currentTime
    let step = -1
    for (const [at, s] of this._queue) {
      if (at <= now) step = s
      else break
    }
    return step
  }

  _tick() {
    const p = this.song
    if (!p) return
    const ctx = audioEngine.ctx
    if (!ctx || !this.out) return
    // The game paused (audio suspended) or the tab slept: start fresh.
    if (this._next < ctx.currentTime - 0.5) this._next = ctx.currentTime + 0.05
    while (this._next < ctx.currentTime + LOOKAHEAD_S) {
      const step = this._step % STEPS
      if (step === 0 && this._step > 0) {
        this._played++
        if (this.loops && this._played >= this.loops) {
          const end = this.onEnd
          this.stop()
          end?.()
          return
        }
      }
      playStep(p, step, this.out.vol, this._next)
      this._queue.push([this._next, step])
      this._step++
      this._next += stepSeconds(p.bpm)
    }
    const old = ctx.currentTime - 0.5
    while (this._queue.length > 2 && this._queue[0][0] < old) this._queue.shift()
  }
}

// The Dance-Off's arrows from a song (DanceOff.js): one on each step with
// a kick, snare or clap, at least minGap apart, from `from` seconds to
// `until`. Kicks go down/left, snares up/right, claps right; never the
// same lane three times running. Too few drums -> null (random arrows).
export function danceChart(song, until, from = 0.9, minGap = 0.24) {
  const p = prepare(song)
  if (!p) return null
  const hits = []
  for (let s = 0; s < STEPS; s++) {
    const k = isOn(p.grid, DRUM_ROWS.kick, s)
    const sn = isOn(p.grid, DRUM_ROWS.snare, s)
    const c = isOn(p.grid, DRUM_ROWS.clap, s)
    if (k || sn || c) hits.push({ s, kind: sn ? 'snare' : c ? 'clap' : 'kick' })
  }
  if (hits.length < 2) return null
  const dt = stepSeconds(p.bpm)
  const out = []
  let lastAt = -1
  let last = -1
  let twice = false
  let flip = 0
  for (let loop = 0; ; loop++) {
    const base = loop * STEPS * dt
    if (base >= until) break
    for (const h of hits) {
      const at = base + h.s * dt
      if (at < from || at >= until) continue
      if (lastAt >= 0 && at - lastAt < minGap) continue
      flip++
      let lane = h.kind === 'kick' ? (flip % 2 ? 1 : 0) : h.kind === 'snare' ? (flip % 2 ? 2 : 3) : 3
      if (lane === last && twice) lane = (lane + 1) % 4
      twice = lane === last
      last = lane
      lastAt = at
      out.push({ at, lane, done: false })
    }
  }
  return out
}
