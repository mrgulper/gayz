// What players see of the owner's zones, characters and votes (2026-12-20;
// the rules: Zones.js, Talkers.js, CrowdVote.js; the server:
// api/_lib/liveExtras.js). One per game, made by the first sync that brings
// any (OwnerPowers.applyOwnerDeliveries), run by BuildSurvival.update,
// taken away by PlayNet.close.
//   ZoneWalls    glowing edges, the name over the middle, a message on the
//                way in, and the harm a deadly one does
//   TalkerPeople the bodies, what they say, asking for their gift
//   VoteBox      the choices (keys 1-4 or a tap) and who won
//   PortalDoors  the owner's doors (LivePortals.js)
//   MissionBox   the mission that's on (LiveMission.js)
import * as THREE from 'three'
import { t } from './i18n.js'
import { addChatSystemLine } from './ChatUI.js'
import { NPC_SKINS, nameTag } from './BuildCamp.js'
import { MARKET_SKINS } from './MarketSkins.js'
import { disposeGroup, disposePerson, makePerson } from './NpcPeople.js'
import { bubbleSeconds, disposeBubble, fadeBubble, speechBubble } from './SpeechBubble.js'
import { DEADLY_GRACE_S, ZONE_COLORS, ZONE_KINDS, insideZone, zoneAt } from './Zones.js'
import { GIFT_NEAR, TALK_NEAR } from './Talkers.js'
import { PortalDoors } from './LivePortals.js'
import { MissionBox } from './LiveMission.js'

const WALL_H = 80 // blocks, half of it under you
const BAND = 8 // a bright band every so many
const SIGN_UP = 6
const HURT_EVERY = 1 // seconds
const REST_S = 2.5 // a character's quiet time between lines
const HEAR = 30 // typed-live words reach the chat from this close
const STAND_EVERY = 1
const LIFT_MAX = 90

// Where I am, flying about or not.
export function eye(s) {
  if (!s.spectating) return s.bodyPos()
  const p = s.bm.camera.position
  return { x: p.x / s.B, y: p.y / s.B, z: p.z / s.B }
}

// --- zones ---

let bandTexture = null
function bands() {
  if (bandTexture) return bandTexture
  const c = document.createElement('canvas')
  c.width = 4
  c.height = 64
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, 64)
  g.addColorStop(0, 'rgba(255,255,255,0.3)')
  g.addColorStop(0.9, 'rgba(255,255,255,0.45)')
  g.addColorStop(0.91, 'rgba(255,255,255,1)')
  g.addColorStop(1, 'rgba(255,255,255,1)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 4, 64)
  bandTexture = new THREE.CanvasTexture(c)
  bandTexture.wrapT = THREE.RepeatWrapping
  bandTexture.repeat.set(1, WALL_H / BAND)
  return bandTexture
}

class ZoneWalls {
  constructor(survival) {
    this.s = survival
    this._shown = new Map() // zone id -> { wall, sign }
    this._in = new Set() // the kinds I'm in
    this._deadly = 0 // seconds in a deadly one
    this._p2 = 0
  }

  // list: [{ id, k, x, z, w, d, round, n, left }]; left 0 = until removed.
  set(list) {
    const now = performance.now()
    const was = new Set((this.s.zones || []).map((z) => z.id))
    this.s.zones = list.filter((z) => Object.hasOwn(ZONE_KINDS, z.k)).map((z) => ({ ...z, end: z.left ? now + z.left * 1000 : 0 }))
    // Already in one that's new here: it gets its message too.
    if (this.s.zones.some((z) => !was.has(z.id))) this._in.clear()
    this._draw()
  }

