// Scout Drone (ten-ideas batch 6, 2026-11-29; Gaymi: "you fly it; your
// body stays still (zombies can still hit it); press the key again to come
// back"). A free gadget in every normal game: the drone key (L) or the
// phone's drone button sends your view up into a little drone.
//
//   - You steer it like Spectate's free camera (WASD / the stick, Space or
//     Jump up, Shift or Crouch down, mouse / finger to look), but it can't
//     fly through blocks and stays within RANGE blocks of your body.
//   - Your body stands where you left it, drawn so you can watch it, and
//     zombies still chase and bite it (bodyPos() is your body, not the
//     drone). No shooting or using things while you fly.
//   - Zombies the drone sees get a red marker, unopened Loot Chests and
//     rare items on the ground a gold one. Markers show through walls and
//     stay MARK_S seconds after they were last seen, landed or not.
//   - The battery lasts BATTERY_S seconds of flying and charges back while
//     the drone is home. It can't take off under MIN_START.
//   - A zombie that reaches it knocks it about (HP hits = down). Down, or
//     out of battery, it comes home on its own and needs a full charge.
//
// Only you see the drone and its markers (no server sync). Not in the
// fighter modes (party.ext.throwHit - Deathmatch and friends), Couch
// Co-op or while spectating. Owned by BuildSurvival (`drone`); BuildMode
// runs update() / after() instead of the walking frame while it's up.
//
// All numbers are guesses.
import * as THREE from 'three'
import { getKeyFor } from './Keybinds.js'
import { t } from './i18n.js'
import { LootMarks } from './LootMarks.js'

export const BATTERY_S = 40 // seconds of flying on a full charge
const CHARGE_S = 30 // seconds from empty to full, landed
const MIN_START = 0.25 // battery needed to take off
const SPEED = 9 // blocks per second
const FAST = 1.8 // holding Ctrl or Run
export const RANGE = 40 // blocks from your body
const LIFT = 2.6 // starts this far above your feet
export const HP = 3 // zombie hits before it goes down
const HIT_COOL_S = 1 // seconds between zombie hits
const HIT_R = 1.3 // blocks: how close a zombie must be to swat it
const HIT_UP = 2.7 // blocks above a zombie's feet it can reach
const SEE_R = 22 // blocks: zombies the drone marks
const LOOT_R = 16 // blocks: chests / drops the drone marks
export const MARK_S = 20 // seconds a marker stays after it was seen
const MAX_MARKS = 24
const SCAN_S = 0.5 // seconds between looks
const RADIUS = 0.3 // the drone's size for bumping into blocks
const ZOMBIE_COLOR = 0xff4040
const LOOT_COLOR = 0xffd34d

let markTex = null
// A downward arrow with a dark edge, drawn once.
function markTexture() {
  if (markTex) return markTex
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  g.beginPath()
  g.moveTo(10, 12)
  g.lineTo(54, 12)
  g.lineTo(32, 54)
  g.closePath()
  g.fillStyle = '#ffffff'
  g.strokeStyle = 'rgba(0,0,0,0.75)'
  g.lineWidth = 5
  g.stroke()
  g.fill()
  markTex = new THREE.CanvasTexture(c)
  return markTex
}

export class ScoutDrone {
  constructor(survival) {
    this.s = survival
    this.active = false
    this.battery = 1 // 0..1
    this.hp = HP
    this.pos = new THREE.Vector3() // blocks
    this._vel = new THREE.Vector3()
    this._hitCool = 0
    this._scanIn = 0
    this._marks = new Map() // key -> { kind, x, y, z, until, z: zombie? }
    this._sprites = []
    this.t = 0
    this._hud = null
  }

  // Why the drone can't go up right now (an i18n key), or '' if it can.
  _blocked() {
    const s = this.s
    if (!s.active || s.dead) return 'droneNo'
    if (s.party?.ext?.throwHit || s.couch?.joined || s.spectating || s.bm.spectate?.active) return 'droneNoHere'
    if (s._ride) return 'droneNoHere'
    if (this.battery < MIN_START) return 'droneLow'
    return ''
  }

