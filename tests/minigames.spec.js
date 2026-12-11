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

// Batch 2 (2026-12-11): Air Hockey, Darts and Pinball left camp for the
// Minigames tab, in 3D (MiniHockey.js, MiniDarts.js, MiniPinball.js). Same
// rules as at camp; no coins - wins / best scores kept on the device.
test('Minigames arcade: 3D Air Hockey, Darts and Pinball play, keep progress and steer by pointer', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    for (const k of ['gayz-airhockey-v1', 'gayz-darts-v1', 'gayz-pinball-best']) localStorage.removeItem(k)
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.cards = ['hockey', 'darts', 'pinball'].every((id) => !!document.getElementById(`minigame-${id}`))
    // A screen point for a world point (for the pointer checks).
    const screen = (st, v3) => {
      st._render()
      const v = v3.clone().project(st.camera)
      const rc = st.canvas.getBoundingClientRect()
      return [rc.left + ((v.x + 1) / 2) * rc.width, rc.top + ((1 - v.y) / 2) * rc.height]
    }

    // --- Air Hockey ---
    document.getElementById('minigame-hockey').click()
    await wait(100)
    const G = game.miniGames.stage().game
    const L = G.lib
    out.hockeyOpen = G.id === 'hockey' && !!document.querySelector('#mini-stage canvas')
    let seed = 12345
    G.rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed / 2147483648
    }
    const p = { x: 120, y: 200, vx: 0, vy: 300 }
    out.hit = L.hitPaddle(p, { x: 120, y: 220, vx: 0, vy: 0 }) && p.vy < 0
    out.goals = L.hitWalls({ x: L.W / 2, y: -1, vx: 0, vy: -100 }) === 'you' && L.hitWalls({ x: L.W / 2, y: L.H + 1, vx: 0, vy: 100 }) === 'bot'
    out.locked = G.unlocked(0) && !G.unlocked(1) && G.start(2) === false && G.bot.id === 'stan'
    G.step(L.READY_S + 0.01)
    out.play = G.phase === 'play'
    // The mouse over the near half of the table moves your paddle there.
    const THREE = G.stage.camera.position.constructor
    const [sx, sy] = screen(G.stage, new THREE((60 - L.W / 2) / 40, 0.55, (330 - L.H / 2) / 40))
    out.steerOn = G.steer(sx, sy, 'down', 1) === true && Math.abs(G.aim.x - 60) < 3 && Math.abs(G.aim.y - 330) < 3
    G.steer(sx, sy, 'up', 1)
    G.step(0.1)
    out.drag = Math.abs(G.you.x - 60) < 3 && Math.abs(G.you.y - 330) < 3
    out.steerOff = G.steer(2, 2, 'down', 2) === false // a press off the table turns the view
    const shoot = () => {
      G.bot.q.x = 20; G.bot.q.y = 20
      G.puck = { x: L.W / 2, y: L.H / 2 - 40, vx: 0, vy: -L.MAX_SPEED }
      for (let i = 0; i < 40 && G.phase === 'play'; i++) G.step(0.02)
    }
    shoot()
    out.goal = G.score.you === 1 && G.phase === 'goal'
    G.step(L.GOAL_S + 0.01)
    out.served = G.phase === 'play' && G.puck.y < L.H / 2
    G.you.x = 20; G.you.y = L.H - 20; G.drag(20, L.H - 20)
    for (let i = 0; i < 600 && G.score.bot === 0 && G.phase !== 'lost'; i++) G.step(0.05)
    out.botScores = G.score.bot >= 1
    for (let k = 0; k < 10 && G.phase !== 'won'; k++) {
      if (G.phase === 'goal') G.step(L.GOAL_S + 0.01)
      shoot()
    }
    const v = L.loadHockey()
    out.win = G.phase === 'won' && v.beat === 1 && v.wins === 1 && G.unlocked(1) && !G.unlocked(2)
    G.sync()
    out.meshes = Math.abs(G.puckMesh.position.x - (G.puck.x - L.W / 2) / 40) < 1e-6
    // Old camp saves still load; junk is fresh.
    localStorage.setItem(L.HOCKEY_KEY, '{"beat":99,"wins":-5,"day":"x","paid":["sue"]}')
    out.clamp = L.loadHockey().beat === 3 && L.loadHockey().wins === 0
    localStorage.setItem(L.HOCKEY_KEY, '<b>')
    out.broken = L.loadHockey().beat === 0
    localStorage.setItem(L.HOCKEY_KEY, '{"beat":1,"wins":1}')

    // --- Darts ---
    const D = game.miniGames.open('darts')
    const DL = D.lib
    out.oneStage = document.querySelectorAll('#mini-stage').length === 1
    out.rings = DL.scoreAt(150, 150) === 50 && DL.scoreAt(150, 170) === 25 && DL.scoreAt(150, 260) === 5 && DL.scoreAt(5, 5) === 0
    D.wobble = 0
    D.aim = { x: 150, y: 150 }
    out.bull = D.throwDart() === 50
    D.throwDart()
    D.aim = { x: 150, y: 220 }
    D.throwDart()
    out.dartsDone = D.phase === 'done' && D.total === 110 && D.throwDart() === null && DL.loadBest() === 110
    out.dartMeshes = D.darts.every((d) => !!d.mesh?.parent)
    D.again()
    out.cleared = D.darts.length === 0 && D.phase === 'aim'
    // A click on the board's middle throws there.
    D.update(0)
    const [bx, by] = screen(D.stage, new THREE(0, 3.4, 0.32))
    D.steer(bx, by, 'down', 1)
    D.steer(bx, by, 'up', 1)
    out.clickThrow = D.darts.length === 1 && D.darts[0].pts >= 25
    D.again()
    D.aim = { x: 150, y: 150 }
    for (let i = 0; i < 3; i++) D.throwDart()
    out.perfect = D.total === DL.MAX_SCORE && DL.loadBest() === 150
    localStorage.setItem(DL.DART_KEY, '{"best":9999}')
    out.dartClamp = DL.loadBest() === 150

    // --- Pinball ---
    const P = game.miniGames.open('pinball')
    out.pinLaunch = P.launch() && !!P.ball
    P.ball.x = 100; P.ball.y = 110; P.ball.vx = 0; P.ball.vy = 300
    for (let i = 0; i < 20; i++) P.step(0.005)
    out.pinBumper = P.score >= 100
    P.ball.x = 150; P.ball.y = 470; P.ball.vx = 0; P.ball.vy = 400
    for (let i = 0; i < 40; i++) P.step(0.005)
    out.pinDrain = !P.ball && P.balls === 2
    // Press the left half of the screen: the left flipper goes up.
    const rc = P.stage.canvas.getBoundingClientRect()
    P.steer(rc.left + 20, rc.top + rc.height / 2, 'down', 7)
    out.flipLeft = P.left.on && !P.right.on
    P.steer(rc.left + 20, rc.top + rc.height / 2, 'up', 7)
    out.flipUp = !P.left.on
    out.keyRight = P.key({ code: 'ArrowRight', repeat: false }, true) && P.right.on
    P.key({ code: 'ArrowRight', repeat: false }, false)
    // Lose the last two balls: game over, the best is kept.
    for (let k = 0; k < 2; k++) {
      P.launch()
      P.ball.y = 520
      P.update(0.02)
    }
    out.pinOver = P.over && Number(localStorage.getItem('gayz-pinball-best')) === P.score && P.newBest
    // Escape closes; the cards show the progress.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage')
    out.cardLines = /1/.test(document.getElementById('minigame-hockey-wins').textContent) && /150/.test(document.getElementById('minigame-darts-wins').textContent)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})
