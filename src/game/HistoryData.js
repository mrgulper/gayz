// The History Atlas's events (2026-12-07, Gaymi: "add a time line in the
// world map you can see what happened each year", "since earth was made").
// [id, year, lat, lon, kind]. Year: negative = BC; before 12,000 years ago
// it means "this many years ago" (4.54 billion years doesn't care about the
// 2,026 between BC and today). lat/lon null = no one place (the whole
// Earth): list only, no dot. Text: histT_<id> (title) and histS_<id>
// (one-line story) in history-<lang>.js.
// kind picks the dot colour: earth, life, people, build, war, science,
// explore, rights.
export const HISTORY_EVENTS = [
  ['earthForms', -4.54e9, null, null, 'earth'],
  ['moonForms', -4.5e9, null, null, 'earth'],
  ['oceans', -4.4e9, -26.1, 117.2, 'earth'],
  ['firstLife', -3.7e9, 65.1, -50.0, 'life'],
  ['stromatolites', -3.5e9, -21.0, 119.5, 'life'],
  ['oxygen', -2.4e9, null, null, 'earth'],
  ['complexCells', -1.8e9, null, null, 'life'],
  ['snowball', -7.2e8, null, null, 'earth'],
  ['ediacara', -5.7e8, -30.8, 138.1, 'life'],
  ['cambrian', -5.38e8, 51.4, -116.5, 'life'],
  ['fish', -5.2e8, 24.7, 102.9, 'life'],
  ['landPlants', -4.7e8, null, null, 'life'],
  ['forests', -3.85e8, 42.3, -74.0, 'life'],
  ['tiktaalik', -3.75e8, 78.0, -85.0, 'life'],
  ['pangaea', -3.35e8, null, null, 'earth'],
  ['greatDying', -2.52e8, 65.0, 100.0, 'earth'],
  ['dinosaurs', -2.3e8, -30.0, -67.9, 'life'],
  ['mammals', -2.0e8, null, null, 'life'],
  ['pangaeaSplits', -1.75e8, null, null, 'earth'],
  ['archaeopteryx', -1.5e8, 48.9, 11.0, 'life'],
  ['flowers', -1.3e8, null, null, 'life'],
  ['trex', -6.8e7, 47.5, -106.0, 'life'],
  ['asteroid', -6.6e7, 21.3, -89.5, 'earth'],
  ['mammalsRise', -6.0e7, null, null, 'life'],
  ['himalaya', -5.0e7, 28.0, 86.0, 'earth'],
  ['whales', -4.9e7, 33.0, 72.0, 'life'],
  ['antarcticIce', -3.4e7, -80.0, 30.0, 'earth'],
  ['grass', -2.0e7, null, null, 'life'],
  ['humanLine', -7.0e6, 16.0, 18.9, 'people'],
  ['stoneTools', -3.3e6, 3.9, 35.8, 'people'],
  ['lucy', -3.2e6, 11.1, 40.6, 'people'],
  ['iceAges', -2.6e6, null, null, 'earth'],
  ['homoErectus', -1.8e6, 41.3, 44.3, 'people'],
  ['fire', -1.0e6, -27.8, 23.6, 'people'],
  ['neanderthals', -4.0e5, 51.2, 6.9, 'people'],
  ['sapiens', -3.0e5, 31.9, -8.9, 'people'],
  ['outOfAfrica', -7.0e4, 12.6, 43.3, 'explore'],
  ['australia', -6.5e4, -12.5, 133.0, 'explore'],
  ['cavePainting', -4.5e4, -5.0, 119.6, 'build'],
  ['neanderEnd', -4.0e4, 36.1, -5.35, 'people'],
  ['americas', -2.1e4, 32.8, -106.3, 'explore'],
  ['dogs', -1.5e4, null, null, 'people'],
  ['iceAgeEnd', -9700, null, null, 'earth'],
  ['gobekli', -9500, 37.22, 38.92, 'build'],
  ['farming', -9000, 34.5, 40.5, 'people'],
  ['jericho', -8000, 31.87, 35.44, 'build'],
  ['rice', -7000, 30.0, 112.0, 'people'],
  ['maize', -6900, 18.0, -100.0, 'people'],
  ['wheel', -3500, 31.0, 46.0, 'science'],
  ['writing', -3200, 31.32, 45.64, 'science'],
  ['egyptUnited', -3100, 29.85, 31.25, 'people'],
  ['stonehenge', -3000, 51.18, -1.83, 'build'],
  ['indus', -2600, 27.33, 68.14, 'build'],
  ['pyramids', -2560, 29.98, 31.13, 'build'],
  ['hammurabi', -1754, 32.54, 44.42, 'rights'],
  ['shang', -1600, 36.1, 114.35, 'people'],
  ['olmec', -1200, 17.75, -94.76, 'build'],
  ['alphabet', -1050, 34.12, 35.65, 'science'],
  ['olympics', -776, 37.64, 21.63, 'people'],
  ['rome', -753, 41.89, 12.49, 'build'],
  ['persia', -550, 30.2, 53.17, 'people'],
  ['democracy', -508, 37.97, 23.72, 'rights'],
  ['buddha', -500, 24.7, 84.99, 'people'],
  ['confucius', -495, 35.6, 116.99, 'people'],
  ['alexander', -334, 40.76, 22.52, 'war'],
  ['ashoka', -261, 20.3, 85.8, 'war'],
  ['qin', -221, 40.43, 116.57, 'build'],
  ['terracotta', -210, 34.38, 109.27, 'build'],
  ['silkRoad', -130, 40.14, 94.66, 'explore'],
  ['petra', -100, 30.33, 35.44, 'build'],
  ['caesar', -44, 41.9, 12.48, 'war'],
  ['jesus', 30, 31.78, 35.23, 'people'],
  ['vesuvius', 79, 40.75, 14.49, 'earth'],
  ['teotihuacan', 100, 19.69, -98.84, 'build'],
  ['paper', 105, 34.62, 112.45, 'science'],
  ['aksum', 330, 14.13, 38.72, 'build'],
  ['romeSplit', 395, null, null, 'people'],
  ['romeFalls', 476, 44.42, 12.2, 'war'],
  ['hagiaSophia', 537, 41.01, 28.98, 'build'],
  ['islam', 622, 24.47, 39.61, 'people'],
  ['zero', 628, 25.0, 72.27, 'science'],
  ['tikal', 700, 17.22, -89.62, 'build'],
  ['vikings', 793, 55.67, -1.8, 'war'],
  ['houseOfWisdom', 830, 33.31, 44.36, 'science'],
  ['printedBook', 868, 40.04, 94.8, 'science'],
  ['vinland', 1000, 51.6, -55.53, 'explore'],
  ['cahokia', 1050, 38.66, -90.06, 'build'],
  ['angkor', 1150, 13.41, 103.87, 'build'],
  ['genghis', 1206, 47.2, 102.8, 'war'],
  ['magnaCarta', 1215, 51.44, -0.56, 'rights'],
  ['moai', 1250, -27.12, -109.37, 'build'],
  ['marcoPolo', 1271, 45.44, 12.33, 'explore'],
  ['maori', 1280, -41.0, 174.0, 'explore'],
  ['greatZimbabwe', 1300, -20.27, 30.93, 'build'],
  ['mansaMusa', 1324, 16.77, -3.0, 'people'],
  ['tenochtitlan', 1325, 19.43, -99.13, 'build'],
  ['blackDeath', 1347, 38.19, 15.55, 'life'],
  ['zhengHe', 1405, 32.06, 118.8, 'explore'],
  ['printingPress', 1450, 50.0, 8.27, 'science'],
  ['machuPicchu', 1450, -13.16, -72.55, 'build'],
  ['constantinople', 1453, 41.01, 28.97, 'war'],
  ['columbus', 1492, 24.05, -74.5, 'explore'],
  ['vasco', 1498, 11.25, 75.78, 'explore'],
  ['monaLisa', 1503, 43.77, 11.25, 'build'],
  ['aztecFall', 1521, 19.43, -99.13, 'war'],
  ['magellan', 1522, 36.78, -6.35, 'explore'],
  ['copernicus', 1543, 54.36, 19.68, 'science'],
  ['galileo', 1610, 45.4, 11.88, 'science'],
  ['tajMahal', 1653, 27.17, 78.04, 'build'],
  ['newton', 1687, 52.2, 0.12, 'science'],
  ['steam', 1769, 55.86, -4.25, 'science'],
  ['cook', 1770, -34.0, 151.2, 'explore'],
  ['usIndependence', 1776, 39.95, -75.15, 'rights'],
  ['frenchRev', 1789, 48.85, 2.35, 'rights'],
  ['haiti', 1804, 18.54, -72.34, 'rights'],
  ['bolivar', 1819, 4.71, -74.07, 'rights'],
  ['railway', 1825, 54.57, -1.32, 'science'],
  ['darwin', 1835, -0.9, -90.97, 'science'],
  ['civilWar', 1861, 39.83, -77.23, 'war'],
  ['meiji', 1868, 35.68, 139.69, 'people'],
  ['suez', 1869, 30.6, 32.33, 'build'],
  ['telephone', 1876, 42.36, -71.06, 'science'],
  ['lightBulb', 1879, 40.56, -74.33, 'science'],
  ['eiffel', 1889, 48.86, 2.29, 'build'],
  ['flight', 1903, 36.02, -75.67, 'science'],
  ['titanic', 1912, 41.73, -49.95, 'explore'],
  ['ww1', 1914, 43.86, 18.41, 'war'],
  ['russianRev', 1917, 59.94, 30.31, 'rights'],
  ['flu', 1918, null, null, 'life'],
  ['penicillin', 1928, 51.5, -0.17, 'science'],
  ['depression', 1929, 40.71, -74.01, 'people'],
  ['ww2', 1939, 52.23, 21.01, 'war'],
  ['hiroshima', 1945, 34.39, 132.45, 'war'],
  ['unitedNations', 1945, 37.77, -122.42, 'rights'],
  ['india', 1947, 28.61, 77.21, 'rights'],
  ['prc', 1949, 39.9, 116.4, 'people'],
  ['dna', 1953, 52.2, 0.12, 'science'],
  ['sputnik', 1957, 45.96, 63.31, 'science'],
  ['africaYear', 1960, null, null, 'rights'],
  ['gagarin', 1961, 45.92, 63.34, 'explore'],
  ['dream', 1963, 38.89, -77.05, 'rights'],
  ['moon', 1969, 28.57, -80.65, 'explore'],
  ['stonewall', 1969, 40.73, -74.0, 'rights'],
  ['berlinWall', 1989, 52.52, 13.4, 'rights'],
  ['web', 1991, 46.23, 6.05, 'science'],
  ['sovietEnd', 1991, 55.75, 37.62, 'people'],
  ['mandela', 1994, -25.75, 28.19, 'rights'],
  ['iss', 1998, null, null, 'science'],
  ['nineEleven', 2001, 40.71, -74.01, 'war'],
  ['tsunami', 2004, 3.3, 95.9, 'earth'],
  ['smartphone', 2007, 37.32, -122.03, 'science'],
  ['parisDeal', 2015, 48.85, 2.35, 'earth'],
  ['covid', 2020, null, null, 'life'],
  ['webb', 2021, 5.16, -52.65, 'science'],
  ['today', 2026, null, null, 'people'],
].map(([id, y, lat, lon, kind]) => ({ id, y, lat, lon, kind }))

