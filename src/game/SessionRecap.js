// Game recap on leave (2026-12-13, third polish list idea 6).
//
// When you come back to the homepage from a game (Leave Game, or the
// menu button after dying), a small card in the bottom corner sums up the
// game you just played: time, zombies, waves, best streak, headshots,
// chests, coins and XP earned, and a level-up if there was one. After two
// or more games it also shows this visit's totals ("This visit: 3 games
// - 25m - 140 zombies - 900 coins"). Visit totals live only in memory, so
// they start over when the page reloads.
//
// BuildSurvival._endRun calls add() once per game (homepage games only);
// PlayEntryUI._exitBuildMode calls showPending(). Games shorter than
// MIN_SECONDS with no kills get no card (you only peeked in). Starting a
// game closes the card. Setting: Settings > Gameplay > Game Recap
// (`gameRecap`, on).
import { t } from './i18n.js'
import { labelOf } from './HubSearch.js'

export const MIN_SECONDS = 15

const visit = { games: 0, seconds: 0, kills: 0, coins: 0, xp: 0 }
let last = null // the game waiting to be shown
let el = null

const num = (v) => Math.max(0, Math.floor(Number(v) || 0))

export function formatTime(seconds) {
  const s = num(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h) return t('recapTimeHM', { h, m })
  if (m) return t('recapTimeMS', { m, s: s % 60 })
  return t('recapTimeS', { s })
}

function add(data, result) {
  if (!data) return
  const run = {
    mode: String(data.mode || ''),
    seconds: num(data.seconds),
    kills: num(data.kills),
    waves: num(data.waves),
    bestStreak: num(data.bestStreak),
    headshots: num(data.headshots),
    chests: num(data.chests),
    coins: num(result?.coins ?? data.coins),
    xp: num(result?.xp),
    levelBefore: num(result?.levelBefore?.level),
    levelAfter: num(result?.levelAfter?.level),
    won: !!data.won,
    died: !!data.died,
  }
  visit.games++
  visit.seconds += run.seconds
  visit.kills += run.kills
  visit.coins += run.coins
  visit.xp += run.xp
  last = run.seconds < MIN_SECONDS && !run.kills ? null : run
}

function modeName(mode) {
  if (!mode) return ''
  try {
    const btn = document.querySelector(`[data-game-mode="${CSS.escape(mode)}"]`)
    return btn ? labelOf(btn) : ''
  } catch { return '' }
}

function rowsOf(game, run) {
  const rows = [[t('recapTime'), formatTime(run.seconds)]]
  if (run.kills) rows.push([t('recapKills'), run.kills.toLocaleString()])
  if (run.waves) rows.push([t('recapWaves'), run.waves.toLocaleString()])
  if (run.bestStreak >= 3) rows.push([t('recapStreak'), run.bestStreak.toLocaleString()])
  if (run.headshots) rows.push([t('recapHeadshots'), run.headshots.toLocaleString()])
  if (run.chests) rows.push([t('recapChests'), run.chests.toLocaleString()])
  if (run.coins) rows.push([t('recapCoins'), game._formatSkinPrice ? game._formatSkinPrice('coins', run.coins) : run.coins.toLocaleString()])
  if (run.xp) rows.push([t('recapXp'), `+${run.xp.toLocaleString()}`])
  if (run.levelAfter > run.levelBefore && run.levelBefore) rows.push([t('recapLevel'), `${run.levelBefore} → ${run.levelAfter}`])
  return rows
}

function ensureEl(game) {
  if (el) return el
  el = document.createElement('div')
  el.id = 'game-recap'
  el.hidden = true
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-labelledby', 'game-recap-title')
  const head = document.createElement('div')
  head.id = 'game-recap-head'
  const title = document.createElement('span')
  title.id = 'game-recap-title'
  const x = document.createElement('button')
  x.type = 'button'
  x.id = 'game-recap-close'
  x.textContent = '×'
  x.addEventListener('click', hide)
  head.append(title, x)
  const sub = document.createElement('div')
  sub.id = 'game-recap-sub'
  const list = document.createElement('dl')
  list.id = 'game-recap-list'
  const total = document.createElement('div')
  total.id = 'game-recap-visit'
  const ok = document.createElement('button')
  ok.type = 'button'
  ok.id = 'game-recap-ok'
  ok.addEventListener('click', hide)
  el.append(head, sub, list, total, ok)
  ;(game.menu || document.body).appendChild(el)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && el && !el.hidden) hide()
  })
  return el
}

function render(game, run) {
  ensureEl(game)
  el.querySelector('#game-recap-title').textContent = t('recapTitle')
  el.querySelector('#game-recap-close').setAttribute('aria-label', t('recapClose'))
  const name = modeName(run.mode)
  const how = run.won ? t('recapWon') : run.died ? t('recapDied') : t('recapLeft')
  el.querySelector('#game-recap-sub').textContent = name ? `${name} · ${how}` : how
  const list = el.querySelector('#game-recap-list')
  list.textContent = ''
  for (const [k, v] of rowsOf(game, run)) {
    const row = document.createElement('div')
    const dt = document.createElement('dt')
    dt.textContent = k
    const dd = document.createElement('dd')
    dd.textContent = v
    row.append(dt, dd)
    list.appendChild(row)
  }
  const total = el.querySelector('#game-recap-visit')
  total.hidden = visit.games < 2
  total.textContent = visit.games < 2 ? '' : t('recapVisit', {
    n: visit.games,
    time: formatTime(visit.seconds),
    kills: visit.kills.toLocaleString(),
    coins: visit.coins.toLocaleString(),
  })
  el.querySelector('#game-recap-ok').textContent = t('recapOk')
}

function showPending(game) {
  const run = last
  last = null
  if (!run || game.settings?.gameRecap === false) return false
  render(game, run)
  el.hidden = false
  return true
}

export function hide() {
  if (el) el.hidden = true
}

export function initSessionRecap(game) {
  game.sessionRecap = {
    add,
    showPending: () => showPending(game),
    hide,
    get visit() { return { ...visit } },
    get open() { return !!el && !el.hidden },
  }
}
