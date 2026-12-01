// Central translation store. Keys are grouped by feature area; values may
// contain {placeholders} for interpolation and **word** markup for the
// literal keyboard-key labels embedded in control-hint sentences (rendered
// as <b> via tHtml). Keyboard key names themselves (WASD, Tab, Esc, F...)
// stay in Latin script across every language, matching how most localized
// games present keybinds.

import en from './i18n/en.js'
import zh from './i18n/zh.js'
import hi from './i18n/hi.js'
import es from './i18n/es.js'
import fr from './i18n/fr.js'
import ru from './i18n/ru.js'
import id from './i18n/id.js'
import de from './i18n/de.js'
import ja from './i18n/ja.js'
import vi from './i18n/vi.js'
import moreEn from './i18n/more-settings-en.js'
import moreZh from './i18n/more-settings-zh.js'
import moreHi from './i18n/more-settings-hi.js'
import moreEs from './i18n/more-settings-es.js'
import tradeEn from './i18n/trade-en.js'
import tradeZh from './i18n/trade-zh.js'
import tradeHi from './i18n/trade-hi.js'
import tradeEs from './i18n/trade-es.js'
import petDuelEn from './i18n/petduel-en.js'
import petDuelZh from './i18n/petduel-zh.js'
import petDuelHi from './i18n/petduel-hi.js'
import petDuelEs from './i18n/petduel-es.js'
import weeklyEn from './i18n/weekly-en.js'
import weeklyZh from './i18n/weekly-zh.js'
import weeklyHi from './i18n/weekly-hi.js'
import weeklyEs from './i18n/weekly-es.js'
import capsuleEn from './i18n/capsule-en.js'
import capsuleZh from './i18n/capsule-zh.js'
import capsuleHi from './i18n/capsule-hi.js'
import capsuleEs from './i18n/capsule-es.js'
import rankEn from './i18n/rank-en.js'
import rankZh from './i18n/rank-zh.js'
import rankHi from './i18n/rank-hi.js'
import rankEs from './i18n/rank-es.js'
import petTradeEn from './i18n/pettrade-en.js'
import petTradeZh from './i18n/pettrade-zh.js'
import petTradeHi from './i18n/pettrade-hi.js'
import petTradeEs from './i18n/pettrade-es.js'
import raidEn from './i18n/raid-en.js'
import raidZh from './i18n/raid-zh.js'
import raidHi from './i18n/raid-hi.js'
import raidEs from './i18n/raid-es.js'
import raceEn from './i18n/race-en.js'
import raceZh from './i18n/race-zh.js'
import raceHi from './i18n/race-hi.js'
import raceEs from './i18n/race-es.js'
import stepsEn from './i18n/steps-en.js'
import stepsZh from './i18n/steps-zh.js'
import stepsHi from './i18n/steps-hi.js'
import stepsEs from './i18n/steps-es.js'
import standEn from './i18n/stand-en.js'
import standZh from './i18n/stand-zh.js'
import standHi from './i18n/stand-hi.js'
import standEs from './i18n/stand-es.js'
import fireworksEn from './i18n/fireworks-en.js'
import fireworksZh from './i18n/fireworks-zh.js'
import fireworksHi from './i18n/fireworks-hi.js'
import fireworksEs from './i18n/fireworks-es.js'
import lanternsEn from './i18n/lanterns-en.js'
import lanternsZh from './i18n/lanterns-zh.js'
import lanternsHi from './i18n/lanterns-hi.js'
import lanternsEs from './i18n/lanterns-es.js'
import mayorEn from './i18n/mayor-en.js'
import mayorZh from './i18n/mayor-zh.js'
import mayorHi from './i18n/mayor-hi.js'
import mayorEs from './i18n/mayor-es.js'
import boardgamesEn from './i18n/boardgames-en.js'
import boardgamesZh from './i18n/boardgames-zh.js'
import boardgamesHi from './i18n/boardgames-hi.js'
import boardgamesEs from './i18n/boardgames-es.js'
import jigsawEn from './i18n/jigsaw-en.js'
import jigsawZh from './i18n/jigsaw-zh.js'
import jigsawHi from './i18n/jigsaw-hi.js'
import jigsawEs from './i18n/jigsaw-es.js'
import songsEn from './i18n/songs-en.js'
import songsZh from './i18n/songs-zh.js'
import songsHi from './i18n/songs-hi.js'
import songsEs from './i18n/songs-es.js'
import movieEn from './i18n/movie-en.js'
import movieZh from './i18n/movie-zh.js'
import movieHi from './i18n/movie-hi.js'
import movieEs from './i18n/movie-es.js'
import boatsEn from './i18n/boats-en.js'
import boatsZh from './i18n/boats-zh.js'
import boatsHi from './i18n/boats-hi.js'
import boatsEs from './i18n/boats-es.js'
import calendarEn from './i18n/calendar-en.js'
import calendarZh from './i18n/calendar-zh.js'
import calendarHi from './i18n/calendar-hi.js'
import calendarEs from './i18n/calendar-es.js'
import translatorEn from './i18n/translator-en.js'
import translatorZh from './i18n/translator-zh.js'
import translatorHi from './i18n/translator-hi.js'
import translatorEs from './i18n/translator-es.js'
import lassoEn from './i18n/lasso-en.js'
import lassoZh from './i18n/lasso-zh.js'
import lassoHi from './i18n/lasso-hi.js'
import lassoEs from './i18n/lasso-es.js'
import droneEn from './i18n/drone-en.js'
import droneZh from './i18n/drone-zh.js'
import droneHi from './i18n/drone-hi.js'
import droneEs from './i18n/drone-es.js'
import fossilEn from './i18n/fossil-en.js'
import fossilZh from './i18n/fossil-zh.js'
import fossilHi from './i18n/fossil-hi.js'
import fossilEs from './i18n/fossil-es.js'
import bugnetEn from './i18n/bugnet-en.js'
import bugnetZh from './i18n/bugnet-zh.js'
import bugnetHi from './i18n/bugnet-hi.js'
import bugnetEs from './i18n/bugnet-es.js'
import shrinkEn from './i18n/shrink-en.js'
import shrinkZh from './i18n/shrink-zh.js'
import shrinkHi from './i18n/shrink-hi.js'
import shrinkEs from './i18n/shrink-es.js'
import shopSkinsEn from './i18n/shopskins-en.js'
import shopSkinsZh from './i18n/shopskins-zh.js'
import shopSkinsHi from './i18n/shopskins-hi.js'
import shopSkinsEs from './i18n/shopskins-es.js'
import quizEn from './i18n/quiz-en.js'
import quizZh from './i18n/quiz-zh.js'
import quizHi from './i18n/quiz-hi.js'
import quizEs from './i18n/quiz-es.js'
import hordeEn from './i18n/horde-en.js'
import hordeZh from './i18n/horde-zh.js'
import hordeHi from './i18n/horde-hi.js'
import hordeEs from './i18n/horde-es.js'
import fashionEn from './i18n/fashion-en.js'
import fashionZh from './i18n/fashion-zh.js'
import fashionHi from './i18n/fashion-hi.js'
import fashionEs from './i18n/fashion-es.js'
import roadEn from './i18n/road-en.js'
import roadZh from './i18n/road-zh.js'
import roadHi from './i18n/road-hi.js'
import roadEs from './i18n/road-es.js'
import drawEn from './i18n/draw-en.js'
import drawZh from './i18n/draw-zh.js'
import drawHi from './i18n/draw-hi.js'
import drawEs from './i18n/draw-es.js'
import sumoEn from './i18n/sumo-en.js'
import sumoZh from './i18n/sumo-zh.js'
import sumoHi from './i18n/sumo-hi.js'
import sumoEs from './i18n/sumo-es.js'
import rodeoEn from './i18n/rodeo-en.js'
import rodeoZh from './i18n/rodeo-zh.js'
import rodeoHi from './i18n/rodeo-hi.js'
import rodeoEs from './i18n/rodeo-es.js'
import planesEn from './i18n/planes-en.js'
import planesZh from './i18n/planes-zh.js'
import planesHi from './i18n/planes-hi.js'
import planesEs from './i18n/planes-es.js'
import bridgeEn from './i18n/bridge-en.js'
import bridgeZh from './i18n/bridge-zh.js'
import bridgeHi from './i18n/bridge-hi.js'
import bridgeEs from './i18n/bridge-es.js'
import dominoEn from './i18n/domino-en.js'
import dominoZh from './i18n/domino-zh.js'
import dominoHi from './i18n/domino-hi.js'
import dominoEs from './i18n/domino-es.js'
import campfireEn from './i18n/campfire-en.js'
import campfireZh from './i18n/campfire-zh.js'
import campfireHi from './i18n/campfire-hi.js'
import campfireEs from './i18n/campfire-es.js'
import makerEn from './i18n/maker-en.js'
import makerZh from './i18n/maker-zh.js'
import makerHi from './i18n/maker-hi.js'
import makerEs from './i18n/maker-es.js'
import dmModesEn from './i18n/dmmodes-en.js'
import dmModesZh from './i18n/dmmodes-zh.js'
import dmModesHi from './i18n/dmmodes-hi.js'
import dmModesEs from './i18n/dmmodes-es.js'
import dmExtrasEn from './i18n/dmextras-en.js'
import dmExtrasZh from './i18n/dmextras-zh.js'
import dmExtrasHi from './i18n/dmextras-hi.js'
import dmExtrasEs from './i18n/dmextras-es.js'
import campRaidEn from './i18n/campraid-en.js'
import campRaidZh from './i18n/campraid-zh.js'
import campRaidHi from './i18n/campraid-hi.js'
import campRaidEs from './i18n/campraid-es.js'

