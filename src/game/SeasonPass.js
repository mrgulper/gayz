// Season Pass (free) (2026-12-02, second idea list #7). The list gave only
// the name and "don't ask me to choose", so every choice is mine.
//
// One season a month (the same Los Angeles month as the clan board,
// Xp.clanMonthKey), named after that month's picture theme ("Winter
// Wonderland Season"). Every bit of XP a finished game gives (ProgressUI
// _onPlayEvent, after the Double XP switch) also fills the pass: TIER_XP
// a tier, TIERS tiers. Each tier reached can be claimed on Quests > Season
// Pass for its coins (more each tier), gems on every 5th, and the last one
// also pays FINAL_COINS and keeps a badge for that season (BADGES_KEPT).
// It is free: nothing to buy, no paid lane.
//
// Tiers reached but not claimed when the month ends are paid out on the
// next visit (settleOldSeason), so nothing earned is ever lost.
//
// Saved in localStorage (SEASON_KEY), so Cloud Save carries it; read back
// as untrusted. All numbers are a guess.
import { clanMonthKey, daysUntilClanReset } from './Xp.js'
import { TIERS, TIER_XP, SEASON_RE, tierReward, tierRarity, tierOf, loadSeason, saveSeason, readyTiers, claimTiers, rollSeason } from './SeasonPassCore.js'
import { MONTH_THEMES } from './MonthThemes.js'
import { SKIN_RARITIES } from './InventorySkins.js'
import { _escapeHtml, saveShopProgress } from './Game.js'
import { rewardMult } from './LiveConfig.js'
import { t } from './i18n.js'

// 'Winter Wonderland Season' for '2026-12'.
export function seasonName(season) {
  const m = SEASON_RE.test(season || '') ? Number(season.slice(5, 7)) : 1
  return t('spSeasonName', { name: t(MONTH_THEMES[m - 1].nameKey) })
}

// --- Game side ---------------------------------------------------------

function pay(game, coins, gems) {
  if (coins) {
    game.coins += coins
    game._playStats?.countCoins?.('bankIn', 'rewards', coins)
  }
  if (gems) game.gems = (game.gems || 0) + gems
  saveShopProgress(game)
  game._renderCurrencyBar?.()
}

// Page load: pays out an old month, tells me once.
export function settleOldSeason(game) {
  const d = loadSeason()
  const rolled = rollSeason(d)
  if (!rolled) return
  saveSeason(d)
  if (rolled.coins || rolled.gems) {
    pay(game, rolled.coins, rolled.gems)
    game._showHomepageToast?.(t('spOldPaid', { name: seasonName(rolled.old), coins: rolled.coins, gems: rolled.gems }))
  }
  game._updateQuestsDot?.()
}

// A finished game's XP. Returns { before, after } tiers.
export function addSeasonXp(game, xp) {
  const d = loadSeason()
  const rolled = rollSeason(d)
  if (rolled && (rolled.coins || rolled.gems)) pay(game, rolled.coins, rolled.gems)
  const before = tierOf(d.xp)
  d.xp += Math.max(0, Math.floor(Number(xp) || 0))
  saveSeason(d)
  return { before, after: tierOf(d.xp) }
}

export const seasonReadyCount = () => {
  const d = loadSeason()
  return d.season === clanMonthKey() ? readyTiers(d).length : 0
}

export function claimSeason(game, tiers) {
  const d = loadSeason()
  if (rollSeason(d)) {
    saveSeason(d)
    return renderSeasonPass(game)
  }
  const m = rewardMult()
  const got = claimTiers(d, tiers)
  if (!got.coins && !got.gems) return
  saveSeason(d)
  pay(game, got.coins * m, got.gems)
  game._showHomepageToast?.(got.gems ? t('spClaimedGems', { coins: got.coins * m, gems: got.gems }) : t('spClaimed', { coins: got.coins * m }))
  renderSeasonPass(game)
  game._updateQuestsDot?.()
}

