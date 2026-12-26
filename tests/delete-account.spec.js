import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'
import { ME, FRIEND, MY_PID, FRIEND_PID, MY_NAME, worldBefore, worldAfter, serverBefore } from './deleteAccountWorld.js'
import { accountCall, runDeletes, WAIT_DAYS, SETTLE_MS, FRESH_MS } from '../api/_lib/deleteAccount.js'
import { setRoleLookupForTests } from '../api/_lib/roles.js'

// Delete My Account (2026-12-25). The same world is also deleted on Google's
// own emulator with the real server code: scripts/check-delete-account.mjs.
const DAY = 86400000
const NOW = 1_800_000_000_000

const token = (uid, at) => `x.${Buffer.from(JSON.stringify({ user_id: uid, auth_time: Math.floor(at / 1000) })).toString('base64url')}.x`
const uidOf = async (tok) => JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString()).user_id

// firestoreRest.js's part of deleting, on a plain list of docs.
function fakeFs(world) {
  const docs = new Map(Object.entries(structuredClone(world)))
  const inColl = (path, coll) => path.split('/').length === coll.split('/').length + 1 && path.startsWith(`${coll}/`)
  const fs = {
    docs,
    signedOut: [],
    deleted: [],
    calls: 0,
    async find({ parent = '', coll, field = '', value = '', prefix = '', fields = [], limit = 100, group = false }) {
      fs.calls++
      const full = parent ? `${parent}/${coll}` : coll
      return [...docs]
        .filter(([p]) => (group ? p.split('/').at(-2) === coll : inColl(p, full)))
        .filter(([p, d]) => (!field || d[field] === value) && (!prefix || p.split('/').pop().startsWith(prefix)))
        .slice(0, limit)
        .map(([path, d]) => ({ path, id: path.split('/').pop(), data: Object.fromEntries(fields.map((f) => [f, d[f] ?? null])) }))
    },
    async idsOf(coll, tok = '', size = 40) {
      const ids = [...new Set([...docs.keys()].filter((p) => p.startsWith(`${coll}/`)).map((p) => p.split('/')[1]))].sort().filter((id) => id > tok)
      return { ids: ids.slice(0, size), next: ids.length > size ? ids[size - 1] : '' }
    },
    async readDoc(path, fields) { const d = docs.get(path); return d ? Object.fromEntries(fields.map((f) => [f, d[f] ?? null])) : null },
    async removeDocs(paths) { for (const p of paths) docs.delete(p) },
    async patchDoc(path, data) { if (docs.has(path)) docs.set(path, { ...docs.get(path), ...data }) },
    async playerIdOwner(id) { return docs.get(`playerIds/${id}`)?.uid || null },
    async accountsByPid(pid) { return [...docs].filter(([p, d]) => inColl(p, 'leaderboard') && d.playerId === pid).map(([p]) => ({ uid: p.split('/')[1] })) },
    async deleteSignIn(uid) { fs.deleted.push(uid) },
    async signOutEverywhere(uid) { fs.signedOut.push(uid) },
  }
  return fs
}

test('asking: a fresh sign-in, 14 days, and signing in takes it back', async () => {
  setRoleLookupForTests(uidOf)
  const db = fakeServerDb()
  const fs = fakeFs({})
  const call = (what, { at = NOW, signedIn = at, uid = 'player1' } = {}) => accountCall(db, fs, { tok: token(uid, signedIn), do: what }, at)
  expect(await call('status')).toEqual({ ok: true, due: 0, going: false })
  // Somebody at a computer that was left signed in can't.
  await expect(call('ask', { signedIn: NOW - FRESH_MS - 1000 })).rejects.toMatchObject({ status: 403, code: 'sign-in-again' })
  await expect(accountCall(db, fs, { tok: 'aaaaaaaaaaaa.bbb.ccc', do: 'ask' }, NOW)).rejects.toMatchObject({ status: 401 })
  await expect(accountCall(db, fs, { do: 'ask' }, NOW)).rejects.toMatchObject({ status: 401 })
  await expect(accountCall(db, null, { tok: token('player1', NOW), do: 'ask' }, NOW)).rejects.toMatchObject({ status: 503 })
  await expect(call('delete-now')).rejects.toMatchObject({ status: 400 })
  expect(db.root.accountDeletes).toBeUndefined()

  const due = NOW + WAIT_DAYS * DAY
  expect(await call('ask')).toEqual({ ok: true, due })
  expect(fs.signedOut).toEqual(['player1'])
  // Asking again doesn't start the 14 days over.
  expect(await call('ask', { at: NOW + DAY })).toEqual({ ok: true, due })
  expect(await call('status', { at: NOW + DAY })).toEqual({ ok: true, due, going: false })
  expect(await call('status', { uid: 'other' })).toEqual({ ok: true, due: 0, going: false })
  await runDeletes(db, fs, due - 1000)
  expect(fs.deleted).toEqual([])
  // Kept: nothing happens on the day.
  expect(await call('keep', { at: due - 1000 })).toEqual({ ok: true })
  await runDeletes(db, fs, due + DAY)
  expect(fs.deleted).toEqual([])
  expect(Object.keys(db.root.accountDeletes || {})).toEqual([])
  // Too late once it started.
  await call('ask')
  await runDeletes(db, fs, due)
  expect(fs.deleted).toEqual(['player1'])
  await expect(call('keep', { at: due + 1000 })).rejects.toMatchObject({ status: 409, code: 'going' })
  expect(await call('status', { at: due + 1000 })).toMatchObject({ going: true })
})

