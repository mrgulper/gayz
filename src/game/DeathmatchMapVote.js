// Map vote (2026-11-28, Deathmatch batch 8, Gaymi's pick: the map just
// played + 2 random). Owned by PartyDeathmatch (`dm.mapVote`), works the
// same in Team Deathmatch. When a round ends, three maps show under the
// scoreboard: "<map> again" and two other named maps (Custom only shows
// when it's the map being played). Tap one or press 1-3; bots vote at
// random times after the Final Kill Cam. When the end screen runs out the
// most votes wins (a tie = a random pick among the tied) and the next
// round is built on it (PartyModes asks ext.endRun / ext.voteOn /
// ext.endDone).
//
// Whoever runs the round keeps the votes; a guest's vote travels as a hit
// `dv:<index in MAP_IDS>`, the options + counts go out in the sync as `mv`
// (three MAP_IDS indexes, then three counts) - like PartyVote.js.
import { t } from './i18n.js'
import { DM_MAPS } from './DeathmatchMaps.js'
import { CUSTOM_MAP } from './DeathmatchCustom.js'

export const MAP_VOTE_S = 12
export const MAP_IDS = [...Object.keys(DM_MAPS), CUSTOM_MAP]

export class DeathmatchMapVote {
  constructor(dm, botFrom = 4) {
    this.dm = dm
    this.botFrom = botFrom // bots wait this long (the Final Kill Cam)
    this.opts = [] // three map ids
    this.counts = [0, 0, 0]
    this.picks = new Map() // id -> 0-2 (where it runs)
    this.mine = -1
    this._for = -1
    this._botAt = new Map()
    this._t = 0
    this._el = null
    this._key = null
  }

  get pm() {
    return this.dm.pm
  }

  get on() {
    return this.pm.phase === 'end' && this.opts.length === 3
  }

  // Where it runs: the round just ended - three maps.
  start() {
    const pm = this.pm
    this._for = pm.round
    this.picks.clear()
    this.mine = -1
    this._t = 0
    const cur = this.dm.mapId
    const others = Object.keys(DM_MAPS).filter((k) => k !== cur).sort(() => Math.random() - 0.5).slice(0, 2)
    this.opts = [cur, ...others]
    const span = Math.max(1, MAP_VOTE_S - this.botFrom - 2)
    this._botAt = new Map([...pm.bots.keys()].map((id) => [id, this.botFrom + Math.random() * span]))
    this._count()
  }

  // Where it runs, every frame of the end screen.
  run(dt) {
    if (this._for !== this.pm.round) this.start()
    if (!this.on) return
    this._t += dt
    for (const [id, at] of this._botAt) {
      if (this._t < at || this.picks.has(id)) continue
      this.picks.set(id, Math.floor(Math.random() * 3))
      this._count()
    }
  }

  pick(slot) {
    if (!this.on || slot < 0 || slot > 2) return
    this.mine = slot
    if (this.pm.runs) {
      this.picks.set(this.pm.myId, slot)
      this._count()
    } else this.dm.s.net?.queueHit(`dv:${MAP_IDS.indexOf(this.opts[slot])}`, 0)
    this.render()
  }

  // A guest's vote (PartyDeathmatch.remoteHit).
  remote(h) {
    if (!this.on || !this.pm.runs || !h.by) return
    const slot = this.opts.indexOf(MAP_IDS[Number(String(h.id).slice(3))])
    if (slot < 0) return
    this.picks.set(String(h.by), slot)
    this._count()
  }

  _count() {
    this.counts = [0, 0, 0]
    for (const slot of this.picks.values()) this.counts[slot]++
  }

  // The map the next round plays (where it runs).
  winner() {
    if (!this.on) return this.dm.mapId
    const most = Math.max(...this.counts)
    const tied = this.opts.filter((_, i) => this.counts[i] === most)
    return tied[Math.floor(Math.random() * tied.length)]
  }

  // The end screen ran out (where it runs): play the winner.
  done() {
    const w = this.winner()
    this.opts = []
    this._close()
    return w
  }

  snap() {
    return this.on ? [...this.opts.map((k) => MAP_IDS.indexOf(k)), ...this.counts] : []
  }

  apply(a) {
    if (this.pm.runs) return
    const opts = Array.isArray(a) && a.length === 6 ? a.slice(0, 3).map((i) => MAP_IDS[i]) : []
    if (opts.length !== 3 || !opts.every(Boolean)) {
      this.opts = []
      return
    }
    // A new vote: my old pick doesn't count.
    if (this._for !== this.pm.round || opts.join() !== this.opts.join()) this.mine = -1
    this._for = this.pm.round
    this.opts = opts
    this.counts = a.slice(3).map((n) => Math.max(0, Math.round(Number(n) || 0)))
  }

  _mapName(id) {
    if (id === CUSTOM_MAP) return id === this.dm.mapId ? this.dm.mapName() : t('dmMapCustom')
    return t(DM_MAPS[id]?.key || 'dmMapSmallTown')
  }

  // The box (PartyDeathmatch puts it under the scoreboard), or null.
  // show: false while the Final Kill Cam plays.
  render(show = true) {
    if (!this.on || !show) {
      this._close()
      return null
    }
    if (!this._el) {
      // Shares the mode vote's look (#party-vote; the two never show at once).
      const el = document.createElement('div')
      el.id = 'party-vote'
      el.className = 'dm-map-vote'
      const title = document.createElement('div')
      title.className = 'party-vote-title'
      title.textContent = t('dmMapVoteTitle')
      el.appendChild(title)
      const row = document.createElement('div')
      row.className = 'party-vote-row'
      for (let i = 0; i < 3; i++) {
        const b = document.createElement('button')
        b.type = 'button'
        b.dataset.slot = String(i)
        b.innerHTML = '<span class="party-vote-key"></span><span class="party-vote-name"></span><span class="party-vote-count"></span>'
        b.querySelector('.party-vote-key').textContent = String(i + 1)
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault()
          this.pick(i)
        })
        row.appendChild(b)
      }
      el.appendChild(row)
      this._el = el
      this._key = (e) => {
        const m = /^(?:Digit|Numpad)([1-3])$/.exec(e.code)
        if (!m) return
        e.preventDefault()
        e.stopPropagation()
        this.pick(Number(m[1]) - 1)
      }
      window.addEventListener('keydown', this._key, true)
    }
    this._el.querySelectorAll('button').forEach((b, i) => {
      const name = i === 0 ? t('partyVoteAgain', { mode: this._mapName(this.opts[i]) }) : this._mapName(this.opts[i])
      const nameEl = b.querySelector('.party-vote-name')
      if (nameEl.textContent !== name) nameEl.textContent = name
      b.querySelector('.party-vote-count').textContent = t('partyVoteCount', { n: this.counts[i] || 0 })
      b.classList.toggle('on', this.mine === i)
    })
    return this._el
  }

  _close() {
    if (!this._el) return
    this._el.remove()
    this._el = null
    window.removeEventListener('keydown', this._key, true)
  }

  dispose() {
    this._close()
  }
}
