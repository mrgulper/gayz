// The Gold Fog story with friends online (2026-12-24, batch 1: Missions
// 1-5): a game for 4 or for 8, each on their own device. Owned by GoldFog
// (`fog.online`), only on a 'story' server (PlayNet.js, api/_lib/servers.js).
//
// The host's game runs the story as always; a few times a second it sends
// where it is (snapshot) and everyone else's follows it (apply): the same
// steps, but no zombies, damage or goals of their own (`mirror`). Zombies
// themselves travel as on any server (SurvivalNet.js).
//
// Gaymi's picks (2026-12-24):
// - Everyone's progress goes up, only if it was their next mission.
// - Out of health = knocked down; a friend next to you picks you up.
//   Everybody down = the mission starts again.
// - Harder with each player (GoldFogCoop.js); everyone has a job in the
//   team jobs (GoldFogTeam.js).
// - Join any time, next to the group.
// - The starter leaves: someone else takes over, and the group starts the
//   part of the mission they were on again (takeOver).
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { closeScreen } from './CampScreen.js'
import { showPill, hidePill } from './PlayPills.js'
import { ONLINE_MISSIONS } from './GoldFogEntry.js'
import { STORY_Y } from './GoldFogPlaces.js'
import { movePlayer } from './GoldFogTeam.js'
import { getKeyFor } from './Keybinds.js'
import { standing } from './GoldFogCoop.js'

// Guesses, all of them.
const REVIVE_S = 3
const REVIVE_R = 2.4
const REVIVE_HEALTH = 0.4
const RETRY_S = 6 // from "mission failed" to trying again
const SCENE_MAX_S = 30 // once someone's done reading, the talking waits this long for the rest
const AFK_S = 30 // standing still this long: team jobs don't wait for you
const FOLLOW = 10

const PLAYING = 0
const FAILED = 2
const WON = 3
const FAILS = ['gfFailDown', 'gfFailKeeper', 'gfFailRunner', 'gfFailTrain', 'gfFailCave', 'gfFailGate', 'gfFailFerry', 'gfFailGreen', 'gfFailNana', 'gfFailLock', 'gfFailVictor', 'gfFailCrack', 'gfFailHeart']
const KINDS = ['coins', 'gem', 'ammo', 'power']
const POWERS = ['fire', 'speed', 'shield']
// What a zombie is or carries (snapshot `z`).
const MARK = { battery: 1, part: 2, run: 3, side: 4, mini: 5, captain: 6, guard: 7, line: 8, boss: 9 }
const ITEM = { battery: 0, part: 1, map: 2, log: 3, heart: 4 }
const OWN = 10 // ...and from here on, a place's own things (F.line.item)
const DRESS = 20 // a zombie a place dressed up (F.line.dress), from here on
const LOOT = 30 // how many of the last loot drops a snapshot carries (ten a list)
const EVENTS = 16 // how many of the last events a snapshot carries
const ACTS = 8 // ...and of the things a friend did
const r2 = (n) => Math.round(n * 100) / 100

export class FogNet {
  constructor(fog) {
    this.F = fog
    // Which try this is (goes up each time a mission starts), and the step
    // a mirror may go to.
    this.run = 0
    this.target = -1
    this.quiet = false
    this.synced = false
    this.state = PLAYING
    this.left = 0
    // Me: knocked down, how far I'm picked up, the talking I've read, the
    // run I pressed Play Again on.
    this.down = false
    this.up = 0
    this.read = -1
    this.again = 0
    this._sceneT = 0
    this._loot = []
    this._lootN = 0
    this._lootSeen = -1
    this._itemN = 0
    this._t = 0
    this._moved = new Map()
    // Things that happen once (a boss's throw...), host to everyone; and
    // what a friend did (pressed Use on something...), to the host.
    this._ev = []
    this._evN = 0
    this._evSeen = -1
    this._acts = []
    this._actN = 0
    this._actSeen = new Map()
  }

