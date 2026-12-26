// Autopilot (2026-12-18): "if this, then that" rules the team makes. They
// run here, so no tool has to stay open: every player's page that asks for
// the live settings (api/live.js), and the site check's poke, looks at most
// every CHECK_GAP_MS. With nobody online only the poke looks: GitHub runs it
// hours apart, whatever its timetable says (3-7 hours in December 2026).
//
//   autopilot/{id} { name, on, when, then: [step], gap, at }
//     when: { k: 'online', op: 'min' | 'max', n }   players in games
//           { k: 'time', days: [0-6, Sunday = 0], at: 'HH:MM' }  Los Angeles
//           { k: 'report', n, hours }  n different people report one player
//           { k: 'wave', n }           a game reaches wave n
//           { k: 'full', n }           a game has n players
//     then: see cleanStep. gap: minutes before the rule may run again.
//   autopilotState/{id} { last, was, seen: { who: when }, did, didAt }
//   autopilotOff   true = every rule waits (the master switch)
//   autopilotRun   when the rules were last looked at
//   autopilotAsks/{id} { pid, nick, act, minutes, rule, by, at } - a rule
//     never punishes anybody by itself (reports can be faked): it asks, and
//     the team answers Yes or No.
import { randomInt } from 'node:crypto'
import { ServerError } from './servers.js'
import { addSchedule, cleanText, validPid, staffMessage, mutePlayer, kickPlayer, logAction, EVENT_IDS, SALE_PCTS, BANNER_STYLES, BANNER_MAX, STAFF_MAX } from './admin.js'
import { ownerCommand, cleanShow, HORDE_SIZES, OWNER_TIMES, OWNER_WEATHERS } from './ownerPowers.js'
import { cleanLaws, LAW_MINUTES_MAX } from '../../src/game/ServerLaws.js'
import { READY_SHOWS } from '../../src/game/Shows.js'
import { sendAlert } from './inbox.js'

export const CHECK_GAP_MS = 2 * 60 * 1000
export const RULES_MAX = 20
export const STEPS_MAX = 3
export const RULE_NAME_MAX = 40
export const GAP_MIN = 10
export const GAP_MAX = 7 * 1440
export const MINS_MAX = 7 * 1440
export const MUTE_PICKS = [60, 1440, 10080]
const PING_MAX = 200
const ASKS_MAX = 50
const ASK_KEEP_MS = 30 * 86400000
// A timed rule still runs when the look comes this late: something that
// lasts ends when it would have, a message or a thing inside games is left
// out past FRESH_MIN.
const LATE_MIN = 12 * 60
const FRESH_MIN = 60
const GAMES_MAX = 40
const DAY_MS = 86400000
const ID_RE = /^[a-z0-9]{8}$/
const GAME_STEPS = ['horde', 'boss', 'sky', 'show', 'laws']
const PUNISH = ['mute', 'kick']
const EVENT_WORDS = { doubleCoins: 'Double Coins', doubleXp: 'Double XP', hordeNight: 'Horde Night' }

