// Play: Loot Chests and what's inside, party loot.
// Split out of BuildSurvival.js (2026-12-18, pure move); `surv` is the BuildSurvival.
import { CHEST_CHANCE as BUBBLE_CHEST_CHANCE } from './BubbleGun.js'
import { CATCH_TRAP_CHANCE, CHEST_BLOCKS, CHEST_DETECTOR_CHANCE, CHEST_FIND_CHANCE, CHEST_JETPACK_CHANCE, CHEST_JET_FUEL_CHANCE, CHEST_LOOT, CHEST_ROD_CHANCE, TRAP_CHEST_CHANCE, TRAP_SUPPLIES } from './BuildSurvival.js'
import { DUAL_CHEST_CHANCE } from './DualPistols.js'
import { FIRE_ROUNDS_CHEST_CHANCE } from './FireRounds.js'
import { FLARE_CHEST_CHANCE } from './FlareGun.js'
import { FLASH_CHEST_CHANCE } from './Flashbang.js'
import { MOLOTOV_CHEST_CHANCE } from './Molotov.js'
import { GOGGLES_CHEST_CHANCE } from './NightVision.js'
import { isEarthWorld } from './OpenWorld.js'
import { eggName, eggNeed, rollChestEgg } from './PetEggs.js'
import { ARMOR_SLOTS, isRareItem, itemName } from './PlayInventory.js'
import { ammoFor } from './PlayWeapons.js'
import { CHEST_POTION_CHANCE, POTION_IDS } from './Potions.js'
import { rarityIndex } from './RingItems.js'
import { CURSED_CHEST_CHANCE, ROLL_CHEST_CHANCE, cursedChestGun, rollChestGun } from './RolledGuns.js'
import { CHEST_CHANCE as SHRINK_CHEST_CHANCE } from './ShrinkRay.js'
import { journal } from './TravelJournal.js'
import { WINDUP_CHEST_CHANCE } from './WindUpToy.js'
import { CHEST_CHANCE as CARD_CHEST, rollDrop as rollCardDrop } from './ZombieCards.js'
import { PINATA_CANDY, PINATA_COINS } from './ZombieNames.js'
import { t } from './i18n.js'

// Chest finds that get the big moment (the rolled and cursed guns say so
// themselves, RolledGuns.js).
const TOP_FINDS = ['jetpack', 'shrinkRay', 'bubbleGun']

