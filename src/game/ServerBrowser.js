// The Global panel's server list, Kirka-style (2026-10-10, Gaymi: "do the
// same like Kirka, make Global have servers too"): chat on the left, the
// servers on the right with Zombie Survival / Deathmatch / Parkour /
// Custom tabs (Custom is Coming Soon; the first tab's internal id is still
// 'main'; since 2026-11-02 Parkour lists Obstacle Course servers, mode
// 'parkour', and Deathmatch lists Deathmatch servers, mode 'dm' - and
// Duel Arena ones, 'duel', and Team Deathmatch ones, 'tdm' - and makes
// 'dm' or 'tdm' ones), a search box, a
// Create Server button and one row per server with its player count and
// Join. Joining or creating one starts Map 1 with the other players
// (PlayNet.js); the rules live in api/_lib/servers.js.
//
// Same module shape as ChatUI.js / CloudSaveUI.js: plain functions taking
// `game`, all state on the game (game._serverList, game._serverTab...).
import { noteCityGame } from './TakeBackEntry.js'
import { serverAccess } from './SocialSettings.js'
import { t } from './i18n.js'
import { modePausedText } from './PausedModes.js'
import { stopPrivate } from './PrivateStop.js'
import { banMessage, switchedOffText } from './LiveConfig.js'
import { PARTY_SERVER_MODES } from './PartyModes.js'
import { _escapeHtml } from './Game.js'
import { withToken } from './PlayerIdOwner.js'
import { DEFAULT_SKIN_DATA_URL } from './MenuAvatar3D.js'
import { PlayNet } from './PlayNet.js'
import { isEarthWorld, worldSeed } from './OpenWorld.js'
import { bindLobbyForm, showLobbyForm, modeName, ruleChip } from './CustomLobbyUI.js'
import { changedRules } from './LobbyRules.js'

// Each live tab's server mode.
const TAB_MODES = { main: 'main', parkour: 'parkour', deathmatch: 'dm' }
// Server modes a tab lists besides its own (Duel Arena sits on Deathmatch).
const TAB_ALSO = { deathmatch: ['duel', 'tdm'] }
// Every mode some other tab lists - the Zombie Survival tab lists all the
// rest (2026-11-16, Gaymi: Play games show in Global, "all modes and future
// gamemodes"), so a new mode needs no tab of its own to be listed.
const OWN_TAB_MODES = new Set(Object.entries(TAB_MODES).filter(([k]) => k !== 'main').flatMap(([k, m]) => [m, ...(TAB_ALSO[k] || [])]))
const onTab = (s, tab) => (tab === 'main' ? !OWN_TAB_MODES.has(s.mode) : s.mode === TAB_MODES[tab] || TAB_ALSO[tab]?.includes(s.mode))
// The Custom tab (2026-11-15): every custom lobby, whatever its mode
// (CustomLobbyUI.js) - and custom lobbies are only listed there.
const isCustomTab = (tab) => tab === 'custom'

// How often the open list refreshes itself.
const LIST_REFRESH_MS = 5000

