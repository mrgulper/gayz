// Auction House (2026-12-03, third 2026-12-02 idea list #8: "players list
// rare items for coins, others bid; ends after a set time"). The list gave
// only that line and Gaymi said "don't ask me to choose", so every choice
// here is mine:
//
// - Lives in Commerce > Market, a second view next to Buy Now (the
//   Market's search + Items/Rarity filters work on both).
// - What can go up: the same skins the Market takes (Market/Shop skins,
//   not locked). Inventory's skin menu has an Auction button.
// - The seller picks a start price and 1 / 6 / 24 hours. MAX_OPEN at once.
// - A bid must beat the top bid by STEP_RATE (at least 1 coin). The
//   bidder's coins are held straight away (taken out of their save); when
//   someone bids higher they get them back the next time they open the
//   Market or Inventory. A bid in the last SNIPE_MS pushes the end to
//   SNIPE_MS from now, so nobody wins by bidding in the last second.
// - When time runs out, the top bidder gets the skin and the seller gets
//   the top bid minus the Market's 5% fee. No bids = the skin goes back.
//   The seller can take it back only while nobody has bid.
//
// Anti-cheat (Firestore rules in CloudSync.js, "Auction House"): end times
// use the server's clock; you can't bid on your own auction, can't outbid
// yourself, bids only go up, and your held coins can be collected only
// once and only when you're no longer winning (or it's over) - so nobody
// gets their coins back and the skin. Each collection is a transaction,
// so two devices can't both collect. Coins and skins still live in each
// player's own save - the same trust as the Market and Skin Trades.
//
// Firestore: auctions/{id}, auctionHolds/{id}_{uid}. Tests put an
// in-memory fake on game.__auctionBackendForTests.
import * as CloudSync from './CloudSync.js'
import { t } from './i18n.js'
import { limitWords } from './PostLimits.js'
import { INVENTORY_SKINS, SKIN_RARITIES, _escapeHtml, _safeStatNumber, saveShopProgress, skinFrontIconURL } from './Game.js'
import { MARKET_PRICES } from './MarketSkins.js'
import { audioEngine } from './Audio.js'
import { _isSkinLocked } from './InventoryUI.js'

export const HOURS = [1, 6, 24]
export const DEFAULT_HOURS = 6
export const MAX_OPEN = 5
export const STEP_RATE = 0.05
export const SNIPE_MS = 60000
export const MAX_PRICE = 10000000

function api(game) {
  return game.__auctionBackendForTests || CloudSync
}

function online(game) {
  return !!game.__auctionBackendForTests || CloudSync.isConfigured()
}

function skinOf(id) {
  return INVENTORY_SKINS.find((s) => s.id === id) || null
}

function skinName(id) {
  const e = skinOf(id)
  return e ? (e.nameKey ? t(e.nameKey) : e.name) : String(id)
}

// The lowest bid that's allowed next.
export function minNextBid(a) {
  const bid = _safeStatNumber(a.bid)
  if (!(bid > 0)) return Math.max(1, _safeStatNumber(a.startPrice))
  return Math.min(MAX_PRICE, bid + Math.max(1, Math.ceil(bid * STEP_RATE)))
}

// A bid this close to the end pushes the end out (anti-sniping).
export function nextEndsAt(endsAt, now = Date.now()) {
  return endsAt - now < SNIPE_MS ? Math.max(endsAt, now + SNIPE_MS) : endsAt
}

export function timeLeftText(endsAt, now = Date.now()) {
  const ms = endsAt - now
  if (ms <= 0) return t('ahEnded')
  const s = Math.ceil(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) return t('ahTimeHM', { h, m })
  if (m > 0) return t('ahTimeMS', { m, s: s % 60 })
  return t('ahTimeS', { s })
}

function nick(game) {
  return (game.settings.nickname || '').trim().slice(0, 24) || game._defaultNickname().slice(0, 24)
}

// ---- view switch (Buy Now / Auctions) -------------------------------------

