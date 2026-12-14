// Settings store (moved out of Game.js, 2026-12-01): the player ID, loading
// and saving the settings in localStorage, the defaults, and the homepage
// nav order cleanup. Game.js re-exports all of it, so old imports still work.
import { PLAY_GAME_MODES } from './PlayRules.js'
import { CLEAN_DEFAULT_COLOR, BRAND_PINK, normalizeHex, uiThemeOf } from './CleanTheme.js'
import { parseMoreSettings, moreDefaults } from './MoreSettings.js'
import { GRAPHICS_LEVELS } from './GraphicsLevels.js'
import { DM_MODE_IDS } from './DeathmatchModes.js'
import { dmTimePick, dmWeatherPick } from './DeathmatchNight.js'
import { dmPerkPick } from './DeathmatchLoadout.js'
import { DIFFICULTY_PRESETS } from './Game.js'
import { MAX_GOALS } from './GameHelpers.js'

export const SETTINGS_STORAGE_KEY = 'gayz-settings'

// Corner-badge player ID - 5-10 uppercase letters/digits (random length
// since 2026-11-15; it was always exactly 6 before, and those old 6-letter
// IDs still count as valid, so nobody's ID changes). Generated once and kept
// stable for that account. A player can buy a custom one in the Shop
// (ShopIdentity.js). Distinct from the nickname.
export const PLAYER_ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
export const PLAYER_ID_MIN = 5
export const PLAYER_ID_MAX = 10
export const PLAYER_ID_RE = /^[A-Z0-9]{5,10}$/
export function isValidPlayerId(id) {
  return typeof id === 'string' && PLAYER_ID_RE.test(id)
}
export function _generatePlayerId() {
  const length = PLAYER_ID_MIN + Math.floor(Math.random() * (PLAYER_ID_MAX - PLAYER_ID_MIN + 1))
  let id = ''
  for (let i = 0; i < length; i++) id += PLAYER_ID_CHARS[Math.floor(Math.random() * PLAYER_ID_CHARS.length)]
  return id
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    // A genuinely new player (no settings saved at all yet) gets a
    // "Survivor####" starter nickname instead of a blank field (changed
    // 2026-09-11 from "Warrior####", to match the "Survivor" wording
    // _defaultNickname() already uses elsewhere for the blank-nickname
    // fallback) - an existing player who has settings saved but left
    // their nickname blank on purpose keeps it blank, never overwritten
    // on a later load.
    const defaultNickname = raw ? '' : `Survivor${Math.floor(1000 + Math.random() * 9000)}`
    const settings = {
      language: parsed.language || 'en',
      masterVolume: parsed.masterVolume ?? 100,
      sfxVolume: parsed.sfxVolume ?? 100,
      ambientVolume: parsed.ambientVolume ?? 100,
      muteOnTabBlur: parsed.muteOnTabBlur ?? false,
      positionalAudio: parsed.positionalAudio ?? true,
      difficulty: DIFFICULTY_PRESETS[parsed.difficulty] ? parsed.difficulty : 'normal',
      sensitivity: parsed.sensitivity ?? 100,
      invertY: parsed.invertY ?? false,
      fov: parsed.fov ?? 75,
      // Replaced the old boolean 'colorblind' toggle with a 3-way mode
      // (off/redgreen/blueyellow) - redgreen covers protanopia/deuteranopia
      // (the old single mode, unchanged) and blueyellow is a new,
      // genuinely different palette for tritanopia, which the old amber/
      // blue scheme actually sat right on top of (amber-vs-blue is exactly
      // the hue pair tritanopes confuse - see Accessibility.js). Migrates
      // an old save's boolean straight across so nobody's existing
      // preference silently resets to Off.
      colorblindMode: parsed.colorblindMode ?? (parsed.colorblind ? 'redgreen' : 'off'),
      performanceMode: parsed.performanceMode ?? false,
      // "Don't ask again" on the lag warning (LagWarning.js).
      lagWarnOff: parsed.lagWarnOff === true,
      reduceFlashing: parsed.reduceFlashing ?? false,
      clanId: typeof parsed.clanId === 'string' ? parsed.clanId : null,
      clanTag: typeof parsed.clanTag === 'string' ? parsed.clanTag : null,
      clanName: typeof parsed.clanName === 'string' ? parsed.clanName : null,
      // This month's clan XP ({ month, clanId, xp }, Xp.js). Missing from
      // this list until 2026-10-26, so every reload dropped it and the next
      // leaderboard upload (a full replace) wiped it online too - clans sat
      // at 0 XP.
      clanXp: (parsed.clanXp && typeof parsed.clanXp === 'object' && typeof parsed.clanXp.clanId === 'string' && typeof parsed.clanXp.month === 'string')
        ? { month: parsed.clanXp.month, clanId: parsed.clanXp.clanId, xp: Math.max(0, Math.floor(Number(parsed.clanXp.xp) || 0)) }
        : null,
      toastDuration: parsed.toastDuration ?? 100,
      crosshairColor: parsed.crosshairColor || '#ffffff',
      crosshairSize: parsed.crosshairSize ?? 100,
      autoQuality: parsed.autoQuality ?? true,
      fpsCap: parsed.fpsCap ?? 0,
      invertScrollWeaponSwitch: parsed.invertScrollWeaponSwitch ?? false,
      mutedChatPlayers: Array.isArray(parsed.mutedChatPlayers) ? parsed.mutedChatPlayers : [],
      // Private per-player notes (Other Profile popup) - keyed by the
      // OTHER player's stable playerId, never synced anywhere, only ever
      // read/written by this local client. A plain object (not an array)
      // since lookup is always "the note for THIS specific playerId."
      playerNotes: (parsed.playerNotes && typeof parsed.playerNotes === 'object') ? parsed.playerNotes : {},
      friendPresenceNotify: parsed.friendPresenceNotify ?? true,
      timeFormat: parsed.timeFormat === '24h' ? '24h' : '12h',
      autoSaveFrequencySec: parsed.autoSaveFrequencySec ?? 30,
      hudFpsCounter: parsed.hudFpsCounter ?? true,
      achievementToasts: parsed.achievementToasts ?? true,
      rankUpToasts: parsed.rankUpToasts ?? true,
      leaderboardRankAlerts: parsed.leaderboardRankAlerts ?? true,
      weeklyChallengeReminder: parsed.weeklyChallengeReminder ?? true,
      lowCurrencyReminder: parsed.lowCurrencyReminder ?? true,
      backupReminder: parsed.backupReminder ?? true,
      lastExportAt: parsed.lastExportAt || 0,
      confirmSignOut: parsed.confirmSignOut ?? false,
      stayEmbedSignedIn: parsed.stayEmbedSignedIn ?? true,
      anonymousLeaderboard: parsed.anonymousLeaderboard ?? false,
      shareTelemetry: parsed.shareTelemetry ?? true,
      autoDeclineFriendRequests: parsed.autoDeclineFriendRequests ?? false,
      exactLastSeen: parsed.exactLastSeen ?? false,
      rememberSettingsTab: parsed.rememberSettingsTab ?? false,
      lastSettingsTab: parsed.lastSettingsTab || 'general',
      confirmRemoveFriend: parsed.confirmRemoveFriend ?? false,
      reduceBgEffects: parsed.reduceBgEffects ?? false,
      disasterBreakAll: parsed.disasterBreakAll ?? false,
      // Settings added 2026-10-30 (GameplaySettings.js).
      crosshairStyle: ['cross', 'dot', 'circle'].includes(parsed.crosshairStyle) ? parsed.crosshairStyle : 'cross',
      damageNumbers: parsed.damageNumbers ?? true,
      zombieNameTags: parsed.zombieNameTags ?? true,
      showOtherSprays: parsed.showOtherSprays ?? true,
      snowballsAllYear: parsed.snowballsAllYear ?? false,
      coldNights: parsed.coldNights ?? true,
      autoPickup: parsed.autoPickup ?? true,
      confirmRareDrop: parsed.confirmRareDrop ?? true,
      darkAreaBoost: parsed.darkAreaBoost ?? false,
      colorblindRarity: parsed.colorblindRarity ?? false,
      sprintMode: parsed.sprintMode === 'toggle' ? 'toggle' : 'hold',
      // Added 2026-10-31: jump up 1-block steps by walking into them, and
      // how team battles are drawn (TeamBattle.js).
      autoJump: parsed.autoJump ?? false,
      // Added 2026-11-01: the view bobs and sways while walking.
      viewBobbing: parsed.viewBobbing ?? true,
      battleView: parsed.battleView === '2d' ? '2d' : '3d',
      zombieVolume: Number.isFinite(parsed.zombieVolume) ? Math.max(0, Math.min(100, parsed.zombieVolume)) : 100,
      skinDesignerHighContrast: parsed.skinDesignerHighContrast ?? false,
      oneHandedLayout: parsed.oneHandedLayout ?? false,
      homepageGreeting: typeof parsed.homepageGreeting === 'string' ? parsed.homepageGreeting.slice(0, 40) : '',
      whatsNewEveryLaunch: parsed.whatsNewEveryLaunch ?? false,
      // Corner-badge ID (see _generatePlayerId above) - unlike nickname,
      // this always backfills if missing (not just for a fully-fresh
      // player), since it's a new field every already-existing save is
      // missing the first time this ships. Also regenerates once for any
      // existing player whose saved id predates the fixed 6-character
      // length (the old format was randomly 6-10 characters) - a one-time
      // move onto the new format, not something that keeps re-rolling.
      // playerIdRegenerated (below) is read by the immediate-persist guard
      // a few lines down - without it, this "one-time" regeneration wasn't
      // actually one-time: the old-length check kept failing on every
      // load (nothing here ever writes the fresh id back for that specific
      // case, only the "missing entirely" case), so a player with a
      // legacy long id got a brand new RANDOM id every single reload,
      // never persisted, until some unrelated settings change happened to
      // save it - found live 2026-09-11 from a player reporting their
      // corner-badge id kept changing on every plain refresh.
      playerId: isValidPlayerId(parsed.playerId) ? parsed.playerId : _generatePlayerId(),
      nickname: parsed.nickname || defaultNickname,
      // Nickname color (see nickname display sites - Hardcore Memorial, kill
      // feed) - a plain hex string like crosshairColor above, not tied to
      // any purchase.
      nicknameColor: parsed.nicknameColor || '#ffffff',
      // A real uploaded Minecraft skin PNG (see MenuAvatar3D.js's UV
      // support + _bindSkinUpload/_applyStoredSkin below), stored as a
      // data URL so it survives a reload without needing a server. null
      // means "no custom skin, use the default flat-color character."
      customSkinDataUrl: typeof parsed.customSkinDataUrl === 'string' ? parsed.customSkinDataUrl : null,
      // Locked skins/guns in the Inventory ('character:<id>' / 'weapon:<id>',
      // InventoryUI.js): no Market or Sell while locked.
      lockedSkins: Array.isArray(parsed.lockedSkins) ? parsed.lockedSkins.filter((x) => typeof x === 'string' && x.length <= 80).slice(0, 1000) : [],
      // Profile bio - free text, capped at 250 chars (see _renderProfileBio).
      // 5000, not a hard product decision so much as "no real limit, but
      // still some sane ceiling" (2026-09-23, explicit "write as much as
      // you want" request) - was 250.
      bio: typeof parsed.bio === 'string' ? parsed.bio.slice(0, 5000) : '',
      // Private notes (Profile > Hidden) - only ever shown to you, never published.
      privateNotes: typeof parsed.privateNotes === 'string' ? parsed.privateNotes.slice(0, 5000) : '',
      // Streaming-safe mode (see _updateStreamSafeVisibility) - hides the
      // fps/ms/draw-calls debug overlay specifically, leaving the rest of
      // the HUD untouched.
      streamSafeMode: parsed.streamSafeMode ?? false,
      defaultTag: parsed.defaultTag || null,
      // Guest Mode (Local Sharing batch) - lets someone else play a run on
      // this save without it touching bestStats/careerStats/leaderboards
      // (see _recordRunEnd's own guard), so a shared/borrowed computer's
      // owner doesn't get their stats muddied by a one-off guest run.
      guestMode: parsed.guestMode ?? false,
      loadout: 'balanced', // Choose Class was removed (2026-10-11) - every run is Balanced
      // Game Modes grid (Choose Your Challenge) - 'classic' is plain
      // Zombie Survival, no special mutator. zombieDefense/bossHunt/
      // zombieRush/zombieExtraction are all real, built modes (PlayRules.js
      // PLAY_GAME_MODES) - see _bindGameModeSelect for how picking one
      // drives its matching settings.mutators.* flag.
      selectedGameMode: PLAY_GAME_MODES.includes(parsed.selectedGameMode) ? parsed.selectedGameMode : 'classic',
      // Team Deathmatch's team size (players a side, 1-4; Game Mode > Deathmatch).
      tdmSize: Number.isInteger(parsed.tdmSize) && parsed.tdmSize >= 1 && parsed.tdmSize <= 4 ? parsed.tdmSize : 4,
      // Deathmatch's map (Game Mode > Deathmatch; DeathmatchMaps.js checks it).
      dmMap: typeof parsed.dmMap === 'string' ? parsed.dmMap : 'smallTown',
      // Custom map's Map Editor slot (0-9; DeathmatchCustom.js).
      dmCustomSlot: Number.isInteger(parsed.dmCustomSlot) && parsed.dmCustomSlot >= 0 && parsed.dmCustomSlot <= 9 ? parsed.dmCustomSlot : 0,
      // Deathmatch's mode (Game Mode > Deathmatch; DeathmatchModes.js checks it).
      dmVariant: DM_MODE_IDS.includes(parsed.dmVariant) ? parsed.dmVariant : 'classic',
      // Deathmatch Match row: Casual or Ranked (DeathmatchRanked.js).
      dmRanked: parsed.dmRanked === true,
      // Deathmatch bot difficulty, a percent (25-200; Game Mode > Deathmatch).
      dmBotSkill: Number.isInteger(parsed.dmBotSkill) && parsed.dmBotSkill >= 25 && parsed.dmBotSkill <= 200 ? parsed.dmBotSkill : 100,
      // Deathmatch round length (minutes), kill target (0 = off), power-ups
      // (Game Mode > Deathmatch; DeathmatchRound.js checks them again).
      dmRoundMin: Number.isInteger(parsed.dmRoundMin) && parsed.dmRoundMin >= 1 && parsed.dmRoundMin <= 30 ? parsed.dmRoundMin : 5,
      dmKillTarget: parsed.dmKillTarget === 0 || (Number.isInteger(parsed.dmKillTarget) && parsed.dmKillTarget >= 5 && parsed.dmKillTarget <= 200) ? parsed.dmKillTarget : 0,
      dmPowerUps: parsed.dmPowerUps !== false,
      // Deathmatch Time + Weather rows (DeathmatchNight.js checks them again).
      dmTime: dmTimePick(parsed.dmTime),
      dmWeather: dmWeatherPick(parsed.dmWeather),
      // Deathmatch Loadout perk (DeathmatchLoadout.js).
      dmPerk: dmPerkPick(parsed.dmPerk),
      // 3-slot hotbar - slot 0 is whatever gun
      // was picked in the Play/Pause weapon picker, slots 1-2 are the fixed
      // M1911/Knife backup weapons every run starts with.
      hotbar: Array.isArray(parsed.hotbar) && parsed.hotbar.length === 3 ? parsed.hotbar : ['rifle', 'pistol', 'melee'],
      mutedBeforeVolumes: parsed.mutedBeforeVolumes || null,
      // Second Homepage batch - the Quick Language toggle's remembered
      // "most recent non-English pick" (see #quick-language-btn's handler).
      quickLanguageAlt: parsed.quickLanguageAlt || 'es',
      // Second Online Features batch - saved friends (now `{name, uid}`
      // objects, was a plain nickname string until the presence/status
      // batch needed a real uid to look status up by - normalize any
      // pre-existing plain-string entries here rather than a one-time
      // migration, since a saved friend re-accepted after that point
      // already writes the new shape anyway, see _respondToFriendRequest)
      // and every mutator id ever toggled on at least once (backs the
      // "you haven't tried X yet" spotlight nudge).
      // No limit on how many friends (2026-10-10 - it used to keep 5).
      savedFriends: Array.isArray(parsed.savedFriends)
        ? parsed.savedFriends.map((f) => (typeof f === 'string' ? { name: f, uid: null } : f))
        : [],
      // Presence status the player picks in the Friends panel - one of
      // 'online'/'idle'/'dnd'/'offline' (see _computeFriendStatus).
      statusMode: ['online', 'idle', 'dnd', 'offline'].includes(parsed.statusMode) ? parsed.statusMode : 'online',
      // Round 4 Online Features batch - region filter for the global
      // leaderboard (REGION_OPTIONS) and two extra accessibility modes
      // alongside the existing colorblind toggle.
      region: parsed.region || 'global',
      largeTextMode: parsed.largeTextMode ?? false,
      highContrastMode: parsed.highContrastMode ?? false,
      dyslexiaFont: parsed.dyslexiaFont ?? false,
      // Homepage background mood (see _applyBgMood) - 'auto' follows the
      // same seasonal date windows as EVENT_BANNERS, any other value is an
      // explicit user override that ignores the calendar.
      bgMood: parsed.bgMood || 'auto',
      // Homepage pet (HomePet.js) - 'auto' (your Pet Zombie), 'none',
      // 'pet' or 'c<creature id>'. Untrusted, so only those shapes.
      homePet: typeof parsed.homePet === 'string' && /^(auto|none|pet|c\d{1,15})$/.test(parsed.homePet) ? parsed.homePet : 'auto',
      // Hats & Capes worn (Cosmetics.js) - ids, '' for none.
      cosmeticHat: typeof parsed.cosmeticHat === 'string' ? parsed.cosmeticHat : '',
      cosmeticCape: typeof parsed.cosmeticCape === 'string' ? parsed.cosmeticCape : '',
      // Back item worn (BackItems.js, 2026-11-25) - an id, '' for none.
      cosmeticBack: typeof parsed.cosmeticBack === 'string' ? parsed.cosmeticBack : '',
      // Kill effect used (KillEffects.js, 2026-11-25) - an id, '' for none.
      killEffect: typeof parsed.killEffect === 'string' ? parsed.killEffect : '',
      // Walk trail used (WalkTrails.js, 2026-11-25) - an id, '' for none.
      walkTrail: typeof parsed.walkTrail === 'string' ? parsed.walkTrail : '',
      // Jump + death effects used (JumpDeathEffects.js, 2026-11-25) - ids, '' for none.
      jumpEffect: typeof parsed.jumpEffect === 'string' ? parsed.jumpEffect : '',
      deathEffect: typeof parsed.deathEffect === 'string' ? parsed.deathEffect : '',
      // Name style, chat bubble and profile frame used (NameChatStyles.js, 2026-11-25) - ids, '' for none.
      nameStyle: typeof parsed.nameStyle === 'string' ? parsed.nameStyle : '',
      chatBubble: typeof parsed.chatBubble === 'string' ? parsed.chatBubble : '',
      profileFrame: typeof parsed.profileFrame === 'string' ? parsed.profileFrame : '',
      // Sound packs used (SoundPacks.js, 2026-11-25) - ids, '' for the normal sound.
      killSound: typeof parsed.killSound === 'string' ? parsed.killSound : '',
      hitSound: typeof parsed.hitSound === 'string' ? parsed.hitSound : '',
      jumpSound: typeof parsed.jumpSound === 'string' ? parsed.jumpSound : '',
      stepSound: typeof parsed.stepSound === 'string' ? parsed.stepSound : '',
      // Gun skin used (GunSkins.js, 2026-11-25) - an id, '' for none.
      gunSkin: typeof parsed.gunSkin === 'string' ? parsed.gunSkin : '',
      // Pet hat, pet paint and ride paint used (PetRideLooks.js, 2026-11-25) - ids, '' for none.
      petHat: typeof parsed.petHat === 'string' ? parsed.petHat : '',
      petPaint: typeof parsed.petPaint === 'string' ? parsed.petPaint : '',
      ridePaint: typeof parsed.ridePaint === 'string' ? parsed.ridePaint : '',
      // Car Garage parts fitted to the go-kart (CarGarage.js, 2026-12-14) - ids, '' for none.
      carEngine: typeof parsed.carEngine === 'string' ? parsed.carEngine : '',
      carTires: typeof parsed.carTires === 'string' ? parsed.carTires : '',
      carBumper: typeof parsed.carBumper === 'string' ? parsed.carBumper : '',
      carArmor: typeof parsed.carArmor === 'string' ? parsed.carArmor : '',
      // Friends Voice Chat (FriendVoice.js, 2026-12-14): the "I am 13 or
      // older" check was answered yes, and the friends muted in voice (uids).
      friendVoiceAge: parsed.friendVoiceAge === true,
      voiceMuted: Array.isArray(parsed.voiceMuted) ? parsed.voiceMuted.filter((u) => typeof u === 'string' && u.length < 130).slice(-200) : [],
      // Graphics tab (see _bindGraphicsSettings). renderResolution is a
      // percentage fed into _basePixelRatio's pixel-ratio math, not a
      // separate render target size - docs/PERFORMANCE.md already ruled
      // resolution out as a fix for the real (CPU-bound) stutter, so this
      // is a genuine visual/GPU-cost lever, not a performance fix.
      // Potato players still on its old 60% move to its new 40%.
      renderResolution: parsed.graphicsLevel === 'potato' && parsed.renderResolution === 60 ? 40 : parsed.renderResolution ?? 100,
      brightness: parsed.brightness ?? 100,
      contrast: parsed.contrast ?? 100,
      // Default false to match this build's existing out-of-box behavior
      // (LOW_QUALITY_MODE already keeps shadows off) - an explicit opt-in
      // still works, see _resolveShadowsEnabled's own comment on why.
      shadowsEnabled: parsed.shadowsEnabled ?? false,
      shadowQuality: parsed.shadowQuality || 'medium',
      viewDistance: ['auto', 'short', 'medium', 'far', 'max'].includes(parsed.viewDistance) ? parsed.viewDistance : 'auto',
      liteTextures: parsed.liteTextures ?? false,
      // Settings > Graphics level; null until the game picks one for the
      // device (Game constructor, detectGraphicsLevel).
      graphicsLevel: GRAPHICS_LEVELS.includes(parsed.graphicsLevel) ? parsed.graphicsLevel : null,
      // true: the level was picked by the game (it may step it down when
      // a game runs too slow, PlayEntryUI._autoLowerGraphics); false: by
      // the player. null: from before 2026-10-31 (auto if it's the one
      // the device would get).
      graphicsLevelAuto: typeof parsed.graphicsLevelAuto === 'boolean' ? parsed.graphicsLevelAuto : null,
      grainIntensity: parsed.grainIntensity ?? 100,
      panelFlickerEnabled: parsed.panelFlickerEnabled ?? true,
      // Off by default - an opt-in accessibility enhancement, not a
      // baseline change to every button/input's default focus styling.
      focusRingMode: parsed.focusRingMode ?? false,
      homepageFpsCounter: parsed.homepageFpsCounter ?? false,
      selectedGoals: Array.isArray(parsed.selectedGoals) ? parsed.selectedGoals.slice(0, MAX_GOALS) : [],
      underlineLinks: parsed.underlineLinks ?? false,
      // {name, night} pairs already notified about (see
      // _checkFriendBeatNotifications) - prevents re-toasting the same
      // "X is ahead of you" fact every single page load; only re-fires if
      // that friend's bestNight climbs even higher, or clears once you
      // catch back up.
      friendBeatNotified: Array.isArray(parsed.friendBeatNotified) ? parsed.friendBeatNotified : [],
      // Third features batch - Personalization group.
      accentColor: parsed.accentColor || null,
      playBtnColor: parsed.playBtnColor || null,
      nicknameFont: parsed.nicknameFont || 'default',
      layoutDensity: parsed.layoutDensity || 'cozy',
      homeExtrasLayout: parsed.homeExtrasLayout === 'panel' ? 'panel' : 'cards',
      pinnedStat: parsed.pinnedStat || null,
      navOrder: _loadNavOrder(parsed.navOrder),
      // Third features batch - Accessibility group.
      uiFont: parsed.uiFont || 'default',
      textSpacing: parsed.textSpacing ?? 100,
      buttonSize: parsed.buttonSize ?? 100,
      reduceTransparency: parsed.reduceTransparency ?? false,
      cursorTrail: parsed.cursorTrail ?? false,
      crtScanlines: parsed.crtScanlines ?? false,
      weatherParticles: parsed.weatherParticles ?? true,
      hoverAudioCue: parsed.hoverAudioCue ?? false,
      highVisCursor: parsed.highVisCursor ?? false,
      captionBackground: parsed.captionBackground ?? false,
      themePreset: parsed.themePreset || 'none',
      // Old by default; Clean when picked (CleanTheme.js uiThemeOf).
      uiTheme: uiThemeOf(parsed),
      // Clean theme's one colour (General > Theme), '#rrggbb'.
      cleanColor: normalizeHex(parsed.cleanColor) || CLEAN_DEFAULT_COLOR,
      cleanBtnColor: normalizeHex(parsed.cleanBtnColor) || BRAND_PINK,
      // In a game, the screens wear the biome (on) or keep the theme (off).
      playBiomeLook: parsed.playBiomeLook ?? true,
      // The gun last picked at the start of a Map 1 run (PlayWeapons.js).
      playWeapon: typeof parsed.playWeapon === 'string' ? parsed.playWeapon : null,
      lastSeenBuildId: parsed.lastSeenBuildId || null,
      mutators: {
        hordeRush: parsed.mutators?.hordeRush ?? false,
        lootRush: parsed.mutators?.lootRush ?? false,
        bossRush: parsed.mutators?.bossRush ?? false,
        // Off by default - deliberately a toggle, not a replacement for
        // healing in the camp (BuildSurvival, REGEN_* in PlayRules.js).
        healthRegen: parsed.mutators?.healthRegen ?? false,
        ironMode: parsed.mutators?.ironMode ?? false,
        glassHouse: parsed.mutators?.glassHouse ?? false,
        zombieDefense: parsed.mutators?.zombieDefense ?? false,
        bossHunt: parsed.mutators?.bossHunt ?? false,
        zombieRush: parsed.mutators?.zombieRush ?? false,
        escalation: parsed.mutators?.escalation ?? false,
        // Hardcore Survival: a hunger meter (Hunger.js, 2026-11-06), off by default.
        hardcore: parsed.mutators?.hardcore ?? false,
      },
    }
    // Repairs a hotbar with empty (null) slots - a real save could have
    // gotten into this state from an old hotbar overwrite bug (fixed
    // 2026-08-20: assigning a weapon to an occupied slot used to just drop
    // the previous occupant instead of swapping it elsewhere). The array-shape check just above
    // only replaces the whole hotbar if it isn't a valid 3-length array,
    // so a save with e.g. ['rifle', null, null] passed through
    // untouched - backfill each null slot with the first default weapon
    // not already present elsewhere on the hotbar.
    // Guns that were removed (Nail Gun, Harpoon Gun, Glock 18 - 2026-10-10)
    // leave their slot empty, filled just below.
    settings.hotbar = settings.hotbar.map((id) => (['nailgun', 'harpoon', 'glock18'].includes(id) ? null : id))
    if (settings.hotbar.includes(null)) {
      const fallbacks = ['rifle', 'pistol', 'melee']
      for (let i = 0; i < settings.hotbar.length; i++) {
        if (settings.hotbar[i] !== null) continue
        const fill = fallbacks.find((id) => !settings.hotbar.includes(id))
        if (fill) settings.hotbar[i] = fill
      }
    }
    // The homepage name display's old default color (pale gold) is being
    // replaced with plain white - an existing save whose nicknameColor is
    // still exactly that old default (never touched via the Settings color
    // picker) gets migrated forward too, not just brand-new saves, since
    // the `parsed.nicknameColor || '#ffffff'` fallback above only ever
    // catches a genuinely missing field, never an already-persisted old
    // default value.
    if (settings.nicknameColor === '#ffe88a') settings.nicknameColor = '#ffffff'
    // A genuinely new player's generated defaults (starter nickname, etc.)
    // only exist in memory otherwise - persist them right away so a page
    // refresh before any real settings change doesn't silently generate a
    // second, different "Survivor####" and lose the first one. Also fires
    // for an EXISTING player whose saved settings predate the playerId
    // field (just backfilled above), OR whose playerId is in the old
    // pre-fixed-length format (also just regenerated above) - either way
    // that freshly-generated ID only lives in memory until their next
    // unrelated settings change, and would get silently REPLACED WITH A
    // DIFFERENT RANDOM ID (not just "lost once", but every single reload
    // in a loop) if they leave before that happens - this second OR
    // clause was missing until 2026-09-11 (see playerId's own comment
    // above), so every reload for an old-format account rolled a brand
    // new id that never saved, forever, until some unrelated setting
    // change happened to catch it.
    // A brand-new device starts with a plain top bar (no FPS, ms,
    // coordinates or chip name - 2026-11-27 first-5-minutes check-up);
    // older devices never saved this key, so they keep the tech info.
    if (!raw) parsed.topBarTech = false
    // Settings from the 2026-11-11 list (MoreSettingsList.js). (Before the
    // first save, so a new device saves its own topBarTech.)
    Object.assign(settings, parseMoreSettings(parsed))
    if (!raw || !isValidPlayerId(parsed.playerId)) localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
    return settings
  } catch {
    return defaultSettings()
  }
}

