// Souvenir shops (2026-12-11, Real World plan batch 5: "shopkeepers selling
// local souvenirs: a collection (reuse Souvenirs.js / Souvenir Shelf) and
// something you can place as a decoration"). "Just do them in order", so
// every choice is mine; every number is a guess.
//
// - World Map mode only. In a town or city (the Townsfolk town plan) a
//   shopkeeper sets up a little market stall near you: a table under an
//   awning in the country's flag colours, the country's souvenir on it
//   (Souvenirs.js, the same one as on the Souvenir Shelf), the shopkeeper
//   in local clothes (Townsfolk.js dress) behind it. One stall at a time;
//   it packs up once you're GONE_AT away or out of town.
// - Walk up and press Use: the shop. Buy that country's souvenir for
//   COST coins (as many as you like, up to MAX_EACH of each country).
// - Your collection ("Souvenir Bag"): every country you've bought one
//   from, with how many. Kept on this device (KEY, untrusted when read,
//   written only when you buy). Opens from the shop and from the Souvenir
//   Shelf at camp.
// - Set it down: pick one in the bag and it sits on the free block in front
//   of you as decoration (up to MAX_PLACED). Kept with the saved run
//   (BuildSurvival.saveRun `souvenirs`, untrusted when read). Walk up to
//   one and press Use to put it back in the bag. Placing never uses one up:
//   it's just out of the bag while it stands somewhere.
// Each player's own; nothing goes online; meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { countryIn } from './CountryNames.js'
import { audioEngine } from './Audio.js'
import { openScreen } from './CampScreen.js'
import { showPill, hidePill } from './PlayPills.js'
import { makePerson, disposePerson, boxIn, disposeGroup } from './NpcPeople.js'
import { outfitFor, dress } from './Townsfolk.js'
import { souvenirOf, souvenirSvg } from './Souvenirs.js'
import { souvenirMesh } from './CampSouvenirs.js'
import { setDownSpot } from './SnowGlobe.js'

export const KEY = 'gayz-souvenirs-bought-v1'
export const COST = 25
export const MAX_EACH = 9
export const MAX_PLACED = 24
export const SHOP_R = 2.8 // how close to stand to the stall to shop (blocks)
export const PICK_R = 2.3 // ...and to a placed souvenir to pick it up (you set it 1.5 ahead)
export const NEAR = 7 // a new stall sets up this far from you...
export const FAR = 18 // ...up to this far
export const GONE_AT = 70
const FIRST_S = 3
const CHECK_S = 1.5
const MAX_COUNTRIES = 400
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const okName = (n) => typeof n === 'string' && n.length > 0 && n.length <= 60

// ------------------------------------------------------------ the bag

class SouvenirBag {
  constructor() {
    this._all = null // { country: { d: 'YYYY-MM-DD', n } }
  }

  get all() {
    if (!this._all) {
      this._all = {}
      try {
        const raw = JSON.parse(localStorage.getItem(KEY) || 'null')
        if (raw && typeof raw.s === 'object' && raw.s) {
          for (const [name, v] of Object.entries(raw.s)) {
            if (Object.keys(this._all).length >= MAX_COUNTRIES) break
            const n = Math.floor(Number(v?.n))
            if (okName(name) && typeof v?.d === 'string' && n >= 1) this._all[name] = { d: v.d.slice(0, 10), n: Math.min(MAX_EACH, n) }
          }
        }
      } catch {
        this._all = {}
      }
    }
    return this._all
  }

  _save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ v: 1, s: this.all }))
    } catch {
      // Storage full or blocked: it's still in the bag for this visit.
    }
  }

  // [[country, 'YYYY-MM-DD', n], ...], newest first.
  list() {
    return Object.entries(this.all).sort((a, b) => (a[1].d < b[1].d ? 1 : a[1].d > b[1].d ? -1 : a[0].localeCompare(b[0]))).map(([c, v]) => [c, v.d, v.n])
  }

  count(country) {
    return this.all[country]?.n || 0
  }

  get countries() {
    return Object.keys(this.all).length
  }

  canAdd(country) {
    return okName(country) && this.count(country) < MAX_EACH && (this.count(country) > 0 || this.countries < MAX_COUNTRIES)
  }

  add(country) {
    if (!this.canAdd(country)) return false
    const was = this.all[country]
    this.all[country] = { d: new Date().toISOString().slice(0, 10), n: (was?.n || 0) + 1 }
    this._save()
    return true
  }

  // For tests: forget everything (this device only).
  wipe() {
    this._all = {}
    try { localStorage.removeItem(KEY) } catch { /* fine */ }
  }
}

export const souvenirBag = new SouvenirBag()

// How many of this country's souvenirs are in the bag (not set down).
export function inBag(s, country) {
  const out = s?.souvenirDecor?.placed.filter((p) => p.country === country).length || 0
  return Math.max(0, souvenirBag.count(country) - out)
}

