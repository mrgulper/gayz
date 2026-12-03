// The Zombie Cards table at camp (2026-12-03, the third 2026-12-02 idea
// list, #6). Owned by BuildCamp (`camp.cards`), only in Play. The rules,
// save, drops and bots are ZombieCards.js; this is the table and its
// pop-up (CampScreen.js). Never a light.
//
// - A small wooden table with cards on it, on one free block at camp
//   (like the Dart Board: a roomy spot if one's left, else any free block).
// - Use it: the pop-up has three views, all the same size: Home (pick a
//   bot to duel, see your cards), Deck (tap a card to add it, tap a deck
//   card to take it out, Auto = best deck) and the Duel.
// - In a duel: tap a hand card, then one of your empty lanes. Tap a card
//   you just played to take it back. Fight! (or Enter / Space) plays the
//   round. Works the same with a mouse or a finger.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { openCampBlock } from './CampJigsaw.js'
import * as Z from './ZombieCards.js'

const USE_R = 2.6
const SKILLS = ['tank', 'fast', 'boom', 'heal', 'leap']
// A skill's short name: the words before its ':' ("Tank: takes..." -> "Tank").
const skillTag = (ab) => t(`zcAb_${ab}`).split(/[:：]/)[0].trim()

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export const cardName = (id) => t(`zcName_${id}`)

export class CampCards {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    const roomy = avoid.map((o) => (o.wide <= 2 ? { ...o, wide: 5 } : o))
    // The camp's full by now (2026-12-03): if no block keeps the usual
    // gap from the small stations, allow a closer one (3, then 2.5 blocks).
    const closer = (w) => avoid.map((o) => (o.wide <= 3 ? { ...o, wide: w } : o))
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4))
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const mat = (color) => new THREE.MeshLambertMaterial({ color })
    const box = (w, h, d, color, x, y, z, ry = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat(color))
      m.position.set(x * B, y * B, z * B)
      m.rotation.y = ry
      g.add(m)
      return m
    }
    // A little table: top and four legs.
    box(0.9, 0.08, 0.7, 0x7a4f28, 0, 0.72, 0)
    for (const [x, z] of [[-0.38, -0.28], [0.38, -0.28], [-0.38, 0.28], [0.38, 0.28]]) box(0.07, 0.7, 0.07, 0x5a3818, x, 0.35, z)
    // Cards on it: a face-down pile and three face-up ones.
    box(0.16, 0.06, 0.22, 0x8a2a2a, -0.3, 0.79, -0.15)
    const ups = [0x5fd35f, 0x46a0ff, 0xffb000]
    ups.forEach((c, i) => {
      box(0.16, 0.012, 0.22, c, -0.05 + i * 0.2, 0.77, 0.12, (i - 1) * 0.18)
      box(0.11, 0.014, 0.1, 0x7aa05a, -0.05 + i * 0.2, 0.775, 0.1, (i - 1) * 0.18)
    })
    const sign = makeLabel(t('zcSign'), 384, 44, '#c8ffb0')
    sign.scale.set(1.4 * B, 0.3 * B, 1)
    sign.position.set(0, 1.5 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
  }

  _mid() {
    return spotCenter(this.spot)
  }

  near() {
    if (!this.group) return false
    const p = this.camp.bm.tryMode.pos
    const m = this._mid()
    const dx = m.x - p.x
    const dz = m.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > USE_R || p.y > 3) return false
    if (d < 0.8) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  prompt() {
    return t('zcPrompt', { n: Z.totalOwned(Z.loadCards()) })
  }

  // The Use key (BuildCamp.use). -> true if it was the card table.
  use() {
    if (!this.near()) return false
    this.last = openCards(this.s)
    return true
  }

  update() {}

  dispose() {
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      o.material.map?.dispose?.()
      o.material.dispose()
    })
    this.group = null
    this.spot = null
  }
}

// --------------------------------------------------------------- the screen

const el = (tag, cls, text) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  return e
}

// One card as a button. u: a lane unit (shows its health now) or null.
function cardEl(id, { u = null, count = null, off = false } = {}) {
  const c = Z.CARDS[id]
  const b = el('button', `zc-card${off ? ' off' : ''}`)
  b.type = 'button'
  b.style.setProperty('--zc-rarity', Z.RARITY_COLOR[c.r])
  b.title = c.ab ? `${cardName(id)} - ${t(`zcAb_${c.ab}`)}` : cardName(id)
  b.append(el('i', 'zc-cost', String(c.cost)))
  const img = el('img')
  img.alt = ''
  img.src = Z.cardPicture(id)
  b.append(img, el('span', 'zc-name', off ? '?' : cardName(id)))
  const stats = el('span', 'zc-stats')
  stats.append(el('b', 'zc-atk', String(u ? u.atk : c.atk)), el('b', 'zc-life', String(u ? Math.max(0, u.hp) : c.hp)))
  b.append(stats)
  if (c.ab) b.append(el('span', `zc-skill zc-skill-${c.ab}`, skillTag(c.ab)))
  if (count != null) b.append(el('b', 'zc-count', count))
  return b
}

