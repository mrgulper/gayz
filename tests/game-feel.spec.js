// How the game feels to play: guns that move, zombies that feel hits,
// climbing and vaulting (2026-12-24, twenty-fourth idea list #1-#3).
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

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
    // Clear of the camp: zombies can't step in there, however high up.
    let cx = Math.floor(tm.pos.x)
    const cz = Math.floor(tm.pos.z)
    const nearCamp = () => { for (let x = cx - 5; x <= cx + 27; x++) for (let z = cz - 4; z <= cz + 4; z++) if (s._campSafe(x, z, 1)) return true; return false }
    while (nearCamp()) cx += 4
    const H = Math.min(200, Math.floor(tm.pos.y) + 40)
    for (let x = cx - 4; x <= cx + 26; x++) for (let z = cz - 3; z <= cz + 3; z++) s._putBlock(x, H - 1, z, 'stone')
    Object.assign(window, { __p: { cx, cz, H } })
    window.__stand = (x = cx + 0.5, y = H, z = cz + 0.5) => {
      bm._keys.clear()
      bm._yaw = -Math.PI / 2 // facing +x
      bm._pitch = 0
      tm.pos.set(x, y, z)
      tm.vel.set(0, 0, 0)
    }
    window.__step = (n, dt = 1 / 30) => {
      for (let i = 0; i < n; i++) { s.health = s.maxHealth; bm.update(dt) }
    }
    window.__stand()
    window.__step(5)
  })
}

test('Living Guns: the gun moves on a reload, a swap and a turn, and settles back', async ({ page }) => {
  await startPlay(page)
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const bm = s.bm
    const tm = bm.tryMode
    const step = window.__step
    const at = () => ({ y: tm._gun.position.y, rx: tm._gun.rotation.x, ry: tm._gun.rotation.y, rz: tm._gun.rotation.z })
    step(40)
    const out = { rest: at(), mag0: s.mag }
    // Reload.
    s.mag = 5
    s.reload()
    const total = s._reloadLeft
    out.tilt = 0
    out.handDown = 0
    out.magSeen = false
    let guard = 0
    while (s._reloadLeft > 0 && guard++ < 200) {
      step(1)
      out.tilt = Math.max(out.tilt, tm._gun.rotation.z - out.rest.rz)
      const hand = tm._arms?.children[3]
      if (hand) {
        out.handDown = Math.max(out.handDown, hand.userData.home.y - hand.position.y)
        out.magSeen ||= !!hand.userData.mag?.visible
      }
    }
    out.arms = !!tm._arms
    out.reloadS = guard / 30
    out.total = total
    out.magFull = s.mag === s.magSize()
    step(40)
    out.after = at()
    out.magHidden = !tm._arms?.children[3].userData.mag?.visible
    // Swap: the new gun starts low and comes up.
    s._equipWeapon('pistol')
    step(1)
    const low = tm._gun.position.y
    step(40)
    out.raised = tm._gun.position.y - low
    // Turn: it lags, then settles. With View Bobbing off it doesn't.
    const turn = () => {
      let most = 0
      for (let i = 0; i < 6; i++) {
        bm._yaw += 0.12
        step(1)
        most = Math.max(most, Math.abs(tm._gun.rotation.y))
      }
      step(40)
      return most
    }
    out.lag = turn()
    out.settled = Math.abs(tm._gun.rotation.y)
    window.__game.settings.viewBobbing = false
    out.lagOff = turn()
    window.__game.settings.viewBobbing = true
    // It can shoot while it's still coming up.
    s._equipWeapon('rifle')
    out.shoots = s.tryFire()
    return out
  })
  const j = JSON.stringify(r)
  expect(r.tilt, j).toBeGreaterThan(0.2)
  if (r.arms) {
    expect(r.handDown, j).toBeGreaterThan(0.2)
    expect(r.magSeen, j).toBe(true)
    expect(r.magHidden, j).toBe(true)
  }
  expect(Math.abs(r.reloadS - r.total), j).toBeLessThan(0.1)
  expect(r.magFull, j).toBe(true)
  for (const k of ['y', 'rx', 'ry', 'rz']) expect(Math.abs(r.after[k] - r.rest[k]), `${k} ${j}`).toBeLessThan(0.01)
  expect(r.raised, j).toBeGreaterThan(0.15)
  expect(r.lag, j).toBeGreaterThan(0.015)
  expect(r.settled, j).toBeLessThan(0.005)
  expect(r.lagOff, j).toBeLessThan(0.002)
  expect(r.shoots, j).toBe(true)
})

