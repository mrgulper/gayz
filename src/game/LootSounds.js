// Looting's own sounds (2026-12-24, "make looting feel amazing"; owner's
// pick: arcade). Short made-up notes, so there's nothing extra to load, on
// the effects slider, with the recorded coin clink under the dings.
//
//  coin(step)     a two-note ding; each step of a quick streak is higher
//  power(id)      a rising blip per power-up
//  drop(level)    something fell: nothing for coins, a blip, then a longer
//                 and longer winning tune from Rare to the Jackpot
//  chest(level)   the lid, then the tune for the best thing inside
//  take(level)    picking a good one up
import { audioEngine } from './Audio.js'

// Steps up a happy five-note scale (half tones), so any streak sounds right.
export const COIN_STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21]
const COIN_HZ = 784
// Measured (2026-12-24): as written the notes were lost under gunfire.
const COIN_LOUD = 2
const TUNE_LOUD = 2.4
const louder = (recipe, k) => ({ ...recipe, notes: recipe.notes.map(([hz, at, len, wave, gain, ...end]) => [hz, at, len, wave, gain * k, ...end]) })
const up = (hz, half) => hz * 2 ** (half / 12)

// One recipe for Audio.playRecipe: [hz, start s, length s, wave, loudness, end hz].
export function coinNotes(step) {
  const hz = up(COIN_HZ, COIN_STEPS[Math.max(0, Math.min(COIN_STEPS.length - 1, step))])
  return louder({ notes: [[hz, 0, 0.07, 'square', 0.05], [hz * 1.5, 0.06, 0.26, 'square', 0.055], [hz * 3, 0.06, 0.18, 'sine', 0.03]] }, COIN_LOUD)
}

const POWER_NOTES = {
  fire: { noise: [0.3, 500, 2600, 0.12], notes: [[196, 0, 0.3, 'sawtooth', 0.07, 784], [784, 0.24, 0.22, 'square', 0.05]] },
  speed: { notes: [[523, 0, 0.08, 'square', 0.05], [784, 0.07, 0.08, 'square', 0.05], [1047, 0.14, 0.08, 'square', 0.05], [1568, 0.21, 0.2, 'square', 0.05]] },
  shield: { notes: [[330, 0, 0.4, 'triangle', 0.14], [494, 0.08, 0.4, 'triangle', 0.12], [659, 0.16, 0.45, 'triangle', 0.12]] },
}

// The winning tunes: half tones over C5, `gap` apart, the last one held as
// a chord. Louder and longer the rarer it is.
const TUNES = {
  2: { steps: [7, 12], gap: 0.08, hold: 0.35 },
  3: { steps: [0, 4, 7, 12], gap: 0.075, hold: 0.55 },
  4: { steps: [0, 4, 7, 12, 7, 12, 16], gap: 0.075, hold: 0.8 },
  5: { steps: [0, 4, 7, 12, 16, 12, 16, 19, 24], gap: 0.075, hold: 1.2 },
}
export function tuneNotes(level) {
  const tune = TUNES[Math.min(5, level)]
  if (!tune) return louder({ notes: [[659, 0, 0.09, 'square', 0.04], [988, 0.08, 0.16, 'square', 0.04]] }, TUNE_LOUD)
  const notes = []
  const root = 523
  tune.steps.forEach((s, i) => {
    const last = i === tune.steps.length - 1
    const at = i * tune.gap
    notes.push([up(root, s), at, last ? tune.hold : 0.13, 'square', 0.055], [up(root, s) * 2, at, last ? tune.hold : 0.1, 'sine', 0.035])
    if (last) for (const down of [5, 8]) notes.push([up(root, s - down), at, tune.hold, 'triangle', 0.06])
  })
  // The two best get a low thump to land on and a sparkle on the way out.
  if (level >= 4) {
    const end = (tune.steps.length - 1) * tune.gap
    notes.push([130, 0, 0.35, 'sine', 0.2, 50])
    for (let i = 0; i < level * 2; i++) notes.push([up(2093, COIN_STEPS[i % 5] + (i >= 5 ? 5 : 0)), end + 0.12 + i * 0.07, 0.16, 'sine', 0.03])
  }
  return louder({ notes }, TUNE_LOUD)
}

const TAKE = { notes: [[1047, 0, 0.07, 'square', 0.045], [1568, 0.06, 0.09, 'square', 0.045], [2093, 0.13, 0.3, 'sine', 0.07]] }
const LID = { noise: [0.16, 900, 260, 0.22], notes: [[150, 0, 0.12, 'triangle', 0.16, 90], [420, 0.05, 0.16, 'sine', 0.06, 760]] }

// Sound is an extra: it never stops the game.
const play = (recipe, pan = 0, at = 0) => {
  try { audioEngine.playRecipe?.(recipe, audioEngine.sfxGain, pan, at) } catch { /* no audio */ }
}
const sample = (name, opts) => {
  try { if (audioEngine.ctx) audioEngine._playSfx(name, opts) } catch { /* no audio */ }
}

export const lootSounds = {
  coin(step) {
    play(coinNotes(step))
    sample('ui_coin', { gain: 0.35, rate: 1 + step * 0.03 })
  },
  power(id) {
    play(louder(POWER_NOTES[id] || POWER_NOTES.speed, COIN_LOUD))
  },
  drop(level, pan = 0) {
    if (level < 1) return
    play(tuneNotes(level), pan)
    if (level >= 3) try { audioEngine._caption?.('rareLoot', pan) } catch { /* captions are extra */ }
    if (level >= 5) for (let i = 0; i < 4; i++) sample('ui_chips', { gain: 0.4, at: 0.3 + i * 0.22, rate: 1 + i * 0.06 })
  },
  chest(level, pan = 0) {
    play(LID, pan)
    if (level >= 2) play(tuneNotes(level), pan, 0.14)
    if (level >= 3) try { audioEngine._caption?.('rareLoot', pan) } catch { /* captions are extra */ }
  },
  take(level) {
    play(level >= 1 ? louder(TAKE, COIN_LOUD) : coinNotes(0))
  },
}
