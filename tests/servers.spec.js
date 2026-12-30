import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fairClock, fakeServerDb, serverCalls } from './fakeServerDb.js'
import { recordStats } from '../api/_lib/playStats.js'
import { PROVIDERS, isCallback, missingKeys, firebaseUid, cleanProfile, sameState, resultPage, siteOrigin } from '../api/_lib/oauth.js'
import { createServer, joinServer, listServers, syncServer, leaveServer, MAX_PLAYERS, STALE_MS, JOIN_GRACE_MS, RAFFLE_MS, TICKET_MS, MAX_TICKETS } from '../api/_lib/servers.js'
import { setVoiceLookupForTests } from '../api/_lib/voice.js'
import { publicConfig, reportPlayer, adminState, setBanner, setEvents, kickPlayer, unban, hideContent, dismissContentReport, dismissPlayerReport, seenWarning, redeemCode, CODE_TRIES_PER_HOUR, REPORT_GAP_MS, ADMIN_ACTIONS, publicHallOfFame, claimGiftFor, ipBan, ipUnban, changeId, warnPlayer, playerCard, changeName, ownName, setMotd, activePlayers } from '../api/_lib/admin.js'
import { CURRENCIES, CURRENCY_MAX } from '../src/game/Currencies.js'

// The owner dropping in (OwnerDropIn.js): a pass from the owner's tools
// lets them in visible (gold tag) or invisible (sent to nobody, changes
// nothing), past full / locked / banned.
test('servers: the owner drops in visible or invisible', async () => {
  const db = fakeServerDb()
  // The pass is made on the real clock (ADMIN_ACTIONS.dropIn).
  const t0 = Date.now()
  const a = await createServer(db, { nickname: 'Ann', access: 'nobody' }, t0)
  for (let i = 1; i < MAX_PLAYERS; i++) await db.update({ [`servers/${a.serverId}/players/p${i}xx`]: { nick: `P${i}`, t: t0 } })
  // No pass (or a made-up one): locked and full as usual.
  await expect(joinServer(db, { serverId: a.serverId, nickname: 'X' }, t0 + 1)).rejects.toMatchObject({ status: 409 })
  await expect(joinServer(db, { serverId: a.serverId, nickname: 'X', drop: 'A'.repeat(32) }, t0 + 1)).rejects.toMatchObject({ status: 409 })
  // A pass for another server doesn't work here.
  const other = await createServer(db, { nickname: 'Zed' }, t0)
  const wrong = await ADMIN_ACTIONS.dropIn(db, { serverId: other.serverId, visible: true })
  const wrongPass = new URLSearchParams(wrong.path.slice(2)).get('drop')
  await expect(joinServer(db, { serverId: a.serverId, nickname: 'X', drop: wrongPass }, t0 + 1)).rejects.toMatchObject({ status: 409 })

  const now = Date.now()
  await db.update({ [`servers/${a.serverId}/players/${a.playerId}/t`]: now })
  for (let i = 1; i < MAX_PLAYERS; i++) await db.update({ [`servers/${a.serverId}/players/p${i}xx/t`]: now })
  const ghostPath = (await ADMIN_ACTIONS.dropIn(db, { serverId: a.serverId })).path
  const ghostPass = new URLSearchParams(ghostPath.slice(2)).get('drop')
  expect(ghostPath.startsWith(`/?join=${a.serverId}&drop=`)).toBe(true)
  const g = await joinServer(db, { serverId: a.serverId, nickname: 'Boss', drop: ghostPass }, now + 1)
  expect(g.owner).toBe('ghost')
  // Invisible: never sent to the others, never counted, its blocks, shots and bubbles dropped.
  await syncServer(db, { ...g, state: { x: 9, y: 1, z: 9 }, edits: [{ x: 1, y: 2, z: 3, b: 'stone' }], hits: [{ id: 'z1', dmg: 99 }], say: { n: 1, text: 'boo' } }, now + 2)
  const ra = await syncServer(db, { ...a }, now + 3)
  expect(ra.players[g.playerId]).toBeUndefined()
  expect(ra.edits).toEqual([])
  expect(ra.hits).toEqual([])
  expect(ra.isHost).toBe(true)
  const map = await ADMIN_ACTIONS.liveMap(db)
  const row = map.servers.find((s) => s.id === a.serverId)
  expect(row.players.find((p) => p.slot === g.playerId)).toMatchObject({ ghost: true, nick: 'Boss', x: 9, z: 9 })

  // Visible: everyone gets the Owner mark.
  await leaveServer(db, g)
  const own = await ADMIN_ACTIONS.dropIn(db, { serverId: a.serverId, visible: true })
  const o = await joinServer(db, { serverId: a.serverId, nickname: 'Boss', drop: new URLSearchParams(own.path.slice(2)).get('drop') }, Date.now())
  expect(o.owner).toBe('own')
  await syncServer(db, { ...o, state: { x: 1, y: 1, z: 1 } }, Date.now())
  const ra2 = await syncServer(db, { ...a }, Date.now())
  expect(ra2.players[o.playerId]).toMatchObject({ own: 1, nick: 'Boss' })
  expect(ra2.players.p1xx.own).toBe(0)
  // An ended game can't be dropped into.
  await expect(ADMIN_ACTIONS.dropIn(db, { serverId: 'NOPE22' })).rejects.toMatchObject({ status: 404 })
})

// The Hall of Fame cards (admin.js saveHof ... /api/live 'hof').
// Mode voting (PartyVote.js): a party server follows its host's round to
// another mode; guests' votes (n + mode index) reach the host; Deathmatch
// servers never change.
test('servers: mode voting moves a party server to the voted mode', async () => {
  const db = fakeServerDb()
  const t0 = Date.now()
  const a = await createServer(db, { nickname: 'Ann', mode: 'hide' }, t0)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 1)
  await syncServer(db, { ...b, state: { x: 1, y: 1, z: 1 }, hits: [{ id: 'n2', dmg: 0 }, { id: 'n<b>', dmg: 0 }] }, t0 + 2)
  const ra = await syncServer(db, { ...a, state: { x: 1, y: 1, z: 1 }, party: { k: 'hideSeek', ph: 'end', t: 5, r: 1, nv: [0, 2, 4, 1, 3, 0] } }, t0 + 3)
  expect(ra.hits.map((h) => h.id)).toEqual(['n2'])
  expect((await db.get(`servers/${a.serverId}/party`)).nv).toEqual([0, 2, 4, 1, 3, 0])
  await syncServer(db, { ...a, party: { k: 'kingHill', ph: 'wait', t: 8, r: 1 } }, t0 + 4)
  expect(await db.get(`servers/${a.serverId}/mode`)).toBe('koth')
  expect((await db.get(`servers/${a.serverId}/party`)).k).toBe('kingHill')
  // Not a vote mode: stays as it is.
  await syncServer(db, { ...a, party: { k: 'deathmatch', ph: 'wait', t: 8, r: 1 } }, t0 + 5)
  expect(await db.get(`servers/${a.serverId}/mode`)).toBe('koth')
  const d = await createServer(db, { nickname: 'Dee', mode: 'dm' }, t0)
  await syncServer(db, { ...d, party: { k: 'kingHill', ph: 'wait', t: 8, r: 1 } }, t0 + 6)
  expect(await db.get(`servers/${d.serverId}/mode`)).toBe('dm')
})

test('hall of fame: add, edit, order, remove; players never get Player IDs', async () => {
  const db = fakeServerDb()
  const skin = 'data:image/png;base64,AAAA'
  const first = await ADMIN_ACTIONS.hofSave(db, { name: 'Zed <b>', title: 'First to beat the Dragon', date: '2026-11-13', icon: 'crown', pid: 'ABC123', skin })
  await ADMIN_ACTIONS.hofSave(db, { name: 'Amy', icon: 'nope', date: 'yesterday', skin: 'javascript:alert(1)' })
  let list = (await ADMIN_ACTIONS.hof(db)).list
  expect(list.map((h) => h.name)).toEqual(['Amy', 'Zed b'])
  expect(list[0]).toMatchObject({ icon: 'trophy', date: '', skin: '' })
  expect(list[1]).toMatchObject({ icon: 'crown', pid: 'ABC123', skin })
  await ADMIN_ACTIONS.hofMove(db, { id: first.id, dir: -1 })
  await ADMIN_ACTIONS.hofSave(db, { id: first.id, name: 'Zed', title: 'Dragon slayer', icon: 'gold', pid: 'ABC123', skin })
  const pub = await publicHallOfFame(db)
  expect(pub.list.map((h) => h.name)).toEqual(['Zed', 'Amy'])
  expect(pub.list[0]).toEqual({ name: 'Zed', title: 'Dragon slayer', date: '', icon: 'gold', skin })
  await ADMIN_ACTIONS.hofRemove(db, { id: first.id })
  list = (await ADMIN_ACTIONS.hof(db)).list
  expect(list.map((h) => h.name)).toEqual(['Amy'])
  await expect(ADMIN_ACTIONS.hofSave(db, { name: '' })).rejects.toMatchObject({ status: 400 })
})

// Pings (src/game/Pings.js) pass through the server cleaned: a known
// kind, numbers kept in range, anything else dropped.
test('servers: a ping reaches the other players, cleaned', async () => {
  const db = fakeServerDb()
  const t0 = 2_000_000
  const a = await createServer(db, { name: 'Pings', nickname: 'Ann' }, t0)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)
  await syncServer(db, { ...a, state: { x: 1, y: 1, z: 1, ping: { k: 'zombie', x: 4, y: 2, z: 9e9, n: 3, extra: '<b>' } } }, t0 + 100)
  let rb = await syncServer(db, { ...b, state: { x: 2, y: 1, z: 2 } }, t0 + 200)
  expect(rb.players[a.playerId].ping).toEqual({ k: 'zombie', x: 4, y: 2, z: 1e5, n: 3 })
  await syncServer(db, { ...a, state: { x: 1, y: 1, z: 1, ping: { k: '<img>', x: 1, y: 1, z: 1, n: 4 } } }, t0 + 300)
  rb = await syncServer(db, { ...b, state: { x: 2, y: 1, z: 2 } }, t0 + 400)
  expect(rb.players[a.playerId].ping).toBe(null)
})

// Friends Voice Chat (api/_lib/voice.js): only signed-in friends (both
// ways) become voice peers, and only their notes are passed on.
test('servers: friends voice chat pairs only mutual signed-in friends', async () => {
  const db = fakeServerDb()
  setVoiceLookupForTests(async (tok) => ({ tokA: 'uidAnn01', tokB: 'uidBoo01', tokC: 'uidCal01' })[tok] || null)
  const t0 = 3_000_000
  const a = await createServer(db, { name: 'Talk', nickname: 'Ann' }, t0)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)
  const c = await joinServer(db, { serverId: a.serverId, nickname: 'Cal' }, t0 + 20)
  const st = { x: 1, y: 1, z: 1 }
  // No voice part: nothing about voice comes back.
  expect((await syncServer(db, { ...a, state: st }, t0 + 50)).voice).toBeUndefined()
  // A bad sign-in token: asked to sign in.
  let ra = await syncServer(db, { ...a, state: st, voice: { on: true, tok: 'fake', fr: ['uidBoo01'] } }, t0 + 100)
  expect(ra.voice).toMatchObject({ ok: false, need: 'signin' })
  ra = await syncServer(db, { ...a, state: st, voice: { on: true, tok: 'tokA', fr: ['uidBoo01', 'uidCal01'] } }, t0 + 200)
  expect(ra.voice).toEqual({ ok: true, peers: [], sig: [] })
  // Bo lists Ann back: peers. Cal doesn't list Ann: not a peer, even
  // though Ann lists Cal.
  let rb = await syncServer(db, { ...b, state: st, voice: { on: true, tok: 'tokB', fr: ['uidAnn01'] } }, t0 + 300)
  expect(rb.voice.peers).toEqual([{ pid: a.playerId, uid: 'uidAnn01' }])
  let rc = await syncServer(db, { ...c, state: st, voice: { on: true, tok: 'tokC', fr: [] } }, t0 + 400)
  expect(rc.voice.peers).toEqual([])
  // Notes: Ann's offer reaches Bo; one aimed at Cal is dropped.
  ra = await syncServer(db, { ...a, state: st, voice: { on: true, fr: ['uidBoo01', 'uidCal01'], sig: [{ to: b.playerId, k: 'o', d: 'v=0 offer' }, { to: c.playerId, k: 'o', d: 'sneaky' }] } }, t0 + 500)
  expect(ra.voice.peers.map((p) => p.pid)).toEqual([b.playerId])
  rb = await syncServer(db, { ...b, state: st, voice: { on: true, fr: ['uidAnn01'] } }, t0 + 600)
  expect(rb.voice.sig).toEqual([{ from: a.playerId, k: 'o', d: 'v=0 offer' }])
  rc = await syncServer(db, { ...c, state: st, voice: { on: true, fr: [] } }, t0 + 700)
  expect(rc.voice.sig).toEqual([])
  // Handed over once only.
  rb = await syncServer(db, { ...b, state: st, voice: { on: true, fr: ['uidAnn01'] } }, t0 + 800)
  expect(rb.voice.sig).toEqual([])
  // Bo unfriends Ann: no longer peers. Bo turns voice off: gone.
  await syncServer(db, { ...a, state: st, voice: { on: true, fr: ['uidBoo01'] } }, t0 + 850)
  rb = await syncServer(db, { ...b, state: st, voice: { on: true, fr: [] } }, t0 + 900)
  expect(rb.voice.peers).toEqual([])
  await syncServer(db, { ...b, state: st, voice: { on: false } }, t0 + 1000)
  expect(await db.get(`serverVoice/${a.serverId}/${b.playerId}`)).toBeFalsy()
  // Leaving clears your voice entry.
  await leaveServer(db, { ...a }, t0 + 1100)
  expect(await db.get(`serverVoice/${a.serverId}/${a.playerId}`)).toBeFalsy()
})

// The servers' own rules (api/_lib/servers.js), on an in-memory database.
test('servers: create, join, sync, host hand-over, leave', async () => {
  const db = fakeServerDb()
  const t0 = 1_000_000
  const a = await createServer(db, { name: 'Night <b>Shift</b>', nickname: 'Ann' }, t0)
  expect(a.host).toBe(a.playerId)
  let list = await listServers(db, t0)
  expect(list).toEqual([expect.objectContaining({ id: a.serverId, name: 'Night bShift/b', players: 1, max: MAX_PLAYERS })])

  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)
  expect(b.host).toBe(a.playerId)
  // A wrong token can't speak for a player.
  await expect(syncServer(db, { serverId: a.serverId, playerId: b.playerId, token: 'nope' }, t0 + 20)).rejects.toMatchObject({ status: 403 })

  // The guest's shot reaches the host once.
  let rb = await syncServer(db, { ...b, state: { x: 5, y: 1, z: 6 }, hits: [{ id: 'z3', dmg: 40 }] }, t0 + 100)
  expect(rb.isHost).toBe(false)
  let ra = await syncServer(db, { ...a, state: { x: 1, y: 1, z: 1 }, wave: 2, zombies: { z3: { x: 2, y: 1, z: 2, hp: 60, max: 100 }, z4: { x: 3, y: 1, z: 3, hp: 40, max: 40, k: 'warrior' }, z5: { x: 3, y: 1, z: 4, hp: 40, max: 40, k: '<img>' } }, hurt: [{ to: b.playerId, amount: 12 }], credits: [{ to: b.playerId, boss: true }, { to: b.playerId, skeleton: 'mage' }, { to: b.playerId, skeleton: '<img>' }, { to: b.playerId, tier: 'mythic' }, { to: b.playerId, tier: 'epic', assist: true }, { to: b.playerId, tier: '<img>' }] }, t0 + 200)
  expect(ra.isHost).toBe(true)
  expect(ra.hits).toEqual([{ id: 'z3', dmg: 40, by: b.playerId }])
  expect(ra.players[b.playerId]).toMatchObject({ nick: 'Bo', x: 5, z: 6 })
  ra = await syncServer(db, { ...a }, t0 + 300)
  expect(ra.hits).toEqual([])

  // The guest sees the host's zombies and wave, and gets its bite and kill once.
  rb = await syncServer(db, { ...b, skinsFor: [a.playerId] }, t0 + 400)
  expect(rb.wave).toBe(2)
  expect(rb.zombies.z3).toMatchObject({ hp: 60 })
  // A skeleton keeps its kind; anything else is dropped.
  expect(rb.zombies.z4.k).toBe('warrior')
  expect(rb.zombies.z5.k).toBeUndefined()
  expect(rb.zombies.z3.k).toBeUndefined()
  expect(rb.hurt).toEqual([12])
  // Each kill once; a skeleton kill keeps its kind (for the skeleton
  // achievements) and a kill its rarity (for its coins), an assist says so,
  // anything else is dropped.
  expect(rb.credits).toHaveLength(6)
  expect(rb.credits).toEqual(expect.arrayContaining([{ boss: true }, { boss: false, skeleton: 'mage' }, { boss: false }, { boss: false, tier: 'mythic' }, { boss: false, tier: 'epic', assist: true }]))
  expect(rb.credits.filter((c) => !c.skeleton && !c.tier && !c.boss)).toHaveLength(2)
  expect(rb.skins).toEqual({ [a.playerId]: null })
  rb = await syncServer(db, { ...b }, t0 + 500)
  expect(rb.hurt).toEqual([])

  // The host goes quiet: the guest takes over.
  rb = await syncServer(db, { ...b }, t0 + 500 + STALE_MS)
  // (Ann last synced at t0 + 300, so she's gone by now.)
  expect(rb.isHost).toBe(true)
  expect(rb.players).toEqual({})
  // Last one out closes the server.
  await leaveServer(db, { ...b }, t0 + 600 + STALE_MS)
  list = await listServers(db, t0 + 700 + STALE_MS)
  expect(list).toEqual([])
  expect(db.root.servers || {}).toEqual({})
  expect(db.root.serverSecrets || {}).toEqual({})
})

// Sign-in with Discord and Steam (api/_lib/oauth.js): only answers
// the site itself vouches for, meant for this site, are believed.
test('auth: Discord/Steam sign-in checks', async () => {
  const origin = 'https://gayz.vercel.app'
  const state = 'a'.repeat(32)
  expect(missingKeys('discord', {})).toEqual(['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET'])
  expect(missingKeys('steam', {})).toEqual([])
  expect(sameState(state, state)).toBe(true)
  expect(sameState(state, 'b'.repeat(32))).toBe(false)
  expect(sameState(null, null)).toBe(false)
  expect(firebaseUid('steam', '76561198000000000')).toBe('steam76561198000000000')
  expect(() => firebaseUid('discord', '../x')).toThrow()
  expect(cleanProfile({ name: '  Ann\u0007 ', picture: 'javascript:alert(1)' })).toEqual({ displayName: 'Ann', photoURL: null })
  const discordUrl = new URL(PROVIDERS.discord.startUrl({ env: { DISCORD_CLIENT_ID: 'id1' }, redirectUri: `${origin}/api/auth/discord`, state }))
  expect(discordUrl.searchParams.get('state')).toBe(state)
  expect(discordUrl.searchParams.get('redirect_uri')).toBe(`${origin}/api/auth/discord`)
  expect(isCallback('discord', new URLSearchParams('code=x&state=y'))).toBe(true)
  expect(isCallback('discord', new URLSearchParams(''))).toBe(false)

  // Steam: a real-looking answer is checked with Steam before it counts.
  const redirectUri = `${origin}/api/auth/steam`
  const id = 'https://steamcommunity.com/openid/id/76561198000000000'
  const answer = (over = {}) => new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'id_res', 'openid.op_endpoint': 'https://steamcommunity.com/openid/login',
    'openid.claimed_id': id, 'openid.identity': id, 'openid.return_to': `${redirectUri}?state=${state}`, 'openid.sig': 'sig', state, ...over,
  })
  const fakeFetch = (valid) => async (url, opts) => {
    if (opts?.method === 'POST') return { ok: true, text: async () => `ns:http://specs.openid.net/auth/2.0\nis_valid:${valid}\n` }
    return { ok: true, text: async () => '<profile><steamID><![CDATA[Gabe]]></steamID><avatarFull><![CDATA[https://avatars.example/a.jpg]]></avatarFull></profile>' }
  }
  await expect(PROVIDERS.steam.finish({ query: answer(), redirectUri, fetch: fakeFetch(true) })).resolves.toEqual({ id: '76561198000000000', name: 'Gabe', picture: 'https://avatars.example/a.jpg' })
  await expect(PROVIDERS.steam.finish({ query: answer(), redirectUri, fetch: fakeFetch(false) })).rejects.toMatchObject({ code: 'failed' })
  await expect(PROVIDERS.steam.finish({ query: answer({ 'openid.return_to': 'https://evil.example/api/auth/steam?state=x' }), redirectUri, fetch: fakeFetch(true) })).rejects.toMatchObject({ code: 'failed' })
  await expect(PROVIDERS.steam.finish({ query: answer({ 'openid.op_endpoint': 'https://evil.example/openid' }), redirectUri, fetch: fakeFetch(true) })).rejects.toMatchObject({ code: 'failed' })
  // An answer made out to this site but for another sign-in's state.
  await expect(PROVIDERS.steam.finish({ query: answer({ 'openid.return_to': `${redirectUri}?state=${'c'.repeat(32)}` }), redirectUri, fetch: fakeFetch(true) })).rejects.toMatchObject({ code: 'failed' })
  // The site's own address never comes from a faked Host header (2026-10-30).
  const env = { VERCEL_URL: 'gayz-abc123.vercel.app', PUBLIC_ORIGIN: 'https://play.example' }
  expect(siteOrigin({ host: 'gayz.vercel.app' }, {})).toBe('https://gayz.vercel.app')
  expect(siteOrigin({ host: 'evil.example' }, env)).toBe('https://gayz.vercel.app')
  expect(siteOrigin({ host: 'gayz.vercel.app', 'x-forwarded-host': 'evil.example' }, env)).toBe('https://gayz.vercel.app')
  expect(siteOrigin({ 'x-forwarded-host': 'gayz-abc123.vercel.app' }, env)).toBe('https://gayz-abc123.vercel.app')
  expect(siteOrigin({ host: 'PLAY.example' }, env)).toBe('https://play.example')
  await expect(PROVIDERS.steam.finish({ query: answer({ 'openid.mode': 'cancel' }), redirectUri, fetch: fakeFetch(true) })).rejects.toMatchObject({ code: 'cancelled' })

  // The page that hands the token back can't be broken out of.
  expect(resultPage({ token: '</script><script>alert(1)</script>' })).not.toContain('</script><script>alert')
})

// 2026-10-26 ("they didn't see the same thing I had on my screen"): the
// host's sky and animals, everyone's blocks and chat bubbles are shared; a
// solo game ready for friends is a hidden server (joined by its link only).
test('servers: the same world for everyone - sky, animals, blocks, bubbles', async () => {
  const db = fakeServerDb()
  const t0 = 2_000_000
  const a = await createServer(db, { nickname: 'Ann', hidden: true }, t0)
  // Hidden: not in the list, but its link still joins it.
  expect(await listServers(db, t0)).toEqual([])
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)

  // The host's blocks from before Bo joined, then its sky, animals and a
  // monster zombie (kept, not turned into a plain zombie).
  await syncServer(db, { ...a, edits: [{ x: 1, y: 2, z: 3, b: 'oakplanks' }, { x: 4, y: 5, z: 6, b: '' }, { x: 7, y: 8, z: 9, b: '<img>' }] }, t0 + 20)
  await syncServer(db, { ...a, sky: { c: 512.5, n: 'hardRain', g: 'clear', r: 0 }, animals: { a1: { k: 'cow', x: 3, y: 1, z: 4, h: 1, hp: 50, t: '', d: false }, bad: { k: 'cow' }, a2: { k: '<b>' } }, zombies: { z1: { x: 1, y: 1, z: 1, hp: 10, max: 10, k: 'blob' } }, say: { n: 1, text: 'hi <there>' } }, t0 + 30)
  let rb = await syncServer(db, { ...b, editsAfter: 0 }, t0 + 40)
  expect(rb.edits).toEqual(expect.arrayContaining([{ x: 1, y: 2, z: 3, b: 'oakplanks' }, { x: 4, y: 5, z: 6, b: '' }, { x: 7, y: 8, z: 9, b: '' }]))
  expect(rb.edits).toHaveLength(3)
  expect(rb.sky).toEqual({ c: 512.5, n: 'hardRain', g: 'clear', r: 0 })
  expect(Object.keys(rb.animals)).toEqual(['a1'])
  expect(rb.animals.a1).toMatchObject({ k: 'cow', hp: 50 })
  expect(rb.zombies.z1.k).toBe('blob')
  expect(rb.players[a.playerId].say).toEqual({ n: 1, text: 'hi there', age: 10 })

  // Only new edits next time; mine never come back to me; the latest wins.
  rb = await syncServer(db, { ...b, editsAfter: rb.editSeq, edits: [{ x: 1, y: 2, z: 3, b: '' }], hits: [{ id: 'a1', dmg: 20 }, { id: 'a1', dmg: 0, tame: true }, { id: 'q1', dmg: 5 }] }, t0 + 50)
  expect(rb.edits).toEqual([])
  const ra = await syncServer(db, { ...a, editsAfter: 3 }, t0 + 60)
  expect(ra.edits).toEqual([{ x: 1, y: 2, z: 3, b: '' }])
  // Bo's shot and taming reach the host's animal.
  expect(ra.hits).toEqual(expect.arrayContaining([{ id: 'a1', dmg: 20, by: b.playerId }, { id: 'a1', dmg: 0, by: b.playerId, tame: true }]))
  expect(ra.hits).toHaveLength(2)
})

test('servers: a full server turns new players away', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { nickname: 'Ann' }, 0)
  for (let i = 1; i < MAX_PLAYERS; i++) await joinServer(db, { serverId: a.serverId, nickname: `P${i}` }, i)
  await expect(joinServer(db, { serverId: a.serverId, nickname: 'Late' }, 50)).rejects.toMatchObject({ status: 409, code: 'full' })
  await expect(joinServer(db, { serverId: 'NOPE42', nickname: 'X' }, 50)).rejects.toMatchObject({ status: 404 })
})

// Owner powers (ownerPowers.js): only a player the server marked as the
// owner can send them; they reach the right people on their next syncs.
test('servers: owner powers - pull, freeze, give, host orders, announce, close', async () => {
  const db = fakeServerDb()
  const now = Date.now()
  const a = await createServer(db, { nickname: 'Ann', pid: 'ANNPID1' }, now)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo', pid: 'BOPID22' }, now + 1)
  await syncServer(db, { ...a, state: { x: 1, y: 2, z: 3 } }, now + 2)
  await syncServer(db, { ...b, state: { x: 5, y: 2, z: 5 } }, now + 2)
  // A normal player's commands are ignored.
  const sneaky = await syncServer(db, { ...b, oc: [{ k: 'freeze', to: a.playerId }, { k: 'close' }] }, now + 3)
  expect(sneaky.ocDone).toBeUndefined()
  expect((await syncServer(db, { ...a }, now + 4)).frz).toBe(0)

  const pass = new URLSearchParams((await ADMIN_ACTIONS.dropIn(db, { serverId: a.serverId })).path.slice(2)).get('drop')
  const o = await joinServer(db, { serverId: a.serverId, nickname: 'Boss', drop: pass }, now + 5)
  const r = await syncServer(db, { ...o, state: { x: 50, y: 30, z: 50 }, oc: [
    { k: 'pull', to: b.playerId, x: 50, y: 30, z: 50 },
    { k: 'freeze', to: b.playerId, on: true },
    { k: 'give', to: b.playerId, coins: 500, gems: 3, skins: ['gaygarx', 'not-a-skin'] },
    { k: 'horde', n: 10, x: 50, y: 30, z: 50 },
    { k: 'ann', text: 'Hello <b>all</b>' },
  ] }, now + 6)
  expect(r.ocDone).toBe(5)
  const rb = await syncServer(db, { ...b }, now + 7)
  expect(rb.frz).toBe(1)
  expect(rb.oq).toEqual(expect.arrayContaining([{ k: 'tp', x: 50, y: 30, z: 50 }, { k: 'give', coins: 500, gems: 3, skins: ['gaygarx'], text: '' }]))
  expect(rb.ann.text).toBe('Hello ball/b')
  expect(rb.hq).toEqual([])
  // Handed over once.
  expect((await syncServer(db, { ...b }, now + 8)).oq).toEqual([])
  // The host gets the horde.
  const ra = await syncServer(db, { ...a }, now + 9)
  expect(ra.hq).toEqual([expect.objectContaining({ k: 'horde', n: 10, x: 50 })])
  // From the owner's tools: unfreeze, sky; a bad one is refused.
  await ADMIN_ACTIONS.serverCmd(db, { serverId: a.serverId, cmd: { k: 'freeze', to: b.playerId, on: false } })
  await ADMIN_ACTIONS.serverCmd(db, { serverId: a.serverId, cmd: { k: 'sky', time: 'night', weather: 'blizzard' } })
  await expect(ADMIN_ACTIONS.serverCmd(db, { serverId: a.serverId, cmd: { k: 'sky', weather: 'lava' } })).rejects.toMatchObject({ status: 400 })
  expect((await syncServer(db, { ...b }, now + 10)).frz).toBe(0)
  expect((await syncServer(db, { ...a }, now + 10)).hq).toEqual([expect.objectContaining({ k: 'sky', time: 'night', weather: 'blizzard' })])
  // The map shows who's frozen; closing sends everyone out and keeps them out.
  await ADMIN_ACTIONS.serverCmd(db, { serverId: a.serverId, cmd: { k: 'close' } })
  await expect(syncServer(db, { ...b }, now + 11)).rejects.toMatchObject({ code: 'closed' })
  await expect(joinServer(db, { serverId: a.serverId, nickname: 'New' }, now + 11)).rejects.toMatchObject({ code: 'closed' })
  expect((await listServers(db, now + 11)).map((x) => x.id)).not.toContain(a.serverId)
})

// God Hand + Server Laws (GodHand.js, ServerLaws.js, ownerPowers.js).
test('servers: God Hand reaches whoever moves the thing, laws reach everyone', async () => {
  const db = fakeServerDb()
  const now = Date.now()
  const a = await createServer(db, { nickname: 'Ann', pid: 'ANNPID1' }, now)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo', pid: 'BOPID22' }, now + 1)
  await syncServer(db, { ...a, state: {} }, now + 2)
  await syncServer(db, { ...b, state: {} }, now + 2)
  // Not from a normal player.
  await syncServer(db, { ...b, oc: [{ k: 'laws', laws: { g: 0.2 } }, { k: 'hold', t: 'p', id: a.playerId, x: 1, y: 9, z: 1 }] }, now + 3)
  const plain = await syncServer(db, { ...a }, now + 4)
  expect([plain.laws, plain.god, plain.w]).toEqual([null, null, undefined])

  const pass = new URLSearchParams((await ADMIN_ACTIONS.dropIn(db, { serverId: a.serverId })).path.slice(2)).get('drop')
  const o = await joinServer(db, { serverId: a.serverId, nickname: 'Boss', drop: pass }, now + 5)
  const send = (oc, at) => syncServer(db, { ...o, state: {}, oc }, at)
  // Holding a player: only that player is told, and only while it's fresh.
  expect((await send([{ k: 'hold', t: 'p', id: b.playerId, x: 1, y: 9, z: 2 }], now + 6)).ocDone).toBe(1)
  expect((await syncServer(db, { ...a }, now + 7)).god).toBe(null)
  const held = await syncServer(db, { ...b }, now + 7)
  expect(held.god).toMatchObject({ t: 'p', x: 1, y: 9, z: 2 })
  // The invisible owner is never in the list.
  expect(Object.keys(held.players)).toEqual([a.playerId])
  expect((await syncServer(db, { ...b }, now + 4000)).god).toBe(null)
  // Let go: one throw, with a top speed.
  await send([{ k: 'drop', t: 'p', id: b.playerId, x: 1, y: 9, z: 2, vx: 999, vy: 5, vz: 0 }], now + 4001)
  expect((await syncServer(db, { ...b }, now + 4002)).oq).toEqual([expect.objectContaining({ k: 'fly', vx: 60, vy: 5 })])
  expect((await syncServer(db, { ...b }, now + 4003)).oq).toEqual([])
  // A zombie: the host. Nonsense is skipped.
  expect((await send([{ k: 'hold', t: 'z', id: '7', x: 1, y: 9, z: 2 }, { k: 'hold', t: 'q', id: '7', x: 1, y: 9, z: 2 }, { k: 'hold', t: 'p', id: 'NOBODY99', x: 1, y: 9, z: 2 }], now + 4004)).ocDone).toBe(1)
  expect((await syncServer(db, { ...a }, now + 4005)).god).toMatchObject({ t: 'z', id: '7' })
  expect((await syncServer(db, { ...b }, now + 4005)).god).toBe(null)

  // Laws: cleaned, for everyone, and gone by themselves after their time.
  await send([{ k: 'laws', laws: { g: 0.2, ps: 99, zs: 1, hit: 1, junk: 5 }, mins: 1 }], now + 4006)
  for (const p of [a, b]) expect((await syncServer(db, { ...p }, now + 4007)).laws).toEqual({ g: 0.2, ps: 5, hit: 1, n: now + 4006, left: 60 })
  expect((await ADMIN_ACTIONS.liveMap(db)).servers.length).toBe(1)
  await syncServer(db, { ...o }, now + 9000)
  await syncServer(db, { ...b }, now + 9000)
  expect((await syncServer(db, { ...a }, now + 4006 + 61000)).laws).toBe(null)
})

