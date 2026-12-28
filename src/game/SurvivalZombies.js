// Survival zombies (moved out of BuildSurvival.js, 2026-12-01): spawning, making,
// moving, thinking, hurting and removing zombies.
// Functions take the BuildSurvival object (surv) first; BuildSurvival keeps one-line stand-ins.
import { keepTagSmall } from './TagSize.js'
import { monsterZombie } from './BeMonster.js'
import { bossDown } from './BossMoves.js'
import { godZombie } from './GodHand.js'
import { countDown, nextKind } from './WavePlans.js'
import { lawMult, lawOn } from './ServerLaws.js'
import { zoneMult } from './Zones.js'
import * as THREE from 'three'
import { dropWarmKit } from './WarmKit.js'
import * as ZombieBook from './ZombieBook.js'
import { audioEngine } from './Audio.js'
import { COIN_PER_KILL } from './BuildCamp.js'
import { ATTACK_COOLDOWN, ATTACK_RANGE, BRAIN_ROLES, BRAIN_THINK, BURN_DPS, CAVE_DAMAGE_MULT, CAVE_HP_MULT, CAVE_SPAWN_CHANCE, CLIMB, DOOR_BASH_TIME, FLANK_FAR, FLANK_NEAR, FLANK_STUCK, GRAVITY, JUMP, KNOCK_BASE, KNOCK_MAX, LUNGE_EVERY, LUNGE_MULT, LUNGE_RANGE, LUNGE_TIME, MAX_ALIVE, MONSTER_KIND_IDS, SKELETON_KIND_IDS, SKELETON_RISE, SPAWNER_RANGE, SPAWN_MAX_STEPS, SUN_BURN_DPS, VOID_SLOW, ZOMBIE_FIT_HEIGHT, ZOMBIE_HALF, ZOMBIE_HEIGHT, ZOMBIE_TAG_NEAR, ZOMBIE_TAG_SIZE, cellKey, cellOf, easeKinds, kindOf, zombieDamage, zombieHealth } from './BuildSurvival.js'
import { noteBoss } from './CampMuseum.js'
import { makeCape } from './Cosmetics.js'
import { GOOFS } from './SillyVoices.js'
import { GOOF_CHANCE, disposeHat, makeHat, poseZombieLimbs, zombieCape, zombieHat } from './FunnyZombies.js'
import { bleed } from './GraphicsSettings.js'
import { myKillEffect, playKillEffect } from './KillEffects.js'
import { tune } from './LiveConfig.js'
import { buildTexturedCharacter } from './MenuAvatar3D.js'
import { GOO_CHANCE } from './PlayCrafting.js'
import { BOSS_COINS, BOSS_DAMAGE_MULT, BOSS_HEALTH_MULT, BOSS_SIZE, CALM_SPAWN_MAX, CALM_SPAWN_MIN, MONSTER_CHANCE, MONSTER_FROM_WAVE, SKELETON_CHANCE, SKELETON_FROM_WAVE, SPAWN_MIN_DIST, HARD_HP, HARD_SPEED, HARD_DAMAGE, VIEW_HALF_DEG, VIEW_FAR } from './PlayRules.js'
import { shrunkBite, shrunkHurt } from './ShrinkRay.js'
import { SKELETON_KINDS, makeSkeleton, skeletonsReady } from './SkeletonModels.js'
import { PIECE_CHANCE } from './TreasureMaps.js'
import { BOTTOM } from './Underground.js'
import { SOAK_SLOW } from './WaterGun.js'
import { MUTANT_COINS } from './WorldEvents.js'
import { MONSTER_KINDS, REALM_KINDS, makeMonster } from './ZombieKinds.js'
import { CUSTOM_CHANCE, customLook, customTagMaterial, makeCustomMonster, pickWaveDesign, traitsOf } from './ZombieMaker.js'
import { pickedKind } from './ZombiePicker.js'
import { NAME_COUNT, TAG_H, TAG_W, ZOMBIE_SHINES, ZOMBIE_TIERS, animateShineFx, glowShineBody, pulseShines, pulseZombieGlows, rollZombieName, rollZombieShine, rollZombieTier, shineBody, shineCoins, shineTagMaterial, zombieGlow, zombieShineFx, zombieTagMaterial } from './ZombieNames.js'
import { t } from './i18n.js'
import { CRAWL_SPEED, poseCrawl } from './LegShots.js'
import { STUMBLE_SLOW } from './HitReact.js'
import { HEARD_RUSH } from './LoudGuns.js'
import { Z_WALK, zombieSand, zombieSandAt } from './Quicksand.js'
import { RUN_SPEED as THIEF_RUN, FLEE_SPEED as THIEF_FLEE } from './ZombieThief.js'

// Settings > Graphics > Blood: goo out of a hit zombie's middle.
export function _bleedZombie(surv, z) {
  const h = ZOMBIE_HEIGHT * (z.size || 1) * (z.tall || 1)
  bleed(surv._fx, z, 'zombie', z.x, z.y + h * 0.6, z.z, Math.min(1.6, z.size || 1))
}

export function hitZombieWith(surv, z, amount, dir, head = false) {
  if (!surv.zombies.includes(z)) return
  if (head) {
    surv.stats.headshots++
    surv.bingo?.note('headshot')
  }
  surv.damageNumbers?.atZombie(z, amount, surv.weaponId, ZOMBIE_HEIGHT)
  if (surv.net && !surv.net.isHost) {
    surv.net.queueHit(`z${z.id}`, amount)
    z.flash = 0.12
    surv.react?.hit(z, amount, dir)
    surv._bleedZombie(z)
  } else {
    // A headshot, for visored zombies and their lesson (ZombieLearning.js).
    surv._hitHead = head
    try {
      surv.damageZombie(z, amount, dir)
    } finally {
      surv._hitHead = false
    }
  }
  surv._hitFeedback({ head, kill: !surv.zombies.includes(z), boss: !!z.boss, amount })
}

