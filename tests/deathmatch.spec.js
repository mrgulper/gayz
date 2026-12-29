// Deathmatch and Team Deathmatch.
// Split out of the old buildmode.spec.js (2026-11-16) so a change only
// runs (and reads) the tests for its own area.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

// Deathmatch (2026-11-16): free for all with bots up to 8, endless ammo,
// kills, deaths and respawns, the kill feed, and the most kills winning.
test('Deathmatch: bots, kills, respawns and the winner', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'deathmatch'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const pm = s.party
    const D = pm.ext
    out.endlessAmmo = s.reserve === Infinity && document.getElementById('build-play-ammo')?.textContent.includes('∞')
    // Straight into the arena - no wait in the camp first.
    pm.update(0.05)
    out.noWait = pm.phase === 'play'
    pm.update(0.05)
    const me = pm.myId
    out.topBar = document.getElementById('dm-top')?.classList.contains('on') && /#\d+ of 8/.test(document.getElementById('dm-top').textContent)
    out.eightFighters = pm.phase === 'play' && pm.bots.size === 7 && D.hp.size === 8 && D.hp.get(me) === 100
    out.inArena = s.bm.tryMode.pos.y > 186 && D._inside(s.bm.tryMode.pos.x, s.bm.tryMode.pos.z)
    out.healthBar = document.getElementById('build-play-health-text')?.textContent === '100'
    // The bots hold fire from here on: a bot's own shot (or a bot falling
    // off) between our steps added feed lines and kills, so the exact
    // counts below failed now and then on CI.
    const holdFire = () => { for (const b of pm.bots.values()) b.shotIn = 1e9 }
    holdFire()
    // Shoot a bot down: a kill, a line in the feed, the bot back at full health.
    D.prot.clear()
    const bot = [...pm.bots.keys()][0]
    D._hit(bot, 40, me)
    out.botHit = D.hp.get(bot) === 60
    const deaths0 = D.deaths[bot] || 0
    const rows0 = document.querySelectorAll('#dm-feed .dm-feed-row').length
    D._hit(bot, 100, me)
    pm.update(0.05)
    out.killScore = pm.score[me] === 1
    out.killDeath = D.deaths[bot] === deaths0 + 1 && D.hp.get(bot) === 100
    out.killFeed = D.feed.some((f) => f.k === me && f.v === bot) && document.querySelectorAll('#dm-feed .dm-feed-row').length > rows0
    out.spawnSafe = D.prot.has(bot)
    // A second kill straight after: "Double Kill!".
    D.prot.clear()
    D._hit([...pm.bots.keys()][2], 100, me)
    pm.update(0.05)
    out.streak = document.getElementById('dm-streak')?.textContent === 'Double Kill!' && document.getElementById('dm-streak').classList.contains('on')
    pm.score[me] = 1
    // A bot gets me: I respawn at a spawn point with full health.
    D.prot.clear()
    const other = [...pm.bots.keys()][1]
    D._hit(me, 70, other)
    pm.update(0.05)
    out.myHealthShown = document.getElementById('build-play-health-text')?.textContent === '30'
    D._hit(me, 70, other)
    pm.update(0.05)
    // The kill cam: their name, no moving or shooting, my body safe under
    // the floor; RESPAWN_S later I'm back in the arena.
    const cam = document.getElementById('dm-killcam')
    out.killCam = !!D._cam && cam.classList.contains('on') && cam.textContent.includes(pm._name(other)) && s.bm.tryMode.hideGun === true && s.bm.tryMode.speedMult === 0 && s.tryFire() === false && s.bm.tryMode.pos.y < 186 && D.prot.has(me)
    D._cam.start -= 6000
    pm.update(0.05)
    out.iRespawned = !D._cam && !cam.classList.contains('on') && !s.bm.tryMode.hideGun && D.deaths[me] === 1 && D.hp.get(me) === 100 && pm.score[other] === 1 && s.bm.tryMode.pos.y > 186
    // A player joining takes a bot's place.
    const realPeople = pm._people
    pm._people = function () {
      const list = realPeople.call(this)
      return [...list, { id: 'Guest1', x: list[0].x, y: list[0].y, z: list[0].z }]
    }
    pm.update(0.05)
    holdFire()
    out.botLeavesForPlayer = pm.bots.size === 6 && D.hp.has('Guest1')
    pm._people = realPeople
    pm.update(0.05)
    // The host's sync carries it to a guest.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const copy = new D.constructor(pm)
    copy.apply(snap.x)
    out.snap = copy.hp.get(me) === 100 && copy.deaths[me] === 1 && copy.feed.length === D.feed.length && copy.feedN === D.feedN
    copy.dispose()
    // Time's up: the most kills wins.
    pm.score[me] = 5
    pm.left = 0.01
    pm.update(0.05)
    // (The Final Kill Cam plays first, then the board: skip it.)
    pm.ext.finalCam.end(false)
    pm.update(0.05)
    out.winner = pm.phase === 'end' && pm.winner === me && document.getElementById('dm-board')?.classList.contains('on')
    s.stop?.()
    g._exitBuildMode?.()
    await new Promise((res) => setTimeout(res, 200))
    out.cleanedUp = !document.getElementById('dm-feed') && !document.getElementById('dm-board') && !document.getElementById('dm-killcam') && !document.getElementById('dm-top') && !document.getElementById('dm-finalcam')
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Sky-arena modes start IN their arena, never in the zombie camp first;
// no animals in Deathmatch; spectating keeps its own camera (2026-11-16).
test('Arena modes start in the arena, Deathmatch has no animals, spectate camera holds', async ({ page }) => {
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
      return s
    }
    // Straight after start - gun picker still open, round not begun.
    for (const [mode, y] of [['floorLava', 230], ['musicalChairs', 220], ['deathmatch', 186]]) {
      const s = await start(mode)
      const tm = s.bm.tryMode
      out[`${mode}InArena`] = s.party.phase === 'wait' && tm.pos.y > y && s.bm.camera.position.y / s.B > y && s._groundUnder(tm.pos.x, tm.pos.y + 0.5, tm.pos.z) > y - 1
      if (mode !== 'deathmatch') s.stop()
    }
    const s = g.buildMode.survival
    s._pickWeapon('rifle')
    const pm = s.party
    const D = pm.ext
    for (let i = 0; i < 40; i++) s.update(0.05)
    out.noAnimals = s._noAnimals && s.animals.list.length === 0
    out.sameArena = pm.phase === 'play' && s.bm.tryMode.pos.y > 186 && D._inside(s.bm.tryMode.pos.x, s.bm.tryMode.pos.z)
    // Spectate: fly off; a respawn (or a fall check) can't pull the camera back.
    const sp = s.bm.spectate
    sp.enter()
    s.bm.camera.position.set(0, 300 * s.B, 0)
    D.prot.clear()
    const bot = [...pm.bots.keys()][0]
    D._hit(pm.myId, 999, bot)
    out.notHurt = D.hp.get(pm.myId) === 100
    // Killed anyway (a hit sent before I started spectating): the kill cam
    // and respawn want the camera - the free camera keeps it.
    s.spectating = false
    D._hit(pm.myId, 999, bot)
    s.spectating = true
    let jumps = 0
    for (let i = 0; i < 40; i++) {
      const was = s.bm.camera.position.clone()
      s.bm.update(0.05)
      if (s.bm.camera.position.distanceTo(was) > 0.01) jumps++
    }
    out.camHeld = jumps === 0 && Math.abs(s.bm.camera.position.y / s.B - 300) < 1 && Math.abs(s.bm.camera.position.x) < 1
    sp.exit()
    s.stop()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Deathmatch's Small Town (2026-11-16): a 121 x 121 named map, bots that
// hold and fire a real gun, find their way round buildings, and the
// minimap drawing the arena (not the camp far below).
test('Deathmatch: Small Town map, bots hold guns, minimap shows the arena', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'deathmatch'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const pm = s.party
    const D = pm.ext
    pm.update(0.05)
    pm.update(0.05)
    out.named = D.mapId === 'smallTown' && D.mapName() === 'Small Town' && D.startText().startsWith('Map: Small Town')
    // 121 x 121 (was 81 x 81): floor out to near the sides, void past the uneven edge
    // (2026-11-16, was trees and a wall).
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    const bm = s.bm
    out.bigFloor = !!bm.getBlockAt(hx + 33, 186, hz) && !!bm.getBlockAt(hx - 33, 186, hz) && !!bm.getBlockAt(hx, 186, hz + 33) && !!bm.getBlockAt(hx + 48, 186, hz) && !bm.getBlockAt(hx + 61, 186, hz) && !bm.getBlockAt(hx + 61, 192, hz) && !bm.getBlockAt(hx, 192, hz + 61) && !bm.getBlockAt(hx + 60, 186, hz + 60) && D._inside(hx + 60, hz - 60)
    out.streets = bm.getBlockAt(hx + 20, 186, hz + 1) === 'asphalt' && bm.getBlockAt(hx + 1, 186, hz - 20) === 'asphalt'
    // Every bot carries a gun from the list, held in its right hand.
    const bots = [...pm.bots.values()]
    // (their skins load first)
    for (let i = 0; i < 100 && !bots.every((b) => b.gun); i++) {
      pm.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    out.botsHoldGuns = bots.length === 7 && bots.every((b) => b.w && b.gun && b.gunId === b.w && b.gun.parent === b.body.limbPivots.armR)
    // A bot shooting: turns to its target, raises the gun, flashes, and
    // the shot count reaches guests with its gun.
    const b = bots[0]
    const before = b.fireN || 0
    pm._botFired(b)
    b.faceT = 1
    pm.update(0.01)
    out.firePose = b.fireN === before + 1 && !!b.flash && b.flash.parent === b.gun && b.body.limbPivots.armR.rotation.x < -1.3
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    out.snapGun = snap.bots[b.id].w === b.w && snap.bots[b.id].fs === b.fireN && snap.x.mp === 'smallTown'
    // Bots find a way round buildings: a path step towards a target
    // across the town, on walkable ground.
    const grid = D._navGrid()
    const target = { id: 'X', x: hx + 12.5, y: 187, z: hz + 29.5 }
    b.x = hx - 30.5
    b.z = hz + 0.5
    b.y = 187
    b.nav = null
    const step = D._navStep(b, target, 0.05)
    out.nav = !!grid && grid.reduce((a, v) => a + v, 0) > 3000 && !!step && Math.hypot(step.x - b.x, step.z - b.z) <= 4
    // The minimap: the arena from above, its name where the biome shows.
    const tm = s.bm.tryMode
    tm._drawMap(performance.now() + 1e6)
    out.skyMap = !!tm._skyMap?._layer && tm._skyMap._layer.w >= 100 && tm._skyMap._layer.w <= 121 && document.getElementById('build-try-biome')?.textContent === 'Small Town'
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Deathmatch map picker (2026-11-16): Game Mode > Deathmatch picks the
// map (Small Town unless picked); the Military Base builds with its
// helipad and uneven edge, every spawn has room to stand, and switching
// maps (a guest learning the host's pick) clears the old map's blocks.
test('Deathmatch: map picker, Military Base, void edge, falling off is a death', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    out.defaultTown = g.settings.dmMap === 'smallTown' && document.getElementById('dm-map-smallTown').classList.contains('active')
    g.settings.selectedGameMode = 'classic'
    document.getElementById('dm-map-militaryBase').click()
    out.picked = g.settings.dmMap === 'militaryBase' && g.settings.selectedGameMode === 'deathmatch' && document.getElementById('dm-map-militaryBase').classList.contains('active') && !document.getElementById('dm-map-smallTown').classList.contains('active')
    out.label = document.getElementById('dm-map-militaryBase').textContent === 'Military Base'
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const D = pm.ext
    const t0 = performance.now()
    pm.update(0.05)
    out.buildMs = Math.round(performance.now() - t0)
    pm.update(0.05)
    out.named = D.mapId === 'militaryBase' && D.mapName() === 'Military Base' && D.startText().startsWith('Map: Military Base') && pm.snapshot().x.mp === 'militaryBase'
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    const bm = s.bm
    const at = (x, y, z) => bm.getBlockAt(hx + x, 186 + y, hz + z)
    // The helipad's H and the helicopter on it.
    out.helipad = at(3, 0, 2) === 'whiteconcrete' && at(0, 0, 0) === 'whiteconcrete' && at(0, 4, 3) === 'blackconcrete'
    // The edge is void (2026-11-16): no wall, cliff, trees or water - the
    // outer ring and the cut corners are empty from under the floor up.
    let water = 0
    let ring = 0
    for (let x = -61; x <= 61; x++) {
      for (let z = -61; z <= 61; z++) {
        if (at(x, 0, z) === 'water') water++
        if (Math.abs(x) !== 61 && Math.abs(z) !== 61) continue
        for (let y = -3; y <= 17; y++) if (at(x, y, z)) ring++
      }
    }
    out.edge = water === 0 && ring === 0 && !at(-60, 0, -58) && !at(60, 0, 58) && !!at(15, 0, 0) && !!at(-25, 0, -49)
    // Falling off: a death for nobody, "fell" in the feed, the fall view.
    pm.update(0.05)
    const me = pm.myId
    D.prot.clear()
    const tm = bm.tryMode
    tm.pos.set(pm.home.x + 65, 186 - 12, pm.home.z)
    pm.update(0.05)
    pm.update(0.05)
    const f = D.feed.at(-1)
    out.fellDeath = D.deaths[me] === 1 && f?.k === me && f?.v === me && !pm.score[me]
    out.fellFeed = /fell$/.test(document.querySelector('#dm-feed .dm-feed-row:last-child')?.textContent || '')
    out.fellCam = !!D._cam && document.querySelector('#dm-killcam .dm-kc-name')?.textContent === 'You fell into the void'
    D._endCam(true)
    out.backIn = tm.pos.y > 186
    // A bot that falls: a death too, straight back in.
    const bot = [...pm.bots.values()][0]
    D.prot.clear()
    bot.y = 186 - 12
    pm.update(0.05)
    out.botFell = D.deaths[bot.id] === 1 && bot.y > 186
    // Every spawn: floor under, room for a body above.
    out.spawns = D.map.spawns.every(([x, z, h]) => s._solid(hx + x, 186 + h, hz + z) && !s._solid(hx + x, 187 + h, hz + z) && !s._solid(hx + x, 188 + h, hz + z))
    // Bots find their way across the base.
    const grid = D._navGrid()
    out.nav = !!grid && grid.reduce((a, v) => a + v, 0) > 2500
    // Switching to Small Town clears the base's blocks.
    D.mapId = 'smallTown'
    D.draw()
    out.switched = !at(0, 4, 3) && at(20, 0, 1) === 'asphalt' && !at(3, 0, 2)?.includes('white')
    s.stop?.()
    g._exitBuildMode?.()
    g.settings.dmMap = 'smallTown'
    return out
  })
  console.log('Military Base build ms:', r.buildMs)
  for (const [k, v] of Object.entries(r)) if (k !== 'buildMs') expect(v, k).toBe(true)
})

// Detailed buildings (2026-11-16): the Deathmatch maps use real stairs
// (turned the right way), slabs and ladders, and their Jump Pads, Speed
// Pads, Teleporter Pads and Wind Tunnels work in a round.
test('Deathmatch buildings: stairs, slabs, ladders and working pads', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'deathmatch'
    g.settings.dmMap = 'smallTown'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const D = pm.ext
    pm.update(0.05)
    pm.update(0.05)
    const bm = s.bm
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    const at = (x, y, z) => bm.getBlockAt(hx + x, 186 + y, hz + z)
    const face = (x, y, z) => bm._stairFacing.get(bm._key(hx + x, 186 + y, hz + z))
    const check = (name) => {
      // Every block the map asked for is really there (no unknown ids).
      let missing = 0
      for (const key of D._arenaKeys) {
        const [x, y, z] = key.split(',').map(Number)
        if (bm.getBlockAt(x, y, z) !== s._placed.get(key)) missing++
      }
      out[name + 'AllPlaced'] = missing === 0 && D._arenaKeys.size > 5000
      // Every spawn still has floor under and room above.
      out[name + 'Spawns'] = D.map.spawns.every(([x, z, h]) => s._solid(hx + x, 186 + h, hz + z) && !s._solid(hx + x, 187 + h, hz + z) && !s._solid(hx + x, 188 + h, hz + z))
    }
    check('town')
    // Pews face away from the door, the roofs are stairs rising to the
    // ridge, the store's steps go up northward, a ladder up the tower.
    out.pew = at(9, 1, -31) === 'darkoakplanksstairs' && face(9, 1, -31) === 0
    out.roof = at(-19, 5, -16) === 'thatchstairs' && face(-19, 5, -16) === 0 && at(-19, 5, -6) === 'thatchstairs' && face(-19, 5, -6) === 2
    out.storeSteps = at(22, 1, -11) === 'stonestairs' && face(22, 1, -11) === 2 && at(22, 2, -12) === 'stonestairs'
    out.ladders = at(-10, 5, -31) === 'ladder' && at(12, 5, -23) === 'ladder'
    out.slabs = at(12, 1, -33) === 'gold' && at(10, 1, -33) === 'quartzslab'
    // The pads are live special blocks.
    const tm = bm.tryMode
    const sp = bm.specials
    out.specialsOn = sp.active && sp.entryAt(hx - 20, 187, hz - 3)?.def.id === 'jumppad' && sp.entryAt(hx - 6, 186, hz + 18)?.def.id === 'windtunnel'
    D.prot.clear()
    // Jump Pad: launched up.
    tm.pos.set(hx - 19.5, 187.01, hz - 2.5)
    tm.vel.set(0, 0, 0)
    sp._onPadKey = null
    sp._padCd = 0
    sp.update(0.02, tm.pos)
    out.jumpPad = tm.vel.y >= 15
    // Teleporter Pad in the park: off to the parking lot.
    tm.pos.set(hx - 25.5, 187.01, hz + 32.5)
    tm.vel.set(0, 0, 0)
    sp._onPadKey = null
    sp._padCd = 0
    sp.update(0.02, tm.pos)
    out.teleport = Math.floor(tm.pos.x) === hx + 35 && Math.floor(tm.pos.z) === hz - 27
    // Wind Tunnel by the Town Hall: floats you up.
    tm.pos.set(hx - 5.5, 187.01, hz + 18.5)
    tm.vel.set(0, 0, 0)
    sp.update(0.02, tm.pos)
    out.tunnel = tm.vel.y > 3
    // The Military Base: ladders up the watchtowers, stairs to the HQ roof.
    s.stop?.()
    g._exitBuildMode?.()
    g.settings.dmMap = 'militaryBase'
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s2 = g.buildMode.survival
    for (let i = 0; i < 100 && !s2.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm2 = s2.party
    const D2 = pm2.ext
    pm2.update(0.05)
    pm2.update(0.05)
    const hx2 = Math.floor(pm2.home.x)
    const hz2 = Math.floor(pm2.home.z)
    const at2 = (x, y, z) => bm.getBlockAt(hx2 + x, 186 + y, hz2 + z)
    out.base = D2.mapId === 'militaryBase' && at2(-23, 4, -22) === 'ladder' && at2(9, 1, -23) === 'grayconcretestairs' && at2(-34, 9, -28) !== undefined
    out.baseSpecials = bm.specials.entryAt(hx2 + 30, 187, hz2 - 14)?.def.id === 'teleporterpad' && bm.specials.entryAt(hx2 + 22, 187, hz2 + 34)?.def.id === 'jumppad'
    let missing = 0
    for (const key of D2._arenaKeys) {
      const [x, y, z] = key.split(',').map(Number)
      if (bm.getBlockAt(x, y, z) !== s2._placed.get(key)) missing++
    }
    out.baseAllPlaced = missing === 0
    out.baseSpawns = D2.map.spawns.every(([x, z, h]) => s2._solid(hx2 + x, 186 + h, hz2 + z) && !s2._solid(hx2 + x, 187 + h, hz2 + z) && !s2._solid(hx2 + x, 188 + h, hz2 + z))
    s2.stop?.()
    g._exitBuildMode?.()
    g.settings.dmMap = 'smallTown'
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Docks (2026-11-16): the third Deathmatch map - picked from Game Mode >
// Deathmatch; the sea along the east (water, not void), the ship you walk
// onto, the cranes and the warehouse catwalk; every spawn has room.
test('Deathmatch: Docks map, sea, ship, cranes, warehouse', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    document.getElementById('dm-map-docks').click()
    out.picked = g.settings.dmMap === 'docks' && document.getElementById('dm-map-docks').classList.contains('active') && document.getElementById('dm-map-docks').textContent === 'Docks'
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const D = pm.ext
    const t0 = performance.now()
    pm.update(0.05)
    out.buildMs = Math.round(performance.now() - t0)
    pm.update(0.05)
    out.named = D.mapId === 'docks' && D.mapName() === 'Docks' && pm.snapshot().x.mp === 'docks'
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    const bm = s.bm
    const at = (x, y, z) => bm.getBlockAt(hx + x, 186 + y, hz + z)
    // The sea: water over sand past the yellow quay line, a quay wall.
    out.sea = at(24, -1, 20) === 'water' && at(24, -3, 20) === 'sand' && !at(24, 0, 20) && at(22, 0, 20) === 'yellowconcrete' && at(22, -2, 20) === 'stonebricks' && at(23, 0, 18) === 'ladder'
    // The ship: deck, gangway stairs, a hold under it, the bridge ladder.
    out.ship = at(29, 2, -10) === 'spruceplanks' && at(25, 2, -6) === 'spruceplanksstairs' && !at(29, 0, -10) && at(29, -3, -10) === 'blackconcrete' && at(27, 0, -11) === 'ladder' && at(30, 5, 12) === 'ladder'
    // A crane's ladder and boom, the warehouse catwalk and its stairs.
    out.cranes = at(13, 10, -15) === 'ladder' && at(30, 14, -12) === 'metal' && at(30, 14, 19) === 'metal'
    out.warehouse = at(-20, 5, 0) === 'spruceplanks' && at(-15, 5, 2) === 'spruceplanksstairs' && at(-35, 3, 20) === 'ladder' && at(-36, 4, 5) === 'brick'
    out.specials = bm.specials.entryAt(hx - 30, 187, hz - 14)?.def.id === 'teleporterpad' && bm.specials.entryAt(hx - 4, 187, hz - 32)?.def.id === 'jumppad'
    let missing = 0
    for (const key of D._arenaKeys) {
      const [x, y, z] = key.split(',').map(Number)
      if (bm.getBlockAt(x, y, z) !== s._placed.get(key)) missing++
    }
    out.allPlaced = missing === 0
    out.spawns = D.map.spawns.every(([x, z, h]) => s._solid(hx + x, 186 + h, hz + z) && !s._solid(hx + x, 187 + h, hz + z) && !s._solid(hx + x, 188 + h, hz + z))
    s.stop?.()
    g._exitBuildMode?.()
    g.settings.dmMap = 'smallTown'
    return out
  })
  console.log('docks build ms', r.buildMs)
  delete r.buildMs
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// The four new maps (2026-11-28): Rooftops, Supermarket, Castle and
// Floating Islands - picked from Game Mode > Deathmatch, every block in
// place, every spawn has room, their own places where they should be.
test('Deathmatch: Rooftops, Supermarket, Castle, Floating Islands maps', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const names = { rooftops: 'Rooftops', supermarket: 'Supermarket', castle: 'Castle', islands: 'Floating Islands' }
    for (const [id, name] of Object.entries(names)) {
      const btn = document.getElementById(`dm-map-${id}`)
      btn.click()
      out[`picked_${id}`] = g.settings.dmMap === id && btn.classList.contains('active') && btn.textContent === name
    }
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const D = pm.ext
    pm.update(0.05)
    pm.update(0.05)
    out.started = D.mapId === 'islands' && D.mapName() === 'Floating Islands'
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    const bm = s.bm
    const at = (x, y, z) => bm.getBlockAt(hx + x, 186 + y, hz + z)
    const ms = {}
    const check = (id) => {
      let missing = 0
      for (const key of D._arenaKeys) {
        const [x, y, z] = key.split(',').map(Number)
        if (bm.getBlockAt(x, y, z) !== s._placed.get(key)) missing++
      }
      out[`allPlaced_${id}`] = missing === 0 && D._arenaKeys.size > 5000
      const bad = D.map.spawns.filter(([x, z, y]) => !at(x, y, z) || at(x, y + 1, z) || at(x, y + 2, z))
      out[`spawns_${id}`] = bad.length === 0 || JSON.stringify(bad)
      out[`teams_${id}`] = D.map.teamSpawns.r.length >= 8 && D.map.teamSpawns.b.length >= 8
    }
    for (const id of ['rooftops', 'supermarket', 'castle', 'islands']) {
      D.mapId = id
      const t0 = performance.now()
      D.draw()
      ms[id] = Math.round(performance.now() - t0)
      check(id)
      if (id === 'rooftops') {
        // The Tower in the middle, the void between roofs, a bridge across.
        let bridge = 0
        for (let z = -3; z <= 5; z++) if (at(-11, 0, z)) bridge++
        out.rooftops = at(-5, 1, -5) === 'chiseledstonebricks' && !at(-11, 0, -6) && bridge >= 1 && at(5, 7, -2) === 'stonestairs'
      } else if (id === 'supermarket') {
        // Shelves, the office floor up the stairs, the fridges, the roof.
        out.supermarket = at(-22, 3, -5) === 'spruceplanks' && at(-20, 4, -18) === 'spruceplanks' && at(0, 1, -20) === 'lightbluestainedglass' && at(0, 9, 0) === 'smoothstone' && at(24, 5, -23) === 'ladder'
      } else if (id === 'castle') {
        // The walk on the wall, the open gate under its bars, the moat
        // and its bridge, the ladder out of the keep's roof.
        out.castle = !!at(10, 6, 24) && !at(0, 1, 24) && !at(0, 2, 24) && at(0, 4, 24) === 'oakfence' && at(0, 0, 27) === 'spruceplanks' && at(10, 0, 27) === 'water' && at(-6, 11, -6) === 'ladder'
      } else {
        // A bridge out of the middle, void beside it, the Jump Pad.
        out.islands = !!at(15, 0, 0) && !at(15, 0, 6) && bm.specials.entryAt(hx - 4, 187, hz)?.def.id === 'jumppad' && at(2, 4, 0) === 'ladder'
      }
    }
    s.stop?.()
    g._exitBuildMode?.()
    g.settings.dmMap = 'smallTown'
    return { out, ms }
  })
  console.log('new maps build ms', JSON.stringify(r.ms))
  for (const [k, v] of Object.entries(r.out)) expect(v, k).toBe(true)
})

