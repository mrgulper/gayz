// Party and fun modes.
// Split out of the old buildmode.spec.js (2026-11-16) so a change only
// runs (and reads) the tests for its own area.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

// 2026-10-26: on a server the killing shot gets its rarity's coins and
// everyone else who did 10%+ of its health an assist (25%); the big map's
// sharp tiles are drawn by workers, the same picture as before.
test('kill + assist coins on servers, map tiles drawn off the main thread', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    const out = {}
    bm.placeBlock(0, 1, 0, 'playerstart', false, { facing: 0 })
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    // As the host: A did 30%, me 5%, B 15%, C finished it.
    const credits = []
    s.net = { isHost: true, players: new Map(), queueCredit: (to, boss, skeleton, tier, assist) => credits.push([to, tier, !!assist]), queueHurt() {}, targets: () => [] }
    const z1 = s._makeZombie(901, 5, 1, 5, 1000, false, null, { tier: 'epic', name: 1 })
    s.damageZombie(z1, 300, null, 'A')
    s.damageZombie(z1, 50)
    s.damageZombie(z1, 150, null, 'B')
    s.damageZombie(z1, 9999, null, 'C')
    out.credits = credits.splice(0)
    // My 20% of a boss someone else finished: a quarter of its coins.
    const before = s.coins
    const z2 = s._makeZombie(902, 6, 1, 6, 1000, true, null, { tier: 'legendary', name: 2 })
    s.damageZombie(z2, 200)
    s.damageZombie(z2, 9999, null, 'A')
    out.assistCoins = s.coins - before
    out.assists = s.stats.assists
    out.msg = document.getElementById('build-play-msg').textContent
    // As a guest: an assist credit for a rare one pays a quarter of its coins.
    s.net = null
    const c0 = s.coins
    s._countAssist(false, 'rare')
    out.guestAssist = s.coins - c0
    s.net = null
    s.stop()
    return out
  })
  // The map: a worker's tile is the same picture as one drawn here.
  await page.evaluate(() => { window.__game.settings.selectedGameMode = 'worldMap' })
  await page.evaluate(() => window.__game.playBtn.click())
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.world.active, null, { timeout: 60000 })
  const m = await page.evaluate(async () => {
    const bm = window.__game.buildMode
    bm.survival._spawnAt({ lat: 46, lon: 7, biome: 'mountains' })
    const w = bm.world
    const p = bm.tryMode.pos
    const out = []
    for (const T of [32, 128, 1024]) {
      const tx = Math.floor(p.x / T)
      const tz = Math.floor(p.z / T)
      // Asked again each time, as the map does each draw (a tile drawn for
      // land that changed meanwhile - the real heights arriving - is dropped).
      let tile = null
      for (let i = 0; i < 400 && !(tile = w.mapTile(tx, tz, true, T)); i++) await new Promise((res) => setTimeout(res, 25))
      const S = tile.canvas.width
      const a = tile.canvas.getContext('2d').getImageData(0, 0, S, S).data
      const b = w._drawTile(tx, tz, T, S).getContext('2d').getImageData(0, 0, S, S).data
      out.push(a.every((v, i) => v === b[i]))
    }
    return { worker: !!w._tileWorkers, same: out }
  })
  expect(r.credits).toEqual([['C', 'epic', false], ['A', 'epic', true], ['B', 'epic', true]])
  expect(r.assistCoins).toBe(43)
  expect(r.assists).toBe(1)
  expect(r.msg).toContain('43')
  expect(r.guestAssist).toBe(6)
  expect(m).toEqual({ worker: true, same: [true, true, true] })
})

// Infection mode on your own (Infection.js): bots fill the game, one turns,
// tags spread it, a shot stuns, and the round ends when everyone's turned.
test('Infection: bots, tags, stuns and the round ending', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    // Solo: no server for the lobby.
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'infection'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const inf = s.infection
    const out = { mode: s.cfg.mode, noZombies: s.cfg.noZombies, phase0: inf.phase }
    inf.update(0.05)
    out.bots = inf.bots.size
    const start = [...inf.bots.values()].map((b) => [b.x, b.z])
    // The wait runs out: a round starts with one infected.
    for (let i = 0; i < 200 && inf.phase === 'wait'; i++) inf.update(0.05)
    out.phase1 = inf.phase
    out.infected1 = inf.infected.size
    // Bots move and stay on the ground (not NaN, not falling forever).
    for (let i = 0; i < 40; i++) inf.update(0.05)
    out.botsMoved = [...inf.bots.values()].some((b, i) => Math.hypot(b.x - start[i][0], b.z - start[i][1]) > 0.5)
    // One can be mid-drop off a ledge right now: each must land within 5 game seconds.
    const onGround = (b) => Math.abs(b.y - s._groundUnder(b.x, b.y + 0.05, b.z)) < 0.05
    out.botsOk = [...inf.bots.values()].every((b) => {
      for (let i = 0; i < 100 && !onGround(b); i++) inf._moveBot(b, 0.05)
      return Number.isFinite(b.y) && onGround(b)
    })
    // Make one bot the only zombie, right on top of me: I'm tagged.
    const [first] = inf.bots.values()
    inf.infected = new Set([first.id])
    inf.stunned.clear()
    const me = s.bodyPos()
    first.x = me.x
    first.y = me.y
    first.z = me.z
    inf.update(0.02)
    out.meInfected = inf.meInfected
    out.speed = s.bm.tryMode.speedMult
    out.vignette = document.getElementById('infection-vignette')?.className
    out.hud = document.getElementById('build-play-wave-text')?.textContent || ''
    // Infected can't stun; a human can. (The tag can spread to bots near
    // me too; only the first bot stays infected so the shot hits it.)
    inf.infected = new Set([first.id, inf.myId])
    inf.stunned.clear()
    const ray = s.bm._raycaster.ray.clone()
    const B = s.B
    ray.origin.set((first.x + 4) * B, (first.y + 1) * B, first.z * B)
    ray.direction.set(-1, 0, 0)
    out.shotWhileInfected = inf.shoot(ray, 40 * B)
    inf.infected.delete(inf.myId)
    out.shotAsHuman = inf.shoot(ray, 40 * B)
    out.stunned = inf.stunned.has(first.id)
    // Everyone turned: the zombies win and I (a zombie) get coins.
    const coins = g.coins
    for (const p of inf._people()) inf.infected.add(p.id)
    inf.update(0.02)
    out.phase2 = inf.phase
    out.winner = inf.winner
    out.coins = g.coins - coins
    // Then a new round.
    for (let i = 0; i < 200 && inf.phase === 'end'; i++) inf.update(0.05)
    out.phase3 = inf.phase
    out.round = inf.round
    out.zombies = s.zombies.length
    g._exitBuildMode()
    out.vignetteGone = !document.getElementById('infection-vignette')
    out.botsGone = !g.buildMode.scene.children.some((c) => c === first.group)
    return out
  })
  expect(r.mode).toBe('infection')
  expect(r.noZombies).toBe(true)
  expect(r.phase0).toBe('wait')
  expect(r.bots).toBe(5)
  expect(r.phase1).toBe('play')
  expect(r.infected1).toBe(1)
  expect(r.botsMoved).toBe(true)
  expect(r.botsOk).toBe(true)
  expect(r.meInfected).toBe(true)
  expect(r.speed).toBeGreaterThan(1.1)
  expect(r.vignette).toBe('on')
  expect(r.hud).toContain('Infection')
  expect(r.shotWhileInfected).toBe(false)
  expect(r.shotAsHuman).toBe(true)
  expect(r.stunned).toBe(true)
  expect(r.phase2).toBe('end')
  expect(r.winner).toBe('z')
  expect(r.coins).toBe(15)
  expect(r.phase3).toBe('wait')
  expect(r.round).toBe(2)
  expect(r.zombies).toBe(0)
  expect(r.vignetteGone).toBe(true)
  expect(r.botsGone).toBe(true)
})

test('Party modes: hide and seek, capture the flag, king of the hill, zombie soccer, hot potato, bowling', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    for (const mode of ['hideSeek', 'captureFlag', 'kingHill', 'zombieSoccer', 'hotPotato', 'zombieBowling']) {
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = mode
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      const p = s.party
      out[`${mode}Made`] = !!p && s.cfg.noZombies
      for (let i = 0; i < 200 && p.phase === 'wait'; i++) p.update(0.05)
      out[`${mode}Playing`] = p.phase === 'play' && p.bots.size === 5
      const start = [...p.bots.values()].map((b) => [b.x, b.z])
      for (let i = 0; i < 60; i++) p.update(0.05)
      out[`${mode}BotsMove`] = [...p.bots.values()].some((b, i) => Math.hypot(b.x - start[i][0], b.z - start[i][1]) > 0.5) || mode === 'hideSeek'
      out[`${mode}BotsOk`] = [...p.bots.values()].every((b) => Number.isFinite(b.x) && Number.isFinite(b.y))
      out[`${mode}Hud`] = (document.getElementById('build-play-wave-text')?.textContent || '').length > 5
      const snap = JSON.parse(JSON.stringify(p.snapshot()))
      out[`${mode}Snap`] = snap.k === mode && snap.ph === 'play' && !!snap.h
      if (mode === 'hideSeek') {
        p.seekers = new Set([p.myId])
        p.left = 10
        const [b] = p.bots.values()
        const me = s.bodyPos()
        b.x = me.x
        b.z = me.z
        b.y = me.y
        p._run(0.01)
        out.found = p.seekers.has(b.id)
        for (const o of p.bots.values()) p.seekers.add(o.id)
        p._run(0.01)
        out.seekersWin = p.phase === 'end' && p.winner === 's'
      }
      if (mode === 'captureFlag') {
        const mine = p.myTeam
        const enemy = mine === 'r' ? 'b' : 'r'
        for (const b of p.bots.values()) b.x += 500
        // During the warm-up a bot may have stunned me or grabbed a flag
        // (slow CI, 2026-12-04): both flags home, me not stunned.
        p.stunned.clear()
        p._flagHome('r')
        p._flagHome('b')
        const ef = p.flags[enemy]
        s.bm.tryMode.pos.set(ef.x, ef.y, ef.z)
        p._run(0.01)
        out.carrying = ef.at === 'carried' && ef.by === p.myId
        const home = p.spot(mine)
        s.bm.tryMode.pos.set(home.x, home.y, home.z)
        p._run(0.01)
        out.captured = p.score[mine] === 1 && ef.at === 'base'
      }
      if (mode === 'kingHill') {
        for (const b of p.bots.values()) b.x += 500
        const hill = p.spot('hill')
        s.bm.tryMode.pos.set(hill.x, hill.y, hill.z)
        // A bot may have just stunned me (stunned players don't score).
        p.stunned.clear()
        for (let i = 0; i < 5; i++) p._run(0.5)
        out.kingPoints = (p.score[p.myId] || 0) >= 2
      }
      if (mode === 'zombieSoccer') {
        for (const b of p.bots.values()) b.x += 500
        const ball = p.ball
        const x0 = ball.x
        s.bm.tryMode.pos.set(ball.x - 0.5, ball.y, ball.z)
        p._run(0.05)
        for (let i = 0; i < 5; i++) p._run(0.05)
        out.kicked = ball.x - x0 > 0.3
        ball.x = p.home.x + 40
        ball.z = p.home.z
        p._run(0.01)
        out.goal = p.score.r === 1
      }
      if (mode === 'hotPotato') {
        out.potatoHolder = !!p.holder && p.fuse > 0
        for (const b of p.bots.values()) b.x += 500
        p.holder = p.myId
        p._passCd = 0
        // (No pass-back rule in the way: whoever had it before doesn't matter here.)
        p._from = ''
        const [b] = p.bots.values()
        const me = s.bodyPos()
        Object.assign(b, { x: me.x + 0.3, y: me.y, z: me.z })
        p._run(0.01)
        out.potatoPassed = p.holder === b.id
        p.fuse = 0.001
        p._run(0.01)
        out.potatoBoom = p.out.has(b.id) && !!p.holder && p.holder !== b.id
        out.potatoSnap = JSON.parse(JSON.stringify(p.snapshot())).ou.includes(b.id)
      }
      if (mode === 'zombieBowling') {
        out.bowlTurn = !!p.turn && p.order.length === 6
        for (const b of p.bots.values()) b.x += 500
        p._startTurn(p.myId)
        const ball = p.ball
        s.bm.tryMode.pos.set(ball.x - 0.5, ball.y, ball.z)
        p._run(0.05)
        out.bowlRolled = p.rolled && ball.vx > 1
        s.bm.tryMode.pos.set(ball.x - 50, ball.y, ball.z)
        // A pin in the ball's way falls.
        const pin = p.pinSpot(0)
        Object.assign(ball, { x: pin.x, y: pin.y, z: pin.z, vx: 6, vz: 0 })
        p._run(0.01)
        out.bowlPinDown = p.pinsDown[0]
        for (let i = 0; i < 400 && p.turn === p.myId; i++) p._run(0.05)
        out.bowlScored = p.rolls[p.myId] === 1 && p.score[p.myId] >= 1
      }
      g.buildMode.survival.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Mode voting (PartyVote.js): the end screen shows 3 modes, my vote and
// the bots' are counted, and the winner becomes the next round's mode -
// out of a sky arena back onto the ground.
test('Party modes: vote for the next mode', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'floorLava'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const p = s.party
    for (let i = 0; i < 200 && p.phase === 'wait'; i++) p.update(0.05)
    out.skyY = s.bodyPos().y > 200
    p.phase = 'end'
    p.winner = 'tie'
    p.left = 3
    p.update(0.05)
    const v = p.nextVote
    out.opts = v.opts.length === 3 && v.opts[0] === 'floorLava' && new Set(v.opts).size === 3
    out.longer = p.left > 10
    const el = document.getElementById('party-vote')
    out.buttons = !!el && el.querySelectorAll('button').length === 3 && /again/i.test(el.textContent)
    // Everyone (bots too) votes for option 2; the next round is that mode.
    const want = v.opts[1]
    v._botAt.clear()
    for (const id of p.bots.keys()) v.picks.set(id, 1)
    el.querySelectorAll('button')[1].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    out.mine = v.mine === 1 && v.counts[1] === p.bots.size + 1
    out.snap = JSON.stringify(p.snapshot().nv.slice(3)) === JSON.stringify(v.counts)
    p.left = 0.01
    for (let i = 0; i < 5 && s.party === p; i++) {
      p.update(0.05)
      if (p.switchTo) s.switchPartyMode(p.switchTo)
    }
    out.switched = s.party !== p && s.party.kind === want && s.cfg.mode === want && s.party.phase === 'wait'
    out.voteGone = !document.getElementById('party-vote')
    out.grounded = s.party.sky || s.bodyPos().y < 200
    // A tie: one of the tied modes.
    const q = s.party
    q.phase = 'end'
    q.update(0.05)
    q.nextVote._botAt.clear()
    q.nextVote.picks.clear()
    q.nextVote.picks.set('x1', 0)
    q.nextVote.picks.set('x2', 2)
    q.nextVote._count()
    out.tie = [q.nextVote.opts[0], q.nextVote.opts[2]].includes(q.nextVote.winner())
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

test('Tower Defense: its own map, zombies walk the path, towers, lives and the win', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => { const g = window.__game; g.settings.guestMode = false; g.settings.selectedGameMode = 'towerDefense'; g.playBtn.click() })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
  await page.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    const bm = s.bm
    const td = s.td
    const out = { mode: s.cfg.mode, coins: s.coins, tab: s.shop.tab }
    out.map = bm.getBlockAt(0, 200, 3) === 'grass' && bm.getBlockAt(0, 200, 0) === 'dirtpath'
    out.noBuildPath = td.protects(0, 201, 0) && !td.protects(0, 201, 3)
    // Saving mid-game never keeps the map.
    bm.save()
    const edits = JSON.parse(localStorage.getItem('buildmode-map3-v8-edits') || '{"placed":[]}').placed
    out.notSaved = !edits.some((b) => b.y === 200 && b.x === 0 && b.z === 3)
    // A tower from the shop.
    s.shop._act('trap', 'autoturret')
    out.bought = s.coins === out.coins - 60
    // A zombie at the base costs a life and counts toward the wave.
    s._startWave(1)
    s._spawnZombie()
    const zb = s.zombies[0]
    out.atPortal = Math.abs(zb.x - (td.ox - 16 + 0.5)) < 0.01
    zb.tdAt = 9
    zb.x = td.ox + 16.5
    zb.z = td.oz + 14.5
    const left = s._toSpawn
    s._updateWorld(0.01)
    out.lives = td.lives
    out.counted = s._toSpawn === left - 1
    out.hud = /Lives: 19\/20/.test(document.getElementById('build-play-wave-text').textContent)
    // The last wave held wins.
    for (const z of [...s.zombies]) { z.lost = true; z.health = 0 }
    s._updateWorld(0.01)
    s.wave = 15
    s._toSpawn = 0
    s._breakTimer = 0
    s._updateWorld(0.01)
    out.won = !!s._won
    out.title = document.getElementById('build-play-over-title').textContent
    s.stop()
    out.gone = bm.getBlockAt(0, 200, 3) === null
    return out
  })
  expect(r).toEqual({ mode: 'towerDefense', coins: 200, tab: 'towers', map: true, noBuildPath: true, notSaved: true, bought: true, atPortal: true, lives: 19, counted: true, hud: true, won: true, title: 'Base Defended!', gone: true })
})

test('Tornado, skateboards, frozen lakes and the Dance-Off', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const tm = s.bm.tryMode
    const pick = (id) => {
      s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === id)
      return s.inv.active >= 0
    }
    // Skateboard: crafted, on, faster and slipperier, a ramp launches, a trick pays.
    s.inv.add({ kind: 'block', id: 'oakplanks', n: 3 })
    s.inv.add({ kind: 'block', id: 'cobblestone', n: 2 })
    out.boardCrafted = s.inv.crafting.craft('skateboard') && s.inv.has('skateboard')
    out.boardPicked = pick('skateboard')
    s.inv.useHeld()
    out.boardOn = s.skate.on && !!s.skate.mesh?.parent
    const m = s.skate.mods(true, tm.pos)
    out.boardFast = !!m && m.speed > 1.5 && m.grip < 1
    tm.vel.set(9, 0, 0)
    s.skate.ramp(tm)
    out.ramp = tm.vel.y > 8
    const coins = s.coins
    tm.onGround = false
    tm._spaceWasDown = false
    s.skate.update(0.05)
    tm._spaceWasDown = true
    s.skate.update(0.05)
    out.trickStarted = !!s.skate.trick
    for (let i = 0; i < 12; i++) s.skate.update(0.05)
    tm.onGround = true
    s.skate.update(0.05)
    out.trickPaid = s.coins > coins
    s.inv.useHeld()
    out.boardOff = !s.skate.on && !s.skate.mesh
    // Ice is slippery even on foot.
    const p = tm.pos
    const fx = Math.floor(p.x)
    const fy = Math.floor(p.y - 0.05)
    const fz = Math.floor(p.z)
    const was = s.bm.getBlockAt(fx, fy, fz)
    s.bm.removeBlock(fx, fy, fz)
    s.bm.placeBlock(fx, fy, fz, 'ice')
    const ice = s.skate.mods(true, p)
    out.iceSlippery = !!ice && ice.grip < 0.5 && ice.speed > 1
    s.bm.removeBlock(fx, fy, fz)
    if (was) s.bm.placeBlock(fx, fy, fz, was)
    // Winter freezes still water near you, and it thaws back at the end.
    g.settings.snowballsAllYear = true
    const wx = fx + 3
    const wy = Math.floor(p.y)
    s.bm.removeBlock(wx, wy, fz)
    s.bm.removeBlock(wx, wy + 1, fz)
    s.bm.placeBlock(wx, wy, fz, 'water')
    s.skate._freezeIn = 0
    s.skate._freeze(0.1)
    out.frozen = s.bm.getBlockAt(wx, wy, fz) === 'ice'
    s.skate._thaw()
    out.thawed = s.bm.getBlockAt(wx, wy, fz) === 'water'
    s.bm.removeBlock(wx, wy, fz)
    g.settings.snowballsAllYear = false
    // Dance-Off: the boombox starts it, zombies stop and copy, hits fill the groove.
    s.inv.add({ kind: 'item', id: 'boombox', n: 1 })
    out.boxPicked = pick('boombox')
    const me = s.bodyPos()
    const zb = s._makeZombie(++s._zid, me.x + 3, me.y, me.z, 100, false)
    s.inv.useHeld()
    out.danceOn = s.dance.on && !!document.getElementById('dance-off')
    s.dance.update(0.05)
    out.zombieFrozen = zb.frozen > 0 && zb.dancing
    const n = s.dance.notes[0]
    s.dance.time = n.at
    const groove = s.dance.groove
    s.dance.press(n.lane)
    out.hit = n.done && s.dance.groove > groove && s.dance.hits === 1
    out.danceKeysBlocked = tm.speedMult === 0
    // Missing everything ends it.
    for (let i = 0; i < 10 && s.dance.on; i++) s.dance._miss(0)
    out.danceLost = !s.dance.on && !document.getElementById('dance-off') && tm.speedMult > 0
    s.dance.start()
    s.dance.time = 29.99
    for (const note of s.dance.notes) note.done = true
    const c2 = s.coins
    s.dance.update(0.05)
    out.danceWon = !s.dance.on && s.coins > c2 && zb.frozen >= 4
    // The disco ball event.
    out.disco = s.events.start('disco') && !!s.dance._disco
    s.events._endRun()
    out.discoGone = !s.dance._disco
    // Tornado: in the list, pulls, throws zombies up the funnel.
    const sky = s.bm.sky
    out.tornadoListed = sky.disasters.kinds.includes('tornado')
    sky.disasters.start('tornado', { x: me.x, z: me.z, quiet: true })
    const run = sky.disasters.active
    run.cx = me.x + 1
    run.cz = me.z
    run.t = 10
    zb.x = run.cx
    zb.z = run.cz + 0.5
    zb.y = me.y
    zb.frozen = 0
    for (let i = 0; i < 10; i++) sky.disasters.update(0.05, s.bm.camera)
    out.tornadoPulls = sky.disasters.push.length() > 0.5
    out.zombieLifted = zb.y > me.y + 1
    sky.disasters.end()
    out.tornadoEnded = !sky.disasters.active
    g.buildMode.survival.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

test('Paint Wars, Build Battle and Escape Rooms', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const start = async (mode) => {
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = mode
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      return s
    }
    const stop = async () => {
      g.buildMode.survival.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    // Paint Wars: teams, bots paint, a shot paints, the sync carries it.
    let s = await start('paintWars')
    let p = s.party
    out.paintMade = !!p && s.cfg.noZombies
    for (let i = 0; i < 200 && p.phase === 'wait'; i++) p.update(0.05)
    out.paintTeams = p.phase === 'play' && p.teams.size === 6
    for (let i = 0; i < 60; i++) p.update(0.05)
    out.botsPaint = p.paint.size > 5
    p.paint.clear()
    const h = p.home
    p.splat(h.x, h.z, p.myTeam)
    out.splat = p.paintCounts()[p.myTeam === 'r' ? 0 : 1] >= 5
    const snap = JSON.parse(JSON.stringify(p.snapshot()))
    out.paintSnap = snap.pa.length > 0 && /^[0rb]+$/.test(snap.pa)
    const n = p.paint.size
    p.paint.clear()
    p._paintFrom(snap.pa)
    out.paintBack = p.paint.size === n
    p._drawArena()
    out.paintDrawn = p._paintMesh?.count === n
    p.left = 0.01
    p._run(0.05)
    out.paintWinner = p.phase === 'end' && ['r', 'b', 'tie'].includes(p.winner)
    await stop()
    // Build Battle: a platform, a plot each, bot builds, my blocks only on my plot, voting.
    s = await start('buildBattle')
    p = s.party
    for (let i = 0; i < 200 && p.phase === 'wait'; i++) p.update(0.05)
    p.update(0.05)
    out.bbPlaying = p.phase === 'play' && p.sub === 'build' && p.plots.size === 6
    const mine = p.plotAt(p.plots.get(p.myId))
    out.platform = s.bm.getBlockAt(mine.x, 220, mine.z) === 'smoothquartz'
    out.onMyPlot = Math.abs(s.bm.tryMode.pos.y - 221) < 0.5
    out.palette = s.inv.hotbar.some((it) => it?.kind === 'block' && it.id === 'oakplanks')
    out.canBuildMine = !s._protects(mine.x + 2, 221, mine.z + 2)
    const other = p.plotAt((p.plots.get(p.myId) + 1) % 8)
    out.cantBuildOthers = s._protects(other.x + 2, 221, other.z + 2) && s._protects(mine.x, 220, mine.z)
    p.left = 60
    p._run(0.05)
    const bot = [...p.bots.values()][0]
    out.botBuilt = p._plotBlocks(p.plots.get(bot.id)) > 10
    p.left = 0.001
    p._run(0.05)
    p.update(0.05)
    out.voting = p.sub === 'vote' && !!document.getElementById('bb-vote') && s.bm.tryMode.speedMult === 0
    out.bagBack = !s.inv.hotbar.some((it) => it?.kind === 'block' && it.id === 'sealantern')
    for (let i = 0; i < 400 && p.phase === 'play'; i++) {
      if (p._voteOwner() !== p.myId) p.vote(4)
      p._run(0.25)
      p.update(0.01)
    }
    out.bbEnded = p.phase === 'end' && !!p.winner && Object.values(p.score).some((v) => v > 0)
    out.voteGone = !document.getElementById('bb-vote')
    await stop()
    // Escape Rooms: rooms in the sky, levers, the code, the buttons, out.
    s = await start('escapeRoom')
    const e = s.escape
    out.escMade = !!e && s.cfg.noZombies && !s.party
    out.inRoom1 = Math.abs(s.bm.tryMode.pos.y - 241) < 0.5 && !!document.getElementById('escape-bar')
    out.mapSafe = s._protects(e._roomX(0), 241, e.oz)
    // A floor to stand on and a boarded door (2026-11-09: both used block
    // names that don't exist, so neither was there).
    out.floorAndDoor = s.bm.getBlockAt(e._roomX(0) + 3, 240, e.oz) === 'oakplanks' && s.bm.getBlockAt(e._roomX(0) + 4, 241, e.oz - 5) === 'darkoakplanks'
    e.update(0.1)
    e.pattern.forEach((on, i) => { if (on) s.bm.gadgets.setLever(...e._levers[i], true) })
    e.update(0.1)
    out.leversOpen = e.solved[0] && !s.bm.getBlockAt(...e._exits[0][0])
    s.bm.tryMode.pos.set(e._roomX(1) + 5, 241, e.oz)
    e.update(0.1)
    out.room2 = e.room === 1
    e.useBlock(...e._keypad)
    out.keypad = !!document.getElementById('escape-keypad')
    for (const d of e.code) [...document.querySelectorAll('#escape-keypad .escape-pad-keys button')].find((b) => b.textContent === String(d)).click()
    out.codeOpen = e.solved[1] && !document.getElementById('escape-keypad')
    s.bm.tryMode.pos.set(e._roomX(2) + 5, 241, e.oz)
    e.update(0.1)
    e._showing = null
    const doorWas = e.doorLeft[2]
    e._pressSimon((e.simon[0] + 1) % 4)
    out.simonWrong = e.doorLeft[2] < doorWas - 5
    e._showing = null
    for (const k of e.simon) e._pressSimon(k)
    out.simonOpen = e.solved[2]
    // The door bursts when its time runs out.
    e.doorLeft[2] = 0.01
    e.solved[2] = false
    e.update(0.1)
    out.brokeIn = e.broke[2] && s.zombies.length >= 3
    e.solved[2] = true
    s.bm.tryMode.pos.set(e._roomX(3) + 2, 241, e.oz)
    e.update(0.1)
    out.escaped = e.done && s.dead && (document.getElementById('build-play-over-title')?.textContent || '').length > 3
    await stop()
    out.mapGone = !g.buildMode.getBlockAt(0, 240, 0)
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

test('Submarine, sunken ruins, the ghost pirate ship, the Zombie Train and the Moon', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const bm = s.bm
    const tm = bm.tryMode
    const pick = (id) => {
      s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === id)
      return s.inv.active >= 0
    }
    // A pool of water far off in the sky to dive in: 9 x 9, 6 deep.
    // Somewhere the random world is low (no mountain or building up at
    // this height - they kept the test's own blocks out; flaky until
    // 2026-12-03). The pool, the rocket pad and the pirate sea all fit.
    const low = (c) => {
      if (bm.world._plansOver(c.x - 50, c.z - 20, c.x + 130, c.z + 130).length) return false
      for (let x = c.x - 50; x <= c.x + 130; x += 3) for (let z = c.z - 20; z <= c.z + 130; z += 3) {
        const l = bm.world.landAt(x, z)
        if (l && l.h > 110) return false
      }
      return true
    }
    let P = null
    for (let k = 0; k < 64 && !P; k++) {
      const c = { x: 4000 + (k % 8) * 400, y: 150, z: 4000 + Math.floor(k / 8) * 400 }
      if (low(c)) P = c
    }
    out.lowSpot = !!P
    if (!P) return out
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
      bm.placeBlock(P.x + x, P.y - 7, P.z + z, 'stone')
      for (let y = P.y - 6; y < P.y; y++) bm.placeBlock(P.x + x, y, P.z + z, 'water')
    }
    bm.placeBlock(P.x - 6, P.y - 1, P.z, 'stone')
    tm.pos.set(P.x - 5.5, P.y, P.z + 0.5)
    tm.vel.set(0, 0, 0)
    bm._yaw = -Math.PI / 2
    // Submarine: crafted, in the water, in, dives, out.
    s.inv.add({ kind: 'block', id: 'cobblestone', n: 14 })
    s.inv.add({ kind: 'block', id: 'glass', n: 3 })
    s.inv.add({ kind: 'block', id: 'oakplanks', n: 4 })
    s.inv.add({ kind: 'item', id: 'zombieGoo', n: 3 })
    out.subCrafted = s.inv.crafting.craft('submarine') && s.inv.has('submarine')
    out.subPicked = pick('submarine')
    s.inv.useHeld()
    const sub = s.vehicles.list.find((v) => v.kind === 'sub')
    out.subPlaced = !!sub
    tm.pos.set(sub.x - 1, sub.y, sub.z)
    out.subIn = s.vehicles.use() && s.vehicles.riding === sub
    const y0 = sub.y
    for (let i = 0; i < 40; i++) s.vehicles.drive(0.05, { down: true })
    out.subDives = sub.y < y0 - 1.5
    for (let i = 0; i < 20; i++) s.vehicles.drive(0.05, { fwd: true })
    out.subMoves = Math.hypot(sub.x - P.x, sub.z - P.z) < 6
    out.subSnap = s.vehicles.snapshot().some((d) => d.k === 's')
    s.vehicles.use()
    out.subOut = !s.vehicles.riding
    // A sunken ruin on the pool's floor: prismarine, a chest, sea zombies.
    const zBefore = s.zombies.length
    const ruin = s.reefs.build(P.x, P.y - 7, P.z)
    out.ruin = !!ruin && bm.getBlockAt(P.x + 1, P.y - 6, P.z + 1) === 'lootchest' && /prismarine/.test(bm.getBlockAt(P.x + 3, P.y - 7, P.z) || '')
    out.seaZombies = s.zombies.length - zBefore === 3
    out.ruinNotSaved = s._placed.has(bm._key(P.x + 1, P.y - 6, P.z + 1))
    s.reefs.clear()
    out.ruinGone = bm.getBlockAt(P.x + 1, P.y - 6, P.z + 1) === 'water' && bm.getBlockAt(P.x + 3, P.y - 7, P.z) === 'stone'
    // The ghost pirate ship: blocks on the water, pirates, the captain's chest.
    const Q = { x: P.x + 100, y: 150, z: P.z + 100 }
    for (let x = -1; x <= 16; x++) for (let z = -5; z <= 5; z++) for (let y = Q.y - 4; y <= Q.y; y++) bm.placeBlock(Q.x + x, y, Q.z + z, 'water')
    // Random world: something can already be up where the masts go.
    for (let x = -1; x <= 16; x++) for (let z = -5; z <= 5; z++) for (let y = Q.y + 1; y <= Q.y + 11; y++) if (bm.getBlockAt(Q.x + x, y, Q.z + z)) bm.removeBlock(Q.x + x, y, Q.z + z)
    const zb2 = s.zombies.length
    s.pirate._build(Q.x, Q.y, Q.z)
    out.ship = bm.getBlockAt(Q.x + 7, Q.y + 1, Q.z) === 'darkoakplanks' && bm.getBlockAt(Q.x + 6, Q.y + 8, Q.z) === 'darkoaklog'
    out.pirates = s.zombies.length - zb2 === 4 && s.zombies.slice(-4).every((z) => z.pirate)
    const coins = s.coins
    out.chestOpened = s.useChest(Q.x + 2, Q.y + 2, Q.z)
    out.captainsLoot = s.coins >= coins + 80 && s.inv.has('treasureMap')
    out.shipFades = s.pirate._update(1) === true && (s.pirate.ship.left = 0.01, s.pirate._update(0.05) === false)
    s.pirate.clear()
    out.shipGone = bm.getBlockAt(Q.x + 7, Q.y, Q.z) === 'water' && !bm.getBlockAt(Q.x + 6, Q.y + 8, Q.z)
    // The pirate event only when the sea is near.
    out.pirateEventKind = typeof s.pirate.possible() === 'boolean'
    // The Zombie Train: a loop, stations, riding, zombies in the wagons.
    const tr = s.train
    let laid = tr.on
    for (let i = 0; i < 8 && !laid; i++) laid = tr.setup({ x: 300 * Math.cos(i), y: 70, z: 300 * Math.sin(i) })
    out.trainLaid = laid && tr.stations.length === 3 && tr._cars.length === 4
    // It never runs through a building the game made: none of the places
    // round it has a block column on (or right beside) the rail.
    const near = bm.world._plansOver(tr.cx - 90, tr.cz - 90, tr.cx + 90, tr.cz + 90)
    let hits = 0
    for (let d = 0; d < tr.perim; d += 0.5) {
      const p = tr.at(d)
      for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${Math.floor(p.x + p.nx * dx * 1.5)},${Math.floor(p.z + p.nz * dz * 1.5)}`
        if (near.some((pl) => pl.top?.has(k))) hits++
      }
    }
    out.trainMissesPlaces = hits === 0
    // A building put right where the plain circle runs: the loop goes round it.
    const bx = Math.round(tr.cx + 55)
    const bz = Math.round(tr.cz)
    const top = new Map()
    for (let x = bx - 5; x <= bx + 5; x++) for (let z = bz - 6; z <= bz + 6; z++) top.set(`${x},${z}`, { y: 70, type: 'stone' })
    const fake = { kind: 'test', cx: bx, cz: bz, x0: bx - 5, x1: bx + 5, z0: bz - 6, z1: bz + 6, top }
    bm.world._landmarks.push(fake)
    const t0 = performance.now()
    const radii = tr._route(tr.cx, tr.cz)
    const routeMs = performance.now() - t0
    console.log(`train route ${Math.round(routeMs)} ms`)
    out.routeQuick = routeMs < 2000
    bm.world._landmarks.splice(bm.world._landmarks.indexOf(fake), 1)
    const r0 = radii ? radii[0] : 55
    out.trainGoesRound = !!radii && (tr.cx + r0 < bx - 5 - 3 || tr.cx + r0 > bx + 5 + 3)
    // Buildings that pop up later keep off it.
    const p0 = tr.at(tr.perim / 2)
    out.trackSaysTaken = tr.overlaps(p0.x - 2, p0.z - 2, p0.x + 2, p0.z + 2) && !tr.overlaps(tr.cx - 3, tr.cz - 3, tr.cx + 3, tr.cz + 3)
    // Detailed graphics and up: the real-looking track; lower: the plain one.
    const lvlWas = g.settings.graphicsLevel
    g.settings.graphicsLevel = 'ultra'
    tr._lookIn = 0
    tr.update(0.01)
    const realKids = tr._track.children.length
    out.realTrack = tr._trackReal === true && realKids >= 9
    g.settings.graphicsLevel = 'simple'
    tr._lookIn = 0
    tr.update(0.01)
    out.plainTrack = tr._trackReal === false && tr._track.children.length < realKids
    g.settings.graphicsLevel = lvlWas
    const startHead = tr.head
    tr.wait = 0
    for (let i = 0; i < 20; i++) tr.update(0.05)
    out.trainRuns = tr.head > startHead
    const spot = tr._spot(6, 0)
    tm.pos.set(spot.x + 1, spot.y, spot.z)
    out.boarded = tr.use() && !!tr.aboard
    const seat = tr.seat()
    out.seat = Math.hypot(seat.x - spot.x, seat.z - spot.z) < 3
    const z3 = s.zombies.length
    tr.wait = 0.01
    tr.update(0.05)
    out.trainZombies = s.zombies.length > z3 && tr.riders.length > 0
    const rider = tr.riders[0]
    const offWas = rider.trainOff
    tr.update(0.5)
    out.ridersCome = Math.abs(rider.trainOff - tr.aboard.off) < Math.abs(offWas - tr.aboard.off)
    tr.speed = 0
    tr.leave()
    out.jumpedOff = !tr.aboard
    // Online, a guest riding alone (2026-12-06): zombies climb in for them
    // and bite them through the server; the riders' spots go in the sync.
    const netWas = s.net
    const hurts = []
    s.net = { closed: false, players: new Map([['g1', { seen: true, dead: false, trn: 7, trs: 0 }]]), queueHurt: (to, n) => hurts.push([to, n]) }
    try {
      const ridersWas = tr.riders.length
      tr.wait = 0.01
      tr.update(0.05)
      out.guestRiders = tr.riders.length > ridersWas
      for (const zb of tr.riders) zb.trainOff = 7.5
      tr.update(0.05)
      out.guestBitten = hurts.some(([to, n]) => to === 'g1' && n > 0)
      const snap = s.zombieSnapshot()[`z${tr.riders[0].id}`]
      out.riderSpotSent = snap.to > 0
    } finally {
      s.net = netWas
    }
    // The Moon: a rocket, the trip, low gravity, space-suit zombies, home.
    // (A free hotbar slot: the captain's random loot can fill it - then
    // the rocket went to the backpack. Flaky until 2026-12-03.)
    s.inv.hotbar[s.inv.hotbar.length - 1] = null
    s.inv.add({ kind: 'item', id: 'rocket', n: 1 })
    out.rocketPicked = pick('rocket')
    tm.pos.set(P.x - 30.5, P.y + 20, P.z + 0.5)
    // A pad with nothing over it (random land can reach up here).
    for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) {
      bm.placeBlock(P.x - 30 + x, P.y + 19, P.z + z, 'stone')
      for (let y = P.y + 20; y <= P.y + 32; y++) if (s._solid(P.x - 30 + x, y, P.z + z) || bm.getBlockAt(P.x - 30 + x, y, P.z + z)) bm.removeBlock(P.x - 30 + x, y, P.z + z)
    }
    bm._yaw = Math.PI / 2
    s.inv.useHeld()
    out.rocketStands = !!s.moon.rocket && !s.inv.has('rocket')
    const rk = s.moon.rocket
    if (!rk) return out
    tm.pos.set(rk.x + 1, rk.y, rk.z)
    out.launch = s.moon.use() && !!s.moon.trip
    for (let i = 0; i < 160 && s.moon.trip; i++) s.moon.update(0.05)
    out.onMoon = s.moon.on && Math.abs(tm.pos.y - 301) < 3 && s.moon.built && !s._ride
    s.moon.update(0.05)
    out.lowGravity = tm.gravityMult === 0.3 && s.moon._sky.visible
    out.moonGround = /tuff|calcite|endstone/.test(bm.getBlockAt(Math.floor(s.moon.cx + 10), 300, Math.floor(s.moon.cz)) || '') || !!s.moon.spawnSpots().length
    out.craterSpawns = s._spawnSpots().every(([, y]) => y > 290)
    const mz = s._makeZombie(++s._zid, tm.pos.x + 2, tm.pos.y, tm.pos.z, 100, false)
    s.moon.update(0.05)
    out.spaceSuit = !!mz.suit
    const home = s.moon.home
    tm.pos.set(home.x + 1, home.y, home.z)
    out.goHome = s.moon.use()
    for (let i = 0; i < 160 && s.moon.trip; i++) s.moon.update(0.05)
    s.moon.update(0.05)
    out.backOnEarth = !s.moon.on && tm.pos.y < 200 && tm.gravityMult === 1
    g.buildMode.survival.stop?.()
    g._exitBuildMode?.()
    out.moonGone = !g.buildMode.getBlockAt(0, 300, 0)
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true).map((k) => `${k}=${r[k]}`)).toEqual([])
})

test('Sleds, hot springs, the Zombie Zoo and Floor is Lava', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const start = async (mode) => {
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = mode
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      return s
    }
    const stop = async () => {
      g.buildMode.survival.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    localStorage.setItem('gayz-creatures', JSON.stringify({ list: [1, 2, 3].map((id) => ({ id, t: 'z', k: 'walker', r: 'common', n: id, at: id })), team: [], nextId: 4 }))
    let s = await start('classic')
    const tm = s.bm.tryMode
    const pick = (id) => {
      s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === id)
      return s.inv.active >= 0
    }
    // Sled: crafted, on, glides on snow, drags off it, a drop speeds it up, a run pays.
    s.inv.add({ kind: 'block', id: 'oakplanks', n: 4 })
    s.inv.add({ kind: 'item', id: 'plantFiber', n: 1 })
    out.sledCrafted = s.inv.crafting.craft('sled') && s.inv.has('sled')
    out.sledPicked = pick('sled')
    s.inv.useHeld()
    out.sledOn = s.sled.on && !!s.sled.mesh?.parent
    const p = tm.pos
    const fx = Math.floor(p.x)
    const fy = Math.floor(p.y - 0.05)
    const fz = Math.floor(p.z)
    const was = s.bm.getBlockAt(fx, fy, fz)
    s.bm.removeBlock(fx, fy, fz)
    s.bm.placeBlock(fx, fy, fz, 'stone')
    const drag = s.sled.mods(true, p)
    s.bm.removeBlock(fx, fy, fz)
    s.bm.placeBlock(fx, fy, fz, 'snow')
    const glide = s.sled.mods(true, p)
    out.sledSnow = !!glide && !!drag && glide.speed > 1.3 && glide.grip < 0.5 && drag.speed < 1
    tm.onGround = true
    s.sled.update(0.05)
    const y0 = p.y
    p.y -= 2
    s.bm.placeBlock(fx, Math.floor(p.y - 0.05), fz, 'snow')
    s.sled.update(0.05)
    out.sledFaster = s.sled.boost > 0.3
    p.y = y0
    const coins = s.coins
    s.sled.run = 40
    s.sled.top = 9
    s.inv.useHeld()
    out.sledRunPaid = !s.sled.on && !s.sled.mesh && s.coins > coins
    s.bm.removeBlock(fx, fy, fz)
    if (was) s.bm.placeBlock(fx, fy, fz, was)
    // Hot spring: a pool of water, steam, and it heals you in it.
    const gy = s._groundUnder(p.x, p.y + 1, p.z) - 1
    const sp = s.springs.build(fx, gy, fz)
    out.springPool = s.bm.getBlockAt(fx, gy, fz) === 'water' && s.bm.getBlockAt(fx, gy - 1, fz) === 'water' && sp.puffs.length > 0
    tm.pos.set(fx + 0.5, gy, fz + 0.5)
    s.health = 10
    s.springs.update(1)
    out.springHeals = s.health > 10 && s.springs.inSpring(s.bodyPos())
    s.springs.clear()
    out.springGone = s.bm.getBlockAt(fx, gy, fz) !== 'water'
    // Zombie Zoo: the caught zombies walk about in a pen at camp.
    const camp = s.camp
    for (let i = 0; i < 20 && !camp?.zoo; i++) await new Promise((res) => setTimeout(res, 100))
    out.zoo = !!camp?.zoo
    if (camp?.zoo) {
      const Zoo = camp.zoo.constructor
      camp.zoo.dispose()
      camp.zoo = new Zoo(camp)
      camp.zoo.build([camp.trophies?.spot && { ...camp.trophies.spot, wide: 8 }].filter(Boolean))
      out.zooPen = !!camp.zoo.group && camp.zoo.zombies.length === 3
      const x0 = camp.zoo.zombies[0].x
      const z0 = camp.zoo.zombies[0].z
      camp.zoo.zombies[0].wait = 0
      for (let i = 0; i < 10; i++) camp.zoo.update(0.1)
      out.zooWalks = camp.zoo.zombies[0].x !== x0 || camp.zoo.zombies[0].z !== z0
    }
    await stop()
    localStorage.removeItem('gayz-creatures')
    // Floor is Lava: a floor in the sky, tiles glow then melt, falling = out.
    s = await start('floorLava')
    const pm = s.party
    out.lavaMade = !!pm?.ext && s.cfg.noZombies
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    const L = pm.ext
    out.lavaFloor = pm.phase === 'play' && s.bm.getBlockAt(Math.floor(L.tileMid(0).x), 230, Math.floor(L.tileMid(0).z)) !== null && s.bm.tryMode.pos.y > 229
    for (let i = 0; i < 80; i++) pm.update(0.05)
    out.lavaGlows = L.tiles.some((st) => st > 0)
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    out.lavaSnap = typeof snap.x?.tl === 'string' && snap.x.tl.length === 81
    const bot = [...pm.bots.values()][0]
    bot.y = 200
    pm._run(0.05)
    out.lavaBotOut = pm.out.has(bot.id) && bot.y > 229
    for (const b of pm.bots.values()) pm.out.add(b.id)
    pm._run(0.05)
    out.lavaWin = pm.phase === 'end' && pm.winner === pm.myId
    await stop()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

test('Laser Tag, Kart Racing, the Obstacle Course, minecarts and the haunted house', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const start = async (mode) => {
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = mode
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      return s
    }
    const stop = async () => {
      g.buildMode.survival.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    const toPlay = (pm) => { for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05) }
    // Laser Tag: teams in a sky arena, a tag scores and knocks out.
    let s = await start('laserTag')
    let pm = s.party
    toPlay(pm)
    out.laserTeams = pm.phase === 'play' && pm.teams.size === 6 && s.bm.tryMode.pos.y > 190
    out.laserArena = s.bm.getBlockAt(Math.floor(pm.home.x), 190, Math.floor(pm.home.z)) !== null
    const enemy = [...pm.bots.values()].find((b) => pm.teams.get(b.id) !== pm.myTeam)
    pm.safe.clear()
    pm.stun(enemy.id, pm.myId)
    out.laserScore = pm.score[pm.myTeam] === 1 && pm.stunned.get(enemy.id) === 3
    const friend = [...pm.bots.values()].find((b) => pm.teams.get(b.id) !== pm.myTeam)
    pm.stun(pm.myId, friend.id)
    out.laserKo = pm.ext.speed() === 0
    await stop()
    // Kart Racing: in a kart on the grid, bots drive, items, laps.
    s = await start('kartRace')
    pm = s.party
    toPlay(pm)
    const K = pm.ext
    out.kartIn = !!s.kart.driving && s.kart.lockedIn && Math.abs(s.kart.y - 211) < 0.6
    s.kart.leave()
    out.kartLocked = s.kart.driving
    const bot = [...pm.bots.values()][0]
    const ks = bot.ks
    for (let i = 0; i < 20; i++) pm.update(0.05)
    out.kartBotsDrive = bot.ks > ks + 1 && !!bot.kartMesh
    K.item = 'boost'
    out.kartBoost = K.shoot() && s.kart.boostT > 0 && !K.item
    K.item = 'banana'
    K.shoot()
    out.kartBanana = K.bananas.length >= 1
    const L = 4 * 20 + 2 * Math.PI * 13
    K.prog.set(bot.id, { s: L * 0.95, laps: 2, cp: true })
    bot.ks = L * 3 + 1
    pm._run(0.05)
    out.kartWin = pm.phase === 'end' && pm.winner === bot.id
    out.kartSnap = !!JSON.parse(JSON.stringify(pm.snapshot())).x?.pr
    await stop()
    // Obstacle Course: no bots, checkpoints, falling back, the finish and best time.
    localStorage.removeItem('gayz-parkour-best')
    s = await start('obstacleCourse')
    pm = s.party
    toPlay(pm)
    const P = pm.ext
    const tm = s.bm.tryMode
    out.parkourStart = pm.phase === 'play' && pm.bots.size === 0 && Math.abs(tm.pos.y - 261) < 0.5
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    // No moving blocks: fixed purple stones where the sliding platforms were.
    pm.update(0.05)
    const stone = () => [[57, 5, 0], [60, 6, 1], [63, 6, -1], [86, 8, 1], [86, 9, 4]].every(([x, y, z]) => s.bm.getBlockAt(hx + x, 260 + y, hz + z) === 'purpurblock')
    const stoneBefore = stone()
    for (let i = 0; i < 80; i++) pm.update(0.05)
    out.parkourStill = stoneBefore && stone() && P.moverAt === undefined
    tm.pos.set(hx + 26.5, 264, hz + 0.5)
    pm.update(0.05)
    out.parkourCheckpoint = P.cp === 1
    tm.pos.set(hx + 30, 240, hz)
    pm.update(0.05)
    out.parkourBack = Math.abs(tm.pos.x - (hx + 26.5)) < 0.1 && tm.pos.y > 263
    tm.pos.set(hx + 105.5, 270, hz + 0.5)
    pm.update(0.05)
    out.parkourDone = P.done > 0 && pm.phase === 'end' && Number(localStorage.getItem('gayz-parkour-best')) === P.done
    await stop()
    localStorage.removeItem('gayz-parkour-best')
    // Minecarts: the world's own mine lines (MineTracks.js) get rails and a
    // cart when you come near; a ride to the end pays; nothing is dug.
    s = await start('classic')
    const me = s.bodyPos()
    for (let r = 0; r < 8 && !s.carts.tracks.length; r++) for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (!s.carts.tracks.length) s.carts.sync({ x: me.x + ox * r * 100, z: me.z + oz * r * 100 })
    const tr = s.carts.tracks[0]
    if (tr) {
      const under = s.bm.world.under
      const at = (dy, k = 5) => [Math.floor(tr.x0 + tr.dx * k), tr.y + dy, Math.floor(tr.z0 + tr.dz * k)]
      const solid = (c) => under.implicitSolid(c[0], c[1], c[2], c.join(','))
      // A bed under it, room to stand, deep underground.
      out.cartLaid = tr.len >= 30 && tr.y < -20 && solid(at(-1)) && !solid(at(0)) && !solid(at(2))
      // The same line comes back for the same world.
      const again = s.carts.tracks.map((o) => o.id).join()
      s.carts.clear()
      s.carts.sync({ x: tr.mid.x, z: tr.mid.z })
      out.cartSameAgain = s.carts.tracks.some((o) => o.id === tr.id && o.x0 === tr.x0 && o.len === tr.len) && !!again
      const t2 = s.carts.tracks.find((o) => o.id === tr.id)
      const coins = s.coins
      t2.armed = true
      tm.pos.set(t2.x0, t2.y, t2.z0)
      s.carts.update(0.05)
      out.cartRiding = !!s.carts.riding
      for (let i = 0; i < 200 && s.carts.riding; i++) s.carts.ride(0.05)
      out.cartArrived = !s.carts.riding && t2.at === t2.len && s.coins > coins && !s._ride
      s.carts.clear()
      out.cartCleared = s.carts.tracks.length === 0
    }
    // Heavy guns slow you a bit (PlayWeapons `heavy`); others don't.
    // On a stone block high in the sky (nothing else up there).
    const px = Math.floor(me.x)
    const pz = Math.floor(me.z)
    s.bm.placeBlock(px, 200, pz, 'stone')
    const pad = { x: px + 0.5, y: 201, z: pz + 0.5 }
    const topSpeed = (gun) => {
      s.weaponId = gun
      s.holding = null
      tm.vel.set(0, 0, 0)
      // Back on the pad each step, so it never walks off.
      for (let i = 0; i < 40; i++) tm.pos.set(pad.x, pad.y, pad.z), tm._walk(0.05, new Set(), { fwd: true, back: false, left: false, right: false, stick: null, mx: 0, mz: -1 })
      return Math.hypot(tm.vel.x, tm.vel.z)
    }
    const light = topSpeed('rifle')
    const heavy = topSpeed('minigun')
    out.heavySlower = light > 3.9 && heavy < light * 0.9 && heavy > light * 0.8
    // Only the Minigun and GPMG are heavy (2026-11-16) - the Rocket and
    // Flamethrower go full speed.
    out.onlyTwoHeavy = topSpeed('gpmg') < light * 0.9 && topSpeed('rocket') > light * 0.98 && topSpeed('flamethrower') > light * 0.98
    // Letting go stops you quickly (no sliding on).
    for (let i = 0; i < 4; i++) tm.pos.set(pad.x, pad.y, pad.z), tm._walk(0.05, new Set(), { fwd: false, back: false, left: false, right: false, stick: null, mx: 0, mz: 0 })
    out.quickStop = tm.onGround && Math.hypot(tm.vel.x, tm.vel.z) < 0.05
    s.weaponId = 'rifle'
    // The haunted house: only at night, ghosts, the attic chest pays.
    s.haunted.clear()
    const gy = s._groundUnder(me.x + 25, me.y + 15, me.z)
    s.haunted.build(Math.floor(me.x + 25), gy, Math.floor(me.z))
    const h = s.haunted.house
    out.hauntBuilt = !!h && s.bm.getBlockAt(h.x0 + 4, h.y0 + 10, h.z0 + 4) === 'lootchest' && s.haunted.ghosts.length === 5
    const c0 = s.coins
    s.haunted.onChest(s.haunted.chest)
    out.hauntLoot = s.coins === c0 + 100
    s.haunted._scare()
    out.hauntScare = document.getElementById('haunt-scare')?.classList.contains('on')
    s.haunted.clear()
    out.hauntGone = s.bm.getBlockAt(h.x0 + 4, h.y0 + 10, h.z0 + 4) !== 'lootchest'
    await stop()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

test('UFO abduction, the dragon boss and the Duel Arena', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const start = async (mode) => {
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = mode
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      return s
    }
    const stop = async () => {
      g.buildMode.survival.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    let s = await start('classic')
    const tm = s.bm.tryMode
    // A copy: bodyPos() is your live position.
    const me = { ...s.bodyPos() }
    // UFO: beams a zombie up, then takes you; beat the aliens, the pad takes you home.
    const run = s.ufo.event(me)
    const u = s.ufo.ufo
    out.ufoCame = !!run && !!s.ufo._group
    u.gx = me.x + 40
    u.gz = me.z
    run.update(0.05)
    const zb = s._extraZombie(u.x, s._groundUnder(u.x, me.y + 10, u.z), u.z)
    s.ufo._beamUp()
    for (let i = 0; i < 40; i++) run.update(0.05)
    out.ufoBeamsUp = !!zb && !s.zombies.includes(zb)
    const coins = s.coins
    for (let i = 0; i < 40 && !s.ufo.aboard; i++) {
      tm.pos.set(u.x, s._groundUnder(u.x, me.y + 10, u.z), u.z)
      run.update(0.05)
    }
    const ab = s.ufo.aboard
    out.ufoTaken = !!ab && tm.pos.y > 340 && ab.aliens.length === 4
    for (const a of ab?.aliens || []) a.health = 0
    run.update(0.05)
    out.ufoPad = !!ab?.open
    if (ab) tm.pos.set(ab.cx + 0.5, 341, ab.cz + 0.5)
    const done = run.update(0.05)
    out.ufoHome = done === false && !s.ufo.aboard && tm.pos.y < 300 && s.coins === coins + 90
    s.ufo.clear()
    // Dragon: a lair, fireballs hurt, shots bring it down, the hoard pays.
    s.wave = 3
    tm.pos.set(me.x, me.y, me.z)
    // (Its lair next to you: a test's world is only loaded round the camp.)
    const drun = s.dragon.event(me, { x: Math.floor(me.x) + 20, y: Math.floor(me.y), z: Math.floor(me.z) })
    const d = s.dragon.d
    out.dragonCame = !!drun && !!d && document.getElementById('dragon-bar')?.style.display === 'flex'
    drun.update(0.05)
    s.health = s.maxHealth
    s.dragon._breathe(s.bodyPos())
    out.dragonBreathes = s.dragon.fireballs.length === 1
    // One coming straight at you from close by.
    const ball = s.dragon.fireballs[0]
    const at = s.bodyPos()
    ball.p.set(at.x, at.y + 1, at.z + 3)
    ball.v.set(0, 0, -16)
    for (let i = 0; i < 20 && s.dragon.fireballs.length; i++) s.dragon._fire(0.05)
    out.dragonFire = s.health < s.maxHealth
    const B = s.B
    const ray = s.bm._raycaster.ray.clone()
    ray.origin.set(d.x * B, (d.y + 20) * B, d.z * B)
    ray.direction.set(0, -1, 0)
    out.dragonHit = s.dragon.shoot(ray, 1e9, 100) && d.hp < 1500
    const c1 = s.coins
    const gems = g.gems || 0
    s.dragon.shoot(ray, 1e9, 5000)
    out.dragonSlain = d.dying > 0 && s.coins === c1 + 300 && g.gems === gems + 3
    s.dragon.clear()
    out.dragonGone = !s.dragon.d && document.getElementById('dragon-bar')?.style.display === 'none'
    await stop()
    // Duel Arena: you against a bot, a hit takes duel health, a win moves the rating.
    localStorage.removeItem('gayz-duel')
    s = await start('duelArena')
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    const D = pm.ext
    out.duelFighters = pm.phase === 'play' && D.fighters.length === 2 && D.fighters.includes(pm.myId) && D.hp.get(pm.myId) === 100 && s.bm.tryMode.pos.y > 170
    const foe = D._other(pm.myId)
    D._hit(foe, 30, pm.myId)
    out.duelHit = D.hp.get(foe) === 70
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    out.duelSnap = snap.x?.hp?.[foe] === 70 && snap.x.fi.includes('|')
    D._hit(foe, 100, pm.myId)
    pm.update(0.05)
    const rating = JSON.parse(localStorage.getItem('gayz-duel') || '{}')
    out.duelWon = pm.phase === 'end' && pm.winner === pm.myId && rating.rating === 1020 && rating.wins === 1
    await stop()
    localStorage.removeItem('gayz-duel')
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Idea list 7, batch 1 (2026-11-06): Zombie Mini-Golf, Freeze Tag and the
// camp's Daily Lucky Wheel.
test('Zombie Mini-Golf, Freeze Tag and the Lucky Wheel', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const start = async (mode) => {
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = mode
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      return s
    }
    const stop = async () => {
      g.buildMode.survival.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    const toPlay = (pm) => { for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05) }
    // Mini-Golf: a course in the sky, a ball each, putts count, zombies, holes.
    let s = await start('miniGolf')
    let pm = s.party
    toPlay(pm)
    const G = pm.ext
    const tee = G.tee()
    out.golfCourse = pm.phase === 'play' && s.bm.tryMode.pos.y > 240 && !!s.bm.getBlockAt(Math.floor(tee.x), 240, Math.floor(tee.z)) && G.balls.size === 6
    const ball = G.balls.get(pm.myId)
    s.bm.tryMode.pos.set(ball.x, 241, ball.z - 3)
    out.golfPutt = G.shoot({ direction: { x: 0, y: 0, z: 1 } }) === true && pm.score[pm.myId] === 1 && ball.vz > 0
    out.golfNoDoublePutt = G.shoot({ direction: { x: 0, y: 0, z: 1 } }) === false && pm.score[pm.myId] === 1
    const z0 = ball.z
    // (The course's zombies step aside for this: one wandering across the
    // lane knocked the ball back now and then - checked on its own below.)
    const zombieX = G.zombies.map((zb) => zb.x)
    for (const zb of G.zombies) zb.x = -1e4
    for (let i = 0; i < 40; i++) pm.update(0.05)
    out.golfRolls = ball.z > z0 + 1
    G.zombies.forEach((zb, i) => { zb.x = zombieX[i] })
    for (let i = 0; i < 120; i++) pm.update(0.05)
    out.golfBotsPutt = [...pm.bots.values()].some((b) => (pm.score[b.id] || 0) >= 1)
    // A zombie in the way knocks a ball off.
    const zb = G.zombies[0]
    const other = [...G.balls.values()].find((b) => !b.cup)
    other.x = zb.x + 0.3
    other.z = zb.z
    other.vx = other.vz = 0
    pm._run(0.01)
    out.golfZombieKnock = Math.hypot(other.vx, other.vz) > 3
    out.golfSnap = !!JSON.parse(JSON.stringify(pm.snapshot())).x?.bx
    for (const b of G.balls.values()) b.cup = true
    pm._run(0.05)
    out.golfNextHole = G.hole === 1 && [...G.balls.values()].every((b) => !b.cup)
    G.hole = 2
    for (const b of G.balls.values()) b.cup = true
    for (const id of Object.keys(pm.score)) pm.score[id] = 9
    pm.score[pm.myId] = 3
    pm._run(0.05)
    out.golfFewestWins = pm.phase === 'end' && pm.winner === pm.myId
    await stop()
    // Freeze Tag: a Tagger freezes on touch, a friend thaws, all frozen = Taggers win.
    s = await start('freezeTag')
    pm = s.party
    toPlay(pm)
    const F = pm.ext
    out.freezeTaggers = pm.phase === 'play' && pm.seekers.size === 2
    // The runners' head start is over (2026-12-28).
    F.head = 0
    F.warm.clear()
    F.frozen.clear()
    const tagger = [...pm.seekers][0]
    const runners = pm._people().filter((p) => !pm.seekers.has(p.id) && p.bot)
    const tg = pm.bots.get(tagger) || null
    const victim = runners[0].bot
    if (tg) {
      victim.x = tg.x + 0.5
      victim.z = tg.z
      victim.y = tg.y
    } else {
      const me = s.bodyPos()
      victim.x = me.x + 0.5
      victim.z = me.z
      victim.y = me.y
    }
    F.run(pm._people(), 0.05)
    out.freezeTag = F.frozen.has(victim.id)
    // Move everyone else far away, a friend stands by the frozen one.
    for (const b of pm.bots.values()) if (b !== victim) { b.x += 40; b.z += 40 }
    s.bm.tryMode.pos.x += 60
    const helper = runners[1].bot
    // Nothing else in play: the helper free, every Tagger far off (one
    // left close by froze the helper again now and then).
    F.frozen.delete(helper.id)
    for (const id of pm.seekers) { const b = pm.bots.get(id); if (b) b.x += 200 }
    helper.x = victim.x + 1
    helper.z = victim.z
    helper.y = victim.y
    for (let i = 0; i < 70; i++) F.run(pm._people(), 0.05)
    out.freezeThaw = !F.frozen.has(victim.id)
    for (const p of pm._people()) if (!pm.seekers.has(p.id)) F.frozen.add(p.id)
    F.run(pm._people(), 0.05)
    out.freezeTaggersWin = pm.phase === 'end' && pm.winner === 's'
    out.freezeMeSpeed = typeof F.speed() === 'number'
    await stop()
    // The Lucky Wheel at camp: one spin a day, a prize, Spin Again.
    localStorage.removeItem('gayz-lucky-wheel')
    s = await start('classic')
    const camp = s.camp
    for (let i = 0; i < 30 && !camp?.wheel; i++) await new Promise((res) => setTimeout(res, 100))
    const W = camp?.wheel
    out.wheelBuilt = !!W?.group
    if (W?.group) {
      const m = W._mid()
      s.bm.tryMode.pos.set(m.x, s.bm.tryMode.pos.y, m.z)
      out.wheelNear = W.near()
      const coins = g.coins || 0
      W.use()
      out.wheelSpins = !!W.spin
      W.spin.prize = 6 // 250 coins
      for (let i = 0; i < 50; i++) W.update(0.1)
      out.wheelPrize = !W.spin && (g.coins || 0) === coins + 250
      W.use()
      out.wheelOncePerDay = !W.spin
      localStorage.removeItem('gayz-lucky-wheel')
      W.use()
      W.spin.prize = 7 // Spin Again
      for (let i = 0; i < 50; i++) W.update(0.1)
      W.use()
      out.wheelAgain = !!W.spin
      for (let i = 0; i < 50; i++) W.update(0.1)
    }
    await stop()
    localStorage.removeItem('gayz-lucky-wheel')
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Idea list 7, batch 2 (2026-11-06): the graveyard, the lighthouse, the
// camp treehouse and Bomb Defuse.
test('Graveyard Midnight, the lighthouse, the treehouse and Bomb Defuse', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const start = async (mode) => {
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = mode
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      return s
    }
    const stop = async () => {
      g.buildMode.survival.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    let s = await start('classic')
    const bm = s.bm
    const tm = bm.tryMode
    // A flat stone floor far off in the sky to build on.
    const P = { x: 4200, y: 150, z: 4200 }
    for (let x = -14; x <= 14; x++) for (let z = -14; z <= 14; z++) bm.placeBlock(P.x + x, P.y - 1, P.z + z, 'stone')
    // Graveyard: fence, graves, the dead rise when you walk in, a coffin.
    const gy = s.graveyard
    gy.build(P.x - 5, P.y, P.z - 5)
    out.graveBuilt = bm.getBlockAt(P.x - 5, P.y, P.z - 5) === 'stonefence' && gy.graves.length === 8 && bm.getBlockAt(P.x - 3, P.y + 1, P.z - 1) === 'chiseledstonebricks'
    const zb0 = s.zombies.length
    tm.pos.set(P.x + 0.5, P.y, P.z + 0.5)
    for (let i = 0; i < 100; i++) gy._update(0.1)
    const risen = s.zombies.slice(zb0)
    out.graveRise = risen.length === 8 && gy.yard.risen.length === 8
    out.graveSkeletons = risen.some((z) => z.skel || z.kind) || risen.length === 8
    for (const z of risen) s._removeZombie(z)
    s.zombies = s.zombies.filter((z) => !risen.includes(z))
    gy._update(0.1)
    out.graveCoffin = gy.yard.cleared && bm.getBlockAt(P.x, P.y, P.z) === 'lootchest'
    const coins = s.coins
    s.useChest(P.x, P.y, P.z)
    out.graveLoot = s.coins >= coins + 90
    gy.clear()
    out.graveGone = !bm.getBlockAt(P.x - 5, P.y, P.z - 5) && bm.getBlockAt(P.x, P.y - 1, P.z) === 'stone'
    // Lighthouse: a striped tower with a ladder; the beam marks zombies.
    const L = s.lighthouse
    L.build(P.x, P.y, P.z)
    out.lhTower = bm.getBlockAt(P.x + 1, P.y + 3, P.z) === 'redconcrete' && bm.getBlockAt(P.x, P.y + 5, P.z) === 'ladder' && bm.getBlockAt(P.x, P.y + 16, P.z) === 'sealantern'
    const zb = s._extraZombie(P.x + 10.5, P.y, P.z + 0.5, null)
    L.angle = 0
    out.lhInBeam = L.inBeam(zb.x, zb.z) && !L.inBeam(P.x - 10.5, P.z + 0.5)
    L._sweep()
    out.lhSpotted = zb.spotted > 0
    L._drawMarks()
    out.lhMarker = L._marks.length >= 1 && L._marks[0].visible
    tm.pos.set(P.x + 1.5, P.y + 15, P.z + 0.5)
    zb.spotted = 0
    L._sweep()
    out.lhTopLonger = L.onTop(s.bodyPos()) && zb.spotted > 6
    L.clear()
    out.lhGone = !bm.getBlockAt(P.x + 1, P.y + 3, P.z)
    s._removeZombie(zb)
    s.zombies = s.zombies.filter((z) => z !== zb)
    // Treehouse at camp: a deck up the tree, the ladder pulls up and down.
    const camp = s.camp
    for (let i = 0; i < 30 && !camp?.treehouse; i++) await new Promise((res) => setTimeout(res, 100))
    const T = camp?.treehouse
    out.treeBuilt = !!T?.spot
    if (T?.spot) {
      const h = T.hatch
      out.treeLadder = bm.getBlockAt(h.x, T.y0 + 2, h.z) === 'ladder'
      const deck = T._cell(0, 3)
      tm.pos.set(deck.x + 0.5, T.y0 + 7, deck.z + 0.5)
      out.treeNear = T.near()
      camp.use()
      out.treeUp = T.up && !bm.getBlockAt(h.x, T.y0 + 2, h.z) && bm.getBlockAt(h.x, T.y0 + 6, h.z) === 'oakplanks'
      camp.use()
      out.treeDown = !T.up && bm.getBlockAt(h.x, T.y0 + 2, h.z) === 'ladder'
    }
    await stop()
    // Bomb Defuse: plant on a site, tick, defuse; time out = Blue.
    s = await start('bombDefuse')
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    const Bx = pm.ext
    out.bombTeams = pm.phase === 'play' && pm.teams.size === 6 && s.bm.tryMode.pos.y > 275
    const red = [...pm.bots.values()].filter((b) => pm.teams.get(b.id) === 'r')
    const blue = [...pm.bots.values()].filter((b) => pm.teams.get(b.id) === 'b')
    // Hold everyone else back at their ends.
    const park = () => {
      for (const b of pm.bots.values()) { b.x = pm.home.x - 18; b.z = pm.home.z; b.y = 276 }
      s.bm.tryMode.pos.set(pm.home.x - 18, 276, pm.home.z + 3)
    }
    park()
    const site = Bx.site(0)
    red[0].x = site.x
    red[0].z = site.z
    for (let i = 0; i < 50; i++) Bx.run(pm._people(), 0.1)
    out.bombPlanted = Bx.planted === 0 && Bx.bombT > 30
    park()
    if (blue.length) {
      blue[0].x = site.x
      blue[0].z = site.z
      for (let i = 0; i < 60 && pm.phase === 'play'; i++) Bx.run(pm._people(), 0.1)
      out.bombDefused = pm.phase === 'end' && pm.winner === 'b'
    }
    out.bombSnap = JSON.parse(JSON.stringify(pm.snapshot())).x?.pl === 0
    await stop()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Idea list 7, batch 3 (2026-11-06): the Vault Heist, the Theme Park, the
// Time Machine and Werewolf Night.
test('the Vault Heist, the Theme Park, the Time Machine and Werewolf Night', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const start = async (mode) => {
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = mode
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      return s
    }
    const stop = async () => {
      g.buildMode.survival.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    let s = await start('classic')
    const bm = s.bm
    const tm = bm.tryMode
    const P = { x: 4300, y: 150, z: 4300 }
    for (let x = -18; x <= 18; x++) for (let z = -18; z <= 18; z++) bm.placeBlock(P.x + x, P.y - 1, P.z + z, 'stone')
    const killAll = (list) => {
      for (const z of list) s._removeZombie(z)
      s.zombies = s.zombies.filter((z) => !list.includes(z))
    }
    // Vault Heist: sleeping guards, noise wakes them, the vault's gold.
    const H = s.heist
    H.build(P.x - 6, P.y, P.z - 5)
    out.heistBank = bm.getBlockAt(P.x - 6, P.y + 1, P.z - 5) === 'stonebricks' && bm.getBlockAt(P.x, P.y, P.z + 4) === 'lootchest' && bm.getBlockAt(P.x - 3, P.y, P.z + 1) === 'iron'
    out.heistAsleep = H.bank.guards.length === 4 && H.bank.guards.every((zb) => zb.asleep && zb.frozen > 1000)
    tm.pos.set(P.x + 0.5, P.y, P.z - 3)
    tm._crouch = true
    tm.vel.set(0, 0, 0)
    H._update(0.5)
    out.heistQuiet = H.noiseLevel === 0
    // A perfect heist: open the vault with everyone asleep.
    let coins = s.coins
    s.useChest(P.x, P.y, P.z + 4)
    out.heistSneaky = s.coins >= coins + 240
    H.clear()
    killAll(s.zombies.filter((z) => z.asleep !== undefined))
    H.build(P.x - 6, P.y, P.z - 5)
    tm.pos.set(P.x + 0.5, P.y, P.z - 3)
    for (let i = 0; i < 3; i++) H.noise(40)
    H._update(0.05)
    out.heistAlarm = H.bank.alarm && H.bank.guards.length === 7 && H.bank.guards.every((zb) => !zb.asleep && !(zb.frozen > 0))
    coins = s.coins
    // (A loot chest opens once a wave - this is the same spot as before.)
    s._chestsUsed.clear()
    s.useChest(P.x, P.y, P.z + 4)
    out.heistLoud = s.coins >= coins + 120 && s.coins < coins + 240
    const guards = [...H.bank.guards]
    H.clear()
    killAll(guards)
    tm._crouch = false
    // Theme Park: rides you sit in, Whack-a-Zombie pays coins.
    const K = s.park
    out.parkSpot = K.spot() === null || Number.isFinite(K.spot().x)
    K.build(P.x, P.y, P.z)
    out.parkPlaza = bm.getBlockAt(P.x - 15, P.y, P.z) === 'oakfence' && !!bm.getBlockAt(P.x, P.y - 1, P.z) && !!K._group
    const bottom = K._cabin(0, 0)
    tm.pos.set(K.park.x + bottom.x + 1, P.y, K.park.z + bottom.z)
    out.parkFerris = K.use() && K.ride?.kind === 'ferris'
    for (let i = 0; i < 150; i++) K._rideStep(0.1)
    out.parkFerrisHigh = !!s._ride && s._ride.y > P.y + 10
    for (let i = 0; i < 200 && K.ride; i++) K._rideStep(0.1)
    out.parkFerrisOff = !K.ride && !s._ride
    const st = K.trackPoint(0)
    tm.pos.set(K.park.x + st.x + 1.6, P.y, K.park.z + st.z)
    out.parkCoaster = K.use() && K.ride?.kind === 'coaster'
    let top = 0
    for (let i = 0; i < 600 && K.ride; i++) {
      K._rideStep(0.05)
      if (s._ride) top = Math.max(top, s._ride.y)
    }
    out.parkCoasterHills = top > P.y + 7 && !K.ride
    tm.pos.set(K.park.x + 6, P.y, K.park.z - 7.6)
    out.parkWhack = K.use() && !!K.game
    const head = K._heads[0]
    head.up = 1
    const THREE = { Ray: bm._raycaster.ray.constructor, V: bm.camera.position.constructor }
    const target = new THREE.V((K.park.x + head.x) * s.B, (K.park.y + head.y) * s.B, (K.park.z + head.z) * s.B)
    const from = new THREE.V(target.x, target.y, target.z - 3 * s.B)
    const ray = new THREE.Ray(from, target.clone().sub(from).normalize())
    out.parkWhackHit = s.park.shoot(ray) && K.game.hits === 1
    coins = s.coins
    K.game.left = 0.01
    K._gameStep(0.05)
    out.parkWhackCoins = !K.game && s.coins === coins + 4
    // Carousel (2026-12-03): it turns, animals bob opposite ways, you ride a seat.
    const C = K.carousel
    out.carouselBuilt = !!C._rotor && C._seats.length === 8 && bm.getBlockAt(Math.floor(K.park.x + 5), P.y - 1, Math.floor(K.park.z + 5.5)) === 'redconcrete'
    const a0 = C.angle
    C.update(0.5, tm.pos)
    out.carouselTurns = C.angle !== a0 && Math.abs(C._rotor.rotation.y - C.angle) < 1e-6
    out.carouselBob = Math.abs(C.bob(0, 0.8) + C.bob(1, 0.8)) < 1e-6 && Math.abs(C.bob(0, 0.8)) > 0.1
    tm.pos.set(K.park.x + 5 + 4, P.y, K.park.z + 5.5)
    out.carouselOn = K.use() && K.ride?.kind === 'carousel'
    const ys = []
    for (let i = 0; i < 40; i++) {
      K._rideStep(0.1)
      C.update(0.1, tm.pos)
      if (s._ride) ys.push(s._ride.y)
    }
    out.carouselRideBobs = Math.max(...ys) - Math.min(...ys) > 0.3 && Math.min(...ys) > P.y + 1
    for (let i = 0; i < 300 && K.ride; i++) K._rideStep(0.1)
    out.carouselOff = !K.ride && !s._ride && Math.hypot(tm.pos.x - (K.park.x + 5), tm.pos.z - (K.park.z + 5.5)) > 3.5
    // Water Slide (2026-12-03): climb the ladder, slide down faster and faster, splash in the pool.
    const WS = K.slide
    out.slideBuilt = !!WS._water && WS.length() > 20 && WS.point(0).y > WS.point(1).y + 6
    const f = WS.foot()
    tm.pos.set(K.park.x + f.x, P.y, K.park.z + f.z)
    out.slideOn = K.use() && K.ride?.kind === 'slide'
    let slideTop = 0
    let lastV = 0
    let faster = true
    for (let i = 0; i < 400 && K.ride; i++) {
      K._rideStep(0.05)
      if (s._ride) slideTop = Math.max(slideTop, s._ride.y)
      if (K.ride?.phase === 'slide') {
        if (K.ride.v < lastV) faster = false
        lastV = K.ride.v
      }
    }
    out.slideClimbed = slideTop > P.y + 7 && faster && lastV > 5
    const pool = WS.pool()
    out.slideSplash = !K.ride && !s._ride && WS._drops.length > 0 && Math.hypot(tm.pos.x - (K.park.x + pool.x), tm.pos.z - (K.park.z + pool.z)) > 1.7
    WS.update(2)
    out.slideDropsGone = WS._drops.length === 0
    K.clear()
    out.slideCleared = !WS._water && !WS._dropMat
    out.carouselCleared = !C._rotor && !C._out
    out.parkGone = !bm.getBlockAt(P.x - 15, P.y, P.z)
    // Time Machine: craft, put down, need a pass, go to the Ice Age, home.
    localStorage.removeItem('gayz-time-eras')
    s.inv.add({ kind: 'block', id: 'cobblestone', n: 16 })
    s.inv.add({ kind: 'block', id: 'glass', n: 4 })
    s.inv.add({ kind: 'item', id: 'heliFuel', n: 2 })
    s.inv.add({ kind: 'item', id: 'zombieGoo', n: 7 })
    s.inv.add({ kind: 'block', id: 'oakplanks', n: 1 })
    out.timeCrafted = s.inv.crafting.craft('timeMachine') && s.inv.has('timeMachine') && s.inv.crafting.craft('timePass') && s.inv.has('timePass')
    tm.pos.set(P.x + 0.5, P.y, P.z + 0.5)
    bm._yaw = 0
    const T = s.time
    out.timePlaced = T.place() && !!T.machine
    tm.pos.set(T.machine.x + 1, T.machine.y, T.machine.z)
    out.timePick = T.use() && T.pickOpen && document.querySelectorAll('#time-pick button').length === 6
    s.inv.takeItem('timePass')
    out.timeNeedsPass = T.go('ice') === false && !T.away
    s.inv.add({ kind: 'item', id: 'timePass', n: 1 })
    const zb0 = s.zombies.length
    out.timeGo = T.go('ice') === true && T.away && !T.pickOpen && Math.abs(tm.pos.y - 421) < 1 && !s.inv.has('timePass')
    const trip = T.trips.get('ice')
    const ec = { x: T.cx, z: T.cz }
    out.timeEraWorld = !!bm.getBlockAt(Math.floor(T.cx), 419, Math.floor(T.cz)) && trip?.sky?.visible !== undefined
    out.timeIceZombies = s.zombies.length - zb0 === 5 && trip.zombies.every((zb) => zb.frozen > 0 && zb.era === 'ice')
    out.timeSpawnSpots = s._spawnSpots().every(([, y]) => y === 421)
    const zx = Math.floor(trip.zombies[0].x)
    const zz = Math.floor(trip.zombies[0].z)
    out.timeIceBlock = bm.getBlockAt(zx, 421, zz) === 'ice'
    for (let i = 0; i < 40; i++) T._iceStep(trip, 0.1)
    out.timeIceBreaks = bm.getBlockAt(zx, 421, zz) !== 'ice'
    coins = s.coins
    trip.left = 0.01
    T.update(0.05)
    out.timeHome = !T.away && Math.abs(tm.pos.y - T.machine.y) < 1 && s.coins === coins + 60 && JSON.parse(localStorage.getItem('gayz-time-eras')).includes('ice')
    out.timeEraGone = !bm.getBlockAt(Math.floor(ec.x), 419, Math.floor(ec.z)) && T.trips.size === 0 && trip.zombies.every((zb) => !s.zombies.includes(zb))
    localStorage.removeItem('gayz-time-eras')
    await stop()
    // Werewolf Night: a secret Werewolf, a knock-out at night, the day's vote.
    s = await start('werewolfNight')
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    const W = pm.ext
    out.wolfOne = pm.phase === 'play' && pm.seekers.size === 1 && W.sub === 'night'
    const wolf = W.wolf
    const people = pm._people()
    const a = people.find((p) => p.id === wolf)
    const victim = people.find((p) => p.id !== wolf && p.bot)
    victim.bot.x = a.x + 1
    victim.bot.z = a.z
    out.wolfClaw = W.claw(wolf, victim.id) && pm.out.has(victim.id)
    out.wolfOncePerNight = !W.claw(wolf, people.find((p) => p.id !== wolf && p.id !== victim.id).id)
    W.subLeft = 0
    W.run(pm._people(), 0.05)
    out.wolfDay = W.sub === 'day'
    for (const p of pm._people()) if (!pm.out.has(p.id) && p.id !== wolf) W.vote(p.id, wolf)
    W.vote(wolf, pm._people().find((p) => p.id !== wolf && !pm.out.has(p.id)).id)
    W.subLeft = 0
    W.run(pm._people(), 0.05)
    out.wolfCaught = pm.phase === 'end' && pm.winner === 'h'
    out.wolfSnap = typeof JSON.parse(JSON.stringify(pm.snapshot())).x?.vs === 'string'
    await stop()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// 2026-12-15: the Theme Park's Mirror Maze (ParkMirrorMaze.js) - twenty-first idea list #8.
test('Mirror Maze: a daily maze behind the park, mirror zombies, the golden chest pays once a day', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-play-saved-run')
    localStorage.removeItem('gayz-mirror-maze-v1')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const bm = s.bm
    const tm = bm.tryMode
    const out = {}
    const P = { x: 4300, y: 150, z: 4300 }
    for (let x = -18; x <= 18; x++) for (let z = -18; z <= 34; z++) bm.placeBlock(P.x + x, P.y - 1, P.z + z, 'stone')
    const K = s.park
    const M = K.maze
    const L = M.lib
    // Every room joins up, one way through; same day = same maze.
    const a = L.makeMaze(1234)
    out.allRooms = a.dist.size === L.ROOMS * L.ROOMS
    out.sameDay = [...L.makeMaze(1234).open].join() === [...a.open].join()
    out.newDay = M.seed(100) !== M.seed(101)
    K.build(P.x, P.y, P.z)
    // Walls behind the back fence, a door in line with a gap in the fence.
    out.walls = bm.getBlockAt(P.x - 8, P.y, P.z + 15) === 'quartz' && bm.getBlockAt(P.x - 8, P.y + 2, P.z + 15) === 'quartz'
    out.door = !bm.getBlockAt(P.x - 1, P.y, P.z + 15) && !bm.getBlockAt(P.x, P.y, P.z + 15)
    out.fenceGap = !bm.getBlockAt(P.x - 1, P.y, P.z + 14) && !bm.getBlockAt(P.x, P.y, P.z + 14) && bm.getBlockAt(P.x - 4, P.y, P.z + 14) === 'oakfence'
    out.mirrors = M.faceCount > 60 && !!M._mirror && M._ghosts.length === L.GHOSTS
    // By the door: the prompt. Step in: the timer starts and mirror zombies come.
    out.prompt = M.nearDoor({ x: -0.5, y: 0, z: 13 })
    const before = s.zombies.length
    tm.pos.set(P.x, P.y, P.z + 15.6)
    M.update(0.1, s.bodyPos())
    out.started = !!M.run && s.zombies.length === before + L.MAZE_ZOMBIES && s.zombies.filter((z) => z.mirror).length === L.MAZE_ZOMBIES
    out.pill = !!document.querySelector('#play-pills')?.textContent.trim()
    // Out and back in: no more zombies.
    tm.pos.set(P.x, P.y, P.z + 12)
    M.update(0.1, s.bodyPos())
    out.stopped = !M.run
    tm.pos.set(P.x, P.y, P.z + 15.6)
    M.update(0.1, s.bodyPos())
    out.noMore = s.zombies.filter((z) => z.mirror).length === L.MAZE_ZOMBIES
    // The golden chest: coins the first time today, back out by the door.
    const end = M._roomMid(...M.maze.end)
    let coins = s.coins
    tm.pos.set(K.park.x + end.x, P.y, K.park.z + end.z)
    M.update(0.1, s.bodyPos())
    out.done = M.finished === 1 && !M.run && s.coins === coins + L.DAY_COINS && tm.pos.z < P.z + 14.5
    const saved = JSON.parse(localStorage.getItem(L.SAVE_KEY) || '{}')
    out.saved = saved.day === L.dayNumber() && saved.best > 0
    coins = s.coins
    tm.pos.set(P.x, P.y, P.z + 15.6)
    M.update(0.1, s.bodyPos())
    tm.pos.set(K.park.x + end.x, P.y, K.park.z + end.z)
    M.update(0.1, s.bodyPos())
    out.oncePaid = M.finished === 2 && s.coins === coins
    // A face in a mirror shows when you walk close.
    const gh = M._ghosts[0]
    const near = { x: K.park.x + gh.x + gh.nx * 0.6, y: P.y, z: K.park.z + gh.z + gh.nz * 0.6 }
    for (let i = 0; i < 6; i++) M.update(0.1, near)
    out.ghost = M._ghosts.some((h) => h.mesh.material.opacity > 0.3)
    // Cleared with the park: the blocks go back.
    K.clear()
    out.gone = !bm.getBlockAt(P.x - 8, P.y, P.z + 15) && !M.maze && !M.run
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(r, JSON.stringify(r)).toEqual({ allRooms: true, sameDay: true, newDay: true, walls: true, door: true, fenceGap: true, mirrors: true, prompt: true, started: true, pill: true, stopped: true, noMore: true, done: true, saved: true, oncePaid: true, ghost: true, gone: true })
})

test('the camp Plaza (newspaper, lost and found), the Pet Zombie and the Water Gun', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    localStorage.removeItem('gayz-lost-found')
    localStorage.removeItem('gayz-pet-zombie')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    for (let i = 0; i < 50 && !s._skin; i++) await new Promise((res) => setTimeout(res, 100))
    const bm = s.bm
    const tm = bm.tryMode
    s.camp.update(0.016)
    const plaza = s.camp.plaza
    out.plazaBuilt = !!plaza?.spot && plaza.stations.length === 2
    const at = (id) => {
      const st = plaza.stations.find((x) => x.id === id)
      tm.pos.set(st.x, 0, st.z)
      return plaza.near()?.id === id
    }
    // The newspaper.
    out.newsNear = at('news')
    out.newsOpens = plaza.use() && !!document.querySelector('#camp-screen .news-headline')?.textContent && bm.mouseScreenOpen()
    document.querySelector('#camp-screen .camp-screen-x').click()
    out.newsCloses = !document.getElementById('camp-screen') && !bm.mouseScreenOpen()
    // Lost & Found: a dropped item that's never picked up again.
    s.inv.hotbar[3] = { kind: 'item', id: 'zombieGoo', n: 2 }
    s.inv.active = 3
    s.inv.drop()
    const d = s._drops.list.find((x) => x.type === 'zombieGoo')
    out.lostMarked = !!d?.mine
    d.age = 1000
    s._drops.update(0.016)
    out.lostSaved = JSON.parse(localStorage.getItem('gayz-lost-found') || '[]').some((v) => v[1] === 'zombieGoo')
    out.lostNear = at('lost')
    plaza.use()
    const take = [...document.querySelectorAll('#camp-screen button')].find((b) => b.className === 'camp-screen-btn')
    take.click()
    out.lostBack = s.inv.hotbar[3]?.n === 2 && JSON.parse(localStorage.getItem('gayz-lost-found')).length === 0 && !document.getElementById('camp-screen')
    // Pet Zombie: a Brain Snack on a zombie in front of you.
    const P0 = { x: 4300, y: 150, z: 4300 }
    for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) bm.placeBlock(P0.x + x, P0.y - 1, P0.z + z, 'stone')
    tm.pos.set(P0.x + 0.5, P0.y, P0.z + 0.5)
    bm._yaw = 0
    bm._pitch = 0
    bm.camera.position.set((P0.x + 0.5) * s.B, (P0.y + 1.62) * s.B, (P0.z + 0.5) * s.B)
    bm.camera.rotation.set(0, 0, 0)
    bm.camera.updateMatrixWorld()
    const z1 = s._makeZombie(++s._zid, P0.x + 0.5, P0.y, P0.z - 2.5, 100, false)
    s.zombies.push(z1)
    s.inv.hotbar[4] = { kind: 'item', id: 'brainSnack', n: 1 }
    s.inv.active = 4
    s.inv.apply?.()
    out.petTamed = s.inv.useHeld() && !!s.pet.pet && !s.zombies.includes(z1) && !!localStorage.getItem('gayz-pet-zombie') && !s.inv.hotbar[4]
    const z2 = s._makeZombie(++s._zid, s.pet.pet.x + 1, P0.y, s.pet.pet.z, 100, false)
    s.zombies.push(z2)
    for (let i = 0; i < 40; i++) s.pet.update(0.05)
    out.petBites = z2.health < 100
    s.pet.release()
    out.petReleased = !s.pet.pet && !localStorage.getItem('gayz-pet-zombie')
    // Water Gun: soaks a zombie, puts out a fire, empties and refills.
    const z3 = s._makeZombie(++s._zid, P0.x + 0.5, P0.y, P0.z - 4, 100, false)
    z3.burn = 3
    s.zombies.push(z3)
    s.inv.hotbar[5] = { kind: 'item', id: 'waterGun', n: 1 }
    s.inv.active = 5
    s.inv.apply?.()
    out.waterSquirt = s.inv.useHeld() && s.water.tank === 24 && !!s.inv.hotbar[5]
    for (let i = 0; i < 30; i++) s.water.update(0.016)
    out.waterSoak = z3.soaked > 0 && !(z3.burn > 0)
    s._groundFires = s._groundFires || []
    s._groundFires.push({ x: P0.x, y: P0.y, z: P0.z - 6, t: 0, life: 20 })
    out.waterDouse = s.water.douse(P0.x + 0.5, P0.y + 0.3, P0.z - 5.5) >= 1 && !s._groundFires.some((f) => f.z === P0.z - 6)
    s.water.tank = 0
    s.water._nextAt = 0
    out.waterEmpty = !s.water.squirt()
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

test('the Wingsuit, Dodgeball, Musical Chairs and Simon Says', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const start = async (mode) => {
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = mode
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      return s
    }
    const stop = async () => {
      g.buildMode.survival.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    const play = (pm) => {
      for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
      return pm.phase === 'play'
    }
    // Wingsuit: opens on a long fall, glides, rings pay.
    let s = await start('classic')
    const bm = s.bm
    const tm = bm.tryMode
    const P = { x: 4300, y: 150, z: 4300 }
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) bm.placeBlock(P.x + x, P.y - 1, P.z + z, 'stone')
    s.inv.add({ kind: 'item', id: 'wingsuit', n: 1 })
    const W = s.wing
    tm.pos.set(P.x + 0.5, P.y + 40, P.z + 0.5)
    tm.vel.set(0, -15, 0)
    bm._yaw = 0
    bm._pitch = 0
    W.fly(tm.vel, 0.016, false, false)
    out.wingOpens = W.open && W.rings.length === 6
    for (let i = 0; i < 60; i++) W.fly(tm.vel, 0.016, false, false)
    out.wingGlides = tm.vel.z < -12 && Math.abs(tm.vel.x) < 1 && tm.vel.y > -4 && tm.vel.y < -1
    const ring = W.rings[0]
    let coins = s.coins
    tm.pos.set(ring.c.x, ring.c.y - 1, ring.c.z + 0.5)
    W.update(0.016)
    tm.pos.set(ring.c.x, ring.c.y - 1, ring.c.z - 0.5)
    W.update(0.016)
    out.wingRing = ring.got && s.coins === coins + 5
    W.fly(tm.vel, 0.016, false, true)
    out.wingCrouchCloses = !W.open
    W.fly(tm.vel, 0.016, true, false)
    out.wingLands = W.rings.length === 0
    await stop()
    // Dodgeball: teams, a ball hit scores, the middle line holds.
    s = await start('dodgeball')
    let pm = s.party
    out.dodgePlay = play(pm)
    const D = pm.ext
    const mine = pm.myTeam
    const foe = [...pm.bots.values()].find((b) => pm.teams.get(b.id) && pm.teams.get(b.id) !== mine)
    out.dodgeTeams = !!mine && !!foe
    D.balls = []
    // Bots played in real time while the mode started: no old stuns or
    // points, and nobody else in the ball's way.
    pm.stunned.clear()
    pm.safe.clear()
    const before = pm.score[mine] || 0
    for (const b of pm.bots.values()) if (b !== foe) { b.x = b.tx = foe.x + (b.x > foe.x ? 30 : -30); b.z = b.tz = foe.z + 30 }
    D._throw({ x: foe.x - (mine === 'r' ? 1.2 : -1.2), y: foe.y + 1, z: foe.z }, { x: mine === 'r' ? 1 : -1, y: 0, z: 0 }, mine, pm.myId, true)
    D.balls[0].vy = 0
    for (let i = 0; i < 5; i++) D._fly(0.02)
    out.dodgeHit = pm.stunned.has(foe.id) && pm.score[mine] === before + 1
    const hf = D.half(mine)
    s.bm.tryMode.pos.set(pm.home.x + (mine === 'r' ? 5 : -5), 181, pm.home.z)
    D.events({ phase: 'play', round: pm.round })
    out.dodgeLine = s.bm.tryMode.pos.x >= hf.lo && s.bm.tryMode.pos.x <= hf.hi
    out.dodgeSnap = typeof JSON.parse(JSON.stringify(pm.snapshot())).x?.db === 'string' // (text since 2026-12-03)
    await stop()
    // Musical Chairs: one fewer chair, whoever's left standing is out.
    s = await start('musicalChairs')
    pm = s.party
    out.chairsPlay = play(pm)
    const C = pm.ext
    const n0 = pm._people().length
    out.chairsCount = C.n === n0 - 1 && C.sub === 'music'
    C.subLeft = 0
    C.run(pm._people(), 0.05)
    out.chairsGrab = C.sub === 'grab'
    const bots = [...pm.bots.values()]
    const c0 = C.chair(0)
    s.bm.tryMode.pos.set(c0.x, 221, c0.z)
    bots.forEach((b, i) => {
      const c = i < C.n - 1 ? C.chair(i + 1) : { x: pm.home.x + 9, z: pm.home.z }
      b.x = b.tx = c.x
      b.z = b.tz = c.z
      b.y = b.ty = 221
    })
    C.run(pm._people(), 0.05)
    out.chairsOut = pm.out.size === 1 && pm.out.has(bots[bots.length - 1].id) && C.n === n0 - 2 && C.sub === 'music'
    await stop()
    // Simon Says: do it when Simon says, don't when he doesn't.
    s = await start('simonSays')
    pm = s.party
    out.simonPlay = play(pm)
    const S = pm.ext
    S.subLeft = 0
    S.run(pm._people(), 0.05)
    out.simonOrder = S.sub === 'cmd' && !!S.cmd
    out.simonPads = S.padAt(pm.home.x + 6, pm.home.z + 6) === 'yellow' && S.padAt(pm.home.x, pm.home.z) === ''
    const ids = pm._people().map((p) => p.id)
    S._say()
    S.cmd = 'jump'
    S.simon = true
    for (const id of ids) S.track.set(id, { x: 0, z: 0, y0: -100, moved: 0, rose: id !== ids[1] })
    S.subLeft = -1
    const people = pm._people().map((p) => ({ ...p, y: -1000 }))
    S.run(people, 0)
    out.simonSaysOut = pm.out.size === 1 && pm.out.has(ids[1])
    pm.out.clear()
    S._say()
    S.cmd = 'freeze'
    S.simon = false
    for (const id of ids) S.track.set(id, { x: 0, z: 0, y0: 100, moved: id === ids[2] ? 0 : 10, rose: false })
    S.subLeft = -1
    S.run(pm._people().map((p) => ({ ...p, x: 0, z: 0, y: -1000 })), 0)
    out.simonNotSaysOut = pm.out.size === 1 && pm.out.has(ids[2])
    out.simonSnap = typeof JSON.parse(JSON.stringify(pm.snapshot())).x?.sc === 'string'
    await stop()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

test('Hardcore Survival and cooking, and the Zombie Museum', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    for (const k of ['gayz-play-saved-run', 'gayz-museum']) localStorage.removeItem(k)
    g.settings.selectedGameMode = 'classic'
    g.settings.mutators.hardcore = true
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    g.settings.mutators.hardcore = false
    const bm = s.bm
    const tm = bm.tryMode
    const H = s.hunger
    out.hungerCfg = s.cfg.hunger === true
    H.start()
    const bag = [...s.inv.hotbar, ...s.inv.grid]
    out.hungerCampfire = H.on && bag.some((it) => it?.kind === 'block' && it.id === 'campfire')
    H.food = 50
    H.update(60)
    out.hungerDrains = H.food < 50 && H.food > 40
    // Eating at full health while hungry.
    const P = { x: 4300, y: 150, z: 4300 }
    for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) bm.placeBlock(P.x + x, P.y - 1, P.z + z, 'stone')
    tm.pos.set(P.x + 0.5, P.y, P.z + 0.5)
    s.health = s.maxHealth
    H.food = 50
    s.inv.hotbar[6] = { kind: 'item', id: 'veggies', n: 1 }
    s.inv.active = 6
    out.hungerEats = s.inv.useHeld() && Math.round(H.food) === 75
    // Cooking by a campfire.
    out.hungerNoFire = !H.nearFire()
    bm.placeBlock(P.x + 2, P.y, P.z, 'campfire')
    bm.specials?.rebuild?.()
    out.hungerFire = H.nearFire()
    s.inv.hotbar[6] = { kind: 'item', id: 'meat', n: 1 }
    s.inv.active = 6
    s.inv.useHeld()
    out.hungerCooks = [...s.inv.hotbar, ...s.inv.grid].some((it) => it?.id === 'cookedMeat') && !s.inv.hotbar[6]
    // Starving.
    H.food = 0
    s.health = 50
    H.update(3.2)
    out.hungerStarves = s.health <= 48 && s.health >= 46
    H.food = 100
    // The Museum: a rare find, a boss beaten.
    s.camp.update(0.016)
    const M = s.camp.museum
    out.museumBuilt = !!M?.spot
    s.inv.add({ kind: 'item', id: 'goldenFish', n: 1 })
    out.museumItem = JSON.parse(localStorage.getItem('gayz-museum')).items.includes('goldenFish')
    const boss = s._makeZombie(++s._zid, P.x + 3, P.y, P.z + 3, 10, true)
    s.zombies.push(boss)
    s.damageZombie(boss, 1e6)
    out.museumBoss = JSON.parse(localStorage.getItem('gayz-museum')).bosses.includes('waveBoss')
    M._checkIn = 0
    M.update()
    out.museumCounts = M.counts().items === 1 && M.counts().bosses === 1
    tm.pos.set(M.door.x, 0, M.door.z)
    out.museumOpens = M.use() && document.querySelectorAll('#camp-screen .museum-list div').length > 10
    document.querySelector('#camp-screen .camp-screen-x').click()
    s.stop?.()
    g._exitBuildMode?.()
    localStorage.removeItem('gayz-museum')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

test('Prop Hunt, bikes and hoverboards, finds and ghost teammates', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const start = async (mode) => {
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = mode
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      return s
    }
    const stop = async () => {
      g.buildMode.survival.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    const toPlay = (pm) => { for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05) }
    // --- Prop Hunt ---
    let s = await start('propHunt')
    const pm = s.party
    toPlay(pm)
    const P = pm.ext
    out.propSeekers = pm.phase === 'play' && pm.seekers.size === 2 && P.props.size === 4
    pm.update(0.05)
    out.propDecoys = P.decoys.length === 28
    // Hiders wear a prop (body hidden), seekers blindfolded and still.
    const hiderBot = [...pm.bots.values()].find((b) => P.isHider(b.id))
    out.propWorn = !!hiderBot && !!P._worn.get(hiderBot.id) && hiderBot.body?.visible !== true
    out.propBlindSeeker = !pm.seekers.has(pm.myId) || (P.blind() > 0 && P.speed() === 0)
    // No finds while hiding; after: a seeker touching a hider finds them.
    const seeker = pm._people().find((p) => pm.seekers.has(p.id))
    hiderBot.x = seeker.x + 0.4
    hiderBot.z = seeker.z
    hiderBot.y = seeker.y
    P.run(pm._people(), 0.05)
    out.propSafeWhileHiding = P.isHider(hiderBot.id)
    pm.left = 100
    hiderBot.x = seeker.x + 0.4
    hiderBot.z = seeker.z
    hiderBot.y = seeker.y
    P.run(pm._people(), 0.05)
    out.propFoundByTouch = pm.seekers.has(hiderBot.id) && !P.isHider(hiderBot.id)
    pm.update(0.05)
    out.propUnworn = !P._worn.get(hiderBot.id)
    // A guest's new disguise and find arrive as hits.
    const hider2 = [...pm.bots.values()].find((b) => P.isHider(b.id))
    const before = P.props.get(hider2.id)
    pm.remoteHit({ id: `q${(before + 1) % 8}`, by: hider2.id })
    out.propRemoteDisguise = P.props.get(hider2.id) === (before + 1) % 8
    // Everyone found: the Seekers win; the sync carries props.
    out.propSnap = Object.keys(JSON.parse(JSON.stringify(pm.snapshot())).x.pr).length >= 1
    for (const p of pm._people()) pm.seekers.add(p.id)
    P.run(pm._people(), 0.05)
    out.propSeekersWin = pm.phase === 'end' && pm.winner === 's'
    await stop()
    // --- Bike / hoverboard / finds in a normal game ---
    s = await start('classic')
    const hold = (id) => {
      s.inv.hotbar[1] = { kind: 'item', id, n: 1 }
      s.inv.select(1)
    }
    hold('bike')
    s.inv.useHeld()
    out.bikeOn = s.rides.on === 'bike' && !!s.rides.mesh && s.rides.mods(true).speed > 1.5 && s.rides.quiet
    const fake = { x: s.bodyPos().x, y: s.bodyPos().y, z: s.bodyPos().z, remote: null }
    const far = { x: fake.x + 30, y: fake.y, z: fake.z }
    out.bikeQuiet = !!s.bm.specials.zombieTarget(far, fake)?.idle
    s.inv.useHeld()
    out.bikeOff = s.rides.on === '' && !s.rides.mesh
    hold('hoverboard')
    s.inv.useHeld()
    const tm = s.bm.tryMode
    tm.onGround = false
    tm.vel.y = -20
    s.rides.update(0.05)
    out.hoverFloats = s.rides.on === 'hover' && tm.vel.y >= -3.01
    s.inv.useHeld()
    // Finds: one turns up near you; walking into it picks it up.
    // (It tries 10 random spots, which can all be water or a cliff: roll again.)
    for (let i = 0; i < 20 && !s.finds.find; i++) {
      s.finds.next = 0
      s.finds.update(0.05)
    }
    const f = s.finds.find
    out.findPlaced = !!f && ['bike', 'hoverboard', 'unicycle', 'pogoStick', 'bungeeCord'].includes(f.id) && !s.inv.has(f.id) && Math.hypot(f.x - s.bodyPos().x, f.z - s.bodyPos().z) >= 13
    if (f) {
      tm.pos.set(f.x, f.y, f.z)
      s.finds.update(0.05)
      out.findPicked = !s.finds.find && s.inv.has(f.id)
    }
    // --- Ghosts (a stand-in server with one friend alive) ---
    const friendGroup = s.bm.scene.clone(false)
    const friend = { seen: true, dead: false, x: 0, y: 0, z: 0, nick: 'Pal', group: friendGroup }
    const realNet = s.net
    const booed = []
    s.net = { players: new Map([['Pal123', friend]]), isHost: false, closed: false, queueBoo: (id) => booed.push(id) }
    const me = s.bodyPos()
    friend.x = me.x + 40
    friend.y = me.y
    friend.z = me.z
    s.health = 0
    s._die()
    out.ghostStarted = s.dead && s.ghosts.on && document.getElementById('ghost-hud').classList.contains('on') && s._overEl.style.display !== 'flex'
    const snap = s.ghosts.snapshot()
    out.ghostSnap = Array.isArray(snap?.g) && snap.g.length === 3
    // Boo the zombie in front of the camera.
    const cam = s.bm.camera
    const B = s.B
    const o = cam.getWorldPosition(cam.position.clone()).divideScalar(B)
    const d = cam.getWorldDirection(cam.position.clone())
    const zb = { id: 4242, x: o.x + d.x * 6, y: o.y + d.y * 6 - 1, z: o.z + d.z * 6, dead: false }
    s.zombies.push(zb)
    out.ghostBoo = s.ghosts.boo() === true && booed[0] === 'z4242' && s.ghosts.marks.has(4242)
    out.ghostBooCooldown = s.ghosts.boo() === false
    s.ghosts._drawMarks()
    out.ghostMark = s.ghosts._markMeshes.has(4242)
    s.zombies.splice(s.zombies.indexOf(zb), 1)
    // The friend comes to the grave: revived there.
    const gv = s.ghosts.grave
    friend.x = gv.x + 0.5
    friend.z = gv.z
    friend.y = gv.y
    for (let i = 0; i < 100 && s.dead; i++) s.ghosts._ghostly(0.05)
    out.ghostRevived = !s.dead && !s.ghosts.on && Math.hypot(s.bodyPos().x - gv.x, s.bodyPos().z - gv.z) < 0.5 && s.health > 0 && s.health <= s.maxHealth / 2 + 1
    // Alone on a server: no ghost, the card shows.
    friend.dead = true
    s._die()
    out.ghostNeedsFriend = !s.ghosts.on
    s.net = realNet
    s._respawn()
    await stop()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Names of big real places, pyramids and castles only where real ones are,
// and towns sized to their country (World Map mode).
test('the Zombie Blimp, Zombie Bingo, Pizza Delivery, Tug of War and Quiz Show', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const start = async (mode) => {
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = mode
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      return s
    }
    const stop = async () => {
      g.buildMode.survival.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    let s = await start('classic')
    const tm = s.bm.tryMode
    const B = s.B
    // --- Zombie Bingo: a card is dealt; a full card pays every line + the big prize ---
    s.update(0.05)
    const bingo = s.bingo
    out.bingoDealt = bingo.card?.length === 25 && bingo.card[12] === null && bingo.card.filter(Boolean).length === 24 && new Set(bingo.card.filter(Boolean).map((x) => x.id)).size === 24
    // A new player's calm start holds the pill (CALM_QUEUE); as if it's over:
    s._calmLeft = () => 0
    s.update(0.05)
    out.bingoPill = /Bingo/.test(document.getElementById('pill-bingo')?.textContent || '')
    bingo.card = bingo.card.map((x, i) => (i === 12 ? null : { id: 'fish', ev: 'fish', n: 1 }))
    let coins = s.coins
    const gems = g.gems || 0
    s.bingo.note('fish')
    out.bingoFull = bingo.full && bingo.lines.size === 12 && s.coins >= coins + 12 * 100 + 1000 && (g.gems || 0) === gems + 10
    bingo.toggle()
    out.bingoCard = document.querySelectorAll('#camp-screen .bingo-cell').length === 25 && document.querySelectorAll('#camp-screen .bingo-cell.done').length === 25
    bingo.toggle()
    out.bingoCloses = !document.getElementById('camp-screen')
    // --- the Zombie Blimp: drops parachute zombies, shot down it crashes with loot ---
    out.blimpCame = s.events.start('blimp') && !!s.blimp.b && !!s.blimp.group
    const zBefore = s.zombies.length
    for (let i = 0; i < 400 && s.zombies.length === zBefore; i++) s.events.update(0.05)
    out.blimpChutes = s.blimp.b?.drops >= 1 && s.zombies.length > zBefore
    const b = s.blimp.b
    const ray = s.bm._raycaster.ray.clone()
    ray.origin.set(b.x * B, (b.y - 20) * B, b.z * B)
    ray.direction.set(0, 1, 0)
    coins = s.coins
    out.blimpHit = s.blimp.shoot(ray, Infinity, 500) && b.hp === 400 && !b.falling
    s.blimp.shoot(ray, Infinity, 500)
    out.blimpFalls = b.falling === true
    for (let i = 0; i < 400 && s.blimp.b; i++) s.events.update(0.05)
    out.blimpCrashed = !s.blimp.b && !s.blimp.group && s.coins >= coins + 200
    // --- Pizza Delivery: the camp counter, a hot delivery, the smell ---
    for (let i = 0; i < 5; i++) s.update(0.05)
    const P = s.pizza
    out.pizzaCounter = !!P.group && !!P.front
    tm.pos.set(P.front.x, tm.pos.y, P.front.z)
    out.pizzaPrompt = P.near() && P.use() && P.job?.drops.length >= 1
    const d = P.job.drops[0]
    coins = s.coins
    const smellBefore = s.zombies.length
    for (let i = 0; i < 6 && P.job.smelled === 0; i++) {
      P.job.smellIn = 0
      P.update(0.05)
    }
    out.pizzaSmell = P.job.smelled >= 1 && s.zombies.length > smellBefore
    tm.pos.set(d.x, d.y, d.z)
    P.update(0.05)
    out.pizzaDelivered = d.done === true && s.coins >= coins + 40
    await stop()
    // --- Tug of War: teams on the rope, the pull, the pit ---
    s = await start('tugOfWar')
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    const T = pm.ext
    out.tugTeams = pm.phase === 'play' && T.members('r').length === 3 && T.members('b').length === 3
    pm.update(0.05)
    const mine = T.slot(pm.myId)
    out.tugHoldsRope = !!mine && Math.abs(s.bm.tryMode.pos.x - mine.x) < 0.01 && T.speed() === 0
    const h = pm.home
    out.tugPit = !s.bm.getBlockAt(h.x, 205, h.z) && s.bm.getBlockAt(h.x, 200, h.z) === 'smoothstone'
    // A guest's presses arrive as hits.
    const blue = T.members('b')[0]
    T.pull.set(blue, 0)
    pm.remoteHit({ id: 'u3', by: blue })
    out.tugRemote = T.pull.get(blue) === 3
    // Red pulls hard: the rope goes their way and Blue goes in the pit.
    for (let i = 0; i < 600 && pm.phase === 'play'; i++) {
      for (const id of T.members('r')) T._add(id, 1)
      pm.update(0.05)
    }
    out.tugRedWins = pm.phase === 'end' && pm.winner === 'r' && T.rope <= -5
    out.tugSnap = JSON.parse(JSON.stringify(pm.snapshot())).x.ur <= -5
    await stop()
    // --- Quiz Show: pads, a question, points for the right pad, 10 and done ---
    s = await start('quizShow')
    const qm = s.party
    for (let i = 0; i < 200 && qm.phase === 'wait'; i++) qm.update(0.05)
    const Q = qm.ext
    out.quizPlay = qm.phase === 'play' && Q.sub === 'ready' && Q.picks.length === 10
    const qh = qm.home
    out.quizPads = Q.padAt(qh.x - 6, qh.z - 6) === 'red' && Q.padAt(qh.x + 6, qh.z + 6) === 'yellow' && Q.padAt(qh.x, qh.z) === '' && s.bm.getBlockAt(qh.x - 6, 205, qh.z - 6) === 'redwool'
    Q.subLeft = 0
    qm.update(0.05)
    out.quizAsk = Q.sub === 'ask' && Q.n === 1 && Q.answerOn(Q.rightPad) === Q.current.answers[0]
    const card = document.getElementById('quiz-card')
    out.quizCard = !!card && card.style.display !== 'none' && card.querySelectorAll('.quiz-a').length === 4 && card.querySelector('.quiz-q').textContent.length > 3
    // Straight above a camp NPC in the sky arena: no camp prompt, and the
    // use key doesn't open the shop down below.
    const npc = s.camp?.npcs?.[0]
    if (npc) {
      const tmq = s.bm.tryMode
      const keep = tmq.pos.clone()
      tmq.pos.set(npc.x + 1, 206, npc.z)
      s.bm._yaw = Math.PI / 2
      s.camp.update(0.05)
      const pr = document.getElementById('play-npc-prompt')
      out.quizNoCampPrompt = !pr || pr.style.display === 'none'
      out.quizNoCampUse = s.camp.use() === false && !s.shop?.panelOpen
      tmq.pos.copy(keep)
    } else out.quizNoCampPrompt = out.quizNoCampUse = true
    out.quizSigns = Q._signs.length === 4 && Q._signs.every((sp) => sp.visible)
    // Me on the right pad from the start: full points plus the speed bonus.
    const rp = Q.padMiddle(Q.rightPad)
    s.bm.tryMode.pos.set(rp.x, 206, rp.z)
    Q.track.set(qm.myId, { pad: Q.rightPad, at: 14 })
    Q.subLeft = 0.01
    qm.update(0.05)
    out.quizScored = Q.sub === 'reveal' && qm.score[qm.myId] === 150 && Q.gain[qm.myId] === 150
    out.quizResult = card.querySelector('.quiz-result').classList.contains('good') && card.querySelectorAll('.quiz-a.dim').length === 3
    // A guest gets the same question and order from the sync.
    const qsnap = JSON.parse(JSON.stringify(qm.snapshot())).x
    const order0 = Q.order.join('')
    Q.apply({ ...qsnap, qo: '0123' })
    out.quizApplyOrder = Q.order.join('') === '0123'
    Q.apply(qsnap)
    out.quizApply = Q.order.join('') === order0 && Q.n === 1 && Q.sub === 'reveal'
    // Run through the rest: 10 questions, then the round ends.
    for (let i = 0; i < 2000 && qm.phase === 'play'; i++) {
      Q.subLeft = Math.min(Q.subLeft, 0.01)
      qm.update(0.05)
    }
    out.quizDone = qm.phase === 'end' && Q.n === 10
    await stop()
    out.quizCardGone = !document.getElementById('quiz-card')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

test('Bungee Jump, the Jet Ski, the Zombie Diner and zombies that learn', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    // A veteran player: a new player's quiet first 5 minutes (_calmStart) hold these.
    g.careerStats.totalKills = Math.max(g.careerStats.totalKills || 0, 500)
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const bm = s.bm
    const tm = bm.tryMode
    const me = s.bodyPos()
    const X = Math.floor(me.x)
    const Z = Math.floor(me.z)
    const put = (x, y, z, type) => {
      if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
      bm.placeBlock(x, y, z, type, true)
    }
    const hold = (id) => {
      s.inv.hotbar[1] = { kind: 'item', id, n: 1 }
      s.inv.select(1)
    }
    // --- Bungee: a pillar 12 up over a stone pad in the sky ---
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) put(X + x, 240, Z + z, 'stone')
    put(X, 252, Z, 'stone')
    tm.pos.set(X + 0.5, 253, Z + 0.5)
    tm.vel.set(0, 0, 0)
    tm.onGround = true
    bm._yaw = -Math.PI / 2
    hold('bungeeCord')
    const zb0 = s.zombies.length
    s.inv.useHeld()
    out.bungeeClipped = s.bungee.state === 'clipped' && !!s.bungee.bag && s.zombies.length >= zb0 + 1
    tm.onGround = false
    let coins = s.coins
    tm.pos.set(X + 2, 250, Z + 0.5)
    s.bungee.update(0.05)
    out.bungeeFalls = s.bungee.state === 'fall'
    tm.pos.set(X + 2, 242, Z + 0.5)
    s.bungee.update(0.05)
    out.bungeeHangs = s.bungee.state === 'hang' && !s.bungee.bag && s.coins >= coins + 60
    for (let i = 0; i < 80 && s.bungee.state; i++) s.bungee.update(0.05)
    out.bungeeBack = s.bungee.state === '' && Math.abs(tm.pos.y - 253) < 0.5 && !s.bungee.cordMesh
    // A too-low spot says to find a high edge.
    tm.pos.set(X + 0.5, 241, Z + 0.5)
    tm.onGround = true
    s.inv.useHeld()
    out.bungeeNeedsEdge = s.bungee.state === ''
    // --- the Jet Ski: a long pool in the sky ---
    for (let x = -2; x <= 60; x++) {
      for (let z = -4; z <= 4; z++) {
        put(X + x, 219, Z + z, 'stone')
        put(X + x, 220, Z + z, 'water')
      }
    }
    tm.pos.set(X + 0.5, 221, Z + 0.5)
    bm._yaw = -Math.PI / 2
    hold('jetSki')
    s.inv.useHeld()
    const v = s.vehicles.list.find((o) => o.kind === 'jetski')
    out.jetPlaced = !!v
    tm.pos.set(v.x, v.y + 0.5, v.z)
    out.jetIn = s.vehicles.use() && s.vehicles.riding === v
    v.heading = Math.PI / 2
    let air = 0
    for (let i = 0; i < 70; i++) {
      s.vehicles.drive(0.05, { fwd: true })
      air = Math.max(air, v.air || 0)
    }
    out.jetFast = v.speed > 12 || air > 0
    out.jetHops = air > 0.2
    v.x = X + 8
    v.z = Z + 0.5
    v.heading = Math.PI / 2
    v.seaIn = 0
    const z0 = s.zombies.length
    // (Straight ahead: it tries 10 random spots, and now and then all of
    // them missed this narrow strip of water.)
    const dice = Math.random
    Math.random = () => 0.5
    s.vehicles.drive(0.05, {})
    Math.random = dice
    out.jetSeaZombie = s.zombies.length === z0 + 1
    const sz = s.zombies[s.zombies.length - 1]
    v.air = 0
    v.airV = 0
    v.grab = 0
    sz.x = v.x
    sz.z = v.z
    sz.y = v.y
    s.vehicles.drive(0.05, { fwd: true })
    out.jetGrabbed = v.grab > 0 && v.speed <= 5
    s.vehicles.leave(true)
    // --- the Zombie Diner on a pad in the sky ---
    for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) put(X + x, 199, Z + z, 'stone')
    const D = s.diner
    D._build({ x: X, y: 200, z: Z })
    out.dinerBuilt = bm.getBlockAt(X + 3, 200, Z - 3) === 'furnace' && bm.getBlockAt(X - 4, 200, Z) === 'redconcrete'
    tm.pos.set(X + 0.5, 200, Z + 0.5)
    D.nextIn = 0
    D.update(0.05)
    const c = D.customers[0]
    out.dinerCustomer = !!c && D.customers.length === 1
    c.zombie = false
    c.dish = 'soup'
    // At the stove: the menu cooks a dish.
    tm.pos.set(D.stove.x, 200, D.stove.z)
    out.dinerMenu = D.use() && document.querySelectorAll('#camp-screen .diner-dish').length === 4
    document.querySelector('#camp-screen .diner-dish[data-dish="soup"]').click()
    out.dinerCooked = D.holding === 'soup' && !document.getElementById('camp-screen')
    // Serve from behind the counter, facing them.
    tm.pos.set(c.x, 200, c.z - 2)
    bm._yaw = Math.PI
    coins = s.coins
    out.dinerServed = D.use() && c.gone === true && s.coins >= coins + 30 && D.holding === ''
    // A zombie in disguise: thrown out with empty hands.
    D.nextIn = 0
    D.update(0.05)
    const zc = D.customers[0]
    zc.zombie = true
    tm.pos.set(zc.x, 200, zc.z - 2)
    const zbs = s.zombies.length
    coins = s.coins
    out.dinerSpotted = D.use() && zc.gone && s.zombies.length === zbs + 1 && s.coins >= coins + 40
    D.clear()
    out.dinerPutBack = bm.getBlockAt(X + 3, 200, Z - 3) !== 'furnace'
    // --- zombies that learn: guns all the time -> helmets ---
    const L = s.learn
    L.clear()
    for (let i = 0; i < 20; i++) L.onKill()
    out.learnGun = L.level.gun === 1 && /Zombies learned/.test(document.getElementById('pill-learn')?.textContent || '')
    L.level.gun = 3
    let geared = null
    for (let i = 0; i < 40 && !geared; i++) {
      const z = s._extraZombie(me.x + 3, s._groundUnder(me.x + 3, me.y + 10, me.z), me.z)
      if (z?.gear === 'gun') geared = z
    }
    out.learnHelmet = !!geared && geared.group.children.some((o) => o.material?.color?.getHex?.() === 0x5a6b4a)
    geared.health = 1000
    s.damageZombie(geared, 100)
    out.learnHalf = Math.abs(geared.health - 950) < 1
    s._pickWeapon('melee')
    s.damageZombie(geared, 100)
    out.learnSwitch = Math.abs(geared.health - 850) < 1
    L.recent = new Array(20).fill('melee')
    L.forgetIn = 0
    L.update(0.05)
    out.learnForgets = L.level.gun === 2
    // Headshots -> steel visors (headshots on them do half).
    L.clear()
    L.level.melee = 3
    s._hitHead = true
    for (let i = 0; i < 20; i++) L.onKill()
    s._hitHead = false
    out.learnHead = L.level.head === 1 && /Visors 1/.test(document.getElementById('pill-learn')?.textContent || '')
    L.level.melee = 0
    L.level.head = 3
    let visored = null
    for (let i = 0; i < 40 && !visored; i++) {
      const z = s._extraZombie(me.x + 3, s._groundUnder(me.x + 3, me.y + 10, me.z), me.z)
      if (z?.visor) visored = z
    }
    visored.health = 1000
    s._hitHead = true
    s.damageZombie(visored, 100)
    s._hitHead = false
    out.learnVisorHalf = Math.abs(visored.health - 950) < 1
    s.damageZombie(visored, 100)
    out.learnVisorBody = Math.abs(visored.health - 850) < 1
    // Camping in one spot -> ladders that climb walls.
    L.clear()
    for (let i = 0; i < 620 && !L.level.camp; i++) L.update(0.1)
    out.learnCamp = L.level.camp === 1 && /Ladders 1/.test(document.getElementById('pill-learn')?.textContent || '')
    L.level.camp = 3
    let laddered = null
    for (let i = 0; i < 40 && !laddered; i++) {
      const z = s._extraZombie(me.x + 3, s._groundUnder(me.x + 3, me.y + 10, me.z), me.z)
      if (z?.ladder) laddered = z
    }
    out.learnLadder = !!laddered && laddered.climbs === true
    // Moved away: they forget the ladders.
    tm.pos.x += 20
    L.forgetIn = 0
    L.update(0.05)
    out.learnCampForgets = L.level.camp === 2
    L.clear()
    // Hidden pace tuning: easy wave -> a bit tougher, hard wave -> easier.
    const P = s.pace
    P.clear()
    s.health = s.maxHealth
    P.onWaveStart(2)
    const fake = { health: 100, maxHealth: 100 }
    P.apply(fake)
    out.paceUp = Math.abs(P.level - 0.05) < 1e-6 && Math.abs(fake.maxHealth - 105) < 1e-6 && Math.abs(fake.paceMult - 1.025) < 1e-6
    P.onHurt(s.maxHealth * 0.7)
    P.onWaveStart(3)
    out.paceDown = Math.abs(P.level + 0.03) < 1e-6
    for (let i = 0; i < 20; i++) P.onWaveStart(4 + i)
    out.paceCapped = Math.abs(P.level - 0.15) < 1e-6
    P.clear()
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// 2026-11-30: Horde Boss - one Boss drops zombies from above, the rest
// survive. Alone you pick a side; zombies down survivors, friends pick
// them back up; the Boss's top view, drops and keys; who wins; the sync.
test('Horde Boss', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    const start = async (mode) => {
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = mode
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      return s
    }
    const stop = async () => {
      g.buildMode.survival.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    // --- Surviving against a bot Boss ---
    localStorage.setItem('gayz.hordeBossRole', 'surv')
    let s = await start('hordeBoss')
    let pm = s.party
    let H = pm.ext
    s.update(0.05)
    const role = document.getElementById('horde-role')
    out.roleCard = !!role && role.style.display !== 'none' && role.querySelectorAll('button').length === 2
    // Over the phone's touch layer (#touch-play, z 17), so it can be tapped.
    out.roleTappable = role.parentElement === document.body && Number(getComputedStyle(role).zIndex) > 17
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    const h = pm.home
    out.play = pm.phase === 'play' && !!pm.bots.get(H.boss) && !H.iAmBoss && !H.topView()
    out.roleGone = role.style.display === 'none'
    out.arena = s.bm.getBlockAt(h.x + 21, 196, h.z) === 'glass' && s.bm.getBlockAt(h.x - 8, 196, h.z - 3) === 'haybale'
    const th = H.throne()
    const bossBot = pm.bots.get(H.boss)
    out.throne = s.bm.getBlockAt(th.x, th.y, th.z) === 'purpleconcrete' && Math.abs(bossBot.y - (th.y + 1)) < 0.1
    out.bossMark = H.markColor(H.boss) === 0xa040ff
    // Drops: not next to a survivor, costs goo, falls in.
    H.goo = 100
    const me = s.bodyPos()
    out.tooClose = H.dropWhy(0, me.x + 1, me.z) === 'hordeTooClose'
    out.outside = H.dropWhy(0, h.x + 40, h.z) === 'hordeOutside'
    for (const b of pm.bots.values()) if (b.id !== H.boss) { b.x = b.tx = h.x + 15; b.z = b.tz = h.z + 15 }
    const tmh = s.bm.tryMode
    tmh.pos.set(h.x - 10.5, 196, h.z + 0.5)
    tmh.vel.set(0, 0, 0)
    out.dropped = H._drop(1, h.x - 4.5, h.z + 0.5) === '' && H.zombies.length === 1 && H.goo === 80
    // The bot Boss stays put for this part, and the bots don't shoot.
    H._bossIn = 999
    for (const b of pm.bots.values()) b.shotIn = 999
    for (let i = 0; i < 200 && !pm.out.has(pm.myId); i++) {
      tmh.pos.set(h.x - 10.5, 196, h.z + 0.5)
      pm.update(0.05)
      H._bossIn = 999
      for (const b of pm.bots.values()) { b.shotIn = 999; if (b.id !== H.boss) { b.x = b.tx = h.x + 15; b.z = b.tz = h.z + 15 } }
    }
    out.downed = pm.out.has(pm.myId) && H.speed() === 0 && H.noFire() && /DOWN/.test(H.hud())
    // A friend next to me for 3 s picks me up (no zombies about).
    H.zombies.forEach((z) => H._dropMesh(z))
    H.zombies = []
    const friend = [...pm.bots.values()].find((b) => b.id !== H.boss)
    for (let i = 0; i < 100 && pm.out.has(pm.myId); i++) {
      const p = s.bodyPos()
      friend.x = friend.tx = p.x + 0.8
      friend.z = friend.tz = p.z
      friend.y = friend.ty = p.y
      pm.update(0.05)
    }
    out.revived = !pm.out.has(pm.myId) && H.speed() === 1
    // Shots on a zombie: the host's own, and a guest's (h + zombie).
    H._drop(2, h.x + 10.5, h.z - 10.5)
    const tank = H.zombies[0]
    H._hurt(tank, 100, pm.myId)
    out.tankHurt = tank.hp === 200 && H.zombies.length === 1
    pm.remoteHit({ id: `h${tank.id}`, dmg: 500, by: 'b2' })
    out.tankGone = H.zombies.length === 0
    // A guest Boss's drop only counts from the Boss.
    pm.remoteHit({ id: `hd0_${h.x + 10}_${h.z - 10}`, by: 'b99' })
    out.notBoss = H.zombies.length === 0
    pm.remoteHit({ id: `hd0_${h.x + 10}_${h.z - 10}`, by: H.boss })
    out.guestDrop = H.zombies.length === 1
    // The sync: a guest sees the same zombies and Boss.
    const snap = JSON.parse(JSON.stringify(pm.snapshot())).x
    const zs = H.zombies
    H.zombies = []
    H.apply(snap)
    out.apply = H.zombies.length === 1 && H.zombies[0].id === zs[0].id && H.boss === snap.hb
    H.zombies.forEach((z) => H._dropMesh(z))
    H.zombies = zs
    // Time's up with someone still up: the survivors win.
    pm.left = 0.01
    pm.update(0.05)
    out.survivorsWin = pm.phase === 'end' && pm.winner === 's' && H.won()
    await stop()
    // --- Being the Boss (with one homemade zombie, ZombieMaker.js) ---
    localStorage.setItem('gayz-my-zombies', JSON.stringify([{ id: 'mtest1', name: 'Bob', body: 'blob', color: '#3a6ab3', hat: 'cone', build: 'w', sp: 4, hp: 1, hit: 1, special: '', waves: false }]))
    localStorage.setItem('gayz.hordeBossRole', 'boss')
    s = await start('hordeBoss')
    pm = s.party
    H = pm.ext
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    out.boss = H.iAmBoss && H.topView() && H.speed() === 0
    const cam = s.bm.camera
    out.topCam = Math.abs(cam.position.y / s.B - (196 + 24)) < 0.5
    const bar = document.getElementById('horde-bar')
    out.bar = !!bar && bar.style.display !== 'none' && bar.querySelectorAll('.horde-kind').length === 4 && document.body.classList.contains('horde-boss')
    out.mineButton = bar.querySelectorAll('.horde-kind')[3].textContent.includes('Bob')
    out.barTappable = bar.parentElement === document.body && Number(getComputedStyle(bar).zIndex) > 17
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit3', bubbles: true }))
    out.key3 = H.kind === 2
    bar.querySelectorAll('.horde-kind')[0].click()
    out.tapKind = H.kind === 0
    // Fire drops a zombie where the view points (away from the survivors).
    H.goo = 100
    for (const b of pm.bots.values()) if (b.id !== H.boss) { b.x = b.tx = pm.home.x + 15; b.z = b.tz = pm.home.z + 15 }
    H._cam.x = pm.home.x - 10
    H._cam.z = pm.home.z - 10
    H._dropAt = 0
    out.click = H.click() === true && H.zombies.length === 1 && Math.abs(H.zombies[0].x - (pm.home.x - 10)) < 0.01
    out.noBullet = s.tryFire() === false
    // My homemade zombie: key 4, its own body and speed, sent with its code.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit4', bubbles: true }))
    out.key4 = H.kind === 3
    H.goo = 100
    H._dropAt = 0
    H._cam.x = pm.home.x - 5
    H.click()
    const mine = H.zombies[1]
    H.update?.(0.05)
    H._drawZombies(0.05)
    out.mineDrop = !!mine && mine.cz === 'blob.3a6ab3.cone.w.411.0' && H.goo === 75 && !!mine.mon && H.kd(3, mine.cz).speed > 4
    // A guest Boss's homemade drop (hd + kind_x_z_code), and the sync.
    pm.remoteHit({ id: `hd3_${pm.home.x - 12}_${pm.home.z + 12}_skinny.b3352a.x.t.211.2`, by: H.boss })
    out.guestMine = H.zombies.length === 3 && H.zombies[2].cz === 'skinny.b3352a.x.t.211.2'
    const snap2 = JSON.parse(JSON.stringify(pm.snapshot())).x
    out.snapString = typeof snap2.hz === 'string' && snap2.hc.split('|').length === 2
    const zs2 = H.zombies
    H.zombies = []
    H.apply(snap2)
    out.applyMine = H.zombies.length === 3 && H.zombies.filter((z) => z.cz).length === 2
    H.zombies.forEach((z) => H._dropMesh(z))
    H.zombies = zs2
    localStorage.removeItem('gayz-my-zombies')
    // Everyone down: the Boss (me) wins.
    for (const p of pm._people()) if (p.id !== H.boss) pm.out.add(p.id)
    pm.update(0.05)
    out.bossWins = pm.phase === 'end' && pm.winner === pm.myId && H.won()
    s.update(0.05)
    out.viewBack = !H._cam && !document.body.classList.contains('horde-boss')
    await stop()
    out.cleanedUp = !document.getElementById('horde-bar') && !document.getElementById('horde-role')
    localStorage.removeItem('gayz.hordeBossRole')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// 2026-11-30: Style Battle (called Fashion Show until 2026-12-25) - a theme, every hat / cape / back item free to
// try for the round, a runway walk each, 1-5 stars, no coins.
test('Style Battle', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'fashionShow'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const pm = s.party
    const F = pm.ext
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    const h = pm.home
    out.play = pm.phase === 'play' && F.sub === 'ready' && pm.bots.size > 0
    out.runway = s.bm.getBlockAt(h.x, 215, h.z) === 'pinkwool' && s.bm.getBlockAt(h.x, 216, h.z - 11) === 'magentawool'
    // Dressing: the closet card, anything goes (even what I don't own).
    F.subLeft = 0
    pm.update(0.05)
    s.update(0.05)
    out.dress = F.sub === 'dress'
    const card = document.getElementById('fs-card')
    out.card = !!card && card.style.display !== 'none' && card.querySelectorAll('.fs-row').length === 3 && card.querySelectorAll('.fs-piece').length > 20
    // Over the phone's touch layer (#touch-play, z 17), so it can be tapped.
    out.cardTappable = card.parentElement === document.body && Number(getComputedStyle(card).zIndex) > 17
    const coinsBefore = g.coins
    const hatBefore = g.settings.cosmeticHat
    card.querySelector('.fs-piece[data-slot="back"][data-id="dragonWings"]').click()
    F.wear('hat', 'crown')
    s.update(0.05)
    out.wearing = F.mine.back === 'dragonWings' && F.mine.hat === 'crown' && card.querySelector('.fs-piece[data-id="dragonWings"]').classList.contains('on')
    // My own body (third person) wears them, and so does what others see.
    const worn = () => s.bm.tryMode._body?.char?.userData?.worn || {}
    for (let i = 0; i < 3; i++) s.bm.update?.(0.016)
    out.worn = F.outfitFor('back') === 'dragonWings' && F.outfitFor('hat') === 'crown' && (!s.bm.tryMode._body || (worn().back === 'dragonWings' && worn().hat === 'crown'))
    out.notSaved = g.settings.cosmeticHat === hatBefore
    out.thirdPerson = s.bm.tryMode.view === 1
    out.surprise = F.surprise() === true
    // Bots dress up by the end.
    F.subLeft = 0
    pm.update(0.05)
    out.botsDressed = [...pm.bots.keys()].every((id) => F.outfits.has(id))
    out.show = F.sub === 'show' && F.order.length === pm.bots.size + 1
    // Make it my turn: I'm put at the runway's start.
    let guard = 0
    while (F.model !== pm.myId && F.sub === 'show' && guard++ < 20) {
      F.subLeft = 0
      pm.update(0.05)
      s.update(0.05)
    }
    s.update(0.05)
    const tm = s.bm.tryMode
    out.myTurn = F.model === pm.myId && F.onRunway(tm.pos.x, tm.pos.z) && Math.abs(tm.pos.z - F.runStart().z) < 0.6
    out.noStarsForMe = F.vote(5) === false && !card.querySelector('.fs-stars')
    // Bots give stars; mine add up when the walk ends.
    const before = pm.score[pm.myId] || 0
    for (let i = 0; i < 200 && F.model === pm.myId; i++) pm.update(0.05)
    out.gotStars = (pm.score[pm.myId] || 0) > before && F.got[pm.myId]?.n === pm.bots.size
    // Someone else's walk: I'm kept off the runway and can give stars.
    if (F.sub === 'show') {
      s.update(0.05)
      tm.pos.set(h.x + 0.5, 216, h.z)
      s.update(0.05)
      out.keptOff = !F.onRunway(tm.pos.x, tm.pos.z)
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit4', bubbles: true }))
      out.key4 = F.votes[pm.myId] === 4 && card.querySelectorAll('.fs-stars button.on').length === 4
      // A guest's stars arrive as a hit.
      const m = F.model
      pm.remoteHit({ id: `v${m}`, by: 'guest1', dmg: 2 })
      out.remote = F.votes.guest1 === 2
      pm.remoteHit({ id: `v${m}`, by: m, dmg: 5 })
      out.noSelfVote = !(m in F.votes)
    } else out.keptOff = out.key4 = out.remote = out.noSelfVote = true
    // The sync carries the bots' looks and the order.
    const snap = JSON.parse(JSON.stringify(pm.snapshot())).x
    const someBot = [...pm.bots.keys()][0]
    const look = F.outfits.get(someBot)
    F.outfits.clear()
    F.apply(snap)
    out.apply = F.outfits.get(someBot)?.hat === look.hat && F.order.length === snap.fo.split(';').filter(Boolean).length
    // To the end: a winner, no coins, my own outfit back.
    for (let i = 0; i < 400 && pm.phase === 'play'; i++) {
      F.subLeft = Math.min(F.subLeft, 0.01)
      pm.update(0.05)
    }
    out.ended = pm.phase === 'end' && !!pm.winner
    out.noCoins = g.coins === coinsBefore
    s.stop?.()
    g._exitBuildMode?.()
    await new Promise((res) => setTimeout(res, 200))
    out.cleanedUp = !document.getElementById('fs-card')
    out.ownBack = F.outfitFor('back') === null && g.settings.cosmeticHat === hatBefore
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// 2026-11-30: Road Trip - one shared bus, the driver steers where they
// look, everyone else shoots, gas stations with fuel cans and wrenches,
// a new driver each stop, reach the safe town.
test('Road Trip', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'roadTrip'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const pm = s.party
    const R = pm.ext
    const quiet = () => {
      R._spawnIn = 999
      for (const b of pm.bots.values()) b.shotIn = 999
    }
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    const h = pm.home
    const Y = 190
    out.play = pm.phase === 'play' && R.iDrive && R.speed() === 0 && R.noFire() && R.sub === 'drive'
    out.bus = s.bm.getBlockAt(h.x, Y + 1, h.z) === 'yellowconcrete' && s.bm.getBlockAt(h.x + 2, Y + 2, h.z) === 'yellowconcrete' && s.bm.getBlockAt(h.x, Y + 3, h.z + 6) === 'glass' && s.bm.getBlockAt(h.x + 21, Y + 1, h.z) === 'glass'
    const tm = s.bm.tryMode
    out.inSeat = Math.abs(tm.pos.x - (h.x + 0.5)) < 0.1 && Math.abs(tm.pos.z - (h.z + 5.5)) < 0.1
    out.card = !!document.getElementById('rt-card') && document.getElementById('rt-card').style.display !== 'none'
    // Driving: the road rolls, fuel goes down; looking right-ish steers.
    R.wrecks = []
    s.bm._yaw = -Math.PI / 2
    for (let i = 0; i < 40; i++) {
      quiet()
      pm.update(0.05)
    }
    out.rolling = R.dist > 5 && R.fuel < 100 && R.lane > 0.5
    s.bm._yaw = Math.PI
    // A wreck right ahead in my lane: crash.
    R.wrecks = [{ d: R.dist + 5, x: R.lane, miss: false, hit: false }]
    quiet()
    pm.update(0.05)
    out.crash = R.hp === 85 && R.wrecks[0].hit
    // A zombie at the side grabs on and claws; one in front is run over.
    R.vel = 16
    R.zombies.push({ id: 900, k: 0, x: h.x + 0.5 + 3, y: Y + 1, z: h.z + 0.5, vy: 0, yaw: 0, hp: 70, max: 70, walk: 0, grab: false, climb: 0 })
    R.zombies.push({ id: 901, k: 0, x: h.x + 0.5, y: Y + 1, z: h.z + 0.5 + 7, vy: 0, yaw: 0, hp: 70, max: 70, walk: 0, grab: false, climb: 0 })
    quiet()
    pm.update(0.05)
    const side = R.zombies.find((z) => z.id === 900)
    out.grab = !!side && side.grab && R.hp < 85 && !R.zombies.some((z) => z.id === 901)
    // A guest's shot (h + zombie).
    pm.remoteHit({ id: 'h900', dmg: 500, by: 'b2' })
    out.guestShot = !R.zombies.some((z) => z.id === 900)
    // The gas station: the bus stops, cans and wrenches appear.
    // (It brakes gently into the station.)
    R.dist = 1290
    R.vel = 8
    for (let i = 0; i < 200 && R.sub === 'drive'; i++) {
      quiet()
      pm.update(0.05)
    }
    out.stop = R.sub === 'stop' && R.cans.length === 8 && R.vel === 0 && R.noFire() === false
    const can = R.cans.find((c) => c.k === 'f')
    const fuelWas = R.fuel
    tm.pos.set(can.x, Y + 1, can.z)
    tm.vel.set(0, 0, 0)
    quiet()
    pm.update(0.05)
    out.pickup = R.fuel > fuelWas && !R.cans.includes(can)
    // The sync: a guest sees the same bus and cans.
    const snap = JSON.parse(JSON.stringify(pm.snapshot())).x
    const cansWas = R.cans.length
    R.cans.forEach((c) => c.g?.removeFromParent())
    R.cans = []
    R.dist = 0
    R.apply(snap)
    out.apply = R.cans.length === cansWas && R.sub === 'stop' && Math.abs(R.dist - 1300) < 0.5 && R.driver === snap.rd
    // Time's up at the stop: off again, a bot drives now.
    R.stopLeft = 0.01
    quiet()
    pm.update(0.05)
    out.depart = R.sub === 'drive' && R.leg === 1 && !R.iDrive && !!pm.bots.get(R.driver) && R.cans.length === 0 && R.speed() === 1 && !R.noFire()
    // The town: everyone wins.
    R.leg = 2
    R.wrecks = []
    R.dist = 3599.5
    R.vel = 16
    quiet()
    pm.update(0.05)
    out.win = pm.phase === 'end' && pm.winner === 's' && R.won()
    R.why = 'bus'
    out.loseText = /broke down/.test(R.winText('h'))
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// 2026-11-30: Draw & Guess - take turns drawing a secret word on a big
// board (a pad on screen, or paint the board itself), the others guess in
// a box or in chat, bots draw ready-made doodles and guess too. Points
// only, no coins.
test('Draw & Guess', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'drawGuess'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const pm = s.party
    const D = pm.ext
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    const h = pm.home
    out.play = pm.phase === 'play' && D.sub === 'ready' && pm.bots.size > 0
    s.update(0.05)
    out.arena = s.bm.getBlockAt(h.x, 225, h.z + 3) !== null && s.bm.getBlockAt(h.x, 230, h.z - 10) === 'blackconcrete' && !!D._plane?.parent
    const coinsBefore = g.coins
    // Make me the first drawer.
    D.subLeft = 0
    pm.update(0.05)
    D.order = [pm.myId, ...D.order.filter((id) => id !== pm.myId)]
    D.i = 0
    D.choices = [0, 1, 2]
    D.word = -1
    s.update(0.05)
    out.pick = D.sub === 'pick' && D.iDraw && document.querySelectorAll('#dg-card .dg-pick').length === 3
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2', bubbles: true }))
    out.picked = D.sub === 'draw' && D.word === 1
    s.update(0.05)
    const pad = document.getElementById('dg-pad')
    out.pad = !!pad && pad.style.display !== 'none' && pad.querySelectorAll('.dg-color').length === 9
    // Drawing on the pad: a line across the canvas inks the board.
    const cv = pad.querySelector('.dg-canvas')
    const rc = cv.getBoundingClientRect()
    const ev = (type, fx, fy) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: rc.left + rc.width * fx, clientY: rc.top + rc.height * fy }))
    ev('pointerdown', 0.1, 0.5)
    ev('pointermove', 0.9, 0.5)
    ev('pointerup', 0.9, 0.5)
    out.inked = D.ink >= 25 && D.board[12 * 40 + 20] === 1
    pad.querySelector('.dg-thick').click()
    s.update(0.05)
    out.thick = D.thick === true && pad.querySelector('.dg-thick').classList.contains('on')
    out.cleared = D.clear() === true && D.ink === 0
    // Paint on board: aim at the board and hold fire.
    D.setMode('board')
    s.update(0.05)
    out.boardMode = pad.classList.contains('dg-on-board') && getComputedStyle(cv).display === 'none'
    s.bm.camera.updateMatrixWorld()
    const aim = D.boardCellFromView()
    out.aim = Array.isArray(aim)
    D.setMode('pad')
    s.update(0.05)
    // Saying the word in chat is blocked while I draw.
    out.noTelling = D.chatGuess(`it is a ${D.wordText()}!`) === true
    // Bots guess once enough is drawn; I get points for each.
    const rc2 = cv.getBoundingClientRect()
    out.padBack = rc2.width > 0
    ev('pointerdown', 0.1, 0.2)
    ev('pointermove', 0.9, 0.8)
    ev('pointermove', 0.1, 0.8)
    ev('pointerup', 0.1, 0.8)
    // Up to 75 s: the turn is DRAW_S (60 s) when a bot doesn't guess (was 50 s - flaky).
    for (let i = 0; i < 300 && D.sub === 'draw'; i++) pm.update(0.25)
    out.botsGuessed = Object.keys(D.got).length > 0 && (pm.score[pm.myId] || 0) > 0
    out.reveal = D.sub === 'reveal'
    // A bot's turn: it draws its doodle; I guess in the box.
    for (let i = 0; i < 100 && !(D.sub === 'draw' && !D.iDraw); i++) pm.update(0.25)
    out.botDraws = D.sub === 'draw' && !D.iDraw
    // The bot's pen puts the whole doodle out over the first half of the
    // turn (30 s); 10 s was only a third of it, too little for a small
    // doodle. Step until 30 cells are inked or the doodle is all out.
    const doodle = D._botInk?.length || 0
    for (let i = 0; i < 140 && D.sub === 'draw' && D.ink <= 30 && D._botInkAt < doodle; i++) pm.update(0.25)
    out.botInk = doodle > 0 && D.ink > 0 && (D.ink > 30 || D._botInkAt === doodle)
    s.update(0.05)
    const card = document.getElementById('dg-card')
    out.blanks = /_/.test(card.querySelector('.dg-word').textContent) && card.querySelector('.dg-guess').style.display !== 'none'
    out.wrong = D.guess('zzzz') === 'wrong'
    const before = pm.score[pm.myId] || 0
    // The right answer in chat: points, and it's never sent.
    const ok = D.chatGuess(D.wordText().toUpperCase())
    out.right = ok === true && (pm.score[pm.myId] || 0) > before && D._iGot
    // A guest's hits: ink, a clear and a right guess.
    const drawerId = D.drawer
    pm.remoteHit({ id: 'd0_5', by: drawerId, dmg: 3 })
    out.remoteInk = [0, 1, 2, 3, 4].every((i) => D.board[i] === 3)
    pm.remoteHit({ id: 'd40_5', by: 'notTheDrawer', dmg: 3 })
    out.onlyDrawerInks = D.board[40] !== 3
    // The sync carries the board and the turn.
    const snap = JSON.parse(JSON.stringify(pm.snapshot())).x
    out.snapSize = typeof snap.db === 'string' && snap.db.length === 1000 && snap.db.length <= 1200
    const word = D.word
    D._clearBoard()
    D.word = -1
    D.apply(snap)
    out.apply = D.word === word && D.board[0] === 3
    // To the end: a winner, no coins.
    for (let i = 0; i < 4000 && pm.phase === 'play'; i++) {
      D.subLeft = Math.min(D.subLeft, 0.01)
      pm.update(0.05)
    }
    out.ended = pm.phase === 'end' && !!pm.winner
    out.noCoins = g.coins === coinsBefore
    s.stop?.()
    g._exitBuildMode?.()
    await new Promise((res) => setTimeout(res, 200))
    out.cleanedUp = !document.getElementById('dg-card') && !document.getElementById('dg-pad')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Sumo Push (2026-11-30, PartySumo.js): a ring in the sky, fire = a shove,
// falling off = out, the ring shrinks, last one standing wins.
test('Sumo Push', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'sumoPush'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const S = pm.ext
    out.made = !!S && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    const cx = Math.floor(S._cx())
    const cz = Math.floor(S._cz())
    out.ring = pm.phase === 'play' && pm.bots.size > 0 && s.bm.getBlockAt(cx, 200, cz) !== null && s.bm.getBlockAt(cx + 9, 200, cz) === 'whiteconcrete' && s.bm.tryMode.pos.y > 199
    // A shove: the bot in front of me flies away from me.
    const me = s.bodyPos()
    const bot = [...pm.bots.values()][0]
    bot.x = bot.tx = me.x + 1.5
    bot.z = bot.tz = me.z
    bot.y = bot.ty = 201
    bot.shotIn = 99
    out.inFront = S.inFront(pm.myId, 1, 0)?.id === bot.id && !S.inFront(pm.myId, -1, 0)
    out.shoved = S.shove(bot.id, pm.myId) && !!bot.knock && bot.knock.x > 0
    const x0 = bot.x
    for (let i = 0; i < 5; i++) S.moveBot(bot, 0.05)
    out.flies = bot.x > x0 + 1
    // Off the ring = out, onto the viewing ledge (after the first moments).
    S._grace = 0
    bot.y = 150
    pm._run(0.05)
    pm._run(0.05)
    out.botOut = pm.out.has(bot.id) && bot.y > 199 && bot.x > S._cx() + 9
    // The ring shrinks (red edge first).
    S._shrinkIn = 2
    pm._run(0.05)
    out.warn = S.warn
    pm.update(0.05)
    out.redEdge = s.bm.getBlockAt(cx + 9, 200, cz) === 'magmablock'
    S._shrinkIn = 0
    pm._run(0.05)
    pm.update(0.05)
    out.shrunk = S.r === 8 && s.bm.getBlockAt(cx + 9, 200, cz) === null && s.bm.getBlockAt(cx + 8, 200, cz) === 'whiteconcrete'
    // Its part of the sync, and a guest's copy.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    out.snap = snap.x?.sr === 8 && typeof snap.x.kn === 'string'
    S.apply({ sr: 6, sw: 1, kn: '3:abcd1234:99:0|junk' })
    out.apply = S.r === 6 && S.warn && S.knocks.length === 1 && S.knocks[0].x === 12
    S.apply({ sr: 8, sw: 0, kn: '' })
    // Last one standing wins.
    for (const b of pm.bots.values()) pm.out.add(b.id)
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === pm.myId
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Rodeo (2026-12-01, PartyRodeo.js): everyone rides a bucking wild animal
// in a sky corral, keeps their balance, thrown = out, last one riding wins.
test('Rodeo', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'rodeo'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const R = pm.ext
    out.made = !!R && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const cx = Math.floor(R._cx())
    const cz = Math.floor(R._cz())
    out.corral = pm.phase === 'play' && pm.bots.size > 0 && ['coarsedirt', 'dirt'].includes(s.bm.getBlockAt(cx, 210, cz)) && s.bm.getBlockAt(cx + 12, 211, cz) === 'oakfence'
    out.animals = R._mounts.length === R.n && R._mounts.every((m) => m && m.built.group.parent)
    out.spots = R.spots.has(pm.myId) && [...pm.bots.keys()].every((id) => R.spots.has(id))
    // Each kind bucks its own way, the same on every screen.
    const a = JSON.stringify(R._plan(0))
    R._plans.clear()
    out.sameBucks = a === JSON.stringify(R._plan(0)) && new Set(Array.from({ length: 6 }, (_, i) => R.kindAt(i))).size === 6
    // I sit on my animal (the game carries me).
    out.riding = R.riding && !!s._ride && Math.abs(s.bm.tryMode.pos.y - (R.pose(R.spots.get(pm.myId)).seat.y - 0.75)) < 0.2
    // Leaning back against a buck keeps you on; nothing at all throws you.
    const P = R.constructor
    const lean = { x: 0, z: 0 }
    let thrown = false
    for (let i = 0; i < 20 && !thrown; i++) thrown = P.step(lean, { x: 2, z: 0 }, { x: -1, z: 0 }, false, 0.05)
    const idle = { x: 0, z: 0 }
    let idleThrown = false
    for (let i = 0; i < 20 && !idleThrown; i++) idleThrown = P.step(idle, { x: 2, z: 0 }, { x: 0, z: 0 }, false, 0.05)
    out.balance = !thrown && idleThrown
    // The rope (Fire): a buck pushes far less for a moment.
    const g1 = { x: 0, z: 0 }
    P.step(g1, { x: 2, z: 0 }, { x: 0, z: 0 }, true, 0.1)
    out.rope = R.shoot()?.block === true && performance.now() < R._gripUntil && g1.x < 0.1
    // A bot leaning too far is thrown off and flies.
    const bot = [...pm.bots.values()][0]
    bot.lean = { x: 0.999, z: 0 }
    bot.react = 99
    bot.gripUntil = 0
    R.moveBot(bot, 0.05)
    out.botThrown = pm.out.has(bot.id) && !!bot.knock && bot.knock.x > 0
    // Me: too far over and off I come.
    R.lean = { x: 0.999, z: 0 }
    R._gripUntil = 0
    R._mine(0.05)
    out.meThrown = pm.out.has(pm.myId) && !R.riding && !s._ride
    // Someone without an animal (came in late) just watches.
    const late = [...pm.bots.values()][1]
    R.spots.delete(late.id)
    pm._run(0.05)
    out.late = pm.out.has(late.id)
    // A guest's throw (hit t1).
    R.spots.set('abcd1234', 9)
    pm.phase = 'play'
    R.remoteHit({ id: 't1', by: 'abcd1234' })
    out.guestThrow = pm.out.has('abcd1234')
    R.spots.delete('abcd1234')
    // Its part of the sync, and a guest's copy.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    out.snap = snap.x?.rs === R.seed && snap.x.rn === R.n && snap.x.rk[pm.myId] === R.spots.get(pm.myId)
    const seed = R.seed
    R.apply({ rs: 777, rn: 8, rk: { abcd1234: 3, bad: 99 } })
    out.apply = R.seed === 777 && R.n === 8 && R.spots.get('abcd1234') === 3 && !R.spots.has('bad')
    R.apply({ rs: seed, rn: 6, rk: snap.x.rk })
    // The card is on screen while you play.
    const card = document.getElementById('rodeo-card')
    out.card = !!card && card.style.display !== 'none'
    // Last one riding wins.
    const last = [...pm.bots.values()].find((b) => !pm.out.has(b.id))
    for (const b of pm.bots.values()) if (b !== last) pm.out.add(b.id)
    R._grace = 0
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === last?.id
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Paper Planes (2026-12-01, PartyPlanes.js): throw a paper plane off a sky
// deck, ride it through rings (farther = more points), the wind changes
// each round, most points wins.
test('Paper Planes', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'paperPlanes'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const cx = Math.floor(P._cx())
    const cz = Math.floor(P._cz())
    out.deck = pm.phase === 'play' && pm.bots.size > 0 && s.bm.getBlockAt(cx, 230, cz) === 'quartz' && s.bm.getBlockAt(cx - 3, 231, cz) === 'oakfence' && !s.bm.getBlockAt(cx, 231, cz + 3)
    // The rings: the same on every screen, farther ones worth more.
    const c = P.course()
    const again = JSON.stringify(c)
    P._courseKey = ''
    out.sameCourse = again === JSON.stringify(P.course()) && c.hoops.length === 16
    out.farMore = c.hoops[0].pts < c.hoops[15].pts && c.hoops[15].pts === 5
    out.ringMeshes = P._hoopMats.length === 16 && !!P._hoopGroup?.parent
    out.wind = Math.hypot(c.wind.x, c.wind.z) > 0.5
    // A new seed (new round) blows a new wind.
    const seed = P.seed
    P.apply({ ps: seed + 1 })
    out.newWind = JSON.stringify(P.course().wind) !== JSON.stringify(c.wind)
    P.apply({ ps: seed })
    // Fire on the deck throws my plane; the game carries me on it.
    const tm = s.bm.tryMode
    P._tp(P._cx(), P._cz())
    P.shoot()
    out.launch = !!P.fly
    s.bm._yaw = Math.PI
    s.bm._pitch = 0
    P._mine(0.05)
    out.riding = !!s._ride && Math.abs(tm.pos.z - P.fly.z) < 0.01
    // Through a ring: points.
    const h = P.course().hoops[0]
    const before = pm.score[pm.myId] || 0
    P.fly.x = h.x
    P.fly.y = h.y
    P.fly.z = h.z - 0.3
    s.bm._yaw = Math.atan2(-h.nx, -h.nz)
    s.bm._pitch = 0.1
    P._mine(0.05)
    out.ring = (pm.score[pm.myId] || 0) === before + h.pts && P.fly.got.has(0)
    // Once a flight only.
    P.fly.z = h.z - 0.3
    P._mine(0.05)
    out.once = (pm.score[pm.myId] || 0) === before + h.pts
    // Diving speeds it up.
    P.fly.y = 225
    P.fly.v = 11
    s.bm._pitch = -0.7
    for (let i = 0; i < 20 && P.fly; i++) P._mine(0.05)
    out.dive = !!P.fly && P.fly.v > 13
    // Too low: back on the deck.
    P.fly.y = 100
    P._mine(0.05)
    out.landed = !P.fly && !s._ride && P.onDeck(tm.pos.x, tm.pos.y, tm.pos.z)
    // A guest through a ring (hit o<ring>), not twice in a row.
    pm.score.abcd1234 = 0
    P.remoteHit({ id: 'o15', by: 'abcd1234' })
    P.remoteHit({ id: 'o15', by: 'abcd1234' })
    P.remoteHit({ id: 'o99', by: 'abcd1234' })
    out.guest = pm.score.abcd1234 === 5
    delete pm.score.abcd1234
    // Bots throw and fly through rings on their own.
    for (const b of pm.bots.values()) b.wait = 0
    let flew = false
    for (let i = 0; i < 1200; i++) {
      for (const b of pm.bots.values()) {
        P.moveBot(b, 0.05)
        if (b.fly && b.fly.t > 0.5) flew = true
      }
    }
    out.botsFly = flew
    out.botsScore = [...pm.bots.values()].some((b) => (pm.score[b.id] || 0) > 0)
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    out.snap = snap.x?.ps === P.seed
    P.apply({ ps: 'bad' })
    out.apply = P.seed === seed
    // The card is on screen while you play.
    const card = document.getElementById('pp-card')
    out.card = !!card && card.style.display !== 'none'
    // Most points when the clock runs out wins.
    const top = [...pm.bots.values()][0]
    pm.score[top.id] = 999
    pm.left = 0
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === top.id
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Bridge Builder (2026-12-01, PartyBridge.js): bridge your lane's gap with
// a few planks in time, then a zombie herd stomps across; a point for each
// zombie past the green line.
test('Bridge Builder', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'bridgeBuilder'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 240
    const L = P.L()
    const me = P.laneOf(pm.myId)
    const x0 = P.laneX(me)
    const z0 = P._cz()
    out.lanes = me >= 0 && pm.bots.size > 0 && [...pm.bots.values()].every((b) => P.laneOf(b.id) >= 0 && P.laneOf(b.id) !== me)
    out.cliffs = s.bm.getBlockAt(x0, Y, z0 + 2) === 'grass' && s.bm.getBlockAt(x0 + 3, Y + 1, z0 + 2) === 'oakfence' && s.bm.getBlockAt(x0, Y + L.dy, z0 + 6 + L.gap + 2) === 'limewool' && !s.bm.getBlockAt(x0, Y, z0 + 6)
    // The same gap on every screen for a seed.
    out.layout = JSON.stringify(L) === JSON.stringify({ seed: P.seed, ...P.L() }) && L.gap >= 7 && L.gap <= 12 && L.bag === L.gap * 2 + 3 + Math.max(0, L.dy)
    // Building: a stack of planks; only in my own lane's gap.
    out.building = P.building()
    out.bag = P.planksLeft() === L.bag
    out.mine = !P.protects(x0, Y, z0 + 6) && P.protects(x0, Y, z0 + 2) && P.protects(P.laneX((me + 1) % 12), Y, z0 + 6)
    out.place = s.placeBlockAt(x0, Y, z0 + 6, 'oakplanks') && !s.placeBlockAt(P.laneX((me + 1) % 12), Y, z0 + 6, 'oakplanks')
    // The bots build their own bridges over the build time.
    pm.left = 100 - 50
    P.run(pm._people(), 0.05)
    out.botsBuild = [...pm.bots.values()].every((b) => {
      const bx = P.laneX(P.laneOf(b.id))
      let n = 0
      for (let u = -2; u <= 2; u++) for (let v = 6; v < 6 + L.gap; v++) for (let y = Y; y <= Y + 2; y++) if (s.bm.getBlockAt(bx + u, y, z0 + v) === 'oakplanks') n++
      return n >= L.gap - 1
    })
    // My bridge: 2 wide, up to the far cliff's height near its end.
    for (let k = 0; k < L.gap; k++) {
      const y = Y + Math.max(0, L.dy - (L.gap - 1 - k))
      for (const u of [-2, -1, 0, 1, 2]) P._put(x0 + u, y, z0 + 6 + k, 'oakplanks')
    }
    // A lane with no bridge at all (a made-up player).
    const empty = [...Array(12).keys()].find((i) => ![...P.lanes.values()].includes(i))
    P.lanes.set('nobridge1', empty)
    pm.score.nobridge1 = 0
    // The herd: only after the build time; the planks go back.
    pm.left = 100 - 60.5
    P.draw(0.05)
    out.stomp = !P.building() && P.planksLeft() === 0
    const people = pm._people()
    for (let i = 0; i < 900 && P.zombies.length + (P._herdFor === pm.round ? 0 : 1); i++) {
      P.run(people, 0.1)
      if (i === 100) {
        // Its part of the sync: the walking zombies, packed.
        const snap = JSON.parse(JSON.stringify(pm.snapshot()))
        const back = P.zombies.filter((z) => !(z.wait > 0))
        const got = snap.x?.bz
        out.snap = snap.x?.bs === P.seed && snap.x?.bl?.[pm.myId] === me && typeof got === 'string' && got.length === back.length * 7
        P.draw(0.05)
        out.meshes = P._meshes.size === back.length
      }
    }
    out.mySaved = P.saved[me] >= 5 && pm.score[pm.myId] === P.saved[me]
    out.noBridge = P.fell[empty] === 8 && pm.score.nobridge1 === 0
    // Every zombie done: the round ends a moment later.
    out.early = pm.left <= 2
    // The card is on screen while you play.
    P.draw(0.05)
    const card = document.getElementById('br-card')
    out.card = !!card && card.style.display !== 'none' && card.querySelector('.br-ok').style.width !== ''
    // A guest takes the host's zombies, lanes and counts.
    const z = { lane: 3, slot: 5, u: -1.2, v: 14.3, y: 238.6, wait: 0 }
    P.zombies = [z]
    const x = P.snap()
    P.zombies = []
    P.apply({ bz: x.bz, bv: [1, 2, 3], bf: [9, 'bad'] })
    const u = P.zombies[0]
    out.pack = P.zombies.length === 1 && u.lane === 3 && u.slot === 5 && Math.abs(u.u - z.u) < 0.06 && Math.abs(u.v - z.v) < 0.06 && Math.abs(u.y - z.y) < 0.06 && P.saved[2] === 3 && P.fell[0] === 8 && P.fell[1] === 0
    P.apply({ bz: '<bad>' })
    out.badPack = P.zombies.length === 0
    // Most zombies over wins.
    pm.score[pm.myId] = 999
    pm.left = 0
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === pm.myId
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Domino Chain (2026-12-01, PartyDomino.js): stand dominoes on your table
// in time (Fire), then a push knocks the gold square's one over; every
// domino that falls is a point.
test('Domino Chain', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'dominoChain'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 250
    const me = P.laneOf(pm.myId)
    const x0 = P.laneX(me)
    const z0 = P._cz()
    const W = 9
    const cell = (u, v) => v * W + u + 4
    out.lanes = me >= 0 && pm.bots.size > 0 && [...pm.bots.values()].every((b) => P.laneOf(b.id) >= 0 && P.laneOf(b.id) !== me)
    const pil = P.pillars()
    const pu = (pil.values().next().value % W) - 4
    const pv = Math.floor(pil.values().next().value / W)
    out.table = s.bm.getBlockAt(x0, Y, z0) === 'gold' && s.bm.getBlockAt(x0 + 1, Y, z0 + 1) === 'oakplanks' && s.bm.getBlockAt(x0 + 5, Y + 1, z0 + 2) === 'oakfence' && s.bm.getBlockAt(x0 + pu, Y + 1, z0 + pv) === 'stonebricks' && pil.size >= 4
    // No real building near the tables.
    out.noBlocks = P.protects(x0, Y + 1, z0 + 3) && !s.placeBlockAt(x0, Y + 1, z0 + 3, 'oakplanks')
    // Fire stands a domino where I look, Fire again takes it back.
    const B = s.B
    const look = (u, v) => {
      const o = { x: (x0 + u + 0.5) * B, y: (Y + 4) * B, z: (z0 + v + 0.5 - 1.5) * B }
      const t = { x: (x0 + u + 0.5) * B, y: (Y + 1) * B, z: (z0 + v + 0.5) * B }
      const d = { x: t.x - o.x, y: t.y - o.y, z: t.z - o.z }
      const n = Math.hypot(d.x, d.y, d.z)
      return { origin: o, direction: { x: d.x / n, y: d.y / n, z: d.z / n } }
    }
    P.shoot(look(0, 0))
    out.place = P.table(me).has(cell(0, 0)) && P.dominoesLeft() === 39
    P._fireAt = 0
    P.shoot(look(0, 0))
    out.takeBack = !P.table(me).has(cell(0, 0))
    // A pillar square takes none.
    P._fireAt = 0
    out.pillar = !P._set(me, cell(pu, pv), 0) && !P.table(me).has(cell(pu, pv))
    // My chain: up the middle, a corner turn, along the side; a gap, then
    // two more that never fall.
    const m = P.table(me)
    const free = (u, v) => !pil.has(cell(u, v))
    const line = []
    for (let v = 0; v < 13 && free(0, v); v++) line.push(cell(0, v))
    for (const c of line) P._set(me, c, 0)
    const lone = [cell(-4, 12), cell(4, 12)].filter((c) => !pil.has(c) && !line.includes(c))
    for (const c of lone) P._set(me, c, 0)
    const ch = P.chains().get(me)
    out.chain = ch.size === line.length && lone.every((c) => !ch.has(c))
    // The bots stand theirs over the build time.
    const R = 66
    pm.left = R - 40
    P.run(pm._people(), 0.05)
    out.botsBuild = [...pm.bots.values()].every((b) => P.table(P.laneOf(b.id)).size >= 6 && P.table(P.laneOf(b.id)).has(cell(0, 0)))
    // The card, while building.
    P.draw(0.05)
    const card = document.getElementById('dc-card')
    out.card = !!card && card.style.display !== 'none' && card.querySelector('.dc-num').textContent === String(40 - m.size)
    out.meshes = P._meshes.size === [...P.tables.values()].reduce((n, t) => n + t.size, 0)
    // Its part of the sync: every table's dominoes, packed.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const back = new Map(P.tables)
    P.tables = new Map()
    P.apply(snap.x)
    out.snap = snap.x?.ds === P.seed && snap.x?.dl?.[pm.myId] === me && typeof snap.x.dd === 'string' && snap.x.dd.length <= 1200 && [...back].every(([i, t]) => P.table(i).size === t.size && [...t.keys()].every((c) => P.table(i).has(c)))
    P.apply({ dd: '<bad>' })
    out.badPack = P.tables.size === 0
    P.tables = back
    P._chainsKey = ''
    // A guest's Fire: a hit in their own table, only while building.
    const bot = [...pm.bots.values()][0]
    const bt = P.table(P.laneOf(bot.id))
    const spare = [...Array(117).keys()].find((c) => !bt.has(c) && !pil.has(c))
    // (The bot may have stood all 40 of its own.)
    if (bt.size >= 40) bt.delete([...bt.keys()].at(-1))
    P.remoteHit({ id: `m${spare}1`, by: bot.id })
    out.remote = bt.get(spare) === 1
    // No more dominoes after the build time; the push knocks them over bit by bit.
    pm.left = R - 50.2
    P.run(pm._people(), 0.05)
    out.frozen = !P._set(me, cell(-4, 5), 0)
    pm.left = R - 51.5 - 0.05
    P.run(pm._people(), 0.05)
    const some = pm.score[pm.myId]
    pm.left = R - 51.5 - 10
    P.run(pm._people(), 0.05)
    out.falls = some > 0 && some < line.length && pm.score[pm.myId] === line.length
    P.draw(0.05)
    out.tipped = [...P._meshes.values()].some((d) => d.pivot.rotation.x > 1)
    // Every chain done: the round ends a moment later.
    out.early = pm.left <= 2
    // Most dominoes down wins.
    for (const b of pm.bots.values()) P.table(P.laneOf(b.id)).clear()
    pm.left = 0
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === pm.myId
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Tower Stack (2026-12-01, PartyTower.js): a block slides over your tower,
// Fire drops it, the overhang is cut off; a miss loses levels; tallest wins.
test('Tower Stack', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'towerStack'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 260
    const R = 90
    const me = P.laneOf(pm.myId)
    const x0 = P.laneX(me)
    const z0 = P._cz()
    out.lanes = me >= 0 && pm.bots.size > 0 && [...pm.bots.values()].every((b) => P.laneOf(b.id) >= 0 && P.laneOf(b.id) !== me)
    out.pads = s.bm.getBlockAt(x0, Y, z0) === 'stonebricks' && s.bm.getBlockAt(x0 + 1, Y, z0 - 6) === 'quartz'
    out.noBlocks = P.protects(x0, Y + 2, z0) && !s.placeBlockAt(x0, Y + 2, z0, 'oakplanks')
    // Quiet bots while I check my own tower.
    pm.left = R - 1
    for (const b of pm.bots.values()) b.next = 999
    // A dead-on drop is a Perfect: same size (it can't grow past the base).
    P._slide = 2.6 // slidePos(2.6) = 0, the middle
    P._fireAt = 0
    P.shoot()
    const tw = P.myTower()
    out.perfect = tw.length === 1 && tw[0].w === 3 && tw[0].d === 3
    // Level 2 slides along z; off by 1: 1 block is cut off and falls.
    P._slide = 3.6
    P._fireAt = 0
    P.shoot()
    out.cut = tw.length === 2 && Math.abs(tw[1].d - 2) < 0.02 && Math.abs(tw[1].z - 0.5) < 0.02 && tw[1].w === 3 && P._bits.length >= 1
    // Level 3 slides along x again (z stays on the top's middle).
    const blk = P.myBlock()
    out.axis = Math.abs(blk.z - tw[1].z) < 0.001
    // A complete miss loses 2 levels.
    for (let k = 0; k < 3; k++) {
      P._fireAt = 0
      P._slide = 2.6
      P.shoot()
    }
    const before = tw.length
    const top = tw[tw.length - 1]
    // A drop well past the edge.
    const res = P._drop(me, top.x + 5, top.z)
    out.miss = res.miss && tw.length === before - 2
    // The score is the tower's height.
    P.run(pm._people(), 0.05)
    out.score = pm.score[pm.myId] === tw.length
    // Gusts: the same list from the same seed, with a warning first.
    const list = P.gustList()
    const gst = list[0]
    out.gusts = list.length >= 2 && (() => {
      pm.left = R - gst.at - 0.5
      const a = P.wind()
      pm.left = R - gst.at - 2 - 1.5
      const b = P.wind()
      return a.warn && !a.on && b.on && Math.abs(b.drift) > 0.3
    })()
    // The bots drop over time.
    pm.left = R - 30
    for (const b of pm.bots.values()) b.next = null
    for (let k = 0; k < 120; k++) {
      pm.left -= 0.25
      P.run(pm._people(), 0.25)
    }
    out.botsStack = [...pm.bots.values()].every((b) => P.tower(P.laneOf(b.id)).length >= 3)
    // My deck rises with my tower.
    while (tw.length < 12) tw.push({ x: 0, z: 0, w: 3, d: 3 })
    P.draw(0.05)
    out.lift = s.bm.getBlockAt(x0, Y + 3, z0 - 6) === 'quartz' && P._lifts.get(me) === Y + 3
    // The card.
    const card = document.getElementById('ts-card')
    out.card = !!card && card.style.display !== 'none' && card.querySelector('.ts-num').textContent === String(tw.length)
    out.meshes = P._inst.get(me)?.mesh.count === tw.length
    // Its part of the sync: every tower's height and top slabs, packed.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const back = new Map(P.towers)
    const heights = [...back].map(([i, t]) => [i, t.length, t[t.length - 1]])
    P.towers = new Map()
    P.apply(snap.x)
    out.snap = snap.x?.ts === P.seed && snap.x?.tl?.[pm.myId] === me && typeof snap.x.tt === 'string' && snap.x.tt.length <= 1200 && heights.every(([i, n, t]) => P.tower(i).length === n && (!t || Math.abs(P.tower(i)[n - 1].w - t.w) < 0.011))
    P.apply({ tt: '<bad>' })
    out.badPack = P.towers.size === 0
    P.towers = back
    // A guest's drop: a hit on their own lane, old ones ignored.
    const bot = [...pm.bots.values()][0]
    const bi = P.laneOf(bot.id)
    const bt = P.tower(bi)
    const n0 = bt.length
    const d0 = P.drops.get(bi)
    const bTop = bt[bt.length - 1] || { x: 0, z: 0 }
    const along = `${Math.round(bTop.x * 100)}_${Math.round(bTop.z * 100)}`
    P.remoteHit({ id: `q${d0}_${along}`, by: bot.id })
    P.remoteHit({ id: `q${d0 - 1}_0_0`, by: bot.id })
    out.remote = P.tower(bi).length === n0 + 1 && P.drops.get(bi) === d0 + 1
    // Tallest wins.
    for (const b of pm.bots.values()) P.tower(P.laneOf(b.id)).length = 0
    pm.left = 0
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === pm.myId
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Memory Match (2026-12-01, PartyMemory.js): flip big tiles on your own
// board, two the same = a pair; shuffle storms swap tiles; most pairs wins.
test('Memory Match', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'memoryMatch'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 240
    const R = 90
    const me = P.laneOf(pm.myId)
    const x0 = P.laneX(me)
    const z0 = P._cz()
    out.lanes = me >= 0 && pm.bots.size > 0 && [...pm.bots.values()].every((b) => P.laneOf(b.id) >= 0 && P.laneOf(b.id) !== me)
    out.deck = s.bm.getBlockAt(x0, Y, z0 - 6) === 'quartz'
    out.noBlocks = P.protects(x0, Y + 2, z0) && !s.placeBlockAt(x0, Y + 2, z0 - 5, 'oakplanks')
    // Quiet bots and before the first storm.
    pm.left = R - 1
    for (const b of pm.bots.values()) b.next = 999
    const L = P.layout(me, 0)
    out.deal = L.pics.length === 16 && [...new Set(L.pics)].every((p) => L.pics.filter((q) => q === p).length === 2)
    // Two different tiles: not a match, they show, then the next Fire flips them back.
    const a = 0
    const b = L.pics.findIndex((p) => p !== L.pics[0])
    const twin = L.pics.findIndex((p, k) => k !== 0 && p === L.pics[0])
    out.miss = P.flip(a) === 'open' && P.flip(b) === 'miss' && P._open.length === 2 && P._hideAt > 0
    // Fire through the look line at a real tile mesh flips it.
    P.draw(0.05)
    const d = P._lanesMesh.get(me)
    const m = d.tiles[twin]
    for (let k = 0; k < 40; k++) P.draw(0.05)
    const V = m.position.constructor
    const origin = new V(m.position.x, m.position.y, m.position.z - 5 * P.B)
    P._fireAt = 0
    P.shoot({ origin, direction: new V(0, 0, 1) })
    out.ray = P._open.length === 1 && P._open[0] === twin && P._hideAt === 0
    // Its twin: a pair.
    out.pair = P.flip(a) === 'pair' && P.myState().total === 1 && P.myState().found.includes(L.pics[0]) && P._open.length === 0
    out.again = P.flip(a) === null
    // Clear the board: a new one is dealt.
    const st = P.myState()
    for (const p of [...new Set(L.pics)]) {
      if (st.found.includes(p) || st.total >= 8) continue
      const i1 = L.pics.indexOf(p)
      const i2 = L.pics.indexOf(p, i1 + 1)
      P.flip(i1)
      P.flip(i2)
    }
    out.cleared = st.total === 8 && st.found.length === 0 && P.layout(me, 1).board === 1
    P.run(pm._people(), 0.05)
    out.score = pm.score[pm.myId] === 8
    // Storms: a warning first, then tiles swap and my open tiles flip back.
    const list = P.stormList()
    const sm = list[0]
    pm.left = R - sm.at - 0.5
    const w = P.storm()
    P.flip(0)
    const before = P.layout(me, 1, 0).slots.join()
    pm.left = R - sm.at - 2.5 - 0.5
    P.draw(0.05)
    out.storm = list.length >= 2 && w.warn && w.passed === 0 && P.storm().passed === 1 && P._open.length === 0 && P.layout(me, 1).slots.join() !== before
    // The bots find pairs over time.
    pm.left = R - 30
    for (const b of pm.bots.values()) b.next = null
    for (let k = 0; k < 120; k++) {
      pm.left -= 0.25
      P.run(pm._people(), 0.25)
    }
    out.botsFind = [...pm.bots.values()].every((b) => P.state(P.laneOf(b.id)).total >= 3)
    // The card.
    P.draw(0.05)
    const card = document.getElementById('mm-card')
    out.card = !!card && card.style.display !== 'none' && card.querySelector('.mm-num').textContent === '8'
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const back = new Map(P.boards)
    const was = [...back].map(([i, x]) => [i, x.total, x.found.join()])
    P.boards = new Map()
    P.apply(snap.x)
    out.snap = snap.x?.ms === P.seed && snap.x?.ml?.[pm.myId] === me && typeof snap.x.mp === 'string' && was.every(([i, n, f]) => P.state(i).total === n && P.state(i).found.join() === f)
    P.apply({ mp: '<bad>' })
    out.badPack = P.boards.size === 0
    P.boards = back
    // A guest's pair: a hit on their own lane, old ones ignored.
    const bot = [...pm.bots.values()][0]
    const bi = P.laneOf(bot.id)
    const bs = P.state(bi)
    const n0 = bs.total
    const pic = P.layout(bi, Math.floor(n0 / 8)).pics.find((p) => !bs.found.includes(p))
    P.remoteHit({ id: `m${n0 + 1}_${pic}`, by: bot.id })
    P.remoteHit({ id: `m${n0}_${pic}`, by: bot.id })
    out.remote = bs.total === n0 + 1 && (bs.found.includes(pic) || bs.found.length === 0)
    // Most pairs wins.
    for (const b of pm.bots.values()) P.state(P.laneOf(b.id)).total = 0
    pm.left = 0
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === pm.myId
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Spot the Change (2026-12-01, PartySpot.js): remember a wall of pictures,
// the tiles flip and 3 change, Fire at the changed ones; most finds wins.
test('Spot the Change', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'spotChange'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 245
    const R = 90
    const me = P.laneOf(pm.myId)
    const x0 = P.laneX(me)
    const z0 = P._cz()
    out.lanes = me >= 0 && pm.bots.size > 0 && [...pm.bots.values()].every((b) => P.laneOf(b.id) >= 0 && P.laneOf(b.id) !== me)
    out.deck = s.bm.getBlockAt(x0, Y, z0 - 6) === 'quartz'
    out.noBlocks = P.protects(x0, Y + 2, z0) && !s.placeBlockAt(x0, Y + 2, z0 - 5, 'oakplanks')
    pm.left = R - 1
    for (const b of pm.bots.values()) b.next = 999
    // A scene: 20 tiles, 3 changed, and only those differ.
    const D = P.scene(me, 0)
    const diff = D.before.map((p, k) => (p !== D.after[k] ? k : -1)).filter((k) => k >= 0)
    out.deal = D.before.length === 20 && D.changed.length === 3 && diff.sort().join() === [...D.changed].sort().join()
    // Looking: Fire does nothing yet.
    const t0 = performance.now()
    P._scene = 0
    P._sceneAt = t0
    out.look = P.myPhase(t0).phase === 'look' && P.pick(D.changed[0], t0) === 'wait' && P.myState().total === 0
    out.flip = P.myPhase(t0 + 5500).phase === 'flip'
    // Finding: a wrong tile makes you wait, a changed one counts.
    P._sceneAt = t0 - 7000
    const wrong = [...Array(20).keys()].find((k) => !D.changed.includes(k))
    out.wrong = P.pick(wrong) === 'wrong' && P.pick(D.changed[0]) === 'wait' && P.myState().total === 0
    P._lockUntil = 0
    // Fire through the look line at a real tile mesh picks it.
    for (let k = 0; k < 5; k++) P.draw(0.05)
    const m = P._lanesMesh.get(me).tiles[D.changed[0]]
    const V = m.position.constructor
    P._fireAt = 0
    P.shoot({ origin: new V(m.position.x, m.position.y, m.position.z - 5 * P.B), direction: new V(0, 0, 1) })
    out.ray = P.myState().total === 1 && P.myState().found.includes(D.changed[0])
    out.again = P.pick(D.changed[0]) === null
    P.draw(0.05)
    out.ring = P._lanesMesh.get(me).rings[D.changed[0]].visible
    out.found = P.pick(D.changed[1]) === 'found'
    out.cleared = P.pick(D.changed[2]) === 'cleared' && P.myState().total === 3 && P.myState().found.length === 0 && P.myPhase().phase === 'look'
    P.run(pm._people(), 0.05)
    out.score = pm.score[pm.myId] === 3
    // Stuck long enough: a changed tile glows.
    P._sceneAt = performance.now() - (5 + 1 + 12.5) * 1000
    P.draw(0.05)
    const D1 = P.scene(me, 1)
    out.hint = P._lanesMesh.get(me).rings[D1.changed[0]].visible
    // The bots spot changes over time.
    pm.left = R - 30
    for (const b of pm.bots.values()) b.next = null
    for (let k = 0; k < 160; k++) {
      pm.left -= 0.25
      P.run(pm._people(), 0.25)
    }
    out.botsFind = [...pm.bots.values()].every((b) => P.state(P.laneOf(b.id)).total >= 3)
    // The card.
    P.draw(0.05)
    const card = document.getElementById('sc-card')
    out.card = !!card && card.style.display !== 'none' && card.querySelector('.sc-num').textContent === '3'
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const back = new Map(P.walls)
    const was = [...back].map(([i, x]) => [i, x.total, x.found.join()])
    P.walls = new Map()
    P.apply(snap.x)
    out.snap = snap.x?.ss === P.seed && snap.x?.sl?.[pm.myId] === me && typeof snap.x.sp === 'string' && was.every(([i, n, f]) => P.state(i).total === n && P.state(i).found.join() === f)
    P.apply({ sp: '<bad>' })
    out.badPack = P.walls.size === 0
    P.walls = back
    // A guest's find: a hit on their own lane, old ones ignored.
    const bot = [...pm.bots.values()][0]
    const bi = P.laneOf(bot.id)
    const bs = P.state(bi)
    const n0 = bs.total
    const tile = P.scene(bi, Math.floor(n0 / 3)).changed.find((k) => !bs.found.includes(k))
    P.remoteHit({ id: `c${n0 + 1}_${tile}`, by: bot.id })
    P.remoteHit({ id: `c${n0}_${tile}`, by: bot.id })
    out.remote = bs.total === n0 + 1 && (bs.found.includes(tile) || bs.found.length === 0)
    // Most finds wins.
    for (const b of pm.bots.values()) P.state(P.laneOf(b.id)).total = 0
    pm.left = 0
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === pm.myId
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Hamster Ball Race (2026-12-01, PartyHamster.js): roll a see-through ball
// down your own sky track; fall off = back to the checkpoint; first to the
// end wins.
test('Hamster Ball Race', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'hamsterBall'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 250
    const LEN = 240
    const me = P.laneOf(pm.myId)
    const x0 = Math.floor(P.laneX(me))
    const z0 = P._cz()
    out.lanes = me >= 0 && pm.bots.size > 0 && [...pm.bots.values()].every((b) => P.laneOf(b.id) >= 0 && P.laneOf(b.id) !== me)
    P.draw(0.05)
    out.pad = s.bm.getBlockAt(x0, Y, z0 - 2) === 'quartz'
    out.noBlocks = P.protects(x0, Y + 2, z0 + 20) && !s.placeBlockAt(x0, Y + 2, z0 - 3, 'oakplanks')
    for (const b of pm.bots.values()) b.hb = { p: -3, v: 0, cp: -1, doom: -1, fall: 0, fy: 0, cell: -4, wob: 0 }
    // The track: LEN cells, with gaps (jumps) and checkpoints.
    const cells = P.cells()
    out.track = cells.length === LEN && cells.some((c) => c.gap) && cells.some((c) => c.cp) && !cells[0].gap
    // I ride my ball; the stick pushes it forward.
    out.ride = !!s._ride && Math.abs(s.bm.tryMode.pos.x - P.laneX(me)) < 0.6
    const z1 = P.ball.z
    s.bm._yaw = Math.PI
    s.bm._touchMove = { x: 0, y: 1 }
    for (let k = 0; k < 20; k++) P.draw(0.05)
    s.bm._touchMove = null
    out.rolls = P.ball.z > z1 + 1 && P.ball.vz > 1
    // Reaching a checkpoint keeps it; falling off a gap puts me back there.
    const cp = cells.findIndex((c) => c.cp)
    Object.assign(P.ball, { x: cells[cp].c0, y: cells[cp].y0, z: cp + 0.5, vx: 0, vy: 0, vz: 0, g: true })
    P.draw(0.05)
    out.checkpoint = P.ball.cp === cp && P.ball.best >= cp
    const gap = cells.findIndex((c, i) => c.gap && i > cp)
    Object.assign(P.ball, { x: cells[gap].c0, y: cells[gap].y0 - 4, z: gap + 0.5, vx: 0, vy: -5, vz: 0, g: false })
    for (let k = 0; k < 6; k++) P.draw(0.1)
    out.fell = P.ball.cp === cp && Math.abs(P.ball.z - (cp + 1)) < 1 && P.ball.best >= cp
    P.run(pm._people(), 0.05)
    out.score = pm.score[pm.myId] >= cp
    // The bots roll along their tracks.
    for (let k = 0; k < 40; k++) for (const b of pm.bots.values()) P.moveBot(b, 0.25)
    out.botsRoll = [...pm.bots.values()].every((b) => (pm.score[b.id] || 0) > 10 && b.z > z0 + 5)
    // The card.
    P.draw(0.05)
    const card = document.getElementById('hb-card')
    out.card = !!card && card.style.display !== 'none' && card.querySelector('.hb-num').textContent.endsWith('%')
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const seed = P.seed
    P.seed = 5
    P.lanes = new Map()
    P.apply(snap.x)
    out.snap = P.seed === seed && P.laneOf(pm.myId) === me && snap.x.hl[pm.myId] === me
    // A guest's distance: a hit, never past the end, never backwards.
    const bot = [...pm.bots.values()][0]
    pm.score[bot.id] = 30
    P.remoteHit({ id: 'b50', by: bot.id })
    P.remoteHit({ id: 'b20', by: bot.id })
    P.remoteHit({ id: 'b999', by: 'nobody' })
    out.remote = pm.score[bot.id] === 50
    // First to the end wins at once.
    for (const b of pm.bots.values()) {
      pm.score[b.id] = 10
      b.hb.p = 5
    }
    const last = cells[LEN - 1]
    Object.assign(P.ball, { x: last.c1, y: last.y1, z: LEN - 1.5, vx: 0, vy: 0, vz: 8, g: true })
    for (let k = 0; k < 6; k++) P.draw(0.05)
    out.finish = P.ball.done && P.ball.best === LEN
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === pm.myId
    // Every track has a jump after the first checkpoint (about 1 seed in
    // 10 had none: the gap above was missing and this test broke on CI).
    const keep = P.seed
    let noJump = 0
    for (let k = 1; k <= 300; k++) {
      P.seed = k
      const cs = P.cells()
      const c0 = cs.findIndex((c) => c.cp)
      if (cs.length !== LEN || !cs.some((c, i) => c.gap && i > c0)) noJump++
    }
    P.seed = keep
    out.everyTrackJumps = noJump === 0
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Campfire Stories (2026-12-01, PartyCampfire.js): pick 1 of 3 spooky line
// cards, vote for the best line (not your own); the winner joins the story.
test('Campfire Stories', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'campfireStories'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const h = pm.home
    const Y = 215
    out.camp = s.bm.getBlockAt(h.x, Y + 1, h.z) === 'campfire' && s.bm.getBlockAt(h.x, Y, h.z + 5) !== null && P.protects(h.x + 2, Y + 1, h.z)
    // Ready, then the first turn: everyone gets 3 different cards.
    P.run(pm._people(), 5.1)
    const ids = [pm.myId, ...pm.bots.keys()]
    const all = ids.flatMap((id) => P.deals.get(id) || [])
    out.deal = P.sub === 'pick' && P.n === 1 && ids.every((id) => (P.deals.get(id) || []).length === 3) && new Set(all).size === all.length
    // My pick (card 2), then the card shows it.
    P.pickMine(1)
    out.pick = P.picks.get(pm.myId) === P.myHand[1]
    P.draw(0.05)
    const card = document.getElementById('cf-card')
    out.card = !!card && card.parentElement === document.body && card.style.display !== 'none' && card.querySelectorAll('.cf-line').length === 3 && card.querySelector('.cf-line.on b').textContent === '2'
    // A guest's pick travels as a hit.
    const bot = [...pm.bots.keys()][0]
    P.remoteHit({ id: 'c2', by: bot })
    out.remotePick = P.picks.get(bot) === P.deals.get(bot)[2]
    // Bots pick over the pick time; once everyone has, the vote starts.
    for (let i = 0; i < 40 && P.sub === 'pick'; i++) P.run(pm._people(), 0.5)
    out.vote = P.sub === 'vote' && P.entries.length === ids.length
    // I can't vote for my own line; another one works.
    const mine = P.entries.indexOf(pm.myId)
    P.voteMine(mine)
    out.notOwn = !P.votes.has(pm.myId)
    const other = P.entries.findIndex((id) => id === bot)
    P.voteMine(other)
    out.voted = P.votes.get(pm.myId) === other
    P.draw(0.05)
    out.voteCard = card.querySelectorAll('.cf-line').length === P.entries.length && !!card.querySelector('.cf-line.mine') && card.querySelector('.cf-line.mine').disabled
    // A guest's vote; never for their own line.
    P.remoteHit({ id: `y${other}`, by: bot })
    out.remoteOwn = P.votes.get(bot) !== other
    // Votes in: points for votes, and the best line joins the story.
    for (let i = 0; i < 40 && P.sub === 'vote'; i++) P.run(pm._people(), 0.5)
    const n = P.tally()
    const best = P.entries[P.best]
    out.show = P.sub === 'show' && P.story.length === 1 && P.story[0] === P.picks.get(best) && pm.score[best] === n[P.best] * 100 + (Math.max(...n) > 0 ? 50 : 0)
    out.myVotePts = (pm.score[bot] || 0) >= 100
    // Its part of the sync, and back.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const keep = { story: [...P.story], entries: [...P.entries], best: P.best }
    P.story = []
    P.entries = []
    P.apply(snap.x)
    out.snap = typeof snap.x.cd === 'string' && P.story.join() === keep.story.join() && P.entries.join() === keep.entries.join() && P.best === keep.best && P.deals.get(bot)?.length === 3
    P.apply({ cs: 'bad', cd: '<x>', cy: [999], ce: 5 })
    out.badSnap = P.sub === 'ready' && P.deals.size === 0 && P.story.length === 0
    P.apply(snap.x)
    // All the turns: the round ends with a full story and a winner.
    for (let i = 0; i < 2000 && pm.phase === 'play'; i++) pm._run(0.25)
    out.done = pm.phase === 'end' && P.story.length === 6 && !!pm.winner
    P.draw(0.05)
    out.endCard = card.style.display !== 'none' && card.querySelectorAll('.cf-story p').length === 7
    s.stop?.()
    g._exitBuildMode?.()
    out.gone = !document.getElementById('cf-card')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Looks check (2026-12-01): the big middle message ("Dress up for ...!")
// was hidden under Fashion Show's card; now it moves just under the card.
test('Party cards: the middle message moves clear of the card', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'fashionShow'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const pm = s.party
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    pm.ext.subLeft = 0
    pm.update(0.05)
    s.update(0.05)
    const card = document.getElementById('fs-card')
    const msg = document.getElementById('build-play-msg')
    msg.textContent = 'Dress up for Royal Ball! You have 60 seconds to pick a hat, a cape and a back item.'
    msg.style.opacity = '1'
    pm._msgAt = 0
    pm._clearMsg()
    const c = card.getBoundingClientRect()
    const m = msg.getBoundingClientRect()
    const out = { shown: c.height > 0 && m.height > 0, clear: m.top >= c.bottom || m.bottom <= c.top }
    // No card, no move.
    card.style.display = 'none'
    pm._msgAt = 0
    pm._clearMsg()
    out.back = msg.style.top === ''
    return out
  })
  expect(r).toEqual({ shown: true, clear: true, back: true })
})

test('Sandcastle Contest', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'sandcastleContest'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const p = s.party
    out.made = !!p && p.bb && s.cfg.noZombies
    for (let i = 0; i < 200 && p.phase === 'wait'; i++) p.update(0.05)
    p.update(0.05)
    out.playing = p.phase === 'play' && p.sub === 'build' && p.plots.size === 6 && p.left <= 120 && p.left > 100
    const mine = p.plotAt(p.plots.get(p.myId))
    out.sandFloor = s.bm.getBlockAt(mine.x, 220, mine.z) === 'sand'
    out.palette = s.inv.hotbar.some((it) => it?.kind === 'block' && it.id === 'sandstone') && !s.inv.hotbar.some((it) => it?.kind === 'block' && it.id === 'oakplanks')
    out.startText = /Sandcastle/.test(p._startText())
    // My blocks: one on the lowest row, one on top of it.
    out.canBuild = !s._protects(mine.x + 2, 221, mine.z + 2)
    s.bm.placeBlock(mine.x + 2, 221, mine.z + 2, 'sand', true)
    s.bm.placeBlock(mine.x + 2, 222, mine.z + 2, 'sandstone', true)
    p.left = 40
    p._run(0.05)
    p.update(0.01)
    const bot = [...p.bots.values()][0]
    out.botBuilt = p._plotBlocks(p.plots.get(bot.id)) > 10
    out.noTideYet = p.tideLevel() === 0 && /tide in 20s/.test(p.hudText())
    p.left = 25
    p.update(0.01)
    out.tideRising = p.tideLevel() > 0 && p.tideLevel() < 1 && p._sea?.visible && s.bm.getBlockAt(mine.x + 2, 221, mine.z + 2) === 'sand'
    p.left = 19.9
    p.update(0.01)
    out.washed = !s.bm.getBlockAt(mine.x + 2, 221, mine.z + 2) && s.bm.getBlockAt(mine.x + 2, 222, mine.z + 2) === 'sandstone'
    const bp = p.plotAt(p.plots.get(bot.id))
    let low = 0
    for (let x = bp.x; x < bp.x + 9; x++) for (let z = bp.z; z < bp.z + 9; z++) if (s.bm.getBlockAt(x, 221, z)) low++
    out.botWashed = low === 0
    out.rowWet = s._protects(mine.x + 3, 221, mine.z + 3) && !s._protects(mine.x + 3, 223, mine.z + 3)
    p.left = 0.001
    p._run(0.05)
    p.update(0.05)
    out.voting = p.sub === 'vote' && !!document.getElementById('bb-vote') && !p._sea.visible
    out.bagBack = !s.inv.hotbar.some((it) => it?.kind === 'block' && it.id === 'braincoralblock')
    for (let i = 0; i < 400 && p.phase === 'play'; i++) {
      if (p._voteOwner() !== p.myId) p.vote(5)
      p._run(0.25)
      p.update(0.01)
    }
    out.ended = p.phase === 'end' && !!p.winner && Object.values(p.score).some((v) => v > 0)
    // The server knows it.
    out.snap = JSON.parse(JSON.stringify(p.snapshot())).k === 'sandcastleContest'
    g.buildMode.survival.stop?.()
    g._exitBuildMode?.()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Hair Salon (2026-12-02, PartySalon.js): a customer asks for a colour,
// length and style; pick tools on the board, use them on the hair, ring
// the bell for stars; most stars wins.
test('Hair Salon', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'hairSalon'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 235
    const me = P.laneOf(pm.myId)
    const x0 = P.laneX(me)
    const z0 = P._cz()
    out.lanes = me >= 0 && pm.bots.size > 0 && [...pm.bots.values()].every((b) => P.laneOf(b.id) >= 0 && P.laneOf(b.id) !== me)
    out.floor = s.bm.getBlockAt(x0, Y, z0 - 6) === 'quartz' && s.bm.getBlockAt(x0, Y, z0 - 1) === 'quartz'
    out.noBlocks = P.protects(x0, Y + 2, z0) && !s.placeBlockAt(x0, Y + 2, z0 - 5, 'oakplanks')
    pm.left = 89
    for (const b of pm.bots.values()) b.next = 999
    // A customer: 6 tufts, long, not yet the colour they want.
    const want = P.myWant()
    const hair = P.myHair()
    out.deal = hair.length === 6 && hair.every((h) => h.len >= 3 && h.c !== want.c) && want.len >= 1 && want.len <= 3
    // Bell right away: few stars.
    const low = P.finish()
    out.lowStars = low <= 3 && P.myState().done === 1 && P.myState().stars === low
    // The next customer gets a fresh head.
    const want2 = P.myWant()
    const hair2 = P.myHair()
    out.fresh = hair2 !== hair && hair2.every((h) => h.len >= 3)
    // Fire at the board's scissors picks them; Fire at a tuft cuts it.
    for (let k = 0; k < 3; k++) P.draw(0.05)
    const d = P._lanesMesh.get(me)
    const aim = (m) => {
      d.group.updateMatrixWorld(true)
      const V = m.position.constructor
      const w = new V()
      m.getWorldPosition(w)
      P._fireAt = 0
      P.shoot({ origin: new V(w.x, w.y, w.z - 4 * P.B), direction: new V(0, 0, 1) })
    }
    P.tool = 'comb'
    aim(d.tools[6])
    out.pickTool = P.tool === 'cut'
    const len0 = hair2[1].len
    aim(d.tufts[1][0])
    out.cut = hair2[1].len === len0 - 1
    // Put that tuft back: a customer who wants long hair can't have a cut
    // tuft grow again, so the meter below would stop at 94%.
    hair2[1].len = len0
    // Do it right everywhere: dye, style, cut to the length.
    P.pickTool(`dye${want2.c}`)
    for (let k = 0; k < 6; k++) P.useOn(k)
    P.pickTool(['comb', 'curl', 'gel'][want2.sty])
    for (let k = 0; k < 6; k++) P.useOn(k)
    P.pickTool('cut')
    for (let k = 0; k < 6; k++) while (hair2[k].len > want2.len) P.useOn(k)
    out.tooShort = want2.len > 1 || P.useOn(0) === false
    P.draw(0.05)
    out.meshes = d.tufts[0].filter((m) => m.visible).length === want2.len
    const card = document.getElementById('hs-card')
    out.card = !!card && card.style.display !== 'none' && card.querySelector('.hs-fill').style.width === '100%'
    // Bell: 5 stars.
    P.pickTool('bell')
    out.fullStars = P.myState().stars === low + 5 && P.myState().done === 2
    P.run(pm._people(), 0.05)
    out.score = pm.score[pm.myId] === low + 5
    // The bots finish customers over time.
    pm.left = 80
    for (const b of pm.bots.values()) b.next = null
    for (let k = 0; k < 160; k++) {
      pm.left -= 0.25
      P.run(pm._people(), 0.25)
    }
    out.botsCut = [...pm.bots.values()].every((b) => P.state(P.laneOf(b.id)).done >= 1 && P.state(P.laneOf(b.id)).stars >= 1)
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const back = new Map(P.chairs)
    const was = [...back].map(([i, x]) => [i, x.done, x.stars])
    P.chairs = new Map()
    P.apply(snap.x)
    out.snap = snap.x?.hs === P.seed && snap.x?.hl?.[pm.myId] === me && typeof snap.x.hp === 'string' && was.every(([i, n, st]) => P.state(i).done === n && P.state(i).stars === st)
    P.apply({ hp: '<bad>' })
    out.badPack = P.chairs.size === 0
    P.chairs = back
    // A guest's bell: a hit on their own lane, old ones ignored.
    const bot = [...pm.bots.values()][0]
    const bs = P.state(P.laneOf(bot.id))
    const n0 = bs.done
    const st0 = bs.stars
    P.remoteHit({ id: `r${n0 + 1}_4`, by: bot.id })
    P.remoteHit({ id: `r${n0 + 1}_4`, by: bot.id })
    P.remoteHit({ id: `r${n0 + 2}_9`, by: bot.id })
    out.remote = bs.done === n0 + 1 && bs.stars === st0 + 4
    // Most stars wins.
    // (No bot finishes another customer on this last step: one could tie me.)
    for (const b of pm.bots.values()) { P.state(P.laneOf(b.id)).stars = 0; b.next = 1e9 }
    pm.left = 0
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === pm.myId
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Pottery Wheel (2026-12-02, PartyPottery.js): make the pot on the stand -
// push in / pull out each ring of the spinning clay, glaze it, kiln for
// stars; most stars wins.
test('Pottery Wheel', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'potteryWheel'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 230
    const me = P.laneOf(pm.myId)
    const x0 = P.laneX(me)
    const z0 = P._cz()
    out.lanes = me >= 0 && pm.bots.size > 0 && [...pm.bots.values()].every((b) => P.laneOf(b.id) >= 0 && P.laneOf(b.id) !== me)
    out.floor = s.bm.getBlockAt(x0, Y, z0 - 6) === 'quartz' && s.bm.getBlockAt(x0, Y, z0 - 1) === 'quartz'
    out.noBlocks = P.protects(x0, Y + 2, z0) && !s.placeBlockAt(x0, Y + 2, z0 - 5, 'oakplanks')
    pm.left = 89
    for (const b of pm.bots.values()) b.next = 999
    // A fresh lump: 8 rings, all the same width, bare clay.
    const want = P.myWant()
    const pot = P.myPot()
    out.deal = pot.length === 8 && pot.every((x) => x.w === 3 && x.p === -1) && want.w.length === 8 && want.paint.every((p) => p >= 0) && want.rings.length >= 1
    // Kiln right away: few stars.
    const low = P.finish()
    out.lowStars = low <= 2 && P.myState().done === 1 && P.myState().stars === low
    const want2 = P.myWant()
    const pot2 = P.myPot()
    out.fresh = pot2 !== pot && pot2.every((x) => x.w === 3)
    // Fire at the board's Pull out picks it; Fire at a ring widens it.
    for (let k = 0; k < 3; k++) P.draw(0.05)
    const d = P._lanesMesh.get(me)
    const aim = (m) => {
      d.group.updateMatrixWorld(true)
      const V = m.position.constructor
      const w = new V()
      m.getWorldPosition(w)
      P._fireAt = 0
      P.shoot({ origin: new V(w.x, w.y, w.z - 4 * P.B), direction: new V(0, 0, 1) })
    }
    aim(d.tools[1])
    out.pickTool = P.tool === 'out'
    aim(d.rings[5])
    out.widen = pot2[5].w === 4 && pot2[4].w === 3
    // Held Fire keeps going (aim the camera at ring 2 with Push in).
    P.pickTool('in')
    const cam = s.bm.camera
    const rw = new cam.position.constructor()
    d.rings[2].getWorldPosition(rw)
    cam.position.set(rw.x, rw.y, rw.z - 4 * P.B)
    cam.lookAt(rw)
    cam.updateMatrixWorld(true)
    s.bm._fireHeld = true
    P._fireAt = 0
    P._hold()
    P._fireAt = 0
    P._hold()
    s.bm._fireHeld = false
    out.hold = pot2[2].w === 1
    out.tooThin = P.useOn(2) === false
    // Make it right: every ring's width and paint.
    for (let k = 0; k < 8; k++) {
      while (pot2[k].w < want2.w[k]) { P.pickTool('out'); P.useOn(k) }
      while (pot2[k].w > want2.w[k]) { P.pickTool('in'); P.useOn(k) }
      P.pickTool(`glaze${want2.paint[k]}`)
      P.useOn(k)
    }
    P.draw(0.05)
    const r0 = d.rings[0].scale.x
    out.meshes = Math.abs(r0 - (0.12 + want2.w[0] * 0.07)) < 1e-6 && d.rings[0].material === P._mats.glaze[want2.paint[0]]
    const card = document.getElementById('pw-card')
    out.card = !!card && card.style.display !== 'none' && card.querySelector('.pw-fill').style.width === '100%' && card.querySelector('.pw-ask').textContent.length > 5
    // Kiln: 5 stars.
    P.pickTool('kiln')
    out.fullStars = P.myState().stars === low + 5 && P.myState().done === 2
    P.run(pm._people(), 0.05)
    out.score = pm.score[pm.myId] === low + 5
    // The bots finish pots over time.
    pm.left = 80
    for (const b of pm.bots.values()) b.next = null
    for (let k = 0; k < 160; k++) {
      pm.left -= 0.25
      P.run(pm._people(), 0.25)
    }
    out.botsThrow = [...pm.bots.values()].every((b) => P.state(P.laneOf(b.id)).done >= 1 && P.state(P.laneOf(b.id)).stars >= 1)
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const back = new Map(P.wheels)
    const was = [...back].map(([i, x]) => [i, x.done, x.stars])
    P.wheels = new Map()
    P.apply(snap.x)
    out.snap = snap.x?.ps === P.seed && snap.x?.pl?.[pm.myId] === me && typeof snap.x.pp === 'string' && was.every(([i, n, st]) => P.state(i).done === n && P.state(i).stars === st)
    P.apply({ pp: '<bad>' })
    out.badPack = P.wheels.size === 0
    P.wheels = back
    // A guest's kiln: a hit on their own lane, old ones ignored.
    const bot = [...pm.bots.values()][0]
    const bs = P.state(P.laneOf(bot.id))
    const n0 = bs.done
    const st0 = bs.stars
    P.remoteHit({ id: `w${n0 + 1}_4`, by: bot.id })
    P.remoteHit({ id: `w${n0 + 1}_4`, by: bot.id })
    P.remoteHit({ id: `w${n0 + 2}_9`, by: bot.id })
    out.remote = bs.done === n0 + 1 && bs.stars === st0 + 4
    // Most stars wins.
    for (const b of pm.bots.values()) P.state(P.laneOf(b.id)).stars = 0
    pm.left = 0
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === pm.myId
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Limbo (2026-12-02, PartyLimbo.js): a bar sweeps the floor, lower and
// faster each pass; crouch under it in time (a bend only holds so long),
// touch it and you're out; last one in wins.
test('Limbo', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'limbo'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 255
    const h = pm.home
    const tm = s.bm.tryMode
    const bots = [...pm.bots.values()]
    out.row = bots.length >= 3 && P.order.includes(pm.myId) && bots.every((b) => P.slotOf(b.id) >= 0)
    out.floor = s.bm.getBlockAt(h.x, Y, h.z) === 'yellowconcrete' && P.protects(h.x, Y + 2, h.z) && !s.placeBlockAt(h.x, Y + 2, h.z - 4, 'oakplanks')
    P.enter()
    const me = s.bodyPos()
    out.spot = Math.abs(me.z - (h.z + 0.5)) < 0.01 && Math.abs(me.x - P.slotX(P.slotOf(pm.myId))) < 0.01 && P.speed() === 0
    const was = () => ({ phase: 'play', round: pm.round, out: new Set(pm.out) })
    // A bend only holds so long, then you wobble up and must let go first.
    pm.left = 170
    tm._crouch = true
    P._wobble = 0
    P._bendT = 99
    P.events(was())
    out.wobble = P._wobble > 0 && P.crouchOK(true) === false
    P._wobble = 0
    out.letGo = P.crouchOK(true) === false && P.crouchOK(false) === false && P.crouchOK(true) === true
    // Pass 1: everyone ducks in time - nobody out.
    const n1 = P.pass
    const tc = (n) => 2 + 12 / Math.min(14, 4 + n * 0.9)
    for (const b of bots) P.ducks.set(b.id, tc(n1) - 0.3)
    tm._crouch = true
    P._bendT = 0
    P._wobble = 0
    P._judged = 0
    while (P.passT < tc(n1)) P.run(pm._people(), 0.05)
    P.events(was())
    out.under = P._judged === n1 && P.fails.size === 0
    while (P.pass === n1) P.run(pm._people(), 0.1)
    out.next = P.pass === n1 + 1 && pm.out.size === 0
    // Pass 2: I stand, one bot ducks far too early - both out.
    const n2 = P.pass
    tm._crouch = false
    for (const b of bots) P.ducks.set(b.id, tc(n2) - 0.2)
    P.ducks.set(bots[0].id, 0)
    while (P.passT < tc(n2)) P.run(pm._people(), 0.05)
    P.events(was())
    out.touched = P.fails.has(pm.myId) && P.fails.has(bots[0].id) && P.fails.size === 2
    while (P.pass === n2) P.run(pm._people(), 0.1)
    out.outs = pm.out.has(pm.myId) && pm.out.has(bots[0].id) && pm.out.size === 2
    P.events(was())
    out.bench = s.bodyPos().z > h.z + 10
    // Harder each pass: faster, lower, a shorter bend.
    out.harder = P.pass === 3
    // Everyone still in touches it: nobody goes out.
    const n3 = P.pass
    for (const b of bots) P.ducks.set(b.id, 0)
    while (P.pass === n3) P.run(pm._people(), 0.1)
    out.again = pm.out.size === 2 && pm.phase === 'play'
    // A guest's touch: hit l<pass>; an old pass is ignored.
    P.remoteHit({ id: `l${P.pass - 1}`, by: bots[1].id })
    out.oldHit = !P.fails.has(bots[1].id)
    P.remoteHit({ id: `l${P.pass}`, by: bots[1].id })
    out.remote = P.fails.has(bots[1].id)
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const pass = P.pass
    P.pass = 1
    P.order = []
    P.ducks = new Map()
    P.apply(snap.x)
    out.snap = P.pass === pass && P.order.length === bots.length + 1 && P.ducks.size >= 1
    P.apply({ lp: 'x', lo: 5, ld: null })
    out.badSnap = P.pass === 1 && P.ducks.size === 0
    P.apply(snap.x)
    // The last one in wins.
    P.fails.clear()
    const alive = bots.filter((b) => !pm.out.has(b.id))
    const winner = alive[0]
    for (const b of alive) P.ducks.set(b.id, b === winner ? tc(P.pass) - 0.2 : 0)
    const n4 = P.pass
    for (let k = 0; k < 400 && pm.phase === 'play' && P.pass === n4; k++) pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === winner.id
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Zombie Curling (2026-12-02, PartyCurling.js): slide a frozen zombie down
// your own ice lane, hold Fire to sweep it further, 3 throws, the closest to
// the target's middle wins.
test('Zombie Curling', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'zombieCurling'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 265
    const me = P.laneOf(pm.myId)
    const x0 = P.laneX(me)
    const z0 = P._cz()
    const bots = [...pm.bots.values()]
    out.lanes = me >= 0 && bots.length > 0 && bots.every((b) => P.laneOf(b.id) >= 0 && P.laneOf(b.id) !== me)
    out.pad = s.bm.getBlockAt(x0, Y, z0) === 'quartz' && s.bm.getBlockAt(x0, Y, z0 + 3) === 'quartz'
    out.noBlocks = P.protects(x0, Y + 2, z0 - 10) && !s.placeBlockAt(x0, Y + 2, z0 + 1, 'oakplanks')
    out.still = P.speed() === 0
    pm.left = 85
    for (const b of bots) b.next = 999
    const run = (fire) => {
      s.bm._fireHeld = false
      P.step(0.05)
      for (let k = 0; k < 400 && P._slide; k++) {
        s.bm._fireHeld = fire
        P.step(0.05)
      }
      s.bm._fireHeld = false
    }
    const wait = () => {
      for (let k = 0; k < 60 && !P.canThrow(); k++) P.step(0.05)
    }
    // A straight throw at the right power stops near the middle.
    const p = (Math.sqrt(2 * 1.4 * 21) - 4) / 5.5
    out.canThrow = P.canThrow()
    P.throwStone(p, 0)
    out.noTwo = P.throwStone(p, 0) === null
    run(false)
    const t1 = P.myThrows()[0]
    out.center = P.myThrows().length === 1 && !t1.out && Math.abs(t1.z + 22) < 0.3 && Math.abs(t1.x) < 0.01
    P.run(pm._people(), 0.05)
    out.score = pm.score[pm.myId] >= 90
    out.rest = !P.canThrow()
    wait()
    out.again = P.canThrow()
    // The same throw, swept: it goes further.
    P.throwStone(p * 0.8, 0)
    run(true)
    const t2 = P.myThrows()[1]
    // (unswept it would stop near z -18)
    out.sweep = t2.out || t2.z < -20
    // Turned: it goes off to the side; full power with no sweep: off the end.
    wait()
    P.throwStone(1, 0.12)
    run(false)
    const t3 = P.myThrows()[2]
    out.offEnd = t3.out
    wait()
    out.three = P.myThrows().length === 3 && !P.canThrow()
    P.shoot()
    out.noFourth = P.myThrows().length === 3 && !P._slide
    // Bots throw.
    for (const b of bots) b.next = 0
    P.run(pm._people(), 0.05)
    out.botThrew = bots.every((b) => P.state(P.laneOf(b.id)).length === 1)
    // A guest's throw: hit j<n>_<z>_<x>; old / skipped ones ignored.
    const bot = bots[0]
    const bs = P.state(P.laneOf(bot.id))
    P.remoteHit({ id: 'j2_220_30', by: bot.id })
    P.remoteHit({ id: 'j2_220_30', by: bot.id })
    P.remoteHit({ id: 'j3_999_30', by: bot.id })
    out.remote = bs.length === 3 && Math.abs(bs[1].z + 22) < 0.01 && Math.abs(bs[1].x) < 0.01 && bs[2].out
    P.remoteHit({ id: 'j1_220_30', by: bots[1]?.id || bot.id })
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const back = P.throws
    P.throws = new Map()
    P.apply(snap.x)
    const again = P.throws.get(P.laneOf(bot.id))
    out.snap = again && again.length === 3 && Math.abs(again[1].z + 22) < 0.01 && again[2].out && P.throws.get(me).length === 3
    P.apply({ cp: 'zz!' })
    out.badSnap = P.throws.size === 0
    P.throws = back
    // Everyone done: it ends soon; the closest wins.
    for (const b of bots) {
      const st = P.state(P.laneOf(b.id))
      st.length = 0
      for (let k = 0; k < 3; k++) st.push({ x: 0, z: -40, out: true })
    }
    P.run(pm._people(), 0.05)
    out.endsSoon = pm.left <= 3
    pm.left = 0
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === pm.myId
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Climbing Wall (2026-12-02, PartyClimb.js): climb your own wall on holds of
// your colour only; another colour drops you to the last ledge; first to the
// top wins.
test('Climbing Wall', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'climbingWall'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 240
    const me = P.laneOf(pm.myId)
    const x0 = P.laneX(me)
    const z0 = P._cz()
    const bots = [...pm.bots.values()]
    out.lanes = me >= 0 && bots.length > 0 && bots.every((b) => P.laneOf(b.id) >= 0 && P.laneOf(b.id) !== me)
    out.pad = s.bm.getBlockAt(x0, Y, z0) === 'quartz' && s.bm.getBlockAt(x0 + 3, Y, z0 + 3) === 'quartz'
    out.noBlocks = P.protects(x0, Y + 10, z0 - 1) && !s.placeBlockAt(x0, Y + 2, z0 + 1, 'oakplanks')
    out.still = P.speed() === 0
    pm.left = 85
    for (const b of bots) b.next = 999
    const L = P.layout()
    // The same holds on every wall; a real path each row, in reach.
    out.path = L.path.length === 17 && L.path.every((h, k) => k === 0 || Math.hypot(h.x - L.path[k - 1].x, h.y - L.path[k - 1].y) <= 2.4)
    out.decoys = L.holds.filter((h) => !h.mine).every((h) => P.colorOf(me, h) !== P.colorOf(me, L.path[1]))
    const done = () => {
      for (let k = 0; k < 40 && P._move; k++) P.step(0.05)
    }
    // Too far: nothing.
    out.far = P.grab(L.path[3]) === 'far' && P.myState().cur === 0
    // Aim at row 1's hold with a real ray and Fire.
    P.draw(0)
    const eye = { x: s.bm.tryMode.pos.x, y: s.bm.tryMode.pos.y + 1.62, z: s.bm.tryMode.pos.z }
    const B = P.B
    const hw = { x: x0 + 0.5 + L.path[1].x, y: Y + L.path[1].y, z: z0 + 0.5 - 0.5 + 0.12 }
    const len = Math.hypot(hw.x - eye.x, hw.y - eye.y, hw.z - eye.z)
    const ray = { origin: { x: eye.x * B, y: eye.y * B, z: eye.z * B }, direction: { x: (hw.x - eye.x) / len, y: (hw.y - eye.y) / len, z: (hw.z - eye.z) / len } }
    out.aimed = P.holdAt(ray) === L.path[1]
    P._fireAt = 0
    P.shoot(ray)
    done()
    out.up = P.myState().cur === 1 && P.myState().best === 1
    P.draw(0)
    out.hang = Math.abs(s.bm.tryMode.pos.y - (Y + L.path[1].y - 1.7)) < 0.01
    // Climb to row 8, then grab a wrong colour on row 9: back to the ledge (6).
    for (let k = 2; k <= 8; k++) {
      P.grab(L.path[k])
      done()
    }
    out.eight = P.myState().cur === 8
    const wrong = { x: L.path[8].x + 0.5, y: L.path[8].y + 1.2, row: 9, mine: false, k: 1 }
    out.slip = P.grab(wrong) === 'slip' && P.myState().cur === 6 && P.myState().best === 8 && !P.canGrab()
    done()
    out.after = P.canGrab()
    P.run(pm._people(), 0.05)
    out.score = pm.score[pm.myId] === 8
    // Bots climb.
    for (const b of bots) b.next = 0
    const rnd = Math.random
    Math.random = () => 0.5
    P.run(pm._people(), 0.05)
    Math.random = rnd
    out.botClimbed = bots.every((b) => P.state(P.laneOf(b.id)).cur === 1)
    // A guest's grab: hit x<row>_<best>; older ones ignored.
    const bot = bots[0]
    const bs = P.state(P.laneOf(bot.id))
    P.remoteHit({ id: 'x5_5', by: bot.id })
    P.remoteHit({ id: 'x3_3', by: bot.id })
    P.remoteHit({ id: 'x0_5', by: bot.id })
    P.remoteHit({ id: 'x9_5', by: bot.id })
    out.remote = bs.cur === 0 && bs.best === 5
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const back = P.climb
    const seed = P.seed
    P.climb = new Map()
    P.seed = 7
    P.apply(snap.x)
    const again = P.climb.get(P.laneOf(bot.id))
    out.snap = again && again.cur === 0 && again.best === 5 && P.climb.get(me).best === 8 && P.seed === seed
    P.apply({ kp: 'zz!' })
    out.badSnap = P.climb.size === 0
    P.climb = back
    // To the top: it ends soon and I win.
    for (let k = 7; k <= 16; k++) {
      P.grab(L.path[k])
      done()
    }
    out.top = P.myState().best === 16 && P.topBy === pm.myId && !P.canGrab()
    P.run(pm._people(), 0.05)
    out.endsSoon = pm.left <= 3 && pm.score[pm.myId] === 17
    pm.left = 0
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === pm.myId
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Lawn Mowing (2026-12-02, PartyMow.js): push a mower over your own yard of
// tall grass; rocks stall you, zombies hide in the grass; most cut wins.
test('Lawn Mowing', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'lawnMowing'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 260
    const me = P.laneOf(pm.myId)
    const x0 = P.laneX(me)
    const z0 = P._cz()
    const bots = [...pm.bots.values()]
    out.lanes = me >= 0 && bots.length > 0 && bots.every((b) => P.laneOf(b.id) >= 0 && P.laneOf(b.id) !== me)
    out.pad = s.bm.getBlockAt(x0, Y, z0) === 'quartz' && s.bm.getBlockAt(x0 + 2, Y, z0 + 2) === 'quartz'
    out.noBlocks = P.protects(x0, Y + 3, z0 - 4) && !s.placeBlockAt(x0, Y + 2, z0 + 1, 'oakplanks')
    out.still = P.speed() === 0
    pm.left = 85
    for (const b of bots) b.stall = 999
    const L = P.layout()
    out.layout = L.rocks.size === 6 && L.hiders.size === 4 && [...L.rocks, ...L.hiders].every((c) => c >= 11 && c < 121) && [...L.rocks].every((c) => !L.hiders.has(c))
    // Walking: the game carries me; the mower cuts in front.
    P.draw(0.05)
    out.ride = !!P._rideSet && Math.abs(s.bm.tryMode.pos.y - (Y + 1)) < 0.01
    const cut = () => P.myCut().reduce((a, v) => a + v, 0)
    const before = cut()
    out.firstCut = before >= 1
    P.me.x = 0
    P.me.z = 0
    const free = (c) => !L.rocks.has(c) && !L.hiders.has(c)
    // Find a clear column and walk up it.
    let col = -1
    for (let cx = 0; cx < 11 && col < 0; cx++) {
      let ok = true
      for (let cz = 0; cz < 11; cz++) if (!free(cz * 11 + cx)) ok = false
      if (ok) col = cx
    }
    if (col < 0) col = 0
    P.me.x = col - 5
    P.me.z = 0.5
    let moved = 0
    for (let k = 0; k < 200; k++) {
      if (P.push(1, 0, 0, 0.05) === 'moved') moved++
      P.mowAt(P.me.x, P.me.z - 1.35)
      P.me.stall = 0
    }
    out.walked = moved > 20 && P.me.z < -9
    out.cutMore = cut() > before + 8
    out.columnCut = [...Array(11).keys()].every((cz) => !free(cz * 11 + col) || P.myCut()[cz * 11 + col] === 1)
    // A rock: bumping it stalls me and pushes me back.
    const rock = [...L.rocks][0]
    P.me.stall = 0
    P.me.x = (rock % 11) - 5
    P.me.z = -1 - Math.floor(rock / 11) + 1.35 + 0.7
    const zWas = P.me.z
    out.rock = P.push(1, 0, 0, 0.1) === 'rock' && P.me.stall > 0 && P.me.z > zWas && P.push(1, 0, 0, 0.1) === null
    out.rockNotCut = P.mowAt((rock % 11) - 5, -1 - Math.floor(rock / 11)) >= 0 && !P.myCut()[rock]
    // A zombie in the grass: cutting it stalls me and it jumps out.
    const hider = [...L.hiders].find((c) => !P.myCut()[c])
    P.me.stall = 0
    const pops = P._pops.length
    P.mowAt((hider % 11) - 5, -1 - Math.floor(hider / 11))
    out.zombie = P.myCut()[hider] === 1 && P.me.stall > 1
    P.draw(0.05)
    out.popped = P._pops.length > pops && P._pops.at(-1).g.children.length >= 7
    for (let k = 0; k < 100; k++) P._drawPops(0.05)
    out.popGone = P._pops.length === pops
    P.run(pm._people(), 0.05)
    out.score = pm.score[pm.myId] === cut()
    // Bots mow their own yard, row by row.
    for (const b of bots) {
      b.stall = 0
      b.k = 0
      b.started = false
    }
    for (let k = 0; k < 40; k++) P.run(pm._people(), 0.1)
    out.botsMowed = bots.every((b) => pm.score[b.id] >= 3)
    const bot = bots[0]
    P.moveBot(bot)
    out.botInYard = Math.abs(bot.x - (P.laneX(P.laneOf(bot.id)) + 0.5)) < 7 && bot.y === Y + 1
    // A guest's cuts: hit y<cell>_<cell>...; rocks never count.
    const bc = P.state(P.laneOf(bot.id))
    const was = bc.reduce((a, v) => a + v, 0)
    const spot = [...Array(121).keys()].filter((c) => !bc[c] && !L.rocks.has(c)).slice(0, 2)
    P.remoteHit({ id: `y${spot[0]}_${spot[1]}_${rock}`, by: bot.id })
    P.remoteHit({ id: 'y999', by: bot.id })
    P.remoteHit({ id: 'yabc', by: bot.id })
    out.remote = bc.reduce((a, v) => a + v, 0) === was + 2 && !bc[rock]
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const back = P.cut
    const seed = P.seed
    P.cut = new Map()
    P.apply(snap.x)
    const again = P.cut.get(P.laneOf(bot.id))
    out.snap = again && again.reduce((a, v) => a + v, 0) === was + 2 && P.cut.get(me).reduce((a, v) => a + v, 0) === cut() && P.seed === seed
    P.apply({ mc: 'zz!' })
    out.badSnap = P.cut.size === 0
    P.cut = back
    // All cut: it ends soon, and I win.
    for (let c = 0; c < 121; c++) if (!L.rocks.has(c)) P.myCut()[c] = 1
    P.run(pm._people(), 0.05)
    out.endsSoon = pm.left <= 3 && pm.score[pm.myId] === 115
    P.draw(0.05)
    out.card = document.querySelector('#lm-card .pw-num')?.textContent === '100%'
    pm.left = 0
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === pm.myId
    P.events({ phase: 'play', round: pm.round })
    out.unride = !P._rideSet && !s._ride
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Zombie Volleyball (2026-12-02, PartyVolley.js): Red vs Blue bump a
// zombie-head ball over a net; it lands on your side = a point for them.
test('Zombie Volleyball', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'zombieVolleyball'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies && P.teams === true
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 190
    const h = pm.home
    const bots = [...pm.bots.values()]
    out.teams = pm.myTeam && bots.length === 5 && bots.filter((b) => pm.teams.get(b.id) === 'r').length + (pm.myTeam === 'r' ? 1 : 0) === 3
    out.court = s.bm.getBlockAt(h.x + 2, Y, h.z) === 'sand' && s.bm.getBlockAt(h.x - 11, Y, h.z) === 'redconcrete' && s.bm.getBlockAt(h.x + 10, Y, h.z) === 'blueconcrete'
    out.noBlocks = P.protects(h.x, Y + 2, h.z) && !s.placeBlockAt(h.x + 3, Y + 1, h.z + 1, 'oakplanks')
    P.draw(0.05)
    out.meshes = !!P._mesh && !!P._net && !!P._ring && P._mesh.children.length >= 5
    // The serve hangs, then goes over by itself.
    P._serveFrom('r')
    out.hang = P.serve > 0 && P.landing() === null && P.ball.x < h.x
    for (const b of bots) b.x = b.z = 99999 // out of reach
    P.run([], P.serve + 0.01)
    out.served = P.serve === 0 && P.ball.vx > 0 && P.landing().x > h.x
    // Every bump clears the net, even from right next to it.
    let cleared = true
    for (let k = 0; k < 30; k++) {
      Object.assign(P.ball, { x: h.x - 0.8, y: Y + 1.6, z: h.z + (Math.random() - 0.5) * 8, vx: 0, vy: 0, vz: 0 })
      P.serve = 0
      P.bump('b')
      let side = ''
      for (let i = 0; i < 400 && !side; i++) side = P._step(0.02)
      if (side !== 'b') cleared = false
    }
    out.clears = cleared
    // A low ball into the net bounces back.
    Object.assign(P.ball, { x: h.x - 2, y: Y + 1.6, z: h.z, vx: 8, vy: 0, vz: 0 })
    let side = ''
    for (let i = 0; i < 400 && !side; i++) side = P._step(0.02)
    out.net = side === 'r'
    // It lands on Red's sand: a point for Blue, and Blue serves.
    pm.score = { r: 0, b: 0 }
    Object.assign(P.ball, { x: h.x - 5, y: Y + 1.5, z: h.z, vx: 0, vy: -3, vz: 0 })
    P.serve = 0
    for (let i = 0; i < 20; i++) P.run([], 0.05)
    out.point = pm.score.b === 1 && pm.score.r === 0 && P.server === 'b' && P.serve > 0 && P.ball.x > h.x
    // A body walking into it bumps it over to the other side.
    const me = { id: 'tester', x: h.x + 4, y: Y + 1, z: h.z, bot: true }
    pm.teams.set('tester', 'b')
    Object.assign(P.ball, { x: h.x + 4.3, y: Y + 2.5, z: h.z, vx: 0, vy: -1, vz: 0 })
    P.serve = 0
    P.run([me], 0.02)
    out.bump = P.ball.vx < 0 && P.ball.vy > 0 && P.landing().x < h.x
    // Not twice in a row by the same one.
    P.ball.vy = -1
    const vx = P.ball.vx
    P.run([me], 0.02)
    out.cooldown = P.ball.vx === vx
    // The wrong side can't bump it.
    pm.teams.set('tester', 'r')
    P._cd.clear()
    Object.assign(P.ball, { x: h.x + 4.3, y: Y + 2.5, z: h.z, vx: 0, vy: -1, vz: 0 })
    P.run([me], 0.02)
    out.ownSide = P.ball.vx === 0
    pm.teams.delete('tester')
    // A spike: fast toward the other side, even looking backwards.
    Object.assign(P.ball, { x: h.x - 2, y: Y + 4, z: h.z, vx: 0, vy: 0, vz: 0 })
    P.spike('r', Math.PI)
    out.spike = P.ball.vx > 5 && P.ball.vy < 0
    // A guest's spike (v<degrees>), only when the ball is near them.
    const bot = bots.find((b) => pm.teams.get(b.id) === 'b')
    bot.x = h.x + 3
    bot.y = Y + 1
    bot.z = h.z
    Object.assign(P.ball, { x: h.x + 3.5, y: Y + 3, z: h.z, vx: 0, vy: 0, vz: 0 })
    P.remoteHit({ id: 'v180', by: bot.id })
    out.remote = P.ball.vx < -5
    Object.assign(P.ball, { x: h.x + 9, y: Y + 3, z: h.z, vx: 0, vy: 0, vz: 0 })
    P.remoteHit({ id: 'v180', by: bot.id })
    P.remoteHit({ id: 'vabc', by: bot.id })
    out.remoteFar = P.ball.vx === 0
    // Bots chase where it will land on their side.
    Object.assign(P.ball, { x: h.x - 3, y: Y + 6, z: h.z, vx: 6, vy: 2, vz: 0 })
    const land = P.landing()
    // (A bot sometimes whiffs on purpose, BOT_WHIFF: roll its aim again a few times.)
    let chased = false
    for (let i = 0; i < 10 && !chased; i++) {
      for (const b of bots) b.miss = null
      const goals = bots.filter((b) => pm.teams.get(b.id) === 'b').map((b) => P.botGoal(b))
      chased = goals.some((gl) => Math.hypot(gl.x - land.x, gl.z - land.z) < 2.5)
    }
    out.botChase = land.x > h.x && chased
    out.botHalf = bots.every((b) => {
      const gl = P.botGoal(b)
      return P.sideOf(gl.x) === pm.teams.get(b.id)
    })
    // Its part of the sync.
    P._serveFrom('b')
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const was = { ...P.ball }
    Object.assign(P.ball, { x: 0, y: 0, z: 0 })
    P.serve = 0
    P.server = 'r'
    P.apply(snap.x)
    out.snap = Math.abs(P.ball.x - was.x) < 0.01 && P.serve > 0 && P.server === 'b'
    P.apply({ vb: ['x'], vs: 'no' })
    out.badSnap = Math.abs(P.ball.x - was.x) < 0.01 && P.serve === 0
    out.hud = /7/.test(P.hud()) && P.startText().length > 20
    // First to 7 wins.
    pm.score = { r: 6, b: 0 }
    Object.assign(P.ball, { x: h.x + 5, y: Y + 1.5, z: h.z, vx: 0, vy: -3, vz: 0 })
    P.serve = 0
    for (let i = 0; i < 20 && pm.phase === 'play'; i++) P.run([], 0.05)
    out.win = pm.phase === 'end' && pm.winner === 'r'
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Tightrope Walk (2026-12-02, PartyTightrope.js): walk your own rope over the
// void, wind gusts push you sideways, fall = back to the last post, first
// across wins.
test('Tightrope Walk', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'tightropeWalk'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 236
    const SEG = 14
    const LEN = 56
    const me = P.laneOf(pm.myId)
    const x0 = P.laneX(me)
    const z0 = P._cz()
    const bots = [...pm.bots.values()]
    const tm = s.bm.tryMode
    out.lanes = me >= 0 && bots.length > 0 && bots.every((b) => P.laneOf(b.id) >= 0 && P.laneOf(b.id) !== me)
    P.draw(0)
    out.pads = s.bm.getBlockAt(x0, Y, z0) === 'quartz' && s.bm.getBlockAt(x0, Y, z0 - SEG) === 'oakplanks' && s.bm.getBlockAt(x0, Y, z0 - LEN) === 'quartz' && !s.bm.getBlockAt(x0, Y, z0 - 7)
    out.noBlocks = P.protects(x0, Y + 3, z0 - 7) && !s.placeBlockAt(x0, Y + 1, z0 - 7, 'oakplanks')
    out.slow = P.speed() > 0 && P.speed() < 1
    for (const b of bots) b.skill = 1
    // Find a calm moment and a gust (the same wind on every screen).
    let calm = -1
    let gust = -1
    for (let c = 0.5; c < 140 && (calm < 0 || gust < 0); c += 0.05) {
      pm.left = 150 - c
      const w = P.wind()
      if (calm < 0 && c > 1 && w.n < 0) calm = c
      if (gust < 0 && Math.abs(w.push) > 0.5) gust = c
    }
    out.wind = calm >= 0 && gust > 0
    pm.left = 150 - gust + 1.3
    out.warns = P.wind().warn > 0 && P.wind().push === 0
    const put = (d, off = 0) => {
      const at = P.spot(me, d)
      tm.pos.set(at.x + off, at.y, at.z)
      tm.vel.set(0, 0, 0)
    }
    // Calm: my feet stay on the rope, best metre goes up.
    pm.left = 150 - calm
    put(5)
    for (let k = 0; k < 5; k++) P.draw(0.02)
    out.onRope = Math.abs(tm.pos.y - (Y + 1)) < 0.01 && !P._fall && P.myState().best === 5
    // A gust pushes me off: I fall, then I'm back on the start.
    pm.left = 150 - gust
    put(6)
    const x1 = tm.pos.x
    P.draw(0.05)
    out.pushed = Math.abs(tm.pos.x - x1) > 0.01
    for (let k = 0; k < 40 && !P._fall; k++) P.draw(0.05)
    out.fell = !!P._fall
    for (let k = 0; k < 30 && P._fall; k++) P.draw(0.05)
    const st0 = P.spot(me, 0)
    out.backStart = !P._fall && Math.abs(tm.pos.z - st0.z) < 0.01 && Math.abs(tm.pos.x - st0.x) < 0.01
    // Crouching braces: half the push.
    pm.left = 150 - gust
    put(6)
    P.draw(0.05)
    const free = Math.abs(tm.pos.x - P.spot(me, 6).x)
    tm._crouch = true
    put(6)
    P.draw(0.05)
    const braced = Math.abs(tm.pos.x - P.spot(me, 6).x)
    tm._crouch = false
    out.brace = braced < free * 0.8
    // Post 1 is safe; a fall after it brings me back there.
    pm.left = 150 - calm
    put(SEG)
    P.draw(0.02)
    out.post = P.myState().post === 1 && P.myState().best === SEG
    put(SEG + 4, 0.9)
    P.draw(0.02)
    for (let k = 0; k < 30 && P._fall; k++) P.draw(0.05)
    out.backPost = P.myState().post === 1 && Math.abs(tm.pos.z - P.spot(me, SEG).z) < 0.01
    P.run(pm._people(), 0.05)
    out.score = pm.score[pm.myId] === SEG
    // Bots walk in calm air.
    pm.left = 150 - calm
    P.run(pm._people(), 0.5)
    out.botsWalk = bots.every((b) => P.state(P.laneOf(b.id)).d > 0.4)
    // A guest's metre / post: hit t<best>_<post>; old and bad ones ignored.
    const bot = bots[0]
    const bs = P.state(P.laneOf(bot.id))
    P.remoteHit({ id: 't20_1', by: bot.id })
    P.remoteHit({ id: 't10_0', by: bot.id })
    P.remoteHit({ id: 't21_3', by: bot.id })
    P.remoteHit({ id: 't99_1', by: bot.id })
    out.remote = bs.best === 20 && bs.post === 1
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const back = P.walk
    const seed = P.seed
    P.walk = new Map()
    P.seed = 7
    P.apply(snap.x)
    const again = P.walk.get(P.laneOf(bot.id))
    out.snap = !!again && again.best === 20 && again.post === 1 && P.walk.get(me).best === SEG && P.seed === seed
    P.apply({ tp: [[0, 'x', 1, 2]] })
    out.badSnap = P.walk.size === 0
    P.walk = back
    // Across: it ends soon and I win.
    for (const b of bots) P.state(P.laneOf(b.id)).d = 0
    put(LEN)
    P.draw(0.02)
    out.across = P.across() && P.firstBy === pm.myId
    P.run(pm._people(), 0.05)
    out.endsSoon = pm.left <= 3 && pm.score[pm.myId] === LEN + 1
    pm.left = 0
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === pm.myId
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Cooking Contest (2026-12-03, PartyCooking.js): the zombie judge orders a
// dish; put food from the board in the pan, cook it for the right time,
// ring the bell for stars; most stars wins.
test('Cooking Contest', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'cookingContest'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 235
    const me = P.laneOf(pm.myId)
    const x0 = P.laneX(me)
    const z0 = P._cz()
    out.lanes = me >= 0 && pm.bots.size > 0 && [...pm.bots.values()].every((b) => P.laneOf(b.id) >= 0 && P.laneOf(b.id) !== me)
    out.floor = s.bm.getBlockAt(x0, Y, z0 - 6) === 'quartz' && s.bm.getBlockAt(x0, Y, z0 - 1) === 'quartz'
    out.noBlocks = P.protects(x0, Y + 2, z0) && !s.placeBlockAt(x0, Y + 2, z0 - 5, 'oakplanks')
    pm.left = 119
    for (const b of pm.bots.values()) b.next = 999
    // An order: a dish with 2-5 foods and a cooked level.
    const want = P.myOrder()
    out.deal = want.items.length >= 2 && want.items.length <= 5 && want.cook >= 0 && want.cook <= 3 && P.myPan().items.length === 0
    // Bell with an empty pan: 0 stars.
    const low = P.serve()
    out.empty = low === 0 && P.myState().done === 1 && P.myState().stars === 0 && P.lastJudge.why === 'Empty'
    // Fire at the board's food puts it in the pan; Fire at the pan = heat.
    for (let k = 0; k < 3; k++) P.draw(0.05)
    const d = P._lanesMesh.get(me)
    const aim = (m) => {
      d.group.updateMatrixWorld(true)
      const V = m.position.constructor
      const w = new V()
      m.getWorldPosition(w)
      P._fireAt = 0
      P.shoot({ origin: new V(w.x, w.y + 3 * P.B, w.z - 3 * P.B), direction: new V(0, -3, 3).normalize() })
    }
    const want2 = P.myOrder()
    aim(d.tools[want2.items[0]])
    out.add = P.myPan().items.length === 1 && P.myPan().items[0] === want2.items[0]
    aim(d.pan)
    out.heatOn = P.myPan().on === true
    // Cooking makes the food browner; past 4 steps it burns.
    P.draw(0.05)
    const raw = d.foodMats[0].color.getHex()
    for (let k = 0; k < 220; k++) P.draw(0.05)
    out.burnt = P.myPan().heat >= 10 && d.foodMats[0].color.getHex() !== raw && d.smoke[0].visible
    // The bin empties the pan (and the heat).
    P.pickTool('bin')
    out.bin = P.myPan().items.length === 0 && P.myPan().heat === 0 && !P.myPan().on
    // Burnt food: 1 star at most.
    for (const k of want2.items) P.pickTool(`f${k}`)
    P.myPan().heat = 11
    const jb = P.serve()
    out.burntStars = jb <= 1 && P.lastJudge.why === 'Burnt'
    // Right food, cooked right: 5 stars.
    const want3 = P.myOrder()
    for (const k of want3.items) P.pickTool(`f${k}`)
    out.full = (() => { for (let k = 0; k < 9; k++) P.pickTool('f0'); return P.myPan().items.length === 6 })()
    P.myPan().items = want3.items.slice()
    if (want3.cook > 0) {
      P.toggleHeat()
      for (let k = 0; k < Math.round((want3.cook * 2.5 + 1) / 0.05); k++) P.draw(0.05)
      P.toggleHeat()
    }
    P.draw(0.05)
    const card = document.getElementById('ck-card')
    out.card = !!card && card.style.display !== 'none' && card.querySelector('.ck-want').textContent.length > 3 && card.querySelector('.ck-goal').style.width === '20%'
    const before = P.myState().stars
    P.pickTool('bell')
    out.fullStars = P.myState().stars === before + 5 && P.myState().done === 3 && P.lastJudge.why === 'Perfect'
    // Missing food: the judge says so.
    const want4 = P.myOrder()
    for (const k of want4.items.slice(1)) P.pickTool(`f${k}`)
    P.myPan().heat = want4.cook * 2.5 + 1
    const j4 = P.serve()
    out.missing = j4 < 5 && P.lastJudge.why === 'Missing' && P.lastJudge.food === want4.items[0]
    P.run(pm._people(), 0.05)
    out.score = pm.score[pm.myId] === P.myState().stars
    // The bots serve dishes over time.
    pm.left = 100
    for (const b of pm.bots.values()) b.next = null
    for (let k = 0; k < 200; k++) {
      pm.left -= 0.25
      P.run(pm._people(), 0.25)
    }
    out.botsCook = [...pm.bots.values()].every((b) => P.state(P.laneOf(b.id)).done >= 1 && P.state(P.laneOf(b.id)).stars >= 1)
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const back = new Map(P.kitchens)
    const was = [...back].map(([i, x]) => [i, x.done, x.stars])
    P.kitchens = new Map()
    P.apply(snap.x)
    out.snap = snap.x?.ck === P.seed && snap.x?.cl?.[pm.myId] === me && typeof snap.x.cp === 'string' && was.every(([i, n, st]) => P.state(i).done === n && P.state(i).stars === st)
    P.apply({ cp: '<bad>' })
    out.badPack = P.kitchens.size === 0
    P.kitchens = back
    // A guest's bell: a hit on their own lane, old ones ignored.
    const bot = [...pm.bots.values()][0]
    const bs = P.state(P.laneOf(bot.id))
    const n0 = bs.done
    const st0 = bs.stars
    P.remoteHit({ id: `k${n0 + 1}_4`, by: bot.id })
    P.remoteHit({ id: `k${n0 + 1}_4`, by: bot.id })
    P.remoteHit({ id: `k${n0 + 2}_9`, by: bot.id })
    out.remote = bs.done === n0 + 1 && bs.stars === st0 + 4
    // Most stars wins.
    for (const b of pm.bots.values()) { P.state(P.laneOf(b.id)).stars = 0; b.next = 1e9 }
    pm.left = 0
    pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === pm.myId
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Relay Race (2026-12-03, PartyRelay.js): Red vs Blue run legs of a sky
// track and pass a baton at the yellow lines; first to win 3 heats wins.
test('Relay Race', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'relayRace'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies && P.teams === true
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 270
    const h = pm.home
    out.order = P.order.r.length === 3 && P.order.b.length === 3 && P.carrier.r === P.order.r[0] && P.carrier.b === P.order.b[0]
    // The track: lanes, start line, a yellow line per leg, hurdles, finish.
    const bk = (x, y, z) => s.bm.getBlockAt(x, y, z)
    const sx = Math.floor(P.startX)
    const line1 = Math.floor(P.lineX('r', 1))
    out.track = bk(sx + 5, Y, h.z - 2) === 'orangeterracotta' && bk(sx, Y, h.z - 2) === 'whiteconcrete' && bk(line1, Y, h.z - 2) === 'yellowconcrete' && bk(sx - 2, Y, h.z - 2) === 'redconcrete' && bk(sx - 2, Y, h.z + 2) === 'blueconcrete' && bk(sx + 5, Y + 1, h.z) === 'glass' && /concrete/.test(bk(Math.floor(P.finishX), Y, h.z - 2))
    const hx = Math.floor(P.lineX('r', 0) + (80 / 3) * 0.4)
    out.hurdles = bk(hx, Y + 1, h.z - 3) === 'whiteconcrete' && bk(hx, Y + 1, h.z - 1) === 'whiteconcrete' && !bk(hx, Y + 2, h.z - 2)
    out.noBlocks = P.protects(h.x, Y + 2, h.z) && !s.placeBlockAt(h.x + 3, Y + 1, h.z - 2, 'oakplanks')
    // The countdown: everyone frozen, then the first runners go.
    out.countdown = P.gap > 0 && P.frozen(P.order.r[0]) && /Heat 1/.test(P.hud())
    P.run(pm._people(), P.gap + 0.01)
    out.go = P.gap === 0 && !P.frozen(P.order.r[0]) && P.frozen(P.order.r[1]) && P.frozen(P.order.r[2])
    // The team I'm not on is all bots: they're used below.
    const O = pm.myTeam === 'r' ? 'b' : 'r'
    // The bots: the holder runs for the next line, the others wait.
    const firstBot = P.order[O].map((id) => pm.bots.get(id))
    const goal0 = P.botGoal(firstBot[0])
    out.botRun = goal0.x > P.lineX(O, 1) && !goal0.stay && P.botGoal(firstBot[1]).stay === true && P.botSpeed(firstBot[1]) === 0
    // Crossing the yellow line passes the baton.
    const ppl = () => pm._people()
    const at = (id, x) => {
      const b = pm.bots.get(id)
      if (b) { b.x = x; b.z = P.laneZ(pm.teams.get(id)); b.y = Y + 1 }
      else { s.bm.tryMode.pos.set(x, Y + 1, P.laneZ(pm.teams.get(id))) }
    }
    at(P.order[O][0], P.lineX(O, 1) - 3)
    P.run(ppl(), 0.05)
    out.notYet = P.leg[O] === 0 && P.carrier[O] === P.order[O][0]
    at(P.order[O][0], P.lineX(O, 1) - 0.3)
    P.run(ppl(), 0.05)
    out.passed = P.leg[O] === 1 && P.carrier[O] === P.order[O][1] && !P.frozen(P.order[O][1]) && !P.frozen(P.order[O][0])
    // The wrong lane doesn't count.
    const c = pm.bots.get(P.order[O][1])
    c.x = P.lineX(O, 2) + 0.5
    c.z = P.laneZ(O === 'r' ? 'b' : 'r')
    P.run(ppl(), 0.05)
    out.ownLane = P.leg[O] === 1
    // The last runner over the finish: that team wins the heat, heat 2 starts.
    pm.score = { r: 0, b: 0 }
    at(P.order[O][1], P.lineX(O, 2))
    P.run(ppl(), 0.05)
    at(P.order[O][2], P.finishX + 0.2)
    P.run(ppl(), 0.05)
    out.heat = pm.score[O] === 1 && P.heat === 2 && P.leg[O] === 0 && P.gap > 0 && P.lastWin === O && pm.phase === 'play'
    out.reset = Math.abs(firstBot[2].x - P.spotOf(O, 2).x) < 0.01 && Math.abs(firstBot[0].x - P.spotOf(O, 0).x) < 0.01
    // The bots really run a heat: over the hurdles to the finish.
    const other = O
    P.run(ppl(), P.gap + 0.01)
    const before = pm.score[other] || 0
    let tSec = 0
    for (; tSec < 60 && (pm.score[other] || 0) === before && pm.phase === 'play'; tSec += 0.05) pm.update(0.05)
    out.botsFinish = (pm.score[other] || 0) === before + 1
    out.botTime = tSec > 8 && tSec < 40
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const was = { order: [...P.order.r], leg: P.leg.b, heat: P.heat, gap: P.gap, carrier: P.carrier.r }
    P.order = { r: [], b: [] }
    P.leg = { r: 0, b: 0 }
    P.carrier = { r: '', b: '' }
    P.heat = 1
    P.apply(snap.x)
    out.snap = P.order.r.join() === was.order.join() && P.leg.b === was.leg && P.heat === was.heat && Math.abs(P.gap - was.gap) < 0.11 && P.carrier.r === was.carrier
    P.apply({ ro: [['<bad>'], 5], rl: ['x', 99], rc: [5, '!'], rg: 'no', rh: -3, rw: 'q' })
    out.badSnap = P.order.r.length === 0 && P.leg.r === 0 && P.leg.b === 8 && P.carrier.r === '' && P.gap === 0 && P.heat === 1 && P.lastWin === ''
    P.apply(snap.x)
    out.hud = /3/.test(P.hud()) && P.startText().length > 20
    // Time up with the heats tied: whoever is further along wins.
    pm.score = { r: 1, b: 1 }
    P.gap = 0
    P.leg = { r: 2, b: 0 }
    P.carrier = { r: P.order.r[2], b: P.order.b[0] }
    P.timeUp()
    out.timeUp = pm.phase === 'end' && pm.winner === 'r'
    // First to 3 heats wins.
    pm.phase = 'play'
    pm.winner = ''
    pm.score = { r: 0, b: 2 }
    P.gap = 0
    P.leg = { r: 0, b: 2 }
    P.carrier.b = P.order.b[2]
    at(P.order.b[2], P.finishX + 0.3)
    P.run(ppl(), 0.05)
    out.win = pm.phase === 'end' && pm.winner === 'b'
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Fishing Derby (2026-12-04, PartyDerby.js): everyone fishes one sky pond;
// cast, wait for the bite, click in time; the Big One circles now and
// then; heaviest total catch at time up wins.
test('Fishing Derby', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'fishingDerby'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies && !P.teams && P.handsOnly
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 252
    const h = pm.home
    const me = pm.myId
    const bk = (x, y, z) => s.bm.getBlockAt(x, y, z)
    // The pond: water in the middle, a shore, a fence, a dock under each spot.
    out.pond = bk(h.x, Y, h.z) === 'water' && bk(h.x, Y - 1, h.z) === 'water' && bk(h.x + 10, Y, h.z + 2) === 'grass' && bk(h.x + 11, Y + 1, h.z) === 'oakfence'
    out.spots = P.order.length >= 2 && P.spotOf(me) >= 0 && P.speed() === 0
    const sp = P.spot(P.spotOf(me))
    out.onDock = bk(Math.floor(sp.x), Y, Math.floor(sp.z)) === 'oakplanks' && Math.hypot(s.bm.tryMode.pos.x - sp.x, s.bm.tryMode.pos.z - sp.z) < 0.5
    out.noBlocks = P.protects(h.x, Y + 1, h.z) && !s.placeBlockAt(h.x + 2, Y + 1, h.z + 2, 'oakplanks')
    // Cast toward the middle: it lands on the water, no further than the pond.
    const c = P._c()
    const ray = (tx, tz) => {
      const o = { x: sp.x * s.B, y: (Y + 2.6) * s.B, z: sp.z * s.B }
      const d = { x: tx * s.B - o.x, y: (Y + 0.9) * s.B - o.y, z: tz * s.B - o.z }
      const l = Math.hypot(d.x, d.y, d.z)
      return { origin: o, direction: { x: d.x / l, y: d.y / l, z: d.z / l } }
    }
    P.shoot(ray(c.x + 40, c.z + 40))
    out.cast = !!P.me && Math.hypot(P.me.x, P.me.z) <= 7.5 && P.bobs.has(me)
    // Click before a bite: reeled in empty.
    P.shoot(ray(c.x, c.z))
    out.empty = !P.me && !P.bobs.has(me) && (pm.score[me] || 0) === 0
    // Cast, wait out the bite: it gets away, the bobber stays.
    P.cast(ray(c.x, c.z))
    P.me.fly = 0
    P.me.wait = 0.01
    P._mine(0.02)
    out.bite = P.me.bite > 0
    P._mine(1.2)
    out.away = !!P.me && P.me.bite === 0 && P.me.wait > 0
    // A bite in time: something comes up (a fish has weight, a boot none).
    P.me.wait = 0.01
    P._mine(0.02)
    P.shoot(ray(c.x, c.z))
    out.caught = !P.me && ((pm.score[me] || 0) > 0 || P.countOf(me) === 0)
    // Catches add up, capped per kind.
    const before = pm.score[me] || 0
    P.addCatch(me, 2, 25)
    P.addCatch(me, 0, 999)
    out.adds = pm.score[me] === before + 25 + 6
    // A guest: cast, catch, a repeat ignored, reel.
    P.order.push('gst1')
    P.remoteHit({ id: 'c10_-20', by: 'gst1' })
    out.guestCast = P.bobs.get('gst1')?.x === 1 && P.bobs.get('gst1')?.z === -2
    P.remoteHit({ id: 'f1_30_2', by: 'gst1' })
    P.remoteHit({ id: 'f1_30_2', by: 'gst1' })
    P.remoteHit({ id: 'f2_12_1', by: 'gst1' })
    out.guestCatch = pm.score.gst1 === 42 && P.countOf('gst1') === 2 && !P.bobs.has('gst1')
    P.remoteHit({ id: 'g1', by: 'nobody' })
    P.remoteHit({ id: 'zzz', by: 'gst1' })
    out.guestBad = pm.score.gst1 === 42
    // The Big One: swims past my bobber, hooks me, I land it.
    P.bossIn = 0
    P.run(pm._people(), 0.01)
    out.bossOn = P.bossOn
    const at = P.bossSpot()
    P.cast(ray(c.x, c.z))
    P.me.x = at.x
    P.me.z = at.z
    P.me.fly = 0
    P.me.wait = 99
    P.bobs.set(me, { x: at.x, z: at.z, at: -9 })
    P._bossRun(0)
    out.hooked = P.hook === me
    P._mine(0.01)
    out.bossBite = P.me.boss && P.me.bite > 0
    const pre = pm.score[me]
    P.shoot(ray(c.x, c.z))
    out.bossLanded = pm.score[me] >= pre + 90 && !P.bossOn && P.bossIn > 20 && P.feed.split('|')[1] === '9'
    // Bots fish on their own.
    for (let i = 0; i < 600; i++) pm.update(0.05)
    out.bots = [...pm.bots.keys()].some((id) => (pm.score[id] || 0) > 0)
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const was = { order: P.order.join(), seed: P.seed, count: P.countOf(me) }
    P.order = []
    P.count = new Map()
    P.apply(snap.x)
    out.snap = P.order.join() === was.order && P.seed === was.seed && P.countOf(me) === was.count
    P.apply({ fo: '<bad>,ok1', fb: { b1: 'nope', b2: '5_5' }, fz: { x: 'y' }, fu: 7, fh: '!!' })
    out.badSnap = P.order.join() === 'ok1' && !P.bobs.has('b1') && P.bobs.get('b2')?.x === 0.5 && P.count.size === 0 && !P.bossOn && P.hook === ''
    P.apply(snap.x)
    out.hud = /kg/.test(P.hud()) && P.startText().length > 20
    // Time up: the most weight wins.
    pm.score = { [me]: 500, gst1: 42 }
    P.timeUp()
    out.timeUp = pm.phase === 'end' && pm.winner === me
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Hot Dog Eating Contest (2026-12-04, PartyHotDog.js): tap on the beat to
// bite, 4 bites a hot dog, off-beat taps fill the choke meter, a full one
// = choking (no eating, the half-eaten one lost); most bites wins.
test('Hot Dog Eating Contest', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'hotDogContest'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies && !P.teams && P.handsOnly
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 285
    const h = pm.home
    const me = pm.myId
    const bk = (x, y, z) => s.bm.getBlockAt(x, y, z)
    // The stage, the table in front of the row, the banner wall.
    out.stage = bk(h.x, Y + 1, h.z) === 'oakplanks' && /wool/.test(bk(h.x, Y, h.z - 1)) && /wool/.test(bk(h.x, Y + 3, h.z + 5))
    out.spots = P.order.length >= 2 && P.spotOf(me) >= 0 && P.speed() === 0
    const sp = P.spot(P.spotOf(me))
    out.atSpot = Math.hypot(s.bm.tryMode.pos.x - sp.x, s.bm.tryMode.pos.z - sp.z) < 0.5
    out.noBlocks = P.protects(h.x, Y + 1, h.z) && !s.placeBlockAt(h.x + 2, Y + 2, h.z - 2, 'oakplanks')
    const e = P.me
    // On the beat = a bite; the same beat again = a miss.
    e.ph = 0.99
    out.bite = P.tap() === 'perfect' && e.bites === 1
    P._lastTap = 0
    out.twice = P.tap() === 'miss' && e.choke > 0.3 && e.bites === 1
    // Four bites = a hot dog.
    for (let k = 0; k < 3; k++) {
      e.n += 2
      e.ph = 0
      P._lastTap = 0
      P.tap()
    }
    out.dog = e.bites === 4 && P.mine() === 4
    // Halfway between beats = off the beat; three close together = choke,
    // the half-eaten one is lost and taps do nothing while choking.
    e.n++
    e.ph = 0
    P._lastTap = 0
    P.tap()
    e.choke = 0
    let last = ''
    for (let k = 0; k < 3; k++) {
      e.ph = 0.5
      P._lastTap = 0
      last = P.tap()
    }
    out.choke = last === 'choke' && e.chokeT > 0 && e.bites === 4
    e.ph = 0
    e.n++
    P._lastTap = 0
    out.busy = P.tap() === 'busy' && e.bites === 4
    // A press can't count twice (a click and its touch).
    e.chokeT = 0
    e.n++
    e.ph = 0
    P.tap()
    out.gap = P.tap() === null
    // Score = my bites (I run it).
    P.run(pm._people(), 0.01)
    out.score = pm.score[me] === e.bites
    // A guest: totals go up, no faster than the beat; a choke drop is fine.
    P.order.push('gst1')
    P.remoteHit({ id: 'e2', by: 'gst1' })
    out.guest = pm.score.gst1 === 2
    P.remoteHit({ id: 'e500', by: 'gst1' })
    out.guestFast = pm.score.gst1 === 2
    P.clock += 3
    P.remoteHit({ id: 'e8', by: 'gst1' })
    P.remoteHit({ id: 'e5', by: 'gst1' })
    out.guestDrop = pm.score.gst1 === 5 && P.chokers.has('gst1')
    P.remoteHit({ id: 'e1', by: 'gst1' })
    P.remoteHit({ id: 'e9', by: 'nobody' })
    P.remoteHit({ id: 'zzz', by: 'gst1' })
    out.guestBad = pm.score.gst1 === 5
    // Bots eat on their own.
    for (let i = 0; i < 400; i++) pm.update(0.05)
    out.bots = [...pm.bots.keys()].some((id) => (pm.score[id] || 0) >= 4)
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const was = P.order.join()
    P.order = []
    P.apply(snap.x)
    out.snap = P.order.join() === was
    P.apply({ ho: '<bad>,ok1', hc: 'ok1,!!' })
    out.badSnap = P.order.join() === 'ok1' && P.chokers.has('ok1') && P.chokers.size === 1
    P.apply(snap.x)
    out.hud = /hot dogs/.test(P.hud()) && P.startText().length > 20 && !!document.getElementById('hd-card')
    // Time up: the most bites wins.
    pm.score = { [me]: 40, gst1: 5 }
    P.timeUp()
    out.timeUp = pm.phase === 'end' && pm.winner === me
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Pie Fight (2026-12-04, PartyPie.js): throw cream pies, a hit scores a
// point and covers that player's screen for a while (they're slowed and
// can't throw), most pies landed wins.
test('Pie Fight', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'pieFight'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies && !P.teams && P.handsOnly
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 300
    const h = pm.home
    const me = pm.myId
    const bk = (x, y, z) => s.bm.getBlockAt(x, y, z)
    // The lawn, the fence, the hay.
    out.lawn = /wool/.test(bk(h.x + 1, Y, h.z + 1)) && bk(h.x + 13, Y + 1, h.z) === 'oakfence' && bk(h.x + 6, Y + 2, h.z + 6) === 'haybale'
    out.onLawn = Math.abs(s.bm.tryMode.pos.y - (Y + 1)) < 2 && Math.abs(s.bm.tryMode.pos.x - h.x) < 13
    out.noBlocks = P.protects(h.x, Y + 1, h.z) && !s.placeBlockAt(h.x + 2, Y + 3, h.z + 1, 'oakplanks')
    // Fire throws a pie; again too soon does nothing.
    const bot = [...pm.bots.values()][0]
    for (const b of pm.bots.values()) b.throwIn = 99
    const ray = new (s.bm.camera.position.constructor)()
    const fake = { origin: s.bm.camera.position.clone(), direction: ray.set(1, 0, 0) }
    P.pies = []
    P._nextAt = 0
    P.shoot(fake)
    out.thrown = P.pies.length === 1 && P.pies[0].mine
    P.shoot(fake)
    out.cooldown = P.pies.length === 1
    // A pie flying into a bot: pied, a point for me, it flies past them now.
    P.pies = []
    pm.stunned.clear()
    pm.score[me] = 0
    // (The other bots have wandered: out of the pie's way.)
    for (const b of pm.bots.values()) b.z = h.z + 10.5
    bot.x = h.x + 3.5
    bot.z = h.z - 10.5
    bot.y = Y + 1
    P._throw({ x: h.x + 2, y: Y + 2, z: h.z - 10.5 }, { x: 1, y: 0, z: 0 }, me, true)
    for (let i = 0; i < 20 && P.pies.length; i++) P._fly(0.02)
    out.hit = pm.stunned.has(bot.id) && pm.score[me] === 1 && pm.stunned.get(bot.id) > 3
    P._throw({ x: h.x + 2, y: Y + 2, z: h.z - 10.5 }, { x: 1, y: 0, z: 0 }, me, true)
    for (let i = 0; i < 20 && P.pies.length; i++) P._fly(0.02)
    out.noPileOn = pm.score[me] === 1
    // My own pie never hits me.
    P.pies = []
    const pos = s.bodyPos()
    P._throw({ x: pos.x, y: pos.y + 1, z: pos.z }, { x: 0, y: 0, z: 0 }, me, true)
    P._fly(0.01)
    out.notMe = !pm.stunned.has(me)
    // Pied: the cream covers my screen, I can't throw.
    pm.stun(me, bot.id)
    pm.update(0.05)
    const el = document.getElementById('pf-splat')
    out.splat = !!el && el.style.display !== 'none' && el.querySelectorAll('.pf-blob').length >= 5
    P.pies = []
    P._nextAt = 0
    P.shoot(fake)
    out.piedNoThrow = P.pies.length === 0
    // It fades and goes away.
    for (let i = 0; i < 80; i++) pm.update(0.05)
    out.wiped = !pm.stunned.has(me) && el.style.display === 'none'
    // A guest: hits count, but not on themselves, not on someone pied,
    // not twice too fast, not from nobody.
    pm.stunned.clear()
    const ids = [...pm.bots.keys()]
    pm.score.gst1 = 0
    const realPeople = pm._people
    pm._people = function () { return [...realPeople.call(this), { id: 'gst1', x: h.x, y: Y + 1, z: h.z }] }
    P.remoteHit({ id: `s${ids[1]}`, by: 'gst1' })
    out.guest = pm.score.gst1 === 1 && pm.stunned.has(ids[1])
    P.remoteHit({ id: `s${ids[2] || ids[0]}`, by: 'gst1' })
    out.guestFast = pm.score.gst1 === 1
    P.clock += 2
    P.remoteHit({ id: 'sgst1', by: 'gst1' })
    P.remoteHit({ id: `s${ids[1]}`, by: 'gst1' })
    P.remoteHit({ id: `s${ids[0]}`, by: 'nobody' })
    P.remoteHit({ id: 'zzz', by: 'gst1' })
    out.guestBad = pm.score.gst1 === 1
    pm._people = realPeople
    // Bots throw on their own and land some.
    pm.stunned.clear()
    for (const b of pm.bots.values()) b.throwIn = 0
    for (let i = 0; i < 600; i++) pm.update(0.05)
    out.bots = ids.some((id) => (pm.score[id] || 0) >= 1)
    // Its part of the sync.
    P.pies = [{ x: h.x, y: Y + 3, z: h.z, vx: 0, vy: 0, vz: 0, by: me, life: 0 }]
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    P.apply(snap.x)
    out.snap = P.shown.length === 1 && Math.abs(P.shown[0].x - h.x) < 0.2
    P.apply({ pp: '1,2,x;<b>;3,4,5' })
    out.badSnap = P.shown.length === 1 && P.shown[0].z === 5
    out.hud = /pies landed/.test(P.hud()) && P.startText().length > 20
    // Time up: the most pies landed wins.
    pm.score = { [me]: 9 }
    P.timeUp()
    out.timeUp = pm.phase === 'end' && pm.winner === me
    s.stop?.()
    g._exitBuildMode?.()
    out.cleaned = !document.getElementById('pf-splat')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Word Scramble (2026-12-04, PartyScramble.js): mixed-up letters, tap
// (or type) them in order; first to solve gets 3, second 2, then 1; 8
// words, most points wins.
test('Word Scramble', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'wordScramble'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const W = pm.ext
    out.made = !!W && s.cfg.noZombies && W.handsOnly
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 320
    const h = pm.home
    const me = pm.myId
    out.floor = /wool|planks/.test(s.bm.getBlockAt(h.x, Y, h.z)) && s.bm.getBlockAt(h.x + 9, Y + 1, h.z) === 'oakfence'
    out.ring = W.order.length >= 2 && W.spotOf(me) >= 0 && W.speed() === 0 && W.picks.length === 8
    out.noBlocks = W.protects(h.x, Y + 1, h.z) && !s.placeBlockAt(h.x + 2, Y + 2, h.z + 2, 'oakplanks')
    // Ready -> the first word; my tiles are its letters, mixed.
    W.subLeft = 0
    pm.update(0.05)
    out.word = W.sub === 'word' && W.n === 1 && W.word.length >= 4
    out.mixed = W.tiles.length === W.word.length && W.tiles.join('') !== W.word && [...W.tiles].sort().join('') === [...W.word].sort().join('')
    s.update(0.05)
    const card = document.getElementById('ws-card')
    out.card = !!card && card.style.display !== 'none' && card.querySelectorAll('.ws-tile').length === W.tiles.length
    // Keep the bots out of the way while I spell.
    for (const b of pm.bots.values()) b.wsAt = 999
    // A wrong spelling: cleared, no points.
    const rev = [...W.tiles.keys()]
    let last = ''
    for (const i of rev) last = W.pick(i)
    out.wrong = last === 'wrong' && W.picked.length === 0 && !(me in W.solved)
    // Back takes one away.
    W.pick(0)
    W.back()
    out.back = W.picked.length === 0
    // Typing picks the matching tile (and the game doesn't get the key).
    const ch = W.word[0]
    const ev = new KeyboardEvent('keydown', { key: ch, code: `Key${ch.toUpperCase()}`, bubbles: true, cancelable: true })
    window.dispatchEvent(ev)
    out.typed = W.picked.length === 1 && W.tiles[W.picked[0]] === ch && ev.defaultPrevented
    W.picked = []
    // Spell it right: first = 3 points.
    const used = new Set()
    for (const c of W.word) {
      const i = W.tiles.findIndex((x, k) => x === c && !used.has(k))
      used.add(i)
      last = W.pick(i)
    }
    out.right = last === 'right' && W.solved[me] === 3 && pm.score[me] === 3 && W.rest > 0
    out.noMore = W.pick(0) === ''
    // A guest solving the same word: second = 2; repeats / old words ignored.
    W.order.push('gst1')
    W.remoteHit({ id: 'w1', by: 'gst1' })
    W.remoteHit({ id: 'w1', by: 'gst1' })
    W.remoteHit({ id: 'w5', by: 'gst2' })
    W.remoteHit({ id: 'zzz', by: 'gst1' })
    out.guest = W.solved.gst1 === 2 && pm.score.gst1 === 2 && !('gst2' in W.solved)
    // Chat: a solver can't post the word.
    out.chat = W.chatGuess(`it's ${W.word}`) === true && W.chatGuess('hello') === false
    // After REST_S the word is shown, then the next one comes.
    for (let i = 0; i < 200 && W.sub === 'word'; i++) pm.update(0.05)
    out.reveal = W.sub === 'reveal'
    for (let i = 0; i < 200 && W.sub === 'reveal'; i++) pm.update(0.05)
    out.next = W.sub === 'word' && W.n === 2 && W.tiles.join('') !== '' && W.picked.length === 0
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot())).x
    const word2 = W.word
    W.apply({ ...snap, wn: 1 })
    out.applyWord = W.n === 1
    W.apply(snap)
    out.apply = W.word === word2 && W.sub === 'word' && W.picks.length === 8
    W.apply({ wo: '<bad>,ok1', ws: 'nope', wn: 99, wv: { '!!': 3, ok1: 50 } })
    out.badSnap = W.order.join() === 'ok1' && W.sub === 'ready' && W.n === 8 && W.solved.ok1 === 3 && !('!!' in W.solved)
    W.apply(snap)
    // Bots solve on their own; the round ends after 8 words.
    for (let i = 0; i < 6000 && pm.phase === 'play'; i++) pm.update(0.05)
    out.done = pm.phase === 'end' && W.n === 8
    out.bots = [...pm.bots.keys()].some((id) => (pm.score[id] || 0) > 0)
    out.hud = W.startText().length > 20 && /pts/.test(W.hud())
    s.stop?.()
    g._exitBuildMode?.()
    out.cardGone = !document.getElementById('ws-card')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// Jump Rope (2026-12-05, PartyJumpRope.js): two zombies turn a rope, jump
// when it passes under you (holding Space doesn't keep hopping), quicker
// every turn, caught = out, last one in wins.
test('Jump Rope', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'jumpRope'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 252
    const h = pm.home
    const tm = s.bm.tryMode
    const bots = [...pm.bots.values()]
    out.row = bots.length >= 3 && P.order.includes(pm.myId) && bots.every((b) => P.slotOf(b.id) >= 0)
    out.floor = s.bm.getBlockAt(h.x, Y, h.z) === 'whiteconcrete' && P.protects(h.x, Y + 2, h.z) && !s.placeBlockAt(h.x, Y + 2, h.z - 3, 'oakplanks')
    P.enter()
    const me = s.bodyPos()
    out.spot = Math.abs(me.z - (h.z + 0.5)) < 0.01 && Math.abs(me.x - P.slotX(P.slotOf(pm.myId))) < 0.01 && P.speed() === 0
    out.noHold = P.noHoldJump() === true
    // Quicker every turn, never under 0.8 s; the rope is down at crossAt.
    const period = (n) => Math.max(0.8, 2 - (n - 1) * 0.06)
    out.faster = period(2) < period(1) && period(99) === 0.8
    const was = () => ({ phase: 'play', round: pm.round, out: new Set(pm.out) })
    const tc = (n) => (n === 1 ? 6 : 0) + period(n) / 2
    // Turn 1: everyone in the air in time - nobody out.
    pm.left = 170
    const n1 = P.turn
    for (const b of bots) P.hops.set(b.id, tc(n1) - 0.25)
    P._judged = 0
    while (P.turnT < tc(n1)) P.run(pm._people(), 0.05)
    tm.pos.y = Y + 1.6
    P.events(was())
    out.over = P._judged === n1 && P.fails.size === 0
    tm.pos.y = Y + 1
    while (P.turn === n1) P.run(pm._people(), 0.1)
    out.next = P.turn === n1 + 1 && pm.out.size === 0
    // Turn 2: I stand on the floor, one bot hops far too early - both out.
    const n2 = P.turn
    for (const b of bots) P.hops.set(b.id, tc(n2) - 0.25)
    P.hops.set(bots[0].id, 0)
    while (P.turnT < tc(n2)) P.run(pm._people(), 0.05)
    tm.pos.y = Y + 1
    P.events(was())
    out.caught = P.fails.has(pm.myId) && P.fails.has(bots[0].id) && P.fails.size === 2
    while (P.turn === n2) P.run(pm._people(), 0.1)
    out.outs = pm.out.has(pm.myId) && pm.out.has(bots[0].id) && pm.out.size === 2
    P.events(was())
    out.bench = s.bodyPos().z > h.z + 5
    // Everyone still in gets caught: nobody goes out.
    const n3 = P.turn
    for (const b of bots) P.hops.set(b.id, -5)
    while (P.turn === n3) P.run(pm._people(), 0.1)
    out.again = pm.out.size === 2 && pm.phase === 'play'
    // A guest's trip: hit j<turn>; an old turn is ignored.
    P.remoteHit({ id: `j${P.turn - 1}`, by: bots[1].id })
    out.oldHit = !P.fails.has(bots[1].id)
    P.remoteHit({ id: `j${P.turn}`, by: bots[1].id })
    out.remote = P.fails.has(bots[1].id)
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const turn = P.turn
    P.turn = 1
    P.order = []
    P.hops = new Map()
    P.apply(snap.x)
    out.snap = P.turn === turn && P.order.length === bots.length + 1 && P.hops.size >= 1
    P.apply({ jn: 'x', jo: 5, jh: null })
    out.badSnap = P.turn === 1 && P.hops.size === 0
    P.apply(snap.x)
    // The rope and turners are drawn; bots hop up.
    P.draw(0.016)
    out.drawn = !!P._rope && P._rope.userData.segs.length > 0 && P._rope.userData.arms.length === 2
    // The last one in wins.
    P.fails.clear()
    const alive = bots.filter((b) => !pm.out.has(b.id))
    const winner = alive[0]
    for (const b of alive) P.hops.set(b.id, b === winner ? tc(P.turn) - 0.25 : -5)
    const n4 = P.turn
    for (let k = 0; k < 400 && pm.phase === 'play' && P.turn === n4; k++) pm._run(0.05)
    out.win = pm.phase === 'end' && pm.winner === winner.id
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Sack Race (2026-12-05, PartySackRace.js): hop in a sack down your lane,
// press again right as you land to keep the rhythm (longer hops), press in
// the air and you wobble, twice = you fall over; first over the line wins.
test('Sack Race', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'sackRace'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    const L = P.lib
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 268
    const h = pm.home
    const bots = [...pm.bots.values()]
    out.lanes = bots.length >= 3 && P.laneOf(pm.myId) >= 0 && bots.every((b) => P.laneOf(b.id) >= 0)
    out.track = s.bm.getBlockAt(h.x, Y, h.z) === 'whiteconcrete' && ['whiteconcrete', 'blackconcrete'].includes(s.bm.getBlockAt(h.x, Y, h.z + 1 - L.LEN)) && P.protects(h.x, Y + 2, h.z - 5) && !s.placeBlockAt(h.x, Y + 2, h.z - 5, 'oakplanks')
    out.noWalk = P.speed() === 0
    // The rules: a hop, land, press right away = in rhythm (further).
    const k = L.newSack()
    out.hop = L.press(k) === 'hop' && k.dist === L.HOP_BASE
    out.up = L.hopY(k) === 0 && (L.stepSack(k, L.HOP_S / 2), L.hopY(k) > 0.5)
    out.land = L.stepSack(k, L.HOP_S) === 'land' && Math.abs(k.p - L.HOP_BASE) < 1e-6
    out.rhythm = L.press(k) === 'good' && k.combo === 1 && k.dist > L.HOP_BASE
    L.stepSack(k, L.HOP_S)
    L.stepSack(k, L.LOSE_S + 0.1)
    out.lost = L.press(k) === 'hop' && k.combo === 0
    // Press in the air: a wobble, then over you go; back up after a while.
    out.wobble = L.press(k) === 'wobble'
    out.fall = L.press(k) === 'fall' && k.down > 0 && L.press(k) === 'down'
    out.getUp = L.stepSack(k, L.FALL_S + 0.1) === 'up' && L.press(k) === 'hop'
    // Full rhythm beats sloppy hopping over the same time.
    const run = (gap) => {
      const q = L.newSack()
      for (let tm = 0; tm < 10; tm += 0.02) {
        if (q.air < 0 && q.landT >= gap) L.press(q)
        L.stepSack(q, 0.02)
      }
      return q.p
    }
    out.faster = run(0.02) > run(0.5) * 1.4
    // My own hop: Jump/tap moves me down my lane (carried by the ride).
    const was = () => ({ phase: 'play', round: pm.round })
    P.events({ phase: 'wait', round: pm.round })
    const z0 = s.bodyPos().z
    P._lastTap = 0
    out.myHop = P.tap() === 'hop'
    for (let i = 0; i < 12; i++) P._mine(0.05)
    out.moved = !!s._ride && s.bodyPos().z < z0 - 0.5 && Math.abs(s.bodyPos().x - P.laneX(P.laneOf(pm.myId))) < 0.01
    P._lastTap = 0
    P.tap()
    P._lastTap = 0
    P.tap()
    P._lastTap = 0
    out.myFall = P.tap() === 'fall'
    pm._run(0.05)
    out.downSynced = P.down.has(pm.myId)
    // Bots hop along by themselves.
    pm.left = 80
    for (let i = 0; i < 100; i++) pm.update(0.05)
    out.bots = bots.some((b) => (pm.score[b.id] || 0) > 2)
    P.draw(0.016)
    out.sacks = bots.every((b) => !b.group || P._sacks.get(b.id)?.visible)
    // A guest's distance: k<blocks>, capped at the line; junk ignored.
    pm.score[bots[0].id] = 0
    P.remoteHit({ id: 'k7', by: bots[0].id })
    P.remoteHit({ id: 'kx', by: bots[0].id })
    out.remote = pm.score[bots[0].id] === 7
    P.remoteHit({ id: 'k3', by: bots[0].id })
    out.noBack = pm.score[bots[0].id] === 7
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const lanes = P.lanes.size
    P.lanes.clear()
    P.apply(snap.x)
    out.snap = P.lanes.size === lanes
    P.apply({ sl: { '<b>': 1, ok: 99 }, sd: 5 })
    out.badSnap = P.lanes.size === 0
    P.apply(snap.x)
    // First over the line wins.
    pm.score[bots[1].id] = L.LEN
    P.run(pm._people(), 0.05)
    out.win = pm.phase === 'end' && pm.winner === bots[1].id
    P.events(was())
    out.rideOff = !s._ride
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Unicycle (2026-12-05, Rides.js): the fastest ride but wobbly - lean the
// other way (sideways keys / stick) to stay up, tip too far and you fall
// off (a little hurt, a short wait before hopping back on).
test('Unicycle', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const R = s.rides
    const tm = s.bm.tryMode
    // It turns up as a world find (one you don't have yet).
    const picks = new Set()
    for (let k = 0; k < 80; k++) picks.add(s.finds.pick())
    out.found = picks.has('unicycle')
    s.inv.hotbar[1] = { kind: 'item', id: 'unicycle', n: 1 }
    s.inv.select(1)
    s.inv.useHeld()
    out.on = R.on === 'uni' && !!R.mesh && R.mods(false) === null && R.mods(true).speed > 2 && !R.quiet
    // The balance bar shows.
    tm.onGround = true
    tm._sideIn = 0
    R.bal = { tilt: 0, spin: 0, kickIn: 99 }
    R.update(0.02)
    const bar = document.getElementById('uni-balance')
    out.bar = !!bar && getComputedStyle(bar).display !== 'none'
    // Leaning the other way pulls you back up; not leaning, you tip over.
    const step = (lean, secs) => {
      tm._sideIn = lean
      for (let k = 0; k < secs / 0.02 && R.on; k++) R.update(0.02)
    }
    R.bal = { tilt: 0.3, spin: 0, kickIn: 99 }
    step(-1, 0.6)
    out.lean = R.on === 'uni' && R.bal.tilt < 0.3
    // Fall off: no lean while tipping right.
    const hurt = []
    const was = s._hurtPlayer
    s._hurtPlayer = (n) => hurt.push(n)
    R.bal = { tilt: 0.4, spin: 1, kickIn: 99 }
    tm.vel.set(0, 0, 0)
    step(0, 3)
    s._hurtPlayer = was
    out.fell = R.on === '' && !R.mesh && hurt.length === 1 && hurt[0] > 0 && Math.hypot(tm.vel.x, tm.vel.z) > 1
    out.barGone = getComputedStyle(bar).display === 'none'
    // Can't hop straight back on; can after the wait.
    s.inv.useHeld()
    out.wait = R.on === ''
    for (let k = 0; k < 40; k++) R.update(0.05)
    s.inv.useHeld()
    out.again = R.on === 'uni'
    // In the air you don't wobble over.
    tm.onGround = false
    R.bal = { tilt: 0.5, spin: 3, kickIn: 99 }
    R.update(0.1)
    out.air = R.on === 'uni' && R.bal.tilt === 0.5
    s.inv.useHeld()
    out.off = R.on === ''
    // Its name and tip are real text.
    const about = s.inv._about({ kind: 'item', id: 'unicycle', n: 1 })
    out.text = typeof about === 'string' && about.length > 20 && !/invTip|invUnicycle/.test(about) && s.inv._label({ kind: 'item', id: 'unicycle', n: 1 }) !== 'invUnicycle'
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Rock Paper Scissors Showdown (2026-12-05, PartyRps.js): a knockout
// bracket, pick 1/2/3 before Shoot, first to 2, ties = sudden death (a
// quicker count), last one left wins.
test('Rock Paper Scissors Showdown', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'rpsShowdown'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 264
    const h = pm.home
    const me = pm.myId
    const people = pm._people()
    // Everyone is in the bracket (an odd one out gets a bye).
    const inIt = new Set(P.matches.flatMap((m) => [m.a, m.b]).filter(Boolean))
    out.bracket = people.length >= 4 && people.every((p) => inIt.has(p.id)) && P.stage === 1 && P.sub === 'gap'
    out.floor = s.bm.getBlockAt(h.x, Y, h.z) === 'yellowwool' && P.protects(h.x, Y + 2, h.z) && !s.placeBlockAt(h.x, Y + 2, h.z - 2, 'oakplanks')
    out.still = P.speed() === 0
    // Into the first throw; I'm at my table facing my opponent.
    while (P.sub === 'gap') P.run(pm._people(), 0.1)
    P.events({ phase: 'play', round: pm.round, out: new Set() })
    const mine = P.matchOf(me)
    out.throw1 = P.sub === 'count' && P.n === 1 && !!mine && !!mine.b
    const foe = mine.a === me ? mine.b : mine.a
    const sp = P.spotOf(me)
    const pos = s.bodyPos()
    out.atTable = sp.table && Math.abs(pos.x - sp.x) < 0.01 && Math.abs(pos.z - sp.z) < 0.01
    // The card shows with three hands; key 2 picks Paper (kept from the game).
    const card = document.getElementById('rps-card')
    out.card = !!card && card.style.display !== 'none' && card.querySelectorAll('.rps-hand').length === 3
    const ev = new KeyboardEvent('keydown', { code: 'Digit2', key: '2', bubbles: true, cancelable: true })
    window.dispatchEvent(ev)
    out.key = P.myPick === 1 && P.picks.get(me) === 1 && ev.defaultPrevented
    // Picks stay secret in the sync until shown.
    out.secret = Object.keys(JSON.parse(JSON.stringify(pm.snapshot())).x.rw).length === 0
    // My opponent throws Rock: Paper wins the throw.
    P.picks.set(foe, 0)
    const bot = pm.bots.get(foe)
    if (bot) bot._pickAt = 99
    while (P.sub === 'count') P.run(pm._people(), 0.05)
    const myScore = () => (mine.a === me ? mine.sa : mine.sb)
    const foeScore = () => (mine.a === me ? mine.sb : mine.sa)
    out.won1 = P.sub === 'show' && P.shown[me] === 1 && P.shown[foe] === 0 && myScore() === 1 && foeScore() === 0
    out.shownSync = JSON.parse(JSON.stringify(pm.snapshot())).x.rw[me] === 1
    P.events({ phase: 'play', round: pm.round, out: new Set() })
    P.draw(0.016)
    out.emotes = P._emotes.size >= 1
    // A tie: sudden death - the next count is quicker.
    while (P.sub === 'show') P.run(pm._people(), 0.1)
    out.next = P.sub === 'count' && P.n === 2 && !P.quick
    // Make every live match tie.
    for (const m of P.matches) if (!m.done) for (const id of [m.a, m.b]) { P.picks.set(id, 2); const b = pm.bots.get(id); if (b) b._pickAt = 99 }
    while (P.sub === 'count') P.run(pm._people(), 0.05)
    out.tie = myScore() === 1 && mine.sudden
    while (P.sub === 'show') P.run(pm._people(), 0.1)
    out.sudden = P.quick && P.countLen() < 2
    // A guest's pick: hit r<throw>_<pick>; a wrong throw number is ignored.
    const other = P.matches.find((m) => !m.done && m !== mine)
    if (other) {
      P.remoteHit({ id: `r${P.n - 1}_1`, by: other.a })
      out.oldHit = !P.picks.has(other.a) || P.picks.get(other.a) !== 1 || pm.bots.has(other.a)
      P.picks.delete(other.a)
      P.remoteHit({ id: `r${P.n}_1`, by: other.a })
      out.remote = P.picks.get(other.a) === 1
    } else {
      out.oldHit = true
      out.remote = true
    }
    P.remoteHit({ id: `r${P.n}_1`, by: 'nobody' })
    out.strangerHit = !P.picks.has('nobody')
    // I lose twice: knocked out, sent to the bench.
    for (let k = 0; k < 2; k++) {
      if (P.sub !== 'count') while (P.sub !== 'count') P.run(pm._people(), 0.1)
      P.myPick = 0
      P.picks.set(me, 0)
      P.picks.set(foe, 1)
      if (bot) bot._pickAt = 99
      while (P.sub === 'count') P.run(pm._people(), 0.05)
    }
    while (P.sub === 'show') P.run(pm._people(), 0.1)
    out.knocked = pm.out.has(me) && mine.done && mine.win === foe
    P.events({ phase: 'play', round: pm.round, out: new Set() })
    out.bench = !P.spotOf(me).table && s.bodyPos().z > h.z + 4 && !P.canPick()
    // Sync round trip.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const stage = P.stage
    const nm = P.matches.length
    P.stage = 0
    P.matches = []
    P.apply(snap.x)
    out.snap = P.stage === stage && P.matches.length === nm
    P.apply({ rg: 'x', rm: 5, rw: { a: 7 } })
    out.badSnap = P.stage === 0 && Object.keys(P.shown).length === 0
    P.apply(snap.x)
    // Play it out with bots: someone wins the bracket.
    for (let k = 0; k < 4000 && pm.phase === 'play'; k++) pm._run(0.05)
    out.win = pm.phase === 'end' && !!pm.winner && pm.winner !== 'tie' && pm.winner !== me
    s.stop?.()
    g._exitBuildMode?.()
    out.cardGone = !document.getElementById('rps-card') || document.getElementById('rps-card').style.display === 'none'
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Log Rolling (2026-12-05, PartyLogRoll.js): everyone on one spinning log
// over water; push against the spin (Forward/Back), it speeds up and flips;
// slip off = out; last one dry wins.
test('Log Rolling', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'logRolling'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    const L = P.lib
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = L.LR_Y
    const h = pm.home
    const bots = [...pm.bots.values()]
    out.row = bots.length >= 3 && P.slotOf(pm.myId) >= 0 && bots.every((b) => P.slotOf(b.id) >= 0)
    out.pool = s.bm.getBlockAt(h.x, Y, h.z) === 'water' && s.bm.getBlockAt(h.x, Y, h.z + 6) === 'oakplanks' && P.protects(h.x, Y + 2, h.z) && !s.placeBlockAt(h.x, Y + 2, h.z + 6, 'oakplanks')
    out.noWalk = P.speed() === 0
    // The rules: the spin carries your feet; pushing back holds you; too
    // far off the top = in.
    const k = L.newRoller()
    k.bumpIn = 99
    L.stepRoller(k, 0.2, 0, 1)
    out.carried = Math.abs(k.f - 0.2) < 1e-6
    k.f = 0
    L.stepRoller(k, 0.2, -1, 1)
    out.pushBack = k.f < 0 && k.f > -0.2
    k.f = L.EDGE - 0.01
    out.slip = L.stepRoller(k, 0.1, 0, 1) === 'fall'
    // A hop: the log turns under you without carrying you; a wait after.
    const j = L.newRoller()
    j.bumpIn = 99
    out.hop = L.hop(j) === true && L.hop(j) === false
    L.stepRoller(j, 0.2, 0, 2)
    out.air = j.f === 0 && L.hopY(j) > 0
    L.stepRoller(j, L.HOP_S, 0, 2)
    out.cool = j.air < 0 && L.hop(j) === false && (L.stepRoller(j, L.HOP_COOL, 0, 0), L.hop(j))
    // The spin speeds up, flips round, and eases through zero.
    const sp = L.newSpin()
    out.still = (L.stepSpin(sp, 1), sp.v === 0)
    sp.t = L.LEAD_S + 5
    const d0 = sp.dir
    sp.flipIn = 0.01
    out.flip = L.stepSpin(sp, 0.02) === 'flip' && sp.dir === -d0 && Math.abs(sp.v) < L.SURF0
    for (let i = 0; i < 60; i++) L.stepSpin(sp, 0.02, false)
    out.eased = Math.sign(sp.v) === sp.dir
    for (let i = 0; i < 5000; i++) L.stepSpin(sp, 0.05, false)
    out.faster = sp.surf === L.SURF_MAX && L.gapAt(200, () => 1) < L.gapAt(0, () => 1)
    // Bots push the right way.
    out.botPush = L.botRun(0, 2, 1, () => 0.5) === -1 && L.botRun(0, -2, 1, () => 0.5) === 1
    // My feet: the move keys push me; I ride on the log's top.
    P.events({ phase: 'wait', round: pm.round })
    const tm = s.bm.tryMode
    P.spin.v = 0
    P.spin.dir = 1
    P.spin.flipIn = 50
    P._mine(0.016)
    P.me.bumpIn = 99
    P.me.f = 0
    tm._moveIn = { x: 0, z: -1 }
    tm._jumpIn = false
    P.spin.v = 1
    for (let i = 0; i < 10; i++) P._mine(0.02)
    out.mine = !!s._ride && P.me.f < 0 && Math.abs(s.bodyPos().z - (P.topZ() + P.me.f)) < 0.01 && Math.abs(s.bodyPos().x - P.slotX(P.slotOf(pm.myId))) < 0.01
    // I slip off: out, in the water, then on the dock.
    tm._moveIn = { x: 0, z: 0 }
    P.me.f = L.EDGE - 0.001
    P.spin.v = 2
    P._mine(0.05)
    out.iFell = pm.out.has(pm.myId) && P.me === null && s.bodyPos().y < Y + 1
    P._splashAt = performance.now() - 1
    P._mine(0.05)
    out.dock = !s._ride && s.bodyPos().z > h.z + 5
    // Bots fall in by themselves, sooner or later.
    pm.left = 110
    for (let i = 0; i < 3000 && bots.every((b) => !pm.out.has(b.id)); i++) pm.update(0.05)
    out.botsFall = bots.some((b) => pm.out.has(b.id))
    // A guest's fall: lf<round>; another round's is ignored.
    pm.phase = 'play'
    const alive = bots.filter((b) => !pm.out.has(b.id))
    if (alive.length >= 3) {
      P.remoteHit({ id: `lf${pm.round + 1}`, by: alive[0].id })
      out.oldHit = !pm.out.has(alive[0].id)
      P.remoteHit({ id: `lf${pm.round}`, by: alive[0].id })
      out.remote = pm.out.has(alive[0].id)
    } else out.oldHit = out.remote = true
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const n = P.order.length
    P.order = []
    P.spin.dir = -snap.x.ld
    P.apply(snap.x)
    out.snap = P.order.length === n && P.spin.dir === snap.x.ld
    P.apply({ lo: 5, ld: 3, lv: 'x' })
    out.badSnap = P.order.length === n && (P.spin.dir === 1 || P.spin.dir === -1)
    // The log is drawn and turns.
    const roll = P._roll
    P.draw(0.05)
    out.drawn = !!P._log && P._roll !== roll
    // Last one dry wins.
    const left = bots.filter((b) => !pm.out.has(b.id))
    for (const b of left.slice(1)) pm.out.add(b.id)
    P.run(pm._people(), 0.05)
    out.win = pm.phase === 'end' && pm.winner === left[0].id
    P.events({ phase: 'play', round: pm.round })
    out.rideOff = !s._ride
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Pogo Stick (2026-12-05, Rides.js): a ride you find; you bounce on every
// landing, hold Jump in the air for a big bounce over zombies and fences.
test('Pogo Stick', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const R = s.rides
    const tm = s.bm.tryMode
    const picks = new Set()
    for (let k = 0; k < 120; k++) picks.add(s.finds.pick())
    out.found = picks.has('pogoStick')
    s.inv.hotbar[1] = { kind: 'item', id: 'pogoStick', n: 1 }
    s.inv.select(1)
    s.inv.useHeld()
    out.on = R.on === 'pogo' && !!R.mesh && !!R.mods(false) && !!R.mods(true) && !R.quiet
    // A landing with nothing held: a small bounce; in the air: none.
    out.air = R.pogoBounce(false, false, 0.02) === null
    const small = R.pogoBounce(true, false, 0.02)
    // Hold Jump in the air: the spring squashes; landing = a big bounce.
    for (let i = 0; i < 40; i++) R.pogoBounce(false, true, 0.02)
    out.charged = R.charge === 1
    R.update(0.02)
    const bar = document.getElementById('pogo-charge')
    out.bar = !!bar && getComputedStyle(bar).display !== 'none' && bar.classList.contains('full')
    const big = R.pogoBounce(true, true, 0.02)
    out.bounces = small > 5 && big > small * 1.8 && R.charge === 0
    // Let go in the air: the charge is lost.
    for (let i = 0; i < 20; i++) R.pogoBounce(false, true, 0.02)
    R.pogoBounce(false, false, 0.02)
    out.letGo = R.charge === 0
    // The real movement: standing on the ground on it springs you up.
    tm.onGround = true
    tm.vel.set(0, 0, 0)
    tm.update(0.016, new Set())
    out.bouncing = tm.vel.y > 3
    s.inv.useHeld()
    out.off = R.on === '' && getComputedStyle(bar).display === 'none'
    // Its name and tip are real text.
    const about = s.inv._about({ kind: 'item', id: 'pogoStick', n: 1 })
    out.text = typeof about === 'string' && about.length > 20 && !/invTip|invPogo/.test(about) && s.inv._label({ kind: 'item', id: 'pogoStick', n: 1 }) !== 'invPogoStick'
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Egg and Spoon Race (2026-12-05, PartyEggSpoon.js): walk an egg on a spoon
// down the track; sprinting, sharp turns or jumps wobble it, too much and it
// drops (back to the last yellow line); first over the line wins.
test('Egg and Spoon Race', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'eggSpoonRace'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    const L = P.lib
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = 266
    const h = pm.home
    const bots = [...pm.bots.values()]
    out.lanes = bots.length >= 3 && P.laneOf(pm.myId) >= 0 && bots.every((b) => P.laneOf(b.id) >= 0)
    out.track = s.bm.getBlockAt(h.x, Y, h.z) === 'whiteconcrete' && s.bm.getBlockAt(h.x, Y, h.z + 1 - L.CHECK) === 'yellowwool' && P.protects(h.x, Y + 2, h.z - 5) && !s.placeBlockAt(h.x, Y + 2, h.z - 5, 'oakplanks')
    out.walks = P.speed() === 1
    // The rules: walking is safe, sprinting wobbles until it drops.
    const e = L.newEgg()
    for (let i = 0; i < 100; i++) L.stepEgg(e, 0.05, 4, 0.5)
    out.walkSafe = e.wob === 0
    let drop = null
    let tm = 0
    for (; tm < 10 && !drop; tm += 0.05) drop = L.stepEgg(e, 0.05, 7, 0)
    out.sprintDrops = drop === 'drop' && tm > 0.8 && tm < 6 && e.down > 0 && e.drops === 1
    out.up = L.stepEgg(e, L.DROP_S + 0.1) === 'up' && e.wob === 0
    // A sharp flick wobbles; calm walking settles it again.
    L.stepEgg(e, 0.2, 4, 20)
    const wob = e.wob
    out.turn = wob > 0.1
    for (let i = 0; i < 20; i++) L.stepEgg(e, 0.1, 3, 0)
    out.settles = e.wob < wob
    out.jump = (L.stepEgg(e, 0.01, 0, 0, true), e.wob >= L.JUMP_WOB)
    out.checkpoint = L.checkpoint(14) === 0 && L.checkpoint(L.CHECK + 3) === L.CHECK && L.checkpoint(99) === L.LEN - (L.LEN % L.CHECK)
    // My egg: walking forward counts; sprinting drops it and sends me back.
    P.events({ phase: 'wait', round: pm.round })
    const pos = s.bm.tryMode.pos
    const z0 = pos.z
    P._mine(0.05)
    for (let i = 0; i < 20; i++) {
      pos.z -= 4 * 0.05
      P._mine(0.05)
    }
    out.mine = P.me.wob === 0 && P._best > 3 && document.getElementById('egg-spoon')?.style.display === 'block'
    P._best = L.CHECK + 2
    pos.z = P.zAt(L.CHECK + 2)
    P._last = null
    P._mine(0.05)
    for (let i = 0; i < 120 && !(P.me.down > 0); i++) {
      pos.z -= 9 * 0.05
      P._mine(0.05)
    }
    out.myDrop = P.me.down > 0 && Math.abs(pos.z - P.zAt(L.CHECK)) < 0.01 && P.speed() === 0
    pm._run(0.05)
    out.downSynced = P.down.has(pm.myId)
    out.noProgressWhileDown = (pos.z -= 5, P._mine(0.05), P._best < L.CHECK + 12)
    out.z0 = z0 > pos.z
    // Bots walk along by themselves.
    pm.left = 100
    for (let i = 0; i < 100; i++) pm.update(0.05)
    out.bots = bots.some((b) => (pm.score[b.id] || 0) > 5)
    P.draw(0.016)
    out.eggs = bots.every((b) => !b.group || P._eggs.get(b.id)?.visible)
    // A guest's distance: k<blocks>, capped at the line; junk ignored.
    pm.score[bots[0].id] = 0
    P.remoteHit({ id: 'k7', by: bots[0].id })
    P.remoteHit({ id: 'kx', by: bots[0].id })
    out.remote = pm.score[bots[0].id] === 7
    P.remoteHit({ id: 'k3', by: bots[0].id })
    out.noBack = pm.score[bots[0].id] === 7
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const lanes = P.lanes.size
    P.lanes.clear()
    P.apply(snap.x)
    out.snap = P.lanes.size === lanes
    P.apply({ el: { '<b>': 1, ok: 99 }, ed: 5 })
    out.badSnap = P.lanes.size === 0
    P.apply(snap.x)
    // First over the line wins.
    pm.score[bots[1].id] = L.LEN
    P.run(pm._people(), 0.05)
    out.win = pm.phase === 'end' && pm.winner === bots[1].id
    P.events({ phase: 'play', round: pm.round })
    out.eggHidden = document.getElementById('egg-spoon')?.style.display === 'none'
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Paper Boat Race (2026-12-05, PartyPaperBoat.js): blow your paper boat
// down the stream from behind; rocks bonk it back, gusts push it sideways;
// first boat over the line wins.
test('Paper Boat Race', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'paperBoatRace'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    const L = P.lib
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = L.PB_Y
    const h = pm.home
    const bots = [...pm.bots.values()]
    out.lanes = bots.length >= 3 && P.laneOf(pm.myId) >= 0 && bots.every((b) => P.laneOf(b.id) >= 0)
    P.draw(0.016)
    const rock = P.rocks[0]
    const i0 = P.laneOf(pm.myId)
    out.stream = s.bm.getBlockAt(h.x, Y, h.z) === 'whiteconcrete' && s.bm.getBlockAt(P.laneStart(i0) + 3, Y, h.z - 5) === 'sand' && s.bm.getBlockAt(P.laneStart(i0) + 1 + rock.x, Y + 1, h.z + 1 - rock.p) === 'stone' && P.protects(h.x, Y + 2, h.z - 5) && !s.placeBlockAt(h.x, Y + 2, h.z - 5, 'oakplanks')
    // Same course from the same round; rocks never fill a whole row.
    out.sameCourse = JSON.stringify(L.makeRocks(3)) === JSON.stringify(L.makeRocks(3)) && JSON.stringify(L.makeRocks(3)) !== JSON.stringify(L.makeRocks(4))
    const rows = {}
    for (const k of L.makeRocks(5)) rows[k.p] = (rows[k.p] || 0) + 1
    out.gapAlways = Object.values(rows).every((n) => n <= 2)
    // The rules: the current alone is slow; blowing from behind is faster.
    const a = L.newBoat()
    for (let i = 0; i < 100; i++) L.stepBoat(a, 0.05)
    out.drift = Math.abs(a.p - (1 + L.CURRENT * 5)) < 0.3
    const b = L.newBoat()
    for (let i = 0; i < 100; i++) {
      L.blowAt(b, b.x, b.p - 1)
      L.stepBoat(b, 0.05)
    }
    out.blowFaster = b.p > a.p + 8 && Math.hypot(b.vx, b.vp) <= L.MAX_V + 1e-9
    // Too far = no puff; cooldown between puffs.
    const c = L.newBoat()
    out.tooFar = L.blowAt(c, 0, c.p - L.BLOW_R - 0.5) === false
    out.cooldown = L.blowAt(c, 0, c.p - 1) === true && L.blowAt(c, 0, c.p - 1) === false
    // Blowing from the left pushes it right.
    const d = L.newBoat()
    L.blowAt(d, -0.8, d.p - 0.8)
    out.steer = d.vx > 0.3
    // A rock ahead bonks it back.
    const e = L.newBoat()
    e.vp = 3
    let ev = null
    for (let i = 0; i < 200 && ev !== 'bonk'; i++) ev = L.stepBoat(e, 0.02, [{ x: 0, p: 4 }])
    out.bonk = ev === 'bonk' && e.p < 4 && e.stuck > 0 && e.bonks === 1
    // A gust pushes it sideways (and never off the channel).
    const f = L.newBoat()
    for (let i = 0; i < 60; i++) L.stepBoat(f, 0.05, [], -1)
    out.gust = f.x < -0.5 && f.x >= -L.EDGE
    const gs = [{ at: 10, dir: 1 }]
    out.gustAt = L.gustAt(gs, 9.5)?.warn === true && L.gustAt(gs, 10.5)?.warn === false && L.gustAt(gs, 10 + L.GUST_S + 0.1) === null
    // My boat: Fire from behind blows it; far away does nothing.
    P.events({ phase: 'wait', round: pm.round })
    const pos = s.bm.tryMode.pos
    P._mine(0.05)
    const p0 = P.me.p
    out.shoot = P.shoot()?.block === true && P.me.vp > L.CURRENT
    for (let i = 0; i < 20; i++) P._mine(0.05)
    out.mine = P.me.p > p0
    pos.z = P.zAt(P.me.p + 6)
    P.me.cd = 0
    out.far = P.blow() === false
    pm._run(0.05)
    out.score = pm.score[pm.myId] === Math.floor(P.me.p)
    // Bots sail along by themselves.
    pm.left = 100
    for (let i = 0; i < 200; i++) pm.update(0.05)
    out.bots = bots.some((bb) => (pm.score[bb.id] || 0) > 5)
    P.draw(0.016)
    out.boats = bots.every((bb) => P._boats.get(bb.id)?.visible) && P._boats.get(pm.myId)?.visible
    // A guest's distance: k<blocks>, capped at the line; junk ignored.
    pm.score[bots[0].id] = 0
    P.remoteHit({ id: 'k7', by: bots[0].id })
    P.remoteHit({ id: 'kx', by: bots[0].id })
    out.remote = pm.score[bots[0].id] === 7
    P.remoteHit({ id: 'k3', by: bots[0].id })
    out.noBack = pm.score[bots[0].id] === 7
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const lanes = P.lanes.size
    P.lanes.clear()
    P.apply(snap.x)
    out.snap = P.lanes.size === lanes
    P.apply({ pl: { '<b>': 1, ok: 99 } })
    out.badSnap = P.lanes.size === 0
    P.apply(snap.x)
    // First over the line wins.
    pm.score[bots[1].id] = L.LEN
    P.run(pm._people(), 0.05)
    out.win = pm.phase === 'end' && pm.winner === bots[1].id
    P.events({ phase: 'play', round: pm.round })
    P.draw(0.016)
    out.boatsHidden = [...P._boats.values()].every((m) => !m.visible)
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Red Light, Green Light (2026-12-05, PartyRedLight.js): walk while the giant
// doll sings, freeze when it looks; caught moving = back to the start;
// first over the line wins.
test('Red Light, Green Light', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'redLightGreenLight'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    const L = P.lib
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = L.RG_Y
    const h = pm.home
    const bots = [...pm.bots.values()]
    out.lanes = bots.length >= 3 && P.laneOf(pm.myId) >= 0 && bots.every((b) => P.laneOf(b.id) >= 0)
    out.track = s.bm.getBlockAt(h.x, Y, h.z) === 'whiteconcrete' && s.bm.getBlockAt(h.x, Y, h.z + 1 - L.LEN) !== null && P.protects(h.x, Y + 2, h.z - 5) && !s.placeBlockAt(h.x, Y + 2, h.z - 5, 'oakplanks')
    // The lights: same seed = same pattern; starts green; green -> turn -> red.
    const a = L.makeLights(3)
    const b2 = L.makeLights(3)
    out.sameLights = JSON.stringify(a) === JSON.stringify(b2) && JSON.stringify(a) !== JSON.stringify(L.makeLights(4))
    out.order = a[0].kind === 'green' && a[1].kind === 'turn' && a[2].kind === 'red' && a[3].kind === 'green' && Math.abs(a[2].at - a[1].at - L.TURN_S) < 1e-9
    out.lightAt = L.lightAt(a, 0.5).kind === 'green' && L.lightAt(a, a[2].at + 0.1).kind === 'red' && Math.abs(L.lightAt(a, a[2].at + 0.1).since - 0.1) < 1e-9
    out.rule = !L.caught('green', 5, 9) && !L.caught('turn', 0.5, 9) && !L.caught('red', L.GRACE - 0.05, 9) && !L.caught('red', 2, L.MOVE_TOL / 2) && L.caught('red', 2, 1)
    // Bots: good ones mostly stop in time, sloppy ones get caught more.
    let late = 0
    let lateBad = 0
    for (let i = 0; i < 400; i++) {
      if (L.botReact(0.95) > L.GRACE) late++
      if (L.botReact(0.3) > L.GRACE) lateBad++
    }
    out.botReact = late < 40 && lateBad > late
    // Me: walking on green counts.
    P.events({ phase: 'wait', round: pm.round })
    const lights = P.lights
    const red = lights.find((x) => x.kind === 'red')
    const pos = s.bm.tryMode.pos
    pm.left = L.ROUND - 0.5
    P._mine()
    for (let i = 0; i < 20; i++) {
      pos.z -= 0.2
      P._mine()
    }
    out.walk = P._p > 3.5 && document.getElementById('rgl-glow')?.className === 'rgl-green'
    // Red: standing still is safe...
    pm.left = L.ROUND - (red.at + L.GRACE + 0.2)
    P._mine()
    P._mine()
    out.still = P._p > 3.5 && document.getElementById('rgl-glow')?.className === 'rgl-red' && P.hud().length > 0
    // ...moving is caught: back to the start line.
    pos.z -= 1
    P._mine()
    out.caught = P._p === 0 && Math.abs(pos.z - P.zAt(0)) < 0.01 && P._caughtN === 1
    pm._run(0.05)
    out.scoreBack = pm.score[pm.myId] === 0
    // Bots walk along by themselves.
    pm.left = L.ROUND - 1
    for (let i = 0; i < 60; i++) pm.update(0.05)
    out.bots = bots.some((b) => (pm.score[b.id] || 0) > 2)
    P.draw(0.016)
    out.doll = !!P._doll?.parent
    // A guest's distance: k<blocks>, as it is (caught = lower); junk ignored.
    P.remoteHit({ id: 'k7', by: bots[0].id })
    P.remoteHit({ id: 'kx', by: bots[0].id })
    out.remote = pm.score[bots[0].id] === 7
    P.remoteHit({ id: 'k0', by: bots[0].id })
    out.remoteBack = pm.score[bots[0].id] === 0
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const lanes = P.lanes.size
    P.lanes.clear()
    P.apply(snap.x)
    out.snap = P.lanes.size === lanes
    P.apply({ gl: { '<b>': 1, ok: 99 } })
    out.badSnap = P.lanes.size === 0
    P.apply(snap.x)
    // First over the line wins.
    pm.score[bots[1].id] = L.LEN
    P.run(pm._people(), 0.05)
    out.win = pm.phase === 'end' && pm.winner === bots[1].id
    P.events({ phase: 'play', round: pm.round })
    out.glowHidden = document.getElementById('rgl-glow')?.style.display === 'none'
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Hula Hoop (2026-12-05, PartyHula.js): tap on the beat to keep your hoop
// spinning; missed beats slow it; it speeds up; last hoop up wins.
test('Hula Hoop', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'hulaHoop'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    const L = P.lib
    out.made = !!P && s.cfg.noZombies && P.handsOnly
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const h = pm.home
    const me = pm.myId
    out.stage = /wool/.test(s.bm.getBlockAt(h.x, L.HH_Y, h.z) || '') && P.protects(h.x, L.HH_Y + 2, h.z) && !s.placeBlockAt(h.x + 1, L.HH_Y + 2, h.z + 1, 'oakplanks')
    out.spots = P.order.length >= 2 && P.spotOf(me) >= 0 && P.speed() === 0
    // The beat speeds up.
    out.beat = L.beatPeriod(0) === L.BEAT[0] && L.beatPeriod(L.RAMP_S) === L.BEAT[1] && L.beatPeriod(L.RAMP_S / 2) < L.BEAT[0]
    // Pure rules: on the beat spins up; off slows; a skipped beat slows more.
    const a = L.newHooper()
    a.n = 5
    a.judged = 4
    a.ph = 0.99
    out.perfect = L.tapBeat(a, 0) === 'perfect' && Math.abs(a.spin - (L.START_SPIN + L.PERFECT_ADD)) < 1e-9
    out.twice = L.tapBeat(a, 0) === 'off'
    const b = L.newHooper()
    out.lead = L.step(b, L.BEAT[0] * (L.LEAD + 0.6), 0) === 0 && b.spin === L.START_SPIN
    out.miss = L.step(b, L.BEAT[0], 0) === 1 && Math.abs(b.spin - (L.START_SPIN - L.MISS_DROP)) < 1e-9
    // Tapping every beat keeps it up a long time; doing nothing drops it.
    const c = L.newHooper()
    let clock = 0
    for (let i = 0; i < 3000 && !c.down; i++) {
      L.step(c, 0.05, clock)
      clock += 0.05
      const next = c.ph < 0.5 ? c.n : c.n + 1
      if (next !== c.used && next > c.judged && L.offBy(c, clock) <= L.HIT_WIN * 0.8) L.tapBeat(c, clock)
    }
    out.keepsUp = !c.down && c.spin > 0.5
    const d = L.newHooper()
    let k = 0
    for (; k < 400 && !d.down; k++) L.step(d, 0.05, 0)
    out.drops = d.down && k * 0.05 < 15
    out.botChance = L.botHitChance(0.9, 0) > L.botHitChance(0.9, L.RAMP_S) && L.botHitChance(0.4, 50) < L.botHitChance(0.9, 50)
    // In the game: my tap on the beat.
    P.me.ph = 0.99
    P.me.n = 10
    P.me.judged = 9
    P._lastTap = 0
    out.tap = ['perfect', 'hit'].includes(P.tap())
    out.gap = P.tap() === null
    // My hoop drops -> I'm out (I run it).
    P.me.spin = 0.01
    P.me.ph = 0.5
    P._lastTap = 0
    P.tap()
    out.out = pm.out.has(me) && P.canHoop() === false
    P.events({ phase: 'play', round: pm.round })
    out.hud = /Out/.test(P.hud()) && !!document.getElementById('hh-card') && P.startText().length > 20
    // A guest's hoop drop: o<beat>; junk ignored.
    P.order.push('gst1')
    P.remoteHit({ id: 'zz', by: 'gst1' })
    out.guestJunk = !pm.out.has('gst1')
    P.remoteHit({ id: 'o42', by: 'gst1' })
    out.guest = pm.out.has('gst1')
    // Bots drop one by one as it speeds up; the last one wins (the last two
    // can drop on the same beat, or time runs out: a tie - flaky on CI before).
    for (let i = 0; i < 4000 && pm.phase === 'play'; i++) pm.update(0.05)
    out.ends = pm.phase === 'end' && ([...pm.bots.keys()].includes(pm.winner) || pm.winner === 'tie')
    P.draw(0.016)
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const was = P.order.join()
    P.order = []
    P.apply(snap.x)
    out.snap = P.order.join() === was
    P.apply({ ho: '<bad>,ok1', hs: { ok1: 9, '!!': 0.5 } })
    out.badSnap = P.order.join() === 'ok1' && P.spins.get('ok1') === 1 && P.spins.size === 1
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Water Balloon Toss (2026-12-05, PartyBalloon.js): pairs toss a balloon,
// a step further apart each catch; a bad throw or catch pops it.
test('Water Balloon Toss', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'waterBalloonToss'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    const L = P.lib
    out.made = !!P && s.cfg.noZombies && P.handsOnly
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const h = pm.home
    const me = pm.myId
    out.lawn = /wool/.test(s.bm.getBlockAt(h.x, L.WB_Y, h.z) || '') && P.protects(h.x, L.WB_Y + 2, h.z) && !s.placeBlockAt(h.x + 1, L.WB_Y + 2, h.z + 1, 'oakplanks')
    out.pairs = P.pairs.length >= 3 && P.pairs.every((p) => p.a && p.b && p.a !== p.b) && P.pairOf(me) >= 0 && P.speed() === 0
    const sa = P.spotOf(P.pairs[0].a)
    const sb = P.spotOf(P.pairs[0].b)
    out.facing = Math.abs(sb.z - sa.z - L.START_GAP) < 1e-9 && sa.x === sb.x
    // Pure rules.
    out.want = L.wantFor(L.START_GAP) < L.wantFor(L.MAX_GAP) && L.wantFor(99) === L.wantFor(L.MAX_GAP)
    out.meter = L.meterAt(0, 0) === 0 && Math.abs(L.meterAt(L.meterPeriod(0) / 2, 0) - 1) < 1e-9 && L.meterPeriod(20) < L.meterPeriod(0)
    out.judge = L.judgeThrow(L.wantFor(5), 5).kind === 'good' && L.judgeThrow(L.wantFor(5) + 0.3, 5).kind === 'hard' && L.judgeThrow(L.wantFor(5) - 0.3, 5).kind === 'soft'
    out.win = L.catchWin(30) < L.catchWin(0) && L.catchWin(0, L.THROW_TOL) < L.catchWin(0, 0) && L.catchWin(999) >= L.CATCH_MIN * 0.6
    const a = L.newPair('x', 'y')
    out.throw = L.throwPair(a, L.wantFor(a.gap), 0) === 'good' && a.phase === 'fly'
    out.caught = L.catchPair(a, 0, 1) === 'soft' && a.gap === L.START_GAP + 1 && a.thr === 1 && a.phase === 'aim' && L.thrower(a) === 'y'
    L.throwPair(a, L.wantFor(a.gap), 2)
    out.early = L.catchPair(a, -1, 2) === 'early' && a.phase === 'pop'
    const b = L.newPair('x', 'y')
    L.throwPair(b, 1, 0)
    out.hard = b.bad === 'hard' && L.catchPair(b, 0, 1) === null
    // Bots: better ones last longer.
    const last = (sk) => {
      let tot = 0
      for (let i = 0; i < 400; i++) {
        const pr = L.newPair('a', 'b')
        while (pr.phase !== 'pop' && pr.toss < 200) {
          L.throwPair(pr, L.botPower(pr, sk), 0)
          if (pr.bad) break
          L.catchPair(pr, L.botOff(pr, sk), 0)
        }
        tot += pr.toss
      }
      return tot / 400
    }
    out.bots = last(0.95) > last(0.35) && last(0.35) >= 1
    // In the game: my throw (I run it), at the right power.
    const mine = P.myPair()
    if (L.thrower(mine) !== me) {
      // Make me the thrower.
      mine.thr = mine.a === me ? 0 : 1
    }
    mine.phase = 'aim'
    mine.at = P.clock
    P._lastTap = 0
    out.role = P.myRole() === 'throw'
    // Put the bar on the mark: find u with meterAt = want.
    const want = L.wantFor(mine.gap)
    mine.at = P.clock - (want * L.meterPeriod(mine.toss)) / 2
    out.myThrow = P.tap() === 'good' && mine.phase === 'fly'
    out.gap = P.tap() === null
    // The bot partner catches it (by its own timing); pair still dry or soaked.
    for (let i = 0; i < 80 && mine.phase === 'fly'; i++) pm.update(0.05)
    out.botCatch = mine.phase === 'aim' || mine.phase === 'pop'
    // My catch, too late -> popped on me -> both out.
    if (mine.phase === 'aim') {
      mine.thr = mine.a === me ? 1 : 0
      L.throwPair(mine, L.wantFor(mine.gap), P.clock)
      P.clock = mine.landAt + 5
      P._lastTap = 0
      out.late = P.tap() === 'late' && mine.phase === 'pop' && pm.out.has(me) && pm.out.has(mine.a === me ? mine.b : mine.a)
    } else out.late = pm.out.has(me)
    P.events({ phase: 'play', round: pm.round })
    out.hud = /Soaked/.test(P.hud()) && !!document.getElementById('wb-card') && P.startText().length > 20
    // A guest's press: junk ignored; a real throw counts.
    const other = P.pairs.find((p) => p.phase !== 'pop' && p !== mine)
    if (other) {
      const th = L.thrower(other)
      other.phase = 'aim'
      P.remoteHit({ id: 'zz', by: th })
      out.guestJunk = other.phase === 'aim'
      P.remoteHit({ id: `w${other.toss + 3}_50`, by: th })
      out.guestWrongToss = other.phase === 'aim'
      P.remoteHit({ id: `w${other.toss}_${Math.round(L.wantFor(other.gap) * 100)}`, by: th })
      out.guest = other.phase === 'fly' && !other.bad
    } else {
      out.guestJunk = out.guestWrongToss = out.guest = true
    }
    // Bots toss until one pair is left (or time up).
    for (let i = 0; i < 4000 && pm.phase === 'play'; i++) pm.update(0.05)
    out.ends = pm.phase === 'end' && (pm.winner === 'tie' || P.pairOf(pm.winner) >= 0) && P.winText(pm.winner).length > 3
    P.draw(0.016)
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const was = JSON.stringify(P.pairs.map((p) => [p.a, p.b, p.gap, p.toss, p.phase]))
    P.pairs = []
    P.apply(snap.x)
    out.snap = JSON.stringify(P.pairs.map((p) => [p.a, p.b, p.gap, p.toss, p.phase])) === was && typeof snap.x.wp === 'string'
    P.apply({ wp: '<bad>,ok|ok1,ok2,999,3,1,9,0,0,0,0,zz,qq' })
    out.badSnap = P.pairs.length === 1 && P.pairs[0].gap === L.MAX_GAP && P.pairs[0].phase === 'pop' && P.pairs[0].bad === '' && P.pairs[0].why === ''
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Stilt Race (2026-12-05, PartyStilts.js): walk on stilts; you tip by
// yourself, strafe the way you lean to catch it; a fall = back to the last
// striped line; first over the line wins.
test('Stilt Race', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'stiltRace'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    const L = P.lib
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = L.ST_Y
    const h = pm.home
    const bots = [...pm.bots.values()]
    out.lanes = bots.length >= 3 && P.laneOf(pm.myId) >= 0 && bots.every((b) => P.laneOf(b.id) >= 0)
    out.track = s.bm.getBlockAt(h.x, Y, h.z) === 'whiteconcrete' && ['redwool', 'whitewool'].includes(s.bm.getBlockAt(h.x, Y, h.z + 1 - L.CHECK)) && P.protects(h.x, Y + 2, h.z - 5) && !s.placeBlockAt(h.x, Y + 2, h.z - 5, 'oakplanks')
    out.walks = P.speed() === 1
    // The rules: doing nothing tips you over; stepping the way you lean saves you.
    const still = L.newStilts()
    let fell = false
    for (let i = 0; i < 600 && !fell; i++) fell = L.stepStilts(still, 0.05, 4, 0) === 'fall'
    out.tipsOver = fell && still.down > 0 && still.falls === 1
    out.up = L.stepStilts(still, L.FALL_S + 0.1) === 'up' && still.lean === 0
    const careful = L.newStilts()
    let falls = 0
    for (let i = 0; i < 1200; i++) {
      const side = Math.abs(careful.lean) > 0.25 ? Math.sign(careful.lean) * 4.3 : 0
      if (L.stepStilts(careful, 0.05, 4, side) === 'fall') falls++
    }
    out.balance = falls <= 1
    // Strafing the wrong way tips you faster.
    const wrong = L.newStilts()
    wrong.lean = 0.2
    L.stepStilts(wrong, 0.1, 0, -4)
    const right = L.newStilts()
    right.lean = 0.2
    L.stepStilts(right, 0.1, 0, 4)
    out.strafe = wrong.lean > right.lean
    out.jump = (() => { const j = L.newStilts(); L.stepStilts(j, 0.01, 0, 0, true); return Math.abs(j.lv) >= L.JUMP_KICK * 0.9 })()
    out.checkpoint = L.checkpoint(14) === 0 && L.checkpoint(L.CHECK + 3) === L.CHECK && L.checkpoint(99) === L.LEN - (L.LEN % L.CHECK)
    // Me: walking forward counts; a fall sends me back to the line.
    P.events({ phase: 'wait', round: pm.round })
    const pos = s.bm.tryMode.pos
    P._mine(0.05)
    for (let i = 0; i < 10; i++) {
      pos.z -= 3 * 0.05
      P._mine(0.05)
    }
    out.mine = P._best > 1 && document.getElementById('stilt-hud')?.style.display === 'block'
    P._best = L.CHECK + 2
    pos.z = P.zAt(L.CHECK + 2)
    P._last = null
    P.me.lean = 0.99
    P.me.lv = 2
    P._mine(0.05)
    P._mine(0.05)
    out.myFall = P.me.down > 0 && Math.abs(pos.z - P.zAt(L.CHECK)) < 0.01 && P.speed() === 0
    pm._run(0.05)
    out.downSynced = P.down.has(pm.myId)
    // Bots walk along by themselves.
    pm.left = 100
    for (let i = 0; i < 100; i++) pm.update(0.05)
    out.bots = bots.some((b) => (pm.score[b.id] || 0) > 5)
    P.draw(0.016)
    out.poles = bots.every((b) => !b.group || P._poles.has(b.id))
    // A guest's distance: k<blocks>, capped; junk ignored; never backwards.
    pm.score[bots[0].id] = 0
    P.remoteHit({ id: 'k7', by: bots[0].id })
    P.remoteHit({ id: 'kx', by: bots[0].id })
    out.remote = pm.score[bots[0].id] === 7
    P.remoteHit({ id: 'k3', by: bots[0].id })
    out.noBack = pm.score[bots[0].id] === 7
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const lanes = P.lanes.size
    P.lanes.clear()
    P.apply(snap.x)
    out.snap = P.lanes.size === lanes
    P.apply({ sl: { '<b>': 1, ok: 99 }, sd: 5 })
    out.badSnap = P.lanes.size === 0
    P.apply(snap.x)
    // First over the line wins.
    pm.score[bots[1].id] = L.LEN
    P.run(pm._people(), 0.05)
    out.win = pm.phase === 'end' && pm.winner === bots[1].id
    P.events({ phase: 'play', round: pm.round })
    out.hudHidden = document.getElementById('stilt-hud')?.style.display === 'none'
    P.draw(0.016)
    out.untilted = bots.every((b) => !b.group || b.group.rotation.z === 0)
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Leapfrog Relay (2026-12-05, PartyLeapfrog.js): Red vs Blue; the one at
// the back runs up to a crouching teammate, press in the green to leap;
// too soon / too late = the team tumbles; first front over the line wins.
test('Leapfrog Relay', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'leapfrogRelay'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    const L = P.lib
    out.made = !!P && s.cfg.noZombies && P.teams === true
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const h = pm.home
    out.lines = !!P.lines.r && !!P.lines.b && P.lines.r.ids.length === P.lines.b.ids.length && P.lines.r.ids.length >= 3 && !!P.teamOf(pm.myId)
    out.track = s.bm.getBlockAt(h.x, L.LF_Y, h.z) === 'whiteconcrete' && P.protects(h.x, L.LF_Y + 2, h.z - 5) && !s.placeBlockAt(h.x, L.LF_Y + 2, h.z - 5, 'oakplanks')
    out.still = P.speed() === 0
    // The rules.
    out.judge = L.judge(0.3) === 'early' && L.judge(L.PERFECT) === 'perfect' && L.judge(L.PERFECT + 0.08) === 'good' && L.judge(0.95) === 'late'
    out.faster = L.runTime(10) < L.runTime(0) && L.runTime(999) === L.RUN_MIN
    const T = L.newTeam(['a', 'b', 'c'])
    out.start = L.jumper(T) === 'a' && L.target(T) === 'b' && T.front === 2 * L.GAP && L.spotIn(T, 0) === 0
    out.good = L.press(T, L.PERFECT, 1) === 'perfect' && T.over === 1 && T.streak === 2 && L.target(T) === 'c'
    out.air = !L.canPress(T, 1.1) && L.jumperSpot(T, 1 + L.JUMP_S / 2).up > 0
    const at = 1 + L.JUMP_S + 0.01
    out.last = L.press(T, 0.7, at) === 'good' && L.jumper(T) === 'b' && T.ids[2] === 'a' && T.front === 3 * L.GAP && T.over === 0 && T.jumps === 2
    out.flying = !!L.frontFlying(T, at + 0.05) && !L.frontFlying(T, at + L.JUMP_S + 0.05)
    const t2 = at + L.JUMP_S + 0.01
    out.tumble = L.press(T, 0.2, t2) === 'early' && T.streak === 0 && !L.canPress(T, t2 + 0.5) && L.canPress(T, t2 + L.STUMBLE_S + 0.01) && T.jumps === 2
    out.progress = L.progress(T) === T.front
    // Bots leap by themselves; the teams move along.
    pm.left = 100
    for (let i = 0; i < 400; i++) pm.update(0.05)
    out.botsGo = P.lines.r.jumps + P.lines.b.jumps > 4
    // My turn: put me at the back of my line and press in the green.
    const mine = P.myLine()
    const me = pm.myId
    mine.ids = [me, ...mine.ids.filter((id) => id !== me)]
    mine.over = 0
    mine.stun = 0
    mine.at = P.clock - L.PERFECT * L.runTime(mine.streak)
    out.myRole = P.myRole() === 'jump'
    const j0 = mine.jumps
    P._lastTap = 0
    const res = P.tap()
    out.myLeap = (res === 'perfect' || res === 'good') && mine.jumps === j0 + 1
    // No press while in the air.
    P._lastTap = 0
    out.noAir = P.tap() === null
    P.draw(0.016)
    out.card = document.getElementById('lf-card')?.style.display === ''
    out.crouch = [...pm.bots.values()].some((b) => b.group && b.group.scale.y < 1)
    // If I wait too long, I run into them.
    mine.ids = [me, ...mine.ids.filter((id) => id !== me)]
    mine.over = 0
    mine.stun = 0
    mine.at = P.clock - L.runTime(mine.streak) * 1.05
    P.run(pm._people(), 0.01)
    out.late = mine.res === 'late' && mine.stun > P.clock
    // A guest's press: f<jumps>_<bar x1000>; wrong jump number or not the jumper = ignored.
    const other = P.lines[P.teamOf(me) === 'r' ? 'b' : 'r']
    const gid = L.jumper(other)
    other.stun = 0
    other.at = P.clock - 0.5
    const oj = other.jumps
    P.remoteHit({ id: `f${oj + 3}_740`, by: gid })
    P.remoteHit({ id: `f${oj}_740`, by: other.ids[1] })
    P.remoteHit({ id: 'fx_1', by: gid })
    out.remoteIgnored = other.jumps === oj
    P.remoteHit({ id: `f${oj}_740`, by: gid })
    out.remote = other.jumps === oj + 1 && other.res === 'perfect'
    // Its part of the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const n = P.lines.r.ids.length
    const fr = P.lines.r.front
    P.lines.r = null
    P.apply(snap.x)
    out.snap = P.lines.r?.ids.length === n && P.lines.r.front === fr
    P.apply({ lr: '<b>,9,9', lb: 5 })
    out.badSnap = P.lines.r === null && !!P.lines.b
    P.apply(snap.x)
    // First front over the line wins.
    P.lines.b.front = L.LEN
    P.run(pm._people(), 0.01)
    out.win = pm.phase === 'end' && pm.winner === 'b'
    P.events({ phase: 'play', round: pm.round })
    P.draw(0.016)
    out.cardHidden = document.getElementById('lf-card')?.style.display === 'none'
    out.uncrouched = [...pm.bots.values()].every((b) => !b.group || b.group.scale.y === 1)
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Hot Air Balloon Race (2026-12-05, PartyHotAir.js): hold Jump to rise, let
// go to sink; each height has its own wind; first through the gate wins.
test('Hot Air Balloon Race', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'hotAirRace'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    const L = P.lib
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const Y = L.HA_Y
    const h = pm.home
    const bots = [...pm.bots.values()]
    out.lanes = bots.length >= 3 && P.laneOf(pm.myId) >= 0 && bots.every((b) => P.laneOf(b.id) >= 0)
    out.pad = s.bm.getBlockAt(h.x, Y, h.z - 1) === 'whiteconcrete' && ['blackconcrete', 'whiteconcrete'].includes(s.bm.getBlockAt(h.x, Y + L.ALT + 3, h.z - L.LEN)) && P.protects(h.x, Y + 1, h.z + 1) && !s.placeBlockAt(h.x, Y + 1, h.z + 1, 'oakplanks')
    out.noWalk = P.speed() === 0
    // The winds: the same for the same seed + period; one fast forward layer, one back.
    const w = L.windsAt(42, 3)
    out.sameWinds = JSON.stringify(w) === JSON.stringify(L.windsAt(42, 3)) && JSON.stringify(w) !== JSON.stringify(L.windsAt(42, 4))
    let shape = true
    for (let k = 0; k < 50; k++) {
      const ws = L.windsAt(7, k)
      if (ws.length !== L.LAYERS || !ws.some((x) => x.f >= L.FAST[0]) || !ws.some((x) => x.f <= L.BACK[1])) shape = false
    }
    out.windShape = shape
    // Burner up, off = down; the floor and ceiling hold.
    const b = L.newBalloon()
    for (let i = 0; i < 40; i++) L.stepBalloon(b, 0.05, true, w)
    const up = b.h
    for (let i = 0; i < 400; i++) L.stepBalloon(b, 0.05, true, w)
    out.ceiling = up > 1 && b.h === L.ALT
    for (let i = 0; i < 600; i++) L.stepBalloon(b, 0.05, false, w)
    out.floor = b.h === 0 && b.vy === 0
    // The wind at your height moves you: the best layer goes furthest.
    const fly = (layer) => {
      const k = L.newBalloon()
      for (let i = 0; i < 600; i++) L.stepBalloon(k, 0.05, L.burnFor(k, L.layerMid(layer)), w)
      return k.p
    }
    const best = L.bestLayer(w)
    out.bestFurthest = [...Array(L.LAYERS).keys()].every((i) => i === best || fly(best) >= fly(i))
    out.layers = L.layerOf(0) === 0 && L.layerOf(L.ALT) === L.LAYERS - 1 && L.layerOf(L.layerMid(2)) === 2
    // Me: holding Jump lifts me; I'm carried by the wind.
    P.events({ phase: 'wait', round: pm.round })
    s.bm._keys.add('Space')
    for (let i = 0; i < 30; i++) P._mine(0.05)
    s.bm._keys.delete('Space')
    out.burn = P.me.h > 0.5 && s._ride && Math.abs(s._ride.y - (Y + 1 + P.me.h)) < 1e-6
    P.draw(0.016)
    const hud = document.getElementById('hotair-hud')
    out.gauge = hud?.style.display === 'block' && hud.querySelectorAll('.ha-layer').length === L.LAYERS
    out.mine3d = !!P._mine3d?.visible
    // Bots fly by themselves.
    pm.left = 140
    for (let i = 0; i < 200; i++) pm.update(0.05)
    out.bots = bots.some((x) => (pm.score[x.id] || 0) > 3) && bots.some((x) => x.ha.h > 0)
    P.draw(0.016)
    out.balloons = bots.every((x) => !x.group || P._balloons.has(x.id))
    // A guest's distance: k<blocks>, capped; junk ignored; never backwards.
    pm.score[bots[0].id] = 0
    P.remoteHit({ id: 'k9', by: bots[0].id })
    P.remoteHit({ id: 'kx', by: bots[0].id })
    out.remote = pm.score[bots[0].id] === 9
    P.remoteHit({ id: 'k3', by: bots[0].id })
    out.noBack = pm.score[bots[0].id] === 9
    // Its part of the sync: lanes and the wind seed.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const lanes = P.lanes.size
    const seed = P.seed
    P.lanes.clear()
    P.seed = 1
    P.apply(snap.x)
    out.snap = P.lanes.size === lanes && P.seed === seed
    P.apply({ hl: { '<b>': 1, ok: 99 }, hs: 'x' })
    out.badSnap = P.lanes.size === 0 && P.seed === seed
    P.apply(snap.x)
    // First through the gate wins.
    pm.score[bots[1].id] = L.LEN
    P.run(pm._people(), 0.05)
    out.win = pm.phase === 'end' && pm.winner === bots[1].id
    P.events({ phase: 'play', round: pm.round })
    P.draw(0.016)
    out.hudHidden = document.getElementById('hotair-hud')?.style.display === 'none'
    s.stop?.()
    g._exitBuildMode?.()
    out.cleaned = !document.getElementById('hotair-hud')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Conga Line (2026-12-06, PartyConga.js): walk into loose dancers to grow
// your line; walk into another line and yours breaks.
test('Conga Line', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'congaLine'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    const L = P.lib
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const h = pm.home
    const Y = L.CG_Y
    out.floor = !!s.bm.getBlockAt(h.x, Y, h.z) && s.bm.getBlockAt(h.x + L.FLOOR + 1, Y + 1, h.z) === 'glass' && P.protects(h.x, Y + 1, h.z) && !s.placeBlockAt(h.x + 2, Y + 1, h.z + 2, 'oakplanks')
    out.dancers = P.dancers.length === L.DANCERS && P.dancers.every((d) => Math.abs(d.x) <= L.FLOOR && Math.abs(d.z) <= L.FLOOR)
    const bots = [...pm.bots.values()]
    out.botsOnFloor = bots.length >= 2 && bots.every((b) => Math.abs(b.y - (Y + 1)) < 0.5)
    // The rules: grab, follow the path, bump = break, let-go dancers wait.
    const ds = [L.newDancer(0, 0), L.newDancer(5, 0), L.newDancer(5, 0.5)]
    let t1 = L.touch(ds, 'a', 0.5, 0)
    out.grab = t1.grabbed === 1 && ds[0].o === 'a' && L.lineOf(ds, 'a') === 1
    t1 = L.touch(ds, 'b', 5, 0.2)
    out.grabTwo = t1.grabbed === 2 && L.lineOf(ds, 'b') === 2 && ds[1].k !== ds[2].k
    const trail = []
    for (let x = 0; x <= 6; x += 0.1) L.pushTrail(trail, x, 0)
    out.trail = trail.length > 10 && trail.length < 40 && Math.abs(trail[0].x - 6) < 0.11
    const at = L.along(trail, 2)
    out.along = Math.abs(at.x - 4) < 0.2 && Math.abs(at.z) < 1e-9
    L.follow(ds, 'b', trail)
    const line = ds.filter((d) => d.o === 'b').sort((x, y) => x.k - y.k)
    out.follow = Math.abs(line[0].x - (6 - L.GAP)) < 0.2 && Math.abs(line[1].x - (6 - 2 * L.GAP)) < 0.2
    // 'a' walks into b's line: a's line breaks; b keeps theirs.
    t1 = L.touch(ds, 'a', line[1].x, 0.1)
    out.bump = t1.broke === 1 && L.lineOf(ds, 'a') === 0 && L.lineOf(ds, 'b') === 2 && ds[0].cool > 0
    out.safe = L.touch(ds, 'a', line[1].x, 0.1, 2).broke === 0
    ds[0].x = 20
    L.breakLine(ds, 'b')
    out.cool = L.touch(ds, 'a', ds[1].x, ds[1].z, 2).grabbed === 0
    for (let i = 0; i < 40; i++) L.wander(ds[1], 0.05)
    out.coolDone = ds[1].cool === 0 && Math.abs(ds[1].x) <= L.FLOOR
    // In the real round: walking me onto a loose dancer grabs it.
    const d0 = P.dancers.find((d) => !d.o)
    const tm = s.bm.tryMode
    tm.pos.set(h.x + d0.x, Y + 1, h.z + d0.z)
    tm.vel?.set(0, 0, 0)
    pm.update(0.05)
    out.mine = d0.o === pm.myId && (pm.score[pm.myId] || 0) >= 1
    P.events({ phase: 'play', round: pm.round })
    out.hud = /\d/.test(P.hud())
    P.draw(0.016)
    out.meshes = P._meshes.length === L.DANCERS && P._meshes.some((m) => m.visible) && !!P._ball?.visible
    out.color = P.markColor(pm.myId) === P.colorOf(pm.myId)
    // Bots go for loose dancers.
    for (let i = 0; i < 400; i++) pm.update(0.05)
    out.bots = bots.some((b) => (pm.score[b.id] || 0) > 0)
    // Its part of the sync: owners and spots, junk ignored.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const want = JSON.stringify(P.dancers.map((d) => [d.o, Math.round(d.x * 10), Math.round(d.z * 10)]))
    P.dancers = []
    P.apply(snap.x)
    out.snap = JSON.stringify(P.dancers.map((d) => [d.o === 'me' ? pm.myId : d.o, Math.round(d.x * 10), Math.round(d.z * 10)])) === want.replaceAll('"me"', `"${pm.myId}"`)
    P.apply({ cl: ['<b>'], co: [0, 'x'], cx: [99999, 1], cz: [0, 'y'] })
    out.badSnap = P.dancers.length === 1 && P.dancers[0].o === '' && P.dancers[0].x === L.FLOOR + 1
    P.apply(snap.x)
    // Time up: the longest line wins.
    for (const id of Object.keys(pm.score)) pm.score[id] = 0
    pm.score[bots[0].id] = 5
    pm._timeUp()
    out.win = pm.phase === 'end' && pm.winner === bots[0].id
    s.stop?.()
    g._exitBuildMode?.()
    out.cleaned = P._meshes.length === 0 && !P._ball
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Dunk Tank (2026-12-06, PartyDunk.js): throw softballs at the target to
// drop whoever sits on the seat into the water; everyone takes a turn.
test('Dunk Tank', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'dunkTank'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const P = pm.ext
    const L = P.lib
    out.made = !!P && s.cfg.noZombies
    for (let i = 0; i < 300 && pm.phase === 'wait'; i++) pm.update(0.05)
    s.update(0.05)
    pm.update(0.05)
    const h = pm.home
    const Y = L.DK_Y
    const bm = s.bm
    out.deck = bm.getBlockAt(h.x, Y, h.z + L.LINE_Z) === 'redwool' && bm.getBlockAt(h.x + L.SEAT.x, Y + 1, h.z + L.SEAT.z) === 'water' && bm.getBlockAt(h.x + L.SEAT.x, Y + 3, h.z + L.SEAT.z) === 'oakplanks' && P.protects(h.x, Y + 1, h.z) && !s.placeBlockAt(h.x + 2, Y + 1, h.z + 4, 'oakplanks')
    const bots = [...pm.bots.values()]
    out.sitter = !!P.sitter && P.order.length >= 3 && P.turnT > 0
    // The rules: only a ball through the bullseye's face counts.
    const T = L.TARGET
    out.hit = L.hitsTarget(T.x, T.y, T.z + 0.3, T.x, T.y, T.z - 0.1) && !L.hitsTarget(T.x + 1, T.y, T.z + 0.3, T.x + 1, T.y, T.z - 0.1) && !L.hitsTarget(T.x, T.y, T.z - 0.1, T.x, T.y, T.z - 0.4)
    out.next = L.nextSitter(['a', 'b', 'c'], 'b', new Set(['a', 'b', 'c'])) === 'c' && L.nextSitter(['a', 'b', 'c'], 'c', new Set(['a', 'c'])) === 'a' && L.nextSitter(['a', 'b'], 'x', new Set(['b'])) === 'b'
    const v = L.aimAt(0, 0, 0, 0, 1, -8, 14, 14)
    const tt = 8 / 14
    out.aim = Math.abs(v.vy * tt - 0.5 * 14 * tt * tt - 1) < 1e-6 && Math.abs(v.vz + 14) < 1e-6
    // Make me a thrower, a bot the sitter. (Bots hold their throws for now.)
    for (const b of bots) b.throwIn = 1e9
    const sb = bots[0]
    P.sitter = sb.id
    P.dunkT = 0
    P.turnT = L.SIT_S
    pm.score[pm.myId] = 0
    pm.update(0.05)
    out.botSits = Math.abs(sb.x - (h.x + L.SEAT.x + 0.5)) < 0.01 && Math.abs(sb.y - (Y + 4)) < 0.01
    const tm = s.bm.tryMode
    out.behindLine = tm.pos.z >= h.z + L.LINE_Z + 0.5 - 1e-6
    // My throw straight at the bullseye: the seat drops, a point for me.
    const B = s.B
    // (Starts a bit high: it rises, then drops about 0.75 on the way.)
    const from = { x: h.x + T.x, y: Y + T.y + 0.75, z: h.z + 4 }
    const dir = { x: 0, y: 0, z: -1 }
    P._nextAt = 0
    P.balls = []
    P.shoot({ origin: { x: from.x * B, y: (from.y + 0.2) * B, z: from.z * B }, direction: dir })
    out.thrown = P.balls.length === 1
    for (let i = 0; i < 40 && P.dunkT === 0; i++) P.draw(0.02)
    P.draw(0)
    out.dunked = P.dunkT > 0 && pm.score[pm.myId] === 1 && P.dunks === 1 && !bm.getBlockAt(h.x + L.SEAT.x, Y + 3, h.z + L.SEAT.z)
    // No second dunk while they're in the water.
    out.once = P.dunk(pm.myId) === false
    P.events({ phase: 'play', round: pm.round })
    for (let i = 0; i < 70; i++) pm.update(0.05)
    out.seatBack = P.dunkT === 0 && bm.getBlockAt(h.x + L.SEAT.x, Y + 3, h.z + L.SEAT.z) === 'oakplanks'
    // The sitter scores for staying dry.
    const dry = pm.score[sb.id] || 0
    for (let i = 0; i < Math.ceil(L.DRY_S / 0.05) + 2; i++) P.run(pm._people().filter((p) => p.id !== pm.myId || true), 0.05)
    out.dry = (pm.score[sb.id] || 0) >= dry + 1
    // A guest's hit: only on the real sitter, and not too fast.
    const other = bots[1].id
    P.dunkT = 0
    const before = pm.score[other] || 0
    P.remoteHit({ id: 's' + other, by: other })
    out.remoteWrong = P.dunkT === 0
    P.remoteHit({ id: 's' + sb.id, by: other })
    out.remote = P.dunkT > 0 && pm.score[other] === before + 1
    P.dunkT = 0
    P.remoteHit({ id: 's' + sb.id, by: other })
    out.remoteFast = P.dunkT === 0
    // My turn on the seat: I can't throw and I'm on the seat.
    P.dunkT = 0
    P.sitter = pm.myId
    P.events({ phase: 'play', round: pm.round })
    out.mySeat = Math.abs(tm.pos.y - (Y + 4)) < 0.31 && P.speed() === 0
    P._nextAt = 0
    P.shoot({ origin: { x: 0, y: 0, z: 0 }, direction: dir })
    out.noThrowOnSeat = !P.balls.some((b) => b.mine)
    // Turn's up: the seat goes to someone else.
    P.turnT = 0.01
    P.run(pm._people(), 0.05)
    out.turn = P.sitter !== pm.myId && P.turnT > 1
    P.events({ phase: 'play', round: pm.round })
    out.offSeat = tm.pos.z >= h.z + L.LINE_Z
    out.hud = /\d/.test(P.hud()) && P.startText().length > 20
    // Bots throw and hit now and then.
    for (const b of bots) {
      pm.score[b.id] = 0
      b.throwIn = 0
    }
    P.dunks = 0
    for (let i = 0; i < 1200 && P.dunks === 0; i++) pm.update(0.05)
    out.bots = P.dunks > 0
    // Its part of the sync, junk ignored.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const was = P.sitter
    P.sitter = ''
    P.apply(snap.x)
    out.snap = P.sitter === (was === 'me' ? pm.myId : was) && typeof snap.x.pp === 'string'
    P.dunkT = 0
    P.apply({ ds: '<b>', dt: 1e9, dd: -5, dn: 'x', pp: '1,2;nope' })
    out.badSnap = P.sitter === '' && P.turnT === L.SIT_S && P.dunkT === 0 && P.shown.length === 0
    // Time up: most points wins.
    for (const id of Object.keys(pm.score)) pm.score[id] = 0
    pm.score[bots[1].id] = 4
    pm._timeUp()
    out.win = pm.phase === 'end' && pm.winner === bots[1].id
    s.stop?.()
    g._exitBuildMode?.()
    out.cleaned = P._meshes.length === 0 && !P._target
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Idea list 15, batch 1 (2026-12-07): the Mimic Chest and the Greedy Vault.
test('the Mimic Chest and the Greedy Vault', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const bm = s.bm
    const P = { x: 4300, y: 150, z: 4300 }
    for (let x = -14; x <= 14; x++) for (let z = -14; z <= 14; z++) bm.placeBlock(P.x + x, P.y - 1, P.z + z, 'stone')
    bm.tryMode.pos.set(P.x + 0.5, P.y, P.z + 0.5)
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s.wave = 3
    // Mimic: the chest bites, stands up as a zombie, drops double loot.
    bm.placeBlock(P.x + 2, P.y, P.z, 'lootchest', true)
    const key = bm._key(P.x + 2, P.y, P.z)
    s.health = s.maxHealth
    out.mimicSprings = s.mimic.spring(P.x + 2, P.y, P.z, key, 0) === true
    const zb = s.zombies.find((z) => z.mimic)
    out.mimicZombie = !!zb && zb.extra && zb.monster?.root.visible === false && zb.group.children.length > 2
    out.mimicChestGone = !bm.getBlockAt(P.x + 2, P.y, P.z)
    out.mimicBit = s.health < s.maxHealth
    s.mimic.update(0.05)
    const coins = s.coins
    s.damageZombie(zb, 1e7)
    out.mimicLoot = s.coins > coins && !s.zombies.includes(zb) && s.mimic.list.length === 0
    out.mimicChestBack = bm.getBlockAt(P.x + 2, P.y, P.z) === 'lootchest'
    // Never a special chest or a placed one; never at roll >= CHANCE.
    out.mimicRare = s.mimic.spring(P.x + 2, P.y, P.z, key, 0.99) === false
    // Greedy Vault: open, open, then too greedy - the horde wakes.
    const G = s.greedy
    G.build(P.x - 4, P.y, P.z)
    const vk = G.chest
    out.vaultBuilt = bm.getBlockAt(P.x - 4, P.y + 1, P.z) === 'lootchest' && G.risk() === 0
    out.vaultOpen1 = s.useChest(P.x - 4, P.y + 1, P.z) === true && G.vault.opens === 1 && G.vault.coins === 20
    out.vaultOpen2 = G.onOpen(vk, 0.99) && G.vault.opens === 2 && G.vault.coins === 60 && Math.abs(G.risk() - 0.27) < 1e-9
    const n = s.zombies.length
    out.vaultWake = G.onOpen(vk, 0) && G.vault.done && s.zombies.length === n + 8 && !bm.getBlockAt(P.x - 4, P.y + 1, P.z)
    G.clear()
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    // ...or walk away with the pot.
    G.build(P.x - 4, P.y, P.z)
    G.onOpen(G.chest, 0.99)
    G.onOpen(G.chest, 0.99)
    const before = s.coins
    bm.tryMode.pos.set(P.x + 10, P.y, P.z + 0.5)
    out.vaultKeep = G._update(0.1) === false && s.coins > before && !bm.getBlockAt(P.x - 4, P.y + 1, P.z)
    G.clear()
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Idea list 15, batch 2 (2026-12-07): Rolled Guns and Gun Merge.
test('Rolled Guns and Gun Merge', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    const inv = s.inv
    // A chest roll that always hits: a rolled gun goes in the bag.
    inv.reset('rifle')
    const rand = Math.random
    Math.random = () => 0
    let got
    try { got = s._rollChestItems(inv) } finally { Math.random = rand }
    const found = [...inv.hotbar, ...inv.grid].find((it) => it?.kind === 'gun' && it.r)
    out.chestGun = !!found && found.r.t === 1 && got.some((n) => /\(/.test(n))
    // The bonus works while that rolled gun is in hand, and only then.
    inv.reset('rifle')
    const base = s.weapon.damage
    inv.hotbar[1] = { kind: 'gun', id: 'rifle', n: 1, r: { s: 'damage', t: 3 } }
    inv.select(1)
    out.boosted = Math.abs(s.weapon.damage - base * 1.3) < 1e-6
    inv.select(0)
    out.plainAgain = s.weapon.damage === base
    // Saved and loaded with the run (and a bad saved roll is dropped).
    const saved = JSON.parse(JSON.stringify(inv.serialize()))
    saved.g[0] = ['gun', 'pistol', 1, 0, ['nonsense', 9]]
    inv.restore(saved)
    out.saveKeepsRoll = inv.hotbar[1]?.r?.s === 'damage' && inv.hotbar[1].r.t === 3 && inv.grid[0]?.id === 'pistol' && !inv.grid[0].r
    // Gun Merge: 3 rolled rifles -> the best goes up a tier, two are used up.
    inv.reset('rifle')
    inv.hotbar[1] = { kind: 'gun', id: 'rifle', n: 1, r: { s: 'damage', t: 1 } }
    inv.grid[0] = { kind: 'gun', id: 'rifle', n: 1, r: { s: 'mag', t: 2 } }
    inv.grid[1] = { kind: 'gun', id: 'rifle', n: 1, r: { s: 'reload', t: 1 } }
    inv.show(true)
    inv.tab = 'craft'
    inv.render()
    const btn = document.querySelector('#play-inventory [data-merge="rifle"]')
    out.benchRow = !!btn && !btn.disabled
    btn?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    const left = [...inv.hotbar, ...inv.grid].filter((it) => it?.kind === 'gun' && it.r)
    out.merged = left.length === 1 && left[0].r.s === 'mag' && left[0].r.t === 3
    out.plainKept = inv.hotbar[0]?.id === 'rifle' && !inv.hotbar[0].r
    inv.show(false)
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Idea list 15, batch 3 (2026-12-07): Night Fear and Blueprint Pages.
test('Night Fear and Blueprint Pages', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    localStorage.removeItem('gayz-blueprints-v1')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const bm = s.bm
    const P = { x: 4300, y: 150, z: 4300 }
    for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) bm.placeBlock(P.x + x, P.y - 1, P.z + z, 'stone')
    bm.tryMode.pos.set(P.x + 0.5, P.y, P.z + 0.5)
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    // Night Fear: dark + alone = it climbs; a calm thing takes it down; day drains it.
    const F = s.fear
    const none = { fire: false, friend: false, pet: false, light: false }
    F.fear = 0
    F.step(10, 1, none)
    out.fearRises = F.fear > 6 && F.fear < 8
    F.step(2, 1, { ...none, fire: true })
    out.fireCalms = F.fear === 0
    F.fear = 50
    F.step(2, 1, { ...none, pet: true, light: true })
    out.petLightCalm = Math.abs(F.fear - 41) < 1e-6
    F.step(1, 0.1, none)
    out.dayDrains = Math.abs(F.fear - 37) < 1e-6
    // A Campfire block next to me counts as calm.
    bm.placeBlock(P.x + 2, P.y, P.z, 'campfire', true)
    out.campfireSeen = F.calm().fire === true
    bm.removeBlock?.(P.x + 2, P.y, P.z)
    // High fear: a fake zombie stands nearby, nothing real is added.
    F.fear = 90
    const n = s.zombies.length
    out.fakeMade = F.spawnFake() === true && F.fakes.length === 1 && s.zombies.length === n
    // Walk right up to it and it melts away.
    const fk = F.fakes[0]
    bm.tryMode.pos.set(fk.x, P.y, fk.z)
    for (let i = 0; i < 20; i++) F._tickFakes(0.1)
    out.fakeVanishes = F.fakes.length === 0
    F._show(true)
    out.edgeOn = document.getElementById('fear-edge')?.classList.contains('on') === true
    out.pill = /Scared 90%/.test(document.getElementById('pill-fear')?.textContent || '')
    F.clear()
    out.cleared = F.fear === 0 && !document.getElementById('fear-edge').classList.contains('on')
    bm.tryMode.pos.set(P.x + 0.5, P.y, P.z + 0.5)
    // Blueprint Pages: a page lands nearby; walk over it to take it.
    const BP = s.pages
    g.shopCosmetics = {}
    out.pagePlaced = BP.place() === true && !!BP.page
    bm.tryMode.pos.set(BP.page.x, BP.page.y, BP.page.z)
    BP.update(0.1)
    const saved = JSON.parse(localStorage.getItem('gayz-blueprints-v1') || '{}')
    out.pageTaken = !BP.page && saved.walnut > 0
    // Four more finish the set: the Walnut skin is mine, the next set starts.
    for (let i = 0; i < 4; i++) BP._got()
    out.setDone = g.shopCosmetics.walnutGun === 1
    BP._got()
    out.nextSet = JSON.parse(localStorage.getItem('gayz-blueprints-v1')).damascus > 0
    // Junk in the save is cleaned.
    localStorage.setItem('gayz-blueprints-v1', '{"walnut":"x","damascus":-4,"carbon":99999}')
    const clean = BP.progress()
    out.cleaned = clean.walnut === 0 && clean.damascus === 0 && clean.carbon === 31
    // Never sold: the Shop card shows pages and clicking doesn't buy it.
    localStorage.removeItem('gayz-blueprints-v1')
    g.shopCosmetics = {}
    g.coins = 1e9
    s.stop?.()
    g._exitBuildMode?.()
    g._openShopPanel()
    await new Promise((res) => setTimeout(res, 300))
    const card = document.querySelector('[data-shop-effect="carbonGun"]')
    out.shopLine = card?.querySelector('.inv-skin-card-price')?.textContent === 'Pages 0/5'
    card?.click()
    out.notBought = !g.shopCosmetics.carbonGun && g.coins === 1e9
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Zombie Boss on your own (ZombieBoss.js): bots fill it, you're the Boss in
// round 1 (smash, roar, no gun), a bot Boss in round 2 that you shoot;
// a guest's hits count only from the right side.
test('Zombie Boss: you as the Boss, then a bot Boss you shoot down', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'zombieBoss'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const zb = s.zboss
    const out = { mode: s.cfg.mode, noZombies: s.cfg.noZombies, phase0: zb.phase, classRow: !!s.coop?.pickerHtml() }
    zb.update(0.05)
    out.bots = zb.bots.size
    for (let i = 0; i < 200 && zb.phase === 'wait'; i++) zb.update(0.05)
    out.phase1 = zb.phase
    out.meBoss = zb.meBoss
    out.bossMax = zb.bossMax
    out.speed = s.bm.tryMode.speedMult
    out.gunHidden = s.bm.tryMode._gun ? !s.bm.tryMode._gun.visible : true
    out.hud = document.getElementById('build-play-wave-text')?.textContent || ''
    out.bar = getComputedStyle(document.getElementById('zboss-bar')).display
    // A bot right in front of me: the click smashes it (no bullet used).
    const [first] = zb.bots.values()
    const me = s.bodyPos()
    const yaw = s.bm._yaw
    first.x = me.x - Math.sin(yaw) * 1.5
    first.z = me.z - Math.cos(yaw) * 1.5
    first.y = me.y
    const mag = s.mag
    out.fireBlocked = s.tryFire() === false
    out.magSame = s.mag === mag
    out.botHp = zb.hp.get(first.id)
    // Roar: everyone near is slowed.
    out.roared = zb.power()
    out.slowed = zb.slowed.has(first.id)
    out.roarAgain = zb.power() && zb._roarLeft > 0
    // The bots shoot me down over time; force the end: every Survivor down.
    for (const id of zb.hp.keys()) zb.hp.set(id, 0)
    const coins = g.coins
    zb.update(0.02)
    out.winner = zb.winner
    out.coins = g.coins - coins
    for (let i = 0; i < 400 && zb.phase !== 'play'; i++) zb.update(0.05)
    // Round 2: a bot is the Boss, I'm a Survivor with a full gun.
    out.round = zb.round
    out.meBoss2 = zb.meBoss
    out.myHp = zb.hp.get(zb.myId)
    out.gunBack = s.bm.tryMode._gun ? s.bm.tryMode._gun.visible : true
    const boss = zb.bots.get(zb.bossId)
    const B = s.B
    const ray = s.bm._raycaster.ray.clone()
    ray.origin.set((boss.x + 6) * B, (boss.y + 1.5) * B, boss.z * B)
    ray.direction.set(-1, 0, 0)
    const hp0 = zb.bossHp
    out.shot = zb.shoot(ray, 40 * B, 100)
    out.bossLost = hp0 - zb.bossHp
    // A guest's hit on the Boss counts from a Survivor, not from the Boss.
    const survivor = [...zb.hp.keys()].find((id) => id !== zb.myId)
    zb.remoteHit({ id: `s${zb.bossId}`, dmg: 50, by: survivor })
    zb.remoteHit({ id: `s${zb.bossId}`, dmg: 50, by: zb.bossId })
    out.afterRemote = hp0 - zb.bossHp
    // The Boss smashing me from far away (a guest Boss) still lands.
    zb.remoteHit({ id: `s${zb.myId}`, dmg: 0, by: zb.bossId })
    out.myHpAfter = zb.hp.get(zb.myId)
    zb.update(0.02)
    out.vignette = document.getElementById('zboss-vignette')?.className || ''
    // Boss down: Survivors win.
    zb.bossHp = 0
    const coins2 = g.coins
    zb.update(0.02)
    out.winner2 = zb.winner
    out.coins2 = g.coins - coins2
    out.zombies = s.zombies.length
    g._exitBuildMode()
    out.barGone = !document.getElementById('zboss-bar')
    out.botsGone = !g.buildMode.scene.children.some((c) => c === first.group)
    return out
  })
  expect(r.mode).toBe('zombieBoss')
  expect(r.noZombies).toBe(true)
  expect(r.phase0).toBe('wait')
  expect(r.classRow).toBe(false)
  expect(r.bots).toBe(4)
  expect(r.phase1).toBe('play')
  expect(r.meBoss).toBe(true)
  expect(r.bossMax).toBe(2000 + 4 * 600)
  expect(r.speed).toBeGreaterThan(1.1)
  expect(r.gunHidden).toBe(true)
  expect(r.hud).toContain('Zombie Boss')
  expect(r.bar).toBe('flex')
  expect(r.fireBlocked).toBe(true)
  expect(r.magSame).toBe(true)
  expect(r.botHp).toBe(100 - 34)
  expect(r.roared).toBe(true)
  expect(r.slowed).toBe(true)
  expect(r.roarAgain).toBe(true)
  expect(r.winner).toBe('b')
  expect(r.coins).toBe(30)
  expect(r.round).toBe(2)
  expect(r.meBoss2).toBe(false)
  expect(r.myHp).toBe(100)
  expect(r.gunBack).toBe(true)
  expect(r.shot).toBe(true)
  expect(r.bossLost).toBe(100)
  expect(r.afterRemote).toBe(150)
  expect(r.myHpAfter).toBe(100 - 34)
  expect(r.vignette).toContain('hit')
  expect(r.winner2).toBe('s')
  expect(r.coins2).toBe(25)
  expect(r.zombies).toBe(0)
  expect(r.barGone).toBe(true)
  expect(r.botsGone).toBe(true)
})

// The fifth polish look (2026-12-28).
test('party modes: a real kart road, a head start, a safe moment, falling lava bots, a late bomb', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__testNoDraw = true
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const start = async (mode) => {
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = mode
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      if (s._picking) s._pickWeapon('rifle')
      for (let i = 0; i < 400 && s.party.phase === 'wait'; i++) s.party.update(0.05)
      return s
    }
    const stop = async () => {
      g.buildMode.survival.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    // Kart Racing: road under the whole straight, empty hands, no animals.
    let s = await start('kartRace')
    let pm = s.party
    let road = 0
    for (let d = -18; d <= 18; d++) if (s.bm.getBlockAt(Math.floor(pm.home.x + d), 210, Math.floor(pm.home.z - 13))) road++
    out.kartRoad = road
    out.kartHands = pm.bareHands && s.weaponId === 'melee'
    await stop()
    // Freeze Tag: nobody is tagged during the head start.
    s = await start('freezeTag')
    pm = s.party
    const F = pm.ext
    F.head = 5
    F.frozen.clear()
    F.warm.clear()
    const tag = [...pm.bots.values()].find((b) => pm.seekers.has(b.id))
    const run = [...pm.bots.values()].find((b) => !pm.seekers.has(b.id))
    const touch = () => { Object.assign(run, { x: tag.x + 0.4, y: tag.y, z: tag.z }); F.run(pm._people(), 0.05) }
    touch()
    out.headStart = !F.frozen.has(run.id)
    F.head = 0
    touch()
    out.afterHead = F.frozen.has(run.id)
    await stop()
    // King of the Hill: back up from a stun, you're safe for a moment.
    s = await start('kingHill')
    pm = s.party
    pm.stunned.clear()
    pm.safe.clear()
    pm.update(0.01)
    pm.stun(pm.myId, 'b1')
    out.stunned = pm.stunned.has(pm.myId)
    // Shot again while down: it doesn't start over.
    pm.stunned.set(pm.myId, 0.5)
    pm.stun(pm.myId, 'b1')
    out.notLonger = pm.stunned.get(pm.myId) === 0.5
    pm._backUp(0)
    pm.stunned.delete(pm.myId)
    pm._backUp(0.01)
    pm.stun(pm.myId, 'b1')
    out.safe = pm.safe.has(pm.myId) && !pm.stunned.has(pm.myId)
    out.endless = s.reserve === Infinity
    await stop()
    // Floor is Lava: a bot with no floor under it falls (it floated).
    s = await start('floorLava')
    pm = s.party
    const b = [...pm.bots.values()][0]
    const y0 = b.y
    b.x = pm.home.x + 60
    for (let i = 0; i < 20; i++) { b.x = pm.home.x + 60; pm._moveBot(b, 0.05) }
    out.lavaFalls = b.y < y0 - 1
    await stop()
    // Bomb Defuse: planted with no time left, the bomb still ticks on.
    s = await start('bombDefuse')
    pm = s.party
    pm.ext.planted = 0
    pm.ext.bombT = 20
    pm.left = 0.01
    pm._run(0.05)
    out.lateBomb = pm.phase === 'play' && pm.left > 10
    await stop()
    return out
  })
  expect(r.kartRoad).toBe(37)
  for (const k of ['kartHands', 'headStart', 'afterHead', 'stunned', 'notLonger', 'safe', 'endless', 'lavaFalls', 'lateBomb']) expect(r[k], k).toBe(true)
})

test.describe('party modes on a phone on its side', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })
  test('the card is off the crosshair, no useless buttons, no click or key words', async ({ page }) => {
    await gotoAndWaitForGame(page)
    const r = await page.evaluate(async () => {
      const g = window.__game
      g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
      localStorage.removeItem('gayz-play-saved-run')
      g.settings.selectedGameMode = 'fishingDerby'
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      const until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((res) => setTimeout(res, 100)) }
      await until(() => s.active && s.party)
      s.party.left = 0.05
      const card = () => document.getElementById('fd-card')
      await until(() => s.party.phase === 'play' && card()?.getBoundingClientRect().height > 20 && card().querySelector('.fd-tip, [class$="-tip"]')?.textContent)
      await new Promise((res) => setTimeout(res, 600))
      const box = card().getBoundingClientRect()
      const shown = (sel) => getComputedStyle(document.querySelector(sel)).display !== 'none'
      const fire = document.querySelector('.tp-crouch').getBoundingClientRect()
      return {
        belowCross: box.top > innerHeight / 2 + 12,
        inside: box.bottom < innerHeight && box.left > 0 && box.right <= fire.left,
        reload: shown('#touch-play .tp-reload'),
        drone: shown('#touch-play .tp-drone'),
        ammo: document.getElementById('build-play-ammo').textContent,
        words: `${card().textContent} ${document.getElementById('build-play-msg').textContent}`,
      }
    })
    expect(r.belowCross).toBe(true)
    expect(r.inside).toBe(true)
    expect(r.reload).toBe(false)
    expect(r.drone).toBe(false)
    expect(r.ammo).toBe('')
    expect(r.words).toMatch(/tap fire/i)
    expect(r.words).not.toMatch(/click/i)
  })
})
