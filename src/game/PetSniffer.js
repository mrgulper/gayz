// Pet Sniffer (2026-12-02, second of the 2026-12-02 idea list). Owned by
// BuildSurvival (`s.sniffer`), stepped from its update(). Each player's
// own (nothing synced); no item needed, unlike the Metal Detector.
//
// Now and then (FIRST_S into an open-world run, then EVERY_MIN..EVERY_MAX
// after each find) a pet that's following you close by (NEAR_ME) - one of
// your tamed animals or your Pet Zombie - stops and sniffs the air
// (SNIFF_S, nose up, sniffing sounds). Then it runs off RUN_MIN..RUN_MAX
// blocks to a spot of dry ground and digs there (DIG_S, head bobbing, a
// puff of dirt). Out comes a small prize (PRIZES): coins straight into
// your pocket, or an Ammo Box / some food that pops out of the hole for
// you to walk over and pick up.
//
// If it can't get there in RUN_S (a wall in the way) it digs where it is.
// If you go off LEAVE_R from it, or the pet goes (ridden, gone), it's
// called off quietly. The pets do the moving themselves: this only sets
// their `goTo` spot (PlayAnimals._step / PetZombie.update go there instead
// of to you) and their `sniffing` / `digging` look.
//
// Spectate: pets follow your body, so this goes by your body too.
// On a server only the host's own animals (the host moves them); a
// guest's Pet Zombie still sniffs - it's theirs alone.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'
import { itemName } from './PlayInventory.js'
import { animalNameKey } from './PlayAnimals.js'
import { zombieName } from './ZombieNames.js'
import { DIG_MUD } from './PetBath.js'

export const FIRST_S = 90
export const EVERY_MIN = 150
export const EVERY_MAX = 240
export const NEAR_ME = 10
export const SNIFF_S = 2
export const RUN_MIN = 8
export const RUN_MAX = 14
export const RUN_S = 15
export const DIG_S = 2.5
export const ARRIVE_R = 1.2
export const LEAVE_R = 30
export const COINS = [25, 50]
export const FOODS = ['meat', 'veggies', 'fish', 'candy', 'cookedMeat']
// Odds of each kind of prize (they add up to 1).
export const PRIZES = { coins: 0.4, ammo: 0.3, food: 0.3 }

export class PetSniffer {
  constructor(survival) {
    this.s = survival
    this.wait = FIRST_S
    this.hunt = null // { pet, kind: 'animal'|'zombie', name, phase, t, spot }
    this.finds = 0
  }

  possible() {
    const s = this.s
    return !!s.active && !s.dead && !!s.bm.world && !s.party && !s.td && !s.escape && !s.training && !s.goldFog && !s.speedrun && !s.moon?.on && !s._noAnimals && !s.frisbee?.fetch && !s.petTricks?.going && !s.bath?.session
  }

  // My pets following me close by: { pet, kind, name, x, z }.
  pets() {
    const s = this.s
    const me = s.bodyPos()
    const out = []
    const guest = s.net && !s.net.isHost
    if (!guest) {
      for (const a of s.animals?.list || []) {
        if (!a.tamed || a.owner || a.ridden || a.dying) continue
        out.push({ pet: a, kind: 'animal', name: t(animalNameKey(a.kind)) })
      }
    }
    const z = s.pet?.pet
    if (z && s.pet.data) out.push({ pet: z, kind: 'zombie', name: zombieName(s.pet.data.name) })
    return out.filter((p) => Math.hypot(p.pet.x - me.x, p.pet.z - me.z) < NEAR_ME)
  }

  // Who moves the pet: tamed animals carry their own flags, the Pet Zombie
  // keeps them on its owner (PetZombie).
  _holder(h) {
    return h.kind === 'zombie' ? this.s.pet : h.pet
  }

  _still(h) {
    const s = this.s
    if (h.kind === 'zombie') return s.pet?.pet === h.pet
    return h.pet.tamed && !h.pet.ridden && !h.pet.dying && (s.animals?.list || []).includes(h.pet)
  }

