// Play: getting hurt, dying, the end of a run and coming back.
// Split out of BuildSurvival.js (2026-12-18, pure move); `surv` is the BuildSurvival.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { BEST_KEY, BuildSurvival, DEATH_JOKE_BITE_MS } from './BuildSurvival.js'
import { padRumble, phoneBuzz } from './ControlSettings.js'
import { deathJoke } from './DeathJokes.js'
import { deathCauseOf, deathTipText } from './DeathTips.js'
import { bleed } from './GraphicsSettings.js'
import { showHitDirection } from './HitDirection.js'
import { myDeathEffect, playDeathEffect } from './JumpDeathEffects.js'
import { isEarthWorld } from './OpenWorld.js'
import { lawOn } from './ServerLaws.js'
import { zoneAt } from './Zones.js'
import { ROOMS as ESC_ROOMS } from './EscapeRooms.js'
import { runTime } from './Speedrun.js'
import { journal } from './TravelJournal.js'
import { zombieName } from './ZombieNames.js'
import { t } from './i18n.js'

// from: the attacker's {x, z}, for the hit-direction mark (HitDirection.js).
// cause: what it was, for the You Died card's tip (DeathTips.js) - a
// zombie passed as `from` needs none.
export function _hurtPlayer(surv, amount, from, cause) {
  // Spectating: flying about, nothing can hurt you. Nor on board the
  // escape helicopter (_updateExtraction). In the camp Hammock you can
  // be hit (it tumbles you out, CampHammock.js).
  if (surv.dead || surv.spectating || surv.choosing || (surv._ride && !surv._ride.hammock)) return
  // Down, Not Out: knocked down, hits only run the clock (DownNotOut.js).
  if (surv.downed?.hit()) return
  // The Training Ground is totally safe (TrainingGround.js).
  if (surv.training) return
  // Inside the story's Fog Shield (GemPowers.js).
  if (surv.goldFog?.shields(surv.bodyPos())) return
  // Knocked down in Couch Co-op: waiting for Player 2 (CouchCoop.js).
  if (surv.couch?.p1Down) return
  // ...or with friends online (GoldFogNet.js, TakeBackNet.js).
  if (surv.netDown) return
  // The owner dropping in (OwnerDropIn.js) can't be hurt.
  if (surv.ownerMode) return
  // The owner's God Hand has me (or threw me), or the server's law is
  // that nobody gets hurt (GodHand.js, ServerLaws.js).
  if (surv.godHeld || surv.godFling || lawOn(surv, 'safe')) return
  // In a Pack Leader's battle (PackLeaderWorld.js).
  if (surv.leaders?.battling) return
  // Protected by an Infection Cleanser; less behind sandbags (BuildSpecials.js).
  if (surv.bm.specials.shielded()) return
  // A Shield power-up from a zombie's drop (ZombieLoot.js).
  if (surv.zloot?.shielded()) return
  amount *= surv.bm.specials.hurtMult()
  // A Tank's tough skin and Ground Stomp guard (CoopClasses.js).
  amount *= surv.coop?.hurtMult() ?? 1
  // Car Garage armor while driving the go-kart (CarGarage.js).
  amount *= surv.kart?.hurtMult() ?? 1
  // A cursed Glass gun in my hand (CursedGuns.js).
  amount *= surv.curse?.hurtMult() ?? 1
  // Lost this story mission before (StoryMercy.js).
  amount *= surv.goldFog?.mercy.hurt ?? 1
  // Worn armor (the inventory's armor slots) takes its share first.
  amount *= 1 - (surv.inv?.damageCut() || 0)
  const p = surv.bm.tryMode.pos
  // Nothing reaches you inside the camp (except in a siege), or in a safe
  // zone the owner painted (Zones.js).
  if (surv._campSafe(p.x, p.z) || zoneAt(surv, 'safe', p.x, p.z)) return
  // A new player's short safe moment after a zombie's bite (_biteSafeS).
  const bite = !cause && surv.zombies.includes(from)
  if (bite && performance.now() < (surv._biteSafeUntil || 0)) return
  // Skill tree: Untouchable's moment after a hit, Shrug It Off's free bite.
  if (surv.skills?.blocksHit()) return
  // A Shield Plate in the spin ring soaks up the hit (SpinRing.absorb).
  if (surv.ring) {
    amount = surv.ring.absorb(amount)
    if (amount <= 0) return
  }
  surv.streak = 0
  surv._hurtAt = performance.now()
  if (bite) surv._biteSafeUntil = surv._hurtAt + surv._biteSafeS() * 1000
  const what = cause || deathCauseOf(from)
  if (what) surv._lastHurt = { cause: what, at: surv._hurtAt }
  // Armor (from the camp's Trader) takes the hit first.
  const soaked = Math.min(surv.armor || 0, amount)
  surv.armor = (surv.armor || 0) - soaked
  surv.health = Math.max(0, surv.health - (amount - soaked))
  surv.pace?.onHurt(amount - soaked)
  // A hard hit can start you bleeding (BloodTrail.js).
  if (surv.health > 0 && !surv._calmStart('bleed')) surv.trail?.onHurt(amount - soaked)
  audioEngine.playPlayerHurt?.()
  // Settings > Graphics > Blood: red drops just in front of you.
  if (amount - soaked > 0) {
    const dir = surv.bm.camera.getWorldDirection(new THREE.Vector3())
    bleed(surv._fx, surv, 'red', p.x + dir.x * 0.7, p.y + 1.25, p.z + dir.z * 0.7, 0.8)
  }
  // Settings > Controls > Controller Vibration: harder hits shake more.
  padRumble(surv.bm, Math.min(1, 0.35 + (amount - soaked) / 40), 180)
  phoneBuzz(surv.bm.game, 'hurt')
  showHitDirection(surv, from)
  const flash = document.getElementById('build-play-hurt')
  if (flash) {
    flash.classList.remove('show')
    void flash.offsetWidth
    flash.classList.add('show')
  }
  // Skill tree: Not Today, once a game.
  if (surv.health <= 0) surv.skills?.cheatDeath()
  // The story's gold chest plate (GoldArmor.js).
  if (surv.health <= 0) surv.goldFog?.saves()
  if (surv.health > 0) surv.skills?.onHurt()
  // You Are the Horde: on in another zombie of yours (HordeMode.js).
  if (surv.health <= 0 && surv.horde?.jump()) return
  // Couch Co-op: knocked down for Player 2 to revive, not the end.
  if (surv.health <= 0 && surv.couch?.p1Fall()) {
    surv._renderHud()
    return
  }
  // With friends online: knocked down till one of them picks you up.
  if (surv.health <= 0 && (surv.goldFog?.online?.fall() || surv.takeBack?.net?.fall())) return
  // Down, Not Out: once a wave, a deadly hit knocks you down instead.
  if (surv.health <= 0 && !surv.horde && surv.downed?.fall()) return
  surv._renderHud()
  if (surv.health <= 0) surv._die()
}

