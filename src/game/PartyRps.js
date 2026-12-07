// Rock Paper Scissors Showdown (2026-12-05, from the eighth idea list - a
// party mode: "bracket tournament, bots fill seats, hand emotes,
// sudden-death ties"; "just do them in order", so every choice here is
// mine). Plugs into PartyMode (PartyModes.js) as its `ext`. Built like
// Jump Rope (PartyJumpRope.js).
//
// Everyone (bots fill the empty seats) goes into a bracket. Each stage the
// people still in are paired up (an odd one out gets a bye) and every pair
// plays at once, facing each other over a little table on a sky stage
// (RPS_Y). A match is first to WIN_AT throws. A throw: "Rock... Paper...
// Scissors... Shoot!" (COUNT_S), pick with 1 / 2 / 3 or the card's buttons;
// on Shoot everyone's hand shows over their head (an emote) and on the
// card. Too slow = picked for you at random. A tied throw = sudden death:
// the next throw counts down twice as fast (SUDDEN_S). Lose the match and
// you're out (you watch from the bench). The last one left wins.
//
// The host runs the bracket. A guest sends its pick as hit `r<throw>_<0-2>`
// (servers.js allows it for rps); picks are only in the sync once shown, so
// nobody can peek. Real blocks for the floor (BuildSurvival `_placed`),
// meshes for the tables and sprites for the hands. Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const RPS_Y = 264
export const ROUND = 300
export const WIN_AT = 2 // throws to win a match
export const COUNT_S = 3 // Rock, Paper, Scissors, Shoot (1 s each)
export const SUDDEN_S = 1.5 // after a tie: twice as fast
export const GRACE_S = 0.3 // the host waits this long past Shoot for guests' picks
export const SHOW_S = 2 // the hands stay up this long
export const GAP_S = 3 // between stages (and before the first)
export const MATCH_GAP = 5 // blocks between tables (x)
export const FACE_D = 1.3 // each player stands this far from the table (z)
export const BENCH_Z = 6
export const HALF_W = 16
const DEPTH = 4
// 0 rock, 1 paper, 2 scissors. beats(a, b): does a beat b?
export const HANDS = ['✊', '✋', '✌️']
const HAND_KEYS = ['rpsRock', 'rpsPaper', 'rpsScissors']
export function beats(a, b) {
  return (a === 0 && b === 2) || (a === 1 && b === 0) || (a === 2 && b === 1)
}

// Pair people up for a stage: [a, b] pairs, an odd one out last as [a, null] (a bye).
export function pairUp(ids) {
  const out = []
  for (let i = 0; i < ids.length; i += 2) out.push({ a: ids[i], b: ids[i + 1] ?? null, sa: 0, sb: 0, done: ids[i + 1] == null, win: ids[i + 1] == null ? ids[i] : '', sudden: false })
  return out
}

// What a stage is called: Final, Semi-finals or Round N.
export function stageKey(people) {
  return people <= 2 ? 'rpsFinal' : people <= 4 ? 'rpsSemi' : 'rpsRound'
}

