// Deathmatch modes (2026-11-28, Gaymi's idea list: "build all", batch 1 of
// 4). Picked under Game Mode > Deathmatch (settings.dmVariant); the host's
// pick travels with the round (`vr`), so everyone on a server plays the
// same one. Each mode is a small rules object PartyDeathmatch asks at its
// hooks (begin, onKill, onFell, run, botGoal, weaponFor, hitAmount,
// events, draw, timeUp, hud, startText, snap / apply, dispose):
//
// - gunGame (Gun Game, free for all): everyone starts on the first of
//   GG_LADDER's 10 guns; every kill moves you to the next. A kill with the
//   last one (the knife) wins the round straight away. A knife or
//   tomahawk kill sends the one who died back a gun. The game picks your
//   gun (no Switch Weapon). Time up: the furthest along wins.
// - oitc (One in the Chamber, free for all): a pistol with one bullet and
//   a knife; every hit kills. A kill gives a bullet back (up to
//   OITC_MAX). OITC_LIVES lives each; out of lives = out, watching the
//   rest. The last one in wins; time up: the most lives left.
// - killConfirmed (Kill Confirmed, Team Deathmatch only): a kill scores
//   nothing by itself - it drops a tag where they died. Grab an enemy's
//   tag: a point for your team ("Kill confirmed"). Grab your own team's:
//   no point for them ("Kill denied"). Tags go after KC_TAG_LIFE seconds.
//   Bots go for tags close by.
// Batch 2 (2026-11-28, Gaymi's picks):
// - juggernaut (Juggernaut, free for all): the round's first kill makes
//   the killer the Juggernaut - a machine gun (JUG_GUN) and JUG_TAKES of
//   the damage. Kill the Juggernaut to become it. A point for every kill
//   as the Juggernaut and for killing the Juggernaut; first to JUG_WIN.
// - roulette (Sharpshooter Roulette, both Deathmatches): everyone holds
//   the same random gun (RR_GUNS); a new one for everyone every RR_SWAP
//   seconds, with a 3-second warning. Kills score as in Classic.
// - hardpoint (Hardpoint, both Deathmatches): a glowing zone (HP_R
//   blocks round) on walkable floor; a point a second for whoever is
//   alone in it (Team: one team alone). Two sides inside = contested,
//   nobody scores. It moves every HP_MOVE seconds; first to HP_WIN.
// Batch 3 (2026-11-28, Gaymi's picks; all free for all):
// - bounty (Zombie Bounty): the one with the most points is the bounty -
//   they turn zombie green, wear a green diamond and show on everyone's
//   minimap. A kill is a point; killing the bounty is ZB_PTS (the comeback
//   mode). Time up: the most points.
// - sticks (Sticks & Stones): knife and tomahawk only (no Coming Soon
//   guns - Gaymi: not until they say so). Thrown ones hit players too. A
//   swung (close-up) kill takes SS_LOSE point off the victim's score; a
//   thrown kill is just a kill. Kills = score, most wins. (Until 2026-12-28
//   a swung kill wiped the score to 0: whole rounds ended 1-0.)
// - lastBlock (Last Block Standing): blocks never grow back, and after
//   LB_GRACE seconds the floor crumbles from the edges in, a block every
//   LB_STEP seconds, down to LB_MIN from the middle. Shot = respawn as
//   usual; fall into the void = out for the round. The last one in wins;
//   time up: still in first, then kills.
// Batch 4 (2026-11-28, Gaymi's picks; both Deathmatches):
// - builder (Builder Wars): everyone carries BW_START blocks (planks, in
//   the hotbar) and builds cover any time - hold them and right-click
//   (phone: the fire button). A kill gives BW_KILL more (up to BW_MAX).
//   Built blocks break like the map's (by hand) but never grow
//   back; a new round clears them. Bots put up a small wall now and then.
// - lowGrav (Low Gravity): LG_G of the usual gravity - moon jumps, slow
//   falls (bots too). The void still kills.
// - headshots (Headshots Only): a gun hurts only with a head hit; body
//   shots do nothing. Knives and tomahawks hit anywhere. Bots hit less
//   often (HS_BOT_HIT), always to the head.
// Batch 5 (2026-11-28, Gaymi's picks; both Deathmatches):
// - domination (Domination): three zones, A B C, on walkable floor, far
//   apart, new spots every round. Stand in one DOM_CAP seconds (alone; an
//   enemy inside too pauses it) to take it - it stays yours after you
//   leave, until someone else takes it. Each zone you own is a point a
//   second; first to DOM_WIN (Team: per team). Kills score nothing.
// Batch 6 (2026-11-28, Gaymi's picks; both Deathmatches):
// - bonk (Bonk Arena): everyone holds a big toy hammer (the knife's swing,
//   a blocky hammer look - makeHammer). A hit does no damage: it knocks
//   them flying away from you (BK_PUSH out, BK_UP up), harder for every bonk
//   they took since they last fell (BK_COMBO). Knock someone into the void
//   and it's your kill (the last one to bonk them in BK_CREDIT seconds).
//   Falling on your own is a death, nobody's kill. The map's edges crumble
//   to an island BK_MIN blocks from the middle. Most kills wins. No
//   kill-streak rewards (DeathmatchStreaks KS_OFF).
// Batch 9 (2026-11-28): Infected (free for all), VIP (Team only) and
// Snowball Fight (both) - in DeathmatchModesMore.js.
// Nine-ideas batch 4 (2026-11-29): Paint Wars (both) - DeathmatchPaint.js.
// 2026-12-02: Zombie Battle Royale (free for all) - DeathmatchRoyale.js.
// Meshes only, never a light.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { PLAY_WEAPONS } from './PlayWeapons.js'
// Batch 9 lives in its own file (this one is long already).
import { Infected, Vip, SnowballFight } from './DeathmatchModesMore.js'
// Paint Wars (2026-11-29) has its own file too.
import { PaintWars } from './DeathmatchPaint.js'
// Zombie Battle Royale (2026-12-02) too (it builds on Infected).
import { ZombieRoyale } from './DeathmatchRoyale.js'

export const DM_MODES_FFA = ['classic', 'gunGame', 'oitc', 'juggernaut', 'roulette', 'hardpoint', 'bounty', 'sticks', 'lastBlock', 'builder', 'lowGrav', 'headshots', 'domination', 'bonk', 'infected', 'snowball', 'paint', 'royale']
export const DM_MODES_TEAM = ['classic', 'killConfirmed', 'roulette', 'hardpoint', 'builder', 'lowGrav', 'headshots', 'domination', 'bonk', 'vip', 'snowball', 'paint']
export const DM_MODE_IDS = ['classic', 'gunGame', 'oitc', 'killConfirmed', 'juggernaut', 'roulette', 'hardpoint', 'bounty', 'sticks', 'lastBlock', 'builder', 'lowGrav', 'headshots', 'domination', 'bonk', 'infected', 'vip', 'snowball', 'paint', 'royale']
export const GG_LADDER = ['gpmg', 'rifle', 'voidripper', 'shotgun', 'flamethrower', 'awp', 'rocket', 'pistol', 'tomahawk', 'melee']
export const OITC_LIVES = 3
export const OITC_MAX = 3 // bullets you can save up
export const KC_TAG_LIFE = 30
const KC_REACH = 1.3 // blocks from a tag that grab it
const KC_BOT_SEEK = 16 // blocks a bot walks to get a tag
const KC_COLORS = { r: 0xe8443a, b: 0x3a7be8 }
// Guessed numbers (not play-tested): armor, points to win, zone size.
export const JUG_GUN = 'gpmg'
export const JUG_TAKES = 0.25 // share of the damage the Juggernaut takes (4x the health)
export const JUG_WIN = 10
const JUG_COLOR = 0xff5a1a
const JUG_HUNT = 45 // blocks: bots go after the Juggernaut from this far
export const RR_GUNS = ['rifle', 'pistol', 'shotgun', 'awp', 'gpmg', 'voidripper', 'flamethrower', 'rocket', 'tomahawk']
export const RR_SWAP = 30
const RR_WARN = 3
export const HP_R = 4
export const HP_MOVE = 60
export const HP_WIN = 100
const HP_SPREAD = 38 // blocks from the middle the zone can go
const HP_GAP = 20 // a new zone at least this far from the last one
const HP_BOTS = 0.7 // share of bots that play the zone (the rest hunt)
// Teams (2026-12-29: whole rounds ended 100-10): the same share of each
// team plays the zone, all of a team that's behind, fewer of one ahead.
const HP_EVEN = 8 // points between the teams that still count as close
const HP_AHEAD = 0.5
const HP_FAR = 20 // this far ahead, its bots leave the zone alone and only hunt
const HP_SPOTS = 24 // spots looked at for one about as far from both teams
const HP_COLORS = { none: 0xffffff, mine: 0x3ad46a, foe: 0xe8443a, both: 0xff9a1a }
// Guessed numbers (not play-tested): bounty points, crumble speed.
export const ZB_PTS = 3 // points for killing the bounty
export const ZB_COLOR = 0x5fd35a
const ZB_HUNT = 45 // blocks: bots go after the bounty from this far
export const SS_GUNS = ['melee', 'tomahawk']
export const SS_LOSE = 1 // points a close-up kill takes off the victim
export const LB_GRACE = 20 // seconds before the floor starts crumbling
export const LB_STEP = 2 // seconds for each block the edge moves in
export const LB_MIN = 6 // the last bit of floor, blocks from the middle
const LB_FX = 8 // crumbling blocks a step that show dust
// Guessed numbers (not play-tested): blocks, gravity, bots' head hits.
export const BW_BLOCK = 'planks'
export const BW_START = 20
export const BW_KILL = 5
export const BW_MAX = 40
const BW_TOP = 12 // blocks over the floor you can build up to
const BW_CAP = 600 // built blocks in the whole arena at most
const BW_BOT_CHANCE = 0.12 // a bot's shot that also puts up a wall
const BW_BOT_WALL = 6 // blocks a bot's wall takes (3 wide, 2 high)
export const LG_G = 0.33 // share of the usual gravity (about 3x the jump)
export const HS_BOT_HIT = 0.35 // share of a bot's hits that still land
const HS_BOT_DMG = 1.5 // a bot's hit is a headshot (PartyDeathmatch HEAD_MULT)
const HS_TELL_MS = 4000 // the "body shot" note at most this often
export const DOM_R = 3.5 // zone radius, blocks
export const DOM_CAP = 5 // seconds alone in a zone to take it
export const DOM_WIN = 200
const DOM_LETTERS = ['A', 'B', 'C']
const DOM_SPREAD = 44 // blocks from the middle a zone can go
const DOM_GAPS = [30, 24, 18, 12] // zones this far apart (tried in order)
const DOM_BOTS = 0.7 // share of bots that play the zones (the rest hunt)
const DOM_REPICK = 8 // seconds before a bot thinks again about which zone
export const BK_PUSH = 13 // blocks a second a bonk throws you (guess)
export const BK_UP = 6.5 // ...and up (guess)
export const BK_COMBO = 0.25 // each bonk you took since you last fell: this much harder
const BK_COMBO_MAX = 10 // ...up to this many
export const BK_GRACE = 8 // seconds before the edges start to crumble
export const BK_STEP = 1.5 // seconds for each block they move in
export const BK_MIN = 13 // the island left, blocks from the middle
const BK_BOT_NEAR = 9 // blocks: a bot this close goes round to the inner side
export const BK_CREDIT = 8 // seconds a bonk still counts when they fall (guess)
const BK_DECAY = 3 // how fast a knock slows down
const BK_BOT_REST = 0.5 // extra seconds between a bot's swings
export const okId = (id) => /^(?:b\d{1,4}|[A-Za-z0-9]{4,40}|me)$/.test(id)

