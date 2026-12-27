// The way into the Gold Fog story (GoldFog.js), 2026-12-21: the homepage's
// Story button opens a small pop-up with a chapter's 10 missions (a tab
// for each chapter). Done ones are
// ticked and can be played again, the next one is open, the rest wait;
// missions not built yet say Coming Soon. Kept apart from GoldFog.js so the
// homepage never loads the 3D parts just to show a button.
import { t } from './i18n.js'
import { createFriendsGame } from './ServerBrowser.js'

// All the story's missions, in order (their names: gfMission_<id>): ten a
// chapter, Chapter 2 (The Gold Line, GoldLine.js) after Chapter 1, then Chapter 3
// (Goldmouth Island, IslandShore.js), Chapter 4 (Lumen City) and 5 (The Way
// Down, GoingDown.js).
export const MISSION_IDS = ['wake', 'lights', 'bank', 'shine', 'track', 'harbor', 'hills', 'secret', 'tower', 'collector',
  'aboard', 'ghost', 'creek', 'noon', 'frozen', 'knew', 'lost', 'voice', 'trap', 'laststop',
  'crossing', 'beach', 'street', 'payday', 'jungle', 'machine', 'vault', 'breathe', 'manor', 'lastfog',
  'crack', 'bridge', 'mall', 'skyline', 'subway', 'power', 'park', 'coaster', 'tower4', 'echo',
  'lift', 'glow', 'lantern', 'digger', 'river', 'garden', 'upside', 'lostpiece', 'everybody', 'home']
export const CHAPTER_LEN = 10
const CHAPTERS = MISSION_IDS.length / CHAPTER_LEN
// How many are built (batch 1: 2, batch 2: 4, batch 3: 6, batch 4: 8,
// batch 5: all 10; Chapter 2 batch 1: 12, batch 2: 14, batch 3: 16, batch 4: 18,
// batch 5: all 20; Chapter 3 batch 1: 22, batch 2: 24, batch 3: 26, batch 4: 28, batch 5: all 30; Chapter 4 batch 1: 32, batch 2: 34, batch 3: 38, batch 4: all 40;
// Chapter 5 batch 1: 42, batch 2: 44, batch 3: 46, batch 4: 48, batch 5: all 50).
export const PLAYABLE = 50
// How many can be played online with friends (GoldFogNet.js; batch 1: 5,
// batch 2: 10, batch 3: 15, batch 4: 20, batch 5: 25, batch 6: all 30; Chapter 4's come online as they're built).
export const ONLINE_MISSIONS = 50
// How many missions are done (0-50), this device only.
const KEY = 'gayz-goldfog'
// Two players on one computer (Couch Co-op, Buddy kind; GoldFogCoop.js):
// the pop-up's switch, kept for next time ('1' = on).
const COOP_KEY = 'gayz-goldfog-coop'

export function storyCoop() {
  try { return localStorage.getItem(COOP_KEY) === '1' } catch { return false }
}

function setStoryCoop(on) {
  try { localStorage.setItem(COOP_KEY, on ? '1' : '0') } catch { /* storage blocked */ }
}

// Online with friends: on or off, for how many, and who can join ('link' =
// only with the invite link, '' = anyone, from Global's list too).
const ONLINE_KEY = 'gayz-goldfog-online'

export function storyOnline() {
  let v = null
  try { v = JSON.parse(localStorage.getItem(ONLINE_KEY) || 'null') } catch { /* storage blocked */ }
  return { on: v?.on === true, size: v?.size === 8 ? 8 : 4, access: v?.access === '' ? '' : 'link' }
}

function setStoryOnline(change) {
  try { localStorage.setItem(ONLINE_KEY, JSON.stringify({ ...storyOnline(), ...change })) } catch { /* storage blocked */ }
}

// Penny in normal Survival (PennyPal.js), once the whole story's done: on
// unless switched off here ('0').
const PENNY_KEY = 'gayz-penny-pal'

export function pennyOn() {
  try { return localStorage.getItem(PENNY_KEY) !== '0' } catch { return true }
}

function setPennyOn(on) {
  try { localStorage.setItem(PENNY_KEY, on ? '1' : '0') } catch { /* storage blocked */ }
}

export function storyDone() {
  try {
    const n = Math.floor(Number(JSON.parse(localStorage.getItem(KEY) || '{}')?.done) || 0)
    return Math.max(0, Math.min(MISSION_IDS.length, n))
  } catch {
    return 0
  }
}

export function saveStoryDone(n) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ done: Math.max(storyDone(), n) }))
  } catch { /* storage blocked: progress not kept */ }
}

