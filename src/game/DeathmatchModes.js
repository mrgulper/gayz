// Deathmatch modes (2026-11-28, Gaymi's idea list: "build all", batch 1 of
// 4). Picked under Game Mode > Deathmatch (settings.dmVariant); the host's
// pick travels with the round (`vr`), so everyone on a server plays the
// same one. Each mode is a small rules object PartyDeathmatch asks at its
// hooks (begin, onKill, onFell, run, botGoal, weaponFor, hitAmount,
// events, draw, timeUp, hud, startText, snap / apply, dispose):
//
// - gunGame (Gun Game, free for all): everyone starts on the first of
//   GG_LADDER's 10 guns; every kill moves you to the next. A kill with the
//   last one (the knife) wins the round straight away. A knife or
//   tomahawk kill sends the one who died back a gun. The game picks your
//   gun (no Switch Weapon). Time up: the furthest along wins.
// - oitc (One in the Chamber, free for all): a pistol with one bullet and
//   a knife; every hit kills. A kill gives a bullet back (up to
//   OITC_MAX). OITC_LIVES lives each; out of lives = out, watching the
//   rest. The last one in wins; time up: the most lives left.
// - killConfirmed (Kill Confirmed, Team Deathmatch only): a kill scores
//   nothing by itself - it drops a tag where they died. Grab an enemy's
//   tag: a point for your team ("Kill confirmed"). Grab your own team's:
//   no point for them ("Kill denied"). Tags go after KC_TAG_LIFE seconds.
//   Bots go for tags close by.
// Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { PLAY_WEAPONS } from './PlayWeapons.js'

export const DM_MODES_FFA = ['classic', 'gunGame', 'oitc']
export const DM_MODES_TEAM = ['classic', 'killConfirmed']
export const DM_MODE_IDS = ['classic', 'gunGame', 'oitc', 'killConfirmed']
export const GG_LADDER = ['gpmg', 'rifle', 'voidripper', 'shotgun', 'flamethrower', 'awp', 'rocket', 'pistol', 'tomahawk', 'melee']
export const OITC_LIVES = 3
export const OITC_MAX = 3 // bullets you can save up
export const KC_TAG_LIFE = 30
const KC_REACH = 1.3 // blocks from a tag that grab it
const KC_BOT_SEEK = 16 // blocks a bot walks to get a tag
const KC_COLORS = { r: 0xe8443a, b: 0x3a7be8 }
const okId = (id) => /^(?:b\d{1,4}|[A-Za-z0-9]{4,40}|me)$/.test(id)

// The mode a Deathmatch (team or not) plays: its own pick if it fits,
// else Classic.
export function dmModeFor(v, team) {
  const list = team ? DM_MODES_TEAM : DM_MODES_FFA
  return list.includes(v) ? v : 'classic'
}

export function makeDmRules(mode, d) {
  if (mode === 'gunGame') return new GunGame(d)
  if (mode === 'oitc') return new OneInTheChamber(d)
  if (mode === 'killConfirmed') return new KillConfirmed(d)
  return null
}

// A gun's name ("Rifle"), for the messages.
function gunName(d, id) {
  const key = d.s.bm.game?.weapons?.getSummary?.().find((w) => w.id === id)?.nameKey
  return key ? t(key) : id
}

function ding() {
  try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
}

// --- Gun Game ---

class GunGame {
  constructor(d) {
    this.d = d
    this.lvl = {}
    this.lockGun = true
    this._shownLvl = -1
  }

  _lvl(id) {
    return Math.max(0, Math.min(GG_LADDER.length - 1, this.lvl[id] || 0))
  }

  begin(people) {
    this.lvl = {}
    for (const p of people) this.lvl[p.id] = 0
    this._shownLvl = -1
  }

  rename(a, b) {
    if (this.lvl[a] === undefined) return
    this.lvl[b] = this.lvl[a]
    delete this.lvl[a]
  }

  weaponFor(id) {
    return GG_LADDER[this._lvl(id)]
  }

  onKill(id, by) {
    const used = this.weaponFor(by)
    const at = this._lvl(by)
    // A knife (or tomahawk) kill: they go back a gun.
    if (PLAY_WEAPONS[used]?.melee) this.lvl[id] = Math.max(0, this._lvl(id) - 1)
    if (at >= GG_LADDER.length - 1) {
      this.d.pm._end(by)
      return
    }
    this.lvl[by] = at + 1
  }

