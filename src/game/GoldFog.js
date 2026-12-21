// The Gold Fog - the story (2026-12-21, Gaymi picked a brand-new 10-mission
// story, full text in the owner's story draft). A gold fog rolled in from
// the sea and turned the town of Brightwell into zombies, and it makes them
// swallow anything shiny - that's why every zombie drops loot.
//
// Owned by BuildSurvival (`s.goldFog`) when cfg.mode is 'goldFog' - started
// from the homepage's Story button (GoldFogEntry.js), never on a server.
// Solo for now (co-op missions later, Gaymi 2026-12-21).
//
// The town is built high in the sky (STORY_Y), put in when the game starts
// and gone when it ends (BuildSurvival `_placed`), like the Training
// Ground. Zombies are only the ones a mission sends (cfg.noZombies stops the
// waves); they drop loot as usual (ZombieLoot.js).
//
// A mission is a list of steps run one after another (MISSIONS):
//   scene  - talking lines in a pop-up (CampScreen), wait till closed
//   radio  - a line from Nana's radio at the top, doesn't wait
//   goto   - walk to a spot (a gold beam marks it)
//   kill   - zombies come; wait till they're all down
//   batteries - battery zombies (blue glow) drop batteries; pick up `n`
//   lights - the camp's floodlights come on and the fog pulls back
//   done   - mission complete: coins, saved, then the next mission
//
// Batch 1 (2026-12-21): Missions 1 (Wake-Up Call) and 2 (Light the Camp).
// Meshes only, never a light. Map blocks can't be broken or built on.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { zombieHealth, CHEST_LOOT } from './BuildSurvival.js'
import { ammoFor } from './PlayWeapons.js'
import { openScreen, closeScreen, screenOpen } from './CampScreen.js'
import { showPill, hidePill } from './PlayPills.js'
import { buildTexturedCharacter, loadSkinTexture } from './MenuAvatar3D.js'
import { nameTag, NPC_SKINS } from './BuildCamp.js'
import { MOB_HEIGHT } from './PlayRules.js'
import { MISSION_IDS, PLAYABLE, storyDone, saveStoryDone } from './GoldFogEntry.js'

export const STORY_Y = 240
// The town: x from -HX to HX, z from -HZ to HZ (blocks).
const HX = 36
const HZ = 24
const WALL_H = 4
// Coins for finishing a mission the first time (a guess).
export const MISSION_COINS = 100
// The first zombie you take down always spits out this many coins.
const FIRST_COINS = 25
export const BATTERIES = 3
const PICK_R = 1.6
// How far you see in the fog, before and after the floodlights (blocks).
const FOG_FAR = 26
const FOG_LIT = 60
const DONE_S = 3.5
// Seconds between zombies of one group arriving.
const SPAWN_GAP_S = 1.2
const RADIO_S = 6

// Where things are (blocks, at STORY_Y).
const START = { x: -33.5, z: 0.5, yaw: -Math.PI / 2 }
const CAMP_START = { x: 26.5, z: 0.5, yaw: Math.PI / 2 }
const TUNNEL_END = -28
const CAMP = { x0: 22, x1: 34, z0: -12, z1: 12 }
const GATE = [21.5, 0.5]
const SWITCH = [28, 5]
const NANA = [30.5, -3.5]
const TOWERS = [[23, -11], [33, -11], [23, 11], [33, 11]]

// Speakers in scenes: their name's key.
const WHO = { nana: 'gfNana', you: 'gfYou' }

