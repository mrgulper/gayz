// The Global panel's Custom tab (2026-11-15, spin ring plan Batch 4):
// custom lobbies, where the host sets the rules (LobbyRules.js). The tab
// lists the custom lobbies (ServerBrowser.renderServerList) and has a
// Create Custom Lobby button that swaps the list for this form: name,
// mode, players, password, ring or guns, friendly fire, and how strong the
// zombies and the players are. Every value picker has a Custom choice to
// type your own number (Gaymi's "always add custom").
//
// Same module shape as ServerBrowser.js: plain functions taking `game`.
import { t } from './i18n.js'
import { _escapeHtml } from './Game.js'
import { PARTY_SERVER_MODES } from './PartyModes.js'
import { lobbyCode, readLobbyCode, copyText } from './ShareCodes.js'
import { renderSavedLobbies, savedLobbyClick, savedLobbyRename } from './SavedLobbyRules.js'
import { COMING_SOON_WEAPON_IDS } from './ComingSoonWeapons.js'
import { LOBBY_CUP_MODES, LOBBY_GUNS, LOBBY_GUN_MODES, GUN_PRESETS, gunPresetOf, LOBBY_LIVES_MODES, LOBBY_SKY_MODES, LOBBY_WEATHERS, LOBBY_ZOMBIES, ZOMBIE_PRESETS, zombiePresetOf, LOBBY_PICKS, LOBBY_ZOMBIE_MODES, LOBBY_PARTY_MODES, LOBBY_RING_MODES, LOBBY_TEAM_MODES, PASSWORD_MAX, cleanLobbyRules, defaultLobbyRules, rewardMult, changedRules } from './LobbyRules.js'

// A server mode -> the game mode it plays (BuildSurvival.start does the same).
const PARTY_BY_SERVER = Object.fromEntries(Object.entries(PARTY_SERVER_MODES).map(([k, v]) => [v, k]))
export function gameModeOf(serverMode) {
  return { main: 'classic', zone: 'shrinkingZone', td: 'towerDefense', infection: 'infection', zboss: 'zombieBoss', escape: 'escapeRoom', escapeSolo: 'escapeRace' }[serverMode] || PARTY_BY_SERVER[serverMode] || 'classic'
}
export function modeName(serverMode) {
  if (serverMode === 'story') return t('gfStoryBtn')
  if (serverMode === 'city') return t('tbMode')
  const m = gameModeOf(serverMode)
  return t(`topBarMode${m[0].toUpperCase()}${m.slice(1)}`)
}

// How a picked value reads: "2x", "150", "6 players", "Every 5 waves".
export function pickText(k, v) {
  if (k === 'max') return t('lobbyPlayersN', { n: v })
  if (k === 'boss') return v ? t('lobbyBossEvery', { n: v }) : t('lobbyBossDefault')
  if (k === 'hp') return String(v)
  if (k === 'lives') return v ? String(v) : t('livesNoLimit')
  if (k === 'hour') return { '-1': t('lobbySkyNormal'), 12: t('buildTime_day'), 18: t('buildTime_sunset'), 0: t('buildTime_night') }[v] || `${v}:00`
  if (k === 'cup') return v ? t('cupRounds', { n: v }) : t('cupOff')
  return `${v}x`
}

// One rule that differs from normal, as a short chip: "Zombie health 2x".
export function ruleChip([k, v]) {
  if (k === 'ring') return t('lobbyRingChip')
  if (k === 'ff') return t('lobbyFfChip')
  if (k === 'guns') return gunChip(v)
  if (k === 'zk') return zombieChip(v)
  if (k === 'wx') return `${t('lobbySkyWeather')}: ${t(`buildWeather_${v}`)}`
  if (k === 'cap') return t('lobbyCapChip')
  if (k === 'raffle') return t('lobbyRaffleChip')
  if (k === 'wait') return t('waitTitle')
  return `${t(`lobbyRule_${k}`)} ${pickText(k, v)}`
}

const weaponName = (id) => t(`weapon${id[0].toUpperCase()}${id.slice(1)}`)

// "Weapons: Blades only", "Weapons: Havoc, Fang", "Weapons: 7 allowed".
function gunChip(guns) {
  const preset = gunPresetOf(guns)
  const ids = guns.split(',')
  const what = preset !== 'custom' ? t(`gunRule_${preset}`) : ids.length <= 3 ? ids.map(weaponName).join(', ') : t('gunRuleCount', { n: ids.length })
  return `${t('lobbyWeapons')}: ${what}`
}

