import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { createServer, joinServer, listServers, syncServer, leaveServer } from '../api/_lib/servers.js'
import { ADMIN_ACTIONS } from '../api/_lib/admin.js'
import { BUILDINGS, building, eachCell, packCells, turned } from '../src/game/CityOps.js'
import { BLOCK_BY_ID } from '../src/game/BlockTypes.js'
import { READY_SHOWS } from '../src/game/Shows.js'

// Live City Builder, Server Rewind and Show Director (CityOps.js,
// api/_lib/cityBuild.js, ownerPowers.js runShow).

const cellsOf = (parts) => {
  const m = new Map()
  for (const p of parts) eachCell(p, (x, y, z, b) => m.set(`${x},${y},${z}`, b))
  return m
}

test('city builder: buildings are real blocks, pack and turn cleanly', () => {
  for (const id of BUILDINGS) {
    const bp = building(id)
    expect(bp.cells.length, id).toBeGreaterThan(100)
    for (const [x, y, z, b] of bp.cells) {
      expect(BLOCK_BY_ID.has(b), `${id}: ${b}`).toBe(true)
      expect(x >= 0 && y >= 0 && z >= 0 && x < bp.w && y < bp.h && z < bp.d).toBe(true)
    }
    const back = []
    eachCell(packCells(bp.cells), (x, y, z, b) => back.push([x, y, z, b]))
    expect(back.length).toBe(bp.cells.length)
    expect(turned(bp, 4).cells).toEqual(bp.cells)
    const q = turned(bp, 1)
    expect([q.w, q.d]).toEqual([bp.d, bp.w])
    expect(q.cells.every(([x, , z]) => x >= 0 && z >= 0 && x < q.w && z < q.d)).toBe(true)
  }
})

