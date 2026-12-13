// Game Mode panel: favorite stars + a "Recently played" row (2026-12-13).
//
// Every mode / minigame card in the Game Mode panel (not the Custom tab)
// gets a small star in its top-right corner. Tapping the star (not the
// card) pins or unpins it. Above the tabs, under the search box, two short
// rows of chips: Favorites (starred, in the order starred) and Recently
// played (the last few modes started with Play, and minigames opened).
// A row with nothing in it hides. A chip does what the search result
// does: opens that card's tab, presses the real card, scrolls to it and
// flashes it - so a game mode is picked (then press Play), a minigame
// opens.
//
// Saved on this device only (localStorage), as "kind:id" -
// mode:<data-game-mode> or mini:<data-minigame>. Ids no longer in the
// panel, or locked right now, are skipped (kept, in case they come back).
import { t } from './i18n.js'
import { labelOf, pageOf, usable } from './HubSearch.js'

const FAV_KEY = 'gayz-hub-favorites'
const RECENT_KEY = 'gayz-hub-recent'
export const FAV_MAX = 12
export const RECENT_MAX = 6
const CARD_SEL = '.class-btn[data-game-mode], .class-btn[data-minigame]'

function load(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(v) ? v.filter((k) => typeof k === 'string' && /^(mode|mini):[\w-]{1,40}$/.test(k)) : []
  } catch { return [] }
}

function save(key, list) {
  try { localStorage.setItem(key, JSON.stringify(list)) } catch { /* storage full or off */ }
}

function keyOf(btn) {
  if (btn.dataset.gameMode) return `mode:${btn.dataset.gameMode}`
  if (btn.dataset.minigame) return `mini:${btn.dataset.minigame}`
  return ''
}

function cards() {
  return [...document.querySelectorAll(`#hub-content .hub-tab-page:not(#hub-search-results) ${CARD_SEL}`)]
    .filter((b) => pageOf(b) && pageOf(b) !== 'custom')
}

// The card for a key: the first usable one (a mode can sit on two tabs).
function cardFor(key) {
  return cards().find((b) => keyOf(b) === key && usable(b)) || null
}

export const hubFavorites = () => load(FAV_KEY)
export const hubRecent = () => load(RECENT_KEY)

export function toggleFavorite(key) {
  const list = load(FAV_KEY)
  const i = list.indexOf(key)
  if (i >= 0) list.splice(i, 1)
  else list.push(key)
  save(FAV_KEY, list.slice(-FAV_MAX))
  return i < 0
}

export function addRecent(key) {
  if (!key) return
  const list = load(RECENT_KEY).filter((k) => k !== key)
  list.unshift(key)
  save(RECENT_KEY, list.slice(0, RECENT_MAX))
}

function paintStars() {
  const favs = new Set(load(FAV_KEY))
  for (const b of cards()) {
    const star = b.querySelector(':scope > .hub-fav-star')
    if (!star) continue
    const on = favs.has(keyOf(b))
    star.textContent = on ? '★' : '☆'
    star.classList.toggle('on', on)
    star.title = on ? t('hubFavUnstar') : t('hubFavStar')
    star.setAttribute('aria-label', star.title)
    star.setAttribute('aria-pressed', on ? 'true' : 'false')
  }
}

function chip(btn) {
  const c = document.createElement('button')
  c.type = 'button'
  c.className = 'mini-action-btn hub-quick-chip'
  c.dataset.key = keyOf(btn)
  const img = btn.querySelector('.class-icon-badge img')
  const emoji = btn.querySelector('.class-icon-badge')?.textContent.trim()
  if (img) {
    const i = document.createElement('img')
    i.src = img.getAttribute('src')
    i.alt = ''
    i.width = 18
    i.height = 18
    c.appendChild(i)
  } else if (emoji) {
    const e = document.createElement('span')
    e.className = 'hub-quick-emoji'
    e.textContent = emoji
    c.appendChild(e)
  }
  const n = document.createElement('span')
  n.textContent = labelOf(btn)
  c.appendChild(n)
  c.addEventListener('click', () => {
    document.getElementById(`hub-tab-${pageOf(btn)}`)?.click()
    btn.click()
    btn.scrollIntoView({ block: 'center' })
    btn.classList.remove('hub-search-flash')
    void btn.offsetWidth
    btn.classList.add('hub-search-flash')
  })
  return c
}

function fillRow(row, keys) {
  const list = row.querySelector('.hub-quick-list')
  const btns = keys.map(cardFor).filter(Boolean)
  list.replaceChildren(...btns.map(chip))
  row.style.display = btns.length ? '' : 'none'
  return btns.length
}

export function renderHubQuick() {
  const strip = document.getElementById('hub-quick')
  if (!strip) return
  paintStars()
  strip.querySelector('#hub-fav-label').textContent = t('hubFavLabel')
  strip.querySelector('#hub-recent-label').textContent = t('hubRecentLabel')
  const a = fillRow(strip.querySelector('#hub-fav-row'), load(FAV_KEY))
  const b = fillRow(strip.querySelector('#hub-recent-row'), load(RECENT_KEY))
  const searching = !!document.getElementById('hub-search-input')?.value.trim()
  strip.style.display = (a || b) && !searching ? '' : 'none'
}

export function initHubFavorites(game) {
  const content = document.getElementById('hub-content')
  const tabs = content?.querySelector('.hub-tabs')
  if (!content || !tabs || document.getElementById('hub-quick')) return
  const strip = document.createElement('div')
  strip.id = 'hub-quick'
  strip.innerHTML = `
    <div class="hub-quick-row" id="hub-fav-row"><span class="hub-quick-label" id="hub-fav-label"></span><div class="hub-quick-list"></div></div>
    <div class="hub-quick-row" id="hub-recent-row"><span class="hub-quick-label" id="hub-recent-label"></span><div class="hub-quick-list"></div></div>`
  content.insertBefore(strip, tabs)

  // A star on each card. A span (a button can't hold a button); its tap
  // never reaches the card, so starring doesn't pick the mode.
  for (const b of cards()) {
    if (b.querySelector(':scope > .hub-fav-star')) continue
    const star = document.createElement('span')
    star.className = 'hub-fav-star'
    star.setAttribute('role', 'button')
    star.addEventListener('click', (e) => {
      e.stopPropagation()
      e.preventDefault()
      toggleFavorite(keyOf(b))
      renderHubQuick()
    })
    b.appendChild(star)
  }

  // Recently played: Play starts the picked mode; a minigame card opens
  // its game.
  document.getElementById('play-btn')?.addEventListener('click', () => {
    const mode = game.settings?.selectedGameMode
    if (mode && cardFor(`mode:${mode}`)) addRecent(`mode:${mode}`)
    renderHubQuick()
  })
  for (const b of document.querySelectorAll('#hub-page-minigames .class-btn[data-minigame]')) {
    b.addEventListener('click', () => {
      addRecent(`mini:${b.dataset.minigame}`)
      renderHubQuick()
    })
  }

  // Hide while searching; redraw when the panel opens (locks may have
  // changed since).
  document.getElementById('hub-search-input')?.addEventListener('input', renderHubQuick)
  document.getElementById('gamemode-btn')?.addEventListener('click', renderHubQuick)
  game.hubFavorites = { render: renderHubQuick, toggle: toggleFavorite, addRecent, favorites: hubFavorites, recent: hubRecent }
  renderHubQuick()
}
