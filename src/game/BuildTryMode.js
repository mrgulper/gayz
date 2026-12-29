// "Try Map" in the Map Editor: walk around the map you're building in first
// person, holding your gun, with gravity and real collision - then press T
// (or the pause screen's button) to go straight back to flying and
// building. Owned by BuildMode (`buildMode.tryMode`); BuildMode.update()
// hands movement over to update() here while it's on, and render() draws
// the gun on top with drawGun().
//
// Sizes are Minecraft's, in blocks: the body is 0.6 wide and 1.8 tall
// (so it fits through a one-block gap and a two-block-tall doorway), eyes
// at 1.62, steps up half a block (slabs) on its own - and a whole block
// onto stairs, so staircases just walk up - and jumps a little over one
// block. Ladders are climbed, water and lava slow you down and let you
// swim up, open doors let you through.
//
// The feel is bloxd.io's (asked for by name, then "exactly like" it):
// its own speeds - walk 4 blocks/s, run 7 (Shift + W), crouch 2 (C, Ctrl
// or Caps Lock; crouching also keeps you from walking off an edge; all
// rebindable in Settings > Controls, see Keybinds.js) -
// and its bunny hop: jump again right as you land and each hop in a row
// is faster (+15%, +22.5%, +30%), lost as soon as you stay on the ground.
// Movement speeds up and slows down over a split second (2026-10-31,
// Gaymi: "make the movement smoother" - it used to snap on and off), the
// view glides up a step instead of jumping, Settings > Auto Jump hops
// you up a 1-block step you walk into, it steers well in the air, a
// short grace window still lets you jump just after walking off a ledge,
// a jump pressed a moment before landing still counts, holding Space keeps
// hopping (and counts as a bunny hop), running widens the view a little,
// and there's almost no head bob.
//
// Shooting a window (any glass block) cracks it; the second shot breaks
// it and later shots fly through the hole. Broken windows come back when
// you stop trying the map and are never saved.
import { godHoldsMe, godThrowsMe } from './GodHand.js'
import { lawMult } from './ServerLaws.js'
import { zoneMult } from './Zones.js'
import { myGunSkin } from './GunSkins.js'
import * as THREE from 'three'
import { wearCosmetics, myWorn } from './Cosmetics.js'
import { poseEmote, poseSit, sitDrop, endEmote, walkLegs } from './Emotes.js'
import { buildTexturedCharacter, clayBoxGeometry, standBody, CLAY_BODY_R } from './MenuAvatar3D.js'
import { audioEngine } from './Audio.js'
import { heldAction, FIXED_KEYS } from './Keybinds.js'
import { aimSensScale, padRumble } from './ControlSettings.js'
import { WORLD_LIMIT, isEarthWorld, isFlatWorld } from './OpenWorld.js'
import { explored, revealFor, packKeys, unpackKeys } from './ExploredMap.js'
import { passport } from './Passport.js'
import { historyAtlas } from './HistoryAtlas.js'
import { whereAmI } from './WhereAmI.js'
import { countryFacts } from './CountryFacts.js'
import { landmarkStories } from './LandmarkStories.js'
import { helloCollector } from './HelloCollector.js'
import { townsfolk } from './Townsfolk.js'
import { souvenirShop } from './SouvenirShop.js'
import { journal } from './TravelJournal.js'
import { travelInfo, flyTo } from './FastTravel.js'
import { EARTH_DEG } from './EarthGrid.js'
import { holdOffhand, holdWeapon, poseArms } from './HeldWeapon.js'
import { GunFeel } from './GunFeel.js'
import { MOB_HEIGHT } from './PlayRules.js'
import { PLAY_WEAPONS } from './PlayWeapons.js'
import { BOTTOM } from './Underground.js'
import { tickAmbientCues, resetAmbientCues } from './AmbientCues.js'
import { QUICKSAND, WALK as SAND_WALK, sandVel, smother } from './Quicksand.js'
import * as TryArms from './TryArms.js'
import * as TryDigging from './TryDigging.js'
import * as TryMap from './TryMap.js'
import { SUPER_PUSH } from './GemPowers.js'

const HALF_WIDTH = 0.3
// How bright the gun in your hands is lit, against its picture's light
// (Viewmodels.addGunLights).
export const HAND_LIGHT = 0.85
// Cells across the minimap out in Map 1's open world, per size (like
// florr.io, 2026-10-16): the corner map shows just the part around you,
// one M press pops up a much wider view, the next one is the big map in
// the middle you can drag and zoom (MAP_WORLD_SPAN times its zoom).
export const MAP_WORLD_SPAN = 160
export const MAP_SPAN_FOR = { normal: 96, big: 640 }
// Camera views (the camera key, P - like bloxd.io): first person, third
// person from behind, third person from the front. The camera sits up to
// VIEW_DIST blocks away, nearer when a wall is in the way.
const VIEWS = ['first', 'back', 'front']
const VIEW_DIST = 4
// Camera Smoothness: how fast (per second) the third-person camera
// catches up at 1% and at 100%.
const VIEW_GLIDE_FAST = 30
const VIEW_GLIDE_SLOW = 4
// ...and from behind, this much higher (blocks) - over your head.
const VIEW_RISE = 0.6
// ...and for You Are the Horde (_placeHordeCam).
const HORDE_BACK = 7
const HORDE_UP = 4.4
const HORDE_TIP = 0.46
// The emote camera: how fast it glides round (per second) and how far
// above your face it looks down from (radians).
const EMOTE_CAM_RATE = 5
const EMOTE_CAM_PITCH = 0.25
const smoothStep = (k) => k * k * (3 - 2 * k)
// Milliseconds per minimap draw spent on detailed open-world tiles (twice
// that on the big map).
export const MAP_TILE_BUDGET_MS = 3
// ...and while the big map is being dragged or zoomed, so it never lags
// (2026-10-19, Gaymi: "when moving the map a direction it will lag") - the
// quick stand-in tiles fill the gaps until it stops.
export const MAP_MOVING_BUDGET_MS = 1
// Villages/castles are only planned for the map when it shows this few
// cells across or fewer (further out they're too small to see).
export const MAP_PLAN_MAX_SPAN = 2000
// The big map zooms in and out with no real limit (2026-10-19, Gaymi:
// "no zoom limit you can zoom big in and out"); MAP_ZOOM_SAFE only keeps
// the numbers from breaking (0.0001x to a million times).
export const MAP_ZOOM_SAFE = [1e-4, 1e6]
// Time per draw for the quick stand-in tiles; past it a tile is one flat
// colour until the next draw.
export const MAP_COARSE_BUDGET_MS = 3
// The World Map mode's big map stays the block map at every zoom
// (2026-10-24, Gaymi: "it goes from regular to map mode dont make it go to
// map mode") - no flat atlas. Zoomed out past GLOBE_FROM blocks across it
// turns into a globe (EarthGlobe.js; 2026-10-24, "when keep going too much
// make it go to the circle world map"); zoom stops at GLOBE_MOST (200
// degrees, the whole globe).
export const GLOBE_FROM = 70 * EARTH_DEG
// Zooming out from here to GLOBE_FROM the globe fades in over the block
// map and the block map fades away (2026-11-09, Gaymi: "the smooth world
// map fade-in"), instead of one swapping for the other.
export const GLOBE_FADE_FROM = 48 * EARTH_DEG
export const GLOBE_MOST = 200 * EARTH_DEG
// One wheel step zooms by at most this much (2026-10-24, "when scrolling
// goes out and in slower") - smaller trackpad steps zoom less.
export const MAP_WHEEL_MAX = 1.1
export const MAP_WHEEL_RATE = 0.001
// Big real places (EarthFeatures.js): the title stays this long, and the
// same place doesn't title again within FEATURE_AGAIN_MS.
export const PLACE_TITLE_MS = 4000
// A queued title waits this long after the last one starts fading.
export const PLACE_TITLE_GAP_MS = 1000
export const FEATURE_AGAIN_MS = 60000
const HEIGHT = 1.8
const EYE = 1.62
const CROUCH_HEIGHT = 1.5
const CROUCH_EYE = 1.27
const WALK = 4 // blocks per second (bloxd.io's)
const SPRINT = 7 // Shift + W
const CROUCH = 2
// Bunny hop: a fresh jump within this long of landing keeps the chain
// going; each link speeds you up (bloxd.io's numbers).
const BHOP_WINDOW = 0.12
const BHOP_MULT = [1, 1.15, 1.225, 1.3]
// How fast speed follows the keys on the ground (2026-11-13, Gaymi: "it
// feels like there's a rock on you when you're moving"): 15 before was
// sluggish, 26 felt like a snap. Letting go stops quicker (STOP_GRIP) so
// you don't slide on.
const GROUND_GRIP = 20
const STOP_GRIP = 30
const AIR_GRIP = 11 // ...and in the air (bloxd steers well mid-jump)
export const GRAVITY = 30
const JUMP = 8.8 // ~1.3 blocks high
// Swimming: Space rises this fast, letting go sinks no faster than
// SWIM_SINK, and pushing against a wall with your chest (SWIM_CHEST above
// your feet) out of the water springs you out - about 1.6 blocks up.
const SWIM_UP = 4.5
const SWIM_SINK = 2.5
const SWIM_CHEST = 0.9
const SWIM_EXIT = 9.8
const COYOTE = 0.1 // seconds after leaving a ledge you can still jump
const JUMP_BUFFER = 0.15 // a jump pressed this early before landing counts
const STEP_UP = 0.55
const STAIR_STEP = 1.05
const STEP_GLIDE = 14 // how fast the view catches up after stepping up
const CLIMB = 3.4
// Up/down speed of the owner's flying (OwnerDropIn.js), blocks per second.
const OWNER_FLY = 9
const MAX_FALL = 60
const SPRINT_FOV = 8 // degrees added while sprinting
// View Bobbing (blocks): how far walking bobs the view up and sways it
// sideways, and the landing dip - LAND_DIP_PER_SPEED per block/s of fall
// past a small hop, never more than LAND_DIP_MAX, easing back at
// LAND_DIP_EASE.
const BOB_UP = 0.04
const BOB_SIDE = 0.025
const LAND_DIP_PER_SPEED = 0.012
const LAND_DIP_MAX = 0.18
const LAND_DIP_EASE = 9
// Kirka-style blocky arms holding the gun, made from the player's own
// skin: each runs from a shoulder off the bottom of the screen to its hand
// spot on the gun (_findHandSpots; positions relative to GUN_OFFSET).
// ARM_PX is the size of one skin pixel across the arm (made wider
// 2026-10-03 - "looks too skinny").
// Shoulders moved in front of the eye and the arms made a little slimmer
// (2026-10-26, Gaymi: "dont just use simple dots ... idk what it is but make
// it more detailed") - starting behind the eye, each arm was cut by the
// near edge of the view into a big flat yellow-green wedge at the bottom
// of the screen. Now you see forearms coming up from below, with a fist
// and a sleeve cuff (buildArms).
export const ARM_SHOULDERS = {
  armR: [0.12, -0.42, 0.16],
  armL: [-0.4, -0.46, 0.1],
}
const ARM_PX = 0.03
// Building: both arms (from the skin, as wide as Try Map's) reaching up
// from the bottom of the screen to hold the selected block between them,
// a little right of the middle (camera space). The hands sit right on the
// block's sides (2026-10-03: "looks like not even touching").
export const HAND_BLOCK_POS = [0.12, -0.16, -0.64]
export const HAND_BLOCK_SIZE = 0.18
export const HAND_ARM = [
  { limb: 'armR', shoulder: [0.42, -0.72, -0.34], hand: [0.21, -0.2, -0.64] },
  { limb: 'armL', shoulder: [-0.18, -0.72, -0.34], hand: [0.03, -0.2, -0.64] },
]
export const SWING_TIME = 0.25 // seconds
// Map sizes M cycles through (Try Map's own minimap, top-right square):
// normal, big, big in the middle of the screen (as big as the 2nd size).
// The map held in both hands was taken out again (2026-10-19, Gaymi).
export const MAP_SIZES = ['normal', 'big', 'center']
const NEAR = 0.012 // camera near plane while trying (world units; a block is 0.35)
// Glass shards flying out of a broken window.
export const SHARDS_PER_WINDOW = 14
export const SHARD_LIFE = 1.4
// Every window cracks and breaks its own way (2026-10-12, "make more looks
// for when the glass breaks"): one of CRACK_LOOKS crack pictures, and one
// of these ways of falling apart. count is times SHARDS_PER_WINDOW; out/up
// are the push away from you and upward, spread the random scatter, sizes
// how big the pieces are, spin how fast they tumble.
export const CRACK_LOOKS = 5
// Breaking a block cracks it a different way each time (2026-10-18, Gaymi:
// "making when breaking a block not always the same way to break like
// windows ... the look when breaking should look different each time"):
// one of DIG_LOOKS crack patterns, turned a random way, growing over
// DIG_STAGES steps as it gets closer to breaking, then one of BREAK_LOOKS
// ways of bursting apart.
export const DIG_LOOKS = 10
export const DIG_STAGES = 6
// Breaking blocks while playing (_updateDigging): how near (blocks) a block
// has to be.
export const DIG_REACH = 5
export const BREAK_LOOKS = [
  { name: 'burst', count: 1, out: 2, up: 2.5, spread: 2.5, sizes: [1, 1.3], spin: 12 },
  { name: 'collapse', count: 1.2, out: 0.5, up: 0.4, spread: 1, sizes: [0.9, 1.4], spin: 6 },
  { name: 'blast', count: 1.8, out: 3.6, up: 2, spread: 4, sizes: [0.5, 0.8], spin: 18 },
  { name: 'chunks', count: 0.5, out: 1.4, up: 1.6, spread: 1.6, sizes: [1.6, 2.4], spin: 5 },
]
// Same spot on screen the game holds its gun (WeaponSystem's VIEWMODEL_BASE).
const GUN_OFFSET = new THREE.Vector3(0.26, -0.22, -0.5)
// Dual Pistols (DualPistols.js): the second gun sits this far left of the
// first (in the first gun's space), mirrored across the middle of the
// screen; KICK2 is how far its own kick pushes it back.
export const DUAL_GAP = -GUN_OFFSET.x * 2
const KICK2 = 0.06
// Aiming down the sights (held right-click, 2026-10-10): the gun comes in
// to the middle of the screen and the view zooms in by AIM_ZOOM degrees.
// Like bloxd.io, the gun is lined up per model (_findHandSpots) so you look
// along its top from behind: its back sits AIM_BACK (+ AIM_BACK_PER_LEN of
// its length, so pistols come closer) in front of the eye, and its highest
// point at the muzzle end sits just under the crosshair (AIM_DROP = tan of
// the angle below it). A fixed spot put every gun's back almost on the
// camera, so it stretched from the bottom of the screen up to the crosshair.
const AIM_OFFSET = new THREE.Vector3(0, -0.06, -0.45)
export const AIM_BACK = 0.22
export const AIM_BACK_PER_LEN = -0.3
export const AIM_DROP = 0.012
// ...and then the whole gun a little higher, so the crosshair sits inside
// the sights / scope instead of on their top edge (2026-10-10, "move them a
// bit higher to fully have the gun aim").
export const AIM_SIGHT_RISE = 0.02
// Guns with no sights to look down - the Minigun's big back housing filled
// the screen held up to the eye - are held this far out instead.
export const AIM_BACK_FOR = { minigun: 0.28 }
// Guns held a little lower when aiming (the M1911 sat a bit high,
// 2026-10-13).
export const AIM_LOWER_FOR = { pistol: 0.01 }
// The top share of a gun's height whose middle the crosshair lines up with.
export const TOP_BAND = 0.18
const AIM_ZOOM = 22
// Held V while playing (2026-10-17, Gaymi: "make it zoom inn further"): the
// view narrows to this many degrees - deeper than the editor's ZOOM_FOV.
const PLAY_ZOOM_FOV = 9
const AIM_SPEED = 14
// Scoped guns (PLAY_WEAPONS `scope`, 2026-10-30, Gaymi: "for the awp when
// aiming make it like ... aiming based"): aiming puts your eye to the
// scope - a round lens with a reticle fills the screen, the gun drops out
// of sight and the view zooms in `scope` times. The look turns slower to
// match.
const scopeOf = (id) => PLAY_WEAPONS[id]?.scope || 0
// How far into aiming (0..1) the scope takes over from the gun.
const SCOPE_AT = 0.8
// The gun's kick (2026-10-17, Gaymi: "make it like smoother when shooting
// ... the gun goes back and front very fast, make it more like kirka"). It
// used to jump straight to full kick on every shot and slide back in a
// straight line - on a fast gun that's a jitter. Now each shot pushes a
// spring (RECOIL_SPRING stiffness, RECOIL_DAMP damping - a little under
// critical, so it settles with a soft ease and no wobble): the gun eases
// back, tips up and rolls a touch, then glides home, and rapid fire just
// holds it a little back instead of shaking. RECOIL_KICK is per gun -
// heavy guns kick harder, bullet hoses softer per shot.
const RECOIL_SPRING = 260
const RECOIL_DAMP = 27
const RECOIL_MAX = 1.4
const RECOIL_KICK = { chainsaw: 5, bow: 12, pistol: 26, revolver: 34, rifle: 20, suppressedsmg: 14, minigun: 11, gpmg: 13, shotgun: 38, awp: 40, rocket: 42, launcher: 38, crossbow: 22, flamethrower: 6, voidripper: 22, slingshot: 8, lasso: 3, sparkle: 40 }
const RECOIL_KICK_DEFAULT = 22
// No flash or smoke from these (no gunpowder).
const NO_MUZZLE_FX = new Set(['chainsaw', 'bow', 'crossbow', 'flamethrower', 'melee', 'tomahawk', 'slingshot', 'lasso'])
// The Void Ripper's muzzle flash is purple.
const VOID_FLASH = 0xc58bff
// ...and Old Sparkle's gold.
const GOLD_FLASH = 0xffd23a
// Inspect Weapon (X by default): the gun turns to show its side at an
// angle, holds there, and turns back - seconds for each part.
const INSPECT_IN = 0.3
const INSPECT_HOLD = 1.3
const INSPECT_OUT = 0.35