export const KIND_COLORS = {
  earth: '#b5703a',
  life: '#3f9b4b',
  people: '#e08a2e',
  build: '#d6b23a',
  war: '#c9443b',
  science: '#3a7fd6',
  explore: '#2aa6a0',
  rights: '#a45ad0',
}

// The slider runs 0..1000. Before 12,000 years ago it's a log scale of
// "years ago" (so 4.5 billion and 300,000 years ago both get room); after
// that, eras each get a fixed stretch.
const LOG_END = 450
const LOG_FROM = Math.log10(4.6e9)
const LOG_TO = Math.log10(12000)
// [year, slider position] corners after the log part (straight lines between).
const KNOTS = [[-12000, LOG_END], [-3000, 520], [500, 680], [1500, 790], [1900, 900], [2026, 1000]]

export function posOfYear(y) {
  if (y <= -12000) {
    const a = Math.min(LOG_FROM, Math.log10(Math.max(12000, -y)))
    return ((LOG_FROM - a) / (LOG_FROM - LOG_TO)) * LOG_END
  }
  for (let i = 1; i < KNOTS.length; i++) {
    const [y1, p1] = KNOTS[i]
    if (y <= y1) {
      const [y0, p0] = KNOTS[i - 1]
      return p0 + ((y - y0) / (y1 - y0)) * (p1 - p0)
    }
  }
  return 1000
}

