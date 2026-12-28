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
    out.cards = document.querySelectorAll('#minigame-select-grid [data-minigame]').length === 6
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
    // The zombie walks over, lifts its piece, carries it and puts it down.
    let lifted = false
    for (let i = 0; i < 400 && C.st.turn !== 'w'; i++) {
      C.update(0.05)
      if (C.zed.carry.children.length) lifted = true
    }
    out.chessReply = C.st.turn === 'w' && lifted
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

test('Walk-in board games: walk as your character, Use lifts a piece, carry it, Use puts it down', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }))
    const out = {}
    // Chess: your character and the zombie stand on a giant board in a park.
    const C = game.miniGames.open('chess')
    const steps = (G, n) => {
      for (let i = 0; i < n; i++) G.update(0.05)
    }
    out.people = !!C.me && !!C.zed && C.stage._table.every((m) => !m.visible)
    // Pieces as tall as you or taller (a king is about 1.6x your height).
    out.tall = C.pieceAt.get(60)?.scale.x >= 2.5
    // Walk between the back-row pieces to the pawns (keys, a fixed step).
    const z0 = C.me.pos.z
    key('KeyD', true)
    steps(C, 4)
    key('KeyD', false)
    key('KeyW', true)
    steps(C, 16)
    key('KeyW', false)
    out.walked = C.me.pos.z < z0 - 4
    out.aimPawn = C.aim === 52 || C.aim === 51
    const from = C.aim
    key('KeyE', true)
    key('KeyE', false)
    // (First person, 2026-12-12: the piece is in your two hands, not over your head.)
    out.lifted = C.hold?.from === from && C.stage.hands.carried === C.hold.obj && C.me.carry.children.length === 0 && !C.pieceAt.has(from)
    key('KeyW', true)
    steps(C, 6)
    key('KeyW', false)
    const to = C.aim
    out.aimGreen = to === from - 8 || to === from - 16
    key('Space', true)
    key('Space', false)
    out.putDown = C.st.b[to] === 'P' && !C.st.b[from] && C.st.turn === 'b' && !C.hold && !C.stage.hands.carried

    // Tic-Tac-Toe: Use grabs an X, Use on a lit cell drops it.
    const T = game.miniGames.open('ttt')
    const tk = (c) => {
      key(c, true)
      key(c, false)
    }
    tk('KeyE')
    out.tttHold = !!T.hold
    key('KeyW', true)
    steps(T, 5)
    key('KeyW', false)
    tk('KeyE')
    out.tttPlaced = T.st.b.filter((v) => v === 0).length === 1
    steps(T, 300)
    out.tttZombie = T.st.b.filter((v) => v === 1).length === 1 && T.st.turn === 0

    // Connect Four: carry a disc to the wall, Use drops it in that column.
    const F = game.miniGames.open('c4')
    tk('KeyE')
    key('KeyW', true)
    steps(F, 10)
    key('KeyW', false)
    out.c4Aim = F.aim === 3
    tk('KeyE')
    out.c4 = F.st.b[5 * 7 + 3] === 0

    // The phone stick walks you too.
    const K = game.miniGames.open('ck')
    await wait(50)
    const pad = document.querySelector('#mini-stage .mini-stick')
    // (Touch screens only; this test runs as a desktop, so show it by hand.)
    out.stickHidden = getComputedStyle(pad).display === 'none'
    pad.style.cssText = 'display: block; position: absolute; left: 20px; bottom: 100px; width: 112px; height: 112px'
    const pr = pad.getBoundingClientRect()
    const kz = K.me.pos.z
    const ev = (type, y) => pad.dispatchEvent(new PointerEvent(type, { pointerId: 9, clientX: pr.left + pr.width / 2, clientY: y, bubbles: true }))
    ev('pointerdown', pr.top + pr.height / 2)
    ev('pointermove', pr.top)
    // (Walkers ease up to speed since 2026-12-12, so give it a moment.)
    steps(K, 6)
    ev('pointerup', pr.top)
    out.stick = K.me.pos.z < kz - 1
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage')
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// Smoother board games (2026-12-12): a move changes only the moved piece,
// walkers ease up to speed and stop softly, the camera glides after you,
// low graphics gets the lighter look, and the cards show 3D pictures.
test('Walk-in board games feel smooth: kept pieces, easing, gliding camera, low graphics, card pictures', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const out = {}
    const C = game.miniGames.open('chess')
    const st = game.miniGames.stage()
    const before = [...C.pieceAt.values()]
    C.tap(52)
    C.tap(36)
    const after = [...C.pieceAt.values()]
    out.kept = after.filter((p) => before.includes(p)).length === 31 && after.length === 32
    out.sameShapes = after[0].children[0].geometry === after.find((p, i) => i > 0 && p.userData.kind === after[0].userData.kind)?.children[0].geometry
    // Ease: one short step is well under full speed; then it gets there.
    C.me.pos.set(0, 0, 17)
    C.me.halt()
    C.me.update(0.05, 0, -7)
    out.easeIn = Math.hypot(C.me.vx, C.me.vz) < 5
    for (let i = 0; i < 20; i++) C.me.update(0.05, 0, -7)
    out.fullSpeed = Math.hypot(C.me.vx, C.me.vz) > 6.5
    C.me.update(0.05)
    out.easeOut = Math.hypot(C.me.vx, C.me.vz) > 1
    // First person (2026-12-12): the camera is in your eyes and goes with you.
    C.me.pos.x += 5
    st._render(0.016)
    out.eyes = Math.abs(st.camera.position.x - C.me.pos.x) < 1e-6 && Math.abs(st.camera.position.y - 1.75) < 0.01
    st.close()
    // Low graphics: plain sharpness, simpler shadows.
    const was = game.settings.graphicsLevel
    game.settings.graphicsLevel = 'potato'
    game.miniGames.open('ttt')
    const lo = game.miniGames.stage()
    out.low = lo.low === true && lo.renderer.getPixelRatio() === 1
    lo.close()
    game.settings.graphicsLevel = was
    out.pics = ['chess', 'ck', 'c4', 'ttt', 'sea'].every((id) => document.querySelector(`#minigame-${id} img.minigame-pic`)?.getAttribute('src') === `/images/minigames/${id}.webp`)
    return out
  })
  expect(Object.keys(r).filter((k) => r[k] !== true)).toEqual([])
})

// First person batch 10 (2026-12-12): the walk-in board games through your
// own eyes - free look, WASD walks the way you look, a carried piece sits
// in your two hands, the right hand reaches for a tapped spot.
test('First-person minigames: walk-in Chess, Checkers, Connect Four and Tic-Tac-Toe in your own eyes', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }))
    const tk = (c) => {
      key(c, true)
      key(c, false)
    }
    const out = {}
    for (const id of ['chess', 'ck', 'c4', 'ttt']) {
      const G = game.miniGames.open(id)
      const st = G.stage
      for (let i = 0; i < 50 && !st.hands?.ready; i++) await wait(100)
      out[`${id}Fp`] = !!st.fp?.free && !!st.hands?.ready && !G.me.body
    }
    // Chess: drag looks all the way round (past the old head-turn limit).
    const C = game.miniGames.open('chess')
    const st = C.stage
    st.yaw = 2
    C.update(0.016)
    st._render(0.016)
    out.freeLook = Math.abs(st.lookYaw() - (Math.PI + 2)) < 1e-6 && Math.abs(C.me.face - st.lookYaw()) < 1e-6
    // ...and W walks that way.
    const p0 = C.me.pos.clone()
    key('KeyW', true)
    for (let i = 0; i < 6; i++) C.update(0.05)
    key('KeyW', false)
    const dx = C.me.pos.x - p0.x
    const dz = C.me.pos.z - p0.z
    out.walkLook = Math.hypot(dx, dz) > 0.5 && (dx * Math.sin(st.lookYaw()) + dz * Math.cos(st.lookYaw())) / Math.hypot(dx, dz) > 0.9
    // A new game looks straight ahead again.
    C.newGame()
    out.resetLook = st.yaw === 0 && st.pitch === 0
    // A tap reaches the right hand out.
    st._render(0.016)
    C.update(0.016)
    const H = st.hands
    const rx = H.arms.R.want.x
    C.pick(52)
    C.update(0.016)
    out.tapReach = H.arms.R.want.push === 0.4 && Math.abs(H.arms.R.want.x - rx) > 0.05
    C.tap(52) // (un-pick)
    // Tic-Tac-Toe: Use = an X in both hands.
    const T = game.miniGames.open('ttt')
    for (let i = 0; i < 50 && !T.stage.hands?.ready; i++) await wait(100)
    tk('KeyE')
    T.update(0.016)
    const TH = T.stage.hands
    out.tttCarry = TH.carried === T.hold?.obj && TH.arms.L.want.push === 0.3 && TH.arms.R.want.push === 0.3 && TH.arms.L.want.x < 0 && TH.arms.R.want.x > 0
    // Connect Four: the ghost disc sits in the hole it would land in.
    const F = game.miniGames.open('c4')
    F.hover(3)
    out.c4Ghost = F.stage.root.children.some((o) => o.visible && o.position.x === 0 && o.position.y < 3 && o.position.z === -0.11)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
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

