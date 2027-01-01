// Homepage extras (2026-10-31, Gaymi: "add everything you just said"):
// small cards with Map of the Week and the World Goal. (2026-11-22, Gaymi:
// the tip of the day removed for good.)
// (2026-11-22, Gaymi: Last Run and Invite a friend removed for good.) Two layouts to compare (Settings > General > Homepage >
// Homepage Extras Layout): "cards" puts them in the bottom corners,
// "panel" puts them all in a Today panel behind one button.
//
// Also here: the Continue / New here? tags on the Play button, a tap on
// your character plays an emote, a zombie that now and then peeks in from
// the side, and winter snow in December.
//
// Everything reads data the game already keeps (careerStats, runHistory,
// the saved run); only the top 3 goes online, once, a few
// seconds after the homepage is ready, so it never slows the first paint.
import { renderSurpriseTag } from './HubSearch.js'
import { t } from './i18n.js'
import { holidayDate, isHidden, mapWeekPin } from './LiveConfig.js'
import { _escapeHtml, _safeStatNumber, saveSettings, saveCareerStats, saveShopProgress, FRIEND_OFFLINE_THRESHOLD_MS, _thisWeekStr, _daysUntilWeekReset } from './Game.js'
import { getWorldGoal, worldGoalForWeek, loadWorldGoalPending, myWorldGoalPart, worldGoalClaimed, worldGoalRewardReady, claimWorldGoalReward, ownedWorldGoalRewards, WORLD_GOAL_COINS } from './WorldGoal.js'
import { cosmeticName } from './Cosmetics.js'
import { EMOTES } from './Emotes.js'
import { maybeInviteToTraining } from './TrainingEntry.js'
import { currentTier } from './HomeUnlocks.js'
import { storyCardHtml, outbreakCardHtml, loadWorldNews, openWorldNews, claimOutbreakCoins, bindWorldNews } from './WorldNewsUI.js'
import { MAPWEEK_GEMS, isMyMapWeek, mapWeekPrizeClaimed, claimMapWeekPrize } from './CreatorRewards.js'

const SAVED_RUN_KEY = 'gayz-play-saved-run' // BuildSurvival.SAVED_RUN_KEY
// How long after the homepage is ready the online count and Map of the
// Week are first looked up (Firebase loads then, not at startup).
const LOAD_DELAY_MS = 5000
const PEEK_MIN_MS = 45000
const PEEK_MAX_MS = 90000
const PEEK_SHOW_MS = 2600

// The card ids, in the order the Today panel lists them. In the cards
// layout the first two sit bottom-left, the rest bottom-right.
// (2026-11-07) The birthday card leads the left stack on your Tazbot.io
// birthday; Map of the Week leads the right one once a map is found.
// (2026-11-22) The World Goal card (WorldGoal.js) sits bottom-left, where
// the tip of the day was, in the coins bar's pink look (08-homepage.css).
const LEFT_CARDS = ['birthday', 'worldgoal']
// (2026-11-19, Gaymi: Top players card removed from the homepage.)
// (2026-12-14) The Weekly Story and World Outbreak cards (WorldNewsUI.js)
// sit under Map of the Week.
const RIGHT_CARDS = ['mapweek', 'story', 'outbreak']

// Players online now (in the clock's pill): refreshed this often, only while
// the homepage itself is on screen. Kept slow on purpose - the database's
// free plan has a daily read limit (it ran out on 2026-11-07).
const ONLINE_REFRESH_MS = 5 * 60 * 1000
// Map of the Week: the most liked Community Map shared in the last 7 days
// (or the most liked of all when none is that new). Remembered on this
// device for MAPWEEK_CACHE_MS (localStorage): the lookup reads up to 30
// shared maps, so it mustn't run on every visit.
const MAPWEEK_CACHE_KEY = 'gayz-home-mapweek'
const MAPWEEK_CACHE_MS = 12 * 60 * 60 * 1000
// World Goal: the world's count is read a few seconds after the homepage
// is ready, then again at most every WORLDGOAL_REFRESH_MS while it stays
// up (getWorldGoal also caches each read for 10 minutes on this device).
const WORLDGOAL_REFRESH_MS = 10 * 60 * 1000
const WEEK_BACK_MS = 7 * 24 * 60 * 60 * 1000
// A picture bigger than this isn't kept in the cache (the card shows none).
const MAPWEEK_CACHE_IMAGE_MAX = 150000
const MAPWEEK_RETRY_MS = 30 * 60 * 1000
export const MAPWEEK_DAYS = 7
const WEEK_MS = MAPWEEK_DAYS * 24 * 60 * 60 * 1000
const MAP_CODE_RE = /^[A-Z0-9]{6}$/
const IMAGE_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/
// Tazbot.io birthday gift: this many coins per year survived, once a year.
export const BIRTHDAY_COINS_PER_YEAR = 100

// Whole years since your first run, if today is its yearly date (and at
// least a year has passed), else 0. Feb 29 starts celebrate on Feb 28 in
// other years.
export function birthdayYears(firstPlayedDate, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(firstPlayedDate || ''))
  if (!m) return 0
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const leap = (yr) => (yr % 4 === 0 && yr % 100 !== 0) || yr % 400 === 0
  const day = mo === 2 && d === 29 && !leap(now.getFullYear()) ? 28 : d
  if (now.getMonth() + 1 !== mo || now.getDate() !== day) return 0
  return Math.max(0, now.getFullYear() - y)
}

