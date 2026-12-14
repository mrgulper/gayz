// Weekly Story (Twentieth idea list #7, 2026-12-14): one chapter of a
// story each week, and everyone votes between two choices. The choice that
// wins changes the map for the whole next week: a landmark (StoryWorld.js)
// appears near where every homepage game starts.
//
// Same cheap shape as the World Goal (WorldGoal.js):
// - One Firestore doc per week: storyVotes/{week} = { a, b }. A vote adds
//   exactly 1 to one of them (the rules refuse anything else). Anyone can
//   vote (signed in or not), once per week per device.
// - Reading: one doc read, cached for READ_CACHE_MS. A finished week's
//   count never changes, so last week's answer is read once and kept.
// - The landmark is worked out from last week's votes. No votes (or no
//   answer from the server yet) = the chapter's first choice, so every
//   player still gets the same map.
//
// Kept in localStorage (all small; Cloud Save carries the gayz- keys):
// - gayz-story-votes { "2026-W51": "a" } - my votes, newest 4 weeks.
// - gayz-story-cache { "2026-W51": { a, b, at, final } } - newest 3 weeks.

const VOTES_KEY = 'gayz-story-votes'
const CACHE_KEY = 'gayz-story-cache'
const READ_CACHE_MS = 10 * 60 * 1000
const WEEK_RE = /^\d{4}-W\d{1,2}$/

// The landmarks a choice can build (StoryWorld.js builds them). Each one
// has a name key `story<Id>Name` and an in-game line `story<Id>Here`.
export const STORY_LANDMARKS = ['radio', 'wall', 'crater', 'tower', 'farm', 'camp', 'nest', 'statue']

// The chapters, in order, one per week, then round again. Text keys:
// storyCh<N>Title, storyCh<N>Text, storyCh<N>A, storyCh<N>B.
export const STORY_CHAPTERS = [
  { a: 'radio', b: 'wall' },
  { a: 'crater', b: 'tower' },
  { a: 'farm', b: 'camp' },
  { a: 'nest', b: 'crater' },
  { a: 'statue', b: 'tower' },
  { a: 'wall', b: 'radio' },
  { a: 'camp', b: 'statue' },
  { a: 'tower', b: 'farm' },
]

export function weekNumber(weekStr) {
  const m = /^(\d{4})-W(\d{1,2})$/.exec(String(weekStr || ''))
  return m ? Number(m[1]) * 53 + Number(m[2]) : 0
}

// The chapter of a week: { n (1-based), a, b }.
export function storyChapter(weekStr) {
  const i = weekNumber(weekStr) % STORY_CHAPTERS.length
  return { n: i + 1, ...STORY_CHAPTERS[i] }
}

// 'a' or 'b' from a count (untrusted). Ties and no votes go to 'a'.
export function storyWinner(votes) {
  const a = Math.max(0, Math.floor(Number(votes?.a) || 0))
  const b = Math.max(0, Math.floor(Number(votes?.b) || 0))
  return b > a ? 'b' : 'a'
}

function readJson(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key))
    return v && typeof v === 'object' ? v : {}
  } catch { return {} }
}

function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage full or blocked */ }
}

function newest(obj, n) {
  const weeks = Object.keys(obj).filter((w) => WEEK_RE.test(w)).sort((x, y) => weekNumber(x) - weekNumber(y)).slice(-n)
  return Object.fromEntries(weeks.map((w) => [w, obj[w]]))
}

export function myStoryVote(weekStr) {
  const v = readJson(VOTES_KEY)[weekStr]
  return v === 'a' || v === 'b' ? v : ''
}

function cleanCount(c) {
  if (!c || typeof c !== 'object') return null
  return { a: Math.max(0, Math.floor(Number(c.a) || 0)), b: Math.max(0, Math.floor(Number(c.b) || 0)), at: Number(c.at) || 0, final: !!c.final }
}

// The cached count of a week, or null.
export function cachedStoryVotes(weekStr) {
  return cleanCount(readJson(CACHE_KEY)[weekStr])
}

function putCache(weekStr, count) {
  const cache = readJson(CACHE_KEY)
  cache[weekStr] = count
  writeJson(CACHE_KEY, newest(cache, 3))
}

// A week's count: from the cache when fresh (or final), else one read.
// `fetch(week)` is CloudSync.fetchStoryVotes, or null = cache only.
// `final` = the week is over (its count can't change any more).
export async function getStoryVotes(weekStr, fetch, { final = false, now = Date.now() } = {}) {
  const hit = cachedStoryVotes(weekStr)
  if (hit && (hit.final || (now - hit.at < READ_CACHE_MS && now >= hit.at))) return hit
  if (!fetch) return hit
  try {
    const got = cleanCount(await fetch(weekStr)) || { a: 0, b: 0 }
    const count = { a: got.a, b: got.b, at: now, final }
    putCache(weekStr, count)
    return count
  } catch {
    return hit
  }
}

// The landmark on the map this week (sync, no network): the winner of
// last week's chapter from the cache, or its first choice.
export function storyLandmarkFor(weekStr, lastWeekStr) {
  const ch = storyChapter(lastWeekStr)
  const votes = cachedStoryVotes(lastWeekStr)
  const pick = votes ? storyWinner(votes) : 'a'
  return { id: ch[pick], pick, chapter: ch.n, week: weekStr }
}

// Votes. `send(week, side)` is CloudSync.addStoryVote. Returns true once
// the vote is counted; a vote that fails (offline, rules not pasted yet)
// isn't kept, so the player can try again.
export async function castStoryVote(weekStr, side, send) {
  if (side !== 'a' && side !== 'b') return false
  if (myStoryVote(weekStr)) return false
  try {
    await send(weekStr, side)
  } catch {
    return false
  }
  const votes = readJson(VOTES_KEY)
  votes[weekStr] = side
  writeJson(VOTES_KEY, newest(votes, 4))
  // Count it in the cached number straight away, so the bar moves.
  const hit = cachedStoryVotes(weekStr)
  if (hit) putCache(weekStr, { ...hit, [side]: hit[side] + 1 })
  return true
}

// Percent for each side (whole numbers adding to 100), or null if no votes.
export function storyPercents(votes) {
  const a = Math.max(0, Math.floor(Number(votes?.a) || 0))
  const b = Math.max(0, Math.floor(Number(votes?.b) || 0))
  if (!a && !b) return null
  const pa = Math.round((a / (a + b)) * 100)
  return { a: pa, b: 100 - pa, total: a + b }
}
