// The Gold Fog, Chapter 4 (2026-12-24): Old Sparkle, Tess's golden gun, for
// Chapters 4 and 5 only (the owner's pick). A real gun in your hotbar
// (PlayWeapons `sparkle`), but no other list has it: not the weapon picker,
// the Inventory page, lobbies or random guns (STORY_GUNS).
//   - Loot charges it (the owner's pick): every coin pile and gem you pick
//     up is more shots. That's its spare ammo.
//   - It grows: the barrel (Mission 2), the scope (Mission 4: see which
//     zombies carry the best loot), then the battery (Mission 6) and the
//     crown (Mission 8), both in SparkleParts.js.
// Owned by a CityPart (`line.sparkle`). Numbers are guesses.
import * as THREE from 'three'
import { PLAY_WEAPONS } from './PlayWeapons.js'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { Battery, CROWN_COINS } from './SparkleParts.js'

export const SPARKLE = 'sparkle'
// Its picture in the hotbar and the bag (the other guns' are files).
const PIC = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".4" stop-color="#ffcf3a"/><stop offset="1" stop-color="#a86a0c"/></linearGradient><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8b929c"/><stop offset="1" stop-color="#3c4048"/></linearGradient></defs><path d="M148 72 176 66 214 112Q206 128 188 126L160 88Z" fill="#7a4522"/><path d="M128 84Q132 108 152 104L158 86" fill="none" stroke="#565b64" stroke-width="6"/><rect x="112" y="42" width="70" height="44" rx="9" fill="url(#s)"/><rect x="122" y="38" width="38" height="52" rx="10" fill="#6b717b"/><path d="M128 40v48M140 40v48M152 40v48" stroke="#3c4048" stroke-width="4"/><rect x="14" y="40" width="104" height="26" rx="5" fill="url(#g)"/><rect x="10" y="36" width="14" height="34" rx="5" fill="url(#g)"/><rect x="66" y="36" width="10" height="34" rx="4" fill="url(#g)"/><rect x="30" y="70" width="82" height="8" rx="4" fill="#565b64"/></svg>'
export const STORY_GUN_PICS = { [SPARKLE]: `data:image/svg+xml;base64,${btoa(PIC)}` }
export const SPARKLE_MAX = 60 // spare shots it can hold
export const SPARKLE_START = 12
export const COIN_SHOTS = 1
export const GEM_SHOTS = 3
export const SCOPE = 2.5 // how many times closer
const MARKS = 12
const MARK_FAR = 90
// With the scope on it, some zombies carry something (the same ones on
// every screen: it goes by their number).
export const prizeOf = (zb) => (!zb.gfStory || zb.gfBoss || zb.gfMini || !(zb.id > 0) ? null : zb.id % 7 === 3 ? 'gem' : zb.id % 7 === 1 || zb.id % 7 === 5 ? 'coins' : null)

export class OldSparkle {
  constructor(fog) {
    this.F = fog
    this.on = false
    this._told = false
    this.id = SPARKLE
    this.scope = false
    this.battery = null
    this.crown = false
    this._marks = []
  }

  // Yours from now on. show: into your hands.
  give(show = false) {
    this.on = true
    this._keep()
    if (!show) return
    const { inv, dead } = this.F.s
    const i = inv ? inv.hotbar.findIndex((it) => it?.kind === 'gun' && it.id === SPARKLE) : -1
    if (i >= 0 && !dead) inv.select(i)
    try { audioEngine.playSpecial?.('diamondZombie') } catch { /* no audio */ }
  }

  // Still there each frame (a new try starts with your usual things).
  _keep() {
    const s = this.F.s
    if (!s.active || s._picking || !s.inv) return
    const held = (it) => it?.kind === 'gun' && it.id === SPARKLE
    if (!s.inv.hotbar.some(held) && !s.inv.grid.some(held)) {
      s._ammoByWeapon[SPARKLE] = { mag: PLAY_WEAPONS[SPARKLE].mag, reserve: SPARKLE_START }
      // (A full hotbar: the last slot's thing makes room, into the bag.)
      const bar = s.inv.hotbar
      if (!bar.includes(null) && !bar.includes(undefined)) {
        const free = s.inv.grid.findIndex((it) => !it)
        if (free >= 0) {
          s.inv.grid[free] = bar[bar.length - 1]
          bar[bar.length - 1] = null
        }
      }
      s.inv.add({ kind: 'gun', id: SPARKLE, n: 1 })
      s.inv.renderHotbar()
    }
    // Player 2 on the same computer has one as well.
    const c = s.couch
    if (c && !c.weapons.includes(SPARKLE)) {
      c.weapons.push(SPARKLE)
      c.p2.ammo[SPARKLE] = { mag: PLAY_WEAPONS[SPARKLE].mag, reserve: SPARKLE_START }
    }
  }

  // The scope's on it from now on.
  addScope() {
    this.scope = true
    PLAY_WEAPONS[SPARKLE].scope = SCOPE
    this._showParts()
  }

