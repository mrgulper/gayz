// Team Deathmatch ping marker (2026-11-29, Deathmatch batch 11, Gaymi's
// picks): press H (Settings > Controls, "ping"; Z is Emote) or the ping
// button on a phone to drop a marker where you look. Your teammates (and
// you) see it through walls for PING_S seconds, with your name and how
// far away it is, plus a dot on the minimap. Looking at an enemy makes it
// a red "Enemy" ping. One ping each at a time; PING_CD seconds between.
// Only in Team Deathmatch. Works while spectating too (from the camera).
//
// Online: a guest sends `dp:x,y,z,kind` to the host (like a hit); the host
// keeps everyone's pings and sends them in the sync (`pg`). A guest shows
// its own ping at once instead of waiting. HTML markers, no meshes.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { heldAction } from './Keybinds.js'
import { MOB_HEIGHT } from './PlayRules.js'

export const PING_S = 5
export const PING_CD = 1.5
const PING_RANGE = 90 // blocks
const FOE_REACH = 0.8 // a ray this close to an enemy's middle pings them
const COLORS = { r: '#ff6a5e', b: '#5e9bff', foe: '#ff3b30' }

const play = (fn) => {
  try { fn() } catch { /* no audio */ }
}
const r1 = (v) => Math.round(v * 10) / 10

export class DeathmatchPing {
  // d: the Deathmatch (PartyTeamDeathmatch).
  constructor(d) {
    this.d = d
    this.pings = [] // { n, id, x, y, z, k ('look' | 'foe'), left }
    this.n = 0
    this._own = null // a guest's own ping, shown before the host has it
    this._cd = 0
    this._lastBy = new Map() // id -> when (where it runs, a guest's spam guard)
    this._wasDown = false
    this._seen = new Set()
    this._el = null
    this._marks = new Map() // key -> element
    this._v = new THREE.Vector3()
  }

  get on() {
    return !!this.d.teams && this.d.pm.phase === 'play' && !!this.d.pm.home
  }

  reset() {
    this.pings = []
    this._own = null
    this._lastBy.clear()
  }

  rename(from, to) {
    for (const p of this.pings) if (p.id === from) p.id = to
  }

  // Where I look: the block (or enemy) the camera's ray meets first.
  _aim() {
    const d = this.d
    const s = d.s
    const B = d.B
    const cam = s.bm?.camera
    if (!cam) return null
    const o = cam.getWorldPosition(new THREE.Vector3()).divideScalar(B)
    const dir = cam.getWorldDirection(new THREE.Vector3())
    let hitT = PING_RANGE
    for (let k = 0.5; k < PING_RANGE; k += 0.2) {
      if (s._solid(Math.floor(o.x + dir.x * k), Math.floor(o.y + dir.y * k), Math.floor(o.z + dir.z * k))) {
        hitT = k
        break
      }
    }
    const me = d.pm.myId
    let foe = null
    let foeT = hitT
    for (const p of d.pm._people()) {
      if (!d._foe(me, p.id) || !d.hp.has(p.id) || d.isOut(p.id)) continue
      if (d.power.has(p.id, 'iv') && !d.power._shown(p.id)) continue
      const c = new THREE.Vector3(p.x, p.y + MOB_HEIGHT / 2, p.z).sub(o)
      const along = c.dot(dir)
      if (along <= 0 || along >= foeT) continue
      if (c.addScaledVector(dir, -along).length() < FOE_REACH) {
        foeT = along
        foe = p
      }
    }
    if (foe) return { x: r1(foe.x), y: r1(foe.y + MOB_HEIGHT + 0.3), z: r1(foe.z), k: 'foe' }
    const back = hitT < PING_RANGE ? 0.15 : 0
    return { x: r1(o.x + dir.x * (hitT - back)), y: r1(o.y + dir.y * (hitT - back)), z: r1(o.z + dir.z * (hitT - back)), k: 'look' }
  }

  // My ping (the H key / the phone button).
  fire() {
    const d = this.d
    const pm = d.pm
    if (!this.on || this._cd > 0 || d._cam || d.finalCam?.on || !pm.myTeam) return
    const at = this._aim()
    if (!at) return
    this._cd = PING_CD
    play(() => audioEngine.playSpecial?.('pop'))
    if (pm.runs) this._add(pm.myId, at)
    else {
      this._own = { n: -1, id: pm.myId, ...at, left: PING_S }
      d.s.net?.queueHit(`dp:${at.x},${at.y},${at.z},${at.k === 'foe' ? 1 : 0}`, 0)
    }
  }

  // Where it runs: a guest's ping.
  remote(h) {
    const by = String(h.by || '')
    const v = String(h.id).slice(3).split(',').map(Number)
    if (v.length !== 4 || !v.every(Number.isFinite) || !this.d.pm.teams.get(by)) return
    const now = performance.now()
    if (now - (this._lastBy.get(by) ?? -1e9) < PING_CD * 900) return
    const [x, y, z, k] = v
    const h0 = this.d.pm.home
    if (!h0 || Math.abs(x - h0.x) > 200 || Math.abs(z - h0.z) > 200 || Math.abs(y - h0.y) > 200) return
    this._lastBy.set(by, now)
    this._add(by, { x: r1(x), y: r1(y), z: r1(z), k: k ? 'foe' : 'look' })
  }

