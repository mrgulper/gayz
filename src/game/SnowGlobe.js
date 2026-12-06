// Snow Globe (2026-12-06, the thirteenth idea list #5: "item - shake it and
// snow swirls round a tiny copy of your camp; set it down as decoration").
// An inventory item (`snowGlobe`, PlayInventory ITEMS `globe`): Shop Items
// (GLOBE_COST, Player 1's only) or Crafting. Owned by BuildSurvival
// (`s.snowGlobe`), stepped from its update(). Each player's own; nothing
// goes online; meshes only, never a light.
//
// - Held + click: a pop-up (CampScreen.js) with a glass globe. Inside, a
//   tiny copy of your camp: the real camp's booths (`camp.taken`) as tiny
//   huts where they really stand, round a campfire; a plain little camp
//   when you're not at one. Shake it (the Shake button, Space / Enter, or
//   drag the globe from side to side) and FLAKES of snow swirl round, then
//   slowly settle back on the ground.
// - Set down: the globe leaves your hand and sits on the free block in
//   front of you as decoration, snow gently turning inside. Up to
//   MAX_PLACED. Kept with the saved run (BuildSurvival.saveRun `globes`,
//   untrusted when read). Walk up to one and press Use to pick it back up.
// - Not in party modes (their arenas come and go).
// "Just do them in order", so every choice is mine; every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen } from './CampScreen.js'
import { showPill, hidePill } from './PlayPills.js'

export const GLOBE_COST = 30
export const W = 300
export const H = 340
export const CX = 150 // the glass ball's middle (px)
export const CY = 158
export const R = 120 // the glass ball's radius (px)
export const GROUND_Y = 222 // the snowy ground inside (px)
export const FLAKES = 90
export const FALL = 30 // px/s² down (it's water in there: slow)
export const DRAG = 1.4 // velocity lost a second (x)
export const KICK = 220 // px/s a full shake throws a flake
export const SHAKE_SWIRL = 2.2 // rad/s of swirl a full shake adds
export const MAX_SWIRL = 4
export const SWIRL_DECAY = 0.55 // swirl lost a second (x)
export const MAX_PLACED = 12
export const PICK_R = 1.6 // how close to stand to pick one up (blocks)
const HUT_COLORS = ['#d8352a', '#3a5fa8', '#e8c14a', '#5aa7d8', '#6fc23a', '#b45ad0', '#e8862a', '#e8829a']

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// ------------------------------------------------------------ pure rules

// The ground's top (px) at x: a gentle snowy hump.
export function groundAt(x) {
  const f = (x - CX) / R
  return GROUND_Y - 10 * Math.max(0, 1 - f * f)
}

export function newGlobe(rand = Math.random) {
  const flakes = []
  for (let i = 0; i < FLAKES; i++) {
    const x = CX - R * 0.8 + rand() * R * 1.6
    flakes.push({ x, y: groundAt(x), vx: 0, vy: 0, rest: true, size: 1.2 + rand() * 1.6 })
  }
  return { flakes, swirl: 0, shakes: 0 }
}

// A shake (power 0..1). -> how many flakes are up in the water now.
export function shake(G, power = 1, rand = Math.random) {
  const p = Math.max(0, Math.min(1, power))
  if (p <= 0) return airborne(G)
  G.swirl = Math.min(MAX_SWIRL, G.swirl + SHAKE_SWIRL * p)
  G.shakes += 1
  for (const f of G.flakes) {
    f.rest = false
    f.vx += (rand() - 0.5) * KICK * p
    f.vy -= (0.4 + rand() * 0.8) * KICK * p
  }
  return airborne(G)
}

export function airborne(G) {
  return G.flakes.filter((f) => !f.rest).length
}