// Restore Default Settings (see _restoreDefaultSettings) reuses this exact
// same shape loadSettings' own catch-block fallback already used inline -
// extracted once so there's a single source of truth for "what are the
// defaults" instead of two copies drifting apart.

// Homepage nav order (Settings > Controls > Homepage). Every button in
// #menu-nav-buttons can be moved; an empty list means "the order the
// buttons are written in index.html". A saved list only holds ids, and
// any button it doesn't mention yet (one added to the game later) is
// slotted in right after the button it follows in index.html - see
// SettingsUI._navOrderIds and the matching inline script in index.html.
// The two fixed 8-button lists below were the defaults before every
// button became movable - a save still holding one never reordered
// anything, so it follows index.html instead. (They hold the Store
// button's old id, coinshop-btn - see NAV_ID_RENAMES.)
export const NAV_ORDER_OLD_DEFAULTS = [
  ['hub-btn', 'coinshop-btn', 'upgrades-btn', 'server-btn', 'friends-btn', 'quests-btn', 'menu-inventory-btn', 'achievements-btn'],
  ['hub-btn', 'coinshop-btn', 'upgrades-btn', 'server-btn', 'menu-inventory-btn', 'quests-btn', 'friends-btn', 'achievements-btn'],
]

// Homepage buttons whose id changed: a saved order keeps working.
export const NAV_ID_RENAMES = { 'coinshop-btn': 'store-btn' }

