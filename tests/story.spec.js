// The Gold Fog story (GoldFog.js, GoldFogEntry.js), 2026-12-21: the
// homepage's Story button, the mission list, and Missions 1 and 2 played
// through with the real game objects (steps ticked by moving the player and
// taking zombies down, not by calling the story's own methods).
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

test('Story: the mission list, Missions 1 and 2, the end card', async ({ page }) => {
  test.setTimeout(240000)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-goldfog')
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const until = async (fn, ms = 20000) => {
      const end = performance.now() + ms
      while (performance.now() < end) {
        if (fn()) return true
        await wait(100)
      }
      return false
    }
    // The pop-up: 10 missions, only the first open.
    document.getElementById('story-btn').click()
    const rows = [...document.querySelectorAll('#story-list li')]
    out.tenMissions = rows.length === 10
    out.firstOpen = !rows[0].querySelector('button').disabled && rows[1].querySelector('button').disabled && rows[9].querySelector('button').disabled
    rows[0].querySelector('button').click()
    await until(() => g.buildMode?.survival?.goldFog)
    const s = g.buildMode.survival
    const F = s.goldFog
    out.mode = s.cfg.mode === 'goldFog' && s.cfg.noZombies === true && s._noAnimals === true
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => g.buildMode.renderer.domElement })
    const tm = g.buildMode.tryMode
    const go = (x, z) => {
      tm.pos.set(x, 241, z)
      tm.vel?.set(0, 0, 0)
    }
    const talk = async () => {
      for (let i = 0; i < 8 && document.getElementById('camp-screen'); i++) {
        document.querySelector('#camp-screen .camp-screen-btn')?.click()
        await wait(50)
      }
    }
    const killAll = async () => {
      for (let i = 0; i < 60; i++) {
        for (const z of s.zombies) z.health = 0
        await wait(150)
        if (!F._spawnQ.length && !s.zombies.length) return
      }
    }
    await until(() => document.getElementById('camp-screen'))
    out.introScene = /Nana Rook/.test(document.getElementById('camp-screen').textContent)
    await talk()
    out.goalExit = F.cur.do === 'goto'
    out.fogOn = s.bm.sky.goldFog === 1
    go(-27, 0.5)
    await until(() => F.cur?.do === 'kill' && s.zombies.length > 0)
    const coinsBefore = s.zloot.list.filter((d) => d.item.kind === 'coins').length
    await killAll()
    out.firstCoins = s.zloot.list.filter((d) => d.item.kind === 'coins').length > coinsBefore
    await until(() => F.cur?.do === 'kill' && F.step > 3)
    await killAll()
    await until(() => F.cur?.do === 'goto')
    go(21.5, 0.5)
    await until(() => document.getElementById('camp-screen'))
    await talk()
    await until(() => F.mission === 1, 15000)
    out.mission1Saved = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 1 && s._coinsEarned >= 100
    // Mission 2: three battery zombies, batteries picked up, the switch.
    await until(() => document.getElementById('camp-screen'))
    await talk()
    out.lightsOff = !F.lit
    await until(() => F._list.filter((z) => z.gfBattery).length === 3, 30000)
    for (const z of F._list) if (z.gfBattery) z.health = 0
    await until(() => F._battery.length === 3)
    for (const b of [...F._battery]) {
      go(b.x, b.z)
      await wait(300)
    }
    out.batteries = F._got === 3
    await until(() => F.cur?.do === 'goto')
    go(28.5, 4)
    await until(() => F.lit)
    out.lightsOn = F.lit
    await until(() => document.getElementById('camp-screen'))
    await talk()
    await until(() => s.dead && s._won, 15000)
    out.endCard = /Mission 2 complete/.test(document.getElementById('build-play-over-title').textContent)
    out.againBtn = document.getElementById('build-play-again-btn').textContent === 'Play Again'
    out.saved2 = JSON.parse(localStorage.getItem('gayz-goldfog')).done === 2
    s.stop()
    out.cleaned = !s.goldFog && s.bm.sky.goldFog === 0
    g._exitBuildMode?.()
    // Both missions open in the list now.
    document.getElementById('story-btn').click()
    const after = [...document.querySelectorAll('#story-list li button')]
    out.bothOpen = !after[0].disabled && !after[1].disabled && after[2].disabled
    document.getElementById('story-close-btn').click()
    delete document.pointerLockElement
    localStorage.removeItem('gayz-goldfog')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})
