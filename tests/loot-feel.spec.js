// How looting looks and sounds (LootFx.js, LootSounds.js, 2026-12-24):
// levels and beams, one moment for several drops, the banner waits its
// turn, coin streaks, the Jackpot, chests, and the story's quiet version.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

test('Loot feel: beams, banner, coin streak, Jackpot, chests, quiet in the story', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    Object.assign(g.careerStats, { totalRuns: 5, totalKills: 500 })
    g.settings.selectedGameMode = 'classic'
    g.playBtn.click()
    for (let i = 0; i < 600 && !g.buildMode?.survival?.active; i++) await new Promise((res) => setTimeout(res, 100))
    const s = g.buildMode.survival
    if (s._picking) s._pickWeapon('rifle')
    s.onboard?.end?.()
    s._hurtPlayer = () => {}
    const L = s.zloot
    const F = s.lootFx
    const el = document.getElementById('build-play-msg')
    const look = () => `${el.textContent}|${el.classList.contains('loot-big')}`
    const out = {}
    const fresh = () => {
      for (const d of [...L.list]) L._remove(d)
      F.clear()
      s._msgQueue = []
      s._msgLeft = s._bannerLeft = 0
      s._justSaid = null
      el.classList.remove('loot-big')
    }
    const me = s.bodyPos()
    const far = [me.x + 15, me.y + 1, me.z]

    // Coins: no beam. A power-up: a beam, no banner. A gem: both.
    fresh()
    L.spawn({ kind: 'coins', n: 10 }, ...far)
    F.update(0.05)
    out.coins = `${F.shown}|${el.classList.contains('loot-big')}`
    L.spawn({ kind: 'power', id: 'fire' }, ...far)
    F.update(0.05)
    out.power = `${F.shown}|${el.classList.contains('loot-big')}`
    L.spawn({ kind: 'gem', n: 1 }, ...far)
    F.update(0.05)
    out.gem = `${F.shown}|${look()}|${document.getElementById('loot-flash').classList.contains('show')}`
    // Nothing takes the banner's place; it waits in line.
    s._message('later', 2)
    s._lootMessage('sooner', 2)
    out.kept = `${look()}|${s._msgQueue.map((m) => m[0]).join()}`

    // A boss's three drops: one moment.
    fresh()
    L.dropFrom({ x: far[0], y: me.y, z: far[2], boss: true }, () => 0.9)
    F.update(0.05)
    out.boss = `${L.list.length}|${look()}`

    // Something said in the same moment isn't lost.
    fresh()
    s._lootMessage('Lucky', 3)
    L.spawn({ kind: 'gem', n: 1 }, ...far)
    F.update(0.05)
    out.said = `${look()}|${s._msgQueue.map((m) => m[0]).join()}`

    // Coins grabbed quickly count up on one line.
    fresh()
    const earn0 = s._coinsEarned
    for (let i = 0; i < 3; i++) L.collect(L.spawn({ kind: 'coins', n: 10 }, me.x, me.y, me.z))
    out.streak = `${el.textContent}|${s._coinsEarned - earn0}|${F.coinTotal}`
    F.update(3)
    L.collect(L.spawn({ kind: 'coins', n: 10 }, me.x, me.y, me.z))
    out.newStreak = F.coinTotal

    // The Jackpot: only with luck; it comes to me by itself, all of it.
    fresh()
    out.noLuck = L.dropFrom({ x: far[0], y: me.y, z: far[2] }, () => 0.99, () => 0.5).length
    const c0 = s._coinsEarned
    const g0 = L.gems
    const drops = L.dropFrom({ x: far[0], y: me.y, z: far[2] }, () => 0.99, () => 0)
    F.update(0.05)
    out.jackpot = `${drops.length}|${look()}`
    for (let i = 0; i < 200 && L.list.length; i++) L.update(0.05)
    out.jackpotGot = `${L.list.length}|${s._coinsEarned - c0 >= 300}|${L.gems - g0}`
    // Never in the story, party modes or Tower Defense.
    const ok = []
    for (const k of ['goldFog', 'party', 'td', 'raid']) {
      const was = s[k]
      s[k] = {}
      ok.push(L.jackpotOk)
      s[k] = was
    }
    out.jackpotWhere = `${L.jackpotOk}|${ok.join()}`

    // A chest: the best thing inside colours it, and is named.
    fresh()
    F.newChest()
    F.saw(1, 'Bandage')
    F.saw(4, 'Super Gun')
    out.chest = `${F.chest(me.x, me.y, me.z)}|${look()}`
    F.update(0.05)
    out.chestBeam = F.shown
    fresh()
    F.newChest()
    F.saw(1, 'Bandage')
    out.plainChest = `${F.chest(me.x, me.y, me.z)}|${el.classList.contains('loot-big')}`

    // The story: beams, but no banner.
    fresh()
    s._showMessage('hush', 1)
    s.goldFog = {}
    L.spawn({ kind: 'gem', n: 1 }, ...far)
    F.moment(3, 0xffffff, 'x', far)
    F.update(0.05)
    out.story = `${F.shown}|${look()}`
    s.goldFog = null
    F.clear()
    out.cleared = F.marks.length
    return out
  })
  expect(r).toEqual({
    coins: '0|false',
    power: '1|false',
    gem: '2|Gem drop!|true|true',
    kept: 'Gem drop!|true|sooner,later',
    boss: '3|Boss loot!|true',
    said: 'Gem drop!|true|Lucky',
    streak: '+30 coins|30|30',
    newStreak: 10,
    noLuck: 0,
    jackpot: '13|JACKPOT!|true',
    jackpotGot: '0|true|3',
    jackpotWhere: 'true|false,false,false,false',
    chest: '4|Found: Super Gun!|true',
    chestBeam: 1,
    plainChest: '1|false',
    story: '1|hush|false',
    cleared: 0,
  })
})
