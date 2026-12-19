// Bonus Reroll + Wild Zones (GunReroll.js, WildZones.js, 2026-12-19,
// twenty-third idea list #3 and #4).
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import en from '../src/game/i18n/twentythird34-en.js'
import zh from '../src/game/i18n/twentythird34-zh.js'
import hi from '../src/game/i18n/twentythird34-hi.js'
import es from '../src/game/i18n/twentythird34-es.js'

test('Bonus Reroll and Wild Zones text is in all four languages', () => {
  const keys = Object.keys(en).sort()
  for (const l of [zh, hi, es]) expect(Object.keys(l).sort()).toEqual(keys)
})

// Starts a solo game as a player past the calm start.
async function start(page, mode = 'classic') {
  await gotoAndWaitForGame(page)
  await page.evaluate(async (m) => {
    const g = window.__game
    g.__testNoDraw = true
    localStorage.removeItem('gayz-play-saved-run')
    localStorage.setItem('gayz-ring-tutorial', '1')
    g.careerStats.totalRuns = 5
    g.careerStats.totalKills = 500
    g.settings.selectedGameMode = m
    g.playBtn.click()
    for (let i = 0; i < 600 && !g.buildMode?.survival?.active; i++) await new Promise((res) => setTimeout(res, 100))
    const s = g.buildMode.survival
    if (s._picking && !s.ring) s._pickWeapon('rifle')
    s.onboard?.end()
    s._spawnTimer = Infinity
  }, mode)
}

test('Bonus Reroll: coins swap the bonus line, the tier stays, dear ones ask twice', async ({ page }) => {
  await start(page)
  const r = await page.evaluate(() => {
    const g = window.__game
    const s = g.buildMode.survival
    const inv = s.inv
    const out = {}
    g.settings.confirmBuyOver = '100'
    const row = (where) => document.querySelector(`#play-inventory [data-reroll="${where}"]`)
    const tap = (where) => row(where).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    const gun = (st, t) => ({ kind: 'gun', id: 'rifle', n: 1, r: { s: st, t } })
    inv.reset('rifle')
    inv.hotbar[1] = gun('damage', 1)
    inv.grid[0] = gun('mag', 3)
    inv.grid[1] = { kind: 'gun', id: 'rifle', n: 1, r: { s: 'blood', t: 4 } }
    s.coins = 60
    inv.show(true)
    inv.tab = 'craft'
    inv.render()
    out.rows = document.querySelectorAll('#play-inventory [data-reroll]').length === 2
    out.tooDear = row('grid:0').disabled && !row('hotbar:1').disabled
    // Cheap: one tap. Never the same bonus, same tier, paid for.
    tap('hotbar:1')
    out.swapped = inv.hotbar[1].r.s !== 'damage' && inv.hotbar[1].r.t === 1 && s.coins === 10
    out.broke = row('hotbar:1').disabled
    // 100 or more asks first.
    s.coins = 1000
    inv.render()
    tap('grid:0')
    out.asks = s.coins === 1000 && inv.grid[0].r.s === 'mag'
    tap('grid:0')
    out.sure = s.coins === 800 && inv.grid[0].r.s !== 'mag' && inv.grid[0].r.t === 3
    // Many rolls: always another line, always one the gun can have.
    g.settings.confirmBuyOver = 'never'
    s.coins = 1e6
    let same = 0
    for (let i = 0; i < 60; i++) {
      const was = inv.hotbar[1].r.s
      tap('hotbar:1')
      if (inv.hotbar[1].r.s === was || inv.hotbar[1].r.s === 'spread' && !(s.weapon.spread > 0)) same++
    }
    out.alwaysNew = same === 0
    // A bigger magazine in hand rolled away: its bullets aren't lost.
    inv.hotbar[1] = gun('mag', 3)
    inv.select(1)
    s.mag = s.magSize()
    const bullets = s.mag + s.reserve
    inv.render()
    tap('hotbar:1')
    out.bullets = s.mag === s.magSize() && s.mag + s.reserve === bullets
    // Games where coins buy nothing.
    s.cfg.ironMode = true
    inv.render()
    out.iron = !row('hotbar:1')
    inv.show(false)
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})

test('Wild Zones: farther out = tougher zombies, better loot, a pill; home and servers are plain', async ({ page }) => {
  await start(page)
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const w = s.wild
    const pos = s.bm.tryMode.pos
    const out = {}
    const home = { x: pos.x, y: pos.y, z: pos.z }
    const go = (d) => { pos.x = w.start.x + d; pos.z = w.start.z; w.update() }
    const pill = () => document.getElementById('pill-wild')
    const on = () => !!pill()?.classList.contains('on')
    const near = (a, b) => Math.abs(a - b) < 1e-6
    w.update()
    out.homePlain = w.here === 0 && !on() && w.gunMult() === 1
    const zones = []
    for (const d of [149, 150, 299, 300, 499, 500, 3000]) { go(d); zones.push(w.here) }
    out.rings = zones.join('') === '0112233'
    out.pill = on() && pill().textContent.includes('3')
    go(495)
    const edge = w.here
    go(480)
    out.edge = edge === 3 && w.here === 2
    // The same zombie, at home and in the outer ring.
    const zombie = (d) => { const z = s._extraZombie(w.start.x + d, home.y, w.start.z, null); return z }
    const a = zombie(10)
    const b = zombie(600)
    out.tougher = near(b.maxHealth, a.maxHealth * 2) && near(b.health, b.maxHealth) && near(b.damageMult / a.damageMult, 1.5) && !a.wild && b.wild === 3
    // 0.3 is no drop at home (1 in 4), but is one out there; twice the coins.
    s.combo.clear()
    s.guard.clear()
    const fake = (vals) => { let i = 0; return () => vals[i++ % vals.length] }
    out.noDrop = s.zloot.dropFrom(a, fake([0.3, 0.9, 0])).length === 0
    const far = s.zloot.dropFrom(b, fake([0.3, 0.9, 0]))[0]
    const close = s.zloot.dropFrom(a, fake([0.1, 0.9, 0]))[0]
    out.coins = far.item.kind === 'coins' && far.item.n === close.item.n * 2
    out.ringTwice = !w.twice(a, 0) && w.twice(b, 0.6) && !w.twice(b, 0.8)
    // Not while dead, on a server, or in a mode without it.
    go(600)
    s.dead = true
    w.update()
    out.dead = !on()
    s.dead = false
    s.cfg.mode = 'speedrun'
    w.update()
    out.speedrun = !on() && w.here === 0
    s.cfg.mode = 'classic'
    w.update()
    out.back = on()
    pos.x = home.x
    pos.z = home.z
    w.update()
    out.homeAgain = !on() && w.gunMult() === 1
    for (const z of [...s.zombies]) s._removeZombie(z)
    s.zombies = []
    return out
  })
  for (const [k, v] of Object.entries(r)) expect(v, k).toBe(true)
})
