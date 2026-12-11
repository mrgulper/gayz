// The inventory in a game (2026-10-18, Gaymi: "for inventory when clicking
// tab make it like bloxd but 10x10 squares", and picked everything for
// what goes in it). Owned by BuildSurvival (`survival.inv`):
//
//   - 5 armor slots on top (helmet, chestplate, leggings, boots, shield):
//     worn armor takes ARMOR_PER_POINT of every hit per point (capped);
//   - a 10 x 10 grid, and the 10-slot hotbar under it (keys 1-0 / wheel);
//   - your gun: only the one picked at the start, in hotbar slot 1 (2026-10-18,
//     Gaymi: "only the first gun should be in your inventory, not all guns,
//     but when you switch it will change") - Switch Weapon swaps it;
//   - blocks you break (stacks of BLOCK_STACK) - hold one and right-click
//     to place it; blocks placed in a game go away again when it ends,
//     like broken ones come back;
//   - loot from chests: health packs (click to heal), ammo boxes (click to
//     refill the held gun) and armor pieces.
// Tab opens it (BuildMode.togglePicker); drag items between slots with the
// mouse or a finger, Shift-click moves an item between the hotbar and the
// grid. Saved with the game (serialize / restore).
// Pointing at an item (in the panel or on the hotbar) shows a card with its
// name and what it does (#play-item-tip, 2026-10-26); on phones, holding a
// finger on it shows the card for a moment.
// Drop and Lock (2026-10-30, Gaymi: "a Q for dropping items in game" and a
// lock so "you can't drop unless you unlock it"): the Drop key (Q, Settings >
// Controls) throws one of the held item forward - or, with the panel open,
// one of the item under the pointer. Right-click a slot (double-tap on
// phones) locks it: a lock shows on its corner and it can't be dropped.
// Guns are never dropped (you carry just the one).
import { MagicEightBall } from './MagicEightBall.js'
import { YoYo } from './YoYo.js'
import { Kaleidoscope } from './Kaleidoscope.js'
import { PocketOrrery } from './PocketOrrery.js'
import { SlidingPuzzle } from './SlidingPuzzle.js'
import { SnowGlobe } from './SnowGlobe.js'
import { BubbleWrap } from './BubbleWrap.js'
import { Harmonica } from './Harmonica.js'
import { BottleFlip } from './BottleFlip.js'
import { Origami } from './Origami.js'
import { t } from './i18n.js'
import { getKeyFor, keyLabel } from './Keybinds.js'
import { PLAY_WEAPONS, DEFAULT_PLAY_WEAPON, canPlayWeapon } from './PlayWeapons.js'
import { PlayCrafting } from './PlayCrafting.js'
import { HELI_FUEL_S } from './Vehicles.js'
import { TANK as WATER_TANK } from './WaterGun.js'
import { SHRINK_S } from './ShrinkRay.js'
import { RANGE as GRAPPLE_RANGE } from './Grapple.js'
import { OPEN_H as WING_OPEN_H } from './Wingsuit.js'
import { QUIET_HEAR } from './Rides.js'
import { MIN_DROP as BUNGEE_MIN_DROP } from './Bungee.js'
import { noteItem as noteMuseumItem } from './CampMuseum.js'
import { hintOk } from './GameplayAssist.js'
import { cleanRoll, mergeGun, rollLine, tierName } from './RolledGuns.js'

// How long the item card stays after a finger lets go (phones).
const TIP_TOUCH_MS = 1600
// Two taps on the same slot this close together lock / unlock it (phones).
const DOUBLE_TAP_MS = 350
const LOCK_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="2.5" y="7" width="11" height="8" rx="1.5" fill="currentColor"/></svg>'

export const GRID_SIZE = 100
export const HOTBAR_SIZE = 10
export const ARMOR_SLOTS = ['helmet', 'chestplate', 'leggings', 'boots', 'shield']
// Blocks and items stack up to 999 a slot (2026-10-19, Gaymi: "the hotbar
// max at 999 not just 8"); guns and armour stay one each.
const BLOCK_STACK = 999
export const START_TRAPS = 3
const ITEM_STACK = 999
const ARMOR_PER_POINT = 0.04
const MAX_ARMOR_CUT = 0.6

// Items that aren't guns or blocks.
export const ITEMS = {
  healthpack: { key: 'invHealthPack', heal: 40 },
  // Stops a Blood Trail and heals a little (BloodTrail.js).
  bandage: { key: 'invBandage', heal: 10, bandage: true },
  // From animals (PlayAnimals.js): click with it held to eat it.
  meat: { key: 'invMeat', heal: 25 },
  // From a Crop Plot (SpecialBlocks.js).
  veggies: { key: 'invVeggies', heal: 15 },
  ammobox: { key: 'invAmmoBox', ammo: 0.5 },
  // Thrown to catch a weakened zombie or animal (PlayCatch.js).
  catchTrap: { key: 'invTrap', trap: true },
  // Crafting materials (PlayCrafting.js): dropped by zombies / from crops.
  zombieGoo: { key: 'invZombieGoo', material: true },
  plantFiber: { key: 'invPlantFiber', material: true },
  // Smeared on: zombies ignore you for a while (BuildSurvival.disguise).
  gooDisguise: { key: 'invGooDisguise', disguise: 30 },
  // Crafted vehicles and the helicopter's fuel (Vehicles.js): used to put
  // one down / fill one up.
  boat: { key: 'invBoat', vehicle: 'boat' },
  helicopter: { key: 'invHelicopter', vehicle: 'heli' },
  heliFuel: { key: 'invHeliFuel', fuel: true },
  // Runs on Heli Fuel too (2026-11-01).
  hotAirBalloon: { key: 'invBalloon', vehicle: 'balloon' },
  // Fishing (Fishing.js): the rod (bought from the Trader, never used up)
  // and what it pulls out of the water.
  fishingRod: { key: 'invFishingRod', rod: true },
  fish: { key: 'invFish', heal: 20 },
  goldenFish: { key: 'invGoldenFish', heal: 60 },
  oldBoot: { key: 'invOldBoot', junk: true },
  // From a Pinata Zombie (BuildSurvival._pinataLoot).
  candy: { key: 'invCandy', heal: 10 },
  // Winter (Snowballs.js): thrown, freezes a zombie.
  snowball: { key: 'invSnowball', snowball: true },
  // Thrown: a fire pool where it breaks (Molotov.js).
  molotov: { key: 'invMolotov', molotov: true },
  // Thrown: a flash that stuns zombies (Flashbang.js).
  flashbang: { key: 'invFlashbang', flashbang: true },
  // Fired up: a flare that lights the sky and calls a crate (FlareGun.js).
  flareGun: { key: 'invFlareGun', flareGun: true },
  // Thrown: a wind-up robot that zombies chase (WindUpToy.js).
  windUpToy: { key: 'invWindUpToy', windUp: true },
  // Fixes a sprained ankle at once (SprainedAnkle.js).
  splint: { key: 'invSplint', splint: true },
  // Loads a magazine of fire bullets (FireRounds.js).
  fireRounds: { key: 'invFireRounds', fireRounds: true },
  // Finds buried loot (MetalDetector.js), never used up.
  metalDetector: { key: 'invMetalDetector', detector: true },
  // Treasure Maps (TreasureMaps.js): zombies drop pieces, three craft a map.
  mapPiece: { key: 'invMapPiece', material: true },
  treasureMap: { key: 'invTreasureMap', treasure: true },
  // Kite (Kites.js): let up / reeled in, never used up.
  kite: { key: 'invKite', kite: true },
  // Skateboard (Skateboards.js) and Boombox (DanceOff.js), never used up.
  skateboard: { key: 'invSkateboard', skate: true },
  // Sled (Sleds.js), never used up.
  sled: { key: 'invSled', sled: true },
  boombox: { key: 'invBoombox', boombox: true },
  // Found lying about the world (WorldFinds.js), never used up: Bike and
  // Hoverboard (Rides.js).
  bike: { key: 'invBike', ride: true },
  hoverboard: { key: 'invHoverboard', ride: true },
  // Unicycle (Rides.js, 2026-12-05): fastest, but wobbly.
  unicycle: { key: 'invUnicycle', ride: true },
  // Pogo Stick (Rides.js, 2026-12-05): bounce along, hold Jump for big bounces.
  pogoStick: { key: 'invPogoStick', ride: true },
  // Submarine (Vehicles.js) and Rocket (MoonTrip.js).
  submarine: { key: 'invSubmarine', vehicle: 'sub' },
  // Jet Ski (Vehicles.js) and Bungee Cord (Bungee.js), 2026-11-09.
  jetSki: { key: 'invJetSki', vehicle: 'jetski' },
  bungeeCord: { key: 'invBungee', bungee: true },
  rocket: { key: 'invRocket', rocket: true },
  // Time Machine and Time Pass (TimeMachine.js, 2026-11-06).
  timeMachine: { key: 'invTimeMachine', timeMachine: true },
  timePass: { key: 'invTimePass', timePass: true },
  // Water Gun (WaterGun.js) and Brain Snack (PetZombie.js), 2026-11-06.
  waterGun: { key: 'invWaterGun', water: true },
  // Shrink Ray (ShrinkRay.js, 2026-11-27): a rare find, never used up.
  shrinkRay: { key: 'invShrinkRay', shrink: true },
  // Grappling Hook (Grapple.js, 2026-11-28): bought or crafted, never used up.
  grappleHook: { key: 'invGrapple', grapple: true },
  brainSnack: { key: 'invBrainSnack', petTreat: true },
  // Cooked on a Campfire (Hunger.js, 2026-11-06): heal and fill you more.
  cookedMeat: { key: 'invCookedMeat', heal: 40 },
  cookedFish: { key: 'invCookedFish', heal: 35 },
  // The Story Campaign's last chapter (Campaign.js): handed to Dr. Goo.
  theCure: { key: 'invTheCure', cure: true },
  // Wingsuit (Wingsuit.js): works from the bag, never used up.
  wingsuit: { key: 'invWingsuit', wing: true },
  // Potions (Potions.js): drunk for 30 seconds of an effect.
  potionSpeed: { key: 'invPotionSpeed', potion: true },
  potionInvis: { key: 'invPotionInvis', potion: true },
  potionGiant: { key: 'invPotionGiant', potion: true },
  potionTiny: { key: 'invPotionTiny', potion: true },
  // Night Vision Goggles (NightVision.js, 2026-12-05): put on / taken
  // off, never used up.
  nightGoggles: { key: 'invGoggles', goggles: true },
  // Frisbee (FrisbeeFetch.js, 2026-12-05): thrown for your pet, never used up.
  frisbee: { key: 'invFrisbee', frisbee: true },
  // Magic 8-Ball (MagicEightBall.js, 2026-12-05): held + click = ask it
  // something; never used up.
  magic8Ball: { key: 'inv8Ball', eightBall: true },
  // Yo-Yo (YoYo.js, 2026-12-05): held + click = throw it and do tricks;
  // never used up.
  yoyo: { key: 'invYoyo', yoyo: true },
  // Kaleidoscope (Kaleidoscope.js, 2026-12-06): held + click = the world
  // as a turning mirror pattern; never used up.
  kaleidoscope: { key: 'invKaleido', kaleido: true },
  // Pocket Orrery (PocketOrrery.js, 2026-12-11): held + click = the Sun
  // and planets going round at their real speeds; never used up.
  orrery: { key: 'invOrrery', orrery: true },
  // Sliding Puzzle (SlidingPuzzle.js, 2026-12-06): held + click = slide
  // the tiles back into a zombie picture; never used up.
  slidePuzzle: { key: 'invSlidePuzzle', slidePz: true },
  // Snow Globe (SnowGlobe.js, 2026-12-06): held + click = shake it, or
  // set it down as decoration (Use picks it back up).
  snowGlobe: { key: 'invSnowGlobe', globe: true },
  // Riot Shield (RiotShield.js, 2026-12-06): held = bites from the front
  // are blocked; click = shove. Never used up.
  riotShield: { key: 'invRiotShield', riot: true },
  // Bubble Wrap (BubbleWrap.js, 2026-12-06): held + click = pop a sheet;
  // a finished sheet is used up.
  bubbleWrap: { key: 'invBubbleWrap', wrap: true },
  // Harmonica (Harmonica.js, 2026-12-06): held + click = play notes and
  // little tunes; never used up.
  harmonica: { key: 'invHarmonica', harp: true },
  // Bottle Flip (BottleFlip.js, 2026-12-06): held + click = flip a water
  // bottle and land it upright; never used up.
  bottleFlip: { key: 'invBottleFlip', bflip: true },
  // Origami Paper (Origami.js, 2026-12-06): held + click = fold a crane,
  // frog or boat; setting it down uses a sheet (Use unfolds it back).
  origami: { key: 'invOrigami', fold: true },
  // Pet Biscuit (PetTricks.js, 2026-12-05): held + click = the Tricks
  // card; a lesson eats one.
  petBiscuit: { key: 'invPetBiscuit', biscuit: true },
  // Marshmallow (MarshmallowRoast.js, 2026-12-05): held + click by a fire
  // = the Roast pop-up; eaten when you pull it.
  marshmallow: { key: 'invMarshmallow', mallow: true },
  // Jetpack (Jetpack.js): works from the bag; its fuel refills it.
  jetpack: { key: 'invJetpack', jet: true },
  jetFuel: { key: 'invJetFuel', refill: true },
  helmet: { key: 'invHelmet', armor: 2, slot: 0 },
  chestplate: { key: 'invChestplate', armor: 4, slot: 1 },
  leggings: { key: 'invLeggings', armor: 3, slot: 2 },
  boots: { key: 'invBoots', armor: 1, slot: 3 },
  shield: { key: 'invShield', armor: 2, slot: 4 },
}

