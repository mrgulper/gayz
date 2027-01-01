// Deathmatch (2026-11-16, Gaymi: "it should be smooth and simple like
// kirka.io"). Free for all: everyone against everyone in one arena, for
// ROUND_S.deathmatch seconds; the most kills when the clock runs out wins.
// Plugs into PartyMode (PartyModes.js) as its `ext`.
//
// Gaymi's picks: up to TOTAL players a round - bots fill the empty spots,
// and every real player who joins takes a bot's place (straight away, not
// just between rounds); timer only; endless ammo (you still reload); swap
// guns any time from the pause menu (Escape > Switch Weapon).
//
// The arena is a named map (DeathmatchMaps.js - Small Town first, 121 x 121
// blocks) of real blocks high in the sky (DM_Y), empty void all round
// (walk off the edge and you fall: a death, nobody's kill - _fell).
// Built on every screen (BuildSurvival `_placed`, gone when the game ends).
// Bots find their way round the buildings on a grid of the ground (_nav).
//
// Bots carry a real gun (2026-11-16, Gaymi: "you dont see bots hold gun
// for shooting you"): each gets one from BOT_GUNS, holds it like a player
// does (HeldWeapon.js), turns to face whoever they shoot, flashes at the
// muzzle and makes that gun's sound; their damage and range go by it.
//
// Everyone has DM_HP health of their own (your real health and gear aren't
// touched; the health bar shows this one - BuildSurvival._renderHud
// asks myHp()). A hit takes the gun's damage times DMG_SHARE (headshots
// HEAD_MULT more). Down to 0: the shooter gets a kill, you get a death and
// respawn at once at the spawn point furthest from everyone, safe for
// SPAWN_SAFE seconds. The host keeps everyone's health; a guest's hit
// travels like Duel Arena's (`d` + who). Kill feed top right; the board
// with everyone's kills and deaths shows when the round ends.
//
// Kirka style (2026-11-16, Gaymi: "make it more kirka style but dont
// change the movement"): no wait in the camp first - you start in the
// arena (waitS = 0, PartyModes.js). Dying shows a kill cam: the camera
// flies to whoever killed you and watches them, with their name and
// health, for RESPAWN_S seconds (no moving or shooting; your body waits
// under the floor, safe), then you respawn. Kill streaks get a big banner,
// a bar at the top shows the time left and your place, and a headshot or
// kill turns the hit marker gold / red (BuildSurvival._hitFeedback).
//
// Spawn shield (2026-11-28, Gaymi's pick: 2 seconds): after a respawn you
// glow in a see-through bubble (everyone sees it) and can't be hurt for
// SPAWN_SAFE seconds; shooting or swinging ends it early. The top bar says
// so on your own screen. Synced as `sp` (who's shielded).
//
// Round awards (2026-11-28, Gaymi's pick: just for fun, no prizes): the
// scoreboard at the end shows up to 3 award cards (_awards) - Hot Streak
// (most kills in a row), Heavy Hitter (most damage; Bonk Arena: Bonk
// Master, most bonks), Survivor (longest life), Payback (most kills on
// whoever killed you last), Butterfingers (most falls). The host keeps
// the counts (stats) and sends the cards as `aw` once the round is over.
//
// Batch 8 (2026-11-28, Gaymi's picks): power-up pickups
// (DeathmatchPowerUps.js), a map vote on the end screen
// (DeathmatchMapVote.js), the Final Kill Cam when a round ends
// (DeathmatchFinalCam.js), and lifetime Deathmatch numbers for Profile
// (careerStats dmKills / dmDeaths / dmWins / dmMatches, _career).
//
// Batch 9 (2026-11-28, Gaymi's picks): Infected, VIP and Snowball Fight
// (DeathmatchModesMore.js), and Sudden Death in every mode: a round that
// ends in a tie gets SD_S more seconds, and the next kill wins it
// (_timeUp, _kill). Still tied after that: a tie. Synced as `ot`.
//
// Batch 11 (2026-11-29, Gaymi's picks): crouch slide and Double Jump
// (DeathmatchMoves.js), the Double Jump and Invisibility power-ups
// (DeathmatchPowerUps.js), the Team Deathmatch ping (DeathmatchPing.js),
// and assists: whoever did at least ASSIST_MIN damage to someone this life
// without killing them gets an assist when they die (up to 2 a kill). Just
// for show - no points (Gaymi's pick): "Assist" on their screen, "+ name"
// in the kill feed, and an Assists column on the end board. The host
// keeps them (`_dmgOn`, `assists`), sent as `as` and `ka` (per feed line).
//
// Better fights (2026-12-24, Gaymi's picks): smarter bots
// (DeathmatchBotBrain.js); Jump (or a tap on the card) skips the kill cam
// after SKIP_AFTER seconds (_skipCam; a guest tells the host with `dback`);
// respawns out of the enemies' sight, not always at the far end of the map
// (_spawnFor); coins for kills, assists and finishing (DeathmatchPay.js).
// Meshes only, never a light.
import { claimKill } from './Bounties.js'
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { addWarPoints, botPts, PLAYER_PTS } from './ClanWar.js'
import { MOB_HEIGHT } from './PlayRules.js'
import { handicapOf } from './Handicaps.js'
import { gunOk } from './GunRules.js'
import { DM_MAPS, DEFAULT_DM_MAP, dmMapId, buildEdge } from './DeathmatchMaps.js'
import { thumbFor } from './PlayDamageNumbers.js'
import { faceIconURL } from './FaceIcons.js'
import { DeathmatchBlocks } from './DeathmatchBlocks.js'
import { makeDmRules, dmModeFor } from './DeathmatchModes.js'
import { DeathmatchStreaks } from './DeathmatchStreaks.js'
import { DeathmatchHook } from './DeathmatchHook.js'
import { DeathmatchWallRun } from './DeathmatchWallRun.js'
import { CUSTOM_MAP, customSlot, readCustomSlot, customFromSlot, customFromData, MAX_ARENA_CHARS } from './DeathmatchCustom.js'
import * as CloudSync from './CloudSync.js'
import { DeathmatchPowerUps } from './DeathmatchPowerUps.js'
import { DeathmatchMapVote } from './DeathmatchMapVote.js'
import { DeathmatchFinalCam, FINAL_S } from './DeathmatchFinalCam.js'
import { saveCareerStats } from './Game.js'
import { DeathmatchMoves } from './DeathmatchMoves.js'
import { DeathmatchPing } from './DeathmatchPing.js'
import { DeathmatchAnnouncer, dmRoundMin, dmKillTarget, NO_TARGET } from './DeathmatchRound.js'
import { DeathmatchRanked, RANKED_ROUND_MIN } from './DeathmatchRanked.js'
import { DeathmatchBotChat } from './DeathmatchBotChat.js'
import { DeathmatchNight } from './DeathmatchNight.js'
import { DeathmatchLoadout } from './DeathmatchLoadout.js'
import { DeathmatchMachines } from './DeathmatchMachines.js'
import { DeathmatchKarts } from './DeathmatchKarts.js'
import { DeathmatchBotBrain } from './DeathmatchBotBrain.js'
import { DeathmatchPay } from './DeathmatchPay.js'
import { heldAction } from './Keybinds.js'
import { isTouchDevice } from './BuildTouch.js'

export const DM_Y = 186
export const DM_HP = 100
export const DM_TOTAL = 8
export const DMG_SHARE = 0.65
export const DMG_MIN = 6
export const DMG_MAX = 100
export const HEAD_MULT = 1.5
export const SPAWN_SAFE = 2
export const RESPAWN_S = 5
export const SKIP_AFTER = 1 // seconds of kill cam before you can skip it
const FEED_PHONE = 3 // lines of the kill feed on a phone, at most
const SPAWN_FAR = 40 // blocks from every enemy that's far enough to respawn
const SPAWN_SEEN = 25 // how many blocks worse a spot an enemy can see is
export const SD_S = 30 // Sudden Death: seconds of overtime (guess)
export const ASSIST_MIN = 20 // damage that counts for an assist (guess)
const ASSIST_N = 2 // at most this many assists a kill
const CAM_FLY = 0.6 // seconds the kill cam takes to reach the killer
const CAM_BACK = 3.2 // blocks the kill cam stays from the killer
const PARK_DROP = 30 // blocks under the floor your body waits during it
const FEED_N = 5
const VOID_DROP = 10 // blocks under the floor that count as fallen into the void
const THROWN_TAG = 1000 // added to a guest's hit when it was thrown (Sticks & Stones)
const SAFE_COLOR = 0x7fe8ff
let SAFE_GEO = null
// The award cards, in the order they're picked (the first 3 someone won):
// [key, its swatch colour, smallest value that counts].
const AWARDS = [['streak', '#ff7a1a', 2], ['damage', '#e8443a', 1], ['bonk', '#ffd23f', 1], ['survivor', '#3ad46a', 5], ['payback', '#b35bff', 1], ['falls', '#7fe8ff', 1]]
const AWARD_KEYS = { streak: ['dmAwardStreak', 'dmAwardStreakV'], damage: ['dmAwardDamage', 'dmAwardDamageV'], bonk: ['dmAwardBonk', 'dmAwardBonkV'], survivor: ['dmAwardSurvivor', 'dmAwardSurvivorV'], payback: ['dmAwardPayback', 'dmAwardPaybackV'], falls: ['dmAwardFalls', 'dmAwardFallsV'] }
// A bot's gun: seconds between shots, damage a hit, how far it reaches,
// and its chance to hit (null: less the further away). Guesses, tuned to
// about what the one bot gun did before.
export const BOT_GUNS = {
  rifle: { every: [0.3, 0.6], dmg: [8, 13], range: 34, hit: null },
  pistol: { every: [0.45, 0.8], dmg: [10, 15], range: 26, hit: null },
  shotgun: { every: [0.8, 1.2], dmg: [18, 28], range: 12, hit: 0.55 },
  awp: { every: [1.4, 2], dmg: [35, 50], range: 60, hit: 0.4 },
  gpmg: { every: [0.25, 0.5], dmg: [7, 11], range: 34, hit: null },
  // Only for the Deathmatch modes that pick the gun (DeathmatchModes.js).
  voidripper: { every: [0.3, 0.55], dmg: [10, 15], range: 32, hit: null },
  flamethrower: { every: [0.2, 0.35], dmg: [10, 16], range: 7, hit: 0.7 },
  rocket: { every: [1.6, 2.2], dmg: [60, 90], range: 40, hit: 0.35 },
  tomahawk: { every: [0.7, 1], dmg: [45, 60], range: 2.6, hit: 0.7, melee: true },
  melee: { every: [0.5, 0.8], dmg: [30, 45], range: 2.4, hit: 0.75, melee: true },
  // Only from a Boomerang pickup (DeathmatchPowerUps), until it dies.
  boomerang: { every: [1, 1.4], dmg: [16, 24], range: 16, hit: 0.5 },
}
// The guns bots pick from in Classic.
const BOT_GUN_IDS = ['rifle', 'pistol', 'shotgun', 'awp', 'gpmg']
const NAV_EVERY = 0.4 // seconds between a bot's path checks
const NAV_REBUILD_MS = 1000 // the bots' map of the ground is redone at most this often after blocks break
const SLIP_EVERY = 3 // seconds between two chances to slip off an edge
const SLIP_CHANCE = 0.12
export const CAREFUL_SHARE = 0.5 // bots that never walk off an edge (the rest can fall)

// Bot difficulty (2026-11-28, Game Mode > Deathmatch, settings.dmBotSkill):
// a percent, Easy 50 / Normal 100 / Hard 150 or Custom 25-200. It scales a
// bot's chance to hit (capped at BOT_HIT_CAP) and how fast it fires (by its
// square root, so Hard isn't a machine gun). Damage stays the same. Guessed
// numbers. The host's pick runs everyone's bots.
export const BOT_SKILL_MIN = 25
export const BOT_SKILL_MAX = 200
const BOT_HIT_CAP = 0.9
export function dmBotSkill(v) {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.max(BOT_SKILL_MIN, Math.min(BOT_SKILL_MAX, n)) : 100
}