test('Zombies feel hits: the part that was hit swings, a big hit stumbles, it stands straight again', async ({ page }) => {
  await startPlay(page)
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const { cx, cz, H } = window.__p
    const B = s.B
    const dir = { x: 1, y: 0, z: 0 } // flying +x
    const make = (id, hp = 1000, boss = false) => {
      window.__clearZ()
      const z = s._makeZombie(id, cx + 6.5, H, cz + 0.5, hp, boss, null)
      if (!s.zombies.includes(z)) s.zombies.push(z)
      z.group.rotation.y = -Math.PI / 2 // facing me (-x)
      return z
    }
    // up: 0 feet .. 1 head; side: along its shoulders (its armR is +).
    const at = (z, up, side) => {
      const yaw = z.group.rotation.y
      return { x: (z.x + Math.cos(yaw) * side * 0.3) * B, y: (z.y + up * 2) * B, z: (z.z - Math.sin(yaw) * side * 0.3) * B }
    }
    const out = {}
    const hit = (name, up, side, amount = 100) => {
      const z = make(8000 + Object.keys(out).length, 1000)
      s.damageZombie(z, amount, dir, null, at(z, up, side))
      const part = z.react.last.part
      let most = {}
      for (let i = 0; i < 90; i++) {
        s.react.update(1 / 60)
        for (const [k, v] of Object.entries(z.react?.a || {})) most[k] = Math.max(most[k] || 0, Math.abs(v))
      }
      out[name] = { part, most, done: !z.react, stumble: z.stumble > 0, tilt: Math.abs(z.group.rotation.x) + Math.abs(z.group.rotation.z), twist: z.body.rotation.y, order: z.group.rotation.order }
      return z
    }
    hit('head', 0.9, 0)
    hit('armR', 0.6, 0.9)
    hit('armL', 0.6, -0.9)
    hit('leg', 0.2, 0.5)
    hit('body', 0.6, 0)
    // It leans the way the shot flew (+x): its head ends up further +x.
    const lean = make(8100)
    s.damageZombie(lean, 100, dir, null, at(lean, 0.6, 0))
    for (let i = 0; i < 5; i++) s.react.update(1 / 60)
    lean.group.updateMatrixWorld(true)
    const e = lean.group.matrixWorld.elements // the up axis is column 2
    out.leansAway = e[4] > 0.01
    // A big hit: it hardly walks and doesn't bite for a moment.
    const big = make(8200)
    s.damageZombie(big, 450, dir, null, at(big, 0.6, 0))
    out.stumbles = big.stumble > 0
    big.x = window.__p.cx + 1.2
    big.attackCd = 0
    const hp = (s.health = s.maxHealth)
    s._updateZombie(big, 1 / 30, { x: cx + 0.5, y: H, z: cz + 0.5 }, 2)
    out.noBite = s.health === hp
    big.stumble = 0
    s.damageZombie(big, 450, dir, null, at(big, 0.6, 0))
    out.rests = !(big.stumble > 0)
    const boss = make(8300, 1000, true)
    s.damageZombie(boss, 600, dir, null, null)
    out.bossStumbles = boss.stumble > 0
    // Many quick hits never bend it further than the limit; then it dies.
    const many = make(8400)
    let far = 0
    for (let i = 0; i < 40; i++) {
      s.damageZombie(many, 20, dir, null, at(many, 0.6, 0.9))
      s.react.update(1 / 30)
      far = Math.max(far, Math.abs(many.react.a.armR))
    }
    out.far = far
    s.damageZombie(many, 5000, dir, null, at(many, 0.6, 0.9))
    out.dead = !s.zombies.includes(many) && !many.react
    // The real way in: a shot from my gun tells it where it was struck.
    window.__stand()
    window.__step(3)
    const shot = make(8500)
    let where = null
    const real = s.react.hit.bind(s.react)
    s.react.hit = (z, a, d, p) => { where = p; return real(z, a, d, p) }
    shot.x = cx + 5.5
    s.bm.camera.updateMatrixWorld(true)
    s.shoot()
    delete s.react.hit
    out.struck = where ? { dx: where.x / B - (cx + 5.5), h: where.y / B - H } : null
    return out
  })
  const j = JSON.stringify(r)
  expect(r.head.part, j).toBe('head')
  expect(r.head.most.head, j).toBeGreaterThan(0.15)
  expect(r.armR.part, j).toBe('armR')
  expect(r.armR.most.armR, j).toBeGreaterThan(r.armR.most.armL + 0.2)
  expect(r.armL.part, j).toBe('armL')
  expect(r.armL.most.armL, j).toBeGreaterThan(r.armL.most.armR + 0.2)
  expect(r.leg.part, j).toBe('legR')
  expect(r.leg.most.legR, j).toBeGreaterThan(0.15)
  expect(r.body.part, j).toBe('body')
  for (const k of ['head', 'armR', 'armL', 'leg', 'body']) {
    expect(r[k].done, `${k} ${j}`).toBe(true)
    expect(r[k].stumble, `${k} ${j}`).toBe(false)
    expect(r[k].tilt, `${k} ${j}`).toBeLessThan(1e-6)
    expect(Math.abs(r[k].twist), `${k} ${j}`).toBeLessThan(1e-6)
    expect(r[k].order, `${k} ${j}`).toBe('XYZ')
  }
  expect(r.leansAway, j).toBe(true)
  expect(r.stumbles, j).toBe(true)
  expect(r.noBite, j).toBe(true)
  expect(r.rests, j).toBe(true)
  expect(r.bossStumbles, j).toBe(false)
  expect(r.far, j).toBeLessThanOrEqual(1.2)
  expect(r.dead, j).toBe(true)
  expect(r.struck, j).not.toBeNull()
  expect(Math.abs(r.struck.dx), j).toBeLessThan(0.6)
})

