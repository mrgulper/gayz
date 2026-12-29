// Progress between runs: what a Map 1 run reports (_onPlayEvent, _recordRunEnd,
// leaderboard entries), achievements (panel, toasts), quests (lifetime and
// rolling), Upgrades and Prestige, the login streak, best stats and the stats
// dashboard, and the red dots / tab badge that say something is waiting.
//
// Moved out of Game.js (2026-10-16, bit by bit - see CLAUDE.md). Plain functions
// taking `game`, all state on the Game instance; Game.js keeps a one-line
// stand-in for each, so callers are unchanged.
import * as CloudSaveUI from './CloudSaveUI.js'
import { ACHIEVEMENTS } from './Achievements.js'
import { achState } from './AchievementMaker.js'
import { madeAchHint } from './MadeAchievements.js'
import { ACHIEVEMENTS_SEEN_IDS_KEY, ACHIEVEMENT_CHAINS, ACHIEVEMENT_TOAST_GAP_MS, APEX_PREDATOR_WAVES, BONE_COLLECTOR_SKELETONS, BOSS_HUNTER_BOSSES, DEEP_POCKETS_COINS, ENDGAME_ACHIEVEMENT, EXTERMINATOR_CAREER_KILLS, FORTUNE_HUNTER_COINS, FULLY_LOADED_UPGRADES, HARDENED_WAVES, HEADHUNTER_HEADSHOTS, LEADERBOARD_MAX_ENTRIES, LOGIN_CALENDAR_DAYS, LOGIN_STREAK_COIN_PER_DAY, LOGIN_STREAK_MAX_BONUS_DAYS, LOGIN_STREAK_MAX_FREEZES, MARATHON_SECONDS, MASSACRE_KILLS, MEAT_GRINDER_STREAK, MUTATOR_CHALLENGE_WAVES, PLAYTIME_MILESTONES, PLAY_META_UPGRADES, PRESTIGE_BONUS_PERCENT, PRESTIGE_COST_STEP, QUESTS_SEEN_IDS_KEY, RATTLED_SKELETONS, REGULAR_CAREER_RUNS, RUN_HISTORY_MAX, SHARPSHOOTER_HEADSHOTS, SURVIVOR_20_WAVES, SURVIVOR_30_WAVES, TREASURE_HUNTER_CHESTS, UNTOUCHABLE_STREAK, UPGRADES_SEEN_IDS_KEY, UP_CLOSE_KNIFE_KILLS, VETERAN_PERKS, WEEKLY_FEATURED_MUTATOR_BONUS_COINS, _escapeHtml, _formatDurationShort, _loadSeenIds, _safeStatNumber, _saveSeenIds, _thisWeekStr, _weeklyFeaturedMutatorKey, careerRankTitleKey, formatTime, saveBestRunPace, saveBestStats, saveCareerStats, saveLeaderboard, saveLoginStreak, saveRunHistory, saveSettings, saveShopProgress, todayDateString, yesterdayDateString } from './Game.js'
import { DEATH_POINTS_CONVERSION, LEGACY_BOOST, META_UPGRADES, maxOwnable, saveMetaProgress, upgradeState } from './MetaProgress.js'
import { renderSkillTree } from './SkillTreeUI.js'
import { GLOBETROTTER_SECONDS, POINTS_PER_KILL, POINTS_PER_WAVE } from './PlayRules.js'
import { QUESTS } from './Quests.js'
import { SKIN_RARITIES } from './InventorySkins.js'
import { EXPIRE_MS as ROLLING_QUEST_EXPIRE_MS } from './RollingQuests.js'
import { dateLang, t } from './i18n.js'
import { logNotice } from './NotifyHistory.js'
import { addToWorldGoal, sendWorldGoalPending, noteMyWorldGoalPart } from './WorldGoal.js'
import { addOutbreakKills, myOutbreakCountry, noteMyOutbreakPart, outbreakSeason, sendOutbreakPending } from './WorldOutbreak.js'
import { checkFriendChallenges } from './FriendMail.js'
import * as CloudSync from './CloudSync.js'
import { rewardMult } from './LiveConfig.js'
import { setNavBadge } from './NavBadges.js'
import { updateInventoryNewDot } from './InventoryNew.js'
import { currentTier, refreshHomeUnlocks } from './HomeUnlocks.js'
import { addClanXp, levelFromXp, levelUpCoins, xpForGame } from './Xp.js'
import { addSeasonXp, seasonReadyCount, renderSeasonPass, settleOldSeason } from './SeasonPass.js'
export { settleOldSeason }

// Personal stats dashboard (batch feature) - a simple bar chart of kills
// per run from runHistory (already tracked, newest-first), most recent run on the right so reading
// left-to-right matches reading oldest-to-newest.
export function _drawStatsDashboard(game) {
  const canvas = game.statsDashboardCanvas
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  const w = canvas.width
  const h = canvas.height
  ctx.clearRect(0, 0, w, h)
  const runs = game.runHistory.slice(0, 10).reverse()
  if (runs.length === 0) return
  const maxKills = Math.max(1, ...runs.map((r) => r.kills))
  const barW = w / runs.length
  runs.forEach((run, i) => {
    const barH = (run.kills / maxKills) * (h - 14)
    const x = i * barW + 2
    ctx.fillStyle = run.survived ? 'rgba(78, 224, 111, 0.8)' : 'rgba(214, 69, 69, 0.8)'
    ctx.fillRect(x, h - barH - 12, barW - 4, barH)
    // Black on the Old theme's paper, Clean's text colour on Clean.
    ctx.fillStyle = document.documentElement.classList.contains('ui-theme-old') ? '#000' : (getComputedStyle(document.documentElement).getPropertyValue('--clean-fg') || '#1d1d1f')
    ctx.font = '9px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(String(run.kills), x + (barW - 4) / 2, h - 2)
  })
}

// Daily Login Streak - checked once per page load (not per run-restart),
// so playing several runs in one sitting only ever grants today's bonus
// the first time. today/yesterday comparison keeps it simple: any bigger
// gap resets to a fresh streak of 1 rather than trying to partially credit it.
// Online Features batch: a broken streak (gap > 1 day) now shows a
// "welcome back, it's been N days" toast instead of the normal streak
// toast - same hook, no separate tracking needed, since the gap is
// already implicit in wasConsecutive/previousLastDate below.
export function _checkLoginStreak(game) {
  const today = todayDateString()
  if (game.loginStreak.lastDate === today) return
  const previousLastDate = game.loginStreak.lastDate
  const wasConsecutive = previousLastDate === yesterdayDateString()
  // Streak Freeze - a gap of exactly 1 missed day (2 real days since
  // last play) spends a banked freeze to preserve the streak instead of
  // resetting to 1. A bigger gap still resets outright - a freeze
  // covers one missed day, not an open-ended vacation.
  const gapDays = previousLastDate ? Math.round((new Date(today) - new Date(previousLastDate)) / 86400000) : 0
  const usedFreeze = !wasConsecutive && gapDays === 2 && game.loginStreak.freezesAvailable > 0
  if (usedFreeze) {
    game.loginStreak.freezesAvailable -= 1
    game.loginStreak.streak += 1
  } else {
    game.loginStreak.streak = wasConsecutive ? game.loginStreak.streak + 1 : 1
  }
  if (game.loginStreak.streak % 7 === 0 && game.loginStreak.freezesAvailable < LOGIN_STREAK_MAX_FREEZES) {
    game.loginStreak.freezesAvailable += 1
  }
  // Kept distinct from lastDate (which game function itself immediately
  // overwrites to today, every page load) - Profile panel's "Last
  // Played" row needs the date BEFORE today's visit, not today's own
  // date reflected back.
  if (previousLastDate) game.loginStreak.previousDate = previousLastDate
  game.loginStreak.lastDate = today
  game.loginStreak.recentDates = [...(game.loginStreak.recentDates || []), today].slice(-LOGIN_CALENDAR_DAYS)
  saveLoginStreak(game.loginStreak)
  const bonusDays = Math.min(game.loginStreak.streak, LOGIN_STREAK_MAX_BONUS_DAYS)
  const coinBonus = bonusDays * LOGIN_STREAK_COIN_PER_DAY
  game.coins += coinBonus
  game._playStats?.countCoins?.('bankIn', 'login', coinBonus)
  // The homepage coin count was drawn before this, so it said 0 while the
  // "+15 coins" message showed (2026-11-27 playtest): save, then redraw it.
  saveShopProgress(game)
  game._renderCurrencyBar?.()
  let msg
  if (usedFreeze) {
    msg = t('loginStreakFreezeUsedToast', { n: game.loginStreak.streak, coins: coinBonus })
  } else if (!wasConsecutive && previousLastDate) {
    const days = Math.max(1, gapDays)
    msg = t('welcomeBackToast', { days, coins: coinBonus })
  } else {
    msg = t('loginStreakToast', { n: game.loginStreak.streak, coins: coinBonus })
  }
  // First-5-minutes (2026-12-16): a brand-new player (unlock ladder tier 0,
  // HomeUnlocks.js) gets the coins now but the message waits until their
  // first game is counted (refreshHomeUnlocks shows it) - Play comes first.
  if (currentTier(game) === 0) game._heldHomeToast = msg
  else game._showLoreToast(msg)
}

