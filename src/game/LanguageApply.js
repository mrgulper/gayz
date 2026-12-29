// Language apply (moved out of Game.js, 2026-12-01): puts the picked language's
// text on every static label, placeholder and dropdown option in index.html.
import { renderPausedModes } from './PausedModes.js'
import * as GalleryUI from './GalleryUI.js'
import * as HomeUnlocks from './HomeUnlocks.js'
import { applyConsoleChanges } from './ConsoleChanges.js'
import { applyMoreText } from './MoreSettings.js'
import { t } from './i18n.js'
import { updateStaffButton } from './StaffPage.js'

// Mega i18n sweep (2026-09-05): hundreds of settings labels, dropdown options,
// panel buttons/headings, and placeholders across the whole app had never been
// wired to translation at all (not a regression - they were simply never
// connected when built). Rather than hundreds of individual .textContent = t(...)
// lines, these three maps drive one bulk-apply pass in _applyLanguage().
const SIMPLE_TEXT_I18N_KEYS = {
  // Profile rows and the friend list (also set by OnlineUI, but only once signed in).
  'profile-public-totalkills-label': 'statTotalKills',
  'profile-public-runsplayed-label': 'statRunsPlayed',
  'profile-public-longestsurvival-label': 'statLongestSurvival',
  'profile-public-lastrun-label': 'statLastRun',
  'other-profile-totalkills-label': 'statTotalKills',
  'other-profile-runsplayed-label': 'statRunsPlayed',
  'other-profile-longestsurvival-label': 'statLongestSurvival',
  'other-profile-lastrun-label': 'statLastRun',
  'add-friend-heading': 'addFriendHeading',
  'send-friend-request-btn': 'sendFriendRequestBtn',
  'cloudsave-friend-title': 'cloudsaveFriendTitle',
  // Commerce tabs (CommerceTabs.js, 2026-11-25).
  'commerce-shop-tab-shop': 'shopPanelTitle',
  'commerce-tab-shop': 'shopPanelTitle',
  'commerce-tab-market': 'skinModeMarket',
  'commerce-market-tab-market': 'skinModeMarket',
  'shop-group-deals': 'shopGroupDeals',
  'shop-group-looks': 'shopGroupLooks',
  'shop-group-fx': 'shopGroupFx',
  'shop-group-profile': 'shopGroupProfile',
  'shop-group-garage': 'shopGroupGarage',
  'shop-garage-heading': 'garageHeading',
  'shop-group-gems': 'shopGroupGems',
  'skip-to-play-link': 'skipToPlayLink',
  'build-menu-hint': 'buildMenuHint',
  'build-menu-title-main': 'buildMenuTitle',
  'build-menu-title-sub': 'buildMenuPaused',
  'build-menu-info-title': 'buildMenuQuickInfo',
  'build-menu-info-map-label': 'buildMenuCurrentMap',
  'build-menu-info-saved-label': 'buildMenuLastSaved',
  'build-menu-info-blocks-label': 'buildMenuBlocks',
  'build-menu-shortcuts-title': 'buildMenuShortcuts',
  'build-menu-tip-title': 'buildMenuTip',
  'build-mode-try-btn-label': 'buildModeTryBtn',
  'build-mode-play-btn-label': 'buildModePlayBtn',
  'map-select-3-tag': 'mapSelect3Tag',
  'build-mode-mirror-btn-label': 'buildModeMirrorBtn',
  'build-mode-line-btn-label': 'buildModeLineBtn',
  'build-mode-copy-btn-label': 'buildModeCopyBtn',
  'build-mode-paste-btn-label': 'buildModePasteBtn',
  'build-mode-rotate-btn-label': 'buildModeRotateBtn',
  'build-mode-fill-btn-label': 'buildModeFillBtn',
  'build-mode-replace-btn-label': 'buildModeReplaceBtn',
  'build-mode-shape-btn-label': 'buildModeShapeBtn',
  'build-mode-undo-btn-label': 'buildModeUndoBtn',
  'build-mode-redo-btn-label': 'buildModeRedoBtn',
  'build-mode-save-btn-label': 'buildModeSaveBtn',
  'build-mode-export-btn-label': 'buildModeExportBtn',
  'build-mode-import-btn-label': 'buildModeImportBtn',
  'build-mode-reset-btn-label': 'buildModeResetBtn',
  'build-mode-publish-btn-label': 'buildModePublishBtn',
  'build-mode-browse-btn-label': 'buildModeBrowseBtn',
  'build-mode-gallery-btn-label': 'buildModeGalleryBtn',
  'build-mode-quests-btn-label': 'mqMakerBtn',
  'build-mode-camp-btn-label': 'campSetBtn',
  'build-mode-clanhq-btn-label': 'hqSaveBtn',
  'clan-hq-heading': 'hqHeading',
  'market-view-buy': 'ahBuyNowTab',
  'market-view-auctions': 'ahAuctionsTab',
  'clan-hq-open-btn': 'hqOpenBtn',
  'clan-hq-banner-btn': 'hqBannerBtn',
  'build-mode-exit-btn-label': 'buildModeExitBtn',
  'community-maps-empty': 'shareEmpty',
  'community-maps-close-btn': 'communityBuildsCloseBtn',
  'community-maps-shared-label': 'shareYourCode',
  'community-maps-copy': 'shareCopyBtn',
  'community-maps-code-play': 'sharePlayBtn',
  'community-maps-code-edit': 'shareEditBtn',
  'community-maps-tab-new': 'shareTabNew',
  'community-maps-tab-likes': 'shareTabLikes',
  'community-maps-tab-plays': 'shareTabPlays',
  'build-together-title': 'buildModeTogetherBtn',
  'build-mode-together-btn-label': 'buildModeTogetherBtn',
  'build-together-host-btn': 'togetherHostBtn',
  'build-together-join-btn': 'togetherJoinBtn',
  'build-together-copy-btn': 'shareCopyBtn',
  'build-together-leave-btn': 'togetherLeaveBtn',
  'build-together-close-btn': 'communityBuildsCloseBtn',
  'chat-send-btn': 'chatSendBtn',
  'random-nickname-btn': 'randomNicknameBtn',
  'round-mode-hint': 'roundModeHint',
  'menu-player-tag': 'menuPlayerTagFallback',
  'settings-saved-indicator': 'settingsSavedIndicator',
  'fullscreen-label': 'fullscreenLabel',
  'fullscreen-btn': 'fullscreenBtn',
  'master-volume-label': 'masterVolumeLabel',
  'sfx-test-btn': 'sfxTestBtn',
  'gfx-resolution-label': 'gfxResolutionLabel',
  'gfx-brightness-label': 'gfxBrightnessLabel',
  'gfx-contrast-label': 'gfxContrastLabel',
  'gfx-shadows-label': 'gfxShadowsLabel',
  'settings-section-gfx-level-text': 'settingsSectionGfxLevel',
  'gfx-shadow-quality-label': 'gfxShadowQualityLabel',
  'gfx-view-distance-label': 'gfxViewDistanceLabel',
  'gfx-grain-label': 'gfxGrainLabel',
  'gfx-panel-flicker-label': 'gfxPanelFlickerLabel',
  'gfx-lite-textures-label': 'gfxLiteTexturesLabel',
  'graphics-reconnecting-text': 'graphicsReconnecting',
  'reset-graphics-defaults-btn': 'resetGraphicsDefaultsBtnLabel',
  'invert-y-label': 'invertYLabel',
  'colorblind-preview-normal-label': 'colorblindPreviewNormalLabel',
  'colorblind-preview-safe-label': 'colorblindPreviewSafeLabel',
  'large-text-label': 'largeTextLabel2',
  'dyslexia-font-label': 'dyslexiaFontLabel',
  'high-contrast-label': 'highContrastLabel2',
  'focus-ring-label': 'focusRingLabel',
  'underline-links-label': 'underlineLinksLabel',
  'text-spacing-label': 'textSpacingLabel',
  'button-size-label': 'buttonSizeLabel',
  'reduce-transparency-label': 'reduceTransparencyLabel',
  'hover-audio-cue-label': 'hoverAudioCueLabel',
  'high-vis-cursor-label': 'highVisCursorLabel',
  'caption-background-label': 'captionBackgroundLabel',
  'ui-font-label': 'uiFontLabel',
  'theme-preset-label': 'themePresetLabel',
  'cursor-trail-label': 'cursorTrailLabel',
  'crt-scanlines-label': 'crtScanlinesLabel',
  'accent-color-label': 'accentColorLabel',
  'accent-color-reset-btn': 'accentColorResetBtn',
  'play-btn-color-label': 'playBtnColorLabel',
  'play-btn-color-reset-btn': 'playBtnColorResetBtn',
  'nickname-font-label': 'nicknameFontLabel',
  'layout-density-label': 'layoutDensityLabel',
  'home-extras-layout-label': 'homeExtrasLayoutLabel',
  'today-panel-title': 'homeExtrasToday',
  'bg-mood-label': 'bgMoodLabel',
  'weather-particles-label': 'weatherParticlesLabel',
  'disaster-break-all-label': 'disasterBreakAllLabel',
  'crosshair-style-label': 'crosshairStyleLabel',
  'damage-numbers-label': 'damageNumbersLabel',
  'zombie-name-tags-label': 'zombieNameTagsLabel',
  'show-other-sprays-label': 'showOtherSpraysLabel',
  'snowballs-all-year-label': 'snowballsAllYearLabel',
  'cold-nights-label': 'coldNightsLabel',
  'auto-pickup-label': 'autoPickupLabel',
  'confirm-rare-drop-label': 'confirmRareDropLabel',
  'dark-area-boost-label': 'darkAreaBoostLabel',
  'colorblind-rarity-label': 'colorblindRarityLabel',
  'sprint-mode-label': 'sprintModeLabel',
  'auto-jump-label': 'autoJumpLabel',
  'view-bobbing-label': 'viewBobbingLabel',
  'battle-view-label': 'battleViewLabel',
  'zombie-volume-label': 'zombieVolumeLabel',
  'skin-designer-contrast-label': 'skinDesignerContrastLabel',
  'settings-section-gameplay': 'settingsSectionGameplay',
  'homepage-fps-label': 'homepageFpsLabel',
  'export-keybinds-btn': 'exportKeybindsBtn',
  'import-keybinds-btn': 'importKeybindsBtn',
  'import-keybinds-apply-btn': 'importKeybindsApplyBtn',
  'reset-audio-defaults-btn': 'resetAudioDefaultsBtn',
  'reset-controls-defaults-btn': 'resetControlsDefaultsBtn',
  'reset-gameplay-defaults-btn': 'resetGameplayDefaultsBtn',
  'reset-theme-defaults-btn': 'resetThemeDefaultsBtn',
  'restore-defaults-btn': 'restoreDefaultsBtnLabel',
  'storage-quota-warning': 'storageQuotaWarning',
  'export-settings-code-btn': 'exportSettingsCodeBtn',
  'import-settings-code-btn': 'importSettingsCodeBtn',
  'import-settings-code-apply-btn': 'importSettingsCodeApplyBtn',
  'theme-picker-clean-label': 'optUiThemeClean',
  'theme-clean-color-label': 'themeCleanColorLabel',
  'theme-clean-btn-color-label': 'themeCleanBtnColorLabel',
  'theme-picker-old-label': 'optUiThemeOld',
  'theme-picker-sakura-label': 'optUiThemeSakura',
  'theme-picker-monthly-label': 'optUiThemeMonthly',
  'play-biome-look-label': 'playBiomeLookLabel',
  'coming-soon-close-btn': 'comingSoonCloseBtn',
  // Friendship's tabs (Clan moved there from General, 2026-10-24).
  'friends-tab-friends': 'friendsTabList',
  'friends-tab-clan': 'generalTabClan',
  // General's Leaderboard tab, Settings' Theme tab (Theme moved there
  // from General, 2026-10-26), and the Pets button / panel / Shop heading.
  'general-tab-general': 'cloudsaveLeaderboardTitle',
  'general-tab-halloffame': 'hofTitle',
  'tab-theme': 'tabTheme',
  'tab-gameplay': 'tabGameplay',
  'pets-btn-label': 'inventoryPetsTitle',
  'pets-panel-title': 'inventoryPetsTitle',
  'shop-pets-heading': 'inventoryPetsTitle',
  'inventory-tab-cosmetics': 'inventoryCosmeticsTitle',
  'inventory-tab-zombiebook': 'inventoryBookTitle',
  'inventory-tab-bugbook': 'bugBookTitle',
  'game-mode-infection-label': 'topBarModeInfection',
  'game-mode-shrinking-zone-label': 'topBarModeShrinkingZone',
  'game-mode-speedrun-label': 'topBarModeSpeedrun',
  'game-mode-take-back-label': 'tbMode',
  'game-mode-horde-label': 'hdMode',
  'game-mode-tower-defense-label': 'topBarModeTowerDefense',
  'game-mode-zombie-boss-label': 'topBarModeZombieBoss',
  'game-mode-hide-seek-label': 'topBarModeHideSeek',
  'game-mode-capture-flag-label': 'topBarModeCaptureFlag',
  'game-mode-king-hill-label': 'topBarModeKingHill',
  'game-mode-zombie-soccer-label': 'topBarModeZombieSoccer',
  'game-mode-hot-potato-label': 'topBarModeHotPotato',
  'game-mode-zombie-bowling-label': 'topBarModeZombieBowling',
  'game-mode-paint-wars-label': 'topBarModePaintWars',
  'game-mode-build-battle-label': 'topBarModeBuildBattle',
  'game-mode-escape-room-label': 'topBarModeEscapeRoom',
  'game-mode-escape-race-label': 'topBarModeEscapeRace',
  'game-mode-floor-lava-label': 'topBarModeFloorLava',
  'game-mode-laser-tag-label': 'topBarModeLaserTag',
  'game-mode-mini-golf-label': 'topBarModeMiniGolf',
  'game-mode-freeze-tag-label': 'topBarModeFreezeTag',
  'game-mode-bomb-defuse-label': 'topBarModeBombDefuse',
  'game-mode-werewolf-night-label': 'topBarModeWerewolfNight',
  'game-mode-dodgeball-label': 'topBarModeDodgeball',
  'game-mode-musical-chairs-label': 'topBarModeMusicalChairs',
  'game-mode-simon-says-label': 'topBarModeSimonSays',
  'game-mode-prop-hunt-label': 'topBarModePropHunt',
  'game-mode-tug-of-war-label': 'topBarModeTugOfWar',
  'game-mode-quiz-show-label': 'topBarModeQuizShow',
  'game-mode-horde-boss-label': 'topBarModeHordeBoss',
  'game-mode-fashion-show-label': 'topBarModeFashionShow',
  'game-mode-road-trip-label': 'topBarModeRoadTrip',
  'game-mode-draw-guess-label': 'topBarModeDrawGuess',
  'game-mode-sumo-push-label': 'topBarModeSumoPush',
  'game-mode-rodeo-label': 'topBarModeRodeo',
  'game-mode-paper-planes-label': 'topBarModePaperPlanes',
  'game-mode-bridge-builder-label': 'topBarModeBridgeBuilder',
  'game-mode-domino-chain-label': 'topBarModeDominoChain',
  'game-mode-campfire-stories-label': 'topBarModeCampfireStories',
  'game-mode-tower-stack-label': 'topBarModeTowerStack',
  'game-mode-memory-match-label': 'topBarModeMemoryMatch',
  'game-mode-spot-change-label': 'topBarModeSpotChange',
  'game-mode-hamster-ball-label': 'topBarModeHamsterBall',
  'game-mode-sandcastle-label': 'topBarModeSandcastle',
  'game-mode-hair-salon-label': 'topBarModeHairSalon',
  'game-mode-pottery-wheel-label': 'topBarModePotteryWheel',
  'game-mode-limbo-label': 'topBarModeLimbo',
  'game-mode-zombie-curling-label': 'topBarModeZombieCurling',
  'game-mode-climbing-wall-label': 'topBarModeClimbingWall',
  'game-mode-lawn-mowing-label': 'topBarModeLawnMowing',
  'game-mode-zombie-volleyball-label': 'topBarModeZombieVolleyball',
  'game-mode-tightrope-walk-label': 'topBarModeTightropeWalk',
  'game-mode-cooking-contest-label': 'topBarModeCookingContest',
  'game-mode-relay-race-label': 'topBarModeRelayRace',
  'game-mode-fishing-derby-label': 'topBarModeFishingDerby',
  'game-mode-hot-dog-contest-label': 'topBarModeHotDogContest',
  'game-mode-word-scramble-label': 'topBarModeWordScramble',
  'game-mode-jump-rope-label': 'topBarModeJumpRope',
  'game-mode-rps-label': 'topBarModeRpsShowdown',
  'game-mode-sack-race-label': 'topBarModeSackRace',
  'game-mode-log-rolling-label': 'topBarModeLogRolling',
  'game-mode-egg-spoon-race-label': 'topBarModeEggSpoonRace',
  'game-mode-paper-boat-race-label': 'topBarModePaperBoatRace',
  'game-mode-red-light-label': 'topBarModeRedLightGreenLight',
  'game-mode-hula-hoop-label': 'topBarModeHulaHoop',
  'game-mode-water-balloon-label': 'topBarModeWaterBalloon',
  'game-mode-stilt-race-label': 'topBarModeStiltRace',
  'game-mode-leapfrog-label': 'topBarModeLeapfrogRelay',
  'game-mode-hot-air-race-label': 'topBarModeHotAirRace',
  'game-mode-conga-line-label': 'topBarModeCongaLine',
  'game-mode-dunk-tank-label': 'topBarModeDunkTank',
  'game-mode-pie-fight-label': 'topBarModePieFight',
  'game-mode-kart-race-label': 'topBarModeKartRace',
  'zombie-book-done': 'bookComplete',
  'inventory-pets-soon-title': 'inventoryPetsTitle',
  'inventory-pets-soon-text': 'inventoryPetsSoon',
  'inventory-pets-soon-tag': 'crateComingSoonTag',
  'clan-members-heading': 'clanMembersHeading',
  'clan-invite-send-btn': 'clanInviteSendBtn',
  'clan-requests-heading': 'clanRequestsHeading',
  'clan-make-btn': 'clanMakeBtn',
  'clan-create-btn': 'clanCreateBtn',
  'clan-ranking-heading': 'clanRankingHeading',
  'clan-request-name-btn': 'clanRequestNameBtn',
  'clan-subtab-myclan': 'clanSubtabMyClan',
  'clan-subtab-ranking': 'clanSubtabRanking',
  'hub-tab-survival': 'hubTabSurvival',
  'hub-tab-deathmatch': 'hubTabDeathmatch',
  'hub-tab-parkour': 'hubTabParkour',
  'hub-tab-minigames': 'mgTab',
  'hub-section-minigames': 'mgTab',
  'hub-minigames-hint': 'mgHint',
  'minigame-group-board': 'mgBoardGames',
  'minigame-chess-label': 'mgChess',
  'minigame-ck-label': 'bgGame_ck',
  'minigame-c4-label': 'bgGame_c4',
  'minigame-ttt-label': 'bgGame_ttt',
  'minigame-group-arcade': 'mgArcade',
  'minigame-hockey-label': 'ahTitle',
  'minigame-darts-label': 'dartTitle',
  'minigame-pinball-label': 'pinTitle',
  'minigame-claw-label': 'clawTitle',
  'minigame-plinko-label': 'plkTitle',
  'minigame-pusher-label': 'cpTitle',
  'minigame-group-puzzles': 'mgPuzzles',
  'minigame-cards-label': 'zcTitle',
  'minigame-jigsaw-label': 'jigTitle',
  'minigame-slide-label': 'slpTitle',
  'minigame-group-fair': 'mgFair',
  'minigame-ringtoss-label': 'rtTitle',
  'minigame-shoes-label': 'hsTitle',
  'minigame-duck-label': 'duckTitle',
  'minigame-group-skill': 'mgSkill',
  'minigame-striker-label': 'hsgTitle',
  'minigame-arm-label': 'awTitle',
  'minigame-wobble-label': 'wbtTitle',
  'minigame-group-toys': 'mgToys',
  'minigame-marbles-label': 'mbTitle',
  'minigame-jacks-label': 'jkTitle',
  'minigame-tops-label': 'tpTitle',
  'minigame-seesaw-label': 'mgSsTitle',
  'minigame-tireswing-label': 'mgTswTitle',
  'minigame-group-park': 'mgPark',
  'minigame-juggle-label': 'jgTitle',
  'minigame-hop-label': 'hopTitle',
  'minigame-candy-label': 'ccTitle',
  'minigame-group-artsound': 'mgArtSound',
  'minigame-spiro-label': 'syTitle',
  'minigame-morse-label': 'mrTitle',
  'minigame-harp-label': 'hrmTitle',
  'minigame-sculpt-label': 'mgIsTitle',
  'minigame-sea-label': 'mgSbTitle',
  'minigame-mancala-label': 'mgMcTitle',
  'minigame-pool-label': 'mgPoolTitle',
  'minigame-foos-label': 'mgFoosTitle',
  'minigame-tennis-label': 'mgTtTitle',
  'minigame-ice-label': 'mgIrTitle',
  'minigame-group-pocket': 'mgPocket',
  'minigame-flip-label': 'mgBfTitle',
  'minigame-wrap-label': 'bwTitle',
  'minigame-yoyo-label': 'yyTitle',
  'hub-section-parkour': 'hubTabParkour',
  'hub-parkour-hint': 'parkourHint',
  'hub-tab-testing': 'hubTabTesting',
  'hub-section-testing': 'hubTabTesting',
  'hub-testing-hint': 'testingHint',
  'game-mode-spin-ring-label': 'topBarModeSpinRing',
  'game-mode-obstacle-course-label': 'topBarModeObstacleCourse',
  'game-mode-duel-arena-label': 'topBarModeDuelArena',
  'hub-duel-hint': 'duelHint',
  'game-mode-deathmatch-label': 'topBarModeDeathmatch',
  'hub-dm-hint': 'dmHint',
  'game-mode-team-deathmatch-label': 'topBarModeTeamDeathmatch',
  'hub-tdm-hint': 'tdmHint',
  'tdm-size-custom': 'tdmSizeCustom',
  'hub-dm-ranked-hint': 'rkPick',
  'dm-ranked-casual': 'rkCasual',
  'dm-ranked-ranked': 'rkRanked',
  'hub-dm-mode-hint': 'dmModePick',
  'dm-mode-classic': 'dmModeClassic',
  'dm-mode-gunGame': 'dmModeGunGame',
  'dm-mode-oitc': 'dmModeOitc',
  'dm-mode-killConfirmed': 'dmModeKillConfirmed',
  'dm-mode-juggernaut': 'dmModeJuggernaut',
  'dm-mode-roulette': 'dmModeRoulette',
  'dm-mode-hardpoint': 'dmModeHardpoint',
  'dm-mode-bounty': 'dmModeBounty',
  'dm-mode-sticks': 'dmModeSticks',
  'dm-mode-lastBlock': 'dmModeLastBlock',
  'dm-mode-builder': 'dmModeBuilder',
  'dm-mode-lowGrav': 'dmModeLowGrav',
  'dm-mode-headshots': 'dmModeHeadshots',
  'dm-mode-domination': 'dmModeDomination',
  'dm-mode-bonk': 'dmModeBonk',
  'dm-mode-infected': 'dmModeInfected',
  'dm-mode-vip': 'dmModeVip',
  'dm-mode-snowball': 'dmModeSnowball',
  'dm-mode-paint': 'dmModePaint',
  'dm-mode-royale': 'dmModeRoyale',
  'hub-dm-streak-hint': 'dmStreakHint',
  'hub-dm-hook-hint': 'dmHookHint',
  'hub-dm-wall-hint': 'dmWallHint',
  'hub-dm-slide-hint': 'dmSlideHint',
  'hub-dm-ping-hint': 'dmPingHint',
  'hub-dm-bot-hint': 'dmBotPick',
  'dm-bot-easy': 'dmBotEasy',
  'dm-bot-normal': 'dmBotNormal',
  'dm-bot-hard': 'dmBotHard',
  'dm-bot-custom': 'tdmSizeCustom',
  'hub-dm-round-hint': 'dmRoundPick',
  'dm-round-3': 'dmRound3',
  'dm-round-5': 'dmRound5',
  'dm-round-10': 'dmRound10',
  'dm-round-custom': 'tdmSizeCustom',
  'hub-dm-target-hint': 'dmTargetPick',
  'dm-target-0': 'dmTargetOff',
  'dm-target-custom': 'tdmSizeCustom',
  'hub-dm-power-hint': 'dmPowerPick',
  'dm-power-on': 'dmPowerOn',
  'dm-power-off': 'dmPowerOff',
  'hub-dm-time-hint': 'dmTimePick',
  'dm-time-normal': 'dmTimeNormal',
  'dm-time-day': 'dmTimeDay',
  'dm-time-sunset': 'dmTimeSunset',
  'dm-time-night': 'dmTimeNight',
  'dm-time-lightsOut': 'dmTimeLightsOut',
  'dm-time-custom': 'tdmSizeCustom',
  'hub-dm-weather-hint': 'dmWeatherPick',
  'dm-weather-normal': 'dmTimeNormal',
  'dm-weather-clear': 'dmWeatherClear',
  'dm-weather-mediumRain': 'dmWeatherRain',
  'dm-weather-fog': 'dmWeatherFog',
  'dm-weather-thunderstorm': 'dmWeatherStorm',
  'dm-weather-mediumSnow': 'dmWeatherSnow',
  'dm-weather-custom': 'tdmSizeCustom',
  'hub-dm-map-hint': 'dmMapPick',
  'dm-map-smallTown': 'dmMapSmallTown',
  'dm-map-militaryBase': 'dmMapMilitaryBase',
  'dm-map-docks': 'dmMapDocks',
  'dm-map-rooftops': 'dmMapRooftops',
  'dm-map-supermarket': 'dmMapSupermarket',
  'dm-map-castle': 'dmMapCastle',
  'dm-map-islands': 'dmMapIslands',
  'dm-map-pirateCove': 'dmMapPirateCove',
  'dm-map-spaceStation': 'dmMapSpaceStation',
  'dm-map-jungleTemple': 'dmMapJungleTemple',
  'dm-map-snowyVillage': 'dmMapSnowyVillage',
  'dm-map-factory': 'dmMapFactory',
  'dm-map-kartArena': 'dmMapKartArena',
  'dm-map-wildWest': 'dmMapWildWest',
  'dm-map-custom': 'dmMapCustom',
  'hub-dm-custom-hint': 'dmCustomPick',
  'dm-custom-none': 'dmCustomNone',
  'hub-tab-custom': 'hubTabCustom',
  'server-tab-main': 'hubTabSurvival',
  'server-tab-deathmatch': 'hubTabDeathmatch',
  'server-tab-parkour': 'hubTabParkour',
  'server-tab-custom': 'hubTabCustom',
  'server-create-btn': 'serverCreateBtn',
  'server-chat-heading': 'serverChatHeading',
  'hub-custom-soon-label': 'hubCustomSoon',
  'achievements-tab-parkour': 'achievementsTabParkour',
  'quest-tab-rolling': 'questTabRolling',
  'quest-tab-season': 'spTab',
  'quest-tab-monthly': 'questTabMonthly',
  'quest-tab-yearly': 'questTabYearly',
  'quest-tab-lifetime': 'questTabLifetime',
  'monthly-quests-placeholder': 'monthlyQuestsPlaceholder',
  'lifetime-quests-placeholder': 'monthlyQuestsPlaceholder',
  'yearly-quests-placeholder': 'yearlyQuestsPlaceholder',
  'achievements-tab-survival': 'achievementsTabSurvival',
  // World Map is its own game mode tab next to Zombie Survival (2026-10-24).
  'hub-tab-worldmap': 'topBarModeWorldMap',
  'hub-section-worldmap': 'topBarModeWorldMap',
  'hub-worldmap-hint': 'hubWorldMapHint',
  'achievements-tab-worldmap': 'topBarModeWorldMap',
  'upgrades-tab-worldmap': 'topBarModeWorldMap',
  'upgrades-worldmap-title': 'comingSoonTitle',
  'upgrades-worldmap-text': 'upgradesModeComingSoon',
  'quest-mode-survival': 'achievementsTabSurvival',
  'quest-mode-worldmap': 'topBarModeWorldMap',
  'worldmap-quests-placeholder': 'monthlyQuestsPlaceholder',
  // Upgrades panel: one tab per game mode (2026-10-12) - only Zombie
  // Survival has upgrades so far.
  'upgrades-tab-upgrades': 'achievementsTabSurvival',
  'upgrades-tab-deathmatch': 'achievementsTabDeathmatch',
  'upgrades-tab-parkour': 'achievementsTabParkour',
  'upgrades-tab-custom': 'hubTabCustom',
  'upgrades-deathmatch-title': 'comingSoonTitle',
  'upgrades-parkour-title': 'comingSoonTitle',
  'upgrades-custom-title': 'comingSoonTitle',
  'upgrades-deathmatch-text': 'upgradesModeComingSoon',
  'upgrades-parkour-text': 'upgradesModeComingSoon',
  'upgrades-custom-text': 'upgradesModeComingSoon',
  'achievements-tab-deathmatch': 'achievementsTabDeathmatch',
  'print-achievements-btn': 'printAchievementsBtnLabel',
  'crate-monthly-coming-soon-tag': 'crateComingSoonTag',
  'shop-crate-section-heading': 'crateSectionHeading',
  'shop-skin-tryon-btn': 'skinInspect',
  'shop-tryon-label': 'shopTryOnLabel',
  'shop-tryon-back-btn': 'shopTryOnBack',
  'shop-skin-new-ribbon': 'shopNewRibbon',
  'shop-skin-rarity': 'skinRarityLegendary',
  'shop-identity-heading': 'shopIdentityHeading',
  'crate-spin-close-btn': 'crateSpinClose',
  'shop-name-title': 'shopNameTitle',
  'shop-name-text': 'shopNameText',
  'shop-id-title': 'shopIdTitle',
  'nickname-price-hint': 'nicknamePriceHint',
  'upload-skin-btn': 'uploadSkinBtn',
  'reset-skin-btn': 'resetSkinBtn',
  'profile-tab-public': 'profilePublicHeading',
  'profile-public-hint': 'profilePublicHint',
  'profile-public-id-label': 'profilePublicIdLabel',
  // Reusing #other-profile-panel's existing labels (already translated
  // into zh/hi/es) - same "Best Night"/"Best Kills"/"Achievements" text,
  // no reason to duplicate the key.
  'profile-public-bestwave-label': 'otherProfileBestwaveLabel',
  'profile-public-bestkills-label': 'otherProfileBestkillsLabel',
  'profile-public-achievements-label': 'otherProfileAchievementsLabel',
  'profile-public-beststreak-label': 'profilePublicBeststreakLabel',
  'profile-public-region-label': 'profilePublicRegionLabel',
  'profile-public-clan-label': 'profilePublicClanLabel',
  'profile-tab-hidden': 'profilePrivateHeading',
  'profile-tab-trophies': 'profileTabTrophies',
  'profile-tab-guestbook': 'guestbookHeading',
  'profile-trophies-hint': 'profileTrophiesHint',
  'profile-private-hint': 'profilePrivateHint',
  'stats-dashboard-heading': 'statsDashboardHeadingLabel',
  'pinned-stat-label': 'pinnedStatLabel',
  'cloudsave-offline-warning': 'cloudsaveOfflineWarning',
  'leaderboard-signin-note': 'leaderboardSignIn',
  'cloudsave-use-cloud-btn': 'cloudsaveUseCloudBtnLabel',
  'cloudsave-use-local-btn': 'cloudsaveUseLocalBtnLabel',
  'status-pick-label-online': 'friendStatusOnline',
  'status-pick-label-idle': 'friendStatusIdle',
  'status-pick-label-dnd': 'friendStatusDnd',
  'status-pick-label-offline': 'friendStatusOffline',
  'other-profile-loading': 'otherProfileLoading',
  'other-profile-none': 'otherProfileNone',
  'other-profile-bestwave-label': 'otherProfileBestwaveLabel',
  'other-profile-bestkills-label': 'otherProfileBestkillsLabel',
  'other-profile-beststreak-label': 'profilePublicBeststreakLabel',
  'other-profile-achievements-label': 'otherProfileAchievementsLabel',
  'other-profile-region-label': 'profilePublicRegionLabel',
  'credits-body-text': 'creditsBodyText',
  'credits-contact-text': 'creditsContactText',
  'credits-privacy-link': 'creditsPrivacyLink',
  'credits-terms-link': 'creditsTermsLink',
  'friends-own-id-label': 'friendsOwnIdLabel',
  'touch-more-actions-hint': 'touchMoreActionsHint',
  'achievements-category-label': 'achievementsCategoryLabel',
  'achievements-sort-label': 'achievementsSortLabel',
  'clan-invite-id-label': 'clanInviteIdLabel',
  'clan-create-name-label': 'clanCreateNameLabel',
  'clan-request-name-label': 'clanRequestNameLabel',
  'settings-section-hud': 'settingsSectionHud',
  'settings-section-notifications': 'settingsSectionNotifications',
  'settings-section-account-data': 'settingsSectionAccountData',
  'settings-section-social': 'settingsSectionSocial',
  'settings-section-homepage': 'settingsSectionHomepage',
  'settings-section-key-bindings': 'settingsSectionKeyBindings',
  'settings-section-settings-log': 'settingsSectionSettingsLog',
  'settings-log-clear': 'settingsLogClear',
  'settings-section-accessibility': 'settingsSectionAccessibility',
  'settings-section-misc': 'settingsSectionMisc',
  'settings-section-wellbeing': 'settingsSectionWellbeing',
  'settings-section-volume': 'settingsSectionVolume',
  'settings-section-sound-options': 'settingsSectionSoundOptions',
  'settings-section-performance': 'settingsSectionPerformance',
  'settings-section-rendering': 'settingsSectionRendering',
  'settings-section-effects': 'settingsSectionEffects',
  'settings-section-movement-aim': 'settingsSectionMovementAim',
  'settings-section-personalization': 'settingsSectionPersonalization',
  'settings-section-theme': 'settingsSectionTheme',
  'settings-section-save-backup': 'settingsSectionSaveBackup',
  'settings-section-danger-zone': 'settingsSectionDangerZone',
  'reset-general-defaults-btn': 'resetGeneralDefaultsBtn',
  'community-maps-title': 'communityBuildsTitle',
  'chat-tab-global': 'chatTabGlobal',
  'chat-tab-clan': 'chatTabClan',
  'hub-section-difficulty': 'hubSectionDifficulty',
  'hub-section-game-modes': 'hubSectionGameModes',
  'game-mode-group-survival': 'modeGroupSurvival',
  'game-mode-classic-label': 'topBarModeClassic',
  'game-mode-zombie-defense-label': 'topBarModeZombieDefense',
  'game-mode-boss-hunt-label': 'topBarModeBossHunt',
  'game-mode-zombie-rush-label': 'topBarModeZombieRush',
  'game-mode-zombie-extraction-label': 'topBarModeZombieExtraction',
  'game-mode-world-map-label': 'topBarModeWorldMap',
  'game-mode-group-party': 'modeGroupParty',
  'game-mode-group-races': 'modeGroupRaces',
  'game-mode-group-make': 'modeGroupMake',
  'hub-section-challenges-mutators': 'hubSectionChallengesMutators',
}

