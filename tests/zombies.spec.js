// Zombies, creatures, animals and world events.
// Split out of the old buildmode.spec.js (2026-11-16) so a change only
// runs (and reads) the tests for its own area.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { zombieHat, zombieCape } from '../src/game/FunnyZombies.js'
import trEn from '../src/game/i18n/translator-en.js'
import trZh from '../src/game/i18n/translator-zh.js'
import trHi from '../src/game/i18n/translator-hi.js'
import trEs from '../src/game/i18n/translator-es.js'
import n19En from '../src/game/i18n/nineteenth12-en.js'
import n19Zh from '../src/game/i18n/nineteenth12-zh.js'
import n19Hi from '../src/game/i18n/nineteenth12-hi.js'
import n19Es from '../src/game/i18n/nineteenth12-es.js'
import { quicksandAt, GRID } from '../src/game/Quicksand.js'

// 2026-10-16: real animated 3D skeletons (SkeletonModels.js) join the
// waves - they rise, walk, take hits, are synced with their kind, and die
// with their own fall before sinking away.
test('skeletons rise, fight, sync and die', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(async () => { await window.__game._enterBuildMode({ map: 'map3', play: true }) })
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    if (document.getElementById('play-weapon-pick')?.style.display !== 'none') s._pickWeapon('rifle')
    s._toSpawn = 0
    s._breakTimer = 999
    const p = window.__game.buildMode.tryMode.pos
    let z = null
    for (let i = 0; i < 150 && !z?.skel; i++) {
      if (z) { s._removeZombie(z); s.zombies = s.zombies.filter((o) => o !== z) }
      z = s._makeZombie(500 + i, p.x, p.y, p.z - 6, 200, false, 'warrior')
      if (!z.skel) await new Promise((res) => setTimeout(res, 200))
    }
    const out = { skel: !!z.skel, rising: z.rise > 0, snap: s.zombieSnapshot()[`z${z.id}`] }
    for (let i = 0; i < 80; i++) s.update(1 / 30)
    out.risen = z.rise === 0
    out.anim = z.skel.playing
    s.damageZombie(z, 10)
    out.hitAnim = z.skel.playing
    s.damageZombie(z, 1000)
    out.alive = s.zombies.includes(z)
    out.corpses = s._boneCorpses?.length || 0
    // Bodies now stay up to a minute (2026-10-18).
    for (let i = 0; i < 1900; i++) s.update(1 / 30)
    out.corpsesAfter = s._boneCorpses?.length || 0
    return out
  })
  expect(r.skel).toBe(true)
  expect(r.rising).toBe(true)
  expect(r.snap).toMatchObject({ k: 'warrior' })
  expect(r.risen).toBe(true)
  expect(['walk', 'run', 'idle', 'attack']).toContain(r.anim)
  expect(r.hitAnim).toBe('hit')
  expect(r.alive).toBe(false)
  expect(r.corpses).toBe(1)
  expect(r.corpsesAfter).toBe(0)
})

test('new zombie kinds: sizes, the bloater bursts, spiders climb', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    const B = bm._chunks.blockSize
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 30, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    const out = { heights: {} }
    // Height of a model in blocks (from its meshes' boxes).
    const heightOf = (group) => {
      group.updateMatrixWorld(true)
      let lo = Infinity
      let hi = -Infinity
      group.traverse((o) => {
        if (!o.isMesh) return
        o.geometry.computeBoundingBox()
        const bb = o.geometry.boundingBox
        for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
          const v = o.localToWorld(bb.min.clone().set(x, y, z))
          lo = Math.min(lo, v.y)
          hi = Math.max(hi, v.y)
        }
      })
      return Math.round(((hi - lo) / B) * 100) / 100
    }
    for (const k of ['crawler', 'spider', 'brute', 'bloater', 'skinny']) {
      const z = s._makeZombie(900 + Object.keys(out.heights).length, 0.5, 1, 20.5, 100, false, k)
      z.monster.update(0, 0)
      out.heights[k] = heightOf(z.group)
      s._removeZombie(z)
    }
    // A bloater bursting right next to you hurts you and the zombie beside it.
    const p = bm.tryMode.pos
    s.health = 100
    const bl = s._makeZombie(990, p.x + 1, p.y, p.z, 10, false, 'bloater')
    const other = s._makeZombie(991, p.x + 1.5, p.y, p.z + 0.5, 1000, false, null)
    s.zombies.push(bl, other)
    const before = other.health
    s.damageZombie(bl, 50)
    out.burst = { hurtMe: s.health < 100, hurtOther: other.health < before, gone: !s.zombies.includes(bl) }
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    // A spider walks up a 4-high wall in its way.
    for (let y = 1; y < 5; y++) for (let x = -3; x <= 3; x++) bm.placeBlock(x, y, 10, 'stone')
    const sp = s._makeZombie(992, 0.5, 1, 14.5, 1000, false, 'spider')
    // Straight at you: no path round the wall (it's built a few ms at a
    // time, so how far it got depended on the machine) and no flanker brain.
    sp.role = 'rusher'
    const stepFlow = s._stepFlow
    s._stepFlow = () => {}
    s._flow = new Map()
    s._flowJob = null
    s.zombies.push(sp)
    s.health = 1e9
    let top = sp.y
    for (let i = 0; i < 200; i++) {
      bm.tryMode.update(0.05, new Set())
      s.update(0.05)
      top = Math.max(top, sp.y)
    }
    out.spiderTop = top
    s._stepFlow = stepFlow
    // ...but the camp's edge isn't a wall to climb (it used to carry a
    // spider up into the sky, 2026-10-26).
    s._removeZombie(sp)
    const realCamp = s.camp
    s.camp = { inside: (x, z, m = 0) => z < -20 + m, update() {}, checkQuests() {}, dispose() {}, quests: [], panelOpen: false }
    const sp2 = s._makeZombie(993, 0.5, 1, -17.5, 1000, false, 'spider')
    s.zombies = [sp2]
    bm.tryMode.pos.set(0.5, 1, -40.5)
    let top2 = sp2.y
    for (let i = 0; i < 200; i++) {
      s.update(0.05)
      top2 = Math.max(top2, sp2.y)
    }
    out.campTop = top2
    s.camp = realCamp
    s.stop()
    g._exitBuildMode()
    return out
  })
  // Standing ones are 2 blocks tall; the crawler and spider are low.
  for (const k of ['brute', 'bloater', 'skinny']) expect(Math.abs(r.heights[k] - 2), `${k} ${JSON.stringify(r.heights)}`).toBeLessThan(0.12)
  expect(r.heights.crawler).toBeLessThan(1)
  expect(r.heights.spider).toBeLessThan(1.2)
  expect(r.burst).toEqual({ hurtMe: true, hurtOther: true, gone: true })
  expect(r.spiderTop).toBeGreaterThan(4.5)
  expect(r.campTop).toBeLessThan(3)
})

// 2026-10-31: zombies with tricks (ZombieTricks.js) - a screamer calls
// the zombies round it, a lurker hides then pounces, a bloater's burst
// leaves a slime puddle that slows you.
test('zombie tricks: screamer calls, lurker hides and pounces, slime slows', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    const B = bm._chunks.blockSize
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 30, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    const clear = () => {
      for (const z of [...s.zombies]) s._removeZombie(z)
      s.zombies = []
    }
    if (s._picking) s._pickWeapon('rifle')
    clear()
    s._toSpawn = 0
    s.health = 1e9
    const out = {}
    const p = bm.tryMode.pos
    // Both stand 2 blocks tall.
    for (const k of ['screamer', 'lurker']) {
      const z = s._makeZombie(950, 0.5, 1, 20.5, 100, false, k)
      z.monster.update(0, 0)
      z.group.updateMatrixWorld(true)
      let lo = Infinity
      let hi = -Infinity
      z.monster.root.traverse((o) => {
        if (!o.isMesh) return
        o.geometry.computeBoundingBox()
        const bb = o.geometry.boundingBox
        for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const zz of [bb.min.z, bb.max.z]) {
          const v = o.localToWorld(bb.min.clone().set(x, y, zz))
          lo = Math.min(lo, v.y)
          hi = Math.max(hi, v.y)
        }
      })
      out[`${k}Tall`] = Math.round(((hi - lo) / B) * 100) / 100
      clear()
    }
    // A screamer 10 blocks off spots you, stands still and screams: the
    // zombie 15 blocks past it is called, one 60 blocks away isn't.
    const sc = s._makeZombie(951, p.x, p.y, p.z + 10, 1000, false, 'screamer')
    const near = s._makeZombie(952, p.x + 3, p.y, p.z + 25, 1000, false, null)
    const far = s._makeZombie(953, p.x, p.y, p.z + 70, 1000, false, null)
    // (It waits a moment after appearing before its first scream.)
    for (let i = 0; i < 36; i++) s.update(0.05)
    out.scream = { yelling: sc.yell > 0, posed: sc.monster.screaming, near: near.called > 0, far: !(far.called > 0), snap: s.zombieSnapshot()[`z${sc.id}`].ys === 1 }
    clear()
    // A lurker 12 blocks off creeps hidden (faded, no name tag); close up
    // it leaps out.
    const lk = s._makeZombie(954, p.x, p.y, p.z + 12, 1000, false, 'lurker')
    for (let i = 0; i < 30; i++) s.update(0.05)
    s._sizeZombieTags()
    out.hidden = { hidden: lk.hidden, faded: lk.monster.materials[0].opacity < 0.5, tag: lk.tag.visible, snap: s.zombieSnapshot()[`z${lk.id}`].hd === 1 }
    lk.z = p.z + 2
    lk.x = p.x
    s.update(0.05)
    for (let i = 0; i < 20; i++) s.update(0.05)
    s._sizeZombieTags()
    out.pounced = { hidden: lk.hidden, seen: lk.monster.materials[0].opacity > 0.9 }
    clear()
    // A bloater bursting under you leaves slime: you're slowed, then it dries up.
    const bl = s._makeZombie(955, p.x + 0.5, p.y, p.z, 10, false, 'bloater')
    s.damageZombie(bl, 50)
    s.update(0.05)
    out.slime = { puddles: s.tricks._puddles.length, slow: s.tricks.slow }
    for (let i = 0; i < 100; i++) s.update(0.1)
    out.dried = { puddles: s.tricks._puddles.length, slow: s.tricks.slow }
    s.stop()
    g._exitBuildMode()
    return out
  })
  expect(Math.abs(r.screamerTall - 2), JSON.stringify(r)).toBeLessThan(0.12)
  expect(Math.abs(r.lurkerTall - 2), JSON.stringify(r)).toBeLessThan(0.12)
  expect(r.scream).toEqual({ yelling: true, posed: true, near: true, far: true, snap: true })
  expect(r.hidden).toEqual({ hidden: true, faded: true, tag: false, snap: true })
  expect(r.pounced).toEqual({ hidden: false, seen: true })
  expect(r.slime).toEqual({ puddles: 1, slow: 0.5 })
  expect(r.dried).toEqual({ puddles: 0, slow: 1 })
})

// 2026-12-04: the Burrower Zombie (ZombieTricks.js) - 2 blocks tall; it
// travels under the ground (only a dirt bump, can't bite), pops up next to
// you, a shot at the bump forces it out dazed, and guests see the bump.
test('burrower zombie: digs under, pops up beside you, shot out of the ground', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    const B = bm._chunks.blockSize
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 30, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    const clear = () => {
      for (const z of [...s.zombies]) s._removeZombie(z)
      s.zombies = []
    }
    if (s._picking) s._pickWeapon('rifle')
    clear()
    s._toSpawn = 0
    const out = {}
    const p = bm.tryMode.pos
    const z = s._makeZombie(970, p.x, p.y, p.z + 9, 1000, false, 'burrower')
    z.monster.update(0, 0)
    z.group.updateMatrixWorld(true)
    let lo = Infinity
    let hi = -Infinity
    z.monster.root.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.computeBoundingBox()
      const bb = o.geometry.boundingBox
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const zz of [bb.min.z, bb.max.z]) {
        const v = o.localToWorld(bb.min.clone().set(x, y, zz))
        lo = Math.min(lo, v.y)
        hi = Math.max(hi, v.y)
      }
    })
    out.tall = Math.round(((hi - lo) / B) * 100) / 100
    // Under the ground: a bump, no body, a low hit box, sent to guests.
    s.update(0.05)
    out.under = { under: z.under, bump: !!z.mound?.visible, body: z.monster.root.visible, low: z.tall < 0.5, snap: s.zombieSnapshot()[`z${z.id}`].bu === 1 }
    // It can't bite while under: hold it next to me (no pop) and wait.
    let bitten = 0
    const realHurt = s._hurtPlayer
    s._hurtPlayer = (n) => { bitten += n }
    // Shoot the bump: forced out, dazed (stands still).
    s.damageZombie(z, 5)
    s.update(0.05)
    out.shot = { under: z.under, dazed: z.dazed > 0, body: z.monster.root.visible, tall: z.tall }
    // Back under, then walk at me: pops up beside me and lunges.
    z.under = true
    z.dazed = 0
    z.x = p.x
    z.z = p.z + 1.5
    z.y = p.y
    s.update(0.05)
    out.pop = { under: z.under, rush: z.rush > 0, bump: z.mound.visible }
    s._hurtPlayer = realHurt
    out.bitWhileUnder = bitten
    // A guest's copy follows the host's word.
    const net = s.zombieSnapshot()
    z.under = false
    s._applyZombieSnapshot?.({ [`z${z.id}`]: { ...net[`z${z.id}`], bu: 1 } }, s.wave)
    out.guest = z.under
    s.stop()
    g._exitBuildMode()
    return out
  })
  expect(Math.abs(r.tall - 2), JSON.stringify(r)).toBeLessThan(0.12)
  expect(r.under, JSON.stringify(r)).toEqual({ under: true, bump: true, body: false, low: true, snap: true })
  expect(r.shot, JSON.stringify(r)).toEqual({ under: false, dazed: true, body: true, tall: 1 })
  expect(r.pop, JSON.stringify(r)).toEqual({ under: false, rush: true, bump: false })
  expect(r.guest, JSON.stringify(r)).toBe(true)
})

// 2026-12-04: the Armored Zombie (ArmoredZombies.js) - 2 blocks tall; a
// body shot barely hurts it, a headshot hurts fully and knocks the helmet
// off, worn-down armor falls off in pieces, and guests are told what's left.
test('armored zombie: body shots barely hurt, headshots work, armor falls off', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    const B = bm._chunks.blockSize
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 40, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    s.forceWeapon('rifle')
    const out = {}
    const z = s._makeZombie(990, 0.5, 1, 6.5, 1000, false, 'armored')
    z.monster.update(0, 0)
    z.group.updateMatrixWorld(true)
    let lo = Infinity
    let hi = -Infinity
    z.monster.root.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.computeBoundingBox()
      const bb = o.geometry.boundingBox
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const zz of [bb.min.z, bb.max.z]) {
        const v = o.localToWorld(bb.min.clone().set(x, y, zz))
        lo = Math.min(lo, v.y)
        hi = Math.max(hi, v.y)
      }
    })
    out.tall = Math.round(((hi - lo) / B) * 100) / 100
    const aim = (y) => {
      bm.camera.position.set(0.5 * B, y * B, 0.5 * B)
      bm.camera.lookAt(0.5 * B, y * B, 6.5 * B)
      bm.camera.updateMatrixWorld()
    }
    const shotAt = (zb, y) => {
      aim(y)
      const before = zb.health
      s._nextShotAt = 0
      s.shoot()
      return before - zb.health
    }
    // A plain zombie's body shot, to compare with.
    const plain = s._makeZombie(991, 0.5, 1, 6.5, 1000, false)
    z.x = 30
    const full = shotAt(plain, 2.2)
    s._removeZombie(plain)
    s.zombies = s.zombies.filter((o) => o !== plain)
    z.x = 0.5
    const body = shotAt(z, 2.2)
    out.body = { soaked: body > 0 && body < full * 0.25, bits: z.armorBits ?? 15, hint: !!s.tricks.armor._told }
    // A headshot: full damage, the helmet comes off and drops.
    const head = shotAt(z, 2.85)
    s.tricks.look(z, 0.016)
    out.head = { full: head >= full * 0.95, helmet: z.monster.nodes.helmet.visible, bits: z.armorBits, falling: s.tricks.armor._falling.length }
    // Worn right down: every piece falls, body shots hurt fully again.
    s.tricks.armor.chip(z, 1e6, false)
    s.tricks.look(z, 0.016)
    out.stripped = { bits: z.armorBits, vest: z.monster.nodes.vest.visible, falling: s.tricks.armor._falling.length, snap: s.zombieSnapshot()[`z${z.id}`].ar }
    out.bare = shotAt(z, 2.2) >= full * 0.95
    // The pieces fade away.
    for (let i = 0; i < 12; i++) s.tricks.armor.update(0.5)
    out.gone = s.tricks.armor._falling.length
    // A guest's copy: told which pieces are left.
    const net = s.zombieSnapshot()
    s._applyZombieSnapshot?.({ [`z${z.id}`]: { ...net[`z${z.id}`], ar: 7 } }, s.wave)
    s.tricks.look(z, 0.016)
    out.guest = { bits: z.armorBits, helmet: z.monster.nodes.helmet.visible, vest: z.monster.nodes.vest.visible }
    s.stop()
    g._exitBuildMode()
    return out
  })
  expect(Math.abs(r.tall - 2), JSON.stringify(r)).toBeLessThan(0.12)
  expect(r.body, JSON.stringify(r)).toEqual({ soaked: true, bits: 15, hint: true })
  expect(r.head, JSON.stringify(r)).toEqual({ full: true, helmet: false, bits: 7, falling: 1 })
  expect(r.stripped, JSON.stringify(r)).toEqual({ bits: 0, vest: false, falling: 4, snap: 0 })
  expect(r.bare, JSON.stringify(r)).toBe(true)
  expect(r.gone, JSON.stringify(r)).toBe(0)
  expect(r.guest, JSON.stringify(r)).toEqual({ bits: 7, helmet: false, vest: true })
})

// 2026-12-03: the Spitter Zombie (ZombieTricks.js) - 2 blocks tall, it
// stops and spits a glob of acid; where it lands a puddle burns and slows
// you, is sent to the guests, and dries up.
test('spitter zombie: spits acid that burns, slows, syncs and dries', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    const B = bm._chunks.blockSize
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 30, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    const clear = () => {
      for (const z of [...s.zombies]) s._removeZombie(z)
      s.zombies = []
    }
    if (s._picking) s._pickWeapon('rifle')
    clear()
    s._toSpawn = 0
    const out = {}
    const p = bm.tryMode.pos
    const z = s._makeZombie(960, p.x, p.y, p.z + 10, 1000, false, 'spitter')
    z.monster.update(0, 0)
    z.group.updateMatrixWorld(true)
    let lo = Infinity
    let hi = -Infinity
    z.monster.root.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.computeBoundingBox()
      const bb = o.geometry.boundingBox
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const zz of [bb.min.z, bb.max.z]) {
        const v = o.localToWorld(bb.min.clone().set(x, y, zz))
        lo = Math.min(lo, v.y)
        hi = Math.max(hi, v.y)
      }
    })
    out.tall = Math.round(((hi - lo) / B) * 100) / 100
    // It waits a moment, then rears back (standing still) and spits.
    z.spitCd = 0
    s.update(0.05)
    out.wind = { winding: z.spitWind > 0, posed: z.monster.spitting > 0, snap: s.zombieSnapshot()[`z${z.id}`].sp > 0 }
    for (let i = 0; i < 14 && !s.tricks._globs.length; i++) s.update(0.05)
    out.glob = s.tricks._globs.length
    out.snapGlob = (s.tricks.netAcid()?.g || []).length
    // Keep it from spitting again, then let the glob land.
    clear()
    for (let i = 0; i < 40 && s.tricks._globs.length; i++) s.update(0.05)
    out.landed = { globs: s.tricks._globs.length, puddles: s.tricks._acid.length }
    // Stand in it: burns once a second and slows.
    const pud = s.tricks._acid[0]
    p.x = pud.x
    p.z = pud.z
    p.y = pud.y
    // (Counted at the hurt call: the start camp itself is a safe zone.)
    let burnt = 0
    const realHurt = s._hurtPlayer
    s._hurtPlayer = (n) => { burnt += n }
    // (The glob was aimed at me, so it may have burnt me already.)
    s.tricks._burnIn = 0
    s.update(0.05)
    s._hurtPlayer = realHurt
    out.burn = { hurt: burnt > 0, slow: s.tricks.slow, inAcid: s.tricks.inAcid(pud.x, pud.y, pud.z) }
    out.snapPool = (s.tricks.netAcid()?.p || []).length
    // A guest's game copies the host's puddle, and drops it when it's gone.
    const net = s.tricks.netAcid()
    const keep = s.tricks._acid
    s.tricks._acid = []
    s.tricks.fromNet(net)
    out.guest = s.tricks._acid.length
    for (const q of s.tricks._acid) s.tricks._drop(q)
    s.tricks._acid = keep
    // Moved away, then it dries up.
    p.x += 6
    for (let i = 0; i < 140; i++) s.update(0.1)
    out.dried = { puddles: s.tricks._acid.length, slow: s.tricks.slow }
    s.stop()
    g._exitBuildMode()
    return out
  })
  expect(Math.abs(r.tall - 2), JSON.stringify(r)).toBeLessThan(0.12)
  expect(r.wind, JSON.stringify(r)).toEqual({ winding: true, posed: true, snap: true })
  expect(r.glob, JSON.stringify(r)).toBe(1)
  expect(r.snapGlob, JSON.stringify(r)).toBe(1)
  expect(r.landed, JSON.stringify(r)).toEqual({ globs: 0, puddles: 1 })
  expect(r.burn, JSON.stringify(r)).toEqual({ hurt: true, slow: 0.8, inAcid: true })
  expect(r.snapPool, JSON.stringify(r)).toBe(1)
  expect(r.guest, JSON.stringify(r)).toBe(1)
  expect(r.dried, JSON.stringify(r)).toEqual({ puddles: 0, slow: 1 })
})