// An invisible owner in a SOLO game: their powers have to work there too
// (they never reached one before 2026-12-18).
test('God Hand and Server Laws in a real solo game', async ({ browser }) => {
  test.setTimeout(240000)
  const db = fakeServerDb()
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  const open = async (path = '/') => {
    const page = await (await browser.newContext()).newPage()
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || 'server' }
      }
    })
    await page.addInitScript(() => {
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    })
    await gotoAndWaitForGame(page, path)
    await page.evaluate(() => { window.__game.__testNoDraw = true })
    return page
  }
  const errors = []
  const a = await open()
  await a.evaluate(() => window.__game.playBtn.click())
  await a.waitForFunction(() => window.__game.buildMode?.survival?.lobby && location.search.startsWith('?join='), null, { timeout: 60000 })
  await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    document.querySelector('#play-weapon-pick button[data-weapon], #play-weapon-pick .play-weapon-card')?.click()
    s._picking = false
    // No wave zombies: one climbing onto the stage bit the player on slow
    // machines, which looked like the God Hand hurting them.
    s._spawnTimer = Infinity
    // A safe, flat stage high up: a floor, and a car like the city's.
    const p = s.bm.tryMode.pos
    const X = Math.floor(p.x)
    const Z = Math.floor(p.z)
    const Y = 90
    const put = (x, y, z, b) => { s.bm.placeBlock(x, y, z, b, false); s._placed.set(s.bm._key(x, y, z), b); s._recordEdit(x, y, z, b) }
    for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) put(X + x, Y, Z + z, 'stone')
    for (let x = 0; x < 5; x++) for (let z = 0; z < 2; z++) put(X + 5 + x, Y + 1, Z + 5 + z, 'redconcrete')
    for (let x = 1; x < 4; x++) for (let z = 0; z < 2; z++) put(X + 5 + x, Y + 2, Z + 5 + z, 'blackstainedglass')
    s.bm.tryMode.pos.set(X + 0.5, Y + 1, Z + 0.5)
    window.__stage = { X, Y, Z }
  })
  const stage = await a.evaluate(() => window.__stage)
  const serverId = await a.evaluate(() => new URLSearchParams(location.search).get('join'))
  const g = await open((await ADMIN_ACTIONS.dropIn(db, { serverId })).path)
  await g.waitForFunction(() => window.__game.buildMode?.survival?.spectating && window.__game.buildMode.survival.ownerPanel, null, { timeout: 60000 })
  // The solo game is watched, still solo, and can't tell.
  await a.waitForFunction(() => window.__game.buildMode.survival.lobby?.watched, null, { timeout: 20000 })
  expect(await a.evaluate(() => [window.__game.buildMode.survival.net, window.__game.buildMode.survival.lobby.players.size])).toEqual([null, 0])

  // Looks at a spot from a few blocks off and grabs what's there.
  const grabAt = (x, y, z) => g.evaluate(([x, y, z]) => {
    const s = window.__game.buildMode.survival
    const B = s.B
    const cam = s.bm.camera
    const hand = s.ownerPanel.hand
    hand.toggle(true)
    cam.position.set((x + 0.01) * B, (y + 5) * B, (z - 7) * B)
    cam.lookAt(x * B, y * B, z * B)
    const dir = cam.getWorldDirection(new cam.position.constructor())
    s.bm._yaw = Math.atan2(-dir.x, -dir.z)
    s.bm._pitch = Math.asin(dir.y)
    hand.click(0)
    const got = hand.held && { t: hand.held.t, name: hand.held.name }
    // Lift: look up from here.
    s.bm._pitch = 0.6
    cam.rotation.set(0.6, s.bm._yaw, 0, 'YXZ')
    return got
  }, [x, y, z])
  const letGo = (thrown) => g.evaluate((th) => {
    const s = window.__game.buildMode.survival
    if (th) {
      s.bm._pitch = -0.9
      s.bm.camera.rotation.set(-0.9, s.bm._yaw, 0, 'YXZ')
    }
    s.ownerPanel.hand.click(th ? 0 : 2)
    return s.ownerPanel.hand.held
  }, thrown)

  // A zombie: up it goes, and the throw hurts it.
  const z = await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    const { X, Y, Z } = window.__stage
    for (const o of [...s.zombies]) s._removeZombie(o)
    s.zombies = []
    s._extraZombie(X - 5 + 0.5, Y + 1, Z + 0.5)
    const z = s.zombies.at(-1)
    z.health = z.maxHealth = 1000
    z.frozen = 9999
    return z.id
  })
  await g.waitForFunction((id) => window.__game.buildMode.survival.zombies.some((o) => o.id === id), z, { timeout: 20000 })
  const spotZ = await g.evaluate((id) => { const o = window.__game.buildMode.survival.zombies.find((q) => q.id === id); return [o.tx ?? o.x, (o.ty ?? o.y) + 1, o.tz ?? o.z] }, z)
  expect(await grabAt(...spotZ)).toMatchObject({ t: 'z' })
  await a.waitForFunction(([id, y]) => { const o = window.__game.buildMode.survival.zombies.find((q) => q.id === id); return o?.god && o.y > y + 4 }, [z, stage.Y], { timeout: 20000 })
  expect(await letGo(true)).toBe(null)
  await a.waitForFunction((id) => { const o = window.__game.buildMode.survival.zombies.find((q) => q.id === id); return !o || (!o.god && !o.fling && o.health < 1000) }, z, { timeout: 20000 })

  // The player: carried, thrown, lands without a scratch.
  await g.waitForFunction(() => [...window.__game.buildMode.survival.net.players.values()].some((p) => p.seen), null, { timeout: 20000 })
  await a.evaluate(() => { const s = window.__game.buildMode.survival; for (const o of [...s.zombies]) s._removeZombie(o); s.zombies = []; s.health = s.maxHealth; window.__hp = s.health })
  await g.waitForFunction((y) => [...window.__game.buildMode.survival.net.players.values()].some((p) => Math.abs(p.y - y) < 0.5), stage.Y + 1, { timeout: 20000 })
  expect(await grabAt(stage.X + 0.5, stage.Y + 2, stage.Z + 0.5)).toMatchObject({ t: 'p' })
  await a.waitForFunction((y) => window.__game.buildMode.survival.godHeld && window.__game.buildMode.tryMode.pos.y > y + 5, stage.Y, { timeout: 20000 })
  expect(await a.evaluate(() => { const s = window.__game.buildMode.survival; s._hurtPlayer(50); return s.health - window.__hp })).toBe(0)
  await letGo(false)
  await a.waitForFunction(() => { const s = window.__game.buildMode.survival; return !s.godHeld && !s.godFling && s.bm.tryMode.onGround }, null, { timeout: 20000 })
  expect(await a.evaluate(() => { const s = window.__game.buildMode.survival; return [s.health - window.__hp, !!s.ankle?.on] })).toEqual([0, false])

  // A parked city car: its blocks leave the ground, the owner sees it in
  // the air, and all 16 are back down somewhere after.
  const carAt = (page) => page.evaluate(() => { const s = window.__game.buildMode.survival; return s.godCar ? { y: s.godCar.y, meshes: s.godCar.group.children.length } : null })
  expect(await grabAt(stage.X + 7.5, stage.Y + 2.5, stage.Z + 6)).toMatchObject({ t: 'c' })
  await a.waitForFunction((y) => window.__game.buildMode.survival.godCar?.y > y + 4, stage.Y, { timeout: 20000 })
  expect(await a.evaluate(() => window.__game.buildMode.getBlockAt(window.__stage.X + 5, window.__stage.Y + 1, window.__stage.Z + 5) || '')).toBe('')
  await g.waitForFunction(() => window.__game.buildMode.survival.godCar, null, { timeout: 20000 })
  expect((await carAt(g)).meshes).toBe(16)
  await letGo(false)
  await a.waitForFunction(() => !window.__game.buildMode.survival.godCar, null, { timeout: 20000 })
  expect(await a.evaluate(() => [...window.__game.buildMode.survival._edits.values()].filter((b) => /redconcrete|blackstainedglass/.test(b)).length)).toBe(16)
  await g.waitForFunction(() => !window.__game.buildMode.survival.godCar, null, { timeout: 20000 })

  // Laws from the menu, a Custom one too; they change the player's game.
  const jump = () => a.evaluate(() => {
    const s = window.__game.buildMode.survival
    const tm = s.bm.tryMode
    const { X, Y, Z } = window.__stage
    tm.pos.set(X + 0.5, Y + 1, Z + 0.5)
    tm.vel.set(0, 0, 0)
    tm.onGround = true
    for (let i = 0; i < 10; i++) tm.update(0.02, new Set())
    let top = 0
    for (let i = 0; i < 100; i++) { tm.update(0.02, new Set(i < 3 ? ['Space'] : [])); top = Math.max(top, tm.pos.y - Y - 1) }
    return top
  })
  const before = await jump()
  await g.evaluate(() => {
    const p = window.__game.buildMode.survival.ownerPanel
    p.hand.toggle(false)
    p.show()
    const q = (id) => document.getElementById(id)
    q('owner-law-g').value = '0.2'
    q('owner-law-size').value = 'custom'
    q('owner-law-size').dispatchEvent(new Event('change'))
    q('owner-law-size-n').value = '3'
    q('owner-law-hit').checked = true
    q('owner-law-safe').checked = true
    document.querySelector('#owner-panel [data-act="laws"]').click()
  })
  await a.waitForFunction(() => window.__game.buildMode.survival.laws?.hit, null, { timeout: 20000 })
  expect(await a.evaluate(() => { const { g, size, safe } = window.__game.buildMode.survival.laws; return { g, size, safe } })).toEqual({ g: 0.2, size: 3, safe: 1 })
  expect(await jump()).toBeGreaterThan(before * 2)
  const ruled = await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    const { X, Y, Z } = window.__stage
    const hp = s.health
    s._hurtPlayer(50)
    s._extraZombie(X + 3.5, Y + 1, Z + 0.5)
    const z = s.zombies.at(-1)
    z.health = z.maxHealth = 5000
    s.damageZombie(z, 1)
    return { hurt: hp - s.health, dead: !s.zombies.includes(z) }
  })
  expect(ruled).toEqual({ hurt: 0, dead: true })
  await g.evaluate(() => document.querySelector('#owner-panel [data-act="lawsoff"]').click())
  await a.waitForFunction(() => !window.__game.buildMode.survival.laws, null, { timeout: 20000 })
  expect(Math.abs((await jump()) - before)).toBeLessThan(0.2)
  expect(errors).toEqual([])
})

test('servers: a gift left for a Player ID is picked up once', async () => {
  const db = fakeServerDb()
  await ADMIN_ACTIONS.giveTo(db, { pid: 'GIFTME1', coins: 250, skins: ['gaygarx'], text: 'thanks!' })
  await expect(ADMIN_ACTIONS.giveTo(db, { pid: 'GIFTME1' })).rejects.toMatchObject({ status: 400 })
  const cfg = await publicConfig(db, { pid: 'GIFTME1' })
  expect(cfg.myGifts).toHaveLength(1)
  expect((await publicConfig(db, { pid: 'SOMEONE' })).myGifts).toEqual([])
  const got = await claimGiftFor(db, { pid: 'GIFTME1', id: cfg.myGifts[0].id })
  expect(got).toMatchObject({ ok: true, coins: 250, gems: 0, skins: ['gaygarx'], text: 'thanks!' })
  expect(await claimGiftFor(db, { pid: 'GIFTME1', id: cfg.myGifts[0].id })).toEqual({ error: 'gone' })
  expect((await publicConfig(db, { pid: 'GIFTME1' })).myGifts).toEqual([])
})

test('servers: a server everyone dropped out of opens again under its id', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { nickname: 'Ann', skin: 'data:image/png;base64,AAAA' }, 0)
  // Someone still in it: the id is taken.
  const taken = await createServer(db, { nickname: 'Bo', id: a.serverId }, 10)
  expect(taken.serverId).not.toBe(a.serverId)
  // Nobody left: the dropped player opens it again, and joining works.
  const later = JOIN_GRACE_MS + STALE_MS
  await expect(joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, later)).rejects.toMatchObject({ code: 'gone' })
  const again = await createServer(db, { nickname: 'Ann', id: a.serverId }, later)
  expect(again.serverId).toBe(a.serverId)
  expect(Object.keys(db.root.serverSecrets[a.serverId])).toEqual([again.playerId])
  expect(db.root.serverSkins?.[a.serverId]).toBeUndefined()
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, later + 10)
  expect(Object.keys((await syncServer(db, { ...again }, later + 20)).players)).toEqual([b.playerId])
})

test('servers: a host in a hidden tab hands the zombies to someone playing', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { nickname: 'Ann' }, 0)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, 10)
  await syncServer(db, { ...a, state: { away: true } }, 20)
  // Someone else away too: nothing changes.
  expect((await syncServer(db, { ...b, state: { away: true } }, 30)).isHost).toBe(false)
  expect((await syncServer(db, { ...b, state: { away: false } }, 40)).isHost).toBe(true)
  expect((await syncServer(db, { ...a, state: { away: false } }, 50)).isHost).toBe(false)
})

test('servers: a player still loading the map is not dropped', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { nickname: 'Ann' }, 0)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, 10)
  // No sync from Bo yet, but well inside the grace period.
  expect(Object.keys((await syncServer(db, { ...a }, STALE_MS + 1000)).players)).toEqual([b.playerId])
  // Past it: gone.
  expect((await syncServer(db, { ...a }, JOIN_GRACE_MS + 1000)).players).toEqual({})
})

const serverIdOf = (db) => Object.keys(db.root.servers)[0]

// Two real games on one server: the list, joining, seeing each other, the
// host's zombie mirrored to the guest, the guest's shot killing it (and
// the kill counted for the guest), a bite reaching the guest, leaving.
// Both pages talk to the servers' real rules on one in-memory database.
test('two players play Map 1 together on a server', async ({ browser }) => {
  test.setTimeout(240000)
  const db = fakeServerDb()
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  const open = async () => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || 'server' }
      }
    })
    // Every address the page writes, to check joining never shows /map-editor.
    await page.addInitScript(() => {
      window.__urls = []
      for (const k of ['pushState', 'replaceState']) {
        const f = history[k].bind(history)
        history[k] = (st, ti, u) => { window.__urls.push(String(u)); return f(st, ti, u) }
      }
    })
    await gotoAndWaitForGame(page)
    // Two games at once: skip drawing (BuildMode.render, __testNoDraw).
    await page.evaluate(() => { window.__game.__testNoDraw = true })
    await page.evaluate(() => {
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__game.__serversBackendForTests = {
        list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b),
      }
    })
    return page
  }

  const a = await open()
  await a.evaluate(() => { window.__game.settings.nickname = 'Ann' })
  await a.evaluate(() => window.__game._openServerPanel())
  await expect(a.locator('#server-list')).toContainText('No servers yet')
  await a.fill('#server-create-name', 'Night Shift')
  await a.click('#server-create-btn')
  await a.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net, null, { timeout: 60000 })
  await a.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))

  const b = await open()
  // Building the second page's game can starve the first page's timers for
  // longer than STALE_MS in one headless browser, and the list below would
  // then delete Ann's server as empty - sync her by hand first.
  await a.evaluate(() => window.__game.buildMode.survival.net._sync())
  await b.evaluate(() => { window.__game.settings.nickname = 'Bo' })
  await b.evaluate(() => window.__game._openServerPanel())
  await expect(b.locator('#server-list .server-row')).toHaveCount(1)
  await expect(b.locator('#server-list')).toContainText('Night Shift')
  await expect(b.locator('#server-list')).toContainText('1 / 8')
  await b.click('#server-list .server-join-btn')
  await b.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net, null, { timeout: 60000 })
  await b.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))

  // Syncs by hand too, so the test doesn't wait on background frames.
  // Making and joining a server never shows /map-editor in the address bar.
  for (const pg of [a, b]) expect(await pg.evaluate(() => window.__urls.filter((u) => u.includes('map-editor')))).toEqual([])
  const sync = (page) => page.evaluate(() => window.__game.buildMode.survival.net._sync())
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await sync(a)
      await sync(b)
    }
  }
  await settle()
  const seen = await Promise.all([a, b].map((p) => p.evaluate(() => {
    const n = window.__game.buildMode.survival.net
    return { host: n.isHost, others: [...n.players.values()].map((p) => p.nick) }
  })))
  expect(seen[0]).toEqual({ host: true, others: ['Bo'] })
  expect(seen[1]).toEqual({ host: false, others: ['Ann'] })

  // Each sees the other holding the weapon they picked (2026-10-11), and
  // the chat says who joined - but not for players already there.
  await a.waitForFunction(() => [...window.__game.buildMode.survival.net.players.values()][0]?.gunId === 'rifle', null, { timeout: 20000 })
  await b.waitForFunction(() => [...window.__game.buildMode.survival.net.players.values()][0]?.gunId === 'rifle', null, { timeout: 20000 })
  expect(await a.evaluate(() => [...window.__game.buildMode.survival.net.players.values()][0].gun.parent === [...window.__game.buildMode.survival.net.players.values()][0].body.limbPivots.armR)).toBe(true)
  await expect(a.locator('#chat-messages .chat-system-row')).toHaveText(['Bo joined the game'])
  await expect(b.locator('#chat-messages .chat-system-row')).toHaveCount(0)

  // The host's zombie shows up for the guest.
  const zid = await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    s._toSpawn = 0
    s._breakTimer = 999
    for (const z of [...s.zombies]) { s._removeZombie(z); s.zombies = s.zombies.filter((o) => o !== z) }
    const p = s.bm.tryMode.pos
    return s._makeZombie(++s._zid, p.x + 3, p.y, p.z + 3, 100, false).id
  })
  await settle()
  expect(await b.evaluate(() => window.__game.buildMode.survival.zombies.map((z) => z.id))).toEqual([zid])

  // The guest's shot kills it: gone for both, the kill is the guest's.
  await b.evaluate((id) => window.__game.buildMode.survival.net.queueHit(`z${id}`, 500), zid)
  await settle()
  const afterKill = await Promise.all([a, b].map((p) => p.evaluate(() => {
    const s = window.__game.buildMode.survival
    return { zombies: s.zombies.length, kills: s.kills }
  })))
  expect(afterKill[0]).toEqual({ zombies: 0, kills: 0 })
  expect(afterKill[1]).toEqual({ zombies: 0, kills: 1 })

  // Both see the same world (2026-10-26): the host's sky and a monster
  // zombie's kind...
  const zid2 = await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    const sky = s.bm.sky
    sky._now = sky._goal = 'hardRain'
    sky._clock = 777
    sky.apply()
    const p = s.bm.tryMode.pos
    return s._makeZombie(++s._zid, p.x + 4, p.y, p.z + 4, 100, false, 'blob').id
  })
  await settle()
  const guestSky = await b.evaluate((id) => {
    const s = window.__game.buildMode.survival
    return { now: s.bm.sky._now, clock: Math.round(s.bm.sky._clock), kind: s.zombies.find((z) => z.id === id)?.kind }
  }, zid2)
  expect(guestSky.now).toBe('hardRain')
  expect(Math.abs(guestSky.clock - 777)).toBeLessThan(5)
  expect(guestSky.kind).toBe('blob')
  // ...the guest's hit shows a damage number where it landed...
  const dmgShown = await b.evaluate((id) => {
    const s = window.__game.buildMode.survival
    s.hitZombieWith(s.zombies.find((z) => z.id === id), 37, null)
    return [...document.querySelectorAll('#play-damage-numbers .play-dmg span')].map((el) => el.textContent)
  }, zid2)
  expect(dmgShown).toContain('37')
  // ...blocks placed and broken by either of them...
  const spot = await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    const p = s.bm.tryMode.pos
    const x = Math.floor(p.x) + 2
    const z = Math.floor(p.z) + 2
    let y = Math.floor(p.y) + 3
    while (s.bm.getBlockAt(x, y, z)) y++
    s.bm.placeBlock(x, y, z, 'oakplanks', false)
    s._placed.set(s.bm._key(x, y, z), 'oakplanks')
    s._recordEdit(x, y, z, 'oakplanks')
    return { x, y, z }
  })
  await settle()
  expect(await b.evaluate(({ x, y, z }) => window.__game.buildMode.getBlockAt(x, y, z), spot)).toBe('oakplanks')
  await b.evaluate(({ x, y, z }) => {
    const s = window.__game.buildMode.survival
    s.bm.tryMode.breakBlock(x, y, z)
    s.onBlockMined('oakplanks', x, y, z)
  }, spot)
  await settle()
  expect(await a.evaluate(({ x, y, z }) => window.__game.buildMode.getBlockAt(x, y, z) || '', spot)).toBe('')
  // ...the host's animals, which the guest can hit...
  const cowId = await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    const p = s.bm.tryMode.pos
    return s.animals.spawn('cow', p.x + 5, p.y, p.z + 5).netId
  })
  await settle()
  expect(await b.evaluate((id) => window.__game.buildMode.survival.animals.list.find((an) => an.netId === id)?.kind, cowId)).toBe('cow')
  await b.evaluate((id) => window.__game.buildMode.survival.net.queueAnimalHit(id, 999), cowId)
  await settle()
  // Dying, or already gone once it fell over.
  expect(await a.evaluate((id) => {
    const an = window.__game.buildMode.survival.animals.list.find((o) => o.netId === id)
    return !an || an.dying
  }, cowId)).toBe(true)
  // ...a block in the guest's hand, and what the guest says in chat over
  // their head (and over their own body).
  await b.evaluate(() => {
    const s = window.__game.buildMode.survival
    s.holding = { kind: 'block', id: 'oakplanks' }
    s.onChatSent('hello there')
  })
  await settle()
  await a.waitForFunction(() => {
    const p = [...window.__game.buildMode.survival.net.players.values()][0]
    return p?.blockId === 'oakplanks' && !!p.bubble && !p.gun
  }, null, { timeout: 20000 })
  expect(await b.evaluate(() => !!window.__game.buildMode.survival._ownBubble)).toBe(true)
  await b.evaluate(() => { window.__game.buildMode.survival.holding = null })

  // A bite on the guest reaches the guest.
  await b.evaluate(() => {
    const s = window.__game.buildMode.survival
    window.__bites = []
    s._hurtPlayer = (n) => window.__bites.push(n)
  })
  const bPid = await b.evaluate(() => window.__game.buildMode.survival.net.playerId)
  await a.evaluate((pid) => window.__game.buildMode.survival.net.queueHurt(pid, 9), bPid)
  await settle()
  expect(await b.evaluate(() => window.__bites)).toEqual([9])

  // The guest gets dropped (a few seconds of lag and the host's syncs
  // count them as gone, 2026-10-26): they get back into the same server
  // on their own instead of carrying on alone.
  delete db.root.servers[serverIdOf(db)].players[bPid]
  delete db.root.serverSecrets[serverIdOf(db)][bPid]
  await b.waitForFunction((old) => window.__game.buildMode.survival.net?.playerId !== old, bPid, { timeout: 20000 })
  await settle()
  expect(await b.evaluate(() => window.__game.buildMode.survival.net.serverId)).toBe(serverIdOf(db))
  expect(await a.evaluate(() => [...window.__game.buildMode.survival.net.players.values()].map((p) => p.nick))).toEqual(['Bo'])
  expect(await b.evaluate(() => [...window.__game.buildMode.survival.net.players.values()].map((p) => p.nick))).toEqual(['Ann'])
  await expect(b.locator('#chat-messages .chat-system-row')).toHaveText(['Reconnected to the server.'])

  // The guest leaves: gone from the host's game and the list.
  await b.evaluate(() => window.__game.buildMode.survival.stop())
  await settle().catch(() => {})
  await sync(a)
  expect(await a.evaluate(() => window.__game.buildMode.survival.net.players.size)).toBe(0)
  // (Seen leaving and coming back when dropped, in either order.)
  const rows = a.locator('#chat-messages .chat-system-row')
  await expect(rows).toHaveCount(4)
  await expect(rows.first()).toHaveText('Bo joined the game')
  await expect(rows.last()).toHaveText('Bo left the game')
  const list = await listServers(db)
  expect(list).toEqual([expect.objectContaining({ name: 'Night Shift', players: 1 })])
  await a.close()
  await b.close()
})

// The owner drops into a real game (OwnerDropIn.js): visible = gold tag
// + crown for the others, can't be hurt, flies; invisible = Spectate's free
// camera and never seen by the host.
test('the owner drops into a game, visible and invisible', async ({ browser }) => {
  test.setTimeout(240000)
  const db = fakeServerDb()
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  const open = async (path = '/') => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || 'server' }
      }
    })
    await page.addInitScript(() => {
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    })
    await gotoAndWaitForGame(page, path)
    await page.evaluate(() => { window.__game.__testNoDraw = true })
    return page
  }
  const a = await open()
  await a.evaluate(() => window.__game.playBtn.click())
  await a.waitForFunction(() => window.__game.buildMode?.survival?.lobby && location.search.startsWith('?join='), null, { timeout: 60000 })
  const serverId = await a.evaluate(() => new URLSearchParams(location.search).get('join'))

  const visible = await ADMIN_ACTIONS.dropIn(db, { serverId, visible: true })
  const o = await open(visible.path)
  await o.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net?._ownerStarted, null, { timeout: 60000 })
  // The pass is gone from the address bar.
  expect(await o.evaluate(() => location.search.includes('drop='))).toBe(false)
  const powers = await o.evaluate(async () => {
    const s = window.__game.buildMode.survival
    const before = s.health
    s._hurtPlayer(50)
    const tm = s.bm.tryMode
    const y0 = tm.pos.y
    tm.vel.y = 0
    for (let i = 0; i < 20; i++) tm.update(0.05, new Set(['Space']))
    const y1 = tm.pos.y
    for (let i = 0; i < 20; i++) tm.update(0.05, new Set())
    return { mode: s.ownerMode, hurt: before - s.health, rose: y1 - y0, fell: y1 - tm.pos.y, chat: document.body.textContent.includes("You're in as the Owner") }
  })
  expect(powers.mode).toBe('own')
  expect(powers.hurt).toBe(0)
  expect(powers.chat).toBe(true)
  // Jump flies up; let go and it hovers (no falling).
  expect(powers.rose).toBeGreaterThan(3)
  expect(Math.abs(powers.fell)).toBeLessThan(0.01)
  // The host sees the owner with the gold tag and crown.
  await a.evaluate(() => window.__game.buildMode.survival.lobby?._sync())
  await a.waitForFunction(() => [...(window.__game.buildMode.survival.net?.players.values() || [])].length === 1, null, { timeout: 20000 })
  expect(await a.evaluate(() => [...window.__game.buildMode.survival.net.players.values()][0].group.children.length >= 2)).toBe(true)

  const hidden = await ADMIN_ACTIONS.dropIn(db, { serverId })
  const g = await open(hidden.path)
  await g.waitForFunction(() => window.__game.buildMode?.survival?.spectating, null, { timeout: 60000 })
  expect(await g.evaluate(() => window.__game.buildMode.survival.ownerMode)).toBe('ghost')
  // Choose Your Weapon never covers the invisible owner's view (the visible
  // owner plays, so they still get it).
  const pickerShown = (p) => p.evaluate(() => {
    const el = document.getElementById('play-weapon-pick')
    return { picking: window.__game.buildMode.survival._picking, shown: !!el && getComputedStyle(el).display !== 'none' }
  })
  expect(await pickerShown(g)).toEqual({ picking: false, shown: false })
  expect(await pickerShown(o)).toEqual({ picking: true, shown: true })
  await g.evaluate(() => window.__game.buildMode.survival.net._sync())
  await a.evaluate(() => window.__game.buildMode.survival.net._sync())
  // Still only the visible owner for the host.
  expect(await a.evaluate(() => window.__game.buildMode.survival.net.players.size)).toBe(1)

  // Owner powers (OwnerPowers.js): the crown button opens the menu (the
  // others have none), and its buttons reach the host.
  expect(await a.evaluate(() => !!document.getElementById('owner-powers-btn'))).toBe(false)
  // Count the host's horde zombies and coins BEFORE the buttons are
  // clicked: both pages' own background syncs can deliver the orders any
  // moment after, and wave zombies keep spawning (so count only extras).
  await a.evaluate(() => { const g = window.__game; window.__before = { coins: g.coins, extras: g.buildMode.survival.zombies.filter((z) => z.extra).length } })
  const menu = await o.evaluate(() => {
    document.getElementById('owner-powers-btn').click()
    const panel = document.getElementById('owner-panel')
    const s = window.__game.buildMode.survival
    const rows = panel.querySelectorAll('.owner-player').length
    const click = (sel) => panel.querySelector(sel).click()
    click('[data-act="freeze"]')
    click('[data-act="horde"][data-n="5"]')
    panel.querySelector('#owner-give-coins').value = '321'
    click('[data-act="give"]')
    panel.querySelector('#owner-ann-text').value = 'Party time'
    click('[data-act="ann"]')
    click('[data-act="time"][data-time="night"]')
    return { open: s.ownerPanel.open, shown: panel.style.display, rows, queued: s.net._oc.length, mouseFree: s.bm.mouseScreenOpen() }
  })
  expect(menu).toEqual({ open: true, shown: 'flex', rows: 1, queued: 5, mouseFree: true })
  await o.evaluate(() => window.__game.buildMode.survival.net._sync())
  expect(await o.evaluate(() => window.__game.buildMode.survival.net._oc.length)).toBe(0)
  const got = await a.evaluate(async () => {
    const g = window.__game
    const s = g.buildMode.survival
    const { coins, extras } = window.__before
    await s.net._sync()
    await s.net._sync()
    const tm = s.bm.tryMode
    const x0 = tm.pos.x
    const z0 = tm.pos.z
    for (let i = 0; i < 20; i++) tm.update(0.05, new Set(['KeyW', 'KeyD']))
    const ann = document.getElementById('owner-announcement')
    return { frozen: !!s.adminFrozen, moved: Math.hypot(tm.pos.x - x0, tm.pos.z - z0), extra: s.zombies.filter((z) => z.extra).length - extras, coins: g.coins - coins, ann: ann && !ann.hidden ? ann.textContent : '', night: s.bm.sky.nightAmount() > 0.5 }
  })
  expect(got.frozen).toBe(true)
  expect(got.moved).toBeLessThan(0.01)
  expect(got.extra).toBeGreaterThanOrEqual(4)
  // (Plus anything the game itself paid meanwhile.)
  expect(got.coins).toBeGreaterThanOrEqual(321)
  expect(got.ann).toContain('Party time')
  // Unfreeze, then close the server: the host is sent back home.
  await o.evaluate(async () => {
    const panel = document.getElementById('owner-panel')
    panel.querySelector('[data-act="freeze"]').click()
    const shut = panel.querySelector('[data-act="shut"]')
    shut.click()
    shut.click()
    await window.__game.buildMode.survival.net._sync()
  })
  // (The host's own background sync may already have got the close and
  // dropped its server link - so `net?.`.)
  await a.evaluate(() => window.__game.buildMode.survival.net?._sync())
  expect(await a.evaluate(() => !!window.__game.buildMode.survival.adminFrozen)).toBe(false)
  await a.evaluate(() => window.__game.buildMode.survival.net?._sync())
  await a.waitForFunction(() => !window.__game.buildMode.survival.net || window.__game.buildMode.survival.net.closed, null, { timeout: 20000 })
})

