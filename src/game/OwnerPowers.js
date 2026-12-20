// Owner powers in the game (2026-11-15, Gaymi: "give bigger and more
// admin powers"). Only for the owner dropped into a server (OwnerDropIn.js,
// visible or invisible): a gold crown button (and the \ key) opens the
// Owner menu -
//   Players: Go to (fly right over them), Bring (pulls them to you),
//            Freeze / Unfreeze (they can look round but not move)
//   Give:    any currency (Currencies.js) and a skin to one player
//   Zombies: a horde of 5 / 10 / 20 or a boss next to you, or clear them all
//   Sky:     day or night, and the weather
//   Announce: a big message on everyone's screen
//   Laws:    gravity, jump, speeds, player size, one-hit zombies, nobody
//            gets hurt - for this server (ServerLaws.js)
//   God Hand: grab, carry and throw things (GodHand.js)
//   City Builder: buildings, blocks, knock down, copy, undo (CityBuilder.js)
//   Rewind:  the city, the wave and where everyone was, minutes ago
//   Shows:   plays a show made in the owner's tools (Shows.js)
//   Be the Monster: plays as one of the zombies or bosses (BeMonster.js)
//   Waves:   the zombies of each wave, written by the owner (WavePlans.js)
//   Zones, characters, votes: Zones.js, Talkers.js, CrowdVote.js
//   Bosses, portals, missions: BossPlans.js, Portals.js, Missions.js
//   Close the server: everyone in it is sent back to the homepage
// The server only takes these from a player it marked as the owner
// (api/_lib/ownerPowers.js); this file also does what lands on everyone
// else's side (being pulled, frozen, given a gift, the announcement) and
// on the host's (the zombies and sky - the others see them through it).
import { t } from './i18n.js'
import { MARKET_SKINS } from './MarketSkins.js'
import { receiveGift } from './LiveConfig.js'
import { CURRENCIES, CURRENCY_MAX } from './Currencies.js'
import { GodHand, applyGod, godDrop } from './GodHand.js'
import { LAW_LIMITS, LAW_PICKS, LAW_FLAGS, LAW_MINUTES, LAW_MINUTES_MAX, cleanLaws } from './ServerLaws.js'
import { addChatSystemLine } from './ChatUI.js'
import { CityBuilder, CITY_BLOCKS, backToWave, citySide, goBack } from './CityBuilder.js'
import { AREA_SIZES, BLOCK_SIZES, BUILDINGS, FILL_MAX, REWIND_MAX, REWIND_MINUTES, SIDE_MAX } from './CityOps.js'
import { READY_SHOWS } from './Shows.js'
import { BeMonster, MONSTER_HP, MONSTER_HP_MAX, MONSTER_PICKS, applyMonster, monsterBite, newMonster } from './BeMonster.js'
import { READY_WAVES, playsWaves, setPlan } from './WavePlans.js'
import { applyExtras, zoneUnder } from './LiveExtras.js'
import { ZONE_KINDS, ZONE_MINUTES, ZONE_MINUTES_MAX, ZONE_SIDE_MAX, ZONE_SIDE_MIN, ZONE_SIZES } from './Zones.js'
import { READY_TALKERS, TALKER_LINE_MAX } from './Talkers.js'
import { VOTE_EVERY, VOTE_EVERY_HI, VOTE_EVERY_LO } from './CrowdVote.js'
import { READY_BOSSES } from './BossPlans.js'
import { dropBosses, spawnBoss } from './BossMoves.js'
import { PORTAL_MINUTES, PORTAL_MINUTES_MAX, PORTAL_WORLDS } from './Portals.js'
import { worldWorks } from './LivePortals.js'
import { READY_MISSIONS } from './Missions.js'

// The same lists the server checks (api/_lib/ownerPowers.js).
export const HORDE_SIZES = [5, 10, 20]
export const OWNER_WEATHERS = ['clear', 'lightRain', 'thunderstorm', 'lightSnow', 'blizzard', 'fog', 'heatwave', 'sandstorm']
const GIFT_SKINS = [{ id: 'gaygarx', name: 'GaygarX' }, ...MARKET_SKINS.map((k) => ({ id: k.id, name: k.name }))]
export const OWNER_KEY = 'Backslash'
const ANN_SECONDS = 8

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

// --- Everyone's side (PlayNet._apply) ---

// What the server handed this player: queued orders, frozen or not, the
// announcement, and (the host) the zombie / sky orders.
export function applyOwnerDeliveries(net, res) {
  const s = net.survival
  if (!s?.active) return
  for (const c of res.oq || []) {
    if (c.k === 'tp') pullHere(s, c)
    else if (c.k === 'give') receiveGift(net.game, c, c.boss ? 'bossPrize' : c.mission ? 'missionPrize' : c.talker ? 'talkerGiftGot' : 'ownerGiftGot')
    else if (c.k === 'fly') godDrop(s, c)
    else if (c.k === 'back') goBack(s, c)
  }
  const frozen = res.frz === 1
  if (frozen !== !!s.adminFrozen) {
    s.adminFrozen = frozen
    if (frozen) {
      s.kart?.leave()
      s.vehicles?.leave(true)
    }
    s._message(t(frozen ? 'ownerFrozenYou' : 'ownerUnfrozenYou'), 3)
  }
  if (res.ann && res.ann.n !== net._annN) {
    net._annN = res.ann.n
    showAnnouncement(String(res.ann.text || ''))
  }
  if (net.isHost) for (const c of res.hq || []) hostOrder(net, s, c)
  applyGod(s, res.god || null)
  if (net.isHost) applyMonster(s, res.mon || null)
  applyWaves(net, s, res.waves || null)
  applyLaws(net, s, res.laws || null)
  applyExtras(net, s, res)
}

// The owner's waves began or stopped: everyone is told, the host plays them.
function applyWaves(net, s, waves) {
  const n = waves?.n || 0
  if (n !== (net._wavesN || 0)) {
    net._wavesN = n
    if (playsWaves(s)) s._message(waves ? t('wavesNew', { name: String(waves.name || '') }) : t('wavesOver'), 5)
  }
  if (!net.isHost) return
  if (!waves) {
    if (s.wavePlan) setPlan(s, net, null)
  } else if (waves.waves) {
    net._planN = n
    setPlan(s, net, waves)
  }
}