// nameKey points at a languageName* string (see each language's own
// STRINGS block below) - the Settings > Language grid's bold label reads
// through t(nameKey) instead of the plain `name` field below, so the
// whole list re-labels into whichever language is currently active
// (native already did this on its own, being the language's own
// self-name in its own script either way - see Game.js's _bindSettings).
// `name` itself stays as a plain English fallback/reference label, not
// rendered directly anywhere anymore.
export const LANGUAGES = [
  { code: 'en', name: 'English', native: 'English', nameKey: 'languageNameEn' },
  { code: 'zh', name: 'Mandarin Chinese', native: '中文', nameKey: 'languageNameZh' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', nameKey: 'languageNameHi' },
  { code: 'es', name: 'Spanish', native: 'Español', nameKey: 'languageNameEs' },
  { code: 'fr', name: 'French', native: 'Français', nameKey: 'languageNameFr' },
  { code: 'ru', name: 'Russian', native: 'Русский', nameKey: 'languageNameRu' },
  { code: 'id', name: 'Indonesian', native: 'Bahasa Indonesia', nameKey: 'languageNameId' },
  { code: 'de', name: 'German', native: 'Deutsch', nameKey: 'languageNameDe' },
  { code: 'ja', name: 'Japanese', native: '日本語', nameKey: 'languageNameJa' },
  { code: 'vi', name: 'Vietnamese', native: 'Tiếng Việt', nameKey: 'languageNameVi' },
  // Names added 2026-09-13 at Gaymi's request - neither has a STRINGS
  // block yet (falls back to English everywhere, same as any other
  // language would with zero keys), added when someone actually
  // translates them.
  { code: 'it', name: 'Italian', native: 'Italiano', nameKey: 'languageNameIt' },
  { code: 'pt-BR', name: 'Brazilian Portuguese', native: 'Português (Brasil)', nameKey: 'languageNamePtBr' },
]

// The 2026-11-11 settings keep their text in their own files.
Object.assign(en, moreEn)
Object.assign(zh, moreZh)
Object.assign(hi, moreHi)
Object.assign(es, moreEs)
// Skin Trades (SkinTrade.js, 2026-11-23).
Object.assign(en, tradeEn)
Object.assign(zh, tradeZh)
Object.assign(hi, tradeHi)
Object.assign(es, tradeEs)
// Friend pet battles (FriendBattle.js, 2026-11-23).
Object.assign(en, petDuelEn)
Object.assign(zh, petDuelZh)
Object.assign(hi, petDuelHi)
Object.assign(es, petDuelEs)
// Weekly Challenge (WeeklyChallenge.js, 2026-11-24).
Object.assign(en, weeklyEn)
Object.assign(zh, weeklyZh)
Object.assign(hi, weeklyHi)
Object.assign(es, weeklyEs)
// Time Capsule (TimeCapsule.js, 2026-11-27).
Object.assign(en, capsuleEn)
Object.assign(zh, capsuleZh)
Object.assign(hi, capsuleHi)
Object.assign(es, capsuleEs)
// Pet battle leaderboard (PetRank.js, 2026-11-24).
Object.assign(en, rankEn)
Object.assign(zh, rankZh)
Object.assign(hi, rankHi)
Object.assign(es, rankEs)
// Pet trading (PetTrade.js, 2026-11-24).
Object.assign(en, petTradeEn)
Object.assign(zh, petTradeZh)
Object.assign(hi, petTradeHi)
Object.assign(es, petTradeEs)
// Co-op Boss Raid (PetRaid.js, 2026-11-24).
Object.assign(en, raidEn)
Object.assign(zh, raidZh)
Object.assign(hi, raidHi)
Object.assign(es, raidEs)
// Pet Races (CampRace.js, 2026-11-27).
Object.assign(en, raceEn)
Object.assign(zh, raceZh)
Object.assign(hi, raceHi)
Object.assign(es, raceEs)
Object.assign(en, standEn)
Object.assign(zh, standZh)
Object.assign(hi, standHi)
Object.assign(es, standEs)
Object.assign(en, fireworksEn)
Object.assign(zh, fireworksZh)
Object.assign(hi, fireworksHi)
Object.assign(es, fireworksEs)
Object.assign(en, lanternsEn)
Object.assign(zh, lanternsZh)
Object.assign(hi, lanternsHi)
Object.assign(es, lanternsEs)
Object.assign(en, mayorEn)
Object.assign(zh, mayorZh)
Object.assign(hi, mayorHi)
Object.assign(es, mayorEs)
// Board Games table (CampBoardGames.js, 2026-11-29).
Object.assign(en, boardgamesEn)
Object.assign(zh, boardgamesZh)
Object.assign(hi, boardgamesHi)
Object.assign(es, boardgamesEs)
// Photo Jigsaw table (CampJigsaw.js, 2026-11-29).
Object.assign(en, jigsawEn)
Object.assign(zh, jigsawZh)
Object.assign(hi, jigsawHi)
Object.assign(es, jigsawEs)
Object.assign(en, songsEn)
Object.assign(zh, songsZh)
Object.assign(hi, songsHi)
Object.assign(es, songsEs)
Object.assign(en, movieEn)
Object.assign(zh, movieZh)
Object.assign(hi, movieHi)
Object.assign(es, movieEs)
// Bumper Boats (CampBoats.js, 2026-11-29).
Object.assign(en, boatsEn)
Object.assign(zh, boatsZh)
Object.assign(hi, boatsHi)
Object.assign(es, boatsEs)
// December Door Calendar (CampCalendar.js, 2026-11-29).
Object.assign(en, calendarEn)
Object.assign(zh, calendarZh)
Object.assign(hi, calendarHi)
Object.assign(es, calendarEs)
// Slingshot + Zombie Translator (ZombieTranslator.js, 2026-11-29).
Object.assign(en, translatorEn)
Object.assign(zh, translatorZh)
Object.assign(hi, translatorHi)
Object.assign(es, translatorEs)
// Lasso (PlayLasso.js, 2026-11-29).
Object.assign(en, lassoEn)
Object.assign(zh, lassoZh)
Object.assign(hi, lassoHi)
Object.assign(es, lassoEs)
// Scout Drone (ScoutDrone.js, 2026-11-29).
Object.assign(en, droneEn)
Object.assign(zh, droneZh)
Object.assign(hi, droneHi)
Object.assign(es, droneEs)
Object.assign(en, fossilEn)
Object.assign(zh, fossilZh)
Object.assign(hi, fossilHi)
Object.assign(es, fossilEs)
Object.assign(en, bugnetEn)
Object.assign(zh, bugnetZh)
Object.assign(hi, bugnetHi)
Object.assign(es, bugnetEs)
Object.assign(en, shrinkEn)
Object.assign(zh, shrinkZh)
Object.assign(hi, shrinkHi)
Object.assign(es, shrinkEs)
Object.assign(en, shopSkinsEn)
Object.assign(zh, shopSkinsZh)
Object.assign(hi, shopSkinsHi)
Object.assign(es, shopSkinsEs)
Object.assign(en, quizEn)
Object.assign(zh, quizZh)
Object.assign(hi, quizHi)
Object.assign(es, quizEs)
Object.assign(en, hordeEn)
Object.assign(zh, hordeZh)
Object.assign(hi, hordeHi)
Object.assign(es, hordeEs)
Object.assign(en, fashionEn)
Object.assign(zh, fashionZh)
Object.assign(hi, fashionHi)
Object.assign(es, fashionEs)
Object.assign(en, roadEn)
Object.assign(zh, roadZh)
Object.assign(hi, roadHi)
Object.assign(es, roadEs)
Object.assign(en, drawEn)
Object.assign(zh, drawZh)
Object.assign(hi, drawHi)
Object.assign(es, drawEs)
Object.assign(en, sumoEn)
Object.assign(zh, sumoZh)
Object.assign(hi, sumoHi)
Object.assign(es, sumoEs)
Object.assign(en, rodeoEn)
Object.assign(zh, rodeoZh)
Object.assign(hi, rodeoHi)
Object.assign(es, rodeoEs)
Object.assign(en, planesEn)
Object.assign(zh, planesZh)
Object.assign(hi, planesHi)
Object.assign(es, planesEs)
Object.assign(en, bridgeEn)
Object.assign(zh, bridgeZh)
Object.assign(hi, bridgeHi)
Object.assign(es, bridgeEs)
Object.assign(en, dominoEn)
Object.assign(zh, dominoZh)
Object.assign(hi, dominoHi)
Object.assign(es, dominoEs)
Object.assign(en, campfireEn)
Object.assign(zh, campfireZh)
Object.assign(hi, campfireHi)
Object.assign(es, campfireEs)
Object.assign(en, makerEn)
Object.assign(zh, makerZh)
Object.assign(hi, makerHi)
Object.assign(es, makerEs)
Object.assign(en, dmModesEn)
Object.assign(zh, dmModesZh)
Object.assign(hi, dmModesHi)
Object.assign(es, dmModesEs)
Object.assign(en, dmExtrasEn)
Object.assign(zh, dmExtrasZh)
Object.assign(hi, dmExtrasHi)
Object.assign(es, dmExtrasEs)
Object.assign(en, stepsEn)
Object.assign(zh, stepsZh)
Object.assign(hi, stepsHi)
Object.assign(es, stepsEs)
Object.assign(en, campRaidEn)
Object.assign(zh, campRaidZh)
Object.assign(hi, campRaidHi)
Object.assign(es, campRaidEs)
const STRINGS = { en, zh, hi, es, fr, ru, id, de, ja, vi }

// Read by scripts/check-docs.mjs (typed key letters) - not used at runtime.
export { STRINGS }

let currentLang = 'en'

export function setLanguage(code) {
  currentLang = STRINGS[code] ? code : 'en'
}

// Text never types a key letter: it says {key:interact}, {key:healthPack}...
// and the player's real key fills in here (Keybinds.js registers the
// lookup), so a message can't go stale when a key moves or is rebound -
// "press H to use" outlived the hotbar move to slot 4 for days (2026-10-04).
// scripts/check-docs.mjs fails on a typed key letter in en/zh/hi/es.
let keyNameFor = () => undefined
export function setKeyNameLookup(fn) {
  keyNameFor = fn
}

function interpolate(str, params) {
  if (str.includes('{key:')) {
    str = str.replace(/\{key:(\w+)\}/g, (m, id) => keyNameFor(id) ?? m)
  }
  if (!params) return str
  return str.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? params[k] : `{${k}}`))
}

export function t(key, params) {
  const dict = STRINGS[currentLang] || STRINGS.en
  const raw = dict[key] ?? STRINGS.en[key] ?? key
  return interpolate(raw, params)
}

// Converts **token** markup to <b>token</b> for innerHTML rendering of
// control-hint strings that embed literal keyboard-key labels.
export function tHtml(key, params) {
  return t(key, params).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
}
