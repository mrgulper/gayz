// The third polish look's fixes (2026-12-27): party modes online, the
// story with friends and the mission ends.
import { test, expect } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { createServer, joinServer, syncServer } from '../api/_lib/servers.js'

test('friends get the bots\' guns and shots; nothing odd gets through', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { nickname: 'Ann', mode: 'dm' })
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' })
  const bot = { x: 1, y: 2, z: 3, h: 0, n: 1 }
  await syncServer(db, { ...a, state: {}, party: { k: 'deathmatch', ph: 'play', bots: { b1: { ...bot, w: 'rifle', fs: 7 }, b2: { ...bot, w: '<b>', fs: 1 } } } })
  const got = await syncServer(db, { ...b, state: {} })
  expect(got.party.bots.b1).toMatchObject({ w: 'rifle', fs: 7 })
  expect(got.party.bots.b2.w).toBeUndefined()
})

test('start explanations are short', () => {
  const long = []
  for (const f of readdirSync('src/game/i18n').filter((f) => f === 'en.js' || f.endsWith('-en.js'))) {
    for (const m of readFileSync(`src/game/i18n/${f}`, 'utf8').matchAll(/^\s*([a-z]{2}|hsSalon|spot|bridge|rodeo|golf|rps|rgl)Start: "(.*)",$/gm)) if (m[2].split(' ').length > 31) long.push(m[1])
  }
  expect(long).toEqual([])
})

test('bots get past the camp wall, soccer is played in the open; the end says who won', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    g.__testNoDraw = true
    const out = {}
    for (const mode of ['captureFlag', 'zombieSoccer']) {
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = mode
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      const p = s.party
      for (let i = 0; i < 200 && p.phase === 'wait'; i++) p.update(0.05)
      const said = []
      // (The how-to holds other messages back for 5 real seconds, and this
      // whole round is over in less: only a capture got through, and some
      // rounds have none in their first minute.)
      p._heldUntil = 0
      p._hold = () => {}
      p._sayNow = (x) => said.push(x.k)
      const walked = {}
      // (Up to 3 whole rounds: about 1 round of soccer in 200 has no goal.)
      for (let round = 0; round < 3 && !said.length; round++) {
        if (round) p._begin()
        for (let i = 0; i < 6000 && p.phase === 'play' && !(said.length && i > 200); i++) {
          const was = [...p.bots.values()].map((b) => [b.id, b.x, b.z])
          p.update(0.05)
          for (const [id, x, z] of was) walked[id] = (walked[id] || 0) + Math.hypot(p.bots.get(id).x - x, p.bots.get(id).z - z)
        }
      }
      out[mode] = { least: Math.min(...Object.values(walked)), said: said.length }
      if (mode === 'zombieSoccer') {
        const h = p.home
        let walls = 0
        for (let x = Math.floor(h.x) - 17; x <= h.x + 17; x++) if (s._solid(x, h.y, Math.floor(h.z)) && s._solid(x, h.y + 1, Math.floor(h.z))) walls++
        out.walls = walls
        out.lead = p.leadText('cwLeader', p.myId, { n: 3 })
        // The ball bounces off the map's edge (it rolled out and floated up
        // into the sky: no goals for the rest of that round).
        let edge = Math.floor(h.z)
        while (edge > h.z - 200 && s._hasFloor(h.x, h.y + 0.6, edge - 0.5)) edge--
        // (From on top of the low wall there: a kicked ball hops over it.)
        const top = s._groundUnder(h.x, h.y + 12, edge + 0.5)
        Object.assign(p.ball, { x: h.x, y: top, z: edge + 0.5, vx: 0, vy: 0, vz: -8 })
        for (let i = 0; i < 100; i++) p._moveBall(0.05, [])
        out.edge = [edge > h.z - 200, s._hasFloor(p.ball.x, p.ball.y + 0.6, p.ball.z), p.ball.y < top + 1]
      }
    }
    const s = g.buildMode.survival
    s.inv.hotbar[1] = { kind: 'item', id: 'orrery', n: 1 }
    s.inv.select(1)
    s.inv.useHeld()
    out.screen = !!document.getElementById('camp-screen')
    s.switchPartyMode('stiltRace')
    out.closed = !document.getElementById('camp-screen')
    const p = s.party
    out.kind = p.kind
    for (let i = 0; i < 200 && p.phase === 'wait'; i++) p.update(0.05)
    p.update(0.05)
    p._end([...p.bots.keys()][0])
    p.update(0.05)
    out.msg = document.getElementById('build-play-msg').textContent
    return out
  })
  expect(r.captureFlag.least).toBeGreaterThan(20)
  expect(r.captureFlag.said).toBeGreaterThan(0)
  expect(r.zombieSoccer.least).toBeGreaterThan(20)
  expect(r.zombieSoccer.said).toBeGreaterThan(0)
  expect(r.walls).toBeLessThan(3)
  expect(r.edge).toEqual([true, true, true])
  expect(r.lead).toBe("You're in the lead!")
  expect([r.screen, r.closed]).toEqual([true, true])
  expect(r.kind).toBe('stiltRace')
  expect(r.msg).toMatch(/^\w+ wins! You got \d+% of the way/)
})
