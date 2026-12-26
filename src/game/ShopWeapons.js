// Shop > Weapons (2026-11-29, Deathmatch nine ideas batch 6; Gaymi: the
// Boomerang is "bought in the gun shop (coins)", in the homepage Shop).
// One card per weapon in SHOP_WEAPONS (PlayWeapons.js): click to buy it
// once with coins (Settings > Confirm Purchases asks first on big buys),
// then it's yours for good and shows in the weapon pickers. Owned ones live
// in game.shopCosmetics with every other Shop buy (Cloud Save carries
// them). The card's picture is the weapon's own Inventory picture.
import { _escapeHtml } from './Game.js'
import { SHOP_WEAPONS, ownsWeapon } from './PlayWeapons.js'
import { COMING_SOON_WEAPON_IDS } from './ComingSoonWeapons.js'
import { needsBuyConfirm } from './GameplayAssist.js'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'
import { buySnapshot, offerBuyUndo } from './BuyUndo.js'

const CARD_COLOR = '#d68a3a'
const nameKey = (id) => `weapon${id.charAt(0).toUpperCase()}${id.slice(1)}`

function card(game, id) {
  const price = SHOP_WEAPONS[id]
  const have = ownsWeapon(id)
  const classes = ['inv-skin-card', 'shop-effect-card', 'shop-weapon-card']
  if (have) classes.push('owned')
  else if ((game.coins || 0) < price) classes.push('cant-afford')
  const pic = game._weaponThumbCache?.[id]
  const label = have ? t('shopWeaponOwned') : game._formatSkinPrice('coins', price)
  return `<button type="button" class="${classes.join(' ')}" data-shop-weapon="${id}" style="--rarity: ${CARD_COLOR}">`
    + `<span class="inv-skin-card-name">${_escapeHtml(t(nameKey(id)))}</span>`
    + (pic ? `<img class="shop-weapon-img" src="${pic}" alt="" draggable="false" />` : '<span class="shop-weapon-img"></span>')
    + `<span class="inv-skin-card-price">${_escapeHtml(label)}</span>`
    + '</button>'
}

// The locked guns, after the ones for sale (2026-12-25, Gaymi: Coming Soon
// should show in every section): greyed out, nothing to click.
function soonCard(game, id) {
  const pic = game._weaponThumbCache?.[id], name = _escapeHtml(t(nameKey(id))), tag = _escapeHtml(t('crateComingSoonTag'))
  return `<div class="inv-skin-card shop-weapon-card inv-weapon-soon" data-soon-weapon="${id}" aria-disabled="true" title="${name} - ${tag}" style="--rarity: ${CARD_COLOR}">`
    + `<span class="inv-skin-card-name">${name}</span>`
    + (pic ? `<img class="shop-weapon-img" src="${pic}" alt="" draggable="false" />` : '<span class="shop-weapon-img"></span>')
    + `<span class="weapon-soon-tag">${tag}</span></div>`
}

export function renderShopWeapons(game) {
  const root = document.getElementById('shop-weapons')
  if (!root) return
  if (!root.dataset.bound) {
    root.dataset.bound = '1'
    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-shop-weapon]')
      if (btn) buyShopWeapon(game, btn.dataset.shopWeapon)
    })
  }
  const heading = document.getElementById('shop-weapons-heading')
  if (heading) heading.textContent = t('shopWeaponsHeading')
  root.innerHTML = Object.keys(SHOP_WEAPONS).map((id) => card(game, id)).join('') + COMING_SOON_WEAPON_IDS.map((id) => soonCard(game, id)).join('')
  // The pictures may not be ready yet: fill them in once they are.
  if (!game._weaponThumbCache && !root.dataset.waiting && game._loadSavedWeaponThumbs) {
    root.dataset.waiting = '1'
    game._loadSavedWeaponThumbs().then((out) => {
      delete root.dataset.waiting
      if (out) renderShopWeapons(game)
    }).catch(() => { delete root.dataset.waiting })
  }
}

export function buyShopWeapon(game, id) {
  const price = SHOP_WEAPONS[id]
  if (!price) return false
  const name = t(nameKey(id))
  if (ownsWeapon(id)) {
    game._showHomepageToast(t('shopWeaponHave', { name }))
    return false
  }
  const have = game.coins || 0
  if (have < price) {
    try { audioEngine.playUi?.('error') } catch { /* no audio */ }
    game._showHomepageToast(t('skinNeedCoins', { need: Math.ceil(price - have).toLocaleString() }))
    return false
  }
  if (needsBuyConfirm(game.settings, price) && !window.confirm(t('shopMoreSkinsConfirm', { name, price: game._formatSkinPrice('coins', price) }))) return false
  const undoFrom = buySnapshot(game)
  game.coins -= price
  game._playStats?.countCoins?.('bankOut', 'other', price)
  try { audioEngine.playUi?.('buy') } catch { /* no audio */ }
  if (!game.shopCosmetics || typeof game.shopCosmetics !== 'object') game.shopCosmetics = {}
  game.shopCosmetics[id] = 1
  game._afterTradeChange() // saves, refreshes the currency bar and Shop
  renderShopWeapons(game)
  game._renderInventoryWeapons?.()
  game._showHomepageToast(t('shopWeaponBought', { name }))
  offerBuyUndo(game, undoFrom, name)
  return true
}