// ------------------------------------------------------------ the stall

function makeStall(B, country) {
  const g = new THREE.Group()
  const sv = souvenirOf(country)
  // A table (2 wide, 1 deep), four posts, a striped awning.
  boxIn(g, B, 2, 0.08, 0.9, 0x8a5a32, 0, 0.9, 0)
  boxIn(g, B, 1.9, 0.82, 0.06, 0x6a4024, 0, 0.45, 0.4)
  for (const x of [-0.95, 0.95]) for (const z of [-0.42, 0.42]) boxIn(g, B, 0.08, 2.1, 0.08, 0x5e3b1e, x, 1.05, z)
  for (let i = 0; i < 6; i++) boxIn(g, B, 2.2 / 6, 0.1, 1.2, new THREE.Color(sv.colors[i % 2 ? 1 : 0]).getHex(), -1.1 + (i + 0.5) * (2.2 / 6), 2.12, 0)
  // Three souvenirs on the table.
  for (const x of [-0.6, 0, 0.6]) {
    const m = souvenirMesh(country, 0.035 * B)
    m.position.set(x * B, 0.94 * B, 0.1 * B)
    g.add(m)
  }
  return g
}

class SouvenirShopkeeper {
  constructor() {
    this.stall = null // { x, y, z, h, country, group, person }
    this._wait = FIRST_S
    this._check = 0
    this._near = false
    this.last = null
  }

  // Each frame in World Map mode (BuildTryMode._worldTravel), after the
  // townspeople. me: the body's spot (blocks); town: the town plan you're
  // in (or null).
  update(s, me, country, dt, town) {
    if (!s?.active || s.dead || s.party) {
      this.clear()
      return
    }
    const st = this.stall
    if (st) {
      const d = Math.hypot(me.x - st.x, me.z - st.z)
      if (d > GONE_AT || st.country !== country || !town) {
        this.clear()
        return
      }
      // The shopkeeper looks at you.
      if (st.person.body) st.person.group.rotation.y = Math.atan2(me.x - st.px, me.z - st.pz)
      const near = this.near(me)
      if (near !== this._near) {
        this._near = near
        if (near) showPill('souvenirshop', t('ssPrompt', { country: countryIn(st.country) }))
        else hidePill('souvenirshop')
      }
      return
    }
    this._wait -= dt
    this._check -= dt
    if (!town || !country || this._wait > 0 || this._check > 0) return
    this._check = CHECK_S
    this._place(s, me, country, town)
  }

  // A flat open spot in town (3 x 2 blocks free) for the stall.
  _place(s, me, country, town) {
    for (let k = 0; k < 24; k++) {
      const a = Math.random() * Math.PI * 2
      const d = NEAR + Math.random() * (FAR - NEAR)
      const x = Math.floor(me.x + Math.cos(a) * d)
      const z = Math.floor(me.z + Math.sin(a) * d)
      if (x < town.x0 + 2 || x > town.x1 - 2 || z < town.z0 + 2 || z > town.z1 - 2) continue
      if (s.camp?.inside?.(x, z, 3)) continue
      const y = s._groundUnder?.(x + 0.5, me.y + 12, z + 0.5)
      if (!Number.isFinite(y) || Math.abs(y - me.y) > 6) continue
      if (!this._flat(s, x, Math.round(y), z)) continue
      return this.add(s, { x: x + 0.5, y: Math.round(y), z: z + 0.5 }, country, Math.atan2(me.x - x, me.z - z))
    }
    return null
  }

  // Ground at y under every block of a 3 x 3 square round (x, z), air for
  // 3 blocks above it, no water.
  _flat(s, x, y, z) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const under = s.bm.getBlockAt(x + dx, y - 1, z + dz)
        if (!s._solid(x + dx, y - 1, z + dz) || under === 'water' || under === 'lava') return false
        for (let k = 0; k < 3; k++) if (s._solid(x + dx, y + k, z + dz) || s.bm.getBlockAt(x + dx, y + k, z + dz) === 'water') return false
      }
    }
    return true
  }

  // The stall here, facing h (tests call it too).
  add(s, at, country, h = 0) {
    this.clear()
    const B = s.B
    const group = makeStall(B, country)
    group.position.set(at.x * B, at.y * B, at.z * B)
    group.rotation.y = h
    s.bm.scene.add(group)
    // The shopkeeper stands behind the table.
    const px = at.x - Math.sin(h) * 0.9
    const pz = at.z - Math.cos(h) * 0.9
    const outfit = outfitFor(country)
    const person = makePerson(s, { x: px, y: at.y, z: pz }, t('ssTag'), (body) => dress(body, outfit))
    person.group.rotation.y = h
    this.stall = { x: at.x, y: at.y, z: at.z, h, px, pz, country, group, person }
    return this.stall
  }

  near(me) {
    const st = this.stall
    if (!st || !me) return false
    return Math.hypot(me.x - st.x, me.z - st.z) < SHOP_R && Math.abs(me.y - st.y) < 3
  }

  // The Use key (BuildMode._tryUseFromCamera). -> true if it was the shop.
  use(s) {
    if (!s?.active || !this.stall || !this.near(s.bodyPos?.() || s.bm?.tryMode?.pos)) return false
    this.last = openSouvenirShop(s, this.stall.country)
    return true
  }

  clear() {
    if (this.stall) {
      disposeGroup(this.stall.group)
      disposePerson(this.stall.person)
    }
    this.stall = null
    this._near = false
    hidePill('souvenirshop')
  }

  // Leaving World Map mode.
  reset() {
    this.clear()
    this._wait = FIRST_S
    this._check = 0
  }
}