// A gun nobody can use yet: shown, but no tick to give (and never sent).
const soonGun = (id) => `<div class="lobby-gun lobby-gun-soon" data-soon-gun="${id}" aria-disabled="true"><span>${_escapeHtml(weaponName(id))}</span><span class="weapon-soon-tag">${_escapeHtml(t('crateComingSoonTag'))}</span></div>`

// Gun Rules: the ready choices, and a tick for every weapon under Custom.
function gunsHtml(guns, custom) {
  const preset = custom ? 'custom' : gunPresetOf(guns)
  const on = guns ? guns.split(',') : LOBBY_GUNS
  const opts = [...Object.keys(GUN_PRESETS), 'custom'].map((k) => `<option value="${k}"${k === preset ? ' selected' : ''}>${_escapeHtml(k === 'custom' ? t('lobbyCustomChoice') : t(`gunRule_${k}`))}</option>`).join('')
  return `<label class="lobby-field"><span>${_escapeHtml(t('gunRuleLabel'))}</span><select class="nickname-input lobby-select" id="lobby-guns">${opts}</select></label>
    ${preset === 'custom' ? `<div class="lobby-guns" id="lobby-gun-list" role="group" aria-label="${_escapeHtml(t('gunRuleLabel'))}">${LOBBY_GUNS.map((id) => `<label class="lobby-gun"><input type="checkbox" class="audio-checkbox" data-gun="${id}"${on.includes(id) ? ' checked' : ''} /><span>${_escapeHtml(weaponName(id))}</span></label>`).join('')}${COMING_SOON_WEAPON_IDS.map(soonGun).join('')}</div>
    <p class="lobby-note">${_escapeHtml(t('gunRuleNote'))}</p>` : ''}`
}

// "Zombies: Skeletons", "Zombies: Brute, Crawler", "Zombies: 7 kinds".
function zombieChip(zk) {
  const preset = zombiePresetOf(zk)
  const ids = zk.split(',')
  const what = preset !== 'custom' ? t(`zombieRule_${preset}`) : ids.length <= 3 ? ids.map((id) => t(`book_${id}`)).join(', ') : t('zombieRuleCount', { n: ids.length })
  return `${t('lobbyZombiesHeading')}: ${what}`
}

// Zombie Picker: the ready choices, and a tick for every kind under Custom.
function zombiesHtml(zk, custom) {
  const preset = custom ? 'custom' : zombiePresetOf(zk)
  const ids = Object.keys(LOBBY_ZOMBIES)
  const on = zk ? zk.split(',') : ids
  const opts = [...Object.keys(ZOMBIE_PRESETS), 'custom'].map((k) => `<option value="${k}"${k === preset ? ' selected' : ''}>${_escapeHtml(k === 'custom' ? t('lobbyCustomChoice') : t(`zombieRule_${k}`))}</option>`).join('')
  return `<label class="lobby-field"><span>${_escapeHtml(t('zombieRuleLabel'))}</span><select class="nickname-input lobby-select" id="lobby-zombies">${opts}</select></label>
    ${preset === 'custom' ? `<div class="lobby-guns" id="lobby-zombie-list" role="group" aria-label="${_escapeHtml(t('zombieRuleLabel'))}">${ids.map((id) => `<label class="lobby-gun"><input type="checkbox" class="audio-checkbox" data-zombie="${id}"${on.includes(id) ? ' checked' : ''} /><span>${_escapeHtml(t(`book_${id}`))}</span></label>`).join('')}</div>` : ''}
    ${preset === 'all' ? '' : `<p class="lobby-note">${_escapeHtml(t('zombieRuleNote'))}</p>`}`
}

// Lobby Sky: the hour it's held at, and one weather (every kind is listed).
function skyHtml(r) {
  const opts = ['', ...LOBBY_WEATHERS].map((w) => `<option value="${w}"${w === r.wx ? ' selected' : ''}>${_escapeHtml(w ? t(`buildWeather_${w}`) : t('lobbySkyNormal'))}</option>`).join('')
  return `<h4 class="lobby-sub">${_escapeHtml(t('lobbySkyHeading'))}</h4>${pickerHtml('hour', r.hour)}
    <label class="lobby-field"><span>${_escapeHtml(t('lobbySkyWeather'))}</span><select class="nickname-input lobby-select" id="lobby-weather">${opts}</select></label>
    <p class="lobby-note">${_escapeHtml(t('lobbySkyNote'))}</p>`
}

