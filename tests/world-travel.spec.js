import { test, expect } from '@playwright/test'
import { fakeServerDb } from './fakeServerDb.js'
import { createServer, joinServer, syncServer } from '../api/_lib/servers.js'

// World Map travel (2026-11-09): passport stamps, the explored counter,
// climbing to see further, fast travel, the travel journal and shared fog.

test('world travel: shared fog pieces pass through the server', async () => {
  const db = fakeServerDb()
  const t0 = 1_000_000
  const a = await createServer(db, { name: 'Trip', nickname: 'Ann' }, t0)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)
  await syncServer(db, { ...b, state: { x: 1, y: 2, z: 3, fog: { n: 4, c: '2k0f,1,1,8' } } }, t0 + 20)
  let ra = await syncServer(db, { ...a, state: { x: 0, y: 0, z: 0 } }, t0 + 30)
  expect(ra.players[b.playerId].fog).toEqual({ n: 4, c: '2k0f,1,1,8' })
  // Anything else is dropped.
  await syncServer(db, { ...b, state: { x: 1, y: 2, z: 3, fog: { n: 5, c: '<img>' } } }, t0 + 40)
  ra = await syncServer(db, { ...a, state: { x: 0, y: 0, z: 0 } }, t0 + 50)
  expect(ra.players[b.playerId].fog).toBeNull()
  await syncServer(db, { ...b, state: { x: 1, y: 2, z: 3, fog: { n: 6, c: Array(401).fill('1').join(',') } } }, t0 + 60)
  ra = await syncServer(db, { ...a, state: { x: 0, y: 0, z: 0 } }, t0 + 70)
  expect(ra.players[b.playerId].fog).toBeNull()
})

test('world travel: passport, counter, climbing, fast travel, journal, fog sharing', async ({ page }) => {
  test.setTimeout(300000)
  await page.setViewportSize({ width: 1280, height: 760 })
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 120000 })
  await page.evaluate(() => {
    for (const k of ['gayz-world-explored-v1', 'gayz-world-explored-v3', 'gayz-passport-v1', 'gayz-world-journal-v2']) localStorage.removeItem(k)
    const g = window.__game
    g.settings.selectedGameMode = 'worldMap'
    g.playBtn.click()
  })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 120000 })
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const tm = bm.tryMode
    const explored = tm.explored
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    s._spawnAt({ lat: 40.2, lon: -3.7, biome: 'plains' })
    s._pickWeapon('rifle')
    const out = {}
    const ex = tm.worldTravel
    const { passport, journal } = ex
    const ft = ex

    // Passport: Spain's stamp, a big welcome with the coins line.
    tm._worldTravel(0.1)
    const title = document.getElementById('build-place-title')
    out.stamp = passport.has('Spain')
    out.welcome = [title?.lastChild?.textContent, title?.classList.contains('big'), !!title?.querySelector('.place-sub')?.textContent.includes('15')]
    out.coins = s.coins
    // Walking back in later isn't a new stamp.
    passport.reset()
    passport.update(tm.pos.x + 40, tm.pos.z, tm, s)
    out.coinsAgain = s.coins

    // Climbing: far off, standing low clears little, standing high a lot.
    out.reveal = [ex.revealFor(0), ex.revealFor(40), ex.revealFor(400)]
    const fx = tm.pos.x + 3000
    const fz = tm.pos.z
    explored.visit(fx, fz, 0.1, 0)
    out.lowFar = explored.seenAt(fx + 120, fz)
    explored.visit(fx, fz, 0.1, 120)
    out.highFar = explored.seenAt(fx + 120, fz)

    // Counter: under the big middle map, with the Passport button.
    tm.cycleMap()
    tm.cycleMap()
    tm._exploredAt = 0
    tm._drawMap(performance.now() + 5000)
    const bar = document.getElementById('world-map-bar')
    out.bar = [getComputedStyle(bar).display, bar.querySelector('.world-map-seen').textContent]
    out.cornerHidden = getComputedStyle(document.getElementById('world-explored')).display === 'none'
    bar.querySelector('.world-passport-btn').click()
    const book = document.getElementById('world-passport')
    out.book = [book.classList.contains('open'), [...book.querySelectorAll('.passport-stamp b')].map((b) => b.textContent)]
    book.querySelector('[data-close]').click()
    out.bookClosed = !book.classList.contains('open')

    // Fast travel: to a cleared spot in France.
    const tx = 2.4 * 480
    const tz = -46.6 * 480
    out.unexplored = ft.travelInfo(s, tx, tz).why
    explored.visit(tx, tz, 0.1, 0)
    // The pin menu offers it.
    s.pins.list.push({ id: 99, x: tx, z: tz, vis: 'm', color: '#f00' })
    s.pins._open = s.pins.list[s.pins.list.length - 1]
    tm._drawMap(performance.now() + 9000)
    out.pinButton = document.querySelector('#map-pin-menu button.map-travel')?.textContent || ''
    s.coins = 3
    out.poor = ft.travelInfo(s, tx, tz).why
    s.coins = 100
    const cost = ft.travelInfo(s, tx, tz).cost
    out.flew = ft.flyTo(s, tx, tz)
    out.landed = [Math.abs(tm.pos.x - tx) < 2, Math.abs(tm.pos.z - tz) < 2, s.coins === 100 - cost]
    out.wait = ft.travelInfo(s, tx + 10, tz).why
    s._travelAt = -1e9
    const sx = -20 * 480
    const sz = -40 * 480
    explored.visit(sx, sz, 0.1, 0)
    out.sea = ft.travelInfo(s, sx, sz).why

    // The globe: the middle of the picture is where it faces.
    tm._mapMode = 2
    tm._applyMapMode()
    for (let i = 0; i < 120 && !tm._mapEl.classList.contains('globe'); i++) {
      tm.zoomMap(1.08)
      tm._drawMap(performance.now() + 20000 + i * 1000)
    }
    const spot = tm._globe?.pick(0.5, 0.5)
    out.globe = spot ? [Math.abs(spot.lat - -tm.pos.z / 480) < 2, Math.abs(spot.lon - tm.pos.x / 480) < 2] : null
    out.offGlobe = tm._globe?.pick(0.01, 0.01)
    tm._mapMode = 0
    tm._applyMapMode()

    // Journal: a trail point every few steps, a new colour for a new
    // day, a chest, then a skull on death.
    const before = journal.trail.length
    const day = journal.day
    for (let i = 0; i < 10; i++) journal.update(tm.pos.x + i * 13, tm.pos.z, 1, 0.1)
    journal.update(tm.pos.x + 140, tm.pos.z, 2, 0.1)
    out.trail = [journal.trail.length - before >= 10, journal.day === day + 1]
    journal.loot(tm.pos.x, tm.pos.z)
    journal.loot(tm.pos.x + 1, tm.pos.z)
    out.chests = journal.chests.length
    tm.cycleMap()
    tm._drawMap(performance.now() + 60000)
    tm._mapMode = 0
    tm._applyMapMode()

    // Shared fog: packing round-trips, pieces stay up until the next is due,
    // other players' pieces and walking clear my fog.
    out.pack = ex.unpackKeys(ex.packKeys([5, 9, 100, 4000]))
    explored.startShare()
    const p1 = explored.shareState(1000)
    const p1again = explored.shareState(1200)
    const p2 = explored.shareState(1600)
    out.share = [!!p1 && p1 === p1again, !!p2 && p2.n === p1.n + 1]
    const far = [-120 * 480, 30 * 480]
    const key = (cx, cz) => (cx + 16384) * 32768 + (cz + 16384)
    explored.addKeys([key(Math.floor(far[0] / 16), Math.floor(far[1] / 16))])
    out.added = explored.seenAt(far[0], far[1])
    explored.visitOther('p9', 100 * 480, 0, -10 * 480)
    out.other = explored.seenAt(100 * 480, -10 * 480)

    // Saved: the passport now, the journal and fog a few seconds later.
    journal.save()
    explored.save()
    out.saved = [!!JSON.parse(localStorage.getItem('gayz-passport-v1') || '{}').s?.Spain, (JSON.parse(localStorage.getItem('gayz-world-journal-v2') || '{}').t || '').length > 0, (JSON.parse(localStorage.getItem('gayz-world-explored-v3') || '{}').d || '').length > 0]

    // Dying leaves a skull.
    s.health = 0
    s._die()
    out.skulls = journal.skulls.length
    return out
  })
  expect(r.stamp).toBe(true)
  expect(r.welcome).toEqual(['Welcome to Spain!', true, true])
  expect(r.coins).toBe(15)
  expect(r.coinsAgain).toBe(15)
  expect(r.reveal).toEqual([2, 6, 10])
  expect(r.lowFar).toBe(false)
  expect(r.highFar).toBe(true)
  expect(r.bar[0]).toBe('flex')
  expect(r.bar[1]).toMatch(/^You've seen .+% of Spain · .+% of Earth$/)
  expect(r.cornerHidden).toBe(true)
  expect(r.book).toEqual([true, ['Spain']])
  expect(r.bookClosed).toBe(true)
  expect(r.unexplored).toBe('Explore it first')
  expect(r.pinButton).toMatch(/^Fly here · \d+ coins$/)
  expect(r.poor).toMatch(/^Need \d+ coins$/)
  expect(r.flew).toBe(true)
  expect(r.landed).toEqual([true, true, true])
  expect(r.wait).toMatch(/^Next trip in \d:\d\d$/)
  expect(r.sea).toBe('Pick a spot on land')
  expect(r.globe).toEqual([true, true])
  expect(r.offGlobe).toBeNull()
  expect(r.trail).toEqual([true, true])
  expect(r.chests).toBe(1)
  expect(r.pack).toEqual([5, 9, 100, 4000])
  expect(r.share).toEqual([true, true])
  expect(r.added).toBe(true)
  expect(r.other).toBe(true)
  expect(r.saved).toEqual([true, true, true])
  expect(r.skulls).toBe(1)

  // Phone, portrait: the bar sits under the big map, inside the screen,
  // clear of the close button; the passport stays inside the map.
  await page.setViewportSize({ width: 375, height: 812 })
  const m = await page.evaluate(() => {
    const tm = window.__game.buildMode.tryMode
    const s = window.__game.buildMode.survival
    s.dead = false
    document.body.classList.add('touch-play-on')
    tm._mapMode = 2
    tm._applyMapMode()
    tm._exploredAt = 0
    tm._drawMap(performance.now() + 90000)
    const rect = (id) => document.getElementById(id).getBoundingClientRect()
    const bar = rect('world-map-bar')
    const map = rect('build-try-map')
    const close = rect('build-try-map-close')
    document.querySelector('#world-map-bar .world-passport-btn').click()
    const book = rect('world-passport')
    const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
    return { inScreen: bar.left >= 0 && bar.right <= 375 && bar.bottom <= 812, below: bar.top >= map.bottom, clearOfClose: !overlap(bar, close), bookInMap: book.left >= map.left && book.right <= map.right && book.bottom <= map.bottom }
  })
  expect(m).toEqual({ inScreen: true, below: true, clearOfClose: true, bookInMap: true })
})

