import { test, expect } from '@playwright/test'
import { fakeServerDb } from './fakeServerDb.js'
import { publicConfig, reportPlayer, redeemCode, claimGiftFor, ADMIN_ACTIONS } from '../api/_lib/admin.js'
import { sendFeedback, votePoll, contentReportAlert } from '../api/_lib/inbox.js'
import { setRoleLookupForTests } from '../api/_lib/roles.js'
import { runAutopilot } from '../api/_lib/autopilot.js'
import { claimId, askerOf, mustBeMine, takeShare, dayBox, forgetSignInsForTests, SHARES } from '../api/_lib/whoAsks.js'
import { closeOldRooms, ROOM_DAYS } from '../api/_lib/oldRooms.js'
import { gotoAndWaitForGame } from './helpers.js'

// A Player ID belongs to one account, and typing somebody else's gets you
// nothing (2026-12-26). The database rules are tried in
// scripts/check-rules.mjs.
const DAY = 86400000
const t0 = 1_798_000_000_000
const ANN = 'token-for-uidAnn'
const TROLL = 'token-for-uidTroll'
const IP = 'connectionAAAAAAAAAAAAAA'

test.beforeEach(() => {
  forgetSignInsForTests()
  setRoleLookupForTests(async (tok) => (String(tok).startsWith('token-for-') ? String(tok).slice(10) : null))
})

// playerIds and leaderboard entries: { pid: { uid, auto } }, [{ uid, playerId }].
function fakeFs(ids = {}, players = []) {
  return {
    ids,
    playerIdOwner: async (id) => ids[id]?.uid || null,
    accountsByPid: async (pid) => players.filter((p) => p.playerId === pid),
    find: async ({ value }) => Object.entries(ids).filter(([, d]) => d.uid === value).map(([id, d]) => ({ id, path: `playerIds/${id}`, data: { auto: d.auto ?? null } })),
    claimPlayerIdFor: async (uid, id, _now, auto) => { if (ids[id] && ids[id].uid !== uid) throw new Error('taken'); ids[id] = { uid, ...(auto ? { auto: true } : {}) } },
    removeDocs: async (paths) => { for (const p of paths) delete ids[p.split('/')[1]] },
  }
}

test('one Player ID, one account: nobody can take or collect them', async () => {
  const db = fakeServerDb()
  const board = [{ uid: 'uidAnn', playerId: 'ANN001' }]
  const fs = fakeFs({}, board)
  await expect(claimId(db, fs, { pid: 'ANN001' }, t0)).rejects.toMatchObject({ status: 401 })
  await expect(claimId(db, fs, { tok: ANN, pid: 'no' }, t0)).rejects.toMatchObject({ status: 400 })
  await expect(claimId(db, null, { tok: ANN, pid: 'ANN001' }, t0)).rejects.toMatchObject({ status: 503 })
  // Somebody without it on their entry: no.
  expect(await claimId(db, fs, { tok: TROLL, pid: 'ANN001' }, t0)).toEqual({ ok: false, taken: true })
  expect(await claimId(db, fs, { tok: 'token-for-uidNew', pid: 'ANN001' }, t0)).toEqual({ ok: false, taken: true })
  await expect(claimId(db, fs, { tok: TROLL, pid: 'ANN001', buy: true }, t0)).rejects.toMatchObject({ code: 'taken' })
  expect(fs.ids).toEqual({})
  // Somebody who copied it onto theirs: nobody
  // gets it by itself, until the team has given one of them another ID.
  board.unshift({ uid: 'uidTroll', playerId: 'ANN001' })
  expect(await claimId(db, fs, { tok: TROLL, pid: 'ANN001' }, t0)).toEqual({ ok: false, taken: true })
  expect(await claimId(db, fs, { tok: ANN, pid: 'ANN001' }, t0)).toEqual({ ok: false, taken: true })
  expect(fs.ids).toEqual({})
  expect(db.root.idOwners).toBeUndefined()
  board.shift()
  // The one player who shows it: yes, and again.
  expect(await claimId(db, fs, { tok: ANN, pid: 'ANN001' }, t0)).toEqual({ ok: true })
  expect(await claimId(db, fs, { tok: ANN, pid: 'ANN001' }, t0)).toEqual({ ok: true })
  expect(fs.ids).toEqual({ ANN001: { uid: 'uidAnn', auto: true } })
  expect(db.root.idOwners).toEqual({ ANN001: 'uidAnn' })
  expect(await claimId(db, fs, { tok: TROLL, pid: 'ANN001' }, t0)).toEqual({ ok: false, taken: true })
  // A bought one takes the place of the old one.
  expect(await claimId(db, fs, { tok: ANN, pid: 'ANNIE', buy: true }, t0)).toEqual({ ok: true })
  expect(fs.ids).toEqual({ ANNIE: { uid: 'uidAnn' } })
  expect(db.root.idOwners).toEqual({ ANNIE: 'uidAnn' })
  // Another device of hers with another ID never loses her the bought one.
  expect(await claimId(db, fs, { tok: ANN, pid: 'OTHER1' }, t0)).toEqual({ ok: true, own: false })
  expect(fs.ids).toEqual({ ANNIE: { uid: 'uidAnn' } })
  // Collecting: always just one, and only a few changes a day.
  for (let i = 0; i < SHARES.claimId; i++) await claimId(db, fs, { tok: TROLL, pid: `NICE${i}`, buy: true }, t0)
  await expect(claimId(db, fs, { tok: TROLL, pid: 'NICE99', buy: true }, t0)).rejects.toMatchObject({ status: 429 })
  expect(Object.keys(fs.ids).sort()).toEqual(['ANNIE', `NICE${SHARES.claimId - 1}`])
  await claimId(db, fs, { tok: TROLL, pid: 'NICE99', buy: true }, t0 + DAY)
  expect(Object.keys(fs.ids).sort()).toEqual(['ANNIE', 'NICE99'])
})

