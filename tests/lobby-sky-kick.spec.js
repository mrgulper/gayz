// Lobby Sky + Host Kick (BuildSky.lobbySky, HostKick.js, 2026-12-19,
// twenty-third idea list #9 and #10).
import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { createServer, joinServer, leaveServer, listServers, syncServer } from '../api/_lib/servers.js'
import { LOBBY_CUP_MODES, LOBBY_GUNS, LOBBY_WEATHERS, LOBBY_ZOMBIES, changedRules, cleanLobbyRules, defaultLobbyRules, rewardMult } from '../src/game/LobbyRules.js'
import { lobbyCode, readLobbyCode } from '../src/game/ShareCodes.js'
import en from '../src/game/i18n/twentythird910-en.js'
import zh from '../src/game/i18n/twentythird910-zh.js'
import hi from '../src/game/i18n/twentythird910-hi.js'
import es from '../src/game/i18n/twentythird910-es.js'

test('Lobby Sky and Host Kick text is in all four languages', () => {
  const keys = Object.keys(en).sort()
  for (const l of [zh, hi, es]) {
    expect(Object.keys(l).sort()).toEqual(keys)
    for (const k of keys) expect((l[k].match(/\{\w+\}/g) || []).sort(), k).toEqual((en[k].match(/\{\w+\}/g) || []).sort())
  }
})

test('Lobby Sky: rules are cleaned, pay stays the same, the weathers match the real ones, the longest code still reads', () => {
  const rule = (r) => cleanLobbyRules({ ...defaultLobbyRules(), ...r })
  expect([rule({}).hour, rule({ hour: 0 }).hour, rule({ hour: 99 }).hour, rule({ hour: 'x' }).hour]).toEqual([-1, 0, 23, -1])
  // Rules saved before this existed.
  expect(cleanLobbyRules({ max: 4 })).toMatchObject({ hour: -1, wx: '' })
  expect([rule({ wx: 'fog' }).wx, rule({ wx: 'random' }).wx, rule({ wx: '<b>' }).wx]).toEqual(['fog', '', ''])
  expect(rewardMult(rule({ hour: 12, wx: 'clear' }))).toBe(1)
  expect(changedRules(rule({ hour: 0, wx: 'fog' }))).toEqual([['hour', 0], ['wx', 'fog']])
  expect(changedRules(rule({}))).toEqual([])
  const src = readFileSync(new URL('../src/game/BuildSky.js', import.meta.url), 'utf8')
  const real = [...src.match(/export const SKY_WEATHERS = \[(.*?)\]/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1])
  expect(LOBBY_WEATHERS).toEqual(real.filter((w) => w !== 'random'))
  const big = rule({ guns: LOBBY_GUNS.slice(1).join(), zk: Object.keys(LOBBY_ZOMBIES).join(), cup: 10, cupm: Array(9).fill(LOBBY_CUP_MODES.reduce((a, b) => (b.length > a.length ? b : a))).join(), hour: 23, wx: 'veryLightRain', lives: 20, hp: 495, zh: 4.95, zc: 3.95, dmg: 4.95, spd: 1.95, boss: 19, wait: true, raffle: true, cap: true })
  const code = lobbyCode('main', big)
  expect(code.length).toBeLessThan(1200)
  expect(readLobbyCode(code).rules).toEqual(big)
})

