// Water Balloon Toss (2026-12-05, the twelfth idea list #2: "party mode -
// pairs toss a balloon back and forth, one step further apart each catch;
// throw too hard or catch badly and it pops on you"). Plugs into PartyMode
// (PartyModes.js) as its `ext`. Built like Hula Hoop (PartyHula.js): nobody
// walks, hands only. "Just do them in order", so every choice is mine.
//
// A lawn in the sky (WB_Y). Everyone is put in pairs (in the order the
// round shuffled them; bots fill up to an even number). Partners stand
// facing each other, START_GAP blocks apart, one balloon a pair.
// - Throw (your turn): a power bar runs up and down (`meterAt`); press
//   (Jump / Space, Fire / click, or a tap on a phone) to throw. The further
//   apart, the more power it needs (`wantFor`, shown as a white mark).
//   Within THROW_TOL of it = a good throw. Too hard = it bursts on your
//   partner; too soft = it lands short and splats.
// - Catch (your partner threw): press when it reaches you (`catchWin`
//   either side of landing, smaller each catch and after a wobbly throw).
//   Too early or too late = it pops on you.
// - A catch: one step further apart (to MAX_GAP), roles swap.
// - A pop: that pair is out (both soaked). Last pair standing wins; at time
//   up, the pair with the most catches (a draw = a tie).
//
// The host runs every pair (`pairs`), its bots by skill. A guest's press
// goes as hit `w<toss>_<power %>` (throw) or `c<toss>_<off ms + 1000>`
// (catch); the guest's own screen works out the timing on the synced clock.
// Meshes for the balloons and puddles, real blocks for the lawn. Never a
// light.
import * as THREE from 'three'
import { t, tn } from './i18n.js'
import { audioEngine } from './Audio.js'
import { getKeyFor } from './Keybinds.js'

export const WB_Y = 280
export const ROUND = 150
export const MAX_PAIRS = 6
export const PAIR_SP = 4 // blocks between pairs (along x)
export const START_GAP = 2
export const MAX_GAP = 14
export const TOTAL = 6 // people a round (bots fill)
export const METER_S = 1.6 // seconds the power bar takes up and down
export const METER_MIN = 0.9
export const METER_FASTER = 0.05 // quicker each catch
export const THROW_TOL = 0.11
export const CATCH_WIN = 0.2 // seconds either side of landing
export const CATCH_MIN = 0.07
export const CATCH_SHRINK = 0.008 // a catch
export const AIM_S = 6 // then it throws by itself
export const LAG_S = 0.6 // a guest's press may come this late
const TAP_GAP_MS = 80
const BOT_SKILL = [0.35, 0.95]
const HALF = Math.ceil(((MAX_PAIRS - 1) * PAIR_SP) / 2) + 2
const ZH = Math.ceil(MAX_GAP / 2) + 2
const BALLOON_COLORS = [0x3fa0ff, 0xff4fa0, 0xffd23f, 0x7be05a, 0xb070ff, 0xff8a3a]
const PHASES = ['aim', 'fly', 'pop']

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// Power needed to reach a partner `gap` blocks away (0..1).
export function wantFor(gap) {
  return 0.2 + (0.7 * (clamp(gap, START_GAP, MAX_GAP) - START_GAP)) / (MAX_GAP - START_GAP)
}

export function meterPeriod(toss) {
  return Math.max(METER_MIN, METER_S - METER_FASTER * toss)
}

// The power bar `u` seconds into a turn: 0 -> 1 -> 0, over and over.
export function meterAt(u, toss) {
  const f = (Math.max(0, u) / meterPeriod(toss)) % 1
  return f < 0.5 ? f * 2 : 2 - f * 2
}

// A throw at power p: 'good', 'hard' or 'soft' (and how far off).
export function judgeThrow(p, gap) {
  const err = p - wantFor(gap)
  if (err > THROW_TOL) return { kind: 'hard', err }
  if (err < -THROW_TOL) return { kind: 'soft', err }
  return { kind: 'good', err }
}

// Seconds either side of landing that still catch it.
export function catchWin(toss, err = 0) {
  const base = Math.max(CATCH_MIN, CATCH_WIN - CATCH_SHRINK * toss)
  return base * (1 - 0.4 * Math.min(1, Math.abs(err) / THROW_TOL))
}

// A catch `off` seconds from landing (- = early): 'soft', 'ok', 'early', 'late'.
export function judgeCatch(off, win) {
  if (off < -win) return 'early'
  if (off > win) return 'late'
  return Math.abs(off) <= win * 0.4 ? 'soft' : 'ok'
}