  // Time up: the furthest along wins (then the most kills).
  timeUp() {
    const k = this.d._kills()
    let best = ''
    let top = null
    let tie = false
    for (const id of Object.keys(k)) {
      const v = [this._lvl(id), k[id] || 0]
      if (!top || v[0] > top[0] || (v[0] === top[0] && v[1] > top[1])) {
        top = v
        best = id
        tie = false
      } else if (v[0] === top[0] && v[1] === top[1]) tie = true
    }
    this.d.pm._end(tie || !best ? 'tie' : best)
  }

  // My gun is the one my place on the ladder says.
  events() {
    const d = this.d
    const pm = d.pm
    if (pm.phase !== 'play') return
    const me = pm.myId
    const n = this._lvl(me)
    const want = GG_LADDER[n]
    if (d.s.weaponId !== want) d.s.forceWeapon?.(want)
    if (n === this._shownLvl) return
    if (this._shownLvl >= 0) {
      if (n > this._shownLvl) {
        d.s._message(n === GG_LADDER.length - 1 ? t('ggLastGun') : t('ggNextGun', { gun: gunName(d, want) }), 2)
      } else d.s._message(t('ggDemoted', { n: n + 1 }), 2)
    }
    this._shownLvl = n
    d.s._renderHud()
  }

  hud() {
    const d = this.d
    const me = d.pm.myId
    const n = this._lvl(me)
    return `${t('dmModeGunGame')} · ${t('ggHud', { n: n + 1, max: GG_LADDER.length, gun: gunName(d, GG_LADDER[n]) })}`
  }

  startText() {
    return `${t('dmMapLine', { name: this.d.mapName() })} · ${t('ggStart', { max: GG_LADDER.length })}`
  }

  // The board: furthest along first; the kills column shows the gun
  // number too.
  boardRows() {
    const k = this.d._kills()
    return Object.entries(k).map(([id, n]) => ({ id, k: `${n} (${t('ggBoardGun', { n: this._lvl(id) + 1 })})`, d: this.d.deaths[id] || 0, lv: this._lvl(id), kn: n })).sort((a, b) => b.lv - a.lv || b.kn - a.kn || a.d - b.d)
  }

  snap(out) {
    const gl = {}
    for (const [id, n] of Object.entries(this.lvl)) gl[out(id)] = n
    return { gl }
  }

  apply(x) {
    if (x?.gl && typeof x.gl === 'object') this.lvl = Object.fromEntries(Object.entries(x.gl).filter(([id, n]) => okId(id) && Number.isFinite(n)))
  }
}

// --- One in the Chamber ---

class OneInTheChamber {
  constructor(d) {
    this.d = d
    this.out = new Set()
    this.ammo = {} // bots' bullets (where it runs)
    this.lockGun = true
    this.noEndlessAmmo = true
    this.myBullets = 1
    this._myDeaths = 0
    this._seenFeed = 0
  }

  begin(people) {
    this.out.clear()
    this.ammo = {}
    for (const p of people) this.ammo[p.id] = 1
    this.myBullets = 1
    this._myDeaths = 0
    this._seenFeed = this.d.feedN
  }

  rename(a, b) {
    if (this.out.delete(a)) this.out.add(b)
  }

  isOut(id) {
    return this.out.has(id)
  }

  // Every hit kills.
  hitAmount() {
    return 1e6
  }

  weaponFor(id) {
    if (!this.d.pm.bots.has(id)) return null
    return (this.ammo[id] ?? 1) > 0 ? 'pistol' : 'melee'
  }

  onBotFired(b) {
    if (b.w === 'pistol') this.ammo[b.id] = Math.max(0, (this.ammo[b.id] ?? 1) - 1)
  }

  onPlaced(b) {
    this.ammo[b.id] = 1
  }

  _died(id) {
    if ((this.d.deaths[id] || 0) < OITC_LIVES) return
    this.out.add(id)
    this.d.hp.delete(id)
    this.d.prot.delete(id)
  }

  onKill(id, by) {
    if (this.d.pm.bots.has(by)) this.ammo[by] = Math.min(OITC_MAX, (this.ammo[by] ?? 0) + 1)
    this._died(id)
  }

  onFell(id) {
    this._died(id)
  }

  _alive(people) {
    return people.filter((p) => !this.out.has(p.id))
  }

