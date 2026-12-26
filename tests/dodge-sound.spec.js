// Dodge + Shove, All-around Sound and the Stutter Hunt (2026-12-25,
// twenty-fourth idea list #4-#6).
import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { gotoAndWaitForGame } from './helpers.js'
import { serverWorld, hostAndGuest, until } from './two-player-harness.js'
import { Spot, heard, shade } from '../src/game/AllAroundSound.js'

// A real game on Map 1 with no wave zombies, on a stone floor in the sky.
async function startPlay(page) {
  await gotoAndWaitForGame(page)
  await page.evaluate(async () => {
    const g = window.__game
    g.__testNoDraw = true
    await g._enterBuildMode({ map: 'map3', play: true })
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 100 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    s.onboard.starter = false
    s._spawnTimer = Infinity
    s._breakTimer = 999
    window.__clearZ = () => {
      for (const z of [...s.zombies]) s._removeZombie(z)
      s.zombies = []
      s._toSpawn = 0
    }
    window.__clearZ()
    const tm = bm.tryMode
    let cx = Math.floor(tm.pos.x)
    const cz = Math.floor(tm.pos.z)
    const nearCamp = () => { for (let x = cx - 12; x <= cx + 12; x++) for (let z = cz - 12; z <= cz + 12; z++) if (s._campSafe(x, z, 1)) return true; return false }
    while (nearCamp()) cx += 4
    const H = Math.min(200, Math.floor(tm.pos.y) + 40)
    for (let x = cx - 9; x <= cx + 9; x++) for (let z = cz - 9; z <= cz + 9; z++) s._putBlock(x, H - 1, z, 'stone')
    Object.assign(window, { __p: { cx, cz, H } })
    // Facing +x: right is +z, back is -x.
    window.__stand = (x = cx + 0.5, y = H, z = cz + 0.5) => {
      bm._keys.clear()
      bm._yaw = -Math.PI / 2
      bm._pitch = 0
      tm.pos.set(x, y, z)
      tm.vel.set(0, 0, 0)
      s.dodge.clear()
    }
    window.__step = (n, dt = 1 / 60) => {
      for (let i = 0; i < n; i++) { s.health = s.maxHealth; bm.update(dt) }
    }
    window.__tap = (code) => {
      document.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }))
      document.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }))
    }
    window.__zombie = (id, dx, dz, hp = 1000, boss = false) => {
      const z = s._makeZombie(id, cx + 0.5 + dx, H, cz + 0.5 + dz, hp, boss, null)
      if (!s.zombies.includes(z)) s.zombies.push(z)
      return z
    }
    window.__stand()
    window.__step(5)
  })
}

