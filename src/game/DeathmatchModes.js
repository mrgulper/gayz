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
// Batch 2 (2026-11-28, Gaymi's picks):
// - juggernaut (Juggernaut, free for all): the round's first kill makes
//   the killer the Juggernaut - a machine gun (JUG_GUN) and JUG_TAKES of
//   the damage. Kill the Juggernaut to become it. A point for every kill
//   as the Juggernaut and for killing the Juggernaut; first to JUG_WIN.
// - roulette (Sharpshooter Roulette, both Deathmatches): everyone holds
//   the same random gun (RR_GUNS); a new one for everyone every RR_SWAP
//   seconds, with a 3-second warning. Kills score as in Classic.
// - hardpoint (Hardpoint, both Deathmatches): a glowing zone (HP_R
//   blocks round) on walkable floor; a point a second for whoever is
//   alone in it (Team: one team alone). Two sides inside = contested,
//   nobody scores. It moves every HP_MOVE seconds; first to HP_WIN.
// Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { PLAY_WEAPONS } from './PlayWeapons.js'

export const DM_MODES_FFA = ['classic', 'gunGame', 'oitc', 'juggernaut', 'roulette', 'hardpoint']
export const DM_MODES_TEAM = ['classic', 'killConfirmed', 'roulette', 'hardpoint']
export const DM_MODE_IDS = ['classic', 'gunGame', 'oitc', 'killConfirmed', 'juggernaut', 'roulette', 'hardpoint']
export const GG_LADDER = ['gpmg', 'rifle', 'voidripper', 'shotgun', 'flamethrower', 'awp', 'rocket', 'pistol', 'tomahawk', 'melee']
export const OITC_LIVES = 3
export const OITC_MAX = 3 // bullets you can save up
export const KC_TAG_LIFE = 30
const KC_REACH = 1.3 // blocks from a tag that grab it
const KC_BOT_SEEK = 16 // blocks a bot walks to get a tag
const KC_COLORS = { r: 0xe8443a, b: 0x3a7be8 }
// Guessed numbers (not play-tested): armor, points to win, zone size.
export const JUG_GUN = 'gpmg'
export const JUG_TAKES = 0.25 // share of the damage the Juggernaut takes (4x the health)
export const JUG_WIN = 10
const JUG_COLOR = 0xff5a1a
const JUG_HUNT = 45 // blocks: bots go after the Juggernaut from this far
export const RR_GUNS = ['rifle', 'pistol', 'shotgun', 'awp', 'gpmg', 'voidripper', 'flamethrower', 'rocket', 'tomahawk']
export const RR_SWAP = 30
const RR_WARN = 3
export const HP_R = 4
export const HP_MOVE = 60
export const HP_WIN = 100
const HP_SPREAD = 38 // blocks from the middle the zone can go
const HP_GAP = 20 // a new zone at least this far from the last one
const HP_BOTS = 0.7 // share of bots that play the zone (the rest hunt)
const HP_COLORS = { none: 0xffffff, mine: 0x3ad46a, foe: 0xe8443a, both: 0xff9a1a }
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
  if (mode === 'juggernaut') return new Juggernaut(d)
  if (mode === 'roulette') return new Roulette(d)
  if (mode === 'hardpoint') return new Hardpoint(d)
  return null
}

// A gun's name ("Rifle"), for the messages.
function gunName(d, id) {
  const key = d.s.bm.game?.weapons?.getSummary?.().find((w) => w.id === id)?.nameKey
  return key ? t(key) : id
}

// The id with the biggest [main, then tiebreak] (or 'tie').
function bestOf(ids, val) {
  let best = ''
  let top = null
  let tie = false
  for (const id of ids) {
    const v = val(id)
    if (!top || v[0] > top[0] || (v[0] === top[0] && v[1] > top[1])) {
      top = v
      best = id
      tie = false
    } else if (v[0] === top[0] && v[1] === top[1]) tie = true
  }
  return tie || !best ? 'tie' : best
}

