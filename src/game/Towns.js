// Real cities as block towns (2026-10-18, Gaymi picked "real cities as
// towns": "make more human buildings, but those buildings must fit if they
// actually exist irl ... human-built things should use bricks, also make
// more buildings like skyscrapers"). Spawning from the map near one of
// CITIES builds a small town in that city's style around you - streets in a
// grid, a plaza in the middle (with the city's landmark from Landmarks.js
// when it has one), and buildings that fit the place:
//
//   modern    glass and steel skylines (New York, Dubai, Shanghai...)
//   ...and, since 2026-12-11 (Real World plan batch 2), one look per part
//   of the world picked from the country (REGION_COUNTRIES): american,
//   european, nordic, mediterranean, eastern, chinese, asian, seasian,
//   southasian, african, desert, latin - see STYLE for each.
//
// Like the landmarks, full cubes only, and it's this game's land only.

// tall: the floors of its tallest towers (real skylines, capped at 60 - a
// storey is 4 blocks), 2026-12-11. Cities without it get TALL_DEFAULT.
// r: the town's half size in blocks (Real World plan batch 3, 2026-12-11:
// "real big cities ... big") - the biggest cities 176, small ones 96
// (TOWN_R). On the World Map every one of them stands at its real spot
// (OpenWorld._planRealCities), joined by highways (Highways.js).
export const CITIES = [
  { name: 'New York', lat: 40.7, lon: -74, style: 'modern', landmark: 'liberty', tall: 60, r: 176 },
  { name: 'Chicago', lat: 41.9, lon: -87.6, style: 'american', tall: 55, r: 144 },
  { name: 'Los Angeles', lat: 34.05, lon: -118.2, style: 'american', tall: 40, r: 176 },
  { name: 'Toronto', lat: 43.65, lon: -79.4, style: 'american', landmark: 'cntower', tall: 50, r: 144 },
  { name: 'Mexico City', lat: 19.4, lon: -99.1, style: 'latin', tall: 35, r: 176 },
  { name: 'Mérida', lat: 20.97, lon: -89.6, style: 'latin', landmark: 'chichen', tall: 0, r: 96 },
  { name: 'Rio de Janeiro', lat: -22.9, lon: -43.2, style: 'latin', landmark: 'christ', tall: 30, r: 144 },
  { name: 'São Paulo', lat: -23.55, lon: -46.6, style: 'modern', tall: 35, r: 176 },
  { name: 'Buenos Aires', lat: -34.6, lon: -58.4, style: 'latin', tall: 30, r: 160 },
  { name: 'Lima', lat: -12.05, lon: -77, style: 'latin', tall: 25, r: 144 },
  { name: 'London', lat: 51.5, lon: -0.1, style: 'european', landmark: 'bigben', tall: 35, r: 176 },
  { name: 'Paris', lat: 48.85, lon: 2.35, style: 'european', landmark: 'eiffel', tall: 0, r: 160 },
  { name: 'Amsterdam', lat: 52.37, lon: 4.9, style: 'european', landmark: 'windmill', tall: 0, r: 112 },
  { name: 'Berlin', lat: 52.52, lon: 13.4, style: 'european', landmark: 'brandenburg', tall: 20, r: 144 },
  { name: 'Rome', lat: 41.9, lon: 12.5, style: 'mediterranean', landmark: 'colosseum', tall: 0, r: 128 },
  { name: 'Madrid', lat: 40.4, lon: -3.7, style: 'mediterranean', tall: 25, r: 144 },
  { name: 'Athens', lat: 37.98, lon: 23.73, style: 'mediterranean', landmark: 'parthenon', tall: 0, r: 112 },
  { name: 'Moscow', lat: 55.75, lon: 37.6, style: 'eastern', landmark: 'stbasil', tall: 50, r: 176 },
  { name: 'Istanbul', lat: 41, lon: 29, style: 'desert', tall: 30, r: 160 },
  { name: 'Cairo', lat: 30.05, lon: 31.25, style: 'desert', landmark: 'giza', tall: 20, r: 176 },
  { name: 'Marrakesh', lat: 31.6, lon: -8, style: 'desert', tall: 0, r: 96 },
  { name: 'Lagos', lat: 6.5, lon: 3.4, style: 'african', tall: 25, r: 160 },
  { name: 'Johannesburg', lat: -26.2, lon: 28, style: 'african', tall: 35, r: 144 },
  { name: 'Riyadh', lat: 24.7, lon: 46.7, style: 'desert', tall: 45, r: 144 },
  { name: 'Dubai', lat: 25.2, lon: 55.3, style: 'modern', landmark: 'burj', tall: 60, r: 144 },
  { name: 'Mumbai', lat: 19.07, lon: 72.9, style: 'southasian', tall: 45, r: 176 },
  { name: 'Agra', lat: 27.2, lon: 78, style: 'southasian', landmark: 'tajmahal', tall: 0, r: 96 },
  { name: 'Beijing', lat: 39.9, lon: 116.4, style: 'chinese', landmark: 'greatwall', tall: 35, r: 176 },
  { name: 'Shanghai', lat: 31.2, lon: 121.5, style: 'modern', tall: 60, r: 176 },
  { name: 'Hong Kong', lat: 22.3, lon: 114.2, style: 'modern', tall: 60, r: 144 },
  { name: 'Seoul', lat: 37.55, lon: 127, style: 'asian', tall: 45, r: 160 },
  { name: 'Tokyo', lat: 35.7, lon: 139.7, style: 'asian', landmark: 'pagoda', tall: 45, r: 176 },
  { name: 'Bangkok', lat: 13.75, lon: 100.5, style: 'seasian', tall: 45, r: 160 },
  { name: 'Singapore', lat: 1.3, lon: 103.8, style: 'modern', tall: 50, r: 128 },
  { name: 'Jakarta', lat: -6.2, lon: 106.8, style: 'seasian', tall: 45, r: 176 },
  { name: 'Sydney', lat: -33.87, lon: 151.2, style: 'american', landmark: 'opera', tall: 45, r: 144 },
  // More real big cities (2026-12-11, Real World plan batch 3).
  { name: 'Washington', lat: 38.9, lon: -77.04, style: 'american', tall: 12, r: 128 },
  { name: 'Miami', lat: 25.77, lon: -80.2, style: 'american', tall: 50, r: 128 },
  { name: 'Houston', lat: 29.76, lon: -95.37, style: 'american', tall: 50, r: 144 },
  { name: 'San Francisco', lat: 37.77, lon: -122.42, style: 'american', tall: 45, r: 128 },
  { name: 'Seattle', lat: 47.6, lon: -122.33, style: 'american', tall: 40, r: 112 },
  { name: 'Vancouver', lat: 49.28, lon: -123.12, style: 'american', tall: 35, r: 112 },
  { name: 'Montreal', lat: 45.5, lon: -73.57, style: 'american', tall: 35, r: 128 },
  { name: 'Guadalajara', lat: 20.67, lon: -103.35, style: 'latin', tall: 20, r: 128 },
  { name: 'Havana', lat: 23.13, lon: -82.38, style: 'latin', tall: 10, r: 112 },
  { name: 'Bogotá', lat: 4.71, lon: -74.07, style: 'latin', tall: 40, r: 160 },
  { name: 'Caracas', lat: 10.48, lon: -66.9, style: 'latin', tall: 35, r: 128 },
  { name: 'Santiago', lat: -33.45, lon: -70.67, style: 'latin', tall: 50, r: 144 },
  { name: 'Barcelona', lat: 41.39, lon: 2.17, style: 'mediterranean', tall: 25, r: 144 },
  { name: 'Milan', lat: 45.46, lon: 9.19, style: 'mediterranean', tall: 40, r: 128 },
  { name: 'Vienna', lat: 48.21, lon: 16.37, style: 'european', tall: 25, r: 128 },
  { name: 'Warsaw', lat: 52.23, lon: 21.01, style: 'eastern', tall: 45, r: 128 },
  { name: 'Kyiv', lat: 50.45, lon: 30.52, style: 'eastern', tall: 25, r: 144 },
  { name: 'Saint Petersburg', lat: 59.94, lon: 30.31, style: 'eastern', tall: 20, r: 144 },
  { name: 'Stockholm', lat: 59.33, lon: 18.07, style: 'nordic', tall: 10, r: 112 },
  { name: 'Casablanca', lat: 33.57, lon: -7.59, style: 'desert', tall: 25, r: 128 },
  { name: 'Algiers', lat: 36.75, lon: 3.06, style: 'desert', tall: 15, r: 128 },
  { name: 'Khartoum', lat: 15.5, lon: 32.56, style: 'desert', tall: 12, r: 144 },
  { name: 'Addis Ababa', lat: 9.03, lon: 38.74, style: 'african', tall: 20, r: 128 },
  { name: 'Nairobi', lat: -1.29, lon: 36.82, style: 'african', tall: 25, r: 144 },
  { name: 'Kinshasa', lat: -4.32, lon: 15.31, style: 'african', tall: 15, r: 160 },
  { name: 'Luanda', lat: -8.84, lon: 13.23, style: 'african', tall: 25, r: 128 },
  { name: 'Dar es Salaam', lat: -6.79, lon: 39.21, style: 'african', tall: 20, r: 128 },
  { name: 'Tehran', lat: 35.69, lon: 51.39, style: 'desert', tall: 25, r: 160 },
  { name: 'Baghdad', lat: 33.31, lon: 44.37, style: 'desert', tall: 15, r: 144 },
  { name: 'Karachi', lat: 24.86, lon: 67.01, style: 'southasian', tall: 30, r: 176 },
  { name: 'Lahore', lat: 31.55, lon: 74.34, style: 'southasian', tall: 15, r: 144 },
  { name: 'Delhi', lat: 28.61, lon: 77.21, style: 'southasian', tall: 25, r: 176 },
  { name: 'Kolkata', lat: 22.57, lon: 88.36, style: 'southasian', tall: 35, r: 160 },
  { name: 'Bengaluru', lat: 12.97, lon: 77.59, style: 'southasian', tall: 30, r: 144 },
  { name: 'Chennai', lat: 13.08, lon: 80.27, style: 'southasian', tall: 25, r: 144 },
  { name: 'Dhaka', lat: 23.81, lon: 90.41, style: 'southasian', tall: 30, r: 176 },
  { name: 'Ho Chi Minh City', lat: 10.82, lon: 106.63, style: 'seasian', tall: 50, r: 160 },
  { name: 'Hanoi', lat: 21.03, lon: 105.85, style: 'seasian', tall: 50, r: 144 },
  { name: 'Kuala Lumpur', lat: 3.14, lon: 101.69, style: 'seasian', tall: 60, r: 144 },
  { name: 'Manila', lat: 14.6, lon: 120.98, style: 'seasian', tall: 45, r: 176 },
  { name: 'Guangzhou', lat: 23.13, lon: 113.26, style: 'chinese', tall: 60, r: 176 },
  { name: 'Chongqing', lat: 29.56, lon: 106.55, style: 'chinese', tall: 60, r: 160 },
  { name: 'Wuhan', lat: 30.59, lon: 114.31, style: 'chinese', tall: 60, r: 160 },
  { name: "Xi'an", lat: 34.34, lon: 108.94, style: 'chinese', tall: 35, r: 144 },
  { name: 'Osaka', lat: 34.69, lon: 135.5, style: 'asian', tall: 45, r: 160 },
  { name: 'Melbourne', lat: -37.81, lon: 144.96, style: 'american', tall: 60, r: 144 },
  { name: 'Brisbane', lat: -27.47, lon: 153.03, style: 'american', tall: 50, r: 128 },
  { name: 'Perth', lat: -31.95, lon: 115.86, style: 'american', tall: 40, r: 112 },
  { name: 'Auckland', lat: -36.85, lon: 174.76, style: 'american', tall: 40, r: 112 },
]
// Towers for a city not in CITIES (any spawn-map city), by its look.
const TALL_DEFAULT = { modern: 25, asian: 18, chinese: 22, seasian: 18, southasian: 15, latin: 15, eastern: 16, american: 15, desert: 12 }
// The floors of a city's tallest towers (0 = no towers), from its name
// and town style.
export function townTall(name, style) {
  const [kind, low] = String(style || '').split('-')
  if (low) return 0
  const c = CITIES.find((q) => q.name === name)
  return c && c.tall !== undefined ? c.tall : TALL_DEFAULT[kind] || 0
}

