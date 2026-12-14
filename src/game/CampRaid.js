// Raid a Friend's Camp (2026-11-30, big idea). Gaymi's answers: the friend
// doesn't need to be online (their camp is saved online and defends
// itself); "my camp" is a small plot built in the Map Editor; the raider
// grabs the loot chest and escapes; the game pays both sides (nobody loses
// anything, so friends can't farm each other).
//
// - My Camp: the Map Editor's "Set as My Camp" puts the open map (one of
//   your own slots, with at least one Loot Chest) online as camps/{uid}
//   (CloudSync's My Camp functions + rules). Setting it again replaces it.
// - Raiding: a friend's profile has Raid Camp. Their camp opens in the
//   Shared Map slot and Play starts with `bm._raidNext` set, so
//   BuildSurvival.start makes a CampRaid (`s.raid`). You start on the
//   camp's Player Start (or the usual spot). Zombies come as in any Play
//   (from the camp's Zombie Spawners when it has them) and are the camp's
//   guards; its Auto Turrets and Arrow Shooters shoot YOU, not the zombies
//   (BuildSpecials._tickBlocks asks foes()/shot()), at TURRET_MULT of
//   their damage. The camp's blocks can't be dug through (protects()).
// - Use a Loot Chest to grab it, then get back to where you started
//   (ESCAPE_R blocks) before RAID_SECONDS run out. Die or run out of time
//   = the camp held.
// - Prize: a win pays WIN_COINS, once per friend per day (PAID_KEY). The
//   result goes to the friend's Friend Mail (kind 'raid', at most one a
//   day from each raider - the mail id is kind_sender_day): "held" carries
//   HOLD_COINS for them to collect, "won" just tells them.
import * as CloudSync from './CloudSync.js'
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { dayKey } from './FriendMail.js'
import { playRaidSong } from './CampJukebox.js'

export const RAID_SECONDS = 180 // a guess
export const WIN_COINS = 300 // a guess
export const HOLD_COINS = 100 // a guess (the Firestore rules check this number too)
export const ESCAPE_R = 2.5
export const TURRET_MULT = 0.5 // a guess
export const CAMP_MAX_DATA = 900000
export const PAID_KEY = 'gayz-camp-raids'
const UID_RE = /^[A-Za-z0-9]{6,128}$/

function api(game) {
  return game?.__campRaidBackendForTests || CloudSync
}

function nick(game) {
  return String(game?.settings?.nickname || 'Survivor').slice(0, 24) || 'Survivor'
}

function friendName(game, uid) {
  const f = (game.settings?.savedFriends || []).find((x) => x && x.uid === uid)
  return String(f?.name || '?').slice(0, 24)
}

// Friends whose raid already paid today: { day, uids: [] } (a gayz- key,
// so Cloud Save carries it to your other devices).
export function paidToday(uid, now = new Date()) {
  try {
    const raw = JSON.parse(localStorage.getItem(PAID_KEY) || 'null')
    return !!(raw && raw.day === dayKey(now) && Array.isArray(raw.uids) && raw.uids.includes(uid))
  } catch {
    return false
  }
}

function markPaid(uid, now = new Date()) {
  let raw
  try { raw = JSON.parse(localStorage.getItem(PAID_KEY) || 'null') } catch { raw = null }
  const day = dayKey(now)
  const uids = raw && raw.day === day && Array.isArray(raw.uids) ? raw.uids.filter((u) => typeof u === 'string').slice(0, 200) : []
  if (!uids.includes(uid)) uids.push(uid)
  try { localStorage.setItem(PAID_KEY, JSON.stringify({ day, uids })) } catch { /* storage full */ }
}

// --- My Camp (Map Editor > Set as My Camp) ---

export async function setMyCamp(bm) {
  const game = bm.game
  const toast = (key, vars) => game?._showHomepageToast?.(t(key, vars))
  const uid = game?._cloudUid
  if (!uid) return toast('campSignIn'), false
  if (typeof bm.activeSlot !== 'number') return toast('campOwnSlot'), false
  if (!bm.survival?._findBlocks('lootchest').length) return toast('campNeedsChest'), false
  if (!window.confirm(t('campSetConfirm'))) return false
  const { data, blockCount } = bm._shareData()
  if (data.length > CAMP_MAX_DATA) return toast('shareTooLarge'), false
  try {
    await api(game).saveCamp(uid, { nickname: nick(game), name: String(bm._slotName() || 'Camp').slice(0, 30), data, blockCount: Math.min(200000, blockCount) })
  } catch {
    return toast('campSetFailed'), false
  }
  toast('campSetDone')
  return true
}

// --- Raid Camp (a friend's profile) ---

export async function raidFriendCamp(game, uid) {
  const toast = (key, vars) => game._showHomepageToast?.(t(key, vars))
  if (!game._cloudUid) return toast('campSignIn'), false
  if (typeof uid !== 'string' || !UID_RE.test(uid) || uid === game._cloudUid) return false
  const name = friendName(game, uid)
  if (game._campRaidLoading) return false
  game._campRaidLoading = true
  let camp
  try {
    toast('campRaidLoading', { name })
    camp = await api(game).fetchCamp(uid).catch(() => null)
  } finally {
    game._campRaidLoading = false
  }
  if (!camp || typeof camp.data !== 'string' || camp.data.length > CAMP_MAX_DATA) return toast('campRaidNoCamp', { name }), false
  game._closeOtherPlayerProfile?.()
  if (game.friendsPanel?.style.display && game.friendsPanel.style.display !== 'none') game._closeFriendsPanel?.()
  await game._enterBuildMode()
  const bm = game.buildMode
  if (!bm?.loadSharedData?.('blank', camp.data, { name: t('campRaidMapName', { name }), creatorNickname: name, code: null })) return toast('campRaidNoCamp', { name }), false
  if (!bm.survival._findBlocks('lootchest').length) return toast('campRaidNoChest', { name }), false
  bm._raidNext = { uid, name }
  bm.survival.start()
  return true
}

