// Survival guns (moved out of BuildSurvival.js, 2026-12-01): the gun picker,
// magazines, reloading, shooting and hit feedback.
// Functions take the BuildSurvival object (surv) first; BuildSurvival keeps one-line stand-ins.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { BEGINNER_WEAPON, BIG_HIT, CLEAVE_COS, CORPSE_BURN_S, HEAD_MULT, ZOMBIE_HALF, ZOMBIE_HEIGHT } from './BuildSurvival.js'
import { gunOk } from './GunRules.js'
import { shakeScale } from './GraphicsSettings.js'
import { SHOT_NOISE as HEIST_SHOT } from './Heist.js'
import { LEG_DAMAGE, isLegHit } from './LegShots.js'
import { shotSplit } from './ArmoredZombies.js'
import { noiseBar } from './LoudGuns.js'
import { COMING_SOON_WEAPONS, PLAY_WEAPONS, STORY_GUNS, canPlayWeapon, ownsWeapon, weaponBars } from './PlayWeapons.js'
import { playMyHitSound } from './SoundPacks.js'
import { phoneBuzz } from './ControlSettings.js'
import { closeSpawnMap } from './SpawnMap.js'
import { SHOOT_THROUGH } from './SpecialBlocks.js'
import { t } from './i18n.js'

export function magSize(surv) {
  const base = surv.weapon.mag
  if (!Number.isFinite(base)) return Infinity
  return Math.round((base + Math.max(1, Math.round(base / 3)) * (surv.upgrades?.mag || 0)) * (surv.perks?.magMult() ?? 1) * (surv.cfg?.magMult ?? 1))
}

export function _reloadTime(surv) {
  return surv.weapon.reload * (1 - 0.2 * (surv.upgrades?.reload || 0)) * (surv.cfg?.reloadMult ?? 1) * (surv.perks?.reloadMult() ?? 1) * (surv.coop?.reloadMult() ?? 1) * (surv.party?.ext?.reloadMult?.() ?? 1)
}