// A city's town half size (blocks): CITIES r, else TOWN_R.
export function townRadius(name) {
  return CITIES.find((q) => q.name === name)?.r || TOWN_R
}

// A city near a map point (within NEAR_DEG degrees), or null.
const NEAR_DEG = 4
// A town look for any real city (the spawn map's cities from
// EarthProvinces, 2026-10-18): by its land and part of the world.
// Buildings by region (2026-12-11, Real World plan batch 2: "buildings by
// region (roof/wall styles per area)"): each country's towns and villages
// look like that part of the world. Countries not listed fall back to the
// old map-area guess below.
const REGION_COUNTRIES = {
  nordic: ['Norway', 'Sweden', 'Finland', 'Denmark', 'Iceland', 'Estonia', 'Latvia', 'Greenland'],
  european: ['United Kingdom', 'Ireland', 'France', 'Germany', 'Netherlands', 'Belgium', 'Luxembourg', 'Switzerland', 'Austria', 'Czechia', 'Slovenia', 'Slovakia', 'Hungary'],
  mediterranean: ['Spain', 'Portugal', 'Italy', 'Greece', 'Croatia', 'Cyprus', 'N. Cyprus', 'Albania', 'Montenegro', 'Bosnia and Herz.', 'Macedonia', 'Kosovo'],
  eastern: ['Russia', 'Ukraine', 'Belarus', 'Poland', 'Lithuania', 'Moldova', 'Romania', 'Bulgaria', 'Serbia', 'Kazakhstan', 'Georgia', 'Armenia', 'Azerbaijan', 'Uzbekistan', 'Kyrgyzstan', 'Tajikistan', 'Mongolia'],
  american: ['United States of America', 'Canada', 'Australia', 'New Zealand', 'Falkland Is.'],
  chinese: ['China', 'Taiwan'],
  asian: ['Japan', 'South Korea', 'North Korea'],
  seasian: ['Thailand', 'Vietnam', 'Cambodia', 'Laos', 'Myanmar', 'Malaysia', 'Indonesia', 'Philippines', 'Brunei', 'Timor-Leste', 'Papua New Guinea', 'Solomon Is.', 'Vanuatu', 'Fiji', 'New Caledonia'],
  southasian: ['India', 'Pakistan', 'Bangladesh', 'Nepal', 'Sri Lanka', 'Bhutan'],
  desert: ['Egypt', 'Libya', 'Algeria', 'Tunisia', 'Morocco', 'W. Sahara', 'Saudi Arabia', 'Yemen', 'Oman', 'United Arab Emirates', 'Qatar', 'Kuwait', 'Iraq', 'Iran', 'Syria', 'Jordan', 'Israel', 'Palestine', 'Lebanon', 'Turkey', 'Afghanistan', 'Turkmenistan', 'Djibouti', 'Somalia', 'Somaliland', 'Eritrea'],
  african: ['Mauritania', 'Mali', 'Niger', 'Chad', 'Sudan', 'S. Sudan', 'Senegal', 'Gambia', 'Guinea', 'Guinea-Bissau', 'Sierra Leone', 'Liberia', "Côte d'Ivoire", 'Burkina Faso', 'Ghana', 'Togo', 'Benin', 'Nigeria', 'Cameroon', 'Central African Rep.', 'Eq. Guinea', 'Gabon', 'Congo', 'Dem. Rep. Congo', 'Uganda', 'Kenya', 'Ethiopia', 'Rwanda', 'Burundi', 'Tanzania', 'Angola', 'Zambia', 'Malawi', 'Mozambique', 'Zimbabwe', 'Botswana', 'Namibia', 'South Africa', 'Lesotho', 'eSwatini', 'Madagascar'],
  latin: ['Mexico', 'Guatemala', 'Belize', 'Honduras', 'El Salvador', 'Nicaragua', 'Costa Rica', 'Panama', 'Cuba', 'Jamaica', 'Haiti', 'Dominican Rep.', 'Puerto Rico', 'Bahamas', 'Trinidad and Tobago', 'Colombia', 'Venezuela', 'Guyana', 'Suriname', 'Ecuador', 'Peru', 'Bolivia', 'Brazil', 'Paraguay', 'Uruguay', 'Argentina', 'Chile'],
}
const REGION_OF = new Map()
for (const [region, list] of Object.entries(REGION_COUNTRIES)) for (const c of list) REGION_OF.set(c, region)
// The building look of a country ('european'... see STYLE), or null.
export function regionOf(country) {
  return REGION_OF.get(country) || null
}