// by: on a server, the other player whose shot this was (the kill is
// theirs - it reaches them through PlayNet).
// at: where it was struck (world units), when that's known.
export function damageZombie(surv, z, amount, dir = null, by = null, at = null) {
  // Spectating, everyone's hits show (my own show where I fire).
  if (by && surv.spectating) surv.damageNumbers?.atZombie(z, amount, '', ZOMBIE_HEIGHT)
  // On a server, who did how much (for assists, _creditAssists). '' is me.
  if (surv.net && amount > 0 && z.health > 0) {
    const hurtBy = z.hurtBy || (z.hurtBy = new Map())
    hurtBy.set(by || '', (hurtBy.get(by || '') || 0) + Math.min(amount, z.health))
  }
  // Whose kill effect it bursts with (KillEffects.js): its last hitter's.
  // (...and who that was: Old Sparkle's crown, OldSparkle.js.)
  if (amount > 0 && z.health > 0) z.lastBy = by || ''
  if (amount > 0 && z.health > 0) z.kfx = by ? surv.net?.killEffectOf?.(by) || '' : myKillEffect(surv.bm.game)
  // Lit by a Searchlight: hit harder (BuildSpecials.js).
  if (amount > 0) amount *= surv.bm.specials.zombieHurtMult(z)
  // My hits on a zombie geared against my weapon (ZombieLearning.js).
  if (amount > 0 && !by) amount *= surv.learn?.mult(z) ?? 1
  // Tiny from a Shrink Ray: hurt more (ShrinkRay.js).
  if (amount > 0) amount *= shrunkHurt(z)
  // One-Hit Zombies (ServerLaws.js).
  if (amount > 0 && lawOn(surv, 'hit')) amount = Math.max(amount, z.health)
  // The Collector's gold shield, while his zombies are up (GoldFogBoss.js).
  if (z.gfShield) amount = 0
  // Madam Goldmouth's gold coat stops most of it (GoldmouthFight.js).
  if (z.gfTough) amount *= z.gfTough
  // The Blackout while it eats a street's light (TakeBackBoss.js).
  if (z.tbWeak && amount > 0) amount *= z.tbWeak
  // The Conductor's share of health for the wagon he's on (ConductorFight.js).
  if (z.gfFloor != null) amount = Math.min(amount, Math.max(0, z.health - z.gfFloor))
  // Frozen by Shatter: one hit and it bursts (GemPowers.js).
  if (z.gfBrittle && amount > 0) {
    if (z.frozen > 0) amount = Math.max(amount, z.maxHealth * z.gfBrittle)
    if (!(z.frozen > 0) || z.gfBrittle < 1) z.gfBrittle = 0
  }
  // Frozen in Frostpine's ice: the ice takes the hit (Frostpine.js).
  if (z.gfIce) amount = surv.goldFog?.line?.iceHit?.(z, amount) ?? 0
  z.health -= amount
  z.flash = 0.12
  // Hit by something (not just sunburn) - a hiding lurker leaps out.
  if (amount > 0) z.hit = true
  // ...and a burrower under the ground is forced out (ZombieTricks.js).
  if (amount > 0 && z.under) z.dug = true
  if (amount > 0) surv._bleedZombie(z)
  if (z.skel && z.health > 0 && !z.rise && amount > 0) z.hitAnim = z.skel.play('hit', { once: true, fade: 0.05, timeScale: 1.6 })
  // Knocked back a little - a bit more by a big hit (and less for a
  // boss, which is heavy).
  if (dir) {
    const push = Math.min(KNOCK_MAX, KNOCK_BASE + amount / 40) / (z.boss ? 2 : 1)
    z.vx += dir.x * push
    z.vz += dir.z * push
    // The part it hit swings back; a big hit makes it stumble (HitReact.js).
    surv.react?.hit(z, amount, dir, at)
  }
  if (z.health > 0) return
  // Lost (fell out, or wandered far from everyone): just removed, no kill.
  if (z.lost) {
    surv._removeZombie(z)
    surv.zombies = surv.zombies.filter((o) => o !== z)
    surv._renderHud()
    return
  }
  // Every kill counts toward the wave's target (see SPAWN_GAP).
  // (Not the extra ones a world event brought - WorldEvents.js.)
  countDown(surv, z)
  // The owner's boss: its prize (BossMoves.js).
  if (z.made) bossDown(surv, z, by)
  // Burned up in the sun without anyone ever hitting it: nobody's kill,
  // no coins (2026-10-31 check-up: a new player read "Kills: 7" before
  // firing a shot).
  const sunOnly = amount === 0 && z.sunlit && !z.hit
  // Couch Co-op's equal Player 2 shot it (CouchCoop._shoot): their kill,
  // their coins - a guest, so none of my stats, quests or rewards.
  const p2Gear = !by && !sunOnly && surv._p2Shot ? surv.couch?.gear : null
  // A mutant (a meteor's, WorldEvents.js) pays extra.
  if (z.mutant && !by && !sunOnly && !p2Gear) surv._earn(MUTANT_COINS, 'kills')
  audioEngine.playZombieDeath?.(1, surv._panTo(z.x, z.z, z.y + 1.5))
  const skeleton = SKELETON_KINDS[z.kind] ? z.kind : null
  if (by) {
    surv.net?.queueCredit(by, z.boss, skeleton, z.tier, false, z.shine, [z.x, z.y, z.z], z.maxHealth, z.kind)
    // A friend's kill counts for the story too (GoldFogNet.js).
    surv.goldFog?.onKill(z)
  } else if (p2Gear) {
    const paid = COIN_PER_KILL * (ZOMBIE_TIERS[z.tier]?.coins ?? 1) * shineCoins(z.shine) + (z.boss ? BOSS_COINS : 0) + (z.mutant ? MUTANT_COINS : 0)
    const got = p2Gear.earn(paid)
    p2Gear.onKill()
    surv.damageNumbers?.coinsAt(z, got, ZOMBIE_HEIGHT)
  } else if (!sunOnly) {
    const coins = surv._coinsEarned
    // A boss beaten goes in the Museum's Hall of Bosses (CampMuseum.js).
    if (z.boss && surv.active) noteBoss(z.cave ? 'dungeonBoss' : 'waveBoss')
    surv._killKind = z.kind || null
    surv._countKill(z.boss, skeleton, z.tier, z.shine, z.maxHealth)
    surv._wornByZombie(z)
    surv.onboard?.onKill()
    surv.training?.onKill()
    surv.goldFog?.onKill(z)
    // Zombie Goo for crafting (PlayCrafting.js).
    if (Math.random() < GOO_CHANCE * tune('drops')) surv._drops?.spawnItem('zombieGoo', z.x, z.y + 1, z.z)
    // Spin ring games: every zombie drops a ring item (RingLoot.js).
    surv.ringLoot?.dropFrom(z)
    // Other games: about 1 in 4 drops coins, a gem or a power-up (ZombieLoot.js).
    if (!surv.training) surv.zloot?.dropFrom(z)
    // ...and now and then a key for the Locked Chest (LootKeys.js).
    surv.keys?.onKill(z)
    // A torn Map Piece now and then (TreasureMaps.js).
    if (Math.random() < PIECE_CHANCE * tune('drops')) surv._drops?.spawnItem('mapPiece', z.x, z.y + 1.2, z.z)
    surv.damageNumbers?.coinsAt(z, surv._coinsEarned - coins, ZOMBIE_HEIGHT)
  }
  // The mission that's on (LiveMission.js).
  if (!by && !sunOnly) surv.extras?.mission.onKill(z.kind, z.boss)
  surv.bm.specials.onKill(z)
  if (!by && !sunOnly && !p2Gear) surv.perks?.onKillAt(z)
  if (!sunOnly) surv._creditAssists(z, by || '')
  // My Nemesis: beaten by me, or it got away (NemesisZombie.js).
  if (z.nemesis) surv.nemesis?.onKilled(z, !by && !sunOnly && !p2Gear)
  // My bounty drops its prize (LootBounties.js).
  if (z.bounty) surv.bounty?.onKilled(z)
  // A Zombie Thief drops what it stole (ZombieThief.js).
  if (z.thief) surv.thief?.onKilled(z)
  // A Mimic Chest drops its loot (MimicChest.js).
  if (z.mimic) surv.mimic?.onKilled(z, !by && !sunOnly)
  if (!sunOnly) surv._killEffect(z)
  // A bloater bursts instead of falling over.
  if (traitsOf(z)?.burst) surv._burst(z)
  else surv._spawnCorpse(z, dir)
  surv._removeZombie(z)
  surv.zombies = surv.zombies.filter((o) => o !== z)
  surv._renderHud()
}

// Its killer's kill effect (KillEffects.js), from its middle.
export function _killEffect(surv, z) {
  if (!z.kfx) return
  const B = surv.B
  playKillEffect(surv._fx, z.kfx, z.x * B, (z.y + ZOMBIE_HEIGHT * 0.5 * (z.size || 1)) * B, z.z * B, B)
}