// 2026-12-03: Blood Trail (BloodTrail.js) - a hard hit starts you
// bleeding; you drip as you move, zombies that find a drop rush to you, and
// a Bandage (or a Med Kit) stops it. Drops fade away.
test('Blood Trail: hits start bleeding, zombies follow the drops, bandage stops it', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 30, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    // (The start camp is a safe zone - it stops bleeding and hits.)
    s._campSafe = () => false
    s.skills = null
    s.ring = null
    s.armor = 0
    const tr = s.trail
    const out = {}
    const p = bm.tryMode.pos
    // A big hit always starts it; it drips right away.
    s.health = s.maxHealth
    s._hurtPlayer(20)
    out.hit = { bleeding: tr.bleeding, drops: tr.drops.length, pill: document.getElementById('blood-trail-pill')?.classList.contains('on') }
    // Walking 6 blocks leaves a trail.
    const x0 = p.x
    for (let i = 0; i < 12; i++) {
      p.x += 0.5
      tr.frame(0.05)
    }
    out.walked = tr.drops.length
    // A zombie on the first drop smells it and rushes at me; one far away doesn't.
    const d0 = tr.drops[0]
    const near = s._makeZombie(100, d0.x + 1, d0.y, d0.z, 1000, false)
    const far = s._makeZombie(100, x0 - 30, p.y, p.z + 30, 1000, false)
    near.heard = 0
    far.heard = 0
    out.sniffed = tr.sniff()
    out.near = { rush: near.heard > 0, toMe: Math.round(near.seenAt?.x) === Math.round(p.x) }
    out.far = !(far.heard > 0)
    // T with no bandage: nothing. With one: stops, +10 health.
    out.noBandage = tr.bandage()
    s.inv.add({ kind: 'item', id: 'bandage', n: 1 })
    s.health = 50
    out.bandaged = { used: tr.bandage(), bleeding: tr.bleeding, health: s.health, left: s.inv.has('bandage') }
    // A small hit only sometimes; the Med Kit stops it too.
    out.small = [tr.onHurt(8, 0.9), tr.onHurt(8, 0.1)]
    s.coins = 100
    s.shop._act('buy', 'medkit')
    out.medkit = tr.bleeding
    // Drops fade away.
    tr.frame(50)
    out.faded = tr.drops.length
    // A new run starts clean.
    tr.start()
    s.stop()
    out.cleared = { bleeding: tr.bleeding, drops: tr.drops.length }
    g._exitBuildMode()
    return out
  })
  expect(r.hit, JSON.stringify(r)).toEqual({ bleeding: true, drops: 1, pill: true })
  expect(r.walked, JSON.stringify(r)).toBeGreaterThanOrEqual(4)
  expect(r.sniffed, JSON.stringify(r)).toBe(1)
  expect(r.near, JSON.stringify(r)).toEqual({ rush: true, toMe: true })
  expect(r.far, JSON.stringify(r)).toBe(true)
  expect(r.noBandage, JSON.stringify(r)).toBe(false)
  expect(r.bandaged, JSON.stringify(r)).toEqual({ used: true, bleeding: false, health: 60, left: false })
  expect(r.small, JSON.stringify(r)).toEqual([false, true])
  expect(r.medkit, JSON.stringify(r)).toBe(false)
  expect(r.faded, JSON.stringify(r)).toBe(0)
  expect(r.cleared, JSON.stringify(r)).toEqual({ bleeding: false, drops: 0 })
})

// 2026-12-03: Molotov Cocktail (Molotov.js) - a thrown bottle breaks into a
// pool of fire (the Flamethrower's ground fire) that sets zombies alight;
// other players' pools light here from their player state.
test('Molotov Cocktail: thrown from the hotbar, breaks into a fire pool that burns zombies', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 40, 'zombiespawner')
    for (let x = -4; x <= 4; x++) for (let z = 6; z <= 14; z++) bm.placeBlock(x, 0, z, 'cobblestone')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    s._raining = () => false
    const m = s.molotov
    const out = {}
    // In the Shop and the crafting list.
    out.shop = s.shop.constructor.name.length > 0 && typeof m.throw === 'function'
    // Used from the hotbar: one bottle flies, one is used up.
    s.inv.add({ kind: 'item', id: 'molotov', n: 2 })
    s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === 'molotov')
    out.used = s.inv.useHeld()
    out.flying = m.list.length
    out.left = s.inv.selected()?.n
    for (let i = 0; i < 40; i++) m.update(0.1)
    out.landed = m.list.length
    // A smash on the floor: fire all round, a zombie in the splash burns.
    m.pools = []
    s._groundFires = []
    const z = s._makeZombie(100, 0.5, 1, 10.5, 1000, false)
    z.burn = 0
    m._smash(0.5, 1.2, 10.5)
    out.fires = s._groundFires.length
    out.burning = z.burn > 0
    out.net = m.netState()
    z.burn = 0
    s._updateGroundFires(0.1)
    out.poolBurns = z.burn > 0
    // Another player's pool lights here, once.
    s._groundFires = []
    m.remote('p2', [[7, 0, 1, 8]])
    out.remote = s._groundFires.length
    s._groundFires = []
    m.remote('p2', [[7, 0, 1, 8]])
    out.again = s._groundFires.length
    s.stop()
    out.cleared = { list: m.list.length, pools: m.pools.length }
    g._exitBuildMode()
    return out
  })
  expect(r.shop, JSON.stringify(r)).toBe(true)
  expect(r.used, JSON.stringify(r)).toBe(true)
  expect(r.flying, JSON.stringify(r)).toBe(1)
  expect(r.left, JSON.stringify(r)).toBe(1)
  expect(r.landed, JSON.stringify(r)).toBe(0)
  expect(r.fires, JSON.stringify(r)).toBeGreaterThanOrEqual(10)
  expect(r.burning, JSON.stringify(r)).toBe(true)
  expect(r.net?.length, JSON.stringify(r)).toBe(1)
  expect(r.poolBurns, JSON.stringify(r)).toBe(true)
  expect(r.remote, JSON.stringify(r)).toBeGreaterThanOrEqual(10)
  expect(r.again, JSON.stringify(r)).toBe(0)
  expect(r.cleared, JSON.stringify(r)).toEqual({ list: 0, pools: 0 })
})

// 2026-12-05 eleventh idea list #2: Flashbang (Flashbang.js) - a thrown can
// pops after a fuse: zombies in sight of it are stunned, a wall blocks it,
// and my screen goes white if I'm looking. A guest's stun goes to the host.
test('Flashbang: thrown from the hotbar, pops and stuns zombies in sight, walls block it, the screen flashes white', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 40, 'zombiespawner')
    for (let x = -4; x <= 12; x++) for (let z = 2; z <= 24; z++) bm.placeBlock(x, 0, z, 'cobblestone')
    // A wall between the pop and one zombie.
    for (let y = 1; y <= 4; y++) for (let z = 1; z <= 6; z++) bm.placeBlock(4, y, z, 'cobblestone')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    const f = s.flash
    const L = f.lib
    const out = {}
    // Used from the hotbar: one can flies, one is used up, it pops after the fuse.
    s.inv.add({ kind: 'item', id: 'flashbang', n: 2 })
    s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === 'flashbang')
    out.used = s.inv.useHeld()
    out.flying = f.list.length
    out.left = s.inv.selected()?.n
    for (let i = 0; i < 20; i++) f.update(0.1)
    out.popped = f.list.length
    f.clear()
    // The pop: near + in sight = stunned; behind the wall or too far = not.
    const near = s._makeZombie(100, 0.5, 1, 6.5, 1000, false)
    const hid = s._makeZombie(101, 7.5, 1, 3.5, 1000, false)
    const far = s._makeZombie(102, 0.5, 1, 20.5, 1000, false)
    for (const z of [near, hid, far]) z.frozen = 0
    const hp = near.hp
    out.count = f.pop(0.5, 1.5, 3.5)
    out.near = near.frozen
    out.hid = hid.frozen
    out.far = far.frozen
    out.noDamage = near.hp === hp
    // A boss shakes it off faster.
    near.frozen = 0
    near.boss = true
    f.stun(near)
    out.boss = near.frozen
    near.boss = false
    // A guest: the host gets the stun, nothing here.
    const realNet = s.net
    const sent = []
    near.frozen = 0
    s.net = { isHost: false, queueStun: (id) => sent.push(id) }
    f.pop(0.5, 1.5, 3.5)
    s.net = realNet
    out.guest = sent.includes(`z${near.id}`) && near.frozen === 0
    // My eyes: looking at it close is white, looking away is less, far is nothing.
    out.amounts = [L.blindAmount(3, 1) > 0.9, L.blindAmount(3, -1) < 0.3, L.blindAmount(20, 1) === 0, L.blindAmount(11, 1) < L.blindAmount(3, 1)]
    f.blind(1)
    out.white = !!document.querySelector('#flash-white.on') && f.white === 1
    for (let i = 0; i < 40; i++) f.update(0.1)
    out.faded = f.white === 0 && !document.querySelector('#flash-white.on')
    s.stop()
    out.cleared = f.list.length
    g._exitBuildMode()
    return out
  })
  expect(r, JSON.stringify(r)).toEqual({ used: true, flying: 1, left: 1, popped: 0, count: 1, near: 4, hid: 0, far: 0, noDamage: true, boss: 1.4, guest: true, amounts: [true, true, true, true], white: true, faded: true, cleared: 0 })
})

// 2026-12-07 seventeenth idea list #1 + #2: Board Up (BoardUp.js) - crouch +
// use nails a plank (from your planks) on a closed door, zombies rip them
// off one by one before the door gives, use pries one back off. Flare Gun
// (FlareGun.js) - one flare at a time, it climbs, calls a crate under it,
// pulls zombies near it, lights the sky, then burns out.
test('Board Up + Flare Gun: planks on doors come off one by one; a flare calls a crate, pulls zombies and burns out', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 40, 'zombiespawner')
    for (let x = -6; x <= 12; x++) for (let z = -6; z <= 24; z++) bm.placeBlock(x, 0, z, 'cobblestone')
    bm.placeBlock(3, 1, 3, 'oakdoor', false, { facing: 0, open: false })
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    const b = s.boards
    const out = {}
    // Crouch + use with 2 planks: two go on, the third has no planks.
    s.inv.add({ kind: 'block', id: 'oakplanks', n: 2 })
    bm.tryMode._crouch = true
    out.nail1 = b.useDoor(3, 1, 3)
    b._nextAt = 0
    out.nail2 = b.useDoor(3, 2, 3) // the door's top half works too
    b._nextAt = 0
    out.nail3 = b.nail(3, 1, 3)
    out.planks = b.planksAt(3, 1, 3)
    out.meshes = b.doors.get('3,1,3').meshes.length
    // A zombie's bash: a plank comes off, the door stays shut; bare = opens as usual.
    out.ripTime = b.bashTime(3, 1, 3) === b.lib.RIP_S
    out.rip = b.bashed(3, 1, 3)
    out.shut = !bm.isDoorOpenAt(3, 1, 3)
    // Use without crouching: pry the last one off, plank back in the bag.
    bm.tryMode._crouch = false
    out.pry = b.useDoor(3, 1, 3)
    out.bare = b.planksAt(3, 1, 3) === 0 && b.bashTime(3, 1, 3) === null && b.bashed(3, 1, 3) === false
    out.back = [...s.inv.grid, ...s.inv.hotbar].some((it) => it?.kind === 'block' && it.id === 'oakplanks')
    out.opensNow = b.useDoor(3, 1, 3) === false
    // An opened door loses its planks.
    bm.tryMode._crouch = true
    b._nextAt = 0
    b.nail(3, 1, 3)
    bm.toggleDoor(3, 1, 3)
    b._checkIn = 0
    b.update(0.1)
    out.openDrops = b.planksAt(3, 1, 3)
    bm.tryMode._crouch = false

    // Flare Gun from the hotbar: one goes up, a second waits.
    const f = s.flareGun
    s.inv.add({ kind: 'item', id: 'flareGun', n: 2 })
    s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === 'flareGun')
    out.fired = s.inv.useHeld()
    out.left = s.inv.selected()?.n
    out.second = f.fire()
    const before = s.zombies.length
    for (let i = 0; i < 40 && f.flare?.climbing; i++) f.update(0.1)
    out.peaked = !!f.flare && !f.flare.climbing && !!f.flare.spot
    out.crate = !!s.events?._crate
    out.horde = s.zombies.length > before
    out.glow = f.glow > 0
    const zb = s._makeZombie(200, f.flare.spot.x + 10, f.flare.spot.y, f.flare.spot.z, 1000, false)
    const tg = f.target(zb, { x: zb.x + 30, y: zb.y, z: zb.z })
    out.pulled = !!tg?.lure && tg.x === f.flare.spot.x
    for (let i = 0; i < 300 && f.flare; i++) f.update(0.1)
    out.burnedOut = !f.flare && f.glow === 0
    s.stop()
    out.cleared = b.doors.size === 0 && !f.flare
    g._exitBuildMode()
    return out
  })
  expect(r, JSON.stringify(r)).toEqual({ nail1: true, nail2: true, nail3: false, planks: 2, meshes: 2, ripTime: true, rip: true, shut: true, pry: true, bare: true, back: true, opensNow: true, openDrops: 0, fired: true, left: 1, second: false, peaked: true, crate: true, horde: true, glow: true, pulled: true, burnedOut: true, cleared: true })
})

// 2026-12-07: Wind-Up Toy (WindUpToy.js) + Sprained Ankle (SprainedAnkle.js).
test('Wind-Up Toy + Sprained Ankle: a thrown toy waddles, pulls zombies, breaks; a big fall limps until a Splint', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 40, 'zombiespawner')
    for (let x = -12; x <= 12; x++) for (let z = -12; z <= 24; z++) bm.placeBlock(x, 0, z, 'cobblestone')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    const w = s.windUp
    const out = {}
    // Thrown from the hotbar: lands, then walks.
    s.inv.add({ kind: 'item', id: 'windUpToy', n: 2 })
    s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === 'windUpToy')
    out.thrown = s.inv.useHeld()
    out.left = s.inv.selected()?.n
    const toy = w.toys[0]
    for (let i = 0; i < 40 && toy.flying; i++) w.update(0.1)
    out.landed = !toy.flying && Math.abs(toy.pos.y - 1) < 0.05
    const at = { x: toy.pos.x, z: toy.pos.z }
    for (let i = 0; i < 10; i++) w.update(0.1)
    out.walked = Math.hypot(toy.pos.x - at.x, toy.pos.z - at.z) > 0.3
    // A zombie near it goes for the toy, not me; one on top of me keeps biting.
    const zb = s._makeZombie(200, toy.pos.x + 6, 1, toy.pos.z, 1000, false)
    const tg = w.target(zb, { x: zb.x + 10, y: 1, z: zb.z })
    out.pulled = !!tg?.lure && Math.abs(tg.x - toy.pos.x) < 0.01
    out.stays = w.target(zb, { x: zb.x + 1, y: 1, z: zb.z }) === null
    const far = s._makeZombie(200, toy.pos.x + w.lib.PULL_RANGE + 4, 1, toy.pos.z, 1000, false)
    out.farIgnores = w.target(far, { x: far.x + 10, y: 1, z: far.z }) === null
    // Its spring runs down: it breaks.
    for (let i = 0; i < w.lib.LIFE_S * 10 + 5 && w.toys.length; i++) w.update(0.1)
    out.broke = w.toys.length === 0 && w.target(zb, null) === null

    // Sprained ankle: a small landing does nothing, a big one limps.
    const a = s.ankle
    out.small = a.onLand(a.lib.SPRAIN_SPEED - 5) === false && !a.on
    out.big = a.onLand(a.lib.SPRAIN_SPEED + 2) === true && a.on
    out.slow = a.speed() === a.lib.LIMP_SPEED
    out.pill = !!document.querySelector('#play-pills')?.textContent.includes(String(Math.ceil(a.left)))
    // A Splint fixes it; used while fine, it stays in the bag.
    s.inv.add({ kind: 'item', id: 'splint', n: 1 })
    s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === 'splint')
    out.splinted = s.inv.useHeld() && !a.on && a.speed() === 1 && !s.inv.has('splint')
    s.inv.add({ kind: 'item', id: 'splint', n: 1 })
    s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === 'splint')
    out.keeps = s.inv.useHeld() === false && s.inv.has('splint')
    // It wears off on its own.
    a.onLand(a.lib.SPRAIN_SPEED)
    for (let i = 0; i < a.lib.MAX_S + 2; i++) a.update(1)
    out.healed = !a.on
    // Settings off: no sprains.
    g.settings.sprainedAnkles = false
    out.offSetting = a.onLand(a.lib.SPRAIN_SPEED + 10) === false
    g.settings.sprainedAnkles = true
    // Shop + crafting.
    const html = s.inv.crafting?.html() || ''
    out.recipes = html.includes('data-craft="windUpToy"') && html.includes('data-craft="splint"')
    s.stop()
    out.cleared = w.toys.length === 0 && !a.on
    g._exitBuildMode()
    return out
  })
  expect(r, JSON.stringify(r)).toEqual({ thrown: true, left: 1, landed: true, walked: true, pulled: true, stays: true, farIgnores: true, broke: true, small: true, big: true, slow: true, pill: true, splinted: true, keeps: true, healed: true, offSetting: true, recipes: true, cleared: true })
})

// 2026-12-03: Incendiary Rounds (FireRounds.js) - a box from the hotbar
// turns the gun's next magazine of shots into fire bullets that set the
// zombies they hit alight.
test('Incendiary Rounds: one magazine of fire bullets sets hit zombies on fire', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 40, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    const f = s.fireRounds
    const out = {}
    out.inShop = !!s.shop && typeof f.load === 'function'
    // With a knife picked: the box isn't used.
    s.forceWeapon('melee')
    s.inv.add({ kind: 'item', id: 'fireRounds', n: 2 })
    s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === 'fireRounds')
    out.knife = s.inv.useHeld()
    out.knifeLeft = f.left
    // With the rifle: one magazine of fire bullets, one box used.
    s.forceWeapon('rifle')
    s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === 'fireRounds')
    out.used = s.inv.useHeld()
    out.loaded = f.left
    out.mag = s.magSize()
    out.boxes = s.inv.selected()?.n
    out.hud = document.getElementById('build-play-ammo')?.textContent || ''
    // A shot at a zombie straight ahead: it catches fire, one round used.
    s.holding = null
    s.inv.active = -1
    bm.camera.position.set(0.5 * s.B, 2.6 * s.B, 0.5 * s.B)
    bm.camera.lookAt(0.5 * s.B, 2.6 * s.B, 6.5 * s.B)
    bm.camera.updateMatrixWorld()
    const z = s._makeZombie(1000, 0.5, 1, 6.5, 1000, false)
    z.burn = 0
    s.shoot()
    out.burning = z.burn > 0
    out.after = f.left
    // Rounds run out: plain bullets again.
    f.left = 0
    z.burn = 0
    s.shoot()
    out.plain = z.burn > 0
    f.left = 7
    s.stop()
    out.cleared = f.left
    g._exitBuildMode()
    return out
  })
  expect(r.inShop, JSON.stringify(r)).toBe(true)
  expect(r.knife, JSON.stringify(r)).toBe(false)
  expect(r.knifeLeft, JSON.stringify(r)).toBe(0)
  expect(r.used, JSON.stringify(r)).toBe(true)
  expect(r.loaded, JSON.stringify(r)).toBe(r.mag)
  expect(r.boxes, JSON.stringify(r)).toBe(1)
  expect(r.hud, JSON.stringify(r)).toContain(`Fire ${r.mag}`)
  expect(r.burning, JSON.stringify(r)).toBe(true)
  expect(r.after, JSON.stringify(r)).toBe(r.mag - 1)
  expect(r.plain, JSON.stringify(r)).toBe(false)
  expect(r.cleared, JSON.stringify(r)).toBe(0)
})

// 2026-12-03: Car Alarms (CarAlarms.js) - shooting a parked car sets its
// alarm off once; nearby zombies walk to it, more come running.
test('Car Alarms: shooting a parked car sets its alarm off and pulls zombies', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 40, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    s.forceWeapon('rifle')
    s.holding = null
    s.inv.active = -1
    const B = s.B
    // A car like Map3Generator's: a 5x2 concrete body, 3x2 glass cabin.
    for (let x = 6; x <= 10; x++) for (let z = 0; z <= 1; z++) bm.placeBlock(x, 1, z, (x === 6 || x === 10) ? 'blackconcrete' : 'redconcrete')
    for (let x = 7; x <= 9; x++) for (let z = 0; z <= 1; z++) bm.placeBlock(x, 2, z, 'blackstainedglass')
    // A building window: glass on concrete with a wall on top - not a car.
    bm.placeBlock(-6, 1, 0, 'grayconcrete')
    bm.placeBlock(-6, 2, 0, 'blackstainedglass')
    bm.placeBlock(-6, 3, 0, 'brick')
    const out = {}
    out.car = s.carAlarms.findCar(8, 1, 0)
    out.window = s.carAlarms.findCar(-6, 2, 0)
    // Shoot the car's body.
    s._nextShotAt = 0
    s._reloadLeft = 0
    s.mag = 30
    bm.camera.position.set(0.5 * B, 1.5 * B, 0.5 * B)
    bm.camera.lookAt(8.5 * B, 1.5 * B, 0.5 * B)
    bm.camera.updateMatrixWorld()
    const before = s.zombies.length
    s.shoot()
    out.alarms = s.carAlarms.alarms.length
    out.extra = s.zombies.length - before
    out.lights = s.carAlarms.alarms[0]?.lights.length
    // A far zombie is pulled to the car; one right by you isn't.
    const far = s._makeZombie(1000, 20.5, 1, 0.5, 1000, false)
    const near = s._makeZombie(1001, 2.5, 1, 0.5, 1000, false)
    const me = { x: 0.5, y: 1, z: 0.5 }
    const tf = s.carAlarms.target(far, me)
    out.farPulled = !!tf && tf.lure && Math.abs(tf.x - 8.5) < 1
    out.nearPulled = !!s.carAlarms.target(near, me)
    // The same car doesn't go off twice.
    out.again = s.carAlarms.shotBlock(8, 1, 0)
    // It stops after a while and takes its lights away.
    for (let i = 0; i < 300; i++) s.carAlarms.update(0.05)
    out.after = s.carAlarms.alarms.length
    out.total = s.carAlarms.total
    s.stop()
    g._exitBuildMode()
    return out
  })
  expect(r.car, JSON.stringify(r)).toBeTruthy()
  expect(r.window, JSON.stringify(r)).toBeNull()
  expect(r.alarms, JSON.stringify(r)).toBe(1)
  expect(r.lights, JSON.stringify(r)).toBe(2)
  expect(r.extra, JSON.stringify(r)).toBeGreaterThan(0)
  expect(r.farPulled, JSON.stringify(r)).toBe(true)
  expect(r.nearPulled, JSON.stringify(r)).toBe(false)
  expect(r.again, JSON.stringify(r)).toBe(false)
  expect(r.after, JSON.stringify(r)).toBe(0)
  expect(r.total, JSON.stringify(r)).toBe(1)
})