// "Gravity x0.2 · One-hit zombies"
export function lawsText(laws) {
  const on = cleanLaws(laws) || {}
  return Object.entries(on).map(([id, v]) => (LAW_LIMITS[id] ? `${t(`law_${id}`)} x${v}` : t(`law_${id}`))).join(' · ')
}

// The server's laws changed (or ran out): everyone is told which.
function applyLaws(net, s, laws) {
  const was = s.laws
  s.laws = laws
  if ((laws?.n || 0) === (was?.n || 0)) return
  const text = laws ? t('lawsNow', { list: lawsText(laws) }) : t('lawsOver')
  s._message(text, 6)
  addChatSystemLine(net.game, laws && laws.left > 0 ? `${text} (${t('lawsMins', { n: Math.max(1, Math.round(laws.left / 60)) })})` : text)
}

// The owner pulled me over to them.
function pullHere(s, c) {
  const x = Number(c.x)
  const y = Number(c.y)
  const z = Number(c.z)
  if (![x, y, z].every(Number.isFinite)) return
  if (s.spectating) s.bm.spectate?.exit()
  s.kart?.leave()
  s.vehicles?.leave(true)
  s.passenger?.leave?.()
  // Standing on the ground under that spot (the owner may be flying).
  const gy = s._groundUnder(x + 1, y + 1, z)
  const tm = s.bm.tryMode
  tm.pos.set(x + 1, Number.isFinite(gy) ? gy : y, z)
  tm.vel?.set(0, 0, 0)
  s._message(t('ownerPulledYou'), 3)
}

// The host runs the zombies and sky for everyone.
function hostOrder(net, s, c) {
  // No spot (sent from the owner's tools): next to a random player.
  let spot = Number.isFinite(Number(c.x)) ? { x: Number(c.x), y: Number(c.y), z: Number(c.z) } : null
  if (!spot && (c.k === 'horde' || c.k === 'boss' || c.k === 'bigboss')) {
    const people = [s.bodyPos(), ...net.targets()]
    const p = people[Math.floor(Math.random() * people.length)]
    spot = { x: p.x, y: p.y, z: p.z }
  }
  if (c.k === 'fly') godDrop(s, c)
  else if (c.k === 'monster') newMonster(s, c, spot || s.bodyPos())
  else if (c.k === 'bite') monsterBite(s, c.id)
  else if (c.k === 'horde') {
    const n = HORDE_SIZES.includes(Number(c.n)) ? Number(c.n) : 5
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4
      const r = 4 + Math.random() * 4
      const x = spot.x + Math.cos(a) * r
      const z = spot.z + Math.sin(a) * r
      s._extraZombie(x, s._groundUnder(x, spot.y + 4, z), z)
    }
    s._message(t('ownerHordeComing'), 3)
  } else if (c.k === 'boss') {
    const x = spot.x + 5
    s._ownerBoss(x, s._groundUnder(x, spot.y + 4, spot.z), spot.z)
  } else if (c.k === 'bigboss') spawnBoss(s, c, spot)
  else if (c.k === 'bossOff') dropBosses(s, c.id)
  else if (c.k === 'clear') {
    s._ownerClearZombies()
  } else if (c.k === 'wave') {
    backToWave(s, Number(c.n))
  } else if (c.k === 'sky') {
    s.bm.sky?.ownerSet?.({ time: c.time, weather: c.weather })
  }
}

let annEl = null
let annTimer = 0
export function showAnnouncement(text) {
  if (!text) return
  if (!annEl) {
    annEl = document.createElement('div')
    annEl.id = 'owner-announcement'
    annEl.setAttribute('role', 'status')
    document.body.appendChild(annEl)
  }
  annEl.innerHTML = `<small>${esc(t('ownerAnnounceFrom'))}</small><b>${esc(text)}</b>`
  annEl.hidden = false
  clearTimeout(annTimer)
  annTimer = setTimeout(() => {
    annEl.hidden = true
  }, ANN_SECONDS * 1000)
}

// --- The owner's side ---

export class OwnerPanel {
  constructor(game, survival, net) {
    this.game = game
    this.s = survival
    this.net = net
    this.open = false
    this._frozen = new Set()
    this.hand = new GodHand(survival, net)
    this.city = new CityBuilder(survival, net)
    this.monster = new BeMonster(survival, net)
    this.shows = []
    this.plans = []
    this.waves = null
    this.characters = []
    this.bossPlans = []
    this.missions = []
    this.games = []
    this.door1 = null // Portals: where the first of two doors goes
    this.extras = null
    this.playing = null
    this.wantShows = false
    this._confirmClose = 0
    this._btn = document.createElement('button')
    this._btn.type = 'button'
    this._btn.id = 'owner-powers-btn'
    this._btn.title = t('ownerPanelTitle')
    this._btn.setAttribute('aria-label', t('ownerPanelTitle'))
    this._btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l4.5 4L12 4l4.5 8L21 8l-2 11H5z" fill="currentColor"/></svg>'
    this._btn.addEventListener('click', (e) => {
      e.stopPropagation()
      this.toggle()
    })
    document.body.appendChild(this._btn)
    this._el = document.createElement('div')
    this._el.id = 'owner-panel'
    this._el.style.display = 'none'
    this._el.addEventListener('click', (e) => this._onClick(e))
    // Custom picked in a list made by _picker: its number box shows.
    this._el.addEventListener('change', (e) => {
      if (e.target.dataset.custom !== undefined) this._el.querySelector(`#${e.target.id}-n`).hidden = e.target.value !== 'custom'
    })
    // Clicks in the menu never reach the game (no shots, no relock).
    this._el.addEventListener('pointerdown', (e) => e.stopPropagation())
    document.body.appendChild(this._el)
    this._refresh = setInterval(() => {
      this._dropAsMonster()
      if (this.open) this._renderWavesNow()
      if (this.open) this._renderExtras()
      if (this.open) this._renderPlayers()
      if (this.open) this._renderLawsNow()
      if (this.open) this._renderShowNow()
      if (this.open && (!this.s.active || this.net.closed)) this.close(false)
    }, 1000)
  }

  // Dropped in to be a monster: near a player, once everything's running.
  _dropAsMonster() {
    const want = this.game._dropMonster
    const s = this.s
    if (!want || !s.active || s.dead || (this.net.owner === 'ghost' && !s.spectating)) return
    const people = [...this.net.players.values()].filter((p) => p.seen && !p.dead)
    if (!people.length) return
    this.game._dropMonster = null
    if (!MONSTER_PICKS.includes(want.kind)) return
    const p = people[Math.floor(Math.random() * people.length)]
    const a = Math.random() * Math.PI * 2
    this.monster.become(want.kind, Math.max(1, want.hp), { x: p.x + Math.cos(a) * 8, y: p.y + 2, z: p.z + Math.sin(a) * 8 })
  }