test('world travel: a friend on the server clears my fog and gets mine', async ({ page }) => {
  test.setTimeout(240000)
  const db = fakeServerDb()
  const { listServers, leaveServer } = await import('../api/_lib/servers.js')
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  await page.exposeFunction('__srv', async (name, body) => {
    try {
      return { ok: await fns[name](body) }
    } catch (err) {
      return { err: err.code || 'server' }
    }
  })
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 120000 })
  await page.evaluate(() => {
    localStorage.removeItem('gayz-world-explored-v3')
    const call = async (name, body) => {
      const r = await window.__srv(name, body)
      if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
      return r.ok
    }
    const g = window.__game
    g.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    g.settings.selectedGameMode = 'worldMap'
    g.playBtn.click()
  })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 120000 })
  await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    s._spawnAt({ lat: 40.2, lon: -3.7, biome: 'plains' })
    s._pickWeapon('rifle')
    window.__game.buildMode.tryMode._worldTravel(0.1)
  })
  await page.waitForFunction(() => !!window.__game.buildMode.survival.lobby, null, { timeout: 60000 })
  // Hold the lobby's own check-ins: on a slow machine one landed right after
  // Bo joined, and the lobby was a server before the checks below.
  await page.evaluate(async () => {
    const lobby = window.__game.buildMode.survival.lobby
    const sync = lobby._sync
    lobby._sync = async () => {}
    window.__lobbySync = () => { lobby._sync = sync; return lobby._sync() }
    // One already on its way finishes first.
    while (lobby._busy) await new Promise((res) => setTimeout(res, 20))
  })
  const serverId = Object.keys(db.root.servers || {})[0]
  const b = await joinServer(db, { serverId, nickname: 'Bo' })
  // A cell far away that only Bo has seen, and Bo standing somewhere else.
  const cell = (x, z) => (Math.floor(x / 16) + 16384) * 32768 + (Math.floor(z / 16) + 16384)
  const seenByBo = [60 * 480, -20 * 480]
  const boAt = [-60 * 480, -10 * 480]
  await syncServer(db, { ...b, state: { x: boAt[0], y: 0, z: boAt[1], fog: { n: 1, c: cell(...seenByBo).toString(36) } } })
  const r = await page.evaluate(async ([seenByBo, boAt]) => {
    const s = window.__game.buildMode.survival
    const explored = window.__game.buildMode.tryMode.explored
    const before = [explored.seenAt(...seenByBo), explored.seenAt(...boAt)]
    s.lobby._lastLobbySync = 0
    await window.__lobbySync()
    const net = s.net || s.lobby
    net._lastLobbySync = 0
    const after = [explored.seenAt(...seenByBo), explored.seenAt(...boAt)]
    // Bo is new to me: I start sending what I've seen.
    const sharing = !!explored._share
    // Keep sending the last piece: once every piece is out the next sync
    // sends none, and on CI's slow machine that sync (0.5 s on) could land
    // before the check below reads the server.
    const shareState = explored.shareState.bind(explored)
    let lastPiece = null
    explored.shareState = (now) => (lastPiece = shareState(now) || lastPiece)
    await net._sync()
    return { before, after, sharing }
  }, [seenByBo, boAt])
  expect(r).toEqual({ before: [false, false], after: [true, true], sharing: true })
  // ...and it reached the server for Bo.
  const rb = await syncServer(db, { ...b, state: { x: boAt[0], y: 0, z: boAt[1] } })
  const mine = Object.values(rb.players).find((p) => p.fog)
  expect(mine?.fog?.c?.length).toBeGreaterThan(0)
})

test('history atlas: timeline, dots, stories pay once, play, achievements', async ({ page }) => {
  test.setTimeout(300000)
  await page.setViewportSize({ width: 1280, height: 760 })
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 120000 })
  await page.evaluate(() => {
    for (const k of ['gayz-history-read-v1', 'gayz-passport-v1']) localStorage.removeItem(k)
    const g = window.__game
    g.settings.selectedGameMode = 'worldMap'
    g.playBtn.click()
  })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 120000 })
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const tm = bm.tryMode
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    s._spawnAt({ lat: 40.2, lon: -3.7, biome: 'plains' })
    s._pickWeapon('rifle')
    // The passport's Spain stamp (and its coins) first, out of the way.
    tm._worldTravel(0.1)
    const ha = tm.worldTravel.historyAtlas
    const out = {}
    tm.cycleMap()
    tm.cycleMap()
    tm._exploredAt = 0
    tm._drawMap(performance.now() + 5000)
    const btn = document.querySelector('#world-map-bar .world-history-btn')
    out.label = btn.textContent.includes(`0/${ha.total}`)
    btn.click()
    const el = document.getElementById('world-history')
    out.open = el.classList.contains('open') && bm.mouseScreenOpen()
    out.start = [el.querySelector('.wh-date').textContent, !el.querySelector('.wh-old').hidden]
    // Tap the Great Pyramid's dot: its story, coins once.
    const sl = el.querySelector('.wh-slider')
    sl.value = '540'
    sl.dispatchEvent(new Event('input'))
    out.list = !!el.querySelector('.wh-list [data-id="pyramids"]')
    const [x, y] = ha._screen({ lat: 29.98, lon: 31.13 })
    const rect = ha.canvas.getBoundingClientRect()
    const k = ha._ratio()
    const opt = { clientX: rect.left + x / k, clientY: rect.top + y / k, pointerId: 1, bubbles: true }
    const coins0 = s.coins
    ha.canvas.dispatchEvent(new PointerEvent('pointerdown', opt))
    ha.canvas.dispatchEvent(new PointerEvent('pointerup', opt))
    out.card = el.querySelector('.wh-card strong')?.textContent
    out.paid = s.coins - coins0
    ha._select('pyramids', true)
    out.paidAgain = s.coins - coins0
    out.saved = JSON.parse(localStorage.getItem('gayz-history-read-v1'))
    // Far away in time: the card closes; 1969 is "Modern times".
    sl.value = '955'
    sl.dispatchEvent(new Event('input'))
    out.cardGone = el.querySelector('.wh-card').hidden
    out.modern = [el.querySelector('.wh-date').textContent, el.querySelector('.wh-old').hidden]
    // Play rolls time on.
    sl.value = '0'
    sl.dispatchEvent(new Event('input'))
    el.querySelector('.wh-play').click()
    const p0 = ha.pos
    // (It moves once a frame: a slow test machine may need a while.)
    for (let i = 0; i < 300 && !(ha.pos > p0); i++) await new Promise((res) => setTimeout(res, 100))
    out.played = ha.pos > p0 && ha.playing
    // Achievements: 50 read, then every one.
    const ids = ha.eventIds
    ha.readSet.clear()
    for (const id of ids.slice(0, 49)) ha.readSet.add(id)
    ha._select(ids[60], true)
    out.timeTraveler = g.achievements.unlocked.has('time_traveler') && !g.achievements.unlocked.has('historian')
    for (const id of ids.slice(0, -1)) ha.readSet.add(id)
    ha._select(ids[ids.length - 1], true)
    out.historian = g.achievements.unlocked.has('historian')
    // Escape closes it, without the pause menu.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    out.closed = !el.classList.contains('open') && !bm.menuOpen
    return out
  })
  expect(r).toMatchObject({
    label: true,
    open: true,
    start: ['4.6 billion years ago', true],
    list: true,
    card: 'The Great Pyramid',
    paid: 3,
    paidAgain: 3,
    saved: ['pyramids'],
    cardGone: true,
    modern: ['1969', true],
    played: true,
    timeTraveler: true,
    historian: true,
    closed: true,
  })
})