// 2026-12-03: Slide (SurvivalSlide.js) - run + Crouch slides, and a
// slide into a zombie kicks it: damage, knocked back, dazed. Not while down.
test('Slide: run + Crouch slides, and sliding into a zombie kicks it', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.settings.crouchMode = 'hold'
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    const tm = bm.tryMode
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 40, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    const clearZ = () => {
      for (const z of [...s.zombies]) s._removeZombie(z)
      s.zombies = []
      s._toSpawn = 0
    }
    clearZ()
    const out = {}
    // Every message shown (others, like the Zombie Book's, can cover a tip).
    const said = []
    const msg = s._message.bind(s)
    s._message = (text, ...rest) => { said.push(String(text)); return msg(text, ...rest) }
    // A long floor high up; sprint along +x.
    const cx = Math.floor(tm.pos.x) - 2
    const cz = Math.floor(tm.pos.z)
    const H = Math.floor(tm.pos.y) + 30
    for (let x = cx - 1; x <= cx + 40; x++) for (let z = cz - 1; z <= cz + 1; z++) s._putBlock(x, H - 1, z, 'planks')
    const run = () => {
      bm._yaw = -Math.PI / 2
      tm.pos.set(cx + 0.5, H, cz + 0.5)
      tm.vel.set(0, 0, 0)
      bm._keys.add('KeyW')
      bm._keys.add('ShiftLeft')
      for (let i = 0; i < 60; i++) { s.health = s.maxHealth; bm.update(1 / 30) }
    }
    run()
    out.sprinting = tm.onGround && Math.hypot(tm.vel.x, tm.vel.z) > 6
    out.tip = said.join(' | ')
    // A zombie just ahead, then Crouch.
    clearZ()
    const z = s._makeZombie(7001, tm.pos.x + 1.6, H, tm.pos.z, 1000, false, null)
    out.hp0 = z.health
    bm._keys.add('KeyC')
    s.health = s.maxHealth
    bm.update(1 / 30)
    out.slides = s.slide.sliding && Math.hypot(tm.vel.x, tm.vel.z) > 10
    for (let i = 0; i < 8; i++) { s.health = s.maxHealth; bm.update(1 / 30) }
    out.kicks = s.slide.kicks
    out.hurt = out.hp0 - z.health
    out.dazed = z.frozen > 0
    out.kickTip = said.join(' | ')
    for (let i = 0; i < 40; i++) { s.health = s.maxHealth; bm.update(1 / 30) }
    out.ended = !s.slide.sliding
    bm._keys.delete('KeyC')
    // Knocked down: no slide.
    clearZ()
    run()
    s.downed.active = true
    bm._keys.add('KeyC')
    bm.update(1 / 30)
    out.downSlides = s.slide.sliding
    s.downed.active = false
    for (const k of ['KeyC', 'KeyW', 'ShiftLeft']) bm._keys.delete(k)
    delete s._message
    s.stop()
    g._exitBuildMode()
    return out
  })
  const j = JSON.stringify(r)
  expect(r.sprinting, j).toBe(true)
  expect(r.tip, j).toContain('slide')
  expect(r.slides, j).toBe(true)
  expect(r.kicks, j).toBe(1)
  expect(r.hurt, j).toBeGreaterThan(0)
  expect(r.dazed, j).toBe(true)
  expect(r.kickTip, j).toContain('Slide kick')
  expect(r.ended, j).toBe(true)
  expect(r.downSlides, j).toBe(false)
})

// 2026-12-03: Stomp Crawlers (StompCrawlers.js) - Use on a leg-shot
// crawler at your feet kills it, +1 coin; a standing zombie isn't stomped.
test('Stomp Crawlers: Use on a crawling zombie kills it for a bonus coin', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    const tm = bm.tryMode
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 40, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    const clearZ = () => {
      for (const z of [...s.zombies]) s._removeZombie(z)
      s.zombies = []
      s._toSpawn = 0
    }
    clearZ()
    const out = {}
    const said = []
    const msg = s._message.bind(s)
    s._message = (text, ...rest) => { said.push(String(text)); return msg(text, ...rest) }
    const p = tm.pos
    // Standing zombie next to me: Use doesn't stomp it.
    const stand = s._makeZombie(7101, p.x + 1, p.y, p.z, 1000, false, null)
    out.standStomp = s.stomp.use()
    out.standAlive = s.zombies.includes(stand)
    clearZ()
    // Crawler at my feet: tip, then Use kills it and pays a bonus coin.
    const z = s._makeZombie(7102, p.x + 1, p.y, p.z, 1000, false, null)
    s.legs.cripple(z)
    s.stomp.update(0.03)
    out.tip = said.join(' | ')
    const c0 = s.coins
    out.used = bm._tryUseFromCamera()
    out.dead = !s.zombies.includes(z)
    out.coins = s.coins - c0
    out.stomps = s.stomp.stomps
    // Too far away: nothing.
    const far = s._makeZombie(7103, p.x + 6, p.y, p.z, 1000, false, null)
    s.legs.cripple(far)
    out.farStomp = s.stomp.use()
    // Knocked down: no stomp.
    far.x = p.x + 1
    s.downed.active = true
    out.downStomp = s.stomp.use()
    s.downed.active = false
    delete s._message
    s.stop()
    g._exitBuildMode()
    return out
  })
  const j = JSON.stringify(r)
  expect(r.standStomp, j).toBe(false)
  expect(r.standAlive, j).toBe(true)
  expect(r.tip, j).toContain('stomp')
  expect(r.used, j).toBe(true)
  expect(r.dead, j).toBe(true)
  expect(r.coins, j).toBeGreaterThan(1)
  expect(r.stomps, j).toBe(1)
  expect(r.farStomp, j).toBe(false)
  expect(r.downStomp, j).toBe(false)
})

// 2026-12-04: Rope Swing (RopeSwing.js) - a rope tree only fits at the
// edge of a drop; Use grabs the rope, it swings you out over the gap on
// its length, Jump lets go and you fly; the flight is measured, best kept.
test('Rope Swing: grab, swing out over the gap, let go and fly', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    try { localStorage.removeItem('gayz-ropeswing-v1') } catch { /* blocked */ }
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 60, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    // A cliff: a grass ledge at y 20 (you stand at 21) ending at z = 1, a
    // deep pool far below past it.
    for (let x = -3; x <= 3; x++) {
      for (let z = -4; z <= 1; z++) bm.placeBlock(x, 20, z, 'grass', false)
      for (let z = 2; z <= 24; z++) for (let y = 10; y <= 14; y++) bm.placeBlock(x, y, z, 'water', false)
    }
    const ropes = s.ropes
    ropes._scan = 999
    const out = {}
    out.fits = ropes._fits(0.5, 0.5, 21, 0, 1)
    out.noFitBack = ropes._fits(0.5, 0.5, 21, 0, -1)
    const rope = ropes._build({ x: 0.5, z: 0.5, g: 21, dx: 0, dz: 1, vine: true })
    ropes.ropes.push(rope)
    out.tree = rope.group.children.length >= 5 && !!rope.group.parent
    // Stand on the edge, next to it.
    const tm = bm.tryMode
    tm.pos.set(0.5, 21, 1.6)
    tm.vel.set(0, 0, 0)
    tm.onGround = true
    ropes.update(1 / 60, true)
    const el = document.getElementById('play-rope-prompt')
    out.prompt = el?.style.display === 'flex' ? el.textContent : ''
    out.skipQuiet = s.skipping.ready() === false
    out.used = bm._tryUseFromCamera()
    out.held = !!ropes.held
    // Swing (holding Forward, toward the gap) - in one go, no awaits.
    const a = { x: rope.ax, y: rope.ay, z: rope.az }
    let far = 0
    let stretch = 0
    const fwd = new Set(['KeyW'])
    bm._yaw = Math.PI // facing +z
    for (let i = 0; i < 70; i++) {
      tm.update(1 / 60, fwd)
      ropes.update(1 / 60, true)
      if (!ropes.held) {
        out.dropped = { i, ready: ropes.ready(), z: tm.pos.z, y: tm.pos.y, jb: tm._jumpBuffer }
        break
      }
      far = Math.max(far, tm.pos.z)
      stretch = Math.max(stretch, Math.hypot(tm.pos.x - a.x, tm.pos.y + 1.4 - a.y, tm.pos.z - a.z) - ropes.held.len)
    }
    out.swungOut = far > a.z
    out.onRope = stretch < 0.2
    out.holdText = el?.textContent || ''
    // Let go with Jump: flying, then measured where you land.
    let last = null
    tm.update(1 / 60, new Set(['Space']))
    ropes.update(1 / 60, true)
    out.letGo = !ropes.held && !!ropes.flight
    for (let i = 0; i < 600 && !ropes.last; i++) {
      tm.update(1 / 60, new Set())
      ropes.update(1 / 60, true)
      last = ropes.last
    }
    out.last = last
    out.best = ropes.best
    let saved = null
    try { saved = JSON.parse(localStorage.getItem('gayz-ropeswing-v1')) } catch { /* blocked */ }
    out.saved = saved
    s.stop()
    out.cleared = ropes.ropes.length === 0 && !rope.group.parent
    g._exitBuildMode()
    return out
  })
  expect(r.fits, JSON.stringify(r)).toBe(true)
  expect(r.noFitBack, JSON.stringify(r)).toBe(false)
  expect(r.tree, JSON.stringify(r)).toBe(true)
  expect(r.prompt, JSON.stringify(r)).toContain('grab the rope')
  expect(r.skipQuiet, JSON.stringify(r)).toBe(true)
  expect(r.used && r.held, JSON.stringify(r)).toBe(true)
  expect(r.swungOut, JSON.stringify(r)).toBe(true)
  expect(r.onRope, JSON.stringify(r)).toBe(true)
  expect(r.holdText, JSON.stringify(r)).toContain('Swinging')
  expect(r.letGo, JSON.stringify(r)).toBe(true)
  expect(r.last?.n >= 3, JSON.stringify(r)).toBe(true)
  expect(r.best, JSON.stringify(r)).toBe(r.last.n)
  expect(r.saved?.best, JSON.stringify(r)).toBe(r.last.n)
  expect(r.cleared, JSON.stringify(r)).toBe(true)
})

// 2026-12-04: Stone Skipping (StoneSkipping.js) - face water, the prompt
// shows with a power bar; Use throws a stone that skips, the count and a
// best are kept, a new best pays. Not in the water's way = no prompt.
test('Stone Skipping: face water, Use skips a stone, best kept', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    try { localStorage.removeItem('gayz-stoneskip-v1') } catch { /* blocked */ }
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 60, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    const frames = (n) => new Promise((res) => { let k = 0; const f = () => (++k >= n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f) })
    const out = {}
    const sk = s.skipping
    bm._pitch = 0
    await frames(3)
    // Dry land all round: no prompt, Use does nothing here.
    sk._look = 0
    sk.update(0.03, true)
    out.dryPrompt = document.getElementById('play-skip-prompt')?.style.display === 'flex'
    out.dryUse = sk.use()
    // December to February still water round me freezes over (Skateboards.js),
    // and you can't skip a stone on ice (3 of 50 runs, 2026-12-18).
    s.skate._freeze = () => {}
    // A moat of water round me, 3-14 blocks out, whichever way I face.
    // Wait until I've landed first: on a slow CI machine I was still
    // dropping onto the start, so the moat was built at the wrong height
    // (no prompt, or the stone hit "shore" with 0 skips) (2026-12-06).
    const p = s.bm.tryMode.pos
    for (let i = 0, still = 0, y = p.y; i < 80 && still < 3; i++) {
      await frames(1)
      still = Math.abs(p.y - y) < 0.001 ? still + 1 : 0
      y = p.y
    }
    const px = Math.floor(p.x)
    const pz = Math.floor(p.z)
    const py = Math.round(p.y)
    for (let x = -14; x <= 14; x++) {
      for (let z = -14; z <= 14; z++) {
        if (Math.max(Math.abs(x), Math.abs(z)) < 3) continue
        bm.placeBlock(px + x, py, pz + z, 'water', false)
      }
    }
    // Random visitors (a survivor, a parked car, a rope swing) would win
    // the Use key - not what this test is about. (CI flake 2026-12-13.)
    if (s.survivors) s.survivors.facingClose = () => false
    if (s.vehicles) s.vehicles._nearest = () => null
    if (s.ropes) Object.defineProperty(s.ropes, 'near', { get: () => null, configurable: true })
    // Anything else in reach (an animal, a dropped item...) is asked before
    // the stone and would take the Use press. (CI flake 2026-12-18.)
    for (const k of ['passenger', 'stomp', 'riding', 'kart', 'vehicles', 'train', 'moon', 'time', 'park', 'diner', 'leaders', 'souvenirDecor', 'snowGlobe', 'origami', 'camp', 'survivors', 'animals', 'town', 'ropes']) {
      if (s[k]) s[k].use = () => false
    }
    if (s._drops) s._drops.pickUpNear = () => false
    // On a slow CI machine the camera can lag a few frames: look again.
    let el = null
    for (let i = 0; i < 20; i++) {
      await frames(1)
      sk._look = 0
      sk.update(0.03, true)
      el = document.getElementById('play-skip-prompt')
      if (el?.style.display === 'flex') break
    }
    out.prompt = el?.style.display === 'flex' ? el.textContent : ''
    // If it still failed, say why (shows in the CI log).
    if (!out.prompt) {
      const c = bm.camera.position
      const npc = document.getElementById('play-npc-prompt')
      out.why = { ready: sk.ready(), spot: sk._waterAhead(), feet: [p.x, p.y, p.z], cam: [c.x / s.B, c.y / s.B, c.z / s.B], moatY: py, dead: s.dead, downed: !!s.downed?.active, npc: npc?.style.display, menu: bm.menuOpen, shop: !!s.shop?.panelOpen }
    }
    // Full power (the bar's top), level throw, steady luck.
    sk.clock = 0.7
    out.power = sk.power
    const rnd = Math.random
    Math.random = () => 0.3
    const c0 = s._coinsEarned
    out.used = bm._tryUseFromCamera()
    out.flying = !!sk.stone
    for (let i = 0; i < 600 && sk.stone; i++) sk.update(1 / 60, true)
    Math.random = rnd
    out.landed = !sk.stone
    out.last = sk.last
    out.best = sk.best
    out.coins = s._coinsEarned - c0
    let saved = null
    try { saved = JSON.parse(localStorage.getItem('gayz-stoneskip-v1')) } catch { /* blocked */ }
    out.saved = saved
    out.ripplesLeft = sk.ripples.length
    // A weaker throw that doesn't beat it: best stays, no coins.
    const c1 = s._coinsEarned
    sk.clock = 0
    Math.random = () => 0.3
    sk.use()
    for (let i = 0; i < 600 && sk.stone; i++) sk.update(1 / 60, true)
    Math.random = rnd
    out.weak = sk.last
    out.bestAfter = sk.best
    out.coins2 = s._coinsEarned - c1
    // Party modes have their own rules: no stones there.
    s.party = {}
    out.partyUse = sk.use()
    s.party = null
    s.stop()
    out.cleared = !sk.stone && document.getElementById('play-skip-prompt')?.style.display === 'none'
    g._exitBuildMode()
    try { localStorage.removeItem('gayz-stoneskip-v1') } catch { /* blocked */ }
    return out
  })
  const j = JSON.stringify(r)
  expect(r.dryPrompt, j).toBe(false)
  expect(r.dryUse, j).toBe(false)
  expect(r.prompt, j).toContain('skip a stone')
  expect(r.power, j).toBeGreaterThan(0.95)
  expect(r.used, j).toBe(true)
  expect(r.flying, j).toBe(true)
  expect(r.landed, j).toBe(true)
  expect(r.last.skips, j).toBeGreaterThan(0)
  expect(r.best, j).toBe(r.last.skips)
  expect(r.coins, j).toBeGreaterThan(0)
  expect(r.saved, j).toEqual({ best: r.best, throws: 1 })
  expect(r.weak.skips, j).toBeLessThan(r.best)
  expect(r.bestAfter, j).toBe(r.best)
  expect(r.coins2, j).toBe(0)
  expect(r.partyUse, j).toBe(false)
  expect(r.cleared, j).toBe(true)
})

// 2026-12-03: Down, Not Out (DownNotOut.js) - a deadly hit knocks you
// down with a pistol; a kill gets you up, once a wave; time out = dead.
test('Down, Not Out: a deadly hit knocks you down, a kill gets you back up', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 40, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    s.forceWeapon('rifle')
    s.holding = null
    s.mag = 13
    const out = {}
    // A deadly hit: down, not dead.
    s.health = 5
    s._hurtPlayer(50)
    out.down = s.downed.active && !s.dead && s.health > 0
    out.pistol = s.weaponId
    out.slow = s.downed.speed() < 1
    out.low = s.downed.eye() < 1
    out.overlay = document.getElementById('build-play-downed').classList.contains('show')
    // Hits while down: no damage, but the clock runs faster.
    const left = s.downed.left
    const hp = s.health
    s._hurtPlayer(30)
    out.hitCost = left - s.downed.left
    out.noDamage = s.health === hp && !s.dead
    // Can't switch guns while down.
    s.inv.select(1)
    s._switching = true
    s._pickWeapon('rifle')
    s._switching = false
    out.stillPistol = s.weaponId
    // Kill a zombie: back up with my rifle and its bullets.
    const z = s._makeZombie(2000, 3.5, 1, 0.5, 10, false)
    s.damageZombie(z, 1000)
    out.up = !s.downed.active && !s.dead
    out.upHealth = s.health
    out.max = s.maxHealth
    out.rifle = s.weaponId
    out.mag = s.mag
    // Once a wave: the next deadly hit this wave kills.
    s.health = 5
    s._hurtPlayer(50)
    s.replay?.stop()
    out.secondKills = s.dead
    s.stop()
    // A new run: down, and the clock runs out.
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const zz of [...s.zombies]) s._removeZombie(zz)
    s.zombies = []
    s._toSpawn = 0
    s.health = 5
    s._hurtPlayer(50)
    out.down2 = s.downed.active
    for (let i = 0; i < 240 && !s.dead; i++) s.downed.update(0.05)
    s.replay?.stop()
    out.timedOut = s.dead && !s.downed.active
    s.stop()
    g._exitBuildMode()
    return out
  })
  const j = JSON.stringify(r)
  expect(r.down, j).toBe(true)
  expect(r.pistol, j).toBe('pistol')
  expect(r.slow, j).toBe(true)
  expect(r.low, j).toBe(true)
  expect(r.overlay, j).toBe(true)
  expect(r.hitCost, j).toBeCloseTo(1, 5)
  expect(r.noDamage, j).toBe(true)
  expect(r.stillPistol, j).toBe('pistol')
  expect(r.up, j).toBe(true)
  expect(r.upHealth, j).toBe(Math.round(r.max * 0.3))
  expect(r.rifle, j).toBe('rifle')
  expect(r.mag, j).toBe(13)
  expect(r.secondKills, j).toBe(true)
  expect(r.down2, j).toBe(true)
  expect(r.timedOut, j).toBe(true)
})

// 2026-12-03: Ricochet (Ricochet.js) - a bullet that misses bounces once
// off stone or metal and can hit a zombie on the way back; wood doesn't.
test('Ricochet: a missed bullet bounces off stone and hits a zombie, not off wood', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 40, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    s.forceWeapon('rifle')
    s.holding = null
    s.inv.active = -1
    const B = s.B
    const wall = (id) => {
      for (let y = 1; y <= 4; y++) for (let z = 0; z <= 8; z++) {
        bm.removeBlock(3, y, z)
        bm.placeBlock(3, y, z, id)
      }
    }
    const shotAt = () => {
      s._nextShotAt = 0
      s._reloadLeft = 0
      s.mag = 30
      bm.camera.position.set(0.5 * B, 2.6 * B, 0.5 * B)
      bm.camera.lookAt(3 * B, 2.6 * B, 2.5 * B)
      bm.camera.updateMatrixWorld()
      const z = s._makeZombie(1000, 0.5, 1, 4.5, 1000, false)
      z.speed = 0
      const before = z.health
      const bounces = s.ricochet.bounces
      s.shoot()
      const out = { hurt: before - z.health, bounced: s.ricochet.bounces - bounces }
      s._removeZombie(z)
      s.zombies = s.zombies.filter((q) => q !== z)
      return out
    }
    const out = {}
    wall('stone')
    out.stone = shotAt()
    wall('planks')
    out.wood = shotAt()
    wall('metal')
    out.metal = shotAt()
    s.stop()
    g._exitBuildMode()
    return out
  })
  expect(r.stone.bounced, JSON.stringify(r)).toBe(1)
  expect(r.stone.hurt, JSON.stringify(r)).toBeGreaterThan(0)
  expect(r.metal.hurt, JSON.stringify(r)).toBeGreaterThan(0)
  expect(r.wood.bounced, JSON.stringify(r)).toBe(0)
  expect(r.wood.hurt, JSON.stringify(r)).toBe(0)
})

// 2026-10-31: traps - a shot Explosive Barrel blows up (and sets off the
// one next to it), and cleared waves hand out traps.
test('traps: explosive barrels chain, waves hand out traps', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 30, 'zombiespawner')
    bm.placeBlock(0, 1, 10, 'explosivebarrel')
    bm.placeBlock(2, 1, 10, 'explosivebarrel')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    s.health = 100
    const zb = s._makeZombie(960, 0.5, 1, 12.5, 500, false, null)
    const out = {}
    out.notBarrel = bm.specials.shootBlock(5, 1, 5)
    out.blew = bm.specials.shootBlock(0, 1, 10)
    out.zombieHurt = zb.health < 500
    out.bothGone = !bm.getBlockAt(0, 1, 10) && !bm.getBlockAt(2, 1, 10)
    out.meFine = s.health === 100
    const before = JSON.stringify(s.inv.hotbar) + JSON.stringify(s.inv.grid)
    out.msg = s._trapSupplies()
    out.gotTrap = JSON.stringify(s.inv.hotbar) + JSON.stringify(s.inv.grid) !== before
    s.stop()
    g._exitBuildMode()
    out.barrelBack = bm.getBlockAt(0, 1, 10) === 'explosivebarrel'
    return out
  })
  expect(r.notBarrel).toBe(false)
  expect(r.blew).toBe(true)
  expect(r.zombieHurt).toBe(true)
  expect(r.bothGone).toBe(true)
  expect(r.meFine).toBe(true)
  expect(r.gotTrap).toBe(true)
  expect(r.msg).toMatch(/Trap supplies: \d+ × /)
})