const PLACEHOLDER_I18N_KEYS = {
  'settings-log-search': 'settingsLogSearch',
  'community-maps-code': 'shareCodePlaceholder',
  'build-together-code': 'togetherCodePlaceholder',
  'chat-input': 'chatInputPlaceholder',
  'nickname-input': 'nicknameInputPlaceholder',
  'settings-search-input': 'settingsSearchInputPlaceholder',
  'homepage-greeting-input': 'homepageGreetingInputPlaceholder',
  'redeem-code-input': 'redeemCodePlaceholder',
  'shop-name-input': 'shopNamePlaceholder',
  'shop-id-input': 'shopIdPlaceholder',
  'import-keybinds-input': 'importKeybindsInputPlaceholder',
  'import-settings-code-input': 'importSettingsCodeInputPlaceholder',
  'clan-invite-id-input': 'clanInviteIdInputPlaceholder',
  'clan-create-name-input': 'clanCreateNameInputPlaceholder',
  'clan-request-name-input': 'clanRequestNameInputPlaceholder',
  'cloudsave-friend-input': 'cloudsaveFriendInputPlaceholder',
  'emoji-picker-search': 'emojiPickerSearchPlaceholder',
}

const SELECT_OPTION_I18N_KEYS = {
  'time-format-select': { '12h': 'optTimeFormat12h', '24h': 'optTimeFormat24h' },
  'fps-cap-select': { '0': 'optFpsUncapped', '60': 'optFps60', '120': 'optFps120', '144': 'optFps144' },
  'gfx-shadow-quality-select': { 'low': 'optShadowLow', 'medium': 'optShadowMedium', 'high': 'optShadowHigh' },
  'gfx-view-distance-select': { 'auto': 'optViewAuto', 'short': 'optViewShort', 'medium': 'optViewMedium', 'far': 'optViewFar', 'max': 'optViewMax' },
  'crosshair-style-select': { 'cross': 'optCrosshairCross', 'dot': 'optCrosshairDot', 'circle': 'optCrosshairCircle' },
  'sprint-mode-select': { 'hold': 'optSprintHold', 'toggle': 'optSprintToggle' },
  'battle-view-select': { '3d': 'optBattleView3d', '2d': 'optBattleView2d' },
  'colorblind-mode-select': { 'off': 'optColorblindOff', 'redgreen': 'optColorblindRedGreen', 'blueyellow': 'optColorblindBlueYellow' },
  'ui-font-select': { 'default': 'optUiFontDefault', 'mono': 'optUiFontMono', 'serif': 'optUiFontSerif', 'display': 'optUiFontDisplay' },
  'theme-preset-select': { 'none': 'optThemePresetDefault', 'sepia': 'optThemePresetSepia', 'darker': 'optThemePresetDarker', 'lighter': 'optThemePresetLighter' },
  'nickname-font-select': { 'default': 'optNicknameFontDefault', 'mono': 'optNicknameFontMono', 'serif': 'optNicknameFontSerif', 'display': 'optNicknameFontDisplay' },
  'layout-density-select': { 'cozy': 'optLayoutCozy', 'compact': 'optLayoutCompact' },
  'home-extras-layout-select': { 'cards': 'optHomeExtrasCards', 'panel': 'optHomeExtrasPanel' },
  'bg-mood-select': { 'auto': 'optBgMoodAutoSeasonal', 'timeofday': 'optBgMoodAutoLocal', 'sunny': 'optBgMoodSunny', 'none': 'optBgMoodNight', 'bloodmoon': 'optBgMoodBloodMoon', 'foggy': 'optBgMoodFoggy', 'amber': 'optBgMoodAmber' },
  'achievements-category-select': { 'all': 'optAchCatAll', 'combat': 'optAchCatCombat', 'survival': 'optAchCatSurvival', 'story': 'optAchCatStory', 'special': 'optAchCatSpecial' },
  'achievements-sort-select': { 'default': 'optAchSortDefault', 'achieved': 'optAchSortAchieved', 'incomplete': 'optAchSortIncomplete' },
  'pinned-stat-select': { '': 'optPinnedStatNone' },
  'cloudsave-region-select': { 'global': 'optRegionGlobal', 'na': 'optRegionNa', 'eu': 'optRegionEu', 'asia': 'optRegionAsia', 'sa': 'optRegionSa', 'oceania': 'optRegionOceania', 'africa': 'optRegionAfrica' },
}

