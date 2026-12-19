// Ring Presets + Item Book (RingPresets.js, RingBook.js, 2026-12-19): two
// pages of the Ring Bag in Spin Ring games.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

async function startRingGame(page, bag = {}) {
  await gotoAndWaitForGame(page)
  await page.evaluate((b) => {
    const g = window.__game
    for (const k of ['gayz-ring-loadout', 'gayz-ring-parts', 'gayz-ring-presets', 'gayz-ring-book', 'gayz-play-saved-run']) localStorage.removeItem(k)
    localStorage.setItem('gayz-ring-bag', JSON.stringify(b))
    localStorage.setItem('gayz-ring-tutorial', '1')
    g.careerStats.totalRuns = 1
    g.settings.selectedGameMode = 'spinRing'
    g.playBtn.click()
  }, bag)
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
}

test('Ring Presets: save, name, swap back, ask before replacing, never items you lack', async ({ page }) => {
  await startRingGame(page, { 'cactus:rare': 2, 'magnet:epic': 1 })
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const RI = s.ring.constructor.lib
    const PR = s.ring.constructor.presets
    const ed = s.ringEditor
    const root = () => document.getElementById('play-ring-editor')
    const click = (sel) => root().querySelector(sel).click()
    const said = () => root().querySelector('.ring-ed-page-presets .ring-ed-preset-note').textContent
    const out = {}
    ed.open()
    out.noChips = root().querySelector('.ring-ed-chips').hidden
    const box = () => { const b = root().querySelector('.build-share-box').getBoundingClientRect(); return [b.width, b.height].map(Math.round).join('x') }
    const size = box()
    click('[data-ring="presets"]')
    out.sameSize = box() === size
    out.rows = root().querySelectorAll('.ring-preset').length
    const starters = s.ring.keys.join()
    click('[data-ring="preset-save"][data-i="0"]')
    const name = root().querySelector('.ring-preset-name[data-i="0"]')
    name.value = '<b>Tank</b>'
    name.dispatchEvent(new Event('change', { bubbles: true }))
    // An item picked up while you type must not wipe the box.
    ed.refresh()
    out.typingKept = name.isConnected
    // A second ring, saved in preset 2.
    ed._apply(['cactus:rare', 'cactus:rare', 'magnet:epic'])
    click('[data-ring="preset-save"][data-i="1"]')
    click('.ring-ed-page-presets [data-ring="back"]')
    const chips = [...root().querySelectorAll('.ring-ed-chip')]
    out.chips = chips.map((c) => c.textContent + (c.classList.contains('on') ? '*' : '')).join('|')
    out.noHtml = !root().querySelector('.ring-ed-chips b')
    chips[0].click()
    out.back = s.ring.keys.join() === starters && RI.loadLoadout().join() === starters
    // Replace asks first; another tap elsewhere forgets the question.
    click('[data-ring="presets"]')
    const second = () => PR.loadPresets()[1]?.keys.join()
    click('[data-ring="preset-save"][data-i="1"]')
    out.asked = second() === 'cactus:rare,cactus:rare,magnet:epic'
    click('[data-ring="preset-clear"][data-i="1"]')
    click('[data-ring="preset-save"][data-i="1"]')
    out.forgot = second() === 'cactus:rare,cactus:rare,magnet:epic'
    // One Cactus merged up, the Magnet gone: best spare copy, then empty.
    RI.saveBag({ 'cactus:rare': 1, 'cactus:epic': 1 })
    click('[data-ring="preset-use"][data-i="1"]')
    out.partly = s.ring.keys.join()
    out.said = /1/.test(said())
    // None of it left: the ring stays as it is.
    RI.saveBag({})
    ed._apply(['brick:common', '', ''])
    click('[data-ring="preset-use"][data-i="1"]')
    out.stays = s.ring.keys.join()
    click('[data-ring="preset-clear"][data-i="1"]')
    click('[data-ring="preset-clear"][data-i="1"]')
    out.cleared = second() === undefined
    // More slots saved than you have: the rest is left out.
    out.slots = JSON.stringify(PR.presetRing(['brick:common', '', '', 'sawblade:common'], {}, 3))
    // A damaged save.
    localStorage.setItem('gayz-ring-presets', '{"1":{"name":5,"ring":"brick:common,bad"},"2":{"ring":[1]},"3":null}')
    out.damaged = JSON.stringify(PR.loadPresets().slice(0, 3))
    localStorage.setItem('gayz-ring-presets', 'null')
    out.broken = PR.loadPresets().every((p) => p === null)
    // Nothing in the ring = nothing to save.
    ed._apply(['', '', ''])
    ed.render()
    out.emptyOff = root().querySelector('[data-ring="preset-save"]').disabled
    ed.close(false)
    return out
  })
  expect(r).toEqual({
    noChips: true, sameSize: true, rows: 6, typingKept: true, chips: '<b>Tank</b>|Preset 2*', noHtml: true, back: true,
    asked: true, forgot: true, partly: 'cactus:rare,cactus:epic,', said: true, stays: 'brick:common,,', cleared: true,
    slots: '{"keys":["brick:common","",""],"swapped":0,"missing":1}',
    damaged: '[{"name":"","keys":["brick:common",""]},null,null]', broken: true, emptyOff: true,
  })
})

