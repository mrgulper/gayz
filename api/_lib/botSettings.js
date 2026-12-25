// The Discord bot's numbers (2026-12-25): prizes, prices, waits. The bot
// itself sends the list of numbers it knows, with how low and how high each
// may go, so nothing here has to be kept the same by hand. The bot's side is
// gayz-discord-bot/settings.js; it looks for changes every minute.
//
// Realtime Database:
//   botStatus          { at, up, list: [{ key, group, label, def, min, max, unit }] }
//   botSettings/{key}  a changed number (nothing there = the start value)
import { ServerError } from './servers.js'

const KEY = /^[A-Za-z]{3,20}$/
export const BOT_AWAKE_MS = 4 * 60 * 1000

function cleanList(list) {
  return Object.values(list || {}).filter((s) => s && KEY.test(s.key) && [s.def, s.min, s.max].every(Number.isFinite))
    .map((s) => ({ key: s.key, group: String(s.group || '').slice(0, 40), label: String(s.label || s.key).slice(0, 90), def: s.def, min: s.min, max: s.max, unit: String(s.unit || '').slice(0, 20) }))
}

export async function botState(db, now = Date.now()) {
  const [status, saved] = await Promise.all([db.get('botStatus'), db.get('botSettings')])
  const at = Number(status?.at) || 0
  return {
    at,
    up: Number(status?.up) || 0,
    awake: now - at < BOT_AWAKE_MS,
    list: cleanList(status?.list).map((s) => {
      const v = saved?.[s.key]
      return { ...s, now: Number.isFinite(v) ? Math.min(s.max, Math.max(s.min, Math.round(v))) : s.def }
    }),
  }
}

// values: { key: number, or null for the start value }. All or nothing.
export async function botSave(db, body) {
  const values = body?.values
  if (!values || typeof values !== 'object' || Array.isArray(values) || !Object.keys(values).length) throw new ServerError(400, 'bad-request')
  const known = new Map(cleanList((await db.get('botStatus'))?.list).map((s) => [s.key, s]))
  const update = {}
  for (const [key, v] of Object.entries(values)) {
    const s = known.get(key)
    if (!s) throw new ServerError(400, 'bot-unknown')
    if (v !== null && (!Number.isInteger(v) || v < s.min || v > s.max)) throw new ServerError(400, 'bot-limits')
    update[`botSettings/${key}`] = v === null || v === s.def ? null : v
  }
  await db.update(update)
  return { ok: true }
}

// The history line: which numbers, and to what.
export function botLog(body) {
  const parts = Object.entries(body?.values || {}).filter(([k, v]) => KEY.test(k) && (v === null || Number.isFinite(v)))
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`)} ${v === null ? 'back to start' : v}`)
  return `Discord bot numbers: ${parts.slice(0, 4).join(', ')}${parts.length > 4 ? ` + ${parts.length - 4} more` : ''}`
}