export function showMarketView(game, view) {
  game._marketView = view === 'auctions' ? 'auctions' : 'buy'
  const auctions = game._marketView === 'auctions'
  for (const tab of document.querySelectorAll('.market-view-tab')) tab.classList.toggle('active', tab.dataset.marketView === game._marketView)
  const grid = document.getElementById('shop-market-grid')
  const box = document.getElementById('auction-view')
  if (grid) grid.style.display = auctions ? 'none' : ''
  if (box) box.style.display = auctions ? '' : 'none'
  if (auctions) {
    if (game._auctions === 'error') game._auctions = null
    renderAuctions(game)
    loadAuctions(game)
    collectAuctions(game)
  }
  const scroller = document.querySelector('#market-panel .panel-fixed-content')
  if (scroller) scroller.scrollTop = 0
}

export function bindAuctionHouse(game) {
  for (const tab of document.querySelectorAll('.market-view-tab')) {
    tab.addEventListener('click', () => showMarketView(game, tab.dataset.marketView))
  }
  document.getElementById('auction-grid')?.addEventListener('click', (e) => {
    const card = e.target.closest('[data-auction]')
    if (card) clickAuction(game, card.dataset.auction)
  })
  for (const btn of document.querySelectorAll('.trade-dialog-time')) {
    btn.addEventListener('click', () => {
      const st = game._tradeDialogState
      if (!st || st.mode !== 'auction') return
      st.hours = Number(btn.dataset.hours) || DEFAULT_HOURS
      paintHours(st.hours)
      updateDialogFee(game)
    })
  }
  // Time left counts down while the Auctions view is showing.
  setInterval(() => {
    const box = document.getElementById('auction-view')
    if (!box || box.style.display === 'none' || !box.getClientRects().length) return
    const now = Date.now()
    let ended = false
    for (const el of box.querySelectorAll('.auction-time[data-ends]')) {
      const ends = Number(el.dataset.ends)
      el.textContent = timeLeftText(ends, now)
      el.classList.toggle('soon', ends - now < 5 * 60000)
      if (ends <= now) ended = true
    }
    if (ended && !game._auctionsLoading) loadAuctions(game)
  }, 1000)
}

// ---- loading + cards -------------------------------------------------------

export async function loadAuctions(game) {
  if (!online(game)) {
    game._auctions = 'error'
    renderAuctions(game)
    return
  }
  game._auctionsLoading = true
  try {
    const list = await api(game).fetchOpenAuctions()
    game._auctions = list.filter((a) => skinOf(a.skinId)).sort((a, b) => (a.endsAt || 0) - (b.endsAt || 0))
  } catch (err) {
    console.warn('Auctions failed to load', err)
    game._auctions = 'error'
  } finally {
    game._auctionsLoading = false
  }
  renderAuctions(game)
}

function filtered(game) {
  const query = (game._marketQuery || '').trim().toLowerCase()
  return game._auctions.filter((a) => {
    const e = skinOf(a.skinId)
    const name = skinName(a.skinId).toLowerCase()
    return (!query || name.includes(query))
      && (!game._marketItems || game._marketItems.has(e.kind || 'character'))
      && (game._marketRarity === 'all' || !game._marketRarity || e.rarity === game._marketRarity)
  })
}

