// The test site's own screens (2026-12-24): the lock in front of the game,
// and the Test Panel (things to try, test tools, report a problem). Only
// the `test` branch's build has __TEST_SITE__ on (vite.config.js); in the
// real game main.js never loads this file. The server side, and who may
// come in, is api/_lib/testSite.js.
//
// Saves are separate by themselves: another web address has its own saved
// data, online data sits under testSite/, and cloud accounts are off here
// (CloudSync.isConfigured).
import { CURRENCIES, CURRENCY_MAX } from './Currencies.js'
import { receiveGift } from './LiveConfig.js'
import { saveStoryDone, CHAPTER_LEN, PLAYABLE } from './GoldFogEntry.js'
import { reloadPage } from './reloadPage.js'
import { TEST_TEXT } from './i18n/test-site-text.js'
import '../test-site.css'

const PIC_MAX = 260000
const REAL_SITE = 'https://gayz.vercel.app'

let home = null
let words = TEST_TEXT.en

function pickWords() {
  let lang = ''
  try { lang = JSON.parse(localStorage.getItem('gayz-settings') || 'null')?.language || '' } catch { /* first visit */ }
  if (!lang) lang = String(navigator.language || '').slice(0, 2)
  words = { ...TEST_TEXT.en, ...(TEST_TEXT[lang] || {}) }
}
const T = (key, vars = {}) => String(words[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '')

// Small safe builder: text always goes in as text.
function el(tag, props = {}, kids = []) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k === 'text') e.textContent = v
    else if (k === 'onclick') e.addEventListener('click', v)
    else e.setAttribute(k, v)
  }
  e.append(...kids)
  return e
}

