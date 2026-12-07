// World Clock (2026-12-07, the seventeenth idea list #4: "History Atlas
// layer: time-zone bands with live clocks; 'What time is it in Tokyo?'
// guess for coins"). "Just do them in order", so every choice is mine.
//
// - 24 bands, each 15 degrees of longitude = one hour (UTC-12 .. UTC+12).
//   Real time zones bend round countries; the bands are the simple "sun"
//   ones, said so on screen. The top of each band shows its offset, and
//   (outside the quiz) the time there now.
// - CITIES: 18 big cities with their real zone, so their clocks are right
//   even with summer time (Intl.DateTimeFormat; `std` hours if a browser
//   doesn't know the zone).
// - The quiz: a city, four times; the bands only show offsets and the
//   box shows the UTC time, so you count bands. Right = CLOCK_COINS, the
//   first CLOCK_PAID right answers a day. Wrong choices are 2+ hours off,
//   so a city on summer time is never a trick.
// Every number is a guess. All times are 24-hour (HH:MM).

export const CLOCK_KEY = 'gayz-world-clock-v1'
export const CLOCK_COINS = 2
export const CLOCK_PAID = 10
const TAP_PX = 20
const WRONG = [-5, -3, -2, 2, 3, 5]

// [id, lat, lon, IANA zone, standard offset (h)]
export const CITIES = [
  ['tokyo', 35.68, 139.69, 'Asia/Tokyo', 9],
  ['beijing', 39.9, 116.4, 'Asia/Shanghai', 8],
  ['singapore', 1.35, 103.82, 'Asia/Singapore', 8],
  ['delhi', 28.61, 77.21, 'Asia/Kolkata', 5.5],
  ['dubai', 25.2, 55.27, 'Asia/Dubai', 4],
  ['moscow', 55.76, 37.62, 'Europe/Moscow', 3],
  ['nairobi', -1.29, 36.82, 'Africa/Nairobi', 3],
  ['cairo', 30.04, 31.24, 'Africa/Cairo', 2],
  ['paris', 48.86, 2.35, 'Europe/Paris', 1],
  ['london', 51.5, -0.13, 'Europe/London', 0],
  ['reykjavik', 64.15, -21.94, 'Atlantic/Reykjavik', 0],
  ['rio', -22.9, -43.2, 'America/Sao_Paulo', -3],
  ['newyork', 40.71, -74.0, 'America/New_York', -5],
  ['mexico', 19.43, -99.13, 'America/Mexico_City', -6],
  ['losangeles', 34.05, -118.24, 'America/Los_Angeles', -8],
  ['honolulu', 21.3, -157.86, 'Pacific/Honolulu', -10],
  ['sydney', -33.87, 151.21, 'Australia/Sydney', 10],
  ['auckland', -36.85, 174.76, 'Pacific/Auckland', 12],
].map(([id, lat, lon, tz, std]) => ({ id, lat, lon, tz, std }))
export const CITY_BY_ID = new Map(CITIES.map((c) => [c.id, c]))

const pad = (n) => String(n).padStart(2, '0')
export const hhmm = (mins) => {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
}

// Minutes after midnight in UTC.
export const utcMins = (now = Date.now()) => {
  const d = new Date(now)
  return d.getUTCHours() * 60 + d.getUTCMinutes()
}

const fmts = new Map()
// Minutes after midnight in a city now (its real zone, summer time too).
export function cityMins(city, now = Date.now()) {
  try {
    let f = fmts.get(city.tz)
    if (!f) {
      f = new Intl.DateTimeFormat('en-GB', { timeZone: city.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      fmts.set(city.tz, f)
    }
    const parts = f.formatToParts(new Date(now))
    const h = Number(parts.find((p) => p.type === 'hour')?.value)
    const m = Number(parts.find((p) => p.type === 'minute')?.value)
    if (Number.isFinite(h) && Number.isFinite(m)) return (h % 24) * 60 + m
  } catch {
    // An old browser without time zones: the standard offset.
  }
  return (utcMins(now) + city.std * 60 + 1440) % 1440
}

// A question: { id, answer, choices: [4 'HH:MM'] } (avoid = last city).
export function clockQuestion(now = Date.now(), rand = Math.random, avoid = null) {
  const pool = CITIES.filter((c) => c.id !== avoid)
  const city = pool[Math.floor(rand() * pool.length)]
  const at = cityMins(city, now)
  const wrong = WRONG.slice()
  for (let i = wrong.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[wrong[i], wrong[j]] = [wrong[j], wrong[i]]
  }
  const choices = [hhmm(at), ...wrong.slice(0, 3).map((h) => hhmm(at + h * 60))]
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[choices[i], choices[j]] = [choices[j], choices[i]]
  }
  return { id: city.id, answer: hhmm(at), choices }
}

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

// { d: day, n: paid today, right: all-time right } (untrusted when read).
export function loadClock() {
  const out = { d: '', n: 0, right: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(CLOCK_KEY) || 'null')
    if (v && typeof v === 'object') {
      out.d = typeof v.d === 'string' ? v.d.slice(0, 12) : ''
      const n = (x, max) => (Number.isFinite(Number(x)) ? Math.max(0, Math.min(max, Math.floor(Number(x)))) : 0)
      out.n = n(v.n, CLOCK_PAID)
      out.right = n(v.right, 99999)
    }
  } catch {
    // Junk: start over.
  }
  if (out.d !== today()) {
    out.d = today()
    out.n = 0
  }
  return out
}