// The mode a Deathmatch (team or not) plays: its own pick if it fits,
// else Classic.
export function dmModeFor(v, team) {
  const list = team ? DM_MODES_TEAM : DM_MODES_FFA
  return list.includes(v) ? v : 'classic'
}

export function makeDmRules(mode, d) {
  if (mode === 'gunGame') return new GunGame(d)
  if (mode === 'oitc') return new OneInTheChamber(d)
  if (mode === 'killConfirmed') return new KillConfirmed(d)
  if (mode === 'juggernaut') return new Juggernaut(d)
  if (mode === 'roulette') return new Roulette(d)
  if (mode === 'hardpoint') return new Hardpoint(d)
  if (mode === 'bounty') return new ZombieBounty(d)
  if (mode === 'sticks') return new SticksStones(d)
  if (mode === 'lastBlock') return new LastBlock(d)
  if (mode === 'builder') return new BuilderWars(d)
  if (mode === 'lowGrav') return new LowGravity(d)
  if (mode === 'headshots') return new HeadshotsOnly(d)
  if (mode === 'domination') return new Domination(d)
  if (mode === 'bonk') return new BonkArena(d)
  if (mode === 'infected') return new Infected(d)
  if (mode === 'vip') return new Vip(d)
  if (mode === 'snowball') return new SnowballFight(d)
  if (mode === 'paint') return new PaintWars(d)
  if (mode === 'royale') return new ZombieRoyale(d)
  return null
}

// A gun's name ("Rifle"), for the messages.
function gunName(d, id) {
  const own = d.rules?.gunName?.(id)
  if (own) return own
  const key = d.s.bm.game?.weapons?.getSummary?.().find((w) => w.id === id)?.nameKey
  return key ? t(key) : id
}

// The id with the biggest [main, then tiebreak] (or 'tie').
export function bestOf(ids, val) {
  let best = ''
  let top = null
  let tie = false
  for (const id of ids) {
    const v = val(id)
    if (!top || v[0] > top[0] || (v[0] === top[0] && v[1] > top[1])) {
      top = v
      best = id
      tie = false
    } else if (v[0] === top[0] && v[1] === top[1]) tie = true
  }
  return tie || !best ? 'tie' : best
}

export function mapLine(d, rest) {
  const line = `${t('dmMapLine', { name: d.mapName() })} · ${rest}`
  const tm = d.teams && d.pm.myTeam
  return tm ? `${line} · ${t('partyYourTeam', { team: t(tm === 'b' ? 'partyBlue' : 'partyRed') })}` : line
}

export function ding() {
  try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
}

// --- Gun Game ---

class GunGame {
  constructor(d) {
    this.d = d
    this.lvl = {}
    this.lockGun = true
    this._shownLvl = -1
  }

  _lvl(id) {
    return Math.max(0, Math.min(GG_LADDER.length - 1, this.lvl[id] || 0))
  }

  begin(people) {
    this.lvl = {}
    for (const p of people) this.lvl[p.id] = 0
    this._shownLvl = -1
  }

  rename(a, b) {
    if (this.lvl[a] === undefined) return
    this.lvl[b] = this.lvl[a]
    delete this.lvl[a]
  }

  weaponFor(id) {
    return GG_LADDER[this._lvl(id)]
  }

  onKill(id, by) {
    const used = this.weaponFor(by)
    const at = this._lvl(by)
    // A knife (or tomahawk) kill: they go back a gun.
    if (PLAY_WEAPONS[used]?.melee) this.lvl[id] = Math.max(0, this._lvl(id) - 1)
    if (at >= GG_LADDER.length - 1) {
      this.d.pm._end(by)
      return
    }
    this.lvl[by] = at + 1
  }

  // Time up: the furthest along wins (then the most kills).
  timeUp() {
    const k = this.d._kills()
    let best = ''
    let top = null
    let tie = false
    for (const id of Object.keys(k)) {
      const v = [this._lvl(id), k[id] || 0]
      if (!top || v[0] > top[0] || (v[0] === top[0] && v[1] > top[1])) {
        top = v
        best = id
        tie = false
      } else if (v[0] === top[0] && v[1] === top[1]) tie = true
    }
    this.d.pm._end(tie || !best ? 'tie' : best)
  }

  // My gun is the one my place on the ladder says.
  events() {
    const d = this.d
    const pm = d.pm
    if (pm.phase !== 'play') return
    const me = pm.myId
    const n = this._lvl(me)
    const want = GG_LADDER[n]
    if (d.s.weaponId !== want) d.s.forceWeapon?.(want)
    if (n === this._shownLvl) return
    if (this._shownLvl >= 0) {
      if (n > this._shownLvl) {
        d.s._message(n === GG_LADDER.length - 1 ? t('ggLastGun') : t('ggNextGun', { gun: gunName(d, want) }), 2)
      } else d.s._message(t('ggDemoted', { n: n + 1 }), 2)
    }
    this._shownLvl = n
    d.s._renderHud()
  }

  hud() {
    const d = this.d
    const me = d.pm.myId
    const n = this._lvl(me)
    return `${t('dmModeGunGame')} · ${t('ggHud', { n: n + 1, max: GG_LADDER.length, gun: gunName(d, GG_LADDER[n]) })}`
  }

  startText() {
    return `${t('dmMapLine', { name: this.d.mapName() })} · ${t('ggStart', { max: GG_LADDER.length })}`
  }

  // The board: furthest along first; the kills column shows the gun
  // number too.
  boardRows() {
    const k = this.d._kills()
    return Object.entries(k).map(([id, n]) => ({ id, k: `${n} (${t('ggBoardGun', { n: this._lvl(id) + 1 })})`, d: this.d.deaths[id] || 0, lv: this._lvl(id), kn: n })).sort((a, b) => b.lv - a.lv || b.kn - a.kn || a.d - b.d)
  }

  snap(out) {
    const gl = {}
    for (const [id, n] of Object.entries(this.lvl)) gl[out(id)] = n
    return { gl }
  }

  apply(x) {
    if (x?.gl && typeof x.gl === 'object') this.lvl = Object.fromEntries(Object.entries(x.gl).filter(([id, n]) => okId(id) && Number.isFinite(n)))
  }
}

// --- One in the Chamber ---

class OneInTheChamber {
  constructor(d) {
    this.d = d
    this.out = new Set()
    this.ammo = {} // bots' bullets (where it runs)
    this.lockGun = true
    this.noEndlessAmmo = true
    this.myBullets = 1
    this._myDeaths = 0
    this._seenFeed = 0
  }

  begin(people) {
    this.out.clear()
    this.ammo = {}
    for (const p of people) this.ammo[p.id] = 1
    this.myBullets = 1
    this._myDeaths = 0
    this._seenFeed = this.d.feedN
  }

  rename(a, b) {
    if (this.out.delete(a)) this.out.add(b)
  }

  isOut(id) {
    return this.out.has(id)
  }

  // Every hit kills.
  hitAmount() {
    return 1e6
  }

  weaponFor(id) {
    if (!this.d.pm.bots.has(id)) return null
    return (this.ammo[id] ?? 1) > 0 ? 'pistol' : 'melee'
  }

  onBotFired(b) {
    if (b.w === 'pistol') this.ammo[b.id] = Math.max(0, (this.ammo[b.id] ?? 1) - 1)
  }

  onPlaced(b) {
    this.ammo[b.id] = 1
  }

  _died(id) {
    if ((this.d.deaths[id] || 0) < OITC_LIVES) return
    this.out.add(id)
    this.d.hp.delete(id)
    this.d.prot.delete(id)
  }

  onKill(id, by) {
    if (this.d.pm.bots.has(by)) this.ammo[by] = Math.min(OITC_MAX, (this.ammo[by] ?? 0) + 1)
    this._died(id)
  }

  onFell(id) {
    this._died(id)
  }

  _alive(people) {
    return people.filter((p) => !this.out.has(p.id))
  }

  // The last one in wins.
  run(people) {
    const pm = this.d.pm
    if (pm.phase !== 'play' || people.length < 2) return
    const alive = this._alive(people)
    if (alive.length <= 1) pm._end(alive[0]?.id || 'tie')
  }

  // Out bots wait under the floor, out of sight.
  parkOut(b) {
    if (!this.out.has(b.id)) return false
    const h = this.d.pm.home
    b.x = b.tx = h.x
    b.z = b.tz = h.z
    b.y = b.ty = h.y - 31
    b.vy = 0
    return true
  }

  timeUp() {
    const d = this.d
    const k = d._kills()
    let best = ''
    let top = null
    let tie = false
    for (const id of Object.keys(k)) {
      const v = [this.out.has(id) ? 0 : OITC_LIVES - (d.deaths[id] || 0), k[id] || 0]
      if (!top || v[0] > top[0] || (v[0] === top[0] && v[1] > top[1])) {
        top = v
        best = id
        tie = false
      } else if (v[0] === top[0] && v[1] === top[1]) tie = true
    }
    d.pm._end(tie || !best ? 'tie' : best)
  }

  // My pistol holds my bullets; none left: the knife.
  events() {
    const d = this.d
    const pm = d.pm
    const s = d.s
    if (pm.phase !== 'play') return
    const me = pm.myId
    const deaths = d.deaths[me] || 0
    if (deaths > this._myDeaths) this.myBullets = 1
    this._myDeaths = deaths
    if (s.weaponId === 'pistol' && Number.isFinite(s.mag) && s.mag < this.myBullets) this.myBullets = Math.max(0, s.mag)
    for (const f of d.feed) {
      if (f.n <= this._seenFeed) continue
      if (f.k === me && f.v !== me && !this.out.has(me)) {
        this.myBullets = Math.min(OITC_MAX, this.myBullets + 1)
        s.forceWeapon?.('pistol', this.myBullets, 0)
        s._message(t('oitcBulletBack'), 1.2)
      }
    }
    this._seenFeed = Math.max(this._seenFeed, d.feedN)
    const want = this.myBullets > 0 ? 'pistol' : 'melee'
    if (s.weaponId !== want || (want === 'pistol' && s.mag !== this.myBullets)) s.forceWeapon?.(want, want === 'pistol' ? this.myBullets : null, 0)
  }

  draw() {
    for (const b of this.d.pm.bots.values()) if (b.group) b.group.visible = !this.out.has(b.id)
  }

  hud() {
    const d = this.d
    const pm = d.pm
    const me = pm.myId
    const lives = this.out.has(me) ? 0 : OITC_LIVES - (d.deaths[me] || 0)
    const left = this._alive(pm._people()).length
    return `${t('dmModeOitc')} · ${t('oitcHud', { b: this.out.has(me) ? 0 : this.myBullets, l: Math.max(0, lives), a: left })}`
  }

  startText() {
    return `${t('dmMapLine', { name: this.d.mapName() })} · ${t('oitcStart', { n: OITC_LIVES })}`
  }

  snap(out) {
    return { ou: [...this.out].map(out) }
  }

  apply(x) {
    if (Array.isArray(x?.ou)) this.out = new Set(x.ou.filter((id) => typeof id === 'string' && okId(id)))
  }
}

// --- Kill Confirmed ---

class KillConfirmed {
  constructor(d) {
    this.d = d
    this.noKillScore = true
    this.tags = [] // { n, x, y, z, tm (the team of the one who died), age }
    this.tagN = 0
    this.picks = [] // { n, by, c (true: confirmed) }
    this.pickN = 0
    this._seen = 0
    this._meshes = new Map()
    this._geo = null
    this._mats = null
  }

  begin() {
    this.tags = []
    this.picks = []
    this._seen = this.pickN
  }

  onKill(id, by, at) {
    if (!at) return
    const tm = this.d._teamOf(id)
    if (!tm) return
    this.tags.push({ n: ++this.tagN, x: at.x, y: at.y, z: at.z, tm, age: 0 })
    this.tags = this.tags.slice(-24)
  }