// Invite Friends (2026-10-18): a solo World Map game becomes a server from
// the pause menu, its link is shown, and a friend opening the link joins
// the same world (same land, Earth) and starts where the host did.
// Custom lobbies on the page (spin ring plan Batch 4): the Custom tab's
// form makes one with the host's rules (a typed Custom value too), a
// friend types the password in its row and joins, both play by those
// rules, see each other's spin ring, and friendly fire hurts.
test('custom lobby: the host sets the rules, a friend joins with the password', async ({ browser }) => {
  // Two full games on one machine; on CI (2-3 fps) loading the world to
  // join took over 60 s (failed 2026-12-01), so the joins get 150 s.
  test.setTimeout(480000)
  const db = fakeServerDb()
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  const open = async () => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || 'server' }
      }
    })
    await gotoAndWaitForGame(page)
    await page.evaluate(() => {
      window.__game.__testNoDraw = true
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__game.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    })
    return page
  }

  const a = await open()
  await a.evaluate(() => { window.__game.settings.nickname = 'Ann' })
  await a.evaluate(() => window.__game._openServerPanel())
  await a.click('#server-tab-custom')
  await expect(a.locator('#server-create-btn')).toHaveText('Create Custom Lobby')
  await a.click('#server-create-btn')
  await expect(a.locator('#custom-lobby-form')).toBeVisible()
  await expect(a.locator('#server-list')).toBeHidden()
  await a.fill('#lobby-name', 'Ring Party')
  await a.fill('#lobby-password', 'tacos')
  // Zombie health: Custom, typed 2.5.
  await a.selectOption('[data-pick="zh"]', 'custom')
  await expect(a.locator('[data-pick-num="zh"]')).toBeVisible()
  await a.fill('[data-pick-num="zh"]', '2.5')
  await a.selectOption('[data-pick="dmg"]', '3')
  // Guns by default; the ring is a testing pick (2026-11-22).
  await expect(a.locator('#lobby-ring')).toHaveValue('guns')
  await a.selectOption('#lobby-ring', 'ring')
  await a.check('#lobby-ff')
  // Triple damage against 2.5x zombies is easier than normal: less reward.
  await expect(a.locator('#lobby-reward')).toContainText('rewards at')
  await a.click('#lobby-create-btn')
  await a.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net, null, { timeout: 150000 })

  const b = await open()
  await a.evaluate(() => window.__game.buildMode.survival.net._sync())
  await b.evaluate(() => { window.__game.settings.nickname = 'Bo' })
  await b.evaluate(() => window.__game._openServerPanel())
  // Not on the Zombie Survival tab; on Custom with its mode and rules.
  await expect(b.locator('#server-list .server-row')).toHaveCount(0)
  await b.click('#server-tab-custom')
  await expect(b.locator('#server-list .server-row')).toHaveCount(1)
  await expect(b.locator('#server-list')).toContainText('Ring Party')
  await expect(b.locator('#server-list')).toContainText('Zombie health 2.5x')
  await expect(b.locator('#server-list')).toContainText('Friendly fire')
  await b.click('#server-list .server-join-btn')
  expect(await b.evaluate(() => window.__game.loreToast.textContent)).toContain('password')
  await b.fill('#server-list .server-pass', 'tacos')
  await a.evaluate(() => window.__game.buildMode.survival.net._sync())
  await b.click('#server-list .server-join-btn')
  // On CI this join sometimes never finished (2026-12-02); if it sticks
  // again, say where it stuck instead of a bare timeout.
  try {
    await b.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net, null, { timeout: 210000 })
  } catch (err) {
    const where = await b.evaluate(() => {
      const g = window.__game
      const s = g.buildMode?.survival
      return { toast: g.loreToast?.textContent || '', panel: document.getElementById('server-list')?.offsetParent !== null, editor: !!g.buildMode?.active, play: !!s?.active, net: !!s?.net, lobby: !!s?.lobby }
    }).catch(() => 'page gone')
    throw new Error(`the join stuck: ${JSON.stringify(where)}`, { cause: err })
  }

  const sync = (page) => page.evaluate(() => window.__game.buildMode.survival.net._sync())
  for (let i = 0; i < 3; i++) {
    await sync(a)
    await sync(b)
  }
  // Both play by the host's rules, with the ring, and less reward.
  for (const pg of [a, b]) {
    const r = await pg.evaluate(() => {
      const s = window.__game.buildMode.survival
      return { zh: s.cfg.zombieHealthMult, dmg: s.cfg.damageMult, ring: !!s.ring, reward: s.rewardMult }
    })
    expect(r).toMatchObject({ zh: 2.5, dmg: 3, ring: true })
    expect(r.reward).toBeLessThan(1)
  }
  await expect(b.locator('#chat-messages .chat-system-row').first()).toContainText('Custom rules')
  // Bo sees Ann's ring spinning round her.
  await b.evaluate(() => window.__game.buildMode.survival.net.update(0.05))
  const ring = await b.evaluate(() => {
    const p = [...window.__game.buildMode.survival.net.players.values()][0]
    return { items: p.ringView?.items.length || 0, shown: !!p.ringView?.group.visible, want: p.ring?.k.length || 0 }
  })
  expect(ring.items).toBeGreaterThan(0)
  expect(ring.items).toBe(ring.want)
  expect(ring.shown).toBe(true)
  // Friendly fire: Ann's ring item touching Bo hurts him (outside the
  // camp - nothing hurts you inside it - and without a Shield Plate).
  const before = await b.evaluate(() => {
    const s = window.__game.buildMode.survival
    s._campSafe = () => false
    s.ring.absorb = (n) => n
    return s.health
  })
  await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    const p = [...s.net.players.values()][0]
    const it = s.ring.items.find((o) => o.def.damage)
    Object.assign(it, { wx: p.x, wy: p.y + 1, wz: p.z, cd: 0 })
    s.ring._touchPlayers(it)
  })
  await expect.poll(async () => {
    await sync(a)
    await sync(b)
    return b.evaluate(() => window.__game.buildMode.survival.health)
  }, { timeout: 90000 }).toBeLessThan(before)
  // Bo's kill on Ann's zombie: Bo gets the ring-item drop where it fell
  // (rewards pinned to full here - easy rules drop by chance).
  const drops = await b.evaluate(() => {
    const s = window.__game.buildMode.survival
    s.rewardMult = 1
    return s.ringLoot.list.length
  })
  await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    const [pid, p] = [...s.net.players.entries()][0]
    // (Out of Bo's reach: a slow machine's frames had him pick it up
    // before the count - flaky until 2026-12-03.)
    s.net.queueCredit(pid, false, null, 'rare', false, null, [p.x + 40, p.y, p.z])
  })
  // (Polls: a background sync can land after these with older news.)
  await expect.poll(async () => {
    await sync(a)
    await sync(b)
    return b.evaluate(() => window.__game.buildMode.survival.ringLoot.list.length)
  }, { timeout: 90000 }).toBe(drops + 1)
  for (const pg of [a, b]) await pg.context().close()
})

test('Invite Friends makes a solo game joinable and the link joins it', async ({ browser }) => {
  test.setTimeout(240000)
  const db = fakeServerDb()
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  const open = async (path = '/') => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || 'server' }
      }
    })
    await page.addInitScript(() => {
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    })
    await gotoAndWaitForGame(page, path)
    // Two games at once: skip drawing (BuildMode.render, __testNoDraw).
    await page.evaluate(() => { window.__game.__testNoDraw = true })
    return page
  }

  const a = await open()
  await a.evaluate(() => { window.__game.settings.selectedGameMode = 'worldMap'; window.__game.playBtn.click() })
  await a.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
  const host = await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    s._spawnAt({ lat: 48.85, lon: 2.35, biome: 'plains', country: 'France', city: 'Paris' })
    s._pickWeapon('rifle')
    const p = s.bm.tryMode.pos
    return { x: p.x, y: p.y, z: p.z }
  })
  await a.waitForFunction(() => window.__game.buildMode.survival.lobby && location.search.startsWith('?join='), null, { timeout: 20000 })
  const lobbySearch = await a.evaluate(() => location.search)
  // Listed in Global too, so anyone can join (2026-11-16).
  await a.evaluate(() => window.__game.buildMode.survival.lobby._sync())
  expect((await listServers(db)).map((s) => s.id)).toContain(lobbySearch.slice('?join='.length))
  expect(await a.evaluate(() => !window.__game.buildMode.survival.net)).toBe(true)
  await a.keyboard.press('Escape')
  await a.waitForFunction(() => document.getElementById('play-pause-menu')?.style.display === 'flex', null, { timeout: 10000 })
  // Invite Friends lives behind More (shorter pause menu, 2026-11-27).
  await expect(a.locator('#play-pause-invite-btn')).toBeHidden()
  await a.click('#play-pause-more-btn')
  await expect(a.locator('#play-pause-invite-btn')).toBeVisible()
  // Still the link with the pause menu open.
  expect(await a.evaluate(() => location.search)).toBe(lobbySearch)
  await a.click('#play-pause-invite-btn')
  await expect(a.locator('#play-invite')).toBeVisible()
  const link = await a.inputValue('#play-invite-link')
  expect(link).toMatch(/\/\?join=[A-Z0-9]{6}$/)
  // The address bar was already the invite link before Invite Friends was
  // clicked (the game is a hidden server from the start, 2026-10-26).
  expect(new URL(link).search).toBe(lobbySearch)
  expect(await a.evaluate(() => !!window.__game.buildMode.survival.net?.isHost)).toBe(true)
  await expect(a.locator('#play-pause-save-btn')).toBeHidden()

  const b = await open(new URL(link).pathname + new URL(link).search)
  await a.evaluate(() => window.__game.buildMode.survival.net._sync())
  await b.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net, null, { timeout: 60000 })
  const guest = await b.evaluate(() => {
    const s = window.__game.buildMode.survival
    const p = s.bm.tryMode.pos
    return { x: p.x, y: p.y, z: p.z, url: location.search, host: s.net.isHost }
  })
  expect(guest.host).toBe(false)
  // On the server the address bar is its invite link (not /map-editor).
  expect(guest.url).toBe(new URL(link).search)
  expect(await a.evaluate(() => location.pathname + location.search)).toBe(new URL(link).pathname + new URL(link).search)
  // Same spot on the same land (the same ground height there). Within half
  // a block: spawns sit on a block's middle (x.5), so the wind nudging the
  // guest a hair used to round to the next block (2026-11-02).
  for (const k of ['x', 'y', 'z']) expect(Math.abs(guest[k] - host[k])).toBeLessThan(0.5)
})

// 2026-10-19 (Gaymi's friend was "muted for spamming" just trying to chat):
// presses that send nothing - here, not signed in - never count as spam.
test('chat: presses that send nothing never mute you', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const muted = await page.evaluate(async () => {
    const g = window.__game
    g._cloudUid = null
    for (let i = 0; i < 12; i++) {
      g.chatInput.value = 'hello ' + i
      g.chatInputRow.requestSubmit()
      await new Promise((r) => setTimeout(r, 10))
    }
    return { until: g._chatMutedUntil, notice: getComputedStyle(g.chatMutedNotice).display }
  })
  expect(muted.until).toBe(0)
  expect(muted.notice).toBe('none')
})

// 2026-12-29: every game has the chat (ChatEverywhere.js).
const chatNow = (page) => page.evaluate(() => ({
  box: document.getElementById('chat-panel').checkVisibility(),
  up: document.getElementById('chat-panel').classList.contains('chat-pop'),
  typing: document.activeElement?.id === 'chat-input',
  buttons: [...document.querySelectorAll('.chat-open-btn, .tp-chat')].filter((b) => b.checkVisibility()).length,
}))
const startGoldFog = (page) => page.evaluate(() => {
  const g = window.__game
  g._goldFogNext = { mission: 0, part: 0 }
  g._enterBuildMode({ map: 'map3', play: true })
})
test('chat: story missions and minigames have it too', async ({ page }) => {
  test.setTimeout(180000)
  await gotoAndWaitForGame(page)
  await page.evaluate(() => { window.__game.miniGames.open('darts') })
  await page.locator('#mini-stage .chat-open-btn').click()
  expect(await chatNow(page)).toMatchObject({ box: true, up: true })
  await page.locator('#chat-input').fill('hi')
  await page.keyboard.press('Escape')
  // The chat closed, the game under it didn't.
  expect(await chatNow(page)).toMatchObject({ box: false, up: false })
  expect(await page.locator('#mini-stage').count()).toBe(1)
  await page.locator('#mini-stage .mini-x').click()
  await startGoldFog(page)
  await page.waitForFunction(() => window.__game.buildMode?.survival?.goldFog && document.querySelector('#camp-screen.gf-story'), null, { timeout: 90000 })
  expect(await chatNow(page)).toMatchObject({ box: true, up: false })
  // Enter is the story's while someone talks, then the chat's.
  await page.keyboard.press('Enter')
  expect((await chatNow(page)).typing).toBe(false)
  await page.evaluate(() => document.getElementById('camp-screen')?.remove())
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.press('Enter')
  expect((await chatNow(page)).typing).toBe(true)
})

test.describe('chat on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })
  test('chat: a button in a mission, with a red dot for new messages', async ({ page }) => {
    test.setTimeout(150000)
    await gotoAndWaitForGame(page)
    await startGoldFog(page)
    await page.waitForFunction(() => window.__game.buildMode?.survival?.goldFog && document.querySelector('.tp-chat')?.checkVisibility(), null, { timeout: 90000 })
    await page.evaluate(() => {
      const g = window.__game
      g._lastChatMsgs = [{ uid: 'b', nickname: 'Bo', text: 'hello', createdAt: Date.now() + 1000 }]
      g._rerenderServerChat()
    })
    expect(await page.evaluate(() => document.body.classList.contains('chat-unread'))).toBe(true)
    await page.evaluate(() => document.getElementById('camp-screen')?.remove())
    await page.locator('.tp-chat').tap()
    expect(await chatNow(page)).toMatchObject({ box: true, up: true })
    expect(await page.evaluate(() => document.body.classList.contains('chat-unread'))).toBe(false)
    await page.locator('.chat-pop-x').tap()
    expect(await chatNow(page)).toMatchObject({ box: false, up: false })
  })
})

test('servers: a guest\'s Catch Trap goes to the host and the answer comes back', async () => {
  const db = fakeServerDb()
  const t0 = 3_000_000
  const a = await createServer(db, { nickname: 'Ann' }, t0)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)
  // Bo's trap hits the host's zombie: it reaches the host marked as a catch.
  await syncServer(db, { ...b, hits: [{ id: 'z7', dmg: 0, catch: true }, { id: 'a2', dmg: 999, catch: 'yes' }] }, t0 + 20)
  let ra = await syncServer(db, { ...a }, t0 + 30)
  expect(ra.hits).toEqual(expect.arrayContaining([{ id: 'z7', dmg: 0, by: b.playerId, catch: true }, { id: 'a2', dmg: 999, by: b.playerId }]))
  // The host's answers reach only Bo, cleaned.
  ra = await syncServer(db, { ...a, catches: [
    { to: b.playerId, ok: true, t: 'z', k: 'brute', r: 'epic', n: 12, b: true },
    { to: b.playerId, ok: false, t: 'a', k: 'polarBear', r: 'rare' },
    { to: b.playerId, ok: true, t: 'a', k: '<img>', r: '<b>', n: -4 },
    { to: b.playerId, ok: true, t: 'x' },
    { to: a.playerId, ok: true, t: 'z' },
  ] }, t0 + 40)
  expect(ra.caught).toEqual([])
  const rb = await syncServer(db, { ...b }, t0 + 50)
  expect(rb.caught).toEqual(expect.arrayContaining([
    { ok: true, t: 'z', k: 'brute', r: 'epic', n: 12, b: true },
    { ok: false, t: 'a', k: 'polarBear', r: 'rare', n: 0, b: false },
    { ok: true, t: 'a', k: '', r: 'common', n: 0, b: false },
    { ok: false },
  ]))
  expect(rb.caught).toHaveLength(4)
  expect((await syncServer(db, { ...b }, t0 + 60)).caught).toEqual([])
})

// Infection mode (Infection.js): the server keeps the host's round and
// passes guests' stun shots on.
test('servers: Infection rounds and stun shots go through the server', async () => {
  const db = fakeServerDb()
  const t0 = 1_000_000
  const a = await createServer(db, { nickname: 'Ann', mode: 'infection' }, t0)
  expect(a.mode).toBe('infection')
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)
  expect(b.mode).toBe('infection')
  await syncServer(db, { ...b, hits: [{ id: `s${a.playerId}`, dmg: 0 }, { id: 's<b>', dmg: 0 }] }, t0 + 20)
  const ra = await syncServer(db, { ...a, inf: { ph: 'play', t: 99.5, r: 2, w: '', ids: [a.playerId, 'b1', '<img>'], st: { b1: 2 }, bots: { b1: { x: 1, y: 2, z: 3, h: 0.5, n: 1 }, bad: { x: 1 } } } }, t0 + 30)
  expect(ra.hits).toEqual([{ id: `s${a.playerId}`, dmg: 0, by: b.playerId }])
  const rb = await syncServer(db, { ...b }, t0 + 40)
  expect(rb.inf).toEqual({ ph: 'play', t: 99.5, r: 2, w: '', ids: [a.playerId, 'b1'], st: { b1: 2 }, bots: { b1: { x: 1, y: 2, z: 3, h: 0.5, n: 1 } } })
  // A Zombie Survival server takes no stun shots and no round.
  const c = await createServer(db, { nickname: 'Cy' }, t0)
  const d = await joinServer(db, { serverId: c.serverId, nickname: 'Di' }, t0 + 10)
  await syncServer(db, { ...d, hits: [{ id: `s${c.playerId}`, dmg: 0 }] }, t0 + 20)
  const rc = await syncServer(db, { ...c, inf: { ph: 'play' } }, t0 + 30)
  expect(rc.hits).toEqual([])
  expect((await syncServer(db, { ...d }, t0 + 40)).inf).toBeUndefined()
})

// Zombie Boss (ZombieBoss.js) and co-op classes (CoopClasses.js): the
// server keeps the host's round, passes smashes / shots / roars on with
// who sent them, and each player's class (cleaned).
test('servers: Zombie Boss rounds, hits and co-op classes go through the server', async () => {
  const db = fakeServerDb()
  const t0 = 1_000_000
  const a = await createServer(db, { nickname: 'Ann', mode: 'zboss' }, t0)
  expect(a.mode).toBe('zboss')
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)
  await syncServer(db, { ...b, hits: [{ id: `s${a.playerId}`, dmg: 34 }, { id: 'sroar', dmg: 0 }, { id: 's<b>', dmg: 1 }] }, t0 + 20)
  const ra = await syncServer(db, { ...a, zb: { ph: 'play', t: 120.5, r: 3, w: '', b: b.playerId, bh: 4100.4, bm: 5600, hp: { [a.playerId]: 66, b1: 0, '<x>': 5 }, sl: { b2: 2.5 }, bots: { b1: { x: 1, y: 2, z: 3, h: 0.5, n: 1 }, bad: { x: 1 } } } }, t0 + 30)
  expect(ra.hits).toEqual([{ id: `s${a.playerId}`, dmg: 34, by: b.playerId }, { id: 'sroar', dmg: 0, by: b.playerId }])
  const rb = await syncServer(db, { ...b, state: { x: 1, y: 2, z: 3, cls: 'heal.regen.3' } }, t0 + 40)
  expect(rb.zb).toEqual({ ph: 'play', t: 120.5, r: 3, w: '', b: b.playerId, bh: 4100, bm: 5600, hp: { [a.playerId]: 66, b1: 0 }, sl: { b2: 2.5 }, bots: { b1: { x: 1, y: 2, z: 3, h: 0.5, n: 1 } } })
  expect((await syncServer(db, { ...a }, t0 + 50)).players[b.playerId].cls).toBe('heal.regen.3')
  await syncServer(db, { ...b, state: { x: 1, y: 2, z: 3, cls: '<img src=x>' } }, t0 + 60)
  expect((await syncServer(db, { ...a }, t0 + 70)).players[b.playerId].cls).toBe('')
  // An Infection server keeps no Zombie Boss round.
  const c = await createServer(db, { nickname: 'Cy', mode: 'infection' }, t0)
  const d = await joinServer(db, { serverId: c.serverId, nickname: 'Di' }, t0 + 10)
  await syncServer(db, { ...c, zb: { ph: 'play' } }, t0 + 30)
  expect((await syncServer(db, { ...d }, t0 + 40)).zb).toBeUndefined()
})

test('Infection: a friend joins by link, gets tagged and stuns the zombie', async ({ browser }) => {
  test.setTimeout(240000)
  const db = fakeServerDb()
  const clock = fairClock()
  const open = async (path = '/') => {
    const context = await browser.newContext()
    const page = await context.newPage()
    const fns = serverCalls(db, clock, page, { listServers, createServer, joinServer, leaveServer, syncServer })
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || 'server' }
      }
    })
    await page.addInitScript(() => {
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    })
    await gotoAndWaitForGame(page, path)
    // Two games at once: skip drawing (BuildMode.render, __testNoDraw).
    await page.evaluate(() => { window.__game.__testNoDraw = true })
    return page
  }

  const a = await open()
  await a.evaluate(() => { window.__game.settings.selectedGameMode = 'infection'; window.__game.playBtn.click() })
  await a.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
  await a.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))
  await a.waitForFunction(() => window.__game.buildMode.survival.lobby && location.search.startsWith('?join='), null, { timeout: 20000 })
  const search = await a.evaluate(() => location.search)
  const b = await open(`/${search}`)
  await a.evaluate(() => window.__game.buildMode.survival.lobby?._sync() || window.__game.buildMode.survival.net?._sync())
  await b.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net, null, { timeout: 60000 })
  await b.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))
  const sync = (page) => page.evaluate(() => window.__game.buildMode.survival.net._sync())
  await sync(b)
  await a.evaluate(() => window.__game.buildMode.survival.lobby?._sync() || window.__game.buildMode.survival.net._sync())
  // The host's own game may have had a sync going already (then the call
  // above does nothing): wait until it has seen Bo and became a server.
  await a.waitForFunction(() => { const s = window.__game.buildMode.survival; if (!s.net) s.lobby?._sync(); return !!s.net }, null, { timeout: 20000, polling: 200 })
  await sync(b)
  const guest = await b.evaluate(() => {
    const s = window.__game.buildMode.survival
    return { mode: s.cfg.mode, noZombies: s.cfg.noZombies, inf: !!s.infection, netMode: s.net.mode, host: s.net.isHost }
  })
  expect(guest).toEqual({ mode: 'infection', noZombies: true, inf: true, netMode: 'infection', host: false })
  // Bo walks off a little, out of reach.
  await b.evaluate(() => { window.__game.buildMode.survival.bm.tryMode.pos.x += 15 })
  await sync(b)
  await a.evaluate(() => window.__game.buildMode.survival.net._sync())

  // The host starts a round with itself as the first zombie.
  const hostId = await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    const inf = s.infection
    // Bo's page may load slower than the countdown (8 s): then a round is
    // already on, with a bot in Bo's spot. Back to the wait between rounds,
    // where the spots are filled again.
    inf.phase = 'wait'
    inf.left = 8
    inf.update(0.05)
    inf._begin(inf._people())
    // The first zombie is held for a head start.
    const held = [...inf.infected].every((id) => inf.stunned.has(id))
    inf.infected = new Set([inf.myId])
    inf.stunned.clear()
    inf.update(0.05)
    return held && inf.myId
  })
  await a.evaluate(() => window.__game.buildMode.survival.net._sync())
  await sync(b)
  const seen = await b.evaluate(() => {
    const inf = window.__game.buildMode.survival.infection
    inf.update(0.05)
    return { phase: inf.phase, ids: [...inf.infected], bots: inf.bots.size, me: inf.meInfected, hud: inf.hudText() }
  })
  expect(hostId).toBeTruthy()
  expect(seen.phase).toBe('play')
  expect(seen.ids).toContain(hostId)
  expect(seen.ids).not.toContain(await b.evaluate(() => window.__game.buildMode.survival.net.playerId))
  // Bots fill the rest of the TOTAL (6) spots.
  expect(seen.bots).toBe(4)
  expect(seen.me).toBe(false)
  expect(seen.hud).toContain('Infection')

  // Bo shoots Ann: the stun reaches the host.
  await b.evaluate((id) => {
    const s = window.__game.buildMode.survival
    const p = s.net.players.get(id)
    const B = s.B
    const ray = s.bm._raycaster.ray.clone()
    ray.origin.set((p.tx + 3) * B, (p.ty + 1) * B, p.tz * B)
    ray.direction.set(-1, 0, 0)
    window.__stunned = s.infection.shoot(ray, 50 * B)
  }, hostId)
  expect(await b.evaluate(() => window.__stunned)).toBe(true)
  await sync(b)
  await a.evaluate(() => window.__game.buildMode.survival.net._sync())
  expect(await a.evaluate(() => window.__game.buildMode.survival.infection.stunned.has(window.__game.buildMode.survival.infection.myId))).toBe(true)

  // Stunned, Ann can't tag; once it wears off, touching Bo turns him.
  const guestId = await b.evaluate(() => window.__game.buildMode.survival.net.playerId)
  const tagged = await a.evaluate((id) => {
    const s = window.__game.buildMode.survival
    const inf = s.infection
    const p = s.net.players.get(id)
    s.bm.tryMode.pos.set(p.tx, p.ty, p.tz)
    inf.update(0.05)
    const whileStunned = inf.infected.has(id)
    inf.stunned.clear()
    inf.update(0.05)
    return { whileStunned, after: inf.infected.has(id) }
  }, guestId)
  expect(tagged).toEqual({ whileStunned: false, after: true })
  await a.evaluate(() => window.__game.buildMode.survival.net._sync())
  await sync(b)
  expect(await b.evaluate(() => { const inf = window.__game.buildMode.survival.infection; inf.update(0.05); return inf.meInfected })).toBe(true)
  // Ann looks like a zombie on Bo's screen.
  await b.waitForFunction((id) => {
    const s = window.__game.buildMode.survival
    s.infection.update(0.05)
    const p = s.net.players.get(id)
    return p?.zbody?.visible && p.body && !p.body.visible
  }, hostId, { timeout: 20000 })
})

// 2026-11-01: Shrinking Zone servers share the host's zone, and everyone's
// boats and helicopters go out with their state (ShrinkZone.js, Vehicles.js).
test('servers: the zone and vehicles go through the server', async () => {
  const db = fakeServerDb()
  const t0 = 1_000_000
  const a = await createServer(db, { nickname: 'Ann', mode: 'zone' }, t0)
  expect(a.mode).toBe('zone')
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)
  await syncServer(db, { ...a, zone: { x: 1.5, z: -2, y: 4, s: 1234, t: 30.5 }, state: { x: 1, y: 1, z: 1, veh: [{ k: 'h', x: 1, y: 9, z: 2, h: 0.5, r: 1 }, { k: '<b>', x: 1 }, { k: 'b', x: 3, y: 1, z: 4, h: 0, r: 0 }, { k: 'c', x: 5, y: 1, z: 6, h: 1, r: 1, p: 'b' }, { k: 'c', x: 5, y: 1, z: 6, h: 1, r: 0, p: 'zz' }] } }, t0 + 20)
  const rb = await syncServer(db, { ...b }, t0 + 30)
  expect(rb.zone).toEqual({ x: 1.5, z: -2, y: 4, s: 1234, t: 30.5 })
  expect(rb.players[a.playerId].veh).toEqual([{ k: 'h', x: 1, y: 9, z: 2, h: 0.5, r: 1 }, { k: 'b', x: 3, y: 1, z: 4, h: 0, r: 0 }, { k: 'c', x: 5, y: 1, z: 6, h: 1, r: 1, p: 'b' }, { k: 'c', x: 5, y: 1, z: 6, h: 1, r: 0 }])
  // A guest can't set the zone; a Zombie Survival server keeps none.
  await syncServer(db, { ...b, zone: { x: 99, z: 99, y: 0, s: 1, t: 0 } }, t0 + 40)
  expect((await syncServer(db, { ...b }, t0 + 50)).zone.s).toBe(1234)
  // Hot-air balloons (k 'a') and shared map pins go out too (MapPins.js);
  // a friends pin only to the players it names, an "only me" pin never.
  await syncServer(db, { ...a, state: { x: 1, y: 1, z: 1, veh: [{ k: 'a', x: 5, y: 20, z: 6, h: 0, r: 1 }], pins: [{ x: 10, z: -4, v: 'a' }, { x: 3, z: 3, v: 'f', to: ['Bo'] }, { x: 1, z: 1, v: 'm' }] } }, t0 + 60)
  const rp = await syncServer(db, { ...b }, t0 + 70)
  expect(rp.players[a.playerId].veh).toEqual([{ k: 'a', x: 5, y: 20, z: 6, h: 0, r: 1 }])
  expect(rp.players[a.playerId].pins).toEqual([{ x: 10, z: -4, v: 'a' }, { x: 3, z: 3, v: 'f' }])
  await syncServer(db, { ...a, state: { x: 1, y: 1, z: 1, pins: [{ x: 10, z: -4, v: 'a' }, { x: 3, z: 3, v: 'f', to: ['someone'] }] } }, t0 + 80)
  expect((await syncServer(db, { ...b }, t0 + 90)).players[a.playerId].pins).toEqual([{ x: 10, z: -4, v: 'a' }])
  const c = await createServer(db, { nickname: 'Cy' }, t0)
  const d = await joinServer(db, { serverId: c.serverId, nickname: 'Di' }, t0 + 10)
  await syncServer(db, { ...c, zone: { x: 1, z: 1, y: 1, s: 5, t: 1 } }, t0 + 20)
  expect((await syncServer(db, { ...d }, t0 + 30)).zone).toBeUndefined()
})

test('Shrinking Zone: a friend joins, gets the same zone and sees my helicopter', async ({ browser }) => {
  test.setTimeout(240000)
  const db = fakeServerDb()
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  const open = async (path = '/') => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || 'server' }
      }
    })
    await page.addInitScript(() => {
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    })
    await gotoAndWaitForGame(page, path)
    // Two games at once: skip drawing (BuildMode.render, __testNoDraw).
    await page.evaluate(() => { window.__game.__testNoDraw = true })
    return page
  }
  const a = await open()
  await a.evaluate(() => { window.__game.settings.selectedGameMode = 'shrinkingZone'; window.__game.playBtn.click() })
  await a.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
  await a.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))
  await a.waitForFunction(() => window.__game.buildMode.survival.lobby && location.search.startsWith('?join='), null, { timeout: 20000 })
  await a.waitForFunction(() => window.__game.buildMode.survival.zone?.started, null, { timeout: 20000 })
  const search = await a.evaluate(() => location.search)
  const b = await open(`/${search}`)
  await a.evaluate(() => window.__game.buildMode.survival.lobby?._sync() || window.__game.buildMode.survival.net?._sync())
  await b.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net, null, { timeout: 60000 })
  await b.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))
  const sync = (page) => page.evaluate(() => window.__game.buildMode.survival.net._sync())
  // (The host's own sync may still be on its way: wait until it knows about the friend.)
  await a.waitForFunction(() => {
    const s = window.__game.buildMode.survival
    if (!s.net) s.lobby?._sync()
    return !!s.net
  }, null, { timeout: 30000, polling: 500 })
  // The host puts a helicopter down (straight into the list - where it
  // lands doesn't matter here) and both sync.
  await a.evaluate(() => {
    const s = window.__game.buildMode.survival
    const p = s.bm.tryMode.pos
    const v = s.vehicles
    v.list.push({ id: 99, kind: 'heli', x: p.x + 3, y: p.y + 5, z: p.z, heading: 1, speed: 0, side: 0, vy: 0, fuel: 60, rotor: 1, group: new (s.bm.scene.constructor)() })
  })
  await sync(b)
  await a.evaluate(() => window.__game.buildMode.survival.net._sync())
  await sync(b)
  const host = await a.evaluate(() => {
    const z = window.__game.buildMode.survival.zone
    return { seed: z.seed, c: z.centers.map((c) => [Math.round(c.x * 10), Math.round(c.z * 10)]) }
  })
  const guest = await b.evaluate(() => {
    const s = window.__game.buildMode.survival
    for (let i = 0; i < 5; i++) s.net.update(0.1)
    const other = [...s.net.players.values()][0]
    return { mode: s.cfg.mode, netMode: s.net.mode, seed: s.zone?.seed, c: s.zone?.centers.map((c) => [Math.round(c.x * 10), Math.round(c.z * 10)]), wall: !!s.zone?.wall?.parent, veh: other?.veh?.map((d) => d.k).filter((k) => k !== 'k'), drawn: !!other?.vehicles?.find((m) => m.k === 'h')?.group.parent && !!other.vehicles.find((m) => m.k === 'h').group.userData.rotor }
  })
  // (The host's go-kart rides along in the same list since 2026-11-09.)
  expect(guest).toEqual({ mode: 'shrinkingZone', netMode: 'zone', seed: host.seed, c: host.c, wall: true, veh: ['h'], drawn: true })
})

