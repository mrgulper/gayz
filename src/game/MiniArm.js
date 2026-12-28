// Arm Wrestling in the Minigames tab, in 3D (2026-12-11, batch 6 of the
// Minigames move - docs/notes/minigames.md). It used to be a flat pop-up at
// a camp table (CampArmWrestle.js, 2026-12-03); the rules are the same.
//
// - A table with two red elbow pads. Your arm comes from your side, a
//   blocky zombie sits across with its arm up; the hands lock in the
//   middle and lean to whoever's winning (`pos` -1 = pinned .. +1 = you win).
// - Pick a bot with the buttons (BOTS: easy -> hard; beat one to unlock
//   the next). After a 3-2-1, a marker slides along the bar in front of
//   you. Tap (the stage, Space / Enter or Tap!) while it's in the green to
//   push; the gold middle pushes harder. A miss lets the bot slam you back.
//   The bot pushes all the time; the hardest one has surges ("Grrr!").
// - No coins (coins only exist inside a zombie run): wins and the bots
//   you've beaten are kept on this device in ARM_KEY (the camp table's
//   key, so old progress carries over); the card shows your wins.
//   Untrusted when read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { textSprite } from './MiniText.js'

export const ARM_KEY = 'gayz-armwrestle-v1'
// speed: bar widths a second; zone: green width (0..1); push: bot's push a
// second; surge: seconds between surges (0 = none). (coins: the old camp
// pay, unused here.)
export const BOTS = [
  { id: 'rotter', speed: 0.8, zone: 0.26, push: 0.035, surge: 0, shirt: 0x6a7f8f, size: 1 },
  { id: 'bob', speed: 1.15, zone: 0.19, push: 0.05, surge: 0, shirt: 0x2f6fbf, size: 1.12 },
  { id: 'crusher', speed: 1.5, zone: 0.14, push: 0.065, surge: 4, shirt: 0x8a2c22, size: 1.28 },
]
export const GOOD_PUSH = 0.13
export const PERFECT_PUSH = 0.2
export const PERFECT_PART = 0.4 // the middle 40% of the zone is gold
export const MISS_SLAM = 0.06
export const READY_S = 1.5
export const SURGE_S = 1
export const SURGE_WARN_S = 0.6
const TAP_GAP = 0.12 // s between taps (holding a key doesn't count twice)
const MAX_N = 1e6

const BAR_W = 7
// First person: the bar hangs up behind the zombie, like a scoreboard,
// so your arms never cover it.
const BAR_Y = 5.8
const BAR_Z = -4.4
const ARM_L = 2.2

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export function loadArm() {
  const out = { beat: 0, wins: 0, day: '', paid: [] }
  try {
    const v = JSON.parse(localStorage.getItem(ARM_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x, max) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(max, k)) : 0
    }
    out.beat = n(v.beat, BOTS.length)
    out.wins = n(v.wins, MAX_N)
    // (day / paid were the camp's daily coin list; kept as they were.)
    out.day = typeof v.day === 'string' ? v.day.slice(0, 12) : ''
    out.paid = Array.isArray(v.paid) ? v.paid.filter((id) => BOTS.some((b) => b.id === id)).slice(0, BOTS.length) : []
  } catch { /* broken = fresh */ }
  return out
}

