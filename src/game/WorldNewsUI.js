// The World News panel (Twentieth idea list #7 + #8, 2026-12-14): two
// tabs, Weekly Story (WeeklyStory.js - read this week's chapter and vote)
// and World Outbreak (WorldOutbreak.js - the world map of cleared and
// overrun countries). Opened from two small homepage cards (HomeExtras.js).
// Online parts load only when the panel or the cards need them; offline it
// shows what's cached.
import { t } from './i18n.js'
import { countryIn } from './CountryNames.js'
import { _escapeHtml, saveCareerStats, saveShopProgress, _thisWeekStr, _daysUntilWeekReset } from './Game.js'
import { storyChapter, storyLandmarkFor, myStoryVote, getStoryVotes, castStoryVote, storyPercents, cachedStoryVotes } from './WeeklyStory.js'
import { storyNameKey } from './StoryWorld.js'
import { getOutbreak, outbreakView, outbreakTarget, outbreakDaysLeft, outbreakSeason, myOutbreakCountry, setMyOutbreakCountry, myOutbreakPart, outbreakClaimable, claimOutbreak, OUTBREAK_COINS, OUTBREAK_COUNTRIES } from './WorldOutbreak.js'
import * as WeeklyStory from './WeeklyStory.js'
import * as WorldOutbreak from './WorldOutbreak.js'
import { COUNTRY_W, COUNTRY_H, EARTH_COUNTRIES, COUNTRY_RLE } from './EarthCountries.js'

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

export function countryName(i) {
  return countryIn(EARTH_COUNTRIES[i]) || '?'
}

function weeks() {
  const week = _thisWeekStr()
  const lastWeek = _thisWeekStr(new Date(Date.now() - WEEK_MS))
  return { week, lastWeek }
}

async function cloud() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null
  try {
    const CloudSync = await import('./CloudSync.js')
    return CloudSync.isConfigured() ? CloudSync : null
  } catch { return null }
}

// Test seam: window.__game.__worldNewsBackendForTests = { fetchStoryVotes,
// addStoryVote, fetchOutbreak, addOutbreakKills } replaces CloudSync.
async function backend(game) {
  return game.__worldNewsBackendForTests || cloud()
}

// ---- data for the homepage cards (read a few seconds after load) ----

// Reads last week's result (once), this week's votes and the outbreak map,
// then calls `done()` if anything changed. Cache-first, then the network.
export async function loadWorldNews(game, { online = true } = {}) {
  const { week, lastWeek } = weeks()
  const api = online ? await backend(game) : null
  const before = JSON.stringify([game._newsStory, game._newsOutbreak])
  await getStoryVotes(lastWeek, api ? api.fetchStoryVotes : null, { final: true })
  game._newsStory = await getStoryVotes(week, api ? api.fetchStoryVotes : null)
  game._newsOutbreak = await getOutbreak(api ? api.fetchOutbreak : null)
  return JSON.stringify([game._newsStory, game._newsOutbreak]) !== before
}

// ---- homepage cards ----

export function storyCardHtml() {
  const { week, lastWeek } = weeks()
  const ch = storyChapter(week)
  const lm = storyLandmarkFor(week, lastWeek)
  const voted = myStoryVote(week)
  return `<div class="home-x-card home-x-story" data-card="story">
    <span class="home-x-tag">${_escapeHtml(t('storyTag', { n: ch.n }))}</span>
    <span class="home-x-line home-x-big">${_escapeHtml(t(`storyCh${ch.n}Title`))}</span>
    <span class="home-x-line">${_escapeHtml(t('storyOnMap', { name: t(storyNameKey(lm.id)) }))}</span>
    <button type="button" class="home-x-btn" data-news-open="story">${_escapeHtml(t(voted ? 'storySeeVotes' : 'storyReadVote'))}</button>
  </div>`
}