export function flyTime(gap) {
  return 0.6 + gap * 0.05
}

// A fresh pair: thr 0 = a throws, 1 = b throws.
export function newPair(a, b, clock = 0) {
  return { a, b, gap: START_GAP, toss: 0, thr: 0, phase: 'aim', at: clock, throwAt: 0, landAt: 0, err: 0, bad: '', why: '' }
}

export function thrower(pr) {
  return pr.thr ? pr.b : pr.a
}

export function catcher(pr) {
  return pr.thr ? pr.a : pr.b
}

// Throw at power p (the round clock now). -> the judged kind.
export function throwPair(pr, p, clock) {
  if (pr.phase !== 'aim') return null
  const j = judgeThrow(p, pr.gap)
  pr.phase = 'fly'
  pr.throwAt = clock
  pr.landAt = clock + flyTime(pr.gap)
  pr.err = j.err
  pr.bad = j.kind === 'good' ? '' : j.kind
  return j.kind
}

// A catch `off` seconds from landing. -> 'soft' / 'ok' (caught: further
// apart, roles swap) or 'early' / 'late' (popped).
export function catchPair(pr, off, clock) {
  if (pr.phase !== 'fly' || pr.bad) return null
  const r = judgeCatch(off, catchWin(pr.toss, pr.err))
  if (r === 'early' || r === 'late') {
    pr.phase = 'pop'
    pr.why = r
    return r
  }
  pr.toss++
  pr.gap = Math.min(MAX_GAP, pr.gap + 1)
  pr.thr = pr.thr ? 0 : 1
  pr.phase = 'aim'
  pr.at = clock
  pr.err = 0
  return r
}

// A bot's throw power (by skill).
export function botPower(pr, skill, rand = Math.random) {
  const spread = 0.05 + (1 - skill) * 0.16 + pr.toss * 0.004
  return clamp(wantFor(pr.gap) + (rand() + rand() - 1) * spread, 0, 1)
}

// A bot's catch timing (seconds from landing, by skill).
export function botOff(pr, skill, rand = Math.random) {
  const spread = 0.05 + (1 - skill) * 0.22 + pr.toss * 0.004
  return (rand() + rand() - 1) * spread
}

export class PartyBalloon {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.order = []
    this.pairs = []
    this.clock = 0
    this._sent = ''
    this._lastTap = 0
    this._tip = ''
    this._tipUntil = 0
    this._card = null
    this._builtFor = ''
    this._balloons = []
    this._puddles = []
    this._mine = '' // my pair's last phase / toss (for messages)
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

  // An even number of people (bots fill).
  get total() {
    const real = this.pm._people().filter((p) => !p.bot).length
    return Math.min(MAX_PAIRS * 2, Math.max(TOTAL, real + (real % 2)))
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
    return { x: Math.round(me.x), y: WB_Y + 1, z: Math.round(me.z) }
  }

  speed() {
    return this.playing() ? 0 : 1
  }

  pairOf(id) {
    return this.pairs.findIndex((p) => p.a === id || p.b === id)
  }

  // Where someone stands: their pair's row, their side of the gap.
  spotOf(id) {
    const i = this.pairOf(id)
    const h = this.pm.home
    if (i < 0 || !h) return null
    const pr = this.pairs[i]
    const n = Math.max(1, this.pairs.length)
    const x = h.x + 0.5 + (i - (n - 1) / 2) * PAIR_SP
    const side = pr.a === id ? -1 : 1
    return { x, z: h.z + 0.5 + (side * pr.gap) / 2, side }
  }

  begin(people, shuffled) {
    this.order = (shuffled || people.map((p) => p.id)).slice(0, MAX_PAIRS * 2)
    this.clock = 0
    this.pairs = []
    for (let i = 0; i + 1 < this.order.length; i += 2) this.pairs.push(newPair(this.order[i], this.order[i + 1], 0))
    this._reset()
    for (const b of this.pm.bots.values()) this._botStart(b)
  }

  _reset() {
    this._sent = ''
    this._tipUntil = 0
    this._mine = ''
  }

  _botStart(b) {
    if (b.skill == null) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
  }

  placeBot(b) {
    this._botStart(b)
    this.moveBot(b)
  }