export class PartyRps {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.stage = 0
    this.matches = []
    this.n = 0 // throw number (every live match throws together)
    this.sub = 'gap' // 'gap' | 'count' | 'show'
    this.subT = 0
    this.quick = false // this throw is a sudden-death one
    this.picks = new Map() // id -> 0-2 (the host's, this throw)
    this.shown = {} // id -> 0-2, once shown
    this.last = new Map() // id -> what they threw last (bots use it)
    this.myPick = -1
    this._myN = 0
    this._card = null
    this._cardKey = ''
    this._spots = ''
    this._said = ''
    this._builtFor = ''
    this._tables = null
    this._emotes = new Map() // id -> sprite
    this._tex = []
    this._onKey = (e) => {
      if (!this.canPick() || e.ctrlKey || e.metaKey || e.altKey) return
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return
      const i = ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].indexOf(e.code) % 3
      if (i < 0 || e.code === undefined) return
      e.preventDefault()
      e.stopPropagation()
      this.pick(i)
    }
    if (typeof window !== 'undefined') window.addEventListener('keydown', this._onKey, true)
  }

  get B() {
    return this.s.B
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

  home(me) {
    return { x: Math.round(me.x), y: RPS_Y + 1, z: Math.round(me.z) }
  }

  playing() {
    return this.pm.phase === 'play'
  }

  countLen() {
    return this.quick ? SUDDEN_S : COUNT_S
  }

  // The live match someone is in (not decided yet), or null.
  matchOf(id) {
    return this.matches.find((m) => !m.done && (m.a === id || m.b === id)) || null
  }

  // Can I pick now? (In a live match, counting down, not picked past Shoot.)
  canPick() {
    const pm = this.pm
    return this.playing() && this.sub === 'count' && this.subT < this.countLen() && !!this.matchOf(pm.myId) && !this.s.spectating
  }

  pick(i) {
    if (!this.canPick() || !(i >= 0 && i <= 2)) return
    const pm = this.pm
    this.myPick = i
    this._myN = this.n
    if (pm.runs) this.picks.set(pm.myId, i)
    else this.s.net?.queueHit(`r${this.n}_${i}`, 0)
    try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
  }

  begin(people) {
    for (const p of people) {
      if (p.bot && p.bot.skill == null) p.bot.skill = 0.3 + Math.random() * 0.7
    }
    // Shuffled seeds (people come in a set order).
    const ids = people.map((p) => p.id)
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[ids[i], ids[j]] = [ids[j], ids[i]]
    }
    this.stage = 1
    this.matches = pairUp(ids)
    this.n = 0
    this.sub = 'gap'
    this.subT = 0
    this.quick = false
    this.picks.clear()
    this.shown = {}
    this.last.clear()
  }

  // A guest's pick: hit `r<throw>_<0-2>`.
  remoteHit(h) {
    const m = /^r(\d{1,4})_([0-2])$/.exec(String(h.id))
    const by = String(h.by || '')
    if (!m || !by || !this.playing() || this.sub !== 'count' || Number(m[1]) !== this.n) return
    if (!this.matchOf(by)) return
    this.picks.set(by, Number(m[2]))
  }

  // A bot's pick: random, but a sharp bot sometimes plays what beats the
  // other one's last hand (people often repeat).
  _botPick(b, foe) {
    const was = this.last.get(foe)
    if (was != null && Math.random() < 0.3 * (b.skill ?? 0.5)) return (was + 1) % 3
    return Math.floor(Math.random() * 3)
  }

  run(people, dt) {
    const pm = this.pm
    if (!this.playing()) return
    const here = new Set(people.map((p) => p.id))
    // Someone left mid-match: the other one goes through.
    for (const m of this.matches) {
      if (m.done) continue
      if (!here.has(m.a) || !here.has(m.b)) {
        m.done = true
        m.win = here.has(m.a) ? m.a : here.has(m.b) ? m.b : ''
        const lost = m.win === m.a ? m.b : m.a
        if (here.has(lost)) pm.out.add(lost)
      }
    }
    this.subT += dt
    if (this.sub === 'gap') {
      if (this.subT >= GAP_S) this._nextThrow(people)
      return
    }
    if (this.sub === 'count') {
      // Bots pick somewhere in the count.
      for (const m of this.matches) {
        if (m.done) continue
        for (const [id, foe] of [[m.a, m.b], [m.b, m.a]]) {
          const b = pm.bots.get(id)
          if (b && !this.picks.has(id) && this.subT >= (b._pickAt ?? 0)) this.picks.set(id, this._botPick(b, foe))
        }
      }
      if (this.subT >= this.countLen() + GRACE_S) this._shoot()
      return
    }
    // 'show': then the next throw, or the next stage.
    if (this.subT < SHOW_S) return
    for (const m of this.matches) {
      if (m.done) continue
      if (m.sa >= WIN_AT || m.sb >= WIN_AT) {
        m.done = true
        m.win = m.sa >= WIN_AT ? m.a : m.b
        const lost = m.win === m.a ? m.b : m.a
        pm.out.add(lost)
        pm._say = { k: 'rpsKnocked', name: lost }
      }
    }
    if (this.matches.some((m) => !m.done)) return this._nextThrow(people)
    const winners = this.matches.map((m) => m.win).filter((id) => id && here.has(id))
    if (winners.length <= 1) return pm._end(winners[0] || 'tie')
    this.stage++
    this.matches = pairUp(winners)
    this.sub = 'gap'
    this.subT = 0
    this.quick = false
    this.shown = {}
  }

  _nextThrow(people) {
    this.n++
    this.sub = 'count'
    this.subT = 0
    this.picks.clear()
    this.shown = {}
    // Sudden death when every live match's last throw was a tie.
    const live = this.matches.filter((m) => !m.done)
    this.quick = live.length > 0 && live.every((m) => m.sudden)
    for (const p of people) if (p.bot) p.bot._pickAt = Math.random() * this.countLen() * 0.9
  }

  // Shoot! Fill in anyone who didn't pick, score each live match.
  _shoot() {
    const shown = {}
    for (const m of this.matches) {
      if (m.done) continue
      const pa = this.picks.get(m.a) ?? Math.floor(Math.random() * 3)
      const pb = this.picks.get(m.b) ?? Math.floor(Math.random() * 3)
      shown[m.a] = pa
      shown[m.b] = pb
      this.last.set(m.a, pa)
      this.last.set(m.b, pb)
      m.sudden = pa === pb
      if (beats(pa, pb)) m.sa++
      else if (beats(pb, pa)) m.sb++
    }
    this.shown = shown
    this.sub = 'show'
    this.subT = 0
  }

  timeUp() {
    this.pm._end('tie')
  }

  // Where someone stands: at their table if in a live match, else the bench.
  spotOf(id) {
    const h = this.pm.home
    const live = this.matches.filter((m) => !m.done)
    const i = live.findIndex((m) => m.a === id || m.b === id)
    if (i >= 0 && this.sub !== 'gap') {
      const m = live[i]
      const x = h.x + 0.5 + (i - (live.length - 1) / 2) * MATCH_GAP
      const side = m.a === id ? -1 : 1
      // Bots: yaw 0 faces +z; me: yaw 0 faces -z.
      return { x, z: h.z + 0.5 + side * FACE_D, botYaw: side < 0 ? 0 : Math.PI, myYaw: side < 0 ? Math.PI : 0, table: true }
    }
    // The bench: everyone in a row behind the stage.
    const all = this.pm._people().map((p) => p.id).sort()
    const k = Math.max(0, all.indexOf(id))
    const gap = Math.min(1.2, (2 * HALF_W - 2) / Math.max(1, all.length))
    return { x: h.x + 0.5 + (k - (all.length - 1) / 2) * gap, z: h.z + 0.5 + BENCH_Z, botYaw: Math.PI, myYaw: 0, table: false }
  }

  placeBot(b) {
    const sp = this.spotOf(b.id)
    b.x = b.tx = sp.x
    b.z = b.tz = sp.z
    b.y = b.ty = RPS_Y + 1
    b.vy = 0
  }

  botGoal(b) {
    const sp = this.spotOf(b.id)
    b.tyaw = sp.botYaw
    // Bots hop straight to their spot (a table or the bench).
    if (Math.hypot(sp.x - b.x, sp.z - b.z) > 0.3) {
      b.x = b.tx = sp.x
      b.z = b.tz = sp.z
    }
    return { x: sp.x, z: sp.z, stay: true }
  }

  // Nobody walks while it plays (looking still works).
  speed() {
    return this.playing() ? 0 : 1
  }

  markColor() {
    return null
  }

  shoot() {
    return { block: true }
  }

  // Put me at my spot (my table or the bench), facing the right way.
  enter() {
    const tm = this.s.bm.tryMode
    const sp = this.spotOf(this.pm.myId)
    tm.pos.set(sp.x, RPS_Y + 1, sp.z)
    tm.vel?.set(0, 0, 0)
    this.s.bm._yaw = sp.myYaw
    this.s.bm._pitch = sp.table ? -0.15 : 0
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (!this.playing()) {
      this._drawCard()
      return
    }
    if (was.phase !== 'play' || was.round !== pm.round) {
      this._spots = ''
      this._said = ''
      this.myPick = -1
    }
    // Moved to a table / the bench when the bracket changes.
    const sp = this.spotOf(pm.myId)
    const key = `${this.stage}:${this.sub === 'gap'}:${sp.x.toFixed(1)}:${sp.z.toFixed(1)}`
    if (key !== this._spots && !s.spectating) {
      this._spots = key
      this.enter()
    }
    if (this._myN !== this.n) this.myPick = -1
    // The count, the shoot, the result.
    const word = this._word()
    const sayKey = `${this.n}:${this.sub}:${word}:${this.stage}`
    if (sayKey !== this._said) {
      const before = this._said
      this._said = sayKey
      if (this.sub === 'gap' && !before.endsWith(`:${this.stage}`)) {
        const live = this.matches.filter((m) => !m.done || m.b == null)
        const people = live.reduce((n, m) => n + (m.b ? 2 : 1), 0)
        s._message(t(stageKey(people), { n: this.stage }), 2.5)
        try { audioEngine.playSpecial?.('dingdong') } catch { /* no audio */ }
      } else if (this.sub === 'count' && word && this.matchOf(pm.myId)) {
        try { audioEngine.playSpecial?.(word === 'rpsShootWord' ? 'whoosh' : 'pop') } catch { /* no audio */ }
      } else if (this.sub === 'show') this._sayResult()
    }
    if (pm.out.has(pm.myId) && !was.out?.has(pm.myId)) s._message(t('rpsYouOut'), 3)
    this._drawCard()
  }

  // The countdown word right now (a key), or ''.
  _word() {
    if (this.sub !== 'count') return ''
    const step = this.countLen() / 3
    const i = Math.min(3, Math.floor(this.subT / step))
    return ['rpsCountRock', 'rpsCountPaper', 'rpsCountScissors', 'rpsShootWord'][i]
  }

  _sayResult() {
    const pm = this.pm
    const me = pm.myId
    const m = this.matches.find((x) => (x.a === me || x.b === me) && this.shown[x.a] != null)
    if (!m) return
    const foe = m.a === me ? m.b : m.a
    const mine = this.shown[me]
    const theirs = this.shown[foe]
    if (mine == null || theirs == null) return
    const k = mine === theirs ? 'rpsTie' : beats(mine, theirs) ? 'rpsWinThrow' : 'rpsLoseThrow'
    try { audioEngine.playSpecial?.(k === 'rpsWinThrow' ? 'chime' : k === 'rpsLoseThrow' ? 'thud' : 'clank') } catch { /* no audio */ }
    this._feed = t(k, { mine: t(HAND_KEYS[mine]), theirs: t(HAND_KEYS[theirs]) })
  }

  // The card: stage + score, the countdown, my three hands, what happened.
  // On the page itself (over the phone's touch layer), like Word Scramble's.
  _drawCard() {
    if (typeof document === 'undefined') return
    const pm = this.pm
    const show = this.playing()
    if (!this._card) {
      if (!show) return
      const el = document.createElement('div')
      el.id = 'rps-card'
      el.innerHTML = '<div class="rps-top"><span class="rps-stage"></span><span class="rps-score"></span></div><div class="rps-word"></div><div class="rps-hands"></div><div class="rps-feed"></div>'
      for (const ev of ['pointerdown', 'mousedown', 'click', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation())
      const hands = el.querySelector('.rps-hands')
      for (let i = 0; i < 3; i++) {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'rps-hand'
        b.dataset.i = String(i)
        b.innerHTML = `<span class="rps-emoji">${HANDS[i]}</span><span class="rps-name"></span><span class="rps-key">${i + 1}</span>`
        hands.appendChild(b)
      }
      hands.addEventListener('click', (e) => {
        const b = e.target.closest?.('.rps-hand')
        if (b) this.pick(Number(b.dataset.i))
      })
      document.body.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) {
      this._cardKey = ''
      return
    }
    const me = pm.myId
    const m = this.matchOf(me) || (this.sub === 'show' ? this.matches.find((x) => (x.a === me || x.b === me) && this.shown[me] != null) : null)
    const foe = m ? (m.a === me ? m.b : m.a) : ''
    const live = this.matches.filter((x) => !x.done || x.b == null)
    const people = live.reduce((n, x) => n + (x.b ? 2 : 1), 0)
    const can = this.canPick()
    const word = this._word()
    const key = `${this.stage}:${this.n}:${this.sub}:${word}:${this.myPick}:${can}:${m ? `${m.sa}${m.sb}` : '-'}:${JSON.stringify(this.shown)}:${this._feed || ''}:${pm.out.has(me)}`
    this._place(el)
    if (key === this._cardKey) return
    this._cardKey = key
    el.querySelector('.rps-stage').textContent = t(stageKey(people), { n: this.stage })
    const mineScore = m ? (m.a === me ? m.sa : m.sb) : 0
    const foeScore = m ? (m.a === me ? m.sb : m.sa) : 0
    el.querySelector('.rps-score').textContent = m && foe ? t('rpsScore', { a: mineScore, b: foeScore, name: pm._name(foe) }) : ''
    // The big word: the count, Shoot!, the two hands, or what's going on.
    let big
    if (this.sub === 'count' && m) big = `${this.quick ? `${t('rpsSudden')} · ` : ''}${t(word)}`
    else if (this.sub === 'show' && m && this.shown[me] != null) big = `${HANDS[this.shown[me]]}  ${t('rpsVs')}  ${HANDS[this.shown[foe]] ?? '?'}`
    else if (pm.out.has(me)) big = t('rpsWatching')
    else if (this.sub === 'gap') big = t('rpsGetReady')
    else big = t('rpsWaitNext')
    el.querySelector('.rps-word').textContent = big
    el.classList.toggle('rps-live', !!m)
    const btns = el.querySelectorAll('.rps-hand')
    btns.forEach((b, i) => {
      b.querySelector('.rps-name').textContent = t(HAND_KEYS[i])
      b.disabled = !can
      b.classList.toggle('rps-picked', this.myPick === i && this._myN === this.n)
    })
    el.querySelector('.rps-hands').style.visibility = m ? 'visible' : 'hidden'
    const fd = this.sub === 'show' && m ? this._feed || '' : this.sub === 'count' && m ? (this.myPick >= 0 ? t('rpsPicked', { hand: t(HAND_KEYS[this.myPick]) }) : t('rpsPickTip')) : ''
    el.querySelector('.rps-feed').textContent = fd
  }

  // Below the top bar / anything up there (same as Word Scramble's card).
  _place(el) {
    const now = performance.now()
    if (now - (this._placedAt || 0) < 500) return
    this._placedAt = now
    const card = el.getBoundingClientRect()
    let top = 56
    const near = ['top-bar', 'build-play-wave', 'build-try-map', 'build-play-ammo'].map((id) => document.getElementById(id))
    for (const b of document.querySelectorAll('#touch-play .tp-btn')) if (b.getBoundingClientRect().top < innerHeight / 3) near.push(b)
    for (const e of near) {
      const r = e?.getBoundingClientRect()
      if (!r || !r.width || !r.height || r.top > innerHeight / 2) continue
      if (r.right > card.left && r.left < card.right) top = Math.max(top, r.bottom + 8)
    }
    el.style.top = `${Math.round(top)}px`
  }

  draw(dt = 1 / 60) {
    const pm = this.pm
    if (!pm.home) return
    const key = `${pm.home.x},${pm.home.z}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
    }
    // A guest's clock runs on between syncs.
    if (!pm.runs && this.playing()) this.subT += dt
    this._drawTables()
    this._drawEmotes()
  }

  // One little table per live match (meshes, rebuilt when the stage changes).
  _drawTables() {
    const B = this.B
    const live = this.playing() && this.sub !== 'gap' ? this.matches.filter((m) => !m.done).length : 0
    const want = `${this.stage}:${live}`
    if (this._tables?.userData.key === want) return
    if (this._tables) disposeGroup(this._tables)
    const g = new THREE.Group()
    g.userData.key = want
    const h = this.pm.home
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a5a2a })
    const top = new THREE.MeshLambertMaterial({ color: 0xd8352a })
    for (let i = 0; i < live; i++) {
      const x = h.x + 0.5 + (i - (live - 1) / 2) * MATCH_GAP
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3 * B, 0.9 * B, 0.3 * B), wood)
      leg.position.set(x * B, (RPS_Y + 1.45) * B, (h.z + 0.5) * B)
      const slab = new THREE.Mesh(new THREE.BoxGeometry(1.1 * B, 0.12 * B, 0.8 * B), top)
      slab.position.set(x * B, (RPS_Y + 1.95) * B, (h.z + 0.5) * B)
      g.add(leg, slab)
    }
    this.pm.arena.add(g)
    this._tables = g
  }

  // A hand over everyone in a live match: a bobbing fist while counting,
  // their pick once shown.
  _drawEmotes() {
    const B = this.B
    const pm = this.pm
    const on = new Map()
    if (this.playing() && this.sub !== 'gap') {
      for (const m of this.matches) {
        if (m.done && this.sub !== 'show') continue
        for (const id of [m.a, m.b]) {
          if (!id || id === pm.myId) continue
          if (this.sub === 'show' && this.shown[id] == null) continue
          on.set(id, this.sub === 'show' ? this.shown[id] : 3)
        }
      }
    }
    for (const [id, sp] of this._emotes) {
      if (on.has(id)) continue
      sp.removeFromParent()
      sp.material.dispose()
      this._emotes.delete(id)
    }
    if (!on.size) return
    const people = new Map(pm._people().map((p) => [p.id, p]))
    const step = this.countLen() / 3
    for (const [id, face] of on) {
      const p = people.get(id)
      if (!p) continue
      let sp = this._emotes.get(id)
      if (!sp || sp.userData.face !== face) {
        if (sp) {
          sp.removeFromParent()
          sp.material.dispose()
        }
        sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this._handTex(face), depthTest: false, transparent: true }))
        sp.userData.face = face
        sp.scale.setScalar(0.55 * B)
        sp.renderOrder = 5
        this.pm.arena.add(sp)
        this._emotes.set(id, sp)
      }
      // Counting: the fist pumps once per word.
      const bob = face === 3 ? Math.abs(Math.sin((this.subT / step) * Math.PI)) * 0.2 : 0
      sp.position.set(p.x * B, (p.y + 2.35 + bob) * B, p.z * B)
    }
  }

  // 0-2 = the hands, 3 = a fist (counting).
  _handTex(i) {
    if (this._tex[i]) return this._tex[i]
    const c = document.createElement('canvas')
    c.width = c.height = 96
    const g = c.getContext('2d')
    g.fillStyle = 'rgba(255,255,255,0.92)'
    g.beginPath()
    g.arc(48, 48, 44, 0, Math.PI * 2)
    g.fill()
    g.font = '58px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(i === 3 ? '✊' : HANDS[i], 48, 52)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    this._tex[i] = tex
    return tex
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
    const x0 = -HALF_W - 1
    const x1 = HALF_W + 1
    const z0 = -DEPTH - 1
    const z1 = BENCH_Z + 2
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1
        // A game-show stage: red and white checks, a gold line down the
        // middle, a dark bench strip.
        const type = z === 0 ? 'yellowwool' : z >= BENCH_Z - 1 ? 'darkoakplanks' : (x + z) % 2 ? 'redwool' : 'whitewool'
        put(h.x + x, RPS_Y, h.z + z, type)
        if (edge) put(h.x + x, RPS_Y + 1, h.z + z, 'oakfence')
      }
    }
    bm._suppressUndoRecording = false
  }

  startText() {
    return t('rpsStart', { n: WIN_AT })
  }

  hud() {
    const pm = this.pm
    const left = pm._people().filter((p) => !pm.out.has(p.id)).length
    let mid = t('rpsHud', { n: this.stage, p: left })
    if (pm.out.has(pm.myId)) mid += ` · ${t('rpsOutTag')}`
    return mid
  }

  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < RPS_Y - 1 || y > RPS_Y + 6) return false
    return Math.abs(x - h.x) <= HALF_W + 1 && z - h.z >= -DEPTH - 1 && z - h.z <= BENCH_Z + 2
  }

  snap() {
    const o = (id) => (id ? this.pm._out(id) : '')
    const shown = {}
    for (const [id, v] of Object.entries(this.shown)) shown[o(id)] = v
    return {
      rg: this.stage,
      rn: this.n,
      rs: this.sub,
      rt: +this.subT.toFixed(2),
      rq: this.quick ? 1 : 0,
      rm: this.matches.map((m) => [o(m.a), o(m.b), m.sa, m.sb, m.done ? 1 : 0, o(m.win), m.sudden ? 1 : 0].join('|')).join(','),
      // Picks only once they're shown - nobody can peek.
      rw: this.sub === 'show' ? shown : {},
    }
  }

  apply(d) {
    const num = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v)) || 0))
    this.stage = num(d.rg, 0, 99)
    const n = num(d.rn, 0, 9999)
    const sub = ['gap', 'count', 'show'].includes(d.rs) ? d.rs : 'gap'
    const tt = Math.max(0, Math.min(60, Number(d.rt) || 0))
    // Small clock drift: keep my own (smoother) clock.
    if (n !== this.n || sub !== this.sub || Math.abs(tt - this.subT) > 0.2) this.subT = tt
    this.n = n
    this.sub = sub
    this.quick = !!d.rq
    const ok = (id) => typeof id === 'string' && id.length <= 64
    if (typeof d.rm === 'string') {
      this.matches = (d.rm ? d.rm.split(',') : []).slice(0, 32).map((row) => {
        const [a, b, sa, sb, done, win, sudden] = row.split('|')
        return { a: ok(a) ? a : '', b: ok(b) && b ? b : null, sa: num(sa, 0, 9), sb: num(sb, 0, 9), done: done === '1', win: ok(win) ? win : '', sudden: sudden === '1' }
      })
    }
    this.shown = {}
    if (d.rw && typeof d.rw === 'object') {
      for (const [id, v] of Object.entries(d.rw)) if (ok(id) && [0, 1, 2].includes(v)) this.shown[id] = v
    }
  }

  dispose() {
    if (typeof window !== 'undefined') window.removeEventListener('keydown', this._onKey, true)
    if (this._tables) disposeGroup(this._tables)
    this._tables = null
    for (const sp of this._emotes.values()) {
      sp.removeFromParent()
      sp.material.dispose()
    }
    this._emotes.clear()
    for (const tex of this._tex) tex?.dispose()
    this._tex = []
    this._card?.remove()
    this._card = null
  }
}

function disposeGroup(g) {
  g.removeFromParent()
  const geos = new Set()
  const mats = new Set()
  g.traverse((o) => {
    if (!o.isMesh) return
    geos.add(o.geometry)
    mats.add(o.material)
  })
  geos.forEach((x) => x.dispose())
  mats.forEach((x) => x.dispose())
}
