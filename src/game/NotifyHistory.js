// Notification history bell (2026-12-13, polish list 3 idea 1).
//
// Every pop-up message (the shared lore toast: _showHomepageToast /
// _showLoreToast) and every achievement unlock is also written into a
// short list. A bell sits at the end of the homepage currency bar; a red
// number on it counts messages you haven't looked at yet. Tap the bell to
// see the last NOTIF_MAX messages, newest first, with how long ago. Clear
// empties the list.
//
// Saved on this device only (`gayz-notif-history`, in CloudMerge
// DEVICE_ONLY_KEYS). Saving waits SAVE_WAIT_MS so a burst of messages is
// one write (nothing per-frame writes localStorage). The same message
// twice in a row bumps a "x2" count instead of a new line.
import { t } from './i18n.js'

const KEY = 'gayz-notif-history'
export const NOTIF_MAX = 40
const SAVE_WAIT_MS = 800
const TEXT_MAX = 300

let list = null // [{ t: text, at: ms, n: count }], oldest first
let seenAt = 0 // newest `at` the player has looked at
let saveTimer = 0

function load() {
  if (list) return
  list = []
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}')
    if (Array.isArray(v.list)) {
      list = v.list.filter((e) => e && typeof e.t === 'string' && Number.isFinite(e.at))
        .map((e) => ({ t: e.t.slice(0, TEXT_MAX), at: e.at, n: Math.max(1, Math.min(999, e.n | 0)) }))
        .slice(-NOTIF_MAX)
    }
    if (Number.isFinite(v.seen)) seenAt = v.seen
  } catch { /* bad save: start empty */ }
}

function saveSoon() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify({ list, seen: seenAt })) } catch { /* storage full or off */ }
  }, SAVE_WAIT_MS)
}

export function notifHistory() {
  load()
  return list.slice()
}

export function unseenCount() {
  load()
  return list.filter((e) => e.at > seenAt).length
}

// Called by every pop-up message.
export function logNotice(text) {
  const s = String(text ?? '').trim().slice(0, TEXT_MAX)
  if (!s) return
  load()
  const last = list[list.length - 1]
  const now = Date.now()
  if (last && last.t === s) {
    last.n = Math.min(999, last.n + 1)
    last.at = now
  } else {
    list.push({ t: s, at: now, n: 1 })
    if (list.length > NOTIF_MAX) list.splice(0, list.length - NOTIF_MAX)
  }
  saveSoon()
  renderBadge()
  if (isOpen()) renderList()
}

export function clearNotices() {
  load()
  list = []
  saveSoon()
  renderBadge()
  renderList()
}

function markSeen() {
  load()
  const newest = list.length ? list[list.length - 1].at : 0
  if (newest > seenAt) {
    seenAt = newest
    saveSoon()
  }
  renderBadge()
}

function ago(ms) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000))
  if (s < 60) return t('notifJustNow')
  const m = Math.round(s / 60)
  if (m < 60) return t('notifMinutesAgo', { n: m })
  const h = Math.round(m / 60)
  if (h < 24) return t('notifHoursAgo', { n: h })
  return t('notifDaysAgo', { n: Math.round(h / 24) })
}

const bell = () => document.getElementById('notif-bell')
const box = () => document.getElementById('notif-history')
const isOpen = () => !!box() && !box().hidden

function renderBadge() {
  const b = bell()
  if (!b) return
  const n = unseenCount()
  const badge = b.querySelector('#notif-bell-count')
  if (badge) {
    badge.textContent = n > 99 ? '99+' : String(n)
    badge.style.display = n ? '' : 'none' // style, not hidden: the homepage paint cache keeps it
  }
  b.setAttribute('aria-label', n ? t('notifBellUnseen', { n }) : t('notifBellTitle'))
  b.title = t('notifBellTitle')
}

function renderList() {
  const el = box()
  if (!el) return
  load()
  el.querySelector('#notif-history-title').textContent = t('notifBellTitle')
  const clear = el.querySelector('#notif-history-clear')
  clear.textContent = t('notifClear')
  clear.hidden = list.length === 0
  const ul = el.querySelector('#notif-history-list')
  ul.replaceChildren()
  if (!list.length) {
    const li = document.createElement('li')
    li.className = 'notif-empty'
    li.textContent = t('notifEmpty')
    ul.append(li)
    return
  }
  for (const e of list.slice().reverse()) {
    const li = document.createElement('li')
    if (e.at > seenAt) li.classList.add('notif-new')
    const msg = document.createElement('span')
    msg.className = 'notif-text'
    msg.textContent = e.n > 1 ? `${e.t} (x${e.n})` : e.t // textContent: saved text is untrusted
    const when = document.createElement('span')
    when.className = 'notif-when'
    when.textContent = ago(e.at)
    li.append(msg, when)
    ul.append(li)
  }
}

// Under the bell, kept on screen (the bar is fixed on wide screens and
// scrolls with the page on phones).
function place(el) {
  const r = bell()?.getBoundingClientRect()
  if (!r) return
  const w = el.offsetWidth
  el.style.top = `${Math.round(r.bottom + 10)}px`
  el.style.left = `${Math.round(Math.max(8, Math.min(r.left - 12, window.innerWidth - w - 8)))}px`
}

export function openNotices() {
  const el = box()
  if (!el) return
  renderList() // before markSeen, so new ones show as new this time
  el.hidden = false
  place(el)
  bell()?.setAttribute('aria-expanded', 'true')
  markSeen()
}

export function closeNotices() {
  const el = box()
  if (!el || el.hidden) return
  el.hidden = true
  bell()?.setAttribute('aria-expanded', 'false')
}

export function initNotifyHistory(game) {
  const b = bell()
  if (!b || b.dataset.bound) return
  b.dataset.bound = '1'
  b.addEventListener('click', (e) => {
    e.stopPropagation()
    if (isOpen()) closeNotices()
    else openNotices()
  })
  box()?.querySelector('#notif-history-clear')?.addEventListener('click', (e) => {
    e.stopPropagation()
    clearNotices()
  })
  box()?.addEventListener('click', (e) => e.stopPropagation())
  document.addEventListener('click', closeNotices)
  window.addEventListener('resize', () => { if (isOpen()) place(box()) })
  document.getElementById('menu')?.addEventListener('scroll', closeNotices, { passive: true })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeNotices() })
  renderBadge()
  // Tests and the language switch.
  game.notifyHistory = { list: notifHistory, unseen: unseenCount, open: openNotices, close: closeNotices, clear: clearNotices, refresh: () => { renderBadge(); if (isOpen()) renderList() } }
}
