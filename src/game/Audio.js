// Lightweight synthesized SFX via the Web Audio API, so the game needs no
// external sound files. Must call init() from a user-gesture handler
// (browsers block AudioContext creation before user interaction).

import { sillyBite, sillyDeath, sillyGoof, sillyMoan } from './SillyVoices.js'

const SHOT_PRESETS = {
  pistol: { toneFreq: 1900, toneQ: 0.7, duration: 0.14, gain: 0.55, thumpFreq: 90 },
  rifle: { toneFreq: 1500, toneQ: 0.6, duration: 0.09, gain: 0.42, thumpFreq: 110 },
  minigun: { toneFreq: 1300, toneQ: 0.5, duration: 0.06, gain: 0.38, thumpFreq: 130 },
}

// Recorded sounds (2026-11-13 sound upgrade). All CC0 / public domain:
// Kenney.nl packs (Interface, UI, Impact, RPG, Casino, Digital, Jingles,
// Sci-Fi), BigSoundBank.com, and Wikimedia Commons public-domain/CC0
// recordings (US National Park Service Yellowstone library and others).
// Trimmed to the loudest part, mono mp3, in /audio/sfx/<name>-<n>.mp3.
// The number is how many takes each has (one is picked at random).
// Every sound keeps its old synthesized version as a backup for when the
// file hasn't loaded yet (or Data Saver is on).
const SFX_DIR = '/audio/sfx/'
const SFX = {
  shot_pistol: 1, shot_rifle: 1, shot_shotgun: 1, reload_out: 1, reload_in: 1, cock: 2, swing: 2,
  hit_body: 3, hit_kill: 2, hit_head: 2, hurt: 1, heart: 2, ammo_tick: 1, thunder: 2, explosion: 1,
  explosion_crunch: 2, boom: 1, glass_crack: 2, glass_break: 2, zmoan: 10, zattack: 7, zdeath: 4,
  foot_concrete: 5, foot_grass: 5, foot_snow: 5, foot_wood: 5, levelup: 1,
  ui_click: 2, ui_hover: 2, ui_open: 3, ui_close: 2, ui_tab: 2, ui_coin: 2, ui_chips: 3, ui_confirm: 2,
  ui_error: 2, ui_unbox: 2, ui_ping: 1,
  sp_bell: 2, sp_pop: 2, sp_chime: 3, sp_thud: 2, sp_clank: 2, sp_crumble: 3, sp_zap: 2, sp_jetpack: 2,
  sp_hum: 1, splash: 2, wings: 1,
  a_dog: 3, a_wolf: 1, a_cat: 3, a_catgrowl: 1, a_bigcat: 3, a_bear: 2, a_cow: 3, a_pig: 2, a_sheep: 3,
  a_goat: 2, a_horse: 2, a_donkey: 1, a_chicken: 2, a_rooster: 1, a_duck: 3, a_crow: 2, a_owl: 2,
  a_parrot: 2, a_gull: 2, a_peacock: 2, a_deer: 1, a_elephant: 1, a_hippo: 2, a_orca: 2, a_frog: 2,
  a_buzz: 2, a_cricket: 1, a_squeak: 3,
  // Sound packs (SoundPacks.js, Kenney CC0) and the normal jump sound.
  jump_soft: 1, pk_chips: 1, pk_pop: 1, pk_zap: 1, pk_power: 1, pk_tick: 1, pk_punch: 1, pk_clang: 1, pk_laser: 1,
  pk_hop: 1, pk_spring: 1, pk_whoosh: 1, pk_powerjump: 1, pk_click: 3, pk_tin: 3, pk_crystal: 3, pk_robot: 3,
  em_clap: 1, em_cheer: 1, em_cry: 1, em_laugh: 1, em_vogue: 1,
}
// Loaded as soon as sound starts (they're needed in the first seconds of
// play); everything else loads the first time it's asked for.
const SFX_EARLY = ['shot_pistol', 'shot_rifle', 'shot_shotgun', 'reload_out', 'reload_in', 'cock', 'swing',
  'hit_body', 'hit_kill', 'hit_head', 'hurt', 'zmoan', 'zattack', 'zdeath', 'foot_concrete', 'foot_grass',
  'ui_click', 'ui_hover', 'ui_open', 'ui_close', 'ui_tab', 'ui_coin', 'ui_chips', 'ui_confirm', 'ui_error',
  'jump_soft', 'foot_snow', 'foot_wood']
// Which recording each gun uses, and how it's played: rate (pitch/speed),
// gain, len (cut short for fast guns, seconds).
const GUN_SOUNDS = {
  pistol: ['shot_pistol', 1.05, 0.8], revolver: ['shot_pistol', 0.85, 1], rifle: ['shot_rifle', 1, 0.75, 0.35],
  minigun: ['shot_rifle', 1.15, 0.6, 0.16], gpmg: ['shot_rifle', 0.9, 0.75, 0.22],
  suppressedsmg: ['shot_rifle', 1.2, 0.5, 0.2], shotgun: ['shot_shotgun', 1, 0.9], awp: ['shot_shotgun', 0.8, 1],
  launcher: ['explosion_crunch', 1.3, 0.6, 0.4], rocket: ['sp_jetpack', 0.8, 0.9], voidripper: ['sp_zap', 0.8, 0.8],
  sparkle: ['shot_shotgun', 1.3, 0.95], crossbow: ['swing', 1.4, 0.8], tomahawk: ['swing', 0.9, 0.9], boomerang: ['swing', 1.15, 0.8], slingshot: ['swing', 1.7, 0.55], lasso: ['swing', 0.75, 0.7], bow: ['swing', 1.9, 0.6], chainsaw: ['sp_jetpack', 1.6, 0.55, 0.12], flamethrower: ['sp_jetpack', 1.1, 0.5, 0.25],
}
// playSpecial kinds that have a recording now: [sound, rate, gain].
const SPECIAL_SAMPLES = {
  bell: ['sp_bell', 1, 0.8], whoosh: ['swing', 0.8, 0.7], pop: ['sp_pop', 1, 0.7], chime: ['sp_chime', 1, 0.6],
  warn: ['ui_error', 0.9, 0.6], thud: ['sp_thud', 1, 0.8], clank: ['sp_clank', 1, 0.7], crumble: ['sp_crumble', 0.9, 0.8],
  zap: ['sp_zap', 1, 0.6], jetpack: ['sp_jetpack', 1, 0.5], hum: ['sp_hum', 1, 0.5], turret: ['shot_rifle', 1.25, 0.35, 0.15],
  snowSplat: ['foot_snow', 1, 0.8], snowThrow: ['swing', 1.5, 0.4], chatPing: ['ui_ping', 1.2, 0.5],
  detectorFound: ['ui_confirm', 1, 0.6], potionGulp: ['splash', 1.6, 0.4], squirt: ['splash', 1.8, 0.35], bigSplash: ['splash', 0.8, 0.9],
  pebbleTick: ['sp_clank', 1.9, 0.25], skipPlink: ['splash', 2.3, 0.3], skipPlunk: ['splash', 1.3, 0.55],
  ropeGrab: ['swing', 0.6, 0.5],
  // Pogo Stick bounces (Rides.js): a spring boing, deeper for a big one.
  boing: ['pk_spring', 1.15, 0.35], boingBig: ['pk_spring', 0.8, 0.6],
}
// Emote sounds (Emotes.js, 2026-11-20): [sound, rate, gain], or a
// playSpecial recipe's name. Recordings: clapping, "hurray" and a cry from
// Wikimedia Commons (public domain / CC0), a camera shutter for Vogue
// (public domain), a group giggle from OpenGameArt (CC0).
const EMOTE_SOUNDS = {
  dance: 'tune', wave: ['sp_chime', 1.4, 0.35], flex: ['sp_bell', 1.5, 0.3], cheer: ['em_cheer', 1, 0.75],
  point: ['ui_ping', 1, 0.5], sit: ['sp_thud', 1.3, 0.3], kiss: 'kiss', vogue: ['em_vogue', 1, 0.85],
  hairflip: ['swing', 1.35, 0.5], heart: ['sp_chime', 1.1, 0.55], clap: ['em_clap', 1, 0.75],
  spin: ['swing', 0.7, 0.6], laugh: ['em_laugh', 1, 0.75], cry: ['em_cry', 1, 0.6],
}
// Weather ambience (batch 2026-08-20, at the user's request - the rain/snow
// bandpassed-noise bed in startAmbient was too quiet/thin to actually read
// as rain or snow, and snow had no dedicated layer of its own at all).
// "Rain (loopable)" by qubodup (CC0, opengameart.org/content/rain-loopable) -
// the longest (45s) of its 4 clips, picked for the least noticeable loop
// seam. "wind whoosh loop" by qubodup (CC0,
// opengameart.org/content/wind-whoosh-loop) doubles as the snow bed - snow
// itself is silent, what you actually hear in a snowfall is the cold wind,
// which is exactly what this clip is.
const RAIN_AMBIENCE_URL = '/audio/weather/rain-ambience.mp3'
const SNOW_AMBIENCE_URL = '/audio/weather/snow-wind-ambience.ogg'

