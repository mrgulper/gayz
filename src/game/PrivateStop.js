// The "not sent, and why" half of PrivateInfo.js. Call it with what the
// player typed, before anything is cleared or paid for: true = stop here,
// they've been told why and their words are still in the box.
import { privateInfoIn } from './PrivateInfo.js'
import { t } from './i18n.js'

const WHY = { phone: 'privateStopPhone', email: 'privateStopEmail', link: 'privateStopLink', address: 'privateStopAddress' }

// say: where to show it, if not as the usual little message.
export function stopPrivate(game, text, say = null) {
  const kind = privateInfoIn(text)
  if (!kind) return false
  const why = t(WHY[kind])
  if (say) say(why)
  else game?._showHomepageToast?.(why)
  return true
}
