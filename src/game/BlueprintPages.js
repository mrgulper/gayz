// Blueprint Pages (2026-12-07, Gaymi's fifteenth idea list #6: "torn pages
// hidden around the world; all pages of a set = a rare realistic gun
// skin"). Owned by BuildSurvival (`s.pages`).
//
// Three sets (SETS), PAGES each. Now and then (PAGE_FIRST_S, then every
// PAGE_EVERY_S) a torn blueprint page blows in NEAR..FAR blocks away -
// tucked under a roof or a tree when there's one, lying flat, no beam.
// A pill says roughly how far it is (rounded to 5 blocks) so you can
// hunt it down on a phone too. Walk over it to pick it up. Loot chests
// hold one now and then too (CHEST_PAGE_CHANCE, Player 1's only).
// Pages always fill the first set you haven't finished, a missing page at
// random. A full set unlocks its gun skin (GunSkins.js `blueprint`) for
// good: game.shopCosmetics like a bought one (so Cloud Save keeps it),
// picked in Shop > Gun Skins or Inventory > Cosmetics. Never sold.
// Page progress is this device's (`gayz-blueprints-v1`, untrusted).
// Only in normal games (not party modes, Tower Defense, Escape Rooms or
// training). Each player's own. Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { saveShopProgress } from './ProgressStore.js'
import { ownsShopCosmetic } from './Cosmetics.js'
import { gunSkinName } from './GunSkins.js'
import { showPill, hidePill } from './PlayPills.js'

export const SETS = [
  { id: 'walnut', skin: 'walnutGun' },
  { id: 'damascus', skin: 'damascusGun' },
  { id: 'carbon', skin: 'carbonGun' },
]
export const PAGES = 5
export const PAGE_FIRST_S = 60
export const PAGE_EVERY_S = 150
export const PAGE_LIFE_S = 240
export const CHEST_PAGE_CHANCE = 0.04
const NEAR = 12
const FAR = 28
const PICK_R = 1.3
const HINT_STEP = 5
const KEY = 'gayz-blueprints-v1'
const FULL = (1 << PAGES) - 1

// { walnut: bitmask, ... } - cleaned (it's untrusted).
export function loadPages() {
  let raw
  try { raw = JSON.parse(localStorage.getItem(KEY) || 'null') } catch { raw = null }
  const out = {}
  for (const set of SETS) {
    const n = Number(raw?.[set.id])
    out[set.id] = Number.isInteger(n) && n > 0 ? n & FULL : 0
  }
  return out
}

function savePages(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* storage full or off */ }
}

const bits = (n) => { let c = 0; for (let i = 0; i < PAGES; i++) if (n & (1 << i)) c++; return c }

export const setOfSkin = (skin) => SETS.find((s) => s.skin === skin) || null

// How many pages of a set I have (a set whose skin I already own counts full).
export function pagesOf(setId, p = loadPages()) {
  const set = SETS.find((s) => s.id === setId)
  if (!set) return 0
  return ownsShopCosmetic(set.skin) ? PAGES : bits(p[setId] || 0)
}

// The Shop / Gallery line for a blueprint skin: "Pages 2/5".
export function blueprintLine(skin) {
  const set = setOfSkin(skin)
  return set ? t('bpPagesLine', { n: pagesOf(set.id), max: PAGES }) : ''
}

// The first set still missing pages, or null when every skin is mine.
export function nextSet(p = loadPages()) {
  return SETS.find((s) => pagesOf(s.id, p) < PAGES) || null
}

// One page into the first unfinished set. -> { set, n, done } or null.
// rnd: for tests.
export function givePage(game, rnd = Math.random) {
  const p = loadPages()
  const set = nextSet(p)
  if (!set) return null
  const missing = []
  for (let i = 0; i < PAGES; i++) if (!(p[set.id] & (1 << i))) missing.push(i)
  p[set.id] |= 1 << missing[Math.floor(rnd() * missing.length)]
  savePages(p)
  const n = bits(p[set.id])
  const done = n >= PAGES
  if (done && game) {
    if (!game.shopCosmetics || typeof game.shopCosmetics !== 'object') game.shopCosmetics = {}
    game.shopCosmetics[set.skin] = 1
    saveShopProgress(game)
  }
  return { set, n, done }
}

// The page's picture: blueprint blue, a white grid, a gun outline, torn edge.
let pageTex = null
function pageTexture() {
  if (pageTex) return pageTex
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 80
  const g = c.getContext('2d')
  g.fillStyle = '#1d4f8f'
  g.beginPath()
  g.moveTo(0, 0)
  g.lineTo(64, 0)
  g.lineTo(64, 70)
  // Torn bottom edge.
  for (let x = 64; x >= 0; x -= 6) g.lineTo(x, 70 + ((x * 7) % 10))
  g.closePath()
  g.fill()
  g.strokeStyle = 'rgba(220, 235, 255, 0.35)'
  g.lineWidth = 1
  for (let i = 8; i < 64; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 78); g.stroke() }
  for (let i = 8; i < 78; i += 8) { g.beginPath(); g.moveTo(0, i); g.lineTo(64, i); g.stroke() }
  g.strokeStyle = '#eaf4ff'
  g.lineWidth = 2
  g.strokeRect(10, 28, 40, 10)
  g.strokeRect(14, 38, 8, 14)
  g.strokeRect(50, 31, 8, 4)
  g.font = 'bold 9px sans-serif'
  g.fillStyle = '#eaf4ff'
  g.fillText('No.', 8, 16)
  pageTex = new THREE.CanvasTexture(c)
  pageTex.colorSpace = THREE.SRGBColorSpace
  return pageTex
}