// A bloater (ZombieKinds.js) bursts where it died: players and other
// zombies close by are hurt, less the further away.
export function _burst(surv, z) {
  const r = traitsOf(z).burst
  const B = surv.B
  const mid = z.y + ZOMBIE_HEIGHT * 0.5
  try { audioEngine.playExplosion?.(surv._panTo(z.x, z.z, mid)) } catch { /* no audio */ }
  surv._fx?.explode(new THREE.Vector3(z.x * B, mid * B, z.z * B), r * 0.6)
  // A slime puddle that slows you (ZombieTricks.js).
  surv.tricks?.burst(z)
  const hit = zombieDamage(surv.wave) * surv.cfg.zombieDamageMult * 1.6
  for (const p of surv._targets()) {
    const d = Math.hypot(p.x - z.x, p.y + 1 - mid, p.z - z.z)
    if (d >= r) continue
    const amount = hit * (1 - d / r)
    if (p.hurt) p.hurt(amount)
    else if (p.remote) {
      if (!surv.camp?.inside(p.x, p.z)) surv.net?.queueHurt(p.remote, amount)
    } else {
      surv._lastBiter = { nameIdx: z.nameIdx, tier: z.tier, nemesis: z.nemesis || 0, at: performance.now() }
      surv._hurtPlayer(amount, z)
    }
  }
  for (const o of [...surv.zombies]) {
    if (o === z || o.health <= 0 || !surv.zombies.includes(o)) continue
    const d = Math.hypot(o.x - z.x, o.y - z.y, o.z - z.z)
    if (d < r) surv.damageZombie(o, hit * 2 * (1 - d / r))
  }
}

// Could I see a zombie appear here (block x, y, z)? Inside the camera's
// view cone (VIEW_HALF_DEG either side), within `far` blocks. Walls
// aren't checked - a cone is cheap and good enough (2026-12-22).
const _look = new THREE.Vector3()
export function inView(surv, x, y, z, far = VIEW_FAR) {
  const cam = surv.bm?.camera
  if (!cam?.position) return false
  const B = surv.B
  const dx = x - cam.position.x / B
  const dy = y + 1 - cam.position.y / B
  const dz = z - cam.position.z / B
  const d = Math.hypot(dx, dy, dz)
  if (d > far) return false
  if (d < 0.5) return true
  cam.getWorldDirection(_look)
  return (_look.x * dx + _look.y * dy + _look.z * dz) / d > Math.cos((VIEW_HALF_DEG * Math.PI) / 180)
}
// Only the spots out of sight - or all of them when every one is in view.
function unseen(surv, list) {
  const out = list.filter((c) => !inView(surv, c[0] + 0.5, c[1], c[2] + 0.5))
  return out.length ? out : list
}

export function _spawnSpots(surv) {
  // Tower Defense: out of the portal at the start of the path.
  if (surv.td) return surv.td.spawnSpots()
  // Couch Co-op (Batch 5c): Player 1 and Player 2 can be in different
  // places (the Moon, an era, home) - the wave is shared out between
  // them, each zombie going to one or the other (Gaymi: "both places").
  const p2 = surv.couch?.joined ? surv.couch.p2 : null
  const mine = surv._placeOf(surv.bodyPos())
  const theirs = p2 ? surv._placeOf(p2) : mine
  const place = mine === theirs || Math.random() < 0.5 ? mine : theirs
  // On the Moon: out of its craters (MoonTrip.js).
  if (place === 'moon') return surv.moon.spawnSpots()
  // Off in another era: round its edge (TimeMachine.js).
  if (place.startsWith('era:')) return surv.time.spawnSpots(place.slice(4))
  const split = mine !== theirs
  const spots = []
  const players = [...(mine === 'home' ? [surv.bodyPos()] : []), ...(split && theirs === 'home' ? [p2] : []), ...(surv.net && !surv.net.closed ? surv.net.targets() : [])]
  if (!players.length) players.push(surv.bodyPos())
  for (const [x, y, z] of surv._findBlocks('zombiespawner')) {
    if (!players.some((p) => Math.hypot(p.x - x, p.z - z) < SPAWNER_RANGE)) continue
    // On top of it or right beside it.
    for (const [dx, dy, dz] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [1, -1, 0], [-1, -1, 0], [0, -1, 1], [0, -1, -1]]) {
      if (surv._standable(x + dx, y + dy, z + dz)) {
        spots.push([x + dx, y + dy, z + dz])
        break
      }
    }
  }
  if (spots.length) return spots
  // No spawners: somewhere a zombie can reach you from, at least
  // SPAWN_MIN_DIST from every player, preferably not a long walk away.
  const gap = (cell) => {
    let least = Infinity
    for (const p of players) least = Math.min(least, Math.hypot(p.x - cell[0] - 0.5, p.z - cell[2] - 0.5))
    return least
  }
  const good = []
  const far = []
  // A new player's calm start: a shorter walk (CALM_SPAWN_*).
  const calm = surv._calmStart?.() ? [] : null
  let best = null
  let bestGap = -1
  for (const [key, d] of surv._flow) {
    const cell = cellOf(key)
    const g = gap(cell)
    if (calm && g >= CALM_SPAWN_MIN && g <= CALM_SPAWN_MAX && d <= SPAWN_MAX_STEPS) calm.push(cell)
    if (g >= SPAWN_MIN_DIST) (d <= SPAWN_MAX_STEPS ? good : far).push(cell)
    // (Never one in the camp: _spawnZombie turns those down, so on a small
    // platform beside it no zombie could ever come and the wave was stuck.)
    else if (g > bestGap && !surv.camp?.inside(cell[0] + 0.5, cell[2] + 0.5, 1)) {
      bestGap = g
      best = cell
    }
  }
  // Split up: the path map reaches the Moon / an era too - home spots only.
  const atHome = (list) => (split ? list.filter((c) => surv._placeOf({ x: c[0] + 0.5, y: c[1], z: c[2] + 0.5 }) === 'home') : list)
  if (calm?.length) return unseen(surv, calm)
  const goodHome = atHome(good)
  if (goodHome.length) return unseen(surv, goodHome)
  const farHome = atHome(far)
  if (farHome.length) return unseen(surv, farHome)
  // A small space: the furthest reachable spot.
  return best ? atHome([best]) : []
}

// Where a body is: 'moon' (MoonTrip.js), 'era:<id>' (TimeMachine.js) or
// 'home'. Couch Co-op's two players can be in different ones (Batch 5c).
export function _placeOf(surv, p) {
  if (surv.moon?.onAt(p)) return 'moon'
  const era = surv.time?.eraAt(p)
  return era ? `era:${era}` : 'home'
}

