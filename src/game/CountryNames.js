// A country's name in the language on now (2026-12-28). The browser knows
// every country's name in every language, so only the codes are kept here,
// in the order of EARTH_COUNTRIES. English keeps the map's own names.
import { EARTH_COUNTRIES } from './EarthCountries.js'
import { dateLang } from './i18n.js'

const CODES = (
  'FJ TZ EH CA US KZ UZ PG ID AR CL CD SO KE SD TD HT DO RU BS FK NO GL TF TL ZA LS MX UY BR '
  + 'BO PE CO PA CR NI HN SV GT BZ VE GY SR FR EC PR JM CU ZW BW NA SN ML MR BJ NE NG CM TG GH '
  + 'CI GN GW LR SL BF CF CG GA GQ ZM MW MZ SZ AO BI IL LB MG PS GM TN DZ JO AE QA KW IQ OM VU '
  + 'KH TH LA MM VN KP KR MN IN BD BT NP PK AF TJ KG TM IR SY AM SE BY UA PL AT HU MD RO LT LV '
  + 'EE DE BG GR TR AL HR CH LU BE NL PT ES IE NC SB NZ AU LK CN TW IT DK GB IS AZ GE PH MY BN '
  + 'SI FI SK CZ ER JP PY YE SA AQ - CY MA EG LY ET DJ - UG RW BA MK RS ME XK TT SS'
).split(' ')
// Two the browser has no code for.
const REST = {
  'N. Cyprus': { es: 'Chipre del Norte', hi: 'उत्तरी साइप्रस', zh: '北塞浦路斯' },
  Somaliland: { es: 'Somalilandia', hi: 'सोमालीलैंड', zh: '索马里兰' },
}

let names = null
let namesLang = ''

// english: a name from EARTH_COUNTRIES. Anything else comes back as it is.
export function countryIn(english) {
  const lang = dateLang()
  if (!lang) return english
  if (REST[english]) return REST[english][lang] || english
  const code = CODES[EARTH_COUNTRIES.indexOf(english)]
  if (!code) return english
  try {
    if (namesLang !== lang) {
      names = new Intl.DisplayNames([lang], { type: 'region' })
      namesLang = lang
    }
    return names.of(code) || english
  } catch {
    return english // an old browser
  }
}
