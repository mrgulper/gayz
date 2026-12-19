// Two real game pages playing the online features together (2026-12-03).
// Server modes go through the servers' real rules (api/_lib/servers.js)
// on an in-memory database; nothing here touches live Firebase.
import { test, expect } from '@playwright/test'
import { serverWorld, hostAndGuest, settle, until, friendPair } from './two-player-harness.js'
import { fakeFirestore } from './fakeFirestore.js'
import { cleanPartyExt } from '../api/_lib/servers.js'
import { readFileSync } from 'node:fs'

// (Read from the file: importing it here would load the whole game.)
const PARTY_MODES = JSON.parse(readFileSync(new URL('../src/game/PartyModes.js', import.meta.url), 'utf8').match(/export const PARTY_MODES = (\[[^\]]*\])/)[1].replace(/'/g, '"'))

// The host's round starts now (skips the 8 s wait), then both sync.
// Each test opens its own browser windows: close them after, so later
// tests don't share the machine with leftover games.
test.afterEach(async ({ browser }) => {
  for (const c of browser.contexts()) await c.close().catch(() => {})
})

async function startRound(a, b) {
  // The host must see the guest first (alone, a bot can get the guest's
  // part - flaky until 2026-12-03).
  await until(a, b, a, () => window.__game.buildMode.survival.party._people().filter((p) => !p.bot).length >= 2)
  // Only skips the wait: on slow CI the round may have begun already, and
  // left = 0 then ended it (and the end vote could switch modes; 2026-12-04).
  await a.evaluate(() => { const pm = window.__game.buildMode.survival.party; if (pm.phase === 'wait') { pm.left = 0; pm.update(0.05) } })
  await until(a, b, b, () => window.__game.buildMode.survival.party.phase === 'play')
}

test('Horde Boss: a real guest plays with the host - the Boss drops, the survivor shoots', async ({ browser }) => {
  test.setTimeout(480000)
  const w = serverWorld(browser)
  const { a, b } = await hostAndGuest(w, 'hordeBoss')
  const ids = async (p) => p.evaluate(() => { const pm = window.__game.buildMode.survival.party; return { me: pm.myId, phase: pm.phase, boss: pm.ext.boss } })
  const seen = async (p) => p.evaluate(() => window.__game.buildMode.survival.party.ext.zombies.map((z) => z.id))
  await settle(a, b)
  const bosses = []
  for (let round = 1; round <= 2; round++) {
    if (round === 2) {
      // Round over: the next one (the Boss passes to the other player).
      // (The end-of-round mode vote keeps Horde Boss here.)
      const r2 = await a.evaluate(() => { const pm = window.__game.buildMode.survival.party; pm.nextVote.winner = () => pm.kind; pm._timeUp(); for (let i = 0; i < 12 && (pm.phase !== 'play' || i === 0); i++) { pm.left = 0; pm.update(0.05) } return pm.round })
      await until(a, b, b, (r) => { const pm = window.__game.buildMode.survival.party; return pm.round === r && pm.phase === 'play' }, r2)
    } else await startRound(a, b)
    const A = await ids(a)
    const B = await ids(b)
    expect(A.phase).toBe('play')
    expect(B.phase).toBe('play')
    // Both screens agree on who's the Boss, and it's one of the two players.
    expect(B.boss).toBe(A.boss)
    expect([A.me, B.me]).toContain(A.boss)
    const [boss, surv] = A.boss === A.me ? [a, b] : [b, a]
    // The Boss drops a walker away from everyone (the real click()).
    const before = await a.evaluate(() => window.__game.buildMode.survival.party.ext.zombies.length)
    await boss.evaluate(() => {
      const pm = window.__game.buildMode.survival.party
      const H = pm.ext
      H.goo = 100
      H.kind = 0
      // Survivors kept well away from the drop spot.
      const h = pm.home
      H._cam = { x: h.x + 12.5, z: h.z - 12.5 }
      H._dropAt = 0
      window.__clicked = H.click()
    })
    await until(a, b, a, (n) => window.__game.buildMode.survival.party.ext.zombies.length === n, before + 1)
    const hostList = await seen(a)
    await until(a, b, b, (l) => JSON.stringify(window.__game.buildMode.survival.party.ext.zombies.map((z) => z.id)) === l, JSON.stringify(hostList))
    const guestList = await seen(b)
    expect(hostList.length).toBe(before + 1)
    expect(guestList).toEqual(hostList)
    // The survivor shoots it (a real shot() along a ray at it).
    const zid = hostList[hostList.length - 1]
    await surv.evaluate((id) => {
      const s = window.__game.buildMode.survival
      const H = s.party.ext
      const z = H.zombies.find((q) => q.id === id)
      const B = s.B
      const V = s.bm.camera.position.constructor
      const Ray = s.bm._raycaster.ray.constructor
      const from = new V((z.x - 5) * B, (z.y + 1) * B, z.z * B)
      const ray = new Ray(from, new V(1, 0, 0))
      for (let i = 0; i < 6; i++) H.shoot(ray, 50 * B, null, 100)
    }, zid)
    await until(a, b, b, (id) => !window.__game.buildMode.survival.party.ext.zombies.some((z) => z.id === id), zid)
    const after = await seen(a)
    expect(after).not.toContain(zid)
    expect(await seen(b)).not.toContain(zid)

    bosses.push(A.boss === A.me ? 'host' : 'guest')
  }
  expect(bosses.sort()).toEqual(['guest', 'host'])
})

test('Fashion Show: a real guest dresses up, walks and gives stars', async ({ browser }) => {
  test.setTimeout(480000)
  const w = serverWorld(browser)
  const { a, b } = await hostAndGuest(w, 'fashionShow')
  await settle(a, b)
  await startRound(a, b)
  // Host skips the ready wait: dressing starts on both screens.
  await a.evaluate(() => { const F = window.__game.buildMode.survival.party.ext; F.subLeft = 0; window.__game.buildMode.survival.party.update(0.05) })
  await until(a, b, b, () => window.__game.buildMode.survival.party.ext.sub === 'dress')
  const guestId = await b.evaluate(() => window.__game.buildMode.survival.party.myId)
  const hostId = await a.evaluate(() => window.__game.buildMode.survival.party.myId)
  const dress = await b.evaluate(() => {
    const F = window.__game.buildMode.survival.party.ext
    return { sub: F.sub, crown: F.wear('hat', 'crown'), cape: F.wear('cape', 'royalCape') }
  })
  expect(dress).toEqual({ sub: 'dress', crown: true, cape: true })
  await until(a, b, a, (id) => window.__game.buildMode.survival.net.players.get(id)?.cape === 'royalCape', guestId)
  // The host sees the guest's outfit on them.
  const seenOutfit = await a.evaluate((id) => { const p = window.__game.buildMode.survival.net.players.get(id); return [p?.hat, p?.cape] }, guestId)
  expect(seenOutfit).toEqual(['crown', 'royalCape'])
  // Dressing time's up: the host walks first, then the guest.
  await a.evaluate(([h, g]) => {
    const pm = window.__game.buildMode.survival.party
    const F = pm.ext
    F.subLeft = 0
    pm.update(0.05)
    F.order = [h, g, ...F.order.filter((id) => id !== h && id !== g)]
    F.i = -1
    F.votes = {}
    F._next(pm._people())
  }, [hostId, guestId])
  await until(a, b, b, (h) => window.__game.buildMode.survival.party.ext.model === h, hostId)
  // The guest sees the host on the runway and gives 5 stars.
  const g1 = await b.evaluate((h) => { const F = window.__game.buildMode.survival.party.ext; return { model: F.model === h, vote: F.vote(5) } }, hostId)
  expect(g1).toEqual({ model: true, vote: true })
  await until(a, b, a, (g) => window.__game.buildMode.survival.party.ext.votes[g] === 5, guestId)
  const hostGot = await a.evaluate((g) => window.__game.buildMode.survival.party.ext.votes[g], guestId)
  expect(hostGot).toBe(5)
  // Next model: the guest. The host gives 3 stars; the guest's screen shows the totals.
  await a.evaluate(() => { const pm = window.__game.buildMode.survival.party; pm.ext._next(pm._people()); pm.ext.vote(3) })
  await until(a, b, b, (g) => window.__game.buildMode.survival.party.ext.model === g, guestId)
  const g2 = await b.evaluate(([h, g]) => { const F = window.__game.buildMode.survival.party.ext; return { model: F.model === g, hostStars: F.got[h]?.sum >= 5 } }, [hostId, guestId])
  expect(g2).toEqual({ model: true, hostStars: true })
  await a.evaluate(() => { const pm = window.__game.buildMode.survival.party; pm.ext._next(pm._people()) })
  await until(a, b, b, (g) => window.__game.buildMode.survival.party.ext.got[g] !== undefined, guestId)
  const g3 = await b.evaluate((g) => window.__game.buildMode.survival.party.ext.got[g]?.sum >= 3, guestId)
  expect(g3).toBe(true)
})

test('Draw & Guess: a real guest draws for the host, then guesses the host\'s word', async ({ browser }) => {
  test.setTimeout(480000)
  const w = serverWorld(browser)
  const { a, b } = await hostAndGuest(w, 'drawGuess')
  await settle(a, b)
  await startRound(a, b)
  const hostId = await a.evaluate(() => window.__game.buildMode.survival.party.myId)
  const guestId = await b.evaluate(() => window.__game.buildMode.survival.party.myId)
  // The guest draws first, then the host (bots never guess, to keep it ours).
  await a.evaluate(([h, g]) => {
    const pm = window.__game.buildMode.survival.party
    const D = pm.ext
    for (const bt of pm.bots.values()) bt.dgAt = 1e9
    D.sub = 'ready'
    D.subLeft = 0
    pm.update(0.01)
    D.order = [g, h]
    D.i = -1
    D._nextTurn(pm._people())
  }, [hostId, guestId])
  await until(a, b, b, () => window.__game.buildMode.survival.party.ext.iDraw && window.__game.buildMode.survival.party.ext.choices.length === 3)
  // The guest picks a word: the host's round moves on to drawing it.
  const picked = await b.evaluate(() => { const D = window.__game.buildMode.survival.party.ext; D.choose(1); return D.choices[1] })
  const okPick = await until(a, b, a, (n) => { const D = window.__game.buildMode.survival.party.ext; return D.sub === 'draw' && D.word === n }, picked)
  expect(okPick).toBe(true)
  for (const bt of await a.evaluate(() => [...window.__game.buildMode.survival.party.bots.keys()])) expect(bt).toMatch(/^b/)
  await a.evaluate(() => { for (const bt of window.__game.buildMode.survival.party.bots.values()) bt.dgAt = 1e9 })
  // The guest draws a line: it shows on the host's board.
  await until(a, b, b, () => window.__game.buildMode.survival.party.ext.sub === 'draw')
  await b.evaluate(() => { const D = window.__game.buildMode.survival.party.ext; D._last = null; D._ink(5, 5); D._ink(20, 5); D._flushIn = 0; D._flush(0.1) })
  expect(await until(a, b, a, () => window.__game.buildMode.survival.party.ext.ink >= 10)).toBe(true)
  // The host guesses it (in its own language).
  const right = await a.evaluate(() => { const D = window.__game.buildMode.survival.party.ext; return D.guess(D.wordText()) })
  expect(right).toBe('right')
  expect(await until(a, b, b, (h) => window.__game.buildMode.survival.party.ext.got[h] > 0, hostId)).toBe(true)
  // Next turn: the host draws, the guest guesses right and scores.
  await a.evaluate(() => { const pm = window.__game.buildMode.survival.party; pm.ext._nextTurn(pm._people()); pm.ext.choose(0) })
  await until(a, b, b, () => { const D = window.__game.buildMode.survival.party.ext; return D.sub === 'draw' && D.word >= 0 && !D.iDraw })
  const g = await b.evaluate(() => { const D = window.__game.buildMode.survival.party.ext; return D.guess(D.wordText()) })
  expect(g).toBe('right')
  expect(await until(a, b, a, (id) => window.__game.buildMode.survival.party.ext.got[id] > 0, guestId)).toBe(true)
  expect(await until(a, b, b, (id) => window.__game.buildMode.survival.party.ext.got[id] > 0, guestId)).toBe(true)
})

test('Road Trip: a real guest rides, shoots, then drives the bus after the gas stop', async ({ browser }) => {
  test.setTimeout(480000)
  const w = serverWorld(browser)
  const { a, b } = await hostAndGuest(w, 'roadTrip')
  await settle(a, b)
  await startRound(a, b)
  const hostId = await a.evaluate(() => window.__game.buildMode.survival.party.myId)
  const guestId = await b.evaluate(() => window.__game.buildMode.survival.party.myId)
  // Same bus, same road: the host drives first, the wrecks match.
  expect(await until(a, b, b, (h) => window.__game.buildMode.survival.party.ext.driver === h, hostId)).toBe(true)
  const seeds = await Promise.all([a, b].map((p) => p.evaluate(() => { const R = window.__game.buildMode.survival.party.ext; return [R.seed, R.wrecks.map((x) => [x.d, x.x])] })))
  expect(seeds[1]).toEqual(seeds[0])
  // A zombie comes at the bus: the guest sees it and shoots it down.
  const zid = await a.evaluate(() => {
    const R = window.__game.buildMode.survival.party.ext
    // Only this zombie, and it waits: on a slow machine the bus left it
    // behind (or a bot shot it) before the guest ever saw it.
    R.zombies.forEach((z) => R._dropMesh(z))
    R.zombies = []
    R._moveZombies = () => {}
    R._botsShoot = () => {}
    R._spawnIn = 0
    R._spawn(0.01)
    R._spawn = () => {}
    const z = R.zombies[R.zombies.length - 1]
    z.x = R.ox + 8
    z.z = R.oz + 15
    z.hp = z.max = 40
    return z.id
  })
  expect(await until(a, b, b, (id) => window.__game.buildMode.survival.party.ext.zombies.some((z) => z.id === id), zid)).toBe(true)
  await b.evaluate((id) => {
    const s = window.__game.buildMode.survival
    const R = s.party.ext
    const z = R.zombies.find((q) => q.id === id)
    const B = s.B
    const V = s.bm.camera.position.constructor
    const Ray = s.bm._raycaster.ray.constructor
    for (let i = 0; i < 6; i++) R.shoot(new Ray(new V((z.x - 6) * B, (z.y + 1) * B, z.z * B), new V(1, 0, 0)), 50 * B, null, 50)
  }, zid)
  expect(await until(a, b, a, (id) => !window.__game.buildMode.survival.party.ext.zombies.some((z) => z.id === id), zid)).toBe(true)
  // The first gas stop: the bus pulls in, then leaves with the guest at the wheel.
  await a.evaluate(() => {
    const pm = window.__game.buildMode.survival.party
    const R = pm.ext
    for (const k of ['_moveZombies', '_botsShoot', '_spawn']) delete R[k]
    R.dist = R.nextStop() - 0.5
    R.vel = 10
    for (let i = 0; i < 20 && R.sub !== 'stop'; i++) pm.update(0.05)
    R._depart(pm._people())
  })
  const okDrive = await until(a, b, b, (g) => window.__game.buildMode.survival.party.ext.iDrive && window.__game.buildMode.survival.party.ext.driver === g, guestId)
  expect(okDrive).toBe(true)
  // The guest looks right: the host's bus steers that way, and both see it.
  const lane0 = await a.evaluate(() => window.__game.buildMode.survival.party.ext.lane)
  await b.evaluate(() => { window.__game.buildMode._yaw = -Math.PI / 2 })
  await settle(a, b, 2)
  await a.evaluate(() => { const pm = window.__game.buildMode.survival.party; for (let i = 0; i < 20; i++) pm.update(0.05) })
  const lane1 = await a.evaluate(() => window.__game.buildMode.survival.party.ext.lane)
  expect(lane1).toBeGreaterThan(lane0 + 0.5)
  expect(await until(a, b, b, (l) => Math.abs(window.__game.buildMode.survival.party.ext.lane - l) < 1.5, lane1)).toBe(true)
})

// --- friend features over a pretend Firestore (fakeFirestore.js) ---

const PETS = (n) => ({
  list: [
    { id: 1, t: 'a', k: 'wolf', r: 'rare', at: 1 },
    { id: 2, t: 'z', k: null, r: 'epic', n: 3, b: false, at: 2 },
    { id: 3, t: 'a', k: 'cow', r: 'common', at: 3 },
    { id: 4, t: 'a', k: n === 'A' ? 'pig' : 'eagle', r: 'common', at: 4 },
  ],
  team: [1, 2, 3], wins: 0, losses: 0, nextId: 5,
})

test('pet battle with a friend: challenge, yes, the same fight on both screens, cheers cross over', async ({ browser }) => {
  test.setTimeout(360000)
  const fs = fakeFirestore()
  const { a, b } = await friendPair(browser, fs, { creatures: { uA: PETS('A'), uB: PETS('B') } })
  // Ann: Pets tab > Battle a Friend > Bo.
  await a.evaluate(() => { window.__game._openMenuInventoryPanel(); document.getElementById('pets-btn').click() })
  await a.click('#friend-battle-btn')
  await a.click('[data-duel-uid="uB"]')
  // Bo gets the invite box and says yes.
  await b.waitForFunction(() => { const el = document.getElementById('pet-duel-box'); return el && !el.hidden && !el.querySelector('.pet-duel-yes').hidden }, null, { timeout: 60000 })
  expect(await b.textContent('#pet-duel-box .pet-duel-text')).toContain('Ann')
  await b.click('#pet-duel-box .pet-duel-yes')
  // Both battles open with the same dice.
  await a.waitForFunction(() => window.__game._teamBattle?.root, null, { timeout: 60000 })
  await b.waitForFunction(() => window.__game._teamBattle?.root, null, { timeout: 60000 })
  const freeze = (p) => p.evaluate(() => { const B = window.__game._teamBattle; cancelAnimationFrame(B._raf); B._raf = null; return { seed: B.live?.seed, me: B.me, n: B.fighters.length } })
  const fa = await freeze(a)
  const fb = await freeze(b)
  expect(fa.seed).toBe(fb.seed)
  expect([fa.me, fb.me]).toEqual(['mine', 'foe'])
  // Both past the countdown, the same number of steps.
  // (Each ran a few real frames before the test froze it: line them up
  // on the same step first, as two screens' clocks would be.)
  const to = async (p, n) => p.evaluate((k) => { const B = window.__game._teamBattle; while (B.steps < k) B._step(1 / 60); return B.steps }, n)
  const steps = Math.max(await a.evaluate(() => window.__game._teamBattle.steps), await b.evaluate(() => window.__game._teamBattle.steps)) + 250
  expect(await to(a, steps)).toBe(steps)
  expect(await to(b, steps)).toBe(steps)
  // Play on until Ann's meter fills by itself (it fills the same way on
  // Bo's screen - his copy checks it too before the cheer lands).
  const full = await a.evaluate(() => { const B = window.__game._teamBattle; let i = 0; while (B.meter.mine < 1 && i++ < 60 * 60) B._step(1 / 60); return B.steps })
  expect(await to(b, full)).toBe(full)
  expect(await b.evaluate(() => window.__game._teamBattle.meter.mine)).toBeGreaterThanOrEqual(1)
  const at = await a.evaluate(() => window.__game._teamBattle.cheer('atk'))
  expect(at).toBe(true)
  // (Both screens share one layout: Ann's team is 'mine' on both.)
  await a.waitForFunction(() => window.__game._teamBattle.cheerQueue.some((q) => q.side === 'mine' && q.kind === 'atk'), null, { timeout: 60000 })
  const sent = await a.evaluate(() => window.__game._teamBattle.cheerQueue.find((q) => q.kind === 'atk').at)
  await b.waitForFunction((t) => window.__game._teamBattle.cheerQueue.some((q) => q.side === 'mine' && q.kind === 'atk' && q.at === t), sent, { timeout: 60000 })
  // Play both to the end: the same fight, opposite results.
  // A knockout ends the battle 0.7 s later on a timer; the test ends it
  // straight away instead (the same _finish) and reads the record in the
  // same step - waiting on that timer on the second screen timed out now
  // and then on CI.
  const run = (p) => p.evaluate(() => {
    const B = window.__game._teamBattle
    for (let i = 0; i < 60 * 190 && B._winner === undefined && !B.over; i++) B._step(1 / 60)
    const snap = B.fighters.map((f) => [Math.round(f.hp * 1000), Math.round(f.x * 1000), Math.round(f.z * 1000)].join(','))
    if (B._winner !== undefined && !B.over) B._finish(B._winner)
    const d = JSON.parse(localStorage.getItem('gayz-creatures'))
    return { snap, over: B.over, open: !!B.root, rec: [d.fw, d.fl] }
  })
  const ra = await run(a)
  const rb = await run(b)
  expect(rb.snap).toEqual(ra.snap)
  expect([ra.over, ra.open, rb.over, rb.open]).toEqual([true, true, true, true])
  // Each screen keeps its own record: one win, one loss.
  expect(ra.rec[0] + ra.rec[1]).toBe(1)
  expect(ra.rec).toEqual([rb.rec[1], rb.rec[0]])
})

test('trading with a friend: invite, offers on both screens, ready, confirm, the pets swap', async ({ browser }) => {
  test.setTimeout(360000)
  const fs = fakeFirestore()
  const { a, b } = await friendPair(browser, fs, { creatures: { uA: PETS('A'), uB: PETS('B') } })
  // Ann: Pets tab > Trade with a Friend > Bo.
  await a.evaluate(() => { window.__game._openMenuInventoryPanel(); document.getElementById('pets-btn').click() })
  await a.click('#pet-trade-btn')
  await a.click('[data-trade-uid="uB"]')
  await b.waitForFunction(() => { const el = document.getElementById('pet-trade-box'); return el && !el.hidden && !el.querySelector('.pet-duel-yes').hidden }, null, { timeout: 60000 })
  expect(await b.textContent('#pet-trade-box .pet-duel-text')).toContain('Ann')
  await b.evaluate(() => { const g = window.__game; window.__toastLog = []; const t0 = g._showHomepageToast.bind(g); g._showHomepageToast = (m) => { window.__toastLog.push(m); t0(m) } })
  await b.click('#pet-trade-box .pet-duel-yes')
  const open = (p) => p.waitForFunction(() => { const el = document.getElementById('pet-trade'); return el && !el.hidden }, null, { timeout: 60000 })
  await open(a)
  await open(b)
  // Each offers pet 4 (Ann's pig, Bo's eagle); each sees the other's.
  const offer = (p) => p.evaluate(() => document.querySelector('#pet-trade .pet-trade-pick .team-card[data-id="4"]').click())
  await offer(a)
  await offer(b)
  const sees = (p, kind) => p.waitForFunction((k) => {
    const d = window.__game._petTrade?.doc
    const o = window.__game._petTrade.side === 'a' ? 'b' : 'a'
    return d && !window.__game._petTrade.busy && Array.isArray(d[o]) && d[o].length === 1 && d[o][0].k === k
      && document.querySelectorAll('#pet-trade .pet-trade-theirs .team-card').length === 1
  }, kind, { timeout: 60000 })
  await sees(a, 'eagle')
  await sees(b, 'pig')
  // Both Ready, then both Confirm.
  const press = (p, cls) => p.evaluate((c) => document.querySelector(`#pet-trade .${c}`).click(), cls)
  await press(a, 'pet-trade-ready')
  await b.waitForFunction(() => { const d = window.__game._petTrade.doc; return d.ra === d.v }, null, { timeout: 60000 })
  await press(b, 'pet-trade-ready')
  const bothReady = (p) => p.waitForFunction(() => { const el = document.querySelector('#pet-trade .pet-trade-confirm'); return !el.hidden && !el.disabled }, null, { timeout: 60000 })
  await bothReady(a)
  await bothReady(b)
  await press(a, 'pet-trade-confirm')
  await b.waitForFunction(() => { const d = window.__game._petTrade?.doc; return d && d.ca === d.v }, null, { timeout: 60000 })
  await press(b, 'pet-trade-confirm')
  // The pets swap in both saves; the windows close.
  const kinds = (p) => p.waitForFunction(() => {
    const d = JSON.parse(localStorage.getItem('gayz-creatures'))
    return !window.__game._petTrade && d.list.map((c) => c.k).filter(Boolean).sort().join(',')
  }, null, { timeout: 60000 }).then((h) => h.jsonValue())
  const ka = await kinds(a)
  const kb = await kinds(b)
  if (kb !== 'cow,pig,wolf') console.log('DEBUG', JSON.stringify([...fs.docs.entries()].filter(([k]) => k.startsWith('petTrades'))), await b.evaluate(() => window.__toastLog))
  expect(ka).toBe('cow,eagle,wolf')
  expect(kb).toBe('cow,pig,wolf')
})

test('boss raid with a friend: invite, yes, both teams against the same boss on both screens', async ({ browser }) => {
  test.setTimeout(360000)
  const fs = fakeFirestore()
  const { a, b } = await friendPair(browser, fs, { creatures: { uA: PETS('A'), uB: PETS('B') } })
  // Ann: Pets tab > Boss Raid > Raid with a Friend > Bo.
  await a.evaluate(() => { window.__game._openMenuInventoryPanel(); document.getElementById('pets-btn').click() })
  await a.click('#raid-friend-btn')
  await a.click('[data-raid-uid="uB"]')
  await b.waitForFunction(() => { const el = document.getElementById('pet-duel-box'); return el && !el.hidden && !el.querySelector('.pet-duel-yes').hidden }, null, { timeout: 60000 })
  expect(await b.textContent('#pet-duel-box .pet-duel-text')).toContain('Ann')
  await b.click('#pet-duel-box .pet-duel-yes')
  await a.waitForFunction(() => window.__game._teamBattle?.root, null, { timeout: 60000 })
  await b.waitForFunction(() => window.__game._teamBattle?.root, null, { timeout: 60000 })
  const freeze = (p) => p.evaluate(() => {
    const B = window.__game._teamBattle
    cancelAnimationFrame(B._raf)
    B._raf = null
    return { seed: B.live?.seed, me: B.me, raid: !!B.raid, team: B.fighters.filter((f) => f.side === 'mine').length, boss: B.fighters.filter((f) => f.side === 'foe').map((f) => f.c?.k || f.c?.t).join() }
  })
  const fa = await freeze(a)
  const fb = await freeze(b)
  expect(fa.raid && fb.raid).toBe(true)
  expect(fb).toEqual(fa)
  // Both teams (3 + 3) on one side, the boss on the other.
  expect(fa.team).toBe(6)
  const to = (p, k) => p.evaluate((n) => { const B = window.__game._teamBattle; while (B.steps < n) B._step(1 / 60); return B.steps }, k)
  const start = Math.max(await a.evaluate(() => window.__game._teamBattle.steps), await b.evaluate(() => window.__game._teamBattle.steps))
  await to(a, start)
  await to(b, start)
  const run = (p) => p.evaluate(() => {
    const B = window.__game._teamBattle
    for (let i = 0; i < 60 * 190 && B._winner === undefined && !B.over; i++) B._step(1 / 60)
    return { over: !!B.over || B._winner !== undefined, snap: B.fighters.map((f) => [Math.round(f.hp * 1000), Math.round(f.x * 1000), Math.round(f.z * 1000)].join(',')) }
  })
  const ra = await run(a)
  const rb = await run(b)
  expect(ra.over).toBe(true)
  expect(rb.snap).toEqual(ra.snap)
})

// Raid a Friend's Camp + Song Maker sharing: Ann (offline-style - only her
// saved camp and song are online) and Bo, who raids it.
test('Raid a Friend\'s Camp and Song Maker sharing: Ann shares, Bo raids and hears her song, Ann collects', async ({ browser }) => {
  test.setTimeout(480000)
  const fs = fakeFirestore()
  const ANN = 'annUid1234'
  const BO = 'boUid56789'
  const { a, b } = await friendPair(browser, fs, { ids: [ANN, BO], coins: { [ANN]: 1000, [BO]: 1000 } })
  // Ann: shares a song from the camp Jukebox.
  const shared = await a.evaluate(async () => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    localStorage.removeItem('gayz-play-saved-run')
    g.settings.selectedGameMode = 'classic'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 600 && !s.active; i++) await new Promise((res) => setTimeout(res, 100))
    for (let i = 0; i < 600 && !s.camp?.jukebox; i++) {
      s.camp.update(0.05)
      await new Promise((res) => setTimeout(res, 50))
    }
    const J = s.camp.jukebox
    J.draft = { ...J._draftFrom(J.lib.song.exampleSong('Ann Beat')), saved: false }
    const ok = await J.share()
    s.stop()
    return ok
  })
  expect(shared).toBe(true)
  expect(fs.docs.get(`songs/${ANN}`)?.name).toBe('Ann Beat')
  // Ann: builds a small camp and sets it as My Camp.
  const camp = await a.evaluate(async () => {
    const g = window.__game
    window.confirm = () => true
    const bm = g.buildMode
    bm.switchSlot(0)
    bm.clearAllBlocks()
    bm.placeBlock(0, 0, 0, 'playerstart', false, { facing: 0 })
    bm.placeBlock(0, 0, 10, 'lootchest')
    bm.placeBlock(6, 0, 4, 'autoturret')
    document.getElementById('build-mode-camp-btn').click()
    return true
  })
  expect(camp).toBe(true)
  await expect.poll(() => typeof fs.docs.get(`camps/${ANN}`)?.data, { timeout: 60000 }).toBe('string')
  // Bo: Ann's profile > Raid Camp. Her song plays; the camp holds (time up).
  const raid = await b.evaluate(async (ann) => {
    const g = window.__game
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    g._showOtherProfileLoading('Ann')
    g._renderOtherProfileEntry({ uid: ann, name: 'Ann', playerId: 'ABCDE' }, 'Ann')
    document.getElementById('friend-campraid-btn').click()
    const s = () => g.buildMode?.survival
    for (let i = 0; i < 900 && !s()?.raid; i++) await new Promise((res) => setTimeout(res, 100))
    const R = s()?.raid
    if (!R) return { raiding: false }
    for (let i = 0; i < 50 && !R._song; i++) await new Promise((res) => setTimeout(res, 100))
    const out = { raiding: R.info.uid === ann, chest: s()._findBlocks('lootchest').length === 1, song: !!R._song }
    s()._toSpawn = 0
    R.update(0.05)
    R.left = 0.01
    R.update(0.05)
    out.held = s().dead && !s()._won
    // Hear Song (a friend's profile): the same song.
    s().stop()
    return out
  }, ANN)
  expect(raid).toEqual({ raiding: true, chest: true, song: true, held: true })
  await expect.poll(() => fs.docs.get(`friendMail/${ANN}/inbox/${[...fs.docs.keys()].find((k) => k.startsWith(`friendMail/${ANN}/inbox/`))?.split('/').pop()}`)?.stat, { timeout: 60000 }).toBe('held')
  // Ann: Friends panel > the raid mail > Collect: +100 coins.
  await a.evaluate(async () => {
    const g = window.__game
    g.buildMode?.active && (await g._exitBuildMode?.())
    await g._openFriendsPanel()
  })
  await a.waitForFunction(() => document.querySelector('#friend-mail-list [data-mail-act="raid"]'), null, { timeout: 60000 })
  const before = await a.evaluate(() => window.__game.coins)
  await a.evaluate(() => document.querySelector('#friend-mail-list [data-mail-act="raid"]').click())
  await a.waitForFunction((c) => window.__game.coins === c + 100, before, { timeout: 60000 })
  expect([...fs.docs.keys()].some((k) => k.startsWith(`friendMail/${ANN}/inbox/`))).toBe(false)
})

