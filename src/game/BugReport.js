// What makes a bug report useful (2026-12-24); the form itself is
// PlayerVoice.js.
//
// - bugDetails(): what was being played - mode, map, wave, spot, weapon,
//   frames a second and the last crashes. Sent from the homepage after a
//   game, it's that game as it last was.
// - capturePicture(): the game's own picture the moment Report a Bug is
//   pressed in the pause menu. The player sees it and can take it off.
// - My Reports: what this device sent, each with the key the server gave
//   back, so only the sender can look up how it's doing.
import { dateLang, t } from './i18n.js'

export const BUG_TYPES = ['stuck', 'looks', 'lag', 'sound', 'lost', 'crash', 'other']
export const BUG_OFTEN = ['once', 'sometimes', 'always']
export const MY_REPORTS_KEY = 'gayz-my-reports'
const MY_REPORTS_MAX = 20
const LOOK_MS = 4000
const LAST_GAME_MS = 30 * 60 * 1000
const ERRORS_KEPT = 3
const FPS_KEPT = 8
const PIC_SIDE = 1280

let game = null
let lastGame = null
let fpsSeen = []
let fpsGame = 0
const errors = []

// --- What was being played ---

function gameNow() {
  const s = game?.buildMode?.survival
  if (!s?.active) return null
  const p = s.bodyPos?.()
  const slot = s.bm?.activeSlot
  const story = s.goldFog
  const online = (s.net && !s.net.closed) || (s.lobby && !s.lobby.closed)
  const out = {
    mode: story ? `story chapter ${Math.floor((story.mission - story.no + 1) / 10) + 1} mission ${story.no}` : s.cfg?.mode || 'classic',
    map: `${slot === 'map3' ? 'city' : slot === 'shared' ? 'shared map' : 'own map'}${online ? ', online' : ', alone'}`,
    wave: String(Math.max(1, Math.floor(Number(s.wave) || 1))),
    spot: p ? [p.x, p.y, p.z].map((n) => Math.round(Number(n) || 0)).join(', ') : '',
    weapon: s.ring ? 'spin ring' : s.weaponId || '',
    health: s.dead ? 'dead' : String(Math.max(0, Math.round(Number(s.health) || 0))),
    players: online ? String((s.net?.players?.size || 0) + 1) : '',
    played: `${Math.max(0, Math.round((performance.now() - (s._startedAt || 0)) / 60000))} min`,
  }
  if (s.spectating) out.mode += ' (watching)'
  return out
}

// The usual frame rate lately: a pause or one hiccup doesn't change it.
function usualFps() {
  if (!fpsSeen.length) return ''
  return String([...fpsSeen].sort((a, b) => a - b)[Math.floor(fpsSeen.length / 2)])
}

function look() {
  const s = game?.buildMode?.survival
  if (!s?.active || document.hidden) return
  if (s._startedAt !== fpsGame) {
    fpsGame = s._startedAt
    fpsSeen = []
  }
  const fps = game.buildMode.menuOpen ? null : parseInt(game.fpsEl?.textContent, 10)
  if (Number.isFinite(fps)) fpsSeen = [...fpsSeen, fps].slice(-FPS_KEPT)
  lastGame = { at: Date.now(), info: { ...gameNow(), fps: usualFps() } }
}

const ago = (at) => {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000))
  return s < 60 ? `${s} s before` : `${Math.round(s / 60)} min before`
}

export function bugDetails() {
  const now = gameNow()
  const old = !now && lastGame && Date.now() - lastGame.at < LAST_GAME_MS ? lastGame : null
  const where = now ? 'in a game' : game?.buildMode?.active ? 'map editor' : old ? `homepage, game ended ${ago(old.at)}` : 'homepage'
  return {
    where,
    ...(now ? { ...now, fps: usualFps() } : old?.info),
    graphics: String(game?.settings?.graphicsLevel || ''),
    gpu: String(game?._gpuRendererString || '').slice(0, 80),
    errors: errors.map((e) => `${e.msg}${e.where ? ` at ${e.where}` : ''} (${ago(e.at)})`),
  }
}