export function saveClock(v) {
  try {
    localStorage.setItem(CLOCK_KEY, JSON.stringify(v))
  } catch {
    // Not kept.
  }
}

// The bands, offsets, city dots. screen(p) -> [x, y]; k = pixel ratio.
export function drawClock(ctx, screen, k, W, H, opts = {}) {
  const { now = Date.now(), quiz = null, sel = null } = opts
  // The labels sit just above the atlas's bottom bar (labelY, canvas px):
  // the title bar and the box cover the top.
  const ly = opts.labelY ?? H - 40 * k
  const [x0] = screen({ lat: 0, lon: 0 })
  const [x1] = screen({ lat: 0, lon: 360 })
  const ww = x1 - x0
  const u = utcMins(now)
  ctx.save()
  for (const off of [-ww, 0, ww]) {
    for (let n = -12; n <= 12; n++) {
      const west = Math.max(-180, n * 15 - 7.5)
      const east = Math.min(180, n * 15 + 7.5)
      const [a] = screen({ lat: 0, lon: west })
      const [b] = screen({ lat: 0, lon: east })
      const xa = a + off
      const xb = b + off
      if (xb < 0 || xa > W) continue
      ctx.fillStyle = n % 2 ? 'rgba(40, 60, 120, 0.16)' : 'rgba(255, 255, 255, 0.10)'
      ctx.fillRect(xa, 0, xb - xa, H)
      ctx.strokeStyle = 'rgba(40, 30, 20, 0.35)'
      ctx.lineWidth = 1 * k
      ctx.beginPath()
      ctx.moveTo(xa, 0)
      ctx.lineTo(xa, H)
      ctx.stroke()
      // Offset (and, outside the quiz, the time) on top.
      const mid = (xa + xb) / 2
      if (mid < -20 * k || mid > W + 20 * k) continue
      const label = n === 0 ? 'UTC' : `${n > 0 ? '+' : '−'}${Math.abs(n)}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.font = `700 ${11 * k}px system-ui, sans-serif`
      ctx.fillStyle = n === 0 ? '#b0261b' : '#2a1d16'
      const both = !quiz && xb - xa > 26 * k
      const bw = Math.min(xb - xa - 2 * k, 34 * k)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'
      ctx.fillRect(mid - bw / 2, ly - 2 * k, bw, (both ? 28 : 15) * k)
      ctx.fillStyle = n === 0 ? '#b0261b' : '#2a1d16'
      ctx.fillText(label, mid, ly)
      if (both) {
        ctx.font = `600 ${10 * k}px system-ui, sans-serif`
        ctx.fillStyle = '#2a1d16'
        ctx.fillText(hhmm(u + n * 60), mid, ly + 13 * k)
      }
    }
  }
  for (const c of CITIES) {
    const [bx, by] = screen(c)
    for (const off of [-ww, 0, ww]) {
      const x = bx + off
      if (x < -40 * k || x > W + 40 * k) continue
      const asked = quiz && quiz.id === c.id
      const isSel = sel === c.id || asked
      if (isSel) {
        ctx.beginPath()
        ctx.arc(x, by, 12 * k, 0, Math.PI * 2)
        ctx.lineWidth = 3 * k
        ctx.strokeStyle = '#d52b1e'
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.arc(x, by, 4.5 * k, 0, Math.PI * 2)
      ctx.fillStyle = isSel ? '#d52b1e' : '#1f3f99'
      ctx.fill()
      ctx.lineWidth = 1.5 * k
      ctx.strokeStyle = '#fff'
      ctx.stroke()
      // In the quiz only the asked city is named; outside it every city
      // shows its time.
      if (quiz && !asked) continue
      const text = quiz ? `${opts.name(c.id)} ${quiz.picked ? quiz.answer : '?'}` : `${opts.name(c.id)} ${hhmm(cityMins(c, now))}`
      ctx.font = `700 ${11 * k}px system-ui, sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.lineWidth = 3 * k
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.strokeText(text, x + 8 * k, by)
      ctx.fillStyle = '#2a1d16'
      ctx.fillText(text, x + 8 * k, by)
    }
  }
  ctx.restore()
}

// The city nearest canvas point (x, y), or null.
export function cityAt(screen, x, y, k) {
  const [x0] = screen({ lat: 0, lon: 0 })
  const [x1] = screen({ lat: 0, lon: 360 })
  const ww = x1 - x0
  let best = null
  let bestD = TAP_PX * k
  for (const c of CITIES) {
    const [bx, by] = screen(c)
    for (const off of [-ww, 0, ww]) {
      const d = Math.hypot(bx + off - x, by - y)
      if (d < bestD) {
        bestD = d
        best = c
      }
    }
  }
  return best
}
