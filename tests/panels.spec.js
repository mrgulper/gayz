import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'
import { DEVICE_ONLY_KEYS } from '../src/game/CloudMerge.js'

// Every menu panel, and every tab inside one, is the same height (Gaymi,
// 2026-10-04: "dont make the panel behind change sizes" - Achievements'
// Deathmatch tab shrank the Old theme's paper). See --panel-chrome in
// style.css. Checked in both themes.
for (const theme of ['old', 'clean']) {
  test(`every panel and tab is the same height and never scrolls sideways (${theme} theme)`, async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1010 })
    await gotoAndWaitForGame(page)

    const heights = await page.evaluate(async (theme) => {
      document.documentElement.classList.toggle('ui-theme-old', theme === 'old')
      document.documentElement.classList.toggle('ui-theme-clean', theme === 'clean')
      const g = window.__game
      const wait = (ms) => new Promise((r) => setTimeout(r, ms))
      const out = {}
      // Nothing inside a panel may scroll sideways (Gaymi, 2026-10-04 -
      // Game Mode had a left-right scrollbar).
      const sideways = []
      const findSideways = (panel, label) => {
        for (const el of panel.querySelectorAll('*')) {
          if (/(auto|scroll)/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1) sideways.push(`${label}: ${el.id || el.className}`)
        }
      }
      for (const route of g._routes) {
        route.open()
        await wait(120)
        const box = route.panel?.querySelector('.panel-box')
        if (!box) continue
        out[route.slug] = box.offsetHeight
        findSideways(route.panel, route.slug)
        const tabs = route.panel.querySelectorAll('.achievements-mode-tab, .hub-tab, .settings-tab, .quest-tab, .clan-tab, .inv-tab')
        for (const tab of tabs) {
          tab.click()
          await wait(60)
          out[`${route.slug} > ${tab.textContent.trim().slice(0, 24)}`] = box.offsetHeight
          findSideways(route.panel, `${route.slug} > ${tab.textContent.trim().slice(0, 24)}`)
        }
        g._closeAllMenuPanels()
      }
      out.sideways = sideways
      return out
    }, theme)

    expect(heights.sideways, 'panel areas that scroll sideways').toEqual([])
    delete heights.sideways
    const expected = heights.store
    const different = Object.entries(heights).filter(([, h]) => h !== expected)
    expect(Object.keys(heights).length).toBeGreaterThan(20)
    expect(different, `panels whose height isn't ${expected}px`).toEqual([])
  })
}

// A saved 'clean' opens on Clean, and Clean's colour (Inventory > Theme) applies live from a typed hex code,
// flips the text to white on a dark colour, is saved, and survives a reload
// from the first paint. Clean has no rain or background photo.
test('Clean theme: a saved Clean opens on it; the colour picker works', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1')
      localStorage.setItem('gayz-settings', JSON.stringify({ uiTheme: 'clean' }))
    }
  })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const root = document.documentElement
    const out = { theme: g.settings.uiTheme, clean: root.classList.contains('ui-theme-clean'), old: root.classList.contains('ui-theme-old') }
    out.rain = getComputedStyle(document.getElementById('menu-bg-rain')).display
    out.photo = getComputedStyle(document.getElementById('menu-bg-photo')).display
    out.hexBox = document.querySelectorAll('#theme-clean-hex').length
    const swatch = document.getElementById('theme-clean-color')
    swatch.value = '#1a2b3c'
    swatch.dispatchEvent(new Event('input'))
    swatch.dispatchEvent(new Event('change'))
    out.bg = getComputedStyle(document.body).backgroundColor
    out.fg = getComputedStyle(root).getPropertyValue('--clean-fg').trim()
    out.saved = JSON.parse(localStorage.getItem('gayz-settings')).cleanColor
    // Yellow's text is its opposite, purple (dark enough to read).
    swatch.value = '#ffff00'
    swatch.dispatchEvent(new Event('input'))
    out.yellowInk = getComputedStyle(root).getPropertyValue('--clean-fg').trim()
    swatch.value = '#1a2b3c'
    swatch.dispatchEvent(new Event('change'))
    return out
  })
  // A dark blue's opposite is a light orange. The page is the colour a
  // shade toward the text (white -> light grey, like apple.com).
  expect(r).toMatchObject({ theme: 'clean', clean: true, old: false, rain: 'none', photo: 'none', hexBox: 0, bg: 'rgb(34, 49, 64)', fg: 'rgb(233, 190, 165)', saved: '#1a2b3c', yellowInk: 'rgb(95, 0, 163)' })
  await page.reload()
  await page.waitForFunction(() => window.__game)
  // The first paint already has the opposite-colour text (gayz-clean-vars).
  await page.waitForFunction(() => document.documentElement.classList.contains('ui-theme-clean'))
  const after = await page.evaluate(() => [document.documentElement.className, getComputedStyle(document.body).backgroundColor, document.documentElement.style.getPropertyValue('--clean-fg')])
  expect(after[0]).toContain('ui-theme-clean')
  expect(after[1]).toBe('rgb(34, 49, 64)')
  expect(after[2]).toBe('rgb(233, 190, 165)')
  // Picking Old switches straight back.
  const old = await page.evaluate(() => {
    document.getElementById('theme-picker-old').click()
    return [window.__game.settings.uiTheme, document.documentElement.classList.contains('ui-theme-old'), document.documentElement.classList.contains('ui-theme-clean')]
  })
  expect(old).toEqual(['old', true, false])
})

// Clean's Upload picture: the file is cut to the screen's shape, shown
// behind the homepage (Clean only), kept off Cloud Save, and removable.
test('Clean theme: a homepage picture can be uploaded and removed', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 900
    canvas.height = 900
    canvas.getContext('2d').fillRect(0, 0, 900, 900)
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'))
    const dt = new DataTransfer()
    dt.items.add(new File([blob], 'pic.png', { type: 'image/png' }))
    const input = document.getElementById('theme-clean-bg-file')
    input.files = dt.files
    input.dispatchEvent(new Event('change'))
    for (let i = 0; i < 40 && !localStorage.getItem('gayz-clean-bg-image'); i++) await new Promise((res) => setTimeout(res, 50))
    const img = new Image()
    img.src = localStorage.getItem('gayz-clean-bg-image')
    await img.decode()
    const out = {
      theme: window.__game.settings.uiTheme,
      shape: Math.abs(img.width / img.height - innerWidth / innerHeight) < 0.02,
      shown: getComputedStyle(document.getElementById('menu-bg')).backgroundImage.startsWith('url("data:image/jpeg'),
    }
    document.getElementById('theme-clean-bg-clear').click()
    out.gone = localStorage.getItem('gayz-clean-bg-image') === null && getComputedStyle(document.getElementById('menu-bg')).backgroundImage === 'none, none'
    return out
  })
  expect(r).toEqual({ theme: 'clean', shape: true, shown: true, gone: true })
  // A real file pick: the bin icon shows straight away.
  await page.evaluate(() => { window.__game._toggleSettings(true); document.getElementById('tab-theme').click() })
  await page.setInputFiles('#theme-clean-bg-file', { name: 'p.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') })
  await expect(page.locator('#theme-clean-bg-clear')).toBeVisible({ timeout: 3000 })
  // Too big for Cloud Save: kept on this device only.
  expect(DEVICE_ONLY_KEYS.has('gayz-clean-bg-image')).toBe(true)
})

// Theme is its own Settings tab after Graphics (2026-10-26; it was in
// General) and Inventory has a Pets tab after Weapons (2026-10-24). Every dark/gold box from before - the
// weapon cards, Inspect, the Market dropdowns, the Status list - follows
// the Simple colour.
test('Theme is a Settings tab, Inventory has Pets, and the menus follow Simple', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    out.inventoryTabs = [...document.querySelectorAll('.inventory-tab')].map((b) => b.dataset.inventoryPage)
    out.themeInSettings = !!document.getElementById('theme-picker-grid').closest('#settings-panel #settings-page-theme')
    out.settingsTabs = [...document.querySelectorAll('.settings-tab')].map((b) => b.dataset.page)
    g._openClanPanel()
    out.generalOpensOn = [...g.clanPanel.querySelectorAll('.general-tab-page')].filter((p) => p.style.display !== 'none').map((p) => p.id)
    g._toggleSettings(true)
    document.getElementById('tab-theme').click()
    out.afterClick = [...document.querySelectorAll('.settings-page')].filter((p) => p.style.display !== 'none').map((p) => p.id)
    out.friendsPageKept = document.getElementById('general-page-friends').style.display !== 'none'
    document.getElementById('theme-picker-clean').click()
    out.marketItems = g._marketItemOptions().map((i) => i.id).slice(-1)
    // Panels and their popups are the button colour (pink) with its ink
    // (Pink plan batch 2): read their own colours through a probe.
    const resolved = (inside, prop) => {
      const probe = document.createElement('i')
      probe.style.background = `var(${prop})`
      inside.appendChild(probe)
      const c = getComputedStyle(probe).backgroundColor
      probe.remove()
      return c
    }
    g._openMenuInventoryPanel()
    document.getElementById('inventory-tab-weapons').click()
    await new Promise((res) => setTimeout(res, 300))
    const invBox = document.querySelector('#menu-inventory-panel .panel-box')
    const pink = 'rgb(255, 46, 136)'
    out.panelPink = getComputedStyle(invBox).backgroundColor === pink
    const card = document.querySelector('#inventory-weapons-list .inv-weapon-card')
    out.cardMatches = getComputedStyle(card).backgroundImage.includes(resolved(invBox, '--clean-surface'))
    out.cardName = getComputedStyle(card.querySelector('.inv-skin-card-name')).color === resolved(invBox, '--clean-fg')
    out.inspectBox = getComputedStyle(document.getElementById('inspect-box')).backgroundColor === pink
    out.marketMenu = getComputedStyle(document.getElementById('market-item-filter-menu')).backgroundColor === pink
    out.statusList = getComputedStyle(document.getElementById('status-picker-options')).backgroundColor === pink
    out.tradeBox = getComputedStyle(document.getElementById('trade-dialog-box')).backgroundColor === pink
    return out
  })
  expect(r).toEqual({
    inventoryTabs: ['character', 'crates', 'weapons', 'cosmetics', 'zombiebook', 'bugbook'],
    themeInSettings: true,
    settingsTabs: ['general', 'language', 'audio', 'controls', 'gameplay', 'graphics', 'theme'],
    generalOpensOn: ['general-page-general'],
    afterClick: ['settings-page-theme'],
    friendsPageKept: true,
    marketItems: ['pets'],
    panelPink: true,
    cardMatches: true,
    cardName: true,
    inspectBox: true,
    marketMenu: true,
    statusList: true,
    tradeBox: true,
  })
})

// Bottom-link drop-downs (FooterMenus.js): pointing at a link opens its
// sections above the links; clicking one opens that page at that section.
test('bottom links show a drop-down of their sections', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await page.hover('#terms-btn')
  const menu = page.locator('#footer-menu')
  await expect(menu).toHaveClass(/open/)
  await expect(menu.locator('.footer-menu-title')).toHaveText('Terms of Use')
  await expect(menu.locator('.footer-menu-sections button')).toHaveCount(await page.locator('#terms-content h3').count())
  await page.hover('#nav-howtoplay-link')
  await expect(menu.locator('.footer-menu-title')).toHaveText('How to Play')
  await page.hover('#nav-designskin-link')
  await expect(menu).not.toHaveClass(/open/)
  await page.hover('#terms-btn')
  await menu.locator('.footer-menu-sections button').nth(5).click()
  await expect(menu).not.toHaveClass(/open/)
  await expect(page.locator('#terms-panel')).toBeVisible()
  await expect.poll(() => page.evaluate(() => {
    const h = document.querySelectorAll('#terms-content h3')[5]
    return Math.abs(h.getBoundingClientRect().top - h.closest('#terms-content').getBoundingClientRect().top)
  })).toBeLessThan(40)
  // With a page open, pointing at a link does nothing (2026-10-24): no
  // card, no dimming, the page stays; a click opens the other page.
  await page.evaluate(() => window.__game._openQuestsPanel?.() ?? document.getElementById('quests-btn').click())
  await expect(page.locator('#quests-panel')).toBeVisible()
  await page.hover('#nav-privacy-link')
  await page.waitForTimeout(250)
  await expect(menu).not.toHaveClass(/open/)
  await expect(page.locator('#quests-panel')).toBeVisible()
  await page.click('#nav-privacy-link')
  await expect(page.locator('#privacy-panel')).toBeVisible()
  await expect(page.locator('#quests-panel')).toBeHidden()
})

// The right column, Game Mode and Settings get the same menus (to the side),
// and while a panel is open only the button that opened it stays lit.
// Since 2026-10-24 nothing on the right column fades while a panel is open.
test('homepage buttons show their tabs; the right column stays lit over a panel', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await gotoAndWaitForGame(page)
  const menu = page.locator('#footer-menu')
  await page.hover('#settings-btn')
  await expect(menu).toHaveAttribute('data-place', 'beside')
  await expect(menu.locator('.footer-menu-sections button')).toHaveText(['General', 'Language', 'Audio', 'Controls', 'Gameplay', 'Graphics', 'Theme'])
  await page.hover('#play-btn')
  await expect(menu).not.toHaveClass(/open/)
  await page.hover('#hub-btn')
  await expect(menu).toHaveAttribute('data-place', 'side')
  await expect(menu.locator('.footer-menu-sections button')).toHaveText(['Leaderboard', 'Hall of Fame'])
  await page.hover('#settings-btn')
  await menu.locator('.footer-menu-sections button', { hasText: 'Theme' }).click()
  await expect(page).toHaveURL(/\/settings\/theme$/)
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('menu-panel-open'))).toBe(true)
  expect(await page.evaluate(() => [...document.querySelectorAll('#menu-nav-buttons > button, #menu-player-badge')].filter((b) => b.offsetParent && getComputedStyle(b).opacity !== '1').map((b) => b.id))).toEqual([])
  await page.evaluate(() => window.__game._closeAllMenuPanels())
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('menu-panel-open'))).toBe(false)
})

// Simple (was Clean): every homepage box is the picked colour with the text
// colour for words, on a page a shade darker (2026-10-24, like apple.com:
// white boxes on light grey); the picture buttons are icons.
test('Simple theme: homepage boxes are the picked colour on a darker page', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gayz-settings', JSON.stringify({ uiTheme: 'clean', cleanColor: '#80ab30' })))
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(() => {
    const fg = getComputedStyle(document.documentElement).getPropertyValue('--clean-fg').trim()
    const boxes = ['play-btn', 'store-btn', 'gamemode-btn', 'settings-btn', 'menu-player-badge', 'menu-currency-bar', 'homepage-clock']
      .map((id) => [getComputedStyle(document.getElementById(id)).backgroundColor, getComputedStyle(document.getElementById(id)).color === fg])
    const badge = document.getElementById('menu-player-badge').getBoundingClientRect()
    const general = document.getElementById('hub-btn').getBoundingClientRect()
    return { boxes, page: getComputedStyle(document.body).backgroundColor, gap: general.top - badge.bottom, name: document.getElementById('theme-picker-clean-label').textContent, icons: ['theme-clean-bg-btn', 'theme-clean-bg-clear'].map((id) => [document.getElementById(id).textContent.trim(), !!document.querySelector(`#${id} svg`)]) }
  })
  // Every homepage box is the Button colour (hot pink to start, white
  // words - 2026-11-19, "everything on homepage must be the new pink").
  for (const b of r.boxes) expect(b).toEqual(['rgb(255, 46, 136)', false])
  expect(r.page).not.toBe('rgb(128, 171, 48)')
  // The profile card no longer sits on top of General.
  expect(r.gap).toBeGreaterThan(0)
  expect(r.name).toBe('Simple')
  expect(r.icons).toEqual([['', true], ['', true]])
})