// What a homepage Map 1 run tells the game (BuildSurvival._report):
// 'kill', 'wave', and 'end' once per run. Guest Mode saves none of it.
// 'end' returns what the run earned, for the game-over card.
export function _onPlayEvent(game, type, data) {
  if (game.settings.guestMode) return null
  // The owner's own achievements count kills, waves and coins too.
  game._madeAch?.onEvent(type, data)
  if (type === 'coins') return null
  if (type === 'kill') {
    game.rollingQuests.recordKill()
    _recordDaily(game, type, data)
    game._checkWeeklyChallengeProgress()
    game.achievements.unlock('first_blood')
    if (data.boss) game.achievements.unlock('giant_slayer')
    if (data.weapon) game._recordArsenalKill(data.weapon)
    if (data.skeleton) _recordSkeletonKill(game, data.skeleton)
    return null
  }
  // An assist on a server: the career total, saved straight away.
  if (type === 'assist') {
    game.careerStats.totalAssists = _safeStatNumber(game.careerStats.totalAssists) + 1
    saveCareerStats(game.careerStats)
    return null
  }
  if (type === 'wave') {
    const wave = data.wave
    game.rollingQuests.recordWave(wave)
    _recordDaily(game, type, data)
    if (wave >= 5) game.achievements.unlock('survivor_5')
    if (wave >= 10) game.achievements.unlock('survivor_10')
    if (wave >= SURVIVOR_20_WAVES) game.achievements.unlock('survivor_20')
    if (game.settings.difficulty === 'nightmare' && wave >= 5) game.achievements.unlock('nightmare_survivor_5')
    if (wave >= SURVIVOR_30_WAVES) game.achievements.unlock('survivor_30')
    if (wave >= SURVIVOR_40_WAVES) game.achievements.unlock('survivor_40')
    if (wave >= SURVIVOR_50_WAVES) game.achievements.unlock('survivor_50')
    const hardOrHarder = ['hard', 'nightmare', 'apex'].includes(data.difficulty)
    if (hardOrHarder && wave >= HARDENED_WAVES) game.achievements.unlock('hardened')
    if (data.difficulty === 'apex' && wave >= APEX_PREDATOR_WAVES) game.achievements.unlock('apex_predator')
    const mutators = Array.isArray(data.mutators) ? data.mutators : []
    if (mutators.includes('glassHouse') && wave >= MUTATOR_CHALLENGE_WAVES) game.achievements.unlock('glass_cannon')
    if (mutators.includes('ironMode') && wave >= MUTATOR_CHALLENGE_WAVES) game.achievements.unlock('iron_will')
    // 2026-10-24 batch.
    if (wave >= 60) game.achievements.unlock('survivor_60')
    if (wave >= 75) game.achievements.unlock('survivor_75')
    if (data.difficulty === 'easy' && wave >= 15) game.achievements.unlock('easy_rider')
    if (hardOrHarder && wave >= 20) game.achievements.unlock('hard_knocks')
    if (data.difficulty === 'nightmare' && wave >= 15) game.achievements.unlock('waking_nightmare')
    if (data.difficulty === 'apex' && wave >= 15) game.achievements.unlock('food_chain')
    if (data.mode === 'zombieRush' && wave >= 10) game.achievements.unlock('rush_hour')
    if (mutators.includes('hordeRush') && wave >= MUTATOR_CHALLENGE_WAVES) game.achievements.unlock('horde_breaker')
    if (mutators.includes('escalation') && wave >= MUTATOR_CHALLENGE_WAVES) game.achievements.unlock('escalated')
    if (mutators.includes('bossRush') && wave >= 5) game.achievements.unlock('boss_parade')
    return null
  }
  if (type !== 'end') return null
  // World Map has no zombies or waves (2026-10-26): 10 minutes exploring.
  if (data.mode === 'worldMap' && data.seconds >= GLOBETROTTER_SECONDS) game.achievements.unlock('globetrotter')
  // The Training Ground, finished (TrainingGround.js).
  if (data.mode === 'training' && data.won) game.achievements.unlock('trained')
  const points = data.kills * POINTS_PER_KILL + data.waves * POINTS_PER_WAVE
  // _recordRunEnd (the old Map 1's end-of-run bookkeeping: best stats,
  // career totals, run history, leaderboards, gems, Cloud Save) reads
  // these run fields.
  game.wave = data.waves
  game.kills = data.kills
  game.peakKillStreakThisRun = data.bestStreak
  game.points = points
  game.runStartedAt = performance.now() - data.seconds * 1000
  game._runStartCoins = game.coins
  // The camp coins earned in the run go to your real coins too, plus
  // game week's featured mutator bonus.
  let coins = data.coins
  if (game.settings.mutators[_weeklyFeaturedMutatorKey()]) coins += WEEKLY_FEATURED_MUTATOR_BONUS_COINS
  game.coins += coins
  game._playStats?.countCoins?.('bankIn', 'games', coins)
  // Gems picked up from zombie drops (ZombieLoot.js), kept even when you die.
  const lootGems = Math.max(0, Math.min(50, Math.floor(Number(data.gems) || 0)))
  if (lootGems > 0) {
    game.gems += lootGems
    saveShopProgress(game)
  }
  game.careerStats.lifetimePointsEarned = (game.careerStats.lifetimePointsEarned || 0) + points
  if (data.died) game.achievements.unlock('first_death')
  if (data.kills >= 100) game.achievements.unlock('centurion')
  if (data.bestStreak >= MEAT_GRINDER_STREAK) game.achievements.unlock('meat_grinder')
  if (data.won && data.mode !== 'training' && game.settings.difficulty === 'nightmare') game.achievements.unlock('nightmare_conqueror')
  if (data.won && data.mode === 'zombieDefense') game.achievements.unlock('holding_the_line')
  if (data.headshots >= HEADHUNTER_HEADSHOTS) game.achievements.unlock('headhunter')
  if (data.meleeKills >= UP_CLOSE_KNIFE_KILLS) game.achievements.unlock('up_close')
  if (data.seconds >= MARATHON_SECONDS) game.achievements.unlock('marathon')
  if (data.chests >= TREASURE_HUNTER_CHESTS) game.achievements.unlock('treasure_hunter')
  if (data.upgrades >= FULLY_LOADED_UPGRADES) game.achievements.unlock('fully_loaded')
  if (data.coins >= DEEP_POCKETS_COINS) game.achievements.unlock('deep_pockets')
  if (data.kills >= MASSACRE_KILLS) game.achievements.unlock('massacre')
  if (data.bestStreak >= UNTOUCHABLE_STREAK) game.achievements.unlock('untouchable')
  if (data.headshots >= SHARPSHOOTER_HEADSHOTS) game.achievements.unlock('sharpshooter')
  if (data.bosses >= BOSS_HUNTER_BOSSES) game.achievements.unlock('boss_hunter')
  if (data.won && data.mode === 'zombieExtraction') game.achievements.unlock('get_to_the_chopper')
  if (data.coins >= FORTUNE_HUNTER_COINS) game.achievements.unlock('fortune_hunter')
  if (data.skeletonKills >= RATTLED_SKELETONS) game.achievements.unlock('rattled')
  if (data.seconds >= ENDURANCE_SECONDS) game.achievements.unlock('endurance')
  if (data.coins >= TYCOON_COINS) game.achievements.unlock('tycoon')
  if (data.kills >= SLAUGHTERHOUSE_KILLS) game.achievements.unlock('slaughterhouse')
  if (data.bestStreak >= UNSTOPPABLE_STREAK) game.achievements.unlock('unstoppable')
  if (data.headshots >= DEAD_CENTER_HEADSHOTS) game.achievements.unlock('dead_center')
  if (data.meleeKills >= BLADE_MASTER_KNIFE_KILLS) game.achievements.unlock('blade_master')
  if (data.bosses >= BOSS_SLAYER_BOSSES) game.achievements.unlock('boss_slayer')
  if (data.skeletonKills >= BONE_BREAKER_SKELETONS) game.achievements.unlock('bone_breaker')
  // 2026-10-24 batch.
  const nightmareOrHarder = ['nightmare', 'apex'].includes(data.difficulty)
  const hardOrHarderEnd = ['hard', 'nightmare', 'apex'].includes(data.difficulty)
  if (data.mode === 'bossHunt' && data.bosses >= 10) game.achievements.unlock('trophy_hunter')
  if (data.won && data.mode === 'zombieDefense' && nightmareOrHarder) game.achievements.unlock('iron_fortress')
  if (data.won && data.mode === 'zombieExtraction' && hardOrHarderEnd) game.achievements.unlock('hot_extraction')
  if (data.upgrades === 0 && data.waves >= 10) game.achievements.unlock('bare_bones')
  if (data.kills >= 100 && data.seconds <= 10 * 60) game.achievements.unlock('speed_demon')
  if (data.kills >= 1000) game.achievements.unlock('body_count')
  if (data.bestStreak >= 200) game.achievements.unlock('killing_spree')
  if (data.headshots >= 300) game.achievements.unlock('eagle_eye')
  if (data.meleeKills >= 150) game.achievements.unlock('knife_party')
  if (data.coins >= 15000) game.achievements.unlock('jackpot')
  if (data.seconds >= 90 * 60) game.achievements.unlock('all_nighter')
  // +10% per Prestige level, as the Prestige line promises.
  // (+10% more with the skill tree's Legacy upgrade.)
  const legacy = Math.floor(points * DEATH_POINTS_CONVERSION * (1 + (PRESTIGE_BONUS_PERCENT / 100) * Math.floor(_safeStatNumber(game.metaProgress.prestigeLevel))) * (game.metaProgress.purchased.has('legacyBoost') ? 1 + LEGACY_BOOST : 1) * (Number(data.rewardMult) > 0 ? Math.min(1, Number(data.rewardMult)) : 1))
  game.metaProgress.legacyPoints += legacy
  saveMetaProgress(game.metaProgress)
  // XP (Xp.js) - never spent; sets your level, and counts for your clan
  // this month while you're signed in and in one. Saved by _recordRunEnd
  // (career stats) and pushed with the online stats it sends.
  // x2 while the Console's Double XP switch is on (LiveConfig.js).
  const xp = xpForGame({ kills: data.kills, waves: data.waves, seconds: data.seconds, won: data.won, difficulty: data.difficulty, bonusXp: data.bonusXp }) * rewardMult()
  const xpBefore = _safeStatNumber(game.careerStats.xp)
  game.careerStats.xp = xpBefore + xp
  // Level up (2026-10-26, Gaymi: like kirka.io): every level reached in
  // this game pays levelUpCoins; the You Died card shows the XP bar
  // filling and a LEVEL UP card (BuildSurvival._showXpBar).
  const before = levelFromXp(xpBefore)
  const after = levelFromXp(game.careerStats.xp)
  let levelCoins = 0
  for (let lv = before.level + 1; lv <= after.level; lv++) levelCoins += levelUpCoins(lv)
  // Season Pass (SeasonPass.js): the same XP fills this month's pass.
  const season = addSeasonXp(game, xp)
  if (season.after > season.before) game.buildMode?.survival?._message?.(t('spTierUpInGame', { n: season.after }), 4)
  if (game._cloudUid && game.settings.clanId) {
    game.settings.clanXp = addClanXp(game.settings.clanXp, game.settings.clanId, xp)
    saveSettings(game.settings)
  }
  game._recordRunEnd(!data.died)
  // World Goal (WorldGoal.js): this game's part goes on the pile; the pile
  // is sent now and then, not after every game.
  // My own part is kept too (careerStats.worldGoalMine): helping is what
  // lets me claim the week's reward on the homepage.
  const wgWeek = _thisWeekStr()
  const wgAdded = addToWorldGoal(wgWeek, data)
  if (wgAdded) {
    noteMyWorldGoalPart(game.careerStats, wgWeek, wgAdded)
    saveCareerStats(game.careerStats)
  }
  if (CloudSync.isConfigured()) sendWorldGoalPending(CloudSync.addWorldGoalCount).catch(() => {})
  // World Outbreak (WorldOutbreak.js): this game's kills go to my country.
  const obSeason = outbreakSeason()
  const obCountry = myOutbreakCountry()
  const obAdded = addOutbreakKills(data, { season: obSeason, country: obCountry })
  if (obAdded) {
    noteMyOutbreakPart(game.careerStats, obSeason, obCountry, obAdded)
    saveCareerStats(game.careerStats)
  }
  if (CloudSync.isConfigured()) sendOutbreakPending(CloudSync.addOutbreakKills).catch(() => {})
  // Added after the run is recorded, so the run's own coins stay just
  // what it earned.
  game.coins += levelCoins
  game._playStats?.countCoins?.('bankIn', 'levels', levelCoins)
  // Friend Challenges (FriendMail.js): any accepted challenge this game reached pays out.
  checkFriendChallenges(game, data)
  // Career totals (_recordRunEnd just added game run to them).
  if (_safeStatNumber(game.careerStats.totalKills) >= EXTERMINATOR_CAREER_KILLS) game.achievements.unlock('exterminator')
  if (_safeStatNumber(game.careerStats.totalRuns) >= REGULAR_CAREER_RUNS) game.achievements.unlock('regular')
  if (_safeStatNumber(game.careerStats.totalKills) >= APOCALYPSE_CAREER_KILLS) game.achievements.unlock('apocalypse')
  if (_safeStatNumber(game.careerStats.totalRuns) >= VETERAN_CAREER_RUNS) game.achievements.unlock('veteran')
  if (_safeStatNumber(game.careerStats.totalKills) >= 25000) game.achievements.unlock('extinction')
  saveShopProgress(game)
  game._renderCurrencyBar()
  // The level number on the avatar badge and the nameplate update now,
  // not only the next time something else redraws them (2026-10-26,
  // Gaymi: "if i dont click it wont level up").
  game._updateBestStatsDisplay()
  game._renderPlayerTag()
  game._updateUpgradesDot()
  game._updateQuestsDot()
  return { legacy, coins, xp, levelBefore: before, levelAfter: after, levelCoins, seasonBefore: season.before, seasonAfter: season.after }
}

