// Shop wishlist (2026-12-13, polish list 3 idea 2).
//
// Every skin, hat / cape / back item and effect card in the Shop that you
// don't own yet gets a small heart in its corner. Tap the heart (not the
// card, so nothing is bought) to save it. Shop > Wishlist (the last group
// tab) lists them with their price and how many coins/gems you still
// need; tapping one jumps to the real card and flashes it, x removes it.
// When you can first afford a wished item, a pop-up says so (once, until
// you can't afford it again). Bought items leave the list by themselves.
//
// Items come from ShopCatalog.js (keys skin:, cosmetic:, effect:), so the
// wishlist knows prices without the Shop being drawn. Weapons, bundles,
// deals and crates aren't in the catalog and get no heart.
// The list (`gayz-shop-wishlist`) goes with Cloud Save like Favorites; the
// "already told you" list (`gayz-shop-wish-told`) stays on this device.
import { t } from './i18n.js'
import { findItem, ownsItem, itemImg, fillSkinImgs } from './ShopCatalog.js'
import { showShopGroup } from './CommerceTabs.js'
import { _escapeHtml } from './Game.js'

const KEY = 'gayz-shop-wishlist'
const TOLD_KEY = 'gayz-shop-wish-told'
export const WISH_MAX = 30
const KEY_RE = /^(skin|cosmetic|effect):[\w-]{1,60}$/
// Card data attribute -> catalog kind.
const CARD_KINDS = { shopSkin: 'skin', shopCosmetic: 'cosmetic', shopEffect: 'effect' }
const CARD_SEL = '[data-shop-skin], [data-shop-cosmetic], [data-shop-effect]'

function load(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(v) ? v.filter((k) => typeof k === 'string' && KEY_RE.test(k)) : []
  } catch { return [] }
}
function save(key, list) {
  try { localStorage.setItem(key, JSON.stringify(list)) } catch { /* storage full or off */ }
}

export const wishlist = () => load(KEY)

function keyOfCard(card) {
  for (const [attr, kind] of Object.entries(CARD_KINDS)) {
    if (card.dataset[attr]) return `${kind}:${card.dataset[attr]}`
  }
  return ''
}

const wallet = (game, it) => Math.floor(Number(it.currency === 'gems' ? game.gems : game.coins) || 0)

export function toggleWish(game, key) {
  if (!KEY_RE.test(key) || !findItem(key)) return false
  const list = load(KEY)
  const i = list.indexOf(key)
  if (i >= 0) list.splice(i, 1)
  else list.push(key)
  save(KEY, list.slice(-WISH_MAX))
  // Wished again later = worth telling again.
  if (i >= 0) save(TOLD_KEY, load(TOLD_KEY).filter((k) => k !== key))
  render(game)
  return i < 0
}

// Hearts on the Shop's cards. The Shop redraws its sections often, so a
// watcher puts them back after every redraw.
function decorate() {
  const list = load(KEY)
  for (const card of document.querySelectorAll(`#shop-panel ${CARD_SEL}`)) {
    const key = keyOfCard(card)
    const it = key && findItem(key)
    let heart = card.querySelector(':scope > .shop-wish-heart')
    if (!it || card.classList.contains('owned')) {
      heart?.remove()
      continue
    }
    if (!heart) {
      heart = document.createElement('span')
      heart.className = 'shop-wish-heart'
      heart.setAttribute('role', 'button')
      heart.tabIndex = 0
      heart.dataset.wishKey = key
      heart.textContent = '♥'
      card.append(heart)
    }
    const on = list.includes(key)
    if (heart.classList.contains('on') !== on) heart.classList.toggle('on', on)
    const label = on ? t('shopWishRemove') : t('shopWishAdd')
    if (heart.title !== label) {
      heart.title = label
      heart.setAttribute('aria-label', label)
    }
  }
}

// Bought (or got from a crate): off the list.
function dropOwned(game) {
  const list = load(KEY)
  const keep = list.filter((k) => { const it = findItem(k); return it && !ownsItem(game, it) })
  if (keep.length !== list.length) save(KEY, keep)
  return keep
}

