// Origami (2026-12-06, the fourteenth idea list #4: "item - fold paper step
// by step into a crane / frog / boat, set it down"). An inventory item
// (`origami`, PlayInventory ITEMS `fold`): Shop Items sells a pack of
// ORI_PACK sheets for ORI_COST (Player 1's only). Owned by BuildSurvival
// (`s.origami`), stepped from its update(). Each player's own; nothing
// goes online; meshes only, never a light.
//
// - Held + click: a pop-up (CampScreen.js). Pick a model (Crane, Frog,
//   Boat) and a paper colour. Then fold it step by step: each step shows
//   the paper, a dashed fold line and an arrow. Swipe across the paper the
//   way the arrow points (or press that arrow key / W A S D). The wrong
//   way crinkles the paper (a mistake); no mistakes = a perfect fold.
// - Finished: "Set it down" puts the little paper model on the free block
//   in front of you as decoration and uses up one sheet. Up to MAX_PLACED.
//   Kept with the saved run (BuildSurvival.saveRun `origami`, untrusted
//   when read). Walk up to one and press Use to unfold it back into a
//   sheet. Closing before you set it down keeps the sheet.
// - Kept on this device in ORI_KEY ({ folded, perfect }), untrusted when
//   read, written once per finished model. No coins: a sheet comes back
//   when you unfold a model, so paying would be a free coin tap.
// - Not in party modes (their arenas come and go).
// "Just do them in order", so every choice is mine; every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen } from './CampScreen.js'
import { showPill, hidePill } from './PlayPills.js'

export const ORI_KEY = 'gayz-origami-v1'
export const ORI_COST = 8
export const ORI_PACK = 3
export const W = 300
export const H = 300
export const SCALE = 95 // px per paper unit (the paper is -1..1)
export const MIN_SWIPE = 30 // px a swipe has to go
export const FOLD_ANIM = 0.25 // s
export const MAX_PLACED = 12
export const PICK_R = 1.6 // how close to stand to unfold one (blocks)
const MAX_N = 9999999

// The paper's shape at each step (paper units, y up).
const SQ = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
const RECT = [[-1, -0.5], [1, -0.5], [1, 0.5], [-1, 0.5]]
const SMALL = [[-0.55, -0.55], [0.55, -0.55], [0.55, 0.55], [-0.55, 0.55]]
const DIAMOND = [[0, -0.85], [0.85, 0], [0, 0.85], [-0.85, 0]]
const KITE = [[0, -0.95], [0.45, 0.15], [0, 0.95], [-0.45, 0.15]]
const NARROW = [[0, -1], [0.22, 0.3], [0, 1], [-0.22, 0.3]]
const TRI = [[-1, -0.5], [1, -0.5], [0, 0.6]]
const HAT = [[-1, -0.4], [1, -0.4], [0.6, -0.1], [0, 0.7], [-0.6, -0.1]]
const TRAP = [[-0.9, -0.4], [0.9, -0.4], [0.5, 0.4], [-0.5, 0.4]]

// Each model: its steps ({ shape, dir }: fold the paper that way) and the
// finished silhouette (side on, y up; the 3D model is this, cut out).
export const MODELS = {
  crane: {
    steps: [{ shape: SQ, dir: 'up' }, { shape: RECT, dir: 'left' }, { shape: SMALL, dir: 'down' }, { shape: DIAMOND, dir: 'right' }, { shape: KITE, dir: 'up' }, { shape: NARROW, dir: 'down' }],
    final: [[-1, 0.75], [-0.9, 0.85], [-0.55, 0.05], [-0.2, -0.05], [0.05, 0.95], [0.25, -0.05], [0.55, 0.05], [0.95, 0.65], [0.65, -0.15], [0.25, -0.4], [-0.25, -0.4], [-0.6, -0.15]],
  },
  frog: {
    steps: [{ shape: SQ, dir: 'down' }, { shape: RECT, dir: 'right' }, { shape: TRAP, dir: 'up' }, { shape: KITE, dir: 'left' }],
    final: [[-0.85, -0.45], [-0.95, -0.1], [-0.55, 0.1], [-0.35, 0.45], [-0.15, 0.55], [0.15, 0.5], [0.45, 0.25], [0.95, 0.1], [0.8, -0.45], [0.45, -0.25], [0, -0.35], [-0.45, -0.25]],
  },
  boat: {
    steps: [{ shape: SQ, dir: 'up' }, { shape: RECT, dir: 'down' }, { shape: TRI, dir: 'left' }, { shape: HAT, dir: 'up' }, { shape: TRAP, dir: 'down' }],
    final: [[-1, 0], [-0.1, 0], [-0.1, 0.95], [0.6, 0], [1, 0], [0.7, -0.45], [-0.7, -0.45]],
  },
}
export const MODEL_IDS = ['crane', 'frog', 'boat']
export const COLORS = [0xe0302a, 0x2e7fd6, 0xf2c84b, 0x5bd05a, 0xe8829a, 0xf4f1e6]
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } // screen px (y down)
const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' }

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }
const hex = (c) => `#${c.toString(16).padStart(6, '0')}`

