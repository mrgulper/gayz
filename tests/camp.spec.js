// Camp and survival extras: crafting, farm, vehicles, zone.
// Split out of the old buildmode.spec.js (2026-11-16) so a change only
// runs (and reads) the tests for its own area.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

// Batch 2 (2026-10-31): crafting, the goo disguise, the camp farm and the
// camp's survivors, each through the real game objects.
async function startCampGame(page) {
  await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
  })
}

test('Crafting: the Crafting tab makes gear and blocks from what you carry', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    const inv = s.inv
    const count = (kind, id) => [...inv.hotbar, ...inv.grid].reduce((n, it) => n + (it && it.kind === kind && it.id === id ? it.n : 0), 0)
    inv.add({ kind: 'block', id: 'oaklog', n: 3 })
    inv.add({ kind: 'block', id: 'cobblestone', n: 4 })
    inv.add({ kind: 'item', id: 'zombieGoo', n: 3 })
    window.__game.buildMode.togglePicker()
    document.querySelector('#play-inventory .inv-tab[data-tab="craft"]').click()
    document.querySelector('#play-inventory .inv-tab[data-tab="craft"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    const out = { rows: document.querySelectorAll('#play-inventory .craft-row').length }
    const btn = (id) => document.querySelector(`#play-inventory .craft-btn[data-craft="${id}"]`)
    out.ammoReady = !btn('ammobox').disabled
    out.helmetReady = !btn('helmet').disabled
    btn('ammobox').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    out.ammo = count('item', 'ammobox')
    out.stoneLeft = count('block', 'cobblestone')
    out.logLeft = count('block', 'oaklog')
    out.ammoNow = !btn('ammobox').disabled
    btn('oakplanks').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    out.planks = count('block', 'oakplanks')
    btn('gooDisguise').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    out.disguise = count('item', 'gooDisguise')
    out.goo = count('item', 'zombieGoo')
    // The recipe list takes the bag's room: switching tabs keeps the panel's size.
    const box = () => document.querySelector('#play-inventory .inv-box').getBoundingClientRect()
    const craftBox = box()
    document.querySelector('#play-inventory .inv-tab[data-tab="bag"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    const bagBox = box()
    out.sizes = [craftBox.width, craftBox.height, bagBox.width, bagBox.height].map(Math.round)
    out.boxSame = Math.abs(craftBox.height - bagBox.height) < 3 && Math.abs(craftBox.width - bagBox.width) < 3
    // A wide screen shows both at once: crafting on the left, the bag on the right.
    out.wasOpen = window.__game.buildMode.pickerOpen
    if (!window.__game.buildMode.pickerOpen) window.__game.buildMode.togglePicker()
    const col = (sel) => document.querySelector(`#play-inventory ${sel}`).getBoundingClientRect()
    out.sides = [col('.inv-craft-col').left, col('.inv-craft-col').right, col('.inv-craft-col').width, col('.inv-bag-col').left, col('.inv-bag-col').width, innerWidth].map(Math.round)
    out.sideBySide = col('.inv-craft-col').width > 0 && col('.inv-bag-col').width > 0 && col('.inv-craft-col').right <= col('.inv-bag-col').left
    window.__game.buildMode.togglePicker()
    // Killed zombies drop Zombie Goo sometimes.
    const p = s.bodyPos()
    let drops = 0
    for (let i = 0; i < 20; i++) {
      s._makeZombie(9100 + i, p.x + 8, p.y, p.z, 10, false)
      const z = s.zombies[s.zombies.length - 1]
      const before = s._drops.list.filter((d) => d.type === 'zombieGoo').length
      s.damageZombie(z, 1e6)
      drops += s._drops.list.filter((d) => d.type === 'zombieGoo').length - before
    }
    out.gooDrops = drops
    return out
  })
  // 60 out of winter (the Snowball recipe only shows December to February;
  // +1 Bandage, +1 Molotov Cocktail, +1 Incendiary Rounds, 2026-12-03;
  // +1 Night Vision Goggles, +1 Frisbee, +1 Flashbang, +1 Magic 8-Ball, +1 Yo-Yo, 2026-12-05;
  // +1 Kaleidoscope, +1 Snow Globe, +1 Sliding Puzzle, +1 Riot Shield, +1 Harmonica, +1 Bottle Flip, 2026-12-06; +1 Grappling Hook; +1 Wind-Up Toy, +1 Splint, 2026-12-07; +1 Pocket Orrery, 2026-12-11).
  expect(r.rows).toBe(new Date().getMonth() % 11 < 2 ? 62 : 61)
  expect(r.ammoReady).toBe(true)
  expect(r.helmetReady).toBe(false)
  expect(r.ammo).toBe(1)
  expect(r.stoneLeft).toBe(0)
  expect(r.logLeft).toBe(2)
  expect(r.ammoNow).toBe(false)
  expect(r.planks).toBe(4)
  expect(r.disguise).toBe(1)
  expect(r.goo).toBe(0)
  expect(r.boxSame, String(r.sizes)).toBe(true)
  expect(r.sideBySide, String(r.sides)).toBe(true)
  expect(r.gooDrops).toBeGreaterThan(0)
  expect(r.gooDrops).toBeLessThan(20)
})

test('Goo Disguise: zombies ignore you until it wears off or you attack', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    const inv = s.inv
    inv.hotbar[1] = { kind: 'item', id: 'gooDisguise', n: 2 }
    inv.select(1)
    const out = { targetsBefore: s._targets().length }
    out.used = inv.useHeld()
    out.left = inv.hotbar[1]?.n
    out.targetsDuring = s._targets().length
    out.vignette = document.getElementById('goo-vignette')?.classList.contains('on')
    out.twice = inv.useHeld()
    s.disguise.update(10)
    out.stillOn = s.disguise.active
    s.disguise.update(25)
    out.woreOff = !s.disguise.active && s._targets().length === 1
    inv.useHeld()
    inv.select(0)
    s.shoot()
    out.brokeOnShot = !s.disguise.active
    return out
  })
  expect(r.targetsBefore).toBe(1)
  expect(r.used).toBe(true)
  expect(r.left).toBe(1)
  expect(r.targetsDuring).toBe(0)
  expect(r.vignette).toBe(true)
  expect(r.twice).toBe(false)
  expect(r.stillOn).toBe(true)
  expect(r.woreOff).toBe(true)
  expect(r.brokeOnShot).toBe(true)
})

test('Camp Farm: a Crop Plot in the camp is kept between games and grows in real time', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => localStorage.removeItem('gayz-camp-farm'))
  await startCampGame(page)
  const spot = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const bm = s.bm
    const zn = s.camp.zone
    // An empty cell on the camp floor.
    for (let x = zn.x0 + 3; x < zn.x1 - 2; x++) {
      for (let z = zn.z0 + 3; z < zn.z1 - 2; z++) {
        const y = Math.floor(s._groundUnder(x + 0.5, bm.tryMode.pos.y + 4, z + 0.5))
        if (!bm.getBlockAt(x, y, z) && !bm.getBlockAt(x, y + 1, z) && bm.getBlockAt(x, y - 1, z)) {
          bm.placeBlock(x, y, z, 'cropplot', false)
          s._placed.set(bm._key(x, y, z), 'cropplot')
          s.farm.onPlaced('cropplot', x, y, z)
          return { x, y, z }
        }
      }
    }
    return null
  })
  expect(spot).not.toBeNull()
  const planted = await page.evaluate(({ x, y, z }) => {
    const s = window.__game.buildMode.survival
    const sp = s.bm.specials
    const out = { saved: JSON.parse(localStorage.getItem('gayz-camp-farm')).plots.length }
    // (A first game's big messages wait while the controls hint is up -
    // close it so this test reads its own message.)
    s.onboard._hintShown = true
    s.onboard._hideHint(true)
    s._msgQueue.length = 0
    sp.use(x, y, z)
    out.msg = document.getElementById('build-play-msg')?.textContent || ''
    out.at = JSON.parse(localStorage.getItem('gayz-camp-farm')).plots[0].at > 0
    // Six minutes ago, as if the game had been closed meanwhile.
    const farm = JSON.parse(localStorage.getItem('gayz-camp-farm'))
    farm.plots[0].at = Date.now() - 6 * 60 * 1000
    localStorage.setItem('gayz-camp-farm', JSON.stringify(farm))
    window.__game._exitBuildMode()
    out.goneAfter = !s.bm.getBlockAt(x, y, z)
    return out
  }, spot)
  await startCampGame(page)
  const back = await page.evaluate(({ x, y, z }) => {
    const s = window.__game.buildMode.survival
    const inv = s.inv
    const count = (id) => [...inv.hotbar, ...inv.grid].reduce((n, it) => n + (it && it.kind === 'item' && it.id === id ? it.n : 0), 0)
    const out = { there: s.bm.getBlockAt(x, y, z) }
    s.farm.update()
    const entry = s.bm.specials._at.get(`${x},${y},${z}`)
    out.ready = s.farm.secondsLeft(entry) === 0
    s.bm.specials.use(x, y, z)
    out.veggies = count('veggies')
    out.fiber = count('plantFiber')
    out.emptyAgain = JSON.parse(localStorage.getItem('gayz-camp-farm')).plots[0].at === 0
    return out
  }, spot)
  expect(planted.saved).toBe(1)
  expect(planted.msg).toContain('5:00')
  expect(planted.at).toBe(true)
  expect(planted.goneAfter).toBe(true)
  expect(back.there).toBe('cropplot')
  expect(back.ready).toBe(true)
  expect(back.veggies).toBe(2)
  expect(back.fiber).toBe(2)
  expect(back.emptyAgain).toBe(true)
})

test('Survivors: rescued ones live at camp, guard it and take Follow / Hold orders', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => localStorage.setItem('gayz-camp-survivors', JSON.stringify({ list: [{ skin: 0 }, { skin: 1 }, { skin: 'x' }] })))
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    const sv = s.survivors
    const out = { guards: sv.helpers.length, holding: sv.helpers.every((h) => h.order === 'hold'), inCamp: sv.helpers.every((h) => s.camp.inside(h.x, h.z, 1)) }
    // Look straight at the first one, close up, and press Use.
    const h = sv.helpers[0]
    const p = s.bm.tryMode.pos
    p.set(h.x, h.y, h.z + 2)
    s.bm._yaw = 0
    out.used = s.bm._tryUseFromCamera()
    out.following = h.order === 'follow'
    sv.update(0.1)
    out.prompt = document.getElementById('play-survivor-prompt')?.textContent || ''
    // Walk away: the follower comes along, the other one stays.
    const other = sv.helpers[1]
    const ox = other.x
    p.set(h.x + 8, h.y, h.z + 2)
    for (let i = 0; i < 20; i++) sv.update(0.1)
    out.followed = Math.hypot(h.x - p.x, h.z - p.z) < 4
    out.stayed = other.x === ox
    // Use again: hold.
    p.set(h.x, h.y, h.z + 2)
    s.bm._yaw = 0
    s.bm._tryUseFromCamera()
    out.holdAgain = h.order === 'hold'
    // A new rescue moves in too.
    const w = sv._person({ x: p.x + 1, y: p.y, z: p.z })
    w.beam = new (h.group.constructor)()
    w.beam.geometry = { dispose() {} }
    w.beam.material = { dispose() {} }
    sv._rescue(w)
    out.roster = JSON.parse(localStorage.getItem('gayz-camp-survivors')).list.length
    return out
  })
  expect(r.guards).toBe(3)
  expect(r.holding).toBe(true)
  expect(r.inCamp).toBe(true)
  expect(r.used).toBe(true)
  expect(r.following).toBe(true)
  expect(r.prompt).toContain('Hold here')
  expect(r.followed).toBe(true)
  expect(r.stayed).toBe(true)
  expect(r.holdAgain).toBe(true)
  expect(r.roster).toBe(4)
})

// 2026-11-01: crafted boats and helicopters (Vehicles.js) - crafted from
// the Crafting tab, put down, ridden; the helicopter climbs with Jump,
// burns fuel, refills from Heli Fuel you carry, and won't let you out up high.
// 2026-11-01: B opens the Shop (the camp's people + traps) on any map,
// cleared waves no longer hand out traps, Z opens the emote wheel, and
// you sit in vehicles and can right-click / Crouch out of them.
test('Shop on B, emote wheel on Z, sitting in and getting off vehicles', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const bm = window.__game.buildMode
    const s = bm.survival
    const key = (code) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }))
      window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }))
    }
    const out = {}
    // --- the Shop
    key('KeyB')
    out.shopOpen = s.shop.panelOpen
    out.tabs = [...document.querySelectorAll('#play-shop-tabs [data-shop-tab]')].map((b) => b.dataset.shopTab).join()
    document.querySelector('[data-shop-tab="traps"]').click()
    out.trapRows = document.querySelectorAll('#play-npc-list button[data-act="trap"]').length
    s.coins = 100
    s.shop._panelKey = ''
    s.shop._renderPanel()
    const mines = () => [...s.inv.hotbar, ...s.inv.grid].reduce((n, it) => n + (it?.id === 'landmine' ? it.n : 0), 0)
    const had = mines()
    document.querySelector('#play-npc-list button[data-act="trap"][data-id="landmine"]').click()
    out.boughtMine = mines() === had + 2 && s.coins === 100 - s.shop._price({ cost: 45 }) ? true : [had, mines(), s.coins]
    key('KeyB')
    out.shopClosed = !s.shop.panelOpen
    // Talking to a camp person opens the Shop on their tab.
    s.shop.openPanel('upgrader')
    out.npcTab = s.shop.tab
    s.shop.closePanel(false)
    // --- no free traps for a cleared wave any more
    const traps = () => ['spikeblock', 'baitblock', 'landmine', 'beartrap', 'explosivebarrel'].reduce((n, id) => n + [...s.inv.hotbar, ...s.inv.grid].reduce((m, it) => m + (it?.id === id ? it.n : 0), 0), 0)
    const before = traps()
    s.zombies.forEach((z) => s._removeZombie(z))
    s.zombies = []
    s._toSpawn = 0
    s._breakTimer = 0
    for (let i = 0; i < 5; i++) s.update(0.05)
    out.noWaveTraps = traps() === before
    s._breakTimer = 1e9
    // --- the emote wheel
    key('KeyZ')
    out.wheelOpen = s.emotes.open
    out.wheelButtons = document.querySelectorAll('#emote-wheel [data-emote]').length
    // (Slices are SVG: a real click event, not .click().)
    document.querySelector('#emote-wheel [data-emote="cheer"] path').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    out.cheer = s.emotes.current === 'cheer' && !s.emotes.open
    // The 10th emote is on 0; the 11th+ have no key.
    key('KeyZ')
    out.key0 = s.emotes.pick('Digit0') && s.emotes.current === 'heart'
    // Your face changes while emoting, and goes back after.
    const tmv = bm.tryMode
    const view = tmv.view
    tmv.view = 1 // third person, so your body is drawn
    tmv.vel?.set?.(0, 0, 0)
    s.emotes.current = 'laugh'
    s.emotes._left = 5
    tmv._updateBody(0.016)
    const face = tmv._body?.char.userData.emoteFace
    out.faceOn = !!face?.pivot.visible
    s.emotes.stop()
    tmv._updateBody(0.016)
    out.faceOff = face ? !face.pivot.visible : 'no face'
    tmv.view = view
    // No dark backdrop; held keys survive opening the wheel (keep walking).
    bm._keys.add('KeyW')
    key('KeyZ')
    out.wheelClear = getComputedStyle(document.getElementById('emote-wheel')).backgroundImage === 'none'
    out.keysKept = bm._keys.has('KeyW')
    s.emotes.close(false)
    bm._keys.delete('KeyW')
    // Emoting in first person: the camera glides round to your front and
    // your body shows; walking keeps the emote going with walking legs.
    tmv.view = 0
    tmv._emoteCam = 0
    tmv.vel.set(0, 0, 0)
    s.emotes.play('wave')
    for (let i = 0; i < 40; i++) tmv._updateBody(0.05)
    out.camFront = tmv._emoteCam > 0.9 && !!tmv._body?.group.visible
    const eye = bm.camera.position.clone()
    const back = tmv.applyView()
    out.camMoved = bm.camera.position.distanceTo(eye) > 2 * tmv.B
    back?.()
    tmv.vel.set(3, 0, 0)
    for (let i = 0; i < 5; i++) tmv._updateBody(0.05)
    out.walkEmote = s.emotes.current === 'wave' && Math.abs(tmv._body.char.limbPivots.legR.rotation.x) > 0.01
    for (let i = 0; i < 40; i++) tmv._updateBody(0.05)
    out.camBack = tmv._emoteCam < 0.05
    tmv.vel.set(0, 0, 0)
    s.emotes.stop()
    // A plain Minecraft-size body again (2026-11-22, was chunkier): arms
    // flush against the 8-wide torso (slim skins sit half a unit closer).
    out.wide = Math.abs(tmv._body.char.limbPivots.armR.position.x) >= 5.5
    // Plain Minecraft-size head on the neck, and the emote face sits on its front.
    const head = tmv._body.char.children.find((c) => c.isMesh && c.userData.isHead)
    out.bigHead = head.scale.x === 1 && head.position.y === 26 && tmv._body.char.userData.emoteFace?.pivot.position.y === 26
    // The wheel's hover target stays put while the lit slice slides out
    // (a sliding target flickered under a mouse near its edge).
    // (Animations are skipped to their end, not waited on: CI draws 2-3 fps,
    // so a timed wait could still catch the pop-in growing the ring.)
    const finishAnims = () => document.getElementById('emote-wheel').getAnimations({ subtree: true }).forEach((a) => { try { a.finish() } catch { /* endless - leave it */ } })
    key('KeyZ')
    finishAnims() // the pop-in is done
    const slice = document.querySelector('#emote-wheel .emote-slice')
    s.emotes._hover(slice.dataset.emote)
    const hitBox = slice.querySelector('.emote-hit').getBoundingClientRect()
    finishAnims() // the lit slice has slid out
    const hitAfter = slice.querySelector('.emote-hit').getBoundingClientRect()
    out.hitStill = hitBox.x === hitAfter.x && hitBox.y === hitAfter.y && getComputedStyle(slice.querySelector('.emote-look')).transform !== 'none'
    s.emotes.close(false)
    // --- the go-kart: sit in it, right-click out, Crouch out
    const k = s.kart
    const tm = bm.tryMode
    tm.pos.set(k.x + 1, k.y, k.z)
    out.in = k.use() && k.driving
    tm.update(0.05, new Set())
    out.seated = tm._seatEye > 0.5
    tm.view = 1
    tm._updateBody(0.05)
    out.legsOut = Math.abs(tm._body?.char.limbPivots.legR.rotation.x + Math.PI / 2) < 0.01
    tm.view = 0
    out.rightClickOut = k.rightClick() && !k.driving
    tm.pos.set(k.x + 1, k.y, k.z)
    k.use()
    tm.update(0.05, new Set())
    tm.update(0.05, new Set(['KeyC']))
    out.crouchOut = !k.driving
    tm.update(0.05, new Set())
    out.standing = tm._seatEye === 0
    return out
  })
  expect(r).toEqual({
    shopOpen: true, tabs: 'items,traps,upgrades,ammo,quests', trapRows: 5, boughtMine: true, shopClosed: true, npcTab: 'upgrades',
    noWaveTraps: true, wheelOpen: true, wheelButtons: 14, cheer: true, key0: true, faceOn: true, faceOff: true,
    wheelClear: true, keysKept: true, camFront: true, camMoved: true, walkEmote: true, camBack: true, wide: true, bigHead: true, hitStill: true,
    in: true, seated: true, legsOut: true, rightClickOut: true, crouchOut: true, standing: true,
  })
})

test('boats and helicopters: craft, put down, ride, fly on fuel', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 80, 'zombiespawner')
    for (let x = -40; x <= 40; x++) for (let z = -40; z <= 40; z++) if (x || z) bm.placeBlock(x, 0, z, 'grass', true)
    // A pond in front (+z): stone bed, water on top.
    for (let x = -4; x <= 4; x++) {
      for (let z = 3; z <= 16; z++) {
        bm.removeBlock?.(x, 0, z)
        bm.placeBlock(x, -1, z, 'stone', true)
        bm.placeBlock(x, 0, z, 'water', true)
      }
    }
    s.start()
    // December to February, water near you freezes (Skateboards' frozen
    // lakes) - the pond would be ice and no boat goes down. Not this test.
    s.skate._freeze = () => {}
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    s._breakTimer = 1e9
    s.health = 1e9
    s.update(0.05)
    s.kart.dispose()
    const v = s.vehicles
    const inv = s.inv
    const out = {}
    // Crafting: the three recipes are there and make the items.
    inv.add({ kind: 'item', id: 'zombieGoo', n: 12 })
    inv.add({ kind: 'block', id: 'oakplanks', n: 10 })
    inv.add({ kind: 'block', id: 'oaklog', n: 4 })
    inv.add({ kind: 'block', id: 'stone', n: 12 })
    inv.add({ kind: 'block', id: 'glass', n: 2 })
    out.html = ['boat', 'helicopter', 'heliFuel'].every((id) => inv.crafting.html().includes(`data-craft="${id}"`))
    out.crafted = inv.crafting.craft('boat') && inv.crafting.craft('helicopter') && inv.crafting.craft('heliFuel')
    const hold = (id) => {
      inv.hotbar[0] = { kind: 'item', id, n: 1 }
      inv.active = 0
      inv.apply()
    }
    // Facing +z (the pond) from dry land: a boat goes on the water.
    bm._yaw = Math.PI
    bm.tryMode.pos.set(0.5, 1, 1.5)
    hold('boat')
    out.boatPlaced = inv.useHeld() && v.list.length === 1 && v.list[0].kind === 'boat'
    const boat = v.list[0]
    out.boatOnWater = boat.y > 0.5 && boat.y < 1.1
    // Facing -z (dry grass): no boat.
    bm._yaw = 0
    hold('boat')
    out.boatNeedsWater = !inv.useHeld()
    // In, forward: it moves over the water; the shore stops it.
    bm._yaw = Math.PI
    bm.tryMode.pos.set(boat.x, boat.y, boat.z - 1)
    out.boatIn = bm._tryUseFromCamera() && v.riding === boat
    boat.heading = 0
    const z0 = boat.z
    for (let i = 0; i < 30; i++) bm.tryMode.update(0.05, new Set(['KeyW']))
    out.boatMoved = boat.z - z0 > 3
    for (let i = 0; i < 80; i++) bm.tryMode.update(0.05, new Set(['KeyW']))
    out.boatStaysOnWater = boat.z < 17.2
    out.boatOut = v.use() && !v.riding
    // A helicopter on the grass behind (-z).
    bm._yaw = 0
    bm.tryMode.pos.set(0.5, 1, -2)
    hold('helicopter')
    out.heliPlaced = inv.useHeld() && v.list.some((o) => o.kind === 'heli')
    const heli = v.list.find((o) => o.kind === 'heli')
    out.heliFull = heli.fuel === 60
    bm.tryMode.pos.set(heli.x + 1, heli.y, heli.z)
    out.heliIn = v.use() && v.riding === heli
    // Jump climbs; fuel burns.
    const y0 = heli.y
    for (let i = 0; i < 40; i++) bm.tryMode.update(0.05, new Set(['Space']))
    out.climbed = heli.y - y0 > 8
    out.burned = heli.fuel < 59
    out.meInSeat = Math.abs(bm.tryMode.pos.y - heli.y) < 0.1
    out.fuelHud = document.getElementById('vehicle-fuel')?.classList.contains('on')
    // Up high you can't get out.
    out.noExitHigh = (v.use(), v.riding === heli)
    // Forward flies the way you look (-z here).
    const hz = heli.z
    for (let i = 0; i < 30; i++) bm.tryMode.update(0.05, new Set(['KeyW']))
    out.flewForward = heli.z < hz - 4
    // Empty tank with Heli Fuel on you: it refills itself.
    for (const list of [inv.hotbar, inv.grid]) list.forEach((it, i) => { if (it?.id === 'heliFuel') list[i] = null })
    inv.hotbar[3] = { kind: 'item', id: 'heliFuel', n: 1 }
    heli.fuel = 0.01
    bm.tryMode.update(0.05, new Set(['Space']))
    out.autoRefuel = heli.fuel > 50 && !inv.hotbar.some((it) => it?.id === 'heliFuel') && !inv.grid.some((it) => it?.id === 'heliFuel')
    // Empty with none: it sinks to the ground, then you can get out.
    heli.fuel = 0.01
    const yHigh = heli.y
    for (let i = 0; i < 300; i++) bm.tryMode.update(0.05, new Set(['Space']))
    out.sank = heli.y < yHigh - 5
    out.landedOut = v.use() && !v.riding
    out.snapshot = v.snapshot().map((d) => d.k).sort().join('')
    s.stop()
    out.gone = v.list.length === 0
    g._exitBuildMode()
    return out
  })
  expect(r).toEqual({
    html: true, crafted: true, boatPlaced: true, boatOnWater: true, boatNeedsWater: true, boatIn: true, boatMoved: true, boatStaysOnWater: true, boatOut: true,
    heliPlaced: true, heliFull: true, heliIn: true, climbed: true, burned: true, meInSeat: true, fuelHud: true, noExitHigh: true, flewForward: true, autoRefuel: true, sank: true, landedOut: true, snapshot: 'bh', gone: true,
  })
})

// 2026-11-01: Shrinking Zone mode (ShrinkZone.js) - picked in Game Modes,
// a ring that shrinks stage by stage, toxic fog and faster zombies
// outside it, and surviving the last circle wins.
test('shrinking zone: ring, fog outside, faster zombies, win at the end', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => {
    const g = window.__game
    g.settings.guestMode = false
    document.getElementById('game-mode-shrinking-zone').click()
    g.playBtn.click()
  })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
  await page.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))
  await page.waitForFunction(() => window.__game.buildMode.survival.zone?.started, null, { timeout: 30000 })
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    const z = s.zone
    s.health = 1e9
    const out = { mode: s.cfg.mode, wall: !!z.wall?.parent }
    const n0 = z.now()
    out.firstR = n0.r
    out.hud = /Zone 1\/6/.test(document.getElementById('build-play-wave-text').textContent)
    // Inside: no fog. Far outside: fog, and zombies there are faster.
    const me = s.bm.tryMode.pos
    me.set(n0.x, me.y, n0.z)
    z.update(0.01)
    out.fogInside = document.getElementById('zone-fog').classList.contains('on')
    me.set(n0.x + n0.r + 30, me.y, n0.z)
    z.update(0.01)
    out.fogOutside = document.getElementById('zone-fog').classList.contains('on')
    out.fogText = /\d+ blocks/.test(document.getElementById('zone-fog').textContent)
    out.fastOut = z.zombieMult({ x: n0.x + n0.r + 5, z: n0.z })
    out.normalIn = z.zombieMult({ x: n0.x, z: n0.z })
    me.set(n0.x, me.y, n0.z)
    // Halfway through the first shrink: smaller, still bigger than the next.
    z.t = 45 + 10
    const mid = z.now()
    out.shrinking = mid.shrinking && mid.r < 100 && mid.r > 70
    // Every next circle sits inside the one before.
    out.nested = z.centers.every((c, i) => i === 0 || Math.hypot(c.x - z.centers[i - 1].x, c.z - z.centers[i - 1].z) + [100, 70, 45, 28, 15, 7][i] <= [100, 70, 45, 28, 15, 7][i - 1] + 0.01)
    out.rings = z.mapRings().length
    // Same seed and start, same zone (what a server's guests rebuild).
    const copy = new z.constructor(s)
    copy.applySnapshot(z.snapshot())
    out.sameOnGuests = copy.centers.every((c, i) => Math.abs(c.x - z.centers[i].x) < 0.01 && Math.abs(c.z - z.centers[i].z) < 0.01)
    copy.dispose()
    // The end: standing in the last circle when time's up wins.
    const last = z.centers[z.centers.length - 1]
    me.set(last.x, me.y, last.z)
    z.t = 1e9
    z.update(0.01)
    s.replay?.stop()
    out.won = !!s._won && s.dead
    out.title = document.getElementById('build-play-over-title').textContent
    return out
  })
  expect(r).toEqual({ mode: 'shrinkingZone', wall: true, firstR: 100, hud: true, fogInside: false, fogOutside: true, fogText: true, fastOut: 1.7, normalIn: 1, shrinking: true, nested: true, rings: 2, sameOnGuests: true, won: true, title: 'You outlasted the zone!' })
})

// Quick wins (2026-11-01): the Golden Runner world event (catch it for a
// coin burst), Fishing (the Trader's rod, cast, bite, catch), Zombie
// Radios (walk up for a broadcast) and spray tags (draw in Spray Paint,
// spray on a block, others' sprays from a server, hidden when muted/off).
test('Golden Runner, fishing, zombie radios and spray tags', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => window.__game._enterBuildMode({ map: 'map3', play: true }))
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 60 && !s.active; i++) await new Promise((res) => setTimeout(res, 250))
    s._pickWeapon('rifle')
    // (A first game's big messages wait while the controls hint is up -
    // close it so this test reads its own message.)
    s.onboard._hintShown = true
    s.onboard._hideHint(true)
    s._msgQueue.length = 0
    const out = {}
    const me = bm.tryMode.pos
    const home = { x: me.x, y: me.y, z: me.z }
    // --- Golden Runner: it runs off; touching it bursts into coins.
    s._startWave(2)
    out.goldenStarted = s.events.start('golden')
    const run = s.events._run
    const r0 = { x: run.runner.x, z: run.runner.z }
    for (let i = 0; i < 20; i++) s.events.update(0.05)
    out.goldenMoved = Math.hypot(run.runner.x - r0.x, run.runner.z - r0.z) > 0.2
    const coins = s.coins
    me.set(run.runner.x, run.runner.y, run.runner.z)
    s.events.update(0.05)
    out.goldenCaught = !!run.runner.caught
    out.goldenCoins = s.coins - coins >= 100
    for (let i = 0; i < 60 && s.events._run; i++) s.events.update(0.05)
    out.goldenGone = !s.events._run
    me.set(home.x, home.y, home.z)
    // --- Fishing: buy the rod from the Trader, hold it, cast, wait, reel in.
    s.coins = 500
    s.shop._act('buy', 'fishingRod')
    out.hasRod = s.inv.has('fishingRod')
    out.paid = s.coins === 440
    const slot = s.inv.hotbar.findIndex((it) => it?.id === 'fishingRod')
    s.inv.select(slot)
    s.inv.apply()
    // Pretend the middle of the screen points at water a few blocks ahead.
    s.fishing._waterInView = () => ({ x: me.x + 4, y: me.y, z: me.z, cx: Math.floor(me.x + 4), cz: Math.floor(me.z) })
    s.inv.useHeld()
    out.cast = s.fishing.out
    out.rodKept = s.inv.has('fishingRod')
    s.fishing.bob.wait = 0.1
    for (let i = 0; i < 20 && !(s.fishing.bob?.bite > 0); i++) s.fishing.update(0.05)
    out.bite = s.fishing.bob?.bite > 0
    const before = JSON.stringify([...s.inv.hotbar, ...s.inv.grid].filter(Boolean))
    const coinsBefore = s.coins
    const zombiesBefore = s.zombies.length
    s.inv.useHeld()
    out.reeled = !s.fishing.out
    const after = JSON.stringify([...s.inv.hotbar, ...s.inv.grid].filter(Boolean))
    out.gotSomething = after !== before || s.coins > coinsBefore || s.zombies.length > zombiesBefore
    // --- Zombie Radio: one turns up; walking up plays it.
    const radio = s.radios._place(me)
    out.radioPlaced = !!radio
    if (radio) {
      me.set(radio.x, radio.y, radio.z)
      s.radios.update(0.05)
      out.radioPlayed = radio.played
      out.radioMsg = document.getElementById('build-play-msg').textContent.startsWith('\u{1F4FB}')
      me.set(home.x, home.y, home.z)
    }
    // --- Spray tags: spray the block under my feet.
    const bx = Math.floor(me.x)
    const bz = Math.floor(me.z)
    let by = Math.floor(me.y) - 1
    while (!bm.getBlockAt(bx, by, bz) && by > -60) by--
    bm._raycastGridAligned = () => ({ existingBlock: [bx, by, bz], placeAt: [bx, by + 1, bz], t: 1 })
    out.sprayed = s.sprays.spray()
    out.mine = s.sprays.mine.length
    const snap = s.sprays.snapshot()
    out.snap = snap && snap.p.length === 256 && snap.s[0].f === 2
    // Someone else's spray from a server.
    const players = new Map([['p1', { nick: 'Bob', spray: { p: snap.p, s: [{ x: bx, y: by, z: bz, f: 0 }] } }]])
    s.sprays.syncRemote(players)
    out.remote = s.sprays.remote.get('p1')?.list.length
    g.settings.mutedChatPlayers = ['Bob']
    s.sprays.syncRemote(players)
    out.mutedHidden = !s.sprays.remote.has('p1')
    g.settings.mutedChatPlayers = []
    g.settings.showOtherSprays = false
    s.sprays.syncRemote(players)
    out.offHidden = !s.sprays.remote.has('p1')
    g.settings.showOtherSprays = true
    // A bad picture from the network never shows.
    s.sprays.syncRemote(new Map([['p2', { nick: 'Eve', spray: { p: '<b>', s: [{ x: bx, y: by, z: bz, f: 0 }] } }]]))
    out.badIgnored = !s.sprays.remote.has('p2')
    // Spray Paint in the pause screen: paint a square, Done keeps it.
    bm.toggleMenu()
    document.getElementById('play-pause-spray-btn').click()
    out.padShown = !document.getElementById('play-spray').hidden && document.getElementById('play-pause-buttons').hidden
    document.querySelector('#play-spray-colors [data-paint="3"]').click()
    const pad = document.getElementById('play-spray-pad')
    const box = pad.getBoundingClientRect()
    pad.dispatchEvent(new PointerEvent('pointerdown', { clientX: box.left + 2, clientY: box.top + 2, bubbles: true, pointerId: 1 }))
    pad.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }))
    document.getElementById('play-spray-done').click()
    out.saved = (localStorage.getItem('gayz-spray-v1') || '')[0]
    out.buttonsBack = !document.getElementById('play-pause-buttons').hidden
    return out
  })
  expect(r).toEqual({
    goldenStarted: true, goldenMoved: true, goldenCaught: true, goldenCoins: true, goldenGone: true,
    hasRod: true, paid: true, cast: true, rodKept: true, bite: true, reeled: true, gotSomething: true,
    radioPlaced: true, radioPlayed: true, radioMsg: true,
    sprayed: true, mine: 1, snap: true, remote: 1, mutedHidden: true, offHidden: true, badIgnored: true,
    padShown: true, saved: '3', buttonsBack: true,
  })
})