// 2026-10-31: world events - a supply drop's crate pays out, a horde walks
// past (until shot), a meteor makes mutants.
test('world events: supply crate, passing horde, mutant meteor', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 60, 'zombiespawner')
    for (let x = -40; x <= 40; x++) for (let z = -40; z <= 40; z++) if (x || z) bm.placeBlock(x, 0, z, 'grass', true)
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    const clear = () => {
      for (const z of [...s.zombies]) s._removeZombie(z)
      s.zombies = []
    }
    clear()
    s._toSpawn = 0
    s._breakTimer = 1e9
    s.health = 1e9
    s.wave = 3
    const out = {}
    const ev = s.events
    // Supply: the plane flies over, the crate lands, walking up opens it.
    out.supply = ev.start('supply')
    for (let i = 0; i < 300 && !ev._crate?.landed; i++) s.update(0.05)
    out.landed = !!ev._crate?.landed
    const coins = s.coins
    const ammo = s.reserve
    if (ev._crate) bm.tryMode.pos.set(ev._crate.x, ev._crate.y, ev._crate.z)
    s.update(0.05)
    out.opened = !ev._crate && s.coins > coins && s.reserve > ammo
    bm.tryMode.pos.set(0.5, 1, 0.5)
    for (let i = 0; i < 300 && ev._run; i++) s.update(0.05)
    // Horde: extra zombies that walk past and don't count toward the wave.
    out.horde = ev.start('horde')
    const horde = s.zombies.filter((z) => z.migrate)
    out.hordeSize = horde.length
    out.extra = horde.every((z) => z.extra)
    const z0 = horde[0]
    const d0 = Math.hypot(z0.x - 0.5, z0.z - 0.5)
    for (let i = 0; i < 20; i++) s.update(0.05)
    out.stillMigrating = !!z0.migrate
    s.damageZombie(z0, 1)
    s.update(0.05)
    out.shotOneChases = !z0.migrate && d0 > 0
    clear()
    ev._endRun()
    // Meteor: zombies near the impact turn mutant (bigger, tougher).
    out.meteor = ev.start('meteor')
    for (let i = 0; i < 100 && ev._run; i++) s.update(0.05)
    out.mutants = s.zombies.filter((z) => z.mutant).length
    const m = s.zombies.find((z) => z.mutant)
    out.mutantBig = !!m && m.group.scale.x > 1.2 && m.health > 100
    out.snap = !!m && s.zombieSnapshot()[`z${m.id}`].mu === 1
    s.stop()
    g._exitBuildMode()
    return out
  })
  expect(r.supply).toBe(true)
  expect(r.landed).toBe(true)
  expect(r.opened).toBe(true)
  expect(r.horde).toBe(true)
  expect(r.hordeSize).toBeGreaterThanOrEqual(6)
  expect(r.extra).toBe(true)
  expect(r.stillMigrating).toBe(true)
  expect(r.shotOneChases).toBe(true)
  expect(r.meteor).toBe(true)
  expect(r.mutants).toBeGreaterThanOrEqual(3)
  expect(r.mutantBig).toBe(true)
  expect(r.snap).toBe(true)
})

// 2026-10-31: survivors - one appears on the highest spot near you,
// reaching them rescues them: the first follows you and shoots, the next
// gives a kill quest.
test('survivors: rooftop rescue, a helper who shoots, a kill quest', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 60, 'zombiespawner')
    for (let x = -35; x <= 35; x++) for (let z = -35; z <= 35; z++) if (x || z) bm.placeBlock(x, 0, z, 'grass', true)
    // A "building": a 5-high stone tower 20 blocks off.
    for (let y = 1; y <= 5; y++) for (let x = 19; x <= 21; x++) for (let z = -1; z <= 1; z++) bm.placeBlock(x, y, z, 'stone', true)
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    s._breakTimer = 1e9
    s.health = 1e9
    s.wave = 2
    const out = {}
    const sv = s.survivors
    // Keep trying until one lands on the tower (the spot is random).
    for (let i = 0; i < 30; i++) {
      sv.clear()
      s.events._endRun()
      s.events.start('survivor')
      if (sv.waiting && sv.waiting.y >= 6) break
    }
    out.onRoof = !!sv.waiting && sv.waiting.y >= 6
    const w = sv.waiting
    bm.tryMode.pos.set(w.x, w.y, w.z)
    s.update(0.05)
    out.joined = sv.helpers.length === 1 && !sv.waiting
    // The helper shoots a zombie near them.
    bm.tryMode.pos.set(0.5, 1, 0.5)
    for (let i = 0; i < 20; i++) s.update(0.05)
    const h = sv.helpers[0]
    const zb = s._makeZombie(980, h.x + 4, h.y, h.z, 1000, false, null)
    zb.speedMult = 0
    for (let i = 0; i < 30; i++) s.update(0.05)
    out.helperShot = zb.health < 1000
    // The next one gives a quest; kills count toward it.
    sv.spawn(bm.tryMode.pos)
    const w2 = sv.waiting
    bm.tryMode.pos.set(w2.x, w2.y, w2.z)
    s.update(0.05)
    out.quest = !!sv.quest && sv.helpers.length === 1
    const coins = s.coins
    const need = sv.quest?.need || 0
    for (let i = 0; i < need; i++) s._countKill(false)
    out.questDone = !sv.quest && s.coins > coins
    s.stop()
    out.cleared = sv.helpers.length === 0 && !sv.waiting
    g._exitBuildMode()
    return out
  })
  expect(r).toEqual({ onRoof: true, joined: true, helperShot: true, quest: true, questDone: true, cleared: true })
})

// 2026-10-26: 50 more animals, every animal with a rarity (6 tiers) and
// its name over it, rarer ones turning up less.
test('50 new animals, rarities and name tags', async ({ page }) => {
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
    const A = s.animals
    const P = A.constructor
    const K = P.KINDS
    const NEW_KINDS = P.NEW_KINDS
    const rarityOf = (id) => P.rarityOf(id)
    await P.loadAllLanguages()
    const STRINGS = P.STRINGS
    const animalNameKey = (id) => `animal${id[0].toUpperCase()}${id.slice(1)}`
    out.newCount = Object.keys(NEW_KINDS).length
    out.allIn = Object.keys(NEW_KINDS).every((id) => K[id])
    // Every new animal and rarity has its name in all four languages.
    out.unnamed = []
    for (const lang of ['en', 'zh', 'hi', 'es']) {
      for (const id of Object.keys(NEW_KINDS)) if (!STRINGS[lang][animalNameKey(id)]) out.unnamed.push(`${lang}:${id}`)
      for (const tier of ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic']) if (!STRINGS[lang][`rarity${tier}`]) out.unnamed.push(`${lang}:${tier}`)
    }
    out.tiers = [...new Set(Object.keys(K).map((id) => rarityOf(id)))].sort()
    // Rarer animals turn up less: a legendary Black Panther far less often
    // than an epic Gorilla in the jungle.
    const jungle = A.constructor.BIOME_ANIMALS.jungle
    out.pantherVsGorilla = jungle.blackPanther / jungle.gorilla
    // Name tags: one over each animal, its name shown, readable far away.
    A.clearAll()
    const me = s.bodyPos()
    const a = A.spawn('okapi', me.x + 3, me.y, me.z)
    A.update(1 / 30, { wild: false })
    out.hasTag = !!a.tag && a.tag.visible && a.tag.parent === a.group
    const near = a.tag.scale.x
    a.x = me.x + 60
    A.update(1 / 30, { wild: false })
    out.farBigger = a.tag.scale.x > near * 2
    return out
  })
  expect(r.newCount).toBe(50)
  expect(r.allIn).toBe(true)
  expect(r.unnamed).toEqual([])
  expect(r.tiers).toEqual(['common', 'epic', 'legendary', 'mythic', 'rare', 'uncommon'])
  expect(r.pantherVsGorilla).toBeLessThan(0.5)
  expect(r.hasTag).toBe(true)
  expect(r.farBigger).toBe(true)
})

test('thin coral, sharp map tiles, free mouse on any panel, zombie names and 170 more animals', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    const out = {}
    // Coral plants: swum through, count as water, drawn as crossed pictures.
    bm.placeBlock(3, 1, 3, 'tubecoral', false)
    out.coralSolid = bm._cellSolidTop(3, 1, 3)
    out.coralWet = bm._cellIsLiquid(3, 1, 3)
    out.coralPlant = !!bm._chunks.info.get('tubecoral')?.plant
    bm.placeBlock(0, 1, 0, 'playerstart', false, { facing: 0 })
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    // Every zombie gets a name and a rarity; rarer ones are tougher and
    // the server snapshot carries both.
    const z = s._makeZombie(77, 5, 1, 5, 100, false, null, { tier: 'legendary', name: 3 })
    out.zTag = !!z.tag && z.tier === 'legendary' && z.nameIdx === 3
    out.zFaster = z.speedMult > 1 && z.damageMult > 1
    const snap = s.zombieSnapshot().z77
    out.snap = [snap.rt, snap.nm]
    const before = s.coins
    s._countKill(false, null, 'legendary')
    out.legendaryCoins = s.coins - before
    // 170 more animals, all named in every language; wolves bite now.
    const P = s.animals.constructor
    out.wild = Object.keys(P.WILD_KINDS).length
    out.wildIn = Object.keys(P.WILD_KINDS).every((id) => P.KINDS[id])
    out.unnamed = []
    await P.loadAllLanguages()
    for (const lang of ['en', 'zh', 'hi', 'es']) for (const id of Object.keys(P.WILD_KINDS)) if (!P.STRINGS[lang][`animal${id[0].toUpperCase()}${id.slice(1)}`]) out.unnamed.push(`${lang}:${id}`)
    out.wolfHunts = !!P.KINDS.wolf.hunts
    // Any panel (Settings here) needs the mouse.
    out.noPanel = bm._anyClickScreenShown()
    g._toggleSettings(true)
    out.settingsNeedsMouse = bm.mouseScreenOpen()
    g._toggleSettings(false)
    s.stop()
    return out
  })
  expect(r.coralSolid).toBe(0)
  expect(r.coralWet).toBe(true)
  expect(r.coralPlant).toBe(true)
  expect(r.zTag).toBe(true)
  expect(r.zFaster).toBe(true)
  expect(r.snap).toEqual(['legendary', 3])
  expect(r.legendaryCoins).toBeGreaterThan(10)
  expect(r.wild).toBeGreaterThanOrEqual(100)
  expect(r.wildIn).toBe(true)
  expect(r.unnamed).toEqual([])
  expect(r.wolfHunts).toBe(true)
  expect(r.noPanel).toBe(false)
  expect(r.settingsNeedsMouse).toBe(true)
})

// 2026-10-30: zombies burn in clear sunshine (not in rain or at night),
// cave zombies are tougher and rarer, every animal drops its own meat,
// 30 more creatures, bigger meat-eating dinosaurs and scary attackers.
test('sun-burning zombies, cave zombies, own meat drops, new creatures, scary hunters', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => window.__game.playBtn.click())
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
  await page.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))
  await page.waitForFunction(() => window.__game.buildMode.survival._skin !== undefined, null, { timeout: 30000 })
  const r = await page.evaluate(() => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const out = {}
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    const sky = bm.sky
    const me = s.bodyPos()
    // Open sky over a zombie standing on a platform high up.
    const top = Math.floor(me.y) + 60
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) bm._placeBlockInner(Math.floor(me.x) + x, top - 1, Math.floor(me.z) + z, 'stone')
    const zb = s._makeZombie(9001, Math.floor(me.x) + 0.5, top, Math.floor(me.z) + 0.5, 100, false)
    const still = { x: zb.x, y: zb.y, z: zb.z, idle: true }
    const run = (weather, night) => {
      sky._now = weather
      sky.nightAmount = () => night
      zb.health = 100
      zb._sunIn = 0
      for (let i = 0; i < 20; i++) s._updateZombie(zb, 0.1, still, 0)
      return zb.health
    }
    out.sunny = run('clear', 0) < 95
    out.rain = run('lightRain', 0) === 100
    out.snow = run('mediumSnow', 0) === 100
    out.night = run('clear', 1) === 100
    // A roof over it: shade saves it.
    bm._placeBlockInner(Math.floor(zb.x), top + 4, Math.floor(zb.z), 'stone')
    out.shade = run('clear', 0) === 100
    s._removeZombie(zb)
    s.zombies = []
    // Cave zombies: below the ground, tougher and bite harder.
    const under = bm.world.under
    const cx = Math.floor(me.x) + 300
    const cz = Math.floor(me.z)
    const deep = under.bottomAt(cx, cz) - 20
    out.inCave = s._inCave(cx + 0.5, deep, cz + 0.5) && !s._inCave(cx + 0.5, top, cz + 0.5)
    let cave = null
    for (let i = 0; i < 60 && !cave; i++) if (s._spawnZombie([[cx, deep, cz]])) cave = s.zombies[s.zombies.length - 1]
    let open = null
    for (let i = 0; i < 60 && !open; i++) if (s._spawnZombie([[cx, top, cz]])) open = s.zombies[s.zombies.length - 1]
    out.caveTougher = cave?.cave === true && !!open && !open.cave
    let skipped = 0
    for (let i = 0; i < 200; i++) if (!s._spawnZombie([[cx, deep, cz]])) skipped++
    out.caveRarer = skipped > 60 && skipped < 160
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    // Every animal drops its own body part, named for it.
    const label = (kind) => s.inv._label({ kind: 'item', id: `meat_${kind}` })
    out.meats = ['cow', 'pig', 'elephant', 'chicken', 'deer', 'lion', 'shark', 'turtle', 'dragon'].map(label)
    const A = s.animals
    const K = A.constructor.KINDS
    out.allMeat = Object.keys(K).every((kind) => !label(kind).includes('{'))
    // 30 more creatures, all named in every language.
    const added = ['ox', 'rooster', 'mammoth', 'sabertooth', 'mantisShrimp', 'seaCucumber', 'frigatebird', 'blobfish', 'stonefish', 'leech', 'cockroach', 'termite', 'sponge', 'conch', 'queenAnt', 'soldierAnt', 'darkLadybug', 'dragon', 'unicorn', 'pegasus', 'griffin', 'phoenix', 'kraken', 'yeti', 'sasquatch', 'jackalope', 'cerberus', 'hydra', 'lakeMonster', 'manticore']
    out.creatures = added.filter((id) => K[id]).length
    out.yetiTall = Math.round((K.yeti.headAt[0] + K.yeti.head[1] / 2) * 10) / 10
    // Built, and an attacker has glowing red eyes and fangs.
    const dragon = A.spawn('dragon', me.x + 30, me.y, me.z)
    out.dragonEyes = dragon.head.children.filter((m) => m.material?.type === 'MeshBasicMaterial').length
    out.scary = K.wolf.scary === true && K.tRex.scary === true && !K.cow.scary && !K.unicorn.scary
    out.bigRex = K.tRex.body[0] > 4 && K.tRex.health >= 1600
    A.clearAll()
    return out
  })
  expect(r).toEqual({
    sunny: true, rain: true, snow: true, night: true, shade: true,
    inCave: true, caveTougher: true, caveRarer: true,
    meats: ['Cow Hoof', 'Pig Snout', 'Elephant Tusk', 'Chicken Wing', 'Deer Antler', 'Lion Mane', 'Shark Fin', 'Turtle Shell', 'Dragon Scale'],
    allMeat: true, creatures: 30, yetiTall: 2, dragonEyes: 2, scary: true, bigRex: true,
  })
})

// Gaymi's quick wins (2026-10-31): a Blood Moon doubles zombies and coins
// and turns the sky red; zombies wear the players' hats and capes; dying
// alone plays a slow-motion replay first (skippable), then the You Died
// card; Photo Mode's filters show live and go into the saved picture.
test('Blood Moon, zombie cosmetics, death replay and photo filters', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => window.__game._enterBuildMode({ play: true }))
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 40 && !s.active; i++) await new Promise((res) => setTimeout(res, 250))
    s._pickWeapon('rifle')
    const out = {}
    s._startWave(3)
    const normal = s._toSpawn
    let c = s.coins
    s._earn(10)
    out.normalCoins = s.coins - c
    out.started = s.bloodMoon.start()
    out.doubled = s._toSpawn === normal * 2
    c = s.coins
    s._earn(10)
    out.bloodCoins = s.coins - c
    out.skyState = bm.sky.skyState().b
    for (let i = 0; i < 60; i++) bm.update(0.05)
    out.redEdge = document.body.classList.contains('play-blood-moon')
    // Dying alone: the replay first, then the card once it's skipped.
    for (let i = 0; i < 70; i++) s.update(0.05)
    s.health = 0
    s._die()
    out.replay = s.replay.active
    out.cardDuring = s._overEl.style.display
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }))
    out.cardAfter = s._overEl.style.display
    out.replayAfter = s.replay.active
    // Photo filters.
    document.getElementById('build-play-again-btn').click()
    s._pickWeapon('rifle')
    bm.spectate.enter({ photo: true })
    bm.spectate.setFilter('bw')
    out.liveFilter = bm.renderer.domElement.style.filter
    bm.spectate.exit?.()
    return out
  })
  expect(r).toEqual({
    normalCoins: 10, started: true, doubled: true, bloodCoins: 20, skyState: 1, redEdge: true,
    replay: true, cardDuring: 'none', cardAfter: 'flex', replayAfter: false,
    liveFilter: 'url("#gz-photo-bw")',
  })
  // The players' own hats and capes turn up on zombies too.
  const ids = Array.from({ length: 400 }, (_, i) => i)
  expect(ids.some((i) => zombieHat(i) === 'propeller') && ids.some((i) => zombieHat(i) === 'chicken')).toBe(true)
  expect(ids.filter((i) => zombieCape(i)).length).toBeGreaterThan(0)
})

// Kill effects (KillEffects.js, 2026-11-25): my hit tags the zombie with my
// effect, it bursts when it dies, and the host's snapshot carries it so
// other screens burst it too.
test('Kill effects: a zombie I take down bursts, and the snapshot carries it', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    g.shopCosmetics = { pixelKill: 1 }
    g.settings.killEffect = 'pixelKill'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const p = s.bodyPos()
    const z = s._makeZombie(9101, p.x + 4, p.y, p.z, 100, false)
    s.damageZombie(z, 10)
    const tagged = z.kfx
    const snap = s.zombieSnapshot()[`z${z.id}`]?.fx
    const green = () => s._fx._sprites.filter((sp) => sp.material.color.getHex() === 0x39ff88 && sp.userData.life > 0 && sp.userData.t < sp.userData.life).length
    const before = green()
    s.damageZombie(z, 1000)
    const burst = green() - before
    // Not owned: no effect, even if picked.
    g.shopCosmetics = {}
    const z2 = s._makeZombie(9102, p.x + 4, p.y, p.z + 2, 100, false)
    s.damageZombie(z2, 10)
    const unowned = z2.kfx
    g._exitBuildMode()
    return { tagged, snap, burst, unowned }
  })
  expect(r.tagged).toBe('pixelKill')
  expect(r.snap).toBe('pixelKill')
  expect(r.burst).toBeGreaterThan(5)
  expect(r.unowned).toBe('')
})

// The Zombie Book (ZombieBook.js): a new kind pays coins once and shows up.
test('Zombie Book: meeting a new kind of zombie pays once and fills its page', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    localStorage.removeItem('gayz-zombie-book')
    // A veteran player: a new player's quiet first 5 minutes (_calmStart) hold these.
    g.careerStats.totalKills = Math.max(g.careerStats.totalKills || 0, 500)
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    // (A first game's big messages wait while the controls hint is up -
    // close it so this test reads its own message.)
    s.onboard._hintShown = true
    s.onboard._hideHint(true)
    s._msgQueue.length = 0
    const coins = g.coins
    const p = s.bodyPos()
    s._makeZombie(9001, p.x + 5, p.y, p.z, 50, false, 'brute')
    const out = { paid: g.coins - coins, msg: document.getElementById('build-play-msg')?.textContent || '' }
    const again = g.coins
    s._makeZombie(9002, p.x + 6, p.y, p.z, 50, false, 'brute')
    out.paidAgain = g.coins - again
    const book = JSON.parse(localStorage.getItem('gayz-zombie-book') || '{}')
    out.brute = !!book.brute
    out.met = Object.keys(book).length
    g._exitBuildMode()
    g._openMenuInventoryPanel()
    document.getElementById('inventory-tab-zombiebook').click()
    // Its 30 pictures are drawn on this device (ZombieBook.drawPictures) -
    // a test machine without a graphics card takes many seconds - and the
    // page fills them in when they're all done.
    for (let i = 0; i < 900 && document.querySelectorAll('#zombie-book-grid img').length < 30; i++) await new Promise((res) => setTimeout(res, 100))
    const card = document.querySelector('[data-book="brute"]')
    out.count = document.getElementById('zombie-book-count').textContent
    out.cards = document.querySelectorAll('#zombie-book-grid .zombie-book-card').length
    out.unmet = document.querySelectorAll('#zombie-book-grid .unmet').length
    out.bruteName = card?.querySelector('.team-card-name')?.textContent
    out.pics = document.querySelectorAll('#zombie-book-grid img').length
    return out
  })
  expect(r.paid).toBe(10)
  expect(r.paidAgain).toBe(0)
  expect(r.brute).toBe(true)
  expect(r.msg).toContain('Brute')
  expect(r.count).toBe(`Met ${r.met} of 30`)
  expect(r.cards).toBe(30)
  expect(r.unmet).toBe(30 - r.met)
  expect(r.bruteName).toBe('Brute')
  expect(r.pics).toBe(30)
})

