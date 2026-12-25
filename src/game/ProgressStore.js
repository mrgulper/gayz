// Progress store (moved out of Game.js, 2026-12-01): loading and saving the
// player's progress in localStorage - weekly challenge, best stats, career
// stats, run history, login streak, leaderboard, shop progress - plus the
// achievement goal numbers. Game.js re-exports all of it.
import { MORE_SETTING_KEYS } from './MoreSettingsList.js'
import { starterXp } from './Xp.js'
import { keepUnknown, storedObject } from './KeepUnknown.js'
import { LOGIN_CALENDAR_DAYS } from './GameHelpers.js'

// Weekly Challenge - a rotating kill-count goal: a cumulative target
// tracked across every Map 1 run played that week (see
// _checkWeeklyChallengeProgress), with a one-time coin reward.
export const WEEKLY_CHALLENGES = [
  { id: 'headhunter', titleKey: 'weeklyHeadhunter', target: 300, rewardCoins: 200 },
  { id: 'exterminator', titleKey: 'weeklyExterminator', target: 500, rewardCoins: 300 },
  { id: 'sharpshooter', titleKey: 'weeklySharpshooter', target: 200, rewardCoins: 150 },
]

export function _thisWeekStr(date) {
  const d = date || new Date()
  const firstJan = new Date(d.getFullYear(), 0, 1)
  const week = Math.ceil(((d - firstJan) / 86400000 + firstJan.getDay() + 1) / 7)
  return `${d.getFullYear()}-W${week}`
}

// Days until _thisWeekStr() itself next changes - reuses that same
// function's own logic (by feeding it future dates) rather than
// re-deriving the week-boundary math by hand, so this can never drift
// out of sync with what "this week" actually means elsewhere.
export function _daysUntilWeekReset() {
  const current = _thisWeekStr()
  for (let i = 1; i <= 7; i++) {
    const future = new Date()
    future.setDate(future.getDate() + i)
    if (_thisWeekStr(future) !== current) return i
  }
  return 7
}

export function _weeklyChallengeIndex(weekStr) {
  let hash = 0
  for (let i = 0; i < weekStr.length; i++) hash = (hash * 31 + weekStr.charCodeAt(i)) | 0
  return Math.abs(hash) % WEEKLY_CHALLENGES.length
}

export const WEEKLY_CHALLENGE_KEY = 'gayz-weekly-challenge'

export function loadWeeklyChallenge() {
  const week = _thisWeekStr()
  try {
    const raw = localStorage.getItem(WEEKLY_CHALLENGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && parsed.week === week) return parsed
    return { week, progress: 0, completed: false }
  } catch {
    return { week, progress: 0, completed: false }
  }
}

export function saveWeeklyChallenge(state) {
  try {
    localStorage.setItem(WEEKLY_CHALLENGE_KEY, JSON.stringify(state))
  } catch {
    // Storage unavailable - progress just won't persist.
  }
}


