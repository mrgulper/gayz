// Movie Maker (2026-11-30, the last big idea; Gaymi picked "edit your clips:
// join saved clips, add titles, music and stickers, save one video").
// Gaymi's answers: clips come from the game's Clip Shelf (ClipShelf.js -
// Save Clip keeps the last few) AND video files from your device; it's a
// Movie tab in the Gallery; music can be a Song Maker song, the clips' own
// sound and/or your own music file; stickers are emoji, your Spray Paint
// picture and game pictures (weapons, coin, gem, zombie head).
//
// How a movie is made: an opening title card, the clips one after another,
// then an ending card. The screen (a 1280x720 canvas) draws each part
// with the stickers on top; Preview plays it, Save Movie plays it again
// while MediaRecorder records the canvas + the sound (a
// MediaStreamDestination), then downloads the file. So saving takes as
// long as the movie. Nothing is uploaded; the movie is never kept in the
// game. Same convention as GalleryUI.js: plain functions taking `game`.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { listClips, keepClip, clearClips, forgetClip } from './ClipShelf.js'
import { loadSongs, SongPlayer } from './SongMaker.js'
import { loadSpray, sprayCanvas } from './Sprays.js'
import { COMING_SOON_WEAPONS } from './PlayWeapons.js'
import { _escapeHtml } from './Game.js'

export const MOVIE_W = 1280
export const MOVIE_H = 720
export const CARD_SECONDS = 3 // the title and ending cards
export const MOVIE_MAX_SECONDS = 180 // guess: 3 minutes at most
export const MAX_PARTS = 12
export const MAX_STICKERS = 10
export const TITLE_MAX = 40
const FPS = 30
const BITRATE = 5_000_000
const TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/mp4', 'video/webm']

// The emoji stickers are emoji on purpose - Gaymi picked "emoji stickers"
// (2026-11-30), an exception to the no-emoji UI rule like the Gallery's
// thumbs. They are drawn into the video, not used as UI icons.
/* eslint-disable local/no-emoji */
const EMOJI = ['\u{1F9DF}', '\u{1F480}', '\u{1F525}', '\u{1F4A5}', '\u{2764}\u{FE0F}', '\u{2B50}', '\u{1F602}', '\u{1F60E}', '\u{1F631}', '\u{1F451}', '\u{1F3C6}', '\u{1F4AF}']
/* eslint-enable local/no-emoji */
const WEAPON_PICS = ['pistol', 'shotgun', 'rifle', 'awp', 'rocket', 'flamethrower', 'tomahawk', 'melee'].filter((id) => !COMING_SOON_WEAPONS.has(id))
// Tiny pixel pictures (8 x 8): . = empty, letters = colours below.
const PIXEL_COLORS = { y: '#ffd23f', o: '#e0a020', w: '#fff6c8', b: '#3a8ee8', c: '#9fd8ff', d: '#1d4f9a', g: '#6fc23a', k: '#2f6b1c', r: '#e8483a', x: '#111111' }
const PIXELS = {
  coin: ['..oooo..', '.oyyyyo.', 'oyywyyyo', 'oywyyyyo', 'oyyyyyyo', 'oyyyyyyo', '.oyyyyo.', '..oooo..'],
  gem: ['........', '.dbbbbd.', 'dbccbbbd', 'bccbbbbb', '.bbbbbb.', '..bbbb..', '...bb...', '........'],
  zombie: ['gggggggg', 'gkggggkg', 'gggggggg', 'grrggrrg', 'gxrggxrg', 'gggggggg', 'gkxxxxkg', 'gggggggg'],
}
const pixelPic = (rows) => {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (!PIXEL_COLORS[ch]) return
    g.fillStyle = PIXEL_COLORS[ch]
    g.fillRect(x * 8, y * 8, 8, 8)
  }))
  return c
}

const $ = (id) => document.getElementById(id)
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

