// The Gold Fog's scares (2026-12-21, Gaymi asked for the story to be
// "very scary" - still no blood or gore): owned by GoldFog (`F.fear`).
//   - darker edges on the screen, darker still when a zombie is close,
//     and a heartbeat you can hear (faster the closer it gets)
//   - a low hum under everything (the fog "breathing")
//   - whispers from the fog, with words that fade in on the screen
//   - the fog flickers dark now and then; the camp's floodlights flicker
//   - a creepy radio line a little after each mission starts
//   - jump scares: a zombie creeps up behind you (a breath first); turn
//     round, or let it reach you, and it screams - flash, shake, static
// Meshes and DOM only, never a THREE.Light. Automated browsers get no
// jump-scare zombies (a test's "all zombies down" would wait on them).
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { screenOpen } from './CampScreen.js'
import { STORY_Y } from './GoldFogPlaces.js'

// Guesses (Gaymi: tune by feel).
// Heartbeat: heard when a zombie is this close (blocks).
const HEART_R = 9
// Whispers every WHISPER_S[0]..[1] seconds; the fog flickers every FLICKER_S.
const WHISPER_S = [22, 42]
const FLICKER_S = [28, 55]
// Jump scares: the first one this long into a mission, then every
// SCARE_S[0]..[1]; the zombie appears this far behind you.
const SCARE_FIRST_S = 30
const SCARE_S = [55, 85]
const SCARE_BACK = 3.5
// It screams when you look at it within this far, or it gets this close.
const SCARE_SEE_R = 9
const SCARE_HIT_R = 1.9
const SCARE_COINS = 6
// The creepy radio line, this long after a mission's talking is done.
const CREEPY_S = 9
// Whispered words (gfWhisper0..).
const WHISPERS = 8
// Steps a jump scare can happen in (never in fights with a timer).
const SCARE_STEPS = new Set(['goto', 'kill', 'batteries', 'parts', 'pickup'])
const rand = ([a, b]) => a + Math.random() * (b - a)

export class GoldFogFear {
  constructor(fog) {
    this.F = fog
    this.dark = 0
    this._t = 0
    this._beat = 0
    this._whisper = rand(WHISPER_S) * 0.6
    this._flicker = rand(FLICKER_S)
    this._flick = 0
    this._scareT = SCARE_FIRST_S
    this._scare = null
    this._creepy = -1
    this._drone = null
    this._d = new THREE.Vector3()
    this.el = document.createElement('div')
    this.el.id = 'gf-fear'
    this.words = document.createElement('div')
    this.words.id = 'gf-whisper'
    document.body.append(this.el, this.words)
  }

  // A mission starts: the next creepy line, the next scare later.
  mission() {
    this._t = 0
    this._creepy = CREEPY_S
    this._scareT = SCARE_FIRST_S
    this._dropScare()
  }

  _sound(kind, pan = 0) {
    try { audioEngine.playSpecial?.(kind, audioEngine.sfxGain, pan) } catch { /* no audio */ }
  }

  // The low hum: two deep tones a little apart. Each frame keeps it up; if
  // frames stop (pause, the end) it fades out by itself.
  _hum(want) {
    const ctx = audioEngine.ctx
    if (!ctx || !audioEngine.sfxGain) return
    if (!this._drone) {
      const g = ctx.createGain()
      g.gain.value = 0
      g.connect(audioEngine.sfxGain)
      const oscs = [[49, 'sine'], [51.5, 'sine'], [98.5, 'triangle']].map(([hz, type]) => {
        const o = ctx.createOscillator()
        o.type = type
        o.frequency.value = hz
        o.connect(g)
        o.start()
        return o
      })
      this._drone = { g, oscs }
    }
    const now = ctx.currentTime
    const gain = this._drone.g.gain
    gain.cancelScheduledValues(now)
    gain.setTargetAtTime(want, now, 0.4)
    gain.setTargetAtTime(0, now + 0.3, 0.4)
  }

  _whisperNow() {
    const pan = Math.random() < 0.5 ? -0.8 : 0.8
    this._sound('whisper', pan)
    const w = this.words
    w.textContent = t(`gfWhisper${Math.floor(Math.random() * WHISPERS)}`)
    w.style.left = pan < 0 ? '14%' : '62%'
    w.style.top = `${28 + Math.random() * 30}%`
    w.classList.remove('on')
    void w.offsetWidth
    w.classList.add('on')
  }

  // Static and a flash on the screen.
  _static(big) {
    const el = this.el
    el.classList.remove('scare', 'glitch')
    void el.offsetWidth
    el.classList.add(big ? 'scare' : 'glitch')
  }

  _dropScare() {
    const zb = this._scare?.zb
    this._scare = null
    if (!zb || this.F._gone(zb)) return
    const s = this.F.s
    s._removeZombie(zb)
    s.zombies = s.zombies.filter((o) => o !== zb)
  }

