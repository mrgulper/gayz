import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

// Couch Co-op (CouchCoop.js, 2026-11-14): Settings' Buddy / Equal starts a game
// split in two; Player 2 joins with a controller, walks, shoots, gets
// knocked down and revived. Game time is stepped by hand (b.update), so
// a slow test machine runs it the same.
test('couch co-op: split screen, Player 2 joins, fights, revives', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    // Started from Settings > General (moved off the homepage 2026-11-19).
    out.noHomeTag = !document.getElementById('home-couch-tag')
    const box = document.getElementById('couch-settings')
    out.settingsBtns = box.style.display !== 'none' && [...box.querySelectorAll('[data-couch]')].every((b) => b.textContent.length > 0)
    // A fake controller (the browser only lists real ones after a press).
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const pad = { index: 0, id: 'test pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true })
    const hold = (i, on) => { buttons[i].pressed = on; buttons[i].value = on ? 1 : 0 }
    // The Settings button's own path (Buddy), without waiting for the real Play loading.
    g._couchNext = 'buddy'
    await g._enterBuildMode({ map: 'map3' })
    const b = g.buildMode
    b.update(0.016)
    b.survival.start({ fromMenu: true })
    const s = b.survival
    if (s._picking) s._pickWeapon('rifle')
    const step = (n = 1, dt = 0.05) => { for (let i = 0; i < n; i++) b.update(dt) }
    step(4)
    const c = s.couch
    out.couch = !!c
    out.noLobby = !s.lobby
    out.split = document.body.classList.contains('couch-split')
    out.waiting = document.getElementById('couch-p2-msg').textContent.length > 0
    // Before Player 2 picks it, the controller doesn't move Player 1.
    out.p1PadFree = !b._padMove
    // Any button joins.
    hold(0, true)
    step(2)
    hold(0, false)
    step(2)
    out.joined = c.joined
    // Player 1's HUD keeps to the left half; Player 2's to the right.
    const inHalf = (id, left) => {
      const el = document.getElementById(id)
      if (!el || getComputedStyle(el).display === 'none') return true
      const r = el.getBoundingClientRect()
      return left ? r.right <= innerWidth / 2 + 1 : r.left >= innerWidth / 2 - 1
    }
    out.leftHud = ['build-hotbar', 'build-try-map', 'build-play-health', 'build-play-ammo', 'build-try-crosshair'].filter((id) => !inHalf(id, true))
    out.rightHud = ['couch-p2-health', 'couch-p2-ammo', 'couch-p2-crosshair'].filter((id) => !inHalf(id, false))
    out.twoTargets = s._targets().filter((t) => !t.remote).length
    // The left stick walks Player 2 (not Player 1).
    const p1Before = { ...s.bodyPos() }
    const p2Before = { x: c.p2.x, z: c.p2.z }
    pad.axes[1] = -1
    step(20)
    pad.axes[1] = 0
    step(10)
    out.p2Walked = Math.hypot(c.p2.x - p2Before.x, c.p2.z - p2Before.z) > 1.5
    out.p1Stayed = Math.hypot(s.bodyPos().x - p1Before.x, s.bodyPos().z - p1Before.z) < 0.5
    // Right trigger fires (a bullet gone), RB switches guns.
    c.p2.nextShotAt = 0
    const mag = c._ammo().mag
    hold(7, true)
    step(1)
    hold(7, false)
    step(1)
    out.fired = c._ammo().mag < mag
    const gun = c._weaponId()
    hold(5, true)
    step(1)
    hold(5, false)
    step(1)
    out.switched = c._weaponId() !== gun
    // A zombie put right under Player 2's crosshair takes the hit.
    c.p2.pitch = 0
    c._placeCamera()
    const zz = s.zombies.find((o) => !o.boss && (o.tall || 1) >= 1)
    if (zz) {
      const cam = c.camera.position.clone().divideScalar(s.B)
      const dir = c.camera.getWorldDirection(c.camera.position.clone())
      const at = cam.addScaledVector(dir, 7)
      zz.x = at.x
      zz.z = at.z
      zz.y = at.y - 1
      const before = zz.health
      c._shoot({ damage: 30 })
      out.hit = !s.zombies.includes(zz) || zz.health < before
    } else out.hit = 'no zombie yet'
    // Knocked down and revived (out of the camp's safety for this).
    const safe = s._campSafe
    s._campSafe = () => false
    try {
      for (const o of s.zombies) { o.x += 300; o.z += 300 }
      c._spawnNearP1()
      c.hurtP2(1000)
      out.p2Down = c.p2.isDown
      out.p2NotChased = !s._targets().some((t) => t.hurt)
      step(70)
      out.p2Revived = !c.p2.isDown && c.p2.health > 0
      s.armor = 0
      s.health = 1
      s._hurtPlayer(50)
      out.p1Down = c.p1Down && !s.dead
      out.p1CantShoot = s.tryFire() === false
      step(70)
      out.p1Revived = !c.p1Down && s.health > 0
      // Both down: game over, back to one screen.
      s.armor = 0
      s.health = 1
      s._hurtPlayer(50)
      c.hurtP2(1000)
      step(2)
      out.over = s.dead
      out.oneScreen = !document.body.classList.contains('couch-split')
    } finally {
      s._campSafe = safe
    }
    s.stop()
    out.cleaned = !document.getElementById('couch-hud') && !s.couch
    Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true })
    return out
  })
  expect(r).toMatchObject({
    noHomeTag: true, settingsBtns: true, couch: true, noLobby: true, split: true, waiting: true, p1PadFree: true,
    joined: true, leftHud: [], rightHud: [], twoTargets: 2, p2Walked: true, p1Stayed: true, fired: true, switched: true,
    p2Down: true, p2NotChased: true, p2Revived: true, p1Down: true, p1CantShoot: true, p1Revived: true,
    over: true, oneScreen: true, cleaned: true,
  })
  expect([true, 'no zombie yet']).toContain(r.hit)
})