  // The last one in wins.
  run(people) {
    const pm = this.d.pm
    if (pm.phase !== 'play' || people.length < 2) return
    const alive = this._alive(people)
    if (alive.length <= 1) pm._end(alive[0]?.id || 'tie')
  }

  // Out bots wait under the floor, out of sight.
  parkOut(b) {
    if (!this.out.has(b.id)) return false
    const h = this.d.pm.home
    b.x = b.tx = h.x
    b.z = b.tz = h.z
    b.y = b.ty = h.y - 31
    b.vy = 0
    return true
  }

  timeUp() {
    const d = this.d
    const k = d._kills()
    let best = ''
    let top = null
    let tie = false
    for (const id of Object.keys(k)) {
      const v = [this.out.has(id) ? 0 : OITC_LIVES - (d.deaths[id] || 0), k[id] || 0]
      if (!top || v[0] > top[0] || (v[0] === top[0] && v[1] > top[1])) {
        top = v
        best = id
        tie = false
      } else if (v[0] === top[0] && v[1] === top[1]) tie = true
    }
    d.pm._end(tie || !best ? 'tie' : best)
  }

  // My pistol holds my bullets; none left: the knife.
  events() {
    const d = this.d
    const pm = d.pm
    const s = d.s
    if (pm.phase !== 'play') return
    const me = pm.myId
    const deaths = d.deaths[me] || 0
    if (deaths > this._myDeaths) this.myBullets = 1
    this._myDeaths = deaths
    if (s.weaponId === 'pistol' && Number.isFinite(s.mag) && s.mag < this.myBullets) this.myBullets = Math.max(0, s.mag)
    for (const f of d.feed) {
      if (f.n <= this._seenFeed) continue
      if (f.k === me && f.v !== me && !this.out.has(me)) {
        this.myBullets = Math.min(OITC_MAX, this.myBullets + 1)
        s.forceWeapon?.('pistol', this.myBullets, 0)
        s._message(t('oitcBulletBack'), 1.2)
      }
    }
    this._seenFeed = Math.max(this._seenFeed, d.feedN)
    const want = this.myBullets > 0 ? 'pistol' : 'melee'
    if (s.weaponId !== want || (want === 'pistol' && s.mag !== this.myBullets)) s.forceWeapon?.(want, want === 'pistol' ? this.myBullets : null, 0)
  }

  draw() {
    for (const b of this.d.pm.bots.values()) if (b.group) b.group.visible = !this.out.has(b.id)
  }

  hud() {
    const d = this.d
    const pm = d.pm
    const me = pm.myId
    const lives = this.out.has(me) ? 0 : OITC_LIVES - (d.deaths[me] || 0)
    const left = this._alive(pm._people()).length
    return `${t('dmModeOitc')} · ${t('oitcHud', { b: this.out.has(me) ? 0 : this.myBullets, l: Math.max(0, lives), a: left })}`
  }

  startText() {
    return `${t('dmMapLine', { name: this.d.mapName() })} · ${t('oitcStart', { n: OITC_LIVES })}`
  }

  snap(out) {
    return { ou: [...this.out].map(out) }
  }

  apply(x) {
    if (Array.isArray(x?.ou)) this.out = new Set(x.ou.filter((id) => typeof id === 'string' && okId(id)))
  }
}

// --- Kill Confirmed ---

class KillConfirmed {
  constructor(d) {
    this.d = d
    this.noKillScore = true
    this.tags = [] // { n, x, y, z, tm (the team of the one who died), age }
    this.tagN = 0
    this.picks = [] // { n, by, c (true: confirmed) }
    this.pickN = 0
    this._seen = 0
    this._meshes = new Map()
    this._geo = null
    this._mats = null
  }

  begin() {
    this.tags = []
    this.picks = []
    this._seen = this.pickN
  }

  onKill(id, by, at) {
    if (!at) return
    const tm = this.d._teamOf(id)
    if (!tm) return
    this.tags.push({ n: ++this.tagN, x: at.x, y: at.y, z: at.z, tm, age: 0 })
    this.tags = this.tags.slice(-24)
  }

