// Captain Pick (2026-12-15, Twenty-first idea list #9): a custom lobby
// rule (LobbyRules `cap`) for the Red vs Blue party modes
// (LOBBY_TEAM_MODES). Instead of random teams, two captains take turns
// picking who's on their team before the first round.
//
// Owned by PartyMode (`party.capPick`, only in a custom lobby with the rule
// on and a mode with teams). Where the round runs (the server's host):
//   - When the first wait runs out, `start` makes the host the Red captain
//     and a random other real player the Blue one (a bot when no one else
//     is there). Everyone else is in the pool.
//   - Captains take turns (Red first). PICK_S seconds a pick; time up = a
//     random pick for them. A bot captain picks after BOT_PICK_S, real
//     players before bots.
//   - Pool empty: the round starts with those teams, and later rounds keep
//     them (whoever joins later goes to the smaller team).
// A guest captain's pick travels as a hit (`cp` + who), like the mode vote.
// The state goes out in the host's sync as `cp` (cleanParty in
// api/_lib/servers.js); the teams so far go out as the usual `tm`.
//
// The card (#cap-card on document.body, z 18 like the other party cards):
// both captains, who each has, and a button per player still to pick -
// tap it, or press its number key. Works the same on phones and in Spectate.
import { t } from './i18n.js'

export const PICK_S = 12
export const BOT_PICK_S = 1.5
const MAX_KEYS = 9

export class CaptainPick {
  constructor(party) {
    this.p = party
    this.on = false // picking right now
    this.done = false // picked once: later rounds keep these teams
    this.caps = { r: '', b: '' }
    this.turn = 'r'
    this.left = 0
    this.pool = []
    this.picks = new Map() // id -> 'r' | 'b' (captains too)
    this._el = null
    this._key = null
    this._drawn = ''
  }

  // --- where the round runs ---

  // The first wait ran out: true when picking starts (the round waits).
  start(people) {
    if (this.done || this.on) return false
    const p = this.p
    const me = p.myId
    const others = people.filter((x) => x.id !== me)
    if (others.length < 2) return false
    const real = others.filter((x) => !x.bot)
    const blue = (real.length ? real : others)[Math.floor(Math.random() * (real.length || others.length))].id
    this.caps = { r: me, b: blue }
    this.picks = new Map([[me, 'r'], [blue, 'b']])
    this.pool = others.filter((x) => x.id !== blue).map((x) => x.id)
    this.turn = 'r'
    this.left = PICK_S
    this.on = true
    this._toTeams()
    p.s._message?.(t('capStart', { r: p._name(me), b: p._name(blue) }), 4)
    return true
  }

  // Every frame while picking.
  run(people, dt) {
    if (!this.on) return
    const ids = new Set(people.map((x) => x.id))
    // Who left isn't picked; who joined joins the pool.
    this.pool = this.pool.filter((id) => ids.has(id))
    for (const x of people) if (!this.picks.has(x.id) && !this.pool.includes(x.id)) this.pool.push(x.id)
    for (const id of [...this.picks.keys()]) if (!ids.has(id) && id !== this.caps.r && id !== this.caps.b) this.picks.delete(id)
    if (!this.pool.length) return this._finish()
    this.left -= dt
    const cap = this.caps[this.turn]
    const auto = !ids.has(cap) || this.p.bots.has(cap)
    if (this.left <= 0 || (auto && PICK_S - this.left >= BOT_PICK_S)) this._take(this._autoPick(people))
  }

  // Real players first, then bots - at random.
  _autoPick(people) {
    const real = this.pool.filter((id) => !people.find((x) => x.id === id)?.bot)
    const from = real.length ? real : this.pool
    return from[Math.floor(Math.random() * from.length)]
  }

  _take(id) {
    if (!this.on || !this.pool.includes(id)) return
    this.picks.set(id, this.turn)
    this.pool = this.pool.filter((x) => x !== id)
    this.turn = this.turn === 'r' ? 'b' : 'r'
    this.left = PICK_S
    this._toTeams()
    if (!this.pool.length) this._finish()
  }

  _finish() {
    this.on = false
    this.done = true
    this.p.s._message?.(t('capDone'), 3)
    this.p._begin()
  }

  _toTeams() {
    this.p.teams = new Map(this.picks)
  }

  // The teams a new round starts with (PartyMode._begin): the picks still
  // here, then everyone else on the smaller team.
  teamsFor(ids) {
    const out = new Map()
    for (const id of ids) if (this.picks.has(id)) out.set(id, this.picks.get(id))
    for (const id of ids) {
      if (out.has(id)) continue
      let r = 0
      for (const v of out.values()) if (v === 'r') r++
      const tm = r <= out.size - r ? 'r' : 'b'
      out.set(id, tm)
      this.picks.set(id, tm)
    }
    return out
  }

