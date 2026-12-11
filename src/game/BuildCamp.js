// Map 3's safe zone in Play (2026-10-04, Gaymi: "make this place the safe
// zone and add npc the npc will be minecraft character and make a trader,
// upgrader, and ammo fill also make a place for quest"). Owned by
// BuildSurvival (`survival.camp`), set up only on Map 3, whose generator
// reports the walled camp and where each NPC stands (Map3Generator.js's
// `safeZone`).
//
// - Inside the camp walls zombies can't reach you: they don't spawn there,
//   can't walk in (BuildSurvival stops them at the edge) and can't hit you.
// - Four NPCs (skins made in Design a Skin, NPC_SKINS) stand in front of
//   the tents and the quest board, each with a name tag; walk up, look at
//   one and press the use key to talk: it opens the Shop (PlayShop.js) on
//   their tab - Items, Upgrades, Ammo or Quests. Since 2026-11-01 the Shop
//   key (B) opens the same thing anywhere, on every map.
// - Coins come from kills (COIN_PER_KILL) and cleared waves
//   (COIN_PER_WAVE), and only last for that game of Play.
// - A Trophy Room against one wall (CampTrophies.js, 2026-11-01).
// - Now and then a siege makes it unsafe for a while (CampSiege.js).
// - A Daily Lucky Wheel (CampWheel.js, 2026-11-06) and a Treehouse
//   (CampTreehouse.js, 2026-11-06).
// - The Plaza: the Zombie Newspaper, the Lost & Found box, Pinball and
//   Chess (CampPlaza.js, 2026-11-06).
// - The Zombie Museum (CampMuseum.js) and Dr. Goo's lab, where the Story
//   Campaign is told (Campaign.js), 2026-11-06.
// - Pet Races (CampRace.js) and the Shop Stand (CampStand.js), 2026-11-27.
import * as THREE from 'three'
import { buildTexturedCharacter, loadSkinTexture } from './MenuAvatar3D.js'
import { t } from './i18n.js'
import { MOB_HEIGHT } from './PlayRules.js'
import { CampTrophies } from './CampTrophies.js'
import { CampAquarium } from './CampAquarium.js'
import { CampZoo } from './CampZoo.js'
import { CampWheel } from './CampWheel.js'
import { CampTreehouse } from './CampTreehouse.js'
import { CampPlaza, WIDE as PLAZA_WIDE } from './CampPlaza.js'
import { CampMuseum, WIDE as MUSEUM_WIDE } from './CampMuseum.js'
import { Campaign, WIDE as LAB_WIDE } from './Campaign.js'
import { CampRace } from './CampRace.js'
import { CampFossils } from './CampFossils.js'
import { CampStand } from './CampStand.js'
import { CampFireworks } from './CampFireworks.js'
import { CampLanterns } from './CampLanterns.js'
import { CampMayor } from './CampMayor.js'
import { CampBoardGames } from './CampBoardGames.js'
import { CampJigsaw } from './CampJigsaw.js'
import { CampJukebox } from './CampJukebox.js'
import { CampBoats } from './CampBoats.js'
import { CampCalendar } from './CampCalendar.js'
import { CampTelescope } from './CampTelescope.js'
import { CampForecast } from './CampForecast.js'
import { CampDarts } from './CampDarts.js'
import { CampArmWrestle } from './CampArmWrestle.js'
import { CampFlowers } from './CampFlowers.js'
import { CampHorseshoes } from './CampHorseshoes.js'
import { CampHighStriker } from './CampHighStriker.js'
import { CampAirHockey } from './CampAirHockey.js'
import { CampMarbles } from './CampMarbles.js'
import { CampTub } from './PetBath.js'
import { CampHammock } from './CampHammock.js'
import { CampSeesaw } from './CampSeesaw.js'
import { CampHopscotch } from './CampHopscotch.js'
import { CampTops } from './CampTops.js'
import { CampWobble } from './CampWobble.js'
import { CampBirdFeeder } from './CampBirdFeeder.js'
import { CampTireSwing } from './CampTireSwing.js'
import { CampPlinko } from './CampPlinko.js'
import { CampJuggling } from './CampJuggling.js'
import { CampCoinPusher } from './CampCoinPusher.js'
import { CampJacks } from './CampJacks.js'
import { CampCottonCandy } from './CampCottonCandy.js'
import { CampSpirograph } from './CampSpirograph.js'
import { CampRingToss } from './CampRingToss.js'
import { CampHookDuck } from './CampHookDuck.js'
import { CampSouvenirs } from './CampSouvenirs.js'
import { CampMorse } from './CampMorse.js'
import { CampGeodes } from './CampGeodes.js'
import { CampCards } from './CampCards.js'
import { paintStyledName } from './NameChatStyles.js'

export const COIN_PER_KILL = 10
export const COIN_PER_WAVE = 50
const TALK_RANGE = 3.2 // blocks
// Each NPC's skin, made in GayZ's own Design a Skin (2026-10-05, Gaymi:
// "remake these characters go on gayz design a skin" - the first ones were
// plain painted Minecraft-style colors).
export const NPC_SKINS = {
  trader: '/images/npc/trader.png',
  upgrader: '/images/npc/upgrader.png',
  ammo: '/images/npc/ammo.png',
  quest: '/images/npc/quest.png',
}