export class BuildTryMode {
  constructor(buildMode, blockSize) {
    this.bm = buildMode
    this.B = blockSize
    this.active = false
    this.pos = new THREE.Vector3() // feet, in blocks
    this.vel = new THREE.Vector3() // blocks per second
    this.onGround = false
    this._bob = 0
    this._recoil = 0
    this._kickVel = 0
    this._kickRoll = 0
    this._muzzle = null
    this._fx = null
    this.aiming = false
    this.aimAmount = 0
    this._inspectT = -1
    this._spawn = new THREE.Vector3()
    this._gunScene = null
    this._gunCamera = null
    this._gun = null
    this._gunId = null
    this.feel = new GunFeel()
    this._coyote = 0
    this._jumpBuffer = 0
    this._spaceWasDown = false
    this._groundTime = 0
    this._hopChain = 0
    this._landedFromJump = false
    this._jumpedAt = false
    this._crouch = false
    this._height = HEIGHT
    this._eye = EYE
    this._baseFov = null
    this._arms = null
    this._armsUrl = null
    this._mapMode = 0
    this.view = 0
    this._mapPan = { x: 0, z: 0 }
    this._mapZoom = 1
    this._mapEl = null
    this._mapCanvas = null
    this._mapImage = null
    this._mapDrawAt = 0
    this._cracked = new Map() // cell key -> { x, y, z }
    this._broken = new Map() // cell key -> { x, y, z, type, state, terrain }
    this._dig = null // the block being broken: { key, x, y, z, type, need, t }
    this._crackMeshes = []
    this._crackMaterials = []
    this._shards = []
    this._shardGeometries = null
    this._shardMaterials = new Map()
    this._underwater = null
    this._underwaterEl = null
    this._baseNear = null
  }

  _ensureMapEl() { return TryMap._ensureMapEl(this) }

  _mapOpenZoom() { return TryMap._mapOpenZoom(this) }

  _tapMapPin(at) { return TryMap._tapMapPin(this, at) }

  _mapInteractive() { return TryMap._mapInteractive(this) }

  _freeMouseForMap() { return TryMap._freeMouseForMap(this) }

  _mapSpan() { return TryMap._mapSpan(this) }

  zoomMap(factor) { return TryMap.zoomMap(this, factor) }

  _clampMapPan() { return TryMap._clampMapPan(this) }

  _drawEarthPicture(ctx, canvas, ox, oz, k, span) { return TryMap._drawEarthPicture(this, ctx, canvas, ox, oz, k, span) }

  _featureName(cx, cz) { return TryMap._featureName(this, cx, cz) }

  _showPlaceTitle(text, sub, big) { return TryMap._showPlaceTitle(this, text, sub, big) }

  _nextPlaceTitle() { return TryMap._nextPlaceTitle(this) }

  _worldTravel(dt) { return TryMap._worldTravel(this, dt) }

  _showExplored(x, z, now) { return TryMap._showExplored(this, x, z, now) }

  _tapGlobe(at) { return TryMap._tapGlobe(this, at) }

  _closeGlobeTravel() { return TryMap._closeGlobeTravel(this) }

  _afterTravel() { return TryMap._afterTravel(this) }

  _showBiome(x, z) { return TryMap._showBiome(this, x, z) }

  cycleMap() { return TryMap.cycleMap(this) }

  _applyMapMode() { return TryMap._applyMapMode(this) }

  drawBuildMap(now, visible) { return TryMap.drawBuildMap(this, now, visible) }

  _drawExplored(ctx, ox, oz, span, k) { return TryMap._drawExplored(this, ctx, ox, oz, span, k) }

  // (Tests reach the fog through here.)
  get explored() {
    return explored
  }

  // (...and the rest of World Map travel.)
  get worldTravel() {
    return { passport, journal, travelInfo, flyTo, revealFor, packKeys, unpackKeys, historyAtlas, countryFacts, landmarkStories, whereAmI, helloCollector, townsfolk, souvenirShop }
  }

  _drawMap(now, x, z) { return TryMap._drawMap(this, now, x, z) }

