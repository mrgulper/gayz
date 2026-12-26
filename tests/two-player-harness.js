// Two real game pages talking through the servers' real rules
// (api/_lib/servers.js) on an in-memory database (fakeServerDb.js) - never
// live Firebase. Used by two-player.spec.js.
import { fairClock, fakeServerDb, serverCalls } from './fakeServerDb.js'
import { gotoAndWaitForGame } from './helpers.js'
import { createServer, joinServer, listServers, syncServer, leaveServer } from '../api/_lib/servers.js'

export function serverWorld(browser) {
  const db = fakeServerDb()
  const clock = fairClock()
  const open = async (path = '/', before = null) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    const fns = serverCalls(db, clock, page, { listServers, createServer, joinServer, leaveServer, syncServer })
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || 'server' }
      }
    })
    await page.addInitScript(() => {
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
      // Quiet: no sound from two games at once.
      try { localStorage.setItem('gayz-test-muted', '1') } catch { /* fine */ }
    })
    if (before) await page.addInitScript(before)
    await gotoAndWaitForGame(page, path)
    await page.evaluate(() => {
      const g = window.__game
      g.__testNoDraw = true
      for (const k of ['masterVolume', 'sfxVolume', 'ambientVolume', 'zombieVolume']) if (g.settings) g.settings[k] = 0
    })
    return page
  }
  return { db, open }
}

// Host starts `mode` from the homepage; a friend joins by its invite link.
export async function hostAndGuest(world, mode, { hostName = 'Ann', guestName = 'Bo' } = {}) {
  const a = await world.open()
  await a.evaluate(([m, n]) => { const g = window.__game; g.settings.nickname = n; g.settings.selectedGameMode = m; g.playBtn.click() }, [mode, hostName])
  await a.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
  await a.evaluate(() => window.__game.buildMode.survival._pickWeapon?.('rifle'))
  // A party mode's round waits for the friend (startRound starts it): on a busy
  // machine they take longer than its 8 s to load, and the host's round began
  // alone, with a bot in the friend's part (2026-12-26).
  await a.evaluate(() => { const pm = window.__game.buildMode.survival.party; if (pm?.phase === 'wait') pm.left = 9999 })
  await a.waitForFunction(() => location.search.startsWith('?join='), null, { timeout: 30000 })
  const search = await a.evaluate(() => location.search)
  const b = await world.open(`/${search}`, `localStorage.setItem('gayz-nickname-test', ${JSON.stringify(guestName)})`)
  await a.evaluate(() => (window.__game.buildMode.survival.lobby?._sync() || window.__game.buildMode.survival.net?._sync()))
  await b.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net, null, { timeout: 60000 })
  await b.evaluate((n) => { window.__game.settings.nickname = n; window.__game.buildMode.survival._pickWeapon?.('rifle') }, guestName)
  return { a, b }
}

// Both sync a few times (by hand, so nothing waits on background frames).
export async function settle(a, b, rounds = 3) {
  const sync = (p) => p.evaluate(() => { const s = window.__game.buildMode.survival; return (s.net || s.lobby)?._sync() })
  for (let i = 0; i < rounds; i++) {
    await sync(a)
    await sync(b)
  }
}

// Syncs both until `check` (run on page p, with arg) is true. Background
// syncs can land after a hand-made one with an older state, so tests wait
// for what they need instead of syncing a fixed number of times.
// Gives up after `ms` (CI machines run games at 2-3 frames a second, so
// it's generous) and throws, naming what it waited for.
export async function until(a, b, p, check, arg = null, ms = 90000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await p.evaluate(check, arg)) return true
    await settle(a, b, 1)
    await p.waitForTimeout(100)
  }
  if (await p.evaluate(check, arg)) return true
  throw new Error(`until: still false after ${ms / 1000} s: ${String(check).slice(0, 160)}`)
}

// Two signed-in friends (Ann = uA, Bo = uB) sharing one pretend Firestore
// (fakeFirestore.js). `creatures` per uid seeds their pets.
export async function friendPair(browser, fs, { creatures = {}, coins = {}, ids = ['uA', 'uB'] } = {}) {
  const [idA, idB] = ids
  const now = Date.now()
  // Both show as online (presence = their leaderboard doc).
  for (const uid of ids) fs.docs.set(`leaderboard/${uid}`, { lastActiveAt: now, nickname: uid === idA ? 'Ann' : 'Bo' })
  const open = async (uid, name, friend, friendName) => {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } })
    const page = await context.newPage()
    await fs.attach(page)
    await page.addInitScript(([c]) => {
      // The page itself only: this also runs in every inner frame (the
      // sign-in code adds one), which put the old pets back after a trade.
      if (c && window === window.top) localStorage.setItem('gayz-creatures', JSON.stringify(c))
    }, [creatures[uid] || null])
    await gotoAndWaitForGame(page)
    await page.evaluate(([me, nm, fr, frName, c]) => {
      const g = window.__game
      g.__testNoDraw = true
      Object.defineProperty(g, '_cloudUid', { get: () => me, set: () => {}, configurable: true })
      g._authReadyPromise = Promise.resolve()
      g.settings.nickname = nm
      g.settings.savedFriends = [{ name: frName, uid: fr }]
      if (Number.isFinite(c)) g.coins = c
      for (const k of ['masterVolume', 'sfxVolume', 'ambientVolume', 'zombieVolume']) g.settings[k] = 0
      // What signing in starts (CloudSaveUI): the invite watchers.
      g._friendBattle?.watchPetDuels(g, me)
      g._petTradeApi?.watchPetTrades(g, me)
    }, [uid, name, friend, friendName, coins[uid]])
    return page
  }
  const a = await open(idA, 'Ann', idB, 'Bo')
  const b = await open(idB, 'Bo', idA, 'Ann')
  return { a, b }
}