// The pick from a list of shared maps (untrusted), or null. Never
// one the team hid, also from an older cached list. `pin`
// is the Console's own pick ({ code, title, by }, LiveConfig.mapWeekPin):
// its shared map when it's in the list, else its words.
export function pickMapOfWeek(posts, now = Date.now(), pin = null) {
  const n = (v) => Math.max(0, Math.floor(Number(v) || 0))
  const ok = (Array.isArray(posts) ? posts : []).filter((p) => p && MAP_CODE_RE.test(p.mapCode || '') && !isHidden('map', p.mapCode))
  const byLikes = (a, b) => n(b.likes) - n(a.likes) || n(b.createdAt) - n(a.createdAt)
  if (pin && MAP_CODE_RE.test(pin.code || '')) {
    const post = ok.filter((p) => p.mapCode === pin.code).sort(byLikes)[0]
    if (!post) return { code: pin.code, title: String(pin.title || '').slice(0, 40), by: String(pin.by || '').slice(0, 24), likes: 0, image: '' }
    ok.length = 0
    ok.push(post)
  }
  const fresh = ok.filter((p) => n(p.createdAt) >= now - WEEK_MS).sort(byLikes)
  const p = fresh[0] || ok.sort(byLikes)[0]
  if (!p) return null
  return {
    code: p.mapCode,
    title: String(p.title || '').slice(0, 40),
    by: String(p.creatorNickname || '').slice(0, 24),
    // Its maker's account, for the maker's gem prize (CreatorRewards.js).
    uid: typeof p.creatorUid === 'string' ? p.creatorUid.slice(0, 128) : '',
    likes: n(p.likes),
    image: typeof p.image === 'string' && p.image.length <= 400000 && IMAGE_RE.test(p.image) ? p.image : '',
  }
}


// Halloween (Oct 20-31) or winter (all of December), else null. Only
// winter draws anything on the homepage now. The Console's Holiday switch
// moves the date into its season (LiveConfig.js).
export function holidayFor(date = holidayDate()) {
  const m = date.getMonth()
  const d = date.getDate()
  if (m === 9 && d >= 20) return 'halloween'
  if (m === 11) return 'winter'
  return null
}

// The unfinished run Play would pick up again, checked over (it's from
// storage), or null.
function savedRun() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVED_RUN_KEY) || 'null')
    if (!d || typeof d !== 'object' || d.v !== 1) return null
    const wave = Math.round(Number(d.wave))
    if (!Number.isFinite(wave) || wave < 1) return null
    return { wave: Math.min(wave, 9999), mode: String(d.mode || '').slice(0, 40), difficulty: String(d.difficulty || 'normal').slice(0, 20) }
  } catch {
    return null
  }
}

function difficultyName(id) {
  const key = `difficulty${String(id).charAt(0).toUpperCase()}${String(id).slice(1)}`
  const name = t(key)
  return name === key ? '' : name
}

function cardHtml(game, id) {
  if (id === 'birthday') {
    const years = birthdayYears(game.careerStats?.firstPlayedDate)
    if (!years) return ''
    const claimed = game.careerStats.birthdayClaimedYear === new Date().getFullYear()
    return `<div class="home-x-card home-x-birthday" data-card="birthday">
      <span class="home-x-tag">${_escapeHtml(t('homeBirthdayTag'))}</span>
      <span class="home-x-line home-x-big">${_escapeHtml(t(years === 1 ? 'homeBirthdayOne' : 'homeBirthdayMany', { n: years }))}</span>
      ${claimed
        ? `<span class="home-x-line">${_escapeHtml(t('homeBirthdayClaimed'))}</span>`
        : `<button type="button" class="home-x-btn" data-birthday-claim>${_escapeHtml(t('homeBirthdayClaim', { coins: years * BIRTHDAY_COINS_PER_YEAR }))}</button>`}
    </div>`
  }
  if (id === 'mapweek') {
    const m = game._homeMapWeek
    if (!m) return ''
    return `<div class="home-x-card home-x-mapweek" data-card="mapweek">
      <span class="home-x-tag">${_escapeHtml(t('homeMapWeekTag'))}</span>
      <span class="home-x-mapweek-row">
        ${m.image ? `<img class="home-x-mapweek-img" src="${m.image}" alt="">` : ''}
        <span class="home-x-mapweek-text">
          <span class="home-x-line home-x-big">${_escapeHtml(m.title || m.code)}</span>
          <span class="home-x-line">${_escapeHtml(t('galleryBy', { name: m.by }))}</span>
        </span>
      </span>
      ${mapWeekPrizeHtml(game, m)}
      <button type="button" class="home-x-btn" data-mapweek-play>${_escapeHtml(t('galleryPlayBtn'))}</button>
    </div>`
  }
  if (id === 'worldgoal') return worldGoalCardHtml(game)
  if (id === 'story') return storyCardHtml()
  if (id === 'outbreak') return outbreakCardHtml(game)
  return ''
}

// The maker's gem prize (CreatorRewards.js): a Claim button for the maker,
// a line saying so once claimed, and a line telling everyone else.
function mapWeekPrizeHtml(game, m) {
  if (m.sample) return ''
  if (!isMyMapWeek(game, m)) return `<span class="home-x-line home-x-mapweek-prize">${_escapeHtml(t('mapWeekPrizeLine', { g: MAPWEEK_GEMS }))}</span>`
  if (mapWeekPrizeClaimed(game)) return `<span class="home-x-line home-x-mapweek-prize">${_escapeHtml(t('mapWeekPrizeClaimed'))}</span>`
  return `<button type="button" class="home-x-btn home-x-mapweek-claim" data-mapweek-claim>${_escapeHtml(t('mapWeekPrizeClaim', { g: MAPWEEK_GEMS }))}</button>`
}

function claimMapWeek(game) {
  const gems = claimMapWeekPrize(game, game._homeMapWeek)
  if (!gems) return
  game._fireConfetti?.()
  game._showHomepageToast(t('mapWeekPrizeGot', { g: gems }))
  renderHomeExtras(game)
}

