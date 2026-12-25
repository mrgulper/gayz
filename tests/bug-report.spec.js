// Report a Bug (2026-12-24): the server's side in memory (details, saved
// pictures, My Reports, bugs that look the same), and the page over a game.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { fakeServerDb } from './fakeServerDb.js'

const pic = (words) => `data:image/jpeg;base64,${Buffer.from(words).toString('base64')}`

test('a bug keeps its taps, its game and its pictures; only its sender can look it up', async () => {
  const { sendFeedback, inboxState, feedbackPics, deleteFeedback, myReports, setBugStage, replyFeedback, PICS_KEPT } = await import('../api/_lib/inbox.js')
  const db = fakeServerDb()
  const t0 = 5_000_000_000
  const info = { mode: 'classic', map: 'city, alone', wave: '7', fps: 24, junk: 'x', errors: ['boom at a.js:1 (5 s before)', 'two', 'three', 'four'] }
  const sent = await sendFeedback(db, { pid: 'ME0001', nick: 'Ann', kind: 'bug', text: 'Stuck in the wall', type: 'stuck', often: 'always', info, images: [pic('one'), 'junk', pic('two')] }, t0)
  expect(sent).toMatchObject({ ok: true, id: expect.any(String), key: expect.any(String) })
  const idea = await sendFeedback(db, { pid: 'ME0001', kind: 'idea', text: 'More pets', type: 'lag', often: 'once' }, t0 + 1)
  let list = (await inboxState(db, t0 + 2)).feedback
  const bug = list.find((f) => f.id === sent.id)
  expect(bug).toMatchObject({ type: 'stuck', often: 'always', pics: 2, info: { mode: 'classic', wave: '7', fps: '24' } })
  expect(bug.info.errors).toHaveLength(3)
  expect(bug.info.junk).toBeUndefined()
  // The sender's key never shows up in the owner's list.
  expect(JSON.stringify(list)).not.toContain(sent.key)
  expect(list.find((f) => f.id === idea.id)).toMatchObject({ type: null, often: null, pics: 0 })
  expect((await feedbackPics(db, { id: sent.id })).pics).toEqual([pic('one'), pic('two')])
  await expect(feedbackPics(db, { id: '../x' })).rejects.toMatchObject({ status: 400 })
  // Unknown taps never get in.
  const odd = await sendFeedback(db, { pid: 'ME0002', kind: 'bug', text: 'odd one', type: '<b>', often: 'never' }, t0 + 3)
  expect((await inboxState(db, t0)).feedback.find((f) => f.id === odd.id)).toMatchObject({ type: 'other', often: null })

  // My Reports: the right key, or nothing at all.
  const ask = (key) => myReports(db, { list: [{ id: sent.id, key }] }).then((r) => r.reports[0])
  expect(await ask(sent.key)).toEqual({ id: sent.id, stage: 'new', reply: null })
  await setBugStage(db, { id: sent.id, stage: 'working' }, t0 + 4)
  await replyFeedback(db, { id: idea.id, tpl: 'added' }, t0 + 5)
  expect((await ask(sent.key)).stage).toBe('working')
  expect((await myReports(db, { list: [idea] })).reports[0]).toMatchObject({ stage: null, reply: { tpl: 'added' } })
  expect(await ask('wrong-key-wrong-key')).toEqual({ id: sent.id, closed: true })
  expect((await myReports(db, { list: [{ id: sent.id }, { id: 'a/b', key: sent.key }, null] })).reports).toEqual([])
  expect((await myReports(db, {})).reports).toEqual([])

  // Deleting takes the pictures too; only the newest messages keep theirs.
  await deleteFeedback(db, { id: sent.id })
  expect(await db.get(`feedbackPics/${sent.id}`)).toBeFalsy()
  expect(await ask(sent.key)).toEqual({ id: sent.id, closed: true })
  const many = []
  for (let i = 0; i < PICS_KEPT + 2; i++) many.push(await sendFeedback(db, { pid: `P${1000 + i}`, kind: 'bug', text: `picture ${i}`, images: [pic(`p${i}`)] }, t0 + 100 + i))
  expect(Object.keys(await db.get('feedbackPics'))).toHaveLength(PICS_KEPT)
  list = (await inboxState(db, t0)).feedback
  expect(list.find((f) => f.id === many[0].id).pics).toBe(0)
  expect(list.find((f) => f.id === many.at(-1).id).pics).toBe(1)
})

