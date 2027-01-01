// The camp's Jukebox and the Song Maker screen (2026-11-30, big idea; the
// songs and sounds are SongMaker.js). Owned by BuildCamp (`camp.jukebox`),
// only in Play.
//
// - Use the jukebox: the Song Maker opens. Tap squares on the beat grid
//   (drag to paint), Play to hear it loop, pick a tempo (Slow / Medium /
//   Fast / Custom 60-180) and a sound (Piano / Synth / Bells), name it,
//   Save. Up to MAX_SONGS songs; Example fills in a starter beat.
// - A saved song can be:
//   - Play in Camp: the jukebox loops it while you're within HEAR_R
//     blocks, quieter the further away you are.
//   - Boombox: the Boombox Dance-Off plays it, with arrows on its drums
//     (DanceOff.js).
//   - Share with Friends (signed in): put online as songs/{uid}; friends
//     hear it from your profile (Hear Song) and while raiding your camp
//     (CampRaid.js). Sharing again replaces it; Stop Sharing removes it.
//   - Play for Everyone (on a server): sent with my state (`sm`, PlayNet)
//     for PARTY_S seconds; everyone at camp hears it from the jukebox.
//     The newest one started wins; muted players' songs don't play.
// - No reward (Gaymi: just for fun).
import * as THREE from 'three'
import * as CloudSync from './CloudSync.js'
import { t } from './i18n.js'
import { findCampSpot, makeLabel, spotCenter, openCampBlock } from './CampTrophies.js'
import { openScreen, closeScreen } from './CampScreen.js'
import { glueStill } from './GlueStill.js'
import {
  STEPS, ROWS, ROW_IDS, NOTE_NAMES, INSTS, TEMPOS, BPM_MIN, BPM_MAX, MAX_SONGS, NAME_MAX,
  emptyGrid, packGrid, unpackGrid, isOn, toggle, isEmpty, clampBpm, newId, cleanSong, exampleSong,
  loadSongs, saveSongs, cleanSm, SongPlayer, SONGS_KEY, danceChart, boomboxSong,
} from './SongMaker.js'

export const HEAR_R = 14 // blocks: the jukebox's song reaches this far (a guess)
export const PARTY_S = 180 // a server song plays this long (a guess)
const USE_R = 2.4
const LIGHT_COLORS = [0xff5a8a, 0xffd23f, 0x5fd3ff, 0x8aff7a]

function backend(game) {
  return game?.__songBackendForTests || CloudSync
}

// How loud a song is d blocks from where it plays (1 close, 0 at HEAR_R).
export function volumeAt(d) {
  if (d >= HEAR_R) return 0
  const k = 1 - Math.max(0, d - 2) / (HEAR_R - 2)
  return Math.max(0, Math.min(1, k * k))
}

