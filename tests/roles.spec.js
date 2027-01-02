import { test, expect } from '@playwright/test'
import { fakeServerDb } from './fakeServerDb.js'
import { gotoAndWaitForGame } from './helpers.js'
import { publicConfig, adminState, ADMIN_ACTIONS, BACKUP_PATHS, reportPlayer } from '../api/_lib/admin.js'
import { staffCall, hideRoles, claimVip, linkAccount, serverBadges, setRoleLookupForTests, LINK_CODE_MS } from '../api/_lib/roles.js'
import { CLAIM_MS, soundFile } from '../api/_lib/staffTools.js'
import { playerPass } from '../api/_lib/testSite.js'
import { ROLE_LIST, ROLE_GLYPHS, powersOf, shownRoleIds, cleanRoleIds } from '../src/game/RoleList.js'
import { joinServer, createServer } from '../api/_lib/servers.js'

// 2026-12-20: player roles - badges beside names, the Staff page, VIP by gems.
const A = ADMIN_ACTIONS
// Tokens are just "token-for-<uid>" here.
setRoleLookupForTests(async (tok) => (String(tok).startsWith('token-for-') ? String(tok).slice(10) : null))
const fs = (accounts = {}, saves = {}) => ({
  accountsByPid: async (pid) => (accounts[pid] || []).map((uid) => ({ uid })),
  readSave: async (uid) => (saves[uid] ? { data: { 'gayz-shop-progress': JSON.stringify({ gems: saves[uid] }) } } : null),
  setChatMute: async () => {},
  clearChatMute: async () => {},
})

// What really happens: the Staff page shows a code, the owner types it in.
async function link(db, F, uid, pid) {
  const r = await staffCall(db, F, { tok: `token-for-${uid}`, do: 'list', pid })
  return A.roleLink(db, { pid, code: r.link.code }, F)
}

