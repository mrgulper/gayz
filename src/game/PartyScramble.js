// Word Scramble (2026-12-04, fifth 2026-12-03 idea list: "party mode,
// unscramble the letters first"; "don't ask, pick sensible defaults", so
// every choice here is mine). Plugs into PartyMode (PartyModes.js) as its
// `ext`. Servers + bots.
//
// A tiled floor in the sky (WS_Y): everyone stands in a ring round a big
// floating sign that shows the mixed-up letters. Nobody walks.
// WORDS words, each picked from `wsWords` in scramble-*.js (one |-split
// list, the same count in every language; each screen shows the word in
// its own language, mixed the same way for everyone on that language).
// Each word: up to WORD_S seconds. Tap the letter tiles on the card in
// order (or just type on a keyboard; Backspace takes one back). When every
// tile is used it's checked: right = solved, wrong = "Not quite", cleared.
// First to solve gets PTS[0], second PTS[1], everyone after PTS[2]. Once
// someone solves it the rest have REST_S more seconds (or until everyone
// has it), then REVEAL_S seconds showing the word. HINT_S seconds in, the
// first letter's tile glows. Most points after the last word wins.
// Guests send `w<word number>` when they solve; the host ranks it.
// Typing the word in chat counts as a guess (and solvers can't post it).
// Real blocks for the floor; the sign is a sprite. Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'

export const WS_Y = 320
export const WORDS = 8
export const WORD_S = 30
export const REST_S = 6
export const REVEAL_S = 4
export const READY_S = 5
export const HINT_S = 15
export const PTS = [3, 2, 1]
export const ROUND = READY_S + WORDS * (WORD_S + REVEAL_S) + 10
// How many words `wsWords` has in every language.
export const WORD_COUNT = 50
export const MAX_SPOTS = 12
const RING_R = 5
const HALF = 8
const BOT_SKILL = [0.45, 1]

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// Lower case, no accents, no spaces or marks (so "jardin" = "Jardín").
export function norm(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s\-_.,!?'"¡¿।。，！？]/g, '')
}

// A word's letters as you'd see them (Hindi letters keep their vowel
// signs; Chinese is one character a tile).
export function letters(word) {
  const w = String(word || '')
  try {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(w)].map((x) => x.segment).filter((c) => c.trim())
  } catch { /* old browser */ }
  return Array.from(w).filter((c) => c.trim())
}

// Word i in the current language.
export function wordAt(i) {
  const list = String(t('wsWords')).split('|').map((w) => w.trim()).filter(Boolean)
  return list[clamp(Math.floor(i) || 0, 0, list.length - 1)] || '?'
}

// A small seeded random (the same mix on every screen).
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

// The letters of `word` mixed up by `seed` - never the word itself (unless
// every letter is the same).
export function scramble(word, seed) {
  const ls = letters(word)
  const r = rng(seed)
  const a = ls.map((_, i) => i)
  for (let k = 0; k < 6; k++) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    if (a.map((i) => ls[i]).join('') !== ls.join('')) break
  }
  if (a.map((i) => ls[i]).join('') === ls.join('') && a.length > 1) a.push(a.shift())
  return a.map((i) => ls[i])
}

// Points for the n-th solver (0 = first).
export function pointsFor(rank) {
  return PTS[Math.min(PTS.length - 1, Math.max(0, rank))]
}