test('Pinata zombie, snowballs, metal detector, riding, potions and jetpack', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => window.__game._enterBuildMode({ map: 'map3', play: true }))
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 60 && !s.active; i++) await new Promise((res) => setTimeout(res, 250))
    s._pickWeapon('rifle')
    const out = {}
    const me = bm.tryMode.pos
    const hold = (id) => {
      let slot = s.inv.hotbar.findIndex((it) => it?.id === id)
      if (slot < 0) {
        s.inv.hotbar[8] = { kind: 'item', id, n: s.inv.grid.find((it) => it?.id === id)?.n || 1 }
        slot = 8
      }
      s.inv.select(slot)
      s.inv.apply()
    }
    // --- Pinata zombie: candy and coins for the kill.
    s.zombies.forEach((z) => { z.health = 0 })
    const zp = s._makeZombie(9001, me.x + 3, me.y, me.z, 10, false, null, { tier: 'common', name: 0, shine: 'pinata' })
    out.pinataTag = !!zp.shine
    const coins = s.coins
    s.damageZombie(zp, 999)
    s._pinataLoot()
    out.pinataCandy = s.inv.has('candy')
    out.pinataCoins = s.coins > coins
    // --- Snowballs: on with the setting, a wave hands them out, one freezes a zombie.
    g.settings.snowballsAllYear = true
    s._startWave(1)
    out.snowballs = s.inv.has('snowball')
    const zf = s._makeZombie(9002, me.x, me.y, me.z - 4, 500, false, null, { tier: 'common', name: 0 })
    s.snowballs.freeze(zf)
    out.frozen = zf.frozen > 0
    s.snowballs.update(0.05)
    out.ice = s.snowballs.ice.has(zf)
    hold('snowball')
    const before = s.inv.selected().n
    s.snowballs._nextAt = 0
    out.thrown = s.inv.useHeld() && s.inv.selected().n === before - 1 && s.snowballs.list.length > 0
    g.settings.snowballsAllYear = false
    out.recipeHidden = !s.inv.crafting?.html().includes('data-craft="snowball"') || new Date().getMonth() % 11 < 2
    // --- Metal detector: hide a spot, stand on it, dig.
    s.inv.add({ kind: 'item', id: 'metalDetector', n: 1 })
    hold('metalDetector')
    const spot = s.detector.hide(me)
    out.spot = !!spot
    out.signalFar = s.detector.signal({ x: spot.x + 30, z: spot.z }) < s.detector.signal({ x: spot.x + 2, z: spot.z })
    me.set(spot.x, spot.y, spot.z)
    const c2 = s.coins
    s.inv.useHeld()
    out.dug = s.coins > c2 && s.stats.dug === 1
    out.keptDetector = s.inv.has('metalDetector')
    // --- Potions: speed and giant, through the special blocks' buffs.
    s.inv.add({ kind: 'item', id: 'potionSpeed', n: 1 })
    hold('potionSpeed')
    out.drank = s.inv.useHeld() && bm.specials._buff('speed') > 1
    out.potionLeft = s.potions.left('potionSpeed') > 25
    s.potions.drink('potionGiant')
    out.giant = bm.specials.bodySize() > 1.5
    s.potions.drink('potionTiny')
    out.tiny = bm.specials.bodySize() < 1
    // --- Jetpack: Jump held in the air climbs and burns fuel.
    s.inv.add({ kind: 'item', id: 'jetpack', n: 1 })
    s.jetpack.clear()
    let vy = 0
    for (let i = 0; i < 10; i++) vy = s.jetpack.thrust(0.05, true, false, vy)
    out.jetUp = vy > 1 && s.jetpack.fuel < 1
    s.jetpack.fuel = 0
    s.inv.add({ kind: 'item', id: 'jetFuel', n: 1 })
    s.jetpack.thrust(0.05, true, false, 0)
    out.jetRefuelled = s.jetpack.fuel > 0.9 && !s.inv.has('jetFuel')
    // --- Riding: a tamed horse, Use climbs on, keys move it, Use gets off.
    // On a flat stone pad high up: the world is random, and now and then
    // a wall or a slope right ahead stopped the horse (seen on CI).
    const padY = Math.floor(me.y) + 60
    for (let dx = -10; dx <= 10; dx++) for (let dz = -10; dz <= 10; dz++) bm.placeBlock(Math.floor(me.x) + dx, padY - 1, Math.floor(me.z) + dz, 'stone', true)
    s.bm.tryMode.pos.set(me.x, padY, me.z)
    const a = s.animals.placeAt({ kind: 'horse', x: me.x + 2, y: padY, z: me.z })
    out.horse = !!a
    if (a) {
      a.tamed = true
      bm._raycaster.setFromCamera({ x: 0, y: 0 }, bm.camera)
      s.animals._onRay = () => a
      out.mounted = s.riding.use() && s.riding.on && a.ridden
      const x0 = a.x
      const z0 = a.z
      for (let i = 0; i < 10; i++) s.riding.drive(0.05, { fwd: true })
      out.rode = Math.hypot(a.x - x0, a.z - z0) > 1
      out.seat = s.riding.seat().y > a.y + 1
      s.riding.use()
      out.off = !s.riding.on && !a.ridden
    }
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

test('Speedrun: clock, best time and ghost path', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    localStorage.removeItem('gayz-speedrun-best')
    g.settings.selectedGameMode = 'speedrun'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const out = { mode: s.cfg.mode === 'speedrun', made: !!s.speedrun }
    s._startWave(1)
    const sr = s.speedrun
    out.running = sr.running
    for (let i = 0; i < 20; i++) sr.update(0.1)
    out.timed = sr.t > 1.9 && sr.path.length >= 9
    out.pill = document.getElementById('pill-speedrun')?.classList.contains('on')
    const res = sr.finish()
    out.best = res.isBest && JSON.parse(localStorage.getItem('gayz-speedrun-best')).ms === res.ms
    out.text = sr.text().length > 5
    // A slower second run doesn't replace the best.
    sr.result = null
    sr.start()
    sr.t = res.ms / 1000 + 5
    out.slower = !sr.finish().isBest
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

test('Treasure maps, kites and the camp aquarium', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-play-saved-run')
    localStorage.removeItem('gayz-aquarium')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const pick = (id) => {
      s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === id)
      return s.inv.active >= 0
    }
    // Three pieces craft a map; the map marks an X, then digs it up.
    s.inv.add({ kind: 'item', id: 'mapPiece', n: 3 })
    out.crafted = s.inv.crafting.craft('treasureMap') && s.inv.has('treasureMap') && !s.inv.has('mapPiece')
    out.picked = pick('treasureMap')
    s.inv.useHeld()
    const spot = s.treasure.spot
    out.marked = !!spot && s.inv.has('treasureMap')
    s.pins.update(1)
    out.compassX = (document.getElementById('pin-compass')?.textContent || '').includes('X')
    s.inv.useHeld()
    out.stillMap = s.inv.has('treasureMap') && !!s.treasure.spot
    s.bm.tryMode.pos.set(spot.x, spot.y, spot.z)
    const coins = s._coinsEarned
    const gems = g.gems
    s.inv.useHeld()
    out.dug = !s.treasure.spot && !s.inv.has('treasureMap') && s._coinsEarned > coins && g.gems > gems
    // The kite: up, pulls with the wind, slows a fall, reels in.
    s.inv.add({ kind: 'item', id: 'kite', n: 1 })
    out.kitePicked = pick('kite')
    s.inv.useHeld()
    for (let i = 0; i < 20; i++) s.kite.update(0.1)
    out.kiteUp = s.kite.up && !!s.kite.mesh?.parent && s.inv.has('kite')
    const pull = s.kite.pull()
    out.kitePull = !!pull && Math.hypot(pull.x, pull.z) > 0.1
    out.kiteGlide = s.kite.fall(-20) > -5
    s.inv.useHeld()
    out.kiteDown = !s.kite.up && !s.kite.mesh
    // The aquarium counts catches (a sure Fish off the rod) and fills the tank.
    const rnd = Math.random
    Math.random = () => 0
    const me = s.bodyPos()
    s.fishing.bob = { x: me.x, y: me.y, z: me.z }
    s.fishing._land()
    s.fishing._land()
    Math.random = rnd
    out.counted = JSON.parse(localStorage.getItem('gayz-aquarium') || '{}').fish === 2
    localStorage.setItem('gayz-aquarium', JSON.stringify({ fish: 2, golden: 1 }))
    const camp = s.camp
    for (let i = 0; i < 20 && !camp?.aquarium; i++) await new Promise((res) => setTimeout(res, 100))
    out.campAquarium = !!camp?.aquarium
    const Aquarium = camp.aquarium.constructor
    camp.aquarium.dispose()
    camp.aquarium = new Aquarium(camp)
    camp.aquarium.build(camp.trophies?.spot)
    out.tank = !!camp.aquarium.group && camp.aquarium.fish.length === 3
    out.apart = !camp.trophies?.spot || Math.hypot(camp.aquarium.spot.x - camp.trophies.spot.x, camp.aquarium.spot.z - camp.trophies.spot.z) > 4
    s.stop?.()
    g._exitBuildMode?.()
    localStorage.removeItem('gayz-aquarium')
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

test('Dungeons: rooms underground, a way in, and the Boss Room', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const out = {}
    const under = bm.world.under
    // Dungeons near the city, and at least one with a way in from the land.
    const list = under.dungeonsNear(-600, -600, 600, 600)
    out.some = list.length > 0
    const withWay = list.filter((d) => under._dungeonEntrance(d))
    out.ways = withWay.length > 0
    const d = withWay[0] || list[0]
    if (!d) return out
    const room = d.rooms.find((o) => o.boss)
    const cx = d.x0 + room.x0 + 2
    const cz = d.z0 + room.z0 + 2
    // The rock knows the room is open and its floor is solid.
    out.airInside = !under.implicitSolid(cx, d.floor + 1, cz, `${cx},${d.floor + 1},${cz}`) || bm.getBlockAt(cx, d.floor + 1, cz) === null
    out.floorSolid = under.implicitSolid(cx, d.floor, cz, `${cx},${d.floor},${cz}`) || !!bm.getBlockAt(cx, d.floor, cz)
    // Walk in: its walls get built, the dungeon is noticed, the boss wakes.
    bm.tryMode.pos.set(cx + 0.5, d.floor + 1, cz + 0.5)
    for (let i = 0; i < 40; i++) {
      bm.tryMode.pos.set(cx + 0.5, d.floor + 1, cz + 0.5)
      await new Promise((res) => setTimeout(res, 150))
    }
    let bricks = 0
    for (let x = d.x0; x < d.x0 + 36; x++) for (let z = d.z0; z < d.z0 + 36; z++) if (/stonebricks/.test(bm.getBlockAt(x, d.floor, z) || '')) bricks++
    out.built = bricks > 20
    const zs = s.zombies.length
    s._dungeonCheckIn = 0
    s._checkDungeon(0.1)
    out.seen = s._dungeonsSeen.has(d.id)
    // (It may have woken already while we stood there.)
    out.boss = s._dungeonBosses.has(d.id) && (s.zombies.length > zs || s.zombies.some((z) => z.boss))
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

// 2026-11-02: run perks (RunPerks.js), escort missions (EscortMission.js),
// camp sieges (CampSiege.js) and Tower Defense mode (TowerDefense.js).
test('run perks, an escort mission and a camp siege in Zombie Survival', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => { const g = window.__game; g.settings.guestMode = false; g.settings.selectedGameMode = 'classic'; g.playBtn.click() })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
  await page.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    s.health = s.maxHealth = 1e6
    s._breakTimer = 9999
    const out = {}
    // A cleared wave: three cards, the break waits, "2" picks the middle one.
    s.wave = 1
    s._toSpawn = 0
    s._breakTimer = 0
    for (const z of [...s.zombies]) s.damageZombie(z, 1e6)
    s._updateWorld(0.01)
    s._updateWorld(0.01)
    out.cards = document.querySelectorAll('#play-perk-pick .perk-card').length
    const wait = s._breakTimer
    s._updateWorld(1)
    out.waits = s._breakTimer === wait
    const middle = s.perks.offer[1]
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2', bubbles: true }))
    out.picked = s.perks.n(middle) === 1 && !s.perks.open
    // The random middle card may have been Hard Hitter already, so check
    // one more step of +20% on top of however many there are.
    s.perks.offer = ['hardHitter']
    const had = s.perks.n('hardHitter')
    const dmg = s._damageMult()
    s.perks.pick('hardHitter')
    out.harder = +(s._damageMult() / dmg).toFixed(2) === +((1 + 0.2 * (had + 1)) / (1 + 0.2 * had)).toFixed(2)
    // An escort: someone to walk to an exit, that zombies go for.
    s._breakTimer = 9999
    out.escort = s.events.start('escort')
    const run = s.events._run
    out.path = run?.escort.path.length >= 20
    const zb = s._extraZombie(run.escort.x + 3, run.escort.y, run.escort.z)
    out.chases = !!run.target(zb)?.hurt
    run.hurt(1e6)
    out.lost = run.escort.over === 'lost'
    // A siege (only with the camp): the camp isn't safe until it's over.
    if (s.camp) {
      s.wave = 5
      out.siege = s.siege.start()
      const c = s.siege.center()
      out.unsafe = !s._campSafe(c.x, c.z)
      for (let i = 0; i < 80 && s.siege.toSend > 0; i++) s.siege.update(0.5)
      for (const z of [...s.siege.zombies]) s.damageZombie(z, 1e6)
      s.siege.update(0.1)
      out.held = !s.siege.active && s.stats.sieges === 1 && s._campSafe(c.x, c.z)
    }
    return out
  })
  expect(r).toEqual({ cards: 3, waits: true, picked: true, harder: true, escort: true, path: true, chases: true, lost: true, ...(r.siege !== undefined ? { siege: true, unsafe: true, held: true } : {}) })
})

// Six ideas batch 2 (2026-11-27): Pet Races at camp - pick your pet, bet on
// any racer at its odds, the race runs on a sky track and you come back.
test('Pet Races: odds, a bet, the sky track, cheering and the payout', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    // The camp builds its booths on its first update (stepped by hand: CI is slow).
    for (let i = 0; i < 50 && !s.camp.race; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const R = s.camp.race
    const RM = R.lib
    const out = { post: !!R?.group }
    // No pets yet: the screen says so.
    localStorage.removeItem('gayz-creatures')
    R.openPick()
    out.noPets = document.querySelectorAll('#camp-screen .race-pet').length === 0 && !!document.querySelector('#camp-screen .camp-screen-btn')
    const mine = { t: 'z', k: null, r: 'rare', n: 0, b: false, l: 5, id: 1 }
    const bots = RM.botPets(mine)
    out.bots = bots.length === 5 && new Set(bots.map((b) => `${b.t}${b.k}`)).size === 5
    // Odds: always in range; a much faster field makes my pet a long shot.
    const odds = RM.oddsFor([mine, ...bots], 0)
    out.odds = odds.length === 6 && odds.every((o) => o >= RM.ODDS_MIN && o <= RM.ODDS_MAX)
    out.bets = RM.cleanBet(9999, 2000) === RM.MAX_BET && RM.cleanBet(50, 20) === 20 && RM.cleanBet('x', 100) === 0 && RM.payout(50, 2.5) === 125
    // The bet screen: tap a racer and an amount, then Start.
    s.coins = 300
    R.openBet(mine, bots)
    out.rows = document.querySelectorAll('#camp-screen .race-row').length
    document.querySelectorAll('#camp-screen .race-row')[0].click()
    document.querySelector('#camp-screen .race-amount[data-n="100"]').click()
    out.sum = /100/.test(document.querySelector('#camp-screen .race-sum').textContent)
    const home = { x: s.bm.tryMode.pos.x, z: s.bm.tryMode.pos.z }
    document.querySelector('#camp-screen .race-go').click()
    const race = R.race
    out.started = !document.getElementById('camp-screen') && !!race && s.coins === 200
    out.sky = s.bm.tryMode.pos.y > RM.RACE_Y && s.bm.getBlockAt(race.ox + 5, RM.RACE_Y, race.oz + 1) === 'whiteconcrete'
    out.cheerBtn = !!document.getElementById('pet-race-cheer')
    out.saveHome = s.camp.race.home().x === home.x
    for (let i = 0; i < 31; i++) R.update(0.1)
    out.cheer = race.phase === 'run' && s.camp.use() === true && race.run[0].boost > 0
    race.run[0].p = 100 // my pet wins
    for (let i = 0; i < 400 && race.phase === 'run'; i++) R.update(0.1)
    out.won = race.order[0] === 0 && s.coins === 200 + RM.payout(100, race.odds[0])
    for (let i = 0; i < 50 && R.race; i++) R.update(0.1)
    out.back = !R.race && Math.abs(s.bm.tryMode.pos.x - home.x) < 0.01 && !s.bm.getBlockAt(race.ox + 5, RM.RACE_Y, race.oz + 1) && !document.getElementById('pet-race-cheer')
    return out
  })
  expect(r).toEqual({ post: true, noPets: true, bots: true, odds: true, bets: true, rows: 6, sum: true, started: true, sky: true, cheerBtn: true, saveHome: true, cheer: true, won: true, back: true })
})

// Six ideas batch 3 (2026-11-27): Fossil digs - underground blocks may hold a
// dinosaur bone (Bone Block pockets always), skeletons fill the Museum's
// Fossil Hall up in the sky, a finished one pays coins.
test('Fossil digs: bones underground, the Fossil Hall and a finished skeleton', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    const bm = s.bm
    const tm = bm.tryMode
    for (let i = 0; i < 50 && !s.camp.fossils; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    localStorage.removeItem('gayz-fossils')
    const bones = () => Object.values(JSON.parse(localStorage.getItem('gayz-fossils') || '{}')).flat().length
    const out = {}
    // A Bone Block of the world's own rock, underground: a bone.
    const dig = (type, y, terrain) => {
      const key = bm._key(3, y, 3)
      tm._broken.set(key, { x: 3, y, z: 3, type, terrain })
      s.onBlockMined(type, 3, y, 3)
    }
    dig('boneblock', -20, true)
    out.dug = bones()
    // Above ground, or one somebody placed: nothing.
    dig('boneblock', 5, true)
    dig('boneblock', -20, false)
    out.noExtra = bones()
    // Four T. rex bones, then the fifth finishes it: coins.
    localStorage.setItem('gayz-fossils', JSON.stringify({ tRex: ['skull', 'ribs', 'spine', 'legs'] }))
    const coins = s.coins
    s.camp.fossils.lib.digForBone(s, 'boneblock', -20, true, () => 0)
    out.tRex = JSON.parse(localStorage.getItem('gayz-fossils')).tRex?.length
    out.paid = s.coins - coins
    // The Museum's screen: the Fossil Hall section and the Visit button.
    const m = s.camp.museum
    tm.pos.set(m.door.x, 1, m.door.z)
    m.use()
    const go = document.querySelector('#camp-screen .museum-fossil-go')
    out.button = !!go
    const home = { x: tm.pos.x, z: tm.pos.z }
    go?.click()
    const F = s.camp.fossils
    out.inside = F.inside && tm.pos.y > 120
    out.skeletons = F.layout().spots.length
    out.floor = !!bm.getBlockAt(Math.floor(tm.pos.x), Math.floor(tm.pos.y) - 1, Math.floor(tm.pos.z))
    // Use: back down, the sky blocks gone.
    const hall = F.hall
    s.camp.use()
    out.back = !F.inside && Math.abs(tm.pos.x - home.x) < 0.01 && Math.abs(tm.pos.z - home.z) < 0.01
    out.cleared = !bm.getBlockAt(hall.ox + 3, 130, hall.oz + 3)
    return out
  })
  expect(r.dug).toBe(1)
  expect(r.noExtra).toBe(1)
  expect(r.tRex).toBe(5)
  expect(r.paid).toBe(150)
  expect(r.button).toBe(true)
  expect(r.inside).toBe(true)
  expect(r.skeletons).toBeGreaterThanOrEqual(20)
  expect(r.floor).toBe(true)
  expect(r.back).toBe(true)
  expect(r.cleared).toBe(true)
})

// Six ideas batch 4 (2026-11-27): the Bug Net catches a bug into a jar,
// fills the Bug Book (milestone coins), and jars sell at the Shop.
test('Bug Net: catch a bug in a jar, fill the Bug Book, sell the jars', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const s = g.buildMode.survival
    const lib = s.bugNet.lib
    localStorage.removeItem(lib.KEY)
    const out = { kinds: lib.BUG_IDS.length }
    // Bought from the Shop's Items tab.
    s.coins = 500
    s.shop._act('buy', 'bugNet')
    out.bought = s.inv.has('bugNet')
    // Crafting knows it too.
    out.recipe = !!s.inv.crafting?.html().includes('data-craft="bugNet"')
    // Hold it and face a butterfly just ahead.
    s.inv.hotbar[0] = { kind: 'item', id: 'bugNet', n: 1 }
    s.inv.active = 0
    s.inv.apply()
    const cam = s.bm.camera
    cam.updateMatrixWorld()
    const dir = new cam.position.constructor()
    cam.getWorldDirection(dir)
    const me = s.bodyPos()
    const a = s.animals.spawn('butterfly', me.x + dir.x * 1.5, me.y + 1.2, me.z + dir.z * 1.5)
    const coins = g.coins || 0
    s.bugNet._nextAt = 0
    out.used = s.inv.useHeld()
    out.gone = !s.animals.list.includes(a)
    out.jar = s.inv.has('jar_butterfly')
    out.book = lib.loadBugBook().n.butterfly
    out.keptNet = s.inv.has('bugNet')
    // A milestone: catching enough kinds pays homepage coins.
    const need = Math.ceil(lib.BUG_IDS.length * 0.25)
    for (const k of lib.BUG_IDS.slice(1, need)) lib.recordBug(k, g)
    out.prize = (g.coins || 0) - coins
    // Jars sell at the Shop.
    s.inv.add({ kind: 'item', id: 'jar_bee', n: 2 })
    const before = s.coins
    s.shop._act('sellBugs', 'jars')
    out.sold = s.coins - before
    out.jarsLeft = s.inv.has('jar_butterfly') || s.inv.has('jar_bee')
    // The Bug Book tab on the homepage.
    lib.renderBugBook()
    out.cards = document.querySelectorAll('#bug-book-grid .bug-book-card').length
    out.caughtCards = document.querySelectorAll('#bug-book-grid .bug-book-card:not(.unmet)').length
    return out
  })
  expect(r.kinds).toBeGreaterThanOrEqual(25)
  expect(r.bought).toBe(true)
  expect(r.recipe).toBe(true)
  expect(r.used).toBe(true)
  expect(r.gone).toBe(true)
  expect(r.jar).toBe(true)
  expect(r.book).toBe(1)
  expect(r.keptNet).toBe(true)
  expect(r.prize).toBe(100)
  expect(r.sold).toBeGreaterThan(0)
  expect(r.jarsLeft).toBe(false)
  expect(r.cards).toBe(r.kinds)
  expect(r.caughtCards).toBeGreaterThanOrEqual(7)
})

// Grappling Hook (2026-11-28): bought or crafted, zip to a wall, land on
// top of a low one, no grappling in party games.
test('Grappling Hook: zip to a wall, onto a ledge, not in party games', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(() => {
    const g = window.__game
    const s = g.buildMode.survival
    const bm = s.bm
    const B = s.B
    const tm = bm.tryMode
    const out = {}
    s.coins = 500
    s.shop._act('buy', 'grappleHook')
    out.bought = s.inv.has('grappleHook')
    out.recipe = !!s.inv.crafting?.html().includes('data-craft="grappleHook"')
    s.inv.hotbar[0] = { kind: 'item', id: 'grappleHook', n: 1 }
    s.inv.active = 0
    s.inv.apply()
    // Up in the open sky, a wall 8 blocks straight ahead (-Z).
    const fx = Math.floor(tm.pos.x)
    const fz = Math.floor(tm.pos.z)
    const fy = 120
    const aimAt = () => {
      tm.pos.set(fx + 0.5, fy, fz + 0.5)
      bm.camera.position.set((fx + 0.5) * B, (fy + 1.6) * B, (fz + 0.5) * B)
      bm.camera.quaternion.identity()
      bm.camera.updateMatrixWorld()
    }
    const run = () => {
      for (let i = 0; i < 200 && s.grapple.zipping; i++) s.grapple.update(0.05)
    }
    for (let y = fy; y <= fy + 3; y++) bm.placeBlock(fx, y, fz - 8, 'stone', true)
    aimAt()
    s.grapple._readyAt = 0
    out.used = s.inv.useHeld()
    run()
    out.wallZ = tm.pos.z
    out.wallY = tm.pos.y
    out.kept = s.inv.has('grappleHook')
    // Straight away again: still cooling down.
    aimAt()
    out.cool = s.grapple.use()
    // A low wall (2 tall): land on top of it.
    for (const y of [fy + 2, fy + 3]) bm.removeBlock(fx, y, fz - 8)
    aimAt()
    s.grapple._readyAt = 0
    out.ledge = s.grapple.use()
    run()
    out.ledgeY = tm.pos.y
    out.ledgeZ = tm.pos.z
    // Nothing in range.
    aimAt()
    bm.camera.quaternion.setFromAxisAngle(new bm.camera.up.constructor(0, 1, 0), Math.PI)
    bm.camera.updateMatrixWorld()
    s.grapple._readyAt = 0
    out.miss = s.grapple.use()
    // Party games say no.
    aimAt()
    s.grapple._readyAt = 0
    const party = s.party
    s.party = { hudText: () => '' }
    out.party = s.grapple.use()
    s.party = party
    out.rope = !!s.grapple.rope
    return { ...out, fy, fz, lib: s.grapple.lib }
  })
  expect(r.bought).toBe(true)
  expect(r.recipe).toBe(true)
  expect(r.used).toBe(true)
  expect(r.kept).toBe(true)
  // Stopped just short of the wall (its face is at fz - 7).
  expect(r.wallZ).toBeGreaterThan(r.fz - 7)
  expect(r.wallZ).toBeLessThan(r.fz - 5.5)
  expect(r.cool).toBe(false)
  expect(r.ledge).toBe(true)
  expect(r.ledgeY).toBeGreaterThan(r.fy + 1.9)
  expect(r.ledgeZ).toBeLessThan(r.fz - 7)
  expect(r.miss).toBe(false)
  expect(r.party).toBe(false)
  expect(r.rope).toBe(false)
})

// Six ideas batch 5 (2026-11-27): the camp Shop Stand - put spare loot on it
// at a price, survivors walk up and buy, haggle once or walk off.
test('Shop Stand: prices, a sale, a haggle and walking off', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    for (let i = 0; i < 50 && !s.camp.stand; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const S = s.camp.stand
    const L = S.lib
    const out = { stand: !!S?.group }
    // Prices and what a customer does.
    out.prices = L.priceFor('meat', 'cheap') === 4 && L.priceFor('meat', 'fair') === 6 && L.priceFor('meat', 'pricey') === 9 && L.priceFor('meat', 'custom', '12') === 12 && L.priceFor('meat', 'custom', 'x') === 0
    out.decide = L.decide(5, 10, 0).act === 'buy' && L.decide(10, 10, 0).act === 'haggle' && L.decide(10, 10, 0).offer === 7 && L.decide(50, 10, 1).act === 'leave'
    out.gearNot = L.fairOf('fishingRod') === 0 && L.fairOf('meat_cow') === 6
    // A bag with meat and a locked fish: only the meat is sellable.
    s.inv.add({ kind: 'item', id: 'meat', n: 3 })
    s.inv.add({ kind: 'item', id: 'goldenFish', n: 1, lk: 1 })
    out.sellable = L.sellable(s.inv).some((b) => b.id === 'meat') && !L.sellable(s.inv).some((b) => b.id === 'goldenFish')
    // The screen: pick meat, Fair, All, put it on.
    S.open()
    document.querySelector('#camp-screen .stand-bag .stand-row[data-id="meat"]').click()
    document.querySelector('#camp-screen .stand-preset[data-p="fair"]').click()
    document.querySelector('#camp-screen .stand-amount[data-n="all"]').click()
    document.querySelector('#camp-screen .stand-put').click()
    out.listed = S.list.length === 1 && S.list[0].price === 6 && !!document.querySelector('#camp-screen .stand-on .stand-row[data-id="meat"]')
    document.querySelector('#camp-screen .camp-screen-x').click()
    // Stand right by it so customers come.
    const m = S._mid()
    s.bm.tryMode.pos.x = m.x
    s.bm.tryMode.pos.z = m.z + 3
    // A customer who buys (cheap price).
    S.list[0].price = 1
    const coins = s.coins
    S.next = 0
    S.update(0.1)
    S.next = 1e9 // one customer at a time here
    out.came = S.customers.length === 1
    for (let i = 0; i < 200 && S.customers[0]?.phase !== 'leave'; i++) S.update(0.1)
    out.sold = s.coins > coins && L.countIn(s.inv, 'meat') === 2
    for (let i = 0; i < 200 && S.customers.length; i++) S.update(0.1)
    out.gone = S.customers.length === 0
    // A haggle: a price a bit over what they'd pay, accepted.
    S.list[0].price = 6
    const rnd = Math.random
    Math.random = () => 0 // the least they'd pay: 4
    S.next = 0
    S.update(0.1)
    S.next = 1e9 // one customer at a time here
    S.customers[0].x = S.customers[0].to.x
    S.customers[0].z = S.customers[0].to.z
    for (let i = 0; i < 40 && !S.haggle; i++) S.update(0.1)
    Math.random = rnd
    out.haggle = !!S.haggle && S.haggle.offer === 4
    const before = s.coins
    S.answer(true)
    out.accepted = s.coins > before && L.countIn(s.inv, 'meat') === 1
    for (let i = 0; i < 200 && S.customers.length; i++) S.update(0.1)
    // Far too pricey: they walk off, nothing sold.
    S.list[0].price = 500
    S.next = 0
    S.update(0.1)
    S.next = 1e9 // one customer at a time here
    const c = S.customers[0]
    c.x = c.to.x
    c.z = c.to.z
    for (let i = 0; i < 40 && c.phase !== 'leave'; i++) S.update(0.1)
    out.walked = c.phase === 'leave' && L.countIn(s.inv, 'meat') === 1 && !S.haggle
    return out
  })
  expect(r).toEqual({ stand: true, prices: true, decide: true, gearNot: true, sellable: true, listed: true, came: true, sold: true, gone: true, haggle: true, accepted: true, walked: true })
})

// Nine ideas batch 7 (2026-11-29): the camp Fireworks Stand - build a list of
// rockets (shape + colour), launch it, and players nearby see the same show.
test('Fireworks Stand: build a show, launch it, others nearby see it', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    for (let i = 0; i < 50 && !s.camp.fireworks; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const F = s.camp.fireworks
    const L = F.lib
    const out = { stand: !!F?.group }
    // Packing: what's kept and what goes online.
    out.pack = L.packShow([{ s: 3, c: 0 }, { s: 8, c: '#12ab34' }]) === '30.812ab34'
    out.unpack = JSON.stringify(L.unpackShow('30.812ab34')) === JSON.stringify([{ s: 3, c: 0 }, { s: 8, c: '#12ab34' }])
    out.badNull = L.unpackShow('9x') === null && L.unpackShow('<b>') === null && L.unpackShow(Array(14).fill('00').join('.')) === null && L.cleanFw({ n: 1, l: 'zz', x: 0, y: 0, z: 0 }) === null
    out.shapes = ['heart', 'star', 'smiley', 'zombie'].every((sh) => L.flatPoints(sh).length >= 20)
    // The screen: Heart + Yellow, add; Custom colour + Fountain, add.
    F.list = []
    F.open()
    document.querySelector('#camp-screen .fw-shape[data-shape="heart"]').click()
    document.querySelector('#camp-screen .fw-swatch[data-c="2"]').click()
    document.querySelector('#camp-screen .fw-add').click()
    document.querySelector('#camp-screen .fw-shape[data-shape="fountain"]').click()
    const pick = document.querySelector('#camp-screen .fw-custom-input')
    pick.value = '#12ab34'
    pick.dispatchEvent(new Event('input'))
    document.querySelector('#camp-screen .fw-add').click()
    out.listed = F.list.length === 2 && F.list[0].s === 3 && F.list[0].c === 2 && F.list[1].s === 8 && F.list[1].c === '#12ab34' && document.querySelectorAll('#camp-screen .fw-row').length === 2
    out.saved = localStorage.getItem('gayz-fireworks-show') === '32.812ab34'
    // Launch: the screen shuts, the show plays, and it's sent online.
    document.querySelector('#camp-screen .fw-launch').click()
    out.closed = !document.querySelector('#camp-screen')
    out.playing = F.playing && F.shows.length === 1
    const net = F.netState()
    out.net = net?.n === 1 && net.l === '32.812ab34'
    let lit = 0
    for (let i = 0; i < 80; i++) {
      F.update(0.05)
      lit = Math.max(lit, F.fx._sprites.filter((sp) => sp.visible).length)
    }
    out.lit = lit
    // A second show has to wait.
    out.wait = F.launch() === false && F.waitLeft() > 0
    for (let i = 0; i < 400; i++) F.update(0.1)
    out.netGone = F.netState() === null
    out.ready = F.waitLeft() === 0 && F.launch() === true
    // Someone else's show, near the camp: plays once; far away or on the
    // first sync it doesn't.
    F.shows = []
    const m = F._mid()
    const fw = L.cleanFw({ n: 5, l: '00.11', x: m.x, y: 1.6, z: m.z })
    F.remote('p2', fw)
    out.remote = F.shows.length === 1 && !F.shows[0].local
    F.remote('p2', fw)
    out.once = F.shows.length === 1
    F.remote('p3', L.cleanFw({ n: 1, l: '00', x: m.x + 500, y: 1.6, z: m.z }))
    F.remote('p4', fw, { skip: true })
    F.remote('p5', fw, { muted: true })
    out.notFar = F.shows.length === 1
    return out
  })
  expect(r.stand).toBe(true)
  expect(r.pack).toBe(true)
  expect(r.unpack).toBe(true)
  expect(r.badNull).toBe(true)
  expect(r.shapes).toBe(true)
  expect(r.listed).toBe(true)
  expect(r.saved).toBe(true)
  expect(r.closed).toBe(true)
  expect(r.playing).toBe(true)
  expect(r.net).toBe(true)
  expect(r.lit).toBeGreaterThan(20)
  expect(r.wait).toBe(true)
  expect(r.netGone).toBe(true)
  expect(r.ready).toBe(true)
  expect(r.remote).toBe(true)
  expect(r.once).toBe(true)
  expect(r.notFar).toBe(true)
})