test('Host Kick on the server: who may, staying out, letting back in', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { mode: 'main', nickname: 'Ann', pid: 'annannann', custom: true, rules: {} }, 0)
  const id = a.serverId
  const join = (nickname, pid, now) => joinServer(db, { serverId: id, nickname, ...(pid ? { pid } : {}) }, now)
  const sync = (p, body, now) => syncServer(db, { serverId: id, playerId: p.playerId, token: p.token, state: {}, ...body }, now)
  const code = (p) => p.then(() => 'ok', (e) => e.code)
  const b = await join('Bob', 'bobbobbob', 10)
  const b2 = await join('Bob', 'bobbobbob', 11)
  const c = await join('Cat', null, 12)
  expect((await sync(a, {}, 20)).kicked).toEqual([])
  // A guest can't, and isn't told about the list.
  const guest = await sync(b, { kick: [a.playerId, c.playerId] }, 30)
  expect(guest.kicked).toBeUndefined()
  expect(Object.keys(guest.players)).toHaveLength(3)
  // The host role moves on (hidden tab): the maker still decides.
  await sync(a, { state: { away: true } }, 40)
  expect((await sync(b, { kick: [a.playerId] }, 50)).host).toBe(b.playerId)
  expect(db.root.servers[id].players[a.playerId]).toBeTruthy()
  // Kicking whoever is host now makes me host; every tab of theirs goes.
  const out = await sync(a, { kick: [b.playerId, a.playerId, 'nobodyhere'] }, 60)
  expect([out.host, out.isHost]).toEqual([a.playerId, true])
  expect(Object.keys(out.players)).toEqual([c.playerId])
  expect(out.kicked).toHaveLength(1)
  expect(out.kicked[0].n).toBe('Bob')
  expect(JSON.stringify(out)).not.toContain('bobbobbob')
  expect(await code(sync(b, {}, 70))).toBe('kicked')
  expect(await code(sync(b2, {}, 70))).toBe('kicked')
  expect(await code(join('Robert', 'bobbobbob', 80))).toBe('kicked')
  expect((await sync(c, {}, 85)).players[b.playerId]).toBeUndefined()
  // A late sync that still lands doesn't bring them back.
  db.root.servers[id].players[b.playerId] = { nick: 'Bob', t: 90 }
  expect(Object.keys((await sync(a, {}, 90)).players)).toEqual([c.playerId])
  expect(db.root.servers[id].players[b.playerId]).toBeUndefined()
  // Let back in: all their slots are forgiven.
  expect((await sync(a, { unkick: [out.kicked[0].id] }, 100)).kicked).toEqual([])
  expect(db.root.servers[id].kicked || {}).toEqual({})
  const bob = await join('Bob', 'bobbobbob', 110)
  // No Player ID: that slot is out.
  await sync(a, { kick: [c.playerId] }, 120)
  expect(await code(sync(c, {}, 130))).toBe('kicked')
  // My own second tab: out, but I'm not locked out of my lobby.
  const a2 = await join('Ann', 'annannann', 140)
  await sync(a, { kick: [a2.playerId] }, 150)
  expect(await code(sync(a2, {}, 155))).toBe('kicked')
  // The maker left: the next host may. Back again, it's the maker's.
  await leaveServer(db, { serverId: id, playerId: a.playerId, token: a.token }, 160)
  expect((await sync(bob, {}, 170)).kicked).toBeDefined()
  const a3 = await join('Ann', 'annannann', 180)
  expect((await sync(bob, { kick: [a3.playerId] }, 190)).kicked).toBeUndefined()
  expect((await sync(a3, {}, 200)).kicked).toBeDefined()
  expect(JSON.stringify(await listServers(db, 210))).not.toMatch(/annannann|maker|kicked/)
  // Only custom lobbies.
  const p = await createServer(db, { nickname: 'Dan', mode: 'main' }, 0)
  const e = await joinServer(db, { serverId: p.serverId, nickname: 'Eve' }, 10)
  const plain = await syncServer(db, { serverId: p.serverId, playerId: p.playerId, token: p.token, state: {}, kick: [e.playerId] }, 20)
  expect([plain.kicked, Object.keys(plain.players)]).toEqual([undefined, [e.playerId]])
})

async function openForm(page, db) {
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
}

async function startLobby(page) {
  await page.click('#lobby-create-btn')
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net, null, { timeout: 150000 })
  await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    if (s._picking) s._pickWeapon('rifle')
    s._spawnTimer = Infinity
    s.update(0.05)
  })
}

test('Lobby Sky: set in the form, held in the game, back to normal after', async ({ page }) => {
  test.setTimeout(300000)
  await openForm(page, fakeServerDb())
  const hour = page.locator('[data-pick="hour"]')
  const num = page.locator('[data-pick-num="hour"]')
  await expect(hour.locator('option')).toHaveText([en.lobbySkyNormal, 'Day', 'Sunset', 'Night', /.+/])
  await page.selectOption('#lobby-mode', 'dm')
  await expect(hour).toHaveCount(0)
  await page.selectOption('#lobby-mode', 'koth')
  await expect(hour).toHaveCount(1)
  await page.selectOption('#lobby-mode', 'main')
  await hour.selectOption('custom')
  await expect(num).toHaveValue('8')
  await num.fill('22')
  await page.selectOption('#lobby-weather', 'thunderstorm')
  await startLobby(page)
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const { sky } = s.bm
    const out = { rules: [s.lobbyRules.hour, s.lobbyRules.wx] }
    const look = () => `${Math.round(sky.topBarLook().hours * 10) / 10} ${sky._now}`
    out.start = look()
    for (let i = 0; i < 400; i++) sky.update(5)
    out.later = look()
    // A long night never starts a Blood Moon or a Blackout.
    s.wave = 50
    const random = Math.random
    Math.random = () => 0
    s.bloodMoon.reset()
    s.blackout.reset()
    s.bloodMoon.update()
    s.blackout.update(0.05)
    Math.random = random
    out.events = [sky.bloodMoon, sky.blackout]
    // A host from before, or the Sky buttons, can't move it.
    sky.follow({ c: 10, n: 'thunderstorm', g: 'thunderstorm' })
    sky.ownerSet({ time: 'day', weather: 'clear' })
    out.followed = look()
    sky.follow(null)
    // Photo Mode's own sky, then the held one again.
    sky.photoSky('day', 'clear')
    out.photo = look()
    sky.photoSkyEnd()
    out.back = look()
    // Only the weather held: the day goes on. Only the time: weather rolls.
    sky.forGame(true)
    sky.lobbySky({ hour: -1, wx: 'fog' }, 'main')
    const c = sky._clock
    sky.update(5)
    out.wxOnly = [sky.time, sky._now, sky._clock > c]
    sky.forGame(true)
    sky.lobbySky({ hour: 12, wx: '' }, 'main')
    out.hourOnly = [look().split(' ')[0], sky.weather]
    sky.forGame(true)
    sky.lobbySky({ hour: 12, wx: 'fog' }, 'dm')
    out.dm = [sky.time, sky.weather]
    sky.forGame(false)
    out.after = sky.time !== 'held' && !sky._lobbySky
    return out
  })
  expect(r).toEqual({ rules: [22, 'thunderstorm'], start: '22 thunderstorm', later: '22 thunderstorm', events: [false, false], followed: '22 thunderstorm', photo: '12 clear', back: '22 thunderstorm', wxOnly: ['cycle', 'fog', true], hourOnly: ['12', 'random'], dm: ['cycle', 'random'], after: true })
})