// "128 players online", shown in the homepage clock's pill (HomeUI's
// _updateHomepageClock). Signed-in players' heartbeats only; you're added
// when your own isn't one of them (signed out / appearing offline).
export function onlineTotal(count, signedIn, statusMode) {
  if (!Number.isFinite(count)) return null
  return count + (signedIn && statusMode !== 'offline' ? 0 : 1)
}

// Draws every card into the layout the player picked. Called with the
// Quests badge refresh (startup, back on the homepage, claims).
export function renderHomeExtras(game) {
  const left = document.getElementById('home-extras-left')
  const right = document.getElementById('home-extras-right')
  const list = document.getElementById('today-panel-list')
  if (!left || !right) return
  const panel = game.settings.homeExtrasLayout === 'panel'
  document.documentElement.classList.toggle('home-extras-panel', panel)
  // First-5-minutes batch (2026-12-15): before a brand-new player's first
  // finished game (unlock ladder tier 0, HomeUnlocks.js) only the birthday
  // card shows - World Goal, Map of the Week, Weekly Story and World
  // Outbreak wait, so Play stands out.
  const fresh = currentTier(game) === 0
  const LEFT = fresh ? LEFT_CARDS.filter((id) => id === 'birthday') : LEFT_CARDS
  const RIGHT = fresh ? [] : RIGHT_CARDS
  if (panel) {
    left.innerHTML = ''
    right.innerHTML = `<button type="button" class="home-x-card home-x-today" id="home-today-btn"><svg class="home-x-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg> ${_escapeHtml(t('homeExtrasToday'))}</button>`
    if (list) list.innerHTML = [...LEFT, ...RIGHT].map((id) => cardHtml(game, id)).join('')
  } else {
    left.innerHTML = LEFT.map((id) => cardHtml(game, id)).join('')
    right.innerHTML = RIGHT.map((id) => cardHtml(game, id)).join('')
    if (list) list.innerHTML = ''
  }
  const first = right.classList.contains('pending')
  left.classList.remove('pending')
  right.classList.remove('pending')
  // The right column was sized with last visit's card room until now.
  if (first) game._fitMenuLayout()
  renderPlayTags(game)
  fitHomeExtras()
  loadOnlineLater(game)
  loadMapWeekLater(game)
  loadWorldGoalLater(game)
  loadWorldNewsLater(game)
}

// The Weekly Story votes and the World Outbreak map: cache now, the
// network after LOAD_DELAY_MS, then every WORLDGOAL_REFRESH_MS while the
// homepage is on screen (WorldNewsUI.loadWorldNews caches each read).
function loadWorldNewsLater(game) {
  if (game._newsLoadStarted) return
  game._newsLoadStarted = true
  const update = async (online) => {
    try {
      if (await loadWorldNews(game, { online })) renderHomeExtras(game)
    } catch { /* offline - cached cards stay */ }
  }
  update(false)
  const tick = () => {
    const stack = document.getElementById('home-extras-right')
    if (document.visibilityState !== 'hidden' && stack && stack.getClientRects().length) update(true)
    game._newsTimer = setTimeout(tick, WORLDGOAL_REFRESH_MS)
  }
  game._newsTimer = setTimeout(tick, LOAD_DELAY_MS + 4000)
}

// The World Goal card (2026-11-19, big-ideas plan World Goal Batch 3):
// this week's goal, a bar of the world's count (plus my own games not
// sent yet, so the bar moves right after I play), days left, the reward,
// my part, and a Claim button once the world reached it and I helped.
// Last week's reward can still be claimed for a week (Claim last week's).
function worldGoalCardHtml(game) {
  const week = _thisWeekStr()
  const wg = game._homeWorldGoal?.week === week ? game._homeWorldGoal : { ...getWorldGoalSync(week), count: null }
  const career = game.careerStats || {}
  const pendingMine = loadWorldGoalPending()[week] || 0
  const count = Number.isFinite(wg.count) ? wg.count + pendingMine : null
  const target = wg.target
  const done = count !== null && count >= target
  const fmt = (n) => Math.floor(n).toLocaleString()
  const mine = myWorldGoalPart(career, week)
  const days = _daysUntilWeekReset()
  const owned = ownedWorldGoalRewards(career).has(wg.reward)
  const goalKey = `worldGoal${wg.id.charAt(0).toUpperCase()}${wg.id.slice(1)}`
  const pct = count === null ? 0 : Math.min(100, (count / target) * 100)
  const line = (key, vars) => `<span class="home-x-line">${_escapeHtml(t(key, vars))}</span>`
  let status
  if (worldGoalClaimed(career, week)) status = line('worldGoalClaimed')
  else if (done && mine > 0 && worldGoalRewardReady(career, { ...wg, count })) status = `<button type="button" class="home-x-btn" data-worldgoal-claim="this">${_escapeHtml(t('worldGoalClaim'))}</button>`
  else if (done) status = line(mine > 0 ? 'worldGoalDone' : 'worldGoalDoneHelp')
  else status = mine > 0 ? line('worldGoalMine', { n: fmt(mine) }) : line('worldGoalHelp')
  const last = game._homeWorldGoalLast
  const lastBtn = last && worldGoalRewardReady(career, last)
    ? `<button type="button" class="home-x-btn" data-worldgoal-claim="last">${_escapeHtml(t('worldGoalClaimLast'))}</button>`
    : ''
  return `<div class="home-x-card home-x-worldgoal" data-card="worldgoal">
    <span class="home-x-tag">${_escapeHtml(t('homeWorldGoalTag'))}</span>
    <span class="home-x-line home-x-big">${_escapeHtml(t(goalKey, { n: fmt(target) }))}</span>
    ${count === null
      ? line('worldGoalNoCount')
      : `<span class="home-x-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${Math.min(count, target)}"><i style="width:${pct.toFixed(1)}%"></i></span>
    <span class="home-x-line">${_escapeHtml(t('worldGoalProgress', { count: fmt(Math.min(count, target)), target: fmt(target) }))} · ${_escapeHtml(days <= 1 ? t('worldGoalDayLeft') : t('worldGoalDaysLeft', { n: days }))}</span>`}
    ${line(owned ? 'worldGoalRewardCoins' : 'worldGoalReward', { name: cosmeticName(wg.reward), coins: WORLD_GOAL_COINS })}
    ${status}
    ${lastBtn}
  </div>`
}