// spots: where it may appear (a Grave, BuildSpecials.js), else the usual.
export function _spawnZombie(surv, spots = surv._spawnSpots()) {
  if (!spots.length) return false
  const open = surv.camp ? spots.filter(([sx, , sz]) => !surv.camp.inside(sx + 0.5, sz + 0.5, 1)) : spots
  if (!open.length) return false
  const [x, y, z] = open[Math.floor(Math.random() * open.length)]
  const realm = surv._realmAt(x, y, z)
  const cave = surv._inCave(x + 0.5, y, z + 0.5)
  // (The Demon Realm is all cave - its demons always come.)
  if (cave && realm !== 'demon' && Math.random() > CAVE_SPAWN_CHANCE) return false
  // The owner's own waves (WavePlans.js): exactly the kinds they asked for.
  const planned = nextKind(surv)
  if (planned === null) return false
  const boss = planned === undefined ? surv._bossPending > 0 : planned === 'boss'
  if (boss && planned === undefined) surv._bossPending--
  // A first game's first wave is plain zombies only - no Brutes, Blobs
  // or tough rare ones yet (2026-11-27 first-5-minutes check-up). Heaven
  // and the Demon Realm keep their own zombies; by the sea they're plain
  // too (a Drowned came in a first wave now and then, 2026-12-18).
  // ...and the whole calm start (_calmStart, first 5 minutes): wave 1
  // ends in about a minute (4th check, 2026-12-16).
  const gentle = !boss && ((surv.onboard?.active && surv.wave <= 1) || !!surv._calmStart?.())
  // Skeletons wait too (they still came from wave 3 - 5th check, 2026-12-18).
  let kind = !boss && !gentle && !surv._calmStart?.('skeletons') && surv.wave >= SKELETON_FROM_WAVE && skeletonsReady() && Math.random() < SKELETON_CHANCE
    ? SKELETON_KIND_IDS[Math.floor(Math.random() * SKELETON_KIND_IDS.length)] : null
  // (A new player meets the special kinds one at a time: EASE_KIND_S.)
  const kinds = easeKinds(MONSTER_KIND_IDS, surv._easeIn?.() ?? Infinity)
  if (!kind && !boss && !gentle && !surv._calmStart?.('kinds') && surv.wave >= MONSTER_FROM_WAVE && Math.random() < MONSTER_CHANCE) kind = kinds[Math.floor(Math.random() * kinds.length)]
  if (realm && !boss && !(gentle && realm === 'ocean')) kind = REALM_KINDS[realm][Math.floor(Math.random() * REALM_KINDS[realm].length)]
  // A custom lobby's picked kinds instead (ZombiePicker.js).
  const asked = planned !== undefined && !boss ? (planned === 'zombie' || (SKELETON_KINDS[planned] && !skeletonsReady()) ? null : planned)
    : boss || realm === 'heaven' || realm === 'demon' ? undefined : pickedKind(surv)
  if (asked !== undefined) kind = asked
  // Now and then one of my homemade zombies (ZombieMaker.js) - not in a
  // realm, a first wave or as the boss. Plain rarity, no shine.
  const design = asked === undefined && !boss && !realm && !gentle && surv.wave >= MONSTER_FROM_WAVE && Math.random() < CUSTOM_CHANCE ? pickWaveDesign() : null
  const custom = design ? customLook(design) : null
  if (custom) kind = design.body
  // Its rarity and silly name (ZombieNames.js): rarer = tougher.
  const tier = gentle || custom ? 'common' : rollZombieTier(boss)
  const health = zombieHealth(surv.wave, surv.cfg.escalation) * surv.cfg.zombieHealthMult * (boss ? BOSS_HEALTH_MULT : 1) * ((custom ? custom.traits : kindOf(kind))?.hp ?? 1) * ZOMBIE_TIERS[tier].hp * (cave ? CAVE_HP_MULT : 1)
  if (boss) surv._message(t('buildPlayBossComing'))
  // Now and then a Golden or Diamond one: worth far more coins.
  // Not in a new player's calm first 5 minutes (_calmStart): the Disco and
  // Pinata parties crowded out the loot (3rd first-5-min check, 2026-12-15).
  const shine = custom || surv._calmStart?.('shine') ? null : rollZombieShine()
  const zb = surv._makeZombie(++surv._zid, x + 0.5, y, z + 0.5, health, boss, kind, { tier, name: rollZombieName(), shine, custom })
  if (planned) zb.mixKind = planned
  if (shine) surv._announceShine(zb)
  surv.camp?.mayor?.toughen(zb)
  // Far from the start: tougher, with better loot (WildZones.js).
  surv.wild?.toughen(zb)
  surv.learn?.dress(zb)
  surv.pace?.apply(zb)
  // Harder Survival (HARD_HP / HARD_SPEED / HARD_DAMAGE): not in the calm start.
  if (!gentle && surv._hardMult?.(2) === 2) {
    zb.health *= HARD_HP
    zb.maxHealth *= HARD_HP
    zb.paceMult = (zb.paceMult || 1) * HARD_SPEED
    zb.damageMult = (zb.damageMult || 1) * HARD_DAMAGE
  }
  if (cave) {
    zb.cave = true
    zb.damageMult *= CAVE_DAMAGE_MULT
  }
  return true
}

// One more zombie that isn't part of the wave (a world event's horde or
// mutants, WorldEvents.js): as tough as this wave's, sometimes a monster.
// -> the zombie, or null.
// forced: this kind (a sea zombie for a sunken ruin, a skeleton pirate).
export function _extraZombie(surv, x, y, z, forced = undefined) {
  if (!Number.isFinite(y)) return null
  const asked = forced === undefined ? pickedKind(surv) : undefined
  const kind = forced !== undefined ? forced : asked !== undefined ? asked : Math.random() < MONSTER_CHANCE ? MONSTER_KIND_IDS[Math.floor(Math.random() * MONSTER_KIND_IDS.length)] : null
  const health = zombieHealth(surv.wave, surv.cfg.escalation) * surv.cfg.zombieHealthMult * (kindOf(kind)?.hp ?? 1)
  const zb = surv._makeZombie(++surv._zid, x, y, z, health, false, kind)
  zb.extra = true
  // Far from the start: tougher, with better loot (WildZones.js).
  surv.wild?.toughen(zb)
  surv.learn?.dress(zb)
  surv.pace?.apply(zb)
  return zb
}