test('servers: Paint Wars splats and Build Battle stars go through the server', async () => {
  const db = fakeServerDb()
  const t0 = 1_000_000
  const a = await createServer(db, { nickname: 'Ann', mode: 'paint' }, t0)
  expect(a.mode).toBe('paint')
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)
  await syncServer(db, { ...b, hits: [{ id: 'p12_-7', dmg: 0 }, { id: 'p<x>', dmg: 0 }, { id: `v${a.playerId}`, dmg: 4 }] }, t0 + 20)
  const ra = await syncServer(db, { ...a, party: { k: 'paintWars', ph: 'play', pa: '0rrb<b>' } }, t0 + 30)
  expect(ra.hits).toEqual([{ id: 'p12_-7', dmg: 0, by: b.playerId }])
  await syncServer(db, { ...a, party: { k: 'paintWars', ph: 'play', pa: '0rrb0b' } }, t0 + 35)
  expect((await syncServer(db, { ...b }, t0 + 40)).party.pa).toBe('0rrb0b')
  // Build Battle: a guest's stars for the host's plot; its stage and plots.
  const c = await createServer(db, { nickname: 'Cy', mode: 'build' }, t0)
  const d = await joinServer(db, { serverId: c.serverId, nickname: 'Di' }, t0 + 10)
  await syncServer(db, { ...d, hits: [{ id: `v${c.playerId}`, dmg: 5 }, { id: 'p1_1', dmg: 0 }] }, t0 + 20)
  const rc = await syncServer(db, { ...c, party: { k: 'buildBattle', ph: 'play', sb: 'vote', th: 3, vi: 1, pl: { [c.playerId]: 0, b1: 9 } } }, t0 + 30)
  expect(rc.hits).toEqual([{ id: `v${c.playerId}`, dmg: 5, by: d.playerId }])
  const rd = await syncServer(db, { ...d }, t0 + 40)
  expect([rd.party.sb, rd.party.th, rd.party.vi, rd.party.pl]).toEqual(['vote', 3, 1, { [c.playerId]: 0, b1: 7 }])
})

// Team Deathmatch (2026-11-16): 'tdm' servers, a guest's hit (d + who)
// reaches the host, and the host's team size and kills reach the guest.
test('servers: Team Deathmatch hits and the team size go through the server', async () => {
  const db = fakeServerDb()
  const t0 = 1_000_000
  const a = await createServer(db, { nickname: 'Ann', mode: 'tdm' }, t0)
  expect(a.mode).toBe('tdm')
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)
  await syncServer(db, { ...b, hits: [{ id: `d${a.playerId}`, dmg: 30 }] }, t0 + 20)
  const ra = await syncServer(db, { ...a, party: { k: 'teamDeathmatch', ph: 'play', tm: { [a.playerId]: 'r', [b.playerId]: 'b' }, x: { sz: 2, ki: { [a.playerId]: 3, b1: 1 } } } }, t0 + 30)
  expect(ra.hits).toEqual([{ id: `d${a.playerId}`, dmg: 30, by: b.playerId }])
  const rb = await syncServer(db, { ...b }, t0 + 40)
  expect([rb.party.x.sz, rb.party.x.ki[a.playerId], rb.party.tm[b.playerId]]).toEqual([2, 3, 'b'])
})

// 2026-12-03: a Spitter Zombie's acid globs and puddles (ZombieTricks.js)
// and its rear-back go from the host to everyone, cleaned; null clears.
test('servers: spitter acid and spitting go through the server', async () => {
  const db = fakeServerDb()
  const t0 = 1_000_000
  const a = await createServer(db, { nickname: 'Ann' }, t0)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)
  const acid = { g: [[3, 1, 2, 3, 4, 2, 6, 0.2, 0.9, 'junk']], p: [[2, 5, 1, 5, 99], 'bad'], x: '<x>' }
  await syncServer(db, { ...a, zombies: { z1: { x: 1, y: 1, z: 1, r: 0, hp: 50, max: 50, k: 'spitter', sp: 0.4 } }, acid }, t0 + 20)
  const rb = await syncServer(db, { ...b }, t0 + 30)
  expect(rb.acid).toEqual({ g: [[3, 1, 2, 3, 4, 2, 6, 0.2, 0.9]], p: [[2, 5, 1, 5, 12]] })
  expect([rb.zombies.z1.k, rb.zombies.z1.sp]).toEqual(['spitter', 0.4])
  // A guest can't set it; the host's null clears it.
  await syncServer(db, { ...b, acid }, t0 + 35)
  await syncServer(db, { ...a, acid: null }, t0 + 40)
  expect((await syncServer(db, { ...b }, t0 + 50)).acid).toBe(null)
})

// 2026-11-09 (Gaymi: others see the Zombie Train, karts, dragon and UFO and
// can hop on as passengers; Escape Rooms on servers, as a team and a race).
test('servers: karts, the train, the dragon, the UFO and Escape Rooms go through the server', async () => {
  const db = fakeServerDb()
  const t0 = 1_000_000
  const a = await createServer(db, { nickname: 'Ann' }, t0)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)
  // A kart (k) rides along with 4 boats; the host's train, dragon and UFO.
  const boats = [1, 2, 3, 4].map((i) => ({ k: 'b', x: i, y: 1, z: 1, h: 0, r: 0 }))
  await syncServer(db, { ...a, train: { cx: 10, cz: -20, head: 33.5, w: 1, junk: '<x>' }, dragon: { lx: 5, ly: 30, lz: 6, a: 1.25, hp: 900, dy: 0 }, ufo: { gx: 1, gz: 2, y: 40, t: 12 }, state: { x: 1, y: 1, z: 1, veh: [...boats, { k: 'k', x: 7, y: 2, z: 8, h: 1, r: 1 }] } }, t0 + 20)
  const rb = await syncServer(db, { ...b, hits: [{ id: 'x1', dmg: 120 }, { id: 'eb1_2', dmg: 0 }] }, t0 + 30)
  expect(rb.players[a.playerId].veh.map((d) => d.k)).toEqual(['b', 'b', 'b', 'b', 'k'])
  expect(rb.train).toEqual({ cx: 10, cz: -20, head: 33.5, w: 1 })
  expect(rb.dragon).toEqual({ lx: 5, ly: 30, lz: 6, a: 1.25, hp: 900, dy: 0 })
  expect(rb.ufo).toEqual({ gx: 1, gz: 2, y: 40, t: 12 })
  // A guest's dragon shot reaches the host; Escape messages only on Escape servers.
  expect((await syncServer(db, { ...a }, t0 + 40)).hits).toEqual([{ id: 'x1', dmg: 120, by: b.playerId }])
  // null clears them; a guest can't set them.
  await syncServer(db, { ...b, train: { cx: 1, cz: 1, head: 1 } }, t0 + 45)
  await syncServer(db, { ...a, train: null, dragon: null, ufo: null }, t0 + 50)
  const rb2 = await syncServer(db, { ...b }, t0 + 60)
  expect([rb2.train, rb2.dragon, rb2.ufo]).toEqual([null, null, null])
  // Escape Rooms as a team: the host's puzzles and progress for everyone,
  // a guest's solved room and wrong button go to the host.
  const c = await createServer(db, { nickname: 'Cy', mode: 'escape' }, t0)
  expect(c.mode).toBe('escape')
  const d = await joinServer(db, { serverId: c.serverId, nickname: 'Di' }, t0 + 10)
  const esc = { p: 5, c: '4071', m: '03122', o: '2013', s: 1, b: 0, d: [0, 140, 140], r: 1 }
  await syncServer(db, { ...c, esc: { ...esc, junk: 1 } }, t0 + 20)
  const rd = await syncServer(db, { ...d, hits: [{ id: 'es1', dmg: 0 }, { id: 'ew2', dmg: 0 }, { id: 'e<x>', dmg: 0 }], state: { x: 0, y: 241, z: 0, lane: 3 } }, t0 + 30)
  expect(rd.esc).toEqual(esc)
  const rc = await syncServer(db, { ...c, esc: { ...esc, c: '12<3' } }, t0 + 40)
  expect(rc.hits.map((h) => h.id)).toEqual(['es1', 'ew2'])
  expect(rc.players[d.playerId].lane).toBe(3)
  // ...and whether they're out yet (Escape Race's "escaped first" news).
  await syncServer(db, { ...c, state: { x: 0, y: 241, z: 0, esc: 1 } }, t0 + 45)
  expect((await syncServer(db, { ...d }, t0 + 46)).players[c.playerId].esc).toBe(1)
  // Escape Race servers: a guest's burst door asks the host for zombies.
  const e = await createServer(db, { nickname: 'Ed', mode: 'escapeSolo' }, t0)
  const f = await joinServer(db, { serverId: e.serverId, nickname: 'Fi' }, t0 + 10)
  await syncServer(db, { ...f, hits: [{ id: 'eb1_2', dmg: 0 }] }, t0 + 20)
  expect((await syncServer(db, { ...e }, t0 + 30)).hits.map((h) => h.id)).toEqual(['eb1_2'])
})

// Two real games on one server: the host's kart, train, dragon and UFO on
// the guest's screen, and the guest riding along in the host's kart.
test('servers: a friend sees my kart, train, dragon and UFO and rides in my kart', async ({ browser }) => {
  test.setTimeout(240000)
  const db = fakeServerDb()
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  const open = async (path = '/') => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || 'server' }
      }
    })
    await page.addInitScript(() => {
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    })
    await gotoAndWaitForGame(page, path)
    // Two games at once: skip drawing (BuildMode.render, __testNoDraw).
    await page.evaluate(() => { window.__game.__testNoDraw = true })
    return page
  }
  const a = await open()
  await a.evaluate(() => { window.__game.settings.selectedGameMode = 'classic'; window.__game.playBtn.click() })
  await a.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
  await a.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))
  await a.waitForFunction(() => window.__game.buildMode.survival.lobby && location.search.startsWith('?join='), null, { timeout: 20000 })
  const search = await a.evaluate(() => location.search)
  const b = await open(`/${search}`)
  await a.evaluate(() => window.__game.buildMode.survival.lobby?._sync() || window.__game.buildMode.survival.net?._sync())
  await b.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net, null, { timeout: 60000 })
  await b.evaluate(() => window.__game.buildMode.survival._pickWeapon('rifle'))
  // The host may still be a hidden lobby until its next (4s) lobby check
  // turns it into a server - sync that one now instead of waiting.
  const sync = (page) => page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const n = s.net || s.lobby
    n._lastLobbySync = 0
    return n._sync()
  })
  // The host: the kart right where the guest stands, the dragon, the UFO
  // and (on an open-world map) the train.
  const guestPos = await b.evaluate(() => { const p = window.__game.buildMode.tryMode.pos; return { x: p.x, y: p.y, z: p.z } })
  const host = await a.evaluate((gp) => {
    const s = window.__game.buildMode.survival
    const k = s.kart
    if (!k.group) k.park(s.bodyPos())
    Object.assign(k, { x: gp.x + 1.5, y: gp.y, z: gp.z, heading: 0.5 })
    k._place()
    s.dragon.clear()
    s.wave = Math.max(s.wave, 3)
    const me = s.bodyPos()
    const dragon = !!s.dragon.event(me, { x: Math.floor(me.x) + 40, y: Math.floor(me.y), z: Math.floor(me.z) })
    s.ufo.clear()
    const ufo = !!s.ufo.event(me)
    const train = s.train.on || s.train.setup(me)
    return { dragon, ufo, train, hp: s.dragon.d?.hp }
  }, guestPos)
  expect(host.dragon && host.ufo).toBe(true)
  for (let i = 0; i < 2; i++) {
    await sync(a)
    await sync(b)
  }
  const guest = await b.evaluate(() => {
    const s = window.__game.buildMode.survival
    for (let i = 0; i < 10; i++) s.net.update(0.1)
    s.dragon.mirrorUpdate(0.1)
    s.ufo.mirrorUpdate(0.1)
    if (s.train.mirror) s.train.update(0.1)
    const other = [...s.net.players.values()][0]
    const out = {
      kart: other?.veh?.some((d) => d.k === 'k') && !!other.vehicles?.find((m) => m.k === 'k')?.group?.parent,
      dragon: !!s.dragon.mirror && !!s.dragon._group?.parent,
      ufo: !!s.ufo.mirror && !!s.ufo._group?.parent,
      train: !!s.train.mirror && !!s.train._group?.parent,
    }
    // Hop on: Use next to the host's kart, carried along with it.
    out.boarded = s.passenger.use() && !!s.passenger.on
    const seat = s.passenger.seat()
    const m = other.vehicles.find((v) => v.k === 'k')
    out.seatNear = !!seat && Math.hypot(seat.x - m.x, seat.z - m.z) < 1.5
    // A shot at the dragon goes to the host.
    s.dragon.d.flash = 0
    const before = s.net._hits.length
    s.dragon.remoteHit({ dmg: 1 })
    const B = s.B
    const d = s.dragon.d
    const origin = new (s.bm.camera.position.constructor)(d.x * B, (d.y + 30) * B, d.z * B)
    const ray = { origin, intersectSphere: (sph, v) => v.copy(sph.center) }
    out.shot = s.dragon.shoot(ray, 1e9, 50) && s.net._hits.length === before + 1 && s.net._hits.at(-1).id === 'x1'
    return out
  })
  expect(guest).toEqual({ kart: true, dragon: true, ufo: true, train: host.train, boarded: true, seatNear: true, shot: true })
  // The host gets the guest's shot.
  await sync(b)
  await sync(a)
  const hp = await a.evaluate(() => window.__game.buildMode.survival.dragon.d?.hp)
  expect(hp).toBeLessThan(host.hp)
  // The kart moves: the passenger goes with it; Use hops off.
  await a.evaluate(() => {
    const k = window.__game.buildMode.survival.kart
    k.x += 6
    k._place()
  })
  await sync(a)
  await sync(b)
  const ride = await b.evaluate(() => {
    const s = window.__game.buildMode.survival
    for (let i = 0; i < 30; i++) s.net.update(0.1)
    const before = s.passenger.seat()
    const m = [...s.net.players.values()][0].vehicles.find((v) => v.k === 'k')
    const out = { follows: Math.hypot(before.x - m.x, before.z - m.z) < 1.5 }
    s.bm._tryUseFromCamera()
    out.off = !s.passenger.on
    return out
  })
  expect(ride).toEqual({ follows: true, off: true })
  // Parked cars too (Cars.js): the host takes one and leaves it for a second
  // one; the guest, in the first one's passenger seat, stays in it.
  const take = (c) => a.evaluate((c) => {
    const s = window.__game.buildMode.survival
    const k = s.kart
    if (k.driving) k.leave()
    const ok = k.takeCar({ key: '', x: k.x + 8, y: k.y, z: k.z, w: 2, d: 5, c, world: [] })
    return { ok, x: k.x, z: k.z }
  }, c)
  const settle = async () => {
    await sync(a)
    await sync(b)
    await b.evaluate(() => { const n = window.__game.buildMode.survival.net; for (let i = 0; i < 40; i++) n.update(0.1) })
  }
  const first = await take(7)
  await settle()
  const inCar = await b.evaluate(() => {
    const s = window.__game.buildMode.survival
    const m = [...s.net.players.values()][0].vehicles.find((v) => v.k === 'c')
    s.bm.tryMode.pos.set(m.x + 1.5, m.y, m.z)
    return { seen: !!m.group.parent && m.parts === '7', on: s.passenger.use() && !!s.passenger.seat() }
  })
  const second = await take(4)
  await settle()
  const still = await b.evaluate(() => {
    const s = window.__game.buildMode.survival
    const seat = s.passenger.seat()
    return { cars: [...s.net.players.values()][0].vehicles.filter((v) => v.k === 'c').map((v) => v.parts).join(), x: seat?.x, z: seat?.z }
  })
  expect({ ...inCar, ok: first.ok && second.ok, cars: still.cars, stays: Math.hypot(still.x - first.x, still.z - first.z) < 1.5 }).toEqual({ seen: true, on: true, ok: true, cars: '7,4', stays: true })
})

// Escape Rooms on a server: the team's rooms are the host's (same code),
// a room the guest solves opens for the host too; Escape Race gives the
// guest a copy of their own in another lane.
test('Escape Rooms: a team shares the puzzles; a race gives everyone their own rooms', async ({ browser }) => {
  test.setTimeout(240000)
  const db = fakeServerDb()
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  const open = async (path = '/') => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.exposeFunction('__srv', async (name, body) => {
      try {
        return { ok: await fns[name](body) }
      } catch (err) {
        return { err: err.code || 'server' }
      }
    })
    await page.addInitScript(() => {
      const call = async (name, body) => {
        const r = await window.__srv(name, body)
        if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
        return r.ok
      }
      window.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    })
    await gotoAndWaitForGame(page, path)
    // Two games at once: skip drawing (BuildMode.render, __testNoDraw).
    await page.evaluate(() => { window.__game.__testNoDraw = true })
    return page
  }
  const play = async (mode) => {
    const a = await open()
    await a.evaluate((m) => { window.__game.settings.selectedGameMode = m; window.__game.playBtn.click() }, mode)
    await a.waitForFunction(() => window.__game.buildMode?.survival?.escape && window.__game.buildMode.survival.lobby && location.search.startsWith('?join='), null, { timeout: 60000 })
    const search = await a.evaluate(() => location.search)
    const b = await open(`/${search}`)
    await a.evaluate(() => window.__game.buildMode.survival.lobby?._sync() || window.__game.buildMode.survival.net?._sync())
    await b.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.net, null, { timeout: 60000 })
    // The host may still be a hidden lobby until its next (4s) lobby check
  // turns it into a server - sync that one now instead of waiting.
  const sync = (page) => page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const n = s.net || s.lobby
    n._lastLobbySync = 0
    return n._sync()
  })
    for (let i = 0; i < 3; i++) {
      await sync(a)
      await sync(b)
      await b.evaluate(() => window.__game.buildMode.survival.escape.update(0.05))
    }
    return { a, b, sync }
  }
  // A team.
  const team = await play('escapeRoom')
  const tg = await team.b.evaluate(() => {
    const s = window.__game.buildMode.survival
    const e = s.escape
    const out = { mode: s.cfg.mode, net: s.net.mode, built: !e.waiting, code: e.code.join(''), oz: e.oz, floor: s.bm.getBlockAt(e._roomX(0) + 3, 240, 0) }
    // The guest solves the first room.
    e._solve(0)
    return out
  })
  const th = await team.a.evaluate(() => {
    const e = window.__game.buildMode.survival.escape
    return { code: e.code.join(''), net: window.__game.buildMode.survival.net.mode }
  })
  expect(tg).toEqual({ mode: 'escapeRoom', net: 'escape', built: true, code: th.code, oz: 0, floor: 'oakplanks' })
  expect(th.net).toBe('escape')
  await team.sync(team.b)
  await team.sync(team.a)
  expect(await team.a.evaluate(() => window.__game.buildMode.survival.escape.solved[0])).toBe(true)
  await team.a.context().close()
  await team.b.context().close()
  // A race.
  const race = await play('escapeRace')
  const rg = await race.b.evaluate(() => {
    const s = window.__game.buildMode.survival
    const e = s.escape
    return { mode: s.cfg.mode, net: s.net.mode, built: !e.waiting, lane: e.lane, oz: e.oz, floor: s.bm.getBlockAt(e._roomX(0) + 3, 240, e.oz) }
  })
  expect(rg).toEqual({ mode: 'escapeRace', net: 'escapeSolo', built: true, lane: 1, oz: 14, floor: 'oakplanks' })
  await race.sync(race.b)
  await race.sync(race.a)
  const rh = await race.a.evaluate(() => {
    const s = window.__game.buildMode.survival
    s.escape.update(0.05)
    const e = s.escape
    return { lane: e.lane, shell: s.bm.getBlockAt(e._roomX(0) + 3, 240, 14) }
  })
  expect(rh).toEqual({ lane: 0, shell: 'oakplanks' })
  // In the world the wind/drone bed is on (setAmbientBed via BuildSky).
  expect(await race.a.evaluate(() => { const au = window.__audioEngine; return { started: au.ambientStarted, on: au._bedOn } })).toEqual({ started: true, on: true })
  // The guest gets out first: they're told they won, the host hears it.
  const out = await race.b.evaluate(() => {
    const e = window.__game.buildMode.survival.escape
    e._escaped()
    return e._myPlace
  })
  expect(out).toBe(1)
  await race.sync(race.b)
  await race.sync(race.a)
  const news = await race.a.evaluate(() => {
    const e = window.__game.buildMode.survival.escape
    e.update(0.05)
    const e2 = window.__game.buildMode.survival.escape
    return { seen: e2._outOrder.length, chat: [...document.querySelectorAll('*')].some((el) => el.children.length === 0 && /escaped first!/.test(el.textContent || '')) }
  })
  expect(news).toEqual({ seen: 1, chat: true })
})

test('servers: Tug of War pulls and jet skis go through the server', async () => {
  const db = fakeServerDb()
  const t0 = 1_000_000
  const a = await createServer(db, { nickname: 'Al', mode: 'tug' }, t0)
  expect(a.mode).toBe('tug')
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)
  // A guest's pulls (u + how many) reach the host; junk doesn't.
  await syncServer(db, { ...b, hits: [{ id: 'u3', dmg: 0 }, { id: 'u999', dmg: 0 }, { id: 'q3', dmg: 0 }], state: { x: 1, y: 2, z: 3, veh: [{ k: 'j', x: 1, y: 2, z: 3, h: 0, r: 1 }, { k: 'x', x: 0, y: 0, z: 0, h: 0 }] } }, t0 + 20)
  const ra = await syncServer(db, { ...a }, t0 + 30)
  expect(ra.hits.map((h) => h.id)).toEqual(['u3'])
  expect(ra.players[b.playerId].veh).toEqual([{ k: 'j', x: 1, y: 2, z: 3, h: 0, r: 1 }])
})

test('servers: Prop Hunt hits, ghosts, boos and jams go through the server', async () => {
  const db = fakeServerDb()
  const t0 = 1_000_000
  const a = await createServer(db, { nickname: 'Al', mode: 'prop' }, t0)
  expect(a.mode).toBe('prop')
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, t0 + 10)
  // A guest's find (s + who) and new disguise (q + prop) reach the host; junk doesn't.
  await syncServer(db, { ...b, hits: [{ id: `s${a.playerId}`, dmg: 0 }, { id: 'q3', dmg: 0 }, { id: 'q<x>', dmg: 0 }, { id: 'p1_1', dmg: 0 }] }, t0 + 20)
  expect((await syncServer(db, { ...a }, t0 + 30)).hits.map((h) => h.id)).toEqual([`s${a.playerId}`, 'q3'])
  // A ghost's grave and marks and a boo on a zombie; a jam (Guitar/Drums, removed) isn't passed on.
  await syncServer(db, { ...b, hits: [{ id: 'z12', dmg: 0, boo: true }, { id: 'a3', dmg: 0, boo: true }], state: { x: 1, y: 2, z: 3, dead: true, gh: { g: [4, 5, 6], m: [12, 'x', 13], junk: 1 }, jam: { i: 'g', n: 7, k: '1358' } } }, t0 + 40)
  const ra = await syncServer(db, { ...a }, t0 + 50)
  expect(ra.players[b.playerId].gh).toEqual({ g: [4, 5, 6], m: [12, 13] })
  expect(ra.players[b.playerId].jam).toBeUndefined()
  expect(ra.hits).toEqual([{ id: 'z12', dmg: 0, by: b.playerId, boo: true }, { id: 'a3', dmg: 0, by: b.playerId }])
  // Bad ghosts are dropped.
  await syncServer(db, { ...b, state: { x: 1, y: 2, z: 3, gh: { g: [1, 2] }, jam: { i: 'x', n: 1, k: '99' } } }, t0 + 60)
  const ra2 = await syncServer(db, { ...a }, t0 + 70)
  expect(ra2.players[b.playerId].gh).toBe(null)
})

// Settings > Social > Who Can Join My Server (2026-11-11).
test('servers: the host decides who can join (anyone / link only / nobody)', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { nickname: 'Ann', access: 'link' }, 0)
  expect(await listServers(db, 10)).toEqual([])
  // Link only: off the list, but the link still works.
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, 20)
  expect(b.serverId).toBe(a.serverId)
  // The host locks it mid-game: nobody new gets in.
  await syncServer(db, { ...a, state: {}, access: 'nobody' }, 30)
  await expect(joinServer(db, { serverId: a.serverId, nickname: 'Cy' }, 40)).rejects.toMatchObject({ status: 403, code: 'locked' })
  // A guest can't change it.
  await syncServer(db, { ...b, state: {}, access: '' }, 50)
  await expect(joinServer(db, { serverId: a.serverId, nickname: 'Cy' }, 60)).rejects.toMatchObject({ code: 'locked' })
  // Back to Anyone: listed again and open; junk values mean Anyone.
  await syncServer(db, { ...a, state: {}, access: '' }, 70)
  expect((await listServers(db, 80)).map((s) => s.id)).toEqual([a.serverId])
  await joinServer(db, { serverId: a.serverId, nickname: 'Cy' }, 90)
  const c = await createServer(db, { nickname: 'Dee', access: '<b>' }, 100)
  expect((await listServers(db, 110)).map((s) => s.id)).toContain(c.serverId)
})

// Custom lobbies (spin ring plan Batch 4, src/game/LobbyRules.js): the
// host's rules go to everyone, a password keeps others out (only its hash
// is stored), the lobby's own player limit, rings seen by others, ring
// hits on players only with friendly fire, and kill credits carry the spot.
test('servers: custom lobbies - rules, password, limit, rings and friendly fire', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { nickname: 'Ann', mode: 'main', custom: true, password: 'tacos', rules: { max: 2, zh: 2, dmg: 9, hp: 'x', ring: true, ff: true } }, 0)
  expect(a.custom).toBe(true)
  // Out-of-range values are kept inside the limits; junk is the default.
  expect(a.rules).toMatchObject({ max: 2, zh: 2, dmg: 5, hp: 100, ring: true, ff: true })
  expect(JSON.stringify(db.root)).not.toContain('tacos')
  const list = await listServers(db, 10)
  expect(list).toEqual([expect.objectContaining({ id: a.serverId, custom: true, locked: true, max: 2 })])
  expect(list[0]).not.toHaveProperty('passHash')
  await expect(joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, 20)).rejects.toMatchObject({ status: 403, code: 'password' })
  await expect(joinServer(db, { serverId: a.serverId, nickname: 'Bo', password: 'nachos' }, 20)).rejects.toMatchObject({ code: 'password' })
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo', password: 'tacos' }, 30)
  expect(b.rules).toMatchObject({ zh: 2, ff: true })
  // Its own limit: 2 players.
  await expect(joinServer(db, { serverId: a.serverId, nickname: 'Cy', password: 'tacos' }, 40)).rejects.toMatchObject({ code: 'full' })

  // My ring goes to the others; my ring hit on Bo reaches him as a bite.
  await syncServer(db, { ...a, state: { x: 1, y: 1, z: 1, ring: { k: ['brick:rare', '', '<b>:x', 'sawblade:mythic'], r: 3.44 } }, pvp: [{ to: b.playerId, dmg: 30 }, { to: a.playerId, dmg: 99 }], credits: [{ to: b.playerId, tier: 'rare', at: [1.23, 2, 3] }] }, 50)
  const rb = await syncServer(db, { ...b, state: {} }, 60)
  expect(rb.players[a.playerId].ring).toEqual({ k: ['brick:rare', '', '', 'sawblade:mythic'], r: 3.4 })
  expect(rb.hurt).toEqual([30])
  expect(rb.credits).toEqual([{ boss: false, tier: 'rare', at: [1.2, 2, 3] }])

  // Friendly fire off (a normal server): ring hits on players go nowhere.
  const c = await createServer(db, { nickname: 'Dee' }, 100)
  const d = await joinServer(db, { serverId: c.serverId, nickname: 'Eve' }, 110)
  expect(d.custom).toBeUndefined()
  await syncServer(db, { ...c, state: {}, pvp: [{ to: d.playerId, dmg: 30 }] }, 120)
  expect((await syncServer(db, { ...d, state: {} }, 130)).hurt).toEqual([])
  // Custom lobbies only show on the Custom tab, normal ones elsewhere.
  expect((await listServers(db, 140)).map((s) => !!s.custom).sort()).toEqual([false, true])
})

// Captain Pick + Lobby Raffle (2026-12-15): the server side.
test('servers: Lobby Raffle draws a winner, Captain Pick picks travel', async () => {
  const db = fakeServerDb()
  const a = await createServer(db, { nickname: 'Ann', mode: 'ctf', custom: true, rules: { cap: true, raffle: true } }, 0)
  expect(a.rules).toMatchObject({ cap: true, raffle: true })
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, 10)
  // Keep both alive with a sync every 2 s; tickets grow 1 a minute, up to 10.
  let t = 20
  let ra
  let rb
  const both = async (until) => {
    for (; t <= until; t += 2000) {
      ra = await syncServer(db, { ...a, state: {} }, t)
      rb = await syncServer(db, { ...b, state: {} }, t + 1)
    }
  }
  await both(20)
  expect(ra.raffle).toMatchObject({ n: 0, tk: 1, all: 2, need: 0, last: null })
  expect(ra.raffle.left).toBeGreaterThan(RAFFLE_MS - 5000)
  await both(3 * TICKET_MS + 100)
  expect(rb.raffle.tk).toBe(4)
  await both(RAFFLE_MS + 5000)
  // One draw: a winner both see, then everyone back to 1 ticket.
  expect(ra.raffle.n).toBe(1)
  expect(rb.raffle.last).toMatchObject({ n: 1, coins: 100 })
  expect(['Ann', 'Bo']).toContain(rb.raffle.last.nick)
  expect(ra.raffle.last.me).not.toBe(rb.raffle.last.me)
  expect(ra.raffle.tk).toBe(1)
  expect(rb.raffle.tk).toBe(1)
  // Never more than MAX_TICKETS.
  await both(RAFFLE_MS + 5000 + 12 * TICKET_MS)
  expect(Math.max(ra.raffle.tk, rb.raffle.tk)).toBeLessThanOrEqual(MAX_TICKETS)

  // A guest captain's pick reaches the host; the pick state reaches the guest.
  await syncServer(db, { ...b, state: {}, hits: [{ id: 'cpb3', dmg: 0 }, { id: 'cp<x>', dmg: 0 }] }, t + 10)
  const host = await syncServer(db, { ...a, state: {}, party: { k: 'captureFlag', ph: 'wait', cp: { r: a.playerId, b: b.playerId, tu: 'b', t: 9.5, po: ['b3', 'b4', '<b>'] } } }, t + 20)
  expect(host.hits.map((h) => h.id)).toEqual(['cpb3'])
  const guest = await syncServer(db, { ...b, state: {} }, t + 30)
  expect(guest.party.cp).toEqual({ r: a.playerId, b: b.playerId, tu: 'b', t: 9.5, po: ['b3', 'b4'] })

  // A lobby without the rules: no raffle, and cp hits go nowhere.
  const c = await createServer(db, { nickname: 'Cy', mode: 'ctf', custom: true, rules: {} }, 0)
  const d = await joinServer(db, { serverId: c.serverId, nickname: 'Di' }, 10)
  await syncServer(db, { ...d, state: {}, hits: [{ id: 'cpb3', dmg: 0 }] }, 20)
  const rc = await syncServer(db, { ...c, state: {} }, 30)
  expect(rc.raffle).toBeUndefined()
  expect(rc.hits).toEqual([])
  // One player alone: the raffle waits for a second one.
  const e = await createServer(db, { nickname: 'Ed', mode: 'main', custom: true, rules: { raffle: true } }, 0)
  await syncServer(db, { ...e, state: {} }, 10)
  const re = await syncServer(db, { ...e, state: {} }, RAFFLE_MS + 20)
  expect(re.raffle).toMatchObject({ n: 0, need: 2 })
})

