// Zombie Cards in the Minigames tab, in 3D (2026-12-11, batch 4 of the
// Minigames move - docs/notes/minigames.md). It used to be a camp table
// with a flat pop-up (CampCards.js, 2026-12-03); the rules, save, drops and
// bots are still ZombieCards.js, and cards still drop in zombie runs
// (Loot Chests, cleared waves).
//
// - Home: the three bots stand on the table (Rookie, Camper, Champion).
//   Tap one to duel it. Deck (bar button) opens your deck.
// - Deck: all 14 cards lie at the back (grey = not found yet), your 8-card
//   deck in front. Tap a card at the back to add it, a deck card to take it
//   out. Auto = the best deck.
// - Duel: real cards on the table - the bot's three lanes at the back,
//   yours in the middle, your hand fanned in front. Tap a hand card (it
//   lifts), then one of your empty lanes (they glow). Tap a card you just
//   played to take it back. Fight! (or Enter / Space) plays the round; 1-5
//   pick a hand card. Cards that get hit flash red.
// - No coins (coins only exist inside a zombie run): a win gives a card
//   (ZombieCards.claimWin) and counts on the bot.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import * as Z from './ZombieCards.js'
import { makeTouch } from './MiniHands.js'

const CW = 1.2 // a card's width
const CD = 1.7 // and length (3D units)
const LANE_X = [-1.6, 0, 1.6]
const THEM_Z = -2.3
const ME_Z = -0.25
const HAND_Z = 1.85
const FLASH_S = 0.8

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
export const cardName = (id) => t(`zcName_${id}`)
// A skill's short name: the words before its ':' ("Tank: takes..." -> "Tank").
const skillTag = (ab) => t(`zcAb_${ab}`).split(/[:：]/)[0].trim()

