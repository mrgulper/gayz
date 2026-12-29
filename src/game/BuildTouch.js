// Touch controls for playing Map 1 (and Try Map) on a phone or tablet
// (2026-10-06, "make the controls for mobile simple, icons not words").
// Shown only on touch devices while walking the map - building in the
// Map Editor stays a keyboard/mouse thing.
//
// - Left side: a floating stick (it appears where your thumb lands);
//   pushed to the edge it runs.
// - Anywhere else: drag to look around.
// - Right side: Fire (hold to keep firing), Jump, Reload, Use (doors,
//   chests, camp NPCs), Crouch (tap to toggle); Pause at the top.
// Everything goes through the same paths the keyboard and mouse use
// (BuildMode._keys, _yaw/_pitch, tryMode.fire(), survival.reload(),
// _tryUseFromCamera(), toggleMenu()), so nothing behaves differently.

import { getKeyFor } from './Keybinds.js'
import { t } from './i18n.js'
import { DODGE_CD } from './DodgeShove.js'
import { startUse, endUse, ensureGyro, gyroLook } from './ControlSettings.js'
import { CHAT_ICON, toggleChatPop } from './ChatEverywhere.js'

// The stick's reach in px, and how far out (0-1) counts as running.
const STICK_RADIUS = 56
const RUN_AT = 0.92
// Look speed in radians per px of drag, at 100% Mouse Sensitivity.
const LOOK_PER_PX = 0.0055
// Held Fire shoots this often.
const FIRE_REPEAT_S = 0.16
// Settings > Controls (2026-11-11): Joystick: Fixed keeps the stick's
// middle FIXED_X px in from the side and FIXED_Y px up from the bottom
// sideways; upright the buttons fill the bottom edge, so it sits above
// the health bar instead (FIXED_UP_X / FIXED_UP_Y; measured clear of every
// button, Emote and the bar at 375x812), and a thumb within FIXED_GRAB px
// of its middle takes it; Double-Tap to Sprint counts two stick touches
// this close together.
const FIXED_X = 110
const FIXED_Y = 76
const FIXED_UP_X = 130
const FIXED_UP_Y = 216
const FIXED_GRAB = STICK_RADIUS * 1.7
const DOUBLE_TAP_MS = 320

