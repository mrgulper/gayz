// Pet Tricks (2026-12-05, tenth idea list #1: "teach your pet Sit, Roll
// Over, Play Dead and Beg with treats; show a trick to survivors for
// tips"). Owned by BuildSurvival (`s.petTricks`), stepped from its update().
// Each player's own (nothing synced).
//
// - Pet Biscuits (item `petBiscuit`): Shop Items (BISCUIT_PACK for
//   BISCUIT_COST) or Crafting. Hold them and click (phone: the fire
//   button) with a pet following you close by (PET_NEAR): the Tricks card
//   opens (CampScreen.js) - Sit, Roll Over, Play Dead, Beg.
// - Not learned yet: picking it is a lesson and eats one biscuit. The pet
//   tries it - it gets it right with `chance(lessons)` (better each time).
//   A right try counts; LESSONS right tries = learned for good.
// - Learned: free (no biscuit), it always does it.
// - Learned tricks are saved on this device per kind of pet (TRICKS_KEY:
//   all your dogs know Sit once one learned it; your Pet Zombie is its own
//   'zombie' kind) - tamed animals only last one run, so per-animal would
//   be lost. Untrusted when read.
// - Tips: a learned trick done with people watching (rescued survivors
//   with you or guarding camp, the camp's own people) within WATCH_R pays
//   TIP_COINS per watcher (up to TIP_MAX_PEOPLE), first TIP_RUNS shows a
//   run. A trick still going can't be started again.
// - The pet stands still for the trick (PlayAnimals._step / PetZombie read
//   `trick`) and `poseTrick` bends its body: Sit = back end down, Roll
//   Over = a full roll, Play Dead = flops on its side, Beg = up on its hind
//   legs. Nothing about its look changes.
// - Spectate: pets follow your body, so this goes by your body too.
//   On a server only the host's own animals (like the Frisbee).
//
// All numbers are guesses.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { openScreen, closeScreen } from './CampScreen.js'
import { animalNameKey } from './PlayAnimals.js'
import { zombieName } from './ZombieNames.js'
import { poseTrick } from './PetPose.js'

export const TRICKS_KEY = 'gayz-pet-tricks-v1'
export const TRICKS = ['sit', 'roll', 'dead', 'beg']
// Seconds each trick takes.
export const TRICK_S = { sit: 2.2, roll: 1.4, dead: 2.8, beg: 2.4 }
export const LESSONS = 3 // right tries to learn a trick
export const PET_NEAR = 8 // a pet this close joins in
export const WATCH_R = 10 // people this close watch
export const TIP_COINS = 4 // per watcher
export const TIP_MAX_PEOPLE = 4
export const TIP_RUNS = 15 // paid shows a run
export const BISCUIT_COST = 20
export const BISCUIT_PACK = 5

// How likely a lesson goes right after `n` right tries so far.
export function chance(n) {
  return Math.min(0.9, 0.4 + 0.2 * n)
}

// Every pet of mine (tamed animals following me, my Pet Zombie):
// [{ pet, kind: 'animal'|'zombie', key, name }]. `key` = what tricks are
// saved under. Shared with the Pet Bath (PetBath.js).
export function myPets(s) {
  const out = []
  if (!(s.net && !s.net.isHost)) {
    for (const a of s.animals?.list || []) {
      if (!a.tamed || a.owner || a.ridden || a.dying) continue
      out.push({ pet: a, kind: 'animal', key: a.kind, name: t(animalNameKey(a.kind)) })
    }
  }
  const z = s.pet?.pet
  if (z && s.pet.data) out.push({ pet: z, kind: 'zombie', key: 'zombie', name: zombieName(s.pet.data.name) })
  return out
}

// Who carries the flags the pet's mover reads: a tamed animal itself, the
// PetZombie owner for the Pet Zombie.
export function holderOf(s, h) {
  return h.kind === 'zombie' ? s.pet : h.pet
}