  toggle() {
    if (this.open) this.close()
    else this.show()
  }

  show() {
    if (this.open || !this.s.active) return
    this.open = true
    this.wantShows = true
    this.s.bm._keys?.clear()
    if (document.pointerLockElement) document.exitPointerLock()
    this._render()
    this._el.style.display = 'flex'
  }

  close(relock = true) {
    if (!this.open) return
    this.open = false
    this._el.style.display = 'none'
    if (relock && this.s.active) {
      try { this.s.bm.renderer.domElement.requestPointerLock()?.catch(() => {}) } catch { /* not available */ }
    }
  }

  dispose() {
    this.close(false)
    clearInterval(this._refresh)
    this.hand.dispose()
    this.city.dispose()
    this.monster.dispose()
    this._btn.remove()
    this._el.remove()
  }

  // Where I am: the free camera while invisible, else my body.
  _spot() {
    const bm = this.s.bm
    if (this.s.spectating) {
      const B = this.s.B
      return { x: bm.camera.position.x / B, y: bm.camera.position.y / B - 1.6, z: bm.camera.position.z / B }
    }
    const p = bm.tryMode.pos
    return { x: p.x, y: p.y, z: p.z }
  }

  _send(cmd, withSpot = false) {
    this.net.ownerCommand(withSpot ? { ...cmd, ...this._spot() } : cmd)
    this.s._message(t('ownerSent'), 2)
  }

  // Fly right over a player.
  _goTo(pid) {
    const p = this.net.players.get(pid)
    if (!p) return
    const bm = this.s.bm
    const B = this.s.B
    if (this.s.spectating) {
      if (bm.spectate) bm.spectate._watch = -1
      bm.camera.position.set(p.x * B, (p.y + 4) * B, (p.z + 3) * B)
    } else {
      bm.tryMode.pos.set(p.x, p.y + 2.5, p.z)
      bm.tryMode.vel?.set(0, 0, 0)
    }
    this.close()
  }

  _onClick(e) {
    const b = e.target.closest('[data-act]')
    if (!b) {
      if (e.target === this._el) this.close()
      return
    }
    const act = b.dataset.act
    const pid = b.dataset.pid
    const q = (id) => this._el.querySelector(`#${id}`)
    if (act === 'close') this.close()
    else if (act === 'goto') this._goTo(pid)
    else if (act === 'pull') this._send({ k: 'pull', to: pid }, true)
    else if (act === 'freeze') {
      const on = !this._frozen.has(pid)
      if (on) this._frozen.add(pid)
      else this._frozen.delete(pid)
      this._send({ k: 'freeze', to: pid, on })
      this._renderPlayers()
    } else if (act === 'give') {
      const to = q('owner-give-to').value
      const amounts = Object.fromEntries(CURRENCIES.map(({ id }) => [id, Math.max(0, Math.floor(Number(q(`owner-give-${id}`).value) || 0))]))
      const skin = q('owner-give-skin').value
      if (!to || (!Object.values(amounts).some(Boolean) && !skin)) return this.s._message(t('ownerGiveEmpty'), 2)
      this._send({ k: 'give', to, ...amounts, skins: skin ? [skin] : [] })
    } else if (act === 'horde') this._send({ k: 'horde', n: Number(b.dataset.n) }, true)
    else if (act === 'boss') this._send({ k: 'boss' }, true)
    else if (act === 'clear') this._send({ k: 'clear' })
    else if (act === 'time') this._send({ k: 'sky', time: b.dataset.time })
    else if (act === 'weather') this._send({ k: 'sky', weather: q('owner-weather').value })
    else if (act === 'ann') {
      const input = q('owner-ann-text')
      const text = input.value.trim()
      if (!text) return
      this._send({ k: 'ann', text })
      input.value = ''
    } else if (act === 'city') this._startCity()
    else if (act === 'citystop') {
      this.city.toggle(false)
      this.close()
    } else if (act === 'cityundo') this.city.undo()
    else if (act === 'rewind') {
      const pick = q('owner-rewind')
      const n = q('owner-rewind-n')
      const mins = pick.value === 'custom' ? Number(n.value) : Number(pick.value)
      if (!(mins >= 1 && mins <= REWIND_MAX)) {
        n.focus()
        return this.s._message(t('lawsBadNumber', { lo: 1, hi: REWIND_MAX }), 3)
      }
      const on = (id) => q(`owner-rewind-${id}`).checked
      if (!on('city') && !on('wave') && !on('spots')) return
      this._send({ k: 'rewind', mins, city: on('city'), wave: on('wave'), spots: on('spots') })
    } else if (act === 'show') this._send({ k: 'show', id: q('owner-show').value })
    else if (act === 'showstop') this._send({ k: 'showStop' })
    else if (act === 'waves' || act === 'wavesnext') this._send({ k: 'waves', id: q('owner-waves').value, now: act === 'waves' })
    else if (act === 'wavesoff') this._send({ k: 'waves', id: null })
    else if (act === 'zone') {
      const k = q('owner-zone-kind').value
      const w = this._number('owner-zone-size', ZONE_SIDE_MIN, ZONE_SIDE_MAX)
      const how = ZONE_KINDS[k]
      const n = how ? this._number('owner-zone-n', how.lo, how.hi) : 1
      const mins = this._number('owner-zone-mins', 0, ZONE_MINUTES_MAX)
      if (w === null || n === null || mins === null) return
      this._send({ k: 'zone', zone: { ...this._spot(), k, w, d: w, n, round: q('owner-zone-round').checked ? 1 : 0 }, mins })
    } else if (act === 'zoneoff') {
      const at = this._spot()
      const z = zoneUnder(this.s, at.x, at.z)
      if (!z) return this.s._message(t('zoneNotIn'), 3)
      this._send({ k: 'zoneOff', id: z.id })
    } else if (act === 'zonesoff') this._send({ k: 'zoneOff' })
    else if (act === 'talker') {
      const id = q('owner-talker').value
      const c = this.characters.find((x) => x.id === id) || READY_TALKERS[id]
      if (c) this._send({ k: 'talker', talker: c }, true)
    } else if (act === 'say' || act === 'talkeroff') {
      const id = q('owner-talker-on').value
      if (!id) return this.s._message(t('talkerNone'), 3)
      if (act === 'talkeroff') return this._send({ k: 'talkerOff', id })
      const text = q('owner-say').value.trim()
      if (!text) return
      this._send({ k: 'say', id, text })
      q('owner-say').value = ''
    } else if (act === 'vote') this._send({ k: 'vote', surprise: 3 })
    else if (act === 'voteauto') {
      const every = this._number('owner-vote-every', VOTE_EVERY_LO, VOTE_EVERY_HI)
      if (every !== null) this._send({ k: 'voteAuto', every })
    } else if (act === 'votestop') this._send({ k: 'voteStop' })
    else if (act === 'bigboss') {
      const id = q('owner-bigboss').value
      const at = this._spot()
      const b = this.bossPlans.find((x) => x.id === id) || READY_BOSSES[id]
      if (b) this._send({ k: 'bigboss', boss: b, x: at.x + 6, y: at.y, z: at.z })
    } else if (act === 'bossoff') this._send({ k: 'bossOff' })
    else if (act === 'portal') this._portal(q('owner-portal').value)
    else if (act === 'portaloff') {
      const at = this._spot()
      const near = (this.extras?.portals || []).map((p) => ({ id: p.id, d: Math.min(...[p.a, p.b].filter(Boolean).map((d) => Math.hypot(d.x - at.x, d.z - at.z))) })).sort((a, b) => a.d - b.d)[0]
      if (!near || near.d > 8) return this.s._message(t('portalNotNear'), 3)
      this._send({ k: 'portalOff', id: near.id })
    } else if (act === 'portalsoff') this._send({ k: 'portalOff' })
    else if (act === 'mission' || act === 'missionat') {
      const id = q('owner-mission').value
      const m = this.missions.find((x) => x.id === id) || READY_MISSIONS[id]
      if (this.extras?.mission && !this.extras.mission.done) return this.s._message(t('missionOn'), 3)
      if (m) this._send({ k: 'mission', mission: m }, act === 'missionat')
    } else if (act === 'missionstop') this._send({ k: 'missionStop' })
    else if (act === 'monster') {
      const pick = q('owner-mon-hp')
      const n = q('owner-mon-hp-n')
      const hp = pick.value === 'custom' ? Number(n.value) : Number(pick.value)
      if (!(hp >= 1 && hp <= MONSTER_HP_MAX)) {
        n.focus()
        return this.s._message(t('lawsBadNumber', { lo: 1, hi: MONSTER_HP_MAX }), 3)
      }
      this._toolsOff()
      this.monster.become(q('owner-mon-kind').value, hp)
      this.close()
    } else if (act === 'monaim') {
      this._toolsOff()
      this.monster.takeOver(this.hand)
      this.close()
    } else if (act === 'monstop') {
      this.monster.stop()
      this.close()
    }
    else if (act === 'hand') {
      this.city.toggle(false)
      this.monster.stop(true)
      this.hand.toggle()
      this.close()
    } else if (act === 'laws') this._setLaws()
    else if (act === 'lawsoff') {
      this._send({ k: 'laws', laws: null })
      this._renderLaws(null)
    } else if (act === 'shut') {
      // Two clicks within 4 seconds: a slip doesn't close it.
      if (Date.now() - this._confirmClose > 4000) {
        this._confirmClose = Date.now()
        b.textContent = t('ownerCloseSure')
        return
      }
      this._send({ k: 'close' })
      this.close(false)
    }
  }

