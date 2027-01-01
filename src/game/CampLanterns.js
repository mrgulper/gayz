// The camp's Sky Lantern table (2026-11-29, ten-ideas batch 3: "release a
// glowing lantern with a typed message; friends nearby see it float up and
// can read it"). Owned by BuildCamp (`camp.lanterns`), only in Play.
//
// Gaymi's answers: a typed message, up to MAX_LEN letters, with the chat's
// bad-word swap (RudeWords.js via Game.js _censorText); muted players'
// lanterns don't show.
//
// - Use the table: a screen with a text box and Release. The lantern rises
//   from the table, drifting and swaying, for LIFE_S seconds, then fades.
//   Its message hangs under it, readable from READ_R blocks away.
// - Online: for NET_S seconds after a release PlayNet sends `sl`
//   ({ n, m, x, z }: lantern number, message, where) with my state
//   (api/_lib/servers.js cleanSl); the others in SEE_R blocks release the
//   same lantern there (`remote`), with the sender's nickname under it.
//   The message is cleaned and bad-word swapped again on arrival.
// - Meshes and sprites only, never a light. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { privateInfoIn } from './PrivateInfo.js'
import { stopPrivate } from './PrivateStop.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen, closeScreen } from './CampScreen.js'
import { _censorText } from './Game.js'
import { glueStill } from './GlueStill.js'

export const MAX_LEN = 40
export const LIFE_S = 45 // a lantern's flight
export const FADE_S = 6 // the end of the flight, fading out
export const WAIT_S = 8 // between my lanterns
export const NET_S = 6 // `sl` is sent this long after a release
export const SEE_R = 80 // blocks: others this close see it
export const READ_R = 28 // blocks: the message shows this close
export const MAX_SKY = 14 // lanterns in the sky at once (oldest goes)
const RISE = 1.1 // blocks per second
const USE_R = 2.4
const NICK_MAX = 24

const sfx = (id, pan = 0) => { try { audioEngine.playSpecial?.(id, undefined, pan) } catch { /* no audio */ } }

// A message as typed (or as it came in): no control characters, spaces
// squashed, at most MAX_LEN letters, rude words swapped. '' = nothing.
export function cleanMessage(v) {
  if (typeof v !== 'string') return ''
  // eslint-disable-next-line no-control-regex
  const plain = v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()
  const short = Array.from(plain).slice(0, MAX_LEN).join('')
  return _censorText(short).trim()
}

// Another player's `sl` from a sync. -> { n, m, x, z } or null.
export function cleanSl(v) {
  if (!v || typeof v !== 'object') return null
  const n = Number(v.n)
  const m = cleanMessage(v.m)
  const x = Number(v.x)
  const z = Number(v.z)
  if (!Number.isInteger(n) || n < 0 || !m || privateInfoIn(m) || !Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 1e5 || Math.abs(z) > 1e5) return null
  return { n, m, x, z }
}

// The soft round glow behind each lantern (one texture for all).
let _glowTex = null
function glowTexture() {
  if (_glowTex) return _glowTex
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255, 210, 120, 0.9)')
  g.addColorStop(0.4, 'rgba(255, 150, 50, 0.35)')
  g.addColorStop(1, 'rgba(255, 120, 20, 0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  _glowTex = new THREE.CanvasTexture(c)
  _glowTex.colorSpace = THREE.SRGBColorSpace
  return _glowTex
}

// The message (and who sent it) as a sprite under the lantern.
function messageSprite(msg, nick) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = nick ? 112 : 72
  const ctx = c.getContext('2d')
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
  ctx.font = 'bold 34px sans-serif'
  ctx.lineWidth = 7
  ctx.strokeText(msg, 256, 36, 500)
  ctx.fillStyle = '#ffe2a8'
  ctx.fillText(msg, 256, 36, 500)
  if (nick) {
    ctx.font = 'bold 24px sans-serif'
    ctx.lineWidth = 5
    const who = `- ${nick}`
    ctx.strokeText(who, 256, 88, 500)
    ctx.fillStyle = '#ffffff'
    ctx.fillText(who, 256, 88, 500)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
  sp.userData.aspect = c.width / c.height
  return sp
}

