// You Are the Horde (HordeMode.js, 2026-12-25): you're a zombie, bitten people
// join you, guards shoot back, ten streets and the General.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

async function startHorde(page) {
  await page.evaluate(async () => {
    const g = window.__game
    g.__testNoDraw = true // (the game runs, the picture doesn't: CI draws 2-3 a second)
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-play-saved-run')
    localStorage.removeItem('gayz-horde')
    document.getElementById('game-mode-horde').click()
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 600 && !s.horde?.ready; i++) await new Promise((res) => setTimeout(res, 100))
    // From here on the test steps the horde itself.
    const h = s.horde
    h.step = h.update.bind(h)
    h.update = () => {}
    h._endIn = 0
    window.__h = h
    // Somebody standing right in front of me.
    window.__front = (kind, extra = {}) => {
      const me = s.bodyPos()
      const at = { x: me.x - Math.sin(s.bm._yaw) * 1.4, y: me.y, z: me.z - Math.cos(s.bm._yaw) * 1.4 }
      const f = h._body(kind, at, { street: 'camp', hp: 1, look: 1, puff: 5, gap: 99, ...extra })
      h.folk.push(f)
      return f
    }
  })
}

test('the horde: no gun, bite people, they get up as yours, a street is won', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startHorde(page)
  const r = await page.evaluate(() => {
    const h = window.__h
    const s = h.s
    const S = h.constructor
    const out = { mode: s.cfg.mode, noWaves: s.cfg.noZombies, view: s.bm.tryMode.view, beams: h.beams.size, camp: !!s.camp, wall: s._protects(0, 0, 0) }
    out.hud = document.getElementById('build-play-wave-text').textContent
    // No bag: its bar is gone, and the bag key can't open one nobody sees.
    out.bar = getComputedStyle(document.getElementById('build-hotbar')).display
    s.bm.togglePicker()
    out.bag = s.bm.pickerOpen
    // ...nor the shop, the drone or a car.
    for (const k of ['KeyB', 'KeyL', 'KeyR', 'KeyQ']) s.onKeyDown(k)
    out.shop = !!s.shop?.panelOpen
    out.drone = !!s.drone?.active
    out.use = s.bm._tryUseFromCamera()
    out.kart = s._kartParked
    // Every street has room for its people.
    out.small = S.STREETS.filter((q) => h._cells(q.id).length < 60).map((q) => q.id)
    // The fire button bites, and never shoots.
    h._stepStreets = () => {}
    h.cur = 'camp'
    const st = h.streets.get('camp')
    out.start = [st.people, st.guards]
    window.__front('person')
    h._t = 5
    out.shot = s._tryFire?.() ?? h.bite()
    out.bitten = h.bitten
    out.falling = h.turning.length
    for (let i = 0; i < 40; i++) h.step(0.05)
    out.mine = [h.list.length, h.list[0]?.look, st.people]
    out.hud2 = document.getElementById('build-play-wave-text').textContent
    // Too far away: nothing.
    const far = window.__front('person')
    far.x += 9
    h._t += 5
    h.bite()
    out.missed = far.hp
    h.folk = []
    // The howl, then its wait.
    out.howl = [h.howl(), h.howl(), h.howlShare() > 0.9]
    // The last one of a street.
    const coins = s._coinsEarned || 0
    st.people = 1
    st.guards = 0
    h._turn(window.__front('person'))
    out.won = [h.own.has('camp'), h.beams.has('camp'), (s._coinsEarned || 0) > coins]
    out.saved = JSON.parse(localStorage.getItem('gayz-horde'))
    // Not a game you can save half way.
    out.saveRun = s.saveRun()
    return out
  })
  expect(r).toMatchObject({ mode: 'horde', noWaves: true, view: 1, beams: 10, camp: false, wall: true, bar: 'none', bag: false, shop: false, drone: false, use: false, kart: false, small: [], falling: 1, bitten: 1, missed: 1 })
  expect(r.hud).toContain('Horde: 1')
  expect(r.hud2).toContain('Horde: 2')
  expect(r.mine).toEqual([1, 1, r.start[0] - 1])
  expect(r.howl).toEqual([true, false, true])
  expect(r.won).toEqual([true, false, true])
  expect(r.saved.mostStreets).toBe(1)
  expect(r.saveRun).toBe(false)
})