// 2026-10-17 achievement thresholds (the older ones live in Game.js).
const SURVIVOR_40_WAVES = 40
const SURVIVOR_50_WAVES = 50
const ENDURANCE_SECONDS = 45 * 60
const TYCOON_COINS = 7500
const SLAUGHTERHOUSE_KILLS = 500
const UNSTOPPABLE_STREAK = 100
const DEAD_CENTER_HEADSHOTS = 150
const BLADE_MASTER_KNIFE_KILLS = 75
const BOSS_SLAYER_BOSSES = 15
const BONE_BREAKER_SKELETONS = 75
const APOCALYPSE_CAREER_KILLS = 5000
const VETERAN_CAREER_RUNS = 100
const WELL_EQUIPPED_UPGRADES = 10

// Well Equipped / Maxed Out: how many Zombie Survival upgrades you own.
function _checkUpgradeAchievements(game) {
  const owned = PLAY_META_UPGRADES.filter((u) => game.metaProgress.purchased.has(u.id)).length
  if (owned >= WELL_EQUIPPED_UPGRADES) game.achievements.unlock('well_equipped')
  // (A fork lets you own only one of its two, so "all" = maxOwnable.)
  if (owned >= maxOwnable(PLAY_META_UPGRADES)) game.achievements.unlock('maxed_out')
}

// A skeleton kill (kind: minion/rogue/warrior/mage) - career totals for
// Bone Collector and Skeleton Key, saved straight away so a run that's
// quit midway still counts them.
const SKELETON_KIND_FIELDS = { minion: 'skeletonKillsMinion', rogue: 'skeletonKillsRogue', warrior: 'skeletonKillsWarrior', mage: 'skeletonKillsMage' }
function _recordSkeletonKill(game, kind) {
  const c = game.careerStats
  c.skeletonKills = _safeStatNumber(c.skeletonKills) + 1
  const field = SKELETON_KIND_FIELDS[kind]
  if (field) c[field] = _safeStatNumber(c[field]) + 1
  saveCareerStats(c)
  if (c.skeletonKills >= BONE_COLLECTOR_SKELETONS) game.achievements.unlock('bone_collector')
  if (Object.values(SKELETON_KIND_FIELDS).every((f) => _safeStatNumber(c[f]) > 0)) game.achievements.unlock('skeleton_key')
}

// Opened from the main menu (not gameplay) - spends persistent Legacy
// Points (see MetaProgress.js) on one-time permanent upgrades.
export function _openUpgradesPanel(game) {
  game._closeAllMenuPanels()
  // Opened from the pause overlay (still on screen, unlocked) as well as
  // the main menu - hide it explicitly rather than relying on DOM/paint
  // order, since #pause-overlay comes after #upgrades-panel in index.html
  // and would otherwise render on top and eat every click meant for an
  // upgrade card underneath it.
  game.upgradesPanel.style.display = 'flex'
  game.upgradesPanelTitle.textContent = t('upgradesPanelTitle')
  game._renderUpgradesOptions()
  game._markUpgradesSeen()
}

