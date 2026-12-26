// Stutter Hunt (2026-12-25): finds the longest frames of a real game at a
// slow laptop's speed, and which functions they went to.
//
//   npx vite build --minify false --outDir /tmp/plain   (readable names)
//   npx vite preview --outDir /tmp/plain --port 4392
//   URL=http://localhost:4392 node scripts/stutter-hunt.mjs start|wave|walk|firsts
//
// It plays frames by hand (30 a second of game time) with the drawing itself
// off: a machine without a graphics card would only measure that. SLOW is
// how many times slower than this computer (4). OUT: also save the frames.
//
// The times come from plain clocks round the game's own parts. PROFILE=1
// shows every function instead, but the browser's profiler itself slows some
// code down a lot (it once blamed a 13 ms step for 244 ms), so use it only
// for names, never for how long something takes.
/* global window */
import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'

const what = process.argv[2] || 'wave'
const SLOW = Number(process.env.SLOW || 4)
const SEED = Number(process.env.SEED || 4242)
const FRAMES = Number(process.env.FRAMES || 900)
const TOP = Number(process.env.TOP || 8)
const PROFILE = !!process.env.PROFILE

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP *.googleapis.com ~NOTFOUND, MAP *.firebaseio.com ~NOTFOUND', '--js-flags=--expose-gc'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.on('pageerror', (e) => console.log('page error:', e.message))
// The same dice every run, so before and after can be compared.
await page.addInitScript((seed) => {
  let s = seed
  Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}, SEED)