// First person, batch 1 (2026-12-12): Darts, Air Hockey and Pinball are
// seen through your own eyes, your two arms (MiniHands.js) at the bottom.
test('First-person minigames: Darts, Air Hockey and Pinball show your hands and move them', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    const ready = async (G) => {
      for (let i = 0; i < 50 && !G.stage?.hands?.ready; i++) await wait(100)
      await wait(150)
      return G.stage?.hands
    }
    // Darts: the camera is at your eye, a dart is in your right hand; a
    // throw empties the hand and the hand pushes forward.
    const D = game.miniGames.open('darts')
    const H = await ready(D)
    out.dartsFp = !!D.stage.fp && !!H?.ready && D.stage.camera.position.distanceTo(D.stage._eye) < 0.001
    out.dartHeld = !!H.arms.R.held && H.arms.R.held.visible
    D.throwDart()
    D.update(0.01)
    out.dartThrown = !H.arms.R.held.visible && H.arms.R.want.push === 1
    for (let i = 0; i < 40; i++) D.update(0.02)
    out.dartBack = H.arms.R.held.visible && H.arms.R.want.push === 0
    // Air Hockey: your right hand follows your paddle.
    const K = game.miniGames.open('hockey')
    const HK = await ready(K)
    for (let i = 0; i < 90 && K.phase === 'ready'; i++) K.update(0.02) // the paddles wait out the countdown
    K.drag(30, 330)
    for (let i = 0; i < 20; i++) K.update(0.02)
    const left = HK.arms.R.want.x
    K.drag(210, 330)
    for (let i = 0; i < 20; i++) K.update(0.02)
    out.hockeyHand = HK.arms.R.want.x > left + 0.2
    // Pinball: a flipper key pushes that hand in.
    const P = game.miniGames.open('pinball')
    const HP = await ready(P)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'a' }))
    P.update(0.016)
    out.pinPush = HP.arms.L.want.push > 0 && HP.arms.R.want.push === 0
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA', key: 'a' }))
    P.update(0.016)
    out.pinRest = HP.arms.L.want.push === 0
    // Dragging turns your head only a little.
    const st = P.stage
    st.yaw = 0
    out.headTurn = st.fp.turn <= 0.5
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// First person, batch 2 (2026-12-12): Claw Machine (joystick + drop
// button), Plinko and Coin Pusher (a chip / token in your hand).
test('First-person minigames: Claw Machine, Plinko and Coin Pusher show your hands and move them', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    const ready = async (G) => {
      for (let i = 0; i < 50 && !G.stage?.hands?.ready; i++) await wait(100)
      await wait(150)
      return G.stage?.hands
    }
    // Claw: right hand on the joystick follows the claw's way; the left
    // hand pushes in on a drop.
    const C = game.miniGames.open('claw')
    const HC = await ready(C)
    out.clawFp = !!C.stage.fp && !!HC?.ready
    C.wobble = 0
    C.start()
    C.C.wobble = 0
    C.update(0.016)
    const x0 = HC.arms.R.want.x
    C.keys.r = true
    for (let i = 0; i < 20; i++) C.update(0.03)
    C.keys.r = false
    out.clawStick = HC.arms.R.want.x > x0
    C.drop()
    C.update(0.016)
    out.clawPress = HC.arms.L.want.push > 0.3
    for (let i = 0; i < 30; i++) C.update(0.02)
    out.clawLetGo = HC.arms.L.want.push < 0.1
    // Plinko: a chip in your hand; your hand moves with the aim; dropping
    // empties it.
    const P = game.miniGames.open('plinko')
    const HP = await ready(P)
    P.setAim(30)
    for (let i = 0; i < 30; i++) P.update(0.02)
    const pl = HP.arms.R.want.x
    out.plkHeld = !!HP.arms.R.held && HP.arms.R.held.visible
    P.setAim(270)
    for (let i = 0; i < 30; i++) P.update(0.02)
    out.plkFollow = HP.arms.R.want.x > pl + 0.2
    P.drop()
    P.update(0.01)
    out.plkDropped = !HP.arms.R.held.visible && HP.arms.R.want.push > 0.5
    // Coin Pusher: same, with a token.
    const K = game.miniGames.open('pusher')
    const HK = await ready(K)
    K.setAim(60)
    for (let i = 0; i < 30; i++) K.update(0.02)
    const kl = HK.arms.R.want.x
    out.cpHeld = !!HK.arms.R.held && HK.arms.R.held.visible
    K.setAim(240)
    for (let i = 0; i < 30; i++) K.update(0.02)
    out.cpFollow = HK.arms.R.want.x > kl + 0.2
    K.drop()
    K.update(0.01)
    out.cpDropped = !HK.arms.R.held.visible && HK.arms.R.want.push > 0.5
    for (let i = 0; i < 30; i++) K.update(0.02)
    out.cpBack = HK.arms.R.held.visible
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// First person, batch 3 (2026-12-12): Zombie Cards, Photo Jigsaw and
// Sliding Puzzle - your right hand reaches to a tap and hovers over a
// picked card / piece; left hand slaps on Fight / holds the tray.
test('First-person minigames: Zombie Cards, Photo Jigsaw and Sliding Puzzle show your hands and move them', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    const ready = async (G) => {
      for (let i = 0; i < 50 && !G.stage?.hands?.ready; i++) await wait(100)
      await wait(150)
      return G.stage?.hands
    }
    const rest = (H, s) => Math.abs(H.arms[s].want.y - (-0.74)) < 0.01 && H.arms[s].want.push === 0
    // Zombie Cards: tap a bot -> your hand reaches; in the duel a picked
    // card has your hand over it; Fight -> your left hand slaps.
    const Z = game.miniGames.open('cards')
    const HZ = await ready(Z)
    out.zcFp = !!Z.stage.fp && !!HZ?.ready
    Z.auto()
    Z.update(0.016)
    out.zcRest = rest(HZ, 'R')
    Z.pick({ bot: Z.lib.BOT_IDS[0] })
    Z.update(0.016)
    out.zcReach = Z.screen === 'duel' && HZ.arms.R.want.push > 0.3
    for (let i = 0; i < 30; i++) Z.update(0.02)
    out.zcBack = rest(HZ, 'R')
    const h = Z.duel.me.hand.findIndex((id) => Z.lib.CARDS[id].cost <= Z.duel.me.energy)
    Z.tapHand(h)
    for (let i = 0; i < 30; i++) Z.update(0.02)
    out.zcHover = Z.sel === h && HZ.arms.R.want.push > 0.05 && HZ.arms.R.want.push < 0.3 && !rest(HZ, 'R')
    Z.fight()
    Z.update(0.016)
    out.zcSlap = HZ.arms.L.want.push > 0.3
    for (let i = 0; i < 30; i++) Z.update(0.02)
    out.zcSlapBack = rest(HZ, 'L')
    // Photo Jigsaw: a picked piece has your hand over it.
    const J = game.miniGames.open('jigsaw')
    const HJ = await ready(J)
    await J.start({ rows: 3, cols: 3 })
    J.update(0.016)
    const slot = J.puzzle.order.findIndex((p, i) => p !== i)
    J.pick({ slot })
    J.update(0.016)
    out.jigReach = HJ.arms.R.want.push > 0.3
    for (let i = 0; i < 30; i++) J.update(0.02)
    out.jigHover = J.puzzle.sel === slot && HJ.arms.R.want.push > 0.05 && HJ.arms.R.want.push < 0.3
    J.pick({ slot })
    for (let i = 0; i < 30; i++) J.update(0.02)
    out.jigRest = J.puzzle.sel === -1 && rest(HJ, 'R')
    // Sliding Puzzle: sliding a tile pushes your right hand in; the left
    // hand is on the tray, not resting.
    const S = game.miniGames.open('slide')
    const HS = await ready(S)
    S.update(0.016)
    out.slideLeft = !rest(HS, 'L')
    out.slideRest = rest(HS, 'R')
    let moved = 0
    for (const d of ['up', 'down', 'left', 'right']) if (!moved) moved = S.keyDir(d)
    S.update(0.016)
    out.slidePush = moved > 0 && HS.arms.R.want.push > 0.3
    for (let i = 0; i < 30; i++) S.update(0.02)
    out.slideBack = rest(HS, 'R')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// First person, batch 4 (2026-12-12): Ring Toss (a ring in your hand),
// Horseshoes (your shoe in your hand on your turn) and Hook a Duck (a rod
// in your hand, its line runs to the hook).
test('First-person minigames: Ring Toss, Horseshoes and Hook a Duck show your hands and move them', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    const ready = async (G) => {
      for (let i = 0; i < 50 && !G.stage?.hands?.ready; i++) await wait(100)
      await wait(150)
      return G.stage?.hands
    }
    // Ring Toss: a ring in your hand that follows the aim; a throw empties
    // the hand and swings it forward; the next ring comes back.
    const T = game.miniGames.open('ringtoss')
    const HT = await ready(T)
    out.rtFp = !!T.stage.fp && !!HT?.ready
    T.setAim({ x: 40, y: 165 })
    for (let i = 0; i < 20; i++) T.update(0.02)
    const rl = HT.arms.R.want.x
    out.rtHeld = !!HT.arms.R.held && HT.arms.R.held.visible
    T.setAim({ x: 260, y: 165 })
    for (let i = 0; i < 20; i++) T.update(0.02)
    out.rtFollow = HT.arms.R.want.x > rl + 0.1
    T.throw()
    T.update(0.01)
    out.rtThrown = !HT.arms.R.held.visible && HT.arms.R.want.push === 1
    for (let i = 0; i < 50; i++) T.update(0.02)
    out.rtBack = HT.arms.R.held.visible && HT.arms.R.want.push === 0
    // Horseshoes: your shoe in your hand on your turn, the hand follows the
    // arrow; on the bots' turns your hand is empty and resting.
    const S = game.miniGames.open('shoes')
    const HS = await ready(S)
    S.update(0.016)
    out.hsHeld = !!HS.arms.R.held && HS.arms.R.held.visible
    S.tap() // lock the aim -> power
    S.tap() // toss
    S.update(0.01)
    out.hsSwing = S.fly?.who === 'me' && !HS.arms.R.held.visible && HS.arms.R.want.push === 1
    for (let i = 0; i < 50 && S.fly; i++) S.update(0.02)
    S.tossMe(0, 0.5) // your second shoe; then it's the bots' turn
    S.update(0.016)
    out.hsBots = S.order[S.turn] !== 'me' && !HS.arms.R.held.visible && Math.abs(HS.arms.R.want.y - (-0.74)) < 0.01
    // Hook a Duck: a rod in your hand; the line runs from up by your
    // hand (not straight up) to the hook; the hand dips in on a drop.
    const D = game.miniGames.open('duck')
    const HD = await ready(D)
    for (let i = 0; i < 5; i++) D.update(0.02)
    await wait(50)
    for (let i = 0; i < 5; i++) D.update(0.02)
    out.dkRod = !!HD.arms.R.held && HD.arms.R.held.visible
    const st = D.stage
    const line = st.root.children[0].children.find((m) => m.geometry?.type === 'CylinderGeometry' && m.geometry.parameters.radiusTop === 0.012)
    out.dkLineSlant = !!line && Math.abs(line.quaternion.x) + Math.abs(line.quaternion.z) > 0.05
    D.drop()
    D.update(0.01)
    out.dkDip = HD.arms.R.want.push > 0.3
    for (let i = 0; i < 40; i++) D.update(0.02)
    out.dkUp = HD.arms.R.want.push < 0.2
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// First person, batch 5 (2026-12-12): High Striker (the mallet in your
// hands), Arm Wrestling (your hand locked with the zombie's) and Wobble
// Tower (your hand pinches and pulls the stick you picked).
test('First-person minigames: High Striker, Arm Wrestling and Wobble Tower show your hands and move them', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    const ready = async (G) => {
      for (let i = 0; i < 50 && !G.stage?.hands?.ready; i++) await wait(100)
      await wait(150)
      return G.stage?.hands
    }
    // High Striker: the mallet in your right hand; a swing pushes both
    // hands in, then they come back up.
    const S = game.miniGames.open('striker')
    const HS = await ready(S)
    S.update(0.016)
    out.hsgFp = !!S.stage.fp && !!HS?.ready
    out.hsgHeld = !!HS.arms.R.held && HS.arms.R.held.visible
    S.tap()
    S.update(0.06)
    out.hsgSwing = HS.arms.R.want.push > 0.3 && HS.arms.L.want.push > 0.2
    for (let i = 0; i < 40; i++) S.update(0.02)
    out.hsgBack = HS.arms.R.want.push < 0.05
    // Arm Wrestling: your right hand follows the locked hands as they
    // lean; the left grips the table.
    const A = game.miniGames.open('arm')
    const HA = await ready(A)
    A.pos = -0.8
    for (let i = 0; i < 30; i++) A.update(0.02)
    const losing = HA.arms.R.want.x
    A.pos = 0.8
    for (let i = 0; i < 30; i++) A.update(0.02)
    out.awFollow = HA.arms.R.want.x > losing + 0.1 && HA.arms.R.want.push >= 0.6
    out.awLeft = HA.arms.L.want.x < 0 && HA.arms.L.want.y < -0.3
    // Wobble Tower: a tapped stick -> your hand reaches to it, then holds
    // its end; a pull yanks back; on the bots' turns your hand rests.
    const W = game.miniGames.open('wobble')
    const HW = await ready(W)
    W.update(0.016)
    W.pick({ r: 3, k: 1 })
    W.update(0.02)
    out.wbtReach = HW.arms.R.want.push === 0.4
    for (let i = 0; i < 25; i++) W.update(0.02)
    out.wbtPinch = W.phase === 'pull' && HW.arms.R.want.push === 0.6
    const res = W.pullMe(1)
    W.update(0.02)
    out.wbtYank = (res === 'fall' || W.order[W.turn] !== 'me') && HW.arms.R.want.push === 0
    for (let i = 0; i < 25; i++) W.update(0.02)
    out.wbtRest = res === 'fall' || (W.order[W.turn] !== 'me' && Math.abs(HW.arms.R.want.y - (-0.74)) < 0.01)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// First person, batch 6 (2026-12-12): Marbles (your hand behind the
// shooter, pulled back as you charge), Jacks (your hand reaches for jacks,
// grabbed ones sit in your left hand, then it follows the ball) and
// Spinning Tops (the string's handle in your hand, yanked on a rip).
test('First-person minigames: Marbles, Jacks and Spinning Tops show your hands and move them', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    const ready = async (G) => {
      for (let i = 0; i < 50 && !G.stage?.hands?.ready; i++) await wait(100)
      await wait(150)
      return G.stage?.hands
    }
    // Marbles: on your turn the right hand sits behind the shooter and
    // goes back as the power rises; a flick pushes it in.
    const M = game.miniGames.open('marbles')
    const HM = await ready(M)
    M.start(0)
    M.update(M.lib.READY_S + 0.01)
    out.mbFp = !!M.stage.fp && !!HM?.ready && M.phase === 'aim' && M.turn === 'you'
    M.power = 0
    M.update(0.016)
    const y0 = HM.arms.R.want.y
    M.power = 1
    M.update(0.016)
    out.mbPull = HM.arms.R.want.y < y0 - 0.02 && HM.arms.R.want.push === 0.3
    out.mbLeft = HM.arms.L.want.x < 0 && HM.arms.L.want.push === 0.1
    M.flick(-Math.PI / 2, 0.5)
    M.update(0.02)
    out.mbFlick = M.phase === 'roll' && HM.arms.R.want.push === 0.85
    // Jacks: ready = hand over the ball; a grab reaches; the jack sits
    // over your left hand; with all jacks the hand follows the ball.
    const J = game.miniGames.open('jacks')
    const HJ = await ready(J)
    J.update(0.016)
    out.jkReady = HJ.arms.R.want.push === 0.3
    J.press() // throw
    for (let i = 0; i < 15; i++) J.update(0.02)
    out.jkHover = HJ.arms.R.want.push === 0.2
    J.press() // grab the nearest
    J.update(0.02)
    out.jkReach = HJ.arms.R.want.push === 0.45
    for (let i = 0; i < 20; i++) J.update(0.02)
    const held = J.J.jacks.findIndex((j) => j.at === 'hand')
    const mesh = J.stage.root.children.find((o) => o.userData.pick?.j === held)
    out.jkInHand = held >= 0 && !!mesh && mesh.scale.x < 1 && mesh.position.y > 1
    out.jkFollow = HJ.arms.R.want.push === 0.4
    // Spinning Tops: handle in your right hand; left hand on your top;
    // a rip yanks the right hand back and lets go with the left.
    const T = game.miniGames.open('tops')
    const HT = await ready(T)
    T.update(0.016)
    out.tpHeld = !!HT.arms.R.held && HT.arms.R.held.visible && HT.arms.L.want.push === 0.35
    T.ripMe(1)
    T.update(0.02)
    out.tpYank = HT.arms.R.want.x > 0.8 && HT.arms.L.want.push === 0
    for (let i = 0; i < 25; i++) T.update(0.02)
    T.tops.me.dashAt = -9
    out.tpDash = T.dashMe() === true
    T.update(0.02)
    out.tpPoint = HT.arms.R.want.push === 0.6
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// First person, batch 7 (2026-12-12): Juggling (your hands wait under
// the balls and flick up on a toss), Cotton Candy (your hand holds the
// stick and goes round with it) and Spirograph (your hand holds the pen,
// reaches to a picked gear; your other hand holds the ring down).
test('First-person minigames: Juggling, Cotton Candy and Spirograph show your hands and move them', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    const ready = async (G) => {
      for (let i = 0; i < 50 && !G.stage?.hands?.ready; i++) await wait(100)
      await wait(150)
      return G.stage?.hands
    }
    // Juggling: a toss flicks that side's hand up and in.
    const J = game.miniGames.open('juggle')
    const HJ = await ready(J)
    out.jgFp = !!J.stage.fp && !!HJ?.ready
    for (let i = 0; i < 200 && !J.J.balls.some((b) => J.lib.canToss(b)); i++) J.update(0.02)
    J.update(0.016)
    const b = J.J.balls.find((x) => J.lib.canToss(x))
    const side = b && b.x < J.lib.W / 2 ? 'L' : 'R'
    out.jgWait = !!b && HJ.arms[side].want.push === 0.15
    J.press()
    J.update(0.05)
    out.jgFlick = HJ.arms[side].want.push > 0.3
    out.jgOldHandsHidden = J.stage.root.children.filter((o) => o.geometry?.type === 'SphereGeometry' && o.scale.y === 0.5).every((o) => !o.visible)
    // Cotton Candy: right hand on the stick, follows it round; Spin = push.
    const C = game.miniGames.open('candy')
    const HC = await ready(C)
    C.update(0.016)
    const x0 = HC.arms.R.want.x
    out.ccHold = HC.arms.R.want.push === 0.3 && HC.arms.L.want.push === 0.12
    C.C.ang += Math.PI / 2
    C.update(0.016)
    out.ccFollow = Math.abs(HC.arms.R.want.x - x0) > 0.05
    C.hold(true)
    C.update(0.016)
    out.ccSpin = HC.arms.R.want.push === 0.45
    C.hold(false)
    // Spirograph: right hand on the pen; a pick reaches to that gear.
    const S = game.miniGames.open('spiro')
    const HS = await ready(S)
    S.update(0.016)
    out.syPen = HS.arms.R.want.push === 0.3 && HS.arms.L.want.push === 0.12
    S.hold(true)
    S.update(0.016)
    out.syTurn = HS.arms.R.want.push === 0.4
    S.hold(false)
    const gm = S.stage._picks.find((o) => o.userData.pick?.gear === 0)
    out.syPick = S.pick(gm.userData.pick) === true
    S.update(0.016)
    out.syReach = HS.arms.R.want.push === 0.45 && HS.arms.R.want.x > 0.25
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// First person, batch 8 (2026-12-12): Morse Radio (right hand on the key,
// presses it down; left hand reaches to dot / dash), Harmonica (a hand on
// each end, the note's side squeezes in) and Bottle Flip (right hand on the
// bottle's neck, pulls back while charging, flicks on a flip).
test('First-person minigames: Morse Radio, Harmonica and Bottle Flip show your hands and move them', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    const ready = async (G) => {
      for (let i = 0; i < 50 && !G.stage?.hands?.ready; i++) await wait(100)
      await wait(150)
      return G.stage?.hands
    }
    // Morse: right hand on the key's knob, pushes in while it's down.
    const M = game.miniGames.open('morse')
    const HM = await ready(M)
    out.mrFp = !!M.stage.fp && !!HM?.ready
    M.update(0.016)
    out.mrRest = HM.arms.R.want.push === 0.25 && HM.arms.L.want.push === 0.1
    M.down()
    M.update(0.016)
    out.mrPress = HM.arms.R.want.push === 0.42
    M.up(50)
    const lx = HM.arms.L.want.x
    M.pick('dash')
    M.update(0.016)
    out.mrReach = HM.arms.L.want.push === 0.4 && Math.abs(HM.arms.L.want.x - lx) > 0.01
    M.pick('back')
    M.update(0.016)
    out.mrBack = HM.arms.R.want.push === 0.4
    // Harmonica: both hands on the ends; a high note squeezes the right one.
    const H = game.miniGames.open('harp')
    const HH = await ready(H)
    H.update(0.016)
    out.hrmHold = HH.arms.R.want.push === 0.2 && HH.arms.L.want.push === 0.2 && HH.arms.R.want.x > 0.3 && HH.arms.L.want.x < -0.3
    H.down(9)
    H.update(0.016)
    out.hrmSqueeze = HH.arms.R.want.push > 0.3 && HH.arms.L.want.push === 0.2
    H.upAll()
    // Bottle Flip: right hand on the neck; charging pulls it back; a flip flicks it.
    const F = game.miniGames.open('flip')
    const HF = await ready(F)
    F.update(0.016)
    out.bfNeck = HF.arms.R.want.push === 0.25 && HF.arms.L.want.push === 0.1
    F.down()
    F.held = F.lib.CHARGE_S * 0.9
    F.update(0.016)
    out.bfCharge = HF.arms.R.want.push < 0.15
    F.up()
    F.update(0.016)
    out.bfFlick = HF.arms.R.want.push === 0.55
    out.bfBarLeft = F.stage.root.children.some((o) => o.geometry?.type === 'BoxGeometry' && o.position.x < -3 && o.position.y > 2)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// First person, batch 9 (2026-12-12): Bubble Wrap (left hand on the
// sheet's corner, right hand pokes each popped bubble) and Yo-Yo (the
// string hangs from your left hand; the old blocky hand is hidden; a
// throw flicks the hand).
test('First-person minigames: Bubble Wrap and Yo-Yo show your hands and move them', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    const ready = async (G) => {
      for (let i = 0; i < 50 && !G.stage?.hands?.ready; i++) await wait(100)
      await wait(150)
      return G.stage?.hands
    }
    // Bubble Wrap: right hand waits low, pokes a popped bubble.
    const W = game.miniGames.open('wrap')
    const HW = await ready(W)
    out.bwFp = !!W.stage.fp && !!HW?.ready
    W.update(0.016)
    out.bwRest = HW.arms.R.want.push === 0.1 && HW.arms.L.want.push === 0.15 && HW.arms.L.want.x < 0
    const rx = HW.arms.R.want.x
    W.pop(14)
    W.update(0.016)
    out.bwPoke = HW.arms.R.want.push === 0.45 && Math.abs(HW.arms.R.want.x - rx) > 0.05
    for (let i = 0; i < 30; i++) W.update(0.016)
    out.bwBack = HW.arms.R.want.push === 0.1
    // Yo-Yo: left hand at the string's top; a throw flicks it in.
    const Y = game.miniGames.open('yoyo')
    const HY = await ready(Y)
    out.yyFp = !!Y.stage.fp && !!HY?.ready
    Y.update(0.016)
    out.yyHold = HY.arms.L.want.push === 0.2 && Math.abs(HY.arms.L.want.x) < 0.3 && HY.arms.L.want.y > -0.4 && HY.arms.R.want.push === 0
    out.yyOldHandHidden = Y.stage.root.children.filter((o) => o.geometry?.type === 'BoxGeometry' && o.material?.type === 'MeshStandardMaterial' && !o.visible).length === 3
    Y.lastTap = 0
    Y.press()
    Y.update(0.016)
    out.yyFlick = HY.arms.L.want.push === 0.35
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

test('First-person minigames: Hopscotch, Seesaw, Tire Swing and Ice Runner in your own eyes', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    const out = {}
    const ready = async (G) => {
      for (let i = 0; i < 50 && !G.stage?.hands?.ready; i++) await wait(100)
      await wait(150)
      return G.stage?.hands
    }
    // Hopscotch: the stone in your right hand; out wide while hopping; at
    // the top your head turns round; your eyes hop with you.
    const H = game.miniGames.open('hop')
    const HH = await ready(H)
    H.update(0.016)
    out.hopFp = !!H.stage.fp && !!HH?.ready && !H.me.body
    out.hopStone = !!HH.arms.R.held
    H.S.meter = 0.5 / H.lib.SQUARES
    H.tap()
    for (let i = 0; i < 20; i++) H.update(0.016)
    out.hopTossed = !HH.arms.R.held && HH.arms.R.want.x > 0.85 && HH.arms.L.want.x < -0.85
    for (const n of [2, 3, 4, 5, 6, 7, 8]) {
      H.hop(n)
      H.S.wait = 0
      for (let i = 0; i < 15; i++) H.update(0.016)
    }
    H.phase = 'test' // (no wobbling off while we look)
    for (let i = 0; i < 40; i++) H.update(0.02)
    out.hopTurned = Math.abs(H.head().yaw - Math.PI) < 0.2
    const e = H.eye()
    const top = H.lib.squareAt3(8)
    out.hopEye = Math.hypot(e.x - top.x, e.z - top.z) < 0.1 && e.y > 1.6
    // Seesaw: both hands on the handle; a jump throws them out; your head
    // tips up after a flying doll; a tap ahead of you still jumps.
    const S = game.miniGames.open('seesaw')
    const HS = await ready(S)
    S.update(0.016)
    out.ssFp = !!S.stage.fp && !!HS?.ready && !S.me.body
    out.ssGrip = HS.arms.L.want.push === 0.25 && HS.arms.R.want.push === 0.25 && HS.arms.L.want.y >= -0.62
    const st = S.stage
    const rc = st.canvas.getBoundingClientRect()
    out.ssTapAhead = st.hit(rc.left + rc.width / 2, rc.top + rc.height * 0.3) === 'tap'
    S.tap()
    S.update(0.05)
    out.ssJump = HS.arms.R.want.x > 0.85
    S.phase = 'test'
    Object.assign(S.S.doll, { air: true, h: 12, v: 0 })
    for (let i = 0; i < 60; i++) S.update(0.03)
    out.ssLookUp = S.head().pitch > 0.8
    // Tire Swing: your eyes ride the tire; your head tips with the swing;
    // let go = arms out; a tap ahead still pumps.
    const T = game.miniGames.open('tireswing')
    const HT = await ready(T)
    T.update(0.016)
    out.tsFp = !!T.stage.fp && !!HT?.ready && !T.me.body
    const tst = T.stage
    const trc = tst.canvas.getBoundingClientRect()
    out.tsTapAhead = tst.hit(trc.left + trc.width / 2, trc.top + trc.height * 0.4) === 'tap'
    T.sw.amp = 0.9
    let tipUp = false
    let rode = false
    for (let i = 0; i < 300; i++) {
      T.update(0.01)
      if (T.head().pitch > 0.2) tipUp = true
      if (Math.abs(T.eye().x) > 1) rode = true
    }
    out.tsTip = tipUp && rode
    out.tsHold = HT.arms.L.want.y <= -0.5 && HT.arms.R.want.y <= -0.5
    T.letGo()
    T.update(0.016)
    out.tsLetGo = T.phase === 'fly' && HT.arms.R.want.x > 0.85
    // Ice Runner: eyes follow you; Run arms pump; Race skates the way you look.
    const I = game.miniGames.open('ice')
    const HI = await ready(I)
    out.irFp = !!I.stage.fp?.free && !!HI?.ready && !I.me.body
    I.start()
    for (let i = 0; i < 64; i++) I.update(0.05)
    out.irEye = Math.abs(I.eye().z - I.me.pos.z) < 1e-6 && I.eye().y > 1.6
    const y0 = HI.arms.L.want.y
    I.update(0.15)
    out.irPump = Math.abs(HI.arms.L.want.y - y0) > 0.005
    I.jump()
    I.update(0.05)
    out.irJumpArms = HI.arms.R.want.x === 0.8
    I.setMode('race')
    I.start()
    for (let i = 0; i < 64; i++) I.update(0.05)
    I.stage.yaw = -Math.PI / 2 // look right (+x)
    const x0 = I.me.pos.x
    const z0 = I.me.pos.z
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }))
    for (let i = 0; i < 10; i++) I.update(0.05)
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }))
    out.irLookSkate = I.me.pos.x - x0 > 1 && Math.abs(I.me.pos.z - z0) < 0.3
    I.pushCd = 0
    I.push()
    I.update(0.016)
    out.irPushArms = HI.arms.L.want.push === 0.8
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage')
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// Batch 3 (2026-12-11): Claw Machine, Plinko and Coin Pusher left camp for
// the Minigames tab, in 3D (MiniClaw.js, MiniPlinko.js, MiniPusher.js).
// Same rules as at camp; no coins - stickers, the hat and best scores are
// kept on the device.
test('Minigames prize games: 3D Claw Machine, Plinko and Coin Pusher play and keep progress', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    for (const k of ['gayz-claw-v1', 'gayz-plinko-v1', 'gayz-pusher-v1']) localStorage.removeItem(k)
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.cards = ['claw', 'plinko', 'pusher'].every((id) => !!document.getElementById(`minigame-${id}`))
    out.camp = !game.buildMode?.survival?.camp?.plinko && !game.buildMode?.survival?.camp?.pusher
    const screen = (st, v3) => {
      st._render()
      const v = v3.clone().project(st.camera)
      const rc = st.canvas.getBoundingClientRect()
      return [rc.left + ((v.x + 1) / 2) * rc.width, rc.top + ((1 - v.y) / 2) * rc.height]
    }

    // --- Claw Machine ---
    document.getElementById('minigame-claw').click()
    await wait(100)
    const K = game.miniGames.stage().game
    const KL = K.lib
    out.clawOpen = K.id === 'claw' && !!document.querySelector('#mini-stage canvas')
    K.update(0.016)
    out.clawPile = K.C.prizes.length === 13 && K.C.prizes.every((p) => !!p.mesh?.parent)
    K.wobble = 0
    K.rand = () => 0.5
    out.clawStart = K.tries() === 3 && K.start() && K.tries() === 2 && K.C.phase === 'aim'
    const target = K.C.prizes[2]
    target.kind = 'sticker'
    K.C.x = target.x
    out.clawDrop = K.drop()
    let won = null
    for (let i = 0; i < 600 && !won; i++) won = K.step(0.02)
    const saved = JSON.parse(localStorage.getItem(KL.CLAW_KEY) || '{}')
    out.clawWon = won === target && K.C.phase === 'done' && saved.st?.length === 1 && saved.used === 1
    K.update(0.016)
    out.clawGone = !target.mesh.parent
    K.toggleBook(true)
    out.clawBook = document.querySelectorAll('#mini-stage .mini-sticker.found').length === 1
    document.querySelector('#mini-stage .mini-sticker.found').click()
    out.clawSpray = localStorage.getItem('gayz-spray-v1')?.length === 256
    // A gold capsule is counted (no coins outside a run).
    K.start()
    const gold = K.C.prizes[0]
    gold.kind = 'coins'
    K.C.x = gold.x
    K.drop()
    let won2 = null
    for (let i = 0; i < 600 && K.C.phase !== 'done'; i++) won2 = K.step(0.02) || won2
    out.clawGold = won2 === gold && KL.loadClaw().g === 1
    // An off-centre grab with a bad grip slips on the way up.
    K.rand = () => 0.99
    K.start()
    const p2 = K.C.prizes[0]
    K.C.x = p2.x + 15
    K.drop()
    let won3 = null
    for (let i = 0; i < 600 && K.C.phase !== 'done'; i++) won3 = K.step(0.02) || won3
    out.clawSlip = !won3 && K.C.prizes.includes(p2) && K.tries() === 0
    // Out of prize tries: still playable, just for fun (nothing kept).
    K.rand = () => 0.5
    out.clawFun = K.start() && K.fun && K.tries() === 0
    const p3 = K.C.prizes[1]
    p3.kind = 'sticker'
    K.C.x = p3.x
    K.drop()
    for (let i = 0; i < 600 && K.C.phase !== 'done'; i++) K.step(0.02)
    out.clawFunKept = KL.loadClaw().st.length === 1
    // The pointer over the machine moves the claw.
    K.start()
    const [cx, cy] = screen(K.stage, new (K.stage.camera.position.constructor)(1.5, 4, 0))
    K.steer(cx, cy, 'hover', 1)
    for (let i = 0; i < 40; i++) K.step(0.05)
    out.clawSteer = Math.abs(K.C.x - (150 + 1.5 * 45)) < 6
    out.clawOffTurns = K.steer(2, 2, 'down', 2) === false
    localStorage.setItem(KL.CLAW_KEY, '{"day":5,"used":"x","st":["heart","nope","heart"],"g":-4}')
    const junk = KL.loadClaw()
    out.clawJunk = junk.used === 0 && junk.st.length === 1 && junk.g === 0

    // --- Plinko ---
    const P = game.miniGames.open('plinko')
    const PL = P.lib
    out.oneStage = document.querySelectorAll('#mini-stage').length === 1 && !document.querySelector('#mini-stage .mini-strip')
    let bad = 0
    const hist = new Array(PL.SLOTS).fill(0)
    for (let i = 0; i < 200; i++) {
      const sl = PL.dropChip(PL.CHIP_R + Math.random() * (PL.W - 2 * PL.CHIP_R))
      if (!(sl >= 0 && sl < PL.SLOTS)) bad++
      else hist[sl]++
    }
    out.plkLand = bad === 0 && hist.filter((n) => n > 0).length >= 7
    out.plkClamp = PL.clampAim(-50) === PL.CHIP_R && PL.clampAim(999) === PL.W - PL.CHIP_R
    for (let k = 0; k < PL.CHIPS; k++) {
      P.setAim(150)
      P.drop()
      for (let i = 0; i < 400 && P.phase === 'fall'; i++) P.step(0.02)
      P.update(0)
      P.step(1)
    }
    out.plkDone = P.phase === 'done' && P.used === PL.CHIPS && PL.loadPlinko().best === P.points && PL.loadPlinko().games === 1
    P.again()
    out.plkAgain = P.phase === 'aim' && P.points === 0
    // A click on the board drops a chip there.
    P.update(0)
    const [px, py] = screen(P.stage, new (P.stage.camera.position.constructor)(-1, 6, 0.2))
    P.steer(px, py, 'down', 1)
    P.steer(px, py, 'up', 1)
    out.plkClick = P.phase === 'fall' && Math.abs(P.chip.x - (150 - 45)) < 4
    localStorage.setItem(PL.PLINKO_KEY, '{"best":1e9,"games":"x"}')
    out.plkJunk = PL.loadPlinko().best === PL.MAX_PTS && PL.loadPlinko().games === 0

    // --- Coin Pusher ---
    const C = game.miniGames.open('pusher')
    const CL = C.lib
    out.cpShelf = Math.abs(CL.pusherAt(0) - CL.PUSH_A) < 0.01 && Math.abs(CL.pusherAt(1.2) - CL.PUSH_B) < 0.01
    out.cpBed = C.P.coins.length > 40 && C.P.coins.filter((c) => c.prize).length === 2
    C.update(0.016)
    out.cpMeshes = C.P.coins.every((c) => !!c.mesh?.parent)
    const F = { coins: [{ x: 150, y: CL.EDGE_Y + 2, r: CL.COIN_R, prize: 0 }, { x: 100, y: CL.EDGE_Y + 3, r: CL.PRIZE_R, prize: 1 }], tm: 0, score: 0, won: 0, prizes: 0 }
    out.cpFalls = CL.stepBed(F, 1 / 60).length === 2 && F.score === 1 + CL.PRIZE_PTS
    out.cpDrop = C.setAim(120) && C.drop() === true && C.left === CL.TOKENS - 1
    out.cpGap = C.drop() === false
    for (let i = 0; i < 30; i++) C.update(0.02)
    out.cpLanded = !C.falling.length && C.P.coins.some((c) => Math.abs(c.x - 120) < 30 && c.mesh)
    for (let d = 1; d < CL.TOKENS; d++) {
      C.step(CL.DROP_GAP + 0.01)
      C.drop()
    }
    for (let i = 0; i < 400 && C.phase !== 'done'; i++) C.update(0.05)
    out.cpDone = C.phase === 'done' && C.P.score > 0 && CL.loadPusher().best === Math.min(CL.MAX_SCORE, C.P.score) && CL.loadPusher().games === 1
    C.again()
    out.cpAgain = C.phase === 'play' && C.left === CL.TOKENS && C.P.score === 0
    localStorage.setItem(CL.PUSHER_KEY, '<b>')
    out.cpJunk = CL.loadPusher().best === 0

    // Escape closes; the cards show the progress.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage')
    out.cardLines = /1\/8/.test(document.getElementById('minigame-claw-wins').textContent) && /\d/.test(document.getElementById('minigame-plinko-wins').textContent)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// Batch 4 (2026-12-11): Zombie Cards (MiniCards.js, rules still
// ZombieCards.js), Photo Jigsaw (MiniJigsaw.js) and the Sliding Puzzle
// (MiniSlide.js) left camp for real 3D tables here. No coins: a duel win
// gives a card, the puzzles keep best times / fewest moves.
test('Minigames puzzles & cards: 3D Zombie Cards, Photo Jigsaw and Sliding Puzzle play and keep progress', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    for (const k of ['gayz-cards-v1', 'gayz-photo-jigsaw', 'gayz-slidepuzzle-v1']) localStorage.removeItem(k)
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.cards = document.querySelectorAll('#minigame-puzzle-grid [data-minigame]').length === 3
    out.camp = !game.buildMode?.survival?.camp?.cards && !game.buildMode?.survival?.camp?.jigsaw

    // --- Zombie Cards ---
    document.getElementById('minigame-cards').click()
    await wait(100)
    const C = game.miniGames.stage().game
    const Z = C.lib
    out.zcOpen = C.id === 'cards' && !!document.querySelector('#mini-stage canvas')
    // Home: three bots to tap, a starter deck of 8.
    const picks = () => game.miniGames.stage()._picks.map((o) => o.userData.pick)
    out.zcBots = picks().filter((d) => d?.bot).length >= 3 && Z.loadCards().d.length === Z.DECK_SIZE
    // Fight rules on a set board (fast, tank, leap, boom).
    const d0 = Z.loadCards()
    const D = Z.newDuel(d0.d, 'rookie', () => 0.5)
    D.me.lanes = [Z.unit('hound'), Z.unit('brute'), Z.unit('jumper')]
    D.them.lanes = [Z.unit('crawler'), Z.unit('crawler'), Z.unit('bucket')]
    D.them.hand = []
    const hp = D.them.hp
    Z.fight(D)
    out.zcRules = D.me.lanes[0]?.hp === 2 && !D.them.lanes[0] && D.me.lanes[1]?.hp === 5 && !D.them.lanes[1] && D.them.hp === hp - 2 && D.me.lanes[2]?.hp === 1
    // Deck: full deck refuses more; unowned refused; 7 cards can't duel; Auto fills it.
    C.openDeck()
    out.zcBook = picks().filter((d) => d?.book).length === Z.CARD_IDS.length && picks().filter((d) => d?.deck !== undefined).length === 8
    out.zcDeckFull = C.addToDeck('runner') === false
    C.pick({ deck: 0 })
    out.zcNoUnowned = C.addToDeck('titan') === false && C.data.d.length === 7
    out.zcNeedDeck = C.start('rookie') === false
    C.auto()
    out.zcAuto = Z.loadCards().d.length === 8
    // A duel to the end against each bot, by taps on the 3D cards.
    out.zcDuels = []
    for (const bot of Z.BOT_IDS) {
      C.pick({ bot })
      for (let i = 0; i < 20 && !C.duel.over; i++) {
        for (let k = 0; k < 3; k++) {
          const h = C.duel.me.hand.findIndex((id) => Z.CARDS[id].cost <= C.duel.me.energy)
          const l = C.duel.me.lanes.findIndex((u) => !u)
          if (h < 0 || l < 0) break
          C.pick({ hand: h })
          C.pick({ lane: l })
        }
        C.fight()
        C.update(0.016)
      }
      out.zcDuels.push(!!C.duel.over && C.duel.round <= Z.MAX_ROUNDS)
    }
    out.zcDuels = out.zcDuels.every(Boolean)
    // Take back a fresh card; a dear card can't be picked.
    C.start('rookie')
    C.duel.me.hand = ['shambler', 'titan']
    C.duel.me.energy = 1
    C.tapHand(1)
    out.zcDear = C.sel === -1
    C.tapHand(0)
    C.tapLane(0)
    out.zcPlayed = !!C.duel.me.lanes[0] && C.duel.me.energy === 0
    C.tapLane(0)
    out.zcBack = !C.duel.me.lanes[0] && C.duel.me.energy === 1
    // A win gives a card and counts (no coins).
    C.duel.them.hp = 1
    C.duel.them.lanes = [null, null, null]
    C.duel.them.hand = []
    C.duel.me.lanes = [Z.unit('shambler'), null, null]
    const before = Z.totalOwned(Z.loadCards())
    const wins0 = Z.loadCards().w.rookie || 0
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }))
    const after = Z.loadCards()
    out.zcWin = C.duel.over === 'win' && Z.totalOwned(after) === before + 1 && after.w.rookie === wins0 + 1 && !!C.prize?.card
    // Untrusted save.
    localStorage.setItem(Z.CARD_KEY, JSON.stringify({ c: { titan: 99, nope: 3 }, d: ['titan', 'titan', '<b>'], w: { rookie: 'x' } }))
    const bad = Z.loadCards()
    out.zcClean = bad.c.titan === Z.MAX_COPIES && !bad.c.nope && bad.d.join() === 'titan,titan' && !bad.w.rookie
    localStorage.removeItem(Z.CARD_KEY)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.zcClosed = !document.getElementById('mini-stage') && /\d+\/14/.test(document.getElementById('minigame-cards-wins').textContent)

    // --- Photo Jigsaw ---
    document.getElementById('minigame-jigsaw').click()
    await wait(100)
    const J = game.miniGames.stage().game
    const L = J.lib
    await J.ready
    // The album keeps the newest 6.
    await L.album.clearPhotos()
    const pic = (w, color) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = Math.round(w * 0.6)
      const x = c.getContext('2d')
      x.fillStyle = color
      x.fillRect(0, 0, c.width, c.height)
      return c
    }
    for (let i = 0; i < 8; i++) await L.album.rememberPhoto(pic(200, `hsl(${i * 40}, 70%, 50%)`))
    const kept = await L.album.listPhotos()
    out.jigSix = kept.length === 6
    out.jigRules = L.validSize(2, 8) && !L.validSize(1, 4) && !L.validSize(9, 2) && L.clock(65) === '1:05'
    let fixed = 0
    for (let k = 0; k < 30; k++) fixed += L.shuffleOrder(4).filter((p, i) => p === i).length + L.shuffleOrder(36).filter((p, i) => p === i).length
    out.jigShuffle = fixed === 0
    localStorage.setItem(L.JIG_KEY, '{"best":{"3x3":12,"9x9":3,"4x4":"x"}}')
    out.jigLoad = JSON.stringify(L.loadJig()) === '{"best":{"3x3":12}}'
    localStorage.removeItem(L.JIG_KEY)
    // Reopen so the new photos show as frames: 6 photos + practice, 4 size blocks.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    document.getElementById('minigame-jigsaw').click()
    await wait(100)
    const J2 = game.miniGames.stage().game
    await J2.ready
    const jp = () => game.miniGames.stage()._picks.filter((o) => o.parent).map((o) => o.userData.pick)
    out.jigPick = jp().filter((d) => d?.photo !== undefined).length === 7 && jp().filter((d) => d?.size).length === 4 && !jp().some((d) => d?.more)
    J2.pick({ size: 'custom' })
    out.jigCustom = jp().filter((d) => d?.more).length === 2
    J2.pick({ more: 'rows' })
    J2.pick({ more: 'rows' })
    J2.pick({ more: 'rows' })
    J2.pick({ more: 'rows' }) // 5 -> 6 -> 7 -> 8 -> back to 2
    out.jigWrap = J2.choice.rows === 2 && J2.pickedSize().rows === 2 && J2.pickedSize().cols === 5
    J2.pick({ size: 'medium' })
    J2.pick({ photo: kept[2].id })
    out.jigPicked = J2.choice.photo === kept[2].id
    let now = 1000
    J2.now = () => now
    await J2.start()
    const P = J2.puzzle
    out.jigBoard = J2.phase === 'play' && P.order.length === 16 && P.url === kept[2].url && P.order.every((p, i) => p !== i) && jp().filter((d) => d?.slot !== undefined).length === 16
    // Solve it by tapping pieces.
    J2.pick({ slot: 0 })
    out.jigSel = P.sel === 0
    J2.pick({ slot: 0 })
    for (let i = 0; i < 16; i++) {
      if (P.order[i] === i) continue
      J2.tap(i)
      now += 1500
      J2.tap(P.order.indexOf(i))
      if (P.order[i] === i && !P.end) out.jigLock = out.jigLock !== false && J2.tap(i) === false
    }
    out.jigSolved = !!P.end && L.solved(P.order) && P.result.record && L.loadJig().best['4x4'] === P.result.sec
    J2.setPeek(true)
    out.jigPeek = J2.peek === true
    J2.update(0.016)
    // New puzzle goes back to picking.
    J2.toPick()
    out.jigBackToPick = J2.phase === 'pick' && !J2.puzzle
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.jigCard = /4x4/.test(document.getElementById('minigame-jigsaw-wins').textContent)
    await L.album.clearPhotos()
    localStorage.removeItem(L.JIG_KEY)

    // --- Sliding Puzzle ---
    document.getElementById('minigame-slide').click()
    await wait(100)
    const S = game.miniGames.stage().game
    const SL = S.lib
    out.slOpen = S.id === 'slide' && game.miniGames.stage()._picks.length === 9 && !SL.isSolved(S.P)
    const Q = { tiles: SL.solvedTiles(), moves: 0, done: false }
    out.slRules = SL.gapCell(Q) === 8 && SL.canSlide(Q, 6) && !SL.canSlide(Q, 0) && SL.slide(Q, 6) === 2 && SL.slide(Q, 8) === 2 && Q.done
    let ok = true
    for (let i = 0; i < 30; i++) {
      const X = SL.newPuzzle()
      const tl = X.tiles.filter((x) => x !== SL.GAP)
      let inv = 0
      for (let a = 0; a < tl.length; a++) for (let b = a + 1; b < tl.length; b++) if (tl[a] > tl[b]) inv++
      if (SL.isSolved(X) || inv % 2 !== 0) ok = false
    }
    out.slShuffle = ok
    // One slide from solved: an arrow key solves it, best saved.
    S.P = { tiles: SL.solvedTiles(), moves: 0, done: false }
    SL.slide(S.P, 5)
    S.P.moves = 0
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp', key: 'ArrowUp' }))
    out.slKey = S.P.done && SL.loadSlide().best === 1 && SL.loadSlide().solved === 1
    // A tap on a 3D tile slides it.
    S.again()
    const cell = ['up', 'down', 'left', 'right'].map((d) => SL.cellFor(S.P, d)).find((c) => c >= 0)
    S.pick(S.P.tiles[cell])
    out.slTap = S.P.moves === 1
    for (let i = 0; i < 10; i++) S.update(0.05)
    localStorage.setItem(SL.SLIDE_KEY, '{"best":1e9,"solved":"x"}')
    out.slJunk = SL.loadSlide().best === 9999 && SL.loadSlide().solved === 0
    localStorage.setItem(SL.SLIDE_KEY, '{"best":1,"solved":1}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.slCard = !document.getElementById('mini-stage') && /1/.test(document.getElementById('minigame-slide-wins').textContent)
    localStorage.removeItem(SL.SLIDE_KEY)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// Batch 5 (2026-12-11): Ring Toss, Horseshoes and Hook a Duck leave camp
// for the Minigames tab's Fairground group, in 3D (MiniRingToss.js,
// MiniShoes.js, MiniDuck.js). Same rules, no coins: best / wins kept on the
// device under the old camp keys.
test('Minigames fairground: 3D Ring Toss, Horseshoes and Hook a Duck play and keep progress', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    for (const k of ['gayz-ringtoss-v1', 'gayz-horseshoes-v1', 'gayz-hookduck-v1']) localStorage.removeItem(k)
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.cards = document.querySelectorAll('#minigame-fair-grid [data-minigame]').length === 3
    const camp = game.buildMode?.survival?.camp
    out.camp = !camp?.ringToss && !camp?.shoes && !camp?.duck
    const zero = () => 0

    // --- Ring Toss ---
    document.getElementById('minigame-ringtoss').click()
    await wait(100)
    const T = game.miniGames.stage().game
    const L = T.lib
    out.rtOpen = T.id === 'ringtoss' && !!document.querySelector('#mini-stage canvas')
    const B = L.bottles()
    out.rtBottles = B.length === 9 && B[L.GOLD].pts === L.GOLD_PTS && B[0].pts === 3 && B[8].pts === 1 && L.spreadAt(B[0]) > L.spreadAt(B[8])
    const S0 = L.newToss()
    const a = L.throwRing(S0, B[L.GOLD], zero)
    const b = L.throwRing(S0, B[L.GOLD], zero)
    out.rtRules = a.what === 'ringer' && a.pts === L.GOLD_PTS && b.what === 'taken' && S0.score === L.GOLD_PTS
    // The pointer over the gold bottle aims there (the 3D plane maps back).
    const st = game.miniGames.stage()
    st._render()
    const p = st.camera.position.clone().set((B[L.GOLD].x - 150) / 40, 1.45, (B[L.GOLD].y - 220) / 40 + 1.2).project(st.camera)
    const rect = st.canvas.getBoundingClientRect()
    T.steer(rect.left + ((p.x + 1) / 2) * rect.width, rect.top + ((1 - p.y) / 2) * rect.height, 'hover')
    out.rtAim = Math.hypot(T.aim.x - B[L.GOLD].x, T.aim.y - B[L.GOLD].y) < 2
    const res = T.throw()
    out.rtFlies = !!res && !!T.fly && T.throw() === null
    for (let i = 0; i < 15; i++) T.update(0.05)
    out.rtLanded = !T.fly
    T.T.score = 12
    T.T.left = 1
    T.setAim({ x: 10, y: 300 })
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }))
    for (let i = 0; i < 15; i++) T.update(0.05)
    out.rtDone = T.phase === 'done' && T.result === 'best' && L.loadRingToss().best === 12 && L.loadRingToss().games === 1
    T.throw()
    out.rtAgain = T.phase === 'play' && T.T.left === L.RINGS && T.T.score === 0
    localStorage.setItem(L.RT_KEY, '{"best":1e9,"games":"x","ringers":-4}')
    out.rtJunk = L.loadRingToss().best === 99 && L.loadRingToss().games === 0 && L.loadRingToss().ringers === 0
    localStorage.setItem(L.RT_KEY, '{"best":12}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.rtCard = !document.getElementById('mini-stage') && /12/.test(document.getElementById('minigame-ringtoss-wins').textContent)

    // --- Horseshoes ---
    document.getElementById('minigame-shoes').click()
    await wait(100)
    const H = game.miniGames.stage().game
    const HL = H.lib
    out.hsOpen = H.id === 'shoes'
    out.hsScore = HL.scoreAt(HL.STAKE.x, HL.STAKE.y) === 3 && HL.scoreAt(HL.STAKE.x + 20, HL.STAKE.y) === 1 && HL.scoreAt(HL.STAKE.x + 60, HL.STAKE.y) === 0
    const at = HL.landAt(0, HL.PERFECT)
    out.hsPerfect = Math.abs(at.x - HL.STAKE.x) < 0.01 && Math.abs(at.y - HL.STAKE.y) < 0.01
    // Two taps: lock the aim, then the power - a real tap on the stage counts.
    H.pick('tap')
    out.hsPower = H.phase === 'power'
    H.tap()
    out.hsFly = H.phase === 'fly'
    for (let i = 0; i < 20; i++) H.update(0.05)
    out.hsLanded = H.down.length === 1 && H.down[0].who === 'me' && !!H.down[0].mesh
    // Bots take their turns by themselves.
    H.tossMe(0, HL.PERFECT)
    for (let i = 0; i < 200 && H.order[H.turn] !== 'me'; i++) H.update(0.05)
    out.hsBots = H.order[H.turn] === 'me' && H.inning === 2 && H.down.length === 0
    // The last inning with a big lead: two ringers, the bots can't catch up.
    Object.assign(H, { score: { me: 30, rusty: 0, moss: 0 }, inning: HL.INNINGS, turn: 0, shoe: 0, phase: 'aim' })
    H.tossMe(0, HL.PERFECT)
    H.tossMe(0, HL.PERFECT)
    for (let i = 0; i < 400 && H.phase !== 'done'; i++) H.update(0.05)
    out.hsWin = H.phase === 'done' && H.result === 'win' && HL.loadShoes().wins === 1
    localStorage.setItem(HL.SHOE_KEY, '{"wins":-4,"ringers":"x"}')
    out.hsJunk = HL.loadShoes().wins === 0 && HL.loadShoes().ringers === 0
    localStorage.setItem(HL.SHOE_KEY, '{"wins":7}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.hsCard = /7/.test(document.getElementById('minigame-shoes-wins').textContent)

    // --- Hook a Duck ---
    document.getElementById('minigame-duck').click()
    await wait(100)
    const D = game.miniGames.stage().game
    const DL = D.lib
    out.dkOpen = D.id === 'duck'
    const P = DL.newPond()
    out.dkPrizes = P.ducks.map((d) => d.pts).sort().join() === DL.PRIZES.slice().sort().join()
    // Aim where duck 0 will be when the hook lands: hooked, its number scores.
    D.update(0.05)
    const target = DL.duckPos(D.P, 0, D.t + DL.DIP_S)
    D.setAim(target)
    const pts = D.P.ducks[0].pts
    out.dkDrop = D.drop() === true && D.drop() === false
    for (let i = 0; i < 12; i++) D.update(0.05)
    out.dkHooked = D.P.ducks[0].gone && D.P.score === pts && D.P.left === DL.HOOKS - 1
    // A miss (the island in the middle) splashes.
    D.setAim({ x: 150, y: 170 })
    D.drop()
    for (let i = 0; i < 12; i++) D.update(0.05)
    out.dkSplash = !!D.splash && D.P.score === pts
    D.drop()
    for (let i = 0; i < 12; i++) D.update(0.05)
    out.dkDone = D.phase === 'done' && DL.loadDuck().best === pts && DL.loadDuck().games === 1
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter' }))
    out.dkAgain = D.phase === 'play' && D.P.left === DL.HOOKS && D.P.ducks.every((d) => !d.gone)
    localStorage.setItem(DL.DUCK_KEY, '{"best":1e9,"games":"x","hooked":-4}')
    out.dkJunk = DL.loadDuck().best === 99 && DL.loadDuck().games === 0
    localStorage.setItem(DL.DUCK_KEY, '{"best":8}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.dkCard = /8/.test(document.getElementById('minigame-duck-wins').textContent)
    for (const k of ['gayz-ringtoss-v1', 'gayz-horseshoes-v1', 'gayz-hookduck-v1']) localStorage.removeItem(k)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// Batch 6 (2026-12-11): High Striker, Arm Wrestling and Wobble Tower leave
// camp for the Minigames tab's "Strength & skill" group, in 3D
// (MiniStriker.js, MiniArm.js, MiniWobble.js). Same rules, no coins:
// bells / wins kept on the device under the old camp keys.
test('Minigames strength & skill: 3D High Striker, Arm Wrestling and Wobble Tower play and keep progress', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    const KEYS = ['gayz-highstriker-v1', 'gayz-armwrestle-v1', 'gayz-wobble-v1']
    for (const k of KEYS) localStorage.removeItem(k)
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.cards = document.querySelectorAll('#minigame-skill-grid [data-minigame]').length === 3
    const camp = game.buildMode?.survival?.camp
    out.camp = !camp?.striker && !camp?.arm && !camp?.wobble
    const coins = game.buildMode?.survival?.coins

    // --- High Striker ---
    document.getElementById('minigame-striker').click()
    await wait(100)
    const S = game.miniGames.stage().game
    const SL = S.lib
    out.hsgOpen = S.id === 'striker' && !!document.querySelector('#mini-stage canvas')
    out.hsgRules = SL.powerOf(0.5) === 1 && SL.powerOf(0) === 0 && SL.heightOf(1) === 1 && SL.heightOf(0.5) < 1 &&
      SL.gradeOf(1) === 'hsgBell' && SL.gradeOf(0.1) === 'hsgWimp' && SL.gradeOf(0.9) === 'hsgMighty' &&
      SL.sweepAt(0) === 0 && Math.abs(SL.sweepAt(SL.SWEEP_S / 2) - 1) < 1e-9 && SL.sweepAt(SL.SWEEP_S / 4, 1) > SL.sweepAt(SL.SWEEP_S / 4, 0)
    // A real tap on the stage swings; the puck flies, then comes down.
    S.pick('tap')
    out.hsgFly = S.phase === 'fly' && S.swing === 1
    for (let i = 0; i < 40; i++) S.update(0.05)
    out.hsgBack = S.phase === 'ready'
    // Dead middle rings the bell; an edge is weak.
    const ring = S.swingAt(0.5)
    out.hsgBell = ring.bell === true && SL.loadStriker().rings === 1
    out.hsgWeak = S.swingAt(0.02).bell === false && S.phase === 'done' && S.result === 1
    out.hsgSaved = SL.loadStriker().best === 100
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }))
    out.hsgAgain = S.phase === 'ready' && S.swing === 0
    localStorage.setItem(SL.STRIKER_KEY, '{"best":400,"rings":-3,"day":5}')
    const sj = SL.loadStriker()
    out.hsgJunk = sj.best === 100 && sj.rings === 0 && sj.day === ''
    localStorage.setItem(SL.STRIKER_KEY, '{"rings":6}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.hsgCard = /6/.test(document.getElementById('minigame-striker-wins').textContent)

    // --- Arm Wrestling ---
    document.getElementById('minigame-arm').click()
    await wait(100)
    const A = game.miniGames.stage().game
    const AL = A.lib
    out.awOpen = A.id === 'arm'
    out.awRules = AL.markerAt(0, 1) === 0 && Math.abs(AL.markerAt(1.5, 1) - 0.5) < 1e-9 &&
      AL.judge(0.5, { c: 0.5, w: 0.2 }) === 'perfect' && AL.judge(0.58, { c: 0.5, w: 0.2 }) === 'good' && AL.judge(0.7, { c: 0.5, w: 0.2 }) === 'miss'
    out.awLocked = A.unlocked(0) && !A.unlocked(1) && A.start(2) === false && A.bot.id === 'rotter'
    out.awButtons = document.querySelectorAll('#mini-stage .mini-btn').length === 4
    out.awReady = A.tap() === null
    A.update(AL.READY_S + 0.01)
    A.update(1)
    out.awBotPush = A.phase === 'pull' && A.pos < 0
    const tapAt = (m) => { A.t += 0.2; A.mark = m; return A.tap() }
    let p0 = A.pos
    out.awPerfect = tapAt(A.zone.c) === 'perfect' && Math.abs(A.pos - (p0 + AL.PERFECT_PUSH)) < 1e-9
    p0 = A.pos
    out.awMiss = tapAt(A.zone.c > 0.5 ? 0 : 1) === 'miss' && Math.abs(A.pos - (p0 - AL.MISS_SLAM)) < 1e-9
    for (let i = 0; i < 20 && A.phase === 'pull'; i++) tapAt(A.zone.c)
    out.awWin = A.phase === 'won' && AL.loadArm().beat === 1 && AL.loadArm().wins === 1 && A.unlocked(1)
    // The Rematch / next match: a real tap on the stage starts it again.
    A.pick('tap')
    out.awRestart = A.phase === 'ready'
    A.start(1)
    A.update(AL.READY_S + 0.01)
    for (let i = 0; i < 600 && A.phase === 'pull'; i++) A.update(0.05)
    out.awLose = A.phase === 'lost' && A.pos === -1
    localStorage.setItem(AL.ARM_KEY, JSON.stringify({ beat: 2, wins: 2 }))
    out.awCrusher = A.start(2) === true
    A.update(AL.READY_S + 0.01)
    for (let i = 0; i < 82; i++) A.update(0.05)
    out.awSurge = A.surging === true
    localStorage.setItem(AL.ARM_KEY, '{"beat":99,"wins":-5,"paid":["x","bob"]}')
    const aj = AL.loadArm()
    out.awJunk = aj.beat === 3 && aj.wins === 0 && aj.paid.length === 1
    localStorage.setItem(AL.ARM_KEY, '{"wins":4}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.awCard = /4/.test(document.getElementById('minigame-arm-wins').textContent)

    // --- Wobble Tower ---
    document.getElementById('minigame-wobble').click()
    await wait(100)
    const W = game.miniGames.stage().game
    const WL = W.lib
    out.wbtOpen = W.id === 'wobble'
    out.wbtRules = WL.rowRisk([true, true, true]) === 0 && WL.rowRisk([true, false, false]) === 1 && WL.fallChance(1, 0) === 0 &&
      WL.canPull(WL.newTower(), 0, 0) && !WL.canPull(WL.newTower(), WL.ROWS - 1, 0)
    const T0 = { rows: WL.newTower(), lean: 0 }
    out.wbtPullRule = WL.pullBlock(T0, 0, 1, 1, () => 0.99) === 'ok' && T0.rows.length === WL.ROWS + 1 && WL.pullBlock(T0, 0, 0, 1, () => 0.99) === 'fall'
    // The 3D sticks: one tappable mesh each.
    const stage = game.miniGames.stage()
    const sticks = stage._picks.filter((o) => o.userData.pick && typeof o.userData.pick.r === 'number')
    out.wbtSticks = sticks.length === WL.ROWS * 3
    // A locked top stick can't be picked; a low one can (a real tap on it).
    out.wbtLocked = W.pick({ r: WL.ROWS - 1, k: 0 }) === false && W.phase === 'pick'
    out.wbtPick = W.pick({ r: 0, k: 1 }) === true && W.phase === 'pull' && W.chosen[0] === 0
    W.update(0.02)
    const slid = sticks.find((o) => o.userData.pick.r === 0 && o.userData.pick.k === 1)
    out.wbtSlid = Math.abs(slid.position.x) > 0.3
    const res = W.pullMe(1)
    out.wbtPulled = res === 'ok' || res === 'fall'
    if (W.phase === 'bot') {
      for (let i = 0; i < 100 && W.phase === 'bot'; i++) W.update(0.05)
    }
    out.wbtBots = W.phase === 'pick' || W.phase === 'done'
    out.wbtRedrawn = stage._picks.filter((o) => o.userData.pick && typeof o.userData.pick.r === 'number' && o.parent).length >= WL.ROWS * 3 - 3
    // A bot topples it -> you win.
    W.again()
    const v0 = WL.loadWobble()
    Object.assign(W, { turn: 1, phase: 'bot', chosen: [0, 0], botT: 0 })
    W.tower.rows[0] = [true, false, true]
    W.update(0.05)
    let v = WL.loadWobble()
    out.wbtWin = W.phase === 'done' && W.result === 'win' && v.wins === v0.wins + 1 && v.games === v0.games + 1
    for (let i = 0; i < 20; i++) W.update(0.05)
    // You topple it -> you lose.
    W.again()
    W.tower.rows[0] = [true, false, true]
    W.pickMe(0, 0)
    out.wbtLose = W.pullMe(1) === 'fall' && W.result === 'lose'
    v = WL.loadWobble()
    out.wbtSaved = v.games === v0.games + 2 && v.best >= 1
    localStorage.setItem(WL.WOBBLE_KEY, '{"wins":-4,"games":"x","best":1e9}')
    const wj = WL.loadWobble()
    out.wbtJunk = wj.wins === 0 && wj.games === 0 && wj.best === 999
    localStorage.setItem(WL.WOBBLE_KEY, '{"wins":9}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.wbtCard = /9/.test(document.getElementById('minigame-wobble-wins').textContent)
    out.noCoins = game.buildMode?.survival?.coins === coins
    for (const k of KEYS) localStorage.removeItem(k)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// Batch 7 (2026-12-11): Marbles, Jacks and Spinning Tops left camp for the
// Minigames tab, in 3D (MiniMarbles.js, MiniJacks.js, MiniTops.js). Same
// rules, no coins, old keys kept.
test('Minigames playground classics: 3D Marbles, Jacks and Spinning Tops play and keep progress', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    const KEYS = ['gayz-marbles-v1', 'gayz-jacks-v1', 'gayz-tops-v1']
    for (const k of KEYS) localStorage.removeItem(k)
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.cards = document.querySelectorAll('#minigame-toy-grid [data-minigame]').length === 5
    const camp = game.buildMode?.survival?.camp
    out.camp = !camp?.marbles && !camp?.jacks && !camp?.tops
    const coins = game.buildMode?.survival?.coins

    // --- Marbles ---
    document.getElementById('minigame-marbles').click()
    await wait(100)
    const M = game.miniGames.stage().game
    const L = M.lib
    out.mbOpen = M.id === 'marbles' && !!document.querySelector('#mini-stage canvas')
    // Rules: 13 in the ring, a hit passes speed on, a marble past the line is out.
    const ms = L.setupMarbles()
    out.mbSetup = ms.length === L.MARBLES && ms.every((m) => L.inRing(m))
    const a = { x: 100, y: 100, vx: 200, vy: 0, r: 7, m: 1 }
    const b = { x: 113, y: 100, vx: 0, vy: 0, r: 7, m: 1 }
    out.mbHit = L.collide(a, b) && b.vx > 150 && a.vx < 50
    const lone = [{ x: L.CX + L.RING_R - 2, y: L.CY, vx: 200, vy: 0, r: 7, m: 1, out: false }]
    let gone = 0
    for (let i = 0; i < 60; i++) gone += L.stepBalls(lone, 1 / 60).gone
    out.mbOutLine = gone === 1 && lone[0].out
    let found = 0
    for (let i = 0; i < 5; i++) if (L.botPlan(L.setupMarbles(), L.BOTS[2]).out > 0) found++
    out.mbBotPlan = found >= 3
    out.mbLocked = M.unlocked(0) && !M.unlocked(1) && M.start(2) === false && M.bot.id === 'lou'
    out.mbButtons = document.querySelectorAll('#mini-stage .mini-btn').length === 3
    M.update(L.READY_S + 0.01)
    out.mbAim = M.phase === 'aim' && M.turn === 'you' && !!M.shooter
    // The 3D marbles: one mesh each, on the mat where the rules say.
    const stage = game.miniGames.stage()
    const spheres = stage.root.children.filter((o) => o.isMesh && o.geometry?.type === 'SphereGeometry')
    out.mbMeshes = spheres.length === L.MARBLES + 1
    // A real press on the shooter, a drag back and a let-go flicks it.
    stage._render()
    const scr = (px) => {
      const p = L.to3(px.x, px.y)
      const v = new spheres[0].position.constructor(p.x, 0.12 + L.MARBLE_R * L.PX, p.z).project(stage.camera)
      const rect = stage.canvas.getBoundingClientRect()
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    }
    const s0 = scr(M.shooter)
    out.mbGrab = M.steer(s0.x, s0.y, 'down') === true && M.pulling
    const back = scr({ x: M.shooter.x, y: M.shooter.y + 60 })
    M.steer(back.x, back.y, 'move')
    out.mbPower = M.power > 0.4 && Math.abs(M.aim + Math.PI / 2) < 0.15
    M.steer(back.x, back.y, 'up')
    out.mbFlick = M.phase === 'roll'
    const roll = () => { for (let i = 0; i < 400 && M.phase === 'roll'; i++) M.update(0.02) }
    roll()
    out.mbRolled = M.phase === 'aim' || M.phase === 'won' || M.phase === 'lost'
    // A press far off the shooter and the line turns the view instead.
    M.start(0)
    M.update(L.READY_S + 0.01)
    const mid = scr({ x: L.CX, y: L.CY })
    out.mbTurnView = M.steer(mid.x, mid.y, 'down') === false
    // A dud passes the turn to the bot, which plays it out.
    out.mbWeak = M.flick(Math.PI, 0.01) === false
    M.flick(0, 0.3)
    roll()
    out.mbPassed = M.turn === 'bot' && M.score.you === 0
    for (let i = 0; i < 3000 && M.turn === 'bot' && M.phase !== 'lost'; i++) M.update(0.05)
    out.mbBotPlays = M.phase === 'lost' || M.turn === 'you'
    // Win: every flick of yours is a sure one.
    const sure = () => {
      const m = M.marbles.find((x) => !x.out)
      m.x = L.CX; m.y = L.CY - L.RING_R + 9; m.vx = 0; m.vy = 0
      M.place(Math.PI / 2)
      M.shooter.x = L.CX; M.shooter.y = m.y + 30
      M.flick(-Math.PI / 2, 0.9)
      roll()
    }
    M.start(0)
    M.update(L.READY_S + 0.01)
    sure()
    out.mbAgain = M.score.you === 1 && M.turn === 'you' && M.phase === 'aim'
    for (let k = 0; k < 20 && M.phase === 'aim' && M.turn === 'you'; k++) sure()
    const v = L.loadMarbles()
    out.mbWin = M.phase === 'won' && M.score.you === L.WIN_AT && v.beat === 1 && v.wins === 1 && M.unlocked(1)
    out.mbRematch = document.querySelectorAll('#mini-stage .mini-btn').length === 4
    M.pick('tap')
    out.mbRestart = M.phase === 'ready'
    localStorage.setItem(L.MARBLES_KEY, '{"beat":99,"wins":-5,"paid":["x","pip"]}')
    const c = L.loadMarbles()
    out.mbJunk = c.beat === 3 && c.wins === 0 && c.paid.length === 1
    localStorage.setItem(L.MARBLES_KEY, '{"wins":5}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.mbCard = /5/.test(document.getElementById('minigame-marbles-wins').textContent)

    // --- Jacks ---
    document.getElementById('minigame-jacks').click()
    await wait(100)
    const J0 = game.miniGames.stage().game
    const JL = J0.lib
    out.jkOpen = J0.id === 'jacks'
    out.jkBall = JL.ballAt(JL.T1 / 2).h > 50 && JL.ballAt(JL.T1 + 0.01).bounces === 1 && JL.ballAt(JL.T1 + JL.T2 + 0.01).bounces === 2
    const K = JL.newJacks()
    out.jkThrow = JL.bounce(K) === true && K.need === 1 && JL.bounce(K) === false
    out.jkGrab = JL.grab(K) !== null && K.grabbed === 1 && JL.grab(K) === null
    K.busy = 0
    out.jkEarly = JL.catchBall(K) === 'early'
    K.busy = 0
    for (let i = 0; i < 200 && JL.ballAt(K.tau).bounces < 1; i++) JL.stepJacks(K, 0.02)
    out.jkCaught = JL.catchBall(K) === 'ok' && K.picked === 1
    let quick = 0
    let sloppy = 0
    for (let i = 0; i < 60; i++) {
      if (JL.simGame(0.2, 0.05).won) quick++
      if (JL.simGame(0.2, 0.3).won) sloppy++
    }
    out.jkFair = quick > 30 && sloppy < quick
    // The 3D rug: six tappable jacks and a tappable ball.
    const js = game.miniGames.stage()
    out.jkMeshes = js._picks.filter((o) => typeof o.userData.pick?.j === 'number').length === JL.JACKS && js._picks.some((o) => o.userData.pick === 'ball')
    // Taps: the rug throws, a jack grabs, the ball (after a bounce) catches.
    out.jkTapThrow = J0.pick('pad') === true && J0.J.phase === 'air'
    out.jkTapGrab = J0.pick({ j: 0 }) === true && J0.J.grabbed === 1 && J0.J.jacks[0].at === 'hand'
    J0.update(0.05)
    J0.J.busy = 0
    out.jkTooSoon = J0.pick('ball') === true && J0.pop?.text.length > 0 && J0.J.phase === 'air'
    J0.J.busy = 0
    J0.J.tau = JL.T1 + 0.1
    out.jkTapCatch = J0.pick('ball') === true && J0.J.phase === 'ready' && J0.J.picked === 1
    // Win: on sixies with one jack left.
    J0.J.level = JL.LEVELS
    J0.J.jacks.forEach((j, i) => { j.at = i > 1 ? 'done' : 'mat' })
    J0.J.jacks[0].at = 'done'
    J0.press()
    J0.J.busy = 0
    J0.press()
    J0.J.busy = 0
    J0.J.tau = JL.T1 + 0.1
    J0.press()
    let jv = JL.loadJacks()
    out.jkWin = J0.phase === 'done' && J0.result === 'win' && jv.best === JL.LEVELS && jv.games === 1
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }))
    out.jkAgain = J0.phase === 'play' && J0.J.level === 1 && J0.J.lives === JL.LIVES
    J0.J.lives = 1
    J0.press()
    for (let i = 0; i < 300 && J0.phase === 'play'; i++) J0.update(0.02)
    jv = JL.loadJacks()
    out.jkLose = J0.result === 'lose' && jv.games === 2 && jv.best === JL.LEVELS
    localStorage.setItem(JL.JACKS_KEY, '{"best":1e9,"paid":99,"day":5,"games":"x"}')
    const jc = JL.loadJacks()
    out.jkJunk = jc.best === JL.LEVELS && jc.day === '' && jc.games === 0
    localStorage.setItem(JL.JACKS_KEY, '{"best":4}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.jkCard = /4\/6/.test(document.getElementById('minigame-jacks-wins').textContent)

    // --- Spinning Tops ---
    document.getElementById('minigame-tops').click()
    await wait(100)
    const T = game.miniGames.stage().game
    const TL = T.lib
    out.tpOpen = T.id === 'tops'
    out.tpRules = TL.sweepAt(0) === 0 && TL.powerOf(0.5) === 1 && TL.powerOf(0) === 0 && TL.spinFor(1) === TL.SPIN_MAX && TL.bumpLoss(90, 30) < TL.bumpLoss(30, 90)
    // Fairness: a perfect pull vs the bots, no dashing, wins some, not all.
    let wins = 0
    const N = 200
    for (let i = 0; i < N; i++) {
      const mk = (id, an, spin) => ({ id, x: TL.DISH.x + Math.cos(an) * 84, y: TL.DISH.y + Math.sin(an) * 84, vx: -Math.sin(an) * 60, vy: Math.cos(an) * 60, spin, ang: 0, out: false, dashAt: -9 })
      const tops = [mk('me', 1.57, TL.spinFor(1)), mk('a', 3.66, TL.spinFor(TL.botPower(0.3 + Math.random() * 0.6))), mk('b', 5.76, TL.spinFor(TL.botPower(0.3 + Math.random() * 0.6)))]
      let left = 3
      const order = []
      for (let k = 0; k < 2400 && left > 1; k++) for (const id of TL.stepBattle(tops, 0.025)) { order.push(id); left-- }
      const live = tops.filter((p) => !p.out)
      if ((live.length ? live.reduce((x, y) => (y.spin > x.spin ? y : x)).id : order[order.length - 1]) === 'me') wins++
    }
    out.tpFair = wins / N > 0.2 && wins / N < 0.95
    // A real tap on the dish pulls the string; the bar goes away.
    const ts = game.miniGames.stage()
    out.tpPad = ts._picks.some((o) => o.userData.pick === 'pad')
    T.sweep0 = T.t - TL.SWEEP_S / 4 // the marker in the middle
    out.tpRip = T.pick('pad') === true && T.phase === 'spin' && T.tops.me.spin > TL.SPIN_MAX - 1
    out.tpDash = T.dashMe() === true && T.dashMe() === false
    T.update(0.05)
    for (const bb of TL.BOT_IDS) T.tops[bb].spin = TL.FALL_AT + 0.05
    for (let i = 0; i < 20 && T.phase !== 'done'; i++) T.update(0.05)
    let tv = TL.loadTops()
    out.tpWin = T.phase === 'done' && T.result === 'win' && tv.wins === 1 && tv.games === 1
    T.pick('pad')
    out.tpAgain = T.phase === 'rip'
    T.ripMe(0)
    T.tops.me.spin = TL.FALL_AT + 0.05
    for (let i = 0; i < 3000 && T.phase !== 'done'; i++) T.update(0.05)
    tv = TL.loadTops()
    out.tpLose = T.result === 'lose' && TL.BOT_IDS.includes(T.winner) && tv.wins === 1 && tv.games === 2
    localStorage.setItem(TL.TOPS_KEY, '{"wins":-4,"paid":99,"day":5,"games":"x"}')
    const tc = TL.loadTops()
    out.tpJunk = tc.wins === 0 && tc.day === '' && tc.games === 0
    localStorage.setItem(TL.TOPS_KEY, '{"wins":7}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.tpCard = /7/.test(document.getElementById('minigame-tops-wins').textContent)
    out.noCoins = game.buildMode?.survival?.coins === coins
    for (const k of KEYS) localStorage.removeItem(k)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// Batch 8 (2026-12-12): Juggling, Hopscotch and Cotton Candy left camp for
// the Minigames tab's Park games group (MiniJuggle.js, MiniHop.js,
// MiniCandy.js). Same rules, no coins, old keys kept.
test('Minigames park games: 3D Juggling, Hopscotch and Cotton Candy play and keep progress', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    const KEYS = ['gayz-juggle-v1', 'gayz-hopscotch-v1', 'gayz-cottoncandy-v1']
    for (const k of KEYS) localStorage.removeItem(k)
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.cards = document.querySelectorAll('#minigame-park-grid [data-minigame]').length === 3
    const camp = game.buildMode?.survival?.camp
    out.camp = !camp?.juggle && !camp?.hopscotch && !camp?.candy
    const coins = game.buildMode?.survival?.coins

    // --- Juggling ---
    document.getElementById('minigame-juggle').click()
    await wait(100)
    const J0 = game.miniGames.stage().game
    const L = J0.lib
    out.jgOpen = J0.id === 'juggle' && !!document.querySelector('#mini-stage canvas')
    const J = L.newJuggle()
    out.jgStart = J.balls.length === L.START_BALLS && J.lives === L.LIVES
    out.jgNoEarly = L.tossLowest(J) === null && J.fumble > 0
    J.fumble = 0
    for (let i = 0; i < 60 && !J.balls.some((b) => L.canToss(b)); i++) L.stepJuggle(J, 0.05)
    const low = J.balls.find((b) => L.canToss(b))
    out.jgTap = !!low && L.tossAt(J, low.x + 5, low.y) === low && low.vy < 0 && J.score === 1
    const K = L.newJuggle()
    for (let i = 0; i < L.ADD_EVERY * 10; i++) L.toss(K, K.balls[0])
    out.jgMore = K.balls.length === L.MAX_BALLS
    let good = 0
    let sloppy = 0
    for (let i = 0; i < 60; i++) {
      if (L.simGame(60, 0.05) >= L.GOOD_SCORE) good++
      if (L.simGame(60, 0.3) >= L.GOOD_SCORE) sloppy++
    }
    out.jgFair = good > 15 && good < 60 && sloppy < good
    // 3D: px <-> the upright plane round-trip; a press on a tossable ball tosses it.
    const q = L.toPx(L.to3(120, 300).x, L.to3(120, 300).y)
    out.jgPlane = Math.abs(q.x - 120) < 0.01 && Math.abs(q.y - 300) < 0.01
    for (let i = 0; i < 200 && !J0.J.balls.some((b) => L.canToss(b)); i++) J0.update(0.02)
    const bi = J0.J.balls.findIndex((b) => L.canToss(b))
    const st = game.miniGames.stage()
    st.begin() // past "Tap to start"
    out.jgMeshes = st._picks.filter((o) => typeof o.userData.pick?.b === 'number').length >= L.START_BALLS
    out.jgPick = bi >= 0 && J0.pick({ b: bi }) === true && J0.J.score === 1
    for (let i = 0; i < 200 && !J0.J.balls.some((b) => L.canToss(b)); i++) J0.update(0.02)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }))
    out.jgKey = J0.J.score === 2
    // A good game: kept as best, "great juggling".
    J0.J.score = L.GOOD_SCORE
    J0.J.lives = 1
    for (let i = 0; i < 2000 && J0.phase === 'play'; i++) J0.update(0.02)
    let jv = L.loadJuggle()
    out.jgWin = J0.result === 'win' && jv.best >= L.GOOD_SCORE && jv.games === 1
    J0.press()
    out.jgAgain = J0.phase === 'play' && J0.J.score === 0
    J0.J.lives = 1
    for (let i = 0; i < 2000 && J0.phase === 'play'; i++) J0.update(0.02)
    jv = L.loadJuggle()
    out.jgLose = J0.result === 'lose' && jv.games === 2 && jv.best >= L.GOOD_SCORE
    localStorage.setItem(L.JUGGLE_KEY, '{"best":1e9,"day":5,"games":"x"}')
    const jc = L.loadJuggle()
    out.jgJunk = jc.best === 9999 && jc.day === '' && jc.games === 0
    localStorage.setItem(L.JUGGLE_KEY, '{"best":42}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.jgCard = !document.getElementById('mini-stage') && /42/.test(document.getElementById('minigame-juggle-wins').textContent)

    // --- Hopscotch ---
    document.getElementById('minigame-hop').click()
    await wait(100)
    const H = game.miniGames.stage().game
    const HL = H.lib
    out.hopOpen = H.id === 'hop' && !!H.me
    const at = (n) => (n - 0.5) / HL.SQUARES // the marker spot for square n
    out.hopLand = HL.landOf(at(1)) === 1 && HL.landOf(at(8)) === 8 && HL.landOf(0.01) === 0 && HL.landOf(0.995) === 0
    out.hopPath = JSON.stringify(HL.pathFor(3)) === JSON.stringify([1, 2, 4, 5, 6, 7, 8, 7, 6, 5, 4, 2, 1])
    const S = HL.newHop()
    out.hopMissToss = HL.toss(S, at(2)).ok === false && S.lives === HL.LIVES - 1
    out.hopGoodToss = HL.toss(S, at(1)).ok === true && S.phase === 'hop' && HL.nextSquare(S) === 2
    out.hopStone = HL.hop(S, 1) === 'stone' && S.phase === 'toss'
    const T = HL.newHop()
    HL.toss(T, at(1))
    HL.hop(T, 2)
    out.hopSlow = HL.stepHop(T, HL.HOP_S + 0.1) === 'slow' && T.lives === HL.LIVES - 1
    // 3D: 8 tappable squares; a tap tosses, square taps hop and move you.
    const hs = game.miniGames.stage()
    out.hopTiles = hs._picks.filter((o) => typeof o.userData.pick?.sq === 'number').length === HL.SQUARES
    H.S.meter = at(1)
    out.hopTapToss = H.pick('pad') === true && H.S.phase === 'hop' && H.S.stone === 1
    out.hopTapHop = H.pick({ sq: 2 }) === true && H.S.at === 2
    for (let i = 0; i < 20; i++) H.update(0.02)
    const p2 = HL.squareAt3(2)
    out.hopMoved = Math.hypot(H.me.pos.x - p2.x, H.me.pos.z - p2.z) < 0.05
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit3', key: '3' }))
    out.hopKey = H.S.at === 3
    // A win: on the last square, hop out and back.
    H.S = HL.newHop()
    H.S.target = HL.SQUARES
    HL.toss(H.S, at(HL.SQUARES))
    let res = null
    for (const n of [...H.S.path]) res = H.hop(n)
    let hv = HL.loadHop()
    out.hopWin = res === 'win' && H.result === 'win' && hv.best === HL.SQUARES && hv.wins === 1
    H.pick('pad')
    out.hopAgain = H.phase === 'play' && H.S.target === 1
    H.S.lives = 1
    H.S.meter = at(5)
    H.tap()
    hv = HL.loadHop()
    out.hopLose = H.result === 'lose' && hv.wins === 1 && hv.best === HL.SQUARES
    localStorage.setItem(HL.HOP_KEY, '{"best":99,"wins":-3,"day":5}')
    const hc = HL.loadHop()
    out.hopJunk = hc.best === HL.SQUARES && hc.wins === 0 && hc.day === ''
    localStorage.setItem(HL.HOP_KEY, '{"best":5}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.hopCard = /5\/8/.test(document.getElementById('minigame-hop-wins').textContent)

    // --- Cotton Candy ---
    document.getElementById('minigame-candy').click()
    await wait(100)
    const C0 = game.miniGames.stage().game
    const CL = C0.lib
    out.ccOpen = C0.id === 'candy'
    out.ccGain = CL.gainAt(0.5) === 0 && CL.gainAt((CL.SWEET_LO + CL.SWEET_HI) / 2) === CL.GAIN && CL.gainAt(CL.FLY_W + 1) === 0
    const D = CL.newCandy()
    for (let i = 0; i < 10; i++) CL.dragBy(D, 0.15, 1 / 30)
    out.ccDrag = CL.zoneOf(D.w) === 'good'
    const F = CL.newCandy()
    F.fluff = 20
    F.w = CL.FLY_W + 2
    F.held = true
    out.ccFly = CL.stepCandy(F, 0.2) === 'fly' && F.fluff < 20
    out.ccFair = CL.gramsOf(CL.simCandy(4.5, 0.5)) >= CL.GOAL && CL.gramsOf(CL.simCandy(1, 0.3)) < CL.GOAL
    // The Spin button is a hold-down button; Space holds too.
    const spin = document.querySelector('#mini-stage .mini-btn.hold')
    spin.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    out.ccHold = C0.C.held === true
    spin.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
    out.ccLetGo = C0.C.held === false
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }))
    for (let i = 0; i < 20; i++) C0.update(0.05)
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ' }))
    out.ccSpins = C0.C.w > 3 && C0.C.held === false
    // A good cone.
    C0.C.fluff = 40
    C0.C.w = 0
    C0.C.left = 0.05
    C0.update(0.1)
    let cv = CL.loadCandy()
    out.ccWin = C0.result === 'win' && cv.best === 40 && cv.games === 1
    out.ccAgainBtn = !document.querySelector('#mini-stage .mini-btn.hold')
    C0.hold(true)
    out.ccAgain = C0.phase === 'play' && C0.C.fluff === 0
    C0.hold(false)
    C0.C.left = 0.05
    C0.update(0.1)
    cv = CL.loadCandy()
    out.ccLose = C0.result === 'lose' && cv.games === 2 && cv.best === 40
    localStorage.setItem(CL.CANDY_KEY, '{"best":1e9,"day":5,"games":"x"}')
    const cc = CL.loadCandy()
    out.ccJunk = cc.best === 999 && cc.day === '' && cc.games === 0
    localStorage.setItem(CL.CANDY_KEY, '{"best":33}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.ccCard = /33/.test(document.getElementById('minigame-candy-wins').textContent)
    out.noCoins = game.buildMode?.survival?.coins === coins
    for (const k of KEYS) localStorage.removeItem(k)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// Batch 9 (2026-12-12): Spirograph, Morse Radio and Harmonica left camp /
// the Shop for the Minigames tab's Art & sounds group (MiniSpiro.js,
// MiniMorse.js, MiniHarp.js). Same rules, no coins, old keys kept.
test('Minigames art & sounds: 3D Spirograph, Morse Radio and Harmonica play and keep progress', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    const KEYS = ['gayz-spirograph-v1', 'gayz-morse-v1', 'gayz-harmonica-v1']
    for (const k of KEYS) localStorage.removeItem(k)
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.cards = document.querySelectorAll('#minigame-artsound-grid [data-minigame]').length === 4
    const camp = game.buildMode?.survival?.camp
    out.camp = !camp?.spiro && !camp?.morse
    const stage = () => game.miniGames.stage()
    const key = (code, k, down = true) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: k }))

    // --- Spirograph ---
    document.getElementById('minigame-spiro').click()
    await wait(100)
    const G = stage().game
    const L = G.lib
    out.syOpen = G.id === 'spiro' && !!document.querySelector('#mini-stage canvas')
    // The maths: loops, the pen comes back to its start.
    out.syLoops = L.loopsOf(24) === 1 && L.loopsOf(42) === 7 && L.loopsOf(60) === 5
    const p0 = L.penAt(42, 0.55, 0)
    const p1 = L.penAt(42, 0.55, L.endOf(42))
    out.syCloses = Math.hypot(p0.x - p1.x, p0.y - p1.y) < 0.01
    const S = L.newSpiro(24)
    S.held = true
    let what = null
    for (let i = 0; i < 30 * 5 && !what; i++) what = L.stepSpiro(S, 1 / 30)
    out.syTurns = what === 'done' && L.isDone(L.cur(S)) && S.w <= L.MAX_W
    S.held = false
    L.stepSpiro(S, 0.1)
    out.syLetGo = S.w === 0
    out.syLayer = L.setPen(S, { g: 60 }) && S.layers.length === 2 && L.cur(S).g === 60 && L.cur(S).a === 0
    out.sySwap = L.setPen(S, { c: '#00FF00' }) && S.layers.length === 2 && L.cur(S).c === '#00ff00'
    for (let i = 0; i < 20; i++) { L.turnBy(S, 0.5); L.setPen(S, { h: 0.3 + (i % 5) / 10 }) }
    out.syFull = S.layers.length === L.MAX_LAYERS
    out.syClamp = L.cleanGear(5) === L.GEAR_MIN && L.cleanGear(500) === L.GEAR_MAX && L.cleanGear('x') === L.GEARS[3] && L.cleanHole(2) === L.HOLE_MAX && L.cleanColor('red') === L.COLORS[0]
    // 3D: pickers on the table - every preset + its Custom one.
    const st = stage()
    const picks = (k) => st._picks.filter((o) => typeof o.userData.pick?.[k] === 'number').length
    out.syPickers = picks('gear') === L.GEARS.length + 1 && picks('hole') === L.HOLES.length + 1 && picks('color') === L.COLORS.length + 1
    out.syGear = G.pick({ gear: 0 }) === true && L.cur(G.S).g === L.GEARS[0] && G.gi === 0
    for (let i = 0; i < 5; i++) G.pick({ custom: 'g', dir: 1 })
    out.syCustomGear = G.gi === L.GEARS.length && L.cur(G.S).g === 55
    G.pick({ custom: 'h', dir: -1 })
    out.syCustomHole = G.hi === L.HOLES.length && Math.abs(L.cur(G.S).h - 0.45) < 1e-9
    G.setCustomColor('#12AB34')
    out.syCustomColor = G.ci === L.COLORS.length && L.cur(G.S).c === '#12ab34'
    out.syColorIn = !!document.querySelector('#mini-stage .mini-color-in')
    G.pick({ gear: 0 })
    G.pick({ hole: 1 })
    G.pick({ color: 1 })
    out.syPresetBack = L.cur(G.S).g === L.GEARS[0] && L.cur(G.S).h === L.HOLES[1] && L.cur(G.S).c === L.COLORS[1]
    // Space holds Turn; the gear rolls round on screen.
    key('Space', ' ')
    out.sySpace = G.S.held === true
    for (let i = 0; i < 10; i++) G.update(0.05)
    key('Space', ' ', false)
    out.syRolled = G.S.held === false && L.cur(G.S).a > 0
    // Finish a pattern: counted (no coins).
    const coins = game.buildMode?.survival?.coins
    G.turn(L.endOf(L.GEARS[0]) + 1)
    out.syDone = L.loadSpiro().made === 1 && G.made === 1 && game.buildMode?.survival?.coins === coins
    out.syKeep = G.keep() === true && L.loadSpiro().kept.length === 1 && L.loadSpiro().kept[0].g === L.GEARS[0]
    G.clear()
    out.syClear = G.S.layers.length === 1 && L.cur(G.S).a === 0
    localStorage.setItem(L.SPIRO_KEY, '{"made":1e9,"kept":[{"g":5,"h":9,"c":"<b>","a":1}],"day":3}')
    const sj = L.loadSpiro()
    out.syJunk = sj.made === 99999 && sj.kept[0].g === L.GEAR_MIN && sj.kept[0].c === L.COLORS[0] && sj.day === ''
    localStorage.setItem(L.SPIRO_KEY, JSON.stringify({ made: 7, kept: [{ g: 50, h: 0.5, c: '#123456', a: 3 }] }))
    key('Escape', 'Escape')
    out.syCard = !document.getElementById('mini-stage') && /7/.test(document.getElementById('minigame-spiro-wins').textContent)
    // Opening again starts from the kept drawing, its Custom gear picked.
    document.getElementById('minigame-spiro').click()
    await wait(100)
    const G2 = stage().game
    out.syReopen = G2.S.layers.length === 2 && G2.S.layers[0].g === 50 && G2.gi === L.GEARS.length && G2.customG === 50 && G2.ci === L.COLORS.length
    key('Escape', 'Escape')

    // --- Morse Radio ---
    document.getElementById('minigame-morse').click()
    await wait(100)
    const M = stage().game
    const ML = M.lib
    out.mrOpen = M.id === 'morse'
    out.mrTable = Object.keys(ML.MORSE).length === 26 && new Set(Object.values(ML.MORSE)).size === 26 && ML.letterOf('...') === 'S' && ML.letterOf('......') === '?'
    out.mrSteady = ML.wordOf('2026-12-7') === ML.wordOf('2026-12-7') && ML.WORDS.includes(ML.wordOf()) && ML.WORDS.every((w) => /^[A-Z]+$/.test(w))
    out.mrDays = new Set(Array.from({ length: 30 }, (_, i) => ML.wordOf(`2026-1-${i + 1}`))).size > 5
    const ms = stage()
    out.mrPickables = ['key', 'dot', 'dash', 'back'].every((d) => ms._picks.some((o) => o.userData.pick === d))
    // Short and long presses on the key = dot and dash; Next letter ends it.
    M.down()
    M.up(80)
    M.down()
    M.up(ML.DASH_MS + 50)
    out.mrCur = M.cur
    M.endLetter()
    out.mrLetter = M.text
    // Waiting ends a letter by itself.
    M.dash()
    await wait(1400)
    out.mrGap = M.text
    M.pick('back')
    M.pick('back')
    out.mrBack = M.text
    // Tap today's word back: solved, once.
    for (const l of M.word) {
      for (const c of ML.MORSE[l]) M.pick(c === '.' ? 'dot' : 'dash')
      M.endLetter()
    }
    let mv = ML.loadMorse()
    out.mrWon = M.text === M.word && M.won && mv.solved && mv.day === ML.today() && mv.days === 1
    M.clear()
    for (const l of M.word) {
      for (const c of ML.MORSE[l]) (c === '.' ? M.dot : M.dash)()
      M.endLetter()
    }
    out.mrOnce = ML.loadMorse().days === 1
    // Keys: '.' and '-' and N.
    M.clear()
    for (const [k, code] of [['.', 'Period'], ['-', 'Minus'], ['n', 'KeyN']]) key(code, k)
    out.mrKeys = M.text === 'A'
    // Space holds the key down (the lever dips, the lamp lights).
    key('Space', ' ')
    M.update(0.1)
    out.mrSpace = M.downAt > 0 && M.lit === true
    key('Space', ' ', false)
    out.mrSpaceUp = M.downAt === 0 && M.cur.length === 1
    const playMs = M.play()
    await wait(40)
    out.mrPlay = playMs > 0 && M.lit === true
    localStorage.setItem(ML.MORSE_KEY, '{"day":5,"solved":"yes","days":-4}')
    const mj = ML.loadMorse()
    out.mrJunk = mj.day === '' && mj.solved === false && mj.days === 0
    localStorage.setItem(ML.MORSE_KEY, JSON.stringify({ day: ML.today(), solved: true, days: 6 }))
    key('Escape', 'Escape')
    out.mrCard = !document.getElementById('mini-stage') && /6/.test(document.getElementById('minigame-morse-wins').textContent) && M.timers.length === 0
    // A new open the same day: solved already.
    document.getElementById('minigame-morse').click()
    await wait(100)
    out.mrReopen = stage().game.solved === true
    key('Escape', 'Escape')

    // --- Harmonica ---
    document.getElementById('minigame-harp').click()
    await wait(100)
    const H = stage().game
    const HL = H.lib
    out.hrmOpen = H.id === 'harp'
    out.hrmHz = HL.hzOf(1) === HL.BLOW_HZ[0] && HL.hzOf(-1) === HL.DRAW_HZ[0] && HL.hzOf(3) === HL.hzOf(-2) && HL.hzOf(11) === 0 && HL.hzOf(0) === 0
    out.hrmKeyMap = HL.noteOfKey('Digit1') === 1 && HL.noteOfKey('Digit0') === 10 && HL.noteOfKey('KeyQ') === -1 && HL.noteOfKey('KeyP') === -10 && HL.noteOfKey('KeyZ') === 0
    out.hrmTunesFit = HL.TUNE_IDS.every((id) => HL.TUNES[id].every((n) => HL.hzOf(n) > 0))
    const hs = stage()
    out.hrmHalves = hs._picks.filter((o) => typeof o.userData.pick?.n === 'number').length === HL.HOLES * 2
    H.down(5)
    out.hrmHeld = H.held.has(5)
    H.up(5)
    out.hrmLetGo = !H.held.has(5)
    H.down(-3)
    H.update(HL.MAX_HOLD + 0.1)
    out.hrmMaxHold = !H.held.has(-3)
    key('Digit4', '4')
    out.hrmKeyDown = H.held.has(4)
    key('Digit4', '4', false)
    out.hrmKeyUp = !H.held.has(4)
    // A press on a real hole on screen plays it (raycast through the 3D view).
    const half = hs._picks.find((o) => o.userData.pick?.n === 6)
    half.updateWorldMatrix(true, false)
    const v = half.getWorldPosition(half.position.clone()).project(hs.camera)
    const rect = hs.canvas.getBoundingClientRect()
    const sx = rect.left + ((v.x + 1) / 2) * rect.width
    const sy = rect.top + ((1 - v.y) / 2) * rect.height
    out.hrmTap = H.steer(sx, sy, 'down', 9) === true && H.held.has(6)
    H.steer(sx, sy, 'up', 9)
    out.hrmTapUp = !H.held.has(6)
    // Twinkle with one slip: counted, not perfect (no coins).
    H.nextTune()
    out.hrmTune = H.song?.id === 'twinkle'
    H.down(-9)
    H.up(-9)
    for (const n of HL.TUNES.twinkle) {
      H.down(n)
      H.up(n)
    }
    let hv = HL.loadHarp()
    out.hrmPlayed = H.song.done && hv.tunes === 1 && !hv.clean.includes('twinkle')
    H.restart()
    for (const n of HL.TUNES.twinkle) {
      H.down(n)
      H.up(n)
    }
    hv = HL.loadHarp()
    out.hrmClean = hv.tunes === 2 && hv.clean.includes('twinkle')
    for (let k = 0; k < HL.TUNE_IDS.length; k++) H.nextTune()
    out.hrmFree = H.song === null && H.mode === -1
    localStorage.setItem(HL.HARP_KEY, '{"tunes":1e9,"paid":99,"day":5,"clean":["ode","<b>","ode"]}')
    const hj = HL.loadHarp()
    out.hrmJunk = hj.tunes === 99999 && hj.day === '' && JSON.stringify(hj.clean) === '["ode"]'
    localStorage.setItem(HL.HARP_KEY, '{"tunes":12,"clean":["ode","mary"]}')
    key('Escape', 'Escape')
    out.hrmCard = !document.getElementById('mini-stage') && H.held.size === 0 && /12/.test(document.getElementById('minigame-harp-wins').textContent) && /2\/4/.test(document.getElementById('minigame-harp-wins').textContent)
    return out
  })
  expect(r).toMatchObject({ mrCur: '.-', mrLetter: 'A', mrGap: 'AT', mrBack: '' })
  for (const k of ['mrCur', 'mrLetter', 'mrGap', 'mrBack']) delete r[k]
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

