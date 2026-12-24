// Karts in Deathmatch (2026-11-29, nine-ideas batch 5 - Gaymi picked:
// karts parked round the Kart Arena map that you hop in and out of; you
// can still shoot while driving, and ramming someone hurts them). Owned by
// PartyDeathmatch (`dm.karts`); only on with a map that lists `karts`
// (DeathmatchKartArena.js KART_PADS).
//
// - Each pad has a kart on it. Right-click it or press Use (the phone's
//   use button) close by to hop in: it becomes your go-kart (GoKart.js -
//   the same driving, Crouch / Use / right-click hops out and leaves it
//   parked where you stopped, yours to hop back into). The pad's kart is
//   back KART_BACK seconds after it's taken.
// - Driving into someone (over RAM_MIN blocks a second) hurts them -
//   RAM_DMG[0] slow up to RAM_DMG[1] at top speed - once every RAM_CD
//   seconds each; a ram kill shows a kart in the kill feed.
// - Dying wrecks your kart (it's gone); a new round puts every kart back
//   on its pad.
// - Bots near a free kart walk to it and hop in (BOT_SEEK blocks), then
//   drive faster (BOT_KART_SPEED) straight at enemies and ram them
//   (BOT_RAM damage). They lose the kart when they die.
//
// The maps' parked cars (Cars.js) use the same ramming and are wrecked the
// same way, on every map.
//
// The host keeps which pads are full and which bots drive (sync `ka`); a
// guest taking a kart tells the host (`dka:<pad>`). Your own kart reaches
// the others like everywhere else (GoKart.snapshot in `veh`).
// All the numbers are guesses.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { makeKart } from './GoKart.js'
import { CAR } from './Cars.js'

export const KART_BACK = 15
export const RAM_DMG = [15, 60]
export const RAM_MIN = 4
export const RAM_CD = 0.6
export const BOT_RAM = 35
export const BOT_KART_SPEED = 2
export const BOT_SEEK = 20
const TOP = 16 // GoKart's top speed
const ENTER = 3
const RAM_REACH = 1.5
const BOT_TAKE = 1.2 // how close a bot has to get to hop in

export class DeathmatchKarts {
  constructor(dm, y) {
    this.dm = dm
    this.Y = y
    this.pads = [] // { x, z, heading, mesh } (arena-relative; mesh: the parked kart)
    this.back = [] // seconds until each pad's kart is back (0 = there)
    this.bots = new Set() // ids of bots driving
    this._cd = new Map() // "by>victim" -> seconds before the next ram counts
    this._took = null // a guest's take the host hasn't answered yet: { i, left }
    this._hinted = false
  }

  get on() {
    return this.pads.length > 0
  }

  get s() {
    return this.dm.s
  }

  get pm() {
    return this.dm.pm
  }

  _at(p) {
    const h = this.pm.home
    return { x: Math.floor(h.x) + p.x + 0.5, z: Math.floor(h.z) + p.z + 0.5 }
  }

  // The map was built (PartyDeathmatch._build): its karts on their pads.
  build(map) {
    this.clear()
    if (!Array.isArray(map?.karts) || !this.pm.home) return
    const s = this.s
    const B = s.B
    for (const [x, z, heading] of map.karts) {
      const mesh = makeKart(B)
      const w = this._at({ x, z })
      mesh.position.set(w.x * B, (this.Y + 1) * B, w.z * B)
      mesh.rotation.y = heading
      s.bm.scene.add(mesh)
      this.pads.push({ x, z, heading, mesh })
      this.back.push(0)
    }
  }

  // Off this map (or the game's over): the parked karts and mine go.
  clear() {
    for (const p of this.pads) disposeKart(p.mesh)
    this.pads = []
    this.back = []
    this._took = null
    this.wreck()
    this._botsOut()
  }

  // A new round: every kart back on its pad, nobody in one.
  reset() {
    this.back = this.pads.map(() => 0)
    this._cd.clear()
    this._took = null
    this.wreck()
    this._botsOut()
    if (this.on && !this._hinted) {
      this._hinted = true
      this.dm._toast?.(t('dmKartHint'))
    }
  }

  // My kart's gone (I died, fell, the round's over).
  wreck() {
    const k = this.s.kart
    if (!k?.fromPad) return
    k.dispose()
    k.fromPad = false
  }

  _botsOut() {
    for (const id of this.bots) {
      const b = this.pm.bots.get(id)
      if (b) b.inKart = false
    }
    this.bots.clear()
  }

  // A bot's back at a spawn point: on foot.
  onPlaced(b) {
    b.inKart = false
    this.bots.delete(b.id)
  }

