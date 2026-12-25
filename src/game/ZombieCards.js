// Zombie Cards (2026-12-03, the third 2026-12-02 idea list, #6: "collect
// zombie cards (from chests/waves), build a small deck, play quick
// turn-based duels vs bots at camp"). The rules, the save, the drops and
// the bots - no 3D and no screens, so tests can drive a whole duel. The
// duels moved from the camp table to the Minigames tab in 3D on 2026-12-11
// (MiniCards.js); cards still drop in zombie runs.
//
// - 14 cards, each a zombie with a cost, attack and health and maybe one
//   skill (tank, fast, boom, heal, leap). Rarities common..legendary.
// - Found: a Loot Chest has one CHEST_CHANCE of the time, a cleared wave
//   WAVE_CHANCE, a duel win always. A new player starts with STARTER.
// - Deck: DECK_SIZE cards from the ones you have (no more copies than you
//   own). Saved with the collection on this device (CARD_KEY); untrusted
//   when read.
// - A duel: two camps of CAMP_HP, LANES lanes. Every round both sides draw
//   a card and get energy = the round (max MAX_ENERGY), play cards into
//   their empty lanes at the same time, then Fight: each card hits the
//   card across from it, or the other camp if that lane's empty. A camp at
//   0 loses; after MAX_ROUNDS the healthier camp wins.
// - Bots: Rookie (plays at random), Camper and Champion (pick the best
//   lane), each with its own deck. Winning gives a card (BOTS[].coins is
//   from the camp days: no coins in the Minigames tab).
// Every number is a guess.

import { keepUnknown, storedObject } from './KeepUnknown.js'

export const CARD_KEY = 'gayz-cards-v1'
export const DECK_SIZE = 8
export const LANES = 3
export const CAMP_HP = 15
export const MAX_ENERGY = 6
export const START_HAND = 3
export const HAND_MAX = 5
export const MAX_ROUNDS = 12
export const BOOM = 2
export const CHEST_CHANCE = 0.25
export const WAVE_CHANCE = 0.3
export const MAX_COPIES = 9

// look: [skin, top (hair / hat), eyes]. A card's picture is drawn from it.
export const CARDS = {
  shambler: { cost: 1, atk: 1, hp: 2, r: 'common', look: ['#7aa05a', '#3b2a1a', '#ff3b3b'] },
  crawler: { cost: 1, atk: 2, hp: 1, r: 'common', look: ['#8fae6a', '#7aa05a', '#ffe14a'] },
  bucket: { cost: 2, atk: 1, hp: 4, r: 'common', ab: 'tank', look: ['#79a35c', '#9aa3ad', '#ff3b3b'] },
  runner: { cost: 2, atk: 2, hp: 2, r: 'common', ab: 'fast', look: ['#6fbf5a', '#d94a2a', '#ffffff'] },
  boomer: { cost: 2, atk: 1, hp: 2, r: 'uncommon', ab: 'boom', look: ['#a7c44a', '#2b2b2b', '#ff8a00'] },
  nurse: { cost: 2, atk: 1, hp: 3, r: 'uncommon', ab: 'heal', look: ['#9cc08a', '#f2f2f2', '#46b4ff'] },
  jumper: { cost: 3, atk: 2, hp: 2, r: 'uncommon', ab: 'leap', look: ['#5f9e7a', '#4a8a2a', '#ffe14a'] },
  hound: { cost: 3, atk: 3, hp: 2, r: 'uncommon', ab: 'fast', look: ['#7a6a5a', '#4a3a2a', '#ff3b3b'] },
  brute: { cost: 4, atk: 3, hp: 6, r: 'rare', ab: 'tank', look: ['#5e8a46', '#2a2a2a', '#ff3b3b'] },
  witch: { cost: 4, atk: 2, hp: 4, r: 'rare', ab: 'heal', look: ['#8a9ab0', '#5a2a8a', '#b8ff5a'] },
  bomber: { cost: 4, atk: 3, hp: 3, r: 'rare', ab: 'boom', look: ['#b0b04a', '#8a2a2a', '#ff8a00'] },
  ghoul: { cost: 5, atk: 5, hp: 4, r: 'epic', ab: 'fast', look: ['#c8d0c0', '#1a1a1a', '#ff2a2a'] },
  titan: { cost: 6, atk: 6, hp: 8, r: 'epic', ab: 'tank', look: ['#4a7a3a', '#6a4a2a', '#ffb000'] },
  king: { cost: 6, atk: 4, hp: 6, r: 'legendary', ab: 'leap', look: ['#6aa04a', '#ffd23f', '#ff3bff'] },
}
export const CARD_IDS = Object.keys(CARDS)
export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary']
export const RARITY_COLOR = { common: '#b8b8b8', uncommon: '#5fd35f', rare: '#46a0ff', epic: '#c060ff', legendary: '#ffb000' }
// How often each rarity drops (out of 100).
export const DROP_WEIGHT = { common: 55, uncommon: 28, rare: 12, epic: 4, legendary: 1 }
export const STARTER = ['shambler', 'shambler', 'crawler', 'crawler', 'bucket', 'bucket', 'runner', 'runner']