// Equal Player 2 (CouchGear.js, Batch 4c-2a): the tag asks Buddy or Equal;
// Player 2 picks a skin on joining, earns their own coins (Player 1's kills
// untouched), and uses their own Shop and Backpack with the controller.
test('couch co-op: equal Player 2 has their own coins, shop and backpack', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    // Settings > General: Buddy and Equal buttons; Equal closes Settings
    // and presses Play for a split-screen game (the real Play load is
    // stopped here - the game below is started by hand).
    const box = document.getElementById('couch-settings')
    const play = document.getElementById('play-btn')
    let played = 0
    const count = (e) => { played++; e.stopImmediatePropagation() }
    play.addEventListener('click', count, true)
    out.pickTexts = [...box.querySelectorAll('[data-couch]')].every((b) => b.textContent.length > 0 && b.title.length > 0)
    document.getElementById('settings-btn').click()
    box.querySelector('[data-couch="equal"]').click()
    out.started = played === 1 && g._couchNext === 'equal'
    out.settingsClosed = !g.settingsOpen
    play.removeEventListener('click', count, true)

    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const pad = { index: 0, id: 'test pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true })
    const hold = (i, on) => { buttons[i].pressed = on; buttons[i].value = on ? 1 : 0 }
    g._couchNext = 'equal'
    await g._enterBuildMode({ map: 'map3' })
    const b = g.buildMode
    b.update(0.016)
    b.survival.start({ fromMenu: true })
    const s = b.survival
    if (s._picking) s._pickWeapon('rifle')
    const step = (n = 1, dt = 0.05) => { for (let i = 0; i < n; i++) b.update(dt) }
    const press = (i) => { hold(i, true); step(1); hold(i, false); step(1) }
    step(4)
    const c = s.couch
    const gear = c.gear
    out.equal = c.equal && !!gear
    press(0)
    out.joined = c.joined
    // Joining: pick a skin (every account owns Gaymi and Alisa).
    const menu = document.getElementById('couch-menu')
    out.skinPick = gear.menu?.screen === 'skin' && menu.style.display !== 'none' && menu.querySelectorAll('.couch-row').length >= 2
    const mr = menu.getBoundingClientRect()
    out.menuInRightHalf = mr.left >= innerWidth / 2 - 1
    press(13)
    press(0)
    out.skinPicked = gear.skinId !== 'default' && !gear.menuOpen
    // A kill by Player 2 pays Player 2, not Player 1.
    const p1Kills = s.kills
    const p1Coins = s.coins
    const p2Coins = gear.coins
    c.p2.pitch = 0
    c._placeCamera()
    const zz = s.zombies.find((o) => !o.boss && (o.tall || 1) >= 1)
    if (zz) {
      const cam = c.camera.position.clone().divideScalar(s.B)
      const dir = c.camera.getWorldDirection(c.camera.position.clone())
      const at = cam.addScaledVector(dir, 7)
      zz.x = at.x
      zz.z = at.z
      zz.y = at.y - 1
      zz.health = 1
      c._shoot({ damage: 50 })
      out.p2Kill = gear.kills === 1 && gear.coins > p2Coins && s.kills === p1Kills && s.coins === p1Coins
    } else out.p2Kill = 'no zombie yet'
    // Back opens the wheel; down + A = the Shop; A buys a Med Kit.
    gear.coins = 1000
    press(8)
    out.wheel = gear.menu?.screen === 'wheel'
    press(13)
    press(0)
    out.shop = gear.menu?.screen === 'shop' && gear.menu.tab === 'items'
    press(0)
    out.bought = gear.hot.some((x) => x?.id === 'medkit' && x.n === 1) && gear.coins < 1000
    // RB twice (past Traps): Upgrades tab; A buys Damage.
    press(5)
    press(5)
    press(0)
    out.upgraded = gear.upgrades.damage === 1
    // The stick doesn't walk Player 2 while their menu is open.
    const p2At = { x: c.p2.x, z: c.p2.z }
    pad.axes[1] = -1
    step(10)
    pad.axes[1] = 0
    out.stoodStill = Math.hypot(c.p2.x - p2At.x, c.p2.z - p2At.z) < 0.2
    // B back to the wheel, A on Backpack, down to the Med Kit, A uses it.
    press(1)
    out.backToWheel = gear.menu?.screen === 'wheel'
    press(12)
    press(0)
    out.pack = gear.menu?.screen === 'pack'
    for (let i = 0; i < c.weapons.length; i++) press(13)
    c.p2.health = 30
    press(0)
    out.healed = c.p2.health === 80 && !gear.hot.some((x) => x?.id === 'medkit')
    press(1)
    press(1)
    out.closed = !gear.menuOpen && menu.style.display === 'none'
    out.coinsShown = document.getElementById('couch-p2-coins').textContent.length > 0
    // Game over: the results say what Player 2 did (not saved).
    const safe = s._campSafe
    s._campSafe = () => false
    try {
      s.armor = 0
      s.health = 1
      s._hurtPlayer(50)
      c.hurtP2(1000)
      step(2)
      const line = document.getElementById('build-play-over-p2')
      out.results = s.dead && !line.hidden && line.textContent.length > 0
    } finally {
      s._campSafe = safe
    }
    // Play Again keeps Equal, the controller and the skin.
    const skin = gear.skinId
    document.getElementById('build-play-again-btn').click()
    if (s._picking) s._pickWeapon('rifle')
    step(4)
    out.againEqual = !!s.couch?.gear && s.couch.joined && s.couch.gear.skinId === skin && !s.couch.gear.menuOpen
    s.stop()
    Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true })
    return out
  })
  expect(r).toMatchObject({
    pickTexts: true, started: true, settingsClosed: true,
    equal: true, joined: true, skinPick: true, menuInRightHalf: true, skinPicked: true,
    wheel: true, shop: true, bought: true, upgraded: true, stoodStill: true, backToWheel: true,
    pack: true, healed: true, closed: true, coinsShown: true, results: true, againEqual: true,
  })
  expect([true, 'no zombie yet']).toContain(r.p2Kill)
})

