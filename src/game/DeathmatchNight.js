// Deathmatch Time and Weather rows (2026-11-29, Gaymi's pick "Do all 9",
// batch 1 of docs/notes/dm-nine-ideas-batches.md). Both Deathmatches.
//
// - Time (settings.dmTime): 'normal' (the game's own day cycle, as
//   before), 'day', 'sunset', 'night', 'lightsOut', or Custom = an hour
//   0-23 (a number).
// - Weather (settings.dmWeather): 'normal' (whatever the sky rolls), or
//   one of BuildSky's SKY_WEATHERS (not Random). The row has Clear, Rain,
//   Fog, Storm, Snow; Custom picks any of the others.
// The sky is held for the round with BuildSky.arenaSky (like Photo Mode's
// sky) and put back when Deathmatch ends. The host sends its picks as `tw`
// ("time|weather" - Normal weather sends what the host's sky shows), so
// every screen holds the same sky.
//
// Lights Out = night, plus:
// - the world goes dark: much less sky light (BuildSky.arenaDark) and a
//   near-black fog close round you (BuildMode._applyViewDistance).
// - a flashlight circle on your own screen: a soft dark ring (#dm-dark)
//   with a clear middle. No real THREE.Light (they cost every pixel, and
//   must never be added at runtime) - it's CSS.
// - a see-through beam (a cone mesh, no fog, so it shows from far off) in
//   front of everyone else, so you see where they look.
// - firing lights your own screen up for a moment (the muzzle flash).
// Bots see less far at night, in Lights Out and in thick weather
// (rangeMult - guessed numbers).
import * as THREE from 'three'
import { MOB_HEIGHT } from './PlayRules.js'

export const DM_TIME_PRESETS = ['normal', 'day', 'sunset', 'night', 'lightsOut']
export const DM_WEATHER_PRESETS = ['normal', 'clear', 'mediumRain', 'fog', 'thunderstorm', 'mediumSnow']
// Any weather but Random can be picked (Custom). A copy of BuildSky's
// SKY_WEATHERS (no import: Game.js reads this file early, and BuildSky
// pulls in half the game) - the deathmatch spec checks they match.
export const DM_WEATHER_ALL = ['clear', 'drizzle', 'veryLightRain', 'lightRain', 'mediumRain', 'hardRain', 'thunderstorm', 'freezingRain', 'iceStorm', 'veryLightSnow', 'lightSnow', 'mediumSnow', 'hardSnow', 'snowstorm', 'blizzard', 'sleet', 'hail', 'frost', 'coldSnap', 'fog', 'heatwave', 'duststorm', 'sandstorm', 'eclipse']
// How far bots see, times their gun's reach (guesses).
const RANGE_NIGHT = 0.75
const RANGE_DARK = 0.55
const RANGE_THICK = 0.65
const THICK = new Set(['fog', 'snowstorm', 'blizzard', 'sandstorm', 'duststorm'])
const BEAM_LEN = 9 // blocks
const BEAM_R = 2.2 // blocks across the far end
const BEAM_TILT = 0.12 // radians down
const BEAM_EYE = 0.75 // share of the body's height the beam starts at
const FLASH_S = 0.12 // seconds the screen stays lit after a shot

export function dmTimePick(v) {
  if (Number.isInteger(v) && v >= 0 && v <= 23) return v
  return DM_TIME_PRESETS.includes(v) ? v : 'normal'
}

export function dmWeatherPick(v) {
  return v === 'normal' || DM_WEATHER_ALL.includes(v) ? v : 'normal'
}

let BEAM_GEO = null
let BEAM_MAT = null

export class DeathmatchNight {
  constructor(d) {
    this.d = d
    const st = d.pm.runs ? d.pm.s?.bm?.game?.settings || {} : {}
    // This screen's picks where the game runs; the host's on a guest.
    this.time = dmTimePick(st.dmTime)
    this.weather = dmWeatherPick(st.dmWeather)
    this._shown = '' // the "time|weather" now held
    this._held = null // what BuildSky.arenaSky gave back
    this._beams = new Map()
    this._flash = 0
    this._el = document.createElement('div')
    this._el.id = 'dm-dark'
    document.body.appendChild(this._el)
  }

  get sky() {
    return this.d.s?.bm?.sky || null
  }

  get dark() {
    return this.time === 'lightsOut'
  }

  // The weather actually held: Normal = what the sky shows when it starts.
  _weatherNow() {
    if (this.weather !== 'normal') return this.weather
    const now = this.sky?._now
    return DM_WEATHER_ALL.includes(now) ? now : 'clear'
  }

