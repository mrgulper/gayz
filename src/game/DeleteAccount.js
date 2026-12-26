// Delete My Account (2026-12-25): the button under Sign Out on Profile, and
// the question at sign-in while an account is waiting to be deleted. The
// server does the deleting, 14 days later (api/_lib/deleteAccount.js).
//
// Asking takes three things: typing DELETE, pressing the button, and signing
// in once more. Then this device is signed out (the others follow within the
// hour). The tick box also erases what's on this device, right away: the
// newest progress is uploaded first, so signing in and pressing Keep My
// Account brings it back.
//
// Loaded only when needed (SettingsUI.js, CloudSaveUI.askIfDeleting).
import { languageOf, t } from './i18n.js'
import { reloadPage } from './reloadPage.js'
import * as CloudSync from './CloudSync.js'
import { handleCloudSignOut, syncWithCloud } from './CloudSaveUI.js'
import { liveApi } from './LiveConfig.js'
import { signInToken } from './PlayerIdOwner.js'

// The same in every language, so it's always the word that's shown.
const WORD = 'DELETE'
const PICTURE_STORES = ['gayz-photo-album', 'gayz-clip-shelf']

const dateOf = (ms) => new Date(ms).toLocaleDateString(languageOf('deleteAccountText'), { year: 'numeric', month: 'long', day: 'numeric' })
const account = (tok, what) => liveApi()({ action: 'account', tok, do: what })

// The pop-up: a title, some lines, then whatever `fill` adds, then buttons
// [text, primary, onClick]. Answers { card, buttons, say(text) }.
function popup({ title, lines, fill = null, buttons, onClose = null }) {
  close()
  const el = document.createElement('div')
  el.id = 'delete-screen'
  el.setAttribute('role', 'alertdialog')
  el.setAttribute('aria-modal', 'true')
  el.setAttribute('aria-labelledby', 'delete-screen-title')
  const card = document.createElement('div')
  card.className = 'voice-card'
  const add = (tag, cls, text) => {
    const n = document.createElement(tag)
    n.className = cls
    n.textContent = text
    card.appendChild(n)
    return n
  }
  add('h2', 'maintenance-title', title).id = 'delete-screen-title'
  for (const line of lines) add('p', 'maintenance-text', line)
  fill?.(card)
  const error = add('p', 'delete-error', '')
  error.setAttribute('role', 'alert')
  const row = add('div', 'voice-actions', '')
  const made = buttons.map(([text, primary, onClick]) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = primary ? 'voice-primary' : 'voice-secondary'
    b.textContent = text
    b.addEventListener('click', onClick)
    row.appendChild(b)
    return b
  })
  el.appendChild(card)
  // Typing here never reaches the game's own keys.
  el.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.key === 'Escape') onClose?.()
  })
  document.body.appendChild(el)
  return { card, buttons: made, say: (text) => { error.textContent = text } }
}

function close() {
  document.getElementById('delete-screen')?.remove()
}

const QUIET = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled']
const WHY = {
  'auth/popup-blocked': 'authPopupBlocked',
  'auth/user-mismatch': 'deleteAccountWrong',
  'save-first': 'deleteAccountSaveFirst',
}