  // Something happened once in the host's game: everyone's gets it, in
  // F.line's or the fight's on(kind, nums).
  event(kind, ...nums) {
    if (this.mirror) return
    this._ev.push([++this._evN, kind, ...nums.map(r2)].join(':'))
    if (this._ev.length > EVENTS) this._ev.shift()
  }

  _events(list) {
    for (const e of list) {
      const [n, kind, ...nums] = String(e).split(':')
      if (!(Number(n) > this._evSeen)) continue
      this._evSeen = Number(n)
      const v = nums.map(Number)
      if (!this.F._fight?.on?.(kind, v)) this.F.line?.on?.(kind, v)
    }
  }

  // I did something the host's game has to do: its F.line.act(kind, nums, who).
  act(kind, ...nums) {
    this._acts.push([++this._actN, kind, ...nums.map(r2)].join(':'))
    if (this._acts.length > ACTS) this._acts.shift()
  }

  // (Whoever follows only counts them, so a new host does none twice.)
  _friendsActs() {
    for (const p of this.others) {
      for (const a of p.gf?.u || []) {
        const [n, kind, ...nums] = String(a).split(':')
        if (!(Number(n) > (this._actSeen.get(p.pid) || 0))) continue
        this._actSeen.set(p.pid, Number(n))
        if (this.mirror || this.F.over || p.gf.d) continue
        if (kind === 'use') {
          p.useYaw = Number(nums[0]) || 0
          this.F.line?.use(p)
        } else this.F.line?.act?.(kind, nums.map(Number), p)
      }
    }
  }

  // I pressed Use on something of the story's (the place's ask(p) knows what).
  askUse() {
    this.act('use', this.F.s.bm._yaw)
    return true
  }

  // Everybody (who isn't away) has been where `test` says, this step.
  allBeen(been, test) {
    for (const q of standing(this.F)) if (test(q)) been.add(q.pid || 'me')
    return been.size >= Math.min(this.jobPeople(), this.count)
  }

  // Where I stand among you: 0, 1, 2...
  get place() {
    const me = this.net?.playerId || ''
    return this.others.filter((p) => p.pid < me).length
  }

  // Is this player holding the Use key or button down?
  holding(q) {
    if (!this.isMe(q)) return !!q.gf?.h
    const bm = this.F.s.bm
    return !this.down && (!!bm._keys?.has(getKeyFor('use')) || (bm.touch?._useId ?? null) !== null)
  }

  // Is this player crouching?
  low(q) {
    return this.isMe(q) ? !!this.F.s.bm.tryMode._crouch : !!q.gf?.c
  }

  // Me, if I'm up (each game hurts and moves only its own player).
  mine() {
    return this.down || this.F.s.dead ? [] : [this.F.s.bodyPos()]
  }

  // Is that where I'm standing (not a friend)?
  isMe(q) {
    return !this.others.includes(q)
  }

  get net() {
    const n = this.F.s.net
    return n && !n.closed ? n : null
  }

  // Someone else's game runs the story; mine follows.
  get mirror() {
    return !!this.net && !this.net.isHost
  }

  get others() {
    return this.net ? [...this.net.players.values()].filter((p) => p.seen) : []
  }

  // How many are playing.
  get count() {
    return 1 + this.others.length
  }

  // Friends who are up.
  standing() {
    return this.others.filter((p) => !p.dead && !p.gf?.d)
  }

  anyDown() {
    return this.down || this.others.some((p) => p.gf?.d)
  }

  // How many the team jobs wait for: not someone who walked away from the
  // computer (at least two, or it's no team job).
  jobPeople() {
    const now = this._t
    const busy = this.others.filter((p) => now - (this._moved.get(p.pid)?.t ?? now) < AFK_S).length
    return Math.max(2, 1 + busy)
  }

  // What the others need to know about me (PlayNet state `gf`).
  me() {
    return { d: this.down ? 1 : 0, n: this.run, s: this.read, a: this.again, ...(this.holding(null) ? { h: 1 } : {}), ...(this.F.line?.gems?.on ? { b: 1 } : {}), ...(this.F.s.bm.tryMode._crouch ? { c: 1 } : {}), ...(this._acts.length ? { u: this._acts } : {}) }
  }

