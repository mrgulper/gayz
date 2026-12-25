import { test, expect } from '@playwright/test'

// Dress Up, Fashion Show and Photo Booth in Design a Skin (2026-12-24).
async function openCloset(page) {
  await page.goto('/skin-designer/index.html')
  await page.waitForFunction(() => window.__closet?.look(), null, { timeout: 30000 })
}
const look = (page) => page.evaluate(() => window.__closet.look())

test('Dress Up: tapping clothes wears them, and the look is kept', async ({ page }) => {
  await openCloset(page)
  // An empty slot opens with somebody already in it, on the Dress Up tab.
  await expect(page.locator('#closetPanel')).toBeVisible()
  await expect(page.locator('#generateBtn')).toBeHidden()
  // The first outfit is a random one: start from a known top and skirt.
  await page.evaluate(() => window.__closet.wearLook('Kitty'))
  await page.click('.cl-shelf[data-shelf="dresses"]')
  await page.click('[data-item="dress:4"]')
  expect((await look(page)).slots).toMatchObject({ dress: { id: 4 } })
  // A dress takes the place of a top and trousers, and the other way round.
  await page.click('.cl-shelf[data-shelf="bottoms"]')
  await page.click('[data-item="bottom:5"]')
  let s = (await look(page)).slots
  expect(s.dress).toBeUndefined()
  expect(s.bottom.id).toBe(5)
  await page.locator('.cl-dye .cl-row').first().locator('.cl-dot[data-c]').nth(7).click()
  s = (await look(page)).slots
  const color = s.bottom.c
  // Tapping it again takes it off; Undo puts it back.
  await page.click('[data-item="bottom:5"]')
  expect((await look(page)).slots.bottom).toBeUndefined()
  await page.click('#undoBtn')
  expect((await look(page)).slots.bottom).toMatchObject({ id: 5, c: color })
  // Kept after a reload, and in its own slot.
  await page.waitForTimeout(600)
  await page.reload()
  await page.waitForFunction(() => window.__closet?.look(), null, { timeout: 30000 })
  expect((await look(page)).slots.bottom).toMatchObject({ id: 5, c: color })
  await page.click('#slotBar button:nth-of-type(2)')
  await page.waitForFunction(() => window.__closet.look())
  await page.click('#slotBar button:nth-of-type(1)')
  await expect.poll(async () => (await look(page))?.slots.bottom?.c).toBe(color)
  // Saved outfits.
  await page.click('.cl-foot button:has-text("Save outfit")')
  await page.click('.cl-shelf[data-shelf="mine"]')
  await expect(page.locator('.cl-mine')).toHaveCount(1)
  // Surprise Me always makes a whole outfit.
  for (let i = 0; i < 5; i++) {
    await page.click('.cl-foot button:has-text("Surprise me")')
    const t = (await look(page)).slots
    expect(!!t.dress || (!!t.top && !!t.bottom)).toBe(true)
    expect(t.shoes && t.hair && t.eyes).toBeTruthy()
  }
})