const ICONS = {
  // Spin ring games (SpinRing.js): Fire becomes Spread, Reload becomes Pull In.
  spread: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="2.4" fill="currentColor"/><circle cx="12" cy="12" r="7" stroke-dasharray="3 3"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M5 5l2 2M19 19l-2-2M19 5l-2 2M5 19l2-2"/></svg>',
  pull: '<svg viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><circle cx="12" cy="11.5" r="2.2" fill="currentColor"/></svg>',
  bag: '<svg viewBox="0 0 24 24"><path d="M6 8h12l-1 12H7z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
  fire: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>',
  jump: '<svg viewBox="0 0 24 24"><path d="M12 19V6M6 12l6-6 6 6"/></svg>',
  reload: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/></svg>',
  use: '<svg viewBox="0 0 24 24"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11"/><path d="M12 10V4.5a1.5 1.5 0 0 1 3 0V11"/><path d="M15 10.5V6.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7l-2.6-4a1.5 1.5 0 0 1 2.5-1.6L9 14"/></svg>',
  crouch: '<svg viewBox="0 0 24 24"><path d="M12 5v10M6 11l6 6 6-6"/><path d="M5 20h14"/></svg>',
  scope: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 4v16M4 12h16"/></svg>',
  emote: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 14.5c1 1.5 2.4 2.2 4 2.2s3-.7 4-2.2"/><path d="M9 9.5h.01M15 9.5h.01"/></svg>',
  drop: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M9 5v14M15 5v14"/></svg>',
  shop: '<svg viewBox="0 0 24 24"><path d="M3 4h2l2.4 11h10.2L20 8H6.2"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/></svg>',
  // Deathmatch's grappling hook (DeathmatchHook.js).
  // The Scout Drone (ScoutDrone.js): a little quad drone.
  drone: '<svg viewBox="0 0 24 24"><rect x="9" y="10" width="6" height="4" rx="1"/><path d="M9 11L6 8M15 11l3-3M9 13l-3 3M15 13l3 3"/><path d="M3 7h6M15 7h6M3 17h6M15 17h6"/></svg>',
  // The Blackout Night flashlight (Blackout.js).
  // Class Power (CoopClasses.js) / the Zombie Boss's roar (ZombieBoss.js): a star burst.
  power: '<svg viewBox="0 0 24 24"><path d="M12 3l2.2 5.6L20 9l-4.5 3.8L17 19l-5-3.2L7 19l1.5-6.2L4 9l5.8-.4z"/></svg>',
  // The story's Gem Blast (GemPowers.js): a gem.
  blast: '<svg viewBox="0 0 24 24"><path d="M12 3l7 7-7 11L5 10z"/><path d="M5 10h14M12 3l-3 7 3 11 3-11z"/></svg>',
  // ...and its Freeze: a snowflake.
  rock: '<svg viewBox="0 0 24 24"><path d="M4 14l3-8 7-2 6 6-2 8-8 2z"/><path d="M7 6l5 5 8-1M12 11l-2 9M12 11l-8 3"/></svg>',
  freeze: '<svg viewBox="0 0 24 24"><path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17"/><path d="M9 4l3 3 3-3M9 20l3-3 3 3"/></svg>',
  // Dodge (DodgeShove.js): two arrows aside.
  dodge: '<svg viewBox="0 0 24 24"><path d="M11 6l-6 6 6 6M19 6l-6 6 6 6"/></svg>',
  torch: '<svg viewBox="0 0 24 24"><path d="M8 3h8l-1 6H9z"/><path d="M9 9h6v12H9z"/><path d="M12 13v3"/></svg>',
  hook: '<svg viewBox="0 0 24 24"><path d="M12 3v10a4 4 0 1 1-4-4"/><path d="M9 3h6"/></svg>',
  // Team Deathmatch's ping marker (DeathmatchPing.js): a map pin.
  ping: '<svg viewBox="0 0 24 24"><path d="M12 21s-6-6.2-6-11a6 6 0 0 1 12 0c0 4.8-6 11-6 11z"/><circle cx="12" cy="10" r="2"/></svg>',
  spray: '<svg viewBox="0 0 24 24"><rect x="7" y="9" width="8" height="12" rx="1.5"/><path d="M9 9V6h4v3"/><path d="M16 5h.01M19 4h.01M18 7h.01M21 6h.01"/></svg>',
}

export function isTouchDevice() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none) and (pointer: coarse)').matches
}

export class BuildTouch {
  constructor(buildMode) {
    this.bm = buildMode
    this.enabled = isTouchDevice()
    this.shown = false
    this._stick = null // { id, x0, y0, dx, dy }
    this._look = null // { id, x, y }
    this._fireId = null
    this._fireIn = 0
    this._jumpId = null
    this._crouch = false
    this._useId = null
    this._stickRun = false
    this._lastStickAt = 0
    this._el = null
  }

  _set() {
    return this.bm.game?.settings || {}
  }

  // Joystick: Fixed - where the stick sits (mirrored for left-handed).
  _fixedSpot() {
    const left = !this._set().leftHandedMobile
    const upright = window.innerHeight > window.innerWidth
    const fx = upright ? FIXED_UP_X : FIXED_X
    return { x: left ? fx : window.innerWidth - fx, y: window.innerHeight - (upright ? FIXED_UP_Y : FIXED_Y) }
  }