// A town look for any real city (the spawn map's cities from
// EarthProvinces, 2026-10-18): by its country, else its land and part of
// the world.
export function townStyleAt(lat, lon, biome, country) {
  const region = regionOf(country)
  if (region) return region
  if (biome === 'desert' || biome === 'badlands' || (lat > 12 && lat < 38 && lon > -18 && lon < 60)) return 'desert'
  if (lon > 60 && lon < 150 && lat > -12) return 'asian'
  if (lon > -120 && lon < -30 && lat < 32) return 'latin'
  if (lon > -25 && lon < 45 && lat > 35) return 'european'
  return 'modern'
}

// How built-up a country's towns are (2026-10-23, Gaymi: "poor countries
// can have towns and cities can have high buildings"). Roughly the World
// Bank's income groups: low-income countries get small rural towns (low
// houses, dirt roads, open plots); lower-middle-income ones keep their
// region's look but no towers (4 floors at most); everywhere else is
// unchanged - the big rich cities keep their skyscrapers.
const LOW_INCOME = new Set(['Afghanistan', 'Burkina Faso', 'Burundi', 'Central African Rep.', 'Chad', 'Dem. Rep. Congo', 'Eritrea', 'Ethiopia', 'Gambia', 'Guinea-Bissau', 'North Korea', 'Liberia', 'Madagascar', 'Malawi', 'Mali', 'Mozambique', 'Niger', 'Rwanda', 'Sierra Leone', 'Somalia', 'Somaliland', 'S. Sudan', 'Sudan', 'Syria', 'Togo', 'Uganda', 'Yemen'])
const LOWER_MIDDLE = new Set(['Angola', 'Bangladesh', 'Benin', 'Bhutan', 'Bolivia', 'Cambodia', 'Cameroon', 'Congo', "Côte d'Ivoire", 'Djibouti', 'Egypt', 'Ghana', 'Guinea', 'Haiti', 'Honduras', 'India', 'Kenya', 'Kyrgyzstan', 'Laos', 'Lebanon', 'Lesotho', 'Mauritania', 'Mongolia', 'Morocco', 'Myanmar', 'Nepal', 'Nicaragua', 'Nigeria', 'Pakistan', 'Papua New Guinea', 'Philippines', 'Senegal', 'Solomon Is.', 'Sri Lanka', 'Tajikistan', 'Tanzania', 'Timor-Leste', 'Tunisia', 'Uzbekistan', 'Vanuatu', 'Vietnam', 'W. Sahara', 'Zambia', 'Zimbabwe', 'eSwatini', 'Palestine'])
// A town's style for its country: 'rural' for low-income countries, the
// style with '-low' (no towers) for lower-middle ones.
export function townStyleFor(style, country) {
  // Low-income Africa keeps its own look: round huts and mud brick.
  if (LOW_INCOME.has(country)) return style === 'african' ? 'african-low' : 'rural'
  if (LOWER_MIDDLE.has(country)) return `${style}-low`
  return style
}

export function cityNear(lat, lon) {
  let best = null
  let bestD = NEAR_DEG
  for (const c of CITIES) {
    const dLon = Math.abs(((lon - c.lon + 540) % 360) - 180) * Math.cos((lat * Math.PI) / 180)
    const d = Math.hypot(lat - c.lat, dLon)
    if (d < bestD) {
      bestD = d
      best = c
    }
  }
  return best
}

// The town's half size (blocks) and where you start in it: this far south
// of the middle, on the road that runs south, with open ground around you
// (SPAWN_CLEAR) - 2026-10-18, Gaymi: "dont make the start of the spawn the
// buildings around you just be bigger and further also not square should
// look more naturely".
export const TOWN_R = 96
export const TOWN_SPAWN = 58
const SPAWN_CLEAR = 18
const ROAD_HALF = 2.3 // roads are about 5 wide
const GAP = 4 // ground between neighbouring buildings
export const LOT = 9 // a Rebuild the Town site (TownRebuild.js)
const DOWNTOWN = 0.6 // towers stand this far out (part of TOWN_R)

function prng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}


// Not a square (2026-10-18, Gaymi: "don't make it a square shape"): the
// town's edge wanders in and out around the middle - a few smooth bumps
// per town, from its seed - so streets and buildings stop at an uneven
// line, and some lots are left as small green squares.
function outline(seed, R = TOWN_R) {
  const r = prng(seed ^ 0x51ed)
  const waves = [1, 2, 3, 5].map((k) => ({ k, a: r() * 0.16 / Math.sqrt(k), p: r() * Math.PI * 2 }))
  return (dx, dz) => {
    const ang = Math.atan2(dz, dx)
    let f = 0.78
    for (const w of waves) f += w.a * Math.sin(ang * w.k + w.p)
    return Math.hypot(dx, dz) <= R * f
  }
}