// A zombie's body and state. id: the number the server knows it by
// (the host's count - other players' copies use the host's ids).
// kind: a skeleton kind (SKELETON_KINDS), a monster kind (MONSTER_KINDS)
// or null for a zombie. look: { tier, name } (ZombieNames.js) - a common
// one with a random name when missing.
export function _makeZombie(surv, id, x, y, z, health, boss, kind = null, look = null) {
  const group = new THREE.Group()
  const zombie = { id, x, y, z, vx: 0, vy: 0, vz: 0, onGround: false, health, maxHealth: health, attackCd: 0.6, bash: 0, flash: 0, walk: Math.random() * 6, moan: 2 + Math.random() * 8, group, body: null, boss, size: look?.size || (boss ? BOSS_SIZE : 1) }
  // A homemade one (ZombieMaker.js): its body, its own numbers.
  const custom = look?.custom && MONSTER_KINDS[look.custom.design?.body] ? look.custom : null
  if (custom) kind = custom.design.body
  const monster = custom ? custom.traits : MONSTER_KINDS[kind]
  const batch = monster || (kind && skeletonsReady()) ? null : surv._zombieBatch()
  // The first of its kind in my game goes in the Zombie Book (ZombieBook.js).
  // (Not a Game Replay's zombies: ReplayTheater.js.)
  if (surv.active && !custom && !look?.mimic && !surv.theater) ZombieBook.meet(surv.bm.game, ZombieBook.bookIdFor(boss, monster || skeletonsReady() ? kind : null), (text) => { if (!surv.goldFog && !surv._calmStart()) surv._message(text, 4) })
  if (monster) {
    const m = custom ? makeCustomMonster(custom.design, ZOMBIE_HEIGHT * surv.B * (look.size || 1)) : makeMonster(kind, ZOMBIE_HEIGHT * surv.B)
    group.add(m.root)
    zombie.monster = m
    zombie.kind = kind
    if (custom) zombie.custom = custom
    zombie.speedMult = monster.speed
    zombie.damageMult = monster.damage
    zombie.tall = monster.tall
    zombie.wide = monster.wide || 1
    zombie.climbs = !!monster.climbs
  } else if (kind && skeletonsReady()) {
    // A real animated skeleton (SkeletonModels.js), rising out of the
    // ground first.
    const skel = makeSkeleton(kind, ZOMBIE_HEIGHT * surv.B)
    group.add(skel.root)
    zombie.skel = skel
    zombie.kind = kind
    zombie.speedMult = SKELETON_KINDS[kind].speed
    zombie.damageMult = SKELETON_KINDS[kind].damage
    zombie.rise = SKELETON_RISE
    skel.play('rise', { once: true, fade: 0, duration: SKELETON_RISE })
  } else if (batch) {
    // A copy of the shared body (same geometry and material): it only
    // carries the moving parts' positions - drawZombies() draws every
    // zombie's parts together, one draw per part.
    const body = batch.template.clone()
    const nodes = []
    body.traverse((o) => nodes.push(o))
    body.limbPivots = Object.fromEntries(Object.entries(batch.pivotIndex).map(([name, i]) => [name, nodes[i]]))
    const parts = batch.partIndex.map((i) => nodes[i])
    // A Golden or Diamond one draws its own glowing body (ZombieNames.js).
    if (ZOMBIE_SHINES[look?.shine]) zombie.shineMats = shineBody(parts, look.shine)
    else {
      zombie.parts = parts
      for (const part of parts) part.visible = false
    }
    const s = (ZOMBIE_HEIGHT * surv.B * zombie.size) / 32
    body.scale.setScalar(s)
    body.position.y = 2 * s
    // Arms out in front, the classic zombie walk.
    body.limbPivots.armR.rotation.x = -Math.PI / 2
    body.limbPivots.armL.rotation.x = -Math.PI / 2
    // Now and then a silly hat (FunnyZombies.js) - after the parts were
    // counted, so the batch's part numbers stay the same.
    const hatKind = zombieHat(id)
    if (hatKind) {
      zombie.hat = makeHat(hatKind)
      zombie.hatKind = hatKind
      body.add(zombie.hat)
    }
    // ...or one of the players' capes (Cosmetics.js).
    const capeKind = zombieCape(id)
    if (capeKind) {
      zombie.cape = makeCape(capeKind)
      zombie.capeKind = capeKind
      body.add(zombie.cape)
    }
    zombie.bodyY = body.position.y
    group.add(body)
    zombie.body = body
  } else {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.6 * surv.B, ZOMBIE_HEIGHT * surv.B, 0.6 * surv.B), new THREE.MeshLambertMaterial({ color: 0x4f8a3a }))
    mesh.position.y = (ZOMBIE_HEIGHT * surv.B) / 2
    group.add(mesh)
  }
  const tier = ZOMBIE_TIERS[look?.tier] ? look.tier : 'common'
  zombie.tier = tier
  zombie.nameIdx = Number.isInteger(look?.name) && look.name >= 0 && look.name < NAME_COUNT ? look.name : rollZombieName()
  zombie.speedMult = (zombie.speedMult || 1) * ZOMBIE_TIERS[tier].speed
  zombie.damageMult = (zombie.damageMult || 1) * ZOMBIE_TIERS[tier].damage
  zombie.shine = ZOMBIE_SHINES[look?.shine] ? look.shine : null
  // Name tag just over its head, and a glow round rare and rarer ones.
  const tag = new THREE.Sprite(custom ? look.boss ? customTagMaterial(look.boss, t('bossTag')) : customTagMaterial(custom.design.name) : zombie.shine ? shineTagMaterial(zombie.nameIdx, zombie.shine) : zombieTagMaterial(zombie.nameIdx, tier, surv.zombies.length))
  tag.center.set(0.5, 0)
  tag.position.y = (ZOMBIE_HEIGHT * zombie.size * (zombie.tall || 1) + 0.3) * surv.B
  tag.renderOrder = 5
  keepTagSmall(tag, surv.B)
  group.add(tag)
  zombie.tag = tag
  const glow = zombie.shine ? null : zombieGlow(tier, 1.8 * zombie.size * (zombie.wide || 1) * surv.B)
  if (zombie.shine) {
    zombie.shineFx = zombieShineFx(zombie.shine, 0.8 * zombie.size * (zombie.wide || 1) * surv.B, ZOMBIE_HEIGHT * zombie.size * (zombie.tall || 1) * surv.B)
    group.add(zombie.shineFx)
  }
  if (glow) {
    glow.position.y = 0.04 * surv.B
    group.add(glow)
    zombie.glow = glow
  }
  // The Camp Mayor's Giant / Tiny Zombies, on every screen (CampMayor.js).
  surv.camp?.mayor?.dress(zombie)
  surv.bm.scene.add(group)
  surv.zombies.push(zombie)
  return zombie
}

// Name tags stay readable: the same size on screen past ZOMBIE_TAG_NEAR
// (like the animals'), hidden while the zombie rises from the ground
// or when they're turned off in Settings.
export function _sizeZombieTags(surv) {
  const cam = surv.bm.camera?.position
  if (!cam) return
  const B = surv.B
  // Settings > Controls > Name Tags Over Zombies.
  const tags = surv.bm.game?.settings?.zombieNameTags !== false
  for (const z of surv.zombies) {
    if (!z.tag) continue
    z.tag.visible = tags && !z.rise && !z.hidden && !z.under
    const d = Math.hypot(z.x * B - cam.x, z.y * B - cam.y, z.z * B - cam.z) / B
    const w = ZOMBIE_TAG_SIZE * Math.max(1, d / ZOMBIE_TAG_NEAR) * B
    z.tag.scale.set(w, w * (TAG_H / TAG_W), 1)
  }
  const time = performance.now() / 1000
  pulseZombieGlows(time)
  pulseShines(time)
  for (const z of surv.zombies) {
    if (z.shineFx) animateShineFx(z.shineFx, time)
    if (z.shineMats) glowShineBody(z.shineMats, z.shine, time, z.id, z.flash > 0)
  }
}

// Every zombie looks the same, so their bodies are drawn together: one
// InstancedMesh per body part (head, torso, each limb...) instead of
// about eight draws per zombie - a full wave used to add ~130 draws.
export function _zombieBatch(surv) {
  if (surv._zBatch || !surv._skin) return surv._zBatch || null
  const template = buildTexturedCharacter(surv._skin)
  const nodes = []
  template.traverse((o) => nodes.push(o))
  const partIndex = []
  nodes.forEach((o, i) => { if (o.isMesh) partIndex.push(i) })
  const pivotIndex = Object.fromEntries(Object.entries(template.limbPivots).map(([name, o]) => [name, nodes.indexOf(o)]))
  const size = MAX_ALIVE + 8
  const meshes = partIndex.map((i) => {
    const part = nodes[i]
    const mesh = new THREE.InstancedMesh(part.geometry, part.material, size)
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3).fill(1), 3)
    mesh.count = 0
    // The parts sit all over the map; their bounds aren't worth keeping.
    mesh.frustumCulled = false
    surv.bm.scene.add(mesh)
    return mesh
  })
  surv._zBatch = { template, partIndex, pivotIndex, meshes }
  return surv._zBatch
}

const NOTHING = new THREE.Matrix4().makeScale(0, 0, 0)
// Called by BuildMode.render() just before drawing.
export function drawZombies(surv) {
  surv._sizeZombieTags()
  const batch = surv._zBatch
  if (!batch) return
  // (gfHidden: the story's gem zombie, only its glow shows, GemHunterFight.js.)
  const list = surv.zombies.filter((z) => z.parts && !z.gfHidden)
  for (const z of list) z.group.updateMatrixWorld(true)
  batch.meshes.forEach((mesh, p) => {
    list.forEach((z, i) => {
      mesh.setMatrixAt(i, z.parts[p].matrixWorld)
      // Red when hit; a mutant (WorldEvents.js) is tinted purple.
      if (z.lastRed > 0) mesh.instanceColor.setXYZ(i, 1, 0.35, 0.35)
      else if (z.mutant) mesh.instanceColor.setXYZ(i, 0.85, 0.6, 1)
      else mesh.instanceColor.setXYZ(i, 1, 1, 1)
    })
    // None yet: one squashed to nothing while the warm-up kit is drawn, so
    // the first real zombie doesn't freeze the game (WarmKit.js).
    mesh.count = list.length || (surv._warmKit?.visible ? 1 : 0)
    if (!list.length && mesh.count) mesh.setMatrixAt(0, NOTHING)
    mesh.instanceMatrix.needsUpdate = true
    mesh.instanceColor.needsUpdate = true
  })
}

export function _disposeZombieBatch(surv) {
  surv._warmSkel?.dispose()
  surv._warmSkel = null
  dropWarmKit(surv._warmKit)
  surv._warmKit = null
  const batch = surv._zBatch
  if (!batch) return
  for (const mesh of batch.meshes) {
    surv.bm.scene.remove(mesh)
    mesh.dispose()
  }
  batch.template.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.dispose()
    for (const m of [].concat(o.material)) m.dispose()
  })
  surv._zBatch = null
}