  moveBot(b) {
    const p = this.spotOf(b.id)
    if (!p) return false
    b.x = b.tx = p.x
    b.z = b.tz = p.z
    b.y = b.ty = WB_Y + 1
    b.vy = 0
    b.tyaw = p.side < 0 ? 0 : Math.PI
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
    for (const pr of this.pairs) {
      if (pr.phase === 'pop') continue
      // A partner left: that pair is done.
      if (!here.has(pr.a) || !here.has(pr.b)) {
        this._pop(pr, 'left')
        continue
      }
      const th = thrower(pr)
      const ca = catcher(pr)
      if (pr.phase === 'aim') {
        const u = this.clock - pr.at
        const bot = pm.bots.get(th)
        if (bot) {
          this._botStart(bot)
          if (pr.botWait == null) pr.botWait = 0.6 + Math.random() * 1.6
          if (u >= pr.botWait) this._throw(pr, botPower(pr, bot.skill))
        } else if (u > AIM_S + (th === pm.myId ? 0 : LAG_S)) this._throw(pr, meterAt(AIM_S, pr.toss))
      } else if (pr.phase === 'fly') {
        if (pr.bad) {
          if (this.clock >= pr.landAt) this._pop(pr, pr.bad)
          continue
        }
        const bot = pm.bots.get(ca)
        const win = catchWin(pr.toss, pr.err)
        if (bot) {
          this._botStart(bot)
          if (pr.botOff == null) pr.botOff = botOff(pr, bot.skill)
          if (this.clock >= pr.landAt + pr.botOff) this._catch(pr, pr.botOff)
        } else if (this.clock > pr.landAt + win + (ca === pm.myId ? 0 : LAG_S)) this._catch(pr, this.clock - pr.landAt)
      }
    }
    const alive = this.pairs.filter((p) => p.phase !== 'pop')
    if (this.pairs.length > 1 && alive.length <= 1) pm._end(alive[0]?.a || 'tie')
    else if (this.pairs.length === 1 && !alive.length) pm._end('tie')
  }

  _throw(pr, p) {
    const k = throwPair(pr, p, this.clock)
    pr.botWait = null
    pr.botOff = null
    return k
  }

  _catch(pr, off) {
    const r = catchPair(pr, off, this.clock)
    pr.botOff = null
    if (r === 'early' || r === 'late') this._popped(pr)
    return r
  }

  _pop(pr, why) {
    pr.phase = 'pop'
    pr.why = why
    this._popped(pr)
  }

  _popped(pr) {
    const pm = this.pm
    pm.out.add(pr.a)
    pm.out.add(pr.b)
    if (pr.a !== pm.myId && pr.b !== pm.myId) pm._say = { k: 'wbPopped', name: catcher(pr) }
  }

  // A guest pressed: hit w<toss>_<power %> or c<toss>_<off ms + 1000>.
  remoteHit(h) {
    const by = String(h.by || '')
    const m = /^([wc])(\d{1,3})_(\d{1,4})$/.exec(String(h.id))
    if (!by || !m || !this.playing()) return
    const i = this.pairOf(by)
    if (i < 0) return
    const pr = this.pairs[i]
    if (Number(m[2]) !== pr.toss) return
    if (m[1] === 'w' && pr.phase === 'aim' && thrower(pr) === by) this._throw(pr, clamp(Number(m[3]) / 100, 0, 1))
    else if (m[1] === 'c' && pr.phase === 'fly' && !pr.bad && catcher(pr) === by) this._catch(pr, clamp((Number(m[3]) - 1000) / 1000, -5, 5))
  }

  timeUp() {
    let best = -1
    let who = 'tie'
    for (const pr of this.pairs) {
      if (pr.toss > best) {
        best = pr.toss
        who = pr.a
      } else if (pr.toss === best) who = 'tie'
    }
    this.pm._end(who)
  }

  // The winner is a pair (by its first member).
  won(me = this.pm.myId) {
    const w = this.pm.winner
    const i = this.pairOf(me)
    return i >= 0 && w === this.pairs[i].a
  }

  winText(w) {
    const i = this.pairOf(w)
    if (i < 0) return t('partyPlayerWins', { name: this.pm._name(w) })
    const pr = this.pairs[i]
    return t('wbPairWins', { a: this.pm._name(pr.a), b: this.pm._name(pr.b) })
  }

  // --- me ---

  myPair() {
    const i = this.pairOf(this.pm.myId)
    return i < 0 ? null : this.pairs[i]
  }