function saveArm(v) {
  try { localStorage.setItem(ARM_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// Where the marker is (0..1) after tm seconds at `speed` bar widths a
// second, bouncing off both ends.
export function markerAt(tm, speed) {
  const k = (tm * speed) % 2
  return k <= 1 ? k : 2 - k
}

// How good a tap is with the marker at m and the zone {c, w}.
export function judge(m, zone) {
  const off = Math.abs(m - zone.c)
  if (off <= (zone.w * PERFECT_PART) / 2) return 'perfect'
  if (off <= zone.w / 2) return 'good'
  return 'miss'
}

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra })
const shadowed = (m) => {
  m.castShadow = true
  m.receiveShadow = true
  return m
}

export function makeArm(rand = Math.random) {
  const save = loadArm()
  const G = {
    id: 'arm',
    title: t('awTitle'),
    help: t('mgAwHelp'),
    waitStart: true,
    // First person (2026-12-12): you sit at your end of the table, your
    // own right hand locked with the zombie's, your left gripping the edge.
    view: { fp: { eye: [0.3, 3.4, 5.4], at: [0, 3, -1.5], fov: 60, turn: 0.45 } },
    lib: { ARM_KEY, BOTS, GOOD_PUSH, PERFECT_PUSH, PERFECT_PART, MISS_SLAM, READY_S, SURGE_S, markerAt, judge, loadArm },
    stage: null,
    bot: BOTS[0],
    t: 0,
    play: 0, // seconds since GO
    phase: 'ready', // ready -> pull -> won | lost
    pos: 0,
    mark: 0,
    zone: { c: 0.5, w: BOTS[0].zone },
    surging: false,
    surgeWarn: false,
    lastTap: -1,
    flash: null,
    taps: { perfect: 0, good: 0, miss: 0 },
    wins: save.wins,
    line: t('awHelp'),
    rand,
  }
  let arms = null
  let myArm = null // the table's arm on your side (hidden in first person)
  let lock = null // the two locked hands
  const lockAt = new THREE.Vector3()
  const edgeAt = new THREE.Vector3(-2.3, 0.5, 1.9) // the table's front-left edge
  let zoneMesh = null
  let goldMesh = null
  let marker = null
  let big = null
  let word = null
  let botBody = null
  let botParts = null
  let botTag = null
  // Bots you can pick: every one you've beaten, plus the next.
  G.unlocked = (i) => i <= Math.min(BOTS.length - 1, loadArm().beat)
  const name = (b) => t(`awBot_${b.id}`)
  const newZone = () => {
    const w = G.bot.zone
    // Somewhere new along the bar, never right where the old one was.
    let c = 0.5
    for (let i = 0; i < 6; i++) {
      c = w / 2 + G.rand() * (1 - w)
      if (Math.abs(c - G.zone.c) > w) break
    }
    G.zone = { c, w }
  }
  const buttons = () => {
    if (!G.stage) return
    const list = BOTS.map((b, i) => ({ label: G.unlocked(i) ? name(b) : t('awLocked'), act: () => G.start(i), on: b === G.bot, pick: true }))
    list.push({ label: G.phase === 'won' || G.phase === 'lost' ? t('awAgain') : t('awTap'), act: () => act(), on: false })
    G.stage.buttons(list)
  }
  // The bot across the table: its shirt and size.
  const dressBot = () => {
    if (!botBody) return
    botParts.shirt.color.setHex(G.bot.shirt)
    botBody.scale.setScalar(G.bot.size)
    botTag.setText(name(G.bot))
    botTag.position.y = 0.4 + 3.6 * G.bot.size
  }
  // Start (or restart) a match against bot i.
  G.start = (i = BOTS.indexOf(G.bot)) => {
    if (!G.unlocked(i)) return false
    G.bot = BOTS[i]
    Object.assign(G, { t: 0, play: 0, phase: 'ready', pos: 0, zone: { c: 0.5, w: G.bot.zone }, surging: false, surgeWarn: false, lastTap: -1, flash: null, taps: { perfect: 0, good: 0, miss: 0 }, line: t('awHelp') })
    newZone()
    dressBot()
    buttons()
    return true
  }
  const finish = (won) => {
    G.phase = won ? 'won' : 'lost'
    G.surging = false
    G.surgeWarn = false
    if (won) {
      const v = loadArm()
      const i = BOTS.indexOf(G.bot)
      v.wins = Math.min(MAX_N, v.wins + 1)
      const first = v.beat <= i
      v.beat = Math.max(v.beat, i + 1)
      saveArm(v)
      G.wins = v.wins
      G.line = t('mgAwWin', { b: name(G.bot) })
      if (first && i + 1 < BOTS.length) G.line += ` ${t('awUnlock', { b: name(BOTS[i + 1]) })}`
      sfx(first && i === BOTS.length - 1 ? 'firework' : 'chime')
    } else {
      G.line = t('awLose', { b: name(G.bot) })
      sfx('crumble')
    }
    buttons()
  }
  // A tap. -> 'perfect' | 'good' | 'miss', or null if not pulling.
  G.tap = () => {
    if (G.phase !== 'pull') return null
    if (G.lastTap >= 0 && G.t - G.lastTap < TAP_GAP) return null
    G.lastTap = G.t
    const k = judge(G.mark, G.zone)
    G.taps[k] += 1
    G.flash = { k, at: G.t }
    if (k === 'miss') {
      G.pos -= MISS_SLAM
      sfx('pop')
    } else {
      G.pos += k === 'perfect' ? PERFECT_PUSH : GOOD_PUSH
      newZone()
      sfx('thud')
    }
    G.pos = Math.max(-1, Math.min(1, G.pos))
    if (G.pos >= 1) finish(true)
    else if (G.pos <= -1) finish(false)
    return k
  }
  const act = () => (G.phase === 'won' || G.phase === 'lost' ? G.start() : G.tap())
  G.act = act
  G.step = (dt) => {
    G.t += dt
    if (G.phase === 'ready') {
      if (G.t >= READY_S) {
        G.phase = 'pull'
        G.play = 0
      }
      return
    }
    if (G.phase !== 'pull') return
    G.play += dt
    G.mark = markerAt(G.play, G.bot.speed)
    // The hard bot's surges: a warning, then a second of double push.
    const S = G.bot.surge
    if (S) {
      const into = G.play % S
      G.surging = G.play >= S && into < SURGE_S
      G.surgeWarn = !G.surging && into > S - SURGE_WARN_S
    }
    G.pos -= G.bot.push * (G.surging ? 2 : 1) * dt
    if (G.pos <= -1) {
      G.pos = -1
      finish(false)
    }
  }

  // --- the 3D table ---

  G.build = (stage) => {
    G.stage = stage
    const g = new THREE.Group()
    // The arm wrestling table: a thick top on the stage's table, two pads.
    const top = shadowed(new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.5, 4), mat(0x6b4321)))
    top.position.set(0, 0.25, 0)
    g.add(top)
    const pad = mat(0xc8282e)
    for (const z of [1.1, -1.1]) {
      const p = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 1.1), pad))
      p.position.set(0, 0.55, z)
      g.add(p)
    }
    // The win pads at each side: green on the bot's (you win), red on yours.
    const winPad = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 1.2), mat(0x5bbf4a)))
    winPad.position.set(2.1, 0.57, 0)
    const losePad = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 1.2), mat(0xc8282e)))
    losePad.position.set(-2.1, 0.57, 0)
    g.add(winPad, losePad)
    // The two arms, elbows on the pads, hands locked above the middle. The
    // whole pair leans round the line between the elbows.
    arms = new THREE.Group()
    arms.position.set(0, 0.6, 0)
    const arm = (z, color) => {
      const a = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.55, ARM_L, 0.55), mat(color)))
      const tilt = Math.asin(Math.abs(z) / ARM_L)
      a.rotation.x = z > 0 ? -tilt : tilt
      a.position.set(0, (ARM_L / 2) * Math.cos(tilt), z / 2)
      return a
    }
    myArm = arm(1.1, 0xe8b48a)
    arms.add(myArm, arm(-1.1, 0x6aa84f))
    const hands = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.7), mat(0x8fae6a)))
    hands.position.set(0, Math.sqrt(ARM_L * ARM_L - 1.21), 0)
    arms.add(hands)
    lock = hands
    g.add(arms)
    // The zombie across: shirt, head, a free arm resting on the table.
    botBody = new THREE.Group()
    const shirt = mat(BOTS[0].shirt)
    const skin = mat(0x6aa84f)
    const torso = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2, 2.2, 1), shirt))
    torso.position.set(0, 1.4, 0)
    const head = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), skin))
    head.position.set(0, 3.1, 0)
    const eyes = new THREE.MeshBasicMaterial({ color: 0xff4040 })
    for (const x of [-0.28, 0.28]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.05), eyes)
      e.position.set(x, 3.2, 0.61)
      botBody.add(e)
    }
    const rest = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 1.6), skin))
    rest.position.set(-1.2, 0.3, 0.8)
    botBody.add(torso, head, rest)
    botBody.position.set(0, 0.2, -2.9)
    g.add(botBody)
    botParts = { shirt }
    botTag = textSprite(name(G.bot), { w: 384, h: 80, size: 46, scale: 2.4 })
    botTag.position.set(-2.4, 5.1, -2.9) // beside its head, clear of the bar
    g.add(botTag)
    // The timing bar in front of you: the green zone, its gold middle, the marker.
    const bar = new THREE.Group()
    const back = new THREE.Mesh(new THREE.BoxGeometry(BAR_W + 0.24, 0.36, 0.3), mat(0x1c1c22))
    bar.add(back)
    zoneMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 0.38, 0.34), new THREE.MeshStandardMaterial({ color: 0x3f9a3a, roughness: 0.5 }))
    goldMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 0.4, 0.36), new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.4 }))
    marker = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 0.44), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    bar.add(zoneMesh, goldMesh, marker)
    bar.position.set(0, BAR_Y, BAR_Z)
    g.add(bar)
    // Big words over the table (3-2-1, GO, Grrr!, the result), the last tap's word.
    big = textSprite('', { w: 512, h: 128, size: 84, back: null, scale: 4 })
    big.position.set(0, 4.4, 0)
    word = textSprite('', { w: 384, h: 96, size: 60, back: null, scale: 2.4 })
    word.position.set(0, BAR_Y - 0.8, BAR_Z)
    g.add(big, word)
    // A tap anywhere over the table (not a drag) = Tap!
    const tapPad = new THREE.Mesh(new THREE.SphereGeometry(8, 16, 10), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }))
    tapPad.position.y = 1
    stage.pickable(tapPad, 'tap')
    g.add(tapPad)
    stage.root.add(g)
    // Open on the hardest bot you can play.
    G.start(Math.min(BOTS.length - 1, save.beat))
  }

  G.pick = (d) => {
    if (d === 'tap') act()
  }

  G.update = (dt) => {
    G.step(dt)
    if (!G.stage) return
    // Lean: pos +1 pins the bot's hand onto the green pad (+x).
    const lean = -G.pos * 1.15 + (G.phase === 'pull' ? Math.sin(G.t * 23) * 0.012 : 0)
    arms.rotation.z += (lean - arms.rotation.z) * Math.min(1, dt * 14)
    // The bar.
    const z = G.zone
    zoneMesh.scale.x = z.w * BAR_W
    zoneMesh.position.x = (z.c - 0.5) * BAR_W
    goldMesh.scale.x = z.w * PERFECT_PART * BAR_W
    goldMesh.position.x = zoneMesh.position.x
    marker.position.x = (G.mark - 0.5) * BAR_W
    // The zombie grunts and leans in when it surges.
    botBody.rotation.x = G.surging ? 0.12 + Math.sin(G.t * 30) * 0.03 : 0
    // First person: your own right hand holds the zombie's (it follows the
    // lean), and shoves in for a moment on a good tap; the left hand
    // grips the table's edge and squeezes in when the zombie surges.
    const hands = G.stage.hands
    myArm.visible = !hands
    if (hands) {
      lock.getWorldPosition(lockAt)
      hands.aim('R', lockAt, G.stage.camera, 1)
      const shove = G.flash && G.flash.k !== 'miss' && G.t - G.flash.at < 0.15
      hands.set('R', { push: shove ? 0.85 : 0.6 })
      hands.aim('L', edgeAt, G.stage.camera, 0.9)
      hands.set('L', { push: G.surging ? 0.15 : 0 })
    }
    let b = ''
    let c = '#ffffff'
    if (G.phase === 'ready') b = G.t < READY_S - 0.3 ? String(Math.ceil((READY_S - 0.3 - G.t) / ((READY_S - 0.3) / 3))) : t('awGo')
    else if (G.phase === 'won') { b = t('awWinBig'); c = '#ffd23f' }
    else if (G.phase === 'lost') { b = t('awLoseBig'); c = '#ff6b6b' }
    else if (G.surging || G.surgeWarn) { b = t('awGrr'); c = '#ff6b6b' }
    big.visible = !!b
    big.setText(b, c)
    if (G.flash && G.t - G.flash.at < 0.8) {
      const a = G.t - G.flash.at
      word.visible = true
      word.setText(t(`awTap_${G.flash.k}`), G.flash.k === 'perfect' ? '#ffd23f' : G.flash.k === 'good' ? '#9cff8a' : '#ff6b6b')
      word.position.y = BAR_Y - 0.9 - a * 0.6 // under the bar, dropping away
    } else word.visible = false
    const ahead = Math.round(G.pos * 100)
    G.stage.note(`${t('awYou')} ${ahead > 0 ? '+' : ''}${ahead}% · ${name(G.bot)}  ·  ${G.line}`)
  }

  G.key = (e, down) => {
    if (e.code !== 'Space' && e.code !== 'Enter') return false
    if (down && !e.repeat) act()
    return true
  }

  G.dispose = () => {
    G.stage = null
    arms = myArm = lock = zoneMesh = goldMesh = marker = big = word = botBody = botParts = botTag = null
  }
  return G
}

// The card's line: your wins.
export function armCard() {
  return t('mgWins', { n: loadArm().wins })
}