test('history atlas: old empires shaded, Find X map quiz pays once, Map Master', async ({ page }) => {
  test.setTimeout(300000)
  await page.setViewportSize({ width: 1280, height: 760 })
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 120000 })
  await page.evaluate(() => {
    for (const k of ['gayz-history-read-v1', 'gayz-map-quiz-v1', 'gayz-passport-v1']) localStorage.removeItem(k)
    const g = window.__game
    g.settings.selectedGameMode = 'worldMap'
    g.playBtn.click()
  })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 120000 })
  const r = await page.evaluate(() => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const tm = bm.tryMode
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    s._spawnAt({ lat: 40.2, lon: -3.7, biome: 'plains' })
    s._pickWeapon('rifle')
    tm._worldTravel(0.1)
    const ha = tm.worldTravel.historyAtlas
    const out = {}
    tm.cycleMap()
    tm.cycleMap()
    tm._exploredAt = 0
    tm._drawMap(performance.now() + 5000)
    document.querySelector('#world-map-bar .world-history-btn').click()
    const el = document.getElementById('world-history')
    const tap = (lat, lon) => {
      const [x, y] = ha._screen({ lat, lon })
      const rect = ha.canvas.getBoundingClientRect()
      const k = ha._ratio()
      const opt = { clientX: rect.left + x / k, clientY: rect.top + y / k, pointerId: 1, bubbles: true }
      ha.canvas.dispatchEvent(new PointerEvent('pointerdown', opt))
      ha.canvas.dispatchEvent(new PointerEvent('pointerup', opt))
    }
    // AD 30: Rome stands - tap Spain (inside it, no dots there) for its card.
    ha._select('jesus', false)
    ha.sel = null
    ha._renderCard()
    tap(40, -4)
    out.empire = [el.querySelector('.wh-card strong')?.textContent, el.querySelector('.wh-card small')?.textContent]
    // 1969: Rome is long gone, so its card closes.
    const sl = el.querySelector('.wh-slider')
    sl.value = '955'
    sl.dispatchEvent(new Event('input'))
    out.empireGone = el.querySelector('.wh-card').hidden
    // The quiz.
    el.querySelector('.wh-quiz-btn').click()
    out.quizzing = el.classList.contains('quizzing') && getComputedStyle(el.querySelector('.wh-side')).display === 'none' && !el.querySelector('.wh-quiz').hidden
    const pool = ha.quizPool.map((c) => c.name)
    out.pool = [pool.length >= 40, pool.includes('Brazil'), pool.includes('Antarctica')]
    ha._nextQuestion('Brazil')
    out.ask = el.querySelector('.wq-ask').textContent
    const coins0 = s.coins
    const br = ha.quiz.target
    tap(br.lat, br.lon)
    out.won = [ha.quiz.done, s.coins - coins0, el.querySelector('.wq-msg').textContent]
    ha._nextQuestion('Brazil')
    tap(br.lat, br.lon)
    out.again = [ha.quiz.done, s.coins - coins0, ha.quiz.streak]
    // Wrong taps: another country, the sea, then out of tries.
    ha._nextQuestion('Australia')
    tap(60, 90)
    out.wrong1 = el.querySelector('.wq-msg').textContent
    tap(0, -150)
    out.wrong2 = el.querySelector('.wq-msg').textContent
    tap(0, -150)
    out.lost = [ha.quiz.done, ha.quiz.streak, el.querySelector('.wq-next').textContent.startsWith('Next')]
    out.saved = JSON.parse(localStorage.getItem('gayz-map-quiz-v1'))
    // Map Master at 40 different countries.
    for (const n of pool) if (ha.foundSet.size < 39 && n !== 'Canada') ha.foundSet.add(n)
    ha._nextQuestion('Canada')
    out.notYet = g.achievements.unlocked.has('map_master')
    tap(ha.quiz.target.lat, ha.quiz.target.lon)
    out.master = g.achievements.unlocked.has('map_master')
    // Stop quiz brings the timeline back.
    el.querySelector('.wh-quiz-btn').click()
    out.stopped = !el.classList.contains('quizzing') && el.querySelector('.wh-quiz').hidden
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    out.closed = !el.classList.contains('open')
    return out
  })
  expect(r).toMatchObject({
    empire: ['Roman Empire', 'Empire · 27 BC – AD 476'],
    empireGone: true,
    quizzing: true,
    pool: [true, true, false],
    ask: 'Find Brazil!',
    won: ['won', 5, 'You found it! +5 coins'],
    again: ['won', 5, 2],
    wrong1: "That's Russia. Tries left: 2",
    wrong2: "That's the sea! Tries left: 1",
    lost: ['lost', 0, true],
    saved: ['Brazil'],
    notYet: false,
    master: true,
    stopped: true,
    closed: true,
  })
})

test('country cards: tap a country, its stamp unlocks the fun fact, coins once, Fact Finder', async ({ page }) => {
  test.setTimeout(300000)
  await page.setViewportSize({ width: 1280, height: 760 })
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 120000 })
  await page.evaluate(() => {
    for (const k of ['gayz-history-read-v1', 'gayz-map-quiz-v1', 'gayz-passport-v1', 'gayz-country-facts-v1']) localStorage.removeItem(k)
    const g = window.__game
    g.settings.selectedGameMode = 'worldMap'
    g.playBtn.click()
  })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 120000 })
  const r = await page.evaluate(() => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const tm = bm.tryMode
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    s._spawnAt({ lat: 40.2, lon: -3.7, biome: 'plains' })
    s._pickWeapon('rifle')
    tm._worldTravel(0.1)
    const { historyAtlas: ha, passport, countryFacts: facts } = tm.worldTravel
    const out = {}
    tm.cycleMap()
    tm.cycleMap()
    tm._exploredAt = 0
    tm._drawMap(performance.now() + 5000)
    document.querySelector('#world-map-bar .world-history-btn').click()
    const el = document.getElementById('world-history')
    const tap = (lat, lon) => {
      const [x, y] = ha._screen({ lat, lon })
      const rect = ha.canvas.getBoundingClientRect()
      const k = ha._ratio()
      const opt = { clientX: rect.left + x / k, clientY: rect.top + y / k, pointerId: 1, bubbles: true }
      ha.canvas.dispatchEvent(new PointerEvent('pointerdown', opt))
      ha.canvas.dispatchEvent(new PointerEvent('pointerup', opt))
    }
    const sl = el.querySelector('.wh-slider')
    sl.value = '1000'
    sl.dispatchEvent(new Event('input'))
    out.tip = el.querySelector('.wh-list .wh-tip')?.textContent
    const br = ha.quizPool.find((c) => c.name === 'Brazil')
    // No stamp yet: the card, but the fact is locked and pays nothing.
    passport._load()
    delete passport.stamps.Brazil
    const c0 = s.coins
    tap(br.lat, br.lon)
    const card = el.querySelector('.wh-card')
    out.locked = [card.hidden, card.querySelector('.cf-name')?.textContent, card.querySelector('.cf-rows')?.textContent, !!card.querySelector('.cf-locked'), s.coins - c0]
    // With Brazil's stamp: the fact shows and pays once.
    passport.stamps.Brazil = { d: '2026-12-07' }
    tap(br.lat, br.lon)
    out.unlocked = [card.querySelector('.cf-fact')?.textContent, card.querySelector('.cf-coins')?.textContent, s.coins - c0]
    tap(br.lat, br.lon)
    out.again = [s.coins - c0, !!card.querySelector('.cf-coins')]
    out.count = el.querySelector('.wh-count').textContent
    // The sea: nothing new opens. The close button shuts the card.
    card.querySelector('[data-close]').click()
    tap(0, -150)
    out.sea = card.hidden
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    // The passport book: tap a stamp for its card.
    passport.stamps.Japan = { d: '2026-12-06' }
    const c1 = s.coins
    document.querySelector('#world-map-bar .world-passport-btn').click()
    const book = document.getElementById('world-passport')
    book.querySelector('[data-country="Japan"]').click()
    const pc = book.querySelector('.passport-card')
    out.book = [pc.hidden, pc.querySelector('.cf-name')?.textContent, pc.querySelector('.cf-fact')?.textContent, s.coins - c1, book.querySelector('[data-country="Japan"] .passport-fact')?.textContent]
    pc.querySelector('[data-card-close]').click()
    out.bookClosed = pc.hidden && book.classList.contains('open')
    // Fact Finder at 30 read facts.
    for (const n of ['France', 'Italy', 'Peru', 'Chile', 'Kenya', 'Egypt', 'India', 'China', 'Mexico', 'Canada', 'Norway', 'Sweden', 'Finland', 'Poland', 'Spain', 'Ghana', 'Mali', 'Chad', 'Niger', 'Iran', 'Iraq', 'Oman', 'Laos', 'Nepal', 'Cuba', 'Fiji', 'Togo', 'Benin']) facts.readSet.add(n)
    out.notYet = [facts.readSet.size, g.achievements.unlocked.has('fact_finder')]
    passport.stamps.Australia = { d: '2026-12-06' }
    passport.close(tm._mapEl)
    passport.open(tm._mapEl, s, g)
    book.querySelector('[data-country="Australia"]').click()
    out.finder = g.achievements.unlocked.has('fact_finder')
    out.saved = JSON.parse(localStorage.getItem('gayz-country-facts-v1')).length
    return out
  })
  expect(r).toMatchObject({
    tip: 'Tap a country for its card.',
    locked: [false, 'Brazil', 'CapitalBrasíliaLanguagesPortuguesePeopleabout 216MFlag coloursgreen, yellow, blue, white', true, 0],
    unlocked: ['Fun fact: Most of the Amazon rainforest is in Brazil.', 'New fun fact! +3 coins', 3],
    again: [3, false],
    sea: true,
    book: [false, 'Japan', 'Fun fact: Japan has over 14,000 islands.', 3, '✓ Fun fact'],
    bookClosed: true,
    notYet: [30, false],
    finder: true,
    saved: 31,
  })
  expect(r.count).toMatch(/^0 of \d+ stories read · Facts 1\/171$/)
})