const rand = ([a, b]) => a + Math.random() * (b - a)

export class PartyDeathmatch {
  constructor(pm) {
    this.pm = pm
    this.s = pm.s
    // The map picked under Game Mode > Deathmatch (settings.dmMap) when
    // this screen runs the game; a guest gets the host's from the sync.
    this.mapId = pm.runs ? dmMapId(pm.s?.bm?.game?.settings?.dmMap) : DEFAULT_DM_MAP
    // Custom: a Map Editor save slot as the arena (DeathmatchCustom.js).
    // A slot that's empty or has nowhere to stand plays Small Town.
    this._custom = null // { map, data, hash }
    this._arenaRef = null // { u, h } once it's online for guests
    this._arenaTry = '' // the hash a guest is downloading (or failed)
    // Ranked (DeathmatchRanked.js): fixed rules, rank points at the end.
    this.ranked = new DeathmatchRanked(this)
    if (pm.runs && pm.s?.bm?.game?.settings?.dmMap === CUSTOM_MAP && !this.ranked.on) {
      const slot = customSlot(pm.s.bm.game.settings.dmCustomSlot)
      this._custom = customFromSlot(readCustomSlot(slot), slot)
      if (this._custom) this.mapId = CUSTOM_MAP
      else this._toast(t('dmCustomEmpty'))
    }
    this._arenaKeys = new Set()
    // Off the edge a bot falls (PartyModes._moveBot). Without this it hung in
    // the air over the void and even drifted up: it was never a death, and in
    // Bonk Arena nobody's kill.
    this.botsFall = true
    // Every block breaks and grows back (DeathmatchBlocks.js).
    this.blocks = new DeathmatchBlocks(this, DM_Y)
    // Kill-streak rewards (DeathmatchStreaks.js).
    this.streaks = new DeathmatchStreaks(this)
    // The grappling hook gadget (DeathmatchHook.js).
    this.hook = new DeathmatchHook(this)
    // Wall-running (DeathmatchWallRun.js).
    this.wall = new DeathmatchWallRun(this)
    // Batch 8: pickups, the map vote, the Final Kill Cam.
    this.power = new DeathmatchPowerUps(this, DM_Y)
    this.mapVote = new DeathmatchMapVote(this, FINAL_S)
    this.finalCam = new DeathmatchFinalCam(this)
    // Batch 11: crouch slide + Double Jump, the Team Deathmatch ping.
    this.moves = new DeathmatchMoves(this)
    this.ping = new DeathmatchPing(this)
    // Assists (host): victim -> { attacker: damage this life }; counts.
    this._dmgOn = {}
    this.assists = {}
    this._careerDirty = false
    this.botGuns = true
    // The mode (Classic, Gun Game...; DeathmatchModes.js): this screen's
    // pick where the game runs, the host's (from the sync) on a guest.
    this.mode = 'classic'
    this.rules = null
    this._useMode(pm.runs && !this.ranked.on ? pm.s?.bm?.game?.settings?.dmVariant : 'classic')
    // How good the bots are (1 = Normal); only matters where bots run.
    this.botSkill = (pm.runs ? dmBotSkill(pm.s?.bm?.game?.settings?.dmBotSkill) : 100) / 100
    // Batch 12: round length (minutes), kill target (0 = off), power-ups
    // on/off - this screen's picks where the game runs, the host's on a
    // guest (DeathmatchRound.js).
    const st = pm.runs ? pm.s?.bm?.game?.settings || {} : {}
    this.roundMin = dmRoundMin(st.dmRoundMin)
    this.killTarget = dmKillTarget(st.dmKillTarget)
    this.powerOn = st.dmPowerUps !== false
    // Ranked: 5 minutes, no kill target, power-ups on, bots by my tier.
    if (this.ranked.on) {
      this.roundMin = RANKED_ROUND_MIN
      this.killTarget = 0
      this.powerOn = true
      this.botSkill = this.ranked.botSkill() / 100
    }
    // Nine-ideas batch 1: the Time and Weather rows, Lights Out.
    this.night = new DeathmatchNight(this)
    // Batch 2: your gun + one perk (DeathmatchLoadout.js), Classic only.
    this.loadout = new DeathmatchLoadout(this)
    // Batch 3: the Factory's moving parts and traps (DeathmatchMachines.js).
    this.machines = new DeathmatchMachines(this, DM_Y)
    // Batch 5: the Kart Arena's karts (DeathmatchKarts.js).
    this.karts = new DeathmatchKarts(this, DM_Y)
    this._killW = '' // a kill's weapon when it isn't the killer's gun ('trap')
    this._machineHint = false
    this.announce = new DeathmatchAnnouncer(this)
    this.botChat = new DeathmatchBotChat(this)
    // Smarter bots: what they see, how they fight (DeathmatchBotBrain.js).
    this.brain = new DeathmatchBotBrain(this)
    // Coins for kills, assists and finishing (DeathmatchPay.js).
    this.pay = new DeathmatchPay(this)
    this.waitS = 0
    this._cam = null
    this._streak = 0
    this._topKey = ''
    this.hp = new Map()
    this.deaths = {}
    this.prot = new Map()
    // Round awards' counts (host): id -> { dmg, cur, best, life, start,
    // pay, falls, bonk }; lastKiller: id -> who killed them last.
    this.stats = {}
    this.lastKiller = {}
    this._clock = 0
    this._aw = null // the award cards once the round is over
    // Spawn shields: who's shielded (a guest's copy from the host), and
    // their bubbles.
    this._safe = new Set()
    this._safeSent = 0
    this._bubbles = new Map()
    this.feed = [] // { n, k (killer), v (victim), w (the killer's weapon) }
    this.feedN = 0
    this._builtFor = ''
    this._myDeaths = 0
    this._fellSent = 0
    this._fellAt = null
    this._seenFeed = 0
    this._feedKey = ''
    this._feedEl = document.createElement('div')
    this._feedEl.id = 'dm-feed'
    document.body.appendChild(this._feedEl)
    this._boardEl = document.createElement('div')
    this._boardEl.id = 'dm-board'
    document.body.appendChild(this._boardEl)
    // The kill cam's card: "Killed by", their name, their health, the
    // countdown.
    this._camEl = document.createElement('div')
    this._camEl.id = 'dm-killcam'
    this._camEl.innerHTML = '<div class="dm-kc-by"></div><div class="dm-kc-name"></div><div class="dm-kc-hp"><i></i></div><div class="dm-kc-perk"></div><div class="dm-kc-time"></div><button type="button" class="dm-kc-skip"></button>'
    // (Phones: a tap on the button; else Jump - _runCam.)
    this._camEl.querySelector('.dm-kc-skip').addEventListener('click', () => {
      if (this._cam) this._cam.tap = true
    })
    document.body.appendChild(this._camEl)
    this._streakEl = document.createElement('div')
    this._streakEl.id = 'dm-streak'
    document.body.appendChild(this._streakEl)
    this._topEl = document.createElement('div')
    this._topEl.id = 'dm-top'
    this._topEl.innerHTML = '<b></b><span></span><em class="dm-top-shield"></em><em class="dm-top-pu"></em>'
    document.body.appendChild(this._topEl)
  }

  get B() {
    return this.s.B
  }

  get maxHp() {
    return DM_HP
  }

  // Full health for `id` (a Tough perk has more - DeathmatchLoadout).
  maxHpFor(id) {
    return Math.round((this.loadout ? this.loadout.maxHpFor(id, DM_HP) : DM_HP) * handicapOf(this.s, this.pm._out(id)))
  }

  // The same without a perk's extra.
  plainHpFor(id) {
    return Math.round(DM_HP * handicapOf(this.s, this.pm._out(id)))
  }

  // My health bar's full (BuildSurvival._renderHud).
  myMaxHp() {
    return this.maxHpFor(this.pm.myId)
  }

  // My reload time's share (Quick Reload perk; BuildSurvival._reloadTime).
  reloadMult() {
    return this.loadout.reloadMult()
  }

  // Endless ammo (you still reload) - not in One in the Chamber.
  get endlessAmmo() {
    return !this.rules?.noEndlessAmmo
  }

  // The round's length in seconds (PartyModes._begin asks).
  roundS() {
    return this.roundMin * 60
  }

  // The kill target this round needs (Team Deathmatch: team kills, x2);
  // 0 = none (Off, or a mode that wins its own way).
  targetNow() {
    if (!this.killTarget || NO_TARGET.has(this.mode)) return 0
    return this.teams ? this.killTarget * 2 : this.killTarget
  }

  // Host: someone reached the kill target - they win now.
  _checkTarget() {
    const pm = this.pm
    const n = this.targetNow()
    if (!n || pm.phase !== 'play') return
    let best = ''
    let top = 0
    for (const [id, v] of Object.entries(pm.score || {})) {
      if (v > top) {
        top = v
        best = id
      }
    }
    if (best && top >= n) pm._end(best)
  }

  // A bot's run speed share: Speed power-up, the mode (Infected zombies).
  botSpeed(b) {
    // (Kart Arena: a bot in a kart drives faster.)
    return this.power.speedFor(b.id) * (this.rules?.speedFor?.(b.id) ?? 1) * this.karts.botSpeed(b)
  }

  // Is bot `b` in water? (PartyModes._moveBot: it swims up and can climb
  // out - bots used to get stuck in the Docks' sea.)
  botSwim(b) {
    const bm = this.s.bm
    if (!bm?.getBlockAt) return false
    const x = Math.floor(b.x)
    const z = Math.floor(b.z)
    // (Just above the surface counts, so it can jump out from there.)
    return bm.getBlockAt(x, Math.floor(b.y - 0.15), z) === 'water' || bm.getBlockAt(x, Math.floor(b.y + 1), z) === 'water'
  }

  // Team Deathmatch's list of modes differs (Kill Confirmed).
  _modeList() {
    return false
  }

  _useMode(v) {
    const mode = dmModeFor(v, this._modeList())
    if (mode === this.mode && (mode === 'classic' || this.rules)) return
    this.rules?.dispose?.()
    this.mode = mode
    this.rules = makeDmRules(mode, this)
  }

  // pm asks ext.timeUp: the mode's own count (or the most points), with
  // Sudden Death on a tie.
  timeUp() {
    return this._timeUp()
  }

  // Who the mode says won when the clock ran out - without ending the
  // round yet ('tie' if nobody).
  _whoWon() {
    const pm = this.pm
    let res = 'tie'
    const own = Object.prototype.hasOwnProperty.call(pm, '_end') ? pm._end : null
    pm._end = (w) => { res = w }
    try {
      if (this.rules?.timeUp) this.rules.timeUp()
      else {
        let top = -1
        let tie = false
        res = ''
        for (const [id, n] of Object.entries(pm.score)) {
          if (n > top) {
            top = n
            res = id
            tie = false
          } else if (n === top) tie = true
        }
        if (tie || !res) res = 'tie'
      }
    } finally {
      if (own) pm._end = own
      else delete pm._end
    }
    return res
  }

  // The clock ran out. A tie the first time: Sudden Death (SD_S more
  // seconds, the next kill wins).
  _timeUp() {
    const pm = this.pm
    const res = this._whoWon()
    if (res === 'tie' && !this.overtime && pm.phase === 'play' && pm._people().length > 1) {
      this.overtime = true
      pm.left = SD_S
      return
    }
    pm._end(res)
  }

  // Gun Game / One in the Chamber pick your gun (no Switch Weapon).
  lockedWeapon() {
    return !!this.rules?.lockGun
  }

  // Sticks & Stones: Switch Weapon only to the mode's own (knife,
  // tomahawk).
  gunAllowed(id) {
    return this.rules?.gunAllowed ? this.rules.gunAllowed(id) : true
  }

  // A weapon's own name in this mode (Bonk Arena: the knife is the
  // Hammer), or null = the usual name.
  gunName(id) {
    return this.rules?.gunName ? this.rules.gunName(id) : null
  }

  // Gravity's share (Low Gravity: MoonTrip.update and the bots ask).
  gravity() {
    return this.rules?.gravityMult || 1
  }

  // Out of the round (One in the Chamber, no lives left).
  isOut(id) {
    return !!this.rules?.isOut?.(id)
  }

