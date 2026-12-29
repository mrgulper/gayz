// Touch controls for building in the Map Editor on a phone or tablet
// (2026-12-28; before this the editor was keyboard and mouse only, and a
// phone could not even leave it). Shown while building; walking the map
// (Try Map, games) has its own set, BuildTouch.js.
//
// - Left side: a floating stick flies you the way you look.
// - Anywhere else: drag to look around.
// - +: the same as a right-click (place a block, open a door, use the
//   tool that is on). Pickaxe: the same as a left click (take one away).
// - Up / Down: held, like Space and Shift.
// - At the top: undo, the menu (Escape) and the blocks (Tab).
import { isTouchDevice } from './BuildTouch.js'
import { t } from './i18n.js'
import { CHAT_ICON, toggleChatPop } from './ChatEverywhere.js'

const STICK_RADIUS = 56
const SCREEN_CHECK_MS = 200 // how often to look for an open panel
const TIP_KEY = 'gayz-editor-touch-tip'

const icon = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`
// action -> [the button's name, its picture]
const BUTTONS = {
  undo: ['buildModeUndoBtn', icon('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>')],
  chat: ['chatOpenBtn', CHAT_ICON],
  menu: ['editorTouchMenu', icon('<path d="M4 6h16M4 12h16M4 18h16"/>')],
  blocks: ['editorTouchBlocks', icon('<path d="M6 8h12l-1 12H7z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>')],
  place: ['editorTouchPlace', icon('<path d="M12 4v16M4 12h16"/>')],
  break: ['editorTouchBreak', icon('<path d="M5 20L14 10"/><path d="M6 6c5-3.4 10-1.6 13 4-3-2.4-5.2-3-7-2.6z"/>')],
  up: ['editorTouchUp', icon('<path d="M12 19V6M6 12l6-6 6 6"/>')],
  down: ['editorTouchDown', icon('<path d="M12 5v13M6 12l6 6 6-6"/>')],
}
const HELD = { up: 'Space', down: 'ShiftLeft' }

export class EditorTouch {
  constructor(buildMode) {
    this.bm = buildMode
    this.enabled = isTouchDevice()
    this.shown = false
    this._stick = null // { id, x0, y0 }
    this._look = null // { id, x, y }
    this._held = new Map() // finger -> its key in bm._keys
    this._el = null
    this._checkAt = 0
    this._covered = false
  }

  _ensureDom() {
    if (this._el) return
    const el = document.createElement('div')
    el.id = 'touch-build'
    el.innerHTML = `<div class="tp-stick"><div class="tp-stick-knob"></div></div>${Object.keys(BUTTONS)
      .map((a) => `<button type="button" class="tp-btn tb-${a}" data-tb="${a}">${BUTTONS[a][1]}</button>`).join('')}`
    document.body.appendChild(el)
    this._el = el
    this._stickEl = el.querySelector('.tp-stick')
    this._knobEl = el.querySelector('.tp-stick-knob')
    const opts = { passive: false }
    el.addEventListener('touchstart', (e) => this._onStart(e), opts)
    el.addEventListener('touchmove', (e) => this._onMove(e), opts)
    el.addEventListener('touchend', (e) => this._onEnd(e), opts)
    el.addEventListener('touchcancel', (e) => this._onEnd(e), opts)
    el.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  _onStart(e) {
    e.preventDefault()
    const lefty = !!this.bm.game?.settings?.leftHandedMobile
    for (const tch of e.changedTouches) {
      const btn = tch.target.closest?.('[data-tb]')
      if (btn) {
        this._press(btn.dataset.tb, tch.identifier, btn)
        continue
      }
      const onSide = lefty ? tch.clientX > window.innerWidth * 0.55 : tch.clientX < window.innerWidth * 0.45
      if (!this._stick && onSide) {
        this._stick = { id: tch.identifier, x0: tch.clientX, y0: tch.clientY }
        this._stickEl.style.left = `${tch.clientX}px`
        this._stickEl.style.top = `${tch.clientY}px`
        this._stickEl.classList.add('on')
        this._knobEl.style.transform = 'translate(-50%, -50%)'
      } else if (!this._look) this._look = { id: tch.identifier, x: tch.clientX, y: tch.clientY }
    }
  }

  _onMove(e) {
    e.preventDefault()
    for (const tch of e.changedTouches) {
      if (this._stick?.id === tch.identifier) {
        let dx = tch.clientX - this._stick.x0
        let dy = tch.clientY - this._stick.y0
        const len = Math.hypot(dx, dy)
        if (len > STICK_RADIUS) {
          dx *= STICK_RADIUS / len
          dy *= STICK_RADIUS / len
        }
        this.bm._editMove = { x: dx / STICK_RADIUS, y: -dy / STICK_RADIUS }
        this._knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`
      } else if (this._look?.id === tch.identifier) {
        this.bm.touch._lookBy(tch.clientX - this._look.x, tch.clientY - this._look.y)
        this._look.x = tch.clientX
        this._look.y = tch.clientY
      }
    }
  }

  _onEnd(e) {
    e.preventDefault()
    for (const { identifier: id } of e.changedTouches) {
      if (this._stick?.id === id) this._dropStick()
      if (this._look?.id === id) this._look = null
      if (this._held.has(id)) {
        this.bm._keys.delete(this._held.get(id))
        this._held.delete(id)
      }
      this._el.querySelector(`.down[data-tb-id="${id}"]`)?.classList.remove('down')
    }
  }

  _press(action, id, btn) {
    const bm = this.bm
    btn.classList.add('down')
    btn.dataset.tbId = id
    if (HELD[action]) {
      this._held.set(id, HELD[action])
      bm._keys.add(HELD[action])
    } else if (action === 'place') bm.placeClick()
    else if (action === 'break') bm._removeFromCamera()
    else if (action === 'undo') bm.undo()
    else if (action === 'chat') toggleChatPop()
    else if (action === 'menu') bm.toggleMenu()
    else if (action === 'blocks') bm.togglePicker()
  }

  _dropStick() {
    this._stick = null
    this.bm._editMove = null
    this._stickEl?.classList.remove('on')
  }

  // Lets go of everything (a panel opening, trying the map, leaving).
  _release() {
    this._dropStick()
    this._look = null
    for (const key of this._held.values()) this.bm._keys.delete(key)
    this._held.clear()
    for (const b of this._el?.querySelectorAll('.down') || []) b.classList.remove('down')
  }

  // Every frame (BuildMode.update), and once on leaving.
  update() {
    if (!this.enabled) return
    const bm = this.bm
    const building = bm.active && !bm.tryMode.active && !bm.survival.active && !bm.spectate.active
    if (building !== this._building) {
      this._building = building
      document.body.classList.toggle('touch-build-on', building)
    }
    const now = performance.now()
    if (building && now - this._checkAt > SCREEN_CHECK_MS) {
      this._checkAt = now
      this._covered = bm.mouseScreenOpen()
    }
    const want = building && !bm.menuOpen && !bm.pickerOpen && !this._covered
    if (want !== this.shown) {
      this.shown = want
      if (want) this._ensureDom()
      else this._release()
      if (this._el) this._el.style.display = want ? 'block' : 'none'
      if (want) {
        // (The names again each time: the language may have changed.)
        for (const b of this._el.querySelectorAll('[data-tb]')) b.setAttribute('aria-label', t(BUTTONS[b.dataset.tb][0]))
        document.body.classList.toggle('tp-lefty', !!bm.game?.settings?.leftHandedMobile)
        this._tip()
      }
    }
    if (want) this._el.querySelector('.tb-undo').classList.toggle('off', !bm._undoStack.length)
  }

  // The first time on this phone: what the buttons do.
  _tip() {
    try {
      if (localStorage.getItem(TIP_KEY)) return
      localStorage.setItem(TIP_KEY, '1')
    } catch { /* no storage: it shows again next time */ }
    this.bm.game?._showHomepageToast?.(t('editorTouchTip'))
  }
}