// Equal Player 2 builds, digs, drives and picks things up (CouchHands.js,
// Batch 4c-2b) with a normal controller player's buttons.
test('couch co-op: equal Player 2 builds, digs, drives and picks up drops', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const pad = { index: 0, id: 'test pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true })
    const hold = (i, on) => { buttons[i].pressed = on; buttons[i].value = on ? 1 : 0 }
    g._couchNext = 'equal'
    await g._enterBuildMode({ map: 'map3' })
    const b = g.buildMode
    b.update(0.016)
    b.survival.start({ fromMenu: true })
    const s = b.survival
    if (s._picking) s._pickWeapon('rifle')
    const step = (n = 1, dt = 0.05) => { for (let i = 0; i < n; i++) b.update(dt) }
    const press = (i) => { hold(i, true); step(1); hold(i, false); step(1) }
    step(4)
    const c = s.couch
    const gear = c.gear
    const hands = c.hands
    press(0)
    if (gear.menuOpen) press(1)
    out.ready = c.joined && !!hands && !gear.menuOpen
    // The hotbar: 10 slots on Player 2's half, the gun in slot 1, nothing
    // on top of the health bar or the ammo.
    const bar = document.getElementById('couch-p2-hotbar')
    out.slots = bar.querySelectorAll('.couch-hot-slot').length
    out.gunFirst = gear.hot[0]?.kind === 'gun' && gear.holdingGun()
    const box = (id) => document.getElementById(id).getBoundingClientRect()
    const hit = (a, z) => a.width && z.width && a.left < z.right && z.left < a.right && a.top < z.bottom && z.top < a.bottom
    out.barInRightHalf = box('couch-p2-hotbar').left >= innerWidth / 2 - 1
    out.noOverlap = !hit(box('couch-p2-hotbar'), box('couch-p2-ammo')) && !hit(box('couch-p2-hotbar'), box('couch-p2-health')) && !hit(box('couch-p2-ammo'), box('couch-p2-health'))
    // D-pad right opens the Shop; RB to Traps; A buys a pack of spikes.
    gear.coins = 1000
    press(15)
    out.shop = gear.menu?.screen === 'shop'
    press(5)
    out.trapsTab = gear.menu?.tab === 'traps'
    press(0)
    const spikes = gear.hot.findIndex((x) => x?.kind === 'block' && x.id === 'spikeblock')
    out.bought = spikes > 0 && gear.hot[spikes].n === 4 && gear.coins < 1000
    press(1)
    press(1)
    // RB holds the spikes: no gun in hand, the HUD names them.
    while (gear.active !== spikes) press(5)
    out.holdingBlock = gear.held()?.id === 'spikeblock' && !c.body?.gun && document.getElementById('couch-p2-weapon').textContent.length > 0
    // RT puts one down where Player 2 aims (a few looks down until one fits).
    const placedBefore = s._placed.size
    let placed = null
    for (const pitch of [-0.35, -0.3, -0.4, -0.25, -0.45, -0.5, -0.2]) {
      c.p2.pitch = pitch
      c._placeCamera()
      const aim = hands._aim()
      press(7)
      if (s._placed.size > placedBefore) {
        placed = aim?.placeAt
        break
      }
    }
    out.placed = !!placed && gear.hot[spikes].n === 3 && b.getBlockAt(...placed) === 'spikeblock'
    // A dirt block put down the same way (traps can't be broken, by
    // anyone), then LB back to the gun and holding RT on it breaks it.
    gear.add({ kind: 'block', id: 'dirt', n: 1 })
    gear.select(gear.hot.findIndex((x) => x?.id === 'dirt'))
    placed = null
    const before2 = s._placed.size
    for (const pitch of [-0.35, -0.3, -0.4, -0.25, -0.45, -0.5, -0.2, -0.15]) {
      c.p2.pitch = pitch
      c._placeCamera()
      const aim = hands._aim()
      press(7)
      if (s._placed.size > before2) {
        placed = aim?.placeAt
        break
      }
    }
    while (gear.active !== 0) press(4)
    if (placed) {
      c.p2.ammo = {}
      let progress = 0
      hold(7, true)
      for (let i = 0; i < 400 && b.getBlockAt(...placed); i++) {
        step(1)
        progress = Math.max(progress, hands.digProgress())
      }
      hold(7, false)
      step(1)
      out.dug = !b.getBlockAt(...placed) && progress > 0
    } else out.dug = 'not placed'
    // A drop at Player 2's feet flies to them, not Player 1.
    const p1Dirt = () => [...s.inv.hotbar, ...s.inv.grid].filter((x) => x?.id === 'dirt').reduce((n, x) => n + x.n, 0)
    const p2Dirt = () => [...gear.hot, ...gear.bag].filter((x) => x?.id === 'dirt').reduce((n, x) => n + x.n, 0)
    const p1Had = p1Dirt()
    const p2Had = p2Dirt()
    s._drops.spawn('dirt', Math.floor(c.p2.x), Math.floor(c.p2.y), Math.floor(c.p2.z))
    step(40)
    out.pickedUp = p2Dirt() === p2Had + 1 && p1Dirt() === p1Had
    // D-pad down throws the held block (not Player 1's: no Lost & Found).
    gear.select(spikes)
    const n = gear.hot[spikes]?.n || 0
    const drops = s._drops.list.length
    press(13)
    out.dropped = (gear.hot[spikes]?.n || 0) === n - 1 && s._drops.list.length === drops + 1 && s._drops.list.at(-1).mine === false
    // The go-kart: Y next to it gets in; the stick drives; Player 1 can't
    // take it; Y gets out beside it.
    gear.select(0)
    s.kart.park(s.bodyPos())
    c.p2.x = s.kart.x + 1.2
    c.p2.z = s.kart.z
    c.p2.y = s.kart.y
    press(3)
    out.inKart = hands.ride?.kind === 'kart' && s.kart.p2 === true
    out.p1CantTake = s.kart.use() === false && !s.kart.driving
    // The world is random, so a tree or a hill could stand right in front
    // of the kart (it failed on CI that way): point it the way with the
    // longest open run.
    const K = s.kart
    let open = -1
    let way = K.heading
    for (let i = 0; i < 24; i++) {
      const h = (i / 24) * Math.PI * 2
      let d = 0
      while (d < 5) {
        const nx = K.x + Math.sin(h) * (d + 0.5)
        const nz = K.z + Math.cos(h) * (d + 0.5)
        const gr = K._groundAt(nx, K.y + 1.1, nz)
        if (gr > K.y + 1.05 || K._blocked(nx, Math.max(gr, K.y), nz)) break
        d += 0.5
      }
      if (d > open) {
        open = d
        way = h
      }
    }
    K.heading = way
    const k0 = { x: s.kart.x, z: s.kart.z }
    pad.axes[1] = -1
    step(30)
    pad.axes[1] = 0
    step(5)
    out.drove = Math.hypot(s.kart.x - k0.x, s.kart.z - k0.z) > 1 && Math.hypot(c.p2.x - s.kart.x, c.p2.z - s.kart.z) < 0.01
    press(3)
    out.outOfKart = !hands.ride && !s.kart.p2
    // A helicopter Player 1 put down: Player 2 gets in with Y (if there was
    // room for one here).
    if (s.vehicles.place('heli')) {
      const v = s.vehicles.list.at(-1)
      c.p2.x = v.x + 1.5
      c.p2.z = v.z
      c.p2.y = v.y
      press(3)
      out.inHeli = hands.ride?.v === v && s.vehicles.p2Riding === v && !s.vehicles.riding
      out.fuelShown = document.getElementById('couch-p2-ride').textContent.length > 0
      hands.leave(true)
      out.outOfHeli = !hands.ride && !s.vehicles.p2Riding
    } else {
      out.inHeli = out.fuelShown = out.outOfHeli = 'no room'
    }
    s.stop()
    out.cleaned = !s.kart?.p2 && !document.getElementById('couch-hud')
    Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true })
    return out
  })
  expect(r).toMatchObject({
    ready: true, slots: 10, gunFirst: true, barInRightHalf: true, noOverlap: true, shop: true, trapsTab: true, bought: true,
    holdingBlock: true, placed: true, dug: true, pickedUp: true, dropped: true,
    inKart: true, p1CantTake: true, drove: true, outOfKart: true, cleaned: true,
  })
  for (const k of ['inHeli', 'fuelShown', 'outOfHeli']) expect([true, 'no room']).toContain(r[k])
})