test('everything goes, and nothing of anybody else', async () => {
  const db = fakeServerDb()
  Object.assign(db.root, serverBefore(NOW))
  const fs = fakeFs(worldBefore())
  // First only the sign-in: an open page can still write for an hour.
  await runDeletes(db, fs, NOW)
  expect(fs.deleted).toEqual([ME])
  await runDeletes(db, fs, NOW + SETTLE_MS - 1000)
  expect(fs.docs.has(`saves/${ME}`)).toBe(true)
  // Then the rest, in as many goes as it takes (no time at all = the
  // smallest pieces).
  let goes = 0
  while (db.root.accountDeletes?.[ME] && goes < 200) {
    await runDeletes(db, fs, NOW + SETTLE_MS + goes * 600000, goes % 2 ? 0 : 1)
    goes++
  }
  expect(goes).toBeGreaterThan(3)
  expect(Object.fromEntries([...fs.docs].sort())).toEqual(Object.fromEntries(Object.entries(worldAfter()).sort()))
  expect(fs.deleted).toEqual([ME, ME])

  const left = JSON.stringify(db.root)
  for (const mine of [ME, MY_PID, MY_NAME]) expect(left).not.toContain(mine)
  const r = db.root
  expect(r.playerReports).toEqual({ r2: { target: FRIEND_PID, targetName: 'Fred', by: '', byName: 'Deleted Player', text: 'rude' }, r3: { target: FRIEND_PID, targetName: 'Fred', by: 'OLDID1', byName: 'x' } })
  expect(r.roles[FRIEND_PID].uids).toEqual({ [FRIEND]: true })
  expect(r.roleUids).toEqual({ [FRIEND]: FRIEND_PID })
  expect(r.playerGifts[FRIEND_PID]).toEqual({ g: { coins: 5 } })
  expect(r.feedback.f2.nick).toBe('Fred')
  expect(r.pollVotes).toEqual({ p: { [FRIEND_PID]: 1 }, q: { [FRIEND]: 1 } })
  expect(r.giftCodesUsed).toEqual({ CODE: { [FRIEND_PID]: 1 }, NEWER: { [FRIEND]: 1 } })
  expect(r.idOwners).toEqual({ [FRIEND_PID]: FRIEND })
  for (const box of ['codeTries', 'feedbackLimits', 'reportLimits']) expect(r[box]).toEqual({ [`u_${FRIEND}`]: { n: 1 } })
  expect(r.liveConfig.motd).toEqual({ start: 1 })
})

test('a ban stays, and somebody else\'s Player ID is left alone', async () => {
  const run = async (db, fs, uid) => {
    for (let i = 0; i < 100 && db.root.accountDeletes?.[uid]; i++) await runDeletes(db, fs, NOW + i * SETTLE_MS)
    expect(db.root.accountDeletes?.[uid]).toBeUndefined()
  }
  let db = fakeServerDb()
  Object.assign(db.root, serverBefore(NOW), { bans: { [MY_PID]: { until: 0, reason: 'cheating', nick: MY_NAME } }, mutes: { [MY_PID]: { until: NOW - 5 } } })
  let fs = fakeFs({ ...worldBefore(), [`chatMutes/${ME}`]: { until: 0, at: 1 } })
  await run(db, fs, ME)
  expect(db.root.bans[MY_PID].reason).toBe('cheating')
  expect(db.root.mutes).toEqual({})
  expect(db.root.playerNotes[MY_PID]).toEqual({ text: 'x' })
  expect(db.root.playerReports.r1.target).toBe(MY_PID)
  expect(db.root.pidIps[MY_PID]).toBeUndefined()
  expect(fs.docs.has(`chatMutes/${ME}`)).toBe(true)

  // An account that wrote a friend's ID on its own leaderboard entry.
  for (const claimed of [true, false]) {
    db = fakeServerDb()
    Object.assign(db.root, serverBefore(NOW), { accountDeletes: { thief: { at: 1, due: NOW - 1 } } })
    fs = fakeFs({ 'leaderboard/thief': { playerId: FRIEND_PID }, [`leaderboard/${FRIEND}`]: { playerId: FRIEND_PID }, ...(claimed ? { [`playerIds/${FRIEND_PID}`]: { uid: FRIEND } } : {}), 'discordLinks/888': { playerId: FRIEND_PID } })
    await run(db, fs, 'thief')
    // (Firebase keeps no empty folders, the pretend one does.)
    const kept = (root) => Object.fromEntries(Object.entries(root).filter(([k, v]) => k !== 'accountDeletes' && Object.keys(v).length))
    expect(kept(db.root)).toEqual(kept(serverBefore(NOW)))
    expect(fs.docs.has('discordLinks/888')).toBe(true)
    expect(fs.docs.has('leaderboard/thief')).toBe(false)
  }
})