// The roads, as lines of points from the middle (town coordinates): a few
// winding roads out from the plaza in every direction (one always due
// south, past where you start) and a wobbly ring road between them.
// ways: the directions (angles, x = cos, z = sin) the highways leave in -
// each gets a straight road out to `wayTo` (past the town's edge), where
// the highway (Highways.js) carries on. Big towns get a second ring.
function roadLines(seed, plazaR, edge, R = TOWN_R, ways = [], wayTo = R) {
  const r = prng(seed ^ 0x2c1b)
  const lines = []
  const n = 5 + Math.floor(r() * 3)
  const turn = r() * Math.PI * 2
  for (let i = 0; i < n; i++) {
    const a0 = Math.PI / 2 + (i * Math.PI * 2) / n + (i ? (r() - 0.5) * 0.5 : 0)
    const bend = 0.12 + r() * 0.16
    const ph = r() * Math.PI * 2
    const pts = []
    for (let d = plazaR; d <= R + 4; d += 1) {
      const a = a0 + (i ? bend * Math.sin(d / 28 + ph) : 0)
      const x = Math.cos(a) * d
      const z = Math.sin(a) * d
      if (d > plazaR + 4 && !edge(x, z, 6)) break
      pts.push([x, z])
    }
    lines.push(pts)
  }
  const rings = R > 120 ? [0.36, 0.7] : [0.48 + r() * 0.08]
  for (const f of rings) {
    const ring = []
    const rr = R * f
    const n = R > 120 ? Math.round(720 * (R / TOWN_R) * f * 2) : 720
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * Math.PI * 2
      const d = rr * (1 + 0.09 * Math.sin(a * 3 + turn) + 0.05 * Math.sin(a * 5 + turn * 2))
      ring.push([Math.cos(a) * d, Math.sin(a) * d])
    }
    lines.push(ring)
  }
  // Big towns: more roads out from the middle ring, between the spokes.
  if (R > 120) {
    const m = 6 + Math.floor(r() * 4)
    for (let i = 0; i < m; i++) {
      const a = turn + (i * Math.PI * 2) / m
      const pts = []
      for (let d = R * 0.36; d <= R + 4; d += 1) {
        const x = Math.cos(a) * d
        const z = Math.sin(a) * d
        if (!edge(x, z, 6)) break
        pts.push([x, z])
      }
      if (pts.length > 10) lines.push(pts)
    }
  }
  // The highways' roads: straight, all the way out.
  for (const a of ways) {
    const pts = []
    for (let d = plazaR; d <= wayTo; d += 1) pts.push([Math.cos(a) * d, Math.sin(a) * d])
    lines.push(pts)
  }
  return lines
}

// Paints the roads (and the round plaza) at ground level, following the
// land; returns the set of road cells ("x,z").
function paveRoads(b, H, cx, cz, lines, plazaR, roadType, walkType) {
  const cells = new Map()
  const mark = (x, z, type) => {
    const k = `${x},${z}`
    if (cells.get(k) === roadType) return
    cells.set(k, type)
  }
  for (let x = -plazaR; x <= plazaR; x++) for (let z = -plazaR; z <= plazaR; z++) if (Math.hypot(x, z) <= plazaR) mark(cx + x, cz + z, walkType)
  for (const pts of lines) {
    for (const [px, pz] of pts) {
      for (let x = Math.floor(px - ROAD_HALF); x <= Math.ceil(px + ROAD_HALF); x++) {
        for (let z = Math.floor(pz - ROAD_HALF); z <= Math.ceil(pz + ROAD_HALF); z++) {
          const d = Math.hypot(x - px, z - pz)
          if (d <= ROAD_HALF) mark(cx + x, cz + z, d <= ROAD_HALF - 1 ? roadType : walkType)
        }
      }
    }
  }
  for (const [k, type] of cells) {
    const [x, z] = k.split(',').map(Number)
    const h = H(x, z).h
    if (h < -3) continue // not paving the sea
    b.set(x, h, z, type)
  }
  return cells
}

function tree(b, H, tx, tz) {
  const g = H(tx, tz).h
  if (g < -3) return
  b.set(tx, g, tz, 'grass')
  for (let y = g + 1; y <= g + 4; y++) b.set(tx, y, tz, 'oaklog')
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = 3; dy <= 5; dy++) {
    if (Math.abs(dx) + Math.abs(dz) + Math.abs(dy - 4) <= 3 && !(dx === 0 && dz === 0 && dy <= 4)) b.set(tx + dx, g + dy, tz + dz, 'leaves')
  }
}