// playSpecial's recipes (see there).
const SPECIAL_SOUNDS = {
  bell: { notes: [[523, 0, 2.4, 'sine', 0.3], [1046, 0, 1.8, 'sine', 0.12], [1569, 0, 1.2, 'sine', 0.07], [523, 0.9, 2.2, 'sine', 0.22], [1046, 0.9, 1.5, 'sine', 0.08]] },
  // Wind-Up Toy (WindUpToy.js): winding the key (a quick ratchet), then a
  // tin clack on every step.
  windUp: { noise: [0.06, 2400, 5200, 0.12], notes: [[1400, 0, 0.03, 'square', 0.05], [1500, 0.07, 0.03, 'square', 0.05], [1600, 0.14, 0.03, 'square', 0.05], [1700, 0.21, 0.03, 'square', 0.05]] },
  windUpClack: { notes: [[1900, 0, 0.025, 'square', 0.035, 1200], [700, 0.01, 0.04, 'triangle', 0.04, 500]] },
  // The mall Guard's whistle (GuardFight.js), the giant pigeon (PigeonFight.js).
  whistle: { notes: [[2300, 0, 0.5, 'square', 0.05, 2380], [2650, 0.02, 0.45, 'sine', 0.1, 2560], [2400, 0.12, 0.3, 'square', 0.04, 2300]] },
  coo: { notes: [[330, 0, 0.35, 'triangle', 0.22, 410], [410, 0.33, 0.55, 'triangle', 0.24, 280], [300, 0.95, 0.4, 'triangle', 0.18, 240]] },
  whoosh: { noise: [0.45, 300, 3200, 0.3], notes: [[220, 0, 0.4, 'sine', 0.1, 880]] },
  // The Gold Fog's scares (GoldFogFear.js, 2026-12-21): a heartbeat (two
  // deep thumps), a whisper (soft hiss), a breath behind you, a creak, and
  // the jump-scare scream (clashing high notes over a low growl).
  heartbeat: { notes: [[62, 0, 0.14, 'sine', 0.4, 40], [56, 0.2, 0.17, 'sine', 0.32, 36]] },
  whisper: { noise: [1.4, 1500, 3400, 0.09], notes: [[330, 0, 1.2, 'sine', 0.015, 300]] },
  breath: { noise: [1, 520, 240, 0.2] },
  creak: { notes: [[170, 0, 0.7, 'sawtooth', 0.035, 118], [186, 0.12, 0.55, 'sawtooth', 0.025, 140]] },
  stinger: { noise: [0.7, 3600, 500, 0.32], notes: [[740, 0, 0.8, 'sawtooth', 0.1, 690], [784, 0, 0.8, 'sawtooth', 0.1, 740], [831, 0, 0.8, 'sawtooth', 0.09, 790], [92, 0, 1, 'square', 0.12, 55]] },
  // Victor's old train song hummed on the station's speakers, and the
  // Conductor humming it back, low and a little off (GrandJunction.js).
  songVictor: { notes: [[262, 0, 0.5, 'triangle', 0.13], [330, 0.45, 0.5, 'triangle', 0.13], [392, 0.9, 0.7, 'triangle', 0.13], [330, 1.6, 0.4, 'triangle', 0.12], [294, 2, 0.4, 'triangle', 0.12], [262, 2.4, 1.1, 'triangle', 0.13]] },
  songConductor: { notes: [[98, 0, 0.8, 'triangle', 0.2], [123, 0.7, 0.8, 'triangle', 0.2], [146, 1.4, 1.1, 'triangle', 0.2], [123, 2.5, 0.6, 'triangle', 0.18], [109, 3.1, 0.6, 'triangle', 0.18], [97, 3.7, 1.8, 'triangle', 0.2, 92], [99.5, 0, 5.4, 'sine', 0.06, 94]] },
  // A garden gnome giggling (GardenGnomes.js): three quick high 'hee's.
  gnomeGiggle: { notes: [[1180, 0, 0.09, 'triangle', 0.08, 1480], [1240, 0.12, 0.09, 'triangle', 0.07, 1560], [1320, 0.24, 0.12, 'triangle', 0.06, 1700]] },
  // The Conga Line's drum (CongaLine.js): a low conga tap on 1-3, a higher
  // slap with a horn toot on the KICK beat.
  congaDrum: { noise: [0.08, 300, 900, 0.1], notes: [[180, 0, 0.14, 'sine', 0.16, 120]] },
  congaKick: { noise: [0.1, 800, 2400, 0.12], notes: [[300, 0, 0.12, 'sine', 0.18, 220], [523, 0, 0.18, 'square', 0.04], [659, 0.02, 0.18, 'square', 0.035]] },
  // A pet sniffing the air (PetSniffer.js): a short breathy snuffle.
  petSniff: { noise: [0.28, 1800, 3600, 0.12], notes: [[180, 0, 0.12, 'sine', 0.04, 140], [190, 0.15, 0.1, 'sine', 0.04, 150]] },
  // Pogo Stick (Rides.js) if the spring recording isn't loaded yet.
  // Penny knocking a zombie flat (CityPart.js): a wooden tock and a wobble.
  bonk: { noise: [0.05, 700, 1600, 0.2], notes: [[240, 0, 0.12, 'triangle', 0.34, 130], [620, 0.02, 0.07, 'square', 0.08, 380], [330, 0.13, 0.3, 'sine', 0.12, 210]] },
  boing: { notes: [[200, 0, 0.22, 'sine', 0.14, 600]] },
  boingBig: { notes: [[140, 0, 0.35, 'sine', 0.18, 520]] },
  pop: { notes: [[660, 0, 0.09, 'triangle', 0.25, 990], [990, 0.07, 0.1, 'triangle', 0.18, 1320]] },
  siren: { notes: [[500, 0, 0.9, 'sawtooth', 0.12, 900], [900, 0.9, 0.9, 'sawtooth', 0.12, 500], [500, 1.8, 0.9, 'sawtooth', 0.12, 900], [900, 2.7, 0.9, 'sawtooth', 0.1, 500]] },
  chime: { notes: [[1568, 0, 0.9, 'sine', 0.08], [2093, 0.12, 0.8, 'sine', 0.06], [1760, 0.27, 0.9, 'sine', 0.05]] },
  warn: { notes: [[392, 0, 0.5, 'sine', 0.12], [370, 0.18, 0.5, 'sine', 0.12], [392, 0.36, 0.5, 'sine', 0.1]] },
  dingdong: { notes: [[659, 0, 0.9, 'sine', 0.25], [523, 0.45, 1.2, 'sine', 0.25]] },
  shout: { noise: [0.35, 600, 1400, 0.25], notes: [[180, 0, 0.35, 'sawtooth', 0.12, 220]] },
  radio1: { notes: [[523, 0, 0.25, 'square', 0.05], [659, 0.3, 0.25, 'square', 0.05], [784, 0.6, 0.25, 'square', 0.05], [659, 0.9, 0.25, 'square', 0.05], [523, 1.2, 0.5, 'square', 0.05]] },
  radio2: { notes: [[392, 0, 0.4, 'triangle', 0.1], [440, 0.45, 0.4, 'triangle', 0.1], [494, 0.9, 0.4, 'triangle', 0.1], [587, 1.35, 0.8, 'triangle', 0.1]] },
  radio3: { notes: [[110, 0, 0.2, 'sawtooth', 0.08], [110, 0.5, 0.2, 'sawtooth', 0.08], [147, 1, 0.2, 'sawtooth', 0.08], [131, 1.5, 0.3, 'sawtooth', 0.08]], noise: [0.1, 4000, 6000, 0.08] },
  echo: { noise: [0.3, 900, 300, 0.12] },
  // A Golden / Diamond zombie showing up or going down (ZombieNames.js).
  goldZombie: { notes: [[1319, 0, 0.25, 'triangle', 0.16], [1568, 0.08, 0.25, 'triangle', 0.14], [2093, 0.16, 0.6, 'sine', 0.12]] },
  diamondZombie: { notes: [[1047, 0, 0.3, 'sine', 0.14], [1319, 0.07, 0.3, 'sine', 0.13], [1568, 0.14, 0.3, 'sine', 0.12], [2093, 0.21, 0.4, 'sine', 0.12], [2637, 0.28, 0.9, 'sine', 0.1], [3136, 0.4, 1, 'triangle', 0.05]], noise: [0.6, 5000, 9000, 0.05] },
  // Disco Zombie: a quick funky bass line and a cymbal splash.
  discoZombie: { notes: [[110, 0, 0.12, 'square', 0.12], [220, 0.12, 0.12, 'square', 0.1], [165, 0.24, 0.12, 'square', 0.12], [330, 0.36, 0.12, 'square', 0.1], [880, 0.5, 0.4, 'triangle', 0.08, 1320]], noise: [0.5, 7000, 9000, 0.08] },
  // Snowballs (Snowballs.js): a whoosh, and a soft crunchy splat.
  snowThrow: { noise: [0.12, 1800, 3500, 0.08] },
  snowSplat: { noise: [0.18, 600, 2400, 0.14] },
  // Water Gun squirt (WaterGun.js), Pinball (MiniPinball.js), Simon Says
  // and Musical Chairs (PartySimon.js, PartyChairs.js), 2026-11-06.
  squirt: { noise: [0.1, 2600, 5200, 0.07] },
  // Bubble Gun (BubbleGun.js): a soft blow, a rising wobble.
  // Mirror Maze (ParkMirrorMaze.js): a face in the mirror - a low wobbly moan.
  mirrorGhost: { notes: [[150, 0, 0.7, 'sawtooth', 0.05, 110], [225, 0.05, 0.6, 'sine', 0.06, 160]] },
  bubbleBlow: { noise: [0.16, 700, 1800, 0.05], notes: [[420, 0, 0.22, 'sine', 0.07, 840], [630, 0.05, 0.18, 'sine', 0.04, 1100]] },
  flipper: { notes: [[220, 0, 0.05, 'square', 0.12, 140]] },
  bumper: { notes: [[880, 0, 0.08, 'square', 0.12, 1320]] },
  tune: { notes: [[523, 0, 0.18, 'triangle', 0.14], [659, 0.2, 0.18, 'triangle', 0.14], [784, 0.4, 0.18, 'triangle', 0.14], [659, 0.6, 0.18, 'triangle', 0.14]] },
  scratch: { notes: [[400, 0, 0.3, 'sawtooth', 0.12, 80]] },
  // Metal detector beep (MetalDetector.js).
  detectorBeep: { notes: [[1760, 0, 0.06, 'square', 0.06]] },
  detectorFound: { notes: [[880, 0, 0.12, 'square', 0.08], [1320, 0.12, 0.12, 'square', 0.08], [1760, 0.24, 0.3, 'square', 0.07]] },
  // Drinking a potion (Potions.js), a jetpack's hiss (Jetpack.js).
  potionGulp: { notes: [[330, 0, 0.08, 'sine', 0.1], [262, 0.1, 0.08, 'sine', 0.1], [392, 0.22, 0.2, 'sine', 0.1]] },
  jetpack: { noise: [0.28, 900, 2600, 0.07] },
  // Pinata Zombie: a paper pop and a happy little toot.
  pinataZombie: { notes: [[784, 0.05, 0.12, 'triangle', 0.12], [988, 0.15, 0.12, 'triangle', 0.12], [1175, 0.25, 0.3, 'triangle', 0.1]], noise: [0.15, 2500, 5000, 0.18] },
  // A zombie's goofs (FunnyZombies.js): a long low burp, a little hiccup.
  burp: { notes: [[120, 0, 0.5, 'sawtooth', 0.14, 70], [180, 0, 0.45, 'square', 0.04, 95]], noise: [0.45, 350, 140, 0.1] },
  hiccup: { notes: [[330, 0, 0.09, 'triangle', 0.22, 780], [360, 0.5, 0.08, 'triangle', 0.18, 820]] },
  // Shrink Ray (ShrinkRay.js): a falling sci-fi zap, and a tiny zombie's squeak.
  shrinkZap: { notes: [[1800, 0, 0.22, 'sawtooth', 0.07, 300], [2400, 0, 0.18, 'sine', 0.08, 600]] },
  squeak: { notes: [[1500, 0, 0.07, 'sine', 0.16, 2300], [1900, 0.09, 0.09, 'sine', 0.13, 2800]] },
  clank: { noise: [0.15, 2500, 900, 0.3], notes: [[180, 0, 0.12, 'square', 0.12, 90]] },
  crumble: { noise: [0.5, 500, 120, 0.3] },
  thud: { noise: [0.2, 300, 80, 0.35], notes: [[90, 0, 0.25, 'sine', 0.3, 45]] },
  hum: { notes: [[60, 0, 0.8, 'sawtooth', 0.1, 120], [120, 0.1, 0.7, 'square', 0.04]] },
  twang: { notes: [[700, 0, 0.12, 'triangle', 0.15, 250]], noise: [0.08, 3000, 1200, 0.12] },
  zap: { noise: [0.2, 5000, 1500, 0.25], notes: [[90, 0, 0.2, 'sawtooth', 0.15, 60]] },
  turret: { noise: [0.06, 2500, 800, 0.25] },
  firework: { notes: [[300, 0, 0.5, 'sine', 0.06, 1200]], noise: [0.9, 2000, 300, 0.3] },
  drum: { notes: [[110, 0, 0.25, 'sine', 0.4, 50]], noise: [0.08, 900, 300, 0.2] },
  chatPing: { notes: [[1175, 0, 0.09, 'sine', 0.12], [1568, 0.08, 0.14, 'sine', 0.1]] },
  // Blowing a kiss (Emotes.js): a little lip smack and a rising "mwah".
  kiss: { noise: [0.05, 2600, 1400, 0.22], notes: [[700, 0.04, 0.22, 'sine', 0.12, 1400]] },
  honk: { notes: [[220, 0, 0.3, 'sawtooth', 0.15], [277, 0, 0.3, 'sawtooth', 0.12], [220, 0.35, 0.45, 'sawtooth', 0.15], [277, 0.35, 0.45, 'sawtooth', 0.12]] },
}

class AudioEngine {
  constructor() {
    this.ctx = null
    this.ambientStarted = false
    this._sfx = {} // name -> decoded takes
    this._sfxLoading = {}
    this._rainBuffer = null
    this._snowBuffer = null
    this.sfxVolume = 1
    this.ambientVolume = 1
    this.zombieVolume = 1
    this.positionalAudioEnabled = true
    // Settings > Audio extras (2026-11-11, MoreSettings.js): music, menu
    // sounds, footsteps and guns each get a slider; mono, ducking and
    // sound subtitles (onCaption) hang off here too.
    this.musicVolume = 1
    this.uiVolume = 0.5
    this.footstepVolume = 1
    this.weaponVolume = 1
    this.mono = false
    this.duck = 1
    this.onCaption = null
  }

