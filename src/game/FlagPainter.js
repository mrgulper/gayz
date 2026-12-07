// Flag Painter (Sixteenth idea list #5, 2026-12-07): on the History Atlas,
// a country is named and marked on the map; pick the flag's shape, then
// paint each part from memory with the flag colours (CountryFacts
// FLAG_COLORS). Check = right or wrong; wrong shows the real flag.
// The first right flag of each country pays FLAG_COINS; FLAG_MASTER_AT
// different ones = the Flag Painter achievement. Kept on this device
// (FLAG_KEY). The screen side lives in HistoryAtlas.js (class flagging).
//
// Only flags made of simple stripes or one shape are here (no badges,
// stars or words). Some are simplified (stripe sizes, Bangladesh's disc).
import { FLAG_COLORS } from './CountryFacts.js'

export const FLAG_KEY = 'gayz-flags-v1'
export const FLAG_COINS = 4
export const FLAG_MASTER_AT = 20
// The colours you can paint with (FLAG_COLORS letters).
export const PAINT = ['r', 'w', 'b', 's', 'g', 'y', 'k', 'o']
// Unpainted parts: two greys, so the parts show apart.
const BLANK = ['#8c8c8c', '#cfcfcf']

// Shapes: parts drawn in a 60 x 40 box. Each part = SVG pieces (same colour).
export const LAYOUTS = {
  h3: [['<rect x="0" y="0" width="60" height="13.4"/>'], ['<rect x="0" y="13.3" width="60" height="13.4"/>'], ['<rect x="0" y="26.6" width="60" height="13.4"/>']],
  v3: [['<rect x="0" y="0" width="20.1" height="40"/>'], ['<rect x="20" y="0" width="20.1" height="40"/>'], ['<rect x="40" y="0" width="20" height="40"/>']],
  h2: [['<rect x="0" y="0" width="60" height="20.1"/>'], ['<rect x="0" y="20" width="60" height="20"/>']],
  nordic: [['<rect x="0" y="0" width="60" height="40"/>'], ['<rect x="17" y="0" width="8" height="40"/>', '<rect x="0" y="16" width="60" height="8"/>']],
  disc: [['<rect x="0" y="0" width="60" height="40"/>'], ['<circle cx="30" cy="20" r="11"/>']],
}
export const LAYOUT_IDS = Object.keys(LAYOUTS)

// Country (EarthCountries name) -> [shape, colours top-to-bottom /
// left-to-right / field then shape].
export const FLAGS = {
  'Germany': ['h3', 'kry'],
  'Russia': ['h3', 'wbr'],
  'Netherlands': ['h3', 'rwb'],
  'Austria': ['h3', 'rwr'],
  'Hungary': ['h3', 'rwg'],
  'Bulgaria': ['h3', 'wgr'],
  'Estonia': ['h3', 'bkw'],
  'Lithuania': ['h3', 'ygr'],
  'Armenia': ['h3', 'rbo'],
  'Gabon': ['h3', 'gyb'],
  'Sierra Leone': ['h3', 'gwb'],
  'Yemen': ['h3', 'rwk'],
  'Colombia': ['h3', 'ybr'],
  'France': ['v3', 'bwr'],
  'Italy': ['v3', 'gwr'],
  'Ireland': ['v3', 'gwo'],
  'Belgium': ['v3', 'kyr'],
  'Romania': ['v3', 'byr'],
  'Mali': ['v3', 'gyr'],
  'Chad': ['v3', 'byr'],
  'Nigeria': ['v3', 'gwg'],
  'Guinea': ['v3', 'ryg'],
  "Côte d'Ivoire": ['v3', 'owg'],
  'Peru': ['v3', 'rwr'],
  'Ukraine': ['h2', 'by'],
  'Poland': ['h2', 'wr'],
  'Indonesia': ['h2', 'rw'],
  'Sweden': ['nordic', 'by'],
  'Denmark': ['nordic', 'rw'],
  'Finland': ['nordic', 'wb'],
  'Japan': ['disc', 'wr'],
  'Bangladesh': ['disc', 'gr'],
}
export const FLAG_COUNTRIES = Object.keys(FLAGS)

// An SVG of a flag. paint: colour letters (missing = blank). parts=true
// makes each part tappable (data-act="fpPart:<n>").
export function flagSvg(layout, paint = '', { parts = false, cls = 'fp-flag' } = {}) {
  const shapes = LAYOUTS[layout] || []
  const body = shapes.map((pieces, n) => {
    const fill = FLAG_COLORS[paint[n]] || BLANK[n % 2]
    const act = parts ? ` data-act="fpPart:${n}"` : ''
    return `<g fill="${fill}"${act}>${pieces.join('')}</g>`
  }).join('')
  return `<svg class="${cls}" viewBox="0 0 60 40" aria-hidden="true">${body}<rect x="0.25" y="0.25" width="59.5" height="39.5" fill="none" stroke="#2a1d16" stroke-width="0.5"/></svg>`
}

// Is this painting the country's flag?
export function flagRight(name, layout, paint) {
  const f = FLAGS[name]
  return !!f && f[0] === layout && f[1] === paint
}

// Next country: one not painted right yet (random), else any; never the
// same twice in a row.
export function nextFlag(done, last) {
  const all = FLAG_COUNTRIES.filter((n) => n !== last)
  const fresh = all.filter((n) => !done.has(n))
  const pool = fresh.length ? fresh : all
  return pool[Math.floor(Math.random() * pool.length)]
}