// The week's goal with no count yet (before the first look-up finishes).
function getWorldGoalSync(week) {
  return { ...worldGoalForWeek(week), week }
}

// Reads this week's count (cache first, then one read after LOAD_DELAY_MS,
// then every WORLDGOAL_REFRESH_MS while the homepage is up), and last
// week's only when I helped then and haven't claimed it.
function loadWorldGoalLater(game) {
  const week = _thisWeekStr()
  if (game._homeWorldGoalWeek === week) return
  game._homeWorldGoalWeek = week
  clearTimeout(game._homeWorldGoalTimer)
  const lastWeek = _thisWeekStr(new Date(Date.now() - WEEK_BACK_MS))
  const update = async (online) => {
    let fetch = null
    if (online && navigator.onLine !== false) {
      try {
        const CloudSync = await import('./CloudSync.js')
        if (CloudSync.isConfigured()) fetch = CloudSync.fetchWorldGoalCount
      } catch { /* offline build - cache only */ }
    }
    if (game._homeWorldGoalWeek !== week) return
    const before = JSON.stringify([game._homeWorldGoal, game._homeWorldGoalLast])
    game._homeWorldGoal = await getWorldGoal(week, fetch)
    const career = game.careerStats || {}
    if (lastWeek !== week && myWorldGoalPart(career, lastWeek) > 0 && !worldGoalClaimed(career, lastWeek)) {
      game._homeWorldGoalLast = await getWorldGoal(lastWeek, fetch)
    } else game._homeWorldGoalLast = null
    if (JSON.stringify([game._homeWorldGoal, game._homeWorldGoalLast]) !== before) renderHomeExtras(game)
  }
  update(false)
  const tick = () => {
    // Only while the homepage's cards are on screen (not in a game).
    const stack = document.getElementById('home-extras-left')
    if (document.visibilityState !== 'hidden' && stack && stack.getClientRects().length) update(true)
    game._homeWorldGoalTimer = setTimeout(tick, WORLDGOAL_REFRESH_MS)
  }
  game._homeWorldGoalTimer = setTimeout(tick, LOAD_DELAY_MS + 3000)
}

// The Claim button: the week's hat or cape (if I don't have it yet) and
// WORLD_GOAL_COINS coins, once per week.
function claimWorldGoal(game, which) {
  const wg = which === 'last' ? game._homeWorldGoalLast : game._homeWorldGoal
  if (!wg) return
  // The bar counts my unsent games too, so the button can show a moment
  // before the cloud's number gets there - same count for the claim.
  const pendingMine = which === 'last' ? 0 : (loadWorldGoalPending()[wg.week] || 0)
  const got = claimWorldGoalReward(game.careerStats, { ...wg, count: (wg.count || 0) + pendingMine })
  if (!got) return
  saveCareerStats(game.careerStats)
  game.coins += got.coins
  game._playStats?.countCoins?.('bankIn', 'rewards', got.coins)
  saveShopProgress(game)
  game._renderCurrencyBar?.()
  game._fireConfetti?.()
  game._showHomepageToast(got.cosmetic
    ? t('worldGoalGotBoth', { name: cosmeticName(got.cosmetic), coins: got.coins })
    : t('worldGoalGotCoins', { coins: got.coins }))
  if (which === 'last') game._homeWorldGoalLast = null
  renderHomeExtras(game)
}

// Hides cards from the bottom of a corner stack up while it would run into
// what's above it (the character or the nav buttons) on a short screen.
export function fitHomeExtras() {
  placeStacks()
  fitLeftStack()
  const stack = document.getElementById('home-extras-right')
  const above = document.getElementById('menu-nav-buttons')
  if (!stack || !above) return
  const cards = [...stack.children]
  cards.forEach((c) => { c.style.display = '' })
  stack.style.bottom = ''
  if (!cards.length || getComputedStyle(stack).position !== 'absolute') return
  liftAboveLinks(stack)
  const limit = above.getBoundingClientRect().bottom + 8
  for (let i = cards.length - 1; i > 0 && stack.getBoundingClientRect().top < limit; i--) cards[i].style.display = 'none'
  if (stack.getBoundingClientRect().top < limit) cards[0].style.display = 'none'
}

