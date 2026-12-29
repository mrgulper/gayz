// Live settings from the Console's admin controls (2026-11-12, Console
// batch 4): the homepage banner, the event switches (Double Coins, Double
// XP, Horde Night, a Holiday look), maps/builds the Console hid, and this
// player's own ban. Asked from /api/live (api/_lib/admin.js) a moment after
// the page opens, then every LIVE_EVERY_MS and when the tab comes back.
//
// The last answer is kept in localStorage so the next visit starts with
// the right look straight away (homepage first paint = final look). Offline
// or before the first answer, everything is simply off.
//
// Changes fire a 'gayz-live' event on window; the theme, background mood
// and snow listen for it (a Holiday switch shows within a couple of
// minutes on open pages).
//
// Safety switches (2026-11-12, Console "Safety" batch): `off` lists paused
// features (switchedOff(id) - CloudSync/ChatUI check it, the banner shows
// "Paused:" chips) and `maintenance` covers the homepage with a "back
// soon" screen. Neither stops a game already running; servers are also
// closed on the server side (api/_lib/admin.js onlineClosed).
//
// Players (2026-11-12, Console "Players" batch): `mute` is this player's
// chat mute (muteMessage() - ChatUI won't send; the server and Firebase's
// rules also refuse) and `warnings` are messages from the team, shown one
// at a time in a popup with an OK button (renderWarning) on the homepage.
//
// Live events (2026-11-13, Console "Live events" batch): the Console's
// calendar turns events on/off by itself (the server merges it into
// `events`; `ends` says when a calendar-only one stops, so a cached answer
// never shows an event that already ended). `sale` = Market sale (buyers
// pay pct% less: salePrice), `staffMsg` = a popup from the team (once per
// message), `gift` = coins/gems for everyone with the game open (claimed
// once per gift), `mapWeek` = the Console's Map of the Week (HomeExtras).
//
// Gift codes and challenges (2026-11-13): `daily` = Daily Challenge days
// the team edited (handed to DailyChallenge.js), and Settings > Account &
// Data > Redeem a Code asks the server (redeemGiftCode) and adds the
// coins/skins to this save.
//
// Tuning and world drops (2026-11-13): `tuning` = the team's live
// multipliers (tune(id): zombieSpeed, drops, coins, shopPrices,
// homePrices; 1 = normal) until `tuning.until`. `worldDrop` = a world
// event or disaster the team dropped in: every Zombie Survival game
// running before `until` (you alone or a server's host; `who` 'servers'
// = servers only) starts it once (tryWorldDrop). While a game is running
// the page asks every IN_GAME_EVERY_MS so a drop lands within a minute.
import { withToken } from './PlayerIdOwner.js'
import { dateLang, t } from './i18n.js'
import { saveShopProgress, saveSettings } from './Game.js'
import { saveMetaProgress } from './MetaProgress.js'
import { CURRENCIES, cleanAmounts, hasAmounts } from './Currencies.js'
import { pushToCloud } from './CloudSaveUI.js'
import { setDailyOverrides } from './DailyChallenge.js'
import { WORLD_EVENT_KINDS, DISASTER_KINDS, TUNE_LIMITS } from './LiveLists.js'
import { pausedChips } from './PausedModes.js'

const CACHE_KEY = 'gayz-live-config'
const CLOSED_KEY = 'gayz-live-banner-closed'
const LIVE_EVERY_MS = 2 * 60 * 1000
const FIRST_ASK_MS = 1500
const EVENT_IDS = ['doubleCoins', 'doubleXp', 'hordeNight']
export const SWITCH_IDS = ['online', 'chat', 'market', 'sharing', 'gallery', 'leaderboards']
// While maintenance is on, ask more often so the screen goes away soon
// after it ends.
const MAINT_EVERY_MS = 30 * 1000
const OFF_TOAST_GAP_MS = 20 * 1000
// Warning ids this device already pressed OK on (the server is told too,
// but this hides it at once and works offline).
const WARN_SEEN_KEY = 'gayz-warnings-seen'
// Staff messages already popped up / gifts already claimed on this device.
const STAFF_SEEN_KEY = 'gayz-staff-seen'
const GIFTS_GOT_KEY = 'gayz-gifts-got'
// World drops this device already ran.
// Names from the team this device already switched to.
const NAMES_GOT_KEY = 'gayz-names-got'
const DROPS_SEEN_KEY = 'gayz-world-drops-seen'
const IN_GAME_EVERY_MS = 60 * 1000
// Global chat's sender id for a staff message (api/_lib/admin.js STAFF_UID).
export const STAFF_UID = 'gayzTeam'