// switching: opened from the pause menu's Switch Weapon mid-run.
export function _openWeaponPicker(surv, switching = surv._switching) {
  surv._picking = true
  surv._switching = !!switching
  let el = document.getElementById('play-weapon-pick')
  if (!el) {
    el = document.createElement('div')
    el.id = 'play-weapon-pick'
    document.body.appendChild(el)
    el.addEventListener('click', (e) => {
      // Deathmatch's perk row (DeathmatchLoadout.js): picks stay open.
      const perk = e.target.closest('[data-dm-perk]')
      if (perk) return surv.party?.ext?.loadout?.pick(perk.dataset.dmPerk, surv._switching)
      // The Class row (CoopClasses.js): picks stay open.
      if (surv.coop?.onPickerClick(e.target)) return
      const card = e.target.closest('[data-play-weapon]')
      if (card) surv._pickWeapon(card.dataset.playWeapon)
    })
  }
  const game = surv.bm.game
  // The pictures are drawn in the background after the page loads; if
  // they aren't done yet the cards fill in when they are.
  if (game && !game._weaponThumbCache && game._weaponThumbnailsReady) {
    game._weaponThumbnailsReady().then(() => { if (surv._picking) surv._openWeaponPicker() })
  }
  const thumbs = game?._weaponThumbCache || {}
  // Coming Soon guns go last, together (2026-10-18, Gaymi); Shop weapons
  // not bought yet just before them.
  // ...and before those, guns the lobby's host doesn't allow (GunRules.js).
  const rank = (id) => (COMING_SOON_WEAPONS.has(id) ? 3 : !gunOk(surv, id) ? 1 : ownsWeapon(id) ? 0 : 2)
  const ids = (game?.weapons?.getSummary?.() || []).filter((w) => PLAY_WEAPONS[w.id] && !(PLAY_WEAPONS[w.id].lasso && surv.party?.ext?.throwHit)).sort((a, b) => rank(a.id) - rank(b.id))
  const bar = (label, v) => `<span class="pwp-bar"><span class="pwp-bar-label">${label}</span><span class="pwp-bar-track"><span style="width:${Math.round(v * 100)}%"></span></span></span>`
  el.innerHTML = `<div class="pwp-card-box">
    <h2>${t(surv._switching ? 'playSwitchWeaponTitle' : 'playPickWeaponTitle')}</h2>
    <p class="pwp-hint">${t(surv._switching ? 'playSwitchWeaponHint' : 'playPickWeaponHint')}</p>
    ${surv.party?.ext?.loadout?.pickerHtml?.() || ''}
    ${surv.coop?.pickerHtml() || ''}
    <div class="pwp-grid">${ids.map((w) => {
      const b = weaponBars(w.id)
      // Coming Soon, or a Shop weapon not bought yet (Shop > Weapons).
      const soon = COMING_SOON_WEAPONS.has(w.id)
      const banned = !gunOk(surv, w.id)
      if (soon || banned || !ownsWeapon(w.id)) {
        return `<button type="button" class="pwp-weapon pwp-soon" disabled aria-disabled="true">
        <span class="pwp-name">${t(w.nameKey)}</span>
        ${thumbs[w.id] ? `<img alt="" draggable="false" src="${thumbs[w.id]}" />` : '<span class="pwp-noimg"></span>'}
        <span class="weapon-soon-tag">${t(soon ? 'crateComingSoonTag' : banned ? 'gunRuleTag' : 'weaponInShopTag')}</span>
      </button>`
      }
      // One easy gun gets a "Good for beginners" tag (2026-11-27 playtest).
      const easy = w.id === BEGINNER_WEAPON ? `<span class="pwp-beginner-tag">${t('playBeginnerTag')}</span>` : ''
      return `<button type="button" class="pwp-weapon${w.id === surv.weaponId ? ' active' : ''}${easy ? ' pwp-beginner' : ''}" data-play-weapon="${w.id}">
        <span class="pwp-name">${t(w.nameKey)}</span>${easy}
        ${thumbs[w.id] ? `<img alt="" draggable="false" src="${thumbs[w.id]}" />` : '<span class="pwp-noimg"></span>'}
        ${bar(t('playStatDamage'), b.damage)}${bar(t('playStatFireRate'), b.rate)}${bar(t('playStatAmmo'), b.ammo)}${bar(t('playStatNoise'), noiseBar(w.id))}
      </button>`
    }).join('')}</div>
  </div>`
  el.style.display = 'flex'
  // The cursor has to be free to click a card.
  try { document.exitPointerLock() } catch { /* not locked */ }
}

export function _closeWeaponPicker(surv) {
  surv._picking = false
  surv._switching = false
  const el = document.getElementById('play-weapon-pick')
  if (el) el.style.display = 'none'
}