export function renderAuctions(game) {
  const grid = document.getElementById('auction-grid')
  const help = document.getElementById('auction-help')
  if (help) help.textContent = t('ahHelp', { n: MAX_OPEN })
  if (!grid) return
  if (game._auctions == null) {
    grid.innerHTML = ''
    return
  }
  if (game._auctions === 'error') {
    grid.innerHTML = `<p class="inv-skin-empty">${_escapeHtml(t('marketError'))}</p>`
    return
  }
  if (!game._auctions.length) {
    grid.innerHTML = `<p class="inv-skin-empty">${_escapeHtml(t('ahEmpty'))}</p>`
    return
  }
  const list = filtered(game)
  if (!list.length) {
    grid.innerHTML = `<p class="inv-skin-empty">${_escapeHtml(t('skinNoMatch'))}</p>`
    return
  }
  const me = game._cloudUid
  const held = game._auctionHeld || {}
  const now = Date.now()
  // Seller/bidder names come from other players' writes - escaped.
  grid.innerHTML = list.map((a) => {
    const e = skinOf(a.skinId)
    const rarity = SKIN_RARITIES[e.rarity] || SKIN_RARITIES.common
    const id = String(a.id).replace(/[^A-Za-z0-9_-]/g, '')
    const mine = !!me && a.sellerUid === me
    const lead = !!me && a.bidderUid === me
    const outbid = !lead && held[a.id] > 0
    const bids = _safeStatNumber(a.bids)
    const classes = ['inv-skin-card', 'auction-card']
    if (mine) classes.push('owned')
    if (lead) classes.push('lead')
    if (outbid) classes.push('outbid')
    if (!mine && !lead && game.coins < minNextBid(a) - (held[a.id] || 0)) classes.push('cant-afford')
    const price = bids > 0 ? t('ahBidLabel', { price: game._formatSkinPrice('coins', a.bid) }) : t('ahStartLabel', { price: game._formatSkinPrice('coins', a.startPrice) })
    const tag = mine ? t('marketYours') : lead ? t('ahLead') : outbid ? t('ahOutbid') : ''
    const ends = _safeStatNumber(a.endsAt)
    const who = t('marketSellerBy', { name: String(a.sellerName || '').slice(0, 24) })
    return `<button type="button" class="${classes.join(' ')}" data-auction="${id}" style="--rarity: ${rarity.color}" title="${_escapeHtml(`${skinName(a.skinId)} - ${t(rarity.key)} - ${t('ahBids', { n: bids })}`)}">`
      + `<span class="inv-skin-card-name">${_escapeHtml(skinName(a.skinId))}</span>`
      + '<img class="inv-skin-card-img" alt="" draggable="false" />'
      + `<span class="auction-time${ends - now < 5 * 60000 ? ' soon' : ''}" data-ends="${ends}">${_escapeHtml(timeLeftText(ends, now))}</span>`
      + (tag ? `<span class="auction-tag">${_escapeHtml(tag)}</span>` : '')
      + `<span class="market-card-seller">${_escapeHtml(who)}</span>`
      + `<span class="inv-skin-card-price">${_escapeHtml(price)}</span>`
      + '</button>'
  }).join('')
  for (const a of list) {
    const e = skinOf(a.skinId)
    skinFrontIconURL(e.dataUrl).then((url) => {
      const id = String(a.id).replace(/[^A-Za-z0-9_-]/g, '')
      const img = grid.querySelector(`[data-auction="${id}"] .inv-skin-card-img`)
      if (img && url) img.src = url
    })
  }
}

function clickAuction(game, id) {
  if (!Array.isArray(game._auctions)) return
  const a = game._auctions.find((x) => x.id === id)
  if (!a) return
  const name = skinName(a.skinId)
  const me = game._cloudUid
  if (me && a.sellerUid === me) {
    if (_safeStatNumber(a.bids) > 0) game._showHomepageToast(t('ahNoTakeBack'))
    else openDialog(game, 'auctionCancel', { auction: a, name })
    return
  }
  if (me && a.bidderUid === me) {
    game._showHomepageToast(t('ahYouLead', { name }))
    return
  }
  openDialog(game, 'bid', { auction: a, name, min: minNextBid(a), startPrice: minNextBid(a) })
}

// ---- the trade dialog's auction modes -------------------------------------

function paintHours(hours) {
  for (const btn of document.querySelectorAll('.trade-dialog-time')) btn.classList.toggle('active', Number(btn.dataset.hours) === hours)
}

// mode: 'auction' (start one: price + hours), 'bid', 'auctionCancel'.
export function openDialog(game, mode, opts) {
  if (!game.tradeDialog) return
  game._tradeDialogState = { mode, ...opts }
  const priced = mode !== 'auctionCancel'
  game.tradeDialogPriceRow.style.display = priced ? '' : 'none'
  game.tradeDialogFee.style.display = priced ? '' : 'none'
  const timeRow = document.getElementById('trade-dialog-time-row')
  if (timeRow) timeRow.style.display = mode === 'auction' ? '' : 'none'
  game.tradeDialogAction.className = `trade-action-${mode === 'auctionCancel' ? 'cancel' : 'list'}`
  if (mode === 'auction') {
    game._tradeDialogState.hours = DEFAULT_HOURS
    paintHours(DEFAULT_HOURS)
    game.tradeDialogTitle.textContent = t('ahStartTitle', { name: opts.name })
    game.tradeDialogAction.textContent = t('ahStartBtn')
  } else if (mode === 'bid') {
    game.tradeDialogTitle.textContent = t('ahBidTitle', { name: opts.name, seller: String(opts.auction.sellerName || '').slice(0, 24) })
    game.tradeDialogAction.textContent = t('ahBidBtn')
  } else {
    game.tradeDialogTitle.textContent = t('ahCancelTitle', { name: opts.name })
    game.tradeDialogAction.textContent = t('marketCancelBtn')
  }
  if (priced) {
    game.tradeDialogPrice.value = String(opts.startPrice)
    updateDialogFee(game)
  }
  game.tradeDialogAction.disabled = false
  game.tradeDialog.style.display = 'flex'
}