test('Minigames pocket toys: 3D Bottle Flip, Bubble Wrap and Yo-Yo play and keep progress', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    for (const k of ['gayz-bottleflip-v1', 'gayz-bubblewrap-v1', 'gayz-yoyo-v1']) localStorage.removeItem(k)
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.cards = document.querySelectorAll('#minigame-pocket-grid [data-minigame]').length === 3
    const stage = () => game.miniGames.stage()
    const key = (code, k, down = true) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: k }))

    // --- Bottle Flip ---
    document.getElementById('minigame-flip').click()
    await wait(100)
    const F = stage().game
    const FL = F.lib
    out.bfOpen = F.id === 'flip' && !!document.querySelector('#mini-stage canvas')
    out.bfRules = FL.flipWith(FL.powerFor(1), () => 0.5).land === 'upright' && FL.flipWith(FL.powerFor(2), () => 0.5).counts === 2 &&
      FL.flipWith(0.1, () => 0.5).land === 'soft' && FL.flipWith(FL.powerFor(1.5), () => 0.5).land === 'cap' && FL.flipWith(FL.powerFor(1.3), () => 0.5).land === 'fall'
    out.bfBar = Math.abs(FL.chargeAt(0.5) - 0.5) < 1e-6 && Math.abs(FL.chargeAt(1.5) - 0.5) < 1e-6
    // Space held, let go = a flip; it lands and counts.
    key('Space', ' ')
    out.bfHolding = F.holding
    F.held = FL.powerFor(1) * FL.CHARGE_S
    key('Space', ' ', false)
    out.bfFlying = !!F.fly && !F.holding
    for (let i = 0; i < 60 && (F.fly || F.rest); i++) F.update(0.05)
    out.bfSaved = FL.loadFlip().flips === 1
    // A real press on the table holds (raycast through the 3D view).
    const fs = stage()
    const rect = fs.canvas.getBoundingClientRect()
    out.bfPress = F.steer(rect.left + rect.width / 2, rect.top + rect.height * 0.62, 'down', 3) === true && F.holding
    F.steer(0, 0, 'up', 3)
    out.bfLetGo = !F.holding && !!F.fly
    for (let i = 0; i < 60 && (F.fly || F.rest); i++) F.update(0.05)
    out.bfTwo = FL.loadFlip().flips === 2
    localStorage.setItem(FL.FLIP_KEY, '{"best":"<b>","flips":-5,"day":7}')
    out.bfJunk = FL.loadFlip().best === 0 && FL.loadFlip().flips === 0 && FL.loadFlip().day === ''
    localStorage.setItem(FL.FLIP_KEY, '{"best":7}')
    key('Escape', 'Escape')
    out.bfCard = !document.getElementById('mini-stage') && /7/.test(document.getElementById('minigame-flip-wins').textContent)

    // --- Bubble Wrap ---
    document.getElementById('minigame-wrap').click()
    await wait(100)
    const W = stage().game
    const WL = W.lib
    out.bwOpen = W.id === 'wrap'
    const ws = stage()
    out.bwBubbles = ws._picks.filter((o) => typeof o.userData.pick?.b === 'number').length === WL.COLS * WL.ROWS
    const S = WL.newSheet(() => 0)
    out.bwRules = WL.pop(S, 3, 0) === 1 && WL.pop(S, 3, 0.1) === 0 && WL.pop(S, 0, 0.2) === 2 && S.combo === 2 && WL.nextBubble(S) === 1
    // A press on a real bubble pops it; dragging over the next pops that too.
    const at = (i) => {
      const m = ws._picks.find((o) => o.userData.pick?.b === i)
      m.updateWorldMatrix(true, false)
      const v = m.getWorldPosition(m.position.clone()).project(ws.camera)
      return [rect.left + ((v.x + 1) / 2) * rect.width, rect.top + ((1 - v.y) / 2) * rect.height]
    }
    ws._render()
    const [x1, y1] = at(20)
    const [x2, y2] = at(21)
    out.bwTap = W.steer(x1, y1, 'down', 4) === true && W.S.popped[20]
    W.steer(x2, y2, 'move', 4)
    W.steer(x2, y2, 'up', 4)
    out.bwDrag = W.S.popped[21] && W.S.left === WL.COLS * WL.ROWS - 2
    key('Space', ' ')
    key('Space', ' ', false)
    out.bwSpace = W.S.popped[0]
    for (let i = 0; i < WL.COLS * WL.ROWS; i++) W.pop(i)
    const wv = WL.loadWrap()
    out.bwDone = W.S.done && wv.sheets === 1 && wv.popped === WL.COLS * WL.ROWS && wv.fastest >= 1
    key('Space', ' ')
    out.bwNew = !W.S.done && W.S.left === WL.COLS * WL.ROWS
    localStorage.setItem(WL.WRAP_KEY, '{"sheets":4,"fastest":9}')
    key('Escape', 'Escape')
    out.bwCard = /4/.test(document.getElementById('minigame-wrap-wins').textContent) && /9/.test(document.getElementById('minigame-wrap-wins').textContent)

    // --- Yo-Yo ---
    document.getElementById('minigame-yoyo').click()
    await wait(100)
    const Y = stage().game
    const YL = Y.lib
    out.yyOpen = Y.id === 'yoyo'
    const y = YL.newYoyo(() => 0.5)
    out.yyThrow = YL.pressYoyo(y) === 'throw' && YL.pressYoyo(y) === null && YL.stepYoyo(y, YL.DROP_S + 0.01) === 'bottom'
    y.needle = y.zone
    out.yyTrick = YL.pressYoyo(y) === 'trick' && y.combo === 1
    // The real game: throw (Space), a trick in the green, then let the spin run out.
    key('Space', ' ')
    for (let i = 0; i < 12; i++) Y.update(0.05)
    out.yySpin = Y.Y.phase === 'spin'
    Y.Y.needle = Y.Y.zone
    Y.lastTap = 0
    out.yyHit = Y.press() === 'trick'
    const p = Y.yoyoAt()
    out.yy3d = p.y >= 0.4 && Number.isFinite(p.x)
    for (let i = 0; i < 400 && Y.Y.phase !== 'hand'; i++) Y.update(0.05)
    out.yyBack = Y.Y.phase === 'hand' && YL.loadYoyo().best === 1 && YL.loadYoyo().throws === 1
    // A press on the play area throws again (past the double-tap guard).
    Y.lastTap = 0
    out.yyPress = Y.steer(rect.left + rect.width / 2, rect.top + rect.height / 2, 'down', 5) === true && Y.Y.phase === 'down'
    localStorage.setItem(YL.YOYO_KEY, '{"best":12}')
    key('Escape', 'Escape')
    out.yyCard = /12/.test(document.getElementById('minigame-yoyo-wins').textContent)

    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

