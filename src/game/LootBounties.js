// Loot Bounties (2026-12-19, twenty-third idea list #5 - docs/notes/
// map-and-world/idea-list-batches.md): after some waves three WANTED cards
// come up (#play-bounty-pick, in the perk cards' look). Each shows a
// zombie - how tough it is and its twist - and the prize it carries. Take
// one and hunt it, or skip. Owned by BuildSurvival (`s.bounty`).
//
// The one you take hides HIDE blocks away. A pill over the hotbar says how
// far and which way. It only really appears (at a spot zombies can reach
// you from) when you get within NEAR of its hiding place; left behind, it
// hides again where it was last seen. Take it down any way you like and it
// drops its prize. GETAWAY_WAVES waves later it's gone.
//
// Offered after wave FIRST_WAVE and every EVERY waves after that, never
// while a hunt is on. It waits for the perk card (RunPerks.js), and the
// wave break waits for it. Solo games with waves (Couch Co-op too), like
// Wild Zones; not in a new player's calm start. Not kept in a saved run.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { WILD_MODES } from './WildZones.js'
import { TAG_W, TAG_H, rollZombieName, zombieName } from './ZombieNames.js'
import { rollsAllowed, droppableGuns, ROLLS, rollLine } from './RolledGuns.js'
import { PLAY_WEAPONS } from './PlayWeapons.js'
import { ITEM_IDS } from './RingItems.js'
import { itemLabel } from './SpinRing.js'
import { levelColor } from './LootFx.js'

export const FIRST_WAVE = 2
export const EVERY = 3
export const GETAWAY_WAVES = 3
export const HIDE = [60, 85]
export const NEAR = 38
// One card of each: its body's rarity, and times a normal zombie of the wave.
export const LEVELS = [
  { tier: 'rare', hp: 2.5, damage: 1.15 },
  { tier: 'epic', hp: 4.5, damage: 1.35 },
  { tier: 'legendary', hp: 8, damage: 1.6 },
]
export const TWISTS = {
  tough: { hp: 1.4 },
  fast: { speed: 1.3 },
  strong: { damage: 1.4 },
}
// What each card can carry: games with guns (one is picked per card, no two
// cards the same kind if it can be helped), and the ring item's rarity.
export const PRIZES = [
  [{ kind: 'coins', n: 120 }, { kind: 'key', n: 1 }],
  [{ kind: 'coins', n: 300 }, { kind: 'key', n: 2 }, { kind: 'gun', t: 1 }],
  [{ kind: 'coins', n: 700 }, { kind: 'gem', n: 3 }, { kind: 'gun', t: 2 }],
]
export const RING_PRIZES = ['uncommon', 'rare', 'epic']
const COIN_PILES = 3
const RETRY_S = 2
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖']
const ICONS = { coins: '◎', key: '⚿', gem: '◆', gun: '⌖', ring: '✺' }

const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
const any = (list) => list[Math.floor(Math.random() * list.length)]
const shuffled = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v)

// Its own orange name tag: its name, WANTED and its stars.
function wantedTag(name, level) {
  const c = document.createElement('canvas')
  c.width = TAG_W
  c.height = TAG_H
  const g = c.getContext('2d')
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = 'rgba(70, 35, 0, 0.75)'
  g.beginPath()
  g.roundRect(4, 2, TAG_W - 8, TAG_H - 4, 16)
  g.fill()
  g.lineWidth = 5
  g.strokeStyle = 'rgba(0, 0, 0, 0.8)'
  const line = (text, y, size, color) => {
    g.font = `bold ${size}px sans-serif`
    g.fillStyle = color
    g.strokeText(text, TAG_W / 2, y, TAG_W - 16)
    g.fillText(text, TAG_W / 2, y, TAG_W - 16)
  }
  line(name, 27, 34, '#ffffff')
  line(`${t('bountyTag')} ${'★'.repeat(level + 1)}`, 60, 26, '#ffb13d')
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false })
}

