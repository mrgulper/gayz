// Mode Switches and Everything Off (the Console): the real server code on the
// in-memory database, then a page with some modes paused.
import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { ADMIN_ACTIONS, adminState, publicConfig } from '../api/_lib/admin.js'
import { MODES, createServer, joinServer } from '../api/_lib/servers.js'
import { MODE_IDS, MODE_NAMES, serverModeId } from '../api/_lib/modeSwitches.js'
import { ALL_OFF_IDS } from '../api/_lib/everythingOff.js'

const code = (p) => p.then(() => 'worked', (e) => e.code || String(e))
const top = async (db) => (await adminState(db, null)).history[0]

test('every mode and minigame in the game has a switch', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const ids = (what) => [...html.matchAll(new RegExp(`data-${what}="([^"]+)"`, 'g'))].map((m) => m[1])
  const cards = [...ids('game-mode').filter((id) => id !== 'classic'), ...ids('minigame').map((id) => `mini_${id}`), 'goldFog', 'training']
  expect([...MODE_IDS].sort()).toEqual([...new Set(cards)].sort())
  // Every kind of server belongs to one, but the classic one.
  expect(MODES.filter((m) => !MODE_NAMES[serverModeId(m)])).toEqual(['main'])
})

test('pausing one mode on the server', async () => {
  const db = fakeServerDb()
  const running = await createServer(db, { nickname: 'Pat', mode: 'kart', pid: 'PATPAT' })
  await ADMIN_ACTIONS.modes(db, { off: ['kartRace', 'mini_chess', 'goldFog'] })
  expect((await publicConfig(db, {})).modesOff.sort()).toEqual(['goldFog', 'kartRace', 'mini_chess'])
  expect((await adminState(db, null)).modeGroups.length).toBeGreaterThan(5)
  expect((await top(db)).text).toBe('Paused modes: Story, Kart Racing, Chess')
  expect(await code(createServer(db, { nickname: 'Bo', mode: 'kart' }))).toBe('mode-off')
  expect(await code(createServer(db, { nickname: 'Bo', mode: 'story' }))).toBe('mode-off')
  expect(await code(createServer(db, { nickname: 'Bo', mode: 'main' }))).toBe('worked')
  expect(await code(createServer(db, { nickname: 'Bo', mode: 'golf' }))).toBe('worked')
  // One already going: friends still get in, and it opens again after a drop.
  expect(await code(joinServer(db, { serverId: running.serverId, nickname: 'Bo' }))).toBe('worked')
  const later = Date.now() + 10 * 60000
  expect((await createServer(db, { nickname: 'Pat', mode: 'kart', id: running.serverId }, later)).serverId).toBe(running.serverId)
  expect(await code(createServer(db, { nickname: 'Pat', mode: 'story', id: running.serverId }, later + 10 * 60000))).toBe('mode-off')
  // Wrong names are refused, and Undo puts the old list back.
  expect(await code(ADMIN_ACTIONS.modes(db, { off: ['classic'] }))).toBe('bad-request')
  expect(await code(ADMIN_ACTIONS.modes(db, {}))).toBe('bad-request')
  await ADMIN_ACTIONS.modes(db, { off: [] })
  expect(await db.get('liveConfig/modesOff')).toBeFalsy()
  await ADMIN_ACTIONS.historyUndo(db, { id: (await top(db)).id })
  expect((await publicConfig(db, {})).modesOff.length).toBe(3)
})

