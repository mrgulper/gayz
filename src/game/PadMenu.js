// Menus with a controller (2026-12-28): Choose Your Weapon, the shop, the
// bag, the pause screen, the homepage and every other panel. The D-pad or
// left stick moves a ring from button to button, A presses it, B goes back,
// LB / RB change tab, the right stick scrolls. In the bag A picks an item up
// and puts it down, X sends it straight between the bag and the hotbar.
//
// It works on whatever is on screen: any button that isn't covered by
// something else can be reached, so a new panel needs nothing here.
// Ticked by Game._tick, before the game reads the same controller
// (ControlSettings.updatePad ignores it while a screen is up).
import { applyDeadzone, eatPress, menuPad, padDown, usePadHints, whilePadActs } from './ControlSettings.js'
import { padHints } from './Keybinds.js'
import { t } from './i18n.js'

const A = 0
const B = 1
const X = 2
const LB = 4
const RB = 5
const DIRS = { 12: [0, -1], 13: [0, 1], 14: [-1, 0], 15: [1, 0] }
const STICK_AT = 0.55
const REPEAT_FIRST_MS = 380
const REPEAT_MS = 120
const SCREEN_CHECK_MS = 120
const HINT_MS = 5000
const SCROLL_SPEED = 900 // px a second, right stick fully pushed

const PICKABLE = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="option"], [role="switch"], [role="radio"], [role="checkbox"], [role="menuitem"], [tabindex]:not([tabindex="-1"]), .inv-slot'

const st = { down: new Set(), dir: null, dirAt: 0, el: null, at: null, open: false, checkAt: 0, key: '', hintUntil: 0, findAt: 0, box: null, from: null }
let ring = null
let hint = null

// ---------- What can be picked ----------

const shown = (el) => (el.checkVisibility ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : el.offsetParent !== null)

function hits(el, x, y) {
  if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false
  const top = document.elementFromPoint(x, y)
  return !!top && (el.contains(top) || top.contains(el) && top.tagName === 'LABEL')
}

function scroller(el) {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (p.scrollHeight <= p.clientHeight + 2 && p.scrollWidth <= p.clientWidth + 2) continue
    const c = getComputedStyle(p)
    if (/auto|scroll/.test(c.overflowY + c.overflowX)) return p
  }
  return null
}

// A list's own spot is uncovered (its row may be scrolled out of view).
function onTop(box) {
  const r = box.getBoundingClientRect()
  for (const [fx, fy] of [[0.5, 0.5], [0.2, 0.2], [0.8, 0.8], [0.5, 0.1], [0.5, 0.9]]) {
    if (hits(box, r.left + r.width * fx, r.top + r.height * fy)) return true
  }
  return false
}

// (Greyed-out buttons too: a shop you can't afford yet can still be read.)
function choices() {
  const out = []
  const lists = new Map()
  for (const el of document.querySelectorAll(PICKABLE)) {
    if (!shown(el)) continue
    const r = el.getBoundingClientRect()
    if (r.width < 5 || r.height < 5) continue
    if (!hits(el, r.left + r.width / 2, r.top + r.height / 2)) {
      const list = scroller(el)
      if (!list) continue
      if (!lists.has(list)) lists.set(list, onTop(list))
      if (!lists.get(list)) continue
    }
    out.push({ el, r })
  }
  return out
}

// The panel or pop-up in front, if there is one: the ring goes into it when
// it opens, and stays in it while there's a button that way.
const PANELS = '.panel-box, dialog[open], [role="dialog"], [aria-modal="true"]'
function frontPanel() {
  let front = null
  for (const el of document.querySelectorAll(PANELS)) if (shown(el) && onTop(el)) front = el
  return front
}
const OUTSIDE = 4000

const mid = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })

// ---------- The ring ----------

function pick(el, scroll = true) {
  st.el = el
  if (!el) return
  if (scroll) el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  st.at = mid(el.getBoundingClientRect())
}

// Where the ring starts: what's already chosen, else the first button that
// isn't the X.
function start() {
  const every = choices()
  const inside = st.box ? every.filter((c) => st.box.contains(c.el)) : []
  const all = inside.length ? inside : every
  const good = all.filter((c) => !c.el.disabled && !/close/i.test(`${c.el.className} ${c.el.id}`))
  const list = good.length ? good : all
  const now = list.find((c) => c.el.matches('[data-play-weapon].active, [autofocus]')) || list.find((c) => c.el === document.activeElement) ||
    list.find((c) => c.el.matches('#play-btn, #play-pause-resume-btn'))
  const first = now || list.sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left)[0]
  pick(first?.el || null)
}

// The panel drew itself again: the button nearest to where the ring was.
function again() {
  if (!st.at) return start()
  let best = null
  let d = Infinity
  for (const c of choices()) {
    const m = mid(c.r)
    const dd = Math.hypot(m.x - st.at.x, m.y - st.at.y)
    if (dd < d) { d = dd; best = c.el }
  }
  pick(best, false)
}