// (2026-11-23, Gaymi: "move the world goal to under the currency ... move
// the name of the character even closer down to the character and move it
// under the world goal".) On wide screens the left stack (World Goal)
// sits in the top-left corner under the coins bar and clock, and the
// character column moves down so its name starts under the stack: first
// by lowering the whole column into the empty room at the bottom (the
// character keeps its size), then - only if that's not enough - by making
// the character shorter. Cards are hidden from the bottom up only if even
// the smallest character wouldn't fit.
const AVATAR_MIN_H = 200
function fitLeftStack() {
  const stack = document.getElementById('home-extras-left')
  const col = document.getElementById('menu-col-left')
  const wrap = document.getElementById('setup-avatar-wrap')
  const header = document.getElementById('player-showcase-header')
  if (!stack || !col || !wrap || !header) return
  const cards = [...stack.children]
  cards.forEach((c) => { c.style.display = '' })
  stack.style.top = ''
  col.style.marginBottom = ''
  wrap.style.height = ''
  wrap.style.width = ''
  if (getComputedStyle(stack).position !== 'absolute' || !col.getClientRects().length) return
  const clock = document.getElementById('homepage-clock')
  const bar = document.getElementById('menu-currency-bar')
  const corner = [clock, bar].filter((el) => el && el.getClientRects().length)
  const parentTop = (stack.offsetParent || document.body).getBoundingClientRect().top
  const cornerBottom = corner.length ? Math.max(...corner.map((el) => restingRect(el).bottom)) : 0
  stack.style.top = `${Math.round(cornerBottom + 8 - parentTop)}px`
  if (!cards.length) return

  // Lower the column into the empty room under the character: down to
  // the window's bottom, or the footer links if they reach under it.
  const pill = col.querySelector('#home-signin-warning')
  const feet = () => {
    const w = restingRect(wrap)
    const p = pill && pill.getClientRects().length ? restingRect(pill) : null
    return { left: Math.min(w.left, p ? p.left : w.left), right: Math.max(w.right, p ? p.right : w.right), bottom: Math.max(w.bottom, p ? p.bottom : 0) }
  }
  const links = document.getElementById('menu-links-row')
  const f = feet()
  let floor = window.innerHeight - 10
  if (links && links.getClientRects().length) {
    const l = restingRect(links)
    if (l.left < f.right && l.right > f.left) floor = Math.min(floor, l.top - 8)
  }
  const lower = Math.max(0, Math.floor(floor - f.bottom))
  const stackBottom = () => stack.getBoundingClientRect().bottom + 4
  const need = () => stackBottom() - restingRect(header).top
  if (need() <= 0) return
  col.style.marginBottom = `${-Math.min(lower, Math.ceil(need()))}px`
  if (need() <= 0) return

  // Still under the stack: a shorter character (same shape).
  const h = wrap.getBoundingClientRect().height
  const w = wrap.getBoundingClientRect().width
  for (let i = cards.length; i >= 0; i--) {
    const newH = Math.floor(h - need())
    if (newH >= AVATAR_MIN_H) {
      wrap.style.height = `${newH}px`
      wrap.style.width = `${Math.round(w * newH / h)}px`
      return
    }
    if (i > 0) cards[i - 1].style.display = 'none'
  }
}

// Where an element sits once its load-time slide-in is over (jumped to the
// end just for the measurement, then put back in the same frame).
function restingRect(el) {
  const anims = el.getAnimations ? el.getAnimations() : []
  const at = anims.map((a) => a.currentTime)
  anims.forEach((a) => { try { a.currentTime = a.effect.getComputedTiming().endTime } catch { /* ignore */ } })
  const r = el.getBoundingClientRect()
  anims.forEach((a, i) => { try { a.currentTime = at[i] } catch { /* ignore */ } })
  return r
}

// The stacked phone layout (index.html's STACKED_QUERY) scrolls as one
// column: there the stacks go under the nav buttons, in the flow; on wider
// screens they sit in #menu's bottom corners.
const STACKED_QUERY = '(max-width: 700px), (orientation: portrait) and (max-width: 1100px), (max-height: 500px)'
function placeStacks() {
  const left = document.getElementById('home-extras-left')
  const right = document.getElementById('home-extras-right')
  const nav = document.getElementById('menu-nav-buttons')
  const menu = document.getElementById('menu')
  if (!left || !right || !nav || !menu) return
  if (matchMedia(STACKED_QUERY).matches) {
    if (left.previousElementSibling !== nav) nav.after(left, right)
  } else if (left.parentElement !== menu) {
    menu.prepend(left, right)
  }
}

// The footer links (How to Play, What's New...) run along the bottom and
// can reach a corner on narrower screens: then the stack sits just above them.
function liftAboveLinks(stack) {
  const links = document.getElementById('menu-links-row')
  const menu = document.getElementById('menu')
  if (!links || !menu || !links.getClientRects().length) return
  const l = links.getBoundingClientRect()
  const s = stack.getBoundingClientRect()
  if (l.left < s.right && s.left < l.right && l.top < s.bottom) {
    stack.style.bottom = `${Math.round(menu.getBoundingClientRect().bottom - l.top + 8)}px`
  }
}

// Couch Co-op (CouchCoop.js) in Settings > General (2026-11-19, moved
// off the homepage): a new game split in two, Player 2 on a controller.
// Computers only - it needs a mouse and a controller. Buddy or Equal
// closes Settings and starts the game.
function renderCouchSettings(game) {
  const box = document.getElementById('couch-settings')
  if (!box) return
  box.style.display = matchMedia('(any-pointer: fine)').matches ? '' : 'none'
  const set = (id, key) => { const el = document.getElementById(id); if (el) el.textContent = t(key) }
  set('settings-section-couch', 'couchTag')
  set('couch-settings-about', 'couchSettingsAbout')
  set('couch-settings-label', 'couchSettingsStart')
  for (const b of box.querySelectorAll('[data-couch]')) {
    const equal = b.dataset.couch === 'equal'
    b.textContent = t(equal ? 'couchModeEqual' : 'couchModeBuddy')
    b.title = t(equal ? 'couchModeEqualAbout' : 'couchModeBuddyAbout')
  }
  if (box.dataset.wired) return
  box.dataset.wired = '1'
  box.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-couch]')
    if (!btn) return
    game._closeAllMenuPanels?.()
    game._couchNext = btn.dataset.couch
    document.getElementById('play-btn')?.click()
  })
}