const whole = (v, lo, hi, or = lo) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : or
}
const newId = () => Array.from({ length: 8 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[randomInt(31)]).join('')

function cleanWhen(w) {
  switch (w?.k) {
    case 'online': return { k: 'online', op: w.op === 'max' ? 'max' : 'min', n: whole(w.n, w.op === 'max' ? 0 : 1, 1000) }
    case 'time': {
      const days = [...new Set(Object.values(w.days || {}).map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort()
      return days.length && /^([01]\d|2[0-3]):[0-5]\d$/.test(w.at) ? { k: 'time', days, at: w.at } : null
    }
    case 'report': return { k: 'report', n: whole(w.n, 1, 20), hours: whole(w.hours, 1, 168, 24) }
    case 'wave': return { k: 'wave', n: whole(w.n, 1, 999) }
    case 'full': return { k: 'full', n: whole(w.n, 2, 8) }
    default: return null
  }
}

function cleanStep(s, when) {
  const mins = whole(s?.mins, 1, MINS_MAX, 60)
  if (GAME_STEPS.includes(s?.k) && when.k === 'report') return null
  if (PUNISH.includes(s?.k) && when.k !== 'report') return null
  switch (s?.k) {
    case 'event': return EVENT_IDS.includes(s.what) ? { k: 'event', what: s.what, mins } : null
    case 'sale': return SALE_PCTS.includes(Number(s.pct)) ? { k: 'sale', pct: Number(s.pct), mins } : null
    case 'horde': return { k: 'horde', n: HORDE_SIZES.includes(Number(s.n)) ? Number(s.n) : HORDE_SIZES[0] }
    case 'boss': return { k: 'boss' }
    case 'sky': {
      const time = OWNER_TIMES.includes(s.time) ? { time: s.time } : {}
      const weather = OWNER_WEATHERS.includes(s.weather) ? { weather: s.weather } : {}
      return time.time || weather.weather ? { k: 'sky', ...time, ...weather } : null
    }
    case 'show': return Object.hasOwn(READY_SHOWS, s.id) || ID_RE.test(s.id) ? { k: 'show', id: s.id } : null
    case 'laws': {
      const laws = cleanLaws(s.laws)
      return laws ? { k: 'laws', laws, mins: whole(s.mins, 0, LAW_MINUTES_MAX, 10) } : null
    }
    case 'banner': {
      const text = cleanText(s.text, BANNER_MAX)
      return text ? { k: 'banner', text, style: BANNER_STYLES.includes(s.style) ? s.style : 'info', mins } : null
    }
    case 'chat': {
      const text = cleanText(s.text, STAFF_MAX)
      return text ? { k: 'chat', text } : null
    }
    case 'ping': return { k: 'ping', text: cleanText(s.text, PING_MAX) }
    case 'mute': return { k: 'mute', minutes: MUTE_PICKS.includes(Number(s.minutes)) ? Number(s.minutes) : 60 }
    case 'kick': return { k: 'kick' }
    case 'chatOff': return { k: 'chatOff', mins }
    default: return null
  }
}

// A rule, checked, or null when any part of it makes no sense.
export function cleanRule(r) {
  const when = cleanWhen(r?.when)
  const raw = Object.values(r?.then || {}).slice(0, STEPS_MAX)
  if (!when || !raw.length) return null
  const then = raw.map((s) => cleanStep(s, when))
  if (then.includes(null)) return null
  return { name: cleanText(r.name, RULE_NAME_MAX) || 'Rule', on: r.on !== false, when, then, gap: whole(r.gap, GAP_MIN, GAP_MAX, 60) }
}

// --- The team's side ---

export async function autopilotState(db, now = Date.now()) {
  const [rules, state, off, asks, ran] = await Promise.all(['autopilot', 'autopilotState', 'autopilotOff', 'autopilotAsks', 'autopilotRun'].map((p) => db.get(p)))
  return {
    off: off === true,
    ranAt: Number(ran) || 0,
    rules: Object.entries(rules || {})
      .map(([id, r]) => ({ id, at: Number(r?.at) || 0, ...cleanRule(r), last: Number(state?.[id]?.last) || 0, did: cleanText(state?.[id]?.did, 300), didAt: Number(state?.[id]?.didAt) || 0 }))
      .filter((r) => r.when && ID_RE.test(r.id))
      .sort((a, b) => a.at - b.at),
    asks: askList(asks, now),
    limits: { rules: RULES_MAX, steps: STEPS_MAX, gapMin: GAP_MIN, gapMax: GAP_MAX, minsMax: MINS_MAX, lawMins: LAW_MINUTES_MAX },
    events: EVENT_IDS,
    sales: SALE_PCTS,
    mutes: MUTE_PICKS,
  }
}

export function askList(asks, now) {
  return Object.entries(asks || {})
    .filter(([id, a]) => ID_RE.test(id) && validPid(a?.pid) && PUNISH.includes(a.act) && now - (Number(a.at) || 0) < ASK_KEEP_MS)
    .map(([id, a]) => ({ id, pid: a.pid, nick: cleanText(a.nick, 24), act: a.act, minutes: Number(a.minutes) || 0, rule: cleanText(a.rule, RULE_NAME_MAX), by: Number(a.by) || 0, at: Number(a.at) || 0 }))
    .sort((a, b) => b.at - a.at)
}

export async function saveRule(db, { id, rule } = {}, now = Date.now()) {
  const clean = cleanRule(rule)
  if (!clean || (id && !ID_RE.test(id))) throw new ServerError(400, 'bad-request')
  const all = (await db.get('autopilot')) || {}
  if (id && !all[id]) throw new ServerError(404, 'gone')
  if (!id && Object.keys(all).length >= RULES_MAX) throw new ServerError(400, 'full')
  const key = id || newId()
  // A changed rule starts fresh (a timed one waits for its next time).
  await db.update({ [`autopilot/${key}`]: { ...clean, at: now }, [`autopilotState/${key}`]: null })
  return { ok: true, id: key }
}

export async function deleteRule(db, { id } = {}) {
  if (!ID_RE.test(id)) throw new ServerError(400, 'bad-request')
  await db.update({ [`autopilot/${id}`]: null, [`autopilotState/${id}`]: null })
  return { ok: true }
}

export async function setAutopilot(db, { on } = {}) {
  await db.update({ autopilotOff: on === false ? true : null })
  return { ok: true }
}

// Yes or No to a rule that wants to mute or kick somebody.
export async function answerAsk(db, fs, { id, yes } = {}, now = Date.now()) {
  if (!ID_RE.test(id)) throw new ServerError(400, 'bad-request')
  const ask = askList({ [id]: await db.get(`autopilotAsks/${id}`) }, now)[0]
  if (!ask) throw new ServerError(404, 'gone')
  let error = null
  if (yes === true) {
    const why = `Autopilot: ${ask.rule}`
    if (ask.act === 'mute') error = (await mutePlayer(db, fs, { pid: ask.pid, minutes: ask.minutes, nick: ask.nick, reason: why }, now))?.error || null
    else await kickPlayer(db, { pid: ask.pid, minutes: -1, nick: ask.nick }, now)
  }
  await db.update({ [`autopilotAsks/${id}`]: null })
  await logAction(db, `Autopilot asked to ${askWords(ask)} ${ask.nick || '?'} #${ask.pid}: you said ${yes === true ? 'yes' : 'no'}`, now).catch(() => {})
  return { ok: true, error }
}

const askWords = (a) => (a.act === 'kick' ? 'kick' : `mute (${a.minutes >= 1440 ? `${a.minutes / 1440} day${a.minutes > 1440 ? 's' : ''}` : '1 hour'})`)

// --- Running them ---

// Minutes into the week (Sunday 00:00 = 0) on the Los Angeles clock.
export function laWeekMinute(now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, x.value]))
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) * 1440 + Number(p.hour) * 60 + Number(p.minute)
}