// --- the raid itself (BuildSurvival's `s.raid`) ---

export class CampRaid {
  constructor(survival, info) {
    this.s = survival
    this.info = { uid: info.uid, name: String(info.name || '?').slice(0, 24) }
    this.left = RAID_SECONDS
    this.carrying = false
    this.over = false
    this.won = false
    this.paid = 0
    this._reported = false
    // Where you start (= the way out), taken on the first step - Play
    // puts you there after the raid is made.
    this.home = null
    this._el = null
    this._beam = null
    survival._message(t('campRaidStart', { name: this.info.name, n: Math.round(RAID_SECONDS / 60) }), 5)
    // Their shared Song Maker song plays while you raid (CampJukebox.js).
    this._song = null
    playRaidSong(survival.bm?.game, this.info.uid).then((p) => {
      if (!p) return
      if (this.over) p.stop()
      else this._song = p
    })
  }

  _stopSong() {
    this._song?.stop()
    this._song = null
  }

  get live() {
    return !this.over && this.s.active && !this.s.dead
  }

  // Who the camp's turrets shoot: me, while the raid is on.
  foes(me) {
    if (!this.live || !me || this.s.spectating) return []
    return [{ x: me.x, y: me.y, z: me.z, raider: true }]
  }

  shot(dmg) {
    if (this.live) this.s._hurtPlayer(dmg * TURRET_MULT, null, 'turret')
  }

  // The camp's own blocks can't be dug through (blocks you put down can).
  protects(x, y, z, breaking) {
    return !!breaking && !this.over && !this.s._placed?.has(this.s.bm._key(x, y, z))
  }

  // BuildSurvival.useChest: any Loot Chest is the prize.
  onChest() {
    if (!this.live || this.carrying) return
    this.carrying = true
    this.s._message(t('campRaidGrabbed'), 4)
    try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
    this._showBeam()
  }

  update(dt) {
    if (!this.live) {
      this._hud(false)
      return
    }
    this.left = Math.max(0, this.left - dt)
    const me = this.s.bodyPos()
    if (!this.home && me) this.home = { x: me.x, y: me.y, z: me.z }
    if (this.carrying && this.home && me && Math.hypot(me.x - this.home.x, me.z - this.home.z) <= ESCAPE_R && Math.abs(me.y - this.home.y) < 3) {
      this._win()
      return
    }
    if (this.left <= 0) {
      this.over = true
      this._hud(false)
      this.s._die(false)
      return
    }
    this._hud(true)
  }

  _win() {
    this.over = true
    this.won = true
    this._hud(false)
    const game = this.s.bm.game
    if (game && !paidToday(this.info.uid)) {
      markPaid(this.info.uid)
      this.paid = WIN_COINS
      game.coins += WIN_COINS
      game._playStats?.countCoins?.('bankIn', 'raid', WIN_COINS)
      game._renderCurrencyBar?.()
    }
    try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
    this.s._win()
  }

  // BuildSurvival._die: the raid's over either way - tell the friend once.
  ended(won) {
    this.over = true
    this._stopSong()
    this._hud(false)
    this._removeBeam()
    this._report(won ? 'won' : 'held')
  }

  // The end card's words ({title, text}).
  endText(won) {
    const name = this.info.name
    if (won) return { title: t('campRaidWinTitle'), text: t(this.paid ? 'campRaidWinText' : 'campRaidWinNoPrize', { name, n: this.paid }) }
    return { title: t('campRaidLostTitle'), text: t(this.left <= 0 ? 'campRaidLostTime' : 'campRaidLostText', { name }) }
  }

  _report(result) {
    if (this._reported) return
    this._reported = true
    const game = this.s.bm.game
    const me = game?._cloudUid
    if (!me || me === this.info.uid) return
    api(game).sendFriendMail(this.info.uid, {
      kind: 'raid', fromUid: me, fromNickname: nick(game), day: dayKey(),
      coins: result === 'held' ? HOLD_COINS : 0, item: '', itemCount: 0, stat: result, target: 0, note: '',
    }).catch(() => { /* one report a day per friend; later ones just don't send */ })
  }

  // A tall see-through beam where you started, so you can find the way out.
  _showBeam() {
    if (this._beam || !this.home) return
    const B = this.s.B
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.35, depthWrite: false })
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35 * B, 0.35 * B, 30 * B, 12, 1, true), mat)
    beam.position.set(this.home.x * B, (this.home.y + 15) * B, this.home.z * B)
    beam.renderOrder = 2
    this.s.bm.scene.add(beam)
    this._beam = beam
  }

  _removeBeam() {
    const b = this._beam
    if (!b) return
    b.parent?.remove(b)
    b.geometry.dispose()
    b.material.dispose()
    this._beam = null
  }

  _hud(on) {
    let el = this._el
    if (!el && on) {
      el = this._el = document.createElement('div')
      el.id = 'camp-raid-hud'
      el.innerHTML = '<b></b><span></span>'
      document.body.appendChild(el)
    }
    if (!el) return
    el.style.display = on ? 'flex' : 'none'
    if (!on) return
    const s = Math.ceil(this.left)
    el.firstChild.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
    el.firstChild.classList.toggle('low', s <= 30)
    el.lastChild.textContent = t(this.carrying ? 'campRaidGoalEscape' : 'campRaidGoalChest', { name: this.info.name })
  }

  dispose() {
    this.over = true
    this._stopSong()
    this._removeBeam()
    this._el?.remove()
    this._el = null
  }
}