// Time passes: the water swirls the flakes round, they sink and settle.
// -> how many are still up.
export function stepGlobe(G, dt) {
  const drag = Math.exp(-DRAG * dt)
  const inner = R - 8
  for (const f of G.flakes) {
    if (f.rest) continue
    // The swirl pushes each flake round the middle (sideways to it).
    const dx = f.x - CX
    const dy = f.y - CY
    const d = Math.hypot(dx, dy) || 1
    f.vx += (-dy / d) * G.swirl * 40 * dt
    f.vy += (dx / d) * G.swirl * 40 * dt + FALL * dt
    f.vx *= drag
    f.vy *= drag
    f.x += f.vx * dt
    f.y += f.vy * dt
    // The glass: stay inside, bounce softly off it.
    const ex = f.x - CX
    const ey = f.y - CY
    const e = Math.hypot(ex, ey)
    if (e > inner) {
      f.x = CX + (ex / e) * inner
      f.y = CY + (ey / e) * inner
      const n = (f.vx * ex + f.vy * ey) / e
      if (n > 0) {
        f.vx -= (1.5 * n * ex) / e
        f.vy -= (1.5 * n * ey) / e
      }
    }
    // Landed on the snow (once the water has calmed down a bit).
    const g = groundAt(f.x)
    if (f.y >= g) {
      f.y = g
      if (G.swirl < 0.6 && Math.abs(f.vy) < 40) {
        f.rest = true
        f.vx = 0
        f.vy = 0
      } else f.vy = -Math.abs(f.vy) * 0.3
    }
  }
  G.swirl *= Math.exp(-SWIRL_DECAY * dt)
  if (G.swirl < 0.01) G.swirl = 0
  return airborne(G)
}

// The tiny camp inside: huts where your camp's booths really are, squeezed
// into the globe. -> [{ x, y, w, color }] (px, back to front).
export function layoutOf(camp) {
  const zn = camp?.zone
  const spots = Array.isArray(camp?.taken) ? camp.taken : []
  if (!zn || !spots.length) {
    return [
      { x: CX - 58, y: GROUND_Y - 6, w: 26, color: HUT_COLORS[0] },
      { x: CX + 52, y: GROUND_Y - 4, w: 22, color: HUT_COLORS[1] },
      { x: CX - 8, y: GROUND_Y + 4, w: 18, color: HUT_COLORS[2] },
    ]
  }
  const midX = (zn.x0 + zn.x1) / 2
  const midZ = (zn.z0 + zn.z1) / 2
  const half = Math.max(4, (zn.x1 - zn.x0) / 2, (zn.z1 - zn.z0) / 2)
  const out = spots.slice(0, 40).map((o, i) => {
    const fx = Math.max(-1, Math.min(1, (o.x - midX) / half))
    const fz = Math.max(-1, Math.min(1, (o.z - midZ) / half))
    return { x: CX + fx * R * 0.72, y: GROUND_Y - 4 + fz * 14, w: Math.max(7, Math.min(22, 6 + (o.wide || 1) * 3)), color: HUT_COLORS[i % HUT_COLORS.length] }
  })
  return out.sort((a, b) => a.y - b.y)
}

// The free block in front of you to set a globe on. -> { x, y, z } or null.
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

// A saved list, untrusted. -> [{ x, y, z }] (whole blocks, at most MAX_PLACED).
export function cleanPlaced(list) {
  if (!Array.isArray(list)) return []
  const out = []
  for (const v of list) {
    if (out.length >= MAX_PLACED) break
    if (!Array.isArray(v) || v.length !== 3) continue
    const [x, y, z] = v.map((n) => Math.floor(Number(n)))
    if (![x, y, z].every((n) => Number.isFinite(n) && Math.abs(n) < 1e6)) continue
    if (out.some((o) => o.x === x && o.y === y && o.z === z)) continue
    out.push({ x, y, z })
  }
  return out
}

// ------------------------------------------------------------ the picture