async function ask(body) {
  const fake = window.__testSiteApiForTests
  if (fake) return fake(body)
  const res = await fetch('/api/live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data) throw new Error(data?.error || `http-${res.status}`)
  return data
}

// The pass sits after the # and is wiped from the address bar straight away.
function takePass() {
  const m = location.hash.match(/^#pass=([A-Za-z0-9_-]{32})$/)
  if (!m) return null
  history.replaceState(history.state, '', location.pathname + location.search)
  return m[1]
}

function lockScreen(why) {
  document.getElementById('test-lock')?.remove()
  document.body.append(el('div', { id: 'test-lock', role: 'dialog', 'aria-modal': 'true' }, [
    el('div', { class: 'test-lock-card' }, [
      el('h1', { text: T('lockTitle') }),
      el('p', { text: T(why === 'test-locked' ? 'lockWhy' : 'lockOffline') }),
      ...(why === 'test-locked' ? [el('p', { class: 'test-small', text: T('lockHow') })] : []),
      el('div', { class: 'test-row' }, [
        el('button', { type: 'button', class: 'test-btn', text: T('tryAgain'), onclick: () => reloadPage() }),
        el('a', { class: 'test-btn', href: REAL_SITE, text: T('realGame') }),
      ]),
    ]),
  ]))
}

// Resolves once this person is let in. Locked out = the game never starts.
export async function enterTestSite() {
  pickWords()
  document.title = 'Tazbot.io TEST'
  document.head.append(el('meta', { name: 'robots', content: 'noindex' }))
  const pass = takePass()
  try {
    if (pass) await ask({ action: 'testEnter', pass }).catch((err) => { if (err.message !== 'test-locked') throw err })
    home = await ask({ action: 'testHome' })
  } catch (err) {
    lockScreen(err.message)
    return new Promise(() => {})
  }
}

// --- The Test Panel ---

let game = null
let status = ''
let picture = ''

function say(text) {
  status = text
  const s = document.getElementById('test-status')
  if (s) s.textContent = text
}

async function doing(fn, done) {
  say(T('saving'))
  try {
    await fn()
    say(done)
    return true
  } catch (err) {
    say(T(err.message === 'test-locked' ? 'lockedNow' : 'failed'))
    return false
  }
}

function thingRow(x) {
  const note = el('input', { type: 'text', class: 'test-input', maxlength: '300', placeholder: T('noteHint'), 'aria-label': T('noteHint') })
  const mark = async (v) => {
    if (await doing(() => ask({ action: 'testMark', id: x.id, v, note: note.value }), T('marked'))) {
      x.mine = v
      render()
    }
  }
  return el('div', { class: 'test-card' }, [
    el('b', { text: x.text }),
    ...(x.link ? [el('a', { class: 'test-link', href: x.link, text: T('openIt') })] : []),
    note,
    el('div', { class: 'test-row' }, [
      el('button', { type: 'button', class: `test-btn${x.mine === 'works' ? ' on' : ''}`, 'aria-pressed': String(x.mine === 'works'), text: T('works'), onclick: () => mark('works') }),
      el('button', { type: 'button', class: `test-btn bad${x.mine === 'broken' ? ' on' : ''}`, 'aria-pressed': String(x.mine === 'broken'), text: T('broken'), onclick: () => mark('broken') }),
    ]),
  ])
}

function moneyTool() {
  const kind = el('select', { class: 'test-input', 'aria-label': T('money') }, CURRENCIES.map((c) => el('option', { value: c.id, text: c.name })))
  const n = el('input', { type: 'number', class: 'test-input', min: '1', max: String(CURRENCY_MAX), value: '10000', 'aria-label': T('amount') })
  return el('div', { class: 'test-row' }, [kind, n, el('button', {
    type: 'button', class: 'test-btn', text: T('giveMe'),
    onclick: () => {
      const amount = Math.floor(Number(n.value))
      if (!(amount > 0 && amount <= CURRENCY_MAX)) return say(T('badAmount'))
      receiveGift(game, { [kind.value]: amount })
      say(T('given'))
    },
  })])
}

function storyTool() {
  const chapters = Math.ceil(PLAYABLE / CHAPTER_LEN)
  const pick = el('select', { class: 'test-input', 'aria-label': T('story') }, Array.from({ length: chapters }, (_, i) => el('option', { value: String(i + 1), text: T('chapter', { n: i + 1 }) })))
  return el('div', { class: 'test-row' }, [pick, el('button', {
    type: 'button', class: 'test-btn', text: T('unlock'),
    // Everything up to and including the chosen chapter can be played.
    onclick: () => {
      saveStoryDone(Math.min(PLAYABLE, Number(pick.value) * CHAPTER_LEN) - 1)
      say(T('unlocked'))
    },
  })])
}

// What the game shows right now, small. Asked for from a click, this runs
// after the game's own drawing in the same frame, while the picture is
// still there to copy.
function snap() {
  return new Promise((resolve) => requestAnimationFrame(() => {
    const canvases = [...document.querySelectorAll('canvas')].filter((c) => c.width > 200 && c.offsetParent !== null || c === game?.renderer?.domElement)
    const from = canvases.sort((a, b) => b.width * b.height - a.width * a.height)[0]
    if (!from) return resolve('')
    try {
      const w = Math.min(960, from.width)
      const c = document.createElement('canvas')
      c.width = w
      c.height = Math.max(1, Math.round((from.height / from.width) * w))
      c.getContext('2d').drawImage(from, 0, 0, c.width, c.height)
      for (const q of [0.8, 0.6, 0.4, 0.25]) {
        const url = c.toDataURL('image/jpeg', q)
        if (url.length <= PIC_MAX) return resolve(url)
      }
    } catch { /* no picture then */ }
    resolve('')
  }))
}

function whereNow() {
  const s = game?.buildMode?.survival
  if (!s?.active) return 'Homepage'
  return `In a game, wave ${Number(s.wave) || 0}`
}

function problemForm() {
  const text = el('textarea', { class: 'test-input', rows: '3', maxlength: '1000', placeholder: T('problemHint'), 'aria-label': T('problem') })
  const withPic = el('input', { type: 'checkbox', id: 'test-pic' })
  withPic.checked = !!picture
  withPic.disabled = !picture
  return el('div', { class: 'test-card' }, [
    text,
    ...(picture ? [el('img', { class: 'test-pic', src: picture, alt: T('picture') })] : []),
    el('label', { class: 'test-row', for: 'test-pic' }, [withPic, el('span', { text: T(picture ? 'withPicture' : 'noPicture') })]),
    el('button', {
      type: 'button', class: 'test-btn', text: T('send'),
      onclick: async () => {
        if (!text.value.trim()) return say(T('writeFirst'))
        const where = `${whereNow()} · ${window.innerWidth}x${window.innerHeight}`
        if (await doing(() => ask({ action: 'testProblem', text: text.value, where, pic: withPic.checked ? picture : '' }), T('sent'))) text.value = ''
      },
    }),
  ])
}

function render() {
  const p = document.getElementById('test-panel')
  if (!p) return
  const things = home?.things || []
  p.replaceChildren(
    el('div', { class: 'test-head' }, [
      el('h2', { text: T('title') }),
      el('button', { type: 'button', class: 'test-btn', text: T('close'), onclick: () => toggle(false) }),
    ]),
    el('p', { class: 'test-small', text: T('hello', { name: home?.who?.name || '' }) }),
    el('p', { id: 'test-status', role: 'status', text: status }),
    el('h3', { text: T('things') }),
    ...(things.length ? things.map(thingRow) : [el('p', { class: 'test-small', text: T('noThings') })]),
    el('h3', { text: T('problem') }),
    problemForm(),
    el('h3', { text: T('tools') }),
    el('div', { class: 'test-card' }, [
      moneyTool(),
      storyTool(),
      el('button', {
        type: 'button', class: 'test-btn bad', text: T('startOver'),
        onclick: () => {
          if (!confirm(T('startOverSure'))) return
          localStorage.clear()
          reloadPage()
        },
      }),
    ]),
  )
}

async function toggle(on) {
  const p = document.getElementById('test-panel')
  if (on) {
    // Only in a game: the homepage's 3D view alone is mostly black.
    picture = game?.buildMode?.survival?.active ? await snap() : ''
    if (document.pointerLockElement) document.exitPointerLock()
    status = ''
    render()
    ask({ action: 'testHome' }).then((h) => {
      // New things to try since the page opened (never under someone typing).
      if (JSON.stringify(h.things) === JSON.stringify(home?.things) || p.contains(document.activeElement)) return
      home = h
      render()
    }).catch(() => {})
  }
  p.hidden = !on
  document.getElementById('test-tab').setAttribute('aria-expanded', String(on))
}

export function startTestSite(g) {
  game = g
  const panel = el('aside', { id: 'test-panel', 'aria-label': T('title') })
  panel.hidden = true
  // Typing here must not walk, shoot or open menus in the game behind.
  for (const type of ['keydown', 'keyup', 'keypress', 'mousedown', 'pointerdown', 'wheel', 'touchstart']) panel.addEventListener(type, (e) => e.stopPropagation())
  document.body.append(
    el('button', { type: 'button', id: 'test-tab', 'aria-expanded': 'false', 'aria-controls': 'test-panel', text: 'TEST', onclick: () => toggle(panel.hidden) }),
    panel,
  )
}
