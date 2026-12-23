// Chapter 3's missions and which place each one happens in (2026-12-23).
// GoldFog.js asks here, so a new mission only needs a line in PLACES.
//   build(fog)  - its blocks; `built`: a name, so a place is built once
//   make(fog)   - its `F.line` (an IslandPart)
import { IslandShore, buildFerry, buildBeach, islandTess, islandGaymi, ISLAND_MISSIONS, ISLE_CROSSING, ISLE_BEACH } from './IslandShore.js'
import { buildTown, buildRoofWays } from './CompanyTown.js'
import { PerfectStreet, STREET_STEPS, STREET_TESS, STREET_GAYMI } from './PerfectStreet.js'
import { Payday, PAYDAY_STEPS, PAYDAY_TESS, PAYDAY_GAYMI } from './Payday.js'
import { buildJungle, GoldenJungle, JUNGLE_STEPS, JUNGLE_TESS, JUNGLE_GAYMI } from './GoldenJungle.js'
import { buildWorks, FirstMachine, WORKS_STEPS, WORKS_TESS, WORKS_GAYMI } from './FirstMachine.js'
import { buildGreatVault, buildVaultHalls, buildVaultRun } from './VaultPlace.js'
import { TheVault, VAULT_STEPS, VAULT_TESS, VAULT_GAYMI } from './TheVault.js'
import { Breathe, BREATHE_STEPS, BREATHE_TESS, BREATHE_GAYMI } from './Breathe.js'

export const ISLE_STREET = 22
export const ISLE_PAYDAY = 23
export const ISLE_JUNGLE = 24
export const ISLE_MACHINE = 25
export const ISLE_VAULT = 26
export const ISLE_BREATHE = 27

const PLACES = {
  [ISLE_CROSSING]: { zone: 'sea', built: ['ferry', buildFerry], make: IslandShore, tess: islandTess(ISLE_CROSSING), gaymi: islandGaymi(ISLE_CROSSING) },
  [ISLE_BEACH]: { zone: 'beach', built: ['beach', buildBeach], make: IslandShore, tess: islandTess(ISLE_BEACH), gaymi: islandGaymi(ISLE_BEACH) },
  [ISLE_STREET]: { zone: 'street', built: ['company', buildTown], make: PerfectStreet, tess: STREET_TESS, gaymi: STREET_GAYMI },
  // (The same town, with the ways up to the roofs.)
  [ISLE_PAYDAY]: { zone: 'street', built: ['company', buildTown], extra: ['roofways', buildRoofWays], make: Payday, tess: PAYDAY_TESS, gaymi: PAYDAY_GAYMI },
  [ISLE_JUNGLE]: { zone: 'jungle', built: ['jungle', buildJungle], make: GoldenJungle, tess: JUNGLE_TESS, gaymi: JUNGLE_GAYMI },
  [ISLE_MACHINE]: { zone: 'works', built: ['works', buildWorks], make: FirstMachine, tess: WORKS_TESS, gaymi: WORKS_GAYMI },
  [ISLE_VAULT]: { zone: 'vault', built: ['vault', buildGreatVault], extra: ['vaulthalls', buildVaultHalls], make: TheVault, tess: VAULT_TESS, gaymi: VAULT_GAYMI },
  // (The same great vault, and the way out of it.)
  [ISLE_BREATHE]: { zone: 'vault', built: ['vault', buildGreatVault], extra: ['vaultrun', buildVaultRun], make: Breathe, tess: BREATHE_TESS, gaymi: BREATHE_GAYMI },
}

export const islandPlace = (mission) => PLACES[mission] || null
export const ISLE_MISSIONS = [...ISLAND_MISSIONS, STREET_STEPS, PAYDAY_STEPS, JUNGLE_STEPS, WORKS_STEPS, VAULT_STEPS, BREATHE_STEPS]
