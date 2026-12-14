// Quest Maker (2026-12-14, Twentieth idea list #5): a map's maker writes a
// short chain of quests in the Map Editor ("Kill 10 zombies", "Open 3 loot
// chests", "Read 2 signs", or their own words), and anyone who Plays the
// map does them in order. The quests are saved with the map (BuildSaves:
// `quests` in the snapshot, `q` in the compact slot string, `quests` in
// Map 3's edits), so they travel with share codes, Community Maps, the
// Gallery and Export/Import.
//
// Two parts:
// - QuestMaker (`buildMode.questMaker`): the editor panel, opened by the
//   pause screen's Quests button. Edits bm.quests straight away and saves.
// - MapQuestRun (`survival.mapQuests`): the running quests while playing.
//   BuildSurvival calls note()/reach() (kills, chests, waves), BuildGadgets
//   calls note('lever'), and update() checks plates, signs and time itself.
//   Each quest done pays STEP_COINS, the whole chain ALL_COINS (small on
//   purpose: anyone can make an easy quest on their own map).
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { showPill, hidePill } from './PlayPills.js'

export const MAX_QUESTS = 6
export const STEP_COINS = 25
export const ALL_COINS = 100
const TITLE_MAX = 40
const TEXT_MAX = 60
// Goal kinds, in the picker's order. max = the biggest number allowed.
// distinct: counts different blocks (stand on 3 different plates).
export const QUEST_GOALS = [
  { ev: 'kill', max: 500, def: 10 },
  { ev: 'boss', max: 20, def: 1 },
  { ev: 'chest', max: 50, def: 3 },
  { ev: 'wave', max: 50, def: 3 },
  { ev: 'lever', max: 20, def: 1, distinct: true },
  { ev: 'plate', max: 20, def: 1, distinct: true },
  { ev: 'sign', max: 20, def: 1, distinct: true },
  { ev: 'time', max: 3600, def: 60, min: 10 },
]
const GOAL_BY_EV = new Map(QUEST_GOALS.map((g) => [g.ev, g]))
// How near a sign counts as reading it (blocks).
const SIGN_RANGE = 2.5
const POLL_S = 0.2

// Line breaks and other control characters become spaces.
const clip = (v, max) => [...String(v ?? '')].map((c) => (c.charCodeAt(0) < 32 ? ' ' : c)).join('').trim().slice(0, max)

// A map's quests checked over (they come from saves and other players, so
// untrusted): { title, steps: [{ ev, n, text }] }, or null for none.
export function cleanQuests(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.steps)) return null
  const steps = []
  for (const s of raw.steps) {
    const g = s && GOAL_BY_EV.get(s.ev)
    if (!g) continue
    const n = Math.round(Number(s.n))
    steps.push({ ev: g.ev, n: Math.min(g.max, Math.max(g.min || 1, Number.isFinite(n) ? n : g.def)), text: clip(s.text, TEXT_MAX) })
    if (steps.length >= MAX_QUESTS) break
  }
  if (!steps.length) return null
  return { title: clip(raw.title, TITLE_MAX), steps }
}