// A box building on the lot (x0..x1, z0..z1): walls with windows, floors
// every 4 blocks inside (a storey is about 3.5 m, the player 2 blocks), a
// door on the street side and a roof:
//   flat   flat roof with a low parapet          gable  pitched, ridge along `along`
//   steep  a gable twice as steep (nordic)        hip    slopes down on all four sides
//   eaves  a hip with upturned corners (East Asia)
//   tank   flat with a black water tank (South Asia)
// Towers (2026-12-11, "real-size buildings") step in twice near the top
// like real skyscrapers, and some carry a mast.
function building(b, H, earthAt, { x0, x1, z0, z1, floors, wall, trim, glass, roof, roofKind = 'flat', along = 'x', tower, rand, door = 'z0' }) {
  let base = -Infinity
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) base = Math.max(base, H(x, z).h)
  if (base < -3) return null
  floors = Math.max(1, Math.min(floors, Math.floor((MAX_TOP - base) / 4)))
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = H(x, z).h + 1; y <= base; y++) b.set(x, y, z, earthAt(x, y, z, base))
  const top = base + floors * 4
  // Setbacks: storeys past 65% (and 85%) of a tall tower are 2 (4) in.
  const inset = (storey) => (!tower || floors < 20 ? 0 : storey >= Math.floor(floors * 0.85) ? 4 : storey >= Math.floor(floors * 0.65) ? 2 : 0)
  for (let y = base + 1; y <= top; y++) {
    const level = (y - base) % 4
    // A floor slab belongs to the storey under it (so a setback leaves a terrace).
    const n = inset(level === 0 ? (y - base) / 4 - 1 : Math.floor((y - base) / 4))
    const ax0 = x0 + n, ax1 = x1 - n, az0 = z0 + n, az1 = z1 - n
    for (let x = ax0; x <= ax1; x++) {
      for (let z = az0; z <= az1; z++) {
        const edgeX = x === ax0 || x === ax1
        const edgeZ = z === az0 || z === az1
        if (!edgeX && !edgeZ) {
          if (level === 0) b.set(x, y, z, trim) // the floor of the next storey
          continue
        }
        const corner = edgeX && edgeZ
        const window = !corner && (level === 2 || (glass === 'curtain' && level !== 0)) && ((edgeX ? z : x) % 2 === 0 || glass === 'curtain')
        b.set(x, y, z, corner || level === 0 ? trim : window ? (glass === 'curtain' ? 'lightbluestainedglass' : glass) : wall)
      }
    }
  }
  // Door in the middle of the side facing the road.
  const mx = Math.floor((x0 + x1) / 2)
  const mz = Math.floor((z0 + z1) / 2)
  const [dx, dz] = door === 'z0' ? [mx, z0] : door === 'z1' ? [mx, z1] : door === 'x0' ? [x0, mz] : [x1, mz]
  b.clear(dx, base + 1, dz)
  b.clear(dx, base + 2, dz)
  // Roof, over the top storey's box.
  const n = inset(floors - 1)
  const rx0 = x0 + n, rx1 = x1 - n, rz0 = z0 + n, rz1 = z1 - n
  if (roofKind === 'gable' || roofKind === 'steep') {
    const rise = roofKind === 'steep' ? 2 : 1
    // The ridge runs along `along`; the roof hangs one over every side.
    const [a0, a1, c0, c1] = along === 'x' ? [rx0, rx1, rz0, rz1] : [rz0, rz1, rx0, rx1]
    const half = Math.floor((c1 - c0) / 2) + 1
    for (let k = 0; k <= half; k++) {
      for (let r = 0; r < rise; r++) {
        for (let a = a0 - 1; a <= a1 + 1; a++) for (let c = c0 - 1 + k; c <= c1 + 1 - k; c++) {
          if (along === 'x') b.set(a, top + 1 + k * rise + r, c, roof)
          else b.set(c, top + 1 + k * rise + r, a, roof)
        }
      }
    }
  } else if (roofKind === 'hip' || roofKind === 'eaves') {
    for (let k = 0; rx0 - 1 + k <= rx1 + 1 - k && rz0 - 1 + k <= rz1 + 1 - k; k++) {
      for (let x = rx0 - 1 + k; x <= rx1 + 1 - k; x++) for (let z = rz0 - 1 + k; z <= rz1 + 1 - k; z++) b.set(x, top + 1 + k, z, roof)
    }
    if (roofKind === 'eaves') for (const [x, z] of [[rx0 - 1, rz0 - 1], [rx1 + 1, rz0 - 1], [rx0 - 1, rz1 + 1], [rx1 + 1, rz1 + 1]]) b.set(x, top + 2, z, roof)
  } else {
    for (let x = rx0; x <= rx1; x++) for (let z = rz0; z <= rz1; z++) b.set(x, top + 1, z, x === rx0 || x === rx1 || z === rz0 || z === rz1 ? trim : roof)
    // A low wall round the edge.
    for (let x = rx0; x <= rx1; x++) for (const z of [rz0, rz1]) b.set(x, top + 2, z, trim)
    for (let z = rz0; z <= rz1; z++) for (const x of [rx0, rx1]) b.set(x, top + 2, z, trim)
    if (roofKind === 'tank' && rx1 - rx0 >= 4 && rz1 - rz0 >= 4) b.fill(rx1 - 2, top + 2, rz1 - 2, rx1 - 1, top + 3, rz1 - 1, 'blackconcrete')
    if (tower ? rand() < 0.5 : rand() < 0.15) {
      const mast = tower ? 6 + Math.floor(rand() * 10) : 2 + Math.floor(rand() * 4)
      for (let y = top + 2; y < top + 2 + mast && y <= MAX_TOP + 12; y++) b.set(Math.floor((rx0 + rx1) / 2), y, Math.floor((rz0 + rz1) / 2), 'iron')
    }
  }
  return top
}

// A round hut (West and East Africa): mud walls 3 high and a cone of
// thatch, the doorway towards the road.
function hut(b, H, earthAt, { cx, cz, r, wall, roof, door }) {
  let base = -Infinity
  for (let x = cx - r; x <= cx + r; x++) for (let z = cz - r; z <= cz + r; z++) base = Math.max(base, H(x, z).h)
  if (base < -3) return
  for (let x = cx - r; x <= cx + r; x++) for (let z = cz - r; z <= cz + r; z++) {
    if (Math.hypot(x - cx, z - cz) > r + 0.4) continue
    for (let y = H(x, z).h + 1; y <= base; y++) b.set(x, y, z, earthAt(x, y, z, base))
    if (Math.hypot(x - cx, z - cz) > r - 0.6) for (let y = base + 1; y <= base + 3; y++) b.set(x, y, z, wall)
  }
  const [ddx, ddz] = door === 'x0' ? [-r, 0] : door === 'x1' ? [r, 0] : door === 'z0' ? [0, -r] : [0, r]
  b.clear(cx + ddx, base + 1, cz + ddz)
  b.clear(cx + ddx, base + 2, cz + ddz)
  for (let k = 0; k <= r + 1; k++) {
    const rr = r + 1 - k
    for (let x = cx - rr; x <= cx + rr; x++) for (let z = cz - rr; z <= cz + rr; z++) if (Math.hypot(x - cx, z - cz) <= rr + 0.4) b.set(x, base + 4 + k, z, roof)
  }
}

function dome(b, cx, cy, cz, r, type) {
  for (let y = 0; y <= r; y++) {
    const rr = Math.sqrt(Math.max(0, r * r - y * y))
    for (let x = Math.floor(cx - rr); x <= Math.ceil(cx + rr); x++) for (let z = Math.floor(cz - rr); z <= Math.ceil(cz + rr); z++) if (Math.hypot(x - cx, z - cz) <= rr) b.set(x, cy + y, z, type)
  }
}

// Nothing built above this height (BuildSurvival's zombie paths reach 255).
const MAX_TOP = 236
const pick = (rand, list) => list[Math.floor(rand() * list.length)]
const span = (rand, lo, hi) => lo + Math.floor(rand() * (hi - lo + 1))

// Real sizes (2026-12-11; 1 block is about a metre, a storey 4 blocks):
// w is the length along the road, d the depth back from it. Houses 7-14 m,
// terraced town houses 6-10 m wide, shop houses 5-6 m wide and deep,
// Soviet-style panel blocks 26-40 m long, skyscrapers 18-26 m across with
// their city's real height (CITIES tall). A town's towers stand downtown,
// near the middle.
function tower({ rand, tall }, walls, trims = ['grayconcrete', 'blackconcrete', 'lightgrayconcrete']) {
  const s = span(rand, 18, 26)
  return { w: s, d: s - span(rand, 0, 4), floors: Math.max(12, Math.round(tall * (0.45 + rand() * 0.55))), wall: pick(rand, walls), trim: pick(rand, trims), glass: 'curtain', roof: 'smoothstone', roofKind: 'flat', tower: true }
}
const GLASS_TOWER = ['iron', 'grayconcrete', 'blackconcrete', 'lightgrayconcrete']

