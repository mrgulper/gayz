// The Minigames tab (2026-12-11): the camp's mini games move here, in 3D,
// a few at a time (docs/notes/minigames.md). Batch 1: Chess, Checkers,
// Connect Four and Tic-Tac-Toe vs the bot (MiniBoards.js) on the 3D stage
// (MiniStage.js).
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

test('Minigames tab: four 3D board games vs the bot, wins kept, Escape closes', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    localStorage.removeItem('gayz-mini-wins')
    game._openHubPanel()
    const box = () => document.querySelector('#hub-panel .panel-box').getBoundingClientRect()
    const b0 = box()
    document.getElementById('hub-tab-minigames').click()
    const b1 = box()
    out.sameSize = Math.abs(b0.width - b1.width) < 1 && Math.abs(b0.height - b1.height) < 1
    out.page = getComputedStyle(document.getElementById('hub-page-minigames')).display !== 'none'
    out.cards = document.querySelectorAll('#minigame-select-grid [data-minigame]').length === 4
    out.notAMode = !document.querySelector('#minigame-select-grid .mode-select-btn')

    // Chess: a real tap on the card opens the 3D stage.
    document.getElementById('minigame-chess').click()
    await wait(100)
    const st = game.miniGames.stage()
    out.stage = !!document.querySelector('#mini-stage canvas') && st?.game.id === 'chess'
    const C = st.game
    out.chess20 = C.st.b.filter(Boolean).length === 32 && C.tap(52) === false && C.sel === 52
    C.tap(36)
    out.chessMoved = C.st.b[36] === 'P' && C.st.turn === 'b'
    for (let i = 0; i < 60 && C.st.turn !== 'w'; i++) {
      C.update(0.05)
      await wait(10)
    }
    out.chessReply = C.st.turn === 'w'
    // A tap on the screen finds the right square (raycast through the camera).
    const tile = C.stage.root.children.find((g) => g.children?.length === 65)?.children[1 + 44]
    C.stage._render()
    const v = tile.getWorldPosition(C.stage.camera.position.clone()).project(C.stage.camera)
    const rect = C.stage.canvas.getBoundingClientRect()
    out.rayFound = C.stage.hit(rect.left + ((v.x + 1) / 2) * rect.width, rect.top + ((1 - v.y) / 2) * rect.height) === 44

    // Escape closes the stage.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage') && !game.miniGames.stage()

    // Tic-Tac-Toe: a winning X counts a win.
    const T = game.miniGames.open('ttt')
    T.st = { b: [0, 0, -1, 1, 1, -1, -1, -1, -1], turn: 0, n: 4 }
    T.redraw()
    T.tap(2)
    out.tttWin = T.done === 'win' && JSON.parse(localStorage.getItem('gayz-mini-wins')).ttt === 1

    // Connect Four: a tapped column drops to the bottom row.
    const F = game.miniGames.open('c4')
    out.oneStage = document.querySelectorAll('#mini-stage').length === 1
    F.tap(3)
    out.c4 = F.st.b[5 * 7 + 3] === 0

    // Checkers: pick a piece, then a green square.
    const K = game.miniGames.open('ck')
    const pieces = K.st.b.map((v, i) => [v, i]).filter(([v]) => v === 1).map(([, i]) => i)
    let moved = false
    for (const from of pieces) {
      K.tap(from)
      if (K.sel !== from) continue
      const to = K.st.b.findIndex((v, i) => v === 0 && Math.floor(i / 8) === Math.floor(from / 8) - 1 && Math.abs((i % 8) - (from % 8)) === 1)
      K.tap(to)
      moved = K.st.b[to] === 1
      break
    }
    out.ck = moved

    // The X button closes it; the card shows the win.
    document.querySelector('#mini-stage .mini-x').click()
    out.xClosed = !document.getElementById('mini-stage')
    out.winsShown = /1/.test(document.getElementById('minigame-ttt-wins').textContent)
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})