export function _renderUpgradesOptions(game) {
  // The star at the top left is these Points - keep it in step with every
  // buy, respec and prestige (it used to only update after a run).
  game._renderCurrencyBar()
  game.upgradesPointsLine.textContent = t('legacyScrapLabel', { n: game.metaProgress.legacyPoints })
  // The skill tree (SkillTreeUI.js): Branches and Map, both from here.
  renderSkillTree(game, PLAY_META_UPGRADES, (upgrade) => _buyMetaUpgrade(game, upgrade))

  // Gated behind the same milestone as Nightmare difficulty (see the
  // constructor's diff-nightmare toggle) - both read as "you've actually
  // beaten the game," which is the bar for offering a full reset+bonus.
  const prestigeUnlocked = game.achievements.unlocked.has(ENDGAME_ACHIEVEMENT)
  game.prestigeSection.style.display = prestigeUnlocked ? 'block' : 'none'
  if (prestigeUnlocked) {
    game.prestigeLevelLine.textContent = t('prestigeLevelLine', { level: game.metaProgress.prestigeLevel, bonus: game.metaProgress.prestigeLevel * PRESTIGE_BONUS_PERCENT })
    // Each Prestige level costs more (2026-10-12, "100k points to
    // prestige to level 1 then 200k for level 2 and keep going").
    const cost = game._prestigeCost()
    game.prestigeBtn.textContent = t('prestigeBtn')
    game.prestigeBtn.disabled = game.metaProgress.legacyPoints < cost
    if (game.prestigeCostLine) game.prestigeCostLine.textContent = t('prestigeCostLine', { level: game.metaProgress.prestigeLevel + 1, cost: cost.toLocaleString(), have: Math.floor(_safeStatNumber(game.metaProgress.legacyPoints)).toLocaleString() })
  }

  // Legacy Tree Respec (Long-Term Goals batch) - only worth showing once
  // there's actually something purchased to redistribute.
  if (game.respecSection) {
    const canRespec = game.metaProgress.purchased.size > 0
    game.respecSection.style.display = canRespec ? 'block' : 'none'
    if (canRespec) game.respecBtn.textContent = t('respecBtn')
  }
}

// Buys one skill tree spot if it can be bought right now (MetaProgress's
// upgradeState: owned, fork partner bought, locked, lifetime, too dear).
export function _buyMetaUpgrade(game, upgrade) {
  if (upgradeState(game.metaProgress, game.careerStats.lifetimeCoinsEarned, upgrade) !== 'buy') return false
  game.metaProgress.legacyPoints -= upgrade.cost
  game.metaProgress.purchased.add(upgrade.id)
  saveMetaProgress(game.metaProgress)
  // The "we gave your Points back" note goes once you've bought something.
  try { localStorage.removeItem('gayz-skill-tree-refund') } catch { /* fine */ }
  _checkUpgradeAchievements(game)
  game._renderUpgradesOptions()
  game._updateUpgradesDot()
  return true
}

// Irreversible from the player's side (wipes Legacy Points and every
// purchased Permanent Upgrade), so gated behind a real confirm dialog
// rather than a single click, unlike everything else in this panel.
// Points needed for the next Prestige level: PRESTIGE_COST_STEP per level.
export function _prestigeCost(game) {
  return (Math.floor(_safeStatNumber(game.metaProgress.prestigeLevel)) + 1) * PRESTIGE_COST_STEP
}

export function _prestige(game) {
  if (game.metaProgress.legacyPoints < game._prestigeCost()) return
  if (!window.confirm(t('prestigeConfirm'))) return
  game.metaProgress.prestigeLevel += 1
  game.metaProgress.legacyPoints = 0
  game.metaProgress.purchased = new Set()
  game.metaProgress.prestigeHistory.push({ level: game.metaProgress.prestigeLevel, ts: Date.now() })
  saveMetaProgress(game.metaProgress)
  game._showLoreToast(t('prestigeComplete', { level: game.metaProgress.prestigeLevel, bonus: game.metaProgress.prestigeLevel * PRESTIGE_BONUS_PERCENT }))
  game._renderUpgradesOptions()
  game._saveMenuPaintCache?.()
}

// Respec (Long-Term Goals batch) - refunds every purchased Permanent
// Upgrade's cost back into Legacy Points and clears `purchased`, same
// reset-then-let-the-next-run's-apply-loop-sort-it-out mechanism
// _prestige() above already relies on (see the constructor's own
// "if (this.metaProgress.purchased.has(upgrade.id)) upgrade.apply(this)"
// loop) - nothing needs undoing mid-run, only future runs read this set.
// No prestigeLevel change and no currency cost of its own, unlike
// Prestige - this is pure redistribution, not a fresh-start bonus.
export function _respecMetaUpgrades(game) {
  if (game.metaProgress.purchased.size === 0) return
  if (!window.confirm(t('respecConfirm'))) return
  let refund = 0
  for (const id of game.metaProgress.purchased) {
    const upgrade = META_UPGRADES.find((u) => u.id === id)
    if (upgrade) refund += upgrade.cost
  }
  game.metaProgress.purchased = new Set()
  game.metaProgress.legacyPoints += refund
  saveMetaProgress(game.metaProgress)
  game._showLoreToast(t('respecComplete', { n: refund }))
  game._renderUpgradesOptions()
}

export function _closeUpgradesPanel(game) {
  game.upgradesPanel.style.display = 'none'
}

// Quests panel - tiered career-kill and best-killstreak goals, each a
// one-time coin reward (see Quests.js for the exact tiers/amounts).
// Uses real clickable buttons (unlike Achievements/Bestiary above,
// which are pure display) since completed-but-unclaimed quests need a
// Claim action - one delegated click listener on the container handles
// every quest button rather than rebinding per-button on every render.
export function _openQuestsPanel(game) {
  game._closeAllMenuPanels()
  game.questsPanel.style.display = 'flex'
  // The X/Y claimed count used to live on the homepage nav button, then
  // briefly moved into the panel title on open - removed per direct
  // follow-up request, not shown anywhere any more.
  game.questsPanelTitle.textContent = t('questsPanelTitle')
  game.rollingQuestsSubtitle.textContent = t('rollingQuestsSubtitle')
  const questSearch = document.getElementById('quest-search')
  if (questSearch) questSearch.placeholder = t('questSearchPlaceholder')
  if (game.monthlyQuestsPlaceholder) game.monthlyQuestsPlaceholder.textContent = t('monthlyQuestsPlaceholder')
  if (game.yearlyQuestsPlaceholder) game.yearlyQuestsPlaceholder.textContent = t('yearlyQuestsPlaceholder')
  // Lifetime quests are Coming Soon while QUESTS is empty.
  const lifetimeSoon = document.getElementById('lifetime-quests-placeholder')
  if (lifetimeSoon) {
    lifetimeSoon.textContent = t('monthlyQuestsPlaceholder')
    lifetimeSoon.style.display = QUESTS.length ? 'none' : ''
  }
  game._renderQuestsPanel()
  game._renderRollingQuestsPanel()
  renderSeasonPass(game)
  game._markQuestsSeen()
}

export function _renderQuestsPanel(game) {
  game.questsOptions.innerHTML = ''
  for (const quest of QUESTS) {
    const claimed = game.quests.isClaimed(quest.id)
    const progress = Math.min(quest.target, game.quests.currentProgress(quest, game))
    const complete = game.quests.isComplete(quest, game)
    const btn = document.createElement('button')
    btn.className = 'perk-option'
    btn.dataset.questId = quest.id
    btn.disabled = claimed || !complete
    const statusText = claimed
      ? t('questClaimed')
      : complete
        ? t('questClaimReward', { n: quest.rewardCoins })
        : t('questProgress', { current: progress.toLocaleString(), target: quest.target.toLocaleString() })
    btn.innerHTML = `
      <span class="perk-name">${t(quest.titleKey, { n: quest.target.toLocaleString() })}</span>
      <span class="perk-cost">${statusText}</span>
    `
    game.questsOptions.appendChild(btn)
  }
}

// Rolling Quests - separate from the lifetime tiers above (see
// RollingQuests.js): a GLOBAL rotation of 5 quests every 30 minutes
// (all still-alive ones shown at once, each expiring 3 hours after its
// spawn window), computed deterministically from wall-clock time rather than
// per-player spawn history - every player sees the same quests at the
// same real-world moment, reset on schedule whether or not anyone was
// online to trigger it. refresh() just prunes expired local
// progress/claim records; it doesn't need its own always-running timer
// loop since the active set itself is recomputed fresh on every call.
export function _renderRollingQuestsPanel(game) {
  game.rollingQuests.refresh()
  game.rollingQuestsOptions.innerHTML = ''
  game._questRarity = game._questRarity || 'all'
  _renderDailyCard(game)
  game._renderRarityFilter(document.getElementById('quest-rarity-filter-btn'), document.getElementById('quest-rarity-filter-menu'), game._questRarity)
  const active = game.rollingQuests.activeQuests()
  if (active.length === 0) {
    game.rollingQuestsOptions.insertAdjacentHTML('beforeend', `<p class="menu-best-stats">${t('rollingQuestNone')}</p>`)
    return
  }
  // Kirka-style cards (2026-10-30): two to a row, each in its rarity's
  // colour with a progress bar, filtered by the search box (title or
  // rarity) and the All rarities menu above them.
  const query = (document.getElementById('quest-search')?.value || '').trim().toLowerCase()
  const now = Date.now()
  let shown = 0
  for (const q of active) {
    const rarityId = SKIN_RARITIES[q.template.rarity] ? q.template.rarity : 'common'
    const rarity = SKIN_RARITIES[rarityId]
    const title = t(q.template.titleKey, { n: q.template.target.toLocaleString() })
    if (game._questRarity !== 'all' && rarityId !== game._questRarity) continue
    if (query && !title.toLowerCase().includes(query) && !t(rarity.key).toLowerCase().includes(query)) continue
    const progress = Math.min(q.template.target, q.progress)
    const complete = progress >= q.template.target
    const timeLeftSeconds = Math.max(0, Math.floor((q.spawnedAt + ROLLING_QUEST_EXPIRE_MS - now) / 1000))
    const btn = document.createElement('button')
    btn.className = complete ? 'perk-option quest-card complete' : 'perk-option quest-card'
    btn.dataset.spawnedAt = q.spawnedAt
    btn.dataset.rarity = rarityId
    btn.style.setProperty('--rarity', rarity.color)
    btn.style.setProperty('--quest-i', shown)
    btn.disabled = !complete
    const statusText = complete
      ? t('rollingQuestClaimReward', { coins: q.template.rewardCoins, xp: q.template.rewardXp })
      : `${t('questProgress', { current: progress.toLocaleString(), target: q.template.target.toLocaleString() })} · ${t('rollingQuestTimeLeft', { time: _formatDurationShort(timeLeftSeconds) })}`
    btn.innerHTML = `
      <span class="quest-card-rarity">${_escapeHtml(t(rarity.key))}</span>
      <span class="perk-name">${title}</span>
      <span class="quest-card-bar"><span style="width: ${Math.round((progress / q.template.target) * 100)}%"></span></span>
      <span class="perk-cost">${statusText}</span>
    `
    game.rollingQuestsOptions.appendChild(btn)
    shown++
  }
  if (!shown) game.rollingQuestsOptions.insertAdjacentHTML('beforeend', `<p class="menu-best-stats">${_escapeHtml(t('questNoMatch'))}</p>`)
}