  run(people, dt) {
    const d = this.d
    const pm = d.pm
    if (pm.phase !== 'play') return
    for (const g of this.tags) g.age += dt
    this.tags = this.tags.filter((g) => {
      if (g.age > KC_TAG_LIFE) return false
      for (const p of people) {
        const tm = d._teamOf(p.id)
        if (!tm || !d.hp.has(p.id) || d.prot.has(p.id)) continue
        if (Math.hypot(p.x - g.x, p.z - g.z) > KC_REACH || Math.abs(p.y - g.y) > 2.2) continue
        const c = tm !== g.tm
        if (c) pm.score[tm] = (pm.score[tm] || 0) + 1
        this.picks.push({ n: ++this.pickN, by: p.id, c })
        this.picks = this.picks.slice(-6)
        return false
      }
      return true
    })
  }

  // A bot walks to a tag close by (an enemy's to score, its own team's to
  // deny it).
  botGoal(b) {
    let best = null
    let bd = KC_BOT_SEEK
    for (const g of this.tags) {
      if (Math.abs(g.y - b.y) > 3) continue
      const dist = Math.hypot(g.x - b.x, g.z - b.z)
      if (dist < bd) {
        bd = dist
        best = g
      }
    }
    return best ? { x: best.x, z: best.z } : null
  }

  events() {
    const pm = this.d.pm
    for (const p of this.picks) {
      if (p.n <= this._seen) continue
      if (p.by === pm.myId) {
        this.d.s._message(t(p.c ? 'kcConfirmed' : 'kcDenied'), 1.5)
        ding()
      }
    }
    this._seen = Math.max(this._seen, this.pickN)
  }

  // The tags: a little team-coloured card spinning over where they died.
  draw(dt) {
    const s = this.d.s
    const B = s.B
    if (!this._geo) {
      this._geo = new THREE.BoxGeometry(0.42 * B, 0.56 * B, 0.08 * B)
      this._mats = Object.fromEntries(Object.entries(KC_COLORS).map(([k, c]) => [k, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.6 })]))
    }
    const live = new Set()
    const now = performance.now() / 1000
    for (const g of this.tags) {
      live.add(g.n)
      let m = this._meshes.get(g.n)
      if (!m) {
        m = new THREE.Mesh(this._geo, this._mats[g.tm] || this._mats.r)
        m.userData.dmTag = true
        s.bm.scene.add(m)
        this._meshes.set(g.n, m)
      }
      m.position.set(g.x * B, (g.y + 0.9 + Math.sin(now * 3 + g.n) * 0.12) * B, g.z * B)
      m.rotation.y += (dt || 0.016) * 2.4
    }
    for (const [n, m] of this._meshes) {
      if (live.has(n)) continue
      s.bm.scene.remove(m)
      this._meshes.delete(n)
    }
  }

  hud(base) {
    return `${t('dmModeKillConfirmed')} · ${base}`
  }

  startText() {
    const d = this.d
    const tm = d.pm.myTeam
    return `${t('dmMapLine', { name: d.mapName() })} · ${t('kcStart', { n: Math.round(d.pm.left / 60) || 5, size: d.size, team: t(tm === 'b' ? 'partyBlue' : 'partyRed') })}`
  }

  snap() {
    const r = (v) => Math.round(v * 10) / 10
    return { tg: this.tags.map((g) => `${g.n},${r(g.x)},${r(g.y)},${r(g.z)},${g.tm}`).join(';'), pk: this.picks.map((p) => `${p.n},${this.d.pm._out(p.by)},${p.c ? 1 : 0}`).join(';'), pn: this.pickN }
  }

  apply(x) {
    if (typeof x?.tg === 'string') {
      this.tags = x.tg.split(';').map((s) => s.split(',')).filter((a) => a.length === 5 && (a[4] === 'r' || a[4] === 'b')).map(([n, gx, gy, gz, tm]) => ({ n: Number(n) || 0, x: Number(gx) || 0, y: Number(gy) || 0, z: Number(gz) || 0, tm, age: 0 })).slice(-24)
    }
    if (typeof x?.pk === 'string') {
      this.picks = x.pk.split(';').map((s) => s.split(',')).filter((a) => a.length === 3 && okId(a[1])).map(([n, by, c]) => ({ n: Number(n) || 0, by, c: c === '1' })).slice(-6)
    }
    if (Number.isFinite(x?.pn)) this.pickN = x.pn
  }

  dispose() {
    for (const m of this._meshes.values()) this.d.s.bm.scene.remove(m)
    this._meshes.clear()
    this._geo?.dispose()
    if (this._mats) for (const m of Object.values(this._mats)) m.dispose()
  }
}

// --- Juggernaut ---

class Juggernaut {
  constructor(d) {
    this.d = d
    this.jug = ''
    this.pts = {}
    this._shown = ''
    this._prev = '' // my own gun while I'm the Juggernaut
  }

  // Only the Juggernaut can't switch guns.
  get lockGun() {
    return !!this.jug && this.jug === this.d.pm.myId
  }

  begin(people) {
    this.jug = ''
    this.pts = {}
    for (const p of people) this.pts[p.id] = 0
  }

  rename(a, b) {
    if (this.jug === a) this.jug = b
    if (this.pts[a] === undefined) return
    this.pts[b] = (this.pts[b] || 0) + this.pts[a]
    delete this.pts[a]
  }

  // The Juggernaut takes a quarter of the damage.
  hitAmount(amount, by, id) {
    return id && id === this.jug ? amount * JUG_TAKES : amount
  }

  weaponFor(id) {
    return id === this.jug ? JUG_GUN : null
  }

  _point(id) {
    this.pts[id] = (this.pts[id] || 0) + 1
    if (this.pts[id] >= JUG_WIN) this.d.pm._end(id)
  }

  _become(id) {
    this.jug = id
    this.d.hp.set(id, this.d.plainHpFor(id))
  }

  onKill(id, by) {
    if (!this.jug || id === this.jug) {
      this._become(by)
      this._point(by)
    } else if (by === this.jug) this._point(by)
  }

  onFell(id) {
    if (id === this.jug) this.jug = ''
  }

  run(people) {
    if (this.jug && !people.some((p) => p.id === this.jug)) this.jug = ''
  }

  // Bots go after the Juggernaut (it walks its own way).
  botGoal(b, people) {
    const d = this.d
    if (!this.jug || b.id === this.jug || !d.hp.has(this.jug)) return null
    const j = people.find((p) => p.id === this.jug)
    if (!j) return null
    const dist = Math.hypot(j.x - b.x, j.z - b.z)
    if (dist < 12 || dist > JUG_HUNT) return null
    return d._navStep(b, j, d.pm._dt || 1 / 60) || j
  }

  markColor(id) {
    return id === this.jug ? JUG_COLOR : null
  }

  timeUp() {
    const k = this.d._kills()
    this.d.pm._end(bestOf(Object.keys(k), (id) => [this.pts[id] || 0, k[id] || 0]))
  }

  // My gun: the machine gun while I'm the Juggernaut, then my own back.
  events() {
    const d = this.d
    const pm = d.pm
    const s = d.s
    const me = pm.myId
    const am = pm.phase === 'play' && this.jug === me
    if (am && s.weaponId !== JUG_GUN) {
      this._prev = s.weaponId
      s.forceWeapon?.(JUG_GUN)
    } else if (!am && this._prev) {
      const prev = this._prev
      this._prev = ''
      if (s.weaponId === JUG_GUN) s.forceWeapon?.(prev)
    }
    if (pm.phase !== 'play' || this.jug === this._shown) return
    this._shown = this.jug
    if (!this.jug) return
    s._message(am ? t('jugYou') : t('jugNew', { name: pm._name(this.jug) }), 2)
    ding()
    s._renderHud()
  }

  hud() {
    const d = this.d
    const me = d.pm.myId
    return `${t('dmModeJuggernaut')} · ${t('jugHud', { p: this.pts[me] || 0, n: JUG_WIN, name: this.jug ? d.pm._name(this.jug) : t('jugNone') })}`
  }

  startText() {
    return mapLine(this.d, t('jugStart', { n: JUG_WIN }))
  }

  boardRows() {
    const d = this.d
    const k = d._kills()
    return Object.entries(k).map(([id, n]) => ({ id, k: `${n} (${t('dmPts', { n: this.pts[id] || 0 })})`, d: d.deaths[id] || 0, p: this.pts[id] || 0, kn: n })).sort((a, b) => b.p - a.p || b.kn - a.kn || a.d - b.d)
  }

  snap(out) {
    const jp = {}
    for (const [id, n] of Object.entries(this.pts)) jp[out(id)] = n
    return { jg: this.jug ? out(this.jug) : '', jp }
  }

  apply(x) {
    if (typeof x?.jg === 'string' && (x.jg === '' || okId(x.jg))) this.jug = x.jg
    if (x?.jp && typeof x.jp === 'object') this.pts = Object.fromEntries(Object.entries(x.jp).filter(([id, n]) => okId(id) && Number.isFinite(n)))
  }

  dispose() {
    if (this._prev && this.d.s.weaponId === JUG_GUN) this.d.s.forceWeapon?.(this._prev)
    this._prev = ''
  }
}

// --- Sharpshooter Roulette ---

class Roulette {
  constructor(d) {
    this.d = d
    this.lockGun = true
    this.gun = RR_GUNS[0]
    this.left = RR_SWAP
    this.n = 0
    this._shownN = -1
    this._warned = 0
  }

  _pick() {
    const others = RR_GUNS.filter((g) => g !== this.gun)
    this.gun = others[Math.floor(Math.random() * others.length)]
    this.left = RR_SWAP
    this.n++
  }

  begin() {
    this._pick()
  }

  weaponFor() {
    return this.gun
  }

  run(people, dt) {
    if (this.d.pm.phase !== 'play') return
    this.left -= dt
    if (this.left <= 0) this._pick()
  }

  // Everyone holds the round's gun; a warning before it changes.
  events() {
    const d = this.d
    const pm = d.pm
    const s = d.s
    if (pm.phase !== 'play') return
    if (s.weaponId !== this.gun) s.forceWeapon?.(this.gun)
    if (this.n !== this._shownN) {
      if (this._shownN >= 0) {
        s._message(t('rrNew', { gun: gunName(d, this.gun) }), 1.8)
        ding()
      }
      this._shownN = this.n
      this._warned = 0
      s._renderHud()
      return
    }
    const sec = Math.ceil(this.left)
    if (sec <= RR_WARN && sec >= 1 && sec !== this._warned) {
      this._warned = sec
      s._message(t('rrSoon', { n: sec }), 0.9)
      s._renderHud()
    }
  }

  // A guest counts down between syncs.
  draw(dt) {
    if (!this.d.pm.runs && this.d.pm.phase === 'play') this.left = Math.max(0, this.left - (dt || 0))
  }

  hud(base) {
    const gun = t('rrHud', { gun: gunName(this.d, this.gun), n: Math.max(0, Math.ceil(this.left)) })
    return `${t('dmModeRoulette')} · ${gun}${base ? ` · ${base}` : ''}`
  }

  startText() {
    return mapLine(this.d, t('rrStart', { n: RR_SWAP }))
  }

  snap() {
    return { rg: this.gun, rl: Math.round(this.left * 10) / 10, rn: this.n }
  }

  apply(x) {
    if (RR_GUNS.includes(x?.rg)) this.gun = x.rg
    if (Number.isFinite(x?.rl)) this.left = x.rl
    if (Number.isFinite(x?.rn)) this.n = x.rn
  }
}

// --- Hardpoint ---

class Hardpoint {
  constructor(d) {
    this.d = d
    this.noKillScore = true
    this.zone = null // { x, z } from home
    this.zn = 0
    this.left = HP_MOVE
    this.holder = '' // '' nobody, 'c' contested, else an id (Team: 'r' / 'b')
    this.pts = {} // free for all (Team: pm.score)
    this._acc = {}
    this._shownZn = -1
    this._mesh = null
  }

