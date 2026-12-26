// The owner's doors in the game (2026-12-20; the rules: Portals.js; the
// server: api/_lib/liveEvents.js). Part of LiveExtras. A door is a glowing
// ring with its name over it (meshes only, never a light). Walk into one:
//   here   out of the other door
//   game   a small box asks first (1 / 2 or a tap), then you leave this
//          game and join that one - only after its server said there's room
//   world  Heaven, the Demon world, the sea or the Moon, with a way back
//          that stays until you've used it, even if the door is taken away
// You have to step away from every door before one works again. Where you
// land in a world is worked out from the land's seed, so friends who use
// the same door land together.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { nameTag } from './BuildCamp.js'
import { disposeGroup } from './NpcPeople.js'
import { HEAVEN_FLOOR } from './HeavenRealm.js'
import { BOTTOM, DEMON_TOP, demonOpen } from './Underground.js'
import { inCity, sampleLand } from './OpenWorld.js'
import { journal } from './TravelJournal.js'
import { traveller } from './Travellers.js'
import { joinServer } from './ServerBrowser.js'
import { PORTAL_COLORS } from './Portals.js'
import { eye, standAt } from './LiveExtras.js'

const IN = 1.1 // blocks from its middle: you go through
const AWAY = 1.7 // ...and this far from all of them before the next time
const STAND_EVERY = 1
const SEE = 80
const ASK_S = 15
const SEA_FAR = 3000
const LIFT_MAX = 40
const CHUNK = 16
const BESIDE = [[0, 2], [2, 0], [0, -2], [-2, 0]]

// Does this special world work in the game being played?
export function worldWorks(s, w) {
  if (s.party || s.escape || s.training || s.goldFog || s.td || s.time?.away || s.ufo?.aboard) return false
  return w === 'moon' ? !!s.moon : !!s.bm.world?.active
}

// --- where a world's door lets you out: { x, y, z, fixed? } or null ---

function around(far, step, test) {
  for (let r = 0; r <= far; r += step) {
    for (let i = -r; i <= r; i += step) {
      for (const [dx, dz] of r ? [[i, -r], [i, r], [-r, i], [r, i]] : [[0, 0]]) {
        const got = test(dx, dz)
        if (got) return got
      }
    }
  }
  return null
}

const LANDINGS = {
  heaven(s, x, z) {
    const { world } = s.bm
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const [cx, cz] = [Math.floor(x / CHUNK) + dx, Math.floor(z / CHUNK) + dz]
      if (!world.heaven.cols.has(`${cx},${cz}`)) world.heaven._grow(cx, cz)
    }
    const at = (X, y, Z) => s.bm.getBlockAt(X, y, Z)
    return around(CHUNK, 1, (dx, dz) => {
      const [X, Z] = [x + dx, z + dz]
      for (let y = HEAVEN_FLOOR + 2; y >= HEAVEN_FLOOR; y--) {
        if (at(X, y, Z)) return at(X, y + 1, Z) || at(X, y + 2, Z) ? null : { x: X + 0.5, y: y + 1, z: Z + 0.5 }
      }
      return null
    })
  },
  demon(s, x, z) {
    const { world } = s.bm
    // (Cave tunnels cut through the Demon world's floors too: without a real
    // floor under it you fell down one the moment you came in.)
    const floor = (X, y, Z) => world.under.implicitSolid(X, y, Z, `${X},${y},${Z}`)
    const spot = around(60, 2, (dx, dz) => {
      for (let y = DEMON_TOP - 24; y > BOTTOM + 14; y--) {
        if (demonOpen(x + dx, y, z + dz) && demonOpen(x + dx, y + 1, z + dz) && demonOpen(x + dx, y + 2, z + dz) && !demonOpen(x + dx, y - 1, z + dz) && floor(x + dx, y - 1, z + dz)) return { x: x + dx + 0.5, y, z: z + dz + 0.5 }
      }
      return null
    })
    if (!spot) return null
    world.update([{ x: spot.x, z: spot.z }])
    // The cave walls only grow under land that's there, and world.update
    // can run out of time first: make that land now, or you fall through.
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) world._ensure(Math.floor(spot.x / CHUNK) + dx, Math.floor(spot.z / CHUNK) + dz)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      world.under._grow(Math.floor(spot.x / CHUNK) + dx, Math.floor(spot.y / CHUNK) + dy, Math.floor(spot.z / CHUNK) + dz)
    }
    return spot
  },
  ocean(s, x, z) {
    const wet = (X, Z) => !inCity(X, Z) && /cean$/.test(sampleLand(X, Z).biome)
    for (let r = 0; r <= SEA_FAR; r += 32) {
      for (let i = 0; i < (r ? 16 : 1); i++) {
        const X = Math.round(x + Math.cos((i / 8) * Math.PI) * r)
        const Z = Math.round(z + Math.sin((i / 8) * Math.PI) * r)
        if (!wet(X, Z) || !BESIDE.every(([dx, dz]) => wet(X + dx * 7, Z + dz * 7))) continue
        s.bm.world.update([{ x: X + 0.5, z: Z + 0.5 }])
        return { x: X + 0.5, y: s.bm.world.sea + 1, z: Z + 0.5, fixed: true }
      }
    }
    return null
  },
  moon(s) {
    const m = s.moon
    if (!m.built) m._build()
    return { x: m.cx + 3, y: m._top(m.cx + 3, m.cz + 4), z: m.cz + 4 }
  },
}