export function openCards(s) {
  const G = { view: 'home', duel: null, pick: -1, data: Z.loadCards(), lastHits: [] }
  let body = null
  const msg = (key, vars) => { G.note = t(key, vars) }

  G.render = () => {
    if (!body) return
    body.textContent = ''
    if (G.view === 'deck') renderDeck()
    else if (G.view === 'duel' && G.duel) renderDuel()
    else renderHome()
  }

  const renderHome = () => {
    const d = G.data
    body.append(el('p', 'camp-screen-note zc-head', t('zcHome', { k: Z.kindsOwned(d), all: Z.CARD_IDS.length, n: Z.totalOwned(d) })))
    const bots = el('div', 'zc-bots')
    for (const b of Z.BOT_IDS) {
      const btn = el('button', 'zc-bot')
      btn.type = 'button'
      btn.dataset.bot = b
      btn.append(el('b', null, t(`zcBot_${b}`)), el('span', null, t('zcBotLine', { c: Z.BOTS[b].coins, w: d.w[b] || 0 })))
      btn.addEventListener('click', () => G.start(b))
      bots.append(btn)
    }
    body.append(bots)
    const row = el('div', 'zc-row')
    const deck = el('button', 'camp-screen-btn zc-deck-btn', t('zcDeckBtn', { n: d.d.length, max: Z.DECK_SIZE }))
    deck.type = 'button'
    deck.addEventListener('click', () => { G.view = 'deck'; G.render() })
    row.append(deck)
    body.append(row)
    body.append(el('p', 'camp-screen-note zc-rules', t('zcRules', { hp: Z.CAMP_HP })))
    const abs = el('div', 'zc-skills')
    for (const a of SKILLS) abs.append(el('span', `zc-skill zc-skill-${a}`, t(`zcAb_${a}`)))
    body.append(abs)
    if (G.note) body.append(el('p', 'camp-screen-note zc-note', G.note))
  }

  const renderDeck = () => {
    const d = G.data
    body.append(el('p', 'camp-screen-note zc-head', t('zcDeckHead', { n: d.d.length, max: Z.DECK_SIZE })))
    const strip = el('div', 'zc-strip')
    d.d.forEach((id, i) => {
      const b = cardEl(id)
      b.addEventListener('click', () => G.removeFromDeck(i))
      strip.append(b)
    })
    for (let i = d.d.length; i < Z.DECK_SIZE; i++) strip.append(el('span', 'zc-empty'))
    body.append(strip)
    body.append(el('p', 'camp-screen-note', t('zcDeckHelp')))
    const book = el('div', 'zc-book')
    for (const id of Z.CARD_IDS) {
      const have = Z.owned(d, id)
      const b = cardEl(id, { count: have ? `${Z.inDeck(d.d, id)}/${have}` : '', off: !have })
      b.dataset.id = id
      b.addEventListener('click', () => G.addToDeck(id))
      book.append(b)
    }
    const row = el('div', 'zc-row')
    const auto = el('button', 'camp-screen-btn', t('zcAuto'))
    auto.type = 'button'
    auto.addEventListener('click', () => G.auto())
    const back = el('button', 'camp-screen-btn', t('zcBack'))
    back.type = 'button'
    back.addEventListener('click', () => { G.view = 'home'; G.render() })
    row.append(auto, back)
    body.append(row, book)
  }

  const hpBar = (who, S) => {
    const bar = el('div', `zc-hp zc-hp-${who}`)
    const name = who === 'them' ? t(`zcBot_${G.duel.bot}`) : t('zcYou')
    bar.append(el('b', null, name))
    const track = el('span', 'zc-hp-track')
    const fill = el('i')
    fill.style.width = `${(100 * S.hp) / Z.CAMP_HP}%`
    track.append(fill)
    bar.append(track, el('b', 'zc-life', String(S.hp)))
    const hit = G.lastHits.filter((h) => h.who === `${who}Camp`).reduce((n, h) => n + h.n, 0)
    if (hit) bar.append(el('em', 'zc-pop', `-${hit}`))
    return bar
  }

  const renderDuel = () => {
    const D = G.duel
    body.append(hpBar('them', D.them))
    const board = el('div', 'zc-board')
    for (const who of ['them', 'me']) {
      for (let l = 0; l < Z.LANES; l++) {
        const u = D[who].lanes[l]
        const slot = el('div', `zc-slot zc-slot-${who}`)
        slot.dataset.lane = String(l)
        if (u) {
          const c = cardEl(u.id, { u })
          if (who === 'me' && u.fresh && !D.over) c.classList.add('fresh')
          if (who === 'me') c.addEventListener('click', () => G.tapLane(l))
          slot.append(c)
        } else if (who === 'me') {
          const b = el('button', `zc-lane${G.pick >= 0 && !D.over ? ' ready' : ''}`, G.pick >= 0 ? '+' : '')
          b.type = 'button'
          b.addEventListener('click', () => G.tapLane(l))
          slot.append(b)
        }
        const hit = G.lastHits.filter((h) => h.who === who && h.lane === l).reduce((n, h) => n + h.n, 0)
        if (hit) slot.append(el('em', 'zc-pop', `-${hit}`))
        board.append(slot)
      }
    }
    body.append(board)
    body.append(hpBar('me', D.me))
    body.append(el('p', 'camp-screen-note zc-head', t('zcRound', { r: D.round, max: Z.MAX_ROUNDS, e: D.me.energy, pile: D.me.pile.length })))
    const hand = el('div', 'zc-hand')
    D.me.hand.forEach((id, h) => {
      const c = cardEl(id)
      if (h === G.pick) c.classList.add('picked')
      if (Z.CARDS[id].cost > D.me.energy) c.classList.add('dear')
      c.addEventListener('click', () => G.tapHand(h))
      hand.append(c)
    })
    if (!D.me.hand.length) hand.append(el('span', 'camp-screen-note', t('zcNoHand')))
    body.append(hand)
    const row = el('div', 'zc-row')
    const go = el('button', 'camp-screen-btn zc-fight', D.over ? t('zcAgain') : t('zcFight'))
    go.type = 'button'
    go.addEventListener('click', () => (D.over ? G.start(D.bot) : G.fight()))
    const back = el('button', 'camp-screen-btn', D.over ? t('zcBack') : t('zcQuit'))
    back.type = 'button'
    back.addEventListener('click', () => { G.duel = null; G.view = 'home'; G.note = ''; G.lastHits = []; G.render() })
    row.append(go, back)
    body.append(row)
    if (G.note) body.append(el('p', 'camp-screen-note zc-note', G.note))
  }

  // --- actions (also what tests drive)
  G.start = (bot) => {
    G.data = Z.loadCards()
    if (G.data.d.length < Z.DECK_SIZE) {
      G.view = 'home'
      msg('zcNeedDeck', { max: Z.DECK_SIZE })
      G.render()
      return false
    }
    G.duel = Z.newDuel(G.data.d, bot)
    G.view = 'duel'
    G.pick = -1
    G.lastHits = []
    msg('zcDuelHelp')
    G.render()
    return true
  }
  G.tapHand = (h) => {
    if (!G.duel || G.duel.over) return
    const id = G.duel.me.hand[h]
    if (!id) return
    if (Z.CARDS[id].cost > G.duel.me.energy) {
      msg('zcTooDear', { c: Z.CARDS[id].cost, e: G.duel.me.energy })
      G.pick = -1
    } else {
      G.pick = G.pick === h ? -1 : h
      G.note = ''
    }
    G.render()
  }
  G.tapLane = (l) => {
    const D = G.duel
    if (!D || D.over) return
    if (D.me.lanes[l]) {
      if (Z.unplay(D, 'me', l)) sfx('pop')
    } else if (G.pick >= 0 && Z.play(D, 'me', G.pick, l)) {
      sfx('thud')
      G.pick = -1
    }
    G.render()
  }
  G.fight = () => {
    const D = G.duel
    if (!D || D.over) return null
    G.pick = -1
    const res = Z.fight(D)
    G.lastHits = res.hits
    sfx('whoosh')
    if (D.over) {
      if (D.over === 'win') {
        const prize = Z.claimWin(D)
        if (prize.coins) s._earn?.(prize.coins, 'minigames')
        s._renderHud?.()
        G.prize = prize
        msg(prize.card ? 'zcWinCard' : 'zcWin', { c: prize.coins, card: prize.card ? cardName(prize.card.id) : '' })
        sfx('chime')
      } else msg(D.over === 'lose' ? 'zcLose' : 'zcDraw')
      G.data = Z.loadCards()
    } else G.note = ''
    G.render()
    return res
  }
  G.addToDeck = (id) => {
    const d = G.data
    if (d.d.length >= Z.DECK_SIZE || Z.inDeck(d.d, id) >= Z.owned(d, id)) return false
    d.d.push(id)
    Z.saveCards(d)
    G.render()
    return true
  }
  G.removeFromDeck = (i) => {
    G.data.d.splice(i, 1)
    Z.saveCards(G.data)
    G.render()
  }
  G.auto = () => {
    G.data.d = Z.autoDeck(G.data)
    Z.saveCards(G.data)
    G.render()
  }

  const onKey = (e, down) => {
    if (!down || e.repeat) return
    if (G.view === 'duel' && (e.code === 'Space' || e.code === 'Enter')) {
      if (G.duel?.over) G.start(G.duel.bot)
      else G.fight()
      return
    }
    // 1-5 picks a hand card in a duel.
    const n = /^Digit([1-5])$/.exec(e.code)
    if (n && G.view === 'duel') G.tapHand(Number(n[1]) - 1)
  }
  G.state = openScreen(s, {
    title: t('zcTitle'),
    wide: true,
    onKey,
    build(b) {
      body = el('div', 'zc-body')
      b.append(body)
      G.render()
    },
  })
  G.state.el.classList.add('zc-screen')
  return G
}

// For tests driving the built game (`camp.cards.lib`).
CampCards.prototype.lib = Z
