// Horseshoes in the Minigames tab, in 3D (2026-12-11, batch 5 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp sand pit (CampHorseshoes.js, 2026-12-05); the rules are the same.
//
// - A sand pit with a stake at the far end of a strip of grass, a white
//   throwing line near you. You and two bots (Rusty, Moss - each a random
//   skill a game) take turns, SHOES shoes each an inning, INNINGS innings.
// - A toss is two taps (a tap on the stage, Space / Enter or the button):
//   the first locks the aim (the arrow swaying left and right), the second
//   the power (the bar beside the line going up and down; the white mark
//   on it lands right on the stake). Drag to turn the view.
// - Where it lands (`scoreAt`, px from the stake): RINGER px or closer = a
//   ringer, 3 points; CLOSE px or closer (the dashed circle) = 1.
// - Most points after the last inning wins (a tie is a tie).
// - No coins (coins only exist inside a zombie run): your wins are kept on
//   this device in SHOE_KEY (the camp pit's key, so old wins carry over)
//   and shown on the card. Untrusted when read.
// Every number is a guess. Rules units are the old pop-up's pixels (seen
// from above, y down = towards you); the 3D pit is S units a pixel.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const SHOE_KEY = 'gayz-horseshoes-v1'
export const SHOES = 2 // each an inning
export const INNINGS = 4
export const RINGER = 9 // px from the stake
export const CLOSE = 30
export const BOT_IDS = ['rusty', 'moss']

export const W = 300
export const STAKE = { x: W / 2, y: 60 }
export const FROM = { x: W / 2, y: 300 } // where tosses start
export const REACH = 320 // how far full power goes (px)
export const PERFECT = (FROM.y - STAKE.y) / REACH // the power that lands on the stake
export const SWAY = 0.24 // the aim arrow's swing (radians)
const SWAY_SPEED = 2.1
const POWER_PERIOD = 2.4 // the power bar, up and back (s)
const FLY_S = 0.8
const MAX_N = 99999

const S = 1 / 30 // 3D units a pixel
const X = (px) => (px - W / 2) * S
const Z = (py) => (py - 180) * S
const BAR_X = 2.8
const BAR_Z = Z(FROM.y) - 4.2 // in first person: up ahead, clear of your hand
const BAR_H = 3

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// Points for a shoe landing at (x, y).
export function scoreAt(x, y) {
  const d = Math.hypot(x - STAKE.x, y - STAKE.y)
  return d <= RINGER ? 3 : d <= CLOSE ? 1 : 0
}

// Where a toss with this aim (radians, 0 = straight) and power (0..1) lands.
export function landAt(aim, power) {
  const d = Math.max(0, Math.min(1, power)) * REACH
  return { x: FROM.x + Math.sin(aim) * d, y: FROM.y - Math.cos(aim) * d }
}

// The aim arrow and the power bar at time tm (s).
export function aimAt(tm) {
  return SWAY * Math.sin(tm * SWAY_SPEED)
}
export function powerAt(tm) {
  const u = (tm / POWER_PERIOD) % 1
  return u < 0.5 ? u * 2 : 2 - u * 2
}

export function loadShoes() {
  const out = { wins: 0, ringers: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(SHOE_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(MAX_N, k)) : 0
    }
    out.wins = n(v.wins)
    out.ringers = n(v.ringers)
  } catch { /* junk: start over */ }
  return out
}

function saveShoes(v) {
  try { localStorage.setItem(SHOE_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

const COLORS = { me: 0xff6fb5, rusty: 0xf2a33a, moss: 0x5bbf4a }
const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}

function nameTag(text) {
  const cv = document.createElement('canvas')
  cv.width = 256
  cv.height = 64
  const ctx = cv.getContext('2d')
  ctx.font = 'bold 34px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'
  ctx.fillRect(28, 6, 200, 52)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(text, 128, 33)
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }))
  sp.scale.set(1.6, 0.4, 1)
  return sp
}