  run(people, dt) {
    const d = this.d
    const pm = d.pm
    if (pm.phase !== 'play') return
    for (const g of this.tags) g.age += dt
    this.tags = this.tags.filter((g) => {
      if (g.age > KC_TAG_LIFE) return false
      for (const p of people) {
        const tm = d._teamOf(p.id)
        if (!tm || !d.hp.has(p.id) || d.prot.has(p.id)) continue
        if (Math.hypot(p.x - g.x, p.z - g.z) > KC_REACH || Math.abs(p.y - g.y) > 2.2) continue
        const c = tm !== g.tm
        if (c) pm.score[tm] = (pm.score[tm] || 0) + 1
        this.picks.push({ n: ++this.pickN, by: p.id, c })
        this.picks = this.picks.slice(-6)
        return false
      }
      return true
    })
  }

  // A bot walks to a tag close by (an enemy's to score, its own team's to
  // deny it).
  botGoal(b) {
    let best = null
    let bd = KC_BOT_SEEK
    for (const g of this.tags) {
      if (Math.abs(g.y - b.y) > 3) continue
      const dist = Math.hypot(g.x - b.x, g.z - b.z)
      if (dist < bd) {
        bd = dist
        best = g
      }
    }
    return best ? { x: best.x, z: best.z } : null
  }

  events() {
    const pm = this.d.pm
    for (const p of this.picks) {
      if (p.n <= this._seen) continue
      if (p.by === pm.myId) {
        this.d.s._message(t(p.c ? 'kcConfirmed' : 'kcDenied'), 1.5)
        ding()
      }
    }
    this._seen = Math.max(this._seen, this.pickN)
  }

  // The tags: a little team-coloured card spinning over where they died.
  draw(dt) {
    const s = this.d.s
    const B = s.B
    if (!this._geo) {
      this._geo = new THREE.BoxGeometry(0.42 * B, 0.56 * B, 0.08 * B)
      this._mats = Object.fromEntries(Object.entries(KC_COLORS).map(([k, c]) => [k, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.6 })]))
    }
    const live = new Set()
    const now = performance.now() / 1000
    for (const g of this.tags) {
      live.add(g.n)
      let m = this._meshes.get(g.n)
      if (!m) {
        m = new THREE.Mesh(this._geo, this._mats[g.tm] || this._mats.r)
        m.userData.dmTag = true
        s.bm.scene.add(m)
        this._meshes.set(g.n, m)
      }
      m.position.set(g.x * B, (g.y + 0.9 + Math.sin(now * 3 + g.n) * 0.12) * B, g.z * B)
      m.rotation.y += (dt || 0.016) * 2.4
    }
    for (const [n, m] of this._meshes) {
      if (live.has(n)) continue
      s.bm.scene.remove(m)
      this._meshes.delete(n)
    }
  }

  hud(base) {
    return `${t('dmModeKillConfirmed')} · ${base}`
  }

  startText() {
    const d = this.d
    const tm = d.pm.myTeam
    return `${t('dmMapLine', { name: d.mapName() })} · ${t('kcStart', { n: Math.round(d.pm.left / 60) || 5, size: d.size, team: t(tm === 'b' ? 'partyBlue' : 'partyRed') })}`
  }

  snap() {
    const r = (v) => Math.round(v * 10) / 10
    return { tg: this.tags.map((g) => `${g.n},${r(g.x)},${r(g.y)},${r(g.z)},${g.tm}`).join(';'), pk: this.picks.map((p) => `${p.n},${this.d.pm._out(p.by)},${p.c ? 1 : 0}`).join(';'), pn: this.pickN }
  }

  apply(x) {
    if (typeof x?.tg === 'string') {
      this.tags = x.tg.split(';').map((s) => s.split(',')).filter((a) => a.length === 5 && (a[4] === 'r' || a[4] === 'b')).map(([n, gx, gy, gz, tm]) => ({ n: Number(n) || 0, x: Number(gx) || 0, y: Number(gy) || 0, z: Number(gz) || 0, tm, age: 0 })).slice(-24)
    }
    if (typeof x?.pk === 'string') {
      this.picks = x.pk.split(';').map((s) => s.split(',')).filter((a) => a.length === 3 && okId(a[1])).map(([n, by, c]) => ({ n: Number(n) || 0, by, c: c === '1' })).slice(-6)
    }
    if (Number.isFinite(x?.pn)) this.pickN = x.pn
  }

  dispose() {
    for (const m of this._meshes.values()) this.d.s.bm.scene.remove(m)
    this._meshes.clear()
    this._geo?.dispose()
    if (this._mats) for (const m of Object.values(this._mats)) m.dispose()
  }
}
