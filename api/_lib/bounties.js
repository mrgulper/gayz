// Player bounties (2027-01-01, Gaymi: "add bounty to players ... anyone that
// kills them gets the money you put on them but if bot kills it doesnt
// count"). Coins put on a signed-in player from their profile. The real
// player who kills them in an online match gets it all; a bounty nobody
// collects goes back to whoever placed it after BOUNTY_DAYS.
//
// POST /api/live { action: 'bounty', tok, do, ... }   tok = Firebase sign-in
//   do 'look'    { pid }     -> { ok, total, mine, until } (no sign-in needed)
//   do 'place'   { pid, n }  -> { ok, total, mine, until }
//   do 'here'    { serverId, playerId, token } -> { ok, total }: this player
//                in this match is this account (a Player ID alone proves
//                nothing), with what's on their head for the others to see
//   do 'kill'    { serverId, playerId, token, victim } -> { ok, n } paid
//                into my box, or { ok, wait } (the kill isn't in yet)
//   do 'collect' -> { ok, pays: [{ n, k: 'kill' | 'back', name }] }: my box
//                emptied, and bounties of mine that ran out
//
// Realtime Database, only ever touched by this server:
//   bounties/{target uid}/{placer uid}  { n, until, name (the target's) }
//   bountyBy/{placer uid}/{target uid}  until
//   bountyPays/{uid}/{id}               { n, k, name }
//   servers/{id}/players/{slot}/acc, bty, hb  the account, its bounty, and
//                who hurt them last (friendly fire); acc and hb never go out
//
// The kill is checked against what the match itself says: the host's kill
// feed, a duel's result, or a friendly fire hit that went through here. Bots
// have no account and can't ask, and a bot's kill has the bot's name on it.
import { ServerError, checkToken } from './servers.js'
import { accountUid } from './roles.js'
import { dayBox, takeShare } from './whoAsks.js'
import { BOUNTY_MIN, BOUNTY_MAX, BOUNTY_DAYS } from '../../src/game/BountyRules.js'

const DAY = 86400000
const FF_MS = 8000
const validPid = (v) => typeof v === 'string' && /^[A-Za-z0-9]{4,40}$/.test(v)
const entries = (o) => Object.entries(o && typeof o === 'object' ? o : {})
const coins = (p) => Math.max(0, Math.floor(Number(p?.n) || 0))
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

async function signedIn(tok) {
  const uid = await accountUid(tok)
  if (!uid) throw new ServerError(401, 'sign-in')
  return uid
}

async function onHead(db, target, uid, now) {
  const pots = entries(await db.get(`bounties/${target}`)).filter(([, p]) => Number(p?.until) > now)
  const mine = pots.find(([by]) => by === uid)?.[1]
  return { ok: true, total: pots.reduce((a, [, p]) => a + coins(p), 0), mine: coins(mine), until: Number(mine?.until) || 0 }
}

const payLine = (uid, n, k, name) => ({ [`bountyPays/${uid}/${newId()}`]: { n, k, name: String(name || '').slice(0, 24) } })

async function look(db, { tok, pid }, now) {
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  const target = await db.get(`idOwners/${pid}`)
  if (!target) return { ok: true, total: 0, mine: 0, until: 0, none: true }
  return onHead(db, target, tok ? await accountUid(tok) : null, now)
}

async function place(db, fs, { tok, pid, n }, now) {
  const uid = await signedIn(tok)
  const amount = Math.floor(Number(n) || 0)
  if (!validPid(pid)) throw new ServerError(400, 'bad-request')
  if (amount < BOUNTY_MIN || amount > BOUNTY_MAX) throw new ServerError(400, 'amount')
  const target = await db.get(`idOwners/${pid}`)
  if (!target) throw new ServerError(404, 'no-account')
  if (target === uid) throw new ServerError(400, 'own')
  await settle(db, uid, target, now)
  if (!(await takeShare(db, dayBox(now), `u_${uid}`, 'bounty', now))) throw new ServerError(429, 'too-many')
  const name = (await fs?.accountByUid?.(target).catch(() => null))?.nickname || ''
  const until = now + BOUNTY_DAYS * DAY
  const { committed } = await db.transaction(`bounties/${target}/${uid}`, (cur) => {
    const sum = coins(cur) + amount
    return sum > BOUNTY_MAX ? undefined : { n: sum, until, name }
  })
  if (!committed) throw new ServerError(409, 'full')
  await db.update({ [`bountyBy/${uid}/${target}`]: until })
  return onHead(db, target, uid, now)
}