// Batch 10 maps (2026-11-28): Pirate Cove, Space Station, Jungle Temple
// and Snowy Village - in the picker, every block in place, every spawn
// has room, their own places where they should be, the pond is slippery.
test('Deathmatch: Pirate Cove, Space Station, Jungle Temple, Snowy Village maps', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const names = { pirateCove: 'Pirate Cove', spaceStation: 'Space Station', jungleTemple: 'Jungle Temple', snowyVillage: 'Snowy Village' }
    for (const [id, name] of Object.entries(names)) {
      const btn = document.getElementById(`dm-map-${id}`)
      btn.click()
      out[`picked_${id}`] = g.settings.dmMap === id && btn.classList.contains('active') && btn.textContent === name
    }
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const D = pm.ext
    pm.update(0.05)
    pm.update(0.05)
    out.started = D.mapId === 'snowyVillage' && D.mapName() === 'Snowy Village'
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    const bm = s.bm
    const at = (x, y, z) => bm.getBlockAt(hx + x, 186 + y, hz + z)
    const ms = {}
    for (const id of Object.keys(names)) {
      D.mapId = id
      const t0 = performance.now()
      D.draw()
      ms[id] = Math.round(performance.now() - t0)
      let missing = 0
      for (const key of D._arenaKeys) {
        const [x, y, z] = key.split(',').map(Number)
        if (bm.getBlockAt(x, y, z) !== s._placed.get(key)) missing++
      }
      out[`allPlaced_${id}`] = missing === 0 && D._arenaKeys.size > 5000
      const bad = D.map.spawns.filter(([x, z, y]) => !at(x, y, z) || at(x, y, z) === 'water' || at(x, y + 1, z) || at(x, y + 2, z))
      out[`spawns_${id}`] = bad.length === 0 || JSON.stringify(bad)
      out[`teams_${id}`] = D.map.teamSpawns.r.length >= 8 && D.map.teamSpawns.b.length >= 8
      if (id === 'pirateCove') {
        // The ship's deck, the crow's nest ladder, shallow water, the fort.
        out.pirateCove = at(0, 3, 10) === 'spruceplanks' && at(5, 8, 10) === 'ladder' && at(0, 0, 40) === 'water' && at(0, -1, 40) === 'sand' && !!at(26, 2, -36) && !at(26, 2, -41)
      } else if (id === 'spaceStation') {
        // The reactor, a corridor's glass roof, void between modules, a
        // module roof ladder.
        out.spaceStation = at(0, 1, 0) === 'sealantern' && at(20, 4, 0) === 'lightbluestainedglass' && !at(20, 0, 20 + 8) && at(40, 6, -7) === 'ladder' && !!at(20, 0, 20)
      } else if (id === 'jungleTemple') {
        // The pyramid's stairs to the top, the idol, the river, the tunnel.
        out.jungleTemple = at(0, 8, 7) === 'mossystonebricksstairs' && at(0, 9, 0) === 'gold' && at(10, 0, 27) === 'water' && !at(10, 1, 5) && at(30, 0, 27) === 'jungleplanks'
      } else {
        // The ice pond (slippery), the tree's star, the bell tower ladder.
        const slip = s.skate?.mods(true, { x: hx + 6.5, y: 187, z: hz + 0.5 })
        out.snowyVillage = at(6, 0, 0) === 'ice' && at(0, 13, 0) === 'gold' && at(34, 12, 0) === 'ladder' && !!slip && slip.grip < 1
      }
    }
    s.stop?.()
    g._exitBuildMode?.()
    g.settings.dmMap = 'smallTown'
    return { out, ms }
  })
  console.log('batch 10 maps build ms', JSON.stringify(r.ms))
  for (const [k, v] of Object.entries(r.out)) expect(v, k).toBe(true)
})

// Breakable maps (2026-11-28; guns only break glass since 2026-12-25): a
// gun's shots leave a block alone, held up close too, but break glass; a
// knife's swings wear it down (harder ones take more), then it breaks;
// holding fire on it with a knife or an empty hand breaks it too; Jump Pads
// never break; broken blocks grow back after a while and all of them on a
// new round; a guest's break reaches the host; half the bots are careful
// at edges.
test('Deathmatch: guns only break glass, blocks break by hand, then grow back', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    g.settings.dmMap = 'castle'
    g.settings.selectedGameMode = 'deathmatch'
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const D = pm.ext
    pm.update(0.05)
    pm.update(0.05)
    const bm = s.bm
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    const A = (x, y, z) => [hx + x, 186 + y, hz + z]
    const at = (x, y, z) => bm.getBlockAt(...A(x, y, z))
    out.castle = D.mapId === 'castle'
    const wall = A(10, 3, 24)
    const type = bm.getBlockAt(...wall)
    const hp = bm.breakSeconds(type) * 60
    // A gun: no crack, no hole, and holding fire on it up close does nothing.
    s.forceWeapon('rifle')
    D.blocks.shot({ existingBlock: wall, t: 99 * s.B }, 9999)
    out.gunLeavesIt = bm.getBlockAt(...wall) === type && !bm.tryMode._cracked.has(bm._key(...wall)) && D.blocks.broken.size === 0
    out.gunNoDig = s._protects(...wall, true) === true && pm.mineBlock(...wall) === true && bm.getBlockAt(...wall) === type
    // ...the real shot too, straight at the wall.
    const ray = { origin: bm.camera.position.clone(), intersectBox: () => null }
    out.gunRealShot = D.shoot(ray, 50 * s.B, { existingBlock: wall, t: s.B }, 9999)?.block === true && bm.getBlockAt(...wall) === type
    // Glass breaks with one rifle shot, and can be held on with a gun.
    // (The castle has no windows: one goes in its wall.)
    const pane = A(14, 3, 24)
    bm.removeBlock(...pane)
    bm.placeBlock(...pane, 'glass', true)
    out.gunDigsGlass = D.blocks.isArena(...pane) && s._protects(...pane, true) === false
    D.blocks.shot({ existingBlock: pane, t: 9 * s.B }, 34)
    out.gunBreaksGlass = !bm.getBlockAt(...pane)
    D.blocks.reset()
    out.glassBack = bm.getBlockAt(...pane) === 'glass'
    // Shooting on at a wall up close says how blocks break, once a game.
    const said = []
    const msg = s._message
    s._message = (m) => said.push(m)
    D.blocks._nearShots = 0
    for (let i = 0; i < 20; i++) D.blocks.shot({ existingBlock: wall, t: 2 * s.B }, 10)
    s._message = msg
    out.hintOnce = said.length === 1 && /knife/.test(said[0])
    // An empty hand digs; a knife's swing wears a block down (a crack
    // shows), more swings break it.
    s.inv.select(5)
    out.emptyHand = s.holding?.kind === 'none' && s._protects(...wall, true) === false
    s.forceWeapon('melee')
    out.knife = !s.holding && s._protects(...wall, true) === false
    D.blocks.shot({ existingBlock: wall }, hp / 2)
    out.cracked = bm.getBlockAt(...wall) === type && bm.tryMode._cracked.has(bm._key(...wall))
    D.blocks.shot({ existingBlock: wall }, hp / 2 + 1)
    out.knifeBroken = !bm.getBlockAt(...wall) && D.blocks.broken.has('10_3_24') && !bm.tryMode._cracked.has(bm._key(...wall))
    out.inSync = pm.snapshot().x.bk.split(';').includes('10_3_24')
    // Glass is weaker than stone: one rifle shot (34).
    out.harder = bm.breakSeconds('glass') * 60 < 34 && bm.breakSeconds('stonebricks') * 60 > 34 * 3
    // Breaking it by hand (holding fire up close): the arena's own way.
    out.handAllowed = s._protects(...A(11, 3, 24), true) === false && s._protects(...A(11, 3, 24)) === true
    out.hand = pm.mineBlock(...A(11, 3, 24)) === true && !at(11, 3, 24)
    // Mode blocks (Jump Pads) never break; outside the arena isn't the arena's.
    out.pads = !Number.isFinite(bm.breakSeconds('jumppad')) && D.blocks.canBreak(...A(0, 1, 200)) === false
    // A guest's break, on the host.
    D.remoteHit({ id: 'db:12_3_24', dmg: 0, by: 'x' })
    out.remote = !at(12, 3, 24)
    // Grows back REGROW_S later (and not before).
    D.blocks.update(1)
    out.notYet = !at(10, 3, 24)
    for (const b of D.blocks.broken.values()) b.at -= 21000
    D.blocks._regrowIn = 0
    D.blocks.update(1)
    out.grewBack = at(10, 3, 24) === type && !!at(11, 3, 24) && !!at(12, 3, 24) && D.blocks.broken.size === 0
    // A new round: everything back.
    D.blocks.shot({ existingBlock: A(13, 3, 24) }, 9999)
    out.brokeAgain = !at(13, 3, 24)
    D.blocks.reset()
    out.roundReset = !!at(13, 3, 24) && D.blocks.broken.size === 0
    // Bots: each one careful or not (half and half); a careful one won't
    // step off into the void, the others will.
    const bots = [...pm.bots.values()]
    out.botsPicked = bots.length === 7 && bots.every((b) => typeof b.careful === 'boolean')
    const b0 = bots[0]
    const [vx, vy, vz] = A(0, 1, 80)
    b0.careful = true
    const careful = D.stepOK(b0, vx, vy, vz)
    b0.careful = false
    b0.slipAt = Infinity
    b0.slip = true
    out.carefulBots = careful === false && D.stepOK(b0, vx, vy, vz) === true && D.stepOK({ careful: true }, hx, 187, hz + 40) === true
    s.stop?.()
    g._exitBuildMode?.()
    g.settings.dmMap = 'smallTown'
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Team Deathmatch (2026-11-16): Red against Blue, 2v2 / 4v4 / Custom,
// bots fill both teams, no team damage, team kills win.
test('Team Deathmatch: size picker, even teams, no team damage, team wins', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    // The size row on Game Mode > Deathmatch: 4v4, then Custom 3, then 2v2.
    const btn = (v) => document.querySelector(`#tdm-size-row [data-tdm-size="${v}"]`)
    btn('4').click()
    out.pick4 = g.settings.tdmSize === 4 && g.settings.selectedGameMode === 'teamDeathmatch' && btn('4').classList.contains('active')
    btn('custom').click()
    const box = document.getElementById('tdm-size-input')
    box.value = '9'
    box.dispatchEvent(new Event('change'))
    out.customClamped = !box.hidden && g.settings.tdmSize === 4 && btn('custom').classList.contains('active')
    box.value = '3'
    box.dispatchEvent(new Event('change'))
    out.custom3 = g.settings.tdmSize === 3
    btn('2').click()
    out.pick2 = g.settings.tdmSize === 2 && box.hidden
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const pm = s.party
    const D = pm.ext
    out.endlessAmmo = s.reserve === Infinity
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    pm.update(0.05)
    const me = pm.myId
    const count = () => { const n = { r: 0, b: 0 }; for (const p of pm._people()) n[pm.teams.get(p.id)]++; return n }
    let n = count()
    out.twoVsTwo = pm.phase === 'play' && pm.bots.size === 3 && n.r === 2 && n.b === 2 && D.hp.size === 4
    // My side of the arena: Red west, Blue east.
    const dx = s.bm.tryMode.pos.x - pm.home.x
    out.mySide = pm.myTeam === 'r' ? dx < 0 : dx > 0
    const mate = [...pm.bots.keys()].find((id) => pm.teams.get(id) === pm.myTeam)
    const foe = [...pm.bots.keys()].find((id) => pm.teams.get(id) !== pm.myTeam)
    out.markColors = D.markColor(mate) === D.markColor(me) && D.markColor(foe) !== D.markColor(me)
    // No team damage; an enemy kill counts for my team.
    D.prot.clear()
    D._hit(mate, 50, me)
    out.noTeamDamage = D.hp.get(mate) === 100
    D._hit(foe, 100, me)
    pm.update(0.05)
    out.teamKill = pm.score[pm.myTeam] === 1 && D.kills[me] === 1 && D.deaths[foe] === 1 && pm.hudText().includes(pm.myTeam === 'r' ? 'Red 1 - 0 Blue' : 'Red 0 - 1 Blue')
    // A real player joining takes a bot's place and teams stay even.
    const realPeople = pm._people
    pm._people = function () {
      const list = realPeople.call(this)
      return [...list, { id: 'Guest1', x: list[0].x, y: list[0].y, z: list[0].z }]
    }
    pm.update(0.05)
    n = count()
    out.joinEven = pm.bots.size === 2 && n.r === 2 && n.b === 2 && pm.teams.has('Guest1')
    pm._people = realPeople
    pm.update(0.05)
    // The host's sync carries size, kills and teams.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const copy = new D.constructor(pm)
    copy.size = 4
    copy.apply(snap.x)
    out.snap = copy.size === 2 && copy.kills[me] === 1
    copy.dispose()
    // Time's up: the team with more kills wins.
    pm.score = { r: 3, b: 7 }
    pm.left = 0.01
    pm.update(0.05)
    // (The Final Kill Cam plays first, then the board: skip it.)
    pm.ext.finalCam.end(false)
    pm.update(0.05)
    out.teamWins = pm.phase === 'end' && pm.winner === 'b' && pm._won() === (pm.myTeam === 'b') && document.getElementById('dm-board')?.classList.contains('on')
    out.boardTitle = document.querySelector('#dm-board h3')?.textContent === 'Red 3 - 7 Blue'
    s.stop?.()
    g._exitBuildMode?.()
    await new Promise((res) => setTimeout(res, 200))
    out.cleanedUp = !document.getElementById('dm-feed')
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Deathmatch fixes (2026-11-16): the maps' stairs show straight away (a
// bulk build left their bounds stale, so they were culled), no random
// disasters in an arena and a shake always dies down, bots' names have no
// "(bot)", and every map grew to 121 x 121 with an outer ring of places.
test('Deathmatch: stairs show, no stuck shake, plain bot names, bigger maps', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'deathmatch'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const pm = s.party
    const D = pm.ext
    pm.update(0.05)
    pm.update(0.05)
    const bm = s.bm
    const B = s.B
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    const at = (x, y, z) => bm.getBlockAt(hx + x, 186 + y, hz + z)
    // Every stair in the arena sits inside its mesh's bounds once drawn.
    bm._flushBounds()
    const THREE = bm.camera.position.constructor
    let stairs = 0
    let outside = 0
    for (const [type, mesh] of Object.entries(bm._instancedMeshes)) {
      if (!type.endsWith('stairs') || !mesh.count) continue
      const keys = bm._instanceKeyByIndex[type] || []
      for (let i = 0; i < mesh.count; i++) {
        const [x, y, z] = String(keys[i]).split(',').map(Number)
        if (y < 186) continue
        stairs++
        const c = new THREE((x + 0.5) * B, (y + 0.5) * B, (z + 0.5) * B)
        if (!mesh.boundingSphere || mesh.boundingSphere.distanceToPoint(c) > 0.01) outside++
      }
    }
    out.stairsInBounds = stairs > 100 && outside === 0
    // No disaster rolls in an arena; a leftover shake fades on its own.
    const dis = bm.sky.disasters
    out.noDisasters = dis.inGame() === false
    dis.shake = 0.05
    for (let i = 0; i < 60; i++) dis.update(1 / 30, bm.camera)
    out.shakeFades = dis.shake === 0
    // The kill cam holds the camera: third person can't pull it away.
    bm.tryMode.view = 1
    bm.tryMode.camHeld = true
    out.camHeld = bm.tryMode.applyView() === null
    bm.tryMode.camHeld = false
    bm.tryMode.view = 0
    // Bot name tags are just the name.
    const tags = []
    for (const b of pm.bots.values()) b.group.traverse((o) => { if (o.userData?.text) tags.push(o.userData.text) })
    const names = [...pm.bots.values()].map((b) => pm._name(b.id))
    out.plainNames = names.length === 7 && names.every((n) => !/bot/i.test(n)) && tags.every((t) => !/\(bot\)/i.test(t))
    // 121 x 121: Small Town's ring road and outer places.
    out.townRing = D.map.half === 60 && at(43, 0, 10) === 'asphalt' && at(-49, 12, -28) === 'grayconcrete' && at(-22, 1, -50) === 'oakslab' && !!at(9, 1, -51) && at(50, 0, -32) === 'water'
    // Military Base: the plane you walk through, the control tower.
    D.mapId = 'militaryBase'
    D.draw()
    out.baseRing = !at(-5, 2, -49) && !at(-5, 3, -49) && at(-5, 1, -49) === 'lightgrayconcrete' && at(-5, 2, -45) === 'lightgrayconcrete' && at(34, 10, -52) === 'grayconcrete' && at(-40, 3, 47) === 'greenwool' && at(36, 12, -50) === 'metal'
    out.tagsSeen = tags.length === 7
    // Docks: the sea fort out on its island, reached by the long pier.
    D.mapId = 'docks'
    D.draw()
    out.docksRing = at(43, 0, 15) === 'oakplanks' && at(45, 0, 0) === 'sand' && at(52, 2, 0) === 'stonebricks' && !at(43, 1, 8) && at(-49, 3, -38) === 'coalblock'
    const sp = D.map.spawns
    out.spawnsOpen = sp.every(([x, z, y]) => !at(x, y + 1, z) && !at(x, y + 2, z) && !!at(x, y, z))
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Memory (2026-11-24): the arena floats high over the open world, so only
// a small patch of land grows under it, and the fog follows View Distance
// (not that patch's edge) so the whole arena stays in sight.
test('Deathmatch: only a small patch of land under the arena', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'deathmatch'
    g.settings.viewDistance = 'far'
    await g._enterBuildMode({ map: 'map3', play: true })
    const bm = g.buildMode
    for (let i = 0; i < 100 && !bm.survival.active; i++) await new Promise((res) => setTimeout(res, 100))
    bm._applyViewDistance()
    return { inArena: bm.inArena(), radius: bm.world.radius(), fogBlocks: Math.round(bm.scene.fog.far / (0.35 * (bm.sky?.fogFactor ?? 1))) }
  })
  expect(r.inArena).toBe(true)
  expect(r.radius).toBe(16)
  // 'far' is 128 blocks; the fog isn't pulled in to the small patch.
  expect(r.fogBlocks).toBe(128)
})

