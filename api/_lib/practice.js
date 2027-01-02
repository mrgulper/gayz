// Practice Mode (2026-12-25): the owner's tools on a pretend game. The same
// code as the real thing (admin.js, servers.js), but on its own little world:
//   - every path sits under practice/ (firebaseAdmin.js underRoot, the way
//     the test site does it), so nothing here can touch the real data
//   - instead of the players' accounts it gets `pretendAccounts`: a short
//     list of made-up people. The real Firestore is never handed over
//   - no Discord alerts (inbox.js looks at `db.practice`)
//   - the few actions that lead out of it are refused (NOT_HERE)
//
// The tools ask with { action: 'practice', do: '<action>', ... }. A name of
// its own on purpose: a version of the game from before this existed (Undo
// Update can bring one back) then says "bad-action", never does it for real.
//
// practice/sim { made, tick, players: [{ serverId, playerId, token }] }
import { ServerError, createServer, joinServer, syncServer } from './servers.js'
import { underRoot } from './firebaseAdmin.js'
import { ADMIN_ACTIONS } from './admin.js'
import { STAT_CATS } from './playStats.js'

export const PRACTICE_ROOT = 'practice'
// A world left alone this long starts over by itself.
export const PRACTICE_KEEP_MS = 24 * 60 * 60 * 1000
const TICK_MS = 1200
const ZOMBIES_MOST = 60
// These open the real game, or make keys and files that work outside.
const NOT_HERE = new Set(['practice', 'dropIn', 'replayTicket', 'testOpen', 'testInvite', 'testPick', 'alertTest', 'discordUpdatesPost', 'backup', 'restore', 'helperLogin', 'helperReports', 'helperCheck', 'coAdd', 'coNewPassword', 'coSetTabs', 'coSwitch', 'coRemove', 'coAnswer', 'coLogin', 'coDo'])

const PEOPLE = [
  ['PRETEND1', 'Practice Pat', 14], ['PRETEND2', 'Fake Frankie', 9], ['PRETEND3', 'Made-up Max', 22], ['PRETEND4', 'Test Tess', 5],
  ['PRETEND5', 'Not-real Noah', 31], ['PRETEND6', 'Dummy Dee', 3], ['PRETEND7', 'Pretend Pip', 12],
]
const uidOf = (pid) => `pretend${pid.slice(-1)}`
const day = (ms) => new Date(ms).toISOString().slice(0, 10)
const rnd = (a, b) => a + Math.random() * (b - a)

function pretendAccounts(db) {
  const rows = async () => {
    const names = (await db.get('nameChanges')) || {}
    return PEOPLE.map(([pid, name, night], i) => ({ uid: uidOf(pid), pid, playerId: pid, name: names[pid]?.name || name, nickname: names[pid]?.name || name, lastActiveAt: Date.now() - i * 3600000, bestNight: night, bestKills: night * 41, bestKillStreak: night * 2, achievementCount: night }))
  }
  const own = {
    accountsByPid: async (pid) => (await rows()).filter((r) => r.pid === pid),
    countActiveSince: async (since) => (await rows()).filter((r) => r.lastActiveAt >= since).length,
    accountsByName: async (name) => (await rows()).filter((r) => r.name === name),
    accountByUid: async (uid) => (await rows()).find((r) => r.uid === uid) || { pid: '', nickname: '' },
    boardRowsByUids: async (uids) => (await rows()).filter((r) => uids.includes(r.uid)),
    topBy: async (field, dir) => (await rows()).filter((r) => r[field] !== undefined).sort((a, b) => (dir === 'ASCENDING' ? 1 : -1) * (a[field] - b[field])),
    recentChat: async (room) => Object.entries((await db.get(`chatRows/${room}`)) || {}).map(([id, m]) => ({ id, ...m })).sort((a, b) => b.at - a.at),
    chatByUid: async (room, uid) => (await own.recentChat(room)).filter((m) => m.uid === uid),
    deleteChat: (room, id) => db.update({ [`chatRows/${room}/${id}`]: null }),
    postStaffChat: (uid, nick, text, now) => db.update({ [`chatRows/globalChat/m${now}`]: { uid, nick, text, at: now } }),
    playerIdOwner: async (id) => (PEOPLE.some(([pid]) => pid === id) ? uidOf(id) : null),
    skinByPid: async () => ({ skin: '', nickname: '', noAccount: true }),
    readSave: async () => null,
    readCopy: async () => null,
    ...Object.fromEntries(['setChatMute', 'clearChatMute', 'claimPlayerIdFor', 'setLeaderboardPid', 'setLeaderboardName', 'pruneCopies'].map((k) => [k, async () => {}])),
    ...Object.fromEntries(['reports', 'likedMaps', 'copiesOf', 'savesSince'].map((k) => [k, async () => []])),
  }
  return own
}

