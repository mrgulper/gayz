// Volcano & Quake Map (Sixteenth idea list #6, 2026-12-07): a History
// Atlas layer (HistoryAtlas.js, class quaking). Red lines show roughly
// where Earth's big plates meet; triangles are famous volcanoes, rings are
// famous earthquakes. Tap one for its story (i18n qkName_<id>, qkS_<id>).
// The first read of each pays QUAKE_COINS; reading all = Ring of Fire.
// Kept on this device (QUAKE_KEY).
//
// The plate lines are hand-drawn and rough on purpose (a few dozen points),
// not a science map.
export const QUAKE_KEY = 'gayz-quakes-v1'
export const QUAKE_COINS = 2
export const TAP_PX = 22

// Plate edges: [lat, lon] lines.
export const PLATE_LINES = [
  // Americas' Pacific edge: Aleutians -> Alaska -> California -> Andes.
  [[51, -180], [52, -170], [54, -160], [57, -152], [60, -145], [58, -137], [54, -133], [49, -128], [44, -127], [40, -125], [37, -122], [33, -116], [28, -112], [23, -108], [18, -104], [15, -97], [13, -90], [10, -86], [7, -82], [3, -79], [-2, -81], [-8, -80], [-15, -76], [-20, -71], [-30, -72], [-40, -75], [-46, -76], [-52, -75], [-56, -68]],
  // Kamchatka -> Japan -> Marianas.
  [[51, 180], [52, 170], [53, 162], [50, 157], [45, 152], [41, 144], [35, 142], [28, 142], [20, 146], [12, 145]],
  // Japan -> Taiwan -> Philippines.
  [[35, 138], [31, 131], [25, 126], [20, 121], [14, 120], [8, 127], [2, 127]],
  // Myanmar -> Sumatra -> Java -> New Guinea -> Vanuatu.
  [[24, 95], [20, 93], [14, 93], [8, 93], [2, 95], [-3, 99], [-7, 105], [-10, 113], [-11, 120], [-9, 127], [-6, 133], [-4, 140], [-6, 148], [-10, 152], [-12, 165], [-18, 169], [-22, 172]],
  // Tonga -> New Zealand.
  [[-15, -173], [-22, -175], [-30, -177], [-37, 178], [-42, 174], [-47, 167], [-55, 159]],
  // Mid-Atlantic Ridge (through Iceland).
  [[72, -5], [66, -18], [60, -29], [53, -35], [45, -28], [38, -30], [30, -42], [20, -46], [10, -42], [0, -20], [-10, -14], [-20, -13], [-30, -14], [-40, -17], [-50, -8], [-54, 0]],
  // Spain -> Alps -> Turkey -> Iran -> Himalayas -> Myanmar.
  [[36, -10], [37, 0], [37, 10], [38, 15], [40, 20], [36, 28], [37, 36], [38, 44], [35, 50], [30, 55], [27, 60], [30, 68], [34, 72], [30, 80], [28, 86], [27, 92], [24, 95]],
  // Red Sea -> Gulf of Aden -> Indian Ocean ridge.
  [[29, 34], [20, 38], [13, 43], [12, 46], [13, 52], [5, 60], [-5, 68], [-15, 66], [-25, 70], [-32, 78], [-40, 85], [-48, 100], [-50, 115], [-52, 130], [-55, 150], [-60, 160]],
  // Southwest Indian ridge.
  [[-25, 70], [-32, 58], [-40, 45], [-50, 20], [-54, 0]],
  // East African Rift.
  [[12, 42], [8, 39], [2, 36], [-5, 35], [-12, 34]],
  // East Pacific Rise.
  [[23, -108], [15, -104], [5, -103], [-10, -110], [-20, -113], [-30, -112], [-40, -112], [-50, -115], [-56, -125], [-62, -150], [-65, -170]],
  // Galapagos -> Ecuador.
  [[2, -103], [1, -90], [1, -83]],
  // Caribbean.
  [[19, -87], [19, -75], [18, -65], [15, -60], [11, -61], [11, -70], [10, -78]],
]