// Each animal's own drop, a body part ('meat_<kind>', PlayAnimals.js): eaten
// like Meat. key names it ({animal} = its translated animal name), icon is
// which picture it uses, tint the animal's colour (a 0xRRGGBB number).
export function addAnimalMeat(id, { key, animalKey, icon, tint }) {
  ITEMS[id] = { key, animalKey, icon, tint, heal: ITEMS.meat.heal }
}

// Worth a second press before dropping (Confirm Before Dropping Rare
// Items): armor and prize items - not food, ammo or health packs.
const RARE_DROP_CONFIRM_MS = 3000
export function isRareItem(it) {
  const def = it?.kind === 'item' ? ITEMS[it.id] : null
  return !!def && (!!def.armor || !(def.heal || def.ammo || def.trap || def.material || def.disguise || def.fuel || def.junk || def.snowball || def.molotov || def.flashbang || def.flareGun || def.windUp || def.splint || def.fireRounds || def.refill || def.bugJar))
}

// An item's name in the current language.
export function itemName(id) {
  const def = ITEMS[id]
  if (!def) return t(id)
  return def.animalKey ? t(def.key, { animal: t(def.animalKey) }) : t(def.key)
}

// Little pixel pictures for the items (16 x 16, drawn once).
export const ICON_PIXELS = {
  bandage: ['................', '................', '....########....', '...#wwwwwwww#...', '..#wwwwrrwwww#..', '..#wwwrrrrwww#..', '..#wwwwrrwwww#..', '...#wwwwwwww#...', '....###ww###....', '.......ww.......', '........ww......'],
  healthpack: ['................', '..############..', '.#wwwwwwwwwwww#.', '.#wwwwwrrwwwww#.', '.#wwwwwrrwwwww#.', '.#wwwrrrrrrwww#.', '.#wwwrrrrrrwww#.', '.#wwwwwrrwwwww#.', '.#wwwwwrrwwwww#.', '.#wwwwwwwwwwww#.', '..############..'],
  veggies: ['................', '.......gg.g.....', '......gggg......', '.......gg.......', '......oooo......', '.....oooooo.....', '.....oooooo.....', '......oooo......', '......oooo......', '.......oo.......', '.......oo.......'],
  meat: ['................', '..........ww....', '.........wwww...', '........wwww....', '.....mmmmww.....', '....mmmmmm......', '...mmmmmmmm.....', '...mmmmmmmm.....', '...mmmmmmmm.....', '....mmmmmm......', '.....mmmm.......'],
  ammobox: ['................', '................', '...yy.yy.yy.....', '...yy.yy.yy.....', '...yy.yy.yy.....', '.##############.', '.#gggggggggggg#.', '.#ggg######ggg#.', '.#gggggggggggg#.', '.#gggggggggggg#.', '.##############.'],
  helmet: ['................', '....########....', '...#iiiiiiii#...', '..#iiiiiiiiii#..', '..#iiiiiiiiii#..', '..#ii######ii#..', '..#i#......#i#..', '..##........##..'],
  chestplate: ['..###....###....', '.#iii#..#iii#...', '.#iiii##iiii#...', '..#iiiiiiii#....', '..#iiiiiiii#....', '..#iiiiiiii#....', '..#iiiiiiii#....', '..##########....'],
  leggings: ['..##########....', '..#iiiiiiii#....', '..#iiiiiiii#....', '..#iii##iii#....', '..#iii##iii#....', '..#iii##iii#....', '..#iii##iii#....', '..#####..####...'],
  boots: ['................', '..###....###....', '..#i#....#i#....', '..#i#....#i#....', '..#ii##..#ii##..', '..#iiii#.#iiii#.', '..######.######.'],
  catchTrap: ['................', '...##########...', '...#yyyyyyyy#...', '...##########...', '...#i.i..i.i#...', '...#i.i..i.i#...', '...#i.i..i.i#...', '...#i.i..i.i#...', '...##########...', '...#yyyyyyyy#...', '...##########...'],
  zombieGoo: ['................', '................', '.......vv.......', '......vvvv......', '.....vvlvvv.....', '....vvvvvlvv....', '....vlvvvvvv....', '...vvvvvvvvvv...', '...vvvvlvvvvv...', '....vvvvvvvv....', '.....vvvvvv.....'],
  plantFiber: ['................', '...g.......g....', '....g.....g.....', '....g..g..g.....', '.....g.g.g......', '.....g.g.g......', '......ggg.......', '......yyy.......', '......ggg.......', '......ggg.......', '.......g........'],
  gooDisguise: ['................', '......####......', '......#ww#......', '.....##ww##.....', '....#vvvvvv#....', '...#vvlvvvvv#...', '...#vvvvvlvv#...', '...#vlvvvvvv#...', '...#vvvvvvvv#...', '....#vvvvvv#....', '.....######.....'],
  boat: ['................', '................', '................', '.......##.......', '.......#w.......', '.......#ww......', '.......#www.....', '.......#........', '.##############.', '.#oooooooooooo#.', '..#oooooooooo#..', '...##########...'],
  helicopter: ['................', '.##############.', '.......##.......', '....######......', '...#yyyyyyy#....', '..#bbyyyyyyy####', '..#bbyyyyyyy#..#', '...#yyyyyyy#....', '....#######.....', '....#.....#.....', '..###########...'],
  hotAirBalloon: ['.....rrwwrr.....', '...rrrwwwwrrr...', '..rrrrwwwwrrrr..', '..rrrrwwwwrrrr..', '...rrrwwwwrrr...', '....rrwwwwrr....', '......#..#......', '......#..#......', '.....######.....', '.....#kkkk#.....', '.....######.....'],
  heliFuel: ['................', '......###.......', '.....#...#......', '...#########....', '...#rrrrrrr#....', '...#rryyyrr#....', '...#rryrrrr#....', '...#rryyrrr#....', '...#rryrrrr#....', '...#rrrrrrr#....', '...#########....'],
  fishingRod: ['..............k.', '.............k.w', '............k..w', '...........k...w', '..........k....w', '.........k.....w', '........k......w', '.......k.......r', '......k........w', '.....k..........', '....k...........', '...dd...........', '..dd............', '.dd.............'],
  fish: ['................', '................', '..........c.....', '.....cccccc...cc', '...cccccccccccc.', '..ccwccccccccc..', '..cccccccccccc..', '...cccccccccccc.', '.....cccccc...cc', '..........c.....'],
  goldenFish: ['................', '................', '..........y.....', '.....yyyyyy...yy', '...yyyyyylyyyyy.', '..yy#yyyyyyyyy..', '..yyyyyyyyylyy..', '...yyyyyyyyyyyy.', '.....yyyyyy...yy', '..........y.....'],
  oldBoot: ['................', '.....kkkk.......', '.....kkkk.......', '.....kkkk.......', '.....kkkk.......', '.....kkkk.......', '.....kkkkkkk....', '....kkkkkkkkkk..', '....kkkkkkkkkkk.', '....ddddddddddd.'],
  potionSpeed: ['.......##.......', '.......ww.......', '......#ww#......', '.....#cccc#.....', '....#cccccc#....', '....#cwcccc#....', '....#cccccc#....', '.....#cccc#.....', '......####......'],
  potionInvis: ['.......##.......', '.......ww.......', '......#ww#......', '.....#iiii#.....', '....#iiiiii#....', '....#iwiiii#....', '....#iiiiii#....', '.....#iiii#.....', '......####......'],
  potionGiant: ['.......##.......', '.......ww.......', '......#ww#......', '.....#vvvv#.....', '....#vvvvvv#....', '....#vwvvvv#....', '....#vvvvvv#....', '.....#vvvv#.....', '......####......'],
  potionTiny: ['.......##.......', '.......ww.......', '......#ww#......', '.....#rrrr#.....', '....#rrrrrr#....', '....#rwrrrr#....', '....#rrrrrr#....', '.....#rrrr#.....', '......####......'],
  jetpack: ['................', '...iiii..iiii...', '..iiriii.iiri...', '..iiiiiiiiiii...', '..iiiiiiiiiii...', '..iii..i..iii...', '..iii.....iii...', '...o.......o....', '...y.......y....', '..ooo.....ooo...'],
  jetFuel: ['................', '......###.......', '.....#...#......', '...#########....', '...#ooooooo#....', '...#ooyyyoo#....', '...#ooyoooo#....', '...#ooyyooo#....', '...#ooyoooo#....', '...#ooooooo#....', '...#########....'],
  mapPiece: ['................', '................', '..aaaaaaaa......', '..aaaakaaaa.....', '..akaaaaaaaa....', '..aaaaaaakaa....', '..aaakaaaaa.....', '..aaaaaaaaa.....', '..aaaaakaa......', '..aaaaaaa.......', '...aaaa.........'],
  treasureMap: ['................', '.aaaaaaaaaaaaaa.', '.akkaaaaaaaaaaa.', '.aaakkaaaaaaaaa.', '.aaaaakkaaraara.', '.aaaaaaakaarraa.', '.aaaaaaaaaarraa.', '.aaaaaaaaaraara.', '.aaakaaaaaaaaaa.', '.aakkkaaaaaaaaa.', '.aaakaaaaaaaaaa.', '.aaaaaaaaaaaaaa.'],
  skateboard: ['................', '................', '................', '................', '................', '.kkkkkkkkkkkkkk.', 'kooooooooooooook', '.kkkkkkkkkkkkkk.', '..ii........ii..', '..yy........yy..', '..yy........yy..'],
  bike: ['................', '................', '................', '..........dd....', '...rr.....r.....', '....rrrrrrr.....', '....r.r..r......', '..ddd..r.ddd....', '.d...d.rd...d...', '.d.i.d..d.i.d...', '.d...d..d...d...', '..ddd....ddd....'],
  hoverboard: ['................', '................', '................', '................', '................', '.dddddddddddddd.', 'dwwddddddddddwwd', '.cccccccccccccc.', '................', '..c..c..c..c..c.', '................'],
  pogoStick: ['....kkkkkkkk....', '.......rr.......', '.......rr.......', '.......rr.......', '.......rr.......', '.......rr.......', '.....kkrrkk.....', '.......rr.......', '......iiii......', '.......ii.......', '......iiii......', '.......dd.......'],
  unicycle: ['......####......', '.......yy.......', '.......yy.......', '.......yy.......', '.......yy.......', '.....dddddd.....', '....d..yy..d....', '...d...ii...d...', '...d..iiii..d...', '...d...ii...d...', '....d......d....', '.....dddddd.....'],
  jetSki: ['................', '................', '................', '................', '.......d........', '......ddd.......', '.......d........', '....kkkkk.......', '.wwwwwwwwwwwwr..', 'wwrrrrrrrrrrrrr.', '.wwwwwwwwwwwww..', '..cccccccccc....'],
  bungeeCord: ['......dddd......', '.....d....d.....', '.....d....d.....', '......dddd......', '.......gg.......', '......g..g......', '.......gg.......', '......g..g......', '.......gg.......', '......g..g......', '.......gg.......', '......ffff......'],
  sled: ['................', '................', '................', '................', '..rrrrrrrrrrrr..', '.rkrkrkrkrkrkr..', '..rrrrrrrrrrrr..', '...i........i...', '..iiiiiiiiiiiii.', '.i..............', '..ii............'],
  submarine: ['................', '................', '.......yy.......', '.......yy..d....', '......yyyy.d....', '..yyyyyyyyyyyy..', '.yyycyyccyycyyy.', 'dyyyyyyyyyyyyyyy', '.yyyyyyyyyyyyyy.', '..yyyyyyyyyyyy..'],
  rocket: ['.......r........', '......rrr.......', '......www.......', '.....wwwww......', '.....wwcww......', '.....wwwww......', '.....wwwww......', '.....wwwww......', '....rwwwwwr.....', '...rrwwwwwrr....', '...r.dddd..r....', '.......o........', '......ooo.......'],
  timeMachine: ['................', '.....cccccc.....', '....cwccccwc....', '...yyyyyyyyyy...', '...vvvvvvvvvv...', '..yvvvwwwwvvvy..', '..yvvwk..wwvvy..', '..yvvw.k..wvvy..', '..yvvwwwwwwvvy..', '...yyyyyyyyyy...', '...dddddddddd...', '..dddddddddddd..'],
  timePass: ['................', '................', '.yyyyyyyyyyyyyy.', '.y############y.', '.y#wwwwwwwwww#y.', '.y#w..k...ccw#y.', '.y#w...k..ccw#y.', '.y#w..kkk.ccw#y.', '.y#wwwwwwwwww#y.', '.y############y.', '.yyyyyyyyyyyyyy.'],
  grappleHook: ['.........dddd...', '........d...d...', '...........dd...', '..........d.d...', '.........d..d...', '........k.......', '.......k........', '......k.........', '.....k..........', '....k...........', '...k............', '..kk............', '..k.............'],
  shrinkRay: ['................', '............s...', '...........sss..', '.dddddddddssws..', '.diiiiiiiisswws.', '.dddddddddssws..', '...dd.d....sss..', '...dd.......s...', '..dd............', '..dd............'],
  waterGun: ['................', '................', '..oooooooooo....', '.occcccccccoo...', '.oooooooooooocc.', '.....ooo..o.....', '.....ooo........', '....ooo.........', '....ooo.........', '...ooo..........'],
  brainSnack: ['................', '.....pppppp.....', '...ppfppfpppp...', '..pfpppfppfppp..', '..ppfpppfpppfp..', '..pppfpppfpppp..', '...pppppppppp...', '.....pppppp.....', '.......kk.......', '.......kk.......', '.......kk.......'],
  cookedMeat: ['................', '..........ww....', '.........wwww...', '........wwww....', '.....kkkkww.....', '....kmkkmk......', '...kkkmkkkkk....', '...kmkkkkmkk....', '...kkkkmkkkk....', '....kkkkkk......'],
  cookedFish: ['................', '................', '..........k.....', '.....kkkkkk...kk', '...kkokkkkokkkk.', '..kkwkkkokkkkk..', '..kkkokkkkkokk..', '...kkkkkokkkkkk.', '.....kkkkkk...kk', '..........k.....'],
  theCure: ['.......##.......', '.......ww.......', '......#ww#......', '.....#llll#.....', '....#llllll#....', '....#lwlrll#....', '....#lrrrll#....', '....#llrlll#....', '.....#llll#.....', '......####......'],
  wingsuit: ['................', '.......dd.......', '......dddd......', 'r....dddddd....r', 'rr..dddddddd..rr', 'rrrrddddddddrrrr', '.rrrrddddddrrrr.', '..rrrddddddrrr..', '...rr.dddd.rr...', '......d..d......', '......d..d......', '.....dd..dd.....'],
  boombox: ['................', '....dddddddd....', '....d......d....', '.dddddddddddddd.', '.d############d.', '.d#iii#cc#iii#d.', '.d#i#i#cc#i#i#d.', '.d#iii####iii#d.', '.d############d.', '.dddddddddddddd.'],
  kite: ['.......r........', '......rry.......', '.....rrryy......', '....rrrryyy.....', '...rrrrryyyy....', '..yyyyyyrrrrr...', '...yyyyyrrrr....', '....yyyyrrr.....', '.....yyyrr......', '......yyr.......', '.......w........', '......b.w.......', '.........w......', '........b.w.....'],
  metalDetector: ['..........ddd...', '..........dyd...', '..........ddd...', '.........d......', '........d.......', '.......d........', '......d.........', '.....d..........', '....d...........', '..iiiii.........', '.iiiiiii........', '.iiibiii........', '..iiiii.........'],
  fireRounds: ['....o..o..o.....', '...oyoryoryo....', '...ryr.ryr.r....', '...yy.yy.yy.....', '...yy.yy.yy.....', '.##############.', '.#rrrrrrrrrrrr#.', '.#rrr#oooo#rrr#.', '.#rrrrrrrrrrrr#.', '.#rrrrrrrrrrrr#.', '.##############.'],
  molotov: ['.......ff.......', '.......oo.......', '.......ee.......', '......#gg#......', '......#gg#......', '.....#gggg#.....', '....#gyyyyg#....', '....#gyyyyg#....', '....#gyyyyg#....', '....#gggggg#....', '.....######.....'],
  windUpToy: ['................', '.......d........', '.....######.....', '.....#iiii#.....', '.....#riri#.....', '.....######.....', '...d#iiiiii#d...', '...d#iiiiii#yy..', '....#iiiiii#y...', '....########....', '.....dd..dd.....', '.....dd..dd.....'],
  splint: ['................', '..kk........kk..', '..kk........kk..', '..kkeeeeeeeekk..', '..kkeeeeeeeekk..', '..kk........kk..', '..kk........kk..', '..kkeeeeeeeekk..', '..kkeeeeeeeekk..', '..kk........kk..', '..kk........kk..', '..kk........kk..'],
  flareGun: ['................', '................', '...rrrrrrrrrr...', '..rrooooooorryy.', '..rrrrrrrrrrr...', '..rrr.d.........', '..rrr.dd........', '..rrr...........', '..rrr...........', '..ddd...........'],
  flashbang: ['................', '......yyyy......', '.......dd.......', '.....######.....', '....#iiiiii#....', '....#iwwiii#....', '....#yyyyyy#....', '....#iwiiii#....', '....#iwiiii#....', '....#yyyyyy#....', '....#iiiiii#....', '.....######.....'],
  snowball: ['................', '................', '................', '.....wwwww......', '....wwwwwww.....', '...wwwwwwiww....', '...wwwwwwwww....', '...wwwiwwwww....', '...wwwwwwwww....', '....wwwwwww.....', '.....wwwww......'],
  candy: ['................', '................', '................', '..p..........p..', '.ppp.yyyyyy.ppp.', '..ppyrryrryypp..', '...pyyrryrrrp...', '..ppyrryrryypp..', '.ppp.yyyyyy.ppp.', '..p..........p..'],
  petBiscuit: ['................', '................', '................', '..kk........kk..', '.kaak......kaak.', '.kaaakkkkkkaaak.', '..kaaaaaaaaaak..', '...kaaeaaeaak...', '...kaaaaaaaak...', '..kaaaaaaaaaak..', '.kaaakkkkkkaaak.', '.kaak......kaak.', '..kk........kk..', '................', '................', '................'],
  marshmallow: ['................', '................', '.....######.....', '....#wwwwwa#....', '....#wwwwwa#....', '....#wwwwwa#....', '....#aaaaaa#.k..', '.....######.k...', '...........k....', '..........k.....', '.........k......', '........k.......', '.......k........', '......k.........', '.....k..........', '................'],
  frisbee: ['................', '................', '................', '.....yyyyyy.....', '...yyrrrrrryy...', '..yrrrrrrrrrry..', '.yrrrwwrrrrrrry.', '.yrrrrrrrrrrrry.', '.yrrrrrrrrrrrry.', '..yrrrrrrrrrry..', '...yyrrrrrryy...', '.....yyyyyy.....', '................', '................', '................', '................'],
  magic8Ball: ['................', '.....######.....', '...##dddddd##...', '..#dddddddddd#..', '.#ddiddddddddd#.', '.#didddwwwdddd#.', '#dddddwdwddddd#.', '#ddddddwwddddd#.', '#dddddwdwddddd#.', '#ddddddwwwdddd#.', '.#dddddddddddd#.', '.#dddddddddddd#.', '..#dddddddddd#..', '...##dddddd##...', '.....######.....', '................'],
  yoyo: ['................', '.......k........', '.......k........', '.......k........', '.......k........', '.....######.....', '...##rrrrrr##...', '..#rrrrrrrrrr#..', '.#rrrrrrrrrrrr#.', '.#yyyyyy#yyyyy#.', '.#rrrrrrrrrrrr#.', '..#rrrrrrrrrr#..', '...##rrrrrr##...', '.....######.....', '................', '................'],
  orrery: ['................', '.......yy.......', '......#bb#......', '.....#....#.....', '....#..##..#....', '...#..#yy#..#...', '..#r.#yyyy#..#..', '..#..#yyyy#.c#..', '...#..#yy#..#...', '....#..##..#....', '.....#....#.....', '......####......', '.......kk.......', '......kkkk......', '.....kkkkkk.....', '................'],
  kaleidoscope: ['................', '................', '..........##....', '.........#cc#...', '........#cscc#..', '.......#kccyc#..', '......#kk#cc#...', '.....#kk#.##....', '....#kk#........', '...#kk#.........', '..#kk#..........', '..#k#...........', '...#............', '................', '................', '................'],
  slidePuzzle: ['................', '.##############.', '.#vvvv#vvvv#dd#.', '.#vwvv#vrvv#dd#.', '.#vvvv#vvvv#dd#.', '.##############.', '.#gggg#vvvv#vv#.', '.#gmmg#vvvv#vv#.', '.#gggg#vvvv#vv#.', '.##############.', '.#bbbb#bbbb#bb#.', '.#bbbb#bbbb#bb#.', '.#bbbb#bbbb#bb#.', '.##############.', '................', '................'],
  snowGlobe: ['................', '.....######.....', '...##cccccc##...', '..#ccwccccccc#..', '.#ccwcccwcccc#..', '.#cccccrrcwcc#..', '.#cwccrrrrccc#..', '.#cccwrwwrcwc#..', '..#wwwwwwwwww#..', '...##wwwwww##...', '....kkkkkkkk....', '...kkkkkkkkkk...', '...kkkkkkkkkk...', '................', '................', '................'],
  riotShield: ['...##########...', '..#cccccccccc#..', '..#cccwcccccc#..', '..#ccwccccccc#..', '..#cccccccccc#..', '..#dddddddddd#..', '..#bbbbbbbbbb#..', '..#wwwwwwwwww#..', '..#bbbbbbbbbb#..', '..#bbbbbbbbbb#..', '..#bbbbbbbbbb#..', '..#bbbbbbbbbb#..', '..#bbbbbbbbbb#..', '..#bbbbbbbbbb#..', '...##########...', '................'],
  origami: ['................', '................', '.......##.......', '......#rr#......', '.....#rrrr#.....', '....#rrrrrr#....', '...#rrrrrrrr#...', '..#rrrrrrrrrr#..', '.#ssssssssssss#.', '..#ssssssssss#..', '...#ssssssss#...', '....#ssssss#....', '.....#ssss#.....', '......#ss#......', '.......##.......', '................'],
  bubbleWrap: ['................', '.cccccccccccccc.', '.cwccwccwccwccc.', '.cccccccccccccc.', '.ccwccwccwccwcc.', '.cccccccccccccc.', '.cwccwccwccwccc.', '.cccccccccccccc.', '.ccwccwccwccwcc.', '.cccccccccccccc.', '.cwccwccwccwccc.', '.cccccccccccccc.', '.ccwccwccwccwcc.', '.cccccccccccccc.', '................', '................'],
  bottleFlip: ['......dd........', '.....cccc.......', '.....cccc.......', '....#wwww#......', '....#wwww#......', '....#rrrr#......', '....#rrrr#......', '....#wwww#......', '....#cccc#......', '....#cccc#......', '....#bbbb#......', '....#bbbb#......', '....######......', '...........ww...', '..........w..w..', '...........ww...'],
  harmonica: ['................', '................', '................', '................', '.iiiiiiiiiiiiii.', '.iiiiiiiiiiiiii.', '.kkkkkkkkkkkkkk.', '.k#k#k#k#k#k#kk.', '.k#k#k#k#k#k#kk.', '.kkkkkkkkkkkkkk.', '.iiiiiiiiiiiiii.', '.iiiiiiiiiiiiii.', '................', '................', '................', '................'],
  nightGoggles: ['................', '................', '................', '................', '...##########...', '..#dddddddddd#..', '.#dddddddddddd#.', 'ddd#vvv##vvv#ddd', 'dd#vllv##vllv#dd', 'dd#vlvv##vlvv#dd', 'ddd#vvv##vvv#ddd', '.#dddddddddddd#.', '..############..', '................', '................', '................'],
  shield: ['....########....', '...#bbbbbbbb#...', '...#bbbyybbb#...', '...#byyyyyyb#...', '...#bbbyybbb#...', '....#bbyybb#....', '.....#bbbb#.....', '......####......'],
  // Body-part drops (PlayAnimals.js BODY_PARTS), one picture per part.
  // z = the animal's own colour, x = a darker shade of it.
  partTusk: ['................', '..#.............', '.#e#............', '.#ee#...........', '..#ee#..........', '..#eee#.........', '...#eee#........', '...#eeee#.......', '....#eeee##.....', '.....#eeeee#....', '......##eeee#...', '........#kkk#...', '........#####...'],
  partHorn: ['.............#..', '............#a#.', '...........#aa#.', '..........#aaa#.', '.........#akaa#.', '........#aaaa#..', '.......#akaa#...', '......#aaaaa#...', '.....#kaaaa#....', '....#aaaaka#....', '...#kkkkkkk#....', '...#########....'],
  partAntler: ['................', '.a.....a....a...', '.aa....aa..aa...', '..aa..aa..aa....', '..aa.aa..aa.....', '...aaa..aa......', '....aaaaa.......', '.....aaa..a.....', '.....aaa.aa.....', '.....aaaaa......', '......aak.......', '......kkk.......'],
  partHoof: ['.....zzzzzz.....', '.....zzzzzz.....', '.....zzzzzz.....', '.....zzzzzz.....', '....zzzzzzzz....', '....xxxxxxxx....', '...#dddd#dddd#..', '...#dddd#dddd#..', '...#dddd#dddd#..', '..#ddddd#ddddd#.', '..#############.'],
  partSnout: ['................', '....########....', '...#zzzzzzzz#...', '..#zzzzzzzzzz#..', '..#zz##zz##zz#..', '..#zz##zz##zz#..', '..#zzzzzzzzzz#..', '...#zzzzzzzz#...', '....########....'],
  partLeg: ['.......zzzz.....', '......zzzzzz....', '......zzzzzz....', '.......zzzz.....', '........zz......', '........zz......', '........zz......', '........zx......', '........zx......', '........zx......', '.......xxxx.....', '......xx..xx....'],
  partHump: ['................', '......zzzz......', '.....zzzzzz.....', '....zzzzzzzz....', '...zzzzzzzzzz...', '..zzzzzzzzzzzz..', '.zzzzzzzzzzzzzz.', '.xxxxxxxxxxxxxx.'],
  partNeck: ['.........zz.zz..', '.........zzzzzz.', '.........z#zzzzz', '.........zzzz...', '........zzz.....', '........zxz.....', '.......zzz......', '.......zzx......', '......zzz.......', '......xzz.......', '.....zzz........', '.....zzx........', '....zzzz........', '....xxxx........'],
  partTongue: ['................', '...ssssssssss...', '..ssssssssssss..', '..sssssmssssss..', '..sssssmssssss..', '..sssssmssssss..', '...ssssmsssss...', '...ssssssssss...', '....ssssssss....', '.....ssssss.....'],
  partScale: ['....########....', '...#zzzzzzzz#...', '..#zwzzzzzzzx#..', '..#zwzzzzzzzx#..', '..#zzzzzzzzzx#..', '..#zzzzzzzzxx#..', '...#zzzzzzxx#...', '....#zzzzxx#....', '.....#zzxx#.....', '......#xx#......', '.......##.......'],
  partTail: ['...........ww...', '..........wwww..', '.........zzwww..', '........zzzzw...', '.......zzzzz....', '......zzzzz.....', '.....zzzzz......', '....zzzzz.......', '...xzzzz........', '..xxzz..........', '..xx............'],
  partPouch: ['......kk..kk....', '......kkkkkk....', '.....kk#kk#k....', '......kkkkkk....', '..zzzzzkkkkzzz..', '..xxxxxxxxxxxx..', '..zzzzzzzzzzzz..', '..zzzzzzzzzzzz..', '...zzzzzzzzzz...', '....zzzzzzzz....', '......zzzz......'],
  partShell: ['.....######.....', '...##zzxxzz##...', '..#zzxzzzzxzz#..', '.#zxzzzxxzzzxz#.', '.#zxzzxzzxzzxz#.', '.#zzxxzzzzxxzz#.', '.#zxzzxxxxzzxz#.', '..#zxzzzzzzxz#..', '...##########...'],
  partClaw: ['...w....w....w..', '..ww...ww...ww..', '..wi...wi...wi..', '..wi...wi...wi..', '..zwi..zwi..zwi.', '.zzzzzzzzzzzzzz.', '.zzzzzzzzzzzzzz.', '.zzzzzzzzzzzzzz.', '..zzzzzzzzzzzz..', '...xxxxxxxxxx...'],
  partFang: ['...##########...', '...#ssssssss#...', '...#wwwwwwww#...', '....#wwwwwww#...', '....#wwwwww#....', '.....#wwwww#....', '.....#wwww#.....', '......#www#.....', '......#ww#......', '.......#w#......', '.......##.......'],
  partMane: ['....oo.oo.oo....', '..ookooooookoo..', '.ooookkkkkkoooo.', '.okoozzzzzzooko.', 'ooooz#zzzz#zoooo', 'okoozzzzzzzzooko', '.ooozzz##zzzooo.', '.okoozzzzzzooko.', '..ooookkkkoooo..', '...oo.oo.oo.oo..'],
  partEar: ['......zzz.......', '.....zzzzz......', '.....zsszz......', '.....zsszz......', '.....zsszz......', '.....zsszz......', '.....zsszz......', '.....zsszz......', '.....zsszz......', '......zssz......', '......zzzz......', '.......xx.......'],
  partFlipper: ['......xx........', '.....zzzz.......', '.....zzzz.......', '......zzzz......', '......zzzzz.....', '.......zzzzz....', '.......zzzzzz...', '......zzzzzzzz..', '.....zzxzzxzzz..', '.....zxzzxzzxz..', '......xx.xx.xx..'],
  partBlubber: ['..zzzzzzzzzzzz..', '..xxxxxxxxxxxx..', '..wwwwwwwwwwww..', '..wwwwwwwwwwww..', '..sswwwwwwwwss..', '..wwwwwwwwwwww..', '..ssssssssssss..', '..mmmmmmmmmmmm..'],
  partFin: ['......#.........', '......##........', '......#z#.......', '......#zz#......', '......#zzz#.....', '......#zzzz#....', '.....#zzzzzz#...', '.....#zzzzzzz#..', '....#zzzzzzzzz#.', '...#zzzzzzzzzzz#', '..##############'],
  partTentacle: ['..........zzz...', '.........zzzzz..', '.........zw..zz.', '........zzz...z.', '........zwz.....', '.......zzz......', '.......zwz......', '......zzz.......', '......zwz.......', '.....zzz........', '....zzwz........', '...zzzz.........'],
  partArm: ['..zzzz..........', '..zzzzz.........', '...zzzzz........', '....zzzzz.......', '.....zzzzz......', '......zzzzz.....', '.......zzzz.....', '.......xxxxx....', '......xxxxxxx...', '......x.x.x.x...'],
  partQuill: ['..............w.', '.............ww.', '............wd..', '...........dd...', '..........ww....', '.........dd.....', '........ww......', '.......dd.......', '......ww........', '.....dd.........', '....ww..........', '...dd...........', '..ww............'],
  partStinger: ['....yyyyyyyy....', '....########....', '.....yyyyyy.....', '.....######.....', '......yyyy......', '......####......', '.......##.......', '.......##.......', '.......#........', '.......#........', '................', '.......c........'],
  partMandible: ['..###......###..', '.#zzz#....#zzz#.', '.#zz##....##zz#.', '.#zz#......#zz#.', '.#zzz#....#zzz#.', '..#zzz#..#zzz#..', '...#zzz##zzz#...', '....#zzzzzz#....', '.....######.....'],
  partAntenna: ['.d..........d...', '..d........d....', '..d........d....', '...d......d.....', '...d......d.....', '....d....d......', '....d....d......', '.....zzzzz......', '....zzzzzzz.....', '....z#zzz#z.....', '.....zzzzz......'],
  partBeak: ['.zzzz...........', 'zzzzzyyyyyy.....', 'zz#zzyyyyyyyyy..', 'zzzzzoooooooooo.', 'zzzzzrrrrrrr....', '.zzzzrrrrr......'],
  partFeather: ['.............zz.', '...........zzzz.', '..........zzzzw.', '.........zzzzwz.', '........zzzzwzz.', '.......zzzzwzz..', '......zzzzwzz...', '.....zzzzwzz....', '....zzzzwzz.....', '....zzzwzz......', '.....zwzz.......', '....w...........', '...w............', '..w.............'],
  partTalon: ['.......yy.......', '.......yy.......', '.......yy.......', '.......yy.......', '......yyyy......', '.....yyyyyy.....', '....yy.yy.yy....', '...yy..yy..yy...', '..yy...yy...yy..', '..#....##....#..', '.##....#.....##.'],
  partCrest: ['....r.r.r.......', '...rrrrrrr......', '...rrrrrrrr.....', '....zzzzzzz.....', '...zzzzzzzzz....', '...zz#zzzzzzyyy.', '...zzzzzzzzzyy..', '....zzzzzzz.....'],
  partFrill: ['....zzzzzzzz....', '..zzxzzxzzxzzz..', '.zzzzxzxzxzzzzz.', '.zxzzzxxxzzzxzz.', 'zzzxxzzzzzxxzzzz', 'zzzzzz#zz#zzzzzz', '.....zzzzzz.....', '......zzzz......', '.......rr.......'],
  partHead: ['...##########...', '..#zzzzzzzzzz#..', '..#zwwzzzzwwz#..', '..#zw#zzzzw#z#..', '..#zzzzzzzzzz#..', '..#zzzzzzzzzz#..', '..#z########z#..', '..#z#w#ww#w#z#..', '..#zzzzzzzzzz#..', '...##########...'],
  partWhisker: ['.w....zzzz....w.', '..ww.zzzzzz.ww..', '....wzz##zzw....', '.wwwzzz##zzzwww.', '....wzzzzzzw....', '..ww.zxxxxz.ww..', '.w....zzzz....w.'],
  partSpike: ['.......#........', '.......#........', '......#z#.......', '......#z#.......', '.....#zzz#......', '.....#zxz#......', '....#zzzxz#.....', '....#zzzxz#.....', '...#zzzzxzz#....', '...#zzzzxzz#....', '..#zzzzzzxzz#...', '..###########...'],
  partPlate: ['.......##.......', '......#zz#......', '.....#zzzz#.....', '....#zzzzzz#....', '...#zzzxzzzz#...', '..#zzzzxzzzzz#..', '..#zzzzxzzzzz#..', '..#zzzzxzzzzz#..', '...#zzzxzzzz#...', '....#zzxzzz#....', '....########....'],
  partSail: ['.....x.x.x......', '....xzxzxzx.....', '...xzzxzxzzx....', '..xzzzxzxzzzx...', '..xzzzxzxzzzx...', '.xzzzzxzxzzzzx..', '.xzzzzxzxzzzzx..', '.xzzzzxzxzzzzx..', '.xxxxxxxxxxxxx..'],
  partClub: ['.........######.', '........#xzzzzx#', 'zzzzzzzz#zzzzzz#', 'xxxxxxxx#zzzzzz#', '........#xzzzzx#', '.........######.'],
  partSlime: ['......zzzz......', '....zzzzzzzz....', '...zzwzzzzzzz...', '..zzwzzzzzzzzz..', '..zzzzzzzzzzzz..', '.zzzzzzzzzzzzzz.', '.zzzzzzzzzzzzzz.', '..xxzz.zzz.zxx..', '....x...z...x...'],
  partLantern: ['.......y........', '..y....y....y...', '...y.......y....', '.....yyyyy......', '....yylllyy.....', 'y..yylwwwlyy..y.', '...yylwwwlyy....', '....yylllyy.....', '.....yyyyy......', '...y.......y....', '..y....y....y...', '.......y........'],
  partRattle: ['.......##.......', '......#aa#......', '......#kk#......', '.....#aaaa#.....', '.....#kkkk#.....', '....#aaaaaa#....', '....#kkkkkk#....', '....#aaaaaa#....', '.....#kkkk#.....', '......#zz#......', '......#zz#......'],
  partFinger: ['.......w........', '.......w........', '.......z........', '.......z........', '.......z........', '.......x........', '.......z........', '.......z........', '..z.z..z.z.z....', '..z.z..zxz.z....', '..zzzzzzzzzz....', '..zzzzzzzzzz....', '...zzzzzzzz.....', '....zzzzzz......'],
  partFoot: ['....zz.zz.......', '...zz.zz.zz.....', '................', '....zzzzzzz.....', '...zzzzzzzzz....', '...zzzzzzzzz....', '...zzzzzzzz.....', '....zzzzzz......', '....zzzzzz......', '....zzzzzzz.....', '....zzzzzzz.....', '.....zzzzz......'],
  partGill: ['s..............s', '.s.s........s.s.', '..ss.s....s.ss..', '.sssszzzzzzssss.', 's...zzzzzzzz...s', '..sszz#zz#zzss..', '.s..zzzzzzzz..s.', 's...zzzxxzzz...s', '.....zzzzzz.....'],
  partWing: ['...........zzz..', '.........zzzzzz.', '.......zzzzzzzz.', '.....zzzzzzzzzz.', '...zzzzzzzzzzzz.', '..zzzzzzzzzzzzz.', '.xzxzxzxzzzzzz..', '.x.xzxzxzxzzz...', '...x.xzxzxzx....', '.....x.x.x......'],
  partPaw: ['.....zz...zz....', '....zzzz.zzzz...', '....zzzz.zzzz...', '.zz..zz...zz.zz.', 'zzzz.......zzzz.', 'zzzz.zzzzz.zzzz.', '.zz.zzzzzzz.zz..', '...zzzzzzzzz....', '...zzzzzzzzz....', '....zzzzzzz.....', '.....zz..zz.....'],
}
const ICON_COLORS = { v: '#6fc23a', l: '#b8f06a', p: '#e8b49a', f: '#f08a5a', n: '#8aa83a', o: '#e8862a', m: '#b5452e', '#': '#2b2016', w: '#f2f0ea', r: '#d8352a', y: '#e8c14a', g: '#5d6b3a', i: '#c9ccd2', b: '#3a5fa8', c: '#5aa7d8', k: '#8a5a2a', d: '#4a4a4a', a: '#e3cf9a', s: '#e8829a', e: '#efe3c0' }
const iconCache = new Map()
export function itemIcon(id) {
  if (iconCache.has(id)) return iconCache.get(id)
  const url = itemIconCanvas(id).toDataURL()
  iconCache.set(id, url)
  return url
}

