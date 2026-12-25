import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

// The Gold Fog, Chapter 4, batch 1 (2026-12-24, TheCrack.js,
// DeadStopBridge.js, TollKeeperFight.js, OldSparkle.js and Penny.js). One
// test a piece, so they can run side by side. Game time is stepped by hand
// where it matters (CI draws 2-3 fps).

test('Story: Chapter 4, Mission 1, The Crack', async ({ page }) => {
  test.setTimeout(480000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, killAll, go, start, joined } = window.__gf
    const out = {}
    // Chapter 4 waits for the end of Chapter 3; what isn't built says so.
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: 29 }))
    document.getElementById('story-btn').click()
    const tab = document.querySelector('.story-chapter-btn[data-chapter="3"]')
    out.tab = tab.textContent === 'Chapter 4'
    tab.click()
    const rows = [...document.querySelectorAll('#story-list li button')]
    out.waits = rows.length === 10 && rows.every((b) => b.disabled) && rows.slice(0, 8).every((b) => !/soon/i.test(b.textContent)) && rows.slice(8).every((b) => /soon/i.test(b.textContent))
    document.getElementById('story-close-btn').click()

    let { s, F, L, spilled, bm } = await start(30)
    out.there = F.zone === 'crack' && !!bm.getBlockAt(0, 240, 1110) && !!L.vic && !L.sparkle.on && !s.inv.hotbar.some((it) => it?.id === 'sparkle')
    await until(scene)
    out.scene = /Nana \(on the radio\)/.test(scene().textContent)
    await talk()
    await until(() => F.cur?.do === 'holdit')
    out.bar = await until(() => /machine/i.test(document.getElementById('escort-bar')?.textContent || ''), 5000)
    // A crack opens and leaks; patched, it stops.
    L._nextCrack = 0
    L._holdStep(0.1, F.cur)
    const i = L.cracks.indexOf(true)
    out.cracks = i >= 0 && L.marks[i].g.visible
    const hp = L.hp
    L._holdStep(2, F.cur)
    out.leaks = L.hp < hp - 4
    go(0.5, 1120)
    out.far = F.use() === false
    const [x, z] = [[-2.4, 1108.5], [0.5, 1111.1], [3.4, 1108.5]][i]
    go(x, z)
    out.patched = F.use() === true && !L.cracks[i] && L.hp > hp - 6
    // Those sent for it go there; the others go for you.
    const aim = F.target({ gfHunt: true, x: 0, z: 1115 })
    out.hunts = !!aim && Math.abs(aim.x - 0.5) < 2 && F.target({ gfHunt: false, x: 0, z: 1115 }) === null
    const was = L.hp
    aim.hurt(20)
    out.hurt = L.hp < was
    L.left = 0.01
    // Solo: no holding doors, it blows.
    out.blows = await until(() => F.cur?.do === 'blow') && !F._list.some((o) => !F._gone(o))
    const n = spilled.length
    await until(() => F.cur?.do === 'scene' && scene(), 40000)
    out.treasure = spilled.length - n >= 14 && spilled.some((o) => o.kind === 'gem')
    out.town = F.zone === 'town' && Math.abs(s.bodyPos().x - 62.5) < 2 && L.people.length === 3
    await talk()
    await until(() => F.cur?.do === 'rescue')
    // Each one: close by wakes the zombies up; all gone, they run for it.
    for (const [k, px] of [[0, 41], [1, 13.5], [2, -13]]) {
      go(px, 1.5)
      await until(() => L._woken[k])
      await until(() => !F._spawnQ.length, 15000)
      out[`waits${k}`] = !L.saved[k]
      await until(() => { for (const o of s.zombies) o.health = 0; return L.saved[k] }, 20000)
      out[`saved${k}`] = L.saved[k]
    }
    out.rains = L._rainN > 0
    await until(() => F.cur?.do === 'kill')
    out.part = L.checkpoint === 3
    await until(() => F._list.length > 0)
    await killAll(F, s)
    await until(() => F.cur?.do === 'goto')
    for (let k = 0; k < 40; k++) L._peopleStep(1)
    out.aboard = L._home.every(Boolean)
    go(-60, 0.5)
    await until(() => F.cur?.do === 'cloud')
    // Up on a roof, out of the way of the houses.
    out.looks = L.city.visible && L.fogFar() > 150 && Math.abs(s.bodyPos().x - 50) < 2 && s.bodyPos().y > 250
    for (let k = 0; k < 24 && F.cur?.do === 'cloud'; k++) L._cloudStep(0.5)
    out.dark = L._out > 100 && L._out === L._order.length
    await until(scene, 15000)
    await talk()
    // Straight on to the bridge.
    out.next = await until(() => F.mission === 31 || s.goldFog?.mission === 31, 60000) && s.goldFog.zone === 'bridge' && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 31
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('escort-bar')
    g._exitBuildMode?.()
    await wait(300)

    // It can break: the end card says so, and Play Again is this part.
    ;({ s, F, L } = await start(30))
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'holdit')
    L._hurt(500)
    out.breaks = F.over && !F.won && /broke/i.test(F.endText(false).title) && F.againMission() === 30 && F.againPart() === 1
    s.stop()
    g._exitBuildMode?.()
    await wait(300)

    // Two players: one at each door.
    const S2 = await start(30, true)
    const { put2, to } = await joined(S2)
    to((st) => st.do === 'team')
    out.team = S2.F.cur?.job === 'clamp' && !!S2.F._team
    go(-2.7, 1108.5)
    S2.F._team.update(0.1)
    out.alone = !S2.F._team.filled
    put2(3.7, 1108.5)
    S2.F._team.update(0.1)
    out.holds = S2.F._team.filled === true && S2.F._team.update(20) === true
    S2.s.stop()
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 4, Mission 2, Dead Stop Bridge', async ({ page }) => {
  test.setTimeout(480000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, killAll, go, start } = window.__gf
    const out = {}
    const { s, F, L, spilled, bm } = await start(31)
    out.there = F.zone === 'bridge' && !!bm.getBlockAt(-166, 240, 1900) && !bm.getBlockAt(-37, 239, 1895) && F.magnetR === 0
    // Every parked car is one you can drive.
    const cars = [[-161, 3], [-161, -5], [-146, -6], [-133, 1], [-94, 1], [-82, -6], [52, -5], [52, 3], [77, 3], [88, -6]]
    out.cars = cars.every(([x, dz]) => !!s.carAlarms.findCar(x + 1, 242, 1900 + dz))
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'getcar')
    go(-159, 1902.2)
    bm._yaw = Math.PI
    bm._pitch = -0.3
    await wait(200)
    s.kart.rightClick()
    out.drives = s.kart.driving === true && !!s.kart.car
    // (Solo: no team job.) Down the road.
    out.goes = await until(() => F.cur?.goal === 'gfGoalDrive')
    s.kart.leave()
    go(-57, 1900.5)
    await until(() => F.cur?.goal === 'gfGoalCross')
    // Falling in the river: back where this part starts.
    go(-22.5, 1900.5)
    await until(() => F.cur?.do === 'trunks')
    out.checkpoint = L.checkpoint === 2 && L.startAt.x === -23.5
    go(-10, 1900.5)
    out.far = F.use() === false
    const van = async (x, dz) => {
      go(x - 1.4, 1900 + dz + 1.5)
      return F.use()
    }
    let n = spilled.length
    out.opens = await van(-14, -6) === true && spilled.length - n >= 7 && F._got === 1
    out.once = await van(-14, -6) === false
    // A surprise: zombies.
    await van(-3, 4)
    out.surprise = await until(() => F._list.filter((o) => !F._gone(o)).length >= 2, 20000)
    for (const [x, dz] of [[9, -6], [20, 4]]) await van(x, dz)
    n = spilled.length
    await van(41, 4)
    out.jackpot = spilled.length - n >= 13
    out.need = F.cur?.do === 'trunks'
    await until(() => { for (const o of s.zombies) o.health = 0; return F.cur?.do !== 'trunks' }, 30000)
    out.again = F.cur?.goal === 'gfGoalDrive2' && L.checkpoint === 3
    go(98, 1900.5)
    await until(() => F.cur?.goal === 'gfGoalHeap')
    go(129, 1900.5)
    await until(scene)
    out.toll = /Everyone pays/.test(scene().textContent)
    await talk()
    await until(() => F.cur?.do === 'boss' && F._fight?.zb)
    const f = F._fight
    out.bossBar = await until(() => /Toll Keeper/i.test(document.getElementById('escort-bar')?.textContent || ''), 5000)
    out.shut = bm.getBlockAt(171, 241, 1900) === 'redconcrete'
    // A thrown car: hurts in the ring, not out of it.
    let hurt = 0
    s._hurtPlayer = (k) => { hurt += k }
    go(140, 1900.5)
    f._throw(140, 1900.5, 160, 1900.5)
    out.ring = f.flying.length > 0 && f.flying.at(-1).m.ring.visible
    f._ringStep(2)
    out.hits = hurt >= 20
    hurt = 0
    for (const o of f.flying) o.t = 9
    f._ringStep(0.1)
    go(130, 1905)
    f._throw(140, 1900.5, 160, 1900.5)
    f._ringStep(2)
    out.misses = hurt === 0
    s._hurtPlayer = () => {}
    // Down: the barrel, the gate opens, Old Sparkle in your hands.
    f.zb.gfTough = 1
    for (let k = 0; k < 6 && F.cur?.do === 'boss'; k++) {
      f.zb.gfTough = 1
      s.damageZombie(f.zb, f.zb.health + 1, { x: 1, z: 0 })
      await wait(300)
    }
    out.drops = await until(() => F.cur?.do === 'pickup' && F._battery[0]?.m.name === 'gf-gun-part', 15000)
    out.noGunYet = !L.sparkle.on
    go(F._battery[0].x, F._battery[0].z)
    out.gun = await until(() => s.weaponId === 'sparkle' && F.cur?.sparkle, 15000)
    out.gate = !bm.getBlockAt(171, 241, 1900)
    // Loot charges it.
    const was = s.reserve
    L.onLoot({ kind: 'coins', n: 5 })
    L.onLoot({ kind: 'gem', n: 1 })
    out.charges = s.reserve === was + 4
    s.inv.select(s.inv.hotbar.findIndex((it) => it?.id !== 'sparkle' && it?.kind === 'gun'))
    L.onLoot({ kind: 'gem', n: 1 })
    out.chargesAway = s._ammoByWeapon.sparkle.reserve === was + 7
    s.inv.select(s.inv.hotbar.findIndex((it) => it?.id === 'sparkle'))
    out.back = s.weaponId === 'sparkle' && s.reserve === was + 7 && s.gunName('sparkle') === 'Old Sparkle'
    out.notSaved = localStorage.getItem('gayz-play-weapon') !== 'sparkle' && !JSON.stringify({ ...localStorage }).includes('sparkle')
    out.pic = s.inv._icon({ kind: 'gun', id: 'sparkle' }).startsWith('data:image')
    await until(() => F._list.length > 0)
    await killAll(F, s)
    // Penny, out of the hiccuping van.
    await until(() => F.cur?.do === 'penny')
    out.noPenny = !L.penny
    go(179, 1900.5)
    out.finds = F.use() === true && !!L.penny && L.penny.m.coin.visible
    await until(scene)
    await talk()
    await until(() => F.cur?.walk)
    const P = L.penny
    out.follows = P.state !== 'offer' && !P.m.coin.visible
    for (const o of s.zombies) o.health = 0
    await wait(300)
    // She walks after you, or is just there when you're far off.
    P._brave = 99
    go(150, 1900.5)
    for (let k = 0; k < 60; k++) P.update(0.1)
    out.near = Math.hypot(P.x - 150, P.z - 1900.5) < 3.2 && Math.abs(P.y - 241) < 0.1
    go(156, 1900.5)
    for (let k = 0; k < 40; k++) P.update(0.1)
    out.walks = Math.hypot(P.x - 156, P.z - 1900.5) < 3.2 && Math.hypot(P.x - 156, P.z - 1900.5) > 1
    // Hiccups: coins.
    n = spilled.length
    P._hic = 0.01
    P.update(0.05)
    out.hic = spilled.length === n + 1 && spilled.at(-1).kind === 'coins'
    // A zombie close by: hides, then comes back.
    const real = s.zombies
    s.zombies = [{ x: P.x + 2, y: 241, z: P.z, health: 5 }]
    P._brave = 0
    P.update(0.05)
    out.hides = P.state === 'hide'
    s.zombies = []
    for (let k = 0; k < 40; k++) P.update(0.1)
    out.brave = P.state === 'follow'
    s.zombies = real
    await until(() => F._list.length > 0 || F.cur?.do !== 'kill')
    await killAll(F, s)
    go(188.5, 1900.5)
    await until(scene)
    out.hunger = /little snack/.test(scene().textContent)
    await talk()
    // Straight on to the mall.
    out.next = await until(() => s.goldFog?.mission === 32, 60000) && s.goldFog.zone === 'mall' && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 32
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('escort-bar')
    g._exitBuildMode?.()
    return out
  })
  expect(bad(r)).toEqual([])
})