  // ---- The host ----

  snapshot() {
    const F = this.F
    if (this.mirror) return null
    const out = { m: F.mission, n: this.run, s: F.step, e: this.state, f: Math.max(0, FAILS.indexOf(F._failKey)), g: F._got }
    out.b = F._battery.slice(0, 12).flatMap((b) => [b.id ?? (b.id = ++this._itemN), b.own != null ? OWN + b.own : ITEM[b.what] ?? 0, r2(b.x), r2(b.y), r2(b.z)])
    ;['l', 'la', 'lb'].forEach((k, i) => { if (!i || this._loot.length > i * 10) out[k] = this._loot.slice(i * 10, i * 10 + 10).flat() })
    out.z = F.s.zombies.flatMap((z) => {
      const k = z.gfDress != null ? DRESS + z.gfDress : z.gfMini ? MARK.mini : z.gfSide ? MARK.side : z.gfRun ? MARK.run : z.gfBoss ? MARK.boss : z.gfLine ? MARK.line : z.gfCaptain ? MARK.captain : z.gfGuard ? MARK.guard : MARK[z.gfItem]
      return k ? [z.id, k] : []
    }).slice(0, 64)
    out.d = F.breakout.net()
    if (F.extras) out.x = F.extras.found()
    if (F._esc && F.keeper) out.k = [r2(F.keeper.x), r2(F.keeper.z), r2(F.keeper.heading), r2(F.keeper.hp), F._esc.waiting ? 1 : 0]
    if (F._run && F._runner) out.r = [F._runner.id, r2(F._run.left), F._run.trapped ? 1 : 0]
    if (F._ride) out.q = [r2(F._ride.left), r2(F._ride.hp)]
    const job = F._team || F._fight?._team
    if (job) out.j = [r2(job.done), job.paused ? 1 : 0]
    if (F._siege) out.u = [r2(F._siege.left), r2(F._siege.hp), F._siege.w]
    if (F._flee) out.c = r2(F._flee.left)
    if (F._piles.length) out.p = F._piles.map((pl) => pl.i)
    if (F._fight?.net) out.v = F._fight.net()
    if (F._victorAt) out.w = F._victorAt.map(r2)
    if (this._ev.length) out.h = [...this._ev]
    const line = F.line?.net?.()
    if (line) out.y = line
    return out
  }

  // Loot the story spills out: everyone gets their own copy.
  spill(item, x, y, z) {
    if (this.mirror) return
    this._loot.push([++this._lootN, KINDS.indexOf(item.kind), item.kind === 'power' ? POWERS.indexOf(item.id) : item.n, r2(x), r2(y), r2(z)])
    if (this._loot.length > LOOT) this._loot.shift()
  }

  // A mission starts (GoldFog._startMission).
  missionStart() {
    this.read = -1
    this._stuckAt = -1
    this._sceneT = 0
    this.state = PLAYING
    hidePill('gfnet')
    this.restore()
    if (this.mirror) return
    this.run++
    this._clear()
  }

  _clear(items = true) {
    const F = this.F
    const s = F.s
    for (const zb of s.zombies) s._removeZombie(zb)
    s.zombies = []
    F._list = []
    F._spawnQ = []
    if (items) for (const b of [...F._battery]) F._dropItem(b)
  }

  // Up, healthy, bullets in the gun.
  restore() {
    const s = this.F.s
    this.down = false
    this.up = 0
    hidePill('gfdown')
    if (s.dead) s._respawn()
    s.health = s.maxHealth
    s.reserve = Math.max(s.reserve || 0, s._startReserve())
    s._renderHud?.()
  }

  failed(key) {
    this.state = FAILED
    this.left = RETRY_S
    this._sayFailed(key)
  }

  _sayFailed(key) {
    this.down = false
    hidePill('gfdown')
    hidePill('gfnet')
    // Now, whatever tip was up or waiting.
    this.F.s._urgentMessage?.(`${t(`${key}Title`)} ${t('gfNetRetry')}`, RETRY_S)
    try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
  }

