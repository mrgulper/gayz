// God Hand (2026-12-18, Gaymi picked it from the owner-power ideas): the
// owner, dropped into a server (visible or invisible, OwnerDropIn.js),
// grabs something, carries it through the air and throws or drops it.
// Switched on in the Owner menu (OwnerPowers.js).
//
// What it grabs: other players, zombies and wave bosses, animals, players'
// rides (boats, helicopters, karts...) and the city's parked cars (made of
// blocks, CarAlarms.findCar). Landing hard hurts a zombie (a thrown car
// also hurts the ones it lands on); players, animals and rides always land
// safely (Gaymi: "zombies hurt, players safe").
//
// Two halves in this file:
//   GodHand     - the owner's side: aiming, carrying, the little bar. The
//                 spot goes out with each sync ('hold'), letting go as one
//                 'drop' order (api/_lib/ownerPowers.js).
//   applyGod... - the side of whoever moves the thing: that player's own
//                 page for them and their rides, the host for the rest. A
//                 thing held has `god` (the spot to go to), one let go has
//                 `fling` (its speed) until it lands.
// A city car in the air is survival.godCar: the host takes its blocks out
// of the world, everyone draws it (PlayNet `gcar`), and the host puts the
// blocks down where it lands.
import * as THREE from 'three'
import { t } from './i18n.js'
import { BOTTOM } from './Underground.js'

const REACH = 70 // blocks
const NEAR = 3
const FAR = 40
const THROW_SPEED = 26 // blocks a second, where you look
const THROW_UP = 5
const GRAVITY = 25
const FOLLOW = 14 // how fast a held thing catches up with the hand
const SAFE_SPEED = 9 // a zombie landing slower than this isn't hurt
const KILL_SPEED = 26 // ...this much faster takes all its health (half a boss's)
const CRUSH_R = 2.6 // blocks round a landing car
const FLING_MAX_S = 12
const AIM_SLACK = 0.35 // blocks: things are a bit bigger to grab than to shoot
const CAR_GLASS = 'blackstainedglass'

// --- moving a held or thrown thing (everyone's side) ---

// The ground right under a spot, or null when there's none near.
function groundBelow(s, x, y, z) {
  const g = s._groundUnder(x, y, z)
  if (g < y - 1e-6) return g
  return s.bm._cellSolidTop(Math.floor(x), Math.floor(y - 0.01), Math.floor(z)) > 0 ? g : null
}

const wet = (s, o) => s.bm._cellIsLiquid(Math.floor(o.x), Math.floor(o.y + 0.2), Math.floor(o.z))

function follow(o, dt) {
  const k = 1 - Math.exp(-FOLLOW * dt)
  o.x += (o.god.x - o.x) * k
  o.y += (o.god.y - o.y) * k
  o.z += (o.god.z - o.z) * k
}

const flingOf = (c) => ({ x: Number(c?.vx) || 0, y: Number(c?.vy) || 0, z: Number(c?.vz) || 0, by: c?.by || null, t: 0 })

// Animals, rides and the car: one step of being held or flying. half: how
// far its sides are from its middle. -> 'held', 'air', or the speed it hit
// the ground with.
function moveThing(s, o, dt, half = 0.4) {
  if (o.god) {
    follow(o, dt)
    return 'held'
  }
  const f = o.fling
  f.t += dt
  f.y -= GRAVITY * dt
  const steps = Math.max(1, Math.ceil((Math.hypot(f.x, f.y, f.z) * dt) / 0.4))
  for (let i = 0; i < steps; i++) {
    const h = dt / steps
    for (const axis of ['x', 'z']) {
      const to = { x: o.x, z: o.z }
      to[axis] += f[axis] * h
      const edge = { ...to }
      edge[axis] += Math.sign(f[axis]) * half
      if (s._solid(Math.floor(edge.x), Math.floor(o.y + 0.6), Math.floor(edge.z))) f[axis] *= -0.2
      else o[axis] = to[axis]
    }
    const ny = o.y + f.y * h
    const g = f.y <= 0 ? groundBelow(s, o.x, o.y + 0.05, o.z) : null
    const splash = wet(s, o)
    if ((g !== null && ny <= g) || splash || ny < BOTTOM || f.t > FLING_MAX_S) {
      if (g !== null && ny <= g) o.y = g
      const speed = splash ? 0 : Math.hypot(f.x, f.y, f.z)
      delete o.fling
      return speed
    }
    if (f.y > 0 && s._solid(Math.floor(o.x), Math.floor(ny + 1.8), Math.floor(o.z))) f.y = 0
    else o.y = ny
  }
  return 'air'
}

