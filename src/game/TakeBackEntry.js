// Take Back the City with friends (2026-12-25, batch 4; the game itself:
// TakeBackNet.js): the pop-up its Game Mode card opens. Alone or online, for
// 4 or for 8, only with the link or for anyone in Global's list too - the
// story's own choices (GoldFogEntry.js). The homepage's Play button does what
// was picked here last. Kept apart from TakeBack.js so the homepage never
// loads the 3D parts just to show a button.
import { t } from './i18n.js'
import { createFriendsGame } from './ServerBrowser.js'
import { blockPausedMode } from './PausedModes.js'

const ONLINE_KEY = 'gayz-takeback-online'
// Which online game is my own city (this tab, so a reload still knows).
const MINE_KEY = 'gayz-takeback-mine'

export function cityOnline() {
  let v = null
  try { v = JSON.parse(localStorage.getItem(ONLINE_KEY) || 'null') } catch { /* storage blocked */ }
  return { on: v?.on === true, size: v?.size === 8 ? 8 : 4, access: v?.access === '' ? '' : 'link' }
}

function setCityOnline(change) {
  try { localStorage.setItem(ONLINE_KEY, JSON.stringify({ ...cityOnline(), ...change })) } catch { /* storage blocked */ }
}

export function noteCityGame(id) {
  try { sessionStorage.setItem(MINE_KEY, id) } catch { /* storage blocked: not saved after a reload */ }
}
export function forgetCityGame() {
  try { sessionStorage.removeItem(MINE_KEY) } catch { /* storage blocked */ }
}
export function cityIsMine(id) {
  try { return !!id && sessionStorage.getItem(MINE_KEY) === id } catch { return false }
}

// The homepage's Play button. -> true if it started a game with friends.
export function playCityOnline(game) {
  const o = cityOnline()
  if (!o.on || game._playConfig?.()?.mode !== 'takeBack') return false
  if (blockPausedMode(game)) return true
  createFriendsGame(game, { mode: 'city', size: o.size, access: o.access })
  return true
}

export function openCityPanel(game) {
  let modal = document.getElementById('city-modal')
  if (!modal) {
    modal = document.createElement('div')
    modal.id = 'city-modal'
    modal.setAttribute('role', 'dialog')
    modal.setAttribute('aria-modal', 'true')
    modal.setAttribute('aria-labelledby', 'city-title')
    modal.innerHTML = `<div class="panel-box" id="city-box">
        <h3 id="city-title"></h3>
        <p id="city-text"></p>
        <div class="friends-row"><button type="button" id="city-online-btn" class="settings-reset-btn"></button><span id="city-online-hint"></span></div>
        <div class="friends-picks"><button type="button" class="settings-reset-btn story-pick-btn" data-size="4"></button><button type="button" class="settings-reset-btn story-pick-btn" data-size="8"></button><button type="button" class="settings-reset-btn story-pick-btn" data-access="link"></button><button type="button" class="settings-reset-btn story-pick-btn" data-access=""></button></div>
        <p id="city-about"></p>
        <div id="city-actions"><button type="button" id="city-play-btn" class="settings-reset-btn"></button><button type="button" id="city-close-btn" class="settings-reset-btn"></button></div>
      </div>`
    ;(document.getElementById('app') || document.body).appendChild(modal)
    const close = () => modal.classList.remove('open')
    modal.querySelector('#city-close-btn').addEventListener('click', close)
    modal.querySelector('#city-play-btn').addEventListener('click', () => {
      close()
      game._closeAllMenuPanels?.()
      document.getElementById('play-btn')?.click()
    })
    modal.querySelector('#city-online-btn').addEventListener('click', () => {
      setCityOnline({ on: !cityOnline().on })
      render(modal)
    })
    modal.querySelector('.friends-picks').addEventListener('click', (e) => {
      const btn = e.target.closest?.('button')
      if (!btn) return
      setCityOnline(btn.dataset.size ? { size: Number(btn.dataset.size) } : { access: btn.dataset.access })
      render(modal)
    })
    modal.addEventListener('click', (e) => { if (e.target === modal) close() })
    modal.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
    })
  }
  render(modal)
  modal.classList.add('open')
  modal.querySelector('#city-play-btn').focus()
}

function render(modal) {
  const o = cityOnline()
  const set = (id, key) => { modal.querySelector(id).textContent = t(key) }
  set('#city-title', 'tbMode')
  set('#city-text', 'tbIntro')
  set('#city-online-btn', o.on ? 'gfNetOn' : 'gfNetOff')
  set('#city-online-hint', 'gfNetHint')
  set('#city-about', 'tbNetAbout')
  set('#city-play-btn', 'gfPlay')
  set('#city-close-btn', 'gfClose')
  const net = modal.querySelector('#city-online-btn')
  net.classList.toggle('on', o.on)
  net.setAttribute('aria-pressed', o.on ? 'true' : 'false')
  for (const b of modal.querySelectorAll('.friends-picks button')) {
    const mine = b.dataset.size ? Number(b.dataset.size) === o.size : b.dataset.access === o.access
    b.textContent = b.dataset.size ? t('gfNetSize', { n: b.dataset.size }) : t(b.dataset.access ? 'gfNetLink' : 'gfNetAnyone')
    b.disabled = !o.on
    b.classList.toggle('on', mine)
    b.setAttribute('aria-pressed', mine ? 'true' : 'false')
  }
}

// (A press of the card itself; Surprise me and the search only pick the mode.)
export function bindCityCard(game) {
  document.getElementById('game-mode-take-back')?.addEventListener('click', (e) => {
    if (e.isTrusted && !e.target.closest?.('.fav-star, [data-fav]')) openCityPanel(game)
  })
}