  // The last mission that's online is done.
  wonAll() {
    this.state = WON
    hidePill('gfnet')
    this.F.s._win()
  }

  // Play Again on the end card.
  pressAgain() {
    const s = this.F.s
    this.again = this.run
    s._respawn()
    this.F.placePlayer()
    if (this.mirror) showPill('gfnet', t('gfNetSoon'))
  }

  // ---- Everybody ----

  // Out of health (SurvivalDeath._hurtPlayer): never dead here.
  fall() {
    const s = this.F.s
    if (this.F.over || this.state !== PLAYING) {
      s.health = 1
      return true
    }
    this.down = true
    this.up = 0
    s.health = 1
    s._reloadLeft = 0
    s._message?.(t('gfNetYouDown'), 3)
    s._renderHud?.()
    return true
  }

  // My talking screen is closed.
  sceneRead() {
    this.read = this.F.step
    if (this.count > 1) showPill('gfnet', t('gfNetWait'))
  }

  _allRead() {
    if (this._sceneT > SCENE_MAX_S) return true
    if (this.read < this.F.step) return false
    // (No `gf` yet: still loading in.)
    return this.others.every((p) => !p.gf || (p.gf.n === this.run && p.gf.s >= this.F.step))
  }

  // Next to a friend who's up. False if there's nobody.
  beside() {
    const at = this.standing().filter((p) => p.y > STORY_Y - 2).sort((a, b) => (b.pid === this.net.hostId ? 1 : 0) - (a.pid === this.net.hostId ? 1 : 0))[0]
    if (!at) return false
    movePlayer(this.F, null, [at.x, at.z, at.y - STORY_Y + 0.05])
    return true
  }

  _pickUp(dt) {
    const s = this.F.s
    const me = s.bodyPos()
    if (!this.down) {
      const p = this.others.find((o) => o.gf?.d)
      if (p) showPill('gfdown', t('gfNetFriendDown', { name: p.nick || 'Survivor' }), true)
      else hidePill('gfdown')
      return
    }
    // (On a ride a friend can reach you from any seat.)
    const far = this.F.line?.reviveR || 0
    const near = this.standing().some((p) => Math.hypot(p.x - me.x, p.z - me.z) < Math.max(REVIVE_R, far) && Math.abs(p.y - me.y) < Math.max(1.8, far))
    this.up = Math.max(0, this.up + (near ? dt : -dt))
    showPill('gfdown', `${t('couchYouAreDown')} ${t('couchReviveHint', { n: Math.round(Math.min(1, this.up / REVIVE_S) * 100) })}`, true)
    if (this.up < REVIVE_S) return
    this.down = false
    this.up = 0
    hidePill('gfdown')
    s.health = Math.round((s.maxHealth || 100) * REVIVE_HEALTH)
    s._message?.(t('couchRevived'), 2)
    s._renderHud?.()
  }

  // Each frame, before the story's own (GoldFog.update), the end included.
  update(dt) {
    const F = this.F
    this._t += dt
    for (const p of this.others) {
      const m = this._moved.get(p.pid)
      if (!m || Math.hypot(p.x - m.x, p.z - m.z) > 0.5 || p.firing) this._moved.set(p.pid, { x: p.x, z: p.z, t: this._t })
    }
    // Alone so far: how to bring friends.
    const alone = !!this.net && !this.net.players.size && !F.s.dead
    if (alone) showPill('gfinvite', t('gfNetInvite', { n: 1, max: this.net.size || 4 }))
    else hidePill('gfinvite')
    if (this.state === PLAYING && !F.over) this._pickUp(dt)
    this._friendsActs()
    if (this.mirror) return
    if (this.state === FAILED) {
      this.left -= dt
      if (this.left <= 0) this._restart()
      return
    }
    if (this.state === WON) {
      if (this.again === this.run || this.others.some((p) => p.gf?.a === this.run)) {
        F.mission = 0
        this._restart()
      }
      return
    }
    if (F.over) return
    if (this.down && !this.standing().length) {
      F._fail('gfFailDown')
      return
    }
    if (F.cur?.do === 'scene') {
      // (Counts from the first one who's done reading: nobody's hurried
      // while they're all still at it.)
      if (this.read >= F.step || this.others.some((p) => p.gf?.n === this.run && p.gf.s >= F.step)) this._sceneT += dt
      if (this._allRead()) this.nextScene()
    }
  }