function drawGlobe(ctx, G, huts) {
  ctx.clearRect(0, 0, W, H)
  // The wooden base.
  ctx.fillStyle = '#6a4024'
  ctx.beginPath()
  ctx.moveTo(CX - 96, CY + R - 14)
  ctx.lineTo(CX + 96, CY + R - 14)
  ctx.lineTo(CX + 114, H - 8)
  ctx.lineTo(CX - 114, H - 8)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#8a5a2a'
  ctx.fillRect(CX - 104, H - 34, 208, 10)
  // The water inside: a winter sky.
  ctx.save()
  ctx.beginPath()
  ctx.arc(CX, CY, R, 0, Math.PI * 2)
  ctx.clip()
  const sky = ctx.createLinearGradient(0, CY - R, 0, CY + R)
  sky.addColorStop(0, '#24406e')
  sky.addColorStop(1, '#8fb4d8')
  ctx.fillStyle = sky
  ctx.fillRect(CX - R, CY - R, R * 2, R * 2)
  // The snowy ground.
  ctx.fillStyle = '#eef4fa'
  ctx.beginPath()
  ctx.moveTo(CX - R, groundAt(CX - R))
  for (let x = CX - R; x <= CX + R; x += 6) ctx.lineTo(x, groundAt(x))
  ctx.lineTo(CX + R, CY + R)
  ctx.lineTo(CX - R, CY + R)
  ctx.closePath()
  ctx.fill()
  // Two pine trees at the back.
  for (const [tx, ty] of [[CX - 88, GROUND_Y - 20], [CX + 84, GROUND_Y - 18]]) {
    ctx.fillStyle = '#5a3a24'
    ctx.fillRect(tx - 2, ty, 4, 8)
    ctx.fillStyle = '#2f6b3a'
    for (let i = 0; i < 3; i++) {
      ctx.beginPath()
      ctx.moveTo(tx, ty - 26 + i * 8)
      ctx.lineTo(tx - 10 + i, ty - 6 + i * 4)
      ctx.lineTo(tx + 10 - i, ty - 6 + i * 4)
      ctx.closePath()
      ctx.fill()
    }
  }
  // Your camp's booths, as tiny huts with snowy roofs.
  for (const h of huts) {
    const hw = h.w
    const hh = hw * 0.7
    ctx.fillStyle = h.color
    ctx.fillRect(h.x - hw / 2, h.y - hh, hw, hh)
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.moveTo(h.x - hw / 2 - 2, h.y - hh)
    ctx.lineTo(h.x, h.y - hh - hw * 0.45)
    ctx.lineTo(h.x + hw / 2 + 2, h.y - hh)
    ctx.closePath()
    ctx.fill()
  }
  // The campfire in the middle.
  ctx.fillStyle = '#5a3a24'
  ctx.fillRect(CX - 7, GROUND_Y - 2, 14, 3)
  ctx.fillStyle = '#f08a2a'
  ctx.beginPath()
  ctx.moveTo(CX - 5, GROUND_Y - 2)
  ctx.lineTo(CX, GROUND_Y - 13)
  ctx.lineTo(CX + 5, GROUND_Y - 2)
  ctx.closePath()
  ctx.fill()
  // The snow.
  ctx.fillStyle = '#ffffff'
  for (const f of G.flakes) {
    ctx.beginPath()
    ctx.arc(f.x, f.y - (f.rest ? 1 : 0), f.size, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  // The glass: a rim and a shine.
  ctx.strokeStyle = 'rgba(220, 236, 255, 0.9)'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(CX, CY, R, 0, Math.PI * 2)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)'
  ctx.lineWidth = 7
  ctx.beginPath()
  ctx.arc(CX, CY, R - 16, Math.PI * 1.1, Math.PI * 1.4)
  ctx.stroke()
}

// ------------------------------------------------------------ the 3D globe

function makeMesh(B) {
  const g = new THREE.Group()
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * B, 0.24 * B, 0.12 * B, 14), new THREE.MeshLambertMaterial({ color: 0x6a4024 }))
  base.position.y = 0.06 * B
  g.add(base)
  const snow = new THREE.Mesh(new THREE.CylinderGeometry(0.17 * B, 0.17 * B, 0.03 * B, 14), new THREE.MeshLambertMaterial({ color: 0xeef4fa }))
  snow.position.y = 0.135 * B
  g.add(snow)
  const hut = new THREE.Mesh(new THREE.BoxGeometry(0.08 * B, 0.07 * B, 0.08 * B), new THREE.MeshLambertMaterial({ color: 0xd8352a }))
  hut.position.set(0.03 * B, 0.185 * B, 0)
  g.add(hut)
  const tree = new THREE.Mesh(new THREE.ConeGeometry(0.04 * B, 0.13 * B, 6), new THREE.MeshLambertMaterial({ color: 0x2f6b3a }))
  tree.position.set(-0.08 * B, 0.215 * B, 0.03 * B)
  g.add(tree)
  const glass = new THREE.Mesh(
    new THREE.SphereGeometry(0.2 * B, 16, 12),
    new THREE.MeshLambertMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.28, depthWrite: false }),
  )
  glass.position.y = 0.3 * B
  g.add(glass)
  // A few flakes turning slowly round inside.
  const flakes = new THREE.Group()
  flakes.position.y = 0.3 * B
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff })
  const bit = new THREE.BoxGeometry(0.014 * B, 0.014 * B, 0.014 * B)
  for (let i = 0; i < 14; i++) {
    const f = new THREE.Mesh(bit, white)
    const a = i * 2.4
    const r = (0.05 + (i % 4) * 0.03) * B
    f.position.set(Math.cos(a) * r, ((i % 5) - 2) * 0.03 * B, Math.sin(a) * r)
    flakes.add(f)
  }
  g.add(flakes)
  g.userData.flakes = flakes
  return g
}