// Deathmatch modes (2026-11-28, DeathmatchModes.js): the Mode row, Gun
// Game's ladder, One in the Chamber's bullet and lives, Kill Confirmed's
// tags.
test('Deathmatch modes: Gun Game, One in the Chamber, Kill Confirmed', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const btn = (v) => document.querySelector(`#dm-mode-row [data-dm-mode="${v}"]`)
    btn('killConfirmed').click()
    out.kcPicksTeam = g.settings.dmVariant === 'killConfirmed' && g.settings.selectedGameMode === 'teamDeathmatch'
    btn('gunGame').click()
    out.ggPicksFfa = g.settings.dmVariant === 'gunGame' && g.settings.selectedGameMode === 'deathmatch' && btn('gunGame').classList.contains('active')
    const play = async () => {
      localStorage.removeItem('gayz-play-saved-run')
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      const pm = s.party
      for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
      pm.update(0.05)
      return { s, pm, D: pm.ext, me: pm.myId }
    }
    const leave = async (s) => {
      s.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    // --- Gun Game ---
    let { s, pm, D, me } = await play()
    out.ggMode = D.mode === 'gunGame' && s.weaponId === 'gpmg' && pm.hudText().includes('Gun 1/10')
    s._switching = true
    s._pickWeapon('rifle')
    s._switching = false
    out.ggLocked = s.weaponId === 'gpmg'
    D.prot.clear()
    const bots = [...pm.bots.keys()]
    D._hit(bots[0], 999, me)
    pm.update(0.05)
    out.ggNext = D.rules.lvl[me] === 1 && s.weaponId === 'rifle'
    // A knife kill sends them back a gun.
    D.rules.lvl[me] = 9
    D.rules.lvl[bots[1]] = 4
    pm.update(0.05)
    out.ggKnife = s.weaponId === 'melee'
    D.prot.clear()
    D._hit(bots[1], 999, me)
    out.ggWin = pm.phase === 'end' && pm.winner === me && D.rules.lvl[bots[1]] === 3
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const copy = new D.constructor(pm)
    copy.apply(snap.x)
    out.ggSnap = copy.mode === 'gunGame' && copy.rules.lvl[me] === 9
    copy.dispose()
    await leave(s)
    // --- One in the Chamber ---
    btn('oitc').click();
    ({ s, pm, D, me } = await play())
    out.oitcStart = D.mode === 'oitc' && s.weaponId === 'pistol' && s.mag === 1 && s.reserve === 0
    s.mag = 0
    pm.update(0.05)
    out.oitcKnife = s.weaponId === 'melee'
    D.prot.clear()
    const ob = [...pm.bots.keys()]
    D._hit(ob[0], 5, me)
    pm.update(0.05)
    out.oitcOneHit = D.deaths[ob[0]] === 1 && s.weaponId === 'pistol' && s.mag === 1
    // Three deaths: out.
    for (let i = 0; i < 2; i++) { D.prot.clear(); D._hit(ob[0], 5, me) }
    pm.update(0.05)
    out.oitcOut = D.isOut(ob[0]) && !D.hp.has(ob[0]) && pm.bots.get(ob[0]).y < 180
    // Everyone else out: I win.
    for (const id of ob.slice(1)) { D.deaths[id] = 3; D.rules.out.add(id); D.hp.delete(id) }
    pm.update(0.05)
    out.oitcWin = pm.phase === 'end' && pm.winner === me
    await leave(s)
    // --- Kill Confirmed ---
    btn('killConfirmed').click();
    ({ s, pm, D, me } = await play())
    out.kcMode = D.mode === 'killConfirmed' && D.teams
    const foe = [...pm.bots.keys()].find((id) => pm.teams.get(id) !== pm.myTeam)
    D.prot.clear()
    D._hit(foe, 999, me)
    out.kcNoKillScore = (pm.score[pm.myTeam] || 0) === 0 && D.rules.tags.length === 1
    // (Only me in the arena for this bit, so no bot grabs the tag first.)
    const realPeople = pm._people
    pm._people = function () { return realPeople.call(this).filter((p) => p.id === me) }
    const tag = D.rules.tags[0] || {}
    tag.x = s.bm.tryMode.pos.x + 6
    tag.z = s.bm.tryMode.pos.z
    tag.y = s.bm.tryMode.pos.y
    pm.update(0.05)
    out.kcTagMesh = D.rules._meshes.size === 1
    // I walk onto the tag: a point.
    s.bm.tryMode.pos.set(tag.x, tag.y, tag.z)
    D.prot.clear()
    pm.update(0.05)
    pm.update(0.05)
    pm._people = realPeople
    out.kcConfirmed = pm.score[pm.myTeam] === 1 && D.rules.tags.length === 0
    out.kcMeshGone = D.rules._meshes.size === 0
    await leave(s)
    btn('classic').click()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

test('Deathmatch modes: Juggernaut, Sharpshooter Roulette, Hardpoint', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const btn = (v) => document.querySelector(`#dm-mode-row [data-dm-mode="${v}"]`)
    btn('killConfirmed').click()
    btn('hardpoint').click()
    out.hpKeepsTeam = g.settings.dmVariant === 'hardpoint' && g.settings.selectedGameMode === 'teamDeathmatch'
    btn('juggernaut').click()
    out.jugPicksFfa = g.settings.dmVariant === 'juggernaut' && g.settings.selectedGameMode === 'deathmatch'
    const play = async () => {
      localStorage.removeItem('gayz-play-saved-run')
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      const pm = s.party
      for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
      pm.update(0.05)
      return { s, pm, D: pm.ext, me: pm.myId }
    }
    const leave = async (s) => {
      s.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    // --- Juggernaut ---
    let { s, pm, D, me } = await play()
    out.jugMode = D.mode === 'juggernaut' && !D.rules.jug && pm.hudText().includes('Juggernaut')
    const jb = [...pm.bots.keys()]
    D.prot.clear()
    D._hit(jb[0], 999, me)
    pm.update(0.05)
    out.jugFirstKill = D.rules.jug === me && D.rules.pts[me] === 1 && s.weaponId === 'gpmg' && D.markColor(me) === 0xff5a1a
    s._switching = true
    s._pickWeapon('rifle')
    s._switching = false
    out.jugLocked = s.weaponId === 'gpmg'
    // A quarter of the damage.
    D.prot.clear()
    D._hit(me, 40, jb[1])
    out.jugArmor = D.hp.get(me) === 90
    // Killing the Juggernaut: they become it, I get my gun back.
    D.prot.clear()
    D._hit(me, 9999, jb[1])
    pm.update(0.05)
    out.jugPassed = D.rules.jug === jb[1] && D.rules.pts[jb[1]] === 1 && s.weaponId === 'rifle' && pm.bots.get(jb[1]).w === 'gpmg'
    // A normal kill (not the Juggernaut's): no point.
    D.prot.clear()
    D._hit(jb[2], 999, jb[3])
    out.jugNoPoint = !D.rules.pts[jb[3]]
    D.rules.pts[jb[1]] = 9
    D.prot.clear()
    D._hit(jb[2], 9999, jb[1])
    out.jugWin = pm.phase === 'end' && pm.winner === jb[1]
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const copy = new D.constructor(pm)
    copy.apply(snap.x)
    out.jugSnap = copy.mode === 'juggernaut' && copy.rules.jug === jb[1] && copy.rules.pts[jb[1]] === 10
    copy.dispose()
    await leave(s)
    // --- Sharpshooter Roulette ---
    btn('roulette').click();
    ({ s, pm, D, me } = await play())
    const gun1 = D.rules.gun
    out.rrStart = D.mode === 'roulette' && s.weaponId === gun1 && [...pm.bots.values()].every((b) => b.w === gun1)
    for (let i = 0; i < 31 / 0.25; i++) { D.prot.clear(); pm.update(0.25) }
    out.rrSwap = D.rules.gun !== gun1 && s.weaponId === D.rules.gun && D.rules.n === 2
    await leave(s)
    // --- Hardpoint (free for all) ---
    btn('hardpoint').click();
    ({ s, pm, D, me } = await play())
    const w = D.rules.where()
    out.hpZone = D.mode === 'hardpoint' && !!w && Math.hypot(D.rules.zone.x, D.rules.zone.z) <= 38
    // Only me in it: points.
    const realPeople = pm._people
    pm._people = function () { return realPeople.call(this).filter((p) => p.id === me) }
    s.bm.tryMode.pos.set(w.x, w.y, w.z)
    D.prot.clear()
    for (let i = 0; i < 12; i++) pm.update(0.25)
    out.hpScore = D.rules.pts[me] === 3 && D.rules.holder === me && D.rules._mesh?.visible === true
    out.hpKillsNoPoints = (() => { const p = D.rules.pts[me]; D.prot.clear(); D._hit([...pm.bots.keys()][0], 999, me); return D.rules.pts[me] === p })()
    pm._people = realPeople
    // A bot in it too: contested, nobody scores.
    const bot = [...pm.bots.values()][1]
    D.prot.clear()
    const before = D.rules.pts[me]
    for (let i = 0; i < 8; i++) {
      bot.x = bot.tx = w.x + 1
      bot.z = bot.tz = w.z
      bot.y = bot.ty = w.y
      s.bm.tryMode.pos.set(w.x, w.y, w.z)
      D.prot.clear()
      pm.update(0.25)
    }
    out.hpContested = D.rules.holder === 'c' && D.rules.pts[me] === before
    out.hpDot = D.mapDots().some((d) => d.color === 0xff9a1a)
    // It moves.
    const zn = D.rules.zn
    D.rules.left = 0.1
    pm.update(0.25)
    out.hpMoves = D.rules.zn === zn + 1
    D.rules.pts[me] = 99
    pm._people = function () { return realPeople.call(this).filter((p) => p.id === me) }
    const w2 = D.rules.where()
    s.bm.tryMode.pos.set(w2.x, w2.y, w2.z)
    D.prot.clear()
    for (let i = 0; i < 6 && pm.phase === 'play'; i++) pm.update(0.25)
    pm._people = realPeople
    out.hpWin = pm.phase === 'end' && pm.winner === me
    await leave(s)
    // --- Hardpoint, Team Deathmatch: the team scores ---
    btn('killConfirmed').click()
    btn('hardpoint').click();
    ({ s, pm, D, me } = await play())
    out.hpTeam = D.mode === 'hardpoint' && D.teams
    const tw = D.rules.where()
    pm._people = function () { return realPeople.call(this).filter((p) => p.id === me) }
    s.bm.tryMode.pos.set(tw.x, tw.y, tw.z)
    D.prot.clear()
    for (let i = 0; i < 9; i++) pm.update(0.25)
    pm._people = realPeople
    out.hpTeamScore = pm.score[pm.myTeam] === 2 && D.rules.holder === pm.myTeam
    await leave(s)
    btn('classic').click()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

test('Deathmatch modes: Zombie Bounty, Sticks & Stones, Last Block Standing', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const btn = (v) => document.querySelector(`#dm-mode-row [data-dm-mode="${v}"]`)
    btn('killConfirmed').click()
    btn('bounty').click()
    out.bountyPicksFfa = g.settings.dmVariant === 'bounty' && g.settings.selectedGameMode === 'deathmatch'
    const play = async () => {
      localStorage.removeItem('gayz-play-saved-run')
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      const pm = s.party
      for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
      pm.update(0.05)
      return { s, pm, D: pm.ext, me: pm.myId }
    }
    const leave = async (s) => {
      s.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    // --- Zombie Bounty ---
    let { s, pm, D, me } = await play()
    const bb = [...pm.bots.keys()]
    out.zbMode = D.mode === 'bounty' && !D.rules.bounty && pm.hudText().includes('Zombie Bounty')
    D.prot.clear()
    D._hit(bb[0], 999, me)
    pm.update(0.05)
    out.zbFirst = D.rules.bounty === me && D.rules.pts[me] === 1 && D.markColor(me) === 0x5fd35a
    // Killing the bounty: 3 points, and they're the bounty now.
    D.prot.clear()
    D._hit(me, 9999, bb[1])
    pm.update(0.05)
    out.zbWorth3 = D.rules.pts[bb[1]] === 3 && D.rules.bounty === bb[1]
    // Their body turns green on my screen; the minimap shows them.
    // (No bot shoots while we wait - the points must stay put.)
    const hold = () => { for (const b of pm.bots.values()) b.shotIn = 999 }
    for (let i = 0; i < 60 && !pm.bots.get(bb[1]).body; i++) {
      hold()
      pm.update(0.05)
      await new Promise((res) => setTimeout(res, 100))
    }
    for (let i = 0; i < 12; i++) { hold(); pm.update(0.05) }
    const grp = pm.bots.get(bb[1]).group
    let tinted = 0
    grp?.traverse((o) => { if (o.isMesh && o.userData.zbOrig) tinted++ })
    out.zbGreen = !!grp && tinted > 0
    out.zbDot = D.mapDots().some((d) => d.color === 0x5fd35a)
    // A normal kill: 1 point; no new bounty until someone passes them.
    D.prot.clear()
    D._hit(bb[2], 999, bb[3])
    out.zbNormal = D.rules.pts[bb[3]] === 1 && D.rules.bounty === bb[1]
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const copy = new D.constructor(pm)
    copy.apply(snap.x)
    out.zbSnap = copy.mode === 'bounty' && copy.rules.bounty === bb[1] && copy.rules.pts[bb[1]] === 3
    copy.dispose()
    await leave(s)
    // --- Sticks & Stones ---
    btn('sticks').click();
    ({ s, pm, D, me } = await play())
    const sb = [...pm.bots.keys()]
    out.ssMode = D.mode === 'sticks' && s.weaponId === 'melee' && [...pm.bots.values()].every((b) => ['melee', 'tomahawk'].includes(b.w))
    s._switching = true
    s._pickWeapon('rifle')
    out.ssNoGun = s.weaponId === 'melee'
    s._pickWeapon('tomahawk')
    s._switching = false
    out.ssTomahawk = s.weaponId === 'tomahawk'
    // A thrown kill: just a kill. A swung kill: their score back to 0.
    pm.score[sb[0]] = 4
    D.prot.clear()
    D.lastThrown = true
    D._hit(sb[0], 999, me)
    D.lastThrown = false
    out.ssThrownKeeps = pm.score[sb[0]] === 4 && pm.score[me] === 1
    D.prot.clear()
    D._hit(sb[0], 999, me)
    out.ssSwungWipes = pm.score[sb[0]] === 3 && pm.score[me] === 2
    // A guest's thrown hit comes 1000 higher.
    pm.score[sb[1]] = 3
    D.prot.clear()
    D.remoteHit({ id: `d${sb[1]}`, dmg: 1100, by: sb[2] })
    out.ssGuestThrown = pm.score[sb[1]] === 3 && pm.score[sb[2]] === 1
    // My thrown knife hits a bot in its way.
    const tb = pm.bots.get(sb[3])
    const B = s.B
    D.prot.clear()
    const hpBefore = D.hp.get(sb[3])
    const ray = s.bm._raycaster.ray.clone()
    ray.origin.set((tb.x - 3) * B, (tb.y + 1) * B, tb.z * B)
    ray.direction.set(1, 0, 0)
    const hit = D.throwHit(ray, 6 * B, 100)
    out.ssThrowHits = !!hit && !hit.block && hpBefore > 0
    await leave(s)
    // --- Last Block Standing ---
    btn('lastBlock').click();
    ({ s, pm, D, me } = await play())
    out.lbMode = D.mode === 'lastBlock' && pm.hudText().includes('Last Block Standing')
    s.__testNoDraw = true
    // Shot: a respawn, still in.
    const lb = [...pm.bots.keys()]
    D.prot.clear()
    D._hit(lb[0], 999, me)
    out.lbShotStaysIn = !D.isOut(lb[0])
    // Fell: out.
    D.prot.clear()
    D._fell(lb[1])
    out.lbFellOut = D.isOut(lb[1]) && !D.hp.has(lb[1])
    // No regrowing.
    const h = pm.home
    const bx = Math.floor(h.x) + 2
    const bz = Math.floor(h.z) + 2
    const by = 186
    const had = s.bm.getBlockAt(bx, by, bz)
    if (had) D.blocks._break(bx, by, bz, false)
    D.blocks.broken.forEach((v) => { v.at -= 60000 })
    D.blocks.update(1)
    out.lbNoRegrow = !had || !s.bm.getBlockAt(bx, by, bz)
    // The floor crumbles from the edges in.
    const ringOf = (k) => { const [x, , z] = k.split(',').map(Number); return Math.max(Math.abs(x - Math.floor(h.x)), Math.abs(z - Math.floor(h.z))) }
    const outer = [...D._arenaKeys].filter((k) => ringOf(k) >= 55 && s.bm.getBlockAt(...k.split(',').map(Number))).length
    D.rules.t = 20 + 2 * 8 // the edge is 8 blocks in
    D.draw(0.016)
    const edge = D.rules.edge()
    const left = [...D._arenaKeys].filter((k) => ringOf(k) > edge && s.bm.getBlockAt(...k.split(',').map(Number))).length
    out.lbCrumbles = outer > 0 && edge === 60 + 2 - 8 && left === 0 && D.rules.gone.size > 0
    // Respawns land inside the floor that's left.
    const sp = D._spawnFor(me)
    out.lbSpawnInside = Math.max(Math.abs(sp.x - h.x), Math.abs(sp.z - h.z)) <= edge
    // A new round: the floor is back.
    const goneN = D.rules.gone.size
    D.rules.newRound()
    out.lbRoundBack = goneN > 0 && D.rules.gone.size === 0 && [...D._arenaKeys].filter((k) => ringOf(k) >= 55 && s.bm.getBlockAt(...k.split(',').map(Number))).length === outer
    // The last one in wins.
    for (const id of pm.bots.keys()) { D.prot.clear(); D._fell(id) }
    pm.update(0.05)
    out.lbLastWins = pm.phase === 'end' && pm.winner === me
    await leave(s)
    // The pick survives a reload of the settings.
    out.lbSaved = JSON.parse(localStorage.getItem('gayz-settings') || '{}').dmVariant === 'lastBlock'
    btn('classic').click()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Deathmatch modes batch 4 (2026-11-28): Builder Wars, Low Gravity,
// Headshots Only - all three in both Deathmatches.
test('Deathmatch modes: Builder Wars, Low Gravity, Headshots Only', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const btn = (v) => document.querySelector(`#dm-mode-row [data-dm-mode="${v}"]`)
    // A "both" mode keeps Team Deathmatch.
    btn('killConfirmed').click()
    btn('builder').click()
    out.bothKeepsTeam = g.settings.dmVariant === 'builder' && g.settings.selectedGameMode === 'teamDeathmatch'
    btn('gunGame').click()
    btn('builder').click()
    out.bothKeepsFfa = g.settings.dmVariant === 'builder' && g.settings.selectedGameMode === 'deathmatch'
    const play = async () => {
      localStorage.removeItem('gayz-play-saved-run')
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      const pm = s.party
      for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
      pm.update(0.05)
      return { s, pm, D: pm.ext, me: pm.myId }
    }
    const leave = async (s) => {
      s.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    const hold = (pm) => { for (const b of pm.bots.values()) b.shotIn = 999 }
    // --- Builder Wars ---
    let { s, pm, D, me } = await play()
    s.__testNoDraw = true
    hold(pm)
    pm.update(0.05)
    out.bwMode = D.mode === 'builder' && pm.hudText().includes('Builder Wars')
    out.bwStack = D.rules.have() === 20 && s.inv.hotbar[1]?.id === 'planks'
    // An empty cell of air near me: I may build there.
    const h = pm.home
    const fy = Math.round(h.y)
    let cell = null
    for (let dx = 2; dx < 12 && !cell; dx++) {
      for (let dz = -6; dz <= 6 && !cell; dz++) {
        const x = Math.floor(s.bm.tryMode.pos.x) + dx
        const z = Math.floor(s.bm.tryMode.pos.z) + dz
        if (!s.bm.getBlockAt(x, fy, z) && !s.bm.getBlockAt(x, fy + 1, z) && s.bm.getBlockAt(x, fy - 1, z)) cell = [x, fy, z]
      }
    }
    out.bwCell = !!cell
    out.bwPlaced = !!cell && s.placeBlockAt(...cell, 'planks') && D.blocks.isBuilt(...cell)
    // A gun leaves it alone; by hand it's gone, and it never grows back.
    D.blocks.shot({ existingBlock: cell, t: 99 * s.B }, 99999)
    out.bwGunLeaves = !!s.bm.getBlockAt(...cell)
    s.inv.select(1)
    pm.mineBlock(...cell)
    s.inv.select(0)
    out.bwHandGone = !s.bm.getBlockAt(...cell) && D.blocks.broken.size === 0 && !s._placed.has(s.bm._key(...cell))
    // A kill: 5 more blocks.
    const bb = [...pm.bots.keys()]
    D.prot.clear()
    D._hit(bb[0], 999, me)
    hold(pm)
    pm.update(0.05)
    out.bwKillRefill = D.rules.have() === 25
    // A bot puts up a wall.
    const bot = pm.bots.get(bb[1])
    const rnd = Math.random
    Math.random = () => 0
    const before = D.rules._n
    D.rules.onBotFired(bot)
    Math.random = rnd
    out.bwBotWall = D.rules._n > before
    // A new round: built blocks are cleared.
    s.placeBlockAt(...cell, 'planks')
    D.blocks.reset()
    out.bwRoundClears = !s.bm.getBlockAt(...cell)
    // Classic doesn't let anyone build in the arena.
    D._useMode('classic')
    out.classicNoBuild = D.protects(...cell) === true && D.rules === null
    out.bwStackGone = !s.inv.hotbar.some((it) => it?.id === 'planks')
    await leave(s)
    // --- Low Gravity ---
    btn('lowGrav').click();
    ({ s, pm, D } = await play())
    hold(pm)
    pm.update(0.05)
    s.update?.(0.016)
    out.lgMode = D.mode === 'lowGrav' && pm.hudText().includes('Low Gravity')
    out.lgGravity = D.gravity() === 0.33 && s.bm.tryMode.gravityMult === 0.33
    // A bot falls slower too.
    const lb = [...pm.bots.values()][0]
    lb.vy = 0
    const yy = lb.y
    lb.y += 5
    pm._moveBot(lb, 0.1)
    out.lgBotFloats = lb.vy > -28 * 0.1 * 0.5
    lb.y = yy
    await leave(s)
    out.lgBackToNormal = (g.buildMode?.tryMode?.gravityMult ?? 1) === 1
    // --- Headshots Only ---
    btn('headshots').click();
    ({ s, pm, D } = await play())
    hold(pm)
    out.hsMode = D.mode === 'headshots' && pm.hudText().includes('Headshots Only')
    const hb = [...pm.bots.values()][2]
    const B = s.B
    D.prot.clear()
    const hp0 = D.hp.get(hb.id)
    const ray = s.bm._raycaster.ray.clone()
    ray.origin.set((hb.x - 3) * B, (hb.y + 1) * B, hb.z * B)
    ray.direction.set(1, 0, 0)
    const body = D.shoot(ray, 6 * B, null, 50)
    out.hsBodyNothing = !!body?.block && D.hp.get(hb.id) === hp0
    ray.origin.set((hb.x - 3) * B, (hb.y + 1.8) * B, hb.z * B)
    const head = D.shoot(ray, 6 * B, null, 50)
    out.hsHeadHurts = !!head?.head && D.hp.get(hb.id) < hp0
    // A knife still hits the body.
    D.hp.set(hb.id, hp0)
    s._pickWeapon('melee')
    ray.origin.set((hb.x - 3) * B, (hb.y + 1) * B, hb.z * B)
    const knife = D.shoot(ray, 6 * B, null, 50)
    out.hsKnifeBody = !!knife && !knife.block && D.hp.get(hb.id) < hp0
    // Bots: fewer hits, each a headshot; a bot's knife as usual.
    hb.w = 'rifle'
    const bs = D.rules.botShot(hb, 0.5, 20)
    hb.w = 'melee'
    out.hsBotShot = bs.chance < 0.5 && bs.dmg === 30 && D.rules.botShot(hb, 0.5, 20) === null
    await leave(s)
    out.hsSaved = JSON.parse(localStorage.getItem('gayz-settings') || '{}').dmVariant === 'headshots'
    btn('classic').click()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Bot difficulty (2026-11-28): Easy / Normal / Hard / Custom (25-200) on
// Game Mode > Deathmatch, saved as settings.dmBotSkill; the bots use it.
test('Deathmatch: bot difficulty picker', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const btn = (v) => document.querySelector(`#dm-bot-row [data-dm-bot="${v}"]`)
    out.defaultNormal = g.settings.dmBotSkill === 100 && btn('100').classList.contains('active')
    out.labels = ['Easy', 'Normal', 'Hard', 'Custom'].join() === [...document.querySelectorAll('#dm-bot-row button')].map((b) => b.textContent).join()
    btn('50').click()
    out.easy = g.settings.dmBotSkill === 50 && g.settings.selectedGameMode === 'deathmatch' && btn('50').classList.contains('active') && !btn('100').classList.contains('active')
    btn('custom').click()
    const box = document.getElementById('dm-bot-input')
    box.value = '999'
    box.dispatchEvent(new Event('change'))
    out.clampHigh = !box.hidden && g.settings.dmBotSkill === 200 && btn('custom').classList.contains('active')
    box.value = '5'
    box.dispatchEvent(new Event('change'))
    out.clampLow = g.settings.dmBotSkill === 25
    btn('150').click()
    out.hard = g.settings.dmBotSkill === 150 && box.hidden
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const D = s.party.ext
    out.botsUseIt = D.botSkill === 1.5
    g.settings.dmBotSkill = 100
    return out
  })
  expect(r).toEqual({ defaultNormal: true, labels: true, easy: true, clampHigh: true, clampLow: true, hard: true, botsUseIt: true })
})

// Kill-streak rewards (2026-11-28, DeathmatchStreaks.js): 3 in a row =
// Full Health, 5 = Radar (red dots on the minimap), 7 = Air Strike (a
// ring, then a blast); bots get them too; off in a few modes.
test('Deathmatch: kill-streak rewards', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'deathmatch'
    g.settings.dmVariant = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const pm = s.party
    const D = pm.ext
    pm.update(0.05)
    pm.update(0.05)
    const me = pm.myId
    const K = D.streaks
    const bots = [...pm.bots.keys()]
    const kill = (id, by) => { D.prot.clear(); D._hit(id, 100, by) }
    out.hint = /Full Health/.test(document.getElementById('hub-dm-streak-hint')?.textContent || '')
    // 3 in a row: back to full health.
    for (let i = 0; i < 2; i++) kill(bots[i], me)
    D.hp.set(me, 30)
    kill(bots[2], me)
    pm.update(0.05)
    out.heal = K.n[me] === 3 && D.hp.get(me) === 100 && [...document.querySelectorAll('#dm-feed .dm-feed-streak')].some((e) => /Full Health/.test(e.textContent))
    // 5: Radar - every enemy on my minimap, in red.
    kill(bots[3], me)
    kill(bots[4], me)
    out.radar = K.radar.get(me) === 15 && D.mapDots().filter((d) => d.color === 0xff3b3b).length === 7
    // 7: an Air Strike on the enemy I'm looking at; it goes off and hurts them.
    kill(bots[5], me)
    const tg = pm.bots.get(bots[6])
    const at = s.bodyPos()
    // Close by, so a bot far off nearly in line can't score higher.
    tg.x = tg.tx = at.x + 4
    tg.z = tg.tz = at.z + 1
    s.bm._yaw = Math.atan2(-(tg.x - at.x), -(tg.z - at.z))
    // (Only this bot's spawn shield goes: the ones just respawned keep
    // theirs, so one can't stand in the aim line and be picked instead.)
    D.prot.delete(bots[0])
    D.prot.delete(bots[6])
    D._hit(bots[0], 100, me)
    out.strikeAimed = K.strikes.length === 1 && K.news.at(-1)?.tg === bots[6]
    D.prot.clear()
    const pos = { x: K.strikes[0].x, y: K.strikes[0].y, z: K.strikes[0].z }
    const before = D.deaths[bots[6]] || 0
    const tb = pm.bots.get(bots[6])
    Object.assign(tb, pos)
    tb.shotIn = 99
    D.streaks.draw(0.05)
    out.ring = K._fx.size === 1
    K.run(2.1)
    out.blast = K.strikes.length === 0 && ((D.deaths[bots[6]] || 0) > before || D.hp.get(bots[6]) <= 10)
    D.streaks.draw(0.05)
    out.boom = K._fx.size === 0 && K._booms.length === 1
    // Dying starts again; Radar goes.
    kill(me, bots[1])
    out.reset = !K.n[me] && !K.radar.has(me) && K.n[bots[1]] === 1
    // Bots get them too.
    for (let i = 0; i < 2; i++) kill(bots[2 + i], bots[1])
    out.botHeal = K.n[bots[1]] === 3 && K.news.some((w) => w.id === bots[1] && w.lvl === 3)
    // The sync carries it.
    const snap = D.snap()
    K.n = {}
    K.apply(snap.ks, () => true)
    out.sync = K.n[bots[1]] === 3
    // Off in One in the Chamber.
    D._useMode('oitc')
    K.n = {}
    for (let i = 0; i < 3; i++) kill(bots[2 + i], me)
    out.offInOitc = !K.news.some((w) => w.id === me && w.n > snap.ks.wn) && D.hp.get(me) !== undefined
    return out
  })
  expect(r).toEqual({ hint: true, heal: true, radar: true, strikeAimed: true, ring: true, blast: true, boom: true, reset: true, botHeal: true, sync: true, offInOitc: true })
})

test('Deathmatch modes: Domination', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const btn = (v) => document.querySelector(`#dm-mode-row [data-dm-mode="${v}"]`)
    btn('killConfirmed').click()
    btn('domination').click()
    out.domKeepsTeam = g.settings.dmVariant === 'domination' && g.settings.selectedGameMode === 'teamDeathmatch'
    const play = async () => {
      localStorage.removeItem('gayz-play-saved-run')
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      const pm = s.party
      for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
      pm.update(0.05)
      return { s, pm, D: pm.ext, me: pm.myId }
    }
    const leave = async (s) => {
      s.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    // --- Free for all ---
    document.getElementById('game-mode-deathmatch').click()
    out.domStaysFfa = g.settings.dmVariant === 'domination'
    let { s, pm, D, me } = await play()
    const R = D.rules
    const zs = R.zones
    out.domThree = D.mode === 'domination' && zs.length === 3 && zs.every((z) => Math.hypot(z.x, z.z) <= 44)
    out.domApart = Math.min(...[[0, 1], [0, 2], [1, 2]].map(([a, b]) => Math.hypot(zs[a].x - zs[b].x, zs[a].z - zs[b].z))) >= 12
    out.domHud = pm.hudText().includes('Domination') && pm.hudText().includes('A')
    const realPeople = pm._people
    const onlyMe = function () { return realPeople.call(this).filter((p) => p.id === me) }
    pm._people = onlyMe
    const wA = R.where(zs[0])
    s.bm.tryMode.pos.set(wA.x, wA.y, wA.z)
    D.prot.clear()
    for (let i = 0; i < 4 * 4; i++) { D.prot.clear(); pm.update(0.25) }
    out.domTakingNotYet = !zs[0].owner && zs[0].by === me && pm.hudText().includes('Taking A')
    for (let i = 0; i < 6; i++) { D.prot.clear(); pm.update(0.25) }
    out.domTaken = zs[0].owner === me
    out.domMeshes = R._meshes.length === 3 && R._meshes[0].visible
    out.domDots = D.mapDots().filter((d) => d.label).length === 3 && D.mapDots().some((d) => d.label === 'A' && d.color === 0x3ad46a)
    // Walk away: it stays mine and keeps scoring.
    s.bm.tryMode.pos.set(wA.x + 30, wA.y + 50, wA.z)
    const p0 = R.pts[me]
    for (let i = 0; i < 12; i++) { D.prot.clear(); pm.update(0.25) }
    out.domKeeps = zs[0].owner === me && R.pts[me] >= p0 + 2
    // Kills score nothing.
    const p1 = R.pts[me]
    D.prot.clear()
    D._hit([...pm.bots.keys()][0], 999, me)
    out.domKillsNoPoints = R.pts[me] === p1
    // A bot takes it back (I'm away; only that bot counts).
    const bot = [...pm.bots.values()][1]
    pm._people = function () { return realPeople.call(this).filter((p) => p.id === bot.id) }
    for (let i = 0; i < 24; i++) {
      bot.x = bot.tx = wA.x
      bot.z = bot.tz = wA.z
      bot.y = bot.ty = wA.y
      D.prot.clear()
      pm.update(0.25)
    }
    out.domBotTook = zs[0].owner === bot.id
    // Me and the bot inside: contested, frozen.
    pm._people = function () { return realPeople.call(this).filter((p) => p.id === me || p.id === bot.id) }
    const prog = []
    for (let i = 0; i < 8; i++) {
      bot.x = bot.tx = wA.x + 1
      bot.z = bot.tz = wA.z
      bot.y = bot.ty = wA.y
      s.bm.tryMode.pos.set(wA.x, wA.y, wA.z)
      D.prot.clear()
      pm.update(0.25)
      prog.push(zs[0].prog)
    }
    out.domContested = zs[0].in === 'c' && zs[0].owner === bot.id && prog[7] === prog[0] && pm.hudText().includes('contested')
    pm._people = realPeople
    // Snapshot copies the zones.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const copy = new D.constructor(pm)
    copy.apply(snap.x)
    out.domSnap = copy.mode === 'domination' && copy.rules.zones.length === 3 && copy.rules.zones[0].owner === bot.id
    copy.dispose()
    // The win.
    zs[1].owner = me
    R.pts[me] = 199
    pm._people = onlyMe
    s.bm.tryMode.pos.set(wA.x + 30, wA.y + 50, wA.z)
    for (let i = 0; i < 6 && pm.phase === 'play'; i++) { D.prot.clear(); pm.update(0.25) }
    pm._people = realPeople
    out.domWin = pm.phase === 'end' && pm.winner === me
    await leave(s)
    // --- Team Deathmatch: the team scores ---
    btn('killConfirmed').click()
    btn('domination').click();
    ({ s, pm, D, me } = await play())
    out.domTeam = D.mode === 'domination' && D.teams
    const tz = D.rules.zones[1]
    const tw = D.rules.where(tz)
    pm._people = function () { return realPeople.call(this).filter((p) => p.id === me) }
    s.bm.tryMode.pos.set(tw.x, tw.y, tw.z)
    const s0 = pm.score[pm.myTeam] || 0
    for (let i = 0; i < 4 * 8; i++) { D.prot.clear(); pm.update(0.25) }
    pm._people = realPeople
    out.domTeamScore = tz.owner === pm.myTeam && (pm.score[pm.myTeam] || 0) >= s0 + 2
    // Bots head for zones.
    const goals = [...pm.bots.values()].map((b) => { b.domGo = true; return D.rules.botGoal(b) })
    out.domBotsGo = goals.every((q) => q && Number.isFinite(q.x))
    await leave(s)
    btn('classic').click()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

test('Deathmatch: grappling hook', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'deathmatch'
    g.settings.dmVariant = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const D = pm.ext
    pm.update(0.05)
    pm.update(0.05)
    const H = D.hook
    const p = s.bm.tryMode.pos
    out.ready = H.on && H.ready()
    // Up in the open sky above the arena (a random map can put a roof or
    // a tree over the start - it caught the ray / my head; flaky until
    // 2026-12-03), on one stone block I can stand on.
    const bx = Math.floor(p.x)
    const bz = Math.floor(p.z)
    const by = Math.floor(p.y) + 25
    for (let y = by; y <= by + 40; y++) for (let x = bx - 2; x <= bx + 2; x++) for (let z = bz - 2; z <= bz + 2; z++) if (s.bm.getBlockAt(x, y, z)) s.bm.removeBlock(x, y, z)
    s.bm.placeBlock(bx, by, bz, 'stone')
    p.set(bx + 0.5, by + 1, bz + 0.5)
    s.bm.tryMode.vel?.set?.(0, 0, 0)
    // A ray straight down onto the block lands ON it.
    const down = H._cast({ x: p.x, y: p.y + 10, z: p.z }, { x: 0, y: -1, z: 0 }, 40)
    out.castTop = !!down && down.top === true && Math.abs(down.y - p.y) < 3
    // Nothing in range: a miss, no cooldown.
    out.miss = H._cast({ x: p.x, y: p.y + 30, z: p.z }, { x: 0, y: 1, z: 0 }, 40) === null
    // Hooked to a spot 8 up: it pulls me there, then cools down.
    const startY = p.y
    const real = H._cast
    H._cast = () => ({ ax: p.x, ay: p.y + 9, az: p.z, x: p.x, y: p.y + 8, z: p.z, top: false })
    out.fired = H.fire() === true && !!H.mine && H.cd > 0
    H._cast = real
    let top = p.y
    for (let i = 0; i < 60 && H.mine; i++) {
      D.hp.set(pm.myId, 100)
      s.bm.update(0.05)
      top = Math.max(top, p.y)
    }
    out.pulledUp = top - startY > 5 && !H.mine
    out.cooling = H.cd > 0 && H.fire() === false
    // The ring by the crosshair is there (the phone button needs a touch screen).
    H.update(0.01)
    out.ring = !!document.getElementById('dm-hook-ring')
    // Bots' ropes go out in the sync.
    const bot = [...pm.bots.keys()][0]
    H.botHooks.set(bot, { x: 1, y: 2, z: 3, ax: 1, ay: 2, az: 3, t: 0 })
    const snap = D.snap()
    H.botHooks.clear()
    H.apply(snap.gk, () => true)
    out.sync = H.botHooks.has(bot) && H.botHooks.get(bot).ay === 2
    // Off in Sticks & Stones.
    D._useMode('sticks')
    out.offInSticks = !H.on && H.fire() === false
    return out
  })
  expect(r).toEqual({ ready: true, castTop: true, miss: true, fired: true, pulledUp: true, cooling: true, ring: true, sync: true, offInSticks: true })
})

test('Deathmatch: wall-running', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'deathmatch'
    g.settings.dmVariant = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const D = pm.ext
    pm.update(0.05)
    pm.update(0.05)
    const W = D.wall
    const bm = s.bm
    const tm = bm.tryMode
    // A test run high up: a floor and a wall on the +z side, along x.
    const p = tm.pos
    const cx = Math.floor(p.x) - 2
    const cz = Math.floor(p.z)
    const H = Math.floor(p.y) + 20
    for (let x = cx - 1; x <= cx + 24; x++) {
      s._putBlock(x, H - 1, cz, 'planks')
      for (let y = H - 1; y <= H + 4; y++) s._putBlock(x, y, cz + 1, 'planks')
    }
    // In the air beside it, sprinting along +x (yaw -90 degrees).
    bm._yaw = -Math.PI / 2
    tm.pos.set(cx + 0.5, H + 1.5, cz + 0.5)
    tm.vel.set(7, 3, 0)
    tm.onGround = false
    bm._keys.add('KeyW')
    bm._keys.add('ShiftLeft')
    // (No weapon picked here, so the Deathmatch's own frame - which runs
    // the lean - is run by hand.)
    const keep = () => {
      D.hp.set(pm.myId, 100)
      D.prot.set(pm.myId, 5)
      W.update(1 / 30)
    }
    let startedAt = -1
    for (let i = 0; i < 6 && startedAt < 0; i++) {
      keep()
      bm.update(1 / 30)
      if (W.run) startedAt = i
    }
    out.started = startedAt >= 0
    const y0 = tm.pos.y
    const x0 = tm.pos.x
    for (let i = 0; i < 15; i++) {
      keep()
      bm.update(1 / 30)
    }
    // Half a second on: still on, moved along, barely sunk; the view leans.
    out.running = !!W.run
    out.along = tm.pos.x - x0 > 2.5
    out.slowSink = y0 - tm.pos.y < 0.6
    out.leans = W.roll > 0.03 && tm.wallRoll === W.roll
    // Jump: kicks off away from the wall (-z) and up.
    bm._keys.add('Space')
    keep()
    bm.update(1 / 30)
    bm._keys.delete('Space')
    out.wallJump = !W.run && tm.vel.z < -3 && tm.vel.y > 4
    bm._keys.delete('KeyW')
    bm._keys.delete('ShiftLeft')
    for (let i = 0; i < 20; i++) {
      keep()
      bm.update(1 / 30)
    }
    out.leanBack = Math.abs(W.roll) < 0.02
    // A bot on the floor by the wall, facing along it, runs it.
    const bot = [...pm.bots.values()][0]
    W.reset()
    Object.assign(bot, { x: cx + 0.5, y: H, z: cz + 0.5, vy: 0, tyaw: Math.atan2(1, 0), wrIn: 0, careful: false })
    const realRand = Math.random
    Math.random = () => 0
    W.botThink(bot, 0.05)
    Math.random = realRand
    out.botStarts = W.botRuns.has(bot.id)
    const bx = bot.x
    let maxY = bot.y
    for (let i = 0; i < 10; i++) {
      W.moveBot(bot, 0.05)
      maxY = Math.max(maxY, bot.y)
    }
    out.botRuns = bot.x - bx > 2.5 && maxY > H + 0.5
    // ...and kicks off at the end.
    W.botRuns.get(bot.id).t = 9
    W.moveBot(bot, 0.05)
    out.botKicks = !W.botRuns.has(bot.id) && W.botKicks.has(bot.id) && bot.vy > 5
    return out
  })
  expect(r).toEqual({ started: true, running: true, along: true, slowSink: true, leans: true, wallJump: true, leanBack: true, botStarts: true, botRuns: true, botKicks: true })
})