// A name over someone's head: just the words, with a dark outline so they
// read on any sky (2026-10-26, Gaymi: "just write the name above the
// player, don't add the colour rectangle behind it"). Used for the camp's
// people, the players on a server (PlayNet) and in Build Together.
// style: a bought name style id (NameChatStyles.js), '' = plain white.
export function nameTag(text, B, style = '') {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const ctx = c.getContext('2d')
  ctx.font = 'bold 28px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  paintStyledName(ctx, text, 128, 32, style)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
  sprite.scale.set(1.7 * B, 0.42 * B, 1)
  sprite.position.y = (MOB_HEIGHT + 0.4) * B
  sprite.userData.text = text
  sprite.userData.style = style
  return sprite
}

export class BuildCamp {
  // display: just the NPCs standing in the camp while building in the
  // Map Editor (BuildMode keeps one while Map 3 is open and Play isn't) -
  // no shop, no prompt; they only turn to watch the camera.
  constructor(survival, zone, blockSize, { display = false, buildMode = null } = {}) {
    this.s = survival
    this.bm = buildMode || survival.bm
    this.display = display
    this.zone = zone
    this.B = blockSize
    this.npcs = []
    this._building = true
    if (!display) this._ensureDom()
    this._spawnNpcs()
  }

  // Strictly inside the camp's walls (x/z in blocks: the open ground runs
  // from x0 + 1 up to x1, the wall cells' own edges). margin grows it the
  // same amount on every side - it used to shrink the far (+x/+z) sides
  // instead, so zombies spawned in the camp's last row along those walls
  // (2026-10-16, "dont make these zombies etc come into safe zone").
  inside(x, z, margin = 0) {
    const zn = this.zone
    return x > zn.x0 + 1 - margin && x < zn.x1 + margin && z > zn.z0 + 1 - margin && z < zn.z1 + margin
  }

  _spawnNpcs() {
    const spots = this.zone.npcSpots || {}
    for (const id of Object.keys(NPC_SKINS)) {
      const spot = spots[id]
      if (!spot) continue
      const group = new THREE.Group()
      const [x, z] = spot
      const npc = { id, x: x + 0.5, z: z + 0.5, y: 0, group, body: null, t: Math.random() * 6 }
      group.position.set(npc.x * this.B, 0, npc.z * this.B)
      group.add(nameTag(t(`campNpc_${id}`), this.B))
      this.bm.scene.add(group)
      this.npcs.push(npc)
      // Each body arrives when its skin has loaded.
      loadSkinTexture(NPC_SKINS[id]).then((skin) => {
        if (!this.npcs.includes(npc)) return
        const body = buildTexturedCharacter(skin)
        const sc = (MOB_HEIGHT * this.B) / 32
        body.scale.setScalar(sc)
        body.position.y = 2 * sc
        group.add(body)
        npc.body = body
      }).catch(() => {
        // No skin: just the name tag.
      })
    }
  }

  dispose() {
    for (const npc of this.npcs) {
      this.bm.scene.remove(npc.group)
      npc.group.traverse((o) => {
        if (!o.isMesh && !o.isSprite) return
        o.geometry?.dispose?.()
        for (const m of [].concat(o.material)) {
          if (o.isSprite) m.map?.dispose()
          m.dispose()
        }
      })
    }
    this.npcs = []
    this.trophies?.dispose()
    this.trophies = null
    this.aquarium?.dispose()
    this.aquarium = null
    this.zoo?.dispose()
    this.zoo = null
    this.wheel?.dispose()
    this.wheel = null
    this.treehouse?.dispose()
    this.treehouse = null
    this.plaza?.dispose()
    this.plaza = null
    this.museum?.dispose()
    this.museum = null
    this.lab?.dispose()
    this.race?.dispose()
    this.race = null
    this.fossils?.dispose()
    this.fossils = null
    this.stand?.dispose()
    this.stand = null
    this.fireworks?.dispose()
    this.fireworks = null
    this.lanterns?.dispose()
    this.lanterns = null
    this.boardGames?.dispose()
    this.boardGames = null
    this.jigsaw?.dispose()
    this.jigsaw = null
    this.jukebox?.dispose()
    this.jukebox = null
    this.mayor?.dispose()
    this.mayor = null
    this.boats?.dispose()
    this.boats = null
    this.calendar?.dispose()
    this.calendar = null
    this.telescope?.dispose()
    this.telescope = null
    this.weatherBoard?.dispose()
    this.weatherBoard = null
    this.darts?.dispose()
    this.darts = null
    this.cards?.dispose()
    this.cards = null
    this.arm?.dispose()
    this.arm = null
    this.flowers?.dispose()
    this.flowers = null
    this.hockey?.dispose()
    this.hockey = null
    this.marbles?.dispose()
    this.marbles = null
    this.shoes?.dispose()
    this.shoes = null
    this.striker?.dispose()
    this.striker = null
    this.tub?.dispose()
    this.tub = null
    this.hammock?.dispose()
    this.hammock = null
    this.seesaw?.dispose()
    this.seesaw = null
    this.hopscotch?.dispose()
    this.hopscotch = null
    this.tops?.dispose()
    this.tops = null
    this.wobble?.dispose()
    this.wobble = null
    this.feeder?.dispose()
    this.feeder = null
    this.swing?.dispose()
    this.swing = null
    this.plinko?.dispose()
    this.plinko = null
    this.juggle?.dispose()
    this.juggle = null
    this.pusher?.dispose()
    this.pusher = null
    this.jacks?.dispose()
    this.jacks = null
    this.candy?.dispose()
    this.candy = null
    this.spiro?.dispose()
    this.spiro = null
    this.ringToss?.dispose()
    this.ringToss = null
    this.duck?.dispose()
    this.duck = null
    this.souvenirs?.dispose()
    this.souvenirs = null
    this.morse?.dispose()
    this.morse = null
    this.geodes?.dispose()
    this.geodes = null
    this.lab = null
    this.s?.pizza?.disposeCounter()
    if (this._prompt) this._prompt.style.display = 'none'
  }