// Batch 4c-2c: equal Player 2 crafts, opens their own chests, fishes,
// farms and emotes. Aiming at a block is covered above, so here Player 2's
// aim is pointed straight at the block under test (hands._aim).
test('couch co-op: equal Player 2 crafts, opens chests, fishes, farms and emotes', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const pad = { index: 0, id: 'test pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true })
    const hold = (i, on) => { buttons[i].pressed = on; buttons[i].value = on ? 1 : 0 }
    g._couchNext = 'equal'
    await g._enterBuildMode({ map: 'map3' })
    const b = g.buildMode
    b.update(0.016)
    b.survival.start({ fromMenu: true })
    const s = b.survival
    if (s._picking) s._pickWeapon('rifle')
    const step = (n = 1, dt = 0.05) => { for (let i = 0; i < n; i++) b.update(dt) }
    const press = (i) => { hold(i, true); step(1); hold(i, false); step(1) }
    step(4)
    const c = s.couch
    const gear = c.gear
    const hands = c.hands
    press(0)
    if (gear.menuOpen) press(1)
    const count = (list, id) => list.filter((x) => x?.id === id).reduce((n, x) => n + x.n, 0)
    const p2Has = (id) => count([...gear.hot, ...gear.bag], id)
    const p1Has = (id) => count([...s.inv.hotbar, ...s.inv.grid], id)
    const aimAt = (x, y, z) => { hands._aim = () => ({ existingBlock: [x, y, z] }) }
    const msg = () => document.getElementById('couch-p2-msg')?.textContent || ''

    // The menu wheel (Back) now has Crafting and Emotes.
    press(8)
    out.wheel = gear._rows().map((row) => row.name)
    // Crafting: two logs -> planks, from Player 2's own bag.
    gear.add({ kind: 'block', id: 'oaklog', n: 2 })
    press(13)
    press(13)
    press(0)
    out.craftScreen = gear.menu?.screen === 'craft'
    const rows = gear._rows()
    const planks = rows.findIndex((row) => row.name.includes(b.blockName('oakplanks')))
    gear.menu.focus = planks
    const p1Logs = p1Has('oaklog')
    press(0)
    out.crafted = p2Has('oakplanks') === 4 && p2Has('oaklog') === 1 && p1Has('oaklog') === p1Logs
    out.craftShown = !!document.querySelector('#couch-menu .couch-row')
    press(1)
    press(1)

    // Items: a crafted helmet is worn (armour); a Time Pass waits for the machine.
    gear.add({ kind: 'item', id: 'helmet', n: 1 })
    gear.select(gear.hot.findIndex((x) => x?.id === 'helmet'))
    press(7)
    out.helmet = gear.armor === 25 && p2Has('helmet') === 0
    gear.add({ kind: 'item', id: 'timePass', n: 1 })
    gear.select(gear.hot.findIndex((x) => x?.id === 'timePass'))
    press(7)
    out.passHint = p2Has('timePass') === 1 && msg().length > 0 && gear._useDef({ kind: 'item', id: 'zombieGoo' }) === null
    // A crafted helicopter goes down in front of Player 2 (if there's room).
    gear.add({ kind: 'item', id: 'helicopter', n: 1 })
    gear.select(gear.hot.findIndex((x) => x?.id === 'helicopter'))
    const vehicles = s.vehicles.list.length
    press(7)
    out.heli = s.vehicles.list.length === vehicles + 1 ? p2Has('helicopter') === 0 : 'no room'
    // (Taken away again: Y next to a vehicle gets in before it opens a chest.)
    if (s.vehicles.list.length > vehicles) s.vehicles._remove(s.vehicles.list.at(-1))

    // Loot chest: Player 2's own loot, once a wave; Player 1 still gets theirs.
    const cx = Math.floor(c.p2.x) + 2
    const cz = Math.floor(c.p2.z)
    let cy = Math.floor(c.p2.y)
    while (b.getBlockAt(cx, cy, cz) && cy < c.p2.y + 3) cy++
    b.placeBlock(cx, cy, cz, 'lootchest', false)
    aimAt(cx, cy, cz)
    gear.select(0)
    const reserve = c._ammo().reserve
    press(3)
    out.chest = gear.chests === 1 && c._ammo().reserve > reserve && !s._chestsUsed.has(b._key(cx, cy, cz))
    press(3)
    out.chestOnce = gear.chests === 1
    out.p1Chest = s.useChest(cx, cy, cz) && s._chestsUsed.has(b._key(cx, cy, cz))
    out.chestQuest = gear.quests.some((q) => q.stat === 'chests')
    b.removeBlock?.(cx, cy, cz)

    // Farming: a Crop Plot placed in the camp joins Player 1's saved farm;
    // Player 2 plants it, and the harvest goes in Player 2's Backpack.
    const zn = s.camp.zone
    let plot = null
    for (let dx = 2; dx < 12 && !plot; dx++) {
      for (let dz = 2; dz < 12 && !plot; dz++) {
        const x = Math.floor((zn.x0 + zn.x1) / 2) + dx
        const z = Math.floor((zn.z0 + zn.z1) / 2) + dz
        if (!s.camp.inside(x + 0.5, z + 0.5)) continue
        const y = Math.floor(s._groundUnder(x + 0.5, 80, z + 0.5))
        const before = s.farm.plots.length
        if (s.placeBlockAt(x, y, z, 'cropplot') && s.farm.plots.length === before + 1) plot = [x, y, z]
      }
    }
    if (plot) {
      Object.assign(c.p2, { x: plot[0] + 1.5, y: plot[1], z: plot[2] + 0.5 })
      aimAt(...plot)
      press(3)
      const fp = s.farm._plotAt(...plot)
      out.planted = !!fp?.at
      fp.at = Date.now() - 3600 * 1000
      s.farm._sync()
      const p1Veg = p1Has('veggies')
      press(3)
      out.harvested = p2Has('veggies') > 0 && p2Has('plantFiber') > 0 && p1Has('veggies') === p1Veg && fp.at === 0
    } else out.planted = out.harvested = 'no spot'
    delete hands._aim

    // Fishing: the rod from Player 2's Shop, RT casts, RT on the bite reels in.
    gear.coins = 1000
    press(15)
    while (gear.menu.tab !== 'items') press(5)
    gear.menu.focus = gear._rows().findIndex((row) => row.name === gear.label({ kind: 'item', id: 'fishingRod' }))
    press(0)
    out.rodBought = p2Has('fishingRod') === 1
    out.oneRod = gear._rows()[gear.menu.focus].off === true
    press(1)
    press(1)
    // A full hotbar (random chest loot earlier) sends the rod to the
    // Backpack - hold it from there, like a player would.
    const rodHot = gear.hot.findIndex((x) => x?.id === 'fishingRod')
    if (rodHot >= 0) gear.select(rodHot)
    else gear.hold('bag', gear.bag.findIndex((x) => x?.id === 'fishingRod'))
    hands.fishing._waterInView = () => ({ x: c.p2.x + 4, y: c.p2.y, z: c.p2.z, cx: Math.floor(c.p2.x + 4), cz: Math.floor(c.p2.z) })
    press(7)
    out.cast = hands.fishing.out && !s.fishing.out
    for (let i = 0; i < 300 && !(hands.fishing.bob?.bite > 0); i++) step(1)
    out.bite = hands.fishing.bob?.bite > 0 && msg().length > 0
    const aq = JSON.parse(localStorage.getItem('gayz-aquarium') || '{}').fish || 0
    const rand = Math.random
    Math.random = () => 0.1
    try { press(7) } finally { Math.random = rand }
    out.caught = p2Has('fish') === 1 && p1Has('fish') === 0 && !hands.fishing.out
    out.aquarium = (JSON.parse(localStorage.getItem('gayz-aquarium') || '{}').fish || 0) === aq + 1

    // Emotes: D-pad left, A plays one; walking stops it.
    gear.select(0)
    press(14)
    out.emoteList = gear.menu?.screen === 'emote' && gear._rows().length === 14
    press(0)
    // (Player 2's body loads its skin first.)
    for (let i = 0; i < 60 && !c.body; i++) await new Promise((res) => setTimeout(res, 50))
    step(3)
    // The pose eases in over 0.22 real seconds (Emotes.js BLEND_S, it runs on
    // the real clock), so give it that before checking the arm.
    await new Promise((res) => setTimeout(res, 350))
    step(1)
    out.emoting = gear.emote?.id === 'dance' && !gear.menuOpen && Math.abs(c.body.char.limbPivots.armR.rotation.x) > 0.2
    pad.axes[1] = -1
    step(10)
    pad.axes[1] = 0
    step(2)
    out.emoteStopped = !gear.emote

    s.stop()
    out.cleaned = !document.getElementById('couch-hud')
    Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true })
    return out
  })
  expect(r.wheel).toHaveLength(5)
  expect(r).toMatchObject({
    craftScreen: true, crafted: true, craftShown: true, helmet: true, passHint: true,
    chest: true, chestOnce: true, p1Chest: true, chestQuest: true, planted: true, harvested: true,
    rodBought: true, oneRod: true, cast: true, bite: true, caught: true, aquarium: true,
    emoteList: true, emoting: true, emoteStopped: true, cleaned: true,
  })
  expect([true, 'no room']).toContain(r.heli)
})