export function _removeZombie(surv, z) {
  if (z.siege) surv.siege?.onKilled(z)
  if (z.tb) surv.takeBack?.onGone(z)
  // A dead skeleton's body is still lying there (_skeletonCorpse).
  if (z.corpseTaken) return
  surv.bm.scene.remove(z.group)
  if (z.skel) {
    z.skel.dispose()
    return
  }
  // A monster's geometry and pictures are shared with its kind.
  if (z.monster) {
    z.monster.dispose()
    return
  }
  disposeHat(z.hat)
  disposeHat(z.cape)
  // A batched body shares its geometry and material - nothing to free.
  if (z.parts) return
  // A shiny body shares the geometry; its materials are its own.
  if (z.shineMats) for (const m of z.shineMats) m.dispose()
  z.group.traverse((o) => {
    if (!o.isMesh || o.userData.shared) return
    o.geometry.dispose()
    for (const m of [].concat(o.material)) m.dispose()
  })
}

export function _zombieHits(surv, x, y, z) {
  // The camp counts as a wall to zombies (not in a siege, CampSiege.js).
  if (surv._campSafe(x, z, ZOMBIE_HALF + 0.05)) return true
  return surv.bm.tryMode._hits(x, y, z, ZOMBIE_FIT_HEIGHT, true)
}

export function _moveZombieAxis(surv, zb, axis, amount) {
  if (!amount) return false
  const q = { x: zb.x, y: zb.y, z: zb.z }
  q[axis] += amount
  if (!surv._zombieHits(q.x, q.y, q.z)) {
    zb[axis] = q[axis]
    return false
  }
  let lo = 0
  let hi = amount
  for (let i = 0; i < 5; i++) {
    const mid = (lo + hi) / 2
    q[axis] = zb[axis] + mid
    if (surv._zombieHits(q.x, q.y, q.z)) hi = mid
    else lo = mid
  }
  zb[axis] += lo
  return true
}

// Close enough to bite, it stops here (blocks from your middle) instead of
// walking on into you: there every step turned it right round, so a crowd on
// someone standing still shook and spun (2026-12-23). Nearer than BODY_R it
// backs off. Both are inside ATTACK_RANGE, so it bites the same.
// (0.85 and 0.7 until 2026-12-26: its face filled the whole screen.)
export const STAND_R = 1.1
const BODY_R = 0.95
const BACK_SPEED = 3
// ...and how fast it's put back when the others shove it into you.
const PUSH_SPEED = 8
// How fast it turns to where it's going (a second).
const TURN = 14

// Stands at arm's length from whoever it's after? Sets its way back out if
// it's inside them.
function _standOff(zb, player, dt) {
  if (player.idle || player.lure || zb.thief || zb.flee || zb.roped || zb.frozen > 0 || zb.under) return false
  let x = zb.x - player.x
  let z = zb.z - player.z
  let d = Math.hypot(x, z)
  if (d > STAND_R || Math.abs(player.y - zb.y) > 1.9) return false
  // Right in the middle of you: each one out its own way.
  if (d < 0.02) {
    x = Math.cos(zb.id * 2.4)
    z = Math.sin(zb.id * 2.4)
    d = 1
  }
  const out = d < BODY_R || Math.hypot(zb.x - player.x, zb.z - player.z) < BODY_R ? BACK_SPEED : 0
  zb.vx = THREE.MathUtils.damp(zb.vx, (x / d) * out, 14, dt)
  zb.vz = THREE.MathUtils.damp(zb.vz, (z / d) * out, 14, dt)
  return true
}

const _turnTo = (from, to, k) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k

