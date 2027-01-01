// Stargazing (2026-12-02, the 2026-12-02 idea list: "a telescope at camp;
// look through it at night to zoom in and spot each constellation for a
// Star Book page + coins, once each"). Owned by BuildCamp
// (`camp.telescope`), only in Play. Each player's own; nothing goes online.
// Never a light.
//
// - A brass telescope on a wooden tripod on open ground at camp.
// - Use it at night (clear sky): you look through it - the view zooms in
//   to TELE_FOV, a round dark edge shows, and a card says where the next
//   star picture you haven't found is (compass + how high). Keep a picture
//   in the middle (within SPOT_DEG) for SPOT_S and it's spotted: a new
//   Star Book page + STAR_COINS (ALL_COINS more for the whole book). Use
//   again (or walk away) to stop looking; if you found pages, the book
//   opens to show them.
// - Use it by day (or when it's cloudy): the Star Book opens, with a note
//   to come back on a clear night.
// - The pictures are NightSky.js's (8 since this batch). Found pages are
//   kept in STAR_KEY as { "sword": true, ... }; it starts with `gayz-`, so
//   Cloud Save carries it. Untrusted when read back.
// - Coins go to the shop save, like the Door Calendar.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter, openCampBlock } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { saveShopProgress } from './Game.js'
import { constellations } from './NightSky.js'
import { dirOf } from './LostPetPosters.js'
import { glueStill } from './GlueStill.js'

export const STAR_KEY = 'gayz-star-book'
export const TELE_FOV = 28
export const SPOT_DEG = 8
export const SPOT_S = 1.2
export const STAR_COINS = 75
export const ALL_COINS = 300
export const NIGHT_OK = 0.5 // the stars' brightness (BuildSky) needed to look
const USE_R = 3
// While looking, nothing closer than this (blocks) is drawn, so camp walls
// and roofs never block the stars.
const CLEAR_NEAR = 80
const LEAVE_R = 4

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// The pages found -> a Set of picture ids. Only known ids set to true count.
export function loadBook() {
  const out = new Set()
  try {
    const raw = JSON.parse(localStorage.getItem(STAR_KEY) || '{}')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
    const ids = new Set(constellations().map((c) => c.id))
    for (const [k, v] of Object.entries(raw)) if (v === true && ids.has(k)) out.add(k)
  } catch { /* a broken value counts as empty */ }
  return out
}

function saveBook(set) {
  try {
    const o = {}
    for (const id of set) o[id] = true
    localStorage.setItem(STAR_KEY, JSON.stringify(o))
  } catch { /* storage full or blocked */ }
}

// How high a direction is, as a word key: low / halfway / high.
export function heightWord(dir) {
  const el = (Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) * 180) / Math.PI
  return el > 50 ? 'high' : el > 32 ? 'mid' : 'low'
}