export function _loadNavOrder(saved) {
  if (!Array.isArray(saved)) return []
  if (NAV_ORDER_OLD_DEFAULTS.some((d) => d.join() === saved.join())) return []
  return saved.filter((id) => typeof id === 'string').map((id) => NAV_ID_RENAMES[id] || id).slice(0, 40)
}

export function defaultSettings() {
  return { ...moreDefaults(), language: 'en', playerId: _generatePlayerId(), masterVolume: 100, sfxVolume: 100, ambientVolume: 100, muteOnTabBlur: false, positionalAudio: true, difficulty: 'normal', sensitivity: 100, invertY: false, fov: 75, colorblindMode: 'off', autoQuality: true, fpsCap: 0, invertScrollWeaponSwitch: false, friendPresenceNotify: true, timeFormat: '12h', autoSaveFrequencySec: 30, hudFpsCounter: true, achievementToasts: true, rankUpToasts: true, leaderboardRankAlerts: true, weeklyChallengeReminder: true, lowCurrencyReminder: true, backupReminder: true, lastExportAt: 0, confirmSignOut: false, stayEmbedSignedIn: true, anonymousLeaderboard: false, shareTelemetry: true, autoDeclineFriendRequests: false, exactLastSeen: false, rememberSettingsTab: false, lastSettingsTab: 'general', confirmRemoveFriend: false, reduceBgEffects: false, disasterBreakAll: false, crosshairStyle: 'cross', damageNumbers: true, zombieNameTags: true, showOtherSprays: true, snowballsAllYear: false, coldNights: true, autoPickup: true, confirmRareDrop: true, darkAreaBoost: false, colorblindRarity: false, sprintMode: 'hold', autoJump: false, viewBobbing: true, battleView: '3d', zombieVolume: 100, skinDesignerHighContrast: false, oneHandedLayout: false, homepageGreeting: '', whatsNewEveryLaunch: false, reduceFlashing: false, clanId: null, clanTag: null, clanName: null, clanXp: null, toastDuration: 100, crosshairColor: '#ffffff', crosshairSize: 100, nickname: '', nicknameColor: '#ffffff', customSkinDataUrl: null, lockedSkins: [], bio: '', privateNotes: '', streamSafeMode: false, defaultTag: null, guestMode: false, loadout: 'balanced', selectedGameMode: 'classic', tdmSize: 4, dmMap: 'smallTown', dmCustomSlot: 0, dmVariant: 'classic', dmRanked: false, dmBotSkill: 100, dmRoundMin: 5, dmKillTarget: 0, dmPowerUps: true, dmTime: 'normal', dmWeather: 'normal', dmPerk: 'none', performanceMode: false, hotbar: ['rifle', 'pistol', 'melee'], mutedBeforeVolumes: null, quickLanguageAlt: 'es', savedFriends: [], mutedChatPlayers: [], playerNotes: {}, statusMode: 'online', region: 'global', largeTextMode: false, highContrastMode: false, dyslexiaFont: false, bgMood: 'auto', homePet: 'auto', cosmeticHat: '', cosmeticCape: '', cosmeticBack: '', killEffect: '', walkTrail: '', jumpEffect: '', deathEffect: '', nameStyle: '', chatBubble: '', profileFrame: '', killSound: '', hitSound: '', jumpSound: '', stepSound: '', gunSkin: '', petHat: '', petPaint: '', ridePaint: '', renderResolution: 100, brightness: 100, contrast: 100, shadowsEnabled: false, shadowQuality: 'medium', viewDistance: 'auto', liteTextures: false, graphicsLevel: null, graphicsLevelAuto: null, grainIntensity: 100, panelFlickerEnabled: true, focusRingMode: false, homepageFpsCounter: false, selectedGoals: [], underlineLinks: false, friendBeatNotified: [], accentColor: null, playBtnColor: null, nicknameFont: 'default', layoutDensity: 'cozy', homeExtrasLayout: 'cards', pinnedStat: null, navOrder: [], uiFont: 'default', textSpacing: 100, buttonSize: 100, reduceTransparency: false, cursorTrail: false, crtScanlines: false, weatherParticles: true, hoverAudioCue: false, highVisCursor: false, captionBackground: false, themePreset: 'none', uiTheme: 'old', cleanColor: CLEAN_DEFAULT_COLOR, cleanBtnColor: BRAND_PINK, playBiomeLook: true, playWeapon: null, lastSeenBuildId: null, mutators: { hordeRush: false, lootRush: false, bossRush: false, healthRegen: false, ironMode: false, glassHouse: false, zombieDefense: false, bossHunt: false, zombieRush: false, escalation: false, hardcore: false } }
}