  get team() {
    return !!this.d.teams
  }

  begin(people) {
    this.pts = {}
    this._acc = {}
    if (!this.team) for (const p of people) this.pts[p.id] = 0
    this.holder = ''
    this._move()
  }

  rename(a, b) {
    if (this.holder === a) this.holder = b
    if (this.pts[a] === undefined) return
    this.pts[b] = (this.pts[b] || 0) + this.pts[a]
    delete this.pts[a]
  }

  // A new spot on walkable floor (the bots' ground map), away from the
  // last one; no map yet: one of the map's waypoints.
  _move() {
    const d = this.d
    const half = d.map.half
    const n = half * 2 + 1
    const g = d.pm.home ? d._navGrid() : null
    const last = this.zone
    const ok = (x, z) => {
      if (Math.hypot(x, z) > HP_SPREAD) return false
      if (last && Math.hypot(x - last.x, z - last.z) < HP_GAP) return false
      let walk = 0
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) walk += g[(x + i + half) * n + (z + j + half)] || 0
      return walk >= 7
    }
    let at = null
    if (g) {
      const spots = []
      const want = this.team ? HP_SPOTS : 1
      for (let tries = 0; tries < 400 && spots.length < want; tries++) {
        const x = Math.round((Math.random() * 2 - 1) * HP_SPREAD)
        const z = Math.round((Math.random() * 2 - 1) * HP_SPREAD)
        if (ok(x, z)) spots.push({ x, z })
      }
      // Teams: one of the fairest few, not always the very same middle.
      if (this.team) spots.sort((a, b) => this._unfair(a) - this._unfair(b))
      at = spots[Math.floor(Math.random() * Math.ceil(spots.length / 6))] || null
    }
    if (!at) {
      const ways = d.map.waypoints.filter(([x, z]) => !last || Math.hypot(x - last.x, z - last.z) >= HP_GAP)
      const [x, z] = (ways.length ? ways : d.map.waypoints)[Math.floor(Math.random() * (ways.length || d.map.waypoints.length))]
      at = { x, z }
    }
    this.zone = at
    this.zn++
    this.left = HP_MOVE
  }

  // How much nearer one team's spawn points are to a spot, in blocks.
  _unfair(at) {
    const sp = this.d.map.teamSpawns
    if (!sp?.r?.length || !sp?.b?.length) return 0
    const far = (list) => list.reduce((n, [x, z]) => n + Math.hypot(x - at.x, z - at.z), 0) / list.length
    return Math.abs(far(sp.r) - far(sp.b))
  }

  // Does this bot play the zone? (See HP_EVEN.)
  _goes(b) {
    if (!this.team) return (b.hpGo ??= Math.random() < HP_BOTS)
    const d = this.d
    const tm = d._teamOf(b.id)
    const ids = [...d.pm.bots.keys()].filter((id) => d._teamOf(id) === tm)
    const sc = d.pm.score
    const lead = (sc[tm] || 0) - (sc[tm === 'r' ? 'b' : 'r'] || 0)
    if (lead > HP_FAR) return false
    const share = lead < -HP_EVEN ? 1 : lead > HP_EVEN ? HP_AHEAD : HP_BOTS
    return ids.indexOf(b.id) < Math.max(1, Math.ceil(ids.length * share))
  }

  // The zone's middle in the world.
  where() {
    const h = this.d.pm.home
    if (!h || !this.zone) return null
    // (home.y is where feet stand on the arena floor.)
    return { x: Math.floor(h.x) + this.zone.x + 0.5, z: Math.floor(h.z) + this.zone.z + 0.5, y: h.y }
  }

  _inZone(p, w) {
    return Math.hypot(p.x - w.x, p.z - w.z) <= HP_R && p.y > w.y - 1.5 && p.y < w.y + 4
  }

  _key(id) {
    return this.team ? this.d._teamOf(id) : id
  }

  run(people, dt) {
    const d = this.d
    const pm = d.pm
    if (pm.phase !== 'play') return
    if (!this.zone) this._move()
    this.left -= dt
    if (this.left <= 0) this._move()
    const w = this.where()
    if (!w) return
    const keys = new Set()
    for (const p of people) {
      if (!d.hp.has(p.id) || d.prot.has(p.id) || d.isOut(p.id) || !this._inZone(p, w)) continue
      const k = this._key(p.id)
      if (k) keys.add(k)
    }
    this.holder = keys.size === 0 ? '' : keys.size > 1 ? 'c' : [...keys][0]
    if (!this.holder || this.holder === 'c') return
    const k = this.holder
    this._acc[k] = (this._acc[k] || 0) + dt
    while (this._acc[k] >= 1) {
      this._acc[k] -= 1
      const box = this.team ? pm.score : this.pts
      box[k] = (box[k] || 0) + 1
      if (box[k] >= HP_WIN) return pm._end(k)
    }
  }

  // Most bots walk to the zone and stay in it; the rest hunt.
  botGoal(b) {
    const d = this.d
    const w = this.where()
    if (!w || !this._goes(b)) return null
    if (b.hpZn !== this.zn) {
      b.hpZn = this.zn
      b.hpA = Math.random() * Math.PI * 2
    }
    if (Math.hypot(w.x - b.x, w.z - b.z) > HP_R - 1) return d._navStep(b, { id: `hp${this.zn}`, x: w.x, z: w.z }, d.pm._dt || 1 / 60) || w
    return { x: w.x + Math.cos(b.hpA) * 1.8, z: w.z + Math.sin(b.hpA) * 1.8 }
  }

  _mine(k) {
    const pm = this.d.pm
    return this.team ? k === pm.myTeam : k === pm.myId
  }

  _state() {
    if (!this.holder) return 'none'
    if (this.holder === 'c') return 'both'
    return this._mine(this.holder) ? 'mine' : 'foe'
  }

  timeUp() {
    const pm = this.d.pm
    if (this.team) {
      const r = pm.score.r || 0
      const b = pm.score.b || 0
      return pm._end(r === b ? 'tie' : r > b ? 'r' : 'b')
    }
    const k = this.d._kills()
    pm._end(bestOf(Object.keys(k), (id) => [this.pts[id] || 0, k[id] || 0]))
  }

  events() {
    const d = this.d
    if (d.pm.phase !== 'play' || this.zn === this._shownZn) return
    if (this._shownZn >= 0) {
      d.s._message(t('hpMoved'), 1.8)
      ding()
    }
    this._shownZn = this.zn
  }

  // The zone: a glowing ring on the floor and a see-through wall round it,
  // coloured by who holds it.
  draw(dt) {
    const d = this.d
    const s = d.s
    const B = s.B
    if (!d.pm.runs && d.pm.phase === 'play') this.left = Math.max(0, this.left - (dt || 0))
    const w = d.pm.phase === 'play' || d.pm.phase === 'end' ? this.where() : null
    if (!w) {
      if (this._mesh) this._mesh.visible = false
      return
    }
    if (!this._mesh) {
      const g = new THREE.Group()
      this._wallMat = new THREE.MeshBasicMaterial({ color: HP_COLORS.none, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })
      this._ringMat = new THREE.MeshBasicMaterial({ color: HP_COLORS.none, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
      this._wallGeo = new THREE.CylinderGeometry(HP_R * B, HP_R * B, 3 * B, 40, 1, true)
      this._ringGeo = new THREE.RingGeometry((HP_R - 0.35) * B, HP_R * B, 48)
      const wall = new THREE.Mesh(this._wallGeo, this._wallMat)
      wall.position.y = 1.5 * B
      const ring = new THREE.Mesh(this._ringGeo, this._ringMat)
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 0.06 * B
      g.add(wall, ring)
      g.userData.dmZone = true
      s.bm.scene.add(g)
      this._mesh = g
    }
    const c = HP_COLORS[this._state()]
    this._wallMat.color.setHex(c)
    this._ringMat.color.setHex(c)
    this._wallMat.opacity = 0.14 + Math.sin(performance.now() / 300) * 0.05
    this._mesh.visible = true
    this._mesh.position.set(w.x * B, w.y * B, w.z * B)
  }

  mapDots() {
    const w = this.d.pm.phase === 'play' ? this.where() : null
    return w ? [{ x: w.x, z: w.z, color: HP_COLORS[this._state()], r: 2 }] : []
  }

  hud(base) {
    const d = this.d
    const pm = d.pm
    const st = this._state()
    const bits = [t('dmModeHardpoint')]
    if (this.team) bits.push(base)
    else bits.push(t('hpHud', { p: this.pts[pm.myId] || 0, n: HP_WIN }))
    bits.push(t('hpMoves', { s: Math.max(0, Math.ceil(this.left)) }))
    if (st !== 'none') bits.push(t(st === 'mine' ? 'hpYours' : st === 'both' ? 'hpContested' : 'hpEnemy'))
    return bits.filter(Boolean).join(' · ')
  }

  startText() {
    return mapLine(this.d, t('hpStart', { n: HP_WIN, m: HP_MOVE }))
  }

  boardRows() {
    if (this.team) return null
    const d = this.d
    const k = d._kills()
    return Object.entries(k).map(([id, n]) => ({ id, k: `${n} (${t('dmPts', { n: this.pts[id] || 0 })})`, d: d.deaths[id] || 0, p: this.pts[id] || 0, kn: n })).sort((a, b) => b.p - a.p || b.kn - a.kn || a.d - b.d)
  }

  snap(out) {
    const hs = {}
    for (const [id, n] of Object.entries(this.pts)) hs[out(id)] = n
    const h = this.holder
    return { hz: this.zone ? `${this.zone.x},${this.zone.z}` : '', hn: this.zn, hl: Math.round(this.left * 10) / 10, hh: !h || h === 'c' || this.team ? h : out(h), hs }
  }

  apply(x) {
    if (typeof x?.hz === 'string') {
      const [zx, zz] = x.hz.split(',').map(Number)
      this.zone = x.hz && Number.isFinite(zx) && Number.isFinite(zz) ? { x: zx, z: zz } : null
    }
    if (Number.isFinite(x?.hn)) this.zn = x.hn
    if (Number.isFinite(x?.hl)) this.left = x.hl
    if (typeof x?.hh === 'string' && (['', 'c', 'r', 'b'].includes(x.hh) || okId(x.hh))) this.holder = x.hh
    if (x?.hs && typeof x.hs === 'object') this.pts = Object.fromEntries(Object.entries(x.hs).filter(([id, n]) => okId(id) && Number.isFinite(n)))
  }

  dispose() {
    if (this._mesh) this.d.s.bm.scene.remove(this._mesh)
    this._mesh = null
    this._wallGeo?.dispose()
    this._ringGeo?.dispose()
    this._wallMat?.dispose()
    this._ringMat?.dispose()
  }
}

// --- Domination ---

// A letter on a see-through sprite, for over a zone.
function letterSprite(ch, B) {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const ctx = c.getContext('2d')
  ctx.font = 'bold 46px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 6
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)'
  ctx.strokeText(ch, 32, 34)
  ctx.fillStyle = '#fff'
  ctx.fillText(ch, 32, 34)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
  sprite.scale.set(1.4 * B, 1.4 * B, 1)
  return sprite
}

class Domination {
  constructor(d) {
    this.d = d
    this.noKillScore = true
    // { x, z } from home, owner ('' nobody; else an id, Team: 'r' / 'b'),
    // by (who is taking it), prog (seconds of DOM_CAP), in ('' / 'c' / a key).
    this.zones = []
    this.pts = {} // free for all (Team: pm.score)
    this._acc = 0
    this._shown = null // owners last shown (for the "taken" messages)
    this._meshes = []
  }

  get team() {
    return !!this.d.teams
  }

