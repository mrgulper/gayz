// Food Atlas (Eighteenth idea list #4, 2026-12-07): a History Atlas layer
// (AtlasLearn.js, class fooding). 24 famous dishes sit on the country they
// come from; tap one (or "Next") for where it comes from (i18n fdName_<id>,
// fdFrom_<id> = the country, fdS_<id> = the story). The first read of each
// pays FOOD_COINS; reading all = the Food Critic achievement.
//
// "Which country is this dish from?": a dish + 4 countries. Right =
// FOOD_QUIZ_COINS, paid for the first FOOD_PAID right answers a day.
// Kept on this device (FOOD_KEY read ids, FOOD_QUIZ_KEY { d, n, right }).
//
// Each spot is a rough middle of the country. Markers are two-colour
// badges like the Animal Atlas (Animals.js drawBadges). Not the Zombie
// Diner or the Cooking Contest - this is just learning. Every number is a
// guess.
import { drawBadges, badgeAt } from './Animals.js'

export const FOOD_KEY = 'gayz-foods-v1'
export const FOOD_QUIZ_KEY = 'gayz-food-quiz-v1'
export const FOOD_COINS = 2
export const FOOD_QUIZ_COINS = 2
export const FOOD_PAID = 10 // right answers paid a day

export const FOODS = [
  { id: 'sushi', color: '#f4f0e6', dark: '#d84a3a', lat: 36, lon: 138.5 },
  { id: 'dumplings', color: '#f2ead8', dark: '#b8862e', lat: 35, lon: 113 },
  { id: 'kimchi', color: '#e0402c', dark: '#7a1e14', lat: 36.5, lon: 127.8 },
  { id: 'pho', color: '#e8c890', dark: '#4e8a3a', lat: 16, lon: 106.5 },
  { id: 'padthai', color: '#e8a040', dark: '#7a4a18', lat: 15.5, lon: 101 },
  { id: 'biryani', color: '#f0b030', dark: '#8a5018', lat: 22, lon: 79 },
  { id: 'kebab', color: '#b8662e', dark: '#5a2c10', lat: 39, lon: 35 },
  { id: 'moussaka', color: '#d8a050', dark: '#6a3a20', lat: 39.3, lon: 22 },
  { id: 'pizza', color: '#e84a30', dark: '#f4d890', lat: 42.5, lon: 12.5 },
  { id: 'croissant', color: '#e8b060', dark: '#9a5a20', lat: 46.5, lon: 2.5 },
  { id: 'paella', color: '#f0c030', dark: '#c84a2a', lat: 40, lon: -3.7 },
  { id: 'fishchips', color: '#e8c068', dark: '#3a6aa8', lat: 52.5, lon: -1.5 },
  { id: 'pierogi', color: '#f4ecd8', dark: '#a8783a', lat: 52, lon: 19.5 },
  { id: 'goulash', color: '#b8361e', dark: '#5a1a0e', lat: 47.2, lon: 19.5 },
  { id: 'tagine', color: '#c8743a', dark: '#5a2e14', lat: 31.8, lon: -6.5 },
  { id: 'jollof', color: '#e85a28', dark: '#8a2a10', lat: 14.5, lon: -14.5 },
  { id: 'injera', color: '#d8c8a8', dark: '#7a5a38', lat: 9, lon: 39.5 },
  { id: 'hamburger', color: '#c8843a', dark: '#5a8a2a', lat: 39, lon: -98 },
  { id: 'poutine', color: '#f0c868', dark: '#6a3a1a', lat: 52, lon: -73 },
  { id: 'tacos', color: '#f0d070', dark: '#3a8a3a', lat: 23.5, lon: -102 },
  { id: 'ceviche', color: '#f4f0e0', dark: '#e8a030', lat: -9.5, lon: -75 },
  { id: 'feijoada', color: '#3a2a2a', dark: '#f4f0e6', lat: -12, lon: -48 },
  { id: 'asado', color: '#a84a2a', dark: '#3a1a0e', lat: -34.5, lon: -64 },
  { id: 'meatpie', color: '#d8a050', dark: '#c8361e', lat: -25, lon: 134 },
]
export const FOOD_BY_ID = new Map(FOODS.map((f) => [f.id, f]))

export function drawFoods(ctx, screen, k, W, read, sel, name = (id) => id) {
  drawBadges(ctx, screen, k, W, FOODS, read, sel, name)
}

export function foodAt(screen, x, y, k) {
  return badgeAt(FOODS, screen, x, y, k)
}

// A question: { id, choices: [4 dish ids, one is the answer] } (the
// buttons show each dish's country). avoid = last question's id.
export function foodQuestion(rand = Math.random, avoid = null) {
  const pool = FOODS.filter((f) => f.id !== avoid)
  const dish = pool[Math.floor(rand() * pool.length)]
  const others = FOODS.filter((f) => f.id !== dish.id)
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[others[i], others[j]] = [others[j], others[i]]
  }
  const choices = [dish.id, ...others.slice(0, 3).map((f) => f.id)]
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[choices[i], choices[j]] = [choices[j], choices[i]]
  }
  return { id: dish.id, choices }
}

const today = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

// { d, n (paid today), right (all time) }. Untrusted when read.
export function loadFoodQuiz() {
  const out = { d: '', n: 0, right: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(FOOD_QUIZ_KEY) || 'null')
    if (v && typeof v === 'object') {
      out.d = typeof v.d === 'string' ? v.d.slice(0, 12) : ''
      const n = (x, max) => (Number.isFinite(Number(x)) ? Math.max(0, Math.min(max, Math.floor(Number(x)))) : 0)
      out.n = n(v.n, FOOD_PAID)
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

export function saveFoodQuiz(v) {
  try {
    localStorage.setItem(FOOD_QUIZ_KEY, JSON.stringify({ d: v.d, n: v.n, right: v.right }))
  } catch {
    // Not kept.
  }
}