// E / right-click on a Loot Chest while playing: ammo and health, once
// per chest per wave. Also used (as a no-op) while just trying the map.
export function useChest(surv, x, y, z) {
  if (!surv.active || surv.dead) return false
  const key = surv.bm._key(x, y, z)
  if (surv.bm._blocks.get(key) !== 'lootchest') return false
  // The Greedy Vault opens again and again (GreedyVault.js).
  if (surv.greedy?.onOpen(key)) return true
  // The Locked Chest needs a key (LootKeys.js).
  if (surv.keys?.onOpen(key)) return true
  if (surv._chestsUsed.has(key)) {
    surv._message(t('buildPlayChestEmpty'))
    return true
  }
  surv._chestsUsed.add(key)
  // Now and then it's a Mimic - it bites! (MimicChest.js)
  if (surv.mimic?.spring(x, y, z, key)) return true
  // The ghost pirate ship's captain's chest has more (PirateShip.js).
  surv.pirate?.onChest(key)
  // So does the haunted house's attic chest (HauntedHouse.js).
  surv.haunted?.onChest(key)
  // ...and the hedge maze's middle (HedgeMaze.js).
  surv.maze?.onChest(key)
  // ...and the graveyard's coffin (Graveyard.js).
  surv.graveyard?.onChest(key)
  // ...and the bank vault's (Heist.js).
  surv.heist?.onChest(key)
  // A friend's camp: this is the prize (CampRaid.js).
  surv.raid?.onChest(key)
  surv.stats.chests++
  surv.bingo?.note('chest')
  surv.mapQuests?.note('chest')
  surv.firstSteps?.done('chest')
  // World Map: a chest on the map's travel journal.
  if (surv.bm.world?.active && isEarthWorld()) journal.loot(x, z)
  // Ammo in this gun's own amounts (PlayWeapons.ammoFor).
  // (More with Scrounger; Lucky Chest adds coins - TreeSkills.js.)
  const ammo = surv.skills ? surv.skills.chestAmmo(ammoFor(surv.weaponId, CHEST_LOOT.ammo)) : ammoFor(surv.weaponId, CHEST_LOOT.ammo)
  surv.reserve += ammo
  surv.health = Math.min(surv.maxHealth, surv.health + CHEST_LOOT.health)
  surv._message(t('buildPlayChestLoot', { ammo, health: CHEST_LOOT.health }))
  // Items for the inventory too: health packs, ammo boxes, armor, blocks.
  surv.lootFx?.newChest()
  const got = surv._rollChestItems(surv.inv)
  if (got.length) setTimeout(() => surv.active && surv._message(t('invChestItems', { items: got.join(', ') })), 1800)
  // Now and then a pet egg (PetEggs.js, Batch F) - kept with the creatures.
  const egg = rollChestEgg()
  if (egg) {
    surv.lootFx?.saw(rarityIndex(egg.r), eggName(egg.r))
    surv.eggs?.onEgg()
    setTimeout(() => surv.active && surv._message(t('eggFound', { egg: eggName(egg.r), n: eggNeed(egg.r) }), 5), 3600)
  }
  // The flash, in the colour of the best thing inside (LootFx.js).
  surv.lootFx?.chest(x, y, z)
  // Now and then a Zombie Card (ZombieCards.js) for the camp's card table.
  surv._cardFound(rollCardDrop(CARD_CHEST), 5200)
  surv._renderHud()
  return true
}

// Couch Co-op's equal Player 2 opening a Loot Chest (CouchHands.js,
// 2026-11-14 Batch 4c-2c). Gaymi's pick: each player gets their own - a
// chest Player 1 emptied still has loot for Player 2, and the other way
// round, once per wave each. Player 2's gun gets ammo, their health and
// Backpack the rest. (The pirate ship's, haunted house's... extra prizes
// stay Player 1's.)
export function useChestP2(surv, x, y, z, couch) {
  const gear = couch?.gear
  if (!surv.active || surv.dead || !gear) return false
  const key = surv.bm._key(x, y, z)
  if (surv.bm._blocks.get(key) !== 'lootchest') return false
  // The Locked Chest takes a key the two of you share (LootKeys.js).
  if (surv.keys?.onOpen(key)) return true
  if (gear.chestsUsed.has(key)) {
    couch.p2Message(t('buildPlayChestEmpty'))
    return true
  }
  gear.chestsUsed.add(key)
  gear.onChest()
  const ammo = ammoFor(couch._weaponId(), CHEST_LOOT.ammo)
  couch._ammo().reserve += ammo
  couch.p2.health = Math.min(couch.maxHealth, couch.p2.health + CHEST_LOOT.health)
  couch.p2Message(t('buildPlayChestLoot', { ammo, health: CHEST_LOOT.health }), 3)
  surv.lootFx?.newChest()
  const got = surv._rollChestItems(gear)
  surv.lootFx?.chest(x, y, z, { own: false })
  if (got.length) setTimeout(() => surv.active && couch.joined && couch.p2Message(t('invChestItems', { items: got.join(', ') }), 3), 1800)
  return true
}