export function render(game) {
  const tab = document.getElementById('shop-group-wish')
  const list = dropOwned(game)
  if (tab) tab.textContent = list.length ? `${t('shopWishTab')} (${list.length})` : t('shopWishTab')
  const heading = document.getElementById('shop-wish-heading')
  if (heading) heading.textContent = t('shopWishTab')
  decorate()
  const root = document.getElementById('shop-wish-list')
  if (!root) return
  if (!list.length) {
    root.innerHTML = `<p class="shop-wish-empty">${_escapeHtml(t('shopWishEmpty'))}</p>`
    return
  }
  root.innerHTML = list.map((key) => {
    const it = findItem(key)
    const short = Math.max(0, it.price - wallet(game, it))
    const price = game._formatSkinPrice(it.currency, it.price)
    const state = short
      ? t(it.currency === 'gems' ? 'shopWishNeedGems' : 'shopWishNeedCoins', { n: short.toLocaleString() })
      : t('shopWishReady')
    return `<div class="shop-wish-row${short ? '' : ' ready'}" style="--rarity: ${it.color}">`
      + `<button type="button" class="shop-wish-go" data-wish-go="${key}">${itemImg(it, 'shop-wish-img')}`
      + `<span class="shop-wish-name">${_escapeHtml(it.name())}</span>`
      + `<span class="shop-wish-price">${_escapeHtml(price)}</span>`
      + `<span class="shop-wish-state">${_escapeHtml(state)}</span></button>`
      + `<button type="button" class="shop-wish-x" data-wish-x="${key}" title="${_escapeHtml(t('shopWishRemove'))}" aria-label="${_escapeHtml(t('shopWishRemove'))}">&times;</button>`
      + '</div>'
  }).join('')
  fillSkinImgs(root)
}

// Jump to the item's real card in its Shop tab and flash it.
function goTo(key) {
  const card = [...document.querySelectorAll(`#shop-panel ${CARD_SEL}`)].find((c) => keyOfCard(c) === key)
  const section = card?.closest('[data-shop-group]')
  if (!card || !section) return
  // More Skins shows one set at a time: show all so the card is there.
  if (!card.getClientRects().length && card.dataset.shopSkin) document.querySelector('#shop-more-skins [data-skin-set="all"]')?.click()
  showShopGroup(section.dataset.shopGroup)
  const again = [...document.querySelectorAll(`#shop-panel ${CARD_SEL}`)].find((c) => keyOfCard(c) === key) || card
  again.scrollIntoView({ block: 'center' })
  again.classList.remove('shop-wish-flash')
  void again.offsetWidth
  again.classList.add('shop-wish-flash')
  setTimeout(() => again.classList.remove('shop-wish-flash'), 1600)
}

// After coins/gems change: say so the first time a wished item is
// affordable. Not during a game (the pop-up waits for the homepage).
export function checkAfford(game) {
  if (document.body.classList.contains('build-mode-on')) return
  const list = dropOwned(game)
  let told = load(TOLD_KEY).filter((k) => list.includes(k))
  const fresh = []
  for (const key of list) {
    const it = findItem(key)
    const can = wallet(game, it) >= it.price
    if (can && !told.includes(key)) fresh.push(it)
    if (!can) told = told.filter((k) => k !== key)
  }
  if (fresh.length) {
    told.push(...fresh.map((it) => it.key))
    const name = fresh[0].name()
    game._showHomepageToast(fresh.length > 1 ? t('shopWishAffordMore', { name, n: fresh.length - 1 }) : t('shopWishAfford', { name }))
  }
  const before = load(TOLD_KEY)
  if (before.length !== told.length || before.some((k, i) => k !== told[i])) save(TOLD_KEY, told)
}

export function initShopWishlist(game) {
  const box = document.querySelector('#shop-panel .general-section-empty')
  if (!box || box.dataset.wishBound) return
  box.dataset.wishBound = '1'
  // Capture: the heart is inside the card's button, so stop the card's
  // own click (buy / wear) from running.
  const onHeart = (e) => {
    const heart = e.target.closest?.('.shop-wish-heart')
    if (!heart) return false
    e.stopPropagation()
    e.preventDefault()
    toggleWish(game, heart.dataset.wishKey)
    return true
  }
  box.addEventListener('click', onHeart, true)
  box.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && onHeart(e)) e.stopImmediatePropagation() }, true)
  box.addEventListener('click', (e) => {
    const x = e.target.closest('[data-wish-x]')
    if (x) { toggleWish(game, x.dataset.wishX); return }
    const go = e.target.closest('[data-wish-go]')
    if (go) goTo(go.dataset.wishGo)
  })
  let queued = false
  new MutationObserver(() => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => { queued = false; decorate() })
  }).observe(box, { childList: true, subtree: true })
  // Tests and the language switch.
  game.shopWishlist = { list: wishlist, toggle: (key) => toggleWish(game, key), render: () => render(game), check: () => checkAfford(game), goTo }
  render(game)
}