// Captain Pick + Lobby Raffle in the game, one page: the form's ticks, the
// pick card (host = Red captain, a bot = Blue), the teams it made.
test('custom lobby: Captain Pick card picks the teams, the raffle pill shows', async ({ page }) => {
  test.setTimeout(300000)
  const db = fakeServerDb()
  const fns = { list: () => listServers(db), create: (b) => createServer(db, b), join: (b) => joinServer(db, b), leave: (b) => leaveServer(db, b), sync: (b) => syncServer(db, b) }
  await page.exposeFunction('__srv', async (name, body) => {
    try {
      return { ok: await fns[name](body) }
    } catch (err) {
      return { err: err.code || 'server' }
    }
  })
  await gotoAndWaitForGame(page)
  await page.evaluate(() => {
    window.__game.__testNoDraw = true
    const call = async (name, body) => {
      const r = await window.__srv(name, body)
      if (r.err) throw Object.assign(new Error(r.err), { code: r.err })
      return r.ok
    }
    window.__game.__serversBackendForTests = { list: () => call('list'), create: (b) => call('create', b), join: (b) => call('join', b), leave: (b) => call('leave', b), sync: (b) => call('sync', b) }
    window.__game.settings.nickname = 'Ann'
  })
  await page.evaluate(() => window.__game._openServerPanel())
  await page.click('#server-tab-custom')
  await page.click('#server-create-btn')
  // Captain Pick only shows for team modes; the raffle always.
  await expect(page.locator('#lobby-cap')).toHaveCount(0)
  await expect(page.locator('#lobby-raffle')).toBeVisible()
  await page.selectOption('#lobby-mode', 'ctf')
  await page.check('#lobby-cap')
  await page.check('#lobby-raffle')
  await page.fill('#lobby-name', 'Pick Party')
  await page.click('#lobby-create-btn')
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active && window.__game.buildMode.survival.party?.capPick, null, { timeout: 150000 })
  // The raffle pill: alone, it waits for a second player.
  await page.evaluate(() => window.__game.buildMode.survival.net._sync())
  await expect(page.locator('#pill-raffle')).toContainText('needs 2 players')
  // Step the wait out: picking starts, I'm Red's captain.
  const start = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const p = s.party
    p.left = 0
    p.update(0.05)
    return { on: p.capPick.on, r: p.capPick.caps.r === p.myId, bot: p.bots.has(p.capPick.caps.b), pool: p.capPick.pool.length, phase: p.phase }
  })
  expect(start).toMatchObject({ on: true, r: true, bot: true, phase: 'wait' })
  expect(start.pool).toBeGreaterThan(1)
  await expect(page.locator('#cap-card')).toBeVisible()
  await expect(page.locator('#cap-card .cap-title')).toContainText('Your pick')
  // My pick (a tap), then the bot captain picks by itself.
  const first = await page.evaluate(() => window.__game.buildMode.survival.party.capPick.pool[0])
  await page.locator(`#cap-card .cap-pool button[data-id="${first}"]`).dispatchEvent('pointerdown')
  const after = await page.evaluate((id) => {
    const p = window.__game.buildMode.survival.party
    const out = { mine: p.capPick.picks.get(id), turn: p.capPick.turn }
    // Step in game time until the pool is empty.
    for (let i = 0; i < 2000 && p.capPick.on; i++) p.update(0.05)
    return { ...out, on: p.capPick.on, done: p.capPick.done, phase: p.phase, myTeam: p.teams.get(p.myId), picked: p.teams.get(id) }
  }, first)
  expect(after).toMatchObject({ mine: 'r', turn: 'b', on: false, done: true, phase: 'play', myTeam: 'r', picked: 'r' })
  await expect(page.locator('#cap-card')).toHaveCount(0)
})

// Message of the day + giveaway picker (Console batch 2, 2026-11-26).
test('admin: message of the day turns daily, giveaway lists active players', async () => {
  const db = fakeServerDb()
  const noon = Date.UTC(2026, 10, 26, 20) // 12:00 in Los Angeles
  const day = 86400000
  await setMotd(db, { lines: ['First <b>', '', 'Second', 'Third'] }, noon)
  expect((await publicConfig(db, {}, noon)).motd).toBe('First b')
  expect((await publicConfig(db, {}, noon + day)).motd).toBe('Second')
  expect((await publicConfig(db, {}, noon + 3 * day)).motd).toBe('First b')
  expect((await adminState(db, null, noon)).motd).toMatchObject({ lines: ['First b', 'Second', 'Third'], today: 0 })
  await setMotd(db, { lines: [] }, noon)
  expect((await publicConfig(db, {}, noon)).motd).toBe(null)

  const now = 50 * day
  await db.update({ 'pidIps/NEWONE1/a': now - 3600000, 'pidIps/OLDONE1/a': now - 5 * day, 'pidIps/BANNED1/a': now - 1000, 'bans/BANNED1': { until: 0, nick: 'Bad' } })
  expect((await activePlayers(db, { days: 1 }, now)).list.map((p) => p.pid)).toEqual(['NEWONE1'])
  const week = await activePlayers(db, { days: 7 }, now)
  expect(week.list.map((p) => p.pid)).toEqual(['NEWONE1', 'OLDONE1'])
})

// The Console's admin controls (api/_lib/admin.js), on an in-memory database.
test('admin: banner, events, hide, reports, kick and ban', async () => {
  const db = fakeServerDb()
  const t0 = 5_000_000
  // Banner: shown until its end time, cleaned of tags, gone when emptied.
  await setBanner(db, { text: 'Hello <b>all</b>', style: 'celebrate', minutes: 10 }, t0)
  let cfg = await publicConfig(db, {}, t0 + 1000)
  expect(cfg.banner).toMatchObject({ text: 'Hello ball/b', style: 'celebrate', until: t0 + 600000 })
  expect((await publicConfig(db, {}, t0 + 600001)).banner).toBe(null)
  await setBanner(db, { text: '' }, t0)
  expect((await publicConfig(db, {}, t0)).banner).toBe(null)

  // Events: only the known switches, holiday only halloween/christmas.
  await setEvents(db, { doubleCoins: true, hordeNight: 'yes', holiday: 'easter', junk: true })
  cfg = await publicConfig(db, {}, t0)
  expect(cfg.events).toEqual({ doubleCoins: true, doubleXp: false, hordeNight: false, holiday: null })
  await setEvents(db, { holiday: 'christmas' })
  expect((await publicConfig(db, {}, t0)).events.holiday).toBe('christmas')

  // Hide / unhide a shared map.
  await hideContent(db, { kind: 'map', id: 'ABC234' })
  expect((await publicConfig(db, {}, t0)).hidden.maps).toEqual(['ABC234'])
  await hideContent(db, { kind: 'map', id: 'ABC234', hide: false })
  expect((await publicConfig(db, {}, t0)).hidden.maps).toEqual([])

  // Player reports: one per reporter per target per REPORT_GAP_MS.
  await reportPlayer(db, { target: 'BAD123', targetName: 'Rude', by: 'ME0001', text: 'mean words' }, t0)
  expect(await reportPlayer(db, { target: 'BAD123', by: 'ME0001' }, t0 + 1000)).toMatchObject({ already: true })
  await reportPlayer(db, { target: 'BAD123', by: 'ME0001' }, t0 + REPORT_GAP_MS + 1)
  await expect(reportPlayer(db, { target: 'ME0001', by: 'ME0001' }, t0)).rejects.toMatchObject({ status: 400 })
  let state = await adminState(db, null, t0)
  expect(state.playerReports.length).toBe(2)
  expect(state.playerReports[1]).toMatchObject({ target: 'BAD123', targetName: 'Rude', text: 'mean words' })
  await dismissPlayerReport(db, { id: state.playerReports[0].id })
  expect((await adminState(db, null, t0)).playerReports.length).toBe(1)

  // Map/build reports: dismissed until a new one comes in; hidden ones stay listed.
  let count = 2
  const fs = { reports: async () => [{ kind: 'map', id: 'ABC234', name: 'Maze', by: 'Ann', count, latest: t0 }] }
  expect((await adminState(db, fs, t0)).contentReports.length).toBe(1)
  await dismissContentReport(db, { kind: 'map', id: 'ABC234', count: 2 })
  expect((await adminState(db, fs, t0)).contentReports.length).toBe(0)
  count = 3
  expect((await adminState(db, fs, t0)).contentReports.length).toBe(1)
  const broken = { reports: async () => { throw new Error('firestore 400 needs index') } }
  expect((await adminState(db, broken, t0)).contentReportsError).toContain('needs index')

  // Kick + ban: out of the server now, can't get back in, sees their ban.
  const host = await createServer(db, { nickname: 'Host', pid: 'HOST01' }, t0)
  const bad = await joinServer(db, { serverId: host.serverId, nickname: 'Rude', pid: 'BAD123' }, t0 + 10)
  await syncServer(db, { ...host, state: {} }, t0 + 20)
  await syncServer(db, { ...bad, state: {} }, t0 + 20)
  state = await adminState(db, null, t0 + 30)
  expect(state.players).toEqual(expect.arrayContaining([expect.objectContaining({ serverId: host.serverId, nick: 'Rude', pid: 'BAD123', slot: bad.playerId })]))
  await kickPlayer(db, { pid: 'BAD123', minutes: 60, reason: 'spam', nick: 'Rude' }, t0 + 40)
  await expect(syncServer(db, { ...bad, state: {} }, t0 + 50)).rejects.toMatchObject({ code: 'not-in-server' })
  await expect(joinServer(db, { serverId: host.serverId, nickname: 'Rude', pid: 'BAD123' }, t0 + 60)).rejects.toMatchObject({ code: 'banned' })
  await expect(createServer(db, { nickname: 'Rude', pid: 'BAD123' }, t0 + 60)).rejects.toMatchObject({ code: 'banned' })
  expect((await publicConfig(db, { pid: 'BAD123' }, t0 + 60)).ban).toMatchObject({ until: t0 + 40 + 3600000, reason: 'spam' })
  expect((await publicConfig(db, { pid: 'HOST01' }, t0 + 60)).ban).toBe(null)
  expect((await adminState(db, null, t0 + 60)).bans).toEqual([expect.objectContaining({ pid: 'BAD123', nick: 'Rude' })])
  // The ban runs out by itself; Unban ends it early.
  expect((await publicConfig(db, { pid: 'BAD123' }, t0 + 40 + 3600001)).ban).toBe(null)
  await unban(db, { pid: 'BAD123' })
  const back = await joinServer(db, { serverId: host.serverId, nickname: 'Rude', pid: 'BAD123' }, t0 + 70)
  // Just a kick keeps them out for a couple of minutes only.
  await kickPlayer(db, { serverId: host.serverId, slot: back.playerId, pid: 'BAD123', minutes: -1 }, t0 + 80)
  await expect(joinServer(db, { serverId: host.serverId, nickname: 'Rude', pid: 'BAD123' }, t0 + 90)).rejects.toMatchObject({ code: 'banned' })
  await joinServer(db, { serverId: host.serverId, nickname: 'Rude', pid: 'BAD123' }, t0 + 80 + 3 * 60000).catch((e) => expect(e.code).not.toBe('banned'))
  await expect(kickPlayer(db, { pid: 'BAD123', minutes: 7 })).rejects.toMatchObject({ status: 400 })
  // A kick on somebody banned for longer (or forever) leaves that ban alone.
  for (const minutes of [60, 0]) {
    await kickPlayer(db, { pid: 'BAD123', minutes, reason: 'spam', nick: 'Rude' }, t0)
    const ban = await db.get('bans/BAD123')
    await kickPlayer(db, { pid: 'BAD123', minutes: -1 }, t0 + 1000)
    expect(await db.get('bans/BAD123')).toEqual(ban)
  }
  // A new ban still replaces it, and once it has run out a kick counts again.
  await kickPlayer(db, { pid: 'BAD123', minutes: 60 }, t0 + 2000)
  expect((await db.get('bans/BAD123')).until).toBe(t0 + 2000 + 3600000)
  await kickPlayer(db, { pid: 'BAD123', minutes: -1 }, t0 + 2000 + 3600001)
  expect((await db.get('bans/BAD123')).kick).toBe(true)
  // Leaving clears the Player ID record too.
  await leaveServer(db, host, t0 + 100)
  expect(db.root.serverPids?.[host.serverId]?.[host.playerId]).toBeUndefined()
})

// The Console's banner, event chips, Holiday look and a ban on the real page
// (src/game/LiveConfig.js), with a fake /api/live.
test('live config: banner, events, holiday and a ban', async ({ page }) => {
  await page.addInitScript(() => {
    window.__liveCfg = { banner: { text: 'Big update tonight!', style: 'celebrate', until: 0, id: 7 }, events: { doubleCoins: true, doubleXp: false, hordeNight: true, holiday: 'christmas' }, hidden: { maps: ['HID234'], builds: [] }, ban: null }
    window.__liveConfigForTests = async (body) => (body.action === 'report' ? { ok: true } : window.__liveCfg)
  })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g.__liveAsk()
    const b = document.getElementById('live-banner')
    const shown = { hidden: b.hidden, text: b.querySelector('.live-banner-text').textContent, chips: [...b.querySelectorAll('.live-banner-chip')].map((c) => c.textContent), holiday: document.documentElement.dataset.holiday }
    b.querySelector('.live-banner-close').click()
    const closed = { text: b.querySelector('.live-banner-text').hidden, chips: b.querySelector('.live-banner-chips').hidden }
    window.__liveCfg = { ...window.__liveCfg, events: {}, ban: { until: 0, reason: 'x' } }
    await g.__liveAsk()
    const off = { hidden: b.hidden, holiday: document.documentElement.dataset.holiday }
    return { shown, closed, off, month: new Date().getMonth(), stored: JSON.parse(localStorage.getItem('gayz-live-config')).ban }
  })
  expect(r.shown).toEqual({ hidden: false, text: 'Big update tonight!', chips: ['Double Coins', 'Horde Night', 'Christmas'], holiday: 'winter' })
  expect(r.closed).toEqual({ text: true, chips: false })
  // With the switch off the date decides: every December the homepage
  // snows by itself (HomeExtras.holidayFor), so '' only outside December.
  expect(r.off).toEqual({ hidden: true, holiday: r.month === 11 ? 'winter' : '' })
  expect(r.stored).toEqual({ until: 0, reason: 'x' })
})

// The Console's Safety batch: off-switches, maintenance, history, backup
// and restore (api/_lib/admin.js), on an in-memory database.
test('admin safety: switches, maintenance, history, backup and restore', async () => {
  const db = fakeServerDb()
  const run = (action, body = {}) => ADMIN_ACTIONS[action](db, { action, ...body }, null)
  // Off-switches: only known ids; servers refuse while Online is off.
  await run('switches', { off: ['chat', 'online', 'junk'] })
  expect((await publicConfig(db, {})).off).toEqual(['online', 'chat'])
  await expect(createServer(db, { nickname: 'Ann' })).rejects.toMatchObject({ code: 'switched-off', status: 503 })
  await run('switches', { off: [] })
  expect((await publicConfig(db, {})).off).toEqual([])
  const a = await createServer(db, { nickname: 'Ann' })
  // Maintenance: shown to players, closes servers too, text cleaned.
  await run('maintenance', { on: true, text: 'Fixing <b>stuff</b>' })
  expect((await publicConfig(db, {})).maintenance).toMatchObject({ text: 'Fixing bstuff/b' })
  await expect(joinServer(db, { serverId: a.serverId, nickname: 'Bo' })).rejects.toMatchObject({ code: 'switched-off' })
  // Backup now, then change things, then restore: back the way it was.
  const file = await run('backup')
  expect(file).toMatchObject({ gayzBackup: 1 })
  expect(file.data.liveConfig.maintenance.on).toBe(true)
  await run('maintenance', { on: false })
  await run('banner', { text: 'Hi' })
  expect((await publicConfig(db, {})).maintenance).toBe(null)
  await run('restore', { file: JSON.parse(JSON.stringify(file)) })
  const cfg = await publicConfig(db, {})
  expect(cfg.maintenance).toMatchObject({ text: 'Fixing bstuff/b' })
  expect(cfg.banner).toBe(null)
  await expect(run('restore', { file: { gayzBackup: 1, data: { bans: 'nope' } } })).rejects.toMatchObject({ status: 400 })
  await expect(run('restore', { file: { hello: 1 } })).rejects.toMatchObject({ status: 400 })
  // History: every change has a line (Restore keeps it); reads add none.
  const h = (await adminState(db, null)).history.map((e) => e.text)
  expect(h.some((t) => /^Restored the backup from /.test(t))).toBe(true)
  expect(h).toEqual(expect.arrayContaining(['Switched off: Online servers, Chat', 'Every feature switched on', 'Maintenance ON: "Fixing bstuff/b"', 'Maintenance OFF', 'Banner shown: "Hi"', 'Downloaded a backup']))
  expect(h.filter((t) => t.startsWith('Switched') || t.startsWith('Every')).length).toBe(2)
})

// Going Public (2026-11-26): the owner's launch checklist and launch day.
test('admin going public: checklist, launch day, old backups keep it', async () => {
  const db = fakeServerDb()
  const run = (action, body = {}) => ADMIN_ACTIONS[action](db, { action, ...body }, null)
  // Nothing saved: the ready-made list, not public yet.
  let s = await run('launch')
  expect(s.publicAt).toBe(0)
  expect(s.items.length).toBeGreaterThan(10)
  expect(s.items.every((i) => i.done === false)).toBe(true)
  // Save: ticks, own items, cleaned text; junk and repeats dropped.
  const items = [{ ...s.items[0], done: true }, { id: 'o1', group: 'own', text: 'Make a <b>trailer</b>', done: false }, { id: 'o1', text: 'again' }, { id: 'x', text: '   ' }, 'junk', { id: 'o2', group: 'weird', text: 'x'.repeat(500) }]
  await run('launchSave', { items })
  s = await run('launch')
  expect(s.items.map((i) => i.id)).toEqual([items[0].id, 'o1', 'o2'])
  expect(s.items[0].done).toBe(true)
  expect(s.items[1].text).toBe('Make a btrailer/b')
  expect(s.items[2]).toMatchObject({ group: 'own' })
  expect(s.items[2].text.length).toBe(120)
  await expect(run('launchSave', { items: 'nope' })).rejects.toMatchObject({ status: 400 })
  // Launch day: set, then undone; a bad value is refused.
  await expect(run('launchPublic', { on: 'yes' })).rejects.toMatchObject({ status: 400 })
  const before = Date.now()
  await run('launchPublic', { on: true })
  expect((await run('launch')).publicAt).toBeGreaterThanOrEqual(before)
  // A backup from before Going Public existed leaves the list alone.
  const file = await run('backup')
  delete file.data.launch
  await run('restore', { file })
  expect((await run('launch')).items.length).toBe(3)
  await run('launchPublic', { on: false })
  expect((await run('launch')).publicAt).toBe(0)
  const h = (await adminState(db, null)).history.map((e) => e.text)
  expect(h).toEqual(expect.arrayContaining(['Going Public: marked the game as public', 'Going Public: launch day undone']))
})

// Paused chips, a switched-off action and the maintenance screen on the
// real page (src/game/LiveConfig.js), with a fake /api/live.
test('live config: paused features and maintenance screen', async ({ page }) => {
  await page.addInitScript(() => {
    window.__liveCfg = { banner: null, events: {}, hidden: { maps: [], builds: [] }, ban: null, off: ['market', 'chat'], maintenance: null }
    window.__liveConfigForTests = async () => window.__liveCfg
  })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g.__liveAsk()
    const b = document.getElementById('live-banner')
    const chips = [...b.querySelectorAll('.live-banner-chip.paused')].map((c) => c.textContent)
    const off = { market: g.__liveSwitchedOff('market'), shop: g.__liveSwitchedOff('online', { quiet: true }) }
    await new Promise((res) => setTimeout(res, 400))
    const toast = g.loreToast.textContent
    window.__liveCfg = { ...window.__liveCfg, off: [], maintenance: { text: 'Back at 5pm', at: 1 } }
    await g.__liveAsk()
    const m = document.getElementById('maintenance-screen')
    const shown = { visible: !!m && !m.hidden && getComputedStyle(m).display !== 'none', text: m?.querySelector('.maintenance-text').textContent, pausedLeft: b.querySelectorAll('.live-banner-chip.paused').length, offNow: g.__liveSwitchedOff('market') }
    window.__liveCfg = { ...window.__liveCfg, maintenance: null }
    await g.__liveAsk()
    return { chips, off, toast, shown, gone: m.hidden }
  })
  expect(r.chips).toEqual(['Chat', 'Market'])
  expect(r.off).toEqual({ market: true, shop: false })
  expect(r.toast).toContain('Market is paused')
  expect(r.shown).toEqual({ visible: true, text: 'Back at 5pm', pausedLeft: 0, offNow: false })
  expect(r.gone).toBe(true)
})

// The Console's Players batch: lookup card, warnings, chat mute (server
// bubbles + Firestore chatMutes), private notes (api/_lib/admin.js), on an
// in-memory database with a fake Firestore.
test('admin players: lookup, warnings, chat mute and notes', async () => {
  const db = fakeServerDb()
  const t0 = 9_000_000
  const muted = {}
  const fs = {
    accountsByPid: async (pid) => (pid === 'BAD123' ? [{ uid: 'uidBad', nickname: 'Rude', playerId: 'BAD123', bestNight: 7, lastActiveAt: t0 }] : []),
    accountsByName: async (name) => (name === 'Rude' ? [{ uid: 'uidBad', nickname: 'Rude', playerId: 'BAD123' }] : []),
    setChatMute: async (uid, until) => { muted[uid] = until },
    clearChatMute: async (uid) => { delete muted[uid] },
  }
  const run = (action, body = {}) => ADMIN_ACTIONS[action](db, { action, ...body }, fs)
  await reportPlayer(db, { target: 'BAD123', targetName: 'Rude', by: 'ME0001', byName: 'Me', text: 'mean' }, t0)
  // Lookup by name (part of it), by #Player ID, and a name shared by two.
  let r = await run('lookup', { query: 'rud' })
  expect(r.card).toMatchObject({ pid: 'BAD123', nicks: ['Rude'], accounts: [expect.objectContaining({ uid: 'uidBad', bestNight: 7 })] })
  expect(r.card.reportsAgainst.length).toBe(1)
  expect((await run('lookup', { query: '#ME0001' })).card.reportsBy.length).toBe(1)
  await reportPlayer(db, { target: 'RUD999', targetName: 'Rudolf', by: 'ME0001' }, t0 + 1)
  r = await run('lookup', { query: 'Rud' })
  expect(r.matches.map((m) => m.pid).sort()).toEqual(['BAD123', 'RUD999'])
  expect((await run('lookup', { query: 'NEW777' })).card).toMatchObject({ pid: 'NEW777', warnings: [], mute: null })

  // Warnings: the player gets unseen ones; OK marks it seen.
  await run('warn', { pid: 'BAD123', text: 'Please be <nice>', nick: 'Rude' })
  let cfg = await publicConfig(db, { pid: 'BAD123' })
  expect(cfg.warnings).toEqual([expect.objectContaining({ text: 'Please be nice' })])
  expect((await publicConfig(db, { pid: 'ME0001' })).warnings).toEqual([])
  await seenWarning(db, { pid: 'BAD123', id: cfg.warnings[0].id })
  expect((await publicConfig(db, { pid: 'BAD123' })).warnings).toEqual([])
  const card = (await run('card', { pid: 'BAD123' }))
  expect(card.warnings[0].seen).toBeGreaterThan(0)
  await run('deleteWarning', { pid: 'BAD123', id: card.warnings[0].id })
  expect((await run('card', { pid: 'BAD123' })).warnings).toEqual([])
  await expect(run('warn', { pid: 'BAD123', text: '  ' })).rejects.toMatchObject({ status: 400 })

  // Chat mute: Firestore doc for the signed-in account, the player's page
  // knows, and server chat bubbles go out empty.
  const host = await createServer(db, { nickname: 'Host', pid: 'HOST01' }, t0)
  const bad = await joinServer(db, { serverId: host.serverId, nickname: 'Rude', pid: 'BAD123' }, t0 + 10)
  const res = await run('mute', { pid: 'BAD123', minutes: 1440, reason: 'spam', nick: 'Rude' })
  expect(res).toMatchObject({ ok: true, accounts: 1 })
  expect(muted.uidBad).toBeGreaterThan(Date.now())
  expect((await publicConfig(db, { pid: 'BAD123' })).mute).toMatchObject({ reason: 'spam' })
  expect((await adminState(db, null)).mutes).toEqual([expect.objectContaining({ pid: 'BAD123', nick: 'Rude', accounts: 1 })])
  const now = t0 + 20
  await syncServer(db, { ...bad, state: {}, say: { n: 1, text: 'spam spam' } }, now)
  await syncServer(db, { ...host, state: {}, say: { n: 1, text: 'hello' } }, now)
  const seen = await syncServer(db, { ...host, state: {} }, now + 50)
  expect(seen.players[bad.playerId].say).toBeUndefined()
  expect((await syncServer(db, { ...bad, state: {} }, now + 50)).players[host.playerId].say.text).toBe('hello')
  await expect(run('mute', { pid: 'BAD123', minutes: 5 })).rejects.toMatchObject({ status: 400 })
  // Backup -> unmute -> restore puts the Firestore mute back too.
  const file = await run('backup')
  await run('unmute', { pid: 'BAD123' })
  expect(muted.uidBad).toBeUndefined()
  expect((await publicConfig(db, { pid: 'BAD123' })).mute).toBe(null)
  await run('restore', { file: JSON.parse(JSON.stringify(file)) })
  expect(muted.uidBad).toBeGreaterThan(Date.now())
  await run('unmute', { pid: 'BAD123' })

  // Notes: Console only (never in what players get), line breaks kept.
  await run('note', { pid: 'BAD123', text: 'Warned twice.\nNext time: 1 day ban' })
  expect((await run('card', { pid: 'BAD123' })).note.text).toBe('Warned twice.\nNext time: 1 day ban')
  expect(JSON.stringify(await publicConfig(db, { pid: 'BAD123' }))).not.toContain('Warned twice')
  await run('note', { pid: 'BAD123', text: '' })
  expect((await run('card', { pid: 'BAD123' })).note).toBe(null)

  // History lines (the note's text stays private).
  const h = (await adminState(db, null)).history.map((e) => e.text)
  expect(h).toEqual(expect.arrayContaining(['Warned Rude #BAD123: "Please be nice"', 'Chat-muted Rude #BAD123 for 1 day ("spam")', 'Unmuted #BAD123', 'Edited the notes on #BAD123', 'Deleted the notes on #BAD123']))
  expect(h.join(' ')).not.toContain('Next time')
})

// A warning popup and a chat mute on the real page (LiveConfig.js +
// ChatUI.js), with a fake /api/live.
test('live config: warning popup and chat mute', async ({ page }) => {
  await page.addInitScript(() => {
    window.__seen = []
    window.__liveCfg = { banner: null, events: {}, hidden: { maps: [], builds: [] }, ban: null, off: [], maintenance: null, mute: { until: 0, reason: 'x' }, warnings: [{ id: 'w1', text: 'Be kind in chat', at: 1 }, { id: 'w2', text: 'Second one', at: 2 }] }
    window.__liveConfigForTests = async (body) => {
      if (body.action === 'seenWarning') {
        window.__seen.push(body.id)
        return { ok: true }
      }
      return window.__liveCfg
    }
  })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g.__liveAsk()
    const w = document.getElementById('warning-screen')
    const first = { shown: !!w && !w.hidden, text: w?.querySelector('.maintenance-text').textContent, ok: w?.querySelector('.warning-ok').textContent }
    w.querySelector('.warning-ok').click()
    const second = { shown: !w.hidden, text: w.querySelector('.maintenance-text').textContent }
    w.querySelector('.warning-ok').click()
    await new Promise((res) => setTimeout(res, 50))
    // Muted: the message isn't sent and the text says why.
    g._cloudUid = 'fakeUid'
    g._chatChannel = 'global'
    g.chatInput.value = 'hello'
    g.chatInputRow.dispatchEvent(new Event('submit', { cancelable: true }))
    await new Promise((res) => setTimeout(res, 50))
    const chat = { kept: g.chatInput.value, toast: g.loreToast.textContent }
    return { first, second, gone: w.hidden, seen: window.__seen, stored: JSON.parse(localStorage.getItem('gayz-warnings-seen')), chat }
  })
  expect(r.first).toEqual({ shown: true, text: 'Be kind in chat', ok: 'OK, got it' })
  expect(r.second).toEqual({ shown: true, text: 'Second one' })
  expect(r.gone).toBe(true)
  expect(r.seen).toEqual(['w1', 'w2'])
  expect(r.stored).toEqual(['w1', 'w2'])
  expect(r.chat).toEqual({ kept: 'hello', toast: 'The Tazbot.io team muted your chat.' })
})

// The Console's Live events batch: calendar, Market sale, staff message,
// surprise gift and Map of the Week (api/_lib/admin.js), in memory.
test('admin live events: calendar, sale, staff message, gift, map pin', async () => {
  const db = fakeServerDb()
  const H = 3600000
  const t0 = Date.now()
  const chat = []
  const fs = { postStaffChat: async (uid, nick, text) => chat.push({ uid, nick, text }), galleryMaps: async () => [{ id: 'p1', mapCode: 'ABC123', title: 'Big', by: 'Zed', likes: 3 }, { id: 'p2', mapCode: 'bad', title: 'x' }] }
  const A = ADMIN_ACTIONS
  // Calendar: Double Coins from +1h to +3h, a 20% sale now, Halloween now.
  await A.scheduleAdd(db, { what: 'doubleCoins', start: t0 + H, end: t0 + 3 * H }, fs)
  await A.scheduleAdd(db, { what: 'sale', pct: 20, start: t0 - H, end: t0 + H }, fs)
  await A.scheduleAdd(db, { what: 'halloween', start: t0 - H, end: t0 + 2 * H }, fs)
  await expect(A.scheduleAdd(db, { what: 'sale', pct: 15, start: t0, end: t0 + H }, fs)).rejects.toThrow()
  await expect(A.scheduleAdd(db, { what: 'doubleXp', start: t0 - 2 * H, end: t0 - H }, fs)).rejects.toThrow()
  let pub = await publicConfig(db, {}, t0)
  expect(pub.events.doubleCoins).toBe(false)
  expect(pub.events.holiday).toBe('halloween')
  expect(pub.ends.holiday).toBe(t0 + 2 * H)
  expect(pub.sale).toEqual({ pct: 20, until: t0 + H })
  pub = await publicConfig(db, {}, t0 + 2 * H)
  expect(pub.events.doubleCoins).toBe(true)
  expect(pub.ends.doubleCoins).toBe(t0 + 3 * H)
  expect(pub.sale).toBe(null)
  // A switch that's on has no end; the calendar can't turn it off.
  await A.events(db, { events: { doubleCoins: true } }, fs)
  pub = await publicConfig(db, {}, t0 + 4 * H)
  expect(pub.events.doubleCoins).toBe(true)
  expect(pub.ends.doubleCoins).toBeUndefined()
  // Manual sale beats a smaller calendar one; 0 stops it.
  await A.sale(db, { pct: 50, minutes: 60 }, fs)
  pub = await publicConfig(db, {})
  expect(pub.sale.pct).toBe(50)
  await A.sale(db, { pct: 0 }, fs)
  // Admin state lists the calendar with live/soon.
  let st = await adminState(db, null, t0 + 30 * 60000)
  expect(st.schedule.map((e) => `${e.what}:${e.state}`)).toEqual(['sale:live', 'halloween:live', 'doubleCoins:soon'])
  await A.scheduleRemove(db, { id: st.schedule[0].id }, fs)
  st = await adminState(db, null, t0 + 30 * 60000)
  expect(st.schedule.length).toBe(2)
  // Staff message: chat + popup, cleaned.
  await A.staffMessage(db, { text: 'Hi <b>all</b>' }, fs)
  expect(chat).toEqual([{ uid: 'gayzTeam', nick: 'Tazbot.io Team', text: 'Hi ball/b' }])
  pub = await publicConfig(db, {})
  expect(pub.staffMsg.text).toBe('Hi ball/b')
  expect((await publicConfig(db, {}, Date.now() + 31 * 60000)).staffMsg).toBe(null)
  // Gift: limits, then ends.
  await expect(A.gift(db, { coins: 0, gems: 0, minutes: 15 }, fs)).rejects.toThrow()
  await expect(A.gift(db, { coins: 10, minutes: 7 }, fs)).rejects.toThrow()
  await A.gift(db, { coins: 500, gems: 5, minutes: 15, text: 'Thanks!' }, fs)
  pub = await publicConfig(db, {})
  expect(pub.gift).toMatchObject({ coins: 500, gems: 5, text: 'Thanks!' })
  expect((await publicConfig(db, {}, Date.now() + 16 * 60000)).gift).toBe(null)
  await A.gift(db, { cancel: true }, fs)
  expect((await publicConfig(db, {})).gift).toBe(null)
  // Map of the Week.
  expect((await A.mapPosts(db, {}, fs)).list.map((p) => p.mapCode)).toEqual(['ABC123'])
  await expect(A.mapWeek(db, { code: 'no!' }, fs)).rejects.toThrow()
  await A.mapWeek(db, { code: 'abc123', title: 'Big', by: 'Zed' }, fs)
  expect((await publicConfig(db, {})).mapWeek).toEqual({ code: 'ABC123', title: 'Big', by: 'Zed' })
  await A.mapWeek(db, { code: '' }, fs)
  expect((await publicConfig(db, {})).mapWeek).toBe(null)
  // Every change made a history line.
  st = await adminState(db, null)
  const lines = st.history.map((h) => h.text).join('\n')
  for (const s of ['Planned Double Coins', 'Market sale ON: 50% off', 'Staff message', 'Surprise gift: 500 coins + 5 gems', 'Map of the Week set to ABC123', 'Map of the Week back to automatic']) expect(lines).toContain(s)
})

