// Table Tennis in the Minigames tab (2026-12-14, twenty-first idea list #3 -
// docs/notes/minigames.md). First person: you stand at your end of a table
// tennis table, bat in your hand, against a zombie at the far end.
//
// - Rules units are centimetres (a real table: W 152 x H 274, net 15 high);
//   y runs toward you, z is the height above the table. The 3D table is S
//   units a centimetre. The ball really flies (gravity) and bounces.
// - Your bat follows your pointer across the table (mouse, a finger, or
//   A/D / arrows). A ball that bounced on your side and reaches your bat
//   is hit back on its own; where it touches the bat (and how fast the bat
//   moves) steers it. Click, tap or Space just before = a smash (faster).
// - Rules: a shot must clear the net and bounce once on the other side;
//   into the net, long or wide = a point to the other player; a ball that
//   bounces twice (or gets past) = a point to the hitter. No bounce on the
//   server's own side (simpler). Serve swaps every 2 points. First to
//   POINTS wins.
// - Zombies (BOTS, easy -> hard; beat one to unlock the next): move their
//   bat toward where the ball will be (speed), land shots a little off
//   (miss, cm) and hit at `power`.
// - No coins. Wins + bots beaten are kept in TENNIS_KEY { beat, wins }.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const TENNIS_KEY = 'gayz-tabletennis-v1'
// speed: bat speed (cm a second); miss: how far off its shots land (cm);
// power: its shot speed along the table (cm a second).
export const BOTS = [
  { id: 'easy', speed: 150, miss: 22, power: 430 },
  { id: 'quick', speed: 230, miss: 14, power: 520 },
  { id: 'champ', speed: 330, miss: 8, power: 620 },
]
export const W = 152
export const H = 274
export const NET_H = 15
export const BALL_R = 2
export const GRAV = 980
export const BOUNCE = 0.86 // height speed kept off the table
export const REACH = 22 // how far from the bat's middle a ball is still hit
export const BAT_YOU = H + 22 // where your bat meets the ball
export const BAT_BOT = -22
export const HIT_SPEED = 520 // your shot, cm a second along the table
export const SMASH_SPEED = 820
export const SERVE_SPEED = 430
export const SWING_S = 0.35 // a smash press is good for this long
export const YOU_SPEED = 600 // your bat chasing the pointer
export const KEY_SPEED = 220
export const POINTS = 7
export const POINT_S = 1.1
export const BOT_SERVE_S = 1.0
const SUB = 1 / 240
const S = 1 / 40
const TOP = 0.4 // the table top's height in 3D
const FLOOR = TOP - 76 * S

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export function loadTennis() {
  const out = { beat: 0, wins: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(TENNIS_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.beat = n(v.beat, BOTS.length)
    out.wins = n(v.wins, 1e6)
  } catch { /* broken = fresh */ }
  return out
}

function saveTennis(v) {
  try { localStorage.setItem(TENNIS_KEY, JSON.stringify({ beat: v.beat, wins: v.wins })) } catch { /* not kept */ }
}

// Launch speeds from the ball b to land at (tx, ty) on the table, moving
// `speed` along it; slower (a higher arc) until it clears the net.
export function aimShot(b, tx, ty, speed) {
  const z0 = Math.max(b.z, 4)
  const dx = tx - b.x
  const dy = ty - b.y
  const d = Math.max(1, Math.hypot(dx, dy))
  let sp = speed
  let out = null
  for (let k = 0; k < 12; k++) {
    const T = d / sp
    const vz = (0.5 * GRAV * T * T - z0) / T
    out = { vx: (dx / T), vy: (dy / T), vz }
    // Height where it crosses the net.
    const f = Math.abs(dy) > 1e-6 ? (H / 2 - b.y) / dy : -1
    if (f <= 0 || f >= 1) break
    const tn = f * T
    if (z0 + vz * tn - 0.5 * GRAV * tn * tn > NET_H + BALL_R + 4) break
    sp *= 0.9
  }
  return out
}

// Which side of the net y is on.
export const sideOf = (y) => (y < H / 2 ? 'bot' : 'you')
const other = (w) => (w === 'you' ? 'bot' : 'you')

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}
const X = (x) => (x - W / 2) * S
const Z = (y) => (y - H / 2) * S
const Y = (z) => TOP + z * S