test('Ice Runner: Run, Race and Rink with your character, events every 30 s, bests kept', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    localStorage.removeItem('gayz-icerunner-v1')
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.card = !!document.querySelector('#minigame-arcade-grid #minigame-ice')
    document.getElementById('minigame-ice').click()
    await wait(150)
    const G = game.miniGames.stage().game
    const L = G.lib
    const key = (code, k, down = true) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: k }))
    out.open = G.id === 'ice' && G.mode === 'run' && G.phase === 'ready' && !!G.me
    out.modes = [...document.querySelectorAll('#mini-stage .mini-btn')].length === 4
    // Rules.
    out.events = L.eventsDue(14) === 0 && L.eventsDue(15) === 1 && L.eventsDue(44) === 1 && L.eventsDue(45) === 2
    out.eventList = L.eventsFor('run').includes('rush') && L.eventsFor('race').includes('slippery') && L.eventsFor('rink').includes('chase')
    out.noRepeat = Array.from({ length: 20 }, (_, i) => L.pickEvent('run', 'chase', () => i / 20)).every((e) => e !== 'chase')
    out.hits = L.hitsAt('crack', 0) && !L.hitsAt('crack', 0.5) && L.hitsAt('rock', 0.5) && !L.hitsAt('rock', 1) && L.hitsAt('snowman', 3)
    const v = { x: 0, z: 0 }
    for (let i = 0; i < 100; i++) L.skate(v, [0, -1], 0.05)
    const fast = -v.z
    for (let i = 0; i < 20; i++) L.skate(v, [0, 0], 0.05)
    out.slides = fast > 10 && -v.z > 4 // ice: no grip, you keep sliding
    // Run: Enter starts, countdown, A/D change lanes, W jumps.
    key('Enter', 'Enter')
    out.count = G.phase === 'count'
    for (let i = 0; i < 64; i++) G.update(0.05)
    out.go = G.phase === 'go' && G.me.pos.z < 0
    key('KeyA', 'a')
    key('KeyA', 'a', false)
    out.laneL = G.lane === 0
    key('KeyD', 'd')
    key('KeyD', 'd', false)
    out.laneR = G.lane === 1
    key('KeyW', 'w')
    key('KeyW', 'w', false)
    out.jump = G.vy > 0
    // A zombie chase: it closes in; snowflakes would push it back; caught = over.
    out.chase = G.event('chase') && G.ev.id === 'chase' && G.zeds[1].group.visible
    const gap0 = G.ev.gap
    G.update(0.05)
    out.closer = G.ev.gap < gap0
    G.ev.gap = 0.5
    G.update(0.05)
    out.caught = G.phase === 'over' && /caught/i.test(G.line) && L.loadIce().run >= 1
    // Blizzard: thick fog, then back.
    G.start()
    for (let i = 0; i < 64; i++) G.update(0.05)
    G.event('blizzard')
    const sc = game.miniGames.stage().scene
    out.blizzard = sc.fog.far < 40
    G.ev.t = L.EVENT_LEN
    G.update(0.05)
    out.clear = sc.fog.far > 100 && !G.ev
    // Race: the zombie racer runs; reaching the finish ends it.
    G.setMode('race')
    out.raceReady = G.mode === 'race' && G.phase === 'ready' && G.zeds[0].group.visible
    G.start()
    for (let i = 0; i < 64; i++) G.update(0.05)
    const zz = G.zeds[0].pos.z
    G.update(0.2)
    out.racer = G.zeds[0].pos.z < zz
    out.push = G.push() === true && G.push() === false
    G.event('chase')
    G.zeds[1].pos.set(G.me.pos.x, 0, G.me.pos.z + 0.5)
    G.update(0.05)
    out.frozen = G.frozen > 0
    G.me.pos.z = -L.RACE_LEN - 1
    G.update(0.05)
    const iv = L.loadIce()
    out.finish = G.phase === 'over' && iv.race > 0 && iv.wins === 1
    // Rink: a bump costs flakes; time runs out.
    G.setMode('rink')
    G.start()
    for (let i = 0; i < 64; i++) G.update(0.05)
    out.rinkZeds = G.zeds[2].group.visible && G.zeds[3].group.visible
    G.flakes = 5
    G.invuln = 0
    G.zeds[2].pos.set(G.me.pos.x + 0.3, 0, G.me.pos.z)
    G.update(0.05)
    out.bump = G.flakes === 5 - L.HIT_LOSE
    G.t = L.RINK_S
    G.update(0.05)
    out.rinkDone = G.phase === 'over' && L.loadIce().rink === 5 - L.HIT_LOSE
    // Phone: the stick + Use button are there.
    out.stick = !!document.querySelector('#mini-stage .mini-stick') && !!document.querySelector('#mini-stage .mini-use')
    localStorage.setItem(L.ICE_KEY, '{"run":321,"race":"<b>","rink":-4}')
    const j = L.loadIce()
    out.junk = j.run === 321 && j.race === 0 && j.rink === 0
    key('Escape', 'Escape')
    out.cardLine = !document.getElementById('mini-stage') && /321/.test(document.getElementById('minigame-ice-wins').textContent)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// Batch 11 (2026-12-12, the last): the Seesaw and Tire Swing left camp for