// The bots. luck: the win's card drop is rolled this many times, best kept.
export const BOTS = {
  rookie: { coins: 10, luck: 1, smart: false, deck: ['shambler', 'shambler', 'crawler', 'crawler', 'bucket', 'runner', 'shambler', 'crawler'] },
  camper: { coins: 25, luck: 2, smart: true, deck: ['crawler', 'bucket', 'runner', 'runner', 'boomer', 'nurse', 'jumper', 'hound'] },
  champion: { coins: 50, luck: 3, smart: true, deck: ['runner', 'bucket', 'hound', 'jumper', 'brute', 'witch', 'bomber', 'ghoul'] },
}
export const BOT_IDS = Object.keys(BOTS)

const isCard = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(CARDS, id)

// ------------------------------------------------------------- the save

function blank() {
  const c = {}
  for (const id of STARTER) c[id] = (c[id] || 0) + 1
  return { c, d: STARTER.slice(), w: {} }
}

// -> { c: { id: copies }, d: [deck ids], w: { bot: wins } }, always valid.
export function loadCards() {
  let raw
  try { raw = JSON.parse(localStorage.getItem(CARD_KEY) || 'null') } catch { raw = null }
  if (!raw || typeof raw !== 'object') return blank()
  const c = {}
  for (const id of CARD_IDS) {
    const n = Math.floor(Number(raw.c?.[id]))
    if (Number.isFinite(n) && n > 0) c[id] = Math.min(MAX_COPIES, n)
  }
  const w = {}
  for (const b of BOT_IDS) {
    const n = Math.floor(Number(raw.w?.[b]))
    if (Number.isFinite(n) && n > 0) w[b] = Math.min(1e6, n)
  }
  const data = { c, d: [], w }
  data.d = fixDeck(data, Array.isArray(raw.d) ? raw.d : [])
  return data
}

export function saveCards(data) {
  try {
    const old = storedObject(localStorage.getItem(CARD_KEY))
    const next = { c: keepUnknown(old.c, data.c, isCard), d: data.d, w: keepUnknown(old.w, data.w, (b) => BOT_IDS.includes(b)) }
    localStorage.setItem(CARD_KEY, JSON.stringify(keepUnknown(old, next)))
  } catch { /* not kept */ }
}

export const owned = (data, id) => data.c[id] || 0
export const kindsOwned = (data) => CARD_IDS.filter((id) => owned(data, id) > 0).length
export const totalOwned = (data) => CARD_IDS.reduce((n, id) => n + owned(data, id), 0)
export const inDeck = (deck, id) => deck.filter((x) => x === id).length

// Only real cards, no more copies than owned, at most DECK_SIZE.
export function fixDeck(data, deck) {
  const out = []
  for (const id of deck) {
    if (out.length >= DECK_SIZE) break
    if (isCard(id) && inDeck(out, id) < owned(data, id)) out.push(id)
  }
  return out
}

// The strongest deck from what you own (dearest cards first).
export function autoDeck(data) {
  const all = []
  for (const id of CARD_IDS) for (let i = 0; i < owned(data, id); i++) all.push(id)
  all.sort((a, b) => power(b) - power(a))
  // Keep a few cheap ones so round 1 isn't empty.
  const cheap = all.filter((id) => CARDS[id].cost <= 2)
  const deck = []
  for (const id of cheap.slice(0, 3)) deck.push(id)
  for (const id of all) {
    if (deck.length >= DECK_SIZE) break
    if (inDeck(deck, id) < inDeck(all, id)) deck.push(id)
  }
  return fixDeck(data, deck)
}

const power = (id) => CARDS[id].atk + CARDS[id].hp + (CARDS[id].ab ? 1.5 : 0)

// One card's rarity, then a card of it. luck = rolls, rarest kept.
export function rollRarity(rand = Math.random, luck = 1) {
  let best = 0
  for (let i = 0; i < Math.max(1, luck); i++) {
    let roll = rand() * 100
    let got = 0
    for (let j = 0; j < RARITIES.length; j++) {
      roll -= DROP_WEIGHT[RARITIES[j]]
      if (roll < 0) { got = j; break }
      got = j
    }
    best = Math.max(best, got)
  }
  return RARITIES[best]
}