// A bounty of `uid` that ran out: back into their box, once.
async function settle(db, uid, target, now) {
  let got = null
  await db.transaction(`bounties/${target}/${uid}`, (cur) => {
    got = cur && Number(cur.until) <= now ? cur : null
    return got ? null : cur
  })
  if (got) await db.update({ [`bountyBy/${uid}/${target}`]: null, ...payLine(uid, coins(got), 'back', got.name) })
}

async function here(db, { tok, serverId, playerId, token }, now) {
  const uid = await signedIn(tok)
  await checkToken(db, serverId, playerId, token)
  const { total } = await onHead(db, uid, null, now)
  const base = `servers/${serverId}/players/${playerId}`
  // (Left in between: nothing of them is brought back.)
  if (await db.get(`${base}/nick`)) await db.update({ [`${base}/acc`]: uid, [`${base}/bty`]: total })
  return { ok: true, total }
}

// Does the match say `by` killed `victim`?
export function matchSaysKilled(server, by, victim, now) {
  const party = server?.party
  if (['dm', 'tdm'].includes(server?.mode)) {
    return String(party?.x?.kf || '').split(';').some((line) => {
      const [, k, v] = line.split(',')
      return k === by && v === victim
    })
  }
  if (server?.mode === 'duel') return party?.ph === 'end' && party.w === by && Number(party.x?.hp?.[victim]) === 0
  const v = server?.players?.[victim]
  return !!(server?.custom && server.rules?.ff && v?.dead && v.hb?.by === by && now - Number(v.hb.at) < FF_MS)
}

async function kill(db, { tok, serverId, playerId, token, victim }, now) {
  const uid = await signedIn(tok)
  await checkToken(db, serverId, playerId, token)
  const server = await db.get(`servers/${serverId}`)
  const target = validPid(victim) ? server?.players?.[victim]?.acc : null
  if (!target || target === uid || server.players[playerId]?.acc !== uid) return { ok: true, n: 0 }
  if (!matchSaysKilled(server, playerId, victim, now)) return { ok: true, wait: true }
  // All of it in one step, so two killers can't both have it.
  let pots = null
  await db.transaction(`bounties/${target}`, (cur) => {
    pots = cur
    return null
  })
  const updates = { [`servers/${serverId}/players/${victim}/bty`]: 0 }
  let n = 0
  let name = ''
  for (const [by, p] of entries(pots)) {
    updates[`bountyBy/${by}/${target}`] = null
    if (Number(p?.until) > now) {
      n += coins(p)
      name = p.name || name
    } else Object.assign(updates, payLine(by, coins(p), 'back', p?.name))
  }
  if (n) Object.assign(updates, payLine(uid, n, 'kill', name))
  await db.update(updates)
  return { ok: true, n }
}

async function collect(db, { tok }, now) {
  const uid = await signedIn(tok)
  for (const [target, until] of entries(await db.get(`bountyBy/${uid}`))) if (Number(until) <= now) await settle(db, uid, target, now)
  if (!(await db.get(`bountyPays/${uid}`))) return { ok: true, pays: [] }
  let got = null
  await db.transaction(`bountyPays/${uid}`, (cur) => {
    got = cur
    return null
  })
  return { ok: true, pays: entries(got).map(([, p]) => ({ n: coins(p), k: p.k === 'back' ? 'back' : 'kill', name: String(p.name || '') })).filter((p) => p.n) }
}

export async function bountyCall(db, fs, body = {}, now = Date.now()) {
  if (body.do === 'look') return look(db, body, now)
  if (body.do === 'place') return place(db, fs, body, now)
  if (body.do === 'here') return here(db, body, now)
  if (body.do === 'kill') return kill(db, body, now)
  if (body.do === 'collect') return collect(db, body, now)
  throw new ServerError(400, 'bad-request')
}

// Delete My Account (deleteAccount.js): what others put on this player goes
// back to them; what this player placed or was owed goes.
export async function forgetBounties(db, uid) {
  let pots = null
  await db.transaction(`bounties/${uid}`, (cur) => {
    pots = cur
    return null
  })
  const updates = { [`bountyBy/${uid}`]: null, [`bountyPays/${uid}`]: null }
  for (const [by, p] of entries(pots)) Object.assign(updates, { [`bountyBy/${by}/${uid}`]: null }, payLine(by, coins(p), 'back', 'Deleted Player'))
  for (const [target] of entries(await db.get(`bountyBy/${uid}`))) updates[`bounties/${target}/${uid}`] = null
  await db.update(updates)
}