  // A zombie behind you, on open ground (feet and head in air, floor under).
  _startScare(p) {
    const F = this.F
    // (Online only the host's game makes zombies.)
    if (F.online?.mirror) return
    const s = F.s
    const bm = s.bm
    const dir = s.bm.camera.getWorldDirection(this._d)
    const len = Math.hypot(dir.x, dir.z) || 1
    const y = Math.round(p.y)
    for (const turn of [0, 0.5, -0.5, 1, -1]) {
      const ax = -dir.x / len
      const az = -dir.z / len
      const c = Math.cos(turn)
      const sn = Math.sin(turn)
      const x = Math.floor(p.x + (ax * c - az * sn) * SCARE_BACK)
      const z = Math.floor(p.z + (ax * sn + az * c) * SCARE_BACK)
      if (bm.getBlockAt(x, y, z) || bm.getBlockAt(x, y + 1, z) || !bm.getBlockAt(x, y - 1, z)) continue
      const before = F._list.length
      F._spawnOne({ p: [x, z, y - STORY_Y] })
      if (F._list.length === before) return
      const zb = F._list.pop()
      zb.gfCoins = SCARE_COINS
      zb.gfFirst = false
      this._scare = { zb, t: 0, done: false }
      this._sound('breath', -0.2)
      return
    }
  }

  _scream() {
    const sc = this._scare
    if (!sc || sc.done) return
    sc.done = true
    this._sound('stinger')
    this.F.s._shake?.(14)
    this._static(true)
  }

  update(dt, p) {
    const F = this.F
    const s = F.s
    const calm = F._sunny || F.over || s.dead
    // Nearest zombie: the dark edges and the heartbeat.
    let near = Infinity
    for (const zb of s.zombies) {
      if (!(zb.health > 0)) continue
      const d = Math.hypot(zb.x - p.x, zb.z - p.z)
      if (d < near) near = d
    }
    const close = calm ? 0 : Math.max(0, 1 - near / HEART_R)
    this._hum(calm || F.line?.hush ? 0 : 0.035 + close * 0.03)
    if (close > 0 && !screenOpen()) {
      this._beat -= dt
      if (this._beat <= 0) {
        this._sound('heartbeat')
        this._beat = 1.1 - close * 0.65
        this.el.classList.remove('beat')
        void this.el.offsetWidth
        this.el.classList.add('beat')
      }
    } else this._beat = 0
    this.el.style.setProperty('--fear', (calm ? 0 : 0.6 + close * 0.35).toFixed(2))
    // The fog flickers dark (and the floodlights with it).
    if (this._flick > 0) {
      this._flick -= dt
      const on = Math.sin(this._flick * 31) > 0.2 || this._flick < 0.15
      this.dark = this._flick > 0 && !on ? 0.55 : this._flick > 0 ? 0.25 : 0
      for (const c of F._cones || []) c.visible = F.lit && (on || this._flick <= 0)
    } else this.dark = 0
    if (calm || screenOpen() || F._doneLeft > 0) return
    this._t += dt
    // The creepy radio line, once the talking's done.
    if (this._creepy > 0) {
      this._creepy -= dt
      if (this._creepy <= 0) {
        if (F._radioLeft > 0) this._creepy = 2
        else {
          F._radio(t(`gfCreepy${F.mission + 1}`))
          this._sound('creak')
          this._static(false)
        }
      }
    }
    this._whisper -= dt
    if (this._whisper <= 0) {
      this._whisper = rand(WHISPER_S)
      this._whisperNow()
    }
    this._flicker -= dt
    if (this._flicker <= 0) {
      this._flicker = rand(FLICKER_S)
      this._flick = 1.2 + Math.random()
      this._sound('creak', Math.random() * 1.6 - 0.8)
    }
    // ---- Jump scares ----
    const sc = this._scare
    if (sc) {
      sc.t += dt
      const zb = sc.zb
      if (F._gone(zb)) {
        this._scare = null
        return
      }
      if (!sc.done) {
        const dx = zb.x - p.x
        const dz = zb.z - p.z
        const d = Math.hypot(dx, dz)
        const dir = s.bm.camera.getWorldDirection(this._d)
        const look = (dx * dir.x + dz * dir.z) / (d * (Math.hypot(dir.x, dir.z) || 1))
        if (d < SCARE_HIT_R || (d < SCARE_SEE_R && look > 0.8 && sc.t > 0.6)) this._scream()
      }
      return
    }
    const st = F.cur
    if (!st || !SCARE_STEPS.has(st.do) || F.line?.noScares || navigator.webdriver) return
    if (F.mission === 0 && !F._firstKill) return
    this._scareT -= dt
    if (this._scareT <= 0) {
      this._scareT = rand(SCARE_S)
      this._startScare(p)
    }
  }

  dispose() {
    this._scare = null
    if (this._drone) {
      const ctx = audioEngine.ctx
      try {
        this._drone.g.gain.cancelScheduledValues(ctx.currentTime)
        this._drone.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2)
        for (const o of this._drone.oscs) o.stop(ctx.currentTime + 1)
      } catch { /* closed */ }
      this._drone = null
    }
    this.el.remove()
    this.words.remove()
  }
}
