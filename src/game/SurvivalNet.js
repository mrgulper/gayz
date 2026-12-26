// Survival online sync (moved out of BuildSurvival.js, 2026-12-01): zombie
// snapshots, remote hits and edits, host changes.
// Functions take the BuildSurvival object (surv) first; BuildSurvival keeps one-line stand-ins.
import { bossLook, bossSnap, wearBoss } from './BossMoves.js'
import { cleanBossSnap } from './BossPlans.js'
import { adoptCar } from './GodHand.js'
import { COIN_PER_WAVE } from './BuildCamp.js'
import { WAVE_BREAK, ZOMBIE_HEIGHT, kindOf } from './BuildSurvival.js'
import { poseZombieLimbs } from './FunnyZombies.js'
import { cleanKillEffect } from './KillEffects.js'
import { poseCrawl } from './LegShots.js'
import { ahead, setTarget } from './NetSmooth.js'
import { customLook, fromCode } from './ZombieMaker.js'
import { t } from './i18n.js'
import { AS_MAP } from './CityOps.js'

// What the host sends: every zombie, keyed "z<id>".
export function zombieSnapshot(surv) {
  const out = {}
  // (The owner's monster and bosses first: the server keeps only so many.)
  const list = surv.zombies.some((z) => z.monTok || z.mon || z.made) ? [...surv.zombies].sort((a, b) => (b.monTok || b.mon || b.made ? 1 : 0) - (a.monTok || a.mon || a.made ? 1 : 0)) : surv.zombies
  for (const z of list) {
    out[`z${z.id}`] = { x: +z.x.toFixed(2), y: +z.y.toFixed(2), z: +z.z.toFixed(2), r: +z.group.rotation.y.toFixed(2), hp: Math.round(z.health), max: Math.round(z.maxHealth || z.health), boss: !!z.boss, ...(z.kind ? { k: z.kind } : {}), ...(z.custom ? { cz: z.custom.code, cn: z.custom.design.name } : {}), rt: z.tier || 'common', nm: z.nameIdx ?? 0, ...(z.shine ? { sh: z.shine } : {}), ...(z.hidden ? { hd: 1 } : {}), ...(z.yell > 0 ? { ys: 1 } : {}), ...(z.spitWind > 0 ? { sp: +z.spitWind.toFixed(2) } : {}), ...(z.under ? { bu: 1 } : {}), ...(z.armorBits !== undefined && z.armorBits !== 15 ? { ar: z.armorBits } : {}), ...(z.mutant ? { mu: 1 } : {}), ...(z.monTok ? { mn: z.monTok } : {}), ...bossSnap(z), ...(z.shrunk > 0 ? { sk: 1 } : {}), ...(z.kfx ? { fx: z.kfx } : {}), ...(z.crawl ? { cr: 1 } : {}), ...(z.trainOff > 0 && surv.train?.riders?.includes(z) ? { to: +z.trainOff.toFixed(2), ts: +(z.trainSide || 0).toFixed(2) } : {}) }
  }
  return out
}

