// Loot Filter + Ring Pairs (LootFilter.js, RingPairs.js, 2026-12-19): both
// in the Ring Bag, Spin Ring games only.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

async function startRingGame(page, bag = {}) {
  await gotoAndWaitForGame(page)
  await page.evaluate((b) => {
    const g = window.__game
    for (const k of ['gayz-ring-loadout', 'gayz-ring-parts', 'gayz-ring-filter', 'gayz-ring-book', 'gayz-play-saved-run']) localStorage.removeItem(k)
    localStorage.setItem('gayz-ring-bag', JSON.stringify(b))
    localStorage.setItem('gayz-ring-tutorial', '1')
    g.careerStats.totalRuns = 1
    g.settings.selectedGameMode = 'spinRing'
    g.playBtn.click()
  }, bag)
  await page.waitForFunction(() => window.__game.buildMode?.survival?.active, null, { timeout: 60000 })
}

test('Loot Filter: ticked rarities break on pick-up, new items and unticked ones are kept', async ({ page }) => {
  await startRingGame(page, { 'magnet:common': 1, 'cactus:rare': 1 })
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const { lib: RI, salvage: SV, filter: LF } = s.ring.constructor
    const ed = s.ringEditor
    const root = () => document.getElementById('play-ring-editor')
    const out = {}
    const get = (key) => s.ringLoot._collect(s.ringLoot.spawn(key, 0, 1, 0))
    const have = (key) => RI.loadBag()[key] || 0
    const tick = (x) => root().querySelector(`[data-ring="filter"][data-r="${x}"]`)
    get('magnet:common')
    out.offKeeps = have('magnet:common')
    ed.open()
    root().querySelector('[data-ring="bench"]').click()
    out.choices = root().querySelectorAll('[data-ring="filter"]').length
    tick('common').click()
    out.ticked = tick('common').getAttribute('aria-pressed') + root().querySelectorAll('[data-ring="filter"].picked').length
    get('magnet:common')
    out.broke = [have('magnet:common'), SV.loadParts()].join()
    out.said = document.getElementById('build-play-msg').textContent.includes('+1')
    out.live = root().querySelector('.ring-bench-parts').textContent.includes('1')
    get('cactus:common') // never had one: kept, then the next one breaks
    get('cactus:common')
    out.firstKept = [have('cactus:common'), SV.loadParts()].join()
    get('cactus:rare')
    out.rareKept = have('cactus:rare')
    tick('rare').click()
    get('cactus:rare')
    out.rareBroke = [have('cactus:rare'), SV.loadParts()].join()
    // Building and the rest of the bag are left alone.
    SV.saveParts(10)
    SV.buildItem('cactus', 'common')
    out.built = have('cactus:common')
    tick('common').click()
    out.off = LF.loadFilter().join()
    LF.toggleFilter('mythic')
    localStorage.setItem('gayz-ring-filter', '{"mythic":1,"legendary":1,"rare":"1","common":1}')
    out.damaged = LF.loadFilter().join()
    localStorage.setItem('gayz-ring-filter', '[broken')
    out.broken = LF.loadFilter().length
    return out
  })
  expect(r).toEqual({
    offKeeps: 2, choices: 4, ticked: 'true1', broke: '2,1', said: true, live: true, firstKept: '1,2',
    rareKept: 2, rareBroke: '2,18', built: 2, off: 'rare', damaged: 'common', broken: 0,
  })
})