await page.goto(process.env.URL || 'http://localhost:4392')
for (let i = 0; i < 240 && !(await page.evaluate(() => !!window.__game)); i++) await page.waitForTimeout(250)
await page.waitForTimeout(1500)
await page.evaluate(() => {
  const g = window.__game
  g.__testNoDraw = true
  window.__fr = []
  const wait = () => new Promise((res) => setTimeout(res, 0))
  // The game's own loop stands still: frames come from here.
  window.__handOver = () => { g._tick = () => {}; clocks() }
  // A clock round the update of every part of the game, and a few steps of
  // the biggest ones. Each frame keeps what took over half a millisecond.
  let now = null
  const clock = (o, k, name) => {
    const f = o?.[k]
    if (typeof f !== 'function' || f.clocked) return
    o[k] = function (...a) {
      const t = performance.now()
      try { return f.apply(this, a) } finally { if (now) now.set(name, (now.get(name) || 0) + performance.now() - t) }
    }
    o[k].clocked = true
  }
  const parts = (o, name) => { for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object' && typeof v.update === 'function' && !v.isObject3D) clock(v, 'update', `${name}.${k}`) }
  const clocks = () => {
    const bm = g.buildMode
    const s = bm.survival
    parts(bm, 'bm')
    parts(s, 's')
    for (const k of ['_spawnZombie', '_makeZombie', '_updateZombie', '_stepFlow', 'drawZombies', '_updateHud', '_spawnSpots', '_animate', '_hud', '_buildHud']) clock(s, k, `s.${k}`)
    for (const k of ['_generate', '_prefetchPlan', '_features', '_unload', '_plansOver', '_planRealCities']) clock(bm.world, k, `world.${k}`)
    for (const k of ['update', '_grow', 'columnGrown', '_entrancesOver', '_dropChunk']) clock(bm.world.under, k, `under.${k}`)
    clock(bm.world.heaven, 'update', 'heaven')
    for (const k of ['flush', '_build', 'animate']) clock(bm._chunks, k, `chunks.${k}`)
    for (const k of ['_applyGraphicsLook', '_applyViewDistance', '_updateWorld', '_renderFrame', '_rebuildInvisibleShadows']) clock(bm, k, `bm.${k}`)
    for (const k of ['_walk', '_updateMap', '_drawMap', '_updateBody', '_updateDigging', '_drawTile']) clock(bm.tryMode, k, `tm.${k}`)
  }
  window.__huntFrame = (note) => {
    const bm = g.buildMode
    now = new Map()
    const t0 = performance.now()
    bm.update(1 / 30)
    bm.render()
    window.__fr.push([t0, performance.now() - t0, note, [...now].filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')])
    now = null
  }
  window.__frames = async (n, note, each) => {
    const s = g.buildMode.survival
    for (let i = 0; i < n; i++) {
      s.health = s.maxHealth
      const t0 = performance.now()
      each?.(i)
      if (each) window.__fr.push([t0, performance.now() - t0, `${note}: doing it`])
      window.__huntFrame(note)
      await wait()
    }
  }
  // A busy moment the profile and the page's clock both see.
  window.__huntSync = () => { const t = performance.now(); while (performance.now() - t < 30); return t }
})
const cdp = await page.context().newCDPSession(page)
await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW })
if (PROFILE) {
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.setSamplingInterval', { interval: 400 })
}

const enter = () => page.evaluate(async () => {
  const g = window.__game
  const t0 = performance.now()
  await g._enterBuildMode({ map: 'map3', play: true })
  const s = g.buildMode.survival
  for (let i = 0; i < 100 && s._skin === undefined; i++) await new Promise((res) => setTimeout(res, 100))
  s._pickWeapon('rifle')
  window.__fr.push([t0, 0, 'start'])
})

let sync
const begin = async () => { if (PROFILE) await cdp.send('Profiler.start'); sync = await page.evaluate(() => window.__huntSync()) }
if (what === 'start') await begin()
await enter()
await page.evaluate(() => window.__handOver())
if (what !== 'start') {
  // Past the first second of play, so only what's asked for is measured.
  await page.evaluate(() => window.__frames(150, 'settle'))
  await page.evaluate(() => { window.__fr = []; window.gc?.() })
  await begin()
}

const plays = {
  start: () => page.evaluate((n) => window.__frames(n, 'first seconds'), Math.min(FRAMES, 400)),
  // A big crowd round you, shot down and blown up.
  wave: () => page.evaluate(async (n) => {
    const s = window.__game.buildMode.survival
    const tm = s.bm.tryMode
    s.onboard.starter = false
    s.wave = 12
    s._toSpawn = 60
    s._spawnTimer = 0
    tm.pos.x += 30
    await window.__frames(n, 'wave', (i) => {
      s.bm._yaw += 0.02
      if (i % 12 === 0 && s.zombies.length) { const z = s.zombies[i % s.zombies.length]; s.damageZombie(z, 60, { x: 1, y: 0, z: 0 }) }
    })
  }, FRAMES),
  // Straight over new land, at a fast ride's speed.
  walk: () => page.evaluate(async (n) => {
    const s = window.__game.buildMode.survival
    const tm = s.bm.tryMode
    s._spawnTimer = Infinity
    let y = tm.pos.y + 14
    await window.__frames(n, 'walk', () => {
      tm.pos.x += 0.35
      tm.pos.y = y
      tm.vel.set(0, 0, 0)
    })
  }, FRAMES),
  // Things that happen for the first time in a game.
  firsts: () => page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    const bm = s.bm
    s._spawnTimer = Infinity
    s.onboard.starter = false
    const once = async (note, fn, n = 25) => {
      let err = ''
      await window.__frames(n, note, (i) => { if (i === 0) try { fn() } catch (e) { err = e.message } })
      if (err) window.__fr.push([0, 0, `${note} FAILED: ${err}`])
    }
    const z = (dx, dz, kind = null, boss = false) => { const p = bm.tryMode.pos; const o = s._makeZombie(++s._zid, p.x + dx, p.y, p.z + dz, 100, boss, kind); if (!s.zombies.includes(o)) s.zombies.push(o); return o }
    await once('zombie appears', () => z(4, 0))
    await once('boss appears', () => z(6, 2, null, true))
    await once('zombie hit', () => s.damageZombie(s.zombies[0], 20, { x: 1, y: 0, z: 0 }))
    await once('zombie dies', () => s.damageZombie(s.zombies[0], 5000, { x: 1, y: 0, z: 0 }), 60)
    await once('shoot', () => bm.tryMode.fire(), 15)
    await once('reload', () => { s.mag = 3; s.reload() }, 60)
    await once('explosion', () => bm.specials.explode?.({ x: Math.floor(bm.tryMode.pos.x + 6), y: Math.floor(bm.tryMode.pos.y), z: Math.floor(bm.tryMode.pos.z) }, 'barrel'))
    await once('shop opens', () => s.shop.toggle())
    await once('shop closes', () => s.shop.toggle())
    await once('backpack opens', () => s.inv.toggle?.() ?? s.inv.openPanel?.())
    await once('backpack closes', () => s.inv.toggle?.() ?? s.inv.closePanel?.())
    await once('emotes', () => s.emotes.toggleBar())
    await once('emotes close', () => s.emotes.toggleBar())
    await once('pause', () => bm.gameMenu.open?.())
    await once('pause closes', () => bm.gameMenu.close?.())
    await once('map', () => bm.tryMode.cycleMap())
    await once('map again', () => bm.tryMode.cycleMap())
    await once('map off', () => bm.tryMode.cycleMap())
    await once('third person', () => bm.tryMode.cycleView())
    await once('view again', () => bm.tryMode.cycleView())
    await once('view back', () => bm.tryMode.cycleView())
    for (const w of ['rain', 'snow', 'thunder', 'fog', 'clear']) await once(`weather ${w}`, () => bm.sky.setWeather?.(w), 40)
    await once('gun swap', () => s._pickWeapon('shotgun'))
    await once('hurt', () => s._hurtPlayer(10, null, 'zombie'))
    await once('dodge', () => s.dodge?.go())
    await once('wave starts', () => { s._breakTimer = 0; s._spawnTimer = 0; s._toSpawn = 0 }, 150)
  }),
}
await plays[what]()
const frames = await page.evaluate(() => window.__fr)
const { profile } = PROFILE ? await cdp.send('Profiler.stop') : {}
await browser.close()