export function rollCard(rand = Math.random, luck = 1) {
  const r = rollRarity(rand, luck)
  const ids = CARD_IDS.filter((id) => CARDS[id].r === r)
  return ids[Math.floor(rand() * ids.length)] || 'shambler'
}

// Add a card to the collection (and to the deck if it has room).
// -> { id, isNew } or null if you already have MAX_COPIES.
export function giveCard(id) {
  if (!isCard(id)) return null
  const data = loadCards()
  if (owned(data, id) >= MAX_COPIES) return null
  const isNew = !owned(data, id)
  data.c[id] = owned(data, id) + 1
  if (data.d.length < DECK_SIZE) data.d.push(id)
  saveCards(data)
  return { id, isNew }
}

// A Loot Chest opened / a wave cleared: maybe a card. -> giveCard's result or null.
export function rollDrop(chance, rand = Math.random) {
  if (rand() >= chance) return null
  return giveCard(rollCard(rand))
}

// ------------------------------------------------------------- the duel

function shuffle(a, rand) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function side(deck, rand) {
  const pile = shuffle(deck.filter(isCard), rand)
  return { hp: CAMP_HP, pile, hand: pile.splice(0, START_HAND), lanes: Array(LANES).fill(null), energy: 0 }
}

export const unit = (id) => ({ id, atk: CARDS[id].atk, hp: CARDS[id].hp, ab: CARDS[id].ab || null, fresh: true })

// A new duel: me vs a bot. rand is used for shuffles and the bot's picks.
export function newDuel(myDeck, botId, rand = Math.random) {
  const bot = BOTS[botId] || BOTS.rookie
  const D = {
    bot: BOTS[botId] ? botId : 'rookie',
    round: 0,
    me: side(myDeck, rand),
    them: side(bot.deck, rand),
    over: null, // 'win' | 'lose' | 'draw'
    log: [],
    rand,
  }
  startRound(D)
  return D
}

function draw(S) {
  if (S.pile.length && S.hand.length < HAND_MAX) S.hand.push(S.pile.shift())
}

export function startRound(D) {
  D.round++
  for (const S of [D.me, D.them]) {
    draw(S)
    S.energy = Math.min(D.round, MAX_ENERGY)
    for (const u of S.lanes) if (u) u.fresh = false
  }
}

// Put hand card #h into empty lane l. -> true if it went.
export function play(D, who, h, l) {
  const S = D[who]
  const id = S.hand[h]
  if (D.over || !id || l < 0 || l >= LANES || S.lanes[l]) return false
  if (CARDS[id].cost > S.energy) return false
  S.energy -= CARDS[id].cost
  S.hand.splice(h, 1)
  S.lanes[l] = unit(id)
  return true
}

// Take back a card played this round (before Fight). -> true if it came back.
export function unplay(D, who, l) {
  const S = D[who]
  const u = S.lanes[l]
  if (D.over || !u || !u.fresh) return false
  S.lanes[l] = null
  S.hand.push(u.id)
  S.energy += CARDS[u.id].cost
  return true
}

// The bot plays its cards. Rookie: at random. The others: best lane.
export function botPlays(D) {
  const S = D.them
  const smart = BOTS[D.bot].smart
  const rand = D.rand
  for (let tries = 0; tries < 8; tries++) {
    const free = [...Array(LANES).keys()].filter((l) => !S.lanes[l])
    const can = S.hand.map((id, h) => ({ id, h })).filter((c) => CARDS[c.id].cost <= S.energy)
    if (!free.length || !can.length) return
    if (!smart) {
      const c = can[Math.floor(rand() * can.length)]
      play(D, 'them', c.h, free[Math.floor(rand() * free.length)])
      continue
    }
    // Dearest first; the lane where it does the most.
    can.sort((a, b) => CARDS[b.id].cost - CARDS[a.id].cost || power(b.id) - power(a.id))
    const c = can[0]
    let best = free[0]
    let bestScore = -Infinity
    for (const l of free) {
      const foe = D.me.lanes[l]
      const card = CARDS[c.id]
      let sc
      if (!foe) sc = card.atk + 0.5 // straight at my camp
      else {
        const kills = card.atk >= foe.hp
        const dies = foe.atk - (card.ab === 'tank' ? 1 : 0) >= card.hp
        sc = (kills ? 3 + foe.atk : 1) - (dies ? 2 : 0) + foe.atk * 0.5 // blocking a big hitter helps too
      }
      sc += rand() * 0.3
      if (sc > bestScore) { bestScore = sc; best = l }
    }
    play(D, 'them', c.h, best)
  }
}

