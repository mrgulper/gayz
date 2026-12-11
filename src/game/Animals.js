// Animal Atlas (Seventeenth idea list #5, 2026-12-07): a History Atlas
// layer (HistoryAtlas.js, class animaling). 20 real animals sit where they
// live in the wild; tap one (or "Next") for a fact (i18n anName_<id>,
// anS_<id>). The first read of each pays ANIMAL_COINS; reading all =
// the Zoologist achievement. Kept on this device (ANIMAL_KEY).
//
// Each spot is one well-known home (a rough middle), not a full range map.
// Each marker is a round badge in the animal's own two colours with the
// first letter of its name (no emoji in this game's look).
export const ANIMAL_KEY = 'gayz-animals-v1'
export const ANIMAL_COINS = 2
export const TAP_PX = 22

export const ANIMALS = [
  { id: 'panda', color: '#f4f4f4', dark: '#222', lat: 31, lon: 103.5 },
  { id: 'tiger', color: '#f08a24', dark: '#222', lat: 22, lon: 89 },
  { id: 'snowleopard', color: '#d8d8d0', dark: '#555', lat: 36, lon: 77 },
  { id: 'orangutan', color: '#c4622a', dark: '#6a2e10', lat: 1, lon: 114 },
  { id: 'komodo', color: '#7a7a52', dark: '#3e3e28', lat: -8.6, lon: 119.5 },
  { id: 'kangaroo', color: '#c8915a', dark: '#7a4f28', lat: -25, lon: 134 },
  { id: 'koala', color: '#a8a8a8', dark: '#444', lat: -30, lon: 152 },
  { id: 'kiwi', color: '#8a6a44', dark: '#3e2c18', lat: -39, lon: 175.5 },
  { id: 'penguin', color: '#f4f4f4', dark: '#1c1c28', lat: -66, lon: -62 },
  { id: 'polarbear', color: '#f6f4ea', dark: '#9a9a90', lat: 74, lon: -95 },
  { id: 'bison', color: '#6a4428', dark: '#2e1c10', lat: 44.6, lon: -110.5 },
  { id: 'sloth', color: '#a08a6a', dark: '#4e8040', lat: -4, lon: -63 },
  { id: 'llama', color: '#f0e6d0', dark: '#9a7a50', lat: -17, lon: -68.5 },
  { id: 'tortoise', color: '#6a7a4a', dark: '#3a3018', lat: -0.7, lon: -90.5 },
  { id: 'lion', color: '#e0a840', dark: '#8a5418', lat: -2.3, lon: 34.8 },
  { id: 'giraffe', color: '#f0c060', dark: '#9a5a20', lat: 5, lon: 38 },
  { id: 'elephant', color: '#9a9a9a', dark: '#555', lat: -19, lon: 23.5 },
  { id: 'gorilla', color: '#3a3a3a', dark: '#111', lat: -1.4, lon: 29.6 },
  { id: 'lemur', color: '#bfbfbf', dark: '#222', lat: -20, lon: 46.8 },
  { id: 'camel', color: '#d8a868', dark: '#8a6030', lat: 24, lon: 10 },
]
export const ANIMAL_BY_ID = new Map(ANIMALS.map((a) => [a.id, a]))

// Draws the animals. screen({lat, lon}) -> [x, y]; W = canvas width
// (copies one world-width to each side so the map wraps); sel = id.
export function drawAnimals(ctx, screen, k, W, read, sel, name = (id) => id) {
  drawBadges(ctx, screen, k, W, ANIMALS, read, sel, name)
}

// Any list of { id, color, dark, lat, lon } as two-colour badges (also the
// Food Atlas, Foods.js).
export function drawBadges(ctx, screen, k, W, list, read, sel, name = (id) => id) {
  const [x0] = screen({ lat: 0, lon: 0 })
  const [x1] = screen({ lat: 0, lon: 360 })
  const ww = x1 - x0
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const a of list) {
    const [bx, by] = screen(a)
    for (const off of [-ww, 0, ww]) {
      const x = bx + off
      if (x < -24 * k || x > W + 24 * k) continue
      drawAnimal(ctx, a, x, by, k, read.has(a.id), a.id === sel, initial(name(a.id)))
    }
  }
  ctx.restore()
}

// The first letter of a (translated) name.
export const initial = (n) => [...String(n)][0]?.toUpperCase() || '?'

function drawAnimal(ctx, a, x, y, k, isRead, isSel, letter) {
  const s = (isSel ? 1.4 : 1) * k
  const r = 13 * s
  // Top half the animal's main colour, bottom half its dark colour.
  ctx.beginPath()
  ctx.arc(x, y, r, Math.PI, 0)
  ctx.closePath()
  ctx.fillStyle = a.color
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI)
  ctx.closePath()
  ctx.fillStyle = a.dark
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.lineWidth = (isSel ? 3.5 : 2.5) * k
  ctx.strokeStyle = isSel ? '#ffd24a' : isRead ? '#4caf50' : '#fff'
  ctx.stroke()
  ctx.font = `800 ${Math.round(14 * s)}px system-ui, sans-serif`
  ctx.lineWidth = 3 * k
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)'
  ctx.strokeText(letter, x, y + 1 * s)
  ctx.fillStyle = '#fff'
  ctx.fillText(letter, x, y + 1 * s)
  // A little tick once read.
  if (isRead && !isSel) {
    ctx.beginPath()
    ctx.arc(x + r * 0.75, y - r * 0.75, 5 * k, 0, Math.PI * 2)
    ctx.fillStyle = '#4caf50'
    ctx.fill()
  }
}

// The nearest animal to canvas point (x, y) within TAP_PX * k, or null.
export function animalAt(screen, x, y, k) {
  return badgeAt(ANIMALS, screen, x, y, k)
}

export function badgeAt(list, screen, x, y, k) {
  const [x0] = screen({ lat: 0, lon: 0 })
  const [x1] = screen({ lat: 0, lon: 360 })
  const ww = x1 - x0
  let best = null
  let bestD = TAP_PX * k
  for (const a of list) {
    const [bx, by] = screen(a)
    for (const off of [-ww, 0, ww]) {
      const d = Math.hypot(bx + off - x, by - y)
      if (d < bestD) {
        bestD = d
        best = a
      }
    }
  }
  return best
}