test('Climb and Vault: up a 2-block wall, not a 3-block one, over a low one at full speed', async ({ page }) => {
  await startPlay(page)
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const bm = s.bm
    const tm = bm.tryMode
    const { cx, cz, H } = window.__p
    const step = window.__step
    const wall = (h, type = 'stone') => {
      for (let z = cz - 3; z <= cz + 3; z++) for (let y = 0; y < 4; y++) for (let x = 6; x <= 8; x++) {
        if (bm.getBlockAt(cx + x, H + y, z)) bm.removeBlock(cx + x, H + y, z)
        if (y < h) s._putBlock(cx + x, H + y, z, type)
      }
    }
    // Walk at the wall, jumping once there. -> how high I end up.
    const go = ({ keys = ['KeyW'], jump = true, n = 60 } = {}) => {
      window.__stand(cx + 4.5)
      step(3)
      for (const k of keys) bm._keys.add(k)
      step(14)
      if (jump) bm._keys.add('Space')
      step(3)
      bm._keys.delete('Space')
      let top = 0
      for (let i = 0; i < n; i++) {
        step(1)
        top = Math.max(top, tm.pos.y - H)
        if (tm.onGround && tm.pos.y > H + 0.5) break
      }
      bm._keys.clear()
      step(4)
      return { up: Math.round((tm.pos.y - H) * 100) / 100, top }
    }
    const out = { here: s.climb.climbsHere() }
    wall(2)
    out.two = go()
    out.links = s.climb.up.size
    out.noJump = go({ jump: false })
    out.crouch = go({ keys: ['KeyW', 'KeyC'] })
    // A zombie comes up the same way.
    out.again = go()
    const z = s._makeZombie(9001, cx + 1.5, H, cz + 0.5, 1e6, false, null)
    if (!s.zombies.includes(z)) s.zombies.push(z)
    tm.pos.set(cx + 7.5, H + 2, cz + 0.5)
    tm.vel.set(0, 0, 0)
    s._flowAt = -99
    let t = 0
    while (t < 400 && z.y < H + 1.9) { step(1); t++ }
    out.zombieUp = z.y - H
    out.zombieS = t / 30
    window.__clearZ()
    // Without the climb it can't.
    s.climb.clear()
    wall(3)
    out.three = go()
    wall(2, 'leaves')
    out.leaves = go()
    wall(2)
    s.party = {}
    out.offInParty = s.climb.climbsHere()
    s.party = null
    // Vault: a 1-block wall while running, no Jump.
    wall(1)
    window.__stand(cx - 2.5)
    step(3)
    bm._keys.add('KeyW')
    bm._keys.add('ShiftLeft')
    const v0 = s.climb.vaults
    let slowest = 99
    let t0 = 0
    for (let i = 0; i < 90 && tm.pos.x < cx + 12; i++) {
      const x = tm.pos.x
      step(1)
      if (x > cx + 1) slowest = Math.min(slowest, (tm.pos.x - x) * 30)
      t0++
    }
    out.vaults = s.climb.vaults - v0
    out.past = tm.pos.x - cx
    out.vaultS = t0 / 30
    bm._keys.clear()
    // Walking into it doesn't.
    window.__stand(cx + 3.5)
    step(3)
    const v1 = s.climb.vaults
    bm._keys.add('KeyW')
    step(40)
    out.walkVaults = s.climb.vaults - v1
    out.walkUp = tm.pos.y - H
    bm._keys.clear()
    // Teleported in the middle of a climb: you stay where you were sent.
    wall(2)
    window.__stand(cx + 4.5)
    step(3)
    bm._keys.add('KeyW')
    step(14)
    bm._keys.add('Space')
    for (let i = 0; i < 40 && !s.climb.moving; i++) step(1)
    out.midClimb = s.climb.moving
    bm._keys.clear()
    tm.pos.set(cx - 1.5, H, cz + 0.5)
    step(5)
    out.sentTo = tm.pos.x - cx
    out.letGo = !s.climb.moving
    // Never left inside a block.
    out.stuck = tm._hits(tm.pos.x, tm.pos.y, tm.pos.z)
    return out
  })
  const j = JSON.stringify(r)
  expect(r.here, j).toBe(true)
  expect(r.two.up, j).toBe(2)
  expect(r.links, j).toBeGreaterThan(0)
  expect(r.noJump.up, j).toBe(0)
  expect(r.crouch.up, j).toBe(0)
  expect(r.again.up, j).toBe(2)
  expect(r.zombieUp, j).toBeGreaterThan(1.9)
  expect(r.three.up, j).toBe(0)
  expect(r.leaves.up, j).toBe(0)
  expect(r.offInParty, j).toBe(false)
  expect(r.vaults, j).toBe(1)
  expect(r.past, j).toBeGreaterThan(11)
  expect(r.walkVaults, j).toBe(0)
  expect(r.walkUp, j).toBe(0)
  expect(r.midClimb, j).toBe(true)
  expect(r.sentTo, j).toBeCloseTo(-1.5, 1)
  expect(r.letGo, j).toBe(true)
  expect(r.stuck, j).toBe(false)
})

