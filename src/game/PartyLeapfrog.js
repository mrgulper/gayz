// Leapfrog Relay (2026-12-05, the twelfth idea list #6: "party mode - teams
// leapfrog down a track; time each jump over the crouching teammate").
// Plugs into PartyMode (PartyModes.js) as its `ext`; Red against Blue
// (`teams`), servers + bots like the others. Built like Water Balloon Toss
// (PartyBalloon.js): nobody walks, hands only. "Just do them in order", so
// every choice is mine.
//
// Two lanes in the sky (LF_Y), the finish line LEN blocks ahead (toward
// -z). Each team stands in a line, GAP blocks apart, everyone crouching
// but the one at the back: the jumper. The jumper runs up to the next
// crouching teammate (a bar fills, `runAt`), and you press (Jump / Space,
// Fire / click, or a tap on a phone) to leap:
// - in the green part of the bar (ZONE) = over! A press right on the white
//   mark (PERFECT) is a perfect leap. The run gets quicker with every clean
//   leap in a row (`runTime`): a perfect one counts as two.
// - too early = you land on their back; the bar full = you run into them.
//   Both: everyone tumbles, STUMBLE_S, the streak is gone, try that one
//   again.
// Over the last teammate, the jumper crouches GAP in front of the line, and
// whoever is now at the back jumps next. The first team whose front gets
// over the finish line wins; time up = whoever is further along.
// Teams are as even as the bots can make them (an even number of people).
// Someone who joins late watches from beside the track until next round.
//
// The host runs both teams on its clock (`clock`), its bots by skill. A
// guest's press goes as hit `f<jumps>_<bar x1000>` (`jumps` = its team's
// clean leaps so far, so an old press can't count twice); the guest's own
// screen fills the bar on the synced clock. Real blocks for the track,
// crouching = the body squashed down a bit (scale.y). Never a light.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { getKeyFor } from './Keybinds.js'

export const LF_Y = 285
export const ROUND = 150
export const LEN = 44 // start line to finish line (blocks)
export const GAP = 2 // between teammates in a line
export const LANE_X = 3 // each lane's middle from the track's middle
export const MAX_TEAM = 6
export const TOTAL = 6 // people a round (bots fill)
export const RUN_S = 1.1 // the bar's fill time with no streak (s)
export const RUN_MIN = 0.6
export const RUN_FASTER = 0.04 // quicker each streak step
export const ZONE = [0.62, 0.86] // the green part of the bar
export const PERFECT = 0.74
export const PERFECT_TOL = 0.035
export const STUMBLE_S = 1.6
export const JUMP_S = 0.35 // in the air
export const LAG_S = 0.6 // a guest's press may come this late
export const CROUCH = 0.62 // a crouching body's height (x its own)
const TAP_GAP_MS = 80
const BOT_SKILL = [0.35, 0.95]
const RESULTS = ['', 'good', 'perfect', 'early', 'late']
const ID_OK = /^[A-Za-z0-9_-]{1,40}$/

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// How long the bar takes to fill after `streak` clean leaps in a row.
export function runTime(streak) {
  return Math.max(RUN_MIN, RUN_S - RUN_FASTER * streak)
}

// The bar (0..1, can be < 0 while still in the air from the last leap).
export function runAt(tm, clock) {
  return (clock - tm.at) / runTime(tm.streak)
}

// A press at bar value u: 'perfect', 'good', 'early' or 'late'.
export function judge(u) {
  if (u < ZONE[0]) return 'early'
  if (u > ZONE[1]) return 'late'
  return Math.abs(u - PERFECT) <= PERFECT_TOL ? 'perfect' : 'good'
}

// A team's line: `ids` from the back (the jumper) to the front; `front` =
// how far the front one is (blocks); `over` = teammates leapt this turn.
export function newTeam(ids, clock = 0) {
  return { ids: ids.slice(0, MAX_TEAM), front: (Math.max(1, ids.length) - 1) * GAP, over: 0, at: clock, streak: 0, stun: 0, jumps: 0, res: '', resAt: 0 }
}

export function jumper(tm) {
  return tm.ids[0] || ''
}

// Who the jumper is leaping over next.
export function target(tm) {
  return tm.ids[tm.over + 1] || ''
}

