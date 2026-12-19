// Zombie Picker + Lives Rule (ZombiePicker.js, LivesRule.js, 2026-12-19,
// twenty-third idea list #7 and #8).
import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { createServer, joinServer, leaveServer, listServers, syncServer } from '../api/_lib/servers.js'
import { LOBBY_CUP_MODES, LOBBY_GUNS, LOBBY_ZOMBIES, ZOMBIE_PRESETS, cleanLobbyRules, cleanZombieKinds, defaultLobbyRules, rewardMult, zombiePresetOf } from '../src/game/LobbyRules.js'
import { lobbyCode, readLobbyCode } from '../src/game/ShareCodes.js'
import en from '../src/game/i18n/twentythird78-en.js'
import zh from '../src/game/i18n/twentythird78-zh.js'
import hi from '../src/game/i18n/twentythird78-hi.js'
import es from '../src/game/i18n/twentythird78-es.js'

test('Zombie Picker and Lives Rule text is in all four languages', () => {
  const keys = Object.keys(en).sort()
  for (const l of [zh, hi, es]) {
    expect(Object.keys(l).sort()).toEqual(keys)
    for (const k of keys) expect((l[k].match(/\{\w+\}/g) || []).sort(), k).toEqual((en[k].match(/\{\w+\}/g) || []).sort())
  }
})

test('Zombie Picker and Lives Rule: rules are cleaned, easy kinds earn less, the longest share code still reads', () => {
  expect(cleanZombieKinds('brute,zombie,<b>,brute,toString')).toBe('zombie,brute')
  expect(cleanZombieKinds(['brute'])).toBe('')
  for (const [k, v] of Object.entries(ZOMBIE_PRESETS)) {
    expect(cleanZombieKinds(v), k).toBe(v)
    expect(zombiePresetOf(v)).toBe(k)
  }
  const rule = (r) => cleanLobbyRules({ ...defaultLobbyRules(), ...r })
  expect(rule({ lives: 999 }).lives).toBe(20)
  expect(rule({ lives: 'x' }).lives).toBe(0)
  expect(rewardMult(rule({ zk: 'crawler' }))).toBeLessThan(0.7)
  expect(rewardMult(rule({ zk: 'brute' }))).toBe(1)
  // Hard kinds don't pay back other easy rules.
  expect(rewardMult(rule({ zk: 'brute', dmg: 2 }))).toBe(rewardMult(rule({ dmg: 2 })))
  const long = LOBBY_CUP_MODES.filter((m) => m.length > 6).slice(0, 9)
  const big = rule({ cup: 10, cupm: long.join(), guns: LOBBY_GUNS.slice(1).join(), zk: Object.keys(LOBBY_ZOMBIES).join(), lives: 3 })
  expect(readLobbyCode(lobbyCode('main', big))).toEqual({ mode: 'main', rules: big })
})

test('Lives Rule on the server: counted, kept after leaving, only the host restarts once all are out', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { mode: 'main', nickname: 'Ann', pid: 'annannann', custom: true, rules: { lives: 2 } }, 0)
  const join = (now) => joinServer(db, { serverId: a.serverId, nickname: 'Bob', pid: 'bobbobbob' }, now)
  let b = await join(10)
  expect(b.lu).toBeUndefined()
  const sync = (p, body, now) => syncServer(db, { serverId: a.serverId, playerId: p.playerId, token: p.token, state: {}, ...body }, now)
  expect(await sync(a, { lu: { r: 0, n: 1 } }, 20)).toMatchObject({ lr: 0 })
  expect((await sync(b, { lu: { r: 0, n: 2 } }, 30)).lo).toBeUndefined()
  // The host can't restart while someone is still in.
  expect((await sync(a, { lu: { r: 0, n: 1 }, lr: true }, 40)).lr).toBe(0)
  // Leaving and coming back doesn't give new lives.
  await leaveServer(db, { serverId: a.serverId, playerId: b.playerId, token: b.token }, 50)
  b = await join(60)
  expect(b.lu).toBe(2)
  expect(b.rules.lives).toBe(2)
  expect((await sync(a, { lu: { r: 0, n: 2 } }, 70)).lo).toBe(1)
  // A guest can't restart.
  expect(await sync(b, { lu: { r: 0, n: 2 }, lr: true }, 80)).toMatchObject({ lr: 0, lo: 1 })
  expect((await sync(a, { lu: { r: 0, n: 2 }, lr: true }, 90)).lr).toBe(1)
  // An old count from the last round is ignored.
  const late = await sync(b, { lu: { r: 0, n: 2 } }, 100)
  expect([late.lr, late.lo]).toEqual([1, undefined])
  expect(db.root.servers[a.serverId].lv).toBeUndefined()
  expect(db.root.servers[a.serverId].players[b.playerId].lu).toBe(0)
  const c = await joinServer(db, { serverId: a.serverId, nickname: 'Cat' }, 110)
  expect([c.lr, c.lu]).toEqual([1, undefined])
  // No rule, or a mode without respawns: nothing is kept.
  for (const [mode, rules] of [['main', {}], ['koth', { lives: 2 }]]) {
    const p = await createServer(db, { mode, nickname: 'Dan', custom: true, rules }, 0)
    const out = await syncServer(db, { serverId: p.serverId, playerId: p.playerId, token: p.token, state: {}, lu: { r: 0, n: 5 }, lr: true }, 10)
    expect([out.lr, out.lo]).toEqual([undefined, undefined])
  }
})

