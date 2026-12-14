// Co-op classes (2026-12-14, twentieth idea list #3: "Co-op classes -
// Medic, Engineer, Scout, Tank"). Owned by BuildSurvival (`s.coop`) in
// every game with waves (the same games as run perks, RunPerks.perksFor).
//
// The weapon picker at the start of a run has a "Class" row above the
// guns (like Deathmatch's perk row): None, the four classes, or Custom
// (pick any class's power + any class's bonus). The pick is remembered
// for next time. Picking the gun locks it in for the run.
//
// Each class = one bonus that is always on + one power on the Class
// Power key (` by default, Settings > Controls; a button on phones):
//   Medic     bonus: you and players near you heal slowly
//             power: Heal Pulse - heals you and everyone near you
//   Engineer  bonus: faster reloads
//             power: Auto Turret - a little gun that shoots zombies for a while
//   Scout     bonus: faster and jumps higher
//             power: Dash - a burst of speed
//   Tank      bonus: more health, takes less damage, a bit slower
//             power: Ground Stomp - knocks back and hurts zombies close by,
//                    then takes even less damage for a moment
//
// On a server the others see your class in your sync (`cls`, netState):
// "<power>.<bonus>.<heal pulses so far>". A Medic's heal reaches the
// others that way: each game heals itself when a Medic near it pulses,
// or (bonus) while it stands near a Medic. The turret is only drawn for
// you; its hits travel like your own shots (zombie hits to the host).
import * as THREE from 'three'
import { t } from './i18n.js'
import { getKeyFor, keyLabel } from './Keybinds.js'
import { showPill, hidePill } from './PlayPills.js'
import { audioEngine } from './Audio.js'

export const CLASSES = ['medic', 'engineer', 'scout', 'tank']
// Each class's power and bonus (Custom mixes them).
export const POWER_OF = { medic: 'heal', engineer: 'turret', scout: 'dash', tank: 'stomp' }
export const BONUS_OF = { medic: 'regen', engineer: 'reload', scout: 'swift', tank: 'tough' }
export const POWERS = Object.values(POWER_OF)
export const BONUSES = Object.values(BONUS_OF)
// Plain symbols (the project has no emoji in its UI).
export const ICON = { none: '–', medic: '✚', engineer: '▲', scout: '»', tank: '■', custom: '✱' }

// Guessed numbers.
export const COOLDOWN = { heal: 40, turret: 45, dash: 20, stomp: 30 } // seconds
export const HEAL_HP = 40
export const HEAL_R = 10 // blocks
export const REGEN_HP = 1 // per second, Medic bonus
export const REGEN_R = 8 // blocks, the others near a Medic
export const RELOAD_MULT = 0.75 // Engineer bonus
export const TURRET_S = 25
export const TURRET_RANGE = 18
export const TURRET_EVERY = 0.35 // seconds between shots
export const TURRET_DMG = 14 // x your damage upgrades
export const SWIFT_MULT = 1.15 // Scout bonus
export const SWIFT_JUMP = 1.2
export const DASH_S = 4
export const DASH_MULT = 1.7
export const TOUGH_HP = 50 // Tank bonus
export const TOUGH_CUT = 0.8 // damage taken x
export const TOUGH_SLOW = 0.9
export const STOMP_R = 5
export const STOMP_DMG = 40
export const GUARD_S = 5
export const GUARD_CUT = 0.6 // damage taken x, after a stomp

const STORAGE_KEY = 'gayz-coop-class-v1'
const CHOICES = ['none', ...CLASSES, 'custom']
const NET_RE = /^([a-z]{1,8})\.([a-z]{1,8})\.(\d{1,6})$/

function loadPick() {
  try {
    const d = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    return {
      cls: CHOICES.includes(d.cls) ? d.cls : 'none',
      power: POWERS.includes(d.power) ? d.power : 'heal',
      bonus: BONUSES.includes(d.bonus) ? d.bonus : 'regen',
    }
  } catch {
    return { cls: 'none', power: 'heal', bonus: 'regen' }
  }
}

// Another player's class from their sync -> { power, bonus, pulses } or null.
export function cleanNetClass(v) {
  const m = typeof v === 'string' ? NET_RE.exec(v) : null
  if (!m || !POWERS.includes(m[1]) || !BONUSES.includes(m[2])) return null
  return { power: m[1], bonus: m[2], pulses: Number(m[3]) }
}

export class CoopClasses {
  constructor(survival) {
    this.s = survival
    this.enabled = false
    this.locked = false
    this.pick = loadPick()
    this.cool = 0
    this.dash = 0
    this.guard = 0
    this.pulses = 0
    this.turret = null
    this._seenPulses = new Map()
    this._pillText = ''
  }

  // A new game. enabled: a game with waves.
  reset(enabled) {
    this.clear()
    this.enabled = !!enabled
    this.pick = loadPick()
  }