function move([dx, dy]) {
  if (!st.el?.isConnected || !shown(st.el)) again()
  if (!st.el) return
  const from = st.el.getBoundingClientRect()
  const m = mid(from)
  let best = null
  let score = Infinity
  for (const c of choices()) {
    if (c.el === st.el || c.el.contains(st.el)) continue
    const k = mid(c.r)
    const ahead = (k.x - m.x) * dx + (k.y - m.y) * dy
    if (ahead < 3) continue
    // How far ahead, and how far off to the side (0 while they line up).
    const gap = Math.max(0, dx ? (dx > 0 ? c.r.left - from.right : from.left - c.r.right) : dy > 0 ? c.r.top - from.bottom : from.top - c.r.bottom)
    const off = dx ? Math.max(0, c.r.top - from.bottom, from.top - c.r.bottom) : Math.max(0, c.r.left - from.right, from.left - c.r.right)
    const side = dx ? Math.abs(k.y - m.y) : Math.abs(k.x - m.x)
    const s = gap + ahead * 0.1 + off * 4 + side * 0.4 + (st.box?.contains(st.el) && !st.box.contains(c.el) ? OUTSIDE : 0)
    if (s < score) { score = s; best = c.el }
  }
  if (best) pick(best)
  else scroller(st.el)?.scrollBy(dx * 120, dy * 120)
}

function paint(on) {
  if (!on) {
    if (ring) ring.style.display = 'none'
    if (hint) hint.style.display = 'none'
    return
  }
  if (!ring) {
    ring = document.createElement('div')
    ring.id = 'pad-ring'
    ring.setAttribute('aria-hidden', 'true')
    hint = document.createElement('div')
    hint.id = 'pad-hint'
    hint.setAttribute('aria-hidden', 'true')
  }
  // (Inside an open <dialog>: nothing outside it can be drawn over it.)
  const home = st.el?.closest('dialog[open]') || document.body
  if (ring.parentNode !== home) home.append(ring, hint)
  const r = st.el?.getBoundingClientRect()
  ring.style.display = r ? 'block' : 'none'
  if (r) {
    ring.style.transform = `translate(${Math.round(r.left - 4)}px, ${Math.round(r.top - 4)}px)`
    ring.style.width = `${Math.round(r.width + 8)}px`
    ring.style.height = `${Math.round(r.height + 8)}px`
  }
  const tell = performance.now() < st.hintUntil
  hint.style.display = tell ? 'block' : 'none'
  if (tell) {
    const words = t('padMenuHint', padHints() === 'ps' ? { a: '✕', b: '○' } : { a: 'Ⓐ', b: 'Ⓑ' })
    if (hint.textContent !== words) hint.textContent = words
  }
}

// ---------- Pressing ----------

function mouse(el, type, more = {}) {
  const Kind = type.startsWith('pointer') ? PointerEvent : MouseEvent
  el.dispatchEvent(new Kind(type, { bubbles: true, cancelable: true, composed: true, clientX: st.at.x, clientY: st.at.y, button: 0, buttons: type.endsWith('down') ? 1 : 0, pointerId: 1, pointerType: 'mouse', isPrimary: true, ...more }))
}