  _render() {
    const weathers = OWNER_WEATHERS.map((w) => `<option value="${w}">${esc(t(`buildWeather_${w}`))}</option>`).join('')
    const skins = GIFT_SKINS.map((k) => `<option value="${esc(k.id)}">${esc(k.name)}</option>`).join('')
    this._el.innerHTML = `
      <div class="build-share-box owner-box">
        <h2>${esc(t('ownerPanelTitle'))}</h2>
        <h3>${esc(t('ownerPlayers'))}</h3>
        <div id="owner-players" class="owner-list"></div>
        <h3>${esc(t('godHand'))}</h3>
        <div class="owner-row">
          <button type="button" data-act="hand" aria-pressed="${this.hand.on}">${esc(t(this.hand.on ? 'godStop' : 'godStart'))}</button>
          <p class="owner-hint">${esc(t('godHint'))}</p>
        </div>
        <h3>${esc(t('monTitle'))}</h3>
        <div class="owner-row">
          ${this.monster.on ? `<button type="button" data-act="monstop">${esc(t('monStop'))}</button>` : `<select id="owner-mon-kind" aria-label="${esc(t('monTitle'))}">${MONSTER_PICKS.map((id) => `<option value="${id}">${esc(t(`book_${id}`))}</option>`).join('')}</select>
          <select id="owner-mon-hp" aria-label="${esc(t('monTough'))}">${MONSTER_HP.map((n) => `<option value="${n}">${esc(t('monHp', { n }))}</option>`).join('')}<option value="custom">${esc(t('lawCustom'))}</option></select>
          <input type="number" id="owner-mon-hp-n" min="1" max="${MONSTER_HP_MAX}" step="1" placeholder="1-${MONSTER_HP_MAX}" aria-label="${esc(t('monTough'))}: ${esc(t('lawCustom'))}" hidden />
          <button type="button" data-act="monster">${esc(t('monGo'))}</button>
          <button type="button" data-act="monaim">${esc(t('monAim'))}</button>`}
        </div>
        <p class="owner-hint">${esc(t('monHint'))}</p>
        <h3>${esc(t('wavesTitle'))}</h3>
        <p id="owner-waves-now" class="owner-hint"></p>
        <div class="owner-row">
          <select id="owner-waves" aria-label="${esc(t('wavesTitle'))}"></select>
          <button type="button" data-act="waves">${esc(t('wavesStart'))}</button>
          <button type="button" data-act="wavesnext">${esc(t('wavesNext'))}</button>
          <button type="button" data-act="wavesoff">${esc(t('wavesNormal'))}</button>
        </div>
        <h3>${esc(t('zoneTitle'))}</h3>
        <div class="owner-row">
          <select id="owner-zone-kind" aria-label="${esc(t('zoneTitle'))}">${Object.keys(ZONE_KINDS).map((k) => `<option value="${k}">${esc(t(`zoneName_${k}`))}</option>`).join('')}</select>
          ${this._picker('owner-zone-size', t('zoneSize'), ZONE_SIZES.map((n) => [n, t('zoneBlocks', { n })]), ZONE_SIDE_MIN, ZONE_SIDE_MAX, 1, 20)}
          <span id="owner-zone-how" class="owner-row"></span>
          ${this._picker('owner-zone-mins', t('zoneTime'), [[0, t('zoneStay')], ...ZONE_MINUTES.map((n) => [n, t('lawsMins', { n })])], 1, ZONE_MINUTES_MAX, 1)}
          <label class="owner-check"><input type="checkbox" id="owner-zone-round" /> ${esc(t('zoneRound'))}</label>
          <button type="button" data-act="zone">${esc(t('zoneGo'))}</button>
          <button type="button" data-act="zoneoff">${esc(t('zoneOff'))}</button>
          <button type="button" data-act="zonesoff">${esc(t('zonesOff'))}</button>
        </div>
        <h3>${esc(t('talkerTitle'))}</h3>
        <div class="owner-row">
          <select id="owner-talker" aria-label="${esc(t('talkerTitle'))}"></select>
          <button type="button" data-act="talker">${esc(t('talkerGo'))}</button>
        </div>
        <div class="owner-row">
          <select id="owner-talker-on" aria-label="${esc(t('talkerWho'))}"></select>
          <input type="text" id="owner-say" maxlength="${TALKER_LINE_MAX}" placeholder="${esc(t('talkerSayHint'))}" aria-label="${esc(t('talkerSayHint'))}" />
          <button type="button" data-act="say">${esc(t('talkerSay'))}</button>
          <button type="button" data-act="talkeroff">${esc(t('talkerOff'))}</button>
        </div>
        <h3>${esc(t('crowdTitle'))}</h3>
        <p id="owner-vote-now" class="owner-hint"></p>
        <div class="owner-row">
          <button type="button" data-act="vote">${esc(t('crowdGo'))}</button>
          ${this._picker('owner-vote-every', t('crowdEvery'), VOTE_EVERY.map((n) => [n, t('crowdMins', { n })]), VOTE_EVERY_LO, VOTE_EVERY_HI, 1, 5)}
          <button type="button" data-act="voteauto">${esc(t('crowdAuto'))}</button>
          <button type="button" data-act="votestop">${esc(t('crowdStop'))}</button>
        </div>
        <h3>${esc(t('bossMakerTitle'))}</h3>
        <div class="owner-row">
          <select id="owner-bigboss" aria-label="${esc(t('bossMakerTitle'))}"></select>
          <button type="button" data-act="bigboss">${esc(t('bossMakerGo'))}</button>
          <button type="button" data-act="bossoff">${esc(t('bossMakerOff'))}</button>
        </div>
        <h3>${esc(t('portalTitle'))}</h3>
        <div class="owner-row">
          <select id="owner-portal" aria-label="${esc(t('portalTitle'))}"></select>
          ${this._picker('owner-portal-mins', t('zoneTime'), [[0, t('zoneStay')], ...PORTAL_MINUTES.map((n) => [n, t('lawsMins', { n })])], 1, PORTAL_MINUTES_MAX, 1)}
          <button type="button" data-act="portal">${esc(t('portalGo'))}</button>
          <button type="button" data-act="portaloff">${esc(t('portalOff'))}</button>
          <button type="button" data-act="portalsoff">${esc(t('portalsOff'))}</button>
        </div>
        <p class="owner-hint">${esc(t('portalHint'))}</p>
        <h3>${esc(t('missionTitle'))}</h3>
        <p id="owner-mission-now" class="owner-hint"></p>
        <div class="owner-row">
          <select id="owner-mission" aria-label="${esc(t('missionTitle'))}"></select>
          <button type="button" data-act="mission">${esc(t('missionGo'))}</button>
          <button type="button" data-act="missionat">${esc(t('missionGoHere'))}</button>
          <button type="button" data-act="missionstop">${esc(t('missionStop'))}</button>
        </div>
        <h3>${esc(t('cityTitle'))}</h3>
        <div id="owner-city" class="owner-laws"></div>
        <div class="owner-row">
          <button type="button" data-act="city">${esc(t('cityStart'))}</button>
          ${this.city.on ? `<button type="button" data-act="citystop">${esc(t('cityStop'))}</button>` : ''}
          <button type="button" data-act="cityundo">${esc(t('cityUndo'))}</button>
        </div>
        <p class="owner-hint">${esc(t('cityHint'))}</p>
        <h3>${esc(t('rewindTitle'))}</h3>
        <div class="owner-row">
          <select id="owner-rewind" aria-label="${esc(t('rewindTitle'))}">${REWIND_MINUTES.map((n) => `<option value="${n}">${esc(t('lawsMins', { n }))}</option>`).join('')}<option value="custom">${esc(t('lawCustom'))}</option></select>
          <input type="number" id="owner-rewind-n" min="1" max="${REWIND_MAX}" step="1" placeholder="1-${REWIND_MAX}" aria-label="${esc(t('rewindTitle'))}: ${esc(t('lawCustom'))}" hidden />
          ${['city', 'wave', 'spots'].map((id) => `<label class="owner-check"><input type="checkbox" id="owner-rewind-${id}" checked /> ${esc(t(`rewind_${id}`))}</label>`).join('')}
          <button type="button" data-act="rewind">${esc(t('rewindGo'))}</button>
        </div>
        <p class="owner-hint">${esc(t('rewindHint'))}</p>
        <h3>${esc(t('showTitle'))}</h3>
        <p id="owner-show-now" class="owner-hint"></p>
        <div class="owner-row">
          <select id="owner-show" aria-label="${esc(t('showTitle'))}"></select>
          <button type="button" data-act="show">${esc(t('showPlay'))}</button>
          <button type="button" data-act="showstop">${esc(t('showStop'))}</button>
        </div>
        <h3>${esc(t('lawsTitle'))}</h3>
        <p id="owner-laws-now" class="owner-hint"></p>
        <div id="owner-laws" class="owner-laws"></div>
        <div class="owner-row">
          <button type="button" data-act="laws">${esc(t('lawsSet'))}</button>
          <button type="button" data-act="lawsoff">${esc(t('lawsReset'))}</button>
        </div>
        <h3>${esc(t('ownerGive'))}</h3>
        <div class="owner-row">
          <select id="owner-give-to" aria-label="${esc(t('ownerGiveTo'))}"></select>
          ${CURRENCIES.map((c) => `<input type="number" id="owner-give-${c.id}" min="0" max="${CURRENCY_MAX}" placeholder="${esc(t(c.label))}" aria-label="${esc(t(c.label))}" />`).join('')}
          <select id="owner-give-skin" aria-label="${esc(t('ownerSkin'))}"><option value="">${esc(t('ownerNoSkin'))}</option>${skins}</select>
          <button type="button" data-act="give">${esc(t('ownerSend'))}</button>
        </div>
        <h3>${esc(t('ownerZombies'))}</h3>
        <div class="owner-row">
          ${HORDE_SIZES.map((n) => `<button type="button" data-act="horde" data-n="${n}">${esc(t('ownerHorde', { n }))}</button>`).join('')}
          <button type="button" data-act="boss">${esc(t('ownerBoss'))}</button>
          <button type="button" data-act="clear">${esc(t('ownerClear'))}</button>
        </div>
        <h3>${esc(t('ownerSky'))}</h3>
        <div class="owner-row">
          <button type="button" data-act="time" data-time="day">${esc(t('buildTime_day'))}</button>
          <button type="button" data-act="time" data-time="night">${esc(t('buildTime_night'))}</button>
          <select id="owner-weather" aria-label="${esc(t('ownerWeather'))}">${weathers}</select>
          <button type="button" data-act="weather">${esc(t('ownerSetWeather'))}</button>
        </div>
        <h3>${esc(t('ownerAnnounce'))}</h3>
        <div class="owner-row">
          <input type="text" id="owner-ann-text" maxlength="120" autocomplete="off" placeholder="${esc(t('ownerAnnouncePh'))}" />
          <button type="button" data-act="ann">${esc(t('ownerSend'))}</button>
        </div>
        <div class="owner-row owner-bottom">
          <button type="button" data-act="shut" class="owner-danger">${esc(t('ownerCloseServer'))}</button>
          <button type="button" data-act="close">${esc(t('ownerDone'))}</button>
        </div>
        <p class="owner-hint">${esc(t('ownerHint'))}</p>
      </div>`
    // (A fresh, empty list: fill it even if nobody came or went.)
    this._playersKey = null
    this._renderPlayers()
    this._renderLaws(this.s.laws)
    this._renderLawsNow()
    this._renderCity()
    this._renderShows()
    this._renderShowNow()
    this._renderWaves()
    this._renderWavesNow()
    this._renderCharacters()
    this._renderEvents()
    this._renderExtras()
    const kind = this._el.querySelector('#owner-zone-kind')
    const how = () => {
      const z = ZONE_KINDS[kind.value]
      const word = { deadly: 'zoneHurt', low: 'zoneGravity', coins: 'zoneCoins' }[kind.value]
      this._el.querySelector('#owner-zone-how').innerHTML = z ? this._picker('owner-zone-n', t(word, { n: '' }), z.picks.map((n) => [n, t(word, { n })]), z.lo, z.hi, 'any', z.n) : ''
    }
    kind.addEventListener('change', how)
    how()
    const hp = this._el.querySelector('#owner-mon-hp')
    hp?.addEventListener('change', () => { this._el.querySelector('#owner-mon-hp-n').hidden = hp.value !== 'custom' })
    const pick = this._el.querySelector('#owner-rewind')
    pick.addEventListener('change', () => { this._el.querySelector('#owner-rewind-n').hidden = pick.value !== 'custom' })
  }