// Daily Challenge (DailyChallenge.js): a kill or wave from a run counts
// toward today's goal; finishing it says so in the game.
function _recordDaily(game, type, data) {
  if (!game.dailyChallenge?.record(type, data)) return
  game.buildMode?.survival?._message?.(t('dailyChallengeDoneInGame'), 4)
  game._updateQuestsDot()
}

// The wide gold card at the top of the rolling quests: today's goal, its
// progress, the streak and the countdown to the next one. It's Legendary
// for the rarity menu, and the search box finds it by its goal or name.
function _renderDailyCard(game) {
  const c = game.dailyChallenge?.current()
  if (!c) return
  const title = t(c.template.titleKey, { n: c.target.toLocaleString() })
  const query = (document.getElementById('quest-search')?.value || '').trim().toLowerCase()
  if (game._questRarity !== 'all' && game._questRarity !== 'legendary') return
  if (query && !`${title} ${t('dailyChallengeTag')}`.toLowerCase().includes(query)) return
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = `perk-option quest-card daily-card${c.done ? ' complete' : ''}${c.claimed ? ' claimed' : ''}`
  btn.dataset.daily = '1'
  btn.dataset.rarity = 'legendary'
  btn.style.setProperty('--rarity', SKIN_RARITIES.legendary?.color || '#f5b301')
  btn.disabled = !c.done || c.claimed
  const timeLeft = _formatDurationShort(Math.floor(game.dailyChallenge.msLeft() / 1000))
  const status = c.claimed
    ? t('dailyChallengeClaimed', { time: timeLeft })
    : c.done
      ? t('rollingQuestClaimReward', { coins: c.rewardCoins, xp: c.rewardXp })
      : `${t('questProgress', { current: c.progress.toLocaleString(), target: c.target.toLocaleString() })} · ${t('rollingQuestTimeLeft', { time: timeLeft })}`
  const streak = c.streak > 0 ? t('dailyChallengeStreak', { n: c.streak }) : t('dailyChallengeStreakNone')
  const bonus = !c.claimed && c.mult > 1 ? ` · ${t('dailyChallengeBonus', { n: Math.round((c.mult - 1) * 100) })}` : ''
  btn.innerHTML = `
    <span class="quest-card-rarity">${_escapeHtml(t('dailyChallengeTag'))}</span>
    <span class="perk-name">${_escapeHtml(title)}</span>
    <span class="daily-card-streak">${_escapeHtml(streak + bonus)}</span>
    <span class="quest-card-bar"><span style="width: ${Math.round((c.progress / c.target) * 100)}%"></span></span>
    <span class="perk-cost">${_escapeHtml(status)}</span>
  `
  game.rollingQuestsOptions.appendChild(btn)
}

export function _claimDailyChallenge(game) {
  const reward = game.dailyChallenge.claim()
  if (!reward) return
  // Coins and XP the same way as a rolling quest's claim.
  // x2 while the Double XP / rewards switch is on.
  const m = rewardMult()
  game.coins += reward.coins * m
  game._playStats?.countCoins?.('bankIn', 'challenges', reward.coins * m)
  game.xp += reward.xp * m
  saveShopProgress(game)
  game._showHomepageToast(t('dailyChallengeClaimedToast', { coins: reward.coins * m, xp: reward.xp * m, n: reward.streak }))
  // Just this card changes (now "Done for today"), not the whole list.
  const card = game.rollingQuestsOptions?.querySelector('button[data-daily]')
  if (card) {
    const at = card.nextSibling
    card.remove()
    _renderDailyCard(game)
    const fresh = game.rollingQuestsOptions.lastElementChild
    if (fresh?.dataset.daily) game.rollingQuestsOptions.insertBefore(fresh, at)
  }
  game._updateQuestsDot()
  game._updateFaviconQuestBadge()
}

export function _closeQuestsPanel(game) {
  game.questsPanel.style.display = 'none'
}

// A claimed quest card just fades away (2026-10-31, Gaymi: "simply fade
// away instead of making the whole quest page reload"). The rest of the
// list stays put; if it was the last card, the "no quests" line shows.
function _fadeOutQuestCard(game, card) {
  if (!card) return game._renderRollingQuestsPanel()
  card.disabled = true
  card.classList.add('quest-fade-out')
  let done = false
  const finish = () => {
    if (done) return
    done = true
    card.remove()
    const list = game.rollingQuestsOptions
    if (list && !list.querySelector('button[data-spawned-at]')) {
      list.insertAdjacentHTML('beforeend', `<p class="menu-best-stats">${_escapeHtml(t('rollingQuestNone'))}</p>`)
    }
  }
  card.addEventListener('animationend', finish, { once: true })
  setTimeout(finish, 600)
}

export function _claimQuest(game, id) {
  if (!game.quests.claim(id, game)) return
  // Double XP / rewards switch: the same reward again on top.
  const coins = QUESTS.find((q) => q.id === id)?.rewardCoins || 0
  game.coins += coins * (rewardMult() - 1)
  game._playStats?.countCoins?.('bankIn', 'quests', coins * (rewardMult() - 1))
  saveShopProgress(game)
  game._showHomepageToast(t('questClaimedToast', { n: coins * rewardMult() }))
  game._renderQuestsPanel()
  game._updateQuestsDot()
  game._updateFaviconQuestBadge()
}

export function _claimRollingQuest(game, spawnedAt) {
  const reward = game.rollingQuests.claim(spawnedAt, game)
  if (!reward) return
  // RollingQuests.claim() applies the coin reward itself (mirrors
  // Quests.claim()) but deliberately leaves XP to us - game.xp has its
  // own HUD/level-up side effects that belong here, not duplicated in a
  // plain data module - only run that side effect if a run is actually active;
  // claiming from the homepage just banks the XP toward the next
  // level-up, which gets caught for real the next time xp is gained
  // during real play.
  // Double XP / rewards switch: x2 (claim() already paid the coins once).
  const m = rewardMult()
  game.coins += reward.coins * (m - 1)
  game._playStats?.countCoins?.('bankIn', 'quests', reward.coins * (m - 1))
  game.xp += reward.xp * m
  saveShopProgress(game)
  game._showHomepageToast(t('rollingQuestClaimedToast', { coins: reward.coins * m, xp: reward.xp * m }))
  _fadeOutQuestCard(game, game.rollingQuestsOptions?.querySelector(`button[data-spawned-at="${Number(spawnedAt)}"]`))
  game._updateQuestsDot()
  game._updateFaviconQuestBadge()
}

// Favicon Quest Badge - draws the real tab icon (favicon-64.png) onto an offscreen
// canvas plus a small red count badge (capped display at "9+") when
// quests are complete but not yet claimed, then swaps the <link
// rel="icon"> href to the resulting data URL. Same-origin PNG, so the
// canvas is never tainted and toDataURL works normally. No-ops (leaves
// the plain icon alone) if canvas/SVG loading ever fails - a badge that
// silently doesn't appear is fine, a thrown error breaking the menu
// refresh batch is not.
export function _updateFaviconQuestBadge(game) {
  const lifetimeCount = QUESTS.filter((q) => game.quests.isComplete(q, game) && !game.quests.isClaimed(q.id)).length
  const rollingCount = game.rollingQuests.activeQuests().filter((q) => q.progress >= q.template.target).length
  const count = lifetimeCount + rollingCount + (game.dailyChallenge?.ready() || 0)
  const link = document.querySelector('link[rel="icon"]')
  if (!link) return
  if (count <= 0) {
    if (game._faviconBaseHref) link.href = game._faviconBaseHref
    return
  }
  if (!game._faviconBaseHref) game._faviconBaseHref = link.href
  if (!game._faviconImg) {
    game._faviconImg = new Image()
    game._faviconImg.onload = () => game._updateFaviconQuestBadge()
    game._faviconImg.src = game._faviconBaseHref
    return
  }
  if (!game._faviconImg.complete || game._faviconImg.naturalWidth === 0) return
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 32
    const ctx = canvas.getContext('2d')
    ctx.drawImage(game._faviconImg, 0, 0, 32, 32)
    ctx.beginPath()
    ctx.arc(24, 8, 8, 0, Math.PI * 2)
    ctx.fillStyle = '#d3392f'
    ctx.fill()
    ctx.strokeStyle = '#1a1a1a'
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 10px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(count > 9 ? '9+' : String(count), 24, 9)
    link.href = canvas.toDataURL('image/png')
  } catch {
    // Best-effort - leave whatever icon is currently set.
  }
}