  // Is pad i's kart there (on this screen)?
  _ready(i) {
    if (this._took?.i === i) return false
    return (this.back[i] || 0) <= 0
  }

  // Use / right-click (GoKart.use): into the free kart closest to me.
  // -> true if I got in.
  hopIn() {
    const dm = this.dm
    const pm = this.pm
    const s = this.s
    if (!this.on || pm.phase !== 'play' || !dm.hp.has(pm.myId) || dm.noFire?.()) return false
    const me = s.bm.tryMode.pos
    let best = -1
    let bd = ENTER
    this.pads.forEach((p, i) => {
      if (!this._ready(i) || Math.abs(me.y - (this.Y + 1)) > 2) return
      const w = this._at(p)
      const d = Math.hypot(w.x - me.x, w.z - me.z)
      if (d < bd) {
        bd = d
        best = i
      }
    })
    if (best < 0) return false
    const p = this.pads[best]
    const w = this._at(p)
    s.kart.placeAt(w.x, this.Y + 1, w.z, p.heading)
    s.kart.lockedIn = false
    s.kart.fromPad = true
    s.bm._yaw = p.heading + Math.PI
    s._message(t('buildPlayKartIn'), 3)
    if (pm.runs) this.back[best] = KART_BACK
    else {
      this._took = { i: best, left: 2 }
      s.net?.queueHit(`dka:${best}`, 0)
    }
    return true
  }

  // A guest took pad i's kart (the host hears it).
  remote(id) {
    const i = Number(id.slice(4))
    if (Number.isInteger(i) && i >= 0 && i < this.pads.length && this._ready(i)) this.back[i] = KART_BACK
  }

  // A bot near a free kart walks over to it (PartyDeathmatch.botGoal);
  // one in a kart drives straight at the nearest enemy.
  botGoal(b, people) {
    if (!this.on || this.pm.phase !== 'play') return null
    if (b.inKart) {
      let foe = null
      let fd = Infinity
      for (const p of people) {
        if (!this.dm._foe(b.id, p.id) || !this.dm.hp.has(p.id) || p.y > this.Y + 3) continue
        const d = Math.hypot(p.x - b.x, p.z - b.z)
        if (d < fd) {
          fd = d
          foe = p
        }
      }
      return foe && fd < 30 ? { x: foe.x, z: foe.z } : null
    }
    if (Math.abs(b.y - (this.Y + 1)) > 0.5) return null
    let best = null
    let bd = BOT_SEEK
    this.pads.forEach((p, i) => {
      if (!this._ready(i)) return
      const w = this._at(p)
      const d = Math.hypot(w.x - b.x, w.z - b.z)
      if (d < bd) {
        bd = d
        best = w
      }
    })
    return best
  }

  botSpeed(b) {
    return this.on && b.inKart ? BOT_KART_SPEED : 1
  }

  // --- where it runs (the host) ---

  run(people, dt) {
    // (My car's rams on any map count these down too - Cars.js.)
    for (const [k, left] of this._cd) {
      if (left - dt <= 0) this._cd.delete(k)
      else this._cd.set(k, left - dt)
    }
    if (!this.on) return
    const dm = this.dm
    const pm = this.pm
    for (let i = 0; i < this.back.length; i++) this.back[i] = Math.max(0, this.back[i] - dt)
    if (pm.phase !== 'play') return
    for (const p of people) {
      const b = p.bot
      if (!b || !dm.hp.has(b.id) || dm.prot.get(b.id) > 2) continue
      // A bot on a free pad hops in.
      if (!b.inKart) {
        this.pads.forEach((pad, i) => {
          if (b.inKart || !this._ready(i)) return
          const w = this._at(pad)
          if (Math.hypot(w.x - b.x, w.z - b.z) > BOT_TAKE || Math.abs(b.y - (this.Y + 1)) > 0.5) return
          b.inKart = true
          this.bots.add(b.id)
          this.back[i] = KART_BACK
        })
        continue
      }
      // A bot in a kart rams whoever it drives into.
      for (const q of people) {
        if (q.id === b.id || !dm._foe(b.id, q.id) || !dm.hp.has(q.id)) continue
        if (Math.hypot(q.x - b.x, q.z - b.z) > RAM_REACH || Math.abs(q.y - b.y) > 1.5) continue
        if (!this._ram(b.id, q.id, BOT_RAM)) continue
        if (q.bot) q.bot.vy = 6
      }
    }
  }