// The missions playable so far (the rest say Coming Soon, GoldFogEntry.js).
export const MISSIONS = [
  // 1. Wake-Up Call
  [
    { do: 'scene', lines: [['nana', 'gfM1a0'], ['nana', 'gfM1a1'], ['you', 'gfM1a2'], ['nana', 'gfM1a3']] },
    { do: 'goto', at: [TUNNEL_END + 1, 0.5], r: 2.5, goal: 'gfGoalExit' },
    { do: 'kill', at: [[-18, 1]], goal: 'gfGoalFirst', first: true },
    { do: 'radio', key: 'gfR1Money' },
    { do: 'kill', at: [[-6, -2], [-2, 2], [4, 0], [9, -1]], goal: 'gfGoalStreet' },
    { do: 'radio', key: 'gfR1Swallow' },
    { do: 'goto', at: GATE, r: 2.5, goal: 'gfGoalCamp' },
    { do: 'scene', lines: [['nana', 'gfM1b0'], ['nana', 'gfM1b1'], ['you', 'gfM1b2'], ['nana', 'gfM1b3']] },
    { do: 'done' },
  ],
  // 2. Light the Camp
  [
    { do: 'scene', lines: [['nana', 'gfM2a0'], ['nana', 'gfM2a1'], ['nana', 'gfM2a2']] },
    { do: 'batteries', at: [[-10, -2], [1, 3], [12, -1]], plain: [[-16, 2], [-4, -1], [6, 2], [14, 1]], goal: 'gfGoalBatteries' },
    { do: 'radio', key: 'gfR2Back' },
    { do: 'goto', at: [SWITCH[0] + 0.5, SWITCH[1] - 1], r: 1.8, goal: 'gfGoalSwitch' },
    { do: 'lights' },
    { do: 'scene', lines: [['nana', 'gfM2b0'], ['nana', 'gfM2b1'], ['nana', 'gfM2b2']] },
    { do: 'done' },
  ],
]

export class GoldFog {
  constructor(survival, mission = 0) {
    this.s = survival
    this.mission = Math.max(0, Math.min(PLAYABLE - 1, mission | 0))
    this.step = -1
    this.over = false
    this.won = false
    this.lit = false
    this.paid = 0
    this._map = new Set()
    this._list = []
    this._battery = []
    this._got = 0
    this._radioLeft = 0
    this._doneLeft = 0
    this._waitScene = false
    this._spawnQ = []
    this._spawnT = 0
    this._firstKill = false
    this._group = new THREE.Group()
    survival.bm.scene.add(this._group)
    this._build()
    this.placePlayer()
    document.body.classList.add('goldfog-on')
    this._startMission()
  }

  get B() {
    return this.s.B
  }

  get steps() {
    return MISSIONS[this.mission]
  }

  get cur() {
    return this.steps[this.step] || null
  }

  // ---- The town ----

  _put(x, y, z, type) {
    const bm = this.s.bm
    const key = bm._key(x, y, z)
    this._map.add(key)
    if (bm.getBlockAt(x, y, z) === type) return
    if (bm.getBlockAt(x, y, z)) bm.removeBlock(x, y, z)
    bm.placeBlock(x, y, z, type, true)
    this.s._placed.set(key, type)
  }