test('landmark stories: reaching a landmark opens its story, coins once, passport list, Wonder Wanderer', async ({ page }) => {
  test.setTimeout(300000)
  await page.setViewportSize({ width: 1280, height: 760 })
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 120000 })
  await page.evaluate(() => {
    for (const k of ['gayz-passport-v1', 'gayz-landmark-stories-v1']) localStorage.removeItem(k)
    const g = window.__game
    g.settings.selectedGameMode = 'worldMap'
    g.playBtn.click()
  })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 120000 })
  const r = await page.evaluate(() => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const tm = bm.tryMode
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    // France, away from Paris: the Eiffel Tower is built a short walk ahead.
    s._spawnAt({ lat: 46.5, lon: 2.5, biome: 'plains', country: 'France' })
    s._pickWeapon('rifle')
    const { landmarkStories: ls, passport } = tm.worldTravel
    const out = {}
    const plan = bm.world._landmarks.find((p) => p.nameKey === 'landmarkEiffel')
    out.placed = !!plan
    const el = () => document.getElementById('landmark-story')
    // Far away: nothing yet.
    ls.update(plan.x1 + 100, plan.z1 + 100, bm.world._landmarks, s, g)
    out.far = !el()?.classList.contains('open')
    const c0 = s.coins
    ls.update((plan.x0 + plan.x1) / 2, plan.z1 + 3, bm.world._landmarks, s, g)
    out.card = [el().classList.contains('open'), el().querySelector('.ls-name')?.textContent, el().querySelector('.ls-when')?.textContent, el().querySelector('.ls-coins')?.textContent, s.coins - c0]
    // Still close: no second pay. Walking well away closes it.
    ls.update((plan.x0 + plan.x1) / 2, plan.z1 + 4, bm.world._landmarks, s, g)
    out.stay = [el().classList.contains('open'), s.coins - c0]
    ls.update(plan.x1 + 100, plan.z1 + 100, bm.world._landmarks, s, g)
    out.away = !el().classList.contains('open')
    // Coming back soon doesn't pop it up again; after a while it shows, unpaid.
    ls.update((plan.x0 + plan.x1) / 2, plan.z1 + 3, bm.world._landmarks, s, g)
    out.soon = !el().classList.contains('open')
    ls._shownAt.clear()
    ls.update((plan.x0 + plan.x1) / 2, plan.z1 + 3, bm.world._landmarks, s, g)
    out.again = [el().classList.contains('open'), !!el().querySelector('.ls-coins'), s.coins - c0]
    el().querySelector('[data-close]').click()
    out.closed = !el().classList.contains('open')
    // The passport book lists it; tap to read again.
    tm.cycleMap()
    tm.cycleMap()
    tm._drawMap(performance.now() + 5000)
    document.querySelector('#world-map-bar .world-passport-btn').click()
    const book = document.getElementById('world-passport')
    out.bookTitle = book.querySelector('.passport-landmarks b')?.textContent
    out.chips = [book.querySelectorAll('.ls-chip').length, book.querySelectorAll('button.ls-chip').length]
    book.querySelector('[data-landmark="eiffel"]').click()
    const pc = book.querySelector('.passport-card')
    out.reread = [pc.hidden, pc.querySelector('.ls-name')?.textContent, s.coins - c0]
    passport.close(tm._mapEl)
    // Wonder Wanderer once every story is read.
    for (const k of ['liberty', 'bigben', 'colosseum', 'greatwall', 'tajmahal', 'pagoda', 'christ', 'opera', 'stbasil', 'parthenon', 'chichen', 'giza', 'brandenburg', 'windmill', 'cntower']) ls.readSet.add(k)
    out.notYet = [ls.readSet.size, g.achievements.unlocked.has('wonder_wanderer')]
    ls.markRead('burj', s, g)
    out.wanderer = g.achievements.unlocked.has('wonder_wanderer')
    out.saved = JSON.parse(localStorage.getItem('gayz-landmark-stories-v1')).length
    // Every landmark has its text in English.
    out.missing = ls.constructor && ['eiffel', 'liberty', 'bigben', 'colosseum', 'greatwall', 'tajmahal', 'pagoda', 'christ', 'opera', 'stbasil', 'parthenon', 'chichen', 'giza', 'brandenburg', 'windmill', 'cntower', 'burj'].filter((k) => !/<p class="ls-why"><b>Why:<\/b> [A-Z]/.test(ls.cardHtml(k)))
    return out
  })
  expect(r).toMatchObject({
    placed: true,
    far: true,
    card: [true, 'Eiffel Tower', 'Built: 1887 to 1889, in Paris.', 'New landmark story! +10 coins', 10],
    stay: [true, 10],
    away: true,
    soon: true,
    again: [true, false, 10],
    closed: true,
    bookTitle: 'Landmark stories: 1 of 17',
    chips: [17, 1],
    reread: [false, 'Eiffel Tower', 10],
    notYet: [16, false],
    wanderer: true,
    saved: 17,
    missing: [],
  })
})

