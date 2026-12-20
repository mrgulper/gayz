// Achievement Maker + Game Replay (2026-12-20): the server's rules
// (api/_lib/madeAch.js, api/_lib/replays.js) against the in-memory database.
import { test, expect } from '@playwright/test'
import { fakeServerDb } from './fakeServerDb.js'
import { gotoAndWaitForGame } from './helpers.js'
import { ADMIN_ACTIONS, publicConfig } from '../api/_lib/admin.js'
import { claimAch } from '../api/_lib/madeAch.js'
import { createServer, joinServer, syncServer } from '../api/_lib/servers.js'
import { replayByTicket } from '../api/_lib/replays.js'

test('made achievements: save, list for players, give, prize once', async () => {
  const db = fakeServerDb()
  const now = Date.now()
  await expect(ADMIN_ACTIONS.achSave(db, { item: { name: '', goal: { k: 'kills' } } })).rejects.toThrow()
  await expect(ADMIN_ACTIONS.achSave(db, { item: { name: 'Far', goal: { k: 'reach', x: 99999, z: 0 } } })).rejects.toThrow()
  // Coming Soon weapons can't be a goal.
  await expect(ADMIN_ACTIONS.achSave(db, { item: { name: 'Soon', goal: { k: 'weapon', w: 'minigun', n: 5 } } })).rejects.toThrow()
  const a = await ADMIN_ACTIONS.achSave(db, { item: { name: 'Hunter', goal: { k: 'kills', n: 3 }, prize: { coins: 50, nonsense: 9 } } })
  const g = await ADMIN_ACTIONS.achSave(db, { item: { name: 'Star', goal: { k: 'given' }, prize: { gems: 2 } } })
  await ADMIN_ACTIONS.achSave(db, { item: { name: 'Later', goal: { k: 'waves', n: 5 }, from: now + 3600000 } })
  const list = (await ADMIN_ACTIONS.achievements(db)).list
  expect(list.map((x) => x.name).sort()).toEqual(['Hunter', 'Later', 'Star'])
  expect(list.find((x) => x.name === 'Hunter').prize).toMatchObject({ coins: 50 })
  expect(list.find((x) => x.name === 'Hunter').prize.nonsense).toBeUndefined()

  // Players see the started ones, without the prize amounts.
  let cfg = await publicConfig(db, { pid: 'PATPAT' })
  expect(cfg.madeAch.map((x) => x.name).sort()).toEqual(['Hunter', 'Star'])
  expect(cfg.madeAch.find((x) => x.name === 'Hunter').prize).toBe(1)
  expect(cfg.myAch).toEqual([])

  // A prize is paid once per Player ID.
  expect(await claimAch(db, { pid: 'PATPAT', id: a.id })).toMatchObject({ ok: true, coins: 50 })
  expect(await claimAch(db, { pid: 'PATPAT', id: a.id })).toEqual({ error: 'already' })
  // A given one needs the owner's gift first.
  expect(await claimAch(db, { pid: 'PATPAT', id: g.id })).toEqual({ error: 'none' })
  await ADMIN_ACTIONS.achGive(db, { id: g.id, pid: 'PATPAT' })
  cfg = await publicConfig(db, { pid: 'PATPAT' })
  expect(cfg.myAch).toEqual([g.id])
  expect(await claimAch(db, { pid: 'PATPAT', id: g.id })).toMatchObject({ ok: true, gems: 2 })
  expect((await ADMIN_ACTIONS.achievements(db)).list.find((x) => x.name === 'Star')).toMatchObject({ given: 1, paid: 1 })

  // Deleting takes it off everyone's list.
  await ADMIN_ACTIONS.achDelete(db, { id: a.id })
  cfg = await publicConfig(db, { pid: 'PATPAT' })
  expect(cfg.madeAch.map((x) => x.name)).toEqual(['Star'])
})

