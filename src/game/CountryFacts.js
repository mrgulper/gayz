// Country cards + passport facts (World Map learning plan batch 3,
// 2026-12-07, Gaymi: "tap a country for flag colours, capital, language,
// people and a fun fact; each passport stamp unlocks that country's fact").
//
// Every country the World Map knows (EarthCountries.js names) except a few
// lands that aren't simply countries (NO_CARD) has a card: its flag's
// colours, capital, main languages and about how many people live there.
// The fun fact (i18n key cf_<slug>, countries-<lang>.js) stays locked until
// that country has a passport stamp (Passport.js). Reading an unlocked fact
// the first time pays FACT_COINS; reading FACT_FINDER_AT of them unlocks
// the Fact Finder achievement. Read facts are kept on this device
// (READ_KEY, written only when a new one is read).
//
// Cards open by tapping a country on the History Atlas (HistoryAtlas.js)
// or a stamp in the passport book (Passport.js).
//
// People numbers are rounded, about 2024; some capitals and languages are
// simplified on purpose (the card says "about").
import { t } from './i18n.js'

const READ_KEY = 'gayz-country-facts-v1'
export const FACT_COINS = 3
export const FACT_FINDER_AT = 30

// Flag colour letters -> CSS colour (names: i18n cfCol_<letter>).
export const FLAG_COLORS = {
  r: '#d52b1e',
  w: '#ffffff',
  b: '#1f3f99',
  s: '#4aa3df',
  g: '#1b8a3f',
  y: '#f6c700',
  k: '#111111',
  o: '#f08a24',
  m: '#8a1538',
}