// A Loot Chest's items, put in `bag` (Player 1's inventory, or Player
// 2's CouchGear - both have add() -> left over, and has(id)). -> the
// names of what fitted.
export function _rollChestItems(surv, bag) {
  const got = []
  const give = (item) => {
    if (bag.add(item) >= item.n) return
    const name = item.kind === 'block' ? surv.bm.blockName(item.id) : itemName(item.id)
    got.push(name)
    // How good it is, for the chest's flash (LootFx.js).
    if (item.kind === 'item') surv.lootFx?.saw(TOP_FINDS.includes(item.id) ? 3 : isRareItem(item) ? 2 : 1, name)
  }
  if (Math.random() < 0.6) give({ kind: 'item', id: 'healthpack', n: 1 })
  // A Bandage stops a Blood Trail (BloodTrail.js).
  if (Math.random() < 0.4) give({ kind: 'item', id: 'bandage', n: 1 })
  if (Math.random() < 0.4) give({ kind: 'item', id: 'ammobox', n: 1 })
  // A Molotov Cocktail or two (Molotov.js).
  if (Math.random() < MOLOTOV_CHEST_CHANCE) give({ kind: 'item', id: 'molotov', n: 1 + Math.floor(Math.random() * 2) })
  // A Flashbang or two (Flashbang.js).
  if (Math.random() < FLASH_CHEST_CHANCE) give({ kind: 'item', id: 'flashbang', n: 1 + Math.floor(Math.random() * 2) })
  // A Flare Gun (FlareGun.js), and planks to board doors up with (BoardUp.js).
  if (Math.random() < FLARE_CHEST_CHANCE) give({ kind: 'item', id: 'flareGun', n: 1 })
  // A Wind-Up Toy (WindUpToy.js).
  if (Math.random() < WINDUP_CHEST_CHANCE) give({ kind: 'item', id: 'windUpToy', n: 1 })
  if (Math.random() < 0.3) give({ kind: 'block', id: 'oakplanks', n: 2 + Math.floor(Math.random() * 3) })
  // A box of Incendiary Rounds (FireRounds.js).
  if (Math.random() < FIRE_ROUNDS_CHEST_CHANCE) give({ kind: 'item', id: 'fireRounds', n: 1 })
  // Now and then a Second Scrapper - one gun per hand (DualPistols.js), Player 1's only.
  if (bag === surv.inv && surv.dual && !surv.dual.owned && surv.dual.allowed && Math.random() < DUAL_CHEST_CHANCE && surv.dual.give()) {
    got.push(t('campItem_dualPistol'))
    surv.lootFx?.saw(3, t('campItem_dualPistol'))
  }
  if (Math.random() < CATCH_TRAP_CHANCE) give({ kind: 'item', id: 'catchTrap', n: 1 + Math.floor(Math.random() * 2) })
  // Now and then a Fishing Rod, for worlds without the camp's Trader (Fishing.js).
  if (Math.random() < CHEST_ROD_CHANCE && !bag.has('fishingRod')) give({ kind: 'item', id: 'fishingRod', n: 1 })
  if (Math.random() < CHEST_DETECTOR_CHANCE && !bag.has('metalDetector')) give({ kind: 'item', id: 'metalDetector', n: 1 })
  // Potions, the jetpack and its fuel (Potions.js, Jetpack.js).
  if (Math.random() < CHEST_POTION_CHANCE) give({ kind: 'item', id: POTION_IDS[Math.floor(Math.random() * POTION_IDS.length)], n: 1 })
  if (Math.random() < CHEST_JETPACK_CHANCE && !bag.has('jetpack')) give({ kind: 'item', id: 'jetpack', n: 1 })
  if (Math.random() < CHEST_JET_FUEL_CHANCE && bag.has('jetpack')) give({ kind: 'item', id: 'jetFuel', n: 1 })
  // Now and then Night Vision Goggles (NightVision.js) - Player 1's only.
  // Now and then a rolled gun with a bonus line (RolledGuns.js) - Player 1's only.
  if (bag === surv.inv) {
    // ...or a cursed one: stronger, with a catch (CursedGuns.js).
    // Both more often out in a Wild Zone (WildZones.js).
    const wild = surv.wild?.gunMult() ?? 1
    const gun = rollChestGun(surv, ROLL_CHEST_CHANCE * wild) || cursedChestGun(surv, CURSED_CHEST_CHANCE * wild)
    if (gun) got.push(gun)
    // Now and then a torn Blueprint Page (BlueprintPages.js).
    const page = surv.pages?.fromChest()
    if (page) got.push(page)
  }
  if (bag === surv.inv && Math.random() < GOGGLES_CHEST_CHANCE && !bag.has('nightGoggles')) give({ kind: 'item', id: 'nightGoggles', n: 1 })
  // Rarely the Shrink Ray (ShrinkRay.js) - Player 1's only.
  if (bag === surv.inv && surv.shrinkRay?.roll(bag, SHRINK_CHEST_CHANCE)) give({ kind: 'item', id: 'shrinkRay', n: 1 })
  // Now and then a Bubble Gun (BubbleGun.js) - Player 1's only.
  if (bag === surv.inv && !bag.has('bubbleGun') && Math.random() < BUBBLE_CHEST_CHANCE) give({ kind: 'item', id: 'bubbleGun', n: 1 })
  if (Math.random() < CHEST_FIND_CHANCE) {
    const id = surv.finds?.pick()
    if (id) give({ kind: 'item', id, n: 1 })
  }
  // Snowballs in winter (Snowballs.js).
  const snow = surv.snowballs?.chestCount() || 0
  if (snow) give({ kind: 'item', id: 'snowball', n: snow })
  if (Math.random() < 0.25) give({ kind: 'item', id: ARMOR_SLOTS[Math.floor(Math.random() * ARMOR_SLOTS.length)], n: 1 })
  if (Math.random() < 0.3) give({ kind: 'block', id: CHEST_BLOCKS[Math.floor(Math.random() * CHEST_BLOCKS.length)], n: 8 + Math.floor(Math.random() * 9) })
  if (Math.random() < TRAP_CHEST_CHANCE) {
    const [id, n] = TRAP_SUPPLIES[Math.floor(Math.random() * TRAP_SUPPLIES.length)]
    give({ kind: 'block', id, n })
  }
  return got
}