export function makeShoes() {
  const G = {
    id: 'shoes',
    title: t('hsTitle'),
    help: t('mgHsHelp'),
    // First person (2026-12-12): you stand behind the line, your shoe in
    // your hand, looking down the pitch at the stake.
    view: { fp: { eye: [0.3, 3.2, Z(FROM.y) + 3.4], at: [0, 0.2, -2.6], fov: 58, turn: 0.45 } },
    lib: { SHOE_KEY, SHOES, INNINGS, RINGER, CLOSE, BOT_IDS, STAKE, FROM, PERFECT, scoreAt, landAt, aimAt, powerAt, loadShoes },
    stage: null,
    t: 0,
    phase: 'aim', // aim -> power -> fly (-> bots) ... -> done
    order: ['me', ...BOT_IDS],
    turn: 0, // whose turn (index in order)
    shoe: 0, // how many shoes they've thrown this inning
    inning: 1,
    score: { me: 0, rusty: 0, moss: 0 },
    skill: {}, // bot -> how steady (0..1)
    down: [], // shoes lying in the pit this inning: { who, x, y, rot, mesh }
    fly: null,
    aim: 0,
    aim0: 0, // when the arrow started swinging
    pow0: 0,
    ringers: 0,
    nextBot: 0,
    wins: loadShoes().wins,
    line: t('hsYourTurn', { n: 1 }),
    result: null,
  }
  const rollSkills = () => {
    for (const b of BOT_IDS) G.skill[b] = 0.35 + Math.random() * 0.55
  }
  rollSkills()
  let shoeGeo = null
  let shoeMats = null
  let flyMesh = null
  let arrow = null
  let bar = null
  let barFill = null
  let held = null
  let handShoe = null // your next shoe, in your hand (first person)
  const handAt = new THREE.Vector3()
  G.aimNow = () => aimAt(G.t - G.aim0)
  G.powerNow = () => powerAt(G.t - G.pow0)
  const name = (who) => (who === 'me' ? t('hsYou') : t(`hsBot_${who}`))
  const buttons = () => {
    const label = G.phase === 'done' ? t('hsAgain') : G.phase === 'power' ? t('hsToss') : t('hsAim')
    G.stage?.buttons([{ label, act: () => G.tap(), on: G.phase === 'power' || G.phase === 'done' }])
  }
  const newShoe = (who) => {
    const m = shadowed(new THREE.Mesh(shoeGeo, shoeMats[who]))
    G.stage.root.add(m)
    return m
  }
  const clearDown = () => {
    for (const s of G.down) s.mesh?.removeFromParent()
    G.down = []
  }
  const finish = () => {
    G.phase = 'done'
    const me = G.score.me
    const top = Math.max(...BOT_IDS.map((b) => G.score[b]))
    const v = loadShoes()
    v.ringers = Math.min(MAX_N, v.ringers + G.ringers)
    if (me > top) {
      v.wins = Math.min(MAX_N, v.wins + 1)
      G.line = t('mgHsWin', { n: me })
      sfx('chime')
    } else if (me === top) G.line = t('hsTie', { n: me })
    else {
      const who = BOT_IDS.find((b) => G.score[b] === top)
      G.line = t('hsLose', { name: name(who), n: top })
    }
    G.wins = v.wins
    saveShoes(v)
    G.result = me > top ? 'win' : me === top ? 'tie' : 'lose'
    buttons()
  }
  // The next shoe: whose is it, and has the game ended?
  const next = () => {
    G.shoe += 1
    if (G.shoe >= SHOES) {
      G.shoe = 0
      G.turn += 1
      if (G.turn >= G.order.length) {
        G.turn = 0
        G.inning += 1
        clearDown()
        if (G.inning > INNINGS) return finish()
      }
    }
    if (G.order[G.turn] === 'me') {
      G.phase = 'aim'
      G.aim0 = G.t
      G.line = t('hsYourTurn', { n: G.shoe + 1 })
    } else {
      G.phase = 'bot'
      G.nextBot = G.t + 0.6
      G.line = t('hsBotTurn', { name: name(G.order[G.turn]) })
    }
    buttons()
  }
  // A shoe lands: score it, leave it in the pit.
  const land = (who, at) => {
    const pts = scoreAt(at.x, at.y)
    G.score[who] += pts
    if (who === 'me' && pts === 3) G.ringers += 1
    const s = { who, x: at.x, y: at.y, rot: Math.random() * 6, mesh: null }
    if (G.stage && shoeGeo) {
      s.mesh = newShoe(who)
      s.mesh.rotation.set(-Math.PI / 2, 0, s.rot)
      s.mesh.position.set(X(at.x), pts === 3 ? 0.14 : 0.1, Z(at.y))
    }
    G.down.push(s)
    G.landLine = `${name(who)}: ${pts === 3 ? t('hsRinger') : pts ? '+1' : t('hsMissShort')}`
    sfx(pts === 3 ? 'clank' : 'thud')
    return pts
  }
  // Toss one (anyone's). Lands at once with `now`, else after FLY_S.
  const toss = (who, aim, power, now) => {
    const to = landAt(aim, power)
    if (now) {
      const pts = land(who, to)
      next()
      return pts
    }
    G.phase = 'fly'
    G.fly = { who, to, t: 0 }
    if (flyMesh) flyMesh.material = shoeMats[who]
    sfx('whoosh')
    buttons()
    return null
  }
  // A bot's toss: aim and power off by its (lack of) steadiness.
  G.botToss = (now = false) => {
    const who = G.order[G.turn]
    if (G.phase !== 'bot' || who === 'me') return null
    const wob = 1.15 - G.skill[who]
    const r = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5
    return toss(who, r() * 0.16 * wob, PERFECT + r() * 0.12 * wob, now)
  }
  // Your tap: lock the aim, then the power (throws). `now` lands it at once
  // (tests). -> the points when it lands at once, else null.
  G.tap = (now = false) => {
    if (G.phase === 'aim') {
      G.aim = G.aimNow()
      G.phase = 'power'
      G.pow0 = G.t
      G.line = t('hsPowerTip')
      buttons()
      return null
    }
    if (G.phase === 'power') return toss('me', G.aim, G.powerNow(), now)
    if (G.phase === 'done') G.again()
    return null
  }
  // Tests: toss with a set aim and power, landing at once.
  G.tossMe = (aim, power) => {
    if (G.phase !== 'aim' && G.phase !== 'power') return null
    return toss('me', aim, power, true)
  }
  G.again = () => {
    clearDown()
    Object.assign(G, { phase: 'aim', turn: 0, shoe: 0, inning: 1, score: { me: 0, rusty: 0, moss: 0 }, fly: null, ringers: 0, aim0: G.t, result: null, line: t('hsYourTurn', { n: 1 }), landLine: '' })
    rollSkills()
    buttons()
  }
  G.step = (dt) => {
    G.t += dt
    if (G.fly) {
      G.fly.t += dt
      if (G.fly.t >= FLY_S) {
        const f = G.fly
        G.fly = null
        land(f.who, f.to)
        next()
      }
    } else if (G.phase === 'bot' && G.t >= G.nextBot) G.botToss()
  }

  // --- the 3D pit ---

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    // A strip of grass, the sand pit at the far end in a wooden frame.
    const grass = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.06, 13), mat(0x4f7a3a, { roughness: 1 }))
    grass.position.set(0, 0.03, -0.6)
    grass.receiveShadow = true
    const sand = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.08, 3.7), mat(0xe2c98a, { roughness: 1 }))
    sand.position.set(0, 0.06, Z(65))
    sand.receiveShadow = true
    g.add(grass, sand)
    const wood = mat(0x7a5230)
    for (const [w, d, x, z] of [[4.9, 0.16, 0, Z(65) - 1.92], [4.9, 0.16, 0, Z(65) + 1.92], [0.16, 3.7, -2.37, Z(65)], [0.16, 3.7, 2.37, Z(65)]]) {
      const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, d), wood))
      b.position.set(x, 0.11, z)
      g.add(b)
    }
    const stake = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.9, 10), mat(0x8c8f94, { metalness: 0.6, roughness: 0.4 })))
    stake.position.set(X(STAKE.x), 0.5, Z(STAKE.y))
    g.add(stake)
    // The "close" circle: dashes on the sand.
    const dash = new THREE.MeshBasicMaterial({ color: 0x6a4a28 })
    for (let i = 0; i < 18; i++) {
      const a = new THREE.Mesh(new THREE.RingGeometry(CLOSE * S - 0.04, CLOSE * S, 4, 1, (i / 18) * Math.PI * 2, Math.PI / 18), dash)
      a.rotation.x = -Math.PI / 2
      a.position.set(X(STAKE.x), 0.105, Z(STAKE.y))
      g.add(a)
    }
    // The throwing line.
    const lineMesh = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.02, 0.1), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    lineMesh.position.set(0, 0.07, Z(FROM.y) + 0.45)
    g.add(lineMesh)
    // The two bots stand beside the line, blocky, in their colours.
    BOT_IDS.forEach((b, i) => {
      const x = -2.7 - i * 1.3
      const body = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.4), mat(COLORS[b])))
      body.position.set(x, 0.85, Z(FROM.y) - 1.2)
      const head = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat(0x7fa36a)))
      head.position.set(x, 1.55, Z(FROM.y) - 1.2)
      const legs = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.3), mat(0x3a3f55)))
      legs.position.set(x, 0.2, Z(FROM.y) - 1.2)
      const tag = nameTag(name(b))
      tag.position.set(x, 2.2, Z(FROM.y) - 1.2)
      g.add(body, head, legs, tag)
    })
    // Shoes: an open ring, one colour each player.
    shoeGeo = new THREE.TorusGeometry(0.3, 0.06, 8, 18, Math.PI * 1.6)
    shoeMats = {}
    for (const [who, c] of Object.entries(COLORS)) shoeMats[who] = mat(c, { metalness: 0.4, roughness: 0.45 })
    held = shadowed(new THREE.Mesh(shoeGeo, shoeMats.me))
    flyMesh = shadowed(new THREE.Mesh(shoeGeo, shoeMats.me))
    g.add(held, flyMesh)
    // Your aim arrow at the line, and the power bar beside it.
    arrow = new THREE.Group()
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff })
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 2.2), white)
    shaft.position.z = -1.1
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 12), white)
    tip.rotation.x = -Math.PI / 2
    tip.position.z = -2.3
    arrow.add(shaft, tip)
    arrow.position.set(X(FROM.x), 0.1, Z(FROM.y))
    g.add(arrow)
    bar = new THREE.Group()
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.34, BAR_H, 0.2), mat(0x1c1c22))
    back.position.y = BAR_H / 2
    barFill = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1, 0.22), new THREE.MeshBasicMaterial({ color: 0x8fd16a }))
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.26), white)
    mark.position.y = BAR_H * PERFECT
    bar.add(back, barFill, mark)
    bar.position.set(BAR_X, 0.06, BAR_Z)
    g.add(bar)
    // A tap anywhere over the table (not a drag) = your tap.
    const tapPad = new THREE.Mesh(new THREE.CircleGeometry(7.4, 32), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))
    tapPad.rotation.x = -Math.PI / 2
    tapPad.position.y = 0.5
    stage.pickable(tapPad, 'tap')
    g.add(tapPad)
    stage.root.add(g)
    buttons()
  }

  G.pick = (d) => {
    if (d === 'tap') G.tap()
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    const mine = G.phase === 'aim' || G.phase === 'power'
    arrow.visible = mine
    if (mine) arrow.rotation.y = -(G.phase === 'aim' ? G.aimNow() : G.aim)
    bar.visible = mine
    const p = G.phase === 'power' ? G.powerNow() : 0
    barFill.visible = p > 0.01
    barFill.scale.y = Math.max(0.01, p * BAR_H)
    barFill.position.y = (p * BAR_H) / 2
    barFill.material.color.setHex(p > PERFECT + 0.06 ? 0xe0302a : p > PERFECT - 0.06 ? 0xffd23f : 0x8fd16a)
    // The next shoe, held at the line; one in the air arcs over, spinning.
    const who = G.order[G.turn] || 'me'
    held.visible = G.phase !== 'done' && !G.fly && !mine
    held.material = shoeMats[who]
    held.position.set(X(FROM.x), 0.9 + Math.sin(G.t * 2.4) * 0.05, Z(FROM.y) + 0.2)
    held.rotation.set(0.2, 0, 0)
    flyMesh.visible = !!G.fly
    if (G.fly) {
      const u = Math.min(1, G.fly.t / FLY_S)
      // Yours leaves from your hand (down and right of your eyes).
      const me = G.fly.who === 'me'
      const fx = X(FROM.x) + (me ? 0.7 : 0)
      const fz = Z(FROM.y) + (me ? 1.6 : 0)
      const fy = me ? 1.9 : 0.9
      flyMesh.position.set(fx + (X(G.fly.to.x) - fx) * u, fy + (0.1 - fy) * u + Math.sin(u * Math.PI) * 3.2, fz + (Z(G.fly.to.y) - fz) * u)
      flyMesh.rotation.set(-Math.PI / 2 + Math.sin(u * Math.PI) * 0.5, 0, u * 9)
    }
    // Your right hand: your shoe in it on your turn, pointing where the
    // arrow points, pulled back as the power goes up, swung on a toss.
    const hands = G.stage.hands
    if (hands) {
      if (!handShoe) {
        handShoe = new THREE.Mesh(shoeGeo, shoeMats.me)
        handShoe.scale.setScalar(0.3)
        handShoe.position.y = -0.07
      }
      hands.hold('R', handShoe)
      handShoe.visible = mine
      const a = G.phase === 'aim' ? G.aimNow() : G.aim
      handAt.set(X(FROM.x) + Math.sin(a) * 2.3, 0.1, Z(FROM.y) - Math.cos(a) * 2.3)
      const swung = G.fly?.who === 'me' && G.fly.t < 0.3
      if (mine || swung) {
        hands.aim('R', handAt, G.stage.camera, 0.35)
        hands.set('R', { y: Math.max(-0.95, hands.arms.R.want.y - p * 0.18), push: swung ? 1 : 0.1 - p * 0.1 })
      } else hands.rest('R') // the bots' turns: you wait
    }
    const board = t('hsBoard', { i: Math.min(G.inning, INNINGS), n: INNINGS, a: G.score.me, b: G.score.rusty, c: G.score.moss })
    const said = [G.landLine, G.line].filter(Boolean).join('  ·  ')
    G.stage.note(`${board}${said ? `  ·  ${said}` : ''}`)
  }

  G.key = (e, down) => {
    if (e.code !== 'Space' && e.code !== 'Enter') return false
    if (down && !e.repeat) G.tap()
    return true
  }

  G.dispose = () => {
    G.stage = null
    arrow = null
    bar = null
    barFill = null
    held = null
    handShoe = null
    flyMesh = null
  }
  return G
}

// The card's line: your wins against the bots.
export function shoesCard() {
  return t('mgWins', { n: loadShoes().wins })
}