const hurt = (u, n) => Math.max(0, n - (u.ab === 'tank' ? 1 : 0))

// Fight! The bot plays, then every lane fights. -> what happened:
// { hits: [{ who, lane, n }] (who: 'me' | 'them' | 'meCamp' | 'themCamp') }.
export function fight(D, botFirst = true) {
  if (D.over) return null
  if (botFirst) botPlays(D)
  const hits = []
  const sides = { me: D.me, them: D.them }
  const other = { me: 'them', them: 'me' }
  for (let l = 0; l < LANES; l++) {
    // Fast cards first; a card that died to one doesn't hit back.
    for (const fastTurn of [true, false]) {
      const blows = []
      for (const who of ['me', 'them']) {
        const u = sides[who].lanes[l]
        if (!u || u.hp <= 0 || (u.ab === 'fast') !== fastTurn) continue
        const foe = sides[other[who]].lanes[l]
        if (u.ab === 'leap' || !foe || foe.hp <= 0) blows.push({ camp: other[who], n: u.atk })
        else blows.push({ unit: foe, who: other[who], n: hurt(foe, u.atk) })
      }
      for (const b of blows) {
        if (b.unit) {
          b.unit.hp -= b.n
          hits.push({ who: b.who, lane: l, n: b.n })
        } else {
          sides[b.camp].hp -= b.n
          hits.push({ who: `${b.camp}Camp`, lane: l, n: b.n })
        }
      }
    }
  }
  // Booms: a boom card that died hits across its lane once more.
  for (const who of ['me', 'them']) {
    for (let l = 0; l < LANES; l++) {
      const u = sides[who].lanes[l]
      if (!u || u.hp > 0 || u.ab !== 'boom') continue
      const foe = sides[other[who]].lanes[l]
      if (foe && foe.hp > 0) {
        foe.hp -= BOOM
        hits.push({ who: other[who], lane: l, n: BOOM })
      } else {
        sides[other[who]].hp -= BOOM
        hits.push({ who: `${other[who]}Camp`, lane: l, n: BOOM })
      }
    }
  }
  for (const who of ['me', 'them']) {
    const S = sides[who]
    S.lanes = S.lanes.map((u) => (u && u.hp > 0 ? u : null))
    // Healers patch up their own camp.
    for (const u of S.lanes) if (u?.ab === 'heal' && S.hp > 0) S.hp = Math.min(CAMP_HP, S.hp + 1)
    S.hp = Math.max(0, S.hp)
  }
  if (D.me.hp <= 0 || D.them.hp <= 0) D.over = D.me.hp <= 0 && D.them.hp <= 0 ? 'draw' : D.me.hp <= 0 ? 'lose' : 'win'
  else if (D.round >= MAX_ROUNDS) D.over = D.me.hp > D.them.hp ? 'win' : D.me.hp < D.them.hp ? 'lose' : 'draw'
  else startRound(D)
  return { hits }
}

// A finished duel against a bot: the prize. Saves wins and the card.
// -> { coins, card: giveCard's result or null } (nothing unless a win).
export function claimWin(D, rand = Math.random) {
  if (D.over !== 'win' || D.claimed) return { coins: 0, card: null }
  D.claimed = true
  const bot = BOTS[D.bot]
  const card = giveCard(rollCard(rand, bot.luck))
  const data = loadCards()
  data.w[D.bot] = (data.w[D.bot] || 0) + 1
  saveCards(data)
  return { coins: bot.coins, card }
}

// A card's little pixel picture (10 x 10) drawn on ctx at (0, 0), one
// unit a pixel (scale ctx first for a bigger one).
export function paintCardPicture(g, id) {
  if (!isCard(id)) return
  const [skin, top, eye] = CARDS[id].look
  const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h) }
  px(1, 1, 8, 9, skin)
  px(1, 1, 8, 2, top)
  if (id === 'king') { px(1, 0, 1, 1, top); px(4, 0, 2, 1, top); px(8, 0, 1, 1, top) }
  if (id === 'bucket') px(0, 2, 10, 1, top)
  if (id === 'nurse') px(4, 1, 2, 2, '#e02a2a')
  if (id === 'witch') px(3, 0, 4, 1, top)
  px(2, 4, 2, 2, '#141414')
  px(6, 4, 2, 2, '#141414')
  px(3, 4, 1, 1, eye)
  px(6, 4, 1, 1, eye)
  px(3, 7, 4, 1, '#3a1a1a')
  if (id === 'hound' || id === 'ghoul') { px(3, 8, 1, 1, '#fff'); px(6, 8, 1, 1, '#fff') }
  if (id === 'boomer' || id === 'bomber') px(8, 6, 1, 2, '#ff8a00')
}
