// The owner's mission in the game (2026-12-20; the rules: Missions.js; the
// server decides who did it: api/_lib/liveEvents.js). Part of LiveExtras:
// - the box: what to do, a bar, the time left, how far off and which way,
//   who leads a race, then who did it
// - a beam and a ring of light where to go (meshes, never a light)
// - Find items: glowing gems that show from close by; walk into one
// - what I did goes with each sync (say())
// The host also looks for the spots nobody picked (cells zombies can walk
// to, so players can too) and sends zombies to a spot being defended.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { addChatSystemLine } from './ChatUI.js'
import { disposeGroup } from './NpcPeople.js'
import { ITEM_NEAR, missionKill } from './Missions.js'
import { cellOf } from './BuildSurvival.js'
import { eye, standAt } from './LiveExtras.js'

const BEAM_H = 60
const ITEM_SEE = 45 // an item shows from this close
const STAND_EVERY = 1
const COME_EVERY = 3 // seconds between zombies sent to a defended spot
const COME_MAX = 14 // alive at once (and no more than the server takes)
const COLOR = 0x5ad1ff

export const missionText = (m) => {
  const who = m.zk === 'any' ? t('missionAny') : m.zk === 'boss' ? t('missionBoss') : t(`book_${m.zk}`)
  return m.kind === 'kill' ? t('missionDo_kill', { n: m.goal, who }) : m.kind === 'find' ? t('missionDo_find', { n: m.goal }) : m.kind === 'defend' ? t('missionDo_defend', { n: m.goal }) : t('missionDo_reach')
}

export class MissionBox {
  constructor(survival, net) {
    this.s = survival
    this.net = net
    this.now = null
    this.kills = 0
    this.taken = new Set() // items I picked up
    this.spots = null // the items: [{ x, y, z, group, stand }]
    this._doneId = ''
    this._come = 0
  }

  set(m) {
    if (m?.done) {
      if (this._doneId !== m.id) {
        this._doneId = m.id
        this._over(m)
      }
      return
    }
    if (!m || m.wait) {
      this._clear()
      if (m?.wait && this.net.isHost) this._look(m)
      return
    }
    if (this.now?.id !== m.id) {
      this._clear()
      this.kills = m.kind === 'kill' ? m.mine || 0 : 0
      this.taken = new Set(m.kind === 'find' && m.how === 'race' ? m.got : [])
      // (The box says what to do.)
      this.s._message(t('missionNew', { title: m.title }), 5)
      addChatSystemLine(this.net.game, `${t('missionNew', { title: m.title })} ${missionText(m)}`)
      try { audioEngine.playSpecial?.('bell') } catch { /* no audio */ }
    }
    const spots = m.spots || this.now?.spots
    this.now = { ...m, spots, end: m.left === undefined ? 0 : performance.now() + m.left * 1000 }
    if (spots && !this.spots) this.spots = spots.map(([x, y, z]) => ({ x, y, z, group: null, stand: 0 }))
    this._marker()
    this._render()
  }

  // What goes with each sync: { mh, mp?, ms? }.
  say() {
    const m = this.now
    const out = { mh: m?.spots ? m.id : '' }
    if (m?.kind === 'kill' && this.kills) out.mp = { id: m.id, v: this.kills }
    if (m?.kind === 'find' && this.taken.size) out.mp = { id: m.id, v: [...this.taken] }
    if (this.found) out.ms = this.found
    return out
  }

  // One of my kills (or Couch Co-op's Player 2's, on this screen).
  onKill(kind, boss) {
    if (this.now?.kind === 'kill' && missionKill(this.now, kind, boss)) this.kills++
  }

  // --- the host: where ---

  _look(m) {
    if (this.found?.id === m.id) return
    const s = this.s
    const me = s.bodyPos()
    const mid = Number.isFinite(m.x) ? m : me
    const near = Math.hypot(mid.x - me.x, mid.z - me.z) < 60
    const cells = near ? [...s._flow.keys()].map((k) => cellOf(k)).map(([x, y, z]) => ({ x: x + 0.5, y, z: z + 0.5, d: Math.hypot(x + 0.5 - mid.x, z + 0.5 - mid.z) })).filter((c) => !s.camp?.inside?.(c.x, c.z, 2)) : []
    const far = m.far || 40
    if (m.kind === 'find') {
      const spots = []
      const free = cells.filter((c) => c.d > 4 && c.d <= far)
      for (let i = 0; i < m.count; i++) {
        // The one furthest from those already there, out of a few.
        let best = null
        for (let k = 0; k < 8; k++) {
          const c = free.length ? free[Math.floor(Math.random() * free.length)] : this._anywhere(mid, far * Math.sqrt(Math.random()))
          const gap = Math.min(...spots.map((o) => Math.hypot(o[0] - c.x, o[2] - c.z)), 99)
          if (!best || gap > best.gap) best = { c, gap }
        }
        spots.push([best.c.x, best.c.y, best.c.z])
      }
      this.found = { id: m.id, spots }
      return
    }
    const right = cells.filter((c) => Math.abs(c.d - far) < far * 0.2 + 2)
    const c = right.length ? right[Math.floor(Math.random() * right.length)] : this._anywhere(me, far)
    this.found = { id: m.id, x: c.x, y: c.y, z: c.z }
  }