// Horde Night's extra zombies per wave.
export const HORDE_MULT = 1.5

const EMPTY = { roles: [], myRoles: null, madeAch: [], myAch: [], rewinds: [], myGifts: [], myTakes: [], newName: null, banner: null, motd: null, events: {}, ends: {}, sale: null, staffMsg: null, gift: null, mapWeek: null, daily: {}, hidden: { maps: [], builds: [], players: [] }, ban: null, mute: null, warnings: [], replies: [], idShopBlocked: false, newId: null, off: [], modesOff: [], maintenance: null, poll: null, tuning: null, worldDrop: null }

function readCache() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null')
    return c && typeof c === 'object' ? { ...EMPTY, ...c } : EMPTY
  } catch {
    return EMPTY
  }
}

let config = readCache()
setDailyOverrides(config.daily)
let hiddenSets = { maps: new Set(), builds: new Set(), players: new Set() }
function rebuildHidden() {
  const list = (k) => new Set(Array.isArray(config.hidden?.[k]) ? config.hidden[k].filter((v) => typeof v === 'string') : [])
  hiddenSets = { maps: list('maps'), builds: list('builds'), players: list('players') }
}
rebuildHidden()

// A calendar event that has already ended (the cached answer can be old).
function ended(id) {
  const end = Number(config.ends?.[id]) || 0
  return !!end && end <= Date.now()
}

export function eventOn(id) {
  return config.events?.[id] === true && !ended(id)
}

// 'halloween' | 'christmas' | null
export function holiday() {
  const h = config.events?.holiday
  return (h === 'halloween' || h === 'christmas') && !ended('holiday') ? h : null
}

// Market sale: the percent off right now, or 0.
export function salePct() {
  const s = config.sale
  if (!s || typeof s !== 'object') return 0
  if (Number(s.until) && Number(s.until) <= Date.now()) return 0
  const p = Number(s.pct)
  return p > 0 && p < 100 ? p : 0
}

// What a buyer pays for a Market listing of `price` right now: the sale
// and the Homepage Prices tuning (the seller is still paid the full price).
export function salePrice(price) {
  const p = salePct()
  const m = tune('homePrices')
  return p || m !== 1 ? Math.max(1, Math.round(price * m * (100 - p) / 100)) : price
}

// The Console's Map of the Week: { code, title, by } or null (automatic).
export function mapWeekPin() {
  const m = config.mapWeek
  return m && typeof m === 'object' && /^[A-Z0-9]{6}$/.test(m.code || '') ? m : null
}

// The date seasonal looks should go by: a day inside the Holiday switch's
// season (same time of day) while it's on, else the real date.
export function holidayDate(now = new Date()) {
  const h = holiday()
  if (!h) return now
  const d = new Date(now)
  d.setMonth(h === 'halloween' ? 9 : 11, h === 'halloween' ? 25 : 20)
  return d
}

// A live tuning multiplier ('zombieSpeed' | 'drops' | 'coins' |
// 'shopPrices' | 'homePrices'): 1 unless the team changed it and it
// hasn't run out.
export function tune(id) {
  const tu = config.tuning
  const lim = TUNE_LIMITS[id]
  if (!lim || !tu || typeof tu !== 'object') return 1
  if (Number(tu.until) && Number(tu.until) <= Date.now()) return 1
  const v = Number(tu[id])
  return Number.isFinite(v) ? Math.max(lim[0], Math.min(lim[1], v)) : 1
}

// Coins multiplier from the Double Coins switch and the Coins tuning.
export function coinMult() {
  return (eventOn('doubleCoins') ? 2 : 1) * tune('coins')
}

// The gem skin's price with the Homepage Prices tuning.
export function shopSkinPrice(base) {
  return Math.max(1, Math.round(base * tune('homePrices')))
}

// XP and quest/daily rewards multiplier from the Double XP switch.
export function rewardMult() {
  return eventOn('doubleXp') ? 2 : 1
}

export function hordeMult() {
  return eventOn('hordeNight') ? HORDE_MULT : 1
}

// A map/build the team hid ('map' code, or 'build' id), or an account
// ('player' uid) left out of every leaderboard list (a cheated score).
export function isHidden(kind, id) {
  return ({ map: hiddenSets.maps, build: hiddenSets.builds, player: hiddenSets.players }[kind] || hiddenSets.builds).has(id)
}
export function hiddenPlayerCount() {
  return hiddenSets.players.size
}

// A paused feature ('online' | 'chat' | 'market' | 'sharing' | 'gallery'
// | 'leaderboards').
export function featureOff(id) {
  return Array.isArray(config.off) && config.off.includes(id)
}

