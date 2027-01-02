// Chat bots (2027-01-02, Gaymi: "make the chat in game and on homepage
// global have bots talking to not be too dead"). Small made-up talks between
// two bots in both Global chats: the in-game box and the homepage's Global
// panel. Every line has a BOT tag, so nobody takes them for real players.
//
// Only on this screen: nothing is sent or saved, so they cost no database
// reads, never ping, never light the unread dot and aren't read aloud. They
// keep quiet while real people talk (QUIET_MS) and while chat is paused from
// the Console, and Friends-Only Chat hides them.
//
// A talk is one text (chatBotTalk1..N) with its lines split by "|"; the two
// bots take turns. Lines are kept as numbers and read at draw time, so a
// language switch changes them too. Numbers are guesses.
import { t } from './i18n.js'
import { _escapeHtml } from './Game.js'
import { switchedOff } from './LiveConfig.js'

export const CHAT_BOT_TALKS = 44
const NAMES = ['Rex', 'Bean', 'Pixel', 'Waffle', 'Ziggy', 'Mochi', 'Turbo', 'Nacho', 'Comet', 'Pickle']
const LINE_MS = [3000, 7000] // between two lines of one talk
const TALK_MS = [25000, 60000] // between two talks
const QUIET_MS = 90000 // after a real message
const KEEP = 20 // lines kept per chat
const TICK_MS = 1000

const between = ([a, b]) => a + Math.random() * (b - a)
const rooms = {
  hud: { lines: [], talk: null, nextAt: 0 },
  home: { lines: [], talk: null, nextAt: 0 },
}
let order = [] // talks still to come, shared, so the two chats differ

function nextTalk() {
  if (!order.length) {
    order = Array.from({ length: CHAT_BOT_TALKS }, (_, i) => i + 1)
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
  }
  const a = Math.floor(Math.random() * NAMES.length)
  const b = (a + 1 + Math.floor(Math.random() * (NAMES.length - 1))) % NAMES.length
  return { n: order.pop(), who: [NAMES[a], NAMES[b]], i: 0 }
}

const talkLines = (n) => t(`chatBotTalk${n}`).split('|')

function rowHtml(line) {
  return `<div class="chat-message-row chat-bot-row"><span class="chat-bot-tag">${_escapeHtml(t('chatBotTag'))}</span><span class="chat-bot-name">${_escapeHtml(line.name)}:</span> <span class="chat-message-text">${_escapeHtml(talkLines(line.n)[line.i] || '')}</span></div>`
}

const off = (game) => !!game.settings.friendsOnlyChat || !!game.settings.hideChat || switchedOff('chat', { quiet: true })

// The bots' rows for a full redraw (ChatUI.js), to sort in by time.
export function chatBotRows(game, room) {
  if (off(game)) return []
  return rooms[room].lines.map((l) => ({ at: l.at, html: rowHtml(l) }))
}

function say(list, r, now) {
  const line = { name: r.talk.who[r.talk.i % 2], n: r.talk.n, i: r.talk.i, at: now }
  r.lines = r.lines.concat(line).slice(-KEEP)
  // Added at the end, not a full redraw: someone reading older messages
  // stays where they are.
  const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 30
  list.insertAdjacentHTML('beforeend', rowHtml(line))
  const rows = list.querySelectorAll('.chat-bot-row')
  for (let i = 0; i < rows.length - KEEP; i++) rows[i].remove()
  if (atEnd) list.scrollTop = list.scrollHeight
  r.talk.i++
  const more = r.talk.i < talkLines(r.talk.n).length
  if (!more) r.talk = null
  r.nextAt = now + between(more ? LINE_MS : TALK_MS)
}

// One look at one chat: does a bot have something to say now?
export function chatBotTick(game, room, now = Date.now()) {
  const r = rooms[room]
  const list = room === 'hud' ? game.chatMessages : game.serverChatMessages
  if (!list?.checkVisibility() || off(game)) return
  if (room === 'hud' && game._chatChannel !== 'global') return
  if (now < r.nextAt) return
  if (!r.talk) {
    const msgs = (room === 'hud' ? game._lastChatMsgs : game._lastServerChatMsgs) || []
    if (msgs.some((m) => now - (m.createdAt || 0) < QUIET_MS)) return
    r.talk = nextTalk()
  }
  say(list, r, now)
}

export function bindChatBots(game) {
  game.__chatBots = { bot: chatBotTick } // for tests
  // Automated browsers get a quiet chat (tests turn it on themselves).
  if (navigator.webdriver && !window.__chatBotsForTests) return
  setInterval(() => {
    if (document.hidden) return
    chatBotTick(game, 'hud')
    chatBotTick(game, 'home')
  }, TICK_MS)
}