// Tazbot.io's hot pink (2026-11-19): Play and the picked tab are pink in every
// theme; Simple's Button colour circle changes its homepage buttons.
test('hot pink Play and tabs in every theme; Simple picks its button colour', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    // Colours fade in over 0.2s (CSS transitions): finish every fade before
    // reading, so a busy machine never catches one halfway.
    const wait = async () => {
      await new Promise((res) => setTimeout(res, 200))
      for (const a of document.getAnimations()) { try { a.finish() } catch { /* endless */ } }
    }
    const bg = (el) => getComputedStyle(el).backgroundColor
    document.getElementById('settings-btn').click()
    await wait()
    const out = {}
    for (const theme of ['old', 'clean', 'sakura']) {
      document.getElementById(`theme-picker-${theme}`).click()
      await wait()
      out[theme] = [bg(document.querySelector('.settings-tab.active')), getComputedStyle(document.querySelector('.audio-checkbox:checked')).backgroundColor, theme === 'old' ? getComputedStyle(document.getElementById('play-btn')).filter.includes('hue-rotate') : bg(document.getElementById('play-btn'))]
    }
    const sw = document.getElementById('theme-clean-btn-color')
    sw.value = '#2255ff'
    sw.dispatchEvent(new Event('input'))
    sw.dispatchEvent(new Event('change'))
    await wait()
    out.picked = [g.settings.uiTheme, JSON.parse(localStorage.getItem('gayz-settings')).cleanBtnColor, bg(document.getElementById('play-btn')), bg(document.getElementById('store-btn')), bg(document.querySelector('.settings-tab.active')), bg(document.querySelector('#settings-panel .panel-box'))]
    return out
  })
  const pink = 'rgb(255, 46, 136)'
  const white = 'rgb(255, 255, 255)'
  expect(r.old).toEqual([pink, pink, true])
  // Simple and picture looks: the panel itself is pink, so its picked tab
  // and ticked boxes are white (Pink plan batch 2).
  const nearWhite = /^rgb\(25\d, 25\d, 25\d\)$/
  for (const t of [r.clean, r.sakura]) {
    expect(t[0]).toBe(white)
    expect(t[1]).toMatch(nearWhite)
    expect(t[2]).toBe(pink)
  }
  expect(r.picked).toEqual(['clean', '#2255ff', 'rgb(34, 85, 255)', 'rgb(34, 85, 255)', white, 'rgb(34, 85, 255)'])
})

// The picked tab stays filled while the pointer is on it (Clean's hover
// colour used to win and grey it out).
test('Clean theme: the picked tab stays filled under the pointer', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gayz-settings', JSON.stringify({ uiTheme: 'clean', cleanColor: '#f5f5f7' })))
  await gotoAndWaitForGame(page)
  await page.evaluate(() => window.__game._openHubPanel())
  const tab = page.locator('#hub-panel button.active:visible').first()
  const before = await tab.evaluate((b) => getComputedStyle(b).backgroundColor)
  await tab.hover()
  expect(await tab.evaluate((b) => [b.matches(':hover'), getComputedStyle(b).backgroundColor])).toEqual([true, before])
})

// The footer links stay clear of the right column's buttons at every
// window size (Gaymi, 2026-10-04: "dont make it touch the right side
// panel") - index.html's __menuLayout (fitLinksRow) tightens or wraps the row.
test('the footer links never reach the right-side buttons', async ({ page }) => {
  await gotoAndWaitForGame(page)
  for (const [width, height] of [[1280, 800], [1366, 768], [1440, 900], [1600, 900], [1920, 1080]]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(300)
    const r = await page.evaluate(() => {
      const nav = [...document.querySelectorAll('#menu-nav-buttons button')].filter((b) => b.offsetParent)
      const navLeft = Math.min(...nav.map((b) => b.getBoundingClientRect().left))
      const linksRight = Math.max(...[...document.querySelectorAll('#menu-links-row > *')].map((e) => e.getBoundingClientRect().right))
      const menu = document.getElementById('menu')
      return { gap: navLeft - linksRight, scroll: menu.scrollHeight - menu.clientHeight }
    })
    expect(r.gap, `${width}x${height}: space between the footer links and the buttons`).toBeGreaterThanOrEqual(24)
    expect(r.scroll, `${width}x${height}: homepage must not scroll`).toBeLessThanOrEqual(0)
  }
})

// Signed-out Profile (2026-10-23): no Sign Up / Login choice any more -
// one full-width "Login with ..." button per sign-in, each calling
// _handleCloudSignIn with its site, the last one used tagged "Last used".
// No "or" line. One 13+ line with the Terms and Privacy links (2026-12-25,
// tested in kids-safety.spec.js).
test('signed-out Profile shows Google and the other sign-ins', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gayz-last-sign-in', 'github'))
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const picked = []
    g._handleCloudSignIn = (provider) => { picked.push(provider) }
    await g._openProfilePanel()
    const out = { gate: getComputedStyle(document.getElementById('profile-login-gate')).display }
    out.title = document.getElementById('profile-panel-title').textContent
    out.sub = document.getElementById('auth-sub').textContent
    out.google = document.getElementById('auth-google-label').textContent
    out.more = document.querySelectorAll('#auth-more-label, .auth-divider').length
    out.lastUsed = [...document.querySelectorAll('.auth-last-used')].map((e) => [e.closest('[data-provider]').dataset.provider, e.textContent])
    out.oldPages = document.querySelectorAll('#auth-view-choose, #auth-view-signup, #auth-view-login, #profile-gate-login-btn').length
    out.terms = document.querySelectorAll('#auth-terms').length
    const googleWidth = document.getElementById('auth-google-btn').getBoundingClientRect().width
    out.logos = [...document.querySelectorAll('.auth-provider')].map((b) => [b.dataset.provider, b.querySelector('span').textContent.trim(), Math.abs(b.getBoundingClientRect().width - googleWidth) < 1])
    document.getElementById('auth-google-btn').click()
    for (const b of document.querySelectorAll('.auth-provider')) b.click()
    out.picked = picked
    // Signed in: the title goes back to Profile.
    Object.defineProperty(g, '_cloudUid', { get: () => 'test-uid', configurable: true })
    await g._openProfilePanel()
    out.signedInTitle = document.getElementById('profile-panel-title').textContent
    out.signedInGate = getComputedStyle(document.getElementById('profile-login-gate')).display
    return out
  })
  expect(r.gate).toBe('flex')
  expect(r.title).toBe('Welcome to Tazbot.io')
  expect(r.sub).toBe('Login to avoid losing progress')
  expect(r.google).toBe('Login with Google')
  expect(r.more).toBe(0)
  expect(r.lastUsed).toEqual([['github', 'Last used']])
  expect(r.oldPages).toBe(0)
  expect(r.terms).toBe(0)
  expect(r.logos).toEqual([
    ['steam', 'Login with Steam', true], ['github', 'Login with GitHub', true], ['discord', 'Login with Discord', true],
  ])
  expect(r.picked).toEqual(['google', 'steam', 'github', 'discord'])
  expect(r.signedInTitle).toBe('Profile')
  expect(r.signedInGate).toBe('none')
})

// Cloud Save is a section of General's General tab (2026-10-23), not its
// own popup: the quick-cloud icon and the sign-in "which save?" question
// both open General there, and Escape closes it.
test('Cloud Save lives on the General tab', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = { oldPanel: document.querySelectorAll('#cloudsave-panel').length }
    g._openClanPanel()
    await g._authReadyPromise
    await new Promise((res) => setTimeout(res, 50))
    const section = document.getElementById('cloudsave-section')
    out.inGeneral = !!section.closest('#general-page-general')
    out.generalOpen = getComputedStyle(g.clanPanel).display
    out.visible = section.offsetParent !== null
    // No 'Cloud Save' heading, 'Sign in to sync...' line or sign-in button
    // while signed out (2026-10-23).
    out.title = document.querySelectorAll('#cloudsave-panel-title, #cloudsave-signed-out-desc').length
    out.signedOutShown = getComputedStyle(document.getElementById('cloudsave-signed-out')).display
    // Clan moved to Friendship (2026-10-24): General's tabs are
    // Leaderboard and Theme, and Friendship has Friend List and Clan.
    out.generalTabs = [...g.clanPanel.querySelectorAll('.general-tab')].map((b) => b.id)
    g._openFriendsPanel()
    await new Promise((res) => setTimeout(res, 50))
    out.friendsTitle = document.getElementById('friends-panel-title').textContent
    out.friendsBtn = g.friendsBtn.querySelector('span').textContent
    out.clanInFriends = !!document.getElementById('clan-subtabs').closest('#friends-panel')
    out.friendsTabs = [...g.friendsPanel.querySelectorAll('.general-tab')].map((b) => b.id)
    document.getElementById('friends-tab-clan').click()
    out.clanShown = document.getElementById('clan-subtabs').offsetParent !== null
    out.friendsHidden = document.getElementById('general-page-friends').offsetParent === null
    g._openClanPanel()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape' }))
    out.closedByEscape = getComputedStyle(g.clanPanel).display
    return out
  })
  expect(r.oldPanel).toBe(0)
  expect(r.inGeneral).toBe(true)
  expect(r.generalOpen).toBe('flex')
  expect(r.visible).toBe(true)
  expect(r.title).toBe(0)
  expect(r.signedOutShown).toBe('none')
  expect(r.generalTabs).toEqual(['general-tab-general', 'general-tab-halloffame'])
  expect(r.friendsTitle).toBe('Friendship')
  expect(r.friendsBtn).toBe('Friendship')
  expect(r.clanInFriends).toBe(true)
  expect(r.friendsTabs).toEqual(['friends-tab-friends', 'friends-tab-clan'])
  expect(r.clanShown).toBe(true)
  expect(r.friendsHidden).toBe(true)
  expect(r.closedByEscape).toBe('none')
})

// Every "Sign up or login to use ..." button (Friend List, Global chat,
// Clans, Market, Gallery, and the cloud icon while signed out) opens the Welcome to Tazbot.io page instead of a
// sign-in popup directly (2026-10-10; Market/Gallery 2026-10-23), and a
// friend list shows its count.
test('sign-in buttons go to the Welcome page; friend count shows', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    let popups = 0
    g._handleCloudSignIn = () => { popups++ }
    const out = {}
    await g._openMarketPanel()
    await g._authReadyPromise
    await new Promise((res) => setTimeout(res, 50))
    out.marketBar = [!document.getElementById('market-signed-out').hidden, document.getElementById('market-signin-btn').textContent]
    g._closeAllMenuPanels()
    out.words = ['friends-signin-btn', 'server-chat-signin-btn', 'clan-signin-btn', 'gallery-signin-btn'].map((id) => document.getElementById(id).textContent)
    for (const id of ['friends-signin-btn', 'server-chat-signin-btn', 'clan-signin-btn', 'market-signin-btn', 'gallery-signin-btn', 'quick-cloud-btn']) {
      document.getElementById(id).click()
      await new Promise((res) => setTimeout(res, 50))
      out[id] = [getComputedStyle(document.getElementById('profile-panel')).display, document.getElementById('profile-panel-title').textContent]
      g._closeAllMenuPanels()
    }
    out.popups = popups
    g.settings.savedFriends = [{ name: 'A', uid: 'a' }, { name: 'B', uid: 'b' }, { name: 'C', uid: 'c' }]
    g._renderFriendsCount()
    out.count = document.getElementById('friends-count').textContent
    // Picking a friend again (by ID or name) says they're already a friend.
    g.settings.savedFriends = [{ name: 'Tazbot', uid: 'tz', playerId: 'ABC123' }]
    Object.defineProperty(g, '_cloudUid', { get: () => 'me', configurable: true })
    for (const typed of ['#abc123', 'tazbot']) {
      g.cloudsaveFriendInput.value = typed
      await g._sendFriendRequestClick()
      out['typed:' + typed] = g.cloudsaveFriendResult.textContent
    }
    await g._sendFriendRequestTo({ uid: 'tz', name: 'Tazbot', playerId: 'ABC123' })
    out.picked = g.cloudsaveFriendResult.textContent
    return out
  })
  // The cloud icon too, while signed out (General has no sign-in now).
  for (const id of ['friends-signin-btn', 'server-chat-signin-btn', 'clan-signin-btn', 'market-signin-btn', 'gallery-signin-btn', 'quick-cloud-btn']) {
    expect(r[id]).toEqual(['flex', 'Welcome to Tazbot.io'])
  }
  // Each says what it's for (2026-10-23).
  expect(r.marketBar).toEqual([true, 'Sign up or login to use the Market'])
  expect(r.words).toEqual(['Sign up or login to use friends', 'Sign up or login to use chat', 'Sign up or login to use clans', 'Sign up or login to use the Gallery'])
  expect(r.popups).toBe(0)
  expect(r.count).toBe('(3)')
  expect(r['typed:#abc123']).toBe('Tazbot is already your friend.')
  expect(r['typed:tazbot']).toBe('Tazbot is already your friend.')
  expect(r.picked).toBe('Tazbot is already your friend.')
})