test('role list: every role has a picture, a colour and a known shape', () => {
  expect(ROLE_LIST.length).toBeGreaterThan(15)
  for (const r of ROLE_LIST) {
    expect(ROLE_GLYPHS[r.glyph], r.id).toBeTruthy()
    expect(r.color).toMatch(/^#[0-9a-f]{6}$/)
  }
  // Staff badges can't hide, except the owner's.
  expect(ROLE_LIST.filter((r) => r.staff && r.canHide).map((r) => r.id)).toEqual(['owner'])
  expect(shownRoleIds(['vip', 'mod', 'owner'], ['mod', 'vip', 'owner'])).toEqual(['mod'])
  expect(cleanRoleIds(['vip', 'nope', 'mod', 'vip'])).toEqual(['mod', 'vip'])
  const p = powersOf(['helper'])
  expect(p.warn || p.kick || p.mute.length || p.ban.length).toBeFalsy()
  expect(powersOf(['mod']).ban).not.toContain(0)
  expect(powersOf(['admin']).ban).toContain(0)
})

test('roles: give, public badges, hiding, staff powers, reports, VIP by gems', async () => {
  const db = fakeServerDb()
  const F = fs({ OWNR1: ['uOwner'], MODD1: ['uMod'], HELP1: ['uHelp'], BADD1: ['uBad'], VIPP1: ['uVip'] }, { uVip: 2500, uPoor: 10 })
  expect(BACKUP_PATHS).toEqual(expect.arrayContaining(['roles', 'roleUids', 'roleSettings', 'reportStaff']))

  // The owner's tools.
  await expect(A.roleSet(db, { pid: 'x', roles: ['mod'] }, F)).rejects.toThrow()
  await expect(A.roleSet(db, { pid: 'CUST1', roles: ['custom'], custom: { name: 'King' } }, F)).rejects.toThrow()
  await A.roleSet(db, { pid: 'OWNR1', roles: ['owner'], nick: 'Boss' }, F)
  await A.roleSet(db, { pid: 'MODD1', roles: ['mod', 'vip'], nick: 'Sam' }, F)
  await A.roleSet(db, { pid: 'HELP1', roles: ['helper'], nick: 'Kim' }, F)
  await A.roleSet(db, { pid: 'CUST1', roles: ['custom'], custom: { name: 'Zombie King', icon: 'skull', color: '#00ff00' }, nick: 'Zed' }, F)
  await link(db, F, 'uOwner', 'OWNR1')
  await link(db, F, 'uMod', 'MODD1')
  await link(db, F, 'uHelp', 'HELP1')
  const st = await A.roles(db)
  expect(st.list.map((r) => r.pid)).toEqual(['OWNR1', 'MODD1', 'HELP1', 'CUST1'])
  expect(st.list.find((r) => r.pid === 'CUST1').custom).toEqual({ name: 'Zombie King', icon: 'skull', color: '#00ff00' })
  expect(st.settings).toEqual({ vipOn: true, vipGems: 2000 })

  // What every page gets: shown badges for all, the full record for me.
  let cfg = await publicConfig(db, { pid: 'MODD1' })
  expect(cfg.roles.find((r) => r.p === 'MODD1')).toEqual({ p: 'MODD1', u: ['uMod'], r: ['mod', 'vip'] })
  expect(cfg.roles.find((r) => r.p === 'CUST1').c.name).toBe('Zombie King')
  expect(cfg.myRoles).toMatchObject({ roles: ['mod', 'vip'], hidden: [], signedIn: true })

  // Hiding: only badges that may hide; nobody can hide someone else's.
  await expect(hideRoles(db, F, { tok: 'nope', hidden: ['vip'] })).rejects.toThrow()
  expect((await hideRoles(db, F, { tok: 'token-for-uMod', hidden: ['vip', 'mod'] })).hidden).toEqual(['vip'])
  cfg = await publicConfig(db, { pid: 'OWNR1' })
  expect(cfg.roles.find((r) => r.p === 'MODD1').r).toEqual(['mod'])
  await hideRoles(db, F, { tok: 'token-for-uOwner', hidden: ['owner'] })
  cfg = await publicConfig(db, { pid: 'OWNR1' })
  expect(cfg.roles.some((r) => r.p === 'OWNR1')).toBe(false)
  expect(cfg.myRoles.hidden).toEqual(['owner'])
  await hideRoles(db, F, { tok: 'token-for-uOwner', hidden: [] })
  // Changing roles keeps what they hid.
  await A.roleSet(db, { pid: 'MODD1', roles: ['mod', 'vip', 'tester'] }, F)
  expect((await publicConfig(db, { pid: 'MODD1' })).myRoles.hidden).toEqual(['vip'])

  // Server name tags: shown badges ride along.
  expect(await serverBadges(db, 'MODD1', 'token-for-uMod')).toEqual({ rl: ['mod', 'tester'] })
  expect(await serverBadges(db, 'NOBODY1', 'token-for-uMod')).toBe(null)
  // Only for the account they belong to: typing somebody's ID isn't enough.
  for (const tok of [undefined, '', 'nope', 'token-for-uStranger']) expect(await serverBadges(db, 'MODD1', tok)).toBe(null)
  const fake = await createServer(db, { name: 'Fake', nickname: 'Sam', pid: 'MODD1', tok: 'token-for-uStranger' })
  expect(db.root.servers[fake.serverId].players[fake.playerId].rl).toBeUndefined()
  const fakeJoin = await joinServer(db, { serverId: fake.serverId, nickname: 'Sam', pid: 'MODD1' })
  expect(db.root.servers[fake.serverId].players[fakeJoin.playerId].rl).toBeUndefined()
  // Owning the Player ID is enough for badges without powers, not for staff.
  await db.update({ 'idOwners/CUST1': 'uZed', 'idOwners/HELP1': 'uThief' })
  expect(await serverBadges(db, 'HELP1', 'token-for-uThief')).toBe(null)
  expect(await serverBadges(db, 'CUST1', 'token-for-uThief')).toBe(null)
  const made = await createServer(db, { name: 'Test', nickname: 'Sam', pid: 'MODD1', tok: 'token-for-uMod' })
  expect(db.root.servers[made.serverId].players[made.playerId].rl).toEqual(['mod', 'tester'])
  const joined = await joinServer(db, { serverId: made.serverId, nickname: 'Zed', pid: 'CUST1', tok: 'token-for-uZed' })
  expect(db.root.servers[made.serverId].players[joined.playerId].rc.name).toBe('Zombie King')

  // The Staff page: only a signed-in account with a team role gets in.
  await expect(staffCall(db, F, { tok: 'token-for-uStranger', do: 'list' })).rejects.toMatchObject({ code: 'no-role' })
  await expect(staffCall(db, F, { tok: 'bad', do: 'list' })).rejects.toMatchObject({ code: 'signin' })
  await A.roleSet(db, { pid: 'VIPP1', roles: ['vip'] }, F)
  await expect(staffCall(db, F, { tok: 'token-for-uVip', do: 'list' })).rejects.toMatchObject({ code: 'no-role' })

  // A helper reports; it lands in the same list as players' reports.
  await reportPlayer(db, { target: 'BADD1', targetName: 'Griefer', by: 'PLAY1', byName: 'Pat', text: 'swearing' })
  const sent = await staffCall(db, F, { tok: 'token-for-uHelp', do: 'report', target: 'BADD1', targetName: 'Griefer', text: 'saw it too' })
  let list = await staffCall(db, F, { tok: 'token-for-uMod', do: 'list' })
  expect(list.role).toBe('mod')
  expect(list.reports).toHaveLength(2)
  expect(list.reports.find((r) => r.id === sent.id)).toMatchObject({ byName: 'Kim', byRole: 'helper', count: 2 })
  // Helpers can't punish.
  await expect(staffCall(db, F, { tok: 'token-for-uHelp', do: 'warn', id: sent.id, note: 'stop' })).rejects.toMatchObject({ code: 'no-power' })
  await expect(staffCall(db, F, { tok: 'token-for-uHelp', do: 'ban', id: sent.id, minutes: 60 })).rejects.toMatchObject({ code: 'no-power' })
  // A mod: warn, mute, ban up to 7 days - not forever.
  await staffCall(db, F, { tok: 'token-for-uMod', do: 'warn', id: sent.id, note: 'Be nice in chat' })
  expect(Object.values(db.root.warnings.BADD1)[0].text).toBe('Be nice in chat')
  await staffCall(db, F, { tok: 'token-for-uMod', do: 'mute', id: sent.id, minutes: 1440 })
  expect(db.root.mutes.BADD1.until).toBeGreaterThan(Date.now())
  await expect(staffCall(db, F, { tok: 'token-for-uMod', do: 'ban', id: sent.id, minutes: 0 })).rejects.toMatchObject({ code: 'no-power' })
  await staffCall(db, F, { tok: 'token-for-uMod', do: 'ban', id: sent.id, minutes: 10080, note: 'griefing' })
  expect(db.root.bans.BADD1.reason).toBe('griefing')
  // Nobody acts on the same or a higher role, or on themselves.
  await expect(staffCall(db, F, { tok: 'token-for-uMod', do: 'kick', target: 'OWNR1' })).rejects.toMatchObject({ code: 'higher' })
  await expect(staffCall(db, F, { tok: 'token-for-uMod', do: 'kick', target: 'MODD1' })).rejects.toMatchObject({ code: 'self' })
  // The owner can.
  await staffCall(db, F, { tok: 'token-for-uOwner', do: 'kick', target: 'MODD1', targetName: 'Sam' })
  // Sending one on to the owner: marked, logged, on the owner's Reports tab.
  const first = list.reports.find((r) => r.id !== sent.id)
  await staffCall(db, F, { tok: 'token-for-uHelp', do: 'owner', id: first.id, note: 'too big for me' })
  list = await staffCall(db, F, { tok: 'token-for-uMod', do: 'list' })
  expect(list.reports.find((r) => r.id === first.id).mark).toMatchObject({ s: 'owner', byName: 'Kim', role: 'helper' })
  expect(list.reports.find((r) => r.id === sent.id).mark).toMatchObject({ s: 'done', what: 'ban' })
  expect(list.log.map((e) => e.what).sort()).toEqual(['ban', 'kick', 'mute', 'owner', 'report', 'warn'])
  const admin = await adminState(db, null)
  expect(admin.staffMarks[first.id].s).toBe('owner')
  expect(admin.history.some((h) => h.text.includes('[Staff] Sam (Moderator) banned Griefer for 7 days'))).toBe(true)
  // Dismissing a report also drops its mark.
  await A.dismissPlayerReport(db, { id: first.id })
  expect(db.root.reportStaff?.[first.id]).toBeUndefined()

  // VIP by gems: the saved gems decide, not what the page says.
  // Nobody ties their account to another Player ID's role (a staff role
  // given before that player signed in).
  await A.roleSet(db, { pid: 'WAIT1', roles: ['admin'] }, fs({}))
  expect(await claimVip(db, fs({}, { uRich: 9999 }), { tok: 'token-for-uRich', pid: 'WAIT1' })).toMatchObject({ ok: false, why: 'other-account' })
  expect(await claimVip(db, fs({ WAIT1: ['uRich'] }, { uRich: 9999 }), { tok: 'token-for-uRich', pid: 'WAIT1' })).toMatchObject({ ok: false, why: 'team' })
  expect((await A.roles(db)).list.find((r) => r.pid === 'WAIT1').uids).toEqual([])
  expect(await claimVip(db, fs({ POOR1: ['uPoor'] }, { uPoor: 10 }), { tok: 'token-for-uPoor', pid: 'POOR1' })).toMatchObject({ ok: false, why: 'not-yet' })
  await A.roleRemove(db, { pid: 'VIPP1' })
  expect(await claimVip(db, F, { tok: 'token-for-uVip', pid: 'VIPP1', nick: 'Rich' })).toMatchObject({ ok: true, vip: true })
  expect((await publicConfig(db, { pid: 'VIPP1' })).myRoles.roles).toEqual(['vip'])
  expect(await claimVip(db, F, { tok: 'token-for-uVip', pid: 'VIPP1' })).toMatchObject({ already: true })
  await A.roleSettings(db, { vipOn: false, vipGems: 100 })
  expect(await claimVip(db, fs({ POOR1: ['uPoor'] }, { uPoor: 10 }), { tok: 'token-for-uPoor', pid: 'POOR1' })).toMatchObject({ why: 'off' })
  await expect(A.roleSettings(db, { vipGems: 0 })).rejects.toThrow()

  // Taking roles away unlinks the account.
  await A.roleRemove(db, { pid: 'HELP1' })
  await expect(staffCall(db, F, { tok: 'token-for-uHelp', do: 'list' })).rejects.toMatchObject({ code: 'no-role' })
})

test('team roles work only on the account the owner linked', async () => {
  const db = fakeServerDb()
  // Two accounts say they have the same Player ID.
  const F = fs({ MODD1: ['uMod', 'uOther'], VIPP1: ['uVip'] }, { uOther: 9999 })
  const ask = (uid, more = {}) => staffCall(db, F, { tok: `token-for-${uid}`, do: 'list', pid: 'MODD1', ...more })
  expect(await A.roleSet(db, { pid: 'MODD1', roles: ['mod'], nick: 'Sam' }, F)).toMatchObject({ needsCode: true, accounts: 0 })
  expect((await publicConfig(db, { pid: 'MODD1' })).roles[0].u).toEqual([])

  // Nobody is in before the code: no reports, no powers, no test site.
  await reportPlayer(db, { target: 'BADD1', targetName: 'Griefer', by: 'PLAY1', byName: 'Pat', text: 'swearing' })
  const mine = await ask('uMod')
  const other = await ask('uOther')
  for (const r of [mine, other]) {
    expect(r.link.code).toMatch(/^\d{6}$/)
    expect(r.reports).toEqual([])
    expect(r.powers).toBeUndefined()
  }
  expect((await ask('uMod')).link.code).toBe(mine.link.code)
  await expect(ask('uOther', { do: 'ban', target: 'BADD1', minutes: 60 })).rejects.toMatchObject({ code: 'not-linked' })
  await expect(hideRoles(db, F, { tok: 'token-for-uOther', pid: 'MODD1', hidden: [] })).rejects.toMatchObject({ code: 'not-linked' })
  await expect(playerPass(db, F, { uid: 'uOther', pid: 'MODD1' })).rejects.toMatchObject({ code: 'not-linked' })

  // Wrong, old and other people's codes don't link.
  await expect(A.roleLink(db, { pid: 'MODD1', code: '12' }, F)).rejects.toMatchObject({ code: 'bad-code' })
  await expect(A.roleLink(db, { pid: 'NOPE1', code: mine.link.code }, F)).rejects.toMatchObject({ code: 'no-role' })
  await expect(linkAccount(db, F, { pid: 'MODD1', code: mine.link.code }, Date.now() + LINK_CODE_MS + 1000)).rejects.toMatchObject({ code: 'bad-code' })
  expect(await A.roleLink(db, { pid: 'MODD1', code: ` ${mine.link.code.slice(0, 3)} ${mine.link.code.slice(3)}` }, F)).toMatchObject({ ok: true })
  expect(db.root.roleAsks?.uOther).toBeUndefined()
  expect((await ask('uMod')).reports).toHaveLength(1)
  expect((await ask('uOther')).link.code).toBeTruthy()
  expect((await playerPass(db, F, { uid: 'uMod', pid: 'MODD1' })).url).toContain('#pass=')

  // Saving the roles again keeps the linked account and adds nobody.
  await A.roleSet(db, { pid: 'MODD1', roles: ['admin'], nick: 'Sam' }, F)
  expect((await A.roles(db)).list[0]).toMatchObject({ uids: ['uMod'], acc: { uid: 'uMod' } })
  expect((await ask('uOther')).reports).toEqual([])
  // Linking another account takes the first one's place.
  await A.roleLink(db, { pid: 'MODD1', code: (await ask('uOther')).link.code }, F)
  expect((await ask('uMod')).link.code).toBeTruthy()
  await A.roleRemove(db, { pid: 'MODD1' })
  await expect(ask('uOther')).rejects.toMatchObject({ code: 'no-role' })

  // An account on a badge doesn't come along when the player joins the team.
  await A.roleSet(db, { pid: 'VIPP1', roles: ['vip'] }, F)
  expect((await A.roles(db)).list[0].uids).toEqual(['uVip'])
  await A.roleSet(db, { pid: 'VIPP1', roles: ['vip', 'mod'] }, F)
  expect((await staffCall(db, F, { tok: 'token-for-uVip', do: 'list', pid: 'VIPP1' })).link.code).toBeTruthy()
  // Records from before codes existed need one too.
  db.root.roles.OLDD1 = { r: { admin: true }, uids: { uOld: true }, nick: 'Old', at: 1 }
  db.root.roleUids.uOld = 'OLDD1'
  expect((await staffCall(db, F, { tok: 'token-for-uOld', do: 'list' })).link.code).toBeTruthy()
  // Badges only, two accounts with that Player ID: neither gets it.
  const Two = fs({ BADG1: ['uA', 'uB'] })
  expect(await A.roleSet(db, { pid: 'BADG1', roles: ['tester'] }, Two)).toMatchObject({ accounts: 0 })
  await expect(hideRoles(db, Two, { tok: 'token-for-uA', pid: 'BADG1', hidden: [] })).rejects.toMatchObject({ code: 'no-role' })
})

test('roles in the game: badges in chat and leaderboards, Staff page buttons', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const sent = []
    const reports = [{ id: 'r1', target: 'BADD1', targetName: 'Griefer', byName: 'Kim', byRole: 'helper', where: 'staff', text: 'swearing', pics: 0, at: Date.now() - 60000, count: 1, mark: null }]
    window.__roleTokenForTests = 'tok-test'
    window.__liveConfigForTests = async (body) => {
      sent.push(body)
      if (body.action === 'staff' && window.__staffLinkForTests) return { ok: true, link: { code: '482193', until: Date.now() + 3600000 }, role: 'mod', reports: [], log: [] }
      if (body.action === 'staff') return { ok: true, role: 'mod', roles: ['mod', 'vip'], powers: { warn: true, close: true, owner: true, kick: true, mute: [60, 1440, 10080], ban: [60, 1440, 10080] }, reports, log: [] }
      if (body.action === 'roleHide') return { ok: true, hidden: body.hidden }
      if (body.action === 'vip') return { ok: false }
      return { events: {}, roles: [{ p: 'MODD1', u: ['uMod'], r: ['mod', 'vip'] }, { p: window.__game.settings.playerId, u: [], r: ['mod', 'vip'] }], myRoles: { roles: ['mod', 'vip'], hidden: [], custom: null, signedIn: true } }
    }
    await window.__game.__liveAsk()
    await new Promise((res) => setTimeout(res, 150))
    const chat = window.__game.__roleBadgesHtml({ uid: 'uMod' })
    const plain = window.__game.__roleBadgesHtml({ uid: 'uNobody' })
    const btn = document.getElementById('nav-staff-link')
    const btnShown = !btn.hidden
    const plate = document.querySelector('.nameplate-level')?.previousElementSibling?.className || ''
    const panel = document.getElementById('staff-panel')
    window.__staffLinkForTests = true
    window.__game.__openStaffPage()
    await new Promise((res) => setTimeout(res, 200))
    const code = panel.querySelector('.staff-link-code')?.textContent
    const codeButtons = panel.querySelectorAll('[data-staff-do]').length
    window.__staffLinkForTests = false
    panel.querySelector('[data-staff-refresh]').click()
    await new Promise((res) => setTimeout(res, 200))
    const box = panel.querySelector('.panel-box').getBoundingClientRect()
    const cards = panel.querySelectorAll('.staff-card').length
    const buttons = [...panel.querySelectorAll('[data-staff-do]')].map((b) => b.dataset.staffDo)
    panel.querySelector('.staff-note').value = 'Be nice'
    panel.querySelector('[data-staff-do="warn"]').click()
    await new Promise((res) => setTimeout(res, 200))
    document.getElementById('staff-tab-badges').click()
    const box2 = panel.querySelector('.panel-box').getBoundingClientRect()
    const vip = panel.querySelector('[data-staff-show="vip"]')
    vip.checked = false
    vip.dispatchEvent(new Event('change', { bubbles: true }))
    await new Promise((res) => setTimeout(res, 200))
    return { code, codeButtons, chat, plain, btnShown, plate, cards, buttons, sent: sent.filter((b) => b.action), sizes: [box.width, box.height, box2.width, box2.height] }
  })
  expect(r.chat).toContain('role-badge-mod')
  expect(r.chat).toContain('role-badge-vip')
  expect(r.plain).not.toContain('role-badge')
  expect(r.btnShown).toBe(true)
  expect(r.code).toBe('482193')
  expect(r.codeButtons).toBe(0)
  expect(r.plate).toContain('nameplate-badges')
  expect(r.cards).toBe(1)
  expect(r.buttons).toEqual(['warn', 'mute', 'kick', 'ban', 'close', 'owner'])
  expect(r.sent.find((b) => b.do === 'warn')).toMatchObject({ action: 'staff', tok: 'tok-test', id: 'r1', note: 'Be nice' })
  expect(r.sent.find((b) => b.action === 'roleHide')).toMatchObject({ hidden: ['vip'] })
  // The panel never changes size between tabs.
  expect(r.sizes[0]).toBe(r.sizes[2])
  expect(r.sizes[1]).toBe(r.sizes[3])
})

