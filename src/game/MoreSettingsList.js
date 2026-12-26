// Settings added from Gaymi's 80-idea list (2026-11-11; the list is in
// docs/notes/ui-and-menu/settings-ideas-todo.md). One line each:
// MoreSettings.js builds the row in Settings, loads/saves the value,
// adds it to that tab's Reset and to the Settings Code, and calls the
// hook-ups registered with onMoreSetting. No imports here on purpose -
// Game.js reads this list while it is still loading.
//
// Text keys (i18n/more-settings-<lang>.js): <key>Label, <key>InfoText,
// and <key>Opt_<value> for each choice of a list.
// type: 'range' (min, max, step, unit), 'toggle', 'select' (opts).
// page: the Settings tab; before: the element the row goes in front of.
export const MORE_SETTINGS = [
  // --- Audio (ideas 1-10) ---
  { key: 'musicVolume', type: 'range', def: 100, min: 0, max: 100, unit: '%', page: 'audio', before: 'settings-section-sound-options' },
  { key: 'uiVolume', type: 'range', def: 50, min: 0, max: 100, unit: '%', page: 'audio', before: 'settings-section-sound-options' },
  { key: 'footstepVolume', type: 'range', def: 100, min: 0, max: 100, unit: '%', page: 'audio', before: 'settings-section-sound-options' },
  { key: 'weaponVolume', type: 'range', def: 100, min: 0, max: 100, unit: '%', page: 'audio', before: 'settings-section-sound-options' },
  // On/off for each sound-pack kind (SoundPacks.js, 2026-11-25).
  // Music That Reacts (ReactiveMusic.js, 2026-12-14).
  { key: 'reactiveMusic', type: 'toggle', def: true, page: 'audio', before: 'reset-audio-defaults-btn' },
  { key: 'killSounds', type: 'toggle', def: true, page: 'audio', before: 'reset-audio-defaults-btn' },
  { key: 'hitSounds', type: 'toggle', def: true, page: 'audio', before: 'reset-audio-defaults-btn' },
  { key: 'jumpSounds', type: 'toggle', def: true, page: 'audio', before: 'reset-audio-defaults-btn' },
  { key: 'stepSounds', type: 'toggle', def: true, page: 'audio', before: 'reset-audio-defaults-btn' },
  // Sounds in front, behind, above (AllAroundSound.js, 2026-12-25).
  { key: 'allAroundSound', type: 'toggle', def: true, page: 'audio', before: 'reset-audio-defaults-btn' },
  { key: 'monoAudio', type: 'toggle', def: false, page: 'audio', before: 'reset-audio-defaults-btn' },
  { key: 'lowHealthHeartbeat', type: 'toggle', def: true, page: 'audio', before: 'reset-audio-defaults-btn' },
  { key: 'duckNearZombies', type: 'toggle', def: false, page: 'audio', before: 'reset-audio-defaults-btn' },
  { key: 'chatPing', type: 'toggle', def: true, page: 'audio', before: 'reset-audio-defaults-btn' },
  // Read Chat Aloud (ChatVoice.js, 2026-12-13); also a speaker button in chat.
  { key: 'readChatAloud', type: 'toggle', def: false, page: 'audio', before: 'reset-audio-defaults-btn' },
  // Friends Voice Chat (FriendVoice.js, 2026-12-14): off until turned on
  // (signed in + an "I am 13 or older" check), and how loud friends are.
  { key: 'friendVoice', type: 'toggle', def: false, page: 'audio', before: 'reset-audio-defaults-btn' },
  { key: 'friendVoiceVolume', type: 'range', def: 100, min: 0, max: 100, unit: '%', page: 'audio', before: 'reset-audio-defaults-btn' },
  { key: 'soundSubtitles', type: 'toggle', def: false, page: 'audio', before: 'reset-audio-defaults-btn' },
  { key: 'quietHours', type: 'select', def: 'off', opts: ['off', '20', '21', '22', '23'], page: 'audio', before: 'reset-audio-defaults-btn' },
  // --- Controls (ideas 11-24; hook-ups in ControlSettings.js, BuildTouch,
  // BuildTryMode; #15 Auto-Run is a key in Key Bindings) ---
  { key: 'crouchMode', type: 'select', def: 'hold', opts: ['hold', 'toggle'], page: 'controls', before: 'settings-section-key-bindings' },
  { key: 'aimSensitivity', type: 'range', def: 100, min: 10, max: 200, step: 5, unit: '%', page: 'controls', before: 'settings-section-key-bindings' },
  { key: 'mouseSmoothing', type: 'range', def: 0, min: 0, max: 100, step: 5, unit: '%', page: 'controls', before: 'settings-section-key-bindings' },
  { key: 'cameraSmoothness', type: 'range', def: 0, min: 0, max: 100, step: 5, unit: '%', page: 'controls', before: 'settings-section-key-bindings' },
  { key: 'defaultCameraView', type: 'select', def: 'first', opts: ['first', 'back', 'front'], page: 'controls', before: 'settings-section-key-bindings' },
  { key: 'holdToInteract', type: 'select', def: '0', opts: ['0', '0.3', '0.6', '1'], page: 'controls', before: 'settings-section-key-bindings' },
  { key: 'controllerSupport', type: 'toggle', def: true, page: 'controls', before: 'settings-section-key-bindings' },
  { key: 'controllerVibration', type: 'toggle', def: true, page: 'controls', before: 'settings-section-key-bindings' },
  // Phone Buzz on hit / kill / hurt (ControlSettings.phoneBuzz, 2026-12-13).
  { key: 'phoneVibration', type: 'toggle', def: true, page: 'controls', before: 'settings-section-key-bindings' },
  { key: 'stickDeadzone', type: 'range', def: 15, min: 0, max: 40, unit: '%', page: 'controls', before: 'settings-section-key-bindings' },
  { key: 'leftHandedMobile', type: 'toggle', def: false, page: 'controls', before: 'settings-section-key-bindings' },
  { key: 'joystickMode', type: 'select', def: 'floating', opts: ['floating', 'fixed'], page: 'controls', before: 'settings-section-key-bindings' },
  { key: 'doubleTapSprint', type: 'toggle', def: false, page: 'controls', before: 'settings-section-key-bindings' },
  // Tap a move key (or flick the stick) twice to dodge (DodgeShove.js, 2026-12-25).
  { key: 'doubleTapDodge', type: 'toggle', def: true, page: 'controls', before: 'settings-section-key-bindings' },
  { key: 'gyroAim', type: 'toggle', def: false, page: 'controls', before: 'settings-section-key-bindings' },
  // Aim Assist for phones and controllers, 0 = off (AimAssist.js, 2026-12-13).
  { key: 'aimAssist', type: 'range', def: 50, min: 0, max: 100, step: 5, unit: '%', page: 'controls', before: 'settings-section-key-bindings' },
  // --- HUD (ideas 25-38; hook-ups in HudSettings.js) ---
  { key: 'hudScale', type: 'range', def: 100, min: 60, max: 140, step: 5, unit: '%', page: 'gameplay', before: 'settings-section-gameplay' },
  { key: 'hideHud', type: 'toggle', def: false, page: 'gameplay', before: 'settings-section-gameplay' },
  { key: 'minimapSize', type: 'select', def: 'normal', opts: ['small', 'normal', 'big'], page: 'gameplay', before: 'settings-section-gameplay' },
  { key: 'minimapRotate', type: 'select', def: 'north', opts: ['north', 'turn'], page: 'gameplay', before: 'settings-section-gameplay' },
  { key: 'killFeed', type: 'toggle', def: true, page: 'gameplay', before: 'settings-section-gameplay' },
  { key: 'hitMarker', type: 'toggle', def: true, page: 'gameplay', before: 'settings-section-gameplay' },
  // Red mark at the screen edge toward whatever hurt you (HitDirection.js).
  { key: 'hitDirection', type: 'toggle', def: true, page: 'gameplay', before: 'settings-section-gameplay' },
  // A card on the homepage after each game (SessionRecap.js).
  { key: 'gameRecap', type: 'toggle', def: true, page: 'gameplay', before: 'settings-section-gameplay' },
  { key: 'lowAmmoWarning', type: 'toggle', def: true, page: 'gameplay', before: 'settings-section-gameplay' },
  { key: 'showPing', type: 'toggle', def: true, page: 'gameplay', before: 'settings-section-gameplay' },
  { key: 'hudClock', type: 'select', def: 'off', opts: ['off', 'real', 'game'], page: 'gameplay', before: 'settings-section-gameplay' },
  { key: 'showCoords', type: 'toggle', def: false, page: 'gameplay', before: 'settings-section-gameplay' },
  // FPS, ms, coordinates and graphics chip in the in-game top bar
  // (TopBar.js). On for devices from before 2026-11-27; a new device
  // starts with it off (Game.js loadSettings).
  { key: 'topBarTech', type: 'toggle', def: true, page: 'gameplay', before: 'settings-section-gameplay' },
  { key: 'compassBar', type: 'toggle', def: false, page: 'gameplay', before: 'settings-section-gameplay' },
  { key: 'chatOpacity', type: 'range', def: 100, min: 20, max: 100, step: 5, unit: '%', page: 'gameplay', before: 'settings-section-gameplay' },
  { key: 'chatFade', type: 'select', def: 'off', opts: ['off', '5', '10', '20', '30'], page: 'gameplay', before: 'settings-section-gameplay' },
  { key: 'healthDisplay', type: 'select', def: 'both', opts: ['both', 'bar', 'number'], page: 'gameplay', before: 'settings-section-gameplay' },
  // --- Graphics (ideas 39-50; hook-ups in GraphicsSettings.js) ---
  { key: 'screenShake', type: 'range', def: 100, min: 0, max: 200, step: 10, unit: '%', page: 'graphics', before: 'reset-graphics-defaults-btn' },
  { key: 'particleAmount', type: 'select', def: 'high', opts: ['low', 'medium', 'high'], page: 'graphics', before: 'reset-graphics-defaults-btn' },
  { key: 'grassTufts', type: 'toggle', def: true, page: 'graphics', before: 'reset-graphics-defaults-btn' },
  { key: 'cloudsEnabled', type: 'toggle', def: true, page: 'graphics', before: 'reset-graphics-defaults-btn' },
  { key: 'weatherEffects', type: 'toggle', def: true, page: 'graphics', before: 'reset-graphics-defaults-btn' },
  { key: 'bloodStyle', type: 'select', def: 'normal', opts: ['normal', 'goo', 'off'], page: 'graphics', before: 'reset-graphics-defaults-btn' },
  { key: 'zombieOutline', type: 'toggle', def: false, page: 'graphics', before: 'reset-graphics-defaults-btn' },
  { key: 'batterySaver', type: 'select', def: 'auto', opts: ['off', 'on', 'auto'], page: 'graphics', before: 'reset-graphics-defaults-btn' },
  { key: 'gamma', type: 'range', def: 100, min: 50, max: 150, step: 5, unit: '%', page: 'graphics', before: 'reset-graphics-defaults-btn' },
  { key: 'saturation', type: 'range', def: 100, min: 0, max: 200, step: 5, unit: '%', page: 'graphics', before: 'reset-graphics-defaults-btn' },
  { key: 'sharpen', type: 'range', def: 0, min: 0, max: 100, step: 5, unit: '%', page: 'graphics', before: 'reset-graphics-defaults-btn' },
  { key: 'handFov', type: 'range', def: 70, min: 50, max: 110, step: 1, unit: '°', page: 'graphics', before: 'reset-graphics-defaults-btn' },
  // --- Gameplay (ideas 51-62, #52 skipped; hook-ups in GameplayAssist.js) ---
  { key: 'autoReload', type: 'toggle', def: true, page: 'gameplay', before: 'settings-section-accessibility' },
  { key: 'autoSortInventory', type: 'toggle', def: false, page: 'gameplay', before: 'settings-section-accessibility' },
  { key: 'confirmSell', type: 'toggle', def: true, page: 'gameplay', before: 'settings-section-accessibility' },
  { key: 'confirmBuyOver', type: 'select', def: '100', opts: ['always', '50', '100', '250', '500', '1000', 'never'], page: 'gameplay', before: 'settings-section-accessibility' },
  { key: 'lootHighlight', type: 'select', def: 'off', opts: ['off', 'glow', 'beam'], page: 'gameplay', before: 'settings-section-accessibility' },
  { key: 'gameTips', type: 'select', def: 'silly', opts: ['off', 'silly', 'helpful', 'both'], page: 'gameplay', before: 'settings-section-accessibility' },
  { key: 'pauseWhenHidden', type: 'toggle', def: true, page: 'gameplay', before: 'settings-section-accessibility' },
  { key: 'afkPause', type: 'select', def: 'off', opts: ['off', '1', '2', '5', '10'], page: 'gameplay', before: 'settings-section-accessibility' },
  // Zombie Translator: funny speech bubbles over zombies (ZombieTranslator.js,
  // 2026-11-29); also its key (U) in a game.
  { key: 'zombieTranslator', type: 'toggle', def: false, page: 'gameplay', before: 'settings-section-accessibility' },
  // Sprained Ankles: a big fall makes you limp (SprainedAnkle.js, 2026-12-07).
  { key: 'sprainedAnkles', type: 'toggle', def: true, page: 'gameplay', before: 'settings-section-accessibility' },
  // type 'button': a row with one button (text key <key>Btn) - no value,
  // so not saved, reset or in the Settings Code.
  { key: 'replayTutorial', type: 'button', page: 'gameplay', before: 'settings-section-accessibility' },
  { key: 'resetHints', type: 'button', page: 'gameplay', before: 'settings-section-accessibility' },
  // --- Social & Safety (ideas 63-72; #66 muted list and #68 appear
  // offline were already there; hook-ups in SocialSettings.js) ---
  { key: 'chatFilter', type: 'select', def: 'normal', opts: ['normal', 'strict'], page: 'general', before: 'couch-settings' },
  { key: 'hideChat', type: 'toggle', def: false, page: 'general', before: 'couch-settings' },
  { key: 'friendsOnlyChat', type: 'toggle', def: false, page: 'general', before: 'couch-settings' },
  { key: 'friendRequestsFrom', type: 'select', def: 'everyone', opts: ['everyone', 'clan'], page: 'general', before: 'couch-settings' },
  { key: 'hideClan', type: 'toggle', def: false, page: 'general', before: 'couch-settings' },
  { key: 'hideCurrency', type: 'toggle', def: false, page: 'general', before: 'couch-settings' },
  // Streamer Mode: other players' names hidden, codes blurred (SocialSettings.js, 2026-12-13).
  { key: 'streamerMode', type: 'toggle', def: false, page: 'general', before: 'couch-settings' },
  { key: 'serverAccess', type: 'select', def: 'anyone', opts: ['anyone', 'link', 'nobody'], page: 'general', before: 'couch-settings' },
  { key: 'postcardsFrom', type: 'select', def: 'friends', opts: ['friends', 'nobody'], page: 'general', before: 'couch-settings' },
  // --- Wellbeing & Misc (ideas 73-80; hook-ups in Wellbeing.js and
  // SettingsPresets.js). Wellbeing has its own heading in index.html. ---
  { key: 'breakReminder', type: 'select', def: 'off', opts: ['off', '30', '45', '60', '90', '120'], page: 'general', before: 'settings-section-misc' },
  { key: 'sessionTimer', type: 'toggle', def: false, page: 'general', before: 'settings-section-misc' },
  { key: 'bedtimeReminder', type: 'select', def: 'off', opts: ['off', '20', '21', '22', '23', '0'], page: 'general', before: 'settings-section-misc' },
  // Install as an App (InstallApp.js, 2026-12-14).
  { key: 'installApp', type: 'button', page: 'general', before: 'reset-general-defaults-btn' },
  { key: 'dataSaver', type: 'toggle', def: false, page: 'general', before: 'reset-general-defaults-btn' },
  { key: 'sillyOfDay', type: 'toggle', def: false, page: 'general', before: 'reset-general-defaults-btn' },
  { key: 'settingsPresets', type: 'button', page: 'general', before: 'reset-general-defaults-btn' },
  { key: 'settingsQr', type: 'button', page: 'general', before: 'reset-general-defaults-btn' },
  { key: 'undoSettingChange', type: 'button', page: 'general', before: 'reset-general-defaults-btn' },
]

const VALUED = MORE_SETTINGS.filter((s) => s.type !== 'button')

export const MORE_SETTING_KEYS = VALUED.map((s) => s.key)

export function moreKeysForPage(page) {
  return VALUED.filter((s) => s.page === page).map((s) => s.key)
}
