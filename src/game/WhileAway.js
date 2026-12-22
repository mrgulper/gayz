// While You Were Away (2026-12-02, second idea list, idea 5). The list
// gave only the name; "don't ask me to choose", so every choice is mine.
//
// Come back to the game after AWAY_MIN_MS or more (a new page load, or
// coming back to a tab left in the background) and a card on the homepage
// says what changed while you were gone - only things that are true:
// - how long you were away,
// - camp crops that finished growing (CampFarm grows in real time),
// - a new Daily Challenge / Zombie Newspaper (a new day), a new Weekly
//   Challenge (a new week), your login streak,
// - one silly line of camp gossip (picked from the time you left),
// - a small gift: GIFT_PER_H coins an hour away, at most GIFT_MAX_H hours
//   (none in Guest Mode). Added when the card opens, so closing the tab
//   with it open never loses it.
//
// The time you were last here is LAST_SEEN_KEY, written when the page
// opens, every SEEN_EVERY_MS while the tab is showing, and when it's
// hidden - never per frame. It's this device's own (CloudMerge's
// DEVICE_ONLY_KEYS). A time in the future (clock moved back) is ignored.
// Loaded lazily from Game.js once the homepage is idle.
import { t } from './i18n.js'
import { FARM_KEY, FARM_GROW_S } from './CampFarm.js'
import { dayKey } from './DailyChallenge.js'
import { _thisWeekStr, saveShopProgress } from './ProgressStore.js'

export const LAST_SEEN_KEY = 'gayz-last-seen'
export const AWAY_MIN_MS = 2 * 3600 * 1000
const SEEN_EVERY_MS = 60 * 1000
export const GIFT_PER_H = 5
export const GIFT_MAX_H = 8
// How long after the homepage is ready the card waits (ms) - after the
// login streak message.
const SHOW_DELAY_MS = 2200
export const GOSSIP_N = 12

function readSeen() {
  try {
    const n = Number(localStorage.getItem(LAST_SEEN_KEY))
    return Number.isFinite(n) && n > 0 ? n : 0
  } catch {
    return 0
  }
}

function writeSeen(ms = Date.now()) {
  try { localStorage.setItem(LAST_SEEN_KEY, String(ms)) } catch { /* storage blocked */ }
}

// Crops planted before `now - grow` are ready. Speed-ups (sprinklers,
// greenhouse glass) only make more of them ready, so this never says too
// many. Saved values are untrusted.
export function readyCrops(now = Date.now()) {
  let raw
  try { raw = JSON.parse(localStorage.getItem(FARM_KEY) || 'null') } catch { raw = null }
  const list = Array.isArray(raw?.plots) ? raw.plots.slice(0, 30) : []
  let n = 0
  for (const p of list) {
    const at = Number(p?.at)
    if (Number.isFinite(at) && at > 0 && at <= now && now - at >= FARM_GROW_S * 1000) n++
  }
  return n
}

// "3d 4h", "5h 12m", "45m".
export function awayText(ms) {
  const mins = Math.max(0, Math.floor(ms / 60000))
  const d = Math.floor(mins / 1440)
  const h = Math.floor((mins % 1440) / 60)
  const m = mins % 60
  const parts = []
  if (d) parts.push(t('wyaD', { n: d }))
  if (h || d) parts.push(t('wyaH', { n: h }))
  if (!d) parts.push(t('wyaM', { n: m }))
  return parts.join(' ')
}

export function giftFor(ms) {
  return Math.min(GIFT_MAX_H, Math.floor(ms / 3600000)) * GIFT_PER_H
}

// What the card says: [{ icon, text }], and the coins it gives.
export function buildReport(game, since, now = Date.now()) {
  const away = now - since
  const lines = []
  const crops = readyCrops(now)
  if (crops > 0) lines.push({ icon: 'crop', text: t('wyaCrops', { n: crops }) })
  const newDay = dayKey(new Date(since)) !== dayKey(new Date(now))
  if (newDay) {
    lines.push({ icon: 'daily', text: t('wyaDaily') })
    lines.push({ icon: 'paper', text: t('wyaPaper') })
  }
  if (_thisWeekStr(new Date(since)) !== _thisWeekStr(new Date(now))) lines.push({ icon: 'weekly', text: t('wyaWeekly') })
  const streak = Math.floor(Number(game.loginStreak?.streak) || 0)
  if (newDay && streak > 0) lines.push({ icon: 'streak', text: t('wyaStreak', { n: streak }) })
  // Same gossip for the same time away, so a reload doesn't reroll it.
  const g = Math.floor(since / 60000) % GOSSIP_N
  lines.push({ icon: 'gossip', text: t('wyaGossip' + g) })
  const coins = game.settings?.guestMode ? 0 : giftFor(away)
  return { away, lines, coins }
}