export function _openAchievementsPanel(game) {
  game._closeAllMenuPanels()
  game.achievementsPanel.style.display = 'flex'
  // Same move as the Quests panel title above - the X/Y count used to
  // live on the homepage nav button, now shown here instead when the
  // panel is actually open.
  game.achievementsPanelTitle.textContent = `${t('achievementsPanelTitle')} (${game.achievements.unlocked.size}/${ACHIEVEMENTS.length})`
  if (game.achievementsFilterInput) game.achievementsFilterInput.placeholder = t('achievementsFilterPlaceholder')
  game._renderAchievementsPanel()
  game._markAchievementsSeen()
}

export function _renderAchievementsPanel(game) {
  // Deathmatch and Parkour have no achievements yet - a placeholder.
  const mode = game._achievementsMode
  const deathmatch = mode !== 'survival' && mode !== 'worldMap'
  if (game.achievementsFilterInput) game.achievementsFilterInput.style.display = deathmatch ? 'none' : ''
  if (game.achievementsControlsRow) game.achievementsControlsRow.style.display = deathmatch ? 'none' : ''
  if (game.printAchievementsBtn) game.printAchievementsBtn.style.display = deathmatch ? 'none' : ''
  game.achievementsOptions.style.display = deathmatch ? 'none' : ''
  if (game.achievementsDeathmatchPlaceholder) {
    game.achievementsDeathmatchPlaceholder.style.display = deathmatch ? '' : 'none'
    game.achievementsDeathmatchPlaceholder.textContent = t('menuInventoryPlaceholder')
  }
  if (deathmatch) return

  const filter = (game.achievementsFilterInput?.value || '').trim().toLowerCase()
  const category = game.achievementsCategorySelect?.value || 'all'
  const sortMode = game.achievementsSortSelect?.value || 'default'
  // World Map's achievements sit on its own tab (2026-10-24).
  let list = ACHIEVEMENTS.filter((ach) => (ach.mode || 'survival') === mode && (category === 'all' || ach.category === category))
  // Achieved/Incomplete - a straight filter on unlock state, not a sort
  // (replaced the old Unlock Date sort per direct request).
  if (sortMode === 'achieved') list = list.filter((ach) => game.achievements.unlocked.has(ach.id))
  else if (sortMode === 'incomplete') list = list.filter((ach) => !game.achievements.unlocked.has(ach.id))
  game.achievementsOptions.innerHTML = ''
  for (const ach of list) {
    const unlocked = game.achievements.unlocked.has(ach.id)
    const name = unlocked ? t(ach.titleKey) : '???'
    if (filter && !name.toLowerCase().includes(filter)) continue
    const btn = document.createElement('button')
    // Bright, shiny gold cards once earned (2026-10-30, "achievements the
    // player should be proud") - 12-gallery-and-later.css.
    btn.className = unlocked ? 'perk-option achievement-card unlocked' : 'perk-option achievement-card'
    btn.disabled = true
    // Chain preview - only for an achievement that's both unlocked and
    // has a defined next tier still locked, so it reads as "here's
    // what's next," not a spoiler of a locked achievement's own name.
    const nextId = ACHIEVEMENT_CHAINS[ach.id]
    const next = nextId && unlocked && !game.achievements.unlocked.has(nextId) ? ACHIEVEMENTS.find((a) => a.id === nextId) : null
    btn.innerHTML = `
      <span class="perk-name">${name}</span>
      <span class="perk-cost">${unlocked ? t('achievementUnlockedShort') : (ach.hintKey ? t(ach.hintKey) : t('achievementLocked'))}</span>
      ${next ? `<span class="perk-lore">${_escapeHtml(t('achievementChainNext', { name: t(next.titleKey) }))}</span>` : ''}
    `
    game.achievementsOptions.appendChild(btn)
  }
  if (mode === 'survival' && (category === 'all' || category === 'special')) _renderMadeAchievements(game, filter, sortMode)
}

// The owner's own achievements (MadeAchievements.js), after the built-in
// ones: name, how to earn it (and how far along), its badge, when it ends.
// The words come from the server, so they're only ever set as text.
function _renderMadeAchievements(game, filter, sortMode) {
  const made = game._madeAch
  if (!made) return
  for (const a of made.list()) {
    const got = made.has(a.id)
    const over = achState(a) === 'over'
    // An ended one nobody here earned isn't shown.
    if (over && !got) continue
    if ((sortMode === 'achieved' && !got) || (sortMode === 'incomplete' && got)) continue
    if (filter && !a.name.toLowerCase().includes(filter)) continue
    const btn = document.createElement('button')
    btn.className = got ? 'perk-option achievement-card made-ach unlocked' : 'perk-option achievement-card made-ach'
    btn.disabled = true
    const tag = document.createElement('span')
    tag.className = 'made-ach-tag'
    tag.style.background = a.color
    tag.textContent = a.tag
    const name = document.createElement('span')
    name.className = 'perk-name'
    name.append(tag, document.createTextNode(` ${a.name}`))
    const [have, goal] = made.progress(a)
    const how = document.createElement('span')
    how.className = 'perk-cost'
    how.textContent = got ? t('achievementUnlockedShort') : `${madeAchHint(a)}${goal > 1 ? ` (${t('madeAchProgress', { have: have.toLocaleString(), goal: goal.toLocaleString() })})` : ''}`
    btn.append(name, how)
    const extra = [a.text, a.prize ? t('madeAchHasPrize') : '', a.until && !over ? t('madeAchEnds', { date: new Date(a.until).toLocaleDateString(dateLang()) }) : '', over ? t('madeAchEnded') : ''].filter(Boolean).join(' · ')
    if (extra) {
      const lore = document.createElement('span')
      lore.className = 'perk-lore'
      lore.textContent = extra
      btn.append(lore)
    }
    game.achievementsOptions.appendChild(btn)
  }
}

export function _closeAchievementsPanel(game) {
  game.achievementsPanel.style.display = 'none'
}

export function _updateBestStatsDisplay(game) {
  const { bestWave } = game.bestStats
  game._renderCurrencyBar()

  // Your Stats panel - a different stat slice than the hero pair above,
  // matching the redesigned menu's own left-column panel. All pulled
  // from data game game already tracks (careerStats/bestRunPace/
  // runHistory), nothing new recorded just for game display.
  // K/D ratio appended inline rather than as its own stat row - the
  // Your Stats panel has no spare vertical budget for a new row (see
  // CLAUDE.md's menu-redesign notes on the zero-scroll fight).
  {
    const kd = (_safeStatNumber(game.careerStats.totalKills) / Math.max(1, _safeStatNumber(game.careerStats.totalDeaths))).toFixed(1)
    game.statTotalKills.forEach((el) => { el.textContent = `${_safeStatNumber(game.careerStats.totalKills)} (K/D ${kd})` })
  }
  {
    const hours = (_safeStatNumber(game.careerStats.lifetimePlaytimeSeconds) / 3600).toFixed(1)
    game.statRunsPlayed.forEach((el) => { el.textContent = t('statRunsHours', { n: _safeStatNumber(game.careerStats.totalRuns), h: hours }) })
  }
  {
    const survivalText = game.bestRunPace && game.bestRunPace.elapsedMs
      ? formatTime(_safeStatNumber(game.bestRunPace.elapsedMs))
      : '--'
    game.statLongestSurvival.forEach((el) => { el.textContent = survivalText })
  }
  {
    const last = game.runHistory[0]
    let lastRunText = '--'
    if (last) {
      let line = t(last.survived ? 'runHistorySurvived' : 'runHistoryDied', { night: _safeStatNumber(last.night), kills: _safeStatNumber(last.kills), coins: _safeStatNumber(last.coins) })
      // Personal-best delta - compares only against bestStats.bestWave
      // (already the single source of truth for "your best run ever"),
      // not a new "is game actually the best" computation of its own.
      const nightDelta = _safeStatNumber(last.night) - _safeStatNumber(bestWave)
      if (nightDelta === 0 && _safeStatNumber(last.night) > 0) line += ` — ${t('deltaNewBest')}`
      else if (nightDelta < 0) line += ` (${t('deltaFromBest', { n: Math.abs(nightDelta) })})`
      lastRunText = line
    }
    game.statLastRun.forEach((el) => { el.textContent = lastRunText })
  }

  // Avatar level badge - your XP level (Xp.js).
  if (game.menuAvatarLevel) {
    const level = game._computeAvatarLevel()
    game.menuAvatarLevel.textContent = level
    // Rank-Up Toasts (General tab) - fires only on an actual increase,
    // not the first read game session (_lastAvatarLevel starting
    // undefined would otherwise fire once on page load for anyone
    // already above level 1).
    if (game.settings.rankUpToasts && game._lastAvatarLevel !== undefined && level > game._lastAvatarLevel) {
      game._showHomepageToast(t('rankUpToast', { level }))
    }
    game._lastAvatarLevel = level
    // Logo blood-tint intensity - same tier index, purely cosmetic (a
    // CSS filter, not a different image asset). Doesn't touch the
    // logo's size, only how saturated/red its existing blood-crack
    // texture reads.
    const logoImg = document.getElementById('menu-title-img')
    if (logoImg) {
      const tier = game._computeCareerTier()
      for (let i = 2; i <= 5; i++) logoImg.classList.remove(`logo-tier-${i}`)
      if (tier >= 2) logoImg.classList.add(`logo-tier-${tier}`)
    }
  }
  game._renderPlayerTag()
  game._updateMenuNewsTicker()
  game._updateRecommendedDifficultyHint()
  game._updateWhatsNewDot()
  game._updateUpgradesDot()
  game._updateAchievementsDot()
  updateInventoryNewDot(game)
  game._updateQuestsDot()
  game._checkFriendAcceptedNotifications()
  game._checkKillMilestones()
  game._updateFaviconQuestBadge()
  game._updateLongestSession()
  if (game._pendingConfetti && !game.gameStarted) {
    game._pendingConfetti = false
    game._fireConfetti()
    game._showHomepageToast(t('newPersonalBestToast'))
  }
  if (game.menuAriaSummary) {
    game.menuAriaSummary.textContent = t('menuAriaSummary', {
      night: _safeStatNumber(game.bestStats.bestWave),
      kills: _safeStatNumber(game.careerStats.totalKills),
      coins: _safeStatNumber(game.coins),
    })
  }
}