export const souvenirShop = new SouvenirShopkeeper()

// ------------------------------------------------------------ the pop-ups

// The shop: this country's souvenir, a Buy button, and your bag.
export function openSouvenirShop(s, country) {
  const S = { country }
  let note = null
  let buyBtn = null
  let bagBtn = null
  const thing = () => t(`svKind_${souvenirOf(country).kind}`)
  const refresh = () => {
    if (!buyBtn) return
    const n = souvenirBag.count(country)
    buyBtn.disabled = !s.active || s.coins < COST || !souvenirBag.canAdd(country)
    bagBtn.textContent = t('ssBagBtn', { n: souvenirBag.countries })
    note.textContent = n >= MAX_EACH ? t('ssMax', { n: MAX_EACH }) : s.coins < COST ? t('ssLow', { n: s.coins }) : t('ssHave', { n, coins: s.coins })
  }
  S.buy = () => {
    if (!s.active || s.coins < COST || !souvenirBag.add(country)) {
      refresh()
      return false
    }
    s.coins -= COST
    s._coinStat?.('campOut', 'souvenirs', COST)
    s._renderHud?.()
    sfx('coin')
    refresh()
    if (note) note.textContent = t('ssBought', { thing: thing(), country })
    return true
  }
  S.bag = () => {
    S.bagState = openSouvenirBag(s)
    return S.bagState
  }
  S.state = openScreen(s, {
    title: t('ssTitle', { country }),
    build(body) {
      const top = document.createElement('div')
      top.className = 'ss-top'
      top.innerHTML = `${souvenirSvg(country, 'sv-pic ss-big')}<p class="camp-screen-note">${esc(t('ssAbout', { thing: thing(), country }))}</p>`
      const row = document.createElement('div')
      row.className = 'globe-row'
      buyBtn = document.createElement('button')
      buyBtn.type = 'button'
      buyBtn.className = 'camp-screen-btn'
      buyBtn.textContent = t('ssBuy', { n: COST })
      buyBtn.addEventListener('click', () => S.buy())
      bagBtn = document.createElement('button')
      bagBtn.type = 'button'
      bagBtn.className = 'camp-screen-btn'
      bagBtn.addEventListener('click', () => S.bag())
      row.append(buyBtn, bagBtn)
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      body.append(top, row, note)
      refresh()
    },
  })
  return S
}

// The Souvenir Bag: every country you've bought one from; tap one, then
// Set it down.
export function openSouvenirBag(s) {
  const list = souvenirBag.list()
  const S = { list, pick: null }
  let info = null
  let grid = null
  let downBtn = null
  const canPlace = () => !!s?.active && !s.party && !!s.souvenirDecor
  S.show = (i) => {
    const it = list[i]
    if (!it || !info) return
    S.pick = it[0]
    const left = inBag(s, it[0])
    info.textContent = t('ssBagFrom', { thing: t(`svKind_${souvenirOf(it[0]).kind}`), country: it[0], n: left, total: it[2] })
    for (const b of grid.querySelectorAll('button')) b.classList.toggle('sel', Number(b.dataset.i) === i)
    downBtn.hidden = false
    downBtn.disabled = !canPlace() || left < 1
  }
  S.setDown = () => {
    if (!S.pick || !canPlace()) return null
    const at = s.souvenirDecor.setDown(S.pick)
    if (at) {
      S.close?.()
      return at
    }
    if (info) info.textContent = s.souvenirDecor.placed.length >= MAX_PLACED ? t('ssTooMany', { n: MAX_PLACED }) : inBag(s, S.pick) < 1 ? t('ssAllOut') : t('ssNoSpot')
    return null
  }
  S.state = openScreen(s, {
    title: t('ssBagTitle'),
    build(body, close) {
      S.close = close
      info = document.createElement('p')
      info.className = 'camp-screen-note sv-info'
      if (!list.length) {
        info.textContent = t('ssBagEmpty')
        body.append(info)
        return
      }
      grid = document.createElement('div')
      grid.className = 'sv-grid'
      grid.innerHTML = list.map(([name, , n], i) => `<button type="button" data-i="${i}" aria-label="${esc(name)}" title="${esc(name)}">${souvenirSvg(name)}${n > 1 ? `<span class="ss-n">×${n}</span>` : ''}</button>`).join('')
      grid.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-i]')
        if (b) S.show(Number(b.dataset.i))
      })
      downBtn = document.createElement('button')
      downBtn.type = 'button'
      downBtn.className = 'camp-screen-btn'
      downBtn.textContent = t('ssSetDown')
      downBtn.hidden = true
      downBtn.addEventListener('click', () => S.setDown())
      info.textContent = t('ssBagHelp', { n: list.length })
      body.append(grid, info, downBtn)
    },
  })
  return S
}