// 2026-10-11 batch: the level coin opens Levels (Coming Soon) even with a
// panel open, nothing outside a text box can be selected, and the Add a
// Friend name list floats instead of pushing the page down.
test('Levels from a panel, nothing selectable, friend list floats', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await gotoAndWaitForGame(page)
  await page.evaluate(() => document.getElementById('menu-inventory-btn').click())
  await page.waitForTimeout(300)
  const coin = await page.evaluate(() => { const r = document.getElementById('menu-avatar-level').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })
  await page.mouse.click(coin.x, coin.y)
  await page.waitForTimeout(300)
  const levels = await page.evaluate(() => ({
    levels: getComputedStyle(document.getElementById('levels-panel')).display,
    profile: getComputedStyle(document.getElementById('profile-panel')).display,
    text: document.getElementById('levels-content').textContent.replace(/\s+/g, ' ').trim(),
  }))
  expect(levels.levels).toBe('flex')
  expect(levels.profile).toBe('none')
  expect(levels.text).toMatch(/^Level \d+ .*XP/)

  await page.evaluate(() => window.__game._closeAllMenuPanels())
  const badge = await page.evaluate(() => { const r = document.getElementById('menu-player-badge').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  await page.mouse.move(badge.x - 300, badge.y + 10)
  await page.mouse.down()
  await page.mouse.move(badge.x + badge.w - 5, badge.y + badge.h - 5, { steps: 8 })
  await page.mouse.up()
  await page.mouse.dblclick(badge.x + badge.w / 2, badge.y + badge.h - 15)
  await page.keyboard.press('Control+A')
  expect(await page.evaluate(() => getSelection().toString())).toBe('')

  const moved = await page.evaluate(async () => {
    const g = window.__game
    g._openFriendsPanel()
    g.friendsSignedOut.style.display = 'none'
    g.friendsSignedIn.style.display = 'flex'
    const status = document.getElementById('friends-two-col')
    const before = status.getBoundingClientRect().top
    g._showFriendSuggestions([{ name: 'Tazbot', playerId: 'ABC123' }, { name: 'Tazzy', playerId: 'XYZ999' }])
    const after = status.getBoundingClientRect().top
    return { before, after, open: g.cloudsaveFriendSuggestions.classList.contains('open') }
  })
  expect(moved.open).toBe(true)
  expect(moved.after).toBe(moved.before)
})

// 2026-10-11: Game Mode has no Choose Class / Save Setup / Surprise Me /
// Keybinds / Share and no Map 2 card, and Profile > Hidden has private
// Notes that are saved but never put on the public leaderboard entry.
test('Game Mode is trimmed and Profile has private Notes', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(() => {
    const g = window.__game
    const gone = ['hub-section-choose-class', 'menu-preset-row', 'save-preset-btn', 'surprise-me-btn', 'quick-keybinds-btn', 'open-share-btn', 'share-panel', 'map-select-2', 'class-comparison-table']
      .filter((id) => document.getElementById(id))
    g._openProfilePanel()
    const notes = document.getElementById('profile-notes-input')
    notes.value = 'remember: camp trader sells armor'
    notes.dispatchEvent(new Event('input'))
    const saved = JSON.parse(localStorage.getItem('gayz-settings')).privateNotes
    const hover = getComputedStyle(document.querySelector('.mode-toggle')).backgroundColor
    return { gone, saved, inHidden: !!notes.closest('#profile-page-hidden'), cfgMove: g._playConfig().moveMult, hover }
  })
  expect(r.gone).toEqual([])
  expect(r.saved).toBe('remember: camp trader sells armor')
  expect(r.inHidden).toBe(true)
  expect(r.cfgMove).toBe(1)
})

// 2026-12-13: the Game Mode search finds modes, Deathmatch modes and
// minigames from every tab, a result opens its tab, the panel keeps its
// size; "Surprise me" shows only when "New here?" doesn't.
test('Game Mode search and the Surprise me tag', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(() => {
    const g = window.__game
    g._closeAllMenuPanels?.()
    g.careerStats.totalRuns = 0
    g._updateQuestsDot()
    const newShows = document.getElementById('home-surprise-tag').style.display
    g.careerStats.totalRuns = 3
    g._updateQuestsDot()
    const oldShows = document.getElementById('home-surprise-tag').style.display
    g._openHubPanel()
    const box = () => Math.round(document.querySelector('#hub-panel .panel-box').getBoundingClientRect().height)
    const h0 = box()
    const input = document.getElementById('hub-search-input')
    const find = (q) => {
      input.value = q
      input.dispatchEvent(new Event('input'))
      return [...document.querySelectorAll('.hub-search-result')].map((b) => b.dataset.page)
    }
    const golf = find('golf'), chess = find('chess'), none = find('zzqq')
    const empty = !!document.getElementById('hub-search-empty')
    find('gun game')
    const h1 = box()
    document.querySelector('.hub-search-result').click()
    return { newShows, oldShows, h0, h1, golf, chess, none, empty, cleared: input.value, mode: g.settings.selectedGameMode, dm: g.settings.dmVariant, tab: document.querySelector('#hub-panel .hub-tab.active').dataset.hubPage }
  })
  expect(r.newShows).toBe('none')
  expect(r.oldShows).toBe('')
  expect(r.golf).toContain('survival')
  expect(r.chess).toEqual(['minigames'])
  expect(r.none).toEqual([])
  expect(r.empty).toBe(true)
  expect(r.h1).toBe(r.h0)
  expect(r.cleared).toBe('')
  expect(r.mode).toBe('deathmatch')
  expect(r.dm).toBe('gunGame')
  expect(r.tab).toBe('deathmatch')
})

// 2026-12-13: favorite stars + Recently played chips in the Game Mode panel.
test('Game Mode favorites and Recently played', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(() => {
    const g = window.__game
    localStorage.removeItem('gayz-hub-favorites')
    localStorage.removeItem('gayz-hub-recent')
    g._openHubPanel()
    const box = () => Math.round(document.querySelector('#hub-panel .panel-box').getBoundingClientRect().height)
    const h0 = box()
    const strip = document.getElementById('hub-quick')
    const emptyHidden = strip.style.display
    const before = g.settings.selectedGameMode
    const rush = document.getElementById('game-mode-zombie-rush')
    rush.querySelector('.hub-fav-star').click()
    const starOn = rush.querySelector('.hub-fav-star').classList.contains('on')
    const notPicked = g.settings.selectedGameMode === before
    g.hubFavorites.addRecent('mini:chess')
    g.hubFavorites.render()
    const favChips = [...document.querySelectorAll('#hub-fav-row .hub-quick-chip')].map((c) => c.dataset.key)
    const recentChips = [...document.querySelectorAll('#hub-recent-row .hub-quick-chip')].map((c) => c.dataset.key)
    const h1 = box()
    const searchLabel = document.getElementById('hub-search-input')
    searchLabel.value = 'rush'
    searchLabel.dispatchEvent(new Event('input'))
    const hiddenWhileSearching = strip.style.display
    const names = [...document.querySelectorAll('.hub-search-result span:not(.class-icon-emoji)')].map((s) => s.textContent)
    searchLabel.value = ''
    searchLabel.dispatchEvent(new Event('input'))
    document.querySelector('#hub-fav-row .hub-quick-chip').click()
    return { h0, h1, emptyHidden, starOn, notPicked, favChips, recentChips, hiddenWhileSearching, names, shownAgain: strip.style.display, mode: g.settings.selectedGameMode }
  })
  expect(r.emptyHidden).toBe('none')
  expect(r.starOn).toBe(true)
  expect(r.notPicked).toBe(true)
  expect(r.favChips).toEqual(['mode:zombieRush'])
  expect(r.recentChips).toEqual(['mini:chess'])
  expect(r.h1).toBe(r.h0)
  expect(r.hiddenWhileSearching).toBe('none')
  expect(r.names).not.toContain('☆')
  expect(r.names).not.toContain('★')
  expect(r.shownAgain).toBe('')
  expect(r.mode).toBe('zombieRush')
})

test('Notification bell keeps pop-up messages', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    g.notifyHistory.clear()
    g._showHomepageToast('bell test A')
    g._showHomepageToast('bell test A')
    g._showHomepageToast('bell test B')
    const badge = document.getElementById('notif-bell-count')
    const count = badge.textContent
    const shown = badge.style.display
    document.getElementById('notif-bell').click()
    const box = document.getElementById('notif-history')
    const open = !box.hidden
    const rows = [...box.querySelectorAll('#notif-history-list .notif-text')].map((li) => li.textContent)
    const after = badge.style.display
    document.body.click()
    const closed = box.hidden
    await new Promise((res) => setTimeout(res, 1000))
    const saved = JSON.parse(localStorage.getItem('gayz-notif-history')).list.length
    return { count, shown, open, rows, after, closed, saved }
  })
  expect(r.count).toBe('2')
  expect(r.shown).toBe('')
  expect(r.open).toBe(true)
  expect(r.rows).toEqual(['bell test B', 'bell test A (x2)'])
  expect(r.after).toBe('none')
  expect(r.closed).toBe(true)
  expect(r.saved).toBe(2)
})

test('Shop wishlist: heart, Wishlist tab, afford message, bought items leave', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    localStorage.removeItem('gayz-shop-wishlist')
    localStorage.removeItem('gayz-shop-wish-told')
    g.coins = 0
    g._openShopPanel()
    await new Promise((res) => setTimeout(res, 300))
    const card = document.querySelector('#shop-panel [data-shop-cosmetic]:not(.owned)')
    const id = card.dataset.shopCosmetic
    card.querySelector('.shop-wish-heart').click()
    const notBought = !g.shopCosmetics?.[id]
    const list = g.shopWishlist.list()
    const tab = document.getElementById('shop-group-wish').textContent
    document.getElementById('shop-group-wish').click()
    const rows = document.querySelectorAll('#shop-wish-list .shop-wish-row').length
    document.querySelector('#shop-wish-list [data-wish-go]').click()
    const group = document.querySelector('.shop-group-tab.active').dataset.shopGroup
    const flashed = card.isConnected ? card.classList.contains('shop-wish-flash') : document.querySelector(`[data-shop-cosmetic="${id}"]`).classList.contains('shop-wish-flash')
    g.coins = 1e7
    g._renderCurrencyBar()
    const told = g.notifyHistory.list().slice(-1)[0].t
    g._renderCurrencyBar()
    const toldOnce = g.notifyHistory.list().slice(-1)[0].n
    window.confirm = () => true
    document.querySelector(`#shop-panel [data-shop-cosmetic="${id}"]`).click()
    const afterBuy = g.shopWishlist.list()
    const heartGone = !document.querySelector(`#shop-panel [data-shop-cosmetic="${id}"] .shop-wish-heart`)
    return { id, notBought, list, tab, rows, group, flashed, told, toldOnce, afterBuy, heartGone }
  })
  expect(r.notBought).toBe(true)
  expect(r.list).toEqual([`cosmetic:${r.id}`])
  expect(r.tab).toBe('Wishlist (1)')
  expect(r.rows).toBe(1)
  expect(r.group).toBe('looks')
  expect(r.flashed).toBe(true)
  expect(r.told).toContain('Wishlist: you can buy')
  expect(r.toldOnce).toBe(1)
  expect(r.afterBuy).toEqual([])
  expect(r.heartGone).toBe(true)
})

// 2026-10-11: an HD (128 px) skin from Design a Skin is worn like a normal
// one, and the nameplate is the same on the homepage and in Inventory -
// clan on top with no brackets.
test('HD skins are worn; the nameplate matches in both places', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const c = document.createElement('canvas')
    c.width = 128; c.height = 128
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#3366cc'; ctx.fillRect(0, 0, 128, 128)
    ctx.fillStyle = '#ffcc00'; ctx.fillRect(16, 16, 16, 16) // the face, in 2x pixels
    await g._applyImportedSkin(c.toDataURL('image/png'))
    g.settings.clanName = 'Raiders'
    g.settings.nickname = 'Tester'
    g._renderPlayerTag()
    document.getElementById('menu-inventory-btn').click()
    await new Promise((res) => setTimeout(res, 400))
    const plate = (sel) => {
      const el = document.querySelector(sel)
      const part = (cls) => el.querySelector('.' + cls)
      return {
        text: [...el.children].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.textContent).join('|'),
        clanAbove: part('nameplate-clan').getBoundingClientRect().bottom <= part('nameplate-name').getBoundingClientRect().top + 1,
      }
    }
    return {
      saved: g.settings.customSkinDataUrl.length > 0,
      face: document.getElementById('menu-avatar-photo').src.startsWith('data:image/png'),
      home: plate('#player-showcase-title'),
      inv: plate('#inv-skin-preview-title'),
      spins: g._invSkinAvatar3D?.noSpin !== true,
    }
  })
  expect(r.saved).toBe(true)
  expect(r.face).toBe(true)
  expect(r.home.text).toBe(r.inv.text)
  expect(r.home.text).toBe('1|Tester|Raiders')
  expect(r.home.clanAbove).toBe(true)
  expect(r.inv.clanAbove).toBe(true)
  expect(r.spins).toBe(false)
})

// 2026-10-11: with a panel open, pointing at the right column's buttons or
// profile card lights them up like real hover (the panel's backdrop sits
// over them, so :hover alone never reached them); a Settings checkbox
// that's on shows a check mark; the Market's filters fit their words.
test('right column lights up over a panel; checkbox check; filters fit', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await gotoAndWaitForGame(page)
  await page.evaluate(() => { document.getElementById('store-btn').click(); document.getElementById('commerce-tab-market').click() })
  await page.waitForTimeout(300)
  const at = (id) => page.evaluate((i) => { const r = document.getElementById(i).getBoundingClientRect(); return { x: r.x + r.width - 40, y: r.y + r.height / 2 } }, id)
  const inv = await at('menu-inventory-btn')
  await page.mouse.move(inv.x, inv.y)
  expect(await page.evaluate(() => document.getElementById('menu-inventory-btn').classList.contains('nav-hover'))).toBe(true)
  const badge = await at('menu-player-badge')
  await page.mouse.move(badge.x, badge.y)
  expect(await page.evaluate(() => [document.getElementById('menu-player-badge').classList.contains('nav-hover'), document.getElementById('menu-inventory-btn').classList.contains('nav-hover')])).toEqual([true, false])

  const widths = await page.evaluate(() => ['market-item-filter-btn', 'market-rarity-filter-btn'].map((id) => document.getElementById(id).getBoundingClientRect().width))
  for (const w of widths) expect(w).toBeLessThan(160)

  await page.evaluate(() => window.__game._closeAllMenuPanels())
  const bg = await page.evaluate(() => {
    const cb = document.createElement('input')
    cb.type = 'checkbox'
    cb.className = 'audio-checkbox'
    cb.checked = true
    document.body.appendChild(cb)
    const img = getComputedStyle(cb).backgroundImage
    cb.remove()
    return img
  })
  expect(bg).toContain('svg')
})

// Patch Notes go live at 12am on each player's own clock, and the What's
// New card (top-right corner) never shows a version What's New hasn't got.
test('Patch Notes follow the player\'s clock and the What\'s New card matches them', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    const label = (d) => `${M[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`
    const today = new Date()
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
    const entry = (v, d) => `<div class="changelog-entry"><span class="changelog-date">${v} · ${label(d)}</span><div class="changelog-text"><ul><li>${v} notes</li></ul></div></div>`
    const list = document.getElementById('changelog-list')
    const freshHtml = `<div id="changelog-list">${entry('v9.02', tomorrow)}${entry('v9.01', today)}${list.innerHTML}</div>`
    // A newer build is out: its notes come from the fresh page.
    const realFetch = window.fetch
    window.fetch = async (url) => {
      if (String(url).includes('version.json')) return new Response(JSON.stringify({ id: 'test-build' }))
      if (String(url).includes('index.html')) return new Response(`<html><body>${freshHtml}</body></html>`)
      return realFetch(url)
    }
    g.settings.lastSeenBuildId = ''
    await g._checkForUpdate()
    window.fetch = realFetch
    const visible = [...list.querySelectorAll('.changelog-entry')].filter((el) => getComputedStyle(el).display !== 'none')
    const banner = document.getElementById('update-available-banner')
    const box = banner.getBoundingClientRect()
    return {
      listNewest: visible[0]?.querySelector('.changelog-date')?.textContent || '',
      tomorrowHidden: [...list.querySelectorAll('.changelog-entry')].some((el) => el.textContent.includes('v9.02') && getComputedStyle(el).display === 'none'),
      bannerShows: document.getElementById('update-available-changelog').textContent,
      top: box.top,
      rightGap: window.innerWidth - box.right,
    }
  })
  expect(r.listNewest).toContain('v9.01')
  expect(r.tomorrowHidden).toBe(true)
  expect(r.bannerShows).toContain('v9.01')
  expect(r.bannerShows).not.toContain('v9.02')
  expect(r.top).toBeLessThan(30)
  expect(r.rightGap).toBeLessThan(30)
})