// Starts a Story game at mission i (BuildSurvival.start reads _goldFogNext).
export function startStory(game, i) {
  closeStoryPanel()
  // The first-visit "New here?" popup (TrainingEntry.js) mustn't pop up over the story.
  clearTimeout(game._trainingInviteTimer)
  game._trainingInviteTimer = null
  game._closeAllMenuPanels?.()
  const online = storyOnline()
  if (online.on) {
    game._couchNext = false
    game._trainingNext = false
    createFriendsGame(game, { mode: 'story', mission: i, size: online.size, access: online.access })
    return
  }
  // Two players: Couch Co-op's Buddy kind (Player 1's story progress counts).
  game._couchNext = storyCoop() ? 'buddy' : false
  game._trainingNext = false
  game._goldFogNext = { mission: i }
  Promise.resolve(game._enterBuildMode({ map: 'map3', play: true })).catch(() => { game._goldFogNext = null })
}

export function openStoryPanel(game) {
  let modal = document.getElementById('story-modal')
  if (!modal) {
    modal = document.createElement('div')
    modal.id = 'story-modal'
    modal.setAttribute('role', 'dialog')
    modal.setAttribute('aria-modal', 'true')
    modal.setAttribute('aria-labelledby', 'story-title')
    modal.innerHTML = `<div class="panel-box" id="story-box">
        <button type="button" id="story-close-btn" class="panel-close-btn">&times;</button>
        <h3 id="story-title"></h3>
        <div id="story-scroll">
        <p id="story-text"></p>
        <div id="story-coop"><button type="button" id="story-coop-btn" class="settings-reset-btn"></button><span id="story-coop-hint"></span></div>
        <div id="story-online"><button type="button" id="story-online-btn" class="settings-reset-btn"></button><span id="story-online-hint"></span></div>
        <div id="story-online-picks"><button type="button" class="settings-reset-btn story-pick-btn" data-size="4"></button><button type="button" class="settings-reset-btn story-pick-btn" data-size="8"></button><button type="button" class="settings-reset-btn story-pick-btn" data-access="link"></button><button type="button" class="settings-reset-btn story-pick-btn" data-access=""></button></div>
        <div id="story-penny" hidden><button type="button" id="story-penny-btn" class="settings-reset-btn"></button><span id="story-penny-hint"></span></div>
        <div id="story-chapters" role="tablist"><button type="button" class="settings-reset-btn story-chapter-btn" data-chapter="0" role="tab"></button><button type="button" class="settings-reset-btn story-chapter-btn" data-chapter="1" role="tab"></button><button type="button" class="settings-reset-btn story-chapter-btn" data-chapter="2" role="tab"></button><button type="button" class="settings-reset-btn story-chapter-btn" data-chapter="3" role="tab"></button><button type="button" class="settings-reset-btn story-chapter-btn" data-chapter="4" role="tab"></button></div>
        <ol id="story-list"></ol>
        </div>
      </div>`
    document.getElementById('app')?.appendChild(modal) || document.body.appendChild(modal)
    modal.querySelector('#story-close-btn').addEventListener('click', closeStoryPanel)
    modal.querySelector('#story-coop-btn').addEventListener('click', () => {
      setStoryCoop(!storyCoop())
      if (storyCoop()) setStoryOnline({ on: false })
      renderCoop(modal)
      renderChapter(modal, modal._chapter)
    })
    modal.querySelector('#story-online-btn').addEventListener('click', () => {
      const on = !storyOnline().on
      setStoryOnline({ on })
      if (on) setStoryCoop(false)
      renderCoop(modal)
      // (Turned on: the chapter that's online.)
      renderChapter(modal, on ? Math.min(modal._chapter, Math.floor((ONLINE_MISSIONS - 1) / CHAPTER_LEN)) : modal._chapter)
    })
    modal.querySelector('#story-penny-btn').addEventListener('click', () => {
      setPennyOn(!pennyOn())
      renderPenny(modal)
    })
    modal.querySelector('#story-online-picks').addEventListener('click', (e) => {
      const btn = e.target.closest?.('button')
      if (!btn) return
      setStoryOnline(btn.dataset.size ? { size: Number(btn.dataset.size) } : { access: btn.dataset.access })
      renderCoop(modal)
    })
    modal.querySelector('#story-chapters').addEventListener('click', (e) => {
      const btn = e.target.closest?.('button[data-chapter]')
      if (btn) renderChapter(modal, Number(btn.dataset.chapter))
    })
    modal.addEventListener('click', (e) => { if (e.target === modal) closeStoryPanel() })
    modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeStoryPanel() })
    modal.querySelector('#story-list').addEventListener('click', (e) => {
      const btn = e.target.closest?.('button[data-mission]')
      if (btn && !btn.disabled) startStory(game, Number(btn.dataset.mission))
    })
  }
  modal.querySelector('#story-title').textContent = t('gfStoryTitle')
  modal.querySelector('#story-close-btn').setAttribute('aria-label', t('gfClose'))
  renderCoop(modal)
  renderPenny(modal)
  // Opens on the chapter you're in.
  renderChapter(modal, Math.min(CHAPTERS - 1, Math.floor(storyDone() / CHAPTER_LEN)))
  modal.classList.add('open')
  ;(modal.querySelector('#story-list li.next button') || modal.querySelector('#story-close-btn')).focus()
}

