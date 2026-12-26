// The Staff page (2026-12-20): a homepage panel for players the team gave
// a role (Roles.js / RoleList.js). Opened from the bottom row, after
// Discord. Gaymi's picks: staff and helpers send reports and read them
// here; mods handle everything themselves (warn, mute, kick, ban, close)
// and send a report on to the owner only when it gets too big.
//
// Tabs: Reports (staff) · Report a Player (staff) · My Badges (anyone with
// a role: hide the badges that may hide) · Staff Log (staff).
// Players with badge-only roles see just My Badges, and the button says
// "My Badges".
//
// Everything goes through /api/live { action: 'staff' } with the player's
// sign-in token; the server (api/_lib/roles.js) decides what is allowed.
// All text from the server goes in escaped.
// A team role works on one account, the one the owner linked. Until then the
// server sends `link` (a code) instead of reports, and the page shows it.
import { t } from './i18n.js'
import { _escapeHtml } from './Game.js'
import { _formatRelativeTime } from './GameHelpers.js'
import { liveCall, testPicked } from './LiveConfig.js'
import { ROLE_BY_ID, powersOf, staffRoleOf } from './RoleList.js'
import { myRoles, myStaffRole, roleName, badgesHtml, setMyHidden } from './Roles.js'
import { signInToken } from './PlayerIdOwner.js'

const NOTE_MAX = 300
const REPORT_MAX = 1000
const LEN_KEYS = { 60: 'staffLen1h', 1440: 'staffLen1d', 10080: 'staffLen7d', 0: 'staffLenForever' }

let tab = 'reports'
let data = null
let busy = false
let status = ''

const $ = (id) => document.getElementById(id)
const esc = (v) => _escapeHtml(String(v ?? ''))

function panel() {
  return $('staff-panel')
}

function lenName(m) {
  return t(LEN_KEYS[m] || 'staffLen1h')
}

function ago(at) {
  return at ? _formatRelativeTime(Math.max(0, Date.now() - at)) : ''
}

async function call(body) {
  const tok = await signInToken()
  if (!tok) throw new Error('signin')
  return liveCall({ action: 'staff', tok, ...body })
}

function errorText(err) {
  const code = String(err?.message || err)
  const keys = { signin: 'staffErrSignin', 'no-role': 'staffErrNoRole', 'not-linked': 'staffErrNotLinked', 'no-power': 'staffErrNoPower', higher: 'staffErrHigher', self: 'staffErrSelf', 'slow-down': 'staffErrSlow', gone: 'staffErrGone', 'bad-request': 'staffErrBad' }
  return t(keys[code] || 'staffErrOther')
}

async function load(game) {
  if (!myStaffRole()) return
  try {
    data = await call({ do: 'list', pid: game.settings.playerId })
    status = ''
  } catch (err) {
    data = null
    status = errorText(err)
  }
  render(game)
}

function setStatus(game, text) {
  status = text
  const el = $('staff-status')
  if (el) el.textContent = text
}

// --- Tabs ---

function whoLine() {
  const mine = myRoles()
  if (!mine) return ''
  const icons = badgesHtml({ r: mine.roles, c: mine.custom })
  const names = mine.roles.map((id) => esc(roleName(id, mine.custom))).join(', ')
  return `${icons} <span>${esc(t('staffYouAre'))} <b>${names}</b></span>`
}

function powersLine(p) {
  const can = []
  if (p.warn) can.push(t('staffCanWarn'))
  if (p.mute.length) can.push(t('staffCanMute', { len: lenName(p.mute.includes(0) ? 0 : Math.max(...p.mute)) }))
  if (p.kick) can.push(t('staffCanKick'))
  if (p.ban.length) can.push(t('staffCanBan', { len: lenName(p.ban.includes(0) ? 0 : Math.max(...p.ban)) }))
  if (p.close) can.push(t('staffCanClose'))
  if (p.owner) can.push(t('staffCanOwner'))
  return can.length ? `${t('staffYouCan')} ${can.join(' · ')}` : ''
}

function markLine(r) {
  const m = r.mark
  if (!m) return `<span class="staff-chip staff-chip-open">${esc(t('staffOpen'))}</span>`
  const who = `${esc(m.byName)}${m.role ? ` (${esc(roleName(m.role))})` : ''}`
  if (m.s === 'owner') return `<span class="staff-chip staff-chip-owner">${esc(t('staffSentOwner'))}</span> <span class="staff-small">${who} · ${esc(ago(m.at))}</span>`
  return `<span class="staff-chip staff-chip-done">${esc(t(`staffDid_${m.what}`))}</span> <span class="staff-small">${who} · ${esc(ago(m.at))}${m.note ? ` · "${esc(m.note)}"` : ''}</span>`
}