  // --- Collision, in block units ---
  // Every block cell the body's box overlaps, checked against how much of
  // that cell is solid (a slab is the bottom half, most blocks all of it).
  // zombie: a zombie's body (Ghost Blocks stop zombies but not you).
  _hits(x, y, z, height = this._height, zombie = false) {
    const x0 = Math.floor(x - HALF_WIDTH + 1e-4)
    const x1 = Math.floor(x + HALF_WIDTH - 1e-4)
    const z0 = Math.floor(z - HALF_WIDTH + 1e-4)
    const z1 = Math.floor(z + HALF_WIDTH - 1e-4)
    const y0 = Math.floor(y + 1e-4)
    const y1 = Math.floor(y + height - 1e-4)
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        for (let cy = y0; cy <= y1; cy++) {
          const top = this.bm._cellSolidTop(cx, cy, cz)
          if (!(top > 0 && y < cy + top - 1e-4 && y + height > cy + 1e-4)) continue
          if (!zombie && this.bm._blocks.at(cx, cy, cz) === 'ghostblock') continue
          // A narrow block (bamboo) only blocks its own thin middle.
          const inset = this.bm._cellInset(cx, cy, cz)
          if (inset && (x + HALF_WIDTH <= cx + inset || x - HALF_WIDTH >= cx + 1 - inset || z + HALF_WIDTH <= cz + inset || z - HALF_WIDTH >= cz + 1 - inset)) continue
          return true
        }
      }
    }
    return false
  }

  _touching(x, y, z, test) {
    const x0 = Math.floor(x - HALF_WIDTH)
    const x1 = Math.floor(x + HALF_WIDTH)
    const z0 = Math.floor(z - HALF_WIDTH)
    const z1 = Math.floor(z + HALF_WIDTH)
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      for (let cy = Math.floor(y); cy <= Math.floor(y + this._height - 0.01); cy++) if (test(cx, cy, cz)) return true
    }
    return false
  }

  // Moves along one axis, stopping flush against whatever's in the way.
  _moveAxis(p, axis, amount) {
    if (!amount) return false
    const tryAt = (d) => {
      const q = { x: p.x, y: p.y, z: p.z }
      q[axis] += d
      return this._hits(q.x, q.y, q.z) ? null : q
    }
    const full = tryAt(amount)
    if (full) {
      p[axis] = full[axis]
      return false
    }
    // Blocked: close the gap in a few halving steps.
    let lo = 0
    let hi = amount
    for (let i = 0; i < 6; i++) {
      const mid = (lo + hi) / 2
      if (tryAt(mid)) lo = mid
      else hi = mid
    }
    p[axis] += lo
    return true
  }

  enter() {
    const B = this.B
    const cam = this.bm.camera
    // Start where the camera is; if that's inside a block, rise until free.
    this._crouch = false
    this._height = HEIGHT
    this._eye = EYE
    this._stepLag = 0
    this._autoRun = false
    this._crouchToggled = false
    this._crouchKeyWas = false
    this._viewSmooth = null
    // Settings > Controls > Starting Camera View.
    this.view = Math.max(0, VIEWS.indexOf(this.bm.game?.settings?.defaultCameraView || 'first'))
    const p = { x: cam.position.x / B, y: cam.position.y / B - EYE, z: cam.position.z / B }
    // Trying a Plain map from outside its platform (where the editor's camera
    // starts): on the platform instead, not falling into the void for ever.
    if (isFlatWorld()) {
      const top = (x, z, from) => {
        for (let y = from; y > -40; y--) if (this.bm.getBlockAt(x, y, z)) return y
        return null
      }
      if (top(Math.floor(p.x), Math.floor(p.z), Math.floor(p.y)) === null) {
        const y = top(0, 0, 60)
        if (y !== null) Object.assign(p, { x: 0.5, y: y + 1, z: 0.5 })
      }
    }
    for (let i = 0; i < 200 && this._hits(p.x, p.y, p.z); i++) p.y += 1
    this.pos.set(p.x, p.y, p.z)
    this._spawn.copy(this.pos)
    this.vel.set(0, 0, 0)
    this.onGround = false
    this._coyote = 0
    this._jumpBuffer = 0
    this._hopChain = 0
    this._groundTime = 0
    this._baseFov = cam.fov
    // The flying camera's near plane (0.1) is a third of a block: walking
    // right up to a wall let the view cut into it and see through. The
    // body keeps the eyes 0.3 blocks from any wall, so a much nearer plane
    // never clips.
    this._baseNear = cam.near
    cam.near = NEAR
    cam.updateProjectionMatrix()
    this._flyPos = cam.position.clone()
    this.active = true
    this._showGun()
    this._ensureMapEl()
    this._mapImage = this.bm._buildTopDownMap()
    this._mapVersion = this.bm._mapVersion
    this._mapBuiltAt = performance.now()
    this._mapEl.style.display = 'block'
    this._applyMapMode()
    this.bm.specials.start()
  }

  exit() {
    this.active = false
    whereAmI.reset()
    historyAtlas.close()
    resetAmbientCues(this)
    this.view = 0
    this._autoRun = false
    if (this._body) this._body.group.visible = false
    this.aiming = false
    this.aimAmount = 0
    this._updateScope()
    this._inspectT = -1
    this.bm.gadgets.releasePlates()
    this.bm.specials.stop()
    this._restoreWindows()
    if (this._mapEl) this._mapEl.style.display = 'none'
    if (this._baseFov !== null) {
      this.bm.camera.fov = this._baseFov
      this._baseFov = null
    }
    if (this._baseNear != null) {
      this.bm.camera.near = this._baseNear
      this._baseNear = null
    }
    this.bm.camera.updateProjectionMatrix()
    this._setUnderwater(null)
    if (this._gun) this._gun.visible = false
    this._fx?.clear()
    this._recoil = this._kickVel = this._kickRoll = 0
    landmarkStories.reset()
    helloCollector.reset()
    townsfolk.clear()
    souvenirShop.reset()
  }

  update(dt, keys) {
    const frameDt = Math.min(dt, 0.1)
    dt = Math.min(dt, 1 / 30)
    // The World Map mode: where you've walked clears the map's fog.
    if (this.bm.world?.active && isEarthWorld()) this._worldTravel(frameDt)
    else {
      if (landmarkStories._open) landmarkStories.reset()
      if (helloCollector.greeter) helloCollector.reset()
      if (townsfolk.list.length) townsfolk.clear()
      if (souvenirShop.stall) souvenirShop.reset()
    }
    // Wind dulls under a roof; a quiet rumble leans toward nearby zombies.
    tickAmbientCues(this, frameDt)
    const B = this.B
    const p = { x: this.pos.x, y: this.pos.y, z: this.pos.z }
    const cam = this.bm.camera
    const yaw = this.bm._yaw
    const fx = -Math.sin(yaw)
    const fz = -Math.cos(yaw)
    let mx = 0
    let mz = 0
    // Settings > Controls (Keybinds.js) - W/A/S/D by default.
    // Auto-Run key (Settings > Controls): walks forward on its own until
    // Back, a fresh Forward press or the key again.
    const fwdKey = heldAction(keys, 'moveForward')
    const back = heldAction(keys, 'moveBack')
    if (this._autoRun && (back || (fwdKey && !this._autoRunFwdWas))) this._autoRun = false
    this._autoRunFwdWas = fwdKey
    const fwd = fwdKey || !!this._autoRun
    const left = heldAction(keys, 'moveLeft')
    const right = heldAction(keys, 'moveRight')
    if (fwd) { mx += fx; mz += fz }
    if (back) { mx -= fx; mz -= fz }
    if (right) { mx -= fz; mz += fx }
    if (left) { mx += fz; mz -= fx }
    // Phone stick (BuildTouch): the same directions, but any amount.
    // ...or a controller's left stick (ControlSettings.js).
    const stick = this.bm._touchMove || this.bm._padMove
    if (stick) {
      mx += fx * stick.y - fz * stick.x
      mz += fz * stick.y + fx * stick.x
    }
    // How hard you push sideways, -1 (left) .. 1 (right): the unicycle's
    // lean (Rides.js).
    this._sideIn = Math.max(-1, Math.min(1, (right ? 1 : 0) - (left ? 1 : 0) + (stick?.x || 0)))
    // The move keys/stick as a world direction, and Jump held - read even
    // while riding something (Log Rolling's feet, PartyLogRoll.js).
    this._moveIn = { x: Math.max(-1, Math.min(1, mx)), z: Math.max(-1, Math.min(1, mz)) }
    this._jumpIn = heldAction(keys, 'jump')
    // Driving the go-kart (GoKart.js): the keys drive it, you sit in it -
    // no walking or jumping; looking round, shooting and the rest go on.
    // On board Helicopter Escape's helicopter (BuildSurvival._updateExtraction):
    // you sit in it as it climbs - look round, nothing else.
    // In the owner's God Hand (GodHand.js): it carries me - I can look round.
    if (this.bm.survival?.active && !this.bm.survival.spectating && godHoldsMe(this.bm.survival, this.pos, this.vel, dt)) {
      cam.position.set(this.pos.x * B, (this.pos.y + this._eye) * B, this.pos.z * B)
      this.updateHands(dt, keys, false, false)
      this._drawMap(performance.now())
      return
    }
    // Frozen by the owner (OwnerPowers.js): stuck where you are - you can
    // still look round and shoot, not move.
    if (this.bm.survival?.active && this.bm.survival.adminFrozen && !this.bm.survival.godFling && !this.bm.survival.spectating) {
      this.vel.set(0, 0, 0)
      cam.position.set(p.x * B, (p.y + this._eye) * B, p.z * B)
      this.updateHands(dt, keys, false, false)
      this._drawMap(performance.now())
      return
    }
    const ride = this.bm.survival?.active ? this.bm.survival._ride : null
    if (ride) {
      this.vel.set(0, 0, 0)
      this.onGround = true
      this.pos.set(ride.x, ride.y, ride.z)
      cam.position.set(ride.x * B, (ride.y + ride.eye) * B, ride.z * B)
      this._seatEye = ride.eye
      this.updateHands(dt, keys, false, false)
      this._drawMap(performance.now())
      return
    }
    // Not sitting in anything (each ride below sets it again).
    this._seatEye = 0
    // Crouch hops out of the go-kart or a boat (2026-11-01, Gaymi: "you
    // cant get off it") - only on the press, so holding it in doesn't
    // chain. A helicopter keeps Crouch for going down.
    const crouchNow = heldAction(keys, 'crouch')
    if (crouchNow && !this._rideCrouch && this.bm.survival?.active) {
      const sv = this.bm.survival
      if (sv.passenger?.on) sv.passenger.leave()
      else if (sv.kart?.driving) sv.kart.leave()
      else if (sv.camp?.boats?.riding) sv.camp.boats.leave()
      else if (sv.vehicles?.riding?.kind === 'boat') sv.vehicles.leave()
    }
    this._rideCrouch = crouchNow
    // A passenger in another player's vehicle (RemoteRides.js): carried
    // along in its seat; Jump hops off too.
    const passenger = this.bm.survival?.active ? this.bm.survival.passenger : null
    if (passenger?.on) {
      const jumpNow = heldAction(keys, 'jump')
      if (jumpNow && !this._rideJump) passenger.leave()
      this._rideJump = jumpNow
      const seat = passenger.on ? passenger.seat() : null
      if (seat) {
        this.vel.set(0, 0, 0)
        this.onGround = true
        this.pos.set(seat.x, seat.y, seat.z)
        cam.position.set(seat.x * B, (seat.y + seat.eye) * B, seat.z * B)
        this._seatEye = seat.eye
        this.updateHands(dt, keys, false, false)
        this._drawMap(performance.now())
        return
      }
    } else this._rideJump = heldAction(keys, 'jump')
    // On a tamed animal (AnimalRiding.js): the keys run it, Jump hops.
    const riding = this.bm.survival?.active ? this.bm.survival.riding : null
    if (riding?.on) {
      riding.drive(dt, { fwd, back, left, right, stick, jump: heldAction(keys, 'jump') })
      const seat = riding.seat()
      if (seat) {
        this.vel.set(0, 0, 0)
        this.onGround = true
        this.pos.set(seat.x, seat.y, seat.z)
        cam.position.set(seat.x * B, (seat.y + seat.eye) * B, seat.z * B)
        this._seatEye = seat.eye
        this.updateHands(dt, keys, false, false)
        this.bm.specials.update(dt, this.pos)
        this._drawMap(performance.now())
        return
      }
    }
    // On the Zombie Train (ZombieTrain.js): the keys walk you along it,
    // Jump or Crouch jumps off.
    const train = this.bm.survival?.active ? this.bm.survival.train : null
    if (train?.aboard) {
      train.drive(dt, { fwd, back, left, right, stick, jump: heldAction(keys, 'jump'), crouch: crouchNow })
      const seat = train.seat()
      if (seat) {
        this.vel.set(0, 0, 0)
        this.onGround = true
        this.pos.set(seat.x, seat.y, seat.z)
        cam.position.set(seat.x * B, (seat.y + seat.eye) * B, seat.z * B)
        this._setUnderwater(this._liquidAtEye(seat, seat.eye))
        this.updateHands(dt, keys, false, false)
        this.bm.specials.update(dt, this.pos)
        this._drawMap(performance.now())
        return
      }
    }
    // Riding a crafted boat or helicopter (Vehicles.js): the same, plus
    // Jump / Crouch to climb and sink a helicopter.
    const vehicles = this.bm.survival?.active ? this.bm.survival.vehicles : null
    if (vehicles?.riding) {
      vehicles.drive(dt, { fwd, back, left, right, stick, up: heldAction(keys, 'jump'), down: heldAction(keys, 'crouch') })
      const seat = vehicles.seat()
      if (seat) {
        this.vel.set(0, 0, 0)
        this.onGround = true
        this.pos.set(seat.x, seat.y, seat.z)
        cam.position.set(seat.x * B, (seat.y + seat.eye) * B, seat.z * B)
        this._setUnderwater(this._liquidAtEye(seat, seat.eye))
        this._seatEye = seat.eye
        this.updateHands(dt, keys, false, false)
        this.bm.specials.update(dt, this.pos)
        this._drawMap(performance.now())
        return
      }
    }
    // In a Bumper Boat on the camp's Sky Lagoon (CampBoats.js): the keys
    // drive it, you sit in it.
    const boats = this.bm.survival?.active ? this.bm.survival.camp?.boats : null
    if (boats?.riding) {
      boats.drive(dt, { fwd, back, left, right, stick })
      const seat = boats.seat()
      this.vel.set(0, 0, 0)
      this.onGround = true
      this.pos.set(seat.x, seat.y, seat.z)
      cam.position.set(seat.x * B, (seat.y + seat.eye) * B, seat.z * B)
      this._setUnderwater(this._liquidAtEye(seat, seat.eye))
      this._seatEye = seat.eye
      this.updateHands(dt, keys, false, false)
      this.bm.specials.update(dt, this.pos)
      this._drawMap(performance.now())
      return
    }
    const kart = this.bm.survival?.active ? this.bm.survival.kart : null
    if (kart?.driving && !kart.pulledOut(this.pos)) {
      const turned = kart.drive(dt, { fwd, back, left, right, stick, honk: heldAction(keys, 'jump') })
      // In a car your view turns with it (Cars.js).
      if (turned) this.bm._yaw += turned
      const seat = kart.seat()
      this.vel.set(0, 0, 0)
      this.onGround = true
      this.pos.set(seat.x, seat.y + 0.01, seat.z)
      kart._seat = { x: seat.x, y: seat.y + 0.01, z: seat.z }
      cam.position.set(seat.x * B, (seat.y + seat.eye) * B, seat.z * B)
      this._setUnderwater(this._liquidAtEye(seat, seat.eye))
      this._seatEye = seat.eye - 0.01
      this.updateHands(dt, keys, false, false)
      this.bm.specials.update(dt, this.pos)
      this._drawMap(performance.now())
      return
    }
    // Walking runs in steady steps of at most 1/30 s (2026-11-01, Gaymi:
    // "smoother movements and less lag"): a slow device at 15 fps takes two
    // steps a frame, so you move at the real speed instead of in slow
    // motion, and every frame rate jumps and falls the same.
    const steps = Math.max(1, Math.ceil(frameDt * 30 - 1e-6))
    let walk
    for (let i = 0; i < steps; i++) walk = this._walk(frameDt / steps, keys, { fwd, back, left, right, stick, mx, mz })
    const { sprint, crouch, size } = walk
    Object.assign(p, this.pos)

    // Camera at eye height, the view widening a little while sprinting.
    // Settings > View Bobbing (2026-11-01, on unless turned off): walking
    // gently bobs the view up and down and sways it side to side, easing
    // in and out instead of snapping, and landing dips it (_walk). Off
    // keeps the camera perfectly still.
    // The camera's easing runs on the real frame time (2026-11-09): on the
    // capped step a slow device's view bob and crouch fell behind the
    // walking itself, so the camera seemed to drag.
    const moving = this.onGround && Math.hypot(this.vel.x, this.vel.z) > 0.5
    this._bob += moving ? frameDt * (sprint ? 13 : 9) : 0
    // A footstep each half bob cycle while playing (SoundPacks.js); not on
    // a ride or while spectating (BuildSurvival.onStep checks).
    const stepN = Math.floor(this._bob / Math.PI)
    if (stepN !== this._stepN) {
      if (moving && this._stepN !== undefined && this.bm.survival?.active && !this._seatEye) this.bm.survival.onStep?.(p.x, p.y, p.z)
      this._stepN = stepN
    }
    const bobbing = this.bm.game?.settings?.viewBobbing ?? true
    this._bobAmt = THREE.MathUtils.damp(this._bobAmt || 0, bobbing && moving ? (sprint ? 1.3 : 1) : 0, 8, frameDt)
    const bob = Math.sin(this._bob) * BOB_UP * this._bobAmt
    const sway = Math.sin(this._bob * 0.5) * BOB_SIDE * this._bobAmt
    this._landDip = THREE.MathUtils.damp(this._landDip || 0, 0, LAND_DIP_EASE, frameDt)
    const dip = bobbing ? this._landDip : 0
    // Knocked down (DownNotOut.js): the camera drops to the floor.
    const downEye = this.bm.survival?.active ? this.bm.survival.downed?.eye() : null
    this._eye = THREE.MathUtils.damp(this._eye, (downEye ?? (crouch ? CROUCH_EYE : EYE)) * size, 18, frameDt)
    cam.position.set((p.x - fz * sway) * B, (p.y + this._eye + bob - dip + this._stepLag) * B, (p.z + fx * sway) * B)
    this.updateHands(dt, keys, moving, sprint)
    // Pressure plates under you (and under zombies while playing).
    const play = this.bm.survival
    this.bm.gadgets.updatePlates([[Math.floor(p.x), Math.floor(p.y + 0.01), Math.floor(p.z)], ...(play?.active ? play.zombieCells() : [])], dt)
    // Special blocks you stand on, near or touch (BuildSpecials.js).
    this.bm.specials.update(dt, p)
    this._drawMap(performance.now())
    const eyeIn = this._liquidAtEye(p)
    this._setUnderwater(eyeIn)
    // Head under quicksand while playing: smothering (Quicksand.js).
    smother(this, eyeIn === 'sand', dt)
  }

  // One step of walking, jumping, swimming and climbing (update runs it
  // once or more a frame): moves this.pos and tells how you're moving.
  _walk(dt, keys, { fwd, back, left, right, stick, mx, mz }) {
    // Pulling yourself up a wall, or going over a low one (LedgeClimb.js).
    const climb = this.bm.survival?.active ? this.bm.survival.climb : null
    if (climb?.moving && climb.step(this, dt)) {
      this._spaceWasDown = heldAction(keys, 'jump')
      return { sprint: false, crouch: false, size: this.bm.specials.bodySize() }
    }
    const p = { x: this.pos.x, y: this.pos.y, z: this.pos.z }
    const len = Math.hypot(mx, mz)
    // A stick pushed only part way walks slower (keys are all or nothing).
    const amount = stick && !fwd && !back && !left && !right ? Math.min(1, len) : 1
    // Crouch while a crouch key is held - standing back up waits until
    // there's room overhead.
    // Settings > Controls > Crouch: Toggle - one press crouches, the next
    // stands up.
    let crouchHeld = heldAction(keys, 'crouch')
    if (this.bm.game?.settings?.crouchMode === 'toggle') {
      if (crouchHeld && !this._crouchKeyWas) this._crouchToggled = !this._crouchToggled
      this._crouchKeyWas = crouchHeld
      crouchHeld = !!this._crouchToggled
    }
    // Limbo (PartyLimbo.js): a bend only holds so long, then you wobble up.
    const limbo = this.bm.survival?.active && this.bm.survival.party?.ext?.crouchOK
    if (limbo) crouchHeld = this.bm.survival.party.ext.crouchOK(crouchHeld)
    if (crouchHeld !== this._crouch && (crouchHeld || !this._hits(p.x, p.y, p.z, HEIGHT))) {
      this._crouch = crouchHeld
      this._height = crouchHeld ? CROUCH_HEIGHT : HEIGHT
    }
    const crouch = this._crouch
    // Shrunk by a Shrink Pad: a smaller body fits through 1-block gaps.
    const size = this.bm.specials.bodySize()
    this._height = (crouch ? CROUCH_HEIGHT : HEIGHT) * Math.min(1, size)
    // Run: Shift while walking forward (bloxd.io's Shift + W).
    // Settings > Controls > Sprint: Tap to Sprint (2026-10-30) - one press
    // turns running on until you stop going forward or press it again
    // (it can be pressed just before walking off).
    const sprintKey = heldAction(keys, 'sprint')
    let sprintWanted = sprintKey
    if (this.bm.game?.settings?.sprintMode === 'toggle') {
      if (sprintKey && !this._sprintKeyWas) this._sprintOn = !this._sprintOn
      // Letting go of forward (or pressing back) ends the run.
      if ((this._fwdWas && !fwd) || back) this._sprintOn = false
      sprintWanted = !!this._sprintOn
    }
    this._sprintKeyWas = sprintKey
    this._fwdWas = fwd
    const sprint = !crouch && ((sprintWanted && fwd && !back) || !!stick?.run)
    const inLiquid = this._touching(p.x, p.y, p.z, (x, y, z) => this.bm._cellIsLiquid(x, y, z))
    const onLadder = this._touching(p.x, p.y, p.z, (x, y, z) => this.bm._cellIsLadder(x, y, z)) || !!this.bm.survival?.goldFog?.line?.gloves?.climbs(p)
    // Quicksand around you (Quicksand.js): slow, and you sink.
    const inSand = !inLiquid && this._touching(p.x, p.y, p.z, (x, y, z) => this.bm.getBlockAt(x, y, z) === QUICKSAND)
    this._inSand = inSand
    // Staying on the ground past the hop window ends a bunny-hop chain.
    if (this.onGround) {
      this._groundTime += dt
      if (this._groundTime > BHOP_WINDOW) this._hopChain = 0
    }
    // speedMult: Map 1's Choose Class (Runner/Tank, set by BuildSurvival).
    // Special blocks underfoot (sticky floor, speed pads...) change it too.
    // (x the Camp Mayor's Fast Feet, CampMayor.js.)
    let speed = (crouch ? CROUCH : sprint ? SPRINT : WALK) * (this.speedMult ?? 1) * this.bm.specials.speedMult * (this.bm.survival?.active ? this.bm.survival.zloot?.speedMult() ?? 1 : 1) * (this.bm.survival?.active ? this.bm.survival.camp?.mayor?.speed() ?? 1 : 1)
    speed *= BHOP_MULT[this._hopChain]
    // This server's laws (ServerLaws.js): speed here, jump and gravity below.
    speed *= lawMult(this.bm.survival, 'ps')
    // Knocked down (DownNotOut.js): crawling.
    speed *= this.bm.survival?.active ? this.bm.survival.downed?.speed() ?? 1 : 1
    // Holding a Riot Shield (RiotShield.js): a bit slower.
    speed *= this.bm.survival?.active ? this.bm.survival.riot?.speed() ?? 1 : 1
    // A sprained ankle from a big fall (SprainedAnkle.js): limping.
    speed *= this.bm.survival?.active ? this.bm.survival.ankle?.speed() ?? 1 : 1
    // Shivering with cold (ColdNights.js).
    speed *= this.bm.survival?.active ? this.bm.survival.cold?.speed() ?? 1 : 1
    // Lugging one of the biggest guns (PlayWeapons `heavy`) slows you a bit.
    const play = this.bm.survival
    if (play?.active && !play.holding) speed *= PLAY_WEAPONS[play.weaponId]?.heavy ?? 1
    // A cursed Lead gun in your hand (CursedGuns.js).
    speed *= play?.active ? play.curse?.speed() ?? 1 : 1
    // Slower in water - unless you took a boat from a Boat Dock.
    if (inLiquid) speed *= 0.7 * (this.bm.specials._buff('boat') || 1)
    if (inSand) speed *= SAND_WALK
    // Wading through flood water (Disasters.js).
    speed *= this.bm.sky?.disasters?.slow ?? 1
    // Standing in a bloater's slime puddle (ZombieTricks.js).
    speed *= this.bm.survival?.tricks?.slow ?? 1
    // On the last story boss's gold floor (GoldmouthFight.js).
    speed *= this.bm.survival?.goldFog?.slowAt(p) ?? 1
    // On a skateboard, or on ice: faster and slippery (Skateboards.js);
    // on a bike or hoverboard (Rides.js).
    const glide = this.bm.survival?.active && !inLiquid ? (this.bm.survival.sled?.mods(this.onGround, p) || this.bm.survival.rides?.mods(this.onGround) || this.bm.survival.skate?.mods(this.onGround, p)) : null
    if (glide) speed *= glide.speed
    const want = len ? (speed * amount) / len : 0
    // Freezing rain glazes the ground: you slide about (BuildWeather.glaze).
    const glaze = this.onGround ? this.bm.sky?.weather3d?.glaze() || 0 : 0
    const grip = (this.onGround ? (len ? GROUND_GRIP : STOP_GRIP) : AIR_GRIP) * this.bm.specials.gripMult * (1 - glaze * 0.75) * (glide?.grip ?? 1)
    // The wind (stronger in worse weather) and a disaster's push - a
    // flood's current, an avalanche, a shockwave - carry you along a
    // little (2026-10-30, Gaymi: "wind effects that could blow you
    // slightly"). Not in water, on a ladder, or while spectating.
    const push = this.bm.sky && !inLiquid && !onLadder && !this.bm.spectate?.active ? this.bm.sky.windPush(this._push || (this._push = new THREE.Vector2()), this.onGround) : null
    // A kite that's up pulls you along with the wind (Kites.js).
    const kite = this.bm.survival?.active && !inLiquid && !onLadder ? this.bm.survival.kite?.pull() : null
    // A Bonk Arena hammer hit (DeathmatchModes.js) carries you off for a
    // moment, slowing down.
    const knock = this.knock
    // (Before slowing to a crouch: a slide starts from the run's speed.)
    // Survival's slide (SurvivalSlide.js) is the same move, plus a kick.
    const slider = this.dmMoves || (this.bm.survival?.active ? this.bm.survival.slide : null)
    const runVel = slider ? { x: this.vel.x, z: this.vel.z } : null
    this.vel.x = THREE.MathUtils.damp(this.vel.x, mx * want + (push?.x || 0) + (kite?.x || 0) + (knock?.x || 0), grip, dt)
    this.vel.z = THREE.MathUtils.damp(this.vel.z, mz * want + (push?.y || 0) + (kite?.z || 0) + (knock?.y || 0), grip, dt)
    // A Deathmatch crouch slide (DeathmatchMoves.js) sets the speed itself.
    const slide = slider?.slide(this, dt, { crouch, run: runVel, sprint, busy: inLiquid || !!glide })
    if (slide) {
      this.vel.x = slide.x
      this.vel.z = slide.z
    }
    // A dodge (DodgeShove.js) does too.
    const dodge = play?.active ? play.dodge?.step(this, dt, { vel: runVel || this.vel, slide: !!slide, jump: heldAction(keys, 'jump'), busy: inLiquid || inSand || onLadder || !!glide }) : null
    if (dodge) {
      this.vel.x = dodge.x
      this.vel.z = dodge.z
    }
    if (knock) {
      knock.multiplyScalar(Math.exp(-3 * dt))
      if (knock.lengthSq() < 0.1) this.knock = null
    }

    // Thrown by the owner's God Hand (GodHand.js).
    if (this.bm.survival?.active && this.bm.survival.godFling) godThrowsMe(this.bm.survival, this, dt)

    // Jump timing: coyote time after leaving the ground, a buffered press
    // just before landing, and holding Space hops again on every landing.
    const spaceDown = heldAction(keys, 'jump')
    if (spaceDown && !this._spaceWasDown) this._jumpBuffer = JUMP_BUFFER
    this._spaceWasDown = spaceDown
    this._coyote = this.onGround ? COYOTE : Math.max(0, this._coyote - dt)
    this._jumpBuffer = Math.max(0, this._jumpBuffer - dt)

    if (onLadder) {
      const up = fwd || spaceDown || (stick?.y ?? 0) > 0.3
      const down = back || (stick?.y ?? 0) < -0.3
      this.vel.y = up ? CLIMB : down ? -CLIMB : -1
    } else if (inLiquid) {
      // Freer water (2026-10-12, Gaymi: "you can't jump in water and you're
      // kinda trapped if there's a higher block"): Space swims up faster,
      // jumps off the bottom, and pressed against a wall with your chest
      // out of the water it springs you up onto a ledge as high as
      // SWIM_EXIT_HEIGHT, like climbing out of a pool. A jump's speed eases
      // off instead of being cut.
      const chestOut = !this.bm._cellIsLiquid(Math.floor(p.x), Math.floor(p.y + SWIM_CHEST), Math.floor(p.z))
      if (spaceDown && this._pushingWall && chestOut) this.vel.y = Math.max(this.vel.y, SWIM_EXIT)
      else if (this._jumpBuffer > 0 && this.onGround) {
        this.vel.y = JUMP
        this._jumpBuffer = 0
      }
      if (spaceDown) this.vel.y = Math.max(SWIM_UP, this.vel.y - GRAVITY * 0.6 * dt)
      else this.vel.y = Math.max(this.vel.y - GRAVITY * (this.vel.y > 0 ? 0.6 : 0.2) * dt, -SWIM_SINK)
    } else if (inSand && !(this.bm.survival?.active && this.bm.survival.ownerMode === 'own')) {
      // Quicksand (Quicksand.js): sinking slowly. Each new Jump press
      // pushes you up (mash it); Jump against the edge with your head
      // out climbs you out.
      const headOut = this.bm.getBlockAt(Math.floor(p.x), Math.floor(p.y + this._eye), Math.floor(p.z)) !== QUICKSAND
      const mash = this._jumpBuffer > 0
      if (mash) this._jumpBuffer = 0
      this.vel.y = sandVel(this.vel.y, mash, spaceDown && this._pushingWall && headOut, dt)
    } else if (this.bm.survival?.active && this.bm.survival.ownerMode === 'own') {
      // The owner dropping in flies (OwnerDropIn.js): Jump up, Crouch
      // down, and stays put in the air otherwise.
      this.vel.y = spaceDown ? OWNER_FLY : crouch ? -OWNER_FLY : 0
    } else if (this.wallRun?.step(this, p, dt, { fwd: fwd || (stick?.y ?? 0) > 0.3, crouch })) {
      // Running along a wall in Deathmatch (DeathmatchWallRun.js): it set
      // the speed - no normal jump or gravity this step.
    } else {
      // Holding Space keeps hopping: jumps again the moment you land.
      // (Jump Rope, PartyJumpRope.js: holding Space doesn't keep hopping -
      // each jump is its own press.)
      // (Nor does the story's Rocket: GemPowers.js.)
      const fog = this.bm.survival?.active ? this.bm.survival.goldFog : null
      const rocket = fog?.rocket(p, spaceDown, this.onGround, dt) || 0
      const holdHop = spaceDown && !rocket && this.onGround && !(this.bm.survival?.active && this.bm.survival.party?.ext?.noHoldJump?.())
      // On a pogo stick (Rides.js) every landing bounces you up again;
      // holding Jump in the air makes the next bounce bigger.
      const pogoV = this.bm.survival?.active ? this.bm.survival.rides?.pogoBounce?.(this.onGround, spaceDown, dt) : null
      if (rocket > 0) {
        this._jumpedAt = true
        this.vel.y = rocket
        this._jumpBuffer = 0
        this._coyote = 0
        this.onGround = false
        this.bm.survival.onJump?.()
      } else if (pogoV) {
        this.vel.y = pogoV
        this._jumpBuffer = 0
        this._coyote = 0
        this._hopChain = 0
        this.onGround = false
      } else if ((this._jumpBuffer > 0 || holdHop) && this._coyote > 0) {
        // Jumping again right as you land (a press just before, or Space
        // held down) adds a link to the bunny-hop chain; a late one doesn't.
        const timed = this.onGround && this._groundTime <= BHOP_WINDOW && this._landedFromJump
        this._hopChain = timed ? Math.min(BHOP_MULT.length - 1, this._hopChain + 1) : 0
        this._landedFromJump = false
        this._jumpedAt = true
        // (jumpMult: Deathmatch's High Jump perk - DeathmatchLoadout.js.)
        this.vel.y = JUMP * (this.jumpMult ?? 1) * lawMult(this.bm.survival, 'j')
        this._jumpBuffer = 0
        this._coyote = 0
        this.onGround = false
        // Jump effects (JumpDeathEffects.js) in a game.
        if (this.bm.survival?.active) this.bm.survival.onJump?.()
      } else if (this._jumpBuffer > 0 && !this.onGround && this.dmMoves?.airJump()) {
        // Deathmatch's Double Jump power-up (DeathmatchMoves.js): one more
        // jump in the air.
        this._jumpedAt = true
        this.vel.y = JUMP * (this.jumpMult ?? 1) * lawMult(this.bm.survival, 'j')
        this._jumpBuffer = 0
        if (this.bm.survival?.active) this.bm.survival.onJump?.()
      } else if (this._jumpBuffer > 0 && !this.onGround && this.bm.survival?.active && this.bm.survival.goldFog && !(this.vel.y < 0 && this._hits(p.x, p.y - 0.7, p.z))) {
        // The story's Super Jump (GemPowers.js). Not just before landing:
        // that press is for the next plain jump.
        const up = this.bm.survival.goldFog.superJump(p)
        if (up) {
          this._jumpedAt = true
          this.vel.y = up
          this._jumpBuffer = 0
          // (Less than 0: Comet, straight down.)
          if (up < 0) this.knock = null
          else if (len) this.knock = new THREE.Vector2(mx / len, mz / len).multiplyScalar(SUPER_PUSH)
          this.bm.survival.onJump?.()
        }
      }
      // On the Moon gravity is weaker (MoonTrip.js): high jumps, slow falls.
      const g = (this.gravityMult ?? 1) * lawMult(this.bm.survival, 'g') * zoneMult(this.bm.survival, 'low', this.pos.x, this.pos.z) * (fog?.floats(p, this.vel.y) ?? 1)
      this.vel.y = Math.max(this.vel.y - GRAVITY * g * dt, -MAX_FALL * (g < 1 ? 0.5 : 1))
      // A jetpack in the bag (Jetpack.js): Jump held in the air flies up.
      const jet = this.bm.survival?.active ? this.bm.survival.jetpack : null
      if (jet) this.vel.y = jet.thrust(dt, spaceDown, this.onGround, this.vel.y)
      // ...and a kite that's up holds you up: you float down (Kites.js).
      if (this.bm.survival?.active && this.bm.survival.kite) this.vel.y = this.bm.survival.kite.fall(this.vel.y)
      // ...and a wingsuit in the bag glides you along (Wingsuit.js).
      if (this.bm.survival?.active && this.bm.survival.wing) this.bm.survival.wing.fly(this.vel, dt, this.onGround, crouch)
    }
    if (onLadder || inLiquid) this.bm.survival?.wing?.land()
    // A grappling hook pulling you (DeathmatchHook.js sets pullVel): its
    // speed, straight at the spot, instead of walking and falling.
    const pull = this.pullVel?.(p, dt)
    if (pull) {
      this.vel.set(pull.x, pull.y, pull.z)
      this.onGround = false
    }
    // A rope swing I'm holding (RopeSwing.js): the rope swings me; a move
    // key pumps; Jump lets go.
    const ropes = this.bm.survival?.active ? this.bm.survival.ropes : null
    const ropePush = ropes?.held || ropes?.flight ? (Math.hypot(mx, mz) > 0 ? { x: mx / Math.max(1, Math.hypot(mx, mz)), z: mz / Math.max(1, Math.hypot(mx, mz)) } : null) : null
    if (ropes?.held) {
      const rv = ropes.swingVel(p, this.vel, dt, ropePush, this._jumpBuffer > 0)
      if (rv) {
        this.vel.set(rv.x, rv.y, rv.z)
        if (rv.letGo) this._jumpBuffer = 0
        this.onGround = false
      }
    } else if (ropes?.flight && !this.onGround && !inLiquid) {
      // ...and flying off one, its speed carries me.
      const fv = ropes.carry(dt, ropePush)
      if (fv) {
        this.vel.x = fv.x
        this.vel.z = fv.z
      }
    }

    // Horizontal moves, stepping up onto a slab (or a stair) on the way.
    const stairs = (x, y, z) => this.bm._cellIsStairs(x, y, z)
    this._pushingWall = false
    const yBefore = p.y
    const speedWas = { x: this.vel.x, z: this.vel.z }
    // Settings > Auto Jump: walking into a 1-block step jumps for you.
    const autoJump = this.bm.game?.settings?.autoJump && len > 0 && !crouch && !onLadder && !inLiquid && this.onGround
    for (const axis of ['x', 'z']) {
      const amount = this.vel[axis] * dt
      if (!amount) continue
      const before = p[axis]
      const blocked = this._moveAxis(p, axis, amount)
      // Crouching on the ground never walks you off an edge (anything
      // deeper than a step).
      if (crouch && this.onGround && !onLadder && !inLiquid && !this._hits(p.x, p.y - STEP_UP - 0.05, p.z)) {
        p[axis] = before
        this.vel[axis] = 0
        continue
      }
      if (blocked && (this.onGround || onLadder)) {
        const ahead = { x: p.x, y: p.y, z: p.z }
        ahead[axis] += Math.sign(amount) * 0.05
        const heights = this._touching(ahead.x, ahead.y, ahead.z, stairs) ? [STEP_UP, STAIR_STEP] : [STEP_UP]
        let didStep = false
        for (const h of heights) {
          const q = { x: p.x, y: p.y + h, z: p.z }
          q[axis] = before
          if (this._hits(q.x, q.y, q.z)) continue
          const stepped = { ...q }
          this._moveAxis(stepped, axis, amount)
          if (Math.abs(stepped[axis] - before) > Math.abs(p[axis] - before) + 1e-3) {
            // Settle back down onto what we stepped up on.
            this._moveAxis(stepped, 'y', -h)
            Object.assign(p, stepped)
            didStep = true
            break
          }
        }
        if (didStep) continue
        // Room to land on top (and above your head)? Then hop next frame.
        if (autoJump && !this._hits(p.x, p.y + STAIR_STEP, p.z)) {
          const top = { x: p.x, y: p.y + STAIR_STEP, z: p.z }
          top[axis] = before
          this._moveAxis(top, axis, Math.sign(amount) * 0.3)
          if (Math.abs(top[axis] - before) > 0.2) this._jumpBuffer = JUMP_BUFFER
        }
      }
      if (blocked) {
        this.vel[axis] = 0
        ropes?.blocked(axis)
        this._pushingWall = true
      }
    }
    if (this._pushingWall && len && climb?.push(this, p, dt, { dx: mx, dz: mz, vx: speedWas.x, vz: speedWas.z, sprint, crouch, busy: inLiquid || onLadder || inSand || !!glide || !!pull || !!ropes?.held || !!knock || !!dodge })) {
      this.vel.set(0, 0, 0)
      this.onGround = false
      this.pos.set(p.x, p.y, p.z)
      return { sprint, crouch, size }
    }
    const falling = this.vel.y <= 0
    const fallSpeed = -this.vel.y
    const hitY = this._moveAxis(p, 'y', this.vel.y * dt)
    const wasOnGround = this.onGround
    this.onGround = hitY && falling
    if (this.onGround && !wasOnGround) {
      // Landing dips the view a little - more after a longer fall.
      this._landDip = Math.max(this._landDip || 0, Math.min(LAND_DIP_MAX, Math.max(0, fallSpeed - 3) * LAND_DIP_PER_SPEED))
      this._groundTime = 0
      this._landedFromJump = !!this._jumpedAt
      this._jumpedAt = false
      // A big fall can sprain an ankle (SprainedAnkle.js).
      if (this.bm.survival?.active && !inLiquid && !onLadder && !this.bm.spectate?.active && !this.bm.survival.godFling && !(this.bm.survival.citySafe > performance.now())) this.bm.survival.ankle?.onLand(fallSpeed)
    }
    if (hitY) this.vel.y = 0
    // Stepped up a slab or stair: the body is up there at once, but the
    // view glides after it.
    if (this.onGround && wasOnGround && p.y > yBefore + 0.01) {
      this._stepLag = Math.max(-STAIR_STEP, (this._stepLag || 0) - (p.y - yBefore))
      // Rolling up it on a skateboard: a ramp launches you (Skateboards.js).
      if (this.bm.survival?.active) this.bm.survival.skate?.ramp(this)
    }
    this._stepLag = THREE.MathUtils.damp(this._stepLag || 0, 0, STEP_GLIDE, dt)

    // Never off the map: held inside the 128x128 ground (or, on Map 1 with
    // its open world, inside the world's far limit), and anyone who still
    // falls out (dug through the bottom) comes back to where they started.
    const half = this.bm.world?.active ? WORLD_LIMIT : 64
    p.x = Math.max(-half + HALF_WIDTH, Math.min(half - HALF_WIDTH, p.x))
    p.z = Math.max(-half + HALF_WIDTH, Math.min(half - HALF_WIDTH, p.z))
    // A Plain map is a platform in the void (OpenWorld setFlatWorld):
    // fall off it and you're back at the start much sooner.
    if (p.y < (isFlatWorld() && this.bm.world?.active ? -40 : BOTTOM - 16)) {
      Object.assign(p, { x: this._spawn.x, y: this._spawn.y, z: this._spawn.z })
      this.vel.set(0, 0, 0)
    }
    this.pos.set(p.x, p.y, p.z)
    return { sprint, crouch, size }
  }

  // Everything after moving: zoom, the gun (aim, recoil, inspect), digging,
  // shards and the body. Spectating (PlaySpectate.js) runs it too, so the
  // gun, aiming and breaking blocks work while flying (2026-10-18, Gaymi:
  // "every feature that works regularly in game should work in spectating").
  updateHands(dt, keys, moving = false, sprint = false) {
    dt = Math.min(dt, 1 / 30)
    const cam = this.bm.camera
    if (this._baseFov !== null) {
      const zoom = keys?.has(FIXED_KEYS.buildZoom)
      // Only a gun zooms when you aim (2026-10-30, Gaymi: "if not holding
      // gun and right clicking don't make the screen zoom in") - a block,
      // an item or the knife (aimed to throw) keeps the normal view.
      const aimZoom = !this.aimZooms() ? 0 : scopeOf(this._gunId) ? this._baseFov * (1 - 1 / scopeOf(this._gunId)) : AIM_ZOOM
      // Looking through the camp Telescope (CampTelescope.js) zooms right in.
      const tele = this.bm.survival?.active ? this.bm.survival.camp?.telescope?.zoomFov?.() || 0 : 0
      const target = tele || (zoom ? PLAY_ZOOM_FOV : this._baseFov + (sprint && !this.aiming ? SPRINT_FOV : 0) - aimZoom * this.aimAmount)
      const fov = THREE.MathUtils.damp(cam.fov, target, 10, dt)
      if (Math.abs(fov - cam.fov) > 0.01) {
        cam.fov = fov
        cam.updateProjectionMatrix()
      }
    }
    this._updateKick(dt)
    this._fx?.update(dt)
    this._updateDigging(dt)
    this.aimAmount = THREE.MathUtils.damp(this.aimAmount, this.aiming ? 1 : 0, AIM_SPEED, dt)
    if (this.aimAmount < 0.001) this.aimAmount = 0
    this._updateScope()
    const inspect = this._inspectWeight(dt)
    if (this._gun) {
      const a = this.aimAmount
      const sway = 1 - a * 0.85
      const base = this._aimPose || (this._aimPose = new THREE.Vector3())
      base.copy(GUN_OFFSET).lerp(this._aimOffset || AIM_OFFSET, a)
      this._gun.position.set(
        base.x + Math.cos(this._bob * 0.5) * (moving ? 0.008 : 0) * sway - inspect * 0.05,
        base.y + Math.abs(Math.sin(this._bob * 0.5)) * (moving ? -0.012 : 0) * sway + inspect * 0.05,
        base.z + this._recoil * 0.045 * (1 - a * 0.5) + inspect * 0.03,
      )
      this._gun.position.y += this._recoil * 0.012 * (1 - a * 0.6)
      // The Bow pulled back (PlayBow.js): the bow comes a little closer.
      const pull = this.bm.survival?.bow?.pull || 0
      if (pull) this._gun.position.z += pull * 0.05
      // Looking through the scope: the gun and hands drop out of sight.
      if (this._scoped) this._gun.position.y -= 1
      // Inspecting turns the gun's side toward you and tips it a little.
      this._gun.rotation.set(this._recoil * 0.13 * (1 - a * 0.6) + inspect * 0.12, inspect * 0.75, inspect * 0.32 + this._kickRoll * (1 - a * 0.7))
      // Reloading, coming up, lagging behind your view (GunFeel.js).
      const f = this.feel.step(this, dt, { sprint, moving })
      this._gun.position.x += f.x
      this._gun.position.y += f.y
      this._gun.position.z += f.z
      this._gun.rotation.x += f.rx
      this._gun.rotation.y += f.ry
      this._gun.rotation.z += f.rz
    }
    this._syncDual()
    if (this._gun2) {
      // Its own kick on the left hand's shots; the right gun's kick is
      // mostly taken back off it.
      this._kick2 = THREE.MathUtils.damp(this._kick2 || 0, 0, 14, dt)
      this._gun2.position.set(DUAL_GAP, -this._recoil * 0.012, this._kick2 * KICK2 - this._recoil * 0.045)
      this._gun2.rotation.set(this._kick2 * 0.25 - this._recoil * 0.13, 0, 0)
    }
    this._updateShards(dt)
    this._updateBody(dt)
  }

  // Which liquid (if any) the eyes are in - below a flowing cell's surface,
  // not just inside its cell.
  _liquidAtEye(p, eye = this._eye) {
    const ey = p.y + eye
    const cx = Math.floor(p.x)
    const cy = Math.floor(ey)
    const cz = Math.floor(p.z)
    const type = this.bm.getBlockAt(cx, cy, cz)
    // Coral and seagrass grow in sea water.
    if (this.bm.isPlantBlock(type)) return 'water'
    // Quicksand: the screen goes sandy (Quicksand.js).
    if (type === QUICKSAND) return 'sand'
    if (type !== 'water' && type !== 'lava') return null
    const full = this.bm.getBlockAt(cx, cy + 1, cz) === type
    return full || ey - cy < this.bm.liquids.heightAt(cx, cy, cz) ? type : null
  }

  // Head under water tints the screen blue (bloxd.io's look), lava orange.
  _setUnderwater(kind) {
    if (kind === this._underwater) return
    this._underwater = kind
    if (!this._underwaterEl) {
      if (!kind) return
      this._underwaterEl = document.createElement('div')
      this._underwaterEl.id = 'build-try-underwater'
      document.body.appendChild(this._underwaterEl)
    }
    this._underwaterEl.className = kind || ''
    this._underwaterEl.style.display = kind ? 'block' : 'none'
  }

  // Left click while trying: the gun kicks and fires. Shots crack and
  // break windows (see _shootWindow); holding the button on a block
  // breaks it (_updateDigging).
  fire() {
    // Playing (BuildSurvival): the gun needs ammo, and zombies are hit
    // before windows.
    const play = this.bm.survival
    if (TryArms.handsBusy(this)) return
    // A ghost's shot is a Boo (Ghosts.js).
    if (play?.active && play.dead) {
      play.ghosts?.boo()
      return
    }
    // The Bow: the button pulls the string; letting go shoots (PlayBow.js).
    if (play?.active && play.weapon?.bow && play.bow) {
      play.bow.press()
      return
    }
    if (play?.active && !play.tryFire()) return
    this._kick()
    padRumble(this.bm, 0.25, 70)
    this._inspectT = -1
    audioEngine.playShot(this._gunId)
    if (play?.active && play.shoot()) return
    this._shootWindow()
  }

  // One shot's push on the kick spring, plus the flash and smoke.
  _kick() {
    const id = this._gunId
    // Dual Pistols: every other shot is the left hand's - only that gun
    // kicks and flashes (DualPistols.js).
    const left = this._gun2 ? !!this.bm.survival?.dual?.shot() : false
    if (left) this._kick2 = 1
    else {
      this._kickVel += (RECOIL_KICK[id] ?? RECOIL_KICK_DEFAULT) * (0.9 + Math.random() * 0.2)
      this._kickRoll += (Math.random() - 0.5) * 0.06
    }
    if (this._gun?.visible && this._fx && (id === 'flamethrower' || !NO_MUZZLE_FX.has(id))) {
      if (id === 'flamethrower') this._fx.flame(this._gun, this._muzzle)
      else this._fx.fire(left ? this._gun2 : this._gun, this._muzzle, this.aimAmount > 0.5, id === 'voidripper' ? VOID_FLASH : id === 'sparkle' ? GOLD_FLASH : null)
    }
  }

  // The kick spring (see RECOIL_SPRING) - small fixed steps, so it stays
  // smooth and stable at any frame rate.
  _updateKick(dt) {
    const steps = Math.ceil(dt / 0.008)
    const h = dt / steps
    for (let i = 0; i < steps; i++) {
      this._kickVel += (-RECOIL_SPRING * this._recoil - RECOIL_DAMP * this._kickVel) * h
      this._recoil += this._kickVel * h
    }
    if (this._recoil > RECOIL_MAX) {
      this._recoil = RECOIL_MAX
      this._kickVel = Math.min(0, this._kickVel)
    } else if (this._recoil < -0.15) {
      this._recoil = -0.15
      this._kickVel = Math.max(0, this._kickVel)
    }
    this._kickRoll = THREE.MathUtils.damp(this._kickRoll, 0, 9, dt)
  }

  // True when aiming should zoom: a gun (not the knife or tomahawk, not a
  // block or item) is in your hand.
  aimZooms() {
    return !!this._gun?.visible && !this._gun2 && !/melee|knife|tomahawk|boomerang|chainsaw/i.test(this._gunId || '')
  }

  // A gun with a scope is in your hand.
  hasScope() {
    return !!scopeOf(this._gunId) && this.aimZooms()
  }

  // Mouse look speed while aiming: a bit slower down the sights, much
  // slower through a scope (it turns as fast on screen as without zoom).
  aimLookScale() {
    if (!this.aimZooms()) return 1
    const scope = scopeOf(this._gunId)
    // Settings > Controls > Aim Sensitivity on top.
    return (1 - (scope ? 1 - 1 / scope : 0.45) * this.aimAmount) * aimSensScale(this.bm, this.aimAmount)
  }

  // The scope picture over the screen (#play-scope), shown once aiming is
  // most of the way in with a scoped gun.
  _updateScope() {
    const on = this.aimAmount > SCOPE_AT && this.hasScope() && this.active && !this.view
    if (on === !!this._scoped) return
    this._scoped = on
    if (on && !this._scopeEl) {
      const el = (this._scopeEl = document.createElement('div'))
      el.id = 'play-scope'
      el.setAttribute('aria-hidden', 'true')
      el.innerHTML = '<div class="scope-lens"><i class="scope-h"></i><i class="scope-v"></i><i class="scope-dots"></i><b class="scope-dot"></b></div>'
      document.body.appendChild(el)
    }
    if (this._scopeEl) this._scopeEl.classList.toggle('on', on)
    document.body.classList.toggle('scope-on', on)
  }

  // Held right-click: aim down the sights (stops any inspect) - only in
  // first person.
  setAim(on) {
    // Two pistols have no sights to look down (DualPistols.js).
    this.aiming = !!on && this.active && !this.view && !this._gun2
    if (this.aiming) this._inspectT = -1
  }

  // The camera key: first person -> third person behind -> third person in
  // front -> first person (2026-10-13, Gaymi: "like how bloxd has it").
  cycleView() {
    // (You Are the Horde stays behind and above: HordeMode.js.)
    if (!this.active || this.bm.survival?.horde) return
    this.view = ((this.view || 0) + 1) % VIEWS.length
    this._applyMapMode()
    if (this.view) {
      this.aiming = false
      this._inspectT = -1
    }
  }

  // Your own body, seen in the third-person views: your skin, holding the
  // gun you have, walking with you.
  _updateBody(dt) {
    // Couch Co-op: Player 2 sees you (CouchCoop.drawFrame hides it from your own eyes).
    // The emote camera (applyView) glides round to your front while you
    // emote standing still, and back when it ends or you walk.
    const em = this.bm.survival?.active ? this.bm.survival.emotes : null
    // Selfie Cam (PlaySpectate) holds the camera itself.
    const selfie = !!this.bm.spectate?.selfie
    const camOn = !selfie && !!em?.current && !this._seatEye && !this.camHeld && this.view !== 2 && Math.hypot(this.vel.x, this.vel.z) < 0.5
    this._emoteCam = (this._emoteCam || 0) + ((camOn ? 1 : 0) - (this._emoteCam || 0)) * (1 - Math.exp(-EMOTE_CAM_RATE * dt))
    if (this._emoteCam < 0.002) this._emoteCam = 0
    // (Flying the Scout Drone, you watch your body from it - ScoutDrone.js.)
    const show = this.active && (selfie || !!this.view || !!this.showBody || !!this.bm.survival?.drone?.active || this._emoteCam > 0.02 || !!this.bm.survival?.couch?.joined) && !!this._armSkin
    if (show && (!this._body || this._bodySkin !== (this.bm.survival?.horde?.mySkin || this._armSkin))) this._buildBody()
    if (!this._body) return
    this._body.group.visible = show
    if (!show) return
    const B = this.B
    const body = this._body
    const p = this.pos
    body.group.position.set(p.x * B, p.y * B, p.z * B)
    // In a selfie you face where you were looking; the camera turns alone.
    body.group.rotation.y = (selfie && this.selfieYaw != null ? this.selfieYaw : this.bm._yaw) + Math.PI
    // Lower while crouching.
    body.char.position.y = body.lift - (this._crouch ? (HEIGHT - CROUCH_HEIGHT) * B * 0.5 : 0)
    const lp = body.char.limbPivots
    const speed = Math.hypot(this.vel.x, this.vel.z)
    // Hats & Capes (Cosmetics.js), in a game.
    const playing = this.bm.survival?.active
    wearCosmetics(body.char, playing ? myWorn(this.bm.game, 'hat') : '', playing ? myWorn(this.bm.game, 'cape') : '', playing ? myWorn(this.bm.game, 'back') : '')
    // An emote (Emotes.js) keeps playing while you walk (legs walk).
    const emotes = playing ? this.bm.survival.emotes : null
    // Sitting in a vehicle or on an animal (poseSit): legs out, hips on
    // the seat - no walking or emotes.
    if (this._seatEye && lp) {
      emotes?.stop()
      endEmote(body.char)
      body.char.position.y = body.lift + sitDrop(this._seatEye, B)
      poseSit(lp)
      this._poseHeld(body, lp, 0)
      return
    }
    const bob = poseEmote(lp, emotes?.current || '', performance.now() / 1000)
    body.walk += dt * speed * 3.2
    if (bob !== null) {
      body.char.position.y += bob * body.char.scale.y
      if (lp && speed > 0.5) walkLegs(lp, Math.sin(body.walk) * Math.min(1, speed / 2) * 0.7)
      return
    }
    const swing = Math.sin(body.walk) * Math.min(1, speed / 2) * 0.7
    if (lp) {
      lp.legR.rotation.x = swing
      lp.legL.rotation.x = -swing
      if (playing && this.bm.survival.horde) this.bm.survival.horde.poseMe(lp, swing)
      else this._poseHeld(body, lp, swing)
    }
  }

  // The gun in your body's hands, arms posed for it.
  _poseHeld(body, lp, swing) {
    const id = this._gunId || ''
    const skin = myGunSkin(this.bm.game)
    if (body.gunId !== id || body.gunSkin !== skin) {
      const held = holdWeapon(this.bm.game, body.char, id, body.gun, skin)
      body.gun = held.gun
      body.melee = held.melee
      body.gunId = id
      body.gunSkin = skin
    }
    // The Second Scrapper in the left hand (DualPistols.js).
    const dual = !!this._gun2 && !!body.gun
    if (dual !== !!body.gun2 || (dual && body.gun2Skin !== skin)) {
      body.gun2 = dual ? holdOffhand(this.bm.game, body.char, id, body.gun2, skin) : holdOffhand(this.bm.game, body.char, '', body.gun2)
      body.gun2Skin = skin
    }
    poseArms(lp, { holding: !!body.gun, melee: body.melee, firing: this._recoil > 0.05 || (this._kick2 || 0) > 0.3, swing, dual })
  }

  _buildBody() {
    this._disposeBody()
    const B = this.B
    const horde = this.bm.survival?.horde
    const skin = horde?.mySkin || this._armSkin
    const char = buildTexturedCharacter(skin)
    horde?.dress(char)
    const lift = standBody(char, (MOB_HEIGHT * B) / 32, !!this.bm.survival?.party)
    const group = new THREE.Group()
    group.add(char)
    this.bm.scene.add(group)
    this._body = { group, char, lift, walk: 0, gun: null, gunId: null, melee: false }
    this._bodySkin = skin
  }

  _disposeBody() {
    const body = this._body
    if (!body) return
    this._body = null
    // The held weapon shares the game's own geometry - never disposed.
    body.gun?.parent?.remove(body.gun)
    this.bm.scene.remove(body.group)
    body.group.traverse((o) => {
      if (!o.isMesh) return
      o.geometry?.dispose?.()
      for (const m of [].concat(o.material)) m?.dispose?.()
    })
  }

  // Third person: moves the camera out to its spot for this frame's
  // drawing only (BuildMode.render) - everything else (shooting, using
  // doors) still works from your eyes. Returns how to put it back.
  // While you emote, the camera glides round in front of you, looking
  // back at your face (2026-11-20, Gaymi: "make it go to the like third
  // person but looking back"), whatever view you were in.
  applyView() {
    // A kill cam holds the camera (camHeld): third person stays out of it.
    const k = smoothStep(Math.min(1, this._emoteCam || 0))
    if (!this.active || this.camHeld || this.bm.spectate?.selfie || (!this.view && k <= 0.001)) return null
    const cam = this.bm.camera
    const eye = cam.position.clone()
    const quat = cam.quaternion.clone()
    if (this.view) {
      this._placeViewCam(cam, eye, quat, this.view)
      this._smoothViewCam(cam)
      if (this.view === 2) cam.lookAt(eye)
    }
    if (k > 0.001 && this.view !== 2) {
      const fromPos = cam.position.clone()
      const fromQuat = cam.quaternion.clone()
      // Level with your face, a little above it (not tipped with where
      // you were looking).
      const e = new THREE.Euler().setFromQuaternion(quat, 'YXZ')
      const front = new THREE.Quaternion().setFromEuler(new THREE.Euler(EMOTE_CAM_PITCH, e.y, 0, 'YXZ'))
      this._placeViewCam(cam, eye, front, 2)
      cam.lookAt(eye)
      const toQuat = cam.quaternion.clone()
      cam.position.lerpVectors(fromPos, cam.position, k)
      cam.quaternion.slerpQuaternions(fromQuat, toQuat, k)
    }
    cam.updateMatrixWorld()
    return () => {
      cam.position.copy(eye)
      cam.quaternion.copy(quat)
      cam.updateMatrixWorld()
    }
  }

  // Puts the camera at a third-person spot (view 1 behind, 2 in front)
  // from your eyes, stopping short of a wall.
  _placeViewCam(cam, eye, quat, view) {
    const B = this.B
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(quat)
    if (view === 1 && this.bm.survival?.horde) return this._placeHordeCam(cam, eye, dir)
    const sign = view === 1 ? -1 : 1
    // Stop short of the first solid block between your head and the spot.
    let dist = VIEW_DIST
    for (let d = 0.3; d <= VIEW_DIST; d += 0.1) {
      const x = eye.x / B + dir.x * d * sign
      const y = eye.y / B + dir.y * d * sign
      const z = eye.z / B + dir.z * d * sign
      if (this.bm._cellSolidTop(Math.floor(x), Math.floor(y), Math.floor(z)) > 0) {
        dist = Math.max(0.3, d - 0.3)
        break
      }
    }
    cam.position.copy(eye).addScaledVector(dir, dist * sign * B)
    // From behind, a little higher, so you look over your own head.
    if (view === 1) cam.position.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(quat), VIEW_RISE * Math.min(1, dist / VIEW_DIST) * B)
  }

  // You Are the Horde: further back and higher, tipped down a little, so
  // your whole crowd shows (HordeMode.js). Never through a wall or a roof.
  _placeHordeCam(cam, eye, dir) {
    const B = this.B
    const way = dir.clone().multiplyScalar(-HORDE_BACK)
    way.y += HORDE_UP
    let k = 1
    for (let i = 1; i <= 24; i++) {
      const f = i / 24
      if (this.bm._cellSolidTop(Math.floor(eye.x / B + way.x * f), Math.floor(eye.y / B + way.y * f), Math.floor(eye.z / B + way.z * f)) > 0) {
        k = Math.max(0.12, f - 0.06)
        break
      }
    }
    // Eased, so a lamp post you pass doesn't make it jump.
    this._hordeK = Math.min(k, (this._hordeK ?? k) + 0.03)
    cam.position.copy(eye).addScaledVector(way, this._hordeK * B)
    cam.rotateX(-HORDE_TIP)
  }

  // Settings > Controls > Camera Smoothness: the third-person camera
  // glides after its spot instead of sticking to it.
  _smoothViewCam(cam) {
    const s = Number(this.bm.game?.settings?.cameraSmoothness) || 0
    const now = performance.now()
    const v = this._viewSmooth
    if (s <= 0 || !v || v.view !== this.view || now - v.at > 250) {
      this._viewSmooth = { pos: cam.position.clone(), at: now, view: this.view }
      return
    }
    const dt = (now - v.at) / 1000
    v.at = now
    const rate = VIEW_GLIDE_FAST - (VIEW_GLIDE_FAST - VIEW_GLIDE_SLOW) * (s / 100)
    v.pos.lerp(cam.position, 1 - Math.exp(-rate * dt))
    cam.position.copy(v.pos)
  }

  // The Auto-Run key (BuildMode's key handler).
  toggleAutoRun() {
    if (!this.active) return
    this._autoRun = !this._autoRun
  }

  // Inspect Weapon: turn the gun to look at it (not while aiming).
  inspect() {
    if (!this.active || this.aiming || !this._gun?.visible) return
    this._inspectT = 0
  }

  // 0 (held normally) .. 1 (turned to show it), eased in, held, eased out.
  _inspectWeight(dt) {
    if (this._inspectT < 0) return 0
    this._inspectT += dt
    const t = this._inspectT
    const ease = (x) => x * x * (3 - 2 * x)
    if (t < INSPECT_IN) return ease(t / INSPECT_IN)
    if (t < INSPECT_IN + INSPECT_HOLD) return 1
    if (t < INSPECT_IN + INSPECT_HOLD + INSPECT_OUT) return ease(1 - (t - INSPECT_IN - INSPECT_HOLD) / INSPECT_OUT)
    this._inspectT = -1
    return 0
  }

  _shootWindow() { return TryDigging._shootWindow(this) }

  brokenWindows() { return TryDigging.brokenWindows(this) }

  forgetWindows() { return TryDigging.forgetWindows(this) }

  _restoreWindows() { return TryDigging._restoreWindows(this) }

  _updateDigging(dt) { return TryDigging._updateDigging(this, dt) }

  _digTarget() { return TryDigging._digTarget(this) }

  breakBlock(x, y, z) { return TryDigging.breakBlock(this, x, y, z) }

  breakEffects(x, y, z, type) { return TryDigging.breakEffects(this, x, y, z, type) }

  markCracked(x, y, z, on) { return TryDigging.markCracked(this, x, y, z, on) }

  breakQuietly(x, y, z) { return TryDigging.breakQuietly(this, x, y, z) }

  _showDigCrack(dig, progress) { return TryDigging._showDigCrack(this, dig, progress) }

  _digCrackShape(dig) { return TryDigging._digCrackShape(this, dig) }

  _digCrackTexture(look, stage, glass) { return TryDigging._digCrackTexture(this, look, stage, glass) }

  _stopDig() { return TryDigging._stopDig(this) }

  _crackTexture(look, amount, colors) { return TryDigging._crackTexture(this, look, amount, colors) }

  _rebuildCracks() { return TryDigging._rebuildCracks(this) }

  _shardShapes() { return TryDigging._shardShapes(this) }

  _spawnShards(x, y, z, type, lookIndex) { return TryDigging._spawnShards(this, x, y, z, type, lookIndex) }

  _updateShards(dt) { return TryDigging._updateShards(this, dt) }

  _clearShards() { return TryDigging._clearShards(this) }

  // Whether the body overlaps a solid cell right now (BuildMode checks
  // this so a door never swings shut onto the player).
  overlapsSolid() {
    return this._hits(this.pos.x, this.pos.y, this.pos.z)
  }

  _ensureGunScene() { return TryArms._ensureGunScene(this) }

  _showGun() { return TryArms._showGun(this) }

  _syncDual() { return TryArms._syncDual(this) }

  _findMuzzle(gun, exact) { return TryArms._findMuzzle(this, gun, exact) }

  _findHandSpots(gun) { return TryArms._findHandSpots(this, gun) }

  _topLineX(gun, exact) { return TryArms._topLineX(this, gun, exact) }

  _loadArms() { return TryArms._loadArms(this) }

  _rebuildArms() { return TryArms._rebuildArms(this) }

  _disposeArms() { return TryArms._disposeArms(this) }

  swingHand() { return TryArms.swingHand(this) }

  drawHand(renderer, type, inPlay, foodId) { return TryArms.drawHand(this, renderer, type, inPlay, foodId) }

  drawFood(renderer, heldId) { return TryArms.drawFood(this, renderer, heldId) }

  eatFood(id) { return TryArms.eatFood(this, id) }

  _ensureFood() { return TryArms._ensureFood(this) }

  _setHeldBlock(type) { return TryArms._setHeldBlock(this, type) }


  _loadHandArm() { return TryArms._loadHandArm(this) }

  _renderOnTop(renderer) { return TryArms._renderOnTop(this, renderer) }

  drawGun(renderer) { return TryArms.drawGun(this, renderer) }
}