// the Minigames tab's Playground classics group (MiniSeesaw.js,
// MiniTireSwing.js), with your own character on them. Same rules, no
// coins, old keys kept. (Tire Swing hangs lower in 3D: GROUND_Y 200, bale
// 175-240.)
test('Minigames playground: 3D Seesaw and Tire Swing play with your character and keep progress', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    const KEYS = ['gayz-seesaw-v1', 'gayz-tireswing-v1']
    for (const k of KEYS) localStorage.removeItem(k)
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.cards = !!document.getElementById('minigame-seesaw') && !!document.getElementById('minigame-tireswing')
    const camp = game.buildMode?.survival?.camp
    out.camp = !camp?.seesaw && !camp?.swing
    const coins = game.buildMode?.survival?.coins

    // --- Seesaw ---
    document.getElementById('minigame-seesaw').click()
    await wait(100)
    const S0 = game.miniGames.stage().game
    const L = S0.lib
    out.ssOpen = S0.id === 'seesaw' && !!document.querySelector('#mini-stage canvas') && !!S0.me
    // Pure rules: land as the doll lands = higher each time; too early = a dud.
    const play = (perfect) => {
      const S = L.newSeesaw()
      const evs = []
      L.jump(S)
      for (let i = 0; i < 4000 && S.jumps <= 6; i++) {
        const ev = L.stepSeesaw(S, 0.005)
        if (ev && ev.kind !== 'doll') evs.push(ev)
        if (S.me < 0 && S.doll.air) {
          const tl = L.timeToLand(S.doll)
          if (perfect ? tl <= L.JUMP_S : tl <= L.JUMP_S + 0.5) L.jump(S)
        }
      }
      return { S, evs }
    }
    const good = play(true)
    out.ssFirst = good.evs[0].kind === 'late' && Math.abs(good.evs[0].peak - L.peakOf(L.BASE_V)) < 1e-6
    out.ssPumps = good.evs.slice(1).every((e) => e.kind === 'good') && good.S.streak >= 4 && good.S.best > L.peakOf(L.BASE_V) * 3
    const bad = play(false)
    out.ssDud = bad.evs.some((e) => e.kind === 'dud') && bad.S.best < good.S.best
    out.ssCap = L.launchV(99) === L.launchV(L.STREAK_MAX) && L.peakOf(L.launchV(L.STREAK_MAX)) > L.STAR_H
    // Play it: one jump at a time; the camera rises with the doll; the ring shows.
    out.ssTap = S0.tap() === true && S0.tap() === false
    let camUp = false
    let ring = false
    for (let i = 0; i < 6000 && S0.phase === 'play'; i++) {
      S0.update(0.005)
      const d = S0.S.doll
      if (d.h > 8 && S0.focus().y > 6) camUp = true
      if (S0.S.me < 0 && d.air && L.timeToLand(d) <= L.JUMP_S) {
        ring = ring || game.miniGames.stage().root.children.some((o) => o.geometry?.type === 'TorusGeometry' && o.visible)
        S0.tap()
      }
    }
    out.ssDone = S0.phase === 'done' && S0.S.jumps === L.JUMPS && S0.stars >= 1 && S0.result === S0.stars
    out.ssCam = camUp
    out.ssRing = ring
    const v = L.loadSeesaw()
    out.ssSaved = v.best === Math.round(S0.S.best * 10) && v.stars === S0.stars
    // Space plays again; stars add up.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }))
    out.ssAgain = S0.phase === 'play' && S0.S.jumps === 0
    const stars1 = v.stars
    for (let i = 0; i < 6000 && S0.phase === 'play'; i++) {
      S0.update(0.005)
      const d = S0.S.doll
      if (S0.S.me < 0 && (S0.S.jumps === 0 || (d.air && L.timeToLand(d) <= L.JUMP_S))) S0.tap()
    }
    out.ssStars = L.loadSeesaw().stars === stars1 + S0.stars
    // Untrusted save: clamped, junk = 0.
    localStorage.setItem(L.SEESAW_KEY, '{"best":4000,"stars":-3,"paid":999,"day":5}')
    const c = L.loadSeesaw()
    out.ssClamp = c.best === 300 && c.stars === 0 && c.paid === 99 && c.day === ''
    localStorage.setItem(L.SEESAW_KEY, '<b>')
    out.ssBroken = L.loadSeesaw().best === 0
    localStorage.setItem(L.SEESAW_KEY, '{"best":123,"stars":7}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.ssCard = !document.getElementById('mini-stage') && /12\.3/.test(document.getElementById('minigame-seesaw-wins').textContent) && /7/.test(document.getElementById('minigame-seesaw-wins').textContent)

    // --- Tire Swing ---
    document.getElementById('minigame-tireswing').click()
    await wait(100)
    const T = game.miniGames.stage().game
    const TL = T.lib
    out.tsOpen = T.id === 'tireswing' && !!document.querySelector('#mini-stage canvas') && !!T.me
    // Pumping: at the end of a swing it grows, mid-swing it shrinks, once a half swing.
    const a = TL.newSwing()
    a.phase = Math.PI / 2
    out.tsEndQ = TL.pumpQuality(a) === 1
    out.tsPumpEnd = TL.pump(a) === 1 && Math.abs(a.amp - (TL.START_AMP + TL.PUMP_ADD)) < 1e-9
    out.tsOnce = TL.pump(a) === -1
    a.phase = Math.PI * 1.5
    out.tsNextHalf = TL.pump(a) === 1
    const b = TL.newSwing()
    b.phase = 0.01
    out.tsMidQ = TL.pumpQuality(b) === 0 && TL.pump(b) === 0 && b.amp < TL.START_AMP
    // Letting go: forward from the bottom lands ahead, backward behind; a full swing flies over.
    const fwd = TL.landX(TL.launchFrom({ amp: 0.7, phase: 0, half: 0 })).x
    const back = TL.landX(TL.launchFrom({ amp: 0.7, phase: Math.PI, half: 0 })).x
    out.tsFly = fwd > TL.PIVOT.x + 50 && back < TL.PIVOT.x
    let maxFull = 0
    for (let p = 0; p < Math.PI * 2; p += 0.01) {
      maxFull = Math.max(maxFull, TL.landX(TL.launchFrom({ amp: TL.MAX_AMP, phase: p })).x)
    }
    out.tsOver = maxFull > TL.BALE_MAX + TL.BALE_HALF
    out.tsNeedPump = TL.landX(TL.launchFrom({ amp: TL.START_AMP, phase: 0 })).x < TL.BALE_MIN - TL.BALE_HALF
    out.tsScore = TL.scoreFor(200, 200) === TL.BULL_PTS && TL.scoreFor(215, 200) === TL.NEAR_PTS && TL.scoreFor(225, 200) === TL.BALE_PTS && TL.scoreFor(240, 200) === 0
    const p3 = TL.to3(TL.PIVOT.x, TL.GROUND_Y)
    out.ts3d = p3.x === 0 && p3.y === 0 && TL.to3(TL.PIVOT.x, TL.PIVOT.y).y > 6
    // Fairness: a careful player (pumps at the ends until the bale is in
    // reach, lets go with a little timing error).
    let total = 0
    let goodN = 0
    const N = 200
    for (let i = 0; i < N; i++) {
      let pts = 0
      for (let j = 0; j < TL.JUMPS; j++) {
        const bx = TL.newBale()
        const sw = TL.newSwing()
        const dt = 1 / 60
        let done = false
        for (let k = 0; k < 60 * 30 && !done; k++) {
          TL.stepSwing(sw, dt)
          if (TL.pumpQuality(sw) > 0.9) {
            let best = -1e9
            let bestK = 0
            for (let m = 0; m < 140; m++) {
              const x = TL.landX(TL.launchFrom({ ...sw, phase: sw.phase + (m * dt * Math.PI * 2) / TL.PERIOD })).x
              if (Math.abs(x - bx) < Math.abs(best - bx)) { best = x; bestK = m }
            }
            if (Math.abs(best - bx) < 20) {
              const err = Math.round((Math.random() - 0.5) * 12)
              const x = TL.landX(TL.launchFrom({ ...sw, phase: sw.phase + ((bestK + err) * dt * Math.PI * 2) / TL.PERIOD })).x
              pts += TL.scoreFor(x, bx)
              done = true
            } else TL.pump(sw)
          }
        }
      }
      total += pts
      if (pts >= TL.GOOD_SCORE) goodN++
    }
    out.avg = total / N
    out.goodRate = goodN / N
    // Play: pump (Space), let go (Enter), fly, land, next jump.
    // (A frame may have run since it opened, so the swing can already be a
    // hair smaller than START_AMP: measure the pump from where it is now.)
    T.sw.phase = Math.PI / 2
    const amp0 = T.sw.amp
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }))
    out.tsPumpKey = amp0 > 0 && amp0 <= TL.START_AMP && Math.abs(T.sw.amp - (amp0 + TL.PUMP_ADD)) < 1e-6
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter' }))
    out.tsLetGo = T.phase === 'fly' && T.pumpMe() === -1
    for (let i = 0; i < 200 && T.phase === 'fly'; i++) T.update(0.02)
    out.tsLanded = T.phase === 'landed' && T.jump === 1
    for (let i = 0; i < 200 && T.phase === 'landed'; i++) T.update(0.02)
    out.tsNext = T.phase === 'swing' && T.jump === 1
    // Two bullseyes on the last two jumps: a win, kept.
    T.points = 0
    for (let j = T.jump; j < TL.JUMPS; j++) {
      T.letGo()
      T.fly.land = T.bale
      T.land()
      T.update(0.02)
      T.next()
    }
    let tv = TL.loadSwing()
    out.tsWin = T.phase === 'done' && T.result === 'win' && T.points === TL.BULL_PTS * 2 && tv.best === TL.BULL_PTS * 2 && tv.games === 1
    T.again()
    for (let j = 0; j < TL.JUMPS; j++) {
      T.letGo()
      T.fly.land = 0
      T.land()
      T.next()
    }
    tv = TL.loadSwing()
    out.tsLose = T.result === 'lose' && T.points === 0 && tv.best === TL.BULL_PTS * 2 && tv.games === 2
    localStorage.setItem(TL.SWING_KEY, '{"best":1e9,"paid":999,"day":5,"games":"x"}')
    const cl = TL.loadSwing()
    out.tsClamp = cl.best === TL.BULL_PTS * TL.JUMPS && cl.paid === 99 && cl.day === '' && cl.games === 0
    localStorage.setItem(TL.SWING_KEY, '<b>')
    out.tsBroken = TL.loadSwing().best === 0
    localStorage.setItem(TL.SWING_KEY, '{"best":25}')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    out.tsCard = !document.getElementById('mini-stage') && /25/.test(document.getElementById('minigame-tireswing-wins').textContent)
    out.noCoins = game.buildMode?.survival?.coins === coins
    for (const k of KEYS) localStorage.removeItem(k)
    return out
  })
  const { avg, goodRate } = r
  delete r.avg
  delete r.goodRate
  console.log('tire swing avg points (careful player):', avg, 'great games:', goodRate)
  expect(avg).toBeGreaterThan(8)
  expect(goodRate).toBeGreaterThan(0.15)
  expect(goodRate).toBeLessThan(0.98)
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// Nineteenth idea list #3 + #4 (2026-12-14): Ice Sculpting (MiniSculpt.js)
// and Sea Battle (MiniSea.js, a walk-in board game vs the zombie).
test('Ice Sculpting and Sea Battle: chip the ice to match a shape, sink the zombie\'s boats', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    for (const k of ['gayz-icesculpt-v1', 'gayz-mini-wins']) localStorage.removeItem(k)
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    const stage = () => game.miniGames.stage()
    const key = (code, k, down = true) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: k }))

    // --- Ice Sculpting ---
    out.isCard = /Not carved/.test(document.getElementById('minigame-sculpt-wins').textContent)
    document.getElementById('minigame-sculpt').click()
    await wait(100)
    const I = stage().game
    const IL = I.lib
    out.isOpen = I.id === 'sculpt'
    const B = IL.newBlock('head')
    const tg = IL.targetOf('head')
    out.isRules = IL.scoreOf(B.kept, tg) === 0 && IL.chip(B, 0) && B.kept[0] === 1 && IL.chip(B, 0) && !IL.chip(B, 0) && IL.targetOf('free') === null
    const perfect = Uint8Array.from(tg)
    out.isPerfect = IL.scoreOf(perfect, tg) === 100
    // A real press on the ice chips the front cube of that column; a drag chips more.
    const s = stage()
    s._render()
    const rect = s.canvas.getBoundingClientRect()
    const at = (k, d) => {
      const m = s._picks.filter((o) => o.userData.pick?.k === k)[d]
      const v = m.getWorldPosition(m.position.clone()).project(s.camera)
      return [rect.left + ((v.x + 1) / 2) * rect.width, rect.top + ((1 - v.y) / 2) * rect.height]
    }
    const k1 = 5 * IL.COLS + 5
    const [x1, y1] = at(k1, 0)
    const [x2, y2] = at(k1 + 1, 0)
    out.isTap = I.steer(x1, y1, 'down', 1) === true && I.B.kept[k1] === 1
    I.steer(x2, y2, 'move', 1)
    I.steer(x1, y1, 'move', 1) // the same column again in one stroke: not chipped twice
    I.steer(x2, y2, 'up', 1)
    out.isDrag = I.B.kept[k1 + 1] === 1 && I.B.kept[k1] === 1 && I.B.strokes.length === 1
    key('KeyZ', 'z')
    key('KeyZ', 'z', false)
    out.isUndo = I.B.kept[k1] === 2 && I.B.kept[k1 + 1] === 2
    // Carve the shape exactly, then Enter = done: 100% kept as the best.
    for (let k = 0; k < IL.COLS * IL.ROWS; k++) while (I.B.kept[k] > tg[k]) I.chip(k)
    key('Enter', 'Enter')
    key('Enter', 'Enter', false)
    out.isScore = I.B.done && I.B.score === 100 && IL.loadSculpt().best.head === 100 && IL.loadSculpt().made === 1
    out.isNext = I.newBlock('free') && I.tgt === null && I.finish() === -1 && IL.loadSculpt().made === 2
    localStorage.setItem(IL.SCULPT_KEY, '{"best":{"head":"<b>","fish":250},"made":-3}')
    const junk = IL.loadSculpt()
    out.isJunk = junk.best.head === 0 && junk.best.fish === 100 && junk.made === 0
    localStorage.setItem(IL.SCULPT_KEY, '{"best":{"star":64},"made":3}')
    key('Escape', 'Escape')
    out.isCardBest = /64/.test(document.getElementById('minigame-sculpt-wins').textContent)

    // --- Sea Battle ---
    document.getElementById('minigame-sea').click()
    await wait(100)
    const G = stage().game
    const L = G.lib
    out.sbOpen = G.id === 'sea' && document.querySelectorAll('#minigame-select-grid [data-minigame]').length === 6
    let r = 1
    const rand = () => ((r = (r * 16807) % 2147483647) / 2147483647)
    const F = L.hideFleet(rand)
    out.sbFleet = F.boats.length === 5 && F.boats.reduce((a, b) => a + b.len, 0) === [...F.at].filter((v) => v >= 0).length
    // The bot follows a hit: after a hit it fires right beside it.
    const S = L.newSea(rand)
    const target = S.fleet[0].boats[0].cells[0]
    S.turn = 1
    L.fire(S, 1, target)
    const nx = L.botShot(S, rand)
    out.sbFollow = [target - 1, target + 1, target - L.N, target + L.N].includes(nx)
    out.sbOneShot = L.fire(S, 1, nx) === null // not its turn now
    // Shuffle moves your boats before your first shot only.
    const before = G.S.fleet[0].at.join()
    out.sbShuffle = G.shuffle() === true
    const step = (n) => { for (let i = 0; i < n; i++) G.update(0.05) }
    // Use fires at the square in front of you (put you on the zombie's sea).
    const [sx, sz] = L.squareAt(1, 44)
    G.me.pos.set(sx, 0, sz + 1.3)
    stage().yaw = 0
    step(1)
    const aimed = G.aim
    out.sbAim = aimed >= 0 && G.use() === true
    step(12)
    out.sbShot = G.S.shots[0][aimed] > 0 && G.S.turn === 1 && G.shuffle() === false
    // The zombie walks over and fires back.
    for (let i = 0; i < 400 && G.S.turn === 1; i++) G.update(0.05)
    step(12)
    out.sbZed = G.S.turn === 0 && G.S.shots[1].some((v) => v > 0)
    // A tap on a square of the zombie's sea fires there.
    const free = G.S.shots[0].findIndex((v, i) => !v && i !== aimed)
    out.sbTap = G.pick({ side: 1, i: free }) === true && G.pick({ side: 0, i: 3 }) === false
    // Sink every boat: a win, counted with the board games.
    for (const i of G.S.fleet[1].boats.flatMap((b) => b.cells)) {
      for (let k = 0; k < 400 && (G.S.turn !== 0 || G.drops.length || G.bot) && !G.S.done; k++) G.update(0.05)
      if (G.S.done) break
      G.fire(i)
    }
    for (let k = 0; k < 40 && !G.S.done; k++) G.update(0.05)
    out.sbWin = G.S.done === 'win' ? Number(JSON.parse(localStorage.getItem('gayz-mini-wins')).sea) === 1 : G.S.done === 'lose'
    out.sbFresh = G.newGame() && !G.S.done && !G.S.fired && G.S.fleet[0].at.join() !== before
    key('Escape', 'Escape')
    out.sbCard = !document.getElementById('mini-stage') && /\d/.test(document.getElementById('minigame-sea-wins').textContent)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-14 nineteenth idea list #5: Mancala (MiniMancala.js, Kalah rules,