test('live config: sale, staff message, gift, ended event, map pin', async ({ page }) => {
  await page.addInitScript(() => {
    window.__liveCfg = { banner: null, events: { doubleCoins: true, doubleXp: true }, ends: { doubleXp: Date.now() - 1000 }, sale: { pct: 20, until: 0 }, staffMsg: { id: 's1', text: 'Server restart in 5 min' }, gift: null, mapWeek: { code: 'ABC123', title: 'Pinned map', by: 'Zed' }, hidden: { maps: [], builds: [] }, ban: null, off: [], maintenance: null, mute: null, warnings: [] }
    window.__liveConfigForTests = async () => window.__liveCfg
  })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    // The gift only shows up now: the game's own first ask (a few seconds
    // after load) can land any time on slow CI, and would hand the gift out
    // before this baseline was taken.
    const before = { coins: g.coins, gems: g.gems }
    window.__liveCfg = { ...window.__liveCfg, gift: { id: 'g1', coins: 250, gems: 3, text: '', until: Date.now() + 600000 } }
    await g.__liveAsk()
    const toast = g.loreToast.textContent
    const got = { coins: g.coins - before.coins, gems: g.gems - before.gems }
    // Asking again doesn't give the gift twice.
    window.__liveCfg = { ...window.__liveCfg, banner: { text: 'x', id: 2 } }
    await g.__liveAsk()
    const again = { coins: g.coins - before.coins }
    const chips = [...document.querySelectorAll('#live-banner .live-banner-chip')].map((c) => c.textContent)
    // Market card: sale price with the old one struck through.
    g._marketListings = [{ id: 'L1', skinId: 'lilac', price: 1000, sellerName: 'Bob', sellerUid: 'other' }]
    g._renderShopMarket()
    const card = g.shopMarketGrid.querySelector('[data-market-listing="L1"]')
    const market = { sale: card?.classList.contains('on-sale'), was: card?.querySelector('.market-card-was')?.textContent || '', price: card?.querySelector('.inv-skin-card-price')?.textContent || '' }
    const LC = await import('/src/game/LiveConfig.js').catch(() => null)
    const HE = await import('/src/game/HomeExtras.js').catch(() => null)
    const ChatUI = await import('/src/game/ChatUI.js').catch(() => null)
    return {
      market,
      toast,
      got,
      again,
      chips,
      price: LC ? LC.salePrice(1000) : null,
      pin: HE ? HE.pickMapOfWeek([{ mapCode: 'ZZZ999', likes: 9, createdAt: Date.now() }], Date.now(), LC.mapWeekPin()) : null,
      staffRow: ChatUI ? ChatUI.renderChatMessageRow(g, { uid: 'gayzTeam', nickname: 'Tazbot.io Team', text: '<hi>' }, false, false) : null,
      seen: JSON.parse(localStorage.getItem('gayz-staff-seen')),
      gifts: JSON.parse(localStorage.getItem('gayz-gifts-got')),
    }
  })
  expect(r.market.sale).toBe(true)
  expect(r.market.was).toContain('1,000')
  expect(r.market.price).toContain('800')
  expect(r.got).toEqual({ coins: 250, gems: 3 })
  expect(r.again).toEqual({ coins: 250 })
  expect(r.toast).toBe('Surprise gift from the Tazbot.io Team: 250 coins + 3 gems!')
  expect(r.chips).toEqual(['Double Coins', 'Market sale -20%'])
  expect(r.seen).toEqual(['s1'])
  expect(r.gifts).toEqual(['g1'])
  if (r.price !== null) {
    expect(r.price).toBe(800)
    expect(r.pin).toMatchObject({ code: 'ABC123', title: 'Pinned map', by: 'Zed', image: '' })
    expect(r.staffRow).toContain('chat-staff-row')
    expect(r.staffRow).toContain('&lt;hi&gt;')
  }
})

test('admin gift codes and daily challenge editor', async () => {
  const db = fakeServerDb()
  const A = ADMIN_ACTIONS
  const t0 = Date.now()
  // Gift codes: coins + skins, 2 uses, 3 days.
  await expect(A.codeAdd(db, { code: 'X', coins: 10 })).rejects.toThrow()
  await expect(A.codeAdd(db, { code: 'NOTHING1' })).rejects.toThrow()
  await expect(A.codeAdd(db, { code: 'BADSKIN1', skins: ['nope'] })).rejects.toThrow()
  const made = await A.codeAdd(db, { code: 'spooky-24', coins: 1000, skins: ['lilac', 'gaygarx'], max: 2, days: 3, note: 'Halloween' })
  expect(made.code).toBe('SPOOKY24')
  await expect(A.codeAdd(db, { code: 'SPOOKY24', coins: 5 })).rejects.toThrow()
  const random = await A.codeAdd(db, { coins: 50 })
  expect(random.code).toMatch(/^[A-Z0-9]{8}$/)
  expect(await redeemCode(db, { pid: 'player1', code: 'spooky 24' }, t0)).toEqual({ ok: true, code: 'SPOOKY24', coins: 1000, skins: ['lilac', 'gaygarx'] })
  expect(await redeemCode(db, { pid: 'player1', code: 'SPOOKY24' }, t0)).toEqual({ error: 'already' })
  expect((await redeemCode(db, { pid: 'player2', code: 'SPOOKY24' }, t0)).ok).toBe(true)
  expect(await redeemCode(db, { pid: 'player3', code: 'SPOOKY24' }, t0)).toEqual({ error: 'used-up' })
  // No limit, but ended after its days.
  await A.codeAdd(db, { code: 'SHORT1', coins: 5, days: 1 })
  expect(await redeemCode(db, { pid: 'player3', code: 'SHORT1' }, t0 + 2 * 86400000)).toEqual({ error: 'ended' })
  // Guessing: a few wrong codes, then locked for an hour (even a right one).
  for (let i = 0; i < CODE_TRIES_PER_HOUR; i++) expect(await redeemCode(db, { pid: 'guesser', code: `WRONG${i}` }, t0)).toEqual({ error: 'unknown' })
  expect(await redeemCode(db, { pid: 'guesser', code: random.code }, t0)).toEqual({ error: 'too-many-tries' })
  expect((await redeemCode(db, { pid: 'guesser', code: random.code }, t0 + 3600001)).ok).toBe(true)
  let st = await adminState(db, null, t0)
  const spooky = st.codes.find((c) => c.code === 'SPOOKY24')
  expect(spooky).toMatchObject({ uses: 2, max: 2, state: 'used up', note: 'Halloween' })
  expect(st.skins.find((k) => k.id === 'lilac')).toBeTruthy()
  await A.codeRemove(db, { code: 'SPOOKY24' })
  expect(await redeemCode(db, { pid: 'player9', code: 'SPOOKY24' }, t0)).toEqual({ error: 'unknown' })
  // Daily Challenge: next 14 days with the automatic pick; edit one.
  st = await adminState(db, null, t0)
  expect(st.daily.length).toBe(14)
  expect(st.dailyTypes.map((d) => d.type)).toContain('melee')
  const day = st.daily[1].day
  await expect(A.dailySet(db, { day, type: 'nope', target: 5 })).rejects.toThrow()
  await expect(A.dailySet(db, { day: '2020-01-01', type: 'melee', target: 5 })).rejects.toThrow()
  await A.dailySet(db, { day, type: 'melee', target: 33, coins: 2000, xp: 300 })
  expect((await publicConfig(db, {})).daily).toEqual({ [day]: { type: 'melee', target: 33, coins: 2000, xp: 300 } })
  st = await adminState(db, null, t0)
  expect(st.daily[1].edit).toEqual({ type: 'melee', target: 33, coins: 2000, xp: 300 })
  await A.dailyRemove(db, { day })
  expect((await publicConfig(db, {})).daily).toEqual({})
  // History lines; a backup holds the codes.
  st = await adminState(db, null)
  const lines = st.history.map((h) => h.text).join('\n')
  for (const s of ['Gift code made: SPOOKY24', 'Gift code deleted: SPOOKY24', `Daily Challenge for ${day} set: melee x33`, `Daily Challenge for ${day} back to automatic`]) expect(lines).toContain(s)
  expect(Object.keys((await A.backup(db, {})).data)).toContain('giftCodes')
})

test('redeem box and an edited daily challenge', async ({ page }) => {
  await page.addInitScript(() => {
    const p = (n) => String(n).padStart(2, '0')
    const d = new Date()
    const today = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
    window.__liveCfg = { banner: null, events: {}, ends: {}, sale: null, staffMsg: null, gift: null, mapWeek: null, daily: { [today]: { type: 'melee', target: 7, coins: 999, xp: 55 } }, hidden: { maps: [], builds: [] }, ban: null, off: [], maintenance: null, mute: null, warnings: [] }
    window.__redeems = []
    window.__liveConfigForTests = async (body) => {
      if (body.action !== 'redeem') return window.__liveCfg
      window.__redeems.push(body)
      return body.code === 'GOOD1' ? { ok: true, code: 'GOOD1', coins: 300, skins: ['lilac'] } : { error: 'already' }
    }
  })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g.__liveAsk()
    const c = g.dailyChallenge.current()
    const before = { coins: g.coins, lilac: Number(g.charSkins.lilac) || 0 }
    const input = document.getElementById('redeem-code-input')
    const btn = document.getElementById('redeem-code-btn')
    input.value = 'good-1'
    btn.click()
    for (let i = 0; i < 50 && !window.__redeems.length; i++) await new Promise((res) => setTimeout(res, 20))
    await new Promise((res) => setTimeout(res, 50))
    const toast1 = g.loreToast.textContent
    const after = { coins: g.coins - before.coins, lilac: (Number(g.charSkins.lilac) || 0) - before.lilac, input: input.value }
    input.value = 'used'
    btn.click()
    for (let i = 0; i < 50 && window.__redeems.length < 2; i++) await new Promise((res) => setTimeout(res, 20))
    await new Promise((res) => setTimeout(res, 50))
    return { daily: { type: c.template.type, target: c.target, coins: c.coins, xp: c.xp }, after, toast1, toast2: g.loreToast.textContent, sent: window.__redeems.map((b) => b.code), label: document.getElementById('redeem-code-label').textContent }
  })
  expect(r.daily).toEqual({ type: 'melee', target: 7, coins: 999, xp: 55 })
  expect(r.sent).toEqual(['GOOD1', 'USED'])
  expect(r.after).toEqual({ coins: 300, lilac: 1, input: '' })
  expect(r.toast1).toBe('Code redeemed: 300 coins + 1 skin(s) (see Inventory)!')
  expect(r.toast2).toBe('You already used that code.')
  expect(r.label).toBe('Redeem a Code')
})

test('play stats: only known counts are kept, the owner report adds days', async () => {
  const db = fakeServerDb()
  const t0 = Date.parse('2026-11-13T15:00:00Z')
  await expect(recordStats(db, { who: 'x', hits: [['sum', 'visits']] }, t0)).rejects.toThrow()
  await expect(recordStats(db, { who: 'g', hits: [] }, t0)).rejects.toThrow()
  await expect(recordStats(db, { who: 'g', hits: Array(41).fill(['sum', 'visits']) }, t0)).rejects.toThrow()
  await recordStats(db, { who: 'g', hits: [['sum', 'visits'], ['sum', 'visits'], ['sum', 'players'], ['hour', '15'], ['device', 'phone'], ['lang', 'es'], ['mode', 'classic'], ['map', 'city'], ['skin', 'alisa'], ['weapon', 'rifle'], ['weapon', 'rifle'], ['quit', 'w3'], ['back', 'd2-6'], ['back', 'd99'], ['days', '3-6'], ['since', 'd7'], ['since', 'd9'], ['backdev', 'phone-back'], ['load', 'phone-s2-4'], ['load', 'phone-s99'], ['fps', 'phone-potato-f20-29'], ['fps', 'phone-potato-f20-29'], ['fps', 'phone-moon-f60up'], ['death', '3-7'], ['death', '3-7'], ['death', 'out'], ['death', '16-0'], ['death', '-1-2'], ['funnel', 'home'], ['funnel', 'home'], ['funnel', 'wave9'], ['mode', 'hackerMode'], ['lang', '../x'], ['nope', 'x'], 'junk'] }, t0)
  // Coin Flow hits carry an amount; one group adds at most 100,000 a message.
  await recordStats(db, { who: 'g', hits: [['bankIn', 'quests', 250], ['bankIn', 'quests', 50], ['bankIn', 'gifts', 999999], ['campOut', 'items', -5], ['campOut', 'items'], ['bankOut', 'nope', 10]] }, t0)
  await recordStats(db, { who: 's', hits: [['sum', 'visits'], ['mode', 'classic']] }, t0)
  await recordStats(db, { who: 'g', hits: [['sum', 'visits']] }, t0 - 86400000)
  const g = db.root.stats['2026-11-13'].g
  // "visits" counts once per message; guns can add up within one.
  expect(g).toEqual({ sum: { visits: 1, players: 1 }, hour: { 15: 1 }, device: { phone: 1 }, lang: { es: 1 }, mode: { classic: 1 }, map: { city: 1 }, skin: { alisa: 1 }, weapon: { rifle: 2 }, quit: { w3: 1 }, back: { 'd2-6': 1 }, days: { '3-6': 1 }, since: { d7: 1 }, backdev: { 'phone-back': 1 }, load: { 'phone-s2-4': 1 }, fps: { 'phone-potato-f20-29': 2 }, death: { '3-7': 2, out: 1 }, funnel: { home: 1 }, bankIn: { quests: 300, gifts: 100000 } })
  expect(db.root.stats['2026-11-13'].s).toEqual({ sum: { visits: 1 }, mode: { classic: 1 } })
  const rep = await ADMIN_ACTIONS.stats(db, { days: 7 })
  expect(rep.days.length).toBe(7)
  // Death Heatmap (2026-11-27): squares of the city map, and its top view.
  const { deathCell } = await import('../src/game/DeathCells.js')
  expect([deathCell(-64, -64), deathCell(63.9, 63.9), deathCell(0, 0), deathCell(64, 0), deathCell(0, -70), deathCell(NaN, 0)]).toEqual(['0-0', '15-15', '8-8', 'out', 'out', null])
  const view = await ADMIN_ACTIONS.cityView(db, {})
  expect(view.rows.length).toBe(128)
  expect(view.rows.every((r) => r.length === 128 && /^[.wrgs1-4]+$/.test(r))).toBe(true)
  expect(view.rows.join('')).toMatch(/r/)
  expect(rep.days[6].day).toBe(new Date().toISOString().slice(0, 10))
  const r2 = await (await import('../api/_lib/playStats.js')).statsReport(db, { days: 7 }, t0)
  expect(r2.days.map((d) => d.day)).toEqual(['2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13'])
  expect(r2.days[5].g.sum.visits).toBe(1)
  expect(r2.days[6].s.sum.visits).toBe(1)
  expect(r2.cats.mode).toContain('classic')
})

test('play stats: quit funnel counts each first step once, new devices only', async ({ page }) => {
  await page.addInitScript(() => {
    window.__statsSent = []
    window.__playStatsForTests = (body) => window.__statsSent.push(body)
    try { for (const k of ['gayz-stats-day', 'gayz-stats-days', 'gayz-stats-first', 'gayz-funnel']) localStorage.removeItem(k) } catch { /* fresh page */ }
  })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(() => {
    const g = window.__game
    const run = () => g._playStats.countRun({ cfg: { mode: 'classic' }, bm: { activeSlot: 'map3' }, net: null })
    const steps = () => { g.__statsFlush(); return window.__statsSent.splice(0).flatMap((b) => b.hits).filter((h) => h[0] === 'funnel').map((h) => h[1]) }
    g.__statsFunnelReset()
    window.__statsSent.length = 0
    // A game started before the first hello waits for it.
    run()
    const early = steps()
    g.__statsHello()
    const first = steps()
    g._playStats.funnelStep('kill')
    g._playStats.funnelStep('kill')
    g._playStats.funnelStep('death')
    g._playStats.funnelStep('wave3')
    g._playStats.funnelStep('nope')
    run()
    run()
    const play = steps()
    // Next page load, later day: came back.
    g.__statsFunnelReset()
    localStorage.setItem('gayz-stats-day', new Date(Date.now() - 86400000).toISOString().slice(0, 10))
    g.__statsHello()
    const back = steps()
    const saved = JSON.parse(localStorage.getItem('gayz-funnel'))
    // A device that played before (no funnel) never counts.
    localStorage.removeItem('gayz-funnel')
    localStorage.setItem('gayz-stats-day', new Date(Date.now() - 86400000).toISOString().slice(0, 10))
    g.__statsFunnelReset()
    run()
    g.__statsHello()
    g._playStats.funnelStep('kill')
    const old = steps()
    return { early, first, play, back, saved: saved.done, old }
  })
  expect(r.early).toEqual([])
  expect(r.first).toEqual(['home', 'run'])
  expect(r.play).toEqual(['kill', 'death', 'wave3', 'run2'])
  expect(r.back).toEqual(['day2'])
  expect(r.saved).toEqual(['home', 'run', 'kill', 'death', 'wave3', 'run2', 'day2'])
  expect(r.old).toEqual([])
})

test('play stats: coin flow adds up coins per group and sends totals', async ({ page }) => {
  await page.addInitScript(() => {
    window.__statsSent = []
    window.__playStatsForTests = (body) => window.__statsSent.push(body)
  })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(() => {
    const g = window.__game
    g.__statsFlush()
    window.__statsSent.length = 0
    const c = g._playStats.countCoins
    c('bankIn', 'quests', 100)
    c('bankIn', 'quests', 50)
    c('bankOut', 'pets', 300)
    c('campIn', 'mystery', 7)
    c('campOut', 'items', 0)
    c('nope', 'x', 5)
    c('campIn', 'waves', 20)
    c('campIn', 'other', 10)
    g.__statsFlush()
    const hits = window.__statsSent.splice(0).flatMap((b) => b.hits)
    // Totals are sent once: nothing left for the next send.
    g.__statsFlush()
    return { hits, again: window.__statsSent.length }
  })
  expect(r.hits).toEqual([['bankIn', 'quests', 150], ['bankOut', 'pets', 300], ['campIn', 'other', 17], ['campIn', 'waves', 20]])
  expect(r.again).toBe(0)
})

test('play stats: the page counts a visit once a day and respects the setting', async ({ page }) => {
  await page.addInitScript(() => {
    window.__statsSent = []
    window.__playStatsForTests = (body) => window.__statsSent.push(body)
    try { for (const k of ['gayz-stats-day', 'gayz-stats-days', 'gayz-stats-first', 'gayz-funnel']) localStorage.removeItem(k) } catch { /* fresh page */ }
  })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(() => {
    const g = window.__game
    const early = window.__statsSent.splice(0)
    g.__statsHello()
    const first = window.__statsSent.splice(0)
    g.__statsHello()
    const second = window.__statsSent.splice(0)
    g._playStats.countWeapon('rifle')
    g.__statsFlush()
    const gun = window.__statsSent.splice(0)
    g._playStats.countRun({ cfg: { mode: 'bossHunt' }, bm: { activeSlot: 'map3' }, net: null })
    g._playStats.countRun({ cfg: { mode: 'infection' }, bm: { activeSlot: 'map3' }, net: {} })
    g.__statsFlush()
    const runs = window.__statsSent.splice(0)
    g.settings.shareTelemetry = false
    g.__statsHello()
    g._playStats.countWeapon('rifle')
    g.__statsFlush()
    const off = window.__statsSent.splice(0)
    g.settings.shareTelemetry = true
    // Coming back: this device's last counted day decides the bucket.
    const ago = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
    const hitOf = (hits, cat) => hits.find((h) => h[0] === cat)?.[1]
    const backs = [1, 3, 10, 45].map((n) => {
      localStorage.setItem('gayz-stats-day', ago(n))
      g.__statsHello()
      return hitOf(window.__statsSent.splice(0)[0].hits, 'back')
    })
    // First played 7 days ago: "since d7", and the days-played count goes up.
    localStorage.setItem('gayz-stats-first', ago(7))
    localStorage.setItem('gayz-stats-day', ago(2))
    g.__statsHello()
    const later = window.__statsSent.splice(0)[0].hits
    // A device from before first-day counting: no "since", days start at 2.
    localStorage.removeItem('gayz-stats-first')
    localStorage.removeItem('gayz-stats-days')
    localStorage.setItem('gayz-stats-day', ago(3))
    g.__statsHello()
    const oldDev = window.__statsSent.splice(0)[0].hits
    // Game speed: the load wait goes with the first hello only; a game's
    // frame rate is counted once, after the warm-up and enough readings.
    const loads = [...early, ...first, ...second].flatMap((b) => b.hits).filter((h) => h[0] === 'load').length
    g.settings.graphicsLevel = 'balanced'
    g._playStats.countRun({ cfg: { mode: 'classic' }, bm: { activeSlot: 'map3' }, net: null })
    window.__statsSent.length = 0
    const t = performance.now()
    g._playStats.fpsSample(10, t + 1000) // warm-up: skipped
    for (let i = 0; i < 70; i++) g._playStats.fpsSample(i < 40 ? 50 : 10, t + 20000 + i * 500)
    g.__statsFlush()
    const fpsHits = window.__statsSent.splice(0).flatMap((b) => b.hits).filter((h) => h[0] === 'fps')
    g._playStats.countDeath(-60, 5)
    g._playStats.countDeath(200, 0)
    g.__statsFlush()
    const deathHits = window.__statsSent.splice(0).flatMap((b) => b.hits).filter((h) => h[0] === 'death')
    const more = { loads, fpsHits, deathHits, since: hitOf(later, 'since'), days: hitOf(later, 'days'), dev: hitOf(later, 'backdev'), oldSince: hitOf(oldDev, 'since'), oldDays: hitOf(oldDev, 'days'), oldFirst: localStorage.getItem('gayz-stats-first') }
    return { more, first, second, gun, off, runs, backs, place: g.__statsQuitPlace(), day: localStorage.getItem('gayz-stats-day') }
  })
  expect(r.first.length).toBe(1)
  expect(r.first[0].action).toBe('stats')
  expect(r.first[0].who).toBe('g')
  const keys = r.first[0].hits.map((h) => h.join(':'))
  expect(keys).toContain('sum:visits')
  expect(keys).toContain('sum:players')
  expect(keys).toContain('device:computer')
  expect(keys).toContain('lang:en')
  expect(keys).toContain('back:new')
  expect(r.backs).toEqual(['d1', 'd2-6', 'd7-29', 'd30up'])
  expect(keys).toContain('days:1')
  expect(keys).toContain('backdev:computer-new')
  expect(keys.some((k) => k.startsWith('since:'))).toBe(false)
  // 1 (new) + 4 comebacks + this one = 6 days played.
  expect(r.more).toEqual({ loads: 1, fpsHits: [['fps', 'computer-balanced-f45-59']], deathHits: [['death', '0-8'], ['death', 'out']], since: 'd7', days: '3-6', dev: 'computer-back', oldSince: undefined, oldDays: '2', oldFirst: 'old' })
  expect(keys.some((k) => /^hour:\d+$/.test(k))).toBe(true)
  // Same day again: a visit, not another player.
  const keys2 = r.second[0].hits.map((h) => h.join(':'))
  expect(keys2).toContain('sum:visits')
  expect(keys2).not.toContain('sum:players')
  expect(r.gun[0].hits).toEqual([['weapon', 'rifle']])
  expect(r.off).toEqual([])
  expect(r.runs[0].hits).toEqual([['sum', 'runs'], ['mode', 'bossHunt'], ['map', 'city'], ['skin', 'default'], ['funnel', 'run'], ['sum', 'runs'], ['mode', 'infection'], ['map', 'server'], ['skin', 'default'], ['funnel', 'run2']])
  expect(r.place).toBe('home')
  expect(r.day).toBe(new Date().toISOString().slice(0, 10))
  // No Player ID or name goes out.
  expect(JSON.stringify(r.first)).not.toMatch(/pid|nickname|playerId/)
})

// Feedback, polls, error reports and alerts (api/_lib/inbox.js), in memory.
test('inbox: feedback, polls, errors and alerts', async () => {
  const { sendFeedback, votePoll, recordError, inboxState, startPoll, endPoll, deletePoll, setFeedbackDone, deleteFeedback, clearErrors, sendAlert, contentReportAlert, cleanImages, IMAGE_BYTES_MAX, FEEDBACK_PER_HOUR, ALERTS_PER_HOUR, ERROR_SPIKES } = await import('../api/_lib/inbox.js')
  const db = fakeServerDb()
  const t0 = 5_000_000_000
  // Feedback: kinds, a bug's device details, the hourly limit.
  await sendFeedback(db, { pid: 'ME0001', nick: 'Ann', kind: 'bug', text: 'Fell through <the> floor', info: { device: 'phone', browser: 'Safari on iOS', junk: 'x' } }, t0)
  await sendFeedback(db, { pid: 'ME0001', kind: 'idea', text: 'More pets please', info: { device: 'phone' } }, t0 + 1)
  await expect(sendFeedback(db, { pid: 'ME0001', text: 'no' }, t0 + 2)).rejects.toMatchObject({ status: 400 })
  for (let i = 2; i < FEEDBACK_PER_HOUR; i++) await sendFeedback(db, { pid: 'ME0001', text: `msg ${i}` }, t0 + 10 + i)
  await expect(sendFeedback(db, { pid: 'ME0001', text: 'one too many' }, t0 + 100)).rejects.toMatchObject({ status: 429 })
  await sendFeedback(db, { pid: 'ME0001', text: 'an hour later' }, t0 + 60 * 60 * 1000 + 1)
  let s = await inboxState(db, t0 + 60 * 60 * 1000 + 2)
  expect(s.feedback).toHaveLength(FEEDBACK_PER_HOUR + 1)
  const bug = s.feedback.find((f) => f.kind === 'bug')
  expect(bug).toMatchObject({ text: 'Fell through the floor', nick: 'Ann', pid: 'ME0001', info: { device: 'phone', browser: 'Safari on iOS' }, done: false })
  expect(bug.info.junk).toBeUndefined()
  expect(s.feedback.find((f) => f.kind === 'idea').info).toBeNull()
  await setFeedbackDone(db, { id: bug.id })
  await deleteFeedback(db, { id: s.feedback[0].id })
  s = await inboxState(db, t0)
  expect(s.feedback.find((f) => f.id === bug.id).done).toBe(true)
  expect(s.feedback).toHaveLength(FEEDBACK_PER_HOUR)
  expect(s.alertsSetUp).toBe(false)
  // Pictures (2026-11-22): at most 3 real images, each small enough; junk dropped.
  const pic = `data:image/jpeg;base64,${Buffer.from('fakejpeg').toString('base64')}`
  const big = `data:image/png;base64,${Buffer.alloc(IMAGE_BYTES_MAX + 10).toString('base64')}`
  const kept = cleanImages([pic, 'data:text/html;base64,AAAA', big, pic, pic, pic])
  expect(kept.map((f) => f.name)).toEqual(['picture-1.jpg', 'picture-2.jpg', 'picture-3.jpg'].slice(0, kept.length))
  expect(kept).toHaveLength(1) // only the first 3 entries are looked at: pic, junk, too big
  expect(cleanImages('nope')).toEqual([])

  // Polls: shown to players while on, one vote each, results by answer.
  await expect(startPoll(db, { q: 'Best?', options: ['Only one'] }, t0)).rejects.toMatchObject({ status: 400 })
  const { id } = await startPoll(db, { q: 'Next update?', options: ['Pets', 'Cars', ''], hours: 24 }, t0)
  let cfg = await publicConfig(db, {}, t0 + 1)
  expect(cfg.poll).toEqual({ id, q: 'Next update?', options: ['Pets', 'Cars'], until: t0 + 24 * 3600000 })
  expect(await votePoll(db, { pid: 'AAA111', id, choice: 1 }, t0 + 2)).toEqual({ ok: true, already: false })
  expect(await votePoll(db, { pid: 'AAA111', id, choice: 0 }, t0 + 3)).toEqual({ ok: true, already: true })
  await votePoll(db, { pid: 'BBB222', id, choice: 1 }, t0 + 4)
  await expect(votePoll(db, { pid: 'CCC333', id, choice: 5 }, t0 + 5)).rejects.toMatchObject({ status: 400 })
  s = await inboxState(db, t0 + 6)
  expect(s.polls[0]).toMatchObject({ id, q: 'Next update?', live: true, counts: [0, 2] })
  await endPoll(db, t0 + 7)
  expect((await publicConfig(db, {}, t0 + 8)).poll).toBeNull()
  await expect(votePoll(db, { pid: 'DDD444', id, choice: 0 }, t0 + 9)).rejects.toMatchObject({ status: 409 })
  s = await inboxState(db, t0 + 10)
  expect(s.polls[0]).toMatchObject({ live: false, until: t0 + 7, counts: [0, 2] })
  // A poll runs out by itself.
  const p2 = await startPoll(db, { q: 'Again?', options: ['Yes', 'No'], hours: 24 }, t0 + 20)
  expect((await publicConfig(db, {}, t0 + 20 + 24 * 3600000)).poll).toBeNull()
  await deletePoll(db, { id: p2.id })
  await deletePoll(db, { id })
  expect((await inboxState(db, t0)).polls).toEqual([])
  expect(db.root.pollVotes || {}).toEqual({})

  // Errors: one row per kind, counted by device; numbers don't split rows.
  await recordError(db, { msg: 'x is undefined at 123456', where: 'index-abc.js:10', device: 'phone', build: 'index-abc' }, t0)
  await recordError(db, { msg: 'x is undefined at 999999', where: 'index-abc.js:10', device: 'computer' }, t0 + 1)
  await recordError(db, { msg: 'other', where: 'index-abc.js:20' }, t0 + 2)
  await expect(recordError(db, { msg: '' }, t0)).rejects.toMatchObject({ status: 400 })
  s = await inboxState(db, t0 + 3)
  expect(s.errors).toHaveLength(2)
  expect(s.errors.find((e) => e.where === 'index-abc.js:10')).toMatchObject({ msg: 'x is undefined at N', count: 2, phone: 1, computer: 1, build: 'index-abc', first: t0, last: t0 + 1 })
  await clearErrors(db, { key: s.errors[0].key })
  expect((await inboxState(db, t0)).errors).toHaveLength(1)
  await clearErrors(db, {})
  expect((await inboxState(db, t0)).errors).toEqual([])

  // Alerts: nothing without the webhook; with it, never pings anyone, a
  // limit an hour, a spike once, a reported map once an hour.
  const sent = []
  const realFetch = globalThis.fetch
  process.env.DISCORD_ALERT_WEBHOOK = 'https://discord.com/api/webhooks/1/abc'
  globalThis.fetch = async (url, opts) => {
    sent.push(JSON.parse(opts.body))
    return { ok: true }
  }
  try {
    const db2 = fakeServerDb()
    await reportPlayer(db2, { target: 'BAD123', targetName: 'Rude', by: 'ME0001', byName: 'Me', where: 'global', text: '@everyone mean' }, t0)
    expect(sent[0].content).toContain('Rude #BAD123')
    expect(sent[0].allowed_mentions).toEqual({ parse: [] })
    await contentReportAlert(db2, { kind: 'map', code: 'abc234' }, t0)
    await contentReportAlert(db2, { kind: 'map', code: 'ABC234' }, t0 + 1000)
    expect(sent.filter((m) => m.content.includes('ABC234'))).toHaveLength(1)
    for (let i = 0; i < ERROR_SPIKES[0]; i++) await recordError(db2, { msg: 'boom', where: 'a.js:1' }, t0 + 2000 + i)
    expect(sent.filter((m) => m.content.includes('New error'))).toHaveLength(1)
    expect(sent.filter((m) => m.content.includes('Error spike'))).toHaveLength(1)
    await sendFeedback(db2, { pid: 'ME0001', kind: 'idea', text: 'Cool idea' }, t0 + 5000)
    expect(sent.at(-1).content).toContain('Cool idea')
    for (let i = 0; i < ALERTS_PER_HOUR + 5; i++) await sendAlert(db2, `spam ${i}`, t0 + 6000)
    expect(sent).toHaveLength(ALERTS_PER_HOUR)
    expect((await ADMIN_ACTIONS.inbox(db2, {})).alertsSetUp).toBe(true)
  } finally {
    globalThis.fetch = realFetch
    delete process.env.DISCORD_ALERT_WEBHOOK
  }
})