// Where each one stands (blocks from the start line): crouchers in their
// place in the line; the jumper running up / in the air.
export function spotIn(tm, i) {
  const n = tm.ids.length
  return tm.front - (n - 1 - i) * GAP
}

// Can the jumper press now? (Not tumbling, not in the air, still racing.)
export function canPress(tm, clock) {
  return tm.ids.length > 0 && clock >= tm.stun && runAt(tm, clock) >= 0 && tm.front < LEN
}

// A press at bar value u (the round clock now). -> the judged result.
export function press(tm, u, clock) {
  const r = judge(u)
  tm.res = r
  tm.resAt = clock
  if (r === 'early' || r === 'late') {
    tm.streak = 0
    tm.stun = clock + STUMBLE_S
    tm.at = clock + STUMBLE_S
    return r
  }
  tm.jumps += 1
  tm.streak += r === 'perfect' ? 2 : 1
  tm.over += 1
  // Over the last one: the jumper is the new front.
  if (tm.over >= tm.ids.length - 1) {
    tm.ids.push(tm.ids.shift())
    tm.front += GAP
    tm.over = 0
  }
  tm.at = clock + JUMP_S
  return r
}

// The jumper's place: running up to the teammate it leaps next (or, alone,
// just hopping along), or in the air after a clean leap. A new jumper
// (the last one just went to the front) waits crouched at the back.
export function jumperSpot(tm, clock) {
  const n = tm.ids.length
  const tgt = n > 1 ? spotIn(tm, tm.over + 1) : tm.front + GAP
  const from = tgt - GAP + 0.7
  const to = tgt - 0.4
  const u = runAt(tm, clock)
  if (u >= 0) return { p: from + (to - from) * Math.min(1, u), up: 0 }
  if (n > 1 && tm.over === 0) return { p: spotIn(tm, 0), up: 0 }
  // In the air: from just behind the one it leapt to just past it.
  return airSpot(from - GAP + 0.9, from, clock, tm.at)
}

// A leap in the air, landing at clock `land`: { p, up }.
export function airSpot(a, b, clock, land) {
  const k = clamp(1 - (land - clock) / JUMP_S, 0, 1)
  return { p: a + (b - a) * k, up: 4 * k * (1 - k) * 1.1 }
}

// The front one, still in the air over the last teammate (it just became
// the front): null when it's not.
export function frontFlying(tm, clock) {
  if (tm.ids.length < 2 || tm.over !== 0 || (tm.res !== 'good' && tm.res !== 'perfect') || clock >= tm.resAt + JUMP_S) return null
  return airSpot(tm.front - GAP - 0.4, tm.front, clock, tm.resAt + JUMP_S)
}

// How far along a team is, for time up (front + part of this turn).
export function progress(tm) {
  const n = Math.max(1, tm.ids.length - 1)
  return tm.front + (tm.over / n) * GAP
}

// A bot's press point on the bar (by skill).
export function botPress(skill, rand = Math.random) {
  const spread = 0.08 + (1 - skill) * 0.22
  return PERFECT + (rand() + rand() - 1) * spread
}