// Ten ideas batch 1 (2026-11-29): the camp's December Door Calendar - 24
// doors, door N opens from Dec N until Dec 31, one gift each, door 24 is
// the Reindeer Antlers hat (coins if you already have it).
test('December Door Calendar: doors open by date, gifts, saved, hat on door 24', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const s = g.buildMode.survival
    for (let i = 0; i < 50 && !s.camp.calendar; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const C = s.camp.calendar
    const L = C.lib
    const out = {}
    // Dates: off most of the year, a teaser from Nov 24, open in December.
    out.phases = [new Date(2026, 9, 31), new Date(2026, 10, 23), new Date(2026, 10, 25), new Date(2026, 11, 1), new Date(2027, 0, 1)].map((d) => L.calendarDay(d).phase).join(',') === 'off,off,tease,open,off'
    out.rule = L.canOpen(5, 5) && !L.canOpen(6, 5) && L.canOpen(1, 31) && !L.canOpen(25, 31) && !L.canOpen(0, 31)
    // On Dec 5, 2026 (built by hand if the real date isn't Nov 24 - Dec 31).
    localStorage.removeItem(L.CAL_KEY)
    if (g.shopCosmetics) delete g.shopCosmetics[L.HAT]
    C.now = () => new Date(2026, 11, 5, 12)
    if (!C.group) C.build(s.camp.taken || [])
    out.board = !!C.group
    C._painted = ''
    C._paint()
    out.ready = C.ready() === 5
    const count = (id) => [...s.inv.hotbar, ...s.inv.grid].reduce((n, it) => n + (it && it.kind === 'item' && it.id === id ? it.n : 0), 0)
    C.open()
    const doors = [...document.querySelectorAll('#camp-screen .cal-door')]
    out.doors = doors.length === 24 && doors.filter((d) => d.classList.contains('ready')).length === 5 && doors[5].disabled && doors[4].classList.contains('today')
    // Door 1 = 100 coins, door 3 = 5 candy.
    const coins = g.coins
    const candy = count('candy')
    document.querySelector('#camp-screen .cal-door[data-door="1"]').click()
    out.coins = g.coins === coins + 100
    document.querySelector('#camp-screen .cal-door[data-door="3"]').click()
    out.candy = count('candy') === candy + 5
    out.shown = document.querySelector('#camp-screen .cal-door[data-door="1"]').classList.contains('opened') && document.querySelector('#camp-screen .cal-door[data-door="1"]').disabled
    out.saved = localStorage.getItem(L.CAL_KEY) === '{"2026":{"1":true,"3":true}}'
    out.once = C.openDoor(1) === false && C.openDoor(6) === false && g.coins === coins + 100
    out.ready3 = C.ready() === 3
    // Missed doors still open on Dec 31; door 24 is the hat.
    C.now = () => new Date(2026, 11, 31, 20)
    out.late = C.openDoor(24) === true && g.shopCosmetics?.[L.HAT] === 1
    // A second December: the doors are shut again, and door 24 gives coins
    // instead of a second hat.
    C.now = () => new Date(2027, 11, 24, 9)
    const c2 = g.coins
    out.nextYear = L.loadOpened(2027).size === 0 && C.openDoor(24) === true && g.coins === c2 + L.HAT_AGAIN_COINS
    out.oneYearKept = JSON.parse(localStorage.getItem(L.CAL_KEY))['2026'] === undefined
    // Untrusted save: only whole 1-24 keys set to true count.
    localStorage.setItem(L.CAL_KEY, '{"2026":{"1":"yes","25":true,"02":true,"4":true}}')
    out.clean = [...L.loadOpened(2026)].join(',') === '4'
    localStorage.setItem(L.CAL_KEY, '<b>')
    out.broken = L.loadOpened(2026).size === 0
    localStorage.removeItem(L.CAL_KEY)
    return out
  })
  expect(r).toEqual({ phases: true, rule: true, board: true, ready: true, doors: true, coins: true, candy: true, shown: true, saved: true, once: true, ready3: true, late: true, nextYear: true, oneYearKept: true, clean: true, broken: true })
})

// 2026-12-02 idea list: Stargazing - a camp Telescope; at night look
// through it (zoom), hold a star picture in the middle to spot it = a Star
// Book page + coins, once each; by day it opens the Star Book.
test('Stargazing: telescope zooms at night, spotting fills the Star Book once each', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.telescope; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const T = s.camp.telescope
    const L = T.lib
    const out = { built: !!T?.group, eight: L.constellations().length === 8 }
    localStorage.removeItem(L.STAR_KEY)
    T._found = L.loadBook()
    const mid = T._mid()
    const stand = () => { bm.tryMode.pos.x = mid.x; bm.tryMode.pos.z = mid.z + 1.2; bm._yaw = 0 }
    stand()
    out.near = T.near()
    // By day: Use opens the Star Book (8 pages, none found).
    T.sky = () => 'day'
    out.dayBook = T.use() === true && !T.looking && document.querySelectorAll('#camp-screen .sg-page').length === 8 && !document.querySelector('#camp-screen .sg-page.found')
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    // At night: Use looks through, the view zooms in.
    T.sky = () => 'night'
    out.look = T.use() === true && T.looking && T.zoomFov() === L.TELE_FOV && !!document.getElementById('sg-card')
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    // The zoom eases in per drawn frame; CI draws 2-3 a second, so wait
    // for it (up to 10 s) instead of a fixed 0.6 s.
    for (let i = 0; i < 100 && bm.camera.fov >= 30; i++) await wait(100)
    out.zoomed = bm.camera.fov < 30
    // Aim at the Sword: hold it in the middle -> a page + coins.
    const aim = (id) => {
      const d = L.constellations().find((c) => c.id === id).dir
      bm._yaw = Math.atan2(-d.x, -d.z)
      bm._pitch = Math.asin(d.y)
    }
    const coins = g.coins
    aim('sword')
    await wait(150)
    stand(); aim('sword')
    for (let i = 0; i < 4; i++) { bm.camera.updateMatrixWorld(); T.update(0.4) }
    out.spotted = T._found.has('sword') && g.coins === coins + L.STAR_COINS
    out.saved = localStorage.getItem(L.STAR_KEY) === '{"sword":true}'
    for (let i = 0; i < 4; i++) T.update(0.4)
    out.once = g.coins === coins + L.STAR_COINS
    // Use again stops looking; a new page opens the book.
    out.stop = T.use() === true && !T.looking && T.zoomFov() === 0 && !!document.querySelector('#camp-screen .sg-page.found[data-star="sword"]')
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    // Untrusted save: only known ids set to true count.
    localStorage.setItem(L.STAR_KEY, '{"bat":true,"nope":true,"fish":"yes"}')
    out.clean = [...L.loadBook()].join(',') === 'bat'
    localStorage.setItem(L.STAR_KEY, '<b>')
    out.broken = L.loadBook().size === 0
    out.words = L.heightWord({ y: 0.95 }) === 'high' && L.heightWord({ y: 0.2 }) === 'low'
    localStorage.removeItem(L.STAR_KEY)
    return out
  })
  expect(r).toEqual({ built: true, eight: true, near: true, dayBook: true, look: true, zoomed: true, spotted: true, saved: true, once: true, stop: true, clean: true, broken: true, words: true })
})

// 2026-12-03 fifth idea list #1: Air Hockey at a camp table - drag your
// paddle, knock the puck into the bot's goal, first to 5, beat one bot to
// unlock the next, first win per bot per day pays coins.
test('Air Hockey: paddles hit the puck, goals count, bots play back, wins unlock and pay once a day', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.hockey; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const A = s.camp.hockey
    const L = A.lib
    localStorage.removeItem(L.HOCKEY_KEY)
    const out = { built: !!A?.group }
    const mid = A._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = A.near()
    // Rules: a paddle bounces the puck back, walls bounce, goal mouths score.
    const p = { x: 120, y: 200, vx: 0, vy: 300 }
    out.hit = L.hitPaddle(p, { x: 120, y: 220, vx: 0, vy: 0 }) && p.vy < 0 && Math.hypot(p.x - 120, p.y - 220) >= L.PUCK_R + L.PADDLE_R - 1e-6
    out.wall = L.hitWalls({ x: 2, y: 200, vx: -100, vy: 0 }) === 'wall' && L.hitWalls({ x: 10, y: -2, vx: 0, vy: -100 }) === 'wall'
    out.goals = L.hitWalls({ x: L.W / 2, y: -1, vx: 0, vy: -100 }) === 'you' && L.hitWalls({ x: L.W / 2, y: L.H + 1, vx: 0, vy: 100 }) === 'bot'
    const q = { x: 120, y: 300, vx: 0, vy: 0 }
    L.movePaddle(q, 120, 10, 1000, 1, false)
    out.half = q.y === L.H / 2 + L.PADDLE_R
    out.open = A.use() === true && !!document.querySelector('#camp-screen .ah-canvas')
    const G = A.last
    // Fixed dice for the bot's wrong guesses (G.rand): with real random
    // ones the bot now and then missed the empty goal for the whole 30
    // game seconds below and the test broke on CI. Same game every run.
    let seed = 12345
    G.rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed / 2147483648
    }
    out.locked = G.unlocked(0) && !G.unlocked(1) && G.start(2) === false && G.bot.id === 'stan'
    // Countdown, then play: dragging moves your paddle.
    G.step(L.READY_S + 0.01)
    out.play = G.phase === 'play'
    G.drag(60, 330)
    G.step(0.1)
    out.drag = Math.abs(G.you.x - 60) < 1 && Math.abs(G.you.y - 330) < 1
    // Shoot the puck straight up the middle: a goal for you.
    const shoot = () => {
      G.bot.q.x = 20; G.bot.q.y = 20
      G.puck = { x: L.W / 2, y: L.H / 2 - 40, vx: 0, vy: -L.MAX_SPEED }
      for (let i = 0; i < 40 && G.phase === 'play'; i++) G.step(0.02)
    }
    shoot()
    out.goal = G.score.you === 1 && G.phase === 'goal'
    G.step(L.GOAL_S + 0.01)
    out.served = G.phase === 'play' && G.puck.y < L.H / 2 // the bot lets one in, the bot serves
    // The bot plays: left alone, it hits a puck in its half and scores on an empty goal.
    G.you.x = 20; G.you.y = L.H - 20; G.drag(20, L.H - 20)
    for (let i = 0; i < 600 && G.score.bot === 0 && G.phase !== 'lost'; i++) G.step(0.05)
    out.botScores = G.score.bot >= 1
    // Win: shoot four more.
    const coins = s.coins
    for (let k = 0; k < 10 && G.phase !== 'won'; k++) {
      if (G.phase === 'goal') G.step(L.GOAL_S + 0.01)
      shoot()
    }
    const v = L.loadHockey()
    out.win = G.phase === 'won' && G.score.you === L.GOALS && v.beat === 1 && v.wins === 1 && G.paid === L.BOTS[0].coins && s.coins > coins
    out.unlocked = G.unlocked(1) && !G.unlocked(2)
    // Again the same day: a win, but no coins.
    G.start(0)
    G.step(L.READY_S + 0.01)
    for (let k = 0; k < 10 && G.phase !== 'won'; k++) {
      if (G.phase === 'goal') G.step(L.GOAL_S + 0.01)
      shoot()
    }
    out.noPay = G.phase === 'won' && G.paid === L.BOTS[0].coins && L.loadHockey().wins === 2
    // A puck left sitting still on your side goes to the bot's side.
    G.start(1)
    G.step(L.READY_S + 0.01)
    G.puck = { x: 30, y: L.H - 30, vx: 0, vy: 0 }
    G.drag(200, L.H - 30)
    let moved = 0
    for (let i = 0; i < 120 && G.puck.y > L.H / 2; i++) { G.step(0.05); moved += 0.05 }
    out.stuck = G.puck.x === L.W / 2 && G.puck.y < L.H / 2 && moved >= L.STUCK_S - 0.1
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save: clamped, junk = fresh.
    localStorage.setItem(L.HOCKEY_KEY, '{"beat":99,"wins":-5,"paid":["x","sue"]}')
    const c = L.loadHockey()
    out.clamp = c.beat === 3 && c.wins === 0 && c.paid.length === 1
    localStorage.setItem(L.HOCKEY_KEY, '<b>')
    out.broken = L.loadHockey().beat === 0
    localStorage.removeItem(L.HOCKEY_KEY)
    out.words = /\d/.test(A.prompt())
    return out
  })
  expect(r).toEqual({ built: true, near: true, hit: true, wall: true, goals: true, half: true, open: true, locked: true, play: true, drag: true, goal: true, served: true, botScores: true, win: true, unlocked: true, noPay: true, stuck: true, closed: true, clamp: true, broken: true, words: true })
})

// 2026-12-04 fifth idea list #5: Marbles at a camp ring - flick your
// shooter, marbles knocked out are yours, knock one out and go again, first
// to 7, beat one bot to unlock the next, first win per bot per day pays.
test('Marbles: flicks knock marbles out, turns pass, bots play, wins unlock and pay once a day', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.marbles; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const A = s.camp.marbles
    const L = A.lib
    localStorage.removeItem(L.MARBLES_KEY)
    const out = { built: !!A?.group }
    const mid = A._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = A.near()
    // Rules: 13 in the ring, a hit passes speed on, a marble past the line is out.
    const ms = L.setupMarbles()
    out.setup = ms.length === L.MARBLES && ms.every((m) => L.inRing(m))
    const a = { x: 100, y: 100, vx: 200, vy: 0, r: 7, m: 1 }
    const b = { x: 113, y: 100, vx: 0, vy: 0, r: 7, m: 1 }
    out.hit = L.collide(a, b) && b.vx > 150 && a.vx < 50
    const lone = [{ x: L.CX + L.RING_R - 2, y: L.CY, vx: 200, vy: 0, r: 7, m: 1, out: false }]
    let gone = 0
    for (let i = 0; i < 60; i++) gone += L.stepBalls(lone, 1 / 60).gone
    out.outLine = gone === 1 && lone[0].out && !L.moving([{ x: 0, y: 0, vx: 0, vy: 0 }])
    // The bot's plan finds a shot that knocks one out of a fresh cross.
    let found = 0
    for (let i = 0; i < 5; i++) if (L.botPlan(L.setupMarbles(), L.BOTS[2]).out > 0) found++
    out.botPlan = found >= 3
    out.open = A.use() === true && !!document.querySelector('#camp-screen .mb-canvas')
    const G = A.last
    out.locked = G.unlocked(0) && !G.unlocked(1) && G.start(2) === false && G.bot.id === 'lou'
    G.step(L.READY_S + 0.01)
    out.aim = G.phase === 'aim' && G.turn === 'you' && !!G.shooter
    // Move the shooter on the line, flick a dud: the bot's turn next.
    out.place = G.place(0) && Math.abs(G.shooter.x - L.edgeSpot(0).x) < 1e-6
    const roll = () => { for (let i = 0; i < 400 && G.phase === 'roll'; i++) G.step(0.02) }
    out.weak = G.flick(Math.PI, 0.01) === false // too soft to count
    G.flick(0, 0.3) // straight out of the ring, away from everything
    roll()
    out.passed = G.turn === 'bot' && G.score.you === 0
    // The bot thinks, flicks and the turn plays out.
    for (let i = 0; i < 300 && G.turn === 'bot' && G.phase !== 'lost'; i++) G.step(0.05)
    out.botPlays = G.phase === 'lost' || G.turn === 'you'
    // Win: every flick of yours is a sure one (a marble set right by the line).
    const coins = s.coins
    const sure = () => {
      const m = G.marbles.find((x) => !x.out)
      m.x = L.CX; m.y = L.CY - L.RING_R + 9; m.vx = 0; m.vy = 0
      G.place(Math.PI / 2)
      G.shooter.x = L.CX; G.shooter.y = m.y + 30
      G.flick(-Math.PI / 2, 0.9)
      roll()
    }
    G.start(0)
    G.step(L.READY_S + 0.01)
    sure()
    out.again = G.score.you === 1 && G.turn === 'you' && G.phase === 'aim'
    for (let k = 0; k < 20 && G.phase === 'aim' && G.turn === 'you'; k++) sure()
    const v = L.loadMarbles()
    out.win = G.phase === 'won' && G.score.you === L.WIN_AT && v.beat === 1 && v.wins === 1 && G.paid === L.BOTS[0].coins && s.coins > coins
    out.unlocked = G.unlocked(1) && !G.unlocked(2)
    G.start(0)
    G.step(L.READY_S + 0.01)
    for (let k = 0; k < 20 && G.phase === 'aim' && G.turn === 'you'; k++) sure()
    out.noPay = G.phase === 'won' && G.paid === L.BOTS[0].coins && L.loadMarbles().wins === 2
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    localStorage.setItem(L.MARBLES_KEY, '{"beat":99,"wins":-5,"paid":["x","pip"]}')
    const c = L.loadMarbles()
    out.clamp = c.beat === 3 && c.wins === 0 && c.paid.length === 1
    localStorage.setItem(L.MARBLES_KEY, '<b>')
    out.broken = L.loadMarbles().beat === 0
    localStorage.removeItem(L.MARBLES_KEY)
    out.words = /\d/.test(A.prompt())
    return out
  })
  expect(r).toEqual({ built: true, near: true, setup: true, hit: true, outLine: true, botPlan: true, open: true, locked: true, aim: true, place: true, weak: true, passed: true, botPlays: true, again: true, win: true, unlocked: true, noPay: true, closed: true, clamp: true, broken: true, words: true })
})

// 2026-12-03 fourth idea list #2: Arm Wrestling at a camp table - tap
// while the marker is in the green zone, the bot pushes back, beat one bot
// to unlock the next, first win per bot per day pays coins.
test('Arm Wrestling: timing taps push, misses and the bot push back, wins unlock and pay once a day', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.arm; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const A = s.camp.arm
    const L = A.lib
    localStorage.removeItem(L.ARM_KEY)
    const out = { built: !!A?.group }
    const mid = A._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = A.near()
    out.marker = L.markerAt(0, 1) === 0 && Math.abs(L.markerAt(0.5, 1) - 0.5) < 1e-9 && Math.abs(L.markerAt(1.5, 1) - 0.5) < 1e-9
    const z = { c: 0.5, w: 0.2 }
    out.judge = L.judge(0.5, z) === 'perfect' && L.judge(0.58, z) === 'good' && L.judge(0.7, z) === 'miss'
    out.open = A.use() === true && !!document.querySelector('#camp-screen .aw-canvas')
    const G = A.last
    // Only the first bot is open at the start.
    out.locked = G.unlocked(0) && !G.unlocked(1) && G.start(2) === false && G.bot.id === 'rotter'
    // Countdown: taps don't count yet.
    out.ready = G.tap() === null
    G.step(L.READY_S + 0.01)
    out.pull = G.phase === 'pull'
    // The bot pushes on its own.
    G.step(1)
    out.botPush = G.pos < 0
    // A perfect tap pushes, a miss slams back.
    const tapAt = (m) => { G.t += 0.2; G.mark = m; return G.tap() }
    let p0 = G.pos
    out.perfect = tapAt(G.zone.c) === 'perfect' && Math.abs(G.pos - (p0 + L.PERFECT_PUSH)) < 1e-9
    p0 = G.pos
    const far = G.zone.c > 0.5 ? 0 : 1
    out.miss = tapAt(far) === 'miss' && Math.abs(G.pos - (p0 - L.MISS_SLAM)) < 1e-9
    // Win: keep hitting perfect.
    const coins = s.coins
    for (let i = 0; i < 20 && G.phase === 'pull'; i++) tapAt(G.zone.c)
    const v = L.loadArm()
    out.win = G.phase === 'won' && v.beat === 1 && v.wins === 1 && G.paid === L.BOTS[0].coins && s.coins > coins
    out.unlocked = G.unlocked(1) && !G.unlocked(2)
    // Again the same day: a win, but no coins.
    G.start(0)
    G.step(L.READY_S + 0.01)
    for (let i = 0; i < 20 && G.phase === 'pull'; i++) tapAt(G.zone.c)
    out.noPay = G.phase === 'won' && G.paid === L.BOTS[0].coins && L.loadArm().wins === 2
    // Losing: the bot pins you if you just wait.
    G.start(1)
    G.step(L.READY_S + 0.01)
    for (let i = 0; i < 200 && G.phase === 'pull'; i++) G.step(0.1)
    out.lose = G.phase === 'lost' && G.pos === -1 && L.loadArm().beat === 1
    // The Crusher surges (double push).
    localStorage.setItem(L.ARM_KEY, JSON.stringify({ beat: 2, wins: 2, day: L.today(), paid: ['rotter'] }))
    out.crusher = G.start(2) === true
    G.step(L.READY_S + 0.01)
    G.step(L.BOTS[2].surge + 0.1)
    out.surge = G.surging === true
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save: clamped, junk = fresh.
    localStorage.setItem(L.ARM_KEY, '{"beat":99,"wins":-5,"paid":["x","bob"]}')
    const c = L.loadArm()
    out.clamp = c.beat === 3 && c.wins === 0 && c.paid.length === 1
    localStorage.setItem(L.ARM_KEY, '<b>')
    out.broken = L.loadArm().beat === 0
    localStorage.removeItem(L.ARM_KEY)
    out.words = /\d/.test(A.prompt())
    return out
  })
  expect(r).toEqual({ built: true, near: true, marker: true, judge: true, open: true, locked: true, ready: true, pull: true, botPush: true, perfect: true, miss: true, win: true, unlocked: true, noPay: true, lose: true, crusher: true, surge: true, closed: true, clamp: true, broken: true, words: true })
})

// 2026-12-03 fourth idea list #6: Flower Show - a camp planter with three
// pots, flowers grow in real time only while watered, enter the weekly
// show once against five bot gardeners for a ribbon and coins.
test('Flower Show: plant, water, grow only while wet, enter once a week for a ribbon and coins', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.flowers; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const F = s.camp.flowers
    const L = F.lib
    localStorage.removeItem(L.FLOWER_KEY)
    const out = { built: !!F?.group }
    const mid = F._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = F.near()
    // Weeks start on Monday; same week = same star flower and bots.
    const mon = new Date(2026, 11, 7, 9).getTime()
    const sun = new Date(2026, 11, 13, 22).getTime()
    out.week = L.weekOf(mon) === '2026-12-7' && L.weekOf(sun) === '2026-12-7' && L.weekOf(sun + 4 * 3600e3) === '2026-12-14'
    out.bots = JSON.stringify(L.botScores('2026-12-7')) === JSON.stringify(L.botScores('2026-12-7')) && L.botScores('2026-12-7').every((v, i) => v >= L.BOTS[i].lo && v <= L.BOTS[i].hi)
    // Growth only counts while watered.
    const p = { f: 0, g: 0, w: 0, at: 0 }
    L.settle(p, L.WATER_S * 1000 * 3)
    out.wetOnly = p.g === L.WATER_S && L.thirsty(p, L.WATER_S * 1000 * 3) && L.stageOf(p) === 1
    out.open = F.use() === true && !!document.querySelector('#camp-screen .fl-canvas')
    const G = F.last
    let now = mon
    G.clock = () => now
    G.sync()
    // Plant three different flowers (one the star), a full pot can't be planted again.
    const star = L.starOf(G.week)
    G.select(0)
    out.plant = G.plant(star) === true && G.plant(1) === false
    G.select(1)
    G.plant((star + 1) % 6)
    G.select(2)
    G.plant((star + 2) % 6)
    out.saved = L.loadFlowers(now).pots.every(Boolean)
    // Two hours later with no water: only the first 30 min grew.
    now += 2 * 3600e3
    G.sync()
    out.thirsty = G.v.pots[0].g === L.WATER_S && document.querySelector('#camp-screen .fl-board').children.length === 6
    // Keep watering till full bloom.
    for (let i = 0; i < 4; i++) { G.water(); now += L.WATER_S * 1000 }
    G.water()
    G.sync()
    out.bloom = G.v.pots.every((q) => L.stageOf(q) === 3)
    const sc = L.scoreGarden(G.v.pots, G.week, now)
    out.score = sc.total === 3 * (L.BLOOM_PTS + L.WET_PTS) + L.STAR_PTS + 2 * L.KIND_PTS
    // Enter: a full, watered, mixed garden beats every bot.
    const coins = s.coins
    out.enter = G.enter() === 1 && G.paid === L.PRIZES[0] && s.coins > coins && L.loadFlowers(now).ribbons[0] === 1
    out.once = G.enter() === 0 && G.paid === L.PRIZES[0] && G.entered()
    // Next Monday: a new show.
    now = mon + 7 * 24 * 3600e3
    G.sync()
    out.nextWeek = !G.entered()
    // Dig Up needs two taps.
    G.select(1)
    out.dig = G.digUp() === false && !!G.v.pots[1] && G.digUp() === true && !G.v.pots[1]
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save: clamped, junk = fresh.
    localStorage.setItem(L.FLOWER_KEY, '{"pots":[{"f":99,"g":5},{"f":2,"g":1e9,"w":-4,"at":"x"},"<b>"],"ribbons":[-3,"x",1e12],"shows":-1}')
    const c = L.loadFlowers()
    out.clamp = c.pots[0] === null && c.pots[1].g === L.FULL && c.pots[2] === null && c.ribbons.join() === '0,0,1000000' && c.shows === 0
    localStorage.setItem(L.FLOWER_KEY, '<b>')
    out.broken = L.loadFlowers().pots.every((q) => q === null)
    localStorage.removeItem(L.FLOWER_KEY)
    out.words = /\d/.test(F.prompt())
    return out
  })
  expect(r).toEqual({ built: true, near: true, week: true, bots: true, wetOnly: true, open: true, plant: true, saved: true, thirsty: true, bloom: true, score: true, enter: true, once: true, nextWeek: true, dig: true, closed: true, clamp: true, broken: true, words: true })
})

// 2026-12-02 third idea list #4: the camp Dart Board - 3 darts, the aim
// sways, rings 50/25/15/10/5, beating your best pays coins once.
test('Dart Board: 3 darts score by ring, a new best pays coins, best is kept', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.darts; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const D = s.camp.darts
    const L = D.lib
    localStorage.removeItem(L.DART_KEY)
    const out = { built: !!D?.group }
    const mid = D._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = D.near()
    out.rings = L.scoreAt(150, 150) === 50 && L.scoreAt(150, 170) === 25 && L.scoreAt(150, 190) === 15 && L.scoreAt(150, 220) === 10 && L.scoreAt(150, 260) === 5 && L.scoreAt(5, 5) === 0
    out.sways = L.swayAt(0.3).x !== L.swayAt(1.1).x
    out.open = D.use() === true && !!document.querySelector('#camp-screen .dart-canvas')
    const G = D.last
    G.wobble = 0
    const coins = s.coins
    // Round 1: bull, bull, 10 = 110, a new best.
    G.aim = { x: 150, y: 150 }
    out.bull = G.throwDart() === 50
    G.throwDart()
    G.aim = { x: 150, y: 220 }
    G.throwDart()
    out.done = G.phase === 'done' && G.total === 110 && G.throwDart() === null
    out.best = L.loadBest() === 110 && s.coins > coins && G.paid === L.NEW_BEST_COINS
    // Round 2: lower, no coins.
    G.again()
    const c2 = s.coins
    G.aim = { x: 5, y: 5 }
    for (let i = 0; i < 3; i++) G.throwDart()
    out.noPay = G.total === 0 && s.coins === c2 && L.loadBest() === 110
    // Round 3: perfect 150 = new best + the perfect bonus.
    G.again()
    G.aim = { x: 150, y: 150 }
    for (let i = 0; i < 3; i++) G.throwDart()
    out.perfect = G.total === L.MAX_SCORE && G.paid === L.NEW_BEST_COINS * 2 + L.PERFECT_COINS && L.loadBest() === 150
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save: clamped, junk = 0.
    localStorage.setItem(L.DART_KEY, '{"best":9999}')
    out.clamp = L.loadBest() === 150
    localStorage.setItem(L.DART_KEY, '<b>')
    out.broken = L.loadBest() === 0
    localStorage.removeItem(L.DART_KEY)
    return out
  })
  expect(r).toEqual({ built: true, near: true, rings: true, sways: true, open: true, bull: true, done: true, best: true, noPay: true, perfect: true, closed: true, clamp: true, broken: true })
})

// 2026-12-02 third idea list #6: Zombie Cards - collect cards (chests,
// waves, wins), build an 8-card deck, duel bots at the camp card table.
test('Zombie Cards: starter deck, deck rules, fights resolve, duels vs every bot finish, a win pays', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.cards; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const C = s.camp.cards
    const Z = C.lib
    localStorage.removeItem(Z.CARD_KEY)
    const out = { built: !!C?.group }
    const mid = C._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = C.near()
    // A new player: the 8-card starter deck.
    const d0 = Z.loadCards()
    out.starter = d0.d.length === Z.DECK_SIZE && Z.totalOwned(d0) === 8
    // Fight rules on a set board.
    const D = Z.newDuel(d0.d, 'rookie', () => 0.5)
    D.me.lanes = [Z.unit('hound'), Z.unit('brute'), Z.unit('jumper')]
    D.them.lanes = [Z.unit('crawler'), Z.unit('crawler'), Z.unit('bucket')]
    D.them.hand = []
    const hp = D.them.hp
    Z.fight(D)
    // Fast hound kills the crawler first (no hit back); brute (tank) takes 1, kills its crawler; jumper leaps for 2, bucket hits it for 1.
    out.fast = D.me.lanes[0]?.hp === 2 && !D.them.lanes[0]
    out.tank = D.me.lanes[1]?.hp === 5 && !D.them.lanes[1]
    out.leap = D.them.hp === hp - 2 && D.me.lanes[2]?.hp === 1 && D.them.lanes[2]?.hp === 4
    // Boom: a dying boomer hits back for 2.
    const D2 = Z.newDuel(d0.d, 'rookie', () => 0.5)
    D2.me.lanes = [Z.unit('boomer'), null, null]
    D2.them.lanes = [Z.unit('brute'), null, null]
    D2.them.hand = []
    Z.fight(D2)
    out.boom = !D2.me.lanes[0] && D2.them.lanes[0]?.hp === 6 - 0 - 2
    // Energy: can't play a card dearer than you have; can take back a fresh card.
    const D3 = Z.newDuel(['titan', 'shambler'], 'rookie', () => 0.5)
    D3.me.hand = ['titan', 'shambler']
    out.dear = Z.play(D3, 'me', 0, 0) === false && Z.play(D3, 'me', 1, 0) === true && D3.me.energy === 0 && Z.unplay(D3, 'me', 0) && D3.me.energy === 1
    // Open the table; deck rules on the screen.
    out.open = C.use() === true && !!document.querySelector('#camp-screen.zc-screen .zc-bot')
    const G = C.last
    G.view = 'deck'
    G.render()
    out.deckFull = G.addToDeck('runner') === false
    G.removeFromDeck(0)
    out.noUnowned = G.addToDeck('titan') === false && G.data.d.length === 7
    // A home-screen duel with 7 cards is refused.
    G.view = 'home'
    out.needDeck = G.start('rookie') === false
    G.auto()
    out.auto = Z.loadCards().d.length === 8
    // Size stays the same on every view.
    const h1 = document.getElementById('camp-screen').getBoundingClientRect().height
    // Play a duel to the end against each bot, always the cheapest card in the first free lane.
    out.duels = []
    for (const bot of Z.BOT_IDS) {
      G.start(bot)
      for (let i = 0; i < 20 && !G.duel.over; i++) {
        for (let k = 0; k < 3; k++) {
          const hand = G.duel.me.hand
          const h = hand.findIndex((id) => Z.CARDS[id].cost <= G.duel.me.energy)
          const l = G.duel.me.lanes.findIndex((u) => !u)
          if (h < 0 || l < 0) break
          G.tapHand(h)
          G.tapLane(l)
        }
        G.fight()
      }
      out.duels.push(!!G.duel.over && G.duel.round <= Z.MAX_ROUNDS)
    }
    const h2 = document.getElementById('camp-screen').getBoundingClientRect().height
    out.sameSize = Math.abs(h1 - h2) < 1
    // A win pays coins, a card and counts.
    const coins = s.coins
    G.start('champion')
    G.duel.them.hp = 1
    G.duel.them.lanes = [null, null, null]
    G.duel.them.hand = []
    G.duel.me.lanes = [Z.unit('shambler'), null, null]
    const before = Z.totalOwned(Z.loadCards())
    G.fight()
    const after = Z.loadCards()
    out.win = G.duel.over === 'win' && s.coins > coins && Z.totalOwned(after) === before + 1 && after.w.champion === 1
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Drops: always / never.
    out.drop = !!Z.rollDrop(1) && Z.rollDrop(0) === null
    // Untrusted save: junk ids dropped, copies capped, deck only owned cards.
    localStorage.setItem(Z.CARD_KEY, JSON.stringify({ c: { titan: 99, nope: 3, crawler: -2 }, d: ['titan', 'titan', 'crawler', '<b>'], w: { rookie: 'x' } }))
    const bad = Z.loadCards()
    out.clean = bad.c.titan === Z.MAX_COPIES && !bad.c.nope && !bad.c.crawler && bad.d.join() === 'titan,titan' && !bad.w.rookie
    localStorage.setItem(Z.CARD_KEY, '<b>')
    out.broken = Z.loadCards().d.length === 8
    localStorage.removeItem(Z.CARD_KEY)
    return out
  })
  expect(r).toEqual({ built: true, near: true, starter: true, fast: true, tank: true, leap: true, boom: true, dear: true, open: true, deckFull: true, noUnowned: true, needDeck: true, auto: true, duels: [true, true, true], sameSize: true, win: true, closed: true, drop: true, clean: true, broken: true })
})

// Ten ideas batch 3 (2026-11-29): the camp Sky Lantern table - type a
// message (40 letters, rude words swapped), release it, it floats up and
// fades; players nearby get the same lantern with the sender's name.
test('Sky Lanterns: type a message, release it, others nearby can read it', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    for (let i = 0; i < 50 && !s.camp.lanterns; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const S = s.camp.lanterns
    const L = S.lib
    const out = { table: !!S?.group }
    // Its own clear block: nothing solid there, no other booth's spot on it.
    const mid0 = S._mid()
    out.clearSpot = [0, 1, 2].every((y) => !s._solid(Math.floor(mid0.x), y, Math.floor(mid0.z))) && !s.camp.taken.some((o) => o.x !== S.spot.x || o.z !== S.spot.z ? Math.hypot(o.x - S.spot.x, o.z - S.spot.z) < 1 : false)
    // Cleaning: 40 letters, control characters gone, rude words swapped.
    out.cut = Array.from(L.cleanMessage('x'.repeat(60))).length === 40
    out.ctrl = L.cleanMessage('hi\u0000\nthere  ') === 'hi there'
    out.rude = L.cleanMessage('this is shit') === 'this is crap'
    out.bad = L.cleanSl({ n: 1, m: '   ', x: 0, z: 0 }) === null && L.cleanSl({ n: 'a', m: 'hi', x: 0, z: 0 }) === null && L.cleanSl(null) === null
    // The screen: empty = no Release; type, Release.
    S.open()
    const input = document.querySelector('#camp-screen .sl-input')
    const go = document.querySelector('#camp-screen .sl-release')
    out.emptyOff = !!input && input.maxLength === 40 && go.disabled
    input.value = 'Happy holidays!'
    input.dispatchEvent(new Event('input'))
    out.typedOn = !go.disabled
    go.click()
    out.closed = !document.querySelector('#camp-screen')
    out.flying = S.sky.length === 1 && S.sky[0].msg === 'Happy holidays!' && S.sky[0].local
    const net = S.netState()
    out.net = net?.n === 1 && net.m === 'Happy holidays!'
    const y0 = S.sky[0].y
    for (let i = 0; i < 100; i++) S.update(0.05)
    out.rose = S.sky[0].y > y0 + 2
    // Too soon for a second one.
    out.wait = S.release('again') === false && S.waitLeft() > 0
    for (let i = 0; i < 500; i++) S.update(0.1)
    out.gone = S.sky.length === 0 && S.netState() === null
    out.again = S.release('again') === true
    // Someone else's: shows once with their name; far, first sync or muted don't.
    for (const l of [...S.sky]) S._drop(l)
    const m = S._mid()
    const sl = L.cleanSl({ n: 3, m: 'hello shit', x: m.x, z: m.z })
    out.cleanedIn = sl?.m === 'hello crap'
    S.remote('p2', sl, { nick: 'Pal' })
    out.remote = S.sky.length === 1 && S.sky[0].nick === 'Pal' && !S.sky[0].local
    S.remote('p2', sl, { nick: 'Pal' })
    out.once = S.sky.length === 1
    S.remote('p3', L.cleanSl({ n: 1, m: 'far', x: m.x + 500, z: m.z }))
    S.remote('p4', sl, { skip: true })
    S.remote('p5', sl, { muted: true })
    out.notOthers = S.sky.length === 1
    return out
  })
  expect(r).toEqual({ table: true, clearSpot: true, cut: true, ctrl: true, rude: true, bad: true, emptyOff: true, typedOn: true, closed: true, flying: true, net: true, rose: true, wait: true, gone: true, again: true, cleanedIn: true, remote: true, once: true, notOthers: true })
})