// Every sticker you can pick: { key, kind, label, pic (canvas/img), html }.
let _palette = null
function palette() {
  if (_palette) return _palette
  const list = []
  for (const e of EMOJI) {
    const c = document.createElement('canvas')
    c.width = c.height = 96
    const g = c.getContext('2d')
    g.font = '76px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(e, 48, 54)
    list.push({ key: `e:${e}`, kind: 'emoji', pic: c })
  }
  for (const [id, rows] of Object.entries(PIXELS)) list.push({ key: `p:${id}`, kind: 'game', pic: pixelPic(rows) })
  for (const id of WEAPON_PICS) {
    const img = new Image()
    img.src = `/images/weapon-thumbs/${id}.png`
    list.push({ key: `w:${id}`, kind: 'game', pic: img })
  }
  _palette = list
  return list
}

// Your Spray Paint picture is made fresh each time (you may have redrawn it).
function stickerPic(key) {
  if (key === 's:spray') return sprayCanvas(loadSpray(), 6)
  return palette().find((p) => p.key === key)?.pic || null
}

function newState() {
  return { parts: [], title: '', end: '', music: '', musicFile: null, clipSound: true, stickers: [], sel: -1, run: null, last: null }
}

// A part's length in seconds (cards count too).
export function movieSeconds(m) {
  let s = m.parts.reduce((a, p) => a + (p.seconds || 0), 0)
  if (m.title.trim()) s += CARD_SECONDS
  if (m.end.trim()) s += CARD_SECONDS
  return Math.round(s)
}

export function bindMovie(game) {
  game._movie = newState()
  // Tests use these (the shelf is otherwise only filled by Save Clip).
  game.__clipShelf = { keepClip, listClips, clearClips }
  const m = game._movie
  $('movie-add-file')?.addEventListener('click', () => $('movie-file')?.click())
  $('movie-file')?.addEventListener('change', async (e) => {
    for (const f of [...(e.target.files || [])]) await addPart(game, f, f.name)
    e.target.value = ''
  })
  $('movie-shelf')?.addEventListener('click', async (e) => {
    const del = e.target.closest('[data-forget]')
    if (del) {
      await forgetClip(Number(del.dataset.forget))
      renderShelf(game)
      return
    }
    const card = e.target.closest('[data-clip]')
    if (!card) return
    const clip = (game._movieShelf || []).find((c) => c.id === Number(card.dataset.clip))
    if (clip) addPart(game, clip.blob, clip.name || t('mvClipName', { n: clip.id }), clip.seconds)
  })
  $('movie-parts')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-part]')
    if (!btn || m.run) return
    const i = Number(btn.dataset.part)
    const act = btn.dataset.act
    if (act === 'del') {
      const [p] = m.parts.splice(i, 1)
      if (p) URL.revokeObjectURL(p.url)
    } else {
      const j = act === 'left' ? i - 1 : i + 1
      if (j < 0 || j >= m.parts.length) return
      ;[m.parts[i], m.parts[j]] = [m.parts[j], m.parts[i]]
    }
    renderParts(game)
  })
  for (const [id, field] of [['movie-title', 'title'], ['movie-end', 'end']]) {
    const input = $(id)
    input?.addEventListener('keydown', (e) => e.stopPropagation())
    input?.addEventListener('input', () => {
      m[field] = String(input.value || '').slice(0, TITLE_MAX)
      renderLength(game)
      drawIdle(game)
    })
  }
  $('movie-music')?.addEventListener('change', (e) => {
    const v = e.target.value
    if (v === 'file') {
      $('movie-music-file')?.click()
      // Until a file is picked the list shows what plays now (closing the
      // file chooser used to leave "Your music file" picked with none).
      renderMusic(game)
      return
    }
    m.music = v
    renderMusic(game)
  })
  $('movie-music-file')?.addEventListener('change', (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (f && /^audio\//.test(f.type || 'audio/')) {
      m.musicFile = f
      m.music = 'file'
    }
    renderMusic(game)
  })
  $('movie-clip-sound')?.addEventListener('change', (e) => { m.clipSound = !!e.target.checked })
  $('movie-sticker-pick')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sticker]')
    if (!b || m.run) return
    if (m.stickers.length >= MAX_STICKERS) return say(t('mvTooManyStickers', { n: MAX_STICKERS }))
    m.stickers.push({ key: b.dataset.sticker, x: 0.5, y: 0.5, s: 0.2 })
    m.sel = m.stickers.length - 1
    renderStickerBtns(game)
    drawIdle(game)
  })
  $('movie-sticker-size')?.addEventListener('input', (e) => {
    const st = m.stickers[m.sel]
    if (!st) return
    st.s = clamp(Number(e.target.value) / 100, 0.08, 0.6)
    drawIdle(game)
  })
  $('movie-sticker-remove')?.addEventListener('click', () => {
    if (m.sel < 0 || m.run) return
    m.stickers.splice(m.sel, 1)
    m.sel = -1
    renderStickerBtns(game)
    drawIdle(game)
  })
  bindDrag(game)
  $('movie-play')?.addEventListener('click', () => runMovie(game, false))
  $('movie-make')?.addEventListener('click', () => runMovie(game, true))
  $('movie-stop')?.addEventListener('click', () => stopMovie(game))
}