  _add(id, at) {
    this.pings = this.pings.filter((p) => p.id !== id)
    this.pings.push({ n: ++this.n, id, ...at, left: PING_S })
  }

  // Every screen, every frame (PartyDeathmatch.draw): the key, the clocks,
  // the markers.
  update(dt) {
    const d = this.d
    const bm = d.s.bm
    this._cd = Math.max(0, this._cd - dt)
    const down = !!bm && heldAction(bm._keys, 'ping')
    if (down && !this._wasDown && !bm.menuOpen) this.fire()
    this._wasDown = down
    for (const p of this.pings) p.left -= dt
    this.pings = this.pings.filter((p) => p.left > 0)
    if (this._own) {
      this._own.left -= dt
      if (this._own.left <= 0) this._own = null
    }
    if (!this.on) this.pings = []
    this._render()
  }

  // The pings I may see: my team's.
  visible() {
    const d = this.d
    const mine = d.pm.myTeam
    if (!this.on || !mine) return []
    const out = this.pings.filter((p) => d._teamOf(p.id) === mine && !(this._own && p.id === d.pm.myId))
    if (this._own) out.push(this._own)
    return out
  }

  mapDots() {
    return this.visible().map((p) => ({ x: p.x, z: p.z, color: p.k === 'foe' ? 0xff3b30 : 0xffffff }))
  }

  _render() {
    const d = this.d
    const pm = d.pm
    const list = this.visible()
    if (!this._el && !list.length) return
    if (!this._el) {
      this._el = document.createElement('div')
      this._el.id = 'dm-pings'
      document.body.appendChild(this._el)
    }
    // (Hidden under the pause menu and other panels.)
    const menu = !!d.s.bm?.menuOpen
    if (this._el.style.display !== (menu ? 'none' : '')) this._el.style.display = menu ? 'none' : ''
    const cam = d.s.bm?.camera
    const B = d.B
    const me = d.s.bodyPos?.() || { x: 0, y: 0, z: 0 }
    const want = new Set()
    for (const p of list) {
      const key = `${p.id}:${p.n}:${p.x},${p.y},${p.z}`
      want.add(key)
      let el = this._marks.get(key)
      if (!el) {
        el = document.createElement('div')
        el.className = `dm-ping${p.k === 'foe' ? ' foe' : ''}`
        el.style.setProperty('--c', p.k === 'foe' ? COLORS.foe : COLORS[d._teamOf(p.id)] || '#fff')
        el.innerHTML = '<i></i><span class="dm-ping-name"></span><span class="dm-ping-far"></span>'
        el.querySelector('.dm-ping-name').textContent = p.id === pm.myId ? t('dmPingYou') : p.k === 'foe' ? t('dmPingEnemy', { name: pm._name(p.id) }) : pm._name(p.id)
        this._el.appendChild(el)
        this._marks.set(key, el)
        // A teammate's new ping: a pop.
        if (p.id !== pm.myId && !this._seen.has(key)) play(() => audioEngine.playSpecial?.('pop'))
        this._seen.add(key)
      }
      const v = cam ? this._v.set(p.x * B, p.y * B, p.z * B).project(cam) : null
      const shown = !!v && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05
      el.style.display = shown ? '' : 'none'
      if (!shown) continue
      el.style.transform = `translate(${((v.x + 1) / 2) * window.innerWidth}px, ${((1 - v.y) / 2) * window.innerHeight}px)`
      el.style.opacity = String(Math.min(1, p.left))
      const far = `${Math.round(Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z))} m`
      const fe = el.lastChild
      if (fe.textContent !== far) fe.textContent = far
    }
    for (const [key, el] of this._marks) {
      if (want.has(key)) continue
      el.remove()
      this._marks.delete(key)
    }
    if (this._seen.size > 200) this._seen = new Set(want)
  }

  snap(out) {
    return this.pings.map((p) => `${p.n},${out(p.id)},${p.x},${p.y},${p.z},${p.k === 'foe' ? 1 : 0},${p.left.toFixed(1)}`).join(';')
  }

  // A guest: the host's pings (mine once the host has it).
  apply(v, ok) {
    if (typeof v !== 'string') return
    const me = this.d.pm.myId
    this.pings = v ? v.split(';').map((s) => s.split(',')).filter((a) => a.length === 7 && ok(a[1]) && [0, 2, 3, 4, 5, 6].every((i) => Number.isFinite(Number(a[i])))).slice(0, 16).map(([n, id, x, y, z, k, left]) => ({ n: +n, id, x: +x, y: +y, z: +z, k: +k ? 'foe' : 'look', left: Math.min(PING_S, +left) })) : []
    const own = this._own
    if (own && this.pings.some((p) => p.id === me && p.x === own.x && p.y === own.y && p.z === own.z)) this._own = null
  }

  dispose() {
    this._el?.remove()
    this._el = null
    this._marks.clear()
  }
}
