// Pie Fight (2026-12-04, fifth 2026-12-03 idea list: "party mode, a pie
// hit covers that player's screen"; "don't ask, pick sensible defaults",
// so every choice here is mine). Plugs into PartyMode (PartyModes.js) as
// its `ext`.
//
// A fenced picnic lawn high in the sky (PF_Y) with hay bales to hide
// behind. Everyone for themselves. The knife becomes a cream pie: Fire
// throws it where you look, in an arc (PIE_SPEED), one every THROW_S.
// A pie that hits someone scores the thrower a point and covers that
// player's screen in cream for SPLAT_S seconds (the cream fades as it
// runs out). While pied you're slow and can't throw (the party's stun:
// pm.stun, stunS = SPLAT_S), and pies fly past you (no piling on). Others
// see a blob of cream on your head. Most pies landed at time up wins.
//
// Each thrower flies their own pie and says what it hit (a guest's hit
// travels like Dodgeball's, `s<who>`; the host checks it). The host's and
// bots' pies show for everyone (the ext snapshot). Real blocks for the
// lawn, fence and hay; meshes for pies and cream. Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { MOB_HEIGHT } from './PlayRules.js'

export const PF_Y = 300
export const ROUND = 120
export const PF_W = 26 // the lawn is PF_W x PF_W
export const SPLAT_S = 3.5
export const THROW_S = 0.8
export const PIE_SPEED = 18
const PIE_R = 0.3
const GRAV = 14
const LIFE = 3
const MAX_SCORE = 999 // the server keeps 0-1000
const BOT_THROW = [1.4, 3]
const BOT_RANGE = 16
const FADE_S = 1.2 // the cream fades over the last this many seconds
const CREAM = 0xfff4dc
// Hay bale stacks (dx, dz from the middle; 2 high): cover to duck behind.
const HAY = [[-6, -6], [6, -6], [-6, 6], [6, 6], [0, -3], [0, 3], [-9, 0], [9, 0], [-3, 9], [3, -9]]

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// A blocky cream pie (a tin, a crust and a cream top), laid out like the
// knife's model so the knife's hands fit it. Meshes only.
export function makePie() {
  const group = new THREE.Group()
  const tilted = new THREE.Group()
  tilted.rotation.x = 0.25
  group.add(tilted)
  const box = (w, h, l, color, y) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0 }))
    m.position.set(0, y, -0.2)
    m.frustumCulled = false
    tilted.add(m)
    return m
  }
  box(0.3, 0.04, 0.3, 0xb8bcc4, 0)
  box(0.27, 0.05, 0.27, 0xd9a35a, 0.04)
  box(0.24, 0.06, 0.24, CREAM, 0.09)
  box(0.05, 0.04, 0.05, 0xd8304a, 0.14) // a cherry
  tilted.scale.setScalar(0.8)
  group.userData.pie = true
  return group
}

