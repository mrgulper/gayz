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

test('take back the city: building in your streets', async ({ page }) => {
  await gotoAndWaitForGame(page)
  // Main Street and Camp Road are mine; a broken save: only real buildings are read.
  await page.evaluate(() => localStorage.setItem('gayz-takeback-built', JSON.stringify({ main: ['clinic', 'castle', 7], park: ['market'], nowhere: ['turret'], camp: 'x' })))
  await startCity(page, JSON.stringify({ own: ['main', 'camp'], paid: ['main', 'camp'], done: false }))
  const r = await page.evaluate(() => {
    const k = window.__k
    const s = k.s
    const bm = s.bm
    const b = k.build
    const { SPOTS, KINDS, BLOCKS, turned } = b.constructor
    const spot = (id, i) => b.spots.find((q) => q.id === id && q.i === i)
    const at = (c) => bm.getBlockAt(c[0], c[1], c[2])
    const saved = () => JSON.parse(localStorage.getItem('gayz-takeback-built'))
    const stand = (q) => {
      const [x, z] = turned(q.at, 0, -2)
      bm.tryMode.pos.set(x + 0.5, 0.01, z + 0.5)
      bm.tryMode.vel.set(0, 0, 0)
    }
    const panel = () => document.getElementById('play-tb-build')
    const out = {}
    k._roam = () => {}
    k._attackIn = 1e9
    out.read = [spot('main', 0).kind, spot('main', 1).kind, spot('main', 1).other, spot('main', 2).kind, spot('camp', 0).kind]
    // Built in a street that isn't mine any more: broken.
    out.parkBroken = spot('park', 0).broken
    // Every spot: open ground in its own street, reachable, and its front free.
    out.badSpots = Object.entries(SPOTS).flatMap(([id, list]) => list.filter((a) => {
      const cells = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dz) => [a[0] + dx, a[1] + dz]))
      const map = bm._map3Base().byKey
      const [fx, fz] = turned(a, 0, -2)
      return cells.some(([x, z]) => ![id, null].includes(k.constructor.streetAt(x, z)) || !map.has(bm._key(x, -1, z)) || [0, 1, 2, 3, 4].some((y) => map.has(bm._key(x, y, z)))) || !s._standable(fx, 0, fz)
    }).map((a) => [id, ...a]))
    // The picker: a free spot, what I can't afford is off, and paying builds it.
    const q = spot('main', 1)
    stand(q)
    k.step(0.05)
    out.pill = document.getElementById('pill-tbbuild').classList.contains('on')
    s.coins = 310
    out.used = k.use()
    out.open = [getComputedStyle(panel()).display, panel().querySelectorAll('[data-kind]').length, panel().querySelector('[data-kind="clinic"]').classList.contains('off'), panel().querySelector('[data-kind="turret"]').classList.contains('off')]
    out.oneClinic = b.pick('clinic')
    out.mouse = bm.mouseScreenOpen()
    panel().querySelector('[data-kind="turret"]').click()
    out.paid = s.coins
    out.closed = getComputedStyle(panel()).display
    out.rising = [q.pending.length > 0, b.works(q, 'turret')]
    // Someone in the way: that block waits for them.
    bm.tryMode.pos.set(q.x, 0.01, q.z)
    for (let i = 0; i < 60; i++) b._rise(q, 0.1)
    out.waits = q.pending?.length > 0 && !at([q.at[0], 0, q.at[1]])
    stand(q)
    for (let i = 0; i < 60 && q.pending; i++) b._rise(q, 0.1)
    const cells = (kind, sp) => BLOCKS[kind].map(([dx, y, dz, type]) => [turned(sp.at, dx, dz)[0], y, turned(sp.at, dx, dz)[1], type])
    out.up = b.works(q, 'turret') && cells('turret', q).every((c) => at(c) === c[3])
    out.safe = s._protects(q.at[0], 1, q.at[1])
    out.savedMain = saved().main
    out.keptOthers = saved().nowhere
    // The turret shoots what it can see, not what's far away.
    const [zx, zz] = turned(q.at, 0, -6)
    const zb = s._extraZombie(zx + 0.5, 0, zz + 0.5, null)
    const far = s._extraZombie(zx + 60, 0, zz, null)
    const hp = [zb.health, far.health]
    for (let i = 0; i < 6; i++) b._shoot(q, 0.35, 5)
    out.shoots = [zb.health < hp[0], far.health === hp[1]]
    for (const z of [zb, far]) z.health = 0
    out.holds = [b.holds('main'), b.holds('camp')]
    // The clinic heals, the ammo shop fills up (not again right away), the market pays.
    s.coins = 1000
    const up = (sp, kind) => {
      stand(sp)
      const ok = b.make(sp, kind)
      for (let i = 0; i < 60 && sp.pending; i++) b._rise(sp, 0.1)
      return ok && b.works(sp, kind)
    }
    const c = spot('main', 0)
    stand(c)
    s.health = 50
    b._help(1)
    out.heals = s.health > 54
    out.ammoUp = up(spot('camp', 0), 'ammo')
    s.reserve = 1
    s.mag = 0
    b.time += 100
    b._help(0.1)
    out.full = [s.reserve === s._startReserve(), s.mag === s.magSize()]
    s.reserve = 1
    b._help(0.1)
    out.once = s.reserve
    out.marketUp = up(spot('camp', 1), 'market')
    out.pays = b.marketPay()
    out.oneMarket = b.make(spot('camp', 2), 'market')
    // Taking one down gives half back, and never counts as coins you earned.
    const [coins, earned] = [s.coins, s._coinsEarned]
    out.down = [b.takeDown(spot('camp', 1)), s.coins - coins, s._coinsEarned - earned, spot('camp', 1).kind]
    // Lost: it all breaks. Won back: half price to fix, or something else.
    k.attack('main')
    k._lose('main')
    out.broken = [saved().main[0], saved().main[1], b.works(q, 'turret'), b.count]
    stand(q)
    out.notMine = k.use()
    k.wake('main')
    k._win('main')
    s.coins = 150
    out.fixPrice = [b.price(q, 'turret'), b.price(q, 'market')]
    k.use()
    out.fixCard = panel().querySelector('.tbb-card.active').dataset.kind
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', bubbles: true }))
    out.fixing = [s.coins, q.kind, q.broken, !!q.pending]
    for (let i = 0; i < 60 && q.pending; i++) b._rise(q, 0.1)
    out.fixed = b.works(q, 'turret')
    out.map = !!k._mapPicture()
    // Leaving puts every block back as it was; it's all there next time.
    const put = [...b.tb.cells.values()].map((x) => ({ ...x }))
    k.dispose()
    out.putBack = [put.length > 20, put.filter((x) => (bm.getBlockAt(x.x, x.y, x.z) || '') !== x.was).length]
    const next = new k.constructor(s).build
    out.next = next.spots.filter((x) => x.kind).map((x) => `${x.id} ${x.i} ${x.kind}${x.broken ? ' broken' : ''}`)
    out.prices = Object.values(KINDS).every((x) => x.cost > 0)
    return out
  })
  expect(r).toEqual({
    read: ['clinic', '', 'castle', '', ''], parkBroken: true, badSpots: [], pill: true, used: true, open: ['flex', 4, true, false], oneClinic: false, mouse: true,
    paid: 10, closed: 'none', rising: [true, false], waits: true, up: true, safe: true, savedMain: ['clinic', 'turret', ''], keptOthers: ['turret'], shoots: [true, true], holds: [1.5, 1],
    heals: true, ammoUp: true, full: [true, true], once: 1, marketUp: true, pays: 20, oneMarket: false, down: [true, 100, 0, ''],
    broken: ['clinic!', 'turret!', false, 1], notMine: false, fixPrice: [150, 200], fixCard: 'turret', fixing: [0, 'turret', false, true], fixed: true, map: true,
    putBack: [true, 0], next: ['camp 0 ammo', 'main 0 clinic broken', 'main 1 turret', 'park 0 market broken'], prices: true,
  })
})