  get map() {
    if (this.mapId === CUSTOM_MAP && this._custom) return this._custom.map
    return DM_MAPS[this.mapId] || DM_MAPS[DEFAULT_DM_MAP]
  }

  // The map's name ("Small Town"), for the minimap and the round's start.
  mapName() {
    const m = this.map
    if (m.custom) return this.pm.runs ? t('dmMapCustomNamed', { n: m.slot + 1 }) : t('dmMapCustom')
    return t(m.key)
  }

  _toast(text) {
    this.s?.bm?.game?._showHomepageToast?.(text)
  }

  _arenaApi() {
    return this.s?.bm?.game?.__dmArenaBackendForTests || CloudSync
  }

  // Host, online: puts the Custom arena where guests can download it
  // (once per build; until it's there guests keep the map they have).
  _shareArena() {
    const c = this._custom
    if (!c || this._sharing || this._arenaRef?.h === c.hash) return
    const game = this.s?.bm?.game
    const uid = game?._cloudUid
    if (!uid) {
      if (!this._toldSignIn) this._toast(t('dmCustomSignIn'))
      this._toldSignIn = true
      return
    }
    if (c.data.length > MAX_ARENA_CHARS) {
      if (!this._toldBig) this._toast(t('dmCustomTooBig'))
      this._toldBig = true
      return
    }
    this._sharing = true
    Promise.resolve(this._arenaApi().saveDmArena(uid, { data: c.data, hash: c.hash }))
      .then(() => {
        if (this._custom === c) this._arenaRef = { u: uid, h: c.hash }
      })
      .catch(() => this._toast(t('dmCustomShareFail')))
      .finally(() => {
        this._sharing = false
      })
  }

  // Guest: downloads the host's Custom arena (`ref` from the sync).
  _loadArena(ref) {
    if (!ref || typeof ref.u !== 'string' || typeof ref.h !== 'string' || !/^[A-Za-z0-9]{6,64}$/.test(ref.u) || !/^[a-z0-9:.-]{1,40}$/i.test(ref.h)) return
    if (this._custom?.hash === ref.h || this._arenaTry === ref.h) return
    this._arenaTry = ref.h
    Promise.resolve(this._arenaApi().fetchDmArena(ref.u))
      .then((doc) => {
        if (this._arenaTry !== ref.h) return
        const got = doc && doc.hash === ref.h ? customFromData(doc.data) : null
        if (!got) throw new Error('no arena')
        got.hash = ref.h
        this._custom = got
        this.mapId = CUSTOM_MAP
      })
      .catch(() => {
        if (this._arenaTry === ref.h) this._toast(t('dmCustomLoadFail'))
      })
  }

  // Spawn points for `id` (Team Deathmatch: their side's).
  _spawnList() {
    return this.map.spawns
  }

  get total() {
    return DM_TOTAL
  }

  // Everyone's own kills (here the round's score; Team Deathmatch keeps
  // them apart from the team score).
  _kills() {
    return this.pm.score
  }

  // Someone's team ('r' / 'b'), or '' (free for all).
  _teamOf() {
    return ''
  }

  // Can `a` hurt `b`? (Team Deathmatch: not a teammate.)
  // (Infected: zombies against humans - rules.foe.)
  _foe(a, b) {
    if (a === b) return false
    return this.rules?.foe ? this.rules.foe(a, b) : true
  }

  // Bots fill the empty spots; a player who joins takes a bot's place.
  _fill(people) {
    const pm = this.pm
    const real = people.filter((p) => !p.bot).length
    const before = pm.bots.size
    pm._fillBots(Math.max(0, this.total - real))
    return pm.bots.size !== before ? pm._people() : people
  }

  // The same arena round after round (it's where everyone already is).
  home(me) {
    return this.pm.home && Math.abs(this.pm.home.y - (DM_Y + 1)) < 0.5 ? this.pm.home : { x: Math.round(me.x), y: DM_Y + 1, z: Math.round(me.z) }
  }

  _abs(x, z) {
    const h = this.pm.home
    return { x: Math.floor(h.x) + x, z: Math.floor(h.z) + z }
  }

  // The spawn point furthest from everyone else (a little random so two
  // deaths at once don't land on the same spot).
  _spawnFor(id) {
    // (Not the ones watching a kill cam: their bodies wait under the floor.)
    const others = this.pm._people().filter((p) => this._foe(id, p.id) && this.hp.has(p.id) && p.y > DM_Y - VOID_DROP)
    // (Last Block Standing: somewhere the floor is still there.)
    const own = this.rules?.spawnFor?.(id, others)
    if (own) return own
    let best = null
    let bestD = -Infinity
    for (const [sx, sz, sy] of this._spawnList(id)) {
      const a = this._abs(sx, sz)
      const at = { x: a.x + 0.5, y: DM_Y + 1 + sy, z: a.z + 0.5 }
      const d = others.length ? Math.min(...others.map((p) => Math.hypot(p.x - at.x, p.z - at.z))) : Math.random() * 10
      let score = Math.min(SPAWN_FAR, d) + Math.random() * 6
      if (score <= bestD) continue
      if (others.some((p) => this._sees(p, at))) score -= SPAWN_SEEN
      if (score > bestD) {
        bestD = score
        best = at
      }
    }
    return best
  }

  _faceMiddle(at) {
    const h = this.pm.home
    return Math.atan2(-(h.x - at.x), -(h.z - at.z))
  }

  begin(people) {
    this.overtime = false
    this.hp = new Map(people.map((p) => [p.id, this.maxHpFor(p.id)]))
    this.deaths = {}
    this.prot.clear()
    this.stats = {}
    this.lastKiller = {}
    this._aw = null
    for (const p of people) this._stat(p.id).start = this._clock
    this.feed = []
    this.streaks.reset()
    this.hook.reset()
    this.wall.reset()
    this.power.reset()
    this.moves.reset()
    this.ping.reset()
    this.botChat.reset()
    this._dmgOn = {}
    this.assists = {}
    const k = this._kills()
    for (const p of people) k[p.id] = 0
    this.rules?.begin?.(people)
  }

  // The guns bots pick from: the usual ones the lobby allows, else any
  // allowed one a bot can use, else the usual ones (GunRules.js).
  _botGunIds() {
    const ok = (ids) => ids.filter((id) => gunOk(this.s, id))
    const usual = ok(BOT_GUN_IDS)
    if (usual.length) return usual
    const any = ok(Object.keys(BOT_GUNS)).filter((id) => id !== 'boomerang')
    return any.length ? any : BOT_GUN_IDS
  }

  _botGunId() {
    const ids = this._botGunIds()
    return ids[Math.floor(Math.random() * ids.length)]
  }

  placeBot(b) {
    const at = this._spawnFor(b.id)
    b.x = b.tx = at.x
    b.y = b.ty = at.y
    b.z = b.tz = at.z
    b.vy = 0
    this.rules?.onPlaced?.(b)
    const want = this.rules?.weaponFor?.(b.id)
    if (want && BOT_GUNS[want]) b.w = want
    // (A picked-up Boomerang goes when it dies.)
    else if (!BOT_GUNS[b.w] || b.w === 'boomerang' || !gunOk(this.s, b.w) || (!this.rules && !this._botGunIds().includes(b.w))) b.w = this._botGunId()
    b.shotIn = rand(BOT_GUNS[b.w].every) + 1
    b.dmIn = true
    b.nav = null
    this.brain.onPlaced(b)
    this.karts.onPlaced(b)
    // Half the bots never walk off an edge (2026-11-28, Gaymi: "make 50%
    // bots fall too and 50% bots stay careful"); stays the same all game.
    if (b.careful === undefined) b.careful = Math.random() < CAREFUL_SHARE
  }

  // A bot on a grappling hook zips instead of walking (PartyModes asks).
  // ...and one on a wall runs along it (DeathmatchWallRun.js).
  // (Bonk Arena: a knocked bot flies on first.)
  moveBot(b, dt) {
    this.rules?.knockBot?.(b, dt)
    return this.hook.moveBot(b, dt) || this.wall.moveBot(b, dt)
  }

  // May bot `b` (on the ground at height fy) step into column (cx, cz)?
  // A careful one only where there's floor under it (any way down to the
  // ground: one that got up on a roof used to stand there all round).
  // The rest look too, but every few seconds at an edge they may slip
  // (always walking straight on, half of them fell all day on the islands).
  stepOK(b, cx, fy, cz) {
    const s = this.s
    for (let y = fy; y >= Math.min(DM_Y, fy - 3); y--) if (s._solid(cx, y, cz)) return true
    if (b.careful) return false
    if (this._clock >= (b.slipAt ?? 0)) {
      b.slipAt = this._clock + SLIP_EVERY
      b.slip = Math.random() < SLIP_CHANCE
    }
    return b.slip
  }

  // A hit on `id` by `by` (where it runs). Hitting someone ends your own
  // spawn shield.
  _hit(id, amount, by) {
    const pm = this.pm
    if (pm.phase !== 'play' || !this.hp.has(id) || !this.hp.has(by) || !this._foe(by, id)) return
    this._endSafe(by)
    if (this.prot.has(id)) return
    // Spectating: nothing can hurt you (PlaySpectate.js).
    if (id === pm.myId && this.s.spectating) return
    amount = this.rules?.hitAmount?.(amount, by, id) ?? amount
    // Double Damage and a Shield pickup (DeathmatchPowerUps).
    amount = this.power.hitAmount(amount, by, id)
    const before = this.hp.get(id)
    this.hp.set(id, Math.max(0, before - amount))
    this._stat(by).dmg += before - this.hp.get(id)
    const hurtBot = pm.bots.get(id)
    if (hurtBot) this.brain.hurt(hurtBot, by)
    // For assists: who hurt them this life.
    const on = this._dmgOn[id] || (this._dmgOn[id] = {})
    on[by] = (on[by] || 0) + before - this.hp.get(id)
    if (this.hp.get(id) <= 0) this._kill(id, by)
  }

  // The award counts for `id` (made the first time it's asked).
  _stat(id) {
    if (!this.stats[id]) this.stats[id] = { dmg: 0, cur: 0, best: 0, life: 0, start: this._clock, pay: 0, falls: 0, bonk: 0 }
    return this.stats[id]
  }

  // `id` died: their life so far counts for Survivor; the next starts
  // when they're back in (a player watches the kill cam first).
  _endLife(id, bot) {
    const st = this._stat(id)
    st.life = Math.max(st.life, this._clock - st.start)
    st.start = this._clock + (bot ? 0 : RESPAWN_S)
    st.cur = 0
  }

  // `id` shot or swung: their spawn shield is gone (not the kill cam's
  // safe time - that's longer than SPAWN_SAFE).
  _endSafe(id) {
    const left = this.prot.get(id)
    if (left !== undefined && left <= SPAWN_SAFE + 0.01) this.prot.delete(id)
  }

  // Who has a spawn shield on: from the safe times here, from the host's
  // list on a guest.
  _safeIds() {
    if (!this.pm.runs) return this._safe
    const out = new Set()
    for (const [id, left] of this.prot) if (left <= SPAWN_SAFE + 0.01) out.add(id)
    return out
  }