  get on() {
    return this.enabled && this.locked && this.pick.cls !== 'none'
  }

  get power() {
    if (!this.on) return ''
    return this.pick.cls === 'custom' ? this.pick.power : POWER_OF[this.pick.cls]
  }

  get bonus() {
    if (!this.on) return ''
    return this.pick.cls === 'custom' ? this.pick.bonus : BONUS_OF[this.pick.cls]
  }

  // --- what BuildSurvival multiplies by ---

  extraHealth() {
    return this.bonus === 'tough' ? TOUGH_HP : 0
  }

  hurtMult() {
    return (this.bonus === 'tough' ? TOUGH_CUT : 1) * (this.guard > 0 ? GUARD_CUT : 1)
  }

  reloadMult() {
    return this.bonus === 'reload' ? RELOAD_MULT : 1
  }

  moveMult() {
    return (this.bonus === 'swift' ? SWIFT_MULT : this.bonus === 'tough' ? TOUGH_SLOW : 1) * (this.dash > 0 ? DASH_MULT : 1)
  }

  // --- the picker row (SurvivalGuns._openWeaponPicker) ---

  pickerHtml() {
    if (!this.enabled || this.locked || this.s._switching) return ''
    const name = (c) => t(c === 'none' ? 'coopNone' : c === 'custom' ? 'coopCustom' : `coopClass_${c}`)
    const desc = (c) => t(c === 'none' ? 'coopNoneDesc' : c === 'custom' ? 'coopCustomDesc' : `coopClassDesc_${c}`)
    const cards = CHOICES.map((c) => `<button type="button" class="pwp-weapon dm-perk coop-card${c === this.pick.cls ? ' active' : ''}" data-coop-cls="${c}">
        <span class="coop-icon" aria-hidden="true">${ICON[c]}</span>
        <span class="pwp-name">${name(c)}</span>
        <span class="dm-perk-desc">${desc(c)}</span>
      </button>`).join('')
    let custom = ''
    if (this.pick.cls === 'custom') {
      const chip = (kind, id, on) => `<button type="button" class="coop-chip${on ? ' active' : ''}" data-coop-${kind}="${id}">${t(`coop${kind === 'power' ? 'Power' : 'Bonus'}_${id}`)}</button>`
      custom = `<div class="coop-custom">
        <div class="coop-custom-row"><b>${t('coopPowerLabel')}</b>${POWERS.map((id) => chip('power', id, id === this.pick.power)).join('')}</div>
        <div class="coop-custom-row"><b>${t('coopBonusLabel')}</b>${BONUSES.map((id) => chip('bonus', id, id === this.pick.bonus)).join('')}</div>
      </div>`
    }
    return `<p class="pwp-hint dm-perk-title">${t(this.s.net ? 'coopPickHintServer' : 'coopPickHint')}</p><div class="dm-perk-grid coop-grid">${cards}</div>${custom}`
  }