// Each line's coloured dot (CSS .away-icon-<kind>).
const ICONS = new Set(['crop', 'daily', 'paper', 'weekly', 'streak', 'gossip'])

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

function onHomepage() {
  const menu = document.getElementById('menu')
  if (!menu || getComputedStyle(menu).display === 'none' || document.body.classList.contains('build-mode-on')) return false
  // A panel open (its address isn't "/") or another popup up: not now.
  if (location.pathname !== '/') return false
  return !document.querySelector('#reset-confirm-modal.open, #training-invite-modal.open')
}

export function closeAwayCard() {
  document.getElementById('away-modal')?.classList.remove('open')
}

// Shows the card for time away since `since` and gives the gift.
export function openAwayCard(game, since, now = Date.now()) {
  const report = buildReport(game, since, now)
  // For tests: the coin count just before the gift.
  report.coinsBefore = Number(game.coins) || 0
  game._awayReport = report
  if (report.coins > 0) {
    game.coins = (Number(game.coins) || 0) + report.coins
    game._playStats?.countCoins?.('bankIn', 'rewards', report.coins)
    saveShopProgress(game)
    game._renderCurrencyBar?.()
  }
  let modal = document.getElementById('away-modal')
  if (!modal) {
    modal = document.createElement('div')
    modal.id = 'away-modal'
    modal.setAttribute('role', 'dialog')
    modal.setAttribute('aria-modal', 'true')
    modal.setAttribute('aria-labelledby', 'away-title')
    modal.innerHTML = `<div class="panel-box" id="away-box">
        <h3 id="away-title"></h3>
        <p id="away-time"></p>
        <ul id="away-list"></ul>
        <p id="away-gift"></p>
        <div id="away-actions"><button type="button" id="away-ok-btn" class="settings-reset-btn"></button></div>
      </div>`
    ;(document.getElementById('app') || document.body).appendChild(modal)
    modal.querySelector('#away-ok-btn').addEventListener('click', closeAwayCard)
    // A tap on the dark backdrop closes it too.
    modal.addEventListener('click', (e) => { if (e.target === modal) closeAwayCard() })
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) closeAwayCard()
    })
  }
  modal.querySelector('#away-title').textContent = t('wyaTitle')
  modal.querySelector('#away-time').textContent = t('wyaTime', { time: awayText(report.away) })
  modal.querySelector('#away-list').innerHTML = report.lines
    .map((l) => `<li><span class="away-icon away-icon-${ICONS.has(l.icon) ? l.icon : 'gossip'}" aria-hidden="true"></span><span>${escapeHtml(l.text)}</span></li>`)
    .join('')
  const gift = modal.querySelector('#away-gift')
  gift.textContent = report.coins > 0 ? t('wyaGift', { c: report.coins }) : ''
  gift.style.display = report.coins > 0 ? '' : 'none'
  modal.querySelector('#away-ok-btn').textContent = t('wyaOk')
  modal.classList.add('open')
  modal.querySelector('#away-ok-btn').focus?.()
  return report
}

// Tests keep the card off unless they ask for it (__awayForTests).
function allowed() {
  return !(typeof navigator !== 'undefined' && navigator.webdriver && !window.__awayForTests)
}

// Called once from Game.js. Reads when you were last here, starts keeping
// that time fresh, and shows the card if you were away long enough.
export function startWhileAway(game) {
  if (game._whileAway) return
  game._whileAway = true
  const tryShow = (since) => {
    const now = Date.now()
    if (!since || since > now || now - since < AWAY_MIN_MS || !allowed()) return
    setTimeout(() => {
      // Not over a game that's starting (it showed over the story, 2026-12-21).
      if (onHomepage() && !game.gameStarted && !document.body.classList.contains('goldfog-on')) openAwayCard(game, since)
    }, SHOW_DELAY_MS)
  }
  const since = readSeen()
  writeSeen()
  tryShow(since)
  let hiddenSince = 0
  setInterval(() => {
    if (document.visibilityState === 'visible') writeSeen()
  }, SEEN_EVERY_MS)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      writeSeen()
      hiddenSince = readSeen()
    } else {
      const was = hiddenSince || readSeen()
      hiddenSince = 0
      writeSeen()
      tryShow(was)
    }
  })
  window.addEventListener('pagehide', () => writeSeen())
}