export class CampLanterns {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.sky = [] // flying: { g, glow, label, mats, x, y, z, t, drift, sway, local }
    this.count = 0 // my lanterns so far (the `n` others see)
    this.readyAt = 0
    this._time = 0
    this._net = null
    this._netUntil = 0
    this._seen = new Map() // pid -> the last lantern number seen
    this.screen = null
    this._draft = ''
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    // The camp is crowded: a small stall that fits one block, by a wall
    // if that's all that's left (2026-11-29, no 2x1 patch was free).
    this.spot = findCampSpot(this.camp, 1, 1, avoid) || findCampSpot(this.camp, 1, 0, avoid)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const box = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return m
    }
    const wood = () => new THREE.MeshLambertMaterial({ color: 0x7a4a24 })
    // A little wooden stall: two lanterns waiting on top, one hanging
    // from a pole, lit from inside.
    box(0.9, 0.8, 0.6, wood(), 0, 0.4, 0)
    box(0.96, 0.06, 0.66, new THREE.MeshLambertMaterial({ color: 0x4a2e16 }), 0, 0.83, 0)
    ;[[0xff9a3c, -0.22], [0xff6a4a, 0.22]].forEach(([c, x]) => {
      box(0.32, 0.38, 0.32, new THREE.MeshBasicMaterial({ color: c }), x, 1.05, 0)
      box(0.36, 0.04, 0.36, new THREE.MeshLambertMaterial({ color: 0x3a2412 }), x, 1.26, 0)
    })
    box(0.06, 1.3, 0.06, wood(), 0.4, 1.5, -0.2)
    box(0.4, 0.05, 0.05, wood(), 0.22, 2.12, -0.2)
    box(0.26, 0.3, 0.26, new THREE.MeshBasicMaterial({ color: 0xffc94a }), 0.05, 1.9, -0.2)
    const sign = makeLabel(t('slSign'), 512, 44, '#ffc070')
    sign.scale.set(1.8 * B, 0.34 * B, 1)
    sign.position.set(0, 2.45 * B, 0.15 * B)
    g.add(sign)
    // On the spot's block itself (it used to sit half a block off - and
    // half inside the wall on one side of the camp - 2026-11-29).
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

  waitLeft() {
    return Math.max(0, Math.ceil(this.readyAt - this._time))
  }

  // The Use key (BuildCamp.use). -> true if it was the table.
  use() {
    if (!this.near()) return false
    this.open()
    return true
  }

  // --- The table's screen ---

  open() {
    const st = {}
    this.screen = st
    openScreen(this.s, {
      title: t('slTitle'),
      onClose: () => { if (this.screen === st) this.screen = null },
      build: (body) => {
        const note = document.createElement('p')
        note.className = 'camp-screen-note'
        note.textContent = t('slNote', { max: MAX_LEN })
        body.appendChild(note)
        const input = document.createElement('input')
        input.type = 'text'
        input.className = 'nickname-input sl-input'
        input.maxLength = MAX_LEN
        input.placeholder = t('slPlaceholder')
        input.setAttribute('aria-label', t('slPlaceholder'))
        input.autocomplete = 'off'
        input.value = this._draft
        const count = document.createElement('p')
        count.className = 'camp-screen-note sl-count'
        const go = document.createElement('button')
        go.type = 'button'
        go.className = 'camp-screen-btn sl-release'
        this._input = input
        this._count = count
        this._goBtn = go
        const release = () => {
          if (this.release(input.value)) closeScreen()
        }
        input.addEventListener('input', () => {
          this._draft = input.value
          this._paintGo()
        })
        input.addEventListener('keydown', (e) => {
          if (e.code === 'Enter' || e.key === 'Enter') {
            e.preventDefault()
            release()
          } else if (e.code === 'Escape') {
            e.preventDefault()
            closeScreen()
          }
        })
        go.addEventListener('click', release)
        body.append(input, count, go)
        this._paintGo()
        // Phones: don't pop the keyboard up over the screen straight away.
        if (!matchMedia?.('(pointer: coarse)')?.matches) setTimeout(() => input.isConnected && input.focus(), 0)
      },
    })
  }

  // The letters left and the Release button: Release, or Ready in N s.
  _paintGo() {
    const go = this._goBtn
    if (!go?.isConnected) return
    const len = Array.from(this._input?.value || '').length
    const left = t('slLeft', { n: Math.max(0, MAX_LEN - len) })
    if (this._count && this._count.textContent !== left) this._count.textContent = left
    const wait = this.waitLeft()
    const text = t(wait ? 'slWait' : 'slRelease', { n: wait })
    if (go.textContent !== text) go.textContent = text
    go.disabled = !cleanMessage(this._input?.value || '') || wait > 0
  }

  // Lets my lantern go. -> true if it went.
  release(text) {
    const m = cleanMessage(text)
    if (!this.group || !m || this.waitLeft() > 0) return false
    if (stopPrivate(null, m, (why) => this.s._message?.(why, 4))) return false
    const mid = this._mid()
    this._launch(m, '', mid.x, mid.z, true)
    this.count++
    this._net = { n: this.count, m, x: +mid.x.toFixed(2), z: +mid.z.toFixed(2) }
    this._netUntil = this._time + NET_S
    this.readyAt = this._time + WAIT_S
    this._draft = ''
    this.s._message?.(t(this.s.net ? 'slReleasedOnline' : 'slReleased'), 2.5)
    return true
  }

  // What PlayNet sends with my state just after a release.
  netState() {
    return this._net && this._time < this._netUntil ? this._net : null
  }

  // Another player's `sl` (cleaned, see cleanSl). skip: my first sync -
  // just note their number. muted: their lanterns don't show.
  remote(pid, sl, { skip = false, muted = false, nick = '' } = {}) {
    if (!sl) return
    if (this._seen.get(pid) === sl.n) return
    this._seen.set(pid, sl.n)
    if (skip || muted || !this.group) return
    const me = this.camp.bm.camera.position
    if (Math.hypot(me.x / this.B - sl.x, me.z / this.B - sl.z) > SEE_R) return
    const who = typeof nick === 'string' ? Array.from(nick.replace(/[\u0000-\u001f]/g, '')).slice(0, NICK_MAX).join('') : '' // eslint-disable-line no-control-regex
    this._launch(sl.m, who, sl.x, sl.z, false)
  }

  forget(pid) {
    this._seen.delete(pid)
  }

  _launch(msg, nick, x, z, local) {
    while (this.sky.length >= MAX_SKY) this._drop(this.sky[0])
    const B = this.B
    const g = new THREE.Group()
    const mats = []
    const add = (geo, mat, y) => {
      const m = new THREE.Mesh(geo, mat)
      m.position.y = y * B
      g.add(m)
      mats.push(mat)
    }
    // A paper box glowing from inside, a dark rim on top and a small flame.
    add(new THREE.BoxGeometry(0.5 * B, 0.62 * B, 0.5 * B), new THREE.MeshBasicMaterial({ color: local ? 0xffa040 : 0xff8a3a, transparent: true, opacity: 0.92 }), 0)
    add(new THREE.BoxGeometry(0.54 * B, 0.05 * B, 0.54 * B), new THREE.MeshBasicMaterial({ color: 0x5a3416, transparent: true }), 0.33)
    add(new THREE.BoxGeometry(0.12 * B, 0.14 * B, 0.12 * B), new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true }), -0.36)
    const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    const glow = new THREE.Sprite(glowMat)
    glow.scale.set(2.2 * B, 2.2 * B, 1)
    g.add(glow)
    mats.push(glowMat)
    const label = messageSprite(msg, nick)
    const h = nick ? 0.62 : 0.4
    label.scale.set(h * label.userData.aspect * B, h * B, 1)
    label.position.y = -(0.75 + h / 2) * B
    g.add(label)
    mats.push(label.material)
    const y = 1.3
    g.position.set(x * B, y * B, z * B)
    this.camp.bm.scene.add(g)
    const a = Math.random() * Math.PI * 2
    this.sky.push({ g, glow, label, mats, msg, nick, x, y, z, t: 0, drift: { x: Math.cos(a) * 0.25, z: Math.sin(a) * 0.25 }, sway: Math.random() * 6, local })
    sfx('chime', this.s._panTo?.(x, z) || 0)
  }

  _drop(l) {
    const i = this.sky.indexOf(l)
    if (i >= 0) this.sky.splice(i, 1)
    l.g.removeFromParent()
    l.g.traverse((o) => {
      if (o.isMesh) o.geometry?.dispose?.()
    })
    for (const m of l.mats) {
      if (m.map && m.map !== _glowTex) m.map.dispose()
      m.dispose()
    }
  }

  update(dt) {
    this._time += dt
    if (this.screen) this._paintGo()
    if (!this.sky.length) return
    const B = this.B
    const cam = this.camp.bm.camera.position
    for (const l of [...this.sky]) {
      l.t += dt
      if (l.t >= LIFE_S) {
        this._drop(l)
        continue
      }
      // Slow at first (filling with warm air), then a steady rise.
      const lift = Math.min(1, l.t / 3)
      l.y += RISE * lift * dt
      l.x += l.drift.x * lift * dt
      l.z += l.drift.z * lift * dt
      const sway = Math.sin(l.t * 0.9 + l.sway) * 0.25
      l.g.position.set((l.x + sway) * B, l.y * B, l.z * B)
      l.g.rotation.y = l.t * 0.15
      const fade = Math.min(1, (LIFE_S - l.t) / FADE_S)
      const flick = 0.85 + Math.sin(l.t * 11 + l.sway) * 0.08
      for (const m of l.mats) m.opacity = (m === l.glow.material ? flick : m === l.mats[0] ? 0.92 : 1) * fade
      // The message shows only close enough to read.
      const d = Math.hypot(cam.x / B - l.x, cam.y / B - l.y, cam.z / B - l.z)
      l.label.visible = d <= READ_R
    }
  }

  dispose() {
    if (this.screen) closeScreen(false)
    this.screen = null
    for (const l of [...this.sky]) this._drop(l)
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

// The table's maths, for tests driving the built game (`camp.lanterns.lib`).
CampLanterns.prototype.lib = { MAX_LEN, LIFE_S, WAIT_S, NET_S, SEE_R, READ_R, MAX_SKY, cleanMessage, cleanSl }