test('Ring Pairs: neighbours get a bonus, the ring wraps round, shown in the bag and on the bar', async ({ page }) => {
  await startRingGame(page, { 'icecube:common': 2, 'battery:common': 2, 'firecracker:common': 1, 'shield:common': 1, 'magnet:common': 1, 'cactus:common': 1 })
  const r = await page.evaluate(() => {
    const s = window.__game.buildMode.survival
    const { pairs: RP, lib: RI } = s.ring.constructor
    const ed = s.ringEditor
    const q = (sel) => document.querySelector(`#play-ring-editor ${sel}`)
    const out = {}
    ed.open()
    out.starters = s.ring.pairs.length
    out.hint = q('.ring-ed-pairs').classList.contains('on')
    ed._apply(['icecube:common', 'battery:common', ''])
    const def = (id) => s.ring.items.find((i) => i.id === id).def
    out.zap = [def('battery').zap, RI.itemStats('battery', 'common').zap].join()
    out.toast = document.getElementById('build-play-msg').textContent.includes('Cold Snap')
    out.glow = document.querySelectorAll('#play-ring-bar .ring-pair').length
    ed.pickSlot(1)
    out.line = q('.ring-ed-pairs').classList.contains('on')
    out.lines = [...document.querySelectorAll('#play-ring-editor .ring-ed-pair-line')].map((e) => e.classList.contains('on')).join()
    // Last slot next to the first; not over a gap.
    const on = (...k) => RP.activePairs(k.map((x) => (x ? `${x}:rare` : ''))).join()
    out.wraps = on('icecube', '', '', 'battery')
    out.gap = on('icecube', '', 'battery', '')
    out.once = RP.slotPairs(['battery:rare', 'icecube:rare', 'battery:rare', ''])[1].join()
    // Every pair changes exactly what its text says.
    const ids = Object.keys(RI.RING_ITEMS)
    out.two = ids.every((i) => RP.pairsOf(i).length === 2)
    out.better = Object.entries(RP.PAIRS).filter(([id, p]) => {
      const st = RI.itemStats(p.to, 'common')
      const up = RP.withPairs(st, [id])
      const f = Object.keys({ ...p.mult, ...p.add })[0]
      return (p.a === p.to || p.b === p.to) && (f === 'reload' ? up[f] < st[f] : up[f] > st[f])
    }).length
    // A set and a pair together.
    RI.addToBag('battery:common', 3)
    const ST = s.ring.constructor.sets
    out.both = RP.withPairs(ST.withSet(RI.itemStats('battery', 'common')), ['coldSnap']).zap
    out.same = JSON.stringify(RP.withPairs(RI.itemStats('brick', 'common'), [])) === JSON.stringify(RI.itemStats('brick', 'common'))
    ed._apply(['brick:common', 'sawblade:common', 'bandage:common'])
    out.gone = [s.ring.pairs.length, document.querySelectorAll('#play-ring-bar .ring-pair').length].join()
    return out
  })
  expect(r).toEqual({
    starters: 0, hint: false, zap: '3,2', toast: true, glow: 2, line: true, lines: 'true,false',
    wraps: 'coldSnap', gap: '', once: 'coldSnap', two: true, better: 9, both: 4, same: true, gone: '0,0',
  })
})

test('Cloud Save: the newest device decides the Loot Filter', async () => {
  const { mergeSaves } = await import('../src/game/CloudMerge.js')
  const k = 'gayz-ring-filter'
  const m = (local) => JSON.parse(mergeSaves({ [k]: '{"common":1,"rare":0}' }, { [k]: '{"common":0,"rare":0}' }, { [k]: '{"common":1,"rare":1}' }, local)[k])
  expect(m(true)).toEqual({ common: 0, rare: 1 })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })

  test('Loot Filter and Ring Pairs fit both ways and work by tap', async ({ page }) => {
    await startRingGame(page, { 'icecube:rare': 1, 'battery:rare': 1 })
    await page.evaluate(() => {
      const ed = window.__game.buildMode.survival.ringEditor
      ed.open()
      ed._apply(['icecube:rare', 'battery:rare', ''])
      ed.pickSlot(0)
    })
    const fits = (view) => page.evaluate((v) => {
      const box = document.querySelector('#play-ring-editor .build-share-box').getBoundingClientRect()
      const el = document.querySelector(`.ring-ed-page-${v}`)
      return box.top >= 0 && box.bottom <= innerHeight + 1 && el.scrollWidth <= el.clientWidth + 1
    }, view)
    const out = []
    for (const size of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size)
      out.push(await fits('ring'))
      await page.tap('.ring-ed-page-ring [data-ring="bench"]')
      await page.tap('[data-ring="filter"][data-r="uncommon"]')
      out.push(await fits('bench'))
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/bench-${size.width}.png` })
      await page.tap('.ring-ed-page-bench [data-ring="back"]')
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/ring-${size.width}.png` })
    }
    expect(out).toEqual([true, true, true, true])
    // Ticked, then unticked.
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gayz-ring-filter')).uncommon)).toBe(0)
  })
})
