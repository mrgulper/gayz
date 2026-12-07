// Zombie Translator (2026-11-29, ten ideas batch 2). A free on/off switch
// (Settings > Gameplay > Zombie Translator, or its key, U by default):
// while it's on, zombies near you "talk" - funny speech bubbles beside
// their heads that fit what they're doing: just showing up, a boss
// arriving, chasing you up close, getting hit, nearly dead, a friend just
// killed nearby, mumbling to themselves, or cheering when you go down.
// Only on your own screen (nothing is sent to a server), so every player
// picks for themselves. Owned by BuildSurvival (`s.translator`), stepped
// from its update(); it only watches s.zombies, so the zombie code itself
// knows nothing about it.
//
// The lines are text keys zt<Kind><n> (i18n/translator-<lang>.js), LINES
// says how many of each kind there are. Guessed numbers below.
import { speechBubble, disposeBubble, fadeBubble } from './SpeechBubble.js'
import { saveSettings } from './Game.js'
import { t } from './i18n.js'

export const LINES = { spawn: 6, boss: 5, chase: 10, hit: 8, low: 6, mourn: 6, idle: 10, win: 5 }
// At most this many bubbles at once, one new one every GAP_S seconds
// (a boss and a mourning friend may skip the wait), each up BUBBLE_S.
export const MAX_BUBBLES = 3
const GAP_S = 0.9
const BUBBLE_S = 3.2
// Blocks: "up close" (chasing lines) and how far away a zombie may still
// talk. A zombie talks again on its own after IDLE_S[0]..[1] seconds.
const CLOSE = 7
const FAR = 24
const IDLE_S = [6, 14]
// Chances that a hit / a new zombie says something.
const HIT_CHANCE = 0.55
const SPAWN_CHANCE = 0.3

// The switch's key in a game: flips Settings > Gameplay > Zombie Translator.
export function toggleTranslator(game) {
  if (!game?.settings) return false
  game.settings.zombieTranslator = !game.settings.zombieTranslator
  const box = document.getElementById('ms-zombie-translator')
  if (box) box.checked = game.settings.zombieTranslator
  saveSettings(game.settings)
  return game.settings.zombieTranslator
}

export class ZombieTranslator {
  constructor(survival) {
    this.s = survival
    // zombie -> { hp, cd, close, last }
    this.seen = new Map()
    this.bubbles = []
    this.gap = 0
    this._wasDead = false
  }

  get on() {
    return !!this.s.bm.game?.settings?.zombieTranslator
  }

  update(dt) {
    const s = this.s
    if (!this.on || !s.active) {
      if (this.bubbles.length || this.seen.size) this.clear()
      return
    }
    this.gap = Math.max(0, this.gap - dt)
    const me = s.bodyPos()
    const live = new Set(s.zombies)
    // Gone since last frame: killed ones get a friend nearby mourning them.
    for (const z of [...this.seen.keys()]) {
      if (live.has(z)) continue
      this.seen.delete(z)
      if (z.health <= 0) {
        const friend = this._nearest(z, 10)
        if (friend) this.say(friend, 'mourn', true)
      }
    }
    for (const z of s.zombies) {
      if (!z.group || z.rise) continue
      const d = me ? Math.hypot(z.x - me.x, z.z - me.z) : Infinity
      let st = this.seen.get(z)
      if (!st) {
        st = { hp: z.health, cd: rand(IDLE_S) * 0.5, close: false, last: '' }
        this.seen.set(z, st)
        if (z.boss) this.say(z, 'boss', true)
        else if (d < FAR && Math.random() < SPAWN_CHANCE) this.say(z, 'spawn')
        continue
      }
      // Hit (health went down), maybe almost dead.
      if (z.health < st.hp) {
        if (z.health > 0 && Math.random() < HIT_CHANCE) this.say(z, z.health / (z.maxHealth || 1) < 0.3 ? 'low' : 'hit')
      }
      st.hp = z.health
      // Coming up close.
      if (d < CLOSE && !st.close) {
        st.close = true
        this.say(z, 'chase')
      } else if (d > CLOSE + 3) st.close = false
      // Now and then something on its own.
      st.cd -= dt
      if (st.cd <= 0) {
        st.cd = rand(IDLE_S)
        if (d < FAR) this.say(z, d < CLOSE ? 'chase' : 'idle')
      }
    }
    // I just went down: the nearest zombie cheers.
    const dead = !!s.dead
    if (dead && !this._wasDead && me) {
      const z = this._nearest(me, FAR)
      if (z) this.say(z, 'win', true)
    }
    this._wasDead = dead
    this._stepBubbles(dt)
  }

  // A line of this kind over zombie z. force: even if a bubble came just
  // now (still never more than MAX_BUBBLES).
  say(z, kind, force = false) {
    if (!z?.group || !LINES[kind]) return false
    const mine = this.bubbles.find((b) => b.z === z)
    if (!force && this.gap > 0) return false
    if (!mine && this.bubbles.length >= MAX_BUBBLES) {
      if (!force) return false
      this._drop(this.bubbles[0])
    }
    const st = this.seen.get(z)
    let n = 1 + Math.floor(Math.random() * LINES[kind])
    const key = () => `zt${kind[0].toUpperCase()}${kind.slice(1)}${n}`
    // Not the same line twice in a row from one zombie.
    if (st && st.last === key() && LINES[kind] > 1) n = (n % LINES[kind]) + 1
    if (st) st.last = key()
    if (mine) this._drop(mine)
    const sprite = speechBubble(t(key()), this.s.B)
    // Beside the head, also for a big (boss) or tall zombie.
    sprite.position.y = (this.s.zombieHeight * (z.size || 1) * (z.tall || 1) - 0.25) * this.s.B
    z.group.add(sprite)
    this.bubbles.push({ z, sprite, left: BUBBLE_S, key: key() })
    this.gap = GAP_S
    return true
  }

  _stepBubbles(dt) {
    const live = new Set(this.s.zombies)
    for (const b of [...this.bubbles]) {
      b.left -= dt
      if (b.left <= 0 || !live.has(b.z)) this._drop(b)
      else fadeBubble(b.sprite, b.left)
    }
  }

  // The zombie nearest a spot (blocks), not counting `not`, within range.
  _nearest(at, range) {
    let best = null
    let bestD = range
    for (const z of this.s.zombies) {
      if (z === at || !z.group || z.rise) continue
      const d = Math.hypot(z.x - at.x, z.z - at.z)
      if (d < bestD) {
        bestD = d
        best = z
      }
    }
    return best
  }

  _drop(b) {
    disposeBubble(b.sprite)
    const i = this.bubbles.indexOf(b)
    if (i >= 0) this.bubbles.splice(i, 1)
  }

  // A new game, the game ends, or the switch goes off: no bubbles.
  clear() {
    for (const b of [...this.bubbles]) this._drop(b)
    this.seen.clear()
    this.gap = 0
    this._wasDead = false
  }
}

function rand([a, b]) {
  return a + Math.random() * (b - a)
}
