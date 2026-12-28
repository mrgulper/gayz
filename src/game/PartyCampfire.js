// Campfire Stories (2026-12-01, six party ideas batch 6; Gaymi picked:
// "pick 1 of 3 ready-made spooky line cards each turn (safe with
// strangers, bots can play); everyone votes for the best line"). A party
// mode, servers + bots like the others. Plugs into PartyMode
// (PartyModes.js) as its `ext`.
//
// A little campsite in the sky (CF_Y): a campfire in the middle, log
// benches round it, pumpkins and a fence at the edge. The story starts
// with a ready-made opening line. Then TURNS turns, each:
//   pick  (PICK_S) - everyone gets 3 line cards and picks one,
//   vote  (VOTE_S) - every picked line shows, no names; vote for the best
//                    one (not your own),
//   show  (SHOW_S) - who wrote what and the votes; the line with the most
//                    votes goes into the story.
// VOTE_PTS a vote you got, BEST_PTS more for the line that wins the turn.
// Most points after the last turn wins. Nobody types anything, so it's
// safe with strangers: every line is a ready-made card (cf-*.js).
//
// Who runs the round deals the cards and counts the votes; a guest's pick
// is a hit `c<0-2>` and their vote a hit `y<entry>`. Never a light (the
// campfire block makes its own flames).
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const CF_Y = 215
export const TURNS = 6
export const READY_S = 5
export const PICK_S = 15
export const VOTE_S = 12
export const SHOW_S = 6
export const ROUND = READY_S + TURNS * (PICK_S + VOTE_S + SHOW_S) + 10
export const VOTE_PTS = 100
export const BEST_PTS = 50
// How many cfLine_<n> / cfOpen_<n> lines cf-*.js has.
export const LINES = 48
export const OPENERS = 8
export const HAND = 3
const MAX_ENTRIES = 12
const HALF = 8 // the campsite is a circle this wide (blocks)
const BENCH_R = 4 // the log benches
const BOT_PICK = [2, 10] // a bot picks after this long (s, guess)
const BOT_VOTE = [2, 9] // and votes after this long (s, guess)
const SUBS = ['ready', 'pick', 'vote', 'show', 'done']

export const lineText = (n) => t(`cfLine_${n + 1}`)
export const openerText = (n) => t(`cfOpen_${n + 1}`)

// How much bots like a line (the same on every screen; 0.3 .. 1).
export function taste(n) {
  const x = Math.sin((n + 1) * 12.9898) * 43758.5453
  return 0.3 + 0.7 * (x - Math.floor(x))
}

function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const okId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id)
// A card number from the sync (anything else is -1).
const card = (n) => {
  if (!/^\d{1,3}$/.test(String(n))) return -1
  const v = Number(n)
  return v < LINES ? v : -1
}

