// Game Replay in 3D (2026-12-20, the owner's bigger-features list, idea 10).
// The Console's Replays tab opens the game at /?replay=PASS; the pass is
// traded once for the game's moments (api/_lib/replays.js, one every half
// second: where each player and zombie was). The game then starts on its
// own - no zombies of its own, counting for nothing (BuildSurvival
// `theater`, _report) - on the same land, and plays the moments back:
// the zombies through the same code a server's guests use
// (_applyZombieSnapshot / _updateMirroredZombies), the players as plain
// people with their name over them. You watch in Spectate: fly around, or
// E to see through each player's eyes (PlaySpectate._players asks here).
//
// The bar: play / pause, speed, back and forward 10 s, a slider for the
// whole thing, and Leave (back to the homepage). Keys: P, comma / full
// stop, the left and right arrows.
import { dateLang, t } from './i18n.js'
import { makePerson, disposePerson } from './NpcPeople.js'
import { reloadPage } from './reloadPage.js'

const SPEEDS = [0.5, 1, 2, 4]
const JUMP_S = 10

// ?replay=PASS: watch it once the game has loaded (Game.js), and take
// the pass out of the address bar.
export async function replayFromLink(game) {
  let pass = null
  try {
    pass = new URLSearchParams(location.search).get('replay')
    if (pass) {
      const url = new URL(location.href)
      url.searchParams.delete('replay')
      history.replaceState(history.state, '', url.pathname + url.search + url.hash)
    }
  } catch { /* no URL */ }
  if (!pass || !/^[A-Za-z0-9_-]{24}$/.test(pass)) return
  let data = null
  try {
    const res = await fetch('/api/live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'replay', ticket: pass }) })
    data = await res.json().catch(() => null)
  } catch { /* offline */ }
  if (!data?.ok || !Array.isArray(data.frames) || data.frames.length < 2) {
    game._showHomepageToast?.(t('replayGone'))
    return
  }
  game._closeAllMenuPanels?.()
  game._couchNext = false
  game._enterBuildMode({ map: 'map3', play: true, replay: data })
}

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export class ReplayTheater {
  constructor(s, data) {
    this.s = s
    this.frames = data.frames
    this.name = String(data.name || '')
    this.t0 = this.frames[0].at
    this.len = Math.max(0.5, (this.frames[this.frames.length - 1].at - this.t0) / 1000)
    this.time = 0
    this.playing = true
    this.speed = 1
    this.idx = -1
    this._snap = true
    this.people = new Map() // their id -> { person, x, y, z, yaw, tx, ty, tz, tyaw, dead }
    this._barAt = 0
    // No gun, hotbar or health of my own while watching.
    s.bm.tryMode.hideGun = true
    document.body.classList.add('watching-replay')
    this._ui()
    this._onKey = (e) => this._key(e)
    window.addEventListener('keydown', this._onKey)
  }

  // For Spectate's "watch a player" (E).
  watchList() {
    return [...this.people.values()].filter((q) => !q.dead).map((q) => ({ x: q.x, y: q.y, z: q.z, yaw: q.yaw }))
  }

  update(dt) {
    const s = this.s
    if (!s.spectating && !s.dead && !s.bm.menuOpen) {
      s.bm.spectate.enter()
      // The first time: start where the first player was.
      if (this._first === undefined) {
        this._first = true
        const p = Object.values(this.frames[0].p || {})[0]
        if (p) s.bm.camera.position.set(p[0] * s.B, (p[1] + 8) * s.B, (p[2] + 8) * s.B)
      }
    }
    if (this.playing) {
      this.time += dt * this.speed
      if (this.time >= this.len) {
        this.time = this.len
        this.playing = false
      }
    }
    const at = this.t0 + this.time * 1000
    let i = Math.max(0, this.idx)
    if (this.frames[i].at > at) i = 0
    while (i + 1 < this.frames.length && this.frames[i + 1].at <= at) i++
    if (i !== this.idx) this._apply(i)
    const k = this._snap ? 1 : 1 - Math.exp(-8 * dt * Math.max(1, this.speed))
    this._snap = false
    const B = s.B
    for (const q of this.people.values()) {
      q.x += (q.tx - q.x) * k
      q.y += (q.ty - q.y) * k
      q.z += (q.tz - q.z) * k
      let dr = q.tyaw - q.yaw
      dr = Math.atan2(Math.sin(dr), Math.cos(dr))
      q.yaw += dr * k
      q.person.group.position.set(q.x * B, q.y * B, q.z * B)
      q.person.group.rotation.y = q.yaw + Math.PI
      q.person.group.visible = !q.dead
    }
    this._barAt -= dt
    if (this._barAt <= 0) {
      this._barAt = 0.25
      this._drawBar()
    }
  }

  // One moment: the zombies and the players where they were.
  _apply(i) {
    const s = this.s
    this.idx = i
    const f = this.frames[i]
    const zs = {}
    for (const [id, x, y, z, r, hp, max, boss, k] of f.z || []) zs[`z${id}`] = { x, y, z, r, hp, max, boss: !!boss, ...(k ? { k } : {}) }
    // (My own wave stays as it is: nothing is paid for the replay's waves.)
    s._applyZombieSnapshot(zs, s.wave)
    this.wave = f.w || 0
    const seen = new Set()
    for (const [pid, [x, y, z, yaw, dead, nick]] of Object.entries(f.p || {})) {
      seen.add(pid)
      let q = this.people.get(pid)
      if (!q) {
        q = { person: makePerson(s, { x, y, z }, nick), x, y, z, yaw }
        this.people.set(pid, q)
      }
      Object.assign(q, { tx: x, ty: y, tz: z, tyaw: yaw, dead: !!dead })
      if (this._snap) Object.assign(q, { x, y, z, yaw })
    }
    for (const [pid, q] of this.people) {
      if (seen.has(pid)) continue
      disposePerson(q.person)
      this.people.delete(pid)
    }
  }

  // Jump to a time (seconds from the start): the zombies start over there.
  seek(time) {
    const s = this.s
    this.time = Math.max(0, Math.min(this.len, time))
    for (const z of s.zombies) s._removeZombie(z)
    s.zombies = []
    this.idx = -1
    this._snap = true
    if (this.time >= this.len) this.playing = false
    this._barAt = 0
  }

  toggle() {
    if (!this.playing && this.time >= this.len) this.seek(0)
    this.playing = !this.playing
    this._barAt = 0
  }

  faster(dir) {
    const i = SPEEDS.indexOf(this.speed)
    this.speed = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i + dir))]
    this._barAt = 0
  }

  _key(e) {
    if (!this.s.active || e.repeat || e.target?.closest?.('input, textarea, select')) return
    if (e.code === 'KeyP') this.toggle()
    else if (e.code === 'Comma') this.faster(-1)
    else if (e.code === 'Period') this.faster(1)
    else if (e.code === 'ArrowLeft') this.seek(this.time - JUMP_S)
    else if (e.code === 'ArrowRight') this.seek(this.time + JUMP_S)
    else return
    this._drawBar()
  }

  _ui() {
    const el = document.createElement('div')
    el.id = 'replay-theater'
    el.className = 'owner-aim'
    el.innerHTML = `
      <div class="owner-aim-bar replay-bar">
        <b class="replay-what" aria-live="polite"></b>
        <input type="range" class="replay-slider" min="0" step="0.5" />
        <div class="replay-btns">
          <button type="button" data-rp="back"></button>
          <button type="button" data-rp="play"></button>
          <button type="button" data-rp="fwd"></button>
          <button type="button" data-rp="speed"></button>
          <button type="button" data-rp="leave"></button>
        </div>
        <span class="god-hand-keys"></span>
      </div>`
    el.querySelector('.god-hand-keys').textContent = t('replayKeys')
    el.querySelector('[data-rp="back"]').textContent = t('replayBack')
    el.querySelector('[data-rp="fwd"]').textContent = t('replayFwd')
    el.querySelector('[data-rp="leave"]').textContent = t('replayLeave')
    const slider = el.querySelector('.replay-slider')
    slider.max = String(this.len)
    slider.setAttribute('aria-label', t('replaySlider'))
    slider.addEventListener('input', () => this.seek(Number(slider.value)))
    el.addEventListener('click', (e) => {
      const act = e.target.closest('[data-rp]')?.dataset.rp
      if (act === 'play') this.toggle()
      else if (act === 'back') this.seek(this.time - JUMP_S)
      else if (act === 'fwd') this.seek(this.time + JUMP_S)
      else if (act === 'speed') this.faster(SPEEDS.indexOf(this.speed) === SPEEDS.length - 1 ? -SPEEDS.length : 1)
      else if (act === 'leave') this.leave()
      this._drawBar()
    })
    document.body.appendChild(el)
    this._el = el
    this._drawBar()
  }

  _drawBar() {
    const el = this._el
    if (!el) return
    const when = new Date(this.t0 + this.time * 1000).toLocaleTimeString(dateLang(), { hour: 'numeric', minute: '2-digit', second: '2-digit' })
    el.querySelector('.replay-what').textContent = t('replayWhat', { name: this.name || t('replayGame'), time: `${clock(this.time)} / ${clock(this.len)}`, when, wave: this.wave || 0 })
    el.querySelector('[data-rp="play"]').textContent = this.playing ? t('theaterPause') : t('theaterPlay')
    el.querySelector('[data-rp="speed"]').textContent = `${this.speed}x`
    const slider = el.querySelector('.replay-slider')
    if (document.activeElement !== slider) slider.value = String(this.time)
  }

  // Back to the homepage (a fresh page: nothing of the replay is kept).
  leave() {
    this._leaving = true
    reloadPage()
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey)
    for (const q of this.people.values()) disposePerson(q.person)
    this.people.clear()
    this._el?.remove()
    this._el = null
    this.s.bm.tryMode.hideGun = false
    document.body.classList.remove('watching-replay')
    // The game was left some other way (the pause menu): the homepage too.
    if (!this._leaving) this.leave()
  }
}