function disposeMesh(g) {
  g.removeFromParent()
  const seen = new Set()
  g.traverse((o) => {
    if (!o.isMesh) return
    if (!seen.has(o.geometry)) {
      seen.add(o.geometry)
      o.geometry.dispose()
    }
    if (!seen.has(o.material)) {
      seen.add(o.material)
      o.material.dispose()
    }
  })
}

// ------------------------------------------------------------ the item

export class SnowGlobe {
  constructor(s) {
    this.s = s
    this.placed = [] // { x, y, z, group }
    this.last = null
    this.tm = 0
    this._near = null
  }

  get B() {
    return this.s.B
  }

  // A new run: no globes out (a resumed run puts its own back, restore()).
  clear() {
    for (const p of this.placed) if (p.group) disposeMesh(p.group)
    this.placed = []
    this._near = null
    hidePill('snowglobe')
  }

  // Held + click (PlayInventory.useHeld). -> the pop-up's state.
  open() {
    this.last = openSnowGlobe(this.s, this)
    return this.last
  }

  canSetDown() {
    return !this.s.party && this.placed.length < MAX_PLACED
  }

  // The pop-up's Set down: one globe out of your bag onto the block in
  // front of you. -> the spot or null.
  setDown() {
    const s = this.s
    if (!this.canSetDown() || !s.inv?.has('snowGlobe')) return null
    const at = setDownSpot(s)
    if (!at || this.placed.some((o) => o.x === at.x && o.y === at.y && o.z === at.z)) return null
    if (!s.inv.takeItem('snowGlobe')) return null
    this._place(at)
    sfx('thud')
    return at
  }

  _place(at) {
    const p = { x: at.x, y: at.y, z: at.z, group: null }
    const scene = this.s.bm?.scene
    if (scene) {
      const B = this.B
      p.group = makeMesh(B)
      p.group.position.set((at.x + 0.5) * B, at.y * B, (at.z + 0.5) * B)
      p.group.rotation.y = this.placed.length * 1.3
      scene.add(p.group)
    }
    this.placed.push(p)
    return p
  }

  // The placed globe you're standing at and facing, or null.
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

  // The Use key (BuildMode._tryUseFromCamera): pick a globe back up.
  use() {
    const p = this.nearest()
    if (!p) return false
    const left = this.s.inv?.add({ kind: 'item', id: 'snowGlobe', n: 1 })
    if (left !== 0) {
      showPill('snowglobe', t('sgFull'), true)
      return true
    }
    if (p.group) disposeMesh(p.group)
    this.placed = this.placed.filter((o) => o !== p)
    this._near = null
    hidePill('snowglobe')
    sfx('pop')
    return true
  }

