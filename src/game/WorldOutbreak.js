// World Outbreak (Twentieth idea list #8, 2026-12-14): a world map where
// every country starts overrun by zombies, and players' kills clear them.
// You fight for one country (a guess from your time zone at first; tap
// another on the map to switch). Every finished game adds its kills to
// your country; a country is CLEARED once the world's kills there reach
// its target. The map starts over every month (a "season", UTC month).
// When a country you helped is cleared you claim OUTBREAK_COINS coins for
// it, once per country per season.
//
// Cheap, the World Goal's way (WorldGoal.js):
// - One Firestore doc per season: outbreak/{YYYY-MM} = { c0: n, c1: n, ... }
//   (c<i> = EARTH_COUNTRIES[i]). A write changes one country, up by at most
//   OUTBREAK_STEP (the rules refuse more). Anyone can add (signed in or not).
// - Kills wait in a pile (gayz-outbreak-pending) and go at most every
//   SEND_GAP_MS. Reading the map is one doc read, cached READ_CACHE_MS.
//
// Targets come from each country's land area (OUTBREAK_AREA, worked out
// once from EarthCountries.js's grid, weighted for latitude), so this file
// never loads the big map; only the map panel does (WorldNewsUI.js).
// Targets and coins are guesses.

export const OUTBREAK_STEP = 500
export const OUTBREAK_COINS = 150
const MAX_STEPS_PER_SEND = 40
const SEND_GAP_MS = 5 * 60 * 1000
const READ_CACHE_MS = 10 * 60 * 1000
const PENDING_KEY = 'gayz-outbreak-pending'
const LAST_SEND_KEY = 'gayz-outbreak-last-send'
const CACHE_KEY = 'gayz-outbreak-cache'
export const OUTBREAK_COUNTRY_KEY = 'gayz-outbreak-country'

// Land area per EARTH_COUNTRIES index (half-degree cells x cos(latitude)).
export const OUTBREAK_AREA = [9, 293, 28, 3249, 3144, 866, 149, 163, 661, 890, 290, 724, 158, 193, 578, 405, 11, 20, 5469, 8, 6, 126, 719, 4, 8, 390, 11, 667, 59, 2758, 357, 432, 381, 33, 20, 44, 39, 6, 41, 11, 309, 73, 49, 212, 89, 6, 5, 46, 115, 189, 277, 55, 383, 356, 33, 379, 298, 152, 19, 77, 112, 78, 19, 34, 29, 93, 212, 112, 90, 14, 246, 37, 279, 8, 435, 11, 4, 4, 206, 3, 8, 47, 751, 27, 27, 5, 3, 136, 106, 5, 58, 167, 72, 218, 117, 42, 36, 492, 1014, 52, 13, 50, 286, 211, 48, 63, 162, 536, 64, 5, 153, 65, 190, 103, 22, 29, 10, 77, 22, 22, 16, 117, 34, 45, 272, 10, 16, 15, 1, 10, 14, 29, 174, 19, 8, 18, 102, 2547, 27, 3093, 13, 118, 15, 89, 36, 34, 27, 123, 123, 4, 9, 112, 17, 28, 36, 151, 139, 154, 635, 3689, 0, 5, 207, 332, 548, 369, 10, 59, 87, 11, 19, 9, 26, 5, 5, 4, 212]
export const OUTBREAK_COUNTRIES = OUTBREAK_AREA.length

// Kills a country needs: 300 for the smallest, up to 30,000 (a guess).
export function outbreakTarget(i) {
  const area = OUTBREAK_AREA[i] || 0
  return Math.max(300, Math.min(30000, Math.round((200 + area * 6) / 100) * 100))
}

// "2026-12" - the UTC month.
export function outbreakSeason(date = new Date()) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

// Days left in the season (at least 1).
export function outbreakDaysLeft(date = new Date()) {
  const end = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)
  return Math.max(1, Math.ceil((end - date.getTime()) / 86400000))
}