test('feedback box, poll popup and error reports on the page', async ({ page }) => {
  await page.addInitScript(() => {
    window.__sent = []
    window.__liveCfg = { banner: null, events: {}, hidden: { maps: [], builds: [] }, ban: null, off: [], maintenance: null, warnings: [], poll: null }
    window.__liveConfigForTests = async () => window.__liveCfg
    window.__playerVoiceForTests = async (body) => {
      window.__sent.push(body)
      return { ok: true }
    }
  })
  await gotoAndWaitForGame(page)
  // The old Settings button is gone.
  expect(await page.locator('#report-bug-btn').count()).toBe(0)
  await page.locator('#nav-feedback-link').click()
  // A full page now (2026-11-22), with 10,000 letters and pictures.
  const box = page.locator('#feedback-panel')
  await expect(box).toBeVisible()
  expect(await page.locator('#feedback-text').getAttribute('maxlength')).toBe('10000')
  await box.locator('.voice-kind[data-kind="bug"]').click()
  // Settings' pieces (2026-11-22): the picked kind is a picked tab, five
  // section headings (two are a bug's quick taps), and Add Picture is an
  // icon button with a name.
  await expect(box.locator('.voice-kind[data-kind="bug"]')).toHaveClass(/\bactive\b/)
  await expect(box.locator('.voice-kind.active')).toHaveCount(1)
  await expect(box.locator('.settings-section-heading')).toHaveCount(5)
  await expect(page.locator('#feedback-pic-btn svg')).toHaveCount(1)
  expect(await page.locator('#feedback-pic-btn').getAttribute('aria-label')).toBe('Add Picture')
  await page.locator('#feedback-text').fill('The zombie got stuck')
  // A tiny PNG made on the page, picked like a real file.
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 40
    c.height = 30
    c.getContext('2d').fillRect(0, 0, 20, 20)
    return c.toDataURL('image/png').split(',')[1]
  })
  await page.locator('#feedback-pic-input').setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.locator('#feedback-pics .feedback-pic')).toHaveCount(1)
  await page.locator('#feedback-send').click()
  await expect(box).toBeHidden()
  // Report a Player: a #ID typed straight in, and a reason.
  await page.locator('#nav-feedback-link').click()
  await box.locator('.voice-kind[data-kind="report"]').click()
  await expect(page.locator('#feedback-report-row')).toBeVisible()
  await page.locator('#feedback-text').fill('Spamming chat')
  await page.locator('#feedback-send').click()
  await expect(box).toBeVisible() // nobody picked yet
  await page.locator('#feedback-report-input').fill('#BAD001')
  await page.locator('#feedback-send').click()
  await expect(box).toBeHidden()
  const r = await page.evaluate(async () => {
    const g = window.__game
    // The poll only shows up now: with it there from the start, the game's
    // own first ask (any time on slow CI) popped it over the Feedback button.
    window.__liveCfg = { ...window.__liveCfg, poll: { id: 'p1', q: 'Which next?', options: ['Pets', 'Cars'], until: 0 } }
    await g.__liveAsk()
    g.__renderPoll()
    const p = document.getElementById('poll-screen')
    const shown = { visible: !!p && !p.hidden, q: p?.querySelector('.maintenance-text').textContent, options: [...(p?.querySelectorAll('.poll-option') || [])].map((b) => b.textContent) }
    p.querySelectorAll('.poll-option')[1].click()
    await new Promise((res) => setTimeout(res, 50))
    g.__renderPoll()
    // Errors: our own code is sent once; other sites' scripts never.
    g.__reportError('boom', `${location.origin}/assets/index-x.js`, 7)
    g.__reportError('boom', `${location.origin}/assets/index-x.js`, 7)
    g.__reportError('addon', 'chrome-extension://abc/x.js', 1)
    return { shown, after: p.hidden, sent: window.__sent, seen: JSON.parse(localStorage.getItem('gayz-polls-seen')) }
  })
  const fb = r.sent.find((b) => b.action === 'feedback')
  expect(fb).toMatchObject({ kind: 'bug', text: 'The zombie got stuck' })
  expect(fb.info).toMatchObject({ device: expect.any(String), browser: expect.any(String), build: expect.any(String) })
  expect(fb.images).toHaveLength(1)
  expect(fb.images[0]).toMatch(/^data:image\/jpeg;base64,/)
  expect(r.sent.find((b) => b.action === 'report')).toMatchObject({ target: 'BAD001', where: 'feedback', text: 'Spamming chat', images: [] })
  expect(r.shown).toEqual({ visible: true, q: 'Which next?', options: ['Pets', 'Cars'] })
  expect(r.after).toBe(true)
  expect(r.seen).toEqual(['p1'])
  expect(r.sent.find((b) => b.action === 'vote')).toMatchObject({ id: 'p1', choice: 1 })
  expect(r.sent.filter((b) => b.action === 'error')).toEqual([expect.objectContaining({ msg: 'boom', where: 'index-x.js:7' })])
})

test('helper accounts: login, reports, checks; language check', async () => {
  const db = fakeServerDb()
  const A = ADMIN_ACTIONS
  const t0 = Date.now()
  await reportPlayer(db, { target: 'BAD001', targetName: 'Griefer', by: 'ME0001', byName: 'Ann', where: 'chat', text: 'swearing' }, t0)
  await reportPlayer(db, { target: 'BAD001', targetName: 'Griefer', by: 'ME0002', byName: 'Bo', text: 'again' }, t0 + 1)
  // The owner makes a helper; the password comes back once, only a hash is kept.
  const made = await A.helperAdd(db, { name: 'Sam' })
  expect(made.password).toMatch(/^[a-z0-9]{6}-[A-Za-z0-9]{24}$/)
  expect(JSON.stringify(db.root.helpers)).not.toContain(made.password.split('-')[1])
  expect((await A.helperLogin(db, { helperPw: made.password })).name).toBe('Sam')
  expect((await A.helperLogin(db, { helperPw: made.password.slice(0, -1) + (made.password.endsWith('x') ? 'y' : 'x') })).ok).toBe(false)
  expect((await A.helperLogin(db, { helperPw: 'nope' })).ok).toBe(false)
  // What a helper sees.
  const seen = await A.helperReports(db, { helperPw: made.password }, null)
  expect(seen.name).toBe('Sam')
  expect(seen.playerReports).toHaveLength(2)
  expect(seen.playerReports[0].others).toBe(1)
  await expect(A.helperReports(db, { helperPw: 'wrong' }, null)).rejects.toMatchObject({ status: 401 })
  // A check shows up for the owner and in the history; dismissing the report clears it.
  const key = seen.playerReports[0].key
  await A.helperCheck(db, { helperPw: made.password, key, verdict: 'real', note: 'saw it myself' })
  await expect(A.helperCheck(db, { helperPw: made.password, key, verdict: 'maybe' })).rejects.toMatchObject({ status: 400 })
  let st = await adminState(db, null)
  expect(st.checks[key]).toMatchObject({ verdict: 'real', by: 'Sam', note: 'saw it myself' })
  expect(st.helpers).toHaveLength(1)
  expect(st.history.some((h) => h.text.includes('Helper Sam checked') && h.text.includes('REAL'))).toBe(true)
  await A.dismissPlayerReport(db, { id: key.slice(2) })
  st = await adminState(db, null)
  expect(st.checks[key]).toBeUndefined()
  // Removing a helper stops their password straight away.
  await A.helperRemove(db, { id: made.id, name: 'Sam' })
  expect((await A.helperLogin(db, { helperPw: made.password })).ok).toBe(false)
  // Language check: the big languages are complete with matching shapes.
  const langs = await A.languages(db, {})
  const es = langs.languages.find((l) => l.code === 'es')
  expect(es.full).toBe(true)
  expect(es.counts.missing).toBe(0)
  expect(es.counts.lines).toBe(0)
  expect(langs.languages.find((l) => l.code === 'fr').missing).toBeUndefined()
})

test('IP bans, the Shop custom-ID block and Console ID changes (admin.js)', async () => {
  const db = fakeServerDb()
  const t0 = 1_800_000_000_000
  const IP_A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
  const IP_B = 'bbbbbbbbbbbbbbbbbbbbbbbb'
  // The page checking in remembers the (scrambled) address, once an hour.
  await publicConfig(db, { pid: 'BAD123', _ip: IP_A }, t0)
  expect(db.root.pidIps.BAD123[IP_A]).toBe(t0)
  await publicConfig(db, { pid: 'BAD123', _ip: IP_A }, t0 + 1000)
  expect(db.root.pidIps.BAD123[IP_A]).toBe(t0)
  // A made-up `_ip` shape is ignored.
  await publicConfig(db, { pid: 'BAD123', _ip: '<x>' }, t0)
  expect(Object.keys(db.root.pidIps.BAD123)).toEqual([IP_A])
  // No address seen yet: nothing to IP-ban.
  await expect(ipBan(db, { pid: 'NEW999', minutes: 60 }, t0)).rejects.toMatchObject({ code: 'no-ip' })
  await expect(ipBan(db, { pid: 'BAD123', minutes: -5 }, t0)).rejects.toMatchObject({ code: 'bad-minutes' })
  // Custom length (90 min): a brand-new Player ID on the same address is out too.
  expect(await ipBan(db, { pid: 'BAD123', minutes: 90, reason: 'alts', nick: 'Rude' }, t0)).toMatchObject({ ok: true, count: 1 })
  await expect(createServer(db, { nickname: 'Alt', pid: 'ALT777', _ip: IP_A }, t0 + 10)).rejects.toMatchObject({ code: 'banned' })
  const fresh = await createServer(db, { nickname: 'Other', pid: 'OTHER1', _ip: IP_B }, t0 + 10)
  await expect(joinServer(db, { serverId: fresh.serverId, nickname: 'Alt', pid: 'ALT777', _ip: IP_A }, t0 + 20)).rejects.toMatchObject({ code: 'banned' })
  expect((await publicConfig(db, { pid: 'ALT777', _ip: IP_A }, t0 + 20)).ban).toMatchObject({ until: t0 + 90 * 60000, reason: 'alts' })
  expect((await publicConfig(db, { pid: 'ALT777', _ip: IP_A }, t0 + 20)).idShopBlocked).toBe(true)
  expect((await adminState(db, null, t0 + 20)).ipBans).toEqual([expect.objectContaining({ pid: 'BAD123', count: 1, nick: 'Rude' })])
  expect((await playerCard(db, null, 'BAD123', t0 + 20)).ipBan).toMatchObject({ pid: 'BAD123' })
  // It runs out by itself; Lift ends it early.
  expect((await publicConfig(db, { pid: 'ALT777', _ip: IP_A }, t0 + 90 * 60000 + 1)).ban).toBe(null)
  await ipUnban(db, { pid: 'BAD123' })
  expect(db.root.ipBans || {}).toEqual({})
  await createServer(db, { nickname: 'Alt', pid: 'ALT777', _ip: IP_A }, t0 + 30)

  // Shop block: a warning in the last 30 days, not older.
  expect((await publicConfig(db, { pid: 'WARN01' }, t0)).idShopBlocked).toBe(false)
  await warnPlayer(db, { pid: 'WARN01', text: 'Be nice' }, t0)
  expect((await publicConfig(db, { pid: 'WARN01' }, t0 + 1000)).idShopBlocked).toBe(true)
  expect((await publicConfig(db, { pid: 'WARN01' }, t0 + 31 * 86400000)).idShopBlocked).toBe(false)
  await kickPlayer(db, { pid: 'BANNED', minutes: 60 }, t0)
  expect((await publicConfig(db, { pid: 'BANNED' }, t0 + 1)).idShopBlocked).toBe(true)

  // Change ID: claimed for their account, their page is told the new one.
  const claims = { TAKEN1: 'someone-else' }
  const boards = { 'uidme': 'OLD123', 'uidx': 'USED22' }
  const fs = {
    playerIdOwner: async (id) => claims[id] || null,
    accountsByPid: async (pid) => Object.entries(boards).filter(([, p]) => p === pid).map(([uid]) => ({ uid, lastActiveAt: 1 })),
    claimPlayerIdFor: async (uid, id) => { if (claims[id] && claims[id] !== uid) throw new Error('taken'); claims[id] = uid },
    setLeaderboardPid: async (uid, id) => { boards[uid] = id },
  }
  await expect(changeId(db, fs, { pid: 'OLD123', newId: 'taken1' }, t0)).rejects.toMatchObject({ code: 'taken' })
  await expect(changeId(db, fs, { pid: 'OLD123', newId: 'USED22' }, t0)).rejects.toMatchObject({ code: 'taken' })
  await expect(changeId(db, fs, { pid: 'OLD123', newId: 'ab' }, t0)).rejects.toMatchObject({ code: 'bad-id' })
  await expect(changeId(db, fs, { pid: 'OLD123', newId: 'old123' }, t0)).rejects.toMatchObject({ code: 'same-id' })
  expect(await changeId(db, fs, { pid: 'OLD123', newId: 'cool-1', nick: 'Me' }, t0)).toMatchObject({ ok: true, to: 'COOL1', signedIn: true })
  expect(claims.COOL1).toBe('uidme')
  expect(boards['uidme']).toBe('COOL1')
  expect((await publicConfig(db, { pid: 'OLD123' }, t0 + 1)).newId).toBe('COOL1')
  expect((await publicConfig(db, { pid: 'COOL1' }, t0 + 1)).newId).toBe(null)
  expect((await playerCard(db, null, 'OLD123', t0 + 1)).movedTo).toBe('COOL1')
  // A guest (no signed-in account) just gets switched.
  expect(await changeId(db, fs, { pid: 'GUEST1', newId: 'GUEST2' }, t0)).toMatchObject({ ok: true, signedIn: false })
  // Nobody else can be given an ID that is waiting to be picked up.
  await expect(changeId(db, fs, { pid: 'OTHER9', newId: 'GUEST2' }, t0)).rejects.toMatchObject({ code: 'taken' })
  // Logged in the Console's history.
  await ADMIN_ACTIONS.changeId(db, { pid: 'OLD999', newId: 'FINE12' }, fs)
  expect(Object.values(db.root.adminLog).some((e) => e.text.includes('#FINE12'))).toBe(true)
})

// The Console changed this player's Player ID: the real page switches to
// it, saves it and says so (LiveConfig.applyNewId).
test('live config: a Player ID change from the team switches the page', async ({ page }) => {
  await page.addInitScript(() => {
    window.__liveConfigForTests = async (body) => ({ banner: null, events: {}, hidden: { maps: [], builds: [] }, newId: body.pid === 'NEWID7' ? null : 'NEWID7' })
  })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    await g.__liveAsk()
    await new Promise((res) => setTimeout(res, 300))
    return { id: g.settings.playerId, saved: JSON.parse(localStorage.getItem('gayz-settings')).playerId, tag: g.menuPlayerTag.textContent, toast: g.loreToast.textContent }
  })
  expect(r.id).toBe('NEWID7')
  expect(r.saved).toBe('NEWID7')
  expect(r.tag).toBe('#NEWID7')
  expect(r.toast).toContain('#NEWID7')
})

// Staff give or take any currency, and rename players (2026-12-18).
test('servers: every currency can be given or taken, up to the limit', async () => {
  const db = fakeServerDb()
  const all = Object.fromEntries(CURRENCIES.map((c) => [c.id, 7]))
  await ADMIN_ACTIONS.giveTo(db, { pid: 'MONEY1', ...all, gems: 5_000_000 })
  await ADMIN_ACTIONS.takeFrom(db, { pid: 'MONEY1', nick: 'Mo', coins: 30, text: 'cheating' })
  for (const bad of [{}, { coins: -5 }, { coins: CURRENCY_MAX + 1 }, { skins: ['gaygarx'] }]) {
    await expect(ADMIN_ACTIONS.takeFrom(db, { pid: 'MONEY1', ...bad })).rejects.toMatchObject({ status: 400 })
  }
  // A take never shows up as a gift (an old page would add it).
  const cfg = await publicConfig(db, { pid: 'MONEY1' })
  expect(cfg.myGifts).toHaveLength(1)
  expect(cfg.myGifts[0]).toMatchObject({ ...all, gems: CURRENCY_MAX })
  expect(cfg.myTakes).toHaveLength(1)
  expect(await claimGiftFor(db, { pid: 'MONEY1', id: cfg.myTakes[0].id })).toMatchObject({ ok: true, take: true, coins: 30, text: 'cheating' })
  expect(await claimGiftFor(db, { pid: 'MONEY1', id: cfg.myTakes[0].id })).toEqual({ error: 'gone' })
  expect(Object.values(db.root.adminLog).some((e) => e.text === 'Removed currency from Mo #MONEY1: 30 coins ("cheating")')).toBe(true)
  // The gift for everyone takes them all too.
  await ADMIN_ACTIONS.gift(db, { points: 9, cash: 4, minutes: 15 })
  expect((await publicConfig(db, { pid: 'ANYONE' })).gift).toMatchObject({ coins: 0, gems: 0, points: 9, cash: 4 })
  expect((await adminState(db, null)).currencies.map((c) => c.id)).toEqual(CURRENCIES.map((c) => c.id))
})

test('servers: staff change a name, lock it, unlock it', async () => {
  const db = fakeServerDb()
  const now = Date.now()
  const a = await createServer(db, { nickname: 'Rude', pid: 'NAME01' }, now)
  const boards = {}
  const fs = { accountsByPid: async () => [{ uid: 'uidname', nickname: 'Rude' }], setLeaderboardName: async (uid, n) => { boards[uid] = n } }
  await expect(changeName(db, fs, { pid: 'NAME01', name: ' \u00e9<> ' })).rejects.toMatchObject({ code: 'bad-name' })
  expect(await changeName(db, fs, { pid: 'NAME01', name: ' Nice <b>Person With Long', lock: true }, now)).toMatchObject({ ok: true, name: 'Nice bPerson Wit', error: null })
  expect(boards.uidname).toBe('Nice bPerson Wit')
  expect(db.root.servers[a.serverId].players[a.playerId].nick).toBe('Nice bPerson Wit')
  // Locked: lasts past 30 days, blocks the custom ID, survives ownName.
  const later = now + 60 * 86400000
  await ownName(db, { pid: 'NAME01' })
  expect(await publicConfig(db, { pid: 'NAME01' }, later)).toMatchObject({ newName: { name: 'Nice bPerson Wit', lock: true }, idShopBlocked: true })
  const card = await playerCard(db, fs, 'NAME01', now + 1)
  expect(card.nicks[0]).toBe('Nice bPerson Wit')
  expect(card.newName.lock).toBe(true)
  // It follows them to a new Player ID.
  const idFs = { playerIdOwner: async () => null, accountsByPid: async () => [] }
  await changeId(db, idFs, { pid: 'NAME01', newId: 'NAME02' }, now)
  expect((await publicConfig(db, { pid: 'NAME01' }, now + 1)).newName).toBe(null)
  expect((await publicConfig(db, { pid: 'NAME02' }, now + 1)).newName.lock).toBe(true)
  // Unlocked: they can buy another, which ends it.
  await ADMIN_ACTIONS.unlockName(db, { pid: 'NAME02' })
  expect(await publicConfig(db, { pid: 'NAME02' }, now + 1)).toMatchObject({ newName: { lock: false }, idShopBlocked: false })
  await ownName(db, { pid: 'NAME02' })
  expect((await publicConfig(db, { pid: 'NAME02' }, now + 1)).newName).toBe(null)
})

// The real page: every currency in the list is really saved, takes stop at
// 0, and a name from the team switches (and a locked one can't be bought over).
test('live config: currencies and a name from the team reach the save', async ({ page }) => {
  await page.addInitScript(() => {
    window.__sent = []
    window.__cfg = {}
    window.__liveConfigForTests = async (body) => {
      window.__sent.push(body)
      if (body.action === 'claimGift') return window.__claims[body.id]
      if (body.action) return { ok: true }
      return { banner: null, events: {}, hidden: { maps: [], builds: [] }, ...window.__cfg }
    }
  })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async (list) => {
    const g = window.__game
    const wait = () => new Promise((res) => setTimeout(res, 200))
    const read = () => Object.fromEntries(list.map((c) => {
      const [key, field] = c.meta ? ['meta', c.meta] : ['shop', c.id]
      const raw = Object.keys(localStorage).map((k) => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } }).find((v) => v && typeof v === 'object' && (key === 'meta' ? 'prestigeLevel' in v : 'crateStock' in v))
      return [c.id, raw?.[field]]
    }))
    for (const c of list) (c.meta ? g.metaProgress : g)[c.meta || c.id] = 100
    const amounts = (n) => Object.fromEntries(list.map((c) => [c.id, n]))
    window.__claims = { gift1: { ok: true, ...amounts(50), skins: [], text: '' }, take1: { ok: true, take: true, ...amounts(30), skins: [], text: '' }, take2: { ok: true, take: true, ...amounts(9999), skins: [], text: '' } }
    const out = {}
    window.__cfg = { myGifts: [{ id: 'gift1' }] }
    await g.__liveAsk(); await wait()
    out.given = read()
    window.__cfg = { myTakes: [{ id: 'take1' }] }
    await g.__liveAsk(); await wait()
    out.taken = read()
    out.takenToast = g.loreToast.textContent
    window.__cfg = { myTakes: [{ id: 'take2' }] }
    await g.__liveAsk(); await wait()
    out.empty = read()
    // Locked name: switched, can't be bought over, put back if it drifts.
    window.__cfg = { newName: { id: '1', name: 'StaffName', lock: true } }
    await g.__liveAsk(); await wait()
    out.name = JSON.parse(localStorage.getItem('gayz-settings')).nickname
    out.nameToast = g.loreToast.textContent
    g.gems = 500
    window.confirm = () => true
    g.nicknameInput.value = 'MyOwn'
    g._confirmNicknameEdit()
    out.lockedName = g.settings.nickname
    out.gems = g.gems
    g.settings.nickname = 'Drifted'
    await g.__liveAsk()
    out.putBack = g.settings.nickname
    // Unlocked: they buy one, and the server is told.
    window.__cfg = { newName: { id: '1', name: 'StaffName', lock: false } }
    await g.__liveAsk()
    g.nicknameInput.value = 'MyOwn'
    g._confirmNicknameEdit()
    await g.__liveAsk()
    out.bought = g.settings.nickname
    out.told = window.__sent.some((b) => b.action === 'ownName')
    return out
  }, CURRENCIES)
  const every = (n) => Object.fromEntries(CURRENCIES.map((c) => [c.id, n]))
  expect(r.given).toEqual(every(150))
  expect(r.taken).toEqual(every(120))
  expect(r.takenToast).toContain('30 coins')
  expect(r.empty).toEqual(every(0))
  expect(r).toMatchObject({ name: 'StaffName', lockedName: 'StaffName', gems: 500, putBack: 'StaffName', bought: 'MyOwn', told: true })
  expect(r.nameToast).toContain('StaffName')
})

// 2026-11-16 (Gaymi: Play games show in Global, "all modes and future
// gamemodes"): the Zombie Survival tab lists every mode no other tab lists,
// with its mode on the row; Deathmatch modes stay on Deathmatch.
test('servers: Zombie Survival tab lists modes without a tab of their own', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.evaluate(() => {
    const row = (id, name, mode) => ({ id, name, mode, players: 1, max: 8, wave: 0, createdAt: 1 })
    const list = [row('AAAAAA', 'Main One', 'main'), row('BBBBBB', 'Infect One', 'infection'), row('CCCCCC', 'Future One', 'someNewMode'), row('DDDDDD', 'DM One', 'dm'), row('EEEEEE', 'Parkour One', 'parkour')]
    window.__game.__serversBackendForTests = { list: async () => list, create: async () => { throw new Error('no') }, join: async () => { throw new Error('no') }, leave: async () => ({}), sync: async () => ({}) }
    window.__game._openServerPanel()
  })
  const rows = page.locator('#server-list .server-row')
  await expect(rows).toHaveCount(3)
  await expect(page.locator('#server-list')).toContainText('Main One')
  await expect(page.locator('#server-list')).toContainText('Infect One')
  await expect(page.locator('#server-list')).toContainText('Future One')
  await expect(page.locator('#server-list')).not.toContainText('DM One')
  await expect(page.locator('#server-list')).not.toContainText('Parkour One')
  // Only the non-main rows carry a mode chip.
  await expect(page.locator('#server-list .lobby-mode-chip')).toHaveCount(2)
})

// Tazbot.io TV reports for the owner (tvAdmin.js, 2026-11-20): Fake clears +
// warns the reporters, Hide / Unhide, Delete for good, TV-ban (timed or
// forever) with an optional full IP ban, Unban - against a fake Firestore.
test('Tazbot.io TV reports: fake, hide, delete, TV-ban and full ban (tvAdmin.js)', async () => {
  const db = fakeServerDb()
  const t0 = 1_800_000_000_000
  const IP = 'cccccccccccccccccccccccc'
  await publicConfig(db, { pid: 'BAD123', _ip: IP }, t0)
  const clips = new Map([['clip1', { title: 'Rude', creatorUid: 'maker', reports: ['u1', 'u2', 'u3'], hidden: false }]])
  const bans = new Map()
  const accounts = { u1: { pid: 'REP001', nickname: 'Ann' }, u2: { pid: 'REP002', nickname: 'Bo' }, maker: { pid: 'BAD123', nickname: 'Maker' } }
  const fs = {
    async reports() {
      return [...clips].map(([id, c]) => ({ kind: 'tv', id, name: c.title, by: 'Maker', count: c.reports.length, latest: t0, creatorUid: c.creatorUid, clipKind: 'youtube', youtubeId: 'AAAAAAAAAAA', thumb: '', hidden: c.hidden, total: c.reports.length, reporters: c.reports }))
    },
    async tvReporters(id) { return [...(clips.get(id)?.reports || [])] },
    async tvSetHidden(id, h) { clips.get(id).hidden = h },
    async tvClearReports(id) { const c = clips.get(id); c.reports = []; c.hidden = false },
    async tvDeleteClip(id) { clips.delete(id) },
    async tvBanSet(uid, until, nick, at) { bans.set(uid, { uid, until, nick, at }) },
    async tvBanClear(uid) { bans.delete(uid) },
    async tvBans() { return [...bans.values()] },
    async accountByUid(uid) { return accounts[uid] || { pid: '', nickname: '' } },
  }
  const A = ADMIN_ACTIONS
  let state = await adminState(db, fs, t0)
  expect(state.contentReports).toHaveLength(1)
  expect(state.contentReports[0]).toMatchObject({ kind: 'tv', key: 'tv_clip1', hidden: false, count: 3 })

  // Helpers can mark a TV clip's reports (tv_ keys are allowed now).
  const helper = await A.helperAdd(db, { name: 'Kim' })
  await A.helperCheck(db, { helperPw: helper.password, key: 'tv_clip1', verdict: 'fake', note: 'just a funny clip' })
  expect((await adminState(db, fs, t0)).checks.tv_clip1).toMatchObject({ verdict: 'fake', by: 'Kim' })
  expect((await A.helperReports(db, { helperPw: helper.password }, fs)).contentReports[0]).toMatchObject({ kind: 'tv', youtubeId: 'AAAAAAAAAAA' })

  // Fake: reports wiped, check cleared, reporters with a Player ID warned (u3 has none).
  const fake = await A.tvFake(db, { id: 'clip1', title: 'Rude' }, fs)
  expect(fake).toMatchObject({ ok: true, reports: 3, warned: 2 })
  expect(clips.get('clip1').reports).toEqual([])
  expect(Object.values(db.root.warnings.REP001)[0].text).toContain('Fake reports')
  expect(Object.values(db.root.warnings.REP002)).toHaveLength(1)
  state = await adminState(db, fs, t0)
  expect(state.contentReports).toHaveLength(0)
  expect(state.checks.tv_clip1).toBeUndefined()
  expect(state.history[0].text).toContain('fake')

  // Hide, then Unhide (which also clears new reports).
  clips.get('clip1').reports = ['u1']
  await A.tvHide(db, { id: 'clip1' }, fs)
  expect((await adminState(db, fs, t0)).contentReports[0].hidden).toBe(true)
  await A.tvHide(db, { id: 'clip1', hide: false }, fs)
  expect(clips.get('clip1')).toMatchObject({ hidden: false, reports: [] })

  // TV-ban for 7 days, listed until it ends; Unban lifts it.
  await A.tvBan(db, { uid: 'maker', minutes: 10080, nick: 'Maker' }, fs)
  expect(bans.get('maker').until).toBeGreaterThan(Date.now())
  expect((await adminState(db, fs)).tvBans).toHaveLength(1)
  expect((await adminState(db, fs, Date.now() + 8 * 24 * 3600 * 1000)).tvBans).toHaveLength(0)
  await A.tvUnban(db, { uid: 'maker', nick: 'Maker' }, fs)
  expect(bans.size).toBe(0)
  await expect(A.tvBan(db, { uid: 'maker', minutes: -5 }, fs)).rejects.toMatchObject({ status: 400 })

  // Full ban: TV-ban forever + the IP ban from their Player ID.
  const full = await A.tvBan(db, { uid: 'maker', minutes: 0, nick: 'Maker', full: true }, fs)
  expect(full).toMatchObject({ ok: true, full: true, pid: 'BAD123' })
  expect(bans.get('maker').until).toBe(0)
  expect(db.root.ipBans[IP]).toMatchObject({ pid: 'BAD123', until: 0 })
  // No Player ID: the TV-ban still holds, the full ban says why.
  expect(await A.tvBan(db, { uid: 'u3', minutes: 60, full: true }, fs)).toMatchObject({ ok: true, fullError: 'no-pid' })

  // Delete for good.
  await A.tvDelete(db, { id: 'clip1', title: 'Rude' }, fs)
  expect(clips.size).toBe(0)
  await expect(A.tvDelete(db, { id: '../x' }, fs)).rejects.toMatchObject({ status: 400 })
})