// A ride (Vehicles.js, GoKart.js). -> true while the hand has it.
export function godRide(s, v, dt) {
  if (!v.god && !v.fling) return false
  moveThing(s, v, dt, 0.9)
  v.speed = 0
  v.vy = 0
  return true
}

// An animal (PlayAnimals.update, the host). -> true while the hand has it.
export function godAnimal(s, a, dt) {
  if (!a.god && !a.fling) return false
  const how = moveThing(s, a, dt)
  a.groundY = a.y
  a.hurt = 0
  a.walk += dt * 14
  a.legs?.forEach((leg, i) => { leg.rotation.x = (i % 2 ? 1 : -1) * Math.sin(a.walk) * 0.7 })
  a.group.position.set(a.x * s.B, a.y * s.B, a.z * s.B)
  // Runs off once it's down.
  if (typeof how === 'number' && !a.tamed) a.flee = 3
  return true
}

// How much of a zombie's health a landing at this speed takes (0..1).
export function landingShare(speed) {
  return Math.max(0, Math.min(1, (speed - SAFE_SPEED) / KILL_SPEED))
}

function hurtByLanding(s, z, speed, by) {
  const share = landingShare(speed) * (z.boss ? 0.5 : 1)
  if (share > 0 && z.health > 0) s.damageZombie(z, Math.ceil((z.maxHealth || z.health) * share), null, by && s.net && by !== s.net.playerId ? by : null)
}

// A zombie (SurvivalZombies._updateZombie, the host). -> true while the
// hand has it.
export function godZombie(s, z, dt) {
  if (!z.god && !z.fling) return false
  z.onGround = false
  z.vx = 0
  z.vy = 0
  z.vz = 0
  z.skel?.update(dt)
  if (z.god) follow(z, dt)
  else {
    const f = z.fling
    f.t += dt
    f.y -= GRAVITY * dt
    let hit = 0
    const steps = Math.max(1, Math.ceil((Math.hypot(f.x, f.y, f.z) * dt) / 0.4))
    for (let i = 0; i < steps && !hit; i++) {
      const h = dt / steps
      for (const axis of ['x', 'z']) {
        if (s._moveZombieAxis(z, axis, f[axis] * h)) {
          // A wall hurts too, and it drops down it.
          hurtByLanding(s, z, Math.abs(f[axis]), f.by)
          f[axis] *= -0.2
        }
      }
      if (s._moveZombieAxis(z, 'y', f.y * h)) {
        if (f.y <= 0) hit = Math.hypot(f.x, f.y, f.z)
        else f.y = 0
      }
    }
    if (z.y < BOTTOM - 16) {
      z.lost = true
      z.health = 0
      delete z.fling
    } else if (hit || wet(s, z) || f.t > FLING_MAX_S) {
      delete z.fling
      z.onGround = true
      if (hit) hurtByLanding(s, z, hit, f.by)
    }
  }
  // Kicking about in the air.
  const air = !!(z.god || z.fling)
  z.group.position.set(z.x * s.B, z.y * s.B, z.z * s.B)
  z.group.rotation.z = air ? Math.sin(performance.now() / 110 + z.id) * 0.22 : 0
  return true
}

