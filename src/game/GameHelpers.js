// Game helpers (moved out of Game.js, 2026-12-01): shared constants and small
// helpers (time formats, HTML escaping, the rude-word filter, profile stat
// groups, How to Play steps, goals). Game.js re-exports all of it.
import { ACHIEVEMENTS } from './Achievements.js'
import { PROFANITY_WORDS, PROFANITY_LEET_MAP } from './RudeWords.js'
import { t } from './i18n.js'

// Friend presence (see _computeFriendStatus/_startPresenceHeartbeat) -
// FRIEND_HEARTBEAT_INTERVAL_MS is how often a signed-in player's own
// lastActiveAt gets pushed; the two threshold constants below classify a
// FRIEND's staleness against that same cadence with headroom for a missed
// tick or two, not an exact 1:1 match to the interval.
export const FRIEND_HEARTBEAT_INTERVAL_MS = 60000
export const FRIEND_ONLINE_THRESHOLD_MS = 2 * 60 * 1000
export const FRIEND_OFFLINE_THRESHOLD_MS = 5 * 60 * 1000
export const FRIEND_STATUS_LABEL_KEYS = { online: 'friendStatusOnline', idle: 'friendStatusIdle', dnd: 'friendStatusDnd', offline: 'friendStatusOffline' }

// Achievement toast queue - slightly longer than the toast's own 3.2s CSS
// animation (see #achievement-toast.show) so one fully fades before the
// next begins, instead of visually cutting it off mid-animation.
export const ACHIEVEMENT_TOAST_GAP_MS = 3400
export const MAX_GOALS = 3
export const LOGIN_CALENDAR_DAYS = 7
export const MARKET_FEE_RATE = 0.05
// Languages that are fully translated; the rest show "Coming soon".
export const SUPPORTED_LANGUAGE_CODES = new Set(['en', 'zh', 'hi', 'es'])
// How long the game waits for a lost graphics connection to come back
// before showing the full Reload message.
export const GL_LOST_PANEL_MS = 12000
// Lite Textures: how often newly loaded models get shrunk too.
export const LITE_TEXTURE_SWEEP_MS = 4000

// The "Auto (Seasonal)" background mood's date windows (_applyBgMood).
// Their homepage banner ("Something wicked stirs...") was removed
// 2026-10-23 - it sat on top of the words under the logo.
export const EVENT_BANNERS = [
  { month: 9, startDay: 20, endDay: 31, key: 'eventBannerHalloween', bgMood: 'amber' },
  { month: 11, startDay: 15, endDay: 31, key: 'eventBannerWinter', bgMood: 'foggy' },
]
export const WHATS_NEW_VERSION = '2026-07-29-homepage'
export const WHATS_NEW_SEEN_KEY = 'gayz-whatsnew-seen'
export const CHANGELOG_LAST_VIEWED_KEY = 'gayz-changelog-last-viewed'
// Nav badge dots (Upgrades/Achievements/Quests) - "seen ids" persistence
// shared by each "new item added" check. First-ever check seeds the
// seen set with whatever already exists/is already unlocked, so shipping
// this feature doesn't retroactively flag today's content as new - only
// something added/unlocked AFTER a player's first check ever lights the
// dot. null return (vs an empty Set) is how callers tell "never checked
// before, needs seeding" apart from "checked before, genuinely empty."
// (The Store/Shop panel used to have one of these too - removed along with
// its own new-item dot notification when the Store panel was cut down to
// just the GaygarX skin purchase.)
export const UPGRADES_SEEN_IDS_KEY = 'gayz-upgrades-seen-ids'
export const ACHIEVEMENTS_SEEN_IDS_KEY = 'gayz-achievements-seen-ids'
export const QUESTS_SEEN_IDS_KEY = 'gayz-quests-seen-ids'

