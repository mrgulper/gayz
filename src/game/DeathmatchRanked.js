// Ranked Deathmatch (2026-12-02, idea 6 of the second 2026-12-02 list).
// The list gave only the name; "don't ask me to choose", so every choice
// is mine.
//
// Game Mode > Deathmatch has a Match row: Casual (the old way) or Ranked
// (settings.dmRanked). Ranked plays fixed, fair rules wherever it runs:
// Classic mode, 5 minutes, no kill target, power-ups on, the bots' skill
// set by YOUR tier (TIERS[].bots), and a Custom map plays Small Town. Map,
// Time, Weather and your loadout perk stay your pick. Both Deathmatches.
//
// Rank points (RP, careerStats.dmRp) change once a round ends:
// - Free for all: by your place on the board, RP_FIRST for 1st down to
//   RP_LAST for last, evenly in between (rpDelta).
// - Team Deathmatch: RP_TEAM_WIN / RP_TEAM_LOSS, a tie 0.
// Never below 0. Tiers (tierOf): Bronze 0, Silver 200, Gold 500, Platinum
// 900, Diamond 1400, Champion 2000. Also kept: dmBestRp (the highest you
// ever had; Cloud Save takes the higher one) and dmRankedMatches.
// Cloud Save adds up dmRp's changes from two devices (it's a running
// balance, like coins), so it's clamped back to 0..RP_MAX when read.
//
// Online: the host's Ranked pick travels as `rk`; every screen (guests
// too) works out its own player's RP from the synced board and saves it
// on its own device. Nobody can see anyone else's rank (that would need a
// Firestore rules change). Leaving before the end = no change.
//
// Shown: a line under the Match row (your tier + RP + the next tier), the
// end board's "Ranked" line (tier badge, RP, +/- this round, Rank up!),
// a message on a tier change, and your own Profile's stats.
import { t } from './i18n.js'

export const TIERS = [
  { id: 'bronze', min: 0, color: '#cd7f32', bots: 60 },
  { id: 'silver', min: 200, color: '#c9ced6', bots: 80 },
  { id: 'gold', min: 500, color: '#ffd23f', bots: 100 },
  { id: 'platinum', min: 900, color: '#5ee0d0', bots: 125 },
  { id: 'diamond', min: 1400, color: '#7ab8ff', bots: 150 },
  { id: 'champion', min: 2000, color: '#ff5fa2', bots: 175 },
]
export const RP_FIRST = 35
export const RP_LAST = -20
export const RP_TEAM_WIN = 25
export const RP_TEAM_LOSS = -15
export const RP_MAX = 99999
// Ranked's fixed rules.
export const RANKED_ROUND_MIN = 5

const TIER_KEY = { bronze: 'rkBronze', silver: 'rkSilver', gold: 'rkGold', platinum: 'rkPlatinum', diamond: 'rkDiamond', champion: 'rkChampion' }

// A saved number made safe (it comes from storage / Cloud Save).
export function rpOf(career) {
  const n = Math.round(Number(career?.dmRp))
  return Number.isFinite(n) ? Math.max(0, Math.min(RP_MAX, n)) : 0
}

export function tierOf(rp) {
  let out = TIERS[0]
  for (const tr of TIERS) if (rp >= tr.min) out = tr
  return out
}

// The tier after rp's, or null at the top.
export function nextTier(rp) {
  return TIERS.find((tr) => tr.min > rp) || null
}

export function tierName(tr) {
  return t(TIER_KEY[tr.id] || 'rkBronze')
}

// RP for one round. FFA: place 1..total (total >= 2). Teams: won / tie.
export function rpDelta({ teams = false, won = false, tie = false, place = 1, total = 1 } = {}) {
  if (teams) return tie ? 0 : won ? RP_TEAM_WIN : RP_TEAM_LOSS
  if (!(total >= 2)) return 0
  const p = Math.max(1, Math.min(total, Math.round(place)))
  return Math.round(RP_LAST + ((RP_FIRST - RP_LAST) * (total - p)) / (total - 1))
}

// The line under the Match row: "Your rank: Gold · 540 RP · Platinum at 900".
export function rankLine(career) {
  const rp = rpOf(career)
  const tr = tierOf(rp)
  const nx = nextTier(rp)
  const base = t('rkYourRank', { tier: tierName(tr), n: rp })
  return nx ? `${base} · ${t('rkNext', { tier: tierName(nx), n: nx.min })}` : `${base} · ${t('rkTop')}`
}

export class DeathmatchRanked {
  constructor(d) {
    this.d = d
    const pm = d.pm
    // This screen's pick where the game runs; the host's (rk) on a guest.
    this.on = pm.runs ? pm.s?.bm?.game?.settings?.dmRanked === true : false
    this.result = null // { before, after, delta } once a round ends
  }

  get career() {
    return this.d.s?.bm?.game?.careerStats || null
  }

  // The bots' skill (percent of Normal) for my tier.
  botSkill() {
    return tierOf(rpOf(this.career)).bots
  }

  // A new round: the last result goes.
  reset() {
    this.result = null
  }

  // The round just ended (PartyDeathmatch.events, every screen).
  roundOver() {
    if (!this.on) return
    const d = this.d
    const pm = d.pm
    const c = this.career
    if (!c) return
    const me = pm.myId
    let delta
    if (d.teams) {
      if (!pm.myTeam) return
      delta = rpDelta({ teams: true, won: pm._won(), tie: pm.winner === 'tie' })
    } else {
      const rows = d._boardRows()
      const i = rows.findIndex((r) => r.id === me)
      if (i < 0) return
      delta = rpDelta({ place: pm._won() ? 1 : i + 1, total: rows.length })
    }
    const before = rpOf(c)
    const after = Math.max(0, Math.min(RP_MAX, before + delta))
    c.dmRp = after
    c.dmBestRp = Math.max(Math.round(Number(c.dmBestRp)) || 0, after)
    c.dmRankedMatches = (Number(c.dmRankedMatches) || 0) + 1
    d._careerDirty = true
    this.result = { before, after, delta: after - before }
    const was = tierOf(before)
    const now = tierOf(after)
    if (now !== was) {
      const up = now.min > was.min
      d.s._message(t(up ? 'rkUp' : 'rkDown', { tier: tierName(now) }), 4)
    }
  }

  // The end board's Ranked line (an element), or null.
  boardEl() {
    const r = this.result
    if (!this.on || !r) return null
    const tr = tierOf(r.after)
    const el = document.createElement('div')
    el.className = 'dm-rank-line'
    const badge = document.createElement('b')
    badge.className = 'dm-rank-badge'
    badge.style.background = tr.color
    badge.textContent = tierName(tr)
    const txt = document.createElement('span')
    const sign = r.delta > 0 ? `+${r.delta}` : String(r.delta)
    txt.textContent = t('rkBoard', { n: r.after, d: sign })
    el.append(badge, txt)
    const was = tierOf(r.before)
    if (tr !== was) {
      const up = document.createElement('em')
      up.className = tr.min > was.min ? 'dm-rank-up' : 'dm-rank-down'
      up.textContent = t(tr.min > was.min ? 'rkUpShort' : 'rkDownShort')
      el.append(up)
    }
    return el
  }

  boardKey() {
    const r = this.result
    return this.on && r ? `${r.after}:${r.delta}` : ''
  }

  snap() {
    return this.on ? 1 : 0
  }

  apply(v) {
    if (v !== undefined) this.on = v === 1
  }
}

// For tests (the built game can't import a file by path).
DeathmatchRanked.api = { rpDelta, tierOf, nextTier, rpOf, RP_MAX }