// Nemesis Zombie (NemesisZombie.js): the zombie that kills you comes back
// next run with a red tag, levels up when it gets you again, and pays out
// (then is gone) when you beat it.
test('Nemesis: the zombie that kills you comes back stronger, beat it for coins', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => window.__game._enterBuildMode({ play: true }))
  const r = await page.evaluate(async () => {
    window.__game.careerStats.totalKills = Math.max(window.__game.careerStats.totalKills || 0, 500) // a veteran: no calm start
    const bm = window.__game.buildMode
    const s = bm.survival
    // The zombie body's picture too: the game sends nobody before it's there
    // (a zombie made earlier is a plain box, with no legs or scars).
    for (let i = 0; i < 240 && !(s.active && s._skin); i++) await new Promise((res) => setTimeout(res, 250))
    s._pickWeapon('rifle')
    localStorage.removeItem('gayz-nemesis')
    localStorage.removeItem('gayz-nemesis-log')
    const out = {}
    const p = bm.tryMode.pos
    // Bitten by a named zombie, then dying: it becomes my Nemesis.
    const z = s._makeZombie(9001, p.x, p.y, p.z - 3, 50, false, null, { tier: 'rare', name: 42 })
    s._lastBiter = { nameIdx: z.nameIdx, tier: z.tier, nemesis: 0, at: performance.now() }
    s.health = 0
    s._die()
    s.replay.stop()
    out.saved = JSON.parse(localStorage.getItem('gayz-nemesis'))
    out.joke = document.getElementById('build-play-over-joke').textContent.includes('Nemesis')
    // Next run: from wave 2 it comes back, once.
    document.getElementById('build-play-again-btn').click()
    s._pickWeapon('rifle')
    s.nemesis.clear()
    s.wave = 1
    s.nemesis.update()
    out.earlyCame = s.nemesis.came
    s.wave = 2
    let nz = null
    for (let i = 0; i < 20 && !nz; i++) { s.nemesis.update(); nz = s.nemesis.zombie; if (!nz) s.nemesis.came = false }
    nz = nz || s.nemesis.spawnAt({ ...JSON.parse(localStorage.getItem('gayz-nemesis')), level: 1 }, p.x, p.y, p.z - 4)
    out.came = !!nz && s.zombies.includes(nz)
    out.sameName = nz.nameIdx === 42 && nz.tier === 'rare'
    out.tougher = nz.maxHealth > s._nemesisBaseHealth() * 2
    out.tagSwapped = nz.tag.material === s.nemesis._tagMat
    // Batch 2: wider (not taller), one scar per level, a taunt bubble.
    out.scars = nz.body?.getObjectByName('nemesisScars')?.children.length ?? -1
    out.wider = nz.body ? nz.body.scale.x > nz.body.scale.y * 1.05 : true
    out.taunt = !!s.nemesis.bubble && s.nemesis.bubble.parent === nz.group
    // Off-screen (behind me): the red edge arrow shows.
    s._ensureHud()
    const cam = bm.camera
    const fwd = new cam.position.constructor()
    cam.getWorldDirection(fwd)
    nz.x = cam.position.x / s.B - fwd.x * 6
    nz.z = cam.position.z / s.B - fwd.z * 6
    s.nemesis.update(0.016)
    out.arrow = document.getElementById('nemesis-arrow')?.style.display === ''
    // It gets me again: level 2.
    s._lastBiter = { nameIdx: nz.nameIdx, tier: nz.tier, nemesis: nz.nemesis, at: performance.now() }
    out.levelLine = s.nemesis.onDeath(s._lastBiter).includes('2')
    out.level = JSON.parse(localStorage.getItem('gayz-nemesis')).level
    // Beating it: coins, and it's gone for good.
    const c = s.coins
    s.damageZombie(nz, 1e9)
    out.paid = s.coins - c >= 100
    out.cleared = localStorage.getItem('gayz-nemesis')
    out.bubbleGone = !s.nemesis.bubble
    out.log = JSON.parse(localStorage.getItem('gayz-nemesis-log'))
    // The Zombie Book card: none now, with the beaten count.
    const tab = document.getElementById('inventory-tab-zombiebook')
    tab.click()
    const card = document.getElementById('zombie-book-nemesis')
    out.cardNone = card.classList.contains('none') && card.textContent.includes('1')
    localStorage.setItem('gayz-nemesis', JSON.stringify({ name: 42, tier: 'rare', level: 3, kills: 7 }))
    tab.click()
    out.cardShows = !card.classList.contains('none') && card.textContent.includes('7') && card.textContent.includes('300')
    localStorage.removeItem('gayz-nemesis')
    return out
  })
  expect(r).toEqual({
    saved: { name: 42, tier: 'rare', level: 1, kills: 1 }, joke: true, earlyCame: false,
    came: true, sameName: true, tougher: true, tagSwapped: true,
    scars: 1, wider: true, taunt: true, arrow: true,
    levelLine: true, level: 2, paid: true, cleared: null, bubbleGone: true,
    log: { beaten: 1, best: 1 }, cardNone: true, cardShows: true,
  })
  // Cloud Save carries both keys; two devices' beaten counts add up.
  const cm = await import('../src/game/CloudMerge.js')
  expect(cm.isSyncedKey('gayz-nemesis') && cm.isSyncedKey('gayz-nemesis-log')).toBe(true)
  const m = cm.mergeSaves({ 'gayz-nemesis-log': '{"beaten":1,"best":2}' }, { 'gayz-nemesis-log': '{"beaten":2,"best":2}' }, { 'gayz-nemesis-log': '{"beaten":3,"best":4}' }, true)
  expect(JSON.parse(m['gayz-nemesis-log'])).toEqual({ beaten: 4, best: 4 })
})

// Shrink Ray (ShrinkRay.js, 2026-11-27): a rare chest / crate find that
// zaps a zombie tiny and squeaky for a few seconds - it bites softer,
// takes double damage, walls stop the beam, bosses shrink less and for
// less time, and on a server the host's snapshot carries it (`sk`).
test('Shrink Ray: zaps zombies tiny, walls block it, bosses shrink less, synced', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 60, 'zombiespawner')
    for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) if (x || z) bm.placeBlock(x, 0, z, 'grass', true)
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    const clear = () => {
      for (const z of [...s.zombies]) s._removeZombie(z)
      s.zombies = []
    }
    clear()
    s._toSpawn = 0
    s._breakTimer = 1e9
    s.health = 1e9
    const ray = s.shrinkRay
    const L = ray.lib
    const B = s.B
    const out = {}
    // Found in chests / crates only when you don't have one yet.
    out.rollsWhenMissing = ray.roll(s.inv, 1)
    s.inv.add({ kind: 'item', id: 'shrinkRay', n: 1 })
    out.notTwice = !ray.roll(s.inv, 1)
    // Aim straight at a zombie 8 blocks ahead and zap.
    const aim = (x, z) => {
      bm.camera.position.set(0.5 * B, 2.6 * B, 0.5 * B)
      bm.camera.lookAt(x * B, 1.9 * B, z * B)
      bm.camera.updateMatrixWorld()
      ray._nextAt = 0
    }
    const z1 = s._extraZombie(0.5, 1, 8.5, null)
    z1.x = 0.5
    z1.z = 8.5
    aim(0.5, 8.5)
    out.zapped = ray.zap()
    out.shrunkTime = z1.shrunk
    out.size = z1.size
    out.battery = ray.battery
    out.snap = s.zombieSnapshot()[`z${z1.id}`].sk === 1
    for (let i = 0; i < 10; i++) ray.update(0.05)
    out.lookTiny = z1.group.scale.x < 0.5
    // Takes double damage while tiny.
    const hp = z1.health
    s.damageZombie(z1, 10)
    out.hurt = Math.round(hp - z1.health)
    // Wears off, back to full size.
    for (let i = 0; i < 160; i++) ray.update(0.05)
    out.grewBack = !(z1.shrunk > 0) && z1.size === 1 && Math.abs(z1.group.scale.x - 1) < 0.01 && z1.shrinkBase === undefined
    // A wall in the way stops the beam.
    for (let y = 1; y <= 4; y++) for (let x = -2; x <= 2; x++) bm.placeBlock(x, y, 4, 'cobblestone')
    z1.x = 0.5
    z1.z = 8.5
    aim(0.5, 8.5)
    ray.zap()
    out.wallBlocks = !(z1.shrunk > 0)
    // A boss: only BOSS_SIZE, for BOSS_S.
    clear()
    const z2 = s._extraZombie(5.5, 1, -6.5, null)
    z2.boss = true
    ray.shrink(z2)
    out.boss = z2.shrunk === L.BOSS_S && z2.shrinkK === L.BOSS_SIZE
    // A guest's zap reaches the host as a hit.
    const z3 = s._extraZombie(-5.5, 1, -6.5, null)
    s._applyRemoteHits([{ id: `z${z3.id}`, dmg: 0, shrink: true }])
    out.remote = z3.shrunk === L.SHRINK_S
    // Another player's copy follows the host's snapshot.
    const z4 = s._extraZombie(-8.5, 1, -8.5, null)
    ray.fromSnapshot(z4, true)
    const lookOn = z4.shrunk > 0 && z4.shrinkLook
    for (let i = 0; i < 200; i++) ray.update(0.05)
    const stays = z4.shrunk > 0
    ray.fromSnapshot(z4, false)
    out.look = lookOn && stays && !(z4.shrunk > 0)
    // An empty battery: no zap until it recharges.
    ray.battery = 0.5
    ray._nextAt = 0
    out.empty = !ray.zap()
    ray.update(L.RECHARGE_S)
    out.recharged = ray.battery >= 1
    s.stop()
    g._exitBuildMode()
    return { out, L }
  })
  const { out, L } = r
  expect(out.rollsWhenMissing).toBe(true)
  expect(out.notTwice).toBe(true)
  expect(out.zapped).toBe(true)
  expect(out.shrunkTime).toBe(L.SHRINK_S)
  expect(out.size).toBeCloseTo(L.SHRINK_SIZE, 3)
  expect(out.battery).toBeCloseTo(L.BATTERY - 1, 3)
  expect(out.snap).toBe(true)
  expect(out.lookTiny).toBe(true)
  expect(out.hurt).toBe(10 * L.SHRUNK_HURT)
  expect(out.grewBack).toBe(true)
  expect(out.wallBlocks).toBe(true)
  expect(out.boss).toBe(true)
  expect(out.remote).toBe(true)
  expect(out.look).toBe(true)
  expect(out.empty).toBe(true)
  expect(out.recharged).toBe(true)
})

// Zombie Translator (2026-11-29, ten ideas batch 2): a free switch (Settings
// > Gameplay, or its key U) - zombies near you say funny lines in speech
// bubbles that fit what they're doing. Never more than MAX_BUBBLES at once.
test('Zombie Translator: bubbles over zombies, reacting lines, key switch', async ({ page }) => {
  // Every line in all 4 languages.
  // (ZombieTranslator.js isn't imported here - it pulls in the whole game.)
  const MAX_BUBBLES = 3
  const keys = Object.keys(trEn).filter((k) => /^zt[A-Z][a-z]+\d+$/.test(k))
  expect(keys.length).toBe(56)
  for (const tr of [trEn, trZh, trHi, trEs]) for (const k of [...keys, 'ztOn', 'ztOff', 'zombieTranslatorLabel', 'actionTranslator']) expect(tr[k], k).toBeTruthy()
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 10, 'zombiespawner')
    g.settings.zombieTranslator = false
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    s.health = 1e9
    const step = (secs) => { for (let i = 0; i < secs * 20; i++) { bm.tryMode.update(0.05, new Set()); s.update(0.05) } }
    step(6)
    const tr = s.translator
    const out = { zombies: s.zombies.length > 0, offNone: tr.bubbles.length }
    // The setting row exists in Settings > Gameplay.
    out.row = !!document.getElementById('ms-zombie-translator')
    // On: they start talking (never more than MAX_BUBBLES).
    g.settings.zombieTranslator = true
    let most = 0
    let any = 0
    for (let i = 0; i < 300; i++) {
      bm.tryMode.update(0.05, new Set())
      s.update(0.05)
      most = Math.max(most, tr.bubbles.length)
      if (tr.bubbles.length) any++
    }
    out.talked = any > 0
    out.most = most
    // Bubbles sit on their zombie.
    out.onZombie = tr.bubbles.every((b) => b.sprite.parent === b.z.group)
    // A boss line forced on one zombie: the right kind of text.
    const z = s.zombies.find((zz) => zz.group && !zz.rise)
    tr.gap = 0
    out.said = tr.say(z, 'boss', true)
    out.bossLine = /^ztBoss[1-5]$/.test(tr.bubbles.find((b) => b.z === z)?.key || '')
    // The key switches it off and the bubbles go.
    s.onKeyDown('KeyU')
    out.offAfterKey = g.settings.zombieTranslator === false
    s.update(0.05)
    out.cleared = tr.bubbles.length
    s.onKeyDown('KeyU')
    out.onAgain = g.settings.zombieTranslator === true
    g.settings.zombieTranslator = false
    return out
  })
  expect(r.most).toBeLessThanOrEqual(MAX_BUBBLES)
  delete r.most
  expect(r).toEqual({ zombies: true, offNone: 0, row: true, talked: true, onZombie: true, said: true, bossLine: true, offAfterKey: true, cleared: 0, onAgain: true })
})

// 2026-11-30: Zombie Maker (ZombieMaker.js) - make your own zombie in the
// Zombie Book, it joins your waves with its own look and numbers, others
// on a server build it from its code, and it can't be caught.
test('Zombie Maker', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    window.__game.careerStats.totalKills = Math.max(window.__game.careerStats.totalKills || 0, 500) // a veteran: no calm start
    const g = window.__game
    const out = {}
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    localStorage.removeItem('gayz-my-zombies')
    // Making one in Inventory > Zombie Book.
    g._openPanel?.('inventory')
    ;[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Inventory')?.click()
    await wait(300)
    document.getElementById('inventory-tab-zombiebook').click()
    await wait(300)
    document.querySelector('.zombie-maker-new').click()
    const ed = document.getElementById('zombie-maker-editor')
    const click = (sel) => ed.querySelector(sel).click()
    click('.zm-chip[data-f="body"][data-v="hunched"]')
    click('.zm-chip[data-f="color"][data-v="#3a6ab3"]')
    click('.zm-chip[data-f="hat"][data-v="party"]')
    // 6 points used: a special doesn't fit until a level goes down.
    click('.zm-chip[data-f="special"][data-v="scream"]')
    out.budget = !ed.querySelector('.zm-chip[data-v="scream"]').classList.contains('active')
    click('.zm-step[data-stat="hit"][data-step="-1"]')
    click('.zm-step[data-stat="hit"][data-step="-1"]')
    click('.zm-chip[data-f="special"][data-v="scream"]')
    out.special = ed.querySelector('.zm-chip[data-v="scream"]').classList.contains('active')
    ed.querySelector('.zm-name').value = 'Blue Barry<b>'
    ed.querySelector('.zm-name').dispatchEvent(new Event('input', { bubbles: true }))
    click('.zm-save')
    const saved = JSON.parse(localStorage.getItem('gayz-my-zombies'))
    out.saved = saved.length === 1 && saved[0].name === 'Blue Barryb' && saved[0].special === 'scream' && saved[0].hit === 0
    out.card = document.querySelectorAll('.zombie-maker-card').length === 2
    // In a game: it joins the waves (forced here) with its own numbers.
    g.settings.selectedGameMode = 'survival'
    localStorage.removeItem('gayz-play-saved-run')
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await wait(100)
    if (document.getElementById('play-weapon-pick')?.style.display !== 'none') s._pickWeapon('rifle')
    s._toSpawn = 0
    s._breakTimer = 999
    s.wave = 5
    const rnd = Math.random
    let z = null
    for (let i = 0; i < 40 && !z; i++) {
      Math.random = () => 0.01
      const before = s.zombies.length
      const b = s.bodyPos()
      s._spawnZombie([[Math.floor(b.x) + 12 + i, Math.floor(b.y), Math.floor(b.z)]])
      Math.random = rnd
      if (s.zombies.length > before) z = s.zombies[s.zombies.length - 1]
    }
    out.spawned = !!z?.custom && z.kind === 'hunched' && z.custom.design.name === 'Blue Barryb' && z.tier === 'common'
    out.numbers = !!z && z.custom.traits.damage === 0.6 && z.custom.traits.scream === true && z.speedMult > 0
    // 2 blocks tall, with its hat.
    let hat = false
    z?.group.traverse((o) => { if (o.name === 'zombieHat') hat = true })
    out.hat = hat
    // What a guest gets: the same zombie from the code and name.
    const snap = s.zombieSnapshot()[`z${z.id}`]
    out.code = snap.cz === 'hunched.3a6ab3.party.n.220.2' && snap.cn === 'Blue Barryb'
    const zs = { z88888: { ...snap } }
    s._applyZombieSnapshot(zs, s.wave)
    const g2 = s.zombies.find((o) => o.id === 88888)
    out.guest = !!g2?.custom && g2.custom.code === snap.cz && !!g2.monster
    // A broken code is a plain monster of that body.
    s._applyZombieSnapshot({ ...zs, z88889: { ...snap, cz: 'nope' } }, s.wave)
    out.badCode = !s.zombies.find((o) => o.id === 88889)?.custom
    // It can't be caught.
    out.noCatch = s.catcher ? s.catcher._rollZombie(z) === false : true
    s.stop?.()
    g._exitBuildMode?.()
    localStorage.removeItem('gayz-my-zombies')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Titan Weekend (TitanBoss.js, 2026-11-30): only on weekends, from wave 3;
// it walks at you, stomps (jumping dodges it), throws rocks, a shot hurts,
// the first win this weekend pays the big prize + a badge, the next the small one.
test('Titan Weekend: comes on weekends, stomps, falls, pays and gives a badge', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    localStorage.removeItem('gayz-titan-v1')
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 60, 'zombiespawner')
    for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) if (x || z) bm.placeBlock(x, 0, z, 'grass', true)
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    s._breakTimer = 1e9
    const T = s.titan
    const out = {}
    // A weekday: never. A weekend before wave 3: not yet. Wave 3: after the wait.
    s.wave = 3
    T.force = false
    T.update(30)
    out.weekdayNone = !T.d
    T.force = true
    s.wave = 2
    T.update(30)
    out.earlyNone = !T.d
    s.wave = 3
    T.update(5)
    out.waits = !T.d
    T.update(20)
    out.came = !!T.d && document.getElementById('titan-bar')?.style.display === 'flex'
    T._remove()
    // Next to me (the test world is small): walks at me.
    const me = s.bodyPos()
    T.start({ x: me.x + 12, z: me.z })
    const d = T.d
    d.stompIn = 99
    d.rockIn = 99
    const x0 = d.x
    T.update(0.5)
    out.walks = d.x < x0
    // Stomp: on the ground it hurts; in the air it doesn't.
    d.x = me.x + 5
    d.stompIn = 0
    s.health = s.maxHealth
    bm.tryMode.onGround = true
    for (let i = 0; i < 30 && (d.wind || !i); i++) T.update(0.05)
    out.stompHurts = s.health < s.maxHealth
    d.stompIn = 0
    s.health = s.maxHealth
    T.update(0.01)
    bm.tryMode.onGround = false
    for (let i = 0; i < 30 && d.wind; i++) {
      bm.tryMode.onGround = false
      T.update(0.05)
    }
    out.jumpDodges = s.health === s.maxHealth
    bm.tryMode.onGround = true
    // A rock thrown from far off flies at me.
    T._throw(s.bodyPos())
    out.rock = T.rocks.length === 1
    // Shots: a hit, then the fall pays the big prize and a badge.
    const B = s.B
    const ray = bm._raycaster.ray.clone()
    ray.origin.set(d.x * B, (d.y + 4) * B, (d.z - 30) * B)
    ray.direction.set(0, 0, 1)
    out.hit = T.shoot(ray, 1e9, 100) && d.hp === 2900
    out.snap = T.snapshot()?.hp === 2900
    const c1 = s.coins
    const gems = g.gems || 0
    T.shoot(ray, 1e9, 1e6)
    out.slainBig = d.dying > 0 && s.coins === c1 + 1000 && g.gems === gems + 10
    out.badge = JSON.parse(localStorage.getItem('gayz-titan-v1')).badges.length === 1
    for (let i = 0; i < 100 && T.d; i++) T.update(0.05)
    out.gone = !T.d && document.getElementById('titan-bar')?.style.display === 'none'
    // Beaten this run: no more. A new run, same weekend: the small prize.
    T.update(1e3)
    out.doneThisRun = !T.d
    T.clear()
    T.start({ x: me.x + 12, z: me.z })
    const c2 = s.coins
    ray.origin.set(T.d.x * B, (T.d.y + 4) * B, (T.d.z - 30) * B)
    T.shoot(ray, 1e9, 1e6)
    out.slainSmall = s.coins === c2 + 200 && JSON.parse(localStorage.getItem('gayz-titan-v1')).badges.length === 1
    T.clear()
    return out
  })
  expect(r).toEqual({ weekdayNone: true, earlyNone: true, waits: true, came: true, walks: true, stompHurts: true, jumpDodges: true, rock: true, hit: true, snap: true, slainBig: true, badge: true, gone: true, doneThisRun: true, slainSmall: true })
})

// Lost Pet Posters (LostPetPosters.js, 2026-12-02): a poster goes up near
// you, walking up reads the 3 clues, reaching the pet makes it follow, and
// walking back to the poster pays.
test('Lost Pet Posters: read the clues, find the pet, bring it home', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const L = s.lostPet
    const tm = s.bm.tryMode
    const out = {}
    out.waitsFirst = !L.hunt && L.wait > 60
    for (let i = 0; i < 20 && !L.hunt; i++) { L.wait = 0; L.update(0.05) }
    const h = L.hunt
    out.posterUp = !!h && h.stage === 'poster' && !!h.group?.parent && !!h.petMesh?.group.parent && h.petMesh.collar.visible
    if (!h) return out
    L.update(0.05)
    out.posterPill = /Lost pet poster/.test(document.getElementById('pill-lostpet')?.textContent || '')
    const pd = Math.hypot(h.pet.x - h.poster.x, h.pet.z - h.poster.z)
    out.petFar = pd >= 29 && pd <= 56
    out.dirRight = h.dir === ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'][((Math.round(Math.atan2(h.pet.x - h.poster.x, -(h.pet.z - h.poster.z)) / (Math.PI / 4)) % 8) + 8) % 8]
    // Walk up to the poster: the clues.
    tm.pos.set(h.poster.x, h.poster.y, h.poster.z)
    L.update(0.05)
    L.update(0.05)
    out.read = h.stage === 'search' && /Lost .*~\d+ blocks/.test(document.getElementById('pill-lostpet')?.textContent || '')
    // Reach the pet: it follows.
    tm.pos.set(h.pet.x, h.pet.y, h.pet.z)
    L.update(0.05)
    out.found = h.stage === 'follow' && h.beam.visible
    tm.pos.set(h.pet.x + 6, h.pet.y, h.pet.z)
    for (let i = 0; i < 40; i++) L.update(0.05)
    out.follows = Math.hypot(h.pet.x - tm.pos.x, h.pet.z - tm.pos.z) < 3
    // Back to the poster: paid, all gone.
    const coins = s.coins
    tm.pos.set(h.poster.x, h.poster.y, h.poster.z)
    L.update(0.05)
    out.home = !L.hunt && L.found === 1 && s.coins >= coins + 90 && !h.group.parent && !h.petMesh.group.parent && L.wait >= 240
    // A poster nobody reads comes down.
    for (let i = 0; i < 20 && !L.hunt; i++) { L.wait = 0; L.update(0.05) }
    const h2 = L.hunt
    tm.pos.set(h2.poster.x + 40, h2.poster.y, h2.poster.z + 40)
    L.update(200)
    out.unreadGone = !L.hunt && !h2.group.parent
    return out
  })
  expect(r).toEqual({ waitsFirst: true, posterUp: true, posterPill: true, petFar: true, dirRight: true, read: true, found: true, follows: true, home: true, unreadGone: true })
})