  _draw() {
    const s = this.s
    const B = s.B
    const on = new Set(s.zones.map((z) => z.id))
    for (const [id, o] of this._shown) {
      if (on.has(id)) continue
      disposeGroup(o.wall)
      disposeGroup(o.sign)
      this._shown.delete(id)
    }
    for (const z of s.zones) {
      if (this._shown.has(z.id)) continue
      const geo = z.round ? new THREE.CylinderGeometry(0.5, 0.5, 1, 64, 1, true) : new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2, 1, 4, 1, true)
      // (A four-sided tube turned an eighth is a box without lid or floor.)
      if (!z.round) geo.rotateY(Math.PI / 4)
      const wall = new THREE.Group()
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: ZONE_COLORS[z.k], map: bands(), transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, fog: false }))
      mesh.scale.set(z.w * B, WALL_H * B, z.d * B)
      mesh.renderOrder = 2
      wall.add(mesh)
      wall.position.set(z.x * B, 0, z.z * B)
      const sign = new THREE.Group()
      const tag = nameTag(t(`zoneName_${z.k}`), B)
      tag.scale.multiplyScalar(3)
      tag.position.y = 0
      sign.add(tag)
      sign.position.set(z.x * B, 0, z.z * B)
      s.bm.scene.add(wall, sign)
      this._shown.set(z.id, { wall, sign })
    }
  }

  update(dt) {
    const s = this.s
    if (!s.zones?.length && !this._shown.size) return
    const now = performance.now()
    if (s.zones.some((z) => z.end && z.end <= now)) {
      s.zones = s.zones.filter((z) => !z.end || z.end > now)
      this._draw()
    }
    // The walls go up and down with me (in whole bands, so they seem still).
    const at = eye(s)
    for (const { wall, sign } of this._shown.values()) {
      wall.position.y = Math.round(at.y / BAND) * BAND * s.B
      wall.children[0].material.opacity = 0.36 + Math.sin(now / 500) * 0.08
      sign.position.y = (Math.round(at.y / BAND) * BAND + SIGN_UP) * s.B
    }
    const playing = !s.dead && !s.spectating && !s._picking && !s.ownerMode
    if (!playing) {
      this._in.clear()
      this._deadly = 0
      return
    }
    const safe = zoneAt(s, 'safe', at.x, at.z)
    for (const k of Object.keys(ZONE_KINDS)) {
      const z = zoneAt(s, k, at.x, at.z)
      if (!z) this._in.delete(k)
      else if (!this._in.has(k)) {
        this._in.add(k)
        if (k !== 'deadly' || !safe) s._message(t(`zoneIn_${k}`, { n: z.n }), 4)
      }
    }
    if (s.bm.menuOpen && !s.net) return
    const deadly = safe ? null : zoneAt(s, 'deadly', at.x, at.z)
    this._deadly = deadly ? this._deadly + dt : 0
    if (this._deadly >= DEADLY_GRACE_S + HURT_EVERY) {
      this._deadly -= HURT_EVERY
      s._hurtPlayer(deadly.n * HURT_EVERY, null, 'zone')
    }
    // Couch Co-op's Player 2 (hurtP2 knows about safe zones itself).
    const p2 = s.couch?.joined ? s.couch.p2 : null
    const bad = p2 && !p2.isDown ? zoneAt(s, 'deadly', p2.x, p2.z) : null
    this._p2 = bad ? this._p2 + dt : 0
    if (this._p2 >= DEADLY_GRACE_S + HURT_EVERY) {
      this._p2 -= HURT_EVERY
      s.couch.hurtP2(bad.n * HURT_EVERY)
    }
  }

  dispose() {
    this.s.zones = []
    this._draw()
    this.s.zones = null
  }
}

// --- characters ---

// The height to stand at: out of any wall, down to the floor.
export function standAt(s, x, y, z) {
  const solid = (h) => s._solid(Math.floor(x), Math.floor(h + 0.1), Math.floor(z)) || s._solid(Math.floor(x), Math.floor(h + 1.1), Math.floor(z))
  let h = y
  for (let i = 0; i < LIFT_MAX && solid(h); i++) h = Math.floor(h + 0.1) + 1
  return s._groundUnder(x, h + 0.05, z)
}

class TalkerPeople {
  constructor(survival, net) {
    this.s = survival
    this.net = net
    this.list = new Map() // id -> { ...the server's, person, bubble, left, rest, i, sayN, got }
  }

  set(list) {
    const on = new Set(list.map((c) => c.id))
    for (const [id, c] of this.list) if (!on.has(id)) this._drop(id, c)
    for (const c of list) {
      const was = this.list.get(c.id)
      if (was) {
        this._live(was, c.say)
        continue
      }
      const skin = NPC_SKINS[c.look] || MARKET_SKINS.find((k) => k.id === c.look)?.dataUrl || NPC_SKINS.trader
      const o = { ...c, lines: c.lines || [], person: makePerson(this.s, c, c.name, null, skin), bubble: null, left: 0, rest: 0, i: 0, sayN: 0, got: false, stand: 0 }
      this.list.set(c.id, o)
      this._live(o, c.say)
    }
  }