test('game replay: the host records, save, watch, one-time 3D pass', async () => {
  const db = fakeServerDb()
  let now = Date.now()
  const a = await createServer(db, { nickname: 'Pat', name: 'Replay City' }, now)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, now)
  for (let i = 0; i < 6; i++) {
    now += 500
    await syncServer(db, { serverId: a.serverId, playerId: a.playerId, token: a.token, state: { x: i, y: 5, z: 0 }, zombies: { z7: { x: 3, y: 5, z: i, r: 0, hp: 50, max: 100 } }, wave: 2 }, now)
    await syncServer(db, { serverId: a.serverId, playerId: b.playerId, token: b.token, state: { x: -4, y: 5, z: i } }, now)
  }
  const live = await ADMIN_ACTIONS.replayGet(db, { serverId: a.serverId })
  expect(live.frames.length).toBeGreaterThanOrEqual(5)
  const last = live.frames[live.frames.length - 1]
  expect(Object.values(last.p).map((p) => p[5]).sort()).toEqual(['Bo', 'Pat'])
  expect(last.z[0].slice(0, 4)).toEqual([7, 3, 5, 5])
  expect(last.w).toBe(2)
  // (Only the host records: Bo's syncs add no moments of their own.)
  expect(new Set(live.frames.map((f) => f.at)).size).toBe(live.frames.length)

  const saved = await ADMIN_ACTIONS.replaySave(db, { serverId: a.serverId, name: 'Big fight' })
  const list = (await ADMIN_ACTIONS.replays(db)).list
  expect(list).toHaveLength(1)
  expect(list[0]).toMatchObject({ name: 'Big fight', game: 'Replay City' })
  expect((await ADMIN_ACTIONS.replayGet(db, { id: saved.id })).frames).toHaveLength(live.frames.length)

  // The 3D pass works once.
  const tk = await ADMIN_ACTIONS.replayTicket(db, { id: saved.id })
  const ticket = tk.path.split('=')[1]
  const got = await replayByTicket(db, { ticket })
  expect(got.ok).toBe(true)
  expect(got.sid).toBe(a.serverId)
  expect(await replayByTicket(db, { ticket })).toEqual({ error: 'none' })

  await ADMIN_ACTIONS.replayDelete(db, { id: saved.id })
  expect((await ADMIN_ACTIONS.replays(db)).list).toHaveLength(0)
})

test('made achievements in the game: progress, earned, prize asked for, Special list', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const sent = []
    const list = [
      { id: 'abcd1234', name: 'Two Down', text: 'Robot test', tag: 'TD', color: '#ff2e88', goal: { k: 'kills', n: 2 }, from: 0, until: 0, prize: 1 },
      { id: 'efgh5678', name: 'Gold Star', text: '', tag: 'GS', color: '#d9bc4a', goal: { k: 'given' }, from: 0, until: 0, prize: 0 },
    ]
    window.__liveConfigForTests = async (body) => {
      sent.push(body.action || 'config')
      if (body.action === 'claimAch') return { ok: true, coins: 25, skins: [], text: '' }
      return { events: {}, madeAch: list, myAch: ['efgh5678'] }
    }
    await window.__game.__liveAsk()
    await new Promise((res) => setTimeout(res, 100))
    const m = window.__game._madeAch
    const givenGot = m.has('efgh5678')
    window.__game._onPlayEvent('kill', { weapon: 'rifle', kind: null })
    const half = m.progress(list[0])
    window.__game._onPlayEvent('kill', { weapon: 'rifle', kind: null })
    await new Promise((res) => setTimeout(res, 300))
    window.__game._openAchievementsPanel()
    await new Promise((res) => setTimeout(res, 300))
    const cards = [...document.querySelectorAll('.made-ach')].map((c) => c.textContent)
    return { givenGot, half, got: m.has('abcd1234'), sent, cards, saved: JSON.parse(localStorage.getItem('gayz-made-achievements') || '{}') }
  })
  expect(r.givenGot).toBe(true)
  expect(r.half).toEqual([1, 2])
  expect(r.got).toBe(true)
  expect(r.sent).toContain('claimAch')
  expect(r.saved.paid).toContain('abcd1234')
  expect(r.cards.some((c) => c.includes('Two Down'))).toBe(true)
  expect(r.cards.some((c) => c.includes('Gold Star'))).toBe(true)
})
