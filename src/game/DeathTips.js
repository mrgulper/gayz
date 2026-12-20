// Death Tip on the You Died card (2026-12-13, polish list idea 10):
// "Got you: a Brute" + one tip to beat it next time.
//
// BuildSurvival._hurtPlayer keeps the last thing that hurt you
// (_lastHurt: { cause, at }). Callers that aren't zombies pass a cause
// ('bandit', 'dragon', 'meteor'...); a zombie passes itself, and
// deathCauseOf turns it into its kind (the Zombie Book names).
// Hunger.js sets 'hunger' itself (starving skips _hurtPlayer).
//
// i18n (i18n/deathtips-<lang>.js): deathTipTitle {what}, deathTipTip {tip},
// deathWhat_<cause> (non-zombies; zombies use book_<kind>) and
// deathTip_<cause>.
import { t } from './i18n.js'
import { MONSTER_KINDS } from './ZombieKinds.js'
import { SKELETON_KINDS } from './SkeletonModels.js'

// Only a hurt this recent counts as what got you.
export const DEATH_TIP_MS = 6000

export const OTHER_CAUSES = ['bandit', 'animal', 'dragon', 'titan', 'mimic', 'meteor', 'disaster', 'blast', 'flame', 'spikes', 'turret', 'tumble', 'hunger', 'quicksand', 'cold', 'zone']

const ZOMBIE_KINDS = new Set(['zombie', 'boss', 'nemesis', ...Object.keys(SKELETON_KINDS), ...Object.keys(MONSTER_KINDS).filter((k) => k !== 'spider')])

// Every cause that has a tip (the test checks each has text).
export const DEATH_TIP_CAUSES = [...ZOMBIE_KINDS, ...OTHER_CAUSES]

const isZombie = (o) => !!o && typeof o === 'object' && 'attackCd' in o && 'boss' in o

// What a hit from `from` counts as, when the caller named no cause.
export function deathCauseOf(from) {
  if (!isZombie(from)) return null
  if (from.nemesis > 0) return 'nemesis'
  if (from.boss) return 'boss'
  if (from.kind && ZOMBIE_KINDS.has(from.kind)) return from.kind
  return 'zombie'
}

// The card's line, or '' when nothing known got you.
export function deathTipText(last, now = performance.now()) {
  if (!last?.cause || now - last.at > DEATH_TIP_MS) return ''
  const c = last.cause
  if (!DEATH_TIP_CAUSES.includes(c)) return ''
  const what = ZOMBIE_KINDS.has(c) ? t(c === 'nemesis' ? 'deathWhat_nemesis' : `book_${c}`) : t(`deathWhat_${c}`)
  return `${t('deathTipTitle', { what })} ${t('deathTipTip', { tip: t(`deathTip_${c}`) })}`
}
