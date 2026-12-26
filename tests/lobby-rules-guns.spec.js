// Saved Lobby Rules + Gun Rules (SavedLobbyRules.js, GunRules.js,
// 2026-12-19): the Create Custom Lobby form and the game it makes.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { createServer, joinServer, leaveServer, listServers, syncServer } from '../api/_lib/servers.js'
import { LOBBY_GUNS, GUN_PRESETS, cleanGuns, cleanLobbyRules, gunPresetOf } from '../src/game/LobbyRules.js'
import { lobbyCode, readLobbyCode } from '../src/game/ShareCodes.js'

async function openForm(page) {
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
    g.settings.playWeapon = 'rocket'
    g._openServerPanel()
  })
  await page.click('#server-tab-custom')
  await page.click('#server-create-btn')
}

test('Gun Rules: lists are cleaned, share codes carry them, the server keeps them', async () => {
  expect(cleanGuns('pistol,rifle,junk,<b>')).toBe('rifle,pistol')
  for (const bad of [null, 5, ['rifle'], 'junk', '', LOBBY_GUNS.join(), 'rifle,'.repeat(200)]) expect(cleanGuns(bad)).toBe('')
  // Never a list nobody could fight with.
  expect(cleanGuns('lasso')).toBe('melee,lasso')
  expect(cleanGuns('boomerang,chainsaw')).toBe('melee,boomerang,chainsaw')
  // Every ready choice is already clean, and is recognised again.
  for (const [k, v] of Object.entries(GUN_PRESETS)) {
    expect(cleanGuns(v)).toBe(v)
    expect(gunPresetOf(v)).toBe(k)
  }
  expect(cleanLobbyRules({ ring: true, guns: 'pistol' }).guns).toBe('')
  expect(cleanLobbyRules({}).guns).toBe('')
  // The longest list still fits in a share code.
  const guns = LOBBY_GUNS.slice(1).join()
  const code = lobbyCode('main', { guns, zh: 0.25, raffle: true })
  expect(code.length).toBeLessThan(600)
  expect(readLobbyCode(code)).toMatchObject({ mode: 'main', rules: { guns, zh: 0.25 } })
  const db = fakeServerDb()
  const a = await createServer(db, { nickname: 'Ann', mode: 'main', custom: true, rules: { guns: 'awp,<b>' } }, 0)
  expect((await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, 10)).rules.guns).toBe('awp')
})

test('Saved Lobby Rules: save, name, use, replace and clear, junk is ignored', async ({ page }) => {
  await openForm(page)
  const saved = page.locator('#lobby-saved')
  await expect(saved.locator('.lobby-saved-row')).toHaveCount(0)
  await page.fill('#lobby-name', 'Fight')
  await page.fill('#lobby-password', 'tacos')
  await page.selectOption('[data-pick="zh"]', '2')
  await page.selectOption('#lobby-guns', 'blades')
  await page.click('[data-saved="add"]')
  await page.fill('[data-saved-name="0"]', '<b>Knife</b>')
  await page.locator('[data-saved-name="0"]').blur()
  await expect(saved.locator('[aria-live]')).toHaveText('Saved: <b>Knife</b>')
  // Other rules, then the saved ones back; name and password stay as typed.
  await page.selectOption('#lobby-mode', 'ctf')
  await expect(page.locator('#lobby-guns')).toHaveCount(0)
  await expect(page.locator('[data-saved-name="0"]')).toHaveValue('<b>Knife</b>')
  await expect(saved.locator('.lobby-chip')).toHaveText(['Classic', 'Weapons: Blades only', 'Zombie health 2x'])
  await page.click('[data-saved="use"][data-i="0"]')
  await expect(page.locator('#lobby-mode')).toHaveValue('main')
  await expect(page.locator('#lobby-guns')).toHaveValue('blades')
  await expect(page.locator('[data-pick="zh"]')).toHaveValue('2')
  await expect(page.locator('#lobby-name')).toHaveValue('Fight')
  await expect(page.locator('#lobby-password')).toHaveValue('tacos')
  expect(await page.evaluate(() => localStorage.getItem('gayz-lobby-presets'))).not.toMatch(/tacos|Fight/)
  await expect(saved.locator('b')).toHaveCount(0)
  // Replace and Clear ask first.
  await page.selectOption('[data-pick="zh"]', '3')
  await page.click('[data-saved="replace"]')
  await expect(saved).toContainText('Zombie health 2x')
  await page.click('[data-saved="replace"]')
  await expect(saved).toContainText('Zombie health 3x')
  await expect(page.locator('[data-saved-name="0"]')).toHaveValue('<b>Knife</b>')
  await page.click('[data-saved="delete"]')
  await expect(saved.locator('.lobby-saved-row')).toHaveCount(1)
  await page.click('[data-saved="delete"]')
  await expect(saved.locator('.lobby-saved-row')).toHaveCount(0)
  // Six places, then Save is off.
  for (let i = 0; i < 6; i++) await page.click('[data-saved="add"]')
  await expect(page.locator('[data-saved="add"]')).toBeDisabled()
  // Nothing sticks out sideways on a phone.
  await page.setViewportSize({ width: 375, height: 812 })
  await page.selectOption('#lobby-guns', 'custom')
  expect(await page.evaluate(() => { const f = document.getElementById('custom-lobby-form'); return f.scrollWidth - f.clientWidth })).toBeLessThanOrEqual(0)
  for (const junk of ['null', '[broken', '{"1":{"code":5},"2":{"name":7,"code":"GZL1-xx"},"3":null}']) {
    await page.evaluate((j) => localStorage.setItem('gayz-lobby-presets', j), junk)
    await page.click('#lobby-cancel-btn')
    await page.click('#server-create-btn')
    await expect(saved.locator('.lobby-saved-row')).toHaveCount(0)
  }
})