export function isAuctionMode(mode) {
  return mode === 'auction' || mode === 'bid' || mode === 'auctionCancel'
}

export function updateDialogFee(game) {
  const st = game._tradeDialogState
  if (!st) return
  const p = game._tradeDialogPriceValue()
  if (st.mode === 'auction') {
    game.tradeDialogFee.textContent = t('ahStartFee', { h: st.hours || DEFAULT_HOURS })
  } else if (st.mode === 'bid') {
    const held = (game._auctionHeld || {})[st.auction.id] || 0
    const pay = Math.max(0, p - held)
    game.tradeDialogFee.textContent = `${t('ahBidMin', { price: game._formatSkinPrice('coins', st.min) })} · ${t('ahEndsIn', { time: timeLeftText(st.auction.endsAt) })}`
      + (held > 0 ? ` · ${t('ahHeldNote', { price: game._formatSkinPrice('coins', pay) })}` : '')
  }
}

export async function confirmDialog(game, st) {
  if (st.mode === 'auction') await startAuction(game, st.id, game._tradeDialogPriceValue(), st.hours || DEFAULT_HOURS)
  else if (st.mode === 'bid') await placeBid(game, st.auction, game._tradeDialogPriceValue())
  else if (st.mode === 'auctionCancel') await cancelAuction(game, st.auction)
}

// ---- actions ---------------------------------------------------------------

export function openStartDialog(game, id) {
  const e = skinOf(id)
  if (!e?.sell || !(e.count(game) > 0) || _isSkinLocked(game, 'character', id)) return
  openDialog(game, 'auction', { id, name: skinName(id), startPrice: Math.max(1, Math.round((MARKET_PRICES[e.rarity] || 1000) / 2)), min: 1 })
}

export async function startAuction(game, id, price, hours) {
  const e = skinOf(id)
  if (!e?.sell || !(e.count(game) > 0) || _isSkinLocked(game, 'character', id)) return
  const uid = await game._marketUid()
  if (!uid) return
  if (!HOURS.includes(hours)) hours = DEFAULT_HOURS
  // Too many running? Count from a fresh list.
  try {
    const list = await api(game).fetchOpenAuctions()
    if (list.filter((a) => a.sellerUid === uid).length >= MAX_OPEN) {
      game._showHomepageToast(t('ahTooMany', { n: MAX_OPEN }))
      return
    }
  } catch { /* the write below fails too if we're offline */ }
  // Out of the inventory first, back in if the write fails (like the Market).
  await game._removeSkinFromInventory(id)
  game._afterTradeChange()
  try {
    await api(game).createAuction(uid, nick(game), id, Math.max(1, Math.min(MAX_PRICE, Math.floor(price))), Date.now() + hours * 3600000)
    game._showHomepageToast(t('ahStartedToast', { name: skinName(id), h: hours }))
  } catch (err) {
    console.warn('Starting the auction failed', err)
    game._addSkinToInventory(id)
    game._afterTradeChange()
    game._showHomepageToast(limitWords(err, t) || t('marketError'))
  }
  loadAuctions(game)
}

