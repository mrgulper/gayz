const STORAGE_KEY = 'gayz-achievements'
// Unlock timestamps (for the homepage "Recently Unlocked" feed) - added
// after the unlocked Set above already existed, so this is forward-only:
// achievements unlocked before this shipped have no recorded time and
// simply never appear in the feed, rather than backfilling a fake time.
const UNLOCK_TIMES_KEY = 'gayz-achievement-unlock-times'

// Each achievement is unlocked by a direct Game.js call - see
// _onPlayEvent (Map 1 runs report kills, waves and the run's end). titleKey looks up
// the display name in i18n.js.
// tag/color: a short 2-letter monogram + accent color, used only by the
// Achievements panel's badges to
// render a pin-able badge. Colored-swatch-with-text, not an emoji glyph -
// this project's established "no-emoji UI" convention.
// hintKey (Online Features batch, round 4): a locked-state description of
// how to unlock, shown in the Achievements panel instead of a bare "???"
// with zero guidance.
// category: added for the Achievements panel's category filter (Game.js's
// _renderAchievementsPanel) - a hand-assigned grouping, not derived from
// anything else, since nothing else in this data already carries that
// classification.
export const ACHIEVEMENTS = [
  { id: 'first_blood', titleKey: 'achFirstBlood', tag: 'FB', color: '#c9564a', hintKey: 'achHintFirstBlood', category: 'combat' },
  { id: 'survivor_5', titleKey: 'achSurvivor5', tag: '5N', color: '#6fa8dc', hintKey: 'achHintSurvivor5', category: 'survival' },
  { id: 'survivor_10', titleKey: 'achSurvivor10', tag: '10N', color: '#6fa8dc', hintKey: 'achHintSurvivor10', category: 'survival' },
  { id: 'centurion', titleKey: 'achCenturion', tag: '100', color: '#d9bc4a', hintKey: 'achHintCenturion', category: 'combat' },
  { id: 'first_death', titleKey: 'achFirstDeath', tag: 'RIP', color: '#8a6d47', hintKey: 'achHintFirstDeath', category: 'survival' },
  { id: 'meat_grinder', titleKey: 'achMeatGrinder', tag: 'MG', color: '#c9564a', hintKey: 'achHintMeatGrinder', category: 'combat' },
  { id: 'nightmare_survivor_5', titleKey: 'achNightmareSurvivor5', tag: 'N5', color: '#c9564a', hintKey: 'achHintNightmareSurvivor5', category: 'survival' },
  { id: 'nightmare_conqueror', titleKey: 'achNightmareConqueror', tag: 'NC', color: '#c9564a', hintKey: 'achHintNightmareConqueror', category: 'survival' },
  // 2026-10-09 batch ("add more achievements") - each one is read from
  // what a Map 1 run reports (Game.js _onPlayEvent).
  { id: 'giant_slayer', titleKey: 'achGiantSlayer', tag: 'GS', color: '#c9564a', hintKey: 'achHintGiantSlayer', category: 'combat' },
  { id: 'headhunter', titleKey: 'achHeadhunter', tag: 'HH', color: '#d9bc4a', hintKey: 'achHintHeadhunter', category: 'combat' },
  { id: 'up_close', titleKey: 'achUpClose', tag: 'UC', color: '#8a6d47', hintKey: 'achHintUpClose', category: 'combat' },
  { id: 'arsenal', titleKey: 'achArsenal', tag: 'AR', color: '#6fa8dc', hintKey: 'achHintArsenal', category: 'combat' },
  { id: 'survivor_20', titleKey: 'achSurvivor20', tag: '20W', color: '#6fa8dc', hintKey: 'achHintSurvivor20', category: 'survival' },
  { id: 'holding_the_line', titleKey: 'achHoldingTheLine', tag: 'HL', color: '#7fb069', hintKey: 'achHintHoldingTheLine', category: 'survival' },
  { id: 'marathon', titleKey: 'achMarathon', tag: 'MR', color: '#7fb069', hintKey: 'achHintMarathon', category: 'survival' },
  { id: 'treasure_hunter', titleKey: 'achTreasureHunter', tag: 'TH', color: '#d9bc4a', hintKey: 'achHintTreasureHunter', category: 'survival' },
  { id: 'fully_loaded', titleKey: 'achFullyLoaded', tag: 'FL', color: '#b07cc6', hintKey: 'achHintFullyLoaded', category: 'survival' },
  { id: 'deep_pockets', titleKey: 'achDeepPockets', tag: 'DP', color: '#d9bc4a', hintKey: 'achHintDeepPockets', category: 'survival' },
  // 2026-10-12 batch ("add more achievements for Zombie Survival") - again
  // only from what a Map 1 run reports, plus the career totals it adds to.
  { id: 'survivor_30', titleKey: 'achSurvivor30', tag: '30W', color: '#6fa8dc', hintKey: 'achHintSurvivor30', category: 'survival' },
  { id: 'massacre', titleKey: 'achMassacre', tag: 'MS', color: '#c9564a', hintKey: 'achHintMassacre', category: 'combat' },
  { id: 'untouchable', titleKey: 'achUntouchable', tag: 'UT', color: '#c9564a', hintKey: 'achHintUntouchable', category: 'combat' },
  { id: 'sharpshooter', titleKey: 'achSharpshooter', tag: 'SS', color: '#d9bc4a', hintKey: 'achHintSharpshooter', category: 'combat' },
  { id: 'boss_hunter', titleKey: 'achBossHunter', tag: 'BH', color: '#c9564a', hintKey: 'achHintBossHunter', category: 'combat' },
  { id: 'get_to_the_chopper', titleKey: 'achGetToTheChopper', tag: 'GC', color: '#7fb069', hintKey: 'achHintGetToTheChopper', category: 'survival' },
  { id: 'hardened', titleKey: 'achHardened', tag: 'HD', color: '#8a6d47', hintKey: 'achHintHardened', category: 'survival' },
  { id: 'apex_predator', titleKey: 'achApexPredator', tag: 'AP', color: '#c9564a', hintKey: 'achHintApexPredator', category: 'survival' },
  { id: 'glass_cannon', titleKey: 'achGlassCannon', tag: 'GL', color: '#6fa8dc', hintKey: 'achHintGlassCannon', category: 'survival' },
  { id: 'iron_will', titleKey: 'achIronWill', tag: 'IW', color: '#8a6d47', hintKey: 'achHintIronWill', category: 'survival' },
  { id: 'exterminator', titleKey: 'achExterminator', tag: '1K', color: '#d9bc4a', hintKey: 'achHintExterminator', category: 'combat' },
  { id: 'regular', titleKey: 'achRegular', tag: 'RG', color: '#7fb069', hintKey: 'achHintRegular', category: 'survival' },
  { id: 'fortune_hunter', titleKey: 'achFortuneHunter', tag: 'FH', color: '#d9bc4a', hintKey: 'achHintFortuneHunter', category: 'survival' },
  // 2026-10-16: skeletons (they join the waves from wave 3).
  { id: 'rattled', titleKey: 'achRattled', tag: 'RT', color: '#c9c3b4', hintKey: 'achHintRattled', category: 'combat' },
  { id: 'bone_collector', titleKey: 'achBoneCollector', tag: 'BC', color: '#c9c3b4', hintKey: 'achHintBoneCollector', category: 'combat' },
  { id: 'skeleton_key', titleKey: 'achSkeletonKey', tag: 'SK', color: '#c9c3b4', hintKey: 'achHintSkeletonKey', category: 'combat' },
  // 2026-10-17 batch ("add more achievements you can get in zombie
  // survival") - run results, career totals and the Upgrades panel.
  { id: 'survivor_40', titleKey: 'achSurvivor40', tag: '40W', color: '#6fa8dc', hintKey: 'achHintSurvivor40', category: 'survival' },
  { id: 'survivor_50', titleKey: 'achSurvivor50', tag: '50W', color: '#6fa8dc', hintKey: 'achHintSurvivor50', category: 'survival' },
  { id: 'endurance', titleKey: 'achEndurance', tag: 'EN', color: '#7fb069', hintKey: 'achHintEndurance', category: 'survival' },
  { id: 'tycoon', titleKey: 'achTycoon', tag: 'TY', color: '#d9bc4a', hintKey: 'achHintTycoon', category: 'survival' },
  { id: 'slaughterhouse', titleKey: 'achSlaughterhouse', tag: 'SH', color: '#c9564a', hintKey: 'achHintSlaughterhouse', category: 'combat' },
  { id: 'unstoppable', titleKey: 'achUnstoppable', tag: 'US', color: '#c9564a', hintKey: 'achHintUnstoppable', category: 'combat' },
  { id: 'dead_center', titleKey: 'achDeadCenter', tag: 'DC', color: '#d9bc4a', hintKey: 'achHintDeadCenter', category: 'combat' },
  { id: 'blade_master', titleKey: 'achBladeMaster', tag: 'BM', color: '#8a6d47', hintKey: 'achHintBladeMaster', category: 'combat' },
  { id: 'boss_slayer', titleKey: 'achBossSlayer', tag: 'BS', color: '#c9564a', hintKey: 'achHintBossSlayer', category: 'combat' },
  { id: 'bone_breaker', titleKey: 'achBoneBreaker', tag: 'BB', color: '#c9c3b4', hintKey: 'achHintBoneBreaker', category: 'combat' },
  { id: 'apocalypse', titleKey: 'achApocalypse', tag: '5K', color: '#d9bc4a', hintKey: 'achHintApocalypse', category: 'combat' },
  { id: 'veteran', titleKey: 'achVeteran', tag: 'VT', color: '#7fb069', hintKey: 'achHintVeteran', category: 'survival' },
  { id: 'well_equipped', titleKey: 'achWellEquipped', tag: 'WE', color: '#b07cc6', hintKey: 'achHintWellEquipped', category: 'survival' },
  { id: 'maxed_out', titleKey: 'achMaxedOut', tag: 'MX', color: '#b07cc6', hintKey: 'achHintMaxedOut', category: 'survival' },
  // 2026-10-24 batch ("make achievements to 72 ... 8x9") - 23 more Zombie
  // Survival ones: deeper waves, each difficulty and game mode, mutators,
  // and bigger single-run and career numbers (ProgressUI._onPlayEvent).
  { id: 'survivor_60', titleKey: 'achSurvivor60', tag: '60W', color: '#6fa8dc', hintKey: 'achHintSurvivor60', category: 'survival' },
  { id: 'survivor_75', titleKey: 'achSurvivor75', tag: '75W', color: '#6fa8dc', hintKey: 'achHintSurvivor75', category: 'survival' },
  { id: 'easy_rider', titleKey: 'achEasyRider', tag: 'ER', color: '#7fb069', hintKey: 'achHintEasyRider', category: 'survival' },
  { id: 'hard_knocks', titleKey: 'achHardKnocks', tag: 'HK', color: '#8a6d47', hintKey: 'achHintHardKnocks', category: 'survival' },
  { id: 'waking_nightmare', titleKey: 'achWakingNightmare', tag: 'WN', color: '#c9564a', hintKey: 'achHintWakingNightmare', category: 'survival' },
  { id: 'food_chain', titleKey: 'achFoodChain', tag: 'FC', color: '#c9564a', hintKey: 'achHintFoodChain', category: 'survival' },
  { id: 'rush_hour', titleKey: 'achRushHour', tag: 'RH', color: '#7fb069', hintKey: 'achHintRushHour', category: 'survival' },
  { id: 'globetrotter', titleKey: 'achGlobetrotter', tag: 'GT', color: '#7fb069', hintKey: 'achHintGlobetrotter', category: 'survival', mode: 'worldMap' },
  // 2026-12-07: the History Atlas (HistoryAtlas.js) - read its stories.
  { id: 'time_traveler', titleKey: 'achTimeTraveler', tag: 'TT', color: '#a45ad0', hintKey: 'achHintTimeTraveler', category: 'survival', mode: 'worldMap' },
  { id: 'historian', titleKey: 'achHistorian', tag: 'HI', color: '#a45ad0', hintKey: 'achHintHistorian', category: 'survival', mode: 'worldMap' },
  // 2026-12-07: the History Atlas map quiz - find 40 different countries.
  { id: 'map_master', titleKey: 'achMapMaster', tag: 'MM', color: '#a45ad0', hintKey: 'achHintMapMaster', category: 'survival', mode: 'worldMap' },
  // 2026-12-07: country cards - read 30 fun facts (each unlocks with its passport stamp).
  { id: 'fact_finder', titleKey: 'achFactFinder', tag: 'FF', color: '#a45ad0', hintKey: 'achHintFactFinder', category: 'survival', mode: 'worldMap' },
  // 2026-12-07: landmark stories - reach every landmark and read its story.
  { id: 'wonder_wanderer', titleKey: 'achWonderWanderer', tag: 'WW', color: '#a45ad0', hintKey: 'achHintWonderWanderer', category: 'survival', mode: 'worldMap' },
  // 2026-12-07: Where Am I? (WhereAmI.js) - a guess within 150 km.
  { id: 'sharp_eye', titleKey: 'achSharpEye', tag: 'SE', color: '#a45ad0', hintKey: 'achHintSharpEye', category: 'survival', mode: 'worldMap' },
  // 2026-12-07: Explorer Voyages (Voyages.js) - follow every voyage to its end.
  { id: 'navigator', titleKey: 'achNavigator', tag: 'NV', color: '#a45ad0', hintKey: 'achHintNavigator', category: 'survival', mode: 'worldMap' },
  // 2026-12-07: Hello Collector (HelloCollector.js) - 20 different hellos.
  { id: 'polyglot', titleKey: 'achPolyglot', tag: 'PG', color: '#a45ad0', hintKey: 'achHintPolyglot', category: 'survival', mode: 'worldMap' },
  // 2026-12-07: Flag Painter (FlagPainter.js) - 20 different flags right.
  { id: 'flag_painter', titleKey: 'achFlagPainter', tag: 'FP', color: '#a45ad0', hintKey: 'achHintFlagPainter', category: 'survival', mode: 'worldMap' },
  // 2026-12-07: Volcano & Quake Map (Quakes.js) - every story read.
  { id: 'ring_of_fire', titleKey: 'achRingOfFire', tag: 'RF', color: '#a45ad0', hintKey: 'achHintRingOfFire', category: 'survival', mode: 'worldMap' },
  // 2026-12-07: Animal Atlas (Animals.js) - every animal's fact read.
  { id: 'zoologist', titleKey: 'achZoologist', tag: 'ZO', color: '#a45ad0', hintKey: 'achHintZoologist', category: 'survival', mode: 'worldMap' },
  // 2026-12-07: Food Atlas (Foods.js) - every dish's story read.
  { id: 'food_critic', titleKey: 'achFoodCritic', tag: 'FC', color: '#a45ad0', hintKey: 'achHintFoodCritic', category: 'survival', mode: 'worldMap' },
  // 2026-12-11: Ocean Currents (OceanCurrents.js) - every current's story read.
  { id: 'oceanographer', titleKey: 'achOceanographer', tag: 'OC', color: '#2e7fd6', hintKey: 'achHintOceanographer', category: 'survival', mode: 'worldMap' },
  // 2026-12-07: Geodes (Geodes.js) - every kind of gem cracked open at camp.
  { id: 'rock_hound', titleKey: 'achRockHound', tag: 'RH', color: '#8a4fc4', hintKey: 'achHintRockHound', category: 'survival' },
  // 2026-11-23: finish the Training Ground (TrainingGround.js).
  { id: 'trained', titleKey: 'achTrained', tag: 'TG', color: '#7fb069', hintKey: 'achHintTrained', category: 'survival' },
  { id: 'horde_breaker', titleKey: 'achHordeBreaker', tag: 'HB', color: '#c9564a', hintKey: 'achHintHordeBreaker', category: 'survival' },
  { id: 'escalated', titleKey: 'achEscalated', tag: 'EQ', color: '#c9564a', hintKey: 'achHintEscalated', category: 'survival' },
  { id: 'boss_parade', titleKey: 'achBossParade', tag: 'BP', color: '#c9564a', hintKey: 'achHintBossParade', category: 'combat' },
  { id: 'trophy_hunter', titleKey: 'achTrophyHunter', tag: 'TR', color: '#d9bc4a', hintKey: 'achHintTrophyHunter', category: 'combat' },
  { id: 'iron_fortress', titleKey: 'achIronFortress', tag: 'IF', color: '#8a6d47', hintKey: 'achHintIronFortress', category: 'survival' },
  { id: 'hot_extraction', titleKey: 'achHotExtraction', tag: 'HX', color: '#7fb069', hintKey: 'achHintHotExtraction', category: 'survival' },
  { id: 'bare_bones', titleKey: 'achBareBones', tag: 'BN', color: '#8a6d47', hintKey: 'achHintBareBones', category: 'survival' },
  { id: 'speed_demon', titleKey: 'achSpeedDemon', tag: 'SD', color: '#c9564a', hintKey: 'achHintSpeedDemon', category: 'combat' },
  { id: 'body_count', titleKey: 'achBodyCount', tag: 'BY', color: '#c9564a', hintKey: 'achHintBodyCount', category: 'combat' },
  { id: 'killing_spree', titleKey: 'achKillingSpree', tag: 'KS', color: '#c9564a', hintKey: 'achHintKillingSpree', category: 'combat' },
  { id: 'eagle_eye', titleKey: 'achEagleEye', tag: 'EE', color: '#d9bc4a', hintKey: 'achHintEagleEye', category: 'combat' },
  { id: 'knife_party', titleKey: 'achKnifeParty', tag: 'KP', color: '#8a6d47', hintKey: 'achHintKnifeParty', category: 'combat' },
  { id: 'jackpot', titleKey: 'achJackpot', tag: 'JP', color: '#d9bc4a', hintKey: 'achHintJackpot', category: 'survival' },
  { id: 'all_nighter', titleKey: 'achAllNighter', tag: 'AN', color: '#7fb069', hintKey: 'achHintAllNighter', category: 'survival' },
  { id: 'extinction', titleKey: 'achExtinction', tag: 'EX', color: '#d9bc4a', hintKey: 'achHintExtinction', category: 'combat' },
  // Deliberately last in the array - see unlock()'s own completionist
  // check, which excludes this id from "every OTHER achievement."
  { id: 'completionist', titleKey: 'achCompletionist', tag: '★', color: '#d9bc4a', hintKey: 'achHintCompletionist', category: 'story' },
]