// Not the host: the host's zombies (made, moved, removed) and wave.
export function _applyZombieSnapshot(surv, zs, wave) {
  const seen = new Set()
  for (const [key, d] of Object.entries(zs)) {
    const id = Number(key.slice(1))
    if (!Number.isFinite(id)) continue
    seen.add(id)
    let z = surv.zombies.find((o) => o.id === id)
    if (!z) {
      // A homemade one from the host's Zombie Maker: its code and name.
      const made = d.cz ? fromCode(d.cz, d.cn) : null
      const boss = cleanBossSnap(d.bo)
      z = surv._makeZombie(id, d.x, d.y, d.z, d.hp, d.boss, kindOf(d.k) ? d.k : null, boss ? bossLook(boss) : { tier: d.rt, name: d.nm, shine: d.sh, custom: made ? customLook(made) : null })
      if (boss) {
        wearBoss(surv, z, boss)
        surv.madeBosses.hello(z)
      }
      if (z.shine) surv._announceShine(z)
      z.group.position.set(d.x * surv.B, d.y * surv.B, d.z * surv.B)
    }
    setTarget(z, d.x, d.y, d.z)
    z.tr = d.r
    if (d.hp < z.health) {
      z.flash = 0.12
      // Spectating, everyone's hits show (my own show where I fire).
      if (surv.spectating) surv.damageNumbers?.atZombie(z, z.health - d.hp, '', ZOMBIE_HEIGHT)
    }
    z.health = d.hp
    z.maxHealth = d.max
    if (d.bo && z.made) wearBoss(surv, z, d.bo)
    // The one the owner asked for (BeMonster.js).
    z.monTok = d.mn || 0
    // A hiding lurker, a screaming screamer (ZombieTricks.js).
    z.hidden = !!d.hd
    z.yell = d.ys ? 1 : 0
    // A spitter rearing back to spit.
    z.spitWind = Number.isFinite(d.sp) ? d.sp : 0
    // A burrower under the ground (just its dirt bump shows).
    z.under = !!d.bu
    // An armored zombie's pieces left (ArmoredZombies.js; none sent = all on).
    z.armorBits = Number.isInteger(d.ar) ? d.ar : undefined
    // A meteor's mutant (WorldEvents.js): just its size here.
    if (d.mu) surv.events?.mutate(z, true)
    // Tiny from someone's Shrink Ray (ShrinkRay.js).
    surv.shrinkRay?.fromSnapshot(z, !!d.sk)
    z.kfx = cleanKillEffect(d.fx)
    // Shot in the legs, now crawling (LegShots.js).
    if (d.cr && !z.crawl) surv.legs?.cripple(z)
    // Riding the host's Zombie Train: where on it (ZombieTrain.placeRider).
    z.trainOff = Number(d.to) > 0 ? d.to : undefined
    z.trainSide = Number(d.ts) || 0
  }
  for (const z of [...surv.zombies]) {
    if (seen.has(z.id)) continue
    surv._killEffect(z)
    surv._spawnCorpse(z, null)
    surv._removeZombie(z)
    surv.zombies = surv.zombies.filter((o) => o !== z)
  }
  if (wave !== surv.wave) {
    // The waves I've lived through pay like my own.
    const cleared = wave > surv.wave && surv.wave > 0
    if (cleared) {
      surv._earn(COIN_PER_WAVE, 'waves')
      surv.skills?.onWaveCleared(COIN_PER_WAVE)
      surv._message(surv._trapSupplies())
    }
    if (wave > 0) surv._startWave(wave)
    // A guest's perk cards come with the next wave (RunPerks.js).
    if (cleared) surv.perks?.offerCards()
    surv._toSpawn = 0
  }
  surv._renderHud()
}

// Not the host: slide the host's zombies to where they are, walking.
export function _updateMirroredZombies(surv, dt) {
  const k = 1 - Math.exp(-12 * dt)
  const B = surv.B
  for (const z of surv.zombies) {
    if (z.tx === undefined) continue
    // Between syncs it keeps going the way it was (NetSmooth.js).
    ahead(z, dt)
    const ox = z.x
    const oz = z.z
    // A rider on the host's train: on my copy of it, where it stands on theirs.
    if (!surv.train?.placeRider?.(z)) {
      z.x += (z.tx - z.x) * k
      z.y += (z.ty - z.y) * k
      z.z += (z.tz - z.z) * k
      z.group.position.set(z.x * B, z.y * B, z.z * B)
    }
    let dr = (z.tr || 0) - z.group.rotation.y
    dr = Math.atan2(Math.sin(dr), Math.cos(dr))
    z.group.rotation.y += dr * k
    const moveLen = dt > 0 ? Math.hypot(z.x - ox, z.z - oz) / dt : 0
    if (z.skel) {
      z.skel.update(dt)
      if (z.rise > 0) {
        z.rise -= dt
        if (z.rise <= 0) z.skel.play('walk')
      } else surv._skeletonGait(z, dt, moveLen)
    }
    surv.tricks?.look(z, dt)
    z.monster?.update(dt, moveLen)
    z.walk += dt * moveLen * 3.2
    const swing = Math.sin(z.walk) * Math.min(1, moveLen / 2) * 0.7
    if (z.body) {
      const bob = poseZombieLimbs(z.body.limbPivots, swing, z.shine === 'disco', performance.now() / 1000, z.id)
      z.body.position.y = z.bodyY + (z.crawl ? 0 : bob) * z.body.scale.y
      if (z.crawl) poseCrawl(z, swing)
    }
    if (z.flash > 0) z.flash -= dt
    const red = z.flash > 0 ? 0.6 : 0
    if (z.skel && z.lastRed !== red) {
      for (const m of z.skel.materials) m.emissive?.setRGB(red, 0, 0)
    }
    if (z.monster && z.lastRed !== red) {
      for (const m of z.monster.materials) m.emissive?.setRGB(red, 0, 0)
    }
    z.lastRed = red
  }
}