  // A click in the weapon picker. -> true when it was one of mine.
  onPickerClick(target) {
    const card = target.closest('[data-coop-cls],[data-coop-power],[data-coop-bonus]')
    if (!card || this.locked) return false
    if (card.dataset.coopCls) this.pick.cls = CHOICES.includes(card.dataset.coopCls) ? card.dataset.coopCls : 'none'
    if (card.dataset.coopPower && POWERS.includes(card.dataset.coopPower)) this.pick.power = card.dataset.coopPower
    if (card.dataset.coopBonus && BONUSES.includes(card.dataset.coopBonus)) this.pick.bonus = card.dataset.coopBonus
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.pick)) } catch { /* storage full or blocked */ }
    this.s._openWeaponPicker()
    return true
  }

  // The gun was picked (a new game, not a switch): the class is set.
  lockIn() {
    if (!this.enabled || this.locked) return
    this.locked = true
    if (!this.on) return
    const s = this.s
    const extra = this.extraHealth()
    if (extra) {
      s.maxHealth += extra
      s.health = Math.min(s.maxHealth, s.health + extra)
    }
    this._applySpeed()
    const cls = this.pick.cls === 'custom' ? t('coopCustom') : t(`coopClass_${this.pick.cls}`)
    s._message(t('coopYouAre', { cls, power: t(`coopPower_${this.power}`), key: this._keyName() }), 5)
    s._renderHud()
    this._pill(true)
  }

  _keyName() {
    if (this.s.bm.touch?.enabled) return t('coopKeyTouch')
    const code = getKeyFor('classPower')
    return code ? keyLabel(code) : '-'
  }

  _applySpeed() {
    const s = this.s
    if (s.perks) s.perks.applySpeed()
    else s.bm.tryMode.speedMult = (s.cfg?.moveMult ?? 1) * this.moveMult()
    s.bm.tryMode.jumpMult = this.bonus === 'swift' ? SWIFT_JUMP : 1
  }

  // --- the power ---

  // The current power's full cooldown (the phone button's ring).
  coolMax() {
    return COOLDOWN[this.power] || 1
  }

  use() {
    const s = this.s
    if (!this.on || !s.active || s.dead || s._picking) return false
    if (this.cool > 0) {
      s._message(t('coopCooling', { n: Math.ceil(this.cool) }), 1.5)
      return false
    }
    const p = this.power
    if (p === 'heal') this._heal()
    else if (p === 'turret' && !this._placeTurret()) return false
    else if (p === 'dash') {
      this.dash = DASH_S
      this._applySpeed()
    } else if (p === 'stomp') this._stomp()
    this.cool = COOLDOWN[p]
    s._message(t(`coopUsed_${p}`), 2.5)
    try { audioEngine.playLevelUp?.() } catch { /* no sound */ }
    this._pill(true)
    return true
  }

  _heal() {
    const s = this.s
    s.health = Math.min(s.maxHealth, s.health + HEAL_HP)
    // Couch Co-op's Player 2, when close.
    const c = s.couch
    if (c?.p2 && c.p2.health > 0 && c.maxHealth) {
      const me = s.bodyPos()
      if (Math.hypot(c.p2.x - me.x, c.p2.z - me.z) <= HEAL_R) c.p2.health = Math.min(c.maxHealth, c.p2.health + HEAL_HP)
    }
    // The others on a server heal themselves when they see the count go up.
    this.pulses++
    s._renderHud()
  }

  _placeTurret() {
    const s = this.s
    const B = s.B
    const me = s.bodyPos()
    const yaw = s.bm._yaw
    const x = me.x - Math.sin(yaw) * 1.5
    const z = me.z - Math.cos(yaw) * 1.5
    if (s._solid(Math.floor(x), Math.floor(me.y + 0.05), Math.floor(z))) {
      s._message(t('coopTurretNoRoom'), 2)
      return false
    }
    const y = s._groundUnder(x, me.y + 1, z)
    this._removeTurret()
    const group = new THREE.Group()
    const metal = new THREE.MeshLambertMaterial({ color: 0x6b7280 })
    const dark = new THREE.MeshLambertMaterial({ color: 0x2f3542 })
    const light = new THREE.MeshLambertMaterial({ color: 0xffc34d, emissive: 0x664400 })
    const box = (w, h, d, m, px, py, pz) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), m)
      mesh.position.set(px * B, py * B, pz * B)
      group.add(mesh)
      return mesh
    }
    box(0.7, 0.15, 0.7, dark, 0, 0.075, 0)
    box(0.12, 0.45, 0.12, metal, 0, 0.375, 0)
    const head = new THREE.Group()
    head.position.y = 0.7 * B
    group.add(head)
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.4 * B, 0.3 * B, 0.45 * B), metal)
    head.add(top)
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.1 * B, 0.1 * B, 0.55 * B), dark)
    barrel.position.z = 0.45 * B
    head.add(barrel)
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.1 * B, 0.06 * B, 0.1 * B), light)
    lamp.position.y = 0.18 * B
    head.add(lamp)
    group.position.set(x * B, y * B, z * B)
    s.bm.scene.add(group)
    this.turret = { x, y, z, left: TURRET_S, next: 0, group, head, flash: 0, barrel }
    return true
  }

  _removeTurret() {
    const tu = this.turret
    if (!tu) return
    this.turret = null
    tu.group.removeFromParent()
    tu.group.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.dispose()
      o.material.dispose()
    })
  }

  _updateTurret(dt) {
    const tu = this.turret
    if (!tu) return
    const s = this.s
    tu.left -= dt
    if (tu.left <= 0) {
      this._removeTurret()
      return
    }
    tu.next -= dt
    let best = null
    let bestD = TURRET_RANGE
    for (const z of s.zombies || []) {
      if (!(z.health > 0)) continue
      const d = Math.hypot(z.x - tu.x, z.z - tu.z)
      if (d < bestD && Math.abs(z.y - tu.y) < 6) {
        bestD = d
        best = z
      }
    }
    if (!best) return
    tu.head.rotation.y = Math.atan2(best.x - tu.x, best.z - tu.z)
    tu.barrel.scale.z = tu.next > TURRET_EVERY * 0.7 ? 0.8 : 1
    if (tu.next > 0) return
    tu.next = TURRET_EVERY
    const dmg = TURRET_DMG * (s._damageMult?.() ?? 1)
    const dir = new THREE.Vector3(best.x - tu.x, 0, best.z - tu.z).normalize()
    s.damageNumbers?.atZombie?.(best, dmg, '', 2)
    // On a server a guest's turret hits go to the host like my shots.
    if (s.net && !s.net.closed && !s.net.isHost) {
      s.net.queueHit(`z${best.id}`, dmg)
      best.flash = 0.12
    } else s.damageZombie(best, dmg, dir)
    try { audioEngine.playShot?.('suppressedsmg', true) } catch { /* no sound */ }
  }

  _stomp() {
    const s = this.s
    const me = s.bodyPos()
    const dmg = STOMP_DMG * (s._damageMult?.() ?? 1)
    for (const z of [...(s.zombies || [])]) {
      const dx = z.x - me.x
      const dz = z.z - me.z
      const d = Math.hypot(dx, dz)
      if (d > STOMP_R || Math.abs(z.y - me.y) > 3) continue
      const dir = new THREE.Vector3(dx / (d || 1), 0, dz / (d || 1))
      if (s.net && !s.net.closed && !s.net.isHost) {
        s.net.queueHit(`z${z.id}`, dmg)
        z.flash = 0.12
      } else {
        s.damageZombie(z, dmg, dir)
        // An extra shove away from you.
        if (s.zombies.includes(z)) {
          z.vx = (z.vx || 0) + dir.x * 6
          z.vz = (z.vz || 0) + dir.z * 6
        }
      }
    }
    this.guard = GUARD_S
    s._shake?.(10)
  }

  // --- every frame ---

  update(dt) {
    const s = this.s
    if (!s.active) return
    if (this.cool > 0) this.cool = Math.max(0, this.cool - dt)
    if (this.guard > 0) this.guard = Math.max(0, this.guard - dt)
    if (this.dash > 0) {
      this.dash = Math.max(0, this.dash - dt)
      if (!this.dash) this._applySpeed()
    }
    this._updateTurret(dt)
    if (!s.dead) {
      let heal = 0
      if (this.bonus === 'regen') heal += REGEN_HP * dt
      heal += this._fromOthers(dt)
      if (heal > 0 && s.health < s.maxHealth) {
        s.health = Math.min(s.maxHealth, s.health + heal)
        if (Math.floor(s.health) !== this._shownHp) {
          this._shownHp = Math.floor(s.health)
          s._renderHud()
        }
      }
    }
    this._pill()
  }

  // Medics on the server near me: their slow heal, and their pulses.
  _fromOthers(dt) {
    const net = this.s.net
    if (!net || net.closed || !net.players) return 0
    const me = this.s.bodyPos()
    let heal = 0
    let regen = false
    for (const [pid, p] of net.players) {
      const c = cleanNetClass(p.cls)
      if (!c) continue
      const seen = this._seenPulses.get(pid)
      this._seenPulses.set(pid, c.pulses)
      if (p.dead) continue
      const d = Math.hypot((p.tx ?? p.x) - me.x, (p.tz ?? p.z) - me.z)
      if (c.power === 'heal' && seen !== undefined && c.pulses > seen && d <= HEAL_R) {
        heal += HEAL_HP
        this.s._message(t('coopHealedBy', { name: p.nick || '?' }), 2)
      }
      if (c.bonus === 'regen' && d <= REGEN_R) regen = true
    }
    if (regen) heal += REGEN_HP * dt
    return heal
  }

  // The pill over the hotbar: the power, ready or counting down.
  _pill(force = false) {
    if (!this.on || this.s.dead) {
      if (this._pillText) {
        hidePill('coop')
        this._pillText = ''
      }
      return
    }
    const name = t(`coopPower_${this.power}`)
    const text = this.cool > 0 ? `${ICON[this.pick.cls]} ${name} ${Math.ceil(this.cool)}s` : `${ICON[this.pick.cls]} ${name} [${this._keyName()}]`
    if (text === this._pillText && !force) return
    this._pillText = text
    showPill('coop', text, false)
  }

  // My sync (PlayNet): what the others need to know.
  netState() {
    return this.on ? `${this.power}.${this.bonus}.${this.pulses % 1e6}` : ''
  }

  // --- saved runs ---

  serialize() {
    return { ...this.pick, locked: this.locked }
  }

  // A saved run (from storage: checked). Before RunPerks.restore, which
  // sets max health from both.
  restore(d) {
    if (!d || typeof d !== 'object' || !this.enabled) return
    this.pick = {
      cls: CHOICES.includes(d.cls) ? d.cls : 'none',
      power: POWERS.includes(d.power) ? d.power : 'heal',
      bonus: BONUSES.includes(d.bonus) ? d.bonus : 'regen',
    }
    this.locked = d.locked === true
    this._applySpeed()
  }

  // The game ended.
  clear() {
    this._removeTurret()
    const swift = this.bonus === 'swift'
    this.locked = false
    this.cool = 0
    this.dash = 0
    this.guard = 0
    this.pulses = 0
    this._seenPulses.clear()
    hidePill('coop')
    this._pillText = ''
    const tm = this.s.bm?.tryMode
    if (tm && swift) tm.jumpMult = 1
  }
}