// An update was taken back: a copy of the game made before that says "we
// fixed a problem" and stays up; one made after it gets the normal card.
test('A taken-back update shows the refresh card, only to games that still have it', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const banner = document.getElementById('update-available-banner')
    const realFetch = window.fetch
    const look = async (undo) => {
      window.fetch = async (url) => {
        if (String(url).includes('version.json')) return new Response(JSON.stringify({ id: 'test-build' }))
        if (String(url).includes('undo.json')) return new Response(undo)
        if (String(url).includes('index.html')) return new Response(document.documentElement.outerHTML)
        return realFetch(url)
      }
      banner.style.display = 'none'
      g.settings.lastSeenBuildId = ''
      await g._checkForUpdate()
      window.fetch = realFetch
      const text = document.querySelector('#update-available-changelog .update-undone-text')
      return { shown: banner.style.display, undone: !!text, title: document.getElementById('update-available-title').textContent, timer: banner._fades, fits: !text || text.scrollHeight <= document.getElementById('update-available-changelog').clientHeight + 8 }
    }
    return {
      after: await look(JSON.stringify({ at: Date.now() + 60000 })),
      old: await look(JSON.stringify({ at: 1000 })),
      putBack: await look(JSON.stringify({ at: 0 })),
      never: await look('<!doctype html><html></html>'),
    }
  })
  expect(r.after).toMatchObject({ shown: 'flex', undone: true, title: 'We fixed a problem', timer: false, fits: true })
  for (const k of ['old', 'putBack', 'never']) expect(r[k], k).toMatchObject({ shown: 'flex', undone: false, timer: true })
})

// Shop (2026-10-23): GaygarX costs 500 Gems and sells back for 250, so
// buying and selling can't make Gems. Since 2026-10-24 its button is
// Inspect (was Try On): GaygarX big in the Inspect window, even unowned.
test('Shop: GaygarX price, Inspect, buying', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    g.ownsShopSkin = false
    g.gems = 499
    g._openShopPanel()
    await wait(300)
    const price = document.getElementById('shop-skin-price-amount').textContent
    const shortBuy = g.shopSkinBuyBtn.disabled
    const label = document.getElementById('shop-skin-tryon-btn').textContent
    document.getElementById('shop-skin-tryon-btn').click()
    await wait(300)
    const inspect = document.getElementById('inspect-dialog').style.display === 'flex' && document.getElementById('inspect-title').textContent.includes('GaygarX') && g.shopPanel.style.display === 'flex'
    g._closeInspectDialog()
    const spinning = g._shopSkinAvatar3D.spinSpeed > 0.5
    g.gems = 500
    g._renderShopSkinState()
    window.confirm = () => true
    g.shopSkinBuyBtn.click()
    await wait(100)
    const confetti = document.querySelectorAll('.shop-confetti').length
    return { price, shortBuy, label, inspect, spinning, gems: g.gems, owns: g.ownsShopSkin, confetti }
  })
  const { INVENTORY_SKINS } = await import('../src/game/InventorySkins.js')
  expect(r.price).toBe('500')
  expect(r.shortBuy).toBe(true)
  expect(r.label).toBe('Inspect')
  expect(r.inspect).toBe(true)
  expect(r.spinning).toBe(true)
  expect(r.gems).toBe(0)
  expect(r.owns).toBe(true)
  expect(r.confetti).toBeGreaterThan(0)
  expect(INVENTORY_SKINS.find((s) => s.id === 'gaygarx').sell.amount).toBe(250)
})

// 2026-11-25: Shop > More Skins - 44 skins in 11 sets (12 first, 32 more the
// same day); coins for Common-Rare, gems for Epic and up; buying puts it in
// Inventory and wears it. Set buttons filter to one set.
test('Shop: More Skins sells 44 skins for coins or gems', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    window.confirm = () => true
    g.coins = 600
    g.gems = 400
    g.charSkins = {}
    g._openShopPanel()
    await wait(300)
    const box = () => JSON.stringify(document.querySelector('#shop-panel .panel-box').getBoundingClientRect())
    const before = box()
    const cards = document.querySelectorAll('#shop-more-skins [data-shop-skin]').length
    const sets = document.querySelectorAll('#shop-more-skins .shop-more-skins-set').length
    const snowPrice = document.querySelector('[data-shop-skin="snowman"] .inv-skin-card-price').textContent
    const dragonPrice = document.querySelector('[data-shop-skin="dragon"] .inv-skin-card-price').textContent
    document.querySelector('[data-shop-skin="snowman"]').click()
    await wait(400)
    document.querySelector('[data-shop-skin="firefighter"]').click() // 4,000 coins - too few
    await wait(200)
    document.querySelector('[data-shop-skin="dragon"]').click() // 500 gems - too few
    await wait(200)
    document.querySelector('[data-shop-skin="lavagolem"]').click() // 250 gems
    await wait(400)
    const wearing = g._equippedInventorySkinId()
    document.querySelector('[data-shop-skin="snowman"]').click() // owned: wear it again
    await wait(400)
    document.querySelector('[data-skin-set="space"]').click()
    await wait(200)
    const spaceCards = [...document.querySelectorAll('#shop-more-skins [data-shop-skin]')].map((b) => b.dataset.shopSkin)
    const galaxyPrice = document.querySelector('[data-shop-skin="galaxy"] .inv-skin-card-price').textContent
    const filteredSize = before === box()
    document.querySelector('[data-skin-set="all"]').click()
    await wait(200)
    return {
      spaceCards, galaxyPrice, filteredSize, cardsAfter: document.querySelectorAll('#shop-more-skins [data-shop-skin]').length,
      cards, sets, snowPrice, dragonPrice, coins: g.coins, gems: g.gems, skins: { ...g.charSkins }, wearing,
      wearingAfter: g._equippedInventorySkinId(), sameSize: before === box(),
      noSoonCard: !document.getElementById('shop-soon-skins-name'),
    }
  })
  const { INVENTORY_SKINS } = await import('../src/game/InventorySkins.js')
  expect(r.cards).toBe(44)
  expect(r.sets).toBe(11)
  expect(r.spaceCards).toEqual(['alien', 'astronaut', 'spaceranger', 'galaxy'])
  expect(r.galaxyPrice).toContain('1,000')
  expect(r.filteredSize).toBe(true)
  expect(r.cardsAfter).toBe(44)
  expect(r.snowPrice).toContain('500')
  expect(r.dragonPrice).toContain('500')
  expect(r.coins).toBe(100)
  expect(r.gems).toBe(150)
  expect(r.skins).toEqual({ snowman: 1, lavagolem: 1 })
  expect(r.wearing).toBe('lavagolem')
  expect(r.wearingAfter).toBe('snowman')
  expect(r.sameSize).toBe(true)
  expect(r.noSoonCard).toBe(true)
  expect(INVENTORY_SKINS.find((s) => s.id === 'lavagolem').sell).toEqual({ currency: 'gems', amount: 125 })
  expect(INVENTORY_SKINS.find((s) => s.id === 'snowman').sell).toEqual({ currency: 'coins', amount: 250 })
})

// 2026-11-25: Shop > Bundles - skin + hat + cape, 30% off what you don't
// own yet; buying unlocks the hat and cape and wears all three.
test('Shop: Bundles sell a skin, hat and cape at 30% off', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    window.confirm = () => true
    g.coins = 10500
    g.gems = 0
    g.charSkins = { firefighter: 1 }
    g.shopCosmetics = {}
    g._openShopPanel()
    await wait(300)
    const box = () => JSON.stringify(document.querySelector('#shop-panel .panel-box').getBoundingClientRect())
    const before = box()
    const price = (id) => document.querySelector(`[data-bundle="${id}"] .inv-skin-card-price`).textContent
    const prices = { winter: price('winter'), survivor: price('survivor'), creatures: price('creatures') }
    document.getElementById('inventory-tab-cosmetics')?.click()
    const lockedBefore = document.querySelector('[data-cosmetic="santaHat"]')?.classList.contains('locked')
    document.querySelector('[data-bundle="creatures"]').click() // gems - too few
    await wait(200)
    document.querySelector('[data-bundle="winter"]').click()
    await wait(500)
    g._renderShopSkinState()
    return {
      cards: document.querySelectorAll('#shop-bundles [data-bundle]').length, prices, lockedBefore,
      coins: g.coins, skins: { ...g.charSkins }, owned: { ...g.shopCosmetics },
      hat: g.settings.cosmeticHat, cape: g.settings.cosmeticCape, wearing: g._equippedInventorySkinId(),
      winterNow: price('winter'), sameSize: before === box(),
      saved: JSON.parse(localStorage.getItem('gayz-shop-progress')).shopCosmetics,
    }
  })
  expect(r.cards).toBe(3)
  // Winter: 10,000 (worth 14,300). Survivor: worth 35,700 less the owned
  // Firefighter's 4,000 = 31,700, 30% off -> 22,190 -> 22,200. Dragon: 1,000 gems.
  expect(r.prices.winter).toContain('14,300')
  expect(r.prices.winter).toContain('10,000')
  expect(r.prices.survivor).toContain('31,700')
  expect(r.prices.survivor).toContain('22,200')
  expect(r.prices.creatures).toContain('1,000 gems')
  expect(r.lockedBefore).toBe(true)
  expect(r.coins).toBe(500)
  expect(r.skins).toEqual({ firefighter: 1, snowman: 1 })
  expect(r.owned).toEqual({ santaHat: 1, snowCape: 1 })
  expect(r.saved).toEqual({ santaHat: 1, snowCape: 1 })
  expect(r.hat).toBe('santaHat')
  expect(r.cape).toBe('snowCape')
  expect(r.wearing).toBe('snowman')
  expect(r.winterNow).not.toContain('coins')
  expect(r.sameSize).toBe(true)
  const C = await import('../src/game/Cosmetics.js')
  expect(C.needText('dragonHorns')).toContain('bundle')
})

// 2026-11-25: Shop > Kill Effects - bought for coins and used right away;
// Inventory > Cosmetics lists them (locked until bought) to switch.
test('Shop: Kill Effects buy, use and switch in Inventory', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    window.confirm = () => true
    g.coins = 26000
    g.shopCosmetics = {}
    g.settings.killEffect = ''
    g._openShopPanel()
    await wait(300)
    const cards = document.querySelectorAll('#shop-effects [data-shop-effect]').length
    document.querySelector('[data-shop-effect="pixelKill"]').click() // 50,000 - too few
    await wait(100)
    document.querySelector('[data-shop-effect="snowKill"]').click()
    await wait(300)
    const after = { coins: g.coins, owned: { ...g.shopCosmetics }, using: g.settings.killEffect }
    g._openMenuInventoryPanel()
    document.getElementById('inventory-tab-cosmetics').click()
    await wait(200)
    const locked = document.querySelector('[data-effect="confettiKill"]').classList.contains('locked')
    document.querySelector('[data-effect="confettiKill"]').click() // not owned: nothing
    const stillSnow = g.settings.killEffect
    document.querySelector('[data-effect="snowKill"]').click() // owned + used: stop
    return { cards, after, locked, stillSnow, off: g.settings.killEffect, saved: JSON.parse(localStorage.getItem('gayz-settings')).killEffect }
  })
  expect(r.cards).toBe(3)
  expect(r.after).toEqual({ coins: 1000, owned: { snowKill: 1 }, using: 'snowKill' })
  expect(r.locked).toBe(true)
  expect(r.stillSnow).toBe('snowKill')
  expect(r.off).toBe('')
  expect(r.saved).toBe('')
})

// 2026-11-25: Shop > Walk Trails - same as Kill Effects, own setting.
test('Shop: Walk Trails buy and use', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    window.confirm = () => true
    g.coins = 10100
    g.shopCosmetics = {}
    g.settings.walkTrail = ''
    g.settings.killEffect = ''
    g._openShopPanel()
    await wait(300)
    const cards = document.querySelectorAll('#shop-trails [data-shop-effect]').length
    document.querySelector('[data-shop-effect="footprintTrail"]').click()
    await wait(300)
    const label = document.querySelector('[data-shop-effect="footprintTrail"] .inv-skin-card-price').textContent
    g._openMenuInventoryPanel()
    document.getElementById('inventory-tab-cosmetics').click()
    await wait(200)
    const rows = document.querySelectorAll('#cosmetics-trails [data-effect]').length
    return { cards, coins: g.coins, trail: g.settings.walkTrail, kill: g.settings.killEffect, label, rows }
  })
  expect(r).toEqual({ cards: 3, coins: 100, trail: 'footprintTrail', kill: '', label: 'Using', rows: 3 })
})

// 2026-11-25: Shop > Jump Effects and Death Effects - 4 cards each, buy
// one and it's used at once; Inventory > Cosmetics lists them too.
test('Shop: Jump Effects and Death Effects buy and use', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    window.confirm = () => true
    g.coins = 35100
    g.shopCosmetics = {}
    g.settings.jumpEffect = ''
    g.settings.deathEffect = ''
    g._openShopPanel()
    await wait(300)
    const jumps = document.querySelectorAll('#shop-jumps [data-shop-effect]').length
    const deaths = document.querySelectorAll('#shop-deaths [data-shop-effect]').length
    document.querySelector('[data-shop-effect="cloudJump"]').click()
    await wait(200)
    document.querySelector('[data-shop-effect="ghostDeath"]').click()
    await wait(200)
    const label = document.querySelector('[data-shop-effect="ghostDeath"] .inv-skin-card-price').textContent
    g._openMenuInventoryPanel()
    document.getElementById('inventory-tab-cosmetics').click()
    await wait(200)
    const rows = document.querySelectorAll('#cosmetics-jumps [data-effect], #cosmetics-deaths [data-effect]').length
    return { jumps, deaths, coins: g.coins, jump: g.settings.jumpEffect, death: g.settings.deathEffect, label, rows }
  })
  expect(r).toEqual({ jumps: 4, deaths: 4, coins: 100, jump: 'cloudJump', death: 'ghostDeath', label: 'Using', rows: 8 })
})