  // Builds the overlay the first time it's needed.
  _ensureDom() {
    if (this._el) return
    const el = document.createElement('div')
    el.id = 'touch-play'
    el.innerHTML = `
      <div class="tp-look"></div>
      <div class="tp-stick"><div class="tp-stick-knob"></div></div>
      <button type="button" class="tp-btn tp-pause" data-tp="pause" aria-label="Pause">${ICONS.pause}</button>
      <button type="button" class="tp-btn tp-emote" data-tp="emote" aria-label="Emote">${ICONS.emote}</button>
      <button type="button" class="tp-btn tp-pingwheel" data-tp="pingwheel" aria-label="Ping">${ICONS.ping}</button>
      <button type="button" class="tp-btn tp-chat" data-tp="chat" aria-label="Chat">${CHAT_ICON}</button>
      <button type="button" class="tp-btn tp-spray" data-tp="spray" aria-label="Spray">${ICONS.spray}</button>
      <button type="button" class="tp-btn tp-shop" data-tp="shop" aria-label="Shop">${ICONS.shop}</button>
      <button type="button" class="tp-btn tp-fire" data-tp="fire" aria-label="Fire">${ICONS.fire}</button>
      <button type="button" class="tp-btn tp-jump" data-tp="jump" aria-label="Jump">${ICONS.jump}</button>
      <button type="button" class="tp-btn tp-reload" data-tp="reload" aria-label="Reload">${ICONS.reload}</button>
      <button type="button" class="tp-btn tp-use" data-tp="use" aria-label="Use">${ICONS.use}</button>
      <button type="button" class="tp-btn tp-crouch" data-tp="crouch" aria-label="Crouch">${ICONS.crouch}</button>
      <button type="button" class="tp-btn tp-dodge" data-tp="dodge" aria-label="Dodge">${ICONS.dodge}</button>
      <button type="button" class="tp-btn tp-bag" data-tp="bag" aria-label="Inventory">${ICONS.bag}</button>
      <button type="button" class="tp-btn tp-drop" data-tp="drop" aria-label="Drop">${ICONS.drop}</button>
      <button type="button" class="tp-btn tp-scope" data-tp="scope" aria-label="Scope">${ICONS.scope}</button>
      <button type="button" class="tp-btn tp-hook" data-tp="hook" aria-label="Grappling Hook">${ICONS.hook}</button>
      <button type="button" class="tp-btn tp-ping" data-tp="ping" aria-label="Ping">${ICONS.ping}</button>
      <button type="button" class="tp-btn tp-drone" data-tp="drone" aria-label="Scout Drone">${ICONS.drone}</button>
      <button type="button" class="tp-btn tp-torch" data-tp="torch" aria-label="Flashlight">${ICONS.torch}</button>
      <button type="button" class="tp-btn tp-power" data-tp="power" aria-label="Class Power">${ICONS.power}</button>
      <button type="button" class="tp-btn tp-blast" data-tp="blast" aria-label="Gem Blast">${ICONS.blast}</button>
      <button type="button" class="tp-btn tp-freeze" data-tp="freeze" aria-label="Freeze">${ICONS.freeze}</button>`
    document.body.appendChild(el)
    this._el = el
    this._stickEl = el.querySelector('.tp-stick')
    this._knobEl = el.querySelector('.tp-stick-knob')
    this._crouchEl = el.querySelector('.tp-crouch')
    this._scopeEl = el.querySelector('.tp-scope')
    this._dodgeEl = el.querySelector('.tp-dodge')
    this._hookEl = el.querySelector('.tp-hook')
    this._pingEl = el.querySelector('.tp-ping')
    this._pingWheelEl = el.querySelector('.tp-pingwheel')
    this._droneEl = el.querySelector('.tp-drone')
    this._torchEl = el.querySelector('.tp-torch')
    this._powerEl = el.querySelector('.tp-power')
    this._blastEl = el.querySelector('.tp-blast')
    this._freezeEl = el.querySelector('.tp-freeze')
    const opts = { passive: false }
    el.addEventListener('touchstart', (e) => this._onStart(e), opts)
    el.addEventListener('touchmove', (e) => this._onMove(e), opts)
    el.addEventListener('touchend', (e) => this._onEnd(e), opts)
    el.addEventListener('touchcancel', (e) => this._onEnd(e), opts)
    // Long-press menus and double-tap zoom have no place over a game.
    el.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  _onStart(e) {
    e.preventDefault()
    const set = this._set()
    // iPhones only allow the gyro after a tap.
    if (set.gyroAim) ensureGyro(true)
    for (const tch of e.changedTouches) {
      const btn = tch.target.closest?.('[data-tp]')
      if (btn) {
        this._press(btn.dataset.tp, tch.identifier, btn)
        continue
      }
      // Left 45% of the screen moves; the rest looks (the other way round
      // with Left-Handed Layout). Joystick: Fixed only takes a thumb on
      // the stick.
      const lefty = !!set.leftHandedMobile
      const fixed = set.joystickMode === 'fixed'
      const spot = fixed ? this._fixedSpot() : null
      const onSide = lefty ? tch.clientX > window.innerWidth * 0.55 : tch.clientX < window.innerWidth * 0.45
      const wantsStick = fixed ? Math.hypot(tch.clientX - spot.x, tch.clientY - spot.y) < FIXED_GRAB : onSide
      if (!this._stick && wantsStick) {
        const x0 = fixed ? spot.x : tch.clientX
        const y0 = fixed ? spot.y : tch.clientY
        this._stick = { id: tch.identifier, x0, y0, dx: 0, dy: 0 }
        if (fixed) {
          this._stick.dx = tch.clientX - x0
          this._stick.dy = tch.clientY - y0
        }
        this._stickEl.style.left = `${x0}px`
        this._stickEl.style.top = `${y0}px`
        this._stickEl.classList.add('on')
        this._knobEl.style.transform = 'translate(-50%, -50%)'
        // Double-Tap to Sprint: a second stick touch soon after the first
        // runs until the thumb lifts.
        const now = performance.now()
        this._stickRun = !!set.doubleTapSprint && now - this._lastStickAt < DOUBLE_TAP_MS
        this._lastStickAt = now
      } else if (!this._look) {
        this._look = { id: tch.identifier, x: tch.clientX, y: tch.clientY }
      }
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
        this._stick.dx = dx
        this._stick.dy = dy
        this._knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`
      } else if (this._look?.id === tch.identifier) {
        this._lookBy(tch.clientX - this._look.x, tch.clientY - this._look.y)
        this._look.x = tch.clientX
        this._look.y = tch.clientY
      }
    }
  }

  _onEnd(e) {
    e.preventDefault()
    for (const tch of e.changedTouches) {
      const id = tch.identifier
      if (this._stick?.id === id) {
        this._stick = null
        this._stickRun = false
        if (this._set().joystickMode !== 'fixed') this._stickEl.classList.remove('on')
        this._knobEl.style.transform = 'translate(-50%, -50%)'
      }
      if (this._useId === id) {
        this._useId = null
        endUse(this.bm)
      }
      if (this._look?.id === id) this._look = null
      if (this._fireId === id) {
        this._fireId = null
        this.bm._ringSpreadTouch = false
      }
      if (this._pullId === id) {
        this._pullId = null
        this.bm._ringPull = false
      }
      if (this._jumpId === id) {
        this._jumpId = null
        this.bm._keys.delete(getKeyFor('jump'))
      }
      this._el.querySelector(`.down[data-tp-id="${id}"]`)?.classList.remove('down')
    }
  }

  _press(action, id, btn) {
    btn.classList.add('down')
    btn.dataset.tpId = id
    const bm = this.bm
    if (action === 'fire' && bm.survival?.holding?.kind === 'block') {
      // Holding a block: the fire button places it.
      bm.survival.placeHeldBlock()
    } else if (action === 'fire') {
      // Spin ring games: held, the ring spreads out (SpinRing.js).
      if (bm.survival?.ring) bm._ringSpreadTouch = true
      this._fireId = id
      this._fireIn = FIRE_REPEAT_S
      bm.tryMode.fire()
    } else if (action === 'jump') {
      this._jumpId = id
      bm._keys.add(getKeyFor('jump'))
    } else if (action === 'reload' && bm.survival?.ring) {
      // Spin ring games: held, the ring pulls in tight (SpinRing.js).
      this._pullId = id
      bm._ringPull = true
    } else if (action === 'reload') {
      if (bm.survival.active) bm.survival.reload()
    } else if (action === 'use') {
      // Hold to Interact may want the button held (ControlSettings.js).
      this._useId = id
      startUse(bm)
    } else if (action === 'emote') {
      // The Emote key (Z) for phones: the emote wheel, tap one (Emotes.js).
      if (bm.survival.active) bm.survival.emotes?.toggleBar()
    } else if (action === 'pingwheel') {
      // The Ping key (H) for phones: the ping wheel, tap one (Pings.js).
      if (bm.survival.active) bm.survival.pings?.toggleWheel()
    } else if (action === 'chat') {
      // Enter for phones: the chat box comes up on top (ChatEverywhere.js).
      toggleChatPop()
    } else if (action === 'shop') {
      // The Shop key (B) for phones (PlayShop.js).
      if (bm.survival.active) bm.survival.shop?.toggle()
    } else if (action === 'spray') {
      // The Spray key (Y) for phones: your picture on the block ahead (Sprays.js).
      if (bm.survival.active) bm.survival.sprays?.spray()
    } else if (action === 'drop') {
      // The Drop key (Q) for phones: one of the held item.
      if (bm.survival.active) bm.survival.inv?.drop()
    } else if (action === 'bag') {
      // The game's inventory (PlayInventory.js) - phones have no Tab key.
      this._release()
      bm.togglePicker()
    } else if (action === 'crouch') {
      this._crouch = !this._crouch
      this._crouchEl.classList.toggle('on', this._crouch)
      // Crouch: Toggle reads key presses, so the button sets it directly.
      if (bm.game?.settings?.crouchMode === 'toggle') bm.tryMode._crouchToggled = this._crouch
      else if (this._crouch) bm._keys.add(getKeyFor('crouch'))
      else bm._keys.delete(getKeyFor('crouch'))
    } else if (action === 'scope') {
      // Phones have no right-click: a tap looks through the scope, another
      // tap lowers it (only shown with a scoped gun in hand).
      bm.tryMode.setAim(!bm.tryMode.aiming)
      this._scopeEl.classList.toggle('on', bm.tryMode.aiming)
    } else if (action === 'hook') {
      // The grappling hook key (G) for phones: only shown in a Deathmatch.
      bm.survival?.party?.ext?.hook?.fire()
    } else if (action === 'dodge') {
      // Dodge the way the stick points, or back (DodgeShove.js).
      if (bm.survival.active) bm.survival.dodge?.go()
    } else if (action === 'torch') {
      // The flashlight key (F) for phones (Blackout.js).
      bm.survival?.blackout?.toggle()
    } else if (action === 'power') {
      // The Class Power key (`) for phones: a class's power, or the Zombie Boss's roar.
      const sv = bm.survival
      if (sv?.horde) sv.horde.howl()
      else if (!sv?.zboss?.power()) sv?.coop?.use()
    } else if (action === 'blast') {
      // The Gem Blast key (G) for phones: only shown once you have the red gem.
      bm.survival?.goldFog?.blast()
    } else if (action === 'freeze') {
      // Freeze (F) for phones: only shown once you have the white gem.
      bm.survival?.goldFog?.freeze()
    } else if (action === 'drone') {
      // The Scout Drone key (L) for phones (ScoutDrone.js).
      bm.survival?.drone?.toggle()
    } else if (action === 'ping') {
      // The ping key (H) for phones: only shown in Team Deathmatch.
      bm.survival?.party?.ext?.ping?.fire()
    } else if (action === 'pause') {
      this._release()
      bm.toggleMenu()
    }
  }