  _key() {
    return `${this.time}|${this.weather}`
  }

  // Holds the picked sky (again, if a new game or Photo Mode dropped it).
  _hold() {
    const sky = this.sky
    if (!sky?.arenaSky) return
    const key = this._key()
    if (key === 'normal|normal') {
      if (this._held) this._release()
      this._shown = key
      return
    }
    if (this._held && sky._arena === this._held && this._shown === key) return
    const time = this.time === 'normal' ? 'now' : this.time === 'lightsOut' ? 'night' : this.time
    this._held = sky.arenaSky(time, this._weatherNow())
    this._shown = key
  }

  _release() {
    const sky = this.sky
    if (this._held && sky?._arena === this._held) sky.arenaSkyEnd()
    this._held = null
  }

  // Bots' reach, times their gun's.
  rangeMult() {
    let m = 1
    if (this.dark) m *= RANGE_DARK
    else if (this.time === 'night' || (Number.isInteger(this.time) && (this.time >= 21 || this.time <= 4))) m *= RANGE_NIGHT
    if (THICK.has(this._weatherNow())) m *= RANGE_THICK
    return m
  }

  update(dt) {
    const pm = this.d.pm
    this._hold()
    const on = this.dark && pm.phase === 'play'
    // Firing (holding the trigger) lights you up for a moment.
    if (on && this.d.s?.bm?._fireHeld) this._flash = FLASH_S
    else this._flash = Math.max(0, this._flash - dt)
    // The world goes dark (BuildSky + BuildMode's fog), easing in and out.
    const sky = this.sky
    if (sky) sky.arenaDark += ((on ? 1 : 0) - sky.arenaDark) * Math.min(1, dt * 3)
    if (sky && !on && sky.arenaDark < 0.01) sky.arenaDark = 0
    this._el.classList.toggle('on', on)
    this._el.classList.toggle('lit', on && this._flash > 0)
    this._drawBeams(on)
  }

  // A beam in front of everyone else (net players and bots) in Lights Out.
  _drawBeams(on) {
    const d = this.d
    const B = d.B
    if (on) {
      const list = []
      for (const [pid, p] of d.s.net?.players || []) if (p.seen && p.group) list.push([pid, p.group])
      for (const b of d.pm.bots.values()) if (b.group) list.push([b.id, b.group])
      for (const [id, g] of list) {
        if (!g.visible || !d.hp.has(id) || d.power?.has?.(id, 'iv')) continue
        let m = this._beams.get(id)
        if (!m) {
          if (!BEAM_GEO) {
            BEAM_GEO = new THREE.ConeGeometry(BEAM_R, BEAM_LEN, 18, 1, true)
            BEAM_GEO.rotateX(-Math.PI / 2)
            BEAM_GEO.translate(0, 0, BEAM_LEN / 2)
            BEAM_MAT = new THREE.MeshBasicMaterial({ color: 0xfff1b8, transparent: true, opacity: 0.16, fog: false, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
          }
          m = new THREE.Mesh(BEAM_GEO, BEAM_MAT)
          m.rotation.order = 'YXZ'
          m.renderOrder = 3
          d.s.bm.scene.add(m)
          this._beams.set(id, m)
        }
        m.position.set(g.position.x, g.position.y + MOB_HEIGHT * BEAM_EYE * B, g.position.z)
        m.rotation.set(BEAM_TILT, g.rotation.y, 0)
        m.scale.setScalar(B)
        m.userData.on = true
      }
    }
    for (const [id, m] of this._beams) {
      if (m.userData.on) {
        m.userData.on = false
        continue
      }
      d.s.bm.scene.remove(m)
      this._beams.delete(id)
    }
  }

  snap() {
    const w = this.weather === 'normal' && this._key() !== 'normal|normal' ? this._weatherNow() : this.weather
    return `${this.time}|${w}`
  }

  // The host's picks (kept if this screen becomes the host).
  apply(v) {
    if (typeof v !== 'string') return
    const [tm, w] = v.split('|')
    this.time = dmTimePick(/^\d{1,2}$/.test(tm) ? Number(tm) : tm)
    this.weather = dmWeatherPick(w)
  }

  dispose() {
    if (this.sky) this.sky.arenaDark = 0
    this._release()
    for (const m of this._beams.values()) this.d.s.bm.scene.remove(m)
    this._beams.clear()
    this._el.remove()
  }
}
