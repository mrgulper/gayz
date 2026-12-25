import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { mergeSaves } from '../src/game/CloudMerge.js'

// A save made by a newer version of the game (an update that was taken back)
// must keep what this version has never heard of (KeepUnknown.js).
const NEWER = {
  'gayz-shop-progress': { coins: 100, gems: 5, rubies: 77, moonHats: { big: 2 } },
  'gayz-meta-progress': { legacyPoints: 40, tree: ['skill_from_later'], prestigeLevel: 1, ringSlotsBought: 2, comets: 3 },
  'gayz-career-stats': { totalKills: 9, totalRuns: 2, xp: 50, sharksFed: 6 },
  'gayz-best-stats': { bestNight: 4, bestDive: 12 },
  'gayz-login-streak': { streak: 3, superDays: 1 },
  'gayz-ring-bag': { 'moonrock:epic': 2 },
  'gayz-ring-book': { 'moonrock:epic': 1 },
  'gayz-cards-v1': { c: { shambler: 2, moonking: 1 }, d: [], w: { moonbot: 4 }, foil: { moonking: 1 } },
}

// The save files run without a browser too, on a pretend storage.
async function stores(data) {
  const kept = new Map(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)]))
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) }
  const [P, M, R, C, S] = await Promise.all(['ProgressStore', 'MetaProgress', 'RingItems', 'ZombieCards', 'SeasonPassCore'].map((f) => import(`../src/game/${f}.js`)))
  return { P, M, R, C, S, kept, got: (k) => JSON.parse(kept.get(k)) }
}
test.afterEach(() => { delete globalThis.localStorage })

test('saving keeps things only a newer version knows', async () => {
  const { P, M, R, C, got } = await stores(NEWER)
  P.saveShopProgress({ ...P.loadShopProgress(), coins: 130 })
  expect(got('gayz-shop-progress')).toMatchObject({ coins: 130, gems: 5, rubies: 77, moonHats: { big: 2 } })
  P.saveCareerStats({ ...P.loadCareerStats(), totalKills: 10 })
  expect(got('gayz-career-stats')).toMatchObject({ totalKills: 10, xp: 50, sharksFed: 6 })
  P.saveBestStats(P.loadBestStats())
  expect(got('gayz-best-stats')).toEqual({ bestWave: 4, bestKills: 0, bestKillStreak: 0, bestKillStreakDate: null, bestDive: 12 })
  P.saveLoginStreak({ ...P.loadLoginStreak(), streak: 4 })
  expect(got('gayz-login-streak')).toMatchObject({ streak: 4, superDays: 1 })
  R.addToBag(R.STARTERS[0], 1)
  expect(got('gayz-ring-bag')).toEqual({ [R.STARTERS[0]]: 1, 'moonrock:epic': 2 })
  expect(got('gayz-ring-book')).toMatchObject({ 'moonrock:epic': 1, [R.STARTERS[0]]: 1 })
  C.saveCards(C.loadCards())
  expect(got('gayz-cards-v1')).toMatchObject({ c: { shambler: 2, moonking: 1 }, w: { moonbot: 4 }, foil: { moonking: 1 } })
  const meta = M.loadMetaProgress()
  M.saveMetaProgress(meta)
  M.saveMetaProgress(meta)
  expect(got('gayz-meta-progress')).toMatchObject({ legacyPoints: 40, tree: ['skill_from_later'], comets: 3, ringSlotsBought: 2 })
  // This version never uses them itself.
  expect([...meta.purchased]).toEqual([])
  expect(R.loadBag()['moonrock:epic']).toBeUndefined()
})

test('things that are really gone stay gone', async () => {
  const { P, M, R, S, kept, got } = await stores({ ...NEWER, 'gayz-season-pass': { season: '2026-01', xp: 5, claimed: [], badges: [], gold: 1 } })
  // The last one of an item this version knows.
  const key = R.STARTERS[0]
  R.addToBag(key, 1)
  const bag = R.loadBag()
  delete bag[key]
  R.saveBag(bag)
  expect(got('gayz-ring-bag')).toEqual({ 'moonrock:epic': 2 })
  // A prestige empties the whole skill tree.
  const meta = M.loadMetaProgress()
  meta.prestigeLevel++
  M.saveMetaProgress(meta)
  expect(got('gayz-meta-progress')).toMatchObject({ tree: [], prestigeLevel: 2, comets: 3 })
  // The season pass: kept inside its month, never into the next.
  S.saveSeason({ season: '2026-01', xp: 7, claimed: [], badges: [] })
  expect(got(S.SEASON_KEY)).toMatchObject({ xp: 7, gold: 1 })
  S.saveSeason({ season: '2026-02', xp: 0, claimed: [], badges: [] })
  expect(got(S.SEASON_KEY)).toEqual({ season: '2026-02', xp: 0, claimed: [], badges: [] })
  // A wiped save has nothing to carry, and a broken one never stops saving.
  kept.clear()
  P.saveShopProgress({ ...P.loadShopProgress(), coins: 1 })
  expect(got('gayz-shop-progress').rubies).toBeUndefined()
  for (const bad of ['{oops', 'null', '[1]', '5', '{"__proto__":{"x":1}}']) {
    kept.set('gayz-shop-progress', bad)
    P.saveShopProgress({ ...P.loadShopProgress(), coins: 2 })
    expect(got('gayz-shop-progress').coins).toBe(2)
    expect(Object.keys(got('gayz-shop-progress'))).toHaveLength(8)
  }
})

test('playing on an older version doesn\'t delete them from Cloud Save', async () => {
  const { P, kept } = await stores(NEWER)
  const cloud = Object.fromEntries(kept)
  P.saveShopProgress({ ...P.loadShopProgress(), coins: 130 })
  const merged = JSON.parse(mergeSaves(cloud, Object.fromEntries(kept), cloud, true)['gayz-shop-progress'])
  expect(merged).toMatchObject({ coins: 130, rubies: 77, moonHats: { big: 2 } })
})

test('the real game: open a newer save, earn coins, reload', async ({ page }) => {
  await page.addInitScript((save) => {
    if (localStorage.getItem('newer-save-put')) return
    localStorage.setItem('newer-save-put', '1')
    for (const [k, v] of Object.entries(save)) localStorage.setItem(k, JSON.stringify(v))
  }, NEWER)
  await gotoAndWaitForGame(page)
  await page.evaluate(() => { window.__game.coins += 30 })
  await page.reload()
  await page.waitForFunction(() => window.__game?.coins >= 130)
  const r = await page.evaluate(() => Object.fromEntries(['shop-progress', 'career-stats', 'login-streak', 'meta-progress'].map((k) => [k, JSON.parse(localStorage.getItem(`gayz-${k}`))])))
  expect(r['shop-progress']).toMatchObject({ rubies: 77, moonHats: { big: 2 } })
  expect(r['career-stats']).toMatchObject({ sharksFed: 6 })
  expect(r['login-streak']).toMatchObject({ superDays: 1 })
  expect(r['meta-progress']).toMatchObject({ tree: ['skill_from_later'], comets: 3 })
})