// Me, in the hand or flying (BuildTryMode). held -> true: no walking.
export function godHoldsMe(s, pos, vel, dt) {
  if (!s.godHeld) return false
  const me = { x: pos.x, y: pos.y, z: pos.z, god: s.godHeld }
  follow(me, dt)
  pos.set(me.x, me.y, me.z)
  vel.set(0, 0, 0)
  return true
}

// Thrown: keeps going sideways until I land (or it's been long enough).
export function godThrowsMe(s, tm, dt) {
  const f = s.godFling
  if (!f) return
  f.t += dt
  const p = tm.pos
  if ((f.t > 0.15 && tm.onGround) || f.t > FLING_MAX_S || s.bm._cellIsLiquid(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z))) {
    s.godFling = null
    return
  }
  tm.vel.x = f.x
  tm.vel.z = f.z
}

// --- what the server hands over (OwnerPowers.applyOwnerDeliveries) ---

function ridesOf(s) {
  return [...(s.vehicles?.list || []), ...(s.kart?.group ? [s.kart] : [])]
}

function letGo(o) {
  if (!o?.god) return
  delete o.god
  o.fling = flingOf(null)
}

// The spot the hand wants my thing at now (or null: it holds nothing of mine).
export function applyGod(s, g) {
  const key = g ? `${g.t}:${g.id}:${g.i || 0}` : ''
  const was = s._god
  if (was && was.key !== key) {
    // Gone without a 'drop' (the owner left): it just falls.
    if (was.me) {
      if (s.godHeld) dropMe(s, null)
    } else letGo(was.obj)
    s._god = null
  }
  if (!g) return
  const spot = { x: Number(g.x) || 0, y: Number(g.y) || 0, z: Number(g.z) || 0 }
  if (g.t === 'p') {
    if (s.dead || s.spectating) return
    if (!s.godHeld) {
      s.kart?.leave()
      s.vehicles?.leave(true)
      s.passenger?.leave?.()
      s._message(t('godHeldYou'), 3)
    }
    s.godFling = null
    s.godHeld = spot
    s._god = { key, me: true }
    return
  }
  let obj = s._god?.obj
  if (!obj) {
    if (g.t === 'z') obj = s.zombies.find((z) => z.id === Number(g.id))
    else if (g.t === 'a') obj = s.animals?.list.find((a) => a.netId === g.id && !a.dying)
    else if (g.t === 'v') {
      obj = ridesOf(s)[g.i || 0]
      // Whoever sits in it gets out first.
      if (obj && obj === s.kart) s.kart.leave()
      else if (obj && obj === s.vehicles?.riding) s.vehicles.leave(true)
    } else if (g.t === 'c') obj = liftCar(s, String(g.id))
    if (!obj) return
    if (g.t === 'z') {
      if (obj.bubble) s.bubbles?.pop(obj, true)
      delete obj.roped
      obj.rise = 0
      if (obj.under) obj.dug = true
    }
    s._god = { key, obj }
  }
  delete obj.fling
  obj.god = spot
}

function dropMe(s, c) {
  const tm = s.bm.tryMode
  s.godHeld = null
  // Never let go inside a wall.
  for (let i = 0; i < 64 && tm._hits(tm.pos.x, tm.pos.y, tm.pos.z); i++) tm.pos.y += 1
  const f = flingOf(c)
  tm.vel?.set(f.x, f.y, f.z)
  tm.onGround = false
  s.godFling = f
}

// 'drop': let go there, flying off.
export function godDrop(s, c) {
  const key = `${c.t}:${c.id}:${c.i || 0}`
  if (s._god?.key !== key) applyGod(s, c)
  const held = s._god
  if (held?.key !== key) return
  s._god = null
  if (held.me) {
    dropMe(s, c)
    return
  }
  const o = held.obj
  delete o.god
  for (let i = 0; i < 64 && s._solid(Math.floor(o.x), Math.floor(o.y + 0.1), Math.floor(o.z)); i++) o.y = Math.floor(o.y) + 1
  o.fling = flingOf(c)
}