export function _pickWeapon(surv, id) {
  // (The story's golden gun: only while the story has given it to you.)
  const story = id in STORY_GUNS
  if (!(story ? surv.goldFog?.line?.sparkle?.on : canPlayWeapon(id)) || !surv.active || surv.ring) return
  // Knocked down (DownNotOut.js): pistol only until you get up.
  if (surv._switching && surv.downed?.locked()) {
    surv._closeWeaponPicker()
    return
  }
  // Gun Game / One in the Chamber pick your gun (DeathmatchModes.js).
  if (surv._switching && surv.party?.ext?.lockedWeapon?.()) {
    surv._closeWeaponPicker()
    surv._message(t('dmGunLocked'))
    return
  }
  // Sticks & Stones: only the knife and the tomahawk.
  if (surv._switching && surv.party?.ext?.gunAllowed && !surv.party.ext.gunAllowed(id)) {
    surv._closeWeaponPicker()
    surv._message(t('ssOnlyMelee'))
    return
  }
  // Gun Rules: the lobby's host didn't allow this one (GunRules.js).
  if (!gunOk(surv, id)) {
    if (surv._switching) surv._closeWeaponPicker()
    surv._message(t('gunRuleBlocked', { gun: surv.gunName(id, 'weaponRifle') }))
    return
  }
  if (surv._spawnPicking) closeSpawnMap()
  const switching = surv._switching
  const oldId = surv.weaponId
  if (switching) surv._ammoByWeapon[surv.weaponId] = { mag: surv.mag, reserve: surv.reserve }
  surv.weaponId = id
  // (A bare-hands party mode's knife isn't your pick for the next game.)
  if (!story && !surv.party?.handsOnly) surv.bm.game?._setPlayWeapon?.(id)
  if (surv.fromMenu && !story) surv.bm.game?._playStats?.countWeapon(id)
  surv._nextShotAt = 0
  surv._reloadLeft = 0
  // Knives never run out, so there's nothing to keep for them.
  const kept = switching && Number.isFinite(surv.weapon.mag) ? surv._ammoByWeapon[id] : null
  surv.mag = kept ? Math.min(kept.mag, surv.magSize()) : surv.magSize()
  surv.reserve = kept ? kept.reserve : surv._startReserve()
  surv._closeWeaponPicker()
  // A new game's class is set now (CoopClasses.js).
  if (!switching) surv.coop?.lockIn()
  // The inventory: a new game's starting kit, or surv gun into the hand.
  if (!switching && !surv._invRestored) surv.inv?.reset(id)
  else if (!surv._fromInventory) surv.inv?.bringGun(id, oldId)
  surv.holding = null
  surv.bm.tryMode._showGun()
  if (surv.bm.tryMode._gun) surv.bm.tryMode._gun.visible = true
  const name = surv.gunName(id, 'weaponRifle')
  if (switching && story) surv._message(name)
  else if (switching) surv._message(t('playWeaponSwitched', { name }))
  else if (!surv._spawnedFar && !surv.cfg.noZombies) surv._message(t('buildPlayGetReady'))
  surv._spawnedFar = false
  surv._renderHud()
  // This click is a real user gesture, so the mouse can be captured again
  // (not while the inventory is open - you're still using the mouse).
  if (!surv.bm.pickerOpen) {
    try { surv.bm.renderer.domElement.requestPointerLock()?.catch(() => {}) } catch { /* not available */ }
  }
}

// A mode that picks your gun (Deathmatch's Gun Game, One in the
// Chamber - DeathmatchModes.js): straight into your hand, without
// changing the gun you picked for other games. mag / reserve: how many
// bullets (null: a full magazine, the mode's usual spare ammo).
export function forceWeapon(surv, id, mag = null, reserve = null) {
  if (!PLAY_WEAPONS[id] || !surv.active) return
  const oldId = surv.weaponId
  if (oldId !== id) {
    surv.weaponId = id
    surv._nextShotAt = 0
    surv._reloadLeft = 0
    surv.inv?.bringGun(id, oldId)
    surv.holding = null
    surv.bm.tryMode._showGun()
  }
  surv.mag = mag ?? surv.magSize()
  surv.reserve = reserve ?? surv._startReserve()
  surv._renderHud()
}

// A gun picked from the inventory's hotbar: switch to it (each gun
// keeps its own ammo).
export function _equipWeapon(surv, id) {
  surv._switching = true
  surv._fromInventory = true
  surv._pickWeapon(id)
  surv._fromInventory = false
  surv._switching = false
}

// A weapon's shown name: the mode's own (Bonk Arena: Hammer) or the usual.
export function gunName(surv, id, fallbackKey) {
  const own = surv.party?.ext?.gunName?.(id)
  if (own) return own
  if (STORY_GUNS[id]) return t(STORY_GUNS[id])
  return t(surv.bm.game?.weapons?.getSummary?.().find((w) => w.id === id)?.nameKey || fallbackKey)
}