test('Dodge: a double tap jumps aside, bites miss, then it rests; walls and deep edges stop it', async ({ page }) => {
  await startPlay(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const s = g.buildMode.survival
    const bm = s.bm
    const tm = bm.tryMode
    const { cx, cz, H } = window.__p
    const step = window.__step
    const tap = window.__tap
    const out = {}
    const moved = () => ({ x: +(tm.pos.x - cx - 0.5).toFixed(2), y: +(tm.pos.y - H).toFixed(2), z: +(tm.pos.z - cz - 0.5).toFixed(2) })
    const wait = (ms) => { const t = performance.now(); while (performance.now() - t < ms); }
    const go = (tapIt, n = 40, dt = 1 / 60) => { window.__stand(); step(2); const n0 = s.dodge.dodges; tapIt(); step(n, dt); return { ...moved(), n: s.dodge.dodges - n0 } }
    out.right = go(() => { tap('KeyD'); tap('KeyD') })
    out.left = go(() => { tap('KeyA'); tap('KeyA') })
    out.back = go(() => { tap('KeyS'); tap('KeyS') })
    out.slowDevice = go(() => { tap('KeyD'); tap('KeyD') }, 16, 1 / 10)
    out.once = go(() => tap('KeyD'))
    out.slowTaps = go(() => { tap('KeyD'); wait(320); tap('KeyD') })
    out.mixed = go(() => { tap('KeyA'); tap('KeyD') })
    out.forward = go(() => { tap('KeyW'); tap('KeyW') })
    out.key = go(() => tap('Comma'))
    // The Dodge key goes the way you're walking.
    out.keyLeft = go(() => { bm._keys.add('KeyA'); step(6); tap('Comma'); step(12); bm._keys.clear() })
    // Switched off: only the Dodge key.
    g.settings.doubleTapDodge = false
    out.off = go(() => { tap('KeyD'); tap('KeyD') })
    out.offKey = go(() => tap('Comma'))
    g.settings.doubleTapDodge = true
    // Bites miss during it, and hit before and after.
    const bite = () => { s.health = s.maxHealth; s._hurtShield = 0; const m = s.dodge.missed; const z = window.__zombie(7001, 1, 0); s._biteWith(z, { x: tm.pos.x, y: tm.pos.y, z: tm.pos.z }); window.__clearZ(); return s.dodge.missed > m }
    window.__stand(); step(2)
    out.biteBefore = bite()
    tap('KeyD'); tap('KeyD'); step(3)
    out.biteDuring = bite()
    step(30)
    out.biteAfter = bite()
    // Resting: no second one yet, then again.
    tap('KeyD'); tap('KeyD'); step(1)
    out.resting = s.dodge.dodges
    step(60)
    tap('KeyD'); tap('KeyD'); step(1)
    out.rested = s.dodge.dodges
    // Never leaves you faster than a run.
    window.__stand(); step(2); tap('KeyD'); tap('KeyD')
    while (s.dodge.mv) step(1)
    out.after = Math.hypot(tm.vel.x, tm.vel.z)
    // In the air: no.
    window.__stand(); step(2); tm.pos.y += 3; step(2); tap('KeyD'); tap('KeyD'); step(1)
    out.air = s.dodge.dodges
    // A wall 1 block to the right stops it.
    for (const y of [0, 1, 2]) for (let x = cx - 2; x <= cx + 2; x++) s._putBlock(x, H + y, cz + 2, 'stone')
    out.wall = go(() => { tap('KeyD'); tap('KeyD') })
    // The deep edge of the floor (9 blocks out) does too.
    window.__stand(cx - 7.5); step(2); tap('KeyS'); tap('KeyS'); step(50)
    out.edge = { onIt: tm.pos.x >= cx - 9.35, y: +(tm.pos.y - H).toFixed(2) }
    return out
  })
  const j = JSON.stringify(r)
  for (const [k, ax, sign] of [['right', 'z', 1], ['left', 'z', -1], ['back', 'x', -1], ['key', 'x', -1], ['offKey', 'x', -1], ['slowDevice', 'z', 1]]) {
    expect(r[k].n, `${k} ${j}`).toBe(1)
    expect(r[k][ax] * sign, `${k} ${j}`).toBeGreaterThan(2.2)
    expect(r[k][ax] * sign, `${k} ${j}`).toBeLessThan(4.5)
    expect(Math.abs(r[k].y), `${k} ${j}`).toBeLessThan(0.05)
  }
  expect(r.keyLeft.z, j).toBeLessThan(-2.2)
  for (const k of ['once', 'slowTaps', 'mixed', 'forward', 'off']) expect(r[k].n, `${k} ${j}`).toBe(0)
  expect([r.biteBefore, r.biteDuring, r.biteAfter], j).toEqual([false, true, false])
  expect([r.resting, r.rested, r.air], j).toEqual([1, 2, 0])
  expect(r.after, j).toBeLessThan(7.6)
  expect(r.wall.z, j).toBeLessThan(1.3)
  expect(r.edge, j).toEqual({ onIt: true, y: 0 })
})