  // Hold the trigger: a bolt that jumps.
  addBattery() {
    this.battery ||= new Battery(this)
    this._showParts()
  }

  // Every zombie it beats bursts into coins.
  addCrown() {
    this.crown = true
    this._showParts()
  }

  _showParts(off = false) {
    const has = { 'sparkle-scope': !off && this.scope, 'sparkle-battery': !off && !!this.battery, 'sparkle-crown': !off && this.crown }
    const tm = this.F.s.bm.tryMode
    for (const m of [this.F.s.bm.game?.weapons?.viewmodels?.[SPARKLE], tm._gunId === SPARKLE ? tm._gun : null]) {
      m?.traverse?.((o) => { if (o.name in has) o.visible = has[o.name] })
    }
  }

  update(dt = 0) {
    if (this.on) this._keep()
    if (this.scope) this._glow()
    this.battery?.update(dt)
  }

  // Looking through it: a sign over every zombie with something on it.
  _glow() {
    const { F } = this
    const { s, B } = F
    const tm = s.bm.tryMode
    if (tm._gun !== this._held) {
      this._held = tm._gun
      this._showParts()
    }
    const on = !!tm._scoped && s.weaponId === SPARKLE
    if (!on && !this._lit) return
    this._lit = on
    if (on && !this._marks.length) this._makeMarks()
    const p = s.bodyPos()
    const list = on ? s.zombies.filter((zb) => zb.health > 0 && prizeOf(zb) && Math.hypot(zb.x - p.x, zb.z - p.z) < MARK_FAR) : []
    this._marks.forEach((m, i) => {
      const zb = list[i]
      m.visible = !!zb
      if (!zb) return
      m.position.set(zb.x * B, (zb.y + 2.75) * B, zb.z * B)
      m.rotation.y = performance.now() / 400
      const gem = prizeOf(zb) === 'gem'
      m.children[0].visible = gem
      m.children[1].visible = !gem
    })
  }

  _makeMarks() {
    const B = this.F.B
    const mat = (color) => new THREE.MeshBasicMaterial({ color, fog: false, depthTest: false, transparent: true })
    for (let i = 0; i < MARKS; i++) {
      const g = new THREE.Group()
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.34 * B), mat(0x35f0d8))
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * B, 0.28 * B, 0.09 * B, 16).rotateX(Math.PI / 2), mat(0xffc531))
      gem.renderOrder = coin.renderOrder = 20
      g.add(gem, coin)
      g.visible = false
      g.name = 'gf-scope-mark'
      this.F._group.add(g)
      this._marks.push(g)
    }
  }

  // One of those is down (host's game: everyone gets it).
  prize(zb, [x, y, z]) {
    if (this.crown && !zb.gfBoss && this._mine(zb)) {
      for (let i = 0; i < 3; i++) this.F.loot.spawn({ kind: 'coins', n: CROWN_COINS }, x + (i - 1) * 0.5, y + 0.4, z)
      this.F.s._fx?.confetti(x * this.F.B, y * this.F.B, z * this.F.B)
    }
    const what = this.scope && prizeOf(zb)
    if (what === 'gem') this.F.loot.spawn({ kind: 'gem', n: 1 }, x, y, z)
    else if (what) for (let i = 0; i < 2; i++) this.F.loot.spawn({ kind: 'coins', n: 7 }, x, y + i * 0.3, z)
  }

  // Was it Old Sparkle that got it?
  _mine(zb) {
    const s = this.F.s
    if (zb.lastBy) return s.net?.players.get(zb.lastBy)?.weapon === SPARKLE
    const c = s.couch
    return s.weaponId === SPARKLE || (!!c?.active && c.weapons[c.p2.weaponIdx] === SPARKLE)
  }

  // I picked something up (ZombieLoot.collect).
  loot(it) {
    if (!this.on) return
    const n = it.kind === 'gem' ? GEM_SHOTS : it.kind === 'coins' ? COIN_SHOTS : 0
    if (!n) return
    const s = this.F.s
    const up = (a) => { a.reserve = Math.min(Math.max(SPARKLE_MAX, a.reserve), a.reserve + n) }
    if (s.weaponId === SPARKLE) up(s)
    else up((s._ammoByWeapon[SPARKLE] ||= { mag: PLAY_WEAPONS[SPARKLE].mag, reserve: SPARKLE_START }))
    const p2 = s.couch?.p2.ammo[SPARKLE]
    if (p2) up(p2)
    if (this._told) return
    this._told = true
    s._message?.(t('gfSparkleCharged'), 4)
  }

  dispose() {
    this.on = false
    this.battery?.dispose()
    this._showParts(true)
    this.battery = null
    this.crown = false
    this.scope = false
    delete PLAY_WEAPONS[SPARKLE].scope
    for (const m of this._marks) this.F._dropMesh(m)
    this._marks = []
    const c = this.F.s.couch
    const i = c ? c.weapons.indexOf(SPARKLE) : -1
    if (i < 0) return
    c.weapons.splice(i, 1)
    if (c.p2.weaponIdx >= c.weapons.length) c.p2.weaponIdx = 0
  }
}
