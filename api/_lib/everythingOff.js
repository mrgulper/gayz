// Everything Off (2026-12-25): one button ends all that's switched on for the
// players at once, or only the ticked parts. A planned event that is running
// now ends too (its end becomes "now"), or it would keep the thing on.
// Planned for later stays planned.
//
// Written with one db.update, so History's Undo puts all of it back.
import { ServerError } from './servers.js'

// id -> [its name in History, its own paths, the planned kinds that also do it]
const PARTS = {
  events: ['events', ['liveConfig/events'], ['doubleCoins', 'doubleXp', 'hordeNight', 'halloween', 'christmas']],
  sale: ['Market sale', ['liveConfig/sale'], ['sale']],
  banner: ['banner', ['liveConfig/banner'], ['banner']],
  gift: ['gift for everyone', ['liveConfig/gift'], []],
  tuning: ['tuning', ['liveConfig/tuning'], []],
  worldDrop: ['world event drop', ['liveConfig/worldDrop'], []],
  poll: ['poll', ['liveConfig/poll'], []],
  off: ['paused parts', ['liveConfig/off'], ['off']],
  modes: ['paused modes', ['liveConfig/modesOff'], []],
  maintenance: ['maintenance', ['liveConfig/maintenance'], ['maintenance']],
}
export const ALL_OFF_IDS = Object.keys(PARTS)
const picked = (what) => ALL_OFF_IDS.filter((id) => Array.isArray(what) && what.includes(id))

export async function everythingOff(db, { what } = {}, now = Date.now()) {
  const ids = picked(what)
  if (!ids.length) throw new ServerError(400, 'bad-request')
  const cfg = (await db.get('liveConfig')) || {}
  const updates = {}
  for (const id of ids) for (const path of PARTS[id][1]) if (cfg[path.split('/')[1]]) updates[path] = null
  const kinds = new Set(ids.flatMap((id) => PARTS[id][2]))
  for (const [id, e] of Object.entries(cfg.schedule || {})) {
    if (kinds.has(e?.what) && Number(e.start) <= now && now < Number(e.end)) updates[`liveConfig/schedule/${id}/end`] = now
  }
  // The poll's own row in the list of polls (inbox.js endPoll).
  const poll = ids.includes('poll') && cfg.poll
  if (poll?.id && Number(poll.until) > now && (await db.get(`polls/${poll.id}`))) updates[`polls/${poll.id}/until`] = now
  if (Object.keys(updates).length) await db.update(updates)
  return { ok: true }
}

export const allOffLog = (b) => {
  const names = picked(b.what).map((id) => PARTS[id][0])
  return `Turned off: ${names.join(', ')}`
}