test('Auction House: Ann lists a skin, Bo sees it and bids, the end pays both', async ({ browser }) => {
  test.setTimeout(360000)
  const fs = fakeFirestore()
  const { a, b } = await friendPair(browser, fs, { ids: ['annUid1234', 'boUid56789'], coins: { annUid1234: 0, boUid56789: 1000 } })
  const wait = (p, ms) => p.evaluate((n) => new Promise((res) => setTimeout(res, n)), ms)
  await a.evaluate(() => { window.__game.charSkins = { ...window.__game.charSkins, lilac: 1 } })
  await b.evaluate(() => { window.__game.charSkins = { ...window.__game.charSkins, lilac: 0 } })
  // Ann: Inventory > lilac > Auction, 1 hour, start at 100.
  await a.evaluate(async () => {
    const g = window.__game
    g._openMenuInventoryPanel()
    g._openInventorySkinMenu(document.querySelector('[data-inventory-skin="lilac"]'))
    document.getElementById('inv-skin-menu-auction').click()
    document.querySelector('.trade-dialog-time[data-hours="1"]').click()
    document.getElementById('trade-dialog-price').value = '100'
    document.getElementById('trade-dialog-action').click()
  })
  await expect.poll(() => [...fs.docs.entries()].filter(([k]) => k.startsWith('auctions/')).length, { timeout: 60000 }).toBe(1)
  const [key, doc] = [...fs.docs.entries()].find(([k]) => k.startsWith('auctions/'))
  const id = key.split('/')[1]
  expect([doc.skinId, doc.startPrice, doc.sellerName]).toEqual(['lilac', 100, 'Ann'])
  expect(await a.evaluate(() => window.__game.charSkins.lilac || 0)).toBe(0)
  // Bo: Commerce > Market > Auctions: Ann's skin is there; he bids 150.
  const openAuctions = (p) => p.evaluate(() => { window.__game._openMarketPanel(); document.getElementById('market-view-auctions').click() })
  await openAuctions(b)
  await b.waitForFunction((i) => document.querySelector(`#auction-grid [data-auction="${i}"]`), id, { timeout: 60000 })
  await b.evaluate((i) => {
    document.querySelector(`#auction-grid [data-auction="${i}"]`).click()
    document.getElementById('trade-dialog-price').value = '150'
    document.getElementById('trade-dialog-action').click()
  }, id)
  await b.waitForFunction(() => window.__game.coins === 850, null, { timeout: 60000 })
  await expect.poll(() => [fs.docs.get(key).bid, fs.docs.get(key).bidderName], { timeout: 60000 }).toEqual([150, 'Bo'])
  // Ann sees the bid on her screen and can't take it back now.
  await openAuctions(a)
  await a.waitForFunction((i) => document.querySelector(`#auction-grid [data-auction="${i}"]`), id, { timeout: 60000 })
  await a.evaluate((i) => document.querySelector(`#auction-grid [data-auction="${i}"]`).click(), id)
  await wait(a, 500)
  expect(fs.docs.get(key).status).toBe('open')
  // Time runs out: Bo gets the skin, Ann gets 150 minus the fee.
  fs.docs.get(key).endsAt = Date.now() - 1
  await openAuctions(b)
  await b.waitForFunction(() => (window.__game.charSkins.lilac || 0) === 1, null, { timeout: 60000 })
  const fee = await a.evaluate(() => window.__game._marketFee(150))
  await a.evaluate(() => window.__game._closeMarketPanel?.())
  await openAuctions(a)
  await a.waitForFunction((c) => window.__game.coins === c, 150 - fee, { timeout: 60000 })
  // Opening again pays nothing twice.
  await openAuctions(a)
  await openAuctions(b)
  await wait(a, 800)
  expect(await a.evaluate(() => window.__game.coins)).toBe(150 - fee)
  expect(await b.evaluate(() => [window.__game.coins, window.__game.charSkins.lilac])).toEqual([850, 1])
})