test('Shove: Use pushes back the zombies in front, not the one behind or past a wall; a boss hardly moves', async ({ page }) => {
  await startPlay(page)
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const bm = s.bm
    const { cx, cz, H } = window.__p
    const step = window.__step
    const out = {}
    const fresh = () => { window.__clearZ(); window.__stand(); step(2) }
    const far = (z) => Math.hypot(z.x - cx - 0.5, z.z - cz - 0.5)
    // Two in front, one behind.
    fresh()
    const a = window.__zombie(7101, 1.3, 0.3)
    const b = window.__zombie(7102, 1.5, -0.6)
    const c = window.__zombie(7103, -1.4, 0)
    const from = [a, b, c].map(far)
    out.used = bm._tryUseFromCamera()
    out.dazed = [a, b, c].map((z) => z.frozen > 0)
    out.hp = [a, b, c].map((z) => 1000 - z.health)
    out.jab = s.dodge.jab > 0
    step(20)
    out.moved = [a, b, c].map((z, i) => +(far(z) - from[i]).toFixed(2))
    // Resting: Use does nothing more to one that's near.
    const near = window.__zombie(7107, 1.3, 0)
    out.again = bm._tryUseFromCamera()
    out.noHit = near.health === 1000 && s.dodge.shoves === 1
    // Nobody there: Use isn't used up.
    fresh()
    out.nobody = bm._tryUseFromCamera()
    // The middle mouse button.
    fresh()
    window.__zombie(7104, 1.3, 0)
    Object.defineProperty(document, 'pointerLockElement', { value: bm.renderer.domElement, configurable: true })
    bm.renderer.domElement.dispatchEvent(new PointerEvent('pointerdown', { button: 1, bubbles: true, cancelable: true }))
    out.middle = s.dodge.shoves
    // A boss.
    fresh()
    const boss = window.__zombie(7105, 1.6, 0, 5000, true)
    const b0 = far(boss)
    bm._tryUseFromCamera()
    step(20)
    out.boss = +(far(boss) - b0).toFixed(2)
    // Behind a wall: safe from it.
    fresh()
    for (const y of [0, 1, 2]) s._putBlock(cx + 1, H + y, cz, 'stone')
    window.__zombie(7106, 1.9, 0)
    out.wall = s.dodge.targets(bm.tryMode.pos, bm._yaw).length
    for (const y of [0, 1, 2]) bm.removeBlock(cx + 1, H + y, cz)
    out.noWall = s.dodge.targets(bm.tryMode.pos, bm._yaw).length
    // Not in You Are the Horde.
    s.horde = { dispose() {} }
    out.horde = [s.dodge.here(), s.dodge.targets(bm.tryMode.pos, bm._yaw).length]
    s.horde = null
    window.__clearZ()
    return out
  })
  const j = JSON.stringify(r)
  expect(r.used, j).toBe(true)
  expect(r.dazed, j).toEqual([true, true, false])
  expect(r.hp.slice(0, 2).every((n) => n > 0 && n < 60), j).toBe(true)
  expect(r.hp[2], j).toBe(0)
  expect(r.jab, j).toBe(true)
  expect(r.moved[0], j).toBeGreaterThan(1)
  expect(r.moved[1], j).toBeGreaterThan(1)
  expect(r.again && r.noHit, j).toBe(true)
  expect(r.nobody, j).toBe(false)
  expect(r.middle, j).toBe(1)
  expect(r.boss, j).toBeLessThan(0.8)
  expect([r.wall, r.noWall], j).toEqual([0, 1])
  expect(r.horde, j).toEqual([false, 0])
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })

  test('the Dodge button fits sideways and upright, and dodges', async ({ page }) => {
    await gotoAndWaitForGame(page)
    await page.evaluate(() => {
      localStorage.setItem('gayz-coop-class-v1', JSON.stringify({ cls: 'medic', power: 'heal', bonus: 'regen' }))
      window.__game.careerStats.totalRuns = 1
      window.__game.playBtn.click()
    })
    await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
    await page.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#touch-play .tp-dodge') || document.body).display === 'flex', null, { timeout: 30000 })
    const overlaps = () => page.evaluate(() => {
      const shown = (el) => el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0
      const me = document.querySelector('#touch-play .tp-dodge').getBoundingClientRect()
      const hit = [...document.querySelectorAll('#touch-play .tp-btn:not(.tp-dodge), #touch-play .tp-stick, #play-pills, #build-play-wave-text, #play-hotbar, #build-play-health, #build-play-ammo')].filter(shown).filter((el) => {
        const r = el.getBoundingClientRect()
        return r.left < me.right && r.right > me.left && r.top < me.bottom && r.bottom > me.top
      }).map((el) => el.className || el.id)
      return { hit, inside: me.left >= 0 && me.top >= 0 && me.right <= innerWidth && me.bottom <= innerHeight }
    })
    const frames = () => page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))))
    const wide = await overlaps()
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone-wide.png` })
    await page.setViewportSize({ width: 390, height: 844 })
    await frames()
    const tall = await overlaps()
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone-tall.png` })
    await page.setViewportSize({ width: 360, height: 640 })
    await frames()
    const small = await overlaps()
    const at = await page.evaluate(() => {
      const b = document.querySelector('#touch-play .tp-dodge').getBoundingClientRect()
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    })
    await page.waitForFunction(() => window.__game.buildMode.tryMode.onGround, null, { timeout: 30000 })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y, id: 1 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    const n = await page.evaluate(() => window.__game.buildMode.survival.dodge.dodges)
    expect(wide).toEqual({ hit: [], inside: true })
    expect(tall).toEqual({ hit: [], inside: true })
    expect(small).toEqual({ hit: [], inside: true })
    expect(n).toBe(1)
  })
})

