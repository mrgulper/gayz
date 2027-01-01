// Player bounties (2027-01-01, Gaymi: paste a Player ID in Global chat, open
// their profile, put coins on them; whoever kills them gets the coins, bots
// don't count). The server (api/_lib/bounties.js) holds the coins and checks
// each kill; this file is the box on a player's profile and the match side:
//
// - Profile: the coins on their head, and Add Bounty. Mine come off my
//   wallet once the server has them, and come back after BOUNTY_DAYS.
// - Match: in Deathmatch (every kind), Duel Arena and lobbies with friendly
//   fire the game tells the server which account I am, so a bounty on me
//   shows to the others (PlayNet players' `bty`). Killing somebody who has
//   one asks for the coins (claimKill).
import { t } from './i18n.js'
import { liveCall } from './LiveConfig.js'
import { signInToken } from './PlayerIdOwner.js'
import { saveShopProgress } from './Game.js'
import { addChatSystemLine } from './ChatUI.js'
import { BOUNTY_MIN, BOUNTY_MAX, BOUNTY_DAYS } from './BountyRules.js'

const HERE_EVERY_MS = 5 * 60 * 1000
const ASK_AGAIN_MS = 1200
const ASKS = 6
const PVP_MODES = ['dm', 'tdm', 'duel']
const ERRORS = { 'sign-in': 'playerBountySignIn', 'no-account': 'playerBountyNoAccount', own: 'playerBountyOwn', 'too-many': 'playerBountyTooMany', full: 'playerBountyFull', amount: 'playerBountyAmount' }

const $ = (id) => document.getElementById(id)
const num = (n) => Math.max(0, Math.floor(Number(n) || 0)).toLocaleString()
const call = async (what) => {
  const tok = await signInToken()
  return liveCall({ action: 'bounty', ...(tok ? { tok } : {}), ...what })
}

// --- a player's profile (FriendsUI._renderOtherProfileEntry) ---

let shown = null // the Player ID the box is about
let mineNow = 0 // my coins on them, as last heard

function bind(game) {
  const btn = $('bounty-add-btn')
  if (!btn || btn.dataset.bound) return
  btn.dataset.bound = '1'
  btn.addEventListener('click', () => addBounty(game))
  $('bounty-amount').addEventListener('keydown', (e) => { if (e.key === 'Enter') addBounty(game) })
}

const say = (text) => { const el = $('bounty-status'); if (el) el.textContent = text }

function render(r) {
  mineNow = Number(r?.mine) || 0
  $('bounty-total').textContent = r?.total ? t('playerBountyOnThem', { n: num(r.total) }) : t('playerBountyNone')
  $('bounty-mine').textContent = r?.mine ? t('playerBountyMine', { n: num(r.mine), days: Math.max(1, Math.ceil((r.until - Date.now()) / 86400000)) }) : ''
}

// pid null = nobody (still loading, or nothing known about them).
export function showBounty(game, pid, uid) {
  const box = $('bounty-box')
  if (!box) return
  bind(game)
  shown = pid && pid !== game.settings?.playerId && (!uid || uid !== game._cloudUid) ? pid : null
  box.hidden = !shown
  if (!shown) return
  $('bounty-heading').textContent = t('playerBountyHeading')
  $('bounty-hint').textContent = t('playerBountyHint', { days: BOUNTY_DAYS })
  $('bounty-add-btn').textContent = t('playerBountyAddBtn')
  const input = $('bounty-amount')
  input.min = BOUNTY_MIN
  input.max = BOUNTY_MAX
  input.value = ''
  input.setAttribute('aria-label', t('playerBountyAmountLabel'))
  input.placeholder = t('playerBountyAmountLabel')
  say('')
  $('bounty-total').textContent = '...'
  $('bounty-mine').textContent = ''
  call({ do: 'look', pid }).then((r) => { if (shown === pid) render(r) }, () => { if (shown === pid) $('bounty-total').textContent = t('playerBountyOffline') })
}