// 2026-11-25: Shop > Name Styles, Chat Bubbles and Profile Frames - 4
// cards each; buy one and it's used at once: the name on the homepage gets
// the style and the face picture the frame. Inventory > Cosmetics lists them.
test('Shop: Name Styles, Chat Bubbles and Profile Frames', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    window.confirm = () => true
    g.coins = 45100
    g.shopCosmetics = {}
    g.settings.nameStyle = ''
    g.settings.chatBubble = ''
    g.settings.profileFrame = ''
    g._openShopPanel()
    await wait(300)
    const cards = ['#shop-namestyles', '#shop-chatbubbles', '#shop-frames'].map((id) => document.querySelectorAll(`${id} [data-shop-effect]`).length)
    document.querySelector('[data-shop-effect="glowName"]').click()
    await wait(200)
    document.querySelector('[data-shop-effect="pinkBubble"]').click()
    await wait(200)
    document.querySelector('[data-shop-effect="goldFrame"]').click()
    await wait(200)
    const named = document.querySelectorAll('.nameplate-name.nstyle-glowName').length > 0
    const framed = document.getElementById('menu-avatar-icon').classList.contains('pframe-goldFrame')
    g._openMenuInventoryPanel()
    document.getElementById('inventory-tab-cosmetics').click()
    await wait(200)
    const rows = document.querySelectorAll('#cosmetics-namestyles [data-effect], #cosmetics-chatbubbles [data-effect], #cosmetics-frames [data-effect]').length
    // Using it again takes it off.
    document.querySelector('#cosmetics-frames [data-effect="goldFrame"]').click()
    await wait(100)
    const unframed = !document.getElementById('menu-avatar-icon').classList.contains('pframe')
    return { cards, coins: g.coins, ns: g.settings.nameStyle, cb: g.settings.chatBubble, named, framed, rows, unframed }
  })
  expect(r).toEqual({ cards: [4, 4, 4], coins: 100, ns: 'glowName', cb: 'pinkBubble', named: true, framed: true, rows: 12, unframed: true })
})

// 2026-11-25: Shop > Kill / Hit / Jump / Footstep Sounds - 4 packs each;
// buying one uses it and plays it once; Inventory > Cosmetics lists them;
// Settings > Audio has an on/off switch per kind, on by default.
test('Shop: sound packs buy, play and Settings switches', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    window.confirm = () => true
    const played = []
    const real = window.__audioEngine._playSfx.bind(window.__audioEngine)
    window.__audioEngine._playSfx = (name, o) => { played.push(name); return real(name, o) }
    g.coins = 20100
    g.shopCosmetics = {}
    for (const k of ['killSound', 'hitSound', 'jumpSound', 'stepSound']) g.settings[k] = ''
    g._openShopPanel()
    await wait(300)
    const cards = ['#shop-killsounds', '#shop-hitsounds', '#shop-jumpsounds', '#shop-stepsounds'].map((id) => document.querySelectorAll(`${id} [data-shop-effect]`).length)
    document.querySelector('[data-shop-effect="chipsKill"]').click()
    await wait(100)
    document.querySelector('[data-shop-effect="clickStep"]').click()
    await wait(100)
    g._openMenuInventoryPanel()
    document.getElementById('inventory-tab-cosmetics').click()
    await wait(200)
    const rows = document.querySelectorAll('#cosmetics-killsounds [data-effect], #cosmetics-hitsounds [data-effect], #cosmetics-jumpsounds [data-effect], #cosmetics-stepsounds [data-effect]').length
    const switches = ['kill', 'hit', 'jump', 'step'].map((k) => document.getElementById(`ms-${k}-sounds`)?.checked)
    return { cards, coins: g.coins, kill: g.settings.killSound, step: g.settings.stepSound, played, rows, switches }
  })
  expect(r).toEqual({ cards: [4, 4, 4, 4], coins: 100, kill: 'chipsKill', step: 'clickStep', played: ['pk_chips', 'pk_click'], rows: 16, switches: [true, true, true, true] })
})

// 2026-11-25: Shop > Gun Skins - same cards as Kill Effects (one skin
// for every gun); Inventory > Cosmetics lists them, and the Gallery's
// Weapon tab shows every one with its price or Using.
test('Shop: Gun Skins buy and use, Gallery Weapon tab shows them', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    window.confirm = () => true
    g.coins = 10500
    g.shopCosmetics = {}
    g.settings.gunSkin = ''
    g.settings.killEffect = ''
    g._openShopPanel()
    await wait(300)
    const cards = document.querySelectorAll('#shop-gunskins [data-shop-effect]').length
    document.querySelector('[data-shop-effect="goldGun"]').click() // 50,000 - too few
    await wait(100)
    document.querySelector('[data-shop-effect="camoGun"]').click()
    await wait(300)
    const after = { coins: g.coins, owned: { ...g.shopCosmetics }, using: g.settings.gunSkin }
    g._openMenuInventoryPanel()
    document.getElementById('inventory-tab-cosmetics').click()
    await wait(200)
    const rows = document.querySelectorAll('#cosmetics-gunskins [data-effect]').length
    const goldLocked = document.querySelector('#cosmetics-gunskins [data-effect="goldGun"]').classList.contains('locked')
    // The Gallery is online-only; its Weapon tab is drawn the same way.
    g._closeAllMenuPanels()
    g.galleryPanel.style.display = 'flex'
    document.getElementById('gallery-tab-weapon').click()
    await wait(300)
    const page2 = document.getElementById('gallery-weapon-page')
    const gallery = {
      shown: !page2.hidden,
      cards: page2.querySelectorAll('[data-gunskin]').length,
      camo: page2.querySelector('[data-gunskin="camoGun"] .inv-skin-card-price')?.textContent,
      soonTag: !!document.querySelector('#gallery-tab-weapon .gallery-soon-tag'),
    }
    return { cards, after, rows, goldLocked, gallery }
  })
  expect(r.cards).toBe(11)
  expect(r.after).toEqual({ coins: 500, owned: { camoGun: 1 }, using: 'camoGun' })
  expect(r.rows).toBe(11)
  expect(r.goldLocked).toBe(true)
  expect(r.gallery).toEqual({ shown: true, cards: 11, camo: 'Using', soonTag: false })
})

// 2026-11-25: Shop > Pet Hats, Pet Paints, Ride Paints (PetRideLooks.js) -
// bought with coins, used at once, picked again in Inventory > Cosmetics.
test('Shop: Pet Hats, Pet Paints and Ride Paints', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    window.confirm = () => true
    g.coins = 30000
    g.shopCosmetics = {}
    Object.assign(g.settings, { petHat: '', petPaint: '', ridePaint: '' })
    g._openShopPanel()
    await wait(300)
    const count = (id) => document.querySelectorAll(`#${id} [data-shop-effect]`).length
    const cards = [count('shop-pethats'), count('shop-petpaints'), count('shop-ridepaints')]
    const imgs = [...document.querySelectorAll('#shop-ridepaints img')].every((i) => i.src.startsWith('data:image/png'))
    document.querySelector('[data-shop-effect="petCrown"]').click() // 50,000 - too few
    await wait(100)
    document.querySelector('[data-shop-effect="petPartyHat"]').click()
    document.querySelector('[data-shop-effect="rideBlue"]').click()
    await wait(300)
    const after = { coins: g.coins, owned: { ...g.shopCosmetics }, hat: g.settings.petHat, ride: g.settings.ridePaint }
    g._openMenuInventoryPanel()
    document.getElementById('inventory-tab-cosmetics').click()
    await wait(200)
    const rows = ['cosmetics-pethats', 'cosmetics-petpaints', 'cosmetics-ridepaints'].map((id) => document.querySelectorAll(`#${id} [data-effect]`).length)
    // Click the owned hat in Inventory: taken off.
    document.querySelector('#cosmetics-pethats [data-effect="petPartyHat"]').click()
    const off = g.settings.petHat
    g._closeAllMenuPanels()
    return { cards, imgs, after, rows, off }
  })
  expect(r.cards).toEqual([8, 6, 7])
  expect(r.imgs).toBe(true)
  expect(r.after).toEqual({ coins: 10000, owned: { petPartyHat: 1, rideBlue: 1 }, hat: 'petPartyHat', ride: 'rideBlue' })
  expect(r.rows).toEqual([8, 6, 7])
  expect(r.off).toBe('')
})

// 2026-11-25: Shop > Hats, Capes and Back Items - coins or gems, worn
// right away; a new Back slot (wings / packs) worn WITH a cape; Inventory
// > Cosmetics lists them; the body really wears all three.
test('Shop: Hats, Capes and Back Items buy and wear', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    window.confirm = () => true
    g.coins = 20000
    g.gems = 600
    g.shopCosmetics = {}
    Object.assign(g.settings, { cosmeticHat: '', cosmeticCape: '', cosmeticBack: '' })
    g._openShopPanel()
    await wait(300)
    const counts = ['shop-hats', 'shop-capes', 'shop-backs'].map((id) => document.querySelectorAll(`#${id} [data-shop-cosmetic]`).length)
    document.querySelector('[data-shop-cosmetic="topHat"]').click() // 25,000 coins - too few
    await wait(100)
    document.querySelector('[data-shop-cosmetic="beanie"]').click() // 10,000 coins
    document.querySelector('[data-shop-cosmetic="angelWings"]').click() // 500 gems
    document.querySelector('[data-shop-cosmetic="zebraCape"]').click() // 10,000 coins
    await wait(300)
    const after = { coins: g.coins, gems: g.gems, owned: { ...g.shopCosmetics }, hat: g.settings.cosmeticHat, cape: g.settings.cosmeticCape, back: g.settings.cosmeticBack }
    const label = document.querySelector('[data-shop-cosmetic="angelWings"] .inv-skin-card-price').textContent
    g._openMenuInventoryPanel()
    document.getElementById('inventory-tab-cosmetics').click()
    await wait(200)
    const backs = document.querySelectorAll('#cosmetics-backs [data-cosmetic]').length
    const jetLocked = document.querySelector('#cosmetics-backs [data-cosmetic="jetpack"]').classList.contains('locked')
    document.querySelector('#cosmetics-backs [data-cosmetic="angelWings"]').click() // take it off
    return { counts, after, label, backs, jetLocked, off: g.settings.cosmeticBack, saved: JSON.parse(localStorage.getItem('gayz-settings')).cosmeticBack }
  })
  expect(r.counts).toEqual([10, 6, 8])
  expect(r.after).toEqual({ coins: 0, gems: 100, owned: { beanie: 1, angelWings: 1, zebraCape: 1 }, hat: 'beanie', cape: 'zebraCape', back: 'angelWings' })
  expect(r.label).toBe('Wearing')
  // On a body: all three, the wings pushed out past the cape.
  const C = await import('../src/game/Cosmetics.js')
  const THREE = await import('three')
  const char = new THREE.Group()
  C.wearCosmetics(char, 'beanie', '', 'angelWings')
  const zNoCape = char.userData.worn.backObj.position.z
  C.wearCosmetics(char, 'beanie', 'zebraCape', 'angelWings')
  expect(char.children.map((c) => c.name).sort()).toEqual(['cosmeticBack', 'cosmeticCape', 'zombieHat'])
  expect(char.userData.worn.backObj.position.z).toBeLessThan(zNoCape)
  C.wearCosmetics(char, '', '', '')
  expect(char.children.length).toBe(0)
  expect(r.backs).toBe(8)
  expect(r.jetLocked).toBe(true)
  expect(r.off).toBe('')
  expect(r.saved).toBe('')
})

// 2026-10-24: right-column number badges, leaderboard rows that open a
// player's profile, no account row on General, Terms/Privacy without the
// disclaimer and with a build-dated "Last updated", the clan list preloaded.
test('number badges, clickable leaderboard, General without account row, legal pages', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    // Two finished quests waiting to be claimed (and both unseen - the
    // finished number wins, the new-quests circle stays hidden).
    g.rollingQuests.activeQuests = () => [1, 2].map((spawnedAt) => ({ spawnedAt, progress: 5, template: { target: 5 } }))
    g._updateQuestsDot()
    const claim = document.getElementById('quests-claim-dot')
    out.quest = [claim.style.display, claim.textContent, document.getElementById('quests-new-dot').style.display]
    // A circle with the number; pointing at the button changes nothing
    // (2026-10-31) - checked below with a real hover.
    const questsLabel = document.querySelector('#quests-btn > span:not(.nav-badge-dot)')
    out.questLabel = getComputedStyle(questsLabel, '::after').content
    out.circleShown = claim.getClientRects().length > 0
    out.account = ['cloudsave-avatar', 'cloudsave-account-name', 'cloudsave-sync-now-btn', 'cloudsave-signout-btn'].map((id) => !!document.getElementById(id))
    out.conflict = !!document.getElementById('cloudsave-conflict')
    g._cloudUid = 'me-uid'
    g._renderLeaderboardRows([{ uid: 'a', name: 'Tazbot', bestNight: 9, bestKills: 217 }, { uid: 'me-uid', name: 'Me', bestNight: 4, bestKills: 5 }])
    const rows = [...document.querySelectorAll('#cloudsave-leaderboard-list .lb-row:not(.lb-head)')]
    out.rows = rows.map((row) => [row.querySelector('.lb-rank').textContent, row.classList.contains('me'), [...row.querySelectorAll('.lb-stat')].map((s) => s.textContent)])
    let opened = null
    g._openOtherPlayerProfile = (uid, name) => { opened = [uid, name] }
    rows[0].querySelector('.lb-name-link').click()
    out.opened = opened
    g._openTermsPanel()
    out.notes = document.querySelectorAll('.legal-note').length
    out.updated = document.querySelector('#terms-content .legal-updated').textContent
    out.clanLoaded = await Promise.race([g._fetchClanRanking().then(() => true), new Promise((res) => setTimeout(() => res('slow'), 8000))])
    return out
  })
  expect(r.quest).toEqual(['', '2', 'none'])
  expect(r.questLabel).toBe('none')
  expect(r.circleShown).toBe(true)
  expect(r.account).toEqual([false, false, false, false])
  expect(r.conflict).toBe(true)
  expect(r.rows).toEqual([['1', false, ['9', '217']], ['2', true, ['4', '5']]])
  expect(r.opened).toEqual(['a', 'Tazbot'])
  expect(r.notes).toBe(0)
  expect(r.updated).toMatch(/^Last updated: [A-Z][a-z]+ \d{1,2}, 20\d\d$/)
  expect(r.clanLoaded).toBe(true)
  // Pointing at Quests changes nothing: the circle stays, no "(2)".
  await page.evaluate(() => {
    for (const id of ['terms-panel', 'privacy-panel']) document.getElementById(id)?.querySelector('.panel-close-btn')?.click()
  })
  await page.hover('#quests-btn')
  const hover = await page.evaluate(() => ({
    label: getComputedStyle(document.querySelector('#quests-btn > span:not(.nav-badge-dot)'), '::after').content,
    circle: document.getElementById('quests-claim-dot').getClientRects().length > 0,
  }))
  expect(hover).toEqual({ label: 'none', circle: true })
})