  // A guest captain's pick (PartyMode.remoteHit, `cp` + who).
  remote(h) {
    if (!this.on || !this.p.runs) return
    if (String(h.by || '') !== this.caps[this.turn]) return
    this._take(String(h.id).slice(2))
  }

  // --- everyone ---

  // My tap or key: only on my turn.
  pick(id) {
    if (!this.on || this.caps[this.turn] !== this.p.myId || !this.pool.includes(id)) return
    if (this.p.runs) this._take(id)
    else {
      this.p.s.net?.queueHit(`cp${id}`, 0)
      this._sent = id
    }
  }

  snap() {
    if (!this.on) return null
    const o = (id) => this.p._out(id)
    return { r: o(this.caps.r), b: o(this.caps.b), tu: this.turn, t: +this.left.toFixed(1), po: this.pool.map(o) }
  }

  apply(d) {
    if (this.p.runs) return
    if (!d || typeof d !== 'object') {
      if (this.on) this.done = true
      this.on = false
      return
    }
    this.on = true
    this.caps = { r: String(d.r || ''), b: String(d.b || '') }
    if (this.turn !== d.tu) this._sent = ''
    this.turn = d.tu === 'b' ? 'b' : 'r'
    this.left = Number(d.t) || 0
    this.pool = [].concat(d.po || []).map(String).filter((id) => id !== this._sent)
    this.picks = new Map(this.p.teams)
  }

  hud() {
    const cap = this.caps[this.turn]
    return cap === this.p.myId ? t('capHudYou', { n: Math.ceil(this.left) }) : t('capHudThem', { name: this.p._name(cap), n: Math.ceil(this.left) })
  }

  // --- the card ---

  render() {
    if (!this.on || this.p.phase !== 'wait') return this._close()
    if (!this._el) {
      const el = document.createElement('div')
      el.id = 'cap-card'
      el.innerHTML = '<div class="cap-title"></div><div class="cap-teams"><div class="cap-team cap-r"></div><div class="cap-team cap-b"></div></div><div class="cap-pool"></div>'
      el.addEventListener('pointerdown', (e) => {
        const b = e.target.closest('button[data-id]')
        if (!b) return
        e.preventDefault()
        this.pick(b.dataset.id)
      })
      document.body.appendChild(el)
      // The small pills (raffle, fuel...) sit under the card: hidden while it's up.
      document.body.classList.add('cap-picking')
      this._el = el
      this._key = (e) => {
        if (!this._mine()) return
        const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
        if (!m) return
        const id = this.pool[Number(m[1]) - 1]
        if (!id) return
        e.preventDefault()
        e.stopPropagation()
        this.pick(id)
      }
      window.addEventListener('keydown', this._key, true)
    }
    const mine = this._mine()
    const key = JSON.stringify([this.caps, this.turn, Math.ceil(this.left), this.pool, [...this.picks], mine])
    if (key === this._drawn) return
    this._drawn = key
    const el = this._el
    el.classList.toggle('mine', mine)
    el.querySelector('.cap-title').textContent = this.hud()
    for (const tm of ['r', 'b']) {
      const box = el.querySelector(`.cap-${tm}`)
      box.textContent = ''
      const head = document.createElement('div')
      head.className = 'cap-head'
      head.textContent = `${t(tm === 'r' ? 'partyRed' : 'partyBlue')} · ${t('capCaptain', { name: this.p._name(this.caps[tm]) })}`
      box.appendChild(head)
      const names = document.createElement('div')
      names.className = 'cap-names'
      names.textContent = [...this.picks].filter(([id, v]) => v === tm && id !== this.caps[tm]).map(([id]) => this.p._name(id)).join(', ') || '-'
      box.appendChild(names)
    }
    const pool = el.querySelector('.cap-pool')
    pool.textContent = ''
    this.pool.forEach((id, i) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.dataset.id = id
      b.disabled = !mine
      if (i < MAX_KEYS) {
        const k = document.createElement('span')
        k.className = 'cap-key'
        k.textContent = String(i + 1)
        b.appendChild(k)
      }
      b.appendChild(document.createTextNode(this.p._name(id)))
      pool.appendChild(b)
    })
  }

  _mine() {
    return this.on && this.caps[this.turn] === this.p.myId
  }

  _close() {
    if (!this._el) return
    this._el.remove()
    this._el = null
    this._drawn = ''
    document.body.classList.remove('cap-picking')
    window.removeEventListener('keydown', this._key, true)
  }

  dispose() {
    this._close()
  }
}