export function renderMovieTexts() {
  const text = (id, key, params) => { const el = $(id); if (el) el.textContent = t(key, params) }
  text('movie-how', 'mvHow', { n: MOVIE_MAX_SECONDS / 60 })
  text('movie-shelf-heading', 'mvShelfHeading')
  text('movie-add-file', 'mvAddFile')
  text('movie-parts-heading', 'mvPartsHeading')
  text('movie-music-label', 'mvMusic')
  text('movie-clip-sound-label', 'mvClipSound')
  text('movie-stickers-heading', 'mvStickers')
  text('movie-sticker-size-label', 'mvStickerSize')
  text('movie-sticker-remove', 'mvStickerRemove')
  text('movie-play', 'mvPreview')
  text('movie-stop', 'mvStop')
  text('movie-make', 'mvSave')
  const title = $('movie-title')
  if (title) title.placeholder = t('mvTitlePlaceholder')
  const end = $('movie-end')
  if (end) end.placeholder = t('mvEndPlaceholder')
}

// The Movie tab opens.
export function showMovie(game) {
  renderMovieTexts()
  renderShelf(game)
  renderParts(game)
  renderMusic(game)
  renderStickerBtns(game)
  if (!supported()) say(t('mvNoSupport'))
  drawIdle(game)
}

// The tab or the Gallery closes: stop whatever plays.
export function hideMovie(game) {
  if (game._movie?.run) stopMovie(game)
}

function supported() {
  return typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function' && typeof window.MediaRecorder === 'function'
}

function say(text) {
  const el = $('movie-status')
  if (el) el.textContent = text
}

async function renderShelf(game) {
  const root = $('movie-shelf')
  if (!root) return
  const list = await listClips()
  game._movieShelf = list
  if (!list.length) {
    root.innerHTML = `<p class="movie-empty">${_escapeHtml(t('mvShelfEmpty'))}</p>`
    return
  }
  root.innerHTML = list.map((c) => '<div class="movie-clip-card">'
    + `<button type="button" class="mini-action-btn movie-clip-add" data-clip="${c.id}">${_escapeHtml(t('mvClipName', { n: c.id }))}<span>${c.seconds}s</span></button>`
    + `<button type="button" class="mini-action-btn movie-clip-forget" data-forget="${c.id}" aria-label="${_escapeHtml(t('mvForget'))}">${_escapeHtml(t('mvForget'))}</button>`
    + '</div>').join('')
}