// Moves me (and Couch Co-op's Player 2) beside a spot.
function goTo(s, to, fixed = false) {
  s.kart?.leave()
  s.vehicles?.leave(true)
  s.passenger?.leave?.()
  const tm = s.bm.tryMode
  const beside = fixed ? null : BESIDE.map(([dx, dz]) => {
    const y = standAt(s, to.x + dx, to.y + 0.5, to.z + dz)
    // (Over a hole standAt just gives the height back: that's no ground.)
    return Math.abs(y - to.y) <= 1.1 && s._hasFloor(to.x + dx, y + 0.1, to.z + dz) && !tm._hits(to.x + dx, y + 0.01, to.z + dz) ? { x: to.x + dx, y, z: to.z + dz } : null
  }).find(Boolean)
  const spot = beside || to
  for (const id of ['p1', 'p2']) traveller(s, id)?.put(spot.x, spot.y + 0.02, spot.z)
  for (let i = 0; i < LIFT_MAX && tm._hits(tm.pos.x, tm.pos.y, tm.pos.z); i++) tm.pos.y = Math.floor(tm.pos.y + 1e-4) + 1
  s.citySafe = performance.now() + 8000
  journal.jumped?.()
  try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
}

export class PortalDoors {
  constructor(survival, net) {
    this.s = survival
    this.net = net
    this.list = []
    this.doors = new Map() // "id:a" -> { p, side, x, y, z, fixed, group, stand }
    this.back = null // the way home: { id, to, door spot }
    this.wait = true // I have to step away first
    this.ask = null // { id, left }
    this._key = (e) => {
      if (!this.ask || e.repeat || e.target?.closest?.('input, textarea, select')) return
      const m = /^(?:Digit|Numpad)([12])$/.exec(e.code)
      if (!m) return
      e.preventDefault()
      e.stopImmediatePropagation()
      this.answer(m[1] === '1')
    }
    window.addEventListener('keydown', this._key, true)
  }

  // list: [{ id, k, name, a, b?, w?, left }]; left 0 = until removed.
  set(list) {
    const now = performance.now()
    this.list = list.map((p) => ({ ...p, end: p.left ? now + p.left * 1000 : 0 }))
    this._draw()
  }

  _draw() {
    const want = new Map()
    for (const p of this.list) {
      want.set(`${p.id}:a`, { p, side: 'a', ...p.a })
      if (p.b) want.set(`${p.id}:b`, { p, side: 'b', ...p.b })
    }
    if (this.back) want.set('back', { p: { k: 'world' }, side: 'back', ...this.back.door })
    for (const [key, d] of this.doors) {
      if (want.has(key) && want.get(key).x === d.x && want.get(key).z === d.z) continue
      disposeGroup(d.group)
      this.doors.delete(key)
    }
    for (const [key, d] of want) {
      if (this.doors.has(key)) continue
      const label = d.side === 'back' ? t('portalBack') : d.p.k === 'here' ? t('portalHere') : d.p.k === 'game' ? t('portalTo', { name: d.p.name }) : t(`portalWorld_${d.p.w}`)
      const group = ring(this.s.B, PORTAL_COLORS[d.p.k], label)
      group.position.set(d.x * this.s.B, d.y * this.s.B, d.z * this.s.B)
      this.s.bm.scene.add(group)
      this.doors.set(key, { ...d, group, stand: 0 })
    }
  }

  update(dt) {
    const s = this.s
    const now = performance.now()
    if (this.list.some((p) => p.end && p.end <= now)) {
      this.list = this.list.filter((p) => !p.end || p.end > now)
      this._draw()
    }
    if (this.ask) this._askStep(dt)
    if (!this.doors.size) return
    const me = eye(s)
    let nearest = null
    let best = Infinity
    for (const d of this.doors.values()) {
      const far = Math.hypot(me.x - d.x, me.z - d.z)
      d.stand -= dt
      if (d.stand <= 0 && far < SEE && !d.fixed) {
        d.stand = STAND_EVERY
        d.y = standAt(s, d.x, d.y, d.z)
        d.group.position.y = d.y * s.B
      }
      // It turns to face you, and the middle swirls.
      d.group.rotation.y = Math.atan2(me.x - d.x, me.z - d.z)
      d.group.children[1].rotation.z = now / 900
      d.group.children[1].material.opacity = 0.45 + Math.sin(now / 300) * 0.1
      if (far < best && Math.abs(me.y - d.y) < 2.5) {
        best = far
        nearest = d
      }
    }
    if (s.dead || s.spectating || s._picking || s.ownerMode === 'ghost' || s._ride || s.adminFrozen || (s.bm.menuOpen && !s.net)) {
      this.wait = true
      return
    }
    if (best > AWAY) this.wait = false
    if (this.wait || best > IN) return
    this.wait = true
    this._enter(nearest)
  }