// The server link closed (or the game ended).
export function endGod(s) {
  if (s._god?.obj) letGo(s._god.obj)
  s._god = null
  s.godHeld = null
  s.godFling = null
  if (s.godCar) removeCar(s)
}

// --- a parked city car in the air ---

// The blocks of the car whose cabin starts at "x_y_z", or null.
export function carBlocks(s, id) {
  const [x, y, z] = id.split('_').map(Number)
  const car = s.carAlarms?.findCar(x, y, z)
  if (!car) return null
  const [x0, cy, z0] = car.key.split(',').map(Number)
  const x1 = Math.round(car.x * 2 - x0 - 1)
  const z1 = Math.round(car.z * 2 - z0 - 1)
  // The body is one block longer than the cabin at each end.
  const ax = car.alongX ? 1 : 0
  const az = car.alongX ? 0 : 1
  const cells = []
  for (let bx = x0 - ax; bx <= x1 + ax; bx++) for (let bz = z0 - az; bz <= z1 + az; bz++) {
    const body = s.bm.getBlockAt(bx, cy - 1, bz)
    if (body && /concrete$/.test(body)) cells.push([bx, cy - 1, bz, body])
    if (s.bm.getBlockAt(bx, cy, bz) === CAR_GLASS) cells.push([bx, cy, bz, CAR_GLASS])
  }
  const mx = x0 - ax
  const mz = z0 - az
  const w = x1 - x0 + 1 + ax * 2
  const d = z1 - z0 + 1 + az * 2
  return { x: mx + w / 2, y: cy - 1, z: mz + d / 2, w, d, world: cells, cells: cells.map(([bx, by, bz, b]) => [bx - mx, by - cy + 1, bz - mz, b]) }
}

// Puts blocks in (or takes them out, b '') here and for everyone.
export function editBlocks(s, list) {
  s._applyRemoteEdits(list)
  for (const e of list) s._recordEdit(e.x, e.y, e.z, e.b)
}

// The host: out of the world, into the hand.
function liftCar(s, id) {
  const car = carBlocks(s, id)
  if (!car) return null
  if (s.godCar) settleCar(s, 0)
  editBlocks(s, car.world.map(([x, y, z]) => ({ x, y, z, b: '' })))
  s.godCar = { x: car.x, y: car.y, z: car.z, w: car.w, d: car.d, cells: car.cells, group: carModel(s, car) }
  placeCar(s)
  return s.godCar
}

function carModel(s, car) {
  const B = s.B
  const group = new THREE.Group()
  for (const [dx, dy, dz, b] of car.cells) {
    // (The game's own block shapes and pictures - shared, never disposed.)
    const parts = s.bm._heldBlockParts?.(b)
    if (!parts) continue
    const m = new THREE.Mesh(parts.geometry, parts.material)
    m.position.set((dx + 0.5 - car.w / 2) * B, (dy + 0.5) * B, (dz + 0.5 - car.d / 2) * B)
    group.add(m)
  }
  s.bm.scene.add(group)
  return group
}

function placeCar(s) {
  const c = s.godCar
  c.group.position.set(c.x * s.B, c.y * s.B, c.z * s.B)
}

function removeCar(s) {
  s.godCar?.group.removeFromParent()
  s.godCar = null
}

