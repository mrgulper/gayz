// Take Back the City (TakeBack.js, 2026-12-24): its own mode on Map 1, ten
// dark streets, turning the power on, attacks, and what's kept.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

async function startCity(page, save = null) {
  await page.evaluate(async (save) => {
    const g = window.__game
    g.__testNoDraw = true // (the game runs, the picture doesn't: CI draws 2-3 a second)
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-play-saved-run')
    if (save !== null) localStorage.setItem('gayz-takeback', save)
    document.getElementById('game-mode-take-back').click()
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 300 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    s._hurtPlayer = () => {}
    for (let i = 0; i < 300 && !s.takeBack?.ready; i++) await new Promise((res) => setTimeout(res, 100))
    // From here on the test steps the city itself (a slow machine draws 2-3
    // frames a second).
    const k = s.takeBack
    k.step = k.update.bind(k)
    k.update = () => {}
    window.__k = k
    window.__stand = (id, off = -2) => {
      const b = k.boxes.get(id)
      s.bm.tryMode.pos.set(b.q.x + 0.5 + off, b.y + 0.01, b.q.z + 0.5)
      s.bm.tryMode.vel.set(0, 0, 0)
      return b
    }
  }, save)
}

test('take back the city: win a street, it lights up, pays, and is kept', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCity(page)
  const r = await page.evaluate(() => {
    const k = window.__k
    const s = k.s
    const bm = s.bm
    const out = { mode: s.cfg.mode, noWaves: s.cfg.noZombies, boxes: k.boxes.size, hud: document.getElementById('build-play-wave-text').textContent.includes('0 of 10') }
    // Every box stands in its own street, in the open, and can't be broken.
    out.ownStreet = [...k.boxes.values()].every((b) => k.constructor.streetAt(b.q.x, b.q.z) === b.q.id && s._protects(b.q.x, b.y, b.q.z))
    out.reachable = [...k.boxes.values()].filter((b) => ![[2, 0], [-2, 0], [0, 2], [0, -2]].some(([x, z]) => s._standable(b.q.x + x, b.y, b.q.z + z))).map((b) => b.q.id)
    out.campIsHome = k.constructor.streetAt(42, -10)
    const list = k.lights.get('camp')
    const lamp = list.find((c) => c.lamp)
    const win = list.find((c) => !c.lamp)
    const at = (c) => bm.getBlockAt(c.x, c.y, c.z)
    out.dark = [at(lamp) !== 'redstonelamp', /glass$/.test(at(win))]
    window.__stand('camp')
    k.step(0.05)
    out.gloomy = k.here === 'camp' && k.gloom() > 0.3
    out.pill = /Camp Road/.test(document.body.innerText)
    out.started = k.use()
    out.again = k.use() // says stay, starts nothing twice
    k._spawn = () => false
    for (let i = 0; i < 30; i++) k.step(0.5)
    out.charging = k.job.p > 0.3 && k.job.p < 0.45
    // A zombie at the box: half as fast. Three: it stops. Nobody there: it drains.
    const b = k.boxes.get('camp')
    const zbs = [1.9, -0.9, 1.7].map((off) => {
      const zb = s._extraZombie(b.q.x + off, b.y, b.q.z + 0.5, null)
      zb.tb = 'camp'
      k.job.alive.add(zb)
      return zb
    })
    const gone = (zb) => {
      zb.lost = true
      zb.health = 0
      k.onGone(zb)
      zb.tb = null
    }
    const p0 = k.job.p
    k.step(0.5)
    out.stopped = k.job.p === p0 && document.getElementById('takeback-bar').classList.contains('low')
    gone(zbs[1])
    gone(zbs[2])
    const p1 = k.job.p
    k.step(0.5)
    out.slowed = Math.abs((k.job.p - p1) * 40 - 0.25) < 0.01
    gone(zbs[0])
    window.__stand('camp', -20)
    const p2 = k.job.p
    k.step(0.5)
    out.drains = k.job.p < p2
    window.__stand('camp')
    const coins = s._coinsEarned
    for (let i = 0; i < 80 && k.job; i++) k.step(0.5)
    out.won = k.own.has('camp') && !k.job
    for (let i = 0; i < 40; i++) k.step(0.1)
    out.lit = [at(lamp) === 'redstonelamp', !/glass$/.test(at(win))]
    out.bright = k.gloom() === 0
    out.saved = JSON.parse(localStorage.getItem('gayz-takeback'))
    out.people = k.people.get('camp')?.length > 0
    k._payIn = 0
    k.step(0.05)
    out.paid = s._coinsEarned > coins
    out.end = k.endText().text
    // Leaving puts every lamp, window and box back; the street is still mine next time.
    const cells = [...k.tb.cells.values()].map((c) => ({ ...c }))
    k.dispose()
    out.putBack = [cells.length > 80, cells.filter((c) => (bm.getBlockAt(c.x, c.y, c.z) || '') !== c.was).length]
    out.nextTime = [...new k.constructor(s).own]
    return out
  })
  expect(r).toEqual({
    mode: 'takeBack', noWaves: true, boxes: 10, hud: true, ownStreet: true, reachable: [], campIsHome: null, dark: [true, true], gloomy: true, pill: true,
    started: true, again: true, charging: true, stopped: true, slowed: true, drains: true, won: true, lit: [true, true], bright: true,
    saved: { own: ['camp'], paid: ['camp'], done: false }, people: true, paid: true, end: '1 of 10 streets are yours, and they stay yours. Play again to win more!',
    putBack: [true, 0], nextTime: ['camp'],
  })
})

