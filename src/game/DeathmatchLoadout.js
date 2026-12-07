// Deathmatch Loadouts (2026-11-29, nine-ideas batch 2 of
// docs/notes/dm-nine-ideas-batches.md). Gaymi's pick: plain Deathmatch
// and Team Deathmatch only (the Classic mode) - the special modes keep
// their own guns and rules.
//
// Your loadout = your gun + one perk, both saved:
// - the gun is the one you pick in the gun picker before the round (it
//   was already saved, settings.playWeapon);
// - the perk is picked in a row on that same picker (settings.dmPerk).
//   Picked at the start of a round it's on at once; picked later (Escape >
//   Switch Weapon) it starts when you next respawn.
// Perks: Quick Reload, High Jump, Tough (more health), Fast Run, or none.
// Bots have no perk.
//
// Online: the host keeps everyone's health, so a guest tells the host its
// perk (a `dlo:<perk>` hit message, sent on every spawn and again now and
// then in case one got lost). The host sends everyone's perks as `lo`
// ("id:perk,..."), so every screen knows how full a health bar is and the
// kill cam can show your killer's perk.
import { saveSettings } from './Game.js'
import { t } from './i18n.js'

export const DM_PERKS = ['none', 'reload', 'jump', 'health', 'run']
// The numbers are guesses.
const RELOAD_MULT = 0.7 // reload time share (30% faster)
const JUMP_MULT = 1.2 // jump speed share (about 1.4x as high)
const HEALTH_ADD = 25 // more health on top of the usual
const RUN_MULT = 1.12 // run speed share
const RESEND_S = 8 // a guest tells the host its perk again this often

export function dmPerkPick(v) {
  return DM_PERKS.includes(v) ? v : 'none'
}

export class DeathmatchLoadout {
  constructor(d) {
    this.d = d
    this.mine = dmPerkPick(this.settings?.dmPerk) // the saved pick
    this.active = this.mine // the one this life uses
    this.of = new Map() // everyone else's perk (host: told; guest: synced)
    this._sentAt = -1e9
    this._sent = ''
  }

  get settings() {
    return this.d.s?.bm?.game?.settings || null
  }

  // Classic only (both Deathmatches).
  get on() {
    return this.d.mode === 'classic'
  }

  _me(id) {
    return id === this.d.pm.myId || id === 'me'
  }

  perkOf(id) {
    if (!this.on) return 'none'
    if (this._me(id)) return this.active
    return this.of.get(id) || 'none'
  }

  maxHpFor(id, base) {
    return base + (this.perkOf(id) === 'health' ? HEALTH_ADD : 0)
  }

  // My own perk's effects (this screen's player only).
  reloadMult() {
    return this.perkOf(this.d.pm.myId) === 'reload' ? RELOAD_MULT : 1
  }

  speedMult() {
    return this.perkOf(this.d.pm.myId) === 'run' ? RUN_MULT : 1
  }

  jumpMult() {
    return this.perkOf(this.d.pm.myId) === 'jump' ? JUMP_MULT : 1
  }

  // A perk card clicked in the gun picker. `later`: picked during a round
  // (Switch Weapon) - it starts on the next respawn.
  pick(perk, later) {
    perk = dmPerkPick(perk)
    this.mine = perk
    const st = this.settings
    if (st && st.dmPerk !== perk) {
      st.dmPerk = perk
      saveSettings(st)
    }
    if (later && perk !== this.active) this.d.s?._message?.(t('dmPerkNextLife'), 2.5)
    else this._use(perk)
    this._mark()
  }

  // I (re)spawned: the saved pick is on now.
  spawned() {
    this._use(this.mine)
  }

  _use(perk) {
    const me = this.d.pm.myId
    const was = this.d.maxHpFor(me)
    this.active = perk
    if (this.d.pm.runs) this._fixHp(me, was)
    else this._tell(true)
    this.d.s?._renderHud?.()
  }

  // Host: a perk change moves a full health bar to the new full, and
  // never leaves health above the new full.
  _fixHp(id, was) {
    const hp = this.d.hp.get(id)
    if (hp === undefined) return
    const max = this.d.maxHpFor(id)
    this.d.hp.set(id, hp >= was ? max : Math.min(hp, max))
  }

  // Guest: tell the host my perk.
  _tell(now) {
    const net = this.d.s?.net
    if (!net || this.d.pm.runs) return
    const clock = performance.now() / 1000
    if (!now && this._sent === this.active && clock - this._sentAt < RESEND_S) return
    this._sent = this.active
    this._sentAt = clock
    net.queueHit(`dlo:${this.active}`, 0)
  }

  // Host: a guest's perk.
  remote(perk, by) {
    if (!by || !DM_PERKS.includes(perk)) return
    const was = this.d.maxHpFor(by)
    if (perk === 'none') this.of.delete(by)
    else this.of.set(by, perk)
    this._fixHp(by, was)
  }

  rename(a, b) {
    if (!this.of.has(a)) return
    this.of.set(b, this.of.get(a))
    this.of.delete(a)
  }

  // Every frame on every screen: my jump, and a guest's reminder.
  draw() {
    const tm = this.d.s?.bm?.tryMode
    if (tm) tm.jumpMult = this.jumpMult()
    if (this.on && this.d.pm.phase === 'play') this._tell(false)
  }

  snap(out) {
    if (!this.on) return ''
    const rows = []
    const me = this.d.pm.myId
    if (this.active !== 'none') rows.push(`${out(me)}:${this.active}`)
    for (const [id, p] of this.of) rows.push(`${out(id)}:${p}`)
    return rows.join(',')
  }

  apply(lo, ok) {
    this.of.clear()
    if (typeof lo !== 'string' || !lo) return
    for (const row of lo.split(',').slice(0, 64)) {
      const [id, p] = row.split(':')
      if (ok(id) && DM_PERKS.includes(p) && p !== 'none' && !this._me(id)) this.of.set(id, p)
    }
  }

  // A perk's name ('' for none).
  name(perk) {
    return perk && perk !== 'none' ? t(`dmPerk_${perk}`) : ''
  }

  // The perk row inside the gun picker (BuildSurvival._openWeaponPicker).
  pickerHtml() {
    if (!this.on) return ''
    const cards = DM_PERKS.map((p) => `<button type="button" class="pwp-weapon dm-perk${p === this.mine ? ' active' : ''}" data-dm-perk="${p}">
        <span class="pwp-name">${p === 'none' ? t('dmPerkNone') : t(`dmPerk_${p}`)}</span>
        <span class="dm-perk-desc">${t(`dmPerkDesc_${p}`)}</span>
      </button>`).join('')
    return `<p class="pwp-hint dm-perk-title">${t('dmPerkPick')}</p><div class="dm-perk-grid">${cards}</div>`
  }

  // The picker is open: move the highlight to the new pick.
  _mark() {
    for (const b of document.querySelectorAll('#play-weapon-pick [data-dm-perk]')) b.classList.toggle('active', b.dataset.dmPerk === this.mine)
  }

  dispose() {
    const tm = this.d.s?.bm?.tryMode
    if (tm) tm.jumpMult = 1
  }
}
