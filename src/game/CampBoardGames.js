// The camp's Board Games table (2026-11-29, ten-ideas batch 5): Checkers,
// Connect Four and Tic-Tac-Toe. Owned by BuildCamp (`camp.boardGames`),
// only in Play. Rules and bots: BoardGamesRules.js.
//
// Gaymi's answer: play a bot, or another player at the same table on a
// server.
//
// - A small table in front of the Plaza booth (else the nearest free
//   1-block spot, else anywhere free; none = no table). Use it: a screen with the
//   three games, Bot / Player and the board.
// - Vs the bot: you go first; a win pays WIN_COINS (once a game).
// - Vs a player (servers only): one player opens a seat, the others at the
//   table (within TABLE_R) see "Join"; the seat's owner moves first.
//   PlayNet sends `bg` ({ id, g, vs, m, x, z }: game number, which game,
//   the opponent's player id ('' = waiting), the moves so far, the table)
//   with my state (api/_lib/servers.js cleanBg). Each side only adds its
//   own moves; the other side replays every move with the rules before
//   taking it (a broken or cheating list is ignored). Walking LEAVE_R
//   away, Leave, or the other player going quiet ends it. No coins for
//   player games (two accounts could farm them).
// - Meshes and sprites only, never a light. Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter } from './CampTrophies.js'
import { openScreen, closeScreen } from './CampScreen.js'
import { GAMES, GAME_IDS, SQ, MAX_MOVES, CK, C4, replay } from './BoardGamesRules.js'

export const WIN_COINS = { ttt: 10, c4: 30, ck: 60 }
export const BOT_WAIT_S = 0.6 // the bot "thinks" this long
export const TABLE_R = 12 // blocks: seats at a table this close show up
export const LEAVE_R = 10 // blocks: walking further leaves a player game
const USE_R = 2.4
const NICK_MAX = 24
const PID_RE = /^[A-Za-z0-9_-]{1,64}$/
const MOVES_RE = new RegExp(`^[${SQ.replace('-', '\\-')}.]{0,1200}$`)

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// Another player's `bg` from a sync. -> { id, g, vs, m: [moves], x, z } or null.
export function cleanBg(v) {
  if (!v || typeof v !== 'object') return null
  const id = Number(v.id)
  const g = typeof v.g === 'string' && GAME_IDS.includes(v.g) ? v.g : ''
  const vs = typeof v.vs === 'string' ? v.vs : ''
  const m = typeof v.m === 'string' ? v.m : ''
  const x = Number(v.x)
  const z = Number(v.z)
  if (!Number.isInteger(id) || id <= 0 || !g || (vs && !PID_RE.test(vs)) || !MOVES_RE.test(m)) return null
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 1e5 || Math.abs(z) > 1e5) return null
  const moves = m ? m.split('.') : []
  if (moves.length > MAX_MOVES || moves.some((s) => !s)) return null
  return { id, g, vs, m: moves, x, z }
}

const cleanNick = (n) => (typeof n === 'string' ? Array.from(n.replace(/[\u0000-\u001f]/g, '')).slice(0, NICK_MAX).join('') : '') // eslint-disable-line no-control-regex