test('bugs that look the same share a group', async () => {
  const { groupBugs } = await import('../api/_lib/bugGroups.js')
  const { sendFeedback, inboxState, setBugStage, feedbackApart } = await import('../api/_lib/inbox.js')
  const said = [
    ['a', 'stuck', 'I got stuck in the wall near the diner'],
    ['b', 'stuck', 'stuck inside a wall by the diner!!'],
    ['c', 'stuck', 'stuck in the elevator in the tower'],
    ['d', 'lost', 'lost all my coins after update'],
    ['e', 'lost', 'all my coins are gone after the update'],
    ['f', 'lost', 'my pets are gone'],
    ['g', '', 'broken'],
    ['h', '', 'it broke'],
    ['i', 'stuck', '卡在墙里出不来了'],
    ['j', 'stuck', '我卡在墙里了'],
  ].map(([id, type, text], i) => ({ id, type, text, at: i }))
  expect(groupBugs(said)).toEqual({ a: 'a', b: 'a', d: 'd', e: 'd', i: 'i', j: 'i' })
  // The same crash is the same bug, whatever the words.
  expect(groupBugs([{ id: 'x', text: 'screen went black', at: 1, crash: 'boom at a.js:1' }, { id: 'y', text: 'help', at: 2, crash: 'boom at a.js:1' }])).toEqual({ x: 'x', y: 'x' })
  // In the inbox: open bugs only, and one can be taken out by hand.
  const db = fakeServerDb()
  const send = (pid, text, at, errors) => sendFeedback(db, { pid, kind: 'bug', type: 'stuck', text, info: { errors } }, at)
  const one = await send('AAAA1', 'stuck in the wall by the diner', 1000)
  const two = await send('BBBB2', 'got stuck in a diner wall', 2000)
  const crash = await send('CCCC3', 'everything froze', 3000, ['boom at a.js:1 (5 s before)'])
  const crash2 = await send('DDDD4', 'black screen', 4000, ['boom at a.js:1 (2 min before)'])
  const groupOf = async (r) => (await inboxState(db, 5000)).feedback.find((f) => f.id === r.id).group
  expect(await groupOf(two)).toBe(one.id)
  expect(await groupOf(crash2)).toBe(crash.id)
  await feedbackApart(db, { id: two.id })
  expect(await groupOf(two)).toBeNull()
  await feedbackApart(db, { id: two.id, apart: false })
  expect(await groupOf(two)).toBe(one.id)
  await setBugStage(db, { id: one.id, stage: 'fixed' }, 6000)
  expect(await groupOf(two)).toBeNull()
})