// Blocky arms from a skin: each limb stretched from its shoulder (off the
// bottom of the screen) to its hand, matte and toned down for the on-top
// scene's bright lights (made for shiny metal) - otherwise the skin washes
// out to near white.
export function buildArms(skin, list) {
  const character = buildTexturedCharacter(skin, { clothes: false })
  const arms = new THREE.Group()
  const up = new THREE.Vector3(0, -1, 0)
  for (const { limb, shoulder, hand } of list) {
    const pivot = character.limbPivots[limb]
    pivot.position.set(0, 0, 0)
    const from = new THREE.Vector3(...shoulder)
    const dir = new THREE.Vector3(...hand).sub(from)
    const arm = new THREE.Group()
    arm.position.copy(from)
    arm.quaternion.setFromUnitVectors(up, dir.clone().normalize())
    // The limb hangs 12 skin pixels down from its pivot: stretch it to
    // reach the hand, keep its width.
    const stretch = dir.length() / 12 / ARM_PX
    arm.scale.set(ARM_PX, dir.length() / 12, ARM_PX)
    pivot.traverse((o) => { if (o.isMesh) _keepClayEnds(o.geometry, stretch) })
    arm.add(pivot)
    arms.add(arm)
    arms.add(armDetails(skin, limb, from, dir))
  }
  arms.traverse((o) => {
    if (!o.isMesh || o.userData.armDetail) return
    o.frustumCulled = false
    const old = o.material
    o.material = new THREE.MeshLambertMaterial({ map: old.map, color: 0x747474, alphaTest: old.alphaTest, transparent: old.transparent, side: old.side })
    old.dispose()
  })
  return arms
}