test("somebody else's Player ID: no gifts, no private answers, no codes", async () => {
  const db = fakeServerDb()
  await db.update({
    'idOwners/ANN001': 'uidAnn',
    'warnings/ANN001/100': { text: 'Stop it', at: t0 },
    'playerGifts/ANN001/gift1': { coins: 500, at: t0 },
    'feedbackReplies/ANN001/r1': { text: 'private answer', orig: 'my words', at: t0 },
    'bans/ANN001': { until: 0, reason: 'x', at: t0 },
    'giftCodes/CODE1234': { coins: 100, skins: [], uses: 0, max: 0, at: t0 },
  })
  for (const who of [{}, { tok: TROLL }, { tok: 'nonsense-token' }]) {
    const cfg = await publicConfig(db, { pid: 'ANN001', ...who }, t0)
    expect(cfg).toMatchObject({ warnings: [], replies: [], myGifts: [], myTakes: [], rewinds: [], myRoles: null })
    // A ban shows either way: leaving out the sign-in is no way around it.
    expect(cfg.ban).toBeTruthy()
    await expect(mustBeMine(db, { pid: 'ANN001', ...who })).rejects.toMatchObject({ status: 401, code: 'sign-in' })
    expect(await redeemCode(db, { pid: 'ANN001', code: 'CODE1234', ...who }, t0)).toEqual({ error: 'sign-in' })
  }
  const cfg = await publicConfig(db, { pid: 'ANN001', tok: ANN }, t0)
  expect(cfg.replies[0].text).toBe('private answer')
  expect(cfg.warnings.length).toBe(1)
  await mustBeMine(db, { pid: 'ANN001', tok: ANN })
  expect(await claimGiftFor(db, { pid: 'ANN001', id: cfg.myGifts[0].id })).toMatchObject({ ok: true, coins: 500 })
  expect(await redeemCode(db, { pid: 'ANN001', code: 'CODE1234', tok: ANN }, t0)).toMatchObject({ ok: true })
  // Once per account, also after changing the Player ID.
  expect(await redeemCode(db, { pid: 'ANN002', code: 'CODE1234', tok: ANN }, t0)).toEqual({ error: 'already' })
  // Guests keep theirs: nobody owns the ID.
  await db.update({ 'warnings/GUEST1/100': { text: 'Hey', at: t0 } })
  expect((await publicConfig(db, { pid: 'GUEST1' }, t0)).warnings.length).toBe(1)
  await mustBeMine(db, { pid: 'GUEST1' })
})

