// Take Back the City with friends online (2026-12-25, batch 4): a game for 4
// or for 8, each on their own device. Owned by TakeBack (`takeBack.net`),
// only on a 'city' server (PlayNet.js, api/_lib/servers.js); how you start
// one: TakeBackEntry.js. Made the way the story does it (GoldFogNet.js).
//
// The host's game runs the city as always; with every sync it sends where it
// is (snapshot) and everyone else's follows (apply): which streets have
// light, what's built, the jobs, the boss, and what happened (TakeBack.tell).
// Zombies travel as on any server (SurvivalNet.js). What a friend does that
// the host has to do for them (turn a power box on, build) goes back as `u`.
//
// The owner's answers (2026-12-25):
// - It's the starter's city (`starter`): only their device saves it. A
//   friend's own city is never read or written while they're here.
// - Everybody earns and pays their own coins; everybody can build, only the
//   starter can take something down.
// - Out of health = knocked down; a friend next to you picks you up.
//   Everybody down = you all wake up at the camp, the streets you were
//   fighting for are lost, and the boss gets away.
// - The one who runs the game leaves: someone else's goes on with it. Without
//   the starter nothing is saved any more, and everyone's told.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { STREETS } from './TakeBack.js'
import { cityIsMine, forgetCityGame, noteCityGame } from './TakeBackEntry.js'

// Guesses, all of them (the first three as in the story).
const REVIVE_S = 3
const REVIVE_R = 2.4
const REVIVE_HEALTH = 0.4
const WIPE_S = 3 // everybody down this long: up again at the camp
const GONE_S = 5 // the starter away this long: they've left
const NEAR_BOX = 10 // a friend has to be this close to a box they turn on
const EVENTS = 16 // how many of the last events a snapshot carries
const ACTS = 8 // ...and of the things a friend did
const r3 = (n) => Math.round(n * 1000) / 1000

const maskOf = (ids) => STREETS.reduce((m, q, i) => (ids.has(q.id) ? m | (1 << i) : m), 0)
const idsOf = (mask) => STREETS.filter((_, i) => (mask >> i) & 1).map((q) => q.id)

export class TakeBackNet {
  // fresh: a solo game that has just become a server (Invite Friends).
  constructor(takeBack, fresh = false) {
    this.k = takeBack
    this.s = takeBack.s
    const net = this.s.net
    if (fresh) noteCityGame(net.serverId)
    this.starter = fresh || cityIsMine(net.serverId)
    this.synced = false
    // Me: knocked down, and how far I'm picked up.
    this.down = false
    this.up = 0
    this._wipe = 0
    this._gone = 0
    this._told = false
    this._pid = net.playerId
    this._ev = []
    this._evN = 0
    this._evSeen = 0
    this._acts = []
    this._actN = 0
    this._actSeen = new Map()
  }

  get net() {
    const n = this.s.net
    return n && !n.closed ? n : null
  }

  get mirror() {
    return !!this.net && !this.net.isHost
  }

  get others() {
    return this.net ? [...this.net.players.values()].filter((p) => p.seen) : []
  }

  get count() {
    return 1 + this.others.length
  }

  // Friends who are up.
  standing() {
    return this.others.filter((p) => !p.dead && !p.gf?.d)
  }

  // Is the one whose city it is still here?
  get starterHere() {
    return this.starter || this.others.some((p) => p.gf?.b)
  }

  // What the others need to know about me (PlayNet state `gf`; b: it's my city).
  me() {
    return { d: this.down ? 1 : 0, ...(this.starter ? { b: 1 } : {}), ...(this._acts.length ? { u: this._acts } : {}) }
  }

  hello() {
    if (!this.starter) this.s._message(t('tbNetHello'), 7)
  }

  // --- what goes round ---

  // Something happened once in the host's game (TakeBack.tell).
  event(kind, v = []) {
    if (this.mirror) return
    this._ev.push([++this._evN, kind, ...v.map((n) => (typeof n === 'number' ? r3(n) : n))].join(':'))
    if (this._ev.length > EVENTS) this._ev.shift()
  }

  _events(list) {
    for (const e of list) {
      const [n, kind, ...v] = String(e).split(':')
      if (!(Number(n) > this._evSeen)) continue
      this._evSeen = Number(n)
      if (kind === 'no') {
        // (The host said no to what I wanted to build.)
        if (v[1] === this.net?.playerId) this.k.build.refund(Number(v[0]))
      } else this.k.show(kind, v.map(Number))
    }
  }

