// Souvenir Shelf (2026-12-07, the seventeenth idea list #3: "World Map
// mode: each new country gives one little blocky souvenir; a shelf at camp
// shows them; tap one for where it's from"). "Just do them in order", so
// every choice is mine.
//
// - Every passport stamp (Passport.js) IS a souvenir: nothing new is saved.
//   Countries stamped before this existed are already on the shelf.
// - A souvenir is one of KINDS little blocky things (a tower, a pyramid, a
//   fan...), painted in that country's flag colours (CountryFacts.js). Some
//   famous ones are picked by hand (PICKS); the rest by the name's hash, so
//   a country always gets the same one.
// - Each kind is a side view made of boxes on a 10 x 10 grid: [x0, y0, x1,
//   y1, colour]. The same boxes make the 2D picture (souvenirSvg) and the
//   3D one on the camp shelf (CampSouvenirs.js, given some depth).
//   Colour 0-2 = the flag's 1st-3rd colour; 3 = wood, 4 = glass.
import { countryInfo, FLAG_COLORS } from './CountryFacts.js'

const WOOD = '#9a6a3c'
const GLASS = '#cfe8f5'

export const KINDS = {
  tower: [[2, 0, 8, 2, 0], [3, 2, 7, 5, 1], [4, 5, 6, 8, 0], [4.6, 8, 5.4, 10, 2]],
  pyramid: [[1, 0, 9, 2, 0], [2, 2, 8, 4, 1], [3, 4, 7, 6, 0], [4, 6, 6, 8, 1]],
  mug: [[2, 0, 7, 7, 0], [2, 3, 7, 4.5, 1], [7, 2, 9, 3, 0], [8, 3, 9, 5, 0], [7, 5, 9, 6, 0]],
  drum: [[1.5, 0, 8.5, 1, 1], [2, 1, 8, 7, 0], [2, 3.5, 8, 4.5, 2], [1.5, 7, 8.5, 8, 1]],
  hat: [[0, 0, 10, 1, 0], [3, 1, 7, 5, 1], [3, 1.5, 7, 2.5, 2]],
  boat: [[1, 0, 9, 1.5, 0], [0, 1.5, 10, 3, 1], [4.6, 3, 5.4, 9, 3], [5.4, 4, 8.5, 8, 2]],
  vase: [[3.5, 0, 6.5, 1, 0], [2, 1, 8, 6, 1], [2, 3, 8, 4, 0], [4, 6, 6, 8, 1], [3, 8, 7, 9, 0]],
  fan: [[4.5, 0, 5.5, 3, 3], [1, 3, 9, 8, 0], [2, 8, 8, 9, 0], [2, 4.5, 8, 6, 1]],
  globe: [[2, 0, 8, 2, 3], [2.5, 3, 7.5, 6, 4], [3, 2, 7, 7, 4], [4, 3, 6, 5, 0], [4.5, 5, 5.5, 6, 1]],
  teapot: [[2.5, 0, 6.5, 1, 1], [2, 1, 7, 6, 0], [2, 3, 7, 4, 1], [3.5, 6, 5.5, 7, 1], [4, 7, 5, 8, 0], [7, 3, 8, 4, 0], [8, 4, 9, 5.5, 0], [0.5, 2, 2, 3, 0], [0.5, 3, 1.3, 5, 0], [0.5, 5, 2, 5.8, 0]],
  totem: [[3, 0, 7, 3, 0], [3, 3, 7, 6, 1], [3, 6, 7, 9, 2], [1, 7, 9, 8, 0], [4, 7, 6, 7.6, 3]],
  doll: [[3, 0, 7, 5, 0], [3, 2, 7, 3, 1], [3.5, 5, 6.5, 8, 0], [4, 5.5, 6, 7.5, 1]],
}
export const KIND_IDS = Object.keys(KINDS)

// Hand-picked for famous ones (names = the game's country names).
export const PICKS = {
  France: 'tower',
  'United States of America': 'tower',
  Egypt: 'pyramid',
  Mexico: 'hat',
  Peru: 'hat',
  Japan: 'fan',
  Spain: 'fan',
  China: 'vase',
  Greece: 'vase',
  'United Kingdom': 'teapot',
  India: 'teapot',
  Morocco: 'teapot',
  Russia: 'doll',
  Brazil: 'drum',
  Kenya: 'drum',
  Norway: 'boat',
  Netherlands: 'boat',
  Canada: 'totem',
  'New Zealand': 'totem',
  Switzerland: 'globe',
  Germany: 'mug',
  Ireland: 'mug',
}

function hash(name) {
  let h = 0
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h
}

// A country's souvenir -> { kind, colors: [3 css colours] }.
export function souvenirOf(name) {
  const kind = PICKS[name] || KIND_IDS[hash(name) % KIND_IDS.length]
  const flag = countryInfo(name)?.flag || []
  let cols = flag.map((c) => FLAG_COLORS[c]).filter(Boolean)
  // No flag colours known: a colour from the name.
  if (!cols.length) cols = [`hsl(${hash(name) % 360}, 55%, 45%)`, '#ffffff']
  // White first looks like nothing on a white book: put it later.
  if (cols.length > 1 && cols[0] === '#ffffff') cols = [...cols.slice(1), cols[0]]
  const colors = [0, 1, 2].map((i) => cols[i % cols.length])
  return { kind, colors }
}

export function colorOf(sv, c) {
  return c === 3 ? WOOD : c === 4 ? GLASS : sv.colors[c]
}

// The 2D picture (an <svg> string). Names are the game's own, colours are
// from the game's tables: nothing here comes from storage.
export function souvenirSvg(name, cls = 'sv-pic') {
  const sv = souvenirOf(name)
  const boxes = KINDS[sv.kind].map(([x0, y0, x1, y1, c]) => `<rect x="${x0}" y="${10 - y1}" width="${x1 - x0}" height="${y1 - y0}" fill="${colorOf(sv, c)}" stroke="#2a1d16" stroke-width="0.25"/>`).join('')
  return `<svg class="${cls}" viewBox="-0.5 -0.5 11 11" aria-hidden="true">${boxes}</svg>`
}