// Games with a real player in: [{ id, players, wave }].
function liveGames(servers, now) {
  return Object.entries(servers || {})
    .filter(([, s]) => s && typeof s === 'object' && !s.closed)
    .map(([id, s]) => ({ id, wave: Number(s.wave) || 0, server: s, players: Object.values(s.players || {}).filter((p) => p && !p.ghost && now - (Number(p.t) || 0) < 10000).length }))
    .filter((g) => g.players > 0)
}

// What a rule sees now: null (nothing to do) or { games, players, state }.
// `state` is what to remember, also when nothing happens.
function look(rule, st, { games, reports, now }) {
  const w = rule.when
  const rested = now - (Number(st.last) || 0) >= rule.gap * 60000
  if (w.k === 'time') {
    const t = Number(w.at.slice(0, 2)) * 60 + Number(w.at.slice(3))
    const nowMin = laWeekMinute(now)
    const late = Math.min(...w.days.map((d) => (nowMin - (d * 1440 + t) + 10080) % 10080))
    const due = now - late * 60000 - (now % 60000)
    if (late >= LATE_MIN || (Number(st.last) || 0) >= due || rule.at >= due + 60000) return null
    return { games, due, state: {} }
  }
  if (w.k === 'online') {
    const n = games.reduce((sum, g) => sum + g.players, 0)
    const is = w.op === 'max' ? n <= w.n : n >= w.n
    // Runs when it becomes true, not again and again while it stays so.
    if (!is) return st.was ? { state: { was: false } } : null
    return st.was || !rested ? null : { games, state: { was: true } }
  }
  // About one game or one player: each only once (a player again after the
  // rule's own time window).
  const keep = w.k === 'report' ? Math.max(w.hours * 3600000, rule.gap * 60000) : DAY_MS
  const seen = Object.fromEntries(Object.entries(st.seen || {}).filter(([, at]) => now - Number(at) < keep))
  if (w.k === 'report') {
    const by = new Map()
    for (const r of Object.values(reports || {})) {
      if (!validPid(r?.target) || now - (Number(r.at) || 0) >= w.hours * 3600000) continue
      const row = by.get(r.target) || { pid: r.target, nick: '', who: new Set(), at: 0 }
      // One account or connection counts once, whatever ID it typed.
      row.who.add(r.who || r.by)
      if (r.at >= row.at) Object.assign(row, { at: r.at, nick: cleanText(r.targetName, 24) })
      by.set(r.target, row)
    }
    const players = [...by.values()].filter((p) => p.who.size >= w.n && !seen[p.pid]).slice(0, 5)
    if (!players.length) return null
    for (const p of players) seen[p.pid] = now
    return { games: [], players: players.map((p) => ({ pid: p.pid, nick: p.nick, by: p.who.size })), state: { seen } }
  }
  const hit = games.filter((g) => (w.k === 'wave' ? g.wave : g.players) >= w.n && !seen[g.id])
  if (!hit.length || !rested) return null
  for (const g of hit) seen[g.id] = now
  return { games: hit, state: { seen } }
}