// An animal's colour for the z/x pixels, lifted when very dark so it still
// shows on a dark slot (a black panther's claw is dark grey, not black).
function tintColors(n) {
  let rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  const lum = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]
  if (lum < 70) rgb = rgb.map((v) => Math.round(v + (70 - lum) * 1.2))
  const hex = (a) => `#${a.map((v) => Math.min(255, v).toString(16).padStart(2, '0')).join('')}`
  return { z: hex(rgb), x: hex(rgb.map((v) => v * 0.65)) }
}

// The same picture as a canvas (for an item lying on the ground, PlayDrops).
export function itemIconCanvas(id) {
  const def = ITEMS[id]
  const rows = ICON_PIXELS[def?.icon || id] || []
  const colors = def?.tint == null ? ICON_COLORS : { ...ICON_COLORS, ...tintColors(def.tint) }
  const c = document.createElement('canvas')
  c.width = c.height = 16
  const g = c.getContext('2d')
  const top = Math.floor((16 - rows.length) / 2)
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return
    g.fillStyle = colors[ch]
    g.fillRect(x, top + y, 1, 1)
  }))
  return c
}

const stackOf = (it) => (it.kind === 'block' ? BLOCK_STACK : it.kind === 'gun' || ITEMS[it.id]?.armor ? 1 : ITEM_STACK)
const same = (a, b) => a && b && a.kind === b.kind && a.id === b.id

