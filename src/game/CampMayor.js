// Camp Mayor (2026-11-29, ten-ideas batch 8: "server vote between waves;
// the mayor picks a rule of the day"). Owned by BuildCamp (`camp.mayor`),
// only in a normal game with the camp (not party modes, Tower Defense,
// Escape Rooms, Zombie Rush or Speedrun).
//
// Gaymi's answers: a vote every VOTE_EVERY waves (that break is VOTE_BREAK
// seconds long, the others stay short); playing alone you're always the
// mayor and just pick; the rules are Double Coins, Low Gravity, Snowballs
// Only, Knives Only, Fast Feet, Slow Zombies, Giant Zombies, Tiny Zombies
// and Custom (the mayor mixes coins, gravity, run speed, zombie speed and
// zombie size).
//
// - Phases: 'vote' (VOTE_S: everyone taps a name, or keys 1-8; most votes
//   wins, a tie or no votes = a random pick among the tied), 'pick'
//   (PICK_S, PICK_ALONE_S alone: the mayor taps a rule, keys 1-9; no pick
//   = a random one), then 'rule' until the next vote. The rule stays on
//   through the next vote until a new one is picked.
// - Whoever runs the waves (alone, or the host) runs the vote. Online it
//   all rides in `my` with my state (api/_lib/servers.js cleanMy): the
//   host sends the vote number, phase, seconds left, candidates, counts,
//   mayor, rule and custom mix; a guest sends its vote (`b` = 1 + the
//   candidate) and, when it's the mayor, its pick (`r`, `cu`). Guests
//   follow the host's.
// - What a rule does, on every screen: coins (_coinMult), gravity
//   (MoonTrip), run speed (BuildTryMode), weapons (BuildSurvival.shoot),
//   snowballs handed out each wave, zombie size (_makeZombie, so guests
//   see it too). Only where the waves run: zombie speed (_updateZombie)
//   and health (_spawnZombie - the host's snapshot carries it).
// - A podium with a live sign at camp, and a pill with the rule.
// Numbers are guesses.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter, openCampBlock } from './CampTrophies.js'
import { openScreen, closeScreen, screenOpen } from './CampScreen.js'
import { showPill, hidePill } from './PlayPills.js'
import { gunsLeft } from './GunRules.js'
import { glueStill } from './GlueStill.js'

export const VOTE_EVERY = 5
export const VOTE_S = 8
export const PICK_S = 7
export const PICK_ALONE_S = 15
export const VOTE_BREAK = VOTE_S + PICK_S + 1 // seconds (alone: PICK_ALONE_S + 1, the same)
export const MAX_CANDS = 8
export const SNOW_GIVE = 12 // snowballs each wave under Snowballs Only
export const SNOW_MULT = 10 // a snowball's damage under Snowballs Only (4 -> 40)

// The custom mix: five dials, three steps each (the first is normal).
export const CUSTOM_DIALS = [
  { id: 'coin', steps: [1, 2, 3] },
  { id: 'grav', steps: [1, 0.6, 0.35] },
  { id: 'speed', steps: [1, 1.3, 1.6] },
  { id: 'zSpeed', steps: [1, 0.6, 1.4] },
  { id: 'zSize', steps: [1, 0.6, 1.5] },
]
const CUSTOM_RE = /^[0-2]{5}$/
export const RULE_IDS = ['coins', 'lowGrav', 'snow', 'knives', 'fast', 'slowZ', 'giant', 'tiny', 'custom']
const RULES = {
  coins: { coin: 2 },
  lowGrav: { grav: 0.4 },
  snow: { weapons: 'snow' },
  knives: { weapons: 'melee' },
  fast: { speed: 1.4 },
  slowZ: { zSpeed: 0.6 },
  giant: { zSize: 1.5, zHp: 2, coin: 1.5 },
  tiny: { zSize: 0.6, zHp: 0.7, zSpeed: 1.3 },
}
const NONE = {}
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const PHASES = { v: 'vote', p: 'pick', r: 'rule' }
const PH_CODE = { vote: 'v', pick: 'p', rule: 'r' }

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