  // --- talking to NPCs ---

  // The NPC you're looking at, close enough to talk to.
  _facingNpc() {
    const p = this.bm.tryMode.pos
    const yaw = this.bm._yaw
    const fx = -Math.sin(yaw)
    const fz = -Math.cos(yaw)
    let best = null
    let bestD = TALK_RANGE
    for (const npc of this.npcs) {
      const dx = npc.x - p.x
      const dz = npc.z - p.z
      const d = Math.hypot(dx, dz)
      if (d > bestD || d < 0.01) continue
      if ((dx * fx + dz * fz) / d < 0.6) continue
      best = npc
      bestD = d
    }
    return best
  }

  // The use key / right-click while playing. True if an NPC was there.
  use() {
    const shop = this.s.shop
    if (!shop) return false
    if (shop.panelOpen) return true
    // Up in a party mode's sky arena the camp is far below: nothing here
    // to use (2026-11-28, the Quest Board's prompt showed in Quiz Show).
    if (this.s?.party?.sky) return false
    // Looking through the Telescope: stop (CampTelescope.js).
    if (this.telescope?.looking) return this.telescope.use()
    // Lying in the Hammock: Use gets you up (CampHammock.js).
    if (this.hammock?.lying) return this.hammock.use()
    // In the Museum's Fossil Hall (CampFossils.js): back down.
    if (this.fossils?.use()) return true
    // In a Bumper Boat: back down (CampBoats.js).
    if (this.boats?.riding && this.boats.use()) return true
    // Jacks (CampJacks.js) - early, like its prompt (squeezed in near others).
    if (this.jacks?.use()) return true
    // Cotton Candy (CampCottonCandy.js) - early too, for the same reason.
    if (this.candy?.use()) return true
    // Spirograph (CampSpirograph.js) - early too, squeezed in the same way.
    if (this.spiro?.use()) return true
    // Ring Toss (CampRingToss.js) - early too, squeezed in the same way.
    if (this.ringToss?.use()) return true
    // Hook a Duck (CampHookDuck.js) - early too, squeezed in the same way.
    if (this.duck?.use()) return true
    // Souvenir Shelf (CampSouvenirs.js) - early too, squeezed in the same way.
    if (this.souvenirs?.use()) return true
    // Morse Radio (CampMorse.js) - early too, squeezed in the same way.
    if (this.morse?.use()) return true
    // Geode Table (CampGeodes.js) - early too, squeezed in the same way.
    if (this.geodes?.use()) return true
    // Pet Races (CampRace.js): the post, or Cheer during a race.
    if (this.race?.use()) return true
    // The Shop Stand (CampStand.js).
    if (this.stand?.use()) return true
    // The Fireworks Stand (CampFireworks.js).
    if (this.fireworks?.use()) return true
    // The Sky Lantern table (CampLanterns.js).
    if (this.lanterns?.use()) return true
    // The Board Games table (CampBoardGames.js).
    if (this.boardGames?.use()) return true
    // The Photo Jigsaw table (CampJigsaw.js).
    if (this.jigsaw?.use()) return true
    // The Jukebox and Song Maker (CampJukebox.js).
    if (this.jukebox?.use()) return true
    // The Bumper Boats dock post (CampBoats.js).
    if (this.boats?.use()) return true
    // The Telescope (CampTelescope.js) - first while looking through it.
    if (this.telescope?.use()) return true
    // The Weather Forecast board (CampForecast.js).
    if (this.weatherBoard?.use()) return true
    // The Dart Board (CampDarts.js).
    if (this.darts?.use()) return true
    // The Zombie Cards table (CampCards.js).
    if (this.cards?.use()) return true
    // The Arm Wrestling table (CampArmWrestle.js).
    if (this.arm?.use()) return true
    // The Flower Show planter (CampFlowers.js).
    if (this.flowers?.use()) return true
    // The Air Hockey table (CampAirHockey.js).
    if (this.hockey?.use()) return true
    // The Marbles ring (CampMarbles.js).
    if (this.marbles?.use()) return true
    // The Horseshoes pit (CampHorseshoes.js).
    if (this.shoes?.use()) return true
    // The High Striker (CampHighStriker.js).
    if (this.striker?.use()) return true
    // The Pet Bath tub (PetBath.js).
    if (this.tub?.use()) return true
    // The Hammock (CampHammock.js).
    if (this.hammock?.use()) return true
    // The Seesaw (CampSeesaw.js).
    if (this.seesaw?.use()) return true
    // Hopscotch (CampHopscotch.js).
    if (this.hopscotch?.use()) return true
    // Spinning Tops (CampTops.js).
    if (this.tops?.use()) return true
    // Wobble Tower (CampWobble.js).
    if (this.wobble?.use()) return true
    // Bird Feeder (CampBirdFeeder.js).
    if (this.feeder?.use()) return true
    // Tire Swing (CampTireSwing.js).
    if (this.swing?.use()) return true
    // Plinko (CampPlinko.js).
    if (this.plinko?.use()) return true
    // Juggling (CampJuggling.js).
    if (this.juggle?.use()) return true
    // The Coin Pusher (CampCoinPusher.js).
    if (this.pusher?.use()) return true
    // The December Door Calendar (CampCalendar.js).
    if (this.calendar?.use()) return true
    // The Lucky Wheel (CampWheel.js).
    if (this.wheel?.use()) return true
    // The Treehouse's ladder (CampTreehouse.js).
    if (this.treehouse?.use()) return true
    // The Plaza's stations (CampPlaza.js).
    if (this.plaza?.use()) return true
    // The Museum and Dr. Goo's lab (CampMuseum.js, Campaign.js).
    if (this.museum?.use()) return true
    if (this.lab?.use()) return true
    // The Pizza counter (PizzaDelivery.js).
    if (this.s?.pizza?.use()) return true
    const npc = this._facingNpc()
    if (!npc) return false
    shop.openPanel(npc.id)
    return true
  }

