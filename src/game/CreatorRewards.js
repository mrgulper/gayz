// Creator gem rewards (2026-12-14, Twentieth idea list #6, with Map of
// the Week). Two ways a map maker earns gems:
// - Map of the Week: the maker of the week's map (HomeExtras.js card)
//   claims MAPWEEK_GEMS once per week from that card.
// - Plays and likes: Community Maps (BuildShare.js) shows the plays and
//   likes on your own shared maps; every PLAYS_PER_GEM plays and every
//   LIKES_PER_GEM likes is a gem, at most WEEK_CAP a week. Your own plays
//   of your own maps aren't counted (BuildShare.openCode).
// Kept in careerStats (ProgressStore.js): creatorGemsPaid (all gems ever
// paid for plays/likes - a running total, so Cloud Save adds devices up),
// creatorWeek + creatorWeekGems (this week's share of WEEK_CAP) and
// mapWeekClaimed (the week the Map of the Week prize was claimed).
import { saveCareerStats, saveShopProgress, _thisWeekStr } from './Game.js'

export const MAPWEEK_GEMS = 100
export const PLAYS_PER_GEM = 10
export const LIKES_PER_GEM = 5
export const WEEK_CAP = 50
// The most of your shared maps that are read (each is one database read).
export const MY_MAPS_MAX = 20

const n0 = (v) => Math.max(0, Math.floor(Number(v) || 0))

// Totals over your shared maps (rows from the database, untrusted).
export function creatorTotals(maps) {
  let plays = 0
  let likes = 0
  for (const m of Array.isArray(maps) ? maps : []) {
    plays += Math.min(n0(m?.plays), 1e6)
    likes += Math.min(n0(m?.likes), 1e6)
  }
  return { plays, likes, earned: Math.floor(plays / PLAYS_PER_GEM) + Math.floor(likes / LIKES_PER_GEM) }
}

// Gems you can claim now for plays and likes.
export function creatorGemsReady(stats, maps, week = _thisWeekStr()) {
  const { earned } = creatorTotals(maps)
  const owed = Math.max(0, earned - n0(stats?.creatorGemsPaid))
  const usedThisWeek = stats?.creatorWeek === week ? n0(stats?.creatorWeekGems) : 0
  return Math.min(owed, Math.max(0, WEEK_CAP - usedThisWeek))
}

function payGems(game, gems) {
  game.gems = (Number(game.gems) || 0) + gems
  saveShopProgress(game)
  saveCareerStats(game.careerStats)
  game._renderCurrencyBar?.()
}

// Pays what's ready; returns the gems paid (0 if none).
export function claimCreatorGems(game, maps) {
  const stats = game?.careerStats
  if (!stats) return 0
  const week = _thisWeekStr()
  const gems = creatorGemsReady(stats, maps, week)
  if (!gems) return 0
  if (stats.creatorWeek !== week) {
    stats.creatorWeek = week
    stats.creatorWeekGems = 0
  }
  stats.creatorGemsPaid = n0(stats.creatorGemsPaid) + gems
  stats.creatorWeekGems = n0(stats.creatorWeekGems) + gems
  payGems(game, gems)
  return gems
}

// The Map of the Week card's pick is yours (signed in as its maker).
export function isMyMapWeek(game, pick) {
  const uid = game?._cloudUid
  return !!(uid && pick && !pick.sample && pick.uid && pick.uid === uid)
}

export function mapWeekPrizeClaimed(game) {
  return game?.careerStats?.mapWeekClaimed === _thisWeekStr()
}

// Pays the Map of the Week prize once a week; returns the gems paid.
export function claimMapWeekPrize(game, pick) {
  if (!isMyMapWeek(game, pick) || mapWeekPrizeClaimed(game)) return 0
  game.careerStats.mapWeekClaimed = _thisWeekStr()
  payGems(game, MAPWEEK_GEMS)
  return MAPWEEK_GEMS
}