// false when the gun is empty or reloading (no shot happens).
export function tryFire(surv) {
  if (!surv.active || surv.dead) return true
  if (surv._picking || surv.couch?.p1Down || surv.netDown) return false
  // Flying the Scout Drone: no shooting (ScoutDrone.js).
  if (surv.drone?.active) return false
  // You Are the Horde: a click is a bite (HordeMode.js).
  if (surv.horde) {
    surv.horde.bite()
    return false
  }
  // Horde Boss: the Boss's click drops a zombie instead (PartyHorde.js).
  if (surv.party?.ext?.click?.()) return false
  // Deathmatch's kill cam: no shooting until you respawn.
  if (surv.party?.ext?.noFire?.()) return false
  // Spin ring games have no gun: the click spreads the ring (SpinRing.js)
  // and still digs; a held item is used as normal.
  if (surv.ring && (!surv.holding || surv.holding.kind !== 'item')) return false
  // Holding a block or an item instead of a gun: no shot (a health pack
  // or ammo box is used instead).
  if (surv.holding) {
    if (surv.holding.kind === 'item') surv.inv.useHeld()
    return false
  }
  // Zombie Boss (ZombieBoss.js): the Boss's click is a smash; down, no shots.
  if (surv.zboss?.fireClick()) return false
  if (surv._reloadLeft > 0) return false
  // Each gun's own fire rate.
  const now = performance.now()
  if (now < surv._nextShotAt) return false
  surv._nextShotAt = now + surv.weapon.rate * 1000
  if (!Number.isFinite(surv.mag)) {
    surv.curse?.onShot()
    return true
  }
  if (surv.mag <= 0) {
    audioEngine.playLowAmmoTick?.()
    if (surv.reserve > 0) surv.reload()
    else surv._message(t('buildPlayNoAmmo'))
    return false
  }
  // A cursed gun: it may jam, or a shot may cost health (CursedGuns.js).
  if (surv.curse?.jams()) return false
  surv.curse?.onShot()
  // Ammo Recycler (skill tree): now and then a free bullet.
  if (!surv.skills?.saveBullet()) surv.mag--
  // Settings > Gameplay > Auto-Reload: the last bullet starts a reload.
  if (surv.mag <= 0 && surv.reserve > 0 && surv.bm.game?.settings?.autoReload !== false) surv.reload()
  surv._renderHud()
  return true
}