// Re-renders every static UI string in the current language. Called once
// at startup and again whenever the player picks a different language.
export function _applyLanguage(game) {
  applyMoreText()
  // Deathmatch's rank line (DeathmatchRanked.js) is made from parts.
  game._dmRankedShow?.()
  // Game Mode panel search box (HubSearch.js) - placeholder + open results.
  game.hubSearch?.refreshText?.()
  game.hubFavorites?.render?.()
  game.notifyHistory?.refresh?.()
  game.shopWishlist?.render?.()
  document.getElementById('home-surprise-tag')?.replaceChildren(t('homeSurprise'))
  // The two guide NPCs' name tags (the ammo one names the interact key).
  for (const [elId, key] of Object.entries(SIMPLE_TEXT_I18N_KEYS)) {
    const el = document.getElementById(elId)
    if (el) el.textContent = t(key)
  }
  for (const [elId, key] of Object.entries(PLACEHOLDER_I18N_KEYS)) {
    const el = document.getElementById(elId)
    if (el) el.placeholder = t(key)
  }
  for (const [selId, valueKeyMap] of Object.entries(SELECT_OPTION_I18N_KEYS)) {
    const sel = document.getElementById(selId)
    if (!sel) continue
    for (const opt of sel.options) {
      const key = valueKeyMap[opt.value]
      if (key) opt.textContent = t(key)
    }
  }
  // Settings > Language grid's own labels (LANGUAGES[].nameKey/the
  // "Coming soon" tag) - rebuilds the whole grid rather than patching
  // individual .lang-name spans, which also keeps the active-state
  // highlight correct without a separate classList loop at the call
  // site (see _bindSettings, where game is first defined).
  game._renderLanguageGrid?.()
  document.querySelectorAll('.panel-close-hint').forEach((el) => {
    if (el.id === 'touch-more-actions-hint') return
    el.textContent = t('panelGenericCloseHint')
  })
  game._updateClanMyClanTabLabel()
  document.getElementById('menu-subhint').textContent = t('menuSubhint')
  game.playBtn.textContent = t('playBtn')
  // The Old theme's PLAY and GAME MODE plates have English cast into the
  // picture: other languages get the empty plates with their own word
  // (08-homepage.css, html.own-signs; index.html sets it for the first paint).
  document.documentElement.classList.toggle('own-signs', (game.settings?.language || 'en') !== 'en')
  game.playBtn.dataset.sign = t('playSign')
  if (game.gamemodeBtn) game.gamemodeBtn.dataset.sign = t('gamemodeBtn')
  if (game.gamemodeBtn) game.gamemodeBtn.textContent = t('gamemodeBtn')
  const storyBtn = document.getElementById('story-btn')
  if (storyBtn) storyBtn.textContent = t('gfStoryBtn')
  renderPausedModes()
  const languageMissingHintEl = document.getElementById('language-missing-hint')
  if (languageMissingHintEl) {
    languageMissingHintEl.innerHTML = t('languageMissingHint', {
      discord: '<a id="language-missing-discord-link" href="https://discord.gg/kukR72Euj6" target="_blank" rel="noopener noreferrer">Discord</a>'
    })
  }
  // Menu redesign - these 5 buttons now hold an <svg> icon + <span> label
  // (settings is icon-only). Setting .textContent on the BUTTON itself
  // would wipe out the icon entirely (it replaces every child with one
  // text node) - target the inner <span>/aria-label instead.
  game.settingsBtn.setAttribute('aria-label', t('settingsBtn'))
  game.upgradesBtn.querySelector('span').textContent = t('upgradesBtn')
  game.questsBtn.querySelector('span').textContent = t('questsBtn')
  game.achievementsBtn.querySelector('span').textContent = t('achievementsBtn')
  const galleryLink = document.getElementById('nav-gallery-link')
  if (galleryLink) galleryLink.querySelector('span').textContent = t('galleryBtn')
  GalleryUI.renderTexts(game)
  game.storeBtn.querySelector('span').textContent = t('storeBtn')
  if (game.marketBtn) game.marketBtn.querySelector('span').textContent = t('skinModeMarket')
  if (game.hubBtn) game.hubBtn.querySelector('span').textContent = t('hubBtn')
  if (game.howtoplayNavLink) game.howtoplayNavLink.querySelector('span').textContent = t('howtoplayPanelTitle')
  if (game.whatsNewLink) game.whatsNewLink.querySelector('span').textContent = t('navLinkWhatsNew')
  const designSkinLinkEl = document.getElementById('nav-designskin-link')
  if (designSkinLinkEl) designSkinLinkEl.querySelector('span').textContent = t('navLinkDesignSkin')
  if (game.creditsBtn) game.creditsBtn.querySelector('span').textContent = t('creditsBtn')
  const termsBtnEl = document.getElementById('terms-btn')
  if (termsBtnEl) termsBtnEl.querySelector('span').textContent = t('termsBtn')
  const navPrivacyEl = document.getElementById('nav-privacy-link')
  if (navPrivacyEl) navPrivacyEl.querySelector('span').textContent = t('creditsPrivacyLink')
  const navFeedbackEl = document.getElementById('nav-feedback-link')
  if (navFeedbackEl) navFeedbackEl.querySelector('span').textContent = t('navLinkFeedback')
  const navHofEl = document.getElementById('nav-halloffame-link')
  if (navHofEl) navHofEl.querySelector('span').textContent = t('hofTitle')
  updateStaffButton()
  if (game.friendsBtn) game.friendsBtn.querySelector('span').textContent = t('friendsBtn')
  if (game.friendsSignedOutDesc) game.friendsSignedOutDesc.textContent = t('friendsSignedOutDesc')
  if (game.friendsSigninBtn) game.friendsSigninBtn.textContent = t('signInToUseFriends')
  if (game.menuInventoryBtn) game.menuInventoryBtn.querySelector('span').textContent = t('menuInventoryBtn')
  if (game.serverBtn) game.serverBtn.querySelector('span').textContent = t('serverBtn')



  document.getElementById('settings-title').textContent = t('settingsTitle')
  document.getElementById('tab-general').textContent = t('tabGeneral')
  document.getElementById('tab-language').textContent = t('tabLanguage')
  document.getElementById('tab-audio').textContent = t('tabAudio')
  document.getElementById('tab-controls').textContent = t('tabControls')
  document.getElementById('tab-graphics').textContent = t('tabGraphics')
  if (game.buildModeBtn) game.buildModeBtn.querySelector('span').textContent = t('mapEditorBtn')
  HomeUnlocks.translateHomeUnlocks()
  game._renderControlsGrid()
  // Local Sharing batch - static settings-panel labels.
  game.exportSaveBtn.textContent = t('exportSaveBtn')
  game.importSaveBtn.textContent = t('importSaveBtn')
  document.getElementById('guest-mode-label').textContent = t('guestModeLabel')
  game._updateStorageUsageLine()
  document.getElementById('sfx-label').textContent = t('sfxLabel')
  document.getElementById('sensitivity-label').textContent = t('sensitivityLabel')
  document.getElementById('fov-label').textContent = t('fovLabel')
  document.getElementById('colorblind-label').textContent = t('colorblindLabel')
  document.getElementById('performance-label').textContent = t('performanceLabel')
  document.getElementById('performance-troubleshoot-hint').textContent = t('performanceModeTroubleshootHint')


  document.getElementById('diff-easy').textContent = t('difficultyEasy')
  document.getElementById('diff-normal').textContent = t('difficultyNormal')
  document.getElementById('diff-hard').textContent = t('difficultyHard')
  document.getElementById('diff-nightmare').textContent = t('difficultyNightmare')
  document.getElementById('diff-apex').textContent = t('difficultyApex')

  document.getElementById('mutator-horde-rush-label').textContent = t('mutatorHordeRush')
  document.getElementById('mutator-loot-rush-label').textContent = t('mutatorLootRush')
  document.getElementById('mutator-boss-rush-label').textContent = t('mutatorBossRush')
  document.getElementById('mutator-escalation-label').textContent = t('mutatorEscalation')
  document.getElementById('mutator-hardcore-label').textContent = t('mutatorHardcore')
  document.getElementById('mutator-health-regen-label').textContent = t('mutatorHealthRegen')
  document.getElementById('mutator-iron-mode-label').textContent = t('mutatorIronMode')
  document.getElementById('mutator-glass-house-label').textContent = t('mutatorGlassHouse')
  document.getElementById('ambient-volume-label').textContent = t('ambientVolumeLabel')
  document.getElementById('mute-on-blur-label').textContent = t('muteOnBlurLabel')
  document.getElementById('positional-audio-label').textContent = t('positionalAudioLabel')
  document.getElementById('invert-scroll-label').textContent = t('invertScrollLabel')
  document.getElementById('fps-cap-label').textContent = t('fpsCapLabel')
  document.getElementById('auto-quality-label').textContent = t('autoQualityLabel')
  document.getElementById('touch-controls-override-hint').textContent = t('touchControlsOverrideHint')
  document.getElementById('friend-presence-notify-label').textContent = t('friendPresenceNotifyLabel')
  document.getElementById('time-format-label').textContent = t('timeFormatLabel')
  document.getElementById('autosave-frequency-label').textContent = t('autosaveFrequencyLabel')
  document.getElementById('hud-fps-label').textContent = t('hudFpsLabel')
  document.getElementById('achievement-toast-label').textContent = t('achievementToastLabel')
  document.getElementById('rank-up-toast-label').textContent = t('rankUpToastLabel')
  document.getElementById('leaderboard-rank-label').textContent = t('leaderboardRankLabel')
  document.getElementById('weekly-reminder-label').textContent = t('weeklyReminderLabel')
  document.getElementById('low-currency-label').textContent = t('lowCurrencyLabel')
  document.getElementById('backup-reminder-label').textContent = t('backupReminderLabel')
  game._renderSignInFooters()
  document.getElementById('redeem-code-label').textContent = t('redeemCodeLabel')
  document.getElementById('redeem-code-btn').textContent = t('redeemCodeBtn')
  document.getElementById('save-size-label').textContent = t('saveSizeLabel')
  document.getElementById('clear-cache-label').textContent = t('clearCacheLabel')
  document.getElementById('clear-cache-btn').textContent = t('clearCacheLabel')
  document.getElementById('confirm-signout-label').textContent = t('confirmSignoutLabel')
  document.getElementById('stay-signedin-label').textContent = t('staySignedinLabel')
  document.getElementById('anonymous-leaderboard-label').textContent = t('anonymousLeaderboardLabel')
  document.getElementById('share-telemetry-label').textContent = t('shareTelemetryLabel')
  document.getElementById('auto-decline-label').textContent = t('autoDeclineLabel')
  document.getElementById('exact-lastseen-label').textContent = t('exactLastseenLabel')
  document.getElementById('remember-settings-tab-label').textContent = t('rememberSettingsTabLabel')
  document.getElementById('confirm-remove-friend-label').textContent = t('confirmRemoveFriendLabel')
  document.getElementById('reduce-bg-effects-label').textContent = t('reduceBgEffectsLabel')
  document.getElementById('homepage-greeting-label').textContent = t('homepageGreetingLabel')
  document.getElementById('one-handed-label').textContent = t('oneHandedLabel')
  document.getElementById('whatsnew-every-launch-label').textContent = t('whatsNewEveryLaunchLabel')
  document.getElementById('reduce-flashing-label').textContent = t('reduceFlashingLabel')
  document.getElementById('stream-safe-mode-label').textContent = t('streamSafeModeLabel')
  document.getElementById('toast-duration-label').textContent = t('toastDurationLabel')
  document.getElementById('crosshair-color-label').textContent = t('crosshairColorLabel')
  document.getElementById('crosshair-size-label').textContent = t('crosshairSizeLabel')
  document.getElementById('nickname-color-label').textContent = t('nicknameColorLabel')

  document.getElementById('chat-block-help').textContent = t('chatBlockHelp')
  // Settings > menu order: its names are read from the menu's own buttons.
  game._renderNavOrderList?.()

  game._updateBestStatsDisplay()
  // Homepage edits saved from the Console - last, so a language switch
  // can't write over them (text ones are English only).
  applyConsoleChanges(game.settings.language)
}