  update(dt) {
    const s = this.s
    if (!s.active) return
    if (!this.hunt) {
      if (!this.possible()) return
      this.wait -= dt
      if (this.wait <= 0 && !this.start()) this.wait = 20
      return
    }
    const h = this.hunt
    const me = s.bodyPos()
    if (!this.possible() || !this._still(h) || Math.hypot(h.pet.x - me.x, h.pet.z - me.z) > LEAVE_R) {
      if (this.possible() && this._still(h)) s._message(t('psGaveUp', { name: h.name }), 3)
      return this._stop(EVERY_MIN / 2)
    }
    const who = this._holder(h)
    h.t += dt
    if (h.phase === 'sniff') {
      who.goTo = { x: h.pet.x, z: h.pet.z }
      who.sniffing = true
      if (h.t >= SNIFF_S * 0.5 && !h.sniffed2) {
        h.sniffed2 = true
        this._sound('petSniff')
      }
      if (h.t >= SNIFF_S) {
        const spot = this._spot(h.pet)
        if (!spot) {
          s._message(t('psNothing', { name: h.name }), 3)
          return this._stop(EVERY_MIN / 2)
        }
        h.spot = spot
        h.phase = 'run'
        h.t = 0
        who.sniffing = false
        who.goTo = spot
        s._message(t('psSmelled', { name: h.name }), 3)
      }
    } else if (h.phase === 'run') {
      const d = Math.hypot(h.pet.x - h.spot.x, h.pet.z - h.spot.z)
      if (d < ARRIVE_R || h.t >= RUN_S) {
        // Stuck: digs right where it is.
        if (d >= ARRIVE_R) h.spot = { x: h.pet.x, y: h.pet.y, z: h.pet.z }
        h.phase = 'dig'
        h.t = 0
        h._clod = 0
        who.goTo = { x: h.pet.x, z: h.pet.z }
        who.digging = true
      }
    } else if (h.phase === 'dig') {
      h._clod -= dt
      if (h._clod <= 0) {
        h._clod = 0.3
        if (h.kind === 'animal') h.pet.biteT = 0.25
        this._dirt(h.pet, 4)
      }
      if (h.t >= DIG_S) return this._prize(h)
    }
    const shown = h.phase === 'sniff' ? 'psPillSniff' : h.phase === 'run' ? 'psPillRun' : 'psPillDig'
    showPill('sniffer', t(shown, { name: h.name }), h.phase === 'dig')
  }

  // A pet close by starts sniffing. -> true if one did.
  start() {
    const all = this.pets()
    if (!all.length) return false
    const h = all[Math.floor(Math.random() * all.length)]
    this.hunt = { ...h, phase: 'sniff', t: 0, spot: null }
    const who = this._holder(h)
    who.goTo = { x: h.pet.x, z: h.pet.z }
    who.sniffing = true
    this.s._message(t('psSniff', { name: h.name }), 3)
    showPill('sniffer', t('psPillSniff', { name: h.name }))
    this._sound('petSniff')
    return true
  }

  // Dry, open ground RUN_MIN..RUN_MAX from the pet, not in camp.
  _spot(from) {
    const s = this.s
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2
      const d = RUN_MIN + Math.random() * (RUN_MAX - RUN_MIN)
      const x = Math.floor(from.x + Math.cos(a) * d) + 0.5
      const z = Math.floor(from.z + Math.sin(a) * d) + 0.5
      if (s.camp?.inside?.(x, z, 2)) continue
      const y = s._groundUnder(x, from.y + 8, z)
      if (!Number.isFinite(y) || Math.abs(y - from.y) > 4) continue
      const under = s.bm.getBlockAt(Math.floor(x), Math.floor(y) - 1, Math.floor(z))
      if (!under || under === 'water' || under === 'lava') continue
      if (s.bm.getBlockAt(Math.floor(x), Math.floor(y), Math.floor(z))) continue
      return { x, y, z }
    }
    return null
  }

  // What comes out of the hole.
  roll() {
    const r = Math.random()
    if (r < PRIZES.coins) return 'coins'
    return r < PRIZES.coins + PRIZES.ammo ? 'ammo' : 'food'
  }

  _prize(h, kind = this.roll()) {
    const s = this.s
    const { x, z } = h.spot || h.pet
    const y = h.pet.y
    this._dirt(h.pet, 14)
    // Digging makes it muddy (Pet Bath, PetBath.js).
    s.bath?.addMud(h.pet, DIG_MUD)
    this.finds++
    s.stats.petFinds = (s.stats.petFinds || 0) + 1
    if (kind === 'coins') {
      const [lo, hi] = COINS
      const before = s._coinsEarned
      s._earn(lo + Math.floor(Math.random() * (hi - lo + 1)), 'chests')
      s._message(t('psCoins', { name: h.name, c: s._coinsEarned - before }), 4)
    } else {
      const id = kind === 'ammo' ? 'ammobox' : FOODS[Math.floor(Math.random() * FOODS.length)]
      s._drops?.spawnItem(id, x, y + 0.6, z)
      s._message(t('psItem', { name: h.name, item: itemName(id) }), 4)
    }
    this._sound('detectorFound')
    s._renderHud?.()
    this.lastPrize = kind
    this._stop(EVERY_MIN + Math.random() * (EVERY_MAX - EVERY_MIN))
  }

  _dirt(p, n) {
    const s = this.s
    const B = s.B
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      s._fx?.spark(p.x * B, (p.y + 0.2) * B, p.z * B, { life: 0.7, from: 0.16, to: 0.06, gravity: 10, color: 0x6b4a2a, vel: { x: Math.cos(a) * 1.6 * B, y: 3.5 * B, z: Math.sin(a) * 1.6 * B } })
    }
  }

  _sound(kind) {
    try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
  }

  _stop(wait = EVERY_MIN) {
    const h = this.hunt
    if (h) {
      const who = this._holder(h)
      if (who) {
        who.goTo = null
        who.sniffing = false
        who.digging = false
      }
    }
    this.hunt = null
    hidePill('sniffer')
    this.wait = wait
  }

  // A new run.
  clear() {
    this._stop(FIRST_S)
    this.finds = 0
  }
}