function loadUnlocked() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return new Set(raw ? JSON.parse(raw) : [])
  } catch {
    return new Set()
  }
}

function saveUnlocked(set) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]))
  } catch {
    // Storage unavailable - unlocks just won't persist across sessions.
  }
}

function loadUnlockTimes() {
  try {
    const raw = localStorage.getItem(UNLOCK_TIMES_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function saveUnlockTimes(obj) {
  try {
    localStorage.setItem(UNLOCK_TIMES_KEY, JSON.stringify(obj))
  } catch {
    // Storage unavailable - same best-effort as saveUnlocked above.
  }
}

export class Achievements {
  constructor(onUnlock) {
    this.unlocked = loadUnlocked()
    this.unlockTimes = loadUnlockTimes()
    this.onUnlock = onUnlock
  }

  // Safe to call repeatedly - a no-op once already unlocked.
  unlock(id) {
    if (this.unlocked.has(id)) return
    this.unlocked.add(id)
    saveUnlocked(this.unlocked)
    this.unlockTimes[id] = Date.now()
    saveUnlockTimes(this.unlockTimes)
    const def = ACHIEVEMENTS.find((a) => a.id === id)
    if (def && this.onUnlock) this.onUnlock(def)
    // Completionist - auto-unlocks once every OTHER achievement is earned.
    // Checked here rather than scattered across every unlock() call site in
    // Game.js, so any achievement added later automatically counts toward
    // it for free.
    if (id !== 'completionist' && !this.unlocked.has('completionist')) {
      const others = ACHIEVEMENTS.filter((a) => a.id !== 'completionist')
      if (others.every((a) => this.unlocked.has(a.id))) this.unlock('completionist')
    }
  }

  // Homepage "Recently Unlocked" feed - only ever includes ids present in
  // unlockTimes (see UNLOCK_TIMES_KEY's own comment on why that's not
  // every unlocked achievement).
  getRecentUnlocks(n) {
    return Object.keys(this.unlockTimes)
      .sort((a, b) => this.unlockTimes[b] - this.unlockTimes[a])
      .slice(0, n)
      .map((id) => ACHIEVEMENTS.find((a) => a.id === id))
      .filter(Boolean)
  }
}