test('Gun Rules: tick weapons, and the lobby only lets those be used', async ({ page }) => {
  test.setTimeout(300000)
  await openForm(page)
  // Custom starts from the choice before it.
  await page.selectOption('#lobby-guns', 'blades')
  await page.selectOption('#lobby-guns', 'custom')
  await expect(page.locator('[data-gun]:checked')).toHaveCount(2)
  // The locked guns are listed as Coming Soon, with nothing to tick.
  await expect(page.locator('#lobby-gun-list [data-soon-gun]')).toHaveCount(5)
  await expect(page.locator('#lobby-gun-list [data-soon-gun] input')).toHaveCount(0)
  // The last real weapon can't be taken away.
  await page.click('[data-gun="tomahawk"]')
  await page.click('[data-gun="melee"]')
  await expect(page.locator('[data-gun="melee"]')).toBeChecked()
  await page.click('[data-gun="awp"]')
  await page.click('[data-gun="melee"]')
  await page.click('[data-gun="shotgun"]')
  await page.click('#lobby-create-btn')
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net, null, { timeout: 150000 })
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const said = []
    const was = s._message
    s._message = (m) => said.push(m)
    const out = { guns: s.lobbyRules.guns, start: s.weaponId }
    s._openWeaponPicker()
    const el = document.getElementById('play-weapon-pick')
    out.open = [...el.querySelectorAll('[data-play-weapon]')].map((b) => b.dataset.playWeapon).sort()
    out.tags = [...el.querySelectorAll('.weapon-soon-tag')].filter((x) => x.textContent === 'Not allowed').length
    // LOBBY_GUNS is typed out: a weapon added to the game must go in it too.
    out.real = el.querySelectorAll('.pwp-weapon:not(.coop-card)').length - [...el.querySelectorAll('.weapon-soon-tag')].filter((x) => x.textContent === 'Coming Soon').length
    s._pickWeapon('rifle')
    out.stillPicking = s._picking
    s._pickWeapon('awp')
    out.picked = s.weaponId
    s._equipWeapon('rifle')
    out.blocked = s.weaponId
    out.said = said.some((m) => m.includes("Havoc isn't allowed"))
    s._equipWeapon('shotgun')
    out.swapped = s.weaponId
    // No pistol here: no Second Scrapper, and down you keep your own gun.
    out.dual = s.dual.allowed
    out.fell = s.downed.fall()
    out.downGun = s.weaponId
    s.downed.update(0.01)
    out.downGun2 = s.weaponId
    s.downed.onKill()
    out.up = s.weaponId
    // A mode that hands out its own weapon isn't touched by the rule.
    const mode = s.cfg.mode
    s.cfg.mode = 'sumo'
    s._equipWeapon('melee')
    out.ownMode = s.weaponId
    s.cfg.mode = mode
    s._message = was
    return out
  })
  expect(r).toMatchObject({ guns: 'shotgun,awp', start: 'shotgun', open: ['awp', 'shotgun'], stillPicking: true, picked: 'awp', blocked: 'awp', said: true, swapped: 'shotgun', dual: false, fell: true, downGun: 'shotgun', downGun2: 'shotgun', up: 'shotgun', ownMode: 'melee' })
  expect(r.tags).toBe(LOBBY_GUNS.length - 2)
  expect(r.real).toBe(LOBBY_GUNS.length)
})

test('Gun Rules: Deathmatch bots and pickups follow them', async ({ page }) => {
  test.setTimeout(300000)
  await openForm(page)
  await page.selectOption('#lobby-mode', 'dm')
  await page.selectOption('#lobby-guns', 'sniper')
  await page.click('#lobby-create-btn')
  await page.waitForFunction(() => window.__game.buildMode?.survival?.party?.ext?.placeBot, null, { timeout: 150000 })
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const dm = s.party.ext
    const bots = [...s.party.bots.values()]
    for (const b of bots) {
      b.w = 'rifle'
      dm.placeBot(b)
    }
    const kinds = new Set(Array.from({ length: 300 }, () => dm.power._randType()))
    return { mode: dm.mode, n: bots.length, guns: [...new Set(bots.map((b) => b.w))], mine: s.weaponId, boom: kinds.has('boomerang') }
  })
  expect(r.mode).toBe('classic')
  expect(r.n).toBeGreaterThan(0)
  expect(r).toMatchObject({ guns: ['awp'], mine: 'awp', boom: false })
})
