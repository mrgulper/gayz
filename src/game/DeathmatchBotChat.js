// Deathmatch bot chat (2026-11-29, batch 12, Gaymi: "in the kill feed").
// Now and then a bot says a short line after a kill - a brag when it got
// one (WIN_SHARE of its kills), a moan when it was killed (LOSE_SHARE),
// always a line when it got revenge. At most one line every GAP s, shown
// in the kill feed for SHOW_S s ("Bot Rex: lucky shot").
//
// The host picks the lines (`onKill`) and sends them in the sync (`bn`,
// `bc` = "n,id,line;..."); every screen shows them. Lines are i18n keys
// (dmBotWin1.., dmBotLose1.., dmBotRevenge1..), so each screen reads them
// in its own language. Numbers are guesses.
import { t } from './i18n.js'

const WIN = ['dmBotWin1', 'dmBotWin2', 'dmBotWin3', 'dmBotWin4', 'dmBotWin5', 'dmBotWin6', 'dmBotWin7', 'dmBotWin8']
const LOSE = ['dmBotLose1', 'dmBotLose2', 'dmBotLose3', 'dmBotLose4', 'dmBotLose5', 'dmBotLose6', 'dmBotLose7', 'dmBotLose8']
const REVENGE = ['dmBotRevenge1', 'dmBotRevenge2', 'dmBotRevenge3']
export const BOT_LINES = [...WIN, ...LOSE, ...REVENGE]
const WIN_SHARE = 0.33
const LOSE_SHARE = 0.25
const GAP = 4
const SHOW_S = 6
const MAX = 3

const pick = (list) => BOT_LINES.indexOf(list[Math.floor(Math.random() * list.length)])

export class DeathmatchBotChat {
  constructor(d) {
    this.d = d
    this.lines = [] // { n, id, k (BOT_LINES index) }
    this.n = 0
    this._at = new Map() // line n -> when this screen first had it
    this._lastAt = -99
    this._lastKiller = {} // bot id -> who killed it last (host)
  }

  reset() {
    this.lines = []
    this._lastKiller = {}
  }

  // Host: `by` killed `id`.
  onKill(id, by) {
    const d = this.d
    const now = d._clock
    const revenge = d._isBot(by) && this._lastKiller[by] === id
    if (d._isBot(id)) this._lastKiller[id] = by
    if (revenge) delete this._lastKiller[by]
    if (now - this._lastAt < GAP) return
    let line = null
    let who = ''
    if (revenge) {
      line = pick(REVENGE)
      who = by
    } else if (d._isBot(by) && Math.random() < WIN_SHARE) {
      line = pick(WIN)
      who = by
    } else if (d._isBot(id) && Math.random() < LOSE_SHARE) {
      line = pick(LOSE)
      who = id
    }
    if (line === null || line < 0) return
    this._lastAt = now
    this.lines.push({ n: ++this.n, id: who, k: line })
    this.lines = this.lines.slice(-MAX)
  }

  rename(from, to) {
    for (const l of this.lines) if (l.id === from) l.id = to
  }

  // The lines to show in the feed right now.
  feedNews() {
    if (this.d.pm.phase !== 'play') return []
    const now = performance.now()
    for (const l of this.lines) if (!this._at.has(l.n)) this._at.set(l.n, now)
    if (this._at.size > 40) for (const n of [...this._at.keys()]) if (!this.lines.some((l) => l.n === n)) this._at.delete(n)
    return this.lines.filter((l) => now - this._at.get(l.n) < SHOW_S * 1000)
  }

  text(l) {
    return `${this.d.pm._name(l.id)}: ${t(BOT_LINES[l.k])}`
  }

  snap(out) {
    return { bn: this.n, bc: this.lines.map((l) => `${l.n},${out(l.id)},${l.k}`).join(';') }
  }

  apply(d, ok) {
    if (!d || typeof d !== 'object') return
    if (Number.isFinite(d.bn)) this.n = d.bn
    if (typeof d.bc === 'string') {
      this.lines = (d.bc ? d.bc.split(';') : []).map((s) => s.split(',')).filter((p) => p.length === 3 && ok(p[1]) && BOT_LINES[+p[2]]).map(([n, id, k]) => ({ n: +n, id, k: +k })).slice(-MAX)
    }
  }
}