test('Ring Item Book: fills for good, new-find message, one reward per full rarity, works in Spectate', async ({ page }) => {
  await startRingGame(page, { 'magnet:epic': 1 })
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const RI = s.ring.constructor.lib
    const BK = s.ring.constructor.book
    const SV = s.ring.constructor.salvage
    const ed = s.ringEditor
    const root = () => document.getElementById('play-ring-editor')
    const click = (sel) => root().querySelector(sel).click()
    const msg = () => document.getElementById('build-play-msg')?.textContent || ''
    const out = {}
    // Starters + the bag from before the book.
    out.start = [BK.BOOK_TOTAL, BK.bookCount()].join()
    // That old item is broken for Parts: still in the book.
    SV.salvage('magnet:epic', 1)
    out.kept = !RI.loadBag()['magnet:epic'] && !!RI.loadBook()['magnet:epic']
    // Picked up: the first one says so, the second doesn't.
    s.ringLoot._told = true
    const pick = () => { s.ringLoot._collect(s.ringLoot.spawn('icecube:uncommon', 0, 0, 0)); return msg().includes('Item Book') }
    out.told = [pick(), pick()].join()
    // Merging notes the new one.
    RI.addToBag('cactus:common', 5)
    RI.mergeItem('cactus:common')
    out.merged = !!RI.loadBook()['cactus:uncommon'] && !!RI.loadBook()['cactus:common']
    ed.open()
    const box = () => { const b = root().querySelector('.build-share-box').getBoundingClientRect(); return [b.width, b.height].map(Math.round).join('x') }
    const size = box()
    click('.ring-ed-book-btn')
    out.sameSize = box() === size
    out.slots = [root().querySelectorAll('.ring-book-slot').length, root().querySelectorAll('.ring-book-slot:not(.missing)').length].join()
    click('.ring-book-slot[data-key="brick:mythic"]')
    out.how = root().querySelector('.ring-book-info').textContent.includes('30,000')
    const claim = () => root().querySelector('[data-ring="book-claim"][data-r="common"]')
    out.notYet = claim().disabled
    for (const id of RI.ITEM_IDS) RI.addToBag(`${id}:common`)
    ed.refresh()
    out.ready = !claim().disabled
    const before = SV.loadParts()
    claim().click()
    out.paid = SV.loadParts() - before
    out.once = claim().disabled && BK.claimReward('common') === 0
    out.count = BK.bookCount() === root().querySelectorAll('.ring-book-slot:not(.missing)').length
    ed.close(false)
    localStorage.setItem('gayz-ring-book', '{"bad":1,"got:bad":1,"brick:rare":1}')
    out.damaged = Object.keys(RI.loadBook()).some((k) => k.includes('bad'))
    localStorage.setItem('gayz-ring-book', '[broken')
    out.broken = BK.bookCount() > 0
    // Spectate: the Ring Bag and the book still open.
    s.bm.spectate?.toggle?.()
    ed.open()
    click('.ring-ed-book-btn')
    out.spectate = ed.isOpen && ed.view === 'book'
    ed.close(false)
    return out
  })
  expect(r).toEqual({
    start: '54,4', kept: true, told: 'true,false', merged: true, sameSize: true, slots: '54,7', how: true,
    notYet: true, ready: true, paid: 25, once: true, count: true, damaged: false, broken: true, spectate: true,
  })
})

test('Cloud Save keeps both devices\' book finds and never mixes two rings', async () => {
  const { mergeSaves } = await import('../src/game/CloudMerge.js')
  const base = { 'gayz-ring-book': '{"brick:common":1}', 'gayz-ring-presets': '{"1":{"name":"","ring":"brick:common,,"}}' }
  const a = { 'gayz-ring-book': '{"brick:common":1,"brick:rare":1,"got:common":1}', 'gayz-ring-presets': '{"1":{"name":"","ring":"cactus:rare,,"}}' }
  const b = { 'gayz-ring-book': '{"brick:common":1,"magnet:epic":1,"got:common":1}', 'gayz-ring-presets': '{"1":{"name":"","ring":"magnet:epic,,"},"2":{"name":"B","ring":"brick:common"}}' }
  const m = mergeSaves(base, a, b, true)
  expect(JSON.parse(m['gayz-ring-book'])).toEqual({ 'brick:common': 1, 'brick:rare': 1, 'got:common': 1, 'magnet:epic': 1 })
  expect(JSON.parse(m['gayz-ring-presets'])).toEqual({ 1: { name: '', ring: 'cactus:rare,,' }, 2: { name: 'B', ring: 'brick:common' } })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })

  test('Presets and Item Book fit the screen both ways and work by tap', async ({ page }) => {
    await startRingGame(page, { 'icecube:rare': 1 })
    const check = (view) => page.evaluate((v) => {
      const box = document.querySelector('#play-ring-editor .build-share-box').getBoundingClientRect()
      const el = document.querySelector(`.ring-ed-page-${v}`)
      const inside = [...el.querySelectorAll('button, input')].filter((b) => b.offsetParent).every((b) => {
        const q = b.getBoundingClientRect()
        return q.left >= box.left - 1 && q.right <= box.right + 1
      })
      return box.top >= 0 && box.bottom <= innerHeight + 1 && inside && el.scrollWidth <= el.clientWidth + 1
    }, view)
    await page.evaluate(() => window.__game.buildMode.survival.ringEditor.open())
    const fits = []
    for (const size of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size)
      await page.tap('.ring-ed-page-ring [data-ring="presets"]')
      if (size.width > 400) await page.tap('[data-ring="preset-save"][data-i="0"]')
      fits.push(await check('presets'))
      await page.tap('.ring-ed-page-presets [data-ring="back"]')
      fits.push(await check('ring'))
      await page.tap('.ring-ed-book-btn')
      fits.push(await check('book'))
      await page.tap('.ring-book-slot[data-key="icecube:rare"]')
      await page.tap('.ring-ed-page-book [data-ring="back"]')
    }
    expect(fits).toEqual([true, true, true, true, true, true])
  })
})