// Batch 5a (CouchToys.js): equal Player 2's potions, jetpack, wingsuit,
// kite, skateboard, sled, bike and hoverboard - their own, never Player 1's.
test('couch co-op: equal Player 2 drinks potions, flies and rides', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const pad = { index: 0, id: 'test pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true })
    const hold = (i, on) => { buttons[i].pressed = on; buttons[i].value = on ? 1 : 0 }
    g._couchNext = 'equal'
    await g._enterBuildMode({ map: 'map3' })
    const b = g.buildMode
    b.update(0.016)
    b.survival.start({ fromMenu: true })
    const s = b.survival
    if (s._picking) s._pickWeapon('rifle')
    const step = (n = 1, dt = 0.05) => { for (let i = 0; i < n; i++) b.update(dt) }
    const press = (i) => { hold(i, true); step(1); hold(i, false); step(1) }
    step(4)
    const c = s.couch
    const gear = c.gear
    const toys = c.toys
    press(0)
    if (gear.menuOpen) press(1)
    const count = (list, id) => list.filter((x) => x?.id === id).reduce((n, x) => n + x.n, 0)
    const p2Has = (id) => count([...gear.hot, ...gear.bag], id)
    const holdItem = (id) => {
      gear.add({ kind: 'item', id, n: 1 })
      gear.select(gear.hot.findIndex((x) => x?.id === id))
    }
    // Zombies stay away while we look (only the items are tested here).
    for (const z of s.zombies || []) z.hp = 0

    // Potions: Speed is Player 2's own (Player 1 gets no buff).
    holdItem('potionSpeed')
    press(7)
    out.speedOn = toys.speedMult() > 1 && !b.specials._buff('speed') && p2Has('potionSpeed') === 0
    out.potionPill = (document.getElementById('couch-p2-ride')?.textContent || '').length > 0
    // Giant: bigger body and harder hits; Tiny cancels it.
    holdItem('potionGiant')
    press(7)
    step(20)
    out.giant = toys.size > 1.5 && c.group.scale.x > 1.3 && gear.damageMult() > 1 && c._height() > 2.5
    holdItem('potionTiny')
    press(7)
    out.tiny = toys.size < 1 && !toys.buffs.grow
    // Invisible: no longer a zombie target.
    holdItem('potionInvis')
    press(7)
    out.invisible = c.target() === null && toys.invisible
    // They wear off.
    step(Math.ceil(31 / 0.1), 0.1)
    out.wornOff = toys.speedMult() === 1 && toys.size === 1 && !!c.target()

    // Jetpack in the bag: A held in the air flies Player 2 up.
    gear.select(0)
    gear.add({ kind: 'item', id: 'jetpack', n: 1 })
    c.p2.y += 4
    c.p2.vy = 0
    c.p2.onGround = false
    const y0 = c.p2.y
    hold(0, true)
    step(20)
    hold(0, false)
    out.jetpack = c.p2.y > y0 && toys.jet.fuel < 1 && s.jetpack.fuel === 1
    gear.add({ kind: 'item', id: 'jetFuel', n: 1 })
    gear.select(gear.hot.findIndex((x) => x?.id === 'jetFuel'))
    press(7)
    out.refuel = toys.jet.fuel === 1 && p2Has('jetFuel') === 0
    step(30)

    // Kite: held and used with RT; Player 1's stays down.
    holdItem('kite')
    press(7)
    step(2)
    out.kite = toys.kite.up && !s.kite?.up && !!toys.kite.mesh
    gear.select(0)
    step(2)
    out.kiteReeled = !toys.kite.up

    // Skateboard: faster on it, coins for tricks go to Player 2.
    holdItem('skateboard')
    press(7)
    out.skate = toys.skate.on && !s.skate?.on && !!toys.glide(true)?.speed
    const coins = gear.coins
    toys.skate.landed = ['kickflip']
    toys.skate._air = true
    c.p2.onGround = true
    step(1)
    out.trickCoins = gear.coins > coins
    gear.select(0)
    step(2)
    out.skateOff = !toys.skate.on

    // Sled, bike and hoverboard.
    holdItem('sled')
    press(7)
    out.sled = toys.sled.on && !s.sled?.on
    gear.select(0)
    step(2)
    holdItem('bike')
    press(7)
    out.bike = toys.rides.on === 'bike' && !s.rides?.on && c.target()?.quiet === true
    gear.select(0)
    step(2)
    holdItem('hoverboard')
    press(7)
    out.hover = toys.rides.on === 'hover'
    gear.select(0)
    step(2)
    out.ridesOff = !toys.rides.on && !c.target()?.quiet

    // Wingsuit: falling from high up opens it and glides Player 2 forward.
    gear.add({ kind: 'item', id: 'wingsuit', n: 1 })
    c.p2.y += 40
    c.p2.vy = -20
    c.p2.onGround = false
    step(3)
    out.wing = toys.wing.open && !s.wing?.open
    toys.stop()

    // The Backpack: a kite says "hold it", the jetpack "works from the bag".
    const rows = gear._packRows()
    const about = (id) => rows.find((row) => row.name.startsWith(gear.label({ kind: 'item', id })))?.detail || ''
    out.packText = about('kite').length > 0 && about('jetpack').length > 0 && about('kite') !== about('jetpack')

    s.stop()
    out.cleaned = !document.getElementById('couch-hud') && !toys.kite.mesh
    Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true })
    return out
  })
  expect(r).toEqual({
    speedOn: true, potionPill: true, giant: true, tiny: true, invisible: true, wornOff: true,
    jetpack: true, refuel: true, kite: true, kiteReeled: true, skate: true, trickCoins: true, skateOff: true,
    sled: true, bike: true, hover: true, ridesOff: true, wing: true, packText: true, cleaned: true,
  })
})

