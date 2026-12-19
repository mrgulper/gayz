// Gun Rules (2026-12-19, twenty-second idea list #8): a custom lobby's host
// picks which weapons are allowed (LobbyRules.js `guns`, the Create Custom
// Lobby form). Everyone in the lobby plays by it: other guns are greyed out
// in the weapon picker, can't be equipped, and never come out of a chest;
// Deathmatch bots follow it too.
//
// Only in modes where you bring your own gun. Modes that hand you one (party
// games, Gun Game, Sticks & Stones...) keep their own.
import { PLAY_WEAPONS, DEFAULT_PLAY_WEAPON, canPlayWeapon } from './PlayWeapons.js'

// LobbyRules LOBBY_GUN_MODES, as game modes.
const GAME_MODES = ['classic', 'shrinkingZone', 'towerDefense', 'infection', 'zombieBoss', 'deathmatch', 'teamDeathmatch']

// The allowed ids, or null when everything is.
function allowed(surv) {
  const guns = surv.net && surv.lobbyRules?.guns
  if (!guns || !GAME_MODES.includes(surv.cfg?.mode)) return null
  const ext = surv.party?.ext
  if (ext?.rules?.gunAllowed || ext?.lockedWeapon?.()) return null
  return guns.split(',')
}

export function gunOk(surv, id) {
  const ids = allowed(surv)
  return !ids || ids.includes(id)
}

// The gun you start with: yours if it's allowed, else the first allowed one.
export function allowedGun(surv, id) {
  if (gunOk(surv, id)) return id
  return allowed(surv).find((g) => canPlayWeapon(g) && PLAY_WEAPONS[g].damage > 0) || DEFAULT_PLAY_WEAPON
}

// Is any gun like this (test gets its PLAY_WEAPONS entry) allowed here?
export function gunsLeft(surv, test) {
  const ids = allowed(surv)
  return !ids || ids.some((id) => canPlayWeapon(id) && test(PLAY_WEAPONS[id]))
}
