// The Minigames tab's 3D stage (2026-12-11, Gaymi: "move the mini games
// out of the zombie game into a new Minigames section, and make everything
// 3D like 3D chess"). One full-screen view over the homepage with its own
// small renderer, made when a minigame opens and fully disposed (WebGL
// context released) when it closes - same idea as InspectViewer.js.
//
// A minigame is an object (MiniBoards.js has the board games):
//   title          - the bar's title
//   build(stage)   - add meshes to stage.root; stage.pickable(mesh, data)
//                    makes a mesh tappable
//   pick(data)     - a tap on a pickable mesh (data = what it was given)
//   hover(data)    - the mouse is over one (null = over nothing)
//   update(dt)     - every frame
//   view           - the starting camera: { yaw, pitch, dist, y, fitMax }; walk-in
//                    games (MiniBoards.js) add noTable (no round table)
//                    and shadow (half-size of the sun's shadow box)
//   focus()        - (optional) the point the camera turns around, every
//                    frame (walk-in games: your character). Default 0, y, 0
//   steer(x, y, phase, id) - (optional, the arcade games) the pointer at screen
//                    point x, y: phase 'down' | 'move' | 'up' | 'cancel' |
//                    'hover' (a mouse with no button down); id = which
//                    finger. Return true
//                    from 'down' to keep that press (it then never turns
//                    the view); false lets it turn the view as usual.
//   key(e, down)   - (optional) a key went down / up; return true if the
//                    game used it (then nothing else on the page sees it)
//   help           - (optional) the small line at the bottom, instead of
//                    "drag to turn"
//   waitStart      - (optional) a game with a clock from the first second
//                    (Juggling, Air Hockey...) stands still behind a "Tap to
//                    start" button until you press it, tap the view, press
//                    Space / Enter or use a bar button (2026-12-28). A bar
//                    button with `pick: true` (choose who you play) doesn't start it.
// The game sets the line under the bar with stage.note(text) and its
// buttons with stage.buttons([{ label, act }]).
//
// Drag to turn the view (one finger on a phone), scroll or pinch to zoom,
// tap a piece. Escape or the X closes it.
//
// First person (2026-12-12, Gaymi: "make everything first person"):
// view.fp = { eye: [x, y, z], at: [x, y, z], fov, turn } puts the camera
// in your own eyes at `eye`, looking at `at`; drag turns your head a
// little (up to `turn` radians, default 0.5), scroll / pinch zooms by
// narrowing the view. fp.free (the walk-in board games, 2026-12-12): drag
// looks all the way round (up / down kept under ~70 degrees), and
// game.eye() -> { x, y, z } moves your eyes every frame as you walk;
// stage.lookYaw() says which way you look (0 = +z). game.head() ->
// { yaw, pitch } (2026-12-12, first person batch 11) turns your head on
// top of fp.at and your own drag: looking up at a flying doll, turning
// round at the top of the hopscotch board. Your two arms show at the bottom (MiniHands.js,
// your skin): the game moves them through stage.hands. Lights are made once, with the
// scene, and never added or removed after.
import * as THREE from 'three'
import { t } from './i18n.js'
import { makeHands } from './MiniHands.js'
import { DEFAULT_SKIN_DATA_URL } from './MenuAvatar3D.js'
import { chatButton } from './ChatEverywhere.js'

const FOOT_GAP = 10 // the lines at the bottom sit this far off the edge (15-minigames.css)
const TAP_PX = 7 // a press that moves less than this is a tap, not a drag
const PITCH_MIN = 0.12
const PITCH_MAX = 1.45
const ZOOM_MIN = 0.55 // x the game's starting distance
const ZOOM_MAX = 1.8
const FREE_PITCH = 1.2 // fp.free: how far up / down you can look

let _open = null

export function miniStageOpen() {
  return _open
}

// gfx: the player's settings (graphicsLevel, performanceMode, shadowQuality):
// low graphics = plain sharpness and simpler shadows, so slow phones and
// computers stay smooth (2026-12-12).
export function openMiniStage(game, { onClose = null, gfx = null } = {}) {
  _open?.close()
  _open = new MiniStage(game, onClose, gfx)
  return _open
}