test('trouble with one account: tried again, the others go on', async () => {
  const db = fakeServerDb()
  db.root.accountDeletes = { bad: { at: 1, due: NOW - 2 }, good: { at: 1, due: NOW - 1 } }
  const fs = fakeFs({ 'saves/bad': { updatedAt: 1 }, 'saves/good': { updatedAt: 1 } })
  const real = fs.deleteSignIn
  fs.deleteSignIn = async (uid) => { if (uid === 'bad') throw new Error('auth 403 no'); return real(uid) }
  await runDeletes(db, fs, NOW)
  await runDeletes(db, fs, NOW + SETTLE_MS)
  expect(Object.keys(db.root.accountDeletes)).toEqual(['bad'])
  expect(db.root.accountDeletes.bad).toMatchObject({ err: 'auth 403 no', errAt: NOW })
  expect([...fs.docs.keys()]).toEqual(['saves/bad'])
  fs.deleteSignIn = real
  await runDeletes(db, fs, NOW + 2 * SETTLE_MS)
  await runDeletes(db, fs, NOW + 4 * SETTLE_MS)
  expect(fs.docs.size).toBe(0)
  expect(db.root.accountDeletes).toEqual({})
})

// The page: a signed-in player with a pretend server.
async function signedInPage(page, { due = 0 } = {}) {
  await gotoAndWaitForGame(page)
  await page.evaluate(async (due) => {
    const g = window.__game
    await g._authReadyPromise
    window.__asked = []
    window.__due = due
    window.__roleTokenForTests = 'token-1234567890'
    window.__signInAgainForTests = async () => {
      if (window.__signInFails) throw Object.assign(new Error('x'), { code: window.__signInFails })
      return 'token-1234567890'
    }
    window.__liveConfigForTests = async (body) => {
      if (body.action !== 'account') return {}
      window.__asked.push(body.do)
      if (window.__serverFails) throw new Error(window.__serverFails)
      if (body.do === 'ask') window.__due = Date.now() + 14 * 86400000
      if (body.do === 'keep') window.__due = 0
      return { ok: true, due: window.__due, going: !!window.__going }
    }
    const saves = {}
    g.__cloudBackendForTests = {
      async fetchCloudSave(uid) { return saves[uid] || null },
      async pushCloudSaveIfUnchanged(uid, data) { if (window.__saveFails) throw new Error('offline'); saves[uid] = { data, modifiedTime: Date.now() }; return saves[uid].modifiedTime },
      async fetchBuildIndex() { if (window.__buildsFail) throw new Error('offline'); return {} },
    }
    window.__saves = saves
    g._cloudUid = 'player1'
    g._cloudProfile = { name: 'Player' }
    g._openProfilePanel()
  }, due)
}
const screen = '#delete-screen'

