// Draw & Guess (2026-11-30, from the 2026-11-30 new-ideas list; Gaymi
// picked: draw on a flat pad AND/OR paint right on the big board in 3D,
// bots draw ready-made doodles, everyday + Tazbot.io words, points only - no
// coins). A party mode, servers + bots. Plugs into PartyMode
// (PartyModes.js) as its `ext`.
//
// A floor in the sky (DG_Y) facing a giant board (W x H cells, see
// DrawDoodles.js). Everyone takes a turn as the drawer (at most
// MAX_TURNS): pick 1 of 3 words (PICK_S), then DRAW_S seconds to draw it.
// The others type guesses in the card's box or in chat (ChatUI sends
// chat here first: `chatGuess`, so a guess never goes out as a message).
// Right = up to RIGHT_PTS (fewer for each one who got it first), the
// drawer gets DRAWER_PTS for each. Two letters show as hints at half and
// three-quarter time. Everyone guessed (or time's up) = the word shows,
// then the next drawer. Most points wins. Just for fun: no coins.
//
// Drawing: the pad (a canvas on screen, mouse or finger) or "Paint on
// board" (aim at the board, hold fire). Both paint the same board, which
// shows on the big board (a canvas texture) for everyone. Bots draw their
// word's doodle stroke by stroke and guess once enough is drawn.
//
// Online: the host's sync carries the board (`db`, one character per
// cell), the turn, the word number and who got it. A guest drawer's ink
// travels as hits 'd<first cell>_<run length>' (dmg = colour), 'dc'
// (clear) and 'w<choice>' (their word); a guest's right guess as
// 'g<word>'. Guests check their own guesses (in their own language - the
// word is a number). Real blocks for the floor (BuildSurvival
// `_placed`). Never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { W, H, CELLS, COLORS, WORDS, lineCells, brush, doodlePaints } from './DrawDoodles.js'

export const DG_Y = 225
export const READY_S = 5
export const PICK_S = 10
export const DRAW_S = 60
export const REVEAL_S = 5
export const MAX_TURNS = 8
export const ROUND = READY_S + MAX_TURNS * (PICK_S + DRAW_S + REVEAL_S) + 10
export const RIGHT_PTS = 100
export const RANK_DROP = 15
export const MIN_PTS = 40
export const DRAWER_PTS = 25
// Bots only get it once this many cells have ink, and then BOT_RIGHT of
// the time per try.
export const BOT_INK = 20
export const BOT_RIGHT = 0.7
const HALF = 11
// The board: BOARD_W x BOARD_H blocks, its face at z = home - BOARD_Z,
// its bottom BOARD_UP over the floor. 2 cells per block.
const BOARD_W = W / 2
const BOARD_H = H / 2
const BOARD_Z = 9
const BOARD_UP = 2
const FEED_MAX = 4
// A guest drawer's ink goes out this often, at most this many runs.
const FLUSH_S = 0.2
const FLUSH_MAX = 30

const pick = (list) => list[Math.floor(Math.random() * list.length)]
function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Guesses and words compared without case, accents, spaces or dots.
export function norm(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s\-_.,!?'"¡¿।。，！？]/g, '')
}

// A word's spellings in the current language (the first one is shown).
export function wordForms(n) {
  return String(t(`dgW_${n + 1}`) || '').split('|').filter(Boolean)
}

export function wordName(n) {
  return wordForms(n)[0] || ''
}

function oneOff(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false
  const x = Array.from(a)
  const y = Array.from(b)
  let i = 0
  while (i < x.length && i < y.length && x[i] === y[i]) i++
  const rest = (p, q) => p.slice(q).join('')
  if (x.length === y.length) return rest(x, i + 1) === rest(y, i + 1)
  return x.length > y.length ? rest(x, i + 1) === rest(y, i) : rest(x, i) === rest(y, i + 1)
}

export function isRight(text, n) {
  const g = norm(text)
  return !!g && wordForms(n).some((w) => norm(w) === g)
}

export function isClose(text, n) {
  const g = norm(text)
  return Array.from(g).length >= 3 && wordForms(n).some((w) => Array.from(norm(w)).length >= 4 && oneOff(norm(w), g))
}

// Which letters the hints show, in order (the same on every screen).
function hintOrder(n, chars) {
  const spots = chars.map((c, k) => (c.trim() ? k : -1)).filter((k) => k >= 0)
  let seed = (n + 1) * 2654435761
  for (let i = spots.length - 1; i > 0; i--) {
    seed = (seed * 1103515245 + 12345) >>> 0
    const j = seed % (i + 1)
    ;[spots[i], spots[j]] = [spots[j], spots[i]]
  }
  return spots
}