test('Couch Co-op: Player 2 dodges with a double flick and shoves with Y', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__testNoDraw = true
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const axes = [0, 0, 0, 0]
    const pad = { connected: true, index: 0, id: 'Test Pad', mapping: 'standard', buttons, axes }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true })
    const hold = (i, on) => { buttons[i].pressed = on; buttons[i].value = on ? 1 : 0 }
    g._couchNext = 'buddy'
    await g._enterBuildMode({ map: 'map3' })
    const b = g.buildMode
    b.update(0.016)
    b.survival.start({ fromMenu: true })
    const s = b.survival
    if (s._picking) s._pickWeapon('rifle')
    s._spawnTimer = Infinity
    s._breakTimer = 999
    const step = (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) b.update(dt) }
    step(4)
    hold(0, true); step(2); hold(0, false); step(2)
    const p = s.couch.p2
    // A stone floor in the sky, away from the camp.
    let cx = Math.floor(p.x)
    const cz = Math.floor(p.z)
    const nearCamp = () => { for (let x = cx - 9; x <= cx + 9; x++) for (let z = cz - 9; z <= cz + 9; z++) if (s._campSafe(x, z, 1)) return true; return false }
    while (nearCamp()) cx += 4
    const H = Math.min(200, Math.floor(p.y) + 40)
    for (let x = cx - 8; x <= cx + 8; x++) for (let z = cz - 8; z <= cz + 8; z++) s._putBlock(x, H - 1, z, 'stone')
    b.tryMode.pos.set(cx - 5.5, H, cz + 0.5)
    const stand = () => { p.x = cx + 0.5; p.y = H; p.z = cz + 0.5; p.vx = p.vy = p.vz = 0; p.yaw = -Math.PI / 2; s.dodge.clear() }
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    stand()
    step(5)
    const out = { joined: s.couch.joined, stood: +(p.y - H).toFixed(2) }
    // Left stick to the right, twice.
    axes[0] = 1; step(2); axes[0] = 0; step(2); axes[0] = 1; step(1); axes[0] = 0
    out.dodges = s.dodge.dodges
    const z7 = s._makeZombie(7201, p.x, p.y, p.z, 1000, false, null)
    out.missP2 = s.dodge.dodged(true)
    out.missP1 = s.dodge.dodged(false)
    step(30)
    out.side = +(p.z - cz - 0.5).toFixed(2)
    out.p1Still = Math.abs(b.tryMode.pos.z - cz - 0.5) < 0.3
    s._removeZombie(z7)
    // Shove with Y.
    stand()
    step(2)
    for (const z of [...s.zombies]) s._removeZombie(z)
    const z = s._makeZombie(7202, p.x + 1.3, H, p.z, 1000, false, null)
    if (!s.zombies.includes(z)) s.zombies.push(z)
    const x0 = z.x
    hold(3, true); step(1); hold(3, false)
    out.shoves = s.dodge.shoves
    step(20)
    out.pushed = +(z.x - x0).toFixed(2)
    // Two pairs of ears: just left and right.
    out.pan = typeof s._panTo(p.x + 3, p.z)
    return out
  })
  const j = JSON.stringify(r)
  expect(r.joined, j).toBe(true)
  expect(r.dodges, j).toBe(1)
  expect([r.missP2, r.missP1], j).toEqual([true, false])
  expect(r.side, j).toBeGreaterThan(2)
  expect(r.side, j).toBeLessThan(4.5)
  expect(r.p1Still, j).toBe(true)
  expect(r.shoves, j).toBe(1)
  expect(r.pushed, j).toBeGreaterThan(1)
  expect(r.pan, j).toBe('number')
})

