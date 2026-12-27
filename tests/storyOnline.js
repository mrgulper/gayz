// Shared by the online story tests: several real pages in one story game,
// on one pretend server.
import { fairClock, fakeServerDb, serverCalls } from './fakeServerDb.js'
import { gotoAndWaitForGame } from './helpers.js'
import { createServer, joinServer, leaveServer, listServers, syncServer } from '../api/_lib/servers.js'

// How long to wait for something in the game: the test machines run it at 2
// or 3 frames a second (each at most 0.05 game seconds), on a bad day one, so
// six times as long there. (It only costs time when something's wrong.)
export const slow = (ms) => (process.env.CI ? ms * 6 : ms)

// Until `a`'s game sees a friend within `r` of here AND standing still: a
// friend put somewhere else glides there on the others' screens, and can slide
// past the place first (the host then says no to their Use).
export const seen = (a, x, z, r = 1.5, y = null) => a.waitForFunction(([x, z, r, y]) => {
  const on = window.S()?.goldFog?.online
  if (!on?.net) return true
  const was = window.__seenAt || {}
  const now = (window.__seenAt = {})
  return on.others.some((q, i) => {
    const w = was[i]
    const still = w && Math.hypot(q.x - w.x, q.y - w.y, q.z - w.z) < 0.03 ? w.still + 1 : 0
    now[i] = { x: q.x, y: q.y, z: q.z, still }
    return still >= 4 && Math.hypot(q.x - x, q.z - z) < r && (y === null || Math.abs(q.y - y) < 2)
  })
}, [x, z, r, y], { timeout: slow(15000) })

// The same, for everybody else, where this player stands now.
const everyone = new WeakMap()
export const arrived = async (page) => {
  const others = (everyone.get(page) || []).filter((o) => o !== page && !o.isClosed())
  const [x, y, z] = await page.evaluate(() => { const p = window.S().bodyPos(); return [p.x, p.y, p.z] })
  await Promise.all(others.map((o) => seen(o, x, z, 1, y)))
}

// The pages of the test before. Playwright leaves them open, and their games
// run on: by the 18th test over 30 of them ate the whole test machine
// (2026-12-26). So the next story server closes them first.
let left = []

export function storyServer(browser) {
  const old = left
  left = []
  const closed = Promise.all(old.map((c) => c.close().catch(() => {})))
  const pages = []
  const db = fakeServerDb()
  const errors = []
  const clock = fairClock()
  const open = async (path = '/', done = 0) => {
    await closed
    const context = await browser.newContext()
    left.push(context)
    const page = await context.newPage()
    pages.push(page)
    everyone.set(page, pages)
    page.on('pageerror', (e) => errors.push(String(e.stack || e)))
    const fns = serverCalls(db, clock, page, { listServers, createServer, joinServer, leaveServer, syncServer })
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: JSON.parse(JSON.stringify(await fns[name](body))) }
      } catch (err) {
        return { err: err.code || String(err) }
      }
    })
    await page.addInitScript((done) => {
      localStorage.setItem('gayz-goldfog', JSON.stringify({ done }))
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    }, done)
    await gotoAndWaitForGame(page, path)
    await page.evaluate(() => {
      window.__game.__testNoDraw = true
      Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => window.__game.buildMode?.renderer?.domElement })
      window.S = () => window.__game.buildMode.survival
      window.F = () => window.S().goldFog
      window.go = (x, z, y = 241) => {
        window.S().bm.tryMode.pos.set(x, y, z)
        window.S().bm.tryMode.vel?.set(0, 0, 0)
      }
      window.talk = () => {
        for (let i = 0; i < 12; i++) document.querySelector('#camp-screen.gf-story .camp-screen-btn')?.click()
      }
      window.kill = () => { for (const z of window.S().zombies) if (!z.gfRun) z.health = 0 }
      // Nobody gets bitten unless a test wants it.
      window.safe = () => {
        const s = window.S()
        s._realHurt = s._hurtPlayer
        s._hurtPlayer = () => {}
      }
    })
    return page
  }
  const ready = (page) => page.waitForFunction(() => window.__game.buildMode?.survival?.active && window.F()?.online?.net && window.F().cur, null, { timeout: slow(60000) })
  // The first player: through the real Story pop-up.
  const host = async (mission = 0, size = 4) => {
    const page = await open('/', mission)
    await page.evaluate(([mission, size]) => {
      document.getElementById('story-btn').click()
      document.getElementById('story-online-btn').click()
      document.querySelector(`#story-online-picks [data-size="${size}"]`).click()
      document.querySelector(`#story-list button[data-mission="${mission}"]`).click()
    }, [mission, size])
    await ready(page)
    await page.evaluate(() => { window.safe(); window.F().constructor.testEasy = true })
    return page
  }
  const guest = async (first, done = 0) => {
    const id = await first.evaluate(() => window.F().online.net.serverId)
    const page = await open(`/?join=${id}`, done)
    await ready(page)
    await page.evaluate(() => window.safe())
    return page
  }
  // To the step of that kind (skipping the ones before it).
  const to = (page, kind) => page.evaluate((kind) => {
    const f = window.F()
    f.online._leaveScene()
    f._spawnQ = []
    f.step = f.steps.findIndex((st) => st.do === kind || st.job === kind) - 1
    f._next()
  }, kind)
  const at = (page, kind, ms = 20000) => page.waitForFunction((k) => window.F().cur && (window.F().cur.do === k || window.F().cur.job === k), kind, { timeout: slow(ms) })
  // Somebody leaves, and closes the page (left open, their game runs on alone
  // and takes a third of a slow test machine from the others).
  const leave = async (page) => {
    await page.evaluate(() => window.S().net.leave())
    await page.context().close()
  }
  return { db, errors, open, host, guest, to, at, leave }
}
