// Souvenir Shelf at camp (2026-12-07, the seventeenth idea list #3).
// Owned by BuildCamp (`camp.souvenirs`), only in Play. Each player's own;
// nothing goes online. Never a light.
//
// - A little wooden shelf with three boards, squeezed in on one free block
//   (the camp is full: openCampBlock with a smaller gap, like Hook a Duck).
// - Its boards show your newest SHELF_MAX souvenirs as little blocky 3D
//   things (Souvenirs.js); one for every passport stamp from World Map mode.
//   It looks again every CHECK_S, so a new stamp shows up next visit.
// - Use it: a pop-up (CampScreen.js) with every souvenir; tap one for the
//   country it's from and the day you got it.
import * as THREE from 'three'
import { t } from './i18n.js'
import { findCampSpot, makeLabel, spotCenter, openCampBlock } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { passport } from './Passport.js'
import { KINDS, souvenirOf, souvenirSvg, colorOf } from './Souvenirs.js'
import { openSouvenirBag, souvenirBag } from './SouvenirShop.js'
import { glueStill } from './GlueStill.js'

export const SHELF_MAX = 12 // 4 on each of 3 boards
const PER_BOARD = 4
const USE_R = 1.8
const CHECK_S = 2
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// One souvenir as a little 3D group (size: one grid unit in world units).
export function souvenirMesh(name, unit) {
  const sv = souvenirOf(name)
  const g = new THREE.Group()
  const mats = new Map()
  const mat = (c) => {
    const col = colorOf(sv, c)
    if (!mats.has(col)) mats.set(col, new THREE.MeshLambertMaterial({ color: col, transparent: c === 4, opacity: c === 4 ? 0.6 : 1 }))
    return mats.get(col)
  }
  KINDS[sv.kind].forEach(([x0, y0, x1, y1, c], i) => {
    // Thin parts (masts, handles) stay thin; the rest is as deep as wide-ish.
    const w = x1 - x0
    const d = Math.min(6, Math.max(1, w * 0.8)) * unit
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * unit, (y1 - y0) * unit, d), mat(c))
    // Stripes sit a hair in front so they don't flicker.
    m.position.set(((x0 + x1) / 2 - 5) * unit, ((y0 + y1) / 2) * unit, i * 0.0005)
    g.add(m)
  })
  g.userData.kind = sv.kind
  return g
}