test('where am I and true size: a round hides the map, guess pays by distance, back home; drag a country to its true size', async ({ page }) => {
  test.setTimeout(300000)
  await page.setViewportSize({ width: 1280, height: 760 })
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 120000 })
  await page.evaluate(() => {
    for (const k of ['gayz-where-am-i-v1', 'gayz-passport-v1']) localStorage.removeItem(k)
    const g = window.__game
    g.settings.selectedGameMode = 'worldMap'
    g.playBtn.click()
  })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 120000 })
  const r = await page.evaluate(() => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const tm = bm.tryMode
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    s._spawnAt({ lat: 40.2, lon: -3.7, biome: 'plains' })
    s._pickWeapon('rifle')
    tm._worldTravel(0.1)
    const { whereAmI, historyAtlas: ha, passport } = tm.worldTravel
    const out = {}
    tm.cycleMap()
    tm.cycleMap()
    tm._exploredAt = 0
    tm._drawMap(performance.now() + 5000)
    const btn = document.querySelector('#world-map-bar .world-where-btn')
    out.btn = btn.textContent
    const home = { x: tm.pos.x, z: tm.pos.z }
    const stamps0 = passport.count
    btn.click()
    out.started = whereAmI.active
    const spot = whereAmI.round.spot
    out.moved = Math.hypot(tm.pos.x - home.x, tm.pos.z - home.z) > 100
    out.mapHidden = getComputedStyle(document.getElementById('build-try-map')).display === 'none'
    out.card = document.getElementById('where-am-i-card')?.textContent
    tm._worldTravel(0.1)
    out.noStamp = passport.count === stamps0
    // M opens the guess map.
    tm.cycleMap()
    const el = document.getElementById('world-history')
    out.guessing = el.classList.contains('open') && el.classList.contains('guessing') && getComputedStyle(el.querySelector('.wh-bottom')).display === 'none'
    out.guessOff = el.querySelector('.wt-row [data-act="guess"]').disabled
    // Pin right on the spot: best coins + Sharp Eye.
    const tap = (lat, lon) => {
      const [x, y] = ha._screen({ lat, lon })
      const rect = ha.canvas.getBoundingClientRect()
      const k = ha._ratio()
      const opt = { clientX: rect.left + x / k, clientY: rect.top + y / k, pointerId: 1, bubbles: true }
      ha.canvas.dispatchEvent(new PointerEvent('pointerdown', opt))
      ha.canvas.dispatchEvent(new PointerEvent('pointerup', opt))
    }
    tap(spot.lat, spot.lon)
    const coins0 = s.coins
    el.querySelector('.wt-row [data-act="guess"]').click()
    out.paid = s.coins - coins0
    out.result = el.querySelector('.wt-msg').textContent.includes(spot.country || 'somewhere')
    out.sharp = g.achievements.unlocked.has('sharp_eye')
    el.querySelector('.wt-row [data-act="back"]').click()
    out.home = [Math.hypot(tm.pos.x - home.x, tm.pos.z - home.z) < 1, whereAmI.active, el.classList.contains('open'), document.body.classList.contains('where-am-i'), !document.getElementById('where-am-i-card')]
    out.left = whereAmI.left()
    // Round 2: close the guess map without guessing = keep looking; give up = 0 coins.
    whereAmI.start(s)
    whereAmI.openGuess()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    out.stillOn = whereAmI.active && !el.classList.contains('open')
    whereAmI.openGuess()
    const c1 = s.coins
    el.querySelector('.wt-row [data-act="giveUp"]').click()
    out.gaveUp = s.coins - c1
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    out.home2 = !whereAmI.active && Math.hypot(tm.pos.x - home.x, tm.pos.z - home.z) < 1
    // Coins by distance, and 5 a day.
    out.coinsFor = [100, 400, 900, 1900, 3900, 9000].map((km) => whereAmI.coinsFor?.(km))
    localStorage.setItem('gayz-where-am-i-v1', JSON.stringify({ d: (() => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` })(), n: 5 }))
    out.noneLeft = [whereAmI.left(), whereAmI.start(s)]
    // True Size: pick up Greenland, drag it to the equator: much smaller.
    tm.cycleMap()
    document.querySelector('#world-map-bar .world-history-btn').click()
    el.querySelector('.wh-ts-btn').click()
    out.ts = el.classList.contains('truesizing') && !el.querySelector('.wh-tool').hidden && getComputedStyle(el.querySelector('.wh-slider')).display === 'none'
    tap(72, -40)
    const copy = ha.ts.copy
    out.picked = [copy?.name, copy && copy.shape.km2 > 1.6e6 && copy.shape.km2 < 2.6e6]
    const rect = ha.canvas.getBoundingClientRect()
    const k = ha._ratio()
    const [gx, gy] = ha._screen({ lat: copy.lat, lon: copy.lon })
    const [ex, ey] = ha._screen({ lat: 2, lon: copy.lon })
    const mapWest = ha._view.west
    ha.canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: rect.left + gx / k, clientY: rect.top + gy / k, pointerId: 2, bubbles: true }))
    ha.canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: rect.left + ex / k, clientY: rect.top + ey / k, pointerId: 2, bubbles: true }))
    ha.canvas.dispatchEvent(new PointerEvent('pointerup', { clientX: rect.left + ex / k, clientY: rect.top + ey / k, pointerId: 2, bubbles: true }))
    out.dragged = [Math.abs(copy.lat - 2) < 1, ha._view.west === mapWest, ha.ts.copy === copy]
    out.smaller = el.querySelector('.wt-sub').textContent
    // Africa near the pole looks bigger.
    tap(5, 20)
    out.second = ha.ts.copy?.name
    ha.ts.copy.lat = 70
    ha._renderTool()
    out.bigger = el.querySelector('.wt-sub').textContent
    el.querySelector('.wt-row [data-act="tsReset"]').click()
    out.reset = el.querySelector('.wt-sub').textContent
    el.querySelector('.wh-ts-btn').click()
    out.tsOff = !el.classList.contains('truesizing') && el.querySelector('.wh-tool').hidden
    return out
  })
  expect(r).toMatchObject({
    btn: 'Where Am I? · 5 left',
    started: true,
    moved: true,
    mapHidden: true,
    card: 'Where Am I? · Round 1/5 todayLook around for clues, then press M to guess.',
    noStamp: true,
    guessing: true,
    guessOff: true,
    paid: 30,
    result: true,
    sharp: true,
    home: [true, false, false, false, true],
    left: 4,
    stillOn: true,
    gaveUp: 0,
    home2: true,
    noneLeft: [0, false],
    ts: true,
    picked: ['Greenland', true],
    dragged: [true, true, true],
    tsOff: true,
  })
  expect(r.smaller).toMatch(/^Here it looks only \d+% as big as at home/)
  expect(r.bigger).toMatch(/^Here it looks [\d.]+x bigger than at home/)
  expect(r.reset).toBe('Drag it north or south and watch its size change.')
  expect(r.coinsFor).toEqual([30, 20, 12, 8, 4, 1])
  expect(r.second).toBeTruthy()
})

test('explorer voyages and hello collector: ship sails stop to stop, coins once, Navigator; locals say hello, word book, Polyglot', async ({ page }) => {
  test.setTimeout(300000)
  await page.setViewportSize({ width: 1280, height: 760 })
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 120000 })
  await page.evaluate(() => {
    for (const k of ['gayz-voyages-v1', 'gayz-hello-words-v1', 'gayz-passport-v1']) localStorage.removeItem(k)
    const g = window.__game
    g.settings.selectedGameMode = 'worldMap'
    g.playBtn.click()
  })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 120000 })
  const r = await page.evaluate(() => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const tm = bm.tryMode
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    s._spawnAt({ lat: 40.2, lon: -3.7, biome: 'plains', country: 'Spain' })
    s._pickWeapon('rifle')
    const { historyAtlas: ha } = tm.worldTravel
    const out = {}
    // --- Voyages
    tm.cycleMap()
    tm.cycleMap()
    tm._drawMap(performance.now() + 5000)
    document.querySelector('#world-map-bar .world-history-btn').click()
    const el = document.getElementById('world-history')
    el.querySelector('.wh-voy-btn').click()
    out.list = [el.classList.contains('voyaging'), el.querySelectorAll('.wt-row [data-act^="voy:"]').length, getComputedStyle(el.querySelector('.wh-slider')).display, el.querySelector('.wt-sub').textContent]
    el.querySelector('[data-act="voy:columbus"]').click()
    out.first = [el.querySelector('.wt-ask').textContent, el.querySelector('.wt-msg').textContent.slice(0, 18), el.querySelector('.wt-sub').textContent]
    el.querySelector('[data-act="voyNext"]').click()
    out.sailing = [ha.voy.sailing, el.querySelector('[data-act="voyNext"]').disabled]
    const c0 = s.coins
    // Every voyage to its end (skipping the sailing): all text there, coins once each.
    const texts = []
    for (const btnId of ['columbus', 'leif', 'polo', 'battuta', 'zhenghe', 'gama', 'magellan', 'cook']) {
      if (btnId !== 'columbus') {
        el.querySelector('[data-act="voyList"]').click()
        el.querySelector(`[data-act="voy:${btnId}"]`).click()
      }
      texts.push(el.querySelector('.wt-msg').textContent)
      let n = 0
      while (!ha.voy.done && n++ < 20) {
        ha._voyArrive()
        texts.push(el.querySelector('.wt-msg').textContent)
      }
      if (btnId === 'columbus') out.end = [el.querySelector('.wt-sub').textContent, s.coins - c0, !!el.querySelector('[data-act="voyAgain"]')]
      if (btnId === 'magellan') out.notYet = g.achievements.unlocked.has('navigator')
    }
    out.stops = texts.length
    out.missing = texts.filter((x) => !x || x.startsWith('voyS_'))
    out.paid = s.coins - c0
    out.navigator = g.achievements.unlocked.has('navigator')
    el.querySelector('[data-act="voyAgain"]').click()
    while (!ha.voy.done) ha._voyArrive()
    out.again = [s.coins - c0, el.querySelector('.wt-sub').textContent]
    out.saved = JSON.parse(localStorage.getItem('gayz-voyages-v1')).length
    el.querySelector('.wh-voy-btn').click()
    out.off = [el.classList.contains('voyaging'), el.querySelector('.wh-tool').hidden]
    // Pick one again, leave it sailing for the real-time check below.
    el.querySelector('.wh-voy-btn').click()
    el.querySelector('[data-act="voy:leif"]').click()
    el.querySelector('[data-act="voyNext"]').click()
    return out
  })
  // The ship really sails to the next stop on its own.
  await page.waitForFunction(() => window.__game.buildMode.tryMode.worldTravel.historyAtlas.voy?.stop === 1, null, { timeout: 60000 })
  const h = await page.evaluate(() => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const tm = bm.tryMode
    const { historyAtlas: ha, helloCollector: hc, passport } = tm.worldTravel
    const out = {}
    out.sailed = [ha.voy.sailing, document.querySelector('#world-history .wt-sub').textContent]
    ha.close()
    // --- Hello Collector: a local turns up near you in Spain.
    tm._worldTravel(0.1)
    hc.reset()
    const me = s.bodyPos()
    out.here = passport.here
    out.pick = [hc.pickLang('Spain'), hc.pickLang('Antarctica')]
    hc._wait = 0
    hc.update(s, me, 'Spain', 0.1, g)
    const G = hc.greeter
    out.placed = !!G && G.lang === 'es' && !!G.person.group.parent
    const d = G ? Math.hypot(G.x - me.x, G.z - me.z) : -1
    out.dist = d >= 9 && d <= 24
    const card = () => document.getElementById('hello-card')
    out.notYet = !card()?.classList.contains('open')
    const c0 = s.coins
    hc.update(s, { x: G.x + 1, y: G.y, z: G.z }, 'Spain', 0.1, g)
    out.greet = [card().classList.contains('open'), card().querySelector('.hc-word')?.textContent, card().querySelector('.hc-means')?.textContent, card().querySelector('.hc-new')?.textContent, s.coins - c0, hc.words.has('es')]
    // Standing there: no second pay.
    hc.update(s, { x: G.x + 1, y: G.y, z: G.z }, 'Spain', 0.1, g)
    out.once = s.coins - c0
    // Walk far: the person goes.
    hc.update(s, { x: G.x + 200, y: G.y, z: G.z }, 'Spain', 0.1, g)
    out.gone = hc.greeter === null
    // A new language first: Canada already has "en" -> French.
    hc.collect('en', s, g)
    out.canada = hc.pickLang('Canada')
    // A word you have: card, no coins.
    hc.showCard('es', { fresh: false, paid: true, country: 'Spain' })
    out.oldCard = !card().querySelector('.hc-new')
    card().querySelector('[data-close]').click()
    out.closed = !card().classList.contains('open')
    // The word book in the passport.
    tm.cycleMap()
    tm.cycleMap()
    tm._drawMap(performance.now() + 5000)
    document.querySelector('#world-map-bar .world-passport-btn').click()
    const book = document.getElementById('world-passport')
    out.book = [book.querySelector('.passport-hello b')?.textContent, book.querySelectorAll('.hc-chip').length]
    passport.close(tm._mapEl)
    // Polyglot at 20 words.
    const langs = ['fr', 'de', 'it', 'pt', 'ja', 'zh', 'ko', 'ru', 'ar', 'hi', 'sw', 'tr', 'nl', 'sv', 'pl', 'el', 'he']
    for (const l of langs) hc.collect(l, s, g)
    out.poly19 = [hc.words.size, g.achievements.unlocked.has('polyglot')]
    hc.collect('th', s, g)
    out.poly = g.achievements.unlocked.has('polyglot')
    out.saved = JSON.parse(localStorage.getItem('gayz-hello-words-v1')).length
    // Every greeting's language has a name.
    out.badCards = ['es', 'ja', 'ber', 'cnr', 'tpi', 'gn'].filter((l) => /cfLang_|helloMeans/.test(hc.cardHtml(l)))
    out.total = hc.total
    return out
  })
  expect(r).toMatchObject({
    list: [true, 8, 'none', 'Followed to the end: 0 of 8'],
    first: ['Christopher Columbus · 1492', 'Palos, Spain, Augu', 'Stop 1 of 5'],
    sailing: [true, true],
    end: ["Journey's end! +8 coins", 8, true],
    notYet: false,
    stops: 50,
    missing: [],
    paid: 64,
    navigator: true,
    again: [64, "Journey's end!"],
    saved: 8,
    off: [false, true],
  })
  expect(h).toMatchObject({
    sailed: [false, 'Stop 2 of 4'],
    here: 'Spain',
    pick: ['es', null],
    placed: true,
    dist: true,
    notYet: true,
    greet: [true, 'Hola!', 'That\'s "hello" in Spanish.', 'New word for your word book! +5 coins', 5, true],
    once: 5,
    gone: true,
    canada: 'fr',
    oldCard: true,
    closed: true,
    book: ['Hello words: 2 of 96', 2],
    poly19: [19, false],
    poly: true,
    saved: 20,
    badCards: [],
    total: 96,
  })
})

test('flag painter and volcano map: paint a flag, coins once, Flag Painter; tap volcanoes and quakes for stories, Ring of Fire', async ({ page }) => {
  test.setTimeout(300000)
  await page.setViewportSize({ width: 1280, height: 760 })
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 120000 })
  await page.evaluate(() => {
    for (const k of ['gayz-flags-v1', 'gayz-quakes-v1']) localStorage.removeItem(k)
    const g = window.__game
    g.settings.selectedGameMode = 'worldMap'
    g.playBtn.click()
  })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 120000 })
  const r = await page.evaluate(() => {
    const g = window.__game
    const s = g.buildMode.survival
    const tm = g.buildMode.tryMode
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    s._spawnAt({ lat: 40.2, lon: -3.7, biome: 'plains', country: 'Spain' })
    s._pickWeapon('rifle')
    const { historyAtlas: ha } = tm.worldTravel
    const out = {}
    tm.cycleMap()
    tm.cycleMap()
    tm._drawMap(performance.now() + 5000)
    document.querySelector('#world-map-bar .world-history-btn').click()
    const el = document.getElementById('world-history')
    const q = (sel) => el.querySelector(sel)
    const tap = (sel) => q(sel).dispatchEvent(new MouseEvent('click', { bubbles: true }))
    // --- Flag Painter
    q('.wh-fp-btn').click()
    out.on = [el.classList.contains('flagging'), getComputedStyle(q('.wh-slider')).display, el.querySelectorAll('[data-act^="fpShape:"]').length, !!q('[data-act="fpCheck"]')]
    ha._nextFlag('France')
    out.ask = q('.wt-ask').textContent
    tap('[data-act="fpShape:v3"]')
    out.parts = el.querySelectorAll('[data-act^="fpPart:"]').length
    tap('[data-act="fpCol:b"]')
    tap('[data-act="fpPart:0"] rect')
    tap('[data-act="fpCol:w"]')
    tap('[data-act="fpPart:1"]')
    out.notReady = q('[data-act="fpCheck"]').disabled
    tap('[data-act="fpCol:r"]')
    tap('[data-act="fpPart:2"]')
    const c0 = s.coins
    tap('[data-act="fpCheck"]')
    out.right = [q('.wt-msg').textContent, q('.wt-sub').textContent, s.coins - c0, el.querySelectorAll('.fp-pair svg').length]
    // Same country again: right, but no coins.
    ha._nextFlag('France')
    tap('[data-act="fpShape:v3"]')
    for (const [n, c] of [[0, 'b'], [1, 'w'], [2, 'r']]) {
      tap(`[data-act="fpCol:${c}"]`)
      tap(`[data-act="fpPart:${n}"]`)
    }
    tap('[data-act="fpCheck"]')
    out.again = [q('.wt-sub').textContent, s.coins - c0]
    // Wrong: Japan painted as a cross -> the real flag shows too.
    ha._nextFlag('Japan')
    tap('[data-act="fpShape:nordic"]')
    tap('[data-act="fpCol:w"]')
    tap('[data-act="fpPart:0"]')
    tap('[data-act="fpCol:r"]')
    tap('[data-act="fpPart:1"]')
    tap('[data-act="fpCheck"]')
    out.wrong = [q('.wt-msg').textContent, el.querySelectorAll('.fp-pair svg').length, q('.wh-tool').classList.contains('lost'), s.coins - c0]
    // Next flag picks a new country; never France (done) while others are left.
    tap('[data-act="fpNext"]')
    out.next = [ha.fp.name !== 'Japan', ha.fp.name !== 'France', ha.fp.layout]
    // 20 right = Flag Painter.
    const names = Object.keys({ Germany: 1, Russia: 1, Netherlands: 1, Austria: 1, Hungary: 1, Bulgaria: 1, Estonia: 1, Lithuania: 1, Armenia: 1, Gabon: 1, Italy: 1, Ireland: 1, Belgium: 1, Romania: 1, Mali: 1, Ukraine: 1, Poland: 1, Sweden: 1 })
    for (const n of names) {
      ha._nextFlag(n)
      const real = { Germany: ['h3', 'kry'], Russia: ['h3', 'wbr'], Netherlands: ['h3', 'rwb'], Austria: ['h3', 'rwr'], Hungary: ['h3', 'rwg'], Bulgaria: ['h3', 'wgr'], Estonia: ['h3', 'bkw'], Lithuania: ['h3', 'ygr'], Armenia: ['h3', 'rbo'], Gabon: ['h3', 'gyb'], Italy: ['v3', 'gwr'], Ireland: ['v3', 'gwo'], Belgium: ['v3', 'kyr'], Romania: ['v3', 'byr'], Mali: ['v3', 'gyr'], Ukraine: ['h2', 'by'], Poland: ['h2', 'wr'], Sweden: ['nordic', 'by'] }[n]
      ha._flagShape(real[0])
      ;[...real[1]].forEach((c, i) => {
        ha.fp.col = c
        ha._flagPaint(i)
      })
      ha._flagCheck()
      if (!ha.fp.right) out.bad = n
    }
    out.fp19 = [ha.flagsDone.size, g.achievements.unlocked.has('flag_painter')]
    ha._nextFlag('Denmark')
    ha._flagShape('nordic')
    ha.fp.col = 'r'
    ha._flagPaint(0)
    ha.fp.col = 'w'
    ha._flagPaint(1)
    ha._flagCheck()
    out.fp20 = [ha.flagsDone.size, g.achievements.unlocked.has('flag_painter'), JSON.parse(localStorage.getItem('gayz-flags-v1')).length]
    // --- Volcano & Quake Map
    q('.wh-qk-btn').click()
    out.qkOn = [el.classList.contains('quaking'), el.classList.contains('flagging'), ha.fp, q('.wt-ask').textContent, q('.wt-sub').textContent]
    // Tap Mount Fuji on the map.
    const [fx, fy] = ha._screen({ lat: 35.36, lon: 138.73 })
    const rect = ha.canvas.getBoundingClientRect()
    const k = ha._ratio()
    const c1 = s.coins
    ha._tap(rect.left + fx / k + 2, rect.top + fy / k + 1)
    out.fuji = [ha.qk.sel, q('.wt-ask').textContent, q('.wt-sub').textContent, s.coins - c1]
    ha._quakePick('fuji')
    out.fujiAgain = s.coins - c1
    const texts = []
    for (let n = 0; n < 17; n++) {
      tap('[data-act="qkNext"]')
      texts.push(q('.wt-ask').textContent + '|' + q('.wt-msg').textContent)
    }
    out.read = [ha.quakesRead.size, s.coins - c1, g.achievements.unlocked.has('ring_of_fire')]
    out.missing = texts.filter((x) => /qkName_|qkS_/.test(x))
    out.saved = JSON.parse(localStorage.getItem('gayz-quakes-v1')).length
    q('.wh-qk-btn').click()
    out.off = [el.classList.contains('quaking'), q('.wh-tool').hidden]
    ha.close()
    return out
  })
  expect(r).toMatchObject({
    on: [true, 'none', 5, false],
    ask: 'Paint the flag of France',
    parts: 3,
    notReady: true,
    right: ["That's it - well painted!", 'Right! +4 coins', 4, 1],
    again: ['Right!', 4],
    wrong: ["Not quite. Here's the real one.", 2, true, 4],
    next: [true, true, null],
    fp19: [19, false],
    fp20: [20, true, 20],
    qkOn: [true, false, null, 'Volcanoes & Quakes', 'Stories read: 0 of 18'],
    fuji: ['fuji', 'Mount Fuji · 1707', '▲ Volcano · +2 coins', 2],
    fujiAgain: 2,
    read: [18, 36, true],
    missing: [],
    saved: 18,
    off: [false, true],
  })
  expect(r.bad).toBeUndefined()
})

// 2026-12-07 seventeenth idea list #3 + #4: souvenirs on passport stamps;
// the World Clock layer on the History Atlas (live city clocks, time quiz).
test('souvenirs and world clock: stamps show a souvenir; hour bands, real city times, quiz pays a few a day', async ({ page }) => {
  test.setTimeout(300000)
  await page.setViewportSize({ width: 1280, height: 760 })
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 120000 })
  await page.evaluate(() => {
    localStorage.removeItem('gayz-world-clock-v1')
    localStorage.setItem('gayz-passport-v1', JSON.stringify({ v: 1, s: { France: { d: '2026-12-01' } } }))
    const g = window.__game
    g.settings.selectedGameMode = 'worldMap'
    g.playBtn.click()
  })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 120000 })
  const r = await page.evaluate(() => {
    const g = window.__game
    const s = g.buildMode.survival
    const tm = g.buildMode.tryMode
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    s._spawnAt({ lat: 40.2, lon: -3.7, biome: 'plains', country: 'Spain' })
    s._pickWeapon('rifle')
    const { historyAtlas: ha } = tm.worldTravel
    const out = {}
    tm.cycleMap()
    tm.cycleMap()
    tm._drawMap(performance.now() + 5000)
    // --- Souvenirs on the passport stamps.
    document.querySelector('#world-map-bar .world-passport-btn').click()
    out.stampSv = document.querySelectorAll('#world-passport .passport-stamp .passport-sv rect').length > 0
    document.querySelector('#world-passport [data-close]')?.click()
    // --- World Clock
    document.querySelector('#world-map-bar .world-history-btn').click()
    const el = document.getElementById('world-history')
    const q = (sel) => el.querySelector(sel)
    const tap = (sel) => q(sel).dispatchEvent(new MouseEvent('click', { bubbles: true }))
    q('.wh-wc-btn').click()
    out.on = [el.classList.contains('clocking'), getComputedStyle(q('.wh-slider')).display, q('.wt-ask').textContent, q('.wh-tool').hidden, !!ha._wcTimer]
    // Tap Tokyo: its real time (Intl, Asia/Tokyo).
    const [x, y] = ha._screen({ lat: 35.68, lon: 139.69 })
    const rect = ha.canvas.getBoundingClientRect()
    const k = ha._ratio()
    ha._tap(rect.left + x / k + 1, rect.top + y / k)
    const tokyo = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())
    out.tokyo = [ha.wc.sel, q('.wt-msg').textContent.includes(tokyo)]
    // Quiz: 4 different choices, one right, wrong ones 2+ hours off.
    tap('[data-act="wcQuiz"]')
    const qz = ha.wc.quiz
    const mins = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3))
    const gap = (a, b) => Math.min(Math.abs(mins(a) - mins(b)), 1440 - Math.abs(mins(a) - mins(b)))
    out.quiz = [el.querySelectorAll('[data-act^="wcAns:"]').length, new Set(qz.choices).size, qz.choices.filter((c) => c === qz.answer).length, qz.choices.filter((c) => c !== qz.answer).every((c) => gap(c, qz.answer) >= 120), /\?$/.test(q('.wt-ask').textContent)]
    const c0 = s.coins
    // Wrong answer: no coins.
    tap(`[data-act="wcAns:${qz.choices.findIndex((c) => c !== qz.answer)}"]`)
    out.wrong = [qz.right, s.coins - c0, q('.wh-tool').classList.contains('lost'), !!q('[data-act="wcNext"]')]
    // 11 right answers: only the first 10 pay.
    let paid = 0
    for (let i = 0; i < 11; i++) {
      tap('[data-act="wcNext"]')
      const qq = ha.wc.quiz
      const before = s.coins
      tap(`[data-act="wcAns:${qq.choices.indexOf(qq.answer)}"]`)
      if (s.coins > before) paid++
    }
    out.right = [paid, s.coins - c0, q('.wt-sub').textContent, JSON.parse(localStorage.getItem('gayz-world-clock-v1')).right]
    tap('[data-act="wcMap"]')
    out.back = [ha.wc.quiz, !!q('[data-act="wcQuiz"]')]
    q('.wh-wc-btn').click()
    out.off = [el.classList.contains('clocking'), q('.wh-tool').hidden, ha._wcTimer]
    ha.close()
    return out
  })
  expect(r).toMatchObject({
    stampSv: true,
    on: [true, 'none', 'World Clock', false, true],
    tokyo: ['tokyo', true],
    quiz: [4, 4, 1, true, true],
    wrong: [false, 0, true, true],
    right: [10, 20, 'Right!', 11],
    back: [null, true],
    off: [false, true, 0],
  })
})

// 2026-12-07 seventeenth idea list #5: the Animal Atlas layer on the
// History Atlas - 20 animals where they live; first read pays; all = Zoologist.
test('animal atlas: tap an animal for its fact, coins once each, all twenty = Zoologist', async ({ page }) => {
  test.setTimeout(300000)
  await page.setViewportSize({ width: 1280, height: 760 })
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 120000 })
  await page.evaluate(() => {
    localStorage.removeItem('gayz-animals-v1')
    const g = window.__game
    g.settings.selectedGameMode = 'worldMap'
    g.playBtn.click()
  })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 120000 })
  const r = await page.evaluate(() => {
    const g = window.__game
    const s = g.buildMode.survival
    const tm = g.buildMode.tryMode
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    s._spawnAt({ lat: 40.2, lon: -3.7, biome: 'plains', country: 'Spain' })
    s._pickWeapon('rifle')
    const { historyAtlas: ha } = tm.worldTravel
    const out = {}
    tm.cycleMap()
    tm.cycleMap()
    tm._drawMap(performance.now() + 5000)
    document.querySelector('#world-map-bar .world-history-btn').click()
    const el = document.getElementById('world-history')
    const q = (sel) => el.querySelector(sel)
    const tap = (sel) => q(sel).dispatchEvent(new MouseEvent('click', { bubbles: true }))
    q('.wh-an-btn').click()
    out.on = [el.classList.contains('animaling'), getComputedStyle(q('.wh-slider')).display, q('.wt-ask').textContent, q('.wt-sub').textContent, q('.wh-an-btn').textContent]
    // Tap the panda on the map.
    const [px, py] = ha._screen({ lat: 31, lon: 103.5 })
    const rect = ha.canvas.getBoundingClientRect()
    const k = ha._ratio()
    const c1 = s.coins
    ha._tap(rect.left + px / k + 2, rect.top + py / k + 1)
    out.panda = [ha.an.sel, q('.wt-ask').textContent, q('.wt-sub').textContent, s.coins - c1, /bamboo/.test(q('.wt-msg').textContent), q('.wh-tool').classList.contains('won')]
    ha._animalPick('panda')
    out.again = s.coins - c1
    const texts = []
    for (let n = 0; n < 18; n++) {
      tap('[data-act="anNext"]')
      texts.push(q('.wt-ask').textContent + '|' + q('.wt-msg').textContent + '|' + q('.wt-sub').textContent)
    }
    out.nineteen = [ha.animalsRead.size, g.achievements.unlocked.has('zoologist')]
    tap('[data-act="anNext"]')
    texts.push(q('.wt-ask').textContent + '|' + q('.wt-msg').textContent + '|' + q('.wt-sub').textContent)
    out.read = [ha.animalsRead.size, s.coins - c1, g.achievements.unlocked.has('zoologist')]
    out.missing = texts.filter((x) => /anName_|anS_|anHome_/.test(x))
    out.saved = JSON.parse(localStorage.getItem('gayz-animals-v1')).length
    // Volcanoes button switches layers cleanly.
    q('.wh-qk-btn').click()
    out.swap = [el.classList.contains('animaling'), el.classList.contains('quaking'), ha.an]
    q('.wh-qk-btn').click()
    out.off = [el.classList.contains('quaking'), q('.wh-tool').hidden]
    ha.close()
    return out
  })
  expect(r).toMatchObject({
    on: [true, 'none', 'Animal Atlas', 'Animals read: 0 of 20', '✕ Stop Animals'],
    panda: ['panda', 'Giant panda', 'Mountains of central China · +2 coins', 2, true, true],
    again: 2,
    nineteen: [19, false],
    read: [20, 40, true],
    missing: [],
    saved: 20,
    swap: [false, true, null],
    off: [false, true],
  })
})

// 2026-12-07 eighteenth idea list #4: the Food Atlas layer on the History
// Atlas - 24 dishes on their countries; first read pays; all = Food Critic;
// "Which country?" quiz pays a few a day.
test('food atlas: tap a dish for its story, coins once each, all = Food Critic; country quiz pays', async ({ page }) => {
  test.setTimeout(300000)
  await page.setViewportSize({ width: 1280, height: 760 })
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 120000 })
  await page.evaluate(() => {
    localStorage.removeItem('gayz-foods-v1')
    localStorage.removeItem('gayz-food-quiz-v1')
    const g = window.__game
    g.settings.selectedGameMode = 'worldMap'
    g.playBtn.click()
  })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 120000 })
  const r = await page.evaluate(() => {
    const g = window.__game
    const s = g.buildMode.survival
    const tm = g.buildMode.tryMode
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    s._spawnAt({ lat: 40.2, lon: -3.7, biome: 'plains', country: 'Spain' })
    s._pickWeapon('rifle')
    const { historyAtlas: ha } = tm.worldTravel
    const out = {}
    tm.cycleMap()
    tm.cycleMap()
    tm._drawMap(performance.now() + 5000)
    document.querySelector('#world-map-bar .world-history-btn').click()
    const el = document.getElementById('world-history')
    const q = (sel) => el.querySelector(sel)
    const tap = (sel) => q(sel).dispatchEvent(new MouseEvent('click', { bubbles: true }))
    q('.wh-fd-btn').click()
    out.on = [el.classList.contains('fooding'), getComputedStyle(q('.wh-slider')).display, q('.wt-ask').textContent, q('.wt-sub').textContent, q('.wh-fd-btn').textContent]
    // Tap the paella on the map (Spain).
    const [px, py] = ha._screen({ lat: 40, lon: -3.7 })
    const rect = ha.canvas.getBoundingClientRect()
    const k = ha._ratio()
    const c1 = s.coins
    ha._tap(rect.left + px / k + 2, rect.top + py / k + 1)
    out.paella = [ha.fd.sel, q('.wt-ask').textContent, q('.wt-sub').textContent, s.coins - c1, /Valencia/.test(q('.wt-msg').textContent), q('.wh-tool').classList.contains('won')]
    ha._foodPick('paella')
    out.again = s.coins - c1
    const texts = []
    for (let n = 0; n < 22; n++) {
      tap('[data-act="fdNext"]')
      texts.push(q('.wt-ask').textContent + '|' + q('.wt-msg').textContent + '|' + q('.wt-sub').textContent)
    }
    out.most = [ha.foodsRead.size, g.achievements.unlocked.has('food_critic')]
    tap('[data-act="fdNext"]')
    texts.push(q('.wt-ask').textContent + '|' + q('.wt-msg').textContent)
    out.read = [ha.foodsRead.size, s.coins - c1, g.achievements.unlocked.has('food_critic')]
    out.missing = texts.filter((x) => /fdName_|fdS_|fdFrom_/.test(x))
    out.saved = JSON.parse(localStorage.getItem('gayz-foods-v1')).length
    // The quiz: a dish + 4 countries; dishes hide on the map.
    tap('[data-act="fdQuiz"]')
    const qz = ha.fd.quiz
    const btns = [...el.querySelectorAll('[data-act^="fdAns:"]')]
    out.quiz = [btns.length, new Set(btns.map((b) => b.textContent)).size, qz.choices.includes(qz.id), /^Which country is .+ from\?$/.test(q('.wt-ask').textContent)]
    const c2 = s.coins
    btns[qz.choices.indexOf(qz.id)].dispatchEvent(new MouseEvent('click', { bubbles: true }))
    out.right = [ha.fd.quiz.right, s.coins - c2, q('.wh-tool').classList.contains('won'), /^Right!/.test(q('.wt-msg').textContent)]
    // A wrong answer: the right one shows, no coins.
    tap('[data-act="fdQuiz"]')
    const q2 = ha.fd.quiz
    const c3 = s.coins
    ha._foodAnswer(q2.choices.findIndex((c) => c !== q2.id))
    out.wrong = [ha.fd.quiz.right, s.coins - c3, q('.wh-tool').classList.contains('lost'), el.querySelectorAll('.wc-ans.right').length]
    // Ten paid a day, then right answers pay nothing.
    for (let n = 0; n < 12; n++) {
      ha._foodAsk()
      ha._foodAnswer(ha.fd.quiz.choices.indexOf(ha.fd.quiz.id))
    }
    out.cap = JSON.parse(localStorage.getItem('gayz-food-quiz-v1')).n
    tap('[data-act="fdMap"]')
    out.map = ha.fd.quiz
    q('.wh-an-btn').click()
    out.swap = [el.classList.contains('fooding'), el.classList.contains('animaling'), ha.fd]
    q('.wh-an-btn').click()
    ha.close()
    return out
  })
  expect(r).toMatchObject({
    on: [true, 'none', 'Food Atlas', 'Dishes read: 0 of 24', '✕ Stop Food'],
    paella: ['paella', 'Paella · Spain', '+2 coins · Dishes read: 1 of 24', 2, true, true],
    again: 2,
    most: [23, false],
    read: [24, 48, true],
    missing: [],
    saved: 24,
    quiz: [4, 4, true, true],
    right: [true, 2, true, true],
    wrong: [false, 0, true, 1],
    cap: 10,
    map: null,
    swap: [false, true, null],
  })
})

// 2026-12-11 eighteenth idea list #5: the Ocean Currents layer on the
// History Atlas - 13 currents with flowing arrows; first read pays; all =
// Oceanographer; drop a bottle in the sea and it drifts until it washes up.
test('ocean currents: tap a current for its story, coins once each, all = Oceanographer; bottle drifts ashore', async ({ page }) => {
  test.setTimeout(300000)
  await page.setViewportSize({ width: 1280, height: 760 })
  await page.goto('/')
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 120000 })
  await page.evaluate(() => {
    localStorage.removeItem('gayz-currents-v1')
    localStorage.removeItem('gayz-current-bottle-v1')
    const g = window.__game
    g.settings.selectedGameMode = 'worldMap'
    g.playBtn.click()
  })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 120000 })
  const r = await page.evaluate(async () => {
    const g = window.__game
    const s = g.buildMode.survival
    const tm = g.buildMode.tryMode
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    s._spawnAt({ lat: 40.2, lon: -3.7, biome: 'plains', country: 'Spain' })
    s._pickWeapon('rifle')
    const { historyAtlas: ha } = tm.worldTravel
    const out = {}
    tm.cycleMap()
    tm.cycleMap()
    tm._drawMap(performance.now() + 5000)
    document.querySelector('#world-map-bar .world-history-btn').click()
    const el = document.getElementById('world-history')
    const q = (sel) => el.querySelector(sel)
    const tap = (sel) => q(sel).dispatchEvent(new MouseEvent('click', { bubbles: true }))
    q('.wh-oc-btn').click()
    out.on = [el.classList.contains('currenting'), getComputedStyle(q('.wh-slider')).display, q('.wt-ask').textContent, q('.wt-sub').textContent, q('.wh-oc-btn').textContent]
    // The arrows flow by themselves.
    // (Up to 4 s: a real city nearby - Madrid - may be being built on a
    // slow machine, Real World plan batch 3.)
    const t0 = ha.oc.t
    for (let i = 0; i < 20 && ha.oc.t <= t0; i++) await new Promise((res) => setTimeout(res, 200))
    out.flows = ha.oc.t > t0
    // Tap the Gulf Stream (a point on its line).
    const [px, py] = ha._screen({ lat: 35, lon: -74.5 })
    const rect = ha.canvas.getBoundingClientRect()
    const k = ha._ratio()
    const c1 = s.coins
    ha._tap(rect.left + px / k + 2, rect.top + py / k + 1)
    out.gulf = [ha.oc.sel, q('.wt-ask').textContent, q('.wt-sub').textContent, s.coins - c1, /Franklin/.test(q('.wt-msg').textContent), q('.wh-tool').classList.contains('won')]
    ha._currentPick('gulfstream')
    out.again = s.coins - c1
    const texts = []
    for (let n = 0; n < 11; n++) {
      tap('[data-act="ocNext"]')
      texts.push(q('.wt-ask').textContent + '|' + q('.wt-msg').textContent)
    }
    out.most = [ha.currentsRead.size, g.achievements.unlocked.has('oceanographer')]
    tap('[data-act="ocNext"]')
    texts.push(q('.wt-ask').textContent + '|' + q('.wt-msg').textContent)
    out.read = [ha.currentsRead.size, s.coins - c1, g.achievements.unlocked.has('oceanographer')]
    out.missing = texts.filter((x) => /ocName_|ocS_|ocWarm|ocCold/.test(x))
    out.saved = JSON.parse(localStorage.getItem('gayz-currents-v1')).length
    // Bottle: a tap on land is refused; a tap off Florida drifts ashore.
    ha._view = ha._worldView()
    tap('[data-act="ocDrop"]')
    out.dropAsk = [ha.oc.drop, q('.wt-ask').textContent, !!q('[data-act="ocCancel"]')]
    const at = (lat, lon) => {
      const [x, y] = ha._screen({ lat, lon })
      const rr = ha.canvas.getBoundingClientRect()
      ha._tap(rr.left + x / k, rr.top + y / k)
    }
    at(50, 15) // Europe
    out.land = [ha.oc.drop, ha.oc.bottle, /land/.test(q('.wt-msg').textContent)]
    at(30, -76)
    const b = ha.oc.bottle
    // (A fixed wander: with a random one, about 1 bottle in 300 stays at sea.)
    if (b) b.seed = 1
    out.dropped = [ha.oc.drop, !!b, b && Math.abs(b.lat - 30) < 2]
    ha._ocDrift(800)
    out.ashore = [b.done, b.days < 730, b.km > 1000, /Washed up near .+ after \d+ days/.test(q('.wt-msg').textContent), q('.wh-tool').classList.contains('won'), /Longest trip yet!/.test(q('.wt-sub').textContent)]
    out.best = JSON.parse(localStorage.getItem('gayz-current-bottle-v1'))
    out.drawn = (() => { ha._draw(); return true })()
    q('.wh-fd-btn').click()
    out.swap = [el.classList.contains('currenting'), el.classList.contains('fooding'), ha.oc]
    q('.wh-fd-btn').click()
    ha.close()
    return out
  })
  expect(r).toMatchObject({
    on: [true, 'none', 'Ocean Currents', 'Currents read: 0 of 13', '✕ Stop Currents'],
    flows: true,
    gulf: ['gulfstream', 'Gulf Stream · warm', '+2 coins · Currents read: 1 of 13', 2, true, true],
    again: 2,
    most: [12, false],
    read: [13, 26, true],
    missing: [],
    saved: 13,
    dropAsk: [true, 'Drift Bottle', true],
    land: [true, null, true],
    dropped: [false, true, true],
    ashore: ['shore', true, true, true, true, true],
    best: { n: 1 },
    drawn: true,
    swap: [false, true, null],
  })
  expect(r.best.best).toBeGreaterThan(1000)
})
