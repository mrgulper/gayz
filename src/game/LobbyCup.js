// Lobby Cup (2026-12-19, twenty-second idea list #10): a custom lobby rule
// (LobbyRules `cup` = how many rounds, `cupm` = the modes after the first).
// Several party modes in a row, points after each round, one cup winner.
// Then a new cup starts.
//
// Owned by BuildSurvival (`s.cup`): it outlives the PartyMode, which is a
// new one for every mode. Uses the same swap as the end-of-round mode vote
// (PartyMode.switchTo -> BuildSurvival.switchPartyMode), which a cup
// replaces. Where the round runs (the host):
//   - The round ends: `score` gives the winner(s) PTS[0] points. In modes
//     where everyone has their own score, second and third place get PTS[1]
//     and PTS[2]. A tie gives TIE_PTS to whoever shared first place.
//   - After the last round the most points wins (same points: more in the
//     last round, then more rounds won, then a real player before a bot).
//   - `next` says which mode comes after the end screen.
// Goes out with the party's state (`cu`, cleanCup in api/_lib/servers.js),
// so a new host carries on from the same standings. Who drops out and comes
// back under the same nickname keeps their points (Handicaps.cameBack).
//
// The card (#cup-card, same spot as the mode vote) shows the standings on
// the end screen, what's next and the cup's winner, who gets
// COINS_PER_ROUND coins a round (easy rules less).
import { t } from './i18n.js'
import { LOBBY_CUP_MODES } from './LobbyRules.js'
import { PARTY_MODES, PARTY_SERVER_MODES } from './PartyModes.js'
import { modeName } from './PartyVote.js'
import { modeOff } from './PausedModes.js'
import { cameBack } from './Handicaps.js'
import { saveShopProgress } from './Game.js'
import { audioEngine } from './Audio.js'

export const PTS = [5, 3, 1]
export const TIE_PTS = 3
export const COINS_PER_ROUND = 20
export const CUP_END_S = 10
export const CUP_FINAL_S = 14
const ROWS = 5

const kindOf = (code) => Object.keys(PARTY_SERVER_MODES).find((k) => PARTY_SERVER_MODES[k] === code)

// A cup only where the lobby has one and its mode can be in it.
export function makeCup(surv) {
  const rounds = surv.net && surv.party ? surv.lobbyRules?.cup : 0
  return rounds && LOBBY_CUP_MODES.includes(PARTY_SERVER_MODES[surv.party.kind]) ? new LobbyCup(surv, rounds, surv.lobbyRules.cupm) : null
}

export class LobbyCup {
  constructor(surv, rounds, picks = '') {
    this.s = surv
    this.rounds = rounds
    this.picks = picks
    this.n = 1 // which cup
    this.i = 0 // which round of it (from 0)
    this.plan = this._plan(surv.party.kind)
    this.pts = {} // id -> points
    this.wins = {} // id -> rounds won
    this.gain = {} // id -> points from the round just over
    this.scored = false
    this.final = false
    this.winner = ''
    this._names = new Map()
    this._paidFor = 0
    this._el = null
    this._drawn = ''
  }

  // The modes in order: the lobby's own first, then the host's picks, a
  // surprise (one not used yet) where there's none.
  _plan(first) {
    const picks = this.picks ? this.picks.split(',') : []
    const out = [first]
    for (let i = 1; i < this.rounds; i++) {
      const k = kindOf(picks[i - 1])
      out.push(k && !modeOff(k) ? k : '')
    }
    const left = LOBBY_CUP_MODES.map(kindOf).filter((k) => !out.includes(k)).sort(() => Math.random() - 0.5)
      // (Paused modes last: they come up only when nothing else is left.)
      .sort((a, b) => modeOff(b) - modeOff(a))
    return out.map((k) => k || left.pop())
  }

  // --- where the round runs ---

  // Every frame of the end screen: true the first time (the points go in).
  score(people) {
    if (this.scored) return false
    this._adopt()
    this.scored = true
    this.gain = this._gains(people)
    for (const [id, n] of Object.entries(this.gain)) {
      this.pts[id] = (this.pts[id] || 0) + n
      if (n === PTS[0]) this.wins[id] = (this.wins[id] || 0) + 1
    }
    if (this.i >= this.plan.length - 1) {
      this.final = true
      const top = this.standings(people)[0]
      this.winner = top?.pts ? top.id : ''
    }
    return true
  }

  _gains(people) {
    const p = this.s.party
    const ids = people.map((x) => x.id)
    const out = {}
    const own = p.ownScores
    const pts = (id) => Number(p.score[id]) || 0
    if (p.winner === 'tie') {
      // Teams: nobody was better. Own scores: whoever shared the top.
      const top = own ? Math.max(0, ...ids.map(pts)) : 0
      const shared = p.tied || []
      for (const id of ids) if (own ? (shared.length ? shared.includes(id) : top > 0 && pts(id) === top) : p.teams.has(id)) out[id] = TIE_PTS
      return out
    }
    const won = ids.filter((id) => p._won(id))
    for (const id of won) out[id] = PTS[0]
    // Second and third, when the score really says who was best (some
    // modes are won another way).
    if (own && won.length === 1 && ids.every((id) => pts(id) <= pts(won[0]))) {
      const rest = ids.filter((id) => id !== won[0] && pts(id) > 0)
      for (const id of rest) {
        const place = 1 + rest.filter((o) => pts(o) > pts(id)).length
        if (PTS[place]) out[id] = PTS[place]
      }
    }
    return out
  }