  _kill(id, by) {
    const pm = this.pm
    const k = this._kills()
    k[by] = (k[by] || 0) + 1
    // (Kill Confirmed: the tag scores, not the kill.)
    if (!this.rules?.noKillScore) this._scored(by)
    this.deaths[id] = (this.deaths[id] || 0) + 1
    this.hp.set(id, this.maxHpFor(id))
    const b = pm.bots.get(id)
    // The award counts: a streak, a life, a payback.
    const st = this._stat(by)
    st.cur++
    st.best = Math.max(st.best, st.cur)
    if (this.lastKiller[by] === id) {
      st.pay++
      delete this.lastKiller[by]
    }
    this.lastKiller[id] = by
    this._endLife(id, !!b)
    // Where they died (before a bot respawns).
    const p = pm._people().find((q) => q.id === id)
    const at = p ? { x: p.x, y: p.y, z: p.z } : null
    // A bot is straight back in; a player watches the kill cam first.
    this.prot.set(id, b ? SPAWN_SAFE : RESPAWN_S + SPAWN_SAFE)
    // Assists: the others who hurt them enough this life.
    const a = Object.entries(this._dmgOn[id] || {}).filter(([who, n]) => who !== by && who !== id && n >= ASSIST_MIN && this.hp.has(who)).sort((x, y) => y[1] - x[1]).slice(0, ASSIST_N).map(([who]) => who)
    for (const who of a) this.assists[who] = (this.assists[who] || 0) + 1
    delete this._dmgOn[id]
    this.feed.push({ n: ++this.feedN, k: by, v: id, w: this._killW || this._weaponOf(by), a })
    this.feed = this.feed.slice(-FEED_N)
    this.streaks.onKill(id, by)
    this.botChat.onKill(id, by)
    this.rules?.onKill?.(id, by, at)
    if (b) this.placeBot(b)
    // Sudden Death: this kill wins the round (Team: their team).
    if (this.overtime && pm.phase === 'play') pm._end(this.teams ? this._teamOf(by) || by : by)
  }

  // What `id` is holding (for the kill feed's middle picture): a bot's
  // gun, my gun, another player's gun.
  _weaponOf(id) {
    const pm = this.pm
    if (id === pm.myId || id === 'me') return this.s.weaponId || ''
    const b = pm.bots.get(id)
    if (b) return b.w || ''
    return this.s.net?.players?.get(id)?.weapon || ''
  }

  // Their skin, for their face in the kill feed (bots wear the default).
  _skinOf(id) {
    const pm = this.pm
    if (id === pm.myId || id === 'me') return this.s.bm?.game?.settings?.customSkinDataUrl || ''
    return this.s.net?.players?.get(id)?.skinUrl || ''
  }

  // `id` fell into the void past the edge (2026-11-16, Gaymi: "falling
  // off = you die and respawn"): a death, nobody's kill. In the feed the
  // faller is both sides of the line (k === v), shown as "fell".
  // (Bonk Arena: knocked off by someone = their kill.)
  _fell(id) {
    const pm = this.pm
    if (pm.phase !== 'play' || !this.hp.has(id) || this.prot.has(id)) return
    if (id === pm.myId && this.s.spectating) return
    const by = this.rules?.fellBy?.(id)
    if (by && by !== id && this.hp.has(by)) return this._kill(id, by)
    // (The Factory: off an open trapdoor = whoever pressed its button.)
    const trap = this.machines.fellBy(id)
    if (trap && this.hp.has(trap)) {
      this._killW = 'trap'
      this._kill(id, trap)
      this._killW = ''
      return
    }
    this.deaths[id] = (this.deaths[id] || 0) + 1
    this.hp.set(id, this.maxHpFor(id))
    const b = pm.bots.get(id)
    this._stat(id).falls++
    delete this._dmgOn[id]
    this._endLife(id, !!b)
    this.prot.set(id, b ? SPAWN_SAFE : RESPAWN_S + SPAWN_SAFE)
    // (Zombie Battle Royale: the fog got them - _fellW 'fog'.)
    this.feed.push({ n: ++this.feedN, k: id, v: id, ...(this._fellW ? { w: this._fellW } : {}) })
    this.feed = this.feed.slice(-FEED_N)
    this.streaks.onFell(id)
    this.rules?.onFell?.(id)
    if (b) this.placeBot(b)
  }

  // A bot (ids b1, b2...), for Clan War points.
  _isBot(id) {
    return this.pm.bots.has(id) || /^b\d+$/.test(String(id))
  }

  // A kill by `by` (Team Deathmatch adds it to their team).
  _scored() {}

  run(people, dt) {
    const pm = this.pm
    const k = this._kills()
    // A solo game got its server id ('me' -> the real one): keep my kills.
    const myId = pm.myId
    if (myId !== 'me' && this.hp.has('me')) {
      this.hp.set(myId, this.hp.get('me'))
      this.hp.delete('me')
      k[myId] = (k[myId] || 0) + (k.me || 0)
      delete k.me
      if (this.deaths.me) this.deaths[myId] = (this.deaths[myId] || 0) + this.deaths.me
      delete this.deaths.me
      for (const f of this.feed) {
        if (f.k === 'me') f.k = myId
        if (f.v === 'me') f.v = myId
      }
      for (const f of this.feed) if (f.a) f.a = f.a.map((x) => (x === 'me' ? myId : x))
      for (const o of [this.stats, this.lastKiller, this.assists, this._dmgOn]) {
        if (o.me) o[myId] = o.me
        delete o.me
      }
      for (const [v, by] of Object.entries(this.lastKiller)) if (by === 'me') this.lastKiller[v] = myId
      for (const on of Object.values(this._dmgOn)) {
        if (on.me === undefined) continue
        on[myId] = (on[myId] || 0) + on.me
        delete on.me
      }
      this.ping.rename('me', myId)
      if (this.prot.has('me')) this.prot.set(myId, this.prot.get('me'))
      this.prot.delete('me')
      this.streaks.rename('me', myId)
      this.hook.rename('me', myId)
      this.power.rename('me', myId)
      this.botChat.rename('me', myId)
      this.loadout.rename('me', myId)
      this.machines.rename('me', myId)
      this.rules?.rename?.('me', myId)
    }
    people = this._fill(people)
    this._clock += dt
    this.blocks.update(dt)
    this.streaks.run(dt)
    this.power.run(people, dt)
    this.machines.run(people, dt)
    this.karts.run(people, dt)
    this._checkTarget()
    const ids = new Set(people.map((p) => p.id))
    for (const id of [...this.hp.keys()]) {
      if (ids.has(id)) continue
      this.hp.delete(id)
      delete k[id]
      delete this.deaths[id]
      delete this._dmgOn[id]
      this.loadout.of.delete(id)
    }
    for (const p of people) {
      if (this.hp.has(p.id) || this.isOut(p.id)) continue
      this.hp.set(p.id, this.maxHpFor(p.id))
      k[p.id] = k[p.id] || 0
      this.prot.set(p.id, SPAWN_SAFE)
      this._stat(p.id).start = this._clock
      if (p.bot) this.placeBot(p.bot)
    }
    // Still choosing a gun: safe until it's picked.
    for (const p of people) if (!p.bot && this._choosing(p.id)) this.prot.set(p.id, Math.max(this.prot.get(p.id) || 0, SPAWN_SAFE))
    for (const [id, left] of this.prot) {
      if (left - dt <= 0) this.prot.delete(id)
      else this.prot.set(id, left - dt)
    }
    const me = people.find((p) => p.id === pm.myId)
    for (const p of people) {
      const b = p.bot
      if (!b) continue
      // Out of the round (One in the Chamber): waits out of sight.
      if (this.rules?.parkOut?.(b)) continue
      // Fell into the void: a death, like anyone's.
      if (b.y < DM_Y - VOID_DROP) {
        this._fell(b.id)
        continue
      }
      // Out past the island somehow: back in.
      if (!this._inside(b.x, b.z)) {
        this.placeBot(b)
        continue
      }
      b.faceT = Math.max(0, (b.faceT || 0) - dt)
      // Now and then a grappling hook up to someone high or far away.
      this.hook.botThink(b, people, dt)
      // ...or a run along a wall beside its path.
      this.wall.botThink(b, dt)
      // The mode's gun for them (Gun Game's ladder, One in the Chamber's
      // pistol or knife).
      const want = this.rules?.weaponFor?.(b.id)
      if (want && BOT_GUNS[want]) b.w = want
      // (Snowball Fight: a throw's reach - rules.botGun.)
      const gun = this.rules?.botGun?.(b) || BOT_GUNS[b.w] || BOT_GUNS.rifle
      b.shotIn -= dt
      if (b.shotIn > 0) continue
      b.shotIn = rand(gun.every) / Math.sqrt(this.botSkill || 1)
      const foe = this._target(b, people, gun.range * this.streaks.rangeFor(b.id) * this.night.rangeMult())
      if (!foe) continue
      b.aim = foe.id
      // Turns to face them (and keeps facing them a moment, walking or not).
      b.tyaw = Math.atan2(foe.x - b.x, foe.z - b.z)
      b.faceT = 0.7
      // (Just saw them, or reloading: not yet.)
      if (!this.brain.ready(b, foe, gun.melee)) continue
      const d = Math.hypot(foe.x - b.x, foe.z - b.z)
      pm._botFired(b, me)
      this._endSafe(b.id)
      this.rules?.onBotFired?.(b)
      let chance = gun.hit ?? Math.max(0.15, Math.min(0.5, 0.55 - d / 60))
      let dmg = Math.round(rand(gun.dmg))
      // (Headshots Only: fewer hits, each one to the head.)
      const own = this.rules?.botShot?.(b, chance, dmg)
      if (own) ({ chance, dmg } = own)
      if (!gun.melee) chance *= this.brain.aim(b)
      chance = Math.min(BOT_HIT_CAP, chance * (this.botSkill || 1))
      if (Math.random() < chance) this._hit(foe.id, dmg, b.id)
    }
    this.rules?.run?.(people, dt)
  }

  _inside(x, z) {
    const h = this.pm.home
    const half = this.map.half
    return Math.abs(x - h.x) < half + 1.5 && Math.abs(z - h.z) < half + 1.5
  }

  // Nothing solid between two people's eyes.
  _sees(a, b) {
    const ay = a.y + 1.5
    const by = b.y + 1.2
    const d = Math.hypot(b.x - a.x, by - ay, b.z - a.z)
    const steps = Math.ceil(d * 2)
    for (let i = 1; i < steps; i++) {
      const k = i / steps
      if (this.s._solid(Math.floor(a.x + (b.x - a.x) * k), Math.floor(ay + (by - ay) * k), Math.floor(a.z + (b.z - a.z) * k))) return false
    }
    return true
  }

  // Is this player still at the first gun window? (Others say so in their sync.)
  _choosing(id) {
    return id === this.pm.myId ? this.s.choosing : !!this.s.net?.players?.get(id)?.pk
  }

  // The nearest enemy a bot can see.
  _target(b, people, range) {
    let best = null
    let bestD = range
    for (const p of people) {
      if (!this._foe(b.id, p.id) || !this.hp.has(p.id) || this.prot.has(p.id)) continue
      // (Invisibility: not unless close, or they just fired.)
      if (this.power.hiddenFrom(b, p)) continue
      const d = Math.hypot(p.x - b.x, p.z - b.z)
      if (d < bestD && this.brain.notices(b, p, d) && this._sees(b, p)) {
        bestD = d
        best = p
      }
    }
    return best
  }

  // Where a bot walks: out of trouble when it's stuck or badly hurt, the
  // mode's own goal, a pickup, then a fight (DeathmatchBotBrain).
  botGoal(b, people) {
    const pm = this.pm
    if (pm.phase !== 'play' || !pm.home || !this.hp.has(b.id)) return null
    const dt = pm._dt || 1 / 60
    const moved = b._lx === undefined ? 1 : Math.hypot(b.x - b._lx, b.z - b._lz)
    b._lx = b.x
    b._lz = b.z
    b._stuck = moved < 0.01 ? (b._stuck || 0) + dt : 0
    if (b._stuck > 0.8) {
      const ways = this.map.waypoints
      const [wx, wz] = ways[Math.floor(Math.random() * ways.length)]
      const a = this._abs(wx, wz)
      b.way = { x: a.x + 0.5, z: a.z + 0.5, left: 2.5 }
      b._stuck = 0
    }
    if (b.way) {
      b.way.left -= dt
      if (b.way.left > 0 && Math.hypot(b.way.x - b.x, b.way.z - b.z) > 1) return b.way
      b.way = null
    }
    // The mode's own goal first (Kill Confirmed: a tag close by).
    const own = this.rules?.botGoal?.(b, people)
    if (own) return own
    // A power-up close by.
    // (Kart Arena: a free kart close by; in one, straight at an enemy.)
    const kg = this.karts.botGoal(b, people)
    if (kg) return kg
    // (Knives never hide, and go straight at people below.)
    const melee = !!BOT_GUNS[b.w]?.melee
    const hide = melee ? null : this.brain.hideGoal(b, people, dt)
    if (hide) return hide
    const pu = this.power.botGoal(b)
    if (pu) return pu
    if (!melee) return this.brain.goal(b, people, dt)
    // The nearest enemy - one on the ground first (bots don't climb up
    // to the roofs).
    let foe = null
    let fd = Infinity
    for (const p of people) {
      if (!this._foe(b.id, p.id) || !this.hp.has(p.id)) continue
      const d = Math.hypot(p.x - b.x, p.z - b.z) + (p.y > DM_Y + 3 ? 1000 : 0)
      if (d < fd) {
        fd = d
        foe = p
      }
    }
    if (!foe) return null
    // A knife: straight at them.
    if (fd < 4) return foe
    return this._navStep(b, foe, dt) || foe
  }

