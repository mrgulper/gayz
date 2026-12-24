// What every gun does in Map 1 (the block city) - picked at the start of a
// run from the homepage (2026-10-09, Gaymi: "make the weapons choosable
// like the old Map 1, pickable at the start when joining a game"). The old
// Map 1's weapon code was deleted with it, so these are fresh numbers for
// the block city's zombies (100 health on wave 1, BuildSurvival.js).
//
// damage   per hit (per pellet for shotguns), before upgrades
// rate     seconds between shots
// auto     keeps firing while the button is held
// mag      shots per magazine; reserve = spare ammo at the start
// reload   seconds
// pellets  rays per shot, spread = how far they fan out (radians)
// range    blocks (Infinity = until a wall)
// blast    blocks: everything that close to where it hits is damaged too
//          (with a fireball - PlayFx.explode)
// Special abilities (2026-10-17, Gaymi: "check each gun's name and give
// the special ones its ability"):
// burn     seconds a zombie keeps burning after the Flamethrower hits it
// pierce   zombies one shot goes through (Crossbow bolt, AWP round)
// slow     seconds a Void Ripper hit slows a zombie down
// cleave   zombies one Tomahawk swing (or Chainsaw tick) can hit at once
// saw      the Chainsaw: loud, never thrown
// fuel     shows a fuel tank instead of bullets (mag = one tank)
// scope    aiming looks through a scope zoomed this many times
//          (BuildTryMode._updateScope)
// heavy    walking speed while holding it (2026-11-13, Gaymi: "only make it
//          like holding a rock when they're holding something actually
//          heavy") - since 2026-11-16 only the Minigun and GPMG (Gaymi:
//          "just the minigun and gpmg"); everything else is full speed
// Ammo is what the real gun holds and what someone would carry for it
// (2026-10-30, Gaymi: "make the ammo based on how much ammo they would
// actually have irl") - the comment above each gun says which real gun.
import { ownsShopCosmetic } from './Cosmetics.js'
import { COMING_SOON_WEAPON_IDS } from './ComingSoonWeapons.js'

export const HEAVY = 0.85
export const PLAY_WEAPONS = {
  // Havoc - an AK-47: 30-round magazine, a soldier carries 7 (210 spare)
  rifle: { damage: 34, rate: 0.11, auto: true, mag: 30, reserve: 210, reload: 1.6 },
  // Scrapper - an M1911: 7 rounds a magazine, 6 spare magazines
  pistol: { damage: 42, rate: 0.22, mag: 7, reserve: 42, reload: 1.2 },
  // Outlaw - a six-shooter: 6 in the cylinder, 6 speed loaders
  revolver: { damage: 70, rate: 0.4, mag: 6, reserve: 36, reload: 2.1 },
  // Buzzsaw - an M134 minigun: a 1500-round belt box, one spare
  minigun: { damage: 20, rate: 0.05, auto: true, mag: 1500, reserve: 1500, reload: 3.6, heavy: HEAVY },
  // Boomstick - a pump shotgun: 8 shells in the tube, 24 on a shell belt
  shotgun: { damage: 18, rate: 0.75, mag: 8, reserve: 24, reload: 2.2, pellets: 8, spread: 0.075 },
  // Farsight - a .338 sniper rifle (AWM): 5 a magazine, 40 rounds carried
  awp: { damage: 180, rate: 1.25, mag: 5, reserve: 40, reload: 2.6, pierce: 4, scope: 4 },
  // Dragonbreath - a backpack flamethrower: one tank is ~6 seconds of fire, one spare
  flamethrower: { damage: 11, rate: 0.06, auto: true, mag: 100, reserve: 100, reload: 2.4, range: 7, pellets: 3, spread: 0.06, burn: 3, fuel: true },
  // Skybreaker - an RPG-7: one rocket loaded, 4 carried
  rocket: { damage: 200, rate: 1.4, mag: 1, reserve: 4, reload: 2.4, blast: 3 },
  // Quill - a crossbow: one bolt, a quiver of 12
  crossbow: { damage: 120, rate: 0.9, mag: 1, reserve: 12, reload: 0.9, pierce: 3 },
  // Thumper - a 6-shot revolver grenade launcher (M32): 6 loaded, 18 carried
  launcher: { damage: 130, rate: 0.7, mag: 6, reserve: 18, reload: 2.6, blast: 2.5 },
  // Whisper - an MP5-SD: 30-round magazine, 5 spare
  suppressedsmg: { damage: 22, rate: 0.07, auto: true, mag: 30, reserve: 150, reload: 1.5 },
  // Void Ripper - made up, no real gun
  voidripper: { damage: 48, rate: 0.16, auto: true, mag: 24, reserve: 120, reload: 1.8, slow: 2 },
  // Bulldog - a GPMG (FN MAG): 100-round belt, 4 spare belts
  gpmg: { damage: 30, rate: 0.085, auto: true, mag: 100, reserve: 400, reload: 3.2, heavy: HEAVY },
  // Fang - a combat knife
  melee: { damage: 75, rate: 0.45, auto: true, mag: Infinity, reserve: Infinity, reload: 0, range: 2.6, melee: true },
  // Cleaver - a tomahawk. Slower than the knife but hits harder and
  // reaches a little further.
  tomahawk: { damage: 120, rate: 0.7, auto: true, mag: Infinity, reserve: Infinity, reload: 0, range: 3, melee: true, cleave: 3 },
  // Boomerang - made up, a carved wooden one (2026-11-29, Deathmatch nine
  // ideas batch 6). Every click throws it (never swung): it flies out,
  // turns and comes back to your hand, hitting what it passes on the way
  // out and on the way back (PlayThrow.js, `boomerang`). Bought once in
  // Shop > Weapons (SHOP_WEAPONS) or grabbed from a Deathmatch pickup.
  // Damage is a guess.
  boomerang: { damage: 50, rate: 0.3, auto: true, mag: Infinity, reserve: Infinity, reload: 0, range: 3, melee: true, boomerang: true },
  // Slingshot - made up, a wooden Y with a rubber band (2026-11-29, ten
  // ideas batch 2). A free starter: weak, about one shot a second, never
  // runs out. Each shot is a real pebble (PlayThrow.pebble): it flies in
  // an arc, bounces off blocks up to 3 times and knocks a zombie it hits
  // well back. Not a melee weapon. Damage and rate are guesses.
  slingshot: { damage: 18, rate: 0.9, auto: false, mag: Infinity, reserve: Infinity, reload: 0, range: 40, sling: true },
  // Bow - a wooden recurve bow (2026-12-02, idea list "Archery / Bow"). A
  // free starter. Hold fire to pull the string back, let go to shoot
  // (PlayBow.js): a longer pull flies faster and hits harder. Each arrow is
  // real (PlayThrow.arrow) and sticks where it lands - walk over it to get
  // it back. One arrow on the string, a quiver of 24. Numbers are guesses.
  bow: { damage: 80, rate: 0.3, auto: false, mag: 1, reserve: 24, reload: 0.35, range: 60, bow: true },
  // Lasso - a rope loop (2026-11-29, ten ideas batch 4). A free starter:
  // no damage. A click throws the loop (PlayLasso.js): a zombie it catches
  // is tangled, dragged as you walk, and yanked in on the next click; an
  // animal it catches is caught like with a Catch Trap. Never players.
  // Chainsaw - made up, an orange petrol saw (2026-12-05, ninth idea list
  // #2). Hold fire to keep cutting: every tick hits up to `cleave` zombies
  // in front of you. Runs on fuel like the Flamethrower (one tank is ~10 s
  // of cutting) and is LOUD (LoudGuns.js) - zombies hear it. Bought once
  // in Shop > Weapons. Numbers are guesses.
  chainsaw: { damage: 16, rate: 0.1, auto: true, mag: 100, reserve: 300, reload: 2.5, range: 2.4, melee: true, saw: true, cleave: 4, fuel: true },
  // Old Sparkle - the story's golden gun (OldSparkle.js, 2026-12-24): strong,
  // slow shots. Only in the story's Chapters 4 and 5, and only picking up loot
  // gives it more shots. Guesses. (Its `scope` comes and goes: OldSparkle.js.)
  sparkle: { damage: 240, rate: 0.8, mag: 6, reserve: 18, reload: 1.7, pierce: 2 },
  lasso: { damage: 0, rate: 0.5, auto: false, mag: Infinity, reserve: Infinity, reload: 0, range: 16, lasso: true },
}