function renderChapter(modal, chapter) {
  modal._chapter = chapter
  const online = storyOnline().on
  modal.querySelector('#story-text').textContent = t(['gfStoryText', 'gfStoryText2', 'gfStoryText3', 'gfStoryText4', 'gfStoryText5'][chapter])
  for (const btn of modal.querySelectorAll('.story-chapter-btn')) {
    const on = Number(btn.dataset.chapter) === chapter
    btn.textContent = t(`gfChapter${Number(btn.dataset.chapter) + 1}`)
    btn.classList.toggle('on', on)
    btn.setAttribute('aria-selected', on ? 'true' : 'false')
  }
  const done = storyDone()
  const list = modal.querySelector('#story-list')
  list.replaceChildren()
  MISSION_IDS.slice(chapter * CHAPTER_LEN, (chapter + 1) * CHAPTER_LEN).forEach((id, k) => {
    const i = chapter * CHAPTER_LEN + k
    const li = document.createElement('li')
    li.className = 'story-mission'
    const name = document.createElement('span')
    name.className = 'story-mission-name'
    name.textContent = t('gfMissionTitle', { n: k + 1, name: t(`gfMission_${id}`) })
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'settings-reset-btn story-mission-btn'
    btn.dataset.mission = String(i)
    const built = i < (online ? ONLINE_MISSIONS : PLAYABLE)
    const open = built && i <= done
    btn.disabled = !open
    btn.textContent = !built ? t(online ? 'gfNetNotYet' : 'gfSoon') : i < done ? t('gfReplay') : open ? t('gfPlay') : t('gfLocked')
    li.classList.toggle('done', i < done)
    li.classList.toggle('next', open && i === done)
    li.append(name, btn)
    list.append(li)
  })
}

function renderCoop(modal) {
  const on = storyCoop()
  const btn = modal.querySelector('#story-coop-btn')
  btn.textContent = t(on ? 'gfCoopOn' : 'gfCoopOff')
  btn.setAttribute('aria-pressed', on ? 'true' : 'false')
  btn.classList.toggle('on', on)
  modal.querySelector('#story-coop-hint').textContent = t('gfCoopHint')
  const o = storyOnline()
  const net = modal.querySelector('#story-online-btn')
  net.textContent = t(o.on ? 'gfNetOn' : 'gfNetOff')
  net.setAttribute('aria-pressed', o.on ? 'true' : 'false')
  net.classList.toggle('on', o.on)
  modal.querySelector('#story-online-hint').textContent = t('gfNetHint')
  for (const b of modal.querySelectorAll('#story-online-picks button')) {
    const mine = b.dataset.size ? Number(b.dataset.size) === o.size : b.dataset.access === o.access
    b.textContent = b.dataset.size ? t('gfNetSize', { n: b.dataset.size }) : t(b.dataset.access ? 'gfNetLink' : 'gfNetAnyone')
    b.disabled = !o.on
    b.classList.toggle('on', mine)
    b.setAttribute('aria-pressed', mine ? 'true' : 'false')
  }
}

// The prize for all 50: Penny's switch.
function renderPenny(modal) {
  modal.querySelector('#story-penny').hidden = storyDone() < MISSION_IDS.length
  const on = pennyOn()
  const btn = modal.querySelector('#story-penny-btn')
  btn.textContent = t(on ? 'gfPalOn' : 'gfPalOff')
  btn.setAttribute('aria-pressed', on ? 'true' : 'false')
  btn.classList.toggle('on', on)
  modal.querySelector('#story-penny-hint').textContent = t('gfPalHint')
}

export function closeStoryPanel() {
  document.getElementById('story-modal')?.classList.remove('open')
}

// The homepage's Story button (SettingsUI binds the homepage buttons).
export function bindStoryButton(game) {
  document.getElementById('story-btn')?.addEventListener('click', () => openStoryPanel(game))
  openChapterLink(game)
}

// A link straight to a chapter (?chapter=2 to 5): counts the ones before as
// done on this device and opens the Story pop-up there. Never lowers progress.
function openChapterLink(game) {
  let n
  try {
    const url = new URL(location.href)
    n = Number(url.searchParams.get('chapter'))
    if (![2, 3, 4, 5].includes(n)) return
    url.searchParams.delete('chapter')
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  } catch { return }
  saveStoryDone((n - 1) * CHAPTER_LEN)
  openStoryPanel(game)
}