export class LootBounties {
  constructor(survival) {
    this.s = survival
    this._onKey = (e) => {
      if (!this.offer || this.s.bm.menuOpen) return
      const i = ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].indexOf(e.code) % 3
      if (i < 0 || !this.offer[i]) return
      e.preventDefault()
      e.stopPropagation()
      this.take(i)
    }
    this.clear()
  }

  get allowed() {
    const s = this.s
    return s.active && !s.net && !s.party && !s.raid && !s.training && !s.goldFog && !!s.bm.world?.active && WILD_MODES.includes(s.cfg?.mode) && !s.cfg.noZombies && !!(s.zloot || s.ringLoot)
  }

  get open() {
    return !!this.offer
  }

  // --- the cards ---

  // A wave was cleared (BuildSurvival._updateWorld).
  onWaveCleared(wave) {
    if (this.hunt && wave >= this.hunt.until) this._getAway()
    this.due = this.allowed && !this.hunt && !this.s._calmStart('bounty') && wave >= FIRST_WAVE && (wave - FIRST_WAVE) % EVERY === 0
  }

  // Three cards: easy, harder, hardest.
  offerCards() {
    const twists = shuffled(Object.keys(TWISTS))
    const used = new Set()
    this.offer = LEVELS.map((_, level) => ({ level, twist: twists[level], name: rollZombieName(), prize: this._rollPrize(level, used) }))
    this._render()
    try { audioEngine.playSpecial?.('bell') } catch { /* no audio */ }
  }

  _rollPrize(level, used) {
    const s = this.s
    if (s.ringLoot) return { kind: 'ring', key: `${any(ITEM_IDS)}:${RING_PRIZES[level]}` }
    const can = PRIZES[level].filter((p) => (p.kind !== 'key' || s.keys?.allowed) && (p.kind !== 'gun' || rollsAllowed(s)))
    const fresh = can.filter((p) => !used.has(p.kind))
    const pick = any(fresh.length ? fresh : can)
    used.add(pick.kind)
    if (pick.kind !== 'gun') return { ...pick }
    // Half the time it's the gun in your hand.
    const guns = droppableGuns()
    const id = guns.includes(s.weaponId) && Math.random() < 0.5 ? s.weaponId : any(guns)
    const lines = Object.keys(ROLLS).filter((k) => ROLLS[k].fits(PLAY_WEAPONS[id]))
    return { kind: 'gun', id, r: { s: any(lines), t: pick.t } }
  }

  prizeText(p) {
    const s = this.s
    if (p.kind === 'coins') return t('bountyPrizeCoins', { n: Math.round(p.n * (s.cfg?.coinMult ?? 1)) })
    if (p.kind === 'gem') return t('bountyPrizeGems', { n: p.n })
    if (p.kind === 'key') return t(p.n === 1 ? 'bountyPrizeKey' : 'bountyPrizeKeys', { n: p.n })
    if (p.kind === 'ring') return itemLabel(p.key)
    return `${s.inv._label({ kind: 'gun', id: p.id, n: 1, r: p.r })}: ${rollLine(p.r)}`
  }

  // The i-th card was picked.
  take(i) {
    const b = this.offer?.[i]
    if (!b) return false
    this._close()
    this.hunt = { ...b, until: (this.s.wave || 0) + GETAWAY_WAVES, at: this._hideout() }
    this.s._message(t('bountyTaken', { name: zombieName(b.name) }), 5)
    this._backToGame()
    return true
  }

  skip() {
    if (!this.offer) return
    this._close()
    this._backToGame()
  }

  // The click is a real gesture: the mouse can be caught again.
  _backToGame() {
    const bm = this.s.bm
    if (bm.pickerOpen || bm.menuOpen) return
    try { bm.renderer.domElement.requestPointerLock()?.catch(() => {}) } catch { /* not available */ }
  }

  _close() {
    this.offer = null
    document.removeEventListener('keydown', this._onKey, true)
    const el = document.getElementById('play-bounty-pick')
    if (el) el.style.display = 'none'
  }

  _render() {
    let el = document.getElementById('play-bounty-pick')
    if (!el) {
      el = document.createElement('div')
      el.id = 'play-bounty-pick'
      document.body.appendChild(el)
    }
    el.onclick = (e) => {
      const card = e.target.closest('[data-bounty]')
      if (card) this.take(Number(card.dataset.bounty))
      else if (e.target.closest('[data-bounty-skip]')) this.skip()
    }
    el.innerHTML = `<div class="pwp-card-box" role="dialog" aria-modal="true" aria-labelledby="bounty-title">
      <h2 id="bounty-title">${esc(t('bountyTitle'))}</h2>
      <p class="pwp-hint">${esc(t('bountyHint'))}</p>
      <div class="pwp-grid perk-grid">${this.offer.map((b, i) => `<button type="button" class="pwp-weapon perk-card bounty-card" data-bounty="${i}">
        <span class="perk-key">${i + 1}</span>
        <span class="bounty-stars" aria-label="${b.level + 1} / 3">${'★'.repeat(b.level + 1)}<i aria-hidden="true">${'★'.repeat(2 - b.level)}</i></span>
        <span class="pwp-name">${esc(zombieName(b.name))}</span>
        <span class="perk-desc">${esc(t(`bountyTwist_${b.twist}`))}</span>
        <span class="bounty-prize"><i aria-hidden="true">${ICONS[b.prize.kind]}</i>${esc(this.prizeText(b.prize))}</span>
      </button>`).join('')}</div>
      <div class="pick-buttons"><button type="button" class="pwp-weapon" data-bounty-skip>${esc(t('bountySkip'))}</button></div>
    </div>`
    el.style.display = 'flex'
    document.addEventListener('keydown', this._onKey, true)
    try { document.exitPointerLock() } catch { /* not locked */ }
  }

  // --- the hunt ---

  // A dry spot HIDE blocks away, not in the camp.
  _hideout() {
    const s = this.s
    const me = s.bodyPos()
    let at = null
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2
      const d = HIDE[0] + Math.random() * (HIDE[1] - HIDE[0])
      const x = me.x + Math.cos(a) * d
      const z = me.z + Math.sin(a) * d
      if (s.camp?.inside?.(x, z, 3)) continue
      at = { x, z }
      const g = s._groundUnder(x, me.y + 15, z)
      const under = g === me.y + 15 ? null : s.bm.getBlockAt(Math.floor(x), Math.ceil(g) - 1, Math.floor(z))
      if (under && under !== 'water' && under !== 'lava') break
    }
    return at || { x: me.x + HIDE[0], z: me.z }
  }

  // It shows itself: the reachable spot nearest its hiding place.
  _appear() {
    const s = this.s
    const h = this.hunt
    const gap = ([x, , z]) => Math.hypot(x + 0.5 - h.at.x, z + 0.5 - h.at.z)
    const spots = (s._spawnSpots?.() || []).filter(([x, , z]) => !s.camp?.inside(x + 0.5, z + 0.5, 1))
    if (!spots.length) return null
    const [x, y, z] = spots.reduce((a, b) => (gap(b) < gap(a) ? b : a))
    return this.spawnAt(x + 0.5, y, z + 0.5)
  }

  // Brings it in (tests call this directly).
  spawnAt(x, y, z) {
    const s = this.s
    const h = this.hunt
    const lv = LEVELS[h.level]
    const tw = TWISTS[h.twist]
    const zb = s._makeZombie(++s._zid, x, y, z, s._nemesisBaseHealth() * lv.hp * (tw.hp || 1), false, null, { tier: lv.tier, name: h.name })
    zb.extra = true
    zb.bounty = true
    // The sun never takes your prize.
    zb.noSun = true
    zb.damageMult = (zb.damageMult || 1) * lv.damage * (tw.damage || 1)
    zb.speedMult = (zb.speedMult || 1) * (tw.speed || 1)
    this._dropTag()
    this._tagMat = wantedTag(zombieName(h.name), h.level)
    if (zb.tag) zb.tag.material = this._tagMat
    this.zombie = zb
    if (!h.seen) s._message(t('bountyFound', { name: zombieName(h.name) }), 4)
    h.seen = true
    return zb
  }

  // Any zombie that went down (SurvivalZombies.damageZombie).
  onKilled(z) {
    if (!this.hunt || z !== this.zombie) return
    const { prize, name } = this.hunt
    this._end()
    this.s._message(t('bountyDone', { name: zombieName(name), prize: this.prizeText(prize) }), 5)
    this._pay(prize, z)
    try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
  }

  _pay(p, z) {
    const s = this.s
    const at = [z.x, (z.y || 0) + 1, z.z]
    if (p.kind === 'coins') for (let i = 0; i < COIN_PILES; i++) s.zloot?.spawn({ kind: 'coins', n: Math.round(p.n / COIN_PILES) }, ...at)
    else if (p.kind === 'gem') s.zloot?.spawn({ kind: 'gem', n: p.n }, ...at)
    else if (p.kind === 'key') for (let i = 0; i < p.n; i++) s.zloot?.spawn({ kind: 'key' }, ...at)
    else if (p.kind === 'ring') s.ringLoot?.spawn(p.key, ...at)
    else this._giveGun({ kind: 'gun', id: p.id, n: 1, r: p.r })
  }

  // Straight into the inventory; a full one gets it as soon as there's room.
  _giveGun(item) {
    this.owed = this.s.inv.add(item) > 0 ? item : null
    // Its moment (LootFx.js), where I stand: it goes straight in the bag.
    const p = this.s.bodyPos()
    const level = (item.r?.t || 0) + 1
    this.s.lootFx?.moment(level, levelColor(level), t('lootBigFound', { name: this.s.inv._label(item) }), [p.x, p.y + 1, p.z])
    if (this.owed) this.s._message(t('bountyFull'), 5)
  }

  _getAway() {
    this.s._message(t('bountyAway', { name: zombieName(this.hunt.name) }), 4)
    const zb = this.zombie
    this._end()
    if (zb && this.s.zombies.includes(zb)) {
      zb.lost = true
      zb.health = 0
    }
  }

  _end() {
    this.hunt = null
    this.zombie = null
    this._dropTag()
    this._hide()
  }

  update(dt) {
    const s = this.s
    if (this.owed) {
      this._wait -= dt
      if (this._wait <= 0) {
        this._wait = RETRY_S
        if (s.inv.add(this.owed) === 0) {
          s._message(t('bountyGun', { gun: s.inv._label(this.owed) }), 3)
          this.owed = null
        }
      }
    }
    if (!this.allowed || s.dead) {
      if (this.offer) this._close()
      return this._hide()
    }
    const home = s._placeOf(s.bodyPos()) === 'home'
    if (this.due && !s.perks?.open) {
      // Only in the break (the next wave may have begun some other way).
      if (s._toSpawn > 0) this.due = false
      else if (home && !s._picking && !s.spectating && !s.bm.menuOpen && !s.bm.pickerOpen) {
        this.due = false
        this.offerCards()
      }
    }
    const h = this.hunt
    if (!h) return
    if (!home) return this._hide()
    const me = s.bodyPos()
    if (this.zombie) {
      if (s.zombies.includes(this.zombie)) h.at = { x: this.zombie.x, z: this.zombie.z }
      else {
        // Left behind: it hides where it was last seen.
        this.zombie = null
        this._dropTag()
      }
    }
    const far = Math.hypot(h.at.x - me.x, h.at.z - me.z)
    if (!this.zombie && far < NEAR) {
      this._wait -= dt
      if (this._wait <= 0) {
        this._wait = RETRY_S
        this._appear()
      }
    }
    this._pill(h, me, far)
  }

  // "Wanted: Grumpy Gary, 54 blocks (arrow)".
  _pill(h, me, far) {
    const dx = h.at.x - me.x
    const dz = h.at.z - me.z
    const f = this.s.bm.camera.getWorldDirection((this._v ||= new THREE.Vector3()))
    // Clockwise from where I'm looking (right of (x, z) is (-z, x)).
    const turn = Math.atan2(dz * f.x - dx * f.z, dx * f.x + dz * f.z)
    const arrow = ARROWS[(Math.round(turn / (Math.PI / 4)) + 8) % 8]
    this._shown = true
    showPill('bounty', t('bountyPill', { name: zombieName(h.name), d: Math.round(far), arrow }))
  }

  _hide() {
    if (this._shown) hidePill('bounty')
    this._shown = false
  }

  _dropTag() {
    this._tagMat?.map?.dispose()
    this._tagMat?.dispose()
    this._tagMat = null
  }

  // A new game, or leaving one.
  clear() {
    this._close()
    this._end()
    this.due = false
    this.owed = null
    this._wait = 0
  }
}