test('the horde: streets get harder the more are yours, and nobody hides for ever', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startHorde(page)
  const r = await page.evaluate(() => {
    const h = window.__h
    const s = h.s
    const S = h.constructor
    // Walk into the far west first, then again with seven streets taken.
    const meet = (id, n) => {
      const [x, y, z] = h._cells(id)[0]
      s.bm.tryMode.pos.set(x + 0.5, y + 0.01, z + 0.5)
      h.own = new Set(S.STREETS.filter((q) => q.id !== id).slice(0, n).map((q) => q.id))
      h.cur = null
      h.streets.get(id).met = false
      h.folk = []
      h._fillIn = 9
      h._stepStreets(0.05)
      const st = h.streets.get(id)
      return [h.cur, st.tough, st.people, st.guards]
    }
    const out = { first: meet('sunset', 0), late: meet('sunset', 7), easy: S.TOUGH[1], hard: S.TOUGH[3] }
    // Somebody up on a roof, and nobody bitten for a while: not there any more.
    const me = s.bodyPos()
    const f = h._body('person', { x: me.x, y: me.y + 6, z: me.z }, { street: 'sunset', hp: 1, look: 1 })
    h.folk.push(f)
    h._fillIn = 0
    h._stepStreets(0.05)
    out.still = h.folk.includes(f)
    h._t += 30
    h._fillIn = 0
    h._stepStreets(0.05)
    out.gone = !h.folk.includes(f)
    return out
  })
  expect(r.first).toEqual(['sunset', 1, r.easy.people, r.easy.guards])
  expect(r.late).toEqual(['sunset', 3, r.hard.people, r.hard.guards])
  expect(r.still).toBe(true)
  expect(r.gone).toBe(true)
})

test('the horde: you jump into another zombie, and only the last one ends it', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startHorde(page)
  const r = await page.evaluate(() => {
    const h = window.__h
    const s = h.s
    h._stepStreets = () => {}
    const me = s.bodyPos()
    const z = h._addZombie({ x: me.x + 2, y: me.y, z: me.z }, 0)
    const at = z.x
    const out = {}
    s._hurtPlayer(9999, null, 'guard')
    out.jumped = [s.dead, h.list.length, s.health === s.maxHealth, Math.abs(s.bodyPos().x - at) < 0.01]
    // Safe for a moment.
    h._hitMe(50, { x: 0, y: 0, z: 0 })
    out.safe = s.health === s.maxHealth
    h._t += 5
    h._hitMe(20, { x: 0, y: 0, z: 0 })
    out.hurt = s.health < s.maxHealth
    s._hurtPlayer(9999, null, 'guard')
    out.dead = s.dead
    out.title = document.getElementById('build-play-over-title').textContent
    out.text = document.getElementById('build-play-over-text').textContent
    return out
  })
  expect(r.jumped).toEqual([false, 0, true, true])
  expect(r.safe).toBe(true)
  expect(r.hurt).toBe(true)
  expect(r.dead).toBe(true)
  expect(r.title).toBe('Your horde is gone')
  expect(r.text).toContain('Biggest horde: 2')
  expect(r.text).not.toContain('undefined')
})

test('the horde: guards shoot, the General comes after ten streets and joins you', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startHorde(page)
  const r = await page.evaluate(() => {
    const h = window.__h
    const s = h.s
    const out = {}
    const g = window.__front('guard', { hp: 3 })
    const hp = s.health
    // (Some shots miss. One that lands is enough: thirty would kill me.)
    for (let i = 0; i < 60 && s.health >= hp; i++) h._shoot(g, s.bodyPos(), 1)
    out.shot = s.health < hp
    s.health = s.maxHealth
    h.folk = []
    for (const q of h.constructor.STREETS) h.own.add(q.id)
    h.finalIn = 0.1
    for (let i = 0; i < 5; i++) h.step(0.05)
    const b = h.boss
    out.boss = [!!b, h.folk.some((f) => f.kind === 'guard')]
    out.bar = document.getElementById('swarm-bar').textContent
    // The red patch: seen first, then it hits whoever is still in it.
    h.folk = [b]
    b.yaw = 0
    const inside = h._addZombie({ x: b.x, y: b.y, z: b.z + 5 }, 0)
    const outside = h._addZombie({ x: b.x, y: b.y, z: b.z - 5 }, 0)
    b.sweep = 0.2
    h._showPatch(b)
    out.patch = h.patch.visible
    h._stepBoss(b, 0.1)
    out.early = h.list.length
    h._stepBoss(b, 0.15)
    out.swept = [h.list.includes(inside), h.list.includes(outside), h.patch.visible]
    const gems = s.zloot.gems || 0
    h.hurt(b, 99999, true)
    out.over = [h.over, h.boss === null, (s.zloot.gems || 0) - gems]
    for (let i = 0; i < 110 && !s.dead; i++) h.step(0.05)
    out.title = document.getElementById('build-play-over-title').textContent
    out.wins = JSON.parse(localStorage.getItem('gayz-horde')).mostWins
    // Leaving puts everything back.
    s.stop?.()
    out.left = [document.body.classList.contains('horde-on'), !!document.getElementById('swarm-bar'), !!s.horde]
    return out
  })
  expect(r.shot).toBe(true)
  expect(r.boss).toEqual([true, true])
  expect(r.bar).toContain('The General')
  expect(r.patch).toBe(true)
  expect(r.early).toBe(2)
  expect(r.swept).toEqual([false, true, false])
  expect(r.over).toEqual([true, true, 10])
  expect(r.title).toBe('The city is yours!')
  expect(r.wins).toBe(1)
  expect(r.left).toEqual([false, false, false])
})
