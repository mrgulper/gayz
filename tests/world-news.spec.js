import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

// Weekly Story + World Outbreak (Twentieth idea list #7/#8, 2026-12-14):
// the World News panel with a fake backend (never live Firestore).
test('World News: vote in the Weekly Story, World Outbreak map, kills and coins', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const store = { votes: {}, outbreak: {}, sent: [] }
    g.__worldNewsBackendForTests = {
      fetchStoryVotes: async (w) => store.votes[w] || { a: 0, b: 0 },
      addStoryVote: async (w, side) => {
        store.votes[w] = store.votes[w] || { a: 0, b: 0 }
        store.votes[w][side]++
      },
      fetchOutbreak: async () => ({ ...store.outbreak }),
      addOutbreakKills: async (season, c, n) => {
        store.sent.push([season, c, n])
        store.outbreak[`c${c}`] = (store.outbreak[`c${c}`] || 0) + n
        return n
      },
    }
    for (const k of ['gayz-story-cache', 'gayz-story-votes', 'gayz-outbreak-cache', 'gayz-outbreak-pending', 'gayz-outbreak-last-send']) localStorage.removeItem(k)
    const { WeeklyStory: Story, WorldOutbreak: Ob, weeks } = g.__worldNewsParts
    const { week, lastWeek } = weeks()

    // Last week's votes pick this week's landmark (ties/no votes = 'a').
    const ch = Story.storyChapter(lastWeek)
    out.defaultA = Story.storyLandmarkFor(week, lastWeek).id === ch.a
    store.votes[lastWeek] = { a: 3, b: 9 }

    // The cards are on the homepage; the panel opens on the Story tab.
    g._renderHomeExtras()
    out.cards = !!document.querySelector('.home-x-story [data-news-open="story"]') && !!document.querySelector('.home-x-outbreak')
    document.querySelector('.home-x-story [data-news-open]').click()
    await wait(300)
    const panel = document.getElementById('world-news-panel')
    out.open = panel.style.display === 'flex' && document.querySelectorAll('[data-story-vote]').length === 2
    out.landmarkB = Story.storyLandmarkFor(week, lastWeek).id === ch.b
    const box = panel.querySelector('.panel-box')
    const size1 = box.getBoundingClientRect()

    // Vote once: counted, the buttons turn into bars, no second vote.
    document.querySelector('[data-story-vote="b"]').click()
    await wait(300)
    out.voted = Story.myStoryVote(week) === 'b' && store.votes[week].b === 1 && !document.querySelector('[data-story-vote]') && !!document.querySelector('.news-choice.mine')
    out.once = (await Story.castStoryVote(week, 'a', g.__worldNewsBackendForTests.addStoryVote)) === false && store.votes[week].a === 0

    // Outbreak tab: same panel size, a map, my country picked.
    document.getElementById('world-news-tab-outbreak').click()
    await wait(200)
    const size2 = box.getBoundingClientRect()
    out.sameSize = Math.abs(size1.width - size2.width) < 1 && Math.abs(size1.height - size2.height) < 1
    const canvas = document.getElementById('outbreak-map')
    out.map = !!canvas && canvas.width === 720

    // Tap Brazil, then fight for it.
    const rc = canvas.getBoundingClientRect()
    canvas.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: rc.left + ((128 * 2) / canvas.width) * rc.width, clientY: rc.top + ((100 * 2) / canvas.height) * rc.height }))
    await wait(100)
    const brazil = 29
    out.picked = g._newsPick === brazil
    document.querySelector(`[data-outbreak-fight="${brazil}"]`).click()
    await wait(100)
    out.fighting = Ob.myOutbreakCountry() === brazil

    // A finished game's kills go to Brazil, then out in one go.
    const season = Ob.outbreakSeason()
    const target = Ob.outbreakTarget(brazil)
    const added = Ob.addOutbreakKills({ kills: target }, { season, country: brazil })
    Ob.noteMyOutbreakPart(g.careerStats, season, brazil, added)
    await Ob.sendOutbreakPending(g.__worldNewsBackendForTests.addOutbreakKills, { force: true, season })
    out.sent = store.outbreak[`c${brazil}`] === target && store.sent.length === 1 && Object.keys(Ob.loadOutbreakPending(season).by).length === 0

    // Cleared -> claim coins once.
    localStorage.removeItem('gayz-outbreak-cache')
    const view = await Ob.getOutbreak(g.__worldNewsBackendForTests.fetchOutbreak)
    g._newsOutbreak = view
    out.cleared = view.cleared >= 1 && view.counts[brazil] >= target
    const coins = g.coins
    g._renderHomeExtras()
    document.querySelector('.home-x-outbreak [data-outbreak-claim]')?.click()
    await wait(100)
    out.claimed = g.coins === coins + Ob.OUTBREAK_COINS && Ob.outbreakClaimable(g.careerStats, view).length === 0

    // Untrusted counts are cleaned.
    const bad = Ob.cleanOutbreakCounts({ c5: -3, c9999: 5, x: 1, c2: '7' })
    out.clean = bad[5] === 0 && bad[2] === 7 && bad.length === Ob.OUTBREAK_COUNTRIES
    panel.querySelector('.panel-close-btn').click()
    out.closed = panel.style.display === 'none'
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// The landmark each story choice builds: real blocks with a loot chest,
// all put back afterwards.
test('Weekly Story landmarks are built near you and put back after', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const bm = s.bm
    // Map 3 is the main map (the city and the open world): a landmark is picked.
    out.picked = !!s.story.landmark?.id
    const { STORY_LANDMARKS } = g.__worldNewsParts.WeeklyStory
    const P = { x: 4300, y: 150, z: 4300 }
    for (let x = -2; x <= 12; x++) for (let z = -2; z <= 12; z++) bm.placeBlock(P.x + x, P.y - 1, P.z + z, 'stone')
    for (const id of STORY_LANDMARKS) {
      s.story.build(id, P.x, P.y, P.z)
      const [cx, cy, cz] = s.story.site.chest.split(',').map(Number)
      out[`${id}Chest`] = bm.getBlockAt(cx, cy, cz) === 'lootchest'
      out[`${id}Beam`] = !!s.story._group
      s.story.clear()
      out[`${id}Gone`] = !bm.getBlockAt(cx, cy, cz) && bm.getBlockAt(P.x + 4, P.y - 1, P.z + 4) === 'stone' && !s.story._group
    }
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})