test('couch co-op: equal Player 2 throws, squirts, tames, digs, dances and hands in the Cure', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const pad = { index: 0, id: 'test pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true })
    const hold = (i, on) => { buttons[i].pressed = on; buttons[i].value = on ? 1 : 0 }
    g._couchNext = 'equal'
    await g._enterBuildMode({ map: 'map3' })
    const b = g.buildMode
    b.update(0.016)
    b.survival.start({ fromMenu: true })
    const s = b.survival
    if (s._picking) s._pickWeapon('rifle')
    const step = (n = 1, dt = 0.05) => { for (let i = 0; i < n; i++) b.update(dt) }
    const press = (i) => { hold(i, true); step(1); hold(i, false); step(1) }
    step(4)
    const c = s.couch
    const gear = c.gear
    const toys = c.toys
    press(0)
    if (gear.menuOpen) press(1)
    const count = (list, id) => list.filter((x) => x?.id === id).reduce((n, x) => n + x.n, 0)
    const p2Has = (id) => count([...gear.hot, ...gear.bag], id)
    const holdItem = (id) => {
      gear.add({ kind: 'item', id, n: 1 })
      gear.select(gear.hot.findIndex((x) => x?.id === id))
    }
    const msg = () => document.getElementById('couch-p2-msg')?.textContent || ''
    const status = () => document.getElementById('couch-p2-ride')?.textContent || ''
    const near = (pos) => Math.hypot(pos.x / s.B - c.p2.x, pos.z / s.B - c.p2.z) < 3
    for (const z of s.zombies || []) z.hp = 0

    // Snowball and Catch Trap: thrown from Player 2, used up; Player 1's own stay idle.
    holdItem('snowball')
    press(7)
    // (It may hit something close straight away, so check it left Player 2's hand.)
    out.snowball = toys.snow._nextAt > 0 && !s.snowballs._nextAt && (!toys.snow.list.length || near(toys.snow.list[0].pos)) && p2Has('snowball') === 0
    holdItem('catchTrap')
    press(7)
    out.trap = toys.catcher.list.length === 1 && near(toys.catcher.list[0].pos) && !s.catcher.list.length && p2Has('catchTrap') === 0
    // Water Gun: Player 2's own tank, shown on their half; never used up.
    holdItem('waterGun')
    press(7)
    step(1)
    // (Standing in water or rain refills it at once, so check it squirted.)
    out.water = toys.water._nextAt > 0 && !s.water._nextAt && p2Has('waterGun') === 1 && !!toys._pills.waterGun && status().length > 0

    // Goo Disguise: zombies leave Player 2 alone until they attack.
    holdItem('gooDisguise')
    press(7)
    out.goo = c.target() === null && !s.disguise?.active && p2Has('gooDisguise') === 0
    c._shoot(c._weapon())
    out.gooBroken = !!c.target() && toys.goo === 0

    // Metal Detector: a spot near Player 2; standing on it digs (Player 2's coins).
    holdItem('metalDetector')
    step(2)
    const spot = toys.detector.spot
    out.detectorPill = !!spot && !!toys._pills.detector
    if (spot) {
      Object.assign(c.p2, { x: spot.x, y: spot.y, z: spot.z, vx: 0, vy: 0, vz: 0 })
      const coins = gear.coins
      gear.select(gear.hot.findIndex((x) => x?.id === 'metalDetector'))
      toys.detector.use()
      out.dug = gear.coins > coins && gear.stats.dug === 1 && !s.stats.dug
    }

    // Treasure Map: marks an X, then dug up there (the map's used up, gems are Player 1's).
    holdItem('treasureMap')
    press(7)
    const x = toys.treasure.spot
    out.treasureX = !!x && p2Has('treasureMap') === 1 && !s.treasure.spot && status().includes('X')
    if (x) {
      Object.assign(c.p2, { x: x.x, y: x.y, z: x.z, vx: 0, vy: 0, vz: 0 })
      const gems = g.gems || 0
      gear.select(gear.hot.findIndex((it) => it?.id === 'treasureMap'))
      press(7)
      out.treasureDug = p2Has('treasureMap') === 0 && gear.stats.treasures === 1 && (g.gems || 0) > gems
    }

    // Brain Snack: the zombie Player 2 looks at becomes Player 1's pet.
    const p = c.p2
    const z = s._extraZombie?.(p.x + 2, p.y, p.z)
    const hadPet = !!s.pet.data
    if (z && !hadPet) {
      const aimed = s.pet._aimed
      s.pet._aimed = () => z
      holdItem('brainSnack')
      press(7)
      s.pet._aimed = aimed
      out.pet = !!s.pet.data && !s.zombies.includes(z) && p2Has('brainSnack') === 0 && msg().length > 0
      s.pet.release()
    } else out.pet = hadPet ? 'had one' : 'no zombie'

    // Bungee: needs a high edge in front; up high it clips on (Player 2's own).
    holdItem('bungeeCord')
    const below = toys.bungee._below
    toys.bungee._below = () => ({ x: p.x, y: p.y - 1, z: p.z - 2, drop: 1 })
    p.onGround = true
    press(7)
    out.bungeeNoEdge = toys.bungee.state === '' && msg().length > 0
    // (A high edge in front, whatever the random world has there.)
    toys.bungee._below = () => ({ x: p.x, y: p.y - 20, z: p.z - 2, drop: 20 })
    p.vy = 0
    p.onGround = true
    hold(7, true)
    step(1)
    hold(7, false)
    out.bungee = toys.bungee.state !== '' && !s.bungee.state
    toys.bungee._below = below
    toys.stop()
    c._spawnNearP1()
    step(2)

    // Boombox: Player 2 dances with the D-pad, arrows on their half, standing still.
    holdItem('boombox')
    press(7)
    out.dance = toys.dance.on && !s.dance.on && !!document.querySelector('#couch-p2 #dance-off.p2')
    const groove = toys.dance.groove
    press(14)
    out.danceDpad = toys.dance.groove !== groove && !gear.menuOpen && toys.speedMult() === 0
    toys.dance.stop(false)
    out.danceOff = !document.querySelector('#dance-off') && toys.speedMult() === 1

    // The Cure: RT says where to take it; Y at Dr. Goo's lab finishes Player 1's story.
    holdItem('theCure')
    press(7)
    out.cureHint = p2Has('theCure') === 1 && msg().length > 0
    const lab = s.camp?.lab
    if (lab) {
      const story = lab.story
      const { near, _finish } = lab
      let finished = -1
      lab.story = { ch: 4, started: true, done: false }
      lab.near = () => true
      lab._finish = (ch) => { finished = ch; return true }
      press(3)
      out.cure = finished === 4 && p2Has('theCure') === 0
      Object.assign(lab, { story, near, _finish })
    } else out.cure = 'no lab'

    // Winter: snowballs for Player 2 on a new wave too.
    const allYear = g.settings.snowballsAllYear
    g.settings.snowballsAllYear = true
    toys._seasonWave = 0
    const snow = p2Has('snowball')
    toys.onWave(1)
    out.winter = p2Has('snowball') > snow
    g.settings.snowballsAllYear = allYear

    s.stop()
    out.cleaned = !document.getElementById('couch-hud') && !toys.snow.list.length && !toys.catcher.list.length
    Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true })
    return out
  })
  expect(r).toEqual({
    snowball: true, trap: true, water: true, goo: true, gooBroken: true, detectorPill: true, dug: true,
    treasureX: true, treasureDug: true, pet: true, bungeeNoEdge: true, bungee: true,
    dance: true, danceDpad: true, danceOff: true, cureHint: true, cure: true, winter: true, cleaned: true,
  })
})