const changed = (el) => {
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

function press(game) {
  // The panel drew itself again this very frame (something was picked up
  // while the bag is open): the same spot's new button, or the press was lost.
  if (st.el && !st.el.isConnected && st.at) {
    const was = st.at
    again()
    if (st.el && Math.hypot(st.at.x - was.x, st.at.y - was.y) > 12) return
  }
  const el = st.el
  if (!el?.isConnected || el.disabled) return
  st.at = mid(el.getBoundingClientRect())
  const inv = game.buildMode?.survival?.inv
  if (inv?._drag) return mouse(window, 'pointerup')
  // The bag: the first A picks the item up, the next puts it down.
  if (el.matches('.inv-slot')) return mouse(el, 'pointerdown')
  if (el.tagName === 'SELECT') {
    el.selectedIndex = (el.selectedIndex + 1) % Math.max(1, el.options.length)
    return changed(el)
  }
  mouse(el, 'pointerdown')
  mouse(el, 'mousedown')
  // (The bag's own buttons work on the way down and draw themselves again.)
  if (!el.isConnected) return
  el.focus?.({ preventScroll: true })
  mouse(el, 'pointerup')
  mouse(el, 'mouseup')
  el.click()
}

function back(game) {
  const s = game.buildMode?.survival
  if (s?.inv?._drag) return s.inv._endDrag()
  // Choose Your Weapon: a new game needs a pick; switching just closes.
  if (s?._picking && !game.buildMode.menuOpen) {
    if (s._switching) s._closeWeaponPicker()
    return
  }
  const x = choices().find((c) => c.el.matches('.panel-close-btn, .inv-close'))?.el
  const at = document.activeElement || document.body
  for (const type of ['keydown', 'keyup']) at.dispatchEvent(new KeyboardEvent(type, { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
  // A panel that doesn't know Escape: its own X.
  if (x) setTimeout(() => { if (x.isConnected && shown(x) && onTop(x)) whilePadActs(() => x.click()) }, 250)
}

function tab(dir) {
  const rows = choices().filter((c) => c.el.matches('[role="tab"], .play-shop-tab, .inv-tab'))
  const i = rows.findIndex((c) => c.el.matches('.active, [aria-selected="true"]'))
  if (i < 0) return
  const same = rows.filter((c) => c.el.parentElement === rows[i].el.parentElement)
  const next = same[(same.indexOf(rows[i]) + dir + same.length) % same.length]
  pick(next.el)
  press(st.game)
}

function onDir(d) {
  const el = st.el
  // A slider: left and right move it.
  if (d[0] && el?.isConnected && el.type === 'range') {
    const min = Number(el.min || 0)
    const max = Number(el.max || 100)
    const step = Math.max(Number(el.step) || 1, (max - min) / 20)
    el.value = String(Math.max(min, Math.min(max, Number(el.value) + d[0] * step)))
    return changed(el)
  }
  if (!el) return start()
  move(d)
  // An item being carried in the bag comes along.
  if (st.at) mouse(window, 'pointermove')
}

function onButton(game, i) {
  if (DIRS[i]) return onDir(DIRS[i])
  if (i === A) return st.el ? press(game) : start()
  if (i === B) return back(game)
  if (i === LB || i === RB) return tab(i === RB ? 1 : -1)
  if (i === X && st.el?.matches('.inv-slot')) return mouse(st.el, 'pointerdown', { shiftKey: true })
}

// ---------- Every frame ----------

function screenUp(game) {
  const bm = game.buildMode
  return !bm?.active || !!bm.mouseScreenOpen?.(true)
}

export function padMenuTick(game) {
  const gp = menuPad(game)
  if (!gp) {
    if (st.open) paint(false)
    st.open = false
    st.down.clear()
    return
  }
  st.game = game
  const now = performance.now()
  const dt = Math.min(0.1, (now - (st.tickAt || now)) / 1000)
  st.tickAt = now
  const fresh = []
  for (let i = 0; i < Math.min(16, gp.buttons.length); i++) {
    const on = padDown(gp, i)
    if (on && !st.down.has(i)) { st.down.add(i); fresh.push(i) } else if (!on) st.down.delete(i)
  }
  if (fresh.length || now - st.checkAt > SCREEN_CHECK_MS) {
    st.checkAt = now
    const was = st.open
    st.open = screenUp(game)
    if (st.open && !was) { st.el = null; st.at = null; st.dir = null; st.box = null; st.from = null; st.hintUntil = now + HINT_MS }
    if (st.open) {
      const box = frontPanel()
      if (box !== st.box) {
        // A panel opened: into it. The last one shut: back to its button.
        if (!st.box) st.from = st.el
        st.box = box
        st.el = null
        st.at = null
        if (!box && st.from?.isConnected && shown(st.from)) pick(st.from)
      }
    }
  }
  if (!st.open) return paint(false)

  const stick = applyDeadzone(gp.axes[0] || 0, gp.axes[1] || 0, 0.15)
  const held = [12, 13, 14, 15].find((i) => st.down.has(i))
  const dir = held ? DIRS[held] : stick.m < STICK_AT ? null : Math.abs(stick.x) > Math.abs(stick.y) ? [Math.sign(stick.x), 0] : [0, Math.sign(stick.y)]
  if (fresh.length || dir) usePadHints(gp)
  whilePadActs(() => {
    for (const i of fresh) {
      // Start and Back belong to the game (pause, bag).
      if (i === 8 || i === 9) continue
      eatPress(i)
      if (!DIRS[i]) onButton(game, i)
    }
    if (!dir) st.dir = null
    else if (!st.dir || st.dir[0] !== dir[0] || st.dir[1] !== dir[1]) {
      st.dir = dir
      st.dirAt = now + REPEAT_FIRST_MS
      onDir(dir)
    } else if (now >= st.dirAt) {
      st.dirAt = now + REPEAT_MS
      onDir(dir)
    }
  })
  const look = applyDeadzone(gp.axes[2] || 0, gp.axes[3] || 0, 0.15)
  if (look.m && st.el) scroller(st.el)?.scrollBy(0, look.y * SCROLL_SPEED * dt)
  // The ring only while the controller is what's being used.
  if (!padHints()) return paint(false)
  if ((!st.el?.isConnected || !shown(st.el)) && now - st.findAt > SCREEN_CHECK_MS) {
    st.findAt = now
    if (st.at) again()
    else start()
  }
  paint(true)
}
