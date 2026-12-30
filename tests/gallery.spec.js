import { test, expect } from '@playwright/test'
import path from 'path'

// The Gallery (2026-10-16): post a skin from Design a Skin, then open it,
// like it, comment, wear it and delete it - against an in-memory backend
// (game.__galleryBackendForTests, the same functions as CloudSync's).
test('a skin posted from Design a Skin can be liked, commented on, worn and deleted', async ({ page }) => {
  // The designer's import map loads three.js from a CDN the sandbox can't reach.
  await page.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)$/, (route) => {
    const rel = route.request().url().replace(/^.*three@[^/]+\//, '')
    route.fulfill({ path: path.resolve('node_modules/three', rel), contentType: 'application/javascript' })
  })
  await page.goto('/')
  await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 })
  await page.evaluate(() => {
    const g = window.__game
    Object.defineProperty(g, '_cloudUid', { get: () => 'me', set: () => {}, configurable: true })
    g.settings.nickname = 'Tester'
    const posts = new Map()
    const likes = new Set()
    const dislikes = new Set()
    const comments = new Map()
    let next = 1
    g.__galleryBackendForTests = {
      async fetchGalleryPosts(kind) { return [...posts.values()].filter((p) => p.kind === kind).map((p) => ({ ...p })) },
      async createGalleryPost(post) { const id = `p${next++}`; posts.set(id, { ...post, id, likes: 0, createdAt: Date.now() }); return id },
      async deleteGalleryPost(id) { posts.delete(id) },
      async likeGalleryPost(id, uid) { if (likes.has(id + uid)) return false; likes.add(id + uid); posts.get(id).likes++; return true },
      async hasLikedGalleryPost(id, uid) { return likes.has(id + uid) },
      async dislikeGalleryPost(id, uid) { if (dislikes.has(id + uid) || likes.has(id + uid)) return false; dislikes.add(id + uid); posts.get(id).dislikes = (posts.get(id).dislikes || 0) + 1; return true },
      async hasDislikedGalleryPost(id, uid) { return dislikes.has(id + uid) },
      async fetchGalleryComments(id) { return [...(comments.get(id) || [])] },
      async addGalleryComment(id, c) { const cid = `c${next++}`; comments.set(id, [...(comments.get(id) || []), { ...c, id: cid, createdAt: Date.now() }]); return cid },
      async deleteGalleryComment(id, cid) { comments.set(id, (comments.get(id) || []).filter((c) => c.id !== cid)) },
      _posts: posts,
    }
    window.confirm = () => true
  })

  // The Gallery link sits beside Design a Skin; Weapon shows the gun skins.
  await page.click('#nav-gallery-link')
  await expect(page.locator('#gallery-panel')).toBeVisible()
  await expect(page.locator('#gallery-empty')).toBeVisible()
  await page.click('#gallery-tab-weapon')
  await expect(page.locator('#gallery-weapon-page')).toBeVisible()
  await expect(page.locator('#gallery-gunskins [data-gunskin]')).toHaveCount(11)
  await page.click('#gallery-tab-character')

  // Post to Gallery inside Design a Skin opens the post form.
  await page.evaluate(() => window.__game._openSkinDesignerPanel())
  const frame = page.frameLocator('#skindesigner-frame')
  // From Dress Up, the first tab (the Draw tab has its own button).
  await frame.locator('.cl-foot button', { hasText: 'Post to Gallery' }).click({ timeout: 30000 })
  await expect(page.locator('#gallery-post-form')).toBeVisible()
  await page.fill('#gallery-post-title', '<b>My Skin</b>')
  await page.click('#gallery-post-submit')
  await expect(page.locator('.gallery-card')).toHaveCount(1)
  // Titles are shown as text, never as markup.
  await expect(page.locator('.gallery-card-title')).toHaveText('<b>My Skin</b>')

  await page.click('.gallery-card')
  await expect(page.locator('#gallery-detail')).toBeVisible()
  await expect(page.locator('#gallery-delete-btn')).toBeVisible()
  await page.click('#gallery-like-btn')
  await expect(page.locator('#gallery-like-btn')).toBeDisabled()
  await expect(page.locator('#gallery-like-btn')).toContainText('1')
  // One vote per post (2026-10-30): liking locks the thumbs-down too.
  await expect(page.locator('#gallery-dislike-btn')).toBeDisabled()
  await expect(page.locator('#gallery-dislike-btn')).toContainText('0')

  await page.fill('#gallery-comment-input', 'Nice one')
  await page.click('#gallery-comment-send')
  await expect(page.locator('.gallery-comment-text')).toHaveText('Nice one')
  await page.click('.gallery-comment-delete')
  await expect(page.locator('.gallery-comment')).toHaveCount(0)

  const before = await page.evaluate(() => window.__game.settings.customSkinDataUrl || '')
  await page.click('#gallery-use-btn')
  await expect.poll(() => page.evaluate(() => window.__game.settings.customSkinDataUrl || '')).not.toBe(before)

  await page.click('#gallery-delete-btn')
  await expect(page.locator('#gallery-list-view')).toBeVisible()
  await expect(page.locator('.gallery-card')).toHaveCount(0)
  expect(await page.evaluate(() => window.__game.__galleryBackendForTests._posts.size)).toBe(0)
})