// A fresh pretend world: two games with people in them, a few reports and
// messages, two weeks of play counts, and some changes to try Undo on.
async function build(db, now) {
  const MIN = 60000
  const id = (n) => `${now - n * MIN}p`
  const stats = {}
  for (let d = 0; d < 14; d++) {
    for (const [who, part] of [['s', 1], ['g', 2]]) {
      const n = Math.round(rnd(4, 12)) * part
      const hours = {}
      for (let i = 0; i < n; i++) { const h = String(Math.floor(rnd(14, 24))); hours[h] = (hours[h] || 0) + 1 }
      stats[`stats/${day(now - d * 86400000)}/${who}`] = { sum: { players: n, visits: n * 2, runs: n * 3 }, hour: hours, device: { computer: n, phone: Math.ceil(n / 2) }, mode: { [STAT_CATS.mode.keys[0]]: n * 2 } }
    }
  }
  await db.update({
    ...stats,
    pidIps: Object.fromEntries(PEOPLE.map(([pid], i) => [pid, { [`pretendaddress000${i}`]: now - i * 40 * MIN }])),
    playerReports: {
      [id(9)]: { target: 'PRETEND5', targetName: 'Not-real Noah', by: 'PRETEND2', byName: 'Fake Frankie', where: 'chat', text: 'Keeps blocking the door so nobody can get out', at: now - 9 * MIN },
      [id(50)]: { target: 'PRETEND3', targetName: 'Made-up Max', by: 'PRETEND4', byName: 'Test Tess', where: 'server', text: 'I think he can fly', at: now - 50 * MIN },
    },
    feedback: {
      pract1: { kind: 'idea', text: 'Please add a zombie that dances', pid: 'PRETEND7', nick: 'Pretend Pip', at: now - 20 * MIN },
      pract2: { kind: 'bug', text: 'I got stuck in the wall by the diner', pid: 'PRETEND2', nick: 'Fake Frankie', at: now - 70 * MIN },
    },
    errors: { pract0001: { msg: 'A pretend error: x is not a function', where: 'Pretend.js', count: 3, phone: 1, computer: 2, first: now - 300 * MIN, last: now - 30 * MIN } },
    cheatAlerts: { practalert: { uid: uidOf('PRETEND3'), name: 'Made-up Max', pid: 'PRETEND3', why: ['9999 kills in one game'], at: now - 45 * MIN } },
    watchList: { PRETEND5: { at: now - 5 * 86400000, until: 0, why: 'Reported before', name: 'Not-real Noah', seen: now } },
    chatRows: {
      globalChat: { m1: { uid: uidOf('PRETEND1'), nick: 'Practice Pat', text: 'anyone want to do the boss?', at: now - 12 * MIN }, m2: { uid: uidOf('PRETEND7'), nick: 'Pretend Pip', text: 'me! joining now', at: now - 11 * MIN } },
      serverChat: { m3: { uid: uidOf('PRETEND4'), nick: 'Test Tess', text: 'is this thing on', at: now - 60 * MIN } },
    },
  })
  // A pretend Discord bot, with a few of the real one's numbers.
  const num = (key, group, label, def, min, max, unit) => ({ key, group, label, def, min, max, unit })
  await db.update({
    botStatus: {
      at: now, up: now - 3 * 86400000,
      list: [
        num('raidReward', 'Boss Raids', 'Prize for everyone who hit the boss', 40, 0, 1000, 'brains'),
        num('raidMinutes', 'Boss Raids', 'Time to beat the boss', 15, 1, 60, 'minutes'),
        num('zombieReward', 'Zombie Outbreaks', 'Prize for shooting the zombie', 25, 0, 1000, 'brains'),
        num('dailyBase', 'Daily brains', 'Brains from /daily', 50, 0, 5000, 'brains'),
        num('priceTitle', 'Brains Shop', 'Price of a title', 500, 1, 100000, 'brains'),
      ],
    },
    'botSettings/zombieReward': 30,
  })
  const players = []
  const enter = async (n, serverId, x, z) => {
    const [pid, nickname] = PEOPLE[n]
    const r = serverId ? await joinServer(db, { serverId, nickname, pid }, now) : await createServer(db, { nickname, pid, name: n ? 'Pretend Camp' : 'Pretend City' }, now)
    players.push({ serverId: r.serverId, playerId: r.playerId, token: r.token, x, z })
    return r.serverId
  }
  const city = await enter(0, null, 8, 8)
  await enter(1, city, -20, 14)
  await enter(2, city, 26, -18)
  const camp = await enter(3, null, 60, 40)
  await enter(4, camp, 72, 52)
  for (const p of players) await db.update({ [`servers/${p.serverId}/players/${p.playerId}/x`]: p.x, [`servers/${p.serverId}/players/${p.playerId}/z`]: p.z })
  // Real changes, so History has something to undo.
  const act = (name, body) => ADMIN_ACTIONS[name](db, body, pretendAccounts(db))
  await act('banner', { text: 'This is a pretend banner', style: 'celebrate', minutes: 0 })
  await act('kick', { pid: 'PRETEND6', nick: 'Dummy Dee', minutes: 1440, reason: 'Being pretend rude' })
  await db.update({ sim: { made: now, tick: now, players: players.map(({ serverId, playerId, token }) => ({ serverId, playerId, token })) } })
}