  // I did something the host's game has to do.
  act(kind, ...nums) {
    this._acts.push([++this._actN, kind, ...nums].join(':'))
    if (this._acts.length > ACTS) this._acts.shift()
  }

  // (Whoever follows only counts them, so a new host does none twice.)
  _friendsActs() {
    const { k } = this
    for (const p of this.others) {
      for (const a of p.gf?.u || []) {
        const [n, kind, ...v] = String(a).split(':')
        if (!(Number(n) > (this._actSeen.get(p.pid) || 0))) continue
        this._actSeen.set(p.pid, Number(n))
        if (this.mirror || !k.ready) continue
        const nums = v.map(Number)
        if (kind === 'wake') {
          const q = STREETS[nums[0]]
          if (q && !p.gf.d && Math.hypot(p.x - q.x - 0.5, p.z - q.z - 0.5) < NEAR_BOX) k.wake(q.id)
        } else if (kind === 'make') {
          if (!k.build.forFriend(...nums)) this.event('no', [nums[0], p.pid])
        } else if (kind === 'drop') k.build.dropFor(nums[0])
      }
    }
  }

  // --- the host ---

  snapshot() {
    const { k } = this
    if (this.mirror || !k.ready) return null
    return {
      c: k.city.n, o: maskOf(k.own), p: maskOf(k.paid), d: k.done ? 1 : 0,
      b: k.build.codes(),
      j: k.jobs.flatMap((j) => [j.kind === 'wake' ? 0 : 1, k.no(j.id), r3(j.kind === 'wake' ? j.p : j.hp), j.left || 0, j.near === false ? 0 : 1, j.at || 0]),
      k: k.boss.state(),
      h: [...this._ev],
    }
  }

  _everybodyDown() {
    const { k } = this
    for (const j of [...k.jobs]) {
      if (j.kind === 'attack') k._lose(j.id)
      else k._endJob(j)
    }
    k.boss.leave('down')
    k.tell('wipe')
  }

  // --- everybody ---

  // Out of health (SurvivalDeath._hurtPlayer): never dead here.
  fall() {
    const { s } = this
    this.down = true
    this.up = 0
    s.health = 1
    s._reloadLeft = 0
    this.k.build.close()
    if (this.count > 1) s._message(t('gfNetYouDown'), 3)
    s._renderHud()
    return true
  }

  // Up again at the camp (TakeBack.show 'wipe').
  wiped() {
    const { s } = this
    const [x, y, z] = s._findBlocks('playerstart')[0] || s._defaultStart() || [0, 0, 0]
    this.down = false
    this.up = 0
    hidePill('gfdown')
    s.health = s.maxHealth
    s.reserve = Math.max(s.reserve || 0, s._startReserve())
    s.bm.tryMode.pos.set(x + 0.5, y, z + 0.5)
    s.bm.tryMode.vel?.set(0, 0, 0)
    s._message(t('tbNetWipe'), 6)
    try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
    s._renderHud()
  }

  _pickUp(dt) {
    const { s } = this
    if (!this.down) {
      const p = this.others.find((o) => o.gf?.d)
      if (p) showPill('gfdown', t('gfNetFriendDown', { name: p.nick || 'Survivor' }), true)
      else hidePill('gfdown')
      return
    }
    const me = s.bodyPos()
    const near = this.standing().some((p) => Math.hypot(p.x - me.x, p.z - me.z) < REVIVE_R && Math.abs(p.y - me.y) < 1.8)
    this.up = Math.max(0, this.up + (near ? dt : -dt))
    showPill('gfdown', `${t('couchYouAreDown')} ${this.count > 1 ? t('couchReviveHint', { n: Math.round(Math.min(1, this.up / REVIVE_S) * 100) }) : ''}`, true)
    if (this.up < REVIVE_S) return
    this.down = false
    this.up = 0
    hidePill('gfdown')
    s.health = Math.round((s.maxHealth || 100) * REVIVE_HEALTH)
    s._message(t('couchRevived'), 2)
    s._renderHud()
  }

