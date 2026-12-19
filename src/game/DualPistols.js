// Dual Pistols (2026-12-03, sixth idea list #7: "one gun per hand").
// Owned by BuildSurvival (`survival.dual`).
//
// - A Second Scrapper is bought once per game in the Shop (Items tab) or
//   found now and then in a Loot Chest. It lasts for that game (a saved
//   game keeps it).
// - While you own it and hold the Scrapper (the pistol), you hold one in
//   each hand: shots go left, right, left... so it fires faster
//   (DUAL.rate), the magazine is both guns' (DUAL.mag) and a reload takes
//   longer (two guns to load). There are no sights to look down with two
//   guns, so the right button doesn't aim (BuildTryMode.aimZooms) and the
//   shots spread a little (DUAL.spread).
// - The second gun shows in your left hand on screen (BuildTryMode
//   `_gun2`), on your body in third person and to the other players on a
//   server (PlayNet `dw`, HeldWeapon.holdOffhand).
// - Player 1 only (Couch Co-op's Player 2 has their own shop). Party
//   modes (Deathmatch and the rest) and spin ring games are left out.
import { PLAY_WEAPONS } from './PlayWeapons.js'
import { gunOk } from './GunRules.js'
import { t } from './i18n.js'

// Guessed numbers. The Scrapper alone: 42 damage, a shot every 0.22 s,
// 7 rounds, 1.2 s reload.
export const DUAL = { ...PLAY_WEAPONS.pistol, rate: 0.13, mag: PLAY_WEAPONS.pistol.mag * 2, reload: 1.9, spread: 0.018, pellets: 1 }
export const DUAL_COST = 150
export const DUAL_CHEST_CHANCE = 0.08

export class DualPistols {
  constructor(survival) {
    this.s = survival
    this.owned = false
    // The hand the next shot comes from.
    this.left = false
  }

  // A new game: one gun again.
  clear() {
    this.owned = false
    this.left = false
  }

  // Can this game have a second pistol at all?
  get allowed() {
    const s = this.s
    return !!s.active && !s.party && !s.ring && gunOk(s, 'pistol')
  }

  // Two guns in your hands right now?
  get on() {
    const s = this.s
    return this.owned && this.allowed && s.weaponId === 'pistol' && !s.holding
  }

  // The Second Scrapper: from the Shop or a Loot Chest. false if you
  // already have one (or this game can't have one).
  give() {
    const s = this.s
    if (this.owned || !this.allowed) return false
    this.owned = true
    this.left = false
    // It comes loaded: holding the Scrapper, its rounds go straight in.
    if (s.weaponId === 'pistol' && Number.isFinite(s.mag)) s.mag = Math.min(s.magSize(), s.mag + PLAY_WEAPONS.pistol.mag)
    s.bm.tryMode._showGun()
    s._message(t(s.weaponId === 'pistol' ? 'dualGot' : 'dualGotSwitch'), 5)
    s._renderHud()
    return true
  }

  // One shot fired: the next one comes from the other hand. -> the hand
  // this one came from (true = left).
  shot() {
    const was = this.left
    this.left = !this.left
    return was
  }
}