// What a custom mix does.
export function customFx(cu) {
  const d = CUSTOM_RE.test(cu || '') ? cu.split('').map(Number) : [0, 0, 0, 0, 0]
  const fx = {}
  CUSTOM_DIALS.forEach((dial, i) => { fx[dial.id] = dial.steps[d[i]] })
  // Giant ones are tougher, tiny ones softer.
  fx.zHp = fx.zSize > 1 ? 2 : fx.zSize < 1 ? 0.7 : 1
  return fx
}

export function ruleFx(rule, cu) {
  if (rule === 'custom') return customFx(cu)
  return RULES[rule] || NONE
}

// Another player's `my` from a sync. -> a clean copy, or null.
export function cleanMy(v) {
  if (!v || typeof v !== 'object') return null
  const n = Number(v.n)
  if (!Number.isInteger(n) || n < 0 || n > 1e6) return null
  const id = (x) => (typeof x === 'string' && ID_RE.test(x) ? x : '')
  const c = Array.isArray(v.c) ? v.c.slice(0, MAX_CANDS).map(id).filter(Boolean) : []
  const counts = Array.isArray(v.v) ? v.v.slice(0, MAX_CANDS).map((x) => Math.max(0, Math.min(64, Math.round(Number(x) || 0)))) : []
  const b = Math.round(Number(v.b) || 0)
  return {
    n,
    ph: PHASES[v.ph] ? v.ph : '',
    t: Math.max(0, Math.min(60, Math.round(Number(v.t) || 0))),
    c,
    v: counts,
    m: id(v.m),
    r: RULE_IDS.includes(v.r) ? v.r : '',
    cu: typeof v.cu === 'string' && CUSTOM_RE.test(v.cu) ? v.cu : '',
    b: b >= 1 && b <= MAX_CANDS ? b : 0,
  }
}