  // Words the owner typed just now.
  _live(o, say) {
    if (!say || say.n === o.sayN) return
    o.sayN = say.n
    this._say(o, say.text, say.left)
    const me = eye(this.s)
    if (Math.hypot(me.x - o.x, me.z - o.z) < HEAR) addChatSystemLine(this.net.game, `${o.name}: ${say.text}`)
  }

  _say(o, text, seconds = bubbleSeconds(text)) {
    if (o.bubble) disposeBubble(o.bubble)
    o.bubble = speechBubble(String(text), this.s.B)
    o.left = seconds
    o.rest = REST_S
    o.person.group.add(o.bubble)
  }

  // The gift came (or I'd had it already).
  gotGift(id) {
    const o = this.list.get(id)
    if (o) o.got = true
    if (this.net.giftFrom === id) this.net.giftFrom = null
  }

  update(dt) {
    const s = this.s
    const me = eye(s)
    this.net.giftFrom = null
    for (const o of this.list.values()) {
      const far = Math.hypot(me.x - o.x, me.z - o.z)
      o.stand -= dt
      if (o.stand <= 0 && far < 80) {
        o.stand = STAND_EVERY
        const y = standAt(s, o.x, o.y, o.z)
        o.person.y = y
        o.person.group.position.y = y * s.B
      }
      const near = far < TALK_NEAR && Math.abs(me.y - o.person.y) < 4
      if (near && o.person.body) o.person.body.rotation.y = Math.atan2(me.x - o.x, me.z - o.z)
      if (o.bubble) {
        o.left -= dt
        if (o.left <= 0) {
          disposeBubble(o.bubble)
          o.bubble = null
        } else fadeBubble(o.bubble, o.left)
      } else if (o.rest > 0) o.rest -= dt
      else if (near && o.lines.length) this._say(o, o.lines[o.i++ % o.lines.length])
      if (o.gift && !o.got && near && far < GIFT_NEAR && !s.dead && !s.spectating && !s.ownerMode && !s._picking) this.net.giftFrom = o.id
    }
  }

  _drop(id, o) {
    if (o.bubble) disposeBubble(o.bubble)
    disposePerson(o.person)
    this.list.delete(id)
  }

  dispose() {
    for (const [id, o] of this.list) this._drop(id, o)
    this.net.giftFrom = null
  }
}

// --- the vote ---

export const choiceName = (o) => t(`voteOpt_${o.id}`, { n: o.n })

class VoteBox {
  constructor(survival, net) {
    this.s = survival
    this.net = net
    this.now = null
    this.mine = -1
    this._doneN = 0
    this._key = (e) => {
      // Once you've voted the number keys pick guns again (tap to change it).
      if (!this.now || this.mine >= 0 || this.s.ownerMode || e.repeat || e.target?.closest?.('input, textarea, select')) return
      const m = /^(?:Digit|Numpad)([1-4])$/.exec(e.code)
      if (!m || Number(m[1]) > this.now.opts.length) return
      e.preventDefault()
      e.stopImmediatePropagation()
      this.pick(Number(m[1]) - 1)
    }
    window.addEventListener('keydown', this._key, true)
  }

  set(v) {
    if (v && v.done !== undefined) {
      if (this._doneN !== v.n) {
        this._doneN = v.n
        const text = v.done < 0 ? t('voteNobody') : t('voteWon', { name: choiceName(v.opts[v.done]) })
        this.s._message(text, 5)
        addChatSystemLine(this.net.game, text)
      }
      v = null
    }
    if (!v) {
      this.now = null
      this._close()
      return
    }
    if (this.now?.n !== v.n) this.mine = Number.isInteger(v.mine) ? v.mine : -1
    this.now = { ...v, end: performance.now() + v.left * 1000 }
    this._render()
  }

  pick(i) {
    if (!this.now || this.s.ownerMode || !this.now.opts[i]) return
    this.mine = i
    this._render()
  }

  // What goes with each sync while a vote is up.
  say() {
    return this.now && this.mine >= 0 ? { n: this.now.n, i: this.mine } : null
  }

  update() {
    if (this._el) this._title()
  }

  _title() {
    const el = this._el.querySelector('.mayor-vote-title')
    const text = t('voteTitle', { n: Math.max(0, Math.ceil((this.now.end - performance.now()) / 1000)) })
    if (el.textContent !== text) el.textContent = text
  }