  toggle() {
    if (this.active) return this.land()
    const why = this._blocked()
    if (why) return this.s._message(t(why))
    this.launch()
  }

  launch() {
    const s = this.s
    const bm = s.bm
    const p = bm.tryMode.pos
    // Out of the go-kart / vehicle first (like Spectate).
    s.kart?.leave()
    s.vehicles?.leave(true)
    this.active = true
    this.hp = HP
    this._hitCool = 0
    this._vel.set(0, 0, 0)
    this.pos.set(p.x, p.y + LIFT, p.z)
    // Not inside a ceiling: as high as it fits, up to LIFT.
    for (let up = 0.4; up <= LIFT; up += 0.2) {
      if (this._solid(p.x, p.y + up + 1.62, p.z)) {
        this.pos.y = p.y + Math.max(1.62, up + 1.62 - 0.4)
        break
      }
    }
    this._look = { yaw: bm._yaw, pitch: bm._pitch }
    bm.tryMode.setAim?.(false)
    bm.tryMode.vel?.set(0, 0, 0)
    this._scanIn = 0
    this._showHud(true)
    document.body.classList.add('play-drone')
    s._message(t('droneUp'), 3)
  }

  // Back to your body. why: '' you pressed the key, 'down' knocked down,
  // 'flat' out of battery.
  land(why = '') {
    if (!this.active) return
    const s = this.s
    const bm = s.bm
    this.active = false
    const p = bm.tryMode.pos
    bm.camera.position.set(p.x * s.B, (p.y + (bm.tryMode._eye || 1.62)) * s.B, p.z * s.B)
    if (this._look) {
      bm._yaw = this._look.yaw
      bm._pitch = this._look.pitch
    }
    // Down or flat: it needs to charge all the way first.
    if (why) this.battery = Math.min(this.battery, 0)
    this._showHud(false)
    document.body.classList.remove('play-drone')
    if (why === 'down') s._message(t('droneDown'), 3)
    else if (why === 'flat') s._message(t('droneFlat'), 3)
    else if (why !== 'quiet') s._message(t('droneBack'))
  }

  onKey(code) {
    if (code === getKeyFor('drone')) this.toggle()
  }

  _solid(x, y, z) {
    return this.s.bm._cellSolidTop(Math.floor(x), Math.floor(y), Math.floor(z)) > 0
  }

  // Would the drone (a small box round pos) be inside a block here?
  _hits(x, y, z) {
    for (const ox of [-RADIUS, RADIUS]) for (const oy of [-RADIUS, RADIUS]) for (const oz of [-RADIUS, RADIUS]) {
      if (this._solid(x + ox, y + oy, z + oz)) return true
    }
    return false
  }

