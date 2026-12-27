import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { setup, bad } from './storySetup.js'

// The Gold Fog, Chapter 5, the last batch (2026-12-26): Mission 9, Everybody
// Down (EverybodyDown.js, GatePlace.js) with Rocket (GemPowers.js), Mission
// 10, The Way Home (WayHome.js, HeartPlace.js), and the prize for it all:
// Penny in normal Survival (PennyPal.js).

const G9 = 5700
const H = 6000

test('Story: Chapter 5, Mission 9, Everybody Down', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (S) => {
    const { g, wait, until, scene, talk, go, start } = window.__gf
    const out = (window.__out = {})
    const { s, F, L, spilled, bm } = await start(48)
    await until(scene)
    out.nearlyAlone = L.here.size === 0
    await talk()
    out.first = await until(() => F.cur?.do === 'goto' && !F.tess.g.visible && !F.nana.visible)
    go(-23, S + 0.5)
    await until(() => F.cur?.do === 'stone')
    out.notYet = !L.gems.rocket
    go(-15, S + 0.5)
    await wait(100)
    out.took = F.use() === true && L.gems.rocket === true && await until(() => F.cur?.do === 'ringbell')
    // Rocket: hold Jump, let go, right up into the bell.
    go(0.5, S + 0.5)
    await until(() => bm.tryMode.onGround)
    bm._keys.add('Space')
    out.held = await until(() => L.gems._hold[0] >= 0.6) && s.bodyPos().y < 241.2
    out.pill = document.querySelector('.play-pill.on')?.textContent.length > 0
    bm._keys.delete('Space')
    out.up = await until(() => s.bodyPos().y > 252, 10000)
    out.rung = await until(() => L.rung && F.cur?.w === 1)
    out.charging = L.gems.rocketCharge < 1
    out.treasure = await until(() => spilled.length > 8)
    // Wave after wave: one more friend each time.
    out.bites = await until(() => s.zombies.some((z) => z.health > 0), 15000)
    const wave = async (w) => {
      await until(() => F.cur?.w !== w, 100) || await until(() => {
        if (F.cur?.w !== w) return true
        for (const z of s.zombies) z.health = 0
        L.w.send = 0
        for (let i = 0; i < 3; i++) if (L.clouds[i]) L._pop(i)
        return F.cur?.w !== w
      }, 60000)
      return F.cur?.w === w + 1
    }
    out.wave2 = await wave(1) && L.here.has('tess') && L.checkpoint === 2
    out.cannon = await until(() => L.did[0] > 0 && F.tess.g.visible, 40000)
    out.wave3 = await wave(2) && L.clouds[0] === true
    // Bullets go through a cloud; you don't.
    const cloud = await until(() => L.cloudMs[0].g.visible)
    L.shoot({ x: -18.5, y: 242, z: S - 9.5 }, { x: 0, y: 1, z: 0 }, 60)
    out.through = cloud && L.clouds[0] === true
    go(-18.5, S - 9.5, 251.5)
    bm.tryMode.vel.set(0, 6, 0)
    out.popped = await until(() => L.clouds[0] === false && L.popped === 1)
    out.hose = await until(() => L.did[2] > 0, 40000)
    out.wave4 = await wave(3) && L.checkpoint === 3
    out.big = await until(() => s.zombies.some((z) => z.gfDress != null && z.health > 0), 20000)
    out.bags = await until(() => L.did[3] > 0, 40000)
    out.wave5 = await wave(4)
    out.train = await until(() => L.did[4] > 0 && L.train.g.visible, 40000)
    out.wave6 = await wave(5) && L.checkpoint === 4
    out.gold = await until(() => L.did[5] > 0, 40000)
    out.wave7 = await wave(6) && L.checkpoint === 5 && L.here.size === 7
    s.health = 40
    out.lamp = await until(() => s.health > 45, 40000)
    out.ends = !(await wave(7)) && await until(scene, 30000)
    out.lots = spilled.length > 100
    await talk()
    out.crack = await until(() => F.cur?.behind && L.open) && !bm.getBlockAt(31, 243, S)
    go(F.cur.at[0], F.cur.at[1])
    out.next = await until(() => s.goldFog?.mission === 49, 60000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 49
    s.stop()
    g._exitBuildMode?.()
    return out
  }, G9)
  expect(bad(r)).toEqual([])
})