  nextScene() {
    this._sceneT = 0
    this._leaveScene()
    this.F._next()
  }

  _leaveScene() {
    const F = this.F
    hidePill('gfnet')
    if (!F._waitScene) return
    F._waitScene = false
    closeScreen()
  }

  _restart() {
    const F = this.F
    F.over = false
    F.won = false
    F._failKey = ''
    F._doneLeft = 0
    F._startMission()
    F.placePlayer()
  }

  // ---- Following the host ----

  // GoldFog._next asks: may I go on?
  holds() {
    const wait = this.mirror && this.F.step + 1 > this.target
    if (wait) this._stuckAt = this.F.step
    return wait
  }

  // Done with this step before the host is (it waits, its clock too).
  get stuck() {
    return this.mirror && this._stuckAt === this.F.step
  }

  // On a step the host is already past?
  get behind() {
    return this.mirror && this.F.step < this.target
  }

  // What a step leaves behind, as the host's own code does when it's done.
  _leave(st) {
    const F = this.F
    if (!st) return
    if (st.do === 'scene') this._leaveScene()
    if (st.do === 'team') {
      F._team?.finish()
      F._team = null
    }
    if (st.do === 'escort') F._esc = null
    if (st.do === 'chase') F._run = F._runner = null
    if (st.do === 'ride') {
      if (st.stay) F._ride = null
      else F._rideOver()
    }
    if (st.do === 'sneak') F._dropLamp()
    if (st.do === 'roar') F._bossGone()
    if (st.do === 'escape') F._flee = null
    if (st.do === 'siege') F._sunrise()
    F.line?.leave?.(st)
    F._renderBar()
  }

  _catchUp() {
    const F = this.F
    this._stuckAt = -1
    for (let i = 0; i < 80 && F.step < this.target; i++) {
      const was = F.step
      this._leave(F.cur)
      F._next()
      if (F.step === was) break
    }
  }