// name: [flag colours, capital, languages (cfLang_<code>), people (millions)]
const DATA = {
  'Fiji': ['swrb', 'Suva', 'en fj hi', 0.93],
  'Tanzania': ['gyks', 'Dodoma', 'sw en', 67],
  'Canada': ['rw', 'Ottawa', 'en fr', 40],
  'United States of America': ['rwb', 'Washington, D.C.', 'en', 335],
  'Kazakhstan': ['sy', 'Astana', 'kk ru', 20],
  'Uzbekistan': ['bwgr', 'Tashkent', 'uz', 36],
  'Papua New Guinea': ['kryw', 'Port Moresby', 'tpi en', 10],
  'Indonesia': ['rw', 'Jakarta', 'id', 278],
  'Argentina': ['swy', 'Buenos Aires', 'es', 46],
  'Chile': ['rwb', 'Santiago', 'es', 19.6],
  'Dem. Rep. Congo': ['sry', 'Kinshasa', 'fr', 105],
  'Somalia': ['sw', 'Mogadishu', 'so ar', 18],
  'Kenya': ['krgw', 'Nairobi', 'sw en', 55],
  'Sudan': ['rwkg', 'Khartoum', 'ar en', 48],
  'Chad': ['byr', "N'Djamena", 'fr ar', 18],
  'Haiti': ['brw', 'Port-au-Prince', 'ht fr', 11.7],
  'Dominican Rep.': ['brw', 'Santo Domingo', 'es', 11.3],
  'Russia': ['wbr', 'Moscow', 'ru', 144],
  'Bahamas': ['syk', 'Nassau', 'en', 0.4],
  'Norway': ['rwb', 'Oslo', 'no', 5.5],
  'Greenland': ['wr', 'Nuuk', 'kl da', 0.056],
  'Timor-Leste': ['rkyw', 'Dili', 'tet pt', 1.4],
  'South Africa': ['rbgykw', 'Pretoria', 'zu xh en', 63],
  'Lesotho': ['bwgk', 'Maseru', 'st en', 2.3],
  'Mexico': ['gwr', 'Mexico City', 'es', 129],
  'Uruguay': ['wby', 'Montevideo', 'es', 3.4],
  'Brazil': ['gybw', 'Brasília', 'pt', 216],
  'Bolivia': ['ryg', 'Sucre', 'es qu ay', 12.4],
  'Peru': ['rw', 'Lima', 'es qu', 34],
  'Colombia': ['ybr', 'Bogotá', 'es', 52],
  'Panama': ['rbw', 'Panama City', 'es', 4.4],
  'Costa Rica': ['bwr', 'San José', 'es', 5.2],
  'Nicaragua': ['bw', 'Managua', 'es', 7],
  'Honduras': ['bw', 'Tegucigalpa', 'es', 10.6],
  'El Salvador': ['bw', 'San Salvador', 'es', 6.3],
  'Guatemala': ['sw', 'Guatemala City', 'es', 18],
  'Belize': ['brw', 'Belmopan', 'en', 0.41],
  'Venezuela': ['ybrw', 'Caracas', 'es', 28],
  'Guyana': ['gyrkw', 'Georgetown', 'en', 0.8],
  'Suriname': ['gwry', 'Paramaribo', 'nl', 0.62],
  'France': ['bwr', 'Paris', 'fr', 68],
  'Ecuador': ['ybr', 'Quito', 'es', 18],
  'Puerto Rico': ['rwb', 'San Juan', 'es en', 3.2],
  'Jamaica': ['kgy', 'Kingston', 'en', 2.8],
  'Cuba': ['bwr', 'Havana', 'es', 11],
  'Zimbabwe': ['gyrkw', 'Harare', 'en sn', 16],
  'Botswana': ['swk', 'Gaborone', 'en tn', 2.6],
  'Namibia': ['brgwy', 'Windhoek', 'en', 2.6],
  'Senegal': ['gyr', 'Dakar', 'fr', 18],
  'Mali': ['gyr', 'Bamako', 'bm fr', 23],
  'Mauritania': ['gyr', 'Nouakchott', 'ar', 4.9],
  'Benin': ['gyr', 'Porto-Novo', 'fr', 13.7],
  'Niger': ['owg', 'Niamey', 'ha fr', 27],
  'Nigeria': ['gw', 'Abuja', 'en ha yo', 225],
  'Cameroon': ['gry', 'Yaoundé', 'fr en', 28],
  'Togo': ['gyrw', 'Lomé', 'fr', 9],
  'Ghana': ['rygk', 'Accra', 'en', 34],
  "Côte d'Ivoire": ['owg', 'Yamoussoukro', 'fr', 29],
  'Guinea': ['ryg', 'Conakry', 'fr', 14],
  'Guinea-Bissau': ['rygk', 'Bissau', 'pt', 2.1],
  'Liberia': ['rwb', 'Monrovia', 'en', 5.4],
  'Sierra Leone': ['gwb', 'Freetown', 'en', 8.6],
  'Burkina Faso': ['rgy', 'Ouagadougou', 'fr', 23],
  'Central African Rep.': ['bwgyr', 'Bangui', 'fr sg', 5.7],
  'Congo': ['gyr', 'Brazzaville', 'fr', 6],
  'Gabon': ['gyb', 'Libreville', 'fr', 2.4],
  'Eq. Guinea': ['gwrb', 'Malabo', 'es fr', 1.7],
  'Zambia': ['grko', 'Lusaka', 'en', 20],
  'Malawi': ['krg', 'Lilongwe', 'en ny', 21],
  'Mozambique': ['gkywr', 'Maputo', 'pt', 33],
  'eSwatini': ['byrkw', 'Mbabane', 'ss en', 1.2],
  'Angola': ['rky', 'Luanda', 'pt', 36],
  'Burundi': ['rgw', 'Gitega', 'rn fr', 13],
  'Israel': ['wb', 'Jerusalem', 'he ar', 9.8],
  'Lebanon': ['rwg', 'Beirut', 'ar', 5.4],
  'Madagascar': ['wrg', 'Antananarivo', 'mg fr', 30],
  'Palestine': ['kwgr', 'Ramallah', 'ar', 5.5],
  'Gambia': ['rbgw', 'Banjul', 'en', 2.7],
  'Tunisia': ['rw', 'Tunis', 'ar', 12],
  'Algeria': ['gwr', 'Algiers', 'ar ber', 46],
  'Jordan': ['kwgr', 'Amman', 'ar', 11],
  'United Arab Emirates': ['gwkr', 'Abu Dhabi', 'ar', 10],
  'Qatar': ['mw', 'Doha', 'ar', 2.7],
  'Kuwait': ['gwrk', 'Kuwait City', 'ar', 4.3],
  'Iraq': ['rwkg', 'Baghdad', 'ar ku', 45],
  'Oman': ['rwg', 'Muscat', 'ar', 4.6],
  'Vanuatu': ['rgky', 'Port Vila', 'bi en fr', 0.33],
  'Cambodia': ['brw', 'Phnom Penh', 'km', 17],
  'Thailand': ['rwb', 'Bangkok', 'th', 72],
  'Laos': ['rbw', 'Vientiane', 'lo', 7.6],
  'Myanmar': ['ygrw', 'Naypyidaw', 'my', 54],
  'Vietnam': ['ry', 'Hanoi', 'vi', 100],
  'North Korea': ['brw', 'Pyongyang', 'ko', 26],
  'South Korea': ['wrbk', 'Seoul', 'ko', 51],
  'Mongolia': ['rby', 'Ulaanbaatar', 'mn', 3.4],
  'India': ['owgb', 'New Delhi', 'hi en', 1430],
  'Bangladesh': ['gr', 'Dhaka', 'bn', 173],
  'Bhutan': ['yow', 'Thimphu', 'dz', 0.78],
  'Nepal': ['rbw', 'Kathmandu', 'ne', 30],
  'Pakistan': ['gw', 'Islamabad', 'ur en', 240],
  'Afghanistan': ['krg', 'Kabul', 'ps fa', 42],
  'Tajikistan': ['rwgy', 'Dushanbe', 'tg', 10],
  'Kyrgyzstan': ['ry', 'Bishkek', 'ky ru', 7],
  'Turkmenistan': ['gwr', 'Ashgabat', 'tk', 7],
  'Iran': ['gwr', 'Tehran', 'fa', 89],
  'Syria': ['gwkr', 'Damascus', 'ar', 23],
  'Armenia': ['rbo', 'Yerevan', 'hy', 3],
  'Sweden': ['by', 'Stockholm', 'sv', 10.5],
  'Belarus': ['rgw', 'Minsk', 'be ru', 9.2],
  'Ukraine': ['by', 'Kyiv', 'uk', 37],
  'Poland': ['wr', 'Warsaw', 'pl', 37],
  'Austria': ['rw', 'Vienna', 'de', 9.1],
  'Hungary': ['rwg', 'Budapest', 'hu', 9.6],
  'Moldova': ['byr', 'Chișinău', 'ro', 2.5],
  'Romania': ['byr', 'Bucharest', 'ro', 19],
  'Lithuania': ['ygr', 'Vilnius', 'lt', 2.9],
  'Latvia': ['mw', 'Riga', 'lv', 1.9],
  'Estonia': ['bkw', 'Tallinn', 'et', 1.4],
  'Germany': ['kry', 'Berlin', 'de', 84],
  'Bulgaria': ['wgr', 'Sofia', 'bg', 6.4],
  'Greece': ['bw', 'Athens', 'el', 10.4],
  'Turkey': ['rw', 'Ankara', 'tr', 85],
  'Albania': ['rk', 'Tirana', 'sq', 2.8],
  'Croatia': ['rwb', 'Zagreb', 'hr', 3.9],
  'Switzerland': ['rw', 'Bern', 'de fr it', 8.9],
  'Luxembourg': ['rws', 'Luxembourg', 'lb fr de', 0.67],
  'Belgium': ['kyr', 'Brussels', 'nl fr de', 11.8],
  'Netherlands': ['rwb', 'Amsterdam', 'nl', 18],
  'Portugal': ['gry', 'Lisbon', 'pt', 10.5],
  'Spain': ['ry', 'Madrid', 'es', 48],
  'Ireland': ['gwo', 'Dublin', 'ga en', 5.3],
  'New Caledonia': ['brgykw', 'Nouméa', 'fr', 0.27],
  'Solomon Is.': ['bgyw', 'Honiara', 'en', 0.75],
  'New Zealand': ['brw', 'Wellington', 'en mi', 5.2],
  'Australia': ['brw', 'Canberra', 'en', 27],
  'Sri Lanka': ['myog', 'Sri Jayawardenepura Kotte', 'si ta', 22],
  'China': ['ry', 'Beijing', 'zh', 1410],
  'Taiwan': ['rbw', 'Taipei', 'zh', 23.4],
  'Italy': ['gwr', 'Rome', 'it', 59],
  'Denmark': ['rw', 'Copenhagen', 'da', 5.9],
  'United Kingdom': ['brw', 'London', 'en', 68],
  'Iceland': ['bwr', 'Reykjavík', 'is', 0.39],
  'Azerbaijan': ['srgw', 'Baku', 'az', 10],
  'Georgia': ['wr', 'Tbilisi', 'ka', 3.7],
  'Philippines': ['brwy', 'Manila', 'tl en', 115],
  'Malaysia': ['rwby', 'Kuala Lumpur', 'ms', 34],
  'Brunei': ['ywkr', 'Bandar Seri Begawan', 'ms', 0.45],
  'Slovenia': ['wbr', 'Ljubljana', 'sl', 2.1],
  'Finland': ['wb', 'Helsinki', 'fi sv', 5.6],
  'Slovakia': ['wbr', 'Bratislava', 'sk', 5.4],
  'Czechia': ['wrb', 'Prague', 'cs', 10.9],
  'Eritrea': ['grby', 'Asmara', 'ti ar en', 3.7],
  'Japan': ['wr', 'Tokyo', 'ja', 124],
  'Paraguay': ['rwb', 'Asunción', 'es gn', 6.9],
  'Yemen': ['rwk', "Sana'a", 'ar', 34],
  'Saudi Arabia': ['gw', 'Riyadh', 'ar', 33],
  'Cyprus': ['wog', 'Nicosia', 'el tr', 1.3],
  'Morocco': ['rg', 'Rabat', 'ar ber', 37],
  'Egypt': ['rwky', 'Cairo', 'ar', 112],
  'Libya': ['rkgw', 'Tripoli', 'ar', 7],
  'Ethiopia': ['gyrb', 'Addis Ababa', 'am', 126],
  'Djibouti': ['sgwr', 'Djibouti', 'fr ar', 1.1],
  'Uganda': ['kyrw', 'Kampala', 'en sw', 48],
  'Rwanda': ['syg', 'Kigali', 'rw en fr', 14],
  'Bosnia and Herz.': ['byw', 'Sarajevo', 'bs hr sr', 3.2],
  'Macedonia': ['ry', 'Skopje', 'mk sq', 1.8],
  'Serbia': ['rbw', 'Belgrade', 'sr', 6.6],
  'Montenegro': ['ry', 'Podgorica', 'cnr', 0.62],
  'Kosovo': ['byw', 'Pristina', 'sq sr', 1.6],
  'Trinidad and Tobago': ['rkw', 'Port of Spain', 'en', 1.5],
  'S. Sudan': ['krgwby', 'Juba', 'en', 11],
}