async function addBounty(game) {
  const pid = shown
  const btn = $('bounty-add-btn')
  if (!pid || btn.disabled) return
  const n = Math.floor(Number($('bounty-amount').value) || 0)
  if (!game._cloudUid) return say(t('playerBountySignIn'))
  if (n < BOUNTY_MIN || n > BOUNTY_MAX) return say(t('playerBountyAmount', { min: num(BOUNTY_MIN), max: num(BOUNTY_MAX) }))
  if (n > (Number(game.coins) || 0)) return say(t('playerBountyNotEnough'))
  btn.disabled = true
  say(t('playerBountySending'))
  // Off my wallet first, so the same coins can't be spent meanwhile.
  const pay = (by) => {
    game.coins = (Number(game.coins) || 0) + by
    saveShopProgress(game)
    game._renderCurrencyBar?.()
  }
  pay(-n)
  const before = mineNow
  try {
    const r = await call({ do: 'place', pid, n }).catch(async (err) => {
      // The answer got lost? Then the coins may be on them already.
      const now = ERRORS[err?.message] ? null : await call({ do: 'look', pid }).catch(() => null)
      if (now && now.mine >= before + n) return now
      throw err
    })
    if (!r?.ok) throw new Error(r?.error || 'failed')
    game._playStats?.countCoins?.('bankOut', 'bounties', n)
    if (shown === pid) {
      render(r)
      $('bounty-amount').value = ''
      say(t('playerBountyAdded', { n: num(n) }))
    }
  } catch (err) {
    pay(n)
    if (shown === pid) say(t(ERRORS[err?.message] || 'playerBountyFailed', { min: num(BOUNTY_MIN), max: num(BOUNTY_MAX) }))
  } finally {
    btn.disabled = false
  }
}

// --- my box: bounties I won, and mine that ran out ---

let collecting = null
export function collectBounties(game) {
  if (!game?._cloudUid) return Promise.resolve()
  collecting ||= call({ do: 'collect' }).then((r) => {
    for (const p of r?.pays || []) {
      const n = Math.max(0, Math.floor(Number(p.n) || 0))
      if (!n) continue
      game.coins = (Number(game.coins) || 0) + n
      game._playStats?.countCoins?.('bankIn', 'bounties', n)
      const text = t(p.k === 'back' ? 'playerBountyBack' : 'playerBountyWon', { n: num(n), name: p.name || '?' })
      if (game.gameStarted) addChatSystemLine(game, text)
      game.buildMode?.survival?._message?.(text, 4)
      game._showHomepageToast?.(text)
    }
    if (r?.pays?.length) {
      saveShopProgress(game)
      game._renderCurrencyBar?.()
    }
  }).catch(() => {}).finally(() => { collecting = null })
  return collecting
}

// --- in a match (PlayNet, PartyDeathmatch, PartyDuel) ---

const counts = (net) => PVP_MODES.includes(net?.mode) || !!(net?.custom && net.rules?.ff)

// After every sync: who I am, now and then, once somebody else is here.
export function bountyTick(net) {
  const game = net.game
  if (!game?._cloudUid || net.owner || net.closed || !net.players.size || !counts(net)) return
  const now = performance.now()
  if (net._bountyAt && now - net._bountyAt < HERE_EVERY_MS) return
  net._bountyAt = now
  call({ do: 'here', ...net.auth }).then((r) => {
    const n = Number(r?.total) || 0
    if (n && n !== net._bountyOnMe && !net.closed) addChatSystemLine(game, t('playerBountyOnYou', { n: num(n) }))
    net._bountyOnMe = n
  }).catch(() => {})
}

// Another player's bounty, from a sync: said once when it's new.
export function bountyOf(net, p, n) {
  const had = p.bty || 0
  p.bty = Math.max(0, Math.floor(Number(n) || 0))
  if (p.bty > had) addChatSystemLine(net.game, t('playerBountyWanted', { name: p.nick || 'Survivor', n: num(p.bty) }))
}

// I killed this player. The server may hear of the kill a moment later than
// I do, so it's asked a few times.
export async function claimKill(net, victim) {
  const p = net?.players?.get(victim)
  if (!p?.bty || !net.game?._cloudUid || p._bountyAsked) return
  p._bountyAsked = true
  try {
    for (let i = 0; i < ASKS; i++) {
      const r = await call({ do: 'kill', ...net.auth, victim }).catch(() => ({ wait: true }))
      if (!r?.wait) {
        if (r?.n) await collectBounties(net.game)
        break
      }
      await new Promise((done) => setTimeout(done, ASK_AGAIN_MS))
    }
  } finally {
    p._bountyAsked = false
  }
}
