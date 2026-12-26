// Shared by the Chapter 3 and 4 story tests (story-island, story-town,
// story-city...).

// In the page: the little helpers every part uses (window.__gf).
export const setup = () => {
  const g = window.__game
  g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
  const wait = (ms) => new Promise((res) => setTimeout(res, ms))
  // (On a slow test machine the game's own clock runs slow as well: a wait
  // is over only after 20 frames for each second of it, 12 times as long at
  // the most.)
  let frames = 0
  const count = () => { frames++; requestAnimationFrame(count) }
  count()
  const until = async (fn, ms = 20000) => {
    const t0 = performance.now()
    const f0 = frames
    const on = () => performance.now() < t0 + ms || (frames - f0 < ms / 50 && performance.now() < t0 + ms * 12)
    while (on()) {
      if (fn()) return true
      await wait(50)
    }
    return false
  }
  const scene = () => document.getElementById('camp-screen')
  const talk = async () => {
    for (let i = 0; i < 14 && scene(); i++) {
      document.querySelector('#camp-screen .camp-screen-btn')?.click()
      await wait(50)
    }
  }
  const killAll = async (F, s) => {
    await until(() => {
      for (const z of s.zombies) z.health = 0
      return F.cur?.do !== 'kill'
    }, 15000)
  }
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => g.buildMode.renderer.domElement })
  const go = (x, z, y = 241) => {
    const tm = g.buildMode.tryMode
    tm.pos.set(x, y, z)
    tm.vel?.set(0, 0, 0)
  }
  const start = async (mission, coop = false) => {
    localStorage.setItem('gayz-goldfog', JSON.stringify({ done: mission }))
    localStorage.setItem('gayz-goldfog-coop', coop ? '1' : '0')
    document.getElementById('story-btn').click()
    document.querySelector(`[data-chapter="${Math.floor(mission / 10)}"]`)?.click()
    document.querySelector(`#story-list button[data-mission="${mission}"]`).click()
    await until(() => g.buildMode?.survival?.goldFog?.mission === mission && (!coop || g.buildMode.survival.couch))
    const s = g.buildMode.survival
    const F = s.goldFog
    F.constructor.testEasy = true
    s._hurtPlayer = () => {}
    const spilled = []
    const spawn = s.zloot.spawn
    s.zloot.spawn = function (item, ...at) {
      spilled.push(item)
      return spawn.call(this, item, ...at)
    }
    return { s, F, L: F.line, spilled, bm: s.bm }
  }
  // Two players: Player 2 joined, the talking skipped.
  // (close: the talking screen is really closed, so the game runs on.)
  const joined = async (S, close = false) => {
    const c = S.s.couch
    if (!c.joined) c._join?.()
    c.joined = true
    await until(scene)
    S.F._waitScene = false
    if (close) await talk()
    document.getElementById('camp-screen')?.remove()
    const put2 = (x, z, y = 241) => Object.assign(c.p2, { x, y, z, vx: 0, vy: 0, vz: 0, isDown: false })
    const to = (is) => {
      S.F.step = S.F.steps.findIndex(is) - 1
      S.F._next()
    }
    return { c, put2, to }
  }
  window.__gf = { g, wait, until, scene, talk, killAll, go, start, joined }
}

export const bad = (r) => Object.keys(r).filter((k) => r[k] !== true)