// Custom map (2026-11-28, DeathmatchCustom.js): a Map Editor save slot as
// the arena - cut to 121 x 121, lifted onto the Deathmatch floor, zombie
// blocks left out, spawns picked from its floor, and sent to guests online
// (here through a stand-in for Firestore).
test('Deathmatch: Custom map from a Map Editor build', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    let saved = null
    g.__dmArenaBackendForTests = { saveDmArena: async (uid, d) => { saved = { uid, ...d } }, fetchDmArena: async (uid) => (saved?.uid === uid ? saved : null) }
    const out = {}
    // Slot 3 (index 2): grass ground, a 5-high stone tower, a Loot Chest,
    // a little water and a block past the arena's edge.
    const runs = []
    for (let z = -64; z < 64; z++) runs.push(`-1,${z},-64,128,0`)
    for (let y = 0; y < 5; y++) runs.push(`${y},10,10,1,1`)
    runs.push('0,0,5,1,2', '0,-20,20,3,3', '0,0,63,1,1')
    const keep = {}
    for (const k of ['buildmode-slot-2', 'buildmode-thumb-2', 'buildmode-slot-5']) keep[k] = localStorage.getItem(k)
    localStorage.setItem('buildmode-slot-2', JSON.stringify({ v: 2, p: ['grass', 'stone', 'lootchest', 'water'], r: runs.join(';'), d: [] }))
    localStorage.setItem('buildmode-thumb-2', 'data:image/png;base64,iVBORw0KGgo=')
    localStorage.removeItem('buildmode-slot-5')
    // The picker: Custom shows only the filled slots, with their picture.
    g.settings.selectedGameMode = 'classic'
    document.getElementById('dm-map-custom').click()
    const pick = document.getElementById('dm-custom-pick')
    const slotBtns = [...document.querySelectorAll('#dm-custom-row .dm-custom-btn')]
    const mine = slotBtns.find((b) => b.dataset.dmSlot === '2')
    out.picker = g.settings.dmMap === 'custom' && g.settings.selectedGameMode === 'deathmatch' && !pick.hidden && document.getElementById('dm-map-custom').textContent === 'Custom'
    out.slotListed = !!mine && mine.textContent === 'Slot 3' && mine.classList.contains('has-thumb') && !slotBtns.some((b) => b.dataset.dmSlot === '5')
    mine.click()
    out.slotPicked = g.settings.dmCustomSlot === 2 && mine.isConnected === false ? document.querySelector('#dm-custom-row [data-dm-slot="2"]').classList.contains('active') : mine.classList.contains('active')
    // Every slot button is the same size.
    const sizes = [...document.querySelectorAll('#dm-custom-row .dm-custom-btn')].map((b) => `${b.offsetWidth}x${b.offsetHeight}`)
    out.sameSize = new Set(sizes).size === 1
    document.getElementById('dm-map-smallTown').click()
    out.hides = pick.hidden
    document.getElementById('dm-map-custom').click()
    // The round.
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const D = pm.ext
    pm.update(0.05)
    pm.update(0.05)
    out.named = D.mapId === 'custom' && D.mapName() === 'Custom (Slot 3)' && D.startText().startsWith('Map: Custom (Slot 3)')
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    const bm = s.bm
    const at = (x, y, z) => bm.getBlockAt(hx + x, 186 + y, hz + z)
    out.build = at(0, 0, 0) === 'grass' && at(10, 1, 10) === 'stone' && at(10, 5, 10) === 'stone' && !at(10, 6, 10) && at(20, 1, -20) === 'water'
    out.noChest = !at(5, 1, 0)
    // Past the edge: void (the stray block at x=63 is gone too).
    let ring = 0
    for (let x = -61; x <= 61; x++) for (let z = -61; z <= 61; z++) if ((Math.abs(x) === 61 || Math.abs(z) === 61) && at(x, 0, z)) ring++
    out.edge = ring === 0 && !at(63, 1, 0)
    out.spawns = D.map.spawns.length >= 8 && D.map.spawns.every(([x, z, h]) => s._solid(hx + x, 186 + h, hz + z) && !s._solid(hx + x, 187 + h, hz + z) && at(x, h, z) !== 'water')
    // Online: signed out = a note, no upload; signed in = uploaded, and
    // the sync names it.
    g._cloudUid = null
    pm.snapshot()
    out.noUpload = !saved && !pm.snapshot().x.ca
    g._cloudUid = 'testUid12345'
    pm.snapshot()
    for (let i = 0; i < 20 && !D._arenaRef; i++) await new Promise((res) => setTimeout(res, 50))
    const x = pm.snapshot().x
    out.uploaded = saved?.uid === 'testUid12345' && x.mp === 'custom' && x.ca?.u === 'testUid12345' && x.ca.h === saved.hash && saved.data.length < 100000
    // A guest learning it from the sync (starting from another map).
    D._custom = null
    D._arenaTry = ''
    D.mapId = 'smallTown'
    D.draw()
    out.guestBefore = at(20, 0, 1) === 'asphalt'
    D.apply({ mp: 'custom', ca: x.ca })
    for (let i = 0; i < 20 && D.mapId !== 'custom'; i++) await new Promise((res) => setTimeout(res, 50))
    D.draw()
    out.guest = D.mapId === 'custom' && D.mapName().startsWith('Custom') && at(10, 5, 10) === 'stone' && at(20, 0, 1) === 'grass'
    // Bad sync data is ignored.
    D.apply({ mp: 'custom', ca: { u: '<b>', h: 'x' } })
    out.badRef = D.mapId === 'custom'
    s.stop?.()
    g._exitBuildMode?.()
    // An empty slot plays Small Town.
    g.settings.dmCustomSlot = 5
    await g._enterBuildMode({ map: 'map3', play: true })
    const s2 = g.buildMode.survival
    for (let i = 0; i < 100 && !s2.active; i++) await new Promise((res) => setTimeout(res, 100))
    out.emptyTown = s2.party.ext.mapId === 'smallTown'
    s2.stop?.()
    g._exitBuildMode?.()
    g.settings.dmMap = 'smallTown'
    g.settings.dmCustomSlot = 0
    g._cloudUid = null
    for (const [k, v] of Object.entries(keep)) if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v)
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Spawn shield, round awards, Bonk Arena (2026-11-28, Gaymi's picks):
// a 2 s shield after a respawn that firing ends, up to 3 just-for-fun
// award cards on the board at the end, and a hammer mode where hits
// knock people flying and a knock into the void is a kill.
test('Deathmatch: spawn shield, round awards, Bonk Arena', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const btn = (v) => document.querySelector(`#dm-mode-row [data-dm-mode="${v}"]`)
    const play = async () => {
      localStorage.removeItem('gayz-play-saved-run')
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      const pm = s.party
      for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
      pm.update(0.05)
      return { s, pm, D: pm.ext, me: pm.myId }
    }
    const leave = async (s) => {
      s.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    const hold = (pm) => { for (const b of pm.bots.values()) b.shotIn = 999 }
    const miss = { intersectBox: () => null, origin: { x: 0, y: 0, z: 0 } }
    // --- Spawn shield ---
    btn('classic').click()
    let { s, pm, D, me } = await play()
    const bb = [...pm.bots.keys()]
    hold(pm)
    D.prot.clear()
    D._hit(bb[0], 999, me)
    out.shieldOn = D.prot.get(bb[0]) === 2 && D._safeIds().has(bb[0]) && pm.snapshot().x.sp.split(',').includes(bb[0])
    D._hit(bb[0], 30, bb[1])
    out.shieldBlocks = D.hp.get(bb[0]) === 100
    D.draw(0.016)
    out.bubble = D._bubbles.has(bb[0]) && D._bubbles.get(bb[0]).visible && D._bubbles.get(bb[0]).parent === s.bm.scene
    // Hitting someone ends your own shield.
    D._hit(bb[1], 30, bb[0])
    out.shieldEndsOnHit = !D.prot.has(bb[0]) && D.hp.get(bb[1]) === 70
    D.draw(0.016)
    out.bubbleGone = !D._bubbles.has(bb[0])
    // Mine: a tag in the top bar; any shot (even a miss) ends it.
    D.prot.set(me, 2)
    pm.update(0.05)
    const tag = document.querySelector('#dm-top .dm-top-shield')
    out.myTag = tag?.classList.contains('on') && tag.textContent === 'Spawn shield'
    D.shoot(miss, 10, null, 10)
    pm.update(0.05)
    out.myShotEnds = !D.prot.has(me) && !tag.classList.contains('on')
    // A guest's copy reads the list from the host.
    D.prot.set(bb[2], 1)
    const snapS = JSON.parse(JSON.stringify(pm.snapshot()))
    const gpm = Object.create(pm, { runs: { value: false } })
    const guest = new D.constructor(gpm)
    guest.apply(snapS.x)
    out.guestShield = guest._safeIds().has(bb[2]) && !guest._safeIds().has(bb[0])
    guest.dispose()
    // --- Round awards ---
    D.prot.clear()
    D._hit(bb[3], 999, me)
    D.prot.clear()
    D._hit(bb[4], 999, me)
    D.prot.clear()
    D._hit(me, 999, bb[4])
    D.prot.clear()
    D._hit(bb[4], 999, me)
    hold(pm)
    pm.left = 0.01
    pm.update(0.05)
    // (The Final Kill Cam plays first, then the board: skip it.)
    pm.ext.finalCam.end(false)
    pm.update(0.05)
    const aw = D._awardList()
    out.awardStreak = pm.phase === 'end' && aw[0]?.key === 'streak' && aw[0].id === me && aw[0].v === 3
    out.awardDamage = aw[1]?.key === 'damage'
    out.awardPayback = aw.some((a) => a.key === 'payback' && a.id === me && a.v === 1)
    out.awardMax3 = aw.length === 3
    const cards = [...document.querySelectorAll('#dm-board .dm-award')]
    out.awardCards = cards.length === 3 && cards[0].classList.contains('mine') && cards[0].textContent.includes('Hot Streak') && cards[0].textContent.includes('3 kills in a row')
    const snapA = JSON.parse(JSON.stringify(pm.snapshot()))
    const guest2 = new D.constructor(Object.create(pm, { runs: { value: false } }))
    guest2.apply(snapA.x)
    out.guestAwards = guest2._awardList().length === 3 && guest2._awardList()[0].key === 'streak'
    guest2.dispose()
    await leave(s)
    // --- Bonk Arena ---
    const knife = g.weapons.viewmodels.melee
    btn('bonk').click()
    out.bonkPicked = g.settings.dmVariant === 'bonk';
    ({ s, pm, D, me } = await play())
    const kb = [...pm.bots.keys()]
    hold(pm)
    out.bonkMode = D.mode === 'bonk' && s.weaponId === 'melee' && [...pm.bots.values()].every((b) => b.w === 'melee') && pm.hudText().includes('Bonk Arena')
    out.hammer = !!g.weapons.viewmodels.melee?.userData.hammer
    out.noStreaks = D.streaks.on === false
    s._switching = true
    s._pickWeapon('rifle')
    s._switching = false
    out.onlyHammer = s.weaponId === 'melee'
    // A bonk: no damage, a knock away from me.
    const b0 = pm.bots.get(kb[0])
    const at = s.bodyPos()
    // Knocked away from me, along a side with no wall close by (a spawn
    // point can be right next to one).
    const fy = Math.floor(at.y)
    const clear = ([dx, dz]) => [1, 2, 3, 4, 5, 6].every((d) => !s._solid(Math.floor(at.x + dx * d), fy, Math.floor(at.z + dz * d)) && !s._solid(Math.floor(at.x + dx * d), fy + 1, Math.floor(at.z + dz * d)))
    const [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(clear) || [1, 0]
    b0.x = at.x + dx * 1.5
    b0.z = at.z + dz * 1.5
    D.prot.clear()
    D._hit(kb[0], 60, me)
    out.noDamage = D.hp.get(kb[0]) === 100 && b0.knock && b0.knock.x * dx + b0.knock.z * dz > 5 && b0.vy > 0
    const p0 = b0.x * dx + b0.z * dz
    for (let i = 0; i < 6; i++) { hold(pm); pm.update(0.05) }
    out.flewAway = b0.x * dx + b0.z * dz > p0 + 1
    // Knocked into the void: my kill.
    const before = pm.score[me] || 0
    b0.y = 150
    hold(pm)
    pm.update(0.05)
    out.voidKill = (pm.score[me] || 0) === before + 1 && D.feed.at(-1)?.k === me && D.feed.at(-1)?.v === kb[0]
    // Falling with no bonk: nobody's kill.
    const b1 = pm.bots.get(kb[1])
    D.prot.clear()
    const scores = JSON.stringify(pm.score)
    b1.y = 150
    pm.update(0.05)
    out.ownFall = JSON.stringify(pm.score) === scores && D.feed.at(-1)?.k === kb[1]
    // A bot bonks me: I'm knocked too.
    const b2 = pm.bots.get(kb[2])
    b2.x = at.x - 1.5
    b2.z = at.z
    D.prot.clear()
    D._hit(me, 60, kb[2])
    out.iFly = D.hp.get(me) === 100 && s.bm.tryMode.knock?.x > 5 && s.bm.tryMode.vel.y > 0
    // A guest is flung by the host's sync (new knocks only).
    D.rules._seenKnock = 0
    s.bm.tryMode.knock = null
    D.rules.apply({ bo: `1,${me},-8,0` })
    out.guestKnock = s.bm.tryMode.knock?.x === -8
    s.bm.tryMode.knock = null
    D.rules.apply({ bo: `1,${me},-8,0` })
    out.noReplay = !s.bm.tryMode.knock
    // Bonk Master on the board instead of Heavy Hitter.
    out.bonkAward = D._awards().some((a) => a.key === 'bonk' && a.id === me) && !D._awards().some((a) => a.key === 'damage')
    await leave(s)
    out.knifeBack = g.weapons.viewmodels.melee === knife && !knife.userData.hammer
    btn('classic').click()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Batch 8 (2026-11-28): power-up pickups, the map vote, the Final Kill
// Cam and the lifetime Deathmatch numbers on Profile.
test('Deathmatch: power-ups, map vote, Final Kill Cam, Profile stats', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    g.settings.selectedGameMode = 'deathmatch'
    document.querySelector('#dm-mode-row [data-dm-mode="classic"]')?.click()
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    pm.update(0.05)
    const D = pm.ext
    const me = pm.myId
    const hold = () => { for (const b of pm.bots.values()) { b.shotIn = 999; b.x = b.tx = pm.home.x + 50; b.z = b.tz = pm.home.z + 50 } }
    const bb = [...pm.bots.keys()]
    hold()
    // --- Power-ups ---
    out.fourPickups = D.power.items.length === 4
    for (let i = 0; i < 3; i++) { hold(); pm.update(0.05) }
    out.placed = D.power.items.filter((it) => it.placed).length >= 3
    D.draw(0.016)
    out.meshes = D.power._meshes.size >= 3
    const take = (type) => {
      const it = D.power.items.find((x) => x.placed && !x.in)
      it.type = type
      const tm = s.bm.tryMode
      tm.pos.set(it.x, it.y, it.z)
      hold()
      pm.update(0.05)
      return it.in > 0
    }
    out.tookDamage = take('damage') && D.power.buff.get(me)?.dd > 0
    D.prot.clear()
    D._hit(bb[0], 20, me)
    out.doubleDamage = D.hp.get(bb[0]) === 60
    out.tookShield = take('shield') && D.power.buff.get(me)?.sh === 50
    D.prot.clear()
    D._hit(me, 30, bb[1])
    out.shieldSoaks = D.hp.get(me) === 100 && D.power.buff.get(me).sh === 20
    D._hit(me, 30, bb[1])
    out.shieldRunsOut = D.hp.get(me) === 90
    out.tookHealth = take('health') && D.hp.get(me) === 100
    out.tookSpeed = take('speed') && D.speed() > 1.3
    pm.update(0.05)
    out.topBar = /Speed \d+s/.test(document.querySelector('#dm-top .dm-top-pu')?.textContent || '')
    // A guest reads them from the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const guest = new D.constructor(Object.create(pm, { runs: { value: false } }))
    guest.apply(snap.x)
    out.guestBuffs = guest.power.buff.get(me)?.sp > 0 && guest.power.items.length === D.power.items.filter((it) => it.placed && !it.in).length
    guest.dispose()
    // --- Profile numbers ---
    const c0 = { ...g.careerStats }
    D.prot.clear()
    D._hit(bb[2], 999, me)
    hold()
    pm.update(0.05)
    out.careerKill = g.careerStats.dmKills === (c0.dmKills || 0) + 1
    // --- Round end: Final Kill Cam, then the board + map vote ---
    const mapBefore = D.mapId
    pm.left = 0.01
    hold()
    pm.update(0.05)
    out.ended = pm.phase === 'end'
    out.careerMatch = g.careerStats.dmMatches === (c0.dmMatches || 0) + 1
    out.saved = JSON.parse(localStorage.getItem('gayz-career-stats')).dmMatches === g.careerStats.dmMatches
    out.finalCam = D.finalCam.on && document.getElementById('dm-finalcam').classList.contains('on') && document.querySelector('#dm-finalcam .dm-fc-k').textContent === 'You'
    out.boardWaits = !document.getElementById('dm-board').classList.contains('on')
    pm.update(0.05)
    out.voteOptions = D.mapVote.opts.length === 3 && D.mapVote.opts[0] === mapBefore && new Set(D.mapVote.opts).size === 3
    out.endLonger = pm.left > 10
    D.finalCam.cam.start -= 5000
    pm.update(0.05)
    out.camDone = !D.finalCam.on
    const btns = document.querySelectorAll('#dm-board #party-vote.dm-map-vote button')
    out.voteShows = btns.length === 3 && btns[0].textContent.includes('again')
    btns[2].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    out.myVote = D.mapVote.mine === 2 && D.mapVote.counts[2] >= 1
    // Everyone else votes for the third map too.
    for (const id of bb) D.mapVote.picks.set(id, 2)
    D.mapVote._count()
    const want = D.mapVote.opts[2]
    const vs = JSON.parse(JSON.stringify(pm.snapshot()))
    const guest2 = new D.constructor(Object.create(pm, { runs: { value: false } }))
    guest2.apply(vs.x)
    out.guestVote = guest2.mapVote.opts.join() === D.mapVote.opts.join() && guest2.mapVote.counts[2] === D.mapVote.counts[2]
    guest2.dispose()
    D.mapVote.remote({ id: `dv:${999}`, by: 'abcd1234' })
    out.badVoteIgnored = D.mapVote.counts[2] === bb.length + 1
    for (let i = 0; i < 300 && pm.phase === 'end'; i++) pm.update(0.05)
    for (let i = 0; i < 5; i++) pm.update(0.05)
    out.newMap = pm.phase === 'play' && D.mapId === want && D._builtFor.includes(want)
    out.voteGone = !document.getElementById('party-vote')
    s.stop?.()
    g._exitBuildMode?.()
    await new Promise((res) => setTimeout(res, 200))
    // Profile shows the numbers.
    g._renderPublicProfileSection()
    const pv = document.getElementById('profile-public-dmwins-value')?.textContent || ''
    out.profileRow = /of \d+ matches/.test(pv) && /K\/D/.test(document.getElementById('profile-public-dmkills-value')?.textContent || '')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Batch 9 (2026-11-28): Infected, VIP, Snowball Fight and Sudden Death.
test('Deathmatch modes: Infected, VIP, Snowball Fight, Sudden Death', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const btn = (v) => document.querySelector(`#dm-mode-row [data-dm-mode="${v}"]`)
    const play = async () => {
      localStorage.removeItem('gayz-play-saved-run')
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      const pm = s.party
      for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
      pm.update(0.05)
      return { s, pm, D: pm.ext, me: pm.myId }
    }
    const leave = async (s) => {
      s.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    const hold = (pm) => { for (const b of pm.bots.values()) b.shotIn = 999 }
    // --- Sudden Death (Classic) ---
    g.settings.selectedGameMode = 'deathmatch'
    btn('classic').click()
    let { s, pm, D } = await play()
    let me
    let bb = [...pm.bots.keys()]
    hold(pm)
    pm.left = 0.01
    pm.update(0.05)
    out.sdStarts = pm.phase === 'play' && D.overtime === true && pm.left > 25
    out.sdSynced = JSON.parse(JSON.stringify(pm.snapshot())).x.ot === 1
    pm.update(0.05)
    out.sdTopBar = document.querySelector('#dm-top span')?.textContent === 'Sudden Death'
    D.prot.clear()
    D._hit(bb[0], 999, bb[1])
    out.sdKillWins = pm.phase === 'end' && pm.winner === bb[1]
    await leave(s)
    // --- Infected ---
    btn('infected').click()
    out.infPicked = g.settings.dmVariant === 'infected';
    ({ s, pm, D, me } = await play())
    bb = [...pm.bots.keys()]
    hold(pm)
    const R = D.rules
    out.oneZombie = D.mode === 'infected' && R.z.size === 1 && pm.hudText().includes('Infected')
    // Make me a human and bb[0] the only zombie.
    R.z = new Set([bb[0]])
    pm.bots.get(bb[0]).w = 'melee'
    out.humansNoFight = !D._foe(me, bb[1]) && D._foe(me, bb[0]) && D._foe(bb[0], bb[1])
    D.prot.clear()
    D._hit(bb[1], 50, me)
    out.noHumanDamage = D.hp.get(bb[1]) === 100
    D._hit(bb[0], 50, me)
    out.zombieTough = D.hp.get(bb[0]) === 60
    D._hit(bb[1], 999, bb[0])
    out.turned = R.z.has(bb[1]) && pm.bots.get(bb[1]).w === 'melee' && R.inf[bb[0]] === 1
    pm.update(0.05)
    D.draw(0.016)
    out.green = R._tinted.has(bb[0]) && R.markColor(bb[0]) === 0x5fd35a
    // Me turned: knife only, faster.
    D.prot.clear()
    R._turn(me)
    pm.update(0.05)
    out.meZombie = s.weaponId === 'melee' && D.lockedWeapon() && D.speed() > 1.02
    // Everyone a zombie: the zombies win.
    for (const p of pm._people()) R.z.add(p.id)
    pm.update(0.05)
    out.zombiesWin = pm.phase === 'end' && pm.winner === bb[0]
    const snapI = JSON.parse(JSON.stringify(pm.snapshot()))
    const gI = new D.constructor(Object.create(pm, { runs: { value: false } }))
    gI.apply(snapI.x)
    out.guestInfected = gI.mode === 'infected' && gI.rules.z.size === pm._people().length
    gI.dispose()
    await leave(s)
    // --- VIP (Team Deathmatch) ---
    btn('vip').click()
    out.vipPicksTeam = g.settings.dmVariant === 'vip' && g.settings.selectedGameMode === 'teamDeathmatch';
    ({ s, pm, D } = await play())
    hold(pm)
    const V = D.rules
    out.twoVips = D.mode === 'vip' && !!V.vip.r && !!V.vip.b && D._teamOf(V.vip.r) === 'r' && D._teamOf(V.vip.b) === 'b' && D.markColor(V.vip.r) === 0xffd23f
    const redVip = V.vip.r
    const blueOne = pm._people().find((p) => D._teamOf(p.id) === 'b' && p.id !== V.vip.b).id
    D.prot.clear()
    D._hit(redVip, 50, blueOne)
    out.vipTough = D.hp.get(redVip) === 75
    const before = pm.score.b || 0
    D._hit(redVip, 999, blueOne)
    out.vipPoints = pm.score.b === before + 5 && !!V.vip.r && D._teamOf(V.vip.r) === 'r'
    out.vipOnMap = V.mapDots().length >= 1
    await leave(s)
    // --- Snowball Fight ---
    const knife = g.weapons.viewmodels.melee
    g.settings.selectedGameMode = 'deathmatch'
    btn('snowball').click();
    ({ s, pm, D, me } = await play())
    bb = [...pm.bots.keys()]
    hold(pm)
    out.sbMode = D.mode === 'snowball' && s.weaponId === 'melee' && !!g.weapons.viewmodels.melee?.userData.snowball && D.alwaysThrow() && [...pm.bots.values()].every((b) => b.w === 'melee')
    D.prot.clear()
    D._hit(bb[0], 5, me)
    out.sbDamage = D.hp.get(bb[0]) === 66 && !!pm.bots.get(bb[0]).knock
    out.botReach = D.rules.botGun().range > 10
    pm.bots.get(bb[1]).aim = bb[2]
    D.rules.onBotFired(pm.bots.get(bb[1]))
    D.draw(0.016)
    out.ballFlies = D.rules.flying.length === 1
    await leave(s)
    out.knifeBack = g.weapons.viewmodels.melee === knife
    btn('classic').click()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Zombie Battle Royale (2026-12-02, DeathmatchRoyale.js): knife start, loot
// crates, a closing zombie fog, die once = a zombie, last human wins.
test('Deathmatch mode: Zombie Battle Royale', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    g.settings.selectedGameMode = 'deathmatch'
    document.querySelector('#dm-mode-row [data-dm-mode="royale"]').click()
    out.picked = g.settings.dmVariant === 'royale'
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    pm.update(0.05)
    const D = pm.ext
    const R = D.rules
    const me = pm.myId
    for (const b of pm.bots.values()) b.shotIn = 999
    for (let i = 0; i < 100 && !R.crates.length; i++) {
      pm.update(0.05)
      await new Promise((res) => setTimeout(res, 20))
    }
    const bb = [...pm.bots.keys()]
    // Everyone starts with the knife - unless they spawned right on a
    // crate and grabbed its gun on the first step (that happens now and
    // then and broke this check on CI): then they hold that crate's gun.
    const knifeOrCrate = (id, w) => w === 'melee' || (R.crates.some((c) => c.took) && w === (id === me ? R.myGun || 'melee' : R.gun[id]))
    out.start = D.mode === 'royale' && R.z.size === 0 && knifeOrCrate(me, s.weaponId) && D.lockedWeapon() && [...pm.bots.values()].every((b) => knifeOrCrate(b.id, b.w)) && pm.hudText().includes('Zombie Battle Royale')
    out.crates = R.crates.length >= 8
    // A bot walks into a crate: its gun. (Crates nobody took yet.)
    const free = () => R.crates.filter((x) => !x.took)
    const c = free()[0]
    const b0 = pm.bots.get(bb[0])
    b0.x = c.x
    b0.z = c.z
    b0.y = c.y
    R.run(pm._people(), 0.01)
    out.botLoot = c.took && b0.w !== 'melee' && R.gun[bb[0]] === b0.w
    // My crate: the gun is in my hand.
    R._take(free()[0], me)
    pm.update(0.05)
    out.myLoot = s.weaponId === R.myGun && R.myGun !== '' && R.myGun !== 'melee'
    // Shot dead: a zombie (knife), zombies don't fight zombies.
    D.prot.clear()
    D._hit(bb[1], 999, bb[0])
    out.turned = R.z.has(bb[1]) && pm.bots.get(bb[1]).w === 'melee' && D._foe(bb[1], me) && D._foe(me, bb[0])
    D._hit(bb[2], 999, bb[1])
    out.bitten = R.z.has(bb[2]) && !D._foe(bb[1], bb[2]) && R.inf[bb[1]] === 1
    // The fog: late in the round, a human out at the edge loses health,
    // then turns.
    R.t = 1000
    const f = R.fog()
    out.fogSmall = f.r <= 7.01
    const b3 = pm.bots.get(bb[3])
    b3.x = f.x + 30
    b3.z = f.z
    D.prot.clear()
    // (Everyone else stands in the middle.)
    const place = () => pm._people().map((p) => ({ ...p, x: p.id === bb[3] ? f.x + 30 : f.x, z: f.z }))
    const hp0 = D.hp.get(bb[3])
    R.run(place(), 0.6)
    out.fogHurts = D.hp.get(bb[3]) < hp0
    for (let i = 0; i < 30 && !R.z.has(bb[3]); i++) R.run(place(), 0.6)
    out.fogTurns = R.z.has(bb[3]) && D.feed.some((x) => x.v === bb[3] && x.w === 'fog')
    D.draw(0.016)
    out.fogMesh = !!R._fogMesh?.visible && R.mapDots().length === 24
    // Guest copy.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const gR = new D.constructor(Object.create(pm, { runs: { value: false } }))
    gR.apply(snap.x)
    out.guest = gR.mode === 'royale' && gR.rules.crates.length === R.crates.filter((x) => !x.took).length && gR.rules.z.size === R.z.size && Math.abs(gR.rules.t - R.t) < 0.1
    gR.dispose()
    // Everyone else a zombie: I'm the last human and win.
    for (const p of pm._people()) if (p.id !== me) R._turn(p.id)
    pm.update(0.05)
    out.lastWins = pm.phase === 'end' && pm.winner === me
    s.stop?.()
    g._exitBuildMode?.()
    await new Promise((res) => setTimeout(res, 200))
    out.fogGone = !R._fogMesh
    document.querySelector('#dm-mode-row [data-dm-mode="classic"]').click()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Batch 11 (2026-11-29): crouch slide, the Double Jump and Invisibility
// power-ups, assists, and the Team Deathmatch ping.
test('Deathmatch: crouch slide, Double Jump, Invisibility, assists', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'deathmatch'
    g.settings.dmVariant = 'classic'
    g.settings.crouchMode = 'hold'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const D = pm.ext
    pm.update(0.05)
    pm.update(0.05)
    const me = pm.myId
    const bm = s.bm
    const tm = bm.tryMode
    const bb = [...pm.bots.keys()]
    const hold = () => { for (const b of pm.bots.values()) { b.shotIn = 999; b.x = b.tx = pm.home.x + 50; b.z = b.tz = pm.home.z + 50 } }
    // --- Crouch slide: a long floor high up, sprinting along +x. ---
    const cx = Math.floor(tm.pos.x) - 2
    const cz = Math.floor(tm.pos.z)
    const H = Math.floor(tm.pos.y) + 20
    for (let x = cx - 1; x <= cx + 40; x++) for (let z = cz - 1; z <= cz + 1; z++) s._putBlock(x, H - 1, z, 'planks')
    bm._yaw = -Math.PI / 2
    tm.pos.set(cx + 0.5, H, cz + 0.5)
    tm.vel.set(0, 0, 0)
    bm._keys.add('KeyW')
    bm._keys.add('ShiftLeft')
    const keep = () => {
      D.hp.set(me, 100)
      D.prot.set(me, 5)
      D.moves.update(1 / 30)
    }
    for (let i = 0; i < 20; i++) { keep(); bm.update(1 / 30) }
    out.sprinting = tm.onGround && Math.hypot(tm.vel.x, tm.vel.z) > 6
    bm._keys.add('KeyC')
    keep()
    bm.update(1 / 30)
    out.slides = !!D.moves.sl && Math.hypot(tm.vel.x, tm.vel.z) > 10
    const x0 = tm.pos.x
    for (let i = 0; i < 10; i++) { keep(); bm.update(1 / 30) }
    // A third of a second: further than sprinting would go (7 x 0.33 = 2.3).
    out.fast = tm.pos.x - x0 > 3
    for (let i = 0; i < 20; i++) { keep(); bm.update(1 / 30) }
    out.slideEnds = !D.moves.sl && Math.hypot(tm.vel.x, tm.vel.z) < 4
    // Holding Crouch longer doesn't slide again.
    for (let i = 0; i < 20; i++) { keep(); bm.update(1 / 30) }
    out.oneSlide = !D.moves.sl
    bm._keys.delete('KeyC')
    bm._keys.delete('KeyW')
    bm._keys.delete('ShiftLeft')
    // --- Double Jump ---
    const jumpInAir = () => {
      tm.pos.set(cx + 20.5, H + 6, cz + 0.5)
      tm.vel.set(0, -1, 0)
      tm.onGround = false
      tm._coyote = 0
      bm._keys.delete('Space')
      keep()
      bm.update(1 / 30)
      bm._keys.add('Space')
      keep()
      bm.update(1 / 30)
      bm._keys.delete('Space')
      return tm.vel.y
    }
    D.moves.djUsed = false
    out.noAirJump = jumpInAir() < 0
    D.power.buff.set(me, { sp: 0, dd: 0, sh: 0, dj: 10, iv: 0 })
    D.moves.djUsed = false
    out.airJump = jumpInAir() > 5 && D.moves.djUsed
    out.onlyOnce = jumpInAir() < 0
    out.topJump = /Double Jump \d+s/.test(D.power.topText(me))
    D.power.buff.delete(me)
    // --- Invisibility ---
    hold()
    const bot = pm.bots.get(bb[0])
    D.power.buff.set(bb[0], { sp: 0, dd: 0, sh: 0, dj: 0, iv: 10 })
    bot.fireT = 0
    D.draw(0.016)
    out.botHidden = bot.group.visible === false && D.power._ghosts.has(bb[0])
    bot.fireT = 0.3
    D.power._shotAt.clear()
    D.draw(0.016)
    out.firingShows = bot.group.visible === true && !D.power._ghosts.has(bb[0])
    bot.fireT = 0
    D.power._shotAt.clear()
    D.power.buff.delete(bb[0])
    D.draw(0.016)
    out.backAfter = bot.group.visible === true && D.power._ghosts.size === 0
    D.power.buff.set(me, { sp: 0, dd: 0, sh: 0, dj: 0, iv: 10 })
    bm._fireHeld = false
    D.power._shotAt.clear()
    out.botsMissMe = D.power.hiddenFrom(bot, { id: me, x: bot.x + 20, z: bot.z }) && !D.power.hiddenFrom(bot, { id: me, x: bot.x + 3, z: bot.z })
    bm._fireHeld = true
    out.firingSeen = !D.power.hiddenFrom(bot, { id: me, x: bot.x + 20, z: bot.z })
    bm._fireHeld = false
    out.topInvis = /Invisibility \d+s/.test(D.power.topText(me))
    D.power.buff.delete(me)
    // Pickups of the new kinds.
    out.newKinds = ['jump', 'invis'].every((k) => D.power._make(k).children.length >= 3)
    // --- Assists ---
    D.prot.clear()
    D._hit(bb[1], 30, bb[2])
    D._hit(bb[1], 100, me)
    out.assistGiven = D.feed.at(-1).a.join() === bb[2] && D.assists[bb[2]] === 1
    D.prot.clear()
    D._hit(bb[3], 10, me)
    D._hit(bb[3], 100, bb[4])
    out.smallHitNoAssist = D.feed.at(-1).a.length === 0 && !D.assists[me]
    D.prot.clear()
    D._hit(bb[5], 40, me)
    D._hit(bb[5], 100, bb[4])
    hold()
    pm.update(0.05)
    out.myAssist = D.assists[me] === 1 && [...document.querySelectorAll('#dm-feed .dm-feed-assist')].some((e) => e.textContent.includes('You') || e.textContent.includes(pm._name(me)))
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const guest = new D.constructor(Object.create(pm, { runs: { value: false } }))
    guest.apply(snap.x)
    out.guestAssists = guest.assists[me] === 1 && guest.feed.some((f) => f.a.includes(me))
    guest.dispose()
    // The end board has an Assists column.
    pm.left = 0.01
    hold()
    pm.update(0.05)
    pm.update(0.05)
    if (D.finalCam.cam) D.finalCam.cam.start -= 5000
    pm.update(0.05)
    out.boardColumn = document.querySelector('#dm-board .dm-board-head')?.textContent.includes('Assists')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

test('Team Deathmatch: ping marker', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'teamDeathmatch'
    g.settings.dmVariant = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    pm.update(0.05)
    const D = pm.ext
    const me = pm.myId
    const bm = s.bm
    const hold = () => { for (const b of pm.bots.values()) { b.shotIn = 999; b.x = b.tx = pm.home.x + 50; b.z = b.tz = pm.home.z + 50 } }
    hold()
    bm.update(1 / 30)
    // Look down at the floor and press H.
    bm._pitch = -1.2
    bm.update(1 / 30)
    bm._keys.add('KeyH')
    D.ping.update(0.016)
    bm._keys.delete('KeyH')
    const p = D.ping.pings[0]
    // (The floor under my feet - some spawns stand higher than 187.)
    out.pinged = D.ping.pings.length === 1 && p.id === me && p.k === 'look' && Math.abs(p.y - s.bodyPos().y) < 2
    out.marker = document.querySelectorAll('#dm-pings .dm-ping').length === 1
    // The everyday ping wheel (Pings.js) shares H: it stays out of Deathmatch.
    s.pings?.keyDown(); s.pings?.keyUp()
    out.wheelOff = !!s.pings?.off && !s.pings?.mine && !s.pings?.open
    out.onMap = D.mapDots().some((d) => d.x === p.x && d.z === p.z)
    // Too soon for another.
    D.ping.fire()
    out.cooldown = D.ping.pings.length === 1 && D.ping.pings[0].n === p.n
    // A teammate's ping shows; an enemy's doesn't.
    pm.teams.set('Mate1234', pm.myTeam)
    pm.teams.set('Foe12345', pm.myTeam === 'r' ? 'b' : 'r')
    D.ping.remote({ id: `dp:${pm.home.x},${187},${pm.home.z + 5},0`, by: 'Mate1234' })
    D.ping.remote({ id: `dp:${pm.home.x},${187},${pm.home.z - 5},0`, by: 'Foe12345' })
    D.ping.remote({ id: 'dp:1,2,nope,0', by: 'Mate1234' })
    out.teamOnly = D.ping.pings.length === 3 && D.ping.visible().length === 2
    // Looking right at an enemy: an "Enemy" ping on them.
    D.ping._cd = 0
    bm._pitch = 0
    bm.update(1 / 30)
    const cam = bm.camera
    const B = s.B
    const o = cam.getWorldPosition(cam.position.clone()).divideScalar(B)
    const dir = cam.getWorldDirection(cam.position.clone())
    const foe = [...pm.bots.values()].find((b) => D._foe(me, b.id))
    foe.x = foe.tx = o.x + dir.x * 4
    foe.y = foe.ty = o.y + dir.y * 4 - 1
    foe.z = foe.tz = o.z + dir.z * 4
    // (No blocks for this one: at a random spawn a wall was sometimes
    // nearer than the enemy, so the ping landed on the wall - flaky.)
    const solid = s._solid
    s._solid = () => false
    D.ping.fire()
    s._solid = solid
    const mine = D.ping.pings.find((q) => q.id === me)
    out.enemyPing = mine?.k === 'foe'
    // The sync carries them; a guest only sees its own team's.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const guest = new D.constructor(Object.create(pm, { runs: { value: false } }))
    guest.apply(snap.x)
    out.guestPings = guest.ping.pings.length === 3
    guest.dispose()
    // Gone after 5 s.
    for (let i = 0; i < 6; i++) D.ping.update(1)
    out.expire = D.ping.pings.length === 0 && document.querySelectorAll('#dm-pings .dm-ping').length === 0
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Batch 12 (2026-11-29, DeathmatchRound.js / DeathmatchBotChat.js): round
// length + kill target + power-ups on/off pickers, the announcer, bot chat
// lines in the feed, bots faster with Speed.
test('Deathmatch: round settings, announcer, bot chat, bots use Speed', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    g.settings.masterVolume = 0
    const out = {}
    const rb = (v) => document.querySelector(`#dm-round-row [data-dm-round="${v}"]`)
    const tb = (v) => document.querySelector(`#dm-target-row [data-dm-target="${v}"]`)
    const pb = (v) => document.querySelector(`#dm-power-row [data-dm-power="${v}"]`)
    out.defaults = g.settings.dmRoundMin === 5 && rb('5').classList.contains('active') && g.settings.dmKillTarget === 0 && tb('0').classList.contains('active') && pb('on').classList.contains('active')
    out.labels = ['3 min', '5 min', '10 min', 'Custom'].join() === [...document.querySelectorAll('#dm-round-row button')].map((b) => b.textContent).join() && tb('0').textContent === 'Off'
    rb('custom').click()
    const rbox = document.getElementById('dm-round-input')
    rbox.value = '99'
    rbox.dispatchEvent(new Event('change'))
    out.roundClamp = !rbox.hidden && g.settings.dmRoundMin === 30 && g.settings.selectedGameMode === 'deathmatch'
    rb('3').click()
    out.round3 = g.settings.dmRoundMin === 3 && rbox.hidden
    tb('custom').click()
    const tbox = document.getElementById('dm-target-input')
    tbox.value = '1'
    tbox.dispatchEvent(new Event('change'))
    out.targetClamp = g.settings.dmKillTarget === 5
    tb('25').click()
    pb('off').click()
    out.picked = g.settings.dmKillTarget === 25 && g.settings.dmPowerUps === false && pb('off').classList.contains('active')
    document.querySelector('#dm-mode-row [data-dm-mode="classic"]')?.click()
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    pm.update(0.05)
    const D = pm.ext
    const me = pm.myId
    const bb = [...pm.bots.keys()]
    for (const b of pm.bots.values()) b.shotIn = 999
    // Round length + no power-ups.
    out.threeMin = pm.left > 170 && pm.left <= 180
    out.noPower = !D.power.on && D.power.items.length === 0
    const snap = pm.snapshot().x
    out.synced = snap.rm === 3 && snap.kt === 25 && snap.po === 0
    D._renderTop()
    out.topTarget = D._topEl.textContent.includes('First to 25')
    // Announcer: record every callout.
    const said = []
    const show = D.announce._show.bind(D.announce)
    D.announce._show = (txt) => { said.push(txt); show(txt) }
    const tick = () => { D.announce._next = 0; D.events({ phase: 'play', round: pm.round }) }
    D.prot.clear()
    D._kill(bb[0], me)
    tick()
    out.firstBlood = said.includes('First Blood!') && D.announce._el.textContent === 'First Blood!' && D.announce._el.classList.contains('on')
    D._kill(me, bb[1])
    tick()
    D._endCam?.(true)
    D._kill(bb[1], me)
    tick()
    tick()
    out.revenge = said.includes('Revenge!')
    pm.score[bb[2]] = 5
    D.announce._leadAt = -99
    D.announce._playAt = performance.now() / 1000 - 60 // (none in a round's first seconds)
    tick()
    tick()
    out.leader = said.some((x) => x.startsWith('You lost the lead to'))
    pm.left = 9
    tick()
    tick()
    out.last10 = said.includes('10 seconds left!')
    // Bot chat: a bot's kill (always a line with random = 0), then its
    // revenge.
    D.botChat.lines = []
    D.botChat._lastKiller = {}
    const rnd = Math.random
    Math.random = () => 0
    D._clock += 10
    D._kill(bb[3], bb[4])
    Math.random = rnd
    out.botLine = D.botChat.lines.length === 1 && D.botChat.lines[0].id === bb[4]
    D._clock += 10
    D._kill(bb[4], bb[3])
    out.botRevenge = D.botChat.lines.length === 2 && /^dmBotRevenge/.test(['dmBotWin1', 'dmBotWin2', 'dmBotWin3', 'dmBotWin4', 'dmBotWin5', 'dmBotWin6', 'dmBotWin7', 'dmBotWin8', 'dmBotLose1', 'dmBotLose2', 'dmBotLose3', 'dmBotLose4', 'dmBotLose5', 'dmBotLose6', 'dmBotLose7', 'dmBotLose8', 'dmBotRevenge1', 'dmBotRevenge2', 'dmBotRevenge3'][D.botChat.lines[1].k])
    D._feedKey = ''
    D._renderFeed()
    const rows = [...document.querySelectorAll('#dm-feed .dm-feed-chat')]
    out.chatInFeed = rows.length === 2 && rows[0].textContent.startsWith(`${pm._name(bb[4])}: `)
    const back = pm.snapshot().x
    out.chatSynced = back.bn === D.botChat.n && back.bn >= 2 && back.bc.split(';').length === 2
    // Bots use Speed.
    const b0 = pm.bots.get(bb[0])
    out.botNormal = D.botSpeed(b0) === 1
    D.power.buff.set(bb[0], { sp: 5, dd: 0, sh: 0, dj: 0, iv: 0 })
    out.botSpeedOffWhenOff = D.botSpeed(b0) === 1
    D.powerOn = true
    out.botFaster = D.botSpeed(b0) > 1.3
    // Kill target: 25 kills ends the round, the one who got there wins.
    pm.score[me] = 25
    pm.update(0.05)
    out.targetEnds = pm.phase === 'end' && pm.winner === me
    s.stop?.()
    g._exitBuildMode?.()
    Object.assign(g.settings, { dmRoundMin: 5, dmKillTarget: 0, dmPowerUps: true })
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Batch 12 fix: a bot in the Docks' sea used to stay stuck against the
// quay wall; now it swims up and climbs out.
test('Deathmatch: bots swim out of the Docks water', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    g.settings.masterVolume = 0
    const out = {}
    document.getElementById('dm-map-docks').click()
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    pm.update(0.05)
    const D = pm.ext
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    const b = [...pm.bots.values()][0]
    const goal = pm._botGoal.bind(pm)
    pm._botGoal = (bot, people) => (bot === b ? { x: hx + 16.5, z: hz + 20.5 } : goal(bot, people))
    const tryOut = (swim) => {
      const own = D.botSwim
      if (!swim) D.botSwim = () => false
      b.x = hx + 24.5
      b.z = hz + 20.5
      b.y = 184
      b.vy = 0
      out[swim ? 'inWater' : 'inWaterBefore'] = D.botSwim(b) || !swim
      for (let i = 0; i < 160; i++) pm._moveBot(b, 0.05)
      D.botSwim = own
      out['pos' + swim] = [b.x - hx, b.y, b.z - hz].map((v) => Math.round(v * 100) / 100).join()
      return b.x < hx + 22 && b.y >= 186.9
    }
    out.stuckWithout = !tryOut(false)
    out.outWith = tryOut(true)
    s.stop?.()
    g._exitBuildMode?.()
    g.settings.dmMap = 'smallTown'
    return out
  })
  console.log('swim', r.posfalse, r.postrue)
  delete r.posfalse
  delete r.postrue
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Nine-ideas batch 1 (2026-11-29): Time + Weather rows, Lights Out
// (DeathmatchNight.js).
test('Deathmatch: time and weather rows, Lights Out', async ({ page }) => {
  // The copied weather list still matches BuildSky's.
  const fs = await import('node:fs')
  const list = (file, name) => JSON.parse(fs.readFileSync(file, 'utf8').match(new RegExp(`${name} = (\\[[^\\]]*\\])`))[1].replace(/'/g, '"'))
  const sky = list('src/game/BuildSky.js', 'SKY_WEATHERS').filter((w) => w !== 'random')
  expect(list('src/game/DeathmatchNight.js', 'DM_WEATHER_ALL')).toEqual(sky)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    g.settings.masterVolume = 0
    const out = {}
    const tb = (v) => document.querySelector(`#dm-time-row [data-dm-time="${v}"]`)
    const wb = (v) => document.querySelector(`#dm-weather-row [data-dm-weather="${v}"]`)
    out.defaults = g.settings.dmTime === 'normal' && tb('normal').classList.contains('active') && g.settings.dmWeather === 'normal' && wb('normal').classList.contains('active')
    out.labels = ['Normal', 'Day', 'Sunset', 'Night', 'Lights Out', 'Custom'].join() === [...document.querySelectorAll('#dm-time-row button')].map((b) => b.textContent).join()
    tb('custom').click()
    const box = document.getElementById('dm-time-input')
    box.value = '40'
    box.dispatchEvent(new Event('change'))
    out.hourClamp = !box.hidden && g.settings.dmTime === 23 && g.settings.selectedGameMode === 'deathmatch'
    wb('custom').click()
    const sel = document.getElementById('dm-weather-select')
    out.selectList = !sel.hidden && sel.options.length === 24 && g.settings.dmWeather === 'blizzard'
    sel.value = 'hail'
    sel.dispatchEvent(new Event('change'))
    out.selectPick = g.settings.dmWeather === 'hail'
    tb('lightsOut').click()
    wb('fog').click()
    out.picked = g.settings.dmTime === 'lightsOut' && g.settings.dmWeather === 'fog' && box.hidden && sel.hidden
    document.querySelector('#dm-mode-row [data-dm-mode="classic"]')?.click()
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    pm.update(0.05)
    const D = pm.ext
    const N = D.night
    N.update(0.05)
    const sk = g.buildMode.sky
    out.skyHeld = !!sk._arena && sk.time === 'night' && sk._now === 'fog'
    out.dark = document.getElementById('dm-dark').classList.contains('on')
    for (let i = 0; i < 40; i++) N.update(0.05)
    g.buildMode._applyViewDistance()
    out.darkWorld = sk.arenaDark > 0.9 && g.buildMode.scene.fog.far <= 31 * 0.35 && N._beams.values().next().value?.material.fog === false
    out.beams = N._beams.size > 0 && N._beams.size <= pm.bots.size
    out.range = Math.abs(N.rangeMult() - 0.55 * 0.65) < 1e-6
    out.synced = pm.snapshot().x.tw === 'lightsOut|fog'
    // Photo Mode's sky closing puts the Deathmatch sky back.
    sk.photoSky('day', 'clear')
    sk.photoSkyEnd()
    out.backAfterPhoto = sk.time === 'night' && sk._now === 'fog'
    // A guest takes the host's picks (an hour + any weather).
    N.apply('7|blizzard')
    N.update(0.05)
    out.guest = N.time === 7 && sk._now === 'blizzard' && !document.getElementById('dm-dark').classList.contains('on')
    N.apply('bad|nope')
    out.guestBad = N.time === 'normal' && N.weather === 'normal'
    s.stop?.()
    g._exitBuildMode?.()
    out.released = !sk._arena && !document.getElementById('dm-dark') && sk.arenaDark === 0
    Object.assign(g.settings, { dmTime: 'normal', dmWeather: 'normal' })
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Nine-ideas batch 2 (2026-11-29): Loadouts - a gun + one perk, saved,
// Classic only (DeathmatchLoadout.js).
test('Deathmatch: loadout perks', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    g.settings.masterVolume = 0
    g.settings.dmPerk = 'none'
    const out = {}
    document.getElementById('game-mode-deathmatch')?.click()
    document.querySelector('#dm-mode-row [data-dm-mode="classic"]')?.click()
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    pm.update(0.05)
    const D = pm.ext
    const L = D.loadout
    const me = pm.myId
    const card = (p) => document.querySelector(`#play-weapon-pick [data-dm-perk="${p}"]`)
    // The start picker: perk cards over the guns; a pick is on at once.
    s._openWeaponPicker(false)
    out.row = document.querySelectorAll('#play-weapon-pick [data-dm-perk]').length === 5 && card('none').classList.contains('active') && !!document.querySelector('#play-weapon-pick [data-play-weapon]')
    card('health').click()
    out.tough = g.settings.dmPerk === 'health' && L.active === 'health' && D.hp.get(me) === 125 && D.myHp() === 125 && D.myMaxHp() === 125 && card('health').classList.contains('active')
    out.pickerOpen = document.getElementById('play-weapon-pick').style.display === 'flex'
    s._renderHud()
    out.hud = document.getElementById('build-play-health-text').textContent === '125' && document.getElementById('build-play-health-fill').style.width === '100%'
    s._closeWeaponPicker()
    // Mid-round (Switch Weapon): the new pick waits for the next respawn.
    const plainReload = s._reloadTime() / L.reloadMult()
    s._openWeaponPicker(true)
    card('reload').click()
    s._closeWeaponPicker()
    out.later = L.mine === 'reload' && L.active === 'health' && g.settings.dmPerk === 'reload'
    L.spawned()
    out.reload = L.active === 'reload' && D.hp.get(me) === 100 && Math.abs(s._reloadTime() - plainReload * 0.7) < 1e-9
    const plainSpeed = D.speed()
    L.pick('run', false)
    out.run = Math.abs(D.speed() - plainSpeed * 1.12) < 1e-9
    L.pick('jump', false)
    D.draw(0.016)
    out.jump = g.buildMode.tryMode.jumpMult === 1.2
    // A guest tells the host its perk; the host sends everyone's.
    D.hp.set('guestAAAA', 100)
    D.remoteHit({ id: 'dlo:health', by: 'guestAAAA' })
    out.remote = D.hp.get('guestAAAA') === 125 && L.of.get('guestAAAA') === 'health'
    D.remoteHit({ id: 'dlo:cheat', by: 'guestAAAA' })
    out.remoteBad = L.of.get('guestAAAA') === 'health'
    const lo = pm.snapshot().x.lo
    out.snap = lo.includes('guestAAAA:health') && lo.includes(':jump')
    L.apply('abcd1:run,bad id:jump,efgh2:nope', (id) => /^[A-Za-z0-9]{4,40}$/.test(id))
    out.guestApply = L.of.size === 1 && L.of.get('abcd1') === 'run'
    // Other modes keep their own rules: no perks.
    D._useMode('gunGame')
    out.notClassic = !L.on && L.pickerHtml() === '' && D.myMaxHp() === 100 && L.jumpMult() === 1
    D._useMode('classic')
    s.stop?.()
    g._exitBuildMode?.()
    out.released = (g.buildMode.tryMode?.jumpMult ?? 1) === 1
    g.settings.dmPerk = 'none'
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Nine-ideas batch 3 (2026-11-29): the Factory map - in the picker, every
// spawn has room; elevators, sliders and the spinning bridge move and take
// whoever stands on them along; the parts never break; a trapdoor and a
// spike floor kill for whoever pressed the button (by hand, shot, guest or
// bot); the button reloads; the sync carries the traps; bots don't plan
// over moving parts; a different map takes the machines away.
test('Deathmatch: Factory map, moving parts and traps', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    g.settings.masterVolume = 0
    const out = {}
    document.getElementById('game-mode-deathmatch')?.click()
    document.querySelector('#dm-mode-row [data-dm-mode="classic"]')?.click()
    const btn = document.getElementById('dm-map-factory')
    btn.click()
    out.picked = g.settings.dmMap === 'factory' && btn.classList.contains('active') && btn.textContent === 'Factory'
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    pm.update(0.05)
    const D = pm.ext
    D.draw(0.016)
    out.started = D.mapId === 'factory' && D.mapName() === 'Factory' && pm.phase === 'play'
    const M = D.machines
    const bm = s.bm
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    const Y = 186
    const at = (x, y, z) => bm.getBlockAt(hx + x, Y + y, hz + z)
    const me = pm.myId
    const tm = bm.tryMode
    out.parts = M.parts.length === 15 && M.traps.length === 4
    const bad = D.map.spawns.filter(([x, z, y]) => !at(x, y, z) || at(x, y + 1, z) || at(x, y + 2, z))
    out.spawns = bad.length === 0 || JSON.stringify(bad)
    out.teams = D.map.teamSpawns.r.length >= 8 && D.map.teamSpawns.b.length >= 8
    // The parts never break.
    M.reset()
    out.unbreakable = M.isPart(hx + 5, Y, hz) && !D.blocks.isHittable(hx + 5, Y, hz) && !D.blocks.canBreak(hx + 5, Y, hz)
    const step = (secs) => { for (let i = 0; i < secs / 0.05; i++) M.update(0.05) }
    // An elevator: I ride it up to the balcony.
    tm.pos.set(hx + 14.5, Y + 1, hz - 41.5)
    out.elevBottom = at(14, 0, -42) === 'yellowconcrete'
    step(3 + 6 * 0.45 + 0.1)
    out.elevTop = at(14, 6, -42) === 'yellowconcrete' && !at(14, 0, -42) && Math.abs(tm.pos.y - (Y + 7)) < 1e-6
    // A slider takes a bot across the trench; the bridge turns a bot round.
    M.reset()
    const bots = [...pm.bots.values()]
    const [b1, b2, b3] = bots
    tm.pos.set(hx, Y + 1, hz - 24)
    b1.x = hx + 25.5; b1.y = Y + 1; b1.z = hz - 4.5
    b2.x = hx + 5.5; b2.y = Y + 1; b2.z = hz + 0.5
    out.sliderStart = at(24, 0, -5) === 'orangeconcrete' && !at(30, 0, -5)
    out.bridgeStart = at(5, 0, 0) === 'iron' && !at(0, 0, 5)
    step(4.05)
    out.bridgeTurn = !at(5, 0, 0) && at(4, 0, 4) === 'iron' && Math.floor(b2.x) - hx === Math.floor(b2.z) - hz
    out.sliderRide = b1.x > hx + 26 && Math.abs(b1.y - (Y + 1)) < 1e-6
    step(4.05)
    // (the slider is on its way back by now)
    out.bridgeAlongZ = at(0, 0, 5) === 'iron' && !at(5, 0, 0) && !at(24, 0, -5)
    // A trapdoor: I press it, a bot on it falls - my kill.
    M.reset()
    for (const b of bots) D.prot.delete(b.id)
    b1.x = hx + 0.5; b1.y = Y + 1; b1.z = hz - 33.5
    const kills = () => D._kills()[me] || 0
    const k0 = kills()
    out.doorShut = at(0, 0, -34) === 'iron' && at(0, 7, -44) === 'redconcrete'
    out.pressed = M.press(0, me) && !at(0, 0, -34) && at(0, 7, -44) === 'grayconcrete' && !M.press(0, me)
    M.run(pm._people(), 0.05)
    b1.y = Y - 20
    D._fell(b1.id)
    const last = D.feed[D.feed.length - 1]
    out.doorKill = kills() === k0 + 1 && last.k === me && last.v === b1.id && last.w === 'trap'
    step(3.1)
    out.doorBack = at(0, 0, -34) === 'iron' && at(0, 7, -44) === 'grayconcrete'
    step(12)
    out.reloaded = at(0, 7, -44) === 'redconcrete'
    // Spikes: a bot standing on them dies - my kill.
    D.prot.delete(b2.id)
    b2.x = hx + 43.5; b2.y = Y + 1; b2.z = hz + 0.5
    const d0 = D.deaths[b2.id] || 0
    M.press(2, me)
    let shown = false
    for (let i = 0; i < 80 && (D.deaths[b2.id] || 0) === d0; i++) {
      if (D.deaths[b2.id] === d0) { b2.x = hx + 43.5; b2.y = Y + 1; b2.z = hz + 0.5 }
      M.update(0.05)
      M.run(pm._people(), 0.05)
      shown ||= !!M.traps[2].mesh?.visible
    }
    const last2 = D.feed[D.feed.length - 1]
    out.spikeKill = (D.deaths[b2.id] || 0) === d0 + 1 && last2.k === me && last2.v === b2.id && last2.w === 'trap' && shown
    // My hand (or shot) on a button presses it; it never breaks.
    const [bx, by, bz] = M.traps[1].button
    out.byHand = !D.protects(hx + bx, Y + by, hz + bz, true) && D.mineBlock(hx + bx, Y + by, hz + bz) && M.traps[1].cool > 0 && M.traps[1].by === me && !!at(bx, by, bz)
    // A guest's press reaches the host.
    D.hp.set('guestAAAA', 100)
    D.remoteHit({ id: 'dmx:3', by: 'guestAAAA' })
    out.guest = M.traps[3].by === 'guestAAAA' && M.traps[3].cool > 0
    // A bot presses when I'm on its trap.
    M.reset()
    D.prot.delete(me)
    tm.pos.set(hx + 0.5, Y + 1, hz - 33.5)
    b3.x = hx + 0.5; b3.y = Y + 7; b3.z = hz - 47.5
    D.prot.delete(b3.id)
    for (let i = 0; i < 30 && !M.traps[0].by; i++) M._botsPress(pm._people(), 1)
    out.botPress = pm.bots.has(M.traps[0].by)
    // The sync.
    const mx = pm.snapshot().x.mx
    out.snap = typeof mx === 'string' && mx.split(';').length === 5
    M.apply('0;30,150;0,0;0,0;0,0')
    out.apply = M.traps[0].on === 3 && M.traps[0].cool === 15
    // Bots don't plan over moving parts.
    const grid = D._navGrid()
    out.nav = grid[D._cell(hx + 14.5, hz - 42.5)] === 0 && grid[D._cell(hx + 0.5, hz - 24.5)] === 1
    // Another map: the machines go.
    D.mapId = 'smallTown'
    D.draw(0.016)
    out.cleared = M.held.size === 0 && M.parts.length === 0 && !bm.scene.children.some((c) => c.isInstancedMesh && c.geometry?.type === 'ConeGeometry')
    s.stop?.()
    g._exitBuildMode?.()
    g.settings.dmMap = 'smallTown'
    return { out }
  })
  expect(Object.entries(r.out).filter(([, v]) => v !== true)).toEqual([])
})

// Nine-ideas batch 4 (2026-11-29): Paint Wars.
test('Deathmatch: Paint Wars', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    g.settings.masterVolume = 0
    const out = {}
    const btn = (v) => document.querySelector(`#dm-mode-row [data-dm-mode="${v}"]`)
    const play = async () => {
      localStorage.removeItem('gayz-play-saved-run')
      await g._enterBuildMode({ map: 'map3', play: true })
      const s = g.buildMode.survival
      for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
      s._pickWeapon('rifle')
      const pm = s.party
      for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
      pm.update(0.05)
      return { s, pm, D: pm.ext, me: pm.myId }
    }
    const leave = async (s) => {
      s.stop?.()
      g._exitBuildMode?.()
      await new Promise((res) => setTimeout(res, 200))
    }
    const hold = (pm) => { for (const b of pm.bots.values()) { b.shotIn = 999; b.pwIn = 999 } }
    // An open floor block near the middle.
    const floor = (D, pm) => {
      const R = D.rules
      for (let r = 0; r < 30; r++) for (let a = 0; a < 16; a++) {
        const x = Math.floor(pm.home.x + Math.cos(a) * r)
        const z = Math.floor(pm.home.z + Math.sin(a) * r)
        const y = R._floorAt(x, z, pm.home.y)
        if (y !== null && R._floorAt(x + 1, z, pm.home.y) === y) return [x, y, z]
      }
      return null
    }
    // --- Free for all ---
    g.settings.selectedGameMode = 'deathmatch'
    btn('paint').click()
    out.picked = g.settings.dmVariant === 'paint' && btn('paint').textContent === 'Paint Wars';
    let { s, pm, D, me } = await play()
    let bb = [...pm.bots.keys()]
    hold(pm)
    let R = D.rules
    out.mode = D.mode === 'paint' && R.noKillScore && D.targetNow() === 0 && pm.hudText().includes('Paint Wars')
    const f = floor(D, pm)
    out.floor = !!f
    const [x, y, z] = f
    const type = s.bm.getBlockAt(x, y, z)
    // My shot paints (through the real shot), and never breaks the block.
    const wall = { existingBlock: [x, y, z], placeAt: [x, y + 1, z], t: 2 }
    const ray = { intersectBox: () => null, origin: {} }
    for (let i = 0; i < 5; i++) D.shoot(ray, 50, wall, 999)
    const cell = D.blocks._cellOf(x, y, z)
    out.painted = R.cells.get(cell) === me && R.counts[me] >= 2 && s.bm.getBlockAt(x, y, z) === type && !D.blocks.canBreak(x, y, z)
    D.draw(0.016)
    const m = s.bm.scene.children.find((c) => c.userData?.dmPaint)
    const col = m && m.count >= 2 && m.instanceColor ? [m.instanceColor.array[0], m.instanceColor.array[1], m.instanceColor.array[2]] : null
    out.looks = !!col && m.visible && Math.abs(col[0] - ((R.colorOf(me) >> 16) & 255) / 255) < 0.01
    // A bot paints over it: it's theirs now.
    const mine = R.counts[me]
    R.splat(x, y, z, 2, bb[0])
    out.takeover = R.cells.get(cell) === bb[0] && R.counts[me] < mine && R.counts[bb[0]] >= 1
    // A guest's splat (on the host).
    R.remote(`dpw:${cell}_2`, bb[1])
    out.remote = R.cells.get(cell) === bb[1]
    // Bots paint by themselves.
    const had = Object.entries(R.counts).filter(([id]) => id !== me).reduce((n, [, c]) => n + c, 0)
    for (let i = 0; i < 40; i++) {
      for (const b of pm.bots.values()) b.pwIn = 0
      pm.update(0.05)
    }
    hold(pm)
    out.botsPaint = Object.entries(R.counts).filter(([id]) => id !== me).reduce((n, [, c]) => n + c, 0) > had
    // A kill hurts as usual but scores nothing.
    const before = { ...R.counts }
    D.prot.clear()
    D._hit(bb[2], 999, me)
    out.killNoScore = (D._kills()[me] || 0) === 1 && R.counts[me] === before[me] && pm.phase === 'play'
    // A guest sees the same paint (a slice each sync - all of it in a few).
    const gp = new D.constructor(Object.create(pm, { runs: { value: false } }))
    for (let i = 0; i < Math.ceil(R.cells.size / 160) + 1; i++) gp.apply(JSON.parse(JSON.stringify(pm.snapshot())).x)
    out.guest = gp.mode === 'paint' && gp.rules.cells.size === R.cells.size && [...R.cells].every(([c, o]) => gp.rules.cells.get(c) === o) && gp.rules.counts[bb[1]] === R.counts[bb[1]]
    gp.dispose()
    // Time up: the most painted blocks wins.
    R.counts[bb[3]] = 99999
    pm.left = 0.01
    pm.update(0.05)
    out.win = pm.phase === 'end' && pm.winner === bb[3]
    await leave(s)
    // --- Team Deathmatch ---
    g.settings.selectedGameMode = 'teamDeathmatch'
    btn('paint').click();
    ({ s, pm, D, me } = await play())
    hold(pm)
    R = D.rules
    out.team = D.mode === 'paint' && D.teams && !!pm.myTeam
    const tf = floor(D, pm)
    R.paintShot({ existingBlock: tf, placeAt: [tf[0], tf[1] + 1, tf[2]] })
    pm.update(0.05)
    out.teamScore = R.cells.get(D.blocks._cellOf(...tf)) === pm.myTeam && pm.score[pm.myTeam] === R.counts[pm.myTeam] && R.counts[pm.myTeam] >= 2
    await leave(s)
    g.settings.selectedGameMode = 'deathmatch'
    btn('classic').click()
    return { out }
  })
  expect(Object.entries(r.out).filter(([, v]) => v !== true)).toEqual([])
})

// Nine-ideas batch 5 (2026-11-29): the Kart Arena map - in the picker,
// every spawn has room, karts parked on 8 pads; Use near one hops me in
// (the pad empties, refills later); ramming a bot hurts it, a ram kill
// shows in the feed; I can hop out and back in; dying wrecks my kart;
// bots hop in, drive faster and ram; a guest's take reaches the host; the
// sync carries the pads; another map takes the karts away.
test('Deathmatch: Kart Arena map, parked karts and ramming', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    g.settings.masterVolume = 0
    const out = {}
    document.getElementById('game-mode-deathmatch')?.click()
    document.querySelector('#dm-mode-row [data-dm-mode="classic"]')?.click()
    const btn = document.getElementById('dm-map-kartArena')
    btn.click()
    out.picked = g.settings.dmMap === 'kartArena' && btn.classList.contains('active') && btn.textContent === 'Kart Arena'
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    pm.update(0.05)
    const D = pm.ext
    D.draw(0.016)
    out.started = D.mapId === 'kartArena' && D.mapName() === 'Kart Arena' && pm.phase === 'play'
    const K = D.karts
    const bm = s.bm
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    const Y = 186
    const at = (x, y, z) => bm.getBlockAt(hx + x, Y + y, hz + z)
    const me = pm.myId
    const tm = bm.tryMode
    const bad = D.map.spawns.filter(([x, z, y]) => !at(x, y, z) || at(x, y + 1, z) || at(x, y + 2, z))
    out.spawns = bad.length === 0 || JSON.stringify(bad)
    out.teams = D.map.teamSpawns.r.length >= 8 && D.map.teamSpawns.b.length >= 8
    out.ring = at(36, 3, 0) === 'grayconcrete' && !at(36, 1, 10) && at(31, 3, 0) === 'yellowconcrete'
    out.pads = K.on && K.pads.length === 8 && K.pads.every((p) => p.mesh.visible && !at(p.x, 1, p.z) && !!at(p.x, 0, p.z))
    // Hop in at pad 0.
    K.reset()
    for (const b of pm.bots.values()) { b.x = hx + 0.5; b.z = hz - 50.5; b.y = Y + 1 }
    D.prot.clear()
    tm.pos.set(hx + 13.5, Y + 1, hz + 13.5)
    const k = s.kart
    out.inKart = k.use() === true && k.driving && k.fromPad && !k.lockedIn && K.back[0] > 0
    K.update(0.016)
    out.padEmpty = !K.pads[0].mesh.visible && K.pads[1].mesh.visible
    // Ram a bot at top speed: hurt (once per RAM_CD), then a ram kill.
    const [b1, b2] = [...pm.bots.values()]
    b1.x = k.x + 0.6; b1.y = k.y; b1.z = k.z
    k.speed = 16
    K.update(0.016)
    out.rammed = D.hp.get(b1.id) === 40 && k.speed < 16
    K.update(0.016)
    out.cooldown = D.hp.get(b1.id) === 40
    for (let i = 0; i < 15; i++) K.run(pm._people(), 0.05)
    b1.x = k.x + 0.6; b1.y = k.y; b1.z = k.z
    k.speed = 16
    const kills = () => D._kills()[me] || 0
    const k0 = kills()
    K.update(0.016)
    const last = D.feed[D.feed.length - 1]
    out.ramKill = kills() === k0 + 1 && last.k === me && last.v === b1.id && last.w === 'kart'
    // Slow: no ram.
    D.prot.clear()
    b2.x = k.x + 0.6; b2.y = k.y; b2.z = k.z
    k.speed = 2
    K.update(0.016)
    out.slowNoRam = D.hp.get(b2.id) === 100
    b2.x = hx + 0.5; b2.z = hz - 50.5
    // Hop out (parked where I stopped) and back in.
    k.speed = 0
    out.hopOut = k.use() === true && !k.driving && !!k.group
    out.backIn = k.use() === true && k.driving
    // The pad's kart is back later.
    for (let i = 0; i < 320; i++) K.run(pm._people(), 0.05)
    K.update(0.016)
    out.refilled = K.back[0] === 0 && K.pads[0].mesh.visible
    // Dying wrecks my kart.
    D.prot.clear()
    D._hit(me, 200, b2.id)
    pm.update(0.05)
    out.wrecked = !k.group && !k.driving && !k.fromPad
    D._cam = null
    // A bot on a free pad hops in, drives faster, rams me.
    K.reset()
    D.prot.clear()
    const p3 = K._at(K.pads[3])
    b2.x = p3.x; b2.y = Y + 1; b2.z = p3.z
    K.run(pm._people(), 0.05)
    out.botIn = b2.inKart === true && K.bots.has(b2.id) && K.back[3] > 0 && D.botSpeed(b2) === 2
    K.update(0.016)
    out.botMesh = !!b2.kartMesh && b2.group.children.includes(b2.kartMesh)
    D.hp.set(me, 100)
    tm.pos.set(b2.x + 0.5, Y + 1, b2.z)
    K.run(pm._people(), 0.05)
    out.botRam = D.hp.get(me) === 65
    // Its kart's gone when it respawns.
    D.placeBot(b2)
    K.update(0.016)
    out.botOut = !b2.inKart && !K.bots.has(b2.id) && !b2.kartMesh
    // A bot nearby heads for a free kart.
    const p5 = K._at(K.pads[5])
    out.botSeek = (() => { const goal = K.botGoal({ id: 'bx', x: p5.x + 5, y: Y + 1, z: p5.z }, pm._people()); return !!goal && Math.abs(goal.x - p5.x) < 0.01 })()
    // A guest's take reaches the host.
    D.remoteHit({ id: 'dka:6', by: 'guestAAAA' })
    out.guest = K.back[6] > 0
    // The sync.
    const sx = pm.snapshot().x
    const kq = sx.kq
    out.snap = typeof kq === 'string' && /^\d+\|/.test(kq) && (Number(kq.split('|')[0]) & (1 << 6)) !== 0
    // ...and the kill feed's assists keep their own key (\`ka\`, one entry
    // per feed line) - karts used it too until 2026-12-06 and wiped them.
    out.assistsKept = typeof sx.ka === 'string' && sx.ka.split(';').length === Math.max(1, D.feed.length) && !/^\d+\|/.test(sx.ka)
    // Another map: the karts go.
    D.mapId = 'smallTown'
    D.draw(0.016)
    out.cleared = !K.on && K.pads.length === 0
    s.stop?.()
    g._exitBuildMode?.()
    g.settings.dmMap = 'smallTown'
    return { out }
  })
  expect(Object.entries(r.out).filter(([, v]) => v !== true)).toEqual([])
})

// Boomerang (2026-11-29, nine ideas batch 6): bought once in Shop >
// Weapons, every click throws it, it flies out, turns and comes back to
// your hand, hitting on the way; also a Deathmatch pickup (yours until you
// die, then your own gun is back) that bots can take too.
test('Boomerang: Shop > Weapons, throw and catch, Deathmatch pickup', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    // --- Shop ---
    if (g.shopCosmetics) delete g.shopCosmetics.boomerang
    g.coins = 20000
    g.settings.confirmBuyOver = 'never'
    g._renderShopSkinState()
    const card = document.querySelector('#shop-weapons [data-shop-weapon="boomerang"]')
    out.card = !!card && /15,000|15000|15k/i.test(card.textContent)
    // The locked guns are there too, as Coming Soon with nothing to buy.
    const soon = [...document.querySelectorAll('#shop-weapons [data-soon-weapon]')]
    out.soon = soon.length === 5 && soon.every((c) => /Coming Soon/i.test(c.textContent) && !c.matches('button, [data-shop-weapon]'))
    card?.click()
    out.bought = g.shopCosmetics?.boomerang === 1 && g.coins === 5000
    out.ownedLabel = /Owned/.test(document.querySelector('#shop-weapons [data-shop-weapon="boomerang"]')?.textContent || '')
    // Not owned: locked in the weapon picker.
    delete g.shopCosmetics.boomerang
    // --- Deathmatch ---
    g.settings.selectedGameMode = 'deathmatch'
    document.querySelector('#dm-mode-row [data-dm-mode="classic"]')?.click()
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    out.pickerLocked = !!document.querySelector('#play-weapon-pick .pwp-soon') && !document.querySelector('#play-weapon-pick [data-play-weapon="boomerang"]')
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    pm.update(0.05)
    const D = pm.ext
    const bm = s.bm
    const tm = bm.tryMode
    const B = s.B
    const hold = () => { for (const b of pm.bots.values()) { b.shotIn = 999; b.x = b.tx = pm.home.x + 50; b.z = b.tz = pm.home.z + 50 } }
    const bb = [...pm.bots.keys()]
    hold()
    // Pickup: a Boomerang lands in my hand.
    const it = D.power.items.find((x) => x.placed && !x.in) || D.power.items[0]
    if (!it.placed) D.power._place(it)
    it.type = 'boomerang'
    tm.pos.set(it.x, it.y, it.z)
    hold()
    pm.update(0.05)
    out.tookPickup = it.in > 0 && s.weaponId === 'boomerang' && s.weapon.boomerang === true
    // Throw it at a bot 5 blocks ahead, high up so nothing's in the way.
    const H = Math.floor(tm.pos.y) + 30
    tm.pos.set(pm.home.x + 0.5, H, pm.home.z + 0.5)
    tm.vel.set(0, 0, 0)
    bm._yaw = 0
    bm._pitch = 0
    bm.camera.position.set(tm.pos.x * B, (H + 1.6) * B, tm.pos.z * B)
    bm.camera.rotation.set(0, 0, 0)
    bm.camera.updateMatrixWorld()
    const target = pm.bots.get(bb[0])
    D.prot.clear()
    const put = () => { hold(); target.x = target.tx = tm.pos.x; target.z = target.tz = tm.pos.z - 5; target.y = target.ty = H }
    put()
    const hp0 = D.hp.get(target.id)
    s._nextShotAt = 0
    out.threw = s.tryFire() && s.shoot() === true && s.throws.list.length === 1 && !!s.throws.list[0].boom
    out.handEmpty = performance.now() < s._nextShotAt
    let turned = false
    let caught = false
    let hitOut = false
    for (let i = 0; i < 120; i++) {
      bm.camera.position.set(tm.pos.x * B, (H + 1.6) * B, tm.pos.z * B)
      put()
      s.throws.update(1 / 60)
      const t = s.throws.list[0]
      if (t?.boom.leg === 'back') turned = true
      if (!turned && D.hp.get(target.id) < hp0) hitOut = true
      if (!t) { caught = true; break }
    }
    out.hitOnTheWayOut = hitOut
    out.turned = turned
    out.caught = caught && performance.now() >= s._nextShotAt - 5
    // Dying: my own gun is back.
    D.power.respawned()
    out.gunBack = s.weaponId === 'rifle'
    // A bot takes one: it throws boomerangs until it dies.
    const b2 = pm.bots.get(bb[1])
    D.power._take({ type: 'boomerang', in: 0, placed: true }, b2.id)
    out.botHasIt = b2.w === 'boomerang'
    D.placeBot(b2)
    out.botLostIt = b2.w !== 'boomerang'
    // Not in a mode that picks the guns.
    const was = D.rules
    D.rules = { lockGun: true }
    out.noPickupInModes = Array.from({ length: 200 }, () => D.power._randType()).every((k) => k !== 'boomerang')
    D.rules = was
    out.pickupInClassic = Array.from({ length: 400 }, () => D.power._randType()).some((k) => k === 'boomerang')
    s.stop?.()
    return out
  })
  expect(r).toEqual({
    card: true, soon: true, bought: true, ownedLabel: true, pickerLocked: true,
    tookPickup: true, threw: true, handEmpty: true, hitOnTheWayOut: true, turned: true, caught: true, gunBack: true,
    botHasIt: true, botLostIt: true, noPickupInModes: true, pickupInClassic: true,
  })
})

// Ranked Deathmatch (2026-12-02, DeathmatchRanked.js): the Match row locks
// the rows Ranked sets itself, fixed rules in the round, rank points by
// place, tiers, the end board line, the sync and Profile.
test('Ranked Deathmatch: Match row, fixed rules, rank points, tiers, Profile', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    g.settings.masterVolume = 0
    const out = {}
    // The Match row.
    const rk = (v) => document.querySelector(`#dm-ranked-row [data-dm-ranked="${v}"]`)
    out.casualDefault = g.settings.dmRanked === false && rk('casual').classList.contains('active')
    g.settings.dmVariant = 'gunGame'
    g.settings.dmRoundMin = 3
    g.settings.dmKillTarget = 25
    g.settings.dmPowerUps = false
    g.careerStats.dmRp = 520
    rk('ranked').click()
    out.picked = g.settings.dmRanked === true && rk('ranked').classList.contains('active') && ['deathmatch', 'teamDeathmatch'].includes(g.settings.selectedGameMode)
    out.locked = document.getElementById('dm-mode-row').classList.contains('dm-ranked-lock') && document.querySelector('#dm-bot-row button').disabled && !document.querySelector('#dm-map-row button').disabled
    out.line = /Gold · 520 RP · Platinum at 900/.test(document.getElementById('dm-rank-line').textContent)
    // A Ranked round: fixed rules whatever was picked.
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    pm.update(0.05)
    const D = pm.ext
    const me = pm.myId
    out.rules = D.ranked.on && D.mode === 'classic' && D.roundMin === 5 && D.killTarget === 0 && D.powerOn === true && D.botSkill === 1
    out.startTag = /^Ranked · /.test(D.startText())
    // Pure parts.
    const R = D.ranked.constructor.api
    out.delta = R.rpDelta({ place: 1, total: 8 }) === 35 && R.rpDelta({ place: 8, total: 8 }) === -20 && R.rpDelta({ place: 4, total: 8 }) === 11 && R.rpDelta({ teams: true, won: true }) === 25 && R.rpDelta({ teams: true }) === -15 && R.rpDelta({ teams: true, tie: true }) === 0
    out.tiers = R.tierOf(0).id === 'bronze' && R.tierOf(199).id === 'bronze' && R.tierOf(500).id === 'gold' && R.tierOf(5000).id === 'champion' && R.nextTier(5000) === null
    out.safeRead = R.rpOf({ dmRp: -40 }) === 0 && R.rpOf({ dmRp: 'x' }) === 0 && R.rpOf({ dmRp: 1e9 }) === R.RP_MAX
    const bb = [...pm.bots.keys()]
    const hold = () => { for (const b of pm.bots.values()) { b.shotIn = 999; b.x = b.tx = pm.home.x + 50; b.z = b.tz = pm.home.z + 50 } }
    // I get the most kills, so I come 1st.
    for (let i = 0; i < 3; i++) {
      D.prot.clear()
      D._hit(bb[i], 999, me)
      hold()
      pm.update(0.05)
    }
    const m0 = g.careerStats.dmRankedMatches || 0
    pm.left = 0.01
    hold()
    pm.update(0.05)
    out.ended = pm.phase === 'end'
    out.rp = g.careerStats.dmRp === 555 && g.careerStats.dmBestRp >= 555 && g.careerStats.dmRankedMatches === m0 + 1
    out.saved = JSON.parse(localStorage.getItem('gayz-career-stats')).dmRp === 555
    D.finalCam.cam.start -= 5000
    pm.update(0.05)
    pm.update(0.05)
    const line = document.querySelector('#dm-board .dm-rank-line')
    out.board = !!line && /Gold/.test(line.textContent) && /555 RP \(\+35\)/.test(line.textContent)
    // A guest gets Ranked from the sync.
    const snap = JSON.parse(JSON.stringify(pm.snapshot()))
    const guest = new D.constructor(Object.create(pm, { runs: { value: false } }))
    out.guestOffFirst = guest.ranked.on === false
    guest.apply(snap.x)
    out.guestRanked = guest.ranked.on === true
    guest.dispose()
    // Rank up: from just under Platinum.
    g.careerStats.dmRp = 890
    D.ranked.result = null
    D.ranked.roundOver()
    out.rankUp = g.careerStats.dmRp === 925 && D.ranked.result.delta === 35
    s.stop?.()
    g._exitBuildMode?.()
    await new Promise((res) => setTimeout(res, 200))
    g._renderPublicProfileSection()
    out.profile = /Platinum · 925 RP/.test(document.getElementById('profile-public-dmrank-value')?.textContent || '')
    rk('casual').click()
    out.unlocked = g.settings.dmRanked === false && !document.querySelector('#dm-bot-row button').disabled
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// 2026-12-24: the maps' parked cars can be driven (Cars.js): Use takes one,
// its blocks grow back later, it rams people for a kill in the feed, dying
// wrecks it, and nobody can take one between rounds.
test('Deathmatch: drive a parked car, ram a bot, wrecked when I die', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    g.settings.masterVolume = 0
    const out = {}
    document.getElementById('game-mode-deathmatch')?.click()
    document.querySelector('#dm-mode-row [data-dm-mode="classic"]')?.click()
    document.getElementById('dm-map-smallTown').click()
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    for (let i = 0; i < 200 && pm.phase === 'wait'; i++) pm.update(0.05)
    pm.update(0.05)
    const D = pm.ext
    D.draw(0.016)
    const bm = s.bm
    const tm = bm.tryMode
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    const Y = 186
    const me = pm.myId
    out.started = D.mapId === 'smallTown' && pm.phase === 'play' && !D.karts.on
    for (const b of pm.bots.values()) { b.x = hx + 0.5; b.z = hz - 50.5; b.y = Y + 1 }
    D.prot.clear()
    // A parked car: its black glass on concrete.
    let at = null
    for (let x = -50; x <= 50 && !at; x++) for (let z = -50; z <= 50 && !at; z++) {
      const f = s.carAlarms.findCar(hx + x, Y + 2, hz + z)
      if (f && f.len === 2) at = f
    }
    out.found = !!at
    const stand = () => {
      const side = at.alongX ? [0, -2.3] : [-2.3, 0]
      const x = at.x + side[0]
      const z = at.z + side[1]
      tm.pos.set(x, Y + 1, z)
      bm.camera.position.set(x * s.B, (Y + 2.6) * s.B, z * s.B)
      bm.camera.lookAt(at.x * s.B, (Y + 2.3) * s.B, at.z * s.B)
      bm.camera.updateMatrixWorld(true)
    }
    const k = s.kart
    const phase = pm.phase
    pm.phase = 'end'
    stand()
    out.notBetween = !k.use()
    pm.phase = phase
    stand()
    out.inIt = k.use() === true && k.driving && !!k.car && k.fromPad
    const gone = D.blocks.broken.size
    out.growsBack = gone === 12
    // Ram a bot.
    const b1 = [...pm.bots.values()].find((b) => D._foe(me, b.id) && D.hp.has(b.id))
    b1.x = k.x
    b1.z = k.z
    b1.y = k.y
    const hp = D.hp.get(b1.id)
    k.speed = 19
    D.karts.update(0.016)
    out.hurt = D.hp.get(b1.id) < hp
    D.hp.set(b1.id, 1)
    D.karts._cd.clear()
    k.speed = 19
    D.karts.update(0.016)
    const last = D.feed[D.feed.length - 1]
    out.kill = last?.k === me && last.v === b1.id && last.w === 'kart'
    // I die: it's gone.
    D.karts.wreck()
    out.wrecked = !k.group && !k.driving && !k.car
    D.blocks.reset()
    out.back = !!s.carAlarms.findCar(Math.floor(at.x), Math.floor(at.y), Math.floor(at.z))
    return out
  })
  expect(r).toEqual({ started: true, found: true, notBetween: true, inIt: true, growsBack: true, hurt: true, kill: true, wrecked: true, back: true })
})

// Better fights (2026-12-24): bots need a moment to react, don't see behind
// themselves, turn on whoever shot them, side-step without walking off an
// edge, reload, and run for cover when badly hurt.
test('Deathmatch bots: react, look round, side-step, reload and hide', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'deathmatch'
    g.settings.dmMap = 'smallTown'
    g.settings.dmVariant = 'classic'
    g.settings.dmBotSkill = 100
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const pm = s.party
    const D = pm.ext
    pm.update(0.05)
    pm.update(0.05)
    const me = pm.myId
    const h = pm.home
    const Y = 187
    const tm = s.bm.tryMode
    // Everyone but one bot out of the way, on the open street.
    const [b, ...rest] = [...pm.bots.values()]
    const put = (o, x, z) => { o.x = o.tx = h.x + x; o.y = o.ty = Y; o.z = o.tz = h.z + z; o.vy = 0 }
    const away = () => { for (const o of rest) { put(o, 50, 50); o.shotIn = 999 } }
    const B = D.brain
    D.power.items.forEach((it) => { it.in = 999; it.placed = false })
    away()
    put(b, 0, 14)
    tm.pos.set(h.x, Y, h.z + 24)
    D.prot.clear()
    B.onPlaced(b)
    B.of(b).style = 'steady'
    b.w = 'rifle'
    const people = () => pm._people()
    const mine = () => people().find((p) => p.id === me)
    // It looks the other way: it doesn't see me. Facing me it does.
    b.yaw = b.tyaw = Math.PI
    out.notBehind = D._sees(b, mine()) && D._target(b, people(), 40)?.id !== me
    b.yaw = b.tyaw = 0
    out.inFront = D._target(b, people(), 40)?.id === me
    // Shot from behind: it knows who, and turns to them.
    B.onPlaced(b)
    b.yaw = b.tyaw = Math.PI
    D._hit(b.id, 10, me)
    out.turnsRound = Math.abs(b.tyaw) < 0.3 && D._target(b, people(), 40)?.id === me
    // Its first shot waits a moment; then it fires, and after a magazine it
    // reloads.
    B.onPlaced(b)
    out.reactsFirst = B.ready(b, mine(), false) === false && b.shotIn > 0.14 && b.shotIn < 0.33
    // (Its aim is worse than usual at first sight, better once settled.)
    const early = B.aim(b)
    D._clock += 0.6
    out.thenFires = B.ready(b, mine(), false) === true
    D._clock += 1.2
    out.aimSettles = early < 1 && B.aim(b) > 1
    let n = 1
    while (n < 40 && B.ready(b, mine(), false)) n++
    out.reloads = n === 14 && b.shotIn > 1
    // (Under 1.5 s: longer out of sight and it would need to react again.)
    D._clock += 1.4
    out.reloaded = B.ready(b, mine(), false) === true
    out.knivesDontWait = B.ready(b, { id: 'someone', x: 0, y: 0, z: 0 }, true) === true
    // Side steps: it moves across my view, and stays on the map.
    put(b, 0, 10)
    b.yaw = b.tyaw = 0
    B.onPlaced(b)
    let across = 0
    let last = b.x
    let floor = true
    for (let i = 0; i < 120; i++) {
      away()
      b.shotIn = 999
      D.hp.set(b.id, 100)
      tm.pos.set(h.x, Y, h.z + 24)
      pm.update(0.05)
      across += Math.abs(b.x - last)
      last = b.x
      if (b.y < Y - 1) floor = false
    }
    out.sideSteps = across > 3 || `moved ${across}`
    out.staysOn = floor
    // Careless or not, a side step never goes over an edge.
    out.edgeKnown = B._open({ y: Y }, h.x + 500, h.z) === false
    // Badly hurt and I'm in sight: it goes somewhere I can't see.
    put(b, 0, 14)
    b.yaw = b.tyaw = 0
    B.onPlaced(b)
    b.way = null
    away()
    D._target(b, people(), 40)
    B._spot(B.of(b), mine(), D._clock)
    D.hp.set(b.id, 20)
    const goal = D.botGoal(b, people())
    const hide = B.of(b).hide
    out.hides = !!goal && !!hide && !D._sees(mine(), { x: hide.x, y: Y, z: hide.z })
    // A Health pickup close by is better.
    B.onPlaced(b)
    B._spot(B.of(b), mine(), D._clock)
    const it = D.power.items[0]
    Object.assign(it, { type: 'health', in: 0, placed: true, x: h.x + 9, y: Y, z: h.z + 10 })
    D.botGoal(b, people())
    out.healthFirst = Math.abs((B.of(b).hide?.x ?? 0) - it.x) < 0.01
    it.in = 999
    it.placed = false
    // A rusher never hides.
    B.onPlaced(b)
    B.of(b).style = 'rusher'
    B._spot(B.of(b), mine(), D._clock)
    D.botGoal(b, people())
    out.rushers = !B.of(b).hide
    // Nobody seen or heard: it still walks somewhere.
    B.onPlaced(b)
    B.of(b).eye = ''
    D.hp.set(b.id, 100)
    const roam = B.goal(b, people(), 0.05)
    out.roams = !!roam && !!B.of(b).roam
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// Faster action + coins (2026-12-24): Jump skips the kill cam after a
// second (a jump still held from the fight doesn't), with the normal spawn
// shield; respawns are out of the enemies' sight; kills, assists and the
// minutes played pay coins at the end, listed on the end screen; standing
// still earns nothing.
test('Deathmatch: skip the kill cam, safer respawns, coins for playing', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'deathmatch'
    g.settings.dmMap = 'smallTown'
    g.settings.dmVariant = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const pm = s.party
    const D = pm.ext
    pm.update(0.05)
    pm.update(0.05)
    const me = pm.myId
    const bots = [...pm.bots.keys()]
    const hold = () => { for (const b of pm.bots.values()) b.shotIn = 999 }
    const jump = 'Space'
    const keys = s.bm._keys
    const die = () => {
      hold()
      D.prot.clear()
      D.power.buff.delete(me)
      D._hit(me, 300, bots[0])
      pm.update(0.05)
    }
    // Held since the fight: no skip, however long.
    keys.add(jump)
    die()
    const skip = document.querySelector('#dm-killcam .dm-kc-skip')
    out.buttonWaits = !!skip && !skip.classList.contains('on')
    D._cam.start -= 1500
    pm.update(0.05)
    out.heldDoesNothing = !!D._cam && skip.classList.contains('on') && skip.textContent.length > 5
    // Let go and pressed again: straight back in, with the normal shield.
    keys.delete(jump)
    pm.update(0.05)
    keys.add(jump)
    pm.update(0.05)
    out.skips = !D._cam && s.bm.tryMode.pos.y > 186 && D.hp.get(me) === 100
    out.normalShield = D.prot.get(me) <= 2.01 && D.prot.get(me) > 1.5
    keys.delete(jump)
    // Too early: nothing.
    die()
    pm.update(0.05)
    keys.add(jump)
    pm.update(0.05)
    out.notTooEarly = !!D._cam
    keys.delete(jump)
    // A tap on the button (phones).
    D._cam.start -= 1500
    pm.update(0.05)
    skip.click()
    pm.update(0.05)
    out.tapSkips = !D._cam
    // A guest who skips: only the normal shield is left.
    D.hp.set('Guest1', 100)
    D.prot.set('Guest1', 6)
    D.remoteHit({ id: 'dback', by: 'Guest1' })
    out.guestSkips = D.prot.get('Guest1') === 2
    D.hp.delete('Guest1')
    D.prot.delete('Guest1')
    // Respawns: out of everyone's sight whenever there's such a spot.
    hold()
    let seen = 0
    for (let i = 0; i < 20; i++) {
      const at = D._spawnFor(me)
      if (pm._people().some((p) => p.id !== me && D._sees(p, at))) seen++
    }
    out.unseenSpawns = seen === 0 || D._spawnList(me).every(([x, z, y]) => { const a = D._abs(x, z); return pm._people().some((p) => p.id !== me && D._sees(p, { x: a.x + 0.5, y: 187 + y, z: a.z + 0.5 })) }) || `${seen} of 20 seen`
    // Coins: 3 kills, 1 assist, 5 minutes, and no win.
    D.pay.reset()
    for (let i = 0; i < 3; i++) {
      D.prot.clear()
      D._hit(bots[i], 300, me)
      hold()
      pm.update(0.05)
    }
    D.prot.clear()
    D._hit(bots[4], 60, me)
    D._hit(bots[4], 300, bots[5])
    hold()
    pm.update(0.05)
    out.counted = D.pay.kills === 3 && D.pay.assists === 1 || `${D.pay.kills} kills ${D.pay.assists} assists`
    D.pay.played = 300
    pm.score[bots[5]] = 50
    const coins0 = g.coins
    pm.left = 0.01
    pm.update(0.05)
    out.paid = g.coins - coins0 === 5 * 2 + 3 * 2 + 1 || `paid ${g.coins - coins0}`
    D.finalCam.end(false)
    pm.update(0.05)
    const list = document.querySelector('#dm-board .dm-pay')
    out.list = !!list && list.querySelectorAll('.dm-pay-row').length === 4 && list.textContent.includes('+17')
    for (let i = 0; i < 5; i++) pm.update(0.05)
    out.paidOnce = g.coins - coins0 === 17
    // Standing still the whole round: nothing.
    D.pay.reset()
    D.pay.played = 600
    D.pay.roundOver(0)
    out.idleGetsNothing = g.coins - coins0 === 17 && D.pay.boardEl() === null
    s.stop?.()
    g._exitBuildMode?.()
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// The Wild West map (2026-12-24): in the picker, every block in place,
// every spawn has room, its places where they should be.
test('Deathmatch: Wild West map', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    const out = {}
    const btn = document.getElementById('dm-map-wildWest')
    btn.click()
    out.picked = g.settings.dmMap === 'wildWest' && btn.classList.contains('active') && btn.textContent === 'Wild West'
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'deathmatch'
    g.settings.dmVariant = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    const pm = s.party
    const D = pm.ext
    pm.update(0.05)
    pm.update(0.05)
    out.started = D.mapId === 'wildWest' && D.mapName() === 'Wild West' && pm.phase === 'play'
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    const at = (x, y, z) => s.bm.getBlockAt(hx + x, 186 + y, hz + z)
    let missing = 0
    for (const key of D._arenaKeys) {
      const [x, y, z] = key.split(',').map(Number)
      if (s.bm.getBlockAt(x, y, z) !== s._placed.get(key)) missing++
    }
    out.allPlaced = missing === 0 && D._arenaKeys.size > 15000
    const bad = D.map.spawns.filter(([x, z, y]) => !at(x, y, z) || at(x, y + 1, z) || at(x, y + 2, z))
    out.spawns = bad.length === 0 || JSON.stringify(bad)
    out.teams = D.map.teamSpawns.r.length >= 8 && D.map.teamSpawns.b.length >= 8
    // The vault's gold, the saloon's upper floor, the bell tower's ladder,
    // the boxcar you walk through, the mine through the mesa.
    out.places = at(16, 1, -18) === 'gold' && at(-20, 4, -12) === 'spruceplanks' && at(-34, 12, 10) === 'ladder' && !at(0, 1, -33) && at(0, 5, -31) === 'darkoakplanks' && !at(31, 1, -45) && !!at(31, 5, -45)
    // The bots can walk it: ways from the street to every waypoint.
    const b = [...pm.bots.values()][0]
    b.x = hx + 6.5
    b.y = 187
    b.z = hz + 3.5
    out.bots = D.map.waypoints.every(([x, z]) => {
      if (Math.hypot(x - 6, z - 3) < 4) return true
      b.nav = null
      return !!D._navStep(b, { id: `w${x},${z}`, x: hx + x + 0.5, z: hz + z + 0.5 }, 0.05)
    })
    s.stop?.()
    g._exitBuildMode?.()
    g.settings.dmMap = 'smallTown'
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})