export function loadTricks() {
  const out = {}
  try {
    const v = JSON.parse(localStorage.getItem(TRICKS_KEY) || 'null')
    if (!v || typeof v !== 'object' || Array.isArray(v)) return out
    for (const key of Object.keys(v).slice(0, 200)) {
      if (!/^[A-Za-z0-9_]{1,40}$/.test(key)) continue
      const row = v[key]
      if (!row || typeof row !== 'object') continue
      const clean = {}
      for (const tr of TRICKS) {
        const n = Math.floor(Number(row[tr]))
        if (Number.isFinite(n) && n > 0) clean[tr] = Math.min(LESSONS, n)
      }
      if (Object.keys(clean).length) out[key] = clean
    }
  } catch { /* broken = fresh */ }
  return out
}

function saveTricks(v) {
  try { localStorage.setItem(TRICKS_KEY, JSON.stringify(v)) } catch { /* not kept */ }
}

export class PetTricks {
  constructor(survival) {
    this.s = survival
    this.going = null // { h, id, t, d, ok, learnedNow, show }
    this.shows = 0
    this.paid = 0
    this.lib = { chance, poseTrick, loadTricks, TRICKS, LESSONS }
  }

  possible() {
    const s = this.s
    return !!s.active && !s.dead && !!s.bm.world
  }

  // The closest pet following me (free: not fetching, bathing, sniffing).
  pick() {
    const s = this.s
    const me = s.bodyPos()
    let best = null
    let bestD = PET_NEAR
    for (const h of myPets(s)) {
      if (this.busyPet(h.pet)) continue
      const d = Math.hypot(h.pet.x - me.x, h.pet.z - me.z)
      if (d < bestD) {
        best = h
        bestD = d
      }
    }
    return best
  }

  // Busy with something else (Frisbee, Pet Sniffer, Pet Bath, a trick).
  busyPet(pet) {
    const s = this.s
    return s.frisbee?.fetch?.pet === pet || s.sniffer?.hunt?.pet === pet || s.bath?.pet === pet || this.going?.h.pet === pet
  }

  learned(key) {
    return loadTricks()[key] || {}
  }