function rewardText(r) {
  const bits = [t('spCoins', { n: r.coins.toLocaleString() })]
  if (r.gems) bits.push(t('spGems', { n: r.gems }))
  if (r.badge) bits.push(t('spBadge'))
  return bits.join(' + ')
}

export function renderSeasonPass(_game) {
  const box = document.getElementById('season-pass-options')
  if (!box) return
  const d = loadSeason()
  if (rollSeason(d)) saveSeason(d)
  const tier = tierOf(d.xp)
  const ready = readyTiers(d)
  const into = tier >= TIERS ? TIER_XP : d.xp - tier * TIER_XP
  const days = daysUntilClanReset()
  const head = `
    <div class="perk-option quest-card daily-card sp-head" style="--rarity: ${SKIN_RARITIES.legendary.color}">
      <span class="quest-card-rarity">${_escapeHtml(t('spTag'))}</span>
      <span class="perk-name">${_escapeHtml(seasonName(d.season))}</span>
      <span class="daily-card-streak">${_escapeHtml(t('spTierLine', { n: tier, max: TIERS }))} · ${_escapeHtml(t('spDaysLeft', { n: days }))}</span>
      <span class="quest-card-bar"><span style="width: ${Math.round((into / TIER_XP) * 100)}%"></span></span>
      <span class="perk-cost">${_escapeHtml(tier >= TIERS ? t('spAllDone') : t('spNextTier', { xp: into.toLocaleString(), need: TIER_XP.toLocaleString() }))}</span>
      <span class="sp-how">${_escapeHtml(t('spHow'))}</span>
      ${ready.length ? `<button type="button" class="sp-claim-all" data-sp-all="1">${_escapeHtml(t('spClaimAll', { n: ready.length }))}</button>` : ''}
    </div>`
  let cards = ''
  for (let n = 1; n <= TIERS; n++) {
    const r = tierReward(n)
    const got = d.claimed.includes(n)
    const canClaim = n <= tier && !got
    const status = got ? t('spClaimedTier') : canClaim ? t('spClaimTier') : t('spLocked', { xp: (n * TIER_XP - d.xp).toLocaleString() })
    const pct = got || canClaim ? 100 : n === tier + 1 ? Math.round((into / TIER_XP) * 100) : 0
    cards += `
      <button type="button" class="perk-option quest-card sp-tier${canClaim ? ' complete' : ''}${got ? ' sp-got' : ''}${r.badge ? ' sp-final' : ''}" data-sp-tier="${n}" style="--rarity: ${SKIN_RARITIES[tierRarity(n)].color}; --quest-i: ${Math.min(n - 1, 8)}"${canClaim ? '' : ' disabled'}>
        <span class="quest-card-rarity">${_escapeHtml(t('spTierN', { n }))}</span>
        <span class="perk-name">${_escapeHtml(rewardText(r))}</span>
        <span class="quest-card-bar"><span style="width: ${pct}%"></span></span>
        <span class="perk-cost">${_escapeHtml(status)}</span>
      </button>`
  }
  const badges = d.badges.length
    ? d.badges.slice().reverse().map((s) => `<span class="sp-badge"><i class="sp-medal"></i>${_escapeHtml(seasonName(s))} ${_escapeHtml(s.slice(0, 4))}</span>`).join('')
    : `<span class="sp-badge sp-badge-none">${_escapeHtml(t('spNoBadges'))}</span>`
  box.innerHTML = `${head}${cards}<div class="sp-badges"><span class="sp-badges-title">${_escapeHtml(t('spBadgesTitle'))}</span>${badges}</div>`
}

// Clicks on the page (bound once from SettingsUI).
export function bindSeasonPass(game) {
  const box = document.getElementById('season-pass-options')
  if (!box || box.dataset.bound) return
  box.dataset.bound = '1'
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-sp-all]')) return claimSeason(game, readyTiers(loadSeason()))
    const card = e.target.closest('button[data-sp-tier]')
    if (card && !card.disabled) claimSeason(game, [Number(card.dataset.spTier)])
  })
}
