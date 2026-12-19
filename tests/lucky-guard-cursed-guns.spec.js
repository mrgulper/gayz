// Lucky Guard + Cursed Guns (LuckyGuard.js, CursedGuns.js, 2026-12-19,
// twenty-second idea list #3 and #4).
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import en from '../src/game/i18n/twentysecond34-en.js'
import zh from '../src/game/i18n/twentysecond34-zh.js'
import hi from '../src/game/i18n/twentysecond34-hi.js'
import es from '../src/game/i18n/twentysecond34-es.js'

test('Lucky Guard and Cursed Guns text is in all four languages', () => {
  const keys = Object.keys(en).sort()
  for (const l of [zh, hi, es]) expect(Object.keys(l).sort()).toEqual(keys)
})

// Starts a game as a player with 500 kills (past the new-player rules).
async function start(page, mode = 'classic') {
  await gotoAndWaitForGame(page)
  await page.evaluate(async (mode) => {
    const g = window.__game
    g.__testNoDraw = true
    localStorage.removeItem('gayz-play-saved-run')
    g.careerStats.totalRuns = 5
    g.careerStats.totalKills = 500
    g.settings.selectedGameMode = mode
    g.playBtn.click()
    for (let i = 0; i < 600 && !g.buildMode?.survival?.active; i++) await new Promise((res) => setTimeout(res, 100))
    const s = g.buildMode.survival
    if (s._picking) s._pickWeapon('rifle')
    s.onboard?.end()
    s._spawnTimer = Infinity
  }, mode)
}
const failed = (r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))

test('Lucky Guard: a long spell without a gem or power-up ends with one; saved with the run', async ({ page }) => {
  await start(page)
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const G = s.guard
    const out = {}
    const at = { x: 0, y: 0, z: 0 }
    const fake = (vals) => { let i = 0; return () => vals[i++ % vals.length] }
    const pill = () => document.getElementById('pill-guard')
    const on = () => !!pill()?.classList.contains('on')
    s.combo.clear()
    G.clear()
    // Nothing for 9 kills: no pill yet. Then it counts down.
    for (let i = 0; i < 9; i++) s.zloot.dropFrom(at, () => 0.99)
    out.quiet = !on() && G.dry === 9
    s.zloot.dropFrom(at, () => 0.99)
    out.pill = on() && /5/.test(pill().textContent)
    // Coins aren't a good drop: the count goes on.
    out.coins = s.zloot.dropFrom(at, fake([0.1, 0.9, 0]))[0].item.kind === 'coins' && G.dry === 11
    for (let i = 0; i < 3; i++) s.zloot.dropFrom(at, () => 0.99)
    out.next = G.left === 1 && on()
    // Saved with the run, and nonsense in a save is cleaned.
    out.saved = s.saveRun() && s.constructor.savedRun().guard === 14
    const raw = JSON.parse(localStorage.getItem('gayz-play-saved-run'))
    localStorage.setItem('gayz-play-saved-run', JSON.stringify({ ...raw, guard: 'lots' }))
    out.cleaned = s.constructor.savedRun().guard === 0
    localStorage.removeItem('gayz-play-saved-run')
    G.restore(99)
    out.capped = G.dry === 14
    // The 15th: promised, even on the worst roll.
    const drop = s.zloot.dropFrom(at, () => 0.99)
    out.promised = drop.length === 1 && drop[0].item.kind === 'power' && G.dry === 0 && !on()
    // Now and then it's a gem; a lucky gem or a boss starts the count again.
    G.dry = 14
    out.gem = s.zloot.dropFrom(at, () => 0.1)[0].item.kind === 'gem'
    G.dry = 8
    out.lucky = s.zloot.dropFrom(at, fake([0.1, 0.01]))[0].item.kind === 'gem' && G.dry === 0
    G.dry = 8
    s.zloot.dropFrom({ ...at, boss: true }, () => 0.5)
    out.boss = G.dry === 0
    return out
  })
  expect(failed(r)).toEqual({})
})

test('Lucky Guard in Spin Ring: the 20th drop without a Rare is a Rare', async ({ page }) => {
  await start(page)
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const G = s.guard
    const out = {}
    s.ringLoot = {} // counts like a Spin Ring game
    G.clear()
    const keys = Array.from({ length: 20 }, () => G.ring('brick:common'))
    out.nineteen = keys.slice(0, 19).every((k) => k === 'brick:common')
    out.rare = keys[19] === 'brick:rare' && G.dry === 0
    G.dry = 10
    out.natural = G.ring('brick:epic') === 'brick:epic' && G.dry === 0
    s.ringLoot = null
    return out
  })
  expect(failed(r)).toEqual({})
})