export function outbreakCardHtml(game) {
  const view = game._newsOutbreak || outbreakView(outbreakSeason(), null)
  const mine = myOutbreakCountry()
  const claim = outbreakClaimable(game.careerStats, view).length
  const pct = view.counts ? (view.cleared / view.total) * 100 : 0
  return `<div class="home-x-card home-x-outbreak" data-card="outbreak">
    <span class="home-x-tag">${_escapeHtml(t('outbreakTag'))}</span>
    <span class="home-x-line home-x-big">${_escapeHtml(view.counts ? t('outbreakClearedOf', { n: view.cleared, total: view.total }) : t('outbreakNoCount'))}</span>
    ${view.counts ? `<span class="home-x-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${view.total}" aria-valuenow="${view.cleared}"><i style="width:${pct.toFixed(1)}%"></i></span>` : ''}
    <span class="home-x-line">${_escapeHtml(t('outbreakFightFor', { name: countryName(mine) }))}</span>
    ${claim
      ? `<button type="button" class="home-x-btn" data-outbreak-claim>${_escapeHtml(t('outbreakClaim', { coins: claim * OUTBREAK_COINS }))}</button>`
      : `<button type="button" class="home-x-btn" data-news-open="outbreak">${_escapeHtml(t('outbreakOpenMap'))}</button>`}
  </div>`
}

// ---- the panel ----

export function openWorldNews(game, tab = 'story') {
  game._closeAllMenuPanels()
  const panel = document.getElementById('world-news-panel')
  if (!panel) return
  panel.style.display = 'flex'
  showTab(game, tab)
  loadWorldNews(game).then((changed) => {
    if (changed && panel.style.display !== 'none') renderPage(game)
  }).catch(() => {})
}

export function closeWorldNews() {
  const panel = document.getElementById('world-news-panel')
  if (panel) panel.style.display = 'none'
}

function showTab(game, tab) {
  game._newsTab = tab === 'outbreak' ? 'outbreak' : 'story'
  for (const b of document.querySelectorAll('#world-news-tabs .quest-tab')) b.classList.toggle('active', b.dataset.newsTab === game._newsTab)
  renderPage(game)
}

function renderPage(game) {
  const page = document.getElementById('world-news-page')
  if (!page) return
  document.getElementById('world-news-title').textContent = t('worldNewsTitle')
  document.getElementById('world-news-tab-story').textContent = t('storyTabName')
  document.getElementById('world-news-tab-outbreak').textContent = t('outbreakTag')
  if (game._newsTab === 'outbreak') renderOutbreak(game, page)
  else renderStory(game, page)
}

function renderStory(game, page) {
  const { week, lastWeek } = weeks()
  const ch = storyChapter(week)
  const last = storyChapter(lastWeek)
  const lm = storyLandmarkFor(week, lastWeek)
  const voted = myStoryVote(week)
  const votes = game._newsStory || cachedStoryVotes(week)
  const pc = storyPercents(votes)
  const days = _daysUntilWeekReset()
  const side = (s) => {
    const name = t(storyNameKey(ch[s]))
    const label = t(`storyCh${ch.n}${s.toUpperCase()}`)
    const pct = pc ? pc[s] : 0
    if (voted) {
      return `<div class="news-choice${voted === s ? ' mine' : ''}">
        <span class="news-choice-label">${_escapeHtml(label)}</span>
        <span class="home-x-bar"><i style="width:${pct}%"></i></span>
        <span class="news-choice-sub">${_escapeHtml(t('storyBuilds', { name }))} · ${pct}%${voted === s ? ` · ${_escapeHtml(t('storyYourVote'))}` : ''}</span>
      </div>`
    }
    return `<button type="button" class="news-choice news-vote" data-story-vote="${s}">
      <span class="news-choice-label">${_escapeHtml(label)}</span>
      <span class="news-choice-sub">${_escapeHtml(t('storyBuilds', { name }))}</span>
    </button>`
  }
  page.innerHTML = `<div class="news-story">
    <span class="news-kicker">${_escapeHtml(t('storyTag', { n: ch.n }))}</span>
    <h3 class="news-head">${_escapeHtml(t(`storyCh${ch.n}Title`))}</h3>
    <p class="news-text">${_escapeHtml(t(`storyCh${ch.n}Text`))}</p>
    <div class="news-choices">${side('a')}${side('b')}</div>
    <p class="news-note">${_escapeHtml(voted ? t('storyThanks', { total: pc ? pc.total : 1 }) : t('storyVoteHelp'))} ${_escapeHtml(days <= 1 ? t('worldGoalDayLeft') : t('worldGoalDaysLeft', { n: days }))}</p>
    <div class="news-now">
      <span class="news-kicker">${_escapeHtml(t('storyLastWeek'))}</span>
      <span>${_escapeHtml(t('storyLastChose', { title: t(`storyCh${last.n}Title`), choice: t(`storyCh${last.n}${lm.pick.toUpperCase()}`) }))}</span>
      <span class="news-strong">${_escapeHtml(t('storyOnMapLong', { name: t(storyNameKey(lm.id)) }))}</span>
    </div>
  </div>`
}