test('Online: a guest\'s shove pushes the host\'s zombie, and a guest\'s dodge makes a bite miss', async ({ browser }) => {
  test.setTimeout(300000)
  const w = serverWorld(browser)
  const { a, b } = await hostAndGuest(w, 'classic')
  await until(a, b, a, () => { const n = window.__game.buildMode.survival.net; return n?.isHost === true && n.players.size > 0 })
  // The host puts one zombie by the guest.
  const at = await b.evaluate(() => { const p = window.__game.buildMode.tryMode.pos; return { x: p.x, y: p.y, z: p.z } })
  await a.evaluate((g) => {
    const s = window.__game.buildMode.survival
    s._spawnTimer = Infinity
    s._breakTimer = 9999
    s._toSpawn = 0
    for (const o of [...s.zombies]) s._removeZombie(o)
    s.zombies = []
    const z = s._makeZombie(7301, g.x + 1.3, g.y, g.z, 5000, false, null)
    if (!s.zombies.includes(z)) s.zombies.push(z)
    // Remembers the biggest push it got.
    window.__z = z
    window.__push = 0
    const push = s.dodge._push.bind(s.dodge)
    s.dodge._push = (q, dx, dz) => { push(q, dx, dz); window.__push = Math.hypot(q.vx, q.vz); window.__dir = [dx, dz]; window.__dazed = q.frozen }
  }, at)
  await until(a, b, b, () => window.__game.buildMode.survival.zombies.some((z) => z.id === 7301))
  const shoved = await b.evaluate(() => {
    const s = window.__game.buildMode.survival
    const p = s.bm.tryMode.pos
    const z = s.zombies.find((o) => o.id === 7301)
    z.x = p.x + 1.3
    z.y = p.y
    z.z = p.z
    s.bm._yaw = -Math.PI / 2
    return s.dodge.use()
  })
  expect(shoved).toBe(true)
  await until(a, b, a, () => window.__push > 0)
  const host = await a.evaluate(() => ({ push: window.__push, dazed: window.__dazed, hurt: 5000 - window.__z.health }))
  expect(host.push).toBeGreaterThan(5)
  expect(host.dazed).toBeGreaterThan(0)
  expect(host.hurt).toBeGreaterThan(0)
  expect(host.hurt).toBeLessThan(100)
  // The host's bite reaches the guest during a dodge, then without one.
  const bite = async (missFor) => {
    const n0 = await b.evaluate((m) => {
      const s = window.__game.buildMode.survival
      if (!window.__hurts) {
        window.__hurts = 0
        const hurt = s._hurtPlayer.bind(s)
        s._hurtPlayer = (...x) => { window.__hurts++; return hurt(...x) }
      }
      s.health = s.maxHealth
      s.dodge.missFor = m
      return { hurts: window.__hurts, missed: s.dodge.missed }
    }, missFor)
    await a.evaluate(() => { const n = window.__game.buildMode.survival.net; n.queueHurt([...n.players.keys()][0], 7) })
    await until(a, b, b, (n) => window.__hurts + window.__game.buildMode.survival.dodge.missed > n.hurts + n.missed, n0)
    return b.evaluate((n) => ({ hurts: window.__hurts - n.hurts, missed: window.__game.buildMode.survival.dodge.missed - n.missed }), n0)
  }
  expect(await bite(1e6)).toEqual({ hurts: 0, missed: expect.any(Number) })
  // (The shoved zombie may bite as well.)
  const real = await bite(0)
  expect(real.hurts).toBeGreaterThan(0)
  expect(real.missed).toBe(0)
})

test('All-around Sound: behind is duller and softer, above brighter, far off quieter', () => {
  const ears = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1 }
  const at = (x, y, z, fade = true) => shade(heard(new Spot(0, x, y, z), ears), fade)
  const front = at(0, 0, -4)
  const back = at(0, 0, 4)
  const up = at(0, 5, -0.5)
  expect(front.cut).toBeGreaterThan(19000)
  expect(back.cut).toBeLessThan(3000)
  expect(back.gain).toBeLessThan(front.gain)
  expect(up.db).toBeGreaterThan(4)
  expect(front.db).toBe(0)
  expect(at(0, 0, -30).gain).toBeLessThan(0.6)
  expect(at(0, 0, -300).gain).toBeGreaterThan(0.4)
  expect(at(0, 0, -30, false).gain).toBe(1)
  // Still works as the old left/right number.
  const s = new Spot(-0.5, 1, 2, 3)
  expect(Math.max(-1, s)).toBe(-0.5)
  expect(s < 0).toBe(true)
})