export class PlayInventory {
  constructor(survival) {
    this.s = survival
    this.grid = new Array(GRID_SIZE).fill(null)
    this.hotbar = new Array(HOTBAR_SIZE).fill(null)
    this.armor = new Array(ARMOR_SLOTS.length).fill(null)
    this.active = 0
    this.open = false
    // Which tab the panel shows: 'bag' or 'craft' (PlayCrafting.js).
    this.tab = 'bag'
    this.crafting = new PlayCrafting(this)
    this._el = null
    this._drag = null
  }

  get bm() {
    return this.s.bm
  }

  // A new game: just the picked gun, in hotbar slot 1 (no health pack -
  // those come from chests).
  reset(weaponId) {
    this.grid.fill(null)
    this.hotbar.fill(null)
    this.armor.fill(null)
    this.active = 0
    // (Spin ring games have no gun - SpinRing.js.)
    if (weaponId) this.hotbar[0] = { kind: 'gun', id: weaponId, n: 1 }
    // A few Catch Traps to start with, in the last slot (PlayCatch.js).
    this.hotbar[this.hotbar.length - 1] = { kind: 'item', id: 'catchTrap', n: START_TRAPS }
    this.renderHotbar()
  }

  // Puts items in: the hotbar first (filling stacks, then empty slots),
  // then the grid. Returns how many didn't fit.
  add(item) {
    // Spin ring games carry no guns (SpinRing.js).
    if (item.kind === 'gun' && this.s.ring) return 0
    // A rare find for the Museum's glass cases (CampMuseum.js).
    if (item.kind === 'item') noteMuseumItem(item.id)
    let left = item.n
    const lists = [this.hotbar, this.grid]
    const max = stackOf(item)
    for (const list of lists) {
      for (const it of list) {
        if (left <= 0) break
        if (same(it, item) && it.n < max) {
          const k = Math.min(left, max - it.n)
          it.n += k
          left -= k
          if (item.lk) it.lk = 1
        }
      }
    }
    for (const list of lists) {
      for (let i = 0; i < list.length && left > 0; i++) {
        if (list[i]) continue
        const k = Math.min(left, max)
        // (A rolled gun keeps its bonus line - RolledGuns.js.)
        list[i] = { kind: item.kind, id: item.id, n: k, ...(item.lk ? { lk: 1 } : {}), ...(item.r ? { r: { ...item.r } } : {}) }
        left -= k
      }
    }
    // Settings > Gameplay > Auto-Sort (not while you're dragging).
    if (this.s.bm?.game?.settings?.autoSortInventory && !this._drag) this.sortGrid()
    this.renderHotbar()
    if (this.open) this.render()
    return left
  }