  begin(people) {
    this.pts = {}
    this._acc = 0
    if (!this.team) for (const p of people) this.pts[p.id] = 0
    this.zones = []
    this._shown = null
    if (this.d.pm.home) this._place()
  }

  rename(a, b) {
    for (const z of this.zones) {
      if (z.owner === a) z.owner = b
      if (z.by === a) z.by = b
    }
    if (this.pts[a] === undefined) return
    this.pts[b] = (this.pts[b] || 0) + this.pts[a]
    delete this.pts[a]
  }

  // Three spots on walkable floor (the bots' ground map), as far apart as
  // the map allows; no map: the map's waypoints.
  _place() {
    const d = this.d
    const half = d.map.half
    const n = half * 2 + 1
    const g = d.pm.home ? d._navGrid() : null
    const walk = (x, z) => {
      if (!g || Math.hypot(x, z) > DOM_SPREAD) return false
      let w = 0
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) w += g[(x + i + half) * n + (z + j + half)] || 0
      return w >= 7
    }
    const spots = []
    if (g) {
      for (let tries = 0; tries < 1500; tries++) {
        const x = Math.round((Math.random() * 2 - 1) * DOM_SPREAD)
        const z = Math.round((Math.random() * 2 - 1) * DOM_SPREAD)
        if (walk(x, z)) spots.push({ x, z })
        if (spots.length >= 300) break
      }
    }
    let picked = null
    for (const gap of DOM_GAPS) {
      for (let tries = 0; tries < 60 && !picked; tries++) {
        const out = []
        for (const sp of [...spots].sort(() => Math.random() - 0.5)) {
          if (out.every((o) => Math.hypot(o.x - sp.x, o.z - sp.z) >= gap)) out.push(sp)
          if (out.length === 3) break
        }
        if (out.length === 3) picked = out
      }
      if (picked) break
    }
    if (!picked) {
      const ways = [...d.map.waypoints].sort(() => Math.random() - 0.5)
      picked = []
      for (let i = 0; i < 3; i++) {
        const [x, z] = ways[i % ways.length] || [0, 0]
        picked.push({ x, z })
      }
    }
    // A, B, C from one side to the other (B is the middle one).
    const span = (k) => Math.max(...picked.map((q) => q[k])) - Math.min(...picked.map((q) => q[k]))
    const ax = span('x') >= span('z') ? 'x' : 'z'
    picked.sort((a, b) => a[ax] - b[ax])
    this.zones = picked.map(({ x, z }) => ({ x, z, owner: '', by: '', prog: 0, in: '' }))
  }

  // A zone's middle in the world.
  where(z) {
    const h = this.d.pm.home
    if (!h || !z) return null
    return { x: Math.floor(h.x) + z.x + 0.5, z: Math.floor(h.z) + z.z + 0.5, y: h.y }
  }

  _inZone(p, w) {
    return Math.hypot(p.x - w.x, p.z - w.z) <= DOM_R && p.y > w.y - 1.5 && p.y < w.y + 4
  }

  _key(id) {
    return this.team ? this.d._teamOf(id) : id
  }

  run(people, dt) {
    const d = this.d
    const pm = d.pm
    if (pm.phase !== 'play') return
    if (!this.zones.length) this._place()
    for (const z of this.zones) {
      const w = this.where(z)
      if (!w) continue
      const keys = new Set()
      for (const p of people) {
        if (!d.hp.has(p.id) || d.prot.has(p.id) || d.isOut(p.id) || !this._inZone(p, w)) continue
        const k = this._key(p.id)
        if (k) keys.add(k)
      }
      z.in = keys.size === 0 ? '' : keys.size > 1 ? 'c' : [...keys][0]
      if (z.in === 'c') continue // contested: frozen
      if (!z.in) {
        // Nobody: a half-taken zone slips back.
        z.prog = Math.max(0, z.prog - dt * 0.5)
        if (!z.prog) z.by = ''
        continue
      }
      if (z.in === z.owner) {
        z.prog = 0
        z.by = ''
        continue
      }
      if (z.by !== z.in) {
        z.by = z.in
        z.prog = 0
      }
      z.prog += dt
      if (z.prog >= DOM_CAP) {
        z.owner = z.in
        z.by = ''
        z.prog = 0
      }
    }
    this._acc += dt
    while (this._acc >= 1) {
      this._acc -= 1
      const box = this.team ? pm.score : this.pts
      for (const z of this.zones) if (z.owner) box[z.owner] = (box[z.owner] || 0) + 1
      for (const z of this.zones) if (z.owner && box[z.owner] >= DOM_WIN) return pm._end(z.owner)
    }
  }

  // Most bots go for the nearest zone they don't own (none left: guard
  // one they do); the rest hunt.
  botGoal(b) {
    const d = this.d
    if (b.domGo === undefined) b.domGo = Math.random() < DOM_BOTS
    if (!b.domGo || !this.zones.length) return null
    const k = this._key(b.id)
    const dt = d.pm._dt || 1 / 60
    b.domT = (b.domT || 0) - dt
    let z = this.zones[b.domZ]
    if (!z || b.domT <= 0 || (z.owner === k && this.zones.some((q) => q.owner !== k))) {
      let best = -1
      let bd = Infinity
      const free = this.zones.some((q) => q.owner !== k)
      this.zones.forEach((q, i) => {
        if (free && q.owner === k) return
        const w = this.where(q)
        const dist = w ? Math.hypot(w.x - b.x, w.z - b.z) + Math.random() * 12 : Infinity
        if (dist < bd) {
          bd = dist
          best = i
        }
      })
      b.domZ = best
      b.domT = DOM_REPICK
      b.domA = Math.random() * Math.PI * 2
      z = this.zones[best]
    }
    const w = this.where(z)
    if (!w) return null
    if (Math.hypot(w.x - b.x, w.z - b.z) > DOM_R - 1) return d._navStep(b, { id: `dom${b.domZ}`, x: w.x, z: w.z }, dt) || w
    return { x: w.x + Math.cos(b.domA) * 1.5, z: w.z + Math.sin(b.domA) * 1.5 }
  }

  _mine(k) {
    const pm = this.d.pm
    return this.team ? k === pm.myTeam : k === pm.myId
  }

  // 'none' / 'mine' / 'foe' (who owns it), 'both' while contested.
  _state(z) {
    if (z.in === 'c') return 'both'
    if (!z.owner) return 'none'
    return this._mine(z.owner) ? 'mine' : 'foe'
  }

  timeUp() {
    const pm = this.d.pm
    if (this.team) {
      const r = pm.score.r || 0
      const b = pm.score.b || 0
      return pm._end(r === b ? 'tie' : r > b ? 'r' : 'b')
    }
    const k = this.d._kills()
    pm._end(bestOf(Object.keys(k), (id) => [this.pts[id] || 0, k[id] || 0]))
  }

  // "Zone B taken!" / "The enemy took zone A" when an owner changes.
  events() {
    const d = this.d
    if (d.pm.phase !== 'play' || !this.zones.length) return
    const now = this.zones.map((z) => z.owner)
    const was = this._shown
    this._shown = now
    if (!was || was.length !== now.length) return
    now.forEach((o, i) => {
      if (!o || o === was[i]) return
      const L = DOM_LETTERS[i]
      if (this._mine(o)) {
        d.s._message(t('domTaken', { z: L }), 1.8)
        ding()
      } else if (this.team || was[i] === d.pm.myId) {
        d.s._message(t('domLost', { z: L }), 1.8)
      }
    })
  }

  // Each zone: a glowing ring, a see-through wall, a floor disc that grows
  // while someone takes it, and its letter over the top.
  draw() {
    const d = this.d
    const s = d.s
    const B = s.B
    const on = d.pm.phase === 'play' || d.pm.phase === 'end'
    if (!this._meshes.length && on && this.zones.length && d.pm.home) {
      this._wallGeo = new THREE.CylinderGeometry(DOM_R * B, DOM_R * B, 3 * B, 40, 1, true)
      this._ringGeo = new THREE.RingGeometry((DOM_R - 0.35) * B, DOM_R * B, 48)
      this._discGeo = new THREE.CircleGeometry(DOM_R * B, 40)
      for (let i = 0; i < 3; i++) {
        const g = new THREE.Group()
        const wallMat = new THREE.MeshBasicMaterial({ color: HP_COLORS.none, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })
        const ringMat = new THREE.MeshBasicMaterial({ color: HP_COLORS.none, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false })
        const discMat = new THREE.MeshBasicMaterial({ color: HP_COLORS.none, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })
        const wall = new THREE.Mesh(this._wallGeo, wallMat)
        wall.position.y = 1.5 * B
        const ring = new THREE.Mesh(this._ringGeo, ringMat)
        ring.rotation.x = -Math.PI / 2
        ring.position.y = 0.06 * B
        const disc = new THREE.Mesh(this._discGeo, discMat)
        disc.rotation.x = -Math.PI / 2
        disc.position.y = 0.05 * B
        const letter = letterSprite(DOM_LETTERS[i], B)
        letter.position.y = 3.8 * B
        g.add(wall, ring, disc, letter)
        g.userData.dmZone = true
        g.userData.parts = { wallMat, ringMat, discMat, disc, letter }
        s.bm.scene.add(g)
        this._meshes.push(g)
      }
    }
    const pulse = Math.sin(performance.now() / 300) * 0.05
    this._meshes.forEach((g, i) => {
      const z = this.zones[i]
      const w = on ? this.where(z) : null
      g.visible = !!w
      if (!w) return
      const { wallMat, ringMat, discMat, disc } = g.userData.parts
      const c = HP_COLORS[this._state(z)]
      wallMat.color.setHex(c)
      ringMat.color.setHex(c)
      wallMat.opacity = 0.13 + pulse
      const f = z.by ? Math.min(1, z.prog / DOM_CAP) : 0
      disc.visible = f > 0.02
      disc.scale.setScalar(Math.max(0.02, f))
      discMat.color.setHex(HP_COLORS[this._mine(z.by) ? 'mine' : 'foe'])
      g.position.set(w.x * B, w.y * B, w.z * B)
    })
  }

  mapDots() {
    if (this.d.pm.phase !== 'play') return []
    return this.zones.map((z, i) => {
      const w = this.where(z)
      return w ? { x: w.x, z: w.z, color: HP_COLORS[this._state(z)], r: 2, label: DOM_LETTERS[i] } : null
    }).filter(Boolean)
  }

  hud(base) {
    const d = this.d
    const pm = d.pm
    const bits = [t('dmModeDomination')]
    if (this.team) bits.push(base)
    else bits.push(t('hpHud', { p: this.pts[pm.myId] || 0, n: DOM_WIN }))
    const mark = { mine: '✓', foe: '✗', none: '–', both: '!' }
    bits.push(this.zones.map((z, i) => `${DOM_LETTERS[i]}${mark[this._state(z)]}`).join(' '))
    // The zone you stand in.
    const me = this.team ? pm.myTeam : pm.myId
    const p = d.s.bm?.tryMode?.pos
    this.zones.forEach((z, i) => {
      const w = this.where(z)
      if (!p || !w || !this._inZone(p, w)) return
      const L = DOM_LETTERS[i]
      if (z.in === 'c') bits.push(t('domContested', { z: L }))
      else if (z.by === me) bits.push(t('domTaking', { z: L, p: Math.floor((z.prog / DOM_CAP) * 100) }))
    })
    return bits.filter(Boolean).join(' · ')
  }

  startText() {
    return mapLine(this.d, t('domStart', { n: DOM_WIN, s: DOM_CAP }))
  }

  boardRows() {
    if (this.team) return null
    const d = this.d
    const k = d._kills()
    return Object.entries(k).map(([id, n]) => ({ id, k: `${n} (${t('dmPts', { n: this.pts[id] || 0 })})`, d: d.deaths[id] || 0, p: this.pts[id] || 0, kn: n })).sort((a, b) => b.p - a.p || b.kn - a.kn || a.d - b.d)
  }

  snap(out) {
    const hs = {}
    for (const [id, n] of Object.entries(this.pts)) hs[out(id)] = n
    const o = (k) => (!k || k === 'c' || this.team ? k : out(k))
    return { dz: this.zones.map((z) => [z.x, z.z, o(z.owner), o(z.by), Math.round(z.prog * 10) / 10, o(z.in)]), hs }
  }

  apply(x) {
    const okKey = (k) => typeof k === 'string' && (['', 'c', 'r', 'b'].includes(k) || okId(k))
    if (Array.isArray(x?.dz) && x.dz.length <= 3) {
      const zs = []
      for (const z of x.dz) {
        if (!Array.isArray(z)) return
        const [zx, zz, owner, by, prog, inn] = z
        if (!Number.isFinite(zx) || !Number.isFinite(zz) || !okKey(owner) || !okKey(by) || !okKey(inn) || !Number.isFinite(prog)) return
        zs.push({ x: zx, z: zz, owner, by, prog: Math.max(0, Math.min(DOM_CAP, prog)), in: inn })
      }
      this.zones = zs
    }
    if (x?.hs && typeof x.hs === 'object') this.pts = Object.fromEntries(Object.entries(x.hs).filter(([id, n]) => okId(id) && Number.isFinite(n)))
  }

  dispose() {
    for (const g of this._meshes) {
      this.d.s.bm.scene.remove(g)
      const { wallMat, ringMat, discMat, letter } = g.userData.parts
      wallMat.dispose()
      ringMat.dispose()
      discMat.dispose()
      letter.material.map?.dispose()
      letter.material.dispose()
    }
    this._meshes = []
    this._wallGeo?.dispose()
    this._ringGeo?.dispose()
    this._discGeo?.dispose()
  }
}