test('Story: Chapter 5, Mission 10, The Way Home, and Penny comes along', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async (S) => {
    const { g, wait, until, scene, talk, go, start } = window.__gf
    const out = (window.__out = {})
    const { s, F, L, spilled, bm } = await start(49)
    const M = S + 0.5
    await until(scene)
    await talk()
    await until(() => F.cur?.do === 'goto')
    out.runs = L.gems.rocket && L.gems.comet && L.gems.dome && L.gems.shatter
    go(-17, M)
    out.giant = await until(() => F.cur?.do === 'hands' && L.checkpoint === 1 && L.giant.g.visible)
    // A hand: only once it's stuck.
    const S0 = L._giantStep
    L._giantStep = () => {}
    let hurt = 0
    s._hurtPlayer = (n) => { hurt += n }
    go(-6, M)
    L._slam(0, -6, M)
    const from = { x: -6, y: 243, z: M + 6 }
    const dir = { x: 0, y: 0, z: -1 }
    out.early = L.shoot(from, dir, 40) === 0
    out.slam = await until(() => L.hands[0].state === 'stuck') && hurt > 0
    out.hit = L.shoot(from, dir, 40) === 1 && L.hands[0].hp < L.max.hand && !!L.bar
    out.rest = await until(() => L.hands[0].state === 'rest')
    // A wave over the floor: under your feet if you jump.
    hurt = 0
    go(-6, M)
    L._stomp()
    out.wave = await until(() => hurt > 0, 15000)
    for (const i of [0, 1]) {
      L._slam(i, -6, M + 8)
      await until(() => L.hands[i].state === 'stuck')
      L._hit(i, 9999)
    }
    s._hurtPlayer = () => {}
    out.crown = await until(() => F.cur?.do === 'crown' && L.checkpoint === 2)
    // Its face is safe under the crown; Rocket knocks it off.
    const face = () => { const [x, y] = L.headAt; return L.shoot({ x: x - 12, y: 240 + y, z: M }, { x: 1, y: 0, z: 0 }, 60) }
    out.clank = face() === 0 && L.headHp === L.max.head
    go(7.5, M, 251)
    bm.tryMode.vel.set(0, 3, 0)
    out.off = await until(() => L.dizzy > 0)
    go(-6, M)
    out.dazed = await until(() => L.headAt[1] < 6) && face() === 1 && L.headHp < L.max.head
    L._hit(2, 9999)
    out.dark = await until(() => F.cur?.do === 'voices' && L.checkpoint === 3) && s.zombies.filter((z) => z.health > 0).length === 0
    L._giantStep = S0
    // Four Pennys; only one hiccups.
    const arch = (i) => { const [x, dz] = [[20, 0], [0, 20], [-20, 0], [0, -20]][i]; go(x + 0.5, M + dz) }
    out.hic = await until(() => L.hic.visible) && L.fakes.every((f) => f.g.visible)
    await until(() => L._roundT > 1)
    arch((L.real + 1) % 4)
    out.wrong = await until(() => L.wrong === 1) && Math.hypot(s.bodyPos().x - 0.5, s.bodyPos().z - M) < 12
    for (let k = 0; k < 3; k++) {
      await until(() => L.round === k && L._roundT > 0.8)
      arch(L.real)
      await until(() => L.round !== k || F.cur?.do !== 'voices')
    }
    out.found = await until(scene)
    await talk()
    out.save = await until(() => F.cur?.do === 'save' && L.checkpoint === 4 && !!L.bar)
    // Blue: the whirl throws you out, a dome doesn't.
    go(-13.5, M + 15)
    out.whirl = await until(() => Math.hypot(s.bodyPos().x + 13.5, s.bodyPos().z - M - 15) > 4.5) && L.pieces[0].st === 0
    go(-9, M + 11)
    L.gems.charge = 1
    out.dome = F.use() === true
    go(-13.5, M + 15)
    out.blue = await until(() => L.pieces[0].st === 1)
    const home = async (i) => { go(-1.5, M); return until(() => L.pieces[i].st === 2) }
    out.home = await home(0)
    go(14.5, M - 14, 251)
    out.green = await until(() => L.pieces[1].st === 1) && await home(1)
    go(-13.5, M - 14)
    out.red = L.goldAt(s.bodyPos()) && await until(() => L.pieces[2].st === 1) && await home(2)
    go(15.5, M + 13)
    await wait(300)
    out.shut = L.pieces[3].st === 0
    L.crashed(s.bodyPos())
    go(15.5, M + 15)
    out.white = await until(() => L.pieces[3].st === 1)
    await home(3)
    out.closes = await until(() => F.cur?.do === 'close' && L.closeT > 0)
    const n = spilled.length
    out.sleeps = await until(scene, 40000) && spilled.length > n + 40
    await talk()
    out.stay = await until(() => F.cur?.do === 'stay')
    out.offer = await until(() => L.penny.state === 'offer', 40000)
    go(L.penny.x - 1, L.penny.z)
    await wait(100)
    out.coin = F.use() === true
    await until(scene)
    await talk()
    out.town = await until(() => F.cur?.do === 'wakeup' && L.where === 'town' && L.checkpoint === 6)
    out.statue = L.sleepers.every((p) => p.gold === 1)
    out.noGems = !L.gems.rocket && !L.gems.comet
    for (const x of [46.5, 34.5, 23.5, 13.5]) {
      go(x, 0.5)
      await wait(300)
    }
    out.awake = await until(() => F.cur?.do === 'sitdown') && L.awake.size === 4
    go(...L.seat.position.toArray().filter((_, i) => i !== 1).map((v) => v / F.B))
    out.table = await until(scene) && !F.over
    out.tinyChair = await until(() => Math.abs(L.penny.z + 0.55) < 0.1 && L.penny.y > 241.5)
    await talk()
    out.won = await until(() => F.over && F.won, 30000) && JSON.parse(localStorage.getItem('gayz-goldfog')).done === 50
    out.theEnd = await until(() => (document.body.textContent || '').includes('for real'), 20000)
    s.stop()
    out.cleaned = !s.goldFog && !document.getElementById('escort-bar')
    // Normal Survival: she comes along, and hiccups a coin.
    g._goldFogNext = null
    s.start({ fromMenu: true })
    await until(() => s.pennyPal?.penny, 20000)
    const P = s.pennyPal.penny
    P._hic = 0.1
    P.state = 'follow'
    P._brave = 99
    out.pal = await until(() => P.hics === 1) && Math.hypot(P.x - s.bodyPos().x, P.z - s.bodyPos().z) < 14 && !s.goldFog
    s.stop()
    out.palGone = !s.pennyPal && !bm.scene.getObjectByName('penny-pal')
    // Off in the Story pop-up: she stays home.
    document.getElementById('story-btn').click()
    const btn = document.getElementById('story-penny-btn')
    out.button = !document.getElementById('story-penny').hidden && btn.classList.contains('on')
    btn.click()
    document.getElementById('story-close-btn').click()
    s.start({ fromMenu: true })
    await wait(500)
    out.home2 = !s.pennyPal && s.active
    s.stop()
    localStorage.setItem('gayz-goldfog', '{"done":49}')
    document.getElementById('story-btn').click()
    out.notYours = document.getElementById('story-penny').hidden === true
    document.getElementById('story-close-btn').click()
    g._exitBuildMode?.()
    return out
  }, H)
  expect(bad(r)).toEqual([])
})

