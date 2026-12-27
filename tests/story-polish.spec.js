// The polish list of 2026-12-26: story tips, camp stands under the story,
// zombies at arm's length, name tags up close, the Story pop-up's X.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup } from './storySetup.js'

test('the story: every step has real tip words, no camp stands, zombies keep off your face', async ({ page }) => {
  test.setTimeout(300000)
  await page.setViewportSize({ width: 960, height: 540 })
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 49 }))
    document.getElementById('story-btn').click()
    const x = document.getElementById('story-close-btn')
    out.x = x.classList.contains('panel-close-btn') && !!x.getAttribute('aria-label')
    x.click()
    out.shut = !document.getElementById('story-modal').classList.contains('open')

    g._goldFogNext = { mission: 2, part: 0 }
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    for (let i = 0; i < 1200 && !(s.goldFog && s.camp); i++) await wait(50)
    const F = s.goldFog
    for (let i = 0; i < 300 && !F.cur?.goal; i++) {
      document.querySelector('#camp-screen .camp-screen-btn')?.click()
      await wait(50)
    }
    s._hurtPlayer = () => {}

    // Use, right over the camp's own people: nothing of the camp's answers.
    const tm = s.bm.tryMode
    const home = { ...tm.pos }
    const npc = s.camp.npcs[0]
    if (npc) tm.pos.set(npc.x, home.y, npc.z)
    out.campUse = s.camp.use()
    tm.pos.set(home.x, home.y, home.z)

    // Every step with a goal, stuck for a long time: words, never a code name.
    const G = F.guide
    const at = [F.mission, F.step]
    const raw = []
    const none = new Set()
    out.steps = 0
    for (let m = 0; m < 50; m++) {
      F.mission = m
      F.steps.forEach((st, i) => {
        if (!st.goal) return
        out.steps++
        F.step = i
        document.getElementById('pill-gftip')?.classList.remove('on')
        G._tipLeft = 0
        G.update(0.01, { x: 0, y: 0, z: 0 })
        G._stuck = 99
        G.update(0.01, { x: 0, y: 0, z: 0 })
        const p = document.getElementById('pill-gftip')
        if (!p?.classList.contains('on')) none.add(st.do)
        else if (/gfTip/.test(p.textContent)) raw.push(`${m + 1}:${st.do}`)
      })
    }
    ;[F.mission, F.step] = at
    G.step()
    out.raw = raw
    out.none = [...none].sort()

    // A crowd put right on top of you gets back to arm's length.
    const B = s.B
    s.spawnZombie?.()
    for (let i = 0; i < 100 && !s.zombies.length; i++) await wait(50)
    const p = tm.pos
    const z = s.zombies[0]
    out.hadZombie = !!z
    if (z) {
      z.rise = 0
      z.x = p.x + 0.2
      z.y = p.y
      z.z = p.z
      for (let i = 0; i < 80; i++) s._updateZombie(z, 1 / 60, { x: p.x, y: p.y, z: p.z, hurt: () => {} }, 2)
      out.off = Math.hypot(z.x - p.x, z.z - p.z)

      // Its tag right in front of the camera looks no bigger than 5 blocks away.
      const cam = s.bm.camera
      const wide = (d) => {
        z.group.position.set(cam.position.x + d * B, cam.position.y - z.tag.position.y, cam.position.z)
        z.group.updateMatrixWorld(true)
        cam.updateMatrixWorld(true)
        z.tag.onBeforeRender(null, null, cam)
        z.tag.onBeforeRender(null, null, cam)
        const e = z.tag.matrixWorld.elements
        return Math.hypot(e[0], e[1], e[2]) / (d * B)
      }
      out.tagNear = wide(1) / wide(5)
      out.tagFar = wide(8) < wide(5)
    }
    s.stop()
    delete document.pointerLockElement
    localStorage.removeItem('gayz-goldfog')
    return out
  })
  expect(r.x).toBe(true)
  expect(r.shut).toBe(true)
  expect(r.campUse).toBe(false)
  expect(r.steps).toBeGreaterThan(400)
  expect(r.raw).toEqual([])
  // Only the steps where there's nothing to do but watch.
  expect(r.none).toEqual(['arrive', 'black', 'blaze', 'close', 'fall', 'gulp', 'look', 'reveal', 'still', 'wake', 'wreck'])
  expect(r.hadZombie).toBe(true)
  expect(r.off).toBeGreaterThan(0.9)
  expect(r.off).toBeLessThan(1.3)
  expect(r.tagNear).toBeCloseTo(1, 1)
  expect(r.tagFar).toBe(true)
})