test('servers: the owner builds, undoes and rewinds; everyone gets it once', async () => {
  const db = fakeServerDb()
  const t0 = Date.now()
  const a = await createServer(db, { nickname: 'Ann' }, t0)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0)
  const id = a.serverId
  const at = (p, now, extra = {}) => syncServer(db, { ...p, state: { x: 1, y: 0, z: 1 }, buildsAfter: 0, ...extra }, now)
  // Ann's own block, then the first snapshot.
  await at(a, t0 + 10, { edits: [{ x: 5, y: 0, z: 5, b: 'gold' }], wave: 4 })
  await at(b, t0 + 20)
  // Not for a normal player.
  await at(b, t0 + 30, { oc: [{ k: 'build', op: 'box', x: 5, z: 5, w: 3, b: '' }, { k: 'show', id: 'midnight' }, { k: 'rewind', mins: 1 }] })
  expect(db.root.serverBuilds?.[id]).toBeUndefined()
  expect(db.root.servers[id].show).toBeUndefined()

  const cmd = (c, now) => ADMIN_ACTIONS.serverCmd(db, { serverId: id, cmd: c }, now)
  // Keep the two players fresh on the real clock the owner's tools use.
  const fresh = () => db.update({ [`servers/${id}/players/${a.playerId}/t`]: Date.now(), [`servers/${id}/players/${b.playerId}/t`]: Date.now() })
  await fresh()
  await cmd({ k: 'build', op: 'stamp', id: 'house', x: 5, z: 5, clear: true })
  // It stands on the street and swallowed Ann's gold.
  expect(Object.keys(db.root.servers[id].edits || {})).toEqual([])
  const got = await at(b, Date.now())
  expect(got.builds.length).toBe(1)
  expect(got.builds[0].was).toBeUndefined()
  const house = cellsOf(got.builds[0].parts)
  expect(Math.min(...[...house.keys()].map((k) => Number(k.split(',')[1])))).toBe(0)
  expect([...house.values()].filter(Boolean).length).toBe(building('house').cells.length)
  expect((await at(b, Date.now(), { buildsAfter: 1 })).builds).toBeUndefined()
  // A page from before this update never gets them.
  expect((await syncServer(db, { ...b, state: {} }, Date.now())).builds).toBeUndefined()

  // Bo breaks a wall; Undo puts the map and the gold back all the same.
  await at(b, Date.now(), { buildsAfter: 1, edits: [{ x: 1, y: 0, z: 2, b: '' }] })
  await cmd({ k: 'build', op: 'undo' })
  const undo = cellsOf((await at(b, Date.now(), { buildsAfter: 1 })).builds[0].parts)
  expect(undo.get('5,0,5')).toBe('gold')
  expect(undo.get('1,0,2')).toBe('~')
  expect([...undo.values()].filter((v) => v !== '~')).toEqual(['gold'])
  await expect(cmd({ k: 'build', op: 'undo' })).rejects.toMatchObject({ code: 'nothing-to-undo' })

  // Copying a piece of the real city, and nonsense.
  await cmd({ k: 'build', op: 'copy', q: [-10, 0, -10, 0, 63, 0], x: 40, z: 40, r: 1 })
  expect(cellsOf([db.root.serverBuilds[id].b3.parts[0]]).size).toBeGreaterThan(10)
  for (const bad of [{ op: 'stamp', id: 'toString', x: 0, z: 0 }, { op: 'box', b: 'BAD ID', x: 0, z: 0 }, { op: 'box', b: 'stone', q: [0, 0, 0, 99, 99, 99] }, { op: 'cells', part: { o: [0, 0, 0], p: ['stone'], c: '0.0.0.9' } }, { op: 'stamp', id: 'house' }, {}]) {
    await expect(cmd({ k: 'build', ...bad })).rejects.toMatchObject({ status: 400 })
  }

  // Rewind: back to the first snapshot (no gold yet then: it was taken from
  // what was there before Ann's sync), the wave and the places queued.
  const st = await ADMIN_ACTIONS.cityState(db, { serverId: id })
  expect(st.ops.map((o) => [o.kind, o.undone])).toEqual([['build', false], ['build', true]])
  expect(st.snaps.length).toBeGreaterThan(0)
  await fresh()
  await at(a, Date.now(), { wave: 7, edits: [{ x: 9, y: 0, z: 9, b: 'stone' }] })
  await fresh()
  await cmd({ k: 'rewind', mins: 15 })
  const back = (await at(b, Date.now(), { buildsAfter: 3 }))
  expect(back.builds[0]).toMatchObject({ n: 4, kind: 'rewind' })
  const cells = cellsOf(back.builds[0].parts)
  expect(cells.get('9,0,9')).toBe('~')
  expect([...cells.values()].every((v) => v === '~')).toBe(true)
  expect(Object.keys(db.root.servers[id].edits || {})).toEqual([])
  await expect(ADMIN_ACTIONS.cityState(db, { serverId: 'NOPE22' })).rejects.toMatchObject({ status: 404 })

  // Nothing is left when the game ends.
  await leaveServer(db, a)
  await leaveServer(db, b)
  expect([db.root.serverBuilds?.[id], db.root.serverRewind?.[id], db.root.servers[id]]).toEqual([undefined, undefined, undefined])
})