// A crash in the game's own code, kept only in memory until a bug is sent.
export function noteError(msg, where) {
  const again = errors.findIndex((e) => e.msg === msg && e.where === where)
  if (again >= 0) errors.splice(again, 1)
  errors.unshift({ msg: String(msg).slice(0, 160), where, at: Date.now() })
  errors.length = Math.min(errors.length, ERRORS_KEPT)
}

// --- The picture ---

// Read straight after a render, while the frame is still in the canvas.
export function capturePicture() {
  try {
    const bm = game.buildMode
    bm.render()
    const src = bm.renderer.domElement
    const scale = Math.min(1, PIC_SIDE / Math.max(src.width, src.height))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(src.width * scale))
    c.height = Math.max(1, Math.round(src.height * scale))
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.8)
  } catch {
    return null
  }
}

// --- My Reports ---

function mine() {
  try {
    const list = JSON.parse(localStorage.getItem(MY_REPORTS_KEY) || '[]')
    return Array.isArray(list) ? list.filter((r) => r && typeof r.id === 'string' && typeof r.key === 'string') : []
  } catch {
    return []
  }
}

export function rememberReport({ id, key, kind, text }) {
  if (!id || !key) return
  const list = [{ id, key, kind, text: String(text).slice(0, 160), at: Date.now() }, ...mine()].slice(0, MY_REPORTS_MAX)
  try {
    localStorage.setItem(MY_REPORTS_KEY, JSON.stringify(list))
  } catch { /* storage full or blocked: it was still sent */ }
}

function row(r, state) {
  const el = document.createElement('div')
  el.className = 'my-report'
  const add = (parent, tag, cls, text) => {
    const x = document.createElement(tag)
    x.className = cls
    x.textContent = text
    parent.appendChild(x)
    return x
  }
  const top = add(el, 'div', 'my-report-top', '')
  add(top, 'b', 'my-report-kind', t(`feedbackKind_${['idea', 'bug'].includes(r.kind) ? r.kind : 'other'}`))
  add(top, 'span', 'my-report-when', new Date(Number(r.at) || 0).toLocaleDateString(dateLang()))
  // `stage` = a bug's own steps; anything else is Sent, then Answered.
  const stage = !state ? '' : state.closed ? 'closed' : state.stage || (state.reply ? 'answered' : 'sent')
  if (stage) add(top, 'span', 'my-report-stage', t(`myReportStage_${stage}`)).dataset.stage = stage
  add(el, 'p', 'my-report-text', r.text || '')
  const reply = state?.reply
  if (reply) {
    const words = [reply.tpl ? t(`staffReplyTpl_${reply.tpl}`) : '', reply.text].filter(Boolean).join('\n')
    add(el, 'p', 'my-report-reply', t('myReportReply', { text: words }))
  }
  return el
}

let asking = 0
export async function renderMyReports(box, api) {
  const list = mine()
  const turn = ++asking
  const show = (states, note) => {
    box.textContent = ''
    const p = document.createElement('p')
    p.className = 'voice-small my-reports-note'
    p.textContent = note
    box.append(p, ...list.map((r) => row(r, states?.[r.id])))
  }
  if (!list.length) return show(null, t('myReportsNone'))
  show(null, t('myReportsLoading'))
  try {
    const { reports } = await api({ action: 'myReports', list: list.map(({ id, key }) => ({ id, key })) })
    if (turn === asking) show(Object.fromEntries((reports || []).map((s) => [s.id, s])), t('myReportsNote'))
  } catch {
    if (turn === asking) show(null, t('myReportsOffline'))
  }
}

export function startBugReport(g) {
  game = g
  setInterval(look, LOOK_MS)
  g.__bugLook = look
}