export function _loadSeenIds(key) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? new Set(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

export function _saveSeenIds(key, idsIterable) {
  try {
    localStorage.setItem(key, JSON.stringify([...idsIterable]))
  } catch {
    // Storage unavailable - the dot just won't remember what's been seen.
  }
}
// Total-lifetime-kills milestones (see _checkKillMilestones) - a one-time
// toast the first homepage render after crossing each, tracked separately
// from CAREER_RANK_TITLES since these are just round-number celebration
// beats, not rank tiers.
export const KILL_MILESTONES = [1000, 5000, 10000, 25000, 50000, 100000]
export const KILL_MILESTONES_SEEN_KEY = 'gayz-kill-milestones-seen'
// 3 steps added on top of the original 5 - the game has grown a lot since
// those were written (companions, the Trader, Game Modes/Mutators all
// exist now) and a new player had zero signposting toward any of them.
// Deliberately still short and high-level, not trying to explain every
// system - just "these exist, go look."
// How to Play used to be a paginated Next/Back stepper - now rendered as
// one static scrollable list (see _openHowToPlayPanel), same format as
// Credits/Rules & Info, so each step needs a short heading of its own.
// `code`: the functions/constants each step describes. When a change touches
// one of them, scripts/check-docs.mjs asks for that step's text to be
// re-read (edited, or confirmed with [reread: htpX] in the commit message).
export const HOWTOPLAY_STEPS = [
  { key: 'htpMove', headingKey: 'htpHeadingMovement', code: '' },
  { key: 'htpWavesShoot', headingKey: 'htpHeadingCombat', code: 'PLAY_WEAPONS' },
  { key: 'htpWavesCamp', headingKey: 'htpHeadingTrader', code: 'SHOP_ITEMS CAMP_QUESTS' },
  { key: 'htpWavesWaves', headingKey: 'htpHeadingSurvival', code: 'waveSize zombieSpeed playConfig' },
  { key: 'htpRules', headingKey: 'htpHeadingRules', code: '' },
]

// Nearly There nudge (Profile panel) - deliberately a small curated list,
// not every achievement: most ACHIEVEMENTS conditions are per-run counters
// (this.totalKills, this.stealthTakedowns, etc.) that reset every session,
// so showing "progress" toward them would be misleading. Its one persistent-
// numeric candidate (fashion_icon) was retired 2026-09-12 (see Achievements.js -
// the Coin Shop's outfit-buying screen was removed with no replacement,
// making it permanently unearnable), leaving no candidate that honestly
// qualifies right now - _renderNearlyThereNudge already handles an empty
// list gracefully (0 lines shown, same as it already did for 0-2). Add a
// new entry here if a future achievement gets genuinely persistent numeric
// backing again.
export const NEARLY_THERE_CANDIDATES = []

// Achievement chain previews (Achievements panel) - the handful of
// achievements that genuinely form a tiered sequence, hand-picked rather
// than inferred from naming (most achievements are standalone, not a
// series - guessing from id/title text would false-match unrelated ones).
export const ACHIEVEMENT_CHAINS = {
  survivor_5: 'survivor_10',
  nightmare_survivor_5: 'nightmare_conqueror',
}

// Goals checklist (Profile panel, see settings.selectedGoals) - a wider
// candidate pool than NEARLY_THERE_CANDIDATES since these are player-picked
// (not auto-surfaced achievement hints), so they don't need the same
// "genuinely persistent, always-visible" bar - any honestly-derivable
// lifetime metric with a sensible target qualifies. Pick any 3.
export const GOAL_CANDIDATES = [
  { id: 'goal_kills10k', titleKey: 'goalKills10k', current: (g) => g.careerStats.totalKills, total: () => 10000 },
  { id: 'goal_achievements50', titleKey: 'goalAchievements50', current: (g) => g.achievements.unlocked.size, total: () => ACHIEVEMENTS.length },
  { id: 'goal_rankElite', titleKey: 'goalRankElite', current: (g) => g.careerStats.totalKills, total: () => 15000 },
  { id: 'goal_night10', titleKey: 'goalWave10', current: (g) => g.bestStats.bestWave, total: () => 10 },
  { id: 'goal_coins100k', titleKey: 'goalCoins100k', current: (g) => g.careerStats.lifetimeCoinsEarned, total: () => 100000 },
  { id: 'goal_playtime10h', titleKey: 'goalPlaytime10h', current: (g) => g.careerStats.lifetimePlaytimeSeconds, total: () => 36000 },
  { id: 'goal_runs50', titleKey: 'goalRuns50', current: (g) => g.careerStats.totalRuns, total: () => 50 },
  { id: 'goal_streak30', titleKey: 'goalStreak30', current: (g) => g.bestStats.bestKillStreak, total: () => 30 },
]

// Cloud Save (see CloudSync.js) - just a display-only "when did we last
// push" timestamp. The signed-in account itself needs no local caching -
// Firebase Auth persists its own session (IndexedDB) and CloudSync's
// onAuthChange restores _cloudProfile/_cloudUid from that directly.
export const CLOUD_LAST_SYNC_KEY = 'gayz-cloud-last-sync'

// Stamped by Cloud Save's change tracking (CloudSaveUI.installChangeTracking)
// whenever any synced value actually changes - originally stamped by
// saveSettings alone. Now only decides settings-style merge conflicts
// (whichever device changed more recently wins); history below. Lets _checkForNewerCloudSave
// (see its own comment) tell "this device has an edit that hasn't been
// pushed yet" apart from "this device is fully caught up", instead of
// only ever comparing the cloud's timestamp against when this device
// last synced. Without this, a silent background catch-up had no way to
// know a genuinely unpushed local change existed and could overwrite it
// outright if another device happened to push in the same narrow window
// (reload right after an edit, before the debounced push got a chance
// to fire).
export const LAST_LOCAL_CHANGE_KEY = 'gayz-last-local-change'

// Online Features batch - one hardcoded, developer-authored poll (not
// user-generated content, so no moderation surface beyond picking a new
// POLL_ID + option set for the next one). Changing POLL_ID starts a fresh
// vote count from zero rather than resetting the old one's votes.
// The rules only take votes for 'next-feature-20xx' (CloudSync.js).
export const POLL_ID = 'next-feature-2026'
export const POLL_OPTIONS = [
  { id: 'more_bosses', labelKey: 'pollOptionMoreBosses' },
  { id: 'new_map_area', labelKey: 'pollOptionNewMapArea' },
  { id: 'more_weapons', labelKey: 'pollOptionMoreWeapons' },
  { id: 'coop_multiplayer', labelKey: 'pollOptionCoop' },
]


// Simple line-icon silhouette per weapon (same 24x24/stroke-only visual
// language as every other icon in the game - .mode-icon, .class-icon -
// not a photorealistic render, since nothing else in this UI is). The
// Inventory's weapon cards fall back to it when a weapon has no picture.
export const WEAPON_ICON_PATHS = {
  rifle: '<line x1="2" y1="12" x2="22" y2="12"/><line x1="20" y1="12" x2="20" y2="9"/><line x1="2" y1="12" x2="1" y2="17"/><line x1="13" y1="12" x2="14" y2="17"/><path d="M10 12q0 6 3 7"/>',
  pistol: '<rect x="5" y="9" width="12" height="4" rx="1"/><line x1="17" y1="10.5" x2="20" y2="10.5"/><path d="M6 13v6h4v-6"/><path d="M9 13a3 3 0 0 0 3 3"/>',
  minigun: '<circle cx="9" cy="12" r="5"/><circle cx="9" cy="12" r="2.5"/><circle cx="9" cy="12" r="0.8" fill="currentColor" stroke="none"/><line x1="13.5" y1="12" x2="19" y2="12"/><line x1="16" y1="12" x2="16" y2="18"/>',
  shotgun: '<line x1="3" y1="10.5" x2="21" y2="10.5"/><line x1="3" y1="14" x2="15" y2="14"/><line x1="3" y1="10.5" x2="2" y2="17"/>',
  awp: '<line x1="2" y1="15" x2="21" y2="15"/><circle cx="11" cy="9" r="3"/><line x1="11" y1="12" x2="11" y2="15"/><line x1="2" y1="15" x2="2" y2="19"/><line x1="15" y1="15" x2="17" y2="19"/>',
  revolver: '<line x1="9" y1="10" x2="21" y2="10"/><circle cx="10" cy="11.5" r="2.5"/><path d="M7 11l-3 7h4l2-5"/><line x1="11" y1="14" x2="12.5" y2="16"/>',
  flamethrower: '<rect x="3" y="9" width="6" height="8" rx="1.5"/><line x1="9" y1="13" x2="14" y2="13"/><path d="M17.5 6.5c1.5 2 3 4 3 6.3a3.3 3.3 0 0 1-6.6 0c0-.9.4-1.8.9-2.7.3.7.7.9 1.2.6-.5-1.4 0-2.6 1.5-4.2z" fill="currentColor" stroke="none"/>',
  rocket: '<rect x="2" y="11" width="14" height="4" rx="0.5"/><polygon points="16,8.5 22,13 16,17.5" fill="currentColor" stroke="none"/><line x1="3" y1="15" x2="2" y2="19"/>',
  crossbow: '<path d="M3 4q7 8 0 16"/><line x1="3" y1="4" x2="3" y2="20"/><line x1="3" y1="12" x2="20" y2="12"/><line x1="14" y1="12" x2="14" y2="16"/>',
  launcher: '<rect x="4" y="10" width="9" height="5" rx="1"/><circle cx="16.5" cy="12.5" r="3.5"/><line x1="10" y1="15" x2="13" y2="19"/>',
  suppressedsmg: '<rect x="6" y="11" width="6" height="4"/><rect x="12" y="12" width="10" height="2" rx="1"/><line x1="3" y1="12.5" x2="6" y2="12.5"/><path d="M8 15v4h3v-4"/>',
  voidripper: '<polygon points="13,2 5,13 10,13 8,22 19,10 13,10 15,2" fill="currentColor" stroke="none"/>',
  gpmg: '<line x1="2" y1="12" x2="22" y2="12"/><rect x="6" y="10" width="7" height="4"/><line x1="18" y1="12" x2="17" y2="17"/><line x1="19" y1="12" x2="21" y2="17"/><line x1="2" y1="12" x2="2" y2="16"/>',
  tomahawk: '<line x1="4" y1="20" x2="16" y2="6"/><path d="M14 4l6 2-2 6-3-4z" fill="currentColor" stroke="none"/>',
  boomerang: '<path d="M4 18L13 5l3 2-7 9 10 1v3z" fill="currentColor" stroke="none"/>',
  slingshot: '<line x1="12" y1="22" x2="12" y2="13"/><path d="M12 13L7 4M12 13l5-9"/><path d="M7 4q5 8 10 0"/>',
  bow: '<path d="M7 3q12 9 0 18"/><line x1="7" y1="3" x2="7" y2="21"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M18 9l3 3-3 3"/>',
  chainsaw: '<rect x="2" y="10" width="8" height="7" rx="1.5"/><path d="M4 10V7h4v3"/><rect x="10" y="11.5" width="12" height="4" rx="2"/><path d="M12 11.5v-1M15 11.5v-1M18 11.5v-1M12 15.5v1M15 15.5v1M18 15.5v1"/>',
  lasso: '<ellipse cx="14" cy="8" rx="7" ry="4"/><path d="M8 10q-3 5 0 7t-4 5"/>',
}


export function formatTime(ms) {
  const totalSec = Math.floor(ms / 1000)
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0')
  const ss = String(totalSec % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

// Human "X ago" phrasing (Cloud Save's last-synced line) - distinct from
// formatTime above, which is MM:SS run-clock formatting and would render
// nonsense like "1440:00" for a sync from a day ago.
export function _formatRelativeTime(ms) {
  const sec = Math.floor(ms / 1000)
  if (sec < 60) return t('relativeTimeJustNow')
  const min = Math.floor(sec / 60)
  if (min < 60) return t('relativeTimeMinutes', { n: min })
  const hr = Math.floor(min / 60)
  if (hr < 24) return t('relativeTimeHours', { n: hr })
  return t('relativeTimeDays', { n: Math.floor(hr / 24) })
}

// Escapes player-entered text (the nickname field, and - since the Local
// Sharing batch - any name/text field that could round-trip through an
// uploaded save file) before it goes into any template string, rather than
// interpolating it raw.
// The textContent->innerHTML round-trip alone only encodes &, <, > - safe
// for text-node placement (`<span>${_escapeHtml(x)}</span>`) but NOT for
// placement inside a double-quoted HTML attribute
// (`data-name="${_escapeHtml(x)}"`), since a raw " in the source string
// passes straight through untouched and closes the attribute early -
// found via a real online-features security pass: a friend/chat
// nickname of `" onclick="..."` breaks out of `data-nickname="..."`/
// `data-name="..."` and plants a live event-handler attribute on that
// element (confirmed executing on a real click, not just parsing oddly).
// Manually escaping quotes after the round-trip (both " and ' - some call
// sites use single-quoted attributes) closes this for every call site at
// once rather than patching each one.
// How long Play's fade to and from black takes (ms) - see _fadeScreen.
export const PLAY_FADE_MS = 450
// Points the next Prestige needs, per level: 100k for level 1, 200k for 2...
export const PRESTIGE_COST_STEP = 100000
// Extra Points per run for each Prestige level (%).
export const PRESTIGE_BONUS_PERCENT = 10
// Opening the Map Editor: a quick dip to black. Fading back in on the map
// (Play or editor) is slow when the load took longer than FADE_LAG_LOAD_MS
// or a first frame took longer than FADE_LAG_FRAME_MS, fast otherwise.
export const EDITOR_FADE_OUT_MS = 200
export const FADE_LAG_LOAD_MS = 600
export const FADE_LAG_FRAME_MS = 40
export const FADE_IN_SLOW_MS = 900
export const FADE_IN_FAST_MS = 250

export function _escapeHtml(str) {
  const div = document.createElement('div')
  div.textContent = str
  return div.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

// Coerces an untrusted value to a plain finite number before it's allowed
// anywhere near an innerHTML template - it reads
// stat-shaped fields
// (night/kills/bestNight/totalKills) that, unlike free-form name text
// above, are supposed to always be numbers, so coercion is both the
// correctness fix (a string here is already wrong data) and the security
// fix (a coerced number can never carry markup) in one step. An uploaded
// save file is fully attacker-controlled - nothing in it should reach
// innerHTML unescaped or untyped.
// Formats a whole-seconds duration as "Xh Ym" (or just "Ym"/"Ys" for
// anything under an hour) - shared by the Profile panel's Longest Session
// and Average Run Length rows so the two use identical formatting.
export function _formatDurationShort(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m`
  return `${totalSeconds}s`
}

export function _safeStatNumber(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

// Chat profanity filter (2026-09-23, trimmed to strong-profanity-only
// 2026-09-26 - the milder/goofier tier, plus damn/goddamn, got dropped
// entirely at Gaymi's request rather than censored). English only for
// now (see the gayz-chat-filter-other-languages memory - zh/hi/es word
// lists are planned, not an oversight). Base words plus their common
// everyday inflections only, no generic suffix wildcard - a wildcard
// like /\bass\w*\b/ would also catch "assassin", which \b-anchored
// exact entries never do ("class"/"grass"/"passed"/"assassin" all stay
// untouched since none of them equal one of these exact words). The
// slur entries exist ONLY to be swapped for a harmless word below, same
// as everything else here - this list censors, it doesn't platform
// anything.
// The word list itself lives in RudeWords.js (shared with the server's
// auto-mod, 2026-11-26).

// Word -> the clean word it auto-corrects to when a chat message is sent
// (2026-09-26: Gaymi wanted every word swapped for something readable,
// not blanked to asterisks - "shoot"/"shot" were deliberately avoided
// for the shit-family since this is an FPS and those read as combat
// chatter. crap/crappy were picked instead since they read as an actual
// closer-sounding minced oath for shit/shitty AND are themselves already
// treated as fine, uncensored casual language in this game - same
// "bullcrap" logic real people already use in place of "bullshit").
// Anything in PROFANITY_WORDS with no entry here would fall back to
// plain asterisks in _censorText below, but every current entry has one.
export const PROFANITY_REPLACEMENTS = {
  bitch: 'witch', bitches: 'witches',
  fuck: 'fudge', fucks: 'fudges', fucking: 'fudging', fucked: 'fudged',
  fucker: 'fudger', fuckers: 'fudgers', fuckup: 'fudge-up', motherfucker: 'motherfudger',
  shit: 'crap', shits: 'craps', shitty: 'crappy', bullshit: 'bullcrap',
  cunt: 'grump', cunts: 'grumps',
  dick: 'jerk', dicks: 'jerks', dickhead: 'jerkface',
  cock: 'rooster', cocks: 'roosters',
  pussy: 'kitty', pussies: 'kitties',
  whore: 'floozy', whores: 'floozies',
  slut: 'tramp', sluts: 'tramps',
  twat: 'twit', twats: 'twits',
  prick: 'grump', pricks: 'grumps',
  wanker: 'dweeb', wankers: 'dweebs',
  nigga: 'ninja', niggas: 'ninjas', nigger: 'ninja', niggers: 'ninjas',
}


// Precompiled once at module load, not per keystroke/send - PROFANITY_WORDS
// is plain a-z only, so no regex-special characters need escaping here.
// Boundaries use lookaround (not \b) on purpose - \b only fires at a
// \w/\W transition, but a leetspeak match can legitimately START or END
// on a symbol (the 'a' class includes '@', so "@ss" is a real match) and
// \b silently fails right before/after a non-word character with another
// non-word character (like a space) on its other side. Checking "not a
// letter" directly on both sides catches that while still blocking
// "assassin" the same way \b did (the character right after a would-be
// "ass" match there is "a", so the lookahead fails).
export const PROFANITY_ENTRIES = PROFANITY_WORDS.map((word) => {
  const pattern = word.split('').map((ch) => {
    const cls = PROFANITY_LEET_MAP[ch]
    return cls ? `[${cls}]` : ch
  }).join('')
  return { regex: new RegExp(`(?<![a-zA-Z])${pattern}(?![a-zA-Z])`, 'gi'), replacement: PROFANITY_REPLACEMENTS[word] || null }
})

// Runs right before a chat message is sent (see ChatUI.sendChatMessage/
// ChatUI.sendServerChatMessage) so the censored text is what actually reaches
// Firestore - every viewer sees it censored, not just the sender's own
// client (there's no backend here to filter on the way in, same trust
// model as everything else in this file - see CLAUDE.md's anti-cheat
// note). A word with an entry in PROFANITY_REPLACEMENTS gets swapped for
// that word instead; everything else gets asterisked to the same length
// as what matched, so the rest of the sentence still reads naturally.
export function _censorText(text) {
  let result = text
  for (const { regex, replacement } of PROFANITY_ENTRIES) {
    result = result.replace(regex, (m) => replacement || '*'.repeat(m.length))
  }
  return result
}

// Profile panel grouping (see _openProfilePanel) - every stat row's stable
// id (the first element of its row tuple) mapped to one of 4 categories,
// rendered in PROFILE_GROUP_ORDER's fixed order. A row with no entry here
// falls back to Social & Meta (the catch-all group) rather than being
// silently dropped, so a future new row can't vanish from the panel just
// because this table wasn't updated for it.
export const PROFILE_STAT_GROUPS = {
  profileTotalKills: 'combat',
  profileBestKills: 'combat',
  profileBestKillStreak: 'combat',
  profileBestStreakDate: 'combat',
  profileKillsPerMin: 'combat',
  profileTotalRuns: 'survival',
  profileBestNight: 'survival',
  profilePlaytime: 'survival',
  profileWinRate: 'survival',
  profileLongestSession: 'survival',
  profileAvgRunLength: 'survival',
  profileNetWorth: 'economy',
  profileTotalSpent: 'economy',
  profileCoinsRatio: 'economy',
  profileCoinsToday: 'economy',
  profileMostProfitableRun: 'economy',
  profileAchievements: 'socialMeta',
  profilePrestige: 'socialMeta',
  profileMostUsedMutator: 'socialMeta',
  profileLastPlayed: 'socialMeta',
  profileFavoriteDayOfWeek: 'socialMeta',
  profilePlayClicks: 'socialMeta',
}
export const PROFILE_GROUP_ORDER = [
  ['combat', 'profileGroupCombat'],
  ['survival', 'profileGroupSurvival'],
  ['economy', 'profileGroupEconomy'],
  ['socialMeta', 'profileGroupSocialMeta'],
]

// Lowest resolution the map editor's auto resolution may drop to, in
// pixels per CSS pixel - only reached on devices too slow at 1.
export const EDITOR_MIN_PIXEL_RATIO = 0.6
// Last visit's save-driven homepage values (see _saveMenuPaintCache).
export const MENU_PAINT_CACHE_KEY = 'menu-paint-cache'
// How long the clan list loaded when General opens stays fresh.
export const CLAN_RANKING_CACHE_MS = 60000
// The What's New update card fades away by itself after this long.
export const UPDATE_BANNER_SHOW_MS = 12000
export const UPDATE_BANNER_FADE_MS = 900
export const MENU_PAINT_CACHE_ROOTS = ['menu-currency-bar', 'menu-player-badge', 'player-showcase-header', 'menu-hero', 'menu-nav-buttons', 'menu-links-row']