// Every party mode's part of the sync (PartyModes `ext`) must get through
// the server's filter (servers.js cleanPartyExt) unchanged - lists of
// names, maps of text and too many fields used to arrive empty for guests
// (Fashion, Relay, Limbo, Prop Hunt, Chairs, Dodgeball, Tightrope,
// Deathmatch; 2026-12-03).
test('every party mode: what the host sends gets through the server unchanged', async ({ browser }) => {
  test.setTimeout(1200000)
  const lost = []
  const check = (kind, x) => {
    const clean = cleanPartyExt(x)
    for (const key of Object.keys(x || {})) {
      if (JSON.stringify(x[key]) !== JSON.stringify(clean?.[key])) lost.push(`${kind}.${key}: ${JSON.stringify(x[key]).slice(0, 60)} -> ${String(JSON.stringify(clean?.[key])).slice(0, 40)}`)
    }
  }
  // Plays a round for a few seconds (with bots) and takes the host's part.
  const play = (p) => p.evaluate(async () => {
    const pm = window.__game.buildMode.survival.party
    for (let i = 0; i < 400 && pm.phase === 'wait'; i++) { pm.left = Math.min(pm.left, 0.05); pm.update(0.05) }
    for (let i = 0; i < 80 && pm.phase === 'play'; i++) { pm.update(0.1); if (pm.left < 5) pm.left = 30 }
    return { kind: pm.kind, phase: pm.phase, x: JSON.parse(JSON.stringify(pm.ext?.snap?.() ?? null)) }
  })
  // The modes a server can switch to: one host goes through them all.
  const { a } = await hostAndGuest(serverWorld(browser), 'hideSeek')
  const solo = []
  for (const kind of PARTY_MODES) {
    const switched = await a.evaluate(async (k) => {
      const s = window.__game.buildMode.survival
      s.switchPartyMode(k)
      return s.party?.kind === k
    }, kind)
    if (!switched) {
      solo.push(kind)
      continue
    }
    const r = await play(a)
    expect(r.kind, kind).toBe(kind)
    check(kind, r.x)
  }
  // The others start a server of their own.
  for (const kind of solo) {
    const { a: h } = await hostAndGuest(serverWorld(browser), kind)
    const r = await play(h)
    expect(r.phase, kind).toBe('play')
    check(kind, r.x)
  }
  expect(solo.length).toBeLessThan(8)
  expect(lost).toEqual([])
})

