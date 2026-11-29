// Deathmatch kill-streak rewards (2026-11-28, Gaymi's picks: "Mix", bots
// get them too, on in every mode but a few). Kills in a row without dying:
//
// - 3: Full Health (straight back to 100).
// - 5: Radar for RADAR_S seconds - every enemy shows as a red dot on your
//   minimap. A bot on Radar spots enemies RADAR_RANGE x further away.
// - 7: Air Strike - lands on the enemy closest to where the one who earned
//   it is looking. A red ring warns for STRIKE_WAIT seconds, then a blast
//   hurts every enemy of theirs inside STRIKE_R blocks (STRIKE_DMG each).
//
// Each one comes once per life (a death starts the count again). Off in
// One in the Chamber, Sticks & Stones, Headshots Only and Bonk Arena (KS_OFF) - it
// would break those modes' idea. Everyone's rewards show in the kill feed
// for NEWS_S seconds; your own also as a line in the middle.
//
// Online: the host (where the game runs) keeps the streaks, Radar time,
// Air Strikes and news, and sends them in the sync (PartyDeathmatch
// snap/apply `ks`). Every screen draws the rings and blasts itself.
// Meshes only, never a light. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const KS_HEAL = 3
export const KS_RADAR = 5
export const KS_STRIKE = 7
export const RADAR_S = 15
export const RADAR_RANGE = 1.5
export const STRIKE_WAIT = 2
export const STRIKE_R = 4.5
export const STRIKE_DMG = 90
export const KS_OFF = ['oitc', 'sticks', 'headshots', 'bonk']
const NEWS_S = 6
const NEWS_MAX = 4
const BOOM_S = 0.6
const RADAR_COLOR = 0xff3b3b

const play = (fn) => {
  try { fn() } catch { /* no audio */ }
}

export class DeathmatchStreaks {
  // d: the Deathmatch (PartyDeathmatch).
  constructor(d) {
    this.d = d
    this.n = {} // id -> kills in a row this life
    this.radar = new Map() // id -> Radar seconds left
    this.strikes = [] // { n, x, y, z, by, left }
    this.strikeN = 0
    this.news = [] // { n, id, lvl (3 / 5 / 7), tg (Air Strike's target) }
    this.newsN = 0
    this._fx = new Map() // strike n -> its ring (this screen)
    this._booms = [] // { mesh, t }
    this._seenNews = 0
    this._newsAt = new Map() // news n -> when this screen first had it
  }

  get on() {
    return !KS_OFF.includes(this.d.mode)
  }

  // A new round: everyone's count starts again.
  reset() {
    this.n = {}
    this.radar.clear()
    this.strikes = []
    this.news = []
    this._seenNews = this.newsN
    this._clearFx()
  }

  // `id` died; `by` killed them (where the game runs).
  onKill(id, by) {
    this.n[id] = 0
    this.radar.delete(id)
    if (!this.on || !by || by === id || !this.d.hp.has(by)) return
    const k = (this.n[by] || 0) + 1
    this.n[by] = k
    if (k === KS_HEAL) {
      this.d.hp.set(by, this.d.maxHpFor(by))
      this._tell(by, KS_HEAL)
    } else if (k === KS_RADAR) {
      this.radar.set(by, RADAR_S)
      this._tell(by, KS_RADAR)
    } else if (k === KS_STRIKE) {
      const tg = this._aimed(by)
      if (!tg) return
      this.strikes.push({ n: ++this.strikeN, x: tg.x, y: tg.y, z: tg.z, by, left: STRIKE_WAIT })
      this._tell(by, KS_STRIKE, tg.id)
    }
  }

  onFell(id) {
    this.n[id] = 0
    this.radar.delete(id)
  }

  rename(a, b) {
    if (this.n[a] !== undefined) {
      this.n[b] = this.n[a]
      delete this.n[a]
    }
    if (this.radar.has(a)) {
      this.radar.set(b, this.radar.get(a))
      this.radar.delete(a)
    }
    for (const s of this.strikes) if (s.by === a) s.by = b
    for (const w of this.news) {
      if (w.id === a) w.id = b
      if (w.tg === a) w.tg = b
    }
  }

  _tell(id, lvl, tg = '') {
    this.news.push({ n: ++this.newsN, id, lvl, tg })
    this.news = this.news.slice(-NEWS_MAX)
  }

  // Which way `id` looks: (dx, dz). Players' yaw looks down -z at 0
  // (BuildMode), a bot's tyaw down +z.
  _look(id) {
    const d = this.d
    const pm = d.pm
    const b = pm.bots.get(id)
    if (b) {
      const y = b.tyaw ?? b.yaw ?? 0
      return { x: Math.sin(y), z: Math.cos(y) }
    }
    const y = id === pm.myId ? d.s.bm._yaw : d.s.net?.players?.get(id)?.tyaw
    if (!Number.isFinite(y)) return null
    return { x: -Math.sin(y), z: -Math.cos(y) }
  }