  // A house: walls of `mat`, a door gap on the street side, glass windows,
  // a flat roof. (x0, z0) is a corner; door faces +z when `north`.
  _house(x0, z0, w, d, h, mat, roof, north) {
    const Y = STORY_Y
    const x1 = x0 + w - 1
    const z1 = z0 + d - 1
    const doorZ = north ? z1 : z0
    const doorX = x0 + Math.floor(w / 2)
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1
      if (edge) {
        for (let y = Y + 1; y <= Y + h; y++) {
          // The door: 2 high, 1 wide (2 wide on big houses).
          if (z === doorZ && (x === doorX || (w >= 8 && x === doorX - 1)) && y <= Y + 2) continue
          const corner = (x === x0 || x === x1) && (z === z0 || z === z1)
          const win = !corner && y === Y + 2 && (x + z) % 3 === 0
          this._put(x, y, z, win ? 'glass' : mat)
        }
      } else this._put(x, Y, z, 'oakplanks')
      this._put(x, Y + h + 1, z, roof)
    }
  }

  _build() {
    const bm = this.s.bm
    const Y = STORY_Y
    bm._suppressUndoRecording = true
    // Ground: the main street east-west, pavements, grass lots.
    for (let x = -HX; x <= HX; x++) for (let z = -HZ; z <= HZ; z++) {
      const road = Math.abs(z) <= 3 && x > TUNNEL_END
      const walk = Math.abs(z) <= 5 && x > TUNNEL_END
      const lineDash = z === 0 && ((x % 4) + 4) % 4 < 2 && x < CAMP.x0
      this._put(x, Y, z, x <= TUNNEL_END ? 'gravel' : lineDash ? 'yellowconcrete' : road ? 'asphalt' : walk ? 'smoothstone' : 'grass')
      // The town wall all round (you'd walk off the edge of the sky).
      if (Math.abs(x) === HX || Math.abs(z) === HZ) for (let y = Y + 1; y <= Y + WALL_H; y++) this._put(x, y, z, 'brick')
    }
    // The train tunnel you wake up in (west end): stone walls, a roof,
    // sleepers on the gravel.
    for (let x = -HX; x <= TUNNEL_END; x++) {
      for (const z of [-3, 3]) for (let y = Y + 1; y <= Y + 4; y++) this._put(x, y, z, 'stonebricks')
      for (let z = -3; z <= 3; z++) this._put(x, Y + 5, z, 'stonebricks')
      if (x % 2 === 0) for (let z = -1; z <= 1; z++) this._put(x, Y + 1, z, 'darkoakslab')
    }
    for (let z = -HZ; z <= HZ; z++) if (Math.abs(z) > 3) for (let y = Y + 1; y <= Y + 5; y++) this._put(TUNNEL_END, y, z, 'stonebricks')
    // Houses along the street (north side doors face +z, south side -z).
    const N = [[-24, -16, 8, 9, 4, 'brick'], [-13, -17, 9, 10, 4, 'oakplanks'], [12, -15, 7, 8, 4, 'sandstone']]
    for (const [x, z, w, d, h, mat] of N) this._house(x, z, w, d, h, mat, 'darkoakplanks', true)
    const S = [[-24, 8, 8, 8, 4, 'sandstone'], [-12, 8, 9, 8, 4, 'brick'], [0, 8, 8, 9, 4, 'oakplanks'], [11, 8, 7, 8, 4, 'brick']]
    for (const [x, z, w, d, h, mat] of S) this._house(x, z, w, d, h, mat, 'spruceplanks', false)
    // Brightwell Bank (Mission 3 opens it): stone with gold trim, doors shut.
    this._house(-1, -19, 11, 12, 5, 'stonebricks', 'gold', true)
    for (const x of [3, 4, 5]) for (let y = Y + 1; y <= Y + 2; y++) this._put(x, y, -8, 'iron')
    // Two crashed cars to hide behind.
    for (const [cx, cz, c] of [[-9, -2, 'redwool'], [6, 1, 'bluewool']]) {
      for (let x = cx; x < cx + 4; x++) for (let z = cz; z < cz + 2; z++) {
        this._put(x, Y + 1, z, c)
        if (x > cx && x < cx + 3) this._put(x, Y + 2, z, 'glass')
      }
    }
    // Nana's camp (east end): a fence with a gate, tents, her radio table,
    // the generator switch and four floodlight towers.
    for (let x = CAMP.x0; x <= CAMP.x1; x++) for (let z = CAMP.z0; z <= CAMP.z1; z++) {
      const edge = x === CAMP.x0 || z === CAMP.z0 || z === CAMP.z1
      if (!(x > CAMP.x0 && Math.abs(z) <= 3)) this._put(x, Y, z, 'dirtpath')
      if (edge && !(x === CAMP.x0 && Math.abs(z) <= 2)) this._put(x, Y + 1, z, 'oakfence')
    }
    for (const [tx, tz, c] of [[30, -10, 'redwool'], [30, 8, 'greenwool'], [25, -10, 'yellowwool']]) {
      for (let x = tx; x < tx + 3; x++) for (let z = tz; z < tz + 3; z++) {
        this._put(x, Y + 1, z, c)
        if (x === tx + 1) this._put(x, Y + 2, z, c)
      }
    }
    // Radio table by Nana.
    this._put(31, Y + 1, -5, 'oakplanks')
    this._put(32, Y + 1, -5, 'oakplanks')
    this._put(31, Y + 2, -5, 'metal')
    // The generator and its big switch.
    for (let x = SWITCH[0]; x <= SWITCH[0] + 1; x++) for (let y = Y + 1; y <= Y + 2; y++) this._put(x, y, SWITCH[1], 'metal')
    // Floodlight towers: a pole and a lamp head (dark until Mission 2).
    for (const [x, z] of TOWERS) {
      for (let y = Y + 1; y <= Y + 6; y++) this._put(x, y, z, 'metal')
      this._put(x, Y + 7, z, 'redstonelamp')
    }
    bm._suppressUndoRecording = false
    this._buildMeshes()
    this._buildNana()
  }

  _buildMeshes() {
    const B = this.B
    // The fog dome: a gold ball round you just past what the fog lets you
    // see, so the blue sky never shows through (the sky isn't fogged).
    this._dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xc9a64a, side: THREE.BackSide, fog: false }))
    this._group.add(this._dome)
    // The gold beam: where to go next (no fog on it, so it shows through).
    this._beam = new THREE.Mesh(new THREE.BoxGeometry(1.4 * B, 14 * B, 1.4 * B), new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.3, depthWrite: false, fog: false }))
    this._beam.visible = false
    this._group.add(this._beam)
    // The switch's handle (red until thrown).
    this._handle = new THREE.Mesh(new THREE.BoxGeometry(0.3 * B, 0.9 * B, 0.3 * B), new THREE.MeshLambertMaterial({ color: 0xd03a2a }))
    this._handle.position.set((SWITCH[0] + 1) * B, (STORY_Y + 3.3) * B, (SWITCH[1] + 0.5) * B)
    this._handle.rotation.x = -0.6
    this._group.add(this._handle)
    // Floodlight cones, shown once the lights are on.
    this._cones = []
    for (const [x, z] of TOWERS) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(4 * B, 7 * B, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff3c0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }))
      cone.position.set((x + 0.5) * B, (STORY_Y + 3.5) * B, (z + 0.5) * B)
      cone.visible = false
      this._group.add(cone)
      this._cones.push(cone)
    }
  }

  // Nana Rook by her radio.
  _buildNana() {
    const B = this.B
    const g = new THREE.Group()
    g.position.set(NANA[0] * B, (STORY_Y + 1) * B, NANA[1] * B)
    g.rotation.y = -Math.PI / 2
    g.add(nameTag(t('gfNana'), B))
    this.s.bm.scene.add(g)
    this.nana = g
    loadSkinTexture(NPC_SKINS.quest).then((skin) => {
      if (this.nana !== g) return
      const body = buildTexturedCharacter(skin)
      const sc = (MOB_HEIGHT * B) / 32
      body.scale.setScalar(sc)
      body.position.y = 2 * sc
      g.add(body)
      // Her grey bun and a purple shawl.
      const bun = new THREE.Mesh(new THREE.BoxGeometry(0.34 * B, 0.2 * B, 0.34 * B), new THREE.MeshLambertMaterial({ color: 0xc9c9c9 }))
      bun.position.set(0, 2.08 * B, 0.08 * B)
      g.add(bun)
      const shawl = new THREE.Mesh(new THREE.BoxGeometry(0.6 * B, 0.3 * B, 0.36 * B), new THREE.MeshLambertMaterial({ color: 0x7a4fa0 }))
      shawl.position.set(0, 1.42 * B, 0)
      g.add(shawl)
    }).catch(() => { /* no skin: the name tag still shows */ })
  }

  protects(x, y, z) {
    return this._map.has(this.s.bm._key(x, y, z))
  }

  // Where you start (and come back to after falling): the tunnel for
  // Mission 1, inside the camp after that.
  placePlayer() {
    const bm = this.s.bm
    const B = this.B
    const at = this.mission === 0 ? START : CAMP_START
    bm.camera.position.set(at.x * B, (STORY_Y + 1 + 1.62) * B, at.z * B)
    bm._yaw = at.yaw
    bm._pitch = 0
    if (bm.tryMode.active) {
      bm.tryMode.pos.set(at.x, STORY_Y + 1, at.z)
      bm.tryMode.vel?.set(0, 0, 0)
    }
  }

  // ---- Missions ----

  _startMission() {
    this.step = -1
    this._got = 0
    // Mission 2 on: the lights are still off when it starts.
    this._setLights(this.mission > 1)
    hidePill('gfradio')
    this._radioLeft = 0
    this.s._message?.(t('gfMissionTitle', { n: this.mission + 1, name: t(`gfMission_${MISSION_IDS[this.mission]}`) }), 3)
    this._next()
  }

  _next() {
    this.step++
    this._beam.visible = false
    const st = this.cur
    if (!st) return
    switch (st.do) {
      case 'scene':
        this._scene(st.lines)
        break
      case 'radio':
        this._radio(t(st.key))
        this._next()
        return
      case 'goto':
        this._beamAt(st.at)
        break
      case 'kill':
        this._list = []
        this._queue(st.at.map((p) => ({ p, battery: false })))
        break
      case 'batteries':
        this._list = []
        this._got = 0
        // Plain zombies come mixed in with the battery ones.
        this._queue(st.plain.flatMap((p, i) => [{ p, battery: false }, ...(st.at[i] ? [{ p: st.at[i], battery: true }] : [])]))
        break
      case 'lights':
        this._setLights(true)
        try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
        this._next()
        return
      case 'done':
        this._complete()
        return
    }
    this._goal()
  }

  _goal() {
    const st = this.cur
    if (!st?.goal || this.over) {
      hidePill('gfgoal')
      return
    }
    showPill('gfgoal', t(st.goal, { n: this._got, max: BATTERIES }))
  }

  _beamAt([x, z]) {
    this._beam.position.set(x * this.B, (STORY_Y + 7) * this.B, z * this.B)
    this._beam.visible = true
  }

  _radio(text) {
    showPill('gfradio', text)
    this._radioLeft = RADIO_S
  }

  _scene(lines) {
    this._waitScene = true
    let i = 0
    openScreen(this.s, {
      title: t('gfMissionTitle', { n: this.mission + 1, name: t(`gfMission_${MISSION_IDS[this.mission]}`) }),
      build: (body, close) => {
        const p = document.createElement('p')
        p.className = 'story-line'
        const who = document.createElement('b')
        const line = document.createElement('span')
        p.append(who, line)
        const next = document.createElement('button')
        next.type = 'button'
        next.className = 'camp-screen-btn'
        const show = () => {
          who.textContent = t(WHO[lines[i][0]])
          line.textContent = t(lines[i][1])
          next.textContent = i < lines.length - 1 ? t('gfNext') : t('gfGo')
        }
        next.addEventListener('click', () => {
          if (i < lines.length - 1) {
            i++
            show()
          } else close()
        })
        body.append(p, next)
        show()
        setTimeout(() => next.focus(), 0)
      },
      onClose: () => {
        if (!this._waitScene) return
        this._waitScene = false
        this._next()
      },
    })
  }

  // Zombies arrive one at a time, SPAWN_GAP_S apart.
  _queue(list) {
    this._spawnQ = list
    this._spawnT = 0
  }

  _spawnOne({ p: [x, z], battery }) {
    const s = this.s
    const zb = s._makeZombie(++s._zid, x + 0.5, STORY_Y + 1, z + 0.5, zombieHealth(1), false)
    if (!zb) return
    zb.extra = true
    zb.noSun = true
    zb.gfBattery = battery
    if (battery) {
      // A battery glowing blue in its hands.
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.35 * this.B, 0.5 * this.B, 0.25 * this.B), new THREE.MeshBasicMaterial({ color: 0x4ac8ff }))
      m.position.set(0, 1.1 * this.B, 0.35 * this.B)
      zb.group.add(m)
    }
    this._list.push(zb)
  }

  _gone(zb) {
    return !(zb.health > 0) || !this.s.zombies.includes(zb)
  }

  // A zombie down (SurvivalZombies._onZombieKilled).
  onKill(z) {
    const s = this.s
    if (!this._list.includes(z)) return
    const at = [z.x, (z.y || STORY_Y + 1) + 1, z.z]
    // The very first one spits out coins (the story's loot moment).
    if (this.cur?.first && !this._firstKill) {
      this._firstKill = true
      s.zloot?.spawn({ kind: 'coins', n: FIRST_COINS }, ...at)
    }
    // A battery zombie drops its battery.
    if (z.gfBattery) this._dropBattery(at)
    // Running dry: a bullet box (story zombies are few).
    if (s.zloot?._lowAmmo?.()) s.zloot.spawn({ kind: 'ammo', n: ammoFor(s.weaponId, CHEST_LOOT.ammo) }, ...at)
  }

  _dropBattery([x, , z]) {
    const B = this.B
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.4 * B, 0.6 * B, 0.3 * B), new THREE.MeshBasicMaterial({ color: 0x4ac8ff, fog: false }))
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.18 * B, 0.12 * B, 0.14 * B), new THREE.MeshBasicMaterial({ color: 0xe8e8e8, fog: false }))
    cap.position.y = 0.36 * B
    m.add(cap)
    m.name = 'gf-battery'
    this._group.add(m)
    this._battery.push({ m, x, y: STORY_Y + 1.5, z, age: 0 })
  }

  _setLights(on) {
    this.lit = on
    const bm = this.s.bm
    bm._suppressUndoRecording = true
    for (const [x, z] of TOWERS) {
      const id = on ? 'glowstone' : 'redstonelamp'
      if (bm.getBlockAt(x, STORY_Y + 7, z) !== id) {
        bm.removeBlock(x, STORY_Y + 7, z)
        bm.placeBlock(x, STORY_Y + 7, z, id, true)
        this.s._placed.set(bm._key(x, STORY_Y + 7, z), id)
      }
    }
    bm._suppressUndoRecording = false
    for (const c of this._cones) c.visible = on
    this._handle.rotation.x = on ? 0.6 : -0.6
    this._handle.material.color.set(on ? 0x4ad04a : 0xd03a2a)
  }

  _complete() {
    const s = this.s
    hidePill('gfgoal')
    const done = storyDone()
    const n = this.mission + 1
    if (n > done) {
      saveStoryDone(n)
      s._earn(MISSION_COINS, 'quests')
      this.paid += MISSION_COINS
    }
    try { audioEngine.playSpecial?.('firework') } catch { /* no audio */ }
    s._message?.(t('gfMissionDone', { n }), DONE_S)
    this._doneLeft = DONE_S
  }

  // ---- Each frame (BuildSurvival.update) ----

  update(dt) {
    const s = this.s
    if (!s.active || this.over) return
    // The gold fog: thick until the floodlights are on, thinner in the camp.
    const sky = s.bm.sky
    // A still, clear day under the fog (held like Deathmatch's sky; a
    // new game or Photo Mode can drop it, so it's held again).
    if (sky?.arenaSky && sky._arena !== this._held) this._held = sky.arenaSky('day', 'clear')
    if (sky) {
      sky.goldFog = 1
      const p = s.bodyPos()
      const inCamp = p.x >= CAMP.x0 - 2
      const want = this.lit && inCamp ? FOG_LIT : FOG_FAR
      sky.goldFogFar += (want - sky.goldFogFar) * Math.min(1, dt * 1.5)
      this._dome.scale.setScalar(sky.goldFogFar * 1.05 * this.B)
    }
    const cam = s.bm.camera.position
    this._dome.position.copy(cam)
    const p = s.bodyPos()
    // Fell off somehow: back to the start of the mission's place.
    if (p.y < STORY_Y - 6) this.placePlayer()
    if (this._radioLeft > 0) {
      this._radioLeft -= dt
      if (this._radioLeft <= 0) hidePill('gfradio')
    }
    this._beam.rotation.y += dt
    // Batteries bob and spin; walk into one to pick it up.
    for (const b of [...this._battery]) {
      b.age += dt
      b.m.position.set(b.x * this.B, (b.y + Math.sin(b.age * 3) * 0.15) * this.B, b.z * this.B)
      b.m.rotation.y += dt * 2
      if (!s.dead && Math.hypot(p.x - b.x, p.z - b.z) < PICK_R && Math.abs(p.y - STORY_Y - 1) < 2.5) {
        this._battery = this._battery.filter((o) => o !== b)
        b.m.removeFromParent()
        b.m.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose() } })
        this._got++
        try { audioEngine.playSpecial?.('chime') } catch { /* no audio */ }
        this._goal()
      }
    }
    if (this._doneLeft > 0) {
      this._doneLeft -= dt
      if (this._doneLeft <= 0) this._afterDone()
      return
    }
    if (this._spawnQ.length) {
      this._spawnT -= dt
      if (this._spawnT <= 0) {
        this._spawnOne(this._spawnQ.shift())
        this._spawnT = SPAWN_GAP_S
      }
    }
    const st = this.cur
    if (!st || s.dead || screenOpen()) return
    if (st.do === 'goto') {
      if (Math.hypot(p.x - st.at[0], p.z - st.at[1]) < st.r) this._next()
    } else if (st.do === 'kill') {
      if (!this._spawnQ.length && this._list.every((zb) => this._gone(zb))) this._next()
    } else if (st.do === 'batteries') {
      if (this._got >= BATTERIES) {
        // Any left over wander off into the fog.
        for (const zb of this._list) {
          if (this._gone(zb)) continue
          s._removeZombie(zb)
          s.zombies = s.zombies.filter((o) => o !== zb)
        }
        this._spawnQ = []
        this._next()
      }
    }
  }

  // Mission done: on to the next one, or the end card if that's all for now.
  _afterDone() {
    if (this.mission + 1 < PLAYABLE) {
      this.mission++
      this._startMission()
      return
    }
    this.over = true
    this.won = true
    hidePill('gfradio')
    this.s._win()
  }

  hudText() {
    return t('gfHud', { n: this.mission + 1, max: MISSION_IDS.length })
  }

  // The end card's words (SurvivalDeath._die).
  endText(won) {
    if (won) return { title: t('gfEndWinTitle', { n: this.mission + 1 }), text: t('gfEndWinText', { n: this.paid }) }
    return { title: t('gfEndLoseTitle'), text: t('gfEndLoseText', { n: this.mission + 1 }) }
  }

  // The Play Again button's words, and the mission it starts.
  againKey(won) {
    return won ? 'gfAgainBtn' : 'gfRetryBtn'
  }

  againMission() {
    if (this.won) return this.mission + 1 < PLAYABLE ? this.mission + 1 : 0
    return this.mission
  }

  dispose() {
    document.body.classList.remove('goldfog-on')
    hidePill('gfgoal')
    hidePill('gfradio')
    if (this._waitScene) {
      this._waitScene = false
      closeScreen(false)
    }
    const sky = this.s.bm.sky
    if (sky) sky.goldFog = 0
    if (this._held && sky?._arena === this._held) sky.arenaSkyEnd()
    this.nana?.removeFromParent()
    this.nana?.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose?.() } })
    this.nana = null
    this._group.removeFromParent()
    this._group.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.dispose()
      o.material.dispose()
    })
  }
}