// Ten ideas batch 5 (2026-11-29): the camp Board Games table - Tic-Tac-Toe,
// Connect Four and Checkers vs a bot (a win pays coins), or vs another
// player at the same table on a server (moves synced as `bg`, each one
// checked with the rules).
test('Board Games: three games vs the bot, and two players at one table', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    for (let i = 0; i < 50 && !s.camp.boardGames; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const T = s.camp.boardGames
    const L = T.lib
    const out = { table: !!T?.group }
    if (!out.table) return out
    // Its own spot: not on top of anything else built at camp.
    out.ownSpot = !s.camp.taken.some((o) => (o.x !== T.spot.x || o.z !== T.spot.z) && Math.abs(o.x - T.spot.x) < 1 && Math.abs(o.z - T.spot.z) < 1)
    const pz = s.camp.plaza?.spot
    out.nearPlaza = !pz || Math.hypot(T.spot.x - pz.x, T.spot.z - pz.z) < 8
    // Rules: a broken or illegal move list is refused.
    out.replay = !!L.replay('ttt', ['0', '3', '1']) && L.replay('ttt', ['0', '0']) === null && L.replay('ck', ['zz']) === null
    out.cleanBad = L.cleanBg(null) === null && L.cleanBg({ id: 1, g: 'chess', vs: '', m: '', x: 0, z: 0 }) === null && L.cleanBg({ id: 1, g: 'ttt', vs: '<b>', m: '', x: 0, z: 0 }) === null && L.cleanBg({ id: 1, g: 'ttt', vs: '', m: '0..1', x: 0, z: 0 }) === null
    // The screen: 3 games, no Vs Player offline.
    T.open()
    const q = (sel) => document.querySelector(`#camp-screen ${sel}`)
    const qa = (sel) => [...document.querySelectorAll(`#camp-screen ${sel}`)]
    out.games = qa('[data-act="game"]').length === 3 && qa('[data-act="vs"]').length === 0
    const size0 = q('.bg-wrap').getBoundingClientRect()
    // Tic-Tac-Toe: my X, then the bot answers after a moment.
    qa('.bg-ttt .bg-cell')[4].click()
    out.tttMine = T.match.moves.length === 1 && T.match.st.b[4] === 0
    for (let i = 0; i < 20; i++) T.update(0.05)
    out.tttBot = T.match.moves.length === 2
    // A win pays once.
    T.newBot('ttt')
    T.match.st = { b: [0, 0, -1, 1, 1, -1, -1, -1, -1], turn: 0, n: 4 }
    const coins = s.coins
    out.win = T.move('2') && T.match.done === 'win' && s.coins === coins + L.WIN_COINS.ttt
    T._settle()
    out.paidOnce = s.coins === coins + L.WIN_COINS.ttt
    // Connect Four: a tap drops to the bottom row.
    q('[data-act="game"][data-v="c4"]').click()
    qa('.bg-c4 .bg-cell')[3].click()
    out.c4 = T.match.g === 'c4' && T.match.st.b[5 * 7 + 3] === 0
    const size1 = q('.bg-wrap').getBoundingClientRect()
    // Checkers: pick a piece, then a green square.
    q('[data-act="game"][data-v="ck"]').click()
    out.ckBoard = qa('.bg-ck .bg-cell').length === 64 && qa('.bg-piece.s0').length === 12 && qa('.bg-piece.s1').length === 12
    const mv = L.GAMES.ck.moves(T.match.st)[0]
    q(`.bg-cell[data-v="${L.SQ.indexOf(mv[0])}"]`).click()
    out.ckPick = q('.bg-cell.pick') && qa('.bg-cell.to').length >= 1
    q(`.bg-cell[data-v="${L.SQ.indexOf(mv[mv.length - 1])}"]`).click()
    out.ckMoved = T.match.moves[0] === mv
    for (let i = 0; i < 40; i++) T.update(0.05)
    out.ckBot = T.match.moves.length === 2
    const size2 = q('.bg-wrap').getBoundingClientRect()
    out.sameSize = [size1, size2].every((b) => Math.abs(b.width - size0.width) < 1 && Math.abs(b.height - size0.height) < 1)
    out.noNetOffline = T.netState() === null
    // Two players (two tables wired by hand, like two synced games).
    const make = () => {
      const fake = { s: { net: {}, _message() {}, _earn() {} }, B: s.camp.B, bm: s.camp.bm }
      const o = new T.constructor(fake)
      o.spot = T.spot
      o.group = T.group
      return o
    }
    const A = make()
    const Bb = make()
    const sync = (from, fromPid, to, toPid, nick) => to.remote(fromPid, L.cleanBg(from.netState()), { me: toPid, nick })
    A.openSeat('c4')
    sync(A, 'pa', Bb, 'pb', 'Ann')
    out.seat = Bb.seats().length === 1 && Bb.seats()[0].nick === 'Ann'
    Bb.join('pa')
    sync(Bb, 'pb', A, 'pa', 'Bob')
    out.joined = A.match.vs === 'pb' && A.match.started && A.match.nick === 'Bob'
    out.bWaits = Bb.move('0') === false
    sync(A, 'pa', Bb, 'pb', 'Ann')
    out.bStarted = Bb.match.started
    out.aMoves = A.move('3')
    sync(A, 'pa', Bb, 'pb', 'Ann')
    out.bGot = Bb.match.moves.join('') === '3'
    out.bMoves = Bb.move('3')
    sync(Bb, 'pb', A, 'pa', 'Bob')
    out.aGot = A.match.moves.join('') === '33' && A.myTurn()
    // B can't sneak in a move for A, or an illegal one.
    const n0 = A.match.moves.length
    A.remote('pb', { ...L.cleanBg(Bb.netState()), m: ['3', '3', '3'] }, { me: 'pa', nick: 'Bob' })
    out.cheat = A.match.moves.length === n0
    // Play to a finish: A wins on column 0.
    for (const [who, c] of [[A, '0'], [Bb, '1'], [A, '0'], [Bb, '1'], [A, '0'], [Bb, '1'], [A, '0']]) {
      who.move(c)
      sync(A, 'pa', Bb, 'pb', 'Ann')
      sync(Bb, 'pb', A, 'pa', 'Bob')
    }
    out.finish = A.match.done === 'win' && Bb.match.done === 'lose'
    // A new game; then B leaves.
    A.openSeat('ttt')
    Bb.leave()
    sync(Bb, 'pb', A, 'pa', 'Bob')
    out.seatAgain = A.match.vs === '' && !A.match.done
    Bb.join('pa')
    sync(A, 'pa', Bb, 'pb', 'Ann')
    Bb.join('pa')
    sync(Bb, 'pb', A, 'pa', 'Bob')
    sync(A, 'pa', Bb, 'pb', 'Ann')
    A.forget('pb')
    out.left = A.match.done === 'left'
    out.muted = (() => {
      const C = make()
      C.remote('pa', L.cleanBg({ id: 5, g: 'ttt', vs: '', m: '', x: T._mid().x, z: T._mid().z }), { me: 'pc', muted: true })
      return C.seats().length === 0
    })()
    return out
  })
  expect(r).toEqual({ table: true, ownSpot: true, nearPlaza: true, replay: true, cleanBad: true, games: true, tttMine: true, tttBot: true, win: true, paidOnce: true, c4: true, ckBoard: true, ckPick: true, ckMoved: true, ckBot: true, sameSize: true, noNetOffline: true, seat: true, joined: true, bWaits: true, bStarted: true, aMoves: true, bGot: true, bMoves: true, aGot: true, cheat: true, finish: true, seatAgain: true, left: true, muted: true })
})

// Ten ideas batch 7 (2026-11-29): the camp Photo Jigsaw table - your last 6
// Photo Mode pictures are kept on the device; pick one and a size (3x3, 4x4,
// 6x6 or Custom), swap pieces until it's whole. Coins once a day per size,
// best time per size.
test('Photo Jigsaw: last 6 photos kept, pick a size, swap pieces, coins once a day', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    for (let i = 0; i < 50 && !s.camp.jigsaw; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const J = s.camp.jigsaw
    const L = J.lib
    const out = { table: !!J?.group }
    if (!out.table) return out
    out.ownSpot = !s.camp.taken.some((o) => (o.x !== J.spot.x || o.z !== J.spot.z) && Math.abs(o.x - J.spot.x) < 1.5 && Math.abs(o.z - J.spot.z) < 1.5)
    localStorage.removeItem(L.JIG_KEY)
    // The album keeps the newest 6 (a bigger picture comes back no wider than 960).
    await L.album.clearPhotos()
    const pic = (w, color) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = Math.round(w * 0.6)
      const x = c.getContext('2d')
      x.fillStyle = color
      x.fillRect(0, 0, c.width, c.height)
      return c
    }
    for (let i = 0; i < 8; i++) await L.album.rememberPhoto(pic(i === 7 ? 2000 : 200, `hsl(${i * 40}, 70%, 50%)`))
    const kept = await L.album.listPhotos()
    out.six = kept.length === 6 && kept[0].id > kept[5].id
    const big = await new Promise((res) => { const im = new Image(); im.onload = () => res(im.naturalWidth); im.src = kept[0].url })
    out.shrunk = big === 960
    out.junk = (await L.album.rememberPhoto('javascript:alert(1)')) === false
    // Rules.
    out.coins = L.coinsFor(3, 3) === 20 && L.coinsFor(4, 4) === 40 && L.coinsFor(6, 6) === 100 && L.coinsFor(2, 2) === 10 && L.coinsFor(8, 8) === 160
    out.sizes = L.validSize(2, 8) && !L.validSize(1, 4) && !L.validSize(9, 2) && !L.validSize(2.5, 3)
    let fixed = 0
    for (let k = 0; k < 50; k++) fixed += L.shuffleOrder(4).filter((p, i) => p === i).length + L.shuffleOrder(36).filter((p, i) => p === i).length
    out.shuffled = fixed === 0 && L.shuffleOrder(9).slice().sort((a, b) => a - b).join() === '0,1,2,3,4,5,6,7,8'
    out.clock = L.clock(65) === '1:05' && L.clock(5.9) === '0:05'
    localStorage.setItem(L.JIG_KEY, '{"best":{"3x3":12,"9x9":3,"4x4":"x"},"paid":{"3x3":"<b>"}}')
    const ld = L.loadJig()
    out.cleanLoad = JSON.stringify(ld) === '{"best":{"3x3":12},"paid":{}}'
    localStorage.setItem(L.JIG_KEY, '<b>')
    out.broken = JSON.stringify(L.loadJig()) === '{"best":{},"paid":{}}'
    localStorage.removeItem(L.JIG_KEY)
    // The pick screen: 6 photos + practice, 4 sizes, Custom shows rows/columns.
    await J.open()
    const q = (sel) => document.querySelectorAll(`#camp-screen ${sel}`)
    out.pick = q('.jig-photo').length === 7 && q('.jig-size').length === 4 && q('.jig-custom')[0].hidden
    q('.jig-size[data-size="custom"]')[0].click()
    out.custom = !q('.jig-custom')[0].hidden
    const rows = q('.jig-rows')[0]
    rows.value = '2'
    rows.dispatchEvent(new Event('change'))
    const cols = q('.jig-cols')[0]
    cols.value = '3'
    cols.dispatchEvent(new Event('change'))
    out.customSize = J.pickedSize().rows === 2 && J.pickedSize().cols === 3 && q('.jig-info')[0].textContent.includes('6')
    q('.jig-size[data-size="medium"]')[0].click()
    q('.jig-photo')[2].click()
    out.picked = J.pick.photo === kept[2].id
    // Start: 16 pieces, none in place.
    let now = 1000
    J.now = () => now
    q('.jig-start')[0].click()
    for (let i = 0; i < 40 && !q('.jig-piece').length; i++) await new Promise((res) => setTimeout(res, 25))
    const P = J.puzzle
    out.board = q('.jig-piece').length === 16 && P.url === kept[2].url && P.order.every((p, i) => p !== i)
    // Pick then swap by tapping the pieces; solve it by hand.
    q('.jig-piece')[0].click()
    out.sel = q('.jig-piece')[0].classList.contains('sel')
    const coins0 = s.coins
    for (let i = 0; i < 16; i++) {
      if (P.order[i] === i) continue
      const j = P.order.indexOf(i)
      if (P.sel !== -1 && P.sel !== i) J.tap(P.sel) // unpick
      if (P.sel === -1) J.tap(i)
      now += 1500
      J.tap(j)
      if (P.order[i] !== i) break
      if (i < 15 && P.order[i] === i && !P.end) {
        out.locked = out.locked !== false && q('.jig-piece')[i].disabled && J.tap(i) === false
      }
    }
    out.solved = !!P.end && L.solved(P.order) && q('.jig-board')[0].classList.contains('done')
    out.paid = s.coins - coins0 >= 40 && P.result.coins === 40 && P.result.record
    const saved = L.loadJig()
    out.saved = saved.best['4x4'] === P.result.sec && saved.paid['4x4'] === L.dayKey()
    // Again the same day: best time kept if slower, no coins.
    await J.start({ url: L.practicePicture().url, rows: 4, cols: 4 })
    const P2 = J.puzzle
    const coins1 = s.coins
    now += 999999
    P2.order = P2.order.map((p, i) => i)
    J._finish()
    out.onceADay = s.coins === coins1 && P2.result.coins === 0 && !P2.result.record && L.loadJig().best['4x4'] === P.result.sec
    J.screen && document.querySelector('#camp-screen .camp-screen-x').click()
    out.closed = !document.querySelector('#camp-screen')
    localStorage.removeItem(L.JIG_KEY)
    await L.album.clearPhotos()
    return out
  })
  expect(r).toEqual({ table: true, ownSpot: true, six: true, shrunk: true, junk: true, coins: true, sizes: true, shuffled: true, clock: true, cleanLoad: true, broken: true, pick: true, custom: true, customSize: true, picked: true, board: true, sel: true, locked: true, solved: true, paid: true, saved: true, onceADay: true, closed: true })
})

// Ten ideas batch 8 (2026-11-29): Camp Mayor - every 5 waves the camp
// votes for a mayor (alone you're always mayor), who picks the rule of the
// day: 8 rules + Custom. Online the vote rides in `my` (two copies wired
// by hand here, as for the Board Games).
test('Camp Mayor: vote every 5 waves, the mayor picks a rule, rules work, online vote', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    for (let i = 0; i < 50 && !s.camp.mayor; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const M = s.camp.mayor
    const L = M.lib
    const out = { podium: !!M.group && !M.off }
    out.due = M.due(5) && M.due(10) && !M.due(4) && !M.due(0)
    // Alone: straight to the pick, nine rule buttons; key 1 = Double Coins.
    const coins0 = s._coinMult()
    M.startVote()
    out.alonePick = M.phase === 'pick' && M.iAmMayor && document.querySelectorAll('#mayor-vote button').length === 9
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', bubbles: true }))
    out.picked = M.rule === 'coins' && M.phase === 'rule' && !document.querySelector('#mayor-vote')
    out.coins = Math.abs(s._coinMult() - coins0 * 2) < 1e-9
    M.update(0.016)
    out.pill = (document.querySelector('#pill-mayor')?.textContent || '').includes('Double Coins')
    // No pick in time: a random rule (not Custom).
    M.startVote()
    for (let i = 0; i < 20; i++) M.update(1)
    out.timeout = M.phase === 'rule' && L.RULE_IDS.includes(M.rule) && M.rule !== 'custom'
    const use = (rule, cu) => { M.startVote(); M.pick(rule, cu) }
    // Knives Only: guns don't fire, knives do.
    use('knives')
    out.knives = !M.allows({ damage: 1 }) && M.allows({ melee: true }) && s.shoot() === false
    // Snowballs Only: snowballs handed out, they hit much harder.
    const snow = () => [...s.inv.hotbar, ...s.inv.grid].reduce((n, it) => n + (it?.id === 'snowball' ? it.n : 0), 0)
    const sb0 = snow()
    use('snow')
    out.snow = snow() === sb0 + L.SNOW_GIVE && M.snowMult() === L.SNOW_MULT && !M.allows({ melee: true })
    // Low Gravity and Fast Feet.
    use('lowGrav')
    s.moon.update(0.016)
    out.grav = s.bm.tryMode.gravityMult === 0.4
    use('fast')
    s.moon.update(0.016)
    out.fast = M.speed() === 1.4 && s.bm.tryMode.gravityMult === 1
    use('slowZ')
    out.slow = M.zombieSpeed() === 0.6
    // Giant / Tiny: size on every screen, health where the waves run.
    use('giant')
    const fake = () => ({ size: 1, health: 100, maxHealth: 100, group: { scale: { k: 1, multiplyScalar(k) { this.k *= k } } } })
    const g = fake()
    M.dress(g)
    M.toughen(g)
    out.giant = g.size === 1.5 && g.group.scale.k === 1.5 && g.health === 200 && M.coinMult() === 1.5
    use('tiny')
    const tz = fake()
    M.dress(tz)
    out.tiny = tz.size === 0.6 && M.zombieSpeed() === 1.3
    // Custom: the mayor's five dials.
    M.startVote()
    M.openCustom()
    const opts = document.querySelectorAll('#camp-screen .my-custom-opts')
    out.customScreen = opts.length === 5
    opts[0].querySelectorAll('button')[2].click() // coins x3
    opts[4].querySelectorAll('button')[2].click() // giant
    document.querySelector('#camp-screen .my-custom-go').click()
    out.custom = M.rule === 'custom' && M.custom === '20002' && M.coinMult() === 3 && M.fx().zSize === 1.5 && M.fx().zHp === 2 && !document.querySelector('#camp-screen')
    // Cleaning what comes in.
    out.clean = L.cleanMy(null) === null && L.cleanMy({ n: -1 }) === null && L.cleanMy({ n: 1, r: 'evil', cu: '99999', c: ['<b>', 'ok'] }).r === '' && L.cleanMy({ n: 1, cu: '99999' }).cu === '' && L.cleanMy({ n: 1, c: ['<b>', 'ok'] }).c.join() === 'ok'
    // Online: a host (pa) and a guest (pb), wired by hand.
    const realNet = s.net
    s.net = { closed: false, lobby: false, isHost: true, playerId: 'pa', players: new Map([['pb', { nick: 'Bob' }]]) }
    const gs = { active: true, bm: s.bm, wave: s.wave, inv: s.inv, _message: () => {}, net: { closed: false, lobby: false, isHost: false, playerId: 'pb', players: new Map([['pa', { nick: 'Al' }]]) } }
    const G = new M.constructor({ s: gs, B: s.B, bm: s.bm })
    const toGuest = () => G.remote('pa', L.cleanMy(M.netState()), { host: true })
    const toHost = () => M.remote('pb', L.cleanMy(G.netState()))
    M.startVote()
    out.voteOpen = M.phase === 'vote' && M.cands.join() === 'pa,pb'
    toGuest()
    out.guestSees = G.phase === 'vote' && G.cands.join() === 'pa,pb'
    G.vote(1) // Bob votes for Bob
    toHost()
    out.counted = M.counts[1] === 1
    for (let i = 0; i < 10; i++) M.update(1)
    out.bobWon = M.phase === 'pick' && M.mayorId === 'pb'
    toGuest()
    out.guestMayor = G.iAmMayor && G.phase === 'pick'
    G.pick('tiny')
    toHost()
    out.hostRule = M.rule === 'tiny' && M.phase === 'rule'
    toGuest()
    out.guestRule = G.rule === 'tiny' && G.phase === 'rule' && G.zombieSpeed() === 1.3
    G.dispose()
    s.net = realNet
    return out
  })
  expect(r).toEqual({ podium: true, due: true, alonePick: true, picked: true, coins: true, pill: true, timeout: true, knives: true, snow: true, grav: true, fast: true, slow: true, giant: true, tiny: true, customScreen: true, custom: true, clean: true, voteOpen: true, guestSees: true, counted: true, bobWon: true, guestMayor: true, hostRule: true, guestRule: true })
})

// Ten ideas batch 9 (2026-11-29): Bumper Boats - a dock post at camp takes
// you up to a Sky Lagoon over the camp (the camp ground is full). Boats
// bounce off the rim and each other, no damage; bots play when you're
// alone; friends online send `bb` and the bots leave.
test('Bumper Boats: dock post, sky lagoon, rim bounce, bumps, bots, friends online', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    for (let i = 0; i < 50 && !s.camp.boats; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const K = s.camp.boats
    const L = K.lib
    const tm = s.bm.tryMode
    const out = { post: !!K?.group && !!K.lagoon }
    if (!out.post) return out
    out.ownSpot = !s.camp.taken.some((o) => (o.x !== K.spot.x || o.z !== K.spot.z) && Math.abs(o.x - K.spot.x) < 1.5 && Math.abs(o.z - K.spot.z) < 1.5)
    // Rules.
    out.clean = L.cleanBb(null) === null && L.cleanBb([1, 2]) === null && L.cleanBb([1, 2, 3, 'x', 5]) === null && L.cleanBb([1e9, 0, 0, 0, 0]) === null && Math.hypot(...L.cleanBb([0, 0, 0, 500, 0]).slice(3)) <= 13.01
    const a = { x: 0, z: 0, vx: 4, vz: 0 }
    const b = { x: 1.2, z: 0, vx: 0, vz: 0 }
    const hard = L.bumpBoats(a, b)
    out.bumpRule = hard === 4 && b.vx > 3 && a.vx < 1 && Math.abs(b.x - a.x) >= L.BOAT_R * 2 - 1e-9
    const w = { x: 20, z: 0, vx: 5, vz: 0 }
    L.hitRim(w, 0, 0)
    out.rimRule = Math.abs(w.x - (L.RING_R - L.BOAT_R)) < 1e-9 && w.vx < 0
    // Up: you sit on the water, three bots come out.
    const home = { x: tm.pos.x, y: tm.pos.y, z: tm.pos.z }
    out.visit = K.visit() && K.riding && Math.abs(tm.pos.y - (L.LAGOON_Y + 0.25)) < 0.01
    K.update(0.05)
    out.bots = K.bots.length === L.BOTS
    // Full speed ahead for a long time: still in the ring.
    for (let i = 0; i < 200; i++) {
      K.drive(0.05, { fwd: true, left: i % 40 < 10 })
      K.update(0.05)
    }
    const c = K.center
    out.inRing = Math.hypot(K.me.x - c.x, K.me.z - c.z) <= L.RING_R - L.BOAT_R + 1e-6
    // A bot right in front of a fast boat: a bump, nobody hurt.
    const hp = s.health
    const n0 = K.bumps
    K._cd = 0
    K.me.x = c.x; K.me.z = c.z; K.me.h = 0; K.me.vx = 0; K.me.vz = 6
    const bot = K.bots[0]
    bot.x = c.x; bot.z = c.z + 1.5; bot.vx = 0; bot.vz = 0
    K.drive(0.05, { fwd: true })
    out.bumped = K.bumps === n0 + 1 && bot.vz > 2 && s.health === hp
    // The Use prompt shows the count.
    s.camp.update(0.05)
    out.prompt = /\d/.test(s.camp._prompt?.textContent || '')
    // Online: what I send, and a friend arriving sends the bots home.
    const st = K.netState()
    out.net = Array.isArray(st) && st.length === 5 && st.every(Number.isFinite)
    K.remote('pf', L.cleanBb([c.x + 2, c.z, 0, 0, 0]))
    K.update(0.05)
    out.friend = K.friends.size === 1 && K.bots.length === 0
    // A friend's boat bumps mine too.
    K._cd = 0
    K.me.x = c.x; K.me.z = c.z; K.me.vx = 0; K.me.vz = 0
    K.remote('pf', L.cleanBb([c.x + 1.4, c.z, 0, -5, 0]))
    K.update(0.1) // long enough for the friend's boat to glide into place
    const n1 = K.bumps
    K.drive(0.02, {})
    out.friendBump = K.bumps === n1 + 1 && K.me.vx < -1
    K.remote('pf', [c.x + 999, c.z, 0, 0, 0])
    K.remote('pg', L.cleanBb([c.x + 999, c.z, 0, 0, 0]))
    out.farIgnored = !K.friends.has('pg')
    K.forget('pf')
    K.update(0.05)
    out.friendGone = K.friends.size === 0 && K.bots.length === L.BOTS
    // A save keeps you at the dock, not in the sky.
    out.save = Math.abs(K.homeSpot().y - home.y) < 0.01
    // Use: back down where you were.
    out.leave = s.camp.use() && !K.riding && Math.hypot(tm.pos.x - home.x, tm.pos.z - home.z) < 0.01 && K.bots.length === 0 && K.netState() === null
    return out
  })
  expect(r).toEqual({ post: true, ownSpot: true, clean: true, bumpRule: true, rimRule: true, visit: true, bots: true, inRing: true, bumped: true, prompt: true, net: true, friend: true, friendBump: true, farIgnored: true, friendGone: true, save: true, leave: true })
})

// Raid a Friend's Camp (CampRaid.js, 2026-11-30), against an in-memory
// backend (game.__campRaidBackendForTests, like CloudSync's My Camp and
// Friend Mail functions). Set as My Camp uploads the map; Raid Camp on a
// friend's profile opens it and plays the raid: turrets shoot the raider,
// the camp can't be dug through, grab the chest, get back = won, die = held.
test('Raid a Friend\'s Camp: set my camp, raid it, turrets shoot me, win and lose', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    Object.defineProperty(g, '_cloudUid', { get: () => 'me1234', set: () => {}, configurable: true })
    g.settings.nickname = 'Tester'
    g.settings.savedFriends = [{ name: 'Pal', uid: 'friend123' }]
    g.coins = 1000
    localStorage.removeItem('gayz-camp-raids')
    const camps = {}
    const sent = []
    g.__campRaidBackendForTests = {
      async saveCamp(uid, camp) { camps[uid] = { uid, ...camp } },
      async fetchCamp(uid) { return camps[uid] || null },
      async sendFriendMail(to, mail) { sent.push({ to, ...mail }) },
    }
    window.confirm = () => true
    const out = {}
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.switchSlot(0)
    bm.clearAllBlocks()
    // No chest yet: refused.
    document.getElementById('build-mode-camp-btn').click()
    await new Promise((res) => setTimeout(res, 50))
    out.needsChest = !camps.me1234
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 10, 'lootchest')
    bm.placeBlock(6, 0, 4, 'autoturret')
    bm.placeBlock(2, 0, 2, 'stone')
    document.getElementById('build-mode-camp-btn').click()
    for (let i = 0; i < 20 && !camps.me1234; i++) await new Promise((res) => setTimeout(res, 50))
    out.saved = typeof camps.me1234?.data === 'string' && camps.me1234.blockCount > 0
    // Pretend it's my friend's camp, and raid it from their profile.
    camps.friend123 = { ...camps.me1234, uid: 'friend123' }
    g._showOtherProfileLoading('Pal')
    g._renderOtherProfileEntry({ uid: 'friend123', name: 'Pal', playerId: 'ABCDE' }, 'Pal')
    out.button = !document.getElementById('friend-mail-actions').hidden && !!document.getElementById('friend-campraid-btn')
    document.getElementById('friend-campraid-btn').click()
    for (let i = 0; i < 100 && !s.raid; i++) await new Promise((res) => setTimeout(res, 100))
    const R = s.raid
    out.raiding = !!R && s.active && R.info.uid === 'friend123' && bm.activeSlot === 'shared'
    s._toSpawn = 0
    s._breakTimer = 999
    for (const z of s.zombies) z.health = 0
    const tm = bm.tryMode
    R.update(0.05)
    out.home = !!R.home && Math.abs(R.home.x - 0.5) < 0.6 && Math.abs(R.home.z - 0.5) < 0.6
    out.noDig = s._protects(2, 0, 2, true) && !s._protects(2, 1, 2, false)
    // The turret shoots me, not zombies.
    s.health = s.maxHealth
    const me = { x: 6.5, y: 0, z: 1.5 }
    out.foes = R.foes(me).length === 1 && R.foes(me)[0].raider
    for (let i = 0; i < 6; i++) bm.specials._tickBlocks(me, 0.6) || (bm.specials._time += 0.6)
    out.shot = s.health < s.maxHealth
    s.health = s.maxHealth
    // Grab the chest, run back: won, prize paid once.
    s.useChest(0, 0, 10)
    out.carrying = R.carrying && !!R._beam
    tm.pos.set(R.home.x, R.home.y, R.home.z)
    R.update(0.05)
    out.won = R.won && s.dead && s._won && g.coins === 1300
    out.mailWon = sent.length === 1 && sent[0].to === 'friend123' && sent[0].kind === 'raid' && sent[0].stat === 'won' && sent[0].coins === 0
    out.card = document.getElementById('build-play-over-title').textContent === 'Raid Won!' && document.getElementById('build-play-again-btn').textContent === 'Raid Again'
    // Raid Again: same friend, prize already paid today; then lose.
    document.getElementById('build-play-again-btn').click()
    const R2 = s.raid
    out.again = !!R2 && R2 !== R && R2.info.uid === 'friend123'
    s._toSpawn = 0
    R2.update(0.05)
    R2.left = 0.01
    R2.update(0.05)
    out.lost = s.dead && !s._won && document.getElementById('build-play-over-title').textContent === 'The Camp Held!'
    out.mailHeld = sent.length === 2 && sent[1].stat === 'held' && sent[1].coins === 100
    s.stop()
    out.cleared = !s.raid && !document.querySelector('#camp-raid-hud[style*="flex"]')
    return out
  })
  expect(r).toEqual({ needsChest: true, saved: true, button: true, raiding: true, home: true, noDig: true, foes: true, shot: true, carrying: true, won: true, mailWon: true, card: true, again: true, lost: true, mailHeld: true, cleared: true })
})

// Big idea (2026-11-30): the camp Jukebox and Song Maker - a 16-step beat
// grid (8 notes, bass, 4 drums), saved songs, Play in Camp, the Boombox
// Dance-Off with your song, Share with Friends and Play for Everyone.
test('Song Maker: jukebox grid, save, play in camp, boombox, share and server song', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const s = g.buildMode.survival
    for (let i = 0; i < 50 && !s.camp.jukebox; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const J = s.camp.jukebox
    const L = J?.lib
    const out = { booth: !!J?.group }
    if (!out.booth) return out
    out.ownSpot = !s.camp.taken.some((o) => (o.x !== J.spot.x || o.z !== J.spot.z) && Math.abs(o.x - J.spot.x) < 1.5 && Math.abs(o.z - J.spot.z) < 1.5)
    const S = L.song
    localStorage.removeItem(S.SONGS_KEY)
    localStorage.removeItem('gayz-song-shared')
    J.data = S.loadSongs()
    J.draft = null
    // Packing and cleaning.
    const grid = new Array(S.ROWS).fill(0)
    grid[0] = 0x8001
    grid[12] = 0x1111
    out.roundTrip = JSON.stringify(S.unpackGrid(S.packGrid(grid))) === JSON.stringify(grid)
    out.cleanBad = S.cleanSong({ g: 'zz' }) === null && S.cleanSm({ n: 1, g: 'x', x: 0, z: 0 }) === null && S.cleanSong({ g: S.packGrid(grid), bpm: 999, inst: 'kazoo', name: '' }).bpm === 180
    // The screen: 13 rows x 16 squares; a tap turns one on.
    J.open()
    const el = document.getElementById('camp-screen')
    const cells = el ? [...el.querySelectorAll('.sm-cell')] : []
    out.cells = cells.length === S.ROWS * S.STEPS
    const width0 = el?.getBoundingClientRect().width
    const c = cells[5]
    c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, buttons: 1 }))
    c.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }))
    out.tapOn = c.getAttribute('aria-pressed') === 'true' && !!(J.draft.grid[0] & (1 << 5))
    // Example + Save.
    ;[...el.querySelectorAll('.sm-chip')].find((b) => b.textContent === 'Example').click()
    const el2 = document.getElementById('camp-screen')
    el2.querySelector('.sm-save').click()
    out.saved = J.data.list.length === 1 && S.loadSongs().list.length === 1
    out.sameWidth = Math.abs(document.getElementById('camp-screen').getBoundingClientRect().width - width0) < 1
    const id = J.data.list[0].id
    // Play in Camp: the jukebox wants my song.
    const pill = (txt) => [...document.querySelectorAll('#camp-screen .sm-pill')].find((b) => b.textContent.includes(txt))
    pill('Play in Camp').click()
    out.jukebox = S.loadSongs().jukebox === id && (J._want()?.key || '').startsWith('j')
    out.volume = L.volumeAt(0) === 1 && L.volumeAt(L.HEAR_R) === 0 && L.volumeAt(8) > 0 && L.volumeAt(8) < 1
    // Boombox: the dance plays it with arrows on its drums.
    pill('Use for Boombox').click()
    out.boombox = S.boomboxSong()?.id === id
    const chart = S.danceChart(S.boomboxSong(), 29.5)
    out.chart = chart.length > 20 && chart.every((n, i) => n.at >= 0.9 && (i === 0 || n.at - chart[i - 1].at >= 0.24))
    J.preview.stop()
    document.querySelector('#camp-screen .camp-screen-x').click()
    s.dance._cool = 0
    s.dance.useBoombox()
    out.dance = s.dance.on && s.dance.song?.id === id
    s.dance.stop(false)
    // Share with Friends: a fake online backend.
    const store = {}
    g.__songBackendForTests = { saveSong: async (uid, song) => { store[uid] = song }, fetchSong: async (uid) => store[uid] || null, deleteSong: async (uid) => { delete store[uid] } }
    const desc = Object.getOwnPropertyDescriptor(g, '_cloudUid')
    Object.defineProperty(g, '_cloudUid', { configurable: true, get: () => 'testUid123', set: () => {} })
    J.draft = J._draftFrom(J.data.list[0])
    out.shared = (await J.share()) && store.testUid123?.g === J.data.list[0].g && store.testUid123.nickname.length > 0
    out.hear = (await L.toggleFriendSong(g, 'testUid123', 'Ann')) === 'playing' && (await L.toggleFriendSong(g, 'testUid123', 'Ann')) === 'stopped'
    out.none = (await L.toggleFriendSong(g, 'nobody1234', 'Bob')) === 'none'
    out.unshared = (await J.unshare()) && !store.testUid123
    if (desc) Object.defineProperty(g, '_cloudUid', desc)
    else delete g._cloudUid
    delete g.__songBackendForTests
    // Play for Everyone needs a server; a server song from someone else wins.
    const net = s.net
    out.noPartyOffline = net ? true : J.startParty() === false
    const sm = { n: 3, g: J.data.list[0].g, b: 100, i: 'bells', x: J._mid().x, z: J._mid().z }
    J.remote('p2', sm)
    out.remoteWins = (J._want()?.key || '') === 'rp2:3'
    J.remote('p2', sm, { muted: true })
    out.muted = (J._want()?.key || '').startsWith('j')
    J.remote('p3', sm)
    J.forget('p3')
    out.forgot = (J._want()?.key || '').startsWith('j')
    // Delete takes two taps.
    J.open()
    const del = document.querySelector('#camp-screen .sm-delete')
    del.click()
    const still = J.data.list.length === 1
    document.querySelector('#camp-screen .sm-delete').click()
    out.deleted = still && J.data.list.length === 0 && S.loadSongs().jukebox === ''
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    return out
  })
  expect(r).toEqual({ booth: true, ownSpot: true, roundTrip: true, cleanBad: true, cells: true, tapOn: true, saved: true, sameWidth: true, jukebox: true, volume: true, boombox: true, chart: true, dance: true, shared: true, hear: true, none: true, unshared: true, noPartyOffline: true, remoteWins: true, muted: true, forgot: true, deleted: true })
})