  // Takes every gun out (a saved game resumed as a spin ring game).
  stripGuns() {
    for (const list of [this.hotbar, this.grid]) list.forEach((it, i) => { if (it?.kind === 'gun') list[i] = null })
    this.renderHotbar()
    if (this.open) this.render()
  }

  selected() {
    return this.hotbar[this.active]
  }

  // Settings > Gameplay > Auto-Sort: the bag (not the hotbar or armor)
  // in order - guns, armor, other items, then blocks, each A-Z - with
  // stacks of the same thing joined up. A locked stack stays locked.
  sortGrid() {
    const rank = (it) => (it.kind === 'gun' ? 0 : ITEMS[it.id]?.armor ? 1 : it.kind === 'item' ? 2 : 3)
    const name = (it) => (it.kind === 'item' ? itemName(it.id) : it.kind === 'block' ? this.bm.blockName?.(it.id) || it.id : it.id)
    const merged = []
    for (const it of this.grid) {
      if (!it) continue
      const max = stackOf(it)
      let left = it.n
      for (const m of merged) {
        if (left <= 0) break
        if (same(m, it) && m.n < max) {
          const k = Math.min(left, max - m.n)
          m.n += k
          left -= k
          if (it.lk) m.lk = 1
        }
      }
      if (left > 0) merged.push({ ...it, n: left })
    }
    merged.sort((a, b) => rank(a) - rank(b) || String(name(a)).localeCompare(String(name(b))))
    this.grid.fill(null)
    merged.forEach((it, i) => { if (i < this.grid.length) this.grid[i] = it })
    if (this.open) this.render()
  }