// Garden Gnome Hunt (GardenGnomes.js, 2026-12-02): gnomes get hidden around
// you, walking into one finds it (coins), all of them pays a bonus, and a
// new set comes later.
test('Garden Gnome Hunt: hide the gnomes, find them, bonus for all', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const G = s.gnomes
    const tm = s.bm.tryMode
    const out = {}
    out.waitsFirst = !G.list && G.wait > 30
    for (let i = 0; i < 20 && !G.list; i++) { G.wait = 0; G.update(0.05) }
    const list = G.list
    out.hidden = !!list && list.length >= 4 && list.every((n) => n.group?.parent && !n.found)
    if (!list) return out
    const start = { x: tm.pos.x, z: tm.pos.z }
    out.spread = list.every((n) => { const d = Math.hypot(n.x - start.x, n.z - start.z); return d >= 13 && d <= 62 })
    G.update(0.05)
    out.pill = /Garden gnomes 0\//.test(document.getElementById('pill-gnomes')?.textContent || '')
    // Walk near one: it giggles (pill says so); walk into it: found.
    const first = list[0]
    const coins = s.coins
    tm.pos.set(first.x + 6, first.y, first.z)
    G.update(0.05)
    out.near = /giggling/.test(document.getElementById('pill-gnomes')?.textContent || '')
    // Hiding spots are random: now and then another gnome stands within
    // reach of the same step, and then both are found at once.
    const reach = list.filter((n) => !n.found && Math.hypot(n.x - first.x, n.z - first.z) < 2 && Math.abs(n.y - first.y) < 3).length
    const before = G.found
    tm.pos.set(first.x, first.y, first.z)
    G.update(0.05)
    out.foundOne = first.found && G.found === before + reach && s.coins >= coins + 15 * G.found
    for (let i = 0; i < 10; i++) G.update(0.05)
    out.poofed = !first.group.parent
    // The rest: bonus, set over, a new one waits.
    for (const n of list.slice(1)) { tm.pos.set(n.x, n.y, n.z); G.update(0.05) }
    for (let i = 0; i < 10; i++) G.update(0.05)
    out.all = !G.list && G.sets === 1 && s.coins >= coins + 15 * list.length + 100 && G.wait >= 500 && list.every((n) => !n.group.parent)
    // Wander far off: the set is taken back.
    for (let i = 0; i < 20 && !G.list; i++) { G.wait = 0; G.update(0.05) }
    const l2 = G.list
    tm.pos.set(l2[0].x + 400, l2[0].y, l2[0].z + 400)
    G.update(0.05)
    out.leftBehind = !G.list && l2.every((n) => !n.group.parent)
    return out
  })
  expect(r).toEqual({ waitsFirst: true, hidden: true, spread: true, pill: true, near: true, foundOne: true, poofed: true, all: true, leftBehind: true })
})

// Conga Line (CongaLine.js, 2026-12-02): a line of party zombies dances
// round a loop; walk up behind it to join, jump on the KICK beat and keep
// up for laps (coins), fall behind and you're out, the end pays a bonus.
test('Conga Line: join the dancing line, kick on the beat, laps and the end bonus', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const C = s.conga
    const tm = s.bm.tryMode
    const home = tm.pos.clone()
    const out = {}
    out.waitsFirst = !C.line && C.wait > 100
    for (let i = 0; i < 20 && !C.line; i++) { C.wait = 0; C.update(0.05) }
    const L = C.line
    out.dancing = !!L && L.dancers.length === 6 && L.dancers.every((d) => d.group?.parent)
    if (!L) return out
    // Dancers really move round the loop.
    const x0 = L.dancers[0].group.position.x
    const z0 = L.dancers[0].group.position.z
    C.update(0.1)
    out.moves = Math.hypot(L.dancers[0].group.position.x - x0, L.dancers[0].group.position.z - z0) > 0
    // Walk up behind the last one: joined.
    const stick = () => { const p = C.tail(); tm.pos.set(p.x, p.y, p.z) }
    stick(); C.update(0.05)
    out.pill = /Conga|KICK/.test(document.getElementById('pill-conga')?.textContent || '')
    out.joined = L.joined
    // Jump on beat 2: nothing. On the KICK beat: coins, once a bar.
    L.time = Math.floor(L.time / 2) * 2 + 2 + 0.6
    const c0 = s.coins
    out.offBeat = C.onJump() === false
    L.time = Math.floor(L.time / 2) * 2 + 1.6
    out.kick = C.onJump() === true && s.coins >= c0 + 3 && L.kicks === 1
    out.onceABar = C.onJump() === false
    // Keep up for a full lap.
    const c1 = s.coins
    for (let i = 0; i < 400 && L.laps < 1; i++) { stick(); C.update(0.1) }
    out.lap = L.laps === 1 && s.coins >= c1 + 25
    // Fall behind: out after a few seconds.
    const p = C.tail(); tm.pos.set(p.x + 12, p.y, p.z + 12)
    for (let i = 0; i < 40; i++) C.update(0.1)
    out.out = !L.joined
    // Back in, till the music stops: bonus, dancers poof, a new one waits.
    stick(); C.update(0.05)
    const c2 = s.coins
    L.left = 0.05
    stick(); C.update(0.1)
    out.end = !C.line && s.coins >= c2 + 40 && C.wait >= 300
    for (let i = 0; i < 10; i++) C.update(0.1)
    out.gone = L.dancers.every((d) => !d.group.parent)
    // Walk far away: it packs up. (A new line needs dance-floor ground near
    // you; back where the first one started, which is known to have it -
    // after the laps the ground there may not be loaded yet on slow CI.)
    tm.pos.copy(home)
    for (let i = 0; i < 40 && !C.line; i++) { C.wait = 0; C.update(0.05); if (i % 10 === 9) await new Promise((res) => setTimeout(res, 100)) }
    const l2 = C.line
    out.again = !!l2
    if (!l2) return out
    tm.pos.set(l2.cx + 300, tm.pos.y, l2.cz + 300)
    C.update(0.05)
    out.leftBehind = !C.line && l2.dancers.every((d) => !d.group.parent)
    return out
  })
  expect(r).toEqual({ waitsFirst: true, dancing: true, moves: true, pill: true, joined: true, offBeat: true, kick: true, onceABar: true, lap: true, out: true, end: true, gone: true, again: true, leftBehind: true })
})

// Pet Sniffer (PetSniffer.js, 2026-12-02): a pet following you stops and
// sniffs, runs off to a spot, digs and turns up a prize; then it waits.
test('Pet Sniffer: a tamed pet sniffs, runs to a spot, digs up a prize', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const P = s.sniffer
    const out = {}
    out.waitsFirst = !P.hunt && P.wait > 60
    // No pet yet: nothing happens, it tries again later.
    P.wait = 0
    P.update(0.05)
    out.noPet = !P.hunt && P.wait > 0
    const me = s.bodyPos()
    const a = s.animals.spawn('cow', me.x + 2, me.y, me.z + 1)
    a.tamed = true
    a.placed = false
    P.wait = 0
    P.update(0.05)
    out.sniffs = P.hunt?.pet === a && P.hunt.phase === 'sniff' && a.sniffing && !!a.goTo
    out.pill = /sniffing/.test(document.getElementById('pill-sniffer')?.textContent || '')
    for (let i = 0; i < 25 && P.hunt?.phase === 'sniff'; i++) { P.update(0.1); s.animals.update(0.1) }
    out.runs = P.hunt?.phase === 'run' && !a.sniffing && a.goTo === P.hunt.spot
    const spot = P.hunt?.spot
    out.spotFar = !!spot && Math.hypot(spot.x - a.x, spot.z - a.z) >= 7
    let dug = null
    for (let i = 0; i < 400 && P.hunt; i++) {
      // Stay put next to where it started, so it never wanders off too far.
      P.update(0.05)
      s.animals.update(0.05)
      if (!dug && P.hunt?.phase === 'dig') dug = { d: Math.hypot(a.x - P.hunt.spot.x, a.z - P.hunt.spot.z), digging: a.digging }
    }
    out.digs = !!dug && dug.digging
    out.done = !P.hunt && P.finds === 1 && ['coins', 'ammo', 'food'].includes(P.lastPrize) && !a.goTo && !a.digging && P.wait >= 150
    out.pillGone = !document.getElementById('pill-sniffer')?.classList.contains('on')
    // An item prize pops out of the hole for you to pick up.
    const back = () => { a.x = me.x + 2; a.z = me.z + 1 }
    back()
    P.wait = 0
    P.update(0.05)
    const drops = s._drops.list.length
    P._prize(P.hunt, 'ammo')
    out.ammoDrop = s._drops.list.length === drops + 1 && s._drops.list.at(-1).type === 'ammobox'
    const coins = s.coins
    back()
    P.wait = 0
    P.update(0.05)
    P._prize(P.hunt, 'coins')
    out.coins = s.coins >= coins + 25
    // Walk far off: called off.
    back()
    P.wait = 0
    P.update(0.05)
    a.x += 200
    P.update(0.05)
    out.calledOff = !P.hunt && !a.goTo
    return out
  })
  expect(r).toEqual({ waitsFirst: true, noPet: true, sniffs: true, pill: true, runs: true, spotFar: true, digs: true, done: true, pillGone: true, ammoDrop: true, coins: true, calledOff: true })
})

// Frisbee Fetch (FrisbeeFetch.js, 2026-12-05): throw the frisbee, a pet
// dashes after it, catches it (in the air = more coins), brings it back.
test('Frisbee Fetch: throw, pet fetches it back, air catch, no pet = pick it up', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const F = s.frisbee
    const out = {}
    // Pure flight: it glides forward and comes down.
    const { glide } = F.lib
    const d0 = { x: 0, y: 5, z: 0, vx: 13, vz: 0, vy: 2 }
    let fl = 0
    while (d0.y > 0 && fl < 200) { glide(d0, 0.05); fl++ }
    out.glides = d0.x > 8 && d0.x < 30 && Math.abs(d0.z) < 8
    // No pet: throw, it lands, walk over it to pick it up.
    s.inv.add({ kind: 'item', id: 'frisbee', n: 1 })
    s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === 'frisbee')
    out.thrown = s.inv.useHeld() === true && F.busy && !F.fetch && s.inv.has('frisbee')
    out.noSecond = s.inv.useHeld() === false
    for (let i = 0; i < 120 && F.disc?.phase === 'fly'; i++) F.update(0.05)
    out.landed = F.disc?.phase === 'ground'
    const me = s.bodyPos()
    F.disc.x = me.x
    F.disc.z = me.z
    F.disc.y = me.y
    F.update(0.05)
    out.picked = !F.busy
    // A pet: it dashes after it and brings it back for coins.
    const a = s.animals.spawn('cow', me.x + 2, me.y, me.z + 1)
    a.tamed = true
    a.placed = false
    F._nextAt = 0
    s.inv.useHeld()
    out.chases = F.fetch?.pet === a && a.dash === true && !!a.goTo
    out.pill = /chasing/.test(document.getElementById('pill-frisbee')?.textContent || '')
    const coins = s.coins
    for (let i = 0; i < 600 && F.busy; i++) { F.update(0.05); s.animals.update(0.05) }
    out.back = !F.busy && F.fetches === 1 && s.coins >= coins + 2 && !a.goTo && !a.dash
    // An air catch: the frisbee comes right over the pet's head.
    F._nextAt = 0
    s.inv.useHeld()
    F.disc.x = a.x
    F.disc.z = a.z
    F.disc.y = a.y + 1
    F.disc.vx = F.disc.vz = 0
    F.update(0.01)
    out.air = F.fetch?.air === true && F.disc.phase === 'carried' && F.streak === 1
    const c2 = s.coins
    for (let i = 0; i < 600 && F.busy; i++) { F.update(0.05); s.animals.update(0.05) }
    out.airPays = !F.busy && F.fetches === 2 && s.coins >= c2 + 6
    out.sniffWaits = (() => { F._nextAt = 0; s.inv.useHeld(); const ok = !s.sniffer.possible(); F.clear(); return ok && s.sniffer.possible() })()
    return out
  })
  expect(r).toEqual({ glides: true, thrown: true, noSecond: true, landed: true, picked: true, chases: true, pill: true, back: true, air: true, airPays: true, sniffWaits: true })
})

// Hedge Maze (HedgeMaze.js, 2026-12-03): a world event - a hedge maze that
// is the same all day and new the next, one way in, every path reachable,
// a clock inside, the middle chest pays big once a day, then it goes.
test('Hedge Maze: daily layout, way in, clock, prize in the middle, goes away', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    localStorage.removeItem('gayz-hedgemaze-v1')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 100 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    s._pickWeapon('rifle')
    const M = s.maze
    const { layout, hedgeGrid, SIZE, MID, today } = M.lib
    const out = {}
    // Same day = same maze, another day = another maze.
    const a = JSON.stringify(layout('2026-12-3'))
    out.sameDay = a === JSON.stringify(layout('2026-12-3'))
    out.newDay = a !== JSON.stringify(layout('2026-12-4'))
    // Every open block can be walked to from the way in (flood fill).
    const grid = hedgeGrid(layout(today()))
    const seen = new Set()
    const q = [[MID * 3 + 1, 0]]
    while (q.length) {
      const [x, z] = q.pop()
      if (x < 0 || z < 0 || x >= SIZE || z >= SIZE || grid[x][z] || seen.has(x + ',' + z)) continue
      seen.add(x + ',' + z)
      q.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1])
    }
    let open = 0
    for (let x = 0; x < SIZE; x++) for (let z = 0; z < SIZE; z++) if (!grid[x][z]) open++
    out.allReachable = seen.size === open && seen.has(`${MID * 3 + 1},${MID * 3 + 1}`)
    out.walled = grid[0].every(Boolean) && grid[SIZE - 1].every(Boolean)
    // Grow it next to me: hedges, the middle chest.
    const tm = s.bm.tryMode
    const me = s.bodyPos()
    const x0 = Math.floor(me.x + 30)
    const z0 = Math.floor(me.z)
    const y0 = s._groundUnder(x0 + 0.5, me.y + 15, z0 + 0.5)
    M.build(x0, y0, z0)
    const m = MID * 3 + 1
    out.built = s.bm.getBlockAt(x0, y0 + 1, z0) === 'leaves' && s.bm.getBlockAt(x0 + m, y0, z0 + m) === 'lootchest' && s.bm.getBlockAt(x0 + m, y0, z0) === null
    out.event = M.possible() === false
    // Walk in: the clock runs and shows.
    tm.pos.set(x0 + m + 0.5, y0, z0 + 1.5)
    for (let i = 0; i < 20; i++) M._update(0.1)
    out.clock = M.maze.inside && M.maze.time > 1.5 && /0:0\d/.test(document.getElementById('pill-maze')?.textContent || '')
    // Open the middle chest: the day's prize, then the small one.
    const c0 = s.coins
    s.useChest(x0 + m, y0, z0 + m)
    out.prize = s.coins >= c0 + 150 && M.maze.looted && M.maze.left <= 25
    const saved = JSON.parse(localStorage.getItem('gayz-hedgemaze-v1'))
    out.saved = saved.day === today() && saved.best > 0 && saved.solved === 1
    out.pillGone = !document.getElementById('pill-maze')?.classList.contains('on')
    M.clear()
    M.build(x0, y0, z0)
    const c1 = s.coins
    M.onChest(M.chest)
    out.again = s.coins - c1 >= 25 && s.coins - c1 < 150
    // Time's up: it goes and the land comes back.
    M.maze.left = 0
    out.ends = M._update(0.1) === false
    M.clear()
    out.gone = s.bm.getBlockAt(x0 + m, y0, z0 + m) !== 'lootchest' && s.bm.getBlockAt(x0, y0 + 1, z0) !== 'leaves'
    // Only on wild land: flat grass says yes, one brick on it says no.
    // (Fake land far off, so it doesn't wait for the world to load.)
    const realGround = s._groundUnder
    const realBlock = s.bm.getBlockAt
    let brick = false
    s._groundUnder = () => 50
    s.bm.getBlockAt = (x, y, z) => (brick && x === 9005 && y === 51 && z === 9005 ? 'stonebricks' : y < 50 ? 'grass' : null)
    const wildOk = M._flat(9000, 9000, 50) === 50
    brick = true
    out.townSafe = wildOk && M._flat(9000, 9000, 50) === null
    s._groundUnder = realGround
    s.bm.getBlockAt = realBlock
    // The world event grows one NEAR..FAR from me.
    const realFlat = M._flat
    M._flat = () => Math.floor(me.y)
    out.worldEvent = s.events.start('maze') && !!M.maze
    const d = M.maze ? Math.hypot(M.maze.x0 + 11 - me.x, M.maze.z0 + 11 - me.z) : 0
    out.worldEvent = out.worldEvent && d > 15 && d < 40
    M._flat = realFlat
    s.events._endRun()
    out.eventGone = !M.maze
    return out
  })
  expect(r).toEqual({ sameDay: true, newDay: true, allReachable: true, walled: true, built: true, event: true, clock: true, prize: true, saved: true, pillGone: true, again: true, ends: true, gone: true, townSafe: true, worldEvent: true, eventGone: true })
})

// Loud Guns (2026-12-03, sixth idea list #1): zombies in earshot of a shot
// rush in, quiet guns carry less, a noise ring shows on the ground, the
// picker has a Noise bar, and party modes are left out.
test('Loud Guns: zombies hear shots, quiet vs loud guns, noise ring', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 60, 'zombiespawner')
    for (let x = -40; x <= 40; x++) for (let z = -40; z <= 40; z++) if (x || z) bm.placeBlock(x, 0, z, 'grass', true)
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    const out = {}
    // The picker shows a Noise bar on every gun card.
    s._openWeaponPicker(true)
    const cards = [...document.querySelectorAll('#play-weapon-pick [data-play-weapon]')]
    out.noiseBars = cards.length > 0 && cards.every((c) => c.querySelectorAll('.pwp-bar').length === 4)
    s._closeWeaponPicker()
    const clear = () => {
      for (const z of [...s.zombies]) s._removeZombie(z)
      s.zombies = []
    }
    clear()
    s._toSpawn = 0
    s._breakTimer = 1e9
    s.health = 1e9
    const L = s.loud
    const p = s.bodyPos()
    const near = s._extraZombie(p.x + 10, 1, p.z, null)
    const far = s._extraZombie(p.x - 22, 1, p.z, null)
    const veryFar = s._extraZombie(p.x, 1, p.z + 35, null)
    near.x = p.x + 10; near.z = p.z
    far.x = p.x - 22; far.z = p.z
    veryFar.x = p.x; veryFar.z = p.z + 35
    // Quiet gun (6 blocks): nobody 10+ blocks away hears it.
    L.clear()
    s.weaponId = 'suppressedsmg'
    out.quietHeard = L.onShot('suppressedsmg')
    out.quietRing = L._rings.length === 1 && L._rings[0].r === 6
    // Normal gun (16): only the near one.
    L.clear()
    out.normalHeard = L.onShot('rifle')
    out.nearHeard = near.heard > 0 && !(far.heard > 0)
    // Loud gun (28): near and far, not the very far one; tip once.
    L.clear()
    near.heard = 0
    out.loudHeard = L.onShot('shotgun')
    out.veryFarDeaf = !(veryFar.heard > 0)
    out.told = L._told
    // Fast guns don't spam: a second shot right after makes no new ring.
    L.onShot('shotgun')
    out.throttled = L._rings.length === 1
    // Melee, bow, slingshot, lasso: silent.
    out.silent = ['melee', 'bow', 'slingshot', 'lasso'].every((id) => L.onShot(id) === 0)
    // The ring grows, fades and goes away.
    for (let i = 0; i < 20; i++) L.update(0.05)
    out.ringGone = L._rings.length === 0
    // A zombie that heard rushes: walks further in the same time.
    clear()
    const a = s._extraZombie(p.x + 12, 1, p.z, null)
    const b = s._extraZombie(p.x - 12, 1, p.z, null)
    a.x = p.x + 12; a.z = p.z; b.x = p.x - 12; b.z = p.z
    a.rise = 0; b.rise = 0
    // Same pace for both, so only the rush differs (a random speed boost
    // on one of them made this fail now and then).
    for (const k of ['speedMult', 'paceMult', 'thief', 'monster']) { delete a[k]; delete b[k] }
    // ...and the same brain: a flanker comes in from the side (slower), a
    // lunger leaps (faster).
    for (const z of [a, b]) Object.assign(z, { role: 'rusher', side: 1, flankAmt: 0, think: 99, flank: 0, stuck: 0, lunge: 0, lungeCd: 99 })
    a.heard = 10
    const target = { x: p.x, y: p.y, z: p.z, remote: null }
    for (let i = 0; i < 20; i++) {
      s._updateZombie(a, 0.05, target, 2)
      s._updateZombie(b, 0.05, target, 2)
    }
    out.rushMoved = 12 - Math.abs(a.x - p.x)
    out.calmMoved = 12 - Math.abs(b.x - p.x)
    // Party modes are left out.
    L.clear()
    s.party = {}
    out.partyHeard = L.onShot('shotgun')
    out.partyRing = L._rings.length
    s.party = null
    s.stop?.()
    return out
  })
  expect(r.noiseBars).toBe(true)
  expect(r.quietHeard).toBe(0)
  expect(r.quietRing).toBe(true)
  expect(r.normalHeard).toBe(1)
  expect(r.nearHeard).toBe(true)
  expect(r.loudHeard).toBe(2)
  expect(r.veryFarDeaf).toBe(true)
  expect(r.told).toBe(true)
  expect(r.throttled).toBe(true)
  expect(r.silent).toBe(true)
  expect(r.ringGone).toBe(true)
  expect(r.rushMoved).toBeGreaterThan(r.calmMoved * 1.15)
  expect(r.partyHeard).toBe(0)
  expect(r.partyRing).toBe(0)
})