const ms = frames.map((f) => f[1]).filter((v) => v > 0).sort((a, b) => a - b)
const pick = (q) => ms[Math.floor((ms.length - 1) * q)]?.toFixed(1)
console.log(`${what}: ${ms.length} frames at ${SLOW}x slower - middle ${pick(0.5)} ms, 95% ${pick(0.95)}, 99% ${pick(0.99)}, worst ${pick(1)}; over 16 ms: ${ms.filter((v) => v > 16).length}, over 33: ${ms.filter((v) => v > 33).length}, over 50: ${ms.filter((v) => v > 50).length}`)
for (const f of frames) if (/FAILED/.test(f[2])) console.log(f[2])
const worst = [...frames].sort((a, b) => b[1] - a[1]).slice(0, TOP)
if (PROFILE) names(profile, worst)
else for (const [, len, note, by] of worst) console.log(`\n${len.toFixed(1)} ms  [${note}]\n  ${by || ''}`)
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(frames))

// Which functions the long frames went to (PROFILE).
function names(profile, worst) {
  const nodes = new Map(profile.nodes.map((n) => [n.id, n]))
  for (const n of profile.nodes) for (const c of n.children || []) nodes.get(c).up = n.id
  const nameOf = (n) => n.callFrame.functionName || '(no name)'
  const pathOf = (id) => { const out = []; for (let n = nodes.get(id); n; n = nodes.get(n.up)) out.push(nameOf(n)); return out }
  const paths = new Map(profile.nodes.map((n) => [n.id, pathOf(n.id)]))
  const times = []
  let at = profile.startTime
  for (const d of profile.timeDeltas) times.push(at += d)
  const first = profile.samples.findIndex((id) => paths.get(id).includes('window.__huntSync') || paths.get(id).includes('__huntSync'))
  const toProfile = (ms) => times[first] + (ms - sync) * 1000
  for (const [t0, len, note] of worst) {
    const a = toProfile(t0)
    const b = a + len * 1000
    const total = new Map()
    const self = new Map()
    let i = times.findIndex((t) => t >= a)
    for (; i >= 0 && i < times.length && times[i] <= b; i++) {
      const p = paths.get(profile.samples[i])
      const d = profile.timeDeltas[i + 1] ?? 0
      self.set(p[0], (self.get(p[0]) || 0) + d)
      for (const n of new Set(p)) total.set(n, (total.get(n) || 0) + d)
    }
    const show = (m, n, min) => [...m].filter(([k, v]) => v > min && !/^\(root|^\(anonymous|^\(no name|__frames|huntFrame|^\(program/.test(k)).sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => `${k} ${(v / 1000).toFixed(0)}`).join(', ')
    console.log(`\n${len.toFixed(1)} ms  [${note}]\n  in: ${show(total, 14, len * 60)}\n  self: ${show(self, 6, len * 30)}`)
  }
}
