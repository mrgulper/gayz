// Central translation store. Keys are grouped by feature area; values may
// contain {placeholders} for interpolation and **word** markup for the
// literal keyboard-key labels embedded in control-hint sentences (rendered
// as <b> via tHtml). Keyboard key names themselves (WASD, Tab, Esc, F...)
// stay in Latin script across every language, matching how most localized
// games present keybinds.

import en from './i18n/lang-en.js'
import fr from './i18n/fr.js'
import ru from './i18n/ru.js'
import id from './i18n/id.js'
import de from './i18n/de.js'
import ja from './i18n/ja.js'
import vi from './i18n/vi.js'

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

// Faster loading (2026-12-01): Mandarin, Hindi and Spanish are big (~1.4 MB
// together), so they are no longer in the startup code - each is its own
// file, fetched only when a player uses it. main.js loads the saved one
// before the game starts (no English flash); picking one in Settings loads
// it first too. Until it arrives, t() shows English. The service worker
// still keeps all of them for offline play.
const LAZY = {
  zh: () => import('./i18n/lang-zh.js'),
  hi: () => import('./i18n/lang-hi.js'),
  es: () => import('./i18n/lang-es.js'),
}

// Filled in as languages load. Read by scripts/check-docs.mjs and tests
// (call loadAllLanguages() first to get every language).
const STRINGS = { en, fr, ru, id, de, ja, vi }
export { STRINGS }
const BLOCK_WORDS = {}

let currentLang = 'en'
const loading = {}
let onLanguageLoaded = () => {}

// Called when a language finishes loading after setLanguage already picked
// it (Game.js re-applies the text).
export function setLanguageLoadedHandler(fn) {
  onLanguageLoaded = fn
}

// Resolves once that language's text is ready (at once for built-in ones).
// Never rejects - offline with nothing cached just stays on English.
export function loadLanguage(code) {
  if (STRINGS[code] || !LAZY[code]) return Promise.resolve()
  loading[code] ||= LAZY[code]()
    .then((m) => {
      STRINGS[code] = m.default
      BLOCK_WORDS[code] = m.blocks
    })
    .catch(() => { delete loading[code] })
  return loading[code]
}

export function loadAllLanguages() {
  return Promise.all(Object.keys(LAZY).map(loadLanguage))
}

export function isLanguageCode(code) {
  return !!(STRINGS[code] || LAZY[code])
}

export function setLanguage(code) {
  currentLang = isLanguageCode(code) ? code : 'en'
  if (!STRINGS[currentLang]) {
    const want = currentLang
    loadLanguage(want).then(() => { if (currentLang === want && STRINGS[want]) onLanguageLoaded() })
  }
}

// Text never types a key letter: it says {key:interact}, {key:healthPack}...
// and the player's real key fills in here (Keybinds.js registers the
// lookup), so a message can't go stale when a key moves or is rebound -
// "press H to use" outlived the hotbar move to slot 4 for days (2026-10-04).
// scripts/check-docs.mjs fails on a typed key letter in en/zh/hi/es.
// padOn: a controller is being used, so a phone's hints name its buttons.
let keyNameFor = () => undefined
let padOn = () => false
export function setKeyNameLookup(fn, padInUse = () => false) {
  keyNameFor = fn
  padOn = padInUse
}

// On a phone there is no E key: "Press {key:use} to..." reads "Tap Use
// to..." there, for every hint without a wording of its own (key + 'Touch').
// The button names are the ones those wordings use too.
const TOUCH_KEYS = {
  en: { use: 'Use', jump: 'Jump', crouch: 'Crouch', shop: 'Shop' },
  es: { use: 'Interactuar', jump: 'Saltar', crouch: 'Agacharse', shop: 'Tienda' },
  hi: { use: 'इंटरैक्ट करें', jump: 'कूदें', crouch: 'झुकें', shop: 'दुकान' },
  zh: { use: '“互动”', jump: '“跳跃”', crouch: '“蹲下”', shop: '“商店”' },
}
const TOUCH_KEY = /\{key:(use|jump|crouch|shop)\}/
export function touchWords(str, lang) {
  if (!TOUCH_KEY.test(str)) return str
  const names = TOUCH_KEYS[lang] || TOUCH_KEYS.en
  // "Use ({key:use})" and "the Shop ({key:shop})" already say the button's name.
  let s = str.replace(/\s?[（(]\{key:(?:use|shop)\}[)）]/g, '')
  if (lang === 'es') s = s.replace(/\b([Pp])ulsa (?=(?:\*\*)?\{key:)/g, (m, p) => (p === 'P' ? 'Toca ' : 'toca ')).replace(/\bpulses (?=(?:\*\*)?\{key:)/g, 'toques ')
  else if (lang === 'zh') s = s.replace(/按 ?(?=(?:\*\*)?\{key:)/g, '点').replace(/(\{key:(?:use|jump|crouch|shop)\}) /g, '$1')
  else if (lang !== 'hi') s = s.replace(/\b([Pp])ress (?=(?:\*\*)?\{key:)/g, (m, p) => (p === 'P' ? 'Tap ' : 'tap '))
  return s.replace(/\{key:(use|jump|crouch|shop)\}/g, (m, id) => names[id])
}

function interpolate(str, params) {
  if (str.includes('{key:')) {
    str = str.replace(/\{key:(\w+)\}/g, (m, id) => keyNameFor(id) ?? m)
  }
  if (!params) return str
  return str.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? params[k] : `{${k}}`))
}

// A phone or tablet: no mouse, no keys (the same check as BuildTouch.isTouchDevice).
const TOUCH = typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none) and (pointer: coarse)').matches

export function t(key, params) {
  const dict = STRINGS[currentLang] || STRINGS.en
  // On a phone, the wording without mouse and keys where there is one
  // (key + 'Touch': "Tap Fire to cast", 2026-12-28).
  const touch = TOUCH || (typeof document !== 'undefined' && document.body?.classList.contains('touch-play-on'))
  const own = touch && (dict[`${key}Touch`] ?? (dict[key] === undefined ? STRINGS.en[`${key}Touch`] : undefined))
  const raw = own || (dict[key] ?? STRINGS.en[key] ?? key)
  if (touch && raw.includes?.('{key:') && !padOn()) return interpolate(touchWords(raw, dict[key] === undefined ? 'en' : currentLang), params)
  return interpolate(raw, params)
}

// The wording for exactly one ("1 star", key + 'One') or for the rest.
export function tn(key, params) {
  return t(params?.n === 1 ? `${key}One` : key, params)
}

// The language a text really shows in (English where it isn't translated
// yet), so a date put inside it matches its words.
export function languageOf(key) {
  return STRINGS[currentLang]?.[key] !== undefined ? currentLang : 'en'
}

// The language for a date or a time shown beside translated words: the one
// picked in Settings, or (English, or not translated) the player's own.
export function dateLang() {
  return currentLang !== 'en' && STRINGS[currentLang] ? currentLang : undefined
}

// Block names and descriptions (i18n/blocks-<lang>.js), or null in English
// and wherever there are none yet. They come along with the language's own
// file, so nothing extra loads for anyone playing in English.
export function blockWords() {
  return BLOCK_WORDS[currentLang] || null
}

// Converts **token** markup to <b>token</b> for innerHTML rendering of
// control-hint strings that embed literal keyboard-key labels.
export function tHtml(key, params) {
  return t(key, params).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
}
