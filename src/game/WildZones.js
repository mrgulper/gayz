// Wild Zones (2026-12-19, twenty-third idea list #4 - docs/notes/
// map-and-world/idea-list-batches.md): the farther you go from where the
// game started, the tougher the zombies and the better their loot. Owned
// by BuildSurvival (`s.wild`).
//
// ZONES are rings round the start (your first spot in this world - a
// Checkpoint block doesn't move it, and a continued game has the same
// one). A zombie belongs to the ring it appeared in (`z.wild`): it keeps
// its health, bite and loot wherever it follows you. In a ring:
//  - games with guns (ZombieLoot.js): drops more often, bigger coin piles
//    (gems only come more often because drops do),
//  - Spin Ring (RingLoot.js): `twice` chance to roll the item twice and
//    keep the rarer one,
//  - Loot Chests opened there hold rolled and cursed guns more often.
// A pill shows the zone you're in, a message the first time you reach one.
//
// Solo games with waves (Couch Co-op too), never on a server: a guest's
// game doesn't know the host's start. Off on the Moon and in other eras
// (they're far away but have their own zombies), in a new player's calm
// start, and in Speedrun (times must stay comparable). Every number is a
// guess.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'

export const WILD_MODES = ['classic', 'zombieDefense', 'bossHunt', 'zombieRush', 'zombieExtraction', 'spinRing']
// from: blocks from the start. The first one is home: nothing changes.
export const ZONES = [
  { from: 0, hp: 1, damage: 1, drops: 1, coins: 1, twice: 0, guns: 1 },
  { from: 150, hp: 1.25, damage: 1.15, drops: 1.2, coins: 1.25, twice: 0.2, guns: 1.5 },
  { from: 300, hp: 1.6, damage: 1.3, drops: 1.4, coins: 1.6, twice: 0.4, guns: 2 },
  { from: 500, hp: 2, damage: 1.5, drops: 1.7, coins: 2, twice: 0.7, guns: 3 },
]
// You're out of a zone this many blocks inside its edge, so walking along
// the edge doesn't make the pill flicker.
export const EDGE = 8

export function zoneAt(dist) {
  let n = 0
  while (n + 1 < ZONES.length && dist >= ZONES[n + 1].from) n++
  return n
}

export class WildZones {
  constructor(survival) {
    this.s = survival
    this.clear()
  }

  get allowed() {
    const s = this.s
    return s.active && !s.net && !s.party && !s.raid && !s.training && !!s.bm.world?.active && WILD_MODES.includes(s.cfg?.mode) && !s.cfg.noZombies
  }

  // The zone (0 = home) of a spot in blocks { x, y, z }.
  zoneOf(p) {
    if (!this.allowed || !this.start || this.s._calmStart() || this.s._placeOf(p) !== 'home') return 0
    return zoneAt(Math.hypot(p.x - this.start.x, p.z - this.start.z))
  }

  // A new zombie (SurvivalZombies): as tough as the ring it's in.
  toughen(z) {
    const n = this.zoneOf(z)
    if (!n) return
    z.wild = n
    z.health *= ZONES[n].hp
    z.maxHealth *= ZONES[n].hp
    z.damageMult = (z.damageMult || 1) * ZONES[n].damage
  }

  // The loot of a zombie I took down.
  dropMult(z) {
    return ZONES[z?.wild || 0].drops
  }

  coinMult(z) {
    return ZONES[z?.wild || 0].coins
  }

  twice(z, roll = Math.random()) {
    return roll < ZONES[z?.wild || 0].twice
  }

  // Loot Chests opened where I am now (SurvivalChests).
  gunMult() {
    return ZONES[this.here].guns
  }

  update() {
    const s = this.s
    // Where the game began (before a Checkpoint block can move it).
    if (!this.start && s.active) {
      const at = s.bm.tryMode._spawn
      this.start = { x: at.x, z: at.z }
    }
    if (!this.allowed || s.dead) {
      this.here = 0
      return this._hide()
    }
    const me = s.bodyPos()
    let n = this.zoneOf(me)
    // Just over the edge on the way home: still in the zone.
    if (n === this.here - 1 && s._placeOf(me) === 'home' && Math.hypot(me.x - this.start.x, me.z - this.start.z) > ZONES[this.here].from - EDGE) n = this.here
    this.here = n
    if (!n) return this._hide()
    if (n > this.deepest) {
      this.deepest = n
      s._message(t('wildEnter', { n }), 4)
      try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
    }
    this._shown = true
    showPill('wild', t('wildPill', { n }))
  }

  _hide() {
    if (this._shown) hidePill('wild')
    this._shown = false
  }

  // A new game.
  clear() {
    this.start = null
    this.here = 0
    this.deepest = 0
    this._hide()
  }
}
