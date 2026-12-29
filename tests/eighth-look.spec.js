import { test, expect } from '@playwright/test'
import { STRINGS, loadAllLanguages, touchWords } from '../src/game/i18n.js'

// The eighth polish look (2026-12-28): menus with a controller, camp stands
// from far above, the weekly landmark, busy hands, Player 2's camera and a
// phone's hints.
const start = async (page, mode = 'classic', before = '') => {
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 60000 })
  await page.evaluate(([mode, before]) => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    Object.assign(g.settings, { selectedGameMode: mode, masterVolume: 0, sfxVolume: 0 })
    if (before) g._couchNext = before
    g._enterBuildMode({ map: 'map3', play: true })
  }, [mode, before])
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 90000 })
}

test('a controller alone picks a gun, pauses, shops and moves things in the bag', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('gayz-career-stats', JSON.stringify({ totalKills: 3000, totalRuns: 40 }))
    const pad = { id: 'Xbox', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true })
    // One press: the menus and the game each see it go down and up.
    window.__press = (...list) => {
      const g = window.__game
      const frame = () => g._tick(performance.now())
      for (const i of list) {
        pad.buttons[i] = { pressed: true, value: 1 }
        frame()
        pad.buttons[i] = { pressed: false, value: 0 }
        frame()
      }
    }
  })
  await start(page)
  const r = await page.evaluate(() => {
    const g = window.__game
    g.__testNoDraw = true
    g._fpsCapMinFrameMs = 0
    const b = g.buildMode
    const s = b.survival
    const out = { picking: !!s._picking }
    window.__press(13, 0)
    out.picked = !s._picking
    window.__press(9)
    out.paused = b.menuOpen
    window.__press(1)
    out.resumed = !b.menuOpen
    window.__press(15)
    out.shop = s.shop.panelOpen
    const tab = s.shop.tab
    window.__press(5)
    out.otherTab = s.shop.tab !== tab
    window.__press(1)
    out.shopShut = !s.shop.panelOpen
    s.inv.grid.fill(null)
    window.__press(8)
    out.bag = b.pickerOpen
    const at = () => {
      const q = document.getElementById('pad-ring').getBoundingClientRect()
      return document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)?.closest('.inv-slot')
    }
    window.__press(13)
    for (let i = 0; i < 40 && !(at()?.dataset.where === 'hotbar' && at().dataset.i === '0'); i++) window.__press(!at() ? 15 : at().dataset.where !== 'hotbar' ? 13 : 14)
    const id = s.inv.hotbar[0]?.id
    window.__press(0)
    out.carrying = !!s.inv._drag
    window.__press(12, 0)
    // (A snowball picked up right then may take the empty slot.)
    out.moved = s.inv.hotbar[0]?.id !== id && s.inv.grid.some((x) => x?.id === id)
    window.__press(1)
    out.bagShut = !b.pickerOpen
    // The press that shut a menu isn't also a jump, crouch or shot.
    out.noKeys = b._keys.size
    return out
  })
  expect(r).toEqual({ picking: true, picked: true, paused: true, resumed: true, shop: true, otherTab: true, shopShut: true, bag: true, carrying: true, moved: true, bagShut: true, noKeys: 0 })
})

test('far above the camp its stands are quiet, and hands are empty in a boat or the hammock', async ({ page }) => {
  await start(page)
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    if (s._picking) s._pickWeapon('rifle')
    const b = s.bm
    const tm = b.tryMode
    b.update(0.016)
    const c = s.camp
    const at = (y) => {
      const k = c.jukebox.spot
      for (let a = 0; a < 8; a++) {
        tm.pos.set(k.x + Math.sin(a * 0.785) * 1.2, y, k.z + Math.cos(a * 0.785) * 1.2)
        b._yaw = a * 0.785
        c.update(0.001)
        if (c._prompt.style.display !== 'none') return true
      }
      return false
    }
    const out = { ground: at(0.05), sky: at(241), skyUse: c.use() }
    tm.pos.set(c.jukebox.spot.x, 0.05, c.jukebox.spot.z)
    c.boats.visit()
    const mag = s.mag
    s._nextShotAt = 0
    tm.fire()
    out.boatShot = mag - s.mag
    c.boats.leave()
    s._nextShotAt = 0
    tm.fire()
    out.landShot = mag - s.mag
    s.story.begin()
    out.classic = !!s.story.landmark
    const mode = s.cfg.mode
    out.others = ['horde', 'takeBack', 'worldMap', 'infection', 'zombieBoss'].filter((m) => { s.cfg.mode = m; s.story.begin(); return !!s.story.landmark })
    s.cfg.mode = mode
    return out
  })
  expect(r).toEqual({ ground: true, sky: false, skyUse: false, boatShot: 0, landShot: 1, classic: true, others: [] })
})

test("Player 2's camera stops in front of a camp stand behind them", async ({ page }) => {
  await start(page, 'classic', 'equal')
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    s.bm.update(0.016)
    const c = s.couch
    const k = s.camp.jukebox
    k.group.updateMatrixWorld(true)
    const B = s.B
    // Their back to it, a block away: the middle of the stand is behind them.
    const x = k.group.position.x / B
    const z = k.group.position.z / B
    const dir = c.camera.position.clone().set(0, 0, 1)
    const eye = dir.clone().set(x, 0.5, z - 2)
    return { hit: c._standDistance(eye, dir, 3), miss: c._standDistance(eye, dir.clone().set(0, 1, 0), 3) }
  })
  expect(r.hit).toBeLessThan(2.1)
  expect(r.miss).toBe(3)
})

test("a phone's hints name the buttons on screen, never a key", async () => {
  await loadAllLanguages()
  expect(touchWords(STRINGS.en.wheelPrompt, 'en')).toBe('Tap Use to spin the Lucky Wheel')
  expect(touchWords(STRINGS.en.hmkGetUp, 'en')).toBe('Resting... tap Jump or Use to get up')
  expect(touchWords(STRINGS.es.wheelPrompt, 'es')).toBe('Toca Interactuar para girar la Rueda de la Suerte')
  expect(touchWords(STRINGS.zh.wheelPrompt, 'zh')).toBe('点“互动”转动幸运转盘')
  const bad = []
  for (const lang of ['en', 'es', 'hi', 'zh']) {
    for (const [key, own] of Object.entries(STRINGS[lang])) {
      if (typeof own !== 'string' || !/\{key:(use|shop)\}/.test(own)) continue
      const said = STRINGS[lang][`${key}Touch`] ?? touchWords(own, lang)
      if (/\{key:(use|shop)\}|\bpress \W*\{|right-click|\bpulsa \W*(\{|Tienda)|\bpress \W*Shop|clic derecho|राइट-क्लिक|右键/i.test(said)) bad.push(`${lang} ${key}: ${said}`)
    }
  }
  expect(bad).toEqual([])
})