// 2026-10-30: thumbs-down votes, both counts on the cards, My Posts and
// Top This Week.
test('Gallery has dislikes, My Posts and Top This Week', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 })
  await page.evaluate(() => {
    const g = window.__game
    Object.defineProperty(g, '_cloudUid', { get: () => 'me', set: () => {}, configurable: true })
    const day = 24 * 60 * 60 * 1000
    const img = 'data:image/png;base64,AAAA'
    const posts = new Map([
      ['mine', { id: 'mine', kind: 'character', title: 'Mine', creatorUid: 'me', creatorNickname: 'Me', image: img, likes: 1, dislikes: 0, createdAt: Date.now() - day }],
      ['old', { id: 'old', kind: 'character', title: 'Old', creatorUid: 'x', creatorNickname: 'X', image: img, likes: 9, createdAt: Date.now() - 10 * day }],
      ['new', { id: 'new', kind: 'character', title: 'New', creatorUid: 'y', creatorNickname: 'Y', image: img, likes: 3, dislikes: 2, createdAt: Date.now() - 2 * day }],
    ])
    const votes = new Set()
    g.__galleryBackendForTests = {
      async fetchGalleryPosts(kind) { return [...posts.values()].filter((p) => p.kind === kind).map((p) => ({ ...p })) },
      async likeGalleryPost(id, uid) { if (votes.has(id + uid)) return false; votes.add(id + uid); posts.get(id).likes++; return true },
      async hasLikedGalleryPost() { return false },
      async dislikeGalleryPost(id, uid) { if (votes.has(id + uid)) return false; votes.add(id + uid); posts.get(id).dislikes = (posts.get(id).dislikes || 0) + 1; return true },
      async hasDislikedGalleryPost() { return false },
      async fetchGalleryComments() { return [] },
    }
  })
  await page.click('#nav-gallery-link')
  await expect(page.locator('.gallery-card')).toHaveCount(3)
  const titles = () => page.locator('.gallery-card-title').allTextContents()
  // Newest first; both counts on every card.
  expect(await titles()).toEqual(['Mine', 'New', 'Old'])
  await expect(page.locator('.gallery-card[data-id="new"] .gallery-card-likes')).toContainText('3')
  await expect(page.locator('.gallery-card[data-id="new"] .gallery-card-down')).toContainText('2')
  // Top This Week: last 7 days only, most liked first.
  await page.selectOption('#gallery-sort', 'week')
  expect(await titles()).toEqual(['New', 'Mine'])
  await page.selectOption('#gallery-sort', 'likes')
  expect(await titles()).toEqual(['Old', 'New', 'Mine'])
  // My Posts: only your own.
  await page.click('#gallery-mine-btn')
  expect(await titles()).toEqual(['Mine'])
  await page.click('#gallery-mine-btn')
  await expect(page.locator('.gallery-card')).toHaveCount(3)
  // A thumbs-down counts once and locks both buttons.
  await page.click('.gallery-card[data-id="new"]')
  await page.click('#gallery-dislike-btn')
  await expect(page.locator('#gallery-dislike-btn')).toContainText('3')
  await expect(page.locator('#gallery-dislike-btn')).toBeDisabled()
  await expect(page.locator('#gallery-like-btn')).toBeDisabled()
})