export class PartyCampfire {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.sub = 'ready'
    this.subLeft = READY_S
    this.n = 0 // turn (1..TURNS)
    this.opener = 0
    this.story = [] // the lines that won, in order
    this.deals = new Map() // id -> [3 cards]
    this.picks = new Map() // id -> card
    this.entries = [] // the authors, in the order their lines show
    this.votes = new Map() // voter -> entry
    this.gain = {} // id -> points from the last turn
    this.best = -1 // the entry that won the last turn
    this._myPick = -1 // a guest's own pick / vote, shown until the sync has it
    this._myVote = -1
    this._builtFor = ''
    this._card = null
    this._cardKey = ''
    this._sign = null
    this._signKey = ''
  }

  home(me) {
    return { x: Math.round(me.x), y: CF_Y + 1, z: Math.round(me.z) }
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

  begin(people, shuffled) {
    this.sub = 'ready'
    this.subLeft = READY_S
    this.n = 0
    this.opener = Math.floor(Math.random() * OPENERS)
    this.story = []
    this.deals.clear()
    this.picks.clear()
    this.entries = []
    this.votes.clear()
    this.gain = {}
    this.best = -1
    for (const id of shuffled || people.map((p) => p.id)) this.pm.score[id] = 0
  }

  // A seat on the benches, round the fire.
  seat(i) {
    const h = this.pm.home
    const a = (i / MAX_ENTRIES) * Math.PI * 2
    return { x: h.x + 0.5 + Math.cos(a) * (BENCH_R + 1.3), z: h.z + 0.5 + Math.sin(a) * (BENCH_R + 1.3) }
  }

  placeBot(b) {
    if (!this.pm.home) return
    const i = [...this.pm.bots.keys()].indexOf(b.id) + 1
    const at = this.seat(i)
    b.x = b.tx = at.x
    b.z = b.tz = at.z
    b.y = b.ty = CF_Y + 1
    b.vy = 0
    b.tyaw = Math.atan2(at.x - this.pm.home.x - 0.5, at.z - this.pm.home.z - 0.5)
  }

  // --- the round (whoever runs it) ---

  _deal(people) {
    const used = new Set(this.story)
    let pool = shuffle([...Array(LINES).keys()].filter((n) => !used.has(n)))
    this.deals.clear()
    for (const p of people) {
      if (pool.length < HAND) pool = shuffle([...Array(LINES).keys()].filter((n) => !used.has(n)))
      this.deals.set(p.id, pool.splice(0, HAND))
      if (p.bot) {
        p.bot.cfPick = BOT_PICK[0] + Math.random() * (BOT_PICK[1] - BOT_PICK[0])
        p.bot.cfVote = BOT_VOTE[0] + Math.random() * (BOT_VOTE[1] - BOT_VOTE[0])
      }
    }
  }

  _pickTurn(people) {
    this.n++
    this.sub = 'pick'
    this.subLeft = PICK_S
    this.picks.clear()
    this.votes.clear()
    this.entries = []
    this.gain = {}
    this.best = -1
    this._myPick = -1
    this._myVote = -1
    this._deal(people)
  }

  // Pick card k (0..2) of `id`'s hand.
  choose(id, k) {
    if (this.sub !== 'pick') return false
    const hand = this.deals.get(id)
    if (!hand || !(k >= 0 && k < hand.length)) return false
    this.picks.set(id, hand[k])
    return true
  }

  // `id` votes for entry k (never their own line).
  vote(id, k) {
    if (this.sub !== 'vote') return false
    const by = this.entries[k]
    if (!by || by === id || !this.picks.has(by)) return false
    this.votes.set(id, k)
    return true
  }

  _startVote(people) {
    // Anyone with a hand who didn't pick gets one of theirs at random.
    for (const p of people) {
      const hand = this.deals.get(p.id)
      if (hand && !this.picks.has(p.id)) this.picks.set(p.id, hand[Math.floor(Math.random() * hand.length)])
    }
    this.entries = shuffle([...this.picks.keys()]).slice(0, MAX_ENTRIES)
    this.sub = 'vote'
    this.subLeft = VOTE_S
  }

  // Votes per entry.
  tally() {
    const n = this.entries.map(() => 0)
    for (const k of this.votes.values()) if (k >= 0 && k < n.length) n[k]++
    return n
  }

  _show() {
    const pm = this.pm
    const n = this.tally()
    const top = Math.max(0, ...n)
    const tied = n.map((v, k) => (v === top ? k : -1)).filter((k) => k >= 0)
    this.best = tied.length ? tied[Math.floor(Math.random() * tied.length)] : -1
    this.gain = {}
    this.entries.forEach((id, k) => {
      const got = n[k] * VOTE_PTS + (k === this.best && top > 0 ? BEST_PTS : 0)
      this.gain[id] = got
      pm.score[id] = (pm.score[id] || 0) + got
    })
    const line = this.picks.get(this.entries[this.best])
    if (line != null) this.story.push(line)
    this.sub = 'show'
    this.subLeft = SHOW_S
  }

  run(people, dt) {
    const pm = this.pm
    if (pm.phase !== 'play') return
    this.subLeft -= dt
    if (this.sub === 'pick') {
      const spent = PICK_S - this.subLeft
      for (const p of people) {
        if (!p.bot || this.picks.has(p.id) || spent < (p.bot.cfPick ?? 99)) continue
        this._botPick(p.id)
      }
      // Everyone picked: straight on to the vote.
      const all = people.length && people.every((p) => !this.deals.has(p.id) || this.picks.has(p.id))
      if (this.subLeft <= 0 || (all && spent > 1.5)) this._startVote(people)
      return
    }
    if (this.sub === 'vote') {
      const spent = VOTE_S - this.subLeft
      for (const p of people) {
        if (!p.bot || this.votes.has(p.id) || spent < (p.bot.cfVote ?? 99)) continue
        this._botVote(p.id)
      }
      const voters = people.filter((p) => this.entries.some((id) => id !== p.id))
      const all = voters.length && voters.every((p) => this.votes.has(p.id))
      if (this.subLeft <= 0 || (all && spent > 1.5)) this._show()
      return
    }
    if (this.subLeft > 0) return
    if (this.sub === 'ready') return this._pickTurn(people)
    if (this.sub === 'show') {
      if (this.n >= TURNS) {
        this.sub = 'done'
        return pm._timeUp()
      }
      this._pickTurn(people)
    }
  }

  // A bot likes lines by `taste`, with a bit of luck.
  _botPick(id) {
    const hand = this.deals.get(id) || []
    let k = 0
    let best = -1
    hand.forEach((n, i) => {
      const w = taste(n) + Math.random() * 0.5
      if (w > best) {
        best = w
        k = i
      }
    })
    this.choose(id, k)
  }

  _botVote(id) {
    let k = -1
    let best = -1
    this.entries.forEach((by, i) => {
      if (by === id) return
      const w = taste(this.picks.get(by) ?? 0) + Math.random() * 0.6
      if (w > best) {
        best = w
        k = i
      }
    })
    if (k >= 0) this.vote(id, k)
  }

  // A guest's hit (BuildSurvival._applyRemoteHits -> PartyMode.remoteHit).
  remoteHit(h) {
    const id = String(h.id)
    const by = String(h.by || '')
    if (!by) return
    const c = /^c([0-2])$/.exec(id)
    if (c) return this.choose(by, Number(c[1]))
    const y = /^y(\d{1,2})$/.exec(id)
    if (y) this.vote(by, Number(y[1]))
  }

  // --- me (works the same alone, as the host or as a guest) ---

  get myHand() {
    return this.deals.get(this.pm.myId) || []
  }

  // My pick (card index in my hand) or -1.
  get myPickK() {
    const mine = this.picks.get(this.pm.myId)
    const k = mine != null ? this.myHand.indexOf(mine) : -1
    return k >= 0 ? k : this._myPick
  }

  get myVote() {
    const v = this.votes.get(this.pm.myId)
    return v != null ? v : this._myVote
  }

  pickMine(k) {
    const pm = this.pm
    if (pm.phase !== 'play' || this.sub !== 'pick' || !(k >= 0 && k < this.myHand.length)) return
    if (pm.runs) this.choose(pm.myId, k)
    else {
      this._myPick = k
      this.s.net?.queueHit(`c${k}`, 0)
    }
    this._cardKey = ''
    try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
  }

  voteMine(k) {
    const pm = this.pm
    if (pm.phase !== 'play' || this.sub !== 'vote') return
    const by = this.entries[k]
    if (!by || by === pm.myId) return
    if (pm.runs) this.vote(pm.myId, k)
    else {
      this._myVote = k
      this.s.net?.queueHit(`y${k}`, 0)
    }
    this._cardKey = ''
    try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
  }

  // --- bots and the rest of the ext ---

  botGoal(b) {
    if (!this.pm.home) return null
    const i = [...this.pm.bots.keys()].indexOf(b.id) + 1
    const at = this.seat(i)
    if (Math.hypot(at.x - b.x, at.z - b.z) < 0.5) {
      b.tyaw = Math.atan2(this.pm.home.x + 0.5 - b.x, this.pm.home.z + 0.5 - b.z)
      return { x: b.x, z: b.z, stay: true }
    }
    return at
  }

  speed() {
    return 1
  }

  markColor() {
    return null
  }

  shoot() {
    return false
  }

  enter() {
    // (Bots sit from seat 1 up, friends from the other end.)
    const at = this.seat((MAX_ENTRIES - (this.pm.rank() % MAX_ENTRIES)) % MAX_ENTRIES)
    const tm = this.s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(at.x, CF_Y + 1, at.z)
    tm.vel?.set(0, 0, 0)
    const h = this.pm.home
    this.s.bm._yaw = Math.atan2(at.x - h.x - 0.5, at.z - h.z - 0.5)
    this.s.bm._pitch = -0.1
  }

  events(was) {
    const pm = this.pm
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) {
      this.enter()
      this.s._message(t('cfStart', { n: TURNS }), 5)
    }
    const key = pm.phase === 'play' ? `${this.n}:${this.sub}` : ''
    if (key && key !== this._heard) {
      let sound = ''
      if (this.sub === 'pick' || this.sub === 'vote') {
        sound = 'dingdong'
        // The cursor has to be free to click a card (a click on the view
        // takes it back).
        if (!this.s.bm.touch?.enabled) try { document.exitPointerLock() } catch { /* not locked */ }
      } else if (this.sub === 'show') sound = (this.gain[pm.myId] || 0) > 0 ? 'cheer' : 'pop'
      if (sound) try { audioEngine.playSpecial?.(sound) } catch { /* no audio */ }
    }
    this._heard = key
    if (pm.phase === 'end' && was.phase === 'play') this.s._message(t('cfTheEnd'), 3)
  }

  startText() {
    return t('cfStart', { n: TURNS })
  }

  hud() {
    const pm = this.pm
    let top = ''
    let n = -1
    for (const [id, v] of Object.entries(pm.score)) {
      if (v > n) {
        n = v
        top = id
      }
    }
    let mid = this.sub === 'ready' || !this.n ? t('cfGetReady') : t('cfHudTurn', { i: this.n, n: TURNS })
    mid += ` · ${t('cfHudYou', { n: pm.score[pm.myId] || 0 })}`
    if (top && n > 0) mid += ` · ${t('cfHudTop', { name: pm._name(top), n })}`
    return mid
  }

  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < CF_Y - 1 || y > CF_Y + 4) return false
    return Math.abs(x - h.x) <= HALF + 2 && Math.abs(z - h.z) <= HALF + 2
  }

  // --- drawing ---

  draw() {
    const pm = this.pm
    if (!pm.home) return
    this._camp()
    this._drawSign()
    this._drawCard()
  }

  _camp() {
    const pm = this.pm
    const h = pm.home
    const key = `${h.x},${h.z}`
    if (this._builtFor === key) return
    this._builtFor = key
    const s = this.s
    const bm = s.bm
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
      for (let z = -HALF - 1; z <= HALF + 1; z++) {
        const d = Math.hypot(x, z)
        if (d > HALF + 0.6) continue
        const edge = d > HALF - 0.5
        put(h.x + x, CF_Y, h.z + z, d < 2 ? 'mossycobblestone' : (x * 7 + z * 3) % 5 === 0 ? 'dirt' : 'coarsedirt')
        // Log benches round the fire, with a gap at each side to walk through.
        const bench = Math.abs(d - BENCH_R) < 0.5 && Math.abs(x) > 1 && Math.abs(z) > 1
        let top = ''
        if (edge) top = (x + z) % 4 === 0 ? 'jackolantern' : 'oakfence'
        else if (bench) top = 'sprucelog'
        put(h.x + x, CF_Y + 1, h.z + z, top)
        put(h.x + x, CF_Y + 2, h.z + z, '')
      }
    }
    put(h.x, CF_Y + 1, h.z, 'campfire')
    bm._suppressUndoRecording = false
  }

  // The latest line, floating over the fire.
  _drawSign() {
    const pm = this.pm
    const B = this.s.B
    if (!this._sign) {
      const canvas = document.createElement('canvas')
      canvas.width = 1024
      canvas.height = 200
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      this._sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
      this._sign.scale.set(7 * B, 1.37 * B, 1)
      pm.arena.add(this._sign)
    }
    const sp = this._sign
    const show = pm.phase === 'play' || pm.phase === 'end'
    sp.visible = show
    if (!show) return
    sp.position.set((pm.home.x + 0.5) * B, (CF_Y + 4.6) * B, (pm.home.z + 0.5) * B)
    const text = this.story.length ? lineText(this.story[this.story.length - 1]) : openerText(this.opener)
    if (text === this._signKey) return
    this._signKey = text
    const canvas = sp.material.map.image
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = 'rgba(20, 12, 6, 0.78)'
    ctx.beginPath()
    ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, 30)
    ctx.fill()
    ctx.lineWidth = 6
    ctx.strokeStyle = '#ff9a3c'
    ctx.stroke()
    ctx.fillStyle = '#ffe9c8'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // Two lines at most, shrinking to fit.
    const words = String(text).split(/\s+/)
    let size = 56
    let rows = [text]
    while (size > 24) {
      ctx.font = `bold ${size}px sans-serif`
      rows = []
      let row = ''
      for (const w of words) {
        const next = row ? `${row} ${w}` : w
        if (ctx.measureText(next).width > canvas.width - 60 && row) {
          rows.push(row)
          row = w
        } else row = next
      }
      rows.push(row)
      if (rows.length <= 2 && rows.every((r) => ctx.measureText(r).width <= canvas.width - 60)) break
      size -= 4
    }
    const lh = size * 1.15
    rows.slice(0, 2).forEach((r, i) => ctx.fillText(r, canvas.width / 2, canvas.height / 2 + (i - (Math.min(2, rows.length) - 1) / 2) * lh))
    sp.material.map.needsUpdate = true
  }

  // The card at the top: turn and clock, the story so far, then my 3
  // cards (pick), every line (vote) or who wrote what (show).
  _drawCard() {
    const pm = this.pm
    const show = (pm.phase === 'play' && this.sub !== 'done') || (pm.phase === 'end' && this.story.length > 0)
    if (!this._card) {
      // On the page itself, not in #build-play-hud: the phone's touch
      // layer (#touch-play) sits over the HUD and would eat every tap.
      const el = document.createElement('div')
      el.id = 'cf-card'
      el.innerHTML = '<div class="cf-top"><span class="cf-num"></span><span class="cf-clock"></span></div><div class="cf-story"></div><div class="cf-cards"></div><div class="cf-hint"></div>'
      for (const ev of ['pointerdown', 'mousedown', 'click', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation())
      document.body.appendChild(el)
      this._card = el
      this._key = (e) => {
        const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
        if (!m || pm.phase !== 'play') return
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return
        const k = Number(m[1]) - 1
        if (this.sub === 'pick' && k < HAND) this.pickMine(k)
        else if (this.sub === 'vote' && k < this.entries.length) this.voteMine(k)
        else return
        e.preventDefault()
        e.stopPropagation()
      }
      window.addEventListener('keydown', this._key, true)
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) {
      this._cardKey = ''
      return
    }
    const timed = pm.phase === 'play' && (this.sub === 'pick' || this.sub === 'vote')
    el.querySelector('.cf-clock').textContent = timed ? `${Math.max(0, Math.ceil(this.subLeft))}s` : ''
    this._place(el)
    const end = pm.phase === 'end'
    const key = `${pm.phase}:${this.sub}:${this.n}:${this.story.join(',')}:${this.myHand.join(',')}:${this.myPickK}:${this.myVote}:${this.entries.join(',')}:${this.best}:${this.tally().join(',')}`
    if (key === this._cardKey) return
    this._cardKey = key
    el.querySelector('.cf-num').textContent = end ? t('cfTheEnd') : this.n ? t('cfTurnOf', { i: this.n, n: TURNS }) : t('cfGetReady')
    // The story so far (all of it at the end, else the last few lines).
    const story = el.querySelector('.cf-story')
    story.textContent = ''
    story.classList.toggle('cf-full', end)
    const lines = [openerText(this.opener), ...this.story.map(lineText)]
    for (const line of end ? lines : lines.slice(-3)) {
      const p = document.createElement('p')
      p.textContent = line
      story.appendChild(p)
    }
    const box = el.querySelector('.cf-cards')
    box.textContent = ''
    const hint = el.querySelector('.cf-hint')
    hint.className = 'cf-hint'
    hint.textContent = ''
    const button = (n, text, on, click) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = `cf-line${on ? ' on' : ''}`
      const num = document.createElement('b')
      num.textContent = String(n)
      const span = document.createElement('span')
      span.textContent = text
      b.append(num, span)
      if (click) b.addEventListener('click', click)
      else b.disabled = true
      box.appendChild(b)
      return b
    }
    if (end) return
    if (this.sub === 'pick') {
      const hand = this.myHand
      if (!hand.length) hint.textContent = t('cfNextTurn')
      else {
        const mine = this.myPickK
        hand.forEach((c, k) => button(k + 1, lineText(c), k === mine, () => this.pickMine(k)))
        hint.textContent = mine >= 0 ? t('cfPicked') : t('cfPickHint')
      }
    } else if (this.sub === 'vote') {
      const mine = this.myVote
      this.entries.forEach((by, k) => {
        const b = button(k + 1, lineText(this.picks.get(by) ?? 0), k === mine, by === pm.myId ? null : () => this.voteMine(k))
        if (by === pm.myId) {
          b.classList.add('mine')
          const tag = document.createElement('small')
          tag.textContent = t('cfYours')
          b.appendChild(tag)
        }
      })
      hint.textContent = mine >= 0 ? t('cfVoted') : t('cfVoteHint')
    } else if (this.sub === 'show') {
      const n = this.tally()
      this.entries.forEach((by, k) => {
        const b = button(k + 1, lineText(this.picks.get(by) ?? 0), k === this.best, null)
        const tag = document.createElement('small')
        tag.textContent = t('cfBy', { name: pm._name(by), n: n[k] })
        b.appendChild(tag)
        if (k === this.best) b.classList.add('best')
      })
      const got = this.gain[pm.myId] || 0
      hint.textContent = got > 0 ? t('cfGot', { n: got }) : this.entries.includes(pm.myId) ? t('cfNoVotes') : ''
      if (got > 0) hint.classList.add('good')
    } else hint.textContent = t('cfReadyHint')
  }

  // Just under the top bars (and the phone's top row of buttons).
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

  // --- the sync ---

  snap() {
    const out = (id) => this.pm._out(id)
    return {
      cs: this.sub,
      cl: +this.subLeft.toFixed(1),
      cn: this.n,
      co: this.opener,
      cy: this.story,
      cd: [...this.deals].map(([id, h]) => `${out(id)}:${h.join('.')}`).join('|'),
      cp: Object.fromEntries([...this.picks].map(([id, c]) => [out(id), c])),
      ce: this.entries.map(out).join(','),
      cv: Object.fromEntries([...this.votes].map(([id, k]) => [out(id), k])),
      cb: this.best,
      cg: Object.fromEntries(Object.entries(this.gain).map(([id, n]) => [out(id), n])),
    }
  }

  apply(d) {
    if (!d || typeof d !== 'object') return
    const was = `${this.n}:${this.sub}`
    this.sub = SUBS.includes(d.cs) ? d.cs : 'ready'
    this.subLeft = Number(d.cl) || 0
    this.n = Math.max(0, Math.min(TURNS, Math.floor(Number(d.cn) || 0)))
    this.opener = Math.max(0, Math.min(OPENERS - 1, Math.floor(Number(d.co) || 0)))
    this.story = Array.isArray(d.cy) ? d.cy.slice(0, TURNS).map(card).filter((n) => n >= 0) : []
    this.deals.clear()
    for (const part of String(d.cd || '').split('|').slice(0, 40)) {
      const [id, h] = part.split(':')
      const hand = String(h || '').split('.').map(card).filter((n) => n >= 0).slice(0, HAND)
      if (okId(id) && hand.length) this.deals.set(id, hand)
    }
    this.picks = new Map(Object.entries(d.cp || {}).filter(([id, c]) => okId(id) && card(c) >= 0).map(([id, c]) => [id, card(c)]))
    this.entries = String(d.ce || '').split(',').filter(okId).slice(0, MAX_ENTRIES)
    this.votes = new Map(Object.entries(d.cv || {}).filter(([id, k]) => okId(id) && k >= 0 && k < this.entries.length).map(([id, k]) => [id, Math.floor(k)]))
    const b = Math.floor(Number(d.cb))
    this.best = Number.isFinite(b) && b >= 0 && b < this.entries.length ? b : -1
    this.gain = {}
    for (const [id, n] of Object.entries(d.cg || {})) if (okId(id) && Number.isFinite(n)) this.gain[id] = n
    if (`${this.n}:${this.sub}` !== was) {
      this._myPick = -1
      this._myVote = -1
    }
  }

  dispose() {
    if (this._key) window.removeEventListener('keydown', this._key, true)
    this._key = null
    this._card?.remove()
    this._card = null
    if (this._sign) {
      this._sign.removeFromParent()
      this._sign.material.map?.dispose()
      this._sign.material.dispose()
      this._sign = null
    }
  }
}