test('servers: rewind finds the right minute, wave and places', async () => {
  const db = fakeServerDb()
  const t0 = Date.now() - 5 * 60000
  const a = await createServer(db, { nickname: 'Ann' }, t0)
  const id = a.serverId
  // One sync a minute: one more block, one wave on, ten steps further.
  for (let m = 0; m <= 5; m++) {
    const now = t0 + m * 60000 + 1000
    await db.update({ [`servers/${id}/players/${a.playerId}/t`]: now })
    await syncServer(db, { ...a, state: { x: m * 10, y: 0, z: 0 }, wave: m + 1, edits: [{ x: m, y: 3, z: 0, b: 'stone' }] }, now)
  }
  await db.update({ [`servers/${id}/players/${a.playerId}/t`]: Date.now() })
  await ADMIN_ACTIONS.serverCmd(db, { serverId: id, cmd: { k: 'rewind', mins: 2 } })
  const r = await syncServer(db, { ...a, state: {}, buildsAfter: 0 }, Date.now())
  expect(r.builds[0].mins).toBe(2)
  // The snapshot 2 minutes back: minute 3 (it holds what minutes 0-2 left).
  expect([...cellsOf(r.builds[0].parts)].sort()).toEqual([['3,3,0', '~'], ['4,3,0', '~'], ['5,3,0', '~']])
  expect(r.hq).toEqual([expect.objectContaining({ k: 'wave', n: 3 })])
  expect(r.oq).toEqual([{ k: 'back', x: 20, y: 0, z: 0 }])
  // Only the parts asked for.
  await ADMIN_ACTIONS.serverCmd(db, { serverId: id, cmd: { k: 'rewind', mins: 1, city: false, wave: false, spots: false } })
  const r2 = await syncServer(db, { ...a, state: {}, buildsAfter: 1 }, Date.now())
  expect([r2.builds[0].parts, r2.hq, r2.oq]).toEqual([[], [], []])
})

test('servers: a show runs its steps once, on time, with no tool open', async () => {
  const db = fakeServerDb()
  const t0 = Date.now()
  const a = await createServer(db, { nickname: 'Ann', hidden: true }, t0)
  const id = a.serverId
  const bad = { name: 'x', steps: [{ at: 1, k: 'close' }, { at: 2, k: 'give', coins: 5 }] }
  await expect(ADMIN_ACTIONS.showSave(db, { show: bad })).rejects.toMatchObject({ status: 400 })
  const { id: sid } = await ADMIN_ACTIONS.showSave(db, { show: { name: '<b>My show', steps: [{ at: 30, k: 'horde', n: 10 }, { at: 0, k: 'ann', text: 'Hi' }, { at: 30, k: 'close' }, { at: 60, k: 'laws', laws: { g: 0.2 }, mins: 1 }] } })
  const list = await ADMIN_ACTIONS.shows(db)
  expect(list.shows[0]).toMatchObject({ id: sid, name: 'bMy show' })
  expect(list.shows[0].steps.map((s) => s.k)).toEqual(['ann', 'horde', 'laws'])
  await ADMIN_ACTIONS.serverCmd(db, { serverId: id, cmd: { k: 'show', id: sid } })
  const start = db.root.servers[id].show.start
  const go = async (s) => {
    await db.update({ [`servers/${id}/players/${a.playerId}/t`]: start + s * 1000 })
    const one = await syncServer(db, { ...a, state: {} }, start + s * 1000)
    const two = await syncServer(db, { ...a, state: {} }, start + s * 1000 + 1)
    return { w: one.w, ann: two.ann?.text, hq: [...one.hq, ...two.hq].map((c) => c.k), laws: two.laws?.g }
  }
  expect(await go(1)).toEqual({ w: 1, ann: 'Hi', hq: [], laws: undefined })
  expect((await go(29)).hq).toEqual([])
  expect((await go(30)).hq).toEqual(['horde'])
  expect((await go(31)).hq).toEqual([])
  expect((await go(60)).laws).toBe(0.2)
  expect(db.root.servers[id].show).toBeUndefined()
  // Stopped in the middle: nothing more happens.
  await db.update({ [`servers/${id}/players/${a.playerId}/t`]: Date.now() })
  for (const ready of Object.keys(READY_SHOWS)) await ADMIN_ACTIONS.serverCmd(db, { serverId: id, cmd: { k: 'show', id: ready } })
  expect((await ADMIN_ACTIONS.liveMap(db)).servers[0].show).toMatchObject({ name: 'Moon Party', i: 0 })
  await ADMIN_ACTIONS.serverCmd(db, { serverId: id, cmd: { k: 'showStop' } })
  expect((await syncServer(db, { ...a, state: {} }, Date.now() + 500)).hq).toEqual([])
  await ADMIN_ACTIONS.showDelete(db, { id: sid })
  expect((await ADMIN_ACTIONS.shows(db)).shows).toEqual([])
})