  init() {
    if (this.ctx) return
    const Ctx = window.AudioContext || window.webkitAudioContext
    this.ctx = new Ctx()
    this.sfxGain = this.ctx.createGain()
    this.sfxGain.gain.value = this.sfxVolume
    // Everything ends here before the speakers: Mono Audio squashes this
    // one node to one channel, so both ears hear every sound.
    this.outGain = this.ctx.createGain()
    this.outGain.connect(this.ctx.destination)
    this._applyMono()
    this.sfxGain.connect(this.outGain)
    // Music and the ambience go through duckGain, which drops while
    // zombies are close (Duck Music When Zombies Are Near).
    this.duckGain = this.ctx.createGain()
    this.duckGain.gain.value = this.duck
    this.duckGain.connect(this.outGain)
    // The Music slider's node. Other music (Piano Block, jukebox, Dance-Off,
    // Song Maker...) reaches it through the musicGain getter below, which
    // notes the time so Music That Reacts (ReactiveMusic.js, which uses
    // musicBus directly) can step aside while it plays.
    this.musicBus = this.ctx.createGain()
    this.musicBus.gain.value = this.musicVolume
    this.musicBus.connect(this.duckGain)
    this.uiGain = this.ctx.createGain()
    this.uiGain.gain.value = this.uiVolume
    this.uiGain.connect(this.outGain)
    this.footGain = this.ctx.createGain()
    this.footGain.gain.value = this.footstepVolume
    this.footGain.connect(this.sfxGain)
    this.weaponGain = this.ctx.createGain()
    this.weaponGain.gain.value = this.weaponVolume
    this.weaponGain.connect(this.sfxGain)
    // Separate from sfxGain - only the continuous ambient bed (drone +
    // wind, see startAmbient) routes through here, so it has its own
    // volume slider independent of weapon/UI sound effects. One-shot
    // ambient event sounds (distant creaks/screams) stay on sfxGain -
    // they're closer to immersion stingers than the ambient bed itself.
    this.ambientGain = this.ctx.createGain()
    this.ambientGain.gain.value = this.ambientVolume
    this.ambientGain.connect(this.duckGain)
    // Every zombie sound (moans, bites, deaths)
    // goes through here first: Settings > Audio > Zombie Noises, on top of
    // Sound Effects (2026-10-30).
    this.zombieGain = this.ctx.createGain()
    this.zombieGain.gain.value = this.zombieVolume
    this.zombieGain.connect(this.sfxGain)
    this._preloadSfx()
  }

