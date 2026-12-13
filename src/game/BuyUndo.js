// Undo last buy (2026-12-13, third polish list idea 5).
//
// Right after a Shop buy, a small pill at the bottom of the homepage says
// "Bought <name>" with an Undo button and a countdown (UNDO_SECONDS).
// Undo gives the coins / gems back and takes the item away again.
//
// How it knows what to take back: each Shop buy calls buySnapshot() just
// before it spends, and offerBuyUndo() when it's done. The two snapshots
// are compared: coins and gems spent, Shop cosmetics added
// (game.shopCosmetics), skins added (game.charSkins / ownsShopSkin) and
// every setting the buy changed (what you wear). So one helper covers
// every Shop section and new ones only need the two calls.
//
// Only the LAST buy can be undone (a new buy replaces the pill). Undo is
// refused if the item is already gone (sold, traded), and the offer ends
// when a game starts. Not offered for: Market / Auction buys (another
// player got the coins), crates (you saw what came out), name change and
// custom ID (checked on the server), Upgrades (Respec already refunds).
import { t } from './i18n.js'
import { saveSettings } from './SettingsStore.js'
import { loadSkinTexture } from './MenuAvatar3D.js'
import { INVENTORY_SKINS } from './InventorySkins.js'
import { applyMyNameLook } from './NameChatStyles.js'
import { audioEngine } from './Audio.js'

export const UNDO_SECONDS = 10

let pending = null // { name, coins, gems, cosm, skins, shopSkin, settings, until }
let el = null
let tick = 0

function plain(v) {
  return v == null || typeof v !== 'object'
}

export function buySnapshot(game) {
  const settings = {}
  for (const [k, v] of Object.entries(game.settings || {})) if (plain(v)) settings[k] = v
  return {
    coins: Number(game.coins) || 0,
    gems: Number(game.gems) || 0,
    cosm: { ...(game.shopCosmetics || {}) },
    skins: { ...(game.charSkins || {}) },
    shopSkin: !!game.ownsShopSkin,
    settings,
  }
}

export function offerBuyUndo(game, before, name) {
  if (!before) return
  const after = buySnapshot(game)
  const u = {
    name: String(name || ''),
    coins: Math.max(0, before.coins - after.coins),
    gems: Math.max(0, before.gems - after.gems),
    cosm: Object.keys(after.cosm).filter((k) => after.cosm[k] && !before.cosm[k]),
    skins: {},
    shopSkin: after.shopSkin && !before.shopSkin,
    settings: {},
    until: Date.now() + UNDO_SECONDS * 1000,
  }
  for (const [id, n] of Object.entries(after.skins)) {
    const added = (Number(n) || 0) - (Number(before.skins[id]) || 0)
    if (added > 0) u.skins[id] = added
  }
  for (const [k, v] of Object.entries(after.settings)) {
    if (before.settings[k] !== v) u.settings[k] = { from: before.settings[k], to: v }
  }
  if (!u.coins && !u.gems) return
  pending = u
  show(game)
}

// Called when a game starts: nothing bought before it can be undone after.
export function dropBuyUndo() {
  pending = null
  hide()
}

function stillOwned(game, u) {
  if (u.cosm.some((k) => !game.shopCosmetics?.[k])) return false
  if (Object.entries(u.skins).some(([id, n]) => (Number(game.charSkins?.[id]) || 0) < n)) return false
  if (u.shopSkin && !game.ownsShopSkin) return false
  return true
}

async function putSkinBack(game, url) {
  if (!url) {
    await game._equipInventorySkin('default')
    return
  }
  const entry = INVENTORY_SKINS.find((s) => s.id !== 'default' && s.dataUrl === url && s.count(game) > 0)
  if (entry) {
    await game._equipInventorySkin(entry.id)
    return
  }
  // An uploaded skin: put the same picture back on.
  game.settings.customSkinDataUrl = url
  saveSettings(game.settings)
  try {
    const skin = await loadSkinTexture(url)
    game._menuAvatar3D?.setSkin(skin)
    game._updateMenuAvatarPhoto?.(skin)
  } catch { /* the picture stays as it was */ }
}

export async function undoLastBuy(game) {
  const u = pending
  if (!u || Date.now() > u.until) {
    dropBuyUndo()
    return false
  }
  pending = null
  hide()
  if (!stillOwned(game, u)) {
    try { audioEngine.playUi?.('error') } catch { /* no audio */ }
    game._showHomepageToast(t('buyUndoGone', { name: u.name }))
    return false
  }
  game.coins = (Number(game.coins) || 0) + u.coins
  game.gems = (Number(game.gems) || 0) + u.gems
  if (u.coins) game._playStats?.countCoins?.('bankIn', 'other', u.coins)
  for (const k of u.cosm) delete game.shopCosmetics[k]
  for (const [id, n] of Object.entries(u.skins)) game.charSkins[id] = Math.max(0, (Number(game.charSkins[id]) || 0) - n)
  if (u.shopSkin) game.ownsShopSkin = false
  // Settings the buy changed go back, unless you changed them again since.
  let skinFrom
  let skinChanged = false
  for (const [k, { from, to }] of Object.entries(u.settings)) {
    if (game.settings[k] !== to) continue
    if (k === 'customSkinDataUrl') {
      skinChanged = true
      skinFrom = from
      continue
    }
    game.settings[k] = from
  }
  saveSettings(game.settings)
  if (skinChanged) await putSkinBack(game, skinFrom)
  game._refreshHomePet?.()
  try { applyMyNameLook(game) } catch { /* no name look on this page */ }
  game._afterTradeChange() // saves, refreshes the currency bar, Shop and Inventory
  game._renderInventoryWeapons?.()
  try { audioEngine.playUi?.('confirm') } catch { /* no audio */ }
  const back = [u.coins ? game._formatSkinPrice('coins', u.coins) : '', u.gems ? game._formatSkinPrice('gems', u.gems) : ''].filter(Boolean).join(' + ')
  game._showHomepageToast(t('buyUndoDone', { name: u.name, back }))
  return true
}

function ensureEl(game) {
  if (el) return el
  el = document.createElement('div')
  el.id = 'buy-undo'
  el.hidden = true
  el.setAttribute('role', 'status')
  el.innerHTML = '<span id="buy-undo-text"></span><button type="button" id="buy-undo-btn"></button>'
  ;(game.menu || document.body).appendChild(el)
  el.querySelector('#buy-undo-btn').addEventListener('click', () => undoLastBuy(game))
  return el
}

function paint() {
  if (!el || !pending) return
  const left = Math.max(0, Math.ceil((pending.until - Date.now()) / 1000))
  if (left <= 0) {
    dropBuyUndo()
    return
  }
  el.querySelector('#buy-undo-text').textContent = t('buyUndoBought', { name: pending.name })
  el.querySelector('#buy-undo-btn').textContent = t('buyUndoBtn', { n: left })
}

function show(game) {
  ensureEl(game)
  // The game recap card shares the bottom of the screen on phones.
  game.sessionRecap?.hide()
  el.hidden = false
  paint()
  clearInterval(tick)
  tick = setInterval(paint, 250)
}

function hide() {
  clearInterval(tick)
  tick = 0
  if (el) el.hidden = true
}

// For tests.
export function initBuyUndo(game) {
  game.buyUndo = { undo: () => undoLastBuy(game), get pending() { return pending }, drop: dropBuyUndo }
}
