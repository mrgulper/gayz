// Photo Safari (2026-12-02, the second 2026-12-02 idea list: "photograph
// animals in Photo Mode to fill a Safari Book"). "Don't ask me to choose,
// just do it", so every choice here is mine.
//
// - Every Photo Mode picture (PlaySpectate.savePhoto) is also judged here:
//   each animal on screen (s.animals.list: every animal, creature and
//   dino kind) within MAX_DIST, not hidden behind blocks, gets 1-3 stars:
//     1 = it's in the picture (at least MIN_SIZE of the screen tall/wide),
//     2 = it's big in the picture (BIG_2),
//     3 = big (BIG_3) AND near the middle (CENTER).
//   Too small = "too far away"; behind blocks = "hidden".
// - The best stars for each kind are kept in SAFARI_KEY as
//   { cow: 2, lion: 3, ... }. It starts with `gayz-`, so Cloud Save carries
//   it. Untrusted when read back (only known kinds, only 1-3).
// - A new page = PAGE_COINS by how rare the animal is; more stars on a page
//   you have = STAR_COINS a star; every MILESTONE pages = MILESTONE_COINS.
//   Coins go to the shop save, like the Star Book.
// - The Safari Book button in Photo Mode opens the book (CampScreen): every
//   kind as a little picture - found ones in colour with their stars,
//   the rest as dark shapes - with rarity tabs.
// Each player's own; nothing goes online. Works wherever Photo Mode does
// (Spectate's free camera and phones included). Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen } from './CampScreen.js'
import { saveShopProgress } from './Game.js'
import { ANIMAL_IDS, animalIconURL, animalNameKey, animalRarity } from './PlayAnimals.js'
import { RARITIES } from './NewAnimalKinds.js'

export const SAFARI_KEY = 'gayz-safari-book'
export const MAX_DIST = 64 // blocks from the camera
export const MIN_SIZE = 0.06 // share of the screen (its taller/wider side)
export const BIG_2 = 0.15
export const BIG_3 = 0.3
export const CENTER = 0.35 // how far from the middle (0 = middle, 1 = edge) a 3-star can be
export const PAGE_COINS = { common: 20, uncommon: 30, rare: 45, epic: 70, legendary: 100, mythic: 150 }
export const STAR_COINS = 10
export const MILESTONE = 10
export const MILESTONE_COINS = 100
const STEP = 0.4 // blocks between the line-of-sight checks
const TABS = ['all', ...Object.keys(RARITIES)]

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// The book: kind -> best stars (1-3). Only known kinds with 1-3 count.
export function loadSafari() {
  const out = new Map()
  try {
    const raw = JSON.parse(localStorage.getItem(SAFARI_KEY) || '{}')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
    const ids = new Set(ANIMAL_IDS)
    for (const [k, v] of Object.entries(raw)) if (ids.has(k) && (v === 1 || v === 2 || v === 3)) out.set(k, v)
  } catch { /* a broken value counts as empty */ }
  return out
}

function saveSafari(book) {
  try {
    localStorage.setItem(SAFARI_KEY, JSON.stringify(Object.fromEntries(book)))
  } catch { /* storage full or blocked */ }
}

export const rarityOfKind = (kind) => (RARITIES[animalRarity(kind)] ? animalRarity(kind) : 'common')

// Stars for one animal from where it sits in the picture: size = share of
// the screen it fills (its taller/wider side), off = how far its middle is
// from the picture's middle (0 middle, 1 edge). 0 = too small.
export function starsFor(size, off) {
  if (size < MIN_SIZE) return 0
  if (size >= BIG_3 && off <= CENTER) return 3
  if (size >= BIG_2) return 2
  return 1
}

const _box = new THREE.Box3()
const _v = new THREE.Vector3()
const _c = new THREE.Vector3()