export class CampTelescope {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.looking = false
    this.focus = 0 // seconds the current picture has been held in the middle
    this.aimAt = null // the picture in the middle right now (id)
    this._found = loadBook()
    this._newThisLook = 0
    this._fwd = new THREE.Vector3()
    this._view = null
    this._card = null
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  get found() {
    return this._found.size
  }

  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    // The camp is full: a roomy spot if one's left, else the free block
    // furthest from everything (like the Bumper Boats post).
    const roomy = avoid.map((o) => (o.wide <= 2 ? { ...o, wide: 5 } : o))
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const wood = new THREE.MeshLambertMaterial({ color: 0x6b4321 })
    const brass = new THREE.MeshLambertMaterial({ color: 0xc8a040 })
    const tube = new THREE.MeshLambertMaterial({ color: 0x2a3a6a })
    // Three tripod legs leaning in to a little head.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08 * B, 1.3 * B, 0.08 * B), wood)
      leg.position.set(Math.sin(a) * 0.25 * B, 0.62 * B, Math.cos(a) * 0.25 * B)
      leg.rotation.set(Math.cos(a) * -0.38, 0, Math.sin(a) * 0.38)
      g.add(leg)
    }
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.22 * B, 0.12 * B, 0.22 * B), brass)
    head.position.y = 1.26 * B
    g.add(head)
    // The tube, pointing up at the sky, with brass rings and an eyepiece.
    const pivot = new THREE.Group()
    pivot.position.y = 1.36 * B
    pivot.rotation.order = 'YXZ'
    pivot.rotation.x = 0.6
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * B, 0.14 * B, 1.3 * B, 10), tube)
    body.rotation.x = Math.PI / 2
    body.position.z = -0.25 * B
    pivot.add(body)
    for (const z of [-0.85, 0.3]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * B, 0.16 * B, 0.08 * B, 10), brass)
      ring.rotation.x = Math.PI / 2
      ring.position.z = z * B
      pivot.add(ring)
    }
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.1 * B, 10), new THREE.MeshBasicMaterial({ color: 0x9fd0ff }))
    lens.position.z = -0.91 * B
    lens.rotation.y = Math.PI
    pivot.add(lens)
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * B, 0.05 * B, 0.2 * B, 8), brass)
    eye.rotation.x = Math.PI / 2
    eye.position.z = 0.45 * B
    pivot.add(eye)
    g.add(pivot)
    this._pivot = pivot
    const sign = makeLabel(t('sgSign'), 512, 44, '#bcd4ff')
    sign.scale.set(1.6 * B, 0.3 * B, 1)
    sign.position.set(0, 2.35 * B, 0)
    g.add(sign)
    const mid = this._mid()
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    glueStill(this, g)
  }

  _mid() {
    return spotCenter(this.spot)
  }

  _dist() {
    const p = this.camp.bm.tryMode.pos
    const m = this._mid()
    return Math.hypot(m.x - p.x, m.z - p.z)
  }

  near() {
    if (!this.group) return false
    if (this.looking) return true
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

  // 'night' (stars out), 'cloudy' (dark but hidden) or 'day'.
  sky() {
    const sky = this.camp.bm.sky
    const o = sky?.nightSky?._opacity ?? 0
    if (o >= NIGHT_OK) return 'night'
    return (sky?.nightAmount?.() ?? 0) > 0.6 ? 'cloudy' : 'day'
  }

  prompt() {
    if (this.looking) return t('sgPromptStop')
    return t(this.sky() === 'night' ? 'sgPromptNight' : 'sgPromptDay')
  }

  // The Use key (BuildCamp.use). -> true if it was the telescope.
  use() {
    if (this.looking) {
      this.stop()
      return true
    }
    if (!this.near()) return false
    const sky = this.sky()
    if (sky === 'night') this.start()
    else this.openBook(sky === 'cloudy' ? 'sgNoteCloudy' : 'sgNoteDay')
    return true
  }

  // The view zoom while looking (BuildTryMode.updateHands asks), else 0.
  zoomFov() {
    return this.looking ? TELE_FOV : 0
  }

  start() {
    this.looking = true
    this.focus = 0
    this.aimAt = null
    this._newThisLook = 0
    const bm = this.camp.bm
    // Tip the view up at the sky.
    if ((bm._pitch ?? 0) < 0.5) bm._pitch = 0.6
    this._showView(true)
    this._clearView(true)
    sfx('click')
    this.s._message?.(t(this.found >= constellations().length ? 'sgStartAll' : 'sgStart'), 5)
  }

  stop(why = null) {
    if (!this.looking) return
    this.looking = false
    this.focus = 0
    this.aimAt = null
    this._showView(false)
    this._clearView(false)
    if (why) this.s._message?.(t(why), 4)
    if (this._newThisLook > 0) this.openBook()
  }

  // A picture is spotted: a new page + coins (once each, ever).
  spotPicture(id) {
    if (this._found.has(id)) return false
    this._found.add(id)
    saveBook(this._found)
    this._newThisLook++
    const all = constellations().length
    this._coins(STAR_COINS)
    let text = t('sgSpotted', { name: t(`sgName_${id}`), n: this.found, of: all, c: STAR_COINS })
    if (this.found >= all) {
      this._coins(ALL_COINS)
      text = t('sgAll', { c: ALL_COINS })
      sfx('firework')
    } else {
      sfx('chime')
    }
    this.s._message?.(text, 5)
    this.s._renderHud?.()
    return true
  }

  _coins(n) {
    const game = this.camp.bm.game
    if (!game) return
    game.coins = (game.coins || 0) + n
    game._playStats?.countCoins?.('bankIn', 'wins', n)
    saveShopProgress(game)
    game._renderCurrencyBar?.()
  }

  update(dt) {
    if (!this.looking) return
    const s = this.s
    if (s.dead || !s.active) return this.stop()
    if (this.sky() !== 'night') return this.stop('sgSunUp')
    if (this._dist() > LEAVE_R) return this.stop()
    // Which picture is in the middle of the view?
    const cam = this.camp.bm.camera
    cam.getWorldDirection(this._fwd)
    const cos = Math.cos((SPOT_DEG * Math.PI) / 180)
    let best = null
    let bestDot = cos
    for (const c of constellations()) {
      const d = c.dir.dot(this._fwd)
      if (d > bestDot) { best = c; bestDot = d }
    }
    const id = best?.id || null
    if (id !== this.aimAt) this.focus = 0
    this.aimAt = id
    if (id && !this._found.has(id)) {
      this.focus += dt
      if (this.focus >= SPOT_S) {
        this.focus = 0
        this.spotPicture(id)
      }
    } else {
      this.focus = 0
    }
    // The tube follows where you look (small touch).
    if (this._pivot && this.group) {
      const yaw = this.camp.bm._yaw - this.group.rotation.y
      this._pivot.rotation.y = yaw
      this._pivot.rotation.x = THREE.MathUtils.clamp(this.camp.bm._pitch ?? 0.6, 0.2, 1.4)
    }
    this._drawCard()
  }

  // The next picture to find: the one nearest where you're looking.
  _next() {
    let best = null
    let bestDot = -2
    for (const c of constellations()) {
      if (this._found.has(c.id)) continue
      const d = c.dir.dot(this._fwd)
      if (d > bestDot) { best = c; bestDot = d }
    }
    return best
  }

  // Push the camera's near edge out while looking (and put it back after).
  _clearView(on) {
    const cam = this.camp.bm.camera
    if (on) {
      if (this._near == null) this._near = cam.near
      cam.near = CLEAR_NEAR * this.B
    } else {
      if (this._near == null) return
      cam.near = this._near
      this._near = null
    }
    cam.updateProjectionMatrix()
  }

  // --- On screen: the round eyepiece edge and the card ---

  _showView(on) {
    const hud = document.getElementById('build-play-hud') || document.body
    if (on && !this._view) {
      const v = document.createElement('div')
      v.id = 'sg-view'
      hud.prepend(v)
      this._view = v
      const c = document.createElement('div')
      c.id = 'sg-card'
      c.innerHTML = '<span class="sg-ring"><b class="sg-num"></b><i class="sg-what"></i></span><div class="sg-side"><div class="sg-name"></div><div class="sg-bar"><span class="sg-label"></span><span class="sg-meter"><i class="sg-fill"></i></span></div><div class="sg-tip"></div></div>'
      hud.appendChild(c)
      this._card = c
    }
    if (this._view) this._view.style.display = on ? '' : 'none'
    if (this._card) this._card.style.display = on ? '' : 'none'
    document.body.classList.toggle('sg-looking', on)
    if (on) this._drawCard()
  }

  _drawCard() {
    const el = this._card
    if (!el) return
    const all = constellations().length
    el.querySelector('.sg-num').textContent = `${this.found}/${all}`
    el.querySelector('.sg-what').textContent = t('sgPages')
    const name = el.querySelector('.sg-name')
    const tip = el.querySelector('.sg-tip')
    if (this.aimAt && this._found.has(this.aimAt)) {
      name.textContent = t('sgAlready', { name: t(`sgName_${this.aimAt}`) })
    } else if (this.aimAt) {
      name.textContent = t('sgFocusing')
    } else {
      name.textContent = t('sgSearching')
    }
    el.querySelector('.sg-label').textContent = t('sgFocus')
    el.querySelector('.sg-fill').style.width = `${Math.round(Math.min(1, this.focus / SPOT_S) * 100)}%`
    const next = this._next()
    tip.textContent = next
      ? t('sgHint', { dir: t(`lpDir_${dirOf(next.dir.x, next.dir.z)}`), h: t(`sgHigh_${heightWord(next.dir)}`) })
      : t('sgHintAll')
  }

  // --- The Star Book ---

  openBook(noteKey = null) {
    const found = this._found
    openScreen(this.s, {
      title: t('sgBookTitle'),
      wide: true,
      build: (body) => {
        if (noteKey) {
          const note = document.createElement('p')
          note.className = 'camp-screen-note'
          note.textContent = t(noteKey)
          body.appendChild(note)
        }
        const grid = document.createElement('div')
        grid.className = 'sg-book'
        for (const c of constellations()) {
          const has = found.has(c.id)
          const page = document.createElement('div')
          page.className = `sg-page${has ? ' found' : ''}`
          page.dataset.star = c.id
          page.appendChild(drawPicture(c, has))
          const label = document.createElement('span')
          label.textContent = has ? t(`sgName_${c.id}`) : '???'
          page.appendChild(label)
          grid.appendChild(page)
        }
        body.appendChild(grid)
        const foot = document.createElement('p')
        foot.className = 'camp-screen-note'
        foot.textContent = t('sgBookFoot', { n: found.size, of: constellations().length, c: STAR_COINS })
        body.appendChild(foot)
      },
    })
  }

  dispose() {
    if (this.looking) {
      this.looking = false
      this._newThisLook = 0
      this._showView(false)
      this._clearView(false)
    }
    this._view?.remove()
    this._card?.remove()
    this._view = null
    this._card = null
    document.body.classList.remove('sg-looking')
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
  }
}