test('On a phone stick you climb and vault too, and in Spectate the gun still reloads', async ({ page }) => {
  await startPlay(page)
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const bm = s.bm
    const tm = bm.tryMode
    const { cx, cz, H } = window.__p
    const step = window.__step
    for (let z = cz - 3; z <= cz + 3; z++) for (const x of [6, 7, 8]) for (const y of [0, 1]) s._putBlock(cx + x, H + y, z, 'stone')
    for (let z = cz - 3; z <= cz + 3; z++) s._putBlock(cx + 2, H, z, 'stone')
    const out = {}
    // The stick all the way forward (a run): over the low wall, up to the high one.
    window.__stand(cx - 2.5)
    step(3)
    bm._touchMove = { x: 0, y: 1, run: true }
    step(40)
    out.vaults = s.climb.vaults
    out.x = tm.pos.x - cx
    bm._keys.add('Space')
    step(3)
    bm._keys.delete('Space')
    for (let i = 0; i < 60 && !(tm.onGround && tm.pos.y > H + 1.5); i++) step(1)
    bm._touchMove = null
    step(3)
    out.up = tm.pos.y - H
    out.climbs = s.climb.climbs
    // Spectating: reload from up there; no climbing.
    bm.spectate.enter()
    step(5)
    out.spectating = !!bm.spectate.active
    const rest = tm._gun.rotation.z
    s.mag = 2
    s.reload()
    out.tilt = 0
    for (let i = 0; i < 25; i++) { step(1); out.tilt = Math.max(out.tilt, tm._gun.rotation.z - rest) }
    out.moving = s.climb.moving
    return out
  })
  const j = JSON.stringify(r)
  expect(r.vaults, j).toBeGreaterThan(0)
  expect(r.climbs, j).toBeGreaterThan(0)
  expect(r.up, j).toBeCloseTo(2, 1)
  expect(r.spectating, j).toBe(true)
  expect(r.tilt, j).toBeGreaterThan(0.2)
  expect(r.moving, j).toBe(false)
})