// v = volcano, q = earthquake. year = when it's famous for (shown as is).
export const PLACES = [
  { id: 'vesuvius', kind: 'v', lat: 40.82, lon: 14.43, year: '79' },
  { id: 'etna', kind: 'v', lat: 37.75, lon: 14.99, year: '' },
  { id: 'krakatoa', kind: 'v', lat: -6.1, lon: 105.42, year: '1883' },
  { id: 'tambora', kind: 'v', lat: -8.25, lon: 118, year: '1815' },
  { id: 'sthelens', kind: 'v', lat: 46.2, lon: -122.18, year: '1980' },
  { id: 'fuji', kind: 'v', lat: 35.36, lon: 138.73, year: '1707' },
  { id: 'kilauea', kind: 'v', lat: 19.41, lon: -155.29, year: '' },
  { id: 'eyja', kind: 'v', lat: 63.63, lon: -19.62, year: '2010' },
  { id: 'pinatubo', kind: 'v', lat: 15.14, lon: 120.35, year: '1991' },
  { id: 'paricutin', kind: 'v', lat: 19.49, lon: -102.25, year: '1943' },
  { id: 'kilimanjaro', kind: 'v', lat: -3.07, lon: 37.35, year: '' },
  { id: 'sf1906', kind: 'q', lat: 37.75, lon: -122.55, year: '1906' },
  { id: 'valdivia', kind: 'q', lat: -38.24, lon: -73.05, year: '1960' },
  { id: 'alaska', kind: 'q', lat: 61, lon: -147.7, year: '1964' },
  { id: 'tohoku', kind: 'q', lat: 38.3, lon: 142.37, year: '2011' },
  { id: 'sumatra', kind: 'q', lat: 3.3, lon: 95.98, year: '2004' },
  { id: 'lisbon', kind: 'q', lat: 36.5, lon: -11, year: '1755' },
  { id: 'nepal', kind: 'q', lat: 28.23, lon: 84.73, year: '2015' },
]
export const PLACE_BY_ID = new Map(PLACES.map((p) => [p.id, p]))

const LINE = '#d8432c'
const VOLCANO = '#c4361f'
const QUAKE = '#7b3fb0'

// Draws plate lines + markers. screen({lat, lon}) -> [x, y]; W = canvas
// width (copies one world-width to each side so the map wraps); sel = id.
export function drawQuakes(ctx, screen, k, W, read, sel) {
  const [x0] = screen({ lat: 0, lon: 0 })
  const [x1] = screen({ lat: 0, lon: 360 })
  const ww = x1 - x0
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.setLineDash([10 * k, 6 * k])
  ctx.lineWidth = 3 * k
  ctx.strokeStyle = LINE
  ctx.globalAlpha = 0.85
  for (const line of PLATE_LINES) {
    // Unwrap across the date line so a line never jumps across the map.
    let prev = null
    const pts = line.map(([lat, lon]) => {
      let L = lon
      if (prev != null) {
        while (L - prev > 180) L -= 360
        while (prev - L > 180) L += 360
      }
      prev = L
      return screen({ lat, lon: L })
    })
    for (const off of [-ww, 0, ww]) {
      const xs = pts.map((p) => p[0] + off)
      if (Math.max(...xs) < 0 || Math.min(...xs) > W) continue
      ctx.beginPath()
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + off, y) : ctx.moveTo(x + off, y)))
      ctx.stroke()
    }
  }
  ctx.setLineDash([])
  ctx.globalAlpha = 1
  for (const p of PLACES) {
    const [bx, by] = screen(p)
    for (const off of [-ww, 0, ww]) {
      const x = bx + off
      if (x < -20 * k || x > W + 20 * k) continue
      drawPlace(ctx, p, x, by, k, read.has(p.id), p.id === sel)
    }
  }
  ctx.restore()
}

function drawPlace(ctx, p, x, y, k, isRead, isSel) {
  const s = (isSel ? 1.45 : 1) * k
  ctx.lineWidth = 2 * k
  ctx.strokeStyle = isSel ? '#fff' : '#2a1d16'
  if (p.kind === 'v') {
    ctx.beginPath()
    ctx.moveTo(x, y - 10 * s)
    ctx.lineTo(x + 9 * s, y + 6 * s)
    ctx.lineTo(x - 9 * s, y + 6 * s)
    ctx.closePath()
    ctx.fillStyle = isRead ? '#e8a090' : VOLCANO
    ctx.fill()
    ctx.stroke()
    // A puff of smoke on top.
    ctx.beginPath()
    ctx.arc(x, y - 13 * s, 3 * s, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(90, 90, 90, 0.75)'
    ctx.fill()
  } else {
    for (const r of [9, 5.5]) {
      ctx.beginPath()
      ctx.arc(x, y, r * s, 0, Math.PI * 2)
      ctx.strokeStyle = isSel ? '#fff' : isRead ? '#b79ad0' : QUAKE
      ctx.lineWidth = 2.5 * k
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.arc(x, y, 2.5 * s, 0, Math.PI * 2)
    ctx.fillStyle = isRead ? '#b79ad0' : QUAKE
    ctx.fill()
  }
}

// The nearest place to canvas point (x, y) within TAP_PX * k, or null.
export function quakeAt(screen, x, y, k) {
  const [x0] = screen({ lat: 0, lon: 0 })
  const [x1] = screen({ lat: 0, lon: 360 })
  const ww = x1 - x0
  let best = null
  let bestD = TAP_PX * k
  for (const p of PLACES) {
    const [bx, by] = screen(p)
    for (const off of [-ww, 0, ww]) {
      const d = Math.hypot(bx + off - x, by - y)
      if (d < bestD) {
        bestD = d
        best = p
      }
    }
  }
  return best
}