// A page's picture: the stars and lines (gold when found, a faint grey
// outline when not).
function drawPicture(c, found) {
  const cv = document.createElement('canvas')
  cv.width = cv.height = 120
  const g = cv.getContext('2d')
  g.fillStyle = '#0c1430'
  g.fillRect(0, 0, 120, 120)
  g.fillStyle = 'rgba(255, 255, 255, 0.25)'
  for (let i = 0; i < 18; i++) g.fillRect((i * 53) % 120, (i * 37) % 120, 2, 2)
  const xs = c.stars.map((s) => s[0])
  const ys = c.stars.map((s) => s[1])
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY, 1)
  const k = 80 / span
  const ox = 60 - ((Math.max(...xs) - minX) * k) / 2
  const oy = 60 + ((Math.max(...ys) - minY) * k) / 2
  const at = (i) => [ox + (c.stars[i][0] - minX) * k, oy - (c.stars[i][1] - minY) * k]
  g.strokeStyle = found ? 'rgba(255, 214, 120, 0.85)' : 'rgba(255, 255, 255, 0.12)'
  g.lineWidth = 2
  g.beginPath()
  for (const [a, b] of c.lines) {
    g.moveTo(...at(a))
    g.lineTo(...at(b))
  }
  g.stroke()
  for (let i = 0; i < c.stars.length; i++) {
    const [x, y] = at(i)
    g.fillStyle = found ? '#fff4d0' : 'rgba(255, 255, 255, 0.2)'
    g.beginPath()
    g.arc(x, y, 2 + c.stars[i][2] * 2.5, 0, Math.PI * 2)
    g.fill()
  }
  return cv
}

// The telescope's rules, for tests driving the built game (`camp.telescope.lib`).
CampTelescope.prototype.lib = { STAR_KEY, TELE_FOV, SPOT_DEG, SPOT_S, STAR_COINS, ALL_COINS, NIGHT_OK, loadBook, heightWord, constellations }