// Is anything solid between the camera (blocks) and a spot (blocks)?
function blocked(bm, from, to) {
  const d = from.distanceTo(to)
  const n = Math.floor(d / STEP)
  // Not the first half block (the camera) nor the last one (the animal's own cell).
  for (let i = 2; i < n - 2; i++) {
    const f = (i * STEP) / d
    const x = Math.floor(from.x + (to.x - from.x) * f)
    const y = Math.floor(from.y + (to.y - from.y) * f)
    const z = Math.floor(from.z + (to.z - from.z) * f)
    if (bm.getBlockAt(x, y, z) && !bm._cellIsLiquid?.(x, y, z)) return true
  }
  return false
}

// Every animal in the picture the camera just took: [{ kind, stars, why }]
// - the best one of each kind. why: 'ok' / 'far' / 'hidden'.
export function lookAtShot(bm) {
  const s = bm?.survival
  const list = s?.animals?.list
  const cam = bm?.camera
  if (!list?.length || !cam) return []
  const B = s.B || 1
  cam.updateMatrixWorld()
  const eye = cam.position.clone().divideScalar(B)
  const best = new Map()
  for (const a of list) {
    if (a.dying || !a.group || a.group.visible === false) continue
    _c.copy(a.group.position).divideScalar(B)
    if (_c.distanceTo(eye) > MAX_DIST) continue
    _box.setFromObject(a.group)
    if (_box.isEmpty()) continue
    // The box's corners on screen (-1..1 each way), clamped to the picture.
    let minX = 1, maxX = -1, minY = 1, maxY = -1, front = 0
    for (let i = 0; i < 8; i++) {
      _v.set(i & 1 ? _box.max.x : _box.min.x, i & 2 ? _box.max.y : _box.min.y, i & 4 ? _box.max.z : _box.min.z).project(cam)
      if (_v.z > 1 || _v.z < -1) continue
      front++
      minX = Math.min(minX, _v.x); maxX = Math.max(maxX, _v.x)
      minY = Math.min(minY, _v.y); maxY = Math.max(maxY, _v.y)
    }
    if (!front) continue
    _box.getCenter(_v).project(cam)
    if (_v.z > 1 || _v.z < -1 || Math.abs(_v.x) > 1 || Math.abs(_v.y) > 1) continue
    const off = Math.max(Math.abs(_v.x), Math.abs(_v.y))
    const w = (Math.min(1, maxX) - Math.max(-1, minX)) / 2
    const h = (Math.min(1, maxY) - Math.max(-1, minY)) / 2
    const size = Math.max(w, h)
    // Hidden when both its middle and its top are behind blocks.
    const mid = _box.getCenter(new THREE.Vector3()).divideScalar(B)
    const top = mid.clone().setY(_box.max.y / B - 0.1)
    const hidden = blocked(bm, eye, mid) && blocked(bm, eye, top)
    const stars = hidden ? 0 : starsFor(size, off)
    const why = hidden ? 'hidden' : stars ? 'ok' : 'far'
    const was = best.get(a.kind)
    if (!was || stars > was.stars) best.set(a.kind, { kind: a.kind, stars, why, size: +size.toFixed(3), off: +off.toFixed(3) })
  }
  return [...best.values()].sort((x, y) => y.stars - x.stars)
}

export class PhotoSafari {
  constructor(bm) {
    this.bm = bm
    this.book = loadSafari()
    this.last = [] // the last picture's results, for tests
  }

  get found() {
    return this.book.size
  }

  // The shutter: judge the picture, fill the book, pay coins. Returns the
  // lines for the note in Photo Mode.
  onPhoto() {
    this.book = loadSafari() // Cloud Save may have brought pages in
    const shot = lookAtShot(this.bm)
    let coins = 0
    let newPages = 0
    const lines = []
    for (const r of shot) {
      const name = t(animalNameKey(r.kind))
      if (!r.stars) {
        lines.push({ text: t(r.why === 'hidden' ? 'safHidden' : 'safFar', { name }), cls: 'miss' })
        continue
      }
      const had = this.book.get(r.kind) || 0
      const stars = '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars)
      if (!had) {
        const c = PAGE_COINS[rarityOfKind(r.kind)] || PAGE_COINS.common
        coins += c
        newPages++
        this.book.set(r.kind, r.stars)
        lines.push({ text: t('safNew', { name, stars, c }), cls: 'new' })
        if (this.book.size % MILESTONE === 0) {
          coins += MILESTONE_COINS
          lines.push({ text: t('safMilestone', { n: this.book.size, c: MILESTONE_COINS }), cls: 'new' })
        }
      } else if (r.stars > had) {
        const c = (r.stars - had) * STAR_COINS
        coins += c
        this.book.set(r.kind, r.stars)
        lines.push({ text: t('safBetter', { name, stars, c }), cls: 'new' })
      } else {
        lines.push({ text: t('safHave', { name, stars }), cls: '' })
      }
    }
    this.last = shot
    if (coins) {
      saveSafari(this.book)
      this._coins(coins)
      sfx(newPages ? 'chime' : 'pop')
    }
    return lines
  }

