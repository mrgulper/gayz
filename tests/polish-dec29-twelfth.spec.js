// The twelfth polish look (2026-12-29): readable Escape Rooms signs, no
// hiding in camp in Shrinking Zone, a clear view from the submarine, no
// blue screen in a boat, no trees on the train's track, nothing built in
// the Theme Park, and tidy phone screens.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

const play = async (page, mode) => {
  await page.evaluate((m) => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.guestMode = false
    g.settings.selectedGameMode = m
    g.playBtn.click()
  }, mode)
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
  await page.evaluate(() => { const s = window.__game.buildMode.survival; if (s._picking) s._pickWeapon('rifle') })
}

test('Escape Rooms: every sign faces into its room and the end card names the coins', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await play(page, 'escapeRoom')
  const r = await page.evaluate(() => {
    const bm = window.__game.buildMode
    const s = bm.survival
    const e = s.escape
    // A sign's words are on its -z side at facing 0, its +z side at 2.
    const signs = [...e._map].map((k) => [...k.split(',').map(Number), k]).filter(([x, y, z]) => bm.getBlockAt(x, y, z) === 'sign')
    const wrong = signs.filter(([, , z, k]) => (bm._stairFacing.get(k) || 0) !== (z > e.oz ? 0 : 2)).length
    s.coins = 120
    e.done = true
    s._win()
    return {
      signs: signs.length, wrong, leftToRight: e._levers.map((c) => c[0]),
      text: document.getElementById('build-play-over-text').textContent, best: document.getElementById('build-play-over-best').textContent,
    }
  })
  expect(r.signs).toBe(9)
  expect(r.wrong).toBe(0)
  // Facing the wall (+z), left is +x: lever 1 first.
  expect(r.leftToRight).toEqual([...r.leftToRight].sort((a, b) => b - a))
  expect(r.text).toContain('120')
  expect(r.best).not.toContain('Most waves')
})

test('Shrinking Zone: the camp keeps nobody safe', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await play(page, 'shrinkingZone')
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const zn = s.camp.zone
    const x = (zn.x0 + zn.x1) / 2
    const z = (zn.z0 + zn.z1) / 2
    const zone = s.zone
    const open = s._campSafe(x, z)
    s.zone = null
    const classic = s._campSafe(x, z)
    // (Past a new player's calm start.)
    s._calmStart = () => false
    const hard = s._hardMult(2)
    s.zone = zone
    const most = zone.maxAlive()
    // With friends: more, but only for the ones still alive.
    const net = s.net
    const maxWith = (friends, dead, what = 'maxAlive') => {
      s.net = { closed: false, targets: () => Array(friends).fill({ x, y: 0, z, remote: 'b' }) }
      s.dead = dead
      const n = zone[what]()
      s.net = net
      s.dead = false
      return n
    }
    const friends = [maxWith(1, false) > most, maxWith(2, false) > maxWith(1, false), maxWith(1, true) === most, maxWith(0, false) === most, maxWith(7, false, 'spawnMult') > maxWith(1, false, 'spawnMult'), maxWith(1, false, 'spawnMult') > 1, maxWith(1, true, 'spawnMult') === 1]
    return { open, classic, warm: s._inCamp(x, z), heals: s.cfg.regen, hard, zoneHard: s._hardMult(2), most, friends }
  })
  expect(r).toEqual({ open: false, classic: true, warm: true, heals: true, hard: 2, zoneHard: 1, most: 7, friends: [true, true, true, true, true, true, true] })
})

test('the open world: no trees on the track, nothing in the park, dry eyes in a boat', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await play(page, 'classic')
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    const w = s.bm.world
    const sp = s.park.spot()
    const out = {}
    if (sp) {
      out.park = s.spotTaken(sp.x - 3, sp.z - 3, sp.x + 3, sp.z + 3)
      out.maze = s.spotTaken(sp.x - 2, sp.z + 25, sp.x + 2, sp.z + 27)
      out.away = s.park.overlaps(sp.x + 60, sp.z, sp.x + 66, sp.z + 6)
    } else Object.assign(out, { park: true, maze: true, away: false })
    s._trainTried = true
    out.train = s.train.on || s.train.setup(s.bodyPos())
    out.clear = !out.train || w._clearOf === s.train._cells
    // Head over the water in the seat, under it by the body.
    const tm = s.bm.tryMode
    const at = s.bm.getBlockAt
    s.bm.getBlockAt = (x, y) => (y < 10 ? 'water' : null)
    out.body = tm._liquidAtEye({ x: 0.5, y: 9, z: 0.5 }, 0.5)
    out.seat = tm._liquidAtEye({ x: 0.5, y: 9, z: 0.5 }, 1.55)
    s.bm.getBlockAt = at
    return out
  })
  expect(r).toMatchObject({ park: true, maze: true, away: false, clear: true, body: 'water', seat: null })
})

test('a phone on its side: one whole creature card', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 })
  await page.addInitScript(() => localStorage.setItem('gayz-creatures', JSON.stringify({ list: [{ id: 1, t: 'a', k: 'wolf', r: 'rare', at: 1, xp: 900 }], team: [1], wins: 0, losses: 0, nextId: 2 })))
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    document.getElementById('pets-btn').click()
    await new Promise((r) => setTimeout(r, 400))
    return { list: document.querySelector('#pets-panel .panel-fixed-content').clientHeight, card: document.querySelector('#team-grid .team-card').getBoundingClientRect().height }
  })
  expect(r.card).toBeGreaterThan(50)
  expect(r.list).toBeGreaterThan(r.card)
})