// a walk-in board game vs the zombie, with real facts).
test('Mancala: sow, go again, capture, the zombie plays back, the end sweep and a win', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    localStorage.removeItem('gayz-mini-wins')
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.card = /0/.test(document.getElementById('minigame-mancala-wins').textContent)
    document.getElementById('minigame-mancala').click()
    await wait(100)
    const G = game.miniGames.stage().game
    const L = G.lib
    out.open = G.id === 'mancala' && /Fact:/.test(document.querySelector('#mini-stage')?.textContent || '')
    // The rules: 48 seeds; pit 2 (4 seeds) ends in your store = go again.
    const S = L.newMancala()
    out.seeds = S.p.reduce((a, b) => a + b, 0) === 48
    const a = L.sow(S, 0, 2)
    out.again = a.extra && a.path.join() === '3,4,5,6' && S.turn === 0 && S.p[6] === 1
    out.notYours = L.sow(S, 0, 8) === null && L.sow(S, 1, 8) === null
    // A capture: last seed in your own empty pit takes the seeds across.
    const C = L.newMancala()
    C.p = [1, 0, 0, 2, 0, 0, 0, 3, 3, 3, 3, 5, 3, 0]
    const c = L.sow(C, 0, 0)
    out.capture = c.capture?.n === 6 && C.p[6] === 6 && C.p[1] === 0 && C.p[11] === 0 && C.turn === 1
    // Your sowing skips the zombie's store.
    const K = L.newMancala()
    K.p = [0, 0, 0, 0, 0, 9, 0, 1, 1, 1, 1, 1, 1, 0]
    const k = L.sow(K, 0, 5)
    out.skip = !k.path.includes(13) && k.path.length === 9 && K.p[13] === 0
    // The end: one side empty, the rest go home, bigger store wins.
    const E = L.newMancala()
    E.p = [0, 0, 0, 0, 0, 1, 20, 2, 0, 0, 0, 0, 0, 10]
    const e = L.sow(E, 0, 5)
    out.end = e.sweep && E.done === 'win' && E.p[6] === 21 && E.p[13] === 12 && E.p[7] === 0
    // The zombie takes a capture over a plain move.
    const Z = L.newMancala()
    Z.turn = 1
    Z.p = [0, 0, 0, 0, 7, 0, 10, 0, 0, 0, 0, 0, 1, 10]
    out.bot = L.botMove(Z) === 12
    // In the 3D game: Use sows the pit in front of you.
    const step = (n) => { for (let i = 0; i < n; i++) G.update(0.05) }
    const [px, pz] = L.pitAt(3)
    G.me.pos.set(px, 0, pz + 2.1)
    game.miniGames.stage().yaw = 0
    step(1)
    out.aim = G.aim === 3 && G.use() === true
    for (let i = 0; i < 800 && (G.anim || G.bot || G.S.turn === 1 || G.botIn > 0); i++) G.update(0.05)
    out.zed = G.S.turn === 0 && G.S.moves >= 2 && G.S.p.reduce((x, y) => x + y, 0) === 48
    // A tap on one of your pits sows it; the zombie's pits don't.
    const mine = [0, 1, 2, 3, 4, 5].find((i) => G.S.p[i] > 0)
    out.tapZed = G.pick({ i: 9 }) === false
    out.tap = G.pick({ i: mine }) === true
    for (let i = 0; i < 800 && (G.anim || G.bot || G.S.turn === 1 || G.botIn > 0); i++) G.update(0.05)
    // Set up a win: your last seed sweeps the board, counted with the board games.
    const wins0 = Number(JSON.parse(localStorage.getItem('gayz-mini-wins') || '{}').mancala) || 0
    G.bot = null
    G.anim = null
    G.botIn = 0
    G.S.done = null
    G.S.p = [0, 0, 0, 0, 0, 1, 30, 1, 0, 0, 0, 0, 0, 16]
    G.S.turn = 0
    out.last = G.pickPit(5) === true
    for (let i = 0; i < 100 && G.anim; i++) G.update(0.05)
    out.win = G.S.done === 'win' && Number(JSON.parse(localStorage.getItem('gayz-mini-wins')).mancala) === wins0 + 1 || JSON.stringify([G.S.done, G.S.p, wins0])
    out.fact = G.showFact() && /Fact:/.test(G.line)
    out.fresh = G.newGame() && !G.S.done && G.S.p[6] === 0 && G.S.p[0] === 4
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage') && /[1-9]/.test(document.getElementById('minigame-mancala-wins').textContent)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-14 twenty-first idea list #1: Pool Table (MiniPool.js, simple
// eight-ball vs a zombie, first person).
test('Pool Table: break, groups, scratch, the 8 early / late, the zombie pots, a win', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    localStorage.removeItem('gayz-pool-v1')
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.card = /0/.test(document.getElementById('minigame-pool-wins').textContent)
    document.getElementById('minigame-pool').click()
    await wait(100)
    const G = game.miniGames.stage().game
    const L = G.lib
    out.open = G.id === 'pool' && G.P.turn === 'you'
    const run = (P) => { for (let i = 0; i < 4000 && L.moving(P); i++) L.stepBalls(P, 1 / 240) }
    // A rack: 16 balls; a full break keeps every ball on the table or in a pocket.
    const B = L.newPool()
    out.rack = B.balls.length === 16 && L.shoot(B, 0, 1) === true
    run(B)
    out.break = B.balls.every((b) => Number.isFinite(b.x) && (b.in || (b.x >= L.R - 0.01 && b.x <= L.W - L.R + 0.01 && b.y >= L.R - 0.01 && b.y <= L.H - L.R + 0.01)))
    // Only some balls left, set by hand.
    const only = (P, keep) => { for (const b of P.balls) if (!keep[b.n]) b.in = true; for (const [n, [x, y]] of Object.entries(keep)) Object.assign(L.ball(P, Number(n)), { x, y, in: false, vx: 0, vy: 0 }) }
    // Pot the 3 in the side pocket on an open table: you're solids, go again.
    const A = L.newPool()
    only(A, { 0: [70, 200], 3: [25, 200], 11: [100, 60], 8: [150, 60] })
    L.shoot(A, -Math.PI / 2, 0.45)
    run(A)
    const ra = L.endShot(A)
    out.group = ra.why === 'group' && A.groups.you === 'solid' && A.groups.bot === 'stripe' && A.turn === 'you'
    // Scratch: the white ball into a corner, back on its spot, turn passes.
    const C = L.newPool()
    only(C, { 0: [40, 40], 5: [150, 300], 8: [150, 60] })
    L.shoot(C, Math.atan2(-1, 1), 0.5)
    run(C)
    const rc = L.endShot(C)
    out.scratch = rc.why === 'scratch' && C.turn === 'bot' && !L.ball(C, 0).in && L.ball(C, 0).y >= L.HEAD.y - 0.01
    // The 8 too early loses; after all your group it wins.
    const E = L.newPool()
    only(E, { 0: [70, 200], 8: [25, 200], 2: [150, 60] })
    E.groups = { you: 'solid', bot: 'stripe' }
    L.shoot(E, -Math.PI / 2, 0.45)
    run(E)
    out.early = L.endShot(E).why === 'lose8' && E.done === 'bot'
    const F = L.newPool()
    only(F, { 0: [70, 200], 8: [25, 200], 12: [150, 60] })
    F.groups = { you: 'solid', bot: 'stripe' }
    L.shoot(F, -Math.PI / 2, 0.45)
    run(F)
    out.late = L.endShot(F).why === 'win' && F.done === 'you'
    // The zombie lines up a clear pot and sinks it.
    const Z = L.newPool()
    only(Z, { 0: [100, 100], 9: [30, 30], 4: [150, 300], 8: [160, 200] })
    Z.groups = { you: 'solid', bot: 'stripe' }
    Z.turn = 'bot'
    const zs = L.botShot(Z)
    L.shoot(Z, zs.ang, zs.power)
    run(Z)
    out.botPot = L.ball(Z, 9).in && !L.ball(Z, 0).in
    // In the 3D game: hold Space to charge, let go = a shot; the zombie plays back.
    const key = (code, type) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code === 'Space' ? ' ' : code }))
    key('Space', 'keydown')
    for (let i = 0; i < 12; i++) G.update(0.05)
    key('Space', 'keyup')
    out.shot = !!G.P.shot
    for (let i = 0; i < 2000 && (G.P.shot || G.P.turn === 'bot') && !G.P.done; i++) G.update(0.05)
    out.back = (G.P.turn === 'you' && !G.P.shot) || !!G.P.done
    // A win, kept on the card.
    G.start(0)
    only(G.P, { 0: [70, 200], 8: [25, 200], 12: [150, 60] })
    G.P.groups = { you: 'solid', bot: 'stripe' }
    out.go = G.shoot(-Math.PI / 2, 0.45)
    for (let i = 0; i < 200 && !G.P.done; i++) G.update(0.05)
    out.win = G.P.done === 'you' && JSON.parse(localStorage.getItem('gayz-pool-v1')).wins === 1 && G.unlocked(1)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage') && /1/.test(document.getElementById('minigame-pool-wins').textContent)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-14 twenty-first idea list #2: Foosball (MiniFoos.js, 8 rods vs a