// Weekly Featured Mutator - a single mutator auto-picked via the same
// week-seed technique WEEKLY_CHALLENGES above already uses, nudging
// players toward trying a different mutator each week via a coin bonus -
// never forced, the player still has to check the box themselves.
// Only mutators with a block-city version (PlayRules.js's PLAY_MUTATORS).
export const WEEKLY_FEATURED_MUTATORS = ['hordeRush', 'lootRush', 'bossRush', 'healthRegen', 'glassHouse', 'escalation']
export const WEEKLY_FEATURED_MUTATOR_BONUS_COINS = 50
// Kill streak (kills without getting hurt) that earns Meat Grinder.
export const MEAT_GRINDER_STREAK = 25
// Goals for the 2026-10-09 achievements (Achievements.js), all per run
// except ARSENAL_WEAPONS (different guns with a kill, ever - stored in
// localStorage[ARSENAL_KEY]).
export const HEADHUNTER_HEADSHOTS = 25
export const UP_CLOSE_KNIFE_KILLS = 25
export const ARSENAL_WEAPONS = 5
export const ARSENAL_KEY = 'gayz-ach-weapon-kills'
export const SURVIVOR_20_WAVES = 20
export const MARATHON_SECONDS = 20 * 60
export const TREASURE_HUNTER_CHESTS = 10
export const FULLY_LOADED_UPGRADES = 5
export const DEEP_POCKETS_COINS = 1000
// Goals for the 2026-10-12 achievements (per run unless it says career).
export const SURVIVOR_30_WAVES = 30
export const MASSACRE_KILLS = 250
export const UNTOUCHABLE_STREAK = 50
export const SHARPSHOOTER_HEADSHOTS = 75
export const BOSS_HUNTER_BOSSES = 5
export const HARDENED_WAVES = 10
export const APEX_PREDATOR_WAVES = 5
export const MUTATOR_CHALLENGE_WAVES = 10
export const EXTERMINATOR_CAREER_KILLS = 1000
export const REGULAR_CAREER_RUNS = 25
export const FORTUNE_HUNTER_COINS = 3000
// Skeleton achievements (2026-10-16).
export const RATTLED_SKELETONS = 25
export const BONE_COLLECTOR_SKELETONS = 100
// The achievement that counts as beating the game: it unlocks Nightmare
// difficulty, Prestige and the Career Portrait.
export const ENDGAME_ACHIEVEMENT = 'survivor_10'
export const GLOBAL_KILLS_MILESTONE_STEP = 100000
// Renamed from WEEKLY_FEATURED_MUTATOR_LABEL_KEYS (Online Features batch)
// and extended to cover every mutator with a real i18n label - the
// homepage's mutator lines (HomeUI.js) need the full set, not just the
// 8 WEEKLY_FEATURED_MUTATORS covers.
// dailyChallenge deliberately excluded - it's its own distinct system
// already promoted separately (the daily-reset spotlight mode), not a
// "try this mutator" flavor pick.
export const MUTATOR_LABEL_KEYS = {
  hordeRush: 'mutatorHordeRush',
  lootRush: 'mutatorLootRush',
  bossRush: 'mutatorBossRush',
  healthRegen: 'mutatorHealthRegen',
  ironMode: 'mutatorIronMode',
  glassHouse: 'mutatorGlassHouse',
  zombieDefense: 'mutatorZombieDefense',
  bossHunt: 'mutatorBossHunt',
  zombieRush: 'mutatorZombieRush',
  escalation: 'mutatorEscalation',
  hardcore: 'mutatorHardcore',
}


// Settings Code (export/import, see _exportSettingsCode/_importSettingsCode)
// - a deliberate whitelist of pure preference fields (audio/graphics/
// controls/accessibility), NOT the full settings object. Excludes
// identity-shaped fields (nickname, bio, colors tied to a
// player's identity) since this is meant to be pasted/shared with someone
// else, unlike Export Save's full-fidelity file backup.
export const SETTINGS_CODE_KEYS = [
  'masterVolume', 'sfxVolume', 'ambientVolume', 'sensitivity', 'invertY', 'fov',
  'colorblindMode', 'reduceFlashing', 
  'toastDuration', 'crosshairSize', 'largeTextMode',
  'highContrastMode', 'dyslexiaFont', 'focusRingMode', 
  'performanceMode', 'bgMood', 'renderResolution', 'brightness', 'contrast', 
  'shadowsEnabled', 'shadowQuality', 'viewDistance', 'liteTextures', 'graphicsLevel',
  'grainIntensity', 'crosshairStyle', 'damageNumbers', 'zombieNameTags', 'showOtherSprays', 'snowballsAllYear', 'coldNights', 'autoPickup', 'confirmRareDrop',
  'darkAreaBoost', 'colorblindRarity', 'sprintMode', 'zombieVolume', 'skinDesignerHighContrast',
  'panelFlickerEnabled', 'autoJump', 'viewBobbing', 'battleView',
  ...MORE_SETTING_KEYS,
]

export function _weeklyFeaturedMutatorKey() {
  const weekStr = _thisWeekStr()
  // +7 offset so this doesn't land on the exact same hash bucket
  // WEEKLY_CHALLENGES' own index would for the same week string.
  let hash = 7
  for (let i = 0; i < weekStr.length; i++) hash = (hash * 31 + weekStr.charCodeAt(i)) | 0
  return WEEKLY_FEATURED_MUTATORS[Math.abs(hash) % WEEKLY_FEATURED_MUTATORS.length]
}






export const BEST_STATS_KEY = 'gayz-best-stats'

