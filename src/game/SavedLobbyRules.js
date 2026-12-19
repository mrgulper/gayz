// Saved Lobby Rules (2026-12-19, twenty-second idea list #7): keep a custom
// lobby's mode and rules and put them back into the form with one tap. The
// box at the top of the Create Custom Lobby form (CustomLobbyUI.js).
//
// Saved in SAVED_KEY as { "1": { name, code }, ... }, `code` being a lobby
// share code (ShareCodes.js): one text, so Cloud Save never mixes two
// devices' rules together, and reading it cleans it. The lobby's name and
// password are never saved. Untrusted when read.
import { t } from './i18n.js'
import { changedRules } from './LobbyRules.js'
import { lobbyCode, readLobbyCode } from './ShareCodes.js'
import { modeName, ruleChip, readLobbyForm, fillLobbyForm, renderLobbyForm } from './CustomLobbyUI.js'

export const SAVED_KEY = 'gayz-lobby-presets'
export const SAVED_MAX = 6
export const SAVED_NAME_MAX = 20

// -> a list of SAVED_MAX, each { name, mode, rules } or null.
export function loadSavedLobbies() {
  let raw
  try { raw = JSON.parse(localStorage.getItem(SAVED_KEY) || '{}') } catch { raw = null }
  return Array.from({ length: SAVED_MAX }, (_, i) => {
    const p = raw?.[i + 1]
    const got = typeof p?.code === 'string' ? readLobbyCode(p.code) : null
    return got && { name: typeof p.name === 'string' ? p.name.trim().slice(0, SAVED_NAME_MAX) : '', ...got }
  })
}

// false when the browser wouldn't keep it.
function save(list) {
  const out = {}
  list.forEach((p, i) => { if (p) out[i + 1] = { name: p.name, code: lobbyCode(p.mode, p.rules) } })
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(out))
    return true
  } catch {
    return false
  }
}

const nameOf = (p, i) => p?.name || t('lobbySavedName', { n: i + 1 })

function button(act, i, text) {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'mini-action-btn'
  b.dataset.saved = act
  b.dataset.i = String(i)
  b.textContent = text
  return b
}

const el = (tag, cls, text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text })

// game._lobbySure: "act:i" of the button waiting for a second tap.
export function renderSavedLobbies(game) {
  const box = document.getElementById('lobby-saved')
  if (!box) return
  box.textContent = ''
  const list = loadSavedLobbies()
  box.append(el('h4', 'lobby-sub', t('lobbySavedTitle')))
  if (!list.some(Boolean)) box.append(el('p', 'lobby-note', t('lobbySavedHint')))
  list.forEach((p, i) => {
    if (!p) return
    const row = el('div', 'lobby-saved-row')
    const name = el('input', 'nickname-input lobby-saved-name')
    Object.assign(name, { type: 'text', maxLength: SAVED_NAME_MAX, autocomplete: 'off', spellcheck: false, value: p.name, placeholder: nameOf(null, i) })
    name.dataset.savedName = String(i)
    name.setAttribute('aria-label', t('lobbySavedRename', { n: i + 1 }))
    const chips = el('div', 'lobby-row-info')
    chips.append(el('span', 'lobby-chip lobby-mode-chip', modeName(p.mode)), ...changedRules(p.rules).map((r) => el('span', 'lobby-chip', ruleChip(r))))
    const btns = el('div', 'lobby-saved-btns')
    const ask = (act, key) => button(act, i, t(game._lobbySure === `${act}:${i}` ? 'ringPresetSure' : key))
    btns.append(button('use', i, t('ringPresetUse')), ask('replace', 'ringPresetReplace'), ask('delete', 'ringPresetClear'))
    row.append(name, chips, btns)
    box.append(row)
  })
  const foot = el('div', 'lobby-saved-btns')
  const add = button('add', list.indexOf(null), t('lobbySavedAdd'))
  add.disabled = !list.includes(null)
  foot.append(add)
  const status = el('p', 'lobby-note', game._lobbySavedMsg || (add.disabled ? t('lobbySavedFull', { n: SAVED_MAX }) : ''))
  status.setAttribute('aria-live', 'polite')
  box.append(foot, status)
}

export function savedLobbyRename(input) {
  const list = loadSavedLobbies()
  const p = list[Number(input.dataset.savedName)]
  if (!p) return
  p.name = input.value.trim().slice(0, SAVED_NAME_MAX)
  const ok = save(list)
  const status = document.querySelector('#lobby-saved > [aria-live]')
  if (status) status.textContent = t(ok ? 'ringPresetSaved' : 'lobbySavedFail', { name: nameOf(p, Number(input.dataset.savedName)) })
}

export function savedLobbyClick(game, act, i) {
  const list = loadSavedLobbies()
  const sure = game._lobbySure === `${act}:${i}`
  game._lobbySure = ''
  game._lobbySavedMsg = ''
  if (act === 'use') {
    if (!list[i]) return
    fillLobbyForm(game, list[i])
    game._lobbySavedMsg = t('lobbySavedUsed', { name: nameOf(list[i], i) })
    renderLobbyForm(game)
  } else {
    if (act !== 'add' && !sure) game._lobbySure = `${act}:${i}`
    else if (act === 'delete') {
      const name = nameOf(list[i], i)
      list[i] = null
      game._lobbySavedMsg = t(save(list) ? 'ringPresetCleared' : 'lobbySavedFail', { name })
    } else if (i >= 0 && i < SAVED_MAX) {
      const { mode, rules } = readLobbyForm()
      list[i] = { name: list[i]?.name || '', mode, rules }
      game._lobbySavedMsg = t(save(list) ? 'ringPresetSaved' : 'lobbySavedFail', { name: nameOf(list[i], i) })
    }
    renderSavedLobbies(game)
  }
  // The box was made again: keep the keyboard where it was.
  const again = document.querySelector(`#lobby-saved [data-saved="${act}"][data-i="${i}"]`) || document.querySelector('#lobby-saved [data-saved="add"]')
  again?.focus({ preventScroll: true })
}