// Counts the run once (stats, quests, Legacy Points) - on death, on a
// win, or when you leave mid-run. Returns what Game.js gave for it.
export function _endRun(surv, won) {
  if (surv._ended || !surv.active) return null
  surv._ended = true
  // Counted now, so there's nothing left to carry on.
  if (surv.fromMenu && !surv.net) BuildSurvival.clearSavedRun()
  // After a respawn on a server only this life's waves count.
  const waves = Math.max(0, (won ? surv.wave : surv.wave - 1) - (surv._lifeStartWave || 0))
  const data = {
    waves,
    kills: surv.kills,
    bestStreak: surv.bestStreak,
    headshots: surv.stats.headshots,
    chests: surv.stats.chests,
    meleeKills: surv.stats.meleeKills,
    upgrades: Object.values(surv.upgrades || {}).reduce((sum, n) => sum + n, 0),
    bosses: surv.bosses,
    skeletonKills: surv.stats.skeletonKills || 0,
    assists: surv.stats.assists || 0,
    won,
    died: surv.dead,
    mode: surv.cfg.mode,
    difficulty: surv.cfg.difficulty || 'normal',
    seconds: (performance.now() - surv._startedAt) / 1000,
    coins: surv._coinsEarned,
    // Gems from zombie drops (ZombieLoot.js) - paid once, then reset.
    gems: surv.zloot?.gems || 0,
    bonusXp: surv._bonusXp || 0,
    rewardMult: surv.rewardMult ?? 1,
  }
  const got = surv._report('end', data)
  if (surv.zloot) surv.zloot.gems = 0
  // The homepage's game recap card (SessionRecap.js).
  if (surv.fromMenu) surv.bm.game?.sessionRecap?.add(data, got)
  return got
}

export function _win(surv) {
  surv._won = true
  surv._die(true)
}

