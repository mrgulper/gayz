// Game Mode panel search + the homepage "Surprise me" tag (2026-12-13).
//
// Search: one oval box above the Game Mode panel's tabs. Typing shows every
// game mode, Deathmatch mode and minigame whose name matches, from all tabs
// at once (the tab pages hide while searching). Matches the shown name in
// the player's language and the mode's id, so "golf" also works in other
// languages. Tapping a result clears the search, opens that item's tab and
// presses the real button there - so every mode's own click code runs,
// exactly as if the player had found it by scrolling.
//
// Surprise me: a tag on the Play button's top-left corner (where "New here?"
// sits for brand-new players, so the two never show together). Picks a
// random mode from the Game Mode panel (not the Testing tab, never the mode
// already picked), presses that mode's button, then presses Play. The pick
// stays picked afterwards, like any other mode choice.
import { t } from './i18n.js'

const ITEM_SEL = '[data-game-mode], [data-dm-mode], [data-minigame]'
const SURPRISE_PAGES = ['survival', 'worldmap', 'parkour', 'deathmatch']

const fold = (s) => String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()

export function pageOf(btn) {
  return btn.closest('.hub-tab-page')?.id?.replace('hub-page-', '') || ''
}

// The name shown on a button: the first label span outside the icon (and
// not the favorite star, HubFavorites.js).
export function labelOf(btn) {
  for (const s of btn.querySelectorAll('span')) {
    if (!s.closest('.class-icon-badge') && !s.classList.contains('hub-fav-star') && s.textContent.trim()) return s.textContent.trim()
  }
  return btn.textContent.trim()
}

// Hidden by the game (locked, not unlocked yet...) - leave those out.
export function usable(btn) {
  if (btn.disabled || btn.hidden || btn.style.display === 'none') return false
  const page = btn.closest('.hub-tab-page')
  for (let el = btn.parentElement; el && el !== page; el = el.parentElement) {
    if (el.hidden || el.style.display === 'none') return false
  }
  return true
}

function idOf(btn) {
  return btn.dataset.gameMode || btn.dataset.dmMode || btn.dataset.minigame || ''
}

export function hubSearchItems(query) {
  const q = fold(query)
  if (!q) return []
  const out = []
  for (const btn of document.querySelectorAll(`#hub-content .hub-tab-page ${ITEM_SEL}`)) {
    if (!usable(btn) || pageOf(btn) === 'custom') continue
    const name = labelOf(btn)
    if (fold(name).includes(q) || fold(idOf(btn)).includes(q)) out.push({ btn, name, page: pageOf(btn) })
  }
  return out
}

function tabName(page) {
  return document.getElementById(`hub-tab-${page}`)?.textContent.trim() || ''
}

function render(game, input, results) {
  const q = input.value
  const searching = !!fold(q)
  const pages = document.querySelectorAll('#hub-content .hub-tab-page')
  if (!searching) {
    results.style.display = 'none'
    results.replaceChildren()
    const active = document.querySelector('#hub-panel .hub-tab.active')?.dataset.hubPage || 'survival'
    for (const p of pages) p.style.display = p.id === `hub-page-${active}` ? 'flex' : 'none'
    return
  }
  for (const p of pages) p.style.display = 'none'
  results.style.display = 'flex'
  const items = hubSearchItems(q)
  const grid = document.createElement('div')
  grid.className = 'class-grid'
  grid.id = 'hub-search-grid'
  for (const it of items) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'class-btn hub-search-result'
    b.dataset.page = it.page
    const badge = it.btn.querySelector('.class-icon-badge')
    if (badge) b.appendChild(badge.cloneNode(true))
    const name = document.createElement('span')
    name.textContent = it.name
    b.appendChild(name)
    const where = document.createElement('small')
    where.className = 'hub-search-where'
    where.textContent = tabName(it.page)
    b.appendChild(where)
    b.addEventListener('click', () => pick(game, input, results, it))
    grid.appendChild(b)
  }
  const empty = document.createElement('p')
  empty.className = 'menu-hint-line'
  empty.id = 'hub-search-empty'
  empty.textContent = t('hubSearchNone', { q: q.trim() })
  results.replaceChildren(items.length ? grid : empty)
}

function pick(game, input, results, it) {
  input.value = ''
  render(game, input, results)
  document.getElementById(`hub-tab-${it.page}`)?.click()
  it.btn.click()
  it.btn.scrollIntoView({ block: 'center' })
  it.btn.classList.remove('hub-search-flash')
  void it.btn.offsetWidth
  it.btn.classList.add('hub-search-flash')
}

export function initHubSearch(game) {
  const content = document.getElementById('hub-content')
  const tabs = content?.querySelector('.hub-tabs')
  if (!content || !tabs || document.getElementById('hub-search-input')) return
  const input = document.createElement('input')
  input.type = 'search'
  input.id = 'hub-search-input'
  input.className = 'nickname-input search-bar'
  input.autocomplete = 'off'
  input.maxLength = 40
  input.placeholder = t('hubSearchPlaceholder')
  input.setAttribute('aria-label', t('hubSearchPlaceholder'))
  content.insertBefore(input, tabs)
  const results = document.createElement('div')
  results.className = 'hub-tab-page'
  results.id = 'hub-search-results'
  results.style.display = 'none'
  content.appendChild(results)
  input.addEventListener('input', () => render(game, input, results))
  // Typing in the box never reaches the game's own keys.
  input.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.key === 'Escape' && input.value) {
      e.preventDefault()
      input.value = ''
      render(game, input, results)
    }
  })
  // A tab press while searching ends the search on that tab.
  for (const tab of tabs.querySelectorAll('.hub-tab')) {
    tab.addEventListener('click', () => {
      if (!input.value) return
      input.value = ''
      results.style.display = 'none'
      results.replaceChildren()
    }, true)
  }
  game.hubSearch = { input, items: hubSearchItems, refreshText: () => {
    input.placeholder = t('hubSearchPlaceholder')
    input.setAttribute('aria-label', t('hubSearchPlaceholder'))
    if (input.value) render(game, input, results)
  } }
}

// --- Surprise me ---

export function surprisePool(game) {
  const cur = game?.settings?.selectedGameMode
  const seen = new Set()
  const out = []
  for (const page of SURPRISE_PAGES) {
    for (const btn of document.querySelectorAll(`#hub-page-${page} [data-game-mode]`)) {
      const id = btn.dataset.gameMode
      if (!id || id === cur || seen.has(id) || btn.dataset.paused || !usable(btn)) continue
      seen.add(id)
      out.push(btn)
    }
  }
  return out
}

export function surpriseMe(game, rand = Math.random) {
  const pool = surprisePool(game)
  if (!pool.length) return null
  const btn = pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))]
  btn.click()
  document.getElementById('play-btn')?.click()
  return btn.dataset.gameMode
}

// Called from HomeExtras.renderPlayTags, after "New here?" is decided.
export function renderSurpriseTag(game, isNew) {
  const play = document.getElementById('play-btn')
  if (!play) return
  let el = document.getElementById('home-surprise-tag')
  if (!el) {
    el = document.createElement('button')
    el.type = 'button'
    el.id = 'home-surprise-tag'
    el.className = 'home-play-tag'
    el.style.display = 'none'
    play.parentElement.appendChild(el)
  }
  if (!el.dataset.wired) {
    el.dataset.wired = '1'
    el.addEventListener('click', (e) => {
      e.stopPropagation()
      game._closeAllMenuPanels?.()
      surpriseMe(game)
    })
  }
  el.textContent = t('homeSurprise')
  el.title = t('homeSurpriseHint')
  el.style.display = isNew ? 'none' : ''
}