// Ammo for this gun from a loot chest (or a supply crate, WorldEvents.js).
export function _chestAmmo(surv) {
  return ammoFor(surv.weaponId, CHEST_LOOT.ammo)
}

// The Disco Zombie's prize for whoever got it: like a loot chest's -
// ammo, health and a couple of handy items.
export function _discoLoot(surv) {
  if (!surv.inv) return
  const ammo = ammoFor(surv.weaponId, CHEST_LOOT.ammo)
  surv.reserve += ammo
  surv.health = Math.min(surv.maxHealth, surv.health + CHEST_LOOT.health)
  const got = []
  const give = (item) => {
    if (surv.inv.add(item) < item.n) got.push(itemName(item.id))
  }
  give({ kind: 'item', id: 'healthpack', n: 1 })
  give({ kind: 'item', id: 'ammobox', n: 1 })
  if (Math.random() < 0.5) give({ kind: 'item', id: ARMOR_SLOTS[Math.floor(Math.random() * ARMOR_SLOTS.length)], n: 1 })
  setTimeout(() => surv.active && surv._message(t('zombieShineDiscoLoot', { ammo, health: CHEST_LOOT.health, items: got.join(', ') || '-' }), 4), 1800)
  surv._renderHud()
}

// The Pinata Zombie's prize for whoever got it: PINATA_CANDY candy
// (heals a little each) and PINATA_COINS extra coins.
export function _pinataLoot(surv) {
  if (!surv.inv) return
  const [lo, hi] = PINATA_CANDY
  const n = lo + Math.floor(Math.random() * (hi - lo + 1))
  const kept = n - surv.inv.add({ kind: 'item', id: 'candy', n })
  const before = surv._coinsEarned
  surv._earn(PINATA_COINS, 'chests')
  setTimeout(() => surv.active && surv._message(t('zombieShinePinataLoot', { n: kept, coins: surv._coinsEarned - before }), 4), 1800)
  surv._renderHud()
}