export class CampBoardGames {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.pick = 'ttt' // the game picked on the screen
    this.vs = 'bot' // 'bot' | 'player'
    // { id, g, side, vs ('bot' | their pid | '' = waiting), nick, moves, st, done, paid, botAt, started }
    this.match = null
    this.others = new Map() // pid -> { bg, nick }: what the players nearby send
    this._me = ''
    this._time = 0
    this._sel = -1 // the checker picked on the board
    this.screen = null
    this._key = ''
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  // plaza: the Plaza booth's spot - the table goes on the open ground in
  // front of it if that's free, else the nearest free spot.
  build(avoid = [], plaza = null) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    const near = plaza && { x: plaza.x + Math.sin(plaza.rot) * 3, z: plaza.z + Math.cos(plaza.rot) * 3 }
    this.spot = (plaza && this._plazaFront(plaza, avoid)) || (near && findCampSpot(this.camp, 1, 1, avoid, near)) || findCampSpot(this.camp, 1, 1, avoid)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const box = (w, h, d, color, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), new THREE.MeshLambertMaterial({ color }))
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return m
    }
    // A wooden table with a checkered top, a few pieces and two stools.
    box(0.9, 0.08, 0.9, 0x6a4424, 0, 0.74, 0)
    for (const [dx, dz] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) box(0.08, 0.7, 0.08, 0x4a2e16, dx, 0.35, dz)
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) box(0.12, 0.02, 0.12, (i + j) % 2 ? 0x2a2018 : 0xe8d6b0, -0.3 + i * 0.12, 0.79, -0.3 + j * 0.12)
    for (const [i, j, c] of [[1, 0, 0xc83a2a], [3, 0, 0xc83a2a], [0, 5, 0x222222], [2, 5, 0x222222], [4, 1, 0xf2c230]]) box(0.09, 0.04, 0.09, c, -0.3 + i * 0.12, 0.82, -0.3 + j * 0.12)
    for (const x of [-0.75, 0.75]) box(0.36, 0.45, 0.36, 0x7a5030, x, 0.225, 0)
    const sign = makeLabel(t('bgSign'), 512, 44, '#ffe9a8')
    sign.scale.set(1.8 * B, 0.34 * B, 1)
    sign.position.set(0, 1.55 * B, 0)
    g.add(sign)
    const mid = this._mid()
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
  }

  // A free spot just in front of the Plaza booth: 3.4 to 5.2 blocks out
  // (its stations are used 1.6 out), the middle of the booth first.
  _plazaFront(pz, avoid) {
    const s = this.s
    const zn = this.camp.zone
    const npcs = Object.values(zn.npcSpots || {}).filter(Boolean)
    const others = avoid.filter((o) => !(o.x === pz.x && o.z === pz.z))
    const c = Math.cos(pz.rot)
    const sn = Math.sin(pz.rot)
    for (const lz of [3.4, 4, 4.6, 5.2]) {
      for (const a of [0, -1, 1, -2, 2]) {
        const x = pz.x + a * c + lz * sn
        const z = pz.z - a * sn + lz * c
        if (x < zn.x0 + 1.5 || x > zn.x1 - 0.5 || z < zn.z0 + 1.5 || z > zn.z1 - 0.5) continue
        let ok = true
        // The table and its stools (1.2 blocks each way), floor to head height.
        for (let gx = Math.floor(x - 1.2); ok && gx <= Math.floor(x + 1.2); gx++) {
          for (let gz = Math.floor(z - 1.2); ok && gz <= Math.floor(z + 1.2); gz++) {
            for (let y = 0; ok && y < 3; y++) if (s._solid(gx, y, gz)) ok = false
          }
        }
        if (!ok) continue
        if (npcs.some(([nx, nz]) => Math.abs(nx + 0.5 - x) <= 1.5 && Math.abs(nz + 0.5 - z) <= 1.5)) continue
        if (others.some((o) => Math.abs(o.x - x) <= o.wide / 2 + 1 && Math.abs(o.z - z) <= o.wide / 2 + 1)) continue
        return { x, z, rot: pz.rot, mid: true }
      }
    }
    return null
  }

  // The table's middle (a spot in front of the Plaza already is one).
  _mid() {
    return this.spot.mid ? { x: this.spot.x, z: this.spot.z } : spotCenter(this.spot)
  }

  _dist() {
    const p = this.camp.bm.tryMode.pos
    const m = this._mid()
    return Math.hypot(m.x - p.x, m.z - p.z)
  }

  near() {
    if (!this.group) return false
    const p = this.camp.bm.tryMode.pos
    const m = this._mid()
    const dx = m.x - p.x
    const dz = m.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > USE_R) return false
    if (d < 0.8) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  // The Use key (BuildCamp.use). -> true if it was the table.
  use() {
    if (!this.near()) return false
    this.open()
    return true
  }

  // --- Games ---

  _new(g, side, vs, id = 0, nick = '') {
    this._sel = -1
    this.match = { id, g, side, vs, nick, moves: [], st: GAMES[g].start(), done: null, paid: false, botAt: 0, started: vs === 'bot' }
    return this.match
  }

  newBot(g = this.pick) {
    this.vs = 'bot'
    this.pick = g
    return this._new(g, 0, 'bot')
  }

  // Online: wait at the table for someone to join.
  openSeat(g = this.pick) {
    if (!this.s.net) return null
    this.vs = 'player'
    this.pick = g
    return this._new(g, 0, '', 1 + Math.floor(Math.random() * 1e9))
  }

  // The seats others nearby have open: [{ pid, nick, g }].
  seats() {
    const m = this._mid()
    const out = []
    for (const [pid, o] of this.others) {
      const bg = o.bg
      if (pid === this._me || bg.vs || bg.m.length || Math.hypot(bg.x - m.x, bg.z - m.z) > TABLE_R) continue
      out.push({ pid, nick: o.nick, g: bg.g })
    }
    return out
  }

  join(pid) {
    const o = this.others.get(pid)
    if (!o || !this.s.net || !this.seats().some((x) => x.pid === pid)) return null
    this.vs = 'player'
    this.pick = o.bg.g
    return this._new(o.bg.g, 1, pid, o.bg.id, o.nick)
  }

  leave() {
    this.match = null
    this._sel = -1
  }

  myTurn() {
    const m = this.match
    return !!m && !m.done && m.started && m.vs !== '' && m.st.turn === m.side
  }

  // My move (a string from the rules). -> true if it was played.
  move(mv) {
    const m = this.match
    if (!this.myTurn() || !GAMES[m.g].moves(m.st).includes(mv)) return false
    this._apply(mv)
    if (m.vs === 'bot') m.botAt = this._time + BOT_WAIT_S
    return true
  }

  _apply(mv) {
    const m = this.match
    m.moves.push(mv)
    m.st = GAMES[m.g].play(m.st, mv)
    this._sel = -1
    sfx('thud')
    this._settle()
  }

  _settle() {
    const m = this.match
    const r = GAMES[m.g].result(m.st)
    if (r === null || m.done) return
    m.done = r === 'draw' ? 'draw' : r === m.side ? 'win' : 'lose'
    if (m.done === 'win') {
      sfx('chime')
      if (m.vs === 'bot' && !m.paid) {
        m.paid = true
        this.s._earn?.(WIN_COINS[m.g], 'minigames')
        this.s._renderHud?.()
      }
    }
  }

  // What PlayNet sends with my state: my player game (or open seat).
  netState() {
    const m = this.match
    if (!m || m.vs === 'bot' || m.done === 'left' || m.done === 'taken' || !this.group) return null
    const mid = this._mid()
    return { id: m.id, g: m.g, vs: m.vs, m: m.moves.join('.'), x: +mid.x.toFixed(2), z: +mid.z.toFixed(2) }
  }

  // Another player's `bg` (cleaned, see cleanBg) - every sync, null when
  // they send none. me: my player id. muted: their seats don't show.
  remote(pid, bg, { me = '', nick = '', muted = false } = {}) {
    if (me) this._me = me
    if (!bg || muted) this.others.delete(pid)
    else this.others.set(pid, { bg, nick: cleanNick(nick) })
    const m = this.match
    if (!m || m.vs === 'bot' || m.done) return
    if (m.vs === pid) {
      if (!bg || bg.id !== m.id || bg.g !== m.g) {
        m.done = m.started ? 'left' : 'taken'
        if (m.started) this.s._message?.(t('bgLeft', { name: m.nick || '?' }), 2.5)
        return
      }
      if (m.side === 1 && bg.vs && bg.vs !== this._me) {
        m.done = 'taken'
        return
      }
      if (m.side === 1 && bg.vs === this._me) m.started = true
      if (m.started) this._merge(bg.m)
      return
    }
    // Someone sat down at my open seat.
    if (m.vs === '' && m.side === 0 && bg && bg.id === m.id && bg.g === m.g && bg.vs && bg.vs === this._me) {
      m.vs = pid
      m.nick = cleanNick(nick)
      m.started = true
      this.s._message?.(t('bgJoined', { name: m.nick || '?' }), 2.5)
      sfx('chime')
    }
  }

  // Their move list: take it if it's mine plus their next moves, all legal.
  _merge(theirs) {
    const m = this.match
    if (theirs.length <= m.moves.length) return
    for (let i = 0; i < m.moves.length; i++) if (theirs[i] !== m.moves[i]) return
    for (let i = m.moves.length; i < theirs.length; i++) if (i % 2 === m.side) return
    const st = replay(m.g, theirs)
    if (!st) return
    m.moves = theirs.slice()
    m.st = st
    sfx('thud')
    this._settle()
  }

  forget(pid) {
    this.remote(pid, null)
  }

  update(dt) {
    this._time += dt
    const m = this.match
    if (m && m.vs === 'bot' && !m.done && m.st.turn !== m.side && this._time >= m.botAt) {
      const mv = GAMES[m.g].bot(m.st)
      if (mv) this._apply(mv)
    }
    // Walked away from a player game (or seat): it ends.
    if (m && m.vs !== 'bot' && !m.done && this.group && this._dist() > LEAVE_R) {
      this.leave()
      this.s._message?.(t('bgWalkedAway'), 2.5)
    }
    if (this.screen) this._render()
  }

  // --- The screen ---

  open() {
    if (this.vs === 'player' && !this.s.net) this.newBot()
    if (!this.match && this.vs === 'bot') this.newBot()
    const st = {}
    this.screen = st
    this._key = ''
    openScreen(this.s, {
      title: t('bgTitle'),
      onClose: () => { if (this.screen === st) this.screen = null },
      build: (body) => {
        body.classList.add('bg-body')
        this._body = body
        body.addEventListener('click', (e) => this._click(e))
        this._render()
      },
    })
  }

  _click(e) {
    const el = e.target?.closest?.('[data-act]')
    if (!el || el.disabled) return
    const act = el.dataset.act
    const v = el.dataset.v
    const m = this.match
    const live = m && m.vs !== 'bot' && m.vs !== '' && !m.done
    if (act === 'game' && !live) {
      if (this.vs === 'bot') this.newBot(v)
      else if (m && m.vs === '') this.openSeat(v)
      else {
        this.pick = v
        this.match = null
      }
    } else if (act === 'vs' && !live) {
      if (v === 'bot') this.newBot()
      else if (this.s.net) {
        this.vs = 'player'
        this.match = null
      }
    } else if (act === 'new') this.newBot()
    else if (act === 'seat') this.openSeat()
    else if (act === 'join') this.join(v)
    else if (act === 'leave') this.leave()
    else if (act === 'cell') this._tapCell(Number(v))
    this._render()
  }

  // A tap on the board: a cell (Tic-Tac-Toe), a column (Connect Four) or a
  // square (Checkers: pick a piece, then where it goes).
  _tapCell(i) {
    const m = this.match
    if (!this.myTurn()) return
    if (m.g === 'ttt') this.move(SQ[i])
    else if (m.g === 'c4') this.move(SQ[i % C4.W])
    else {
      const ms = CK.moves(m.st)
      if (this._sel >= 0) {
        const mv = ms.find((x) => x[0] === SQ[this._sel] && x[x.length - 1] === SQ[i])
        if (mv) {
          this.move(mv)
          return
        }
      }
      this._sel = ms.some((x) => x[0] === SQ[i]) ? i : -1
    }
  }

  _note() {
    const m = this.match
    const name = m?.nick || '?'
    if (!m) return t(this.seats().length ? 'bgLobby' : 'bgNoSeats')
    if (m.vs === '') return t('bgWaiting', { game: t(`bgGame_${m.g}`) })
    if (m.done === 'win') return m.vs === 'bot' ? t('bgWin', { n: WIN_COINS[m.g] }) : t('bgWinPlayer', { name })
    if (m.done === 'lose') return m.vs === 'bot' ? t('bgLose') : t('bgLoseTo', { name })
    if (m.done === 'draw') return t('bgDraw')
    if (m.done === 'left') return t('bgLeft', { name })
    if (m.done === 'taken') return t('bgTaken')
    if (!m.started) return t('bgJoining', { name })
    if (this.myTurn()) {
      const side = t(`bgSide_${m.g}_${m.side}`)
      const jump = m.g === 'ck' && CK.moves(m.st).some((x) => Math.abs(Math.floor(SQ.indexOf(x[1]) / 8) - Math.floor(SQ.indexOf(x[0]) / 8)) === 2)
      return t(jump ? 'bgMustJump' : 'bgYourMove', { side })
    }
    return m.vs === 'bot' ? t('bgBotThinking') : t('bgTheirMove', { name })
  }

  // Redraws the screen when anything on it changed.
  _render() {
    const body = this._body
    if (!body?.isConnected) return
    const m = this.match
    const seats = this.vs === 'player' && !m ? this.seats() : []
    const key = JSON.stringify([this.pick, this.vs, !!this.s.net, m && [m.g, m.vs, m.moves.length, m.done, m.started, m.side], this._sel, seats])
    if (key === this._key) return
    this._key = key
    body.textContent = ''
    const live = m && m.vs !== 'bot' && m.vs !== '' && !m.done
    // on: null = an action button; true / false = a tab, picked or not.
    const btn = (label, act, v = '', on = null, dis = false) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = `camp-screen-btn bg-btn${on === false ? ' bg-tab-off' : ''}`
      b.textContent = label
      b.dataset.act = act
      if (v !== '') b.dataset.v = v
      b.disabled = dis
      return b
    }
    const row = (...kids) => {
      const d = document.createElement('div')
      d.className = 'bg-row'
      d.append(...kids)
      return d
    }
    const picked = m ? m.g : this.pick
    body.append(row(...GAME_IDS.map((g) => btn(t(`bgGame_${g}`), 'game', g, g === picked, !!live))))
    // Player games need a server - offline there's only the bot.
    if (this.s.net) body.append(row(btn(t('bgVsBot'), 'vs', 'bot', this.vs === 'bot', !!live), btn(t('bgVsPlayer'), 'vs', 'player', this.vs === 'player', !!live)))
    const note = document.createElement('p')
    note.className = 'camp-screen-note bg-note'
    note.textContent = this._note()
    body.append(note)
    const wrap = document.createElement('div')
    wrap.className = 'bg-wrap'
    if (m && m.vs !== '' && (m.started || m.vs === 'bot')) wrap.append(this._board())
    else if (!m) {
      const list = document.createElement('div')
      list.className = 'bg-seats'
      for (const st of seats) list.append(btn(t('bgJoin', { name: st.nick || '?', game: t(`bgGame_${st.g}`) }), 'join', st.pid))
      wrap.append(list)
    }
    body.append(wrap)
    const acts = []
    if (this.vs === 'bot') acts.push(btn(t('bgNew'), 'new'))
    else if (!m) acts.push(btn(t('bgOpenSeat', { game: t(`bgGame_${this.pick}`) }), 'seat'))
    else if (m.vs === '' || !m.started) acts.push(btn(t('bgCancel'), 'leave'))
    else if (m.done) acts.push(btn(t('bgAgain'), 'seat'), btn(t('bgLeave'), 'leave'))
    else acts.push(btn(t('bgLeave'), 'leave'))
    body.append(row(...acts))
  }

  _board() {
    const m = this.match
    const b = m.st.b
    const grid = document.createElement('div')
    grid.className = `bg-board bg-${m.g}`
    const mine = this.myTurn()
    const ckMoves = m.g === 'ck' && mine ? CK.moves(m.st) : []
    const targets = new Set(ckMoves.filter((x) => this._sel >= 0 && x[0] === SQ[this._sel]).map((x) => SQ.indexOf(x[x.length - 1])))
    const movable = new Set(ckMoves.map((x) => SQ.indexOf(x[0])))
    // Checkers: my own pieces at the bottom (side 1 sees the board turned).
    const order = [...b.keys()]
    if (m.g === 'ck' && m.side === 1) order.reverse()
    for (const i of order) {
      const c = document.createElement('button')
      c.type = 'button'
      c.dataset.act = 'cell'
      c.dataset.v = String(i)
      let cls = 'bg-cell'
      const v = b[i]
      if (m.g === 'ttt') {
        if (v >= 0) c.textContent = v === 0 ? 'X' : 'O'
        cls += v >= 0 ? ` s${v}` : ''
        c.disabled = !mine || v >= 0
      } else if (m.g === 'c4') {
        const disc = document.createElement('span')
        disc.className = `bg-disc${v >= 0 ? ` s${v}` : ''}`
        c.append(disc)
        c.disabled = !mine || b[i % C4.W] >= 0
      } else {
        cls += CK.dark(i) ? ' dark' : ' light'
        if (i === this._sel) cls += ' pick'
        if (targets.has(i)) cls += ' to'
        if (this._sel < 0 && movable.has(i)) cls += ' can'
        if (v) {
          const p = document.createElement('span')
          p.className = `bg-piece s${CK.side(v)}${CK.king(v) ? ' king' : ''}`
          if (CK.king(v)) p.textContent = '♛︎'
          c.append(p)
        }
        c.disabled = !mine || !CK.dark(i)
      }
      c.className = cls
      c.setAttribute('aria-label', `${m.g} ${i}`)
      grid.append(c)
    }
    return grid
  }

  dispose() {
    if (this.screen) closeScreen(false)
    this.screen = null
    this.match = null
    this.others.clear()
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      for (const mt of [].concat(o.material)) {
        mt.map?.dispose?.()
        mt.dispose()
      }
    })
    this.group = null
  }
}

// For tests driving the built game (`camp.boardGames.lib`).
CampBoardGames.prototype.lib = { WIN_COINS, BOT_WAIT_S, TABLE_R, LEAVE_R, GAMES, SQ, cleanBg, replay }