// Continue (a run is saved: pick it up, on its own mode and difficulty)
// and New here? (no finished runs yet: opens How to Play) - small tags on
// the Play button's corners, so nothing else moves.
function renderPlayTags(game) {
  const play = document.getElementById('play-btn')
  if (!play) return
  const wrap = play.parentElement
  // Both tags are in index.html (so the early paint matches); made here
  // only if a page is missing them. Click handlers hook up once.
  const tag = (id) => {
    let el = document.getElementById(id)
    if (!el) {
      el = document.createElement('button')
      el.type = 'button'
      el.id = id
      el.className = 'home-play-tag'
      el.style.display = 'none'
      wrap.appendChild(el)
    }
    return el
  }
  const cont = tag('home-continue-tag')
  const fresh = tag('home-newhere-tag')
  // Pressing Play itself (a real click) is a normal one-player game -
  // Couch Co-op is started from Settings (renderCouchSettings).
  if (!play.dataset.couchReset) {
    play.dataset.couchReset = '1'
    play.addEventListener('click', (e) => {
      if (e.isTrusted) game._couchNext = false
    }, true)
  }
  renderCouchSettings(game)
  if (!cont.dataset.wired) {
    cont.dataset.wired = '1'
    cont.addEventListener('click', (e) => {
      e.stopPropagation()
      continueRun(game)
    })
  }
  if (!fresh.dataset.wired) {
    fresh.dataset.wired = '1'
    fresh.addEventListener('click', (e) => {
      e.stopPropagation()
      game._openHowToPlayPanel()
    })
  }
  const run = savedRun()
  cont.style.display = run ? '' : 'none'
  if (run) {
    const diff = difficultyName(run.difficulty)
    cont.textContent = `▶ ${t('homeContinue', { n: run.wave })}${diff ? ` · ${diff}` : ''}`
  }
  const isNew = _safeStatNumber(game.careerStats?.totalRuns) === 0 && !run
  fresh.style.display = isNew ? '' : 'none'
  fresh.textContent = t('homeNewHere')
  // Surprise me (HubSearch.js) takes the same corner when New here? is hidden.
  renderSurpriseTag(game, isNew)
  // A first visit: "New here? Try the Training Ground" (TrainingEntry.js).
  maybeInviteToTraining(game, !!run)
}

// Puts the saved run's mode and difficulty back, then presses Play (which
// picks the run up when those match).
function continueRun(game) {
  const run = savedRun()
  if (!run) return
  if (run.difficulty) game.settings.difficulty = run.difficulty
  if (run.mode) game.settings.selectedGameMode = run.mode
  saveSettings(game.settings)
  document.getElementById('play-btn')?.click()
}

// The online number, a few seconds after the homepage is ready and then
// every ONLINE_REFRESH_MS while the tab is visible.
function loadOnlineLater(game) {
  if (game._homeOnlineTimer) return
  const tick = async () => {
    if (document.visibilityState === 'hidden' || navigator.onLine === false) return
    // In a game (or any page over the homepage's cards): skip this round.
    const stack = document.getElementById('home-extras-right')
    if (!stack || !stack.getClientRects().length) return
    try {
      const CloudSync = await import('./CloudSync.js')
      if (!CloudSync.isConfigured()) return
      const n = await CloudSync.fetchOnlineCount(FRIEND_OFFLINE_THRESHOLD_MS)
      game._homeOnlineTotal = onlineTotal(n, !!game._cloudUid, game.settings.statusMode)
      game._updateHomepageClock?.()
    } catch { /* keeps the last number */ }
  }
  game._homeOnlineTimer = setTimeout(function again() {
    tick()
    game._homeOnlineTimer = setTimeout(again, ONLINE_REFRESH_MS)
  }, LOAD_DELAY_MS)
}

// Map of the Week, once, a few seconds after the homepage is ready.
function loadMapWeekLater(game) {
  if (game._homeMapWeek !== undefined || game._homeMapWeekPending) return
  const pin = mapWeekPin()
  game._homeMapWeekPin = pin?.code || ''
  // After a failed lookup (offline, read limit reached) wait a while.
  if (Date.now() - (game._homeMapWeekFailedAt || 0) < MAPWEEK_RETRY_MS) return
  try {
    const cached = JSON.parse(localStorage.getItem(MAPWEEK_CACHE_KEY) || 'null')
    // An empty answer is only kept a short while (2026-11-09): one saved
    // while the database was turning reads away hid the card for 12 hours.
    const keepFor = cached?.list?.length ? MAPWEEK_CACHE_MS : MAPWEEK_RETRY_MS
    // A cache from before the Console changed its pick doesn't count.
    // One saved before the maker's prize (2026-12-14) has no maker's account.
    const hasUid = !cached?.list?.length || typeof cached.list[0]?.creatorUid === 'string'
    if (cached && hasUid && (cached.pin || '') === game._homeMapWeekPin && Date.now() - cached.at < keepFor && Date.now() >= cached.at) {
      game._homeMapWeek = pickMapOfWeek(cached.list, Date.now(), pin)
      if (game._homeMapWeek) renderHomeExtras(game)
      return
    }
  } catch { /* no cache - fetch below */ }
  if (navigator.onLine === false) {
    if (pin) {
      game._homeMapWeek = pickMapOfWeek([], Date.now(), pin)
      renderHomeExtras(game)
    }
    return
  }
  game._homeMapWeekPending = true
  setTimeout(async () => {
    try {
      const CloudSync = await import('./CloudSync.js')
      if (!CloudSync.isConfigured()) return
      // (Hidden ones are left out there. They have no picture of their own.)
      const posts = (await CloudSync.fetchSharedMaps('likes')).map((m) => ({ ...m, mapCode: m.code, title: m.name }))
      const pick = pickMapOfWeek(posts, Date.now(), pin)
      game._homeMapWeek = pick
      const keep = pick ? [{ mapCode: pick.code, title: pick.title, creatorNickname: pick.by, creatorUid: pick.uid, likes: pick.likes, createdAt: Date.now(), image: pick.image.length <= MAPWEEK_CACHE_IMAGE_MAX ? pick.image : '' }] : []
      try { localStorage.setItem(MAPWEEK_CACHE_KEY, JSON.stringify({ at: Date.now(), pin: game._homeMapWeekPin, list: keep })) } catch { /* no room - fetched again next visit */ }
      if (pick) renderHomeExtras(game)
    } catch {
      game._homeMapWeek = undefined
      game._homeMapWeekFailedAt = Date.now()
      // The maps couldn't be read (or are paused): the Console's pick
      // still shows, just without its picture.
      if (pin) {
        game._homeMapWeek = pickMapOfWeek([], Date.now(), pin)
        renderHomeExtras(game)
      }
    } finally {
      game._homeMapWeekPending = false
    }
  }, LOAD_DELAY_MS + 1500)
}