export class PartyLeapfrog {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.teams = true
    this.lines = { r: null, b: null }
    this.clock = 0
    this._sent = ''
    this._lastTap = 0
    this._tip = ''
    this._tipUntil = 0
    this._card = null
    this._builtFor = ''
    this._seen = { r: '', b: '' }
    this._squashed = new Set()
    this._onKey = (e) => {
      if (e.repeat || !this.playing()) return
      if (e.code === 'Space' || e.code === getKeyFor('jump')) this.tap()
    }
    this._onTouch = () => {
      if (this.playing() && this.s.active) this.tap()
    }
    window.addEventListener('keydown', this._onKey)
    window.addEventListener('touchstart', this._onTouch, { passive: true })
  }

  get B() {
    return this.s.B
  }

  // An even number of people (bots fill), so the teams match.
  get total() {
    const real = this.pm._people().filter((p) => !p.bot).length
    return Math.min(MAX_TEAM * 2, Math.max(TOTAL, real + (real % 2)))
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
    return { x: Math.round(me.x), y: LF_Y + 1, z: Math.round(me.z) }
  }

  speed() {
    return this.playing() ? 0 : 1
  }

  laneX(team) {
    return this.pm.home.x + 0.5 + (team === 'b' ? LANE_X : -LANE_X)
  }

  zAt(p) {
    return this.pm.home.z + 0.5 - p
  }

  teamOf(id) {
    for (const k of ['r', 'b']) if (this.lines[k]?.ids.includes(id)) return k
    return ''
  }

  // Where someone is: { x, z, up, crouch } (null = not in a line).
  spotOf(id) {
    const team = this.teamOf(id)
    if (!team || !this.pm.home) return null
    const tm = this.lines[team]
    const x = this.laneX(team)
    if (jumper(tm) === id && this.playing()) {
      const j = jumperSpot(tm, this.clock)
      const stumbling = this.clock < tm.stun
      return { x, z: this.zAt(j.p), up: j.up, crouch: stumbling }
    }
    const i = tm.ids.indexOf(id)
    const fly = i === tm.ids.length - 1 && this.playing() ? frontFlying(tm, this.clock) : null
    if (fly) return { x, z: this.zAt(fly.p), up: fly.up, crouch: false }
    return { x, z: this.zAt(spotIn(tm, i)), up: 0, crouch: this.playing() }
  }

  begin(people, shuffled) {
    const pm = this.pm
    this.clock = 0
    const order = shuffled || people.map((p) => p.id)
    const by = { r: [], b: [] }
    for (const id of order) {
      const k = pm.teams.get(id)
      if ((k === 'r' || k === 'b') && by[k].length < MAX_TEAM) by[k].push(id)
    }
    this.lines = { r: newTeam(by.r), b: newTeam(by.b) }
    pm.score = { r: 0, b: 0 }
    this._reset()
    for (const b of pm.bots.values()) this._botStart(b)
  }

  _reset() {
    this._sent = ''
    this._tipUntil = 0
    this._seen = { r: '', b: '' }
  }

  _botStart(b) {
    if (b.skill == null) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
  }

  placeBot(b) {
    this._botStart(b)
    this.moveBot(b)
  }

  moveBot(b) {
    if (!this.pm.home) return false
    const p = this.spotOf(b.id)
    if (!p) {
      // Not in a line (joined late): watch from beside the track.
      b.x = b.tx = this.pm.home.x + 0.5 + LANE_X + 3
      b.z = b.tz = this.zAt(0)
    } else {
      b.x = b.tx = p.x
      b.z = b.tz = p.z
    }
    b.y = b.ty = LF_Y + 1 + (p?.up || 0)
    b.vy = 0
    b.tyaw = 0
    return true
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // --- the round (where it runs) ---

  run(people, dt = 0) {
    const pm = this.pm
    if (!this.playing() || !pm.home) return
    this.clock += dt
    const here = new Set(people.map((p) => p.id))
    for (const k of ['r', 'b']) {
      const tm = this.lines[k]
      if (!tm) continue
      // Someone left: out of the line (the jumper's turn starts over).
      const keep = tm.ids.filter((id) => here.has(id))
      if (keep.length !== tm.ids.length) {
        const wasJumper = !here.has(jumper(tm))
        tm.ids = keep
        tm.over = Math.min(tm.over, Math.max(0, keep.length - 2))
        if (wasJumper) {
          tm.over = 0
          tm.at = this.clock
        }
      }
      pm.score[k] = Math.min(LEN, Math.floor(tm.front))
      if (!canPress(tm, this.clock)) continue
      const id = jumper(tm)
      const u = runAt(tm, this.clock)
      const bot = pm.bots.get(id)
      if (bot) {
        this._botStart(bot)
        if (tm.botAt == null) tm.botAt = botPress(bot.skill)
        if (u >= tm.botAt) this._press(tm, u)
      } else if (u > 1 + (id === pm.myId ? 0 : LAG_S / runTime(tm.streak))) this._press(tm, u)
    }
    for (const k of ['r', 'b']) {
      if (this.lines[k] && this.lines[k].front >= LEN) return pm._end(k)
    }
  }

  _press(tm, u) {
    const r = press(tm, u, this.clock)
    tm.botAt = null
    this.pm.score[tm === this.lines.b ? 'b' : 'r'] = Math.min(LEN, Math.floor(tm.front))
    return r
  }

  // A guest pressed: hit f<jumps>_<bar x1000>.
  remoteHit(h) {
    const by = String(h.by || '')
    const m = /^f(\d{1,4})_(\d{1,4})$/.exec(String(h.id))
    if (!by || !m || !this.playing()) return
    const tm = this.lines[this.teamOf(by)]
    if (!tm || jumper(tm) !== by || Number(m[1]) !== tm.jumps || !canPress(tm, this.clock)) return
    this._press(tm, clamp(Number(m[2]) / 1000, 0, 2))
  }

  timeUp() {
    const r = this.lines.r ? progress(this.lines.r) : 0
    const b = this.lines.b ? progress(this.lines.b) : 0
    this.pm._end(r === b ? 'tie' : r > b ? 'r' : 'b')
  }

  // --- me ---

  myLine() {
    return this.lines[this.teamOf(this.pm.myId)] || null
  }

  // 'jump' (my turn, ready), 'air', 'stumble', 'wait' or '' (not racing).
  myRole() {
    const tm = this.myLine()
    const s = this.s
    if (!tm || !this.playing() || s.spectating || s.dead) return ''
    if (jumper(tm) !== this.pm.myId) return 'wait'
    if (this.clock < tm.stun) return 'stumble'
    return runAt(tm, this.clock) < 0 ? 'air' : 'jump'
  }

  tap() {
    if (this.myRole() !== 'jump') return null
    const now = performance.now()
    if (now - this._lastTap < TAP_GAP_MS) return null
    this._lastTap = now
    const pm = this.pm
    const tm = this.myLine()
    const u = runAt(tm, this.clock)
    if (pm.runs) return this._press(tm, u)
    const key = `${tm.jumps}:${tm.stun}:${pm.round}`
    if (this._sent === key) return null
    this._sent = key
    this.s.net?.queueHit(`f${tm.jumps}_${clamp(Math.round(u * 1000), 0, 2000)}`, 0)
    return judge(u)
  }

  shoot() {
    this.tap()
    return { block: true }
  }

  _say(text, sec) {
    this._tip = text
    this._tipUntil = performance.now() + sec * 1000
  }

  _sfx(name) {
    try { audioEngine.playSpecial?.(name) } catch { /* no audio */ }
  }

  _tp(x, y, z) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(x, y, z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * this.B, (y + 1.62) * this.B, z * this.B)
  }

  _myPlace() {
    const p = this.spotOf(this.pm.myId)
    if (p) return p
    return { x: this.pm.home.x + 0.5 + LANE_X + 3, z: this.zAt(0), up: 0 }
  }

  enter() {
    if (!this.pm.home) return
    const p = this._myPlace()
    this._tp(p.x, LF_Y + 1, p.z)
    this.s.bm._yaw = 0
    this.s.bm._pitch = -0.2
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this._reset()
      if (!pm.runs) this.clock = 0
      this.enter()
      s._message(t('lfStart'), 6)
    }
    if (!this.playing()) {
      if (pm.phase === 'end' && was.phase === 'play' && this.myLine()) s._message(t('lfDone', { n: Math.round((Math.min(LEN, this.myLine().front) / LEN) * 100) }), 3)
      return
    }
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
    // My team's news (on every screen, host or guest).
    const team = this.teamOf(pm.myId)
    const tm = this.lines[team]
    if (!tm) return
    const now = `${tm.jumps}:${tm.res}:${tm.resAt}`
    const before = this._seen[team]
    this._seen[team] = now
    if (!before || now === before || !tm.res) return
    if (tm.res === 'early' || tm.res === 'late') {
      this._say(t(tm.res === 'early' ? 'lfEarly' : 'lfLate', { name: pm._name(jumper(tm)) }), 1.6)
      this._sfx('thud')
      return
    }
    this._sfx(tm.res === 'perfect' ? 'chime' : 'boing')
    // My turn now (the last jumper just went to the front)?
    if (jumper(tm) === pm.myId && tm.over === 0 && tm.ids.length > 1) this._say(t('lfYourTurn'), 1.6)
    else this._say(t(tm.res === 'perfect' ? 'lfPerfect' : 'lfGood'), 1)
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
    // Me: always at my place in the line (and up in the air on a leap).
    const s = this.s
    if (this.playing() && !s.spectating) {
      const p = this._myPlace()
      const pos = s.bm.tryMode?.pos
      if (pos && (Math.abs(pos.x - p.x) > 0.01 || Math.abs(pos.z - p.z) > 0.01 || p.up > 0 || pos.y < LF_Y - 2)) this._tp(p.x, LF_Y + 1 + (p.up || 0), p.z)
    }
    // Crouching: bots' and other players' bodies squashed down.
    const want = new Map()
    for (const b of pm.bots.values()) want.set(b.id, b.group)
    for (const [pid, p] of s.net?.players || []) want.set(pid, p.group)
    for (const [id, group] of want) {
      if (!group) continue
      const sp = this.playing() ? this.spotOf(id) : null
      const low = !!sp?.crouch
      group.scale.y = low ? CROUCH : 1
      if (low) this._squashed.add(group)
      else this._squashed.delete(group)
    }
    this._drawCard()
  }

  _blocks() {
    const s = this.s
    const bm = s.bm
    const h = this.pm.home
    const put = (x, y, z, type) => {
      if (bm.getBlockAt(x, y, z) === type) return
      if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
      bm.placeBlock(x, y, z, type, true)
      s._placed.set(bm._key(x, y, z), type)
    }
    bm._suppressUndoRecording = true
    const x0 = -LANE_X - 3
    const x1 = LANE_X + 5
    const z0 = -LEN - 4
    const z1 = 3
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1
        const p = -z
        let type
        if (edge) type = 'oakplanks'
        else if (z === 0) type = 'whiteconcrete'
        else if (p === LEN) type = (x + z) % 2 ? 'blackconcrete' : 'whiteconcrete'
        else if (x === 0 || x === 1) type = 'whitewool' // between the lanes
        else if (x > LANE_X + 2) type = 'oakplanks' // a place to watch from
        else if (p > 0 && p < LEN && p % (GAP * 3) === 0) type = 'yellowwool'
        else type = x < 0 ? (p % 2 ? 'redwool' : 'limewool') : p % 2 ? 'bluewool' : 'limewool'
        put(h.x + x, LF_Y, h.z + z, type)
        if (edge) put(h.x + x, LF_Y + 1, h.z + z, 'oakfence')
      }
    }
    bm._suppressUndoRecording = false
  }

  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'lf-card'
      el.innerHTML = '<span class="pw-ring"><b class="pw-num"></b><i class="pw-what"></i></span><div class="pw-side"><div class="pw-name"></div><div class="pw-want"><span class="pw-swatch"></span><span class="pw-ask"></span></div><div class="pw-bar"><span class="pw-label"></span><span class="pw-meter"><b class="lf-zone"></b><i class="pw-fill"></i><b class="wb-want"></b></span></div><div class="pw-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const team = this.teamOf(pm.myId)
    const tm = this.lines[team]
    const role = this.myRole()
    const other = this.lines[team === 'b' ? 'r' : 'b']
    const pc = (l) => (l ? Math.round((Math.min(LEN, progress(l)) / LEN) * 100) : 0)
    el.querySelector('.pw-num').textContent = `${pc(tm)}%`
    el.querySelector('.pw-what').textContent = t('lfWay')
    el.querySelector('.pw-name').textContent = t('lfTimeLeft', { n: Math.max(0, Math.ceil(pm.left)), o: pc(other) })
    const sw = el.querySelector('.pw-swatch')
    sw.style.display = team ? '' : 'none'
    sw.style.background = team === 'b' ? '#3a7be8' : '#e8443a'
    el.querySelector('.pw-ask').textContent = tm ? t('lfStreak', { n: tm.streak, j: tm.jumps }) : t('lfWatch')
    const fill = el.querySelector('.pw-fill')
    const zone = el.querySelector('.lf-zone')
    const mark = el.querySelector('.wb-want')
    const ring = el.querySelector('.pw-ring')
    zone.style.left = `${ZONE[0] * 100}%`
    zone.style.width = `${(ZONE[1] - ZONE[0]) * 100}%`
    mark.style.left = `${PERFECT * 100}%`
    let v = 0
    let good = false
    if (tm && (role === 'jump' || role === 'wait')) {
      v = clamp(runAt(tm, this.clock), 0, 1)
      good = v >= ZONE[0] && v <= ZONE[1]
    }
    el.querySelector('.pw-label').textContent = role === 'jump' ? t('lfJumpBar') : t('lfTheirBar')
    fill.style.width = `${Math.round(v * 100)}%`
    fill.style.background = good ? '#5bd05a' : '#f2c84b'
    ring.classList.toggle('wb-on', role === 'jump' && good)
    let tip
    if (!tm) tip = t('lfWatch')
    else if (performance.now() < this._tipUntil) tip = this._tip
    else if (role === 'jump') tip = t('lfTipJump', { name: pm._name(target(tm) || jumper(tm)) })
    else if (role === 'stumble') tip = t('lfTipStumble')
    else if (role === 'air') tip = t('lfGood')
    else tip = t('lfTipWait', { name: pm._name(jumper(tm)) })
    el.querySelector('.pw-tip').textContent = tip
    this._fit(el)
  }

  _fit(el) {
    const now = performance.now()
    if (now - (el._at || 0) < 500) return
    el._at = now
    const card = el.getBoundingClientRect()
    let bottom = innerHeight - 12
    const near = ['build-play-health', 'build-hotbar'].map((id) => document.getElementById(id))
    for (const b of document.querySelectorAll('#touch-play .tp-btn, #touch-play [class*="stick"]')) near.push(b)
    for (const e of near) {
      const r = e?.getBoundingClientRect()
      if (!r || !r.width || !r.height || r.top < innerHeight * 0.4) continue
      if (r.right > card.left && r.left < card.right) bottom = Math.min(bottom, r.top - 8)
    }
    el.style.top = `${Math.max(56, Math.round(bottom - card.height))}px`
  }

  startText() {
    return t('lfStart')
  }

  hud() {
    const pc = (l) => (l ? Math.round((Math.min(LEN, progress(l)) / LEN) * 100) : 0)
    return t('lfHud', { r: pc(this.lines.r), b: pc(this.lines.b) })
  }

  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < LF_Y - 2 || y > LF_Y + 10) return false
    return x >= h.x - LANE_X - 4 && x <= h.x + LANE_X + 6 && z >= h.z - LEN - 5 && z <= h.z + 4
  }

  snap() {
    const pm = this.pm
    const r2 = (v) => +v.toFixed(2)
    const line = (tm) => (tm ? [tm.ids.map((id) => pm._out(id)).join(';'), tm.front, tm.over, r2(tm.at), tm.streak, r2(tm.stun), tm.jumps, RESULTS.indexOf(tm.res), r2(tm.resAt)].join(',') : '')
    // Text lines (the server's cleaner keeps no lists in lists).
    return { lk: r2(this.clock), lr: line(this.lines.r), lb: line(this.lines.b) }
  }

  apply(d) {
    const num = (v, a, b) => clamp(Number(v) || 0, a, b)
    const k = num(d.lk, 0, 1000)
    if (Math.abs(k - this.clock) > 0.3) this.clock = k
    const read = (str) => {
      if (typeof str !== 'string' || !str) return null
      const r = str.split(',')
      const ids = (r[0] || '').split(';').filter((id) => ID_OK.test(id)).slice(0, MAX_TEAM)
      if (!ids.length) return null
      const tm = newTeam(ids)
      tm.front = Math.round(num(r[1], 0, LEN + GAP * MAX_TEAM))
      tm.over = Math.round(num(r[2], 0, Math.max(0, ids.length - 2)))
      tm.at = num(r[3], 0, 1000)
      tm.streak = Math.round(num(r[4], 0, 999))
      tm.stun = num(r[5], 0, 1000)
      tm.jumps = Math.round(num(r[6], 0, 9999))
      tm.res = RESULTS[Math.round(num(r[7], 0, RESULTS.length - 1))]
      tm.resAt = num(r[8], 0, 1000)
      return tm
    }
    if (typeof d.lr === 'string') this.lines.r = read(d.lr)
    if (typeof d.lb === 'string') this.lines.b = read(d.lb)
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey)
    window.removeEventListener('touchstart', this._onTouch)
    this._card?.remove()
    this._card = null
    for (const g of this._squashed) g.scale.y = 1
    this._squashed.clear()
  }
}

// The rules, for tests (`pm.ext.lib`).
PartyLeapfrog.prototype.lib = { LF_Y, ROUND, LEN, GAP, ZONE, PERFECT, PERFECT_TOL, STUMBLE_S, JUMP_S, RUN_S, RUN_MIN, runTime, runAt, judge, newTeam, jumper, target, spotIn, canPress, press, jumperSpot, frontFlying, progress, botPress }