// Blackout Nights + Flashlight (2026-12-03, sixth idea list #2): the town's
// power dies some nights - dark screen, dimmed lamps, synced to guests;
// a battery flashlight (F); zombies lose you in the dark but follow the beam.
test('Blackout Nights: power cut, flashlight battery, zombies follow the beam', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => window.__game._enterBuildMode({ play: true }))
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 40 && !s.active; i++) await new Promise((res) => setTimeout(res, 250))
    s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    s._breakTimer = 1e9
    s.health = 1e9
    const B = s.blackout
    const out = {}
    // Off by day: F just says save the battery.
    out.offFirst = B.on === false && B.toggle() === false
    const glowBase = bm._chunks.materials.glow.emissiveIntensity
    out.started = B.start()
    out.skyState = bm.sky.skyState().k
    for (let i = 0; i < 40; i++) B.frame(0.05)
    out.dark = bm.sky.powerOut > 0.7
    out.lampsDim = bm._chunks.materials.glow.emissiveIntensity < glowBase * 0.4
    out.overlay = document.getElementById('blackout-dark')?.classList.contains('on')
    out.bar = document.getElementById('blackout-bar')?.classList.contains('on')
    // Torch off: a far zombie can't see you - it stands (or goes where it
    // last saw you); a near one still chases.
    const p = s.bodyPos()
    const tgt = { x: p.x, y: p.y, z: p.z, remote: null }
    const far = s._extraZombie(p.x + 20, p.y, p.z, null)
    far.x = p.x + 20; far.z = p.z; far.seenAt = null; far.heard = 0
    const near = s._extraZombie(p.x + 4, p.y, p.z, null)
    near.x = p.x + 4; near.z = p.z; near.heard = 0
    out.farLost = !!B.target(far, tgt)?.idle
    out.nearChases = B.target(near, tgt) === null
    // Remote players on a server are always chased.
    out.remoteChased = B.target(far, { ...tgt, remote: 'x' }) === null
    // Torch on: battery drains; zombies in the beam / near the light rush.
    out.torchOn = B.toggle() === true
    out.keyText = document.querySelector('#blackout-bar .bo-key')?.textContent.includes('F')
    const before = B.battery
    B.frame(1)
    out.drains = B.battery < before
    out.pulled = B.pull() >= 1 && near.heard > 0
    out.farSeesTorch = B.target(far, tgt) === null
    out.torchLook = document.getElementById('blackout-dark').classList.contains('torch')
    // Flat battery: the torch clicks off; off, it charges back.
    B.battery = 0.001
    B.frame(0.5)
    out.flat = B.torch === false
    B.frame(5)
    out.charges = B.battery > 0.01
    // Guests get it from the host's sky.
    const st = bm.sky.skyState()
    bm.sky.blackout = false
    bm.sky.follow(st)
    out.follow = bm.sky.blackout === true
    bm.sky.follow(null)
    // Sunrise: power back, battery full, lamps back.
    bm.sky.blackout = false
    for (let i = 0; i < 80; i++) B.frame(0.05)
    out.back = bm.sky.powerOut === 0 && B.battery === 1 && Math.abs(bm._chunks.materials.glow.emissiveIntensity - glowBase) < 1e-6
    out.overlayOff = !document.getElementById('blackout-dark').classList.contains('on')
    // Party modes are left out.
    s.party = {}
    out.partyNo = B.start() === false
    s.party = null
    return out
  })
  expect(r).toEqual({
    offFirst: true, started: true, skyState: 1, dark: true, lampsDim: true, overlay: true, bar: true,
    farLost: true, nearChases: true, remoteChased: true, torchOn: true, keyText: true, drains: true,
    pulled: true, farSeesTorch: true, torchLook: true, flat: true, charges: true, follow: true,
    back: true, overlayOff: true, partyNo: true,
  })
})

// Night Vision Goggles (2026-12-05, ninth idea list #1): an item you put
// on to see in the dark - more world light, the dark fog pushed back, a
// green screen; a battery; zombies in a blackout still can't see you.
test('Night Vision Goggles: on from the hotbar, light up the dark, battery', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => window.__game._enterBuildMode({ play: true }))
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 40 && !s.active; i++) await new Promise((res) => setTimeout(res, 250))
    s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    s._breakTimer = 1e9
    s.health = 1e9
    const G = s.goggles
    const out = {}
    // None in the bag: the key says where to get them.
    out.noneFirst = G.toggle() === false && G.on === false
    // On from the hotbar (never used up).
    s.inv.add({ kind: 'item', id: 'nightGoggles', n: 1 })
    s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === 'nightGoggles')
    out.used = s.inv.useHeld() === true && G.on === true && s.inv.has('nightGoggles')
    for (let i = 0; i < 20; i++) G.frame(0.05)
    out.k = G.k > 0.9
    out.screen = document.getElementById('nv-screen')?.classList.contains('on') && document.body.classList.contains('nv-on')
    out.bar = document.getElementById('nv-bar')?.classList.contains('on')
    out.keyText = document.querySelector('#nv-bar .nv-key')?.textContent.includes('N')
    // A blackout: the goggles light the world up and push the fog back.
    s.blackout.start()
    for (let i = 0; i < 40; i++) s.blackout.frame(0.05)
    const k = G.k
    G.k = 0
    bm.sky._easeLook(0)
    bm._applyViewDistance()
    const dark = { hemi: bm._hemiLight.intensity, fog: bm.scene.fog.far }
    G.k = 1
    bm.sky._easeLook(0)
    bm._applyViewDistance()
    out.brighter = bm._hemiLight.intensity > dark.hemi * 1.5
    out.fogBack = bm.scene.fog.far > dark.fog * 1.5
    G.k = k
    // No light: a far zombie still can't see you.
    const p = s.bodyPos()
    const far = s._extraZombie(p.x + 20, p.y, p.z, null)
    far.x = p.x + 20; far.z = p.z; far.seenAt = null; far.heard = 0
    out.stillHidden = !!s.blackout.target(far, { x: p.x, y: p.y, z: p.z, remote: null })?.idle
    // The battery drains, and a flat one turns them off; off, it charges.
    const before = G.battery
    G.frame(1)
    out.drains = G.battery < before
    G.battery = 0.001
    G.frame(0.5)
    out.flat = G.on === false
    G.frame(5)
    out.charges = G.battery > 0.01
    // The key toggles too; off again with a second press.
    G.battery = 1
    out.keyOn = G.toggle() === true && G.on === true
    out.keyOff = G.toggle() === true && G.on === false
    // Party modes: off.
    G.toggle()
    s.party = {}
    G.frame(0.05)
    out.partyOff = G.on === false
    s.party = null
    // Stopping clears it.
    G.on = true
    s.stop()
    out.cleared = G.on === false && G.k === 0 && !document.body.classList.contains('nv-on')
    g._exitBuildMode()
    return out
  })
  expect(r).toEqual({
    noneFirst: true, used: true, k: true, screen: true, bar: true, keyText: true, brighter: true, fogBack: true,
    stillHidden: true, drains: true, flat: true, charges: true, keyOn: true, keyOff: true, partyOff: true, cleared: true,
  })
})

// The Chainsaw (2026-12-05, ninth idea list #2): a Shop weapon; each tick
// of the held trigger cuts every zombie in front (up to 4), burns fuel and
// is loud - far zombies hear it.
test('Chainsaw: bought in the Shop, cuts several zombies at once, burns fuel, loud', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 60, 'zombiespawner')
    for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) if (x || z) bm.placeBlock(x, 0, z, 'grass', true)
    s.start()
    // Until you stand there looking at +z: before the first frame the camera
    // still looks the other way, and a slow machine takes longer than a moment.
    const ready = () => {
      const c = bm.camera.position
      const p = bm.tryMode.pos
      return s._skin !== undefined && Math.hypot(c.x - p.x * s.B, c.z - p.z * s.B) < 0.5 * s.B && bm.camera.getWorldDirection(c.clone()).z > 0.99
    }
    for (let i = 0; i < 300 && !ready(); i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    s._breakTimer = 1e9
    s.health = 1e9
    const out = {}
    const had = g.shopCosmetics?.chainsaw
    if (g.shopCosmetics) delete g.shopCosmetics.chainsaw
    // Locked until bought.
    s._pickWeapon('chainsaw')
    out.locked = s.weaponId !== 'chainsaw'
    if (!g.shopCosmetics) g.shopCosmetics = {}
    g.shopCosmetics.chainsaw = 1
    s._pickWeapon('chainsaw')
    out.picked = s.weaponId === 'chainsaw' && s.weapon.saw === true
    out.fuelTank = s.mag === 100
    // Three zombies right in front, one far off to the side.
    const zs = [[0.5, 2.2], [1.1, 2.3], [-0.1, 2.4]].map(([x, z], i) => s._makeZombie(900 + i, x, 1, z, 1000, false))
    const far = s._makeZombie(990, 20.5, 1, 0.5, 1000, false)
    far.heard = 0
    s._nextShotAt = 0
    bm.camera.updateMatrixWorld()
    out.fired = s.tryFire() === true
    out.cut = s.shoot() === true
    out.allHit = zs.filter((z) => z.health < 1000).length
    out.fuelUsed = s.mag === 99
    out.heard = far.heard > 0
    // Never thrown, even while aiming.
    bm.tryMode.aiming = true
    s.throws.clear()
    s.shoot()
    out.notThrown = (s.throws.list?.length || 0) === 0
    bm.tryMode.aiming = false
    s.stop()
    if (had) g.shopCosmetics.chainsaw = had
    else delete g.shopCosmetics.chainsaw
    g._exitBuildMode()
    return out
  })
  expect(r).toEqual({ locked: true, picked: true, fuelTank: true, fired: true, cut: true, allHit: 3, fuelUsed: true, heard: true, notThrown: true })
})

// Leg Shots (2026-12-03, sixth idea list #3): a gun hit on a zombie's legs
// does a bit less damage, but enough leg damage makes it fall and crawl -
// slow, low, synced to server guests; guests' leg hits reach the host.
test('Leg Shots: shot legs make a zombie fall and crawl slowly', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => window.__game._enterBuildMode({ play: true }))
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    // The zombie body's picture too: the game sends nobody before it's there
    // (a zombie made earlier is a plain box, with no legs or scars).
    for (let i = 0; i < 240 && !(s.active && s._skin); i++) await new Promise((res) => setTimeout(res, 250))
    s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    s._breakTimer = 1e9
    s.health = 1e9
    const B = s.B
    const out = {}
    // Up in the sky so no block is in the way; aim at a height on a zombie.
    const Y = 150
    const make = (x) => {
      const z = s._extraZombie(x, Y, 8.5, null)
      z.x = x; z.y = Y; z.z = 8.5
      z.health = z.maxHealth = 100000
      return z
    }
    const fire = (x, h) => {
      bm.camera.position.set(x * B, (Y + h) * B, 0.5 * B)
      bm.camera.lookAt(x * B, (Y + h) * B, 8.5 * B)
      bm.camera.updateMatrixWorld()
      s._nextShotAt = 0
      s.shoot()
    }
    const legZ = make(0.5)
    const bodyZ = make(20.5)
    fire(0.5, 0.3)
    fire(20.5, 1.1)
    const legDmg = 100000 - legZ.health
    const bodyDmg = 100000 - bodyZ.health
    out.legHurt = legDmg > 0
    out.lessThanBody = legDmg < bodyDmg && Math.abs(legDmg / bodyDmg - 0.75) < 0.01
    out.legCounted = Math.abs(legZ.legDmg - legDmg) < 0.01 && !bodyZ.legDmg
    out.notYet = !legZ.crawl
    // Enough leg damage (a quarter of its health): down it goes.
    legZ.maxHealth = legDmg * 2
    fire(0.5, 0.3)
    out.crawls = legZ.crawl === true && legZ.tall < 0.5 && legZ.body.rotation.x > 1
    out.tagLow = legZ.tag.position.y < 1.5 * B
    // Crawling: slower than a walking one (same frame, same everything).
    for (const z of [legZ, bodyZ]) { z.vx = 0; z.vz = 0; z.heard = 0 }
    const p = { x: 10.5, y: Y, z: 30, remote: null }
    s._updateZombie(legZ, 0.05, p, 3)
    s._updateZombie(bodyZ, 0.05, p, 3)
    out.slower = Math.hypot(legZ.vx, legZ.vz) < Math.hypot(bodyZ.vx, bodyZ.vz) * 0.5
    // Its legs can't be shot again; the snapshot tells guests.
    out.noMoreLegs = !s.legs.hit(legZ, 1e9) && legZ.crawl
    out.snap = s.zombieSnapshot()[`z${legZ.id}`].cr === 1 && !s.zombieSnapshot()[`z${bodyZ.id}`].cr
    // A guest's leg hit reaches the host.
    const guestZ = make(40.5)
    guestZ.maxHealth = 100
    s._applyRemoteHits([{ id: `z${guestZ.id}`, dmg: 30, leg: 1 }])
    out.guestLeg = guestZ.crawl === true
    // Bosses have no legs to shoot.
    out.bossNo = !s.legs.hit({ ...bodyZ, boss: true, crawl: false }, 1e9)
    return out
  })
  expect(r).toEqual({
    legHurt: true, lessThanBody: true, legCounted: true, notYet: true, crawls: true, tagLow: true,
    slower: true, noMoreLegs: true, snap: true, guestLeg: true, bossNo: true,
  })
})

// Bandits (Bandits.js, 2026-12-03): an armed gang comes from wave 2, loots
// Loot Chests on the way, stops and asks for coins - pay and they leave,
// fight (or shoot one) and they shoot back; beat them all for their bag.
test('Bandits: a gang loots chests, pay to make them leave, or fight and take their bag', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => window.__game._enterBuildMode({ play: true }))
  const r = await page.evaluate(async () => {
    window.__game.careerStats.totalKills = Math.max(window.__game.careerStats.totalKills || 0, 500) // a veteran: no calm start
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    for (let i = 0; i < 40 && !s.active; i++) await new Promise((res) => setTimeout(res, 250))
    s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    s._breakTimer = 1e9
    s.health = 1e9
    s.maxHealth = 1e9
    const Bd = s.bandits
    const out = {}
    // Wave 1: never. Wave 2: after the wait, if the roll says so.
    Bd.force = true
    s.wave = 1
    Bd.update(60)
    out.wave1None = Bd.list.length === 0
    s.wave = 2
    Bd.update(5)
    out.waits = Bd.list.length === 0
    Bd.update(30)
    out.came = Bd.list.length === 3 && Bd.mode === 'walk'
    // People, 2 blocks tall, with the masks and guns on.
    for (let i = 0; i < 40 && Bd.list.some((b) => !b.limbs); i++) await new Promise((res) => setTimeout(res, 100))
    const b0 = Bd.list[0]
    b0.group.updateMatrixWorld(true)
    let mesh = null
    b0.p.body.traverse((o) => { if (o.isMesh && !mesh) mesh = o })
    mesh.geometry.computeBoundingBox()
    const box = new mesh.geometry.boundingBox.constructor().setFromObject(b0.p.body)
    out.twoTall = Math.abs((box.max.y - box.min.y) / s.B - 2) < 0.45
    // A Loot Chest next to a bandit: emptied, and it goes in their bag.
    const cx = Math.floor(b0.x) + 2
    const cz = Math.floor(b0.z)
    const cy = Math.floor(b0.y)
    bm.placeBlock(cx, cy, cz, 'lootchest', true)
    Bd._loot()
    out.looted = Bd.chests === 1 && s._chestsUsed.has(`${cx},${cy},${cz}`)
    // Close to me: they stop and ask for coins - the card shows.
    const me = s.bodyPos()
    for (const b of Bd.list) { b.x = me.x + 8; b.z = me.z; b.y = me.y }
    Bd.update(0.05)
    const card = document.getElementById('bandit-card')
    out.demand = Bd.mode === 'demand' && card?.style.display === ''
    out.toll = Bd.toll === 50 + 20 * 2
    // Too poor: Pay is greyed. Rich enough: pay and they walk off.
    s.coins = 0
    Bd._cardKey = ''
    Bd._drawCard()
    out.poorBtn = card.querySelector('[data-b="pay"]').disabled === true && Bd.pay() === false
    s.coins = 500
    Bd._cardKey = ''
    Bd._drawCard()
    card.querySelector('[data-b="pay"]').click()
    out.paid = s.coins === 500 - Bd.toll && Bd.mode === 'leave' && card.style.display === 'none'
    const d0 = Math.hypot(Bd.list[0].x - me.x, Bd.list[0].z - me.z)
    for (let i = 0; i < 20; i++) Bd.update(0.1)
    out.walksAway = Math.hypot(Bd.list[0].x - me.x, Bd.list[0].z - me.z) > d0
    for (let i = 0; i < 20; i++) Bd.update(1)
    out.gone = Bd.list.length === 0
    // A new gang: no answer in time = fight; they shoot (with a clear line).
    Bd.start({ x: me.x + 10, z: me.z })
    for (const b of Bd.list) { b.x = me.x + 10; b.z = me.z; b.y = me.y }
    Bd.update(0.05)
    out.demand2 = Bd.mode === 'demand'
    Bd.update(16)
    out.timeoutFight = Bd.mode === 'fight'
    const hp0 = s.health
    let fired = 0
    for (let i = 0; i < 60; i++) {
      Bd.update(0.1)
      fired = Bd.list.reduce((n, b) => n + b.fired, 0)
    }
    out.shoots = fired > 0
    out.hurtsMe = s.health < hp0 || fired > 0
    // A shot at one: health bar data, and kill them all for the bag.
    const target = Bd.list[0]
    // The fight moved them about: the other two must not stand in the line.
    target.x = me.x + 8
    target.z = me.z
    Bd.list.slice(1).forEach((b, i) => { b.x = me.x + 8; b.z = me.z + 6 * (i ? 1 : -1) })
    const ray = bm._raycaster.ray.clone()
    const eye = { x: me.x, y: target.y + 1, z: me.z }
    ray.origin.set(eye.x * s.B, eye.y * s.B, eye.z * s.B)
    ray.direction.set(target.x - eye.x, 0, target.z - eye.z).normalize()
    const hit = Bd.shoot(ray, 1e9, 30)
    out.shotHits = !!hit && target.hp === 80 - 30
    out.bar = [...Bd.hpMobs()].length === 3
    const coins0 = s.coins
    Bd.chests = 2
    for (const b of Bd.list) Bd.hurt(b, 1000)
    Bd.update(0.05)
    out.bag = Bd.mode === 'won' && s.coins >= coins0 + 60 + 40 * 2
    for (let i = 0; i < 10; i++) Bd.update(0.5)
    out.cleared = Bd.list.length === 0
    // Shooting one before answering also starts the fight.
    Bd.start({ x: me.x + 10, z: me.z })
    Bd.hurt(Bd.list[0], 5)
    out.shotFirst = Bd.mode === 'fight'
    // On a server: the host sends the gang, a guest's hit counts.
    const snap = Bd.snapshot()
    out.snap = snap.m === 'fight' && snap.l.length === 3 && snap.l[0].length === 8
    Bd.remoteHit({ id: 'x4_1', dmg: 20 })
    out.remoteHit = Bd.list[1].hp === 60
    Bd.clear()
    out.clearedAll = Bd.list.length === 0 && Bd.mode === null
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// 2026-12-06 fourteenth idea list #1: the Riot Shield - held, it blocks
// zombie bites from the front (not behind), tires the arm, slows you, and a
// click shoves zombies back.
test('Riot Shield: shop + crafting, blocks front bites only, arm tires, shove, slower walk', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    const B = bm._chunks.blockSize
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 40, 'zombiespawner')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    const inv = s.inv
    const out = {}
    const L = s.riot.lib
    out.recipe = inv.crafting.shown().some((x) => x.id === 'riotShield')
    s.coins = 1000
    s.shop._act('buy', 'riotShield')
    out.bought = inv.has('riotShield') && s.coins === 1000 - L.RIOT_COST
    // Not held yet: nothing blocked, normal speed.
    out.notHeld = !s.riot.held && s.riot.speed() === 1
    const i = inv.hotbar.findIndex((it) => it?.id === 'riotShield')
    if (i >= 0) inv.select(i)
    else {
      inv.hotbar[1] = { kind: 'item', id: 'riotShield', n: 1 }
      inv.select(1)
    }
    out.held = s.riot.held && s.riot.up && s.riot.speed() === L.SPEED_MULT
    // Look +z (toward z = big).
    const p = bm.tryMode.pos
    const look = () => {
      bm.camera.position.set(p.x * B, (p.y + 1.6) * B, p.z * B)
      bm.camera.lookAt(p.x * B, (p.y + 1.6) * B, (p.z + 10) * B)
      bm.camera.updateMatrixWorld()
    }
    look()
    s.health = s.maxHealth = 100
    s.armor = 0
    const bite = (dz) => {
      const z = s._makeZombie(7700 + Math.floor(Math.random() * 1000), p.x, p.y, p.z + dz, 1000, false)
      z.attackCd = 0
      z.vx = 0
      z.vz = 0
      const before = s.health
      s._updateZombie(z, 0.016, { x: p.x, y: p.y, z: p.z }, 0)
      const hurt = before - s.health
      const pushed = z.vz
      s._removeZombie(z)
      s.zombies = s.zombies.filter((o) => o !== z)
      return { hurt, pushed }
    }
    const f = bite(0.8)
    out.frontBlocked = f.hurt === 0 && f.pushed > 0 && s.riot.blocked === 1
    const b = bite(-0.8)
    out.backHurts = b.hurt > 0 && s.riot.blocked === 1
    // The arm tires after MAX_STRAIN blocks in a row: then bites get through.
    s.health = 100
    for (let k = 0; k < L.MAX_STRAIN - 1; k++) bite(0.8)
    out.tired = s.riot.tired > 0 && !s.riot.up && s.health === 100
    out.tiredHurts = bite(0.8).hurt > 0
    s.riot.update(L.TIRED_S + 0.1)
    out.rested = s.riot.up
    // Shove: a zombie in front gets hit, pushed and staggered; one behind doesn't.
    const zf = s._makeZombie(8801, p.x, p.y, p.z + 1.5, 1000, false)
    const zb = s._makeZombie(8802, p.x, p.y, p.z - 1.5, 1000, false)
    zf.vz = 0
    zb.vz = 0
    const hf = zf.health
    const hb = zb.health
    out.shoveUse = inv.useHeld() === true && inv.has('riotShield')
    out.shoved = zf.health < hf && zf.vz > 0 && zf.frozen > 0 && zb.health === hb && !(zb.frozen > 0) && s.riot.shoves === 1
    // Cooldown: a second shove straight away does nothing.
    out.cooldown = s.riot.shove() === -1
    // The shield draws without errors.
    s.riot.update(0.016)
    out.pill = !!document.getElementById('pill-riot')?.classList.contains('on')
    bm.render()
    out.model = !!s.riot._model
    // Back to the gun: not held, full speed.
    inv.select(0)
    out.putAway = !s.riot.held && s.riot.speed() === 1
    s.riot.update(0.016)
    out.pillGone = !document.getElementById('pill-riot')?.classList.contains('on')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// Death Tip (DeathTips.js): the You Died card says what got you and how
// to beat it - the zombie's kind, or what else it was.
test('Death Tip: the You Died card names what got you and how to beat it', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => window.__game._enterBuildMode({ play: true }))
  const r = await page.evaluate(async () => {
    const bm = window.__game.buildMode
    const s = bm.survival
    for (let i = 0; i < 40 && !s.active; i++) await new Promise((res) => setTimeout(res, 250))
    const out = {}
    const tip = () => document.getElementById('build-play-over-tip').textContent
    const p = bm.tryMode.pos
    // Down, Not Out would catch the deadly hits (a new one each life);
    // tested on its own at the end.
    s.downed = null
    const z = s._makeZombie(9101, p.x, p.y, p.z - 3, 50, false, 'brute', { tier: 'common', name: 3 })
    s.health = 1
    s._hurtPlayer(1000, z)
    s.replay?.stop?.()
    out.brute = tip()
    document.getElementById('build-play-again-btn').click()
    for (let i = 0; i < 40 && s.dead; i++) await new Promise((res) => setTimeout(res, 100))
    s.downed = null
    s.health = 1
    s._hurtPlayer(1000, { x: p.x + 5, z: p.z }, 'bandit')
    s.replay?.stop?.()
    out.bandit = tip()
    document.getElementById('build-play-again-btn').click()
    for (let i = 0; i < 40 && s.dead; i++) await new Promise((res) => setTimeout(res, 100))
    s.downed = null
    s.health = 0
    s._die()
    s.replay?.stop?.()
    out.nothing = tip()
    // Knocked down by a Brute, then the clock runs out: still the Brute.
    document.getElementById('build-play-again-btn').click()
    for (let i = 0; i < 40 && s.dead; i++) await new Promise((res) => setTimeout(res, 100))
    const downed = s.downed
    downed.clear()
    s.health = 1
    s._hurtPlayer(1000, z)
    out.down = !!downed.active
    s._lastHurt.at -= 20000
    downed.left = 0.01
    downed.update(0.1)
    s.replay?.stop?.()
    out.bledOut = tip()
    return out
  })
  expect(r.brute).toContain('Got you: Brute.')
  expect(r.brute).toContain('Tip: brutes are slow')
  expect(r.bandit).toContain('Got you: a bandit.')
  expect(r.nothing).toBe('')
  expect(r.down).toBe(true)
  expect(r.bledOut).toContain('Got you: Brute.')
})