function pickerHtml(k, value) {
  const p = LOBBY_PICKS[k]
  const custom = !p.choices.includes(value)
  const opts = p.choices.map((c) => `<option value="${c}"${!custom && c === value ? ' selected' : ''}>${_escapeHtml(pickText(k, c))}</option>`).join('')
  return `<label class="lobby-field">
    <span>${_escapeHtml(t(`lobbyRule_${k}`))}</span>
    <span class="lobby-pick">
      <select class="nickname-input lobby-select" data-pick="${k}">${opts}<option value="custom"${custom ? ' selected' : ''}>${_escapeHtml(t('lobbyCustomChoice'))}</option></select>
      <input type="number" class="nickname-input lobby-number" data-pick-num="${k}" min="${p.low ?? p.min}" max="${p.max}" step="${p.step}" value="${value}" aria-label="${_escapeHtml(t(`lobbyRule_${k}`))}"${custom ? '' : ' hidden'} />
    </span>
  </label>`
}

// Lobby Cup: the mode of every round after the first (the lobby's own).
function cupModesHtml(r) {
  const picks = r.cupm ? r.cupm.split(',') : []
  let out = ''
  for (let i = 1; i < r.cup; i++) {
    const opts = ['?', ...LOBBY_CUP_MODES].map((m) => `<option value="${m}"${m === (picks[i - 1] || '?') ? ' selected' : ''}>${_escapeHtml(m === '?' ? t('cupSurprise') : modeName(m))}</option>`).join('')
    out += `<label class="lobby-field"><span>${_escapeHtml(t('cupRoundN', { n: i + 1 }))}</span><select class="nickname-input lobby-select" data-cup-mode="${i}">${opts}</select></label>`
  }
  return r.cup ? `${out}<p class="lobby-note">${_escapeHtml(t('cupNote'))}</p>` : ''
}

// Another number of rounds: only these rows are made again, so a click on
// Create right after typing a number still lands.
function drawCupModes(game) {
  const box = document.getElementById('lobby-cup-modes')
  const r = game._lobbyDraft?.rules
  if (!box || !r || box.dataset.n === String(r.cup)) return
  box.dataset.n = String(r.cup)
  box.innerHTML = cupModesHtml(r)
}

function modeOptions(selected) {
  const opt = (m) => `<option value="${m}"${m === selected ? ' selected' : ''}>${_escapeHtml(modeName(m))}</option>`
  return `<optgroup label="${_escapeHtml(t('lobbyZombieModes'))}">${LOBBY_ZOMBIE_MODES.map(opt).join('')}</optgroup><optgroup label="${_escapeHtml(t('lobbyPartyModes'))}">${LOBBY_PARTY_MODES.map(opt).join('')}</optgroup>`
}

// Swaps the Custom tab's list for the form (or back).
export function showLobbyForm(game, on) {
  game._lobbyFormOpen = !!on
  const form = document.getElementById('custom-lobby-form')
  const list = document.getElementById('server-list')
  const line = document.getElementById('server-count-line')
  if (!form) return
  form.hidden = !on
  if (list) list.hidden = !!on
  if (line) line.hidden = !!on
  if (on) {
    game._lobbyCodeMsg = ''
    game._lobbySavedMsg = ''
    game._lobbySure = ''
    renderLobbyForm(game)
  }
}