  // Fetches and decodes one weather loop ('rain' or 'snow') the first time
  // that weather starts (2026-11-24, memory: the 45 s rain loop alone is
  // ~8 MB once decoded, so it no longer loads at startup when it may never
  // rain). It fades in over setWeatherAudio's ramp; _startWeatherSource
  // attaches it as soon as it's decoded.
  _loadWeather(kind) {
    // Data Saver (Settings idea 76): no weather files - rain and snow keep
    // the built-in soft noise.
    if (this.dataSaver || !this.ctx || this._weatherLoading?.[kind]) return
    this._weatherLoading = { ...this._weatherLoading, [kind]: true }
    fetch(kind === 'rain' ? RAIN_AMBIENCE_URL : SNOW_AMBIENCE_URL)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('no file'))))
      .then((data) => this.ctx.decodeAudioData(data))
      .then((buffer) => {
        if (kind === 'rain') this._rainBuffer = buffer
        else this._snowBuffer = buffer
        this._startWeatherSource(kind)
      })
      .catch(() => { this._weatherLoading[kind] = false })
  }

  _preloadSfx() {
    for (const name of SFX_EARLY) this._loadSfx(name)
  }

  // Fetches every take of one recorded sound (once). Data Saver: zombies
  // get two takes each, everything else keeps its built-in synth sound.
  _loadSfx(name) {
    if (this._sfxLoading[name] || !SFX[name] || !this.ctx) return
    const zombie = name[0] === 'z'
    if (this.dataSaver && !zombie) return
    this._sfxLoading[name] = true
    const list = this._sfx[name] = []
    const count = this.dataSaver ? Math.min(2, SFX[name]) : SFX[name]
    for (let i = 1; i <= count; i++) {
      fetch(`${SFX_DIR}${name}-${i}.mp3`)
        .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('no file'))))
        .then((data) => this.ctx.decodeAudioData(data))
        .then((buffer) => list.push(buffer))
        .catch(() => {})
    }
  }

  // Plays one random take of a recorded sound. False when it isn't loaded
  // yet (starts loading it) so the caller can play its synth backup.
  // opts: out (gain node), gain, rate (pitch), pan (-1..1), len (cut
  // short, seconds), jitter (random pitch wobble so repeats differ).
  _playSfx(name, { out = this.sfxGain, gain = 1, rate = 1, pan = 0, len = 0, jitter = 0.06, at = 0 } = {}) {
    if (!this.ctx) return false
    const takes = this._sfx[name]
    if (!takes?.length) { this._loadSfx(name); return false }
    const ctx = this.ctx
    const src = ctx.createBufferSource()
    src.buffer = takes[Math.floor(Math.random() * takes.length)]
    src.playbackRate.value = Math.max(0.3, rate * (1 + (Math.random() * 2 - 1) * jitter))
    const g = ctx.createGain()
    g.gain.value = gain
    const now = ctx.currentTime + at
    if (len) {
      g.gain.setValueAtTime(gain, now + len * 0.7)
      g.gain.linearRampToValueAtTime(0.0001, now + len)
    }
    let node = src.connect(g)
    if (pan && this.positionalAudioEnabled && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner()
      p.pan.value = Math.max(-1, Math.min(1, pan))
      node = node.connect(p)
    }
    node.connect(out || this.sfxGain)
    src.start(now)
    if (len) src.stop(now + len + 0.02)
    return true
  }

  // Zombie voices: same as before (a random take, slight pitch wobble,
  // bigger zombies deeper) but from the newer recordings.
  _playZombieSample(pool, gain, pitchMult = 1, pan = 0) {
    const name = { moan: 'zmoan', attack: 'zattack', death: 'zdeath' }[pool]
    return this._playSfx(name, { out: this.zombieGain, gain, rate: pitchMult * (pool === 'death' ? 0.85 : 1), pan, jitter: 0.1 })
  }

  // A zombie's snarl as it bites you.
  playZombieAttack(scale = 1, pan = 0) {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    if (now - (this._lastBiteAt || 0) < 0.6) return
    this._lastBiteAt = now
    if (!this.scary()) return sillyBite(this.ctx, this.zombieGain, this._pan(pan), this._pitchForScale(scale), this._takes('zattack'))
    this._playZombieSample('attack', 0.55, this._pitchForScale(scale), pan)
  }

  // Zombies sound silly (SillyVoices.js) unless this says so - the story
  // (BuildSurvival sets it).
  scary() {
    return false
  }

  _pan(pan) {
    return this.positionalAudioEnabled ? pan : 0
  }

  // A recorded sound's loaded takes (starts loading them if there are none).
  _takes(name) {
    if (!this._sfx[name]?.length) this._loadSfx(name)
    return this._sfx[name]
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume()
  }

  // Suspends the whole AudioContext - music and every SFX voice route
  // through it, so this silences everything in one call instead of tracking
  // down each sound source individually. resume() undoes it.
  pause() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend()
  }

  // `suppressed` (Coin Shop attachment, see WeaponSystem.applyAttachment)
  // shortens the crack, pulls the tone up into a duller "pfft" register
  // instead of the sharp bandpass bark, and drops both layers' gain hard -
  // still audible up close, not the room-filling crack of an unsuppressed
  // shot.
  playShot(weaponId, suppressed = false) {
    if (!this.ctx) return
    const gun = GUN_SOUNDS[weaponId] || GUN_SOUNDS.pistol
    const muffle = suppressed || weaponId === 'suppressedsmg'
    if (this._playSfx(gun[0], { out: this.weaponGain, rate: gun[1] * (muffle ? 1.35 : 1), gain: gun[2] * (muffle ? 0.3 : 1), len: suppressed ? 0.12 : gun[3] || 0, jitter: 0.04 })) return
    const preset = SHOT_PRESETS[weaponId] || SHOT_PRESETS.pistol
    const ctx = this.ctx
    const now = ctx.currentTime
    const duration = suppressed ? preset.duration * 0.5 : preset.duration
    const gain = suppressed ? preset.gain * 0.35 : preset.gain
    const toneFreq = suppressed ? preset.toneFreq * 1.6 : preset.toneFreq
    const toneQ = suppressed ? preset.toneQ * 2 : preset.toneQ

    // Crack: filtered noise burst.
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

    const noise = ctx.createBufferSource()
    noise.buffer = noiseBuffer

    const bandpass = ctx.createBiquadFilter()
    bandpass.type = 'bandpass'
    bandpass.frequency.value = toneFreq
    bandpass.Q.value = toneQ

    const noiseGain = ctx.createGain()
    noiseGain.gain.setValueAtTime(gain, now)
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration)

    noise.connect(bandpass).connect(noiseGain).connect(this.weaponGain || this.sfxGain)
    noise.start(now)
    noise.stop(now + duration)

    // Thump: low-frequency punch for weight - skipped when suppressed,
    // since a suppressor kills most of the low-end body along with the bark.
    if (!suppressed) {
      const thump = ctx.createOscillator()
      thump.type = 'triangle'
      thump.frequency.setValueAtTime(preset.thumpFreq, now)
      thump.frequency.exponentialRampToValueAtTime(preset.thumpFreq * 0.5, now + 0.08)

      const thumpGain = ctx.createGain()
      thumpGain.gain.setValueAtTime(preset.gain * 0.8, now)
      thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1)

      thump.connect(thumpGain).connect(this.weaponGain || this.sfxGain)
      thump.start(now)
      thump.stop(now + 0.1)
    }
  }

  // Reload - two short mechanical clacks (mag out, mag in) rather than a
  // hand-tuned preset per weapon (14 of them, vs. playShot's 3) - pitch
  // and spacing derive from stats every weapon already has (magSize,
  // reloadTime), so a heavy weapon with a big mag (minigun, rocket) reads
  // as a slower, deeper mechanism than a snappy pistol reload, without
  // needing to author a table by hand.
  playReload(weapon) {
    if (!this.ctx) return
    {
      const big = Math.max(0.75, Math.min(1.2, 8 / (weapon.magSize || 8) + 0.5))
      const gap = Math.max(0.2, Math.min(0.8, (weapon.reloadTime || 1.5) * 0.45))
      const out = this.weaponGain
      if (this._playSfx('reload_out', { out, rate: big, gain: 0.7 })) {
        this._playSfx('reload_in', { out, rate: big, gain: 0.8, at: gap })
        this._playSfx('cock', { out, rate: big, gain: 0.6, at: gap + 0.25 })
        return
      }
    }
    const ctx = this.ctx
    const now = ctx.currentTime
    // Bigger mags -> lower-pitched, slightly longer clacks (a bigger
    // piece of metal). Clamped so an absurd magSize/reloadTime can't push
    // this into an inaudible sub-bass thud or a silent dog-whistle click.
    const sizeFactor = Math.max(0.6, Math.min(1.6, 8 / (weapon.magSize || 8)))
    const clackFreq = 900 * sizeFactor
    const clackDuration = 0.05 * sizeFactor
    // Spacing between the two clacks scales with the weapon's own
    // reloadTime (bounded so a very slow weapon - AWP, rocket - doesn't
    // leave an awkwardly long silent gap) instead of a fixed delay.
    const gap = Math.max(0.12, Math.min(0.5, (weapon.reloadTime || 1.5) * 0.35))

    const playClack = (t, freq, gain) => {
      const noiseBuffer = ctx.createBuffer(1, Math.max(1, ctx.sampleRate * clackDuration), ctx.sampleRate)
      const data = noiseBuffer.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      const noise = ctx.createBufferSource()
      noise.buffer = noiseBuffer
      const bandpass = ctx.createBiquadFilter()
      bandpass.type = 'bandpass'
      bandpass.frequency.value = freq
      bandpass.Q.value = 3.5
      const noiseGain = ctx.createGain()
      noiseGain.gain.setValueAtTime(gain, t)
      noiseGain.gain.exponentialRampToValueAtTime(0.001, t + clackDuration)
      noise.connect(bandpass).connect(noiseGain).connect(this.weaponGain || this.sfxGain)
      noise.start(t)
      noise.stop(t + clackDuration)
    }

    playClack(now, clackFreq, 0.3) // mag out
    playClack(now + gap, clackFreq * 1.15, 0.32) // mag in, a touch higher/sharper
  }

  // Blade whoosh for the melee swing.
  playMelee() {
    if (!this.ctx) return
    if (this._playSfx('swing', { out: this.weaponGain, gain: 0.7, jitter: 0.12 })) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const duration = 0.16

    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

    const noise = ctx.createBufferSource()
    noise.buffer = noiseBuffer

    const bandpass = ctx.createBiquadFilter()
    bandpass.type = 'bandpass'
    bandpass.frequency.setValueAtTime(2200, now)
    bandpass.frequency.exponentialRampToValueAtTime(600, now + duration)
    bandpass.Q.value = 0.9

    const noiseGain = ctx.createGain()
    noiseGain.gain.setValueAtTime(0.35, now)
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration)

    noise.connect(bandpass).connect(noiseGain).connect(this.weaponGain || this.sfxGain)
    noise.start(now)
    noise.stop(now + duration)
  }

  // Player hurt grunt - the player had no voice at all before this (only
  // the damage-flash visual + zombie snarl SFX cued a hit landing). Same
  // filtered-noise synthesis technique as playMelee above, just a lower,
  // shorter, downward-swept "oof" instead of a swing whoosh.
  playPlayerHurt() {
    if (!this.ctx) return
    const t0 = this.ctx.currentTime
    // Several hits at once (a crowd biting) make one grunt, not a pile-up.
    if (t0 - (this._lastHurtAt || 0) < 0.35 && this._sfx.hurt?.length) return
    this._lastHurtAt = t0
    this._playSfx('hit_kill', { gain: 0.45, rate: 0.85 })
    if (this._playSfx('hurt', { gain: 0.55, jitter: 0.12 })) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const duration = 0.22

    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

    const noise = ctx.createBufferSource()
    noise.buffer = noiseBuffer

    const bandpass = ctx.createBiquadFilter()
    bandpass.type = 'bandpass'
    bandpass.frequency.setValueAtTime(420, now)
    bandpass.frequency.exponentialRampToValueAtTime(140, now + duration)
    bandpass.Q.value = 1.1

    const noiseGain = ctx.createGain()
    noiseGain.gain.setValueAtTime(0.3, now)
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration)

    noise.connect(bandpass).connect(noiseGain).connect(this.sfxGain)
    noise.start(now)
    noise.stop(now + duration)
  }

  // Low-health tension cue: a "lub-dub" double thump (~1.6s cadence).
  playHeartbeat() {
    this._caption('heartbeat', 0)
    if (!this.ctx) return
    if (this._playSfx('heart', { gain: 0.8, jitter: 0 })) return
    const ctx = this.ctx
    const now = ctx.currentTime

    const beat = (delay, freq, gainAmount) => {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + delay)
      osc.frequency.exponentialRampToValueAtTime(freq * 0.6, now + delay + 0.12)

      const gain = ctx.createGain()
      gain.gain.setValueAtTime(gainAmount, now + delay)
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.16)

      osc.connect(gain).connect(this.sfxGain)
      osc.start(now + delay)
      osc.stop(now + delay + 0.16)
    }

    beat(0, 70, 0.5)
    beat(0.18, 60, 0.4)
  }

  // Dry mechanical double-click for critically low ammo - deliberately not
  // another heartbeat (that's low health's cue, see playHeartbeat above) so
  // the two tension states read as distinct problems at a glance/listen
  // instead of blurring into one generic "danger" sound.
  playLowAmmoTick() {
    if (!this.ctx) return
    if (this._playSfx('ammo_tick', { gain: 0.6 })) {
      this._playSfx('ammo_tick', { gain: 0.5, at: 0.09 })
      return
    }
    const ctx = this.ctx
    const now = ctx.currentTime

    const click = (delay) => {
      const duration = 0.05
      const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate)
      const data = noiseBuffer.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

      const noise = ctx.createBufferSource()
      noise.buffer = noiseBuffer

      const bandpass = ctx.createBiquadFilter()
      bandpass.type = 'bandpass'
      bandpass.frequency.value = 2600
      bandpass.Q.value = 8

      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.3, now + delay)
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + duration)

      noise.connect(bandpass).connect(gain).connect(this.sfxGain)
      noise.start(now + delay)
      noise.stop(now + delay + duration)
    }

    click(0)
    click(0.09)
  }

  // Lightning in a storm (BuildWeather.js): a bright crack
  // followed by a rolling low rumble.
  // opts (2026-10-30, lightning up in the sky): gain (0..1, far strikes
  // are quieter), soft (a flash inside the clouds - no crack, just a long
  // low roll).
  playThunder(opts = {}) {
    this._caption('thunder', 0)
    if (!this.ctx) return
    {
      const loud = opts.gain ?? 1
      if (this._playSfx('thunder', { gain: (opts.soft ? 0.35 : 0.5 + 0.5 * loud) * loud, rate: opts.soft ? 0.7 : 1 - (1 - loud) * 0.25, jitter: 0.08 })) return
    }
    const ctx = this.ctx
    const now = ctx.currentTime
    const loud = opts.gain ?? 1
    const crackDuration = opts.soft ? 0.01 : 0.25
    const rumbleDuration = opts.soft ? 3.2 : 1.6 + (1 - loud) * 1.6

    const crackBuffer = ctx.createBuffer(1, ctx.sampleRate * crackDuration, ctx.sampleRate)
    const crackData = crackBuffer.getChannelData(0)
    for (let i = 0; i < crackData.length; i++) crackData[i] = Math.random() * 2 - 1
    const crack = ctx.createBufferSource()
    crack.buffer = crackBuffer
    const crackFilter = ctx.createBiquadFilter()
    crackFilter.type = 'highpass'
    crackFilter.frequency.value = 800
    const crackGain = ctx.createGain()
    crackGain.gain.setValueAtTime(opts.soft ? 0.0001 : 0.6 * loud * loud, now)
    crackGain.gain.exponentialRampToValueAtTime(0.0001, now + crackDuration)
    crack.connect(crackFilter).connect(crackGain).connect(this.sfxGain)
    crack.start(now)
    crack.stop(now + crackDuration)

    const rumbleBuffer = ctx.createBuffer(1, ctx.sampleRate * rumbleDuration, ctx.sampleRate)
    const rumbleData = rumbleBuffer.getChannelData(0)
    for (let i = 0; i < rumbleData.length; i++) rumbleData[i] = Math.random() * 2 - 1
    const rumble = ctx.createBufferSource()
    rumble.buffer = rumbleBuffer
    const rumbleFilter = ctx.createBiquadFilter()
    rumbleFilter.type = 'lowpass'
    rumbleFilter.frequency.value = opts.soft ? 140 : 220 - (1 - loud) * 90
    const rumbleGain = ctx.createGain()
    rumbleGain.gain.setValueAtTime(0.0001, now)
    rumbleGain.gain.linearRampToValueAtTime(0.35 * (opts.soft ? 0.45 : 0.4 + 0.6 * loud), now + (opts.soft ? 0.6 : 0.1))
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + rumbleDuration)
    rumble.connect(rumbleFilter).connect(rumbleGain).connect(this.sfxGain)
    rumble.start(now)
    rumble.stop(now + rumbleDuration)
  }

  // Low boom for the exploder zombie's detonation.
  playExplosion() {
    this._caption('explosion', 0)
    if (!this.ctx) return
    if (this._playSfx('explosion', { gain: 0.9, jitter: 0.1 })) {
      this._playSfx('explosion_crunch', { gain: 0.5, rate: 0.8 })
      return
    }
    const ctx = this.ctx
    const now = ctx.currentTime
    const duration = 0.6

    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

    const noise = ctx.createBufferSource()
    noise.buffer = noiseBuffer

    const lowpass = ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.setValueAtTime(1800, now)
    lowpass.frequency.exponentialRampToValueAtTime(140, now + duration)

    const noiseGain = ctx.createGain()
    noiseGain.gain.setValueAtTime(0.8, now)
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration)

    noise.connect(lowpass).connect(noiseGain).connect(this.sfxGain)
    noise.start(now)
    noise.stop(now + duration)

    const thump = ctx.createOscillator()
    thump.type = 'sine'
    thump.frequency.setValueAtTime(120, now)
    thump.frequency.exponentialRampToValueAtTime(30, now + 0.35)

    const thumpGain = ctx.createGain()
    thumpGain.gain.setValueAtTime(0.9, now)
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4)

    thump.connect(thumpGain).connect(this.sfxGain)
    thump.start(now)
    thump.stop(now + 0.4)
  }

  // Map Editor's Try Map windows: a short, sharp tick when a shot cracks
  // the glass, and a bright shatter with tinkling bits when it breaks.
  _glassNoise(duration, freq, gain, now) {
    const ctx = this.ctx
    const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * duration)), ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const noise = ctx.createBufferSource()
    noise.buffer = buffer
    const highpass = ctx.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.value = freq
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + duration)
    noise.connect(highpass).connect(g).connect(this.sfxGain)
    noise.start(now)
    noise.stop(now + duration)
  }

  _glassTink(freq, at, gain) {
    const ctx = this.ctx
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, at)
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain, at)
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.12)
    osc.connect(g).connect(this.sfxGain)
    osc.start(at)
    osc.stop(at + 0.12)
  }

  playGlassCrack() {
    if (!this.ctx) return
    if (this._playSfx('glass_crack', { gain: 0.6 })) return
    const now = this.ctx.currentTime
    this._glassNoise(0.08, 3200, 0.5, now)
    this._glassTink(2600 + Math.random() * 600, now, 0.12)
  }

  playGlassBreak() {
    this._caption('glass', 0)
    if (!this.ctx) return
    if (this._playSfx('glass_break', { gain: 0.7 })) return
    const now = this.ctx.currentTime
    this._glassNoise(0.45, 2200, 0.7, now)
    for (let i = 0; i < 7; i++) this._glassTink(2400 + Math.random() * 3000, now + 0.03 + Math.random() * 0.35, 0.06 + Math.random() * 0.06)
  }

  // Vocal variety by size (the zombie's scale, also used for its visual
  // size) - bigger zombies get a deeper voice, smaller ones a higher
  // one, out of the SAME sample pool (no new audio assets needed).
  // Clamped so even a titan (scale 3.4) or feral dog (scale 0.55) still
  // reads as a recognizable moan, not a chipmunk or a demon.
  _pitchForScale(scale) {
    if (!scale) return 1
    return Math.max(0.65, Math.min(1.4, 1 / Math.pow(scale, 0.4)))
  }

  // Low, mournful groan for ambient zombie presence (not an attack cue).
  // Uses a triangle tone (not sawtooth) through vowel-like formant filters
  // so it reads as a vocal "aaahh" rather than a buzzy raspberry.
  playZombieMoan(scale, pan = 0) {
    this._caption('growl', pan)
    if (!this.ctx) return
    if (!this.scary()) return sillyMoan(this.ctx, this.zombieGain, this._pan(pan), this._pitchForScale(scale), this._takes('zmoan'))
    if (this._playZombieSample('moan', 0.45, this._pitchForScale(scale), pan)) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const duration = 1.4 + Math.random() * 0.8
    const baseFreq = 100 + Math.random() * 40

    const moan = ctx.createOscillator()
    moan.type = 'triangle'
    moan.frequency.setValueAtTime(baseFreq, now)
    moan.frequency.linearRampToValueAtTime(baseFreq * 0.8, now + duration * 0.6)
    moan.frequency.linearRampToValueAtTime(baseFreq * 0.68, now + duration)

    const vibrato = ctx.createOscillator()
    vibrato.frequency.value = 4.5
    const vibratoGain = ctx.createGain()
    vibratoGain.gain.value = 3
    vibrato.connect(vibratoGain).connect(moan.frequency)
    vibrato.start(now)
    vibrato.stop(now + duration)

    const formant1 = ctx.createBiquadFilter()
    formant1.type = 'bandpass'
    formant1.frequency.value = 650
    formant1.Q.value = 3

    const formant2 = ctx.createBiquadFilter()
    formant2.type = 'bandpass'
    formant2.frequency.value = 1100
    formant2.Q.value = 2

    const moanGain = ctx.createGain()
    moanGain.gain.setValueAtTime(0.001, now)
    moanGain.gain.linearRampToValueAtTime(0.2, now + duration * 0.25)
    moanGain.gain.linearRampToValueAtTime(0.001, now + duration)

    moan.connect(formant1)
    moan.connect(formant2)
    formant1.connect(moanGain)
    formant2.connect(moanGain)
    moanGain.connect(this.zombieGain)
    moan.start(now)
    moan.stop(now + duration)

    // Breathy noise layer under the tone for a rasping, vocal texture.
    const breathBuffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate)
    const breathData = breathBuffer.getChannelData(0)
    for (let i = 0; i < breathData.length; i++) breathData[i] = Math.random() * 2 - 1

    const breath = ctx.createBufferSource()
    breath.buffer = breathBuffer

    const breathFilter = ctx.createBiquadFilter()
    breathFilter.type = 'bandpass'
    breathFilter.frequency.value = 800
    breathFilter.Q.value = 1.2

    const breathGain = ctx.createGain()
    breathGain.gain.setValueAtTime(0.001, now)
    breathGain.gain.linearRampToValueAtTime(0.035, now + duration * 0.3)
    breathGain.gain.linearRampToValueAtTime(0.001, now + duration)

    breath.connect(breathFilter).connect(breathGain).connect(this.zombieGain)
    breath.start(now)
    breath.stop(now + duration)
  }

  // Short death rattle when a zombie is killed (not used for the exploder,
  // which has its own detonation sound).
  playZombieDeath(scale, pan = 0) {
    this._caption('zombieDeath', pan)
    if (!this.ctx) return
    if (!this.scary()) return sillyDeath(this.ctx, this.zombieGain, this._pan(pan), this._pitchForScale(scale), this._takes('zdeath'))
    if (this._playZombieSample('death', 0.5, this._pitchForScale(scale), pan)) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const duration = 0.5

    // Gurgling rattle: filtered noise with a falling resonant sweep, not a
    // sustained low tone (which reads as a buzz rather than a death rattle).
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate)
    const noiseData = noiseBuffer.getChannelData(0)
    for (let i = 0; i < noiseData.length; i++) noiseData[i] = Math.random() * 2 - 1

    const rattle = ctx.createBufferSource()
    rattle.buffer = noiseBuffer

    const bandpass = ctx.createBiquadFilter()
    bandpass.type = 'bandpass'
    bandpass.frequency.setValueAtTime(420, now)
    bandpass.frequency.exponentialRampToValueAtTime(140, now + duration)
    bandpass.Q.value = 3.5

    const rattleGain = ctx.createGain()
    rattleGain.gain.setValueAtTime(0.28, now)
    rattleGain.gain.exponentialRampToValueAtTime(0.001, now + duration)

    rattle.connect(bandpass).connect(rattleGain).connect(this.zombieGain)
    rattle.start(now)
    rattle.stop(now + duration)
  }

  // A shot landing on a zombie (2026-10-31, "juicy core": "a few
  // different hit sounds"). kind: 'body' (one of three thuds, picked at
  // random so a burst doesn't repeat), 'head' (a bright ping on top) or
  // 'kill' (a heavier crunch).
  playHit(kind = 'body') {
    if (!this.ctx) return
    if (this._playSfx(kind === 'kill' ? 'hit_kill' : 'hit_body', { gain: kind === 'kill' ? 0.75 : 0.55, jitter: 0.12 })) {
      if (kind === 'head') this._playSfx('hit_head', { gain: 0.45, rate: 1.3 })
      return
    }
    const ctx = this.ctx
    const now = ctx.currentTime
    const THUDS = [[210, 0.07], [160, 0.09], [260, 0.06]]
    const [hz, len] = kind === 'kill' ? [120, 0.16] : THUDS[Math.floor(Math.random() * THUDS.length)]
    // A short body thump: noise through a low band, a quick drop.
    const n = Math.max(1, Math.floor(ctx.sampleRate * len))
    const buf = ctx.createBuffer(1, n, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n)
    const src = ctx.createBufferSource()
    src.buffer = buf
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.setValueAtTime(hz * 4, now)
    band.frequency.exponentialRampToValueAtTime(hz, now + len)
    band.Q.value = 1.4
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(kind === 'kill' ? 0.5 : 0.32, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + len)
    src.connect(band).connect(gain).connect(this.sfxGain)
    src.start(now)
    src.stop(now + len)
    if (kind === 'body') return
    // The ping (headshot) or the crunch's low knock (kill).
    const osc = ctx.createOscillator()
    osc.type = kind === 'head' ? 'triangle' : 'square'
    osc.frequency.setValueAtTime(kind === 'head' ? 1650 : 140, now)
    osc.frequency.exponentialRampToValueAtTime(kind === 'head' ? 1250 : 55, now + 0.12)
    const og = ctx.createGain()
    og.gain.setValueAtTime(kind === 'head' ? 0.16 : 0.12, now)
    og.gain.exponentialRampToValueAtTime(0.001, now + (kind === 'head' ? 0.18 : 0.14))
    osc.connect(og).connect(this.sfxGain)
    osc.start(now)
    osc.stop(now + 0.2)
  }

  // Dawn birdsong (2026-11-09): a short phrase of chirps from one bird - a
  // few quick whistles sliding up or down. BuildSky plays a handful of
  // these, from different "birds", for about a minute at sunrise.
  playBirdChirp(pan = 0) {
    if (!this.ctx) return
    const ctx = this.ctx
    let t = ctx.currentTime + 0.02
    const base = 2600 + Math.random() * 1800
    const notes = 2 + Math.floor(Math.random() * 5)
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null
    if (panner) {
      panner.pan.value = Math.max(-1, Math.min(1, pan))
      panner.connect(this.sfxGain)
    }
    const out = panner || this.sfxGain
    const rise = Math.random() < 0.5
    for (let i = 0; i < notes; i++) {
      const len = 0.06 + Math.random() * 0.08
      const f = base * (0.85 + Math.random() * 0.3)
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(rise ? f * 0.75 : f * 1.2, t)
      osc.frequency.exponentialRampToValueAtTime(rise ? f * 1.2 : f * 0.75, t + len)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.035, t + len * 0.25)
      g.gain.exponentialRampToValueAtTime(0.0001, t + len)
      osc.connect(g).connect(out)
      osc.start(t)
      osc.stop(t + len + 0.02)
      t += len + 0.03 + Math.random() * 0.06
    }
  }

  // Distant metallic creak/groan — implies the city settling, not a threat.
  playDistantCreak() {
    if (!this.ctx) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const duration = 1.4 + Math.random() * 1.2

    const creak = ctx.createOscillator()
    creak.type = 'triangle'
    const startFreq = 220 + Math.random() * 180
    creak.frequency.setValueAtTime(startFreq, now)
    creak.frequency.linearRampToValueAtTime(startFreq * (0.6 + Math.random() * 0.3), now + duration)

    const bandpass = ctx.createBiquadFilter()
    bandpass.type = 'bandpass'
    bandpass.frequency.value = startFreq
    bandpass.Q.value = 8

    const creakGain = ctx.createGain()
    creakGain.gain.setValueAtTime(0.001, now)
    creakGain.gain.linearRampToValueAtTime(0.05, now + duration * 0.3)
    creakGain.gain.linearRampToValueAtTime(0.001, now + duration)

    creak.connect(bandpass).connect(creakGain).connect(this.sfxGain)
    creak.start(now)
    creak.stop(now + duration)
  }

  // Faint, muffled distant scream — implies you're not alone out there.
  playDistantScream() {
    if (!this.ctx) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const duration = 0.9 + Math.random() * 0.4

    const scream = ctx.createOscillator()
    scream.type = 'sawtooth'
    const peakFreq = 500 + Math.random() * 250
    scream.frequency.setValueAtTime(peakFreq * 0.5, now)
    scream.frequency.linearRampToValueAtTime(peakFreq, now + duration * 0.3)
    scream.frequency.exponentialRampToValueAtTime(peakFreq * 0.4, now + duration)

    const lowpass = ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = 900 // muffled, "far away" quality

    const screamGain = ctx.createGain()
    screamGain.gain.setValueAtTime(0.001, now)
    screamGain.gain.linearRampToValueAtTime(0.09, now + duration * 0.25)
    screamGain.gain.linearRampToValueAtTime(0.001, now + duration)

    scream.connect(lowpass).connect(screamGain).connect(this.sfxGain)
    scream.start(now)
    scream.stop(now + duration)
  }

  // A cargo plane passing over (a supply drop, WorldEvents.js): a low
  // propeller drone that swells and fades over a few seconds.
  playPlaneFlyby() {
    if (!this.ctx) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const duration = 7
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.08, now + duration * 0.5)
    gain.gain.linearRampToValueAtTime(0.001, now + duration)
    const low = ctx.createBiquadFilter()
    low.type = 'lowpass'
    low.frequency.value = 420
    low.connect(gain).connect(this.sfxGain)
    for (const f of [72, 75.5]) {
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(f * 1.06, now)
      osc.frequency.linearRampToValueAtTime(f * 0.94, now + duration)
      osc.connect(low)
      osc.start(now)
      osc.stop(now + duration)
    }
  }

  // A screamer's scream (ZombieTricks.js): close and loud, unlike the
  // muffled distant one above - a rising shriek over a raspy noise burst.
  // A spitter's glob of acid leaving its mouth (ZombieTricks.js).
  playSpit(pan = 0) {
    if (!this.ctx) return
    this._playSfx('sp_pop', { out: this.zombieGain, gain: 0.7, rate: 0.55, pan, jitter: 0.08 })
  }

  // Acid splatting down; burn: a quieter sizzle while you stand in it.
  playAcidSplat(pan = 0, burn = false) {
    if (!this.ctx) return
    this._playSfx('sp_thud', { gain: burn ? 0.25 : 0.5, rate: burn ? 1.8 : 1.4, pan, jitter: 0.1 })
  }

  // A burrower bursting up out of the ground (ZombieTricks.js): a deep
  // thump; dig: the soft scrape of it tunnelling along.
  playBurrow(pan = 0, dig = false) {
    if (!this.ctx) return
    this._playSfx('sp_thud', { out: this.zombieGain, gain: dig ? 0.22 : 0.85, rate: dig ? 0.45 : 0.6, pan, jitter: 0.12 })
  }

  playZombieScream(pan = 0) {
    this._caption('scream', pan)
    if (!this.ctx) return
    if (this._playSfx('zattack', { out: this.zombieGain, gain: 0.8, rate: 1.35, pan, jitter: 0.05 })) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const duration = 1.3
    const out = ctx.createStereoPanner ? ctx.createStereoPanner() : null
    if (out) {
      out.pan.value = Math.max(-1, Math.min(1, pan))
      out.connect(this.sfxGain)
    }
    const dest = out || this.sfxGain
    for (const [type, f, g] of [['sawtooth', 700, 0.12], ['square', 1050, 0.05]]) {
      const osc = ctx.createOscillator()
      osc.type = type
      osc.frequency.setValueAtTime(f * 0.6, now)
      osc.frequency.linearRampToValueAtTime(f, now + 0.25)
      // A wavering shriek.
      for (let i = 1; i < 8; i++) osc.frequency.linearRampToValueAtTime(f * (i % 2 ? 1.08 : 0.95), now + 0.25 + i * 0.1)
      osc.frequency.exponentialRampToValueAtTime(f * 0.45, now + duration)
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.linearRampToValueAtTime(g, now + 0.15)
      gain.gain.setValueAtTime(g, now + duration * 0.7)
      gain.gain.linearRampToValueAtTime(0.001, now + duration)
      osc.connect(gain).connect(dest)
      osc.start(now)
      osc.stop(now + duration)
    }
    // Rasp: a short burst of filtered noise.
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const noise = ctx.createBufferSource()
    noise.buffer = buf
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 1800
    const ng = ctx.createGain()
    ng.gain.setValueAtTime(0.06, now)
    ng.gain.linearRampToValueAtTime(0.001, now + duration)
    noise.connect(band).connect(ng).connect(dest)
    noise.start(now)
  }

  // Ambient audio storytelling (batch 8 feature) - a garbled radio
  // transmission drifting by, distinct from the wordless creak/scream above:
  // white-noise "static" with a bandpass sweep and choppy on/off gating
  // (implying cut-off speech) rather than a single tonal cue. No actual
  // words - genuinely synthesizing intelligible speech is out of scope for
  // this project's oscillator-based SFX, so this leans into "barely
  // readable transmission" rather than faking clarity it can't deliver.
  playRadioChatter() {
    if (!this.ctx) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const duration = 1.8 + Math.random() * 1.4

    const bufferSize = ctx.sampleRate * duration
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1
    const noise = ctx.createBufferSource()
    noise.buffer = buffer

    const bandpass = ctx.createBiquadFilter()
    bandpass.type = 'bandpass'
    bandpass.frequency.setValueAtTime(1400, now)
    bandpass.frequency.linearRampToValueAtTime(2200, now + duration)
    bandpass.Q.value = 3

    // Choppy gating - a handful of on/off gain steps across the duration,
    // reading as cut-off, garbled transmission rather than a clean tone.
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, now)
    let t = now
    const stepCount = 5 + Math.floor(Math.random() * 4)
    for (let i = 0; i < stepCount; i++) {
      const on = Math.random() < 0.7
      gain.gain.setValueAtTime(on ? 0.05 + Math.random() * 0.03 : 0, t)
      t += duration / stepCount
    }
    gain.gain.linearRampToValueAtTime(0.0001, now + duration)

    noise.connect(bandpass).connect(gain).connect(this.sfxGain)
    noise.start(now)
    noise.stop(now + duration)
  }

  // Self-scheduling loop of random distant creaks/screams/radio chatter,
  // layered under the constant drone/wind for a city that never quite
  // feels empty.
  _scheduleAmbientScare() {
    const delay = 14000 + Math.random() * 22000
    setTimeout(() => {
      if (!this.ambientStarted) return
      // Only while the world's bed is on (not on the homepage).
      if (!this._bedOn) return this._scheduleAmbientScare()
      const roll = Math.random()
      if (roll < 0.45) this.playDistantCreak()
      else if (roll < 0.75) this.playDistantScream()
      else this.playRadioChatter()
      this._scheduleAmbientScare()
    }, delay)
  }

  // Continuous low drone + wind hiss for background dread. Call once.
  startAmbient() {
    if (!this.ctx || this.ambientStarted) return
    this.ambientStarted = true
    const ctx = this.ctx
    const now = ctx.currentTime

    // Directional zombie presence (see updateZombiePresence, called
    // about 10 times a second from AmbientCues.js) - both the constant base drone below and
    // the density-scaled boost route through this shared panner, so a
    // nearby horde shifts the whole ambient bed toward its direction
    // instead of needing a second, competing drone system.
    // The drone + wind (not rain/snow) go through bedGain, so
    // setAmbientBed can fade them out on the homepage and back in the world.
    const bedGain = ctx.createGain()
    bedGain.gain.value = this._bedOn ? 1 : 0
    bedGain.connect(this.ambientGain)
    this._bedGain = bedGain

    const dronePanner = ctx.createStereoPanner()
    dronePanner.connect(bedGain)

    const droneGain = ctx.createGain()
    droneGain.gain.value = 0.065
    droneGain.connect(dronePanner)

    const drone1 = ctx.createOscillator()
    drone1.type = 'sine'
    drone1.frequency.value = 54
    drone1.connect(droneGain)
    drone1.start(now)

    const drone2 = ctx.createOscillator()
    drone2.type = 'sine'
    drone2.frequency.value = 57.5
    drone2.connect(droneGain)
    drone2.start(now)

    const presenceGain = ctx.createGain()
    presenceGain.gain.value = 0
    presenceGain.connect(dronePanner)
    const presenceOsc = ctx.createOscillator()
    presenceOsc.type = 'sawtooth'
    presenceOsc.frequency.value = 50
    presenceOsc.connect(presenceGain)
    presenceOsc.start(now)
    this._dronePanner = dronePanner
    this._presenceGain = presenceGain

    const windBuffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate)
    const data = windBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

    const wind = ctx.createBufferSource()
    wind.buffer = windBuffer
    wind.loop = true

    const windFilter = ctx.createBiquadFilter()
    windFilter.type = 'lowpass'
    windFilter.frequency.value = 450

    const windGain = ctx.createGain()
    windGain.gain.value = 0.034

    const windLfo = ctx.createOscillator()
    windLfo.frequency.value = 0.06
    const windLfoGain = ctx.createGain()
    windLfoGain.gain.value = 0.012
    windLfo.connect(windLfoGain).connect(windGain.gain)
    windLfo.start(now)

    wind.connect(windFilter).connect(windGain).connect(bedGain)
    wind.start(now)

    // Ambient variety by zone (see updateAmbientZone). Kept as
    // instance refs so that call can smoothly ramp them instead of
    // needing to rebuild the whole ambient graph per transition.
    this._windFilter = windFilter
    this._windGainNode = windGain
    this._ambientIndoorAmount = 0

    // Weather-reactive audio (see setWeatherAudio, called by the Map
    // Editor's weather, BuildWeather.js) - real recorded rain/wind loops now (see
    // RAIN_AMBIENCE_URL/SNOW_AMBIENCE_URL's own comment for why - the
    // previous bandpassed-noise-buffer version read as too thin/quiet to
    // register as actual weather). Gain nodes are created here,
    // unconditionally, so setWeatherAudio always has something to ramp;
    // the real BufferSource gets attached to each whenever its buffer
    // finishes decoding (_startWeatherSource, called from both
    // _loadWeather and here in case it's already decoded by now).
    const rainGain = ctx.createGain()
    rainGain.gain.value = 0
    rainGain.connect(this.ambientGain)
    this._rainGainNode = rainGain

    const snowGain = ctx.createGain()
    snowGain.gain.value = 0
    snowGain.connect(this.ambientGain)
    this._snowGainNode = snowGain

    this._startWeatherSource('rain')
    this._startWeatherSource('snow')

    this._scheduleAmbientScare()
  }

  // The world opened (on) or closed (off): starts the drone + wind bed the
  // first time, then fades it in/out. Rain and snow have their own
  // switch (setWeatherAudio). Called from BuildSky.onEnter/onExit.
  setAmbientBed(on) {
    this._bedOn = !!on
    if (on) {
      this.init()
      this.resume()
      this.startAmbient()
    }
    if (!this.ctx || !this._bedGain) return
    this._bedGain.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, on ? 1.2 : 0.4)
  }

  // Attaches the decoded rain/snow buffer to its (already-connected) gain
  // node and starts looped playback - a no-op until the buffer has finished
  // loading, and guarded against running twice for the same kind.
  _startWeatherSource(kind) {
    if (!this.ctx || !this.ambientStarted) return
    const buffer = kind === 'rain' ? this._rainBuffer : this._snowBuffer
    const gainNode = kind === 'rain' ? this._rainGainNode : this._snowGainNode
    if (!buffer || !gainNode || gainNode._sourceStarted) return
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.connect(gainNode)
    source.start(this.ctx.currentTime)
    gainNode._sourceStarted = true
  }

  // Weather-reactive audio mix - ramps the real rain/wind ambience beds
  // in/out (see startAmbient above) and muffles the SFX bus the same way
  // indoor spaces already do (see setIndoorAmount's lowpass idea), so
  // gunfire genuinely sounds duller in a storm instead of weather only
  // being a visual/gameplay-vision effect. Snow's wind bed is a good deal
  // quieter than rain's - matching how the visual weather system already
  // treats snow as calmer than rain (no thunder, less fog) - but it's a
  // real audible layer now, not silence.
  // raining / snowing: true/false, or how hard (0..1) - the weather now
  // eases from one strength to the next (2026-10-30), over `ramp` seconds.
  setWeatherAudio(raining, snowing, ramp = 2) {
    if (!this.ctx || !this._rainGainNode || !this.sfxGain) return
    if (Number(raining) > 0) this._loadWeather('rain')
    if (Number(snowing) > 0) this._loadWeather('snow')
    const now = this.ctx.currentTime
    const targetRainGain = 0.4 * Math.min(1, Number(raining) || 0)
    this._rainGainNode.gain.cancelScheduledValues(now)
    this._rainGainNode.gain.setValueAtTime(this._rainGainNode.gain.value, now)
    this._rainGainNode.gain.linearRampToValueAtTime(targetRainGain, now + ramp)
    if (this._snowGainNode) {
      const targetSnowGain = 0.22 * Math.min(1.6, Number(snowing) || 0)
      this._snowGainNode.gain.cancelScheduledValues(now)
      this._snowGainNode.gain.setValueAtTime(this._snowGainNode.gain.value, now)
      this._snowGainNode.gain.linearRampToValueAtTime(targetSnowGain, now + ramp)
    }
    if (!this._weatherMuffleFilter) {
      const f = this.ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = 22000
      this.sfxGain.disconnect()
      this.sfxGain.connect(f).connect(this.ctx.destination)
      this._weatherMuffleFilter = f
    }
    const targetCutoff = raining ? 22000 - 16800 * Math.min(1, Number(raining)) : snowing ? 9000 : 22000
    this._weatherMuffleFilter.frequency.cancelScheduledValues(now)
    this._weatherMuffleFilter.frequency.setValueAtTime(this._weatherMuffleFilter.frequency.value, now)
    this._weatherMuffleFilter.frequency.linearRampToValueAtTime(targetCutoff, now + ramp)
  }

  // Natural disasters (Disasters.js, 2026-10-30): one looping noise bed
  // whose sound is set by `tone` - 'rumble' (earthquake, eruption, deep
  // and shaking), 'roar' (rushing water, avalanche, a wall of wind),
  // 'crackle' (fire: a hiss with pops) - at `level` (0 = off), eased.
  disasterBed(level, tone = 'rumble') {
    if (!this.ctx || !this.sfxGain) return
    const ctx = this.ctx
    const now = ctx.currentTime
    if (!this._bed) {
      const len = ctx.sampleRate * 4
      const buf = ctx.createBuffer(1, len, ctx.sampleRate)
      const d = buf.getChannelData(0)
      // Brown-ish noise (deep) with sparse clicks mixed in for fire pops.
      let last = 0
      for (let i = 0; i < len; i++) {
        last = (last + (Math.random() * 2 - 1) * 0.08) * 0.985
        d[i] = last * 3 + (Math.random() < 0.0009 ? (Math.random() * 2 - 1) * 0.9 : 0)
      }
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.loop = true
      const filter = ctx.createBiquadFilter()
      const gain = ctx.createGain()
      gain.gain.value = 0
      // A slow wobble on the level so a rumble swells and shakes.
      const lfo = ctx.createOscillator()
      const lfoGain = ctx.createGain()
      lfo.frequency.value = 0.7
      lfoGain.gain.value = 0
      lfo.connect(lfoGain).connect(gain.gain)
      src.connect(filter).connect(gain).connect(this.sfxGain)
      src.start()
      lfo.start()
      this._bed = { filter, gain, lfoGain, lfo }
    }
    const b = this._bed
    const shape = { rumble: ['lowpass', 120, 0.7], roar: ['lowpass', 900, 0.15], crackle: ['highpass', 1400, 0.35] }[tone] || ['lowpass', 120, 0.7]
    b.filter.type = shape[0]
    b.filter.frequency.setTargetAtTime(shape[1], now, 0.3)
    b.lfo.frequency.setTargetAtTime(tone === 'crackle' ? 3.1 : 0.7, now, 0.3)
    const g = Math.max(0, Math.min(1, level)) * (tone === 'crackle' ? 0.5 : 0.8)
    b.gain.gain.setTargetAtTime(g, now, 0.8)
    b.lfoGain.gain.setTargetAtTime(g * shape[2], now, 0.8)
  }

  // A deep boom with a long rolling tail - a meteor's impact, a volcano's
  // blast, a sonic boom (gain 0..1; far ones are quieter and duller).
  playBoom(gain = 1) {
    if (!this.ctx) return
    if (this._playSfx('boom', { gain: 0.4 + gain * 0.6, rate: 0.85 + (1 - gain) * -0.15 })) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const duration = 1.2 + gain * 3
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const noise = ctx.createBufferSource()
    noise.buffer = buf
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(300 + gain * 1500, now)
    lp.frequency.exponentialRampToValueAtTime(60, now + duration)
    const ng = ctx.createGain()
    ng.gain.setValueAtTime(0.0001, now)
    ng.gain.linearRampToValueAtTime(0.9 * gain, now + 0.04)
    ng.gain.exponentialRampToValueAtTime(0.001, now + duration)
    noise.connect(lp).connect(ng).connect(this.sfxGain)
    noise.start(now)
    noise.stop(now + duration)
    const thump = ctx.createOscillator()
    thump.type = 'sine'
    thump.frequency.setValueAtTime(70, now)
    thump.frequency.exponentialRampToValueAtTime(22, now + 0.9)
    const tg = ctx.createGain()
    tg.gain.setValueAtTime(gain, now)
    tg.gain.exponentialRampToValueAtTime(0.001, now + 1)
    thump.connect(tg).connect(this.sfxGain)
    thump.start(now)
    thump.stop(now + 1)
  }

  // Underground/indoor spaces (sewer, subway, buildings) get a duller,
  // more muffled wind bed - the same low-cutoff-lowpass idea playFootstep
  // already uses for muffled footsteps, applied to the constant ambient
  // wind instead of a one-shot sound. Smoothly ramped (not snapped) so
  // walking through a doorway doesn't click between two ambient beds.
  updateAmbientZone(indoors) {
    if (!this._windFilter) return
    const target = indoors ? 1 : 0
    // 0.114 per call at ~10 calls/sec is the same glide speed the old 0.02 per call had at 60fps:
    // 1 - (1 - 0.02)^6 ~= 0.114.
    this._ambientIndoorAmount += (target - this._ambientIndoorAmount) * 0.114
    const freq = 450 - this._ambientIndoorAmount * 280 // 450 outdoor -> 170 indoor
    const gain = 0.034 - this._ambientIndoorAmount * 0.012 // slightly quieter indoors
    const now = this.ctx.currentTime
    this._windFilter.frequency.setTargetAtTime(freq, now, 0.5)
    this._windGainNode.gain.setTargetAtTime(gain, now, 0.5)
  }

  // Back to open air and no horde rumble (AmbientCues.js, leaving the world).
  resetAmbientCues() {
    if (!this.ctx) return
    this._ambientIndoorAmount = 0
    this.updateAmbientZone(false)
    this.updateZombiePresence(0, 0)
  }

  setSfxVolume(volume) {
    this.sfxVolume = Math.max(0, Math.min(1, volume))
    if (this.sfxGain) this.sfxGain.gain.value = this.sfxVolume
  }

  setZombieVolume(volume) {
    this.zombieVolume = Math.max(0, Math.min(1, volume))
    if (this.zombieGain) this.zombieGain.gain.value = this.zombieVolume
  }

  setAmbientVolume(volume) {
    this.ambientVolume = Math.max(0, Math.min(1, volume))
    if (this.ambientGain) this.ambientGain.gain.value = this.ambientVolume
  }

  setPositionalAudio(enabled) {
    this.positionalAudioEnabled = enabled
  }

  // Footstep - a short filtered noise burst, same shape as playMelee's noise
  // hit but shorter/quieter. muffled (see Game.js's isIndoors) darkens the
  // filter cutoff instead of just lowering volume, reading as "under a roof"
  // rather than just "further away."
  // surface: 'default' (concrete/asphalt - the original sound, unchanged)
  // or 'grass' (softer, duller - a lower lowpass cutoff and slightly
  // longer/quieter decay reads as a muted thud on turf instead of a crisp
  // crunch on pavement). See PlayerController's groundSurfaceType for how
  // this gets picked.
  playFootstep(muffled = false, surface = 'default') {
    if (!this.ctx) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const onGrass = surface === 'grass'
    const step = { grass: 'foot_grass', snow: 'foot_snow', wood: 'foot_wood' }[surface] || 'foot_concrete'
    if (this._playSfx(step, { out: this.footGain || this.sfxGain, gain: muffled ? 0.35 : 0.55, rate: muffled ? 0.8 : 1, jitter: 0.08 })) {
      if (this.squeaky && !muffled) this._playSfx('ui_hover', { out: this.footGain || this.sfxGain, gain: 0.4, rate: 1.6 })
      return
    }
    const duration = onGrass ? 0.13 : 0.09

    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

    const noise = ctx.createBufferSource()
    noise.buffer = noiseBuffer

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = muffled ? 320 : (onGrass ? 380 : 850)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime((muffled ? 0.1 : 0.16) * (onGrass ? 0.85 : 1), now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration)

    noise.connect(filter).connect(gain).connect(this.footGain || this.sfxGain)
    noise.start(now)
    noise.stop(now + duration)
    // Silly Setting of the Day "Squeaky Shoes": a little rubber-duck chirp.
    if (this.squeaky && !muffled) {
      const osc = ctx.createOscillator()
      const sq = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(900 + Math.random() * 300, now)
      osc.frequency.exponentialRampToValueAtTime(1700 + Math.random() * 400, now + 0.08)
      sq.gain.setValueAtTime(0.06, now)
      sq.gain.exponentialRampToValueAtTime(0.001, now + 0.12)
      osc.connect(sq).connect(this.footGain || this.sfxGain)
      osc.start(now)
      osc.stop(now + 0.13)
    }
  }

  // An animal's voice (AnimalSounds.js picks it): mode 'idle' (calling
  // out), 'hurt' (higher, cut short) or 'death' (lower, full). gain falls
  // off with distance (the caller works it out); pan -1..1.
  playAnimal(voice, mode = 'idle', pan = 0, gain = 1) {
    if (!this.ctx || !voice || gain <= 0.01) return
    const name = mode === 'idle' ? voice.idle : voice.hurt
    const rate = voice.rate * (mode === 'hurt' ? 1.15 : mode === 'death' ? 0.85 : 1)
    const len = mode === 'hurt' ? 0.6 : 0
    if (name === 'chirp') { if (mode === 'idle' || Math.random() < 0.7) this.playBirdChirp(pan); return }
    if (name === 'hiss') { this._hiss(pan, gain * (mode === 'idle' ? 0.5 : 0.8), mode === 'death' ? 1.1 : 0.6); return }
    if (name === 'tiny') { this._playSfx('sp_pop', { gain: 0.35 * gain, rate: 1.6, pan }); return }
    const g = name === 'splash' ? 0.5 : name === 'a_buzz' || name === 'a_cricket' ? 0.35 : 0.7
    this._playSfx(name, { gain: g * gain, rate, pan, len, jitter: 0.08 })
    if (mode === 'death' && name !== 'splash') this._playSfx('sp_thud', { gain: 0.3 * gain, rate: 0.8, pan, at: 0.35 })
  }

  // A snake's or lizard's hiss: a soft rush of high noise.
  _hiss(pan = 0, gain = 0.6, len = 0.6) {
    const ctx = this.ctx
    const now = ctx.currentTime
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const src = ctx.createBufferSource()
    src.buffer = buf
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 3500
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(0.12 * gain, now + 0.08)
    g.gain.linearRampToValueAtTime(0.0001, now + len)
    let node = src.connect(hp).connect(g)
    if (pan && this.positionalAudioEnabled && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner()
      p.pan.value = Math.max(-1, Math.min(1, pan))
      node = node.connect(p)
    }
    node.connect(this.sfxGain)
    src.start(now)
  }

  // A block put down (also vehicles/props being placed).
  playPlace() {
    if (!this._playSfx('sp_thud', { gain: 0.45, rate: 1.25, jitter: 0.1 })) this.playFootstep(false, 'default')
  }

  // A block broken: a soft crunch (dirt, leaves) or a stony crumble.
  // False if the recordings aren't loaded yet.
  playBlockBreak(soft = false) {
    if (soft) return this._playSfx('foot_grass', { gain: 0.8, rate: 0.8, jitter: 0.1 })
    return this._playSfx('sp_crumble', { gain: 0.6, jitter: 0.1 })
  }

  // Directional zombie presence (see startAmbient's own doc comment for the
  // gain/panner nodes this reads) - a boost layered on top of the always-on
  // base drone rather than a second parallel drone system, scaled by nearby
  // zombie density and panned toward the nearest one. intensity: 0-1. pan:
  // -1 (left) to 1 (right), the nearest zombie's bearing relative to camera.
  updateZombiePresence(intensity, pan) {
    if (!this._presenceGain) return
    const now = this.ctx.currentTime
    this._presenceGain.gain.setTargetAtTime(Math.min(0.14, intensity * 0.14), now, 0.6)
    this._dronePanner.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), now, 0.4)
  }

  // Homepage Audio Cue on Hover/Focus (Controls tab) - a short, quiet
  // synthesized blip, same "no external file needed" approach as every
  // other sound here rather than a new audio asset.
  // Level up (2026-10-26): a short rising four-note fanfare.
  playLevelUp() {
    if (!this.ctx) return
    if (this._playSfx('levelup', { gain: 0.6, jitter: 0 })) return
    const now = this.ctx.currentTime
    ;[523, 659, 784, 1047].forEach((freq, i) => {
      const at = now + i * 0.11
      const osc = this.ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, at)
      const g = this.ctx.createGain()
      g.gain.setValueAtTime(0.0001, at)
      g.gain.exponentialRampToValueAtTime(0.22, at + 0.02)
      g.gain.exponentialRampToValueAtTime(0.001, at + (i === 3 ? 0.6 : 0.18))
      osc.connect(g).connect(this.sfxGain)
      osc.start(at)
      osc.stop(at + 0.62)
    })
  }

  // A goof (SillyVoices.GOOFS) instead of a moan (FunnyZombies.js), on the
  // zombie sound slider like the moans, panned to where it came from.
  playZombieGoof(kind, pan = 0) {
    this._caption(kind, pan)
    if (!this.ctx) return
    if (sillyGoof(this.ctx, this.zombieGain, this._pan(pan), kind)) return
    this.playSpecial(kind, this.zombieGain, pan)
  }

  // A tiny zombie's squeak (ShrinkRay.js), on the zombie sound slider.
  playZombieSqueak(pan = 0) {
    this._caption('squeak', pan)
    if (!this.ctx) return
    this.playSpecial('squeak', this.zombieGain, pan)
  }

  // An emote's sound (Emotes.emoteSound): gain 0..1 (quieter when it's
  // someone further away), pan -1..1.
  // Starts loading them when the emote wheel first opens.
  loadEmoteSounds() {
    for (const s of Object.values(EMOTE_SOUNDS)) if (Array.isArray(s)) this._loadSfx(s[0])
  }

  playEmote(id, pan = 0, gain = 1) {
    if (!this.ctx || gain <= 0.02) return
    const s = EMOTE_SOUNDS[id]
    if (!s) return
    const out = this.ctx.createGain()
    out.gain.value = gain
    out.connect(this.sfxGain)
    if (typeof s === 'string') return this.playSpecial(s, out, pan)
    if (!this._playSfx(s[0], { out, rate: s[1], gain: s[2], pan, jitter: 0.03 })) this.playSpecial('pop', out, pan)
  }

  // The special blocks' sounds (SpecialBlocks.js): each a few synth
  // notes - [hz, start s, length s, wave, loudness, end hz] - and/or a
  // puff of filtered noise. No sound files, so nothing extra to load.
  // out: where it plays (the effects slider unless said); pan: -1..1.
  playSpecial(kind, out = this.sfxGain, pan = 0) {
    if (!this.ctx) return
    const sample = SPECIAL_SAMPLES[kind]
    if (sample && this._playSfx(sample[0], { out, rate: sample[1], gain: sample[2], len: sample[3] || 0, pan })) return
    this.playRecipe(SPECIAL_SOUNDS[kind], out, pan)
  }

  // One made-up sound (see SPECIAL_SOUNDS; LootSounds.js has its own).
  // wait: seconds from now.
  playRecipe(recipe, out = this.sfxGain, pan = 0, wait = 0) {
    if (!this.ctx || !recipe) return
    const ctx = this.ctx
    let dest = out
    if (pan && ctx.createStereoPanner) {
      dest = ctx.createStereoPanner()
      dest.pan.value = Math.max(-1, Math.min(1, pan))
      dest.connect(out)
    }
    const now = ctx.currentTime + wait
    for (const [hz, at, len, type = 'sine', gain = 0.2, endHz = hz] of recipe.notes || []) {
      const osc = ctx.createOscillator()
      osc.type = type
      osc.frequency.setValueAtTime(hz, now + at)
      if (endHz !== hz) osc.frequency.exponentialRampToValueAtTime(endHz, now + at + len)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, now + at)
      g.gain.exponentialRampToValueAtTime(gain, now + at + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, now + at + len)
      osc.connect(g).connect(dest)
      osc.start(now + at)
      osc.stop(now + at + len + 0.02)
    }
    if (recipe.noise) {
      const [len, from, to, gain = 0.25] = recipe.noise
      const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      const src = ctx.createBufferSource()
      src.buffer = buf
      const band = ctx.createBiquadFilter()
      band.type = 'bandpass'
      band.frequency.setValueAtTime(from, now)
      band.frequency.exponentialRampToValueAtTime(to, now + len)
      const g = ctx.createGain()
      g.gain.setValueAtTime(gain, now)
      g.gain.exponentialRampToValueAtTime(0.0001, now + len)
      src.connect(band).connect(g).connect(dest)
      src.start(now)
    }
  }

  // A bullet bouncing off stone or metal (Ricochet.js): a short falling
  // "pee-yow" whine.
  playRicochet(pan = 0) {
    if (!this.ctx) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const start = 2600 + Math.random() * 900
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(start, now)
    osc.frequency.exponentialRampToValueAtTime(start * 0.45, now + 0.28)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.exponentialRampToValueAtTime(0.09, now + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3)
    let out = osc.connect(g)
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner()
      p.pan.value = pan
      out = out.connect(p)
    }
    out.connect(this.sfxGain)
    osc.start(now)
    osc.stop(now + 0.32)
  }

  // A bullet clanging off an Armored Zombie's riot gear
  // (ArmoredZombies.js): a short metal "tink" of two clashing tones.
  // drop: lower and duller - a piece of armor hitting the ground.
  playArmorClang(pan = 0, drop = false) {
    if (!this.ctx) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const base = (drop ? 420 : 1300) * (0.92 + Math.random() * 0.16)
    const g = ctx.createGain()
    const len = drop ? 0.35 : 0.18
    g.gain.setValueAtTime(0.0001, now)
    g.gain.exponentialRampToValueAtTime(drop ? 0.1 : 0.07, now + 0.005)
    g.gain.exponentialRampToValueAtTime(0.0001, now + len)
    let out = g
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner()
      p.pan.value = pan
      out = out.connect(p)
    }
    out.connect(this.sfxGain)
    for (const k of [1, 2.76]) {
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(base * k, now)
      osc.connect(g)
      osc.start(now)
      osc.stop(now + len + 0.02)
    }
  }

  // A car alarm's honk (CarAlarms.js): a two-tone buzzy beep. vol 0-1
  // (quieter the further off the car is).
  playCarHorn(vol = 1) {
    if (!this.ctx) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.exponentialRampToValueAtTime(0.07 * vol + 0.0001, now + 0.02)
    g.gain.setValueAtTime(0.07 * vol + 0.0001, now + 0.26)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32)
    g.connect(this.sfxGain)
    for (const hz of [415, 523]) {
      const osc = ctx.createOscillator()
      osc.type = 'square'
      osc.frequency.setValueAtTime(hz, now)
      osc.connect(g)
      osc.start(now)
      osc.stop(now + 0.34)
    }
  }

  // A car's engine while you drive (GoKart.drive, every frame). frac: 0-1 of
  // its top speed, gas: 0-1. Fades out by itself when nobody calls it any
  // more (you got out, paused, the game ended).
  playEngine(frac, gas = 0) {
    if (!this.ctx) return
    const ctx = this.ctx
    const now = ctx.currentTime
    let e = this._engine
    if (!e) {
      const osc = ctx.createOscillator()
      const sub = ctx.createOscillator()
      const low = ctx.createBiquadFilter()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      sub.type = 'square'
      low.type = 'lowpass'
      gain.gain.value = 0.0001
      osc.connect(low)
      sub.connect(low)
      low.connect(gain).connect(this.sfxGain)
      osc.start()
      sub.start()
      e = this._engine = { osc, sub, low, gain }
    }
    clearTimeout(e.off)
    // Four gears: the note climbs, drops, climbs again.
    const gear = Math.min(3, Math.floor(frac * 4))
    const hz = 42 + gear * 9 + (frac * 4 - gear) * 34
    e.osc.frequency.setTargetAtTime(hz, now, 0.06)
    e.sub.frequency.setTargetAtTime(hz / 2, now, 0.06)
    e.low.frequency.setTargetAtTime(170 + frac * 330 + gas * 160, now, 0.08)
    e.gain.gain.cancelScheduledValues(now)
    e.gain.gain.setTargetAtTime(0.05 + frac * 0.03 + gas * 0.025, now, 0.08)
    e.gain.gain.setTargetAtTime(0.0001, now + 0.25, 0.1)
    e.off = setTimeout(() => {
      e.osc.stop()
      e.sub.stop()
      e.gain.disconnect()
      if (this._engine === e) this._engine = null
    }, 1500)
  }

  // One soft piano-ish note (the Piano Block). out: where it plays (the
  // music slider unless said), vol: 0..1.
  playNote(hz, out = this.musicGain || this.sfxGain, vol = 1) {
    if (!this.ctx) return
    const ctx = this.ctx
    const now = ctx.currentTime
    for (const [mult, gain] of [[1, 0.22], [2, 0.06]]) {
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(hz * mult, now)
      const g = ctx.createGain()
      g.gain.setValueAtTime(gain * vol, now)
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.9)
      osc.connect(g).connect(out)
      osc.start(now)
      osc.stop(now + 0.92)
    }
  }

  playUiHover() {
    if (!this.ctx) return
    if (this._playSfx('ui_hover', { out: this.uiGain || this.sfxGain, gain: 0.5, jitter: 0.03 })) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const duration = 0.05
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = 900
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.12, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration)
    osc.connect(gain).connect(this.uiGain || this.sfxGain)
    osc.start(now)
    osc.stop(now + duration)
  }
  // Every other music player connects here: note when (otherMusicAt).
  get musicGain() {
    if (this.musicBus && this.ctx) this.otherMusicAt = this.ctx.currentTime
    return this.musicBus
  }

  setMusicVolume(volume) {
    this.musicVolume = Math.max(0, Math.min(1, volume))
    if (this.musicBus) this.musicBus.gain.value = this.musicVolume
  }

  setUiVolume(volume) {
    this.uiVolume = Math.max(0, Math.min(1, volume))
    if (this.uiGain) this.uiGain.gain.value = this.uiVolume
  }

  setFootstepVolume(volume) {
    this.footstepVolume = Math.max(0, Math.min(1, volume))
    if (this.footGain) this.footGain.gain.value = this.footstepVolume
  }

  setWeaponVolume(volume) {
    this.weaponVolume = Math.max(0, Math.min(1, volume))
    if (this.weaponGain) this.weaponGain.gain.value = this.weaponVolume
  }

  // Mono Audio: one channel out, so a left-only sound plays in both ears.
  setMono(on) {
    this.mono = !!on
    this._applyMono()
  }

  _applyMono() {
    if (!this.outGain) return
    this.outGain.channelCountMode = 'explicit'
    this.outGain.channelInterpretation = 'speakers'
    this.outGain.channelCount = this.mono ? 1 : 2
  }

  // 1 = normal, lower = music and ambience pushed down (zombies near).
  setDuck(level) {
    const v = Math.max(0, Math.min(1, level))
    if (v === this.duck) return
    this.duck = v
    if (this.duckGain && this.ctx) this.duckGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.4)
  }

  // Sound Subtitles: tell the caption box what was heard and where
  // (pan -1 left .. 1 right).
  _caption(kind, pan = 0) {
    try { this.onCaption?.(kind, pan) } catch { /* captions are extra */ }
  }

  // A soft tick when a menu button is pressed (UI Sounds slider).
  playUiClick() {
    if (!this.ctx || !this.uiGain || this.uiVolume <= 0.001) return
    if (this._playSfx('ui_click', { out: this.uiGain, gain: 0.7, jitter: 0.03 })) return
    const now = this.ctx.currentTime
    const osc = this.ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1400, now)
    osc.frequency.exponentialRampToValueAtTime(700, now + 0.04)
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.12, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05)
    osc.connect(g).connect(this.uiGain)
    osc.start(now)
    osc.stop(now + 0.06)
  }

  // Homepage / store / market sounds (2026-11-13): kind is 'open' (a
  // panel slides in), 'close', 'tab', 'buy' (coins + a happy ding),
  // 'error' (can't afford it), 'unbox' (a crate or gift opening),
  // 'confirm'. On the UI Sounds slider; quiet if that's at zero.
  playUi(kind) {
    if (!this.ctx || !this.uiGain || this.uiVolume <= 0.001) return
    const now = this.ctx.currentTime
    // The same sound twice in a blink (two handlers on one click) plays once.
    if (this._lastUi === kind && now - (this._lastUiAt || 0) < 0.08) return
    this._lastUi = kind
    this._lastUiAt = now
    const out = this.uiGain
    if (kind === 'buy') {
      this._playSfx('ui_coin', { out, gain: 0.8 })
      this._playSfx('ui_chips', { out, gain: 0.6, at: 0.05 })
      this._playSfx('ui_confirm', { out, gain: 0.55, at: 0.12 })
      return
    }
    if (kind === 'unbox') {
      this._playSfx('ui_unbox', { out, gain: 0.6, jitter: 0 })
      this._playSfx('sp_chime', { out, gain: 0.4, at: 0.25 })
      return
    }
    const name = { open: 'ui_open', close: 'ui_close', tab: 'ui_tab', error: 'ui_error', confirm: 'ui_confirm' }[kind]
    if (name && !this._playSfx(name, { out, gain: kind === 'tab' ? 0.5 : 0.6, jitter: 0.03 })) this.playUiClick()
  }

  // Two quick high notes when someone else's chat message arrives.
  playChatPing() {
    if (!this.ctx) return
    this.playSpecial('chatPing', this.uiGain || this.sfxGain)
  }

}

export const audioEngine = new AudioEngine()
// The recorded sounds and their take counts (tests check every file is there).
audioEngine.sfxList = SFX
// Same debug-hook convention as Game.js's own `window.__game = this` (see
// that file's comment) - lets tests/tools drive or inspect real audio state
// (e.g. this.sfxVolume) without reaching into module scope.
if (typeof window !== 'undefined') window.__audioEngine = audioEngine