  // Keys 1-0 / the wheel / a hotbar click.
  select(i) {
    // Knocked down (DownNotOut.js): the pistol stays in your hand.
    if (this.s.downed?.locked()) return
    this.active = Math.max(0, Math.min(HOTBAR_SIZE - 1, i))
    this.apply()
    this.renderHotbar()
  }

  // Holds what's in the active slot: a gun switches to it (keeping each
  // gun's ammo), a block or item is held in the hand instead of a gun.
  apply() {
    const it = this.selected()
    const s = this.s
    if (it?.kind === 'gun' && !s.ring) {
      s.holding = null
      if (it.id !== s.weaponId) s._equipWeapon(it.id)
      else if (Number.isFinite(s.mag)) {
        // The same gun with another bonus line (RolledGuns.js): a smaller
        // magazine puts the extra rounds back with the spare ammo.
        const over = s.mag - s.magSize()
        if (over > 0) {
          s.mag -= over
          s.reserve += over
        }
        s._renderHud?.()
      }
    } else s.holding = it ? { ...it } : { kind: 'none' }
    this.bm.tryMode._showGun?.()
    if (this.bm.tryMode._gun) this.bm.tryMode._gun.visible = !s.holding
  }

  // A gun picked with Switch Weapon: it takes the old gun's place (you
  // carry one gun), and goes in your hand.
  bringGun(id, oldId) {
    for (const list of [this.hotbar, this.grid]) {
      // (A rolled gun is never turned into another gun - RolledGuns.js.)
      const it = list.find((x) => x?.kind === 'gun' && x.id === oldId && !x.r)
      if (it) {
        it.id = id
        break
      }
    }
    for (const [where, list] of [['hotbar', this.hotbar], ['grid', this.grid]]) {
      const plain = list.findIndex((it) => it?.kind === 'gun' && it.id === id && !it.r)
      const i = plain >= 0 ? plain : list.findIndex((it) => it?.kind === 'gun' && it.id === id)
      if (i < 0) continue
      if (!(where === 'hotbar' && i === this.active)) this.moveItem(where, i, 'hotbar', this.active)
      this.renderHotbar()
      if (this.open) this.render()
      return
    }
    // Not carrying a gun at all: it goes in.
    this.add({ kind: 'gun', id, n: 1 })
  }

  // Uses one of the held item (health pack, ammo box, a thrown Catch
  // Trap). true if used.
  useHeld() {
    const it = this.selected()
    const s = this.s
    if (!it || it.kind !== 'item') return false
    const def = ITEMS[it.id]
    // A Bandage: stops a Blood Trail (BloodTrail.js).
    if (def?.bandage) {
      if (!s.trail?.bleeding && s.health >= s.maxHealth) {
        s._message(t('bloodTrailNotBleeding'), 2)
        return false
      }
      if (s.trail) s.trail.useBandage()
      else s.health = Math.min(s.maxHealth, s.health + def.heal)
      this._take(this.hotbar, this.active, 1)
      s._renderHud()
      return true
    }
    // Raw meat or a fish by a Campfire (or in camp): cooked instead of eaten (Hunger.js).
    if (def?.heal && s.hunger?.cook(it)) {
      s._renderHud()
      return true
    }
    if (def?.heal) {
      // A Health Pack has a bandage in it too.
      const stopped = it.id === 'healthpack' && !!s.trail?.stop()
      if (s.health >= s.maxHealth && !s.hunger?.hungry() && !stopped) {
        s._message(t('invFullHealth'))
        return false
      }
      s.health = Math.min(s.maxHealth, s.health + def.heal)
      const fed = s.hunger?.eat(it.id) || 0
      // An animal drop: lifted to your mouth and bitten (HeldFood.js).
      s.bm?.tryMode?.eatFood?.(it.id)
      s.bingo?.note('eat')
      s._message(fed ? t('hungerAte', { n: def.heal, f: fed }) : t('invHealed', { n: def.heal }))
    } else if (def?.ammo) {
      const gun = PLAY_WEAPONS[s.weaponId]
      if (!gun || !Number.isFinite(gun.reserve)) return false
      const n = Math.round(gun.reserve * def.ammo)
      s.reserve += n
      s._message(t('invAmmoAdded', { n }))
    } else if (def?.trap) {
      if (!s.catcher?.throw()) return false
    } else if (def?.disguise) {
      if (!s.putOnDisguise?.(def.disguise)) return false
    } else if (def?.vehicle) {
      if (!s.vehicles?.place(def.vehicle)) return false
    } else if (def?.fuel) {
      if (!s.vehicles?.addFuel()) return false
    } else if (def?.potion) {
      if (!s.potions?.drink(it.id)) return false
    } else if (def?.jet) {
      s._message(t('jetpackHint'), 3)
      return false
    } else if (def?.refill) {
      if (!s.jetpack || s.jetpack.fuel >= 1) {
        s._message(t('jetpackFull'), 2)
        return false
      }
      s.jetpack.fuel = 1
      s._message(t('jetpackRefuel'), 2)
    } else if (def?.detector) {
      return !!s.detector?.use()
    } else if (def?.treasure) {
      // Only digging the chest up uses the map.
      if (!s.treasure?.use()) return false
    } else if (def?.kite) {
      s.kite?.use()
      return true
    } else if (def?.skate) {
      s.skate?.use()
      return true
    } else if (def?.ride) {
      s.rides?.use()
      return true
    } else if (def?.bungee) {
      s.bungee?.use()
      return true
    } else if (def?.sled) {
      s.sled?.use()
      return true
    } else if (def?.boombox) {
      s.dance?.useBoombox()
      return true
    } else if (def?.rocket) {
      if (!s.moon?.place()) return false
    } else if (def?.timeMachine) {
      if (!s.time?.place()) return false
    } else if (def?.timePass) {
      // Only a trip uses it (TimeMachine.go).
      s._message(t('timePassHint'), 3)
      return false
    } else if (def?.cure) {
      s._message(t('cureHint'), 3)
      return false
    } else if (def?.wing) {
      s._message(t('wingHint', { n: WING_OPEN_H }), 3)
      return false
    } else if (def?.shrink) {
      // Zap - the ray itself is never used up (ShrinkRay.js).
      return !!s.shrinkRay?.zap()
    } else if (def?.water) {
      // Squirt - the gun itself is never used up (WaterGun.js).
      return !!s.water?.squirt()
    } else if (def?.petTreat) {
      if (!s.pet?.tame()) return false
    } else if (def?.snowball) {
      if (!s.snowballs?.throw()) return false
    } else if (def?.molotov) {
      if (!s.molotov?.throw()) return false
    } else if (def?.flashbang) {
      if (!s.flash?.throw()) return false
    } else if (def?.flareGun) {
      if (!s.flareGun?.fire()) return false
    } else if (def?.windUp) {
      if (!s.windUp?.throw()) return false
    } else if (def?.splint) {
      if (!s.ankle?.splint()) return false
    } else if (def?.fireRounds) {
      if (!s.fireRounds?.load()) return false
    } else if (def?.rod) {
      // Cast or reel in - the rod itself is never used up.
      return !!s.fishing?.use()
    } else if (def?.grapple) {
      // Zip - the hook is never used up (Grapple.js).
      return !!s.grapple?.use()
    } else if (def?.goggles) {
      // On / off - the goggles are never used up (NightVision.js).
      s.goggles?.toggle()
      return true
    } else if (def?.mallow) {
      // The Roast pop-up by a fire; eaten when pulled (MarshmallowRoast.js).
      return !!s.mallow?.open()
    } else if (def?.biscuit) {
      // The Tricks card; a lesson takes the biscuit (PetTricks.js).
      return !!s.petTricks?.open()
    } else if (def?.globe) {
      // Shake it, or set it down (SnowGlobe.js; made at the run's start).
      if (!s.snowGlobe) s.snowGlobe = new SnowGlobe(s)
      return !!s.snowGlobe.open()
    } else if (def?.riot) {
      // Shove - the shield itself is never used up (RiotShield.js).
      return (s.riot?.shove() ?? -1) >= 0
    } else if (def?.bflip) {
      // Flip the bottle - never used up (BottleFlip.js).
      if (!s.bottleFlip) s.bottleFlip = new BottleFlip(s)
      return !!s.bottleFlip.open()
    } else if (def?.harp) {
      // Play notes and tunes - never used up (Harmonica.js).
      if (!s.harmonica) s.harmonica = new Harmonica(s)
      return !!s.harmonica.open()
    } else if (def?.wrap) {
      // Pop a sheet; a finished one is taken (BubbleWrap.js).
      if (!s.bubbleWrap) s.bubbleWrap = new BubbleWrap(s)
      return !!s.bubbleWrap.open()
    } else if (def?.fold) {
      // Fold a model; setting it down takes a sheet (Origami.js; made at the run's start).
      if (!s.origami) s.origami = new Origami(s)
      return !!s.origami.open()
    } else if (def?.slidePz) {
      // Slide the tiles back - never used up (SlidingPuzzle.js).
      if (!s.slidePuzzle) s.slidePuzzle = new SlidingPuzzle(s)
      return !!s.slidePuzzle.open()
    } else if (def?.orrery) {
      // The Sun and planets at real speeds - never used up (PocketOrrery.js).
      if (!s.orrery) s.orrery = new PocketOrrery(s)
      return !!s.orrery.open()
    } else if (def?.kaleido) {
      // The world as a mirror pattern - never used up (Kaleidoscope.js).
      if (!s.kaleido) s.kaleido = new Kaleidoscope(s)
      return !!s.kaleido.open()
    } else if (def?.yoyo) {
      // Throw it and do tricks - never used up (YoYo.js).
      if (!s.yoyo) s.yoyo = new YoYo(s)
      return !!s.yoyo.open()
    } else if (def?.eightBall) {
      // Ask it something - never used up (MagicEightBall.js).
      if (!s.eightBall) s.eightBall = new MagicEightBall(s)
      return !!s.eightBall.open()
    } else if (def?.frisbee) {
      // Thrown - the frisbee itself is never used up (FrisbeeFetch.js).
      return !!s.frisbee?.throw()
    } else if (def?.bugNet) {
      // Swish - the net is never used up (BugNet.js).
      return !!s.bugNet?.use()
    } else if (def?.bugJar) {
      // Sold at the Shop (BugNet.sellJars).
      s._message(t('bugJarHint'), 3)
      return false
    } else return false
    this._take(this.hotbar, this.active, 1)
    s._renderHud()
    return true
  }

