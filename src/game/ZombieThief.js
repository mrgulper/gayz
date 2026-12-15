// Zombie Thief (2026-12-14, twenty-first idea list #4 - docs/notes/
// map-and-world/idea-list-batches.md). Now and then, from wave FROM_WAVE,
// a fast zombie in a black bandit mask comes in (CHANCE a wave, a few
// seconds in). It doesn't bite: it runs up to you, grabs one loot item
// from your bag (hotbar or grid; never a gun, a block or a LOCKED slot -
// locking now protects things from thieves too) and runs away with it,
// the item floating over its head and a gold arrow at the screen edge
// pointing to it. Take it down to get the item back plus THIEF_COINS; if
// it gets ESCAPE_DIST away or ESCAPE_S passes, it's gone with the item.
// Nothing to grab: it pats your pockets and runs off empty-handed.
// Owned by BuildSurvival (`s.thief`). Alone or as a server's host, zombie
// modes only (same rule as NemesisZombie.allowed). The item is only in
// this run's bag, so nothing saved is touched. Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { TAG_W, TAG_H } from './ZombieNames.js'
import { itemIconCanvas, itemName } from './PlayInventory.js'

export const FROM_WAVE = 2
export const CHANCE = 0.35 // a wave
export const DELAY_S = [4, 14] // after the wave starts
export const HEALTH = 0.7 // times a plain zombie's
export const RUN_SPEED = 1.3 // times a plain zombie's walk, coming in
export const FLEE_SPEED = 1.15 // running away
export const GRAB_R = 1.3
export const ESCAPE_DIST = 48
export const ESCAPE_S = 30
export const THIEF_COINS = 40

// Its black bandit mask, in the zombie body's own units (32 tall, facing
// +z; head 22..30, the face at z 4.6). Shared, never disposed.
let maskGeo = null
let maskMat = null
export function dressThief(zb) {
  const body = zb.body
  if (!body) return null
  if (!maskGeo) {
    maskGeo = new THREE.BoxGeometry(8.6, 2.4, 0.4)
    maskMat = new THREE.MeshLambertMaterial({ color: 0x111111 })
  }
  const m = new THREE.Mesh(maskGeo, maskMat)
  m.userData.shared = true
  m.name = 'thiefMask'
  m.position.set(0, 26.6, 4.5)
  body.add(m)
  return m
}

// Its own gold name tag.
function thiefTag() {
  const c = document.createElement('canvas')
  c.width = TAG_W
  c.height = TAG_H
  const g = c.getContext('2d')
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = 'rgba(40, 30, 0, 0.72)'
  g.beginPath()
  g.roundRect(4, 2, TAG_W - 8, TAG_H - 4, 16)
  g.fill()
  g.lineWidth = 5
  g.strokeStyle = 'rgba(0, 0, 0, 0.8)'
  g.font = 'bold 34px sans-serif'
  g.fillStyle = '#ffd23f'
  const text = t('thiefTag')
  g.strokeText(text, TAG_W / 2, TAG_H / 2, TAG_W - 16)
  g.fillText(text, TAG_W / 2, TAG_H / 2, TAG_W - 16)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false })
}

export class ZombieThief {
  constructor(s) {
    this.s = s
    this.clear()
  }

  get allowed() {
    const s = this.s
    return s.active && !s.party && !s.td && !s.escape && !s.ring && !s.cfg?.noZombies && (!s.net || s.net.isHost)
  }

  // A new run.
  clear() {
    this._drop()
    this.zombie = null
    this.item = null
    this.left = 0
    this.due = -1
    this._wave = 0
    if (this._arrow) this._arrow.style.display = 'none'
  }

  _drop() {
    if (this._sprite) {
      this._sprite.parent?.remove(this._sprite)
      this._sprite.material.map?.dispose()
      this._sprite.material.dispose()
    }
    this._sprite = null
    this._tagMat?.map?.dispose()
    this._tagMat?.dispose()
    this._tagMat = null
  }

  // dt: seconds since the last frame.
  update(dt = 0) {
    const s = this.s
    this._pointAt()
    if (!this.allowed) return
    // A new wave: maybe a thief, a few seconds in.
    if ((s.wave || 0) !== this._wave) {
      this._wave = s.wave || 0
      if (!this.zombie && this._wave >= FROM_WAVE && Math.random() < CHANCE) {
        this.due = DELAY_S[0] + Math.random() * (DELAY_S[1] - DELAY_S[0])
      }
    }
    if (this.due >= 0 && !s.dead) {
      this.due -= dt
      if (this.due < 0) this.spawn()
    }
    const zb = this.zombie
    if (!zb) return
    // Gone some other way (fell out of the world...): it got away.
    if (!s.zombies.includes(zb)) {
      if (this.item) s._message(t('thiefEscaped', { item: itemName(this.item) }), 4)
      this.zombie = null
      this.item = null
      this._drop()
      return
    }
    const p = s.bm?.tryMode?.pos
    if (!p) return
    const d = Math.hypot(p.x - zb.x, p.z - zb.z)
    if (!zb.flee) {
      if (!s.dead && d < GRAB_R && Math.abs(p.y - zb.y) < 1.5) this.steal()
      return
    }
    this.left -= dt
    if (this.left <= 0 || d > ESCAPE_DIST) this.escape()
  }