// --- Zombie Bounty ---

// Turns a body zombie green (each mesh gets its own tinted copy of its
// material; off puts the real one back). `skip`: meshes left alone (the
// diamond over the head).
export function tintZombie(group, on, skip) {
  const green = new THREE.Color(ZB_COLOR)
  group.traverse((o) => {
    if (!o.isMesh || skip.has(o)) return
    if (on) {
      if (o.userData.zbOrig) return
      o.userData.zbOrig = o.material
      const one = (m) => {
        const c = m.clone()
        c.color?.lerp(green, 0.6)
        if (c.emissive) {
          c.emissive.setHex(0x1f7a1c)
          c.emissiveIntensity = 0.4
        }
        return c
      }
      o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material)
    } else if (o.userData.zbOrig) {
      const mine = o.material
      o.material = o.userData.zbOrig
      delete o.userData.zbOrig
      for (const m of [].concat(mine)) m.dispose()
    }
  })
}

class ZombieBounty {
  constructor(d) {
    this.d = d
    this.pts = {}
    this.bounty = ''
    this._shown = ''
    this._tinted = null // { id, group }
    this._retint = 0
  }

  begin(people) {
    this.pts = {}
    this.bounty = ''
    for (const p of people) this.pts[p.id] = 0
  }

  rename(a, b) {
    if (this.bounty === a) this.bounty = b
    if (this.pts[a] === undefined) return
    this.pts[b] = (this.pts[b] || 0) + this.pts[a]
    delete this.pts[a]
  }

  // The bounty stays theirs until someone has more points.
  _pickBounty(ids) {
    const have = (id) => this.pts[id] || 0
    if (this.bounty && !ids.includes(this.bounty)) this.bounty = ''
    let top = ''
    for (const id of ids) if (have(id) > 0 && (!top || have(id) > have(top))) top = id
    if (!top) return
    if (!this.bounty || have(top) > have(this.bounty)) this.bounty = top
  }

  onKill(id, by) {
    this.pts[by] = (this.pts[by] || 0) + (id === this.bounty ? ZB_PTS : 1)
    this._pickBounty(Object.keys(this.d._kills()))
  }

  run(people) {
    if (this.bounty && !people.some((p) => p.id === this.bounty)) this._pickBounty(people.map((p) => p.id))
  }

  // Bots go after the bounty.
  botGoal(b, people) {
    const d = this.d
    if (!this.bounty || b.id === this.bounty || !d.hp.has(this.bounty)) return null
    const z = people.find((p) => p.id === this.bounty)
    if (!z) return null
    const dist = Math.hypot(z.x - b.x, z.z - b.z)
    if (dist < 9 || dist > ZB_HUNT) return null
    return d._navStep(b, z, d.pm._dt || 1 / 60) || z
  }

  markColor(id) {
    return id && id === this.bounty ? ZB_COLOR : null
  }

  // Everyone sees the bounty on the minimap (not my own dot).
  mapDots() {
    const pm = this.d.pm
    if (pm.phase !== 'play' || !this.bounty || this.bounty === pm.myId) return []
    const z = pm._people().find((p) => p.id === this.bounty)
    return z ? [{ x: z.x, z: z.z, color: ZB_COLOR, r: 1.4 }] : []
  }

  timeUp() {
    const k = this.d._kills()
    this.d.pm._end(bestOf(Object.keys(k), (id) => [this.pts[id] || 0, k[id] || 0]))
  }

  events() {
    const d = this.d
    const pm = d.pm
    if (pm.phase !== 'play' || this.bounty === this._shown) return
    this._shown = this.bounty
    if (!this.bounty) return
    d.s._message(this.bounty === pm.myId ? t('zbYou', { n: ZB_PTS }) : t('zbNew', { name: pm._name(this.bounty), n: ZB_PTS }), 2)
    ding()
    d.s._renderHud()
  }

  _groupOf(id) {
    const pm = this.d.pm
    if (!id || id === pm.myId) return null
    return pm.bots.get(id)?.group || this.d.s.net?.players?.get(id)?.group || null
  }

  // The bounty's body turns zombie green (on everyone else's screen).
  draw(dt) {
    const pm = this.d.pm
    const id = pm.phase === 'play' || pm.phase === 'end' ? this.bounty : ''
    const group = this._groupOf(id)
    const skip = new Set(pm._marks?.values?.() || [])
    const was = this._tinted
    if (was && (was.group !== group)) {
      tintZombie(was.group, false, skip)
      this._tinted = null
    }
    if (!group) return
    this._retint -= dt || 0.016
    if (this._tinted && this._retint > 0) return
    // (Again now and then: a new gun in their hand turns green too.)
    this._retint = 0.5
    tintZombie(group, true, skip)
    this._tinted = { id, group }
  }

  hud() {
    const d = this.d
    const pm = d.pm
    const name = this.bounty ? (this.bounty === pm.myId ? t('zbYouShort') : pm._name(this.bounty)) : t('jugNone')
    return `${t('dmModeBounty')} · ${t('zbHud', { p: this.pts[pm.myId] || 0, name })}`
  }

  startText() {
    return mapLine(this.d, t('zbStart', { n: ZB_PTS }))
  }

  boardRows() {
    const d = this.d
    const k = d._kills()
    return Object.entries(k).map(([id, n]) => ({ id, k: `${n} (${t('dmPts', { n: this.pts[id] || 0 })})`, d: d.deaths[id] || 0, p: this.pts[id] || 0, kn: n })).sort((a, b) => b.p - a.p || b.kn - a.kn || a.d - b.d)
  }

  snap(out) {
    const zp = {}
    for (const [id, n] of Object.entries(this.pts)) zp[out(id)] = n
    return { zb: this.bounty ? out(this.bounty) : '', zp }
  }

  apply(x) {
    if (typeof x?.zb === 'string' && (x.zb === '' || okId(x.zb))) this.bounty = x.zb
    if (x?.zp && typeof x.zp === 'object') this.pts = Object.fromEntries(Object.entries(x.zp).filter(([id, n]) => okId(id) && Number.isFinite(n)))
  }

  dispose() {
    if (this._tinted) tintZombie(this._tinted.group, false, new Set(this.d.pm._marks?.values?.() || []))
    this._tinted = null
  }
}

// --- Sticks & Stones ---

class SticksStones {
  constructor(d) {
    this.d = d
    this.wipes = [] // { n, v (wiped), k (by) }
    this.wipeN = 0
    this._seen = 0
    // A guest's hits say if they were thrown (PartyDeathmatch.shoot).
    this.tellsThrown = true
  }

  begin() {
    this.wipes = []
    this._seen = this.wipeN
  }

  // Switch Weapon: only the knife and the tomahawk.
  gunAllowed(id) {
    return SS_GUNS.includes(id)
  }

  // Half the bots carry a tomahawk, half a knife.
  weaponFor(id) {
    if (!this.d.pm.bots.has(id)) return null
    const n = Number(String(id).replace(/\D/g, '')) || 0
    return SS_GUNS[n % 2]
  }

  // A swung kill (not thrown): they lose a point.
  onKill(id, by) {
    if (this.d.lastThrown) return
    const k = this.d._kills()
    if (!(k[id] > 0)) return
    k[id] = Math.max(0, k[id] - SS_LOSE)
    this.wipes.push({ n: ++this.wipeN, v: id, k: by })
    this.wipes = this.wipes.slice(-6)
  }

  events() {
    const d = this.d
    const pm = d.pm
    const s = d.s
    if (pm.phase !== 'play') return
    if (!SS_GUNS.includes(s.weaponId)) s.forceWeapon?.('melee')
    for (const w of this.wipes) {
      if (w.n <= this._seen) continue
      if (w.v === pm.myId) s._message(t('ssWipedMe', { name: pm._name(w.k) }), 2)
      else if (w.k === pm.myId) {
        s._message(t('ssWipedThem', { name: pm._name(w.v) }), 2)
        ding()
      }
    }
    this._seen = Math.max(this._seen, this.wipeN)
  }

  hud(base) {
    return `${t('dmModeSticks')} · ${base}`
  }

  startText() {
    return mapLine(this.d, t('ssStart'))
  }

  snap(out) {
    return { sw: this.wipes.map((w) => `${w.n},${out(w.v)},${out(w.k)}`).join(';'), sn: this.wipeN }
  }

  apply(x) {
    if (typeof x?.sw === 'string') {
      this.wipes = x.sw.split(';').map((s) => s.split(',')).filter((a) => a.length === 3 && okId(a[1]) && okId(a[2])).map(([n, v, k]) => ({ n: Number(n) || 0, v, k })).slice(-6)
    }
    if (Number.isFinite(x?.sn)) this.wipeN = x.sn
  }
}

// --- Last Block Standing ---

class LastBlock {
  constructor(d) {
    this.d = d
    this.out = new Set()
    this.noRegrow = true
    this.t = 0 // seconds into the round
    this.gone = new Map() // block key -> { type, state } (crumbled on this screen)
    this._rings = null // [ring] -> block keys, ring = blocks from the middle
    this._ringsFor = ''
    this._at = Infinity // rings from here out are down on this screen
    this._told = false
  }

  get _start() {
    return this.d.map.half + 2
  }

  // How the floor goes: [seconds before it starts, seconds a block, the last
  // bit left]. (Bonk Arena has its own.)
  get pace() {
    return [LB_GRACE, LB_STEP, LB_MIN]
  }

  // Blocks from the middle the floor still reaches.
  edge() {
    const [wait, step, min] = this.pace
    const steps = Math.max(0, Math.floor((this.t - wait) / step))
    return Math.max(min, this._start - steps)
  }

  crumbling() {
    return this.t >= this.pace[0]
  }

  begin() {
    this.out.clear()
    this.t = 0
    this._told = false
  }

  rename(a, b) {
    if (this.out.delete(a)) this.out.add(b)
  }

  isOut(id) {
    return this.out.has(id)
  }