  // Takes one `id` item from anywhere (the grid first). -> true if there was one.
  takeItem(id) {
    for (const list of [this.grid, this.hotbar]) {
      const i = list.findIndex((it) => it?.kind === 'item' && it.id === id)
      if (i < 0) continue
      this._take(list, i, 1)
      return true
    }
    return false
  }

  // Is there an `id` item anywhere (hotbar or grid)?
  has(id) {
    return [this.grid, this.hotbar].some((list) => list.some((it) => it?.kind === 'item' && it.id === id))
  }

  // One less of a held block (after placing it).
  usedBlock() {
    const it = this.selected()
    if (it?.kind !== 'block') return
    this._take(this.hotbar, this.active, 1)
  }

  _take(list, i, n) {
    const it = list[i]
    if (!it) return
    it.n -= n
    if (it.n <= 0) list[i] = null
    if (list === this.hotbar && i === this.active) this.apply()
    this.renderHotbar()
    if (this.open) this.render()
  }

  // Locks or unlocks a slot's item (right-click / double-tap).
  toggleLock(where, i) {
    const it = this._list(where)[i]
    if (!it) return false
    if (it.lk) delete it.lk
    else it.lk = 1
    this.s._message(t(it.lk ? 'invLocked' : 'invUnlocked', { name: this._label(it) }))
    this.renderHotbar()
    if (this.open) this.render()
    return true
  }

  // The Drop key: one of the item in a slot (the held one by default)
  // thrown forward on the ground. Locked items and guns stay.
  drop(where = 'hotbar', i = this.active) {
    const it = this._list(where)[i]
    if (!it || this.s.dead) return false
    if (it.lk) {
      this.s._message(t('invDropLocked'))
      return false
    }
    if (it.kind === 'gun') {
      this.s._message(t('invDropGun'))
      return false
    }
    // Settings > Controls > Confirm Before Dropping Rare Items
    // (2026-10-30): armor and prize items need the Drop key twice within
    // RARE_DROP_CONFIRM_MS - no pop-up, so the game keeps going.
    if (isRareItem(it) && this.bm.game?.settings?.confirmRareDrop !== false) {
      const now = performance.now()
      const asked = this._rareDropAsk
      if (!asked || asked.it !== it || now - asked.at > RARE_DROP_CONFIRM_MS) {
        this._rareDropAsk = { it, at: now }
        this.s._message(t('invDropRareConfirm', { name: this._label(it), key: keyLabel(getKeyFor('dropItem')) }))
        return false
      }
      this._rareDropAsk = null
    }
    const drops = this.s._drops
    const tm = this.bm.tryMode
    if (!drops || !tm?.pos) return false
    const yaw = this.bm._yaw || 0
    const toss = { dx: -Math.sin(yaw), dz: -Math.cos(yaw) }
    const x = tm.pos.x + toss.dx * 0.6
    const y = tm.pos.y + 1.1
    const z = tm.pos.z + toss.dz * 0.6
    const ok = it.kind === 'block' ? drops.spawn(it.id, x, y, z, toss) : drops.spawnItem(it.id, x, y, z, toss)
    if (!ok) return false
    this._take(this._list(where), i, 1)
    return true
  }

  // Q with the panel open: the item under the pointer (or the held one).
  dropHovered() {
    const h = this._hover
    if (h && this._list(h.where)[h.i]) return this.drop(h.where, h.i)
    return this.drop()
  }

  // Worn armor's share of a hit taken away.
  damageCut() {
    const pts = this.armor.reduce((sum, it) => sum + (it ? ITEMS[it.id]?.armor || 0 : 0), 0)
    return Math.min(MAX_ARMOR_CUT, pts * ARMOR_PER_POINT)
  }

  serialize() {
    const one = (it) => (it ? (it.r ? [it.kind, it.id, it.n, it.lk ? 1 : 0, [it.r.s, it.r.t]] : it.lk ? [it.kind, it.id, it.n, 1] : [it.kind, it.id, it.n]) : 0)
    return { g: this.grid.map(one), h: this.hotbar.map(one), a: this.armor.map(one), act: this.active }
  }

  // From a saved game (untrusted: only known ids, sane counts).
  restore(d) {
    if (!d || typeof d !== 'object') return false
    const ok = (v) => {
      if (!Array.isArray(v)) return null
      const [kind, id, n, lk, roll] = v
      const count = Math.max(1, Math.min(BLOCK_STACK, Math.floor(Number(n) || 1)))
      const lock = lk === 1 ? { lk: 1 } : {}
      if (kind === 'gun' && PLAY_WEAPONS[id]) {
        const gun = canPlayWeapon(id) ? id : DEFAULT_PLAY_WEAPON
        const r = cleanRoll(gun, roll)
        return { kind, id: gun, n: 1, ...lock, ...(r ? { r } : {}) }
      }
      if (kind === 'item' && ITEMS[id]) return { kind, id, n: Math.min(count, stackOf({ kind, id })), ...lock }
      if (kind === 'block' && typeof id === 'string' && /^[a-z0-9]{1,40}$/.test(id) && this.bm.isBlockType(id)) return { kind, id, n: count, ...lock }
      return null
    }
    const fill = (list, src) => list.forEach((_, i) => { list[i] = ok(Array.isArray(src) ? src[i] : null) })
    fill(this.grid, d.g)
    fill(this.hotbar, d.h)
    fill(this.armor, d.a)
    this.armor.forEach((it, i) => { if (it && ITEMS[it.id]?.slot !== i) this.armor[i] = null })
    this.active = Math.max(0, Math.min(HOTBAR_SIZE - 1, Math.floor(Number(d.act) || 0)))
    return true
  }

  // --- pictures ---

  _icon(it) {
    if (!it) return ''
    if (it.kind === 'gun') return this.bm.game?._weaponThumbCache?.[it.id] || ''
    if (it.kind === 'block') return this.bm.blockIcon(it.id)
    return itemIcon(it.id)
  }

  _label(it) {
    if (!it) return ''
    if (it.kind === 'gun') {
      const name = this.s.gunName ? this.s.gunName(it.id, 'weaponRifle') : t(this.bm.game?.weapons?.getSummary?.().find((w) => w.id === it.id)?.nameKey || 'weaponRifle')
      return it.r ? t('rollGunName', { gun: name, tier: tierName(it.r.t) }) : name
    }
    if (it.kind === 'block') return this.bm.blockName(it.id)
    return itemName(it.id)
  }

  // The item card's second line: what it does.
  _about(it) {
    if (it.kind === 'block') return t('invTipBlock')
    if (it.kind === 'gun') {
      const w = PLAY_WEAPONS[it.id]
      if (!w) return ''
      const d = Math.round(w.damage * (w.pellets || 1))
      const r = Math.round((1 / w.rate) * 10) / 10
      const base = w.melee ? t('invTipMelee', { d, r }) : t('invTipGun', { d, r, m: w.mag })
      // A rolled gun's bonus line (RolledGuns.js).
      return it.r ? `${rollLine(it.r)} · ${base}` : base
    }
    const item = ITEMS[it.id]
    if (!item) return ''
    if (item.armor) return t('invTipArmor', { n: `${Math.round(item.armor * ARMOR_PER_POINT * 100)}%` })
    if (it.id === 'ammobox') return t('invTipAmmoBox')
    if (item.trap) return t('invTipTrap')
    if (it.id === 'mapPiece') return t('invTipMapPiece')
    if (item.material) return t('invTipMaterial')
    if (item.disguise) return t('invTipGooDisguise', { s: item.disguise })
    if (item.bungee) return t('invTipBungee', { n: BUNGEE_MIN_DROP })
    if (item.vehicle) return t(item.vehicle === 'jetski' ? 'invTipJetSki' : item.vehicle === 'boat' ? 'invTipBoat' : item.vehicle === 'sub' ? 'invTipSubmarine' : item.vehicle === 'balloon' ? 'invTipBalloon' : 'invTipHelicopter')
    if (item.rocket) return t('invTipRocket')
    if (item.water) return t('invTipWaterGun', { n: WATER_TANK })
    if (item.shrink) return t('invTipShrinkRay', { s: SHRINK_S })
    if (item.petTreat) return t('invTipBrainSnack')
    if (item.wing) return t('invTipWingsuit', { n: WING_OPEN_H })
    if (item.cure) return t('invTipTheCure')
    if (item.timeMachine) return t('invTipTimeMachine')
    if (item.timePass) return t('invTipTimePass')
    if (item.fuel) return t('invTipHeliFuel', { s: HELI_FUEL_S })
    if (item.rod) return t('invTipFishingRod')
    if (item.grapple) return t('invTipGrapple', { n: GRAPPLE_RANGE })
    if (item.bugNet) return t('invTipBugNet')
    if (item.goggles) return t('invTipGoggles')
    if (item.frisbee) return t('invTipFrisbee')
    if (item.eightBall) return t('invTip8Ball')
    if (item.yoyo) return t('invTipYoyo')
    if (item.kaleido) return t('invTipKaleido')
    if (item.orrery) return t('invTipOrrery')
    if (item.slidePz) return t('invTipSlidePuzzle')
    if (item.riot) return t('invTipRiotShield')
    if (item.wrap) return t('invTipBubbleWrap')
    if (item.harp) return t('invTipHarmonica')
    if (item.bflip) return t('invTipBottleFlip')
    if (item.fold) return t('invTipOrigami')
    if (item.globe) return t('invTipSnowGlobe')
    if (item.biscuit) return t('invTipPetBiscuit')
    if (item.mallow) return t('invTipMarshmallow')
    if (item.bugJar) return t('invTipBugJar')
    if (item.treasure) return t('invTipTreasureMap')
    if (item.kite) return t('invTipKite')
    if (item.skate) return t('invTipSkateboard')
    if (item.sled) return t('invTipSled')
    if (item.ride) return t({ bike: 'invTipBike', unicycle: 'invTipUnicycle', pogoStick: 'invTipPogoStick' }[it.id] || 'invTipHoverboard', { n: QUIET_HEAR })
    if (item.boombox) return t('invTipBoombox')
    if (item.junk) return t('invTipJunk')
    return t(it.id === 'meat' || it.id === 'veggies' || it.id === 'fish' || it.id === 'goldenFish' || ITEMS[it.id]?.animalKey ? 'invTipMeat' : 'invTipHealthPack', { n: item.heal })
  }

  // The item card beside the pointer (x, y), or beside a slot on phones.
  _showTip(it, x, y) {
    if (!it || this._drag) return this._hideTip()
    let el = this._tip
    if (!el?.isConnected) {
      el = this._tip = document.createElement('div')
      el.id = 'play-item-tip'
      el.setAttribute('role', 'tooltip')
      el.innerHTML = '<b></b><span></span>'
      document.body.appendChild(el)
    }
    el.firstChild.textContent = this._label(it)
    el.lastChild.textContent = this._about(it)
    el.style.display = 'flex'
    // Kept on screen: flips to the other side of the pointer near an edge.
    const w = el.offsetWidth
    const h = el.offsetHeight
    const left = x + 16 + w > innerWidth - 8 ? x - 16 - w : x + 16
    const top = Math.min(innerHeight - 8 - h, Math.max(8, y - h - 12))
    el.style.left = `${Math.max(8, left)}px`
    el.style.top = `${top}px`
  }