// The real thing, rendered: what each ear gets from a sound around you.
// About 1 page in 100, the browser's own 3D sound never gets going (a bare
// panner does it too, with nothing of ours) and that page stays stuck. So: a
// page where a bare one works; what the game's code does there is all checked.
async function pageWith3dSound(browser) {
  for (let i = 0; i < 5; i++) {
    const page = await (await browser.newContext()).newPage()
    await page.goto('about:blank')
    const works = await page.evaluate(() => {
      const ctx = new OfflineAudioContext(2, 4410, 44100)
      const p = ctx.createPanner()
      p.panningModel = 'HRTF'
      const n = ctx.createBufferSource()
      n.buffer = ctx.createBuffer(1, 4410, 44100)
      n.connect(p).connect(ctx.destination)
      n.start()
      return Promise.race([ctx.startRendering().then(() => true), new Promise((res) => setTimeout(() => res(false), 10000))])
    })
    if (works) return page
    await page.context().close()
  }
  throw new Error("The browser's own 3D sound didn't start on 5 pages")
}

test('All-around Sound: the ears really hear left, right, front and behind', async ({ browser }) => {
  const page = await pageWith3dSound(browser)
  const src = readFileSync(new URL('../src/game/AllAroundSound.js', import.meta.url), 'utf8')
  await page.addScriptTag({ type: 'module', content: `${src}\nwindow.__aas = { Spot, placeSound, hearFrom, allAround }` })
  await page.waitForFunction(() => window.__aas)
  const r = await page.evaluate(async () => {
    const { Spot, placeSound, hearFrom, allAround } = window.__aas
    // A camera at (10, 5, 10) looking along -z.
    const cam = { position: { x: 10, y: 5, z: 10 }, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 5, 10, 1] } }
    const play = async (x, y, z, plain) => {
      const ctx = new OfflineAudioContext(2, 44100, 44100)
      hearFrom(ctx, cam, 1)
      const buf = ctx.createBuffer(1, 44100, 44100)
      const d = buf.getChannelData(0)
      let seed = 7
      for (let i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = seed / 1073741823 - 1 }
      const n = ctx.createBufferSource()
      n.buffer = buf
      n.connect(placeSound(ctx, ctx.destination, plain ?? new Spot(0, 10 + x, 5 + y, 10 + z), false))
      n.start()
      const out = await ctx.startRendering()
      const rms = (c, hp) => { let s = 0; let last = 0; const a = out.getChannelData(c); for (let i = 22050; i < 44100; i++) { const v = hp ? a[i] - last : a[i]; last = a[i]; s += v * v } return Math.sqrt(s / 22050) }
      return { l: rms(0), r: rms(1), bright: (rms(0, true) + rms(1, true)) / (rms(0) + rms(1)) }
    }
    const out = { left: await play(-5, 0, 0), right: await play(5, 0, 0), front: await play(0, 0, -5), behind: await play(0, 0, 5), live: allAround.live }
    allAround.set(false)
    out.offLive = allAround.live
    out.off = await play(0, 0, 0, new Spot(1, 15, 5, 10))
    out.offAdded = allAround.live - out.offLive
    return out
  })
  const j = JSON.stringify(r)
  expect(r.left.l, j).toBeGreaterThan(r.left.r * 1.5)
  expect(r.right.r, j).toBeGreaterThan(r.right.l * 1.5)
  expect(r.front.l / r.front.r, j).toBeCloseTo(1, 0)
  expect(r.front.bright, j).toBeGreaterThan(r.behind.bright * 1.5)
  expect(r.front.l + r.front.r, j).toBeGreaterThan(r.behind.l + r.behind.r)
  expect(r.live, j).toBe(4)
  // Off: plain left and right.
  expect(r.offAdded, j).toBe(0)
  expect(r.off.r, j).toBeGreaterThan(0.1)
  expect(r.off.l, j).toBeLessThan(0.01)
})