  // --- City Builder ---

  // What to do, and that tool's own pickers (each list with a Custom size).
  _renderCity() {
    const c = this.city
    const box = this._el.querySelector('#owner-city')
    const opt = (v, text, now) => `<option value="${esc(v)}"${String(v) === String(now) ? ' selected' : ''}>${esc(text)}</option>`
    const sizes = (id, list, now, axes) => {
      const key = now.join('x')
      const known = list.some((s) => s.join('x') === key)
      return `<label>${esc(t('citySize'))}<select id="owner-city-${id}">${list.map((s) => opt(s.join('x'), s.join(' × '), known ? key : '')).join('')}${opt('custom', t('lawCustom'), known ? '' : 'custom')}</select></label>
        <span class="owner-city-sides"${known ? ' hidden' : ''}>${axes.map((a, i) => `<input type="number" data-side="${i}" min="1" max="${SIDE_MAX}" step="1" value="${now[i]}" aria-label="${esc(t(a))}" title="${esc(t(a))}" />`).join('')}</span>`
    }
    const tools = ['build', 'clear', 'block', 'copy']
    box.innerHTML = `<label>${esc(t('cityTool'))}<select id="owner-city-tool">${tools.map((id) => opt(id, t(`cityTool_${id}`), c.tool)).join('')}</select></label>`
      + (c.tool === 'build' ? `<label>${esc(t('cityWhat'))}<select id="owner-city-pick">${BUILDINGS.map((id) => opt(id, t(`city_${id}`), c.pick)).join('')}${c.copied ? opt('copy', t('city_copy'), c.pick) : ''}</select></label>
        <label class="owner-law-flag"><input type="checkbox" id="owner-city-clear"${c.clear ? ' checked' : ''} /> ${esc(t('cityClearFirst'))}</label>` : '')
      + (c.tool === 'block' ? `<label>${esc(t('cityBlock'))}<input type="text" id="owner-city-find" autocomplete="off" placeholder="${esc(t('cityFind'))}" /></label>
        <label><select id="owner-city-block" aria-label="${esc(t('cityBlock'))}"></select></label>${sizes('size', BLOCK_SIZES, c.size, ['cityWide', 'cityTall', 'cityDeep'])}` : '')
      + (c.tool === 'clear' || c.tool === 'copy' ? sizes('area', [...(c.tool === 'clear' ? [[1, 1]] : []), ...AREA_SIZES.map((n) => [n, n])], c.area, ['cityWide', 'cityDeep']) : '')
    const q = (id) => box.querySelector(`#owner-city-${id}`)
    q('tool').addEventListener('change', (e) => {
      this._readCity()
      c.tool = e.target.value
      if (c.tool === 'copy' && c.area[0] === 1) c.area = [AREA_SIZES[1], AREA_SIZES[1]]
      this._renderCity()
      c.show()
    })
    const blocks = () => {
      const find = q('find').value.trim().toLowerCase()
      const list = CITY_BLOCKS.filter((b) => !find || b.name.toLowerCase().includes(find))
      q('block').innerHTML = list.map((b) => opt(b.id, b.name, c.block)).join('')
    }
    if (q('find')) {
      blocks()
      q('find').addEventListener('input', blocks)
    }
    const pick = q('size') || q('area')
    pick?.addEventListener('change', () => { box.querySelector('.owner-city-sides').hidden = pick.value !== 'custom' })
  }