export function _updateZombie(surv, zb, dt, player, speed) {
  // Caught in a Bubble Gun's bubble: it floats, nothing else (BubbleGun.js).
  if (zb.bubble && surv.bubbles?.float(zb, dt)) return
  // In the owner's God Hand, or thrown by it (GodHand.js).
  if (godZombie(surv, zb, dt)) return
  // The owner is this one (BeMonster.js).
  if (monsterZombie(surv, zb, dt)) return
  // The story's golden runner, treasure line, the Collector and ones breaking out go their own way (GoldFog.runStep).
  if ((zb.gfRun || zb.gfLine || zb.gfBoss || zb.gfOut || zb.gfLeap || zb.gfIce || zb.gfWander) && surv.goldFog?.runStep(zb, dt)) return
  if (zb.skel) {
    zb.skel.update(dt)
    // Still climbing out of the ground: no moving or hitting yet.
    if (zb.rise > 0) {
      zb.rise -= dt
      zb.group.position.set(zb.x * surv.B, zb.y * surv.B, zb.z * surv.B)
      if (zb.rise <= 0) {
        zb.rise = 0
        zb.skel.play('walk')
      }
      return
    }
    speed *= zb.speedMult || 1
  }
  if (zb.monster) speed *= zb.speedMult || 1
  // A Zombie Thief runs in fast, and away with your item (ZombieThief.js).
  if (zb.thief) speed *= zb.flee ? THIEF_FLEE : THIEF_RUN
  // Hidden pace tuning (PaceTuning.js).
  speed *= zb.paceMult || 1
  // The Camp Mayor's Slow / Tiny Zombies (CampMayor.js).
  speed *= surv.camp?.mayor?.zombieSpeed() ?? 1
  // The team's live Zombie Speed tuning (LiveConfig.js tune).
  speed *= tune('zombieSpeed')
  // This server's laws (ServerLaws.js).
  speed *= lawMult(surv, 'zs')
  // Heard a shot (LoudGuns.js): rushing in for a few seconds.
  if (zb.heard > 0) {
    zb.heard -= dt
    speed *= HEARD_RUSH
  }
  // Shot in the legs: crawling (LegShots.js).
  if (zb.crawl) speed *= CRAWL_SPEED
  // Out in Shrinking Zone's toxic fog they run faster (ShrinkZone.js).
  if (surv.zone) speed *= surv.zone.zombieMult(zb)
  if (zb.burn > 0) {
    zb.burn -= dt
    // Water or rain puts a burning zombie out.
    if ((zb._wetIn = (zb._wetIn || 0) - dt) <= 0) {
      zb._wetIn = 0.4
      if (surv._wetAt(Math.floor(zb.x), Math.floor(zb.y), Math.floor(zb.z))) zb.burn = 0
    }
    zb.health -= BURN_DPS * surv._damageMult() * dt
    zb.flash = Math.max(zb.flash || 0, 0.05)
    surv._fx?.burn(zb, ZOMBIE_HEIGHT * (zb.size || 1))
  }
  // In the sun: checked twice a second (reading blocks above it).
  if ((zb._sunIn = (zb._sunIn || 0) - dt) <= 0) {
    zb._sunIn = 0.5
    const x = Math.floor(zb.x)
    const y = Math.floor(zb.y + 0.01)
    const z = Math.floor(zb.z)
    zb.sunlit = !kindOf(zb.kind)?.noSun && !zb.noSun && !zb.under && surv._sunny() && !surv._inCave(zb.x, zb.y, zb.z) && surv._skyAbove(x, y + 1, z) && !surv._wetAt(x, y, z)
  }
  if (zb.sunlit && !(zb.burn > 0)) {
    zb.health -= SUN_BURN_DPS * dt
    zb.flash = Math.max(zb.flash || 0, 0.05)
    surv._fx?.burn(zb, ZOMBIE_HEIGHT * (zb.size || 1))
  }
  if (zb.slow > 0) {
    zb.slow -= dt
    speed *= VOID_SLOW
  }
  // Frozen by a snowball (Snowballs.js): can't move or bite.
  if (zb.frozen > 0) {
    zb.frozen -= dt
    speed = 0
  }
  // Stumbling from a big hit (HitReact.js).
  if (zb.stumble > 0) speed *= STUMBLE_SLOW
  // Soaked by a Water Gun: slowed for a while (WaterGun.js).
  if (zb.soaked > 0) {
    zb.soaked -= dt
    speed *= SOAK_SLOW
  }
  // Special blocks it touches (spikes, a barricade...), BuildSpecials.js.
  speed *= surv.bm.specials.zombieTick(zb, dt)
  // Stuck in quicksand: slow (Quicksand.js).
  const sand = zombieSandAt(surv.bm, zb, ZOMBIE_HEIGHT * (zb.size || 1))
  if (sand) speed *= Z_WALK
  const cx = Math.floor(zb.x)
  const cy = Math.floor(zb.y + 0.01)
  const cz = Math.floor(zb.z)
  // Where to go: the neighbor one step closer to you, else straight at you.
  let tx = player.x
  let tz = player.z
  let ty = player.y
  // Lured to a block (a bell, bait...): straight there, not by your path.
  // In the air, or on the rim of a ledge or a banister: the way goes on
  // from the floor under it (it balanced there for good - 2026-12-23).
  let py = cy
  let here = player.lure ? undefined : surv._flow.get(cellKey(cx, cy, cz))
  for (let d = 1; d <= 3 && here === undefined && !player.lure && !surv._solid(cx, cy - d, cz); d++) {
    here = surv._flow.get(cellKey(cx, cy - d, cz))
    py = cy - d
  }
  if (here !== undefined) {
    let bestD = here
    for (const [nx, ny, nz] of surv._neighbors(cx, py, cz, surv._nb || (surv._nb = []))) {
      const d = surv._flow.get(cellKey(nx, ny, nz))
      if (d !== undefined && d < bestD) {
        bestD = d
        tx = nx + 0.5
        ty = ny
        tz = nz + 0.5
      }
    }
    // Off the rim first: the middle of the cell it hangs over (not on its
    // way up some stairs).
    if (py < cy && zb.onGround && bestD < here && ty < cy) {
      tx = cx + 0.5
      ty = py
      tz = cz + 0.5
    }
  }
  // Up a wall where a player climbed (LedgeClimb.js).
  const scramble = here !== undefined && !!surv.climb?.isClimb(cx, py, cz, tx, ty, tz)
  let dx = tx - zb.x
  let dz = tz - zb.z
  // Running away: straight off from you.
  if (zb.flee) {
    dx = zb.x - player.x
    dz = zb.z - player.z
  }
  const len = Math.hypot(dx, dz) || 1
  // The brain bends the way (flankers) and sets the pace (lungers).
  // ...and its kind's trick (a screamer stops to scream, a lurker creeps).
  const pace = surv._zombieBrain(zb, dt, player) * (surv.tricks?.tick(zb, dt, player) ?? 1)
  if (zb.flank > 0) {
    // Forward plus a sideways part (left or right of the way in).
    const fx = dx / len
    const fz = dz / len
    dx = fx - fz * zb.side * zb.flank
    dz = fz + fx * zb.side * zb.flank
  }
  const dist = Math.hypot(dx, dz) || 1
  const want = speed * pace
  const near = !scramble && _standOff(zb, player, dt)
  if (!near) {
    zb.vx = THREE.MathUtils.damp(zb.vx, (dx / dist) * want, 10, dt)
    zb.vz = THREE.MathUtils.damp(zb.vz, (dz / dist) * want, 10, dt)
  }
  // On someone's Lasso: slowed, dragged or yanked (PlayLasso.steer).
  if (zb.roped) surv.lasso?.steer(zb, dt)
  // Keep a little apart from each other.
  for (const o of surv.zombies) {
    if (o === zb) continue
    const ox = zb.x - o.x
    const oz = zb.z - o.z
    const d = Math.hypot(ox, oz)
    if (d > 0.001 && d < 0.6) {
      zb.vx += (ox / d) * (0.6 - d) * 8 * dt * 10
      zb.vz += (oz / d) * (0.6 - d) * 8 * dt * 10
    }
  }
  const onLadder = surv._isLadder(cx, cy, cz) || surv._isLadder(cx, cy + 1, cz)
  if (onLadder && ty > zb.y - 0.2) zb.vy = CLIMB
  else zb.vy = Math.max(zb.vy - GRAVITY * lawMult(surv, 'g') * zoneMult(surv, 'low', zb.x, zb.z) * dt, -40)
  let blocked = false
  let wall = false
  for (const axis of ['x', 'z']) {
    const amount = zb[`v${axis}`] * dt
    if (surv._moveZombieAxis(zb, axis, amount)) {
      // A half-block step up happens by itself.
      const q = { x: zb.x, y: zb.y + 0.55, z: zb.z }
      q[axis] += amount
      if (zb.onGround && !surv._zombieHits(q.x, q.y, q.z)) {
        zb.y += 0.55
        zb[axis] = q[axis]
        surv._moveZombieAxis(zb, 'y', -0.55)
      } else {
        blocked = true
        // A real block in the way, not the camp's edge (that one goes
        // up forever, so a spider climbed it into the sky - 2026-10-26).
        const w = { x: zb.x, z: zb.z }
        w[axis] += Math.sign(amount) * 0.05
        if (surv.bm.tryMode._hits(w.x, zb.y, w.z, ZOMBIE_FIT_HEIGHT)) wall = true
      }
    }
  }
  if (blocked) zb.stuck = FLANK_STUCK
  // Zombie spiders walk straight up a wall in the way (ZombieKinds.js).
  const climbing = (zb.climbs || scramble) && wall
  if (climbing) zb.vy = CLIMB * 1.3
  // The crowd behind it can't push it into your face either.
  if (near) {
    const ox = zb.x - player.x
    const oz = zb.z - player.z
    const d = Math.hypot(ox, oz)
    if (d < BODY_R && d > 0.02) {
      const out = Math.min(BODY_R - d, PUSH_SPEED * dt)
      surv._moveZombieAxis(zb, 'x', (ox / d) * out)
      surv._moveZombieAxis(zb, 'z', (oz / d) * out)
    }
  }
  // Jump up a block when it's in the way, or the path goes up.
  if (zb.onGround && !near && (blocked || ty > zb.y + 0.6) && !onLadder && !climbing) {
    zb.vy = JUMP
    zb.onGround = false
  }
  // ...sinking slowly, little hops only.
  if (sand) zombieSand(zb, sand, dt)
  const falling = zb.vy <= 0
  const hitY = surv._moveZombieAxis(zb, 'y', zb.vy * dt)
  zb.onGround = hitY && falling
  if (hitY) zb.vy = 0
  // Fell out of the world: gone, but it isn't a kill (2026-10-18 bug -
  // falls counted as kills and finished waves on their own).
  if (zb.y < BOTTOM - 16) {
    zb.lost = true
    zb.health = 0
  }

  // A closed door in the way gets bashed open.
  const ahead = [Math.floor(zb.x + Math.sign(dx) * 0.6), cy, Math.floor(zb.z + Math.sign(dz) * 0.6)]
  if (blocked && surv._doorAt(...ahead) && !surv.bm.isDoorOpenAt(ahead[0], surv._doorBottomY(...ahead), ahead[2])) {
    zb.bash += dt
    // Planks nailed on it come off one by one first (BoardUp.js).
    const by = surv._doorBottomY(...ahead)
    if (zb.bash > (surv.boards?.bashTime(ahead[0], by, ahead[2]) ?? DOOR_BASH_TIME)) {
      zb.bash = 0
      if (!surv.boards?.bashed(ahead[0], by, ahead[2])) surv.bm.toggleDoor(...ahead)
    }
  } else zb.bash = Math.max(0, zb.bash - dt)

  // Hit you when close enough.
  zb.attackCd -= dt
  const px = player.x - zb.x
  const pz = player.z - zb.z
  if (!player.idle && !zb.thief && !(zb.frozen > 0) && !(zb.stumble > 0) && !zb.roped && !zb.under && Math.hypot(px, pz) < (player.reach || ATTACK_RANGE) + (zb.made ? (zb.size - 1) * 0.5 : 0) && Math.abs(player.y - zb.y) < 1.5 && zb.attackCd <= 0) {
    zb.attackCd = ATTACK_COOLDOWN
    _biteWith(surv, zb, player)
  }

  // At arm's length: it looks at you, whatever the crowd shoves it about.
  if (near) zb.group.rotation.y = _turnTo(zb.group.rotation.y, Math.atan2(px, pz), Math.min(1, dt * TURN))
  _drawZombie(surv, zb, dt, near ? 0 : Math.hypot(zb.vx, zb.vz))
  zb.moan -= dt
  if (zb.moan <= 0) {
    zb.moan = 6 + Math.random() * 10
    // Often a burp, a giggle... instead (FunnyZombies.js), never in the story.
    // (A tiny one squeaks instead, ShrinkRay.js.)
    if (Math.hypot(px, pz) < 14 && !(zb.shrunk > 0)) {
      if (!surv.goldFog && Math.random() < GOOF_CHANCE) audioEngine.playZombieGoof?.(GOOFS[Math.floor(Math.random() * GOOFS.length)], surv._panTo(zb.x, zb.z, zb.y + 1.5))
      else audioEngine.playZombieMoan?.(1, surv._panTo(zb.x, zb.z, zb.y + 1.5))
    }
  }
}

