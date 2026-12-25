// The story's safety nets (StoryMercy.js): lose a mission and zombies hit
// softer the next time; nearly out of bullets and a bullet box lands by you.
import { test, expect } from '@playwright/test'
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