export function _die(surv, won = false) {
  if (!won && surv.horde?.jump()) return
  surv.drone?.land('quiet')
  surv.kart?.leave()
  surv.vehicles?.leave(true)
  // A Bed you slept in brings you back once (BuildSpecials.js).
  if (!won && surv.bm.specials.tryRevive(surv)) return
  surv.dead = true
  // One life less in a lobby with lives (LivesRule.js).
  if (!won) surv.lives?.onDie()
  surv.ankle?.clear()
  // My death effect where I fall (JumpDeathEffects.js).
  if (!won) {
    const at = surv.bm.tryMode.pos
    if (at) playDeathEffect(surv, myDeathEffect(surv.bm.game), at.x, at.y, at.z)
    // Death Heatmap (PlayStats.js): where on the city map, anonymous.
    if (at && surv.fromMenu && surv.bm.activeSlot === 'map3') surv.bm.game?._playStats?.countDeath?.(at.x, at.z)
    // Quit Funnel: a new player's first death.
    if (surv.fromMenu) surv.bm.game?._playStats?.funnelStep?.('death')
  }
  // World Map: a skull on the map's travel journal (TravelJournal.js).
  if (!won && surv.bm.world?.active && isEarthWorld()) {
    const at = surv.bodyPos()
    journal.died(at.x, at.z)
  }
  surv.onboard?.onDeath()
  surv.zloot?.onDeath()
  surv.combo?.clear()
  surv.guard?.hide()
  surv.curse?.clear()
  const career = surv.bm.game?.careerStats
  const careerBefore = career ? { ...career } : null
  // What this game hands over to keep (first-5-minutes batch): its coins
  // and the gems picked up from zombie drops (ZombieLoot.js).
  const keptCoins = surv._coinsEarned || 0
  const keptGems = surv.zloot?.gems || 0
  const reward = surv._endRun(won)
  // A camp raid is over either way: the friend hears how it went.
  surv.raid?.ended(won)
  surv.titan?.onDeath()
  surv.bandits?.onDeath()
  surv.takeBack?.onDeath()
  const waves = won ? surv.wave : Math.max(0, surv.wave - 1)
  let best
  try {
    const all = JSON.parse(localStorage.getItem(BEST_KEY) || '{}')
    const slot = String(surv.bm.activeSlot)
    best = Math.max(all[slot] || 0, waves)
    all[slot] = best
    localStorage.setItem(BEST_KEY, JSON.stringify(all))
  } catch {
    best = waves
  }
  const set = (id, text) => {
    const el = document.getElementById(id)
    if (el) el.textContent = text
  }
  const extracted = won && surv.cfg.mode === 'zombieExtraction'
  const zoned = won && surv.cfg.mode === 'shrinkingZone'
  // Tower Defense: held every wave, or the base fell.
  const td = surv.td ? (won ? 'tdWin' : 'tdLost') : surv.escape ? (won ? 'escapeWin' : 'escapeLost') : won && surv.speedrun?.result ? 'speedrunWin' : surv.training && won ? (surv.training.firstFinish ? 'trainingWin' : 'trainingAgain') : ''
  surv._showSpeedrunResult()
  set('build-play-over-title', t(extracted ? 'extractionWinTitle' : zoned ? 'zoneWinTitle' : td && td !== 'escapeLost' ? `${td}Title` : won ? 'buildPlayOverWinTitle' : 'buildPlayOverTitle', { t: runTime(surv.speedrun?.result?.ms || 0) }))
  // Training: the coins its steps paid, plus what skipped ones still hold.
  const trainLeft = surv.training && won && surv.training.coinsLeft > 0 ? ` ${t('trainingCoinsLeft', { n: surv.training.coinsLeft })}` : ''
  set('build-play-over-text', t(extracted ? 'extractionWinText' : zoned ? 'zoneWinText' : td ? `${td}Text` : won ? 'buildPlayOverWinText' : 'buildPlayOverText', { waves: td === 'tdLost' ? Math.max(1, surv.wave) : waves, kills: surv.kills, n: surv.escape ? Math.round(surv.coins || 0) : surv.training?.coinsEarned || 0, room: (surv.escape?.room || 0) + 1, max: ESC_ROOMS }) + trainLeft)
  // The Gold Fog story (GoldFog.js): the mission's own words.
  const fogEnd = surv.goldFog?.endText(won)
  if (fogEnd) {
    set('build-play-over-title', fogEnd.title)
    set('build-play-over-text', fogEnd.text)
  }
  // Take Back the City: your streets stay yours (TakeBack.js).
  const cityEnd = surv.takeBack?.endText()
  if (cityEnd) {
    set('build-play-over-title', cityEnd.title)
    set('build-play-over-text', cityEnd.text)
  }
  // You Are the Horde: how big it got (HordeMode.js).
  const hordeEnd = surv.horde?.endText(won)
  if (hordeEnd) {
    set('build-play-over-title', hordeEnd.title)
    set('build-play-over-text', hordeEnd.text)
  }
  const raidEnd = surv.raid?.endText(won)
  if (raidEnd) {
    set('build-play-over-title', raidEnd.title)
    set('build-play-over-text', raidEnd.text)
  }
  // Couch Co-op's equal Player 2 (a guest): their game, shown not saved.
  const p2Line = document.getElementById('build-play-over-p2')
  if (p2Line) {
    p2Line.hidden = !surv.couch?.gear
    p2Line.textContent = surv.couch?.gear?.resultsLine() || ''
  }
  // Training has no waves: "Most waves on this map: 0" only confused (2026-11-27).
  // ...nor in a camp raid (CampRaid.js).
  const kept = reward && surv.fromMenu && !surv.training && !surv.raid && (keptCoins > 0 || keptGems > 0) ? t(keptGems > 0 ? 'zlootKeptGems' : 'zlootKept', { n: keptCoins, g: keptGems }) : ''
  set('build-play-over-best', [kept, surv.training || surv.raid || surv.goldFog || surv.takeBack || surv.horde || surv.escape ? '' : t('buildPlayOverBest', { n: best }), reward?.legacy ? t('buildPlayOverLegacy', { n: reward.legacy }) : '', reward?.xp ? t('buildPlayOverXp', { n: reward.xp }) : ''].filter(Boolean).join(' · '))
  // Dying: the run goes on from a fresh spawn or you leave, so say that
  // A silly line about who got you (DeathJokes.js) - a zombie that bit
  // you in the last few seconds, or a "nobody did it" one.
  const bitBy = surv._lastBiter && performance.now() - surv._lastBiter.at < DEATH_JOKE_BITE_MS ? surv._lastBiter : null
  const biter = bitBy ? zombieName(bitBy.nameIdx) : null
  // ...and whether it's now your Nemesis (NemesisZombie.js).
  // A camp raid that ran out of time isn't a death: no joke, no grudge.
  const timeUp = !won && surv.raid && surv.raid.left <= 0
  const grudge = won || timeUp ? '' : surv.nemesis?.onDeath(bitBy) || ''
  // A new player's first few games (under 5 finished) skip the silly
  // joke (a shorter card); a new Nemesis is still named.
  const newbie = surv.fromMenu && (Number(career?.totalRuns) || 0) < 5
  const joke = won || timeUp || surv.horde ? '' : [newbie ? '' : deathJoke(biter), grudge].filter(Boolean).join(' ')
  set('build-play-over-joke', joke)
  surv._lastBiter = null
  // What got you + how to beat it (DeathTips.js).
  set('build-play-over-tip', won || timeUp ? '' : deathTipText(surv._lastHurt))
  surv._lastHurt = null
  set('build-play-again-btn', t(surv.raid ? 'campRaidAgainBtn' : surv.goldFog ? surv.goldFog.againKey(won) : surv.training && won ? 'trainingPlayReal' : won || surv.td?.over || surv.horde ? 'buildPlayAgainBtn' : 'buildPlayRespawnBtn'))
  set('build-play-back-btn', t(!surv.fromMenu ? 'buildPlayBackBtn' : won ? 'buildPlayBackMenuBtn' : 'buildPlayLeaveBtn'))
  surv.lives?.card()
  surv._showUnlock(surv.fromMenu && careerBefore ? careerBefore : null, career, won)
  const show = () => {
    if (!surv.active || !surv.dead) return
    surv._overEl.style.display = 'flex'
    // Nothing still said behind the card ("Mission 10 complete!").
    surv._msgQueue = []
    surv._msgLeft = 0
    const msg = document.getElementById('build-play-msg')
    if (msg) msg.style.opacity = '0'
    if (document.pointerLockElement) document.exitPointerLock()
    surv._showXpBar(reward)
  }
  surv._showOver = show
  // On a server with friends still up: a ghost first (Ghosts.js) - the
  // card shows later if nobody comes to revive you.
  if (!won && surv.ghosts?.start()) return
  // Alone, a slow look back at how it happened first (DeathReplay.js).
  // (Its people and horde aren't in the replay's film: straight to the card.)
  if (won || surv.net || surv.horde || !surv.replay?.start(show, joke)) show()
}

// On a server, Play Again after dying: up again at the start, same game.
export function _respawn(surv) {
  const start = surv._findBlocks('playerstart')[0] || surv._defaultStart()
  if (start) {
    const [x, y, z] = start
    surv.bm.tryMode.pos.set(x + 0.5, y, z + 0.5)
    surv.bm.tryMode.vel.set(0, 0, 0)
  }
  journal.jumped()
  // Escape Rooms: back in the room you were in.
  surv.escape?.placePlayer()
  surv.replay?.clear()
  surv.dead = false
  // A new life: the run already counted at death starts over from here.
  surv._ended = false
  surv._lifeStartWave = Math.max(0, surv.wave - 1)
  surv._startedAt = performance.now()
  surv.kills = 0
  surv.stats = { kills: 0, chests: 0, headshots: 0, meleeKills: 0, skeletonKills: 0, assists: 0 }
  surv.bestStreak = 0
  surv.bosses = 0
  surv._coinsEarned = 0
  surv.health = surv.maxHealth
  surv.mag = surv.magSize()
  surv.reserve = surv._startReserve()
  surv._reloadLeft = 0
  surv.streak = 0
  surv._overEl.style.display = 'none'
  surv._renderHud()
}