  // `by` rams `id` for `amount` (where it runs), if not too soon after the
  // last time. -> true when it counted.
  _ram(by, id, amount) {
    const key = `${by}>${id}`
    if (this._cd.has(key)) return false
    this._cd.set(key, RAM_CD)
    const dm = this.dm
    dm._killW = 'kart'
    dm._hit(id, amount, by)
    dm._killW = ''
    try { audioEngine.playMelee?.() } catch { /* no audio */ }
    return true
  }

  // --- every screen ---

  update(dt) {
    // (A car taken off the street of any other map - Cars.js - counts too.)
    if (!this.on && !this.s.kart?.fromPad) return
    const s = this.s
    const pm = this.pm
    const dm = this.dm
    if (this._took && (this._took.left -= dt) <= 0) this._took = null
    // (A guest's ram cooldowns tick here - run() is the host's.)
    if (!pm.runs) {
      for (const [key, left] of this._cd) {
        if (left - dt <= 0) this._cd.delete(key)
        else this._cd.set(key, left - dt)
      }
    }
    // The parked karts: shown while they're there.
    this.pads.forEach((p, i) => {
      p.mesh.visible = this._ready(i)
    })
    // Bots in karts sit in them.
    const B = s.B
    for (const b of pm.bots.values()) {
      if (!b.group) continue
      if (b.inKart && !b.kartMesh) {
        b.kartMesh = makeKart(B)
        b.group.add(b.kartMesh)
      } else if (!b.inKart && b.kartMesh) {
        disposeKart(b.kartMesh)
        b.kartMesh = null
      }
      if (b.body && !!b.kartSat !== !!b.inKart) {
        b.body.position.y += (b.inKart ? -0.55 : 0.55) * B
        b.kartSat = !!b.inKart
      }
      if (b.kartMesh) for (const w of b.kartMesh.userData.wheels) w.rotation.x += 0.25
    }
    // My kart: wrecked once I'm out of it for good; rams while I drive.
    const k = s.kart
    if (k?.fromPad && (pm.phase !== 'play' || dm._cam || !dm.hp.has(pm.myId))) return this.wreck()
    if (k?.driving && k.fromPad) this._myRams(k)
  }

  // Driving into someone: a hit, like a shot (the host counts it).
  _myRams(k) {
    const dm = this.dm
    const pm = this.pm
    const s = this.s
    const fast = Math.abs(k.speed)
    if (fast < RAM_MIN) return
    const frac = Math.min(1, (fast - RAM_MIN) / (TOP - RAM_MIN))
    const amount = Math.round(RAM_DMG[0] + (RAM_DMG[1] - RAM_DMG[0]) * frac)
    for (const p of pm._people()) {
      if (p.id === pm.myId || !dm._foe(pm.myId, p.id) || !dm.hp.has(p.id)) continue
      if (Math.hypot(p.x - k.x, p.z - k.z) > (k.car ? CAR.reach : RAM_REACH) || Math.abs(p.y - k.y) > 1.5) continue
      if (pm.runs) {
        if (!this._ram(pm.myId, p.id, amount)) continue
        if (p.bot) p.bot.vy = 6
      } else {
        const key = `me>${p.id}`
        if (this._cd.has(key)) continue
        this._cd.set(key, RAM_CD)
        s.net?.queueHit(`d${p.id}`, amount)
        try { audioEngine.playMelee?.() } catch { /* no audio */ }
      }
      k.speed *= 0.85
      if (!dm.rules?.noDamage) s.damageNumbers?.show(p.x, p.y + 2, p.z, amount)
    }
  }

  // --- the sync ---

  // "<pads out, as bits>|<bot ids driving>"
  snap(out) {
    const bits = this.back.reduce((m, left, i) => (left > 0 ? m | (1 << i) : m), 0)
    return `${bits}|${[...this.bots].map(out).join(',')}`
  }

  apply(v, ok) {
    if (typeof v !== 'string' || this.pm.runs) return
    const [bits, ids = ''] = v.split('|')
    const n = Number(bits)
    if (Number.isFinite(n)) this.back = this.pads.map((_, i) => (n & (1 << i) ? KART_BACK : 0))
    this.bots = new Set(ids ? ids.split(',').filter(ok) : [])
    for (const b of this.pm.bots.values()) b.inKart = this.bots.has(b.id)
  }

  dispose() {
    this.clear()
    for (const b of this.pm.bots.values()) {
      if (b.kartMesh) disposeKart(b.kartMesh)
      b.kartMesh = null
    }
  }
}

function disposeKart(g) {
  if (!g) return
  g.removeFromParent()
  g.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.dispose()
    o.material.dispose()
  })
}