function actionsHtml(r, p) {
  const sel = (kind, list) => (list.length ? `<select class="nickname-input staff-select" data-staff-len="${kind}" aria-label="${esc(t(kind === 'mute' ? 'staffMute' : 'staffBan'))}">${list.map((m) => `<option value="${m}">${esc(lenName(m))}</option>`).join('')}</select>` : '')
  const btn = (what, key, danger = false) => `<button type="button" class="settings-reset-btn staff-btn${danger ? ' staff-btn-danger' : ''}" data-staff-do="${what}" data-staff-id="${esc(r.id)}">${esc(t(key))}</button>`
  const row = []
  if (p.warn) row.push(btn('warn', 'staffWarn'))
  if (p.mute.length) row.push(`<span class="staff-pair">${sel('mute', p.mute)}${btn('mute', 'staffMute')}</span>`)
  if (p.kick) row.push(btn('kick', 'staffKick'))
  if (p.ban.length) row.push(`<span class="staff-pair">${sel('ban', p.ban)}${btn('ban', 'staffBan', true)}</span>`)
  if (p.close) row.push(btn('close', 'staffClose'))
  if (p.owner) row.push(btn('owner', 'staffSendOwner'))
  if (!row.length) return ''
  return `<input type="text" class="nickname-input staff-note" maxlength="${NOTE_MAX}" placeholder="${esc(t('staffNoteHint'))}" aria-label="${esc(t('staffNoteHint'))}"><div class="staff-actions">${row.join('')}</div>`
}

// Waiting for the owner: the code to tell them.
function renderLink(page) {
  page.innerHTML = `<div class="staff-wrap">
    <h3 class="staff-link-title">${esc(t('staffLinkTitle'))}</h3>
    <p class="staff-help">${esc(t('staffLinkHelp'))}</p>
    <p class="staff-link-code" aria-label="${esc(t('staffLinkCode'))}">${esc(data.link.code)}</p>
    <p class="staff-help">${esc(t('staffLinkSafe'))}</p>
    <p class="staff-status" id="staff-status" role="status">${esc(status)}</p>
    <div class="staff-actions staff-actions-center"><button type="button" class="settings-reset-btn" data-staff-refresh>${esc(t('staffLinkCheck'))}</button></div>
  </div>`
}

function renderReports(page) {
  if (!data) {
    page.innerHTML = `<div class="staff-wrap"><p class="staff-empty">${esc(status || t('staffLoading'))}</p></div>`
    return
  }
  const p = data.powers || powersOf(myRoles()?.roles)
  const list = data.reports || []
  const open = list.filter((r) => !r.mark)
  const cards = list.map((r) => `
    <div class="staff-card${r.mark ? ' staff-card-handled' : ''}" data-staff-card="${esc(r.id)}">
      <div class="staff-card-top">
        <span class="staff-name">${esc(r.targetName || '???')}</span>
        <span class="staff-small">#${esc(r.target)}${r.count > 1 ? ` · ${esc(t('staffReportsCount', { n: r.count }))}` : ''}</span>
        <span class="staff-small staff-when">${esc(ago(r.at))}</span>
      </div>
      <div class="staff-small">${esc(t('staffBy', { who: r.byName || '???' }))}${r.byRole ? ` ${badgesHtml({ r: [r.byRole] })}` : ''}${r.where ? ` · ${esc(r.where)}` : ''}${r.pics ? ` · ${esc(t('staffPics', { n: r.pics }))}` : ''}</div>
      <p class="staff-text">${esc(r.text || t('staffNoText'))}</p>
      <div class="staff-mark">${markLine(r)}</div>
      ${actionsHtml(r, p)}
    </div>`).join('')
  page.innerHTML = `<div class="staff-wrap">
    <p class="staff-help">${esc(powersLine(p))}</p>
    <div class="staff-row"><span class="staff-small">${esc(t('staffOpenCount', { n: open.length }))}</span><button type="button" class="settings-reset-btn staff-btn" data-staff-refresh>${esc(t('staffRefresh'))}</button></div>
    <p class="staff-status" id="staff-status" role="status">${esc(status)}</p>
    ${cards || `<p class="staff-empty">${esc(t('staffNoReports'))}</p>`}
  </div>`
}