// Upgrades nav dot - red, lights up if either (a) a new upgrade was
// added since this player last opened Upgrades, or (b) they can afford
// an upgrade they haven't bought yet right now (checked live, not
// persisted - this one naturally turns off the moment they buy it or
// spend their points elsewhere).
export function _updateUpgradesDot(game) {
  if (!game.upgradesDot) return
  let seen = _loadSeenIds(UPGRADES_SEEN_IDS_KEY)
  if (!seen) {
    seen = new Set(PLAY_META_UPGRADES.map((u) => u.id))
    _saveSeenIds(UPGRADES_SEEN_IDS_KEY, seen)
  }
  // The number is how many upgrades are new or affordable right now.
  const count = PLAY_META_UPGRADES.filter((u) => {
    if (!seen.has(u.id)) return true
    return upgradeState(game.metaProgress, game.careerStats?.lifetimeCoinsEarned, u) === 'buy'
  }).length
  setNavBadge(game.upgradesDot, count)
}

export function _markUpgradesSeen(game) {
  _saveSeenIds(UPGRADES_SEEN_IDS_KEY, PLAY_META_UPGRADES.map((u) => u.id))
  game._updateUpgradesDot()
}

// Achievements nav dot - gold, lights up if an achievement unlocked
// since this player last opened the Achievements panel.
export function _updateAchievementsDot(game) {
  if (!game.achievementsNewDot) return
  let seen = _loadSeenIds(ACHIEVEMENTS_SEEN_IDS_KEY)
  if (!seen) {
    seen = new Set(game.achievements.unlocked)
    _saveSeenIds(ACHIEVEMENTS_SEEN_IDS_KEY, seen)
  }
  setNavBadge(game.achievementsNewDot, [...game.achievements.unlocked].filter((id) => !seen.has(id)).length)
}

export function _markAchievementsSeen(game) {
  _saveSeenIds(ACHIEVEMENTS_SEEN_IDS_KEY, game.achievements.unlocked)
  game._updateAchievementsDot()
}

// Quests nav dot - gold, lights up if any lifetime or rolling quest is
// complete and waiting to be claimed. Purely live-computed (no seen-
// tracking needed) since "claimable right now" already turns itself off
// the instant the reward is claimed.
export function _updateQuestsDot(game) {
  if (!game.questsClaimDot) return
  // The number is how many quests are finished and waiting to be claimed.
  const lifetimeReady = QUESTS.filter((q) => game.quests.isComplete(q, game) && !game.quests.isClaimed(q.id)).length
  const rollingReady = game.rollingQuests.activeQuests().filter((q) => q.progress >= q.template.target).length
  setNavBadge(game.questsClaimDot, lifetimeReady + rollingReady + (game.dailyChallenge?.ready() || 0) + seasonReadyCount())
  game._updateQuestsNewDot()
  game._renderHomeExtras?.()
}

// Quests nav dot - red, lights up if there's a lifetime quest (id-based)
// or an active rolling quest (spawnedAt-based, since rolling quests
// don't have a fixed id - see RollingQuests.activeQuests()) the player
// hasn't opened the Quests panel to see yet. Same seen-id pattern as
// Store/Upgrades/Achievements, just tracking two different kinds of id
// in one set since lifetime ids and rolling spawnedAt timestamps can
// never collide (one's a short string, the other's a large number).
export function _updateQuestsNewDot(game) {
  if (!game.questsNewDot) return
  let seen = _loadSeenIds(QUESTS_SEEN_IDS_KEY)
  if (!seen) {
    seen = new Set([...QUESTS.map((q) => q.id), ...game.rollingQuests.activeQuests().map((q) => q.spawnedAt)])
    _saveSeenIds(QUESTS_SEEN_IDS_KEY, seen)
  }
  // One circle per button: the finished-quests number wins; otherwise this
  // one shows how many quests are new.
  const newCount = QUESTS.filter((q) => !seen.has(q.id)).length + game.rollingQuests.activeQuests().filter((q) => !seen.has(q.spawnedAt)).length
  setNavBadge(game.questsNewDot, game.questsClaimDot && game.questsClaimDot.style.display !== 'none' ? 0 : newCount)
}

export function _markQuestsSeen(game) {
  _saveSeenIds(QUESTS_SEEN_IDS_KEY, [...QUESTS.map((q) => q.id), ...game.rollingQuests.activeQuests().map((q) => q.spawnedAt)])
  game._updateQuestsNewDot()
}

// Local leaderboard - see loadLeaderboard's own doc comment for how this
// differs from bestStats above. Called once per run end (Map 1's
// _onPlayEvent 'end').
export function _recordLeaderboardEntry(game) {
  game.leaderboard.push({ night: game.wave, kills: game.kills, points: game.points, date: Date.now() })
  game.leaderboard.sort((a, b) => (b.night - a.night) || (b.kills - a.kills) || (b.points - a.points))
  game.leaderboard = game.leaderboard.slice(0, LEADERBOARD_MAX_ENTRIES)
  saveLeaderboard(game.leaderboard)
}

export function _showAchievementToast(game, def) {
  // The bell's history (NotifyHistory.js) keeps every unlock, even the
  // ones whose pop-up is skipped below.
  // (The owner's own achievements carry their name: MadeAchievements.js.)
  logNotice(`${t('achievementUnlocked')}: ${def.title || t(def.titleKey)}`)
  // State changes (skin unlock, trophy wall) happen immediately, same as
  // before - only the visual toast display itself is queued below, so an
  // unlock is never delayed, just its notification.
  // No gameStarted check here: pop-ups show in a game and on the homepage.
  // A new player's calm first minutes still hold toasts (see
  // _drainAchievementToastQueue).
  if (!game.settings.achievementToasts) return
  game._achievementToastQueue.push(def)
  game._drainAchievementToastQueue()
}

// Achievement toast queue (see _achievementToastQueue's own comment) -
// shows one at a time so two simultaneous unlocks (e.g. the completionist
// auto-cascade) each get their own visible moment on the shared toast
// element instead of the first silently getting clobbered by the second.
export function _drainAchievementToastQueue(game) {
  if (game._achievementToastShowing || game._achievementToastQueue.length === 0) return
  // A new player's calm first 5 minutes in a game: toasts wait (BuildSurvival._calmStart).
  const s = game.buildMode?.active && game.buildMode.survival
  if (s?.active && s._calmStart?.()) {
    if (!game._achievementToastWait) game._achievementToastWait = setTimeout(() => { game._achievementToastWait = null; game._drainAchievementToastQueue() }, 5000)
    return
  }
  game._achievementToastShowing = true
  const def = game._achievementToastQueue.shift()
  game.achievementLabel.textContent = t('achievementUnlocked')
  game.achievementTitle.textContent = def.title || t(def.titleKey)
  game.achievementToast.classList.remove('show')
  void game.achievementToast.offsetWidth
  game.achievementToast.classList.add('show')
  setTimeout(() => {
    game._achievementToastShowing = false
    game._drainAchievementToastQueue()
  }, ACHIEVEMENT_TOAST_GAP_MS)
}