// The host: other players' hits on my zombies (and animals).
export function _applyRemoteHits(surv, hits) {
  for (const h of hits) {
    // Another player's Catch Trap (PlayCatch.js).
    if (h.catch) {
      surv.catcher?.hostCatch(h)
      continue
    }
    if (String(h.id)[0] === 'a') {
      surv.animals?.remoteHit(h)
      continue
    }
    // A guest's shot at the dragon, and Escape Rooms' messages.
    if (h.id === 'x1') {
      surv.dragon?.remoteHit(h)
      continue
    }
    // ...and at the Titan (TitanBoss.js).
    if (h.id === 'x2') {
      surv.titan?.remoteHit(h)
      continue
    }
    // ...and at the Zombie Blimp (ZombieBlimp.js).
    if (h.id === 'x5') {
      surv.blimp?.remoteHit(h)
      continue
    }
    // ...a guest the UFO took (Ufo.js, x6_<x>_<z>): their ship's aliens.
    if (String(h.id).startsWith('x6_')) {
      surv.ufo?.remoteTaken(h)
      continue
    }
    // ...and at a bandit (Bandits.js, x4_<which>).
    if (String(h.id).startsWith('x4_')) {
      surv.bandits?.remoteHit(h)
      continue
    }
    if (String(h.id)[0] === 'e') {
      surv.escape?.remoteHit(h)
      continue
    }
    // A stun shot in Infection mode (and the party modes' s + who).
    if (String(h.id)[0] === 's') {
      surv.infection?.remoteHit(h)
      surv.zboss?.remoteHit(h)
      surv.party?.remoteHit(h)
      continue
    }
    // In a party mode everything else but a zombie shot (z + id) is the
    // mode's own: Paint Wars' splats, stars, Draw & Guess picks and
    // guesses, putts, bananas, dishes, throws... (PartyModes.js). Only
    // [pvqudnh] used to get through, so most modes' guest moves were lost
    // (2026-12-03, found by the two-page tests).
    if (surv.party && String(h.id)[0] !== 'z') {
      surv.party.remoteHit(h)
      continue
    }
    if (/^[pvqudnh]/.test(String(h.id))) {
      surv.party?.remoteHit(h)
      continue
    }
    const id = Number(String(h.id).slice(1))
    const z = surv.zombies.find((o) => o.id === id)
    // A guest's Lasso (PlayLasso.remote): roped, yanked or let go.
    if (z && h.lasso) {
      surv.lasso?.remote(z, h)
      continue
    }
    // A ghost's boo (Ghosts.js): slowed, no damage.
    if (z && h.boo) {
      surv.ghosts?.scare(z)
      continue
    }
    // A guest's Shrink Ray zap (ShrinkRay.js): tiny, no damage.
    if (z && h.shrink) {
      surv.shrinkRay?.shrink(z)
      continue
    }
    // A guest's Flashbang (Flashbang.js): stunned, no damage.
    if (z && h.stun) {
      surv.flash?.stun(z)
      continue
    }
    // A guest's snowball (Snowballs.js) freezes it as well.
    if (z && h.freeze) surv.snowballs?.freeze(z)
    if (z) {
      surv.damageZombie(z, Number(h.dmg) || 0, null, h.by)
      // A guest's shove (DodgeShove.js).
      if (h.shove) surv.dodge?.remote(z, h.by)
      // A guest's shot wore an armored zombie's armor down (ArmoredZombies.js).
      if (h.ab || h.hd) surv.tricks?.armor.chip(z, Number(h.ab) || 0, !!h.hd)
      // A guest's leg shot (LegShots.js).
      if (h.leg) surv.legs?.hit(z, Number(h.dmg) || 0)
      // A guest's fire bullet (FireRounds.js).
      if (h.fire && surv.zombies.includes(z)) surv.fireRounds?.ignite(z)
    }
  }
}