// zombie, first person).
test('Foosball: rods follow you, a kick, goals, the zombie kicks back, a win', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    localStorage.removeItem('gayz-foos-v1')
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.card = /0/.test(document.getElementById('minigame-foos-wins').textContent)
    document.getElementById('minigame-foos').click()
    await wait(100)
    const G = game.miniGames.stage().game
    const L = G.lib
    out.open = G.id === 'foos' && L.RODS.length === 8 && L.RODS.filter((x) => x.who === 'you').length === 4
    // Your rods slide a player under your pointer.
    G.phase = 'play'
    G.serve = () => { G.ball = { x: 100, y: 170, vx: 0, vy: 0 } }
    G.serve()
    G.drag(60)
    G.update(0.5)
    out.slide = L.RODS.every((rr, i) => rr.who !== 'you' || [...Array(rr.n).keys()].some((k) => Math.abs(L.manX(rr, k, G.rods[i].off) - 60) < 2) || G.rods[i].off === rr.min)
    // A kick sends a ball at your attack foot up the table.
    const ai = 2
    const rod = L.RODS[ai]
    G.drag(100)
    for (let i = 0; i < 20; i++) G.update(0.05)
    const mx = L.manX(rod, 1, G.rods[ai].off)
    // The zombie could kick the loose ball in during that second: then the
    // game is between goals and a kick is refused (CI flake 2026-12-18).
    G.phase = 'play'
    G.score = { you: 0, bot: 0 }
    G.ball = { x: mx, y: rod.y - 15, vx: 0, vy: 0 }
    out.kick = G.kick() === true
    let kv = 0
    for (let i = 0; i < 8 && kv > -300; i++) { G.update(0.01); kv = Math.min(kv, G.ball.vy) }
    out.kicked = kv < -300 || JSON.stringify(G.ball)
    // A ball in the far goal is yours; the zombie's goal comes back the other way.
    G.phase = 'play'
    G.ball = { x: 100, y: 4, vx: 0, vy: -300 }
    G.update(0.05)
    out.goal = G.score.you === 1 && G.phase === 'goal'
    for (let i = 0; i < 40 && G.phase === 'goal'; i++) G.update(0.05)
    // The zombie's attack kicks a ball at its foot toward you.
    const zi = 5
    const zr = L.RODS[zi]
    let kicked = false
    for (let k = 0; k < 30 && !kicked; k++) {
      const zx = L.manX(zr, 1, G.rods[zi].off)
      G.ball = { x: zx, y: zr.y + 14.5, vx: 0, vy: 0 }
      G.update(0.02)
      kicked = G.ball.vy > 200
    }
    out.zedKick = kicked
    // A win, kept on the card.
    G.phase = 'play'
    G.score = { you: 4, bot: 0 }
    G.ball = { x: 100, y: 4, vx: 0, vy: -300 }
    G.update(0.05)
    out.win = G.phase === 'won' && JSON.parse(localStorage.getItem('gayz-foos-v1')).wins === 1 && G.unlocked(1)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage') && /1/.test(document.getElementById('minigame-foos-wins').textContent)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})

// 2026-12-14 twenty-first idea list #3: Table Tennis (MiniTennis.js, vs a
// zombie, first person).
test('Table Tennis: serve, the bat returns the ball, net / out / two bounces, a win', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const game = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    for (const a of document.querySelectorAll('audio, video')) a.muted = true
    localStorage.removeItem('gayz-tabletennis-v1')
    game._openHubPanel()
    document.getElementById('hub-tab-minigames').click()
    out.card = /0/.test(document.getElementById('minigame-tennis-wins').textContent)
    document.getElementById('minigame-tennis').click()
    await wait(100)
    const G = game.miniGames.stage().game
    const L = G.lib
    G.rand = () => 0.5
    out.open = G.id === 'tennis' && G.phase === 'serve' && G.server === 'you'
    // A shot always clears the net and lands where it's aimed.
    const sim = (b, v) => {
      const q = { ...b, ...v }
      let net = 99
      for (let k = 0; k < 2000; k++) {
        const y0 = q.y
        q.vz -= 980 / 600; q.x += q.vx / 600; q.y += q.vy / 600; q.z += q.vz / 600
        if ((y0 - L.H / 2) * (q.y - L.H / 2) <= 0) net = q.z
        if (q.z <= 0) return { x: q.x, y: q.y, net }
      }
      return null
    }
    const land = sim({ x: 76, y: L.BAT_YOU, z: 20 }, L.aimShot({ x: 76, y: L.BAT_YOU, z: 20 }, 50, 60, 800))
    out.aim = !!land && Math.abs(land.x - 50) < 3 && Math.abs(land.y - 60) < 3 && land.net > L.NET_H
    // Your serve goes over to the zombie's side; it returns it; your bat
    // (sitting where the ball comes) sends it back.
    G.drag(76)
    for (let i = 0; i < 20; i++) G.update(0.05)
    out.serve = G.swing() === true && G.phase === 'play' && G.ball.vy < 0
    G.bot = { ...G.bot, speed: 5000, miss: 0 }
    let zedHit = false
    let youHit = false
    for (let i = 0; i < 400 && G.phase === 'play' && !youHit; i++) {
      if (G.ball.by === 'bot') { zedHit = true; G.drag(G.ball.x); G.you.x = G.ball.x }
      G.update(0.01)
      if (zedHit && G.ball.by === 'you') youHit = true
    }
    out.rally = zedHit && youHit
    // Into the net: a point to the other player.
    G.phase = 'play'
    G.score = { you: 0, bot: 0 }
    G.ball = { x: 76, y: 200, z: 5, vx: 0, vy: -500, vz: 0, by: 'you', bounces: 0, live: true }
    for (let i = 0; i < 100 && G.phase === 'play'; i++) G.update(0.01)
    out.net = G.score.bot === 1 && G.why === 'net'
    // Two bounces on the zombie's side: your point.
    G.phase = 'play'
    G.zed.x = -500
    G.zed.want = -500
    G.ball = { x: 76, y: 100, z: 30, vx: 0, vy: -20, vz: 0, by: 'you', bounces: 0, live: true }
    for (let i = 0; i < 300 && G.phase === 'play'; i++) { G.zed.want = -500; G.update(0.01) }
    out.twice = G.score.you === 1 && G.why === 'twice'
    // Long: a point to the zombie.
    G.phase = 'play'
    G.ball = { x: 76, y: 200, z: 40, vx: 0, vy: -900, vz: 300, by: 'you', bounces: 0, live: true }
    for (let i = 0; i < 300 && G.phase === 'play'; i++) G.update(0.01)
    out.out = G.score.bot === 2 && G.why === 'out'
    // Serve swaps every 2 points: 3 played -> the zombie serves.
    for (let i = 0; i < 200 && G.phase === 'point'; i++) G.update(0.01)
    out.swap = G.phase === 'serve' && G.server === 'bot'
    // A win, kept on the card.
    G.phase = 'play'
    G.score = { you: L.POINTS - 1, bot: 0 }
    G.point('you', 'miss')
    out.win = G.phase === 'won' && JSON.parse(localStorage.getItem('gayz-tabletennis-v1')).wins === 1 && G.unlocked(1)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }))
    out.closed = !document.getElementById('mini-stage') && /1/.test(document.getElementById('minigame-tennis-wins').textContent)
    return out
  })
  expect(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== true))).toEqual({})
})