let grid = null
function countryGrid() {
  if (grid) return grid
  grid = new Uint8Array(COUNTRY_W * COUNTRY_H)
  let i = 0
  for (const run of COUNTRY_RLE.split(' ')) {
    const [n, c] = run.split('.')
    const count = n ? parseInt(n, 16) : 1
    grid.fill(parseInt(c, 16), i, i + count)
    i += count
  }
  return grid
}

// Map colours: overrun red, getting yellower as kills come in, cleared green.
function statusColor(i, counts) {
  if (!counts) return [150, 60, 55]
  const p = Math.min(1, counts[i] / outbreakTarget(i))
  if (p >= 1) return [70, 175, 80]
  return [Math.round(178 + p * 50), Math.round(48 + p * 130), 40]
}

function renderOutbreak(game, page) {
  const view = game._newsOutbreak || outbreakView(outbreakSeason(), null)
  const mine = myOutbreakCountry()
  if (!Number.isInteger(game._newsPick)) game._newsPick = mine
  const pick = game._newsPick
  const count = view.counts ? view.counts[pick] : null
  const target = outbreakTarget(pick)
  const done = count !== null && count >= target
  const myPart = myOutbreakPart(game.careerStats, view.season, pick)
  const claim = outbreakClaimable(game.careerStats, view).length
  const fmt = (n) => Math.floor(n).toLocaleString()
  page.innerHTML = `<div class="news-outbreak">
    <p class="news-text">${_escapeHtml(t('outbreakHelp'))}</p>
    <canvas id="outbreak-map" class="outbreak-map" width="${COUNTRY_W}" height="${COUNTRY_H - 60}" aria-label="${_escapeHtml(t('outbreakTag'))}"></canvas>
    <div class="outbreak-legend">
      <span><i class="lg-red"></i>${_escapeHtml(t('outbreakLegendOverrun'))}</span>
      <span><i class="lg-yellow"></i>${_escapeHtml(t('outbreakLegendFighting'))}</span>
      <span><i class="lg-green"></i>${_escapeHtml(t('outbreakLegendCleared'))}</span>
      <span><i class="lg-gold"></i>${_escapeHtml(t('outbreakLegendYours'))}</span>
    </div>
    <div class="news-now outbreak-pick">
      <span class="news-strong">${_escapeHtml(countryName(pick))}${pick === mine ? ` · ${_escapeHtml(t('outbreakYours'))}` : ''}</span>
      ${count === null
        ? `<span>${_escapeHtml(t('outbreakNoCount'))}</span>`
        : `<span class="home-x-bar"><i style="width:${Math.min(100, (count / target) * 100).toFixed(1)}%"></i></span>
      <span>${_escapeHtml(done ? t('outbreakCountryCleared') : t('outbreakKills', { count: fmt(Math.min(count, target)), target: fmt(target) }))}${myPart ? ` · ${_escapeHtml(t('outbreakMyPart', { n: fmt(myPart) }))}` : ''}</span>`}
      ${pick === mine ? '' : `<button type="button" class="home-x-btn" data-outbreak-fight="${pick}">${_escapeHtml(t('outbreakFightHere'))}</button>`}
    </div>
    <p class="news-note">${_escapeHtml(view.counts ? t('outbreakClearedOf', { n: view.cleared, total: view.total }) : '')} · ${_escapeHtml(t('outbreakDaysLeft', { n: outbreakDaysLeft() }))} · ${_escapeHtml(t('outbreakReward', { coins: OUTBREAK_COINS }))}</p>
    ${claim ? `<button type="button" class="home-x-btn" data-outbreak-claim>${_escapeHtml(t('outbreakClaim', { coins: claim * OUTBREAK_COINS }))}</button>` : ''}
  </div>`
  drawMap(document.getElementById('outbreak-map'), view.counts, mine, pick)
}

