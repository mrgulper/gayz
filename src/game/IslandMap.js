// Chapter 3's, 4's and 5's missions and which place each one happens in (2026-12-23).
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
import { buildManor, buildLastRoof } from './ManorPlace.js'
import { Manor, MANOR_STEPS, MANOR_TESS, MANOR_GAYMI } from './Manor.js'
import { LastFog, LASTFOG_STEPS, LASTFOG_TESS, LASTFOG_GAYMI } from './LastFog.js'
import { TheCrack, CRACK_STEPS, CRACK_TESS, CRACK_GAYMI } from './TheCrack.js'
import { DeadStopBridge, BRIDGE_STEPS, BRIDGE_TESS, BRIDGE_GAYMI } from './DeadStopBridge.js'
import { buildBridge } from './CityPlaces.js'
import { ClosingTime, MALL_STEPS, MALL_TESS, MALL_GAYMI } from './ClosingTime.js'
import { buildMall } from './MallPlace.js'
import { Skyline, SKY_STEPS, SKY_TESS, SKY_GAYMI } from './Skyline.js'
import { buildSkyline } from './SkylinePlace.js'
import { WrongLine, SUB_STEPS, SUB_TESS, SUB_GAYMI } from './WrongLine.js'
import { buildSubway } from './SubwayPlace.js'
import { PowerUp, POW_STEPS, POW_TESS, POW_GAYMI } from './PowerUp.js'
import { buildPower } from './PowerPlace.js'
import { ClosedPark, PARK_STEPS, PARK_TESS, PARK_GAYMI } from './ClosedPark.js'
import { buildPark } from './ParkPlace.js'
import { LastRide, COAST_STEPS, COAST_TESS, COAST_GAYMI } from './LastRide.js'
import { buildCoaster } from './CoasterPlace.js'
import { DontListen, TVT_STEPS, TVT_TESS, TVT_GAYMI } from './DontListen.js'
import { buildTower } from './TowerPlace.js'
import { TheEcho, ECHO_STEPS, ECHO_TESS, ECHO_GAYMI } from './TheEcho.js'
import { buildEchoRoof } from './EchoPlace.js'
import { GoingDown, LIFT_STEPS, LIFT_TESS, LIFT_GAYMI } from './GoingDown.js'
import { buildShaft } from './ShaftPlace.js'
import { GlowCaves, GLOW_STEPS, GLOW_TESS, GLOW_GAYMI } from './GlowCaves.js'
import { buildCaves } from './CavePlace.js'
import { Lanternside, LANTERN_STEPS, LANTERN_TESS, LANTERN_GAYMI } from './Lanternside.js'
import { buildLanternside } from './LanternPlace.js'
import { TheDigger, DIG_STEPS, DIG_TESS, DIG_GAYMI } from './TheDigger.js'
import { buildDiggerTunnel } from './DiggerPlace.js'
import { GoldRiver, RIVER_STEPS, RIVER_TESS, RIVER_GAYMI } from './GoldRiver.js'
import { buildRiver } from './RiverPlace.js'
import { GlassGarden, GARDEN_STEPS, GARDEN_TESS, GARDEN_GAYMI } from './GlassGarden.js'
import { buildGarden } from './GardenPlace.js'
import { UpsideDown, UPSIDE_STEPS, UPSIDE_TESS, UPSIDE_GAYMI } from './UpsideDown.js'
import { buildUpside } from './UpsidePlace.js'
import { LostPiece, LOST_STEPS, STORM_TESS, STORM_GAYMI } from './LostPiece.js'
import { EverybodyDown, EVERY_STEPS, GATE_TESS, GATE_GAYMI } from './EverybodyDown.js'
import { buildGate } from './GatePlace.js'
import { WayHome, HOME_STEPS, HOME_TESS, HOME_GAYMI } from './WayHome.js'
import { buildHeart } from './HeartPlace.js'
import { buildStorm } from './StormPlace.js'
import { Breathe, BREATHE_STEPS, BREATHE_TESS, BREATHE_GAYMI } from './Breathe.js'

