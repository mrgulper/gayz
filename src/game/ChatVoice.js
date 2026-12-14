// Read Chat Aloud (2026-12-13, polish list idea 9): the browser's own
// voice (speechSynthesis) reads new chat messages from other players -
// "Sam says: hi". Off by default. Turned on/off in Settings > Audio
// (readChatAloud) or with the speaker button next to each chat's emoji
// button (both the in-game chat and the homepage Global panel).
//
// MoreSettings.chatPingCheck hands over each fresh message (not mine, not
// a muted player's, not old history). Same filters as the chat itself:
// Friends-Only Chat, the Strict filter, Streamer Mode names. Skin Trade
// lines aren't read. At most MAX_WAITING lines wait their turn; more are
// skipped so the voice never falls far behind. A voice built into the
// device is picked when there is one (Privacy Policy line). No voice in
// this browser at all: the speaker buttons hide and the setting stays quiet.
import { t } from './i18n.js'
import { shownChatText, chatShows, streamerName } from './SocialSettings.js'

const VOICE_LANG = { en: 'en-US', zh: 'zh-CN', hi: 'hi-IN', es: 'es-ES' }
const MAX_WAITING = 3
const MAX_CHARS = 160
const BTN_IDS = ['chat-voice-btn', 'server-chat-voice-btn']
let waiting = 0
let lastOn = false

// A little speaker (line icon in the text colour): sound waves when on, an X when off.
const SPEAKER = '<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/>'
const ICON_ON = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">${SPEAKER}<path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`
const ICON_OFF = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">${SPEAKER}<path d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`

export function chatVoiceWorks() {
  return typeof window !== 'undefined' && !!window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function'
}

// The line the voice says for message m, or '' when it says nothing.
export function chatVoiceLine(settings, m) {
  if (!m || !chatShows(settings, m)) return ''
  const raw = String(m.text ?? '').trim()
  if (!raw || raw.startsWith('[trade]') || raw.startsWith('/')) return ''
  const text = shownChatText(settings, raw).slice(0, MAX_CHARS)
  const name = streamerName(settings, m.nickname) || '?'
  return t('chatVoiceSays', { name, text })
}

export function speakChat(game, m) {
  const st = game?.settings || {}
  if (!st.readChatAloud || !chatVoiceWorks()) return
  const line = chatVoiceLine(st, m)
  if (!line || waiting >= MAX_WAITING) return
  const vol = ((st.masterVolume ?? 100) / 100) * ((st.sfxVolume ?? 100) / 100)
  if (!(vol > 0)) return
  try {
    const u = new window.SpeechSynthesisUtterance(line)
    u.volume = Math.min(1, vol)
    u.lang = VOICE_LANG[st.language] || 'en-US'
    // A voice built into the device first, so the text stays on it
    // (some browsers' default voice is an online one).
    const voice = localVoice(u.lang)
    if (voice) u.voice = voice
    waiting++
    const done = () => { waiting = Math.max(0, waiting - 1) }
    u.onend = done
    u.onerror = done
    window.speechSynthesis.speak(u)
    game._chatVoiceLast = line
  } catch { waiting = 0 }
}

function localVoice(lang) {
  try {
    const voices = window.speechSynthesis.getVoices?.() || []
    const base = lang.slice(0, 2)
    return voices.find((v) => v.localService && v.lang === lang) || voices.find((v) => v.localService && v.lang?.startsWith(base)) || null
  } catch { return null }
}

export function stopChatVoice() {
  waiting = 0
  try { window.speechSynthesis?.cancel() } catch { /* no voice */ }
}

// The speaker buttons: show on/off, hide when there's no voice. No
// argument (a language change): the last state again, in the new words.
export function showChatVoiceButtons(on = lastOn) {
  lastOn = !!on
  for (const id of BTN_IDS) {
    const btn = document.getElementById(id)
    if (!btn) continue
    btn.hidden = !chatVoiceWorks()
    btn.innerHTML = on ? ICON_ON : ICON_OFF
    btn.classList.toggle('active', !!on)
    const label = t(on ? 'chatVoiceBtnOn' : 'chatVoiceBtnOff')
    btn.title = label
    btn.setAttribute('aria-label', label)
    btn.setAttribute('aria-pressed', on ? 'true' : 'false')
  }
}

// set(on): MoreSettings.setMoreSetting for readChatAloud (saves, ticks
// the Settings row, runs the hook-ups).
export function bindChatVoiceButtons(game, set) {
  for (const id of BTN_IDS) {
    document.getElementById(id)?.addEventListener('click', (e) => {
      e.preventDefault()
      set(!game.settings.readChatAloud)
    })
  }
}
