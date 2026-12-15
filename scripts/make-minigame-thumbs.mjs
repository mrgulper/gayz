// Draws a small 3D picture of each walk-in board game (Chess, Checkers,
// Connect Four, Tic-Tac-Toe, Sea Battle, Mancala) and saves it as
// public/images/minigames/<id>.webp - the Minigames tab's cards show these
// instead of an emoji (2026-12-12). Ready-made files, so the player's
// device never draws them.
//
// Run again whenever a board's look changes:
//   npx vite            (in another terminal; or vite preview on 4173)
//   node scripts/make-minigame-thumbs.mjs [http://localhost:5173]
/* global window, document */
import { chromium } from '@playwright/test'
import fs from 'fs'
import path from 'path'

const url = process.argv[2] || 'http://localhost:5173'
const outDir = path.resolve('public/images/minigames')
const SIZE = 128 // px; the card's badge is 56px, so this stays sharp on 2x screens
// First person (2026-12-12): a spot per game, through your own eyes at your
// own height - [eye x, y, z, look-at x, y, z]. Your arms are hidden.
const VIEWS = { chess: [-6, 1.75, 12, 0, -4, 0], ck: [-6, 1.75, 12, 0, -5, 0], c4: [-4, 1.75, 9.5, 0, 6, 0], ttt: [-4, 1.75, 8, 1, -4, -2], sea: [-7, 1.75, 0.5, 2, -4, -14], mancala: [-5, 1.75, 5.5, 1, 0.4, 0] }
// A few pieces already down, so an empty board doesn't look bare (index -> side).
const SETUP = { ttt: { 0: 1, 4: 0, 2: 1, 8: 0 }, c4: { 38: 0, 39: 1, 40: 0, 31: 1, 32: 0, 25: 1 } }

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 900, height: 900 } })
await page.goto(url)
await page.waitForFunction(() => !!window.__game?.miniGames, null, { timeout: 180000 })
fs.mkdirSync(outDir, { recursive: true })
for (const [id, view] of Object.entries(VIEWS)) {
  await page.evaluate((id) => window.__game.miniGames.open(id), id)
  await page.waitForTimeout(2500) // the skins load
  const b64 = await page.evaluate(({ view, size, setup }) => {
    const st = window.__game.miniGames.stage()
    const G = st.game
    if (setup) {
      for (const [i, v] of Object.entries(setup)) G.st.b[i] = v
      G.redraw()
    }
    const [ex, ey, ez, ax, ay, az] = view
    G.eye = () => ({ x: ex, y: ey, z: ez })
    st.yaw = Math.atan2(ax - ex, az - ez) - st._yaw0
    st.pitch = Math.atan2(ay - ey, Math.hypot(ax - ex, az - ez)) - st._pitch0
    st.hands?.show('R', false)
    st.hands?.show('L', false)
    st._render()
    const src = st.canvas
    const s = Math.min(src.width, src.height)
    const c = document.createElement('canvas')
    c.width = c.height = size
    c.getContext('2d').drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, 0, 0, size, size)
    const out = c.toDataURL('image/webp', 0.85).split(',')[1]
    st.close()
    return out
  }, { view, size: SIZE, setup: SETUP[id] || null })
  fs.writeFileSync(path.join(outDir, `${id}.webp`), Buffer.from(b64, 'base64'))
  console.log('saved', id)
}
await browser.close()