function renderReportForm(page) {
  page.innerHTML = `<div class="staff-wrap">
    <p class="staff-help">${esc(t('staffReportHelp'))}</p>
    <label class="staff-label" for="staff-report-id">${esc(t('staffReportId'))}</label>
    <input type="text" id="staff-report-id" class="nickname-input" maxlength="40" autocomplete="off" spellcheck="false">
    <label class="staff-label" for="staff-report-name">${esc(t('staffReportName'))}</label>
    <input type="text" id="staff-report-name" class="nickname-input" maxlength="24" autocomplete="off" spellcheck="false">
    <label class="staff-label" for="staff-report-text">${esc(t('staffReportText'))}</label>
    <textarea id="staff-report-text" class="nickname-input" maxlength="${REPORT_MAX}" rows="5"></textarea>
    <p class="staff-status" id="staff-status" role="status">${esc(status)}</p>
    <div class="staff-actions staff-actions-center"><button type="button" class="settings-reset-btn" id="staff-report-send">${esc(t('staffReportSend'))}</button></div>
  </div>`
}

function renderBadges(page) {
  const mine = myRoles()
  if (!mine) {
    page.innerHTML = `<div class="staff-wrap"><p class="staff-empty">${esc(t('staffNoRoleYet'))}</p></div>`
    return
  }
  const hidden = new Set(mine.hidden || [])
  const rows = mine.roles.map((id) => {
    const r = ROLE_BY_ID[id]
    const can = !!r?.canHide
    return `<label class="staff-badge-row${can ? '' : ' staff-badge-locked'}">
      <input type="checkbox" class="audio-checkbox" data-staff-show="${esc(id)}" ${hidden.has(id) ? '' : 'checked'} ${can ? '' : 'disabled'}>
      ${badgesHtml({ r: [id], c: mine.custom })}
      <span class="staff-badge-name">${esc(roleName(id, mine.custom))}</span>
      <span class="staff-small">${esc(can ? t(`roleDesc_${id}`) : t('staffMustShow'))}</span>
    </label>`
  }).join('')
  page.innerHTML = `<div class="staff-wrap">
    <p class="staff-help">${esc(t('staffBadgesHelp'))}</p>
    ${rows}
    ${mine.signedIn ? '' : `<p class="staff-small">${esc(t('staffBadgesSignin'))}</p>`}
    <p class="staff-status" id="staff-status" role="status">${esc(status)}</p>
  </div>`
}

function renderLog(page) {
  const log = data?.log || []
  const words = (e) => t(`staffLog_${e.what}`, { who: e.byName || '???', target: e.targetName || e.target || '???' })
  page.innerHTML = `<div class="staff-wrap">
    <p class="staff-help">${esc(t('staffLogHelp'))}</p>
    ${log.map((e) => `<div class="staff-log-row">${e.role ? badgesHtml({ r: [e.role] }) : ''}<span>${esc(words(e))}</span>${e.note ? `<span class="staff-small">"${esc(e.note)}"</span>` : ''}<span class="staff-small staff-when">${esc(ago(e.at))}</span></div>`).join('') || `<p class="staff-empty">${esc(t('staffLogEmpty'))}</p>`}
  </div>`
}

function render(game) {
  const page = $('staff-page')
  if (!page) return
  const staff = !!myStaffRole()
  if (!staff) tab = 'badges'
  $('staff-title').textContent = t(staff ? 'staffTitle' : 'staffBadgesTitle')
  $('staff-who').innerHTML = whoLine() + (canTest() ? ` <button type="button" class="settings-reset-btn staff-btn" data-test-link>${esc(t('testLink'))}</button>` : '')
  for (const b of document.querySelectorAll('#staff-tabs .quest-tab')) {
    b.textContent = t(`staffTab_${b.dataset.staffTab}`)
    b.hidden = !staff && b.dataset.staffTab !== 'badges'
    b.classList.toggle('active', b.dataset.staffTab === tab)
  }
  $('staff-tabs').hidden = !staff
  if (!game._cloudUid && !window.__roleTokenForTests) {
    page.innerHTML = `<div class="staff-wrap"><p class="staff-empty">${esc(t('staffErrSignin'))}</p></div>`
    return
  }
  if (tab === 'badges') renderBadges(page)
  else if (data?.link?.code) renderLink(page)
  else if (tab === 'report') renderReportForm(page)
  else if (tab === 'log') renderLog(page)
  else renderReports(page)
}

export function openStaffPage(game) {
  game._closeAllMenuPanels?.()
  const el = panel()
  if (!el) return
  status = ''
  if (!myStaffRole()) tab = 'badges'
  el.style.display = 'flex'
  render(game)
  load(game)
}

export function closeStaffPage() {
  const el = panel()
  if (el) el.style.display = 'none'
}

// --- The test site (api/_lib/testSite.js) ---

// Team members and picked players. Never shown on the test site itself.
const canTest = () => !__TEST_SITE__ && (testPicked() || !!myStaffRole())