// The UFO and the Zombie Blimp for everyone on a server (2026-12-06):
// the guest sees the host's blimp and its parachutes, shoots it down, and
// gets taken by the UFO - the host puts the aliens in the guest's ship.
test('UFO and Zombie Blimp: a real guest sees the blimp, shoots it down, and gets taken by the UFO', async ({ browser }) => {
  test.setTimeout(480000)
  const w = serverWorld(browser)
  const { a, b } = await hostAndGuest(w, 'classic')
  await until(a, b, a, () => window.__game.buildMode.survival.net?.isHost === true)
  // The host's blimp comes, right over the guest, and drops a parachute.
  await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    s.blimp.event({ ...s.bodyPos() })
    s.blimp.b.dropIn = 0
    s.blimp.update(0.05)
  })
  await until(a, b, b, () => { const bl = window.__game.buildMode.survival.blimp; return bl.mirror && !!bl.b && !!bl.group && bl.b.drops >= 1 })
  // The guest's copy dropped the same parachute, but only the host's lands as a zombie.
  const chute = await b.evaluate(() => window.__game.buildMode.survival.blimp.chutes.length + window.__game.buildMode.survival.blimp.b.drops)
  expect(chute).toBeGreaterThanOrEqual(1)
  // The guest shoots the copy: the host's balloon loses the health.
  const shoot = (p, dmg) => p.evaluate((d) => {
    const s = window.__game.buildMode.survival
    const bl = s.blimp
    const B = s.B
    const V = s.bm.camera.position.constructor
    const ray = { origin: new V(bl.b.x * B, (bl.b.y - 6) * B, bl.b.z * B), intersectSphere: (sp, out) => out.copy(sp.center) }
    return bl.shoot(ray, Infinity, d)
  }, dmg)
  expect(await shoot(b, 300)).toBe(true)
  await until(a, b, a, () => window.__game.buildMode.survival.blimp.b?.hp <= 600)
  // Down to nothing: it falls on both screens.
  expect(await shoot(b, 700)).toBe(true)
  await until(a, b, a, () => window.__game.buildMode.survival.blimp.b?.falling === true)
  await until(a, b, b, () => { const bl = window.__game.buildMode.survival.blimp; return !bl.b || bl.b.falling })

  // The host's UFO; the guest stands under it and is taken.
  await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    s.blimp.clear()
    s.ufo.event({ ...s.bodyPos() })
  })
  await until(a, b, b, () => { const u = window.__game.buildMode.survival.ufo; return u.mirror && !!u.ufo })
  const coins0 = await b.evaluate(() => {
    const s = window.__game.buildMode.survival
    const u = s.ufo
    const me = { ...s.bodyPos() }
    // (It drifts round gx/gz: 9 blocks along x at t = 0.)
    u.ufo.gx = me.x - 9
    u.ufo.gz = me.z
    u.ufo.t = 0
    u.ufo.y = me.y + 16
    u.ufo.netT = undefined
    // (Held still over me: it drifts away in the 1.5 s otherwise.)
    for (let i = 0; i < 40 && !u.aboard; i++) {
      u.ufo.t = 0
      u._update(0.05)
    }
    return s.coins || 0
  })
  expect(await b.evaluate(() => !!window.__game.buildMode.survival.ufo.aboard?.remote)).toBe(true)
  // The host built the same ship up there, with the aliens in it...
  await until(a, b, a, () => { const u = window.__game.buildMode.survival.ufo; const g = [...u.guests.values()][0]; return !!g && g.aliens.length > 0 && g.aliens.every((zb) => zb.y > 330) })
  // ...and the guest sees them.
  await until(a, b, b, () => { const s = window.__game.buildMode.survival; s.ufo._update(0.05); return s.ufo.aboard?.seen === true })
  // The aliens beaten (on the host): the guest's escape pad opens.
  await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    for (const g of s.ufo.guests.values()) for (const zb of g.aliens) zb.health = 0
  })
  await until(a, b, b, () => { const s = window.__game.buildMode.survival; s.ufo._update(0.05); return s.ufo.aboard?.open === true })
  // Onto the pad: home, with the coins.
  const home = await b.evaluate((c0) => {
    const s = window.__game.buildMode.survival
    const ab = s.ufo.aboard
    s.ufo._tp(ab.cx + 0.5, 341, ab.cz + 0.5)
    s.ufo._update(0.05)
    return { aboard: !!s.ufo.aboard, coins: (s.coins || 0) - c0, y: s.bodyPos().y }
  }, coins0)
  expect(home.aboard).toBe(false)
  expect(home.coins).toBeGreaterThan(0)
  expect(home.y).toBeLessThan(300)
  // The host's side of the ship goes a little later.
  const left = await a.evaluate(() => { const u = window.__game.buildMode.survival.ufo; u.updateGuestShips(30); return u.guests.size })
  expect(left).toBe(0)
})