// Photo Postcards (2026-11-06): send one of your photos to a friend, read
// and delete postcards in your mailbox.
test('a photo can be sent as a postcard and read in the mailbox', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 })
  const pic = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  await page.evaluate((image) => {
    const g = window.__game
    Object.defineProperty(g, '_cloudUid', { get: () => 'me1234', set: () => {}, configurable: true })
    g.settings.nickname = 'Tester'
    g.settings.savedFriends = [{ name: 'Pal', uid: 'friend123' }, { name: 'NoId' }]
    const sent = []
    let inbox = [{ id: 'c1', fromUid: 'friend123', fromNickname: '<i>Pal</i>', note: 'Hi <b>there</b>', image, sentAt: Date.now() - 60000 }]
    g.__galleryBackendForTests = {
      async fetchGalleryPosts(kind) { return kind === 'photo' ? [{ id: 'p1', kind: 'photo', title: 'Sunset', creatorUid: 'me1234', creatorNickname: 'Tester', image, likes: 0, createdAt: Date.now() }] : [] },
      async hasLikedGalleryPost() { return false },
      async hasDislikedGalleryPost() { return false },
      async fetchGalleryComments() { return [] },
      async sendPostcard(to, card) { sent.push({ to, ...card }) },
      async fetchPostcards() { return inbox.map((c) => ({ ...c })) },
      async deletePostcard(uid, id) { inbox = inbox.filter((c) => c.id !== id) },
      _sent: sent,
    }
  }, pic)
  await page.click('#nav-gallery-link')
  await page.click('#gallery-tab-photo')
  await expect(page.locator('#gallery-postcards-btn')).toBeVisible()
  await page.click('.gallery-card')
  await expect(page.locator('#gallery-postcard-btn')).toBeVisible()
  await page.click('#gallery-postcard-btn')
  await expect(page.locator('#gallery-postcard-form')).toBeVisible()
  // Only friends with an account id can get one.
  await expect(page.locator('#gallery-postcard-to option')).toHaveCount(1)
  await page.fill('#gallery-postcard-note', 'Wish you were here')
  await page.click('#gallery-postcard-send')
  await expect(page.locator('#gallery-detail')).toBeVisible()
  const sent = await page.evaluate(() => window.__game.__galleryBackendForTests._sent)
  expect(sent.length).toBe(1)
  expect(sent[0].to).toBe('friend123')
  expect(sent[0].note).toBe('Wish you were here')
  expect(sent[0].fromUid).toBe('me1234')
  expect(sent[0].postId).toBe('p1')
  // The mailbox: text from others shows as text, never markup.
  await page.click('#gallery-back-btn')
  await page.click('#gallery-postcards-btn')
  await expect(page.locator('.postcard')).toHaveCount(1)
  await expect(page.locator('.postcard-note')).toHaveText('Hi <b>there</b>')
  await expect(page.locator('.postcard-from')).toContainText('<i>Pal</i>')
  await page.click('[data-delete-postcard]')
  await expect(page.locator('.postcard')).toHaveCount(0)
  await expect(page.locator('#gallery-postcards-empty')).toBeVisible()
  // Other tabs don't show the Postcards button.
  await page.click('#gallery-postcards-back')
  await page.click('#gallery-tab-character')
  await expect(page.locator('#gallery-postcards-btn')).toBeHidden()
})