async function playMapOfWeek(game) {
  const m = game._homeMapWeek
  // m.sample: the Console's preview card (consoleBridge.js), not a real map.
  if (!m || m.sample || !MAP_CODE_RE.test(m.code)) return
  closeTodayPanel()
  await game._enterBuildMode()
  game.buildMode?.share?.openCode(m.code, true)
}

// The birthday gift: once per birthday, coins = years x BIRTHDAY_COINS_PER_YEAR.
function claimBirthday(game) {
  const years = birthdayYears(game.careerStats?.firstPlayedDate)
  const year = new Date().getFullYear()
  if (!years || game.careerStats.birthdayClaimedYear === year) return
  const coins = years * BIRTHDAY_COINS_PER_YEAR
  game.careerStats.birthdayClaimedYear = year
  saveCareerStats(game.careerStats)
  game.coins += coins
  game._playStats?.countCoins?.('bankIn', 'rewards', coins)
  saveShopProgress(game)
  game._renderCurrencyBar?.()
  game._fireConfetti?.()
  game._showHomepageToast(t('homeBirthdayGot', { coins }))
  renderHomeExtras(game)
}

// Confetti once per page load on your birthday.
function celebrateBirthday(game) {
  if (game._birthdayCelebrated || !birthdayYears(game.careerStats?.firstPlayedDate)) return
  game._birthdayCelebrated = true
  setTimeout(() => game._fireConfetti?.(), 1200)
}

export function openTodayPanel(game) {
  game._closeAllMenuPanels()
  const panel = document.getElementById('today-panel')
  if (!panel) return
  renderHomeExtras(game)
  panel.style.display = 'flex'
}

export function closeTodayPanel() {
  const panel = document.getElementById('today-panel')
  if (panel) panel.style.display = 'none'
}

// A blocky zombie face peeks in from the left or right edge now and then
// while you're on the homepage. Tap it and it ducks away.
function bindZombiePeek(game) {
  const el = document.createElement('button')
  el.type = 'button'
  el.id = 'home-zombie-peek'
  el.setAttribute('aria-label', t('homeZombiePeekLabel'))
  el.innerHTML = '<i class="zp-eye l"></i><i class="zp-eye r"></i><i class="zp-mouth"></i>'
  document.getElementById('menu')?.appendChild(el)
  let hideTimer = 0
  const hide = () => {
    el.classList.remove('show')
    clearTimeout(hideTimer)
  }
  el.addEventListener('click', () => {
    hide()
    game._showHomepageToast(t('homeZombiePeek'))
  })
  const schedule = () => setTimeout(() => {
    const menu = document.getElementById('menu')
    const onHome = menu && menu.style.display !== 'none' && !document.hidden && !game.settings.reduceBgEffects && !matchMedia('(prefers-reduced-motion: reduce)').matches
    if (onHome) {
      el.classList.toggle('right', Math.random() < 0.5)
      el.style.top = `${30 + Math.random() * 40}%`
      el.classList.add('show')
      hideTimer = setTimeout(hide, PEEK_SHOW_MS)
    }
    schedule()
  }, PEEK_MIN_MS + Math.random() * (PEEK_MAX_MS - PEEK_MIN_MS))
  schedule()
}

const SNOW_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17l17.4-10"/></svg>'

// Snowflakes drifting over the homepage in December. Pure decoration:
// never in the way of a click, and off with Reduce Background Effects.
function applyHoliday(game) {
  const kind = holidayFor() === 'winter' ? 'winter' : null
  document.documentElement.dataset.holiday = kind || ''
  // The Console's Holiday switch can turn it off again on an open page.
  document.getElementById('home-holiday')?.classList.toggle('off', !kind)
  if (!kind || document.getElementById('home-holiday')) return
  const layer = document.createElement('div')
  layer.id = 'home-holiday'
  layer.setAttribute('aria-hidden', 'true')
  for (let i = 0; i < 14; i++) {
    const p = document.createElement('i')
    p.className = 'hx-snow'
    p.style.setProperty('--x', `${Math.round(Math.random() * 100)}%`)
    p.style.setProperty('--d', `${9 + Math.random() * 10}s`)
    p.style.setProperty('--delay', `${-Math.random() * 20}s`)
    p.innerHTML = SNOW_SVG
    layer.appendChild(p)
  }
  // Right after the background, so the snow falls behind the logo and buttons.
  const bg = document.getElementById('menu-bg')
  if (bg) bg.after(layer)
  else document.getElementById('menu')?.prepend(layer)
  layer.classList.toggle('off', !!game.settings.reduceBgEffects)
}