// A video (shelf clip or file) joins the end of the movie.
async function addPart(game, blob, name, seconds) {
  const m = game._movie
  if (m.run) return
  if (!blob || !/^video\//.test(blob.type || 'video/')) return say(t('mvNotVideo'))
  if (m.parts.length >= MAX_PARTS) return say(t('mvTooManyParts', { n: MAX_PARTS }))
  const url = URL.createObjectURL(blob)
  // A file's length is only known once a player has read it.
  let secs = Number(seconds) || 0
  if (!secs) secs = await videoSeconds(url)
  if (!secs) {
    URL.revokeObjectURL(url)
    return say(t('mvNotVideo'))
  }
  if (movieSeconds(m) + secs > MOVIE_MAX_SECONDS) {
    URL.revokeObjectURL(url)
    return say(t('mvTooLong', { n: MOVIE_MAX_SECONDS / 60 }))
  }
  m.parts.push({ name: String(name || '').slice(0, 60), seconds: Math.round(secs * 10) / 10, url })
  say('')
  renderParts(game)
  drawIdle(game)
}

function videoSeconds(url) {
  return new Promise((resolve) => {
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.muted = true
    const done = (s) => { v.removeAttribute('src'); v.load(); resolve(s) }
    const timer = setTimeout(() => done(0), 8000)
    v.onloadedmetadata = () => {
      // Recorded WebM files often say "Infinity" until you jump to the end.
      if (Number.isFinite(v.duration) && v.duration > 0) {
        clearTimeout(timer)
        return done(v.duration)
      }
      v.ontimeupdate = () => {
        v.ontimeupdate = null
        clearTimeout(timer)
        done(Number.isFinite(v.duration) ? v.duration : 0)
      }
      v.currentTime = 1e9
    }
    v.onerror = () => { clearTimeout(timer); done(0) }
    v.src = url
  })
}

function renderParts(game) {
  const m = game._movie
  const root = $('movie-parts')
  if (!root) return
  if (!m.parts.length) {
    root.innerHTML = `<p class="movie-empty">${_escapeHtml(t('mvPartsEmpty'))}</p>`
  } else {
    root.innerHTML = m.parts.map((p, i) => '<div class="movie-part">'
      + `<span class="movie-part-name">${i + 1}. ${_escapeHtml(p.name)} <em>${Math.round(p.seconds)}s</em></span>`
      + `<button type="button" class="mini-action-btn" data-part="${i}" data-act="left" ${i === 0 ? 'disabled' : ''}>${_escapeHtml(t('mvEarlier'))}</button>`
      + `<button type="button" class="mini-action-btn" data-part="${i}" data-act="right" ${i === m.parts.length - 1 ? 'disabled' : ''}>${_escapeHtml(t('mvLater'))}</button>`
      + `<button type="button" class="mini-action-btn" data-part="${i}" data-act="del">${_escapeHtml(t('mvRemove'))}</button>`
      + '</div>').join('')
  }
  renderLength(game)
}

function renderLength(game) {
  const el = $('movie-length')
  if (el) el.textContent = t('mvLength', { n: movieSeconds(game._movie), max: MOVIE_MAX_SECONDS })
  const make = $('movie-make')
  if (make) make.disabled = !game._movie.parts.length || !supported()
  const play = $('movie-play')
  if (play) play.disabled = !game._movie.parts.length
}

function renderMusic(game) {
  const m = game._movie
  const sel = $('movie-music')
  if (!sel) return
  const songs = loadSongs().list
  if (m.music.startsWith('song:') && !songs.some((s) => `song:${s.id}` === m.music)) m.music = ''
  if (m.music === 'file' && !m.musicFile) m.music = ''
  const opts = [['', t('mvMusicNone')], ...songs.map((s) => [`song:${s.id}`, t('mvMusicSong', { name: s.name })])]
  opts.push(['file', m.musicFile ? t('mvMusicFileNamed', { name: m.musicFile.name.slice(0, 30) }) : t('mvMusicFile')])
  sel.innerHTML = opts.map(([v, label]) => `<option value="${_escapeHtml(v)}">${_escapeHtml(label)}</option>`).join('')
  sel.value = m.music
  const box = $('movie-clip-sound')
  if (box) box.checked = m.clipSound
}

function renderStickerBtns(game) {
  const root = $('movie-sticker-pick')
  if (root && !root.dataset.built) {
    root.dataset.built = '1'
    const btn = (key, pic) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'movie-sticker-btn'
      b.dataset.sticker = key
      const img = pic instanceof HTMLImageElement ? pic.cloneNode() : document.createElement('img')
      if (!(pic instanceof HTMLImageElement)) img.src = pic.toDataURL()
      img.alt = ''
      img.draggable = false
      b.appendChild(img)
      root.appendChild(b)
    }
    for (const p of palette()) btn(p.key, p.pic)
    btn('s:spray', sprayCanvas(loadSpray(), 4))
  }
  const m = game._movie
  const size = $('movie-sticker-size')
  if (size) {
    size.disabled = m.sel < 0
    if (m.sel >= 0) size.value = String(Math.round(m.stickers[m.sel].s * 100))
  }
  const rm = $('movie-sticker-remove')
  if (rm) rm.disabled = m.sel < 0
}

