// Draws a small 3D picture of each walk-in board game (Chess, Checkers,
// Connect Four, Tic-Tac-Toe) and saves it as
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
// A nice angle per game: [yaw, pitch, zoom (x the game's own distance), look-at height].
const VIEWS = { chess: [0.6, 0.62, 1.7, 0.8], ck: [0.6, 0.72, 1.6, 0], c4: [0.4, 0.22, 1.12, 6.5], ttt: [0.6, 0.8, 1.6, 0.8] }
// A few pieces already down, so an empty board doesn't look bare (index -> side).
const SETUP = { ttt: { 0: 0, 4: 0, 2: 1, 6: 1 }, c4: { 38: 0, 39: 1, 40: 0, 31: 1, 32: 0, 25: 1 } }

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 900, height: 900 } })
await page.goto(url)
await page.waitForFunction(() => !!window.__game?.miniGames, null, { timeout: 180000 })
fs.mkdirSync(outDir, { recursive: true })
for (const [id, [yaw, pitch, zoom, y]] of Object.entries(VIEWS)) {
  await page.evaluate((id) => window.__game.miniGames.open(id), id)
  await page.waitForTimeout(2500) // the skins load
  const b64 = await page.evaluate(({ yaw, pitch, zoom, y, size, setup }) => {
    const st = window.__game.miniGames.stage()
    const G = st.game
    if (setup) {
      for (const [i, v] of Object.entries(setup)) G.st.b[i] = v
      G.redraw()
    }
    G.focus = () => ({ x: 0, y, z: 0 }) // the middle of the board
    st.yaw = yaw
    st.pitch = pitch
    st.dist = st._distT = st.dist0 * zoom
    st._f = null // no glide: straight to the spot
    st._render()
    const src = st.canvas
    const s = Math.min(src.width, src.height)
    const c = document.createElement('canvas')
    c.width = c.height = size
    c.getContext('2d').drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, 0, 0, size, size)
    const out = c.toDataURL('image/webp', 0.85).split(',')[1]
    st.close()
    return out
  }, { yaw, pitch, zoom, y, size: SIZE, setup: SETUP[id] || null })
  fs.writeFileSync(path.join(outDir, `${id}.webp`), Buffer.from(b64, 'base64'))
  console.log('saved', id)
}
await browser.close()
