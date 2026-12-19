// Loot Bounties + Waiting Room (LootBounties.js, WaitingRoom.js, 2026-12-19,
// twenty-third idea list #5 and #6).
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { createServer, joinServer, leaveServer, listServers, syncServer } from '../api/_lib/servers.js'
import { cleanLobbyRules } from '../src/game/LobbyRules.js'
import { lobbyCode, readLobbyCode } from '../src/game/ShareCodes.js'
import en from '../src/game/i18n/twentythird56-en.js'
import zh from '../src/game/i18n/twentythird56-zh.js'
import hi from '../src/game/i18n/twentythird56-hi.js'
import es from '../src/game/i18n/twentythird56-es.js'

test('Loot Bounties and Waiting Room text is in all four languages', () => {
  const keys = Object.keys(en).sort()
  for (const l of [zh, hi, es]) {
    expect(Object.keys(l).sort()).toEqual(keys)
    for (const k of keys) expect((l[k].match(/\{\w+\}/g) || []).sort(), k).toEqual((en[k].match(/\{\w+\}/g) || []).sort())
  }
})

async function solo(page, mode) {
  await gotoAndWaitForGame(page)
  await page.evaluate(async (m) => {
    const g = window.__game
    g.__testNoDraw = true
    localStorage.removeItem('gayz-play-saved-run')
    localStorage.setItem('gayz-ring-tutorial', '1')
    g.careerStats.totalRuns = 5
    g.careerStats.totalKills = 500
    g.settings.selectedGameMode = m
    g.playBtn.click()
    for (let i = 0; i < 600 && !g.buildMode?.survival?.active; i++) await new Promise((res) => setTimeout(res, 100))
    const s = g.buildMode.survival
    if (s._picking && !s.ring) s._pickWeapon('rifle')
    s.onboard?.end()
    s._spawnTimer = Infinity
  }, mode)
}