// Down it goes: its blocks into the first free room from there up, and
// the zombies under it are hurt.
function settleCar(s, speed, by = null) {
  const c = s.godCar
  removeCar(s)
  const mx = Math.round(c.x - c.w / 2)
  const mz = Math.round(c.z - c.d / 2)
  let my = Math.round(c.y)
  const free = (y) => c.cells.every(([dx, dy, dz]) => {
    const b = s.bm.getBlockAt(mx + dx, y + dy, mz + dz)
    return !b || s.bm._cellIsLiquid(mx + dx, y + dy, mz + dz)
  })
  for (let i = 0; i < 64 && !free(my); i++) my++
  if (free(my)) editBlocks(s, c.cells.map(([dx, dy, dz, b]) => ({ x: mx + dx, y: my + dy, z: mz + dz, b })))
  // Nobody is left standing inside it.
  const tm = s.bm.tryMode
  if (!s.spectating) for (let i = 0; i < 4 && tm._hits(tm.pos.x, tm.pos.y, tm.pos.z); i++) tm.pos.y += 1
  if (speed > SAFE_SPEED) {
    for (const z of [...s.zombies]) if (Math.hypot(z.x - c.x, z.z - c.z) < CRUSH_R && Math.abs(z.y - c.y) < 3) hurtByLanding(s, z, speed + 8, by)
  }
}

// Every frame (BuildSurvival): the host moves it, the others follow.
export function updateGodCar(s, dt) {
  const c = s.godCar
  if (!c) return
  if (c.mirror) {
    const k = 1 - Math.exp(-12 * dt)
    c.x += (c.mirror.x - c.x) * k
    c.y += (c.mirror.y - c.y) * k
    c.z += (c.mirror.z - c.z) * k
  } else {
    if (!c.god && !c.fling) c.fling = flingOf(null)
    const by = c.fling?.by
    const how = moveThing(s, c, dt, Math.min(c.w, c.d) / 2)
    if (typeof how === 'number') {
      settleCar(s, how, by)
      return
    }
  }
  placeCar(s)
}

// PlayNet: what the host sends, and the others' copy of it.
export function carSnapshot(s) {
  const c = s.godCar
  if (!c) return null
  return { x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2), w: c.w, d: c.d, c: c.cells.map((e) => e.join('_')) }
}

export function applyCar(s, d) {
  if (!d || !Array.isArray(d.c)) {
    if (s.godCar) removeCar(s)
    return
  }
  const spot = { x: Number(d.x) || 0, y: Number(d.y) || 0, z: Number(d.z) || 0 }
  if (!s.godCar) {
    const cells = d.c.slice(0, 60).map((e) => {
      const m = /^(\d+)_(\d+)_(\d+)_([a-z0-9]+)$/.exec(String(e))
      return m && s.bm.knowsBlock(m[4]) ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4]] : null
    }).filter(Boolean)
    const car = { ...spot, w: Number(d.w) || 1, d: Number(d.d) || 1, cells }
    s.godCar = { ...car, group: carModel(s, car) }
  }
  s.godCar.mirror = spot
}

// I run the game now (SurvivalNet._onHostChange): a car in the air is mine
// to put down.
export function adoptCar(s, isHost) {
  if (s.godCar && isHost) delete s.godCar.mirror
}

// --- the owner's side ---