// One card face, drawn once per look and kept until the game closes.
function drawCard(id, { atk = null, hp = null, count = '', off = false } = {}) {
  const c = Z.CARDS[id]
  const cv = document.createElement('canvas')
  cv.width = 192
  cv.height = 272
  const x = cv.getContext('2d')
  x.fillStyle = off ? '#6a6a6a' : Z.RARITY_COLOR[c.r]
  x.fillRect(0, 0, 192, 272)
  x.fillStyle = off ? '#2a2a2a' : '#1e1a24'
  x.fillRect(10, 10, 172, 252)
  // The picture.
  x.fillStyle = off ? '#3a3a3a' : '#2e3a2a'
  x.fillRect(26, 40, 140, 120)
  if (!off) {
    x.save()
    x.translate(46, 50)
    x.scale(10, 10)
    Z.paintCardPicture(x, id)
    x.restore()
  }
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  // Cost, top left.
  x.fillStyle = '#3a8ee8'
  x.beginPath()
  x.arc(30, 30, 20, 0, Math.PI * 2)
  x.fill()
  x.fillStyle = '#fff'
  x.font = 'bold 24px system-ui, sans-serif'
  x.fillText(String(c.cost), 30, 31)
  // Name.
  x.font = 'bold 20px system-ui, sans-serif'
  x.fillText(off ? '?' : cardName(id), 96, 180, 164)
  // Skill.
  if (c.ab && !off) {
    x.font = '16px system-ui, sans-serif'
    x.fillStyle = '#ffd23f'
    x.fillText(skillTag(c.ab), 96, 205, 164)
  }
  // Attack (red) and health (green), bottom corners.
  const stat = (v, cx, color) => {
    x.fillStyle = color
    x.fillRect(cx - 24, 220, 48, 34)
    x.fillStyle = '#fff'
    x.font = 'bold 24px system-ui, sans-serif'
    x.fillText(String(v), cx, 238)
  }
  stat(atk ?? c.atk, 42, '#c8282e')
  stat(Math.max(0, hp ?? c.hp), 150, '#2f9a3a')
  if (count) {
    x.fillStyle = 'rgba(0, 0, 0, 0.75)'
    x.fillRect(120, 14, 60, 30)
    x.fillStyle = '#fff'
    x.font = 'bold 18px system-ui, sans-serif'
    x.fillText(count, 150, 30)
  }
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// A word plaque's face (camp health, bot names).
function drawPlaque(lines, color = '#c8945a') {
  const cv = document.createElement('canvas')
  cv.width = 256
  cv.height = 128
  const x = cv.getContext('2d')
  x.fillStyle = color
  x.fillRect(0, 0, 256, 128)
  x.strokeStyle = '#4a2e16'
  x.lineWidth = 8
  x.strokeRect(4, 4, 248, 120)
  x.fillStyle = '#1a120a'
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.font = 'bold 34px system-ui, sans-serif'
  x.fillText(lines[0], 128, lines[1] ? 44 : 64, 236)
  if (lines[1]) {
    x.font = 'bold 26px system-ui, sans-serif'
    x.fillText(lines[1], 128, 90, 236)
  }
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function makeCards(rand = Math.random) {
  const G = {
    id: 'cards',
    title: t('zcTitle'),
    help: t('mgZcHelp'),
    // First person (2026-12-12): you stand at the table looking down at
    // the cards; your right hand reaches to what you tap and hovers over
    // the card you picked up, your left one slaps the table on Fight.
    view: { fp: { eye: [0, 6.6, 7.0], at: [0, 0, -0.6], fov: 60, turn: 0.45 } },
    lib: Z,
    stage: null,
    screen: 'home', // home | deck | duel
    duel: null,
    sel: -1, // the picked hand card
    data: Z.loadCards(),
    lastHits: [],
    flashAt: -9,
    t: 0,
    line: '',
    prize: null,
  }
  const texCache = new Map()
  let group = null
  let flashers = [] // [{ mat, who, lane }] - lit red after a hit
  let lastNote = ''
  let spots = new Map() // what each tap lands on (for your hand), by its pick data
  let selMesh = null // the picked hand card (your hand hovers over it)
  const tapR = makeTouch('R')
  const tapL = makeTouch('L', { time: 0.3, push: 0.5, follow: 0.6 })
  const spotKey = (d) => JSON.stringify(d)

  const tex = (key, make) => {
    if (!texCache.has(key)) texCache.set(key, make())
    return texCache.get(key)
  }
  const cardTex = (id, o = {}) => tex(`c|${id}|${o.atk ?? ''}|${o.hp ?? ''}|${o.count || ''}|${o.off ? 1 : 0}`, () => drawCard(id, o))
  const msg = (key, vars) => { G.line = t(key, vars) }

  // --- drawing the table (rebuilt on every change) ---

  const clear = () => {
    if (!group) return
    group.traverse((o) => {
      G.stage?.unpick(o)
      o.geometry?.dispose?.()
      for (const m of [].concat(o.material || [])) m.dispose?.() // textures are kept (texCache)
    })
    group.removeFromParent()
    group = null
    flashers = []
    spots = new Map()
    selMesh = null
  }

  const back = new THREE.Color(0x8a2a2a)
  // A card lying on the table. -> the mesh.
  const card = (map, x, z, data, { y = 0.03, lift = 0, glow = 0, ry = 0, s = 1 } = {}) => {
    const face = new THREE.MeshStandardMaterial({ map, roughness: 0.55, emissive: glow, emissiveIntensity: 0.5 })
    const side = new THREE.MeshStandardMaterial({ color: back, roughness: 0.7 })
    const m = new THREE.Mesh(new THREE.BoxGeometry(CW * s, 0.04, CD * s), [side, side, face, side, side, side])
    m.position.set(x, y + lift, z)
    m.rotation.y = ry
    m.castShadow = m.receiveShadow = true
    if (data !== null) {
      G.stage.pickable(m, data)
      spots.set(spotKey(data), m)
    }
    group.add(m)
    return { m, face }
  }
  const plaque = (lines, x, z, color, { w = 2, tilt = -0.9, y = 0.5, data = null } = {}) => {
    const face = new THREE.MeshStandardMaterial({ map: tex(`p|${lines.join('|')}|${color}`, () => drawPlaque(lines, color)), roughness: 0.7 })
    const wood = new THREE.MeshStandardMaterial({ color: 0x6a4422, roughness: 0.8 })
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, w / 2, 0.08), [wood, wood, wood, wood, face, wood])
    m.position.set(x, y, z)
    m.rotation.x = tilt
    m.castShadow = true
    if (data) G.stage.pickable(m, data)
    group.add(m)
    return { m, face }
  }

  // A tall phone screen (the stage's view is narrower than it is high).
  const portrait = () => (G.stage?.camera.aspect || 1) < 0.85
  let wasTall = null

  G.render = () => {
    if (!G.stage) return
    wasTall = portrait()
    clear()
    group = new THREE.Group()
    if (G.screen === 'deck') renderDeck()
    else if (G.screen === 'duel' && G.duel) renderDuel()
    else renderHome()
    G.stage.root.add(group)
    buttons()
  }

  const renderHome = () => {
    const d = G.data
    Z.BOT_IDS.forEach((b, i) => {
      const x = (i - 1) * 3.2
      // A blocky zombie standing behind its name plaque, looking like its best card.
      const best = Z.BOTS[b].deck[Z.BOTS[b].deck.length - 1]
      const [skin, top, eye] = Z.CARDS[best].look
      const bot = new THREE.Group()
      const box = (w, h, dd, color, px, py, pz) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), new THREE.MeshStandardMaterial({ color, roughness: 0.7 }))
        m.position.set(px, py, pz)
        m.castShadow = true
        bot.add(m)
        return m
      }
      box(0.36, 0.8, 0.3, 0x3a4a6a, -0.2, 0.4, 0)
      box(0.36, 0.8, 0.3, 0x3a4a6a, 0.2, 0.4, 0)
      box(1.0, 1.0, 0.5, 0x5a6a4a, 0, 1.3, 0)
      // Arms reaching forward, zombie style.
      box(0.3, 0.3, 0.9, skin, -0.65, 1.55, 0.4)
      box(0.3, 0.3, 0.9, skin, 0.65, 1.55, 0.4)
      box(0.8, 0.8, 0.8, skin, 0, 2.2, 0)
      box(0.82, 0.24, 0.82, top, 0, 2.55, 0)
      box(0.14, 0.14, 0.02, eye, -0.18, 2.25, 0.41)
      box(0.14, 0.14, 0.02, eye, 0.18, 2.25, 0.41)
      bot.position.set(x, 0, -1.6)
      bot.scale.setScalar(0.85 + i * 0.12)
      G.stage.pickable(bot, { bot: b })
      spots.set(spotKey({ bot: b }), bot.children[5]) // its head
      group.add(bot)
      plaque([t(`zcBot_${b}`), t('mgZcBeaten', { w: d.w[b] || 0 })], x, 0.9, '#c8ffb0', { data: { bot: b }, w: 2.6 })
    })
    // Your deck pile, at the front.
    for (let k = 0; k < Math.min(8, d.d.length); k++) card(null, 0, 3, null, { y: 0.03 + k * 0.045 }).face.color.set(back)
  }

  const renderDeck = () => {
    const d = G.data
    // The book: all 14 cards, 2 rows of 7 (on a tall phone screen 3 rows of 5).
    const tall = portrait()
    const per = tall ? 5 : 7
    Z.CARD_IDS.forEach((id, i) => {
      const have = Z.owned(d, id)
      const x = ((i % per) - (per - 1) / 2) * 1.35
      const z = Math.floor(i / per) * 1.95 - (tall ? 4.3 : 2.9)
      card(cardTex(id, { count: have ? `${Z.inDeck(d.d, id)}/${have}` : '', off: !have }), x, z, { book: id })
    })
    // The deck strip: 8 slots (2 rows of 4 on a tall screen).
    const across = tall ? 4 : Z.DECK_SIZE
    for (let i = 0; i < Z.DECK_SIZE; i++) {
      const x = ((i % across) - (across - 1) / 2) * 1.32
      const z = tall ? 1.9 + Math.floor(i / across) * 1.75 : 2.0
      const id = d.d[i]
      if (id) card(cardTex(id), x, z, { deck: i }, { s: 0.95 })
      else {
        const pad = new THREE.Mesh(new THREE.PlaneGeometry(CW * 0.95, CD * 0.95), new THREE.MeshStandardMaterial({ color: 0x2a1a0c, transparent: true, opacity: 0.45 }))
        pad.rotation.x = -Math.PI / 2
        pad.position.set(x, 0.012, z)
        group.add(pad)
      }
    }
  }

  const renderDuel = () => {
    const D = G.duel
    const ready = G.sel >= 0 && !D.over
    for (const who of ['them', 'me']) {
      const z = who === 'them' ? THEM_Z : ME_Z
      for (let l = 0; l < Z.LANES; l++) {
        const u = D[who].lanes[l]
        // The lane: a dark mat (yours glow green when a picked card can go there).
        const glow = who === 'me' && !u && ready
        const mat = new THREE.MeshStandardMaterial({ color: glow ? 0x2f7a2f : 0x2a1a0c, transparent: true, opacity: glow ? 0.85 : 0.45, emissive: glow ? 0x1f5a1f : 0x000000 })
        const pad = new THREE.Mesh(new THREE.PlaneGeometry(CW + 0.12, CD + 0.12), mat)
        pad.rotation.x = -Math.PI / 2
        pad.position.set(LANE_X[l], 0.012, z)
        if (who === 'me') {
          G.stage.pickable(pad, { lane: l })
          spots.set(spotKey({ lane: l }), pad)
        }
        group.add(pad)
        if (!u) continue
        const fresh = who === 'me' && u.fresh && !D.over
        const c = card(cardTex(u.id, { atk: u.atk, hp: u.hp }), LANE_X[l], z, who === 'me' ? { lane: l } : null, { glow: fresh ? 0x332a00 : 0, ry: who === 'them' ? Math.PI : 0 })
        flashers.push({ mat: c.face, who, lane: l, base: fresh ? 0x332a00 : 0 })
      }
    }
    // Camp health, on the left: the bot's at the back, yours in front. On a
    // tall phone screen there's no room at the sides: the bot's goes behind
    // its lanes, yours and the energy in front of your hand.
    const tall = portrait()
    for (const who of ['them', 'me']) {
      const S = D[who]
      const name = who === 'them' ? t(`zcBot_${D.bot}`) : t('zcYou')
      const [px, pz] = tall ? (who === 'them' ? [-1.25, -4.4] : [-1.25, 4.0]) : [-3.9, who === 'them' ? THEM_Z : ME_Z]
      const p = plaque([name, `♥ ${S.hp}/${Z.CAMP_HP}`], px, pz, who === 'them' ? '#ffb0a0' : '#b0e0ff', { w: 2.1 })
      if (!tall) p.m.rotation.y = 0.35
      flashers.push({ mat: p.face, who: `${who}Camp`, lane: -1, base: 0 })
    }
    // Energy and round, on the right.
    const en = plaque([t('mgZcEnergy', { e: D.me.energy }), t('mgZcRound', { r: D.round, max: Z.MAX_ROUNDS })], tall ? 1.25 : 3.9, tall ? 4.0 : ME_Z, '#ffe08a', { w: 2.1 })
    if (!tall) en.m.rotation.y = -0.35
    // The bot's hand (backs), far side.
    D.them.hand.forEach((_, i) => card(null, (tall ? 1.4 : 0) + (i - (D.them.hand.length - 1) / 2) * (tall ? 0.35 : 0.7), -4.3, null, { y: 0.03 + i * 0.01, ry: 0.1 * (i - 1) }).face.color.set(back))
    // Your hand, fanned in front.
    const n = D.me.hand.length
    D.me.hand.forEach((id, h) => {
      const x = (h - (n - 1) / 2) * 1.38
      const dear = Z.CARDS[id].cost > D.me.energy
      const c = card(cardTex(id), x, HAND_Z + Math.abs(h - (n - 1) / 2) * 0.12, { hand: h }, { lift: h === G.sel ? 0.45 : 0, glow: h === G.sel ? 0x5a4400 : 0, ry: -(h - (n - 1) / 2) * 0.06 })
      if (dear) c.face.color.setHex(0x8a8a8a)
      if (h === G.sel) selMesh = c.m
    })
  }

  const buttons = () => {
    if (!G.stage) return
    if (G.screen === 'deck') {
      G.stage.buttons([{ label: t('zcAuto'), act: () => G.auto() }, { label: t('zcBack'), act: () => G.home() }])
    } else if (G.screen === 'duel' && G.duel) {
      const D = G.duel
      G.stage.buttons([
        { label: D.over ? t('zcAgain') : t('zcFight'), act: () => (D.over ? G.start(D.bot) : G.fight()), on: true },
        { label: D.over ? t('zcBack') : t('zcQuit'), act: () => G.home() },
      ])
    } else G.stage.buttons([{ label: t('zcDeckBtn', { n: G.data.d.length, max: Z.DECK_SIZE }), act: () => G.openDeck() }])
  }

  // --- actions (also what tests drive) ---

  G.home = () => {
    G.duel = null
    G.screen = 'home'
    G.line = ''
    G.lastHits = []
    G.sel = -1
    G.data = Z.loadCards()
    G.render()
  }
  G.openDeck = () => {
    G.screen = 'deck'
    G.line = ''
    G.render()
  }
  G.start = (bot) => {
    G.data = Z.loadCards()
    if (G.data.d.length < Z.DECK_SIZE) {
      G.screen = 'home'
      msg('zcNeedDeck', { max: Z.DECK_SIZE })
      G.render()
      return false
    }
    G.duel = Z.newDuel(G.data.d, bot, rand)
    G.screen = 'duel'
    G.sel = -1
    G.lastHits = []
    G.prize = null
    msg('zcDuelHelp')
    sfx('pop')
    G.render()
    return true
  }
  G.tapHand = (h) => {
    const D = G.duel
    if (!D || D.over) return
    const id = D.me.hand[h]
    if (!id) return
    if (Z.CARDS[id].cost > D.me.energy) {
      msg('zcTooDear', { c: Z.CARDS[id].cost, e: D.me.energy })
      G.sel = -1
    } else {
      G.sel = G.sel === h ? -1 : h
      G.line = ''
      sfx('click')
    }
    G.render()
  }
  G.tapLane = (l) => {
    const D = G.duel
    if (!D || D.over) return
    if (D.me.lanes[l]) {
      if (Z.unplay(D, 'me', l)) sfx('pop')
    } else if (G.sel >= 0 && Z.play(D, 'me', G.sel, l)) {
      sfx('thud')
      G.sel = -1
    }
    G.render()
  }
  G.fight = () => {
    const D = G.duel
    if (!D || D.over) return null
    G.sel = -1
    tapL.touch(new THREE.Vector3(0, 0, ME_Z))
    const res = Z.fight(D)
    G.lastHits = res.hits
    G.flashAt = G.t
    sfx('whoosh')
    if (D.over) {
      if (D.over === 'win') {
        const prize = Z.claimWin(D, rand)
        G.prize = prize
        msg(prize.card ? 'mgZcWin' : 'mgZcWinNoCard', { card: prize.card ? cardName(prize.card.id) : '' })
        sfx('chime')
      } else msg(D.over === 'lose' ? 'zcLose' : 'zcDraw')
      G.data = Z.loadCards()
    } else G.line = ''
    G.render()
    return res
  }
  G.addToDeck = (id) => {
    const d = G.data
    if (d.d.length >= Z.DECK_SIZE || Z.inDeck(d.d, id) >= Z.owned(d, id)) return false
    d.d.push(id)
    Z.saveCards(d)
    sfx('click')
    G.render()
    return true
  }
  G.removeFromDeck = (i) => {
    if (!G.data.d[i]) return false
    G.data.d.splice(i, 1)
    Z.saveCards(G.data)
    sfx('pop')
    G.render()
    return true
  }
  G.auto = () => {
    G.data.d = Z.autoDeck(G.data)
    Z.saveCards(G.data)
    G.render()
  }

  G.pick = (d) => {
    if (!d) return
    tapR.touchObj(spots.get(spotKey(d))) // your hand reaches there
    if (d.bot) G.start(d.bot)
    else if (d.book) G.addToDeck(d.book)
    else if (d.deck !== undefined) G.removeFromDeck(d.deck)
    else if (d.hand !== undefined) G.tapHand(d.hand)
    else if (d.lane !== undefined) G.tapLane(d.lane)
  }

  const noteText = () => {
    const d = G.data
    if (G.screen === 'deck') return `${t('zcDeckHead', { n: d.d.length, max: Z.DECK_SIZE })}  ·  ${t('mgZcDeckHelp')}`
    if (G.screen === 'duel' && G.duel) {
      const D = G.duel
      return G.line || t('zcRound', { r: D.round, max: Z.MAX_ROUNDS, e: D.me.energy, pile: D.me.pile.length })
    }
    const head = t('zcHome', { k: Z.kindsOwned(d), all: Z.CARD_IDS.length, n: Z.totalOwned(d) })
    return G.line ? `${G.line}  ·  ${head}` : `${head}  ·  ${t('mgZcPickBot')}`
  }

  G.build = (stage) => {
    G.stage = stage
    G.render()
  }

  const handAt = new THREE.Vector3()
  G.update = (dt) => {
    G.t += dt
    // The screen turned (or the window changed shape): lay the table out again.
    if (wasTall !== null && portrait() !== wasTall) G.render()
    // Hit cards and camps flash red, fading.
    const k = Math.max(0, 1 - (G.t - G.flashAt) / FLASH_S)
    for (const f of flashers) {
      const hit = G.lastHits.some((h) => h.who === f.who && (f.lane < 0 || h.lane === f.lane))
      if (hit && k > 0) f.mat.emissive.setRGB(0.8 * k, 0, 0)
      else f.mat.emissive.setHex(f.base)
    }
    // Your hands: the right one reaches to a tap, else hovers over the
    // card you picked up; the left one rests (and slaps the table on Fight).
    const hands = G.stage?.hands
    if (hands) {
      if (!tapR.step(G.stage, dt)) {
        if (selMesh) {
          selMesh.getWorldPosition(handAt)
          hands.aim('R', handAt, G.stage.camera, 0.85)
          // ...just under it, so the arm doesn't hide the cards beside it.
          hands.set('R', { y: Math.min(hands.arms.R.want.y - 0.25, -0.62), push: 0.12 })
        } else hands.rest('R')
      }
      if (!tapL.step(G.stage, dt)) hands.rest('L')
    }
    const text = noteText()
    if (text !== lastNote && G.stage) {
      lastNote = text
      G.stage.note(text)
    }
  }

  G.key = (e, down) => {
    if (G.screen !== 'duel' || !G.duel) return false
    if (e.code === 'Space' || e.code === 'Enter') {
      if (down && !e.repeat) {
        if (G.duel.over) G.start(G.duel.bot)
        else G.fight()
      }
      return true
    }
    const n = /^Digit([1-5])$/.exec(e.code)
    if (n) {
      if (down && !e.repeat) G.tapHand(Number(n[1]) - 1)
      return true
    }
    return false
  }

  G.dispose = () => {
    clear()
    for (const tx of texCache.values()) tx.dispose()
    texCache.clear()
    G.stage = null
  }
  return G
}

// The card's line: how many kinds you've found.
export function cardsCard() {
  const d = Z.loadCards()
  return t('mgZcCard', { k: Z.kindsOwned(d), all: Z.CARD_IDS.length })
}