// 2026-10-30: Lock sits between Sell and Inspect in the Inventory's card
// menu. A locked card shows a lock on its corner and can't be sold or put
// on the Market until it's unlocked; it stays locked through a reload.
test('Inventory: Lock keeps a skin from being sold or listed', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    g.ownsShopSkin = true
    document.getElementById('menu-inventory-btn').click()
    await wait(300)
    g._renderInventorySkins()
    const card = () => document.querySelector('[data-inventory-skin="gaygarx"]')
    const out = {}
    card().click()
    out.order = [...document.querySelectorAll('#inv-skin-menu button')].map((b) => b.id.replace('inv-skin-menu-', ''))
    out.lockLabel = g.invSkinMenuLock.textContent
    out.sellOpenBefore = !g.invSkinMenuSell.classList.contains('locked')
    g.invSkinMenuLock.click()
    await wait(50)
    out.saved = g.settings.lockedSkins.includes('character:gaygarx')
    out.icon = !!card().querySelector('.inv-skin-card-lock') && card().classList.contains('locked')
    card().click()
    out.unlockLabel = g.invSkinMenuLock.textContent
    out.sellLocked = g.invSkinMenuSell.classList.contains('locked') && g.invSkinMenuMarket.classList.contains('locked')
    g.invSkinMenuSell.click()
    out.noSellDialog = document.getElementById('trade-dialog')?.style.display !== 'flex'
    card().click()
    g.invSkinMenuLock.click()
    await wait(50)
    out.unlocked = !g.settings.lockedSkins.includes('character:gaygarx') && !card().querySelector('.inv-skin-card-lock')
    return out
  })
  expect(r).toEqual({
    order: ['equip', 'market', 'auction', 'sell', 'lock', 'inspect'],
    lockLabel: 'Lock', sellOpenBefore: true, saved: true, icon: true, unlockLabel: 'Unlock', sellLocked: true, noSellDialog: true, unlocked: true,
  })
})

// 2026-10-31: homepage extras (HomeExtras.js) - corner cards or one Today
// panel (Settings > General > Homepage), Continue / New here? tags on
// Play, a tap on your character plays an emote, December snow.
test('homepage extras: cards, Today panel, Play tags, emote', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = {}
    g.careerStats.xp = 600
    g.runHistory = [{ night: 7, kills: 43, ts: Date.now() }]
    g.bestStats.bestWave = 12
    g._renderHomeExtras()
    const text = (id) => document.getElementById(id).textContent
    out.left = text('home-extras-left')
    out.right = text('home-extras-right')
    out.noTip = !document.querySelector('[data-card="tip"]')
    out.noTop3 = !document.querySelector('[data-card="top3"]')
    // Nothing in the corners covers the character, the nav or the links.
    // (2026-11-23) World Goal sits top-left with the character's name just
    // under it - the name is pulled into the empty room above the head, so
    // the check is against the name (the head is below it), not the box.
    document.getAnimations().filter((a) => /^gz-in-/.test(a.animationName || '')).forEach((a) => a.finish())
    const box = (sel) => document.querySelector(sel).getBoundingClientRect()
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
    const visibleCards = [...document.querySelectorAll('.home-extras > *')].filter((c) => c.getClientRects().length)
    out.cards = visibleCards.length
    out.overlaps = visibleCards.filter((c) => ['#menu-nav-buttons', '#player-showcase-header', '#menu-links-row', '#play-btn'].some((s) => document.querySelector(s) && hit(c.getBoundingClientRect(), box(s)))).length
    out.headerUnderCards = visibleCards.filter((c) => c.closest('#home-extras-left')).every((c) => c.getBoundingClientRect().bottom <= box('#player-showcase-header').top)
    // The Today panel layout.
    g.homeExtrasLayoutSelect.value = 'panel'
    g.homeExtrasLayoutSelect.dispatchEvent(new Event('change'))
    out.panelCorner = text('home-extras-right')
    out.leftEmpty = document.getElementById('home-extras-left').children.length
    document.getElementById('home-today-btn').click()
    await wait(100)
    out.panelOpen = getComputedStyle(document.getElementById('today-panel')).display
    out.panelCards = document.querySelectorAll('#today-panel-list .home-x-card').length
    document.querySelector('#today-panel .panel-close-btn').click()
    out.panelClosed = getComputedStyle(document.getElementById('today-panel')).display
    g.homeExtrasLayoutSelect.value = 'cards'
    g.homeExtrasLayoutSelect.dispatchEvent(new Event('change'))
    // New here? with no runs; Continue once a run is saved.
    g.careerStats.totalRuns = 0
    localStorage.removeItem('gayz-play-saved-run')
    g._renderHomeExtras()
    const shown = (id) => getComputedStyle(document.getElementById(id)).display !== 'none'
    out.newHere = [shown('home-newhere-tag'), shown('home-continue-tag')]
    localStorage.setItem('gayz-play-saved-run', JSON.stringify({ v: 1, wave: 6, mode: 'classic', difficulty: 'hard' }))
    g._renderHomeExtras()
    out.cont = [shown('home-newhere-tag'), shown('home-continue-tag'), document.getElementById('home-continue-tag').textContent]
    localStorage.removeItem('gayz-play-saved-run')
    // A tap on the character plays an emote.
    const avatar = g._menuAvatar3D
    avatar.onTap()
    out.emote = !!avatar._emote
    // (A slow test machine draws a frame now and then: look for a while.)
    out.armMoved = false
    for (let i = 0; i < 100 && !out.armMoved; i++) {
      await wait(50)
      out.armMoved = Math.abs(avatar.character.limbPivots.armR.rotation.x) > 0.1
    }
    out.holiday = document.documentElement.dataset.holiday
    return out
  })
  expect(r.left).not.toMatch(/Level/)
  // Last Run, Invite a friend and the tip of the day were removed
  // (2026-11-22); World Goal sits top-left under the coins bar (2026-11-23).
  expect(r.left).not.toMatch(/Wave 7 · 43 kills/)
  expect(r.right).not.toMatch(/streak|Invite a friend/i)
  expect(r.left).toMatch(/World Goal/i)
  expect(r.noTip).toBe(true)
  expect(r.noTop3).toBe(true)
  expect(r.cards).toBeGreaterThan(0)
  expect(r.overlaps).toBe(0)
  expect(r.headerUnderCards).toBe(true)
  expect(r.panelCorner).toMatch(/Today/)
  expect(r.leftEmpty).toBe(0)
  expect(r.panelOpen).toBe('flex')
  expect(r.panelCards).toBe(3) // World Goal, Weekly Story, World Outbreak (Map of the Week shows only once a map is found)
  expect(r.panelClosed).toBe('none')
  expect(r.newHere).toEqual([true, false])
  expect(r.cont).toEqual([false, true, '▶ Continue Wave 6 · Hard'])
  expect(r.emote).toBe(true)
  expect(r.armMoved).toBe(true)
  const d = new Date()
  expect(r.holiday).toBe(d.getMonth() === 11 ? 'winter' : '')
})

// Monthly theme (2026-11-11): the look follows the month by itself - from
// the very first paint - and Sakura Dream is April's look all year.
test('Monthly theme picks the look of the current month, from the first paint', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('gayz-settings', JSON.stringify({ uiTheme: 'monthly' }))
    Date.prototype.getMonth = function () { return 9 }
  })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(() => {
    const root = document.documentElement
    return {
      pic: root.dataset.pictureTheme,
      picture: root.classList.contains('ui-theme-picture'),
      image: root.style.getPropertyValue('--clean-bg-image'),
      font: getComputedStyle(document.getElementById('play-btn')).fontFamily,
      card: document.getElementById('theme-picker-monthly-img').getAttribute('src'),
      saved: JSON.parse(localStorage.getItem('gayz-picture-themes') || '[]').map((p) => p.id).length,
    }
  })
  expect(r).toEqual({ pic: 'bloodmoon', picture: true, image: 'url("/images/month-10-bloodmoon.webp")', font: expect.stringContaining('Creepster'), card: '/images/month-10-bloodmoon-preview.jpg', saved: 12 })
  // A reload now paints straight from the saved looks (index.html), before Game runs.
  await page.goto(page.url())
  const first = await page.evaluate(() => document.documentElement.dataset.pictureTheme)
  expect(first).toBe('bloodmoon')
  // Sakura Dream stays April's look whatever the month.
  await page.evaluate(() => document.getElementById('theme-picker-sakura').click())
  expect(await page.evaluate(() => document.documentElement.dataset.pictureTheme)).toBe('sakura')
})

// Homepage unlock ladder (HomeUnlocks.js, 2026-11-15): a brand-new player
// starts with a short homepage, finished games unlock the rest (1 / 3 / 5),
// More... opens everything for good, Discord never hides. Automated
// browsers are never enrolled, so this test turns the ladder on itself.
test('homepage unlock ladder: a new player\'s Day 1 streak message waits for the first game', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('ladder-seeded')) {
      sessionStorage.setItem('ladder-seeded', '1')
      localStorage.setItem('gayz-home-ladder', 'on')
    }
  })
  // The last evening of the week: the "weekly challenge ends soon" message
  // has to wait for the first game too.
  await page.clock.setFixedTime(new Date(2026, 11, 18, 21, 0))
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = { held: g._heldHomeToast || '', toastBefore: document.getElementById('lore-toast').classList.contains('show') }
    const toasts = []
    const orig = g._showLoreToast.bind(g)
    g._showLoreToast = (msg) => { toasts.push(msg); orig(msg) }
    g.settings.toastDuration = 1 // the held one waits one toast's length
    g.careerStats.totalRuns += 1
    g._refreshHomeUnlocks({ announce: true })
    out.right = toasts.length
    await new Promise((res) => setTimeout(res, 400))
    out.toasts = toasts
    out.heldAfter = g._heldHomeToast
    return out
  })
  expect(r.held).not.toBe('')
  expect(r.toastBefore).toBe(false)
  expect(r.right).toBe(1) // "unlocked" first
  expect(r.toasts.length).toBe(2)
  expect(r.toasts[1]).toBe(r.held)
  expect(r.heldAfter).toBeNull()
})

test('homepage unlock ladder: new players see fewer buttons, games unlock the rest', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('ladder-seeded')) {
      sessionStorage.setItem('ladder-seeded', '1')
      localStorage.setItem('gayz-home-ladder', 'on')
    }
  })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    // The Market tab sits in the (closed) Commerce panel: only its own CSS hide counts.
    const seen = (ids) => ids.map((id) => (id === 'commerce-tab-market' ? getComputedStyle(document.getElementById(id)).display !== 'none' : !!document.getElementById(id)?.offsetParent))
    const g = window.__game
    const ids = ['hub-btn', 'store-btn', 'server-btn', 'commerce-tab-market', 'build-mode-btn', 'nav-discord-link', 'menu-more-btn']
    const out = { firstTier: document.documentElement.dataset.homeTier }
    out.tier0 = seen(ids)
    g._heldHomeToast = null // its own test (above); here only the "unlocked" ones count
    const toasts = []
    const orig = g._showLoreToast.bind(g)
    g._showLoreToast = (msg) => { toasts.push(msg); orig(msg) }
    const finishGame = () => {
      g.careerStats.totalRuns += 1
      g._refreshHomeUnlocks({ announce: true })
    }
    await finishGame()
    out.tier1 = seen(ids)
    await finishGame(); await finishGame()
    out.tier3 = seen(ids)
    await finishGame(); await finishGame()
    out.tier5 = seen(ids)
    out.ladderAfter5 = localStorage.getItem('gayz-home-ladder')
    out.toasts = toasts.length
    // Nav Order never lists the More button.
    g._renderNavOrderList()
    out.navOrderHasMore = !!document.querySelector('.nav-order-row[data-id="menu-more-btn"]')
    out.navOrderRows = document.querySelectorAll('.nav-order-row').length
    return out
  })
  expect(r.firstTier).toBe('0')
  //            hub   store  server market editor discord more
  expect(r.tier0).toEqual([true, false, false, false, false, true, true])
  expect(r.tier1).toEqual([true, true, false, false, false, true, true])
  expect(r.tier3).toEqual([true, true, true, false, false, true, true])
  expect(r.tier5).toEqual([true, true, true, true, true, true, false])
  expect(r.ladderAfter5).toBe('off')
  expect(r.toasts).toBe(3)
  expect(r.navOrderHasMore).toBe(false)
  expect(r.navOrderRows).toBe(10)

  // More... opens everything and it stays that way after a reload.
  await page.evaluate(() => {
    localStorage.setItem('gayz-home-ladder', 'on')
    // In memory too: the game saves its own count (5) while the page
    // reloads, which on slow CI machines undid the 0 below.
    window.__game.careerStats.totalRuns = 0
    const s = JSON.parse(localStorage.getItem('gayz-career-stats') || '{}')
    s.totalRuns = 0
    localStorage.setItem('gayz-career-stats', JSON.stringify(s))
  })
  await page.reload()
  await page.waitForFunction(() => window.__game)
  // Slow CI machines can set the tier a moment after __game exists.
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.homeTier), { timeout: 15000 }).toBe('0')
  await page.evaluate(() => document.getElementById('menu-more-btn').click())
  await page.reload()
  await page.waitForFunction(() => window.__game)
  const after = await page.evaluate(() => ({ tier: document.documentElement.dataset.homeTier ?? null, market: getComputedStyle(document.getElementById('commerce-tab-market')).display !== 'none' }))
  expect(after).toEqual({ tier: null, market: true })
})