test('Cursed Guns: stronger in hand, each with its catch, never merged, kept by a save', async ({ page }) => {
  await start(page)
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const { inv, curse } = s
    const out = {}
    const base = { damage: 34, rate: 0.11 }
    const near = (a, b) => Math.abs(a - b) < 1e-6
    const pill = () => document.getElementById('pill-curse')
    const hold = (c, id = 'rifle') => {
      inv.hotbar[0] = { kind: 'gun', id, n: 1, ...(c ? { r: { s: c, t: 4 } } : {}) }
      inv.select(0)
      s._reloadLeft = 0
      s._nextShotAt = 0
      s.mag = s.magSize()
      curse.update()
    }
    hold('')
    out.plain = near(s.weapon.damage, base.damage) && !curse.on && !pill()?.classList.contains('on')
    // Blood: double damage, a shot costs health, never the last 10.
    hold('blood')
    out.bloodHits = near(s.weapon.damage, 68)
    out.pill = pill().classList.contains('on')
    out.slot = !!document.querySelector('.build-hotbar-slot.rolled.t4')
    s.health = 50
    out.fired = s.tryFire() === true
    out.bloodCost = s.health < 50 && s.health > 49
    s.health = 10
    s._nextShotAt = 0
    s.tryFire()
    out.bloodFloor = s.health === 10
    // Glass: hits on me hurt half as much again.
    hold('glass')
    out.glass = near(s.weapon.damage, 34 * 1.8) && curse.hurtMult() === 1.5
    s._campSafe = () => false // (a game starts in the safe camp)
    const bite = () => { s.health = 100; s.armor = 0; s._hurtPlayer(10, null); return 100 - s.health }
    const worse = bite()
    hold('')
    const normal = bite()
    out.glassHurts = normal === 0 ? 'no bite landed' : near(worse, normal * 1.5)
    // Lead: slower.
    hold('lead')
    out.lead = near(s.weapon.damage, 34 * 1.8) && curse.speed() === 0.75
    // Jam: faster, and a jam stops the shot for a moment.
    hold('jam')
    out.jamRate = near(s.weapon.rate, 0.11 / 1.6)
    const real = Math.random
    Math.random = () => 0
    const mag = s.mag
    out.jammed = s.tryFire() === false && s.mag === mag && s._nextShotAt > performance.now() + 1000
    Math.random = real
    // Swapped away: the catch stops.
    hold('glass')
    inv.hotbar[1] = null
    inv.select(1)
    curse.update()
    out.swapped = curse.hurtMult() === 1 && !pill().classList.contains('on')
    // The Gun Bench never takes them.
    for (let i = 0; i < 3; i++) inv.hotbar[i] = { kind: 'gun', id: 'rifle', n: 1, r: { s: 'glass', t: 4 } }
    const bench = () => /data-merge="rifle"/.test(inv.crafting.html())
    out.noMerge = !bench()
    for (let i = 0; i < 3; i++) inv.hotbar[i].r = { s: 'damage', t: 1 }
    out.othersMerge = bench()
    for (let i = 0; i < 3; i++) inv.hotbar[i].r = { s: 'glass', t: 4 }
    // Saved and brought back; a curse a gun can't have is dropped.
    const d = JSON.parse(JSON.stringify(inv.serialize()))
    d.h[1] = ['gun', 'melee', 1, 0, ['jam', 4]]
    d.h[2] = ['gun', 'rifle', 1, 0, ['toString', 4]]
    d.h[3] = ['gun', 'rifle', 1, 0, ['toString', 1]]
    inv.restore(d)
    out.saved = inv.hotbar[0].r?.s === 'glass' && inv.hotbar[0].r?.t === 4
    out.cleaned = !inv.hotbar[1].r && !inv.hotbar[2].r && !inv.hotbar[3].r
    const text = inv._label(inv.hotbar[0]) + inv._about(inv.hotbar[0])
    out.card = /Cursed/.test(text) && /80%/.test(text) && !/\{/.test(text)
    // A Locked Chest can hold one: never a Coming Soon gun.
    inv.hotbar.fill(null)
    inv.grid.fill(null)
    Math.random = () => 0.19
    s.keys.build(5, 5, 5)
    s.keys.held = 1
    s.keys.onOpen(s.keys.chest, 0.9)
    Math.random = real
    const got = [...inv.hotbar, ...inv.grid].filter((it) => it?.r?.t === 4)
    out.chest = got.length === 1 && !['crossbow', 'launcher', 'minigun', 'suppressedsmg', 'revolver'].includes(got[0].id)
    // Dying takes the pill down.
    inv.hotbar[0] = { kind: 'gun', id: 'rifle', n: 1, r: { s: 'glass', t: 4 } }
    inv.select(0)
    curse.update()
    s.health = 0
    s._die(false)
    out.death = !pill().classList.contains('on')
    return out
  })
  expect(failed(r)).toEqual({})
})