// Lands on the map with no card (not simply countries, or no people).
export const NO_CARD = new Set(['W. Sahara', 'Somaliland', 'N. Cyprus', 'Falkland Is.', 'Fr. S. Antarctic Lands', 'Antarctica'])

// "Dem. Rep. Congo" -> "dem_rep_congo" (the fact's i18n key ends with it).
export function countrySlug(name) {
  return String(name).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
}

export function hasCard(name) {
  return Object.prototype.hasOwnProperty.call(DATA, name)
}

export const CARD_COUNTRIES = Object.keys(DATA)

export function countryInfo(name) {
  const d = hasCard(name) && DATA[name]
  if (!d) return null
  return { name, flag: [...d[0]], capital: d[1], langs: d[2].split(' '), people: d[3], factKey: `cf_${countrySlug(name)}` }
}

// "about 67 million" in the player's language (zh counts in 万/亿).
export function peopleText(millions) {
  let n
  try {
    n = new Intl.NumberFormat(t('cfNumLocale'), { notation: 'compact', maximumFractionDigits: millions >= 1 && millions < 10 ? 1 : 0 }).format(millions * 1e6)
  } catch {
    n = `${Math.round(millions * 10) / 10}M`
  }
  return t('cfPeopleAbout', { n })
}

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

class CountryFactBook {
  constructor() {
    this._read = null
  }