  // The enemy closest to where `id` is looking (any distance); the
  // nearest one if we can't tell where they look.
  _aimed(id) {
    const d = this.d
    const people = d.pm._people()
    const me = people.find((p) => p.id === id)
    if (!me) return null
    const look = this._look(id)
    let best = null
    let bestS = -Infinity
    for (const p of people) {
      if (!d._foe(id, p.id) || !d.hp.has(p.id) || d.prot.has(p.id) || d.isOut(p.id)) continue
      const dx = p.x - me.x
      const dz = p.z - me.z
      const len = Math.hypot(dx, dz) || 1
      const s = look ? (dx * look.x + dz * look.z) / len - len / 400 : -len
      if (s > bestS) {
        bestS = s
        best = p
      }
    }
    return best
  }

  // How much further a bot spots enemies (Radar).
  rangeFor(id) {
    return this.radar.get(id) > 0 ? RADAR_RANGE : 1
  }

  // Where the game runs: Radar time, and the Air Strikes going off.
  run(dt) {
    for (const [id, left] of this.radar) {
      if (left - dt <= 0) this.radar.delete(id)
      else this.radar.set(id, left - dt)
    }
    if (this.d.pm.phase !== 'play') return
    const due = []
    for (const s of this.strikes) {
      s.left -= dt
      if (s.left <= 0) due.push(s)
    }
    if (!due.length) return
    this.strikes = this.strikes.filter((s) => s.left > 0)
    const d = this.d
    for (const s of due) {
      for (const p of d.pm._people()) {
        if (!d._foe(s.by, p.id)) continue
        if (Math.hypot(p.x - s.x, p.z - s.z) > STRIKE_R || Math.abs(p.y - s.y) > STRIKE_R) continue
        d._hit(p.id, STRIKE_DMG, s.by)
      }
    }
  }

  // My minimap while I have Radar: every enemy, red.
  radarDots() {
    const d = this.d
    const pm = d.pm
    if (pm.phase !== 'play' || !(this.radar.get(pm.myId) > 0)) return []
    return pm._people().filter((p) => d._foe(pm.myId, p.id) && d.hp.has(p.id) && !d.isOut(p.id)).map((p) => ({ x: p.x, z: p.z, color: RADAR_COLOR }))
  }

  // Every screen: my own rewards get a line in the middle; an Air Strike
  // aimed at me warns me.
  events() {
    const d = this.d
    const pm = d.pm
    const s = d.s
    const me = pm.myId
    for (const w of this.news) {
      if (!this._newsAt.has(w.n)) this._newsAt.set(w.n, performance.now())
      if (w.n <= this._seenNews) continue
      if (w.id === me) {
        if (w.lvl === KS_HEAL) s._message(t('ksYouHeal'), 2)
        else if (w.lvl === KS_RADAR) s._message(t('ksYouRadar', { n: RADAR_S }), 2.5)
        else s._message(t('ksYouStrike', { name: pm._name(w.tg) }), 2.5)
        play(() => audioEngine.playSpecial?.(w.lvl === KS_STRIKE ? 'siren' : 'bell'))
      } else if (w.lvl === KS_STRIKE && w.tg === me) {
        s._message(t('ksStrikeOnYou'), 2.5)
        play(() => audioEngine.playSpecial?.('siren'))
      }
    }
    this._seenNews = Math.max(this._seenNews, this.newsN)
    const live = new Set(this.news.map((w) => w.n))
    for (const n of this._newsAt.keys()) if (!live.has(n)) this._newsAt.delete(n)
  }

  // The news still showing in the kill feed (NEWS_S seconds each).
  feedNews() {
    if (this.d.pm.phase !== 'play') return []
    const now = performance.now()
    return this.news.filter((w) => now - (this._newsAt.get(w.n) ?? now) < NEWS_S * 1000)
  }

  newsText(w) {
    const pm = this.d.pm
    if (w.lvl === KS_HEAL) return t('ksNewsHeal', { name: pm._name(w.id) })
    if (w.lvl === KS_RADAR) return t('ksNewsRadar', { name: pm._name(w.id) })
    return t('ksNewsStrike', { name: pm._name(w.id), target: pm._name(w.tg) })
  }