// One bite: someone in reach (_updateZombie, or the owner playing as this
// one - BeMonster.js).
export function _biteWith(surv, zb, player) {
  const bite = zombieDamage(surv.wave) * surv.cfg.zombieDamageMult * (zb.boss ? BOSS_DAMAGE_MULT : 1) * (zb.damageMult || 1) * shrunkBite(zb)
  if (zb.skel) zb.attackAnim = zb.skel.play('attack', { once: true, fade: 0.08, timeScale: 1.4 })
  // Another player on the server: the bite travels to them (nothing
  // reaches anyone inside the camp).
  // An escort mission's survivor or bus (EscortMission.js).
  // Jumping aside: it misses (DodgeShove.js).
  if (!player.remote && (player.p2 || !player.hurt) && surv.dodge?.dodged(!!player.p2)) return
  if (player.hurt) player.hurt(bite)
  else if (player.remote) {
    if (!surv._campSafe(player.x, player.z)) surv.net?.queueHurt(player.remote, bite)
  } else if (surv.riot?.block(zb)) {
    // A Riot Shield held up took it from the front (RiotShield.js).
  } else {
    surv._lastBiter = { nameIdx: zb.nameIdx, tier: zb.tier, nemesis: zb.nemesis || 0, at: performance.now() }
    audioEngine.playZombieAttack?.(zb.size || 1, surv._panTo(zb.x, zb.z, zb.y + 1.5))
    surv._hurtPlayer(bite, zb)
    // A Cactus in the spin ring pricks it back (SpinRing.onBitten).
    surv.ring?.onBitten(zb)
    // A Mirror Block nearby bounces some of it back (BuildSpecials.js).
    surv.bm.specials.onBitten(zb, bite)
    surv.perks?.onBitten(zb)
  }
}

export function _drawZombie(surv, zb, dt, moveLen) {
  // Draw it: facing where it walks, legs and arms swinging.
  const B = surv.B
  zb.group.position.set(zb.x * B, zb.y * B, zb.z * B)
  if (moveLen > 0.2) zb.group.rotation.y = _turnTo(zb.group.rotation.y, Math.atan2(zb.vx, zb.vz), Math.min(1, dt * TURN))
  zb.walk += dt * moveLen * 3.2
  const swing = Math.sin(zb.walk) * Math.min(1, moveLen / 2) * 0.7
  if (zb.skel) surv._skeletonGait(zb, dt, moveLen)
  zb.monster?.update(dt, moveLen)
  if (zb.body) {
    // The Disco Zombie dances (FunnyZombies.js).
    const bob = poseZombieLimbs(zb.body.limbPivots, swing, zb.shine === 'disco', performance.now() / 1000, zb.id)
    zb.body.position.y = zb.bodyY + (zb.crawl ? 0 : bob) * zb.body.scale.y
    if (zb.crawl) poseCrawl(zb, swing)
  }
  if (zb.flash > 0) zb.flash -= dt
  const red = zb.flash > 0 ? 0.6 : 0
  if (zb.lastRed !== red) {
    zb.lastRed = red
    // A batched body gets its red tint in drawZombies(), a shiny one in
    // glowShineBody.
    if (!zb.parts && !zb.shineMats) {
      zb.group.traverse((o) => {
        if (o.isMesh && o.material.emissive) o.material.emissive.setRGB(red, 0, 0)
      })
    }
  }
}

// Walk or run to match its speed, once a punch or flinch has played out.
export function _skeletonGait(_surv, zb, dt, moveLen) {
  for (const key of ['attackAnim', 'hitAnim']) {
    if (zb[key] > 0) zb[key] -= dt
  }
  if (zb.attackAnim > 0 || zb.hitAnim > 0) return
  if (moveLen < 0.15) zb.skel.play('idle')
  else if (moveLen > 2.6) zb.skel.play('run', { timeScale: Math.min(1.4, moveLen / 3.4) })
  else zb.skel.play('walk', { timeScale: Math.max(0.6, Math.min(1.6, moveLen / 1.6)) })
}

export function _doorBottomY(surv, x, y, z) {
  const type = surv.bm._blocks.at(x, y, z)
  return surv.bm.constructor.blockShape(type) === 'doortop' ? y - 1 : y
}

// A zombie's brain (see BRAIN_ROLES): picks its role once, re-thinks every
// BRAIN_THINK seconds, and returns its speed multiplier for this frame.
export function _zombieBrain(surv, zb, dt, player) {
  if (!zb.role) {
    let roll = Math.random()
    zb.role = 'rusher'
    for (const [role, chance] of BRAIN_ROLES) {
      if (roll < chance) {
        zb.role = role
        break
      }
      roll -= chance
    }
    if (zb.boss) zb.role = 'rusher'
    surv._brainSide = -(surv._brainSide || 1)
    zb.side = surv._brainSide
    zb.flankAmt = 0.7 + Math.random() * 0.5
    zb.think = Math.random() * BRAIN_THINK
    zb.flank = 0
    zb.stuck = 0
    zb.lunge = 0
    zb.lungeCd = Math.random() * LUNGE_EVERY
  }
  zb.stuck = Math.max(0, zb.stuck - dt)
  zb.lungeCd -= dt
  zb.lunge = Math.max(0, zb.lunge - dt)
  zb.think -= dt
  if (zb.think <= 0) {
    zb.think = BRAIN_THINK
    const d = Math.hypot(player.x - zb.x, player.z - zb.z)
    const far = THREE.MathUtils.clamp((d - FLANK_NEAR) / (FLANK_FAR - FLANK_NEAR), 0, 1)
    zb.flank = zb.role === 'flanker' && !player.idle && zb.stuck <= 0 ? far * zb.flankAmt : 0
    if (zb.role === 'lunger' && !player.idle && d < LUNGE_RANGE && zb.lungeCd <= 0) {
      zb.lunge = LUNGE_TIME
      zb.lungeCd = LUNGE_EVERY
    }
  }
  if (zb.stuck > 0) zb.flank = 0
  return zb.lunge > 0 ? LUNGE_MULT : 1
}