  update(dt) {
    const cam = this.bm.camera.position
    const p = this.display ? { x: cam.x / this.B, z: cam.z / this.B } : this.bm.tryMode.pos
    const view = this.bm.viewDistance?.() ?? Infinity
    for (const npc of this.npcs) {
      npc.t += dt
      // Turn to watch you when you're close; breathe a little.
      const dx = p.x - npc.x
      const dz = p.z - npc.z
      // Past the view distance (in the fog) they aren't drawn at all.
      npc.group.visible = Math.hypot(dx, dz) <= view
      if (Math.hypot(dx, dz) < 8) npc.group.rotation.y = THREE.MathUtils.lerp(npc.group.rotation.y, Math.atan2(dx, dz), Math.min(1, dt * 4))
      if (npc.body) {
        const lp = npc.body.limbPivots
        const sway = Math.sin(npc.t * 1.6) * 0.06
        lp.armR.rotation.x = sway
        lp.armL.rotation.x = -sway
      }
    }
    if (this.display) return
    // The Trophy Room goes up on the first frame, once the camp farm's
    // Crop Plots are back in (they'd be in its way).
    if (!this.trophies) {
      this.trophies = new CampTrophies(this)
      this.trophies.build()
      // The Aquarium beside it (CampAquarium.js).
      this.aquarium = new CampAquarium(this)
      this.aquarium.build(this.trophies.spot)
      // And the Zombie Zoo, clear of both (CampZoo.js).
      this.zoo = new CampZoo(this)
      const taken = [this.trophies.spot && { ...this.trophies.spot, wide: 8 }, this.aquarium.spot && { ...this.aquarium.spot, wide: 5 }].filter(Boolean)
      this.zoo.build(taken)
      // The Lucky Wheel, clear of all three (CampWheel.js).
      if (this.zoo.spot) taken.push({ ...this.zoo.spot, wide: 8 })
      this.wheel = new CampWheel(this)
      this.wheel.build(taken)
      // And the Treehouse (CampTreehouse.js).
      if (this.wheel.spot) taken.push({ ...this.wheel.spot, wide: 4 })
      this.treehouse = new CampTreehouse(this)
      this.treehouse.build(taken)
      // And the Plaza (CampPlaza.js).
      if (this.treehouse.spot) taken.push({ ...this.treehouse.spot, wide: 5 })
      this.plaza = new CampPlaza(this)
      this.plaza.build(taken)
      if (this.plaza.spot) taken.push({ ...this.plaza.spot, wide: PLAZA_WIDE })
      // The Museum and Dr. Goo's lab (CampMuseum.js, Campaign.js).
      this.museum = new CampMuseum(this)
      this.museum.build(taken)
      if (this.museum.spot) taken.push({ ...this.museum.spot, wide: MUSEUM_WIDE })
      this.lab = new Campaign(this)
      this.lab.build(taken)
      // The Pizza counter (PizzaDelivery.js, 2026-11-09).
      if (this.lab.spot) taken.push({ ...this.lab.spot, wide: LAB_WIDE })
      const pz = this.s?.pizza?.buildCounter(this, taken)
      if (pz) taken.push({ ...pz, wide: 3 })
      // The Pet Races post, on open ground (CampRace.js, 2026-11-27).
      this.race = new CampRace(this)
      this.race.build(taken)
      if (this.race.spot) taken.push({ ...this.race.spot, wide: 2 })
      // The Shop Stand, on open ground too (CampStand.js, 2026-11-27).
      this.stand = new CampStand(this)
      this.stand.build(taken)
      if (this.stand.spot) taken.push({ ...this.stand.spot, wide: 2 })
      // The Fireworks Stand, on open ground too (CampFireworks.js, 2026-11-29).
      this.fireworks = new CampFireworks(this)
      this.fireworks.build(taken)
      if (this.fireworks.spot) taken.push({ ...this.fireworks.spot, wide: 2 })
      // The December Door Calendar, Nov 24 - Dec 31 (CampCalendar.js, 2026-11-29).
      this.calendar = new CampCalendar(this)
      this.calendar.build(taken)
      if (this.calendar.spot) taken.push({ ...this.calendar.spot, wide: 4 })
      // The Sky Lantern table, on open ground (CampLanterns.js, 2026-11-29).
      this.lanterns = new CampLanterns(this)
      this.lanterns.build(taken)
      if (this.lanterns.spot) taken.push({ ...this.lanterns.spot, wide: 1 })
      // The Board Games table, as close to the Plaza booth as fits (CampBoardGames.js, 2026-11-29).
      this.boardGames = new CampBoardGames(this)
      this.boardGames.build(taken, this.plaza?.spot || null)
      if (this.boardGames.spot) taken.push({ ...this.boardGames.spot, wide: 1 })
      // The Photo Jigsaw table, on its own block (CampJigsaw.js, 2026-11-29).
      this.jigsaw = new CampJigsaw(this)
      this.jigsaw.build(taken, this.boardGames?.spot || null)
      if (this.jigsaw.spot) taken.push({ ...this.jigsaw.spot, wide: 1 })
      // The Jukebox and Song Maker, on its own block (CampJukebox.js, 2026-11-30).
      this.jukebox = new CampJukebox(this)
      this.jukebox.build(taken)
      if (this.jukebox.spot) taken.push({ ...this.jukebox.spot, wide: 1 })
      // The Camp Mayor's podium and vote (CampMayor.js, 2026-11-29).
      this.mayor = new CampMayor(this)
      this.mayor.build(taken)
      if (this.mayor.spot) taken.push({ ...this.mayor.spot, wide: 1 })
      // The Bumper Boats dock post; the lagoon is up in the sky (CampBoats.js, 2026-11-29).
      this.boats = new CampBoats(this)
      this.boats.build(taken)
      if (this.boats.spot) taken.push({ ...this.boats.spot, wide: 1 })
      // The Telescope and its Star Book, on open ground (CampTelescope.js, 2026-12-02).
      this.telescope = new CampTelescope(this)
      this.telescope.build(taken)
      if (this.telescope.spot) taken.push({ ...this.telescope.spot, wide: 1 })
      // The Weather Forecast board, on open ground (CampForecast.js, 2026-12-02).
      this.weatherBoard = new CampForecast(this)
      this.weatherBoard.build(taken)
      if (this.weatherBoard.spot) taken.push({ ...this.weatherBoard.spot, wide: 2 })
      // The Dart Board, on one free block (CampDarts.js, 2026-12-03).
      this.darts = new CampDarts(this)
      this.darts.build(taken)
      if (this.darts.spot) taken.push({ ...this.darts.spot, wide: 1 })
      // The Zombie Cards table, on one free block (CampCards.js, 2026-12-03).
      this.cards = new CampCards(this)
      this.cards.build(taken)
      if (this.cards.spot) taken.push({ ...this.cards.spot, wide: 1 })
      // The Arm Wrestling table, on one free block (CampArmWrestle.js, 2026-12-03).
      this.arm = new CampArmWrestle(this)
      this.arm.build(taken)
      if (this.arm.spot) taken.push({ ...this.arm.spot, wide: 1 })
      // The Flower Show planter, on one free block (CampFlowers.js, 2026-12-03).
      this.flowers = new CampFlowers(this)
      this.flowers.build(taken)
      if (this.flowers.spot) taken.push({ ...this.flowers.spot, wide: 1 })
      // The Air Hockey table, on one free block (CampAirHockey.js, 2026-12-03).
      this.hockey = new CampAirHockey(this)
      this.hockey.build(taken)
      if (this.hockey.spot) taken.push({ ...this.hockey.spot, wide: 1 })
      // The Marbles ring, on one free block (CampMarbles.js, 2026-12-04).
      this.marbles = new CampMarbles(this)
      this.marbles.build(taken)
      if (this.marbles.spot) taken.push({ ...this.marbles.spot, wide: 1 })
      // The Horseshoes pit, on one free block (CampHorseshoes.js, 2026-12-05).
      this.shoes = new CampHorseshoes(this)
      this.shoes.build(taken)
      if (this.shoes.spot) taken.push({ ...this.shoes.spot, wide: 1 })
      // The High Striker tower, on one free block (CampHighStriker.js, 2026-12-05).
      this.striker = new CampHighStriker(this)
      this.striker.build(taken)
      if (this.striker.spot) taken.push({ ...this.striker.spot, wide: 1 })
      // The Pet Bath tub, on one free block (PetBath.js, 2026-12-05).
      this.tub = new CampTub(this)
      this.tub.build(taken)
      if (this.tub.spot) taken.push({ ...this.tub.spot, wide: 1 })
      // The Hammock, on a free 2-block strip (CampHammock.js, 2026-12-05).
      this.hammock = new CampHammock(this)
      this.hammock.build(taken)
      if (this.hammock.spot) taken.push({ ...this.hammock.spot, wide: this.hammock.wide })
      // The Seesaw, on a free 2-block strip (CampSeesaw.js, 2026-12-05).
      this.seesaw = new CampSeesaw(this)
      this.seesaw.build(taken)
      if (this.seesaw.spot) taken.push({ ...this.seesaw.spot, wide: this.seesaw.wide })
      // Hopscotch, a chalk board on a free 2-block strip (CampHopscotch.js, 2026-12-05).
      this.hopscotch = new CampHopscotch(this)
      this.hopscotch.build(taken)
      if (this.hopscotch.spot) taken.push({ ...this.hopscotch.spot, wide: this.hopscotch.wide })
      // Spinning Tops, a little dish on one free block (CampTops.js, 2026-12-05).
      this.tops = new CampTops(this)
      this.tops.build(taken)
      if (this.tops.spot) taken.push({ ...this.tops.spot, wide: 1 })
      // Wobble Tower, a little table on one free block (CampWobble.js, 2026-12-05).
      this.wobble = new CampWobble(this)
      this.wobble.build(taken)
      if (this.wobble.spot) taken.push({ ...this.wobble.spot, wide: 1 })
      // Bird Feeder, a feeder on a post on one free block (CampBirdFeeder.js, 2026-12-05).
      this.feeder = new CampBirdFeeder(this)
      this.feeder.build(taken)
      if (this.feeder.spot) taken.push({ ...this.feeder.spot, wide: 1 })
      // Tire Swing, a frame with a tire and a hay bale on one free block (CampTireSwing.js, 2026-12-05).
      this.swing = new CampTireSwing(this)
      this.swing.build(taken)
      if (this.swing.spot) taken.push({ ...this.swing.spot, wide: 1 })
      // Plinko, an upright peg board on one free block (CampPlinko.js, 2026-12-05).
      this.plinko = new CampPlinko(this)
      this.plinko.build(taken)
      if (this.plinko.spot) taken.push({ ...this.plinko.spot, wide: 1 })
      // The Juggling stand, on one free block (CampJuggling.js, 2026-12-05).
      this.juggle = new CampJuggling(this)
      this.juggle.build(taken)
      if (this.juggle.spot) taken.push({ ...this.juggle.spot, wide: 1 })
      // The Coin Pusher arcade, on one free block (CampCoinPusher.js, 2026-12-05).
      this.pusher = new CampCoinPusher(this)
      this.pusher.build(taken)
      if (this.pusher.spot) taken.push({ ...this.pusher.spot, wide: 1 })
      // The Jacks rug, on one free block (CampJacks.js, 2026-12-05).
      this.jacks = new CampJacks(this)
      this.jacks.build(taken)
      if (this.jacks.spot) taken.push({ ...this.jacks.spot, wide: 1 })
      // The Cotton Candy cart, squeezed in on one free block (CampCottonCandy.js, 2026-12-06).
      this.candy = new CampCottonCandy(this)
      this.candy.build(taken)
      if (this.candy.spot) taken.push({ ...this.candy.spot, wide: 1 })
      // The Spirograph table, squeezed in on one free block too (CampSpirograph.js, 2026-12-06).
      this.spiro = new CampSpirograph(this)
      this.spiro.build(taken)
      if (this.spiro.spot) taken.push({ ...this.spiro.spot, wide: 1 })
      // The Ring Toss table, squeezed in on one free block too (CampRingToss.js, 2026-12-06).
      this.ringToss = new CampRingToss(this)
      this.ringToss.build(taken)
      if (this.ringToss.spot) taken.push({ ...this.ringToss.spot, wide: 1 })
      // The Hook a Duck tub, squeezed in on one free block too (CampHookDuck.js, 2026-12-06).
      this.duck = new CampHookDuck(this)
      this.duck.build(taken)
      if (this.duck.spot) taken.push({ ...this.duck.spot, wide: 1 })
      // The Souvenir Shelf, squeezed in on one free block too (CampSouvenirs.js, 2026-12-07).
      this.souvenirs = new CampSouvenirs(this)
      this.souvenirs.build(taken)
      if (this.souvenirs.spot) taken.push({ ...this.souvenirs.spot, wide: 1 })
      // The Morse Radio, squeezed in on one free block too (CampMorse.js, 2026-12-07).
      this.morse = new CampMorse(this)
      this.morse.build(taken)
      if (this.morse.spot) taken.push({ ...this.morse.spot, wide: 1 })
      // The Geode Table, squeezed in on one free block too (CampGeodes.js, 2026-12-07).
      this.geodes = new CampGeodes(this)
      this.geodes.build(taken)
      if (this.geodes.spot) taken.push({ ...this.geodes.spot, wide: 1 })
      // The Museum's Fossil Hall, up in the sky when you visit (CampFossils.js).
      this.fossils = new CampFossils(this)
      this.taken = taken
    }
    this.museum?.update()
    this.lab?.update(dt)
    this.trophies.update(p)
    this.aquarium?.update(dt)
    this.zoo?.update(dt)
    this.wheel?.update(dt)
    this.race?.update(dt)
    this.fossils?.update(dt)
    this.duck?.update(dt)
    this.souvenirs?.update(dt)
    this.stand?.update(dt)
    this.fireworks?.update(dt)
    this.calendar?.update(dt)
    this.lanterns?.update(dt)
    this.boardGames?.update(dt)
    this.jigsaw?.update(dt)
    this.jukebox?.update(dt)
    this.mayor?.update(dt)
    this.boats?.update(dt)
    this.telescope?.update(dt)
    this.weatherBoard?.update(dt)
    this.arm?.update(dt)
    this.flowers?.update(dt)
    this.hockey?.update(dt)
    this.marbles?.update(dt)
    this.tub?.update(dt)
    this.hammock?.update(dt)
    this.seesaw?.update(dt)
    this.hopscotch?.update(dt)
    this.tops?.update(dt)
    this.wobble?.update(dt)
    this.feeder?.update(dt)
    this.swing?.update(dt)
    this.plinko?.update(dt)
    this.juggle?.update(dt)
    this.pusher?.update(dt)
    this.jacks?.update(dt)
    this.candy?.update(dt)
    if (this.boats?.riding) {
      const key = `boats${this.boats.bumps}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = t('bbLeavePrompt', { n: this.boats.bumps })
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    if (this.fossils?.inside) {
      if (this._prompt && this._promptFor !== 'fossils') {
        this._promptFor = 'fossils'
        this._prompt.textContent = t('fossilLeavePrompt')
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Up in a party mode's sky arena: the camp's below, so no prompts.
    // Only sideways distance was checked, so "Press E to talk to the
    // Quest Board" showed over the arena (2026-11-28).
    if (this.s?.party?.sky) {
      if (this._prompt) this._prompt.style.display = 'none'
      return
    }
    // Lying in the Hammock: how to get up, before any other booth's prompt.
    if (this.hammock?.lying) {
      const key = `hmk${this.hammock.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.hammock.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Jacks: its own prompt (with your best). Checked early: the rug was
    // squeezed in near other stations, so its prompt and Use must agree
    // (use() checks it early too).
    if (!this.s.shop?.panelOpen && !this.telescope?.looking && this.jacks?.near()) {
      const key = `jk${this.jacks.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.jacks.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Cotton Candy: its own prompt (with your best), early like Jacks'.
    if (!this.s.shop?.panelOpen && !this.telescope?.looking && this.candy?.near()) {
      const key = `cc${this.candy.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.candy.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Spirograph: its own prompt, early like Cotton Candy's.
    if (!this.s.shop?.panelOpen && !this.telescope?.looking && this.spiro?.near()) {
      const key = 'spiro'
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.spiro.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Ring Toss: its own prompt (with your best), early like the Spirograph's.
    if (!this.s.shop?.panelOpen && !this.telescope?.looking && this.ringToss?.near()) {
      const key = `rt${this.ringToss.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.ringToss.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Hook a Duck: its own prompt (with your best), early like the Ring Toss's.
    if (!this.s.shop?.panelOpen && !this.telescope?.looking && this.duck?.near()) {
      const key = `duck${this.duck.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.duck.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Souvenir Shelf: its own prompt (how many you have), early like the duck's.
    if (!this.s.shop?.panelOpen && !this.telescope?.looking && this.souvenirs?.near()) {
      const key = `sv${this.souvenirs.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.souvenirs.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Morse Radio: its own prompt, early like the shelf's.
    if (!this.s.shop?.panelOpen && !this.telescope?.looking && this.morse?.near()) {
      const key = `mr${this.morse.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.morse.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Geode Table: its own prompt (how many geodes you carry).
    if (!this.s.shop?.panelOpen && !this.telescope?.looking && this.geodes?.near()) {
      const key = `gd${this.geodes.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.geodes.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // The Telescope: while looking through it (or standing at it) its own prompt.
    if (!this.s.shop?.panelOpen && this.telescope?.near()) {
      const key = `tele${this.telescope.looking}${this.telescope.sky()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.telescope.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // The Dart Board: its own prompt (with your best score).
    if (!this.s.shop?.panelOpen && this.darts?.near()) {
      const key = `darts${this.darts.lib.loadBest()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.darts.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // The Zombie Cards table: its own prompt (with how many cards you have).
    if (!this.s.shop?.panelOpen && this.cards?.near()) {
      const key = `cards${this.cards.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.cards.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // The Arm Wrestling table: its own prompt (with your wins).
    if (!this.s.shop?.panelOpen && this.arm?.near()) {
      const key = `arm${this.arm.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.arm.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // The Flower Show planter: its own prompt (with your ribbons).
    if (!this.s.shop?.panelOpen && this.flowers?.near()) {
      const key = `flowers${this.flowers.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.flowers.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // The Air Hockey table: its own prompt (with your wins).
    if (!this.s.shop?.panelOpen && this.hockey?.near()) {
      const key = `hockey${this.hockey.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.hockey.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // The Marbles ring: its own prompt (with your wins).
    if (!this.s.shop?.panelOpen && this.marbles?.near()) {
      const key = `marbles${this.marbles.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.marbles.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // The Horseshoes pit: its own prompt (with your wins).
    if (!this.s.shop?.panelOpen && this.shoes?.near()) {
      const key = `shoes${this.shoes.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.shoes.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // The High Striker: its own prompt (with your rings).
    if (!this.s.shop?.panelOpen && this.striker?.near()) {
      const key = `striker${this.striker.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.striker.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // The Hammock: its own prompt (lying in it: how to get up).
    if (!this.s.shop?.panelOpen && this.hammock?.near()) {
      const key = `hmk${this.hammock.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.hammock.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // The Seesaw: its own prompt (with your best).
    if (!this.s.shop?.panelOpen && this.seesaw?.near()) {
      const key = `ss${this.seesaw.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.seesaw.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // The Coin Pusher: its own prompt (with your best).
    if (!this.s.shop?.panelOpen && this.pusher?.near()) {
      const key = `cp${this.pusher.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.pusher.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Juggling: its own prompt (with your best).
    if (!this.s.shop?.panelOpen && this.juggle?.near()) {
      const key = `jg${this.juggle.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.juggle.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Plinko: its own prompt (with your best).
    if (!this.s.shop?.panelOpen && this.plinko?.near()) {
      const key = `plk${this.plinko.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.plinko.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Tire Swing: its own prompt (with your best).
    if (!this.s.shop?.panelOpen && this.swing?.near()) {
      const key = `tsw${this.swing.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.swing.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Bird Feeder: its own prompt (book + seeds).
    if (!this.s.shop?.panelOpen && this.feeder?.near()) {
      const key = `bf${this.feeder.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.feeder.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Wobble Tower: its own prompt (with your wins).
    if (!this.s.shop?.panelOpen && this.wobble?.near()) {
      const key = `wbt${this.wobble.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.wobble.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Spinning Tops: its own prompt (with your wins).
    if (!this.s.shop?.panelOpen && this.tops?.near()) {
      const key = `tp${this.tops.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.tops.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // Hopscotch: its own prompt (with your best).
    if (!this.s.shop?.panelOpen && this.hopscotch?.near()) {
      const key = `hs${this.hopscotch.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.hopscotch.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // The Pet Bath tub: its own prompt (scrubbing shows how clean).
    if (!this.s.shop?.panelOpen && this.tub?.near()) {
      const key = `tub${this.tub.prompt()}`
      if (this._prompt && this._promptFor !== key) {
        this._promptFor = key
        this._prompt.textContent = this.tub.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    // The Weather Forecast board: its own prompt.
    if (!this.s.shop?.panelOpen && this.weatherBoard?.near()) {
      if (this._prompt && this._promptFor !== 'forecast') {
        this._promptFor = 'forecast'
        this._prompt.textContent = this.weatherBoard.prompt()
      }
      if (this._prompt) this._prompt.style.display = 'block'
      return
    }
    const npc = this.s.shop?.panelOpen ? null : this._facingNpc()
    const wheel = !npc && !this.s.shop?.panelOpen && !!this.wheel?.near()
    const tree = !npc && !wheel && !this.s.shop?.panelOpen && !!this.treehouse?.near()
    const st = !npc && !wheel && !tree && !this.s.shop?.panelOpen ? this.plaza?.near() : null
    const mus = !npc && !wheel && !tree && !st && !this.s.shop?.panelOpen && !!this.museum?.near()
    const lab = !npc && !wheel && !tree && !st && !mus && !this.s.shop?.panelOpen && !!this.lab?.near()
    const pz = !npc && !wheel && !tree && !st && !mus && !lab && !this.s.shop?.panelOpen && !!this.s?.pizza?.near()
    const rc = !npc && !wheel && !tree && !st && !mus && !lab && !pz && !this.s.shop?.panelOpen && !!this.race?.near()
    const sd = !npc && !wheel && !tree && !st && !mus && !lab && !pz && !rc && !this.s.shop?.panelOpen && !!this.stand?.near()
    const fw = !npc && !wheel && !tree && !st && !mus && !lab && !pz && !rc && !sd && !this.s.shop?.panelOpen && !!this.fireworks?.near()
    const cal = !npc && !wheel && !tree && !st && !mus && !lab && !pz && !rc && !sd && !fw && !this.s.shop?.panelOpen && !!this.calendar?.near()
    const sl = !npc && !wheel && !tree && !st && !mus && !lab && !pz && !rc && !sd && !fw && !cal && !this.s.shop?.panelOpen && !!this.lanterns?.near()
    const bg = !npc && !wheel && !tree && !st && !mus && !lab && !pz && !rc && !sd && !fw && !cal && !sl && !this.s.shop?.panelOpen && !!this.boardGames?.near()
    const jg = !npc && !wheel && !tree && !st && !mus && !lab && !pz && !rc && !sd && !fw && !cal && !sl && !bg && !this.s.shop?.panelOpen && !!this.jigsaw?.near()
    const bb = !npc && !wheel && !tree && !st && !mus && !lab && !pz && !rc && !sd && !fw && !cal && !sl && !bg && !jg && !this.s.shop?.panelOpen && !!this.boats?.near()
    const jb = !npc && !wheel && !tree && !st && !mus && !lab && !pz && !rc && !sd && !fw && !cal && !sl && !bg && !jg && !bb && !this.s.shop?.panelOpen && !!this.jukebox?.near()
    if (this._prompt) {
      this._prompt.style.display = npc || wheel || tree || st || mus || lab || pz || rc || sd || fw || cal || sl || bg || jg || bb || jb ? 'block' : 'none'
      if (npc && this._promptFor !== npc.id) {
        this._promptFor = npc.id
        this._prompt.textContent = t('campTalk', { name: t(`campNpc_${npc.id}`) })
      } else if (wheel && this._promptFor !== 'wheel') {
        this._promptFor = 'wheel'
        this._prompt.textContent = t('wheelPrompt')
      } else if (tree && this._promptFor !== `tree${this.treehouse.up}`) {
        this._promptFor = `tree${this.treehouse.up}`
        this._prompt.textContent = t(this.treehouse.up ? 'treehousePromptDown' : 'treehousePromptUp')
      } else if (st && this._promptFor !== `plaza${st.id}`) {
        this._promptFor = `plaza${st.id}`
        this._prompt.textContent = this.plaza.prompt(st)
      } else if (mus && this._promptFor !== 'museum') {
        this._promptFor = 'museum'
        this._prompt.textContent = t('museumPrompt')
      } else if (lab && this._promptFor !== `lab${this.lab.story.ch}${this.lab.story.started}${this.lab.story.done}`) {
        this._promptFor = `lab${this.lab.story.ch}${this.lab.story.started}${this.lab.story.done}`
        this._prompt.textContent = this.lab.prompt()
      } else if (pz && this._promptFor !== `pizza${!!this.s.pizza.job}`) {
        this._promptFor = `pizza${!!this.s.pizza.job}`
        this._prompt.textContent = this.s.pizza.prompt()
      } else if (rc && this._promptFor !== 'race') {
        this._promptFor = 'race'
        this._prompt.textContent = t('racePrompt')
      } else if (sd && this._promptFor !== `stand${!!this.stand.haggle}`) {
        this._promptFor = `stand${!!this.stand.haggle}`
        this._prompt.textContent = this.stand.prompt()
      } else if (fw && this._promptFor !== 'fireworks') {
        this._promptFor = 'fireworks'
        this._prompt.textContent = t('fwPrompt')
      } else if (cal && this._promptFor !== `cal${this.calendar.ready()}`) {
        this._promptFor = `cal${this.calendar.ready()}`
        this._prompt.textContent = this.calendar.prompt()
      } else if (sl && this._promptFor !== 'lanterns') {
        this._promptFor = 'lanterns'
        this._prompt.textContent = t('slPrompt')
      } else if (bg && this._promptFor !== 'boardGames') {
        this._promptFor = 'boardGames'
        this._prompt.textContent = t('bgPrompt')
      } else if (jg && this._promptFor !== 'jigsaw') {
        this._promptFor = 'jigsaw'
        this._prompt.textContent = t('jigPrompt')
      } else if (bb && this._promptFor !== 'boats') {
        this._promptFor = 'boats'
        this._prompt.textContent = t('bbPrompt')
      } else if (jb && this._promptFor !== 'jukebox') {
        this._promptFor = 'jukebox'
        this._prompt.textContent = t('smPrompt')
      }
    }
  }

  _ensureDom() {
    this._prompt = document.getElementById('play-npc-prompt')
    if (!this._prompt) {
      this._prompt = document.createElement('div')
      this._prompt.id = 'play-npc-prompt'
      this._prompt.style.display = 'none'
      document.body.appendChild(this._prompt)
    }
  }
}