export class CampJukebox {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.data = loadSongs()
    this.draft = null // the song on the screen: { id, name, bpm, inst, grid, saved }
    this.screen = null
    this.preview = new SongPlayer() // the screen's Play
    this.player = new SongPlayer() // what the jukebox plays in camp
    this._playingKey = ''
    this.party = null // my server song: { n, song, left }
    this._partyN = 0
    this.remotes = new Map() // pid -> { sm, at }
    this._seen = new Map() // pid -> last n
    this._time = 0
    this._lights = []
    this._note = null
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  get game() {
    return this.s?.bm?.game
  }

  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    const roomy = avoid.map((o) => (o.wide <= 2 ? { ...o, wide: 5 } : o))
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const box = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return m
    }
    // A wooden jukebox: a body, a rounded top, a dark speaker grille and
    // coloured light strips that glow and change while it plays.
    const wood = new THREE.MeshLambertMaterial({ color: 0x7a4a2e })
    box(0.9, 1.1, 0.55, wood, 0, 0.55, 0)
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.45 * B, 0.45 * B, 0.55 * B, 16, 1, false, 0, Math.PI), wood)
    top.rotation.set(0, Math.PI / 2, Math.PI / 2)
    top.position.set(0, 1.1 * B, 0)
    g.add(top)
    box(0.6, 0.42, 0.02, new THREE.MeshLambertMaterial({ color: 0x1d140c }), 0, 0.42, 0.28)
    box(0.5, 0.22, 0.02, new THREE.MeshBasicMaterial({ color: 0xffe6a8 }), 0, 0.86, 0.28)
    this._lights = []
    for (let i = 0; i < 4; i++) {
      const side = i % 2 ? 1 : -1
      const m = box(0.06, 0.95, 0.04, new THREE.MeshBasicMaterial({ color: LIGHT_COLORS[i] }), side * (0.36 - Math.floor(i / 2) * 0.08), 0.6, 0.285)
      this._lights.push(m)
    }
    const sign = makeLabel(t('smSign'), 512, 44, '#ffd2f0')
    sign.scale.set(1.8 * B, 0.34 * B, 1)
    sign.position.set(0, 1.95 * B, 0)
    g.add(sign)
    const note = makeLabel('♪', 128, 80, '#ffd23f')
    note.scale.set(0.5 * B, 0.5 * B, 1)
    note.position.set(0, 1.55 * B, 0)
    note.visible = false
    g.add(note)
    this._note = note
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    glueStill(this, g)
  }

  _mid() {
    return spotCenter(this.spot)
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

  use() {
    if (!this.near()) return false
    this.open()
    return true
  }

  // --- the songs ---

  _find(id) {
    return this.data.list.find((x) => x.id === id) || null
  }

  _draftFrom(song) {
    const c = cleanSong(song)
    return { id: c.id, name: c.name, bpm: c.bpm, inst: c.inst, grid: unpackGrid(c.g), saved: !!this._find(c.id) }
  }

  _blank() {
    let n = this.data.list.length + 1
    while (this.data.list.some((x) => x.name === t('smNewName', { n }))) n++
    return { id: newId(), name: t('smNewName', { n }), bpm: 120, inst: 'piano', grid: emptyGrid(), saved: false }
  }

  // The draft as a song (what's saved and played).
  draftSong() {
    const d = this.draft
    return d && { id: d.id, name: (d.name || '').trim().slice(0, NAME_MAX) || t('smNewName', { n: 1 }), bpm: clampBpm(d.bpm), inst: d.inst, g: packGrid(d.grid) }
  }

  // -> true if saved (false when full: MAX_SONGS).
  save() {
    const song = cleanSong(this.draftSong())
    if (!song) return false
    const i = this.data.list.findIndex((x) => x.id === song.id)
    if (i < 0 && this.data.list.length >= MAX_SONGS) {
      this._toast('smFull', { n: MAX_SONGS })
      return false
    }
    if (i < 0) this.data.list.push(song)
    else this.data.list[i] = song
    saveSongs(this.data)
    this.draft.saved = true
    this.draft.name = song.name
    this._refreshJukebox()
    return true
  }

  remove(id) {
    this.data.list = this.data.list.filter((x) => x.id !== id)
    if (this.data.jukebox === id) this.data.jukebox = ''
    if (this.data.boombox === id) this.data.boombox = ''
    saveSongs(this.data)
    if (this.party?.song.id === id) this.stopParty()
    this._refreshJukebox()
  }

  // Use as the camp song / Boombox song (toggles). Saves the draft first.
  setUse(kind, on) {
    if (on && !this.save()) return false
    this.data[kind] = on ? this.draft.id : ''
    saveSongs(this.data)
    this._refreshJukebox()
    return true
  }

  _refreshJukebox() {
    this._playingKey = '' // pick again next update
  }

  _toast(key, vars) {
    this.s?._message?.(t(key, vars), 2.5)
  }

  // --- online: share with friends ---

  async share() {
    const game = this.game
    const uid = game?._cloudUid
    if (!uid) return this._toast('smSignIn'), false
    if (!this.save()) return false
    const song = cleanSong(this.draftSong())
    try {
      await backend(game).saveSong(uid, { ...song, nickname: String(game.settings?.nickname || 'Survivor').slice(0, 24) || 'Survivor' })
      try { localStorage.setItem('gayz-song-shared', song.id) } catch { /* storage full */ }
      this._toast('smShared', { name: song.name })
      return true
    } catch {
      this._toast('smShareFailed')
      return false
    }
  }

  async unshare() {
    const game = this.game
    const uid = game?._cloudUid
    if (!uid) return this._toast('smSignIn'), false
    try {
      await backend(game).deleteSong(uid)
      try { localStorage.removeItem('gayz-song-shared') } catch { /* blocked */ }
      this._toast('smUnshared')
      return true
    } catch {
      this._toast('smShareFailed')
      return false
    }
  }

  sharedId() {
    try { return localStorage.getItem('gayz-song-shared') || '' } catch { return '' }
  }

  // --- server: play for everyone ---

  startParty() {
    if (!this.s?.net || !this.group) return false
    if (!this.save()) return false
    const song = cleanSong(this.draftSong())
    this._partyN++
    this.party = { n: this._partyN, song, left: PARTY_S }
    this._toast('smPartyOn', { name: song.name })
    this._refreshJukebox()
    return true
  }

  stopParty() {
    if (!this.party) return
    this.party = null
    this._refreshJukebox()
  }

  // What PlayNet sends with my state while my song plays for everyone.
  netState() {
    if (!this.party || !this.spot) return null
    const m = this._mid()
    return { n: this.party.n, g: this.party.song.g, b: this.party.song.bpm, i: this.party.song.inst, x: +m.x.toFixed(2), z: +m.z.toFixed(2) }
  }

  // Another player's `sm` from a sync (cleanSm is run here too).
  remote(pid, sm, { muted = false } = {}) {
    const c = cleanSm(sm)
    if (!c || muted) {
      if (this.remotes.delete(pid)) this._refreshJukebox()
      return
    }
    const had = this.remotes.get(pid)
    if (this._seen.get(pid) !== c.n) {
      this._seen.set(pid, c.n)
      this.remotes.set(pid, { sm: c, at: this._time })
      this._refreshJukebox()
    } else if (had) {
      had.sm = c
    }
  }

  forget(pid) {
    this._seen.delete(pid)
    if (this.remotes.delete(pid)) this._refreshJukebox()
  }

  // Which song the jukebox plays now: the newest server song, else mine
  // for everyone, else my camp song. -> { key, song, x, z } or null.
  _want() {
    let best = null
    for (const [pid, r] of this.remotes) if (!best || r.at > best.r.at) best = { pid, r }
    if (best) {
      const sm = best.r.sm
      return { key: `r${best.pid}:${sm.n}`, song: { id: 'party', name: 'party', bpm: sm.b, inst: sm.i, g: sm.g }, x: sm.x, z: sm.z }
    }
    if (!this.spot) return null
    const m = this._mid()
    if (this.party) return { key: `p${this.party.n}`, song: this.party.song, x: m.x, z: m.z }
    const mine = this._find(this.data.jukebox)
    return mine ? { key: `j${mine.id}:${mine.g}:${mine.bpm}:${mine.inst}`, song: mine, x: m.x, z: m.z } : null
  }

  update(dt) {
    this._time += dt
    if (this.party) {
      this.party.left -= dt
      if (this.party.left <= 0) this.stopParty()
    }
    if (!this.group) return
    const want = this._want()
    // The Song Maker's own Play, the Dance-Off and party modes go first.
    const quiet = !!(this.preview.playing || this.s?.dance?.on || this.s?.party?.sky || this.s?.dead)
    const cam = this.camp.bm.camera.position
    const d = want ? Math.hypot(cam.x / this.B - want.x, cam.z / this.B - want.z) : Infinity
    const vol = quiet ? 0 : volumeAt(d)
    if (!want || vol <= 0) {
      if (this.player.playing) this.player.stop()
      this._playingKey = ''
    } else if (this._playingKey !== want.key || !this.player.playing) {
      this.player.play(want.song, { volume: vol })
      this._playingKey = want.key
    } else {
      this.player.setVolume(vol)
    }
    // The lights dance while it plays.
    const on = this.player.playing || this.preview.playing
    const beat = (this._time * 4) | 0
    for (let i = 0; i < this._lights.length; i++) {
      const c = this._lights[i].material.color
      c.setHex(LIGHT_COLORS[(i + (on ? beat : 0)) % LIGHT_COLORS.length])
      if (!on) c.multiplyScalar(0.55)
    }
    if (this._note) {
      this._note.visible = on
      if (on) this._note.position.y = (1.55 + 0.12 * Math.sin(this._time * 5)) * this.B
    }
    if (this.screen?.paintPlayhead) this.screen.paintPlayhead()
  }

  // --- the screen ---

  open() {
    this.data = loadSongs()
    if (!this.draft) {
      const first = this._find(this.data.jukebox) || this.data.list[0]
      this.draft = first ? this._draftFrom(first) : this._blank()
    }
    const st = {}
    this.screen = st
    openScreen(this.s, {
      title: t('smTitle'),
      wide: true,
      onClose: () => {
        this.preview.stop()
        if (this.screen === st) this.screen = null
      },
      build: (body) => {
        st.body = body
        this._buildScreen(st, body)
      },
    })
  }

  _btn(cls, text, onClick) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = cls
    b.textContent = text
    b.addEventListener('click', onClick)
    return b
  }

  _buildScreen(st, body) {
    body.classList.add('sm-body')
    body.textContent = ''
    const d = this.draft
    const rerender = () => this._buildScreen(st, body)

    // Songs: one chip each, then New and Example.
    const songs = document.createElement('div')
    songs.className = 'sm-songs'
    for (const song of this.data.list) {
      const tags = [song.id === this.data.jukebox ? '♪' : '', song.id === this.data.boombox ? '♫' : ''].filter(Boolean).join(' ')
      const b = this._btn('sm-chip', tags ? `${song.name} ${tags}` : song.name, () => {
        this.draft = this._draftFrom(song)
        st.custom = false
        if (this.preview.playing) this.preview.play(this.draftSong())
        rerender()
      })
      b.setAttribute('aria-pressed', String(song.id === d.id))
      songs.append(b)
    }
    const full = this.data.list.length >= MAX_SONGS
    const add = this._btn('sm-chip sm-new', t('smNew'), () => {
      this.draft = this._blank()
      st.custom = false
      this.preview.stop()
      rerender()
    })
    add.disabled = full
    const ex = this._btn('sm-chip sm-new', t('smExample'), () => {
      const e = exampleSong(t('smExampleName'))
      this.draft = { ...this._draftFrom(e), saved: false }
      st.custom = false
      if (this.preview.playing) this.preview.play(this.draftSong())
      rerender()
    })
    ex.disabled = full
    songs.append(add, ex)

    // Name, tempo, sound.
    const opts = document.createElement('div')
    opts.className = 'sm-opts'
    const name = document.createElement('input')
    name.type = 'text'
    name.className = 'nickname-input sm-name'
    name.maxLength = NAME_MAX
    name.value = d.name
    name.setAttribute('aria-label', t('smName'))
    name.placeholder = t('smName')
    name.addEventListener('input', () => { d.name = name.value; d.saved = false; paintSave() })
    name.addEventListener('keydown', (e) => e.stopPropagation())
    opts.append(name)

    const tempo = document.createElement('div')
    tempo.className = 'sm-row'
    const tLabel = document.createElement('span')
    tLabel.className = 'sm-label'
    tLabel.textContent = t('smTempo')
    tempo.append(tLabel)
    const preset = TEMPOS.some(([, bpm]) => bpm === d.bpm)
    const custom = !!st.custom || !preset
    for (const [id, bpm] of TEMPOS) {
      const b = this._btn('sm-pill', t(`smTempo_${id}`), () => { d.bpm = bpm; st.custom = false; changed(); rerender() })
      b.setAttribute('aria-pressed', String(!custom && d.bpm === bpm))
      tempo.append(b)
    }
    const cb = this._btn('sm-pill', t('smTempo_custom'), () => { st.custom = true; rerender() })
    cb.setAttribute('aria-pressed', String(custom))
    tempo.append(cb)
    if (custom) {
      const n = document.createElement('input')
      n.type = 'number'
      n.className = 'nickname-input sm-bpm'
      n.min = String(BPM_MIN)
      n.max = String(BPM_MAX)
      n.value = String(d.bpm)
      n.setAttribute('aria-label', t('smBpm', { min: BPM_MIN, max: BPM_MAX }))
      n.title = t('smBpm', { min: BPM_MIN, max: BPM_MAX })
      n.addEventListener('keydown', (e) => e.stopPropagation())
      n.addEventListener('change', () => { d.bpm = clampBpm(n.value); n.value = String(d.bpm); changed() })
      tempo.append(n)
    }
    opts.append(tempo)

    const inst = document.createElement('div')
    inst.className = 'sm-row'
    const iLabel = document.createElement('span')
    iLabel.className = 'sm-label'
    iLabel.textContent = t('smSound')
    inst.append(iLabel)
    for (const id of INSTS) {
      const b = this._btn('sm-pill', t(`smInst_${id}`), () => { d.inst = id; changed(); rerender() })
      b.setAttribute('aria-pressed', String(d.inst === id))
      inst.append(b)
    }
    opts.append(inst)

    // The grid: a label and 16 squares per row; drag to paint.
    const grid = document.createElement('div')
    grid.className = 'sm-grid'
    grid.style.gridTemplateColumns = `auto repeat(${STEPS}, 1fr)`
    const cells = []
    for (let r = 0; r < ROWS; r++) {
      const id = ROW_IDS[r]
      const lab = document.createElement('span')
      lab.className = `sm-rowname sm-k-${id[0] === 'n' ? 'note' : id}`
      lab.textContent = id[0] === 'n' ? NOTE_NAMES[Number(id[1])] : t(`smRow_${id}`)
      grid.append(lab)
      cells.push([])
      for (let s = 0; s < STEPS; s++) {
        const c = document.createElement('button')
        c.type = 'button'
        c.className = `sm-cell sm-k-${id[0] === 'n' ? 'note' : id === 'bass' ? 'bass' : 'drum'}${Math.floor(s / 4) % 2 ? ' odd' : ''}`
        c.dataset.r = String(r)
        c.dataset.s = String(s)
        c.setAttribute('aria-label', `${lab.textContent} ${s + 1}`)
        c.setAttribute('aria-pressed', String(isOn(d.grid, r, s)))
        grid.append(c)
        cells[r].push(c)
      }
    }
    let paint = null // true = turning on, false = off, null = not dragging
    const hit = (el) => {
      if (!el?.classList?.contains('sm-cell')) return
      const r = Number(el.dataset.r)
      const s = Number(el.dataset.s)
      if (paint === null) paint = !isOn(d.grid, r, s)
      if (isOn(d.grid, r, s) === paint) return
      toggle(d.grid, r, s, paint)
      el.setAttribute('aria-pressed', String(paint))
      changed()
    }
    grid.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('.sm-cell')
      if (!el) return
      e.preventDefault()
      paint = null
      hit(el)
      // A touch sticks to the first square; let it go so dragging paints.
      try { el.releasePointerCapture?.(e.pointerId) } catch { /* fine */ }
    })
    grid.addEventListener('pointermove', (e) => {
      if (paint === null || !e.buttons) return
      hit(document.elementFromPoint(e.clientX, e.clientY))
    })
    const endPaint = () => { paint = null }
    grid.addEventListener('pointerup', endPaint)
    grid.addEventListener('pointercancel', endPaint)
    grid.addEventListener('pointerleave', endPaint)
    // Keyboard: Enter/Space on a focused square still toggles it.
    grid.addEventListener('click', (e) => {
      if (e.detail !== 0) return
      const el = e.target.closest('.sm-cell')
      if (!el) return
      paint = null
      hit(el)
      paint = null
    })

    // Play / Save / Clear / Delete.
    const btns = document.createElement('div')
    btns.className = 'sm-btns'
    const play = this._btn('camp-screen-btn sm-play', '', () => {
      if (this.preview.playing) this.preview.stop()
      else if (isEmpty(d.grid)) this._toast('smEmpty')
      else this.preview.play(this.draftSong())
      paintPlay()
    })
    const save = this._btn('camp-screen-btn sm-save', '', () => {
      if (this.save()) rerender()
    })
    const clear = this._btn('camp-screen-btn sm-clear', t('smClear'), () => {
      d.grid = emptyGrid()
      for (const row of cells) for (const c of row) c.setAttribute('aria-pressed', 'false')
      changed()
    })
    const del = this._btn('camp-screen-btn sm-delete', t('smDelete'), () => {
      if (!st.sure) {
        st.sure = true
        del.textContent = t('smDeleteSure')
        setTimeout(() => {
          if (!del.isConnected) return
          st.sure = false
          del.textContent = t('smDelete')
        }, 3000)
        return
      }
      st.sure = false
      this.remove(d.id)
      this.preview.stop()
      const next = this.data.list[0]
      this.draft = next ? this._draftFrom(next) : this._blank()
      rerender()
    })
    del.hidden = !d.saved
    btns.append(play, save, clear, del)

    // Uses for a saved song.
    const uses = document.createElement('div')
    uses.className = 'sm-uses'
    const useBtn = (kind, onKey, offKey) => {
      const on = this.data[kind] === d.id && d.saved
      const b = this._btn('sm-pill', t(on ? offKey : onKey), () => {
        if (this.setUse(kind, !on)) rerender()
      })
      b.setAttribute('aria-pressed', String(on))
      return b
    }
    uses.append(useBtn('jukebox', 'smUseJukebox', 'smStopJukebox'), useBtn('boombox', 'smUseBoombox', 'smStopBoombox'))
    const shared = this.sharedId() === d.id && d.saved
    const sh = this._btn('sm-pill', t(shared ? 'smUnshare' : 'smShare'), async () => {
      sh.disabled = true
      if (shared ? await this.unshare() : await this.share()) rerender()
      else sh.disabled = false
    })
    sh.setAttribute('aria-pressed', String(shared))
    sh.dataset.online = '1'
    uses.append(sh)
    if (this.s?.net) {
      const mine = this.party?.song.id === d.id
      const pb = this._btn('sm-pill', t(mine ? 'smPartyStop' : 'smParty'), () => {
        if (mine) this.stopParty()
        else this.startParty()
        rerender()
      })
      pb.setAttribute('aria-pressed', String(mine))
      uses.append(pb)
    }
    const note = document.createElement('p')
    note.className = 'camp-screen-note'
    note.textContent = t('smNote', { r: HEAR_R })

    body.append(songs, opts, grid, btns, uses, note)

    const paintPlay = () => {
      play.textContent = t(this.preview.playing ? 'smStop' : 'smPlay')
    }
    const paintSave = () => {
      save.textContent = t(d.saved ? 'smSaved' : 'smSave')
      save.disabled = d.saved
    }
    const changed = () => {
      d.saved = false
      paintSave()
      if (this.preview.playing) this.preview.swap(this.draftSong())
    }
    let lastStep = -2
    st.paintPlayhead = () => {
      const step = this.preview.playing ? this.preview.heardStep() : -1
      if (step === lastStep) return
      lastStep = step
      for (const row of cells) for (let s = 0; s < STEPS; s++) row[s].classList.toggle('now', s === step)
      if (!this.preview.playing) paintPlay()
    }
    paintPlay()
    paintSave()
  }

  // Tests / leaving camp.
  dispose() {
    if (this.screen) closeScreen(false)
    this.screen = null
    this.preview.stop()
    this.player.stop()
    this.party = null
    this.remotes.clear()
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      for (const m of [].concat(o.material)) {
        m.map?.dispose?.()
        m.dispose()
      }
    })
    this.group = null
  }
}