// The calls to /api/servers/*. Tests swap in their own with
// game.__serversBackendForTests (same five functions) - or, to be in place
// before the game exists (an invite link joins as soon as it's loaded),
// window.__serversBackendForTests.
export function serverApi(game) {
  if (game?.__serversBackendForTests) return game.__serversBackendForTests
  if (typeof window !== 'undefined' && window.__serversBackendForTests) return window.__serversBackendForTests
  const call = async (name, body) => {
    const res = await fetch(`/api/servers/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
      keepalive: name === 'leave',
    })
    let data = null
    try { data = await res.json() } catch { /* not JSON */ }
    if (!res.ok) {
      const err = new Error(data?.error || `http-${res.status}`)
      err.code = data?.error || `http-${res.status}`
      throw err
    }
    return data
  }
  return {
    list: () => call('list'),
    create: (body) => call('create', body),
    join: (body) => call('join', body),
    leave: (body) => call('leave', body),
    sync: (body) => call('sync', body),
  }
}

const SERVER_SKIN_MAX = 50000

// An HD skin (8x/16x from Design a Skin) is too big to send to a server, so
// the others get a copy with fewer pixels - the biggest of 4x/2x/1x that
// fits - instead of the default skin.
async function serverSkin(url) {
  if (typeof url !== 'string') return DEFAULT_SKIN_DATA_URL
  if (url.length < SERVER_SKIN_MAX) return url
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    for (const k of [4, 2, 1]) {
      if (img.naturalWidth <= 64 * k) continue
      const c = document.createElement('canvas')
      c.width = 64 * k
      c.height = Math.round(img.naturalHeight * (64 * k) / img.naturalWidth)
      const ctx = c.getContext('2d')
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(img, 0, 0, c.width, c.height)
      const small = c.toDataURL('image/png')
      if (small.length < SERVER_SKIN_MAX) return small
    }
  } catch { /* falls back to the default skin */ }
  return DEFAULT_SKIN_DATA_URL
}

export async function myDetails(game) {
  const s = game.settings || {}
  // pid: the Player ID, so the Console's kick/ban can find this player
  // (api/_lib/admin.js); the server never shows it to anyone.
  // tok: my sign-in, so my badges show over my head (roles.js serverBadges).
  // Never waited for long: without it I just join without badges.
  const [skin, mine] = await Promise.all([serverSkin(s.customSkinDataUrl), Promise.race([withToken(game), new Promise((r) => setTimeout(() => r({}), 3000))])])
  return { nickname: (s.nickname || '').trim() || 'Survivor', skin, pid: s.playerId || '', ...mine }
}

export function bindServerBrowser(game) {
  const root = document.getElementById('server-browser')
  if (!root || root._bound) return
  root._bound = true
  game._serverTab = 'main'
  root.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-server-tab]')
    if (tab) {
      game._serverTab = tab.dataset.serverTab
      showLobbyForm(game, false)
      renderServerList(game)
      return
    }
    const join = e.target.closest('[data-server-join]')
    if (join && !join.disabled) {
      // A locked custom lobby: the password typed in its row goes along.
      const pass = join.closest('.server-row')?.querySelector('.server-pass')
      if (pass && !pass.value) {
        pass.focus()
        game._showHomepageToast(t('lobbyPasswordNeeded'))
        return
      }
      joinServer(game, join.dataset.serverJoin, null, pass?.value || '')
      return
    }
    if (e.target.closest('#server-create-btn')) {
      if (isCustomTab(game._serverTab)) showLobbyForm(game, true)
      else createServer(game)
    }
    else if (e.target.closest('#server-refresh-btn')) refreshServerList(game)
    else if (e.target.closest('[data-dm-kind]')) {
      game._dmKind = e.target.closest('[data-dm-kind]').dataset.dmKind
      renderDmKind(game, game._serverTab)
    }
  })
  document.getElementById('server-search')?.addEventListener('input', () => renderServerList(game))
  bindLobbyForm(game, (form) => createLobby(game, form))
  document.getElementById('server-create-name')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') createServer(game)
  })
}

export function openServerBrowser(game) {
  bindServerBrowser(game)
  const name = document.getElementById('server-create-name')
  if (name) name.placeholder = t('serverNamePlaceholder')
  const search = document.getElementById('server-search')
  if (search) search.placeholder = t('serverSearchPlaceholder')
  refreshServerList(game)
  clearInterval(game._serverListTimer)
  game._serverListTimer = setInterval(() => refreshServerList(game), LIST_REFRESH_MS)
}

export function closeServerBrowser(game) {
  clearInterval(game._serverListTimer)
  game._serverListTimer = null
}

export async function refreshServerList(game) {
  try {
    game._serverList = await serverApi(game).list()
    game._serverListError = false
  } catch {
    game._serverListError = true
  }
  renderServerList(game)
}

export function renderServerList(game) {
  const root = document.getElementById('server-browser')
  if (!root) return
  const tab = game._serverTab || 'main'
  for (const b of root.querySelectorAll('[data-server-tab]')) b.classList.toggle('active', b.dataset.serverTab === tab)
  const list = document.getElementById('server-list')
  const line = document.getElementById('server-count-line')
  const tools = document.getElementById('server-tools')
  if (!list) return
  const custom = isCustomTab(tab)
  const soon = !TAB_MODES[tab] && !custom
  if (tools) tools.style.display = soon || game._lobbyFormOpen ? 'none' : ''
  // The Custom tab's button makes a custom lobby (the form), not a plain server.
  const createBtn = document.getElementById('server-create-btn')
  if (createBtn) createBtn.textContent = t(custom ? 'lobbyCreateBtn' : 'serverCreateBtn')
  const nameBox = document.getElementById('server-create-name')
  if (nameBox) nameBox.hidden = custom
  renderDmKind(game, tab)
  if (game._lobbyFormOpen) return
  if (soon) {
    if (line) line.textContent = ''
    const soonKey = { deathmatch: 'serverDeathmatchSoon', parkour: 'serverParkourSoon' }[tab] || 'serverCustomSoon'
    list.innerHTML = `<p class="server-empty">${_escapeHtml(t(soonKey))}</p>`
    return
  }
  const q = (document.getElementById('server-search')?.value || '').trim().toLowerCase()
  const all = (game._serverList || []).filter((s) => (custom ? s.custom : !s.custom && onTab(s, tab)))
  const shown = all.filter((s) => !q || String(s.name).toLowerCase().includes(q) || String(s.id).toLowerCase().includes(q))
  if (line) line.textContent = game._serverListError ? '' : t('serverCountLine', { n: all.length })
  if (game._serverListError) {
    list.innerHTML = `<p class="server-empty">${_escapeHtml(t('serverListError'))}</p>`
    return
  }
  if (!shown.length) {
    list.innerHTML = `<p class="server-empty">${_escapeHtml(t(all.length ? 'serverNoMatch' : 'serverNoneYet'))}</p>`
    return
  }
  // A refresh keeps a password being typed (it was wiped, 2026-12-03).
  const typed = new Map()
  let typing = ''
  for (const row of list.querySelectorAll('.server-row')) {
    const id = row.querySelector('[data-server-join]')?.dataset.serverJoin
    const pass = row.querySelector('.server-pass')
    if (!id || !pass) continue
    if (pass.value) typed.set(id, pass.value)
    if (document.activeElement === pass) typing = id
  }
  list.innerHTML = shown.map((s, i) => {
    const full = s.players >= s.max
    return `<div class="server-row${full ? ' full' : ''}">
      <span class="server-num">${i + 1}.</span>
      <span class="server-name">${_escapeHtml(s.name)}</span>
      <span class="server-id">${_escapeHtml(s.id)}</span>
      ${s.wave ? `<span class="server-wave">${_escapeHtml(t('buildPlayWave', { n: Number(s.wave) || 0 }))}</span>` : ''}
      ${custom ? lobbyBits(s) : ''}
      ${tab === 'deathmatch' || (tab === 'main' && s.mode !== 'main') ? `<span class="lobby-row-info"><span class="lobby-chip lobby-mode-chip">${_escapeHtml(modeName(s.mode))}</span></span>` : ''}
      <span class="server-players">${Number(s.players) || 0} / ${Number(s.max) || 0}</span>
      <button type="button" class="mini-action-btn server-join-btn" data-server-join="${_escapeHtml(s.id)}"${full ? ' disabled' : ''}>${_escapeHtml(t(full ? 'serverFull' : 'serverJoin'))}</button>
    </div>`
  }).join('')
  if (!typed.size && !typing) return
  for (const row of list.querySelectorAll('.server-row')) {
    const id = row.querySelector('[data-server-join]')?.dataset.serverJoin
    const pass = row.querySelector('.server-pass')
    if (!id || !pass) continue
    if (typed.has(id)) pass.value = typed.get(id)
    if (id === typing) pass.focus()
  }
}

// A custom lobby's row: its mode, the rules that aren't normal, and a
// password box if it's locked.
function lobbyBits(s) {
  const chips = changedRules(s.rules).map((r) => `<span class="lobby-chip">${_escapeHtml(ruleChip(r))}</span>`).join('')
  return `<span class="lobby-row-info"><span class="lobby-chip lobby-mode-chip">${_escapeHtml(modeName(s.mode))}</span>${s.waiting ? `<span class="lobby-chip lobby-mode-chip">${_escapeHtml(t('waitListChip'))}</span>` : ''}${chips}</span>${s.locked ? `<input type="password" class="nickname-input server-pass" maxlength="24" autocomplete="off" placeholder="${_escapeHtml(t('lobbyPassword'))}" aria-label="${_escapeHtml(t('lobbyPassword'))}" />` : ''}`
}

function setBusy(game, busy) {
  game._serverBusy = busy
  for (const b of document.querySelectorAll('#server-browser button')) {
    if (b.dataset.serverTab) continue
    if (busy) b.dataset.wasDisabled = b.disabled ? '1' : ''
    b.disabled = busy || b.dataset.wasDisabled === '1'
  }
}

// Global > Deathmatch: Create Server makes a free-for-all ('dm') or a
// Team Deathmatch ('tdm') server - the Team one at your team size (Game
// Mode > Deathmatch, settings.tdmSize). Starts on whichever Deathmatch
// you last picked in Game Mode.
function dmKind(game) {
  if (!game._dmKind) game._dmKind = game.settings.selectedGameMode === 'teamDeathmatch' ? 'tdm' : 'dm'
  return game._dmKind
}

function renderDmKind(game, tab) {
  const wrap = document.getElementById('server-dm-kind')
  if (!wrap) return
  wrap.hidden = tab !== 'deathmatch'
  if (wrap.hidden) return
  const kind = dmKind(game)
  for (const b of wrap.querySelectorAll('[data-dm-kind]')) b.classList.toggle('active', b.dataset.dmKind === kind)
  const ffa = document.getElementById('server-kind-ffa')
  if (ffa) ffa.textContent = t('dmKindFfa')
  const team = document.getElementById('server-kind-team')
  const n = game.settings.tdmSize || 4
  if (team) team.textContent = t('dmKindTeam', { n })
}

async function createServer(game) {
  if (game._serverBusy) return
  const name = (document.getElementById('server-create-name')?.value || '').trim()
  if (stopPrivate(game, name)) return
  setBusy(game, true)
  try {
    const mode = game._serverTab === 'deathmatch' ? dmKind(game) : TAB_MODES[game._serverTab] || 'main'
    const info = await serverApi(game).create({ ...(await myDetails(game)), name, mode, access: serverAccess(game.settings) })
    enterServer(game, { ...info, name: name || info.name })
  } catch (err) {
    if (err?.code === 'switched-off') game._showHomepageToast(switchedOffText('online'))
    else if (err?.code === 'mode-off') game._showHomepageToast(modePausedText())
    else game._showHomepageToast(err?.code === 'banned' ? banMessage() || t('serverBannedToast') : t('serverCreateFailed'))
  } finally {
    setBusy(game, false)
  }
}

// The story or Take Back the City with friends (GoldFogEntry.js,
// TakeBackEntry.js): a game for `size` (4 or 8), found by its link only
// (access 'link') or by anyone in Global's list too. what: { mode, size,
// access, mission? }
export async function createFriendsGame(game, what) {
  if (game._serverBusy) return
  setBusy(game, true)
  try {
    const info = await serverApi(game).create({ ...(await myDetails(game)), name: '', ...what })
    if (what.mode === 'city') noteCityGame(info.serverId)
    enterServer(game, info)
  } catch (err) {
    if (err?.code === 'switched-off') game._showHomepageToast(switchedOffText('online'))
    else if (err?.code === 'mode-off') game._showHomepageToast(modePausedText())
    else game._showHomepageToast(err?.code === 'banned' ? banMessage() || t('serverBannedToast') : t('serverCreateFailed'))
  } finally {
    setBusy(game, false)
  }
}

// The Create Custom Lobby form's Create button (CustomLobbyUI.js).
async function createLobby(game, form) {
  if (game._serverBusy) return
  if (stopPrivate(game, form.name)) return
  setBusy(game, true)
  try {
    const info = await serverApi(game).create({ ...(await myDetails(game)), name: form.name, mode: form.mode, custom: true, rules: form.rules, password: form.password, access: serverAccess(game.settings) })
    game._lobbyDraft = null
    showLobbyForm(game, false)
    enterServer(game, { ...info, name: form.name || info.name, password: form.password })
  } catch (err) {
    if (err?.code === 'switched-off') game._showHomepageToast(switchedOffText('online'))
    else if (err?.code === 'mode-off') game._showHomepageToast(modePausedText())
    else game._showHomepageToast(err?.code === 'banned' ? banMessage() || t('serverBannedToast') : t('serverCreateFailed'))
  } finally {
    setBusy(game, false)
  }
}

export async function joinServer(game, serverId, drop = null, password = '') {
  if (game._serverBusy) return
  setBusy(game, true)
  try {
    const info = await serverApi(game).join({ ...(await myDetails(game)), serverId, ...(drop ? { drop } : {}), ...(password ? { password } : {}) })
    // Kept so a dropped connection gets back in (PlayNet._rejoin).
    if (password) info.password = password
    // The owner dropping in (OwnerDropIn.js): the pass goes along so a
    // dropped connection gets back in the same way.
    if (drop && info.owner) info.drop = drop
    enterServer(game, info)
  } catch (err) {
    if (err?.code === 'banned') game._showHomepageToast(banMessage() || t('serverBannedToast'))
    else if (err?.code === 'switched-off') game._showHomepageToast(switchedOffText('online'))
    else game._showHomepageToast(t(err?.code === 'full' ? 'serverFullToast' : err?.code === 'gone' ? 'serverGoneToast' : err?.code === 'locked' ? 'serverLockedToast' : err?.code === 'kicked' ? 'kickYouToast' : err?.code === 'password' ? 'lobbyWrongPassword' : 'serverJoinFailed'))
    refreshServerList(game)
  } finally {
    setBusy(game, false)
  }
}

// Into Map 1 with the others (Game._enterBuildMode starts the run).
function enterServer(game, info) {
  closeServerBrowser(game)
  game._enterBuildMode({ map: 'map3', play: true, server: info })
}

// --- Invite Friends (2026-10-18, Gaymi: "when clicking escape in gameplay
// add a invite friends where a link will pop up for you to invite your
// friends to join you") ---

// The link that joins a server.
export function inviteLink(serverId) {
  return `${location.origin}/?join=${encodeURIComponent(serverId)}`
}

// A solo game becomes a server, right where it is: the run keeps going,
// now synced (PlayNet), and the server remembers this world (land seed,
// Earth or not, the spawn-map place) so friends joining get the same land
// and start where you did. Resolves the PlayNet, or throws.
// A server id made here (same letters as api/_lib/servers.js), so the
// invite link can show before the server exists.
const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export function newServerId() {
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  return [...bytes].map((n) => ID_CHARS[n % ID_CHARS.length]).join('')
}

// Infection games make Infection servers (Infection.js), Shrinking Zone
// games Zone servers (ShrinkZone.js), party games their own (PartyModes.js).
const serverMode = (survival) => (survival?.cfg?.mode === 'infection' ? 'infection' : survival?.cfg?.mode === 'zombieBoss' ? 'zboss' : survival?.cfg?.mode === 'shrinkingZone' ? 'zone' : survival?.cfg?.mode === 'towerDefense' ? 'td' : survival?.cfg?.mode === 'escapeRoom' ? 'escape' : survival?.cfg?.mode === 'escapeRace' ? 'escapeSolo' : PARTY_SERVER_MODES[survival?.cfg?.mode] || (survival?.takeBack ? 'city' : 'main'))

export async function makeGameJoinable(game, survival, id = newServerId()) {
  if (survival.net && !survival.net.closed) return survival.net
  // Already ready for friends (a lobby): it just becomes a server game now.
  if (survival.lobby && !survival.lobby.closed) {
    const lobby = survival.lobby
    lobby._promote()
    return lobby
  }
  const world = game.buildMode?.world?.active ? { seed: worldSeed(), earth: isEarthWorld(), pick: survival._spawnPick || null } : null
  const info = await serverApi(game).create({ ...(await myDetails(game)), name: '', mode: serverMode(survival), world, id, access: survival.takeBack ? 'link' : serverAccess(game.settings) })
  const net = new PlayNet(game, { ...info, world })
  survival.net = net
  net.attach(survival)
  survival.takeBack?.goOnline()
  return net
}

// A solo game from the homepage is a server from the start, so the
// address bar is its invite link right away (2026-10-26, Gaymi: "it still
// says gayz.vercel.app (map editor) until I click the invite link") - see
// PlayNet's header. Since 2026-11-16 it's listed in Global too (Gaymi:
// "when you click play button on homepage it should auto create a server in
// the global"), unless Who Can Join is Link Only or Nobody (`access`).
// Offline, or if it can't be made, the game stays solo.
export async function openLobby(game, survival) {
  if (survival.net || survival.lobby || (typeof navigator !== 'undefined' && navigator.onLine === false)) return null
  const world = game.buildMode?.world?.active ? { seed: worldSeed(), earth: isEarthWorld(), pick: survival._spawnPick || null } : null
  const api = serverApi(game)
  const info = await api.create({ ...(await myDetails(game)), name: '', mode: serverMode(survival), world, id: newServerId(), access: serverAccess(game.settings) })
  if (!info?.serverId || !info.token) return null
  // The game ended (or got a server another way) while this was made.
  if (!survival.active || survival.net || survival.lobby) {
    api.leave({ serverId: info.serverId, playerId: info.playerId, token: info.token }).catch(() => { /* times out */ })
    return null
  }
  const net = new PlayNet(game, { ...info, world }, { lobby: true })
  survival.lobby = net
  net.attach(survival)
  return net
}

// Opened with ?join=CODE (an invite link): join that server once the game
// has loaded, and take the code out of the address bar. &drop=PASS: the
// owner dropping in (the server checks the pass; OwnerDropIn.js).
export function joinFromLink(game) {
  let code = null
  let drop = null
  try {
    const q = new URLSearchParams(location.search)
    code = q.get('join')
    drop = q.get('drop')
    // &monster=brute-3: straight into being one, 3x as tough (BeMonster.js).
    const mon = /^([a-z]{1,20})-(\d{1,2})$/.exec(drop && q.get('monster') || '')
    game._dropMonster = mon ? { kind: mon[1], hp: Number(mon[2]) } : null
  } catch { /* no URL */ }
  if (!code || !/^[A-Za-z0-9]{4,40}$/.test(code)) return
  if (drop && !/^[A-Za-z0-9_-]{32}$/.test(drop)) drop = null
  try {
    const url = new URL(location.href)
    url.searchParams.delete('join')
    url.searchParams.delete('drop')
    url.searchParams.delete('monster')
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  } catch { /* leave the address alone */ }
  joinServer(game, code, drop)
}