// The shot itself: the nearest zombie in front of the gun, if nothing
// solid is in the way first. Returns true if a zombie took it.
export function shoot(surv) {
  if (!surv.active || surv.dead) return false
  // Attacking washes the goo disguise off (GooDisguise.js).
  surv.disguise?.break()
  const bm = surv.bm
  const B = surv.B
  const w = surv.weapon
  // Knife and Tomahawk while aiming (right-click held): thrown, not
  // swung (PlayThrow.js).
  // (Deathmatch's Snowball Fight: every click throws.)
  // (The Boomerang: every click throws it - PlayThrow.)
  // (The Slingshot: every click shoots a real pebble - PlayThrow.pebble.)
  // (The Camp Mayor's Snowballs Only / Knives Only - CampMayor.js.)
  if (surv.camp?.mayor && !surv.party && !surv.camp.mayor.allows(w)) {
    surv.camp.mayor.blocked()
    return false
  }
  // (Laser Tag, Paint Wars: whatever you hold shoots.)
  const any = !!surv.party?.anyGun
  if (!any && w.sling && surv.throws) return surv.throws.pebble()
  // (The Bow: the arrow flies when the string is let go - PlayBow.)
  if (!any && w.bow && surv.throws) return surv.throws.arrow(surv.bow?.lastPull ?? 1)
  // (The Lasso: throws its loop, or yanks a roped zombie in - PlayLasso.)
  if (!any && w.lasso) return !!surv.lasso?.click()
  // (The Chainsaw is never thrown.)
  if (!any && w.melee && !w.saw && !surv.party?.ext?.noThrow && (w.boomerang || bm.tryMode.aiming || surv.party?.ext?.alwaysThrow?.()) && surv.throws) return surv.throws.throw()
  // Echo Stones hear gunfire (BuildSpecials.js) - and so do sleeping
  // bank guards (Heist.js).
  // (The Chainsaw is as loud as a gun.)
  const noisy = !w.melee || !!w.saw
  if (noisy) bm.specials.onShot(bm.tryMode.pos)
  if (noisy) surv.heist?.noise(HEIST_SHOT)
  // Loud Guns: zombies in earshot rush in, and a noise ring shows (LoudGuns.js).
  if (noisy) surv.loud?.onShot(surv.weaponId)
  bm.camera.updateMatrixWorld()
  bm._raycaster.setFromCamera({ x: 0, y: 0 }, bm.camera)
  const center = bm._raycaster.ray.clone()
  const wall = bm._raycastGridAligned(SHOOT_THROUGH)
  const reach = Math.min(wall ? wall.t : Infinity, Number.isFinite(w.range) && !any ? w.range * B : Infinity)
  // Infection: a shot only stuns an infected one (Infection.js).
  // The party modes: a stun, a kicked ball, or nothing (PartyModes.js).
  if (surv.party) {
    // The Flamethrower's flames show here too (Deathmatch's Gun Game).
    if (w.burn) {
      const side = new THREE.Vector3().crossVectors(center.direction, bm.camera.up).normalize()
      const from = center.origin.clone().addScaledVector(center.direction, 1.5 * B).addScaledVector(side, 0.3 * B)
      from.y -= 0.4 * B
      surv._fx?.flameStream(from, center.direction, Math.min(w.range, reach / B))
    }
    const hit = surv.party.shoot(center, reach, wall, w.damage * surv._damageMult())
    // Deathmatch says if it was a headshot or a kill (gold / red marker);
    // a shot block ({ block }) gets no marker.
    if (hit && !hit.block) surv._hitFeedback({ amount: 0, head: !!hit.head, kill: !!hit.kill })
    return hit
  }
  if (surv.zboss) {
    const dmg = w.damage * surv._damageMult()
    const hitBoss = surv.zboss.shoot(center, reach, dmg)
    if (hitBoss) surv._hitFeedback({ amount: dmg, boss: true })
    return hitBoss
  }
  if (surv.infection) {
    const stunned = surv.infection.shoot(center, reach)
    if (stunned) surv._hitFeedback({ amount: 0 })
    return stunned
  }
  const damage = w.damage * surv._damageMult()
  // Incendiary Rounds (FireRounds.js): this shot may be a fire bullet.
  const fiery = !!surv.fireRounds?.take()
  if (fiery) surv.fireRounds.streak(center, reach)
  // Whack-a-Zombie's heads at the Theme Park (ThemePark.js).
  if (surv.park?.shoot(center)) {
    surv._hitFeedback({ amount: 0 })
    return true
  }
  // Golden fruit in the story's jungle (GoldenJungle.js); the shot goes on.
  if (surv.goldFog?.shoot(center, reach)) surv._hitFeedback({ amount: 0 })
  // The dragon (DragonBoss.js) is shot like a big zombie.
  if (surv.dragon?.shoot(center, reach, damage)) {
    surv._hitFeedback({ amount: damage, boss: true })
    return true
  }
  // ...and so is the Titan (TitanBoss.js).
  if (surv.titan?.shoot(center, reach, damage)) {
    surv._hitFeedback({ amount: damage, boss: true })
    return true
  }
  // Bandits (Bandits.js): people, shot like zombies (a zombie in front takes it).
  const bandit = surv.bandits?.shoot(center, reach, damage)
  if (bandit) {
    surv._hitFeedback({ amount: damage, head: bandit.head, kill: bandit.kill })
    return true
  }
  // ...and so is the Zombie Blimp's balloon (ZombieBlimp.js).
  if (surv.blimp?.shoot(center, reach, damage)) {
    surv._hitFeedback({ amount: damage, boss: true })
    return true
  }
  const hits = new Map()
  const add = (z, amount) => hits.set(z, (hits.get(z) || 0) + amount)
  // Armored zombies (ArmoredZombies.js): how much of each hit their armor
  // soaks up. how: 'body' | 'head' | 'leg' | 'blast' | 'fire'.
  const armorHits = new Map()
  const fireGun = !!w.burn || fiery
  const addHit = (z, amount, how, at = null) => {
    const sp = shotSplit(z, amount, fireGun && how === 'body' ? 'fire' : how)
    add(z, sp.dmg)
    if (!sp.chip && !sp.head) return
    const a = armorHits.get(z) || { chip: 0, head: false, clang: false, at: null }
    a.chip += sp.chip
    a.head ||= sp.head
    if (how === 'body' && sp.chip) {
      a.clang = true
      a.at ||= at
    }
    armorHits.set(z, a)
  }
  let anyHead = false
  const legHits = new Set()
  const box = new THREE.Box3()
  const hitPoint = surv._v
  let impact = null
  // Where each one was struck first (HitReact.js moves that part).
  const struckAt = new Map()
  // The Flamethrower's fire rolls out from just in front of you (below
  // the middle of the screen, where the nozzle is), hit or miss.
  if (w.burn) {
    // From the nozzle's side of the screen (right and low), a block and
    // a half out, so the nearest flames never fill the view.
    const side = new THREE.Vector3().crossVectors(center.direction, bm.camera.up).normalize()
    const from = center.origin.clone().addScaledVector(center.direction, 1.5 * B).addScaledVector(side, 0.3 * B)
    from.y -= 0.4 * B
    surv._fx?.flameStream(from, center.direction, Math.min(w.range, reach / B))
    // The wall the flames reach catches fire if it's wood, and the
    // flames leave a fire burning where they land.
    if (wall && wall.t <= w.range * B && wall.existingBlock) {
      surv.ignite(...wall.existingBlock)
      if (wall.placeAt) surv.groundFire(...wall.placeAt)
    }
    // Bodies in the flames burn away.
    const reachF = Math.min(w.range * B, reach)
    for (const c of [...(surv._corpses || []), ...(surv._boneCorpses || [])]) {
      const d = c.group.position.clone().sub(center.origin)
      const len = d.length()
      if (len < reachF + 0.5 * B && d.dot(center.direction) / (len || 1) > Math.cos(0.45)) c.burnLeft ??= CORPSE_BURN_S
    }
  }
  // One ray per pellet (shotgun, flamethrower), fanned out by spread.
  const pellets = w.pellets || 1
  const ray = center.clone()
  for (let p = 0; p < pellets; p++) {
    ray.copy(center)
    // (Dual Pistols' single shots spread a little too - DualPistols.js.)
    if (w.spread) {
      // Aiming down the sights tightens the spread.
      const spread = (w.spread || 0) * (1 - 0.45 * (bm.tryMode.aimAmount || 0))
      ray.direction.x += (Math.random() - 0.5) * 2 * spread
      ray.direction.y += (Math.random() - 0.5) * 2 * spread
      ray.direction.z += (Math.random() - 0.5) * 2 * spread
      ray.direction.normalize()
    }
    // Every zombie on surv ray before the wall, nearest first. Most
    // guns stop at the first; the Crossbow and AWP go through
    // (w.pierce zombies).
    const onRay = []
    for (const z of surv.zombies) {
      const half = ZOMBIE_HALF * (z.size || 1) * (z.wide || 1)
      const height = ZOMBIE_HEIGHT * (z.size || 1) * (z.tall || 1)
      box.min.set((z.x - half) * B, z.y * B, (z.z - half) * B)
      box.max.set((z.x + half) * B, (z.y + height) * B, (z.z + half) * B)
      if (!ray.intersectBox(box, hitPoint)) continue
      const d = hitPoint.distanceTo(ray.origin)
      if (d < reach) {
        const head = hitPoint.y / B > z.y + height * 0.76
        onRay.push({ z, d, head, leg: !head && isLegHit(z, hitPoint.y / B, height) })
      }
    }
    onRay.sort((a, b) => a.d - b.d)
    const struck = onRay.slice(0, w.pierce || 1)
    for (const hit of struck) {
      if (hit.head) {
        surv.stats.headshots++
        surv.bingo?.note('headshot')
        anyHead = true
      }
      // Leg Shots (LegShots.js): a bit less damage, but it may fall and crawl.
      if (hit.leg) legHits.add(hit.z)
      if (!struckAt.has(hit.z)) struckAt.set(hit.z, ray.at(hit.d, new THREE.Vector3()))
      addHit(hit.z, damage * (hit.head ? HEAD_MULT * (surv.cfg?.headshotMult ?? 1) : hit.leg ? LEG_DAMAGE : 1), hit.head ? 'head' : hit.leg ? 'leg' : 'body', ray.at(hit.d, new THREE.Vector3()))
    }
    if (struck.length) {
      if (!impact) impact = ray.at(struck[0].d, new THREE.Vector3())
    } else if (w.blast && !impact && Number.isFinite(reach)) {
      impact = ray.at(reach, new THREE.Vector3())
    }
  }
  // Tomahawk (and each Chainsaw tick): the swing hits up to w.cleave zombies in front of you
  // within reach, not just the one in the middle of the screen.
  if (w.cleave) {
    const eye = center.origin
    const dir = center.direction
    const near = []
    for (const z of surv.zombies) {
      if (hits.has(z)) continue
      const cx = z.x * B - eye.x
      const cy = (z.y + ZOMBIE_HEIGHT * 0.5 * (z.size || 1) * (z.tall || 1)) * B - eye.y
      const cz = z.z * B - eye.z
      const d = Math.hypot(cx, cy, cz)
      if (d > reach + ZOMBIE_HALF * B || (cx * dir.x + cy * dir.y + cz * dir.z) / (d || 1) < CLEAVE_COS) continue
      near.push({ z, d })
    }
    near.sort((a, b) => a.d - b.d)
    for (const n of near.slice(0, Math.max(0, w.cleave - hits.size))) addHit(n.z, damage, 'body')
  }
  // Rockets and grenades: everything near where it lands is hurt too,
  // less the further away.
  if (w.blast && impact) {
    try { audioEngine.playExplosion?.(surv._panTo(impact.x / B, impact.z / B, impact.y / B)) } catch { /* no audio */ }
    // Pulled back towards you a little so the fireball isn't half
    // inside the wall it hit.
    surv._fx?.explode(impact.clone().addScaledVector(center.direction, -0.8 * B), w.blast)
    // The screen shakes, harder the closer it went off.
    const near = 1 - impact.distanceTo(center.origin) / (14 * B)
    if (near > 0) surv._shake(3 + near * 9)
    const radius = w.blast * B
    for (const z of surv.zombies) {
      const cx = z.x * B
      const cy = (z.y + ZOMBIE_HEIGHT * 0.5 * (z.size || 1) * (z.tall || 1)) * B
      const cz = z.z * B
      const d = Math.hypot(cx - impact.x, cy - impact.y, cz - impact.z)
      if (d < radius) addHit(z, damage * 0.8 * (1 - d / radius), 'blast')
    }
    surv.carAlarms?.blast(impact.x / B, impact.y / B, impact.z / B, w.blast)
  }
  // Ricochet (Ricochet.js): a bullet that missed bounces once off stone
  // or metal, and may hit a zombie on the way back.
  // Car Alarms (CarAlarms.js): a bullet that hit a parked car sets it off.
  if (!hits.size && wall?.existingBlock && wall.t <= reach) surv.carAlarms?.shotBlock(...wall.existingBlock)
  let bounced = null
  if (!hits.size && !w.cleave) bounced = surv.ricochet?.bounce(center, wall, reach, damage) || null
  if (bounced) addHit(bounced.z, bounced.amount, 'body')
  // No zombie hit: an Explosive Barrel in the way goes off
  // (BuildSpecials.shootBlock)...
  if (!hits.size && wall?.existingBlock && wall.t <= reach && bm.specials.shootBlock(...wall.existingBlock)) return true
  // ...or maybe an animal (PlayAnimals.js).
  if (!hits.size) return !!surv.animals?.hitRay(center, reach, damage, surv.weaponId)
  if (w.slow && impact) surv._fx?.voidHit(impact)
  let killed = false
  let boss = false
  let biggest = 0
  // Skill tree: Finisher, First Strike, Long Shot... (TreeSkills.js).
  if (surv.skills) {
    for (const [z, amount] of hits) hits.set(z, surv.skills.shotDamage(z, amount, w))
  }
  // Run perks: a lucky x3, and Bounce passing hits on (RunPerks.js).
  if (surv.perks) {
    for (const [z, amount] of hits) hits.set(z, surv.perks.shotDamage(amount))
    for (const [z, amount] of surv.perks.bounces(hits)) hits.set(z, amount)
  }
  for (const [z, amount] of hits) {
    if (!surv.zombies.includes(z)) continue
    // Flamethrower sets them on fire; Void Ripper slows them.
    if (w.burn) z.burn = w.burn
    if (w.slow) z.slow = w.slow
    surv.damageNumbers?.atZombie(z, amount * (z.gfTough || 1) * (z.tbWeak || 1), surv.weaponId, ZOMBIE_HEIGHT)
    // On a server and not the host: the host's zombie takes the hit
    // (and tells me if I killed it); here it just flashes.
    if (surv.net && !surv.net.isHost) {
      const arm = armorHits.get(z)
      const extra = legHits.has(z) || fiery || arm ? { ...(legHits.has(z) ? { leg: 1 } : {}), ...(fiery ? { fire: 1 } : {}), ...(arm?.chip ? { ab: Math.round(arm.chip) } : {}), ...(arm?.head ? { hd: 1 } : {}) } : null
      surv.net.queueHit(`z${z.id}`, amount, extra)
      if (arm?.clang) surv.tricks?.armor.clang(z, arm.at)
      if (fiery) surv.fireRounds.ignite(z, true)
      z.flash = 0.12
      surv.react?.hit(z, amount, center.direction, struckAt.get(z))
      surv._bleedZombie(z)
    } else {
      surv.damageZombie(z, amount, center.direction, null, struckAt.get(z))
      const arm = armorHits.get(z)
      if (arm) {
        surv.tricks?.armor.chip(z, arm.chip, arm.head)
        if (arm.clang) surv.tricks?.armor.clang(z, arm.at)
      }
      if (legHits.has(z)) surv.legs?.hit(z, amount)
      if (fiery && surv.zombies.includes(z)) surv.fireRounds.ignite(z)
    }
    biggest = Math.max(biggest, amount)
    if (!surv.zombies.includes(z)) {
      killed = true
      boss ||= !!z.boss
    }
  }
  surv._hitFeedback({ head: anyHead, kill: killed, boss, amount: biggest })
  return true
}

