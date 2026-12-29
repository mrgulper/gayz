// Chat in every game (2026-12-29, Gaymi: "every single game must have the
// chat no matter what, even in the missions"). On a computer the chat box
// sits bottom left in every run, story missions and the Training Ground
// too, and Enter opens it. This file is for the places that box can't sit:
// phones (thumbs need the room) and the full-screen games drawn over
// everything (MiniStage, TeamBattle, camp screens). Those get a chat button
// (chatButton(), or the touch layer's own) that brings the same #chat-panel
// up on top, with an X; a red dot on the button = something new was said.
// Hide Chat (Settings > Social) hides the buttons too.
import { t } from './i18n.js'

export const CHAT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H11l-5 4v-4H4z"/><path d="M8 9h8M8 12.5h5"/></svg>'
const BTN = '.chat-open-btn, [data-tp="chat"], [data-tb="chat"]'
const LOOK_MS = 400

let home = null // where #chat-panel lives when it isn't up
let watch = 0
let seenAt = Date.now()

const panel = () => document.getElementById('chat-panel')
export const chatPopOpen = () => !!panel()?.classList.contains('chat-pop')

export function chatButton(cls = '') {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = `chat-open-btn ${cls}`.trim()
  btn.innerHTML = CHAT_ICON
  btn.title = t('chatOpenBtn')
  btn.setAttribute('aria-label', t('chatOpenBtn'))
  btn.addEventListener('click', (e) => {
    e.stopPropagation()
    btn.blur() // Space and Enter go back to the game
    toggleChatPop()
  })
  return btn
}

export function toggleChatPop() {
  if (chatPopOpen()) closeChatPop()
  else openChatPop()
}

function openChatPop() {
  const el = panel()
  if (!el || document.documentElement.classList.contains('hide-chat')) return
  if (!el.querySelector('.chat-pop-x')) {
    const x = document.createElement('button')
    x.type = 'button'
    x.className = 'chat-pop-x'
    x.textContent = '✕'
    x.addEventListener('click', closeChatPop)
    el.querySelector('#chat-channel-tabs').appendChild(x)
  }
  const x = el.querySelector('.chat-pop-x')
  x.title = t('chatCloseBtn')
  x.setAttribute('aria-label', t('chatCloseBtn'))
  home = el.parentElement
  document.body.appendChild(el)
  el.classList.add('chat-pop')
  document.body.classList.add('chat-pop-on')
  const list = el.querySelector('#chat-messages')
  list.scrollTop = list.scrollHeight
  sawChat()
  // The game it was opened from ended or was paused: the box goes too.
  clearInterval(watch)
  watch = setInterval(() => {
    if (![...document.querySelectorAll(BTN)].some((b) => b.checkVisibility())) closeChatPop()
  }, LOOK_MS)
}

export function closeChatPop() {
  clearInterval(watch)
  const el = panel()
  if (!el?.classList.contains('chat-pop')) return
  if (el.contains(document.activeElement)) document.activeElement.blur()
  el.classList.remove('chat-pop')
  document.body.classList.remove('chat-pop-on')
  home?.appendChild(el)
  const list = el.querySelector('#chat-messages')
  list.scrollTop = list.scrollHeight
  sawChat()
}

function sawChat() {
  seenAt = Date.now()
  document.body.classList.remove('chat-unread')
}

// The chat drew its messages again: anything new from someone else?
export function chatDrawn(msgs, me) {
  if (panel()?.checkVisibility()) return sawChat()
  if (msgs.some((m) => m.createdAt > seenAt && m.nickname !== me)) document.body.classList.add('chat-unread')
}

// A full-screen game that uses Enter itself is open: Enter is the game's
// there, and the chat has its button.
export function enterIsTheGames() {
  return !!document.querySelector('#mini-stage, #team-battle, #camp-screen')
}