function mapLine(d, rest) {
  const line = `${t('dmMapLine', { name: d.mapName() })} · ${rest}`
  const tm = d.teams && d.pm.myTeam
  return tm ? `${line} · ${t('partyYourTeam', { team: t(tm === 'b' ? 'partyBlue' : 'partyRed') })}` : line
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

// --- Juggernaut ---

class Juggernaut {
  constructor(d) {
    this.d = d
    this.jug = ''
    this.pts = {}
    this._shown = ''
    this._prev = '' // my own gun while I'm the Juggernaut
  }

  // Only the Juggernaut can't switch guns.
  get lockGun() {
    return !!this.jug && this.jug === this.d.pm.myId
  }

  begin(people) {
    this.jug = ''
    this.pts = {}
    for (const p of people) this.pts[p.id] = 0
  }

  rename(a, b) {
    if (this.jug === a) this.jug = b
    if (this.pts[a] === undefined) return
    this.pts[b] = (this.pts[b] || 0) + this.pts[a]
    delete this.pts[a]
  }

  // The Juggernaut takes a quarter of the damage.
  hitAmount(amount, by, id) {
    return id && id === this.jug ? amount * JUG_TAKES : amount
  }

  weaponFor(id) {
    return id === this.jug ? JUG_GUN : null
  }

  _point(id) {
    this.pts[id] = (this.pts[id] || 0) + 1
    if (this.pts[id] >= JUG_WIN) this.d.pm._end(id)
  }

  _become(id) {
    this.jug = id
    this.d.hp.set(id, this.d.maxHp)
  }

  onKill(id, by) {
    if (!this.jug || id === this.jug) {
      this._become(by)
      this._point(by)
    } else if (by === this.jug) this._point(by)
  }

  onFell(id) {
    if (id === this.jug) this.jug = ''
  }

  run(people) {
    if (this.jug && !people.some((p) => p.id === this.jug)) this.jug = ''
  }

  // Bots go after the Juggernaut (it walks its own way).
  botGoal(b, people) {
    const d = this.d
    if (!this.jug || b.id === this.jug || !d.hp.has(this.jug)) return null
    const j = people.find((p) => p.id === this.jug)
    if (!j) return null
    const dist = Math.hypot(j.x - b.x, j.z - b.z)
    if (dist < 12 || dist > JUG_HUNT) return null
    return d._navStep(b, j, d.pm._dt || 1 / 60) || j
  }

  markColor(id) {
    return id === this.jug ? JUG_COLOR : null
  }

  timeUp() {
    const k = this.d._kills()
    this.d.pm._end(bestOf(Object.keys(k), (id) => [this.pts[id] || 0, k[id] || 0]))
  }

  // My gun: the machine gun while I'm the Juggernaut, then my own back.
  events() {
    const d = this.d
    const pm = d.pm
    const s = d.s
    const me = pm.myId
    const am = pm.phase === 'play' && this.jug === me
    if (am && s.weaponId !== JUG_GUN) {
      this._prev = s.weaponId
      s.forceWeapon?.(JUG_GUN)
    } else if (!am && this._prev) {
      const prev = this._prev
      this._prev = ''
      if (s.weaponId === JUG_GUN) s.forceWeapon?.(prev)
    }
    if (pm.phase !== 'play' || this.jug === this._shown) return
    this._shown = this.jug
    if (!this.jug) return
    s._message(am ? t('jugYou') : t('jugNew', { name: pm._name(this.jug) }), 2)
    ding()
    s._renderHud()
  }

  hud() {
    const d = this.d
    const me = d.pm.myId
    return `${t('dmModeJuggernaut')} · ${t('jugHud', { p: this.pts[me] || 0, n: JUG_WIN, name: this.jug ? d.pm._name(this.jug) : t('jugNone') })}`
  }

  startText() {
    return mapLine(this.d, t('jugStart', { n: JUG_WIN }))
  }

  boardRows() {
    const d = this.d
    const k = d._kills()
    return Object.entries(k).map(([id, n]) => ({ id, k: `${n} (${t('dmPts', { n: this.pts[id] || 0 })})`, d: d.deaths[id] || 0, p: this.pts[id] || 0, kn: n })).sort((a, b) => b.p - a.p || b.kn - a.kn || a.d - b.d)
  }

  snap(out) {
    const jp = {}
    for (const [id, n] of Object.entries(this.pts)) jp[out(id)] = n
    return { jg: this.jug ? out(this.jug) : '', jp }
  }

  apply(x) {
    if (typeof x?.jg === 'string' && (x.jg === '' || okId(x.jg))) this.jug = x.jg
    if (x?.jp && typeof x.jp === 'object') this.pts = Object.fromEntries(Object.entries(x.jp).filter(([id, n]) => okId(id) && Number.isFinite(n)))
  }

  dispose() {
    if (this._prev && this.d.s.weaponId === JUG_GUN) this.d.s.forceWeapon?.(this._prev)
    this._prev = ''
  }
}

// --- Sharpshooter Roulette ---

class Roulette {
  constructor(d) {
    this.d = d
    this.lockGun = true
    this.gun = RR_GUNS[0]
    this.left = RR_SWAP
    this.n = 0
    this._shownN = -1
    this._warned = 0
  }

  _pick() {
    const others = RR_GUNS.filter((g) => g !== this.gun)
    this.gun = others[Math.floor(Math.random() * others.length)]
    this.left = RR_SWAP
    this.n++
  }

  begin() {
    this._pick()
  }

  weaponFor() {
    return this.gun
  }

  run(people, dt) {
    if (this.d.pm.phase !== 'play') return
    this.left -= dt
    if (this.left <= 0) this._pick()
  }

  // Everyone holds the round's gun; a warning before it changes.
  events() {
    const d = this.d
    const pm = d.pm
    const s = d.s
    if (pm.phase !== 'play') return
    if (s.weaponId !== this.gun) s.forceWeapon?.(this.gun)
    if (this.n !== this._shownN) {
      if (this._shownN >= 0) {
        s._message(t('rrNew', { gun: gunName(d, this.gun) }), 1.8)
        ding()
      }
      this._shownN = this.n
      this._warned = 0
      s._renderHud()
      return
    }
    const sec = Math.ceil(this.left)
    if (sec <= RR_WARN && sec >= 1 && sec !== this._warned) {
      this._warned = sec
      s._message(t('rrSoon', { n: sec }), 0.9)
      s._renderHud()
    }
  }

  // A guest counts down between syncs.
  draw(dt) {
    if (!this.d.pm.runs && this.d.pm.phase === 'play') this.left = Math.max(0, this.left - (dt || 0))
  }

  hud(base) {
    const gun = t('rrHud', { gun: gunName(this.d, this.gun), n: Math.max(0, Math.ceil(this.left)) })
    return `${t('dmModeRoulette')} · ${gun}${base ? ` · ${base}` : ''}`
  }

  startText() {
    return mapLine(this.d, t('rrStart', { n: RR_SWAP }))
  }

  snap() {
    return { rg: this.gun, rl: Math.round(this.left * 10) / 10, rn: this.n }
  }

  apply(x) {
    if (RR_GUNS.includes(x?.rg)) this.gun = x.rg
    if (Number.isFinite(x?.rl)) this.left = x.rl
    if (Number.isFinite(x?.rn)) this.n = x.rn
  }
}

// --- Hardpoint ---

class Hardpoint {
  constructor(d) {
    this.d = d
    this.noKillScore = true
    this.zone = null // { x, z } from home
    this.zn = 0
    this.left = HP_MOVE
    this.holder = '' // '' nobody, 'c' contested, else an id (Team: 'r' / 'b')
    this.pts = {} // free for all (Team: pm.score)
    this._acc = {}
    this._shownZn = -1
    this._mesh = null
  }

  get team() {
    return !!this.d.teams
  }

  begin(people) {
    this.pts = {}
    this._acc = {}
    if (!this.team) for (const p of people) this.pts[p.id] = 0
    this.holder = ''
    this._move()
  }

  rename(a, b) {
    if (this.holder === a) this.holder = b
    if (this.pts[a] === undefined) return
    this.pts[b] = (this.pts[b] || 0) + this.pts[a]
    delete this.pts[a]
  }

  // A new spot on walkable floor (the bots' ground map), away from the
  // last one; no map yet: one of the map's waypoints.
  _move() {
    const d = this.d
    const half = d.map.half
    const n = half * 2 + 1
    const g = d.pm.home ? d._navGrid() : null
    const last = this.zone
    const ok = (x, z) => {
      if (Math.hypot(x, z) > HP_SPREAD) return false
      if (last && Math.hypot(x - last.x, z - last.z) < HP_GAP) return false
      let walk = 0
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) walk += g[(x + i + half) * n + (z + j + half)] || 0
      return walk >= 7
    }
    let at = null
    if (g) {
      for (let tries = 0; tries < 400 && !at; tries++) {
        const x = Math.round((Math.random() * 2 - 1) * HP_SPREAD)
        const z = Math.round((Math.random() * 2 - 1) * HP_SPREAD)
        if (ok(x, z)) at = { x, z }
      }
    }
    if (!at) {
      const ways = d.map.waypoints.filter(([x, z]) => !last || Math.hypot(x - last.x, z - last.z) >= HP_GAP)
      const [x, z] = (ways.length ? ways : d.map.waypoints)[Math.floor(Math.random() * (ways.length || d.map.waypoints.length))]
      at = { x, z }
    }
    this.zone = at
    this.zn++
    this.left = HP_MOVE
  }

  // The zone's middle in the world.
  where() {
    const h = this.d.pm.home
    if (!h || !this.zone) return null
    // (home.y is where feet stand on the arena floor.)
    return { x: Math.floor(h.x) + this.zone.x + 0.5, z: Math.floor(h.z) + this.zone.z + 0.5, y: h.y }
  }

  _inZone(p, w) {
    return Math.hypot(p.x - w.x, p.z - w.z) <= HP_R && p.y > w.y - 1.5 && p.y < w.y + 4
  }

  _key(id) {
    return this.team ? this.d._teamOf(id) : id
  }

  run(people, dt) {
    const d = this.d
    const pm = d.pm
    if (pm.phase !== 'play') return
    if (!this.zone) this._move()
    this.left -= dt
    if (this.left <= 0) this._move()
    const w = this.where()
    if (!w) return
    const keys = new Set()
    for (const p of people) {
      if (!d.hp.has(p.id) || d.prot.has(p.id) || d.isOut(p.id) || !this._inZone(p, w)) continue
      const k = this._key(p.id)
      if (k) keys.add(k)
    }
    this.holder = keys.size === 0 ? '' : keys.size > 1 ? 'c' : [...keys][0]
    if (!this.holder || this.holder === 'c') return
    const k = this.holder
    this._acc[k] = (this._acc[k] || 0) + dt
    while (this._acc[k] >= 1) {
      this._acc[k] -= 1
      const box = this.team ? pm.score : this.pts
      box[k] = (box[k] || 0) + 1
      if (box[k] >= HP_WIN) return pm._end(k)
    }
  }

  // Most bots walk to the zone and stay in it; the rest hunt.
  botGoal(b) {
    const d = this.d
    if (b.hpGo === undefined) b.hpGo = Math.random() < HP_BOTS
    const w = this.where()
    if (!b.hpGo || !w) return null
    if (b.hpZn !== this.zn) {
      b.hpZn = this.zn
      b.hpA = Math.random() * Math.PI * 2
    }
    if (Math.hypot(w.x - b.x, w.z - b.z) > HP_R - 1) return d._navStep(b, { id: `hp${this.zn}`, x: w.x, z: w.z }, d.pm._dt || 1 / 60) || w
    return { x: w.x + Math.cos(b.hpA) * 1.8, z: w.z + Math.sin(b.hpA) * 1.8 }
  }

  _mine(k) {
    const pm = this.d.pm
    return this.team ? k === pm.myTeam : k === pm.myId
  }

  _state() {
    if (!this.holder) return 'none'
    if (this.holder === 'c') return 'both'
    return this._mine(this.holder) ? 'mine' : 'foe'
  }

  timeUp() {
    const pm = this.d.pm
    if (this.team) {
      const r = pm.score.r || 0
      const b = pm.score.b || 0
      return pm._end(r === b ? 'tie' : r > b ? 'r' : 'b')
    }
    const k = this.d._kills()
    pm._end(bestOf(Object.keys(k), (id) => [this.pts[id] || 0, k[id] || 0]))
  }

  events() {
    const d = this.d
    if (d.pm.phase !== 'play' || this.zn === this._shownZn) return
    if (this._shownZn >= 0) {
      d.s._message(t('hpMoved'), 1.8)
      ding()
    }
    this._shownZn = this.zn
  }

  // The zone: a glowing ring on the floor and a see-through wall round it,
  // coloured by who holds it.
  draw(dt) {
    const d = this.d
    const s = d.s
    const B = s.B
    if (!d.pm.runs && d.pm.phase === 'play') this.left = Math.max(0, this.left - (dt || 0))
    const w = d.pm.phase === 'play' || d.pm.phase === 'end' ? this.where() : null
    if (!w) {
      if (this._mesh) this._mesh.visible = false
      return
    }
    if (!this._mesh) {
      const g = new THREE.Group()
      this._wallMat = new THREE.MeshBasicMaterial({ color: HP_COLORS.none, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })
      this._ringMat = new THREE.MeshBasicMaterial({ color: HP_COLORS.none, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
      this._wallGeo = new THREE.CylinderGeometry(HP_R * B, HP_R * B, 3 * B, 40, 1, true)
      this._ringGeo = new THREE.RingGeometry((HP_R - 0.35) * B, HP_R * B, 48)
      const wall = new THREE.Mesh(this._wallGeo, this._wallMat)
      wall.position.y = 1.5 * B
      const ring = new THREE.Mesh(this._ringGeo, this._ringMat)
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 0.06 * B
      g.add(wall, ring)
      g.userData.dmZone = true
      s.bm.scene.add(g)
      this._mesh = g
    }
    const c = HP_COLORS[this._state()]
    this._wallMat.color.setHex(c)
    this._ringMat.color.setHex(c)
    this._wallMat.opacity = 0.14 + Math.sin(performance.now() / 300) * 0.05
    this._mesh.visible = true
    this._mesh.position.set(w.x * B, w.y * B, w.z * B)
  }

  mapDots() {
    const w = this.d.pm.phase === 'play' ? this.where() : null
    return w ? [{ x: w.x, z: w.z, color: HP_COLORS[this._state()], r: 2 }] : []
  }

  hud(base) {
    const d = this.d
    const pm = d.pm
    const st = this._state()
    const bits = [t('dmModeHardpoint')]
    if (this.team) bits.push(base)
    else bits.push(t('hpHud', { p: this.pts[pm.myId] || 0, n: HP_WIN }))
    bits.push(t('hpMoves', { s: Math.max(0, Math.ceil(this.left)) }))
    if (st !== 'none') bits.push(t(st === 'mine' ? 'hpYours' : st === 'both' ? 'hpContested' : 'hpEnemy'))
    return bits.filter(Boolean).join(' · ')
  }

  startText() {
    return mapLine(this.d, t('hpStart', { n: HP_WIN, m: HP_MOVE }))
  }

  boardRows() {
    if (this.team) return null
    const d = this.d
    const k = d._kills()
    return Object.entries(k).map(([id, n]) => ({ id, k: `${n} (${t('dmPts', { n: this.pts[id] || 0 })})`, d: d.deaths[id] || 0, p: this.pts[id] || 0, kn: n })).sort((a, b) => b.p - a.p || b.kn - a.kn || a.d - b.d)
  }

  snap(out) {
    const hs = {}
    for (const [id, n] of Object.entries(this.pts)) hs[out(id)] = n
    const h = this.holder
    return { hz: this.zone ? `${this.zone.x},${this.zone.z}` : '', hn: this.zn, hl: Math.round(this.left * 10) / 10, hh: !h || h === 'c' || this.team ? h : out(h), hs }
  }

  apply(x) {
    if (typeof x?.hz === 'string') {
      const [zx, zz] = x.hz.split(',').map(Number)
      this.zone = x.hz && Number.isFinite(zx) && Number.isFinite(zz) ? { x: zx, z: zz } : null
    }
    if (Number.isFinite(x?.hn)) this.zn = x.hn
    if (Number.isFinite(x?.hl)) this.left = x.hl
    if (typeof x?.hh === 'string' && (['', 'c', 'r', 'b'].includes(x.hh) || okId(x.hh))) this.holder = x.hh
    if (x?.hs && typeof x.hs === 'object') this.pts = Object.fromEntries(Object.entries(x.hs).filter(([id, n]) => okId(id) && Number.isFinite(n)))
  }

  dispose() {
    if (this._mesh) this.d.s.bm.scene.remove(this._mesh)
    this._mesh = null
    this._wallGeo?.dispose()
    this._ringGeo?.dispose()
    this._wallMat?.dispose()
    this._ringMat?.dispose()
  }
}