export const ISLE_STREET = 22
export const ISLE_PAYDAY = 23
export const ISLE_JUNGLE = 24
export const ISLE_MACHINE = 25
export const ISLE_VAULT = 26
export const ISLE_BREATHE = 27
export const ISLE_MANOR = 28
export const ISLE_LASTFOG = 29
// Chapter 4, The City That Never Sleeps.
export const CITY_CRACK = 30
export const CITY_BRIDGE = 31
export const CITY_MALL = 32
export const CITY_SKYLINE = 33
export const CITY_SUBWAY = 34
export const CITY_POWER = 35
export const CITY_PARK = 36
export const CITY_COASTER = 37
export const CITY_TOWER = 38
export const CITY_ECHO = 39
// Chapter 5, The Way Down.
export const DEEP_LIFT = 40
export const DEEP_GLOW = 41
export const DEEP_LANTERN = 42
export const DEEP_DIGGER = 43
export const DEEP_RIVER = 44
export const DEEP_GARDEN = 45
export const DEEP_UPSIDE = 46
export const DEEP_PENNY = 47
export const DEEP_EVERYBODY = 48
export const DEEP_HOME = 49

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
  [ISLE_MANOR]: { zone: 'manor', built: ['manor', buildManor], make: Manor, tess: MANOR_TESS, gaymi: MANOR_GAYMI },
  // (Her roof on its own, then Nana's clearing, then Brightwell.)
  [ISLE_LASTFOG]: { zone: 'lastfog', built: ['lastroof', buildLastRoof], extra: ['works', buildWorks], make: LastFog, tess: LASTFOG_TESS, gaymi: LASTFOG_GAYMI },
  // (Nana's clearing, then Brightwell.)
  [CITY_CRACK]: { zone: 'crack', built: ['works', buildWorks], make: TheCrack, tess: CRACK_TESS, gaymi: CRACK_GAYMI },
  [CITY_BRIDGE]: { zone: 'bridge', built: ['bridge', buildBridge], make: DeadStopBridge, tess: BRIDGE_TESS, gaymi: BRIDGE_GAYMI },
  [CITY_MALL]: { zone: 'mall', built: ['mall', buildMall], make: ClosingTime, tess: MALL_TESS, gaymi: MALL_GAYMI },
  [CITY_SKYLINE]: { zone: 'skyline', built: ['skyline', buildSkyline], make: Skyline, tess: SKY_TESS, gaymi: SKY_GAYMI },
  [CITY_SUBWAY]: { zone: 'subway', built: ['subway', buildSubway], make: WrongLine, tess: SUB_TESS, gaymi: SUB_GAYMI },
  [CITY_POWER]: { zone: 'power', built: ['power', buildPower], make: PowerUp, tess: POW_TESS, gaymi: POW_GAYMI },
  [CITY_PARK]: { zone: 'park', built: ['park', buildPark], make: ClosedPark, tess: PARK_TESS, gaymi: PARK_GAYMI },
  [CITY_COASTER]: { zone: 'coaster', built: ['coaster', buildCoaster], make: LastRide, tess: COAST_TESS, gaymi: COAST_GAYMI },
  [CITY_TOWER]: { zone: 'tvtower', built: ['tvtower', buildTower], make: DontListen, tess: TVT_TESS, gaymi: TVT_GAYMI },
  [CITY_ECHO]: { zone: 'echoroof', built: ['echoroof', buildEchoRoof], make: TheEcho, tess: ECHO_TESS, gaymi: ECHO_GAYMI },
  [DEEP_LIFT]: { zone: 'shaft', built: ['shaft', buildShaft], make: GoingDown, tess: LIFT_TESS, gaymi: LIFT_GAYMI },
  [DEEP_GLOW]: { zone: 'glow', built: ['glow', buildCaves], make: GlowCaves, tess: GLOW_TESS, gaymi: GLOW_GAYMI },
  [DEEP_LANTERN]: { zone: 'lantern', built: ['lantern', buildLanternside], make: Lanternside, tess: LANTERN_TESS, gaymi: LANTERN_GAYMI },
  [DEEP_DIGGER]: { zone: 'digger', built: ['digger', buildDiggerTunnel], make: TheDigger, tess: DIG_TESS, gaymi: DIG_GAYMI },
  [DEEP_RIVER]: { zone: 'river', built: ['river', buildRiver], make: GoldRiver, tess: RIVER_TESS, gaymi: RIVER_GAYMI },
  [DEEP_GARDEN]: { zone: 'garden', built: ['garden', buildGarden], make: GlassGarden, tess: GARDEN_TESS, gaymi: GARDEN_GAYMI },
  [DEEP_UPSIDE]: { zone: 'upside', built: ['upside', buildUpside], make: UpsideDown, tess: UPSIDE_TESS, gaymi: UPSIDE_GAYMI },
  [DEEP_PENNY]: { zone: 'storm', built: ['storm', buildStorm], make: LostPiece, tess: STORM_TESS, gaymi: STORM_GAYMI },
  [DEEP_EVERYBODY]: { zone: 'gate', built: ['gate', buildGate], make: EverybodyDown, tess: GATE_TESS, gaymi: GATE_GAYMI },
  [DEEP_HOME]: { zone: 'heart', built: ['heart', buildHeart], make: WayHome, tess: HOME_TESS, gaymi: HOME_GAYMI },
}

export const islandPlace = (mission) => PLACES[mission] || null
export const ISLE_MISSIONS = [...ISLAND_MISSIONS, STREET_STEPS, PAYDAY_STEPS, JUNGLE_STEPS, WORKS_STEPS, VAULT_STEPS, BREATHE_STEPS, MANOR_STEPS, LASTFOG_STEPS, CRACK_STEPS, BRIDGE_STEPS, MALL_STEPS, SKY_STEPS, SUB_STEPS, POW_STEPS, PARK_STEPS, COAST_STEPS, TVT_STEPS, ECHO_STEPS, LIFT_STEPS, GLOW_STEPS, LANTERN_STEPS, DIG_STEPS, RIVER_STEPS, GARDEN_STEPS, UPSIDE_STEPS, LOST_STEPS, EVERY_STEPS, HOME_STEPS]