// Each style: (ctx) -> the next building. ctx: { rand, tall, canTower,
// downtown }. roofKind as in building(); hut: true for a round hut.
const STYLE = {
  // Glass skylines: New York, Dubai, Shanghai, Singapore...
  modern(ctx) {
    const { rand } = ctx
    if (ctx.canTower && rand() < 0.75) return tower(ctx, GLASS_TOWER)
    if (rand() < 0.6) return { w: span(rand, 14, 22), d: span(rand, 12, 18), floors: span(rand, 6, 14), wall: pick(rand, GLASS_TOWER), trim: 'grayconcrete', glass: 'curtain', roof: 'smoothstone', roofKind: 'flat' }
    return { w: span(rand, 10, 16), d: span(rand, 10, 14), floors: span(rand, 3, 5), wall: pick(rand, ['concrete', 'whiteconcrete', 'lightgrayconcrete', 'brick']), trim: 'smoothstone', glass: 'glass', roof: 'smoothstone', roofKind: 'flat' }
  },
  // North America and Australia: a downtown of towers and brick blocks,
  // then houses with sidings and shingle roofs on lawns.
  american(ctx) {
    const { rand } = ctx
    if (ctx.canTower && rand() < 0.75) return tower(ctx, GLASS_TOWER)
    if (ctx.downtown && rand() < 0.5) return { w: span(rand, 14, 20), d: span(rand, 12, 16), floors: span(rand, 4, 10), wall: pick(rand, ['brick', 'brick', 'lightgrayconcrete', 'whiteconcrete']), trim: 'smoothstone', glass: 'glass', roof: 'smoothstone', roofKind: 'flat' }
    return { w: span(rand, 11, 14), d: span(rand, 9, 12), floors: rand() < 0.6 ? 1 : 2, wall: pick(rand, ['whiteconcrete', 'oakplanks', 'birchplanks', 'brick', 'lightgrayconcrete', 'yellowterracotta']), trim: 'whiteconcrete', glass: 'glass', roof: pick(rand, ['roofshingles', 'slateshingles', 'grayconcrete']), roofKind: rand() < 0.6 ? 'gable' : 'hip' }
  },
  // Western Europe: narrow town houses of brick and plaster, 3-5 storeys,
  // the roof ridge along the street.
  european(ctx) {
    const { rand } = ctx
    if (ctx.canTower && rand() < 0.5) return tower(ctx, GLASS_TOWER)
    return { w: span(rand, 7, 10), d: span(rand, 10, 13), floors: span(rand, 3, 5), wall: pick(rand, ['brick', 'brick', 'plaster', 'whiteterracotta', 'smoothsandstone', 'quartz']), trim: rand() < 0.5 ? 'stonebricks' : 'smoothstone', glass: 'glass', roof: pick(rand, ['slateshingles', 'roofshingles', 'redterracotta']), roofKind: 'gable' }
  },
  // Scandinavia and the Baltic: falu-red and yellow wooden houses with
  // white corners under steep dark roofs; plaster flats in the middle.
  nordic(ctx) {
    const { rand } = ctx
    if (ctx.canTower && rand() < 0.4) return tower(ctx, GLASS_TOWER)
    if (ctx.downtown && rand() < 0.35) return { w: span(rand, 12, 16), d: span(rand, 10, 12), floors: span(rand, 3, 5), wall: pick(rand, ['plaster', 'yellowterracotta', 'whiteterracotta']), trim: 'smoothstone', glass: 'glass', roof: 'slateshingles', roofKind: 'hip' }
    return { w: span(rand, 9, 12), d: span(rand, 7, 9), floors: rand() < 0.6 ? 1 : 2, wall: pick(rand, ['redterracotta', 'redterracotta', 'yellowterracotta', 'whiteterracotta', 'lightblueterracotta']), trim: 'whiteconcrete', glass: 'glass', roof: pick(rand, ['slateshingles', 'blackconcrete']), roofKind: 'steep' }
  },
  // Southern Europe: white and ochre plaster under low clay-tile roofs;
  // some flat white Greek houses.
  mediterranean(ctx) {
    const { rand } = ctx
    if (ctx.canTower && rand() < 0.5) return tower(ctx, GLASS_TOWER)
    if (rand() < 0.25) return { w: span(rand, 8, 11), d: span(rand, 8, 11), floors: span(rand, 1, 3), wall: 'whiteconcrete', trim: rand() < 0.5 ? 'lightblueconcrete' : 'whiteconcrete', glass: 'glass', roof: 'whiteconcrete', roofKind: 'flat' }
    return { w: span(rand, 8, 12), d: span(rand, 8, 12), floors: span(rand, 2, 4), wall: pick(rand, ['plaster', 'whiteconcrete', 'smoothsandstone', 'yellowterracotta', 'orangeterracotta']), trim: rand() < 0.5 ? 'smoothsandstone' : 'whiteconcrete', glass: 'glass', roof: pick(rand, ['redterracotta', 'terracotta']), roofKind: 'hip' }
  },
  // Eastern Europe and Central Asia: long concrete panel blocks of flats,
  // and older pastel plaster or log houses under green metal roofs.
  eastern(ctx) {
    const { rand } = ctx
    if (ctx.canTower && rand() < 0.5) return tower(ctx, ['grayconcrete', 'lightgrayconcrete', 'whiteconcrete', 'iron'])
    if (rand() < 0.5) return { w: span(rand, 26, 40), d: span(rand, 11, 13), floors: span(rand, 5, 9), wall: pick(rand, ['lightgrayconcrete', 'grayconcrete', 'whiteconcrete', 'whiteterracotta']), trim: 'grayconcrete', glass: 'glass', roof: 'grayconcrete', roofKind: 'flat' }
    return { w: span(rand, 9, 12), d: span(rand, 8, 11), floors: span(rand, 1, 3), wall: pick(rand, ['yellowterracotta', 'pinkterracotta', 'lightblueterracotta', 'plaster', 'sprucelog']), trim: 'whiteconcrete', glass: 'glass', roof: pick(rand, ['oxidizedcopper', 'greenterracotta', 'iron']), roofKind: 'hip' }
  },
  // China: tall white flats and towers, and low grey-brick courtyard houses
  // with red posts under dark tiled roofs.
  chinese(ctx) {
    const { rand } = ctx
    if (ctx.canTower && rand() < 0.6) return tower(ctx, ['whiteconcrete', 'lightgrayconcrete', 'grayconcrete', 'iron'])
    if (ctx.tall && rand() < 0.45) return { w: span(rand, 16, 24), d: span(rand, 12, 14), floors: span(rand, 6, 18), wall: pick(rand, ['whiteconcrete', 'lightgrayconcrete']), trim: 'grayconcrete', glass: 'glass', roof: 'smoothstone', roofKind: 'flat' }
    return { w: span(rand, 11, 15), d: span(rand, 9, 11), floors: 1, wall: pick(rand, ['stonebricks', 'deepslatebricks', 'polishedandesite']), trim: 'redconcrete', glass: 'glass', roof: 'deepslatetiles', roofKind: 'eaves' }
  },
  // Japan and Korea: small two-storey houses under dark tiled roofs,
  // mid-rise flats and towers in the middle.
  asian(ctx) {
    const { rand } = ctx
    if (ctx.canTower && rand() < 0.55) return tower(ctx, ['whiteconcrete', 'grayconcrete', 'lightgrayconcrete', 'iron'])
    if (ctx.tall && rand() < 0.35) return { w: span(rand, 10, 14), d: span(rand, 10, 14), floors: span(rand, 4, 10), wall: pick(rand, ['whiteconcrete', 'lightgrayconcrete', 'brick']), trim: 'grayconcrete', glass: 'glass', roof: 'smoothstone', roofKind: 'flat' }
    return { w: span(rand, 8, 10), d: span(rand, 7, 9), floors: rand() < 0.7 ? 2 : 1, wall: pick(rand, ['whiteconcrete', 'plaster', 'darkoakplanks', 'spruceplanks']), trim: 'darkoaklog', glass: 'glass', roof: pick(rand, ['deepslatetiles', 'blackconcrete']), roofKind: 'eaves' }
  },
  // South-east Asia: narrow, deep, brightly painted shop houses in rows,
  // and wooden houses under thatch or tile.
  seasian(ctx) {
    const { rand } = ctx
    if (ctx.canTower && rand() < 0.5) return tower(ctx, ['whiteconcrete', 'lightgrayconcrete', 'iron'])
    if (rand() < 0.7) return { w: span(rand, 5, 6), d: span(rand, 14, 18), floors: span(rand, 3, 4), wall: pick(rand, ['yellowconcrete', 'lightblueconcrete', 'pinkconcrete', 'whiteconcrete', 'limeconcrete', 'orangeconcrete']), trim: 'whiteconcrete', glass: 'glass', roof: 'whiteconcrete', roofKind: 'flat' }
    return { w: span(rand, 8, 10), d: span(rand, 8, 10), floors: 1, wall: pick(rand, ['jungleplanks', 'bambooplanks', 'darkoakplanks']), trim: 'junglelog', glass: 'glass', roof: pick(rand, ['thatch', 'redterracotta']), roofKind: 'eaves' }
  },
  // South Asia: colourful flat-roofed concrete houses, a water tank on top.
  southasian(ctx) {
    const { rand } = ctx
    if (ctx.canTower && rand() < 0.5) return tower(ctx, ['whiteconcrete', 'lightgrayconcrete', 'iron'])
    return { w: span(rand, 8, 12), d: span(rand, 9, 13), floors: span(rand, 2, 4), wall: pick(rand, ['pinkterracotta', 'yellowconcrete', 'orangeterracotta', 'lightblueconcrete', 'whiteconcrete', 'limeconcrete']), trim: 'whiteconcrete', glass: 'glass', roof: 'lightgrayconcrete', roofKind: 'tank' }
  },
  // Africa south of the Sahara: round mud huts with thatch (most of them
  // in poorer countries' towns), mud-brick and plaster houses under tin.
  african(ctx) {
    const { rand } = ctx
    if (ctx.canTower && rand() < 0.5) return tower(ctx, ['whiteconcrete', 'lightgrayconcrete', 'iron'])
    if (rand() < (ctx.low ? 0.45 : 0.15)) {
      const r = span(rand, 3, 4)
      return { hut: true, r, w: r * 2 + 1, d: r * 2 + 1, wall: pick(rand, ['mudbricks', 'packedmud']), roof: 'thatch' }
    }
    return { w: span(rand, 8, 11), d: span(rand, 7, 10), floors: rand() < 0.7 ? 1 : 2, wall: pick(rand, ['mudbricks', 'packedmud', 'plaster', 'whiteconcrete', 'yellowconcrete']), trim: 'terracotta', glass: 'glass', roof: 'iron', roofKind: rand() < 0.5 ? 'gable' : 'flat' }
  },
  // North Africa and the Middle East: sandstone, flat roofs, some domes.
  desert(ctx) {
    const { rand } = ctx
    if (ctx.canTower && rand() < 0.5) return tower(ctx, ['smoothsandstone', 'whiteconcrete', 'iron'], ['cutsandstone', 'smoothstone'])
    return { w: span(rand, 10, 16), d: span(rand, 10, 14), floors: span(rand, 1, 3), wall: pick(rand, ['smoothsandstone', 'sandstone', 'cutsandstone', 'whiteterracotta']), trim: 'cutsandstone', glass: 'glass', roof: 'smoothsandstone', roofKind: 'flat', dome: rand() < 0.3 }
  },
  // Latin America: bright painted houses, some with colonial clay-tile
  // roofs, and white towers.
  latin(ctx) {
    const { rand } = ctx
    if (ctx.canTower && rand() < 0.6) return tower(ctx, ['whiteconcrete', 'grayconcrete', 'lightgrayconcrete'])
    if (ctx.tall && rand() < 0.15) return { w: span(rand, 12, 16), d: span(rand, 12, 14), floors: span(rand, 6, 12), wall: 'whiteconcrete', trim: 'grayconcrete', glass: 'glass', roof: 'smoothstone', roofKind: 'flat' }
    return { w: span(rand, 7, 11), d: span(rand, 10, 14), floors: span(rand, 1, 3), wall: pick(rand, ['yellowconcrete', 'pinkconcrete', 'lightblueconcrete', 'orangeconcrete', 'limeconcrete', 'whiteconcrete']), trim: 'whiteconcrete', glass: 'glass', roof: rand() < 0.3 ? 'redterracotta' : 'terracotta', roofKind: rand() < 0.3 ? 'hip' : 'flat' }
  },
  // Small rural towns (townStyleFor): one- and two-storey houses of brick,
  // clay and painted plaster under tin or thatch roofs.
  rural({ rand }) {
    return { w: span(rand, 7, 10), d: span(rand, 6, 9), floors: rand() < 0.75 ? 1 : 2, wall: pick(rand, ['brick', 'terracotta', 'orangeterracotta', 'whiteterracotta', 'whiteconcrete', 'oakplanks']), trim: rand() < 0.5 ? 'oakplanks' : 'terracotta', glass: 'glass', roof: rand() < 0.6 ? 'iron' : 'thatch', roofKind: rand() < 0.4 ? 'gable' : 'flat' }
  },
}

