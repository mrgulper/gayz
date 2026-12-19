// Ring Item Book (2026-12-19, twenty-second idea list #6 - docs/notes/
// map-and-world/idea-list-batches.md): one slot per ring item and rarity
// (9 items x 6 rarities = 54). A page of the Ring Bag (RingEditor.js).
//
// A slot fills the first time you own that item, however you got it, and
// stays filled after you merge, break or mail it: RingItems.saveBag notes
// every item that passes through the bag (RingItems.BOOK_KEY).
//
// All 9 items of one rarity = a one-time reward in Parts for the Salvage
// Bench, taken with a button; taken ones are "got:<rarity>" in the same
// save. Every number is a guess.
import { t } from './i18n.js'
import { ICONS, ITEM_IDS, RARITIES, itemStats, loadBook, saveBook, rarityColor, rarityIndex, rarityNameKey, shopPrice } from './RingItems.js'
import { loadParts, saveParts } from './RingSalvage.js'
import { itemLabel } from './SpinRing.js'

export const BOOK_TOTAL = ITEM_IDS.length * RARITIES.length
// Parts for a full rarity, common ... mythic.
export const BOOK_REWARDS = [25, 100, 400, 1600, 6400, 25600]

export function foundIn(rarity, book = loadBook()) {
  return ITEM_IDS.filter((id) => book[`${id}:${rarity}`]).length
}

export function bookCount(book = loadBook()) {
  return RARITIES.reduce((n, r) => n + foundIn(r, book), 0)
}

export function canClaim(rarity, book = loadBook()) {
  return RARITIES.includes(rarity) && !book[`got:${rarity}`] && foundIn(rarity, book) === ITEM_IDS.length
}

export function anyToClaim(book = loadBook()) {
  return RARITIES.some((r) => canClaim(r, book))
}

// Takes a full rarity's reward, once. -> the Parts (0 = nothing to take).
export function claimReward(rarity) {
  const book = loadBook()
  if (!canClaim(rarity, book)) return 0
  book[`got:${rarity}`] = 1
  // Not kept (storage full)? Then no Parts either, or it could be taken again.
  if (!saveBook(book)) return 0
  const n = BOOK_REWARDS[rarityIndex(rarity)]
  saveParts(loadParts() + n)
  return n
}

// The book page. shown: the "id:rarity" slot last tapped.
export function renderBook(q, shown) {
  const book = loadBook()
  const n = bookCount(book)
  q('.ring-book-count').textContent = t('ringBookCount', { n, total: BOOK_TOTAL })
  q('.ring-book-bar i').style.width = `${(n / BOOK_TOTAL) * 100}%`
  const grid = q('.ring-book-grid')
  grid.textContent = ''
  for (const id of ITEM_IDS) {
    for (const r of RARITIES) {
      const key = `${id}:${r}`
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ring-ed-item ring-book-slot' + (book[key] ? '' : ' missing') + (key === shown ? ' shown' : '')
      b.dataset.ring = 'book-slot'
      b.dataset.key = key
      b.style.borderColor = rarityColor(r)
      b.innerHTML = ICONS[id]
      b.title = itemLabel(key)
      b.setAttribute('aria-label', `${itemLabel(key)}, ${t(book[key] ? 'ringBookFound' : 'ringBookMissing')}`)
      grid.appendChild(b)
    }
  }
  const info = q('.ring-book-info')
  info.textContent = ''
  const [id, r] = String(shown).split(':')
  if (id && r) {
    const name = document.createElement('b')
    name.textContent = itemLabel(shown)
    name.style.color = rarityColor(r)
    const state = document.createElement('span')
    state.textContent = book[shown] ? `${t('ringBookFound')}. ${t(itemStats(id, r).aboutKey)}` : t('ringBookHow', { n: shopPrice(r).toLocaleString() })
    info.append(name, state)
  } else info.textContent = t('ringBookTap')
  const list = q('.ring-book-rewards')
  list.textContent = ''
  RARITIES.forEach((rar, i) => {
    const row = document.createElement('div')
    row.className = 'ring-book-reward'
    const name = document.createElement('b')
    name.textContent = t(rarityNameKey(rar))
    name.style.color = rarityColor(rar)
    const have = document.createElement('span')
    have.textContent = `${foundIn(rar, book)}/${ITEM_IDS.length}`
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.ring = 'book-claim'
    b.dataset.r = rar
    const got = !!book[`got:${rar}`]
    b.disabled = !canClaim(rar, book)
    b.textContent = got ? t('ringBookTaken') : t('ringBookClaim', { n: BOOK_REWARDS[i].toLocaleString() })
    row.append(name, have, b)
    list.appendChild(row)
  })
}