// Shop > Name & ID (2026-11-15): changing your name costs 100 Gems (Shop
// card and the pencil box both charge), a custom ID costs 10,000 and is
// checked online first ("This ID is already taken"). New random IDs are
// 5-10 letters/numbers; an old 6-letter ID is kept.
test('shop name change costs 100 gems and custom IDs are 5-10 characters and blocked when taken', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1')
      const s = JSON.parse(localStorage.getItem('gayz-settings') || '{}')
      localStorage.setItem('gayz-settings', JSON.stringify({ ...s, playerId: 'OLD123', nickname: 'Tester' }))
    }
  })
  await gotoAndWaitForGame(page)
  const dialogs = []
  page.on('dialog', (d) => { dialogs.push(d.message()); d.accept() })

  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const out = { keptOldId: g.settings.playerId }
    g._openShopPanel()
    document.getElementById('shop-group-profile').click()
    await wait(100)
    const status = () => document.getElementById('shop-id-status').textContent
    out.cardsShown = !!document.getElementById('shop-name-buy-btn').offsetParent && !!document.getElementById('shop-id-buy-btn').offsetParent
    out.currentIdText = document.getElementById('shop-id-current').textContent

    // Pencil box with too few gems: nothing changes.
    g.gems = 50
    g._renderShopSkinState()
    g._revealNicknameEditor()
    g.nicknameInput.value = 'Cheapo'
    g._confirmNicknameEdit()
    out.poorName = g.settings.nickname
    out.poorGems = g.gems
    out.nameBtnDisabledWhenPoor = document.getElementById('shop-name-buy-btn').disabled

    // Pencil box with enough gems: confirm is accepted, 100 gems spent.
    g.gems = 500
    g._renderShopSkinState()
    g._revealNicknameEditor()
    g.nicknameInput.value = 'Richie'
    g._confirmNicknameEdit()
    out.paidName = g.settings.nickname
    out.paidGems = g.gems
    // Same name again costs nothing.
    g._revealNicknameEditor()
    g._confirmNicknameEdit()
    out.sameNameGems = g.gems

    // Shop card.
    document.getElementById('shop-name-input').value = 'CardName'
    document.getElementById('shop-name-buy-btn').click()
    out.cardName = g.settings.nickname
    out.cardGems = g.gems

    // Custom ID.
    const idInput = document.getElementById('shop-id-input')
    const buy = async (text) => {
      idInput.value = text
      idInput.dispatchEvent(new Event('input'))
      document.getElementById('shop-id-buy-btn').disabled = false
      document.getElementById('shop-id-buy-btn').click()
      await wait(50)
      return { status: status(), id: g.settings.playerId, gems: g.gems, typed: idInput.value }
    }
    g.gems = 25000
    g._renderShopSkinState()
    g._cloudUid = null
    out.signedOut = await buy('GAYMI')
    const claimed = []
    // Pinned: on slow CI machines the real sign-in check can finish now
    // and set _cloudUid back to null in the middle of the test.
    Object.defineProperty(g, '_cloudUid', { configurable: true, get: () => 'test-uid', set: () => {} })
    g.__idBackendForTests = {
      isConfigured: () => true,
      isPlayerIdTaken: async (id) => id === 'TAKEN1',
      claimPlayerId: async (uid, id) => { claimed.push(id) },
      releasePlayerId: async () => {},
    }
    out.tooShort = await buy('ab1')
    out.cleanedInput = (idInput.value = 'ab-c!d', idInput.dispatchEvent(new Event('input')), idInput.value)
    out.taken = await buy('taken1')
    // Banned / warned in the last 30 days: the Shop says no, nothing spent.
    g.__idBackendForTests.isIdShopBlocked = async () => true
    out.blocked = await buy('gaymi')
    g.__idBackendForTests.isIdShopBlocked = async () => false
    out.bought = await buy('gaymi')
    out.claimed = claimed
    out.badgeText = g.menuPlayerTag.textContent
    out.saved = JSON.parse(localStorage.getItem('gayz-settings')).playerId
    out.ten = await buy('ABCDE12345')
    out.tooPoor = await buy('ZZZZZ')
    g._closeAllMenuPanels()
    return out
  })

  expect(r.keptOldId).toBe('OLD123')
  expect(r.cardsShown).toBe(true)
  expect(r.currentIdText).toContain('#OLD123')
  expect(r.poorName).toBe('Tester')
  expect(r.poorGems).toBe(50)
  expect(r.nameBtnDisabledWhenPoor).toBe(true)
  expect(r.paidName).toBe('Richie')
  expect(r.paidGems).toBe(400)
  expect(r.sameNameGems).toBe(400)
  expect(r.cardName).toBe('CardName')
  expect(r.cardGems).toBe(300)
  expect(r.signedOut).toMatchObject({ id: 'OLD123', gems: 25000 })
  expect(r.signedOut.status).toMatch(/Sign in/)
  expect(r.tooShort).toMatchObject({ id: 'OLD123', gems: 25000 })
  expect(r.tooShort.status).toMatch(/5-10/)
  expect(r.cleanedInput).toBe('ABCD')
  expect(r.taken).toMatchObject({ id: 'OLD123', gems: 25000, status: 'This ID is already taken' })
  expect(r.blocked).toMatchObject({ id: 'OLD123', gems: 25000 })
  expect(r.blocked.status).toMatch(/banned|warning/i)
  expect(r.bought).toMatchObject({ id: 'GAYMI', gems: 15000, typed: '' })
  expect(r.claimed).toContain('GAYMI')
  expect(r.badgeText).toBe('#GAYMI')
  expect(r.saved).toBe('GAYMI')
  expect(r.ten).toMatchObject({ id: 'ABCDE12345', gems: 5000 })
  expect(r.tooPoor).toMatchObject({ id: 'ABCDE12345', gems: 5000 })
  expect(dialogs.some((m) => m.includes('100'))).toBe(true)
  expect(dialogs.some((m) => m.includes('10,000'))).toBe(true)
})

test('a brand new player gets a random 5-10 character ID', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const id = await page.evaluate(() => window.__game.settings.playerId)
  expect(id).toMatch(/^[A-Z0-9]{5,10}$/)
})

// 2026-11-25: Shop > Daily Deals (3 things 20-50% off, same list all day
// even after buying one) and Crate Spin (Wood / Ice / Golden crates open
// on a reel; the prize is given straight away).
test('Shop: Daily Deals and Crate Spin', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    window.confirm = () => true
    localStorage.removeItem('gayz-daily-deals')
    g.coins = 300000
    g.gems = 5000
    g.shopCosmetics = {}
    g.crateStock = { wood: 1, ice: 0, golden: 0 }
    g._openShopPanel()
    await wait(300)
    const cards = [...document.querySelectorAll('#shop-deals [data-deal]')]
    const offs = cards.map((c) => Number(c.querySelector('.shop-bundle-off').textContent.match(/\d+/)[0]))
    const keys = cards.map((c) => c.dataset.deal)
    const soonGone = !document.getElementById('shop-soon-heading')
    const timer = /\d+h \d+m/.test(document.getElementById('shop-deals-timer').textContent)
    // The built game can't import modules, so read the first card.
    const label = cards[0].querySelector('.inv-skin-card-price').textContent
    const gems = /gem/i.test(label)
    const price = Number(label.trim().split(/\s+/).slice(-2)[0].replace(/,/g, ''))
    const wallet = () => (gems ? g.gems : g.coins)
    const before = wallet()
    cards[0].click()
    await wait(300)
    const paid = before - wallet()
    const keysAfter = [...document.querySelectorAll('#shop-deals [data-deal]')].map((c) => c.dataset.deal)
    // Crate Spin: the Shop's price button pays and spins.
    const c0 = g.coins
    document.querySelector('#shop-crate-tier-grid .crate-tier-ice .crate-open-btn').click()
    await wait(100)
    const modal = document.getElementById('crate-spin-modal').style.display
    const tiles = document.querySelectorAll('#crate-spin-strip .crate-spin-tile').length
    document.getElementById('crate-spin-window').click() // skip to the end
    await wait(100)
    const result = document.getElementById('crate-spin-result').textContent
    // Paid 20,000; coin prizes and duplicate refunds land in steps of 50.
    const paidIce = (g.coins - (c0 - 20000)) % 50 === 0 && g.coins !== c0
    document.getElementById('crate-spin-close-btn').click()
    // Inventory > Crates: Open uses the one you own.
    g._openMenuInventoryPanel()
    document.getElementById('inventory-tab-crates').click()
    await wait(200)
    document.querySelector('#inventory-page-crates .crate-tier-wood .crate-open-btn').click()
    await wait(100)
    const woodLeft = g.crateStock.wood
    document.getElementById('crate-spin-close-btn').click()
    return {
      count: cards.length, offsOk: offs.every((n) => n >= 20 && n <= 50 && n % 5 === 0), soonGone, timer,
      paid: paid === price, sameDeals: JSON.stringify(keys) === JSON.stringify(keysAfter),
      owned: cards[0].classList.contains('owned') || document.querySelector(`[data-deal="${keys[0]}"]`).classList.contains('owned'),
      modal, tiles, result: result.startsWith('You won') || result.includes('already have'), paidIce, woodLeft,
    }
  })
  expect(r).toEqual({
    count: 3, offsOk: true, soonGone: true, timer: true, paid: true, sameDeals: true, owned: true,
    modal: 'flex', tiles: 44, result: true, paidIce: true, woodLeft: 0,
  })
})

// Commerce (2026-11-25): Shop and Market share one nav button; tabs switch
// between them, the Shop's sections are in 4 groups, and the box never
// changes size.
test('Commerce: Shop/Market tabs and Shop groups', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const size = (id) => { const b = document.querySelector(`#${id} .panel-box`).getBoundingClientRect(); return `${Math.round(b.width)}x${Math.round(b.height)}` }
    const shown = () => [...document.querySelectorAll('#shop-panel h3.crate-section-heading')].filter((h) => h.getClientRects().length).map((h) => h.id)
    const out = { marketNav: !!document.getElementById('market-btn') }
    document.getElementById('quests-btn').click()
    await wait(200)
    out.quests = size('quests-panel')
    document.getElementById('store-btn').click()
    await wait(200)
    out.label = document.querySelector('#store-btn span').textContent
    out.title = document.getElementById('shop-panel-title').textContent
    out.groups = {}
    out.sizes = [size('shop-panel')]
    for (const tab of document.querySelectorAll('.shop-group-tab')) {
      tab.click()
      out.groups[tab.dataset.shopGroup] = shown()
      out.sizes.push(size('shop-panel'))
    }
    document.getElementById('commerce-tab-market').click()
    await wait(200)
    out.market = getComputedStyle(document.getElementById('market-panel')).display
    out.sizes.push(size('market-panel'))
    document.getElementById('commerce-tab-shop').click()
    await wait(200)
    out.backToShop = getComputedStyle(document.getElementById('shop-panel')).display
    const order = [...document.querySelectorAll('#menu-nav-buttons > button')].sort((a, b) => a.style.order - b.style.order).map((b) => b.id)
    out.petsFirst = order.indexOf('pets-btn') < order.indexOf('achievements-btn')
    return out
  })
  expect(r.marketNav).toBe(false)
  expect(r.label).toBe('Commerce')
  expect(r.title).toBe('Commerce')
  expect(r.groups.deals).toEqual(['shop-deals-heading', 'shop-crate-section-heading'])
  expect(r.groups.looks).toContain('shop-hats-heading')
  expect(r.groups.fx).toContain('shop-killsounds-heading')
  expect(r.groups.profile).toContain('shop-identity-heading')
  expect(r.market).toBe('flex')
  expect(r.backToShop).toBe('flex')
  expect(new Set([r.quests, ...r.sizes]).size).toBe(1)
  expect(r.petsFirst).toBe(true)
})

// Phone panel heights (2026-11-25): Upgrades, Achievements and Global's
// titles/tab rows wrap on a phone; PanelFit.js takes that off their scroll
// areas so every box matches How to Play.
test('Phone: Upgrades, Achievements and Global match How to Play', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await gotoAndWaitForGame(page)
  const open = async (btn, panel) => {
    await page.evaluate(([b]) => {
      for (const x of document.querySelectorAll('.panel-close-btn')) if (x.getClientRects().length) x.click()
      document.getElementById(b).click()
    }, [btn])
    return page.evaluate((p) => document.querySelector(`#${p} .panel-box`).offsetHeight, panel)
  }
  const howTo = await open('howtoplay-btn', 'howtoplay-panel')
  for (const [btn, panel] of [['upgrades-btn', 'upgrades-panel'], ['achievements-btn', 'achievements-panel'], ['server-btn', 'server-panel']]) {
    await open(btn, panel)
    // The fit runs on the next frame (slow on CI), so wait for it.
    await expect.poll(() => page.evaluate((p) => document.querySelector(`#${p} .panel-box`).offsetHeight, panel), { timeout: 20000 }).toBe(howTo)
  }
})

// Profile > Time Capsule (TimeCapsule.js, 2026-11-27): seal a note, it stays
// locked, then opens with a then-vs-now and one homepage toast. Device only.
test('Time Capsule seals, stays locked, then opens with then vs now', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const out = {}
    localStorage.removeItem('gayz-time-capsules')
    g._cloudUid = 'test-uid'
    g._authReadyPromise = Promise.resolve()
    await g._openProfilePanel()
    document.getElementById('profile-tab-capsule').click()
    out.tab = document.getElementById('profile-tab-capsule').textContent
    out.options = [...document.querySelectorAll('#capsule-wait-select option')].map((o) => o.value)
    // Empty note: not sealed.
    document.getElementById('capsule-seal-btn').click()
    out.empty = document.getElementById('capsule-status').textContent
    // Custom 3 days, with HTML in the note (must show as plain text).
    document.getElementById('capsule-input').value = 'Hi <b>me</b>'
    const sel = document.getElementById('capsule-wait-select')
    sel.value = 'custom'
    sel.dispatchEvent(new Event('change'))
    out.customShown = !document.getElementById('capsule-custom-row').hidden
    document.getElementById('capsule-custom-days').value = '3'
    document.getElementById('capsule-seal-btn').click()
    const saved = JSON.parse(localStorage.getItem('gayz-time-capsules'))
    out.days = Math.round((saved[0].opensAt - saved[0].made) / 86400000)
    out.locked = !!document.querySelector('.capsule-locked') && !document.querySelector('.capsule-list-text')
    out.lockedHidesText = !document.getElementById('capsule-list').textContent.includes('Hi')
    out.toastWhileLocked = g._checkOpenedCapsules()
    // Open it: move the date back and set "then" numbers.
    saved[0].opensAt = Date.now() - 1000
    saved[0].snap = { level: 1, kills: 2, coins: 3 }
    localStorage.setItem('gayz-time-capsules', JSON.stringify(saved))
    out.toast1 = g._checkOpenedCapsules()
    out.toast2 = g._checkOpenedCapsules()
    document.getElementById('profile-tab-capsule').click()
    out.text = document.querySelector('.capsule-open .capsule-text')?.textContent
    out.noBoldTag = !document.querySelector('.capsule-open .capsule-text b')
    out.stats = document.querySelectorAll('.capsule-open .capsule-stats li').length
    // Delete takes two taps.
    const del = document.querySelector('[data-capsule-del]')
    del.click()
    out.afterOneTap = JSON.parse(localStorage.getItem('gayz-time-capsules')).length
    del.click()
    out.afterTwoTaps = JSON.parse(localStorage.getItem('gayz-time-capsules')).length
    localStorage.removeItem('gayz-time-capsules')
    return out
  })
  expect(r.tab).toBe('Time Capsule')
  expect(r.options).toEqual(['1', '7', '30', 'custom'])
  expect(r.empty).toBe('Write something first.')
  expect(r.customShown).toBe(true)
  expect(r.days).toBe(3)
  expect(r.locked).toBe(true)
  expect(r.lockedHidesText).toBe(true)
  expect(r.toastWhileLocked).toBe(0)
  expect(r.toast1).toBe(1)
  expect(r.toast2).toBe(0)
  expect(r.text).toBe('Hi <b>me</b>')
  expect(r.noBoldTag).toBe(true)
  expect(r.stats).toBe(3)
  expect(r.afterOneTap).toBe(1)
  expect(r.afterTwoTaps).toBe(0)
  expect(DEVICE_ONLY_KEYS.has('gayz-time-capsules')).toBe(true)
})

// Looks check (2026-12-01): Old's paper was 86px taller than Simple's box
// at 1920x1080, and on phones Simple's Inventory/Hub/Shop/Quests/Gallery
// grew past the rest. Every panel is now one size in both themes.
test('Panels: one size in Old and Simple, desktop and phone', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const out = {}
  for (const [w, h] of [[1920, 1080], [1366, 768], [375, 812]]) {
    await page.setViewportSize({ width: w, height: h })
    out[w] = await page.evaluate(async () => {
      const root = document.documentElement
      const sizes = new Set()
      for (const theme of ['ui-theme-old', 'ui-theme-clean']) {
        root.classList.remove('ui-theme-old', 'ui-theme-clean')
        root.classList.add(theme)
        for (const id of ['settings-panel', 'gallery-panel', 'menu-inventory-panel', 'hub-panel', 'shop-panel', 'quests-panel']) {
          const ov = document.getElementById(id)
          const was = ov.style.display
          ov.style.display = 'flex'
          const b = ov.querySelector('.panel-box').getBoundingClientRect()
          sizes.add(`${Math.round(b.width)}x${Math.round(b.height)}`)
          ov.style.display = was
        }
      }
      return [...sizes]
    })
  }
  for (const w of Object.keys(out)) expect(out[w], String(w)).toHaveLength(1)
})