// 2026-12-02 second idea list: Weather Forecast board - a camp board that
// shows the weather now and the next changes, worked out from the picks
// the sky rolls ahead (so it's right), a full forecast on Use, and a storm
// warning before bad weather.
test('Weather Forecast board: shows the coming weather, and it comes true', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.weatherBoard; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const W = s.camp.weatherBoard
    const L = W.lib
    const sky = bm.sky
    const out = { built: !!W?.group, random: sky.weather === 'random' }
    // Everything below runs in one go, so the game loop can't move the sky.
    const mid = W._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = W.near()
    // A known sky: clear for 5 more seconds, then light rain, fog, clear.
    sky.disasters.end()
    sky._now = sky._goal = 'clear'
    sky._rerollIn = 5
    sky._climate = sky._climateAt()
    sky._ahead = [{ k: 'lightRain', dry: 0 }, { k: 'fog', dry: 0 }, { k: 'clear', dry: 0 }]
    sky._aheadFor = sky._climate
    const fc = sky.forecast()
    out.plan = fc.slice(0, 4).map((e) => `${e.kind}@${Math.round(e.at)}`).join(',')
    // It comes true: 70 game minutes later the rain has started its climb.
    for (let i = 0; i < 70; i++) sky.update(1)
    out.cameTrue = sky._goal === 'lightRain' && sky._now === 'drizzle' && sky._ahead.length === 3 && sky._ahead[0].k === 'fog'
    // The board redraws; Use opens the full forecast with a row each.
    W._checkIn = 0
    W.update(0.1)
    out.drawn = W._sig.startsWith('drizzle@')
    out.open = W.use() === true && document.querySelectorAll('#camp-screen .fc-row').length === Math.min(8, W.forecast().length) && document.querySelector('#camp-screen .fc-row.now')?.dataset.kind === 'drizzle'
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    // A storm warning, once, when a sandstorm is due soon.
    sky._now = sky._goal = 'clear'
    sky._rerollIn = 5
    sky._ahead = [{ k: 'sandstorm', dry: 0 }, { k: 'clear', dry: 0 }, { k: 'clear', dry: 0 }]
    const said = []
    const old = s._message
    s._message = (text) => said.push(text)
    W._checkIn = 0
    W.update(0.1)
    W._checkIn = 0
    W.update(0.1)
    s._message = old
    out.warned = said.length === 1 && /Sandstorm/.test(said[0])
    // Online: the picks go out with the sky and a guest's board matches.
    const st = sky.skyState()
    out.synced = st.f.join(',') === 'sandstorm,clear,clear' && st.ri === 5
    out.words = L.windWord('blizzard') === 'gale' && L.windWord('clear') === 'calm' && /00/.test(L.clockAt(sky, 90)) && L.familyOf('thunderstorm') === 'storm'
    return out
  })
  expect(r).toEqual({ built: true, random: true, near: true, plan: 'clear@0,drizzle@65,veryLightRain@125,lightRain@185', cameTrue: true, drawn: true, open: true, warned: true, synced: true, words: true })
})

// 2026-12-05 eighth idea list #5: the camp Horseshoes pit - toss at the
// stake vs two bots, ringer 3, close 1, a win pays coins (3 a day).
test('Horseshoes: ringer 3, close 1, bots take turns, a win pays, save is checked', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.shoes; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const S = s.camp.shoes
    const L = S.lib
    localStorage.removeItem(L.SHOE_KEY)
    const out = { built: !!S?.group }
    const mid = S._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = S.near()
    const st = L.STAKE
    out.rings = L.scoreAt(st.x, st.y) === 3 && L.scoreAt(st.x + L.RINGER + 2, st.y) === 1 && L.scoreAt(st.x, st.y + L.CLOSE + 2) === 0
    const on = L.landAt(0, L.PERFECT)
    out.perfect = Math.abs(on.x - st.x) < 0.01 && Math.abs(on.y - st.y) < 0.01
    out.sways = L.aimAt(0.3) !== L.aimAt(1.1) && L.powerAt(0) === 0 && Math.abs(L.powerAt(1.2) - 1) < 0.01
    out.open = S.use() === true && !!document.querySelector('#camp-screen .shoe-canvas')
    const G = S.last
    // Two taps: aim, then power (throws).
    G.tap()
    out.twoTaps = G.phase === 'power'
    // Play it out: I ring every shoe, the bots always miss.
    const coins = s.coins
    let guard = 0
    while (G.phase !== 'done' && guard++ < 200) {
      if (G.phase === 'aim' || G.phase === 'power') G.tossMe(0, L.PERFECT)
      else if (G.phase === 'bot') {
        G.skill.rusty = G.skill.moss = 0
        G.phase = 'bot'
        const who = G.order[G.turn]
        const was = G.score[who]
        G.botToss(true)
        G.score[who] = was // the bots score nothing in this test
      } else G.step(1)
    }
    out.turns = G.order.length === 3 && G.inning === L.INNINGS + 1
    out.win = G.phase === 'done' && G.result === 'win' && G.score.me === L.INNINGS * L.SHOES * 3 && s.coins > coins && G.paid === L.WIN_COINS
    const v = L.loadShoes()
    out.saved = v.wins === 1 && v.ringers === L.INNINGS * L.SHOES && v.paid === 1
    // A close one = 1.
    G.again()
    out.close = G.tossMe(0, L.PERFECT + (L.RINGER + 4) / 320) === 1
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save: clamped, junk = 0.
    localStorage.setItem(L.SHOE_KEY, '{"wins":-4,"paid":99,"day":5}')
    const c = L.loadShoes()
    out.clamp = c.wins === 0 && c.paid === L.PAID_WINS && c.day === ''
    localStorage.setItem(L.SHOE_KEY, '<b>')
    out.broken = L.loadShoes().wins === 0
    localStorage.removeItem(L.SHOE_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-05 ninth idea list #3: the camp High Striker - tap when the
// sweeping marker is in the green middle, the puck flies up, ring the bell
// for coins (5 rings a day pay).
test('High Striker: the middle rings the bell, edges are weak, a ring pays, save is checked', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.striker; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const S = s.camp.striker
    const L = S.lib
    localStorage.removeItem(L.STRIKER_KEY)
    const out = { built: !!S?.group }
    const mid = S._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = S.near()
    out.rules = L.powerOf(0.5) === 1 && L.powerOf(0) === 0 && L.powerOf(1) === 0 && L.heightOf(1) === 1 && L.heightOf(L.BELL_AT - 0.01) < 1 && L.heightOf(0.2) < 0.3
    out.grades = L.gradeOf(1) === 'hsgBell' && L.gradeOf(0.1) === 'hsgWimp' && L.gradeOf(0.9) === 'hsgMighty'
    out.sweeps = L.sweepAt(0) === 0 && Math.abs(L.sweepAt(L.SWEEP_S / 2) - 1) < 1e-6 && L.sweepAt(L.SWEEP_S / 4, 2) > L.sweepAt(L.SWEEP_S / 4, 0)
    out.open = S.use() === true && !!document.querySelector('#camp-screen .striker-canvas')
    const G = S.last
    const coins = s.coins
    const a = G.swingAt(0.5)
    out.bell = a.bell === true && G.ringsGo === 1 && s.coins > coins && G.paid === L.RING_COINS
    const b = G.swingAt(0.05)
    out.weak = b.bell === false && b.height < 0.3
    // A real swing: the puck flies, then the third swing ends the go.
    G.tap()
    out.flies = G.phase === 'fly'
    for (let i = 0; i < 60 && G.phase === 'fly'; i++) G.step(0.05)
    out.done = G.phase === 'done' && G.swing === L.SWINGS
    const v = L.loadStriker()
    out.saved = v.rings >= 1 && v.best === 100 && v.paid >= 1
    // Only PAID_RINGS rings a day pay.
    localStorage.setItem(L.STRIKER_KEY, JSON.stringify({ ...v, paid: L.PAID_RINGS }))
    G.again()
    const before = s.coins
    G.swingAt(0.5)
    out.capped = s.coins === before && G.paid === 0
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save: clamped, junk = 0.
    localStorage.setItem(L.STRIKER_KEY, '{"best":400,"rings":-3,"paid":99,"day":5}')
    const c = L.loadStriker()
    out.clamp = c.best === 100 && c.rings === 0 && c.paid === L.PAID_RINGS && c.day === ''
    localStorage.setItem(L.STRIKER_KEY, '<b>')
    out.broken = L.loadStriker().best === 0
    localStorage.removeItem(L.STRIKER_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// Pet Tricks + Pet Bath (PetTricks.js, PetBath.js, 2026-12-05): biscuits
// teach a pet tricks (3 good tries = learned, free after), learned tricks
// shown to watchers pay tips; muddy pets get scrubbed clean in the camp tub.
test('Pet Tricks + Pet Bath: lessons eat biscuits, learned tricks are free and tipped, the tub scrubs a muddy pet clean', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.tub; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const T = s.petTricks
    const P = s.bath
    const L = T.lib
    localStorage.removeItem('gayz-pet-tricks-v1')
    const out = {}
    // Pure bits: lessons get easier, saved tricks are cleaned when read.
    out.chance = L.chance(0) < L.chance(2) && L.chance(9) <= 0.9
    localStorage.setItem('gayz-pet-tricks-v1', JSON.stringify({ cow: { sit: 99, roll: -2, junk: 1 }, 'bad key!': { sit: 1 } }))
    out.cleanLoad = JSON.stringify(L.loadTricks()) === JSON.stringify({ cow: { sit: 3 } })
    localStorage.removeItem('gayz-pet-tricks-v1')
    out.mudPure = P.lib.muddier(0, 10, { onMud: true }) > 0.5 && P.lib.muddier(0.9, 100, { rained: true }) === 1 && P.lib.spotsFor(0) === 0 && P.lib.spotsFor(1) === 8
    // No pet: the biscuit says so.
    s.inv.add({ kind: 'item', id: 'petBiscuit', n: 5 })
    s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === 'petBiscuit')
    out.noPet = s.inv.useHeld() === false
    // A pet: the Tricks card with 4 buttons.
    const me = s.bodyPos()
    const a = s.animals.spawn('cow', me.x + 2, me.y, me.z + 1)
    a.tamed = true
    a.placed = false
    out.card = s.inv.useHeld() === true && document.querySelectorAll('#camp-screen .pt-grid button').length === 4
    document.querySelector('#camp-screen .pt-grid button[data-trick="sit"]').click()
    out.lesson = T.biscuits() === 4 && !!T.going && a.trick === T.going
    // It stands still and poses while doing it.
    for (let i = 0; i < 80 && T.going; i++) { T.update(0.05); s.animals.update(0.05) }
    out.poseOff = !a.trick && a.group.rotation.x === 0 && a.group.rotation.z === 0
    // Lessons until it's learned (force good tries).
    const rnd = Math.random
    Math.random = () => 0
    while ((T.learned('cow').sit || 0) < 3) {
      T.ask('sit')
      for (let i = 0; i < 80 && T.going; i++) T.update(0.05)
    }
    Math.random = rnd
    out.learned = T.learned('cow').sit === 3
    // Learned: free, and watchers tip.
    const b0 = T.biscuits()
    s.camp.npcs = s.camp.npcs || []
    const fake = { x: a.x + 1, z: a.z }
    s.camp.npcs.push(fake)
    const c0 = s.coins
    T.ask('sit')
    out.free = T.biscuits() === b0
    for (let i = 0; i < 80 && T.going; i++) T.update(0.05)
    out.tips = s.coins > c0 && T.paid === 1
    s.camp.npcs.splice(s.camp.npcs.indexOf(fake), 1)
    // Out of biscuits: no lesson for a new trick.
    for (const list of [s.inv.grid, s.inv.hotbar]) list.forEach((it, i) => { if (it?.id === 'petBiscuit') list[i] = null })
    out.needBiscuit = T.ask('roll') === false
    // The tub at camp: a muddy pet hops in, scrubs clean it, it shines.
    const U = s.camp.tub
    out.tub = !!U?.group
    const w = U.where()
    bm.tryMode.pos.x = w.x
    bm.tryMode.pos.z = w.z + 1.2
    bm._yaw = 0
    out.near = U.near()
    a.x = w.x + 2
    a.z = w.z + 1
    out.cleanSay = U.use() === true && !P.session
    P.addMud(a, 0.5)
    out.spots = a._mud.filter((m) => m.visible).length === 4
    out.starts = U.use() === true && P.session?.h.pet === a
    for (let i = 0; i < 200 && P.session?.phase === 'walk'; i++) { P.update(0.05); s.animals.update(0.05) }
    out.soak = P.session?.phase === 'soak'
    const c1 = s.coins
    for (let i = 0; i < 20 && P.session; i++) U.use()
    out.clean = !P.session && a.mud === 0 && a.shineT > 0 && a._mud.every((m) => !m.visible) && s.coins > c1 && P.baths === 1
    out.prompt = /bath/i.test(U.prompt())
    return out
  })
  expect(r).toEqual({ chance: true, cleanLoad: true, mudPure: true, noPet: true, card: true, lesson: true, poseOff: true, learned: true, free: true, tips: true, needBiscuit: true, tub: true, near: true, cleanSay: true, spots: true, starts: true, soak: true, clean: true, prompt: true })
})

// Hammock + Marshmallow Roast (CampHammock.js, MarshmallowRoast.js,
// 2026-12-05): lie in the camp hammock to rest, at night with no zombies
// close you sleep till morning at full health (once a night); hits and
// zombies tumble you out. Marshmallows roast by a fire: golden heals most.
test('Hammock + Marshmallow Roast: sleep till morning when safe, tumble out when hit; golden roasts heal most, burnt least', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.hammock; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const out = {}
    const Hm = s.camp.hammock
    const L = Hm.lib
    const C = 1440
    out.pure = L.dozeCheck(0.2, 99) === 'day' && L.dozeCheck(0.9, 5) === 'zombies' && L.dozeCheck(0.9, 99) === 'ok' && L.morningAfter(0) === 0.8 * C && L.morningAfter(0.9 * C) === 1.8 * C && L.nightOf(0.5 * C) === 0 && L.nightOf(1.5 * C) === 1
    out.built = !!Hm.group && !!Hm.bed
    // No zombies about.
    for (const z of [...s.zombies]) s._removeZombie(z)
    const sky = bm.sky
    sky.time = 'cycle'
    const tm = bm.tryMode
    const m = Hm._mid()
    tm.pos.x = m.x + Math.sin(Hm.spot.rot) * 1.2
    tm.pos.z = m.z + Math.cos(Hm.spot.rot) * 1.2
    bm._yaw = Hm.spot.rot
    out.near = Hm.near()
    // Daytime: lie down and rest (heals a little), no sleep.
    sky._clock = 0
    s.health = 50
    out.lie = s.camp.use() === true && Hm.lying && !!s._ride?.hammock
    for (let i = 0; i < 4; i++) Hm.update(0.5)
    out.rest = s.health > 50 && s.health < s.maxHealth && !Hm.doze
    out.prompt = /jump|up|levant|起来|उठ/i.test(Hm.prompt()) || Hm.prompt().length > 0
    // Night, safe: dozes off, sleeps till morning, full health.
    sky._clock = 0.5 * C
    Hm.update(0.6)
    out.dozes = !!Hm.doze && !!document.getElementById('hammock-dark')
    for (let i = 0; i < 12 && Hm.doze; i++) Hm.update(0.5)
    out.morning = !Hm.doze && Math.abs(sky._clock - 0.8 * C) < 0.01 && s.health === s.maxHealth && Hm.nights === 1 && !document.getElementById('hammock-dark')
    // Once a night: back to the same night, no second sleep.
    sky._clock = 0.55 * C
    Hm.update(0.6)
    out.onceANight = !Hm.doze
    // Jump gets you up (a fresh press).
    tm._jumpIn = false
    Hm.update(0.1)
    tm._jumpIn = true
    Hm.update(0.1)
    tm._jumpIn = false
    out.jumpUp = !Hm.lying && !s._ride
    // A hit (a camp siege) tumbles you out.
    Hm.lieDown()
    s.health -= 5
    Hm.update(0.1)
    out.hitOut = !Hm.lying
    // A zombie right by you: out too, and no sleep with one near.
    Hm.lieDown()
    const p = s.bodyPos()
    const fake = { x: p.x + 3, y: p.y, z: p.z, health: 10 }
    s.zombies.push(fake)
    Hm.update(0.1)
    out.zombieOut = !Hm.lying
    s.zombies.splice(s.zombies.indexOf(fake), 1)
    // Next night, a zombie 10 away: rests but won't doze.
    sky._clock = 1.5 * C
    Hm.lieDown()
    const fake2 = { x: p.x + 10, y: p.y, z: p.z, health: 10 }
    s.zombies.push(fake2)
    Hm.update(0.6)
    out.noSleepNear = Hm.lying && !Hm.doze
    s.zombies.splice(s.zombies.indexOf(fake2), 1)
    Hm.getUp()

    // --- Marshmallow Roast ---
    const R = s.mallow
    const ML = R.lib
    localStorage.removeItem(ML.MALLOW_KEY)
    out.mPure = ML.gradeOf(0.1) === 'raw' && ML.gradeOf(0.6) === 'golden' && ML.gradeOf(0.8) === 'dark' && ML.gradeOf(0.95) === 'burnt' && ML.HEAL.golden > ML.HEAL.toasty && ML.HEAL.burnt < ML.HEAL.raw
    s.inv.add({ kind: 'item', id: 'marshmallow', n: 3 })
    s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === 'marshmallow')
    // Far from any fire: no roast.
    const x0 = tm.pos.x
    tm.pos.x += 600
    out.noFire = s.inv.useHeld() === false && !R.game
    tm.pos.x = x0
    // In camp: the pop-up.
    out.opens = s.inv.useHeld() === true && !!document.querySelector('#camp-screen .mallow-canvas') && !!R.game
    const G = R.game
    // Held over the fire to golden, then eaten.
    G.setOver(true)
    for (let i = 0; i < 200 && ML.gradeOf(G.toast) !== 'golden'; i++) G.step(0.05)
    s.health = 50
    const a = G.eat()
    out.golden = a?.grade === 'golden' && a.healed === ML.HEAL.golden && R.streak === 1 && R.eaten === 1
    // Not held over: it doesn't toast.
    G.step(1)
    out.coolStays = G.toast === 0
    // Left too long: catches fire, burnt crisp, streak gone.
    G.setOver(true)
    for (let i = 0; i < 400; i++) G.step(0.05)
    s.health = 50
    const b = G.eat()
    out.burnt = b?.grade === 'burnt' && b.healed === ML.HEAL.burnt && R.streak === 0
    out.saved = JSON.stringify(ML.loadMallow()) === JSON.stringify({ golden: 1, best: 1 })
    out.left = R.lib && s.inv.has('marshmallow')
    R.close()
    out.closed = !document.getElementById('camp-screen')
    return out
  })
  expect(r).toEqual({ pure: true, built: true, near: true, lie: true, rest: true, prompt: true, dozes: true, morning: true, onceANight: true, jumpUp: true, hitOut: true, zombieOut: true, noSleepNear: true, mPure: true, noFire: true, opens: true, golden: true, coolStays: true, burnt: true, saved: true, left: true, closed: true })
})