// Called when a Map 1 run ends (died, won or left) - updates every persistent
// record (bestStats, career totals, Veteran Perks) the same way. `survived`
// distinguishes the two for Run History's result column (see below).
export function _recordRunEnd(game, survived) {
  // Guest Mode (Local Sharing batch) - game entire method is exactly
  // "update a persistent/lifetime record" (bestStats, careerStats,
  // runHistory, milestones, companionLegacy, the local leaderboard), so
  // skipping it wholesale is the correct behavior, not a shortcut - a
  // guest run genuinely shouldn't move any of these numbers.
  if (game.settings.guestMode) return
  // Guest Mode already gates the whole method above (same "guest runs
  // don't move persistent records" reasoning applies here too, since
  // claiming a rolling quest grants real coins).
  game.rollingQuests.recordRunComplete()

  // Gems - earned per completed run from two independent sources, added
  // together: 1 gem per 5 nights survived (5=1, 10=2, 15=3...) and 1 gem
  // per 50 kills (50=1, 100=2, 150=3...). No shop use for them yet
  // (display-only for now, per direct request), same "build the earn
  // side now, spend side later" precedent as the empty Settings >
  // General tab. Dying before reaching either threshold naturally earns
  // 0 from that source (Math.floor of a value under the first tier is
  // 0) - no separate zero-case needed. Saved explicitly here rather
  // than relying on a later save.
  const wavesGems = Math.floor(game.wave / 5)
  const killsGems = Math.floor(game.kills / 50)
  const gemsEarned = wavesGems + killsGems
  if (gemsEarned > 0) {
    game.gems += gemsEarned
    saveShopProgress(game)
  }
  let improved = false
  if (game.wave > game.bestStats.bestWave) {
    game.bestStats.bestWave = game.wave
    improved = true
    // Best-Run Pace baseline - only
    // ever overwritten on an actual new record, so the projection always
    // reflects the single best-ever run, not just the most recent one.
    game.bestRunPace = { night: game.wave, elapsedMs: performance.now() - game.runStartedAt }
    saveBestRunPace(game.bestRunPace)
  }
  if (game.kills > game.bestStats.bestKills) { game.bestStats.bestKills = game.kills; improved = true }
  if (game.peakKillStreakThisRun > game.bestStats.bestKillStreak) {
    game.bestStats.bestKillStreak = game.peakKillStreakThisRun
    game.bestStats.bestKillStreakDate = todayDateString()
    improved = true
  }
  if (improved) {
    saveBestStats(game.bestStats)
    // Confetti burst - armed here, actually fired the next time
    // _updateBestStatsDisplay runs with gameStarted false (i.e. once
    // the menu is genuinely showing again, not game same synchronous
    // call which still fires mid-run right as the record is set).
    game._pendingConfetti = true
    game._updateBestStatsDisplay()
  }
  game._recordLeaderboardEntry()

  game._sessionKills += game.kills
  game.careerStats.totalKills += game.kills
  game.careerStats.totalRuns += 1
  refreshHomeUnlocks(game, { announce: true })
  if (!game.careerStats.firstPlayedDate) game.careerStats.firstPlayedDate = todayDateString()
  // Most-used mutator (Profile panel) - one increment per active mutator
  // per completed run, same settings.mutators flags the Coin Shop/Play
  // button already read, no separate tracking.
  for (const [id, active] of Object.entries(game.settings.mutators)) {
    if (active) game.careerStats.mutatorUseCounts[id] = (game.careerStats.mutatorUseCounts[id] || 0) + 1
  }
  for (const perk of VETERAN_PERKS) {
    if (game.careerStats.totalKills >= perk.killThreshold && !game.careerStats.veteranPerksGranted.includes(perk.id)) {
      game.careerStats.veteranPerksGranted.push(perk.id)
      game._showLoreToast(t('veteranPerkToast', { rank: t(careerRankTitleKey(game.careerStats.totalKills)) }))
    }
  }

  // Run History Log - one capped entry per completed run (see
  // RUN_HISTORY_KEY's own comment). difficulty/loadout
  // captured alongside (Homepage batch) so a "Play Again" action can
  // restore the exact setup game run used, not just show its stats.
  game.runHistory.unshift({
    night: game.wave, kills: game.kills, coins: Math.max(0, game.coins - game._runStartCoins), survived: !!survived,
    prestige: game.metaProgress.prestigeLevel, ts: Date.now(),
    difficulty: game.settings.difficulty, loadout: game.settings.loadout,
  })
  game.runHistory = game.runHistory.slice(0, RUN_HISTORY_MAX)
  saveRunHistory(game.runHistory)

  // Homepage batch - lifetime deaths (K/D ratio) and per-difficulty
  // run/death tallies (Recommended Difficulty hint). Deaths is every
  // non-survived run; DIFFICULTY_PRESETS keys are the same ids
  // settings.difficulty already uses everywhere else.
  if (!survived) game.careerStats.totalDeaths += 1
  const diffId = game.settings.difficulty
  if (!game.careerStats.difficultyStats[diffId]) game.careerStats.difficultyStats[diffId] = { runs: 0, deaths: 0 }
  game.careerStats.difficultyStats[diffId].runs += 1
  if (!survived) game.careerStats.difficultyStats[diffId].deaths += 1

  // Lifetime Playtime/Distance/Coins-Earned/Flawless-Runs (Long-Term Goals
  // batch) - each a new cumulative axis on careerStats, checked against
  // its own milestone ladder the same way Veteran Perks checks kills above.
  game.careerStats.lifetimePlaytimeSeconds += (performance.now() - game.runStartedAt) / 1000
  game.careerStats.lifetimeCoinsEarned += Math.max(0, game.coins - game._runStartCoins)
  // Most Profitable Run (Profile panel) - a single-run coin delta, same
  // Math.max(0, ...) clamp lifetimeCoinsEarned above already uses (a
  // run that ended with fewer coins than it started, e.g. after a big
  // Coin Shop purchase mid-run, shouldn't count as negative profit).
  game.careerStats.mostProfitableRun = Math.max(game.careerStats.mostProfitableRun, Math.max(0, game.coins - game._runStartCoins))

  for (const m of PLAYTIME_MILESTONES) {
    if (game.careerStats.lifetimePlaytimeSeconds >= m.seconds && !game.careerStats.playtimeMilestonesGranted.includes(m.id)) {
      game.careerStats.playtimeMilestonesGranted.push(m.id)
      game.coins += m.rewardCoins
      game._playStats?.countCoins?.('bankIn', 'milestones', m.rewardCoins)
      game._showLoreToast(t('playtimeMilestoneToast', { hours: Math.round(m.seconds / 3600), coins: m.rewardCoins }))
    }
  }
  saveCareerStats(game.careerStats)

  // Cloud Save auto-sync - best-effort, only if already signed in (never
  // prompts here; a mid-game consent popup would be jarring). See
  // pushToCloud's own comment on why manual=false swallows errors.
  CloudSaveUI.pushToCloud(game, false)
  game._unsentGlobalKills = _safeStatNumber(game.kills)
  game._pushOnlineStats()
}

// Prestige History Log (Profile panel) - forward-only, see
// metaProgress.prestigeHistory's own comment. Hidden entirely (not just
// empty) for players who have never prestiged, same show/hide pattern
// Weekly Recap's own title/line pair already uses.
export function _renderPrestigeHistory(game) {
  if (!game.prestigeHistoryList) return
  if (!game.metaProgress.prestigeHistory.length) {
    if (game.prestigeHistoryHeading) game.prestigeHistoryHeading.style.display = 'none'
    game.prestigeHistoryList.style.display = 'none'
    return
  }
  if (game.prestigeHistoryHeading) {
    game.prestigeHistoryHeading.style.display = ''
    game.prestigeHistoryHeading.textContent = t('prestigeHistoryHeading')
  }
  game.prestigeHistoryList.style.display = ''
  game.prestigeHistoryList.innerHTML = [...game.metaProgress.prestigeHistory].reverse().map((entry) => `
    <p class="nearly-there-line">${_escapeHtml(t('prestigeHistoryLine', { level: entry.level, date: new Date(entry.ts).toLocaleDateString(dateLang()) }))}</p>
  `).join('')
}

// Pin a Stat (see _openProfilePanel) - populates the select fresh every
// render (cheap, just <option> elements) but wires its change listener
// only once (_pinnedStatBound guard) so repeated panel opens don't stack
// duplicate listeners.
export function _renderPinnedStatSelect(game, rows) {
  if (!game.pinnedStatSelect) return
  const current = game.settings.pinnedStat
  game.pinnedStatSelect.innerHTML = `<option value="">${t('pinnedStatNone')}</option>` +
    rows.map(([id, label]) => `<option value="${id}"${id === current ? ' selected' : ''}>${label}</option>`).join('')
  if (!game._pinnedStatBound) {
    game._pinnedStatBound = true
    game.pinnedStatSelect.addEventListener('change', () => {
      game.settings.pinnedStat = game.pinnedStatSelect.value || null
      saveSettings(game.settings)
      game._openProfilePanel()
    })
  }
}

// Unclaimed Quests reminder - a dedicated toast alongside the passive
// favicon badge (see _updateFaviconQuestBadge), once per page load.
export function _checkUnclaimedQuestsReminder(game) {
  const count = QUESTS.filter((q) => game.quests.isComplete(q, game) && !game.quests.isClaimed(q.id)).length
  if (count > 0) game._showHomepageToast(t('unclaimedQuestsToast', { n: count }))
}