export function loadOri() {
  const out = { folded: 0, perfect: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(ORI_KEY) || 'null')
    if (!v || typeof v !== 'object') return out
    const n = (x) => {
      const k = Math.floor(Number(x))
      return Number.isFinite(k) ? Math.max(0, Math.min(MAX_N, k)) : 0
    }
    out.folded = n(v.folded)
    out.perfect = Math.min(out.folded, n(v.perfect))
  } catch { /* junk: start over */ }
  return out
}

function saveOri(v) {
  try { localStorage.setItem(ORI_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

// ------------------------------------------------------------ pure rules

export function newFold(model = 'crane', color = 0) {
  return { model: MODELS[model] ? model : 'crane', color: Math.max(0, Math.min(COLORS.length - 1, Math.floor(Number(color)) || 0)), k: 0, mistakes: 0, done: false, anim: 0, crinkle: 0 }
}

// The arrow's way for the step you're on, or ''.
export function want(F) {
  return F.done ? '' : MODELS[F.model].steps[F.k]?.dir || ''
}

// Fold the paper one way. -> 1 right (next step), 2 right and finished,
// -1 the wrong way (a crinkle), 0 nothing (already done / mid-fold).
export function fold(F, dir) {
  if (F.done || F.anim > 0 || !DIRS[dir]) return 0
  if (dir !== want(F)) {
    F.mistakes++
    F.crinkle = 0.3
    return -1
  }
  F.k++
  F.anim = FOLD_ANIM
  if (F.k >= MODELS[F.model].steps.length) {
    F.done = true
    return 2
  }
  return 1
}

// A swipe of (dx, dy) screen px -> 'up' / 'down' / 'left' / 'right', or
// '' if it's too short.
export function swipeDir(dx, dy, min = MIN_SWIPE) {
  if (Math.hypot(dx, dy) < min) return ''
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left'
  return dy > 0 ? 'down' : 'up'
}

// The free block in front of you to set a model on. -> { x, y, z } or null.
export function setDownSpot(s) {
  const p = s.bm?.tryMode?.pos
  if (!p || !s._solid) return null
  const yaw = s.bm._yaw || 0
  const x = Math.floor(p.x - Math.sin(yaw) * 1.5)
  const z = Math.floor(p.z - Math.cos(yaw) * 1.5)
  const y0 = Math.floor(p.y)
  for (let y = y0 + 1; y >= y0 - 3; y--) {
    if (!s._solid(x, y, z) && s._solid(x, y - 1, z)) return { x, y, z }
  }
  return null
}

// A saved list, untrusted. -> [{ x, y, z, m, c }] (whole blocks, a known
// model and colour, at most MAX_PLACED, one per block).
export function cleanPlaced(list) {
  if (!Array.isArray(list)) return []
  const out = []
  for (const v of list) {
    if (out.length >= MAX_PLACED) break
    if (!Array.isArray(v) || v.length !== 5) continue
    const [x, y, z, m, c] = v.map((n) => Math.floor(Number(n)))
    if (![x, y, z].every((n) => Number.isFinite(n) && Math.abs(n) < 1e6)) continue
    if (!(m >= 0 && m < MODEL_IDS.length) || !(c >= 0 && c < COLORS.length)) continue
    if (out.some((o) => o.x === x && o.y === y && o.z === z)) continue
    out.push({ x, y, z, m, c })
  }
  return out
}

// ------------------------------------------------------------ the picture

function path(ctx, pts, sx = 1, sy = 1) {
  ctx.beginPath()
  pts.forEach(([x, y], i) => {
    const px = W / 2 + x * SCALE * sx
    const py = H / 2 - y * SCALE * sy
    if (i) ctx.lineTo(px, py)
    else ctx.moveTo(px, py)
  })
  ctx.closePath()
}

function drawFold(ctx, F) {
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = '#2a2420'
  ctx.fillRect(0, 0, W, H)
  const M = MODELS[F.model]
  const col = hex(COLORS[F.color])
  if (F.done && F.anim <= 0) {
    // The finished model.
    path(ctx, M.final)
    ctx.fillStyle = col
    ctx.fill()
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)'
    ctx.lineWidth = 2
    ctx.stroke()
    return
  }
  // Mid-fold: the old shape squashes along the fold, then the new one.
  const k = F.anim > 0 ? Math.min(F.k - 1, M.steps.length - 1) : F.k
  const step = M.steps[k]
  const u = F.anim > 0 ? F.anim / FOLD_ANIM : 1
  const vert = step.dir === 'up' || step.dir === 'down'
  const shake = F.crinkle > 0 ? Math.sin(F.crinkle * 60) * 4 : 0
  ctx.save()
  ctx.translate(shake, 0)
  path(ctx, step.shape, vert ? 1 : 0.3 + 0.7 * u, vert ? 0.3 + 0.7 * u : 1)
  ctx.fillStyle = col
  ctx.fill()
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.restore()
  if (F.anim > 0) return
  // The fold line (dashed) and the arrow.
  ctx.save()
  ctx.setLineDash([8, 6])
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2
  ctx.beginPath()
  if (vert) {
    ctx.moveTo(W / 2 - SCALE * 1.1, H / 2)
    ctx.lineTo(W / 2 + SCALE * 1.1, H / 2)
  } else {
    ctx.moveTo(W / 2, H / 2 - SCALE * 1.1)
    ctx.lineTo(W / 2, H / 2 + SCALE * 1.1)
  }
  ctx.stroke()
  ctx.restore()
  const [dx, dy] = DIRS[step.dir]
  const x0 = W / 2 - dx * 60
  const y0 = H / 2 - dy * 60
  const x1 = W / 2 + dx * 60
  const y1 = H / 2 + dy * 60
  ctx.strokeStyle = '#ffd23f'
  ctx.fillStyle = '#ffd23f'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(x0 + dy * 25, y0 + dx * 25)
  ctx.quadraticCurveTo(W / 2 + dy * 55, H / 2 + dx * 55, x1 + dy * 25, y1 + dx * 25)
  ctx.stroke()
  const ax = x1 + dy * 25
  const ay = y1 + dx * 25
  ctx.beginPath()
  ctx.moveTo(ax + dx * 14, ay + dy * 14)
  ctx.lineTo(ax - dx * 4 + dy * 11, ay - dy * 4 + dx * 11)
  ctx.lineTo(ax - dx * 4 - dy * 11, ay - dy * 4 - dx * 11)
  ctx.closePath()
  ctx.fill()
}

// ------------------------------------------------------------ the 3D model

// The finished silhouette, cut out of thin paper, standing up.
export function makeMesh(B, model, color) {
  const pts = MODELS[model]?.final || MODELS.crane.final
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false })
  geo.translate(0, 0, -0.06)
  const minY = Math.min(...pts.map((p) => p[1]))
  const g = new THREE.Group()
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: COLORS[color] ?? COLORS[0], flatShading: true }))
  const sc = 0.24 * B
  m.scale.setScalar(sc)
  m.position.y = -minY * sc
  g.add(m)
  return g
}