// Tazbot.io TV (2026-11-19): post a YouTube link and a GIF, watch them, report
// one (hidden at 10 reports), the daily cap, and delete - against an
// in-memory backend (game.__tvBackendForTests, the same functions as
// CloudSync's tv ones).
test('Tazbot.io TV: post YouTube links and GIFs, watch, report, daily cap, delete', async ({ page }) => {
  await page.route(/youtube-nocookie\.com|ytimg\.com/, (route) => route.fulfill({ status: 204, body: '' }))
  await page.goto('/')
  await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 })
  await page.evaluate(() => {
    const g = window.__game
    Object.defineProperty(g, '_cloudUid', { get: () => 'me', set: () => {}, configurable: true })
    g.settings.nickname = 'Tester'
    const clips = new Map([
      ['old', { id: 'old', kind: 'youtube', youtubeId: 'AAAAAAAAAAA', title: 'Someone else', creatorUid: 'them', creatorNickname: 'Them', createdAt: Date.now() - 1000, reports: 9 }],
      ['bad', { id: 'bad', kind: 'youtube', youtubeId: 'BBBBBBBBBBB', title: 'Hidden one', creatorUid: 'them', creatorNickname: 'Them', createdAt: Date.now() - 2000, reports: 10 }],
      ['taken', { id: 'taken', kind: 'youtube', youtubeId: 'CCCCCCCCCCC', title: 'Taken down', creatorUid: 'them', creatorNickname: 'Them', createdAt: Date.now() - 3000, reports: 0, hidden: true }],
    ])
    const gifs = new Map()
    const reports = new Set()
    let today = 0
    let next = 1
    g.__tvBackendForTests = {
      async fetchTvClips() { return [...clips.values()].map((c) => ({ ...c })) },
      async fetchTvGif(id) { return gifs.get(id) || '' },
      async createTvClip(clip, cap) {
        if (today >= cap) throw new Error('tv-daily-cap')
        today++
        const id = `c${next++}`
        const { gif, ...rest } = clip
        clips.set(id, { ...rest, id, createdAt: Date.now(), reports: 0 })
        if (gif) gifs.set(id, gif)
        return id
      },
      async deleteTvClip(id) { clips.delete(id); gifs.delete(id) },
      async reportTvClip(id, uid) { if (reports.has(id + uid)) return false; reports.add(id + uid); clips.get(id).reports++; return true },
      async hasReportedTvClip(id, uid) { return reports.has(id + uid) },
      _clips: clips,
      _gifs: gifs,
    }
    window.confirm = () => true
  })

  await page.click('#nav-gallery-link')
  await page.click('#gallery-tab-tv')
  await expect(page.locator('#gallery-tv-view')).toBeVisible()
  await expect(page.locator('#gallery-list-view')).toBeHidden()
  // 10 reports or hidden by the owner = left out; 9 still shows.
  await expect(page.locator('.tv-card')).toHaveCount(1)

  // A YouTube Shorts link: only the video id is kept.
  await page.click('#tv-post-btn')
  await expect(page.locator('#tv-post-form')).toBeVisible()
  await page.fill('#tv-post-link', 'not a link')
  await page.fill('#tv-post-title', 'My run')
  await page.click('#tv-post-submit')
  await expect(page.locator('#tv-post-status')).not.toBeEmpty()
  await page.fill('#tv-post-link', 'https://youtube.com/shorts/dQw4w9WgXcQ?si=abc')
  await page.click('#tv-post-submit')
  await expect(page.locator('#tv-list')).toBeVisible()
  await expect(page.locator('.tv-card')).toHaveCount(2)
  expect(await page.evaluate(() => [...window.__game.__tvBackendForTests._clips.values()].some((c) => c.youtubeId === 'dQw4w9WgXcQ'))).toBe(true)

  // A GIF file (a real 2x2 GIF): gets a small JPEG thumb, plays on tap.
  const gif = Buffer.from('R0lGODlhAgACAPAAAP8AAAAAACH5BAAAAAAALAAAAAACAAIAAAIChFEAOw==', 'base64')
  await page.click('#tv-post-btn')
  await page.click('#tv-kind-gif')
  await expect(page.locator('#tv-pick-gif')).toBeVisible()
  await expect(page.locator('#tv-post-link')).toBeHidden()
  await page.setInputFiles('#tv-post-file', { name: 'clip.gif', mimeType: 'image/gif', buffer: gif })
  await expect(page.locator('#tv-post-preview')).toBeVisible()
  await page.fill('#tv-post-title', 'My GIF')
  await page.click('#tv-post-submit')
  await expect(page.locator('.tv-card')).toHaveCount(3)
  await page.locator('.tv-card', { hasText: 'My GIF' }).click()
  await expect(page.locator('#tv-detail')).toBeVisible()
  await expect(page.locator('#tv-player img.tv-gif')).toHaveAttribute('src', /^data:image\/gif;base64,/)
  // My own clip: Delete, no Report.
  await expect(page.locator('#tv-delete-btn')).toBeVisible()
  await expect(page.locator('#tv-report-btn')).toBeHidden()
  await page.click('#tv-back-btn')

  // Someone else's clip plays in a YouTube frame; reporting its 10th time hides it.
  await page.locator('.tv-card', { hasText: 'Someone else' }).click()
  await expect(page.locator('#tv-player iframe.tv-frame')).toHaveAttribute('src', /youtube-nocookie\.com\/embed\/AAAAAAAAAAA/)
  await page.click('#tv-report-btn')
  await expect(page.locator('#tv-report-btn')).toBeDisabled()
  await page.click('#tv-back-btn')
  await expect(page.locator('#tv-player iframe')).toHaveCount(0)
  await expect(page.locator('.tv-card')).toHaveCount(2)

  // Third post is fine, a fourth hits the daily cap.
  await page.click('#tv-post-btn')
  await page.fill('#tv-post-link', 'https://youtu.be/dQw4w9WgXcQ')
  await page.fill('#tv-post-title', 'Third')
  await page.click('#tv-post-submit')
  await expect(page.locator('.tv-card')).toHaveCount(3)
  await page.click('#tv-post-btn')
  await page.fill('#tv-post-link', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  await page.fill('#tv-post-title', 'Fourth')
  await page.click('#tv-post-submit')
  await expect(page.locator('#tv-post-status')).toContainText('3')
  await page.click('#tv-post-cancel')

  // Delete my GIF clip (its GIF goes too).
  await page.locator('.tv-card', { hasText: 'My GIF' }).click()
  await page.click('#tv-delete-btn')
  await expect(page.locator('.tv-card')).toHaveCount(2)
  expect(await page.evaluate(() => window.__game.__tvBackendForTests._gifs.size)).toBe(0)
})