  _hideTip() {
    clearTimeout(this._tipTimer)
    if (this._tip) this._tip.style.display = 'none'
  }

  // Mouse: follows the pointer over a slot. Touch: shows for a moment.
  _tipFor(e, it, slotEl) {
    if (e.pointerType === 'touch') {
      const box = slotEl.getBoundingClientRect()
      this._showTip(it, box.left + box.width / 2, box.top)
      clearTimeout(this._tipTimer)
      this._tipTimer = setTimeout(() => this._hideTip(), TIP_TOUCH_MS)
      return
    }
    this._showTip(it, e.clientX, e.clientY)
  }

  _slotHtml(it, where, i, extra = '') {
    const icon = this._icon(it)
    const count = it && it.n > 1 ? `<span class="inv-slot-count">${it.n}</span>` : ''
    const img = icon ? `<img src="${icon}" alt="" draggable="false">` : ''
    const lock = it?.lk ? `<span class="inv-slot-lock">${LOCK_SVG}</span>` : ''
    const title = it ? ` aria-label="${this._label(it).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"` : ''
    return `<div class="inv-slot${it?.kind === 'gun' ? ' gun' : ''}${it?.r ? ` rolled t${it.r.t}` : ''}${it?.lk ? ' locked' : ''}${extra}" data-where="${where}" data-i="${i}"${title}>${img}${count}${lock}</div>`
  }

  // The always-on-screen hotbar (#build-hotbar) in a game.
  renderHotbar() {
    const el = this.bm._hotbarEl
    if (!el || !this.s.active) return
    el.innerHTML = ''
    this.hotbar.forEach((it, i) => {
      const slot = document.createElement('div')
      slot.className = 'build-hotbar-slot' + (i === this.active ? ' selected' : '') + (it?.r ? ` rolled t${it.r.t}` : '')
      const icon = this._icon(it)
      if (icon) slot.style.backgroundImage = `url(${icon})`
      if (it) slot.setAttribute('aria-label', this._label(it))
      slot.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') this._tipFor(e, this.hotbar[i], slot) })
      slot.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') this._hideTip() })
      slot.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this._tipFor(e, this.hotbar[i], slot) })
      const num = document.createElement('span')
      num.className = 'build-hotbar-slot-num'
      num.textContent = i === 9 ? '0' : String(i + 1)
      slot.appendChild(num)
      if (it && it.n > 1) {
        const c = document.createElement('span')
        c.className = 'inv-slot-count'
        c.textContent = String(it.n)
        slot.appendChild(c)
      }
      if (it?.lk) slot.insertAdjacentHTML('beforeend', `<span class="inv-slot-lock">${LOCK_SVG}</span>`)
      slot.addEventListener('click', () => this.select(i))
      el.appendChild(slot)
    })
  }

  // --- the panel ---

  show(on) {
    // The two hint lines show the first HINT_MAX times it opens
    // (Settings > Gameplay > Reset Hints brings them back).
    if (on && !this.open) this._hints = hintOk('inventory')
    if (on && !this.open && this.s.bm?.game?.settings?.autoSortInventory) this.sortGrid()
    this.open = on
    if (!this._el) this._build()
    this._el.style.display = on ? 'flex' : 'none'
    this._hideTip()
    if (on) this.render()
    else this._endDrag()
  }

  _build() {
    const el = document.createElement('div')
    el.id = 'play-inventory'
    document.body.appendChild(el)
    this._el = el
    el.addEventListener('pointerdown', (e) => this._down(e))
    window.addEventListener('pointermove', (e) => this._move(e))
    window.addEventListener('pointerup', (e) => this._up(e))
    el.addEventListener('contextmenu', (e) => e.preventDefault())
    // The item card while pointing at a slot (mouse); touch in _down.
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return
      const slot = e.target.closest('.inv-slot')
      this._hover = slot ? { where: slot.dataset.where, i: Number(slot.dataset.i) } : null
      if (!slot) return this._hideTip()
      this._showTip(this._list(slot.dataset.where)[Number(slot.dataset.i)], e.clientX, e.clientY)
    })
    el.addEventListener('pointerleave', () => {
      this._hover = null
      this._hideTip()
    })
  }

  render() {
    if (!this._el) return
    const armor = this.armor.map((it, i) => this._slotHtml(it, 'armor', i, it ? '' : ` empty-${ARMOR_SLOTS[i]}`)).join('')
    const grid = this.grid.map((it, i) => this._slotHtml(it, 'grid', i)).join('')
    const bar = this.hotbar.map((it, i) => this._slotHtml(it, 'hotbar', i, i === this.active ? ' active' : '')).join('')
    const cut = Math.round(this.damageCut() * 100)
    // Crafting on the left, the bag on the right (2026-11-01, Gaymi: "make
    // the crafting and bag half half"). A narrow phone screen has no room
    // for both, so there the Bag / Crafting tabs pick one (CSS).
    const craft = this.tab === 'craft'
    const tabs = `<div class="inv-tabs" role="tablist">${['bag', 'craft'].map((id) => `<button type="button" role="tab" class="inv-tab${this.tab === id ? ' active' : ''}" data-tab="${id}" aria-selected="${this.tab === id}">${t(id === 'bag' ? 'invTabBag' : 'invTabCraft')}</button>`).join('')}</div>`
    this._el.innerHTML = `<div class="inv-box">
      <div class="inv-head"><b>${t('invTitle')}</b><span>${t('invArmorLine', { n: cut })}</span><button type="button" class="inv-close" aria-label="Close">&times;</button></div>
      ${tabs}
      <div class="inv-split ${craft ? 'show-craft' : 'show-bag'}">
        <section class="inv-col inv-craft-col">
          <div class="inv-col-head"><b>${t('invTabCraft')}</b>${this._hints ? `<span>${t('craftHint')}</span>` : ''}</div>
          ${this.crafting.html()}
        </section>
        <section class="inv-col inv-bag-col">
          <div class="inv-col-head"><b>${t('invTabBag')}</b></div>
          <div class="inv-armor">${armor}</div>
          <div class="inv-grid">${grid}</div>
          <div class="inv-hotbar">${bar}</div>
        </section>
      </div>
      ${this._hints ? `<p class="inv-hint">${t('invHint', { drop: keyLabel(getKeyFor('dropItem')) })}</p>` : ''}
    </div>`
  }

  _list(where) {
    return where === 'armor' ? this.armor : where === 'hotbar' ? this.hotbar : this.grid
  }

  _down(e) {
    if (e.target.closest('.inv-close')) {
      this.bm.togglePicker()
      return
    }
    const tab = e.target.closest('.inv-tab')
    if (tab) {
      this.tab = tab.dataset.tab
      this.render()
      return
    }
    const craftBtn = e.target.closest('.craft-btn')
    if (craftBtn) {
      e.preventDefault()
      // A Gun Bench row: merge 3 rolled copies (RolledGuns.js).
      if (craftBtn.dataset.merge) {
        if (mergeGun(this, craftBtn.dataset.merge)) this.render()
        return
      }
      if (this.crafting.craft(craftBtn.dataset.craft)) this.render()
      return
    }
    const slot = e.target.closest('.inv-slot')
    if (!slot) return
    const list = this._list(slot.dataset.where)
    const i = Number(slot.dataset.i)
    const it = list[i]
    // Tapping a hotbar slot picks it (phones have no number keys).
    if (!it && slot.dataset.where === 'hotbar') {
      this.select(i)
      this.render()
      return
    }
    if (!it) return
    e.preventDefault()
    // Right-click: lock / unlock.
    if (e.button === 2) {
      this.toggleLock(slot.dataset.where, i)
      return
    }
    // Shift-click: straight between the hotbar and the grid (armor goes on).
    if (e.shiftKey) {
      this._quickMove(slot.dataset.where, i)
      return
    }
    const ghost = document.createElement('div')
    ghost.className = 'inv-ghost'
    ghost.innerHTML = `<img src="${this._icon(it)}" alt="">`
    document.body.appendChild(ghost)
    // Only one picture while it moves: the slot it left shows empty
    // (2026-10-18, Gaymi: "there should only be 1 image of the gun").
    slot.classList.add('dragging')
    this._drag = { where: slot.dataset.where, i, ghost, slot }
    this._place(e)
  }

  _place(e) {
    if (!this._drag) return
    this._drag.ghost.style.left = `${e.clientX}px`
    this._drag.ghost.style.top = `${e.clientY}px`
  }

  _move(e) {
    this._place(e)
  }

  _up(e) {
    const d = this._drag
    if (!d) return
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#play-inventory .inv-slot')
    this._endDrag()
    if (!target) return
    // Let go on the same hotbar slot (a tap): pick it. A finger's tap also
    // shows the item card.
    if (target.dataset.where === d.where && Number(target.dataset.i) === d.i) {
      if (d.where === 'hotbar') {
        this.select(d.i)
        this.render()
      }
      // A finger's second tap on the same slot locks / unlocks it.
      if (e.pointerType === 'touch') {
        const now = performance.now()
        const last = this._lastTap
        this._lastTap = { where: d.where, i: d.i, at: now }
        if (last && last.where === d.where && last.i === d.i && now - last.at < DOUBLE_TAP_MS) {
          this._lastTap = null
          this.toggleLock(d.where, d.i)
          return
        }
      }
      if (e.pointerType === 'touch') {
        const slot = this._el.querySelector(`.inv-slot[data-where="${d.where}"][data-i="${d.i}"]`)
        if (slot) this._tipFor(e, this._list(d.where)[d.i], slot)
      }
      return
    }
    this.moveItem(d.where, d.i, target.dataset.where, Number(target.dataset.i))
  }

  _endDrag() {
    this._hideTip()
    this._drag?.ghost.remove()
    this._drag?.slot?.classList.remove('dragging')
    this._drag = null
  }

  _quickMove(where, i) {
    const list = this._list(where)
    const it = list[i]
    if (!it) return
    if (ITEMS[it.id]?.armor && where !== 'armor') {
      this.moveItem(where, i, 'armor', ITEMS[it.id].slot)
      return
    }
    const to = where === 'hotbar' ? this.grid : this.hotbar
    const toName = where === 'hotbar' ? 'grid' : 'hotbar'
    const free = to.findIndex((x) => !x)
    if (free >= 0) this.moveItem(where, i, toName, free)
  }

  // Moves (or merges, or swaps) one slot's item onto another. Armor slots
  // only take their own kind of armor.
  moveItem(fromWhere, fi, toWhere, ti) {
    const from = this._list(fromWhere)
    const to = this._list(toWhere)
    if (from === to && fi === ti) return false
    const a = from[fi]
    const b = to[ti]
    if (!a) return false
    if (toWhere === 'armor' && ITEMS[a.id]?.slot !== ti) return false
    if (fromWhere === 'armor' && b && ITEMS[b.id]?.slot !== fi) return false
    if (same(a, b) && b.n < stackOf(b)) {
      const k = Math.min(a.n, stackOf(b) - b.n)
      b.n += k
      a.n -= k
      if (a.n <= 0) from[fi] = null
    } else {
      from[fi] = b
      to[ti] = a
    }
    if ((fromWhere === 'hotbar' && fi === this.active) || (toWhere === 'hotbar' && ti === this.active)) this.apply()
    this.renderHotbar()
    if (this.open) this.render()
    return true
  }
}