// --- the screen ---

function screen() {
  const c = $('movie-screen')
  if (c && (c.width !== MOVIE_W || c.height !== MOVIE_H)) {
    c.width = MOVIE_W
    c.height = MOVIE_H
  }
  return c
}

function drawCard(g, text) {
  const grad = g.createLinearGradient(0, 0, 0, MOVIE_H)
  grad.addColorStop(0, '#1b2a1b')
  grad.addColorStop(1, '#070b07')
  g.fillStyle = grad
  g.fillRect(0, 0, MOVIE_W, MOVIE_H)
  g.fillStyle = '#ffffff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.shadowColor = 'rgba(0,0,0,0.7)'
  g.shadowBlur = 12
  let size = 96
  g.font = `bold ${size}px sans-serif`
  while (size > 30 && g.measureText(text).width > MOVIE_W - 120) {
    size -= 6
    g.font = `bold ${size}px sans-serif`
  }
  g.fillText(text, MOVIE_W / 2, MOVIE_H / 2)
  g.shadowBlur = 0
}

function drawVideo(g, v) {
  g.fillStyle = '#000'
  g.fillRect(0, 0, MOVIE_W, MOVIE_H)
  const vw = v.videoWidth || 16
  const vh = v.videoHeight || 9
  const k = Math.min(MOVIE_W / vw, MOVIE_H / vh)
  const w = vw * k
  const h = vh * k
  try { g.drawImage(v, (MOVIE_W - w) / 2, (MOVIE_H - h) / 2, w, h) } catch { /* not ready */ }
}

// Where a sticker sits on the screen, in screen pixels.
function stickerBox(st) {
  const size = st.s * MOVIE_H
  return { x: st.x * MOVIE_W - size / 2, y: st.y * MOVIE_H - size / 2, size }
}

function drawStickers(game, g, showSel) {
  const m = game._movie
  m.stickers.forEach((st, i) => {
    const pic = stickerPic(st.key)
    const b = stickerBox(st)
    if (pic && (!(pic instanceof HTMLImageElement) || pic.complete)) {
      g.imageSmoothingEnabled = !st.key.startsWith('s:') && !st.key.startsWith('p:')
      try { g.drawImage(pic, b.x, b.y, b.size, b.size) } catch { /* broken picture */ }
      g.imageSmoothingEnabled = true
    }
    if (showSel && i === m.sel) {
      g.strokeStyle = '#ffd23f'
      g.lineWidth = 4
      g.setLineDash([12, 8])
      g.strokeRect(b.x - 4, b.y - 4, b.size + 8, b.size + 8)
      g.setLineDash([])
    }
  })
}

// When nothing plays: the title card (or a hint) with the stickers, so you
// can place them.
function drawIdle(game) {
  const m = game._movie
  if (m.run) return
  const c = screen()
  if (!c) return
  const g = c.getContext('2d')
  drawCard(g, m.title.trim() || t(m.parts.length ? 'mvScreenReady' : 'mvScreenHint'))
  drawStickers(game, g, true)
}