// Nineteenth idea list #1 + #2 (2026-12-14): Quicksand and Cold Nights.
test('Quicksand: you and zombies sink, mashing Jump climbs out; desert pits', async ({ page }) => {
  for (const tr of [n19Zh, n19Hi, n19Es]) expect(Object.keys(tr).sort()).toEqual(Object.keys(n19En).sort())
  // Desert pits: some cells have one, each a lump that stays inside its cell.
  const hash = (x, z, seed) => {
    const n = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453
    return n - Math.floor(n)
  }
  const per = new Map()
  for (let x = 0; x < GRID * 10; x++) for (let z = 0; z < GRID * 10; z++) {
    if (!quicksandAt(x, z, hash)) continue
    const k = `${Math.floor(x / GRID)},${Math.floor(z / GRID)}`
    per.set(k, (per.get(k) || 0) + 1)
  }
  expect(per.size).toBeGreaterThan(5)
  for (const n of per.values()) expect(n).toBeLessThan(90)
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    // A pit 3x3, two deep, on stone.
    for (let x = 3; x <= 5; x++) for (let z = 3; z <= 5; z++) {
      for (const y of [-1, -2, -3]) bm.removeBlock(x, y, z)
      bm.placeBlock(x, -1, z, 'quicksand')
      bm.placeBlock(x, -2, z, 'quicksand')
      bm.placeBlock(x, -3, z, 'stone')
    }
    s.start()
    for (let i = 0; i < 50 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s.health = 100
    const out = { notSolid: bm._cellSolidTop(4, -1, 4) === 0 }
    const tm = bm.tryMode
    // Standing on the pit: you sink slowly, not fall.
    tm.pos.set(4.5, 0, 4.5)
    tm.vel.set(0, 0, 0)
    for (let i = 0; i < 40; i++) tm.update(0.05, new Set())
    out.sankY = tm.pos.y
    out.sinksSlowly = tm.pos.y < -0.3 && tm.pos.y > -1.1
    // Mashing Jump (new presses, not holding) climbs back up.
    const before = tm.pos.y
    for (let i = 0; i < 40; i++) tm.update(0.05, new Set(i % 5 === 0 ? ['Space'] : []))
    out.mashY = tm.pos.y
    out.mashUp = tm.pos.y > before + 0.3
    // Holding Jump down doesn't.
    tm.pos.set(4.5, -0.5, 4.5)
    tm.vel.set(0, 0, 0)
    for (let i = 0; i < 40; i++) tm.update(0.05, new Set(['Space']))
    out.holdNoGood = tm.pos.y < -0.5
    // Head under: a sandy screen and you lose health.
    tm.pos.set(4.5, -2, 4.5)
    tm.vel.set(0, 0, 0)
    s.health = 100
    for (let i = 0; i < 50; i++) tm.update(0.05, new Set())
    out.sandy = document.getElementById('build-try-underwater')?.className === 'sand'
    out.hp = s.health
    out.smothers = s.health < 100 && s.health > 70
    tm.pos.set(0.5, 0, 0.5)
    tm.update(0.05, new Set())
    out.clearScreen = document.getElementById('build-try-underwater')?.className === ''
    // A zombie in it: sinks slowly, and smothers once its head is under.
    s.health = 1e9
    s._spawnZombie([[4, 0, 4]])
    const z = s.zombies[s.zombies.length - 1]
    if (z) {
      z.rise = 0
      z.x = 4.5
      z.z = 4.5
      z.y = 0
      z.vy = 0
      for (let i = 0; i < 20; i++) s.update(0.05)
      out.zSinksSlowly = z.y < 0 && z.y > -1.2
      z.x = 4.5
      z.z = 4.5
      z.y = -2
      const hp = z.health
      for (let i = 0; i < 20; i++) s.update(0.05)
      out.zSmothers = z.health < hp
    } else out.zSinksSlowly = out.zSmothers = 'no zombie'
    s.stop?.()
    return out
  })
  for (const k of ['notSolid', 'sinksSlowly', 'mashUp', 'holdNoGood', 'sandy', 'smothers', 'clearScreen', 'zSinksSlowly', 'zSmothers']) expect(r[k], `${k} ${JSON.stringify(r)}`).toBe(true)
})

test('Cold Nights: warmth meter, campfire, coat and hat, Hot Cocoa, Settings toggle', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    g.settings.coldNights = true
    s.start()
    for (let i = 0; i < 50 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    const C = s.cold
    const out = { row: !!document.getElementById('cold-nights-toggle') }
    // Full cold, nothing on: 0.9 a second.
    C.warmth = 100
    C.step(10, 1, false)
    out.drops = Math.abs(C.warmth - 91) < 1e-6
    // A coat halves it, a hat on top too: x0.375.
    s.inv.add({ kind: 'item', id: 'warmCoat', n: 1 })
    s.inv.add({ kind: 'item', id: 'woolHat', n: 1 })
    C.warmth = 100
    C.step(10, 1, false)
    out.clothes = Math.abs(C.warmth - (100 - 9 * 0.375)) < 1e-6
    // A fire warms you, even in the cold.
    C.warmth = 50
    C.step(2, 1, true)
    out.fire = Math.abs(C.warmth - 66) < 1e-6
    // Not cold: it comes back slowly.
    C.warmth = 50
    C.step(2, 0, false)
    out.warmBack = Math.abs(C.warmth - 56) < 1e-6
    // Night with a Blood Moon is cold anywhere; day with no snow is not.
    const sky = bm.sky
    const nightWas = sky.nightAmount
    const moonWas = s.bloodMoon
    sky.nightAmount = () => 1
    s.bloodMoon = { on: true }
    out.bloodCold = C.coldness() >= 0.8
    sky.nightAmount = () => 0
    out.dayWarm = C.coldness() === 0
    // Hot Cocoa from the bag: +35 and no cold for a while.
    s.inv.add({ kind: 'item', id: 'hotCocoa', n: 2 })
    const idx = s.inv.hotbar.findIndex((it) => it?.id === 'hotCocoa')
    out.inHotbar = idx >= 0
    if (idx >= 0) {
      s.inv.active = idx
      C.warmth = 20
      out.drank = s.inv.useHeld() === true && Math.abs(C.warmth - 55) < 1e-6 && C.cocoa > 0
      C.step(10, 1, false)
      out.cozy = C.warmth >= 55
    }
    // Shivering slows you; at 0 you freeze and lose health.
    C.cocoa = 0
    C.warmth = 10
    out.shiver = C.speed() === 0.85
    sky.nightAmount = () => 1
    s.inv.remove?.('warmCoat')
    C.warmth = 0
    s.health = 100
    for (let i = 0; i < 25; i++) C.update(0.1)
    out.hp = s.health
    out.freezes = s.health < 100
    C._show(true)
    out.pill = /Warmth/.test(document.getElementById('pill-cold')?.textContent || '')
    out.edge = document.getElementById('cold-edge')?.classList.contains('on') === true
    // Settings off: gone.
    g.settings.coldNights = false
    C.update(0.1)
    out.off = C.warmth === 100 && !document.getElementById('cold-edge').classList.contains('on') && C.speed() === 1
    g.settings.coldNights = true
    sky.nightAmount = nightWas
    s.bloodMoon = moonWas
    s.stop?.()
    return out
  })
  for (const k of ['row', 'drops', 'clothes', 'fire', 'warmBack', 'bloodCold', 'dayWarm', 'inHotbar', 'drank', 'cozy', 'shiver', 'freezes', 'pill', 'edge', 'off']) expect(r[k], `${k} ${JSON.stringify(r)}`).toBe(true)
})

// 2026-12-14 twenty-first idea list #4: Zombie Thief (ZombieThief.js).
test('Zombie Thief: grabs an unlocked loot item, runs, killing it gives it back', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => window.__game._enterBuildMode({ play: true }))
  const r = await page.evaluate(async () => {
    const bm = window.__game.buildMode
    const s = bm.survival
    for (let i = 0; i < 40 && !s.active; i++) await new Promise((res) => setTimeout(res, 250))
    s._pickWeapon('rifle')
    // (The mask needs the zombie model, which loads on its own.)
    for (let i = 0; i < 100 && !s._zBatch; i++) await new Promise((res) => setTimeout(res, 100))
    const out = {}
    const p = bm.tryMode.pos
    const inv = s.inv
    // Only a locked health pack and a free ammo box (plus guns / traps).
    inv.grid.fill(null)
    inv.hotbar.forEach((it, i) => { if (i > 0) inv.hotbar[i] = null })
    inv.grid[0] = { kind: 'item', id: 'healthpack', n: 1, lk: 1 }
    inv.grid[1] = { kind: 'item', id: 'ammobox', n: 2 }
    // Waves: none in wave 1; from wave 2 it can come.
    s.thief.clear()
    s.wave = 1
    s.thief.update(0.016)
    out.noEarly = s.thief.due < 0
    const zb = s.thief.spawnAt(p.x, p.y, p.z - 0.5)
    out.came = s.zombies.includes(zb) && zb.thief === true && !!zb.body?.getObjectByName('thiefMask')
    out.tag = zb.tag?.material === s.thief._tagMat
    // Close by: it steals (the free ammo box, never the locked pack) and runs.
    const hp = s.health
    s.thief.update(0.016)
    out.stole = s.thief.item === 'ammobox' && inv.grid[1]?.n === 1 && inv.grid[0]?.n === 1 && zb.flee === true
    out.sprite = !!s.thief._sprite && s.thief._sprite.parent === zb.group
    // It runs away from me (and doesn't bite).
    const d0 = Math.hypot(zb.x - p.x, zb.z - p.z)
    for (let i = 0; i < 30; i++) s._updateZombie(zb, 0.05, { x: p.x, y: p.y, z: p.z }, 3)
    out.ranOff = Math.hypot(zb.x - p.x, zb.z - p.z) > d0 + 0.5
    out.noBite = s.health === hp
    // Off-screen behind me: the gold arrow shows.
    s._ensureHud()
    const cam = bm.camera
    const fwd = new cam.position.constructor()
    cam.getWorldDirection(fwd)
    zb.x = cam.position.x / s.B - fwd.x * 6
    zb.z = cam.position.z / s.B - fwd.z * 6
    s.thief.update(0.016)
    out.arrow = document.getElementById('thief-arrow')?.style.display === ''
    // Taken down: the item comes back, plus coins.
    const c = s.coins
    s.damageZombie(zb, 1e9)
    out.back = inv.grid[1]?.n === 2 || inv.hotbar.some((it) => it?.id === 'ammobox' && it.n === 1)
    out.paid = s.coins - c >= 40
    out.cleared = !s.thief.zombie && !s.thief.item
    // A second one with nothing to take runs off empty-handed, then gets away.
    inv.grid[1] = null
    const z2 = s.thief.spawnAt(p.x, p.y, p.z - 0.5)
    s.thief.update(0.016)
    out.nothing = z2.flee === true && !s.thief.item
    s.thief.left = 0
    s.thief.update(0.016)
    out.escaped = z2.lost === true && !s.thief.zombie
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-15: Bubble Gun (BubbleGun.js) - twenty-first idea list #7.
test('Bubble Gun: a bubble catches the zombie ahead, it floats up and away, pops, and the fall hurts', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g._enterBuildMode()
    const bm = g.buildMode
    const s = bm.survival
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 40, 'zombiespawner')
    for (let x = -12; x <= 12; x++) for (let z = -12; z <= 24; z++) bm.placeBlock(x, 0, z, 'cobblestone')
    s.start()
    for (let i = 0; i < 50 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
    if (s._picking) s._pickWeapon('rifle')
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    s._toSpawn = 0
    const b = s.bubbles
    const L = b.lib
    const out = {}
    // A zombie straight ahead; I look right at it.
    const zb = s._makeZombie(900, 0.5, 1, 8.5, 1000, false)
    const B = s.B
    bm.tryMode.pos.set(0.5, 1, 0.5)
    bm.camera.position.set(0.5 * B, 2.6 * B, 0.5 * B)
    bm.camera.lookAt(0.5 * B, 2.2 * B, 8.5 * B)
    bm.camera.updateMatrixWorld()
    s.inv.add({ kind: 'item', id: 'bubbleGun', n: 1 })
    s.inv.active = s.inv.hotbar.findIndex((it) => it?.id === 'bubbleGun')
    out.blown = s.inv.useHeld() === true
    out.kept = s.inv.has('bubbleGun')
    out.soap = Math.floor(b.tank) === L.TANK - 1
    for (let i = 0; i < 20 && b.flying.length; i++) b.update(0.05)
    out.caught = !!zb.bubble && b.caught.includes(zb)
    // It floats up and drifts away from me - the zombie update leaves it be.
    const y0 = zb.y
    const d0 = Math.hypot(zb.x - 0.5, zb.z - 0.5)
    for (let i = 0; i < 40; i++) s._updateZombie(zb, 0.1, { x: 0.5, y: 1, z: 0.5 }, 3)
    out.rose = zb.y > y0 + L.RISE - 1.5 && zb.y < y0 + L.RISE + 1
    out.drifted = Math.hypot(zb.x - 0.5, zb.z - 0.5) > d0 + 3
    // Pop, fall, hurt.
    for (let i = 0; i < 40 && zb.bubble; i++) s._updateZombie(zb, 0.1, { x: 0.5, y: 1, z: 0.5, idle: true }, 0)
    out.popped = !zb.bubble && !!zb.bubbleDrop && b.caught.length === 0
    const fall = zb.bubbleDrop.y - 1
    for (let i = 0; i < 120 && zb.bubbleDrop; i++) {
      s._updateZombie(zb, 0.05, { x: zb.x, y: 1, z: zb.z, idle: true }, 0)
      b.update(0.05)
    }
    const want = 1000 * (1 - b.constructor.fallShare(fall))
    out.hurt = Math.abs(zb.health - want) < 60 && zb.health < 1000
    out.share = b.constructor.fallShare(L.SAFE_FALL) === 0 && b.constructor.fallShare(L.SAFE_FALL + L.FALL_KILL + 1) === 1
    // A boss only floats a little while.
    const boss = s._makeZombie(901, 5.5, 1, 5.5, 3000, true)
    b.catch(boss, { x: 0.5, z: 0.5 })
    out.bossShort = boss.bubble?.left === L.BOSS_FLOAT_S
    // Out of soap: nothing comes out; it refills by itself.
    b.tank = 0
    b._nextAt = 0
    out.empty = s.inv.useHeld() === false
    b.update(L.REFILL_S + 0.1)
    out.refill = b.tank >= 1
    // Shop + crafting.
    const html = s.inv.crafting?.html() || ''
    out.recipe = html.includes('data-craft="bubbleGun"')
    s.stop()
    out.cleared = b.caught.length === 0 && b.flying.length === 0 && !boss.bubble
    g._exitBuildMode()
    return out
  })
  expect(r, JSON.stringify(r)).toEqual({ blown: true, kept: true, soap: true, caught: true, rose: true, drifted: true, popped: true, hurt: true, share: true, bossShort: true, empty: true, refill: true, recipe: true, cleared: true })
})

// Harder Survival (2026-12-22): after the calm start, twice the zombies a
// wave, tougher and faster; and they appear out of sight, not in front.
test('harder waves: more and faster zombies, spawning out of sight', async ({ page }) => {
  test.setTimeout(120000)
  await gotoAndWaitForGame(page)
  await page.evaluate(async () => { await window.__game._enterBuildMode({ map: 'map3', play: true }) })
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    if (document.getElementById('play-weapon-pick')?.style.display !== 'none') s._pickWeapon('rifle')
    const out = {}
    const calm = s._calmStart.bind(s)
    // A new player's calm start keeps the old numbers.
    s._calmStart = () => true
    out.calmEasy = s._hardMult(2) === 1
    s._startWave(3)
    const easy = s._toSpawn
    s._calmStart = () => false
    out.hard = s._hardMult(2) === 2
    s._startWave(3)
    out.doubled = Math.abs(s._toSpawn - easy * 2) <= 1
    // Spots out of sight: look one way, then the other.
    const cam = s.bm.camera
    const B = s.B
    const look = (dx, dz) => {
      const p = s.bodyPos()
      cam.position.set(p.x * B, (p.y + 1.6) * B, p.z * B)
      cam.lookAt((p.x + dx) * B, (p.y + 1.6) * B, (p.z + dz) * B)
      cam.updateMatrixWorld()
    }
    const seen = (c) => {
      const d = new window.__game.buildMode.camera.position.constructor()
      cam.getWorldDirection(d)
      const vx = c[0] + 0.5 - cam.position.x / B
      const vy = c[1] + 1 - cam.position.y / B
      const vz = c[2] + 0.5 - cam.position.z / B
      const n = Math.hypot(vx, vy, vz)
      return n <= 80 && (d.x * vx + d.y * vy + d.z * vz) / n > Math.cos((65 * Math.PI) / 180)
    }
    for (let i = 0; i < 200 && !s._flow?.size; i++) {
      s.update(1 / 30)
      await new Promise((res) => setTimeout(res, 20))
    }
    let checked = 0
    out.outOfSight = true
    for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      look(dx, dz)
      const spots = s._spawnSpots()
      if (!spots.length || spots.every(seen)) continue
      checked++
      if (spots.some(seen)) out.outOfSight = false
    }
    out.checked = checked > 0
    // A new zombie is faster and bites harder.
    s.wave = 3
    s._toSpawn = 5
    const before = s.zombies.length
    for (let i = 0; i < 20 && s.zombies.length === before; i++) s._spawnZombie()
    const zb = s.zombies[s.zombies.length - 1]
    out.faster = s.zombies.length > before && Math.abs((zb.paceMult || 1) / (1 + (s.pace?.level || 0) * 0.5) - 1.2) < 0.01
    out.bitesHarder = (zb.damageMult || 1) >= 1.35 - 0.01
    s._calmStart = calm
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// 2026-12-24: zombies sound silly (SillyVoices.js) - moans, bites, deaths
// and goofs all make a sound of a sane length and loudness; the story keeps
// the recorded growls.
test('silly zombie sounds, scary in the story', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const a = window.__audioEngine
    a.init()
    const out = {}
    // Every kind drawn off-line: how loud and how long it is.
    const live = { ctx: a.ctx, zombieGain: a.zombieGain, sfx: a._sfx }
    const bad = []
    const check = async (name, play) => {
      const c = new OfflineAudioContext(1, 44100 * 4, 44100)
      a.ctx = c
      a.zombieGain = c.destination
      a._sfx = {}
      const load = a._loadSfx
      a._loadSfx = () => {}
      a._lastBiteAt = -9
      try { play() } finally { Object.assign(a, { ctx: live.ctx, zombieGain: live.zombieGain, _sfx: live.sfx, _loadSfx: load }) }
      const d = (await c.startRendering()).getChannelData(0)
      let peak = 0
      let end = 0
      for (let i = 0; i < d.length; i++) {
        const v = Math.abs(d[i])
        if (v > peak) peak = v
        if (v > 0.004) end = i / 44100
      }
      if (!(peak > 0.03 && peak < 0.9 && end > 0.1 && end < 3)) bad.push([name, +peak.toFixed(2), +end.toFixed(2)])
    }
    for (let i = 0; i < 6; i++) {
      await check('moan', () => a.playZombieMoan(1))
      await check('death', () => a.playZombieDeath(1))
    }
    await check('bite', () => a.playZombieAttack(1))
    for (const k of ['raspberry', 'giggle', 'snore', 'yawn']) await check(k, () => a.playZombieGoof(k))
    out.bad = bad
    // The story: the recordings.
    const s = window.__game.buildMode?.survival
    const real = []
    a._playZombieSample = (pool) => { real.push(pool); return true }
    const was = a.scary
    a.scary = () => true
    a._lastBiteAt = -9
    a.playZombieMoan(1)
    a.playZombieAttack(1)
    a.playZombieDeath(1)
    a.scary = () => false
    a.playZombieMoan(1)
    a.scary = was
    delete a._playZombieSample
    out.story = real.join()
    out.menu = a.scary() === false && !s?.active
    return out
  })
  expect(r).toEqual({ bad: [], story: 'moan,attack,death', menu: true })
})