  _render() {
    const v = this.now
    if (this._el && this._el.dataset.n !== String(v.n)) this._close()
    if (!this._el) {
      const el = document.createElement('div')
      el.id = 'crowd-vote'
      el.dataset.n = String(v.n)
      el.innerHTML = '<div class="mayor-vote-title" role="status"></div><div class="mayor-vote-row"></div>'
      const row = el.lastChild
      row.style.gridTemplateColumns = `repeat(${v.opts.length === 3 ? 3 : 2}, 1fr)`
      v.opts.forEach((o, i) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.innerHTML = '<span class="mayor-vote-key"></span><span class="mayor-vote-name"></span><span class="mayor-vote-note"></span>'
        b.children[0].textContent = String(i + 1)
        b.children[1].textContent = choiceName(o)
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault()
          e.stopPropagation()
          this.pick(i)
        })
        // (Enter or Space on a focused one.)
        b.addEventListener('click', (e) => { if (!e.detail) this.pick(i) })
        row.appendChild(b)
      })
      el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true })
      document.body.appendChild(el)
      this._el = el
    }
    this._title()
    this._el.dataset.voted = this.mine >= 0 || this.s.ownerMode ? '1' : ''
    ;[...this._el.lastChild.children].forEach((b, i) => {
      const on = this.mine === i
      b.classList.toggle('on', on)
      b.setAttribute('aria-pressed', String(on))
      b.disabled = !!this.s.ownerMode
      b.children[2].textContent = t('voteCount', { n: v.counts?.[i] || 0 })
    })
  }

  _close() {
    this._el?.remove()
    this._el = null
  }

  dispose() {
    this.now = null
    this._close()
    window.removeEventListener('keydown', this._key, true)
  }
}

export class LiveExtras {
  constructor(survival, net) {
    this.zones = new ZoneWalls(survival)
    this.people = new TalkerPeople(survival, net)
    this.vote = new VoteBox(survival, net)
    this.portals = new PortalDoors(survival, net)
    this.mission = new MissionBox(survival, net)
  }

  update(dt) {
    this.zones.update(dt)
    this.people.update(dt)
    this.vote.update()
    this.portals.update(dt)
    this.mission.update(dt)
  }

  dispose() {
    this.zones.dispose()
    this.people.dispose()
    this.vote.dispose()
    this.portals.dispose()
    this.mission.dispose()
  }
}

// With every sync (OwnerPowers.applyOwnerDeliveries).
export function applyExtras(net, s, res) {
  if (res.bd && res.bd.n !== net._bossNews) {
    net._bossNews = res.bd.n
    const text = t('bossBeaten', { name: String(res.bd.name || '') })
    s._message(text, 6)
    addChatSystemLine(net.game, text)
  }
  if (!res.zones && !res.talkers && !res.vote && !res.portals && !res.mission && !s.extras) return
  s.extras ||= new LiveExtras(s, net)
  const x = s.extras
  if (res.zones?.list) {
    net._zonesN = res.zones.n
    x.zones.set(res.zones.list)
  } else if (!res.zones && s.zones?.length) {
    net._zonesN = 0
    x.zones.set([])
  }
  if (res.talkers?.list) {
    net._talkersN = res.talkers.n
    x.people.set(res.talkers.list)
  } else if (!res.talkers && x.people.list.size) {
    net._talkersN = 0
    x.people.set([])
  }
  if (res.tgot) x.people.gotGift(res.tgot)
  x.vote.set(res.vote || null)
  if (res.portals?.list) {
    net._portalsN = res.portals.n
    x.portals.set(res.portals.list)
  } else if (!res.portals && x.portals.list.length) {
    net._portalsN = 0
    x.portals.set([])
  }
  if (res.pgo) x.portals.go(res.pgo)
  x.mission.set(res.mission || null)
}

// What a sync says for them.
export function extrasBody(net, s) {
  const vt = s.extras?.vote.say()
  return { zh: net._zonesN || 0, th: net._talkersN || 0, ph: net._portalsN || 0, ...(s.extras?.mission.say() || {}), ...(vt ? { vt } : {}), ...(net.giftFrom ? { tg: net.giftFrom } : {}), ...(net.portalGo ? { pg: net.portalGo } : {}) }
}

// Is this spot in a zone? (for the Owner menu: the one I'm standing in)
export const zoneUnder = (s, x, z) => [...(s.zones || [])].reverse().find((o) => insideZone(o, x, z)) || null
