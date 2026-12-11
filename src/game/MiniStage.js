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
//   view           - the starting camera: { yaw, pitch, dist, y }
// The game sets the line under the bar with stage.note(text) and its
// buttons with stage.buttons([{ label, act }]).
//
// Drag to turn the view (one finger on a phone), scroll or pinch to zoom,
// tap a piece. Escape or the X closes it. Lights are made once, with the
// scene, and never added or removed after.
import * as THREE from 'three'
import { t } from './i18n.js'

const TAP_PX = 7 // a press that moves less than this is a tap, not a drag
const PITCH_MIN = 0.12
const PITCH_MAX = 1.45
const ZOOM_MIN = 0.55 // x the game's starting distance
const ZOOM_MAX = 1.8

let _open = null

export function miniStageOpen() {
  return _open
}

export function openMiniStage(game, { onClose = null } = {}) {
  _open?.close()
  _open = new MiniStage(game, onClose)
  return _open
}

class MiniStage {
  constructor(game, onClose) {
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
    this.lookY = v.y ?? 0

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
      <p class="mini-note" aria-live="polite"></p>
      <p class="mini-help"></p>`
    el.querySelector('.mini-title').textContent = game.title
    el.querySelector('.mini-help').textContent = t('mgViewHelp')
    const x = el.querySelector('.mini-x')
    x.setAttribute('aria-label', t('mgBack'))
    x.title = t('mgBack')
    x.addEventListener('click', () => this.close())
    document.body.appendChild(el)
    this.el = el
    this.canvas = el.querySelector('.mini-canvas')
    this._noteEl = el.querySelector('.mini-note')
    this._btnsEl = el.querySelector('.mini-btns')

    // The 3D side.
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.scene = new THREE.Scene()
    this.scene.add(new THREE.HemisphereLight(0xfff6e6, 0x404858, 1.6))
    const sun = new THREE.DirectionalLight(0xffffff, 2.2)
    sun.position.set(4, 10, 6)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    const sc = sun.shadow.camera
    sc.left = sc.bottom = -8
    sc.right = sc.top = 8
    sc.near = 1
    sc.far = 30
    sun.shadow.bias = -0.0005
    this.scene.add(sun)
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200)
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

    this._bindInput()
    this._onResize = () => this._resize()
    window.addEventListener('resize', this._onResize)
    this._onKey = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      this.close()
    }
    window.addEventListener('keydown', this._onKey, true)
    this._resize()
    game.build(this)
    this._last = performance.now()
    const loop = (now) => {
      if (!this.el) return
      const dt = Math.min(0.05, (now - this._last) / 1000)
      this._last = now
      this.game.update?.(dt)
      this._render()
      this._raf = requestAnimationFrame(loop)
    }
    this._raf = requestAnimationFrame(loop)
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

  note(text) {
    if (this._noteEl && this._noteEl.textContent !== text) this._noteEl.textContent = text
  }

  // [{ label, act, on }] - on = shown as the picked one.
  buttons(list) {
    if (!this._btnsEl) return
    this._btnsEl.textContent = ''
    for (const b of list) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `mini-btn${b.on ? ' on' : ''}`
      btn.textContent = b.label
      btn.addEventListener('click', () => b.act())
      this._btnsEl.appendChild(btn)
    }
  }

  close() {
    if (!this.el) return
    cancelAnimationFrame(this._raf)
    window.removeEventListener('resize', this._onResize)
    window.removeEventListener('keydown', this._onKey, true)
    this.game.dispose?.()
    this.scene.traverse((o) => {
      o.geometry?.dispose?.()
      const m = o.material
      for (const mm of Array.isArray(m) ? m : m ? [m] : []) mm.dispose?.()
    })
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
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / Math.max(1, h)
    // A tall phone screen: step back so the board still fits across.
    this._fit = this.camera.aspect < 1 ? Math.min(1.9, 1 / this.camera.aspect) : 1
    this.camera.updateProjectionMatrix()
  }

  _render() {
    const d = this.dist * (this._fit || 1)
    const cp = Math.cos(this.pitch)
    this.camera.position.set(Math.sin(this.yaw) * cp * d, this.lookY + Math.sin(this.pitch) * d, Math.cos(this.yaw) * cp * d)
    this.camera.lookAt(0, this.lookY, 0)
    this.renderer.render(this.scene, this.camera)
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
      c.setPointerCapture?.(e.pointerId)
      this._ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false })
      if (this._ptrs.size === 2) {
        const [a, b] = [...this._ptrs.values()]
        this._pinch0 = Math.hypot(a.x - b.x, a.y - b.y)
        this._dist0 = this.dist
      }
    })
    c.addEventListener('pointermove', (e) => {
      const p = this._ptrs.get(e.pointerId)
      if (!p) {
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
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        if (this._pinch0 > 0) this._zoomTo(this._dist0 * (this._pinch0 / Math.max(1, d)))
        return
      }
      if (!p.moved) return
      c.style.cursor = 'grabbing'
      this.yaw -= dx * 0.008
      this.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, this.pitch + dy * 0.006))
    })
    const up = (e) => {
      const p = this._ptrs.get(e.pointerId)
      if (!p) return
      const many = this._ptrs.size > 1
      this._ptrs.delete(e.pointerId)
      c.style.cursor = 'grab'
      if (p.moved || many || e.type === 'pointercancel') return
      const d = this.hit(e.clientX, e.clientY)
      if (d !== null) this.game.pick?.(d)
    }
    c.addEventListener('pointerup', up)
    c.addEventListener('pointercancel', up)
    c.addEventListener('wheel', (e) => {
      e.preventDefault()
      this._zoomTo(this.dist * (e.deltaY > 0 ? 1.1 : 1 / 1.1))
    }, { passive: false })
  }

  _zoomTo(d) {
    this.dist = Math.min(this.dist0 * ZOOM_MAX, Math.max(this.dist0 * ZOOM_MIN, d))
  }
}