// I just became (or stopped being) the host.
export function _onHostChange(surv, isHost) {
  adoptCar(surv, isHost)
  if (isHost) {
    // The sky and animals are mine to run now.
    surv.bm.sky?.follow?.(null)
    surv.animals?.takeOver()
    // Carry on with the zombies as they are now.
    surv._zid = Math.max(surv._zid || 0, ...surv.zombies.map((z) => z.id))
    for (const z of surv.zombies) {
      if (z.tx !== undefined) {
        z.x = z.tx
        z.y = z.ty
        z.z = z.tz
      }
      z.vx = 0
      z.vz = 0
      z.vy = 0
    }
    surv._toSpawn = 0
    surv._mix = null
    surv._breakTimer = surv.zombies.length ? 0 : WAVE_BREAK
    if (!surv.goldFog && !surv.takeBack) surv._message(t('serverYouHost'))
    surv.goldFog?.online?.takeOver()
    surv.takeBack?.net?.takeOver()
  }
}

// The server closed or can't be reached: carry on alone.
export function _onServerLost(surv, text) {
  surv.net = null
  surv.bm.sky?.follow?.(null)
  surv.animals?.takeOver()
  surv._message(text, 4)
  for (const z of [...surv.zombies]) surv._removeZombie(z)
  surv.zombies = []
  surv._toSpawn = 0
  surv._mix = null
  surv.wavePlan = null
  surv._breakTimer = WAVE_BREAK
  // The story goes on alone from the part it's on (GoldFogNet.js).
  surv.goldFog?.online?.takeOver()
  surv.takeBack?.net?.takeOver()
}

// A block placed (b: its id) or broken (b: '') - shared on a server.
export function _recordEdit(surv, x, y, z, b) {
  if (!surv.active || !surv._edits) return
  surv._edits.set(surv.bm._key(x, y, z), b || '')
  surv.training?.onEdit(x, y, z, b || '')
  const net = surv.net && !surv.net.closed ? surv.net : surv.lobby && !surv.lobby.closed ? surv.lobby : null
  net?.queueEdit(x, y, z, b || '')
}

// Blocks the other players placed and broke (everything so far, the
// first time).
export function _applyRemoteEdits(surv, list) {
  const bm = surv.bm
  const tm = bm.tryMode
  const regrow = new Set()
  bm._suppressUndoRecording = true
  try {
    for (const e of list) {
      const x = Math.round(e.x)
      const y = Math.round(e.y)
      const z = Math.round(e.z)
      const key = bm._key(x, y, z)
      const here = bm.getBlockAt(x, y, z)
      if (e.b === AS_MAP) asMap(surv, x, y, z, key, regrow)
      else if (e.b) {
        if (here === e.b || !bm.knowsBlock(e.b)) continue
        if (here) tm.breakQuietly(x, y, z)
        bm.placeBlock(x, y, z, e.b, false)
        // It goes again when the game ends, like my own.
        surv._placed.set(key, e.b)
      } else if (here) {
        if (surv._placed.delete(key)) bm.removeBlock(x, y, z)
        // (A door goes from its bottom half, so it can come back whole.)
        else tm.breakQuietly(x, bm.shapeOf(here) === 'doortop' ? y - 1 : y, z)
        surv._fires?.delete(key)
      } else if (bm.world?.active) {
        // Land that hasn't grown here yet: it never grows that cell.
        bm.world.touched(x, y, z, key, true)
        bm.world.removed.add(key)
      }
    }
  } finally {
    bm._suppressUndoRecording = false
  }
  for (const key of regrow) {
    const col = bm.world.columns.get(key)
    if (col) bm.world._unload(key, col)
  }
}

// A cell back to how the map has it (the owner's Undo and Rewind, CityOps.js).
function asMap(surv, x, y, z, key, regrow) {
  const bm = surv.bm
  const tm = bm.tryMode
  const world = bm.world?.active ? bm.world : null
  if (surv._placed.delete(key)) bm.removeBlock(x, y, z)
  const was = tm._broken.get(key)
  const under = tm._broken.get(bm._key(x, y - 1, z))
  if (!was && bm.shapeOf(under?.type) === 'door') return asMap(surv, x, y - 1, z, bm._key(x, y - 1, z), regrow)
  if (was) {
    if (bm.getBlockAt(x, y, z)) return
    bm.placeBlock(x, y, z, was.type, false, was.state)
    tm._broken.delete(key)
    if (was.terrain && world) {
      world.removed.delete(key)
      world.terrainKeys.add(key)
    }
  } else if (world?.removed.delete(key)) {
    // Land that never grew that cell here: its column grows again.
    regrow.add(world._colKeyOfCell(x, z))
  }
}