// Skin Trades (SkinTrade.js, 2026-11-23): Kirka-style /trade in Global chat.
// Two players share one page (uid + skins swapped in and out) and an
// in-memory stand-in for Firestore.
test('chat: /trade posts, accepts, confirms and swaps skins', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const docs = {}
    const chat = []
    const copy = (d) => (d ? { ...d } : null)
    const step = (code, check, change) => {
      const d = docs[code]
      if (!d || !check(d)) return null
      const before = { ...d }
      Object.assign(d, change(d))
      return before
    }
    g.__tradeBackendForTests = {
      async createSkinTrade(uid, fromName, give, want) {
        const code = String(10000 + Object.keys(docs).length)
        docs[code] = { code, fromUid: uid, fromName, give, want, status: 'open', createdAt: Date.now(), acceptorUid: '', acceptorName: '', acceptedAt: 0, doneAt: 0, acceptorPaid: false }
        return code
      },
      async getSkinTrade(code) { return copy(docs[code]) },
      async acceptSkinTrade(code, uid, name) { return step(code, (d) => d.status === 'open' && d.fromUid !== uid, () => ({ status: 'accepted', acceptorUid: uid, acceptorName: name })) },
      async unacceptSkinTrade(code, uid) { return step(code, (d) => d.status === 'accepted' && d.acceptorUid === uid, () => ({ status: 'open', acceptorUid: '', acceptorName: '' })) },
      async confirmSkinTrade(code, uid) { return step(code, (d) => d.status === 'accepted' && d.fromUid === uid, () => ({ status: 'done' })) },
      async cancelSkinTrade(code, uid) { return step(code, (d) => ['open', 'accepted'].includes(d.status) && d.fromUid === uid, () => ({ status: 'cancelled' })) },
      async claimSkinTrade(code, uid) { return step(code, (d) => ['done', 'cancelled'].includes(d.status) && d.acceptorUid === uid && !d.acceptorPaid, () => ({ acceptorPaid: true })) },
      async fetchMySkinTrades(uid) { return Object.values(docs).filter((d) => d.fromUid === uid).map(copy) },
      async fetchTradesIAccepted(uid) { return Object.values(docs).filter((d) => d.acceptorUid === uid && !d.acceptorPaid).map(copy) },
      async fetchTradesAwaitingMe(uid) { return Object.values(docs).filter((d) => d.fromUid === uid && d.status === 'accepted').map(copy) },
      async postTradeChat(uid, nickname, text) { chat.push({ uid, nickname, text }) },
    }
    const skins = { a: { fox: 1 }, b: { wolf: 1, panda: 1 } }
    const as = (who) => {
      g._cloudUid = who === 'a' ? 'uidAAAAAAA' : 'uidBBBBBBB'
      g.settings.nickname = who === 'a' ? 'Ann' : 'Ben'
      g.charSkins = skins[who]
      g._lastTradeCmdAt = 0
    }
    const lines = () => (g._chatSystemLines || []).map((l) => l.text)
    const type = async (who, text) => {
      as(who)
      g.chatInput.value = text
      g.chatInputRow.requestSubmit()
      await new Promise((res) => setTimeout(res, 50))
      return lines().at(-1)
    }
    const out = {}
    out.typo = await type('a', '/trade foxx for wolff')
    out.notOwned = await type('a', '/trade panda for wolf')
    await type('a', '/trade Fox for Wolf')
    out.posted = chat.at(-1)
    out.inputCleared = g.chatInput.value
    out.twice = await type('a', '/trade fox for panda')
    out.ownAccept = await type('a', '/trade accept 10000')
    await type('b', '/trade accept #10000')
    out.bHeld = skins.b.wolf
    out.secondAccept = await type('b', '/trade accept 10000')
    // Ann's game notices Ben accepted and shows a confirm button.
    as('a')
    await g._checkSkinTrades()
    out.awaiting = [...g._tradesAwaitingConfirm]
    await type('a', '/trade confirm 10000')
    out.aSkins = { ...skins.a }
    // Ben's game collects the Fox once, even if it checks twice.
    as('b')
    await g._checkSkinTrades()
    await g._checkSkinTrades()
    out.bSkins = { ...skins.b }
    out.chatKinds = chat.map((m) => m.text.split(' ')[2])
    // Backing out and cancelling give held skins back.
    await type('b', '/trade panda for wolf')
    await type('a', '/trade accept 10001')
    out.aHeldWolf = skins.a.wolf
    await type('b', '/trade cancel 10001')
    as('a')
    await g._checkSkinTrades()
    out.aWolfBack = skins.a.wolf
    // The chat line is drawn as a trade with an accept pill.
    g._cloudUid = 'someoneElse1'
    g._lastServerChatMsgs = [{ uid: 'uidBBBBBBB', nickname: 'Ben', text: '[trade] 10001 offer panda wolf', createdAt: Date.now() + 5 }]
    g._rerenderServerChat()
    const pill = g.serverChatMessages.querySelector('.chat-trade-fill')
    out.pill = pill?.textContent
    pill?.click()
    out.filled = g.serverChatInput.value
    out.rowText = g.serverChatMessages.querySelector('.chat-trade-row')?.textContent
    // An offer of more than 30 days is closed: no pill, no accepting it, and
    // the skin in it is free for another trade (2026-12-26).
    await type('a', '/trade wolf for fox')
    const old = Object.values(docs).at(-1)
    old.createdAt = Date.now() - 31 * 86400000
    skins.b.fox = 1
    out.tooOld = await type('b', `/trade accept ${old.code}`)
    out.bStillHas = skins.b.fox
    g._cloudUid = 'someoneElse1'
    // (Chat only shows lines from after the page opened: a page left open.)
    g._chatSessionStartMs = 0
    g._lastServerChatMsgs = [{ uid: 'uidAAAAAAA', nickname: 'Ann', text: `[trade] ${old.code} offer wolf fox`, createdAt: old.createdAt }]
    g._rerenderServerChat()
    out.oldPill = !!g.serverChatMessages.querySelector('.chat-trade-fill')
    out.oldRow = !!g.serverChatMessages.querySelector('.chat-trade-row')
    const before = Object.keys(docs).length
    await type('a', '/trade wolf for panda')
    out.promisedAgain = Object.keys(docs).length - before
    return out
  })
  expect(r.typo).toContain('Fox')
  expect(r.notOwned).toContain("don't have Panda")
  expect(r.posted.text).toBe('[trade] 10000 offer fox wolf')
  expect(r.inputCleared).toBe('')
  expect(r.twice).toContain('already in another open trade')
  expect(r.ownAccept).toContain('your own trade')
  expect(r.bHeld).toBe(0)
  expect(r.secondAccept).toContain("isn't open")
  expect(r.awaiting).toEqual(['10000'])
  expect(r.aSkins).toEqual({ fox: 0, wolf: 1 })
  expect(r.bSkins).toEqual({ wolf: 0, panda: 1, fox: 1 })
  expect(r.chatKinds).toEqual(['offer', 'accepted', 'done'])
  expect(r.aHeldWolf).toBe(0)
  expect(r.aWolfBack).toBe(1)
  expect(r.pill).toBe('/trade accept 10001')
  expect(r.filled).toBe('/trade accept 10001')
  expect(r.rowText).toContain('Panda')
  expect(r.tooOld).toContain('30 days')
  expect(r.bStillHas).toBe(1)
  expect(r.oldPill).toBe(false)
  expect(r.oldRow).toBe(true)
  expect(r.promisedAgain).toBe(1)
})

// 2026-11-25: hats with capitals (santaHat, hunterHat) and kill effects
// (KillEffects.js) reach the other players; the host's zombies carry the
// kill effect they'll burst with.
test('servers: hats with capitals, kill effects and zombie bursts go through', async () => {
  const db = fakeServerDb()
  const now = Date.now()
  const a = await createServer(db, { nickname: 'Ann' }, now)
  const b = await joinServer(db, { serverId: a.serverId, nickname: 'Bo' }, now + 1)
  await syncServer(db, { ...a, state: { x: 1, y: 1, z: 1, hat: 'santaHat', back: 'dragonWings', kfx: 'pixelKill', trail: 'snowTrail', gskin: 'lavaGun', nst: 'rainbowName', cbub: '<b>' }, zombies: { z1: { x: 2, y: 1, z: 2, r: 0, hp: 10, max: 100, fx: 'confettiKill' }, z2: { x: 3, y: 1, z: 3, r: 0, hp: 10, max: 100, fx: '<b>' } } }, now + 2)
  const rb = await syncServer(db, { ...b, state: { x: 5, y: 1, z: 5 } }, now + 3)
  expect(rb.players[a.playerId].hat).toBe('santaHat')
  expect(rb.players[a.playerId].kfx).toBe('pixelKill')
  expect(rb.players[a.playerId].trail).toBe('snowTrail')
  expect(rb.players[a.playerId].gskin).toBe('lavaGun')
  expect(rb.players[a.playerId].back).toBe('dragonWings')
  // Name style + chat bubble (NameChatStyles.js); a bad id is dropped.
  expect(rb.players[a.playerId].nst).toBe('rainbowName')
  expect(rb.players[a.playerId].cbub).toBe('')
  expect(rb.zombies.z1.fx).toBe('confettiKill')
  expect(rb.zombies.z2.fx).toBeUndefined()
})

// Replies to feedback, the bug tracker and the daily summary (2026-11-26).
test('inbox: replies, bug stages and the daily summary', async () => {
  const { sendFeedback, inboxState, replyFeedback, setBugStage, seenReply, dailySummary, summaryText } = await import('../api/_lib/inbox.js')
  const db = fakeServerDb()
  const t0 = Date.UTC(2026, 10, 26, 20, 0) // 12:00 in Los Angeles
  await sendFeedback(db, { pid: 'ME0001', nick: 'Ann', kind: 'idea', text: 'More pets please' }, t0)
  await sendFeedback(db, { pid: 'ME0002', nick: 'Bo', kind: 'bug', text: 'Fell through the floor' }, t0 + 1)
  let { feedback } = await inboxState(db)
  const idea = feedback.find((f) => f.kind === 'idea')
  const bug = feedback.find((f) => f.kind === 'bug')
  expect(bug.stage).toBe('new')
  expect(idea.stage).toBe(null)
  // Empty or bad replies are refused.
  await expect(replyFeedback(db, { id: idea.id }, t0)).rejects.toMatchObject({ status: 400 })
  await expect(replyFeedback(db, { id: idea.id, tpl: 'nope' }, t0)).rejects.toMatchObject({ status: 400 })
  await expect(replyFeedback(db, { id: 'missing', text: 'hi' }, t0)).rejects.toMatchObject({ status: 404 })
  // A reply: the player sees it once, the message moves to Done.
  await replyFeedback(db, { id: idea.id, tpl: 'added', text: 'Coming <soon>' }, t0 + 10)
  let cfg = await publicConfig(db, { pid: 'ME0001' })
  expect(cfg.replies).toEqual([expect.objectContaining({ tpl: 'added', text: 'Coming soon', orig: 'More pets please' })])
  expect((await publicConfig(db, { pid: 'ME0002' })).replies).toEqual([])
  await seenReply(db, { pid: 'ME0001', id: cfg.replies[0].id })
  expect((await publicConfig(db, { pid: 'ME0001' })).replies).toEqual([])
  ;({ feedback } = await inboxState(db))
  expect(feedback.find((f) => f.id === idea.id)).toMatchObject({ done: true, reply: { tpl: 'added', text: 'Coming soon' } })
  // Bug tracker: Working keeps it open, Fixed tells the player once.
  await expect(setBugStage(db, { id: idea.id, stage: 'fixed' })).rejects.toMatchObject({ status: 400 })
  await setBugStage(db, { id: bug.id, stage: 'working' }, t0 + 20)
  ;({ feedback } = await inboxState(db))
  expect(feedback.find((f) => f.id === bug.id)).toMatchObject({ stage: 'working', done: false })
  expect((await setBugStage(db, { id: bug.id, stage: 'fixed' }, t0 + 30)).told).toBe(true)
  expect((await setBugStage(db, { id: bug.id, stage: 'fixed' }, t0 + 40)).told).toBe(false)
  cfg = await publicConfig(db, { pid: 'ME0002' })
  expect(cfg.replies).toEqual([expect.objectContaining({ tpl: 'fixed' })])
  ;({ feedback } = await inboxState(db))
  expect(feedback.find((f) => f.id === bug.id)).toMatchObject({ stage: 'fixed', done: true })
  // Every admin action is wired and writes a history line.
  await ADMIN_ACTIONS.feedbackReply(db, { id: bug.id, text: 'Thanks again' })
  await ADMIN_ACTIONS.bugStage(db, { id: bug.id, stage: 'new' })
  // Daily summary: counts only, once a day after 9am Los Angeles time.
  const text = summaryText(await db.get('feedback'), {}, {}, t0 + 100)
  expect(text).toContain('Feedback: 2 (💡 1 ideas, 🐞 1 bugs, 0 other)')
  expect(text).toContain('Bugs not fixed yet: 1')
  // Game speed line (2026-11-26).
  const { speedLine } = await import('../api/_lib/playStats.js')
  expect(speedLine(null)).toBe('⚡ Speed: no data yet')
  expect(speedLine({ g: { load: { 'phone-s2-4': 3, 'computer-s0-2': 2 }, fps: { 'phone-balanced-f20-29': 1, 'phone-balanced-f60up': 3 } } })).toBe('⚡ Speed: loads in 2-4s (usual) · choppy games (under 30 fps): phones 25%')
  expect(summaryText({}, {}, {}, t0, () => false, 'SPEED')).toContain('\nSPEED')
  const hook = process.env.DISCORD_ALERT_WEBHOOK
  const realFetch = globalThis.fetch
  const sent = []
  process.env.DISCORD_ALERT_WEBHOOK = 'https://discord.com/api/webhooks/1/x'
  globalThis.fetch = async (url, init) => { sent.push(init.body); return { ok: true } }
  try {
    expect((await dailySummary(db, Date.UTC(2026, 10, 27, 15, 0))).sent).toBe(false) // 7am LA
    expect((await dailySummary(db, Date.UTC(2026, 10, 27, 18, 0))).sent).toBe(true) // 10am LA
    expect((await dailySummary(db, Date.UTC(2026, 10, 27, 23, 0))).sent).toBe(false) // same day
    expect((await dailySummary(db, Date.UTC(2026, 10, 28, 18, 0))).sent).toBe(true) // next day
    expect(sent.length).toBe(2)
    expect(sent[0]).toContain('Daily summary')
  } finally {
    globalThis.fetch = realFetch
    if (hook === undefined) delete process.env.DISCORD_ALERT_WEBHOOK
    else process.env.DISCORD_ALERT_WEBHOOK = hook
  }
})

// Uptime history + weekly report (2026-11-26): site-check heartbeats,
// outages vs missed checks, the "back up" post and the Monday report.
test('uptime heartbeats and the weekly report', async () => {
  const { heartbeat, uptimeReport, backUpText, minutesText } = await import('../api/_lib/uptime.js')
  const { weeklyReport, weeklyPreview, weeklyText, change } = await import('../api/_lib/weekly.js')
  const db = fakeServerDb()
  const MIN = 60000
  const t0 = Date.UTC(2026, 10, 30, 20, 0) // Mon Nov 30, 12:00 in Los Angeles
  const hook = process.env.DISCORD_ALERT_WEBHOOK
  const realFetch = globalThis.fetch
  const sent = []
  process.env.DISCORD_ALERT_WEBHOOK = 'https://discord.com/api/webhooks/1/x'
  globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body).content); return { ok: true } }
  try {
    expect(await heartbeat(db, {}, t0)).toMatchObject({ beat: true })
    // Two pokes within a minute count once; `back` on a short gap is ignored.
    expect(await heartbeat(db, { back: true }, t0 + 30000)).toMatchObject({ beat: false })
    expect(await heartbeat(db, { back: true }, t0 + 5 * MIN)).toEqual({ ok: true, beat: true })
    expect(await heartbeat(db, {}, t0 + 10 * MIN)).toEqual({ ok: true, beat: true })
    // A late GitHub run: a missed check, not down time, no post.
    expect(await heartbeat(db, {}, t0 + 50 * MIN)).toMatchObject({ missed: 40 })
    // A real outage: back after 30 minutes -> one "back up" post.
    expect(await heartbeat(db, { back: true }, t0 + 80 * MIN)).toMatchObject({ outage: 30, reported: true })
    // The same outage told again: already reported, no second post.
    expect(await heartbeat(db, { back: true }, t0 + 80.5 * MIN)).toEqual({ ok: true, beat: false, reported: true })
    expect(sent.length).toBe(1)
    expect(sent[0]).toContain('back up** - down for about 30 min')
    expect(sent[0]).toContain('1 outage.')
    const rep = await uptimeReport(db, t0 + 81 * MIN)
    expect(rep.outages).toEqual([{ from: t0 + 50 * MIN, to: t0 + 80 * MIN }])
    expect(rep.missed).toEqual([{ from: t0 + 10 * MIN, to: t0 + 50 * MIN }])
    expect(rep.days.length).toBe(30)
    expect(rep.days.at(-1)).toMatchObject({ day: '2026-11-30', checks: 5, down: 30 })
    expect(rep.up7).toBe('99.7%')
    expect(minutesText(125)).toBe('2 h 5 min')
    expect(backUpText(0, 90 * MIN, {}, 90 * MIN)).toContain('0 outages')
    // Weekly report: Mondays after 9am Los Angeles time, once.
    sent.length = 0
    expect(change(12, 10)).toBe('▲ 20%')
    expect(change(5, 10)).toBe('▼ 50%')
    expect(change(3, 0)).toBe('▲ new')
    expect(change(4, 4)).toBe('same')
    const day = (n) => new Date(t0 - (14 - n) * 86400000).toISOString().slice(0, 10)
    await db.update({ [`stats/${day(0)}`]: { g: { sum: { players: 7, runs: 2 }, back: { new: 3 } } }, [`stats/${day(13)}`]: { g: { sum: { players: 14, runs: 5 }, back: { new: 1, d1: 2 } } } })
    await db.update({ 'feedback/a': { kind: 'bug', at: t0 - 86400000 }, 'feedback/b': { kind: 'idea', at: t0 - 10 * 86400000 } })
    const text = (await weeklyPreview(db, t0)).text
    expect(text).toContain('Weekly report** (Nov 23 - Nov 29 vs Nov 16 - Nov 22)')
    expect(text).toContain('Players a day (average): **2** (▲ 100%, was 1)')
    expect(text).toContain('New players: **1** (▼ 67%, was 3)')
    expect(text).toContain('Players coming back: **2** (▲ new, was 0)')
    expect(text).toContain('Feedback: **1** (same, was 1) - 💡 0 ideas, 🐞 1 bugs')
    expect(text).toContain('Uptime: **100%**')
    expect(weeklyText({ days: Array(14).fill('2026-11-01'), stats: Array(14).fill({}), outages: { 1: { from: t0 - 61 * MIN, to: t0 - MIN } } }, t0)).toContain('99.4%** (was 100%) - 1 outage, down 1 h in all (was 0)')
    expect((await weeklyReport(db, Date.UTC(2026, 10, 30, 15, 0))).sent).toBe(false) // Monday 7am LA
    expect((await weeklyReport(db, Date.UTC(2026, 11, 1, 18, 0))).sent).toBe(false) // Tuesday
    expect((await weeklyReport(db, t0)).sent).toBe(true)
    expect((await weeklyReport(db, t0 + 60 * MIN)).sent).toBe(false) // same Monday
    expect((await weeklyReport(db, t0 + 7 * 86400000)).sent).toBe(true) // next Monday
    expect(sent.length).toBe(2)
    // Wired into the owner's admin actions.
    expect((await ADMIN_ACTIONS.uptime(db)).days.length).toBe(30)
    expect((await ADMIN_ACTIONS.weeklyPreview(db)).text).toContain('Weekly report')
  } finally {
    globalThis.fetch = realFetch
    if (hook === undefined) delete process.env.DISCORD_ALERT_WEBHOOK
    else process.env.DISCORD_ALERT_WEBHOOK = hook
  }
})

// Auto-mod (2026-11-26): rude feedback/reports get a `rude` flag for the
// owner's tools, and alerts leave the words out.
test('auto-mod: flags rude feedback and reports, hides them in alerts', async () => {
  const { sendFeedback, inboxState, summaryText } = await import('../api/_lib/inbox.js')
  const { rudeChecker, cleanWords } = await import('../api/_lib/autoMod.js')
  // The game's list, stand-in letters, whole words only, own words too.
  const plain = rudeChecker([])
  expect(plain('what a sh1t game')).toBe(true)
  expect(plain('$HIT')).toBe(true)
  expect(plain('my class is great', 'peacock', 'Dickens')).toBe(false)
  expect(plain('shithead')).toBe(true)
  expect(cleanWords(['  Big  Noob ', 'big noob', 'x', '<b>', 7, 'pomme-de-terre'])).toEqual(['big noob', 'pomme-de-terre'])
  expect(rudeChecker(['big noob'])('you BIG   noob')).toBe(true)

  const db = fakeServerDb()
  const t0 = Date.UTC(2026, 10, 26, 20, 0)
  const sent = []
  const hook = process.env.DISCORD_ALERT_WEBHOOK
  const realFetch = globalThis.fetch
  process.env.DISCORD_ALERT_WEBHOOK = 'https://discord.com/api/webhooks/1/x'
  globalThis.fetch = async (url, init) => {
    if (init.body instanceof FormData) sent.push({ ...JSON.parse(init.body.get('payload_json')), files: [...init.body.values()].filter((v) => typeof v !== 'string').map((f) => f.name) })
    else sent.push(JSON.parse(init.body))
    return { ok: true }
  }
  const pic = `data:image/png;base64,${Buffer.from('fake picture bytes').toString('base64')}`
  try {
    await sendFeedback(db, { pid: 'ME0001', nick: 'Ann', kind: 'idea', text: 'More pets please' }, t0)
    await sendFeedback(db, { pid: 'ME0002', nick: 'Bo', kind: 'bug', text: 'this f*cking game', images: [pic] }, t0 + 1)
    await sendFeedback(db, { pid: 'ME0003', nick: 'shithead', kind: 'other', text: 'hello there' }, t0 + 2)
    expect(sent[0].content).toContain('More pets please')
    expect(sent[1].content).not.toMatch(/f\*cking/)
    expect(sent[1].content).toContain('Hidden by auto-mod')
    expect(sent[1].files).toEqual(['SPOILER_picture-1.png'])
    expect(sent[2].content).toContain('(name hidden) #ME0003')
    expect(sent[2].content).not.toContain('shithead')
    let s = await inboxState(db)
    expect(s.feedback.filter((f) => f.rude).map((f) => f.pid).sort()).toEqual(['ME0002', 'ME0003'])
    expect(s.autoMod.words).toEqual([])
    // The owner's own words count from then on, old messages too; the
    // history line doesn't repeat them.
    await ADMIN_ACTIONS.autoModWords(db, { words: ['pets'] })
    s = await inboxState(db)
    expect(s.autoMod.words).toEqual(['pets'])
    expect(s.feedback.find((f) => f.pid === 'ME0001').rude).toBe(true)
    expect(JSON.stringify(await db.get('adminLog'))).not.toContain('pets')
    await expect(ADMIN_ACTIONS.autoModWords(db, { words: 'pets' })).rejects.toMatchObject({ status: 400 })
    await ADMIN_ACTIONS.autoModWords(db, { words: [] })
    expect((await inboxState(db)).feedback.find((f) => f.pid === 'ME0001').rude).toBeUndefined()
    // Player reports: flagged in the owner's list and the player card.
    await reportPlayer(db, { target: 'BAD123', targetName: 'Rude', by: 'ME0001', byName: 'Me', where: 'global', text: 'called me a wanker' }, t0 + 10)
    await reportPlayer(db, { target: 'BAD124', targetName: 'Bo', by: 'ME0001', byName: 'Me', where: 'global', text: 'spamming' }, t0 + 11)
    expect(sent.at(-2).content).toContain('Hidden by auto-mod')
    expect(sent.at(-2).content).not.toContain('wanker')
    expect(sent.at(-1).content).toContain('spamming')
    const a = await adminState(db, null, t0 + 20)
    expect(a.playerReports.find((r) => r.target === 'BAD123').rude).toBe(true)
    expect(a.playerReports.find((r) => r.target === 'BAD124').rude).toBeUndefined()
    expect((await playerCard(db, null, 'BAD123', t0 + 20)).reportsAgainst[0].rude).toBe(true)
    // Daily summary: counts how many were hidden.
    const text = summaryText(await db.get('feedback'), await db.get('playerReports'), {}, t0 + 100, rudeChecker([]))
    expect(text).toContain('🙈 2 hidden by auto-mod')
    expect(text).toContain('Player reports: 2 · 🙈 1 hidden by auto-mod')
  } finally {
    globalThis.fetch = realFetch
    if (hook === undefined) delete process.env.DISCORD_ALERT_WEBHOOK
    else process.env.DISCORD_ALERT_WEBHOOK = hook
  }
})

// Leaderboard cleanup, the cheat alarm and the chat viewer (2026-11-26).
test('leaderboard cleanup: hide, cheat alarm, chat viewer', async () => {
  const lb = await import('../api/_lib/leaderboardAdmin.js')
  const { ACHIEVEMENTS } = await import('../src/game/Achievements.js')
  const db = fakeServerDb()
  const t0 = Date.UTC(2026, 10, 26, 20, 0)
  // Impossible scores give reasons; normal ones don't.
  expect(lb.cheatReasons({ bestNight: 12, bestKills: 300, bestKillStreak: 40, achievementCount: 10 })).toEqual([])
  expect(lb.cheatReasons({ achievementCount: ACHIEVEMENTS.length + 1 }).length).toBe(1)
  expect(lb.cheatReasons({ bestNight: 2, bestKills: 5000 }).length).toBe(1)
  expect(lb.cheatReasons({ bestKills: 10, bestKillStreak: 50 }).length).toBe(1)
  expect(lb.cheatReasons({ speedrunMs: 5000, parkourMs: 3000 }).length).toBe(2)

  // A pretend Firestore: two players on the boards, one cheater.
  const rows = [
    { uid: 'cheater01', name: 'Cheaty', pid: 'CHEAT1', bestNight: 999, bestKills: 50 },
    { uid: 'honest001', name: 'Honest', pid: 'GOOD01', bestNight: 20, bestKills: 400 },
  ]
  const deleted = []
  const fs = {
    topBy: async () => rows,
    accountsByPid: async (pid) => rows.filter((r) => r.pid === pid).map((r) => ({ uid: r.uid, nickname: r.name })),
    recentChat: async (room) => (room === 'globalChat' ? [{ id: 'msg000001', uid: 'cheater01', nick: 'Cheaty', text: 'hello', at: t0 }, { id: 'msg000002', uid: 'gayzTeam', nick: 'Tazbot.io Team', text: 'hi all', at: t0 }] : []),
    boardRowsByUids: async (uids) => rows.filter((r) => uids.includes(r.uid)),
    deleteChat: async (room, id) => deleted.push(`${room}/${id}`),
  }
  // The scan saves one alert, and the same score never alerts twice.
  expect((await lb.cheatScan(db, fs, t0)).found).toBe(1)
  expect((await lb.cheatScan(db, fs, t0 + 1000)).scanned).toBe(false) // too soon
  expect((await lb.runCheatScan(db, fs, t0 + 2000)).found).toBe(0)
  let st = await lb.leaderboardState(db, fs, t0)
  expect(st.alerts.map((a) => a.pid)).toEqual(['CHEAT1'])
  expect(st.boards[0].rows.find((r) => r.uid === 'cheater01').why.length).toBeGreaterThan(0)
  // A new impossible score alerts again.
  rows[0].bestNight = 1000
  expect((await lb.runCheatScan(db, fs, t0 + 3000)).found).toBe(1)

  // Hide by Player ID: every game is told, and the scan skips them.
  await ADMIN_ACTIONS.lbHide(db, { pid: 'CHEAT1', why: 'night 999' }, fs)
  expect((await publicConfig(db, {})).hidden.players).toEqual(['cheater01'])
  rows[0].bestNight = 998
  expect((await lb.runCheatScan(db, fs, t0 + 4000)).found).toBe(0)
  st = await lb.leaderboardState(db, fs, t0)
  expect(st.hidden[0]).toMatchObject({ uid: 'cheater01', pid: 'CHEAT1', why: 'night 999' })
  await expect(lb.hideFromBoards(db, fs, { pid: 'NOBODY1' })).rejects.toMatchObject({ status: 404 })
  await expect(lb.hideFromBoards(db, fs, { uid: 'x' })).rejects.toMatchObject({ status: 400 })
  // Un-hide puts them back; dismissing removes the alert.
  await ADMIN_ACTIONS.lbUnhide(db, { uid: 'cheater01' }, fs)
  expect((await publicConfig(db, {})).hidden.players).toEqual([])
  await ADMIN_ACTIONS.cheatDismiss(db, { id: st.alerts[0].id }, fs)
  expect((await lb.leaderboardState(db, fs, t0)).alerts.length).toBe(st.alerts.length - 1)

  // Chat: Player IDs filled in, the team's own line marked, delete works.
  const chat = await ADMIN_ACTIONS.chat(db, {}, fs)
  const msgs = chat.rooms.find((r) => r.room === 'globalChat').messages
  expect(msgs[0]).toMatchObject({ pid: 'CHEAT1', staff: false, rude: false })
  expect(msgs[1].staff).toBe(true)
  await ADMIN_ACTIONS.chatDelete(db, { room: 'globalChat', id: 'msg000001', nick: 'Cheaty', text: 'hello' }, fs)
  expect(deleted).toEqual(['globalChat/msg000001'])
  await expect(ADMIN_ACTIONS.chatDelete(db, { room: 'clanChat', id: 'msg000001' }, fs)).rejects.toMatchObject({ status: 400 })
  // Every change is in the history.
  const log = Object.values((await db.get('adminLog')) || {}).map((l) => l.text).join('\n')
  expect(log).toContain('Hid')
  expect(log).toContain('Deleted a chat message by Cheaty')
})

// Player story (2026-11-27): one timeline from what's already stored.
test('player story: one timeline of everything about a player', async () => {
  const { playerStory } = await import('../api/_lib/playerStory.js')
  const db = fakeServerDb()
  const t0 = Date.UTC(2026, 10, 27, 20, 0)
  await reportPlayer(db, { target: 'STORY1', targetName: 'Storey', by: 'OTHER1', byName: 'Other', where: 'server', text: 'spamming' }, t0)
  await warnPlayer(db, { pid: 'STORY1', text: 'Be nice', nick: 'Storey' }, t0 + 1000)
  await ADMIN_ACTIONS.warn(db, { pid: 'STORY1', text: 'Second one', nick: 'Storey' }, null)
  await ADMIN_ACTIONS.giveTo(db, { pid: 'STORY1', coins: 50, nick: 'Storey' }, null)
  await ADMIN_ACTIONS.warn(db, { pid: 'STORY12', text: 'Someone else', nick: 'X' }, null)
  await db.update({ 'pidIps/STORY1/abcdefghijklmnopqrst': t0 + 5000, 'feedback/f1': { kind: 'bug', text: 'it broke', pid: 'STORY1', nick: 'Storey', at: t0 + 6000 }, 'idChanges/OLDONE1': { to: 'STORY1', at: t0 - 1000 } })
  const fs = {
    accountsByPid: async () => [{ uid: 'storyuid1', nickname: 'Storey', bestNight: 7, lastActiveAt: t0 + 7000 }],
    chatByUid: async (room) => (room === 'globalChat' ? [{ id: 'm1', uid: 'storyuid1', nick: 'Storey', text: 'hello all', at: t0 + 8000 }] : []),
  }
  const s = await playerStory(db, fs, { pid: 'STORY1' }, t0 + 9000)
  const texts = s.events.map((e) => e.text)
  // Newest first, every source there.
  expect(s.events.map((e) => e.at)).toEqual([...s.events.map((e) => e.at)].sort((a, b) => b - a))
  expect(s.events[s.events.length - 1].text).toContain('#OLDONE1')
  expect(texts).toContain('Reported by Other (not signed in with that ID) (server)')
  expect(texts).toContain('Said in in-game chat')
  expect(texts).toContain('Last opened the game')
  expect(texts).toContain('Sent feedback (bug)')
  expect(texts.some((t) => t.startsWith('Gift for Storey #STORY1'))).toBe(true)
  expect(texts.some((t) => t.includes('best wave 7'))).toBe(true)
  // The logged warning shows once; the unlogged one still shows; nobody else's.
  expect(texts.filter((t) => t.startsWith('Warned')).length).toBe(2)
  expect(texts.some((t) => t.includes('STORY12'))).toBe(false)
  expect(s.lastSeen).toBe(t0 + 5000)
  await expect(playerStory(db, null, { pid: 'bad id!' })).rejects.toMatchObject({ status: 400 })
  // Through the admin door, without Firestore.
  expect((await ADMIN_ACTIONS.story(db, { pid: 'STORY1' }, null)).events.length).toBeGreaterThan(3)
})

// Read Chat Aloud (ChatVoice.js): off at first; the speaker button turns
// it on (and ticks Settings > Audio); then other players' new messages
// are read out, mine and muted players' never.
test('chat: Read Chat Aloud reads new messages once the speaker button turns it on', async ({ page }) => {
  await page.addInitScript(() => {
    window.__spoken = []
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: { speak: (u) => { window.__spoken.push(u.text); setTimeout(() => u.onend?.(), 0) }, cancel: () => {} },
    })
  })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    const btn = document.getElementById('server-chat-voice-btn')
    out.def = g.settings.readChatAloud
    out.shown = !btn.hidden
    g._chatVoiceCheck('voicetest', [{ id: 'old', nickname: 'Sam', text: 'old news' }])
    g._chatVoiceCheck('voicetest', [{ id: 'm1', nickname: 'Sam', text: 'too early' }])
    out.offSaid = window.__spoken.length
    btn.click()
    out.on = g.settings.readChatAloud
    out.ticked = document.getElementById('ms-read-chat-aloud')?.checked
    out.pressed = btn.getAttribute('aria-pressed')
    g.settings.mutedChatPlayers = ['Grump']
    g._chatVoiceCheck('voicetest', [
      { id: 'm2', nickname: 'Sam', text: 'hi' },
      { id: 'm3', nickname: g.settings.nickname, text: 'mine' },
      { id: 'm4', nickname: 'Grump', text: 'muted' },
    ])
    await new Promise((res) => setTimeout(res, 50))
    out.said = [...window.__spoken]
    btn.click()
    out.off = g.settings.readChatAloud
    g._chatVoiceCheck('voicetest', [{ id: 'm5', nickname: 'Sam', text: 'quiet now' }])
    out.saidAfter = window.__spoken.length
    return out
  })
  expect(r.def).toBe(false)
  expect(r.shown).toBe(true)
  expect(r.offSaid).toBe(0)
  expect(r.on).toBe(true)
  expect(r.ticked).toBe(true)
  expect(r.pressed).toBe('true')
  expect(r.said).toEqual(['Sam says: hi'])
  expect(r.off).toBe(false)
  expect(r.saidAfter).toBe(1)
})
