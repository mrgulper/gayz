// The Weather Forecast board (2026-12-02, the second 2026-12-02 idea
// list: "Weather Forecast board"). Owned by BuildCamp (`camp.weatherBoard`),
// only in Play. Never a light.
//
// - A wooden notice board on two posts at camp, with a little roof and a
//   weather vane on top that points the way the wind blows (its cups spin
//   faster in a gale). The board's face shows the weather now and the
//   next three changes: the time each one comes (game clock), a picture
//   and its name. It redraws itself when the forecast changes.
// - Use it: the full forecast opens (CampScreen) - every change in the next
//   game day with its time, picture, name, how windy and what it means
//   for you, and the climate where you are.
// - It's TRUE: BuildSky rolls its next picks ahead of time (FORECAST_N,
//   `_ahead`) and BuildSky.forecast() works out when each one comes, the
//   same way the weather really steps. Walking into a different land (a
//   new climate) changes it; eclipses and sleet after snow stay surprises.
// - Storm warning: when bad weather (SEVERE) is due within WARN_S, a
//   message says so, once per storm - wherever you are in the run.
// - On a server everyone's board says the same (the host's picks go out
//   with the sky, BuildSky._forecastState).
// Every number is a guess.
import * as THREE from 'three'
import { dateLang, t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter, openCampBlock } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { WEATHER_WIND, CYCLE_SECONDS } from './BuildSky.js'
import { glueStill } from './GlueStill.js'

const USE_R = 3
const BOARD_COLS = 4 // now + the next three changes on the board's face
const SCREEN_ROWS = 8 // ...and up to this many on the full forecast
const CHECK_S = 1 // how often the board looks at the forecast
// Storm warning: bad weather due within this many seconds (game minutes).
export const WARN_S = 120
export const SEVERE = new Set(['thunderstorm', 'iceStorm', 'snowstorm', 'blizzard', 'sandstorm', 'duststorm', 'heatwave', 'coldSnap', 'hail'])
const TEX_W = 1024
const TEX_H = 512

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// What each weather is, for its picture and its tip.
const FAMILY = {
  clear: 'clear', eclipse: 'eclipse', heatwave: 'heat', frost: 'cold', coldSnap: 'cold', fog: 'fog',
  drizzle: 'rain', veryLightRain: 'rain', lightRain: 'rain', mediumRain: 'rain', hardRain: 'rain',
  thunderstorm: 'storm', freezingRain: 'ice', iceStorm: 'ice', sleet: 'hail', hail: 'hail',
  veryLightSnow: 'snow', lightSnow: 'snow', mediumSnow: 'snow', hardSnow: 'snow', snowstorm: 'blizzard', blizzard: 'blizzard',
  duststorm: 'dust', sandstorm: 'dust',
}
// How many drops / flakes the picture gets (1..4).
const AMOUNT = {
  drizzle: 1, veryLightRain: 1, lightRain: 2, mediumRain: 3, hardRain: 4, thunderstorm: 4, freezingRain: 2, iceStorm: 4,
  veryLightSnow: 1, lightSnow: 2, mediumSnow: 3, hardSnow: 4, snowstorm: 4, blizzard: 4, sleet: 2, hail: 3,
}
export const familyOf = (kind) => FAMILY[kind] || 'clear'

// How windy a weather is, as a word key (calm .. gale).
export function windWord(kind) {
  const w = WEATHER_WIND[kind] ?? WEATHER_WIND.clear
  return w < 0.6 ? 'calm' : w < 1.6 ? 'breezy' : w < 3 ? 'windy' : w < 5 ? 'stormy' : 'gale'
}

// The game-clock time `at` seconds from now, rounded to the hour, in the
// player's own 12/24-hour style like the top bar's clock ("3:00 PM"), or null when the sky isn't running the day-night cycle.
export function clockAt(sky, at) {
  if (!sky || sky.time !== 'cycle') return null
  const phase = (((sky._clock + at) / CYCLE_SECONDS) % 1 + 1) % 1
  // Phase 0 is noon (BuildSky._lookAt).
  const h = Math.round((phase * 24 + 12) % 24) % 24
  return new Date(2000, 0, 1, h, 0).toLocaleTimeString(dateLang(), { hour: 'numeric', minute: '2-digit' })
}