  // 'throw', 'catch', 'wait' or '' (out / not in a pair).
  myRole() {
    const pr = this.myPair()
    const s = this.s
    if (!pr || !this.playing() || s.spectating || s.dead || pr.phase === 'pop') return ''
    const me = this.pm.myId
    if (pr.phase === 'aim') return thrower(pr) === me ? 'throw' : 'wait'
    return catcher(pr) === me && !pr.bad ? 'catch' : 'wait'
  }

  tap() {
    const role = this.myRole()
    if (role !== 'throw' && role !== 'catch') return null
    const now = performance.now()
    if (now - this._lastTap < TAP_GAP_MS) return null
    this._lastTap = now
    const pm = this.pm
    const pr = this.myPair()
    const key = `${this.pairOf(pm.myId)}:${pr.toss}:${role}:${pm.round}`
    if (this._sent === key) return null
    if (role === 'throw') {
      const p = meterAt(this.clock - pr.at, pr.toss)
      this._sfx('whoosh')
      if (pm.runs) return this._throw(pr, p)
      this._sent = key
      this.s.net?.queueHit(`w${pr.toss}_${Math.round(p * 100)}`, 0)
      return judgeThrow(p, pr.gap).kind
    }
    const off = this.clock - pr.landAt
    if (pm.runs) return this._catch(pr, off)
    this._sent = key
    this.s.net?.queueHit(`c${pr.toss}_${clamp(Math.round(off * 1000) + 1000, 0, 9999)}`, 0)
    return judgeCatch(off, catchWin(pr.toss, pr.err))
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

  _face(p) {
    // Face your partner (yaw 0 looks toward -z).
    this.s.bm._yaw = p.side < 0 ? Math.PI : 0
    this.s.bm._pitch = -0.15
  }

  enter() {
    const p = this.spotOf(this.pm.myId)
    if (!p) return
    this._tp(p.x, WB_Y + 1, p.z)
    this._face(p)
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this._reset()
      if (!pm.runs) this.clock = 0
      this.enter()
      s._message(t('wbStart'), 6)
    }
    if (!this.playing()) {
      const pr = this.myPair()
      if (pm.phase === 'end' && was.phase === 'play' && pr) s._message(tn('wbDone', { n: pr.toss }), 3)
      return
    }
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
    const tm = s.bm.tryMode
    const p = this.spotOf(pm.myId)
    if (p && tm?.pos && !s.spectating) {
      if (Math.hypot(tm.pos.x - p.x, tm.pos.z - p.z) > 0.8 || tm.pos.y < WB_Y - 2) {
        this._tp(p.x, WB_Y + 1, p.z)
        this._face(p)
      }
    }
    // My pair's news (on every screen, host or guest).
    const pr = this.myPair()
    if (!pr) return
    const now = `${pr.phase}:${pr.toss}`
    if (now === this._mine) return
    const before = this._mine
    this._mine = now
    if (!before) return
    if (pr.phase === 'pop') {
      const onMe = pr.why === 'soft' ? false : catcher(pr) === pm.myId
      s._message(t(pr.why === 'soft' ? 'wbShort' : pr.why === 'left' ? 'wbLeft' : onMe ? 'wbSoakedYou' : 'wbSoakedThem', { name: pm._name(catcher(pr)) }), 3)
      this._sfx('bigSplash')
    } else if (pr.phase === 'aim' && before.startsWith('fly')) {
      this._say(t('wbCaught', { n: pr.gap }), 1.2)
      this._sfx('pop')
    }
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
    this._drawBalloons()
    this._drawCard()
  }

  _blocks() {
    const s = this.s
    const bm = s.bm
    const h = this.pm.home
    const put = (x, y, z, type) => {
      if (bm.getBlockAt(x, y, z) === type) return
      if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
      if (type) {
        bm.placeBlock(x, y, z, type, true)
        s._placed.set(bm._key(x, y, z), type)
      }
    }
    bm._suppressUndoRecording = true
    for (let x = -HALF - 1; x <= HALF + 1; x++) {
      for (let z = -ZH - 1; z <= ZH + 1; z++) {
        const X = h.x + x
        const Z = h.z + z
        // A striped lawn, a white line down the middle.
        put(X, WB_Y, Z, z === 0 ? 'whitewool' : (x + 100) % 2 ? 'greenwool' : 'limewool')
        if (Math.abs(x) === HALF + 1 || Math.abs(z) === ZH + 1) put(X, WB_Y + 1, Z, 'oakfence')
      }
    }
    bm._suppressUndoRecording = false
  }