  _enter(d) {
    const s = this.s
    if (d.side === 'back') {
      const to = this.back.to
      this.back = null
      this._draw()
      s.bm.world?.active && s.bm.world.update([{ x: to.x, z: to.z }])
      goTo(s, { ...to, y: standAt(s, to.x, to.y, to.z) })
      return s._message(t('portalHome'), 3)
    }
    if (d.p.k === 'here') {
      const to = d.side === 'a' ? d.p.b : d.p.a
      if (s.bm.world?.active) s.bm.world.update([{ x: to.x, z: to.z }])
      return goTo(s, { ...to, y: standAt(s, to.x, to.y, to.z) })
    }
    if (d.p.k === 'game') return s.ownerMode ? s._message(t('portalOwner'), 4) : this._open(d.p)
    const w = d.p.w
    if (!worldWorks(s, w)) return s._message(t('portalNotHere', { name: t(`portalWorld_${w}`) }), 4)
    const land = LANDINGS[w](s, Math.floor(d.x), Math.floor(d.z))
    if (!land) return s._message(t('portalNoPlace', { name: t(`portalWorld_${w}`) }), 4)
    const home = { x: d.x, y: d.y, z: d.z }
    if (w === 'moon') s.moon.back = { ...home }
    this.back = { to: home, door: land }
    this._draw()
    goTo(s, land, !!land.fixed)
    s._message(t('portalWelcome', { name: t(`portalWorld_${w}`) }), 5)
  }

  // --- into another game: ask first ---

  _open(p) {
    this._close()
    this.ask = { id: p.id, left: ASK_S }
    const el = document.createElement('div')
    el.id = 'portal-ask'
    el.innerHTML = '<div class="mayor-vote-title" role="alertdialog"></div><div class="mayor-vote-row"></div>'
    el.firstChild.textContent = t('portalAsk', { name: p.name })
    el.lastChild.style.gridTemplateColumns = 'repeat(2, 1fr)'
    for (const [i, yes] of [true, false].entries()) {
      const b = document.createElement('button')
      b.type = 'button'
      b.innerHTML = '<span class="mayor-vote-key"></span><span class="mayor-vote-name"></span>'
      b.children[0].textContent = String(i + 1)
      b.children[1].textContent = t(yes ? 'portalYes' : 'portalNo')
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        e.stopPropagation()
        this.answer(yes)
      })
      b.addEventListener('click', (e) => { if (!e.detail) this.answer(yes) })
      el.lastChild.appendChild(b)
    }
    el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true })
    document.body.appendChild(el)
    this._el = el
  }

  // No answer, or walked off: that's a no.
  _askStep(dt) {
    const d = this.doors.get(`${this.ask.id}:a`)
    const me = this.s.bodyPos()
    this.ask.left -= dt
    if (this.ask.left <= 0 || !d || this.s.dead || Math.hypot(me.x - d.x, me.z - d.z) > 5) this.answer(false)
  }

  answer(yes) {
    if (!this.ask) return
    if (yes) {
      this.net.portalGo = this.ask.id
      this.s._message(t('portalChecking'), 3)
    }
    this._close()
  }

  _close() {
    this.ask = null
    this._el?.remove()
    this._el = null
  }

  // The server's answer: { id, to } or { id, why }.
  go(res) {
    if (this.net.portalGo !== res.id) return
    this.net.portalGo = null
    const s = this.s
    if (!res.to) return s._message(t(res.why === 'full' ? 'serverFullToast' : res.why === 'locked' ? 'serverLockedToast' : 'serverGoneToast'), 5)
    const { game } = this.net
    // (After this sync is done with: leaving closes it.)
    setTimeout(() => {
      if (!s.active) return
      s.bm.closeMenuQuietly()
      s.stop()
      game._exitBuildMode()
      joinServer(game, res.to)
    }, 0)
  }

  dispose() {
    this._close()
    this.list = []
    this.back = null
    this._draw()
    this.net.portalGo = null
    window.removeEventListener('keydown', this._key, true)
  }
}

function ring(B, color, label) {
  const g = new THREE.Group()
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(1.1 * B, 0.12 * B, 8, 32), new THREE.MeshBasicMaterial({ color }))
  const swirl = new THREE.Mesh(new THREE.CircleGeometry(1.05 * B, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }))
  const tag = nameTag(label, B)
  hoop.position.y = swirl.position.y = 1.25 * B
  tag.position.y = 2.7 * B
  g.add(hoop, swirl, tag)
  return g
}