  get readSet() {
    if (!this._read) {
      this._read = new Set()
      try {
        const raw = JSON.parse(localStorage.getItem(READ_KEY) || '[]')
        if (Array.isArray(raw)) for (const n of raw) if (typeof n === 'string' && hasCard(n)) this._read.add(n)
      } catch {
        // Unreadable: start fresh (only the "read" ticks are lost).
      }
    }
    return this._read
  }

  // Marks `name`'s fact read (it must be unlocked). Returns true the first
  // time: pays coins (survival, when a game runs) and checks Fact Finder.
  markRead(name, survival, game) {
    if (!hasCard(name) || this.readSet.has(name)) return false
    this.readSet.add(name)
    try {
      localStorage.setItem(READ_KEY, JSON.stringify([...this.readSet]))
    } catch {
      // Storage full or blocked: it still counts for now.
    }
    if (survival?.active) {
      survival._earn?.(FACT_COINS)
      survival._renderHud?.()
    }
    if (this.readSet.size >= FACT_FINDER_AT) game?.achievements?.unlock('fact_finder')
    return true
  }

  // The card's inside (HTML). `unlocked`: the country has a passport
  // stamp. `fresh`: this look just read the fact for the first time.
  cardHtml(name, { unlocked = false, fresh = false, paid = false } = {}) {
    const c = countryInfo(name)
    if (!c) return ''
    const stripes = c.flag.map((k) => `<i style="background:${FLAG_COLORS[k]}"></i>`).join('')
    const colours = c.flag.map((k) => t(`cfCol_${k}`)).join(', ')
    const langs = c.langs.map((l) => t(`cfLang_${l}`)).join(', ')
    const fact = unlocked
      ? `<p class="cf-fact"><b>${esc(t('cfFunFact'))}</b> ${esc(t(c.factKey))}</p>${fresh && paid ? `<p class="cf-coins">${esc(t('cfNewFact', { n: FACT_COINS }))}</p>` : ''}`
      : `<p class="cf-fact cf-locked">${esc(t('cfLocked'))}</p>`
    return `<div class="cf-flag" aria-hidden="true">${stripes}</div><strong class="cf-name">${esc(name)}</strong><dl class="cf-rows"><dt>${esc(t('cfCapital'))}</dt><dd>${esc(c.capital)}</dd><dt>${esc(t('cfLanguages'))}</dt><dd>${esc(langs)}</dd><dt>${esc(t('cfPeople'))}</dt><dd>${esc(peopleText(c.people))}</dd><dt>${esc(t('cfFlagColours'))}</dt><dd>${esc(colours)}</dd></dl>${fact}`
  }
}

export const countryFacts = new CountryFactBook()