test('Loot Bounties: three cards with prizes, the hunt, the prize, skip and get away', async ({ page }) => {
  await solo(page, 'classic')
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const b = s.bounty
    const out = {}
    const card = () => document.getElementById('play-bounty-pick')
    const shown = () => !!card() && getComputedStyle(card()).display === 'flex'
    const pill = () => document.getElementById('pill-bounty')
    // Which waves offer one.
    const waves = []
    for (let w = 1; w <= 8; w++) { b.onWaveCleared(w); if (b.due) waves.push(w) }
    out.waves = waves.join() === '2,5,8'
    // It waits for the perk card.
    s._toSpawn = 0
    s._breakTimer = 5
    s.perks.offerCards()
    b.update(0.05)
    out.waits = !b.open && b.due
    s.perks.close()
    b.update(0.05)
    out.offered = b.open && shown() && card().querySelectorAll('[data-bounty]').length === 3
    out.twists = new Set(b.offer.map((o) => o.twist)).size === 3
    out.prizesShown = b.offer.every((o, i) => card().querySelectorAll('.bounty-prize')[i].textContent.includes(b.prizeText(o.prize)))
    // The break waits for the pick.
    s._updateWorld(0.05)
    out.breakWaits = s._breakTimer === 5
    card().querySelector('[data-bounty-skip]').click()
    out.skipped = !b.open && !shown() && !b.hunt
    s._updateWorld(0.05)
    out.breakGoes = s._breakTimer < 5
    // Every prize it can roll can be read and paid.
    let bad = 0
    for (let i = 0; i < 200; i++) {
      const used = new Set()
      for (const lv of [0, 1, 2]) {
        const p = b._rollPrize(lv, used)
        if (!b.prizeText(p) || /undefined|NaN|\{/.test(b.prizeText(p))) bad++
      }
    }
    out.prizesRead = bad === 0
    // Take the middle one: it hides far away.
    s.wave = 2
    b.offerCards()
    b.offer[1] = { level: 1, twist: 'tough', name: 3, prize: { kind: 'coins', n: 300 } }
    card().querySelector('[data-bounty="1"]').click()
    const me = s.bodyPos()
    const far = Math.hypot(b.hunt.at.x - me.x, b.hunt.at.z - me.z)
    b.update(0.05)
    out.hides = far >= 59 && far <= 86 && !b.zombie && pill().classList.contains('on') && pill().textContent.includes(String(Math.round(far)))
    b.onWaveCleared(4)
    out.oneAtATime = !b.due && !!b.hunt
    // Close to its hiding place it shows itself.
    b.hunt.at = { x: me.x + 20, z: me.z }
    const spots = s._spawnSpots
    s._spawnSpots = () => [[Math.floor(me.x) - 30, me.y, Math.floor(me.z)], [Math.floor(me.x) + 31, me.y, Math.floor(me.z)]]
    b._wait = 0
    b.update(0.05)
    s._spawnSpots = spots
    const z = b.zombie
    out.appears = !!z && s.zombies.includes(z) && z.x > me.x
    out.tough = Math.abs(z.maxHealth / s._nemesisBaseHealth() - 4.5 * 1.4) < 1e-6 && z.damageMult > 1.3 && z.tier === 'epic' && z.extra
    // Left behind, it hides again.
    z.lost = true
    s.damageZombie(z, 1e9)
    b._wait = 9
    b.update(0.05)
    out.hidesAgain = !!b.hunt && !b.zombie && s.zloot.list.length === 0
    const z2 = b.spawnAt(me.x + 10, me.y, me.z)
    s.combo.clear()
    s.damageZombie(z2, 1e9)
    const piles = s.zloot.list.filter((d) => d.item.kind === 'coins' && d.item.n === 100)
    out.paid = piles.length === 3 && !b.hunt && !pill().classList.contains('on')
    // A prize gun waits while the inventory is full.
    const gun = { kind: 'gun', id: 'rifle', r: { s: 'damage', t: 2 } }
    const keep = { h: [...s.inv.hotbar], g: [...s.inv.grid] }
    for (const list of [s.inv.hotbar, s.inv.grid]) for (let i = 0; i < list.length; i++) list[i] = { kind: 'gun', id: 'pistol', n: 1 }
    b._pay(gun, z2)
    out.owed = !!b.owed
    s.inv.grid[0] = null
    b._wait = 0
    b.update(0.05)
    out.gunCame = !b.owed && s.inv.grid[0]?.r?.t === 2
    keep.h.forEach((v, i) => { s.inv.hotbar[i] = v })
    keep.g.forEach((v, i) => { s.inv.grid[i] = v })
    // Too slow: it gets away, and the next one is offered.
    s.wave = 5
    b.offerCards()
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit3', bubbles: true }))
    out.keyPick = b.hunt?.level === 2 && b.hunt.until === 8
    b.onWaveCleared(7)
    const still = !!b.hunt
    b.onWaveCleared(8)
    out.away = still && !b.hunt && b.due
    // Not on a server, in Speedrun, or while dead.
    b.offerCards()
    s.cfg.mode = 'speedrun'
    b.update(0.05)
    out.closed = !b.open && !shown()
    b.onWaveCleared(2)
    out.speedrun = !b.due
    s.cfg.mode = 'classic'
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

test('Loot Bounties: Spin Ring games carry ring items', async ({ page }) => {
  await solo(page, 'spinRing')
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const b = s.bounty
    b.offerCards()
    const keys = b.offer.map((o) => o.prize.key.split(':')[1]).join()
    b.take(2)
    const key = b.hunt.prize.key
    const me = s.bodyPos()
    const z = b.spawnAt(me.x + 10, me.y, me.z)
    s.damageZombie(z, 1e9)
    return { allowed: b.allowed, keys, dropped: s.ringLoot.list.some((d) => d.key === key) }
  })
  expect(r).toEqual({ allowed: true, keys: 'uncommon,rare,epic', dropped: true })
})

test('Waiting Room on the server: ready, only the host starts, a hidden tab keeps the host, late joiners play', async () => {
  expect(cleanLobbyRules({ wait: true }).wait).toBe(true)
  expect(cleanLobbyRules({ wait: 'yes' }).wait).toBe(false)
  expect(readLobbyCode(lobbyCode('main', { wait: true })).rules.wait).toBe(true)
  const db = fakeServerDb()
  const a = await createServer(db, { name: 'Wait', mode: 'main', nickname: 'Ann', custom: true, rules: { wait: true } }, 0)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bob' }, 10)
  expect(b.go).toBeUndefined()
  const sync = (p, body, now) => syncServer(db, { serverId: a.serverId, playerId: p.playerId, token: p.token, state: {}, ...body }, now)
  await sync(a, {}, 20)
  expect((await listServers(db, 25))[0].waiting).toBe(true)
  const bob = await sync(b, { rdy: true, go: true }, 30)
  expect(bob.go).toBeUndefined()
  expect((await sync(a, { state: { away: true } }, 40)).rdy).toEqual({ [b.playerId]: 1 })
  // The host's tab is hidden: still the host while waiting.
  expect((await sync(b, { rdy: false }, 50)).host).toBe(a.playerId)
  expect((await sync(a, {}, 60)).rdy).toEqual({})
  expect((await sync(a, { go: true }, 70)).go).toBe(1)
  expect((await sync(b, {}, 80)).go).toBe(1)
  expect((await joinServer(db, { serverId: a.serverId, nickname: 'Cat' }, 90)).go).toBe(true)
  expect((await listServers(db, 95))[0].waiting).toBeUndefined()
  // Once it runs, a hidden host hands over as before.
  await sync(a, { state: { away: true } }, 100)
  expect((await sync(b, {}, 110)).host).toBe(b.playerId)
  // A lobby without the rule never waits.
  const p = await createServer(db, { nickname: 'Dan', mode: 'main', custom: true, rules: {} }, 0)
  const out = await syncServer(db, { serverId: p.serverId, playerId: p.playerId, token: p.token, state: {}, go: true, rdy: true }, 10)
  expect([out.go, out.rdy]).toEqual([undefined, undefined])
})

test('Waiting Room: the game holds still until the host starts; a guest gets Ready', async ({ page }) => {
  test.setTimeout(300000)
  const db = fakeServerDb()
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  await page.exposeFunction('__srv', async (name, body) => {
    try { return { ok: await fns[name](body) } } catch (err) { return { err: err.code || 'server' } }
  })
  await gotoAndWaitForGame(page)
  await page.evaluate(() => {
    const g = window.__game
    g.__testNoDraw = true
    const call = async (name, body) => {
      const r = await window.__srv(name, body)
      if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
      return r.ok
    }
    g.__serversBackendForTests = Object.fromEntries(['list', 'create', 'join', 'leave', 'sync'].map((n) => [n, (b) => call(n, b)]))
    g.settings.nickname = 'Ann'
    g.settings.playWeapon = 'rifle'
    g._openServerPanel()
  })
  await page.click('#server-tab-custom')
  await page.click('#server-create-btn')
  await page.fill('#lobby-name', 'Wait Here')
  await page.selectOption('#lobby-mode', 'koth')
  await page.check('#lobby-wait')
  await page.click('#lobby-create-btn')
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net, null, { timeout: 150000 })
  await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    if (s._picking) s._pickWeapon('rifle')
    s.update(0.05)
  })
  const room = page.locator('#play-wait-room')
  await expect(room).toBeVisible()
  await expect(room.locator('.wait-row')).toHaveCount(1)
  await expect(room.locator('[data-wait="start"]')).toHaveText(en.waitStart)
  await expect(room.locator('[data-wait="ready"]')).toHaveCount(0)
  const held = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const left = s.party.left
    s.bm._keys.add('KeyW')
    for (let i = 0; i < 20; i++) s.update(0.05)
    return { still: s.party.left === left && s.party.phase === 'wait', keys: s.bm._keys.size }
  })
  expect(held).toEqual({ still: true, keys: 0 })
  const id = await page.evaluate(() => window.__game.buildMode.survival.net.serverId)
  const bob = await joinServer(db, { serverId: id, nickname: '<b>Bob' })
  const sync = (body) => syncServer(db, { serverId: id, playerId: bob.playerId, token: bob.token, state: {}, ...body })
  await sync({ rdy: false })
  const tick = () => page.evaluate(() => window.__game.buildMode.survival.update(0.05))
  await expect.poll(async () => { await tick(); await sync({ rdy: false }); return room.locator('.wait-row').count() }, { timeout: 60000 }).toBe(2)
  await expect(room.locator('[data-wait="start"]')).toContainText('0')
  await expect.poll(async () => { await sync({ rdy: true }); await tick(); return room.locator('.wait-row.ready').count() }, { timeout: 60000 }).toBe(2)
  await expect(room.locator('b')).toHaveCount(0)
  await expect(room.locator('[data-wait="start"]')).toHaveText(en.waitStart)
  // What a guest sees.
  const guest = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const { net } = s
    const was = net.isHost
    net.isHost = false
    s.waitRoom._render()
    const el = document.getElementById('play-wait-room')
    const before = el.querySelector('[data-wait="ready"]').textContent
    el.querySelector('[data-wait="ready"]').click()
    const out = { before, after: el.querySelector('[data-wait="ready"]').textContent, ready: net.ready, start: !!el.querySelector('[data-wait="start"]') }
    net.isHost = was
    s.waitRoom._render()
    return out
  })
  expect(guest).toEqual({ before: en.waitReadyBtn, after: en.waitUnready, ready: true, start: false })
  await page.evaluate(() => document.querySelector('#play-wait-room [data-wait="start"]').click())
  await page.waitForFunction(() => window.__game.buildMode.survival.net.started, null, { timeout: 60000 })
  const going = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const left = s.party.left
    s.update(0.05)
    s.update(0.05)
    return { moves: s.party.left < left || s.party.phase !== 'wait', shown: document.getElementById('play-wait-room').style.display }
  })
  expect(going).toEqual({ moves: true, shown: 'none' })
  expect((await sync({})).go).toBe(1)
})