export function loadBestStats() {
  try {
    const raw = localStorage.getItem(BEST_STATS_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return {
      // Called bestNight until 2026-10-17 (rounds were nights on the old
      // Map 1) - an older save (or cloud copy) has that name instead.
      bestWave: Math.max(Number(parsed.bestWave) || 0, Number(parsed.bestNight) || 0), bestKills: parsed.bestKills || 0, bestKillStreak: parsed.bestKillStreak || 0,
      // Third features batch - the calendar date the current bestKillStreak
      // record was actually set (see _recordRunEnd), not just the number.
      bestKillStreakDate: parsed.bestKillStreakDate || null,
    }
  } catch {
    return { bestWave: 0, bestKills: 0, bestKillStreak: 0, bestKillStreakDate: null }
  }
}

export function saveBestStats(stats) {
  try {
    // (bestNight: bestWave's old name, already read into it.)
    localStorage.setItem(BEST_STATS_KEY, JSON.stringify(keepUnknown(storedObject(localStorage.getItem(BEST_STATS_KEY)), stats, (k) => k === 'bestNight')))
  } catch {
    // Storage unavailable - best stats just won't persist across sessions.
  }
}

// Best-Run Pace - real elapsed time, recorded only when a new
// bestStats.bestWave record actually lands (see _recordRunEnd), shown with
// the run history (ProgressUI.js).
export const BEST_RUN_PACE_KEY = 'gayz-best-run-pace'

export function loadBestRunPace() {
  try {
    const raw = localStorage.getItem(BEST_RUN_PACE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function saveBestRunPace(pace) {
  try {
    localStorage.setItem(BEST_RUN_PACE_KEY, JSON.stringify(pace))
  } catch {
    // Storage unavailable - pace comparison just won't have a baseline yet.
  }
}






// Career Rank - a cumulative, NEVER-reset lifetime total (unlike bestStats'
// single-run bests, and unlike MetaProgress's prestigeLevel which is a
// deliberate reset-everything choice) - purely a "how much have you played,
// ever" number, feeding both a display title and the Veteran Perks below.
export const CAREER_STATS_KEY = 'gayz-career-stats'
export const CAREER_RANK_TITLES = [
  { min: 0, titleKey: 'careerRankRookie' },
  { min: 1000, titleKey: 'careerRankSurvivor' },
  { min: 5000, titleKey: 'careerRankVeteran' },
  { min: 15000, titleKey: 'careerRankElite' },
  { min: 50000, titleKey: 'careerRankLegend' },
]
// Career rank-ups, announced once each from lifetime kills (a toast in
// _recordRunEnd) - no bonus of their own any more.
export const VETERAN_PERKS = [
  { id: 'veteran_500', killThreshold: 500 },
  { id: 'veteran_2000', killThreshold: 2000 },
  { id: 'veteran_5000', killThreshold: 5000 },
]

export function loadCareerStats() {
  try {
    const raw = localStorage.getItem(CAREER_STATS_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return {
      totalKills: parsed.totalKills || 0,
      totalRuns: parsed.totalRuns || 0,
      veteranPerksGranted: parsed.veteranPerksGranted || [],
      // Long-Term Goals batch - all NEVER-reset cumulative totals, same
      // shape/reasoning as totalKills/totalRuns above, just new axes
      // (real time played, ground covered, coins ever earned, damage-free
      // full runs) instead of kills.
      lifetimePlaytimeSeconds: parsed.lifetimePlaytimeSeconds || 0,
      lifetimeCoinsEarned: parsed.lifetimeCoinsEarned || 0,
      // Lifetime Points quest tier (see Quests.js) - unlike this.points
      // itself (spent on perks/rerolls, goes back down), this only ever
      // grows, same never-reset shape as lifetimeCoinsEarned above. Added
      // once per run with the run's points (ProgressUI's _onPlayEvent).
      lifetimePointsEarned: parsed.lifetimePointsEarned || 0,
      playtimeMilestonesGranted: parsed.playtimeMilestonesGranted || [],
      // Homepage batch (see _recordRunEnd/_updateBestStatsDisplay) - lifetime
      // death count (for a K/D ratio) and per-difficulty run/death tallies
      // (for the Recommended Difficulty hint), same never-reset shape as
      // every other axis on this object.
      totalDeaths: parsed.totalDeaths || 0,
      difficultyStats: parsed.difficultyStats || {},
      // Second Online Features batch - set once, on the very first run
      // this browser/save has ever completed (see _recordRunEnd), never
      // touched again - backs the Profile panel's "X days since your
      // first run" anniversary line.
      firstPlayedDate: parsed.firstPlayedDate || null,
      // The last year the homepage birthday gift was claimed (HomeExtras).
      birthdayClaimedYear: Number.isInteger(parsed.birthdayClaimedYear) ? parsed.birthdayClaimedYear : 0,
      // Creator gem rewards (CreatorRewards.js): gems ever paid for plays
      // and likes on your shared maps, this week's share of the weekly cap,
      // and the week the Map of the Week prize was last claimed.
      creatorGemsPaid: Number(parsed.creatorGemsPaid) > 0 ? Math.floor(parsed.creatorGemsPaid) : 0,
      creatorWeek: typeof parsed.creatorWeek === 'string' ? parsed.creatorWeek.slice(0, 12) : '',
      creatorWeekGems: Number(parsed.creatorWeekGems) > 0 ? Math.floor(parsed.creatorWeekGems) : 0,
      mapWeekClaimed: typeof parsed.mapWeekClaimed === 'string' ? parsed.mapWeekClaimed.slice(0, 12) : '',
      // Profile panel's "Created" line (see _renderProfileCreated) - unlike
      // firstPlayedDate above (date-only, set on first completed RUN), this
      // is a real millisecond timestamp set on the very first time the game
      // ever CONSTRUCTS on this device (see the constructor, right after
      // this load call) - a beginner may never finish a run, but this still
      // has to be accurate to the second from the moment they first opened
      // the game at all.
      accountCreatedAt: parsed.accountCreatedAt || null,
      // More-features batch - longest single continuous browser session
      // (see _updateLongestSession), and two lifetime tallies aggregated
      // at the same points totalKills/totalRuns already update, not new
      // tracking systems of their own.
      longestSessionSeconds: parsed.longestSessionSeconds || 0,
      mutatorUseCounts: parsed.mutatorUseCounts || {},
      mostProfitableRun: parsed.mostProfitableRun || 0,
      playButtonClicks: parsed.playButtonClicks || 0,
      // Skeleton kills, in total and per kind (flat numbers so Cloud Save
      // adds them up across devices like totalKills).
      skeletonKills: parsed.skeletonKills || 0,
      skeletonKillsMinion: parsed.skeletonKillsMinion || 0,
      skeletonKillsRogue: parsed.skeletonKillsRogue || 0,
      skeletonKillsWarrior: parsed.skeletonKillsWarrior || 0,
      skeletonKillsMage: parsed.skeletonKillsMage || 0,
      // Assists on servers (BuildSurvival._countAssist), a flat number too.
      totalAssists: parsed.totalAssists || 0,
      // Deathmatch / Team Deathmatch, lifetime (PartyDeathmatch._career;
      // flat numbers so Cloud Save adds them up across devices).
      dmKills: parsed.dmKills || 0,
      dmDeaths: parsed.dmDeaths || 0,
      dmWins: parsed.dmWins || 0,
      dmMatches: parsed.dmMatches || 0,
      // Ranked Deathmatch (DeathmatchRanked.js): rank points (a running
      // balance, clamped by rpOf when read), the best ever, ranked matches.
      dmRp: parsed.dmRp || 0,
      dmBestRp: parsed.dmBestRp || 0,
      dmRankedMatches: parsed.dmRankedMatches || 0,
      // Lifetime XP (Xp.js) - sets your level. A save from before XP gets
      // starter XP from its lifetime kills and games.
      xp: typeof parsed.xp === 'number' ? parsed.xp : starterXp(parsed.totalKills, parsed.totalRuns),
    }
  } catch {
    return {
      totalKills: 0, totalRuns: 0, veteranPerksGranted: [],
      lifetimePlaytimeSeconds: 0, lifetimeCoinsEarned: 0, lifetimePointsEarned: 0,
      playtimeMilestonesGranted: [],
      totalDeaths: 0, difficultyStats: {}, firstPlayedDate: null, birthdayClaimedYear: 0, creatorGemsPaid: 0, creatorWeek: '', creatorWeekGems: 0, mapWeekClaimed: '', accountCreatedAt: null,
      longestSessionSeconds: 0, mutatorUseCounts: {},
      mostProfitableRun: 0,
      playButtonClicks: 0,
      skeletonKills: 0, skeletonKillsMinion: 0, skeletonKillsRogue: 0, skeletonKillsWarrior: 0, skeletonKillsMage: 0,
      totalAssists: 0,
      dmKills: 0, dmDeaths: 0, dmWins: 0, dmMatches: 0, dmRp: 0, dmBestRp: 0, dmRankedMatches: 0,
      xp: 0,
    }
  }
}

export function saveCareerStats(stats) {
  try {
    localStorage.setItem(CAREER_STATS_KEY, JSON.stringify(keepUnknown(storedObject(localStorage.getItem(CAREER_STATS_KEY)), stats)))
  } catch {
    // Storage unavailable - career stats just won't persist across sessions.
  }
}

// Playtime/Distance/Flawless Milestones (see _recordRunEnd) - same "cross a
// threshold once, get a one-time coin bonus, remember it happened" shape as
// ENDLESS_MILESTONE_INTERVAL above, just on three new lifetime axes instead
// of Endless Mode's night count.
export const PLAYTIME_MILESTONES = [
  { id: 'playtime_1h', seconds: 3600, rewardCoins: 100 },
  { id: 'playtime_5h', seconds: 18000, rewardCoins: 300 },
  { id: 'playtime_20h', seconds: 72000, rewardCoins: 800 },
  { id: 'playtime_50h', seconds: 180000, rewardCoins: 2000 },
]

// Run History Log - a capped, chronological "what happened in each of your
// past runs" list, distinct from bestStats (single-run bests only) and
// Run Summary/Career Portrait (a snapshot of the moment, not a browsable
// history). Persisted flat here (inline load/save, same convention as
// dailyLeaderboard/weeklyChallenge above) rather than a dedicated file -
// it's simple list storage, not a system with its own logic of its own.
export const RUN_HISTORY_KEY = 'gayz-run-history'
export const RUN_HISTORY_MAX = 25

export function loadRunHistory() {
  try {
    const raw = localStorage.getItem(RUN_HISTORY_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export function saveRunHistory(list) {
  try {
    localStorage.setItem(RUN_HISTORY_KEY, JSON.stringify(list))
  } catch {
    // Storage unavailable - run history just won't persist across sessions.
  }
}


export function careerRankTitleKey(totalKills) {
  let key = CAREER_RANK_TITLES[0].titleKey
  for (const tier of CAREER_RANK_TITLES) {
    if (totalKills >= tier.min) key = tier.titleKey
  }
  return key
}

// Daily Login Streak - consecutive CALENDAR days played, distinct from the
// Weekly Challenge (a single rotating task) and Bounty Board (per-run
// objective) - this is purely "did you come back today," resetting to 1
// the moment a day is skipped rather than decaying gradually.
export const LOGIN_STREAK_KEY = 'gayz-login-streak'
export const LOGIN_STREAK_COIN_PER_DAY = 15
export const LOGIN_STREAK_MAX_BONUS_DAYS = 10
export const LOGIN_STREAK_MAX_FREEZES = 3

export function loadLoginStreak() {
  try {
    const raw = localStorage.getItem(LOGIN_STREAK_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return {
      lastDate: parsed.lastDate || null,
      streak: parsed.streak || 0,
      // Second Online Features batch - last 7 calendar dates actually
      // played (for the Profile panel's streak calendar), distinct from
      // `streak` (a single consecutive-days number) - this is a rolling
      // window capped at 7 entries, not itself a source of truth for the
      // streak count.
      recentDates: Array.isArray(parsed.recentDates) ? parsed.recentDates.slice(-LOGIN_CALENDAR_DAYS) : [],
      // More-features batch - a genuine streak-freeze mechanic (not just a
      // passive indicator): earns 1 freeze per 7-day streak milestone,
      // capped at LOGIN_STREAK_MAX_FREEZES, spent automatically to
      // preserve the streak the next time a day is missed (see
      // _checkLoginStreak) instead of always hard-resetting to 1.
      freezesAvailable: parsed.freezesAvailable || 0,
      // Profile panel's "Last Played" row (see _checkLoginStreak) - the
      // date before the current page load's own lastDate update.
      previousDate: parsed.previousDate || null,
    }
  } catch {
    return { lastDate: null, streak: 0, recentDates: [], freezesAvailable: 0, previousDate: null }
  }
}

export function saveLoginStreak(state) {
  try {
    localStorage.setItem(LOGIN_STREAK_KEY, JSON.stringify(keepUnknown(storedObject(localStorage.getItem(LOGIN_STREAK_KEY)), state)))
  } catch {
    // Storage unavailable - streak just won't persist across sessions.
  }
}

export function todayDateString() {
  return new Date().toISOString().slice(0, 10)
}

export function yesterdayDateString() {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return d.toISOString().slice(0, 10)
}

// Local leaderboard - a ranked history of runs, distinct from bestStats
// above (a single best-ever record with no history). Every run that ends
// (death or dawn-survival) adds one entry; kept sorted best-first and
// capped at LEADERBOARD_MAX_ENTRIES so this can't grow unbounded.
export const LEADERBOARD_KEY = 'gayz-leaderboard'
export const LEADERBOARD_MAX_ENTRIES = 10

export function loadLeaderboard() {
  try {
    const raw = localStorage.getItem(LEADERBOARD_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveLeaderboard(entries) {
  try {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(entries))
  } catch {
    // Storage unavailable - leaderboard just won't persist across sessions.
  }
}


// Lifetime "Total spent" (see _openProfilePanel/net worth) - same plain
// numeric localStorage pattern as traderTotalSales above.
export const TOTAL_SPENT_KEY = 'gayz-total-spent'

export function loadTotalSpent() {
  try {
    return Math.max(0, Number(localStorage.getItem(TOTAL_SPENT_KEY)) || 0)
  } catch {
    return 0
  }
}


// Points/coins and everything bought with them (skins, Shop stat perks) used
// to be purely in-run state that reset on every page reload, same as
// health/inventory/kills. Split out into its own persisted slice so the
// currency balance and anything already owned survive a reload, without
// touching the rest of the run-state reset behavior on death/respawn.
export const SHOP_PROGRESS_KEY = 'gayz-shop-progress'

export function loadShopProgress() {
  try {
    const raw = localStorage.getItem(SHOP_PROGRESS_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return {
      points: parsed.points || 0,
      coins: parsed.coins || 0,
      cash: parsed.cash || 0,
      gems: parsed.gems || 0,
      ownsShopSkin: parsed.ownsShopSkin || false,
      // Unopened crate stock, per CRATE_TIERS key (2026-09-21) - buying a
      // crate used to instantly roll its reward in one action; now buying
      // adds to this count and Inventory > Crates' own Open button is what
      // actually consumes one and rolls the reward, so a crate can sit
      // unopened across a reload same as anything else owned.
      crateStock: parsed.crateStock || {},
      // Inventory > Character skins bought in the Market, { skinId: count }
      // (2026-10-01). Numbers, so Cloud Save adds up buys/sells made on
      // two devices instead of one overwriting the other.
      charSkins: (parsed.charSkins && typeof parsed.charSkins === 'object') ? parsed.charSkins : {},
      // Hats and capes bought in Shop > Bundles, { id: count } (2026-11-25,
      // Cosmetics.js need.shop). Counts for the same Cloud Save reason.
      shopCosmetics: (parsed.shopCosmetics && typeof parsed.shopCosmetics === 'object') ? parsed.shopCosmetics : {},
    }
  } catch {
    return { points: 0, coins: 0, cash: 0, gems: 0, ownsShopSkin: false, crateStock: {}, charSkins: {}, shopCosmetics: {} }
  }
}

export function saveShopProgress(game) {
  try {
    const raw = localStorage.getItem(SHOP_PROGRESS_KEY)
    const json = JSON.stringify(keepUnknown(storedObject(raw), {
      points: game.points,
      coins: game.coins,
      cash: game.cash,
      gems: game.gems,
      ownsShopSkin: game.ownsShopSkin,
      crateStock: game.crateStock,
      charSkins: game.charSkins,
      shopCosmetics: game.shopCosmetics,
    }))
    // Skip identical writes - this runs after nearly every points/coins
    // change, and a localStorage write is synchronous on
    // the main thread. Compared against what's actually stored (not a
    // cached "last thing I wrote") so a write from elsewhere - a cloud
    // restore, an imported save - still gets overwritten exactly as it
    // always did; only a true no-op write is skipped.
    if (raw === json) return
    localStorage.setItem(SHOP_PROGRESS_KEY, json)
  } catch {
    // Storage unavailable - shop progress just won't persist across sessions.
  }
}