function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export class PartyScramble {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.sub = 'ready' // ready | word | reveal | done
    this.subLeft = READY_S
    this.n = 0 // word number (1..WORDS)
    this.picks = [] // word indexes for this round
    this.order = [] // ids round the ring
    this.solved = {} // id -> points this word (in solve order)
    this.rest = -1 // seconds left once someone solved it (-1 = nobody yet)
    this.seed = 1
    this.tiles = [] // my mixed letters
    this.picked = [] // tile indexes I've used, in order
    this._mix = 0
    this._iGot = false
    this._tileKey = ''
    this._tip = ''
    this._tipUntil = 0
    this._card = null
    this._cardKey = ''
    this._sign = null
    this._signKey = ''
    this._builtFor = ''
    // Typing: a letter key that matches an unused tile picks it,
    // Backspace takes one back. Only those keys are kept from the game.
    this._onKey = (e) => {
      if (!this.canSolve() || e.ctrlKey || e.metaKey || e.altKey) return
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return
      if (e.code === 'Backspace' && this.picked.length) {
        e.preventDefault()
        e.stopPropagation()
        this.back()
        return
      }
      if (typeof e.key !== 'string' || e.key.length !== 1) return
      const want = norm(e.key)
      if (!want) return
      const i = this.tiles.findIndex((c, k) => !this.picked.includes(k) && norm(c) === want)
      if (i < 0) return
      e.preventDefault()
      e.stopPropagation()
      this.pick(i)
    }
    window.addEventListener('keydown', this._onKey, true)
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

  playing() {
    return this.pm.phase === 'play'
  }

  home(me) {
    return { x: Math.round(me.x), y: WS_Y + 1, z: Math.round(me.z) }
  }

  // Spot i on the ring (blocks).
  spot(i) {
    const h = this.pm.home
    const n = Math.max(1, Math.min(MAX_SPOTS, this.order.length))
    const a = (Math.max(0, i) / n) * Math.PI * 2
    return { x: h.x + 0.5 + Math.sin(a) * RING_R, z: h.z + 0.5 + Math.cos(a) * RING_R }
  }

  spotOf(id) {
    return this.order.indexOf(id)
  }

  speed() {
    return this.playing() ? 0 : 1
  }

  get word() {
    return this.n ? wordAt(this.picks[this.n - 1] ?? 0) : ''
  }

  begin(people, shuffled) {
    this.order = (shuffled || people.map((p) => p.id)).slice(0, MAX_SPOTS)
    this.sub = 'ready'
    this.subLeft = READY_S
    this.n = 0
    this.picks = shuffle([...Array(WORD_COUNT).keys()]).slice(0, WORDS)
    this.seed = 1 + Math.floor(Math.random() * 1e6)
    this.solved = {}
    this.rest = -1
    for (const id of this.order) this.pm.score[id] = 0
    this._newWord()
  }

  placeBot(b) {
    if (b.skill == null) b.skill = BOT_SKILL[0] + Math.random() * (BOT_SKILL[1] - BOT_SKILL[0])
    this.moveBot(b)
  }

  // Bots stand at their spot, facing the sign.
  moveBot(b) {
    const i = this.spotOf(b.id)
    if (i < 0 || !this.pm.home) return false
    const p = this.spot(i)
    b.x = b.tx = p.x
    b.z = b.tz = p.z
    b.y = b.ty = WS_Y + 1
    b.vy = 0
    return true
  }

  botGoal(b) {
    return { x: b.x, z: b.z, stay: true }
  }

  // --- the round (where it runs) ---

  _next(people) {
    this.n++
    this.sub = 'word'
    this.subLeft = WORD_S
    this.solved = {}
    this.rest = -1
    // Each bot's solve time this word (longer words take longer; slow
    // ones may run out of time).
    const len = letters(this.word).length
    for (const p of people) {
      if (!p.bot) continue
      const sk = p.bot.skill ?? 0.7
      p.bot.wsAt = ((3 + len * 1.6) * (0.6 + Math.random() * 1.4)) / sk
    }
  }

  // Someone solved the word (host).
  _solve(id) {
    if (this.sub !== 'word' || id in this.solved || this.spotOf(id) < 0) return 0
    const pts = pointsFor(Object.keys(this.solved).length)
    this.solved[id] = pts
    this.pm.score[id] = (this.pm.score[id] || 0) + pts
    if (this.rest < 0) this.rest = REST_S
    return pts
  }

  run(people, dt = 0) {
    const pm = this.pm
    for (const p of people) if (this.spotOf(p.id) < 0 && this.order.length < MAX_SPOTS) this.order.push(p.id) // a late joiner
    if (!this.playing()) return
    this.subLeft -= dt
    if (this.sub === 'ready') {
      if (this.subLeft <= 0) this._next(people)
      return
    }
    if (this.sub === 'word') {
      const used = WORD_S - this.subLeft
      for (const p of people) if (p.bot && p.bot.wsAt != null && used >= p.bot.wsAt) this._solve(p.id)
      if (this.rest >= 0) this.rest = Math.max(0, this.rest - dt)
      const all = this.order.length > 0 && this.order.every((id) => id in this.solved)
      if (this.subLeft <= 0 || all || this.rest === 0) {
        this.sub = 'reveal'
        this.subLeft = REVEAL_S
      }
      return
    }
    if (this.sub === 'reveal' && this.subLeft <= 0) {
      if (this.n >= WORDS) {
        this.sub = 'done'
        return pm._timeUp()
      }
      this._next(people)
    }
  }

  // A guest solved word n (`w<n>`).
  remoteHit(h) {
    const by = String(h.by || '')
    const m = /^w(\d{1,2})$/.exec(String(h.id))
    if (!by || !m || !this.playing() || Number(m[1]) !== this.n) return
    this._solve(by)
  }

  // --- my solving ---

  canSolve() {
    const s = this.s
    return this.playing() && this.sub === 'word' && !s.spectating && !s.dead && !this.iGot && this.spotOf(this.pm.myId) >= 0
  }

  get iGot() {
    return this._iGot || this.pm.myId in this.solved
  }

  // My letters for this word (mixed the same way on every screen that
  // has my language; Mix re-mixes just mine).
  _newWord() {
    this._iGot = false
    this.picked = []
    this._mix = 0
    this.tiles = this.n ? scramble(this.word, this.seed * 31 + this.n * 977 + (this.picks[this.n - 1] || 0)) : []
    this._tileKey = `${this.n}:${this.picks[this.n - 1]}:${this.word}`
  }

  pick(i) {
    if (!this.canSolve() || i < 0 || i >= this.tiles.length || this.picked.includes(i)) return ''
    this.picked.push(i)
    this._cardKey = ''
    this._sfx('pop')
    if (this.picked.length < this.tiles.length) return 'more'
    return this.check()
  }

  back() {
    if (!this.picked.length) return
    this.picked.pop()
    this._cardKey = ''
  }

  mix() {
    if (!this.canSolve()) return
    this._mix++
    this.tiles = scramble(this.word, this.seed * 31 + this.n * 977 + this._mix * 7919)
    this.picked = []
    this._cardKey = ''
  }

  // What I've spelled so far.
  spelled() {
    return this.picked.map((i) => this.tiles[i]).join('')
  }

  // Every tile used: right or not?
  check() {
    return this.guess(this.spelled(), true)
  }

  // A guess (tiles, or chat). 'right' | 'wrong' | ''.
  guess(text, fromTiles = false) {
    if (!this.canSolve()) return ''
    if (norm(text) && norm(text) === norm(this.word)) {
      const pm = this.pm
      this._iGot = true
      let pts
      if (pm.runs) pts = this._solve(pm.myId)
      else {
        pts = pointsFor(Object.keys(this.solved).length)
        this.s.net?.queueHit(`w${this.n}`, 0)
      }
      this.picked = this.tiles.map((_, i) => i)
      this._say(t('wsGotIt', { n: pts }), 3)
      this.s._message(t('wsGotIt', { n: pts }), 2.5)
      this._sfx('chime')
      this._cardKey = ''
      return 'right'
    }
    if (fromTiles) {
      this.picked = []
      this._say(t('wsNotQuite'), 1.4)
      this._sfx('thud')
      this._shake = performance.now()
      this._cardKey = ''
    }
    return 'wrong'
  }

  // ChatUI asks before sending: true = it was a guess (or would give the
  // word away), so it isn't sent.
  chatGuess(text) {
    if (!this.playing() || this.sub !== 'word' || !this.n) return false
    const said = norm(text)
    if (!said) return false
    if (this.iGot || this.spotOf(this.pm.myId) < 0) {
      if (!said.includes(norm(this.word))) return false
      this.s._message(t('wsNoTelling'), 3)
      return true
    }
    if (said !== norm(this.word)) return false
    this.guess(text)
    return true
  }

  _say(text, sec) {
    this._tip = text
    this._tipUntil = performance.now() + sec * 1000
  }

  _sfx(name) {
    try { audioEngine.playSpecial?.(name) } catch { /* no audio */ }
  }

  shoot() {
    return { block: true }
  }

  _tp(x, y, z) {
    const s = this.s
    const tm = s.bm.tryMode
    if (!tm?.pos) return
    tm.pos.set(x, y, z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(x * this.B, (y + 1.62) * this.B, z * this.B)
  }

  // My spot on the ring, facing the sign.
  enter() {
    const h = this.pm.home
    let i = this.spotOf(this.pm.myId)
    if (i < 0) i = 0
    const p = this.spot(i)
    this._tp(p.x, WS_Y + 1, p.z)
    this.s.bm._yaw = Math.atan2(-(h.x + 0.5 - p.x), -(h.z + 0.5 - p.z))
    this.s.bm._pitch = 0.12
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    if (this.playing() && (was.phase !== 'play' || was.round !== pm.round)) {
      this.enter()
      s._message(t('wsStart', { n: WORDS }), READY_S - 0.5)
    }
    if (!this.playing()) {
      if (pm.phase === 'end' && was.phase === 'play' && this.spotOf(pm.myId) >= 0) s._message(t('wsDone', { n: pm.score[pm.myId] || 0 }), 3)
      return
    }
    // A new word (here or from the host's sync): my tiles.
    const key = `${this.n}:${this.picks[this.n - 1]}:${this.word}`
    if (this.n && key !== this._tileKey) this._newWord()
    const heard = `${this.n}:${this.sub}`
    if (heard !== this._heard) {
      if (this.sub === 'word') this._sfx('dingdong')
      else if (this.sub === 'reveal' && !this.iGot && this.spotOf(pm.myId) >= 0) this._say(t('wsItWas', { word: this.word }), REVEAL_S)
      this._heard = heard
    }
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
    // Stay at my spot.
    const tm = s.bm.tryMode
    const i = this.spotOf(pm.myId)
    if (i >= 0 && tm?.pos && !s.spectating) {
      const p = this.spot(i)
      if (Math.hypot(tm.pos.x - p.x, tm.pos.z - p.z) > 0.8 || tm.pos.y < WS_Y - 2) this._tp(p.x, WS_Y + 1, p.z)
    }
  }

  draw() {
    const pm = this.pm
    if (!pm.home) return
    const key = `${pm.home.x},${pm.home.z}`
    if (this._builtFor !== key) {
      this._builtFor = key
      this._blocks()
    }
    // A guest's clocks run on between syncs.
    if (!pm.runs && this.playing()) this.subLeft -= pm._dt || 0.016
    this._drawSign()
    this._drawCard()
  }

  // Real blocks: a letter-tile floor (cream squares, brown lines) with a
  // fence round it.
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
      for (let z = -HALF - 1; z <= HALF + 1; z++) {
        const edge = Math.abs(x) === HALF + 1 || Math.abs(z) === HALF + 1
        const line = (x + 100) % 3 === 0 || (z + 100) % 3 === 0
        put(h.x + x, WS_Y, h.z + z, edge ? 'oakplanks' : line ? 'oakplanks' : 'whitewool')
        if (edge) put(h.x + x, WS_Y + 1, h.z + z, 'oakfence')
      }
    }
    bm._suppressUndoRecording = false
  }

  // The big sign in the middle: the mixed-up letters on cream tiles (the
  // word itself, green, while it's shown).
  _drawSign() {
    const pm = this.pm
    const B = this.B
    if (!this._sign) {
      const canvas = document.createElement('canvas')
      canvas.width = 1024
      canvas.height = 256
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      this._sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
      this._sign.scale.set(8 * B, 2 * B, 1)
      pm.arena.add(this._sign)
    }
    const sp = this._sign
    const show = this.playing() && (this.sub === 'word' || this.sub === 'reveal') && this.n > 0
    sp.visible = show
    if (!show) return
    sp.position.set((pm.home.x + 0.5) * B, (WS_Y + 4.2) * B, (pm.home.z + 0.5) * B)
    const reveal = this.sub === 'reveal'
    const shown = reveal ? letters(this.word) : scramble(this.word, this.seed * 31 + this.n * 977 + (this.picks[this.n - 1] || 0))
    const key = `${reveal}:${shown.join('')}`
    if (key === this._signKey) return
    this._signKey = key
    const canvas = sp.material.map.image
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const n = shown.length
    const size = Math.min(170, (canvas.width - 20) / n - 10)
    const x0 = (canvas.width - n * (size + 10) + 10) / 2
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    shown.forEach((c, i) => {
      const x = x0 + i * (size + 10)
      const y = (canvas.height - size) / 2
      ctx.fillStyle = reveal ? '#4fb85a' : '#f3e2b8'
      ctx.beginPath()
      ctx.roundRect(x, y, size, size, size * 0.16)
      ctx.fill()
      ctx.lineWidth = 6
      ctx.strokeStyle = reveal ? '#2b7a35' : '#9a6b35'
      ctx.stroke()
      ctx.fillStyle = reveal ? '#fff' : '#3b2a14'
      ctx.font = `bold ${Math.round(size * 0.62)}px sans-serif`
      ctx.fillText(c.toUpperCase(), x + size / 2, y + size / 2 + 4)
    })
    sp.material.map.needsUpdate = true
  }

  // The card: word number + clock, what I've spelled, my tiles, Back and
  // Mix, and who has solved it. On the page itself (over the phone's
  // touch layer), like Draw & Guess's card.
  _drawCard() {
    const pm = this.pm
    const show = this.playing() && (this.sub === 'word' || this.sub === 'reveal') && this.n > 0
    if (!this._card) {
      const el = document.createElement('div')
      el.id = 'ws-card'
      el.innerHTML = '<div class="ws-top"><span class="ws-num"></span><span class="ws-clock"></span></div><div class="ws-answer"></div><div class="ws-tiles"></div><div class="ws-tools"><button type="button" class="ws-back"></button><button type="button" class="ws-mix"></button></div><div class="ws-feed"></div><div class="ws-tip"></div>'
      for (const ev of ['pointerdown', 'mousedown', 'click', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation())
      el.querySelector('.ws-tiles').addEventListener('click', (e) => {
        const b = e.target.closest?.('.ws-tile')
        if (b) this.pick(Number(b.dataset.i))
      })
      el.querySelector('.ws-back').addEventListener('click', () => this.back())
      el.querySelector('.ws-mix').addEventListener('click', () => this.mix())
      document.body.appendChild(el)
      this._card = el
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) {
      this._cardKey = ''
      return
    }
    const clock = this.sub === 'word' ? Math.max(0, Math.ceil(this.rest >= 0 ? Math.min(this.rest, this.subLeft) : this.subLeft)) : 0
    el.querySelector('.ws-clock').textContent = this.sub === 'word' ? `${clock}s` : ''
    el.classList.toggle('ws-shake', performance.now() - (this._shake || 0) < 400)
    const hint = this.sub === 'word' && WORD_S - this.subLeft >= HINT_S && !this.iGot
    const tipOn = performance.now() < this._tipUntil
    const solvedKey = Object.entries(this.solved).map(([id, n]) => `${id}${n}`).join()
    const key = `${this.sub}:${this.n}:${this.tiles.join('')}:${this.picked.join()}:${this.iGot}:${hint}:${tipOn}:${solvedKey}`
    this._place(el)
    if (key === this._cardKey) return
    this._cardKey = key
    const reveal = this.sub === 'reveal'
    const mine = this.spotOf(pm.myId) >= 0
    el.querySelector('.ws-num').textContent = t('wsWordOf', { i: this.n, n: WORDS })
    // What I've spelled: a box per letter.
    const ans = el.querySelector('.ws-answer')
    ans.textContent = ''
    const full = letters(this.word)
    const got = reveal || this.iGot
    for (let k = 0; k < full.length; k++) {
      const c = document.createElement('span')
      c.className = `ws-slot${got ? ' ws-right' : ''}`
      c.textContent = got ? full[k].toUpperCase() : this.picked[k] != null ? this.tiles[this.picked[k]].toUpperCase() : ''
      ans.appendChild(c)
    }
    // The tiles (used ones greyed; the first letter glows after HINT_S).
    const box = el.querySelector('.ws-tiles')
    box.textContent = ''
    const first = norm(full[0] || '')
    let glowed = false
    this.tiles.forEach((c, i) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ws-tile'
      b.dataset.i = String(i)
      b.textContent = c.toUpperCase()
      const used = this.picked.includes(i)
      b.disabled = used || !this.canSolve()
      if (used) b.classList.add('ws-used')
      if (hint && !glowed && !this.picked.length && norm(c) === first) {
        b.classList.add('ws-hint')
        glowed = true
      }
      box.appendChild(b)
    })
    box.style.visibility = got || !mine ? 'hidden' : ''
    const tools = el.querySelector('.ws-tools')
    tools.style.visibility = this.canSolve() ? '' : 'hidden'
    el.querySelector('.ws-back').textContent = `⌫ ${t('wsBack')}`
    el.querySelector('.ws-mix').textContent = t('wsMix')
    // Who has it, in order.
    const feed = el.querySelector('.ws-feed')
    const list = Object.entries(this.solved).sort((a, b) => b[1] - a[1])
    feed.textContent = list.length ? list.map(([id, n]) => t('wsSolved', { name: pm._name(id), n })).join(' · ') : ''
    let tip
    if (!mine) tip = t('wsWatch')
    else if (tipOn) tip = this._tip
    else if (reveal) tip = this.iGot ? t('wsNice') : t('wsItWas', { word: this.word })
    else if (this.iGot) tip = t('wsWait')
    else if (hint) tip = t('wsHint')
    else tip = t('wsTip')
    el.querySelector('.ws-tip').textContent = tip
  }

  // Just under the top bars (and the corner map / phone buttons when they
  // meet it). Checked twice a second.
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

  startText() {
    return t('wsStart', { n: WORDS })
  }

  hud() {
    const pm = this.pm
    let best = ''
    let top = 0
    for (const id of this.order) {
      const n = pm.score[id] || 0
      if (n > top) {
        top = n
        best = id
      }
    }
    let mid = this.sub === 'ready' || !this.n ? t('wsGetReady') : t('wsWordOf', { i: this.n, n: WORDS })
    mid += ` · ${t('wsHud', { n: pm.score[pm.myId] || 0 })}`
    if (best) mid += ` · ${t('wsLeader', { name: pm._name(best), n: top })}`
    return mid
  }

  // No real building or digging on the floor.
  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < WS_Y - 2 || y > WS_Y + 8) return false
    return Math.abs(x - h.x) <= HALF + 3 && Math.abs(z - h.z) <= HALF + 3
  }

  snap() {
    const out = (id) => this.pm._out(id)
    return {
      wo: this.order.map(out).join(','),
      ws: this.sub,
      wn: this.n,
      wp: this.picks,
      wd: this.seed,
      wl: +this.subLeft.toFixed(1),
      wr: +this.rest.toFixed(1),
      wv: Object.fromEntries(Object.entries(this.solved).map(([id, n]) => [out(id), n])),
    }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id)
    if (typeof d.wo === 'string') this.order = (d.wo ? d.wo.split(',') : []).filter(ok).slice(0, MAX_SPOTS)
    this.sub = ['ready', 'word', 'reveal', 'done'].includes(d.ws) ? d.ws : 'ready'
    this.n = clamp(Math.floor(Number(d.wn) || 0), 0, WORDS)
    if (Array.isArray(d.wp)) this.picks = d.wp.slice(0, WORDS).map((i) => clamp(Math.floor(Number(i) || 0), 0, WORD_COUNT - 1))
    this.seed = clamp(Math.floor(Number(d.wd) || 1), 1, 1e7)
    this.subLeft = clamp(Number(d.wl) || 0, -5, ROUND)
    this.rest = Number.isFinite(Number(d.wr)) ? clamp(Number(d.wr), -1, REST_S) : -1
    this.solved = {}
    for (const [id, n] of Object.entries(d.wv || {})) if (ok(id) && Number.isFinite(n)) this.solved[id] = clamp(n, 0, PTS[0])
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey, true)
    if (this._sign) {
      this._sign.removeFromParent()
      this._sign.material.map?.dispose()
      this._sign.material.dispose()
      this._sign = null
    }
    this._card?.remove()
    this._card = null
  }
}