test('reports: say whose they really are, count one person once, and stop at a limit', async () => {
  const db = fakeServerDb()
  await db.update({ 'idOwners/ANN001': 'uidAnn' })
  const all = () => Object.values(db.root.playerReports || {})
  await reportPlayer(db, { target: 'BAD001', by: 'ANN001', byName: 'Ann', tok: ANN, _ip: IP }, t0)
  expect(all()[0]).toMatchObject({ by: 'ANN001', who: 'u_uidAnn' })
  expect(all()[0].unsure).toBeFalsy()
  // In Ann's name, by somebody else: kept, marked, and it doesn't stop hers.
  await reportPlayer(db, { target: 'BAD002', by: 'ANN001', byName: 'Ann', _ip: IP }, t0 + 1)
  expect(all()[1]).toMatchObject({ unsure: true, who: `c_${IP}` })
  expect(await reportPlayer(db, { target: 'BAD002', by: 'ANN001', tok: ANN, _ip: IP }, t0 + 2)).toEqual({ ok: true })
  // Made-up IDs from one connection: a limit, and one person for Autopilot.
  const made = fakeServerDb()
  for (let i = 0; i < SHARES.report; i++) await reportPlayer(made, { target: 'NICE01', targetName: 'Nice', by: `MADE${i}`, _ip: IP }, t0 + i)
  await expect(reportPlayer(made, { target: 'NICE01', by: 'MADE99', _ip: IP }, t0 + 50)).rejects.toMatchObject({ status: 429, code: 'too-many' })
  await reportPlayer(made, { target: 'NICE01', by: 'MADE99', _ip: IP }, t0 + DAY)
  expect(new Set(Object.values(made.root.playerReports).map((r) => r.who)).size).toBe(1)
})

test('Autopilot counts people, not typed Player IDs', async () => {
  const run = async (ips) => {
    const db = fakeServerDb()
    await ADMIN_ACTIONS.autoSave(db, { rule: { name: 'Many reports', when: { k: 'report', n: 3, hours: 1 }, then: [{ k: 'mute', minutes: 60 }], gap: 60 } })
    const now = Date.now()
    for (const [i, ip] of ips.entries()) await reportPlayer(db, { target: 'NICE01', targetName: 'Nice', by: `MADE${i}`, _ip: ip }, now + i)
    return (await runAutopilot(db, null, now + 1000, { always: true })).ran
  }
  expect(await run([IP, IP, IP, IP])).toBe(0)
  expect(await run([IP, 'connectionBBBBBBBBBBBBBB', 'connectionCCCCCCCCCCCCCC'])).toBe(1)
})

test('guests: a few votes, codes and messages per connection; players with an account one each', async () => {
  const db = fakeServerDb()
  await db.update({ 'liveConfig/poll': { id: 'p1', q: 'Which?', options: ['a', 'b'], until: t0 + DAY }, 'giftCodes/CODE1234': { coins: 100, skins: [], uses: 0, max: 50, at: t0 } })
  const vote = (n, more = {}) => votePoll(db, { pid: `MADE${n}`, id: 'p1', choice: 1, _ip: IP, ...more }, t0)
  for (let i = 0; i < SHARES.vote; i++) expect(await vote(i)).toEqual({ ok: true, already: false })
  expect(await vote(0)).toEqual({ ok: true, already: true })
  await expect(vote(99)).rejects.toMatchObject({ code: 'too-many' })
  expect(await vote(99, { tok: ANN })).toEqual({ ok: true, already: false })
  expect(await vote(98, { tok: ANN })).toEqual({ ok: true, already: true })
  expect(Object.keys(db.root.pollVotes.p1).length).toBe(SHARES.vote + 1)

  const code = (n, more = {}) => redeemCode(db, { pid: `MADE${n}`, code: 'CODE1234', _ip: IP, ...more }, t0)
  for (let i = 0; i < SHARES.code; i++) expect(await code(i)).toMatchObject({ ok: true })
  expect(await code(99)).toEqual({ error: 'guests-full' })
  expect(await code(99, { tok: ANN })).toMatchObject({ ok: true })
  expect(db.root.giftCodes.CODE1234.uses).toBe(SHARES.code + 1)

  for (let i = 0; i < SHARES.feedback; i++) await sendFeedback(db, { pid: `MADE${i}`, text: 'hello', _ip: IP }, t0 + i)
  await expect(sendFeedback(db, { pid: 'MADE99', text: 'hello', _ip: IP }, t0 + 99)).rejects.toMatchObject({ code: 'too-many' })
  expect(Object.values(db.root.feedback)[0].unsure).toBe(true)
  for (let i = 0; i < SHARES.mapAlert; i++) await contentReportAlert(db, { kind: 'map', code: `MAP${i}X`, _ip: IP }, t0)
  await expect(contentReportAlert(db, { kind: 'map', code: 'MAP99X', _ip: IP }, t0)).rejects.toMatchObject({ status: 429 })
  // Yesterday's counts go away by themselves.
  await takeShare(db, dayBox(t0 + 3 * DAY), 'c_other', 'report', t0 + 3 * DAY)
  expect(Object.keys(db.root.askShare).filter((k) => k.startsWith('d_'))).toEqual([dayBox(t0 + 3 * DAY)])
  // No account and no address (a run on this machine): never in the way.
  expect((await askerOf(db, { pid: 'MADE1' })).who).toBe(null)
})