  // Out of reach of the zombies' paths: just that far off, on the ground.
  _anywhere(from, far) {
    const s = this.s
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2
      const x = Math.floor(from.x + Math.cos(a) * far) + 0.5
      const z = Math.floor(from.z + Math.sin(a) * far) + 0.5
      const land = s.bm.world?.active ? s.bm.world.landAt(x, z) : null
      if (land && land.h < land.w) continue // the sea
      if (land) return { x, y: land.h + 1, z }
      return { x, y: standAt(s, x, from.y, z), z }
    }
    return { x: from.x, y: from.y, z: from.z }
  }

  // The host: zombies come while somebody holds the spot.
  _send(dt) {
    const s = this.s
    const m = this.now
    if (m.kind !== 'defend' || !this.net.isHost) return
    const held = s._targets().some((p) => Math.hypot(p.x - m.x, p.z - m.z) <= m.r + 1)
    if (!held || (this._come -= dt) > 0) return
    this._come = COME_EVERY
    if (s.zombies.length >= COME_MAX) return
    const a = Math.random() * Math.PI * 2
    const r = m.r + 8 + Math.random() * 6
    const x = m.x + Math.cos(a) * r
    const z = m.z + Math.sin(a) * r
    const y = s._hasFloor(x, m.y + 6, z) ? s._groundUnder(x, m.y + 6, z) : NaN
    if (Number.isFinite(y) && !s._zombieHits(x, y + 0.01, z)) s._extraZombie(x, y, z)
    else this._come = 0.3
  }

  // --- every frame ---

  update(dt) {
    const m = this.now
    if (!m) return
    const s = this.s
    const me = eye(s)
    this._send(dt)
    if (this.mark) {
      if ((this.mark.stand -= dt) <= 0 && Math.hypot(me.x - m.x, me.z - m.z) < 80) {
        this.mark.stand = STAND_EVERY
        this.mark.y = standAt(s, m.x, m.y, m.z)
        this.mark.group.position.y = this.mark.y * s.B
      }
      this.mark.group.children[0].material.opacity = 0.22 + Math.sin(performance.now() / 400) * 0.06
    }
    if (this.spots) this._items(dt, me)
    this._where(me)
  }

  _items(dt, me) {
    const s = this.s
    const m = this.now
    const gone = new Set([...(m.got || []), ...this.taken])
    const can = !s.dead && !s.spectating && !s.ownerMode && !s._picking
    const p2 = s.couch?.joined && !s.couch.p2.isDown ? s.couch.p2 : null
    for (const [i, o] of this.spots.entries()) {
      const far = Math.hypot(me.x - o.x, me.z - o.z)
      if (gone.has(i) || far > ITEM_SEE) {
        if (o.group) disposeGroup(o.group)
        o.group = null
        continue
      }
      if (!o.group) {
        o.group = gem(s.B)
        s.bm.scene.add(o.group)
      }
      o.group.position.set(o.x * s.B, (o.y + 0.9 + Math.sin(performance.now() / 400 + i) * 0.12) * s.B, o.z * s.B)
      o.group.rotation.y += dt * 1.6
      const on = (p) => Math.hypot(p.x - o.x, p.z - o.z) < ITEM_NEAR && Math.abs(p.y - o.y) < 2.5
      if (can && (on(me) || (p2 && on(p2)))) {
        this.taken.add(i)
        s._fx?.confetti?.(o.x * s.B, (o.y + 1) * s.B, o.z * s.B)
        try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
      }
    }
  }

  // The arrow and how far. (Hidden items: only how far the nearest is.)
  _where(me) {
    const m = this.now
    const el = this._el
    if (!el) return
    const left = m.end ? Math.max(0, Math.ceil((m.end - performance.now()) / 1000)) : null
    let way = ''
    let turn = null
    if (Number.isFinite(m.x) && m.r) {
      const d = Math.hypot(m.x - me.x, m.z - me.z)
      way = d <= m.r ? t('missionHere') : t('missionFar', { n: Math.round(d) })
      if (d > m.r) turn = Math.atan2(m.x - me.x, -(m.z - me.z)) + this.s.bm._yaw
    } else if (this.spots) {
      const gone = new Set([...(m.got || []), ...this.taken])
      const d = Math.min(...this.spots.map((o, i) => (gone.has(i) ? Infinity : Math.hypot(me.x - o.x, me.z - o.z))))
      if (Number.isFinite(d)) way = t('missionNear', { n: Math.round(d) })
    }
    const set = (sel, text) => {
      const n = el.querySelector(sel)
      if (n.textContent !== text) n.textContent = text
    }
    set('.live-mission-way', way)
    set('.live-mission-left', left === null ? '' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`)
    const arrow = el.querySelector('.live-mission-arrow')
    arrow.style.display = turn === null ? 'none' : ''
    if (turn !== null) arrow.style.transform = `rotate(${turn.toFixed(2)}rad)`
  }

  _marker() {
    const m = this.now
    if (!Number.isFinite(m.x) || !m.r || this.mark) return
    const B = this.s.B
    const group = new THREE.Group()
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5 * B, 0.5 * B, BEAM_H * B, 12, 1, true), new THREE.MeshBasicMaterial({ color: COLOR, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false, fog: false }))
    beam.position.y = (BEAM_H / 2) * B
    const ring = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.2, m.r - 0.4) * B, m.r * B, 48), new THREE.MeshBasicMaterial({ color: COLOR, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }))
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.08 * B
    // (A low wall of light too: a flat ring hides behind any bump.)
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(m.r * B, m.r * B, 1.2 * B, 48, 1, true), new THREE.MeshBasicMaterial({ color: COLOR, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }))
    wall.position.y = 0.6 * B
    group.add(beam, ring, wall)
    group.position.set(m.x * B, m.y * B, m.z * B)
    this.s.bm.scene.add(group)
    this.mark = { group, y: m.y, stand: 0 }
  }

  // --- the box ---

  _render() {
    const m = this.now
    if (!this._el) {
      const el = this._el = document.createElement('div')
      el.id = 'live-mission'
      el.setAttribute('role', 'status')
      el.innerHTML = '<b class="live-mission-title"></b><div class="live-mission-what"></div><div class="live-mission-track"><i></i><span></span></div><div class="live-mission-row"><svg class="live-mission-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 17-7-4-7 4z" fill="currentColor"/></svg><span class="live-mission-way"></span><span class="live-mission-left"></span></div><div class="live-mission-lead"></div>'
      document.body.appendChild(el)
    }
    const el = this._el
    const mine = m.kind === 'find' ? (m.how === 'race' ? this.taken.size : Math.max(m.have, new Set([...(m.got || []), ...this.taken]).size)) : m.have
    const have = Math.min(m.goal, mine)
    el.querySelector('.live-mission-title').textContent = m.title
    el.querySelector('.live-mission-what').textContent = `${missionText(m)} ${t(m.how === 'race' ? 'missionRace' : 'missionTeam')}`
    el.querySelector('.live-mission-track i').style.width = `${Math.min(100, (have / Math.max(1, m.goal)) * 100)}%`
    el.querySelector('.live-mission-track span').textContent = `${have} / ${m.goal}${m.kind === 'defend' ? ' s' : ''}`
    el.querySelector('.live-mission-track').style.display = m.kind === 'reach' && m.how === 'race' ? 'none' : ''
    el.querySelector('.live-mission-lead').textContent = m.lead ? t('missionLead', { name: m.lead.name, n: m.lead.have }) : ''
  }

  _over(m) {
    const text = !m.done.ok ? t('missionLost', { title: m.title }) : m.done.me ? t('missionWonMe', { title: m.title }) : m.done.name ? t('missionWonBy', { title: m.title, name: m.done.name }) : t('missionWon', { title: m.title })
    this.s._message(text, 6)
    addChatSystemLine(this.net.game, text)
    if (m.done.ok) try { audioEngine.playSpecial?.('firework') } catch { /* no audio */ }
    this._clear()
  }

  _clear() {
    this.now = null
    this.kills = 0
    this.taken = new Set()
    for (const o of this.spots || []) if (o.group) disposeGroup(o.group)
    this.spots = null
    if (this.mark) disposeGroup(this.mark.group)
    this.mark = null
    this._el?.remove()
    this._el = null
  }

  dispose() {
    this._clear()
    this.found = null
  }
}

// One thing to find: a glowing gem (a small one inside a see-through one).
function gem(B) {
  const g = new THREE.Group()
  g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.28 * B), new THREE.MeshBasicMaterial({ color: 0xffe15a })))
  g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.48 * B), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false })))
  return g
}