export function renderLobbyForm(game) {
  const form = document.getElementById('custom-lobby-form')
  if (!form) return
  const r = cleanLobbyRules(game._lobbyDraft?.rules) || defaultLobbyRules()
  const mode = game._lobbyDraft?.mode || 'main'
  const ringMode = LOBBY_RING_MODES.includes(mode)
  const zombies = LOBBY_RING_MODES.includes(mode)
  form.innerHTML = `
    <h3 class="lobby-title">${_escapeHtml(t('lobbyCreateTitle'))}</h3>
    <div class="lobby-saved" id="lobby-saved"></div>
    <label class="lobby-field"><span>${_escapeHtml(t('lobbyName'))}</span><input type="text" class="nickname-input" id="lobby-name" maxlength="24" autocomplete="off" placeholder="${_escapeHtml(t('serverNamePlaceholder'))}" value="${_escapeHtml(game._lobbyDraft?.name || '')}" /></label>
    <label class="lobby-field"><span>${_escapeHtml(t('lobbyMode'))}</span><select class="nickname-input lobby-select" id="lobby-mode">${modeOptions(mode)}</select></label>
    ${pickerHtml('max', r.max)}
    <label class="lobby-field"><span>${_escapeHtml(t('lobbyPassword'))}</span><input type="text" class="nickname-input" id="lobby-password" maxlength="${PASSWORD_MAX}" autocomplete="off" placeholder="${_escapeHtml(t('lobbyPasswordNone'))}" value="${_escapeHtml(game._lobbyDraft?.password || '')}" /></label>
    ${ringMode ? `<label class="lobby-field"><span>${_escapeHtml(t('lobbyWeapons'))}</span><select class="nickname-input lobby-select" id="lobby-ring"><option value="guns"${r.ring ? '' : ' selected'}>${_escapeHtml(t('lobbyGunsChoice'))}</option><option value="ring"${r.ring ? ' selected' : ''}>${_escapeHtml(t('lobbyRingChoice'))}</option></select></label>` : ''}
    ${LOBBY_GUN_MODES.includes(mode) && !(ringMode && r.ring) ? gunsHtml(r.guns, game._lobbyDraft?.gunsCustom) : ''}
    ${ringMode && r.ring ? `<label class="lobby-field lobby-check"><input type="checkbox" class="audio-checkbox" id="lobby-ff"${r.ff ? ' checked' : ''} /><span>${_escapeHtml(t('lobbyFf'))}</span></label>` : ''}
    ${LOBBY_TEAM_MODES.includes(mode) ? `<label class="lobby-field lobby-check"><input type="checkbox" class="audio-checkbox" id="lobby-cap"${r.cap ? ' checked' : ''} /><span>${_escapeHtml(t('lobbyCap'))}</span></label>` : ''}
    <label class="lobby-field lobby-check"><input type="checkbox" class="audio-checkbox" id="lobby-raffle"${r.raffle ? ' checked' : ''} /><span>${_escapeHtml(t('lobbyRaffle'))}</span></label>
    <label class="lobby-field lobby-check"><input type="checkbox" class="audio-checkbox" id="lobby-wait"${r.wait ? ' checked' : ''} /><span>${_escapeHtml(t('lobbyWait'))}</span></label>
    ${LOBBY_CUP_MODES.includes(mode) ? `${pickerHtml('cup', r.cup)}<div class="lobby-cup-modes" id="lobby-cup-modes" data-n="${r.cup}">${cupModesHtml(r)}</div>` : ''}
    ${LOBBY_SKY_MODES.includes(mode) ? skyHtml(r) : ''}
    ${zombies ? `<h4 class="lobby-sub">${_escapeHtml(t('lobbyZombiesHeading'))}</h4>${zombiesHtml(r.zk, game._lobbyDraft?.zombiesCustom)}${pickerHtml('zh', r.zh)}${pickerHtml('zc', r.zc)}${pickerHtml('boss', r.boss)}` : ''}
    <h4 class="lobby-sub">${_escapeHtml(t('lobbyPlayersHeading'))}</h4>
    ${LOBBY_LIVES_MODES.includes(mode) ? `${pickerHtml('lives', r.lives)}<p class="lobby-note">${_escapeHtml(t('livesNote'))}</p>` : ''}
    ${pickerHtml('hp', r.hp)}${pickerHtml('dmg', r.dmg)}${pickerHtml('spd', r.spd)}
    <p class="lobby-reward" id="lobby-reward">${_escapeHtml(rewardLine(r))}</p>
    <div class="share-code-box lobby-share">
      <h4 class="lobby-sub">${_escapeHtml(t('shareCodeLobbyTitle'))}</h4>
      <div class="share-code-row">
        <input type="text" class="nickname-input share-code-input" id="lobby-code-input" maxlength="1200" autocomplete="off" spellcheck="false" placeholder="${_escapeHtml(t('shareCodePaste'))}" aria-label="${_escapeHtml(t('shareCodePaste'))}" />
        <button type="button" class="mini-action-btn" id="lobby-code-use">${_escapeHtml(t('shareCodeUse'))}</button>
        <button type="button" class="mini-action-btn" id="lobby-code-copy">${_escapeHtml(t('shareCodeCopy'))}</button>
      </div>
      <p class="share-code-status" id="lobby-code-status" aria-live="polite">${_escapeHtml(game._lobbyCodeMsg || '')}</p>
    </div>
    <div class="lobby-buttons">
      <button type="button" class="mini-action-btn" id="lobby-cancel-btn">${_escapeHtml(t('lobbyCancel'))}</button>
      <button type="button" class="mini-action-btn" id="lobby-create-btn">${_escapeHtml(t('lobbyCreate'))}</button>
    </div>`
  renderSavedLobbies(game)
}