// ------------------------------------------------------------ set down

// A saved list, untrusted. -> [{ x, y, z, country }].
export function cleanPlaced(list) {
  if (!Array.isArray(list)) return []
  const out = []
  for (const v of list) {
    if (out.length >= MAX_PLACED) break
    if (!Array.isArray(v) || v.length !== 4 || !okName(v[3])) continue
    const [x, y, z] = v.slice(0, 3).map((n) => Math.floor(Number(n)))
    if (![x, y, z].every((n) => Number.isFinite(n) && Math.abs(n) < 1e6)) continue
    if (out.some((o) => o.x === x && o.y === y && o.z === z)) continue
    out.push({ x, y, z, country: v[3] })
  }
  return out
}

// Owned by BuildSurvival (`s.souvenirDecor`): the souvenirs you set down.
export class SouvenirDecor {
  constructor(s) {
    this.s = s
    this.placed = [] // { x, y, z, country, group }
    this._near = null
  }

  clear() {
    for (const p of this.placed) if (p.group) disposeGroup(p.group)
    this.placed = []
    this._near = null
    hidePill('souvenirdecor')
  }

  // One of this country's souvenirs from the bag onto the block in front
  // of you. -> the spot or null.
  setDown(country) {
    const s = this.s
    if (s.party || this.placed.length >= MAX_PLACED || inBag(s, country) < 1) return null
    const at = setDownSpot(s)
    if (!at || this.placed.some((o) => o.x === at.x && o.y === at.y && o.z === at.z)) return null
    this._place({ ...at, country })
    sfx('thud')
    return at
  }

  _place(at) {
    const p = { x: at.x, y: at.y, z: at.z, country: at.country, group: null }
    const scene = this.s.bm?.scene
    if (scene) {
      const B = this.s.B
      p.group = souvenirMesh(at.country, 0.06 * B)
      p.group.position.set((at.x + 0.5) * B, at.y * B, (at.z + 0.5) * B)
      // Facing you as you set it down.
      p.group.rotation.y = this.s.bm?._yaw || 0
      scene.add(p.group)
    }
    this.placed.push(p)
    return p
  }

  // The placed souvenir you're standing at and facing, or null.
  nearest() {
    const pos = this.s.bm?.tryMode?.pos
    if (!pos || !this.placed.length) return null
    const yaw = this.s.bm._yaw || 0
    let best = null
    let bd = PICK_R
    for (const p of this.placed) {
      const dx = p.x + 0.5 - pos.x
      const dz = p.z + 0.5 - pos.z
      const d = Math.hypot(dx, dz)
      // Same height range setDownSpot puts it in (up to 3 blocks down a
      // ledge), so anything you set down can be picked back up.
      if (d > bd || p.y - pos.y > 2 || pos.y - p.y > 4) continue
      if (d > 0.8 && (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d < 0.5) continue
      best = p
      bd = d
    }
    return best
  }

  // The Use key: back in the bag.
  use() {
    const p = this.nearest()
    if (!p) return false
    if (p.group) disposeGroup(p.group)
    this.placed = this.placed.filter((o) => o !== p)
    this._near = null
    hidePill('souvenirdecor')
    sfx('pop')
    return true
  }

  update() {
    const near = this.nearest()
    if (near !== this._near) {
      this._near = near
      if (near) showPill('souvenirdecor', t('ssPickPrompt', { country: countryIn(near.country) }))
      else hidePill('souvenirdecor')
    }
  }

  // Saved with the run (BuildSurvival.saveRun).
  serialize() {
    return this.placed.map((p) => [p.x, p.y, p.z, p.country])
  }

  restore(list) {
    this.clear()
    for (const at of cleanPlaced(list)) this._place(at)
  }
}

// For tests (`s.souvenirDecor.lib`).
SouvenirDecor.prototype.lib = { COST, MAX_EACH, MAX_PLACED, SHOP_R, souvenirBag, souvenirShop, inBag, cleanPlaced, openSouvenirShop, openSouvenirBag }
