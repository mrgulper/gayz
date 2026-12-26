// The story's safety nets (StoryMercy.js): lose a mission and zombies hit
// softer the next time; nearly out of bullets and a bullet box lands by you.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup } from './storySetup.js'

test('Story: softer after each loss, back to normal after a win, bullets when dry', async ({ page }) => {
  test.setTimeout(240000)
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 90000 })
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { start, until, scene, talk } = window.__gf
    const { F, s } = await start(0)
    // (The set-up turns hits off: back on.)
    delete s._hurtPlayer
    const out = {}
    const again = () => {
      F._stopAll('gfFailKeeper')
      F.over = false
      F._startMission()
    }
    const bite = () => {
      s.health = 100
      s._hurtPlayer(20, null, 'boss')
      const n = 100 - s.health
      s.health = 100
      return n
    }
    const full = bite()
    out.normal = F.mercy.hurt === 1 && full > 0
    again()
    const less = F.mercy.hurt
    out.softer = less < 1 && Math.abs(bite() - full * less) < 1.5
    // (Losing it twice over in one try counts once.)
    F.mercy.lost()
    F.mercy.lost()
    for (let i = 0; i < 9; i++) again()
    out.most = F.mercy.hurt >= 0.5 && F.mercy.hurt < less
    F.mercy.won()
    out.back = F.mercy.hurt === 1
    // Bullets.
    await until(scene, 4000)
    await talk()
    F.step = F.steps.findIndex((st) => st.do === 'kill') - 1
    F._next()
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
    for (let i = 0; i < 200 && !s.zombies.length; i++) await wait(100)
    s.mag = 0
    s.reserve = 0
    const boxes = () => s.zloot.list.filter((d) => d.item.kind === 'ammo').length
    const had = boxes()
    for (let i = 0; i < 70; i++) F.mercy.update(0.1)
    out.ready = !F.talking && F.cur.do === 'kill'
    out.box = !had && s.zombies.length > 0 && (boxes() === 1 || s.reserve > 0)
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// The arrow (2026-12-25): Payday's led up alleys with a roof ramp across
// them, the golden jungle's swung back and forth beside the path.
test('Story: the arrows lead round the ramps, and always onwards', async ({ page }) => {
  test.setTimeout(240000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { start, until, scene, talk } = window.__gf
    const out = {}
    const a = await start(23)
    await until(scene, 4000)
    await talk()
    a.F.step = a.F.steps.findIndex((st) => st.do === 'gemrun') - 1
    a.F._next()
    out.runner = await until(() => a.L.runner)
    Object.defineProperty(a.L, '_phase', { configurable: true, get: () => 'north' })
    // Behind the houses, by the alleys at 11 and -45: another alley.
    out.alleys = [[10.5, 1685], [-44.5, 1685], [10.5, 1700], [10.5, 1755]].every(([x, z]) => {
      const g = a.F.guideTarget({ x, y: 241, z })
      return Math.abs(g.x - 11) > 3 && Math.abs(g.x + 45) > 3
    })
    a.s.stop()
    window.__game._exitBuildMode?.()
    const b = await start(24)
    await until(scene, 4000)
    await talk()
    await until(() => b.F.cur?.do === 'pump')
    // Walking where it points, a block at a time: there in the end.
    out.jungle = [[-23.5, 1003.5], [-23.5, 1001.5], [-30.5, 1003.5]].every(([x, z]) => {
      for (let i = 0; i < 60; i++) {
        const g = b.F.guideTarget({ x, y: 241, z })
        const d = Math.hypot(g.x - x, g.z - z)
        if (d < 1 || Math.hypot(b.L.pump.x - x, b.L.pump.z - z) < 4) return true
        x += (g.x - x) / d
        z += (g.z - z) / d
      }
      return false
    })
    b.s.stop()
    window.__game._exitBuildMode?.()
    // The mall: hopping beside an escalator, its foot; on its steps, the top.
    const c = await start(32)
    await until(scene, 4000)
    await talk()
    c.F.step = c.F.steps.findIndex((st) => st.do === 'goto' && st.up > 20) - 1
    c.F._next()
    const way = (y, z) => c.F.guideTarget({ x: -18, y, z }).x
    out.beside = way(259, 2102.4) === -17 && way(259.6, 2102.4) === -17
    out.steps = way(259.6, 2100.5) < -25
    // No hole in the floor at the top of any of them.
    out.tops = [[31, 6], [-31, 12], [31, 18], [-31, 24]].every(([x, y]) => [-1, 0, 1].every((dz) => c.F.s.bm.getBlockAt(x, 240 + y, 2100 + dz)))
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})