export function rewardLine(r) {
  const m = rewardMult(r)
  return m < 1 ? t('lobbyRewardLess', { n: Math.round(m * 100) }) : t('lobbyRewardFull')
}

// What the form says now: { name, mode, password, rules }.
export function readLobbyForm() {
  const val = (id) => document.getElementById(id)?.value ?? ''
  const rules = defaultLobbyRules()
  for (const k of Object.keys(LOBBY_PICKS)) {
    const sel = document.querySelector(`[data-pick="${k}"]`)
    if (!sel) continue
    rules[k] = sel.value === 'custom' ? Number(document.querySelector(`[data-pick-num="${k}"]`)?.value) : Number(sel.value)
  }
  const ring = document.getElementById('lobby-ring')
  if (ring) rules.ring = ring.value !== 'guns'
  rules.ff = !!document.getElementById('lobby-ff')?.checked
  const mode = val('lobby-mode') || 'main'
  rules.cap = LOBBY_TEAM_MODES.includes(mode) && !!document.getElementById('lobby-cap')?.checked
  rules.raffle = !!document.getElementById('lobby-raffle')?.checked
  rules.wait = !!document.getElementById('lobby-wait')?.checked
  rules.wx = val('lobby-weather')
  rules.cupm = [...document.querySelectorAll('[data-cup-mode]')].map((s) => s.value).join()
  // Custom starts from the weapons ticked last (or the choice before it).
  const guns = document.getElementById('lobby-guns')
  const ticks = [...document.querySelectorAll('#lobby-gun-list [data-gun]')]
  const gunsCustom = guns?.value === 'custom'
  if (gunsCustom && ticks.length) rules.guns = ticks.filter((b) => b.checked).map((b) => b.dataset.gun).join() || 'melee'
  else if (guns && !gunsCustom) rules.guns = GUN_PRESETS[guns.value] || ''
  const zombies = document.getElementById('lobby-zombies')
  const kinds = [...document.querySelectorAll('#lobby-zombie-list [data-zombie]')]
  const zombiesCustom = zombies?.value === 'custom'
  if (zombiesCustom && kinds.length) rules.zk = kinds.filter((b) => b.checked).map((b) => b.dataset.zombie).join() || 'zombie'
  else if (zombies && !zombiesCustom) rules.zk = ZOMBIE_PRESETS[zombies.value] || ''
  return { gunsCustom, zombiesCustom, name: val('lobby-name').trim(), mode, password: val('lobby-password'), rules: cleanLobbyRules(rules) }
}