function disposeMesh(g) {
  g.removeFromParent()
  g.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.dispose()
    o.material.dispose()
  })
}

// ------------------------------------------------------------ the item

export class Origami {
  constructor(s) {
    this.s = s
    this.placed = [] // { x, y, z, m, c, group }
    this.last = null
    this._near = null
  }

  get B() {
    return this.s.B
  }

  // A new run: none out (a resumed run puts its own back, restore()).
  clear() {
    for (const p of this.placed) if (p.group) disposeMesh(p.group)
    this.placed = []
    this._near = null
    hidePill('origami')
  }

  // Held + click (PlayInventory.useHeld). -> the pop-up's state.
  open() {
    this.last = openOrigami(this.s, this)
    return this.last
  }

  canSetDown() {
    return !this.s.party && this.placed.length < MAX_PLACED
  }

  // The pop-up's Set it down: one sheet out of your bag, folded, onto the
  // block in front of you. -> the spot or null.
  setDown(model, color) {
    const s = this.s
    const m = MODEL_IDS.indexOf(model)
    if (m < 0 || !this.canSetDown() || !s.inv?.has('origami')) return null
    const at = setDownSpot(s)
    if (!at || this.placed.some((o) => o.x === at.x && o.y === at.y && o.z === at.z)) return null
    if (!s.inv.takeItem('origami')) return null
    this._place({ ...at, m, c: color })
    sfx('pop')
    return at
  }