test('old Build Together rooms are cleaned up, the open ones stay', async () => {
  const db = fakeServerDb()
  const docs = new Map([['buildRooms/OLD001', t0 - 40 * DAY], ['buildRooms/OLD001/edits/a', 1], ['buildRooms/OLD001/edits/b', 1], ['buildRooms/OLD001/players/x', 1], ['buildRooms/NEW001', t0 - (ROOM_DAYS - 1) * DAY], ['buildRooms/NEW001/edits/a', 1]])
  let asked = 0
  const fs = {
    olderThan: async (coll, field, before, limit) => { asked++; expect([coll, field]).toEqual(['buildRooms', 'createdAt']); return [...docs].filter(([p, at]) => p.split('/').length === 2 && at < before).map(([p]) => p.split('/')[1]).slice(0, limit) },
    find: async ({ parent, coll }) => [...docs.keys()].filter((p) => p.startsWith(`${parent}/${coll}/`)).map((path) => ({ path })),
    removeDocs: async (paths) => { for (const p of paths) docs.delete(p) },
  }
  expect(await closeOldRooms(db, fs, t0)).toEqual({ closed: 1 })
  expect([...docs.keys()]).toEqual(['buildRooms/NEW001', 'buildRooms/NEW001/edits/a'])
  // Once a day, and never without the database.
  expect(await closeOldRooms(db, fs, t0 + 1000)).toBe(null)
  expect(asked).toBe(1)
  expect(await closeOldRooms(db, null, t0)).toBe(null)
  expect(await closeOldRooms(db, fs, t0 + DAY)).toEqual({ closed: 0 })
})

test('the game sends the sign-in along, and puts its Player ID on the account once', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const sent = []
    window.__liveConfigForTests = async (body) => { sent.push(body); return body.action ? { ok: true } : { banner: null, events: {}, hidden: { maps: [], builds: [] } } }
    window.__playerVoiceForTests = window.__liveConfigForTests
    Object.defineProperty(g, '_cloudUid', { configurable: true, get: () => window.__me || null, set: () => {} })
    g.settings.playerId = 'ANN001'
    await g.__liveAsk()
    const guest = sent.at(-1)
    window.__me = 'uidAnn'
    window.__roleTokenForTests = 'token-for-uidAnn'
    window.__fsForTests = { db: {}, auth: {}, app: {}, authMod: {}, fsMod: { doc: (_db, ...p) => ({ path: p.join('/') }), setDoc: async () => {}, updateDoc: async () => {}, increment: (n) => n } }
    await g.__liveAsk()
    const signedIn = sent.at(-1)
    const claims = () => sent.filter((b) => b.action === 'claimId')
    await g._pushOnlineStats()
    await new Promise((res) => setTimeout(res, 200))
    await g._pushOnlineStats()
    await new Promise((res) => setTimeout(res, 200))
    const once = claims().slice()
    g.settings.playerId = 'ANNIE'
    await g._pushOnlineStats()
    await new Promise((res) => setTimeout(res, 200))
    return { guest, signedIn, once, later: claims().length, kept: localStorage.getItem('gayz-id-claimed') }
  })
  expect(r.guest).toEqual({ pid: 'ANN001' })
  expect(r.signedIn).toEqual({ pid: 'ANN001', tok: 'token-for-uidAnn' })
  expect(r.once).toEqual([{ action: 'claimId', tok: 'token-for-uidAnn', pid: 'ANN001' }])
  expect(r.later).toBe(2)
  expect(r.kept).toBe('uidAnn ANNIE')
})