  // Each frame, before the city's own (TakeBack.update).
  update(dt) {
    const { net } = this
    if (net && net.playerId !== this._pid) {
      // (Back in under a new name: what I did before is done.)
      this._pid = net.playerId
      this._acts = []
    }
    // Alone so far: how to bring friends.
    if (net && !net.players.size && !this.down) showPill('gfinvite', t('gfNetInvite', { n: 1, max: net.size || 4 }))
    else hidePill('gfinvite')
    this._pickUp(dt)
    this._friendsActs()
    this._gone = this.starterHere || !net ? 0 : this._gone + dt
    if (this.starterHere) this._told = false
    else if (this.k.ready && !this._told && this._gone > GONE_S) {
      this._told = true
      this.s._message(t('tbNetOver'), 8)
    }
    if (this.mirror || !this.k.ready) return
    this._wipe = this.down && !this.standing().length ? this._wipe + dt : 0
    if (this._wipe > WIPE_S) {
      this._wipe = 0
      this._everybodyDown()
    }
  }

  // My shot finished one of the host's zombies: my own loot (the host's game
  // only rolls for its own kills).
  onMyKill(z) {
    this.s.zloot?.dropFrom(z)
  }

  // --- following the host ---

  apply(v) {
    if (!this.mirror || !v || !Number.isFinite(v.c)) return
    if (this.k.ready) this._follow(v)
    else this._load(v)
  }

  _numbers(v) {
    const { k } = this
    k.city.n = Math.max(1, Math.floor(v.c))
    k.own = new Set(idsOf(v.o | 0))
    k.paid = new Set(idsOf(v.p | 0))
    k.done = !!v.d
  }

  // Before my game has put the city up: just how it stands (_begin draws it).
  _load(v) {
    const { k } = this
    this._numbers(v)
    k.build.load(v.b || [])
    k.jobs = this._jobs(v.j || [])
    k.boss.follow(v.k || [])
    this._evSeen = Number(String(v.h?.[v.h.length - 1] || '0').split(':')[0]) || 0
    this.synced = true
    this._save()
  }

  _save() {
    const { k } = this
    if (!this.starter) return
    k._save()
    k.build._save()
    k.city.save()
  }

  _jobs(list) {
    const out = []
    for (let i = 0; i + 5 < list.length; i += 6) {
      const [kind, no, f, left, near, at] = list.slice(i, i + 6)
      const id = STREETS[no]?.id
      if (!id) continue
      const old = this.k.jobAt(id)
      const j = old && (old.kind === 'attack') === !!kind ? old : { kind: kind ? 'attack' : 'wake', id, away: 0, alone: 0, spawnIn: 0, toSend: 0, alive: new Set() }
      out.push(Object.assign(j, { [kind ? 'hp' : 'p']: f, left, near: !!near, at }))
    }
    return out
  }

  _follow(v) {
    const { k } = this
    const key = [v.c, v.o, v.p, v.d].join()
    const was = k.own
    const jobs = k.jobs
    const newCity = v.c !== k.city.n
    this._numbers(v)
    k.jobs = this._jobs(v.j || [])
    k.boss.follow(v.k || [])
    const won = [...k.own].filter((id) => !was.has(id))
    const lost = [...was].filter((id) => !k.own.has(id))
    for (const id of won) k._light(id, true)
    for (const id of lost) {
      k._light(id, false)
      k._dropPeople(id)
      if (!newCity) k.build.onLost(id, k.boss.on)
    }
    // (Round you first, as in TakeBack.goDark.)
    if (newCity) k.nearFirst()
    const built = k.build.follow(v.b || [], won)
    for (const id of new Set([...won, ...lost, ...jobs.map((j) => j.id), ...k.jobs.map((j) => j.id)])) k._paint(id)
    if (won.length || lost.length || newCity) {
      k.city.dress()
      this.s._renderHud()
    }
    this._events(v.h || [])
    for (const id of won) k.build.onWon(id)
    if (built || key !== this._key) this._save()
    this._key = key
  }

  // The one who ran the game left (or the server's gone): it's mine now.
  takeOver() {
    const { k, s } = this
    this._ev = []
    this._evN = Math.max(this._evN, this._evSeen)
    this.synced = true
    if (!k.ready) return
    // The zombies here were only copies: new ones come. The boss stays.
    for (const zb of s.zombies) if (!zb.made) s._removeZombie(zb)
    s.zombies = s.zombies.filter((zb) => zb.made)
    for (const j of k.jobs) Object.assign(j, { alive: new Set(), toSend: j.left, away: 0, alone: 0, spawnIn: 0 })
    k._spawnIn = 1
    k.boss.takeOver()
  }

  dispose() {
    for (const id of ['gfdown', 'gfinvite']) hidePill(id)
  }

  // A game alone: whatever online game was mine isn't any more, so it can
  // never put an older city back over this one.
  static forget() {
    forgetCityGame()
  }
}