// Batch 5c (2026-11-14): the equal Player 2 flies the Rocket and uses the
// Time Machine. Only whoever climbs in goes; waves are shared out while
// you're apart; two eras can be open at once.
test('couch co-op: equal Player 2 flies to the Moon and travels in time', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const pad = { index: 0, id: 'test pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true })
    const hold = (i, on) => { buttons[i].pressed = on; buttons[i].value = on ? 1 : 0 }
    g._couchNext = 'equal'
    await g._enterBuildMode({ map: 'map3' })
    const b = g.buildMode
    b.update(0.016)
    b.survival.start({ fromMenu: true })
    const s = b.survival
    if (s._picking) s._pickWeapon('rifle')
    const step = (n = 1, dt = 0.05) => { for (let i = 0; i < n; i++) b.update(dt) }
    const press = (i) => { hold(i, true); step(1); hold(i, false); step(1) }
    step(4)
    const c = s.couch
    const gear = c.gear
    const tm = b.tryMode
    press(0)
    if (gear.menuOpen) press(1)
    // Nobody gets knocked down during the long flights.
    s._hurtPlayer = () => {}
    c.hurtP2 = () => {}
    const p2Has = (id) => [...gear.hot, ...gear.bag].filter((x) => x?.id === id).reduce((n, x) => n + x.n, 0)
    const holdItem = (id) => {
      gear.add({ kind: 'item', id, n: 1 })
      gear.select(gear.hot.findIndex((x) => x?.id === id))
    }
    const p1 = () => ({ x: tm.pos.x, y: tm.pos.y, z: tm.pos.z })
    // Player 2 on open ground a little way from Player 1, facing away.
    const standP2 = (dx) => {
      const x = tm.pos.x + dx
      const z = tm.pos.z
      Object.assign(c.p2, { x, y: s._groundUnder(x, tm.pos.y + 6, z), z, vx: 0, vy: 0, vz: 0, yaw: Math.PI / 2 })
    }
    const fly = () => { for (let i = 0; i < 400 && s.moon.trip; i++) step(1) }

    // The Rocket: Player 2 stands it up and flies alone; Player 1 stays home.
    standP2(-6)
    holdItem('rocket')
    press(7)
    const rk = s.moon.rocket
    out.rocketPlaced = !!rk && p2Has('rocket') === 0
    if (!rk) return { ...out, why: document.getElementById('couch-p2-msg')?.textContent }
    Object.assign(c.p2, { x: rk.x + 1, y: rk.y, z: rk.z })
    const home1 = p1()
    press(3)
    out.p2Launch = !!s.moon.trip && s.moon.riding('p2') && !s.moon.riding('p1') && s.moon.trip.t < -5
    fly()
    out.p2OnMoon = s.moon.onAt(c.p2) && !s.moon.on && Math.hypot(tm.pos.x - home1.x, tm.pos.z - home1.z) < 2 && !c.p2.lockedTo
    out.gravity = s.moon.gravityAt(c.p2) === 0.3 && tm.gravityMult === 1
    step(5)
    out.noLeash = s.moon.onAt(c.p2)
    s.moon.viewSky('p2', c.camera)
    const skyP2 = s.moon._sky.visible
    s.moon.viewSky('p1', b.camera)
    out.skyHalves = skyP2 && !s.moon._sky.visible
    // The wave is shared between the Moon and home.
    const places = new Set()
    for (let i = 0; i < 60; i++) for (const [, y] of s._spawnSpots().slice(0, 1)) places.add(y > 250 ? 'moon' : 'home')
    out.splitWaves = places.has('moon') && places.has('home')
    // Home again on the Moon's rocket.
    const hm = s.moon.home
    Object.assign(c.p2, { x: hm.x + 1, y: hm.y, z: hm.z })
    press(3)
    fly()
    out.p2Home = s._placeOf(c.p2) === 'home' && Math.abs(c.p2.y - rk.y) < 4

    // Both go: Player 2 starts it, Player 1 climbs in during the countdown.
    Object.assign(c.p2, { x: rk.x + 1, y: rk.y, z: rk.z })
    press(3)
    tm.pos.set(rk.x - 1, rk.y, rk.z)
    out.p1ClimbsIn = s.moon.use() && s.moon.riding('p1') && s.moon.riding('p2')
    fly()
    out.bothOnMoon = s.moon.on && s.moon.onAt(c.p2) && tm.gravityMult === 0.3
    Object.assign(c.p2, { x: hm.x + 1, y: hm.y, z: hm.z })
    press(3)
    tm.pos.set(hm.x - 1, hm.y, hm.z)
    s.moon.use()
    fly()
    out.bothHome = !s.moon.on && s._placeOf(c.p2) === 'home'

    // The Time Machine: Player 2 stands it up and picks an era on their half.
    const T = s.time
    holdItem('timeMachine')
    for (const dx of [6, -6, 10, -10, 14, -14, 3]) {
      standP2(dx)
      press(7)
      if (T.machine) break
      c.p2.yaw = -Math.PI / 2
      press(7)
      if (T.machine) break
    }
    out.machinePlaced = !!T.machine && p2Has('timeMachine') === 0
    if (!T.machine) return { ...out, why: document.getElementById('couch-p2-msg')?.textContent }
    Object.assign(c.p2, { x: T.machine.x + 1, y: T.machine.y, z: T.machine.z })
    press(3)
    out.p2Picker = gear.menu?.screen === 'time' && gear._rows().length === 6
    press(13)
    press(0)
    out.needsPass = !T.where.p2 && gear.menuOpen
    gear.add({ kind: 'item', id: 'timePass', n: 1 })
    press(0)
    out.p2Era = T.where.p2 === 'dino' && !T.away && Math.abs(c.p2.y - 421) < 1 && p2Has('timePass') === 0 && !gear.menuOpen
    // Player 1 off to another era at the same time.
    s.inv.add({ kind: 'item', id: 'timePass', n: 1 })
    out.p1Era = T.go('west') === true && T.era === 'west' && T.trips.size === 2 && T.cx !== c.p2.x
    T.viewSky('p2', c.camera)
    out.eraSkies = T.trips.get('dino').sky.visible && !T.trips.get('west').sky.visible
    out.eraPlaces = s._placeOf(p1()) === 'era:west' && s._placeOf(c.p2) === 'era:dino'
    // Player 2 heads home early: their era goes, Player 1's stays.
    const coins = gear.coins
    const dc = { x: 2000.5, z: 2000.5 } // Dino Past's middle (eraCenter)
    Object.assign(c.p2, { x: dc.x + 1, y: 421, z: dc.z })
    press(3)
    out.p2EraHome = !T.where.p2 && T.trips.size === 1 && T.away && gear.coins === coins + 60 && s._placeOf(c.p2) === 'home'
    T.trips.get('west').left = 0.01
    T.update(0.05)
    out.p1EraHome = !T.away && T.trips.size === 0

    s.stop()
    out.cleaned = !s.moon.trip && T.trips.size === 0 && !c.p2.lockedTo
    localStorage.removeItem('gayz-time-eras')
    Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true })
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// No controller: Player 2 plays on the arrows and number pad (CouchKeys.js,
// 2026-11-15) and Player 1's arrow-key walking stops.
test('couch co-op: keyboard Player 2 joins, walks, turns, picks slots and shoots', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true })
    const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }))
    g._couchNext = 'equal'
    await g._enterBuildMode({ map: 'map3' })
    const b = g.buildMode
    b.update(0.016)
    b.survival.start({ fromMenu: true })
    const s = b.survival
    if (s._picking) s._pickWeapon('rifle')
    const step = (n = 1, dt = 0.05) => { for (let i = 0; i < n; i++) b.update(dt) }
    const tap = (code) => { key(code, true); step(1); key(code, false); step(1) }
    step(4)
    const c = s.couch
    const gear = c.gear
    out.hint = /number pad/.test(document.getElementById('couch-p2-msg').textContent)
    // An arrow before joining is still Player 1's; a number pad key joins.
    tap('ArrowUp')
    out.notYet = !c.joined
    tap('Numpad5')
    out.joined = c.joined && c.padIndex === -2
    // Equal: pick a skin with the keyboard (arrows + Num Enter).
    out.skinMenu = gear.menu?.screen === 'skin' && /Num/.test(document.querySelector('#couch-menu .couch-menu-hint')?.textContent || '')
    // (The first skin is the one worn now: down one, then pick.)
    tap('ArrowDown')
    tap('NumpadEnter')
    out.menuClosed = !gear.menuOpen
    // Up arrow walks Player 2, not Player 1.
    const p1 = { ...s.bodyPos() }
    const p2 = { x: c.p2.x, z: c.p2.z }
    key('ArrowUp', true)
    step(20)
    key('ArrowUp', false)
    step(2)
    out.p2Walked = Math.hypot(c.p2.x - p2.x, c.p2.z - p2.z) > 1
    out.p1Stayed = Math.hypot(s.bodyPos().x - p1.x, s.bodyPos().z - p1.z) < 0.3
    // Right arrow turns.
    const yaw = c.p2.yaw
    key('ArrowRight', true)
    step(10)
    key('ArrowRight', false)
    out.turned = c.p2.yaw < yaw - 0.3
    // Number pad 3 picks hotbar slot 3, then 1 goes back to the gun.
    tap('Numpad3')
    out.slot3 = gear.active === 2
    tap('Numpad1')
    out.slot1 = gear.active === 0 && gear.holdingGun()
    // Number pad 0 shoots.
    const a = c._ammo()
    const mag = a.mag
    c.p2.nextShotAt = 0
    tap('Numpad0')
    out.shot = !Number.isFinite(mag) || c._ammo().mag < mag
    // Number pad * opens Player 2's menu; / closes it.
    tap('NumpadMultiply')
    out.menuOpens = gear.menuOpen
    tap('NumpadDivide')
    if (gear.menuOpen) tap('NumpadDivide')
    out.menuCloses = !gear.menuOpen
    // Play Again keeps the keyboard Player 2.
    const safe = s._campSafe
    s._campSafe = () => false
    try {
      s.armor = 0
      s.health = 1
      s._hurtPlayer(50)
      c.hurtP2(1000)
      step(2)
    } finally {
      s._campSafe = safe
    }
    document.getElementById('build-play-again-btn').click()
    if (s._picking) s._pickWeapon('rifle')
    step(4)
    out.againKeys = !!s.couch?.joined && s.couch.padIndex === -2
    s.stop()
    return out
  })
  expect(r).toMatchObject({
    hint: true, notYet: true, joined: true, skinMenu: true, menuClosed: true, p2Walked: true, p1Stayed: true,
    turned: true, slot3: true, slot1: true, shot: true, menuOpens: true, menuCloses: true, againKeys: true,
  })
})