  _coins(n) {
    const game = this.bm.game
    if (!game) return
    game.coins = (game.coins || 0) + n
    game._playStats?.countCoins?.('bankIn', 'wins', n)
    saveShopProgress(game)
    game._renderCurrencyBar?.()
  }

  // --- The Safari Book ---

  openBook(tab = 'all') {
    const s = this.bm.survival
    if (!s) return
    this.book = loadSafari()
    const book = this.book
    const st = openScreen(s, {
      title: t('safBookTitle'),
      wide: true,
      build: (body) => {
        const total = ANIMAL_IDS.length
        const head = document.createElement('p')
        head.className = 'camp-screen-note'
        head.textContent = t('safBookCount', { n: book.size, of: total })
        const tabs = document.createElement('div')
        tabs.className = 'saf-tabs'
        tabs.setAttribute('role', 'group')
        const grid = document.createElement('div')
        grid.className = 'saf-book'
        const fill = (pick) => {
          for (const b of tabs.children) b.classList.toggle('active', b.dataset.tab === pick)
          grid.textContent = ''
          for (const kind of ANIMAL_IDS) {
            const r = rarityOfKind(kind)
            if (pick !== 'all' && r !== pick) continue
            const stars = book.get(kind) || 0
            const page = document.createElement('div')
            page.className = `saf-page${stars ? ' found' : ''}`
            page.dataset.kind = kind
            page.style.setProperty('--saf-rarity', RARITIES[r].color)
            const img = document.createElement('img')
            img.alt = ''
            img.loading = 'lazy'
            try { img.src = animalIconURL(kind) } catch { /* words only */ }
            const name = document.createElement('span')
            name.textContent = stars ? t(animalNameKey(kind)) : '???'
            const st = document.createElement('b')
            st.textContent = stars ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : ''
            page.append(img, name, st)
            grid.appendChild(page)
          }
        }
        for (const id of TABS) {
          const b = document.createElement('button')
          b.type = 'button'
          b.dataset.tab = id
          const n = id === 'all' ? ANIMAL_IDS.length : ANIMAL_IDS.filter((k) => rarityOfKind(k) === id).length
          if (!n) continue
          const got = id === 'all' ? book.size : [...book.keys()].filter((k) => rarityOfKind(k) === id).length
          b.textContent = `${t(id === 'all' ? 'safTabAll' : `rarity${id[0].toUpperCase()}${id.slice(1)}`)} ${got}/${n}`
          if (id !== 'all') b.style.setProperty('--saf-rarity', RARITIES[id].color)
          b.addEventListener('click', () => fill(id))
          tabs.appendChild(b)
        }
        const foot = document.createElement('p')
        foot.className = 'camp-screen-note'
        foot.textContent = t('safBookFoot')
        body.append(head, tabs, grid, foot)
        fill(TABS.includes(tab) ? tab : 'all')
      },
    })
    st?.el.classList.add('saf-screen')
  }
}

// The rules, for tests driving the built game (`bm.spectate.safari.lib`).
PhotoSafari.prototype.lib = { SAFARI_KEY, MAX_DIST, MIN_SIZE, BIG_2, BIG_3, CENTER, PAGE_COINS, STAR_COINS, MILESTONE, MILESTONE_COINS, starsFor, loadSafari, lookAtShot, rarityOfKind, Box3: THREE.Box3 }