// One skin pixel's colour (64-wide layout units), or null.
function skinPixel(skin, u, v) {
  try {
    const img = skin.texture.image
    const k = skin.scale || 1
    const d = img.getContext('2d', { willReadFrequently: true }).getImageData(Math.floor((u + 0.5) * k), Math.floor((v + 0.5) * k), 1, 1).data
    return d[3] > 20 ? new THREE.Color(`rgb(${d[0]}, ${d[1]}, ${d[2]})`) : null
  } catch {
    return null
  }
}

// The arm is stretched lengthwise to reach the gun (up to about 2x): that
// would stretch the clay limb's rounded ends into points too. So, before
// the stretch, squash the ends back by it and lengthen the straight middle
// to make up - the ends stay round, the whole arm still reaches the hand.
function _keepClayEnds(geo, stretch) {
  if (!(stretch > 1.01)) return
  geo.computeBoundingBox()
  const h = geo.boundingBox.max.y - geo.boundingBox.min.y
  const mid = (geo.boundingBox.max.y + geo.boundingBox.min.y) / 2
  // (clayBoxGeometry caps the radius at 0.96 of the thinnest half - slim arms.)
  const thin = Math.min(geo.boundingBox.max.x - geo.boundingBox.min.x, geo.boundingBox.max.z - geo.boundingBox.min.z) / 2
  const r = Math.min(CLAY_BODY_R + (h - 12) / 2, thin * 0.96, h * 0.45)
  const flat = h / 2 - r
  if (!(r > 0) || !(flat > 0)) return
  const m = (h * stretch / 2 - r) / (flat * stretch)
  const pos = geo.attributes.position
  for (let k = 0; k < pos.count; k++) {
    const y = pos.getY(k) - mid
    const a = Math.abs(y)
    const ny = a <= flat ? a * m : flat * m + (a - flat) / stretch
    pos.setY(k, mid + Math.sign(y) * ny)
  }
  pos.needsUpdate = true
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
}

