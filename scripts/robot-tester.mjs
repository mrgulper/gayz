// Robot testers (2026-12-24): real browsers that play the built game by
// themselves, take pictures and list what broke. Started from the team's
// tools (.github/workflows/robot-tester.yml), or by hand after a build:
//   node scripts/robot-tester.mjs <what> [out folder]
//   what = menus | survival | deathmatch | story-<mission> | everything
// Writes <out>/report.json { ok, checks: [{ name, ok, problems, notes, pics }] }
// and the pictures beside it. A robot can tell that something is broken,
// never whether it is fun.
//
// GitHub's machines draw 2-3 frames a second, so the robot runs the game's
// clock itself (bm.update) with drawing off, and draws only for a picture.
/* global window, document, getComputedStyle */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'

const PORT = 4197
// Game seconds each robot plays, and the longest it may take for real.
const PLAY_S = 90
const REAL_MS = 150000
// GitHub's free machines have 4 small processors and no graphics card.
const AT_ONCE = Math.min(4, Math.max(1, Number(process.env.ROBOTS_AT_ONCE) || 2))
const STORY_SAMPLE = [1, 11, 21, 31]

export const WHAT_RE = /^(menus|survival|deathmatch|everything|story-([1-9]|[1-4]\d|50))$/

// Nothing here may reach the real accounts or database.
const NO_NET = `--host-resolver-rules=${['*.googleapis.com', '*.firebaseio.com', '*.firebaseapp.com'].map((h) => `MAP ${h} ~NOTFOUND`).join(', ')}`

const nameOf = (what) => (what.startsWith('story-') ? `Story mission ${what.slice(6)}` : { menus: 'Homepage and menus', survival: 'Zombie Survival', deathmatch: 'Deathmatch' }[what])

async function openGame(browser, errors) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  page.on('pageerror', (e) => errors.add(String(e.message).slice(0, 200)))
  await page.addInitScript(() => localStorage.setItem('gayz-home-ladder', 'off'))
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'load', timeout: 60000 })
  await page.waitForFunction(() => window.__game?.playBtn, null, { timeout: 60000 })
  await page.evaluate(() => {
    const g = window.__game
    clearTimeout(g._trainingInviteTimer)
    g.__serversBackendForTests = { create: async () => { throw new Error('offline') }, leave: async () => ({}) }
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => (g.buildMode?.survival?.active ? g.buildMode.renderer.domElement : null) })
  })
  return page
}

// Opens every homepage panel once; each must show something and close again.
async function menus(page, r, pic) {
  await page.waitForTimeout(1500)
  await pic('homepage')
  const ids = await page.evaluate(() => [...document.querySelectorAll('#gamemode-btn, #story-btn, #menu-nav-buttons button[id]')].filter((b) => b.offsetParent && b.id !== 'build-mode-btn').map((b) => b.id))
  if (ids.length < 8) r.problems.push(`Only ${ids.length} homepage buttons were found.`)
  let opened = 0
  for (const id of ids) {
    const got = await page.evaluate(async (btn) => {
      const wait = (ms) => new Promise((done) => setTimeout(done, ms))
      const shown = () => [...document.querySelectorAll('[id$="-panel"], [id$="-modal"], [id$="-tray"], .panel')].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed' && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden')
      const b = document.getElementById(btn)
      const label = b.textContent.trim() || b.getAttribute('aria-label') || btn
      const before = new Set(shown())
      b.click()
      await wait(700)
      const now = shown().filter((e) => !before.has(e))
      return { label, opened: now.length > 0, empty: now.length > 0 && now.every((e) => !e.innerText.trim()) }
    }, id)
    if (got.opened) opened++
    if (got.empty) r.problems.push(`"${got.label}" opened an empty box.`)
    if (got.opened && r.pics.length < 6) await pic(id)
    await page.evaluate(() => window.__game._closeAllMenuPanels?.())
    await page.keyboard.press('Escape')
    await page.waitForTimeout(150)
  }
  if (!opened) r.problems.push('No homepage button opened anything.')
  r.notes.push(`Pressed ${ids.length} buttons, ${opened} opened a box.`)
}