  // Fell into the void: out.
  onFell(id) {
    this.out.add(id)
    this.d.hp.delete(id)
    this.d.prot.delete(id)
  }

  _alive(people) {
    return people.filter((p) => !this.out.has(p.id))
  }

  _cheb(x, z) {
    const h = this.d.pm.home
    return Math.max(Math.abs(Math.floor(x) - Math.floor(h.x)), Math.abs(Math.floor(z) - Math.floor(h.z)))
  }

  run(people, dt) {
    const pm = this.d.pm
    if (pm.phase !== 'play') return
    this.t += dt
    if (people.length < 2) return
    const alive = this._alive(people)
    if (alive.length <= 1) pm._end(alive[0]?.id || 'tie')
  }

  // Once it crumbles: a spawn on floor that's still there (away from
  // everyone), not out at the old spawn points.
  spawnFor(id, others) {
    const d = this.d
    const r = this.edge()
    if (r >= d.map.half - 2) return null
    const g = d._navGrid()
    const h = d.pm.home
    if (!g || !h) return null
    const half = d.map.half
    const n = half * 2 + 1
    const reach = Math.max(1, r - 3)
    let best = null
    let bestD = -1
    for (let tries = 0; tries < 80; tries++) {
      const i = half + Math.round((Math.random() * 2 - 1) * reach)
      const j = half + Math.round((Math.random() * 2 - 1) * reach)
      if (!g[i * n + j]) continue
      const at = { x: Math.floor(h.x) + i - half + 0.5, y: floorY(d), z: Math.floor(h.z) + j - half + 0.5 }
      const far = others.length ? Math.min(...others.map((p) => Math.hypot(p.x - at.x, p.z - at.z))) : Math.random() * 10
      if (far > bestD) {
        bestD = far
        best = at
      }
    }
    return best
  }

  // Bots near the crumbling edge head back to the middle.
  botGoal(b) {
    const d = this.d
    const h = d.pm.home
    if (!h || !this.crumbling()) return null
    if (this._cheb(b.x, b.z) <= this.edge() - 5) return null
    const mid = { id: 'lbmid', x: Math.floor(h.x) + 0.5, z: Math.floor(h.z) + 0.5 }
    return d._navStep(b, mid, d.pm._dt || 1 / 60) || mid
  }

  // Out bots wait under the floor, out of sight.
  parkOut(b) {
    if (!this.out.has(b.id)) return false
    const h = this.d.pm.home
    b.x = b.tx = h.x
    b.z = b.tz = h.z
    b.y = b.ty = h.y - 31
    b.vy = 0
    return true
  }

  timeUp() {
    const d = this.d
    const k = d._kills()
    d.pm._end(bestOf(Object.keys(k), (id) => [this.out.has(id) ? 0 : 1, k[id] || 0]))
  }

  // The arena's blocks by ring, worked out once the map is up.
  _ringsNow() {
    const d = this.d
    if (!d._builtFor || !d.pm.home) return null
    if (this._rings && this._ringsFor === d._builtFor) return this._rings
    this._rings = []
    this._ringsFor = d._builtFor
    this.gone.clear()
    this._at = Infinity
    for (const key of d._arenaKeys) {
      const [x, , z] = key.split(',').map(Number)
      const r = this._cheb(x, z)
      ;(this._rings[r] ||= []).push(key)
    }
    return this._rings
  }

  // Everything further out than `r` comes down (every screen does it
  // itself from the round's clock).
  _crumbleTo(r) {
    const rings = this._ringsNow()
    if (!rings || r + 1 >= Math.min(this._at, rings.length)) return
    const d = this.d
    const bm = d.s.bm
    const tm = bm.tryMode
    const was = bm._suppressUndoRecording
    bm._suppressUndoRecording = true
    const fx = []
    for (let i = Math.min(this._at, rings.length) - 1; i > r; i--) {
      for (const key of rings[i] || []) {
        const [x, y, z] = key.split(',').map(Number)
        const type = bm.getBlockAt(x, y, z)
        if (!type) continue
        this.gone.set(key, { type, state: bm._blockStateOf(x, y, z) })
        if (d.blocks.dmg.has(key)) {
          d.blocks.dmg.delete(key)
          tm?.markCracked?.(x, y, z, false)
        }
        bm.removeBlock(x, y, z)
        if (y === floorY(d) - 1 && Math.random() < 0.08 && fx.length < LB_FX) fx.push([x, y, z, type])
      }
    }
    bm._suppressUndoRecording = was
    for (const [x, y, z, type] of fx) tm?.breakEffects?.(x, y, z, type)
    this._at = r + 1
    d.blocks.ver++
  }

  // A new round: the whole floor back.
  newRound() {
    const bm = this.d.s.bm
    const was = bm._suppressUndoRecording
    bm._suppressUndoRecording = true
    for (const [key, b] of this.gone) {
      const [x, y, z] = key.split(',').map(Number)
      if (!bm.getBlockAt(x, y, z)) bm.placeBlock(x, y, z, b.type, true, b.state)
    }
    bm._suppressUndoRecording = was
    this.gone.clear()
    this._at = Infinity
    this.t = 0
    this._told = false
    this.d.blocks.ver++
  }

  events() {
    const d = this.d
    if (d.pm.phase !== 'play' || this._told || !this.crumbling()) return
    this._told = true
    d.s._message(t('lbCrumbling'), 2)
    ding()
  }

  draw(dt) {
    const pm = this.d.pm
    for (const b of pm.bots.values()) if (b.group) b.group.visible = !this.out.has(b.id)
    if (pm.phase !== 'play') return
    // A guest's clock runs on between syncs.
    if (!pm.runs) this.t += dt || 0
    if (this.crumbling()) this._crumbleTo(this.edge())
  }

  hud() {
    const pm = this.d.pm
    const left = this._alive(pm._people()).length
    const edge = this.crumbling() ? t('lbEdge', { n: this.edge() }) : t('lbSoon', { s: Math.max(0, Math.ceil(LB_GRACE - this.t)) })
    return `${t('dmModeLastBlock')} · ${t('dmLastBlockHud', { a: left })} · ${edge}`
  }

  startText() {
    return mapLine(this.d, t('dmLastBlockStart', { n: LB_GRACE }))
  }

  snap(out) {
    return { ou: [...this.out].map(out), lt: Math.round(this.t * 10) / 10 }
  }

  apply(x) {
    if (Array.isArray(x?.ou)) this.out = new Set(x.ou.filter((id) => typeof id === 'string' && okId(id)))
    if (Number.isFinite(x?.lt)) this.t = x.lt
  }
}

// --- Builder Wars ---

class BuilderWars {
  constructor(d) {
    this.d = d
    this.building = true
    this.botLeft = new Map() // bot id -> blocks left
    this._round = null
    this._k = 0
    this._n = 0 // built blocks in the arena (counted each second)
    this._countIn = 0
  }

  begin() {
    this.botLeft.clear()
  }

  rename(a, b) {
    if (this.botLeft.has(a)) {
      this.botLeft.set(b, this.botLeft.get(a))
      this.botLeft.delete(a)
    }
  }

  // May I put a block at (x, y, z)? (Only asked about an empty cell.)
  canBuild(x, y, z) {
    const d = this.d
    const pm = d.pm
    if (pm.phase !== 'play' || !pm.home || d._cam || d.s.spectating || !d.hp.has(pm.myId)) return false
    const fy = floorY(d)
    if (y < fy - 1 || y > fy + BW_TOP || !d._inside(x + 0.5, z + 0.5)) return false
    return this._n < BW_CAP && !d.blocks._occupied(x, y, z)
  }

  // My blocks (hotbar and bag).
  _lists() {
    const inv = this.d.s.inv
    return inv ? [inv.hotbar, inv.grid] : []
  }

  have() {
    let n = 0
    for (const list of this._lists()) for (const it of list) if (it?.kind === 'block' && it.id === BW_BLOCK) n += it.n
    return n
  }

  _drop() {
    const inv = this.d.s.inv
    if (!inv) return
    let held = false
    for (const list of this._lists()) {
      list.forEach((it, i) => {
        if (it?.kind !== 'block' || it.id !== BW_BLOCK) return
        if (list === inv.hotbar && i === inv.active) held = true
        list[i] = null
      })
    }
    if (held) inv.apply()
    inv.renderHotbar()
  }

  // n more blocks (never past BW_MAX); a new round starts from BW_START.
  _give(n) {
    const inv = this.d.s.inv
    const k = Math.min(n, BW_MAX - this.have())
    if (!inv || k <= 0) return 0
    // Slot 2 when it's free (slot 1 is the gun).
    if (!inv.hotbar[1]) inv.hotbar[1] = { kind: 'block', id: BW_BLOCK, n: 0 }
    const slot = inv.hotbar[1]
    if (slot.kind === 'block' && slot.id === BW_BLOCK) {
      slot.n += k
      if (inv.active === 1) inv.apply()
      inv.renderHotbar()
    } else inv.add({ kind: 'block', id: BW_BLOCK, n: k })
    return k
  }

  _count() {
    const s = this.d.s
    const b = this.d.blocks
    let n = 0
    for (const key of s._placed?.keys() || []) {
      if (this.d._arenaKeys.has(key)) continue
      const [x, y, z] = key.split(',').map(Number)
      if (b.isBuilt(x, y, z)) n++
    }
    this._n = n
  }

  // A bot's kill: more blocks for it.
  onKill(id, by) {
    if (this.d.pm.bots.has(by)) this.botLeft.set(by, Math.min(BW_MAX, (this.botLeft.get(by) ?? BW_START) + BW_KILL))
  }

  // Now and then a bot puts up a wall (3 wide, 2 high) between it and the
  // one it shot at.
  onBotFired(b) {
    const d = this.d
    const s = d.s
    const bm = s.bm
    const left = this.botLeft.get(b.id) ?? BW_START
    if (left < BW_BOT_WALL || this._n >= BW_CAP || Math.random() > BW_BOT_CHANCE) return
    const fx = Math.sin(b.tyaw || 0)
    const fz = Math.cos(b.tyaw || 0)
    const cx = Math.floor(b.x + fx * 2)
    const cz = Math.floor(b.z + fz * 2)
    const alongX = Math.abs(fz) >= Math.abs(fx)
    const fy = Math.floor(b.y + 0.05)
    let put = 0
    for (let o = -1; o <= 1; o++) {
      for (let h = 0; h < 2; h++) {
        const x = alongX ? cx + o : cx
        const z = alongX ? cz : cz + o
        const y = fy + h
        if (bm.getBlockAt(x, y, z) || !d._inside(x + 0.5, z + 0.5) || d.blocks._occupied(x, y, z)) continue
        const was = bm._suppressUndoRecording
        bm._suppressUndoRecording = true
        bm.placeBlock(x, y, z, BW_BLOCK, false)
        bm._suppressUndoRecording = was
        s._placed?.set(bm._key(x, y, z), BW_BLOCK)
        s._recordEdit?.(x, y, z, BW_BLOCK)
        put++
      }
    }
    if (!put) return
    this.botLeft.set(b.id, left - put)
    this._n += put
    d.blocks.ver++
  }

  // My blocks: BW_START each round, BW_KILL more for every kill of mine
  // (on every screen - the kill counts come in the sync).
  events() {
    const d = this.d
    const pm = d.pm
    const s = d.s
    if (pm.phase !== 'play') return
    const k = d._kills()[pm.myId] || 0
    if (pm.round !== this._round) {
      this._round = pm.round
      this._drop()
      this._give(BW_START)
      this._k = k
      return
    }
    if (k < this._k) this._k = k
    if (k > this._k) {
      const got = this._give((k - this._k) * BW_KILL)
      this._k = k
      if (got > 0) s._message(t('bwMore', { n: got }), 1.2)
    }
  }