// A fist round the grip and a sleeve cuff a third of the way up, coloured
// from the skin's own hand (the arm's bottom face) and sleeve, with
// knuckles - the arm used to just end flat at the gun.
// Soft like the clay arm they sit on (2026-12-15): plain boxes stuck out
// of the rounded arm as a hard chunk and a square ring.
function armDetails(skin, limb, from, dir) {
  const left = limb === 'armL' && skin.height > 32
  const hand = skinPixel(skin, left ? 41 : 49, left ? 49 : 17) || new THREE.Color(0xc89a74)
  const sleeve = skinPixel(skin, left ? 37 : 45, left ? 53 : 21) || hand.clone()
  const g = new THREE.Group()
  g.position.copy(from)
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize())
  const w = ARM_PX * 4
  const len = dir.length()
  const part = (geo, y, color) => {
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: color.clone().multiplyScalar(0.5) }))
    m.position.y = y
    m.frustumCulled = false
    m.userData.armDetail = true
    g.add(m)
    return m
  }
  part(clayBoxGeometry(w * 1.22, w * 0.95, w * 1.22, w * 0.4), -len + w * 0.35, hand)
  // Knuckles: a darker ridge across the front of the fist, inside its
  // rounded corners.
  part(clayBoxGeometry(w * 0.9, w * 0.22, w * 0.3, w * 0.1), -len + w * 0.55, hand.clone().multiplyScalar(0.8)).position.z = w * 0.5
  // The cuff: a round band, as the clay arm is nearly round.
  part(new THREE.CylinderGeometry(w * 0.58, w * 0.58, w * 0.32, 20), -len * 0.62, sleeve.clone().multiplyScalar(0.85))
  return g
}

export function disposeArms(arms) {
  arms.parent?.remove(arms)
  arms.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.dispose()
    o.material.dispose()
  })
}