  apply(v) {
    const F = this.F
    const s = F.s
    if (!this.mirror || !v || !Number.isFinite(v.n)) return
    F._spawnQ = []
    const mission = Math.max(0, Math.min(ONLINE_MISSIONS - 1, v.m | 0))
    const first = !this.synced
    this.target = v.s | 0
    if (first || v.n !== this.run || mission !== F.mission || this.target < F.step) {
      this.synced = true
      this.run = v.n
      if (F.mission !== mission) {
        F.from = 0
        s.zloot?.sweep()
      }
      F.mission = mission
      F.over = false
      F.won = false
      F._failKey = ''
      F._doneLeft = 0
      for (const b of [...F._battery]) F._dropItem(b)
      // Joined in the middle: straight to where they are, no old talking.
      this.quiet = this.target > 0
      F._startMission()
      this._catchUp()
      const quiet = this.quiet
      this.quiet = false
      if (first) {
        const l = v.lb || v.la || v.l || []
        this._lootSeen = Number(l[Math.max(0, l.length - 6)]) || 0
        this._evSeen = Number(String(v.h?.[v.h.length - 1] || '0').split(':')[0]) || 0
      }
      if (!quiet || !this.beside()) F.placePlayer()
      F._goal()
    } else if (this.target > F.step) this._catchUp()
    F._list = s.zombies.filter((z) => !z.gfSide)
    if (v.g !== F._got) {
      if (v.g > F._got && !first) try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
      F._got = v.g | 0
      F._goal()
    }
    this._items(v.b || [])
    this._marks(v.z || [])
    this._spilled([...(v.l || []), ...(v.la || []), ...(v.lb || [])])
    F.breakout.follow(String(v.d || ''))
    F.extras?.follow(String(v.x || ''))
    if (v.k && F.keeper && F._esc) {
      const k = F.keeper
      Object.assign(k, { tx: v.k[0], tz: v.k[1], heading: v.k[2] })
      if (k.hp !== v.k[3] || F._esc.waiting !== !!v.k[4]) {
        k.hp = v.k[3]
        F._esc.waiting = !!v.k[4]
        F._renderBar()
      }
    }
    if (v.r && F._run) {
      F._runner = s.zombies.find((z) => z.id === v.r[0]) || null
      F._run.left = v.r[1]
      if (v.r[2] && !F._run.trapped) F._radio(t('gfRTeam_trapped'))
      F._run.trapped = !!v.r[2]
    }
    if (v.q && F._ride) {
      F._ride.left = v.q[0]
      if (F._ride.hp !== v.q[1]) {
        F._ride.hp = v.q[1]
        F._renderBar()
      }
    }
    if (v.u && F._siege) {
      const g = F._siege
      g.left = v.u[0]
      if (g.w !== v.u[2]) {
        if (v.u[2] > 1) F._radio(t(v.u[2] === 3 ? 'gfR8Storm' : 'gfR8Wave'))
        g.w = v.u[2]
        F._goal()
      }
      if (g.hp !== v.u[1] || Math.ceil(g.left) !== g.shown) {
        g.hp = v.u[1]
        g.shown = Math.ceil(g.left)
        F._renderBar()
      }
      // The gate's job halfway through the night.
      if (v.j && !F._team) F._gateJob()
      if (!v.j && F._team) {
        F._team.finish()
        F._team = null
        F._radio(t('gfRTeam_gatefixed'))
      }
    }
    if (v.c !== undefined && F._flee) F._flee.left = v.c
    if (F._piles.length) {
      for (const pl of [...F._piles]) if (!(v.p || []).includes(pl.i)) F._takePile(pl)
    }
    if (v.v && F._fight?.follow) F._fight.follow(v.v, v.j)
    if (v.w && !F._victorAt) F._victorSits(v.w)
    this._events(v.h || [])
    if (v.y) F.line?.follow?.(v.y)
    const job = F._team || F._fight?._team
    if (v.j && job) {
      job.done = v.j[0]
      job.paused = !!v.j[1]
    }
    this._end(v)
  }

  _end(v) {
    const F = this.F
    if (v.e === this.state) return
    this.state = v.e | 0
    if (this.state === FAILED) {
      const key = FAILS[v.f] || FAILS[0]
      F._stopAll(key)
      this._sayFailed(key)
    } else if (this.state === WON) {
      F.over = true
      F.won = true
      this.wonAll()
    }
  }

  _items(b) {
    const F = this.F
    const seen = new Set()
    for (let i = 0; i + 4 < b.length; i += 5) {
      const [id, what, x, y, z] = b.slice(i, i + 5)
      seen.add(id)
      let o = F._battery.find((q) => q.id === id)
      if (!o) {
        if (what >= OWN) F.line?.item?.(what - OWN, [x, y, z])
        else if (what === ITEM.heart) F._dropHeart([x, y - 0.5, z])
        else if (what === ITEM.map || what === ITEM.log) F._dropMap([x, y - 0.5, z], what === ITEM.log)
        else F._dropBattery([x, y + 0.5, z], what === ITEM.part ? 'part' : 'battery')
        o = F._battery.find((q) => q.id === undefined)
        if (!o) continue
        o.id = id
        if (F.cur?.do === 'pickup') F._beamAt([x, z], y - STORY_Y)
      }
    }
    for (const o of [...F._battery]) if (!seen.has(o.id)) F._dropItem(o)
  }