  // Holding Pet Biscuits and clicking: the Tricks card. -> true if opened.
  open() {
    const s = this.s
    if (!this.possible()) return false
    if (this.going) {
      s._message(t('ptBusy', { name: this.going.h.name }), 2)
      return false
    }
    const h = this.pick()
    if (!h) {
      s._message(t('ptNoPet'), 3)
      return false
    }
    const known = this.learned(h.key)
    this._screen = openScreen(s, {
      title: t('ptTitle', { name: h.name }),
      build: (body, close) => {
        const note = document.createElement('p')
        note.className = 'camp-screen-note'
        note.textContent = t('ptNote', { n: LESSONS, b: this.biscuits() })
        const grid = document.createElement('div')
        grid.className = 'pt-grid'
        TRICKS.forEach((id, i) => {
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.className = 'camp-screen-btn'
          btn.dataset.trick = id
          const name = document.createElement('b')
          name.textContent = `${i + 1}. ${t(`ptTrick_${id}`)}`
          const sub = document.createElement('span')
          const n = known[id] || 0
          sub.textContent = n >= LESSONS ? t('ptLearned') : t('ptLessons', { n, m: LESSONS })
          btn.append(name, sub)
          btn.addEventListener('click', () => {
            close()
            this.ask(id, h)
          })
          grid.appendChild(btn)
        })
        body.append(note, grid)
      },
      onKey: (e, down) => {
        if (!down) return
        const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code)
        if (i < 0) return
        closeScreen()
        this.ask(TRICKS[i], h)
      },
    })
    return true
  }

  // Asks the pet `h` for trick `id`. -> true if it starts.
  ask(id, h = this.pick()) {
    const s = this.s
    if (!TRICKS.includes(id) || !h || this.going || !this.possible()) return false
    const all = loadTricks()
    const row = all[h.key] || {}
    const n = row[id] || 0
    const known = n >= LESSONS
    let ok = true
    let learnedNow = false
    if (!known) {
      // A lesson: one biscuit, and it may get it wrong.
      if (!s.inv?.has('petBiscuit')) {
        s._message(t('ptNoBiscuit'), 3)
        return false
      }
      s.inv.takeItem('petBiscuit')
      ok = Math.random() < chance(n)
      if (ok) {
        row[id] = n + 1
        all[h.key] = row
        saveTricks(all)
        learnedNow = row[id] >= LESSONS
      }
    }
    // A wrong try: it just sits there tilting its head, then gives up -
    // drawn as a short, half-hearted Sit.
    const d = ok ? TRICK_S[id] : 1.2
    this.going = { h, id: ok ? id : 'sit', t: 0, d, ok, learnedNow, show: known }
    holderOf(s, h).trick = this.going
    if (ok) this._sound(id === 'dead' ? 'thud' : 'pop')
    s._message(ok ? t('ptDoing', { name: h.name, trick: t(`ptTrick_${id}`) }) : t('ptConfused', { name: h.name }), 2)
    return true
  }

  // How many Pet Biscuits I carry.
  biscuits() {
    const inv = this.s.inv
    if (!inv) return 0
    let n = 0
    for (const list of [inv.grid, inv.hotbar]) for (const it of list) if (it?.kind === 'item' && it.id === 'petBiscuit') n += it.n || 0
    return n
  }

  update(dt) {
    const g = this.going
    if (!g) return
    const s = this.s
    const still = myPets(s).some((h) => h.pet === g.h.pet)
    if (!still || s.dead) return this._end(false)
    g.t += dt
    if (g.t >= g.d) this._end(true)
  }

  _end(finished) {
    const g = this.going
    if (!g) return
    const s = this.s
    this.going = null
    const who = holderOf(s, g.h)
    if (who && who.trick === g) who.trick = null
    const grp = g.h.pet.group
    if (grp) {
      grp.rotation.x = 0
      grp.rotation.z = 0
    }
    if (!finished) return
    if (!g.ok) return
    this.shows++
    s.stats.petTricks = (s.stats.petTricks || 0) + 1
    if (g.learnedNow) {
      s._message(t('ptLearnedNow', { name: g.h.name, trick: t(`ptTrick_${g.id}`) }), 3.5)
      this._sound('chime')
      this._sparkle(g.h.pet)
      return
    }
    if (!g.show) {
      const n = (this.learned(g.h.key)[g.id] || 0)
      s._message(t('ptGoodTry', { name: g.h.name, n, m: LESSONS }), 2.5)
      return
    }
    // A learned trick: anyone watching tips.
    const people = this.watchers(g.h.pet)
    if (people > 0 && this.paid < TIP_RUNS) {
      this.paid++
      const before = s._coinsEarned
      s._earn(TIP_COINS * Math.min(TIP_MAX_PEOPLE, people), 'minigames')
      s._message(t('ptTips', { n: people, c: s._coinsEarned - before }), 3)
      this._sound('chime')
      s._renderHud?.()
    } else {
      s._message(t('ptGoodPet', { name: g.h.name }), 2)
    }
  }

  // People close enough to the pet to watch: rescued survivors (with you
  // or guarding camp) and the camp's own people.
  watchers(pet) {
    const s = this.s
    let n = 0
    for (const h of s.survivors?.helpers || []) {
      if (Math.hypot(h.x - pet.x, h.z - pet.z) < WATCH_R) n++
    }
    for (const npc of s.camp?.npcs || []) {
      if (Math.hypot(npc.x - pet.x, npc.z - pet.z) < WATCH_R) n++
    }
    return n
  }

  _sparkle(pet) {
    const s = this.s
    const B = s.B
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2
      s._fx?.spark(pet.x * B, (pet.y + 1.2) * B, pet.z * B, { life: 0.7, from: 0.14, to: 0.04, gravity: 3, color: i % 2 ? 0xffe14a : 0xffffff, vel: { x: Math.cos(a) * 2 * B, y: 2.5 * B, z: Math.sin(a) * 2 * B } })
    }
  }

  _sound(kind) {
    try { audioEngine.playSpecial?.(kind) } catch { /* no audio */ }
  }

  // A new run.
  clear() {
    this._end(false)
    this.shows = 0
    this.paid = 0
  }
}