export function makeTennis() {
  const save = loadTennis()
  const G = {
    id: 'tennis',
    title: t('mgTtTitle'),
    help: t('mgTtHelp'),
    // noTable: the table is bigger than the stage's round stand. First
    // person: you stand behind your end, a little above it.
    view: { noTable: true, fp: { eye: [0, TOP + 2.7, H * S / 2 + 2.3], at: [0, TOP, -0.6], fov: 62, turn: 0.45 } },
    lib: { TENNIS_KEY, BOTS, W, H, NET_H, BAT_YOU, BAT_BOT, REACH, POINTS, POINT_S, aimShot, sideOf, loadTennis },
    stage: null,
    bot: BOTS[0],
    // ball: where it is + who hit it last + bounces on the far side of that hit.
    ball: { x: W / 2, y: BAT_YOU, z: 25, vx: 0, vy: 0, vz: 0, by: 'you', bounces: 0, live: false },
    you: { x: W / 2, v: 0, swing: 0 },
    zed: { x: W / 2, want: W / 2, swing: 0 },
    aimX: W / 2,
    keys: new Set(),
    t: 0,
    phase: 'serve',
    server: 'you',
    score: { you: 0, bot: 0 },
    lastPoint: null,
    why: '',
    pointAt: 0,
    serveAt: 0,
    lastLine: '',
    rand: Math.random,
  }
  const meshes = {}
  G.unlocked = (i) => i <= Math.min(BOTS.length - 1, loadTennis().beat)
  const name = () => t(`mgTtBot_${G.bot.id}`)
  const buttons = () => {
    if (!G.stage) return
    const list = BOTS.map((b, i) => ({
      label: G.unlocked(i) ? t(`mgTtBot_${b.id}`) : t('ahLocked'),
      act: () => G.start(i),
      on: b.id === G.bot.id,
    }))
    if (G.phase === 'won' || G.phase === 'lost') list.push({ label: t('ahAgain'), act: () => G.start(), on: true })
    G.stage.buttons(list)
  }
  // Ready to serve: the ball floats over the server's bat. Serve swaps every 2 points.
  const toServe = () => {
    const n = G.score.you + G.score.bot
    G.server = Math.floor(n / 2) % 2 === 0 ? 'you' : 'bot'
    G.phase = 'serve'
    G.serveAt = G.t
    const bat = G.server === 'you' ? G.you : G.zed
    G.ball = { x: bat.x, y: G.server === 'you' ? BAT_YOU : BAT_BOT, z: 25, vx: 0, vy: 0, vz: 0, by: G.server, bounces: 0, live: false }
  }
  G.start = (i = BOTS.findIndex((b) => b.id === G.bot.id)) => {
    if (!G.unlocked(i)) return false
    G.bot = BOTS[i]
    G.t = 0
    G.score = { you: 0, bot: 0 }
    G.lastPoint = null
    G.lastLine = ''
    G.you = { x: W / 2, v: 0, swing: 0 }
    G.zed = { x: W / 2, want: W / 2, swing: 0 }
    G.aimX = W / 2
    toServe()
    buttons()
    return true
  }
  const finish = (won) => {
    G.phase = won ? 'won' : 'lost'
    const b = name()
    if (won) {
      const v = loadTennis()
      const i = BOTS.findIndex((x) => x.id === G.bot.id)
      const first = v.beat <= i
      v.wins += 1
      v.beat = Math.max(v.beat, i + 1)
      saveTennis(v)
      G.lastLine = t('mgTtWin', { b, you: G.score.you, bot: G.score.bot })
      if (first && i + 1 < BOTS.length) G.lastLine += ` ${t('ahUnlock', { b: t(`mgTtBot_${BOTS[i + 1].id}`) })}`
      sfx(first && i === BOTS.length - 1 ? 'firework' : 'chime')
    } else {
      G.lastLine = t('mgTtLose', { b, you: G.score.you, bot: G.score.bot })
      sfx('crumble')
    }
    buttons()
  }
  // A point to `who` (why: 'net' | 'out' | 'miss' | 'twice').
  G.point = (who, why) => {
    G.score[who] += 1
    G.lastPoint = who
    G.why = why
    G.pointAt = G.t
    G.ball.live = false
    sfx(who === 'you' ? 'chime' : 'pop')
    if (G.score[who] >= POINTS) return finish(who === 'you')
    G.phase = 'point'
  }
  // Where the zombie thinks the ball will meet its bat line (a quick look ahead).
  const predictX = () => {
    const b = { ...G.ball }
    for (let k = 0; k < 600; k++) {
      const h = 1 / 120
      b.vz -= GRAV * h
      const y0 = b.y
      b.x += b.vx * h
      b.y += b.vy * h
      b.z += b.vz * h
      if (b.z <= 0 && b.x >= 0 && b.x <= W && b.y >= 0 && b.y <= H && b.vz < 0) { b.z = 0; b.vz = -b.vz * BOUNCE }
      if (y0 > BAT_BOT && b.y <= BAT_BOT) return b.x
      if (b.z < -80) break
    }
    return b.x
  }
  // A hit by `who` from the ball's spot: land at (tx, ty).
  const hit = (who, tx, ty, speed) => {
    const b = G.ball
    const v = aimShot(b, tx, ty, speed)
    b.vx = v.vx
    b.vy = v.vy
    b.vz = v.vz
    b.z = Math.max(b.z, 4)
    b.by = who
    b.bounces = 0
    b.live = true
    sfx('thud')
    if (who === 'you') G.zed.want = clamp(predictX() + (G.rand() * 2 - 1) * 6, -40, W + 40)
    else G.zed.want = W / 2
  }
  // Your swing: serves when it's your serve, else readies a smash.
  G.swing = () => {
    if (G.phase === 'serve' && G.server === 'you') {
      const off = clamp((G.you.x - W / 2) / (W / 2), -1, 1)
      G.ball.x = G.you.x
      hit('you', W / 2 - off * 40 + (G.rand() - 0.5) * 20, H * 0.22, SERVE_SPEED)
      G.phase = 'play'
      G.you.swing = SWING_S * 0.5
      return true
    }
    if (G.phase !== 'play' || G.you.swing > 0) return false
    G.you.swing = SWING_S
    return true
  }
  // Point your bat at x (cm).
  G.drag = (x) => { G.aimX = clamp(x, -50, W + 50) }

  // Your return: where on the bat it touched + the bat's speed steer it.
  const yourShot = () => {
    const b = G.ball
    const smash = G.you.swing > 0
    const tx = W / 2 + (b.x - G.you.x) * 3.2 + G.you.v * 0.12
    const ty = smash ? H * 0.12 + G.rand() * H * 0.1 : H * 0.15 + G.rand() * H * 0.18
    hit('you', tx, ty, smash ? SMASH_SPEED : HIT_SPEED)
    G.you.swing = smash ? SWING_S * 0.5 : 0
  }
  const zedShot = () => {
    const bt = G.bot
    const tx = 20 + G.rand() * (W - 40) + (G.rand() * 2 - 1) * bt.miss
    const ty = H - (H * 0.15 + G.rand() * H * 0.2) + (G.rand() * 2 - 1) * bt.miss
    hit('bot', tx, ty, bt.power)
    G.zed.swing = SWING_S
  }

  const sub = (dt) => {
    const b = G.ball
    const y0 = b.y
    b.vz -= GRAV * dt
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.z += b.vz * dt
    // The net: a ball crossing below its top drops there.
    if ((y0 - H / 2) * (b.y - H / 2) < 0 && b.z < NET_H + BALL_R && b.z > -BALL_R && b.x > -15 && b.x < W + 15) {
      b.y = H / 2 + Math.sign(y0 - H / 2) * BALL_R
      b.vy *= -0.15
      b.vx *= 0.3
      sfx('thud')
    }
    // The table.
    if (b.z <= 0 && b.vz < 0 && b.x >= 0 && b.x <= W && b.y >= 0 && b.y <= H) {
      b.z = 0
      b.vz = -b.vz * BOUNCE
      b.vx *= 0.97
      b.vy *= 0.97
      sfx('pop')
      const s = sideOf(b.y)
      if (s === b.by) return G.point(other(b.by), b.bounces ? 'twice' : 'net')
      b.bounces += 1
      if (b.bounces >= 2) return G.point(b.by, 'twice')
    }
    // Bats: a ball that bounced on your side meets your bat on its line.
    if (b.by === 'bot' && b.bounces === 1 && y0 < BAT_YOU && b.y >= BAT_YOU && b.z > -20 && b.z < 80) {
      if (Math.abs(b.x - G.you.x) < REACH) return yourShot()
    }
    if (b.by === 'you' && b.bounces === 1 && y0 > BAT_BOT && b.y <= BAT_BOT && b.z > -20 && b.z < 80) {
      if (Math.abs(b.x - G.zed.x) < REACH) return zedShot()
    }
    // Gone: off the table, or past a bat.
    if (b.z < -60 || b.y > BAT_YOU + 70 || b.y < BAT_BOT - 70 || b.x < -120 || b.x > W + 120) {
      if (b.bounces >= 1) return G.point(b.by, 'miss')
      return G.point(other(b.by), 'out')
    }
  }
  G.step = (dt) => {
    G.t += dt
    const k = G.keys
    const kx = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0)
    if (kx) G.drag(G.aimX + kx * KEY_SPEED * dt)
    // Your bat.
    const x0 = G.you.x
    const d = G.aimX - G.you.x
    G.you.x += Math.sign(d) * Math.min(Math.abs(d), YOU_SPEED * dt)
    G.you.v = dt > 0 ? (G.you.x - x0) / dt : 0
    G.you.swing = Math.max(0, G.you.swing - dt)
    // The zombie's bat.
    const zd = G.zed.want - G.zed.x
    G.zed.x += Math.sign(zd) * Math.min(Math.abs(zd), G.bot.speed * dt)
    G.zed.swing = Math.max(0, G.zed.swing - dt)
    if (G.phase === 'point') {
      if (G.t - G.pointAt >= POINT_S) toServe()
      return
    }
    if (G.phase === 'serve') {
      const bat = G.server === 'you' ? G.you : G.zed
      G.ball.x = bat.x
      G.ball.z = 25 + Math.abs(Math.sin((G.t - G.serveAt) * 4)) * 14
      if (G.server === 'bot' && G.t - G.serveAt >= BOT_SERVE_S) {
        G.ball.z = 25
        hit('bot', 25 + G.rand() * (W - 50), H * 0.78, SERVE_SPEED)
        G.zed.swing = SWING_S
        G.phase = 'play'
      }
      return
    }
    if (G.phase !== 'play') return
    let left = dt
    while (left > 1e-9 && G.phase === 'play') {
      const h = Math.min(SUB, left)
      sub(h)
      left -= h
    }
  }

  // --- the 3D table, the zombie, your bat ---

  const makeBat = (rubber) => {
    const bat = new THREE.Group()
    const blade = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 24), mat(rubber, { roughness: 0.8 })))
    blade.rotation.x = Math.PI / 2
    const handle = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.38, 0.08), mat(0xc79a5b)))
    handle.position.y = -0.52
    bat.add(blade, handle)
    return bat
  }

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    const tw = W * S
    const th = H * S
    const top = shadowed(new THREE.Mesh(new THREE.BoxGeometry(tw, 0.08, th), mat(0x1f4f9c, { roughness: 0.55 })))
    top.position.y = TOP - 0.04
    g.add(top)
    // White edge lines + the middle line.
    const white = new THREE.MeshBasicMaterial({ color: 0xf4f4f0 })
    const line = (w, d, x, z) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), white)
      m.rotation.x = -Math.PI / 2
      m.position.set(x, TOP + 0.002, z)
      g.add(m)
    }
    line(tw, 0.05, 0, -th / 2 + 0.025)
    line(tw, 0.05, 0, th / 2 - 0.025)
    line(0.05, th, -tw / 2 + 0.025, 0)
    line(0.05, th, tw / 2 - 0.025, 0)
    line(0.025, th, 0, 0)
    // Legs down to a dark floor (the stage's round stand is hidden).
    const metal = mat(0x2b2d33, { roughness: 0.4, metalness: 0.5 })
    for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.14, TOP - FLOOR, 0.14), metal))
      leg.position.set(lx * (tw / 2 - 0.3), (TOP + FLOOR) / 2, lz * (th / 2 - 0.5))
      g.add(leg)
    }
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 48), new THREE.MeshStandardMaterial({ color: 0x4a3a2e, roughness: 1 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = FLOOR
    floor.receiveShadow = true
    g.add(floor)
    // The net: a see-through mesh between two posts, a white top band.
    const nw = tw + 0.3
    const net = new THREE.Mesh(new THREE.PlaneGeometry(nw, NET_H * S), new THREE.MeshStandardMaterial({ color: 0x111111, transparent: true, opacity: 0.55, side: THREE.DoubleSide }))
    net.position.set(0, TOP + (NET_H * S) / 2, 0)
    const band = new THREE.Mesh(new THREE.BoxGeometry(nw, 0.05, 0.02), white)
    band.position.set(0, TOP + NET_H * S, 0)
    g.add(net, band)
    for (const k of [-1, 1]) {
      const post = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.06, NET_H * S + 0.08, 0.06), metal))
      post.position.set(k * nw / 2, TOP + (NET_H * S) / 2, 0)
      g.add(post)
    }
    // The zombie: blocky, green, standing behind the far end, bat in its right hand.
    const zed = new THREE.Group()
    const skin = mat(0x7fa86a)
    const shirt = mat(0x6d4c8f)
    const pants = mat(0x3a3f4a)
    const box = (w, h, d, m, x, y, z) => {
      const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m))
      b.position.set(x, y, z)
      zed.add(b)
      return b
    }
    // 4.4 units tall (a 176 cm zombie at this scale), feet on the floor.
    box(0.42, 1.9, 0.42, pants, -0.23, 0.95, 0)
    box(0.42, 1.9, 0.42, pants, 0.23, 0.95, 0)
    box(0.9, 1.5, 0.48, shirt, 0, 2.65, 0)
    box(0.85, 0.85, 0.85, skin, 0, 3.83, 0)
    const eyes = mat(0x1b1b1b)
    box(0.14, 0.1, 0.02, eyes, -0.18, 3.9, 0.43)
    box(0.14, 0.1, 0.02, eyes, 0.18, 3.9, 0.43)
    box(0.36, 1.3, 0.36, skin, 0.63, 2.7, 0.15).rotation.x = -0.5
    // Its right arm (on your left, it faces you) swings with the bat.
    const arm = new THREE.Group()
    arm.position.set(-0.63, 3.3, 0)
    const upper = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.3, 0.36), skin))
    upper.position.y = -0.6
    arm.add(upper)
    zed.add(arm)
    zed.position.set(0, FLOOR, Z(BAT_BOT - 40))
    g.add(zed)
    const zBat = makeBat(0x2f8a3e)
    g.add(zBat)
    // Your bat (red), the ball and its shadow on the table.
    const yBat = makeBat(0xc0392b)
    yBat.scale.setScalar(0.7) // close to your eyes, so smaller
    g.add(yBat)
    const ball = shadowed(new THREE.Mesh(new THREE.SphereGeometry(BALL_R * S * 1.6, 18, 12), mat(0xff9a2e, { roughness: 0.4 })))
    const shade = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * S * 1.5, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }))
    shade.rotation.x = -Math.PI / 2
    g.add(ball, shade)
    Object.assign(meshes, { zed, arm, zBat, yBat, ball, shade })
    stage.root.add(g)
    G.start(Math.min(BOTS.length - 1, save.beat))
    G.sync()
  }

  G.sync = () => {
    if (!meshes.ball) return
    const b = G.ball
    meshes.ball.position.set(X(b.x), Y(b.z) + BALL_R * S, Z(b.y))
    meshes.ball.visible = G.phase !== 'point' || G.t - G.pointAt < 0.5
    const over = b.x >= 0 && b.x <= W && b.y >= 0 && b.y <= H && b.z > -2
    meshes.shade.visible = meshes.ball.visible && over
    meshes.shade.position.set(X(b.x), TOP + 0.003, Z(b.y))
    // The bats sit at the ball's height when it's close, else a little above the table.
    const near = (line) => Math.max(0, 1 - Math.abs(b.y - line) / 120)
    const hz = (line) => 18 + (clamp(b.z, 0, 60) - 18) * near(line)
    const ys = G.you.swing > 0 ? Math.sin(Math.PI * (1 - G.you.swing / SWING_S)) : 0
    meshes.yBat.position.set(X(G.you.x), Y(hz(BAT_YOU)), Z(BAT_YOU) - ys * 0.5)
    meshes.yBat.rotation.set(-0.25 - ys * 0.6, 0, clamp(-G.you.v / 900, -0.5, 0.5))
    const zs = G.zed.swing > 0 ? Math.sin(Math.PI * (1 - G.zed.swing / SWING_S)) : 0
    meshes.zBat.position.set(X(G.zed.x), Y(hz(BAT_BOT)), Z(BAT_BOT) + zs * 0.5)
    meshes.zBat.rotation.set(0.25 + zs * 0.6, 0, 0)
    // The zombie walks along behind its bat (bat in its right hand, on your left).
    meshes.zed.position.x = X(G.zed.x) + 0.75
    meshes.arm.rotation.set(-1.1 - zs * 0.5, 0, -0.35)
  }

  const say = () => {
    if (!G.stage) return
    const b = name()
    const score = `${t('ahYou')} ${G.score.you} - ${G.score.bot} ${b}`
    let msg = score
    if (G.phase === 'serve') msg = `${G.server === 'you' ? t('mgTtServeYou') : t('mgTtServeZed', { b })}  ·  ${score}`
    else if (G.phase === 'point') {
      const why = t(`mgTtWhy_${G.why}`)
      msg = `${G.lastPoint === 'you' ? t('mgTtPointYou') : t('mgTtPointZed', { b })} (${why})  ·  ${score}`
    } else if (G.phase === 'won' || G.phase === 'lost') msg = G.lastLine
    G.stage.note(msg)
  }

  const handAt = new THREE.Vector3()
  G.update = (dt) => {
    G.step(dt)
    G.sync()
    // Your right hand holds the bat; the left rests.
    const hands = G.stage?.hands
    if (hands && meshes.yBat) {
      meshes.yBat.getWorldPosition(handAt)
      hands.aim('R', handAt, G.stage.camera, 0.85)
      hands.set('R', { push: G.you.swing > 0 ? 0.6 : 0.15 })
      hands.rest('L')
    }
    say()
  }

  // The pointer over the table moves your bat; a tap swings (serve / smash).
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP)
  let press = null
  G.steer = (x, y, phase) => {
    if (phase === 'cancel') { press = null; return true }
    if (phase === 'up') {
      if (press && Math.hypot(x - press.x, y - press.y) < 12 && performance.now() - press.at < 400) G.swing()
      press = null
      return true
    }
    const p = G.stage?.onPlane(x, y, plane)
    if (!p) return false
    const tx = p.x / S + W / 2
    const ty = p.z / S + H / 2
    const on = tx > -90 && tx < W + 90 && ty > -40 && ty < H + 160
    if (phase === 'down') {
      if (!on || G.phase === 'won' || G.phase === 'lost') return false
      press = { x, y, at: performance.now() }
    }
    G.drag(tx)
    return true
  }

  G.key = (e, down) => {
    if (/^(Arrow(Left|Right)|Key[AD])$/.test(e.code)) {
      if (down) G.keys.add(e.code)
      else G.keys.delete(e.code)
      return true
    }
    if (down && !e.repeat && (e.code === 'Space' || e.code === 'Enter')) {
      if (G.phase === 'won' || G.phase === 'lost') G.start()
      else if (e.code === 'Space') G.swing()
      return true
    }
    return e.code === 'Space'
  }

  G.dispose = () => {
    G.stage = null
    for (const k of Object.keys(meshes)) delete meshes[k]
  }
  return G
}

export function tennisCard() {
  return t('mgWins', { n: loadTennis().wins })
}