  // BuildMode, instead of the walking frame: fly the drone and put the
  // camera in it. The game's own frame (survival.update) runs after.
  update(dt, keys) {
    const s = this.s
    const bm = s.bm
    const tm = bm.tryMode
    dt = Math.min(dt, 0.1)
    if (!s.active || s.dead || s.spectating) return this.land('quiet')
    // The pause screen (or the weapon picker) is open: the drone hovers,
    // the battery waits, and its overlay steps aside.
    const paused = bm.menuOpen || bm.pickerOpen
    this._hud?.classList.toggle('paused', !!paused)
    if (paused) {
      this._vel.set(0, 0, 0)
      return this.after()
    }
    this.battery -= dt / BATTERY_S
    if (this.battery <= 0) {
      this.battery = 0
      return this.land('flat')
    }
    const cam = bm.camera
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion)
    const dir = new THREE.Vector3()
    if (keys.has(getKeyFor('moveForward')) || keys.has('KeyW')) dir.add(forward)
    if (keys.has(getKeyFor('moveBack')) || keys.has('KeyS')) dir.sub(forward)
    if (keys.has(getKeyFor('moveRight')) || keys.has('KeyD')) dir.add(right)
    if (keys.has(getKeyFor('moveLeft')) || keys.has('KeyA')) dir.sub(right)
    const stick = bm._touchMove || bm._padMove
    if (stick) dir.addScaledVector(forward, stick.y).addScaledVector(right, stick.x)
    if (keys.has('Space') || keys.has(getKeyFor('jump'))) dir.y += 1
    if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has(getKeyFor('crouch'))) dir.y -= 1
    if (dir.lengthSq() > 1) dir.normalize()
    // (Shift is down, so fast is Ctrl - like Spectate - or a full stick.)
    const fast = keys.has('ControlLeft') || stick?.run
    this._vel.lerp(dir.multiplyScalar(SPEED * (fast ? FAST : 1)), 1 - Math.exp(-8 * dt))
    // Move one axis at a time so it slides along walls - and stops at the
    // end of its leash to your body.
    const p = this.pos
    const body = tm.pos
    const far = () => Math.hypot(p.x - body.x, p.y - body.y, p.z - body.z)
    for (const ax of ['x', 'y', 'z']) {
      const old = p[ax]
      const was = far()
      p[ax] = old + this._vel[ax] * dt
      if (this._hits(p.x, p.y, p.z) || (far() > RANGE && far() > was)) {
        p[ax] = old
        this._vel[ax] = 0
      }
    }
    // Your body was carried off (knocked, teleported): the drone comes home.
    if (far() > RANGE + 4) return this.land()
    this._swats(dt)
    if (!this.active) return
    this._scan(dt)
    // Your body: standing still, drawn so you can keep an eye on it.
    tm.vel?.set(0, 0, 0)
    tm._updateBody?.(dt)
    tm._drawMap?.(performance.now())
    this.after()
    this._hudTick()
  }

  // The camera sits in the drone (again, after the game's frame).
  after() {
    if (!this.active) return
    const B = this.s.B
    this.s.bm.camera.position.set(this.pos.x * B, this.pos.y * B, this.pos.z * B)
  }

  // Zombies reaching up at the drone.
  _swats(dt) {
    this._hitCool -= dt
    if (this._hitCool > 0) return
    const p = this.pos
    for (const z of this.s.zombies) {
      if (!z.group || z.rise || z.health <= 0) continue
      if (Math.hypot(z.x - p.x, z.z - p.z) > HIT_R) continue
      const up = p.y - z.y
      if (up < 0 || up > HIT_UP) continue
      this.hp--
      this._hitCool = HIT_COOL_S
      // Knocked away and up a little.
      const dx = p.x - z.x
      const dz = p.z - z.z
      const d = Math.hypot(dx, dz) || 1
      this._vel.set((dx / d) * 8, 3, (dz / d) * 8)
      this._hud?.classList.remove('hit')
      void this._hud?.offsetWidth
      this._hud?.classList.add('hit')
      if (this.hp <= 0) return this.land('down')
      return
    }
  }

  // What the drone sees: zombies near it, chests and rare drops.
  _scan(dt) {
    this._scanIn -= dt
    if (this._scanIn > 0) return
    this._scanIn = SCAN_S
    const s = this.s
    const p = this.pos
    const until = this.t + MARK_S
    for (const z of s.zombies) {
      if (!z.group || z.health <= 0) continue
      if (Math.hypot(z.x - p.x, z.z - p.z) > SEE_R || Math.abs(z.y - p.y) > SEE_R) continue
      this._marks.set(z, { kind: 'zombie', zombie: z, until })
    }
    // (Loot Glow's own chest search, LootMarks.js - 16 blocks round.)
    const chests = LootMarks.prototype._scan.call({ s }, p)
    for (const [x, y, z] of chests) {
      if (Math.hypot(x - p.x, z - p.z) > LOOT_R) continue
      const key = `${x},${y},${z}`
      if (s._chestsUsed?.has(key)) continue
      this._marks.set('c' + key, { kind: 'chest', key, x: x + 0.5, y: y + 1, z: z + 0.5, until })
    }
    for (const d of s._drops?.list || []) {
      if (d.kind !== 'item' || !LootMarks.prototype._rare(d.type)) continue
      if (Math.hypot(d.x - p.x, d.z - p.z) > LOOT_R) continue
      this._marks.set(d, { kind: 'drop', drop: d, until })
    }
  }

  // Every frame of a game (BuildSurvival.update): charging, and the markers.
  tick(dt) {
    dt = Math.min(dt, 0.1)
    this.t += dt
    if (!this.active && this.battery < 1) this.battery = Math.min(1, this.battery + dt / CHARGE_S)
    this._drawMarks()
  }

  _sprite(i) {
    if (this._sprites[i]) return this._sprites[i]
    const mat = new THREE.SpriteMaterial({ map: markTexture(), color: ZOMBIE_COLOR, transparent: true, depthTest: false, depthWrite: false })
    const sp = new THREE.Sprite(mat)
    sp.renderOrder = 20
    sp.frustumCulled = false
    this.s.bm.scene.add(sp)
    this._sprites[i] = sp
    return sp
  }

  _drawMarks() {
    const s = this.s
    const B = s.B
    const drops = s._drops?.list
    let n = 0
    for (const [k, m] of this._marks) {
      // Gone: dead zombie, opened chest, picked-up drop, or just old.
      const gone = m.until < this.t ||
        (m.kind === 'zombie' && (m.zombie.health <= 0 || !s.zombies.includes(m.zombie))) ||
        (m.kind === 'chest' && (s._chestsUsed?.has(m.key) || s.bm._blocks.get(m.key) !== 'lootchest')) ||
        (m.kind === 'drop' && !drops?.includes(m.drop))
      if (gone) {
        this._marks.delete(k)
        continue
      }
      if (n >= MAX_MARKS) continue
      const at = m.kind === 'zombie' ? { x: m.zombie.x, y: m.zombie.y + 2.7, z: m.zombie.z } : m.kind === 'drop' ? { x: m.drop.x, y: m.drop.y + 1, z: m.drop.z } : { x: m.x, y: m.y + 0.6, z: m.z }
      const sp = this._sprite(n++)
      sp.visible = true
      sp.material.color.setHex(m.kind === 'zombie' ? ZOMBIE_COLOR : LOOT_COLOR)
      // Fades out over its last 3 seconds; bobs a little.
      sp.material.opacity = Math.min(1, (m.until - this.t) / 3)
      sp.scale.setScalar(0.7 * B)
      sp.position.set(at.x * B, (at.y + Math.sin(this.t * 4) * 0.12) * B, at.z * B)
    }
    for (let i = n; i < this._sprites.length; i++) this._sprites[i].visible = false
    this.shown = n
  }

  _showHud(on) {
    if (on && !this._hud) {
      const el = document.createElement('div')
      el.id = 'drone-hud'
      el.innerHTML = `
        <div class="drone-corner tl"></div><div class="drone-corner tr"></div>
        <div class="drone-corner bl"></div><div class="drone-corner br"></div>
        <div class="drone-bar">
          <span class="drone-title"></span>
          <span class="drone-batt"><i></i></span>
          <span class="drone-hp"></span>
          <span class="drone-range"></span>
        </div>
        <div class="drone-hint"></div>`
      document.body.appendChild(el)
      this._hud = el
    }
    if (!this._hud) return
    this._hud.style.display = on ? '' : 'none'
    if (on) {
      this._hud.querySelector('.drone-title').textContent = t('droneTitle')
      this._hud.querySelector('.drone-hint').textContent = t('droneHint')
      this._hudTick()
    }
  }

  _hudTick() {
    const el = this._hud
    if (!el) return
    const pct = Math.round(this.battery * 100)
    el.querySelector('.drone-batt i').style.width = pct + '%'
    el.querySelector('.drone-batt').classList.toggle('low', this.battery < 0.2)
    el.querySelector('.drone-hp').textContent = '■'.repeat(Math.max(0, this.hp)) + '□'.repeat(Math.max(0, HP - this.hp))
    const b = this.s.bm.tryMode.pos
    const d = Math.round(Math.hypot(this.pos.x - b.x, this.pos.y - b.y, this.pos.z - b.z))
    el.querySelector('.drone-range').textContent = `${d} / ${RANGE}`
  }

  // A new game, leaving one, or dying.
  clear() {
    if (this.active) this.land('quiet')
    this.battery = 1
    this.hp = HP
    this._marks.clear()
    for (const sp of this._sprites) {
      sp.removeFromParent()
      sp.material.dispose()
    }
    this._sprites = []
    this.shown = 0
  }
}