// 2026-12-30: I've Got This, Player's Past and Sound Vote (staffTools.js).
test('staff tools: taking a report, a player\'s past, the sound vote', async () => {
  const db = fakeServerDb()
  const F = fs({ MODD1: ['uMod'], MODD2: ['uMod2'], ADMN1: ['uAdmin'], VIPP1: ['uVip'] })
  for (const [pid, uid, role, nick] of [['MODD1', 'uMod', 'mod', 'Sam'], ['MODD2', 'uMod2', 'mod', 'Kim'], ['ADMN1', 'uAdmin', 'admin', 'Ada']]) {
    await A.roleSet(db, { pid, roles: [role], nick }, F)
    await link(db, F, uid, pid)
  }
  const as = (uid, body, now) => staffCall(db, F, { tok: `token-for-${uid}`, ...body }, now)
  await reportPlayer(db, { target: 'BADD1', targetName: 'Griefer', by: 'PLAY1', byName: 'Pat', text: 'swearing' })
  const id = (await as('uMod', { do: 'list' })).reports[0].id
  const claimFor = async (uid, now) => (await as(uid, { do: 'list' }, now)).reports.find((r) => r.id === id).claim

  // One person at a time; a higher role may still step in.
  await as('uMod', { do: 'claim', id })
  expect(await claimFor('uMod')).toMatchObject({ byName: 'Sam', mine: true, locked: false })
  expect(await claimFor('uMod2')).toMatchObject({ byName: 'Sam', mine: false, locked: true })
  expect(await claimFor('uAdmin')).toMatchObject({ mine: false, locked: false })
  expect(JSON.stringify(await claimFor('uMod2'))).not.toContain('MODD1')
  for (const body of [{ do: 'claim' }, { do: 'unclaim' }, { do: 'warn', note: 'x' }, { do: 'ban', minutes: 60 }, { do: 'close' }]) {
    await expect(as('uMod2', { id, ...body })).rejects.toMatchObject({ code: 'claimed' })
  }
  expect(db.root.bans?.BADD1).toBeUndefined()
  // It runs out by itself, and can be let go.
  expect(await claimFor('uMod2', Date.now() + CLAIM_MS + 1000)).toBe(null)
  await as('uMod', { do: 'unclaim', id })
  await as('uMod2', { do: 'claim', id })
  await as('uAdmin', { do: 'claim', id })
  await expect(as('uMod2', { do: 'close', id })).rejects.toMatchObject({ code: 'claimed' })
  await expect(as('uMod', { do: 'claim', id: 'nope' })).rejects.toMatchObject({ code: 'bad-request' })

  // The past: what the owner and the team did before, no private notes.
  await A.warn(db, { pid: 'BADD1', text: 'first warning', nick: 'Griefer' })
  await A.note(db, { pid: 'BADD1', text: 'SECRET NOTE' })
  await as('uAdmin', { do: 'mute', id, minutes: 60, note: 'spam' })
  expect(db.root.reportClaims?.[id]).toBeUndefined()
  const past = await as('uMod', { do: 'past', id })
  expect(past.warnings.map((w) => w.text)).toEqual(['first warning'])
  expect(past.mute).toMatchObject({ on: true, reason: 'spam' })
  expect(past.ban).toBe(null)
  expect(past.log.map((e) => e.what)).toEqual(['mute'])
  expect(JSON.stringify(past)).not.toContain('SECRET')
  expect((await as('uMod', { do: 'past', id }, Date.now() + 2 * 3600000)).mute.on).toBe(false)
  await expect(as('uMod', { do: 'past', target: 'BADD1' })).rejects.toMatchObject({ code: 'gone' })
  await reportPlayer(db, { target: 'ADMN1', targetName: 'Ada', by: 'PLAY2', byName: 'Lee', text: 'mean' })
  const boss = (await as('uMod', { do: 'list' })).reports.find((r) => r.target === 'ADMN1').id
  await expect(as('uMod', { do: 'past', id: boss })).rejects.toMatchObject({ code: 'higher' })

  // Sound Vote: closed until the owner starts it.
  expect((await as('uMod', { do: 'list' })).soundVote).toBe(false)
  await expect(as('uMod', { do: 'sounds' })).rejects.toMatchObject({ code: 'vote-over' })
  const groups = [{ title: 'Zombies', sub: 'Animals now', list: [{ id: 'moan1', name: 'Moan 1', old: true }, { id: 'door', name: 'Door' }, { id: '../x', name: 'Bad' }] }]
  await expect(A.soundVoteStart(db, { groups, from: 'http://localhost' })).rejects.toMatchObject({ code: 'bad-request' })
  await expect(A.soundVoteStart(db, { groups: [], from: 'https://sounds.vercel.app' })).rejects.toMatchObject({ code: 'bad-request' })
  expect(await A.soundVoteStart(db, { groups, from: 'https://sounds.vercel.app' })).toMatchObject({ sounds: 2 })
  const list = await as('uMod', { do: 'sounds' })
  expect(list.groups[0].list.map((s) => s.id)).toEqual(['moan1', 'door'])
  expect(JSON.stringify(list)).not.toContain('vercel')
  await as('uMod', { do: 'soundVote', id: 'moan1', choice: 'new' })
  await as('uMod', { do: 'soundVote', id: 'door', choice: 'none' })
  await as('uMod', { do: 'soundVote', id: 'door', choice: null })
  await as('uAdmin', { do: 'soundVote', id: 'moan1', choice: 'old' })
  for (const bad of [{ id: 'door', choice: 'old' }, { id: 'nope', choice: 'new' }, { id: 'moan1', choice: 'x' }]) await expect(as('uMod', { do: 'soundVote', ...bad })).rejects.toMatchObject({ code: 'bad-request' })
  await expect(as('uVip', { do: 'sounds' })).rejects.toMatchObject({ code: 'no-role' })
  expect((await as('uMod', { do: 'sounds' })).mine).toEqual({ moan1: 'new' })
  expect(await A.soundVote(db)).toMatchObject({ open: true, people: 2, votes: { moan1: { new: ['Sam'], old: ['Ada'] } } })

  // Files: only from the list, only sound, never too big.
  const asked = []
  const site = (type, body = 'abc') => async (url) => { asked.push(url); return new Response(body, { headers: { 'content-type': type } }) }
  expect((await soundFile(db, { id: 'moan1', which: 'old' }, site('audio/mpeg'))).mp3).toBe('YWJj')
  expect(asked).toEqual(['https://sounds.vercel.app/newsounds/moan1-old.mp3'])
  await expect(soundFile(db, { id: 'door', which: 'old' }, site('audio/mpeg'))).rejects.toMatchObject({ code: 'bad-request' })
  await expect(soundFile(db, { id: 'moan1', which: 'new' }, site('text/html'))).rejects.toMatchObject({ code: 'no-sound' })
  await expect(soundFile(db, { id: 'moan1', which: 'new' }, site('audio/mpeg', 'x'.repeat(400_001)))).rejects.toMatchObject({ code: 'no-sound' })

  // Stopping keeps the votes to look at; a new vote starts empty.
  await A.soundVoteStop(db)
  await expect(as('uMod', { do: 'soundVote', id: 'moan1', choice: 'old' })).rejects.toMatchObject({ code: 'vote-over' })
  expect(await A.soundVote(db)).toMatchObject({ open: false, people: 2 })
  await A.soundVoteStart(db, { groups, from: 'https://sounds.vercel.app' })
  expect(await A.soundVote(db)).toMatchObject({ open: true, people: 0, votes: {} })
})

