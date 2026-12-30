// Install as an App (2026-12-14, idea list 20 #1). public/manifest.webmanifest
// + the app icons let a phone or computer add Tazbot.io to its home screen / app
// list: it then opens full screen with its own icon, and the service worker
// (src/sw.js) already keeps the files on the device, so it starts fast and
// works offline. Settings > General > Install as an App:
// - Chrome / Edge / Android: the browser hands us its install prompt
//   (`beforeinstallprompt`, caught as early as possible below) and the
//   button opens it.
// - iPhone / iPad Safari has no prompt: the button shows the Share ->
//   Add to Home Screen steps.
// - Already running as the installed app: says so.
// - Anything else: points at the browser's own menu.
import { t } from './i18n.js'

let deferred = null
let installedNow = false

export function isInstalledApp() {
  try {
    return installedNow || window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true
  } catch {
    return false
  }
}

function isIos() {
  const ua = navigator.userAgent || ''
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}

// Called once from main.js at start-up: the browser fires its prompt early.
export function listenForInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    installedNow = true
  })
}

// What the Settings button will do right now (tests read this too).
export function installState() {
  if (isInstalledApp()) return 'installed'
  if (deferred) return 'prompt'
  if (isIos()) return 'ios'
  return 'menu'
}

export async function onInstallButton(game) {
  const state = installState()
  if (state === 'prompt') {
    const ev = deferred
    deferred = null
    try {
      await ev.prompt()
      const choice = await ev.userChoice
      if (choice?.outcome === 'accepted') {
        installedNow = true
        game?._showHomepageToast?.(t('installAppDone'))
      }
    } catch { /* the browser said no */ }
    return
  }
  const p = await import('./SettingsPresets.js')
  const { box, close } = p.openPopup('install-app-pop', t('installAppLabel'))
  const note = document.createElement('p')
  note.className = 'wellbeing-pop-note'
  note.textContent = t(state === 'installed' ? 'installAppAlready' : state === 'ios' ? 'installAppIos' : 'installAppMenu')
  box.appendChild(note)
  box.appendChild(close)
}