export function yearOfPos(p) {
  p = Math.max(0, Math.min(1000, p))
  if (p <= LOG_END) return -(10 ** (LOG_FROM - (p / LOG_END) * (LOG_FROM - LOG_TO)))
  for (let i = 1; i < KNOTS.length; i++) {
    const [y1, p1] = KNOTS[i]
    if (p <= p1) {
      const [y0, p0] = KNOTS[i - 1]
      return Math.round(y0 + ((p - p0) / (p1 - p0)) * (y1 - y0))
    }
  }
  return 2026
}

// Which era a year is in: i18n key histEra_<id>.
export function eraOf(y) {
  if (y < -5.41e8) return 'young'
  if (y < -6.6e7) return 'life'
  if (y < -12000) return 'humans'
  if (y < -3000) return 'farms'
  if (y < 500) return 'ancient'
  if (y < 1500) return 'middle'
  if (y < 1900) return 'explore'
  return 'modern'
}

// Rounds to 3 significant figures ("375 million", "4.54 billion").
function sig3(n) {
  const d = Math.floor(Math.log10(n)) - 2
  const f = 10 ** Math.max(0, d)
  return Math.round(n / f) * f
}

// The date text pieces: { key, n } for t(key, { n }).
export function dateParts(y) {
  if (y < -12000 || (y <= -10000 && !Number.isInteger(y))) {
    const ago = sig3(-y)
    // n10 / n100: the same number counted in 100 millions / 10 thousands
    // (Chinese counts big numbers in 亿 and 万).
    if (ago >= 1e9) return { key: 'histAgoBillion', n: +(ago / 1e9).toFixed(2), n10: +(ago / 1e8).toFixed(1) }
    if (ago >= 1e6) return { key: 'histAgoMillion', n: +(ago / 1e6).toFixed(1), n100: Math.round(ago / 1e4) }
    return { key: 'histAgo', n: ago.toLocaleString('en-US') }
  }
  if (y <= -10000) return { key: 'histAgo', n: (Math.round((-y + 2026) / 100) * 100).toLocaleString('en-US') }
  if (y < 0) return { key: 'histBC', n: -y }
  if (y < 1000) return { key: 'histAD', n: y }
  return { key: 'histYear', n: y }
}