  // A balloon and a puddle for every pair (meshes, each its own material).
  build() {
    const B = this.B
    if (!this.pm.home) return
    this._balloons = []
    this._puddles = []
    const geo = new THREE.SphereGeometry(0.17 * B, 10, 8)
    const pgeo = new THREE.CircleGeometry(0.7 * B, 14)
    for (let i = 0; i < MAX_PAIRS; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: BALLOON_COLORS[i % BALLOON_COLORS.length] }))
      m.scale.set(1, 1.15, 1)
      m.visible = false
      this.pm.arena.add(m)
      this._balloons.push(m)
      const pd = new THREE.Mesh(pgeo, new THREE.MeshLambertMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.65 }))
      pd.rotation.x = -Math.PI / 2
      pd.visible = false
      this.pm.arena.add(pd)
      this._puddles.push(pd)
    }
  }

  // In a thrower's hands, flying in an arc, or a puddle once it popped.
  _drawBalloons() {
    const B = this.B
    for (let i = 0; i < this._balloons.length; i++) {
      const m = this._balloons[i]
      const pd = this._puddles[i]
      const pr = this.pairs[i]
      if (!pr || (!this.playing() && this.pm.phase !== 'end')) {
        m.visible = false
        pd.visible = false
        continue
      }
      const from = this.spotOf(thrower(pr))
      const to = this.spotOf(catcher(pr))
      if (!from || !to) continue
      const y0 = WB_Y + 1 + 1.15
      if (pr.phase === 'pop') {
        m.visible = false
        pd.visible = true
        const z = pr.why === 'soft' ? (from.z + to.z) / 2 : to.z
        pd.position.set(to.x * B, (WB_Y + 1.02) * B, z * B)
        continue
      }
      pd.visible = false
      m.visible = true
      const dir = Math.sign(to.z - from.z) || 1
      if (pr.phase === 'aim') {
        // Held out, bobbing a little.
        m.position.set(from.x * B, (y0 + Math.sin(this.clock * 4) * 0.04) * B, (from.z + dir * 0.45) * B)
        continue
      }
      const u = clamp((this.clock - pr.throwAt) / Math.max(0.1, pr.landAt - pr.throwAt), 0, 1)
      const endZ = pr.bad === 'soft' ? (from.z + to.z) / 2 : to.z - dir * 0.45
      const endY = pr.bad === 'soft' ? WB_Y + 1.2 : y0
      const z = from.z + dir * 0.45 + (endZ - from.z - dir * 0.45) * u
      const arc = (0.8 + pr.gap * 0.22) * 4 * u * (1 - u)
      m.position.set(from.x * B, (y0 + (endY - y0) * u + arc) * B, z * B)
    }
  }

  _drawCard() {
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      const hud = document.getElementById('build-play-hud')
      if (!hud) return
      const el = document.createElement('div')
      el.id = 'wb-card'
      el.innerHTML = '<span class="pw-ring"><b class="pw-num"></b><i class="pw-what"></i></span><div class="pw-side"><div class="pw-name"></div><div class="pw-want"><span class="pw-swatch"></span><span class="pw-ask"></span></div><div class="pw-bar"><span class="pw-label"></span><span class="pw-meter"><i class="pw-fill"></i><b class="wb-want"></b></span></div><div class="pw-tip"></div></div>'
      hud.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) return
    const pr = this.myPair()
    const i = this.pairOf(pm.myId)
    const role = this.myRole()
    const alive = this.pairs.filter((p) => p.phase !== 'pop').length
    el.querySelector('.pw-num').textContent = pr ? String(pr.gap) : String(alive)
    el.querySelector('.pw-what').textContent = pr ? t('wbApart') : t('wbPairsLeft')
    el.querySelector('.pw-name').textContent = t('wbTimeLeft', { n: Math.max(0, Math.ceil(pm.left)), p: alive })
    const sw = el.querySelector('.pw-swatch')
    sw.style.display = i < 0 ? 'none' : ''
    sw.style.background = `#${BALLOON_COLORS[Math.max(0, i) % BALLOON_COLORS.length].toString(16).padStart(6, '0')}`
    const partner = pr ? (pr.a === pm.myId ? pr.b : pr.a) : ''
    el.querySelector('.pw-ask').textContent = pr ? t('wbPartner', { name: pm._name(partner), n: pr.toss }) : ''
    const fill = el.querySelector('.pw-fill')
    const mark = el.querySelector('.wb-want')
    const ring = el.querySelector('.pw-ring')
    let label = ''
    let v = 0
    let good = false
    mark.style.display = 'none'
    if (role === 'throw') {
      label = t('wbPower')
      v = meterAt(this.clock - pr.at, pr.toss)
      good = Math.abs(v - wantFor(pr.gap)) <= THROW_TOL
      mark.style.display = ''
      mark.style.left = `${Math.round(wantFor(pr.gap) * 100)}%`
    } else if (role === 'catch') {
      label = t('wbCatch')
      const fly = Math.max(0.1, pr.landAt - pr.throwAt)
      v = clamp((this.clock - pr.throwAt) / fly, 0, 1)
      good = Math.abs(this.clock - pr.landAt) <= catchWin(pr.toss, pr.err)
      mark.style.display = ''
      mark.style.left = '100%'
    }
    el.querySelector('.pw-label').textContent = label
    fill.style.width = `${Math.round(v * 100)}%`
    fill.style.background = good ? '#5bd05a' : '#f2c84b'
    ring.classList.toggle('wb-on', good)
    let tip
    if (!pr || pr.phase === 'pop') tip = t('wbWatch')
    else if (performance.now() < this._tipUntil) tip = this._tip
    else if (role === 'throw') tip = t('wbTipThrow')
    else if (role === 'catch') tip = t('wbTipCatch')
    else tip = t('wbTipWait', { name: pm._name(thrower(pr)) })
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
    return t('wbStart')
  }

  hud() {
    const pm = this.pm
    const alive = this.pairs.filter((p) => p.phase !== 'pop').length
    let mid = t('wbHud', { n: alive })
    if (pm.out.has(pm.myId)) mid += ` · ${t('wbOutTag')}`
    return mid
  }

  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < WB_Y - 2 || y > WB_Y + 10) return false
    return Math.abs(x - h.x) <= HALF + 3 && Math.abs(z - h.z) <= ZH + 3
  }

  snap() {
    const pm = this.pm
    const r2 = (v) => +v.toFixed(2)
    return {
      wk: r2(this.clock),
      // One text line (the server's cleaner keeps no lists in lists): pairs by |, fields by commas.
      wp: this.pairs.map((p) => [pm._out(p.a), pm._out(p.b), p.gap, p.toss, p.thr, PHASES.indexOf(p.phase), r2(p.at), r2(p.throwAt), r2(p.landAt), r2(p.err), p.bad || '', p.why || ''].join(',')).join('|'),
    }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id)
    const num = (v, a, b) => clamp(Number(v) || 0, a, b)
    const k = num(d.wk, 0, 1000)
    if (Math.abs(k - this.clock) > 0.3) this.clock = k
    if (typeof d.wp !== 'string') return
    const out = []
    for (const row of (d.wp ? d.wp.split('|') : []).slice(0, MAX_PAIRS)) {
      const r = row.split(',')
      if (!ok(r[0]) || !ok(r[1])) continue
      const pr = newPair(r[0], r[1])
      pr.gap = Math.round(num(r[2], START_GAP, MAX_GAP))
      pr.toss = Math.round(num(r[3], 0, 999))
      pr.thr = r[4] === '1' ? 1 : 0
      pr.phase = PHASES[Math.round(num(r[5], 0, 2))]
      pr.at = num(r[6], 0, 1000)
      pr.throwAt = num(r[7], 0, 1000)
      pr.landAt = num(r[8], 0, 1000)
      pr.err = num(r[9], -1, 1)
      pr.bad = ['hard', 'soft'].includes(r[10]) ? r[10] : ''
      pr.why = ['hard', 'soft', 'early', 'late', 'left'].includes(r[11]) ? r[11] : ''
      out.push(pr)
    }
    this.pairs = out
    this.order = out.flatMap((p) => [p.a, p.b])
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey)
    window.removeEventListener('touchstart', this._onTouch)
    this._card?.remove()
    this._card = null
    if (this._balloons.length) {
      this._balloons[0].geometry.dispose()
      this._puddles[0].geometry.dispose()
      for (const m of [...this._balloons, ...this._puddles]) {
        m.removeFromParent()
        m.material.dispose()
      }
    }
    this._balloons = []
    this._puddles = []
  }
}

// The rules, for tests (`pm.ext.lib`).
PartyBalloon.prototype.lib = { WB_Y, ROUND, START_GAP, MAX_GAP, THROW_TOL, CATCH_WIN, CATCH_MIN, AIM_S, wantFor, meterPeriod, meterAt, judgeThrow, catchWin, judgeCatch, flyTime, newPair, thrower, catcher, throwPair, catchPair, botPower, botOff }