// Auction House (AuctionHouse.js, 2026-12-03): start one from Inventory,
// bid from Commerce > Market > Auctions (coins held, given back when
// outbid), no outbidding yourself, a last-minute bid pushes the end out,
// and when it ends the winner gets the skin and the seller the coins -
// each paid exactly once. In-memory fake backend (no live Firestore).
test('Auction House: start, bid, outbid refund, anti-snipe, win and payout', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const docs = {}
    const holds = {}
    let n = 0
    const copy = (d) => (d ? JSON.parse(JSON.stringify(d)) : null)
    g.__auctionBackendForTests = {
      async createAuction(uid, sellerName, skinId, startPrice, endsAt) {
        const id = `auc${++n}`
        docs[id] = { sellerUid: uid, sellerName, skinId, startPrice, bid: 0, bidderUid: '', bidderName: '', bids: 0, createdAt: Date.now(), endsAt, status: 'open', sellerPaid: false }
        return id
      },
      async fetchOpenAuctions() { return Object.entries(docs).filter(([, a]) => a.status === 'open' && a.endsAt > Date.now()).map(([id, a]) => ({ ...copy(a), id })) },
      async placeAuctionBid(id, uid, name, amount, nextEndsAt) {
        const a = docs[id]
        if (!a || a.status !== 'open' || a.sellerUid === uid || a.bidderUid === uid || Date.now() >= a.endsAt || amount <= a.bid || amount < a.startPrice) return null
        const h = holds[`${id}_${uid}`]
        const was = h && !h.settled ? h.amount : 0
        Object.assign(a, { bid: amount, bidderUid: uid, bidderName: name, bids: a.bids + 1, endsAt: Math.max(a.endsAt, nextEndsAt(a.endsAt)) })
        holds[`${id}_${uid}`] = { uid, auctionId: id, amount, settled: false }
        return { auction: { ...copy(a), id }, was }
      },
      async cancelAuction(id, uid) {
        const a = docs[id]
        if (!a || a.status !== 'open' || a.sellerUid !== uid || a.bids !== 0) return null
        Object.assign(a, { status: 'cancelled', sellerPaid: true })
        return { ...copy(a), id }
      },
      async fetchMyUnpaidAuctions(uid) { return Object.entries(docs).filter(([, a]) => a.sellerUid === uid && !a.sellerPaid).map(([id, a]) => ({ ...copy(a), id })) },
      async collectAuctionAsSeller(id, uid) {
        const a = docs[id]
        if (!a || a.status !== 'open' || a.sellerUid !== uid || a.sellerPaid || Date.now() < a.endsAt) return null
        a.sellerPaid = true
        return { ...copy(a), id }
      },
      async fetchMyAuctionHolds(uid) { return Object.values(holds).filter((h) => h.uid === uid && !h.settled).map(copy) },
      async collectAuctionHold(id, uid) {
        const a = docs[id]
        const h = holds[`${id}_${uid}`]
        if (!a || !h || h.settled) return null
        const over = Date.now() >= a.endsAt || a.status !== 'open'
        const top = a.bidderUid === uid
        if (top && !over) return null
        h.settled = true
        return { kind: top && a.status === 'open' ? 'won' : 'refund', amount: h.amount, auction: { ...copy(a), id } }
      },
    }
    g._authReadyPromise = Promise.resolve()
    const toasts = []
    const realToast = g._showHomepageToast.bind(g)
    g._showHomepageToast = (msg) => { toasts.push(msg); realToast(msg) }
    const people = { A: { coins: 0, skins: { lilac: 1, robo: 1 }, name: 'Ann' }, B: { coins: 1000, skins: {}, name: 'Ben' }, C: { coins: 1000, skins: {}, name: 'Carl' } }
    let who = null
    // Pinned: on a slow CI machine the real sign-in answer (no account)
    // lands mid-test and wiped a plain `g._cloudUid = ...`, so Ben's bid
    // got "sign in first" and never landed (2026-12-06).
    let fakeUid = null
    Object.defineProperty(g, '_cloudUid', { get: () => fakeUid, set: () => {}, configurable: true })
    const as = (w) => {
      if (who) { people[who].coins = g.coins; people[who].skins = g.charSkins }
      who = w
      fakeUid = `uid${w}`
      g.settings.nickname = people[w].name
      g.coins = people[w].coins
      g.charSkins = people[w].skins
      g._auctionHeld = {}
    }
    const out = {}
    const dialog = () => document.getElementById('trade-dialog')
    // Waits for the answer (every action ends in a toast) - a fixed 150 ms
    // was too short on CI (2026-12-03).
    // `done` (optional): also wait for that - another toast (an auction
    // being collected) can land first on a slow CI machine (2026-12-04).
    const action = async (done) => {
      const n = toasts.length
      document.getElementById('trade-dialog-action').click()
      for (let i = 0; i < 200 && (toasts.length === n || (done && !done())); i++) await wait(50)
      await wait(50)
    }
    const openAuctions = async () => {
      g._openMarketPanel()
      await wait(50)
      document.getElementById('market-view-auctions').click()
      await wait(250)
      for (let i = 0; i < 200 && g._collectingAuctions; i++) await wait(50)
    }
    const card = (id) => document.querySelector(`#auction-grid [data-auction="${id}"]`)

    // Ann: Inventory > a skin > Auction, 24h, start at 100.
    as('A')
    g._openMenuInventoryPanel()
    g._openInventorySkinMenu(document.querySelector('[data-inventory-skin="lilac"]'))
    out.menuLabel = document.getElementById('inv-skin-menu-auction').textContent
    document.getElementById('inv-skin-menu-auction').click()
    out.timeRow = getComputedStyle(document.getElementById('trade-dialog-time-row')).display
    document.querySelector('.trade-dialog-time[data-hours="24"]').click()
    document.getElementById('trade-dialog-price').value = '100'
    await action()
    const id = Object.keys(docs)[0]
    out.created = { skin: docs[id]?.skinId, start: docs[id]?.startPrice, hours: Math.round((docs[id]?.endsAt - Date.now()) / 3600000), lilacLeft: g.charSkins.lilac }

    // Ben opens Auctions and bids 150 (typing 50 is lifted to the 100 minimum).
    as('B')
    await openAuctions()
    out.viewShown = getComputedStyle(document.getElementById('auction-view')).display
    out.buyHidden = getComputedStyle(document.getElementById('shop-market-grid')).display
    out.cards = document.querySelectorAll('#auction-grid [data-auction]').length
    card(id).click()
    document.getElementById('trade-dialog-price').value = '50'
    out.clamped = g._tradeDialogPriceValue()
    document.getElementById('trade-dialog-price').value = '150'
    const beforebenAfterBid = g.coins
    await action(() => g.coins !== beforebenAfterBid)
    out.benAfterBid = g.coins
    out.bidToasts = toasts.slice(-3)
    out.benTag = card(id)?.querySelector('.auction-tag')?.textContent
    card(id).click()
    out.benLeadToast = toasts.at(-1)
    out.dialogAfterLeadClick = dialog().style.display

    // Carl bids 200 with under a minute left: the end moves out to ~1 minute.
    as('C')
    docs[id].endsAt = Date.now() + 20000
    await openAuctions()
    card(id).click()
    out.carlMin = g._tradeDialogState?.min
    document.getElementById('trade-dialog-price').value = '200'
    const beforecarlAfterBid = g.coins
    await action(() => g.coins !== beforecarlAfterBid)
    out.carlAfterBid = g.coins
    out.snipeLeft = Math.round((docs[id].endsAt - Date.now()) / 1000)

    // Ben comes back: outbid, his 150 comes back; he bids 300.
    as('B')
    await openAuctions()
    await wait(200)
    out.benRefunded = g.coins
    card(id).click()
    document.getElementById('trade-dialog-price').value = '300'
    const beforebenAfterBid2 = g.coins
    await action(() => g.coins !== beforebenAfterBid2)
    out.benAfterBid2 = g.coins

    // Ann can't take it back once someone has bid.
    as('A')
    await openAuctions()
    card(id).click()
    out.annNoTakeBack = toasts.at(-1)

    // Time runs out: Carl refunded, Ben gets the skin, Ann gets 300 - 5%.
    docs[id].endsAt = Date.now() - 1
    for (const w of ['C', 'B', 'A']) {
      as(w)
      await openAuctions()
      await wait(200)
    }
    as('C'); out.carlEnd = g.coins
    as('B'); out.benEnd = { coins: g.coins, lilac: g.charSkins.lilac }
    as('A'); out.annEnd = g.coins
    // Opening again pays nothing twice.
    for (const w of ['C', 'B', 'A']) {
      as(w)
      await openAuctions()
      await wait(200)
    }
    as('C'); out.carlAgain = g.coins
    as('B'); out.benAgain = g.charSkins.lilac
    as('A'); out.annAgain = g.coins

    // A no-bid auction can be taken back: Robo comes home.
    await (async () => {
      g._openMenuInventoryPanel()
      g._openInventorySkinMenu(document.querySelector('[data-inventory-skin="robo"]'))
      document.getElementById('inv-skin-menu-auction').click()
      await action()
    })()
    out.roboOut = g.charSkins.robo
    const id2 = Object.keys(docs)[1]
    await openAuctions()
    card(id2).click()
    out.cancelMode = g._tradeDialogState?.mode
    await action()
    out.roboBack = g.charSkins.robo
    out.cancelled = docs[id2].status
    g._closeAllMenuPanels()
    return out
  })
  expect(r.menuLabel).toBe('Auction')
  expect(r.timeRow).toBe('flex')
  expect(r.created).toEqual({ skin: 'lilac', start: 100, hours: 24, lilacLeft: 0 })
  expect(r.viewShown).toBe('block')
  expect(r.buyHidden).toBe('none')
  expect(r.cards).toBe(1)
  expect(r.clamped).toBe(100)
  expect(r.benAfterBid, `toasts: ${JSON.stringify(r.bidToasts)}`).toBe(850)
  expect(r.benTag).toBe('You lead')
  expect(r.benLeadToast).toContain('top bidder')
  expect(r.dialogAfterLeadClick).toBe('none')
  expect(r.carlMin).toBe(158)
  expect(r.carlAfterBid).toBe(800)
  expect(r.snipeLeft).toBeGreaterThanOrEqual(58)
  expect(r.benRefunded).toBe(1000)
  expect(r.benAfterBid2).toBe(700)
  expect(r.annNoTakeBack).toContain('already bid')
  expect(r.carlEnd).toBe(1000)
  expect(r.benEnd).toEqual({ coins: 700, lilac: 1 })
  expect(r.annEnd).toBe(285)
  expect(r.carlAgain).toBe(1000)
  expect(r.benAgain).toBe(1)
  expect(r.annAgain).toBe(285)
  expect(r.roboOut).toBe(0)
  expect(r.cancelMode).toBe('auctionCancel')
  expect(r.roboBack).toBe(1)
  expect(r.cancelled).toBe('cancelled')
})

// Undo last buy (BuyUndo.js): right after a Shop buy a pill offers Undo
// for 10 s - it gives the money back, takes the item away and puts back
// what you wore. Refused once the item is gone; the offer ends in time.
test('Undo last buy gives the money back and takes the item away', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    window.confirm = () => true
    g.coins = 1e6
    g.gems = 1e5
    g._openShopPanel()
    await new Promise((res) => setTimeout(res, 300))
    const pick = () => document.querySelector('#shop-panel [data-shop-cosmetic]:not(.owned)')
    const card = pick()
    const id = card.dataset.shopCosmetic
    const before = { coins: g.coins, gems: g.gems, settings: JSON.stringify(g.settings) }
    card.click()
    await new Promise((res) => setTimeout(res, 50))
    const pill = document.getElementById('buy-undo')
    const out = {
      bought: !!g.shopCosmetics[id],
      spent: before.coins - g.coins + before.gems - g.gems > 0,
      pill: !pill.hidden,
      btn: document.getElementById('buy-undo-btn').textContent,
    }
    document.getElementById('buy-undo-btn').click()
    await new Promise((res) => setTimeout(res, 100))
    out.gone = !g.shopCosmetics[id]
    out.money = g.coins === before.coins && g.gems === before.gems
    out.settingsBack = JSON.stringify(g.settings) === before.settings
    out.pillAfter = pill.hidden
    // Sold / taken away before Undo: refused, nothing refunded.
    const card2 = pick()
    const id2 = card2.dataset.shopCosmetic
    card2.click()
    await new Promise((res) => setTimeout(res, 50))
    const coins2 = g.coins
    const gems2 = g.gems
    delete g.shopCosmetics[id2]
    await g.buyUndo.undo()
    out.refused = g.coins === coins2 && g.gems === gems2
    // Too late: the offer runs out.
    g.shopCosmetics[id2] = 1
    pick().click()
    await new Promise((res) => setTimeout(res, 50))
    g.buyUndo.pending.until = Date.now() - 1
    await new Promise((res) => setTimeout(res, 400))
    out.expired = pill.hidden && !g.buyUndo.pending
    return out
  })
  expect(r).toEqual({ bought: true, spent: true, pill: true, btn: expect.stringMatching(/\(\d+\)/), gone: true, money: true, settingsBack: true, pillAfter: true, refused: true, expired: true })
})

// "NEW" sparkle (InventoryNew.js, 2026-12-13): a skin you just got has a
// NEW tag in Inventory and a number on the Inventory button, until you
// look. Things owned before the feature never count as new.
test('Inventory: NEW tag and button number on unseen skins, gone once seen', async ({ page }) => {
  await gotoAndWaitForGame(page)
  const r = await page.evaluate(async () => {
    const g = window.__game
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const dot = document.getElementById('inventory-new-dot')
    const tags = () => [...document.querySelectorAll('#menu-inventory-panel .inv-new-tag')].map((el) => el.closest('[data-inventory-skin], [data-weapon-card]')?.dataset.inventorySkin)
    const out = {}
    g._openMenuInventoryPanel()
    await wait(100)
    out.firstTags = tags().length
    g._closeMenuInventoryPanel()
    out.dotBefore = dot.style.display === 'none'
    // A new skin arrives.
    const skinId = 'lilac'
    out.ownedBefore = Number(g.charSkins?.[skinId]) || 0
    g._addSkinToInventory(skinId)
    g._closeMenuInventoryPanel()
    out.skinId = skinId
    out.dotCount = dot.style.display !== 'none' ? dot.textContent : ''
    g._openMenuInventoryPanel()
    await wait(100)
    out.tagged = tags()
    out.dotAfterOpen = dot.style.display === 'none'
    g._closeMenuInventoryPanel()
    g._openMenuInventoryPanel()
    await wait(100)
    out.tagsLater = tags().length
    g._closeMenuInventoryPanel()
    return out
  })
  expect(r.ownedBefore).toBe(0)
  expect(r.firstTags).toBe(0)
  expect(r.dotBefore).toBe(true)
  expect(r.dotCount).toBe('1')
  expect(r.tagged).toEqual([r.skinId])
  expect(r.dotAfterOpen).toBe(true)
  expect(r.tagsLater).toBe(0)
})