// --- a friend's song (FriendMail's Hear Song button, CampRaid) ---

let _friendPlayer = null
let _friendUid = ''

// Plays (or stops) a friend's shared song. -> 'playing' | 'stopped' | 'none' | 'error'.
export async function toggleFriendSong(game, uid, name) {
  const toast = (key, vars) => game?._showHomepageToast?.(t(key, vars))
  if (_friendPlayer?.playing && _friendUid === uid) {
    stopFriendSong()
    return 'stopped'
  }
  stopFriendSong()
  if (!game?._cloudUid) return toast('smSignIn'), 'error'
  let song
  try {
    song = cleanSong(await backend(game).fetchSong(uid))
  } catch {
    return toast('smShareFailed'), 'error'
  }
  if (!song) return toast('smFriendNone', { name }), 'none'
  _friendPlayer = new SongPlayer()
  _friendUid = uid
  _friendPlayer.onEnd = () => { _friendUid = '' }
  _friendPlayer.play(song, { volume: 0.9, loops: 4 })
  toast('smFriendPlaying', { name, song: song.name })
  return 'playing'
}

export function stopFriendSong() {
  _friendPlayer?.stop()
  _friendPlayer = null
  _friendUid = ''
}

// A friend's song for their camp raid (CampRaid.js). -> a SongPlayer or null.
export async function playRaidSong(game, uid) {
  try {
    const song = cleanSong(await backend(game).fetchSong(uid))
    if (!song) return null
    const p = new SongPlayer()
    p.play(song, { volume: 0.55 })
    return p
  } catch {
    return null
  }
}

// For tests driving the built game (`camp.jukebox.lib`).
CampJukebox.prototype.lib = { HEAR_R, PARTY_S, volumeAt, MAX_SONGS, toggleFriendSong, stopFriendSong, song: { SONGS_KEY, STEPS, ROWS, packGrid, unpackGrid, cleanSong, cleanSm, danceChart, exampleSong, loadSongs, boomboxSong } }