  // --- finding the way round the buildings (bots, where the game runs) ---

  // Which ground cells can be walked: floor under, room for a body above.
  // Built once the arena's blocks are there.
  _navGrid() {
    const now = performance.now()
    if (this._grid && this._gridFor === this._builtFor && (this._gridVer === this.blocks.ver || now - this._gridAt < NAV_REBUILD_MS)) return this._grid
    const h = this.pm.home
    if (!h || !this._builtFor) return null
    this._gridVer = this.blocks.ver
    this._gridAt = now
    const half = this.map.half
    const n = half * 2 + 1
    const s = this.s
    const g = new Uint8Array(n * n)
    const hx = Math.floor(h.x)
    const hz = Math.floor(h.z)
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const x = hx + i - half
        const z = hz + j - half
        g[i * n + j] = s._solid(x, DM_Y, z) && !s._solid(x, DM_Y + 1, z) && !s._solid(x, DM_Y + 2, z) && !this.machines.navBlocked(i - half, j - half) ? 1 : 0
      }
    }
    this._grid = g
    this._gridFor = this._builtFor
    return g
  }

  _cell(x, z) {
    const h = this.pm.home
    const half = this.map.half
    const i = Math.floor(x) - Math.floor(h.x) + half
    const j = Math.floor(z) - Math.floor(h.z) + half
    const n = half * 2 + 1
    return i < 0 || j < 0 || i >= n || j >= n ? -1 : i * n + j
  }

  // Where a bot should walk next to reach `foe` the short way round: a
  // few cells along the path (worked out from the foe's cell outwards).
  _navStep(b, foe, dt) {
    if (b.y > DM_Y + 2) return null
    const g = this._navGrid()
    if (!g) return null
    b.navIn = (b.navIn || 0) - dt
    if (b.nav && b.navIn > 0 && b.nav.foe === foe.id) {
      if (Math.hypot(b.nav.x - b.x, b.nav.z - b.z) > 0.6) return b.nav
    }
    b.navIn = NAV_EVERY
    const half = this.map.half
    const n = half * 2 + 1
    const from = this._cell(b.x, b.z)
    const to = this._cell(foe.x, foe.z)
    if (from < 0 || to < 0 || !g[to]) return null
    const dist = new Int16Array(n * n).fill(-1)
    const queue = new Int32Array(n * n)
    let head = 0
    let tail = 0
    dist[to] = 0
    queue[tail++] = to
    while (head < tail && dist[from] < 0) {
      const c = queue[head++]
      const i = Math.floor(c / n)
      const j = c % n
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di
        const nj = j + dj
        if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue
        const k = ni * n + nj
        if (dist[k] >= 0 || !g[k]) continue
        dist[k] = dist[c] + 1
        queue[tail++] = k
      }
    }
    if (dist[from] < 0) return null
    // Down the path up to 3 cells.
    let c = from
    for (let step = 0; step < 3 && dist[c] > 0; step++) {
      const i = Math.floor(c / n)
      const j = c % n
      let next = c
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di
        const nj = j + dj
        if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue
        const k = ni * n + nj
        if (dist[k] >= 0 && dist[k] < dist[next]) next = k
      }
      if (next === c) break
      c = next
    }
    const h = this.pm.home
    const ci = Math.floor(c / n)
    const cj = c % n
    b.nav = { x: Math.floor(h.x) + ci - half + 0.5, z: Math.floor(h.z) + cj - half + 0.5, foe: foe.id }
    return b.nav
  }

  // The minimap's dots besides me: my teammates (Team Deathmatch) - never
  // the enemies (Gaymi's pick).
  mapDots() {
    // (Hardpoint: the zone. Radar, a streak reward: every enemy, red.)
    return [...(this.rules?.mapDots?.() || []), ...this.streaks.radarDots()]
  }

  // The leader wears a gold diamond.
  markColor(id) {
    // (Juggernaut: an orange diamond over the Juggernaut.)
    if (this.rules?.markColor) return this.rules.markColor(id)
    const lead = this._leader()
    return lead && lead.n > 0 && lead.id === id ? 0xffd23f : null
  }

  _leader() {
    let best = null
    for (const [id, n] of Object.entries(this._kills())) if (!best || n > best.n) best = { id, n }
    return best
  }

  // My shot: the nearest fighter on the ray.
  shoot(ray, reach, wall, damage) {
    const pm = this.pm
    // A shot at one of the arena's blocks is the arena's (never the
    // try's window breaking - those wouldn't grow back).
    // (Builder Wars: blocks people built too.)
    // (The Factory: a machine's block - a button presses, the rest never break.)
    const part = !!wall?.existingBlock && wall.t <= reach && this.machines.isPart(...wall.existingBlock)
    const onArena = part || (!!wall?.existingBlock && wall.t <= reach && this.blocks.isHittable(...wall.existingBlock))
    if (pm.phase !== 'play' || !this.hp.has(pm.myId) || this._cam) return onArena ? { block: true } : false
    // Firing ends my spawn shield (a guest tells the host).
    if (pm.runs) this._endSafe(pm.myId)
    else if (this._safe.has(pm.myId) && performance.now() - this._safeSent > 1000) {
      this._safeSent = performance.now()
      this.s.net?.queueHit('dsafe', 0)
    }
    const B = this.B
    const box = new THREE.Box3()
    const hit = new THREE.Vector3()
    let best = null
    let bestD = Math.min(reach, wall ? wall.t : Infinity)
    let head = false
    for (const p of pm._people()) {
      if (!this._foe(pm.myId, p.id) || !this.hp.has(p.id)) continue
      box.min.set((p.x - 0.4) * B, p.y * B, (p.z - 0.4) * B)
      box.max.set((p.x + 0.4) * B, (p.y + MOB_HEIGHT) * B, (p.z + 0.4) * B)
      if (!ray.intersectBox(box, hit)) continue
      const d = hit.distanceTo(ray.origin)
      if (d < bestD) {
        bestD = d
        best = p
        head = hit.y / B - p.y > MOB_HEIGHT * 0.78
      }
    }
    // A shotgun's pellets all count (the shot only sends the middle ray).
    const pellets = Math.min(4, this.s.weapon?.pellets || 1)
    // No one hit: the block it hit takes the damage (DeathmatchBlocks).
    if (!best) {
      if (!onArena) return false
      if (part) {
        this.machines.hitAt(...wall.existingBlock)
        return { block: true }
      }
      // (Paint Wars: the shot paints the block instead.)
      if (this.rules?.paintShot) this.rules.paintShot(wall)
      else this.blocks.shot(wall, damage * pellets)
      return { block: true }
    }
    // Headshots Only: a body shot from a gun does nothing (knives and
    // tomahawks, swung or thrown, still hit anywhere).
    if (!head && this.rules?.headOnly && !this._throwing && !this.s.weapon?.melee) {
      this.rules.bodyShot?.()
      return { block: true }
    }
    const amount = Math.round(Math.max(DMG_MIN, Math.min(DMG_MAX, damage * pellets * DMG_SHARE * (head ? HEAD_MULT : 1))))
    const before = this.deaths[best.id] || 0
    if (pm.runs) {
      this.lastThrown = !!this._throwing
      this._hit(best.id, amount, pm.myId)
      this.lastThrown = false
    } else this.s.net?.queueHit(`d${best.id}`, this._throwing && this.rules?.tellsThrown ? amount + THROWN_TAG : amount)
    // (Bonk Arena: no damage, so no number.)
    if (!this.rules?.noDamage) this.s.damageNumbers?.show(best.x, best.y + MOB_HEIGHT, best.z, amount)
    // For the hit marker: gold on a headshot, red on a kill (a guest's
    // kill only shows once the host has it - "You killed").
    return { head, kill: (this.deaths[best.id] || 0) > before }
  }

  // My thrown knife / tomahawk (PlayThrow.js) on its way: hits the first
  // fighter on it like a shot.
  throwHit(ray, len, damage) {
    this._throwing = true
    try {
      return this.shoot(ray, len, null, damage)
    } finally {
      this._throwing = false
    }
  }

  // No shooting or walking while the kill cam is on.
  noFire() {
    return !!this._cam || this.finalCam.on || this.isOut(this.pm.myId)
  }

  // (Speed pickup: faster.)
  speed() {
    // (Infected: zombies run faster.)
    // (Fast Run perk: a bit faster - DeathmatchLoadout.)
    return this._cam || this.finalCam.on || this.isOut(this.pm.myId) ? 0 : this.power.speedFor(this.pm.myId) * (this.rules?.speedFor?.(this.pm.myId) ?? 1) * this.loadout.speedMult()
  }

  // Snowball Fight: a click always throws (BuildSurvival.shoot).
  alwaysThrow() {
    return !!this.rules?.alwaysThrow
  }

  remoteHit(h) {
    const id = String(h.id)
    // A guest broke a block.
    if (id.startsWith('db:')) return this.blocks.remote(id)
    // A guest's paint splat (Paint Wars).
    if (id.startsWith('dpw:')) return this.rules?.remote?.(id, String(h.by || ''))
    // A guest's map vote.
    if (id.startsWith('dv:')) return this.mapVote.remote(h)
    // A guest fell into the void (only ever about themselves).
    if (id === 'dfell') return this._fell(String(h.by || ''))
    // A guest's Team Deathmatch ping.
    if (id.startsWith('dp:')) return this.ping.remote(h)
    // A guest pressed a trap's button (the Factory).
    if (id.startsWith('dmx:')) return this.machines.remote(id, String(h.by || ''))
    // A guest took a parked kart (Kart Arena).
    if (id.startsWith('dka:')) return this.karts.remote(id)
    // A guest's loadout perk.
    if (id.startsWith('dlo:')) return this.loadout.remote(id.slice(4), String(h.by || ''))
    // A guest fired: their spawn shield ends.
    if (id === 'dsafe') return this._endSafe(String(h.by || ''))
    // A guest skipped the kill cam.
    if (id === 'dback') return this.hp.has(String(h.by || '')) ? this._backEarly(String(h.by)) : undefined
    if (id[0] !== 'd') return
    // A thrown hit comes THROWN_TAG higher (Sticks & Stones).
    let dmg = Number(h.dmg) || 0
    this.lastThrown = dmg >= THROWN_TAG
    if (this.lastThrown) dmg -= THROWN_TAG
    this._hit(id.slice(1), Math.max(0, Math.min(DMG_MAX, dmg)), String(h.by || ''))
    this.lastThrown = false
  }

  // My health (the health bar shows it), or null outside a round.
  myHp() {
    const pm = this.pm
    if (pm.phase !== 'play') return null
    return this.hp.get(pm.myId) ?? this.maxHpFor(pm.myId)
  }

  // --- every screen ---

  draw(dt) {
    const pm = this.pm
    this.rules?.draw?.(dt)
    this.loadout.draw()
    this.streaks.draw(dt)
    this.hook.update(dt)
    this.wall.update(dt)
    this.moves.update(dt)
    this.ping.update(dt)
    this.night.update(dt)
    this._drawSafe()
    this.power.draw()
    this.machines.update(dt)
    this.karts.update(dt)
    if (!pm.home) return
    const key = `${pm.home.x},${pm.home.z},${this.mapId},${this.mapId === CUSTOM_MAP ? this._custom?.hash : ''}`
    if (this._builtFor === key) return
    this._builtFor = key
    const s = this.s
    const bm = s.bm
    const hx = Math.floor(pm.home.x)
    const hz = Math.floor(pm.home.z)
    bm._suppressUndoRecording = true
    // A different map than before (a guest learning the host's pick):
    // the old one's blocks go first.
    this.machines.clear()
    this.karts.clear()
    this.blocks.forget()
    for (const key of this._arenaKeys) {
      const type = s._placed.get(key)
      if (!type) continue
      const [x, y, z] = key.split(',').map(Number)
      if (bm.getBlockAt(x, y, z) === type) bm.removeBlock(x, y, z)
      s._placed.delete(key)
    }
    this._arenaKeys.clear()
    // type 'air' clears the cell; facing turns stairs (0-3, see
    // BuildMode._stairFacing).
    const put = (x, y, z, type, facing = null) => {
      if (!type) return
      const ax = hx + x
      const az = hz + z
      const ay = DM_Y + y
      const key = bm._key(ax, ay, az)
      if (type === 'air') {
        const was = s._placed.get(key)
        if (was && bm.getBlockAt(ax, ay, az) === was) bm.removeBlock(ax, ay, az)
        s._placed.delete(key)
        this._arenaKeys.delete(key)
        return
      }
      this._arenaKeys.add(key)
      if (bm.getBlockAt(ax, ay, az) === type) return
      if (bm.getBlockAt(ax, ay, az)) bm.removeBlock(ax, ay, az)
      bm.placeBlock(ax, ay, az, type, true, facing === null ? null : { facing })
      s._placed.set(key, type)
    }
    // type: a block, or (x, z, y) -> a block (null: leave it).
    const box = (x0, z0, w, d, y0, y1, type) => {
      for (let x = x0; x < x0 + w; x++) for (let z = z0; z < z0 + d; z++) for (let y = y0; y <= y1; y++) put(x, y, z, typeof type === 'function' ? type(x, z, y) : type)
    }
    const map = this.map
    map.build({ put, box })
    // The void round the uneven edge.
    buildEdge(map, { put, box })
    bm._suppressUndoRecording = false
    // Its moving parts and traps (the Factory).
    this.machines.build(map)
    // Its parked karts (Kart Arena).
    this.karts.build(map)
  }

  // A see-through glowing bubble round everyone with a spawn shield (your
  // own is round you too - from inside it can't be seen).
  _drawSafe() {
    const pm = this.pm
    const B = this.B
    const ids = pm.phase === 'play' ? this._safeIds() : null
    const pulse = 0.16 + 0.08 * Math.sin(performance.now() / 160)
    if (ids?.size) {
      for (const p of pm._people()) {
        if (!ids.has(p.id)) continue
        let m = this._bubbles.get(p.id)
        if (!m) {
          SAFE_GEO = SAFE_GEO || new THREE.SphereGeometry(1, 20, 14)
          m = new THREE.Mesh(SAFE_GEO, new THREE.MeshBasicMaterial({ color: SAFE_COLOR, transparent: true, opacity: 0.2, depthWrite: false }))
          m.renderOrder = 2
          this.s.bm.scene.add(m)
          this._bubbles.set(p.id, m)
        }
        m.position.set(p.x * B, (p.y + MOB_HEIGHT / 2) * B, p.z * B)
        m.scale.setScalar(1.25 * B)
        m.material.opacity = pulse
        m.userData.on = true
      }
    }
    for (const [id, m] of this._bubbles) {
      if (m.userData.on) {
        m.userData.on = false
        continue
      }
      this.s.bm.scene.remove(m)
      m.material.dispose()
      this._bubbles.delete(id)
    }
  }

  // The round's award cards (host): the first 3 of AWARDS someone won.
  _awards() {
    const ids = Object.keys(this._kills()).filter((id) => this.hp.has(id) || this.stats[id])
    const st = (id) => this.stats[id] || {}
    const val = {
      streak: (id) => st(id).best || 0,
      damage: (id) => (this.mode === 'bonk' ? 0 : st(id).dmg || 0),
      bonk: (id) => (this.mode === 'bonk' ? st(id).bonk || 0 : 0),
      survivor: (id) => Math.max(st(id).life || 0, this.hp.has(id) && st(id).start !== undefined ? this._clock - st(id).start : 0),
      payback: (id) => st(id).pay || 0,
      falls: (id) => st(id).falls || 0,
    }
    const out = []
    for (const [key, , min] of AWARDS) {
      if (out.length >= 3) break
      let best = ''
      let top = 0
      for (const id of ids) {
        const v = val[key](id)
        if (v > top) {
          top = v
          best = id
        }
      }
      if (best && top >= min) out.push({ key, id: best, v: Math.round(top) })
    }
    return out
  }

  // The cards to show: made once the round is over (host), the host's on
  // a guest.
  _awardList() {
    const pm = this.pm
    if (pm.phase !== 'end') {
      if (pm.runs) this._aw = null
      return []
    }
    if (pm.runs && !this._aw) this._aw = this._awards()
    return this._aw || []
  }

  _goTo(at) {
    const s = this.s
    const tm = s.bm.tryMode
    tm.pos.set(at.x, at.y, at.z)
    tm.vel?.set(0, 0, 0)
    s.bm.camera.position.set(at.x * this.B, (at.y + 1.62) * this.B, at.z * this.B)
    s.bm._yaw = this._faceMiddle(at)
  }

  // A spawn point (PartyModes _enter: the wait before a round).
  enter() {
    this._goTo(this._spawnFor(this.pm.myId))
  }

  events(was) {
    const pm = this.pm
    const s = this.s
    const me = pm.myId
    const deaths = this.deaths[me] || 0
    if (this._cam && pm.phase !== 'play') this._endCam(false)
    if (this.finalCam.on && pm.phase !== 'end') this.finalCam.end(false)
    // The round just ended: the Final Kill Cam, and the match counts for
    // Profile.
    if (pm.phase === 'end' && was.phase === 'play') {
      this.finalCam.start()
      this._career('dmMatches')
      if (pm._won()) this._career('dmWins')
      this.ranked.roundOver()
      this._saveCareer()
    }
    if (this.finalCam.on) this.finalCam.run()
    if (pm.phase === 'play' && (was.phase !== 'play' || was.round !== pm.round)) {
      if (this._cam) this._endCam(false)
      this._streak = 0
      // A new round: the whole map is back.
      this.rules?.newRound?.()
      this.ranked.reset()
      this.streaks.reset()
      this.hook.reset()
      this.wall.reset()
      this.moves.reset()
      this.blocks.reset()
      this.machines.reset()
      this.karts.reset()
      // (A picked-up Boomerang goes with the old round.)
      this.power.respawned()
      // The first round on a map with traps: how to spring them.
      if (this.machines.traps.length && !this._machineHint) {
        this._machineHint = true
        this._toast(t('dmTrapHint'))
      }
      this.announce.reset()
      this.pay.reset()
      this._goTo(this._spawnFor(me))
      this._myDeaths = deaths
      this._seenFeed = this.feedN
      this.loadout.spawned()
      this._myHp = this.maxHpFor(me)
    }
    if (pm.phase === 'play') {
      this.pay.tick()
      // I died: the kill cam, then back in at a spawn point.
      if (deaths > this._myDeaths) {
        const by = [...this.feed].reverse().find((f) => f.v === me)?.k
        this._fellSent = 0
        this.karts.wreck()
        this._startCam(by === me ? '' : by)
        this._myHp = this.maxHpFor(me)
        this._career('dmDeaths', deaths - this._myDeaths)
      }
      if (this._cam) this._runCam()
      // Fell into the void: a death (the host counts it; a guest tells
      // the host once and waits under the floor for the answer).
      const at = s.bodyPos()
      if (!this._cam && pm.home && at.y < DM_Y - VOID_DROP && !s.spectating) {
        if (!this._fellSent) this._fellAt = { x: at.x, z: at.z }
        this.karts.wreck()
        if (pm.runs) {
          const before = this.deaths[me] || 0
          this._fell(me)
          // Still spawn-safe (not a death): just back in.
          if ((this.deaths[me] || 0) === before) {
            this._fellAt = null
            this._goTo(this._spawnFor(me))
          }
        } else if (!this._fellSent) {
          this._fellSent = performance.now()
          s.net?.queueHit('dfell', 0)
        } else if (performance.now() - this._fellSent > 2500) {
          // No answer (spawn-safe, or the message got lost): just back in.
          this._fellSent = 0
          this._fellAt = null
          this._goTo(this._spawnFor(me))
        }
        if (this._fellSent) this._park()
      }
    }
    this._myDeaths = deaths
    // Hit: a thump, and the health bar moves.
    const mine = this.hp.get(me)
    if (pm.phase === 'play' && mine !== undefined && mine !== this._myHp) {
      if (mine < (this._myHp ?? this.maxHpFor(me))) {
        try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
      }
      this._myHp = mine
      s._renderHud()
    }
    // New kills: mine get a ding and a line in the middle.
    for (const f of this.feed) {
      if (f.n <= this._seenFeed) continue
      // (Fell on my own: both sides of the line are me - no kill, no ding.)
      if (f.k === me && f.v !== me) {
        // Clan War (ClanWar.js): a real player = 1 point, a bot by its gun.
        addWarPoints(s.bm.game, this._isBot(f.v) ? botPts(BOT_GUNS[pm.bots.get(f.v)?.w]) : PLAYER_PTS)
        if (!this._isBot(f.v)) claimKill(s.net, f.v)
        this._career('dmKills')
        this.pay.kills++
        s._message(t('dmYouKilled', { name: pm._name(f.v) }), 1.5)
        try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
        this._streak++
        if (this._streak >= 2) this._showStreak(this._streak)
      } else if (f.a?.includes(me) && f.v !== me) {
        // An assist (no points, but a coin - DeathmatchPay).
        this.pay.assists++
        s._message(t('dmAssist', { name: pm._name(f.v) }), 1.2)
        try { audioEngine.playSpecial?.('pop') } catch { /* no audio */ }
      }
    }
    this._seenFeed = Math.max(this._seenFeed, this.feedN)
    // The round's coins, with its last kill counted.
    if (pm.phase === 'end' && was.phase === 'play') this.pay.roundOver(pm.paid)
    this.streaks.events()
    this.power.events()
    this.rules?.events?.(was)
    // Sudden Death just started: say so (every screen).
    const ot = pm.phase === 'play' && !!this.overtime
    if (ot && !this._otShown) {
      s._message(t('dmSuddenDeath', { n: SD_S }), 3)
      try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
    }
    this._otShown = ot
    this.announce.events()
    this._renderFeed()
    this._renderBoard()
    this._renderTop()
  }

  // --- the kill cam (my screen only) ---

  _startCam(by) {
    const s = this.s
    const cam = s.bm.camera
    const at = this._fellAt || s.bodyPos()
    this._fellAt = null
    this._cam = { by: by || '', start: performance.now(), from: cam.position.clone(), dead: { x: at.x, z: at.z }, k: null, shown: '' }
    this._streak = 0
    s.bm.tryMode.hideGun = true
    s.bm.tryMode.camHeld = true
    this._camEl.classList.add('on')
    this._camEl.querySelector('.dm-kc-by').textContent = by ? t('dmKillCamBy') : ''
    this._park()
  }

  // My body waits under the arena floor, out of sight and out of reach.
  _park() {
    const tm = this.s.bm.tryMode
    const h = this.pm.home
    if (!h) return
    tm.pos.set(h.x, DM_Y - PARK_DROP, h.z)
    tm.vel?.set(0, 0, 0)
  }

  _runCam() {
    const c = this._cam
    const pm = this.pm
    const B = this.B
    const gone = (performance.now() - c.start) / 1000
    // Out of lives (One in the Chamber): no respawn - the camera watches
    // someone still in.
    const out = this.isOut(pm.myId)
    if (gone >= RESPAWN_S && !out) return this._endCam(true)
    // Jump (a new press, not one still held from the fight) or a tap on the
    // button: straight back in.
    const jump = !!this.s.bm._keys && heldAction(this.s.bm._keys, 'jump')
    if (!jump) c.up = true
    const canSkip = gone >= SKIP_AFTER && !out
    if (canSkip && (c.tap || (c.up && jump))) return this._skipCam()
    c.tap = false
    if (out && (!c.by || !this.hp.has(c.by))) {
      const next = pm._people().find((p) => p.id !== pm.myId && this.hp.has(p.id))
      if (next) {
        c.by = next.id
        c.k = null
      }
    }
    this._park()
    const k = pm._people().find((p) => p.id === c.by)
    if (k) c.k = { x: k.x, y: k.y, z: k.z }
    const cam = this.s.bm.camera
    if (c.k) {
      // From the killer back towards where I fell (that way was clear -
      // they shot me along it), a bit above their head.
      let dx = c.dead.x - c.k.x
      let dz = c.dead.z - c.k.z
      const len = Math.hypot(dx, dz) || 1
      const back = Math.min(CAM_BACK, len)
      dx /= len
      dz /= len
      const end = new THREE.Vector3((c.k.x + dx * back) * B, (c.k.y + 2.4) * B, (c.k.z + dz * back) * B)
      const a = Math.min(1, gone / CAM_FLY)
      cam.position.lerpVectors(c.from, end, a * a * (3 - 2 * a))
      cam.lookAt(c.k.x * B, (c.k.y + MOB_HEIGHT * 0.75) * B, c.k.z * B)
    } else if (!c.by && pm.home) {
      // Fell into the void: the camera rises above the edge where I went
      // off and looks back over the arena.
      const h = pm.home
      let dx = c.dead.x - h.x
      let dz = c.dead.z - h.z
      const len = Math.hypot(dx, dz) || 1
      const r = Math.min(len, this.map.half - 4)
      dx /= len
      dz /= len
      const end = new THREE.Vector3((h.x + dx * r) * B, (DM_Y + 9) * B, (h.z + dz * r) * B)
      const a = Math.min(1, gone / CAM_FLY)
      cam.position.lerpVectors(c.from, end, a * a * (3 - 2 * a))
      cam.lookAt(h.x * B, DM_Y * B, h.z * B)
    } else {
      cam.position.copy(c.from)
    }
    // The card: their name (in their team colour), health, the countdown.
    const hp = this.hp.get(c.by) ?? this.maxHpFor(c.by)
    const left = Math.ceil(RESPAWN_S - gone)
    const perk = this.loadout.name(this.loadout.perkOf(c.by))
    const key = `${c.by}|${hp}|${perk}|${out ? 'out' : left}|${canSkip}`
    if (key === c.shown) return
    c.shown = key
    const name = this._camEl.querySelector('.dm-kc-name')
    name.textContent = c.by ? pm._name(c.by) : t('dmFellVoid')
    name.className = `dm-kc-name${this._teamOf(c.by) ? ` team-${this._teamOf(c.by)}` : ''}`
    this._camEl.querySelector('.dm-kc-hp i').style.width = `${Math.max(0, Math.min(100, (hp / this.maxHpFor(c.by)) * 100))}%`
    this._camEl.querySelector('.dm-kc-perk').textContent = perk ? t('dmPerkTheirs', { name: perk }) : ''
    this._camEl.querySelector('.dm-kc-time').textContent = out ? t('oitcOut') : t('dmRespawnIn', { n: left })
    const skip = this._camEl.querySelector('.dm-kc-skip')
    skip.textContent = t(isTouchDevice() ? 'dmSkipCamTouch' : 'dmSkipCam')
    skip.classList.toggle('on', canSkip)
    skip.classList.toggle('gone', out)
  }

  // Back in before the kill cam is over: the spawn shield starts now.
  _skipCam() {
    const me = this.pm.myId
    if (this.pm.runs) this._backEarly(me)
    else this.s.net?.queueHit('dback', 0)
    this._endCam(true)
  }

  // `id` skipped the kill cam (where the game runs): only the normal spawn
  // shield is left of their safe time, and their new life starts now.
  _backEarly(id) {
    if ((this.prot.get(id) || 0) > SPAWN_SAFE) this.prot.set(id, SPAWN_SAFE)
    const st = this._stat(id)
    st.start = Math.min(st.start, this._clock)
  }

  _endCam(respawn) {
    this._cam = null
    this.s.bm.tryMode.hideGun = false
    this.s.bm.tryMode.camHeld = false
    this._camEl.classList.remove('on')
    if (respawn) {
      // A perk picked during the round starts now.
      this.loadout.spawned()
      // A picked-up Boomerang goes: my own gun back.
      this.power.respawned()
      this._goTo(this._spawnFor(this.pm.myId))
    }
  }

  // --- lifetime numbers for Profile (Game.careerStats) ---

  // Counted in memory; saved when a round ends and when the game closes
  // (never every frame).
  _career(key, n = 1) {
    const c = this.s.bm?.game?.careerStats
    if (!c || !(n > 0)) return
    c[key] = (Number(c[key]) || 0) + n
    this._careerDirty = true
  }

  _saveCareer() {
    const c = this.s.bm?.game?.careerStats
    if (!c || !this._careerDirty) return
    this._careerDirty = false
    saveCareerStats(c)
  }

  // --- the end screen's map vote (PartyModes asks, where it runs) ---

  endRun(dt) {
    this.mapVote.run(dt)
  }

  get voteOn() {
    return this.mapVote.on
  }

  endDone() {
    const w = this.mapVote.done()
    if (w === CUSTOM_MAP ? !!this._custom : !!DM_MAPS[w]) this.mapId = w
  }

  // "Double Kill!" and up, big in the middle for a moment.
  _showStreak(n) {
    const el = this._streakEl
    el.textContent = n === 2 ? t('dmDoubleKill') : n === 3 ? t('dmTripleKill') : t('dmKillStreak', { n })
    el.classList.remove('on')
    void el.offsetWidth
    el.classList.add('on')
  }

  // The bar at the top: time left and my place ("#2 of 8").
  _renderTop() {
    const pm = this.pm
    const show = pm.phase === 'play'
    let key = ''
    let place = ''
    let time = ''
    if (show) {
      const rows = this._boardRows()
      const i = rows.findIndex((r) => r.id === pm.myId)
      const left = Math.max(0, Math.floor(pm.left))
      time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
      place = this.overtime ? t('dmSdTop') : t('dmPlace', { n: i < 0 ? rows.length : i + 1, total: rows.length })
      const goal = this.targetNow()
      if (goal && !this.overtime) place += ` · ${t('dmTargetTop', { n: goal })}`
      key = `${time}|${place}`
    }
    const shield = show && this._safeIds().has(pm.myId) && !this._cam ? t('dmShieldOn') : ''
    const pu = show && !this._cam ? this.power.topText(pm.myId) : ''
    key += `|${shield}|${pu}`
    if (key === this._topKey) return
    this._topKey = key
    // Just under the mode's line at the top (the stats strip covers the
    // very top).
    const line = document.getElementById('build-play-wave-text')
    const box = line && line.getClientRects().length ? line.getBoundingClientRect() : null
    const y = box && box.bottom > 0 ? `${Math.round(box.bottom + 8)}px` : ''
    if (this._topEl.style.top !== y) this._topEl.style.top = y
    this._topEl.classList.toggle('on', show)
    this._topEl.firstChild.textContent = time
    this._topEl.querySelector('span').textContent = place
    const em = this._topEl.querySelector('.dm-top-shield')
    em.textContent = shield
    em.classList.toggle('on', !!shield)
    const pe = this._topEl.querySelector('.dm-top-pu')
    pe.textContent = pu
    pe.classList.toggle('on', !!pu)
  }

  _renderFeed() {
    const pm = this.pm
    // Just under the minimap and its biome label (top right too; on a phone
    // also the ammo count), whatever
    // size it is - it changes size on phones.
    const map = document.getElementById('build-try-map')
    const box = map && map.getClientRects().length ? map.getBoundingClientRect() : null
    const touch = document.body.classList.contains('touch-play-on')
    let top = box && box.bottom > 0 ? `${Math.round(box.bottom + 34)}px` : ''
    let right = ''
    let max = FEED_PHONE
    // Phones: the round buttons fill the right side. Sideways it goes left
    // of the map, under the top buttons; upright under the clock, and under
    // the big message while that's up.
    if (touch && window.innerWidth > window.innerHeight) {
      top = '58px'
      if (box) right = `${Math.round(window.innerWidth - box.left + 8)}px`
    } else if (touch) {
      const msg = document.getElementById('build-play-msg')
      const low = [this._topEl, this.s._msgLeft > 0 ? msg : null].map((el) => el?.getClientRects().length ? el.getBoundingClientRect().bottom : 0)
      const y = Math.round(Math.max(206, ...low) + 8)
      top = `${y}px`
      // (The buttons start 322px from the bottom.)
      max = Math.max(1, Math.min(max, Math.floor((window.innerHeight - 322 - y) / 26)))
    }
    if (this._feedEl.style.top !== top) this._feedEl.style.top = top
    if (this._feedEl.style.right !== right) this._feedEl.style.right = right
    const show = pm.phase === 'play'
    // Streak rewards show here too, for a few seconds (DeathmatchStreaks).
    const news = show ? this.streaks.feedNews() : []
    // ...and the bots' chat lines (DeathmatchBotChat).
    const chat = show ? this.botChat.feedNews() : []
    const key = show ? `${this.feed.map((f) => `${f.n}${f.a?.length ? `+${f.a.join('+')}` : ''}`).join(',')}|${news.map((w) => w.n).join(',')}|${chat.map((l) => l.n).join(',')}|${max}` : ''
    if (key === this._feedKey) return
    this._feedKey = key
    const rows = [...(show ? this.feed : []).map((f) => {
      const row = document.createElement('div')
      const tm = this._teamOf(f.k)
      row.className = `dm-feed-row${f.k === pm.myId || f.v === pm.myId ? ' mine' : ''}${tm ? ` team-${tm}` : ''}`
      // Killer's face and name, what they killed with, the one who died
      // (2026-11-28, Gaymi). Falling off: just their face and "fell".
      const redo = () => { this._feedKey = '' }
      const face = (id) => {
        const img = document.createElement('img')
        img.className = 'dm-feed-face'
        img.alt = ''
        const src = faceIconURL(this._skinOf(id), redo)
        if (src) img.src = src
        else img.style.visibility = 'hidden'
        return img
      }
      const name = (id) => {
        const el = document.createElement('span')
        el.className = 'dm-feed-name'
        el.textContent = pm._name(id)
        return el
      }
      if (f.k === f.v) {
        const txt = document.createElement('span')
        txt.textContent = t(f.w === 'fog' ? 'brFeedFog' : 'dmFeedFell', { b: pm._name(f.v) })
        row.append(face(f.v), txt)
        return row
      }
      const mid = document.createElement('span')
      mid.className = 'dm-feed-weapon'
      const pic = thumbFor(f.w)
      if (pic) {
        const img = document.createElement('img')
        img.src = pic
        img.alt = ''
        mid.append(img)
      } else mid.textContent = f.w === 'trap' ? '⚠' : f.w === 'kart' ? '»' : '›'
      row.append(face(f.k), name(f.k))
      // Assists: "+ Ann" after the killer.
      if (f.a?.length) {
        const as = document.createElement('span')
        as.className = 'dm-feed-assist'
        as.textContent = `+ ${f.a.map((x) => pm._name(x)).join(', ')}`
        row.append(as)
      }
      row.append(mid, name(f.v), face(f.v))
      return row
    }), ...news.map((w) => {
      const row = document.createElement('div')
      const tm = this._teamOf(w.id)
      row.className = `dm-feed-row dm-feed-streak${w.id === pm.myId ? ' mine' : ''}${tm ? ` team-${tm}` : ''}`
      const txt = document.createElement('span')
      txt.textContent = this.streaks.newsText(w)
      row.append(txt)
      return row
    }), ...chat.map((l) => {
      const row = document.createElement('div')
      const tm = this._teamOf(l.id)
      row.className = `dm-feed-row dm-feed-chat${tm ? ` team-${tm}` : ''}`
      row.textContent = this.botChat.text(l)
      return row
    })]
    // A phone: the newest kills, and one line of the rest.
    const kills = show ? this.feed.length : 0
    const rest = rows.slice(kills).slice(-1)
    this._feedEl.replaceChildren(...(touch ? [...rest, ...rows.slice(0, kills).reverse()].slice(0, max).reverse() : rows))
  }

  // Everyone's kills and deaths, best first, while a round's result shows.
  _renderBoard() {
    const pm = this.pm
    // (Not while the Final Kill Cam plays.)
    const show = pm.phase === 'end' && !this.finalCam.on
    this._boardEl.classList.toggle('on', show)
    // (The message line, health bar and thumb buttons were over it.)
    document.body.classList.toggle('dm-board-on', show)
    // The map vote sits under the board (DeathmatchMapVote).
    const vote = this.mapVote.render(show)
    const rows = show ? this._boardRows() : []
    const aw = show ? this._awardList() : []
    const key = `${show ? `${pm.overText || ''}${this._boardTitle()}` : ''}|${show ? this.ranked.boardKey() : ''}|${show ? this.pay.boardKey() : ''}|${rows.map((r) => `${r.id}:${r.k}:${this.assists[r.id] || 0}:${r.d}`).join(',')}|${aw.map((a) => `${a.key}:${a.id}:${a.v}`).join(',')}`
    if (key === this._boardKey) {
      if (vote && vote.parentNode !== this._boardEl) this._boardEl.appendChild(vote)
      return
    }
    this._boardKey = key
    if (!show) return this._boardEl.replaceChildren()
    const line = (cells, cls) => {
      const row = document.createElement('div')
      row.className = cls
      for (const c of cells) {
        const span = document.createElement('span')
        span.textContent = c
        row.appendChild(span)
      }
      return row
    }
    const title = document.createElement('h3')
    title.textContent = this._boardTitle()
    const won = document.createElement('p')
    won.className = 'dm-board-won'
    won.textContent = pm.overText || ''
    this._boardEl.replaceChildren(won, title, line(['', t('dmBoardKills'), t('dmBoardAssists'), t('dmBoardDeaths')], 'dm-board-row dm-board-head'), ...rows.map((r, i) => line([`${i + 1}. ${pm._name(r.id)}`, String(r.k), String(this.assists[r.id] || 0), String(r.d)], `dm-board-row${r.id === pm.myId ? ' mine' : ''}${r.cls ? ` ${r.cls}` : ''}`)))
    // Ranked: tier, RP and this round's change, under the title.
    const rk = this.ranked.boardEl()
    if (rk) title.after(rk)
    // What I earned this round.
    const pay = this.pay.boardEl()
    if (pay) this._boardEl.appendChild(pay)
    if (vote) this._boardEl.appendChild(vote)
    if (!aw.length) return
    // The award cards under the board.
    const cards = document.createElement('div')
    cards.className = 'dm-awards'
    for (const a of aw) {
      const card = document.createElement('div')
      card.className = `dm-award${a.id === pm.myId ? ' mine' : ''}`
      const swatch = document.createElement('b')
      swatch.className = 'dm-award-icon'
      swatch.style.background = AWARDS.find((x) => x[0] === a.key)?.[1] || '#fff'
      card.appendChild(swatch)
      const bits = [['span', 'dm-award-title', t(AWARD_KEYS[a.key][0])], ['span', 'dm-award-name', pm._name(a.id)], ['span', 'dm-award-val', t(AWARD_KEYS[a.key][1], { n: a.v })]]
      for (const [tag, cls, text] of bits) {
        const el = document.createElement(tag)
        el.className = cls
        el.textContent = text
        card.appendChild(el)
      }
      cards.appendChild(card)
    }
    this._boardEl.insertBefore(cards, pay || (vote && vote.parentNode === this._boardEl ? vote : null))
  }

  // The board's rows, best first.
  _boardRows() {
    const own = this.rules?.boardRows?.()
    if (own) return own
    return Object.entries(this._kills()).map(([id, k]) => ({ id, k, d: this.deaths[id] || 0 })).sort((a, b) => b.k - a.k || a.d - b.d)
  }

  _boardTitle() {
    return t('dmBoardTitle')
  }

  // "You win!" rather than "You wins!".
  winText(w) {
    return w === this.pm.myId ? t('dmYouWin') : t('partyPlayerWins', { name: this.pm._name(w) })
  }

  startText() {
    if (this.rules?.startText) return this.rules.startText()
    const line = `${t('dmMapLine', { name: this.mapName() })} · ${t('dmStart', { n: Math.round(this.pm.left / 60) || 5 })}`
    return this.ranked.on ? `${t('rkStartTag')} · ${line}` : line
  }

  hud() {
    const pm = this.pm
    let out = t('dmHudKills', { n: this._kills()[pm.myId] || 0 })
    const lead = this._leader()
    if (lead && lead.n > 0) out += ` · ${pm.leadText('dmHudLeader', lead.id, { n: lead.n })}`
    return this.rules?.hud ? this.rules.hud(out) : out
  }

  // breaking: the arena's blocks break (DeathmatchBlocks), but nothing
  // is ever built on it.
  protects(x, y, z, breaking = false) {
    // (With a gun in hand only its glass does.)
    if (breaking && this.blocks.mayBreak(x, y, z)) return false
    // (A trap's button: hitting it presses it - mineBlock.)
    if (breaking && this.machines.isButton(x, y, z)) return false
    // Builder Wars: you may build in the air of the arena.
    if (!breaking && this.rules?.canBuild?.(x, y, z)) return false
    return this.inBox(x, y, z)
  }

  // Inside the arena's box (its blocks and the air over them)?
  inBox(x, y, z) {
    const pm = this.pm
    const half = this.map.half
    if (!pm.home || y < DM_Y - 2 || y > DM_Y + this.map.wallH + 6) return false
    return Math.abs(x - Math.floor(pm.home.x)) <= half + 2 && Math.abs(z - Math.floor(pm.home.z)) <= half + 2
  }

  // Broken by hand (BuildTryMode digging): true when it's the arena's.
  mineBlock(x, y, z) {
    if (this.machines.hitAt(x, y, z)) return true
    return this.blocks.mine(x, y, z)
  }

  snap() {
    const out = (id) => this.pm._out(id)
    const hp = {}
    for (const [id, n] of this.hp) hp[out(id)] = Math.round(n)
    const de = {}
    for (const [id, n] of Object.entries(this.deaths)) de[out(id)] = n
    const as = {}
    for (const [id, n] of Object.entries(this.assists)) as[out(id)] = n
    if (this.mapId === CUSTOM_MAP) this._shareArena()
    const aw = this._awardList()
    return { mp: this.mapId, ...(this._arenaRef && this.mapId === CUSTOM_MAP ? { ca: this._arenaRef } : {}), sp: [...this._safeIds()].map(out).join(','), ...(aw.length ? { aw: aw.map((a) => `${a.key},${out(a.id)},${a.v}`).join(';') } : {}), vr: this.mode, ot: this.overtime ? 1 : 0, vx: this.rules?.snap?.(out) || null, hp, de, kn: this.feedN, kf: this.feed.map((f) => `${f.n},${out(f.k)},${out(f.v)}`).join(';'), kw: this.feed.map((f) => f.w || '').join(';'), ka: this.feed.map((f) => (f.a || []).map(out).join('|')).join(';'), as, pg: this.ping.snap(out), bk: this.blocks.snap(), ks: this.streaks.snap(out), gk: this.hook.snap(out), mv: this.mapVote.snap(), ...this.power.snap(out), ...this.botChat.snap(out), rk: this.ranked.snap(), rm: this.roundMin, kt: this.killTarget, po: this.powerOn ? 1 : 0, tw: this.night.snap(), lo: this.loadout.snap(out), ...(this.machines.on ? { mx: this.machines.snap() } : {}), ...(this.karts.on ? { kq: this.karts.snap(out) } : {}) }
  }

  apply(d) {
    const ok = (id) => /^(?:b\d{1,4}|[A-Za-z0-9]{4,40}|me)$/.test(id)
    if (typeof d.mp === 'string' && DM_MAPS[d.mp]) this.mapId = d.mp
    else if (d.mp === CUSTOM_MAP && d.ca && typeof d.ca === 'object') this._loadArena(d.ca)
    if (typeof d.vr === 'string') this._useMode(d.vr)
    if (!this.pm.runs) this.overtime = d.ot === 1
    if (d.vx && typeof d.vx === 'object') this.rules?.apply?.(d.vx)
    if (d.hp && typeof d.hp === 'object') this.hp = new Map(Object.entries(d.hp).filter(([id, n]) => ok(id) && Number.isFinite(n)))
    if (d.de && typeof d.de === 'object') this.deaths = Object.fromEntries(Object.entries(d.de).filter(([id, n]) => ok(id) && Number.isFinite(n)))
    if (Number.isFinite(d.kn)) this.feedN = d.kn
    if (!this.pm.runs) {
      this._safe = new Set(typeof d.sp === 'string' && d.sp ? d.sp.split(',').filter(ok) : [])
      this._aw = typeof d.aw === 'string' ? d.aw.split(';').map((r) => r.split(',')).filter((a) => a.length === 3 && AWARD_KEYS[a[0]] && ok(a[1])).slice(0, 3).map(([key, id, v]) => ({ key, id, v: Math.max(0, Math.round(Number(v) || 0)) })) : null
    }
    if (!this.pm.runs) this.blocks.apply(d.bk)
    if (!this.pm.runs) this.streaks.apply(d.ks, ok)
    if (!this.pm.runs) this.hook.apply(d.gk, ok)
    if (!this.pm.runs) this.mapVote.apply(d.mv)
    if (!this.pm.runs) this.power.apply(d, ok)
    if (!this.pm.runs) this.ping.apply(d.pg, ok)
    if (!this.pm.runs) {
      this.botChat.apply(d, ok)
      // The host's round settings (kept if this screen becomes the host).
      this.ranked.apply(d.rk)
      if (d.rm !== undefined) this.roundMin = dmRoundMin(d.rm)
      if (d.kt !== undefined) this.killTarget = dmKillTarget(d.kt)
      if (d.po !== undefined) this.powerOn = d.po !== 0
      this.night.apply(d.tw)
      this.loadout.apply(d.lo, ok)
      this.machines.apply(d.mx)
      // (Karts are `kq`: they used `ka` too until 2026-12-06 and wiped out
      // the kill feed's assists whenever karts were on.)
      this.karts.apply(d.kq, ok)
    }
    if (d.as && typeof d.as === 'object') this.assists = Object.fromEntries(Object.entries(d.as).filter(([id, n]) => ok(id) && Number.isFinite(n)))
    if (typeof d.kf === 'string') {
      // The weapons line up with the kills (a separate list, so older
      // copies of the game still read the feed).
      const w = typeof d.kw === 'string' ? d.kw.split(';') : []
      // ...and so do the assists ("id|id" each).
      const ka = typeof d.ka === 'string' ? d.ka.split(';') : []
      this.feed = d.kf.split(';').map((s, i) => [...s.split(','), /^[A-Za-z0-9_-]{1,30}$/.test(w[i] || '') ? w[i] : '', i]).filter((p) => p.length === 5 && ok(p[1]) && ok(p[2])).map(([n, k, v, wp, i]) => ({ n: Number(n) || 0, k, v, w: wp, a: (ka[i] || '').split('|').filter(ok).slice(0, ASSIST_N) })).slice(-FEED_N)
    }
  }

  dispose() {
    if (this._cam) this._endCam(false)
    this.rules?.dispose?.()
    for (const m of this._bubbles.values()) {
      this.s.bm.scene.remove(m)
      m.material.dispose()
    }
    this._bubbles.clear()
    this.streaks.dispose()
    this.hook.dispose()
    this.wall.dispose()
    this.power.dispose()
    this.moves.dispose()
    this.ping.dispose()
    this.mapVote.dispose()
    this.finalCam.dispose()
    this.announce.dispose()
    this.night.dispose()
    this.loadout.dispose()
    this._saveCareer()
    this.machines.dispose()
    this.karts.dispose()
    this.blocks.forget()
    this._feedEl.remove()
    this._boardEl.remove()
    document.body.classList.remove('dm-board-on')
    this._camEl.remove()
    this._streakEl.remove()
    this._topEl.remove()
  }
}