  // The pickers -> the builder. -> a message when something's wrong.
  _readCity() {
    const c = this.city
    const q = (id) => this._el.querySelector(`#owner-city-${id}`)
    if (q('pick')) {
      c.pick = q('pick').value
      c.clear = q('clear').checked
    }
    if (q('block')?.value) c.block = q('block').value
    const pick = q('size') || q('area')
    if (!pick) return ''
    const sides = pick.value === 'custom' ? [...this._el.querySelectorAll('#owner-city [data-side]')].map((i) => citySide(i.value)) : pick.value.split('x').map(Number)
    if (sides.includes(null)) return t('lawsBadNumber', { lo: 1, hi: SIDE_MAX })
    if (q('size')) {
      if (sides[0] * sides[1] * sides[2] > FILL_MAX) return t('cityTooBig')
      c.size = sides
    } else c.area = sides
    return ''
  }

  _toolsOff() {
    this.city.toggle(false)
    this.hand.toggle(false)
  }

  _startCity() {
    const bad = this._readCity()
    if (bad) return this.s._message(bad, 3)
    this.hand.toggle(false)
    this.monster.stop(true)
    this.city.turn = 0
    this.city.toggle(true)
    this.close()
  }

  // --- Shows ---

  // A pick list with Custom, and its number box (shown by the change listener).
  _picker(id, label, rows, lo, hi, step, now = rows[0][0]) {
    return `<select id="${id}" data-custom aria-label="${esc(label)}">${rows.map(([v, text]) => `<option value="${v}"${v === now ? ' selected' : ''}>${esc(text)}</option>`).join('')}<option value="custom">${esc(t('lawCustom'))}</option></select>
      <input type="number" id="${id}-n" min="${lo}" max="${hi}" step="${step}" placeholder="${lo}-${hi}" aria-label="${esc(label)}: ${esc(t('lawCustom'))}" hidden />`
  }