test('City Builder in a real solo game', async ({ browser }) => {
  test.setTimeout(240000)
  const db = fakeServerDb()
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  const errors = []
  const open = async (path = '/') => {
    const page = await (await browser.newContext()).newPage()
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || 'server' }
      }
    })
    await page.addInitScript(() => {
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    })
    await gotoAndWaitForGame(page, path)
    await page.evaluate(() => { window.__game.__testNoDraw = true })
    return page
  }
  const a = await open()
  await a.evaluate(() => window.__game.playBtn.click())
  await a.waitForFunction(() => window.__game.buildMode?.survival?.lobby && location.search.startsWith('?join='), null, { timeout: 60000 })
  const spot = await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    document.querySelector('#play-weapon-pick button[data-weapon], #play-weapon-pick .play-weapon-card')?.click()
    s._picking = false
    s.cfg.noZombies = true
    s.bm.tryMode.pos.set(0.5, 1, 0.5)
    // Every block of the city round here, to compare with after Undo.
    window.__area = () => {
      const out = []
      for (let x = -16; x <= 16; x++) for (let y = -1; y < 64; y++) for (let z = -16; z <= 16; z++) { const b = s.bm.getBlockAt(x, y, z); if (b) out.push(`${x},${y},${z},${b}`) }
      return out.sort().join('|')
    }
    window.__before = window.__area()
    return { x: 0, z: 0 }
  })
  const serverId = await a.evaluate(() => new URLSearchParams(location.search).get('join'))
  const n = (page) => page.evaluate(() => { const s = window.__game.buildMode.survival; return (s.net || s.lobby)._buildN })
  // From the owner's tools, right on top of the player: lifted, not stuck, not hurt.
  const ms = await a.evaluate(() => { window.__hp = window.__game.buildMode.survival.health; return window.__hp })
  expect(ms).toBeGreaterThan(0)
  await ADMIN_ACTIONS.serverCmd(db, { serverId, cmd: { k: 'build', op: 'box', b: 'gold', ...spot, w: 5, h: 6, d: 5 } })
  await a.waitForFunction(() => window.__game.buildMode.survival.lobby._buildN === 1, null, { timeout: 30000 })
  expect(await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    const p = s.bm.tryMode.pos
    return [s.bm.getBlockAt(0, 5, 0), s.bm.tryMode._hits(p.x, p.y, p.z), p.y >= 5.9, s.health - window.__hp]
  })).toEqual(['gold', false, true, 0])

  // The owner drops in and sees it too; knocks a big area down from the menu.
  const g = await open((await ADMIN_ACTIONS.dropIn(db, { serverId })).path)
  await g.waitForFunction(() => window.__game.buildMode?.survival?.spectating && window.__game.buildMode.survival.ownerPanel, null, { timeout: 60000 })
  await g.waitForFunction(() => window.__game.buildMode.getBlockAt(0, 5, 0) === 'gold', null, { timeout: 20000 })
  const use = (tool, extra = {}) => g.evaluate(({ tool, extra }) => {
    const p = window.__game.buildMode.survival.ownerPanel
    p.show()
    const set = (id, v) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('change')) }
    set('owner-city-tool', tool)
    for (const [id, v] of Object.entries(extra)) set(id, v)
    document.querySelector('#owner-panel [data-act="city"]').click()
    return [p.open, p.city.on, document.getElementById('city-builder').hidden]
  }, { tool, extra })
  const lookAndClick = (x, y, z) => g.evaluate(([x, y, z]) => {
    const s = window.__game.buildMode.survival
    const B = s.B
    const cam = s.bm.camera
    cam.position.set((x + 0.01) * B, (y + 30) * B, (z - 4) * B)
    cam.lookAt(x * B, y * B, z * B)
    const c = s.ownerPanel.city
    c.place()
    const p = c.plan()
    const ghost = !!c._ghost?.visible
    c.click(0)
    return { box: p?.box, ghost }
  }, [x, y, z])
  expect(await use('clear', { 'owner-city-area': '11x11' })).toEqual([false, true, false])
  const cleared = await lookAndClick(0.5, 5.9, 0.5)
  expect(cleared.ghost).toBe(true)
  expect(cleared.box.slice(1, 2)).toEqual([0])
  await a.waitForFunction(() => window.__game.buildMode.survival.lobby._buildN === 2, null, { timeout: 30000 })
  expect(await a.evaluate(() => { const bm = window.__game.buildMode; let k = 0; for (let x = -5; x <= 5; x++) for (let y = 0; y < 64; y++) for (let z = -5; z <= 5; z++) if (bm.getBlockAt(x, y, z)) k++; return [k, !!bm.getBlockAt(0, -1, 0)] })).toEqual([0, true])

  // A turned shop, on the street.
  await use('build', { 'owner-city-pick': 'shop' })
  await g.evaluate(() => window.__game.buildMode.survival.ownerPanel.city.click(2))
  await lookAndClick(0.5, 0, 0.5)
  for (const page of [a, g]) {
    await page.waitForFunction(() => { const s = window.__game.buildMode.survival; return (s.net || s.lobby)._buildN === 3 }, null, { timeout: 30000 })
    expect(await page.evaluate(() => { const bm = window.__game.buildMode; let k = 0; for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) if (bm.getBlockAt(x, 3, z) === 'redwool') k++; return k })).toBe(14)
  }
  // Copied, and put down somewhere else.
  await use('copy', { 'owner-city-area': '21x21' })
  await lookAndClick(0.5, 6, 0.5)
  expect(await g.evaluate(() => { const c = window.__game.buildMode.survival.ownerPanel.city; return [c.tool, c.pick, c.copied.cells.length > 300] })).toEqual(['build', 'copy', true])
  await g.evaluate(() => { window.__game.buildMode.survival.ownerPanel.city.lift = 30 })
  expect((await lookAndClick(0.5, 6, 0.5)).ghost).toBe(true)
  await a.waitForFunction(() => window.__game.buildMode.survival.lobby._buildN === 4, null, { timeout: 30000 })

  // Undo all of it: the city is block for block what it was.
  for (let i = 5; i <= 8; i++) {
    await g.evaluate(() => window.__game.buildMode.survival.ownerPanel.city.undo())
    await a.waitForFunction((k) => window.__game.buildMode.survival.lobby._buildN === k, i, { timeout: 30000 })
  }
  // (Only the cells the owner touched: the game itself digs and plants too.)
  const touched = [...new Set(Object.values(db.root.serverBuilds[serverId]).flatMap((o) => [...cellsOf(o.parts || []).keys()]))].filter((k) => k.split(',').every((v, i) => (i === 1 ? v < 64 : Math.abs(v) <= 16)))
  expect(touched.length).toBeGreaterThan(15000)
  expect(await a.evaluate((keys) => {
    const ours = new Set(keys)
    const list = (text) => new Set(text.split('|').filter((k) => ours.has(k.slice(0, k.lastIndexOf(',')))))
    const now = list(window.__area())
    const was = list(window.__before)
    return { gone: [...was].filter((k) => !now.has(k)).slice(0, 12), extra: [...now].filter((k) => !was.has(k)).slice(0, 12) }
  }, touched)).toEqual({ gone: [], extra: [] })
  expect(await n(g)).toBe(8)
  // A show from the menu reaches the game.
  await g.evaluate(() => { const p = window.__game.buildMode.survival.ownerPanel; p.city.toggle(false); p.show(); document.getElementById('owner-show').value = 'moonParty'; document.querySelector('#owner-panel [data-act="show"]').click() })
  await a.waitForFunction(() => window.__game.buildMode.survival.laws?.g === 0.2, null, { timeout: 30000 })
  await g.waitForFunction(() => /Moon Party/.test(document.getElementById('owner-show-now').textContent), null, { timeout: 20000 })
  expect(await g.evaluate(() => document.querySelectorAll('#city-builder').length)).toBe(1)
  expect(errors).toEqual([])
})
