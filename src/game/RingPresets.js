// Ring Presets (2026-12-19, twenty-second idea list #5 - docs/notes/
// map-and-world/idea-list-batches.md): save whole rings and swap between
// them with one tap. A page of the Ring Bag (RingEditor.js), plus a row of
// buttons over the ring slots, one per saved preset.
//
// Saved in PRESETS_KEY as { "1": { name, ring }, ... }, `ring` being the
// slots joined with commas - a text and not a list on purpose: Cloud Save
// joins two devices' lists together, which would make a nonsense ring.
// Untrusted when read.
//
// Using one never gives you items you don't have: a copy that's gone (you
// merged or broke it) is swapped for your best spare copy of the same item,
// and a slot is left empty when there's none.
import { t } from './i18n.js'
import { ICONS, parseKey, owned, loadBag, rarityColor, ringSlots, MAX_SLOTS, RARITIES } from './RingItems.js'
import { itemLabel } from './SpinRing.js'

export const PRESETS_KEY = 'gayz-ring-presets'
export const PRESETS_MAX = 6
export const NAME_MAX = 20

// -> a list of PRESETS_MAX, each { name, keys } or null.
export function loadPresets() {
  let raw
  try { raw = JSON.parse(localStorage.getItem(PRESETS_KEY) || '{}') } catch { raw = null }
  return Array.from({ length: PRESETS_MAX }, (_, i) => {
    const p = raw?.[i + 1]
    if (!p || typeof p.ring !== 'string') return null
    const keys = p.ring.split(',').slice(0, MAX_SLOTS).map((k) => (parseKey(k) ? k : ''))
    if (!keys.some(Boolean)) return null
    return { name: typeof p.name === 'string' ? p.name.trim().slice(0, NAME_MAX) : '', keys }
  })
}

function save(list) {
  const out = {}
  list.forEach((p, i) => { if (p) out[i + 1] = { name: p.name, ring: p.keys.join() } })
  try { localStorage.setItem(PRESETS_KEY, JSON.stringify(out)) } catch { /* storage full or blocked */ }
}

// Saves a ring in preset i (keeps its name). -> false for an empty ring.
export function savePreset(i, keys) {
  if (!(i >= 0 && i < PRESETS_MAX) || !keys.some((k) => parseKey(k))) return false
  const list = loadPresets()
  list[i] = { name: list[i]?.name || '', keys: keys.slice() }
  save(list)
  return true
}

export function renamePreset(i, name) {
  const list = loadPresets()
  if (!list[i]) return
  list[i].name = String(name).trim().slice(0, NAME_MAX)
  save(list)
}

export function clearPreset(i) {
  const list = loadPresets()
  if (!list[i]) return
  list[i] = null
  save(list)
}

export function presetName(p, i) {
  return p?.name || t('ringPresetName', { n: i + 1 })
}

// A saved ring, made of what you own now. -> { keys, swapped, missing }
export function presetRing(saved, bag = loadBag(), slots = ringSlots()) {
  const left = {}
  const have = (k) => (left[k] ??= owned(k, bag))
  const keys = Array.from({ length: slots }, (_, i) => {
    const k = saved[i]
    if (!parseKey(k) || !have(k)) return ''
    left[k]--
    return k
  })
  let swapped = 0
  let missing = saved.slice(slots).filter(Boolean).length
  for (let i = 0; i < slots; i++) {
    const p = parseKey(saved[i])
    if (!p || keys[i]) continue
    const other = RARITIES.slice().reverse().map((r) => `${p.id}:${r}`).find((k) => have(k) > 0)
    if (other) {
      left[other]--
      keys[i] = other
      swapped++
    } else missing++
  }
  return { keys, swapped, missing }
}

function button(act, i, text, cls = '') {
  const b = document.createElement('button')
  b.type = 'button'
  b.dataset.ring = act
  b.dataset.i = String(i)
  b.className = cls
  b.textContent = text
  return b
}

// The one-tap row over the ring slots.
export function renderPresetChips(row, ringKeys) {
  row.textContent = ''
  const now = ringKeys.join()
  loadPresets().forEach((p, i) => {
    if (!p) return
    const on = presetRing(p.keys).keys.join() === now
    const b = button('preset-use', i, presetName(p, i), 'ring-ed-chip' + (on ? ' on' : ''))
    b.setAttribute('aria-pressed', on ? 'true' : 'false')
    row.appendChild(b)
  })
  row.hidden = !row.childElementCount
}

// The Presets page. sure: "act:i" of the button waiting for a second tap.
export function renderPresetRows(box, ringKeys, sure) {
  box.textContent = ''
  const canSave = ringKeys.some(Boolean)
  loadPresets().forEach((p, i) => {
    const row = document.createElement('div')
    row.className = 'ring-preset' + (p ? '' : ' empty')
    const ask = (act, key) => t(sure === `${act}:${i}` ? 'ringPresetSure' : key)
    const btns = document.createElement('div')
    btns.className = 'ring-preset-btns'
    if (p) {
      const name = document.createElement('input')
      name.type = 'text'
      name.className = 'nickname-input ring-preset-name'
      name.maxLength = NAME_MAX
      name.autocomplete = 'off'
      name.spellcheck = false
      name.dataset.i = String(i)
      name.value = p.name
      name.placeholder = presetName(null, i)
      name.setAttribute('aria-label', t('ringPresetRename', { n: i + 1 }))
      const pics = document.createElement('div')
      pics.className = 'ring-preset-items'
      for (const key of p.keys) {
        const it = parseKey(key)
        if (!it) continue
        const s = document.createElement('span')
        s.innerHTML = ICONS[it.id]
        s.style.borderColor = rarityColor(it.rarity)
        s.title = itemLabel(key)
        s.setAttribute('role', 'img')
        s.setAttribute('aria-label', itemLabel(key))
        pics.appendChild(s)
      }
      row.append(name, pics)
      btns.append(button('preset-use', i, t('ringPresetUse')), button('preset-save', i, ask('preset-save', 'ringPresetReplace')), button('preset-clear', i, ask('preset-clear', 'ringPresetClear')))
    } else {
      const note = document.createElement('span')
      note.className = 'ring-ed-merge-note'
      note.textContent = t('ringPresetEmpty', { n: i + 1 })
      row.appendChild(note)
      btns.append(button('preset-save', i, t('ringPresetSave')))
    }
    const saveBtn = btns.querySelector('[data-ring="preset-save"]')
    saveBtn.disabled = !canSave
    row.appendChild(btns)
    box.appendChild(row)
  })
}