  // What's picked, or null (and says so) when the custom one is off limits.
  _number(id, lo, hi) {
    const pick = this._el.querySelector(`#${id}`)
    if (pick.value !== 'custom') return Number(pick.value)
    const box = this._el.querySelector(`#${id}-n`)
    const n = Number(box.value)
    if (box.value !== '' && n >= lo && n <= hi) return n
    box.focus()
    this.s._message(t('lawsBadNumber', { lo, hi }), 3)
    return null
  }

  _renderCharacters() {
    this._fill('#owner-talker', this.characters, READY_TALKERS)
  }

  // The lists of bosses, places a door can go, and missions.
  _renderEvents() {
    this._fill('#owner-bigboss', this.bossPlans, READY_BOSSES)
    this._fill('#owner-mission', this.missions.map((m) => ({ id: m.id, name: m.title })), Object.fromEntries(Object.entries(READY_MISSIONS).map(([id, m]) => [id, { name: m.title }])))
    this._fill('#owner-portal', [
      ...(this.door1 ? [{ id: 'door2', name: t('portalDoor2') }] : []), { id: 'door1', name: t('portalDoor1') },
      ...Object.keys(PORTAL_WORLDS).filter((w) => worldWorks(this.s, w)).map((w) => ({ id: `w:${w}`, name: t(`portalWorld_${w}`) })),
      ...this.games.map((g) => ({ id: `g:${g.id}`, name: `${t('portalTo', { name: g.name })} (${g.players})` })),
    ], {})
  }

  // A door where I am. Two doors: the first spot is kept till the second.
  _portal(what) {
    const a = this._spot()
    if (what === 'door1') {
      this.door1 = a
      this._renderEvents()
      this._el.querySelector('#owner-portal').value = 'door2'
      return this.s._message(t('portalDoor1Set'), 5)
    }
    const mins = this._number('owner-portal-mins', 0, PORTAL_MINUTES_MAX)
    if (mins === null) return
    const [kind, id] = what.split(':')
    if (kind === 'door2') {
      if (!this.door1) return
      if (Math.hypot(a.x - this.door1.x, a.z - this.door1.z) < 3) return this.s._message(t('portalTooClose'), 4)
      this._send({ k: 'portal', portal: { k: 'here', a: this.door1, b: a }, mins })
      this.door1 = null
      this._renderEvents()
    } else if (kind === 'w') this._send({ k: 'portal', portal: { k: 'world', a, w: id }, mins })
    else if (kind === 'g') this._send({ k: 'portal', portal: { k: 'game', a, to: id }, mins })
  }

  // Who's standing about, and how the vote goes.
  _renderExtras() {
    const pick = this._el.querySelector('#owner-talker-on')
    if (!pick) return
    const list = this.extras?.talkers || []
    const html = list.length ? list.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('') : `<option value="">${esc(t('talkerNone'))}</option>`
    if (this._talkersHtml !== html || !pick.options.length) {
      const was = pick.value
      this._talkersHtml = html
      pick.innerHTML = html
      if (list.some((c) => c.id === was)) pick.value = was
    }
    const v = this.extras?.vote
    const auto = this.extras?.voteAuto
    const text = [v && v.done === undefined ? t('crowdOn', { n: Math.ceil(v.left) }) : t('crowdNone'), auto ? t('crowdAutoOn', { n: auto.every }) : ''].filter(Boolean).join(' ')
    const el = this._el.querySelector('#owner-vote-now')
    if (el.textContent !== text) el.textContent = text
    const m = this.extras?.mission
    const job = !m ? t('missionNone') : m.done || m.wait ? m.title : t('missionNow', { title: m.title, n: m.have, goal: m.goal })
    const now = this._el.querySelector('#owner-mission-now')
    if (now.textContent !== job) now.textContent = job
  }

  // With a sync: the saved shows I asked for, and what's playing.
  gotShows(res) {
    if (Array.isArray(res.plans)) {
      this.plans = res.plans.filter((p) => p?.id)
      if (this.open) this._renderWaves()
    }
    this.waves = res.plan || null
    this.extras = res.extras || null
    if (Array.isArray(res.bossPlans)) {
      this.bossPlans = res.bossPlans.filter((b) => b?.id && b.name)
      this.missions = (res.missions || []).filter((m) => m?.id && m.title)
      this.games = (res.games || []).filter((g) => g?.id)
      if (this.open) this._renderEvents()
    }
    if (Array.isArray(res.characters)) {
      this.characters = res.characters.filter((c) => c?.id && c.name)
      if (this.open) this._renderCharacters()
    }
    if (Array.isArray(res.shows)) {
      this.shows = res.shows.filter((s) => s?.id)
      this.wantShows = false
      if (this.open) this._renderShows()
    }
    this.playing = res.show || null
  }