  _lookBy(dx, dy) {
    const bm = this.bm
    const s = bm.game?.settings
    // Aim Assist (AimAssist.js): looking counts as "doing something", and
    // the turn slows a little right over a zombie.
    bm._assistLookAt = performance.now()
    const sens = LOOK_PER_PX * ((s?.sensitivity ?? 100) / 100) * bm.tryMode.aimLookScale() * (bm._assistFriction ?? 1)
    bm._yaw -= dx * sens
    bm._pitch -= dy * sens * (s?.invertY ? -1 : 1)
    bm._pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, bm._pitch))
  }

  // Lets go of everything (pause, a panel opening, leaving the map).
  _release() {
    this._stick = null
    this._look = null
    this._fireId = null
    this._pullId = null
    this.bm._ringPull = false
    this.bm._ringSpreadTouch = false
    this._jumpId = null
    this._stickRun = false
    if (this._useId !== null) endUse(this.bm)
    this._useId = null
    this.bm._keys.delete(getKeyFor('jump'))
    this.bm._touchMove = null
    if (this._el) {
      this._stickEl.classList.remove('on')
      for (const b of this._el.querySelectorAll('.down')) b.classList.remove('down')
    }
  }

  // Every frame (BuildMode.update): show or hide, move, keep firing.
  // Let go of the crouch button (Limbo's wobble, the buttons hiding).
  stand() {
    const bm = this.bm
    this._crouch = false
    bm._keys.delete(getKeyFor('crouch'))
    bm.tryMode._crouchToggled = false
    this._crouchEl?.classList.remove('on')
  }

  update(dt) {
    if (!this.enabled) return
    const bm = this.bm
    const inMap = bm.active && bm.tryMode.active
    // The phone layout (no hotbar/chat, small minimap) stays while you're
    // in the map; the buttons hide under the pause menu, a panel or the
    // game-over screen.
    if (inMap !== this._inMap) {
      this._inMap = inMap
      document.body.classList.toggle('touch-play-on', inMap)
    }
    const want = inMap && !bm.menuOpen && !bm.pickerOpen && !bm.survival.shop?.panelOpen && !bm.survival.ringEditor?.isOpen && !bm.survival.waitRoom?.on && (!bm.survival.dead || !!bm.survival.ghosts?.on)
    if (want !== this.shown) {
      this.shown = want
      if (want) this._ensureDom()
      else this._release()
      if (this._el) this._el.style.display = want ? 'block' : 'none'
      if (!want && this._crouch) this.stand()
    }
    if (!want) return
    const set = this._set()
    // Left-Handed Layout mirrors the buttons (CSS: body.tp-lefty).
    document.body.classList.toggle('tp-lefty', !!set.leftHandedMobile)
    // Joystick: Fixed - always showing at its spot.
    const fixed = set.joystickMode === 'fixed'
    if (fixed && !this._stick) {
      const spot = this._fixedSpot()
      this._stickEl.style.left = `${spot.x}px`
      this._stickEl.style.top = `${spot.y}px`
      this._stickEl.classList.add('on')
    } else if (!fixed && !this._stick) this._stickEl.classList.remove('on')
    gyroLook(bm, dt)
    // Spin ring games: Fire turns into Spread and Reload into Pull In.
    const ring = !!bm.survival?.ring
    if (ring !== this._ringShown) {
      this._ringShown = ring
      const fire = this._el.querySelector('.tp-fire')
      const reload = this._el.querySelector('.tp-reload')
      fire.innerHTML = ring ? ICONS.spread : ICONS.fire
      reload.innerHTML = ring ? ICONS.pull : ICONS.reload
      fire.setAttribute('aria-label', ring ? t('ringSpreadBtn') : 'Fire')
      reload.setAttribute('aria-label', ring ? t('ringPullBtn') : 'Reload')
      fire.classList.toggle('tp-ring', ring)
      reload.classList.toggle('tp-ring', ring)
    }
    // Nothing to reload (a knife, a rod, empty hands): no Reload button.
    const noReload = !ring && !!bm.survival?.active && !Number.isFinite(bm.survival.weapon?.mag)
    if (noReload !== this._noReload) {
      this._noReload = noReload
      this._el.querySelector('.tp-reload').style.display = noReload ? 'none' : ''
    }
    // The scope button: only with a scoped gun (the AWP) in hand.
    const scoped = bm.tryMode.hasScope()
    if (scoped !== this._scopeShown) {
      this._scopeShown = scoped
      this._scopeEl.style.display = scoped ? 'flex' : 'none'
      if (!scoped && bm.tryMode.aiming) bm.tryMode.setAim(false)
    }
    if (!bm.tryMode.aiming) this._scopeEl.classList.remove('on')
    // The hook button: only where the grappling hook works (Deathmatch).
    const hook = !!bm.survival?.party?.ext?.hook?.on && bm.survival.party.phase === 'play'
    if (hook !== this._hookShown) {
      this._hookShown = hook
      this._hookEl.style.display = hook ? 'flex' : 'none'
    }
    // The Scout Drone button: in a game, not where the drone can't go
    // (party modes, Couch Co-op); lit while it's up, its charge as
    // a ring while it charges.
    const sv = bm.survival
    const drone = !!sv?.active && !!sv.drone && !sv.party && !sv.couch?.joined && !bm.spectate?.active
    if (drone !== this._droneShown) {
      this._droneShown = drone
      this._droneEl.style.display = drone ? 'flex' : 'none'
    }
    if (drone) {
      this._droneEl.classList.toggle('on', sv.drone.active)
      const charging = !sv.drone.active && sv.drone.battery < 1
      this._droneEl.classList.toggle('cooling', charging)
      if (charging) this._droneEl.style.setProperty('--p', sv.drone.battery.toFixed(2))
    }
    // The Dodge button: where dodging works; a ring fills while it rests.
    const dodge = !!sv?.dodge?.here() && !sv.dead && !bm.spectate?.active
    if (dodge !== this._dodgeShown) {
      this._dodgeShown = dodge
      this._dodgeEl.style.display = dodge ? 'flex' : 'none'
    }
    if (dodge) {
      this._dodgeEl.classList.toggle('cooling', sv.dodge.cd > 0)
      if (sv.dodge.cd > 0) this._dodgeEl.style.setProperty('--p', (1 - sv.dodge.cd / DODGE_CD).toFixed(2))
    }
    // The Class Power button: with a class that has a power, or as the
    // Zombie Boss; a ring fills while it cools down.
    const zb = sv?.zboss
    const power = !!sv?.active && !sv.dead && ((!!sv.coop?.on && !sv.couch?.joined) || !!zb?.meBoss || !!sv.horde)
    if (power !== this._powerShown) {
      this._powerShown = power
      this._powerEl.style.display = power ? 'flex' : 'none'
    }
    if (power) {
      const left = sv.horde ? sv.horde.howlShare() : zb?.meBoss ? zb.roarCoolShare() : sv.coop.cool / (sv.coop.coolMax() || 1)
      this._powerEl.classList.toggle('cooling', left > 0)
      if (left > 0) this._powerEl.style.setProperty('--p', (1 - left).toFixed(2))
    }
    // The Gem Blast button: with the story's red gem; a ring fills.
    const gems = sv?.active && !sv.dead ? sv.goldFog?.line?.gems : null
    // (A rock with the gold gloves on, GoldGloves.js.)
    const gloves = gems && sv.goldFog.line.gloves?.on ? sv.goldFog.line.gloves : null
    const blast = !!gems?.red || !!gloves
    if (!!gloves !== !!this._rockShown) {
      this._rockShown = !!gloves
      this._blastEl.innerHTML = gloves ? ICONS.rock : ICONS.blast
      this._blastEl.setAttribute('aria-label', gloves ? 'Rock' : 'Gem Blast')
    }
    if (blast !== this._blastShown) {
      this._blastShown = blast
      this._blastEl.style.display = blast ? 'flex' : 'none'
    }
    if (blast) {
      const full = gloves ? gloves.charge : gems.blastCharge
      this._blastEl.classList.toggle('cooling', full < 1)
      if (full < 1) this._blastEl.style.setProperty('--p', full.toFixed(2))
    }
    const ice = !!gems?.white
    if (ice !== this._freezeShown) {
      this._freezeShown = ice
      this._freezeEl.style.display = ice ? 'flex' : 'none'
    }
    if (ice) {
      this._freezeEl.classList.toggle('cooling', gems.iceCharge < 1)
      if (gems.iceCharge < 1) this._freezeEl.style.setProperty('--p', gems.iceCharge.toFixed(2))
    }
    // The flashlight button: only in a Blackout Night (Spectate too); lit
    // while on, the battery as a ring while off.
    const bo = sv?.blackout
    const torch = !!sv?.active && !!bo?.on
    if (torch !== this._torchShown) {
      this._torchShown = torch
      this._torchEl.style.display = torch ? 'flex' : 'none'
    }
    if (torch) {
      this._torchEl.classList.toggle('on', bo.torch)
      const charging = !bo.torch && bo.battery < 1
      this._torchEl.classList.toggle('cooling', charging)
      if (charging) this._torchEl.style.setProperty('--p', bo.battery.toFixed(2))
    }
    // The ping button: only in Team Deathmatch.
    const ping = !!bm.survival?.party?.ext?.ping?.on
    if (ping !== this._pingShown) {
      this._pingShown = ping
      this._pingEl.style.display = ping ? 'flex' : 'none'
    }
    // The ping wheel button (Pings.js): everywhere except a Deathmatch,
    // which has its own ping above.
    const wheel = !bm.survival?.party?.ext?.ping
    if (wheel !== this._wheelShown) {
      this._wheelShown = wheel
      this._pingWheelEl.style.display = wheel ? 'flex' : 'none'
    }
    // The stick: strafe/forward amounts (-1..1), read by BuildTryMode.
    const st = this._stick
    if (st && (st.dx || st.dy)) {
      const r = Math.hypot(st.dx, st.dy) / STICK_RADIUS
      bm._touchMove = { x: st.dx / STICK_RADIUS, y: -st.dy / STICK_RADIUS, run: r >= RUN_AT || this._stickRun }
    } else {
      bm._touchMove = null
    }
    if (this._fireId !== null) {
      this._fireIn -= dt
      if (this._fireIn <= 0) {
        this._fireIn += FIRE_REPEAT_S
        bm.tryMode.fire()
      }
    }
  }
}