// Drag stickers on the screen (mouse or finger); tapping one picks it.
function bindDrag(game) {
  const c = $('movie-screen')
  if (!c) return
  let drag = null
  const at = (e) => {
    const r = c.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }
  c.addEventListener('pointerdown', (e) => {
    const m = game._movie
    if (m.run) return
    const p = at(e)
    let hit = -1
    for (let i = m.stickers.length - 1; i >= 0; i--) {
      const b = stickerBox(m.stickers[i])
      const px = p.x * MOVIE_W
      const py = p.y * MOVIE_H
      if (px >= b.x && px <= b.x + b.size && py >= b.y && py <= b.y + b.size) { hit = i; break }
    }
    m.sel = hit
    renderStickerBtns(game)
    drawIdle(game)
    if (hit < 0) return
    const st = m.stickers[hit]
    drag = { dx: st.x - p.x, dy: st.y - p.y }
    try { c.setPointerCapture(e.pointerId) } catch { /* fine */ }
    e.preventDefault()
  })
  c.addEventListener('pointermove', (e) => {
    const m = game._movie
    const st = m.stickers[m.sel]
    if (!drag || !st) return
    const p = at(e)
    st.x = clamp(p.x + drag.dx, 0, 1)
    st.y = clamp(p.y + drag.dy, 0, 1)
    drawIdle(game)
  })
  const up = () => { drag = null }
  c.addEventListener('pointerup', up)
  c.addEventListener('pointercancel', up)
}

// --- playing and saving ---

function pickType() {
  for (const ty of TYPES) {
    try { if (MediaRecorder.isTypeSupported(ty)) return ty } catch { /* old browser */ }
  }
  return ''
}

function stillOpen() {
  const view = $('gallery-movie-view')
  const panel = $('gallery-panel')
  return !!view && !view.hidden && !!panel && panel.style.display !== 'none'
}

function wait(run, seconds, draw) {
  return new Promise((resolve) => {
    const until = performance.now() + seconds * 1000
    const step = () => {
      if (run.stop || !stillOpen()) return resolve(false)
      draw()
      if (performance.now() >= until) return resolve(true)
      run.timer = setTimeout(step, 1000 / FPS)
    }
    step()
  })
}

function playClip(run, part, draw) {
  return new Promise((resolve) => {
    const v = document.createElement('video')
    v.playsInline = true
    v.preload = 'auto'
    v.src = part.url
    run.video = v
    // Clip sound goes through the game's sound (and into the file); with
    // it off the video stays silent.
    if (run.clipSound && run.ctx) {
      try {
        const src = run.ctx.createMediaElementSource(v)
        src.connect(run.hear)
        if (run.dest) src.connect(run.dest)
      } catch { v.muted = true }
    } else {
      v.muted = true
    }
    let over = false
    const finish = (ok) => {
      if (over) return
      over = true
      clearTimeout(run.timer)
      try { v.pause() } catch { /* gone */ }
      run.video = null
      resolve(ok)
    }
    // Some recorded files never say "ended": the known length is the limit.
    const until = performance.now() + (part.seconds + 1.5) * 1000
    const step = () => {
      if (run.stop || !stillOpen()) return finish(false)
      draw(v)
      if (v.ended || performance.now() > until) return finish(true)
      run.timer = setTimeout(step, 1000 / FPS)
    }
    v.onended = () => finish(true)
    v.onerror = () => finish(true)
    v.play().then(step, () => {
      // Autoplay blocked with sound: try silent.
      v.muted = true
      v.play().then(step, () => finish(true))
    })
  })
}

export function stopMovie(game) {
  const run = game._movie?.run
  if (run) run.stop = true
}