export function openDeleteAccount(game) {
  const uid = game._cloudUid
  if (!uid) return
  let erase
  let input
  let busy = false
  const cancel = () => { if (!busy) close() }
  const ui = popup({
    title: t('deleteAccountTitle'),
    lines: [t('deleteAccountText', { date: dateOf(Date.now() + 14 * 86400000) }), t('deleteAccountUndo')],
    fill(card) {
      const tick = document.createElement('label')
      tick.className = 'delete-tick'
      erase = document.createElement('input')
      erase.type = 'checkbox'
      erase.className = 'audio-checkbox'
      const words = document.createElement('span')
      words.textContent = t('deleteAccountErase')
      tick.append(erase, words)
      const ask = document.createElement('label')
      ask.className = 'delete-word'
      ask.append(t('deleteAccountType', { word: WORD }))
      input = document.createElement('input')
      input.type = 'text'
      input.maxLength = 12
      input.autocomplete = 'off'
      input.autocapitalize = 'characters'
      input.spellcheck = false
      ask.append(input)
      const note = document.createElement('p')
      note.className = 'voice-help'
      note.textContent = t('deleteAccountNote')
      card.append(tick, ask, note)
    },
    buttons: [
      [t('feedbackCancel'), false, cancel],
      [t('deleteAccountBtn'), true, () => go()],
    ],
    onClose: cancel,
  })
  const [no, yes] = ui.buttons
  const typed = () => input.value.trim().toUpperCase() === WORD
  const refresh = () => {
    yes.disabled = busy || !typed()
    no.disabled = erase.disabled = input.disabled = busy
    yes.textContent = t(busy ? 'deleteAccountWorking' : 'deleteAccountBtn')
  }
  input.addEventListener('input', refresh)
  refresh()

  async function go() {
    if (busy || !typed()) return
    busy = true
    ui.say('')
    // First, straight from the click: browsers block a window that opens later.
    const again = CloudSync.signInAgain(uid)
    refresh()
    try {
      const tok = await again
      if (erase.checked) {
        const status = await syncWithCloud(game, { allowApply: false })
        // (Map Editor builds save on their own: one that failed or is too big is only here.)
        if (!['ok', 'deferred'].includes(status) || game._cloudPendingConflict || game._cloudBuildsFailed || game._cloudBuildsTooBig) throw Object.assign(new Error('save-first'), { code: 'save-first' })
      }
      const { due } = await account(tok, 'ask')
      await signOutHere(game)
      if (erase.checked) await eraseDevice(game)
      done(due, erase.checked)
    } catch (err) {
      busy = false
      refresh()
      const code = err?.code || err?.message
      if (!QUIET.includes(code)) ui.say(t(WHY[code] || 'deleteAccountFailed'))
    }
  }
}

function done(due, erased) {
  const ok = () => {
    close()
    if (!erased) return
    // Anything the open page wrote since.
    try { localStorage.clear() } catch { /* storage blocked */ }
    reloadPage()
  }
  popup({ title: t('deleteAccountDoneTitle'), lines: [t('deleteAccountDone', { date: dateOf(due) })], buttons: [[t('warningOk'), true, ok]], onClose: ok }).buttons[0].focus()
}

async function signOutHere(game) {
  await handleCloudSignOut(game, { ask: false })
  if (game.profilePanel?.style.display === 'flex') game._openProfilePanel()
}

async function eraseDevice(game) {
  // The page must not save its old progress back (same as Import Save).
  game._importingSave = true
  if (game._autoSaveTimer) clearInterval(game._autoSaveTimer)
  try { localStorage.clear() } catch { /* storage blocked */ }
  await Promise.all(PICTURE_STORES.map((name) => new Promise((resolve) => {
    try {
      const r = indexedDB.deleteDatabase(name)
      r.onsuccess = r.onerror = r.onblocked = resolve
    } catch {
      resolve()
    }
  })))
}

// Signed in to an account that is waiting to be deleted: keep it, or not?
// Answers when it will be deleted (0 = it isn't).
export async function checkPendingDelete(game, uid) {
  const tok = await signInToken()
  if (!tok) return null
  const { due, going } = await account(tok, 'status')
  if (game._cloudUid !== uid) return null
  if (going) {
    await signOutHere(game)
    game._showHomepageToast(t('deleteAccountGoing'))
    return due
  }
  if (!due) return 0
  let busy = false
  const ui = popup({
    title: t('deleteAccountPendingTitle'),
    lines: [t('deleteAccountPending', { date: dateOf(due) })],
    buttons: [
      [t('deleteAccountStill'), false, async () => {
        if (busy) return
        close()
        await signOutHere(game)
      }],
      [t('deleteAccountKeep'), true, async () => {
        if (busy) return
        busy = true
        ui.say('')
        try {
          await account(await signInToken(), 'keep')
          close()
          game._showHomepageToast(t('deleteAccountKept'))
        } catch (err) {
          busy = false
          if (err?.message !== 'going') return ui.say(t('deleteAccountKeepFailed'))
          close()
          await signOutHere(game)
          game._showHomepageToast(t('deleteAccountGoing'))
        }
      }],
    ],
  })
  ui.buttons[1].focus()
  return due
}