const ROADS = {
  modern: ['blackconcrete', 'lightgrayconcrete'],
  american: ['blackconcrete', 'lightgrayconcrete'],
  european: ['cobblestone', 'smoothstone'],
  nordic: ['grayconcrete', 'smoothstone'],
  mediterranean: ['cobblestone', 'smoothsandstone'],
  eastern: ['grayconcrete', 'cobblestone'],
  chinese: ['grayconcrete', 'smoothstone'],
  asian: ['grayconcrete', 'smoothstone'],
  seasian: ['grayconcrete', 'whiteconcrete'],
  southasian: ['grayconcrete', 'coarsedirt'],
  african: ['coarsedirt', 'redsand'],
  desert: ['sandstone', 'smoothsandstone'],
  latin: ['grayconcrete', 'whiteconcrete'],
  rural: ['coarsedirt', 'dirtpath'],
}

// Builds a town of `style` centred on (cx, cz) into the Builder; the
// plaza (plazaR cells from the middle) is left open for the landmark.
// Buildings stand along the winding roads, set back from them with ground
// between neighbours, never near where you start (TOWN_SPAWN south of the
// middle), and trees fill some of the open ground. tall: the floors of the
// city's tallest towers (townTall; 0 = none). R: the town's half size
// (CITIES r). ways / wayTo: the highways' roads (roadLines).
export function buildTown(b, { H, cx, cz, style, plazaR, seed, earthAt, tall = 0, R = TOWN_R, ways = [], wayTo = R }) {
  // 'latin-low': the latin look with no towers (townStyleFor).
  const [kind, low] = style.split('-')
  const make = STYLE[kind] || STYLE.european
  const rand = prng(seed)
  const [road, walk] = ROADS[kind] || ROADS.european
  const rural = kind === 'rural' || (kind === 'african' && low)
  if (low) tall = 0
  // A bigger city: more towers (a skyline, not two).
  let towersLeft = tall ? Math.max(2, Math.round((tall / 6) * (R / TOWN_R) ** 1.5)) : 0
  const inside = outline(seed, R)
  const edge = (x, z, pad = 0) => inside(x * (R / Math.max(1, R - pad)), z * (R / Math.max(1, R - pad)))
  const lines = roadLines(seed, plazaR, edge, R, ways, wayTo)
  const roads = paveRoads(b, H, cx, cz, lines, plazaR, road, walk)
  const boxes = []
  const spots = []
  const free = (x0, z0, x1, z1, gap = GAP) => {
    for (const q of boxes) if (x0 - gap <= q[2] && x1 + gap >= q[0] && z0 - gap <= q[3] && z1 + gap >= q[1]) return false
    for (let x = x0 - 1; x <= x1 + 1; x++) for (let z = z0 - 1; z <= z1 + 1; z++) if (roads.has(`${x},${z}`)) return false
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
      if (!edge(x - cx, z - cz, 2)) return false
      if (Math.hypot(x - cx, z - cz) < plazaR + 3) return false
    }
    // Open ground round where you start.
    const nx = Math.max(x0, Math.min(cx, x1))
    const nz = Math.max(z0, Math.min(cz + TOWN_SPAWN, z1))
    return Math.hypot(nx - cx, nz - cz - TOWN_SPAWN) > SPAWN_CLEAR
  }
  for (const pts of lines) {
    let i = 4 + Math.floor(rand() * 8)
    while (i < pts.length - 2) {
      const [px, pz] = pts[i]
      const [qx, qz] = pts[Math.min(pts.length - 1, i + 2)]
      const len = Math.hypot(qx - px, qz - pz) || 1
      const nx = -(qz - pz) / len
      const nz = (qx - px) / len
      // The road runs mostly along x (or z): buildings line up with it.
      const along = Math.abs(qx - px) >= Math.abs(qz - pz) ? 'x' : 'z'
      // Rebuild the Town (TownRebuild.js): every lot spot is also a
      // possible building site.
      for (const side of [-1, 1]) {
        const back = ROAD_HALF + 3 + LOT / 2
        const lx = Math.round(cx + px + nx * side * back) - Math.floor(LOT / 2)
        const lz = Math.round(cz + pz + nz * side * back) - Math.floor(LOT / 2)
        const door = Math.abs(nx) > Math.abs(nz) ? (nx * side > 0 ? 'x0' : 'x1') : (nz * side > 0 ? 'z0' : 'z1')
        spots.push({ x0: lx, z0: lz, x1: lx + LOT - 1, z1: lz + LOT - 1, door })
      }
      let longest = 8
      for (const side of [-1, 1]) {
        // Rural towns: more open plots between the houses.
        if (rand() < (rural ? 0.4 : 0.15)) continue
        const downtown = Math.hypot(px, pz) < R * DOWNTOWN
        const spec = make({ rand, tall, low, downtown, canTower: downtown && towersLeft > 0 })
        if (low && spec.floors > 3) {
          spec.floors = 3
          spec.glass = 'glass'
        }
        // Towers squeezed between roads near the middle get slimmer
        // (down to 14 across) rather than not being built.
        const setBack = Math.floor(rand() * 3)
        let w, d, x0, z0, x1, z1
        let fits = false
        for (let shrink = 0; !fits && shrink <= (spec.tower ? 3 : 0); shrink++) {
          if (shrink) {
            spec.w = Math.max(14, spec.w - 4)
            spec.d = Math.max(14, spec.d - 4)
          }
          ;[w, d] = along === 'x' ? [spec.w, spec.d] : [spec.d, spec.w]
          const depth = along === 'x' ? d : w
          const back = ROAD_HALF + 2 + setBack + (spec.tower ? 2 : 0) + depth / 2
          const bx = Math.round(cx + px + nx * side * back)
          const bz = Math.round(cz + pz + nz * side * back)
          x0 = bx - Math.floor(w / 2)
          z0 = bz - Math.floor(d / 2)
          x1 = x0 + w - 1
          z1 = z0 + d - 1
          fits = free(x0, z0, x1, z1, spec.tower ? GAP + 1 : GAP)
        }
        if (!fits) continue
        boxes.push([x0, z0, x1, z1])
        longest = Math.max(longest, spec.w)
        if (spec.tower) towersLeft--
        // The door faces the road.
        const door = Math.abs(nx) > Math.abs(nz) ? (nx * side > 0 ? 'x0' : 'x1') : (nz * side > 0 ? 'z0' : 'z1')
        if (spec.hut) {
          hut(b, H, earthAt, { cx: x0 + spec.r, cz: z0 + spec.r, r: spec.r, wall: spec.wall, roof: spec.roof, door })
          continue
        }
        const top = building(b, H, earthAt, { x0, x1, z0, z1, rand, door, along, ...spec })
        if (spec.dome && top !== null) dome(b, (x0 + x1) / 2, top + 1, (z0 + z1) / 2, Math.min(4, Math.min(w, d) / 2 - 1), 'smoothsandstone')
      }
      // Next spot: just past the longest building here, so terraced
      // streets stay close and towers get room.
      i += longest + GAP + Math.floor(rand() * 6)
    }
  }
  // Trees on open ground here and there.
  for (let k = 0; k < Math.round(60 * (R / TOWN_R) ** 2); k++) {
    const a = rand() * Math.PI * 2
    const dist = plazaR + 4 + rand() * R
    const tx = Math.round(cx + Math.cos(a) * dist)
    const tz = Math.round(cz + Math.sin(a) * dist)
    if (!edge(tx - cx, tz - cz) || !free(tx - 2, tz - 2, tx + 2, tz + 2)) continue
    boxes.push([tx - 2, tz - 2, tx + 2, tz + 2])
    tree(b, H, tx, tz)
  }
  // The empty lots left over (dry land only): Rebuild the Town's sites.
  b.lots = []
  for (const q of spots) {
    if (!free(q.x0, q.z0, q.x1, q.z1)) continue
    let lo = Infinity
    let hi = -Infinity
    for (let x = q.x0; x <= q.x1; x++) for (let z = q.z0; z <= q.z1; z++) {
      const h = H(x, z).h
      lo = Math.min(lo, h)
      hi = Math.max(hi, h)
    }
    // Dry, and not a cliff (the foundation fills up to the top).
    if (lo < -3 || hi - lo > 4) continue
    boxes.push([q.x0, q.z0, q.x1, q.z1])
    b.lots.push({ ...q, y: hi, lo })
  }
}