// The map, one pixel per half degree, without the far south (Antarctica's
// edge is cut by 30 degrees so the countries get the room).
function drawMap(canvas, counts, mine, pick) {
  const ctx = canvas?.getContext('2d')
  if (!ctx) return
  const g = countryGrid()
  const H = canvas.height
  const img = ctx.createImageData(COUNTRY_W, H)
  const cache = new Map()
  const sea = [24, 38, 56]
  for (let j = 0; j < H; j++) {
    for (let x = 0; x < COUNTRY_W; x++) {
      const c = g[j * COUNTRY_W + x]
      let col = sea
      if (c) {
        const i = c - 1
        if (!cache.has(i)) cache.set(i, statusColor(i, counts))
        col = cache.get(i)
        // Borders: a darker edge where the country next door differs.
        const right = x + 1 < COUNTRY_W ? g[j * COUNTRY_W + x + 1] : c
        const below = j + 1 < H ? g[(j + 1) * COUNTRY_W + x] : c
        if (right !== c || below !== c) col = col.map((v) => Math.round(v * 0.6))
        if (i === mine) col = [242, 201, 76]
        if (i === pick && i !== mine) col = col.map((v) => Math.min(255, v + 70))
      }
      const o = (j * COUNTRY_W + x) * 4
      img.data[o] = col[0]
      img.data[o + 1] = col[1]
      img.data[o + 2] = col[2]
      img.data[o + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
}

// Which country is under a tap/click on the map (-1 for the sea).
export function countryAtCanvas(canvas, clientX, clientY) {
  const r = canvas.getBoundingClientRect()
  const x = Math.floor(((clientX - r.left) / r.width) * canvas.width)
  const y = Math.floor(((clientY - r.top) / r.height) * canvas.height)
  if (x < 0 || y < 0 || x >= COUNTRY_W || y >= canvas.height) return -1
  const c = countryGrid()[y * COUNTRY_W + x]
  return c ? c - 1 : -1
}

async function vote(game, side) {
  const { week } = weeks()
  const api = await backend(game)
  if (!api) {
    game._showHomepageToast(t('storyOffline'))
    return
  }
  const ok = await castStoryVote(week, side, api.addStoryVote)
  if (!ok) {
    game._showHomepageToast(t('storyOffline'))
    return
  }
  game._newsStory = cachedStoryVotes(week) || { a: side === 'a' ? 1 : 0, b: side === 'b' ? 1 : 0 }
  game._showHomepageToast(t('storyVoted'))
  renderPage(game)
  game._renderHomeExtras?.()
}

export function claimOutbreakCoins(game) {
  const view = game._newsOutbreak
  const coins = claimOutbreak(game.careerStats, view)
  if (!coins) return
  saveCareerStats(game.careerStats)
  game.coins += coins
  game._playStats?.countCoins?.('bankIn', 'rewards', coins)
  saveShopProgress(game)
  game._renderCurrencyBar?.()
  game._fireConfetti?.()
  game._showHomepageToast(t('outbreakGot', { coins }))
  const panel = document.getElementById('world-news-panel')
  if (panel && panel.style.display !== 'none') renderPage(game)
  game._renderHomeExtras?.()
}

// Once, at startup.
export function bindWorldNews(game) {
  const panel = document.getElementById('world-news-panel')
  if (!panel) return
  panel.addEventListener('click', (e) => {
    if (e.target === panel || e.target.closest('.panel-close-btn')) return closeWorldNews()
    const tab = e.target.closest('[data-news-tab]')
    if (tab) return showTab(game, tab.dataset.newsTab)
    const v = e.target.closest('[data-story-vote]')
    if (v) return vote(game, v.dataset.storyVote)
    const fight = e.target.closest('[data-outbreak-fight]')
    if (fight) {
      setMyOutbreakCountry(Number(fight.dataset.outbreakFight))
      game._showHomepageToast(t('outbreakNowFighting', { name: countryName(Number(fight.dataset.outbreakFight)) }))
      renderPage(game)
      game._renderHomeExtras?.()
      return
    }
    if (e.target.closest('[data-outbreak-claim]')) return claimOutbreakCoins(game)
    if (e.target.id === 'outbreak-map') {
      const i = countryAtCanvas(e.target, e.clientX, e.clientY)
      if (i >= 0 && i < OUTBREAK_COUNTRIES) {
        game._newsPick = i
        renderPage(game)
      }
    }
  })
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeWorldNews() })
  game.__openWorldNews = (tab) => openWorldNews(game, tab)
  // Tests only: the pure parts, and this/last week's names.
  game.__worldNewsParts = { WeeklyStory, WorldOutbreak, weeks }
}