export class BlueprintPages {
  constructor(survival) {
    this.s = survival
    this.page = null // { x, y, z, group, left, t }
    this.next = PAGE_FIRST_S
  }

  // { walnut: bitmask, ... } (cleaned).
  progress() {
    return loadPages()
  }

  get allowed() {
    const s = this.s
    return s.active && !s.party && !s.td && !s.escape && !s.training && !s.goldFog && !s.dead && !s.spectating
  }

  update(dt) {
    if (!this.allowed) {
      if (this._hint) this._pill('')
      return
    }
    if (this.page) {
      this._tick(dt)
      return
    }
    this.next -= dt
    if (this.next > 0) return
    this.next = PAGE_EVERY_S
    if (nextSet()) this.place()
  }

  // A page in a loot chest (BuildSurvival._rollChestItems). -> its line or ''.
  fromChest(rnd = Math.random) {
    if (!this.allowed || rnd() >= CHEST_PAGE_CHANCE) return ''
    const got = this._got()
    return got ? t('bpChestItem', { n: got.n, max: PAGES }) : ''
  }

  // Put a page down near me. -> true if it found a spot.
  place() {
    const s = this.s
    const bm = s.bm
    const me = s.bodyPos()
    let fallback = null
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2
      const d = NEAR + Math.random() * (FAR - NEAR)
      const x = Math.floor(me.x + Math.cos(a) * d)
      const z = Math.floor(me.z + Math.sin(a) * d)
      if (s.camp?.inside?.(x + 0.5, z + 0.5, 1)) continue
      const y = s._groundUnder(x + 0.5, me.y + 20, z + 0.5)
      if (!Number.isFinite(y) || Math.abs(y - me.y) > 12) continue
      const under = bm.getBlockAt(x, Math.floor(y) - 1, z)
      if (!under || under === 'water' || under === 'lava') continue
      if (bm.getBlockAt(x, Math.floor(y), z)) continue
      // Hidden: something over it (a roof, a tree) is best.
      let roofed = false
      for (let h = 2; h <= 7 && !roofed; h++) if (bm.getBlockAt(x, Math.floor(y) + h, z)) roofed = true
      const spot = { x: x + 0.5, y, z: z + 0.5 }
      if (roofed) return this._put(spot)
      if (!fallback) fallback = spot
    }
    return fallback ? this._put(fallback) : false
  }

  _put(spot) {
    const B = this.s.B
    const g = new THREE.Group()
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.55 * B, 0.7 * B), new THREE.MeshLambertMaterial({ map: pageTexture(), side: THREE.DoubleSide, transparent: true, alphaTest: 0.3 }))
    sheet.rotation.x = -Math.PI / 2 + 0.08
    sheet.position.y = 0.04 * B
    g.add(sheet)
    // A faint glint now and then, so a sharp eye spots it.
    const glint = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0, depthWrite: false }))
    glint.scale.setScalar(0.35 * B)
    glint.position.y = 0.3 * B
    g.add(glint)
    g.rotation.y = Math.random() * Math.PI * 2
    g.position.set(spot.x * B, spot.y * B, spot.z * B)
    this.s.bm.scene.add(g)
    this.page = { ...spot, group: g, sheet, glint, left: PAGE_LIFE_S, t: 0 }
    this.s._message(t('bpBlownIn'), 4)
    try { audioEngine.playSpecial?.('crumble') } catch { /* no audio */ }
    return true
  }

  _tick(dt) {
    const s = this.s
    const p = this.page
    const B = s.B
    p.left -= dt
    p.t += dt
    // A little flutter, and the glint every 2.5 s.
    p.sheet.position.y = (0.04 + Math.max(0, Math.sin(p.t * 3)) * 0.05) * B
    p.sheet.rotation.z = Math.sin(p.t * 2.2) * 0.12
    const ph = p.t % 2.5
    p.glint.material.opacity = ph < 0.35 ? Math.sin((ph / 0.35) * Math.PI) * 0.9 : 0
    const me = s.bodyPos()
    const d = Math.hypot(me.x - p.x, me.z - p.z)
    if (d < PICK_R && Math.abs(me.y - p.y) < 2) {
      this._remove()
      this._got()
      return
    }
    this._pill(t('bpPill', { d: Math.max(HINT_STEP, Math.round(d / HINT_STEP) * HINT_STEP) }))
    if (p.left <= 0) {
      s._message(t('bpBlewAway'), 3)
      this._remove()
    }
  }

  // A page is mine: fill the set, maybe unlock its skin.
  _got() {
    const s = this.s
    const got = givePage(s.bm.game)
    if (!got) return null
    const name = gunSkinName(got.set.skin)
    if (got.done) {
      s._message(t('bpSetDone', { name }), 6)
      try { audioEngine.playSpecial?.('tune') } catch { /* no audio */ }
    } else {
      s._message(t('bpGotPage', { n: got.n, max: PAGES, name }), 4)
      try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
    }
    return got
  }

  _pill(text) {
    this._hint = !!text
    if (text) showPill('blueprint', text)
    else hidePill('blueprint')
  }

  _remove() {
    const p = this.page
    if (p) {
      p.group.removeFromParent()
      p.sheet.geometry.dispose()
      p.sheet.material.dispose()
      p.glint.material.dispose()
    }
    this.page = null
    if (this._hint) this._pill('')
  }

  clear() {
    this._remove()
    this.next = PAGE_FIRST_S
  }
}
