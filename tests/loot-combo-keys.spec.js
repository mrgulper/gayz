// Loot Combo + Loot Keys (LootCombo.js, LootKeys.js, 2026-12-18,
// twenty-second idea list #1 and #2).
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import en from '../src/game/i18n/twentysecond12-en.js'
import zh from '../src/game/i18n/twentysecond12-zh.js'
import hi from '../src/game/i18n/twentysecond12-hi.js'
import es from '../src/game/i18n/twentysecond12-es.js'

test('Loot Combo and Loot Keys text is in all four languages', () => {
  const keys = Object.keys(en).sort()
  for (const l of [zh, hi, es]) expect(Object.keys(l).sort()).toEqual(keys)
})

// Starts Classic as a player with 500 kills (past the calm start).
async function start(page) {
  await gotoAndWaitForGame(page)
  await page.evaluate(async () => {
    const g = window.__game
    g.__testNoDraw = true
    localStorage.removeItem('gayz-play-saved-run')
    g.careerStats.totalRuns = 5
    g.careerStats.totalKills = 500
    g.settings.selectedGameMode = 'classic'
    g.playBtn.click()
    for (let i = 0; i < 600 && !g.buildMode?.survival?.active; i++) await new Promise((res) => setTimeout(res, 100))
    const s = g.buildMode.survival
    if (s._picking) s._pickWeapon('rifle')
    s.onboard?.end()
    s._spawnTimer = Infinity
  })
}

test('Loot Combo: quick kills level up, drops get better, it runs out and ends on death', async ({ page }) => {
  await start(page)
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const c = s.combo
    const out = {}
    const pill = () => document.getElementById('pill-combo')
    const on = () => !!pill()?.classList.contains('on')
    c.clear()
    c.onKill()
    out.quietAtOne = !on() && c.level === 0
    const levels = []
    for (let i = 1; i < 10; i++) { c.onKill(); levels.push(c.level) }
    out.levels = levels.join('') === '011122223'
    out.pill = on() && pill().classList.contains('hot') && /x4/.test(pill().textContent)
    // 0.3 is no drop normally (1 in 4), but is one at the top level (1 in 2).
    const at = { x: 0, y: 0, z: 0 }
    const fake = (vals) => { let i = 0; return () => vals[i++ % vals.length] }
    const big = s.zloot.dropFrom(at, fake([0.3, 0.9, 0]))
    out.betterChance = big.length === 1 && big[0].item.kind === 'coins'
    out.gemShare = s.zloot.dropFrom(at, fake([0.1, 0.1]))[0].item.kind === 'gem'
    out.ringTwice = c.twice(0.99)
    // The bar drains, then it's over.
    c.update(4)
    out.bar = pill().style.getPropertyValue('--combo') === '50%'
    c.update(4.1)
    out.over = c.kills === 0 && !on()
    out.normalAgain = s.zloot.dropFrom(at, fake([0.3, 0.9, 0])).length === 0
    out.smaller = s.zloot.dropFrom(at, fake([0.1, 0.9, 0]))[0].item.n * 2 === big[0].item.n
    // A real kill counts; dying ends it.
    const p = s.bodyPos()
    const kill = () => s.damageZombie(s._makeZombie(++s._zid, p.x + 5, p.y, p.z, 50, false, null), 1e9)
    kill()
    kill()
    out.realKills = c.kills === 2 && on()
    s._hurtAt = 0
    s.health = 0
    s._die(false)
    out.death = c.kills === 0 && !on()
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

test('Loot Keys: zombies drop keys, the Locked Chest needs one and bursts into loot; keys are saved', async ({ page }) => {
  await start(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const K = s.keys
    const L = s.zloot
    const out = {}
    const z = { x: 0, y: 0, z: 0 }
    K.clear()
    // The drop: a low roll, a boss, or a long dry spell.
    out.noDrop = K.onKill(z, 0.9) === null
    out.drop = K.onKill(z, 0.01)?.item.kind === 'key'
    out.boss = K.onKill({ ...z, boss: true }, 0.9)?.item.kind === 'key'
    let n = 0
    for (let i = 0; i < 25; i++) if (K.onKill(z, 0.9)) n++
    out.pity = n === 1
    // Not in wave 1; from wave 2 a chest stands nearby.
    s.wave = 1
    for (let i = 0; i < 50; i++) K.update(0.1)
    out.notYet = !K.at
    s.wave = 2
    for (let i = 0; i < 600 && !K.at; i++) K.update(0.1)
    const me = s.bodyPos()
    out.placed = !!K.at && bm._blocks.get(K.chest) === 'lootchest'
    if (!K.at) return out
    const { x, y, z: cz } = K.at
    const far = Math.hypot(x - me.x, cz - me.z)
    out.near = far > 9 && far < 27
    // No key: it stays shut.
    const count = L.list.length
    s.useChest(x, y, cz)
    out.locked = !!K.at && L.list.length === count
    // A key picked up: counted, and the pill points to the chest.
    L.collect(L.spawn({ kind: 'key' }, me.x, me.y, me.z))
    K.update(0.1)
    const pill = document.getElementById('pill-lootkey')
    out.pill = K.held === 1 && pill.classList.contains('on') && /[↑↗→↘↓↙←↖]/.test(pill.textContent)
    // Looking straight at the chest, the arrow points up; from behind, down.
    const real = bm.camera.getWorldDirection
    const look = (dx, dz) => { bm.camera.getWorldDirection = (v) => v.set(dx, 0, dz); K.update(0.01); return pill.textContent.slice(-1) }
    const dx = (x + 0.5 - me.x) / far
    const dz = (cz + 0.5 - me.z) / far
    out.arrows = look(dx, dz) + look(-dx, -dz) + look(dz, -dx) + look(-dz, dx) === '↑↓→←'
    bm.camera.getWorldDirection = real
    // Saved with the run, and anything silly in the save is cleaned.
    out.saved = s.saveRun() && s.constructor.savedRun().keys === 1
    const raw = JSON.parse(localStorage.getItem('gayz-play-saved-run'))
    localStorage.setItem('gayz-play-saved-run', JSON.stringify({ ...raw, keys: 'lots', globes: [[1, 2, 3]], souvenirs: 'x' }))
    const back = s.constructor.savedRun()
    out.cleaned = back.keys === 0 && back.globes.length === 1 && back.souvenirs.length === 0
    localStorage.removeItem('gayz-play-saved-run')
    // With the key: open, loot bursts out, the chest is gone for a while.
    const before = L.list.length
    const chests = s.stats.chests
    s.useChest(x, y, cz)
    const burst = L.list.slice(before).map((d) => d.item.kind)
    out.opened = K.held === 0 && !K.at && burst.filter((k) => k === 'coins').length === 4 && burst.includes('power')
    out.counted = s.stats.chests === chests + 1
    out.blockGone = bm._blocks.get(bm._key(x, y, cz)) !== 'lootchest'
    K.update(0.1)
    out.waits = !K.at && !pill.classList.contains('on')
    // Dug up: gone, then another one comes.
    K.build(x, y - 1, cz)
    bm.removeBlock(x, y, cz)
    K.update(0.1)
    out.dugUp = !K.at
    // Online and new players' calm start: no keys.
    g.careerStats.totalKills = 0
    s._startedAt = performance.now()
    out.calm = K.onKill(z, 0) === null
    s.stop()
    out.cleared = !K.at && K.held === 0
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})