// Tapping your character on the homepage plays an emote (a drag still
// just turns it).
function bindAvatarEmote(game) {
  const avatar = game._menuAvatar3D
  if (!avatar) return
  avatar.onTap = () => avatar.playEmote(EMOTES[Math.floor(Math.random() * EMOTES.length)])
}

// Once, at startup.
export function bindHomeExtras(game) {
  document.getElementById('home-extras-right')?.addEventListener('click', (e) => {
    if (e.target.closest('#home-today-btn')) openTodayPanel(game)
    else if (e.target.closest('[data-mapweek-play]')) playMapOfWeek(game)
    else if (e.target.closest('[data-mapweek-claim]')) claimMapWeek(game)
    else if (e.target.closest('[data-worldgoal-claim]')) claimWorldGoal(game, e.target.closest('[data-worldgoal-claim]').dataset.worldgoalClaim)
    else if (e.target.closest('[data-news-open]')) openWorldNews(game, e.target.closest('[data-news-open]').dataset.newsOpen)
    else if (e.target.closest('[data-outbreak-claim]')) claimOutbreakCoins(game)
  })
  document.getElementById('home-extras-left')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-birthday-claim]')) claimBirthday(game)
    else if (e.target.closest('[data-worldgoal-claim]')) claimWorldGoal(game, e.target.closest('[data-worldgoal-claim]').dataset.worldgoalClaim)
  })
  const panel = document.getElementById('today-panel')
  if (panel) {
    panel.addEventListener('click', (e) => {
      if (e.target === panel || e.target.closest('.panel-close-btn')) closeTodayPanel()
      else if (e.target.closest('[data-mapweek-play]')) playMapOfWeek(game)
      else if (e.target.closest('[data-mapweek-claim]')) claimMapWeek(game)
      else if (e.target.closest('[data-birthday-claim]')) claimBirthday(game)
      else if (e.target.closest('[data-worldgoal-claim]')) claimWorldGoal(game, e.target.closest('[data-worldgoal-claim]').dataset.worldgoalClaim)
      else if (e.target.closest('[data-news-open]')) openWorldNews(game, e.target.closest('[data-news-open]').dataset.newsOpen)
      else if (e.target.closest('[data-outbreak-claim]')) claimOutbreakCoins(game)
    })
  }
  bindWorldNews(game)
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTodayPanel() })
  window.addEventListener('resize', () => fitHomeExtras())
  // Re-fit whenever the homepage comes back (leaving a game: it was hidden,
  // so the last fit found nothing to measure and the World Goal card sat on
  // the character - 2026-11-25) or a card changes height (the goal loads).
  if (window.ResizeObserver) {
    let queued = false
    const ro = new ResizeObserver(() => {
      if (queued) return
      queued = true
      requestAnimationFrame(() => { queued = false; fitHomeExtras() })
    })
    for (const id of ['menu', 'menu-col-left', 'home-extras-left']) {
      const el = document.getElementById(id)
      if (el) ro.observe(el)
    }
  }
  bindToastAway(game)
  bindLinksHeight()
  bindAvatarEmote(game)
  bindZombiePeek(game)
  celebrateBirthday(game)
  applyHoliday(game)
  // The Console's Holiday switch changed (LiveConfig.js).
  window.addEventListener('gayz-live', () => {
    applyHoliday(game)
    // The Console picked another Map of the Week (or went back to auto).
    if (game._homeMapWeekPin !== undefined && (mapWeekPin()?.code || '') !== game._homeMapWeekPin && !game._homeMapWeekPending) {
      game._homeMapWeek = undefined
      game._homeMapWeekFailedAt = 0
      loadMapWeekLater(game)
      if (!game._homeMapWeek) renderHomeExtras(game)
    }
  })
}

// Phones: homepage messages ("You haven't tried this week's Challenge yet")
// sit pinned at the screen's bottom (brand.css), so scrolling the homepage
// carried cards like World Goal right under one. On a phone, scrolling the
// homepage or tapping the message puts it away (2026-12-02).
function bindToastAway(game) {
  const toast = game.loreToast
  const menu = document.getElementById('menu')
  if (!toast || !menu) return
  const phone = () => window.matchMedia('(max-width: 600px)').matches && menu.style.display !== 'none'
  const away = () => {
    if (phone() && toast.classList.contains('show')) toast.classList.remove('show')
  }
  let top = menu.scrollTop
  menu.addEventListener('scroll', () => {
    // A small nudge doesn't count, only a real scroll.
    if (Math.abs(menu.scrollTop - top) < 24) return
    top = menu.scrollTop
    away()
  }, { passive: true })
  toast.addEventListener('click', away)
  // Done fading out: it can't catch taps meant for what's under it.
  toast.addEventListener('animationend', () => toast.classList.remove('show'))
}

// The footer links (How to Play, Credits...) are drawn above open panels,
// and a panel stops short of them (--panel-outer, 03-accessibility-and-
// effects.css). On narrower laptops they wrap to 2-3 rows, so the room kept
// for them follows their real height (2026-12-02). Phones keep the default.
function bindLinksHeight() {
  const row = document.getElementById('menu-links-row')
  if (!row || !window.ResizeObserver) return
  const root = document.documentElement.style
  // From the links' top to the window's bottom (layout spots, so the
  // homepage's slide-in doesn't count), plus a little air.
  const set = () => {
    const box = row.offsetParent
    const h = box && window.innerWidth > 700 ? box.clientHeight - row.offsetTop + 6 : 0
    if (h > 52) root.setProperty('--menu-links-h', `${h}px`)
    else root.removeProperty('--menu-links-h')
  }
  const ro = new ResizeObserver(set)
  ro.observe(row)
  if (row.offsetParent) ro.observe(row.offsetParent)
  set()
}
