// Zombie Loot (ZombieLoot.js, the first-5-minutes batch, 2026-12-15):
// in Classic about 1 in 4 zombies drops coins, a gem or a power-up; a boss
// always drops; gems and coins are kept when you die, power-ups are lost.
// Also the calm start, the softer wave 1 and the shorter death card.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import en from '../src/game/i18n/loot-en.js'
import zh from '../src/game/i18n/loot-zh.js'
import hi from '../src/game/i18n/loot-hi.js'
import es from '../src/game/i18n/loot-es.js'

test('Zombie loot text is in all four languages', () => {
  const keys = Object.keys(en).sort()
  for (const l of [zh, hi, es]) expect(Object.keys(l).sort()).toEqual(keys)
})

test('Zombie loot: Classic drops coins, gems and power-ups; kept on death; calm start', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    g.careerStats.totalRuns = 1
    g.careerStats.totalKills = 0
    g.settings.selectedGameMode = 'classic'
    g.playBtn.click()
    for (let i = 0; i < 600 && !g.buildMode?.survival?.active; i++) await new Promise((res) => setTimeout(res, 100))
    const s = g.buildMode.survival
    const L = s.zloot
    const out = { has: !!L, ring: !!s.ringLoot }
    // A new player starts holding the beginner gun - no picker (2nd check).
    out.autoGun = !s._picking && s.weaponId === 'rifle'
    // ...and their first kill of the game always drops a power-up.
    const first = L.dropFrom({ x: 0, y: 0, z: 0 }, () => 0.99)
    out.firstDrop = first.length === 1 && first[0].item.kind
    // New players: at most 2 empty kills in a row, a power-up at least
    // every 6 kills, and bullets when nearly out (once, not a pile).
    const roll9 = () => 0.9
    const kindsOf = (n) => Array.from({ length: n }, () => L.dropFrom({ x: 0, y: 0, z: 0 }, roll9)[0]?.item.kind || '-').join(',')
    out.pity = kindsOf(6)
    const ammo0 = [s.mag, s.reserve]
    s.mag = 10
    s.reserve = 30
    out.lowAmmo = kindsOf(2)
    const box = L.list.find((x) => x.item.kind === 'ammo')
    // It flies over by itself from 20 blocks away.
    const here = s.bodyPos()
    Object.assign(box, { x: here.x + 20, y: here.y + 1, z: here.z, age: 1 })
    for (let i = 0; i < 60; i++) L.update(1 / 30)
    out.ammoGot = L.list.includes(box) ? 'still there' : s.reserve
    ;[s.mag, s.reserve] = ammo0
    // Calm start: zombies start 22-34 blocks away.
    const me = s.bodyPos()
    for (let i = 0; i < 100 && !(s._flow?.size > 500); i++) { s.update(0.05); await new Promise((res) => setTimeout(res, 20)) }
    const gaps = s._spawnSpots().map(([x, , z]) => Math.hypot(me.x - x - 0.5, me.z - z - 0.5))
    out.nearSpawns = gaps.length > 0 && Math.min(...gaps) >= 21 && Math.max(...gaps) <= 35
    // Loot news shows at once, not behind waiting messages.
    s.onboard.end()
    s._msgQueue = [['waiting', 2, s._msgClock || 0, null]]
    s._lootMessage('loot now', 2)
    out.lootFirst = document.getElementById('build-play-msg').textContent
    s._msgQueue.length = 0
    L._dry = 0
    L._noPower = 0
    for (const x of [...L.list]) L._remove(x)
    // The roll: a normal zombie drops ~1 in 4 (0.1 drops, 0.9 doesn't).
    const fake = (vals) => { let i = 0; return () => vals[i++ % vals.length] }
    out.none = L.dropFrom({ x: 0, y: 0, z: 0 }, fake([0.9])).length
    const coin = L.dropFrom({ x: 0, y: 0, z: 0 }, fake([0.1, 0.9, 0.5]))
    const gem = L.dropFrom({ x: 0, y: 0, z: 0 }, fake([0.1, 0.01]))
    const pow = L.dropFrom({ x: 0, y: 0, z: 0 }, fake([0.1, 0.2, 0.5]))
    const boss = L.dropFrom({ x: 0, y: 0, z: 0, boss: true }, fake([0.9]))
    out.kinds = [coin[0].item.kind, gem[0].item.kind, pow[0].item.kind, boss.map((d) => d.item.kind).join('+')].join(',')
    // Never a skin or hat.
    out.noCosmetics = L.list.every((d) => ['coins', 'gem', 'power'].includes(d.item.kind))
    // Picking up: coins go to the run, a gem is counted, a power-up starts.
    const before = s._coinsEarned
    L.collect(coin[0])
    out.coins = s._coinsEarned > before
    L.collect(gem[0])
    out.gems = L.gems
    pow[0].item.id = 'shield'
    L.collect(pow[0])
    out.shield = L.shielded()
    const hp = s.health
    s._hurtPlayer(20)
    out.blocked = s.health === hp
    L.active = { fire: 5, speed: 5 }
    out.fire = L.damageMult() > 1
    out.speed = L.speedMult() > 1
    // Walking into a drop picks it up.
    const p = s.bodyPos()
    const d = L.spawn({ kind: 'coins', n: 10 }, p.x + 0.2, p.y + 0.8, p.z)
    d.age = 5
    for (let i = 0; i < 20; i++) L.update(1 / 30)
    out.walked = !L.list.includes(d)
    // Calm start: a new player's first minutes have no bleeding / Diner.
    out.calm = s._calmStart()
    // One at a time: Next up shows first; winter, Lucky Wheel prompt and
    // Bingo and the Weekly Story message wait their turn (CALM_QUEUE); a veteran sees them all now.
    out.held = ['winter', 'wheel', 'bingo', 'story'].every((id) => s._calmLeft(id) > 0)
    s.bingo?.calmCheck()
    out.bingoHidden = !document.getElementById('pill-bingo')?.classList.contains('on')
    // Big events wait too (5th check, 2026-12-18: a Camp Siege hit at 2:55):
    // Camp Siege, the weekend Titan, Blood Moon, Blackout.
    const bigEvents = () => {
      const rand = Math.random
      const real = { wave: s.wave, night: s.bm.sky.nightAmount, time: s.bm.sky.time, center: s.siege.center, siege: s.siege.start, moon: s.bloodMoon.start, dark: s.blackout.start, force: s.titan.force }
      const got = []
      Math.random = () => 0
      s.wave = 6
      s.bm.sky.nightAmount = () => 1
      s.bm.sky.time = 'cycle'
      s.siege.center = () => s.bodyPos()
      s.siege.start = () => got.push('siege')
      s.bloodMoon.start = () => got.push('moon')
      s.blackout.start = () => got.push('dark')
      s.titan.force = true
      s.bloodMoon._rolled = s.blackout._rolled = false
      s.siege.lastWave = -99
      s.siege.onWave(6)
      s.bloodMoon.update()
      s.blackout.update(0)
      if (s.titan.possible()) got.push('titan')
      Math.random = rand
      s.wave = real.wave
      s.bm.sky.nightAmount = real.night
      s.bm.sky.time = real.time
      Object.assign(s.siege, { center: real.center, start: real.siege })
      s.bloodMoon.start = real.moon
      s.blackout.start = real.dark
      s.titan.force = real.force
      return got.join(',')
    }
    out.calmEvents = bigEvents()
    g.careerStats.totalKills = 500
    out.vetEvents = bigEvents()
    out.veteran = ['winter', 'wheel', 'bingo', 'story'].every((id) => s._calmLeft(id) === 0)
    out.vetCalm = s._calmStart()
    g.careerStats.totalKills = 0
    // Side events wait during the calm start: their timers don't run.
    const gnomeNext = s.gnomes?.wait
    for (let i = 0; i < 40; i++) s.update(0.05)
    out.gnomesPaused = !s.gnomes || s.gnomes.wait === gnomeNext
    // Calm wave 1: no more than CALM_ALIVE zombies out at once.
    out.cap = s.zombies.length <= 3
    // The first Next up step is picking up loot.
    out.firstStep = s.firstSteps.next()?.id
    // Dying: power-ups end; gems are paid to my gems.
    for (const x of [...L.list]) L._remove(x)
    const gemsBefore = g.gems
    s.health = 0
    s._die(false)
    out.powersGone = Object.keys(L.active).length === 0
    out.gemsPaid = g.gems - gemsBefore
    out.kept = document.getElementById('build-play-over-best').textContent
    out.joke = document.getElementById('build-play-over-joke').textContent
    return out
  })
  expect(r).toMatchObject({ has: true, ring: false, none: 0, kinds: 'coins,gem,power,gem+coins+power', noCosmetics: true, coins: true, gems: 1, shield: true, blocked: true, fire: true, speed: true, walked: true, calm: true, held: true, bingoHidden: true, veteran: true, vetCalm: false, autoGun: true, firstDrop: 'power', pity: '-,-,coins,-,-,power', lowAmmo: 'ammo,-', ammoGot: 90, nearSpawns: true, lootFirst: 'loot now', calmEvents: '', vetEvents: 'siege,moon,dark,titan', gnomesPaused: true, cap: true, firstStep: 'loot', powersGone: true, gemsPaid: 1, joke: '' })
  expect(r.kept).toContain('You keep')
})