// Controller button icons (2026-12-13): once a controller is used, key
// hints name its buttons (here: Q -> D-pad down for Drop); a real key press switches them back to keyboard keys.
test('controller button icons replace key names in hints, keyboard switches back', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const pad = { index: 0, id: 'Xbox Wireless Controller', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true })
    await g._enterBuildMode({ map: 'map3' })
    const b = g.buildMode
    b.update(0.016)
    b.survival.start({ fromMenu: true })
    const s = b.survival
    if (s._picking) s._pickWeapon('rifle')
    const step = (n = 1) => { for (let i = 0; i < n; i++) b.update(0.05) }
    step(4)
    const hint = () => {
      s.inv.show(true)
      const txt = document.querySelector('.inv-hint')?.textContent || ''
      s.inv.show(false)
      return txt
    }
    out.keyboard = hint()
    // Press and let go of A (jump).
    buttons[0].pressed = true; buttons[0].value = 1
    step(2)
    buttons[0].pressed = false; buttons[0].value = 0
    step(2)
    out.xbox = hint()
    // A real key press: back to keys.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK', key: 'k' }))
    out.back = hint()
    return out
  })
  expect(r.keyboard).toContain('Q')
  expect(r.xbox).toContain('D-pad ↓')
  expect(r.xbox).not.toMatch(/\bQ\b/)
  expect(r.back).toContain('Q')
})