export function validCountry(i) {
  return Number.isInteger(i) && i >= 0 && i < OUTBREAK_COUNTRIES
}

// A first guess at the player's country from their time zone.
const TZ_COUNTRY = {
  'America/New_York': 4, 'America/Chicago': 4, 'America/Denver': 4, 'America/Los_Angeles': 4, 'America/Phoenix': 4, 'America/Anchorage': 4, 'America/Detroit': 4, 'America/Boise': 4, 'Pacific/Honolulu': 4,
  'America/Toronto': 3, 'America/Vancouver': 3, 'America/Edmonton': 3, 'America/Winnipeg': 3, 'America/Halifax': 3, 'America/Regina': 3, 'America/St_Johns': 3,
  'America/Mexico_City': 27, 'America/Tijuana': 27, 'America/Monterrey': 27, 'America/Cancun': 27,
  'America/Sao_Paulo': 29, 'America/Bahia': 29, 'America/Fortaleza': 29, 'America/Manaus': 29, 'America/Recife': 29,
  'America/Buenos_Aires': 9, 'America/Bogota': 32, 'America/Lima': 31, 'America/Santiago': 10, 'America/Caracas': 40, 'America/La_Paz': 30, 'America/Montevideo': 28, 'America/Asuncion': 156, 'America/Guayaquil': 44, 'America/Havana': 47, 'America/Puerto_Rico': 45, 'America/Santo_Domingo': 17, 'America/Guatemala': 38, 'America/Panama': 33, 'America/Costa_Rica': 34, 'America/Jamaica': 46,
  'Europe/London': 143, 'Europe/Dublin': 133, 'Europe/Paris': 43, 'Europe/Berlin': 121, 'Europe/Madrid': 132, 'Europe/Rome': 141, 'Europe/Amsterdam': 130, 'Europe/Brussels': 129, 'Europe/Lisbon': 131, 'Europe/Vienna': 114, 'Europe/Zurich': 127, 'Europe/Stockholm': 110, 'Europe/Oslo': 21, 'Europe/Copenhagen': 142, 'Europe/Helsinki': 151, 'Europe/Warsaw': 113, 'Europe/Prague': 153, 'Europe/Budapest': 115, 'Europe/Bucharest': 117, 'Europe/Sofia': 122, 'Europe/Athens': 123, 'Europe/Istanbul': 124, 'Europe/Kiev': 112, 'Europe/Kyiv': 112, 'Europe/Moscow': 18, 'Europe/Minsk': 111, 'Europe/Belgrade': 172, 'Europe/Zagreb': 126, 'Europe/Vilnius': 118, 'Europe/Riga': 119, 'Europe/Tallinn': 120, 'Europe/Bratislava': 152, 'Europe/Ljubljana': 150,
  'Asia/Kolkata': 98, 'Asia/Calcutta': 98, 'Asia/Shanghai': 139, 'Asia/Chongqing': 139, 'Asia/Hong_Kong': 139, 'Asia/Taipei': 140, 'Asia/Tokyo': 155, 'Asia/Seoul': 96, 'Asia/Manila': 147, 'Asia/Jakarta': 8, 'Asia/Bangkok': 91, 'Asia/Ho_Chi_Minh': 94, 'Asia/Saigon': 94, 'Asia/Kuala_Lumpur': 148, 'Asia/Singapore': 148, 'Asia/Karachi': 102, 'Asia/Dhaka': 99, 'Asia/Tehran': 107, 'Asia/Dubai': 84, 'Asia/Riyadh': 158, 'Asia/Baghdad': 87, 'Asia/Jerusalem': 76, 'Asia/Kathmandu': 101, 'Asia/Colombo': 138, 'Asia/Almaty': 5, 'Asia/Tashkent': 6, 'Asia/Yangon': 93, 'Asia/Ulaanbaatar': 97, 'Asia/Kabul': 103,
  'Africa/Lagos': 56, 'Africa/Cairo': 163, 'Africa/Johannesburg': 25, 'Africa/Nairobi': 13, 'Africa/Casablanca': 162, 'Africa/Algiers': 82, 'Africa/Accra': 59, 'Africa/Addis_Ababa': 165, 'Africa/Kinshasa': 11, 'Africa/Dar_es_Salaam': 1, 'Africa/Kampala': 168, 'Africa/Tunis': 81,
  'Pacific/Auckland': 136, 'Pacific/Fiji': 0,
}