// The form's own clicks and changes (ServerBrowser.bindServerBrowser calls
// this once). create: makes the lobby from the form.
export function bindLobbyForm(game, create) {
  const form = document.getElementById('custom-lobby-form')
  if (!form || form._bound) return
  form._bound = true
  form.addEventListener('change', (e) => {
    if (e.target.id === 'lobby-code-input') return
    if (e.target.matches('[data-saved-name]')) return savedLobbyRename(e.target)
    const sel = e.target.closest('[data-pick]')
    if (sel) {
      const num = form.querySelector(`[data-pick-num="${sel.dataset.pick}"]`)
      if (num) {
        num.hidden = sel.value !== 'custom'
        // (Normal has no number of its own to start from.)
        const pick = LOBBY_PICKS[sel.dataset.pick]
        if (!num.hidden && pick.low !== undefined && Number(num.value) < pick.low) num.value = String(pick.start)
        if (!num.hidden) num.focus()
      }
    }
    const was = game._lobbyDraft?.rules.guns || ''
    const wasKinds = game._lobbyDraft?.rules.zk || ''
    game._lobbyDraft = readLobbyForm()
    drawCupModes(game)
    // Just switched to Custom: the ticks start as the choice before it.
    if (e.target.id === 'lobby-guns' && game._lobbyDraft.gunsCustom) game._lobbyDraft.rules.guns = was
    if (e.target.id === 'lobby-zombies' && game._lobbyDraft.zombiesCustom) game._lobbyDraft.rules.zk = wasKinds
    // The last kind can't be unticked: the plain zombie comes in.
    if (e.target.matches('[data-zombie]')) {
      const on = game._lobbyDraft.rules.zk.split(',')
      for (const b of form.querySelectorAll('[data-zombie]')) b.checked = on.includes(b.dataset.zombie)
    }
    // A weapon everyone has stays ticked (LobbyRules.cleanGuns).
    if (e.target.matches('[data-gun]')) {
      const on = game._lobbyDraft.rules.guns
      for (const b of form.querySelectorAll('[data-gun]')) b.checked = !on || on.split(',').includes(b.dataset.gun)
    }
    // A new mode, ring/guns or Gun Rules choice shows or hides some rows.
    if (['lobby-mode', 'lobby-ring', 'lobby-guns', 'lobby-zombies'].includes(e.target.id)) {
      renderLobbyForm(game)
      document.getElementById(e.target.id)?.focus({ preventScroll: true })
    }
    else document.getElementById('lobby-reward').textContent = rewardLine(game._lobbyDraft.rules)
  })
  form.addEventListener('keydown', (e) => {
    if (e.target.id === 'lobby-code-input' && e.key === 'Enter') useLobbyCode(game)
  })
  form.addEventListener('input', (e) => {
    if (!e.target.matches('[data-pick-num]')) return
    game._lobbyDraft = readLobbyForm()
    drawCupModes(game)
    document.getElementById('lobby-reward').textContent = rewardLine(game._lobbyDraft.rules)
  })
  form.addEventListener('click', (e) => {
    const saved = e.target.closest('[data-saved]')
    if (saved) savedLobbyClick(game, saved.dataset.saved, Number(saved.dataset.i))
    else if (e.target.closest('#lobby-cancel-btn')) showLobbyForm(game, false)
    else if (e.target.closest('#lobby-create-btn')) create(readLobbyForm())
    else if (e.target.closest('#lobby-code-copy')) copyLobbyCode(game)
    else if (e.target.closest('#lobby-code-use')) useLobbyCode(game)
  })
}

// The rules line shown when a custom lobby starts ("Custom rules: ...").
export function rulesMessage(rules) {
  const chips = changedRules(rules).map(ruleChip)
  const m = rewardMult(rules)
  return [t('lobbyRulesInGame', { list: chips.length ? chips.join(', ') : t('lobbyRulesNormal') }), m < 1 ? t('lobbyRewardLess', { n: Math.round(m * 100) }) : ''].filter(Boolean).join(' ')
}

// Share codes (ShareCodes.js): the form's rules as a code, or a code into the form.
function codeSay(game, key) {
  game._lobbyCodeMsg = t(key)
  const el = document.getElementById('lobby-code-status')
  if (el) el.textContent = game._lobbyCodeMsg
}

async function copyLobbyCode(game) {
  const d = readLobbyForm()
  const code = lobbyCode(d.mode, d.rules)
  if (await copyText(code)) codeSay(game, 'shareCodeCopiedFriend')
  else {
    const input = document.getElementById('lobby-code-input')
    if (input) {
      input.value = code
      input.select()
    }
    codeSay(game, 'shareCodeCopyByHand')
  }
}

// Fills the form from a code (name and password stay as typed).
function useLobbyCode(game) {
  const got = readLobbyCode(document.getElementById('lobby-code-input')?.value)
  if (!got) return codeSay(game, 'shareCodeBad')
  fillLobbyForm(game, got)
  game._lobbyCodeMsg = t('shareCodeLobbyUsed')
  renderLobbyForm(game)
}

// Puts a mode and rules into the form; the name and password stay as typed.
export function fillLobbyForm(game, { mode, rules }) {
  game._lobbyDraft = { ...readLobbyForm(), gunsCustom: false, zombiesCustom: false, mode, rules }
}