// Preview (record = false) or Save Movie (record = true).
export async function runMovie(game, record) {
  const m = game._movie
  if (m.run || !m.parts.length) return null
  if (record && !supported()) {
    say(t('mvNoSupport'))
    return null
  }
  const c = screen()
  if (!c) return null
  const g = c.getContext('2d')
  try { audioEngine.init?.() } catch { /* no sound */ }
  const ctx = audioEngine.ctx || null
  try { if (ctx?.state === 'suspended') await ctx.resume() } catch { /* fine */ }
  const run = { stop: false, timer: 0, video: null, ctx, clipSound: m.clipSound, hear: ctx ? (audioEngine.sfxGain || ctx.destination) : null, dest: null }
  m.run = run
  m.sel = -1
  renderStickerBtns(game)
  setBusy(true)
  say(t(record ? 'mvSaving' : 'mvPlaying'))
  let rec = null
  const chunks = []
  if (record) {
    try { run.dest = ctx ? ctx.createMediaStreamDestination() : null } catch { run.dest = null }
    const stream = c.captureStream(FPS)
    for (const tr of run.dest?.stream.getAudioTracks() || []) stream.addTrack(tr)
    const type = pickType()
    try {
      rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: BITRATE } : { videoBitsPerSecond: BITRATE })
    } catch {
      try { rec = new MediaRecorder(stream) } catch { rec = null }
    }
    if (!rec) {
      m.run = null
      setBusy(false)
      say(t('mvNoSupport'))
      return null
    }
    rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data) }
  }
  // Music: a Song Maker song (looping) or your own file (looping).
  let song = null
  let tune = null
  if (m.music.startsWith('song:')) {
    const s = loadSongs().list.find((x) => `song:${x.id}` === m.music)
    if (s) {
      song = new SongPlayer()
      if (song.play(s, { volume: 0.8 }) && run.dest && song.out) {
        try { (song.out.comp || song.out.vol).connect(run.dest) } catch { /* heard, not recorded */ }
      }
    }
  } else if (m.music === 'file' && m.musicFile && ctx) {
    tune = new Audio()
    tune.loop = true
    tune.src = URL.createObjectURL(m.musicFile)
    try {
      const src = ctx.createMediaElementSource(tune)
      const gain = ctx.createGain()
      gain.gain.value = 0.8
      src.connect(gain)
      gain.connect(audioEngine.musicGain || run.hear)
      if (run.dest) gain.connect(run.dest)
      tune.play().catch(() => {})
    } catch { tune = null }
  }
  const started = performance.now()
  if (rec) rec.start(1000)
  const frame = (fn) => () => {
    fn()
    drawStickers(game, g, false)
  }
  let ok = true
  if (m.title.trim()) ok = await wait(run, CARD_SECONDS, frame(() => drawCard(g, m.title.trim())))
  for (const part of m.parts) {
    if (!ok) break
    ok = await playClip(run, part, (v) => frame(() => drawVideo(g, v))())
  }
  if (ok && m.end.trim()) ok = await wait(run, CARD_SECONDS, frame(() => drawCard(g, m.end.trim())))
  ok = ok && !run.stop
  song?.stop()
  if (tune) {
    tune.pause()
    URL.revokeObjectURL(tune.src)
  }
  let blob = null
  if (rec) {
    blob = await new Promise((resolve) => {
      rec.onstop = () => resolve(new Blob(chunks, { type: rec.mimeType || 'video/webm' }))
      try { rec.stop() } catch { resolve(null) }
    })
  }
  const seconds = Math.round((performance.now() - started) / 1000)
  m.run = null
  setBusy(false)
  drawIdle(game)
  if (!ok) {
    say(t('mvStopped'))
    return null
  }
  if (!record) {
    say('')
    return { seconds }
  }
  if (!blob?.size) {
    say(t('mvFailed'))
    return null
  }
  const name = `tazbot-movie-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.${/mp4/.test(blob.type) ? 'mp4' : 'webm'}`
  if (!game.__movieNoDownload) download(blob, name)
  m.last = { size: blob.size, seconds, type: blob.type, name }
  say(t('mvSaved', { n: seconds }))
  return m.last
}

function setBusy(on) {
  for (const id of ['movie-play', 'movie-make', 'movie-add-file', 'movie-music', 'movie-title', 'movie-end', 'movie-clip-sound']) {
    const el = $(id)
    if (el) el.disabled = on
  }
  const stop = $('movie-stop')
  if (stop) stop.hidden = !on
  if (!on) {
    const make = $('movie-make')
    if (make) make.disabled = !supported() || !document.querySelector('#movie-parts .movie-part')
    const play = $('movie-play')
    if (play) play.disabled = !document.querySelector('#movie-parts .movie-part')
  }
}

function download(blob, name) {
  try {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  } catch { /* downloads blocked */ }
}