export class CampSouvenirs {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.last = null
    this._items = null
    this._shown = ''
    this._t = 0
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
    const roomy = avoid.map((o) => (o.wide <= 2 ? { ...o, wide: 5 } : o))
    const closer = (w) => avoid.map((o) => (o.wide <= 3 ? { ...o, wide: w } : o))
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4)) || openCampBlock(this.camp, closer(3))
    // The camp is full: squeeze in a bit closer to the other stations.
    if (!this.spot) this.spot = openCampBlock(this.camp, closer(2), 3) || openCampBlock(this.camp, closer(2), 2.5) || openCampBlock(this.camp, closer(1), 2) || openCampBlock(this.camp, closer(1), 1.8) || openCampBlock(this.camp, closer(1), 1.6) || openCampBlock(this.camp, closer(1), 1.4)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a5a32 })
    const dark = new THREE.MeshLambertMaterial({ color: 0x5e3b1e })
    // Two sides, a back, three boards; a sign on top.
    for (const x of [-0.44, 0.44]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.06 * B, 1.2 * B, 0.36 * B), dark)
      side.position.set(x * B, 0.6 * B, 0)
      g.add(side)
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.88 * B, 1.2 * B, 0.03 * B), dark)
    back.position.set(0, 0.6 * B, -0.165 * B)
    g.add(back)
    this._boards = []
    for (let i = 0; i < 3; i++) {
      const y = (0.08 + i * 0.4) * B
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.84 * B, 0.04 * B, 0.34 * B), wood)
      board.position.set(0, y, 0)
      g.add(board)
      this._boards.push(y + 0.02 * B)
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.94 * B, 0.05 * B, 0.38 * B), wood)
    top.position.set(0, 1.22 * B, 0)
    g.add(top)
    const sign = makeLabel(t('svSign'), 384, 44, '#ffe3a8')
    sign.scale.set(1.1 * B, 0.25 * B, 1)
    sign.position.set(0, 1.5 * B, 0)
    g.add(sign)
    this._items = new THREE.Group()
    g.add(this._items)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    glueStill(this, g)
    this._fill()
  }

  // Put the newest souvenirs on the boards (only when the list changed).
  _fill() {
    if (!this._items) return
    const list = passport.list().slice(0, SHELF_MAX)
    const key = list.map((x) => x[0]).join('|')
    if (key === this._shown) return
    this._shown = key
    this._clearItems()
    const B = this.B
    const unit = 0.03 * B
    list.forEach(([name], i) => {
      const m = souvenirMesh(name, unit)
      const row = 2 - Math.floor(i / PER_BOARD) // newest on the top board
      const col = i % PER_BOARD
      m.position.set((-0.3 + col * 0.2) * B, this._boards[row], 0.02 * B)
      m.userData.country = name
      this._items.add(m)
    })
  }

  _clearItems() {
    for (const m of [...this._items.children]) {
      m.removeFromParent()
      m.traverse((o) => {
        if (!o.isMesh) return
        o.geometry.dispose()
        o.material.dispose()
      })
    }
  }

  get count() {
    return this._items ? this._items.children.length : 0
  }

  update(dt) {
    if (!this.group) return
    this._t += dt
    if (this._t < CHECK_S) return
    this._t = 0
    this._fill()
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
    if (d > USE_R || p.y > 3) return false
    if (d < 0.8) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  prompt() {
    return t('svPrompt', { n: passport.count })
  }

  // The Use key (BuildCamp.use). -> true if it was the shelf.
  use() {
    if (!this.near()) return false
    this.last = openSouvenirShelf(this.s)
    return true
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
    this.spot = null
    this._items = null
    this._shown = ''
  }
}

// The pop-up: every souvenir; tap one for where it's from.
export function openSouvenirShelf(s) {
  const list = passport.list()
  const S = { list, pick: null }
  let info = null
  let grid = null
  S.show = (i) => {
    const it = list[i]
    if (!it || !info) return
    S.pick = it[0]
    info.textContent = t('svFrom', { country: it[0], date: it[1], thing: t(`svKind_${souvenirOf(it[0]).kind}`) })
    for (const b of grid.querySelectorAll('button')) b.classList.toggle('sel', Number(b.dataset.i) === i)
  }
  S.state = openScreen(s, {
    title: t('svTitle'),
    build(body) {
      info = document.createElement('p')
      info.className = 'camp-screen-note sv-info'
      // The Souvenir Bag (SouvenirShop.js): ones bought in town shops, to set down.
      const bag = document.createElement('button')
      bag.type = 'button'
      bag.className = 'camp-screen-btn'
      bag.textContent = t('ssBagBtn', { n: souvenirBag.countries })
      bag.addEventListener('click', () => { S.bag = openSouvenirBag(s) })
      if (!list.length) {
        info.textContent = t('svEmpty')
        body.append(info, bag)
        return
      }
      grid = document.createElement('div')
      grid.className = 'sv-grid'
      grid.innerHTML = list.map(([name], i) => `<button type="button" data-i="${i}" aria-label="${esc(name)}" title="${esc(name)}">${souvenirSvg(name)}</button>`).join('')
      grid.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-i]')
        if (b) S.show(Number(b.dataset.i))
      })
      info.textContent = t('svHelp', { n: list.length })
      body.append(grid, info, bag)
    },
  })
  return S
}

// For tests driving the built game (`camp.souvenirs.lib`).
CampSouvenirs.prototype.lib = { passport, SHELF_MAX, souvenirOf, KINDS }