let _settingsSavedPulseTimer = null
export function saveSettings(settings) {
  try {
    // Cloud Save picks this up through its change tracking (see
    // CloudSaveUI.installChangeTracking) - only when the stored value
    // actually changed, which matters because the settings autosave timer
    // calls this every ~30s. The old version stamped "unsynced change" and
    // queued a full upload on every call, so an idle device kept
    // re-uploading its stale save over newer progress from other devices.
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Storage unavailable (e.g. private browsing) - setting just won't persist.
  }
  // Subtle autosave confirmation - only pulses while the Settings panel is
  // actually open (a plain computed-style check, since this is a
  // standalone function with no `this`), debounced so a rapid slider drag
  // (many saveSettings calls per second) shows one steady pulse instead of
  // a flicker.
  const panel = document.getElementById('settings-panel')
  const indicator = document.getElementById('settings-saved-indicator')
  if (panel && indicator && getComputedStyle(panel).display !== 'none' && window.__game) {
    // Recently Changed / Undo - reuses window.__game (see the constructor's
    // own comment on why it's set) since this is a standalone function
    // with no `this` of its own, to live-update the diff on every change
    // while the panel is actually open. Its own diff already excludes
    // lastSettingsTab (written on every tab click, not a real change) -
    // reusing that same result here means clicking between tabs with
    // nothing actually changed no longer pulses "Saved" either, which it
    // used to (this indicator had no way to know a save was "just the tab
    // bookkeeping" until now, even after that exclusion was added to the
    // list below it).
    const hasRealChange = window.__game._renderRecentlyChangedList()
    if (hasRealChange) {
      indicator.classList.add('show')
      clearTimeout(_settingsSavedPulseTimer)
      _settingsSavedPulseTimer = setTimeout(() => indicator.classList.remove('show'), 1200)
    }
  }
}