export class CampMayor {
  constructor(camp) {
    this.camp = camp
    this.off = false
    this.group = null
    this.spot = null
    this.n = 0 // the vote number
    this.phase = '' // '' (no mayor yet), 'vote', 'pick', 'rule'
    this.left = 0
    this.cands = [] // ids
    this.counts = []
    this.votes = new Map() // id -> candidate index (where the vote runs)
    this.mine = -1
    this.mayorId = ''
    this.rule = ''
    this.custom = '00000'
    this._picked = false // my pick sent (a guest mayor)
    this._draft = '00000'
    this._remote = new Map() // pid -> their last `my`
    this._wave = -1
    this._el = null
    this._key = null
    this._sign = null
    this._signText = ''
    this._shown = ''
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  get net() {
    const n = this.s.net
    return n && !n.closed && !n.lobby ? n : null
  }

  get myId() {
    return this.net?.playerId || 'me'
  }

  // Do I run the vote? Alone, or the host.
  get runs() {
    return !this.net || !!this.net.isHost
  }

  get alone() {
    return !this.net || this.net.players.size === 0
  }

  get iAmMayor() {
    return !!this.mayorId && this.mayorId === this.myId
  }

  build(avoid = []) {
    const s = this.s
    if (s.party || s.td || s.escape || s.speedrun || s.cfg?.mode === 'zombieRush') {
      this.off = true
      return
    }
    if (this.group) return
    // The camp is full: one block anywhere (no Use prompt, so it can sit
    // close to the others).
    this.spot = findCampSpot(this.camp, 1, 1, avoid) || findCampSpot(this.camp, 1, 0, avoid) || openCampBlock(this.camp, avoid)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const box = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * B, h * B, d * B), mat)
      m.position.set(x * B, y * B, z * B)
      g.add(m)
      return m
    }
    // A little wooden podium with a red front and a gold star.
    box(0.8, 1, 0.5, new THREE.MeshLambertMaterial({ color: 0x7a4a24 }), 0, 0.5, 0)
    box(0.86, 0.06, 0.6, new THREE.MeshLambertMaterial({ color: 0x4a2e16 }), 0, 1.03, -0.03)
    box(0.7, 0.6, 0.02, new THREE.MeshLambertMaterial({ color: 0xb8323a }), 0, 0.55, 0.26)
    box(0.22, 0.22, 0.03, new THREE.MeshBasicMaterial({ color: 0xffd23f }), 0, 0.6, 0.28).rotation.z = Math.PI / 4
    box(0.05, 1.4, 0.05, new THREE.MeshLambertMaterial({ color: 0x3a2412 }), 0.36, 1.7, -0.2)
    box(0.36, 0.24, 0.02, new THREE.MeshLambertMaterial({ color: 0x2f6fd0 }), 0.18, 2.25, -0.2)
    const title = makeLabel(t('mySign'), 512, 44, '#ffd77a')
    title.scale.set(1.8 * B, 0.34 * B, 1)
    title.position.set(0, 2.75 * B, 0)
    g.add(title)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    glueStill(this, g)
    this._refreshSign()
  }

  // --- What the rule does (1 = nothing) ---

  fx() {
    return this.rule ? ruleFx(this.rule, this.custom) : NONE
  }

  coinMult() {
    return this.fx().coin ?? 1
  }

  gravity() {
    return this.fx().grav ?? 1
  }

  speed() {
    return this.fx().speed ?? 1
  }

  zombieSpeed() {
    return this.fx().zSpeed ?? 1
  }

  snowMult() {
    return this.fx().weapons === 'snow' ? SNOW_MULT : 1
  }

  // Can this weapon fire now? (Snowballs are thrown from the hotbar, not
  // fired, so they're never stopped.)
  allows(w) {
    const only = this.fx().weapons
    if (!only) return true
    // (A lobby whose host allows no blade: the law can't be kept - GunRules.js.)
    if (only === 'melee') return !!w?.melee || !gunsLeft(this.s, (g) => g.melee)
    return false
  }

  // A blocked shot: say why (now and then).
  blocked() {
    const now = performance.now()
    if (now - (this._saidAt || 0) < 2500) return
    this._saidAt = now
    this.s._message(t(this.fx().weapons === 'snow' ? 'myOnlySnow' : 'myOnlyKnives'), 2.5)
  }

  // A new zombie, on every screen: its size.
  dress(zb) {
    const k = this.fx().zSize ?? 1
    if (k === 1 || !zb?.group) return
    zb.size = (zb.size || 1) * k
    zb.group.scale.multiplyScalar(k)
  }

  // ...and where the waves run, its health.
  toughen(zb) {
    const k = this.fx().zHp ?? 1
    if (k === 1 || !zb) return
    zb.health *= k
    zb.maxHealth *= k
  }

  // --- The vote ---

  // A wave was just cleared (BuildSurvival): a vote after this one?
  due(wave) {
    return !this.off && this.runs && wave > 0 && wave % VOTE_EVERY === 0
  }

  // Where the vote runs: start it (alone: straight to the pick).
  startVote() {
    this.n++
    this.votes.clear()
    this.mine = -1
    this._picked = false
    this._draft = this.rule === 'custom' ? this.custom : '00000'
    if (this.alone) {
      this.cands = [this.myId]
      this.counts = [0]
      this._toPick(this.myId, PICK_ALONE_S)
      return
    }
    const ids = [this.myId, ...[...this.net.players.keys()].filter((id) => ID_RE.test(id))].slice(0, MAX_CANDS)
    this.cands = ids
    this.counts = ids.map(() => 0)
    this.phase = 'vote'
    this.left = VOTE_S
    sfx('bell')
    this.render()
  }

  vote(i) {
    if (this.phase !== 'vote' || i < 0 || i >= this.cands.length) return
    this.mine = i
    if (this.runs) {
      this.votes.set(this.myId, i)
      this._count()
    }
    this.render()
  }

  _count() {
    this.counts = this.cands.map(() => 0)
    for (const i of this.votes.values()) if (i >= 0 && i < this.counts.length) this.counts[i]++
  }

  _winner() {
    const most = Math.max(0, ...this.counts)
    const tied = this.cands.filter((_, i) => (this.counts[i] || 0) === most)
    return tied[Math.floor(Math.random() * tied.length)] || this.myId
  }

  _toPick(id, secs = PICK_S) {
    this.mayorId = id
    this.phase = 'pick'
    this.left = secs
    const nick = this.nickOf(id)
    if (!this.alone) this.s._message(t(this.iAmMayor ? 'myYouWon' : 'myWon', { name: nick }), 3)
    this.render()
  }

  // The mayor picks (me, or a guest mayor's pick at the host).
  pick(rule, cu = '00000') {
    if (this.phase !== 'pick' || !RULE_IDS.includes(rule)) return
    if (!this.runs) {
      // A guest mayor: send it; the host's sync sets it.
      if (!this.iAmMayor) return
      this._myPick = { r: rule, cu }
      this._picked = true
      closeScreen()
      this.render()
      return
    }
    this._setRule(rule, CUSTOM_RE.test(cu) ? cu : '00000')
  }

  _setRule(rule, cu) {
    this.rule = rule
    this.custom = rule === 'custom' ? cu : '00000'
    this.phase = 'rule'
    this.left = 0
    if (screenOpen() && this._customOpen) closeScreen()
    this._announce()
    this.render()
  }

  _announce() {
    const key = `${this.n}:${this.rule}`
    if (this._shown === key) return
    this._shown = key
    sfx('chime')
    this.s._message(t('myRuleSet', { name: this.nickOf(this.mayorId), rule: t(`myRule_${this.rule}`) }), 4)
    // Snowballs Only: a handful right away.
    if (this.rule === 'snow') this._giveSnow()
  }

  _giveSnow() {
    this.s.inv?.add({ kind: 'item', id: 'snowball', n: SNOW_GIVE })
  }

  nickOf(id) {
    if (!id) return ''
    if (id === this.myId) return (this.s.bm.game?.settings?.nickname || '').trim() || 'Survivor'
    return this.net?.players.get(id)?.nick || 'Survivor'
  }

  // --- Online ---

  netState() {
    if (this.off || !this.n) return null
    if (this.runs) {
      return { n: this.n, ph: PH_CODE[this.phase] || '', t: Math.ceil(this.left), c: this.cands, v: this.counts, m: this.mayorId, r: this.rule, cu: this.custom }
    }
    const out = { n: this.n, b: this.mine >= 0 ? this.mine + 1 : 0 }
    if (this._myPick) Object.assign(out, this._myPick)
    return out
  }

  // Another player's `my` (cleaned), every sync. host: it's the host's.
  remote(pid, my, { host = false } = {}) {
    if (this.off) return
    if (!my) {
      this._remote.delete(pid)
      return
    }
    this._remote.set(pid, my)
    if (host && !this.runs) this._follow(my)
    if (!this.runs || my.n !== this.n) return
    // At the host: a guest's vote, or the guest mayor's pick.
    if (this.phase === 'vote' && my.b && this.cands.includes(pid)) {
      this.votes.set(pid, my.b - 1)
      this._count()
      this.render()
    }
    if (this.phase === 'pick' && pid === this.mayorId && my.r) this._setRule(my.r, my.cu)
  }

  // A guest: the host's vote and rule.
  _follow(h) {
    if (h.n !== this.n) {
      this.n = h.n
      this.mine = -1
      this._myPick = null
      this._picked = false
    }
    this.phase = PHASES[h.ph] || ''
    this.left = h.t
    this.cands = h.c
    this.counts = h.v
    this.mayorId = h.m
    const was = this.rule
    this.rule = h.r
    this.custom = h.r === 'custom' ? h.cu || '00000' : '00000'
    if (this.phase === 'rule' && this.rule && (was !== this.rule || this._shown !== `${this.n}:${this.rule}`)) this._announce()
    this.render()
  }

  forget(pid) {
    this._remote.delete(pid)
    this.votes.delete(pid)
  }

  // --- Every frame ---

  update(dt) {
    if (this.off) return
    const s = this.s
    // Where the vote runs: the clock.
    if (this.runs && (this.phase === 'vote' || this.phase === 'pick')) {
      this.left -= dt
      if (this.left <= 0) {
        if (this.phase === 'vote') this._toPick(this._winner())
        else {
          // No pick in time: the custom mix being set, or a random rule.
          const rule = this._customOpen ? 'custom' : RULE_IDS[Math.floor(Math.random() * (RULE_IDS.length - 1))]
          this._setRule(rule, this._draft)
        }
      } else this.render()
    } else if (!this.runs && (this.phase === 'vote' || this.phase === 'pick')) {
      this.left = Math.max(0, this.left - dt)
    }
    // Snowballs Only: more each wave.
    if (this._wave !== s.wave) {
      if (this._wave >= 0 && s.wave > this._wave && this.rule === 'snow' && this.phase === 'rule') this._giveSnow()
      this._wave = s.wave
    }
    // The pill and the sign.
    if (this.rule && s.active) showPill('mayor', t('myPill', { name: this.nickOf(this.mayorId), rule: t(`myRule_${this.rule}`) }))
    else hidePill('mayor')
    this._refreshSign()
  }

  _refreshSign() {
    if (!this.group) return
    const text = this.rule ? t('mySignNow', { name: this.nickOf(this.mayorId), rule: t(`myRule_${this.rule}`) }) : t('mySignNone', { n: VOTE_EVERY })
    if (text === this._signText) return
    this._signText = text
    if (this._sign) {
      this._sign.material.map?.dispose()
      this._sign.material.dispose()
      this._sign.removeFromParent()
    }
    const sp = makeLabel(text, 768, 34, '#ffffff')
    sp.scale.set(2.6 * this.B, 0.3 * this.B, 1)
    sp.position.set(0, 2.42 * this.B, 0)
    this.group.add(sp)
    this._sign = sp
  }

  // --- The panel ---

  _buttons() {
    if (this.phase === 'vote') return this.cands.map((id, i) => ({ key: i + 1, name: this.nickOf(id), note: t('myVotes', { n: this.counts[i] || 0 }), on: this.mine === i, go: () => this.vote(i) }))
    if (this.phase === 'pick' && this.iAmMayor && !this._picked) {
      return RULE_IDS.map((r, i) => ({ key: i + 1, name: t(`myRule_${r}`), note: t(`myRuleNote_${r}`), on: this.rule === r, go: () => (r === 'custom' ? this.openCustom() : this.pick(r)) }))
    }
    return []
  }

  render() {
    const s = this.s
    const show = s.active && (this.phase === 'vote' || this.phase === 'pick')
    if (!show) {
      this._close()
      return
    }
    const secs = Math.max(0, Math.ceil(this.left))
    const title = this.phase === 'vote' ? t('myVoteTitle', { n: secs })
      : this.iAmMayor ? (this._picked ? t('myPickSent') : t('myPickTitle', { n: secs }))
      : t('myPicking', { name: this.nickOf(this.mayorId), n: secs })
    const btns = this._buttons()
    const sig = `${this.phase}|${btns.map((b) => b.name).join(',')}`
    if (!this._el) {
      const el = document.createElement('div')
      el.id = 'mayor-vote'
      el.innerHTML = '<div class="mayor-vote-title"></div><div class="mayor-vote-row"></div>'
      document.body.appendChild(el)
      this._el = el
      this._key = (e) => {
        if (screenOpen() || e.target?.closest?.('input, textarea')) return
        // (The owner's vote first, if I haven't voted in it - LiveExtras.js.)
        if (document.getElementById('crowd-vote')?.dataset.voted === '') return
        const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
        const list = this._buttons()
        if (!m || !list.length) return
        const b = list[Number(m[1]) - 1]
        if (!b) return
        e.preventDefault()
        e.stopPropagation()
        b.go()
      }
      window.addEventListener('keydown', this._key, true)
    }
    const titleEl = this._el.querySelector('.mayor-vote-title')
    if (titleEl.textContent !== title) titleEl.textContent = title
    const row = this._el.querySelector('.mayor-vote-row')
    if (row.dataset.sig !== sig) {
      row.dataset.sig = sig
      row.textContent = ''
      for (const b of btns) {
        const el = document.createElement('button')
        el.type = 'button'
        el.innerHTML = '<span class="mayor-vote-key"></span><span class="mayor-vote-name"></span><span class="mayor-vote-note"></span>'
        el.querySelector('.mayor-vote-key').textContent = String(b.key)
        el.querySelector('.mayor-vote-name').textContent = b.name
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault()
          this._buttons()[b.key - 1]?.go()
        })
        row.appendChild(el)
      }
    }
    row.querySelectorAll('button').forEach((el, i) => {
      const b = btns[i]
      if (!b) return
      const note = el.querySelector('.mayor-vote-note')
      if (note.textContent !== b.note) note.textContent = b.note
      el.classList.toggle('on', !!b.on)
    })
  }

  // The mayor's Custom mix: five dials, three steps each.
  openCustom() {
    if (this.phase !== 'pick' || !this.iAmMayor) return
    this._customOpen = true
    openScreen(this.s, {
      title: t('myCustomTitle'),
      onClose: () => { this._customOpen = false },
      build: (body) => {
        const note = document.createElement('p')
        note.className = 'my-custom-note'
        note.textContent = t('myCustomNote')
        body.appendChild(note)
        const d = this._draft.split('').map(Number)
        CUSTOM_DIALS.forEach((dial, i) => {
          const line = document.createElement('div')
          line.className = 'my-custom-row'
          const label = document.createElement('b')
          label.textContent = t(`myDial_${dial.id}`)
          line.appendChild(label)
          const opts = document.createElement('div')
          opts.className = 'my-custom-opts'
          dial.steps.forEach((_, j) => {
            const b = document.createElement('button')
            b.type = 'button'
            b.className = 'my-custom-opt'
            b.textContent = t(`myDial_${dial.id}_${j}`)
            b.classList.toggle('on', d[i] === j)
            b.addEventListener('click', () => {
              d[i] = j
              this._draft = d.join('')
              opts.querySelectorAll('button').forEach((o, k) => o.classList.toggle('on', k === j))
            })
            opts.appendChild(b)
          })
          line.appendChild(opts)
          body.appendChild(line)
        })
        const go = document.createElement('button')
        go.type = 'button'
        go.className = 'my-custom-go'
        go.textContent = t('myCustomGo')
        go.addEventListener('click', () => this.pick('custom', this._draft))
        body.appendChild(go)
      },
    })
  }

  _close() {
    if (!this._el) return
    this._el.remove()
    this._el = null
    window.removeEventListener('keydown', this._key, true)
  }

  dispose() {
    this._close()
    if (this._customOpen) closeScreen(false)
    hidePill('mayor')
    if (this.group) {
      this.group.traverse((o) => {
        o.geometry?.dispose()
        o.material?.map?.dispose()
        o.material?.dispose()
      })
      this.group.removeFromParent()
    }
    this.group = null
    this._sign = null
  }
}

CampMayor.prototype.lib = { VOTE_EVERY, VOTE_S, PICK_S, PICK_ALONE_S, VOTE_BREAK, SNOW_GIVE, SNOW_MULT, RULE_IDS, CUSTOM_DIALS, cleanMy, ruleFx, customFx }