// The room inside the game's own panel on a laptop (1280 x 800) and a phone:
// the character, the closet and Wear it in GayZ are all in view.
for (const [name, width, height] of [['laptop', 739, 454], ['phone', 314, 516]]) {
  test(`Dress Up fits in the game's panel on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openCloset(page)
    // On a phone the first tap slides the tabs away.
    await page.click('.cl-shelf[data-shelf="dresses"]')
    const inView = () => page.evaluate(() => ['.stage', '#closetPanel', '.cl-foot .primary'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.top > -30 && r.bottom < innerHeight + 4 && r.left >= 0 && r.right <= innerWidth }))
    await expect.poll(inView).toEqual([true, true, true])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}

test('Dress Up never throws away a drawing', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('skindesigner-mode-v1', 'draw'))
  await page.goto('/skin-designer/index.html')
  await page.waitForFunction(() => window.__closet)
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#3377aa'; g.fillRect(0, 0, 64, 64); g.clearRect(32, 0, 32, 16); g.clearRect(56, 16, 8, 32); g.clearRect(16, 32, 40, 16); g.clearRect(0, 32, 16, 16); g.clearRect(0, 48, 16, 16); g.clearRect(48, 48, 16, 16); g.fillStyle = '#ff0000'; g.fillRect(10, 10, 2, 2); return c.toDataURL('image/png') })
  await page.setInputFiles('#importFile', { name: 'skin.png', mimeType: 'image/png', buffer: Buffer.from(png.split(',')[1], 'base64') })
  const px = (x, y) => page.evaluate(([x, y]) => { const k = window.__skinRes(); return [...window.__skinAtlas.getContext('2d').getImageData(x * k + 1, y * k + 1, 1, 1).data] }, [x, y])
  await expect.poll(() => px(10, 10)).toEqual([255, 0, 0, 255])
  await page.click('.mode-tabs [data-mode="closet"]')
  expect(await look(page)).toBeNull()
  // A hat, a skirt: the drawn face and shirt stay.
  await page.evaluate(() => { window.__closet.wear('hat', 6); window.__closet.wear('shoes', 2) })
  expect(await px(10, 10)).toEqual([255, 0, 0, 255])
  expect(await px(22, 23)).toEqual([51, 119, 170, 255])
  // Drawing on a dressed character keeps both the drawing and the 3D clothes.
  await page.click('.mode-tabs [data-mode="draw"]')
  await expect(page.locator('#generateBtn')).toBeVisible()
  await page.click('#huePlusBtn')
  const l = await look(page)
  expect(l.slots.hat.id).toBe(6)
  expect(l.owned).toEqual({})
  // Clear all takes everything off.
  await page.click('#clearBtn')
  expect(await look(page)).toBeNull()
})

test('Fashion Show: theme, timer, runway, stars', async ({ page }) => {
  await openCloset(page)
  await page.click('.mode-tabs [data-mode="show"]')
  await expect(page.locator('.sh-item')).toHaveCount(12)
  await page.evaluate(() => window.__closet.show.setTheme('royal'))
  await page.click('.sh-go')
  await expect(page.locator('#showHud')).toContainText('Royal Ball')
  await expect(page.locator('.sh-clock')).toHaveText(/^(2:00|1:5\d)$/)
  await page.evaluate(() => window.__closet.wearLook('Princess'))
  // Time runs out: she walks by herself, then the judges speak.
  await page.evaluate(() => window.__closet.show.skip(0.05))
  await page.waitForFunction(() => { const r = window.__closet.show.state().run; return r && !r.dress }, null, { timeout: 15000 })
  await page.evaluate(() => window.__closet.show.skip())
  await expect(page.locator('.sh-say')).toHaveCount(3, { timeout: 15000 })
  const r = await page.evaluate(() => window.__closet.show.state().result)
  expect(r.total).toBeGreaterThanOrEqual(4)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('skindesigner-show-v1')))).toEqual({ royal: r.total })
  // An outfit for something else gets fewer stars, never less than 2.
  const beach = await page.evaluate(() => { const c = window.__closet; return c.show.judge(c.look(), c.show.themes.find((t) => t.id === 'sport')) })
  expect(beach.total).toBeLessThan(r.total)
  expect(Math.min(...beach.stars)).toBeGreaterThanOrEqual(2)
})

test('Photo Booth: pose, background, stickers, save', async ({ page }) => {
  await openCloset(page)
  await page.click('.mode-tabs [data-mode="booth"]')
  await page.click('#boothPanel button:has-text("Wave")')
  await page.click('#boothPanel .cl-card:has-text("Castle")')
  await page.click('[aria-label="heart sticker"]')
  await page.fill('#boothPanel input[type="text"]', 'Best friends')
  await page.click('#boothPanel button:has-text("Add")')
  await expect(page.locator('.sticker')).toHaveCount(2)
  await page.click('#boothPanel button:has-text("Remove")')
  await expect(page.locator('.sticker')).toHaveCount(1)
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#boothPanel button:has-text("Save picture")')])
  expect(dl.suggestedFilename()).toBe('my-gayz-look.png')
  // The picture has the character in it, not just the background.
  const colors = await page.evaluate(() => {
    const c = window.__closet.show.takePhoto(), g = c.getContext('2d'), s = new Set()
    const d = g.getImageData(c.width * 0.4, c.height * 0.3, c.width * 0.2, c.height * 0.4).data
    for (let i = 0; i < d.length; i += 40) s.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4))
    return { w: c.width, n: s.size }
  })
  expect(colors.w).toBeGreaterThan(700)
  expect(colors.n).toBeGreaterThan(20)
})

// Servers and the Gallery get a copy with fewer pixels when a skin is too
// big (serverSkin, smallerSkin): the clothes hidden in it must survive.
test('the look survives a smaller copy, small enough for a server', async ({ page }) => {
  await openCloset(page)
  const out = await page.evaluate(async () => {
    const { readLook } = await import('/skin-designer/shared/doll-clothes.js')
    const all = []
    for (const name of ['Princess', 'Pop Star', 'Mermaid', 'Unicorn']) {
      window.__closet.wearLook(name)
      const from = window.__skinAtlas, want = JSON.stringify(readLook(from.getContext('2d'), window.__skinRes()))
      let fits = 0
      for (const k of [4, 2, 1]) {
        const c = document.createElement('canvas'); c.width = c.height = 64 * k
        const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(from, 0, 0, c.width, c.height)
        if (!fits && c.toDataURL('image/png').length < 50000) fits = k
        all.push({ name, k, same: want.length > 100 && JSON.stringify(readLook(g, k)) === want })
      }
      all.push({ name, fits, same: fits > 0 })
    }
    return all
  })
  expect(out.filter((o) => !o.same)).toEqual([])
})

test('the game wears the 3D clothes', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => !!window.__game && !!window.__game._menuAvatar3D, null, { timeout: 60000 })
  const out = await page.evaluate(async () => {
    const { paintLook } = await import('/skin-designer/closet-paint.js')
    const { stampLook } = await import('/skin-designer/shared/doll-clothes.js')
    const c = document.createElement('canvas'); c.width = c.height = 512
    const g = c.getContext('2d')
    const slot = (id, a = '#ff88bb', b = '#ffffff') => ({ id, c: a, c2: b, p: 0 })
    const look = { owned: { face: true, hair: true, torso: true, coat: true, legs: true }, own: '0000000000000000', slots: { body: slot(1, '#ffddcc'), eyes: slot(1), mouth: slot(1), hair: slot(1), bangs: slot(1), dress: slot(1), hat: slot(6), back: slot(1), shoes: slot(2), hand: slot(3) } }
    paintLook(g, 8, look, { slim: true })
    stampLook(g, 8, look)
    await window.__game._applyImportedSkin(c.toDataURL('image/png'))
    await new Promise((r) => setTimeout(r, 1200))
    const count = () => { const n = {}; window.__game._menuAvatar3D.character.traverse((o) => { if (o.userData.closet) n[o.userData.closetPart || o.userData.closetAt] = (n[o.userData.closetPart || o.userData.closetAt] || 0) + 1 }); return n }
    const worn = count()
    const plain = document.createElement('canvas'); plain.width = plain.height = 64
    const h = plain.getContext('2d'); h.fillStyle = '#30a050'; h.fillRect(0, 0, 64, 64)
    await window.__game._applyImportedSkin(plain.toDataURL('image/png'))
    await new Promise((r) => setTimeout(r, 1200))
    return { worn, plain: count() }
  })
  for (const part of ['head', 'torso', 'legR', 'legL', 'hat', 'back', 'hand']) expect(out.worn[part], part).toBeGreaterThan(0)
  expect(out.plain).toEqual({})
})