function nightAt(sky, at) {
  if (!sky?.nightAmount) return false
  if (sky.time !== 'cycle') return sky.nightAmount() > 0.5
  return sky.nightAmount(((sky._clock + at) / CYCLE_SECONDS) % 1) > 0.5
}

export class CampForecast {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this._checkIn = 0
    this._sig = ''
    this._warned = new Set()
    this._canvas = null
    this._tex = null
    this._vane = null
    this._cups = null
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  get sky() {
    return this.camp.bm.sky
  }

  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    const roomy = avoid.map((o) => (o.wide <= 2 ? { ...o, wide: 5 } : o))
    this.spot = findCampSpot(this.camp, 2, 1, roomy) || openCampBlock(this.camp, avoid)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const wood = new THREE.MeshLambertMaterial({ color: 0x6b4321 })
    const dark = new THREE.MeshLambertMaterial({ color: 0x4a2d16 })
    const metal = new THREE.MeshLambertMaterial({ color: 0x8a9096 })
    const box = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return m
    }
    // Two posts, the board between them, a little roof over it.
    box(0.14, 2.7, 0.14, wood, -0.95, 1.35, 0)
    box(0.14, 2.7, 0.14, wood, 0.95, 1.35, 0)
    box(1.9, 1.05, 0.08, dark, 0, 1.75, 0)
    box(2.2, 0.08, 0.5, dark, 0, 2.36, 0.05)
    // The face: a canvas the forecast is drawn on (front = +z).
    this._canvas = document.createElement('canvas')
    this._canvas.width = TEX_W
    this._canvas.height = TEX_H
    this._tex = new THREE.CanvasTexture(this._canvas)
    this._tex.colorSpace = THREE.SRGBColorSpace
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.8 * B, 0.9 * B), new THREE.MeshBasicMaterial({ map: this._tex, toneMapped: false }))
    face.position.set(0, 1.75 * B, 0.045 * B)
    g.add(face)
    // The weather vane on the roof: a pole, an arrow that turns with the
    // wind, and spinning cups.
    box(0.05, 0.6, 0.05, metal, 0, 2.7, 0)
    const vane = new THREE.Group()
    vane.position.y = 2.85 * B
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.04 * B, 0.04 * B, 0.7 * B), metal)
    vane.add(shaft)
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07 * B, 0.18 * B, 4), new THREE.MeshLambertMaterial({ color: 0xc23b2b }))
    tip.rotation.x = Math.PI / 2
    tip.position.z = 0.42 * B
    vane.add(tip)
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.02 * B, 0.18 * B, 0.2 * B), metal)
    tail.position.z = -0.3 * B
    vane.add(tail)
    g.add(vane)
    this._vane = vane
    const cups = new THREE.Group()
    cups.position.y = 3.05 * B
    const cupMat = new THREE.MeshLambertMaterial({ color: 0xe8e8e8 })
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.3 * B, 0.025 * B, 0.025 * B), metal)
      arm.position.set(Math.cos(a) * 0.15 * B, 0, Math.sin(a) * 0.15 * B)
      arm.rotation.y = -a
      cups.add(arm)
      const cup = new THREE.Mesh(new THREE.SphereGeometry(0.06 * B, 6, 4, 0, Math.PI), cupMat)
      cup.position.set(Math.cos(a) * 0.3 * B, 0, Math.sin(a) * 0.3 * B)
      cup.rotation.y = -a
      cups.add(cup)
    }
    g.add(cups)
    this._cups = cups
    const sign = makeLabel(t('fcSign'), 512, 44, '#ffe7a8')
    sign.scale.set(1.8 * B, 0.34 * B, 1)
    sign.position.set(0, 3.45 * B, 0)
    g.add(sign)
    const mid = this._mid()
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    glueStill(this, g)
    this._draw(this.forecast())
  }

  _mid() {
    return spotCenter(this.spot)
  }

  near() {
    if (!this.group) return false
    const p = this.camp.bm.tryMode.pos
    const m = this._mid()
    const dx = m.x - p.x
    const dz = m.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > USE_R) return false
    if (d < 0.8) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  prompt() {
    return t('fcPrompt')
  }

  // The sky's forecast, or a one-line "it won't change" one.
  forecast() {
    const sky = this.sky
    return sky?.forecast?.() || [{ kind: sky?._now || 'clear', at: 0 }]
  }

  // The Use key (BuildCamp.use). -> true if it was the board.
  use() {
    if (!this.near()) return false
    sfx('click')
    this.openForecast()
    return true
  }

  update(dt) {
    if (!this.group) return
    const sky = this.sky
    // The vane points the way the wind blows; the cups spin with it.
    const w = sky?.wind
    if (w && this._vane) {
      const len = w.length()
      if (len > 0.01) {
        const want = Math.atan2(w.x, w.y) - this.spot.rot
        let d = want - this._vane.rotation.y
        d = Math.atan2(Math.sin(d), Math.cos(d))
        this._vane.rotation.y += d * Math.min(1, dt * 2)
      }
      this._cups.rotation.y += dt * (0.6 + len * 2.2)
    }
    this._checkIn -= dt
    if (this._checkIn > 0) return
    this._checkIn = CHECK_S
    const fc = this.forecast()
    const sig = fc.slice(0, BOARD_COLS).map((e) => `${e.kind}@${clockAt(sky, e.at) ?? ''}${nightAt(sky, e.at) ? 'n' : ''}`).join('|')
    if (sig !== this._sig) this._draw(fc)
    this._warn(fc)
  }

  // A storm warning, once per storm: bad weather due within WARN_S.
  _warn(fc) {
    const sky = this.sky
    const next = fc.find((e) => e.at > 0 && e.at <= WARN_S && SEVERE.has(e.kind))
    if (!next) return
    // Which storm: its kind and (roughly) when on the clock it comes.
    const id = `${next.kind}@${Math.round(((sky?._clock || 0) + next.at) / 30)}`
    if (this._warned.has(id)) return
    this._warned.add(id)
    const time = clockAt(sky, next.at)
    this.s._message?.(t(time ? 'fcWarn' : 'fcWarnSoon', { name: t(`buildWeather_${next.kind}`), time }), 6)
    sfx('chime')
  }

  // The board's face: a title and four columns (now + next three).
  _draw(fc) {
    const sky = this.sky
    this._sig = fc.slice(0, BOARD_COLS).map((e) => `${e.kind}@${clockAt(sky, e.at) ?? ''}${nightAt(sky, e.at) ? 'n' : ''}`).join('|')
    const g = this._canvas?.getContext('2d')
    if (!g) return
    g.fillStyle = '#f3e6c4'
    g.fillRect(0, 0, TEX_W, TEX_H)
    g.strokeStyle = '#6b4321'
    g.lineWidth = 14
    g.strokeRect(7, 7, TEX_W - 14, TEX_H - 14)
    g.fillStyle = '#3b2412'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = 'bold 64px sans-serif'
    g.fillText(t('fcTitle'), TEX_W / 2, 62, TEX_W - 60)
    const cols = fc.slice(0, BOARD_COLS)
    const colW = (TEX_W - 40) / BOARD_COLS
    cols.forEach((e, i) => {
      const cx = 20 + colW * (i + 0.5)
      if (i > 0) {
        g.strokeStyle = 'rgba(107, 67, 33, 0.35)'
        g.lineWidth = 3
        g.beginPath()
        g.moveTo(20 + colW * i, 110)
        g.lineTo(20 + colW * i, TEX_H - 30)
        g.stroke()
      }
      g.fillStyle = i === 0 ? '#b0301e' : '#3b2412'
      g.font = 'bold 40px sans-serif'
      g.fillText(i === 0 ? t('fcNow') : clockAt(sky, e.at) || t('fcLater'), cx, 145, colW - 30)
      drawIcon(g, e.kind, cx, 270, 160, nightAt(sky, e.at))
      g.fillStyle = '#3b2412'
      g.font = 'bold 44px sans-serif'
      wrapText(g, t(`buildWeather_${e.kind}`), cx, 420, colW - 14, 46)
    })
    if (cols.length === 1) {
      g.fillStyle = '#6b4321'
      g.font = 'bold 34px sans-serif'
      g.fillText(t(sky?.weather === 'random' ? 'fcSteady' : 'fcFixed'), 20 + colW * 2.5, 280, colW * 3 - 30)
    }
    if (this._tex) this._tex.needsUpdate = true
  }

  // --- The full forecast ---

  openForecast() {
    const sky = this.sky
    const fc = this.forecast()
    openScreen(this.s, {
      title: t('fcTitle'),
      wide: true,
      build: (body) => {
        const top = document.createElement('p')
        top.className = 'camp-screen-note'
        top.textContent = t('fcClimate', { name: t(`fcClimate_${sky?._climate || 'mild'}`) })
        body.appendChild(top)
        const list = document.createElement('div')
        list.className = 'fc-list'
        fc.slice(0, SCREEN_ROWS).forEach((e, i) => {
          const row = document.createElement('div')
          row.className = `fc-row${i === 0 ? ' now' : ''}${SEVERE.has(e.kind) ? ' severe' : ''}`
          row.dataset.kind = e.kind
          const time = document.createElement('b')
          time.className = 'fc-time'
          time.textContent = i === 0 ? t('fcNow') : clockAt(sky, e.at) || t('fcLater')
          const cv = document.createElement('canvas')
          cv.width = cv.height = 96
          const g = cv.getContext('2d')
          drawIcon(g, e.kind, 48, 48, 84, nightAt(sky, e.at))
          const words = document.createElement('div')
          words.className = 'fc-words'
          const name = document.createElement('b')
          name.textContent = t(`buildWeather_${e.kind}`)
          const wind = document.createElement('span')
          wind.className = 'fc-wind'
          wind.textContent = t(`fcWind_${windWord(e.kind)}`)
          const tip = document.createElement('span')
          tip.textContent = t(`fcTip_${familyOf(e.kind)}`)
          words.append(name, wind, tip)
          row.append(time, cv, words)
          list.appendChild(row)
        })
        body.appendChild(list)
        const foot = document.createElement('p')
        foot.className = 'camp-screen-note'
        foot.textContent = t(fc.length > 1 ? 'fcFoot' : sky?.weather === 'random' ? 'fcSteady' : 'fcFixed')
        body.appendChild(foot)
      },
    })
  }

  dispose() {
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      for (const m of [].concat(o.material)) {
        m.map?.dispose?.()
        m.dispose()
      }
    })
    this.group = null
    this._tex = null
    this._canvas = null
  }
}