  // The mode after this end screen.
  next() {
    if (this.final) {
      this.n++
      this.i = 0
      this.plan = this._plan(this.plan[0])
      this.pts = {}
      this.wins = {}
      this.final = false
      this.winner = ''
    } else this.i++
    this.gain = {}
    this.scored = false
    return this.plan[this.i]
  }

  _adopt() {
    const net = this.s.net
    if (!net) return
    for (const [old, id] of cameBack(net, this._names, (x) => !!this.pts[x])) {
      for (const list of [this.pts, this.wins]) {
        if (!list[old]) continue
        list[id] = (list[id] || 0) + list[old]
        delete list[old]
      }
    }
  }

  // --- everyone ---

  // Who's here, best first.
  standings(people = this.s.party._people()) {
    const n = (o, id) => o[id] || 0
    return people
      .map((x) => ({ id: x.id, bot: !!x.bot, pts: n(this.pts, x.id), gain: n(this.gain, x.id), wins: n(this.wins, x.id) }))
      .sort((a, b) => b.pts - a.pts || b.gain - a.gain || b.wins - a.wins || a.bot - b.bot)
  }

  // Every frame, every screen.
  update() {
    // My own id changes when I drop out and get back in.
    const me = this.s.net?.playerId
    if (me && this._me && me !== this._me) {
      for (const list of [this.pts, this.wins, this.gain]) {
        if (list[this._me]) list[me] = list[this._me]
        delete list[this._me]
      }
      if (this.winner === this._me) this.winner = me
    }
    this._me = me
    if (this.s.party.runs) this._adopt()
    else if (this.s.net) cameBack(this.s.net, this._names, () => false) // (ready to take over)
    if (this.final && this._paidFor !== this.n) {
      this._paidFor = this.n
      if (this.winner && this.winner === this.s.party.myId) this._pay()
    }
    this._render()
  }

  get prize() {
    return Math.max(1, Math.round(this.plan.length * COINS_PER_ROUND * (this.s.rewardMult ?? 1)))
  }

  _pay() {
    const game = this.s.bm.game
    if (game) {
      game.coins = (game.coins || 0) + this.prize
      game._playStats?.countCoins?.('bankIn', 'wins', this.prize)
      saveShopProgress(game)
      game._renderCurrencyBar?.()
    }
    try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
  }

  // At the front of the line at the top of the screen.
  hud() {
    return t('cupHud', { r: this.i + 1, n: this.plan.length, p: this.pts[this.s.party.myId] || 0 })
  }

  snap() {
    const out = (o) => Object.fromEntries(Object.entries(o).map(([id, n]) => [this.s.party._out(id), n]))
    return { n: this.n, i: this.i, m: this.plan.map((k) => PARTY_MODES.indexOf(k)), p: out(this.pts), v: out(this.wins), g: out(this.gain), s: this.scored ? 1 : 0, f: this.final ? 1 : 0, w: this.s.party._out(this.winner) }
  }

  apply(d) {
    if (!d || typeof d !== 'object') return
    const nums = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, n]) => Number.isFinite(n)))
    const plan = [].concat(d.m || []).map((i) => PARTY_MODES[i])
    if (!plan.length || !plan.every((k) => LOBBY_CUP_MODES.includes(PARTY_SERVER_MODES[k]))) return
    this.plan = plan
    this.n = Number(d.n) || 1
    this.i = Math.max(0, Math.min(plan.length - 1, Number(d.i) || 0))
    this.pts = nums(d.p)
    this.wins = nums(d.v)
    this.gain = nums(d.g)
    this.scored = !!d.s
    this.final = !!d.f
    this.winner = typeof d.w === 'string' ? d.w : ''
  }

  // --- the card ---

  _render() {
    const p = this.s.party
    if (p.phase !== 'end' || !this.scored) return this._close()
    if (!this._el) {
      this._el = document.createElement('div')
      this._el.id = 'cup-card'
      this._el.setAttribute('role', 'status')
      document.body.appendChild(this._el)
      this._drawn = ''
    }
    const all = this.standings().map((r, i) => ({ ...r, place: i + 1 }))
    const me = p.myId
    const rows = all.slice(0, ROWS)
    // Always my own line too.
    const mine = all.find((r) => r.id === me)
    if (mine && !rows.includes(mine)) rows[ROWS - 1] = mine
    const won = this.winner && this.winner === me
    const title = !this.final ? t('cupTitle', { r: this.i + 1, n: this.plan.length }) : won ? t('cupYouWin') : this.winner ? t('cupWinner', { name: p._name(this.winner) }) : t('cupNobody')
    const foot = !this.final ? t('cupNext', { mode: modeName(this.plan[this.i + 1]) }) : won ? t('cupPrize', { n: this.prize }) : t('cupAgain')
    const lines = rows.map((r) => [String(r.place), p._name(r.id), r.gain ? `+${r.gain}` : '', t('cupPts', { n: r.pts }), r.id === me])
    const key = JSON.stringify([title, foot, lines])
    if (key === this._drawn) return
    this._drawn = key
    const el = (cls, text = '') => Object.assign(document.createElement('div'), { className: cls, textContent: text })
    this._el.textContent = ''
    this._el.classList.toggle('final', this.final)
    const list = el('cup-rows')
    for (const [place, name, gain, pts, isMe] of lines) {
      const row = el(isMe ? 'cup-row me' : 'cup-row')
      row.append(el('cup-place', place), el('cup-name', name), el('cup-gain', gain), el('cup-pts', pts))
      list.append(row)
    }
    this._el.append(el('cup-title', title), list, el('cup-foot', foot))
  }

  _close() {
    this._el?.remove()
    this._el = null
  }

  dispose() {
    this._close()
  }
}