test('take back the city: attacks, losing a street, a broken save, the whole city', async ({ page }) => {
  await gotoAndWaitForGame(page)
  // A broken save: only the real streets are read.
  await startCity(page, JSON.stringify({ own: ['camp', 'main', 'nowhere', 7, 'camp'], paid: 'x', done: 'yes' }))
  const r = await page.evaluate(() => {
    const k = window.__k
    const s = k.s
    const out = { own: [...k.own], paid: k.paid.size, done: k.done }
    k._spawn = () => true
    window.__stand('camp')
    // An attack: held off, the street stays.
    out.attack = k.attack('camp')
    out.total = k.job.total
    k.job.left = 0
    k.step(0.05)
    out.held = k.own.has('camp') && !k.job
    // Nobody comes: it goes dark, and that's kept.
    k.attack('main')
    for (let i = 0; i < 400 && k.job; i++) k.step(0.5)
    out.lost = !k.own.has('main') && k.gloom.call({ ...k, ready: true, here: 'main', own: k.own, job: null }) > 0
    out.saved = JSON.parse(localStorage.getItem('gayz-takeback')).own
    // A killed attacker counts, one that got lost comes again.
    k.attack('camp')
    const zb = (lost) => {
      const z = s._extraZombie(20, 0, 0, null)
      Object.assign(z, { tb: 'camp', lost })
      k.job.alive.add(z)
      k.onGone(z)
      z.tb = null
      z.health = 0
    }
    const { left, toSend } = k.job
    zb(false)
    zb(true)
    out.counts = [left - k.job.left, k.job.toSend - toSend >= 1]
    k._endJob()
    // Every street: the party, its gems once.
    let gems = 0
    const spawn = s.zloot.spawn.bind(s.zloot)
    s.zloot.spawn = (d, ...at) => { if (d.kind === 'gem' && d.n === 2) gems += d.n; return spawn(d, ...at) }
    for (const q of k.constructor.STREETS) {
      if (k.own.has(q.id)) continue
      k.wake(q.id)
      k._win(q.id)
    }
    out.all = k.own.size
    out.party = k.party > 0
    out.gems = gems >= 10
    out.doneSaved = JSON.parse(localStorage.getItem('gayz-takeback')).done
    out.map = !!k._mapPicture()
    return out
  })
  expect(r).toEqual({
    own: ['camp', 'main'], paid: 0, done: false, attack: true, total: 10, held: true, lost: true, saved: ['camp'], counts: [1, true],
    all: 10, party: true, gems: true, doneSaved: true, map: true,
  })
})