// Movie Maker (2026-11-30, MovieMaker.js): a clip on the Clip Shelf joins
// the movie with a title, a Song Maker song and stickers, then Save Movie
// records one video (real time: 3 s title + ~2 s clip).
test('Movie Maker: join kept clips, title, song, stickers, save one video', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 })
  const made = await page.evaluate(async () => {
    const g = window.__game
    g.__movieNoDownload = true
    // A 2-second test clip: record a canvas the way Save Clip does.
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    const x = c.getContext('2d')
    const rec = new MediaRecorder(c.captureStream(15))
    const chunks = []
    rec.ondataavailable = (e) => chunks.push(e.data)
    rec.start(200)
    const t0 = performance.now()
    await new Promise((resolve) => {
      const draw = () => {
        x.fillStyle = `hsl(${(performance.now() - t0) / 5}, 80%, 50%)`
        x.fillRect(0, 0, 320, 180)
        if (performance.now() - t0 > 2000) return resolve()
        setTimeout(draw, 60)
      }
      draw()
    })
    await new Promise((resolve) => { rec.onstop = resolve; rec.stop() })
    const blob = new Blob(chunks, { type: 'video/webm' })
    await g.__clipShelf.clearClips()
    await g.__clipShelf.keepClip(blob, 2, 'test.webm')
    localStorage.setItem('gayz-songs', JSON.stringify({ list: [{ id: 's1', name: 'Test Tune', bpm: 120, inst: 'piano', g: '0001'.repeat(13) }], jukebox: '', boombox: '' }))
    return (await g.__clipShelf.listClips()).length
  })
  expect(made).toBe(1)

  await page.click('#nav-gallery-link')
  await page.click('#gallery-tab-movie')
  await expect(page.locator('#gallery-movie-view')).toBeVisible()
  await expect(page.locator('#gallery-list-view')).toBeHidden()
  await expect(page.locator('#movie-make')).toBeDisabled()
  await page.click('.movie-clip-add')
  await expect(page.locator('.movie-part')).toHaveCount(1)
  await page.fill('#movie-title', 'My Movie')
  await page.selectOption('#movie-music', 'song:s1')
  // Stickers: an emoji and the spray; drag the first one to the corner.
  await page.click('.movie-sticker-btn >> nth=0')
  await page.click('.movie-sticker-btn >> nth=-1')
  expect(await page.evaluate(() => window.__game._movie.stickers.length)).toBe(2)
  await page.locator('#movie-screen').scrollIntoViewIfNeeded()
  const box = await page.locator('#movie-screen').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.2, { steps: 4 })
  await page.mouse.up()
  const st = await page.evaluate(() => window.__game._movie.stickers[1])
  expect(st.x).toBeLessThan(0.3)
  await page.click('#movie-sticker-remove')
  expect(await page.evaluate(() => window.__game._movie.stickers.length)).toBe(1)

  await page.click('#movie-make')
  await expect(page.locator('#movie-stop')).toBeVisible()
  await expect(page.locator('#movie-status')).toContainText('Movie saved', { timeout: 60000 })
  const last = await page.evaluate(() => window.__game._movie.last)
  expect(last.size).toBeGreaterThan(1000)
  expect(last.seconds).toBeGreaterThanOrEqual(4)
  await expect(page.locator('#movie-stop')).toBeHidden()
})