  // Every screen: the warning rings, then the blasts.
  draw(dt) {
    const s = this.d.s
    const B = this.d.B
    const scene = s.bm?.scene
    if (!scene) return
    const live = this.d.pm.phase === 'play' ? this.strikes : []
    const ids = new Set(live.map((k) => k.n))
    for (const [n, fx] of this._fx) {
      if (ids.has(n)) continue
      // Gone: it went off (a new round clears them without a blast).
      this._fx.delete(n)
      scene.remove(fx.ring)
      fx.ring.geometry.dispose()
      fx.ring.material.dispose()
      if (this.d.pm.phase === 'play') this._boom(scene, fx.ring.position)
    }
    for (const k of live) {
      let fx = this._fx.get(k.n)
      if (!fx) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(STRIKE_R * B * 0.85, STRIKE_R * B, 40), new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }))
        ring.rotation.x = -Math.PI / 2
        ring.position.set(k.x * B, (k.y + 0.06) * B, k.z * B)
        scene.add(ring)
        fx = { ring, t: 0 }
        this._fx.set(k.n, fx)
      }
      fx.t += dt
      fx.ring.material.opacity = 0.45 + 0.35 * Math.abs(Math.sin(fx.t * 8))
    }
    for (const b of this._booms) {
      b.t += dt
      const a = Math.min(1, b.t / BOOM_S)
      b.mesh.scale.setScalar(0.3 + a)
      b.mesh.material.opacity = 0.85 * (1 - a)
    }
    for (const b of this._booms.filter((x) => x.t >= BOOM_S)) {
      scene.remove(b.mesh)
      b.mesh.geometry.dispose()
      b.mesh.material.dispose()
    }
    this._booms = this._booms.filter((x) => x.t < BOOM_S)
  }

  _boom(scene, at) {
    const B = this.d.B
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(STRIKE_R * B, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85, depthWrite: false }))
    mesh.position.copy(at)
    mesh.scale.setScalar(0.3)
    scene.add(mesh)
    this._booms.push({ mesh, t: 0 })
    play(() => audioEngine.playExplosion?.())
  }

  _clearFx() {
    const scene = this.d.s.bm?.scene
    for (const fx of this._fx.values()) {
      scene?.remove(fx.ring)
      fx.ring.geometry.dispose()
      fx.ring.material.dispose()
    }
    this._fx.clear()
    for (const b of this._booms) {
      scene?.remove(b.mesh)
      b.mesh.geometry.dispose()
      b.mesh.material.dispose()
    }
    this._booms = []
  }

  snap(out) {
    const st = {}
    for (const [id, n] of Object.entries(this.n)) if (n > 0) st[out(id)] = n
    const rd = {}
    for (const [id, left] of this.radar) rd[out(id)] = Math.round(left * 10) / 10
    const r = (v) => Math.round(v * 10) / 10
    return {
      st,
      rd,
      sn: this.strikeN,
      sk: this.strikes.map((k) => `${k.n},${r(k.x)},${r(k.y)},${r(k.z)},${out(k.by)},${r(k.left)}`).join(';'),
      wn: this.newsN,
      ws: this.news.map((w) => `${w.n},${out(w.id)},${w.lvl},${w.tg ? out(w.tg) : ''}`).join(';'),
    }
  }

  // ok: is this a fighter's id?
  apply(d, ok) {
    if (!d || typeof d !== 'object') return
    const num = (v) => Number.isFinite(Number(v)) ? Number(v) : null
    if (d.st && typeof d.st === 'object') this.n = Object.fromEntries(Object.entries(d.st).filter(([id, n]) => ok(id) && Number.isFinite(n)))
    if (d.rd && typeof d.rd === 'object') this.radar = new Map(Object.entries(d.rd).filter(([id, n]) => ok(id) && Number.isFinite(n) && n > 0))
    if (Number.isFinite(d.sn)) this.strikeN = d.sn
    if (typeof d.sk === 'string') {
      this.strikes = d.sk.split(';').map((s) => s.split(',')).filter((p) => p.length === 6 && ok(p[4]) && p.every((v, i) => i === 4 || num(v) !== null)).map(([n, x, y, z, by, left]) => ({ n: +n, x: +x, y: +y, z: +z, by, left: +left }))
    }
    if (Number.isFinite(d.wn)) this.newsN = d.wn
    if (typeof d.ws === 'string') {
      this.news = d.ws.split(';').map((s) => s.split(',')).filter((p) => p.length === 4 && ok(p[1]) && [KS_HEAL, KS_RADAR, KS_STRIKE].includes(+p[2]) && (!p[3] || ok(p[3]))).map(([n, id, lvl, tg]) => ({ n: +n, id, lvl: +lvl, tg })).slice(-NEWS_MAX)
    }
  }

  dispose() {
    this._clearFx()
  }
}