export class PartyPie {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.teams = false
    this.stunS = SPLAT_S
    this.pies = [] // { x, y, z, vx, vy, vz, by, life, mine }
    this.shown = [] // the host's pies, on a guest's screen
    this._meshes = []
    this._cream = new Map() // id -> cream blob mesh on their head
    this._lastHit = new Map() // guest id -> clock of their last hit
    this.clock = 0
    this._builtFor = ''
    this._nextAt = 0
    this._pied = false
    this._splat = null
    // The knife looks like a pie while the mode is on.
    const w = this.s?.bm?.game?.weapons
    if (w?.viewmodels?.melee) {
      this._knife = w.viewmodels.melee
      this._pie = makePie()
      this._pie.visible = false
      w.viewmodels.melee = this._pie
      this._redrawHands()
    }
  }

  _redrawHands() {
    const tm = this.s?.bm?.tryMode
    if (tm && tm._gunId === 'melee') tm._gunId = null
  }

  get B() {
    return this.s.B
  }

  gunAllowed(id) {
    return id === 'melee'
  }

  get noThrow() {
    return true
  }

  get handsOnly() {
    return true
  }

  playing() {
    return this.pm.phase === 'play'
  }

  home(me) {
    return { x: Math.round(me.x), y: PF_Y + 1, z: Math.round(me.z) }
  }

  // Inside the fence (blocks).
  inside(x, z) {
    const h = this.pm.home
    const r = PF_W / 2 - 1
    return { x: clamp(x, h.x - r + 0.5, h.x + r + 0.5), z: clamp(z, h.z - r + 0.5, h.z + r + 0.5) }
  }

  // A random open spot on the lawn (not in the hay).
  _open() {
    const h = this.pm.home
    for (let k = 0; k < 20; k++) {
      const x = h.x + 0.5 + (Math.random() - 0.5) * (PF_W - 4)
      const z = h.z + 0.5 + (Math.random() - 0.5) * (PF_W - 4)
      if (!HAY.some(([dx, dz]) => Math.abs(x - (h.x + dx + 0.5)) < 1.2 && Math.abs(z - (h.z + dz + 0.5)) < 1.2)) return { x, z }
    }
    return { x: h.x + 0.5, z: h.z + 0.5 }
  }

  placeBot(b) {
    const p = this._open()
    b.x = b.tx = p.x
    b.z = b.tz = p.z
    b.y = b.ty = PF_Y + 1
    b.vy = 0
    b.throwIn = BOT_THROW[0] + Math.random() * (BOT_THROW[1] - BOT_THROW[0])
  }

  begin(people) {
    this.pies = []
    this._lastHit.clear()
    this.clock = 0
    for (const p of people) this.pm.score[p.id] = 0
  }

  // A pie landed (where the round runs): a point for the thrower.
  onStun(id, by) {
    const pm = this.pm
    if (!by || by === id || pm.phase !== 'play') return
    pm.score[by] = Math.min(MAX_SCORE, (pm.score[by] || 0) + 1)
  }

  _throw(from, dir, by, mine) {
    this.pies.push({ x: from.x, y: from.y, z: from.z, vx: dir.x * PIE_SPEED, vy: dir.y * PIE_SPEED + 2.5, vz: dir.z * PIE_SPEED, by, life: 0, mine })
    try { audioEngine.playSpecial?.('whoosh') } catch { /* no audio */ }
  }

  // Bots (where the round runs) throw at someone in range; a pied bot
  // waits it out.
  run(people, dt = 0) {
    const pm = this.pm
    if (!this.playing() || !pm.home) return
    this.clock += dt
    for (const p of people) {
      const b = p.bot
      if (!b || pm.stunned.has(b.id)) continue
      b.throwIn = (b.throwIn ?? 2) - dt
      if (b.throwIn > 0) continue
      b.throwIn = BOT_THROW[0] + Math.random() * (BOT_THROW[1] - BOT_THROW[0])
      const foes = people.filter((q) => q.id !== b.id && !pm.stunned.has(q.id) && Math.hypot(q.x - b.x, q.z - b.z) < BOT_RANGE)
      const foe = foes[Math.floor(Math.random() * foes.length)]
      if (!foe) continue
      // Aim a little off.
      const tx = foe.x + (Math.random() - 0.5) * 2.4
      const tz = foe.z + (Math.random() - 0.5) * 2.4
      const d = Math.hypot(tx - b.x, tz - b.z) || 1
      const flat = new THREE.Vector3((tx - b.x) / d, 0, (tz - b.z) / d)
      const lift = Math.min(0.5, (d * GRAV) / (2 * PIE_SPEED * PIE_SPEED))
      flat.multiplyScalar(Math.cos(lift)).setY(Math.sin(lift) - 0.15)
      this._throw({ x: b.x, y: b.y + 1.4, z: b.z }, flat.normalize(), b.id, false)
    }
  }

  // Every frame on every screen: my pies (and, where it runs, the bots').
  _fly(dt) {
    const pm = this.pm
    const s = this.s
    const people = pm._people()
    for (const pie of [...this.pies]) {
      pie.life += dt
      pie.vy -= GRAV * dt
      pie.x += pie.vx * dt
      pie.y += pie.vy * dt
      pie.z += pie.vz * dt
      const solid = !!s.bm.getBlockAt(Math.floor(pie.x), Math.floor(pie.y), Math.floor(pie.z))
      let gone = pie.life > LIFE || pie.y < PF_Y + 1 || solid
      let who = null
      if (!gone) {
        for (const p of people) {
          if (p.id === pie.by || pm.stunned.has(p.id)) continue
          if (Math.hypot(p.x - pie.x, p.z - pie.z) > 0.4 + PIE_R || pie.y < p.y - PIE_R || pie.y > p.y + MOB_HEIGHT + PIE_R) continue
          who = p
          gone = true
          break
        }
      }
      if (!gone) continue
      this.pies.splice(this.pies.indexOf(pie), 1)
      s._fx?.paint?.(pie.x * s.B, Math.max(pie.y, PF_Y + 1.1) * s.B, pie.z * s.B, CREAM)
      if (!who) continue
      try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
      if (pm.runs) pm.stun(who.id, pie.by)
      else if (pie.mine) {
        s.net?.queueHit(`s${who.id}`, 0)
        pm.stunned.set(who.id, SPLAT_S)
      }
      if (pie.mine) s._message(t('pfHit', { name: pm._name(who.id) }), 1.6)
    }
  }

  // Fire: throw a pie (if you're not pied and it's been long enough).
  shoot(ray) {
    const pm = this.pm
    if (!this.playing() || pm.stunned.has(pm.myId) || this.s.spectating) return { block: true }
    const now = performance.now()
    if (now < this._nextAt) return { block: true }
    this._nextAt = now + THROW_S * 1000
    const B = this.B
    const o = ray.origin
    this._throw({ x: o.x / B + ray.direction.x * 0.6, y: o.y / B - 0.2, z: o.z / B + ray.direction.z * 0.6 }, ray.direction, pm.myId, true)
    return { block: true }
  }

  // Bots wander round the lawn (a pied one stands still, wiping).
  botGoal(b) {
    const pm = this.pm
    if (pm.stunned.has(b.id)) return { x: b.x, z: b.z, stay: true }
    if (!b.wander || Math.hypot(b.wander.x - b.x, b.wander.z - b.z) < 0.8 || Math.random() < 0.01) b.wander = this._open()
    return b.wander
  }

  // A guest's pie hit someone (s<who>): both in the round, not already
  // pied, and not faster than one pie a throw.
  remoteHit(h) {
    const pm = this.pm
    const m = /^s([A-Za-z0-9_-]{1,40})$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing()) return
    const id = m[1]
    if (id === by || pm.stunned.has(id) || pm.stunned.has(by)) return
    const ids = new Set(pm._people().map((p) => p.id))
    if (!ids.has(id) || !ids.has(by)) return
    const last = this._lastHit.get(by)
    if (last != null && this.clock - last < THROW_S * 0.7) return
    this._lastHit.set(by, this.clock)
    pm.stun(id, by)
  }

  timeUp() {
    // Most pies landed wins; the same = a tie.
    let best = ''
    let top = -1
    let tie = false
    for (const p of this.pm._people()) {
      const n = this.pm.score[p.id] || 0
      if (n > top) {
        top = n
        best = p.id
        tie = false
      } else if (n === top) tie = true
    }
    this.pm._end(tie || !best || top <= 0 ? 'tie' : best)
  }

  markColor() {
    return null
  }

  _tp(x, y, z) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(x, y, z)
    tm.vel?.set(0, 0, 0)
  }

  enter() {
    const p = this._open()
    this._tp(p.x, PF_Y + 1, p.z)
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this.pies = []
      if (!pm.runs) this.clock = 0
      this.enter()
      s._message(t('pfStart', { n: SPLAT_S }), 6)
    }
    if (!this.playing()) {
      if (pm.phase === 'end' && was.phase === 'play') s._message(t('pfDone', { n: pm.score[pm.myId] || 0 }), 3)
      this._pied = false
      return
    }
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
    // Stay on the lawn.
    const tm = s.bm.tryMode
    if (tm?.pos && !s.spectating) {
      if (tm.pos.y < PF_Y - 3) this.enter()
      else if (tm.pos.y < PF_Y + 6) {
        const p = this.inside(tm.pos.x, tm.pos.z)
        if (p.x !== tm.pos.x || p.z !== tm.pos.z) {
          tm.pos.x = p.x
          tm.pos.z = p.z
        }
      }
    }
    // I just got pied.
    const pied = pm.stunned.has(pm.myId)
    if (pied && !this._pied) {
      s._message(t('pfPied'), 2)
      try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
      this._newSplat()
    }
    this._pied = pied
  }

  draw(dt = 1 / 60) {
    const pm = this.pm
    if (!pm.home) return
    const key = `${pm.home.x},${pm.home.z}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
    }
    if (!pm.runs && this.playing()) this.clock += dt
    this._fly(Math.min(dt, 0.05))
    const B = this.B
    const list = [...this.pies, ...(pm.runs ? [] : this.shown)]
    while (this._meshes.length < list.length) {
      const g = makePie().children[0]
      g.rotation.x = 0
      g.scale.setScalar(B * 1.6)
      g.children.forEach((c) => c.position.setZ(0))
      pm.arena.add(g)
      this._meshes.push(g)
    }
    this._meshes.forEach((m, i) => {
      const p = list[i]
      m.visible = !!p
      if (p) m.position.set(p.x * B, p.y * B, p.z * B)
    })
    for (const b of pm.bots.values()) this._creamOn(b.id, b.group)
    for (const [pid, p] of this.s.net?.players || []) if (p.group) this._creamOn(pid, p.group)
    this._drawHand()
    this._drawSplat()
  }

  // A blob of cream on a pied player's head (others see it).
  _creamOn(id, group) {
    if (!group) return
    let c = this._cream.get(id)
    if (!c || c.parent !== group) {
      c?.removeFromParent()
      const B = this.B
      c = new THREE.Mesh(new THREE.BoxGeometry(0.62 * B, 0.5 * B, 0.62 * B), new THREE.MeshLambertMaterial({ color: CREAM }))
      c.position.y = MOB_HEIGHT * 0.84 * B
      group.add(c)
      this._cream.set(id, c)
    }
    c.visible = this.playing() && this.pm.stunned.has(id)
  }

  // The pie in my hand is gone while the next one is coming.
  _drawHand() {
    const tilted = this._pie?.children[0]
    if (!tilted) return
    const left = (this._nextAt - performance.now()) / 1000
    tilted.scale.setScalar(left > 0 ? 0.8 * clamp(1 - left / THROW_S, 0, 1) : 0.8)
  }

  // A fresh splat: a big blob and a few smaller ones, never the same
  // twice.
  _newSplat() {
    const el = this._splatEl()
    if (!el) return
    let html = '<div class="pf-blob" style="left:50%;top:48%;width:78vmax;height:62vmax"></div>'
    for (let i = 0; i < 7; i++) {
      const w = 18 + Math.random() * 26
      html += `<div class="pf-blob" style="left:${(8 + Math.random() * 84).toFixed(1)}%;top:${(8 + Math.random() * 84).toFixed(1)}%;width:${w.toFixed(1)}vmax;height:${(w * (0.7 + Math.random() * 0.5)).toFixed(1)}vmax"></div>`
    }
    for (let i = 0; i < 5; i++) html += `<div class="pf-drip" style="left:${(10 + Math.random() * 80).toFixed(1)}%;height:${(30 + Math.random() * 45).toFixed(1)}%"></div>`
    html += `<div class="pf-word">${t('pfWipe')}</div>`
    el.innerHTML = html
  }

  // The cream over my screen, on document.body above the game (taps go
  // through it).
  _splatEl() {
    if (!this._splat) {
      const el = document.createElement('div')
      el.id = 'pf-splat'
      document.body.appendChild(el)
      this._splat = el
    }
    return this._splat
  }

  _drawSplat() {
    const pm = this.pm
    const left = pm.stunned.get(pm.myId) || 0
    const on = this.playing() && left > 0 && !this.s.spectating
    if (!on && !this._splat) return
    const el = this._splatEl()
    el.style.display = on ? '' : 'none'
    if (on) el.style.opacity = clamp(left / FADE_S, 0, 1).toFixed(2)
  }

  // Real blocks: the lawn, a fence with glass above it, hay bales.
  _blocks() {
    const s = this.s
    const bm = s.bm
    const h = this.pm.home
    const r = PF_W / 2
    const put = (x, y, z, type) => {
      if (bm.getBlockAt(x, y, z) === type) return
      if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
      if (type) {
        bm.placeBlock(x, y, z, type, true)
        s._placed.set(bm._key(x, y, z), type)
      }
    }
    bm._suppressUndoRecording = true
    for (let x = -r; x <= r; x++) {
      for (let z = -r; z <= r; z++) {
        const X = h.x + x
        const Z = h.z + z
        const edge = Math.abs(x) === r || Math.abs(z) === r
        put(X, PF_Y, Z, edge ? 'oakplanks' : (Math.floor(x / 2) + Math.floor(z / 2)) % 2 === 0 ? 'limewool' : 'greenwool')
        if (edge) {
          put(X, PF_Y + 1, Z, 'oakfence')
          put(X, PF_Y + 2, Z, 'glass')
        }
      }
    }
    for (const [dx, dz] of HAY) for (let y = 1; y <= 2; y++) put(h.x + dx, PF_Y + y, h.z + dz, 'haybale')
    bm._suppressUndoRecording = false
  }

  startText() {
    return t('pfStart', { n: SPLAT_S })
  }

  hud() {
    const pm = this.pm
    let best = ''
    let top = 0
    for (const p of pm._people()) {
      const n = pm.score[p.id] || 0
      if (n > top) {
        top = n
        best = p.id
      }
    }
    const mine = t('pfHud', { n: pm.score[pm.myId] || 0 })
    return best ? `${mine} · ${t('pfLeader', { name: pm._name(best), n: top })}` : mine
  }

  // No real building or digging on the lawn.
  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < PF_Y - 1 || y > PF_Y + 6) return false
    return Math.abs(x - h.x) <= PF_W / 2 + 2 && Math.abs(z - h.z) <= PF_W / 2 + 2
  }

  // The host's pies (and its bots'), for the others to see. As text
  // ('x,y,z;...'): the server drops lists in lists.
  snap() {
    return {
      pp: this.pies.slice(0, 24).map((p) => [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)].join(',')).join(';'),
      pk: +this.clock.toFixed(1),
    }
  }

  apply(d) {
    const pp = typeof d.pp === 'string' ? (d.pp ? d.pp.split(';').map((v) => v.split(',').map(Number)) : []) : []
    this.shown = pp.slice(0, 24).filter((v) => v.length === 3 && v.every(Number.isFinite)).map((v) => ({ x: v[0], y: v[1], z: v[2] }))
    const k = clamp(Number(d.pk) || 0, 0, 1000)
    if (Math.abs(k - this.clock) > 0.5) this.clock = k
  }

  dispose() {
    for (const m of this._meshes) m.removeFromParent()
    this._meshes = []
    for (const c of this._cream.values()) {
      c.removeFromParent()
      c.geometry.dispose()
      c.material.dispose()
    }
    this._cream.clear()
    this._splat?.remove()
    this._splat = null
    this.pies = []
    const w = this.s?.bm?.game?.weapons
    if (this._pie && w?.viewmodels?.melee === this._pie) {
      w.viewmodels.melee = this._knife
      this._redrawHands()
    }
  }
}
