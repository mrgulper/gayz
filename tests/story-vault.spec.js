import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

// The Gold Fog, Chapter 3, batch 4 (2026-12-23, VaultPlace.js, VaultTraps.js,
// TheVault.js, Breathe.js, FrostGiantFight.js): the vault with its three
// locks and four traps, and the way out with the fog behind you, the white
// gem and Freeze. Game time is stepped by hand where it matters.

test('Story: Chapter 3, Mission 7, The Vault', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, go, start, joined } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(26)
    const V = 1240
    const shut = (x) => !!bm.getBlockAt(x, 241, V)
    out.vault = F.zone === 'vault' && shut(-43) && shut(-4) && shut(34) && shut(62) && L.gems.red && !L.gems.white
    await until(scene)
    out.scene = /locks/i.test(scene().textContent)
    await talk()
    await until(() => F.cur?.do === 'vaultlock')
    out.bar = await until(() => /Gaymi/.test(document.getElementById('escort-bar')?.textContent || ''), 5000)

    // ---- 1. Guard Gaymi ----
    go(-55, V + 0.5)
    const aim = F.target({ gfHunt: true, x: -47, z: V })
    out.after = Math.abs(aim.x + 45) < 0.1 && F.target({ gfHunt: false, x: -47, z: V }) === null
    aim.hurt(20)
    out.hurt = L.hp === 125
    out.come = await until(() => F._list.length > 0, 15000)
    L._lockStep(20, F.cur)
    out.pins = L._pin >= 2 && /Pins left/.test(document.getElementById('escort-bar').textContent)
    L.left = 0.01
    out.one = await until(() => F.cur?.tip === 'beams', 5000) && !shut(-43) && !document.getElementById('escort-bar')

    // ---- The beams: jump the low ones, crouch under the high ones ----
    let hurt = 0
    s._hurtPlayer = (n) => { hurt += n }
    const low = L.beams.list.find((o) => o.kind === 'low' && !o.move)
    const high = L.beams.list.find((o) => o.kind === 'high' && !o.move)
    const sweep = L.beams.list.find((o) => o.kind === 'sweep')
    const at = (o, y = 241, dz = 0.5) => ({ x: o.at, y, z: V + dz })
    out.low = L.beams.touches(low, at(low), low.at, 1.8) && !L.beams.touches(low, at(low, 241.8), low.at, 1.8)
    out.high = L.beams.touches(high, at(high), high.at, 1.8) && !L.beams.touches(high, at(high), high.at, 1.5)
    out.through = L.beams.touches(low, { x: low.at + 0.8, y: 241, z: V }, low.at - 0.8, 1.8)
    out.sweep = L.beams.touches(sweep, { x: sweep.at, y: 241, z: sweep.zs[0] }, sweep.at, 1.8) && !L.beams.touches(sweep, { x: sweep.at, y: 241, z: sweep.zs[0] + 1 }, sweep.at, 1.8)
    go(low.at, V + 0.5)
    out.beam = await until(() => hurt >= 10 && L._alarms === 1, 5000)
    s._hurtPlayer = () => {}
    go(-19, V + 0.5)
    out.parts = await until(() => F.cur?.do === 'lockparts', 5000) && !L.beams.on

    // ---- 2. The strongroom ----
    out.guards = await until(() => L.guards.list.length === 6, 15000) && L.guards.list.every((z) => z.gfWander)
    out.three = L.boxes.filter((b) => b.part).length === 3
    const search = (b) => {
      go(b.x, b.z + (b.z < V ? 1.4 : -1.4))
      return F.use() === true && b.open
    }
    out.empty = search(L.boxes.find((b) => !b.part)) && F._got === 0 && L.guards.list.every((z) => z.gfWander)
    out.part = search(L.boxes.find((b) => b.part && !b.open)) && F._got === 1 && L.guards.list.filter((z) => !z.gfWander).length === 2
    const woke = L.guards.list.find((z) => !z.gfWander)
    const [wx, wz] = [woke.x, woke.z]
    out.walks = await until(() => Math.hypot(woke.x - wx, woke.z - wz) > 0.5 || F._gone(woke), 15000)
    search(L.boxes.find((b) => b.part && !b.open))
    search(L.boxes.find((b) => b.part && !b.open))
    // Solo: straight past the team job.
    out.two = F.cur?.tip === 'crush' && !shut(-4) && L._stage === 2

    // ---- 3. Crushing walls, falling floor ----
    for (const zb of [...s.zombies]) zb.health = 0
    const C = L.crushers
    s._hurtPlayer = (n) => { hurt += n }
    hurt = 0
    const c = C.list[1]
    c.t = 1 - C._t // open
    go(c.x, V + 0.5)
    C.update(0, true)
    out.waits = hurt === 0 && c.k === 0
    c.t = 2.6 - C._t // shut
    C.update(0, true)
    out.crush = hurt === 30 && s.bodyPos().x < c.x - 1.5
    c.t = 1 - C._t
    s._hurtPlayer = () => {}
    const tile = L.floor.tiles.find((o) => o.x0 === 13 && o.z0 === V - 1)
    out.floor = L.floor.tiles.length === 12 && !!bm.getBlockAt(14, 240, V)
    go(14.5, V + 0.5)
    out.falls = await until(() => tile.st === 'gone', 8000) && !bm.getBlockAt(14, 240, V) && await until(() => s.bodyPos().y < 238, 8000)
    // The steps back up: one half a block at a time, from the pit to the hall.
    const tops = []
    for (let x = 18; x >= 9; x--) {
      let y = 242
      while (y > 234 && !bm.getBlockAt(x, y, V + 5)) y--
      tops.push(y + (/slab/.test(bm.getBlockAt(x, y, V + 5)) ? 0.5 : 1))
    }
    // (x 18 is under a tile, so its floor counts from the pit.)
    out.steps = tops.slice(1).every((y, i, all) => i === 0 ? y === 237.5 : y - all[i - 1] <= 0.5) && tops[9] === 241
    const way = L.route(F.cur, { x: 14, y: 237, z: V })
    out.wayUp = way.y < 240 && Math.abs(way.z - V - 5) < 0.1
    // Halfway up, the arrow still points up the steps.
    out.wayOn = L.route(F.cur, { x: 12.5, y: 240, z: V + 5 }).x < 10
    go(8, V + 0.5)
    out.back = await until(() => tile.st === 'ok', 15000) && !!bm.getBlockAt(14, 240, V)

    // ---- 4. The code ----
    go(25, V + 0.5)
    out.code = await until(() => F.cur?.do === 'vaultcode' && !!L.code, 8000)
    const press = (i) => {
      go(L.plates[i].x, L.plates[i].z)
      return F.use() === true
    }
    out.shows = L.code.showing && press(0) && L.code.i === 0
    out.watched = await until(() => !L.code.showing, 15000)
    const q = F._spawnQ.length
    press((L.code.seq[0] + 1) % 4)
    out.wrong = L.code.showing && L.code.i === 0 && F._spawnQ.length > q
    const solve = async () => {
      // (The lamps' show, by hand: too long for a slow machine.)
      for (let k = 0; k < 600 && L.code.showing; k++) L._codeStep(0.05)
      await until(() => !L.code.showing, 15000)
      for (const i of [...L.code.seq]) press(i)
    }
    await solve()
    out.round = F._got === 1 && L.code.seq.length === 4
    await solve()
    await solve()
    out.open = F.cur?.do === 'hoard' && !shut(34)

    // ---- The great vault ----
    const n = spilled.length
    go(48.5, V + 0.5)
    await until(scene, 25000)
    out.rich = spilled.length - n >= 36
    out.trap = shut(34) && /gold in the world/.test(scene()?.textContent || '')
    await talk()
    out.next = await until(() => F.mission === 27, 60000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 27
    s.stop()
    g._exitBuildMode?.()
    await wait(300)

    // They get to Gaymi: lost.
    const S1 = await start(26)
    await until(scene)
    await talk()
    await until(() => S1.F.cur?.do === 'vaultlock')
    S1.L.hurtGaymi(999)
    out.fails = await until(() => S1.F.over, 5000) && /Gaymi/.test(S1.F.endText(false).title) && S1.F.againMission() === 26 && S1.F.againPart() === 1
    S1.s.stop()
    g._exitBuildMode?.()
    await wait(300)

    // Knocked out by the lights: there again, the first two doors open.
    g._goldFogNext = { mission: 26, part: 5 }
    await g._enterBuildMode({ map: 'map3', play: true })
    await until(() => g.buildMode?.survival?.goldFog?.cur?.do === 'vaultcode')
    const sv = g.buildMode.survival
    out.again = sv.goldFog.line.checkpoint === 5 && !shut(-43) && !shut(-4) && shut(34) && sv.bodyPos().x > 22 && !scene()
    sv.stop()
    g._exitBuildMode?.()
    await wait(300)

    // Two players: the second lock's two wheels.
    const S2 = await start(26, true)
    const { put2, to } = await joined(S2, true)
    to((st) => st.do === 'team')
    const [a, b] = S2.F.cur.spots
    go(a[0], a[1])
    put2(b[0], b[1])
    S2.F._team.update(0.1)
    out.team = S2.F.cur?.job === 'vaultwheels' && S2.F._team.filled === true
    S2.F._team.done = 99
    out.teamOpen = await until(() => S2.F.cur?.tip === 'crush', 8000)
    S2.s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 3, Mission 8, Breathe and Freeze', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, go, start, joined } = window.__gf
    const out = {}
    let { s, F, L, spilled, bm } = await start(27)
    const V = 1240
    const shut = (x) => !!bm.getBlockAt(x, 241, V)
    out.vault = F.zone === 'vault' && shut(34) && shut(62) && shut(146) && shut(154) && F.freeze() === false
    await until(scene)
    out.scene = /vault fills/i.test(scene().textContent)
    await talk()
    out.run = await until(() => F.cur?.do === 'fogrun', 5000) && !shut(62)

    // ---- The tunnel: every step of the way is open ----
    let p = { x: 63, y: 241, z: V + 0.5 }
    out.way = true
    for (let i = 0; i < 80 && p.x < 121; i++) {
      const w = L.route(F.cur, p)
      const [dx, dz] = [w.x - p.x, w.z - p.z]
      const d = Math.hypot(dx, dz)
      p = { x: p.x + (dx / d) * Math.min(2, d), y: 241, z: p.z + (dz / d) * Math.min(2, d) }
      for (const y of [241, 242]) if (bm.getBlockAt(Math.floor(p.x), y, Math.floor(p.z))) out.way = `blocked at ${p.x} ${p.z}`
    }
    out.arrives = p.x >= 121

    // ---- The fog ----
    let hurt = 0
    s._hurtPlayer = (n) => { hurt += n }
    go(70, V - 6)
    L._wait = 0
    L.front = 0
    L._runStep(1)
    const far = L.front
    L.front = L.lead - 5
    const f0 = L.front
    L._runStep(1)
    out.chases = far > 7 && L.front - f0 > 3 && L.front - f0 < 4
    out.zombies = F._spawnQ.length + F._list.length > 0
    L.front = L.lead + 6
    L._in.clear()
    for (let i = 0; i < 6; i++) L._fogHurts(0.5)
    out.fog = hurt >= 12 && /fog/i.test(document.getElementById('pill-gffog').textContent)
    L._showFog()
    out.seen = L.fogMesh.count > 100 && L.fogMesh.count < L._puffs.length
    out.useKey = F.use() === true && L.gems.on
    hurt = 0
    for (let i = 0; i < 6; i++) L._fogHurts(0.5)
    out.shield = hurt === 0
    L.gems.left = 0
    s._hurtPlayer = () => {}
    out.friends = await until(() => F.keeper.x > 70, 8000)
    go(123, V + 0.5)

    // ---- The Frost Giant ----
    out.boss = await until(() => F.cur?.do === 'boss' && F._fight?.zb, 8000) && shut(119)
    const f = F._fight
    F._waitScene = true // (it stands still while the test steps it)
    const real = f.update.bind(f)
    f.update = () => {}
    s._hurtPlayer = (n) => { hurt += n }
    hurt = 0
    go(130.5, V + 0.5)
    f._fire()
    out.ice = bm.getBlockAt(130, 240, V) === 'packedice' && s.skate.iceAt(s.bodyPos())?.grip < 0.5 && f.falling.length === 5
    for (let i = 0; i < 40; i++) f._ringStep(0.05)
    out.icicle = hurt >= 14 && !f.falling.length
    hurt = 0
    f._fire()
    go(142, V + 9)
    for (let i = 0; i < 40; i++) f._ringStep(0.05)
    out.dodged = hurt === 0
    for (let i = 0; i < 5; i++) f._freeze(140, V + 6)
    out.thaws = bm.getBlockAt(130, 240, V) !== 'packedice' && f.patches.length === 4
    f._set('walk', 0.01)
    real(0.05)
    const swells = f.state === 'swell'
    for (let i = 0; i < 40 && f.state !== 'tired'; i++) real(0.1)
    out.turns = swells && f.state === 'tired'
    real(0.01)
    out.softer = f.zb.gfTough === 1
    f._set('walk', 5)
    real(0.01)
    out.skin = f.zb.gfTough < 0.5
    f.zb.health = f.zb.maxHealth * 0.3
    real(0.05)
    out.parts = f.part === 3
    s._hurtPlayer = () => {}
    F._waitScene = false
    f.zb.health = 0
    out.white = await until(() => F._battery.some((b) => b.m.name === 'gf-white-gem'), 8000) && bm.getBlockAt(140, 240, V + 6) !== 'packedice'
    const gem = F._battery.find((b) => b.map)
    go(gem.x, gem.z)
    await until(scene, 8000)
    out.got = L.gems.white && !shut(146)
    await talk()

    // ---- Freeze: the F key, for real ----
    await until(() => F.cur?.do === 'freezevic')
    out.cold = L.gems.iceCharge < 0.5 && F.againPart() === 3
    L.gems.iceCharge = 1
    out.pill = await until(() => /Freeze: press F/.test(document.getElementById('pill-gffreeze')?.textContent || ''), 5000)
    out.turning = await until(() => L.turn > 0.01 && /Victor/.test(document.getElementById('escort-bar')?.textContent || ''), 8000)
    const key = () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', bubbles: true }))
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF', bubbles: true }))
    }
    go(124, V + 0.5)
    await until(() => F._list.some((z) => !F._gone(z) && !z.gfOut), 15000)
    const zb = F._list.find((z) => !F._gone(z) && !z.gfOut)
    Object.assign(zb, { x: 126, z: V + 1 })
    key()
    out.frozen = zb.frozen > 4 && L.gems.freezes === 1 && !L.saved && F.freeze() === false
    out.shell = await until(() => L.gems.shells.count > 0, 3000)
    L.gems.iceCharge = 1
    go(140, V + 0.5)
    key()
    out.saved = L.saved && F.cur?.do === 'goto' && L.turn < 1

    // ---- Out ----
    const n = spilled.length
    go(150.5, V + 0.5)
    await until(() => /stopped/.test(scene()?.textContent || ''), 8000)
    out.store = shut(146) && shut(154)
    await talk()
    await until(() => F.cur?.do === 'river')
    const x0 = s.bodyPos().x
    out.burst = !shut(154) && L.river.visible
    out.swept = await until(() => s.bodyPos().x > x0 + 12, 15000)
    out.out = await until(() => /AGAIN/.test(scene()?.textContent || ''), 30000) && s.bodyPos().x > 195
    out.loot = spilled.length - n >= 20
    await talk()
    out.won = await until(() => F.mission === 28, 60000) && !F.won && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 28
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('pill-gffreeze')?.classList.contains('on')
    g._exitBuildMode?.()
    await wait(300)

    // Too late for Victor: lost.
    ;({ s, F, L } = await start(27))
    await until(scene)
    await talk()
    F.step = F.steps.findIndex((st) => st.do === 'freezevic') - 1
    L.gems.giveFreeze()
    F._next()
    L.turn = 0.999
    out.fails = await until(() => F.over, 8000) && /Victor/.test(F.endText(false).title) && F.againMission() === 27
    s.stop()
    g._exitBuildMode?.()
    await wait(300)

    // Two players: the cave's door; Player 2 can Freeze and slides too.
    const S2 = await start(27, true)
    const { c, put2, to } = await joined(S2, true)
    S2.L.setDoor('cave', false)
    to((st) => st.do === 'team')
    const [a, b] = S2.F.cur.spots
    go(a[0], a[1])
    put2(b[0], b[1])
    S2.F._team.update(0.1)
    out.team = S2.F.cur?.job === 'holddoor' && S2.F._team.filled === true
    S2.L.gems.giveFreeze()
    c._onPress(11, false)
    out.p2 = S2.L.gems.freezes === 1 && Math.abs(S2.L.gems.frost.position.x / S2.F.B - b[0]) < 0.6
    S2.s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})
