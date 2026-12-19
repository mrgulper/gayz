// Bonus Reroll (2026-12-19, twenty-third idea list #3 - docs/notes/
// map-and-world/idea-list-batches.md): the Gun Bench (the inventory's
// Crafting tab, PlayCrafting.js) also swaps a rolled gun's bonus line.
//
// One row per rolled gun you carry: pay in-game coins and its bonus
// becomes another one the gun can have - never the same one again, and
// the tier (Rare / Epic / Legendary) stays. Cursed guns are left alone
// (their catch is the point), and so are games where coins can't buy
// things (ironMode). Follows Settings > Confirm Purchases: a dear one
// needs a second tap. Every number is a guess.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { PLAY_WEAPONS } from './PlayWeapons.js'
import { needsBuyConfirm } from './GameplayAssist.js'
import { ROLLS, isCursed, rollLine, rollsAllowed } from './RolledGuns.js'

export const REROLL_COSTS = [50, 100, 200] // Rare, Epic, Legendary
const SURE_MS = 3000

export const rerollCost = (r) => REROLL_COSTS[r.t - 1]

// The other bonus lines this gun could get.
const others = (it) => Object.keys(ROLLS).filter((k) => k !== it.r.s && ROLLS[k].fits(PLAY_WEAPONS[it.id]))

const canReroll = (inv) => rollsAllowed(inv.s) && !inv.s.cfg?.ironMode
const rolled = (it) => it?.kind === 'gun' && !!it.r && !isCursed(it.r) && !!PLAY_WEAPONS[it.id]
const isSure = (inv, where) => inv._rerollSure?.where === where && performance.now() < inv._rerollSure.until

// The rows under the merge ones (PlayCrafting.html).
export function rerollHtml(inv) {
  if (!canReroll(inv)) return ''
  const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
  const rows = []
  for (const name of ['hotbar', 'grid']) {
    inv[name].forEach((it, i) => {
      if (!rolled(it) || !others(it).length) return
      const where = `${name}:${i}`
      const cost = rerollCost(it.r)
      const ok = inv.s.coins >= cost
      const icon = inv._icon({ kind: 'gun', id: it.id })
      rows.push(`<div class="craft-row reroll-row${ok ? ' ready' : ''}">
      <div class="inv-slot craft-icon rolled t${it.r.t}">${icon ? `<img src="${icon}" alt="" draggable="false">` : ''}</div>
      <div class="craft-text"><b>${esc(t('rerollTitle', { gun: inv._label(it) }))}</b><div class="craft-needs"><span>${esc(t('rerollNow', { line: rollLine(it.r) }))}</span><span class="craft-need${ok ? ' ok' : ''}">${esc(t('rerollCost', { n: cost }))}</span></div></div>
      <button type="button" class="craft-btn" data-reroll="${where}"${ok ? '' : ' disabled'}>${t(isSure(inv, where) ? 'rerollSure' : 'rerollBtn')}</button>
    </div>`)
    })
  }
  return rows.join('')
}

// Swaps the bonus of the gun at `where` ("hotbar:2"). -> true if the rows
// need drawing again (swapped, or waiting for the second tap).
export function rerollGun(inv, where, rand = Math.random) {
  const s = inv.s
  const [name, i] = String(where).split(':')
  const it = name === 'hotbar' || name === 'grid' ? inv[name][Number(i)] : null
  if (!canReroll(inv) || !rolled(it)) return false
  const lines = others(it)
  const cost = rerollCost(it.r)
  if (!lines.length || s.coins < cost) return false
  if (needsBuyConfirm(s.bm.game?.settings, cost) && !isSure(inv, where)) {
    inv._rerollSure = { where, until: performance.now() + SURE_MS }
    clearTimeout(inv._rerollTimer)
    inv._rerollTimer = setTimeout(() => inv.render(), SURE_MS + 50)
    return true
  }
  inv._rerollSure = null
  clearTimeout(inv._rerollTimer)
  s.coins -= cost
  s._coinStat?.('campOut', 'upgrades', cost)
  // A new roll object, so the cached stats are worked out again.
  it.r = { s: lines[Math.floor(rand() * lines.length)], t: it.r.t }
  // The gun in hand lost a bigger magazine: the extra bullets go back in
  // the spare ones.
  const full = s.magSize()
  if (Number.isFinite(full) && s.mag > full) {
    s.reserve += s.mag - full
    s.mag = full
  }
  try { audioEngine.playUi?.('buy') } catch { /* no audio */ }
  s._message(t('rerollDone', { gun: inv._label(it), line: rollLine(it.r) }), 4)
  inv.renderHotbar()
  s._renderHud?.()
  return true
}