test('Host Kick: from the Waiting Room and the pause menu, and what the kicked player sees', async ({ page }) => {
  test.setTimeout(300000)
  const db = fakeServerDb()
  await openForm(page, db)
  await page.check('#lobby-wait')
  await startLobby(page)
  const id = await page.evaluate(() => window.__game.buildMode.survival.net.serverId)
  const tick = () => page.evaluate(() => { const s = window.__game.buildMode.survival; s._spawnTimer = Infinity; s.update(0.05) })
  const bob = await joinServer(db, { serverId: id, nickname: '<b>Bob', pid: 'bobbobbob' })
  const cat = await joinServer(db, { serverId: id, nickname: 'Cat', pid: 'catcatcat' })
  const sync = (p) => syncServer(db, { serverId: id, playerId: p.playerId, token: p.token, state: {} })
  const poll = (fn, keep) => expect.poll(async () => { for (const p of keep) await sync(p); await tick(); return fn() }, { timeout: 60000 })
  const wait = page.locator('#play-wait-room')
  await poll(() => wait.locator('.wait-kick').count(), [bob, cat]).toBe(2)
  // One press only asks, and stops asking by itself.
  const bobBtn = wait.locator(`.wait-kick[data-pid="${bob.playerId}"]`)
  await bobBtn.click()
  await expect(bobBtn).toHaveText(en.kickSure)
  await page.evaluate(() => { window.__game.buildMode.survival.net.kickArm.until = 0 })
  await tick()
  await expect(bobBtn).toHaveText(en.kickBtn)
  await bobBtn.click()
  await bobBtn.click()
  await poll(() => wait.locator('.wait-row').count(), [cat]).toBe(2)
  await expect(sync(bob)).rejects.toMatchObject({ code: 'kicked' })
  await page.evaluate(() => { window.__game.buildMode.survival.net.goAsked = true })
  await poll(() => page.evaluate(() => window.__game.buildMode.survival.net.started), [cat]).toBe(true)
  await tick()
  // The pause menu, on a phone.
  await page.setViewportSize({ width: 375, height: 812 })
  await page.evaluate(() => { const { bm } = window.__game.buildMode.survival; if (!bm.menuOpen) bm.toggleMenu() })
  await page.click('#play-pause-kick-btn')
  const rows = page.locator('#play-kick-rows')
  await expect(rows.locator('.hc-row')).toHaveCount(2)
  await expect(rows.locator('b')).toHaveCount(0)
  const fits = await page.evaluate(() => [...document.querySelectorAll('#play-kick button')].every((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }))
  expect(fits).toBe(true)
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
  const catBtn = rows.locator(`[data-who="${cat.playerId}"]`)
  await catBtn.click()
  await expect(catBtn).toHaveText(en.kickSure)
  await catBtn.click()
  await poll(() => rows.locator('.hc-note').count(), []).toBe(1)
  await expect(sync(cat)).rejects.toMatchObject({ code: 'kicked' })
  await expect(rows.locator('.kick-btn')).toHaveCount(2)
  // Bob may come back.
  await rows.locator('.hc-row', { hasText: 'Bob' }).locator('button').click()
  await poll(() => Object.keys(db.root.servers[id].kicked || {}).length, []).toBe(1)
  await joinServer(db, { serverId: id, nickname: 'Bob', pid: 'bobbobbob' })
  await page.click('#play-kick-done')
  await expect(page.locator('#play-kick')).toBeHidden()
  await expect(page.locator('#play-pause-buttons')).toBeVisible()
  // Kicked myself: the message, and no way back in by itself.
  const me = await page.evaluate(() => { const { net } = window.__game.buildMode.survival; window.__said = []; const s = window.__game.buildMode.survival; const m = s._message; s._message = function (text, ...a) { window.__said.push(text); return m.call(this, text, ...a) }; return net.playerId })
  db.root.servers[id].kicked[me] = { n: 'Ann', at: 1 }
  delete db.root.serverSecrets[id][me]
  // (Told once. The game goes on meanwhile, so "Wave 1!" or a world event may be said too.)
  await expect.poll(() => page.evaluate((toast) => [!!window.__game.buildMode.survival.net, window.__said.filter((text) => text === toast)], en.kickYouToast), { timeout: 60000 }).toEqual([false, [en.kickYouToast]])
})