  run(people, dt) {
    this._countIn -= dt
    if (this._countIn > 0) return
    this._countIn = 1
    this._count()
  }

  draw(dt) {
    if (this.d.pm.runs) return
    this._countIn -= dt || 0
    if (this._countIn > 0) return
    this._countIn = 1
    this._count()
  }

  hud(base) {
    return `${t('dmModeBuilder')} · ${t('bwHud', { n: this.have() })}${base ? ` · ${base}` : ''}`
  }

  startText() {
    return mapLine(this.d, t('bwStart', { n: BW_START, k: BW_KILL }))
  }

  dispose() {
    this._drop()
  }
}

// --- Low Gravity ---

class LowGravity {
  constructor(d) {
    this.d = d
    // PartyDeathmatch.gravity(): MoonTrip.update and the bots read it.
    this.gravityMult = LG_G
  }

  events() {
    const tm = this.d.s.bm?.tryMode
    if (tm) tm.gravityMult = LG_G
  }

  hud(base) {
    return `${t('dmModeLowGrav')}${base ? ` · ${base}` : ''}`
  }

  startText() {
    return mapLine(this.d, t('lgStart'))
  }

  dispose() {
    const tm = this.d.s.bm?.tryMode
    if (tm) tm.gravityMult = 1
  }
}

// --- Headshots Only ---

class HeadshotsOnly {
  constructor(d) {
    this.d = d
    // PartyDeathmatch.shoot: a gun's body shot does nothing.
    this.headOnly = true
    this._toldAt = 0
  }

  // A bot's shot: fewer land, each a headshot. (Knives and tomahawks as
  // usual.)
  botShot(b, chance, dmg) {
    if (SS_GUNS.includes(b.w)) return null
    return { chance: chance * HS_BOT_HIT, dmg: Math.round(dmg * HS_BOT_DMG) }
  }

  // My body shot: a note now and then.
  bodyShot() {
    const now = performance.now()
    if (now - this._toldAt < HS_TELL_MS) return
    this._toldAt = now
    this.d.s._message(t('hsBody'), 1)
  }

  hud(base) {
    return `${t('dmModeHeadshots')}${base ? ` · ${base}` : ''}`
  }

  startText() {
    return mapLine(this.d, t('hsStart'))
  }
}

// --- Bonk Arena ---

// A blocky toy hammer, laid out like the knife's model (points along -z,
// tipped up), so the knife's swing and hands fit it. Meshes only.
export function makeHammer() {
  const group = new THREE.Group()
  const tilted = new THREE.Group()
  tilted.rotation.x = 0.75
  group.add(tilted)
  const box = (w, h, l, color, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05 }))
    m.position.set(x, y, z)
    m.castShadow = false
    m.frustumCulled = false
    tilted.add(m)
    return m
  }
  box(0.045, 0.045, 0.4, 0x9a6a3a, 0, 0, -0.1) // handle (wood)
  box(0.06, 0.06, 0.05, 0x3a3a44, 0, 0, 0.08) // grip end
  box(0.24, 0.13, 0.13, 0xe8443a, 0, 0, -0.33) // head
  box(0.03, 0.14, 0.14, 0xffffff, 0.12, 0, -0.33) // its two faces
  box(0.03, 0.14, 0.14, 0xffffff, -0.12, 0, -0.33)
  tilted.scale.setScalar(0.72)
  group.userData.hammer = true
  return group
}

// (Its floor crumbles like Last Block Standing's, down to an island small
// enough to be knocked off: on the whole map nobody ever was.)
class BonkArena extends LastBlock {
  constructor(d) {
    super(d)
    this.noDamage = true
    this.lastBy = {} // id -> { by, t } (who bonked them last, when)
    this.combo = {} // id -> { n } (bonks taken since they last fell)
    this.knocks = [] // { n, id, x, z } - for guests: knocks on them
    this.knockN = 0
    this._seenKnock = null
    // The knife looks like the hammer while the mode is on (every screen).
    const w = d.s?.bm?.game?.weapons
    if (w?.viewmodels?.melee) {
      this._knife = w.viewmodels.melee
      this._hammer = makeHammer()
      this._hammer.visible = false
      w.viewmodels.melee = this._hammer
      this._redrawHands()
    }
  }

  _redrawHands() {
    const tm = this.d.s?.bm?.tryMode
    if (tm && tm._gunId === 'melee') tm._gunId = null
  }

  get pace() {
    return [BK_GRACE, BK_STEP, BK_MIN]
  }

  // Falling is a death here, never out of the round; the most kills win
  // when the time is up, the way every plain Deathmatch ends.
  onFell() {}

  run(people, dt) {
    if (this.d.pm.phase === 'play') this.t += dt
  }

  timeUp() {
    const d = this.d
    if (d.teams) return d.pm._end(bestOf(['r', 'b'], (id) => [d.pm.score[id] || 0, 0]))
    const k = d._kills()
    d.pm._end(bestOf(Object.keys(k), (id) => [k[id] || 0, -(d.deaths[id] || 0)]))
  }

  begin() {
    super.begin()
    this.lastBy = {}
    this.combo = {}
    this.knocks = []
  }

  rename(a, b) {
    for (const o of [this.lastBy, this.combo]) {
      if (o[a]) {
        o[b] = o[a]
        delete o[a]
      }
    }
    for (const l of Object.values(this.lastBy)) if (l.by === a) l.by = b
  }

  gunAllowed(id) {
    return id === 'melee'
  }

  // The knife is called the Hammer here (ammo box, inventory, messages).
  gunName(id) {
    return id === 'melee' ? t('dmBonkHammer') : null
  }

  weaponFor(id) {
    return this.d.pm.bots.has(id) ? 'melee' : null
  }

  // A bonk: no damage, a knock away from whoever swung.
  hitAmount(amount, by, id) {
    this._bonk(id, by)
    return 0
  }

  _bonk(id, by) {
    const d = this.d
    const pm = d.pm
    const now = d._clock || 0
    const people = pm._people()
    const a = people.find((p) => p.id === by)
    const v = people.find((p) => p.id === id)
    if (!a || !v) return
    let dx = v.x - a.x
    let dz = v.z - a.z
    let len = Math.hypot(dx, dz)
    if (len < 0.01) {
      const r = Math.random() * Math.PI * 2
      dx = Math.cos(r)
      dz = Math.sin(r)
      len = 1
    }
    const c = this.combo[id]
    const n = c ? Math.min(BK_COMBO_MAX, c.n + 1) : 0
    this.combo[id] = { n }
    const push = BK_PUSH * (1 + BK_COMBO * n)
    const kx = (dx / len) * push
    const kz = (dz / len) * push
    this.lastBy[id] = { by, t: now }
    d._stat(by).bonk++
    const b = pm.bots.get(id)
    if (b) {
      b.knock = { x: kx, z: kz }
      b.vy = Math.max(b.vy || 0, BK_UP)
    } else if (id === pm.myId) this._knockMe(kx, kz)
    else {
      this.knocks.push({ n: ++this.knockN, id, x: kx, z: kz })
      this.knocks = this.knocks.slice(-8)
    }
  }

  _knockMe(kx, kz) {
    const tm = this.d.s?.bm?.tryMode
    if (!tm?.vel) return
    tm.knock = new THREE.Vector2(kx, kz)
    tm.vel.x = kx
    tm.vel.z = kz
    tm.vel.y = Math.max(tm.vel.y, BK_UP)
    try { audioEngine.playSpecial?.('thud') } catch { /* no audio */ }
  }

  // A knocked bot flies on (PartyDeathmatch.moveBot); its walk and
  // gravity still run after.
  knockBot(b, dt) {
    const k = b.knock
    if (!k) return
    const s = this.d.s
    const fy = Math.floor(b.y + 0.05)
    const free = (x, z) => !s._solid(Math.floor(x), fy, Math.floor(z)) && !s._solid(Math.floor(x), fy + 1, Math.floor(z))
    const nx = b.x + k.x * dt
    if (free(nx, b.z)) b.x = nx
    else k.x = 0
    const nz = b.z + k.z * dt
    if (free(b.x, nz)) b.z = nz
    else k.z = 0
    const f = Math.exp(-BK_DECAY * dt)
    k.x *= f
    k.z *= f
    if (Math.hypot(k.x, k.z) < 0.3) b.knock = null
  }

  onBotFired(b) {
    b.shotIn += BK_BOT_REST
  }

  // Close to someone: round to their inner side, so the bonk sends them
  // out towards the edge.
  botGoal(b, people) {
    const d = this.d
    const h = d.pm.home
    if (!h) return null
    let foe = null
    let fd = BK_BOT_NEAR
    for (const p of people) {
      if (p.y > b.y + 2 || p.y < b.y - 2 || !d._foe(b.id, p.id) || !d.hp.has(p.id) || d.prot.has(p.id)) continue
      const dd = Math.hypot(p.x - b.x, p.z - b.z)
      if (dd < fd) {
        fd = dd
        foe = p
      }
    }
    if (!foe) return super.botGoal(b)
    // The nearest side of the map from them is the way out.
    const ox = foe.x - h.x
    const oz = foe.z - h.z
    const alongX = Math.abs(ox) > Math.abs(oz)
    const x = foe.x - (alongX ? Math.sign(ox) * 1.7 : 0)
    const z = foe.z - (alongX ? 0 : Math.sign(oz) * 1.7)
    if (Math.hypot(x - b.x, z - b.z) < 0.5 || !d.brain._open(b, x, z)) return null
    return { id: `bk${foe.id}`, x, z }
  }

  onPlaced(b) {
    b.knock = null
  }

  // Fell into the void: the last one to bonk them (not long ago) gets it.
  fellBy(id) {
    const l = this.lastBy[id]
    delete this.lastBy[id]
    delete this.combo[id]
    if (!l || (this.d._clock || 0) - l.t > BK_CREDIT || l.by === id) return ''
    return l.by
  }

  events() {
    const d = this.d
    const s = d.s
    if (d.pm.phase !== 'play') return
    super.events()
    if (s.weaponId !== 'melee') s.forceWeapon?.('melee')
  }

  hud(base) {
    return `${t('dmModeBonk')} · ${base}`
  }

  startText() {
    return mapLine(this.d, t('bkStart'))
  }

  snap(out) {
    return { ...super.snap(out), bo: this.knocks.map((k) => `${k.n},${out(k.id)},${k.x.toFixed(2)},${k.z.toFixed(2)}`).join(';') }
  }

  // A guest: a knock on me from the host flings me.
  apply(x) {
    super.apply(x)
    if (typeof x?.bo !== 'string') return
    const me = this.d.pm.myId
    const list = x.bo ? x.bo.split(';').map((r) => r.split(',')).filter((a) => a.length === 4 && okId(a[1])).map(([n, id, kx, kz]) => ({ n: Number(n) || 0, id, x: Number(kx) || 0, z: Number(kz) || 0 })) : []
    const top = list.reduce((m, k) => Math.max(m, k.n), 0)
    if (this._seenKnock === null) {
      this._seenKnock = top
      return
    }
    for (const k of list) {
      if (k.n <= this._seenKnock || k.id !== me) continue
      const cap = BK_PUSH * (1 + BK_COMBO * BK_COMBO_MAX)
      const len = Math.hypot(k.x, k.z)
      const sc = len > cap ? cap / len : 1
      this._knockMe(k.x * sc, k.z * sc)
    }
    this._seenKnock = Math.max(this._seenKnock, top)
  }

  dispose() {
    const w = this.d.s?.bm?.game?.weapons
    if (this._hammer && w?.viewmodels?.melee === this._hammer) {
      w.viewmodels.melee = this._knife
      this._redrawHands()
    }
    this._hammer?.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.dispose()
      o.material.dispose()
    })
  }
}

// Where feet stand on the arena floor.
function floorY(d) {
  return Math.round(d.pm.home?.y ?? 0)
}