// The tab opens inside the click (or the browser blocks it) and goes to the
// test site once the server has made a one-time pass.
async function openTestSite(game) {
  if (busy) return
  busy = true
  const tab = window.open('', '_blank')
  const say = (text) => {
    if (panel()?.style.display === 'flex') setStatus(game, text)
    else game._showHomepageToast?.(text)
  }
  say(t('testLinkOpening'))
  try {
    const tok = await signInToken()
    if (!tok) throw new Error('signin')
    const r = await liveCall({ action: 'testPass', tok, pid: game.settings.playerId })
    if (tab) {
      tab.opener = null
      tab.location.replace(r.url)
    } else location.href = r.url
    say('')
  } catch (err) {
    tab?.close()
    say(t(err?.message === 'not-linked' ? 'staffErrNotLinked' : 'testLinkFail'))
  } finally {
    busy = false
  }
}

// --- Buttons ---

async function act(game, what, id, card) {
  if (busy) return
  const note = card?.querySelector('.staff-note')?.value.trim() || ''
  if (what === 'warn' && !note) return setStatus(game, t('staffWarnNeedsText'))
  const minutes = Number(card?.querySelector(`[data-staff-len="${what}"]`)?.value)
  if ((what === 'ban' || what === 'kick') && !window.confirm(t(what === 'ban' ? 'staffSureBan' : 'staffSureKick', { name: card?.querySelector('.staff-name')?.textContent || '', len: lenName(minutes) }))) return
  busy = true
  setStatus(game, t('staffSaving'))
  try {
    await call({ do: what, id, note, minutes, pid: game.settings.playerId })
    status = t(`staffDidOk_${what}`)
    await load(game)
  } catch (err) {
    setStatus(game, errorText(err))
  } finally {
    busy = false
  }
}

async function sendReport(game) {
  if (busy) return
  const target = $('staff-report-id')?.value.trim().replace(/^#/, '') || ''
  const targetName = $('staff-report-name')?.value.trim() || ''
  const text = $('staff-report-text')?.value.trim() || ''
  if (!/^[A-Za-z0-9]{4,40}$/.test(target)) return setStatus(game, t('staffReportBadId'))
  if (!text) return setStatus(game, t('staffReportNoText'))
  busy = true
  setStatus(game, t('staffSaving'))
  try {
    await call({ do: 'report', target, targetName, text, pid: game.settings.playerId })
    status = t('staffReportSent')
    tab = 'reports'
    await load(game)
  } catch (err) {
    setStatus(game, errorText(err))
  } finally {
    busy = false
  }
}

async function toggleBadge(game, box) {
  const mine = myRoles()
  if (!mine || busy) return
  const hidden = mine.roles.filter((id) => {
    const b = document.querySelector(`[data-staff-show="${id}"]`)
    return ROLE_BY_ID[id]?.canHide && b && !b.checked
  })
  busy = true
  setStatus(game, t('staffSaving'))
  try {
    await setMyHidden(game, hidden)
    mine.hidden = hidden
    setStatus(game, t('staffBadgesSaved'))
  } catch (err) {
    box.checked = !box.checked
    setStatus(game, errorText(err))
  } finally {
    busy = false
  }
}

// The bottom-row button's words: Staff Page for staff, else My Badges.
export function updateStaffButton() {
  const btn = $('nav-staff-link')
  if (!btn) return
  const mine = myRoles()
  btn.hidden = !mine && !canTest()
  const label = $('nav-staff-label')
  if (label) label.textContent = t(staffRoleOf(mine?.roles) ? 'staffTitle' : mine ? 'staffBadgesTitle' : 'testLink')
}

// Once, at startup.
export function bindStaffPage(game) {
  $('nav-staff-link')?.addEventListener('click', () => (myRoles() ? openStaffPage(game) : openTestSite(game)))
  const el = panel()
  if (!el) return
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('.panel-close-btn')) return closeStaffPage()
    const tb = e.target.closest('[data-staff-tab]')
    if (tb) {
      tab = tb.dataset.staffTab
      status = ''
      return render(game)
    }
    if (e.target.closest('[data-test-link]')) return openTestSite(game)
    if (e.target.closest('[data-staff-refresh]')) return load(game)
    const d = e.target.closest('[data-staff-do]')
    if (d) return act(game, d.dataset.staffDo, d.dataset.staffId, d.closest('[data-staff-card]'))
    if (e.target.closest('#staff-report-send')) return sendReport(game)
  })
  el.addEventListener('change', (e) => {
    const box = e.target.closest('[data-staff-show]')
    if (box) toggleBadge(game, box)
  })
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeStaffPage() })
  window.addEventListener('gayz-live', updateStaffButton)
  updateStaffButton()
  game.__openStaffPage = () => openStaffPage(game)
}