test('the button: type DELETE, sign in again, signed out', async ({ page }) => {
  await signedInPage(page)
  await page.locator('#profile-tab-hidden').click()
  await page.locator('#profile-delete-btn').scrollIntoViewIfNeeded()
  await page.locator('#profile-delete-btn').click()
  const yes = page.locator(`${screen} .voice-primary`)
  const box = page.locator(`${screen} .delete-word input`)
  await expect(page.locator(screen)).toBeVisible()
  await expect(yes).toBeDisabled()
  await box.fill('delet')
  await expect(yes).toBeDisabled()
  await box.fill('delete')
  await expect(yes).toBeEnabled()
  // Closing the sign-in window is fine, another account isn't.
  await page.evaluate(() => { window.__signInFails = 'auth/popup-closed-by-user' })
  await yes.click()
  await expect(yes).toBeEnabled()
  await expect(page.locator(`${screen} .delete-error`)).toHaveText('')
  await page.evaluate(() => { window.__signInFails = 'auth/user-mismatch' })
  await yes.click()
  await expect(page.locator(`${screen} .delete-error`)).toContainText('different account')
  expect(await page.evaluate(() => window.__asked)).toEqual([])
  // The server is away: still signed in.
  await page.evaluate(() => { window.__signInFails = ''; window.__serverFails = 'http-500' })
  await yes.click()
  await expect(page.locator(`${screen} .delete-error`)).toContainText('nothing was deleted')
  expect(await page.evaluate(() => window.__game._cloudUid)).toBe('player1')
  // Cancel, then for real. The progress on this device stays.
  await page.evaluate(() => { window.__serverFails = ''; localStorage.setItem('gayz-test-progress', '1') })
  await page.locator(`${screen} .voice-secondary`).click()
  await expect(page.locator(screen)).toHaveCount(0)
  await page.locator('#profile-delete-btn').click()
  await page.locator(`${screen} .delete-word input`).fill('DELETE')
  await page.locator(`${screen} .voice-primary`).click()
  await expect(page.locator(`${screen} h2`)).toHaveText('Your account will be deleted')
  expect(await page.evaluate(() => [window.__game._cloudUid, localStorage.getItem('gayz-test-progress')])).toEqual([null, '1'])
  await page.locator(`${screen} .voice-primary`).click()
  await expect(page.locator(screen)).toHaveCount(0)
  await expect(page.locator('#profile-delete-btn')).toBeHidden()
})

test('the tick box: saved online first, then erased here', async ({ page }) => {
  await signedInPage(page)
  await page.evaluate(() => { window.__saveFails = true; localStorage.setItem('gayz-test-progress', '1') })
  await page.evaluate(() => document.getElementById('profile-delete-btn').click())
  const yes = page.locator(`${screen} .voice-primary`)
  await page.locator(`${screen} .delete-tick input`).check()
  await page.locator(`${screen} .delete-word input`).fill('DELETE')
  await yes.click()
  await expect(page.locator(`${screen} .delete-error`)).toContainText('saved online first')
  expect(await page.evaluate(() => [window.__asked, localStorage.getItem('gayz-test-progress')])).toEqual([[], '1'])
  // The save went online but the Map Editor builds didn't: still nothing erased.
  await page.evaluate(() => { window.__saveFails = false; window.__buildsFail = true })
  await yes.click()
  await expect.poll(() => page.evaluate(() => window.__game._cloudBuildsFailed)).toBe(true)
  await expect(page.locator(`${screen} .delete-error`)).toContainText('saved online first')
  expect(await page.evaluate(() => [window.__asked, localStorage.getItem('gayz-test-progress')])).toEqual([[], '1'])
  await page.evaluate(() => { window.__buildsFail = false })
  await yes.click()
  await expect(page.locator(`${screen} h2`)).toHaveText('Your account will be deleted')
  expect(await page.evaluate(() => [window.__saves.player1.data['gayz-test-progress'], localStorage.getItem('gayz-test-progress')])).toEqual(['1', null])
  await Promise.all([page.waitForEvent('load'), yes.click()])
  await page.waitForFunction(() => !!window.__game)
  expect(await page.evaluate(() => localStorage.getItem('gayz-test-progress'))).toBeNull()
})

test('signing in while it waits: keep it or not', async ({ page }) => {
  await signedInPage(page, { due: Date.UTC(2027, 0, 8, 20) })
  const ask = () => page.evaluate(() => { window.__game._askIfDeleting('player1', true) })
  await ask()
  await expect(page.locator(`${screen} .maintenance-text`)).toContainText('January 8, 2027')
  // No internet: it says so and stays.
  await page.evaluate(() => { window.__serverFails = 'http-500' })
  await page.locator(`${screen} .voice-primary`).click()
  await expect(page.locator(`${screen} .delete-error`)).toContainText("didn't work")
  await page.evaluate(() => { window.__serverFails = '' })
  await page.locator(`${screen} .voice-primary`).click()
  await expect(page.locator(screen)).toHaveCount(0)
  expect(await page.evaluate(() => [window.__game._cloudUid, window.__due])).toEqual(['player1', 0])
  // A plain no is remembered for the day; a sign-in always asks.
  await ask()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('gayz-delete-checked'))).toContain('player1')
  const n = await page.evaluate(() => window.__asked.length)
  await ask()
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => window.__asked.length)).toBe(n)
  // Still Delete It signs out again.
  await page.evaluate(() => { window.__due = Date.now() + 1e9; window.__game._askIfDeleting('player1', false) })
  await page.locator(`${screen} .voice-secondary`).click()
  await expect.poll(() => page.evaluate(() => window.__game._cloudUid)).toBeNull()
})