// The word as blanks: "_ _ a _", with `hints` letters shown (never more
// than all but two).
export function blanks(n, hints) {
  const chars = Array.from(wordName(n))
  const letters = chars.filter((c) => c.trim()).length
  const show = new Set(hintOrder(n, chars).slice(0, Math.max(0, Math.min(hints, letters - 2))))
  return chars.map((c, k) => (!c.trim() ? ' ' : show.has(k) ? c : '_')).join(' ')
}

export class PartyDraw {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    this.noCoins = true
    this.sub = 'ready' // ready | pick | draw | reveal | done
    this.subLeft = READY_S
    this.order = []
    this.i = -1
    this.choices = []
    this.word = -1
    this.used = new Set()
    this.hints = 0
    this.got = {} // id -> points, this turn
    this.board = new Uint8Array(CELLS)
    this.ink = 0 // cells with ink
    this.ver = 0 // bumps on every change (the big board redraws)
    this.feed = []
    this.color = 1
    this.thick = false
    this.mode = 'pad' // pad | board
    this._iGot = false
    this._pending = new Map() // guest drawer: cell -> colour, not sent yet
    this._flushIn = 0
    this._botInk = null
    this._botInkAt = 0
    this._last = null // pad pen's last cell
    this._last3d = null
    this._builtFor = ''
    this._plane = null
    this._drawnVer = -1
    this._card = null
    this._cardKey = ''
    this._pad = null
    this._padKey = ''
    this._heard = ''
    this._seenGot = new Set()
  }

  get drawer() {
    return ['pick', 'draw', 'reveal'].includes(this.sub) ? this.order[this.i] || '' : ''
  }

  // The word this turn, in my language ('' before it's picked).
  wordText() {
    return this.word >= 0 ? wordName(this.word) : ''
  }

  get iDraw() {
    return !!this.drawer && this.drawer === this.pm.myId
  }

  home(me) {
    return { x: Math.round(me.x), y: DG_Y + 1, z: Math.round(me.z) }
  }

  begin(people, shuffled) {
    this.sub = 'ready'
    this.subLeft = READY_S
    this.order = []
    this.i = -1
    this.choices = []
    this.word = -1
    this.used.clear()
    this.hints = 0
    this.got = {}
    this.feed = []
    this._iGot = false
    this._pending.clear()
    this._seenGot.clear()
    this._clearBoard()
    for (const id of shuffled) this.pm.score[id] = 0
  }

  // --- the board ---

  _clearBoard() {
    this.board.fill(0)
    this.ink = 0
    this.ver++
  }

  _set(i, c) {
    if (i < 0 || i >= CELLS || this.board[i] === c) return false
    if (!this.board[i] && c) this.ink++
    else if (this.board[i] && !c) this.ink--
    this.board[i] = c
    this.ver++
    return true
  }

  boardText() {
    return Array.from(this.board, (c) => String(c)).join('')
  }

  _readBoard(s) {
    if (typeof s !== 'string' || s.length !== CELLS || !/^[0-9]+$/.test(s)) return
    let ink = 0
    let changed = false
    for (let i = 0; i < CELLS; i++) {
      const c = s.charCodeAt(i) - 48
      if (this.board[i] !== c) changed = true
      this.board[i] = c
      if (c) ink++
    }
    this.ink = ink
    if (changed) this.ver++
  }

  // My pen: a line from the last spot to this one (cells), with the brush.
  _ink(x, y) {
    if (!this.iDraw || this.sub !== 'draw' || this.pm.phase !== 'play') return
    const from = this._last || [x, y]
    for (const [cx, cy] of lineCells(from[0], from[1], x, y)) {
      for (const i of brush(cx, cy, this.thick)) {
        if (!this._set(i, this.color)) continue
        if (!this.pm.runs) this._pending.set(i, this.color)
      }
    }
    this._last = [x, y]
  }

  clear() {
    if (!this.iDraw || this.sub !== 'draw' || this.pm.phase !== 'play') return false
    this._clearBoard()
    this._pending.clear()
    if (!this.pm.runs) this.s.net?.queueHit('dc', 0)
    return true
  }

  // A guest drawer's ink: runs of one colour along a row.
  _flush(dt) {
    if (this.pm.runs || !this._pending.size) return
    this._flushIn -= dt
    if (this._flushIn > 0) return
    this._flushIn = FLUSH_S
    const cells = [...this._pending.keys()].sort((a, b) => a - b)
    let sent = 0
    let k = 0
    while (k < cells.length && sent < FLUSH_MAX) {
      const start = cells[k]
      const c = this._pending.get(start)
      let len = 1
      while (k + len < cells.length && len < 40 && cells[k + len] === start + len && this._pending.get(cells[k + len]) === c && Math.floor((start + len) / W) === Math.floor(start / W)) len++
      for (let j = 0; j < len; j++) this._pending.delete(start + j)
      this.s.net?.queueHit(`d${start}_${len}`, c)
      k += len
      sent++
    }
  }

  // --- the round (whoever runs it) ---

  _guessers(people) {
    return people.filter((p) => p.id !== this.drawer)
  }

  _nextTurn(people) {
    const here = new Set(people.map((p) => p.id))
    do this.i++
    while (this.i < this.order.length && !here.has(this.order[this.i]))
    this.got = {}
    this.hints = 0
    this.word = -1
    this._botInk = null
    this._clearBoard()
    if (this.i >= this.order.length) {
      this.sub = 'done'
      return this.pm._timeUp()
    }
    this.sub = 'pick'
    this.subLeft = PICK_S
    let pool = [...Array(WORDS).keys()].filter((n) => !this.used.has(n))
    if (pool.length < 3) pool = [...Array(WORDS).keys()]
    this.choices = shuffle(pool).slice(0, 3)
    const d = people.find((p) => p.id === this.drawer)
    if (d?.bot) d.bot.dgPickAt = 1 + Math.random() * 2
  }

  // The drawer's pick (0-2) - by me, a bot, a guest's hit, or time's up.
  choose(k, people = this.pm._people()) {
    if (this.sub !== 'pick') return false
    const n = this.choices[Math.max(0, Math.min(2, Math.floor(Number(k) || 0)))]
    if (n == null) return false
    if (!this.pm.runs) {
      if (!this.iDraw) return false
      this.s.net?.queueHit(`w${this.choices.indexOf(n)}`, 0)
      this.word = n
      return true
    }
    this.word = n
    this.used.add(n)
    this.sub = 'draw'
    this.subLeft = DRAW_S
    this.hints = 0
    for (const p of this._guessers(people)) if (p.bot) p.bot.dgAt = 6 + Math.random() * 30
    const d = people.find((p) => p.id === this.drawer)
    if (d?.bot) {
      this._botInk = doodlePaints(n)
      this._botInkAt = 0
    }
    return true
  }

  // Someone got it: points by how many beat them, the drawer gets some.
  _right(id) {
    const pm = this.pm
    if (this.sub !== 'draw' || !id || id === this.drawer || id in this.got) return false
    const pts = Math.max(MIN_PTS, RIGHT_PTS - RANK_DROP * Object.keys(this.got).length)
    this.got[id] = pts
    pm.score[id] = (pm.score[id] || 0) + pts
    if (this.drawer) pm.score[this.drawer] = (pm.score[this.drawer] || 0) + DRAWER_PTS
    return true
  }

  _reveal() {
    this.sub = 'reveal'
    this.subLeft = REVEAL_S
  }

  run(people, dt) {
    const pm = this.pm
    if (pm.phase !== 'play') return
    this.subLeft -= dt
    if (this.sub === 'ready') {
      if (this.subLeft <= 0) {
        this.order = shuffle(people.map((p) => p.id)).slice(0, MAX_TURNS)
        this.i = -1
        this._nextTurn(people)
      }
      return
    }
    if (this.sub === 'pick') {
      const d = people.find((p) => p.id === this.drawer)
      if (!d) return this._nextTurn(people)
      if (d.bot && PICK_S - this.subLeft >= (d.bot.dgPickAt || 1)) return this.choose(Math.floor(Math.random() * 3), people)
      if (this.subLeft <= 0) this.choose(Math.floor(Math.random() * 3), people)
      return
    }
    if (this.sub === 'draw') {
      const gone = DRAW_S - this.subLeft
      if (!people.some((p) => p.id === this.drawer)) return this._reveal()
      // A bot drawer's pen: the whole doodle over the first part of the time.
      if (this._botInk) {
        const want = Math.min(this._botInk.length, Math.ceil((this._botInk.length * gone) / (DRAW_S * 0.5)))
        while (this._botInkAt < want) {
          const [i, c] = this._botInk[this._botInkAt++]
          this._set(i, c)
        }
      }
      this.hints = gone >= DRAW_S * 0.75 ? 2 : gone >= DRAW_S * 0.5 ? 1 : 0
      for (const p of this._guessers(people)) {
        if (!p.bot || p.id in this.got || gone < (p.bot.dgAt || 0)) continue
        if (this.ink >= BOT_INK && Math.random() < BOT_RIGHT + this.hints * 0.1) {
          this._right(p.id)
          continue
        }
        p.bot.dgAt = gone + 4 + Math.random() * 7
        // A wrong guess for the feed (only seen where it runs).
        if (Math.random() < 0.6) this._say(t('dgBotSaid', { name: pm._name(p.id), text: wordName(pick([...Array(WORDS).keys()].filter((n) => n !== this.word))) }))
      }
      const left = this._guessers(people)
      if ((left.length && left.every((p) => p.id in this.got)) || this.subLeft <= 0) this._reveal()
      return
    }
    if (this.sub === 'reveal' && this.subLeft <= 0) this._nextTurn(people)
  }

  // A guest's hit (BuildSurvival._applyRemoteHits -> PartyMode.remoteHit).
  remoteHit(h) {
    const id = String(h.id)
    const by = String(h.by || '')
    if (!by) return
    if (by === this.drawer) {
      if (id === 'dc' && this.sub === 'draw') return this._clearBoard()
      const m = /^d(\d{1,4})_(\d{1,2})$/.exec(id)
      if (m && this.sub === 'draw') {
        const c = Math.max(0, Math.min(9, Math.round(Number(h.dmg) || 0)))
        const start = Number(m[1])
        for (let j = 0; j < Number(m[2]); j++) this._set(start + j, c)
        return
      }
      const w = /^w([0-2])$/.exec(id)
      if (w) return this.choose(Number(w[1]))
      return
    }
    const g = /^g(\d{1,3})$/.exec(id)
    if (g && Number(g[1]) === this.word) this._right(by)
  }

  // --- guesses ---

  _say(text) {
    this.feed.push(text)
    if (this.feed.length > FEED_MAX) this.feed.shift()
    this._feedDirty = true
  }

  // My guess (the card's box or chat). 'right' | 'close' | 'wrong' | ''.
  guess(text) {
    const pm = this.pm
    text = String(text || '').trim().slice(0, 40)
    if (!text || pm.phase !== 'play' || this.sub !== 'draw' || this.iDraw || this.word < 0) return ''
    if (this._iGot || pm.myId in this.got) return ''
    if (isRight(text, this.word)) {
      const rank = Object.keys(this.got).length
      if (pm.runs) this._right(pm.myId)
      else this.s.net?.queueHit(`g${this.word}`, 0)
      this._iGot = true
      const pts = pm.runs ? this.got[pm.myId] : Math.max(MIN_PTS, RIGHT_PTS - RANK_DROP * rank)
      this._say(t('dgGotIt', { n: pts }))
      this.s._message(t('dgGotIt', { n: pts }), 3)
      try { audioEngine.playSpecial?.('cheer') } catch { /* no audio */ }
      return 'right'
    }
    if (isClose(text, this.word)) {
      this._say(t('dgClose', { text }))
      return 'close'
    }
    this._say(t('dgYouSaid', { text }))
    return 'wrong'
  }

  // ChatUI asks this before sending a chat message. true = it was a guess
  // (or would give the word away), so it's not sent.
  chatGuess(text) {
    const pm = this.pm
    if (pm.phase !== 'play' || this.sub !== 'draw' || this.word < 0) return false
    const said = norm(text)
    const tells = wordForms(this.word).some((w) => norm(w) && said.includes(norm(w)))
    if (this.iDraw || this._iGot || pm.myId in this.got) {
      if (!tells) return false
      this.s._message(t('dgNoTelling'), 3)
      return true
    }
    this.guess(text)
    return true
  }

  // --- bots ---

  _crowdSpot() {
    const h = this.pm.home
    return { x: h.x + 0.5 + (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * (HALF - 3)), z: h.z + 0.5 + 1 + Math.random() * (HALF - 3) }
  }

  placeBot(b) {
    const p = this._crowdSpot()
    b.x = b.tx = p.x
    b.z = b.tz = p.z
    b.y = b.ty = DG_Y + 1
    b.vy = 0
  }

  botGoal(b) {
    const h = this.pm.home
    const face = () => {
      b.tyaw = Math.atan2(h.x + 0.5 - b.x, h.z - BOARD_Z - b.z)
    }
    if (b.id === this.drawer) {
      // Beside the board, so it never blocks the view.
      const at = { x: h.x + 0.5 + HALF - 1.5, z: h.z - BOARD_Z + 2 }
      if (Math.hypot(at.x - b.x, at.z - b.z) < 0.8) {
        face()
        return { x: b.x, z: b.z, stay: true }
      }
      return at
    }
    if (this.sub === 'draw' || this.sub === 'pick') {
      if (b.z < h.z) return { x: b.x, z: h.z + 2 }
      face()
      return { x: b.x, z: b.z, stay: true }
    }
    if (!b.wander || Math.hypot(b.wander.x - b.x, b.wander.z - b.z) < 1) b.wander = this._crowdSpot()
    return b.wander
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

  // In the crowd, facing the board.
  enter() {
    const h = this.pm.home
    const tm = this.s.bm.tryMode
    tm.pos.set(h.x + 0.5 + this.pm.sideStep(), DG_Y + 1, h.z + 9.5)
    tm.vel?.set(0, 0, 0)
    this.s.bm._yaw = 0
    this.s.bm._pitch = 0.12
  }

  // My spot for painting the board itself: back far enough to see it all.
  _boardSpot() {
    const h = this.pm.home
    const tm = this.s.bm.tryMode
    tm.pos.set(h.x + 0.5, DG_Y + 1, h.z + 8.5)
    tm.vel?.set(0, 0, 0)
    this.s.bm._yaw = 0
    this.s.bm._pitch = 0.15
  }

  setMode(mode) {
    if (!['pad', 'board'].includes(mode)) return false
    this.mode = mode
    this._last = this._last3d = null
    if (this.iDraw && this.sub === 'draw') {
      if (mode === 'board') {
        this._boardSpot()
        this.s._message(t('dg3dHint'), 4)
      } else if (!this.s.bm.touch?.enabled) try { document.exitPointerLock() } catch { /* not locked */ }
    }
    this._padKey = ''
    return true
  }

  events(was) {
    const pm = this.pm
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) this.enter()
    const key = pm.phase === 'play' ? `${this.sub}:${this.i}` : ''
    if (key && key !== this._heard) {
      let sound = ''
      if (this.sub === 'pick') {
        this._iGot = false
        this._seenGot.clear()
        this.feed = []
        this._feedDirty = true
        this._last = this._last3d = null
        this._pending.clear()
        if (this.iDraw) {
          sound = 'dingdong'
          this.s._message(t('dgYourTurnMsg'), 4)
          if (!this.s.bm.touch?.enabled) try { document.exitPointerLock() } catch { /* not locked */ }
        }
        // (Guessing: the card says who's picking. A big line lay over the board.)
      } else if (this.sub === 'draw') {
        sound = 'pop'
        if (this.iDraw && this.mode === 'board') this._boardSpot()
      } else if (this.sub === 'reveal') {
        sound = 'dingdong'
        const n = Object.keys(this.got).length
        this.s._message(`${t('dgItWas', { word: wordName(this.word) })}${this.iDraw && n ? ` · ${t('dgDrawerGot', { n })}` : ''}`, REVEAL_S - 0.5)
      }
      if (sound) try { audioEngine.playSpecial?.(sound) } catch { /* no audio */ }
    }
    this._heard = key
    // Someone else got it (seen in the sync, or here when I run it).
    for (const id of Object.keys(this.got)) {
      if (this._seenGot.has(id)) continue
      this._seenGot.add(id)
      if (id === pm.myId) continue
      this._say(t('dgSomeoneGot', { name: pm._name(id) }))
      try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
    }
  }

  // --- drawing it all ---

  draw(dt) {
    const pm = this.pm
    if (!pm.home) return
    this._floor()
    this._boardMesh()
    this._paint3d()
    this._flush(dt || 0.016)
    this._drawCard()
    this._drawPad()
  }

  _floor() {
    const pm = this.pm
    const key = `${pm.home.x},${pm.home.z}`
    if (this._builtFor === key) return
    this._builtFor = key
    const s = this.s
    const bm = s.bm
    const h = pm.home
    const put = (x, y, z, type) => {
      if (bm.getBlockAt(x, y, z) === type) return
      if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
      bm.placeBlock(x, y, z, type, true)
      s._placed.set(bm._key(x, y, z), type)
    }
    bm._suppressUndoRecording = true
    for (let x = -HALF - 1; x <= HALF + 1; x++) {
      for (let z = -HALF - 1; z <= HALF + 1; z++) {
        const edge = Math.abs(x) === HALF + 1 || Math.abs(z) === HALF + 1
        put(h.x + x, DG_Y, h.z + z, (x + z) % 2 ? 'whiteconcrete' : 'lightgrayconcrete')
        if (edge && z > -BOARD_Z - 1) put(h.x + x, DG_Y + 1, h.z + z, 'oakfence')
      }
    }
    // The board's wall, with a glowing frame.
    const z = h.z - BOARD_Z - 1
    for (let x = -HALF; x <= HALF; x++) {
      for (let y = 1; y <= BOARD_UP + BOARD_H + 1; y++) {
        const rim = Math.abs(x) === HALF || y === 1 || y === BOARD_UP + BOARD_H + 1
        put(h.x + x, DG_Y + y, z, rim ? 'glowstone' : 'blackconcrete')
      }
    }
    bm._suppressUndoRecording = false
  }

  // The big board: a flat picture on the wall's face, redrawn when the
  // board changes.
  _boardMesh() {
    const pm = this.pm
    const B = this.s.B
    if (!this._plane || !this._plane.parent) {
      const canvas = document.createElement('canvas')
      canvas.width = W
      canvas.height = H
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.magFilter = THREE.NearestFilter
      tex.minFilter = THREE.NearestFilter
      tex.generateMipmaps = false
      this._plane = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W * B, BOARD_H * B), new THREE.MeshBasicMaterial({ map: tex }))
      this._plane.name = 'dg-board'
      pm.arena.add(this._plane)
      this._drawnVer = -1
    }
    const h = pm.home
    this._plane.position.set((h.x + 0.5) * B, (DG_Y + BOARD_UP + BOARD_H / 2) * B, (h.z - BOARD_Z + 0.03) * B)
    if (this._drawnVer === this.ver) return
    this._drawnVer = this.ver
    this._paintCanvas(this._plane.material.map.image)
    this._plane.material.map.needsUpdate = true
  }

  _paintCanvas(canvas) {
    const ctx = canvas.getContext('2d')
    const sx = canvas.width / W
    const sy = canvas.height / H
    ctx.fillStyle = COLORS[0]
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    for (let i = 0; i < CELLS; i++) {
      const c = this.board[i]
      if (!c) continue
      ctx.fillStyle = COLORS[c]
      ctx.fillRect((i % W) * sx, Math.floor(i / W) * sy, Math.ceil(sx), Math.ceil(sy))
    }
  }

  // "Paint on board": hold fire while aiming at the board.
  _paint3d() {
    const bm = this.s.bm
    const holding = (bm._fireHeld && (document.pointerLockElement || bm._padFire)) || bm.touch?._fireId != null
    if (this.mode !== 'board' || !this.iDraw || this.sub !== 'draw' || !holding || !this._plane) {
      this._last3d = null
      return
    }
    const cellAt = this.boardCellFromView()
    if (!cellAt) {
      this._last3d = null
      return
    }
    this._last = this._last3d
    this._ink(cellAt[0], cellAt[1])
    this._last3d = this._last
  }

  // The board cell under the middle of the view, or null.
  boardCellFromView() {
    const bm = this.s.bm
    const B = this.s.B
    const h = this.pm.home
    if (!h || !bm.camera) return null
    bm.camera.updateMatrixWorld()
    const ray = new THREE.Raycaster()
    ray.setFromCamera({ x: 0, y: 0 }, bm.camera)
    const face = (h.z - BOARD_Z + 0.03) * B
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -face)
    const at = ray.ray.intersectPlane(plane, new THREE.Vector3())
    if (!at || ray.ray.direction.z >= 0) return null
    const x = Math.floor((at.x / B - (h.x + 0.5 - BOARD_W / 2)) * 2)
    const y = Math.floor((DG_Y + BOARD_UP + BOARD_H - at.y / B) * 2)
    return x >= 0 && x < W && y >= 0 && y < H ? [x, y] : null
  }

  // The card at the top: who's drawing and the clock, then the word (or
  // its blanks, or the 3 to pick from), my guess box and the last guesses.
  _drawCard() {
    const pm = this.pm
    const show = pm.phase === 'play' && ['pick', 'draw', 'reveal'].includes(this.sub)
    if (!this._card) {
      // On the page itself, not in #build-play-hud: the phone's touch
      // layer (#touch-play) sits over the HUD and would eat every tap.
      const hud = document.body
      const el = document.createElement('div')
      el.id = 'dg-card'
      el.innerHTML = '<div class="dg-top"><span class="dg-who"></span><span class="dg-clock"></span></div><div class="dg-word"></div><form class="dg-guess"><input class="nickname-input dg-input" maxlength="40" autocomplete="off" enterkeyhint="send"><button type="submit" class="dg-go"></button></form><div class="dg-feed"></div><div class="dg-hint"></div>'
      for (const ev of ['pointerdown', 'mousedown', 'click', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation())
      const input = el.querySelector('.dg-input')
      input.placeholder = t('dgGuessPh')
      el.querySelector('.dg-go').textContent = t('dgGuessBtn')
      input.addEventListener('keydown', (e) => {
        e.stopPropagation()
        if (e.code === 'Escape') input.blur()
      })
      input.addEventListener('focus', () => {
        if (!this.s.bm.touch?.enabled) try { document.exitPointerLock() } catch { /* not locked */ }
      })
      el.querySelector('.dg-guess').addEventListener('submit', (e) => {
        e.preventDefault()
        this.guess(input.value)
        input.value = ''
        this._cardKey = ''
      })
      hud.appendChild(el)
      this._card = el
      this._key = (e) => {
        const m = /^(?:Digit|Numpad)([1-3])$/.exec(e.code)
        if (!m || pm.phase !== 'play' || this.sub !== 'pick' || !this.iDraw) return
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return
        e.preventDefault()
        e.stopPropagation()
        this.choose(Number(m[1]) - 1)
      }
      window.addEventListener('keydown', this._key, true)
    }
    const el = this._card
    el.style.display = show ? '' : 'none'
    if (!show) {
      this._cardKey = ''
      return
    }
    el.querySelector('.dg-clock').textContent = `${Math.max(0, Math.ceil(this.subLeft))}s`
    this._place(el)
    const iGot = this._iGot || pm.myId in this.got
    const key = `${this.sub}:${this.i}:${this.word}:${this.hints}:${iGot}:${this.choices.join(',')}`
    if (key !== this._cardKey) {
      this._cardKey = key
      const who = el.querySelector('.dg-who')
      who.textContent = this.iDraw ? t('dgYouDraw') : t('dgDrawing', { name: pm._name(this.drawer) })
      const word = el.querySelector('.dg-word')
      word.textContent = ''
      word.className = 'dg-word'
      if (this.sub === 'pick') {
        if (this.iDraw && this.word < 0) {
          word.classList.add('dg-picks')
          this.choices.forEach((n, k) => {
            const b = document.createElement('button')
            b.type = 'button'
            b.className = 'dg-pick'
            b.textContent = `${k + 1}. ${wordName(n)}`
            b.addEventListener('click', () => this.choose(k))
            word.appendChild(b)
          })
        } else word.textContent = this.iDraw ? t('dgDrawThis', { word: wordName(this.word) }) : t('dgPicking', { name: pm._name(this.drawer) })
      } else if (this.sub === 'reveal' || this.iDraw || iGot) {
        word.textContent = this.sub === 'reveal' ? t('dgItWas', { word: wordName(this.word) }) : t('dgDrawThis', { word: wordName(this.word) })
      } else if (this.word >= 0) {
        word.classList.add('dg-blanks')
        word.textContent = blanks(this.word, this.hints)
        const n = document.createElement('small')
        n.textContent = ` ${t('dgLetters', { n: Array.from(wordName(this.word)).filter((c) => c.trim()).length })}`
        word.appendChild(n)
      }
      const form = el.querySelector('.dg-guess')
      form.style.display = this.sub === 'draw' && !this.iDraw && !iGot ? '' : 'none'
      el.querySelector('.dg-hint').textContent = this.sub === 'draw' ? (this.iDraw ? (this.mode === 'board' ? t('dg3dHint') : t('dgDrawHint')) : iGot ? '' : t('dgGuessHint')) : this.sub === 'pick' && this.iDraw ? t('dgPickWord') : ''
      this._feedDirty = true
    }
    if (this._feedDirty) {
      this._feedDirty = false
      const feed = el.querySelector('.dg-feed')
      feed.textContent = ''
      for (const line of this.feed) {
        const d = document.createElement('div')
        d.textContent = line
        feed.appendChild(d)
      }
    }
  }

  // The drawing pad (bottom of the screen) - mine while I draw. In
  // "Paint on board" only its tool row shows.
  _drawPad() {
    const pm = this.pm
    const show = pm.phase === 'play' && this.sub === 'draw' && this.iDraw
    if (!this._pad) {
      const hud = document.body
      const el = document.createElement('div')
      el.id = 'dg-pad'
      el.innerHTML = '<canvas class="dg-canvas"></canvas><div class="dg-tools"></div>'
      for (const ev of ['pointerdown', 'mousedown', 'click', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation())
      const canvas = el.querySelector('.dg-canvas')
      canvas.width = W * 10
      canvas.height = H * 10
      const at = (e) => {
        const r = canvas.getBoundingClientRect()
        if (!r.width || !r.height) return null
        return [Math.floor(((e.clientX - r.left) / r.width) * W), Math.floor(((e.clientY - r.top) / r.height) * H)].map((v, k) => Math.max(0, Math.min(k ? H - 1 : W - 1, v)))
      }
      canvas.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        try { canvas.setPointerCapture(e.pointerId) } catch { /* fine */ }
        this._penDown = true
        this._last = null
        const p = at(e)
        if (p) this._ink(...p)
      })
      canvas.addEventListener('pointermove', (e) => {
        const p = this._penDown && at(e)
        if (p) this._ink(...p)
      })
      const up = () => {
        this._penDown = false
        this._last = null
      }
      canvas.addEventListener('pointerup', up)
      canvas.addEventListener('pointercancel', up)
      hud.appendChild(el)
      this._pad = el
    }
    const el = this._pad
    el.style.display = show ? '' : 'none'
    if (!show) {
      this._padKey = ''
      this._penDown = false
      return
    }
    el.classList.toggle('dg-on-board', this.mode === 'board')
    // Painting the board: just the tools, up under the card (the phone's
    // fire button lives at the bottom).
    const card = this.mode === 'board' && this._card?.getBoundingClientRect()
    el.style.top = card && card.height ? `${Math.round(card.bottom + 8)}px` : ''
    const key = `${this.color}:${this.thick}:${this.mode}`
    if (key !== this._padKey) {
      this._padKey = key
      const tools = el.querySelector('.dg-tools')
      tools.textContent = ''
      const btn = (cls, text, on, fn, title = '') => {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = `${cls}${on ? ' on' : ''}`
        b.textContent = text
        if (title) b.title = title
        b.addEventListener('click', () => {
          fn()
          this._padKey = ''
        })
        tools.appendChild(b)
        return b
      }
      for (let c = 1; c < COLORS.length; c++) {
        const b = btn('dg-color', '', this.color === c, () => (this.color = c))
        b.style.background = COLORS[c]
        b.dataset.c = String(c)
      }
      btn('dg-tool dg-eraser', '⌫', this.color === 0, () => (this.color = 0), t('dgEraser')).dataset.c = '0'
      btn('dg-tool dg-thick', t('dgThick'), this.thick, () => (this.thick = !this.thick))
      btn('dg-tool dg-clear', t('dgClear'), false, () => this.clear())
      btn('dg-tool dg-mode', this.mode === 'board' ? t('dgPad') : t('dgBoard3d'), false, () => this.setMode(this.mode === 'board' ? 'pad' : 'board'))
    }
    if (this.mode === 'pad' && this._padVer !== this.ver) {
      this._padVer = this.ver
      this._paintCanvas(el.querySelector('.dg-canvas'))
    }
  }

  // Just under the top bars (and the phone's top buttons). Checked twice
  // a second.
  _place(el) {
    const low = !this.iDraw
    if (low !== el.classList.contains('dg-low')) {
      el.classList.toggle('dg-low', low)
      this._placedAt = 0
    }
    const now = performance.now()
    if (now - (this._placedAt || 0) < 500) return
    this._placedAt = now
    const card = el.getBoundingClientRect()
    // Guessing: at the bottom, over the health bar, the hotbar and the
    // phone's buttons, so the whole board can be seen (it hid the top half).
    if (low) {
      let floor = innerHeight - 12
      const under = ['build-play-health', 'build-hotbar'].map((id) => document.getElementById(id))
      for (const b of document.querySelectorAll('#touch-play .tp-btn, #touch-play [class*="stick"]')) under.push(b)
      for (const e of under) {
        const r = e?.getBoundingClientRect()
        if (!r || !r.width || !r.height || r.top < innerHeight * 0.4) continue
        if (r.right > card.left && r.left < card.right) floor = Math.min(floor, r.top - 8)
      }
      el.style.top = 'auto'
      el.style.bottom = `${Math.round(innerHeight - floor)}px`
      return
    }
    el.style.bottom = ''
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
    return t('dgStart')
  }

  winText(w) {
    return t('dgWinner', { name: this.pm._name(w) })
  }

  hud() {
    const pm = this.pm
    if (this.sub === 'ready') return t('dgGetReady')
    return `${t('dgHudTurn', { i: Math.min(this.i + 1, this.order.length), n: this.order.length })} · ${t('dgHudYou', { n: pm.score[pm.myId] || 0 })}`
  }

  protects(x, y, z) {
    const h = this.pm.home
    if (!h || y < DG_Y - 1 || y > DG_Y + BOARD_UP + BOARD_H + 3) return false
    return Math.abs(x - h.x) <= HALF + 2 && Math.abs(z - h.z) <= HALF + 2
  }

  snap() {
    const out = (id) => this.pm._out(id)
    return {
      ds: this.sub,
      dl: +this.subLeft.toFixed(1),
      do: this.order.map(out).join(','),
      di: this.i,
      dp: this.choices,
      dw: this.word,
      dh: this.hints,
      dg: Object.fromEntries(Object.entries(this.got).map(([id, n]) => [out(id), n])),
      db: this.boardText(),
    }
  }

  apply(d) {
    const ok = (id) => typeof id === 'string' && id.length > 0 && id.length <= 64
    const was = this.i
    this.sub = ['ready', 'pick', 'draw', 'reveal', 'done'].includes(d.ds) ? d.ds : 'ready'
    this.subLeft = Number(d.dl) || 0
    if (typeof d.do === 'string') this.order = d.do.split(',').filter(ok).slice(0, MAX_TURNS)
    const i = Math.floor(Number(d.di))
    this.i = Number.isFinite(i) ? Math.max(-1, Math.min(MAX_TURNS, i)) : -1
    if (Array.isArray(d.dp)) this.choices = d.dp.map((n) => Math.floor(Number(n))).filter((n) => n >= 0 && n < WORDS).slice(0, 3)
    const w = Math.floor(Number(d.dw))
    // (My own pick shows before the host's sync has it.)
    if (!(this.iDraw && this.sub === 'pick' && w < 0 && this.word >= 0 && this.i === was)) this.word = Number.isFinite(w) && w >= 0 && w < WORDS ? w : -1
    this.hints = Math.max(0, Math.min(2, Math.floor(Number(d.dh) || 0)))
    this.got = {}
    for (const [id, n] of Object.entries(d.dg || {})) if (ok(id) && Number.isFinite(n)) this.got[id] = n
    if (this.i !== was) {
      this._iGot = false
      this._pending.clear()
    }
    // While I draw, my own board is ahead of the host's - keep it.
    if (!(this.iDraw && this.sub === 'draw' && this.i === was)) this._readBoard(d.db)
  }

  dispose() {
    if (this._key) window.removeEventListener('keydown', this._key, true)
    this._key = null
    this._card?.remove()
    this._card = null
    this._pad?.remove()
    this._pad = null
    if (this._plane) {
      this._plane.parent?.remove(this._plane)
      this._plane.geometry.dispose()
      this._plane.material.map?.dispose()
      this._plane.material.dispose()
      this._plane = null
    }
  }
}