export function guessCountry(tz) {
  let zone = tz
  if (zone === undefined) {
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone } catch { zone = '' }
  }
  zone = String(zone || '')
  if (zone in TZ_COUNTRY) return TZ_COUNTRY[zone]
  if (zone.startsWith('Australia/')) return 137
  if (zone.startsWith('America/Argentina/')) return 9
  if (zone.startsWith('America/Indiana/') || zone.startsWith('America/Kentucky/')) return 4
  return 4
}

// The country I fight for (saved pick, else the guess).
export function myOutbreakCountry() {
  try {
    const v = Number(localStorage.getItem(OUTBREAK_COUNTRY_KEY))
    if (localStorage.getItem(OUTBREAK_COUNTRY_KEY) !== null && validCountry(v)) return v
  } catch { /* blocked storage */ }
  return guessCountry()
}

export function setMyOutbreakCountry(i) {
  if (!validCountry(i)) return
  try { localStorage.setItem(OUTBREAK_COUNTRY_KEY, String(i)) } catch { /* blocked storage */ }
}

function readJson(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key))
    return v && typeof v === 'object' ? v : {}
  } catch { return {} }
}

function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage full or blocked */ }
}

// { season, by: { "4": n } } - only this season's pile is kept.
export function loadOutbreakPending(season = outbreakSeason()) {
  const raw = readJson(PENDING_KEY)
  if (raw.season !== season || !raw.by || typeof raw.by !== 'object') return { season, by: {} }
  const by = {}
  for (const [k, n] of Object.entries(raw.by)) {
    const v = Math.floor(Number(n) || 0)
    if (validCountry(Number(k)) && v > 0) by[k] = v
  }
  return { season, by }
}

// A finished game's kills go on the pile for my country. -> amount added.
export function addOutbreakKills(endData, { season = outbreakSeason(), country = myOutbreakCountry() } = {}) {
  const n = Math.floor(Number(endData?.kills) || 0)
  if (!(n > 0) || !validCountry(country)) return 0
  const p = loadOutbreakPending(season)
  p.by[country] = (p.by[country] || 0) + n
  writeJson(PENDING_KEY, p)
  return n
}

// Sends the pile (`send(season, countryIndex, n)` = CloudSync.addOutbreakKills).
export async function sendOutbreakPending(send, { force = false, now = Date.now(), season = outbreakSeason() } = {}) {
  const last = Number(readJson(LAST_SEND_KEY).at) || 0
  if (!force && now - last < SEND_GAP_MS) return 0
  const p = loadOutbreakPending(season)
  const keys = Object.keys(p.by)
  if (!keys.length) return 0
  writeJson(LAST_SEND_KEY, { at: now })
  const sentBy = {}
  let sent = 0
  let steps = MAX_STEPS_PER_SEND
  try {
    for (const k of keys) {
      let left = p.by[k]
      while (left > 0 && steps > 0) {
        const n = Math.min(left, OUTBREAK_STEP)
        await send(season, Number(k), n)
        sentBy[k] = (sentBy[k] || 0) + n
        sent += n
        left -= n
        steps--
      }
    }
  } catch { /* offline or refused - the rest stays for next time */ }
  const now2 = loadOutbreakPending(season)
  for (const [k, n] of Object.entries(sentBy)) {
    now2.by[k] = (now2.by[k] || 0) - n
    if (now2.by[k] <= 0) delete now2.by[k]
  }
  writeJson(PENDING_KEY, now2)
  return sent
}