  _place(at) {
    const p = { x: at.x, y: at.y, z: at.z, m: at.m, c: at.c, group: null }
    const scene = this.s.bm?.scene
    if (scene) {
      const B = this.B
      p.group = makeMesh(B, MODEL_IDS[at.m], at.c)
      p.group.position.set((at.x + 0.5) * B, at.y * B, (at.z + 0.5) * B)
      p.group.rotation.y = (this.s.bm._yaw || 0) + Math.PI / 2
      scene.add(p.group)
    }
    this.placed.push(p)
    return p
  }

  // The model you're standing at and facing, or null.
  nearest() {
    const pos = this.s.bm?.tryMode?.pos
    if (!pos || !this.placed.length) return null
    const yaw = this.s.bm._yaw || 0
    let best = null
    let bd = PICK_R
    for (const p of this.placed) {
      const dx = p.x + 0.5 - pos.x
      const dz = p.z + 0.5 - pos.z
      const d = Math.hypot(dx, dz)
      if (d > bd || Math.abs(p.y - pos.y) > 2) continue
      if (d > 0.8 && (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d < 0.5) continue
      best = p
      bd = d
    }
    return best
  }

  // The Use key (BuildMode._tryUseFromCamera): unfold one back into a sheet.
  use() {
    const p = this.nearest()
    if (!p) return false
    const left = this.s.inv?.add({ kind: 'item', id: 'origami', n: 1 })
    if (left !== 0) {
      showPill('origami', t('oriFull'), true)
      return true
    }
    if (p.group) disposeMesh(p.group)
    this.placed = this.placed.filter((o) => o !== p)
    this._near = null
    hidePill('origami')
    sfx('whoosh')
    return true
  }

  update() {
    const near = this.nearest()
    if (near !== this._near) {
      this._near = near
      if (near) showPill('origami', t('oriPickPrompt'))
      else hidePill('origami')
    }
  }

  // Saved with the run (BuildSurvival.saveRun).
  serialize() {
    return this.placed.map((p) => [p.x, p.y, p.z, p.m, p.c])
  }

  restore(list) {
    this.clear()
    for (const at of cleanPlaced(list)) this._place(at)
  }
}

export function openOrigami(s, owner) {
  const G = { F: null, model: 'crane', color: 0, best: loadOri() }
  let raf = 0
  let last = 0
  let note = null
  let pick = null
  let foldBox = null
  let doneRow = null
  let downBtn = null
  const show = () => {
    if (pick) pick.style.display = G.F ? 'none' : ''
    if (foldBox) foldBox.style.display = G.F ? '' : 'none'
    if (doneRow) doneRow.style.display = G.F?.done ? '' : 'none'
    if (downBtn) downBtn.disabled = !owner?.canSetDown()
  }
  const stepText = () => {
    const F = G.F
    if (!F) return t('oriPickHelp')
    const n = MODELS[F.model].steps.length
    if (F.done) return t('oriDone', { m: t(`oriModel_${F.model}`) }) + ' ' + (F.mistakes ? t('oriMistakes', { n: F.mistakes }) : t('oriPerfect'))
    return t('oriStep', { k: F.k + 1, n }) + ' ' + t('oriHelp')
  }
  G.start = (model = G.model, color = G.color) => {
    G.model = MODELS[model] ? model : 'crane'
    G.color = color
    G.F = newFold(G.model, G.color)
    if (note) note.textContent = stepText()
    show()
    return G.F
  }
  G.fold = (dir) => {
    const F = G.F
    if (!F) return 0
    const r = fold(F, dir)
    if (r === -1) {
      sfx('warn')
      if (note) note.textContent = t('oriWrong') + ' ' + t('oriHelp')
    } else if (r > 0) {
      sfx('whoosh')
      if (r === 2) {
        const v = loadOri()
        v.folded = Math.min(MAX_N, v.folded + 1)
        if (!F.mistakes) v.perfect = Math.min(v.folded, v.perfect + 1)
        saveOri(v)
        G.best = v
        sfx('chime')
      }
      if (note) note.textContent = stepText()
      show()
    }
    return r
  }
  G.setDown = () => {
    if (!G.F?.done) return null
    const at = owner?.setDown(G.F.model, G.F.color)
    if (at) {
      G.close?.()
      return at
    }
    if (note) note.textContent = s.party ? t('oriNoParty') : !s.inv?.has('origami') ? t('oriNoPaper') : owner && !owner.canSetDown() ? t('oriTooMany', { n: MAX_PLACED }) : t('oriNoSpot')
    return null
  }
  G.again = () => {
    G.F = null
    if (note) note.textContent = stepText()
    show()
  }
  G.step = (dt) => {
    const F = G.F
    if (!F) return
    F.anim = Math.max(0, F.anim - dt)
    F.crinkle = Math.max(0, F.crinkle - dt)
  }
  const onKey = (e, down) => {
    if (!down || e.repeat) return
    const d = KEYS[e.code]
    if (d && G.F && !G.F.done) G.fold(d)
  }
  G.state = openScreen(s, {
    title: t('oriTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body, close) {
      G.close = close
      // Pick a model and a colour.
      pick = document.createElement('div')
      pick.className = 'ori-pick'
      const models = document.createElement('div')
      models.className = 'globe-row'
      for (const id of MODEL_IDS) {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'camp-screen-btn'
        b.dataset.model = id
        b.textContent = t(`oriModel_${id}`)
        b.addEventListener('click', () => G.start(id, G.color))
        models.append(b)
      }
      const swatches = document.createElement('div')
      swatches.className = 'ori-colors'
      COLORS.forEach((c, i) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'ori-color' + (i === G.color ? ' on' : '')
        b.style.background = hex(c)
        b.setAttribute('aria-label', t('oriColor', { n: i + 1 }))
        b.addEventListener('click', () => {
          G.color = i
          swatches.querySelectorAll('.ori-color').forEach((x, j) => x.classList.toggle('on', j === i))
        })
        swatches.append(b)
      })
      pick.append(swatches, models)
      // The paper.
      foldBox = document.createElement('div')
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'ori-canvas'
      const ctx = cv.getContext('2d')
      let from = null
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        from = { x: e.clientX, y: e.clientY }
        try { cv.setPointerCapture(e.pointerId) } catch { /* fine */ }
      })
      const end = (e) => {
        if (!from) return
        const r = cv.getBoundingClientRect()
        const k = W / (r.width || W)
        const d = swipeDir((e.clientX - from.x) * k, (e.clientY - from.y) * k)
        from = null
        if (d && G.F && !G.F.done) G.fold(d)
      }
      cv.addEventListener('pointerup', end)
      cv.addEventListener('pointercancel', () => { from = null })
      doneRow = document.createElement('div')
      doneRow.className = 'globe-row'
      downBtn = document.createElement('button')
      downBtn.type = 'button'
      downBtn.className = 'camp-screen-btn'
      downBtn.textContent = t('oriSetDown')
      downBtn.addEventListener('click', () => G.setDown())
      const again = document.createElement('button')
      again.type = 'button'
      again.className = 'camp-screen-btn'
      again.textContent = t('oriAgain')
      again.addEventListener('click', () => G.again())
      doneRow.append(downBtn, again)
      foldBox.append(cv, doneRow)
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = s.party ? t('oriNoParty') : stepText()
      body.append(pick, foldBox, note)
      show()
      G.draw = () => { if (G.F) drawFold(ctx, G.F) }
      const frame = (now) => {
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
        last = now
        G.step(dt)
        G.draw()
        raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    },
  })
  return G
}

// The rules, for tests (`s.origami.lib`).
Origami.prototype.lib = { ORI_KEY, ORI_COST, ORI_PACK, W, H, MIN_SWIPE, FOLD_ANIM, MAX_PLACED, PICK_R, MODELS, MODEL_IDS, COLORS, loadOri, newFold, want, fold, swipeDir, setDownSpot, cleanPlaced, makeMesh }