class MiniStage {
  constructor(game, onClose, gfx) {
    this.game = game
    this._onCloseCb = onClose
    this._picks = []
    this._ptrs = new Map()
    this._pinch0 = 0
    const v = game.view || {}
    this.yaw = v.yaw ?? 0
    this.pitch = v.pitch ?? 0.9
    this.dist0 = v.dist ?? 9
    this.dist = this.dist0
    this._distT = this.dist0 // zoom glides to this
    this._f = null // where the camera looks, gliding after game.focus()
    this.lookY = v.y ?? 0
    // First person: yaw / pitch are how far your head is turned from
    // looking at fp.at; zoom narrows the view (1 = fp.fov).
    this.fp = v.fp || null
    if (this.fp) {
      const [ex, ey, ez] = this.fp.eye
      const [ax, ay, az] = this.fp.at
      this._eye = new THREE.Vector3(ex, ey, ez)
      this._yaw0 = Math.atan2(ax - ex, az - ez)
      this._pitch0 = Math.atan2(ay - ey, Math.hypot(ax - ex, az - ez))
      this.yaw = this.pitch = 0
      this.dist0 = this.dist = this._distT = 1
    }

    // The page: bar (title, buttons, X), the 3D view, the note line.
    const el = document.createElement('div')
    el.id = 'mini-stage'
    el.innerHTML = `
      <div class="mini-bar">
        <b class="mini-title"></b>
        <div class="mini-btns"></div>
        <button type="button" class="mini-x">✕</button>
      </div>
      <canvas class="mini-canvas"></canvas>
      <div class="mini-foot">
        <p class="mini-note" aria-live="polite"></p>
        <p class="mini-help"></p>
      </div>`
    el.querySelector('.mini-title').textContent = game.title
    el.querySelector('.mini-help').textContent = game.help || t('mgViewHelp')
    const x = el.querySelector('.mini-x')
    x.setAttribute('aria-label', t('mgBack'))
    x.title = t('mgBack')
    x.addEventListener('click', () => this.close())
    x.before(chatButton('mini-chat'))
    document.body.appendChild(el)
    this.el = el
    this.canvas = el.querySelector('.mini-canvas')
    this._noteEl = el.querySelector('.mini-note')
    this._btnsEl = el.querySelector('.mini-btns')
    this._barEl = el.querySelector('.mini-bar')
    this._footEl = el.querySelector('.mini-foot')
    this._foot = 0 // the tallest the lines at the bottom have been
    this.begun = !game.waitStart
    if (!this.begun) {
      const go = document.createElement('button')
      go.type = 'button'
      go.className = 'mini-start'
      go.textContent = t('mgStart')
      go.addEventListener('click', () => this.begin())
      el.appendChild(go)
      this._goEl = go
    }

    // The 3D side.
    this.low = lowGraphics(gfx)
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.low ? 1 : 2))
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = this.low ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap
    this.scene = new THREE.Scene()
    this.scene.add(new THREE.HemisphereLight(0xfff6e6, 0x404858, 1.6))
    const sun = new THREE.DirectionalLight(0xffffff, 2.2)
    sun.position.set(4, 10, 6)
    sun.castShadow = true
    const sh = v.shadow ?? 8
    sun.position.multiplyScalar(Math.max(1, sh / 8))
    const ms = sh > 8 && !this.low ? 2048 : 1024
    sun.shadow.mapSize.set(ms, ms)
    const sc = sun.shadow.camera
    sc.left = sc.bottom = -sh
    sc.right = sc.top = sh
    sc.near = 1
    sc.far = 30 * Math.max(1, sh / 8)
    sun.shadow.bias = -0.0005
    this.scene.add(sun)
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200)
    this.hands = null
    if (this.fp) {
      this.hands = makeHands(gfx?.customSkinDataUrl || DEFAULT_SKIN_DATA_URL)
      this.renderer.autoClear = false
    }
    this.root = new THREE.Group()
    this.scene.add(this.root)
    this._ray = new THREE.Raycaster()
    this._ndc = new THREE.Vector2()

    // A round wooden table under every game, on a dark floor.
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a4f2c, roughness: 0.8 })
    const top = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 0.4, 48), wood)
    top.position.y = -0.2 - (v.tableDrop ?? 0)
    top.receiveShadow = true
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.4, 6, 20), wood)
    leg.position.y = top.position.y - 3.2
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 48), new THREE.MeshStandardMaterial({ color: 0x24262c, roughness: 1 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = top.position.y - 6.2
    floor.receiveShadow = true
    this.scene.add(top, leg, floor)
    this._table = [top, leg, floor]
    if (v.noTable) for (const m of this._table) m.visible = false

    this._bindInput()
    this._onResize = () => {
      this._foot = 0
      this._resize()
    }
    window.addEventListener('resize', this._onResize)
    // The bar or the lines at the bottom grew: the view makes room again.
    this._sizeWatch = window.ResizeObserver ? new ResizeObserver(() => this.el && this._resize()) : null
    this._sizeWatch?.observe(this._barEl)
    this._sizeWatch?.observe(this._footEl)
    this._onKey = (e) => {
      const down = e.type === 'keydown'
      if (e.key === 'Escape') {
        if (!down) return
        e.preventDefault()
        e.stopImmediatePropagation()
        this.close()
        return
      }
      if (!this.begun) {
        if (!down || (e.key !== ' ' && e.key !== 'Enter')) return
        e.preventDefault()
        e.stopImmediatePropagation()
        if (!e.repeat) this.begin()
        return
      }
      if (!this.game.key?.(e, down)) return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    window.addEventListener('keydown', this._onKey, true)
    window.addEventListener('keyup', this._onKey, true)
    this._resize()
    game.build(this)
    // Warm up: get every shape and colour ready on the graphics card now,
    // while the view is still hidden, so the first moves don't stutter.
    // The view fades in once it has drawn a couple of frames.
    this.warm()
    this._last = performance.now()
    let frames = 0
    const loop = (now) => {
      if (!this.el) return
      // (The first frame's time can be a hair before _last: never a negative step.)
      const dt = Math.max(0, Math.min(0.05, (now - this._last) / 1000))
      this._last = now
      this.game.update?.(this.begun ? dt : 0)
      this._render(dt)
      if (++frames === 2) this.canvas.classList.add('ready')
      this._raf = requestAnimationFrame(loop)
    }
    this._raf = requestAnimationFrame(loop)
  }

  // The "Tap to start" button was pressed (game.waitStart).
  begin() {
    if (this.begun) return
    this.begun = true
    this._goEl?.remove()
    this._goEl = null
  }

  // Get the scene's shapes and colours ready on the graphics card (again
  // after a game adds something new, like a character whose skin loaded).
  warm() {
    try {
      this._render()
      this.renderer.compile(this.scene, this.camera)
    } catch { /* nothing to warm */ }
  }

  // First person: which way you look (around the up axis, 0 = +z).
  lookYaw() {
    return (this._yaw0 || 0) + (this.game.head?.()?.yaw || 0) + this.yaw
  }

  // First person: a spot `dist` in front of your eyes and `up` over the
  // middle of the view (floating words that stay in sight as you look round).
  ahead(dist, up = 0, out = new THREE.Vector3()) {
    return out.set(0, up, -dist).applyMatrix4(this.camera.matrixWorld)
  }

  // First person: look straight ahead again (fp.at), like at the start.
  resetLook() {
    this.yaw = this.pitch = 0
  }

  // A mesh (or group) taps can hit; data goes to game.pick().
  pickable(obj, data) {
    obj.userData.pick = data
    this._picks.push(obj)
    return obj
  }

  // Forget pickables that left the scene (the game rebuilt its pieces).
  unpick(obj) {
    const i = this._picks.indexOf(obj)
    if (i >= 0) this._picks.splice(i, 1)
  }

  // The small line at the bottom (a game that knows it only once built).
  setHelp(text) {
    const el = this.el?.querySelector('.mini-help')
    if (el) el.textContent = text
  }

  note(text) {
    if (this._noteEl && this._noteEl.textContent !== text) this._noteEl.textContent = text
  }

  // [{ label, act, on, hold }] - on = shown as the picked one; hold(down)
  // instead of act = a button you hold down.
  buttons(list) {
    if (!this._btnsEl) return
    this._btnsEl.textContent = ''
    // Two or more get their own row on an upright phone (15-minigames.css).
    this._btnsEl.classList.toggle('many', list.length > 1)
    for (const b of list) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `mini-btn${b.on ? ' on' : ''}`
      btn.textContent = b.label
      if (b.hold) {
        // A hold-down button (Cotton Candy's Spin): down = on, let go = off.
        btn.classList.add('hold')
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault()
          this.begin()
          b.hold(true)
        })
        for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, () => b.hold(false))
      } else btn.addEventListener('click', () => {
        // Before "Tap to start": this press only starts the game, unless it
        // picks who you play.
        if (!this.begun && !b.pick) this.begin()
        else b.act()
      })
      this._btnsEl.appendChild(btn)
    }
  }

  close() {
    if (!this.el) return
    cancelAnimationFrame(this._raf)
    window.removeEventListener('resize', this._onResize)
    this._sizeWatch?.disconnect()
    window.removeEventListener('keydown', this._onKey, true)
    window.removeEventListener('keyup', this._onKey, true)
    this.game.dispose?.()
    this.scene.traverse((o) => {
      o.geometry?.dispose?.()
      const m = o.material
      for (const mm of Array.isArray(m) ? m : m ? [m] : []) {
        mm.map?.dispose?.()
        mm.dispose?.()
      }
    })
    this.hands?.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss?.()
    this.el.remove()
    this.el = null
    if (_open === this) _open = null
    this._onCloseCb?.()
  }

  _resize() {
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    this._foot = Math.max(this._foot, this._footEl.offsetHeight)
    this.el.style.setProperty('--foot', `${this._footEl.offsetHeight}px`)
    // (Only a real change: setSize blanks the picture until the next frame.)
    if (w !== this._w || h !== this._h) this.renderer.setSize(w, h, false)
    this._w = w
    this._h = h
    // Sideways and on a computer the game sits between the bar and the lines
    // at the bottom, so neither covers a score or a timing bar (2026-12-28);
    // the scene still fills the screen behind them. An upright phone has room
    // to spare, and a walk-in game is all around you: those use it all.
    const top = this._barEl.offsetTop + this._barEl.offsetHeight
    const mid = h - top - this._foot - FOOT_GAP
    if (w > h && !this.fp?.free && mid > h * 0.4) this.camera.setViewOffset(w, mid, 0, -top, w, h)
    else {
      this.camera.clearViewOffset()
      this.camera.aspect = w / Math.max(1, h)
    }
    // A tall phone screen: step back so the board still fits across.
    // (view.fitMax: a game wider than its table, like the Spirograph's pickers, steps back further.)
    this._fit = this.camera.aspect < 1 ? Math.min(this.game.view?.fitMax ?? 1.9, 1 / this.camera.aspect) : 1
    this.camera.updateProjectionMatrix()
  }

  // dt = a new frame (the camera glides); none = the same frame again (taps).
  _render(dt = 0) {
    if (this.fp) return this._renderFp(dt)
    // Zoom and the walk-in camera glide instead of jumping (2026-12-12).
    const k = dt > 0 ? 1 - Math.exp(-dt * 9) : 0
    if (dt > 0) this.dist += (this._distT - this.dist) * k
    const d = this.dist * (this._fit || 1)
    const cp = Math.cos(this.pitch)
    const f = this.game.focus?.()
    if (f && !this._f) this._f = { x: f.x, y: f.y, z: f.z }
    else if (f && dt > 0) {
      this._f.x += (f.x - this._f.x) * k
      this._f.y += (f.y - this._f.y) * k
      this._f.z += (f.z - this._f.z) * k
    }
    const g = f ? this._f : null
    const fx = g ? g.x : 0
    const fy = g ? g.y : this.lookY
    const fz = g ? g.z : 0
    this.camera.position.set(fx + Math.sin(this.yaw) * cp * d, fy + Math.sin(this.pitch) * d, fz + Math.cos(this.yaw) * cp * d)
    this.camera.lookAt(fx, fy, fz)
    this.renderer.render(this.scene, this.camera)
  }

  // First person: the camera in your eyes, then your arms on top.
  _renderFp(dt) {
    const k = dt > 0 ? 1 - Math.exp(-dt * 9) : 0
    if (dt > 0) this.dist += (this._distT - this.dist) * k
    const cam = this.camera
    const e = this.game.eye?.()
    if (e) this._eye.set(e.x, e.y, e.z)
    const fov = (this.fp.fov ?? 50) * this.dist
    // A tall phone screen: a wider view so the game still fits across.
    const fit = this._fit || 1
    cam.fov = (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * fit) * 180) / Math.PI
    cam.updateProjectionMatrix()
    const hd = this.game.head?.()
    const yw = this._yaw0 + (hd?.yaw || 0) + this.yaw
    const pt = Math.max(-1.45, Math.min(1.45, this._pitch0 + (hd?.pitch || 0) + this.pitch))
    const cp = Math.cos(pt)
    cam.position.copy(this._eye)
    cam.lookAt(this._eye.x + Math.sin(yw) * cp, this._eye.y + Math.sin(pt), this._eye.z + Math.cos(yw) * cp)
    cam.updateMatrixWorld()
    const r = this.renderer
    r.clear()
    r.render(this.scene, cam)
    if (this.hands) {
      this.hands.update(dt, cam)
      r.clearDepth()
      r.render(this.hands.scene, this.hands.camera)
    }
  }

  // Where the screen point (x, y) meets `plane` (a THREE.Plane in world
  // space). -> a Vector3, or null if the ray misses it.
  onPlane(x, y, plane) {
    const r = this.canvas.getBoundingClientRect()
    if (!r.width || !r.height) return null
    this._render()
    this._ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1)
    this._ray.setFromCamera(this._ndc, this.camera)
    return this._ray.ray.intersectPlane(plane, new THREE.Vector3())
  }

  // What pickable is under the screen point (x, y)? -> its data or null.
  hit(x, y) {
    const r = this.canvas.getBoundingClientRect()
    this._ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1)
    this._ray.setFromCamera(this._ndc, this.camera)
    for (const h of this._ray.intersectObjects(this._picks, true)) {
      let o = h.object
      while (o && o.userData.pick === undefined) o = o.parent
      if (o && o.visible !== false) return o.userData.pick
    }
    return null
  }

  _bindInput() {
    const c = this.canvas
    c.addEventListener('pointerdown', (e) => {
      if (!this.begun) return this.begin()
      c.setPointerCapture?.(e.pointerId)
      const steer = !!this.game.steer?.(e.clientX, e.clientY, 'down', e.pointerId)
      this._ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, steer })
      if (steer) return
      if (this._ptrs.size === 2) {
        const [a, b] = [...this._ptrs.values()]
        this._pinch0 = Math.hypot(a.x - b.x, a.y - b.y)
        this._dist0 = this._distT
      }
    })
    c.addEventListener('pointermove', (e) => {
      const p = this._ptrs.get(e.pointerId)
      if (p?.steer) {
        this.game.steer(e.clientX, e.clientY, 'move', e.pointerId)
        return
      }
      if (!p) {
        if (e.pointerType === 'mouse' && this.game.steer) {
          this.game.steer(e.clientX, e.clientY, 'hover', e.pointerId)
          return
        }
        if (e.pointerType === 'mouse') {
          const d = this.hit(e.clientX, e.clientY)
          c.style.cursor = d !== null ? 'pointer' : 'grab'
          this.game.hover?.(d)
        }
        return
      }
      const dx = e.clientX - p.x
      const dy = e.clientY - p.y
      p.x = e.clientX
      p.y = e.clientY
      if (Math.hypot(p.x - p.x0, p.y - p.y0) > TAP_PX) p.moved = true
      if (this._ptrs.size === 2) {
        const [a, b] = [...this._ptrs.values()]
        if (a.steer || b.steer) return
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        if (this._pinch0 > 0) this._zoomTo(this._dist0 * (this._pinch0 / Math.max(1, d)))
        return
      }
      if (!p.moved) return
      c.style.cursor = 'grabbing'
      if (this.fp) {
        // Turn your head a little (drag right = look right).
        if (this.fp.free) {
          // Walk-in: look all the way round, up / down to about 70 degrees.
          this.yaw -= dx * 0.005
          this.pitch = Math.min(FREE_PITCH - this._pitch0, Math.max(-FREE_PITCH - this._pitch0, this.pitch + dy * 0.004))
          return
        }
        const turn = this.fp.turn ?? 0.5
        this.yaw = Math.min(turn, Math.max(-turn, this.yaw - dx * 0.004))
        this.pitch = Math.min(turn * 0.7, Math.max(-turn * 0.7, this.pitch + dy * 0.004))
        return
      }
      this.yaw -= dx * 0.008
      this.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, this.pitch + dy * 0.006))
    })
    const up = (e) => {
      const p = this._ptrs.get(e.pointerId)
      if (!p) return
      const many = this._ptrs.size > 1
      this._ptrs.delete(e.pointerId)
      if (p.steer) {
        this.game.steer(e.clientX, e.clientY, e.type === 'pointercancel' ? 'cancel' : 'up', e.pointerId)
        return
      }
      c.style.cursor = 'grab'
      if (p.moved || many || e.type === 'pointercancel') return
      const d = this.hit(e.clientX, e.clientY)
      if (d !== null) this.game.pick?.(d)
    }
    c.addEventListener('pointerup', up)
    c.addEventListener('pointercancel', up)
    c.addEventListener('wheel', (e) => {
      e.preventDefault()
      this._zoomTo(this._distT * (e.deltaY > 0 ? 1.1 : 1 / 1.1))
    }, { passive: false })
  }

  _zoomTo(d) {
    const hi = this.fp ? 1.25 : ZOOM_MAX // first person: a view no wider than a bit past normal
    this._distT = Math.min(this.dist0 * hi, Math.max(this.dist0 * ZOOM_MIN, d))
  }
}

// Low graphics in Settings: Potato / Simple, Performance Mode or low shadows.
function lowGraphics(s) {
  if (!s) return false
  return !!s.performanceMode || s.graphicsLevel === 'potato' || s.graphicsLevel === 'simple' || s.shadowQuality === 'low'
}