  update(dt) {
    this.tm += dt
    for (const p of this.placed) {
      const f = p.group?.userData.flakes
      if (f) {
        f.rotation.y = this.tm * 0.6
        f.position.y = (0.3 + Math.sin(this.tm * 0.9 + p.x) * 0.02) * this.B
      }
    }
    const near = this.nearest()
    if (near !== this._near) {
      this._near = near
      if (near) showPill('snowglobe', t('sgPickPrompt'))
      else hidePill('snowglobe')
    }
  }

  // Saved with the run (BuildSurvival.saveRun).
  serialize() {
    return this.placed.map((p) => [p.x, p.y, p.z])
  }

  restore(list) {
    this.clear()
    for (const at of cleanPlaced(list)) this._place(at)
  }
}

export function openSnowGlobe(s, owner) {
  const G = newGlobe()
  const huts = layoutOf(s.camp)
  let raf = 0
  let last = 0
  let note = null
  let downBtn = null
  let lastShake = -1
  let tm = 0
  G.huts = huts
  G.shake = (power = 1) => {
    const n = shake(G, power)
    sfx('whoosh')
    if (note) note.textContent = t('sgShaken')
    return n
  }
  G.step = (dt) => {
    tm += dt
    return stepGlobe(G, dt)
  }
  G.setDown = () => {
    const at = owner?.setDown()
    if (at) {
      G.close?.()
      return at
    }
    if (note) note.textContent = owner && !owner.canSetDown() ? t('sgTooMany', { n: MAX_PLACED }) : t('sgNoSpot')
    return null
  }
  const onKey = (e, down) => {
    if (!down || e.repeat) return
    if (e.code === 'Space' || e.code === 'Enter') G.shake(1)
  }
  G.state = openScreen(s, {
    title: t('sgTitle'),
    onKey,
    onClose: () => cancelAnimationFrame(raf),
    build(body, close) {
      G.close = close
      const cv = document.createElement('canvas')
      cv.width = W
      cv.height = H
      cv.className = 'globe-canvas'
      const ctx = cv.getContext('2d')
      // Drag the globe from side to side to shake it.
      let drag = null
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        drag = { x: e.clientX, y: e.clientY, at: performance.now() }
        try { cv.setPointerCapture(e.pointerId) } catch { /* fine */ }
      })
      cv.addEventListener('pointermove', (e) => {
        if (!drag) return
        const now = performance.now()
        const dtm = Math.max(1, now - drag.at) / 1000
        const speed = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) / dtm
        drag = { x: e.clientX, y: e.clientY, at: now }
        if (speed > 500 && tm - lastShake > 0.15) {
          lastShake = tm
          G.shake(Math.min(1, speed / 2000))
        }
      })
      const end = () => { drag = null }
      cv.addEventListener('pointerup', end)
      cv.addEventListener('pointercancel', end)
      const row = document.createElement('div')
      row.className = 'globe-row'
      const sh = document.createElement('button')
      sh.type = 'button'
      sh.className = 'camp-screen-btn'
      sh.textContent = t('sgShake')
      sh.addEventListener('click', () => G.shake(1))
      downBtn = document.createElement('button')
      downBtn.type = 'button'
      downBtn.className = 'camp-screen-btn'
      downBtn.textContent = t('sgSetDown')
      downBtn.disabled = !owner?.canSetDown()
      downBtn.addEventListener('click', () => G.setDown())
      row.append(sh, downBtn)
      note = document.createElement('p')
      note.className = 'camp-screen-note'
      note.textContent = s.party ? t('sgNoParty') : t('sgHelp')
      body.append(cv, row, note)
      G.draw = () => drawGlobe(ctx, G, huts)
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
  // Give it a little shake as you pick it up.
  shake(G, 0.5)
  return G
}

// The rules, for tests (`s.snowGlobe.lib`).
SnowGlobe.prototype.lib = { GLOBE_COST, W, H, CX, CY, R, GROUND_Y, FLAKES, MAX_PLACED, PICK_R, groundAt, newGlobe, shake, airborne, stepGlobe, layoutOf, setDownSpot, cleanPlaced }