// Paused game modes and minigames (PausedModes.js has the rest). Without
// internet nothing is: nobody could tell that player it's fixed.
export function modesOff() {
  return Array.isArray(config.modesOff) && navigator.onLine !== false ? config.modesOff : []
}

export function switchedOffText(id) {
  return t('liveSwitchedOff', { what: t(`liveFeature_${id}`) })
}

let liveGame = null
const lastOffToast = {}
// For an action the player just pressed (send, buy, share...): true when
// that feature is paused, after saying so. `quiet` (lists that load by
// themselves) skips the message - the banner's "Paused:" chips explain.
// The message waits a moment so it lands after the caller's own "couldn't
// ..." toast instead of being replaced by it.
export function switchedOff(id, { quiet = false } = {}) {
  if (!featureOff(id)) return false
  const now = Date.now()
  if (!quiet && liveGame && !(now - (lastOffToast[id] || 0) < OFF_TOAST_GAP_MS)) {
    lastOffToast[id] = now
    setTimeout(() => liveGame?._showHomepageToast?.(switchedOffText(id)), 300)
  }
  return true
}

// The error CloudSync throws for a paused feature.
export function switchedOffError(id) {
  const err = new Error(`switched-off:${id}`)
  err.code = 'switched-off'
  return err
}

// The team's quick poll: { id, q, options, until } or null (PlayerVoice.js
// shows it).
export function currentPoll() {
  const p = config.poll
  if (!p || typeof p !== 'object' || !p.id || !p.q || !Array.isArray(p.options) || p.options.length < 2) return null
  return Number(p.until) && Number(p.until) <= Date.now() ? null : p
}

// Maintenance: { text, at } or null.
export function maintenance() {
  return config.maintenance && typeof config.maintenance === 'object' ? config.maintenance : null
}

// This player's ban: null, or { until (0 = forever), reason, kick }.
export function currentBan() {
  const b = config.ban
  if (!b) return null
  if (b.until && b.until <= Date.now()) return null
  return b
}