export class GodHand {
  constructor(survival, net) {
    this.s = survival
    this.net = net
    this.on = false
    this.held = null // { t, id, i, obj, half }
    this.dist = 8
    this._el = document.createElement('div')
    this._el.id = 'god-hand'
    this._el.hidden = true
    this._el.innerHTML = `
      <i id="god-hand-dot" aria-hidden="true"></i>
      <div id="god-hand-bar">
        <b id="god-hand-what" aria-live="polite"></b>
        <span class="god-hand-keys"></span>
        <div class="god-hand-btns">
          <button type="button" data-god="main"></button>
          <button type="button" data-god="drop"></button>
          <button type="button" data-god="near">−</button>
          <button type="button" data-god="far">+</button>
          <button type="button" data-god="off"></button>
        </div>
      </div>`
    const btn = (id) => this._el.querySelector(`[data-god="${id}"]`)
    btn('drop').textContent = t('godDrop')
    btn('off').textContent = t('ownerDone')
    btn('near').setAttribute('aria-label', t('godNearer'))
    btn('far').setAttribute('aria-label', t('godFarther'))
    this._el.querySelector('.god-hand-keys').textContent = t('godKeys')
    this._el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-god]')
      if (!b) return
      const act = b.dataset.god
      if (act === 'main') this.click(0)
      else if (act === 'drop') this.release(false)
      else if (act === 'near') this.wheel(60)
      else if (act === 'far') this.wheel(-60)
      else this.toggle(false)
    })
    // Taps on it never look round or shoot.
    for (const ev of ['pointerdown', 'touchstart']) this._el.querySelector('#god-hand-bar').addEventListener(ev, (e) => e.stopPropagation(), { passive: true })
    document.body.appendChild(this._el)
  }

  toggle(on = !this.on) {
    if (this.on && !on) this.release(false)
    this.on = on
    this._el.hidden = !on
    this._show()
  }

  dispose() {
    this.held = null
    this.toggle(false)
    this._el.remove()
  }

  _show() {
    const what = this.held ? t('godHolding', { what: this.held.name }) : t('godAim')
    this._el.querySelector('#god-hand-what').textContent = what
    this._el.querySelector('[data-god="main"]').textContent = t(this.held ? 'godThrow' : 'godGrab')
    this._el.querySelector('[data-god="drop"]').disabled = !this.held
  }

  // A mouse button while it's on (BuildInput). -> true: it was for the hand.
  click(button) {
    if (!this.on) return false
    if (button === 2) this.release(false)
    else if (button === 0) {
      if (this.held) this.release(true)
      else this.grab()
    }
    return true
  }

  // Nearer (down) or farther (up). -> true: it was for the hand.
  wheel(delta) {
    if (!this.on) return false
    this.dist = Math.max(NEAR, Math.min(FAR, this.dist - Math.sign(delta) * Math.min(2, Math.abs(delta) / 30)))
    return true
  }

  _ray() {
    const cam = this.s.bm.camera
    cam.updateMatrixWorld()
    return { from: cam.getWorldPosition(new THREE.Vector3()).divideScalar(this.s.B), dir: cam.getWorldDirection(new THREE.Vector3()) }
  }

  // How far the first real block is that way (blocks), and which.
  // Starting inside one (flying through a wall) doesn't count.
  _wall({ from, dir }, max) {
    const bm = this.s.bm
    let out = false
    for (let d = 0; d < max; d += 0.15) {
      const x = Math.floor(from.x + dir.x * d)
      const y = Math.floor(from.y + dir.y * d)
      const z = Math.floor(from.z + dir.z * d)
      const b = bm.getBlockAt(x, y, z)
      const solid = b && !bm._chunks.isLiquid(b)
      if (!solid) out = true
      else if (out) return { d, cell: [x, y, z] }
    }
    return { d: max, cell: null }
  }

  // The nearest thing under the dot.
  aim() {
    const s = this.s
    const look = this._ray()
    const wall = this._wall(look, REACH)
    const ray = new THREE.Ray(look.from, look.dir)
    const box = new THREE.Box3()
    const hit = new THREE.Vector3()
    let best = null
    const test = (o, half, height, what) => {
      box.min.set(o.x - half - AIM_SLACK, o.y - AIM_SLACK, o.z - half - AIM_SLACK)
      box.max.set(o.x + half + AIM_SLACK, o.y + height + AIM_SLACK, o.z + half + AIM_SLACK)
      if (!ray.intersectBox(box, hit)) return
      const d = hit.distanceTo(look.from)
      if (d < wall.d + 0.6 && d < (best?.d ?? REACH)) best = { ...what(), obj: o, half: height / 2, d }
    }
    for (const z of s.zombies) if (z.health > 0) test(z, s.zombieHalf * (z.size || 1), s.zombieHeight * (z.size || 1), () => ({ t: 'z', id: String(z.id), name: t(z.boss ? 'ownerBoss' : 'godZombie') }))
    for (const a of s.animals?.list || []) if (!a.dying && !a.ridden) test(a, 0.5, 1, () => ({ t: 'a', id: a.netId, name: t('godAnimal') }))
    for (const [pid, p] of this.net.players) {
      if (!p.seen) continue
      if (!p.dead) test(p, 0.35, 2, () => ({ t: 'p', id: pid, name: p.nick || 'Survivor' }))
      ;(p.vehicles || []).forEach((v, i) => test(v, 1.1, 1.6, () => ({ t: 'v', id: pid, i, name: t('godRide') })))
    }
    if (!best && wall.cell) {
      const car = s.carAlarms?.findCar(...wall.cell)
      if (car) {
        const id = car.key.replaceAll(',', '_')
        const c = carBlocks(s, id)
        if (c) best = { t: 'c', id, name: t('godCar'), obj: null, half: 1, d: wall.d }
      }
    }
    return best
  }

  grab() {
    const got = this.aim()
    if (!got) {
      this.s._message(t('godNothing'), 2)
      return false
    }
    this.dist = Math.max(NEAR, Math.min(FAR, got.d + 0.5))
    this.held = { i: 0, at: performance.now(), ...got }
    this._show()
    return true
  }

  // Where the thing hangs now: its feet, in blocks.
  spot() {
    const look = this._ray()
    const d = Math.max(1.5, Math.min(this.dist, this._wall(look, this.dist + 1).d - 0.8))
    const p = { x: look.from.x + look.dir.x * d, y: look.from.y + look.dir.y * d - this.held.half, z: look.from.z + look.dir.z * d }
    for (let i = 0; i < 4 && this.s._solid(Math.floor(p.x), Math.floor(p.y + 0.05), Math.floor(p.z)); i++) p.y = Math.floor(p.y + 0.05) + 1
    return p
  }

  _cmd(k, extra) {
    const { t: kind, id, i } = this.held
    const p = this.spot()
    const r = (n) => Math.round(n * 100) / 100
    return { k, t: kind, id, i, x: r(p.x), y: r(p.y), z: r(p.z), ...extra }
  }

  // With each sync (PlayNet): what I hold and where, or null.
  command() {
    if (!this.held) return null
    if (this._gone()) {
      this.held = null
      this._show()
      return null
    }
    return this._cmd('hold')
  }

  // The thing died or left.
  _gone() {
    const { t: kind, id, i, obj, at } = this.held
    const s = this.s
    if (kind === 'p') return !this.net.players.has(id) || this.net.players.get(id).dead
    if (kind === 'v') return !this.net.players.get(id)?.vehicles?.[i]
    if (kind === 'z') return !s.zombies.includes(obj) || obj.health <= 0
    if (kind === 'a') return !s.animals?.list.includes(obj) || obj.dying
    // A car takes a moment to come off the ground.
    return !s.godCar && performance.now() - at > 4000
  }

  release(thrown) {
    if (!this.held) return
    const { dir } = this._ray()
    this.net.ownerCommand(this._cmd('drop', thrown ? { vx: dir.x * THROW_SPEED, vy: dir.y * THROW_SPEED + THROW_UP, vz: dir.z * THROW_SPEED } : { vx: 0, vy: 0, vz: 0 }))
    this.held = null
    this._show()
  }

  // Just before each frame is drawn: what I hold sits in my hand at once,
  // not a sync later.
  place() {
    const h = this.held
    if (!h) return
    const o = h.t === 'c' ? this.s.godCar : h.t === 'v' ? this.net.players.get(h.id)?.vehicles?.[h.i] : h.obj
    if (!o?.group) return
    const p = this.spot()
    const B = this.s.B
    o.x = p.x
    o.y = p.y
    o.z = p.z
    o.group.position.set(p.x * B, p.y * B, p.z * B)
  }
}