for (const [size, viewport] of [['computer', { width: 1440, height: 900 }], ['phone', { width: 390, height: 780 }]]) {
  test(`staff tools on the Staff page (${size})`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await gotoAndWaitForGame(page)
    await page.evaluate(async () => {
      const sent = (window.__sent = [])
      const rep = (id, more) => ({ id, target: 'BADD1', targetName: 'Griefer', byName: 'Pat', byRole: '', where: 'chat', text: 'swearing', pics: 0, at: Date.now() - 60000, count: 1, mark: null, claim: null, ...more })
      const reports = [rep('r1'), rep('r2', { claim: { byName: 'Kim', role: 'mod', at: Date.now() - 60000, mine: false, locked: true } })]
      window.__roleTokenForTests = 'tok-test'
      window.__liveConfigForTests = async (body) => {
        sent.push(body)
        if (body.action !== 'staff') return { events: {}, roles: [], myRoles: { roles: ['mod'], hidden: [], custom: null, signedIn: true } }
        if (body.do === 'claim') { reports[0].claim = { byName: 'Me', role: 'mod', at: Date.now(), mine: true, locked: false }; return { ok: true } }
        if (body.do === 'past') return { ok: true, warnings: [{ text: '<b>bad words</b>', at: Date.now() - 86400000 }], mute: null, ban: { at: Date.now() - 86400000, until: 5, reason: 'griefing', on: false, kick: false }, log: [] }
        if (body.do === 'sounds') return { ok: true, groups: [{ title: 'Zombies', sub: '', list: [{ id: 'moan1', name: 'Moan 1', note: '', old: true }, { id: 'door', name: 'Door', note: '', old: false }] }], mine: {} }
        if (body.do === 'sound') return { ok: true, mp3: 'AAAA' }
        if (body.do === 'soundVote' && body.id === 'door') throw new Error('vote-over')
        if (body.do) return { ok: true, role: 'mod', roles: ['mod'], powers: { warn: true, close: true, owner: true, kick: true, mute: [60], ban: [60] }, reports, log: [], soundVote: true }
        return { ok: true }
      }
      HTMLMediaElement.prototype.play = async function () { window.__played = this.src }
      await window.__game.__liveAsk()
      window.__game.__openStaffPage()
    })
    const panel = page.locator('#staff-panel')
    const r1 = panel.locator('[data-staff-card="r1"]')
    const r2 = panel.locator('[data-staff-card="r2"]')
    await expect(r2).toContainText('Kim is on it')
    await expect(r2.locator('[data-staff-do], [data-staff-claim]')).toHaveCount(0)
    const box = await panel.locator('.panel-box').boundingBox()
    await r1.locator('.staff-note').fill('half typed')
    await r1.locator('[data-staff-claim]').click()
    await expect(r1).toContainText("You're on it")
    await expect(r1.locator('.staff-note')).toHaveValue('half typed')
    await r1.locator('[data-staff-past]').click()
    await expect(r1.locator('.staff-past')).toContainText('<b>bad words</b>')
    await expect(r1.locator('.staff-past')).toContainText('Banned (over)')

    await page.locator('#staff-tab-sounds').click()
    const moan = panel.locator('[data-sound="moan1"]')
    await moan.locator('[data-sound-play="new"]').click()
    await expect.poll(() => page.evaluate(() => window.__played)).toBe('data:audio/mpeg;base64,AAAA')
    await moan.locator('[data-sound-vote="new"]').click()
    await expect(moan.locator('[data-sound-vote="new"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#staff-sound-count')).toHaveText('1 of 2 voted')
    // The picked one looks picked, in both themes.
    for (const theme of ['ui-theme-clean', 'ui-theme-old']) {
      await page.evaluate((c) => { document.documentElement.classList.remove('ui-theme-old', 'ui-theme-clean'); document.documentElement.classList.add(c) }, theme)
      await expect(moan.locator('[data-sound-vote="new"]')).toHaveCSS('background-color', 'rgb(47, 125, 70)')
      await expect(moan.locator('[data-sound-vote="old"]')).not.toHaveCSS('background-color', 'rgb(47, 125, 70)')
    }
    // A vote that didn't save is put back.
    const door = panel.locator('[data-sound="door"]')
    await expect(door.locator('[data-sound-play="old"]')).toHaveCount(0)
    await door.locator('[data-sound-vote="new"]').click()
    await expect(page.locator('#staff-status')).toHaveText('This vote is over.')
    await expect(door.locator('[data-sound-vote="new"]')).toHaveAttribute('aria-pressed', 'false')
    expect(await panel.locator('.panel-box').boundingBox()).toEqual(box)
    expect(await panel.locator('#staff-page').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sounds-${size}.png` })
    if (process.env.SHOTS) { await page.locator('#staff-tab-reports').click(); await page.screenshot({ path: `${process.env.SHOTS}/reports-${size}.png` }) }
    const sent = await page.evaluate(() => window.__sent)
    expect(sent.find((b) => b.do === 'soundVote')).toMatchObject({ tok: 'tok-test', id: 'moan1', choice: 'new' })
  })
}