// Counts from the server (untrusted) -> an array of whole numbers.
export function cleanOutbreakCounts(data) {
  const out = new Array(OUTBREAK_COUNTRIES).fill(0)
  if (!data || typeof data !== 'object') return out
  for (const [k, v] of Object.entries(data)) {
    const m = /^c(\d{1,3})$/.exec(k)
    if (!m || !validCountry(Number(m[1]))) continue
    out[Number(m[1])] = Math.max(0, Math.floor(Number(v) || 0))
  }
  return out
}

// This season's counts (plus my unsent pile, so the map moves right after
// I play). `fetch(season)` = CloudSync.fetchOutbreak, or null = cache only.
// -> { season, counts (array) or null, cleared, total }
export async function getOutbreak(fetch, { now = Date.now(), season = outbreakSeason(new Date(now)) } = {}) {
  const cache = readJson(CACHE_KEY)
  let counts = cache.season === season && Array.isArray(cache.counts) ? cache.counts.map((v) => Math.max(0, Math.floor(Number(v) || 0))) : null
  const fresh = counts && now - (Number(cache.at) || 0) < READ_CACHE_MS && now >= (Number(cache.at) || 0)
  if (fetch && !fresh) {
    try {
      counts = cleanOutbreakCounts(await fetch(season))
      writeJson(CACHE_KEY, { season, counts, at: now })
    } catch { /* offline - keep the cached map */ }
  }
  return outbreakView(season, counts)
}

export function outbreakView(season, counts) {
  if (!counts) return { season, counts: null, cleared: 0, total: OUTBREAK_COUNTRIES }
  const mine = loadOutbreakPending(season).by
  const all = counts.slice(0, OUTBREAK_COUNTRIES)
  while (all.length < OUTBREAK_COUNTRIES) all.push(0)
  for (const [k, n] of Object.entries(mine)) all[Number(k)] += n
  const cleared = all.filter((n, i) => n >= outbreakTarget(i)).length
  return { season, counts: all, cleared, total: OUTBREAK_COUNTRIES }
}

// ---- my part and the reward (careerStats.outbreak) ----
// { season, mine: { "4": n }, claimed: [4, ...] } - this season only.

function myState(career, season) {
  const o = career?.outbreak
  if (!o || typeof o !== 'object' || o.season !== season) return { season, mine: {}, claimed: [] }
  return {
    season,
    mine: o.mine && typeof o.mine === 'object' ? o.mine : {},
    claimed: Array.isArray(o.claimed) ? o.claimed.filter((i) => validCountry(i)) : [],
  }
}

export function myOutbreakPart(career, season, i) {
  return Math.max(0, Math.floor(Number(myState(career, season).mine[i]) || 0))
}

// After a finished game. Changes `career`; the caller saves it.
export function noteMyOutbreakPart(career, season, i, n) {
  if (!career || !(n > 0) || !validCountry(i)) return
  const st = myState(career, season)
  st.mine = { ...st.mine, [i]: myOutbreakPart(career, season, i) + Math.floor(n) }
  career.outbreak = st
}

// Countries I helped that are cleared and not claimed yet.
export function outbreakClaimable(career, view) {
  if (!view?.counts) return []
  const st = myState(career, view.season)
  return Object.keys(st.mine).map(Number)
    .filter((i) => validCountry(i) && st.mine[i] > 0 && !st.claimed.includes(i) && view.counts[i] >= outbreakTarget(i))
}

// Claims them all. -> coins to add (0 = nothing). Changes `career`.
export function claimOutbreak(career, view) {
  const list = outbreakClaimable(career, view)
  if (!list.length) return 0
  const st = myState(career, view.season)
  career.outbreak = { ...st, claimed: [...st.claimed, ...list] }
  return list.length * OUTBREAK_COINS
}