  _marks(list) {
    const F = this.F
    // Turned round (the treasure line): one like the others now.
    for (const z of F.s.zombies) if (z.gfLine && !list.some((id, i) => i % 2 === 0 && id === z.id)) z.gfLine = z.gfMark = null
    for (let i = 0; i + 1 < list.length; i += 2) {
      const z = F.s.zombies.find((o) => o.id === list[i])
      const k = list[i + 1]
      if (!z || z.gfMark === k) continue
      z.gfMark = k
      if (k === MARK.battery) F._carry(z, 'battery')
      else if (k === MARK.part) F._carry(z, 'part')
      else if (k === MARK.run) F._bundle(z)
      else if (k === MARK.captain) F._captainHat(z)
      else if (k === MARK.guard) F._hardHat(z)
      else if (k === MARK.line) F._treasure(z)
      else if (k === MARK.boss) F._fight?.adopt?.(z)
      else if (k >= DRESS) F.line?.dress?.(z, k - DRESS)
      else {
        z.gfSide = true
        if (k === MARK.mini) F.extras?.big(z)
      }
    }
  }

  _spilled(l) {
    const loot = this.F.s.zloot
    for (let i = 0; i + 5 < l.length; i += 6) {
      const [id, kind, n, x, y, z] = l.slice(i, i + 6)
      if (id <= this._lootSeen) continue
      this._lootSeen = id
      const k = KINDS[kind]
      if (k) loot?.spawn(k === 'power' ? { kind: k, id: POWERS[n] || POWERS[0] } : { kind: k, n }, x, y, z)
    }
  }

  // My shot finished one of the host's zombies: my own loot (the host's
  // game only rolls for its own kills).
  onMyKill(z) {
    const loot = this.F.s.zloot
    if (loot?._lowAmmo()) this.F._ammoBox([z.x, z.y + 1, z.z])
    else loot?.dropFrom(z)
  }

  // Each frame on a mirror: things slide between two updates.
  look(dt) {
    const F = this.F
    const k = F.keeper
    if (k && k.tx !== undefined && F._esc) {
      const a = 1 - Math.exp(-FOLLOW * dt)
      k.x += (k.tx - k.x) * a
      k.z += (k.tz - k.z) * a
      k.g.position.set(k.x * F.B, (STORY_Y + 1) * F.B, k.z * F.B)
      k.g.rotation.y = k.heading
    }
    F._team?.update(dt)
    const do_ = F.cur?.do
    if (do_ === 'sneak') F._sneakStep(F.s.bodyPos())
    else if (do_ === 'roar' && F._boss) F._roarStep(dt)
    else if (do_ === 'boss' && F._fight?.zb) {
      F._fight.update(dt, F.s.bodyPos())
      F._bossBar()
    } else if (F._fight) F._fight.update(dt, F.s.bodyPos())
    else if (F._flee) F._fleeClock(dt)
    const r = F._run
    if (r && F._runner) F._beamAt([F._runner.x, F._runner.z])
    if (r && Math.ceil(r.left) !== r.shown) {
      r.shown = Math.ceil(r.left)
      F._goal()
    }
    const d = F._ride
    if (!d) return
    F._scenery?.step(dt)
    if (Math.ceil(d.left) !== d.shown) {
      d.shown = Math.ceil(d.left)
      F._goal()
      F._renderBar()
    }
  }

  // The one who ran the story left (or the server's gone): it's mine now.
  // The part we were on starts again.
  takeOver() {
    const F = this.F
    this._loot = []
    this._lootN = Math.max(this._lootN, this._lootSeen)
    this._ev = []
    this._evN = Math.max(this._evN, this._evSeen)
    this._itemN = Math.max(this._itemN, ...F._battery.map((b) => b.id || 0))
    if (this.state === WON) return
    if (this.state === FAILED) {
      this.left = 1
      return
    }
    if (!F.cur) {
      this.synced = true
      F._startMission()
      return
    }
    const st = F.cur
    this._clear(st.do !== 'pickup')
    this._stuckAt = -1
    // (What a place had standing about: its ice...)
    F.line?.again?.(st)
    if (F._doneLeft > 0 || st.do === 'scene' || st.do === 'done') return
    F._partAgain()
    F.s._message?.(t('gfNetTakeOver'), 4)
  }

  dispose() {
    for (const id of ['gfnet', 'gfdown', 'gfinvite']) hidePill(id)
  }
}