// Hit feedback (2026-10-31, Gaymi's "juicy core": "a hit marker, small
// knock-back, a few different hit sounds, coins popping out on a kill,
// a light screen shake on big hits"): an X over the crosshair - gold on
// a headshot, red and bigger on a kill - its sound, and a small shake
// for a headshot kill, a boss kill or a hit of BIG_HIT or more. (Coins:
// damageZombie; knock-back: damageZombie's push.)
export function _hitFeedback(surv, { head = false, kill = false, boss = false, amount = 0 } = {}) {
  let el = document.getElementById('play-hitmark')
  if (!el) {
    el = document.createElement('div')
    el.id = 'play-hitmark'
    el.setAttribute('aria-hidden', 'true')
    document.body.appendChild(el)
  }
  el.className = ''
  void el.offsetWidth
  el.className = kill ? 'kill' : head ? 'head' : 'hit'
  const cross = document.getElementById('build-try-crosshair')
  if (cross) {
    cross.classList.remove('hit')
    void cross.offsetWidth
    cross.classList.add('hit')
  }
  // Normal hit / kill sound, or my bought pack (SoundPacks.js).
  playMyHitSound(surv.bm.game, kill ? 'kill' : head ? 'head' : 'body')
  phoneBuzz(surv.bm.game, kill ? 'kill' : 'hit')
  if ((kill && (head || boss)) || amount >= BIG_HIT) surv._shake(kill ? 4 : 2.5)
}

// Shakes the view by px (explosions close by, big hits). Off with
// Reduce Flashing.
export function _shake(surv, px) {
  if (document.body.classList.contains('reduce-flashing')) return
  // Settings > Graphics > Screen Shake (0-200%).
  px *= shakeScale()
  if (px < 0.3) return
  const view = surv.bm.renderer.domElement
  view.style.setProperty('--boom', `${px.toFixed(1)}px`)
  view.classList.remove('boom-shake')
  void view.offsetWidth
  view.classList.add('boom-shake')
}

export function reload(surv) {
  if (!surv.active || surv.dead || surv.ring || surv._reloadLeft > 0 || surv.mag >= surv.magSize() || surv.reserve <= 0) return
  surv._reloadLeft = surv._reloadTime()
  try { audioEngine.playReload({ magSize: surv.magSize(), reloadTime: surv._reloadLeft }) } catch { /* no audio */ }
  surv._renderHud()
}