test('Story: everybody down and the way home, two players, and parts again', async ({ page }) => {
  test.setTimeout(900000)
  await gotoAndWaitForGame(page)
  await page.evaluate(setup)
  const r = await page.evaluate(async ([S9, S10]) => {
    const { g, wait, until, go, start, joined } = window.__gf
    const out = (window.__out = {})
    const A = await start(48, true)
    let J = await joined(A, true)
    let { put2, to } = J
    to((st) => st.do === 'ringbell')
    A.L.gems.giveRocket()
    // Player 2 rings it.
    put2(0.5, S9 + 0.5, 252.5)
    out.p2rings = await until(() => A.L.rung === true)
    to((st) => st.job === 'twogates')
    const sp = A.F.cur.spots
    go(sp[0][0], sp[0][1])
    A.F._team.update(0.1)
    out.alone = !A.F._team.filled
    put2(sp[1][0], sp[1][1])
    A.F._team.update(0.1)
    out.gates = A.F._team.filled === true
    A.s.stop()
    g._exitBuildMode?.()
    await wait(300)
    const C = await start(49, true)
    J = await joined(C, true)
    ;({ put2, to } = J)
    const { F, L, s } = C
    to((st) => st.do === 'save')
    go(-1.5, S10 + 6)
    put2(14.5, S10 - 13.5, 251)
    out.p2piece = await until(() => L.pieces[1].st === 1 && L.pieces[1].by === '2')
    put2(-1.5, S10 + 0.5)
    out.p2home = await until(() => L.pieces[1].st === 2)
    to((st) => st.job === 'pieces')
    const at = F.cur.spots
    go(at[0][0], at[0][1])
    put2(at[1][0], at[1][1])
    F._team.update(0.1)
    out.pieces = F._team.filled === true
    s.stop()
    const again = async (mission, part, ok) => {
      g._goldFogNext = { mission, part }
      s.start({ fromMenu: true })
      const r = await until(() => s.goldFog?.mission === mission && s.goldFog.cur && ok(s.goldFog, s.goldFog.line), 20000)
      s.stop()
      await wait(100)
      return r
    }
    out.wave4 = await again(48, 3, (F, L) => F.cur.w === 4 && L.gems.rocket && L.here.has('victor') && !L.here.has('lady'))
    out.wave7 = await again(48, 5, (F, L) => F.cur.w === 7 && L.here.size === 7)
    out.crown = await again(49, 2, (F, L) => F.cur.do === 'crown' && L.hands.every((h) => h.hp === 0))
    out.voices = await again(49, 3, (F, L) => F.cur.do === 'voices' && L.round === 0)
    out.save = await again(49, 4, (F, L) => F.cur.do === 'save' && L.pieces.every((o) => o.st === 0))
    out.home = await again(49, 6, (F, L) => F.cur.do === 'wakeup' && L.where === 'town' && s.bodyPos().x > 55)
    g._exitBuildMode?.()
    return out
  }, [G9, H])
  expect(bad(r)).toEqual([])
})