test('Story: Dead Stop Bridge, two players in one car, parts again, and the gun stays in the story', async ({ page }) => {
  test.setTimeout(480000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async () => {
    const { g, wait, until, scene, talk, go, start, joined } = window.__gf
    const out = {}
    const S2 = await start(31, true)
    const { s, F, L, bm } = S2
    // (The game runs on here.)
    const { c, put2, to } = await joined(S2, true)
    to((st) => st.do === 'getcar')
    go(-159, 1902.2)
    bm._yaw = Math.PI
    bm._pitch = -0.3
    put2(-157, 1901.5)
    await wait(200)
    s.kart.rightClick()
    await until(() => F.cur?.do === 'team')
    F._team.update(0.1)
    out.driver = s.kart.driving && F._team.filled !== true
    // Player 2: Use by the car, and rides along, shooting from the back.
    put2(s.kart.x - 2, s.kart.z)
    out.hopsIn = F.use(c.p2) === true && L.back
    F._team.update(0.1)
    out.both = F._team.filled === true
    s.kart.x += 6
    s.kart._place()
    L._seatP2()
    out.rides = Math.hypot(c.p2.x - s.kart.x, c.p2.z - s.kart.z) < 1.6 && c.p2.y > 241.5
    out.hopsOff = F.use(c.p2) === true && !L.back && Math.abs(c.p2.z - 1900) < 6.6
    // The driver gets out: so does Player 2.
    F.use(c.p2)
    s.kart.leave()
    L._seatP2()
    out.offToo = !L.back
    // Player 2 gets an Old Sparkle too, and loot charges both.
    L.sparkle.give(true)
    out.p2Gun = c.weapons.includes('sparkle')
    const a = c.p2.ammo.sparkle.reserve
    L.onLoot({ kind: 'gem', n: 1 })
    out.p2Charge = c.p2.ammo.sparkle.reserve === a + 3
    L.sparkle.dispose()
    out.p2Clean = !c.weapons.includes('sparkle')
    s.stop()
    g._exitBuildMode?.()
    await wait(300)

    // Again from a part: where you stand, what you have.
    localStorage.setItem('gayz-goldfog-coop', '0')
    for (const [part, x, kind, gun] of [[2, -23.5, 'trunks', false], [4, 126, 'boss', false], [5, 144, 'kill', true]]) {
      g._goldFogNext = { mission: 31, part }
      await g._enterBuildMode({ map: 'map3', play: true })
      await until(() => g.buildMode?.survival?.goldFog?.cur)
      const s3 = g.buildMode.survival
      s3._hurtPlayer = () => {}
      await until(() => !gun || s3.weaponId === 'sparkle', 8000)
      out[`part${part}`] = s3.goldFog.cur.do === kind && Math.abs(s3.bodyPos().x - x) < 5 && s3.inv.hotbar.some((it) => it?.id === 'sparkle') === gun
      s3.stop()
      g._exitBuildMode?.()
      await wait(300)
    }
    // Nowhere else: a normal game can't have it.
    await g._enterBuildMode({ map: 'map3', play: true })
    await until(() => g.buildMode?.survival?.active && !g.buildMode.survival.goldFog)
    const s4 = g.buildMode.survival
    s4._pickWeapon('sparkle')
    out.storyOnly = s4.weaponId !== 'sparkle' && !g.weapons.getSummary().some((w) => w.id === 'sparkle') && !Object.keys(g.weapons.viewmodels).includes('sparkle')
    s4.stop()
    g._exitBuildMode?.()
    void scene
    void talk
    return out
  })
  expect(bad(r)).toEqual([])
})

test('The ?chapter=4 link opens the Story pop-up on Chapter 4', async ({ page }) => {
  await gotoAndWaitForGame(page, '/?chapter=4')
  expect(await page.evaluate(() => ({
    chapter: document.querySelector('.story-chapter-btn.on')?.dataset.chapter,
    ready: [...document.querySelectorAll('#story-list button[data-mission]:not(:disabled)')].map((b) => Number(b.dataset.mission)),
    done: JSON.parse(localStorage.getItem('gayz-goldfog') || '{}').done,
  }))).toEqual({ chapter: '3', ready: [30], done: 30 })
})