test('Zombie Picker: the typed-out kinds match the real ones', () => {
  // Read as text: the game files need a browser.
  const read = (file) => [...readFileSync(new URL(`../src/game/${file}`, import.meta.url), 'utf8').matchAll(/^ {2}(\w+): \{ hp: ([\d.]+), speed: ([\d.]+), damage: ([\d.]+)(.*)$/gm)]
  const real = [...read('ZombieKinds.js'), ...read('SkeletonModels.js')].filter((m) => !m[5].includes('waves: false'))
  expect([...real.map((m) => m[1]), 'zombie'].sort()).toEqual(Object.keys(LOBBY_ZOMBIES).sort())
  for (const [, id, hp, speed, damage] of real) expect(Math.abs(hp * damage * Math.sqrt(speed) - LOBBY_ZOMBIES[id]), id).toBeLessThan(0.02)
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

test('Zombie Picker: pick kinds in the form, and the waves bring only those', async ({ page }) => {
  test.setTimeout(300000)
  await openForm(page, fakeServerDb())
  const pick = page.locator('#lobby-zombies')
  await expect(page.locator('[data-zombie]')).toHaveCount(0)
  await pick.selectOption('fast')
  await expect(page.locator('#lobby-reward')).toContainText('%')
  await pick.selectOption('custom')
  await expect(page.locator('[data-zombie]:checked')).toHaveCount(3)
  // Nothing ticked: the plain zombie comes in.
  for (const id of ['rogue', 'beast', 'skinny']) await page.click(`[data-zombie="${id}"]`)
  await expect(page.locator('[data-zombie]:checked')).toHaveCount(1)
  await expect(page.locator('[data-zombie="zombie"]')).toBeChecked()
  await page.click('[data-zombie="brute"]')
  await page.click('[data-zombie="warrior"]')
  // Not for modes without waves.
  await page.selectOption('#lobby-mode', 'koth')
  await expect(pick).toHaveCount(0)
  await expect(page.locator('[data-pick="lives"]')).toHaveCount(0)
  await page.selectOption('#lobby-mode', 'td')
  await expect(pick).toHaveCount(1)
  await expect(page.locator('[data-pick="lives"]')).toHaveCount(0)
  await page.selectOption('#lobby-mode', 'main')
  await pick.selectOption('custom')
  for (const b of await page.locator('[data-zombie]').all()) await b.setChecked(['zombie', 'brute', 'warrior'].includes(await b.getAttribute('data-zombie')))
  await startLobby(page)
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    const out = { zk: s.lobbyRules.zk }
    const me = s.bodyPos()
    const at = [[Math.floor(me.x) + 400, Math.floor(me.y), Math.floor(me.z)]]
    const realm = s._realmAt
    const cave = s._inCave
    s._realmAt = () => null
    s._inCave = () => false
    const run = (fn, n = 60) => {
      const seen = new Set()
      for (let i = 0; i < n; i++) {
        const before = s.zombies.length
        fn()
        for (const z of s.zombies.slice(before)) { seen.add(z.boss ? 'boss' : z.kind || 'zombie'); s._removeZombie(z) }
        s.zombies.length = before
      }
      return [...seen].sort().join()
    }
    for (let i = 0; i < 300 && !run(() => s._spawnZombie(at), 30).includes('warrior'); i++) await new Promise((res) => setTimeout(res, 100))
    s.wave = 1
    out.wave = run(() => s._spawnZombie(at))
    out.extra = run(() => s._extraZombie(me.x + 400, me.y, me.z))
    out.forced = run(() => s._extraZombie(me.x + 400, me.y, me.z, 'drowned'), 3)
    out.boss = run(() => { s._bossPending = 1; s._spawnZombie(at) }, 2)
    s._realmAt = () => 'heaven'
    out.heaven = run(() => s._spawnZombie(at), 20).includes('brute')
    s._realmAt = realm
    s._inCave = cave
    return out
  })
  expect(r).toMatchObject({ zk: 'zombie,warrior,brute', wave: 'brute,warrior,zombie', extra: 'brute,warrior,zombie', forced: 'drowned', boss: 'boss', heaven: false })
})

test('Lives Rule: the card counts down, watching, a revive, game over and a new round', async ({ page }) => {
  test.setTimeout(300000)
  const db = fakeServerDb()
  await openForm(page, db)
  await page.selectOption('[data-pick="lives"]', 'custom')
  await page.fill('[data-pick-num="lives"]', '2')
  await startLobby(page)
  const id = await page.evaluate(() => window.__game.buildMode.survival.net.serverId)
  const again = page.locator('#build-play-again-btn')
  const line = page.locator('#build-play-over-lives')
  const card = page.locator('#build-play-over')
  const tick = () => page.evaluate(() => { const s = window.__game.buildMode.survival; s._spawnTimer = Infinity; s.update(0.05) })
  const die = () => page.evaluate(() => { const s = window.__game.buildMode.survival; s._die(); s.update(0.05) })
  await tick()
  await expect(page.locator('#pill-lives')).toHaveText('Lives: 2')
  // Alone: a life less, and Respawn still works.
  await die()
  await expect(line).toHaveText('Lives left: 1')
  await expect(again).toHaveText('Respawn')
  await again.click()
  await tick()
  await expect(card).toBeHidden()
  await expect(page.locator('#pill-lives')).toHaveText('Lives: 1')
  await expect(page.locator('#pill-lives')).toHaveClass(/low/)
  // A friend is here: the last death makes me a ghost, and the card has Watch.
  const bob = await joinServer(db, { serverId: id, nickname: 'Bob', pid: 'bobbobbob' })
  const bobSync = (body = {}) => syncServer(db, { serverId: id, playerId: bob.playerId, token: bob.token, lu: { r: 0, n: 0 }, ...body, state: { x: 900, y: 20, z: 900, ...body.state } })
  const poll = (fn, body) => expect.poll(async () => { await bobSync(body); await tick(); return page.evaluate(fn) }, { timeout: 60000 })
  await poll(() => [...window.__game.buildMode.survival.net.players.values()].some((p) => p.seen && !p.dead)).toBe(true)
  await die()
  expect(await page.evaluate(() => window.__game.buildMode.survival.ghosts.on)).toBe(true)
  await page.evaluate(() => { const s = window.__game.buildMode.survival; s.ghosts.waited = 999; s.update(0.05) })
  await expect(card).toBeVisible()
  await expect(line).toHaveText(en.livesOut)
  await expect(again).toHaveText(en.livesWatch)
  await again.click()
  await expect(card).toBeHidden()
  expect(await page.evaluate(() => { const s = window.__game.buildMode.survival; s.update(0.05); return [s.dead, s.ghosts.on, s._overEl.style.display] })).toEqual([true, true, 'none'])
  // Revived: that life comes back.
  const revived = await page.evaluate(() => { const s = window.__game.buildMode.survival; s.ghosts._revived({ nick: 'Bob' }); s.update(0.05); return [s.dead, s.net.livesUsed] })
  expect(revived).toEqual([false, 1])
  // Both out: Game Over for everyone, only the host can start again.
  await die()
  await poll(() => window.__game.buildMode.survival.net.livesOver, { lu: { r: 0, n: 2 }, state: { dead: true } }).toBe(true)
  await tick()
  await expect(card).toBeVisible()
  await expect(page.locator('#build-play-over-title')).toHaveText(en.livesOverTitle)
  await expect(again).toHaveText('Play Again')
  await expect(again).toBeEnabled()
  const guest = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const b = document.getElementById('build-play-again-btn')
    s.net.isHost = false
    s.lives.card()
    const out = [b.textContent, b.disabled]
    s.net.isHost = true
    s.lives.card()
    return out
  })
  expect(guest).toEqual([en.livesWaitHost, true])
  await page.evaluate(() => { window.__game.buildMode.survival.wave = 7 })
  await again.click()
  await poll(() => window.__game.buildMode.survival.net.livesRound, { lu: { r: 0, n: 2 }, state: { dead: true } }).toBe(1)
  const fresh = await page.evaluate(() => { const s = window.__game.buildMode.survival; return { dead: s.dead, used: s.net.livesUsed, wave: s.wave <= 1, zombies: s.zombies.length, ghost: s.ghosts.on, card: s._overEl.style.display } })
  expect(fresh).toEqual({ dead: false, used: 0, wave: true, zombies: 0, ghost: false, card: 'none' })
  expect((await bobSync()).lr).toBe(1)
  await tick()
  await expect(page.locator('#pill-lives')).toHaveText('Lives: 2')
  // Coming back with no lives left: the card, no death counted.
  const sat = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const runs = window.__game.careerStats.totalRuns
    s.net.livesUsed = 2
    s.update(0.05)
    return [s.dead, s._overEl.style.display, document.getElementById('build-play-over-title').textContent, window.__game.careerStats.totalRuns === runs]
  })
  expect(sat).toEqual([true, 'flex', en.livesOutTitle, true])
  // The server is gone: the plain card again.
  const plain = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    s.net.close()
    s.net = null
    s.update(0.05)
    const b = document.getElementById('build-play-again-btn')
    return [b.textContent, b.disabled, document.getElementById('build-play-over-lives').textContent]
  })
  expect(plain).toEqual(['Respawn', false, ''])
})