test('Everything Off ends all of it, planned things running now too, and Undo brings it back', async () => {
  const db = fakeServerDb()
  const A = ADMIN_ACTIONS
  const now = Date.now()
  const HOUR = 3600000
  const fill = async () => {
    await A.events(db, { events: { doubleCoins: true, holiday: 'halloween' } })
    await A.sale(db, { pct: 20, minutes: 60 })
    await A.banner(db, { text: 'Hi', style: 'info' })
    await A.gift(db, { coins: 5, minutes: 60 })
    await A.tuning(db, { values: { coins: 2 }, minutes: 0 })
    await A.worldDrop(db, { kind: 'ufo', minutes: 60 })
    await A.pollStart(db, { q: 'Cats?', options: ['Yes', 'No'], hours: 24 })
    await A.switches(db, { off: ['chat'] })
    await A.modes(db, { off: ['rodeo'] })
    await A.maintenance(db, { on: true, text: 'brb' })
    await db.update({ 'liveConfig/schedule': {
      aaaaaaaa1: { what: 'hordeNight', start: now - HOUR, end: now + HOUR },
      aaaaaaaa2: { what: 'sale', pct: 50, start: now - HOUR, end: now + HOUR },
      aaaaaaaa3: { what: 'off', ids: ['market'], start: now - HOUR, end: now + HOUR },
      aaaaaaaa4: { what: 'maintenance', text: 'x', start: now - HOUR, end: now + HOUR },
      aaaaaaaa5: { what: 'banner', text: 'Planned', style: 'info', start: now - HOUR, end: now + HOUR },
      aaaaaaaa6: { what: 'doubleXp', start: now + HOUR, end: now + 2 * HOUR },
    } })
  }
  const players = async () => { const c = await publicConfig(db, {}, Date.now() + 5); return { events: Object.values(c.events).filter(Boolean).length, sale: c.sale, banner: c.banner, gift: c.gift, tuning: c.tuning, drop: c.worldDrop, poll: c.poll, off: c.off, modes: c.modesOff, maintenance: c.maintenance } }
  await fill()
  const on = await players()
  expect(on).toMatchObject({ events: 3, sale: { pct: 50 }, banner: { text: 'Planned' }, off: ['chat', 'market'], modes: ['rodeo'], maintenance: { text: 'x' } })
  expect(await code(A.allOff(db, { what: [] }))).toBe('bad-request')
  expect(await code(A.allOff(db, { what: ['nope'] }))).toBe('bad-request')
  // Only the ticked ones.
  await A.allOff(db, { what: ALL_OFF_IDS.filter((id) => id !== 'maintenance' && id !== 'gift') })
  let c = await players()
  expect(c).toMatchObject({ events: 0, sale: null, banner: null, tuning: null, drop: null, poll: null, off: [], modes: [], maintenance: { text: 'x' } })
  expect(c.gift.coins).toBe(5)
  expect((await db.get('liveConfig/schedule/aaaaaaaa6')).end).toBe(now + 2 * HOUR)
  expect((await top(db)).text).toMatch(/^Turned off: events, Market sale, banner/)
  await A.historyUndo(db, { id: (await top(db)).id })
  expect(await players()).toEqual(on)
  await A.allOff(db, { what: ALL_OFF_IDS })
  c = await players()
  expect(c.maintenance).toBe(null)
  expect(c.gift).toBe(null)
})

test('a paused mode is grey, says so and does not start; the rest does', async ({ page }) => {
  await page.addInitScript(() => {
    window.__liveCfg = { modesOff: ['zombieRush', 'mini_ttt', 'goldFog', 'training', 'rodeo'] }
    window.__liveConfigForTests = async () => window.__liveCfg
  })
  await gotoAndWaitForGame(page)
  const out = await page.evaluate(async () => {
    const g = window.__game
    const toast = () => document.getElementById('lore-toast').textContent
    const card = (id) => document.querySelector(`#hub-content [data-game-mode="${id}"]`)
    const r = {}
    g.settings.selectedGameMode = 'zombieRush'
    await g.__liveAsk()
    r.chips = [...document.querySelectorAll('.live-banner-chip.paused')].map((e) => e.textContent)
    r.grey = [card('zombieRush').dataset.paused, card('bossHunt').dataset.paused, document.querySelector('[data-minigame="ttt"]').dataset.paused]
    // Play with the paused mode still picked: the panel opens instead.
    document.getElementById('play-btn').click()
    r.play = [g._enteringBuildMode === true, g.hubPanel.style.display, toast()]
    // Its card can't be picked, another one can.
    card('bossHunt').click()
    card('rodeo').click()
    r.pick = [g.settings.selectedGameMode, toast()]
    g._showHomepageToast('-')
    document.querySelector('[data-minigame="ttt"]').click()
    r.mini = [toast(), g.miniGames.open('ttt'), g.miniGames.stage()]
    g._goldFogNext = { mission: 0 }
    await g._enterBuildMode({ map: 'map3', play: true })
    r.story = [g._goldFogNext, toast(), g._enteringBuildMode === true]
    // Fixed: everything is back by itself.
    window.__liveCfg = { modesOff: [] }
    await g.__liveAsk()
    r.after = [document.querySelectorAll('[data-paused]').length, document.querySelectorAll('.live-banner-chip.paused').length]
    card('rodeo').click()
    r.back = g.settings.selectedGameMode
    return r
  })
  expect(out.chips.length).toBe(4)
  expect(out.chips.at(-1)).toBe('+2')
  expect(out.grey).toEqual(['Paused', undefined, 'Paused'])
  expect(out.play).toEqual([false, 'flex', expect.stringMatching(/^Zombie Rush is paused/)])
  expect(out.pick).toEqual(['bossHunt', expect.stringMatching(/^Rodeo is paused/)])
  expect(out.mini[0]).toMatch(/^Tic-Tac-Toe is paused/)
  expect(out.mini[1]).toBe(null)
  expect(out.mini[2]).toBeFalsy()
  expect(out.story).toEqual([null, expect.stringMatching(/^Story is paused/), false])
  expect(out.after).toEqual([0, 0])
  expect(out.back).toBe('rodeo')
})
