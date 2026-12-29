// Deathmatch batch 12 (2026-11-29, Gaymi's picks): round settings and the
// announcer.
//
// Round settings (Game Mode > Deathmatch, both Deathmatches):
// - Round length 3 / 5 / 10 min or Custom 1-30 (settings.dmRoundMin,
//   5 = the old fixed 5 minutes). PartyModes._begin asks ext.roundS().
// - Kill target Off / 25 / 50 or Custom 5-200 (settings.dmKillTarget,
//   0 = Off = timer only). The first to reach it wins at once. Team
//   Deathmatch counts team kills, so its target is doubled. Modes with
//   their own way to win (NO_TARGET) ignore it.
// - Power-ups On / Off (settings.dmPowerUps; DeathmatchPowerUps.on).
// The host's values travel in the sync (`rm`, `kt`, `po`), so guests show
// the host's target and a new host keeps them.
//
// Announcer (every screen works it out from the synced feed and score):
// First Blood, Revenge (you killed the one who killed you last), Last
// 10 seconds, Leader Change. A big line flashes in the middle
// (#dm-announce) and the browser's own voice says it (speechSynthesis -
// works offline, nothing to download; follows Master x Effects volume,
// silent at 0 or in a hidden tab). Callouts queue ANN_GAP s apart.
import { t } from './i18n.js'

export const ROUND_MIN_PRESETS = [3, 5, 10]
export const ROUND_MIN_MIN = 1
export const ROUND_MIN_MAX = 30
export const KILL_TARGET_PRESETS = [0, 25, 50]
export const KILL_TARGET_MIN = 5
export const KILL_TARGET_MAX = 200
// Modes that end on their own count (Gun Game's last gun, Juggernaut's
// points, last one standing...): no kill target there.
export const NO_TARGET = new Set(['gunGame', 'oitc', 'juggernaut', 'hardpoint', 'domination', 'lastBlock', 'infected', 'paint', 'royale'])
const ANN_GAP = 1.7 // seconds between two callouts
const LEAD_GAP = 4 // at most one Leader Change this often
const LEAD_QUIET = 12 // seconds into a round without one: the rules are up
const LAST_S = 10

export function dmRoundMin(v) {
  return Number.isInteger(v) && v >= ROUND_MIN_MIN && v <= ROUND_MIN_MAX ? v : 5
}

export function dmKillTarget(v) {
  return v === 0 || (Number.isInteger(v) && v >= KILL_TARGET_MIN && v <= KILL_TARGET_MAX) ? v : 0
}

const VOICE_LANG = { en: 'en-US', zh: 'zh-CN', hi: 'hi-IN', es: 'es-ES' }

export class DeathmatchAnnouncer {
  constructor(d) {
    this.d = d
    this._el = document.createElement('div')
    this._el.id = 'dm-announce'
    document.body.appendChild(this._el)
    this._queue = []
    this._next = 0
    this._leadAt = -99
    this._lastBy = '' // who killed me last (Revenge)
    this._seen = d.feedN
    this.reset()
  }

  // A new round.
  reset() {
    this._fb = false
    this._playAt = 0
    this._leader = ''
    this._last10 = false
    this._queue = []
    this._seen = this.d.feedN
    this._lastBy = ''
  }

  _say(text) {
    this._queue.push(text)
  }

  // The one on top of the score ('' on a tie or before anyone scores).
  _top() {
    let best = ''
    let top = 0
    let tie = false
    for (const [id, n] of Object.entries(this.d.pm.score || {})) {
      if (n > top) {
        top = n
        best = id
        tie = false
      } else if (n === top && n > 0) tie = true
    }
    // (Paint Wars counts blocks: a lead is a handful of them.)
    const by = this.d.rules?.leadBy || 1
    if (by > 1 && best && !tie) tie = Object.entries(this.d.pm.score).some(([id, n]) => id !== best && top - n < by)
    return tie ? '' : best
  }

  _teamName(tm) {
    return tm === 'r' ? t('partyRed') : t('partyBlue')
  }

  events() {
    const d = this.d
    const pm = d.pm
    const me = pm.myId
    const now = performance.now() / 1000
    if (pm.phase !== 'play') {
      this._queue = []
      this._seen = d.feedN
      return
    }
    const kills = Object.values(d._kills() || {}).reduce((a, n) => a + (Number(n) || 0), 0)
    for (const f of d.feed) {
      if (f.n <= this._seen) continue
      if (f.k === f.v) continue
      // First Blood: the round's first kill (a mid-round joiner never
      // hears an old one).
      if (!this._fb) {
        this._fb = true
        if (kills <= 1) this._say(f.k === me ? t('dmAnnFirstBloodYou') : t('dmAnnFirstBlood', { name: pm._name(f.k) }))
      }
      if (f.k === me && this._lastBy && f.v === this._lastBy) {
        this._say(t('dmAnnRevenge'))
        this._lastBy = ''
      }
      if (f.v === me) this._lastBy = f.k
    }
    this._seen = Math.max(this._seen, d.feedN)
    if (kills > 0) this._fb = true
    this._playAt ||= now
    // Leader Change (not the very first leader - First Blood says that).
    const top = this._top()
    if (top && top !== this._leader) {
      const was = this._leader
      this._leader = top
      if (was && now - this._playAt >= LEAD_QUIET && now - this._leadAt >= LEAD_GAP) {
        this._leadAt = now
        if (d.teams) this._say(t('dmAnnTeamLead', { team: this._teamName(top) }))
        else if (top === me) this._say(t('dmAnnYouLead'))
        else if (was === me) this._say(t('dmAnnLostLead', { name: pm._name(top) }))
        else this._say(t('dmAnnLead', { name: pm._name(top) }))
      }
    }
    // The last 10 seconds (once a round, not in Sudden Death).
    if (!this._last10 && !d.overtime && pm.left > 0 && pm.left <= LAST_S) {
      this._last10 = true
      this._say(t('dmAnnLast10'))
    }
    if (this._queue.length && now >= this._next) {
      this._next = now + ANN_GAP
      this._show(this._queue.shift())
    }
  }

  _show(text) {
    const el = this._el
    el.textContent = text
    el.classList.remove('on')
    void el.offsetWidth // restart the animation
    el.classList.add('on')
    this._speak(text)
  }

  _speak(text) {
    try {
      const ss = window.speechSynthesis
      if (!ss || typeof SpeechSynthesisUtterance === 'undefined' || document.hidden) return
      const st = this.d.s?.bm?.game?.settings || {}
      const vol = ((st.masterVolume ?? 100) / 100) * ((st.sfxVolume ?? 100) / 100)
      if (!(vol > 0)) return
      ss.cancel()
      const u = new SpeechSynthesisUtterance(text)
      u.volume = Math.min(1, vol)
      u.rate = 1.05
      u.pitch = 0.8
      u.lang = VOICE_LANG[st.language] || 'en-US'
      ss.speak(u)
    } catch { /* no voice here */ }
  }

  dispose() {
    try { window.speechSynthesis?.cancel() } catch { /* no voice */ }
    this._el.remove()
  }
}