// The "you're banned" words, or null.
export function banMessage() {
  const b = currentBan()
  if (!b) return null
  if (!b.until) return t('liveBannedForever')
  return t('liveBannedUntil', { when: new Date(b.until).toLocaleString(dateLang(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) })
}

// This player's chat mute from the Console: null, or { until (0 = forever) }.
export function currentMute() {
  const m = config.mute
  if (!m) return null
  if (m.until && m.until <= Date.now()) return null
  return m
}

// The "you're muted" words, or null.
export function muteMessage() {
  const m = currentMute()
  if (!m) return null
  if (!m.until) return t('liveMutedForever')
  return t('liveMutedUntil', { when: new Date(m.until).toLocaleString(dateLang(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) })
}

export function liveApi() {
  if (typeof window !== 'undefined' && window.__liveConfigForTests) return window.__liveConfigForTests
  return async (body) => {
    const res = await fetch('/api/live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json().catch(() => null)
    if (!res.ok || !data) throw new Error(data?.error || `http-${res.status}`)
    return data
  }
}

// Something small about me the server should know; trouble is ignored.
async function forMe(game, body) {
  await liveApi()({ ...body, pid: game?.settings?.playerId, ...(await withToken(game)) }).catch(() => {})
}

// Player roles (Roles.js): everyone's shown badges, and my own record.
export function liveRoles() {
  return Array.isArray(config.roles) ? config.roles : []
}
export function myLiveRoles() {
  return config.myRoles && typeof config.myRoles === 'object' ? config.myRoles : null
}
// Picked by the team to try the test site (StaffPage.js)?
export function testPicked() {
  return config.testPick === true
}
// Any other /api/live call (the Staff page, badges).
export function liveCall(body) {
  return liveApi()(body)
}

// A Report from chat's name popup (ChatUI.showPlayerIdPopup).
export async function reportPlayer(game, { target, targetName, where, text }) {
  return liveApi()({ action: 'report', target, targetName, where, text, by: game.settings.playerId, byName: game.settings.nickname || '', ...(await withToken(game)) })
}

// A world event or disaster the team dropped in: started once in a
// running Zombie Survival game (alone, or as a server's host - the others
// see it through the host). An event that can't happen here (no sea for
// the pirate ship, daytime for the haunted house...) becomes another
// world event that can.
export function tryWorldDrop(game) {
  const d = config.worldDrop
  if (!d || !d.id || !d.kind || embedded() || !game) return false
  if (!(Number(d.until) > Date.now())) return false
  const s = game.buildMode?.survival
  if (!s?.active || !s.events) return false
  if (readList(DROPS_SEEN_KEY).includes(d.id)) return false
  const onServer = !!s.net
  if (d.who === 'servers' && !onServer) return false
  addToList(DROPS_SEEN_KEY, d.id)
  if (onServer && !s.net.isHost) return false
  const all = [...WORLD_EVENT_KINDS, ...DISASTER_KINDS]
  const kind = d.kind === 'random' ? all[Math.floor(Math.random() * all.length)] : d.kind
  let ok = false
  if (DISASTER_KINDS.includes(kind)) {
    const dis = game.buildMode.sky?.disasters
    if (dis) {
      dis.start(kind)
      ok = !!dis.active
    }
  } else if (WORLD_EVENT_KINDS.includes(kind)) ok = s.events.start(kind)
  // Plan B: another world event that can happen here.
  for (const k of [...WORLD_EVENT_KINDS].sort(() => Math.random() - 0.5)) {
    if (ok) break
    ok = s.events.start(k)
  }
  if (ok) s._message?.(t('liveWorldDrop'), 4)
  return ok
}

function apply(next, game) {
  const before = JSON.stringify(config)
  config = { ...EMPTY, ...next }
  setDailyOverrides(config.daily)
  rebuildHidden()
  if (JSON.stringify(config) === before) return
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(config))
  } catch { /* full or blocked - the next answer still applies */ }
  renderLiveBanner(game)
  renderMaintenance(game)
  renderWarning(game)
  showStaffMsg(game)
  claimGift(game)
  claimMyGifts(game)
  tryWorldDrop(game)
  applyNewId(game)
  window.dispatchEvent(new Event('gayz-live'))
}

function readList(key) {
  try {
    const list = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function addToList(key, id) {
  try {
    localStorage.setItem(key, JSON.stringify([...readList(key), id].slice(-30)))
  } catch { /* blocked - may show once more next visit */ }
}

// A staff message: one toast per message (on the homepage or mid-game),
// never in the Console preview.
export function showStaffMsg(game) {
  const m = config.staffMsg
  if (!m || !m.id || !m.text || embedded() || !game) return
  if (readList(STAFF_SEEN_KEY).includes(m.id)) return
  addToList(STAFF_SEEN_KEY, m.id)
  game._showHomepageToast?.(t('liveStaffMsg', { text: m.text }))
}

// Adds (sign 1) or takes (sign -1) every currency in `g`, never below 0,
// and saves. Answers what really changed, in the player's words:
// "500 coins + 3 gems" ('' = nothing).
function moveCurrencies(game, g, sign) {
  const amounts = cleanAmounts(g)
  const words = []
  let meta = false
  for (const c of CURRENCIES) {
    if (!amounts[c.id]) continue
    const purse = c.meta ? game.metaProgress : game
    if (!purse) continue
    const key = c.meta || c.id
    const had = Math.max(0, Number(purse[key]) || 0)
    const now = Math.max(0, had + sign * amounts[c.id])
    purse[key] = now
    if (c.meta) meta = true
    const n = Math.round(Math.abs(now - had))
    if (n) words.push(t(c.amount, { n: n.toLocaleString() }))
  }
  if (sign > 0) game._playStats?.countCoins?.('bankIn', 'gifts', amounts.coins)
  if (meta) saveMetaProgress(game.metaProgress)
  saveShopProgress(game)
  game._renderCurrencyBar?.()
  return words.join(' + ')
}

// A surprise gift: added once per gift (this device's list), with
// confetti. Not in the Console preview.
export function claimGift(game) {
  const g = config.gift
  if (!g || !g.id || embedded() || !game) return
  if (Number(g.until) && Number(g.until) <= Date.now()) return
  if (readList(GIFTS_GOT_KEY).includes(g.id)) return
  if (!hasAmounts(cleanAmounts(g))) return
  addToList(GIFTS_GOT_KEY, g.id)
  const what = moveCurrencies(game, g, 1)
  game._fireConfetti?.()
  game._showHomepageToast?.(g.text ? t('liveGiftGotNote', { what, text: g.text }) : t('liveGiftGot', { what }))
}

// A gift from the owner for this player alone (OwnerPowers.js in a
// server, or left for this Player ID): currencies and skins added to the
// save, with confetti. key: the toast's words.
export function receiveGift(game, g, key = 'ownerGiftGot') {
  if (!game || !g) return
  const skins = (Array.isArray(g.skins) ? g.skins : []).filter((id) => typeof id === 'string').slice(0, 5)
  if (!hasAmounts(cleanAmounts(g)) && !skins.length) return
  const money = moveCurrencies(game, g, 1)
  for (const id of skins) game._addSkinToInventory?.(id)
  if (game._afterTradeChange) game._afterTradeChange()
  else saveShopProgress(game)
  game._fireConfetti?.()
  const what = [money, skins.length ? t('redeemCodeSkins', { n: skins.length }) : ''].filter(Boolean).join(' + ')
  const text = typeof g.text === 'string' ? g.text.slice(0, 120) : ''
  game._showHomepageToast?.(t(key, { what }) + (text ? ` ${text}` : ''))
}

// The owner's own achievements (MadeAchievements.js): the list, and the
// ones given to me.
export function liveMadeAch() {
  return { list: Array.isArray(config.madeAch) ? config.madeAch : [], mine: Array.isArray(config.myAch) ? config.myAch : [] }
}

// One of them was earned: its prize from the server (once per Player ID).
// Resolves true when it needn't be asked for again.
export async function claimMadeAchPrize(game, id) {
  if (embedded() || !game?.settings?.playerId) return false
  try {
    const res = await liveApi()({ action: 'claimAch', pid: game.settings.playerId, id, ...(await withToken(game)) })
    if (res?.ok) receiveGift(game, res, 'madeAchPrize')
    return !!res?.ok || ['already', 'none', 'over'].includes(res?.error)
  } catch {
    return false
  }
}

// The team took currency away (2026-12-18): says what really went.
function loseCurrency(game, g) {
  const what = moveCurrencies(game, g, -1)
  if (game._afterTradeChange) game._afterTradeChange()
  if (!what) return
  const text = typeof g.text === 'string' ? g.text.slice(0, 120) : ''
  game._showHomepageToast?.(t('liveTaken', { what }) + (text ? ` ${text}` : ''))
}

// Gifts (and takes) the team left for this Player ID: each picked up once (the server
// takes it off the list as it hands it over). Not in the owner's preview.
const claiming = new Set()
function claimMyGifts(game) {
  if (embedded() || !game?.settings?.playerId) return
  for (const g of [...(config.myGifts || []), ...(config.myTakes || [])]) {
    if (!g?.id || claiming.has(g.id)) continue
    claiming.add(g.id)
    withToken(game).then((tok) => liveApi()({ action: 'claimGift', pid: game.settings.playerId, id: g.id, ...tok }))
      .then((res) => {
        if (res?.ok && res.take === true) loseCurrency(game, res)
        else if (res?.ok) receiveGift(game, res, 'ownerGiftGot')
      })
      .catch(() => claiming.delete(g.id))
  }
}

// Settings > Redeem a Code. The server checks the code (each player once,
// uses left, not ended, a few wrong guesses an hour); this adds what it
// gives. Returns { ok, msg } (msg = the toast text).
const REDEEM_ERRORS = { unknown: 'redeemCodeUnknown', ended: 'redeemCodeEnded', 'used-up': 'redeemCodeUsedUp', already: 'redeemCodeAlready', 'too-many-tries': 'redeemCodeTooMany', 'sign-in': 'redeemCodeSignIn', 'guests-full': 'redeemCodeGuestsFull' }
export async function redeemGiftCode(game, code) {
  const clean = String(code || '').trim().toUpperCase().replace(/[\s-]/g, '')
  if (!clean) return { ok: false, msg: t('redeemCodeEmpty') }
  let res
  try {
    res = await liveApi()({ action: 'redeem', pid: game.settings?.playerId, code: clean, ...(await withToken(game)) })
  } catch {
    return { ok: false, msg: t('redeemCodeOffline') }
  }
  if (!res?.ok) return { ok: false, msg: t(REDEEM_ERRORS[res?.error] || 'redeemCodeUnknown') }
  const coins = Math.max(0, Math.floor(Number(res.coins) || 0))
  const skins = (Array.isArray(res.skins) ? res.skins : []).filter((id) => typeof id === 'string')
  game.coins = (game.coins || 0) + coins
  game._playStats?.countCoins?.('bankIn', 'gifts', coins)
  for (const id of skins) game._addSkinToInventory?.(id)
  if (game._afterTradeChange) game._afterTradeChange()
  else saveShopProgress(game)
  game._fireConfetti?.()
  const what = [coins ? t('liveGiftCoins', { n: coins.toLocaleString() }) : '', skins.length ? t('redeemCodeSkins', { n: skins.length }) : ''].filter(Boolean).join(' + ')
  return { ok: true, msg: t('redeemCodeGot', { what }) }
}

function wireRedeemBox(game) {
  const input = document.getElementById('redeem-code-input')
  const btn = document.getElementById('redeem-code-btn')
  if (!input || !btn) return
  const go = async () => {
    if (btn.disabled) return
    btn.disabled = true
    try {
      const { ok, msg } = await redeemGiftCode(game, input.value)
      game._showHomepageToast?.(msg)
      if (ok) input.value = ''
    } finally {
      btn.disabled = false
    }
  }
  btn.addEventListener('click', go)
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') go()
  })
}

let lastAskAt = 0
// The Shop asks fresh before selling a custom Player ID (ShopIdentity.js):
// true = this player is banned or was warned in the last 30 days.
// Throws when the server can't be reached.
export async function checkIdShopBlocked(game) {
  lastAskAt = Date.now()
  apply(await liveApi()({ pid: game.settings?.playerId, ...(await withToken(game)) }), game)
  return config.idShopBlocked === true
}

// The team changed this player's Player ID (2026-11-15): switch to it,
// like buying one in the Shop, then ask again so the new ID's own
// ban/mute/warnings apply.
function applyNewId(game) {
  const id = config.newId
  if (typeof id !== 'string' || !/^[A-Z0-9]{5,10}$/.test(id) || embedded() || !game?.settings) return
  if (id === game.settings.playerId) return
  game.settings.playerId = id
  saveSettings(game.settings)
  game._renderPlayerTag?.()
  game._pushOnlineStats?.()
  game._showHomepageToast?.(t('liveIdChanged', { id }))
  setTimeout(() => ask(game), 0)
}

// The team gave this player a new name (2026-12-18). Each device switches
// once; a locked name is also put back whenever it drifted (an old save
// or imported settings), so this runs on every answer, not just new ones.
function applyNewName(game) {
  const n = config.newName
  if (!n || typeof n.name !== 'string' || !n.name || !n.id || embedded() || !game?.settings) return
  const first = !readList(NAMES_GOT_KEY).includes(n.id)
  if (!first && !n.lock) return
  if (first) addToList(NAMES_GOT_KEY, n.id)
  if (game.settings.nickname === n.name) return
  game.settings.nickname = n.name.slice(0, 16)
  saveSettings(game.settings)
  game._renderPlayerTag?.()
  game._pushOnlineStats?.()
  for (const id of ['nickname-input', 'shop-name-input']) {
    const input = document.getElementById(id)
    if (input) input.value = game.settings.nickname
  }
  if (first) game._showHomepageToast?.(t('liveNameChanged', { name: game.settings.nickname }))
}

// The team locked this player's name (ShopIdentity.buyNameChange asks).
export function nameLocked() {
  return config.newName?.lock === true
}

// The player bought another name: the team's (unlocked) one is done, so
// their other devices don't put it back.
export function tellOwnName(game) {
  if (!config.newName || config.newName.lock || embedded()) return
  config = { ...config, newName: null }
  forMe(game, { action: 'ownName' })
}

async function ask(game) {
  lastAskAt = Date.now()
  try {
    apply(await liveApi()({ pid: game.settings?.playerId, ...(await withToken(game)) }), game)
    applyNewName(game)
  } catch { /* offline or no server (local dev) - keep what we had */ }
}

// The banner and the "live now" event chips, bottom middle of the homepage.
export function renderLiveBanner(game) {
  const el = document.getElementById('live-banner')
  if (!el) return
  const b = config.banner && (!config.banner.until || config.banner.until > Date.now()) ? config.banner : null
  let closed = null
  try {
    closed = localStorage.getItem(CLOSED_KEY)
  } catch { /* blocked */ }
  const showText = !!b && String(b.id) !== closed
  const chips = EVENT_IDS.filter(eventOn).map((id) => t(`liveEvent_${id}`))
  if (holiday()) chips.push(t(`liveEvent_${holiday()}`))
  if (salePct()) chips.push(t('liveEvent_sale', { pct: salePct() }))
  const paused = [...SWITCH_IDS.filter(featureOff).map((id) => t(`liveFeature_${id}`)), ...pausedChips()]
  el.dataset.style = b?.style || 'info'
  const text = el.querySelector('.live-banner-text')
  const chipsEl = el.querySelector('.live-banner-chips')
  text.textContent = showText ? b.text : ''
  text.hidden = !showText
  el.querySelector('.live-banner-close').hidden = !showText
  chipsEl.textContent = ''
  const addChips = (labelKey, list, extraClass) => {
    if (!list.length) return
    const label = document.createElement('span')
    label.className = 'live-banner-label'
    label.textContent = t(labelKey)
    chipsEl.appendChild(label)
    for (const c of list) {
      const chip = document.createElement('span')
      chip.className = `live-banner-chip${extraClass}`
      chip.textContent = c
      chipsEl.appendChild(chip)
    }
  }
  addChips('liveEventsOn', chips, '')
  addChips('livePausedNow', paused, ' paused')
  const anyChips = chips.length + paused.length > 0
  chipsEl.hidden = !anyChips
  el.hidden = !showText && !anyChips
  renderMotd(el)
  if (game && !el._bound) {
    el._bound = true
    el.querySelector('.live-banner-close').addEventListener('click', () => {
      try {
        localStorage.setItem(CLOSED_KEY, String(config.banner?.id || ''))
      } catch { /* blocked */ }
      renderLiveBanner(game)
    })
  }
}

// The Message of the day (2026-11-26): a quiet line just above the banner
// spot (or in its place when there's no banner). The server picks today's
// line; it can't be closed.
function renderMotd(bannerEl) {
  const line = document.getElementById('motd-line')
  if (!line) return
  const text = typeof config.motd === 'string' ? config.motd : ''
  line.textContent = text
  line.hidden = !text
  const lift = bannerEl.hidden ? 0 : bannerEl.offsetHeight + 8
  line.style.setProperty('--motd-lift', `${lift}px`)
}

// Inside the Console's preview (an iframe) the screen never shows, so the
// homepage can still be edited during maintenance.
function embedded() {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

// The "back soon" screen over the homepage. Only on the homepage: a game
// already running carries on (it gets one heads-up toast) and meets the
// screen when it goes back to the homepage.
export function renderMaintenance(game) {
  const m = maintenance()
  const onHome = !game?.menu || game.menu.style.display !== 'none'
  let el = document.getElementById('maintenance-screen')
  const show = !!m && onHome && !embedded()
  if (!show) {
    if (el) el.hidden = true
    if (!m) {
      if (game) game._maintWarned = false
    } else if (!onHome && game && !game._maintWarned) {
      game._maintWarned = true
      game._showHomepageToast?.(t('maintenanceSoon'))
    }
    return
  }
  if (!el) {
    el = document.createElement('div')
    el.id = 'maintenance-screen'
    el.setAttribute('role', 'alertdialog')
    el.setAttribute('aria-modal', 'true')
    el.innerHTML = '<div class="maintenance-card"><h2 class="maintenance-title"></h2><p class="maintenance-text"></p><p class="maintenance-note"></p></div>'
    document.body.appendChild(el)
  }
  el.querySelector('.maintenance-title').textContent = t('maintenanceTitle')
  const text = el.querySelector('.maintenance-text')
  text.textContent = m.text || ''
  text.hidden = !m.text
  el.querySelector('.maintenance-note').textContent = t('maintenanceNote')
  el.hidden = false
}

function seenWarnings() {
  try {
    const list = JSON.parse(localStorage.getItem(WARN_SEEN_KEY) || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

const REPLY_SEEN_KEY = 'gayz-replies-seen'
const REWIND_SEEN_KEY = 'gayz-rewinds-seen'
const REPLY_TPLS = ['thanks', 'added', 'working', 'fixed', 'more', 'cant']
function seenReplies() {
  try {
    const list = JSON.parse(localStorage.getItem(REPLY_SEEN_KEY) || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

// A warning from the team, or the team's answer to this player's feedback
// ("Staff replied", 2026-11-26), or "your save went back to an earlier day"
// (2026-12-18): a popup the player has to press OK on,
// one at a time, warnings first, oldest first. Only on the homepage (a
// running game isn't interrupted; it shows when they get back), never in
// the Console preview and never over the maintenance screen.
export function renderWarning(game) {
  const seen = seenWarnings()
  const seenR = seenReplies()
  const w = (Array.isArray(config.warnings) ? config.warnings : []).find((x) => x && x.id && !seen.includes(x.id))
  const r = w ? null : (Array.isArray(config.replies) ? config.replies : []).find((x) => x && x.id && !seenR.includes(x.id))
  const seenB = readList(REWIND_SEEN_KEY)
  const b = w || r ? null : (Array.isArray(config.rewinds) ? config.rewinds : []).find((x) => x && x.id && !seenB.includes(x.id))
  const onHome = !game?.menu || game.menu.style.display !== 'none'
  const maintEl = document.getElementById('maintenance-screen')
  const maintUp = !!maintEl && !maintEl.hidden
  let el = document.getElementById('warning-screen')
  if ((!w && !r && !b) || !onHome || maintUp || embedded()) {
    if (el) el.hidden = true
    return
  }
  if (!el) {
    el = document.createElement('div')
    el.id = 'warning-screen'
    el.setAttribute('role', 'alertdialog')
    el.setAttribute('aria-modal', 'true')
    el.innerHTML = '<div class="maintenance-card warning-card"><h2 class="maintenance-title"></h2><p class="reply-orig"></p><p class="maintenance-text"></p><button type="button" class="warning-ok"></button></div>'
    document.body.appendChild(el)
    el.querySelector('.warning-ok').addEventListener('click', () => {
      const id = el.dataset.id
      if (!id) return
      if (el.dataset.kind === 'rewind') {
        addToList(REWIND_SEEN_KEY, id)
        forMe(game, { action: 'seenRewind', id })
        renderWarning(game)
        // This page may still show the save from before: fetch the online
        // one (it reloads only if something is different).
        if (game?._cloudUid) pushToCloud(game, true)
        return
      }
      const reply = el.dataset.kind === 'reply'
      try {
        const key = reply ? REPLY_SEEN_KEY : WARN_SEEN_KEY
        localStorage.setItem(key, JSON.stringify([...(reply ? seenReplies() : seenWarnings()), id].slice(-50)))
      } catch { /* blocked - the server's "seen" still hides it next time */ }
      forMe(game, { action: reply ? 'seenReply' : 'seenWarning', id })
      renderWarning(game)
    })
  }
  const orig = el.querySelector('.reply-orig')
  if (w) {
    el.dataset.id = w.id
    el.dataset.kind = 'warning'
    el.querySelector('.maintenance-title').textContent = t('warningTitle')
    el.querySelector('.maintenance-text').textContent = w.text
    orig.hidden = true
    el.querySelector('.warning-ok').textContent = t('warningOk')
  } else if (b) {
    el.dataset.id = b.id
    el.dataset.kind = 'rewind'
    el.querySelector('.maintenance-title').textContent = t('saveRewindTitle')
    const day = new Date(Number(b.day) || 0).toLocaleString(dateLang(), { dateStyle: 'medium', timeStyle: 'short' })
    el.querySelector('.maintenance-text').textContent = [t('saveRewindText', { day }), b.text || ''].filter(Boolean).join('\n\n')
    orig.hidden = true
    el.querySelector('.warning-ok').textContent = t('warningOk')
  } else {
    el.dataset.id = r.id
    el.dataset.kind = 'reply'
    el.querySelector('.maintenance-title').textContent = t('staffReplyTitle')
    orig.textContent = r.orig ? t('staffReplyYouSaid', { text: r.orig }) : ''
    orig.hidden = !r.orig
    const tpl = REPLY_TPLS.includes(r.tpl) ? t(`staffReplyTpl_${r.tpl}`) : ''
    el.querySelector('.maintenance-text').textContent = [tpl, r.text || ''].filter(Boolean).join('\n\n')
    el.querySelector('.warning-ok').textContent = t('staffReplyOk')
  }
  el.hidden = false
}

// From main.js once the game exists.
export function startLiveConfig(game) {
  liveGame = game
  wireRedeemBox(game)
  renderLiveBanner(game)
  renderMaintenance(game)
  renderWarning(game)
  // A ban carried over from the last visit: say so once.
  const shownBan = () => {
    const msg = banMessage()
    if (msg && !game._liveBanShown) {
      game._liveBanShown = true
      game._showHomepageToast?.(msg)
    }
  }
  window.addEventListener('gayz-live', shownBan)
  // The Holiday switch moves the Auto background mood's season too.
  window.addEventListener('gayz-live', () => game._applyBgMood?.())
  // Tests: set window.__liveConfigForTests (a fake /api/live), then
  // await game.__liveAsk().
  game.__liveAsk = () => ask(game)
  game.__liveSwitchedOff = switchedOff
  game.__liveTune = tune
  game.__liveSalePrice = salePrice
  setTimeout(() => ask(game), FIRST_ASK_MS)
  setInterval(() => {
    if (document.visibilityState === 'visible') ask(game)
  }, LIVE_EVERY_MS)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') ask(game)
  })
  // A timed banner goes away by itself.
  setInterval(() => renderLiveBanner(game), 60 * 1000)
  // Maintenance: ask more often while it's on, and put the screen up when
  // a running game goes back to the homepage.
  setInterval(() => {
    // A warning waiting for the homepage (a game just ended).
    if (config.warnings?.length || config.replies?.length || config.rewinds?.length) renderWarning(game)
    // In a running game: a world drop that came while on the homepage,
    // and asking more often so a new one lands within a minute.
    if (game.buildMode?.survival?.active) {
      if (config.worldDrop) tryWorldDrop(game)
      if (document.visibilityState === 'visible' && Date.now() - lastAskAt >= IN_GAME_EVERY_MS) ask(game)
    }
    if (!maintenance()) return
    renderMaintenance(game)
    if (document.visibilityState === 'visible' && Date.now() - (game._maintAskedAt || 0) >= MAINT_EVERY_MS) {
      game._maintAskedAt = Date.now()
      ask(game)
    }
  }, 3000)
}