async function start(page, what) {
  return page.evaluate(async (kind) => {
    const g = window.__game
    localStorage.removeItem('gayz-play-saved-run')
    const story = kind.startsWith('story-') ? Number(kind.slice(6)) : 0
    if (story) {
      localStorage.setItem('gayz-goldfog', JSON.stringify({ done: story - 1 }))
      localStorage.setItem('gayz-goldfog-coop', '0')
      g._goldFogNext = { mission: story - 1 }
    } else g.settings.selectedGameMode = kind === 'deathmatch' ? 'deathmatch' : 'survival'
    await g._enterBuildMode({ map: 'map3', play: true })
    const s = g.buildMode.survival
    for (let i = 0; i < 300 && !(s.active && (!story || s.goldFog)); i++) await new Promise((done) => setTimeout(done, 100))
    if (!s.active) return 'The game never started.'
    if (story && !s.goldFog) return 'The story mission never started.'
    if (!story) s._pickWeapon?.('rifle')
    return ''
  }, what)
}

// Plays `secs` of game time: turns to the nearest zombie or fighter, shoots,
// wanders, jumps when stuck. Returns what it saw.
function play(page, secs) {
  return page.evaluate(async (seconds) => {
    const g = window.__game
    const bm = g.buildMode
    const s = bm.survival
    const tm = bm.tryMode
    const R = (window.__robot ||= { t: 0, walked: 0, shots: 0, seen: 0, deaths: 0, bad: [], wander: 0, turnAt: 0, last: null, stuck: 0 })
    const bad = (text) => { if (!R.bad.includes(text)) R.bad.push(text) }
    const STEP = 0.05
    const until = R.t + seconds
    const realEnd = performance.now() + 25000
    g.__testNoDraw = true
    let n = 0
    while (R.t < until && performance.now() < realEnd) {
      R.t += STEP
      if (!s.active) { R.ended = true; break }
      if (s.dead) {
        if (!R.wasDead) R.deaths++
        R.wasDead = true
        const again = document.getElementById('build-play-again-btn')
        if (again?.offsetParent) again.click()
      } else R.wasDead = false
      if (s.perks?.offer) s.perks.pick(s.perks.offer[0])
      if (s.bounty?.offer) s.bounty.skip()
      // A story talk box waits for its button.
      const F = s.goldFog
      if (F && Math.round(R.t / STEP) % 20 === 0) [...document.querySelectorAll('button')].find((b) => b.offsetParent && /^(next|ok|go|start|got it|let's go)\b/i.test(b.textContent.trim()))?.click()
      const p = tm.pos
      if (![p.x, p.y, p.z].every(Number.isFinite)) { bad('The player\'s place in the world broke (not a number).'); break }
      if (p.y < -80) bad('The player fell out of the world.')
      const foes = [...(s.zombies || []).filter((z) => !z.dead && z.health > 0), ...(s.party?.bots ? [...s.party.bots.values()].filter((b) => Number.isFinite(b.x)) : [])]
      R.seen = Math.max(R.seen, foes.length)
      const near = foes.map((z) => [Math.hypot(z.x - p.x, z.z - p.z), z]).sort((a, b) => a[0] - b[0])[0]
      if (R.last) {
        const moved = Math.hypot(p.x - R.last[0], p.z - R.last[1])
        if (moved < 5) R.walked += moved
        R.stuck = moved < 0.02 ? R.stuck + STEP : 0
      }
      R.last = [p.x, p.z]
      if (R.t > R.turnAt || R.stuck > 1) { R.wander = Math.random() * Math.PI * 2; R.turnAt = R.t + 4 }
      bm._keys.clear()
      if (near && near[0] < 25) {
        const [d, z] = near
        bm._yaw = Math.atan2(-(z.x - p.x), -(z.z - p.z))
        bm._pitch = Math.atan2((z.y || 0) + 1.2 - (p.y + 1.6), Math.max(0.5, d))
        bm._keys.add(d < 5 ? 'KeyS' : 'KeyW')
        if (!s.mag && s.reserve > 0) s.reload()
        else if (s.mag && ++n % 5 === 0) {
          bm.camera.rotation.order = 'YXZ'
          bm.camera.rotation.set(bm._pitch, bm._yaw, 0)
          tm.fire()
          R.shots++
        }
      } else {
        // The story's gold arrow shows the way, and E does things there.
        const to = F && R.stuck < 1.5 ? F.guideTarget(p) : null
        if (to) {
          const d = Math.hypot(to.x - p.x, to.z - p.z)
          if (d > 0.6) R.wander = Math.atan2(-(to.x - p.x), -(to.z - p.z))
          if (R.t > R.turnAt - 4 + 0.7 || d < 3) R.turnAt = R.t + 0.7
          if (d < 4 && R.t > (R.useAt || 0)) {
            R.useAt = R.t + 0.8
            F.use()
          }
        }
        if (F) R.far = Math.max(R.far || 0, F.step || 0)
        bm._yaw = R.wander
        bm._pitch = 0
        bm._keys.add('KeyW')
      }
      if (R.stuck > 0.4) bm._keys.add('Space')
      bm.update(STEP)
      // Lets timers, loading and the page itself run too.
      if (Math.round(R.t / STEP) % 10 === 0) await new Promise((done) => setTimeout(done, 0))
    }
    bm._keys.clear()
    g.__testNoDraw = false
    return { ...R, wave: s.wave, kills: s.kills, health: Math.round(s.health), step: s.goldFog ? (R.far || 0) + 1 : 0, won: !!s.goldFog?.won, score: Number(s.party?.score?.[s.party.myId]) || 0 }
  }, secs)
}

async function game(page, r, pic, what) {
  const failed = await start(page, what)
  if (failed) {
    r.problems.push(failed)
    await pic('start')
    return
  }
  await page.waitForTimeout(1500)
  await pic('start')
  const end = Date.now() + REAL_MS
  let got = null
  for (let part = 1; part <= 6 && Date.now() < end; part++) {
    got = await play(page, PLAY_S / 6)
    if (part % 2 === 0) await pic(`after-${Math.round(got.t)}-seconds`)
    if (got.ended || got.bad.length) break
  }
  r.problems.push(...got.bad)
  if (got.t < 10 && !got.ended) r.problems.push('The game ran far too slowly to play.')
  if (got.t >= 30 && got.walked < 3) r.problems.push('The robot could not walk anywhere.')
  if (what === 'survival' && got.t >= 60 && !got.seen) r.problems.push('No zombies came in the first minute.')
  if (what === 'deathmatch' && got.t >= 30 && !got.seen) r.problems.push('There was nobody to fight.')
  r.notes.push(`Played ${Math.round(got.t)} game seconds, walked ${Math.round(got.walked)} blocks, ${got.shots} shots, ${got.score || got.kills || 0} kills, died ${got.deaths} time${got.deaths === 1 ? '' : 's'}.`)
  // Not a problem by itself: a robot can't solve every puzzle.
  if (got.step) r.notes.push(got.step > 1 ? `Got to step ${got.step} of the mission.` : 'Stayed on the mission\'s first step.')
}

async function check(what, out) {
  const r = { what, name: nameOf(what), ok: false, problems: [], notes: [], pics: [] }
  const errors = new Set()
  const gpu = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : []
  const browser = await chromium.launch({ args: ['--mute-audio', NO_NET, ...gpu] })
  const began = Date.now()
  try {
    const page = await openGame(browser, errors)
    const pic = async (name) => {
      const file = `${what}-${r.pics.length + 1}.jpg`
      await page.screenshot({ path: join(out, file), type: 'jpeg', quality: 60, timeout: 60000 })
      r.pics.push({ file, name: name.replace(/-btn$/, '').replace(/-/g, ' ') })
    }
    if (what === 'menus') await menus(page, r, pic)
    else await game(page, r, pic, what)
  } catch (err) {
    r.problems.push(`The robot had to stop: ${String(err.message).split('\n')[0].slice(0, 200)}`)
  } finally {
    await browser.close().catch(() => {})
  }
  for (const e of [...errors].slice(0, 5)) r.problems.push(`Hidden error: ${e}`)
  r.ok = !r.problems.length
  r.secs = Math.round((Date.now() - began) / 1000)
  console.log(`${r.ok ? 'OK  ' : 'BAD '} ${r.name} (${r.secs}s) ${[...r.problems, ...r.notes].join(' | ')}`)
  return r
}

const what = process.argv[2] || 'everything'
const out = process.argv[3] || 'robot-out'
if (!WHAT_RE.test(what)) {
  console.error('Unknown check')
  process.exit(2)
}
mkdirSync(out, { recursive: true })
const list = what === 'everything' ? ['menus', 'survival', 'deathmatch', ...STORY_SAMPLE.map((n) => `story-${n}`)] : [what]
const server = await preview({ preview: { port: PORT, strictPort: true, open: false }, logLevel: 'error' })
const checks = new Array(list.length)
let next = 0
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  while (next < list.length) {
    const i = next++
    checks[i] = await check(list[i], out)
  }
}))
writeFileSync(join(out, 'report.json'), JSON.stringify({ what, ok: checks.every((c) => c.ok), checks }))
await server.close?.()
process.exit(0)