  // Brings one in at a spawn spot away from the camp (tests call this).
  spawn() {
    const s = this.s
    this.due = -1
    const spots = s._spawnSpots?.() || []
    const open = s.camp ? spots.filter(([x, , z]) => !s.camp.inside(x + 0.5, z + 0.5, 1)) : spots
    if (!open.length) return null
    const [x, y, z] = open[Math.floor(Math.random() * open.length)]
    return this.spawnAt(x + 0.5, y, z + 0.5)
  }

  spawnAt(x, y, z) {
    const s = this.s
    const zb = s._makeZombie(++s._zid, x, y, z, s._nemesisBaseHealth() * HEALTH, false, null)
    zb.extra = true
    zb.thief = true
    this._tagMat = thiefTag()
    if (zb.tag) zb.tag.material = this._tagMat
    dressThief(zb)
    this.zombie = zb
    this.item = null
    s._message(t('thiefComing'), 3.5)
    return zb
  }

  // Which bag slot it grabs: a random loot item, never a gun, a block or a locked slot.
  pick() {
    const inv = this.s.inv
    if (!inv) return null
    const out = []
    for (const list of [inv.hotbar, inv.grid]) {
      list.forEach((it, i) => { if (it && it.kind === 'item' && !it.lk && it.n > 0) out.push([list, i]) })
    }
    return out.length ? out[Math.floor(Math.random() * out.length)] : null
  }

  steal() {
    const s = this.s
    const zb = this.zombie
    if (!zb || zb.flee) return false
    zb.flee = true
    this.left = ESCAPE_S
    const got = this.pick()
    if (!got) {
      s._message(t('thiefNothing'), 3)
      return false
    }
    const [list, i] = got
    const id = list[i].id
    s.inv._take(list, i, 1)
    this.item = id
    // The item floats over its head.
    const tex = new THREE.CanvasTexture(itemIconCanvas(id))
    tex.magFilter = THREE.NearestFilter
    tex.colorSpace = THREE.SRGBColorSpace
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
    const B = s.B || 1
    sp.scale.set(0.7 * B, 0.7 * B, 1)
    sp.position.set(0, 2.75 * B, 0)
    zb.group.add(sp)
    this._sprite = sp
    s._message(t('thiefStole', { item: itemName(id) }), 4)
    return true
  }

  // It got away (with the item, if it has one).
  escape() {
    const s = this.s
    const zb = this.zombie
    if (!zb) return
    if (this.item) s._message(t('thiefEscaped', { item: itemName(this.item) }), 4)
    this.item = null
    this.zombie = null
    this._drop()
    zb.lost = true
    zb.health = 0
  }

  // Taken down: the item back, plus coins.
  onKilled(z) {
    if (!z?.thief || z !== this.zombie) return
    const s = this.s
    const id = this.item
    this.zombie = null
    this.item = null
    this._drop()
    if (!id) {
      s._message(t('thiefCaught'), 3)
      return
    }
    const left = s.inv?.add({ kind: 'item', id, n: 1 }) ?? 1
    if (left > 0) s._drops?.spawnItem(id, z.x, z.y + 1, z.z)
    s._earn(THIEF_COINS, 'kills')
    s._message(t('thiefBack', { item: itemName(id), n: Math.round(THIEF_COINS * (s.cfg?.coinMult ?? 1)) }), 4)
  }

  // The gold arrow at the screen edge, while it has your item and is off-screen.
  _pointAt() {
    const s = this.s
    const zb = this.zombie
    const hud = s._hud
    const cam = s.bm?.camera
    let show = false
    if (zb && this.item && hud && cam && !s.dead && s.zombies.includes(zb)) {
      const B = s.B
      const v = (this._v ||= new THREE.Vector3()).set(zb.x * B, (zb.y + 1.4) * B, zb.z * B).project(cam)
      const behind = v.z > 1
      let dx = behind ? -v.x : v.x
      let dy = behind ? -v.y : v.y
      if (behind || Math.abs(dx) > 0.95 || Math.abs(dy) > 0.95) {
        if (!dx && !dy) dy = -1
        const k = Math.max(Math.abs(dx) / 0.86, Math.abs(dy) / 0.8)
        dx /= k
        dy /= k
        const W = hud.clientWidth || window.innerWidth
        const H = hud.clientHeight || window.innerHeight
        const a = this._ensureArrow(hud)
        const deg = (Math.atan2(-dy, dx) * 180) / Math.PI
        a.style.transform = `translate(${Math.round(((dx + 1) / 2) * W)}px, ${Math.round(((1 - dy) / 2) * H)}px) translate(-50%, -50%)`
        a.firstChild.style.transform = `rotate(${Math.round(deg)}deg)`
        show = true
      }
    }
    if (this._arrow) this._arrow.style.display = show ? '' : 'none'
  }

  _ensureArrow(hud) {
    if (this._arrow && this._arrow.parentNode === hud) return this._arrow
    const a = document.createElement('div')
    a.id = 'thief-arrow'
    a.innerHTML = '<span class="thief-arrow-head">&#10148;</span><span class="thief-arrow-bag">&#128176;</span>'
    hud.appendChild(a)
    this._arrow = a
    return a
  }
}