test('All-around Sound in the game: a moan sits at the zombie, my ears turn, and the settings switch it off', async ({ page }) => {
  await startPlay(page)
  const r = await page.evaluate(() => {
    const g = window.__game
    const s = g.buildMode.survival
    const ae = window.__audioEngine
    ae.init()
    const made = []
    const real = ae.ctx.createPanner.bind(ae.ctx)
    ae.ctx.createPanner = () => { const p = real(); made.push(p); return p }
    const { cx, cz, H } = window.__p
    const z = window.__zombie(7401, -4, 0) // behind me
    s.bm.camera.updateMatrixWorld()
    window.__step(1)
    const out = {}
    const moan = () => { made.length = 0; const p = s._panTo(z.x, z.z, z.y + 1.5); ae.playZombieMoan(1, p); return made.length }
    out.on = moan() > 0
    const p = made[0]
    out.at = [p.positionX.value - cx, p.positionY.value - H, p.positionZ.value - cz].map((n) => +n.toFixed(1))
    out.zombie = [z.x - cx, z.y + 1.5 - H, z.z - cz].map((n) => +n.toFixed(1))
    const l = ae.ctx.listener
    out.face = [l.forwardX.value, l.forwardZ.value].map((n) => Math.round(n) + 0)
    // Turn round to look at it: my ears turn too.
    s.bm._yaw = Math.PI / 2
    window.__step(2)
    s.bm.camera.updateMatrixWorld()
    window.__step(1)
    out.turned = [l.forwardX.value, l.forwardZ.value].map((n) => Math.round(n) + 0)
    // The real switches in Settings > Audio.
    const flip = (id, v) => { const el = document.getElementById(id); el.checked = v; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')) }
    flip('ms-all-around-sound', false)
    out.off = moan()
    flip('ms-all-around-sound', true)
    flip('ms-mono-audio', true)
    out.mono = moan()
    flip('ms-mono-audio', false)
    out.onAgain = moan() > 0
    ae.positionalAudioEnabled = false
    out.noPlace = moan()
    ae.positionalAudioEnabled = true
    // Never more than 10 at once.
    for (let i = 0; i < 30; i++) ae.playZombieMoan(1, s._panTo(z.x, z.z, z.y))
    made.length = 0
    ae.playZombieMoan(1, s._panTo(z.x, z.z, z.y))
    out.capped = made.length
    window.__clearZ()
    return out
  })
  const j = JSON.stringify(r)
  expect(r.on, j).toBe(true)
  expect(r.at, j).toEqual(r.zombie)
  expect(r.face, j).toEqual([1, 0])
  expect(r.turned, j).toEqual([-1, 0])
  expect([r.off, r.mono, r.onAgain, r.noPlace, r.capped], j).toEqual([0, 0, true, 0, 0])
})

// Shaders prepared in the middle of a fight freeze a slow computer. The
// first shot used to bring a light (everything in your hands prepared again)
// and every gun had a shader of its own.
test('Stutter Hunt: a first shot, a gun swap, a first kill and third person prepare nothing new', async ({ page }) => {
  test.setTimeout(240000)
  await page.setViewportSize({ width: 320, height: 180 })
  await startPlay(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    g._tick = () => {}
    g.__testNoDraw = false
    await g.weapons.ready
    const progs = () => new Set(g.renderer.info.programs.map((p) => p.cacheKey))
    const draw = async (n) => { for (let i = 0; i < n; i++) { window.__step(1, 1 / 30); bm.render(); await new Promise((q) => setTimeout(q, 0)) } }
    await draw(8)
    await new Promise((q) => setTimeout(q, 1500))
    await draw(3)
    const out = {}
    const once = async (name, fn, n = 3) => { const was = progs(); fn(); await draw(n); out[name] = [...progs()].filter((k) => !was.has(k)).length }
    await once('shot', () => { s.mag = 10; bm.tryMode.fire() })
    for (const id of ['shotgun', 'pistol', 'awp']) await once(id, () => s._pickWeapon(id))
    await once('kill', () => { const z = window.__zombie(7501, 3, 0, 50); s.damageZombie(z, 500, { x: 1, y: 0, z: 0 }) }, 5)
    await once('thirdPerson', () => bm.tryMode.cycleView())
    out.lights = 0
    bm.tryMode._gunScene.traverse((o) => { if (o.isPointLight) out.lights++ })
    // Blocks found by kind: the same as looking through every one.
    const { cx, cz, H } = window.__p
    s._putBlock(cx + 1, H + 3, cz, 'zombiespawner')
    s._putBlock(cx - 17, H + 3, cz - 2, 'zombiespawner')
    const slow = []
    bm._blocks.forEachCell((x, y, z, t) => { if (t === 'zombiespawner') slow.push([x, y, z]) })
    out.found = JSON.stringify(bm._blocks.find('zombiespawner')) === JSON.stringify(slow) && slow.length >= 2
    out.none = bm._blocks.find('no such block').length
    return out
  })
  expect(r).toEqual({ shot: 0, shotgun: 0, pistol: 0, awp: 0, kill: 0, thirdPerson: 0, lights: 1, found: true, none: 0 })
})