// Picked when nothing has been chosen yet (and for the Map Editor's own
// Play, which has no picker).
export const DEFAULT_PLAY_WEAPON = 'rifle'

// Guns shown as Coming Soon (2026-10-18, Gaymi: "make crossbow, grenade
// lancher, minigun, mp5-sd and revoler as coming soon"): greyed out with a
// Coming Soon tag in the weapon picker and Inventory > Weapons, and can't
// be picked, switched to or brought back by a saved game.
export const COMING_SOON_WEAPONS = new Set(COMING_SOON_WEAPON_IDS)
// Weapons bought in Shop > Weapons (ShopWeapons.js) with coins: id ->
// price (a guess). Owned ones live in game.shopCosmetics like every other
// Shop buy (so Cloud Save carries them). Until bought they show locked
// with an "In the Shop" tag in the weapon picker and Inventory > Weapons.
export const SHOP_WEAPONS = { boomerang: 15000, chainsaw: 8000 }
export const ownsWeapon = (id) => !(id in SHOP_WEAPONS) || ownsShopCosmetic(id)
// Guns only the story hands out: in no list, never picked or saved. id ->
// its name's key.
export const STORY_GUNS = { sparkle: 'gfSparkle' }
export const canPlayWeapon = (id) => !!PLAY_WEAPONS[id] && !(id in STORY_GUNS) && !COMING_SOON_WEAPONS.has(id) && ownsWeapon(id)

// Ammo pickups (chests, the Trader's ammo box) are written for the rifle's
// spare rounds; other guns get the same share of their own reserve.
export function ammoFor(weaponId, rifleAmount) {
  const w = PLAY_WEAPONS[weaponId] || PLAY_WEAPONS[DEFAULT_PLAY_WEAPON]
  if (!Number.isFinite(w.reserve)) return 0
  return Math.max(1, Math.round((rifleAmount * w.reserve) / PLAY_WEAPONS.rifle.reserve))
}

// 0-1 bars for the picker: damage per second, how fast it fires, ammo.
export function weaponBars(weaponId) {
  const w = PLAY_WEAPONS[weaponId]
  if (!w) return { damage: 0, rate: 0, ammo: 0 }
  const dps = (w.damage * (w.pellets || 1) * (w.blast ? 2 : 1)) / w.rate
  return {
    damage: Math.min(1, (w.damage * (w.pellets || 1)) / 200),
    rate: Math.min(1, 0.05 / w.rate + (dps > 400 ? 0.1 : 0)),
    ammo: Number.isFinite(w.reserve) ? Math.min(1, (w.mag + w.reserve) / 600) : 1,
  }
}