test('Build Together: the host removes somebody, and that player is told', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    Object.defineProperty(g, '_cloudUid', { get: () => 'me', set: () => {}, configurable: true })
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const calls = []
    let refuse = false
    let edits
    let players
    const pal = () => ({ uid: 'pal', name: 'Pal', x: 1, y: 1, z: 1, yaw: 0, at: Date.now() })
    let room = null
    const no = () => Object.assign(new Error('no'), { code: 'permission-denied' })
    g.__buildRoomBackendForTests = {
      createBuildRoom: async (uid, hostName, name, base, data) => { room = { hostUid: uid, hostName, name, base, data }; return { ok: true, code: 'ROOM01' } },
      fetchBuildRoom: async () => room,
      sendBuildRoomEdit: async () => { if (refuse) throw no() },
      setBuildRoomPlayer: async () => { if (refuse) throw no() },
      removeBuildRoomPlayer: async () => {},
      removeFromBuildRoom: async (code, uid) => { calls.push([code, uid]) },
      subscribeBuildRoomEdits: (code, cb) => { edits = cb; return () => {} },
      subscribeBuildRoomPlayers: (code, cb) => { players = cb; cb([pal()]); return () => {} },
    }
    window.confirm = () => true
    await g._enterBuildMode()
    const bt = g.buildMode.together
    const rows = () => [...document.querySelectorAll('#build-together-list .community-map-row')].map((el) => el.querySelector('.build-together-who').textContent)
    const out = {}
    const box = () => document.querySelector('#build-together-panel .build-share-box').offsetHeight
    bt.openPanel()
    out.boxBefore = box()
    await bt.host()
    bt.openPanel()
    // Somebody who changed something and isn't here can be removed as well.
    edits([{ id: 'e1', uid: 'zed', name: 'Zed <b>', ops: JSON.stringify([['p', 9, 0, 9, 'gold']]) }])
    out.rows = rows()
    out.height = document.getElementById('build-together-list').offsetHeight
    out.box = box()
    const row = [...document.querySelectorAll('#build-together-list .community-map-row')].find((el) => el.textContent.startsWith('Pal'))
    row.querySelector('button').click()
    await wait(100)
    out.calls = calls.slice()
    out.after = rows()
    out.figures = bt._others.size
    players([pal()])
    out.staysOut = bt._others.size === 0 && rows().length === 1
    out.sameBox = box() === out.box && box() === out.boxBefore
    await bt.leave()
    // The host coming back can still remove people; a friend can't.
    room.out = ['pal']
    await bt.join('ROOM01')
    out.hostAgain = bt.isHost && bt._others.size === 0
    await bt.leave()
    room.hostUid = 'someone'
    room.out = []
    await bt.join('ROOM01')
    out.friendSeesList = getComputedStyle(document.getElementById('build-together-list')).display !== 'none'
    // The host removed me: the next thing I send is refused.
    refuse = true
    bt._sendPresence(true)
    await wait(100)
    out.stillIn = bt.active
    out.toast = g.loreToast.textContent
    g._exitBuildMode()
    return out
  })
  expect(r.rows).toEqual(['Pal', 'Zed <b> (not here now)'])
  expect(r.height).toBeGreaterThan(100)
  expect(r.calls).toEqual([['ROOM01', 'pal']])
  expect(r.after).toEqual(['Zed <b> (not here now)'])
  expect(r.figures).toBe(0)
  expect(r.staysOut).toBe(true)
  expect(r.sameBox).toBe(true)
  expect(r.hostAgain).toBe(true)
  expect(r.friendSeesList).toBe(false)
  expect(r.stillIn).toBe(false)
  expect(r.toast).toContain('out of this room')
})