// One step -> what to write in "what it did" ('' = nothing).
async function doStep(db, fs, rule, step, { games = [], players = [], due }, now) {
  due ??= now
  const end = due + step.mins * 60000
  // (A ping is never too late.)
  const old = now - due >= FRESH_MIN * 60000 && (step.k === 'chat' || GAME_STEPS.includes(step.k))
  const over = ['event', 'sale', 'banner', 'chatOff'].includes(step.k) && end < now + 60000
  if (old || over) return 'skipped one thing (nobody was around at that time)'
  const plan = (args, words) => addSchedule(db, { start: now, end, ...args }, now).then(() => words)
  switch (step.k) {
    case 'event': return plan({ what: step.what }, `started ${EVENT_WORDS[step.what]}`)
    case 'sale': return plan({ what: 'sale', pct: step.pct }, `started a ${step.pct}% sale`)
    case 'banner': return plan({ what: 'banner', text: step.text, style: step.style }, 'put up a banner')
    case 'chatOff': return plan({ what: 'off', ids: ['chat'] }, 'paused chat')
    case 'chat': {
      const r = await staffMessage(db, fs, { text: step.text }, now)
      return r.error ? 'sent a pop-up message (the chat part failed)' : 'sent a message'
    }
    case 'ping': {
      const about = players.map((p) => `${p.nick || '?'} #${p.pid} (${p.by} reports)`).join(', ')
      const sent = await sendAlert(db, `🤖 **Autopilot: ${rule.name}**${step.text ? `\n${step.text}` : ''}${about ? `\nAbout: ${about}` : ''}`, now)
      return sent ? 'pinged you on Discord' : 'could not ping Discord'
    }
    case 'mute':
    case 'kick': {
      const all = (await db.get('autopilotAsks')) || {}
      const waiting = askList(all, now)
      const updates = {}
      for (const id of Object.keys(all)) if (!waiting.some((a) => a.id === id)) updates[`autopilotAsks/${id}`] = null
      const fresh = players.filter((p) => !waiting.some((a) => a.pid === p.pid && a.act === step.k)).slice(0, Math.max(0, ASKS_MAX - waiting.length))
      for (const p of fresh) updates[`autopilotAsks/${newId()}`] = { ...p, act: step.k, minutes: step.minutes || 0, rule: rule.name, at: now }
      if (Object.keys(updates).length) await db.update(updates)
      if (!fresh.length) return ''
      await sendAlert(db, `🤖 **Autopilot needs your OK** (${rule.name}): ${askWords({ act: step.k, minutes: step.minutes })} ${fresh.map((p) => `${p.nick || '?'} #${p.pid} (${p.by} reports)`).join(', ')}? Nothing happens until you answer in the Autopilot tab.`, now)
      return `asked you about ${fresh.length} player${fresh.length === 1 ? '' : 's'}`
    }
    default: {
      let cmd = step
      if (step.k === 'show') {
        const show = cleanShow(Object.hasOwn(READY_SHOWS, step.id) ? READY_SHOWS[step.id] : await db.get(`shows/${step.id}`))
        if (!show) return 'could not find its show (deleted?)'
        cmd = { k: 'show', show }
      }
      const done = await Promise.allSettled(games.slice(0, GAMES_MAX).map((g) => ownerCommand(db, g.id, cmd, { skinIds: new Set(), now, server: { ...g.server } })))
      const n = done.filter((d) => d.status === 'fulfilled').length
      return n ? `${{ horde: 'sent a horde into', boss: 'sent a boss into', sky: 'changed the sky in', show: 'started a show in', laws: 'set laws in' }[step.k]} ${n} game${n === 1 ? '' : 's'}` : 'found no game to do it in'
    }
  }
}

// Looks at every rule. One look at a time, at most every CHECK_GAP_MS.
let lookedAt = 0 // this copy of the server, so most asks cost nothing
export async function runAutopilot(db, fs = null, now = Date.now(), { always = false } = {}) {
  if (!always && Math.abs(now - lookedAt) < CHECK_GAP_MS / 2) return { ran: 0 }
  lookedAt = now
  const all = await db.get('autopilot')
  const rules = Object.entries(all || {}).map(([id, r]) => ({ id, at: Number(r?.at) || 0, ...cleanRule(r) })).filter((r) => r.when && r.on)
  if (!rules.length || (await db.get('autopilotOff')) === true) return { ran: 0 }
  const turn = await db.transaction('autopilotRun', (at) => (now - (Number(at) || 0) >= (always ? 1 : CHECK_GAP_MS) ? now : undefined))
  if (!turn.committed) return { ran: 0 }
  const has = (...ks) => rules.some((r) => ks.includes(r.when.k) || (r.when.k === 'time' && r.then.some((s) => GAME_STEPS.includes(s.k))))
  const [servers, reports, states] = await Promise.all([
    has('online', 'wave', 'full') ? db.get('servers') : null,
    rules.some((r) => r.when.k === 'report') ? db.get('playerReports') : null,
    db.get('autopilotState'),
  ])
  const games = liveGames(servers, now)
  let ran = 0
  for (const rule of rules) {
    const st = states?.[rule.id] || {}
    const go = look(rule, st, { games, reports, now })
    if (!go) continue
    const base = `autopilotState/${rule.id}`
    const updates = Object.fromEntries(Object.entries(go.state).map(([k, v]) => [`${base}/${k}`, v]))
    // Written down first: a step that fails half-way must not run again
    // and again every two minutes.
    if (go.games) updates[`${base}/last`] = now
    if (Object.keys(updates).length) await db.update(updates)
    if (!go.games) continue
    ran++
    const did = []
    for (const step of rule.then) {
      try {
        const words = await doStep(db, fs, rule, step, go, now)
        if (words) did.push(words)
      } catch (err) {
        did.push(`${step.k} failed (${cleanText(String(err?.code || err?.message || err), 60)})`)
      }
    }
    const words = did.join(', ') || 'nothing new to do'
    await db.update({ [`${base}/did`]: words, [`${base}/didAt`]: now })
    await logAction(db, `Autopilot "${rule.name}": ${words}`, now).catch(() => {})
  }
  return { ran }
}

export const autopilotLog = {
  autoSave: (b) => `Autopilot rule saved: ${cleanText(b.rule?.name, RULE_NAME_MAX) || 'Rule'}${b.rule?.on === false ? ' (off)' : ''}`,
  autoDelete: (b) => `Autopilot rule deleted${cleanText(b.name, RULE_NAME_MAX) ? `: ${cleanText(b.name, RULE_NAME_MAX)}` : ''}`,
  autoMaster: (b) => (b.on === false ? 'Autopilot paused (every rule)' : 'Autopilot back on'),
}