// What the pretend host does with the owner's orders, so the map shows it.
function obey(zombies, q, me) {
  const add = (n, more = {}) => {
    const have = new Set(Object.keys(zombies))
    for (let i = 1; n > 0 && Object.keys(zombies).length < ZOMBIES_MOST; i++) {
      if (have.has(`z${i}`)) continue
      const a = rnd(0, Math.PI * 2)
      zombies[`z${i}`] = { x: (q.x ?? me.x) + Math.cos(a) * rnd(10, 22), y: 0, z: (q.z ?? me.z) + Math.sin(a) * rnd(10, 22), r: 0, hp: 100, max: 100, boss: false, ...more }
      n--
    }
  }
  if (q.k === 'horde') add(q.n)
  if (q.k === 'boss' || q.k === 'bigboss') add(1, { boss: true })
  if (q.k === 'clear') for (const k of Object.keys(zombies)) delete zombies[k]
  if (q.k === 'bossOff') for (const [k, z] of Object.entries(zombies)) if (z.boss) delete zombies[k]
}

// The pretend players take a step: they walk about, the zombies follow.
async function tick(db, sim, now) {
  const servers = (await db.get('servers')) || {}
  const alive = (sim.players || []).filter((p) => servers[p.serverId]?.players?.[p.playerId] && !servers[p.serverId].closed)
  await db.update({ 'botStatus/at': now })
  // Nobody asked for a while: they were here all along, not gone quiet.
  if (alive.length) await db.update(Object.fromEntries(alive.map((p) => [`servers/${p.serverId}/players/${p.playerId}/t`, now])))
  await Promise.all([...new Set(alive.map((p) => p.serverId))].map(async (serverId) => {
    for (const p of alive.filter((a) => a.serverId === serverId)) {
      const server = await db.get(`servers/${serverId}`)
      const me = server?.players?.[p.playerId]
      if (!me) continue
      const at = { x: Number(me.x) || 0, z: Number(me.z) || 0 }
      const orders = Object.values(me.oq || {}).filter((c) => c?.k === 'tp').at(-1)
      if (orders) Object.assign(at, { x: orders.x, z: orders.z })
      else if (!me.frz) Object.assign(at, { x: at.x + rnd(-3, 3), z: at.z + rnd(-3, 3) })
      const body = { serverId, playerId: p.playerId, token: p.token, state: { x: at.x, y: 0, z: at.z, kills: (Number(me.kills) || 0) + (Math.random() < 0.2 ? 1 : 0) } }
      if (server.host === p.playerId) {
        const zombies = { ...(server.zombies || {}) }
        if (!server.wave) obey(zombies, { k: 'horde', n: 6 }, at)
        for (const q of Object.values(server.hq || {})) obey(zombies, q, at)
        for (const z of Object.values(zombies)) Object.assign(z, { x: z.x + Math.sign(at.x - z.x) * rnd(0, 1.5), z: z.z + Math.sign(at.z - z.z) * rnd(0, 1.5) })
        Object.assign(body, { zombies, wave: Math.max(1, Number(server.wave) || 0) })
      }
      await syncServer(db, body, now)
    }
  }))
}

// api/admin.js hands every { action: 'practice' } here.
export async function practice(realDb, body = {}, now = Date.now()) {
  const db = { ...underRoot(realDb, PRACTICE_ROOT), practice: true }
  const { do: name, ...args } = body
  delete args.action
  if (name === 'start') {
    const sim = await db.get('sim')
    if (args.fresh === true || !sim || now - (Number(sim.made) || 0) > PRACTICE_KEEP_MS) {
      await realDb.update({ [PRACTICE_ROOT]: null })
      await build(db, now)
    }
    return { ok: true }
  }
  if (NOT_HERE.has(name)) throw new ServerError(400, 'not-in-practice')
  const fn = Object.hasOwn(ADMIN_ACTIONS, name || '') ? ADMIN_ACTIONS[name] : null
  if (!fn) throw new ServerError(400, 'bad-action')
  const sim = await db.get('sim')
  if (!sim) throw new ServerError(410, 'practice-over')
  const turn = await db.transaction('sim/tick', (at) => (now - (Number(at) || 0) >= TICK_MS ? now : undefined))
  if (turn.committed) await tick(db, sim, now).catch(() => {})
  return fn(db, args, pretendAccounts(db))
}