export async function placeBid(game, auction, amount) {
  const min = minNextBid(auction)
  if (amount < min) {
    game._showHomepageToast(t('ahBidTooLow', { price: game._formatSkinPrice('coins', min) }))
    return
  }
  const known = (game._auctionHeld || {})[auction.id] || 0
  if (game.coins < amount - known) {
    try { audioEngine.playUi?.('error') } catch { /* no audio */ }
    game._showHomepageToast(t('skinNeedCoins', { need: Math.ceil(amount - known - game.coins).toLocaleString() }))
    return
  }
  const uid = await game._marketUid()
  if (!uid) return
  let res
  try {
    res = await api(game).placeAuctionBid(auction.id, uid, nick(game), amount, (endsAt) => nextEndsAt(endsAt))
  } catch (err) {
    console.warn('Bidding failed', err)
    game._showHomepageToast(t('marketError'))
    return
  }
  if (!res) {
    game._showHomepageToast(t('ahBidMissed'))
  } else {
    // Only the new part is taken - coins already held here (outbid,
    // not collected yet) count toward this bid.
    const pay = Math.max(0, amount - (Number(res.was) || 0))
    game.coins = Math.max(0, game.coins - pay)
    game._playStats?.countCoins?.('bankOut', 'market', pay)
    game._auctionHeld = { ...(game._auctionHeld || {}), [auction.id]: amount }
    try { audioEngine.playUi?.('buy') } catch { /* no audio */ }
    saveShopProgress(game)
    game._renderCurrencyBar()
    game._showHomepageToast(t('ahBidToast', { name: skinName(auction.skinId), price: game._formatSkinPrice('coins', amount) }))
  }
  loadAuctions(game)
}

export async function cancelAuction(game, auction) {
  const uid = await game._marketUid()
  if (!uid) return
  let done
  try {
    done = await api(game).cancelAuction(auction.id, uid)
  } catch (err) {
    console.warn('Cancel failed', err)
    game._showHomepageToast(t('marketError'))
    return
  }
  if (done && skinOf(done.skinId)) {
    game._addSkinToInventory(done.skinId)
    game._afterTradeChange()
    game._showHomepageToast(t('marketCancelledToast', { name: skinName(done.skinId) }))
  } else if (!done) {
    game._showHomepageToast(t('ahNoTakeBack'))
  }
  loadAuctions(game)
}

// Everything the auctions owe this player: coins back from being outbid,
// skins won, the seller's coins (or the skin back when nobody bid). Runs
// when the Market or Inventory opens; each one pays out exactly once.
export async function collectAuctions(game) {
  if (game._collectingAuctions || !online(game)) return
  game._collectingAuctions = true
  try {
    await game._authReadyPromise
    const uid = game._cloudUid
    if (!uid) return
    const b = api(game)
    const heldNow = {}
    const holds = await b.fetchMyAuctionHolds(uid)
    let changed = false
    for (const h of holds) {
      const got = await b.collectAuctionHold(h.auctionId, uid).catch(() => null)
      if (!got) {
        heldNow[h.auctionId] = _safeStatNumber(h.amount)
        continue
      }
      changed = true
      const name = skinName(got.auction.skinId)
      if (got.kind === 'won') {
        if (skinOf(got.auction.skinId)) game._addSkinToInventory(got.auction.skinId)
        game._showHomepageToast(t('ahWonToast', { name, price: game._formatSkinPrice('coins', got.amount) }))
      } else {
        const back = _safeStatNumber(got.amount)
        game.coins += back
        game._playStats?.countCoins?.('bankIn', 'other', back)
        game._showHomepageToast(t('ahRefundToast', { name, price: game._formatSkinPrice('coins', back) }))
      }
    }
    game._auctionHeld = heldNow
    const mine = await b.fetchMyUnpaidAuctions(uid)
    const now = Date.now()
    for (const a of mine) {
      if (a.status !== 'open' || now < a.endsAt) continue
      const got = await b.collectAuctionAsSeller(a.id, uid).catch(() => null)
      if (!got) continue
      changed = true
      const name = skinName(got.skinId)
      if (_safeStatNumber(got.bids) > 0) {
        const price = _safeStatNumber(got.bid)
        const earned = Math.max(0, price - game._marketFee(price))
        game.coins += earned
        game._playStats?.countCoins?.('bankIn', 'selling', earned)
        game._showHomepageToast(t('ahSoldToast', { name, price: game._formatSkinPrice('coins', earned) }))
      } else {
        if (skinOf(got.skinId)) game._addSkinToInventory(got.skinId)
        game._showHomepageToast(t('ahNoBidsToast', { name }))
      }
    }
    if (changed) game._afterTradeChange()
    renderAuctions(game)
  } catch (err) {
    console.warn('Collecting auctions failed', err)
  } finally {
    game._collectingAuctions = false
  }
}
