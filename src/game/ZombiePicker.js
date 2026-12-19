// Zombie Picker (2026-12-19, twenty-third idea list #7): a custom lobby's
// host picks which kinds of zombie the waves bring (LobbyRules.js `zk`, the
// Create Custom Lobby form). Each picked kind comes equally often, from wave
// 1 on. Bosses stay bosses, and Heaven and the Demon Realm keep their own.
//
// Only whoever runs the zombies (the host) asks; the others get each
// zombie's kind with the host's snapshot.
import { SKELETON_KINDS, skeletonsReady } from './SkeletonModels.js'

// LobbyRules LOBBY_RING_MODES, as game modes.
const GAME_MODES = ['classic', 'shrinkingZone', 'towerDefense']

// The kind the next zombie should be: an id, null for the plain zombie, or
// undefined when the lobby has no such rule (the normal mix).
export function pickedKind(surv, roll = Math.random()) {
  const zk = surv.net && surv.lobbyRules?.zk
  if (!zk || !GAME_MODES.includes(surv.cfg?.mode)) return undefined
  const ids = zk.split(',')
  const id = ids[Math.min(ids.length - 1, Math.floor(roll * ids.length))]
  // (A skeleton's model still loading: a plain zombie this time.)
  return id === 'zombie' || (SKELETON_KINDS[id] && !skeletonsReady()) ? null : id
}