test('Report a Bug from the pause menu: picture, details, taps, back to the game, My Reports', async ({ page }) => {
  await page.addInitScript(() => {
    window.__sent = []
    window.__playerVoiceForTests = async (body) => {
      window.__sent.push(body)
      if (body.action === 'myReports') return { reports: body.list.map((r) => ({ id: r.id, stage: 'working', reply: { tpl: '', text: 'On it!' } })) }
      return { ok: true, id: 'r1', key: 'k'.repeat(16) }
    }
  })
  await gotoAndWaitForGame(page)
  await page.evaluate(() => { localStorage.removeItem('gayz-play-saved-run'); window.__game.playBtn.click() })
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 90000 })
  await page.evaluate(() => {
    const g = window.__game
    const s = g.buildMode.survival
    s._pickWeapon('shotgun')
    s.wave = 7
    g.__bugLook()
    g.__reportError('kaboom', `${location.origin}/assets/index-x.js`, 7)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }))
    document.getElementById('play-pause-bug-btn').click()
  })
  const box = page.locator('#feedback-panel')
  await expect(box).toBeVisible()
  await expect(page.locator('#play-pause-menu')).toBeHidden()
  // On top of the game's own map, tips and crosshair, like the pause screen.
  expect(await page.evaluate(() => {
    const z = (id) => Number(getComputedStyle(document.getElementById(id)).zIndex)
    return z('feedback-panel') >= z('play-pause-menu') && z('feedback-panel') > z('build-play-hud')
  })).toBe(true)
  await expect(box.locator('.voice-kind.active')).toHaveAttribute('data-kind', 'bug')
  await expect(page.locator('#feedback-pics .feedback-pic')).toHaveCount(1)
  await expect(page.locator('#feedback-types .feedback-chip')).toHaveCount(7)
  await expect(page.locator('#feedback-details-text')).toContainText('wave: 7')
  // The picture really shows the game: more than one colour in it.
  const colours = await page.evaluate(async () => {
    const img = document.querySelector('#feedback-pics img')
    await img.decode()
    const c = document.createElement('canvas')
    c.width = c.height = 16
    const x = c.getContext('2d')
    x.drawImage(img, 0, 0, 16, 16)
    const d = x.getImageData(0, 0, 16, 16).data
    return new Set(Array.from({ length: 256 }, (_, i) => `${d[i * 4] >> 4},${d[i * 4 + 1] >> 4},${d[i * 4 + 2] >> 4}`)).size
  })
  expect(colours).toBeGreaterThan(3)
  // Typing never presses the game's keys (Tab = inventory, 1 = first slot).
  await page.locator('#feedback-text').focus()
  await page.keyboard.type('Stuck in a wall 123')
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => window.__game.buildMode.pickerOpen)).toBe(false)
  // Escape: back to the pause screen, still paused, the words kept.
  await page.keyboard.press('Escape')
  await expect(box).toBeHidden()
  await expect(page.locator('#play-pause-menu')).toBeVisible()
  expect(await page.evaluate(() => window.__game.buildMode.menuOpen)).toBe(true)
  await page.evaluate(() => document.getElementById('play-pause-bug-btn').click())
  expect(await page.locator('#feedback-text').inputValue()).toBe('Stuck in a wall 123')
  await expect(page.locator('#feedback-pics .feedback-pic')).toHaveCount(1)
  await box.locator('[data-val="stuck"]').click()
  await box.locator('[data-val="lag"]').click()
  await box.locator('[data-val="always"]').click()
  await expect(box.locator('.feedback-chip.active')).toHaveCount(2)
  await page.locator('#feedback-send').click()
  await expect(box).toBeHidden()
  await expect(page.locator('#play-pause-menu')).toBeVisible()
  await expect(page.locator('#play-pause-status')).toHaveText('Thanks! Your message was sent.')
  const sent = await page.evaluate(() => window.__sent.find((b) => b.action === 'feedback'))
  expect(sent).toMatchObject({ kind: 'bug', type: 'lag', often: 'always', text: 'Stuck in a wall 123', info: { where: 'in a game', wave: '7', weapon: 'shotgun', map: 'city, alone', errors: [expect.stringContaining('kaboom at index-x.js:7')] } })
  expect(sent.info.spot).toMatch(/^-?\d+, -?\d+, -?\d+$/)
  expect(sent.images).toHaveLength(1)
  // My Reports, from the homepage; a new bug there still knows that game.
  await page.evaluate(async () => {
    const g = window.__game
    document.getElementById('play-pause-leave-btn').click()
    await new Promise((res) => setTimeout(res, 300))
    g.__openFeedback('bug')
  })
  await expect(box).not.toHaveClass(/over-game/)
  await expect(page.locator('#feedback-details-text')).toContainText('where: homepage, game ended')
  await expect(page.locator('#feedback-details-text')).toContainText('wave: 7')
  await expect(page.locator('#feedback-pics .feedback-pic')).toHaveCount(0)
  const size = () => box.locator('.panel-box').evaluate((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] })
  const before = await size()
  await box.locator('.feedback-view[data-view="mine"]').click()
  await expect(page.locator('#feedback-mine .my-report')).toHaveCount(1)
  await expect(page.locator('#feedback-mine .my-report-stage')).toHaveText('Working on it')
  await expect(page.locator('#feedback-mine .my-report-reply')).toHaveText('The team said: On it!')
  await expect(page.locator('#feedback-new')).toBeHidden()
  // The panel never changes size.
  expect(await size()).toEqual(before)
  await page.keyboard.press('Escape')
  await expect(box).toBeHidden()
})