// What a quest says: the maker's own words, or the goal's.
export function questText(step) {
  if (step.text) return step.text
  if (step.ev === 'time') return t('mqGoal_time', { n: formatTime(step.n) })
  return t(`mqGoal${step.n === 1 ? 'One' : ''}_${step.ev}`, { n: step.n })
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec))
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`
}

export class MapQuestRun {
  constructor(survival) {
    this.s = survival
    this.clear()
  }

  get allowed() {
    const s = this.s
    return s.active && !s.party && !s.td && !s.escape
  }

  // A new run: the map's quests from the top (once the run is set up).
  begin() {
    this.started = true
    this.quests = cleanQuests(this.s.bm.quests)
    if (!this.quests || !this.allowed) {
      this.quests = null
      return
    }
    this.step = 0
    this.have = 0
    this.seen = new Set()
    this.done = false
    const first = questText(this.quests.steps[0])
    this.s._message(this.quests.title ? t('mqStartNamed', { title: this.quests.title, quest: first }) : t('mqStart', { quest: first }), 5)
    this._pill()
  }

  get current() {
    return this.quests && !this.done ? this.quests.steps[this.step] : null
  }

  // Something happened (a kill, a chest). key: the block, for goals that
  // count different blocks.
  note(ev, key = null, n = 1) {
    const cur = this.current
    if (!cur || cur.ev !== ev || !this.allowed) return
    if (GOAL_BY_EV.get(ev).distinct) {
      if (key === null || this.seen.has(key)) return
      this.seen.add(key)
    }
    this.have += n
    this._check()
  }

  // Got to `value` (the wave): counts the best so far.
  reach(ev, value) {
    const cur = this.current
    if (!cur || cur.ev !== ev || !this.allowed || value <= this.have) return
    this.have = value
    this._check()
  }

  update(dt) {
    const cur = this.current
    if (!cur || !this.allowed || this.s.dead) return
    if (cur.ev === 'time') {
      const before = Math.floor(this.have)
      this.have += dt
      if (Math.floor(this.have) !== before) {
        this._pill()
        this._check()
      }
      return
    }
    if (cur.ev !== 'plate' && cur.ev !== 'sign') return
    this._poll = (this._poll || 0) - dt
    if (this._poll > 0) return
    this._poll = POLL_S
    const p = this.s.bodyPos()
    if (!p) return
    const bm = this.s.bm
    if (cur.ev === 'plate') {
      const x = Math.floor(p.x)
      const z = Math.floor(p.z)
      for (const y of [Math.floor(p.y + 0.01), Math.floor(p.y - 0.2)]) {
        const key = bm._key(x, y, z)
        if (bm._blocks.get(key) === 'pressureplate') this.note('plate', key)
      }
      return
    }
    for (const [x, y, z] of this.s._findBlocks('sign')) {
      if (Math.hypot(x + 0.5 - p.x, y + 0.5 - (p.y + 1), z + 0.5 - p.z) <= SIGN_RANGE) this.note('sign', bm._key(x, y, z))
    }
  }

  _check() {
    const cur = this.current
    if (!cur) return
    if (this.have < cur.n) {
      this._pill()
      return
    }
    const s = this.s
    s._earn(STEP_COINS, 'quests')
    try { audioEngine.playSpecial?.('dingdong') } catch { /* no audio */ }
    this.step++
    this.have = 0
    this.seen.clear()
    if (this.step >= this.quests.steps.length) {
      this.done = true
      s._earn(ALL_COINS, 'quests')
      s._message(t('mqAllDone', { c: Math.round((STEP_COINS + ALL_COINS) * (s.cfg?.coinMult ?? 1)) }), 6)
      try { audioEngine.playSpecial?.('firework') } catch { /* no audio */ }
      const p = s.bodyPos()
      if (p) s._fx?.confetti?.(p.x * s.B, (p.y + 2) * s.B, p.z * s.B)
    } else {
      s._message(t('mqStepDone', { c: Math.round(STEP_COINS * (s.cfg?.coinMult ?? 1)), next: questText(this.current) }), 5)
    }
    this._pill()
  }

  _pill() {
    if (!this.quests || !this.allowed) return hidePill('mapquest')
    if (this.done) return showPill('mapquest', t('mqPillDone', { all: this.quests.steps.length }))
    const cur = this.current
    const prog = cur.ev === 'time' ? `${formatTime(this.have)}/${formatTime(cur.n)}` : cur.n > 1 ? `${Math.min(cur.n, Math.floor(this.have))}/${cur.n}` : ''
    showPill('mapquest', `${t('mqPill', { n: this.step + 1, all: this.quests.steps.length })} ${questText(cur)}${prog ? ` (${prog})` : ''}`)
  }

  clear() {
    this.started = false
    this.quests = null
    this.step = 0
    this.have = 0
    this.seen = new Set()
    this.done = false
    this._poll = 0
    hidePill('mapquest')
  }
}

// The Map Editor's Quest Maker panel.
export class QuestMaker {
  constructor(buildMode) {
    this.bm = buildMode
    this.panel = null
  }

  get isOpen() {
    return !!this.panel && this.panel.style.display === 'flex'
  }

  open() {
    if (this.bm.menuOpen) this.bm.toggleMenu()
    if (document.pointerLockElement) document.exitPointerLock()
    this._ensure()
    this.panel.style.display = 'flex'
    this._render()
  }

  close() {
    if (!this.panel) return
    this.panel.style.display = 'none'
  }

  _ensure() {
    if (this.panel) return
    const p = document.createElement('div')
    p.id = 'quest-maker-panel'
    p.style.display = 'none'
    p.innerHTML = `<div class="build-share-box">
      <h2 id="quest-maker-title"></h2>
      <p id="quest-maker-info"></p>
      <input type="text" id="quest-maker-name" class="nickname-input search-bar" maxlength="${TITLE_MAX}" autocomplete="off" />
      <div id="quest-maker-list"></div>
      <div class="quest-maker-btns">
        <button type="button" id="quest-maker-add"></button>
        <button type="button" id="quest-maker-done" class="build-share-close"></button>
      </div>
    </div>`
    document.body.appendChild(p)
    this.panel = p
    this.list = p.querySelector('#quest-maker-list')
    this.nameInput = p.querySelector('#quest-maker-name')
    // Typing shouldn't fly the camera around or press editor keys.
    p.addEventListener('keydown', (e) => {
      e.stopPropagation()
      if (e.key === 'Escape') this.close()
    })
    p.addEventListener('click', (e) => {
      if (e.target === p) this.close()
      else if (e.target.closest('#quest-maker-done')) this.close()
      else if (e.target.closest('#quest-maker-add')) this.add()
      else if (e.target.closest('[data-mq-remove]')) this.remove(Number(e.target.closest('[data-mq-remove]').dataset.mqRemove))
    })
    p.addEventListener('input', (e) => this._onInput(e))
    p.addEventListener('change', (e) => this._onInput(e))
  }

  _quests() {
    return cleanQuests(this.bm.quests) || { title: '', steps: [] }
  }

  _store(q) {
    this.bm.quests = q.steps.length ? { title: clip(q.title, TITLE_MAX), steps: q.steps } : null
    this.bm._scheduleAutosave?.()
  }

  add() {
    const q = this._quests()
    if (q.steps.length >= MAX_QUESTS) return
    q.steps.push({ ev: 'kill', n: GOAL_BY_EV.get('kill').def, text: '' })
    this._store(q)
    this._render()
  }

  remove(i) {
    const q = this._quests()
    if (!(i >= 0 && i < q.steps.length)) return
    q.steps.splice(i, 1)
    this._store(q)
    this._render()
  }

  _onInput(e) {
    const el = e.target
    const q = this._quests()
    if (el === this.nameInput) {
      // Kept in the panel even with no quests yet, saved with the first.
      this._draftTitle = el.value
      q.title = el.value
      if (q.steps.length) this._store(q)
      return
    }
    const row = el.closest('[data-mq-row]')
    if (!row) return
    const i = Number(row.dataset.mqRow)
    const step = q.steps[i]
    if (!step) return
    if (el.dataset.mq === 'ev') {
      step.ev = el.value
      step.n = GOAL_BY_EV.get(step.ev)?.def || 1
      this._store(q)
      // Its number box and hint change with the goal.
      if (e.type === 'change') this._render()
      return
    }
    if (el.dataset.mq === 'n') {
      if (e.type !== 'change') return
      const g = GOAL_BY_EV.get(step.ev)
      const n = Math.round(Number(el.value))
      step.n = Math.min(g.max, Math.max(g.min || 1, Number.isFinite(n) ? n : g.def))
      el.value = String(step.n)
    }
    if (el.dataset.mq === 'text') step.text = clip(el.value, TEXT_MAX)
    this._store(q)
  }

  _render() {
    if (!this.panel) return
    const set = (id, text) => {
      const el = this.panel.querySelector(`#${id}`)
      if (el && el.textContent !== text) el.textContent = text
    }
    set('quest-maker-title', t('mqMakerTitle'))
    set('quest-maker-info', t('mqMakerInfo', { c: STEP_COINS, all: ALL_COINS }))
    set('quest-maker-add', t('mqAdd', { n: MAX_QUESTS }))
    set('quest-maker-done', t('mqDone'))
    const q = this._quests()
    this.nameInput.placeholder = t('mqNamePlaceholder')
    if (document.activeElement !== this.nameInput) this.nameInput.value = q.title || this._draftTitle || ''
    this.panel.querySelector('#quest-maker-add').disabled = q.steps.length >= MAX_QUESTS
    this.list.textContent = ''
    if (!q.steps.length) {
      const empty = document.createElement('p')
      empty.className = 'quest-maker-empty'
      empty.textContent = t('mqEmpty')
      this.list.appendChild(empty)
      return
    }
    q.steps.forEach((step, i) => {
      const g = GOAL_BY_EV.get(step.ev)
      const row = document.createElement('div')
      row.className = 'quest-maker-row'
      row.dataset.mqRow = String(i)
      const num = document.createElement('b')
      num.className = 'quest-maker-num'
      num.textContent = `${i + 1}`
      const sel = document.createElement('select')
      sel.className = 'nickname-input'
      sel.dataset.mq = 'ev'
      sel.setAttribute('aria-label', t('mqGoalLabel'))
      for (const goal of QUEST_GOALS) {
        const o = document.createElement('option')
        o.value = goal.ev
        o.textContent = t(`mqKind_${goal.ev}`)
        sel.appendChild(o)
      }
      sel.value = step.ev
      const n = document.createElement('input')
      n.type = 'number'
      n.className = 'nickname-input quest-maker-n'
      n.dataset.mq = 'n'
      n.min = String(g.min || 1)
      n.max = String(g.max)
      n.value = String(step.n)
      n.title = step.ev === 'time' ? t('mqSeconds') : t('mqHowMany')
      n.setAttribute('aria-label', n.title)
      const text = document.createElement('input')
      text.type = 'text'
      text.className = 'nickname-input quest-maker-text'
      text.dataset.mq = 'text'
      text.maxLength = TEXT_MAX
      text.autocomplete = 'off'
      text.placeholder = questText({ ...step, text: '' })
      text.value = step.text
      text.setAttribute('aria-label', t('mqTextLabel'))
      const del = document.createElement('button')
      del.type = 'button'
      del.className = 'quest-maker-del'
      del.dataset.mqRemove = String(i)
      del.textContent = '×'
      del.setAttribute('aria-label', t('mqRemove'))
      row.append(num, sel, n, text, del)
      this.list.appendChild(row)
    })
  }
}