// Words over up to two lines, centred at (x, y).
function wrapText(g, text, x, y, maxW, lineH) {
  const words = String(text).split(' ')
  const lines = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (line && g.measureText(test).width > maxW) {
      lines.push(line)
      line = w
    } else line = test
  }
  if (line) lines.push(line)
  const shown = lines.slice(0, 2)
  if (lines.length > 2) shown[1] = `${shown[1]} ${lines.slice(2).join(' ')}`
  const y0 = y - ((shown.length - 1) * lineH) / 2
  shown.forEach((l, i) => g.fillText(l, x, y0 + i * lineH, maxW))
}

// A weather's picture, drawn into a canvas at (x, y), `size` across.
export function drawIcon(g, kind, x, y, size, night = false) {
  const k = size / 100
  const fam = familyOf(kind)
  const amount = AMOUNT[kind] || 0
  g.save()
  g.translate(x, y)
  g.scale(k, k)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  const sun = (cx, cy, r, color = '#f6b820') => {
    g.strokeStyle = color
    g.lineWidth = 5
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      g.beginPath()
      g.moveTo(cx + Math.cos(a) * (r + 6), cy + Math.sin(a) * (r + 6))
      g.lineTo(cx + Math.cos(a) * (r + 15), cy + Math.sin(a) * (r + 15))
      g.stroke()
    }
    g.fillStyle = color
    g.beginPath()
    g.arc(cx, cy, r, 0, Math.PI * 2)
    g.fill()
  }
  const moon = (cx, cy, r) => {
    g.fillStyle = '#e9e4c8'
    g.beginPath()
    g.arc(cx, cy, r, 0, Math.PI * 2)
    g.fill()
    g.globalCompositeOperation = 'destination-out'
    g.beginPath()
    g.arc(cx + r * 0.5, cy - r * 0.35, r * 0.85, 0, Math.PI * 2)
    g.fill()
    g.globalCompositeOperation = 'source-over'
  }
  const cloud = (cx, cy, color) => {
    g.fillStyle = color
    g.beginPath()
    g.arc(cx - 20, cy + 4, 16, 0, Math.PI * 2)
    g.arc(cx + 2, cy - 8, 22, 0, Math.PI * 2)
    g.arc(cx + 24, cy + 4, 15, 0, Math.PI * 2)
    g.fill()
    g.fillRect(cx - 20, cy + 4, 44, 16)
  }
  const flake = (cx, cy, r, color) => {
    g.strokeStyle = color
    g.lineWidth = 3
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI
      g.beginPath()
      g.moveTo(cx - Math.cos(a) * r, cy - Math.sin(a) * r)
      g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
      g.stroke()
    }
  }
  const spots = [-24, 0, 24, -12, 12]
  const sky = (cx, cy, r) => (night ? moon(cx, cy, r) : sun(cx, cy, r))
  if (fam === 'clear') sky(0, 0, 22)
  else if (fam === 'heat') {
    sun(0, -8, 20, '#f2651e')
    g.strokeStyle = '#e0451a'
    g.lineWidth = 4
    for (const dy of [30, 40]) {
      g.beginPath()
      for (let i = -30; i <= 30; i += 2) g.lineTo(i, dy + Math.sin(i / 5) * 3)
      g.stroke()
    }
  } else if (fam === 'cold') {
    sky(-12, -10, 16)
    flake(18, 18, 18, '#3d8fe0')
  } else if (fam === 'eclipse') {
    sun(0, 0, 22, '#f6b820')
    g.fillStyle = '#1c1c24'
    g.beginPath()
    g.arc(0, 0, 21, 0, Math.PI * 2)
    g.fill()
  } else if (fam === 'fog') {
    g.strokeStyle = '#8d939a'
    g.lineWidth = 7
    for (const [dy, w] of [[-22, 36], [-6, 44], [10, 36], [26, 44]]) {
      g.beginPath()
      g.moveTo(-w, dy)
      g.lineTo(w, dy)
      g.stroke()
    }
  } else if (fam === 'dust') {
    g.strokeStyle = kind === 'sandstorm' ? '#c9953f' : '#8f7a5e'
    g.lineWidth = 6
    for (const dy of [-20, 0, 20]) {
      g.beginPath()
      g.moveTo(-40, dy)
      g.bezierCurveTo(-10, dy - 12, 10, dy + 12, 30, dy)
      g.arc(30, dy - 7, 7, Math.PI / 2, -Math.PI, true)
      g.stroke()
    }
  } else {
    // Clouds with what falls out of them.
    const dark = fam === 'storm' || amount >= 4
    if (amount <= 1 && fam === 'rain') sky(18, -22, 13)
    cloud(0, -14, dark ? '#6c7480' : '#a9b2bd')
    const n = Math.max(1, amount) + 1
    for (let i = 0; i < n && i < spots.length; i++) {
      const dx = spots[i]
      const dy = 22 + (i >= 3 ? 14 : 0)
      if (fam === 'snow' || fam === 'blizzard') flake(dx, dy + 4, 7, '#3d8fe0')
      else if (fam === 'hail') {
        g.fillStyle = kind === 'sleet' ? '#9cc4e4' : '#ffffff'
        g.strokeStyle = '#7d93a8'
        g.lineWidth = 2
        g.beginPath()
        g.arc(dx, dy + 4, 5, 0, Math.PI * 2)
        g.fill()
        g.stroke()
      } else {
        g.strokeStyle = fam === 'ice' ? '#7fc4f0' : '#2f7fd6'
        g.lineWidth = 4
        g.beginPath()
        g.moveTo(dx + 3, dy - 4)
        g.lineTo(dx - 3, dy + 10)
        g.stroke()
      }
    }
    if (fam === 'storm') {
      g.fillStyle = '#ffd23a'
      g.beginPath()
      g.moveTo(4, 4)
      g.lineTo(-8, 26)
      g.lineTo(2, 26)
      g.lineTo(-6, 46)
      g.lineTo(14, 18)
      g.lineTo(4, 18)
      g.lineTo(12, 4)
      g.closePath()
      g.fill()
    }
    if (fam === 'blizzard') {
      g.strokeStyle = '#7d8a99'
      g.lineWidth = 4
      for (const dy of [-34, -26]) {
        g.beginPath()
        g.moveTo(-44, dy + 30)
        g.lineTo(-30, dy + 30)
        g.stroke()
      }
    }
  }
  g.restore()
}

// The board's rules, for tests driving the built game (`camp.weatherBoard.lib`).
CampForecast.prototype.lib = { WARN_S, SEVERE, familyOf, windWord, clockAt, BOARD_COLS }
