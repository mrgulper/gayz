// Wakes the Tazbot.io Bot (2027-01-01: Render had switched it off at night
// and nothing switched it on again, so the 10-minute jobs stopped for most
// of a day). A sleeping bot can't wake itself, but any visit to its address
// does. So: no 10-minute job for QUIET_MS = somebody's game asking for live
// data (live.js) also makes the site visit the bot, at most every
// VISIT_GAP_MS. GitHub's site check visits it too, for when nobody plays.
//   botWake { at, told }   last visit; the heartbeat (uptime/last) the owner
//                          was already told about, so each silence is told once
import { sendAlert } from './inbox.js'
import { minutesText } from './uptime.js'

// The one real copy: same address as HOME in the bot's sparecopy.js.
const BOT_URL = 'https://gayz-discord-bot-1.onrender.com/'
const MIN = 60 * 1000
export const QUIET_MS = 15 * MIN
export const VISIT_GAP_MS = 5 * MIN
// Waking up takes about a minute: only a longer silence is worth a message.
export const TELL_MS = 45 * MIN
const LOOK_GAP_MS = 2 * MIN
// The visit alone starts it; no player waits for the bot to be ready.
const VISIT_TIMEOUT_MS = 2500

let lookedAt = 0

export async function wakeBot(db, now = Date.now(), { always = false, live = process.env.VERCEL_ENV === 'production' } = {}) {
  if (!live || (!always && Math.abs(now - lookedAt) < LOOK_GAP_MS)) return { woke: false }
  lookedAt = now
  const last = Number(await db.get('uptime/last')) || 0
  if (!last || now - last < QUIET_MS) return { woke: false }
  const turn = await db.transaction('botWake/at', (at) => (now - (Number(at) || 0) >= VISIT_GAP_MS ? now : undefined))
  if (!turn.committed) return { woke: false }
  const visit = fetch(BOT_URL, { signal: AbortSignal.timeout(VISIT_TIMEOUT_MS) }).then((r) => r.ok, () => false)
  let told = false
  if (now - last >= TELL_MS) {
    const first = await db.transaction('botWake/told', (cur) => (Number(cur) === last ? undefined : last))
    if (first.committed) told = await sendAlert(db, `😴 **The Discord bot has been quiet for ${minutesText((now - last) / MIN)}.** The site is waking it up now. If this keeps coming, look at the bot on Render: its free hours may be used up.`, now)
  }
  return { woke: true, answered: await visit, told }
}