  _renderWaves() {
    this._fill('#owner-waves', this.plans, READY_WAVES)
  }

  _renderWavesNow() {
    const el = this._el.querySelector('#owner-waves-now')
    const p = this.waves
    const text = !p ? t('wavesNone') : p.i ? t('wavesAt', { name: p.name, i: p.i, n: p.n }) : t('wavesSoon', { name: p.name })
    if (el && el.textContent !== text) el.textContent = text
  }

  _renderShows() {
    this._fill('#owner-show', this.shows, READY_SHOWS)
  }

  // A pick list: the saved ones, then the ready-made.
  _fill(sel, saved, ready) {
    const pick = this._el.querySelector(sel)
    if (!pick) return
    const was = pick.value
    const list = [...saved.map((s) => [s.id, s.name]), ...Object.entries(ready).map(([id, s]) => [id, s.name])]
    pick.innerHTML = list.map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join('')
    if (list.some(([id]) => id === was)) pick.value = was
  }

  _renderShowNow() {
    const el = this._el.querySelector('#owner-show-now')
    const p = this.playing
    const text = p ? t('showNow', { name: p.name, i: p.i, n: p.n, s: p.left }) : t('showNone')
    if (el && el.textContent !== text) el.textContent = text
  }

  // One picker per law: Normal, the ready-made ones, or Custom (a number).
  _renderLaws(laws) {
    const box = this._el.querySelector('#owner-laws')
    const pick = (id, label, options, value, lo, hi, step) => {
      const known = options.some(([v]) => String(v) === String(value))
      return `<label>${esc(label)}<select id="owner-law-${id}">
        ${options.map(([v, text]) => `<option value="${v}"${known && String(v) === String(value) ? ' selected' : ''}>${esc(text)}</option>`).join('')}
        <option value="custom"${known ? '' : ' selected'}>${esc(t('lawCustom'))}</option></select>
        <input type="number" id="owner-law-${id}-n" min="${lo}" max="${hi}" step="${step}" value="${known ? '' : value}" placeholder="${lo}-${hi}" aria-label="${esc(label)}: ${esc(t('lawCustom'))}"${known ? ' hidden' : ''} /></label>`
    }
    box.innerHTML = Object.entries(LAW_PICKS).map(([id, picks]) => pick(id, t(`law_${id}`), [[1, t('lawNormal')], ...picks.map(([name, v]) => [v, `${t(`lawPick_${name}`)} (x${v})`])], laws?.[id] ?? 1, ...LAW_LIMITS[id], 0.05)).join('')
      + LAW_FLAGS.map((id) => `<label class="owner-law-flag"><input type="checkbox" id="owner-law-${id}"${laws?.[id] ? ' checked' : ''} /> ${esc(t(`law_${id}`))}</label>`).join('')
      + pick('mins', t('lawsFor'), [[0, t('lawsUntilReset')], ...LAW_MINUTES.map((n) => [n, t('lawsMins', { n })])], 0, 1, LAW_MINUTES_MAX, 1)
    for (const sel of box.querySelectorAll('select')) sel.addEventListener('change', () => {
      const n = box.querySelector(`#${sel.id}-n`)
      n.hidden = sel.value !== 'custom'
      if (!n.hidden) n.focus()
    })
  }

  _renderLawsNow() {
    const el = this._el.querySelector('#owner-laws-now')
    if (!el) return
    const laws = this.s.laws
    const text = laws ? t('lawsNow', { list: lawsText(laws) }) + (laws.left > 0 ? ` (${t('lawsMins', { n: Math.max(1, Math.ceil(laws.left / 60)) })})` : '') : t('lawsNone')
    if (el.textContent !== text) el.textContent = text
  }

  _setLaws() {
    const q = (id) => this._el.querySelector(`#owner-law-${id}`)
    let bad = null
    const read = (id) => {
      if (q(id).value !== 'custom') return Number(q(id).value)
      const n = q(`${id}-n`)
      if (n.value === '' || !Number.isFinite(Number(n.value)) || Number(n.value) < Number(n.min) || Number(n.value) > Number(n.max)) bad = bad || n
      return Number(n.value)
    }
    const laws = Object.fromEntries(Object.keys(LAW_LIMITS).map((id) => [id, read(id)]))
    for (const id of LAW_FLAGS) if (q(id).checked) laws[id] = 1
    const mins = read('mins')
    if (bad) {
      bad.focus()
      return this.s._message(t('lawsBadNumber', { lo: bad.min, hi: bad.max }), 3)
    }
    this._send({ k: 'laws', laws, mins })
  }

  _renderPlayers() {
    const list = this._el.querySelector('#owner-players')
    const pick = this._el.querySelector('#owner-give-to')
    if (!list || !pick) return
    const people = [...this.net.players.entries()].filter(([, p]) => p.seen)
    for (const pid of [...this._frozen]) if (!this.net.players.has(pid)) this._frozen.delete(pid)
    const key = people.map(([pid, p]) => `${pid}:${p.nick}:${this._frozen.has(pid)}`).join('|')
    if (key === this._playersKey) return
    this._playersKey = key
    list.innerHTML = people.length
      ? people.map(([pid, p]) => `<div class="owner-player"><b>${esc(p.nick || 'Survivor')}</b><span>
          <button type="button" data-act="goto" data-pid="${esc(pid)}">${esc(t('ownerGoTo'))}</button>
          <button type="button" data-act="pull" data-pid="${esc(pid)}">${esc(t('ownerBring'))}</button>
          <button type="button" data-act="freeze" data-pid="${esc(pid)}">${esc(t(this._frozen.has(pid) ? 'ownerUnfreeze' : 'ownerFreeze'))}</button>
        </span></div>`).join('')
      : `<p>${esc(t('ownerNobody'))}</p>`
    const was = pick.value
    pick.innerHTML = people.map(([pid, p]) => `<option value="${esc(pid)}">${esc(p.nick || 'Survivor')}</option>`).join('')
    if (people.some(([pid]) => pid === was)) pick.value = was
  }
}