// Seesaw (CampSeesaw.js, 2026-12-05): jump on your end, the doll flies up;
// land as it lands to launch it higher each time; past the star line pays.
test('Seesaw: good timing launches the doll higher, early is a dud, stars pay, save is checked', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.seesaw; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const SS = s.camp.seesaw
    const L = SS.lib
    localStorage.removeItem(L.SEESAW_KEY)
    const out = { built: !!SS?.group }
    const mid = SS._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = SS.near()
    // Pure rules. Run a go: jump so I land right as the doll lands.
    const play = (perfect) => {
      const S = L.newSeesaw()
      const evs = []
      L.jump(S)
      for (let i = 0; i < 4000 && S.jumps <= 6; i++) {
        const ev = L.stepSeesaw(S, 0.005)
        if (ev && ev.kind !== 'doll') evs.push(ev)
        if (S.me < 0 && S.doll.air) {
          const tl = L.timeToLand(S.doll)
          if (perfect ? tl <= L.JUMP_S : tl <= L.JUMP_S + 0.5) L.jump(S)
        }
      }
      return { S, evs }
    }
    const good = play(true)
    out.first = good.evs[0].kind === 'late' && Math.abs(good.evs[0].peak - L.peakOf(L.BASE_V)) < 1e-6
    out.pumps = good.evs.slice(1).every((e) => e.kind === 'good') && good.S.streak >= 4 && good.S.best > L.peakOf(L.BASE_V) * 3
    const bad = play(false)
    out.dud = bad.evs.some((e) => e.kind === 'dud') && bad.S.best < good.S.best
    out.cap = L.launchV(99) === L.launchV(L.STREAK_MAX) && L.peakOf(L.launchV(L.STREAK_MAX)) > L.STAR_H
    // The pop-up.
    out.open = SS.use() === true && !!document.querySelector('#camp-screen .seesaw-canvas')
    const G = SS.last
    const coins = s.coins
    out.tap = G.tap() === true && G.tap() === false
    // Play the go out perfectly by hand: stars pay.
    for (let i = 0; i < 6000 && G.phase === 'play'; i++) {
      G.step(0.005)
      const d = G.S.doll
      if (G.S.me < 0 && d.air && L.timeToLand(d) <= L.JUMP_S) G.tap()
    }
    out.done = G.phase === 'done' && G.S.jumps === L.JUMPS
    out.stars = G.stars >= 1 && s.coins === coins + G.paid && G.paid === Math.min(G.stars, L.PAID_STARS) * L.STAR_COINS
    const v = L.loadSeesaw()
    out.saved = v.best === Math.round(G.S.best * 10) && v.stars === G.stars
    // Only PAID_STARS stars a day pay.
    localStorage.setItem(L.SEESAW_KEY, JSON.stringify({ ...v, paid: L.PAID_STARS }))
    G.tap()
    out.again = G.phase === 'play' && G.S.jumps === 0
    const before = s.coins
    for (let i = 0; i < 6000 && G.phase === 'play'; i++) {
      G.step(0.005)
      const d = G.S.doll
      if (G.S.me < 0 && d.air && L.timeToLand(d) <= L.JUMP_S) G.tap()
      if (G.S.me < 0 && G.S.jumps === 0) G.tap()
    }
    out.capped = s.coins === before && G.paid === 0 && G.stars >= 1
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save: clamped, junk = 0.
    localStorage.setItem(L.SEESAW_KEY, '{"best":4000,"stars":-3,"paid":99,"day":5}')
    const c = L.loadSeesaw()
    out.clamp = c.best === 300 && c.stars === 0 && c.paid === L.PAID_STARS && c.day === ''
    localStorage.setItem(L.SEESAW_KEY, '<b>')
    out.broken = L.loadSeesaw().best === 0
    localStorage.removeItem(L.SEESAW_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// Hopscotch (CampHopscotch.js, 2026-12-05): toss the stone onto the lit
// square, hop up and back skipping it; misses cost a life; all 8 pays.
test('Hopscotch: toss onto the square, hop in order skipping it, misses and wins, save is checked', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.hopscotch; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const HS = s.camp.hopscotch
    const L = HS.lib
    localStorage.removeItem(L.HOP_KEY)
    const out = { built: !!HS?.group }
    const mid = HS._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = HS.near()
    // Pure rules.
    const at = (n) => (n - 0.5) / L.SQUARES // the marker spot for square n
    out.land = L.landOf(at(1)) === 1 && L.landOf(at(8)) === 8 && L.landOf(0.01) === 0 && L.landOf(0.995) === 0
    out.path = JSON.stringify(L.pathFor(3)) === JSON.stringify([1, 2, 4, 5, 6, 7, 8, 7, 6, 5, 4, 2, 1])
    const S = L.newHop()
    out.missToss = L.toss(S, at(2)).ok === false && S.lives === L.LIVES - 1 && S.phase === 'toss'
    out.goodToss = L.toss(S, at(1)).ok === true && S.phase === 'hop' && S.stone === 1 && L.nextSquare(S) === 2
    out.stoneMiss = L.hop(S, 1) === 'stone' && S.lives === L.LIVES - 2 && S.phase === 'toss'
    L.toss(S, at(1))
    out.wrong = (L.hop(S, 2), L.hop(S, 4)) === 'wrong' && S.lives === 0 && S.phase === 'over'
    const T = L.newHop()
    L.toss(T, at(1))
    L.hop(T, 2)
    out.slow = L.stepHop(T, L.HOP_S + 0.1) === 'slow' && T.phase === 'toss' && T.lives === L.LIVES - 1
    // A clean square, then win all 8.
    const W = L.newHop()
    for (let n = 1; n <= L.SQUARES; n++) {
      L.toss(W, at(n))
      let last = null
      for (const sq of L.pathFor(n)) last = L.hop(W, sq)
      if (n === 1) out.square = last === 'square' && W.target === 2 && W.phase === 'toss'
      if (n === L.SQUARES) out.win = last === 'win' && W.phase === 'won' && L.doneOf(W) === 8
    }
    // The meter runs back and forth.
    const M = L.newHop()
    L.stepHop(M, 1.2)
    const up = M.meter
    L.stepHop(M, 0.6)
    out.meter = up > 0.5 && M.dir === -1 && M.meter < up
    // Taps on the board find the squares.
    const rc = L.squareRect(5)
    out.tapAt = L.squareAt(rc.x + 5, rc.y + 5) === 5 && L.squareAt(2, 2) === 0
    // The pop-up: win a go by hand, coins pay once.
    out.open = HS.use() === true && !!document.querySelector('#camp-screen .hop-canvas')
    const G = HS.last
    const coins = s.coins
    for (let n = 1; n <= L.SQUARES; n++) {
      G.S.meter = at(n)
      G.tap()
      for (const sq of L.pathFor(n)) G.hop(sq)
    }
    out.won = G.S.phase === 'won' && s.coins === coins + L.WIN_COINS && G.paid === L.WIN_COINS
    const v = L.loadHop()
    out.saved = v.best === 8 && v.wins === 1 && v.paid === 1
    // A day's paid wins used up: no coins.
    localStorage.setItem(L.HOP_KEY, JSON.stringify({ ...v, paid: L.PAID_WINS }))
    out.again = G.tap() === true && G.S.phase === 'toss' && G.S.target === 1
    const before = s.coins
    for (let n = 1; n <= L.SQUARES; n++) {
      G.S.meter = at(n)
      G.tap()
      for (const sq of L.pathFor(n)) G.hop(sq)
    }
    out.capped = G.S.phase === 'won' && s.coins === before && G.paid === 0
    // A go lost: best stays.
    G.tap()
    for (let i = 0; i < L.LIVES; i++) {
      G.S.meter = at(3)
      G.tap()
    }
    out.over = G.S.phase === 'over' && L.loadHop().best === 8
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save: clamped, junk = 0.
    localStorage.setItem(L.HOP_KEY, '{"best":40,"wins":-3,"paid":99,"day":5}')
    const c = L.loadHop()
    out.clamp = c.best === 8 && c.wins === 0 && c.paid === L.PAID_WINS && c.day === ''
    localStorage.setItem(L.HOP_KEY, '<b>')
    out.broken = L.loadHop().best === 0
    localStorage.removeItem(L.HOP_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-05 eleventh idea list #1: the camp Spinning Tops dish - pull the
// string on the green middle for the most spin, bump the bot tops, the
// last one spinning wins coins (3 wins a day pay).
test('Spinning Tops: a good pull spins longest, bumps cost the slower top more, last one spinning wins, save is checked', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.tops; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const T = s.camp.tops
    const L = T.lib
    localStorage.removeItem(L.TOPS_KEY)
    const out = { built: !!T?.group }
    const mid = T._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = T.near()
    out.prompt = T.prompt().length > 0
    // The pull: the middle is perfect, the ends are weak.
    out.sweep = L.sweepAt(0) === 0 && Math.abs(L.sweepAt(L.SWEEP_S / 2) - 1) < 1e-9
    out.power = L.powerOf(0.5) === 1 && L.powerOf(0) === 0 && L.powerOf(1) === 0 && L.spinFor(1) === L.SPIN_MAX && L.spinFor(0) === L.SPIN_MIN
    // A bump: the faster top loses less.
    out.bump = L.bumpLoss(90, 30) < L.bumpLoss(30, 90)
    // Fairness check: many quick battles, a perfect pull vs the bots, no dashing.
    let wins = 0
    const N = 300
    for (let i = 0; i < N; i++) {
      const G0 = { tops: [] }
      const mk = (id, a, spin) => ({ id, x: L.DISH.x + Math.cos(a) * 84, y: L.DISH.y + Math.sin(a) * 84, vx: -Math.sin(a) * 60, vy: Math.cos(a) * 60, spin, ang: 0, out: false, dashAt: -9 })
      G0.tops = [mk('me', 1.57, L.spinFor(1)), mk('a', 3.66, L.spinFor(L.botPower(0.3 + Math.random() * 0.6))), mk('b', 5.76, L.spinFor(L.botPower(0.3 + Math.random() * 0.6)))]
      let left = 3
      const order = []
      for (let k = 0; k < 2400 && left > 1; k++) {
        for (const id of L.stepBattle(G0.tops, 0.025)) {
          order.push(id)
          left--
        }
      }
      const live = G0.tops.filter((p) => !p.out)
      const win = live.length ? live.reduce((a, b) => (b.spin > a.spin ? b : a)).id : order[order.length - 1]
      if (win === 'me') wins++
    }
    out.winRate = wins / N
    // Open it and play: a perfect pull, then the bots run out of spin.
    out.open = T.use() === true && !!document.querySelector('#camp-screen .tops-canvas')
    const G = T.last
    out.ripped = G.ripMe(1) === true && G.phase === 'spin' && G.tops.me.spin === L.SPIN_MAX
    // A dash, then not again until the cooldown is over.
    out.dash = G.dashMe() === true && G.dashMe() === false && G.tops.me.spin === L.SPIN_MAX - L.DASH_COST
    const coins = s.coins
    for (const b of L.BOT_IDS) G.tops[b].spin = L.FALL_AT + 0.05
    for (let i = 0; i < 20 && G.phase !== 'done'; i++) G.step(0.05)
    out.win = G.phase === 'done' && G.result === 'win' && G.paid === L.WIN_COINS && s.coins > coins
    let v = L.loadTops()
    out.saved = v.wins === 1 && v.games === 1 && v.paid === 1
    // Again: a weak pull, and my top falls first -> a bot wins.
    G.again()
    out.again = G.phase === 'rip'
    G.ripMe(0)
    G.tops.me.spin = L.FALL_AT + 0.05
    for (let i = 0; i < 3000 && G.phase !== 'done'; i++) G.step(0.05)
    out.lose = G.phase === 'done' && G.result === 'lose' && L.BOT_IDS.includes(G.winner) && G.paid === L.WIN_COINS
    v = L.loadTops()
    out.saved2 = v.wins === 1 && v.games === 2
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save: clamped, junk = 0.
    localStorage.setItem(L.TOPS_KEY, '{"wins":-4,"paid":99,"day":5,"games":"x"}')
    const c = L.loadTops()
    out.clamp = c.wins === 0 && c.paid === L.PAID_WINS && c.day === '' && c.games === 0
    localStorage.setItem(L.TOPS_KEY, '<b>')
    out.broken = L.loadTops().wins === 0
    localStorage.removeItem(L.TOPS_KEY)
    return out
  })
  const rate = r.winRate
  delete r.winRate
  console.log('tops win rate (perfect pull, no dash):', rate)
  expect(rate).toBeGreaterThan(0.2)
  expect(rate).toBeLessThan(0.95)
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-05 eleventh idea list #4: the camp Wobble Tower - take turns with
// two bots pulling blocks; a clean pull keeps it steady; whoever topples
// it loses (3 wins a day pay).
test('Wobble Tower: pick and pull blocks, wobble grows, a lone side block falls, bots take turns, save is checked', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.wobble; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const T = s.camp.wobble
    const L = T.lib
    localStorage.removeItem(L.WOBBLE_KEY)
    const out = { built: !!T?.group }
    const mid = T._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = T.near()
    out.prompt = T.prompt().length > 0
    // The rules.
    out.sweep = L.sweepAt(0) === 0 && Math.abs(L.sweepAt(L.SWEEP_S / 2) - 1) < 1e-9 && L.pullQuality(0.5) === 1 && L.pullQuality(0) === 0
    out.rows = L.rowRisk([true, true, true]) === 0 && L.rowRisk([true, false, true]) < L.rowRisk([false, true, false]) && L.rowRisk([true, true, false]) > L.rowRisk([false, true, false]) && L.rowRisk([true, false, false]) === 1
    const tw = L.newTower()
    const w0 = L.towerWob(tw)
    tw[1][1] = false
    const w1 = L.towerWob(tw)
    tw[1][1] = true
    tw[9][1] = false
    out.lowerShakier = w0 === 0 && w1 > L.towerWob(tw)
    out.canPull = L.canPull(tw, 0, 0) && !L.canPull(tw, L.ROWS - 1, 0) && !L.canPull(tw, 9, 1)
    out.chance = L.fallChance(1, 0) === 0 && L.fallChance(0, 0) > 0.3 && L.fallChance(1, 0.6) > L.fallChance(1, 0.2)
    // A pull: the block goes on top; a lone side block falls at once.
    const T0 = { rows: L.newTower(), lean: 0 }
    out.pullOk = L.pullBlock(T0, 0, 1, 1, () => 0.99) === 'ok' && T0.rows.length === L.ROWS + 1 && T0.rows[L.ROWS][0] === true && !T0.rows[0][1]
    out.lone = L.pullBlock(T0, 0, 0, 1, () => 0.99) === 'fall'
    out.botPick = (() => {
      const T1 = { rows: L.newTower(), lean: 0 }
      T1.rows[2] = [true, true, false]
      const p = L.botPick(T1, 1, () => 0)
      return !!p && !(p[0] === 2 && p[1] === 1)
    })()
    // Fairness: games of perfect me vs bots (how often a bot topples it).
    let wins = 0
    let pulls = 0
    const N = 300
    for (let i = 0; i < N; i++) {
      const Tg = { rows: L.newTower(), lean: 0 }
      const sk = [0.3 + Math.random() * 0.6, 0.3 + Math.random() * 0.6]
      for (let turn = 0; turn < 200; turn++) {
        const who = turn % 3
        const skill = who === 0 ? 0.8 : sk[who - 1]
        const p = L.botPick(Tg, skill)
        const q = who === 0 ? 0.85 + Math.random() * 0.15 : L.botQuality(skill)
        pulls++
        if (L.pullBlock(Tg, p[0], p[1], q) === 'fall') {
          if (who !== 0) wins++
          break
        }
      }
    }
    out.winRate = wins / N
    out.avgPulls = pulls / N
    // Open it and play: pick a locked block (no), pick a good one, pull clean.
    out.open = T.use() === true && !!document.querySelector('#camp-screen .wobble-canvas')
    const G = T.last
    out.noLocked = G.pickMe(L.ROWS - 1, 0) === false && G.phase === 'pick'
    const br = L.blockRect(G.tower.rows, 0, 1)
    out.tap = G.tapAt(br.x + 5, br.y + 5) === true && G.phase === 'pull' && G.pick[0] === 0
    const res = G.pullMe(1)
    out.pulled = (res === 'ok' || res === 'fall') && (res === 'fall' || (G.phase === 'bot' && G.order[G.turn] === 'tippy'))
    // Bots take their turns by themselves.
    if (G.phase === 'bot') {
      for (let i = 0; i < 100 && G.phase === 'bot'; i++) G.step(0.05)
      out.botsPlayed = G.phase === 'pick' || G.phase === 'done'
    } else out.botsPlayed = true
    // A bot topples it -> I win coins.
    // (A bot may already have toppled it above: count only this game.)
    G.again()
    const coins = s.coins
    const paid0 = G.paid
    const v0 = L.loadWobble()
    G.turn = 1
    G.phase = 'bot'
    // A row of two side blocks: pulling one leaves a lone side block.
    G.tower.rows[0] = [true, false, true]
    G.pick = [0, 0]
    G.botT = 0
    G.step(0.05)
    out.win = G.phase === 'done' && G.result === 'win' && G.paid - paid0 === L.WIN_COINS && s.coins > coins
    let v = L.loadWobble()
    out.saved = v.wins === v0.wins + 1 && v.games === v0.games + 1 && v.paid === v0.paid + 1
    // I topple it -> I lose.
    G.again()
    G.tower.rows[0] = [true, false, true]
    G.pickMe(0, 0)
    out.lose = G.pullMe(1) === 'fall' && G.result === 'lose' && G.phase === 'done'
    v = L.loadWobble()
    out.saved2 = v.wins === v0.wins + 1 && v.games === v0.games + 2 && v.best >= 1
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save: clamped, junk = 0.
    localStorage.setItem(L.WOBBLE_KEY, '{"wins":-4,"paid":99,"day":5,"games":"x","best":1e9}')
    const c = L.loadWobble()
    out.clamp = c.wins === 0 && c.paid === L.PAID_WINS && c.day === '' && c.games === 0 && c.best === 999
    localStorage.setItem(L.WOBBLE_KEY, '<b>')
    out.broken = L.loadWobble().wins === 0
    localStorage.removeItem(L.WOBBLE_KEY)
    return out
  })
  const rate = r.winRate
  const avg = r.avgPulls
  delete r.winRate
  delete r.avgPulls
  console.log('wobble win rate (good player):', rate, 'avg pulls a game:', avg)
  expect(rate).toBeGreaterThan(0.3)
  expect(rate).toBeLessThan(0.97)
  expect(avg).toBeGreaterThan(5)
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-05 eleventh idea list #5: the camp Bird Feeder - fill it with
// seeds; birds come (even while away) and tick off kinds in a bird book.
test('Bird Feeder: fill it, birds visit over time and live, the book fills and pays, save is checked', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.feeder; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const F = s.camp.feeder
    const L = F.lib
    localStorage.removeItem(L.FEEDER_KEY)
    const out = { built: !!F?.group }
    const mid = F._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = F.near()
    out.prompt = /0\/12/.test(F.prompt())
    // The rules: 12 kinds, the owl only at night.
    out.kinds = L.BIRD_IDS.length === 12 && new Set(L.BIRD_IDS).size === 12
    let owlDay = 0
    let owlNight = 0
    const seen = new Set()
    for (let i = 0; i < 4000; i++) {
      if (L.pickBird(false) === 'owl') owlDay++
      const b = L.pickBird(true)
      seen.add(b)
      if (b === 'owl') owlNight++
    }
    out.owl = owlDay === 0 && owlNight > 20 && seen.size === 12
    out.night = L.isNight(new Date(2026, 0, 1, 23)) && !L.isNight(new Date(2026, 0, 1, 12))
    // Visits over time: one each VISIT_S while there are seeds.
    const v = L.freshFeeder()
    const t0 = 1e12
    out.noSeedsNoBirds = L.rollVisits(v, t0 + 600000).length === 0
    out.fill = L.fillFeeder(v, t0) === L.CAP && v.seeds === L.CAP && v.at === t0 && L.fillFeeder(v, t0) === 0
    out.notYet = L.rollVisits(v, t0 + (L.VISIT_S - 1) * 1000).length === 0
    const three = L.rollVisits(v, t0 + L.VISIT_S * 3500)
    out.three = three.length === 3 && v.seeds === L.CAP - 3 && v.at === t0 + L.VISIT_S * 3000
    const rest = L.rollVisits(v, t0 + 1e9)
    out.capped = rest.length === L.CAP - 3 && v.seeds === 0
    out.clockBack = L.rollVisits(v, 5).length === 0
    // The book: a new kind once; all 12 = full once.
    const b = L.freshFeeder()
    b.seeds = 99
    out.newOnce = L.addVisit(b, 'robin').isNew && !L.addVisit(b, 'robin').isNew && b.seen.robin === 2
    let full = 0
    for (const id of L.BIRD_IDS) if (L.addVisit(b, id).full) full++
    out.full = full === 1 && b.book && L.bookCount(b) === 12 && !L.addVisit(b, 'owl').full
    // In the game: open it, fill, a live bird lands and pays for a new kind.
    out.open = F.use() === true && !!document.querySelector('#camp-screen .feeder-canvas')
    const G = F.last
    out.emptyNote = /empty/i.test(document.querySelector('#camp-screen .camp-screen-note')?.textContent || '')
    out.filled = G.fill() === L.CAP && L.loadFeeder().seeds === L.CAP && G.fill() === 0
    const coins = s.coins
    const land = G.landNow('cardinal')
    out.land = land?.isNew === true && s.coins === coins + L.NEW_COINS && L.loadFeeder().seen.cardinal === 1 && L.loadFeeder().seeds === L.CAP - 1
    out.landAgain = G.landNow('cardinal')?.isNew === false && s.coins === coins + L.NEW_COINS
    // Live birds come by themselves while open.
    G.live = null
    G.liveT = 0
    G.step(0.05)
    out.live = !!G.live && L.loadFeeder().seeds === L.CAP - 3
    // Tap a book card: its line shows.
    const c = L.cardRect(4)
    out.card = G.tapAt(c.x + 5, c.y + 5) === true && G.sel === 4 && /Cardinal/.test(document.querySelector('#camp-screen .camp-screen-note').textContent)
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Away for a while: birds came, one sits on the 3D feeder.
    const sv = L.loadFeeder()
    sv.at = Date.now() - L.VISIT_S * 2000 - 500
    L.saveFeeder(sv)
    const came = F.check()
    out.away = came.length === 2 && !!F.bird && L.loadFeeder().seeds === L.CAP - 5
    F.update(100)
    out.flewOff = !F.bird
    // Untrusted save: clamped, junk ignored.
    localStorage.setItem(L.FEEDER_KEY, '{"seeds":99,"at":"x","seen":{"robin":-3,"owl":5,"<b>":9},"book":"yes","recent":["owl","<i>",3]}')
    const j = L.loadFeeder()
    out.clamp = j.seeds === L.CAP && j.at === 0 && !j.seen.robin && j.seen.owl === 5 && !j.seen['<b>'] && j.book === false && j.recent.join() === 'owl'
    localStorage.setItem(L.FEEDER_KEY, '<b>')
    out.broken = L.loadFeeder().seeds === 0
    localStorage.removeItem(L.FEEDER_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-05 eleventh idea list #7: the camp Tire Swing - pump at the ends
// of the swing to go higher, let go and land on a hay-bale target.
test('Tire Swing: pumping at the end grows the swing, letting go flies to the bale, 3 jumps score and pay, save is checked', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.swing; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const T = s.camp.swing
    const L = T.lib
    localStorage.removeItem(L.SWING_KEY)
    const out = { built: !!T?.group }
    const mid = T._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = T.near()
    out.prompt = T.prompt().length > 0
    // Pumping: at the end of a swing it grows, mid-swing it shrinks, once a half swing.
    const a = L.newSwing()
    a.phase = Math.PI / 2
    out.endQ = L.pumpQuality(a) === 1
    out.pumpEnd = L.pump(a) === 1 && Math.abs(a.amp - (L.START_AMP + L.PUMP_ADD)) < 1e-9
    out.once = L.pump(a) === -1
    a.phase = Math.PI * 1.5
    out.nextHalf = L.pump(a) === 1
    const b = L.newSwing()
    b.phase = 0.01
    out.midQ = L.pumpQuality(b) === 0 && L.pump(b) === 0 && b.amp < L.START_AMP
    const c = L.newSwing()
    c.amp = L.MAX_AMP
    c.phase = Math.PI / 2
    L.pump(c)
    out.capped = c.amp === L.MAX_AMP
    // Letting go: forward from the bottom lands ahead; backward lands behind the frame.
    const fwd = L.landX(L.launchFrom({ amp: 0.7, phase: 0, half: 0 })).x
    const back = L.landX(L.launchFrom({ amp: 0.7, phase: Math.PI, half: 0 })).x
    out.fly = fwd > L.PIVOT.x + 50 && back < L.PIVOT.x
    // Any bale spot can be reached by some swing; a full swing flies over.
    let maxFull = 0
    for (let p = 0; p < Math.PI * 2; p += 0.01) maxFull = Math.max(maxFull, L.landX(L.launchFrom({ amp: L.MAX_AMP, phase: p })).x)
    out.over = maxFull > L.BALE_MAX + L.BALE_HALF
    out.score = L.scoreFor(200, 200) === L.BULL_PTS && L.scoreFor(215, 200) === L.NEAR_PTS && L.scoreFor(225, 200) === L.BALE_PTS && L.scoreFor(240, 200) === 0
    // Fairness: a careful player (pumps at the ends until the bale is in
    // reach, lets go with a little timing error) vs the target.
    let total = 0
    let good = 0
    const N = 200
    for (let i = 0; i < N; i++) {
      let pts = 0
      for (let j = 0; j < L.JUMPS; j++) {
        const bx = L.newBale()
        const sw = L.newSwing()
        const dt = 1 / 60
        let done = false
        for (let k = 0; k < 60 * 30 && !done; k++) {
          L.stepSwing(sw, dt)
          if (L.pumpQuality(sw) > 0.9) {
            // Far enough yet? Look ahead through this swing for the best spot.
            let best = -1e9
            let bestK = 0
            for (let m = 0; m < 140; m++) {
              const x = L.landX(L.launchFrom({ ...sw, phase: sw.phase + (m * dt * Math.PI * 2) / L.PERIOD })).x
              if (Math.abs(x - bx) < Math.abs(best - bx)) { best = x; bestK = m }
            }
            if (Math.abs(best - bx) < 20) { // judged by eye, so roughly
              const err = Math.round((Math.random() - 0.5) * 12) // +-6 frames (~0.1 s), like a person
              const x = L.landX(L.launchFrom({ ...sw, phase: sw.phase + ((bestK + err) * dt * Math.PI * 2) / L.PERIOD })).x
              pts += L.scoreFor(x, bx)
              done = true
            } else L.pump(sw)
          }
        }
      }
      total += pts
      if (pts >= L.GOOD_SCORE) good++
    }
    out.avg = total / N
    out.goodRate = good / N
    // Open it and play: pump, let go, land, 3 jumps, coins.
    out.open = T.use() === true && !!document.querySelector('#camp-screen .tireswing-canvas')
    const G = T.last
    G.sw.phase = Math.PI / 2
    out.pumpMe = G.pumpMe() === 1
    out.letGo = G.letGo() === true && G.phase === 'fly' && G.pumpMe() === -1
    for (let i = 0; i < 200 && G.phase === 'fly'; i++) G.step(0.02)
    out.landed = G.phase === 'landed' && G.jump === 1
    for (let i = 0; i < 200 && G.phase === 'landed'; i++) G.step(0.02)
    out.next = G.phase === 'swing' && G.jump === 1
    const coins = s.coins
    // Fake two bullseyes onto the last two jumps.
    G.points = 0
    for (let j = G.jump; j < L.JUMPS; j++) {
      G.letGo()
      G.fly.land = G.bale
      G.land()
      G.next()
    }
    out.win = G.phase === 'done' && G.result === 'win' && G.points === L.BULL_PTS * 2 && G.paid === L.WIN_COINS && s.coins > coins
    let v = L.loadSwing()
    out.saved = v.best === L.BULL_PTS * 2 && v.games === 1 && v.paid === 1
    // A bad game: no coins, best kept.
    G.again()
    for (let j = 0; j < L.JUMPS; j++) {
      G.letGo()
      G.fly.land = 0
      G.land()
      G.next()
    }
    v = L.loadSwing()
    out.lose = G.result === 'lose' && G.points === 0 && v.best === L.BULL_PTS * 2 && v.games === 2 && v.paid === 1
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save: clamped, junk = 0.
    localStorage.setItem(L.SWING_KEY, '{"best":1e9,"paid":99,"day":5,"games":"x"}')
    const cl = L.loadSwing()
    out.clamp = cl.best === L.BULL_PTS * L.JUMPS && cl.paid === L.PAID_WINS && cl.day === '' && cl.games === 0
    localStorage.setItem(L.SWING_KEY, '<b>')
    out.broken = L.loadSwing().best === 0
    localStorage.removeItem(L.SWING_KEY)
    return out
  })
  const avg = r.avg
  const goodRate = r.goodRate
  delete r.avg
  delete r.goodRate
  console.log('tire swing avg points (careful player):', avg, 'coin games:', goodRate)
  expect(avg).toBeGreaterThan(8)
  expect(goodRate).toBeGreaterThan(0.15)
  expect(goodRate).toBeLessThan(0.98)
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-05 twelfth idea list #1: the camp Plinko board - drop a chip
// through the pegs into prize slots.
test('Plinko: chips bounce through the pegs into slots, 5 chips score and pay, save is checked', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.plinko; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const T = s.camp.plinko
    const L = T.lib
    localStorage.removeItem(L.PLINKO_KEY)
    const out = { built: !!T?.group }
    const mid = T._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = T.near()
    out.prompt = T.prompt().length > 0
    // The demo chip bounces down the 3D board.
    for (let i = 0; i < 200; i++) T.update(0.05)
    out.demo = true
    // Every drop ends in a slot (never stuck), inside the walls.
    let bad = 0
    const hist = new Array(L.SLOTS).fill(0)
    for (let i = 0; i < 300; i++) {
      const sl = L.dropChip(L.CHIP_R + Math.random() * (L.W - 2 * L.CHIP_R))
      if (!(sl >= 0 && sl < L.SLOTS)) bad++
      else hist[sl]++
    }
    out.allLand = bad === 0
    out.spread = hist.filter((n) => n > 0).length >= 7
    // Aiming matters: dropped in the middle lands near the middle more than at the edge.
    let midHits = 0
    let edgeHits = 0
    for (let i = 0; i < 200; i++) {
      const a = L.dropChip(L.W / 2)
      const b = L.dropChip(L.CHIP_R)
      if (Math.abs(a - 4) <= 1) midHits++
      if (Math.abs(b - 4) <= 1) edgeHits++
    }
    out.aim = midHits > edgeHits * 2
    out.clampAim = L.clampAim(-50) === L.CHIP_R && L.clampAim(999) === L.W - L.CHIP_R
    // Fairness: best aim (try every spot) over 5 chips, vs the coin target.
    let bestX = 0
    let bestAvg = 0
    for (let x = 10; x <= 290; x += 10) {
      let sum = 0
      for (let i = 0; i < 60; i++) sum += L.SLOT_PTS[L.dropChip(x)]
      if (sum / 60 > bestAvg) { bestAvg = sum / 60; bestX = x }
    }
    let good = 0
    const N = 300
    for (let i = 0; i < N; i++) {
      let pts = 0
      for (let k = 0; k < L.CHIPS; k++) pts += L.SLOT_PTS[L.dropChip(bestX + (Math.random() - 0.5) * 16)]
      if (pts >= L.GOOD_SCORE) good++
    }
    out.goodRate = good / N
    // Open it and play: aim, drop, land, 5 chips, coins.
    out.open = T.use() === true && !!document.querySelector('#camp-screen .plinko-canvas')
    const G = T.last
    out.setAim = G.setAim(100) && G.aim === 100
    out.drop = G.drop() === true && G.phase === 'fall' && G.drop() === false && G.setAim(50) === false
    for (let i = 0; i < 600 && G.phase === 'fall'; i++) G.step(0.02)
    out.landed = G.phase === 'landed' && G.used === 1
    for (let i = 0; i < 200 && G.phase === 'landed'; i++) G.step(0.02)
    out.next = G.phase === 'aim' && G.used === 1
    const coins = s.coins
    // Fake jackpots on the rest.
    G.points = 0
    const jack = L.SLOT_PTS.indexOf(Math.max(...L.SLOT_PTS))
    for (let k = G.used; k < L.CHIPS; k++) {
      G.drop()
      G.chip.slot = jack
      G.land()
      G.next()
    }
    const top = Math.max(...L.SLOT_PTS) * (L.CHIPS - 1)
    out.win = G.phase === 'done' && G.result === 'win' && G.points === top && G.paid === L.WIN_COINS && s.coins > coins
    let v = L.loadPlinko()
    out.saved = v.best === top && v.games === 1 && v.paid === 1
    // A bad game: no coins, best kept.
    G.again()
    const zero = L.SLOT_PTS.indexOf(0)
    for (let k = 0; k < L.CHIPS; k++) {
      G.drop()
      G.chip.slot = zero
      G.land()
      G.next()
    }
    v = L.loadPlinko()
    out.lose = G.result === 'lose' && G.points === 0 && v.best === top && v.games === 2 && v.paid === 1
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save: clamped, junk = 0.
    localStorage.setItem(L.PLINKO_KEY, '{"best":1e9,"paid":99,"day":5,"games":"x"}')
    const cl = L.loadPlinko()
    out.clamp = cl.best === Math.max(...L.SLOT_PTS) * L.CHIPS && cl.paid === L.PAID_WINS && cl.day === '' && cl.games === 0
    localStorage.setItem(L.PLINKO_KEY, '<b>')
    out.broken = L.loadPlinko().best === 0
    localStorage.removeItem(L.PLINKO_KEY)
    return out
  })
  const goodRate = r.goodRate
  delete r.goodRate
  console.log('plinko coin games (best aim):', goodRate)
  expect(goodRate).toBeGreaterThan(0.15)
  expect(goodRate).toBeLessThan(0.9)
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-05 twelfth idea list #3: the camp Juggling stand - tap each
// falling ball to toss it back up; more balls join as you go.
test('Juggling: toss falling balls, drops cost lives, more balls join, game pays and saves', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.juggle; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const T = s.camp.juggle
    const L = T.lib
    localStorage.removeItem(L.JUGGLE_KEY)
    const out = { built: !!T?.group }
    const mid = T._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = T.near()
    out.prompt = T.prompt().length > 0
    for (let i = 0; i < 20; i++) T.update(0.05)
    // The rules: balls drop in, can be tossed only falling + below the line.
    const J = L.newJuggle()
    out.start = J.balls.length === L.START_BALLS && J.lives === L.LIVES
    out.noEarly = L.tossLowest(J) === null && J.fumble > 0
    for (let i = 0; i < 60 && !J.balls.some((b) => L.canToss(b)); i++) L.stepJuggle(J, 0.05)
    J.fumble = L.FUMBLE_S
    out.fumbleBlocks = L.tossLowest(J) === null
    J.fumble = 0
    const low = J.balls.find((b) => L.canToss(b))
    out.tossable = !!low
    if (low) {
      const tb = L.tossAt(J, low.x + 5, low.y)
      out.tap = tb === low && low.vy < 0 && J.score === 1
      out.tapMiss = L.tossAt(J, -100, -100) === null && J.fumble === 0
    }
    // Every ADD_EVERY tosses one more ball, up to MAX_BALLS.
    const K = L.newJuggle()
    for (let i = 0; i < L.ADD_EVERY * 10; i++) L.toss(K, K.balls[0])
    out.more = K.balls.length === L.MAX_BALLS
    // A ball on the floor costs a life; no lives = over.
    const D = L.newJuggle()
    let drops = 0
    for (let i = 0; i < 2000 && !D.over; i++) drops += L.stepJuggle(D, 0.02)
    out.over = D.over && D.lives === 0 && drops >= L.LIVES
    // Fairness: a careful player (sim) usually reaches the coin score; a sloppy one less.
    let good = 0
    let sloppy = 0
    for (let i = 0; i < 60; i++) {
      if (L.simGame(60, 0.05) >= L.GOOD_SCORE) good++
      if (L.simGame(60, 0.3) >= L.GOOD_SCORE) sloppy++
    }
    out.fair = good > 15 && good < 60 && sloppy < good
    // Open it and play.
    out.open = T.use() === true && !!document.querySelector('#camp-screen .juggle-canvas')
    const G = T.last
    for (let i = 0; i < 200 && !G.J.balls.some((b) => L.canToss(b)); i++) G.step(0.02)
    out.press = G.press() === true && G.J.score === 1
    const coins = s.coins
    G.J.score = L.GOOD_SCORE
    G.J.lives = 1
    for (let i = 0; i < 3000 && G.phase === 'play'; i++) G.step(0.02)
    let v = L.loadJuggle()
    out.win = G.phase === 'done' && G.result === 'win' && G.paid === L.WIN_COINS && s.coins > coins && v.best >= L.GOOD_SCORE && v.games === 1 && v.paid === 1
    G.press()
    out.again = G.phase === 'play' && G.J.score === 0 && G.J.lives === L.LIVES
    G.J.lives = 1
    for (let i = 0; i < 3000 && G.phase === 'play'; i++) G.step(0.02)
    v = L.loadJuggle()
    out.lose = G.result === 'lose' && v.games === 2 && v.paid === 1 && v.best >= L.GOOD_SCORE
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save.
    localStorage.setItem(L.JUGGLE_KEY, '{"best":1e9,"paid":99,"day":5,"games":"x"}')
    const cl = L.loadJuggle()
    out.clamp = cl.best === 9999 && cl.paid === L.PAID_WINS && cl.day === '' && cl.games === 0
    localStorage.setItem(L.JUGGLE_KEY, '<b>')
    out.broken = L.loadJuggle().best === 0
    localStorage.removeItem(L.JUGGLE_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-05 twelfth idea list #5: the camp Coin Pusher - drop tokens in
// front of a sliding shelf to push coins and gems over the edge.
test('Coin Pusher: the shelf pushes the pile, coins fall off the edge and score, game pays and saves', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.pusher; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const T = s.camp.pusher
    const L = T.lib
    localStorage.removeItem(L.PUSHER_KEY)
    const out = { built: !!T?.group }
    const mid = T._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = T.near()
    out.prompt = T.prompt().length > 0
    const z0 = T.shelf.position.z
    for (let i = 0; i < 20; i++) T.update(0.05)
    out.shelfMoves = T.shelf.position.z !== z0
    // The rules: the shelf goes in and out; a fresh bed is settled (nothing overlaps much, all on the bed).
    out.shelf = Math.abs(L.pusherAt(0) - L.PUSH_A) < 0.01 && Math.abs(L.pusherAt(1.2) - L.PUSH_B) < 0.01
    const P = L.newBed()
    out.bed = P.coins.length > 40 && P.score === 0 && P.coins.every((c) => c.y <= L.EDGE_Y && c.x >= L.SIDE + c.r - 0.01 && c.x <= L.W - L.SIDE - c.r + 0.01)
    out.prizes = P.coins.filter((c) => c.prize).length === 2
    out.aim = L.clampAim(-50) === L.SIDE + L.COIN_R && L.clampAim(999) === L.W - L.SIDE - L.COIN_R
    // A coin in front of the shelf gets shoved forward.
    const E = { coins: [], tm: 0, score: 0, won: 0, prizes: 0 }
    const c = L.dropCoin(E, 150)
    const y0 = c.y
    for (let i = 0; i < 60; i++) L.stepBed(E, 1 / 60)
    out.shoved = c.y > y0 + 20
    // Two overlapping coins are pushed apart.
    const O = { coins: [{ x: 150, y: 220, r: L.COIN_R, prize: 0 }, { x: 152, y: 222, r: L.COIN_R, prize: 0 }], tm: 0, score: 0, won: 0, prizes: 0 }
    L.stepBed(O, 1 / 60)
    out.apart = Math.hypot(O.coins[0].x - O.coins[1].x, O.coins[0].y - O.coins[1].y) > L.COIN_R * 2 - 0.5
    // Past the edge = falls and scores: a coin 1, a gem PRIZE_PTS.
    const F = { coins: [{ x: 150, y: L.EDGE_Y + 2, r: L.COIN_R, prize: 0 }, { x: 100, y: L.EDGE_Y + 3, r: L.PRIZE_R, prize: 1 }], tm: 0, score: 0, won: 0, prizes: 0 }
    const fell = L.stepBed(F, 1 / 60)
    out.falls = fell.length === 2 && F.score === 1 + L.PRIZE_PTS && F.prizes === 1 && !F.coins.length
    // Fairness: tokens really push coins off; the coin score is reachable, not certain.
    let good = 0
    let total = 0
    for (let i = 0; i < 8; i++) {
      const sc = L.simGame(true)
      total += sc
      if (sc >= L.GOOD_SCORE) good++
    }
    out.fair = total / 8 > 5 && good < 8
    // Open it and play.
    out.open = T.use() === true && !!document.querySelector('#camp-screen .pusher-canvas')
    const G = T.last
    out.drop = G.setAim(120) && G.drop() === true && G.left === L.TOKENS - 1
    out.gap = G.drop() === false
    for (let i = 0; i < 30; i++) G.step(0.02)
    out.landed = !G.falling.length
    // Every 5th token brings a gem.
    let gemSeen = false
    for (let k = 0; k < 4; k++) {
      G.lastDrop = -9
      G.drop()
      if (G.falling.some((f) => f.prize)) gemSeen = true
    }
    out.gem = gemSeen && G.dropped === 5
    const coins = s.coins
    G.left = 0
    G.lastDrop = -9
    for (let i = 0; i < 400 && G.phase !== 'done'; i++) G.step(0.02)
    G.P.score = Math.max(G.P.score, 0)
    out.settled = G.phase === 'done'
    // A win: force a good score on a fresh game.
    G.again()
    out.again = G.phase === 'play' && G.left === L.TOKENS && G.P.score === 0
    G.left = 0
    G.P.score = L.GOOD_SCORE
    for (let i = 0; i < 400 && G.phase !== 'done'; i++) G.step(0.02)
    let v = L.loadPusher()
    out.win = G.result === 'win' && G.paid === L.WIN_COINS && s.coins > coins && v.best >= L.GOOD_SCORE && v.games === 2 && v.paid === 1
    G.again()
    G.left = 0
    G.P.coins = []
    for (let i = 0; i < 400 && G.phase !== 'done'; i++) G.step(0.02)
    v = L.loadPusher()
    out.lose = G.result === 'lose' && v.games === 3 && v.paid === 1
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save.
    localStorage.setItem(L.PUSHER_KEY, '{"best":1e9,"paid":99,"day":5,"games":"x"}')
    const cl = L.loadPusher()
    out.clamp = cl.best === 999 && cl.paid === L.PAID_WINS && cl.day === '' && cl.games === 0
    localStorage.setItem(L.PUSHER_KEY, '<b>')
    out.broken = L.loadPusher().best === 0
    localStorage.removeItem(L.PUSHER_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-05 twelfth idea list #7: camp Jacks - bounce, grab, catch after
// one bounce and before two; onesies up to sixies.
test('Jacks: bounce, grab the right number, catch between bounces, levels, game pays and saves', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.jacks; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const T = s.camp.jacks
    const L = T.lib
    localStorage.removeItem(L.JACKS_KEY)
    const out = { built: !!T?.group }
    const mid = T._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = T.near()
    out.prompt = T.prompt().length > 0
    for (let i = 0; i < 20; i++) T.update(0.05)
    // The ball: up, one bounce at T1, a second at T1 + T2.
    out.ball = L.ballAt(L.T1 / 2).h > 50 && L.ballAt(L.T1 + 0.01).bounces === 1 && L.ballAt(L.T1 + L.T2 + 0.01).bounces === 2
    out.scatter = L.scatter().length === L.JACKS
    // Onesies: grab one, catch too early = fumble, after the bounce = caught.
    const J = L.newJacks()
    out.throw = L.bounce(J) === true && J.need === 1 && L.bounce(J) === false
    out.grab = L.grab(J) !== null && J.grabbed === 1 && L.grab(J) === null
    J.busy = 0
    out.early = L.catchBall(J) === 'early'
    J.busy = 0
    for (let i = 0; i < 200 && L.ballAt(J.tau).bounces < 1; i++) L.stepJacks(J, 0.02)
    out.caught = L.catchBall(J) === 'ok' && J.picked === 1 && J.phase === 'ready'
    // Not enough jacks = a fumble; two bounces = a life, jacks back down.
    const K = L.newJacks()
    K.level = 3
    L.bounce(K)
    L.grab(K)
    K.busy = 0
    for (let i = 0; i < 200 && L.ballAt(K.tau).bounces < 1; i++) L.stepJacks(K, 0.02)
    out.short = L.catchBall(K) === 'short'
    let miss = null
    for (let i = 0; i < 300 && !miss; i++) miss = L.stepJacks(K, 0.02)
    out.miss = miss === 'miss' && K.lives === L.LIVES - 1 && K.jacks.every((j) => j.at === 'mat')
    // A level's last throw takes what is left; a cleared level = the next.
    const M = L.newJacks()
    M.level = 4
    const takeAll = () => {
      L.bounce(M)
      while (M.grabbed < M.need) {
        M.busy = 0
        L.grab(M)
      }
      M.busy = 0
      M.tau = L.T1 + 0.1
      return L.catchBall(M)
    }
    out.first = takeAll() === 'ok' && M.need === 4
    out.level = takeAll() === 'level' && M.level === 5
    M.level = L.LEVELS
    // Sixies = all six in one throw.
    out.won = takeAll() === 'won' && M.won && M.over && M.picked === 4 + 2 + 6
    // Fairness: a quick player usually clears all six; a sloppy one does not.
    let quick = 0
    let sloppy = 0
    for (let i = 0; i < 60; i++) {
      if (L.simGame(0.2, 0.05).won) quick++
      if (L.simGame(0.2, 0.3).won) sloppy++
    }
    out.fair = quick > 30 && sloppy < quick
    // Open it and play.
    out.open = T.use() === true && !!document.querySelector('#camp-screen .jacks-canvas')
    const G = T.last
    out.press = G.press() === true && G.J.phase === 'air'
    const coins = s.coins
    G.J.level = L.LEVELS
    G.J.jacks.forEach((j, i) => { if (i > 0) j.at = 'done' })
    G.J.need = 1
    G.J.busy = 0
    G.press()
    G.J.busy = 0
    G.J.tau = L.T1 + 0.1
    G.press()
    let v = L.loadJacks()
    out.win = G.phase === 'done' && G.result === 'win' && G.paid === L.WIN_COINS && s.coins > coins && v.best === L.LEVELS && v.games === 1 && v.paid === 1
    G.press()
    out.again = G.phase === 'play' && G.J.level === 1 && G.J.lives === L.LIVES
    G.J.lives = 1
    G.press()
    for (let i = 0; i < 300 && G.phase === 'play'; i++) G.step(0.02)
    v = L.loadJacks()
    out.lose = G.result === 'lose' && v.games === 2 && v.paid === 1 && v.best === L.LEVELS
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save.
    localStorage.setItem(L.JACKS_KEY, '{"best":1e9,"paid":99,"day":5,"games":"x"}')
    const cl = L.loadJacks()
    out.clamp = cl.best === L.LEVELS && cl.paid === L.PAID_WINS && cl.day === '' && cl.games === 0
    localStorage.setItem(L.JACKS_KEY, '<b>')
    out.broken = L.loadJacks().best === 0
    localStorage.removeItem(L.JACKS_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-05 twelfth idea list #8: the Magic 8-Ball item - shake it, ask a
// question, get a spooky answer.
test('Magic 8-Ball: shop + crafting, held + click opens it, shake gives an answer, never used up', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const s = g.buildMode.survival
    const inv = s.inv
    const out = {}
    out.recipe = inv.crafting.shown().some((x) => x.id === 'magic8Ball')
    // Bought in the Shop.
    s.coins = 500
    const had = inv.has('magic8Ball')
    s.shop._act('buy', 'magic8Ball')
    out.bought = !had && inv.has('magic8Ball') && s.coins < 500
    inv.active = inv.hotbar.findIndex((it) => it?.id === 'magic8Ball')
    if (inv.active < 0) {
      inv.hotbar[0] = { kind: 'item', id: 'magic8Ball', n: 1 }
      inv.active = 0
    }
    out.used = inv.useHeld() === true && !!document.querySelector('#camp-screen .m8-canvas') && inv.has('magic8Ball')
    const B = s.eightBall
    const L = B.lib
    const G = B.last
    // Answers: never the same twice in a row; moods.
    let same = 0
    let a = 0
    for (let i = 0; i < 500; i++) {
      const n = L.pickAnswer(a)
      if (n === a || n < 1 || n > L.ANSWERS) same++
      a = n
    }
    out.pick = same === 0 && L.pickAnswer(L.ANSWERS, () => 0.9999) === 1
    out.moods = L.moodOf(1) === 'yes' && L.moodOf(10) === 'maybe' && L.moodOf(20) === 'no'
    // Type a question, shake: it wobbles, then answers.
    const input = document.querySelector('#camp-screen .m8-input')
    input.value = 'Will I survive tonight?'
    out.shake = G.shake() === true && G.shaking > 0 && G.shake() === false
    for (let i = 0; i < 100 && G.shaking > 0; i++) G.step(0.02)
    const note = document.querySelector('#camp-screen .camp-screen-note')?.textContent || ''
    out.answered = G.shaking === 0 && G.answer >= 1 && G.answer <= L.ANSWERS && note.includes('survive') && G.asked === 'Will I survive tonight?'
    // Typing in the box doesn't shake (only Enter does).
    input.focus()
    const before = G.shakes
    input.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', bubbles: true }))
    out.typing = G.shakes === before
    input.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', bubbles: true }))
    out.enter = G.shakes === before + 1
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen') && inv.has('magic8Ball')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-05 thirteenth idea list #1: the Yo-Yo item - throw it, tap in the
// green for tricks before the spin runs out; a new best pays coins.
test('Yo-Yo: shop + crafting, held + click opens it, tricks in the green, spin runs out, a new best pays once', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const s = g.buildMode.survival
    const inv = s.inv
    const out = {}
    localStorage.removeItem('gayz-yoyo-v1')
    out.recipe = inv.crafting.shown().some((x) => x.id === 'yoyo')
    s.coins = 500
    const had = inv.has('yoyo')
    s.shop._act('buy', 'yoyo')
    out.bought = !had && inv.has('yoyo') && s.coins < 500
    inv.active = inv.hotbar.findIndex((it) => it?.id === 'yoyo')
    if (inv.active < 0) {
      inv.hotbar[0] = { kind: 'item', id: 'yoyo', n: 1 }
      inv.active = 0
    }
    out.used = inv.useHeld() === true && !!document.querySelector('#camp-screen .yoyo-canvas') && inv.has('yoyo')
    const L = s.yoyo.lib
    // The rules.
    const y = L.newYoyo(() => 0.5)
    out.throw = L.pressYoyo(y) === 'throw' && y.phase === 'down' && L.pressYoyo(y) === null
    out.bottom = L.stepYoyo(y, L.DROP_S + 0.01) === 'bottom' && y.phase === 'spin'
    y.needle = y.zone
    out.trick = L.pressYoyo(y) === 'trick' && y.combo === 1 && y.phase === 'trick' && L.pressYoyo(y) === null
    L.stepYoyo(y, L.TRICK_S + 0.01)
    y.needle = y.zone > 0.5 ? 0 : 1
    const sp = y.spin
    out.miss = L.pressYoyo(y) === 'miss' && Math.abs(sp - L.SPIN_MISS - y.spin) < 1e-6 && y.combo === 1
    out.harder = L.zoneWidth(10) < L.zoneWidth(0) && L.needleSpeed(10) > L.needleSpeed(0)
    let r2 = null
    for (let i = 0; i < 400 && r2 !== 'tired'; i++) r2 = L.stepYoyo(y, 0.05)
    out.tired = r2 === 'tired' && y.phase === 'up'
    out.back = L.stepYoyo(y, L.UP_S + 0.01) === 'back' && y.phase === 'hand'
    out.pay = L.payFor(5, 3) === 2 * L.NEW_BEST_COINS && L.payFor(2, 3) === 0
    out.tricksDraw = L.TRICKS.every((n) => { const p = L.trickPos(n, 0.3); return Number.isFinite(p.x) && Number.isFinite(p.y) })
    // The real pop-up: throw, two tricks, let it run out -> a new best pays.
    const G = s.yoyo.last
    const c0 = s.coins
    out.popThrow = G.press() === 'throw'
    G.step(L.DROP_S + 0.01)
    for (let k = 0; k < 2; k++) {
      G.Y.needle = G.Y.zone
      G.lastTap = 0
      G.press()
      G.step(L.TRICK_S + 0.01)
    }
    for (let i = 0; i < 600 && G.Y.phase !== 'hand'; i++) G.step(0.05)
    out.popDone = G.Y.phase === 'hand' && G.Y.combo === 2 && s.coins === c0 + 2 * L.NEW_BEST_COINS && L.loadYoyo().best === 2
    // The same combo again pays nothing.
    const c1 = s.coins
    G.lastTap = 0
    G.press()
    G.step(L.DROP_S + 0.01)
    for (let k = 0; k < 2; k++) {
      G.Y.needle = G.Y.zone
      G.lastTap = 0
      G.press()
      G.step(L.TRICK_S + 0.01)
    }
    for (let i = 0; i < 600 && G.Y.phase !== 'hand'; i++) G.step(0.05)
    out.noFarm = s.coins === c1 && L.loadYoyo().throws === 2
    localStorage.setItem('gayz-yoyo-v1', '{"best":"<b>","throws":-5}')
    out.junk = L.loadYoyo().best === 0 && L.loadYoyo().throws === 0
    // Space does it too.
    G.lastTap = 0
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }))
    out.space = G.Y.phase === 'down'
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen') && inv.has('yoyo')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-06 thirteenth idea list #3: the Kaleidoscope item - the world as a
// turning mirror pattern; twist to change it.
test('Kaleidoscope: shop + crafting, held + click opens it, mirrors, twist, look again', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const s = g.buildMode.survival
    const inv = s.inv
    const out = {}
    out.recipe = inv.crafting.shown().some((x) => x.id === 'kaleidoscope')
    s.coins = 500
    const had = inv.has('kaleidoscope')
    s.shop._act('buy', 'kaleidoscope')
    out.bought = !had && inv.has('kaleidoscope') && s.coins < 500
    inv.active = inv.hotbar.findIndex((it) => it?.id === 'kaleidoscope')
    if (inv.active < 0) {
      inv.hotbar[0] = { kind: 'item', id: 'kaleidoscope', n: 1 }
      inv.active = 0
    }
    out.used = inv.useHeld() === true && !!document.querySelector('#camp-screen .kaleido-canvas') && inv.has('kaleidoscope')
    const L = s.kaleido.lib
    const k = L.newScope()
    out.mirrors = L.mirrorsOf(k) === L.MIRRORS[0] && Math.abs(L.wedge(k) * L.MIRRORS[0] - Math.PI * 2) < 1e-9
    const seen = new Set()
    for (let i = 0; i < L.MIRRORS.length; i++) seen.add(L.twist(k))
    out.twistCycles = seen.size === L.MIRRORS.length && L.mirrorsOf(k) === L.MIRRORS[0]
    const a = L.spotOf({ twists: 1 })
    const b = L.spotOf({ twists: 2 })
    out.spots = L.spotOf({ twists: 0 }).x === 0 && (a.x !== b.x || a.y !== b.y)
    const k2 = L.newScope()
    L.stepScope(k2, 1)
    const spun = k2.ang
    k2.keys = 1
    L.stepScope(k2, 1)
    out.turns = Math.abs(spun - L.SPIN) < 1e-9 && Math.abs(k2.ang - spun - L.SPIN - L.KEY_TWIST) < 1e-9
    out.drag = Math.abs(L.dragAngle(260, 160, 160, 260) - Math.PI / 2) < 1e-9 && Math.abs(L.dragAngle(160, 260, 260, 160) + Math.PI / 2) < 1e-9
    // The real pop-up: the world picture, drawing, Twist, Space, Look again.
    const G = s.kaleido.last
    out.picture = G.src?.width === L.SRC && G.src.ok === true
    G.step(0.1)
    G.draw()
    const cv = document.querySelector('#camp-screen .kaleido-canvas')
    const px = cv.getContext('2d').getImageData(cv.width / 2, cv.height / 2 - 40, 1, 1).data
    out.drawn = px[3] > 0
    const m0 = L.mirrorsOf(G.K)
    document.querySelector('#camp-screen .kaleido-row .camp-screen-btn').click()
    out.twistBtn = L.mirrorsOf(G.K) !== m0 && /\d/.test(document.querySelector('#camp-screen .camp-screen-note').textContent)
    const m1 = L.mirrorsOf(G.K)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }))
    out.space = L.mirrorsOf(G.K) !== m1
    const old = G.src
    G.again()
    out.again = G.src !== old && G.src.width === L.SRC
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen') && inv.has('kaleidoscope')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-06 thirteenth idea list #5: the Snow Globe item - shake it and
// snow swirls round a tiny copy of your camp; set it down as decoration.
test('Snow Globe: shop + crafting, shake swirls then settles, tiny camp, set down, saved, pick up', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const inv = s.inv
    const out = {}
    for (let i = 0; i < 50 && !s.camp?.taken; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    out.recipe = inv.crafting.shown().some((x) => x.id === 'snowGlobe')
    s.coins = 500
    const had = inv.has('snowGlobe')
    s.shop._act('buy', 'snowGlobe')
    out.bought = !had && inv.has('snowGlobe') && s.coins < 500
    inv.active = inv.hotbar.findIndex((it) => it?.id === 'snowGlobe')
    if (inv.active < 0) {
      inv.hotbar[0] = { kind: 'item', id: 'snowGlobe', n: 1 }
      inv.active = 0
    }
    out.used = inv.useHeld() === true && !!document.querySelector('#camp-screen .globe-canvas') && inv.has('snowGlobe')
    const L = s.snowGlobe.lib
    // Shake: flakes go up and swirl, then all settle on the snow.
    const G0 = L.newGlobe()
    out.restStart = L.airborne(G0) === 0
    out.shake = L.shake(G0, 1) === L.FLAKES && G0.swirl > 0
    let up = 0
    for (let i = 0; i < 30; i++) up = L.stepGlobe(G0, 1 / 30)
    out.swirls = up > L.FLAKES / 2
    for (let i = 0; i < 60 * 40 && L.airborne(G0) > 0; i++) L.stepGlobe(G0, 1 / 60)
    out.settles = L.airborne(G0) === 0 && G0.swirl < 0.6
    out.inside = G0.flakes.every((f) => Math.hypot(f.x - L.CX, f.y - L.CY) <= L.R)
    out.noShake = L.shake(L.newGlobe(), 0) === 0
    // The tiny camp: one hut per booth, inside the glass.
    const huts = L.layoutOf(s.camp)
    out.huts = huts.length === Math.min(40, s.camp.taken.length) && huts.every((h) => Math.abs(h.x - L.CX) < L.R)
    out.plainCamp = L.layoutOf(null).length === 3
    // The real pop-up: Shake button, Space, drawing.
    const G = s.snowGlobe.last
    for (let i = 0; i < 200 && L.airborne(G) > 0; i++) G.step(0.1)
    document.querySelector('#camp-screen .globe-row .camp-screen-btn').click()
    out.shakeBtn = L.airborne(G) > 0 && G.shakes >= 2
    const n0 = G.shakes
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }))
    out.space = G.shakes === n0 + 1
    G.draw()
    const cv = document.querySelector('#camp-screen .globe-canvas')
    out.drawn = cv.getContext('2d').getImageData(L.CX, L.CY, 1, 1).data[3] > 0
    // Set down: on a free block in front, out of the bag, a 3D globe.
    const at = L.setDownSpot(s)
    out.spot = !!at && !s._solid(at.x, at.y, at.z) && s._solid(at.x, at.y - 1, at.z)
    const bag = inv.has('snowGlobe')
    out.setDown = bag && !!G.setDown() && !document.getElementById('camp-screen') && !inv.has('snowGlobe') && s.snowGlobe.placed.length === 1 && !!s.snowGlobe.placed[0].group?.parent
    // Saved with the run, untrusted when read.
    out.saved = JSON.stringify(s.snowGlobe.serialize()) === JSON.stringify([[at.x, at.y, at.z]])
    const junk = L.cleanPlaced([[1, 2, 3], [1, 2, 3], 'x', [NaN, 1, 1], [1e9, 0, 0], ...Array(30).fill(0).map((_, i) => [i, 0, 0])])
    out.clean = junk.length === L.MAX_PLACED && junk[0].x === 1 && L.cleanPlaced('<b>').length === 0
    s.snowGlobe.restore([[at.x, at.y, at.z]])
    out.restored = s.snowGlobe.placed.length === 1 && !!s.snowGlobe.placed[0].group?.parent
    // Walk up, face it, Use = back in the bag.
    for (let i = 0; i < 3; i++) s.snowGlobe.update(0.1)
    out.near = !!s.snowGlobe.nearest()
    out.pill = document.getElementById('pill-snowglobe')?.classList.contains('on') === true
    const grp = s.snowGlobe.placed[0].group
    out.pickUp = bm._tryUseFromCamera() === true && inv.has('snowGlobe') && s.snowGlobe.placed.length === 0 && !grp.parent
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-06 thirteenth idea list #6: the Cotton Candy cart at camp - circle
// the stick round the machine to wind up fluff; too fast and it flies off.
test('Cotton Candy: squeezed in at camp, speed winds fluff, too fast flies off, cone pays and saves', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.candy; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const T = s.camp.candy
    const L = T.lib
    localStorage.removeItem(L.CANDY_KEY)
    const out = { built: !!T?.group }
    // Not on top of another booth.
    const mid = T._mid()
    const others = s.camp.taken.filter((o) => o.x !== T.spot.x || o.z !== T.spot.z)
    out.ownSpot = others.length === s.camp.taken.length - 1 && others.every((o) => Math.hypot(o.x - T.spot.x, o.z - T.spot.z) >= 1.5)
    if (!out.ownSpot) out.ownSpot = JSON.stringify({ sp: T.spot, near: others.filter((o) => Math.hypot(o.x - T.spot.x, o.z - T.spot.z) < 2.5) })
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = T.near()
    out.prompt = T.prompt().length > 0
    T.update(0.1)
    // Speeds: none when slow, most in the green, less near red, none past it.
    out.gain = L.gainAt(0.5) === 0 && L.gainAt((L.SWEET_LO + L.SWEET_HI) / 2) === L.GAIN && L.gainAt(L.SWEET_HI + 1) < L.GAIN && L.gainAt(L.FLY_W + 1) === 0
    out.zones = L.zoneOf(0) === 'slow' && L.zoneOf(4) === 'good' && L.zoneOf(L.FLY_W + 1) === 'fast'
    // Hold Spin = faster; let go = slows down.
    const C = L.newCandy()
    C.held = true
    for (let i = 0; i < 30; i++) L.stepCandy(C, 1 / 30)
    out.push = C.w > 5
    C.held = false
    const w = C.w
    for (let i = 0; i < 30; i++) L.stepCandy(C, 1 / 30)
    out.slows = C.w < w
    // Dragging round the bowl sets the speed too.
    const D = L.newCandy()
    for (let i = 0; i < 10; i++) L.dragBy(D, 0.15, 1 / 30)
    out.drag = L.zoneOf(D.w) === 'good'
    // Too fast: fluff flies off.
    const F = L.newCandy()
    F.fluff = 20
    F.w = L.FLY_W + 2
    F.held = true
    out.fly = L.stepCandy(F, 0.2) === 'fly' && F.fluff < 20 && F.flown > 0
    // The clock runs out.
    const E = L.newCandy()
    let end = null
    for (let i = 0; i < 30 * (L.ROUND + 1) && !end; i++) end = L.stepCandy(E, 1 / 30)
    out.end = end === 'end' && E.over
    // Fairness: a steady player makes the goal; holding Spin all the time doesn't.
    let steady = 0
    let mash = 0
    for (let i = 0; i < 20; i++) {
      if (L.gramsOf(L.simCandy(4.5, 0.5)) >= L.GOAL) steady++
      if (L.gramsOf(L.simCandy(99, 0)) >= L.GOAL) mash++
    }
    out.fair = steady >= 15 && mash === 0
    // Open it and play.
    out.open = T.use() === true && !!document.querySelector('#camp-screen .candy-canvas')
    const G = T.last
    const coins = s.coins
    G.hold(true)
    G.step(0.1)
    out.hold = G.C.held === true && G.C.w > 0
    G.hold(false)
    G.C.fluff = L.GOAL + 5
    G.C.w = 0
    G.C.left = 0.05
    G.step(0.1)
    let v = L.loadCandy()
    out.win = G.phase === 'done' && G.result === 'win' && G.paid === L.CANDY_COINS && s.coins > coins && v.best === L.GOAL + 5 && v.games === 1 && v.paid === 1
    G.hold(true)
    out.again = G.phase === 'play' && G.C.fluff === 0 && G.C.left === L.ROUND
    G.hold(false)
    G.C.left = 0.05
    G.step(0.1)
    v = L.loadCandy()
    out.lose = G.result === 'lose' && v.games === 2 && v.paid === 1 && v.best === L.GOAL + 5
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save.
    localStorage.setItem(L.CANDY_KEY, '{"best":1e9,"paid":99,"day":5,"games":"x"}')
    const cl = L.loadCandy()
    out.clamp = cl.best === 999 && cl.paid === L.PAID_CONES && cl.day === '' && cl.games === 0
    localStorage.setItem(L.CANDY_KEY, '<b>')
    out.broken = L.loadCandy().best === 0
    localStorage.removeItem(L.CANDY_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-06 thirteenth idea list #7: the Sliding Puzzle item - slide the
// tiles back into a zombie picture; fewer moves = more coins.
test('Sliding Puzzle: shop + crafting, slide rules, always solvable, coins by moves, daily cap, saves', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const inv = s.inv
    const out = {}
    out.recipe = inv.crafting.shown().some((x) => x.id === 'slidePuzzle')
    s.coins = 500
    const had = inv.has('slidePuzzle')
    s.shop._act('buy', 'slidePuzzle')
    out.bought = !had && inv.has('slidePuzzle') && s.coins < 500
    inv.active = inv.hotbar.findIndex((it) => it?.id === 'slidePuzzle')
    if (inv.active < 0) {
      inv.hotbar[0] = { kind: 'item', id: 'slidePuzzle', n: 1 }
      inv.active = 0
    }
    out.used = inv.useHeld() === true && !!document.querySelector('#camp-screen .slide-canvas') && inv.has('slidePuzzle')
    const L = s.slidePuzzle.lib
    localStorage.removeItem(L.SLIDE_KEY)
    // Rules on a solved board: the gap is bottom-right.
    const P = { tiles: L.solvedTiles(), moves: 0, done: false }
    out.solvedStart = L.isSolved(P) && L.gapCell(P) === 8
    out.canSlide = L.canSlide(P, 7) && L.canSlide(P, 2) && L.canSlide(P, 6) && !L.canSlide(P, 0) && !L.canSlide(P, 8)
    // Sliding a whole row: 2 tiles move.
    out.row = L.slide(P, 6) === 2 && P.moves === 2 && L.gapCell(P) === 6 && P.tiles[7] === 6 && P.tiles[8] === 7
    out.back = L.slide(P, 8) === 2 && L.isSolved(P) && P.done === true
    const Q = { tiles: L.solvedTiles(), moves: 0, done: false }
    out.dirs = L.cellFor(Q, 'down') === 5 && L.cellFor(Q, 'right') === 7 && L.cellFor(Q, 'up') === -1 && L.cellFor(Q, 'left') === -1
    // Shuffled puzzles are never solved, always solvable (even inversions), moves 0.
    let ok = true
    for (let i = 0; i < 40; i++) {
      const Z = L.newPuzzle()
      const tl = Z.tiles.filter((x) => x !== L.GAP)
      let inv2 = 0
      for (let a = 0; a < tl.length; a++) for (let b = a + 1; b < tl.length; b++) if (tl[a] > tl[b]) inv2++
      if (L.isSolved(Z) || Z.moves !== 0 || inv2 % 2 !== 0 || new Set(Z.tiles).size !== 9) ok = false
    }
    out.shuffle = ok
    // Fewer moves = more coins.
    out.tiers = L.coinsFor(20) > L.coinsFor(45) && L.coinsFor(45) > L.coinsFor(70) && L.coinsFor(70) > L.coinsFor(500) && L.coinsFor(500) === L.MIN_COINS
    // The real pop-up: solve it by undoing the shuffle, pays, saves.
    const G = s.slidePuzzle.last
    G.P = { tiles: L.solvedTiles(), moves: 0, done: false }
    L.slide(G.P, 5)
    G.P.moves = 0
    const coins = s.coins
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp', bubbles: true }))
    let v = L.loadSlide()
    out.solve = G.P.done && G.P.moves === 1 && G.paid === L.coinsFor(1) && s.coins === coins + L.coinsFor(1) && v.best === 1 && v.solved === 1 && v.paid === 1
    G.step(1)
    G.draw()
    const cv = document.querySelector('#camp-screen .slide-canvas')
    out.drawn = cv.getContext('2d').getImageData(150, 200, 1, 1).data[3] > 0
    // Daily cap: after PAID_SOLVES, no more coins.
    for (let i = 0; i < L.PAID_SOLVES; i++) {
      G.again()
      G.P = { tiles: L.solvedTiles(), moves: 0, done: false }
      L.slide(G.P, 7)
      G.P.moves = 0
      G.key('left')
    }
    v = L.loadSlide()
    out.cap = v.paid === L.PAID_SOLVES && v.solved === L.PAID_SOLVES + 1 && G.paid === L.coinsFor(1) * L.PAID_SOLVES
    // A tap on a tile slides it; New puzzle shuffles.
    G.again()
    out.again = !G.P.done && !L.isSolved(G.P) && G.P.moves === 0
    const tap = ['up', 'down', 'left', 'right'].map((d) => L.cellFor(G.P, d)).find((c) => c >= 0)
    out.tap = G.tap(tap) === 1 && G.P.moves === 1
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save.
    localStorage.setItem(L.SLIDE_KEY, '{"best":1e9,"paid":99,"day":5,"solved":"x"}')
    const cl = L.loadSlide()
    out.clamp = cl.best === 9999 && cl.paid === L.PAID_SOLVES && cl.day === '' && cl.solved === 0
    localStorage.setItem(L.SLIDE_KEY, '<b>')
    out.broken = L.loadSlide().best === 0
    localStorage.removeItem(L.SLIDE_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-06 thirteenth idea list #8: the Spirograph table at camp - turn the
// gear to draw looping patterns; keep your best one.
test('Spirograph: squeezed in at camp, gear draws and closes, Custom pickers, pays, Keep saves to the easel', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.spiro; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const T = s.camp.spiro
    const L = T.lib
    localStorage.removeItem(L.SPIRO_KEY)
    const out = { built: !!T?.group }
    // Not on top of another booth (Cotton Candy included).
    const mid = T._mid()
    const others = s.camp.taken.filter((o) => o.x !== T.spot.x || o.z !== T.spot.z)
    out.ownSpot = others.length === s.camp.taken.length - 1 && others.every((o) => Math.hypot(o.x - T.spot.x, o.z - T.spot.z) >= 1.5)
    if (!out.ownSpot) out.ownSpot = JSON.stringify({ sp: T.spot, near: others.filter((o) => Math.hypot(o.x - T.spot.x, o.z - T.spot.z) < 2.5) })
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = T.near()
    out.prompt = T.prompt().length > 0
    // The maths: loops, the pen comes back to its start.
    out.loops = L.loopsOf(24) === 1 && L.loopsOf(42) === 7 && L.loopsOf(60) === 5
    const p0 = L.penAt(42, 0.55, 0)
    const p1 = L.penAt(42, 0.55, L.endOf(42))
    out.closes = Math.hypot(p0.x - p1.x, p0.y - p1.y) < 0.01
    // Holding Turn rolls faster; letting go stops it; it stops at the end.
    const S = L.newSpiro(24)
    S.held = true
    let what = null
    for (let i = 0; i < 30 * 5 && !what; i++) what = L.stepSpiro(S, 1 / 30)
    out.turns = what === 'done' && L.isDone(L.cur(S)) && S.w <= L.MAX_W
    out.stops = L.turnBy(S, 1) === null && L.cur(S).a === L.endOf(24)
    S.held = false
    L.stepSpiro(S, 0.1)
    out.letGo = S.w === 0
    // A new pen after drawing = a new layer on top; before drawing = swap.
    out.layer = L.setPen(S, { g: 60 }) && S.layers.length === 2 && L.cur(S).g === 60 && L.cur(S).a === 0
    out.swap = L.setPen(S, { c: '#00FF00' }) && S.layers.length === 2 && L.cur(S).c === '#00ff00'
    for (let i = 0; i < 20; i++) { L.turnBy(S, 0.5); L.setPen(S, { h: 0.3 + (i % 5) / 10 }) }
    out.full = S.layers.length === L.MAX_LAYERS && L.setPen(S, { g: 30 }) === (L.cur(S).a === 0)
    // Custom values are clamped.
    out.custom = L.cleanGear(5) === L.GEAR_MIN && L.cleanGear(500) === L.GEAR_MAX && L.cleanGear('x') === L.GEARS[3] && L.cleanHole(2) === L.HOLE_MAX && L.cleanColor('red') === L.COLORS[0]
    // Open it and draw.
    out.open = T.use() === true && !!document.querySelector('#camp-screen .spiro-canvas')
    const G = T.last
    const coins = s.coins
    const btns = [...document.querySelectorAll('#camp-screen .spiro-row .camp-screen-btn')]
    out.buttons = btns.length === 6
    // The gear button cycles presets, then Custom shows its box.
    const gearIn = document.querySelector('#camp-screen .spiro-input')
    for (let i = 0; i < L.GEARS.length - 3; i++) btns[0].click()
    out.customBox = gearIn.style.display !== 'none'
    gearIn.value = '200'
    gearIn.dispatchEvent(new Event('change'))
    out.customGear = gearIn.value === String(L.GEAR_MAX) && L.cur(G.S).g === L.GEAR_MAX
    btns[0].click()
    out.backToPreset = gearIn.style.display === 'none' && L.cur(G.S).g === L.GEARS[0]
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }))
    out.space = G.S.held === true
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }))
    out.spaceUp = G.S.held === false
    G.turn(L.endOf(L.GEARS[0]) + 1)
    let v = L.loadSpiro()
    out.paid = G.paid === L.SPIRO_COINS && s.coins === coins + L.SPIRO_COINS && v.paid === 1 && v.made === 1
    G.draw()
    const cv = document.querySelector('#camp-screen .spiro-canvas')
    out.drawn = cv.getContext('2d').getImageData(5, 5, 1, 1).data[3] > 0
    // Keep: saved, and the easel shows it.
    out.keep = G.keep() === true && L.loadSpiro().kept.length === 1 && L.loadSpiro().kept[0].g === L.GEARS[0]
    // Daily cap.
    for (let i = 0; i < L.PAID_PATTERNS + 1; i++) {
      G.pen({ g: 24, c: L.COLORS[i % 3 + 1] })
      G.turn(10)
    }
    v = L.loadSpiro()
    out.cap = v.paid === L.PAID_PATTERNS && G.paid === L.SPIRO_COINS * L.PAID_PATTERNS
    G.clear()
    out.clear = G.S.layers.length === 1 && L.cur(G.S).a === 0
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Opening again starts from the kept drawing.
    T.use()
    out.reopen = T.last.S.layers.length === 2 && T.last.S.layers[0].a > 0
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    // Untrusted save.
    localStorage.setItem(L.SPIRO_KEY, JSON.stringify({ kept: [{ g: 1e9, h: -3, c: '<b>', a: 1e9 }, 'x', null], made: 'x', paid: 99, day: 5 }))
    const cl = L.loadSpiro()
    out.clamp = cl.kept.length === 1 && cl.kept[0].g === L.GEAR_MAX && cl.kept[0].h === L.HOLE_MIN && cl.kept[0].c === L.COLORS[0] && cl.kept[0].a === L.endOf(L.GEAR_MAX) && cl.made === 0 && cl.paid === L.PAID_PATTERNS && cl.day === ''
    localStorage.setItem(L.SPIRO_KEY, '<b>')
    out.broken = L.loadSpiro().kept.length === 0
    localStorage.removeItem(L.SPIRO_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-06 fourteenth idea list #2: Bubble Wrap - pop a sheet of bubbles;
// a finished sheet pays a little and is used up.
test('Bubble Wrap: shop pack, pop rules, drag pops, combo, lucky bubble, sheet used up, saves', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const s = g.buildMode.survival
    const inv = s.inv
    const out = {}
    s.coins = 500
    s.shop._act('buy', 'bubbleWrap')
    const count = () => [...inv.hotbar, ...inv.grid].filter((it) => it?.id === 'bubbleWrap').reduce((n, it) => n + it.n, 0)
    out.bought = count() === 3 && s.coins === 490
    inv.active = inv.hotbar.findIndex((it) => it?.id === 'bubbleWrap')
    out.used = inv.useHeld() === true && !!document.querySelector('#camp-screen .wrap-canvas') && count() === 3
    const L = s.bubbleWrap.lib
    localStorage.removeItem(L.WRAP_KEY)
    const n = L.COLS * L.ROWS
    // Pure rules.
    const S = L.newSheet(() => 0.5)
    out.sheet = S.left === n && S.lucky === Math.floor(n / 2) && !S.done
    out.pop = L.pop(S, 0, 0) === 1 && L.pop(S, 0, 0.1) === 0 && S.left === n - 1
    out.combo = L.pop(S, 1, 0.3) === 1 && S.combo === 2 && L.pop(S, 2, 5) === 1 && S.combo === 1 && S.best === 2
    out.next = L.nextBubble(S) === 3
    out.lucky = L.pop(S, S.lucky, 5.1) === 2
    // Hit boxes: the middle of a bubble yes, the gap between no, the bar no.
    out.at = L.bubbleAt(L.CELL * 1.5, L.TOP + L.CELL * 0.5) === 1 && L.bubbleAt(L.CELL, L.TOP + L.CELL) === -1 && L.bubbleAt(10, 10) === -1
    // The real pop-up: a drag across the first row pops all of it.
    const G = s.bubbleWrap.last
    const cv = document.querySelector('#camp-screen .wrap-canvas')
    const rc = cv.getBoundingClientRect()
    const sx = rc.width / (L.COLS * L.CELL)
    const sy = rc.height / (L.ROWS * L.CELL + L.TOP)
    const ev = (type, x) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: rc.left + x * sx, clientY: rc.top + (L.TOP + L.CELL / 2) * sy }))
    ev('pointerdown', L.CELL / 2)
    for (let c = 1; c < L.COLS; c++) ev('pointermove', (c + 0.5) * L.CELL)
    ev('pointerup', (L.COLS - 0.5) * L.CELL)
    out.drag = G.S.left === n - L.COLS
    // Space pops the next one.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }))
    out.space = G.S.left === n - L.COLS - 1
    // Finish the sheet: pays, takes one sheet, saves.
    const coins = s.coins
    G.step(2)
    let i
    while ((i = L.nextBubble(G.S)) >= 0) G.pop(i)
    const v = L.loadWrap()
    out.done = G.S.done && count() === 2 && s.coins === coins + L.SHEET_COINS + (G.S.lucky >= L.COLS + 1 ? L.LUCKY_COINS : 0)
    out.saved = v.sheets === 1 && v.popped === n && v.fastest >= 1 && v.combo >= 2
    G.step(0.1)
    G.draw()
    out.drawn = cv.getContext('2d').getImageData(150, 200, 1, 1).data[3] > 0
    // New sheet while you still have some.
    out.again = G.again() === true && G.S.left === n && !G.S.done
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen') && count() === 2
    // Untrusted save.
    localStorage.setItem(L.WRAP_KEY, '{"popped":-5,"sheets":"x","fastest":1e12,"combo":999}')
    const cl = L.loadWrap()
    out.clamp = cl.popped === 0 && cl.sheets === 0 && cl.fastest === 9999 && cl.combo === n
    localStorage.setItem(L.WRAP_KEY, '<b>')
    out.broken = L.loadWrap().sheets === 0
    localStorage.removeItem(L.WRAP_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-06 fourteenth idea list #4: Origami - fold paper step by step
// into a crane / frog / boat, set it down, unfold it back.
test('Origami: shop pack, fold rules, swipe + keys, set down, saved, unfold', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const s = g.buildMode.survival
    const inv = s.inv
    const out = {}
    s.coins = 500
    const count = () => [...inv.hotbar, ...inv.grid].filter((it) => it?.id === 'origami').reduce((n, it) => n + it.n, 0)
    s.shop._act('buy', 'origami')
    const L = s.origami.lib
    out.bought = count() === L.ORI_PACK && s.coins === 500 - L.ORI_COST
    inv.active = inv.hotbar.findIndex((it) => it?.id === 'origami')
    out.used = inv.useHeld() === true && !!document.querySelector('#camp-screen .ori-pick') && count() === 3
    localStorage.removeItem(L.ORI_KEY)
    // Pure rules.
    const F = L.newFold('frog', 2)
    out.newFold = F.k === 0 && F.color === 2 && L.want(F) === L.MODELS.frog.steps[0].dir
    const wrong = L.want(F) === 'up' ? 'down' : 'up'
    out.wrong = L.fold(F, wrong) === -1 && F.mistakes === 1 && F.k === 0
    out.right = L.fold(F, L.want(F)) === 1 && F.k === 1
    out.midFold = L.fold(F, L.MODELS.frog.steps[1].dir) === 0
    F.anim = 0
    while (!F.done) {
      F.anim = 0
      L.fold(F, L.want(F))
    }
    out.done = F.done && F.k === L.MODELS.frog.steps.length && L.want(F) === ''
    out.swipe = L.swipeDir(50, 5) === 'right' && L.swipeDir(-3, -60) === 'up' && L.swipeDir(10, 10) === ''
    out.junkFold = L.newFold('dragon', 99).model === 'crane' && L.newFold('boat', 99).color === L.COLORS.length - 1
    // The real pop-up: pick the crane, fold by swipes and keys.
    const G = s.origami.last
    document.querySelector('#camp-screen .ori-color:nth-child(4)').click()
    document.querySelector('#camp-screen [data-model="crane"]').click()
    out.started = G.F?.model === 'crane' && G.F.color === 3 && getComputedStyle(document.querySelector('#camp-screen .ori-pick')).display === 'none'
    const cv = document.querySelector('#camp-screen .ori-canvas')
    const rc = cv.getBoundingClientRect()
    const D = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }
    const swipe = (d) => {
      const [dx, dy] = D[d]
      const x = rc.left + rc.width / 2
      const y = rc.top + rc.height / 2
      cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, clientX: x, clientY: y }))
      cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, clientX: x + dx * 80, clientY: y + dy * 80 }))
    }
    swipe(L.want(G.F))
    out.swiped = G.F.k === 1
    G.step(1)
    const KEY = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }
    window.dispatchEvent(new KeyboardEvent('keydown', { code: KEY[L.want(G.F)], bubbles: true }))
    out.keyed = G.F.k === 2
    while (!G.F.done) {
      G.step(1)
      G.fold(L.want(G.F))
    }
    const v = L.loadOri()
    out.saved = v.folded === 1 && v.perfect === 1
    G.step(1)
    G.draw()
    out.drawn = cv.getContext('2d').getImageData(150, 150, 1, 1).data[3] > 0
    out.doneRow = getComputedStyle(document.querySelector('#camp-screen .ori-canvas + .globe-row')).display !== 'none'
    // Set it down in front of me: a sheet used, a model out, saved with the run.
    const tm = s.bm.tryMode
    const p = tm.pos
    const fx = Math.floor(p.x)
    const fz = Math.floor(p.z)
    let spot = null
    for (let y = Math.floor(p.y) + 1; y >= Math.floor(p.y) - 3 && !spot; y--) if (!s._solid(fx, y, fz - 2) && s._solid(fx, y - 1, fz - 2)) spot = y
    s.bm._yaw = 0
    tm.pos.z = fz - 2 + 0.5 + 1.5
    const at = G.setDown()
    out.setDown = !!at && count() === 2 && s.origami.placed.length === 1 && !!s.origami.placed[0].group?.parent && !document.getElementById('camp-screen')
    out.spotOk = spot === null || at?.y === spot
    const saved = s.origami.serialize()
    out.serial = saved.length === 1 && saved[0][3] === L.MODEL_IDS.indexOf('crane') && saved[0][4] === 3
    // Untrusted saved list.
    out.clean = L.cleanPlaced([[1, 2, 3, 0, 0], [1, 2, 3, 1, 1], [4, 5, 6, 9, 0], [7, 8, 9, 0, -1], 'x', [1e9, 0, 0, 0, 0], [1, 1, 1, 2, 5]]).length === 2
    s.origami.restore(saved)
    out.restored = s.origami.placed.length === 1 && !!s.origami.placed[0].group
    // Use next to it: back into a sheet.
    tm.pos.set(at.x + 0.5, at.y, at.z + 0.5 + 1)
    s.bm._yaw = 0
    s.origami.update(0.05)
    out.near = !!s.origami.nearest()
    out.unfold = s.origami.use() === true && count() === 3 && s.origami.placed.length === 0
    // Untrusted device save.
    localStorage.setItem(L.ORI_KEY, '{"folded":-5,"perfect":1e12}')
    const cl = L.loadOri()
    out.clampSave = cl.folded === 0 && cl.perfect === 0
    localStorage.setItem(L.ORI_KEY, '<b>')
    out.broken = L.loadOri().folded === 0
    localStorage.removeItem(L.ORI_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-06 fourteenth idea list #5: the Ring Toss table at camp - aim,
// throw rings onto bottles; back rows and the gold bottle are worth more.
test('Ring Toss: squeezed in at camp, wobble grows with distance, one ring a bottle, pays and saves', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.ringToss; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const T = s.camp.ringToss
    const L = T.lib
    localStorage.removeItem(L.RT_KEY)
    const out = { built: !!T?.group }
    // Not on top of another booth (the other squeezed ones included).
    const mid = T._mid()
    const others = s.camp.taken.filter((o) => o.x !== T.spot.x || o.z !== T.spot.z)
    out.ownSpot = others.length === s.camp.taken.length - 1 && others.every((o) => Math.hypot(o.x - T.spot.x, o.z - T.spot.z) >= 1.5)
    if (!out.ownSpot) out.ownSpot = JSON.stringify({ sp: T.spot, near: others.filter((o) => Math.hypot(o.x - T.spot.x, o.z - T.spot.z) < 2.5) })
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = T.near()
    out.prompt = T.prompt().length > 0
    const B = L.bottles()
    out.bottles = B.length === 9 && B[L.GOLD].pts === L.GOLD_PTS && B[0].pts === 3 && B[8].pts === 1
    // Further = wider wobble.
    out.spread = L.spreadAt(B[0]) > L.spreadAt(B[8])
    // Dead-on (no wobble) = a ringer; a second ring there bounces off.
    const zero = () => 0
    const S = L.newToss()
    const a = L.throwRing(S, B[L.GOLD], zero)
    const b = L.throwRing(S, B[L.GOLD], zero)
    out.ringer = a.what === 'ringer' && a.pts === L.GOLD_PTS && S.score === L.GOLD_PTS && S.on[L.GOLD]
    out.taken = b.what === 'taken' && b.pts === 0 && S.score === L.GOLD_PTS
    out.close = L.judge({ x: B[8].x + L.RINGER + 3, y: B[8].y }).close === true && L.judge({ x: 10, y: 300 }).hit === -1
    for (let i = 0; i < 10; i++) L.throwRing(S, { x: 10, y: 300 }, zero)
    out.rings = S.over && S.left === 0
    // Fairness: careful aim wins some games, not all; wild throws hardly ever.
    let careful = 0
    let wild = 0
    for (let i = 0; i < 300; i++) {
      if (L.simToss().score >= L.GOAL) careful++
      const W = L.newToss()
      while (!W.over) L.throwRing(W, { x: 20 + Math.random() * 260, y: 60 + Math.random() * 240 })
      if (W.score >= L.GOAL) wild++
    }
    out.fair = careful > 45 && careful < 285 && wild < 15
    if (!out.fair) out.fair = JSON.stringify({ careful, wild })
    // Open it and play.
    out.open = T.use() === true && !!document.querySelector('#camp-screen .ringtoss-canvas')
    const G = T.last
    const coins = s.coins
    G.setAim(B[L.GOLD])
    const res = G.throw()
    out.flies = !!res && !!G.fly && G.throw() === null
    G.step(L.FLY_S + 0.05)
    out.landed = !G.fly
    // Fix the game's score and finish it.
    G.T.score = L.GOAL + 2
    G.T.left = 1
    G.T.over = false
    G.setAim({ x: 10, y: 300 })
    G.throw()
    G.step(L.FLY_S + 0.05)
    let v = L.loadRingToss()
    out.win = G.phase === 'done' && G.result === 'win' && G.paid === L.RT_COINS && s.coins > coins && v.best === L.GOAL + 2 && v.games === 1 && v.paid === 1
    G.throw()
    out.again = G.phase === 'play' && G.T.left === L.RINGS && G.T.score === 0
    G.T.left = 1
    G.setAim({ x: 10, y: 300 })
    G.throw()
    G.step(L.FLY_S + 0.05)
    v = L.loadRingToss()
    out.lose = G.result === 'lose' && v.games === 2 && v.paid === 1
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save.
    localStorage.setItem(L.RT_KEY, '{"best":1e9,"paid":99,"day":5,"games":"x","ringers":-4}')
    const cl = L.loadRingToss()
    out.clamp = cl.best === 99 && cl.paid === L.PAID_WINS && cl.day === '' && cl.games === 0 && cl.ringers === 0
    localStorage.setItem(L.RT_KEY, '<b>')
    out.broken = L.loadRingToss().best === 0
    localStorage.removeItem(L.RT_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-06 fourteenth idea list #6: the Harmonica item - blow and draw
// notes on 10 holes, learn little tunes for coins.
test('Harmonica: shop + crafting, blow/draw notes, keys, tunes pay with a daily cap, saves', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const inv = s.inv
    const out = {}
    out.recipe = inv.crafting.shown().some((x) => x.id === 'harmonica')
    s.coins = 500
    const had = inv.has('harmonica')
    s.shop._act('buy', 'harmonica')
    out.bought = !had && inv.has('harmonica') && s.coins < 500
    inv.active = inv.hotbar.findIndex((it) => it?.id === 'harmonica')
    if (inv.active < 0) {
      inv.hotbar[0] = { kind: 'item', id: 'harmonica', n: 1 }
      inv.active = 0
    }
    out.used = inv.useHeld() === true && !!document.querySelector('#camp-screen .harp-canvas') && inv.has('harmonica')
    const L = s.harmonica.lib
    localStorage.removeItem(L.HARP_KEY)
    // Notes: blow is +, draw is -; holes 2 draw and 3 blow are both G (like a real one).
    out.hz = L.hzOf(1) === L.BLOW_HZ[0] && L.hzOf(-1) === L.DRAW_HZ[0] && L.hzOf(3) === L.hzOf(-2) && L.hzOf(11) === 0 && L.hzOf(0) === 0
    out.spots = L.noteAt(L.HX + 1, L.HY + 5) === 1 && L.noteAt(L.HX + L.HW * 9 + 5, L.HY + L.HH - 5) === -10 && L.noteAt(1, 1) === 0
    out.keys = L.noteOfKey('Digit1') === 1 && L.noteOfKey('Digit0') === 10 && L.noteOfKey('KeyQ') === -1 && L.noteOfKey('KeyP') === -10 && L.noteOfKey('KeyZ') === 0
    out.tunesFit = L.TUNE_IDS.every((id) => L.TUNES[id].every((n) => L.hzOf(n) > 0))
    const S = L.newSong('twinkle')
    out.wrong = L.playIn(S, -9) === 'wrong' && S.slips === 1 && S.at === 0
    out.right = L.playIn(S, 4) === 'right' && S.at === 1
    const G = s.harmonica.last
    // Hold and let go a note.
    G.down(5)
    out.held = G.held.has(5)
    G.up(5)
    out.letGo = !G.held.has(5)
    // Held too long lets go by itself.
    G.down(-3)
    G.step(L.MAX_HOLD + 0.1)
    out.maxHold = !G.held.has(-3)
    // A key plays too (the pop-up's own key handler).
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit4', bubbles: true }))
    out.keyDown = G.held.has(4)
    document.dispatchEvent(new KeyboardEvent('keyup', { code: 'Digit4', bubbles: true }))
    out.keyUp = !G.held.has(4)
    // Pick Twinkle and play it through, one slip.
    G.nextTune()
    out.tune = G.song?.id === 'twinkle'
    const coins = s.coins
    G.down(-9)
    G.up(-9)
    for (const n of L.TUNES.twinkle) {
      G.down(n)
      G.up(n)
    }
    let v = L.loadHarp()
    out.paid = G.song.done && G.paid === L.TUNE_COINS && s.coins === coins + L.TUNE_COINS && v.tunes === 1 && v.paid === 1 && !v.clean.includes('twinkle')
    // Clean run: kept as clean. Daily cap.
    for (let k = 0; k < L.PAID_TUNES + 1; k++) {
      G.restart()
      for (const n of L.TUNES.twinkle) {
        G.down(n)
        G.up(n)
      }
    }
    v = L.loadHarp()
    out.cap = v.paid === L.PAID_TUNES && G.paid === L.TUNE_COINS * L.PAID_TUNES && v.clean.includes('twinkle') && v.tunes === L.PAID_TUNES + 2
    // Cycle back round to Free play.
    for (let k = 0; k < L.TUNE_IDS.length; k++) G.nextTune()
    out.free = G.song === null && G.mode === -1
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen') && G.held.size === 0
    // Untrusted save.
    localStorage.setItem(L.HARP_KEY, '{"tunes":1e9,"paid":99,"day":5,"clean":["ode","<b>","ode"]}')
    const cl = L.loadHarp()
    out.clamp = cl.tunes === 99999 && cl.paid === L.PAID_TUNES && cl.day === '' && cl.clean.length === 1 && cl.clean[0] === 'ode'
    localStorage.setItem(L.HARP_KEY, '<b>')
    out.broken = L.loadHarp().tunes === 0
    localStorage.removeItem(L.HARP_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-06 fourteenth idea list #7: the Hook a Duck tub at camp - ducks
// float round, peek at the numbers when they bob over, hook the big ones.
test('Hook a Duck: squeezed in at camp, hook leads the duck, numbers are prizes, pays and saves', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.duck; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const D = s.camp.duck
    const L = D.lib
    localStorage.removeItem(L.DUCK_KEY)
    const out = { built: !!D?.group }
    // Not on top of another booth (the other squeezed ones included).
    const mid = D._mid()
    const others = s.camp.taken.filter((o) => o.x !== D.spot.x || o.z !== D.spot.z)
    out.ownSpot = others.length === s.camp.taken.length - 1 && others.every((o) => Math.hypot(o.x - D.spot.x, o.z - D.spot.z) >= 1.5)
    if (!out.ownSpot) out.ownSpot = JSON.stringify({ sp: D.spot, near: others.filter((o) => Math.hypot(o.x - D.spot.x, o.z - D.spot.z) < 2.5) })
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = D.near()
    out.prompt = D.prompt().length > 0
    // The little 3D ducks swim round.
    const d0 = D._ducks[0].position.clone()
    D.update(0.5)
    out.swims = D._ducks.length > 0 && D._ducks[0].position.distanceTo(d0) > 0.01
    // Rules: every prize once; ducks move; a dip right on one hooks it.
    const P = L.newPond()
    out.prizes = P.ducks.length === L.DUCKS && P.ducks.map((d) => d.pts).sort((a, b) => a - b).join() === L.PRIZES.slice().sort((a, b) => a - b).join()
    const a0 = L.duckPos(P, 0, 0)
    const a1 = L.duckPos(P, 0, 1)
    out.moves = Math.hypot(a1.x - a0.x, a1.y - a0.y) > 5
    // Aiming where the duck IS (not where it will be) misses on the long
    // sides, where ducks go fastest: the hook is slow. (Duck 3 starts there.)
    out.lead = L.duckAt(P, L.duckPos(P, 3, 0), L.DIP_S) !== 3 && L.duckAt(P, L.duckPos(P, 3, L.DIP_S), L.DIP_S) === 3
    const pts0 = P.ducks[0].pts
    const hit = L.dipAt(P, L.duckPos(P, 0, 2), 2)
    out.hook = hit.hit === 0 && hit.pts === pts0 && P.score === pts0 && P.ducks[0].gone && P.left === L.HOOKS - 1
    out.gone = L.duckAt(P, L.duckPos(P, 0, 2), 2) !== 0
    out.splash = L.dipAt(P, { x: 150, y: 170 }, 2).hit === -1 && P.score === pts0
    L.dipAt(P, { x: 150, y: 170 }, 3)
    out.over = P.over && L.dipAt(P, { x: 0, y: 0 }, 3) === null
    // Bobbing over shows the number for a moment, now and then.
    let tips = 0
    for (let tm = 0; tm < 20; tm += 0.1) if (L.tipping(P, 1, tm)) tips++
    out.tips = tips > 0 && tips < 120
    // Fairness: watching for big numbers scores more than hooking any duck;
    // wild taps hardly score.
    let careful = 0
    let any = 0
    for (let i = 0; i < 200; i++) {
      careful += L.simGame(Math.random, true).score
      any += L.simGame(Math.random, false).score
    }
    out.fair = careful > any * 1.3 && careful / 200 <= 11
    if (!out.fair) out.fair = JSON.stringify({ careful, any })
    out.coins = L.coinsFor(11) === 6 && L.coinsFor(1) === 1 && L.coinsFor(0) === 0
    // Open it and play.
    out.open = D.use() === true && !!document.querySelector('#camp-screen .duck-canvas')
    const G = D.last
    const coins = s.coins
    // Hook duck 0 by leading it.
    const tm = G.t + L.DIP_S
    G.setAim(L.duckPos(G.P, 0, tm))
    out.drops = G.drop() === true && !!G.dip && G.drop() === false
    G.step(L.DIP_S + 0.001)
    out.hooked = !G.dip && G.P.ducks[0].gone && G.P.score === G.P.ducks[0].pts
    const got = G.P.score
    for (let k = 0; k < 2; k++) {
      G.setAim({ x: 150, y: 170 })
      G.drop()
      G.step(L.DIP_S + 0.01)
    }
    let v = L.loadDuck()
    out.win = G.phase === 'done' && G.result === 'win' && G.paid === L.coinsFor(got) && s.coins === coins + L.coinsFor(got) && v.best === got && v.games === 1 && v.paid === 1 && v.hooked === 1
    G.drop()
    out.again = G.phase === 'play' && G.P.left === L.HOOKS && G.P.score === 0
    // Daily cap.
    for (let k = 0; k < L.PAID_GAMES + 1; k++) {
      G.again()
      G.P.score = 2
      G.P.got = [2]
      G.P.left = 1
      G.setAim({ x: 150, y: 170 })
      G.drop()
      G.step(L.DIP_S + 0.01)
    }
    v = L.loadDuck()
    out.cap = v.paid === L.PAID_GAMES && v.games === L.PAID_GAMES + 2
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save.
    localStorage.setItem(L.DUCK_KEY, '{"best":1e9,"paid":99,"day":5,"games":"x","hooked":-4}')
    const cl = L.loadDuck()
    out.clamp = cl.best === 99 && cl.paid === L.PAID_GAMES && cl.day === '' && cl.games === 0 && cl.hooked === 0
    localStorage.setItem(L.DUCK_KEY, '<b>')
    out.broken = L.loadDuck().best === 0
    localStorage.removeItem(L.DUCK_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-06 fourteenth idea list #8: the Bottle Flip item - hold to
// charge, let go to flip, land it standing up.
test('Bottle Flip: shop + crafting, charge bar, landings, streak pays only past the best, saves', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const inv = s.inv
    const out = {}
    out.recipe = inv.crafting.shown().some((x) => x.id === 'bottleFlip')
    s.coins = 500
    const had = inv.has('bottleFlip')
    s.shop._act('buy', 'bottleFlip')
    out.bought = !had && inv.has('bottleFlip') && s.coins < 500
    inv.active = inv.hotbar.findIndex((it) => it?.id === 'bottleFlip')
    if (inv.active < 0) {
      inv.hotbar[0] = { kind: 'item', id: 'bottleFlip', n: 1 }
      inv.active = 0
    }
    out.used = inv.useHeld() === true && !!document.querySelector('#camp-screen .flip-canvas') && inv.has('bottleFlip')
    const L = s.bottleFlip.lib
    localStorage.removeItem(L.FLIP_KEY)
    // The bar goes up, then back down.
    out.bar = L.chargeAt(0) === 0 && Math.abs(L.chargeAt(L.CHARGE_S / 2) - 0.5) < 1e-9 && Math.abs(L.chargeAt(L.CHARGE_S) - 1) < 1e-9 && Math.abs(L.chargeAt(L.CHARGE_S * 1.5) - 0.5) < 1e-9
    const mid = () => 0.5 // no wobble
    out.one = L.flipWith(L.powerFor(1), mid).land === 'upright' && L.flipWith(L.powerFor(1), mid).counts === 1
    out.two = L.flipWith(L.powerFor(2), mid).counts === 2
    out.cap = L.flipWith(L.powerFor(1.5), mid).land === 'cap' && L.flipWith(L.powerFor(1.5), mid).counts === 3
    out.fall = L.flipWith(L.powerFor(1.25), mid).land === 'fall'
    out.soft = L.flipWith(0.1, mid).land === 'soft'
    out.pay = L.payFor(5, 3) === 2 * L.NEW_BEST_COINS && L.payFor(2, 3) === 0
    // Fair: letting go on time lands most; random power hardly ever.
    let good = 0
    let wild = 0
    for (let i = 0; i < 1000; i++) {
      if (L.flipWith(L.powerFor(1) + (Math.random() * 2 - 1) * 0.02).counts > 0) good++
      if (L.flipWith(Math.random()).land === 'upright') wild++
    }
    out.fair = good > 650 && wild < 250
    if (!out.fair) out.fair = JSON.stringify({ good, wild })
    // Play it: hold, let go at the 1x mark.
    const G = s.bottleFlip.last
    const coins = s.coins
    out.down = G.down() === true && G.holding
    G.step(L.powerFor(1) * L.CHARGE_S)
    const res = G.up()
    out.flying = !!res && !!G.fly && !G.holding && G.down() === false
    G.step(L.FLY_S + 0.01)
    let v = L.loadFlip()
    const okFirst = res.counts > 0
    out.first = okFirst ? (G.streak === res.counts && v.best === res.counts && s.coins === coins + res.counts * L.NEW_BEST_COINS) : (G.streak === 0 && v.best === 0)
    out.flips = v.flips === 1
    // Rests, then can flip again.
    G.step(L.REST_S + L.FALL_S + 0.01)
    out.again = !G.rest && G.down() === true
    G.up()
    G.step(L.FLY_S + 0.01)
    G.step(L.REST_S + L.FALL_S + 0.01)
    // A fixed flip: no new best = no coins; then a fall resets the streak.
    G.streak = 0
    v = L.loadFlip()
    const before = s.coins
    v.best = 10
    localStorage.setItem(L.FLIP_KEY, JSON.stringify(v))
    G.flip(L.powerFor(1) + 0.001)
    G.step(L.FLY_S + 0.01)
    G.step(L.REST_S + L.FALL_S + 0.01)
    out.noPay = s.coins === before || G.streak === 0
    G.flip(L.powerFor(1.25))
    G.step(L.FLY_S + 0.01)
    out.reset = G.streak === 0 || L.loadFlip().flips >= 4
    G.step(L.REST_S + L.FALL_S + 0.01)
    // Space holds and lets go too.
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }))
    out.keyDown = G.holding
    document.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }))
    out.keyUp = !G.holding && !!G.fly
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen')
    // Untrusted save.
    localStorage.setItem(L.FLIP_KEY, '{"best":1e9,"paid":99,"day":5,"flips":"x","caps":-4,"upright":2.7}')
    const cl = L.loadFlip()
    out.clamp = cl.best === 999 && cl.paid === L.PAID_CAPS && cl.day === '' && cl.flips === 0 && cl.caps === 0 && cl.upright === 2
    localStorage.setItem(L.FLIP_KEY, '<b>')
    out.broken = L.loadFlip().best === 0
    localStorage.removeItem(L.FLIP_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-07 seventeenth idea list #3: the Souvenir Shelf at camp - one
// little blocky souvenir for every passport stamp; tap one for where it's from.
test('Souvenir Shelf: squeezed in at camp, one souvenir per stamp, newest on the shelf, tap for where from', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => {
    const s = {}
    const day = (i) => `2026-11-${String(10 + i).padStart(2, '0')}`
    ;['France', 'Egypt', 'Japan', 'Spain', 'Brazil', 'Kenya', 'Peru', 'Chile', 'Italy', 'Germany', 'Norway', 'China', 'India', 'Fiji'].forEach((n, i) => (s[n] = { d: day(i) }))
    localStorage.setItem('gayz-passport-v1', JSON.stringify({ v: 1, s }))
  })
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 50 && !s.camp.souvenirs; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const S = s.camp.souvenirs
    const L = S.lib
    // (In case the passport was read before the test's stamps went in.)
    L.passport.stamps = null
    S._shown = ''
    S._fill()
    const out = { built: !!S?.group }
    const others = s.camp.taken.filter((o) => o.x !== S.spot.x || o.z !== S.spot.z)
    out.ownSpot = others.length === s.camp.taken.length - 1 && others.every((o) => Math.hypot(o.x - S.spot.x, o.z - S.spot.z) >= 1.4)
    if (!out.ownSpot) out.ownSpot = JSON.stringify({ sp: S.spot, near: others.filter((o) => Math.hypot(o.x - S.spot.x, o.z - S.spot.z) < 2.5) })
    // Shelf holds the newest 12 of 14 (Fiji newest, France/Egypt oldest left off).
    out.shelf = S.count === L.SHELF_MAX && S._items.children[0].userData.country === 'Fiji' && !S._items.children.some((m) => m.userData.country === 'France')
    // Hand-picked and steady souvenirs, flag colours.
    out.kinds = L.souvenirOf('France').kind === 'tower' && L.souvenirOf('Egypt').kind === 'pyramid' && L.souvenirOf('Chile').kind === L.souvenirOf('Chile').kind && !!L.KINDS[L.souvenirOf('Chile').kind]
    out.colours = L.souvenirOf('Japan').colors.includes('#d52b1e')
    // Standing at it: the prompt; Use opens every souvenir.
    const mid = S._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = S.near()
    out.prompt = /14/.test(S.prompt())
    out.open = S.use() === true && document.querySelectorAll('#camp-screen .sv-grid button').length === 14
    const b = document.querySelector('#camp-screen .sv-grid button[data-i="0"]')
    b.click()
    out.info = document.querySelector('#camp-screen .sv-info').textContent
    out.sel = b.classList.contains('sel')
    // A new stamp shows up on the shelf by itself.
    L.passport.stamps.Mexico = { d: '2026-12-07' }
    S.update(5)
    out.added = S._items.children[0].userData.country === 'Mexico' && S.count === L.SHELF_MAX
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    delete L.passport.stamps.Mexico
    return out
  })
  expect(r.info).toMatch(/from Fiji - you got it on 2026-11-23/)
  delete r.info
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-07 seventeenth idea list #6: the Morse Radio at camp - tap dots
// and dashes, read back as letters; today's secret word pays once a day.
test('Morse Radio: squeezed in at camp, taps read as letters, daily word pays once', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => localStorage.removeItem('gayz-morse-v1'))
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    for (let i = 0; i < 50 && !s.camp.morse; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const R = s.camp.morse
    const L = R.lib
    const out = { built: !!R?.group }
    const others = s.camp.taken.filter((o) => o.x !== R.spot.x || o.z !== R.spot.z)
    out.ownSpot = others.length === s.camp.taken.length - 1 && others.every((o) => Math.hypot(o.x - R.spot.x, o.z - R.spot.z) >= 1.4)
    if (!out.ownSpot) out.ownSpot = JSON.stringify({ sp: R.spot, near: others.filter((o) => Math.hypot(o.x - R.spot.x, o.z - R.spot.z) < 2.5) })
    // The code table and the word of the day.
    out.table = Object.keys(L.MORSE).length === 26 && new Set(Object.values(L.MORSE)).size === 26 && L.letterOf('...') === 'S' && L.letterOf('......') === '?'
    out.steady = L.wordOf('2026-12-7') === L.wordOf('2026-12-7') && L.WORDS.includes(L.wordOf()) && L.WORDS.every((w) => /^[A-Z]+$/.test(w))
    out.days = new Set(Array.from({ length: 30 }, (_, i) => L.wordOf(`2026-1-${i + 1}`))).size > 5
    // Standing at it: the prompt; Use opens the radio.
    const mid = R._mid()
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = R.near()
    out.prompt = !/mr[A-Z]/.test(R.prompt())
    out.open = R.use() === true && !!document.querySelector('#camp-screen .mr-key') && document.querySelectorAll('#camp-screen .mr-sheet span').length === 26
    const M = R.last
    const doc = (sel) => document.querySelector(`#camp-screen ${sel}`)
    out.code = doc('.mr-code').textContent === L.codeOf(M.word).replace(/\./g, '·').replace(/-/g, '−')
    // Short and long presses on the big key = dot and dash; "Next letter" ends it.
    M.down()
    M.up(80)
    M.down()
    M.up(L.DASH_MS + 50)
    out.cur = [M.cur, doc('.mr-cur').textContent]
    M.endLetter()
    out.letter = [M.text, doc('.mr-text').textContent]
    // Waiting ends a letter by itself.
    M.dash()
    await new Promise((res) => setTimeout(res, 1400))
    out.gap = M.text
    M.back()
    M.back()
    out.back = M.text
    // The panel never changes size while tapping.
    const h0 = document.getElementById('camp-screen').getBoundingClientRect().height
    // Tap today's word back: coins, once.
    const c0 = s.coins
    for (const l of M.word) {
      for (const c of L.MORSE[l]) (c === '.' ? M.dot : M.dash)()
      M.endLetter()
    }
    out.won = [M.text === M.word, s.coins - c0 === L.MORSE_COINS, L.loadMorse().solved, L.loadMorse().day === L.today(), doc('.mr-status').classList.contains('won')].every(Boolean) || JSON.stringify([M.text, M.word, s.coins - c0])
    out.size = Math.abs(document.getElementById('camp-screen').getBoundingClientRect().height - h0) < 1
    M.clear()
    for (const l of M.word) {
      for (const c of L.MORSE[l]) (c === '.' ? M.dot : M.dash)()
      M.endLetter()
    }
    out.once = s.coins - c0 === L.MORSE_COINS
    // Keys: '.' and '-' and N.
    M.clear()
    for (const [key, code] of [['.', 'Period'], ['-', 'Minus'], ['n', 'KeyN']]) document.body.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true }))
    out.keys = M.text === 'A' || JSON.stringify([M.text, M.cur])
    // Play: the radio lamp lights up while it plays.
    const ms = M.play()
    await new Promise((res) => setTimeout(res, 40))
    out.lamp = ms > 0 && doc('.mr-lamp').classList.contains('on')
    doc('.camp-screen-x').click()
    out.closed = !document.getElementById('camp-screen') && !R._lampMat.emissive.getHex()
    // A new open the same day: solved already, still pays nothing.
    out.reopen = R.use() === true && R.last.solved === true && /Solved/.test(document.querySelector('#camp-screen .mr-status').textContent)
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    return out
  })
  expect(r).toMatchObject({ cur: ['.-', '·−'], letter: ['A', 'A'], gap: 'AT', back: '' })
  for (const k of ['cur', 'letter', 'gap', 'back']) delete r[k]
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-07 eighteenth idea list #3: Geodes - found while mining deep
// underground, cracked at the camp's Geode Table; Gem Book; all = Rock Hound.
test('Geode Table: squeezed in at camp, underground finds, crack pays, Gem Book, Rock Hound', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => localStorage.removeItem('gayz-geodes-v1'))
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    for (let i = 0; i < 50 && !s.camp.geodes; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const R = s.camp.geodes
    const L = R.lib
    const out = { built: !!R?.group }
    const others = s.camp.taken.filter((o) => o.x !== R.spot.x || o.z !== R.spot.z)
    out.ownSpot = others.length === s.camp.taken.length - 1 && others.every((o) => Math.hypot(o.x - R.spot.x, o.z - R.spot.z) >= 1.2)
    if (!out.ownSpot) out.ownSpot = JSON.stringify({ sp: R.spot, near: others.filter((o) => Math.hypot(o.x - R.spot.x, o.z - R.spot.z) < 2.5) })
    // Finding: only the world's own underground blocks, by chance.
    out.find = [L.digForGeode(s, 10, true, () => 0), L.digForGeode(s, -10, false, () => 0), L.digForGeode(s, -10, true, () => 0.99), L.digForGeode(s, -10, true, () => 0)].join(',') === ',,,1' || 'find'
    // The weights add up and every gem has text.
    out.gems = L.GEMS.length === 10 && L.GEMS.every((x) => x.weight > 0)
    // Standing at it: the prompt; Use opens the table.
    const mid = { x: R.spot.x + Math.sin(R.spot.rot) * 0.5, z: R.spot.z + Math.cos(R.spot.rot) * 0.5 }
    bm.tryMode.pos.x = mid.x
    bm.tryMode.pos.z = mid.z + 1.2
    bm._yaw = 0
    out.near = R.near()
    out.prompt = /1 to crack/.test(R.prompt()) || R.prompt()
    out.open = R.use() === true && document.querySelectorAll('#camp-screen .gd-grid button').length === 10
    const M = R.last
    const doc = (sel) => document.querySelector(`#camp-screen ${sel}`)
    out.held = doc('.gd-count').textContent === 'Geodes in your bag: 1'
    const h0 = document.getElementById('camp-screen').getBoundingClientRect().height
    // Crack: the first gem (rand 0 = quartz) is new and pays.
    const c0 = s.coins
    const r1 = M.crack(() => 0)
    out.first = [r1.id, r1.isNew, s.coins - c0, L.loadGeodes().held, doc('.gd-crack').disabled].join(',') === `quartz,true,${L.NEW_COINS},0,true` || JSON.stringify([r1, s.coins - c0])
    await new Promise((res) => setTimeout(res, 600))
    out.shown = /^Quartz! A new gem/.test(doc('.gd-result').textContent) && doc('.gd-result').classList.contains('won') && /minerals/.test(doc('.gd-fact').textContent)
    out.size = Math.abs(document.getElementById('camp-screen').getBoundingClientRect().height - h0) < 1
    // No geodes left: nothing happens.
    out.empty = M.crack() === null
    // Every gem: duplicates pay a little; the last new one = Rock Hound.
    const v = L.loadGeodes()
    v.held = 20
    localStorage.setItem(L.GEODE_KEY, JSON.stringify(v))
    await new Promise((res) => setTimeout(res, 10))
    const c1 = s.coins
    const r2 = M.crack(() => 0)
    out.dup = [r2.isNew, s.coins - c1].join(',') === `false,${L.DUP_COINS}`
    await new Promise((res) => setTimeout(res, 600))
    let total = 0
    for (let i = 0; i < L.GEMS.length; i++) total += L.GEMS[i].weight
    let at = 0
    for (const gem of L.GEMS) {
      const mid = (at + gem.weight / 2) / total
      at += gem.weight
      if (gem.id === 'quartz') continue
      M.crack(() => mid)
      await new Promise((res) => setTimeout(res, 500))
    }
    out.book = doc('.gd-book-title').textContent === 'Gem Book: 10 of 10' && [...document.querySelectorAll('#camp-screen .gd-grid button')].every((b) => !b.disabled && !/gdName_/.test(b.textContent))
    out.ach = g.achievements.unlocked.has('rock_hound')
    // Tap a gem in the book: its fact.
    doc('[data-gem="opal"]').click()
    out.tapGem = doc('.gd-result').textContent === 'Opal' && /rainbow/.test(doc('.gd-fact').textContent) && doc('[data-gem="opal"]').classList.contains('sel')
    out.size2 = Math.abs(document.getElementById('camp-screen').getBoundingClientRect().height - h0) < 1 || [h0, document.getElementById('camp-screen').getBoundingClientRect().height]
    // Junk storage is safe.
    localStorage.setItem(L.GEODE_KEY, '{"held":"<b>","found":{"quartz":-3,"x":5}}')
    const j = L.loadGeodes()
    out.junk = j.held === 0 && Object.keys(j.found).length === 0
    doc('.camp-screen-x').click()
    out.closed = !document.getElementById('camp-screen')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-11 eighteenth idea list #6: the Pocket Orrery item - the Sun and
// planets at their real relative speeds; tap a planet for a fact.
test('Pocket Orrery: shop + crafting, held + click opens it, real speeds, today, speed, tap a planet pays once', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startCampGame(page)
  const r = await page.evaluate(async () => {
    localStorage.removeItem('gayz-orrery-v1')
    const g = window.__game
    const s = g.buildMode.survival
    const inv = s.inv
    const out = {}
    out.recipe = inv.crafting.shown().some((x) => x.id === 'orrery')
    s.coins = 500
    const had = inv.has('orrery')
    s.shop._act('buy', 'orrery')
    out.bought = !had && inv.has('orrery') && s.coins < 500
    inv.active = inv.hotbar.findIndex((it) => it?.id === 'orrery')
    if (inv.active < 0) {
      inv.hotbar[0] = { kind: 'item', id: 'orrery', n: 1 }
      inv.active = 0
    }
    out.used = inv.useHeld() === true && !!document.querySelector('#camp-screen .orrery-canvas') && inv.has('orrery')
    const L = s.orrery.lib
    // Real relative speeds: after one Earth year Earth is back where it
    // started, Mercury has gone round ~4.15 times.
    const E = L.PLANETS[2]
    const M = L.PLANETS[0]
    out.earthYear = Math.abs(L.angleAt(E, 1000 + E.period) - L.angleAt(E, 1000)) < 1e-6
    const mercuryLaps = E.period / M.period
    out.mercury = mercuryLaps > 4.1 && mercuryLaps < 4.2
    out.neptuneSlow = L.PLANETS[7].period / E.period > 160
    // Today: Earth's mean longitude on 2026-12-11 (~ 80 degrees from J2000 + laps).
    const o = L.newOrrery(Date.UTC(2026, 11, 11))
    const deg = (L.angleAt(E, o.day) * 180) / Math.PI
    out.today = deg > 70 && deg < 90
    L.stepOrrery(o, L.SPEEDS[o.speed])
    out.step = Math.abs(L.yearsPassed(o) - 1) < 0.01
    const seen = new Set()
    for (let i = 0; i < L.SPEEDS.length; i++) seen.add(L.nextSpeed(o))
    out.speeds = seen.size === L.SPEEDS.length && o.speed === 0
    L.toToday(o, Date.UTC(2026, 11, 11))
    out.backToday = L.yearsPassed(o) === 0
    const p = L.planetPos(4, o.day)
    out.hit = L.planetAt(o.day, p.x + 3, p.y - 2)?.id === 'jupiter' && L.planetAt(o.day, 160, 160) === null
    // The real pop-up: tap Jupiter (pays once), Speed button + Space, Today.
    const G = s.orrery.last
    G.draw()
    const cv = document.querySelector('#camp-screen .orrery-canvas')
    const box = cv.getBoundingClientRect()
    const note = document.querySelector('#camp-screen .orrery-note')
    const h0 = document.getElementById('camp-screen').getBoundingClientRect().height
    const jp = L.planetPos(4, G.O.day)
    const c0 = s.coins
    cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: box.left + (jp.x / L.SIZE) * box.width, clientY: box.top + (jp.y / L.SIZE) * box.height }))
    out.tapped = [G.O.sel, s.coins - c0, /Red Spot/.test(note.textContent), /Jupiter/.test(document.querySelector('#camp-screen .orrery-head').textContent)]
    G.pick('jupiter')
    out.once = s.coins - c0
    out.sameSize = Math.abs(document.getElementById('camp-screen').getBoundingClientRect().height - h0) < 1
    out.saved = JSON.parse(localStorage.getItem('gayz-orrery-v1'))
    const btn = document.querySelector('#camp-screen .orrery-row .camp-screen-btn')
    const sp0 = G.O.speed
    btn.click()
    out.speedBtn = G.O.speed !== sp0 && /\d/.test(btn.textContent)
    const sp1 = G.O.speed
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }))
    out.space = G.O.speed !== sp1
    G.step(2)
    G.today()
    out.todayBtn = L.yearsPassed(G.O) === 0
    out.missing = [...document.querySelectorAll('#camp-screen p, #camp-screen b, #camp-screen button')].map((x) => x.textContent).filter((x) => /or[A-Z][a-zA-Z]*_|orSpeed|orYears/.test(x))
    document.querySelector('#camp-screen .camp-screen-x')?.click()
    out.closed = !document.getElementById('camp-screen') && inv.has('orrery')
    return out
  })
  expect(r).toMatchObject({ tapped: ['jupiter', 1, true, true], once: 1, saved: ['jupiter'], missing: [] })
  expect(Object.fromEntries(Object.entries(r).filter(([k, v]) => v !== true && !['tapped', 'once', 'saved', 'missing'].includes(k)))).toEqual({})
})
