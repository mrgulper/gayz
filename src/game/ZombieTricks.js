// Zombies with personalities (2026-10-31, Gaymi's "zombie types with
// personalities" idea: "a sneaky one that hides in bushes, one that
// screams and calls the others, and a fat one that bursts into slime").
// The kinds themselves (looks, hp, speed) are in ZombieKinds.js; this is
// what they do, run by BuildSurvival for each zombie every frame:
//
// - screamer (`scream`): when it spots you within SCREAM_SEE blocks it
//   stops, tips its head back and screams for SCREAM_TIME seconds. Every
//   zombie within SCREAM_CALL blocks is "called": it rushes straight at
//   you (no flanking) CALLED_MULT times faster for CALLED_TIME seconds.
//   It screams again every SCREAM_EVERY seconds while it lives - kill it
//   first.
// - lurker (`hides`): creeps up crouched and slow, almost invisible -
//   fainter still in cover (on grass, or by leaves). Now and then a few
//   leaves rustle off it (the hint that it's there). Within POUNCE_RANGE
//   blocks, or when hit, it leaps out: fully seen, POUNCE_MULT times
//   faster for POUNCE_TIME seconds, then an ordinary quick zombie.
// - bloater (`slime`): its burst leaves a slime puddle SLIME_RADIUS blocks
//   round for SLIME_TIME seconds; standing in one slows you to SLIME_SLOW.
// - spitter (`spits`, 2026-12-03): when you're SPIT_MIN-SPIT_RANGE blocks
//   off it stops, rears back for SPIT_WIND seconds and spits a glob of
//   acid at where you're heading. Where it lands: an acid puddle
//   ACID_RADIUS blocks round for ACID_TIME seconds. Standing in one burns
//   (ACID_HURT x a zombie's bite every second) and slows you a little -
//   so a puddle in a doorway or a narrow path blocks it until it dries.
//   Zombies walk through acid unhurt. It spits again every SPIT_EVERY s.
// - burrower (`burrows`, 2026-12-04): it comes up the ground already dug
//   in. Under the ground only a dirt bump shows, sliding along with a
//   trail of dirt, BURROW_PACE times faster; it can't bite and the sun
//   can't burn it. Within POP_RANGE blocks it bursts up beside you and
//   lunges (POP_MULT for POP_RUSH s). Shoot the bump (any hit - a shot, a
//   blast) and it's forced out, dazed for DAZE_TIME s. Up top it's an
//   ordinary zombie; after BURROW_CD s, if you're far (REBURROW_FAR) it
//   digs back down. Its hit box under ground is the bump (UNDER_TALL).
//
// On a server the host runs all of this; the others are sent each
// zombie's hidden / screaming / underground state (zombieSnapshot `hd` /
// `ys` / `bu`) and only
// draw it (look()). Slime puddles, like the burst itself, are the host's.
// Acid globs and puddles are sent too (zombieSnapshot `acid`, netAcid /
// fromNet), so everyone sees them, and each player's own game burns them
// when they stand in one.
import * as THREE from 'three'
import { traitsOf } from './ZombieMaker.js'
import { audioEngine } from './Audio.js'
import { t } from './i18n.js'
import { zombieDamage } from './BuildSurvival.js'
import { ArmoredZombies } from './ArmoredZombies.js'

const SCREAM_SEE = 18
const SCREAM_CALL = 30
const SCREAM_TIME = 1.4
const SCREAM_EVERY = 12
const CALLED_TIME = 6
const CALLED_MULT = 1.4
const POUNCE_RANGE = 4
const POUNCE_TIME = 0.7
const POUNCE_MULT = 2.6
const POUNCE_JUMP = 7
const HIDE_PACE = 0.55
// How see-through a hidden lurker is: in cover, out of it.
const HIDE_COVER = 0.1
const HIDE_OPEN = 0.3
// A crouched lurker's height (times standing).
const CROUCH = 0.6
const SLIME_RADIUS = 2
const SLIME_TIME = 8
const SLIME_FADE = 2
const SLIME_SLOW = 0.5
const COVER_BLOCKS = /grass|leaves/
const SPIT_MIN = 4
const SPIT_RANGE = 16
const SPIT_WIND = 0.6
const SPIT_EVERY = 7
const ACID_RADIUS = 1.5
const ACID_TIME = 12
const ACID_HURT = 0.5
const ACID_SLOW = 0.8
// A glob's arc: how high above the straight line it flies (blocks).
const ARC_HIGH = 1.5
const BURROW_PACE = 1.3
const POP_RANGE = 2.2
const POP_MULT = 1.5
const POP_RUSH = 0.5
const POP_JUMP = 6
const DAZE_TIME = 1.5
const BURROW_CD = 10
const REBURROW_FAR = 10
// Its height under the ground (times standing): just the bump.
const UNDER_TALL = 0.3
// How long climbing up out of the ground takes to draw (seconds).
const EMERGE_TIME = 0.35
const DIRT = ['#6b4a2b', '#5a3d22', '#7a5634', '#4d3420', '#866040']
// Its tip: first time a bump comes this close.
const TELL_NEAR = 14

// A slime puddle's or acid puddle's picture: a round blob of `cols`,
// see-through round the edge (acid gets bright bubbles).
function puddlePicture(cols, bubbles) {
  const c = document.createElement('canvas')
  c.width = c.height = 16
  const g = c.getContext('2d')
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5)
      // A wobbly edge so it isn't a perfect circle.
      if (d > 7 + Math.sin(Math.atan2(y - 7.5, x - 7.5) * 5) * 0.8) continue
      g.fillStyle = cols[(x * 7 + y * 13) % cols.length]
      g.fillRect(x, y, 1, 1)
    }
  }
  if (bubbles) {
    for (const [x, y] of [[5, 5], [10, 7], [7, 10], [4, 9], [11, 11]]) {
      g.fillStyle = '#f4ffb0'
      g.fillRect(x, y, 1, 1)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}
let acidTex = null
const acidPicture = () => acidTex || (acidTex = puddlePicture(['#b4e02c', '#c8f03a', '#9ccc24', '#d8ff5a', '#a8d828'], true))
let globGeo = null

// The dirt bump: a low mound and a smaller one on top, shared by every
// burrower (never disposed, like the glob's box).
let moundParts = null
function makeMound(B) {
  if (!moundParts) {
    const c = document.createElement('canvas')
    c.width = c.height = 16
    const g = c.getContext('2d')
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        g.fillStyle = DIRT[(x * 5 + y * 11 + ((x * y) % 3)) % DIRT.length]
        g.fillRect(x, y, 1, 1)
      }
    }
    const tex = new THREE.CanvasTexture(c)
    tex.magFilter = THREE.NearestFilter
    tex.minFilter = THREE.NearestFilter
    tex.generateMipmaps = false
    tex.colorSpace = THREE.SRGBColorSpace
    moundParts = {
      mat: new THREE.MeshLambertMaterial({ map: tex }),
      low: new THREE.BoxGeometry(1.1, 0.3, 1.1),
      top: new THREE.BoxGeometry(0.6, 0.22, 0.6),
      clod: new THREE.BoxGeometry(0.22, 0.18, 0.22),
    }
  }
  const P = moundParts
  const group = new THREE.Group()
  const add = (geo, x, y, z) => {
    const m = new THREE.Mesh(geo, P.mat)
    m.position.set(x * B, y * B, z * B)
    m.scale.setScalar(B)
    group.add(m)
  }
  add(P.low, 0, 0.1, 0)
  add(P.top, 0.05, 0.33, -0.04)
  add(P.clod, 0.45, 0.2, 0.3)
  add(P.clod, -0.42, 0.16, -0.35)
  group.visible = false
  return group
}

let slimeTex = null
const slimePicture = () => slimeTex || (slimeTex = puddlePicture(['#7aa84a', '#6b9a3e', '#8bbf55', '#5a8a35', '#9ccf66'], false))

export class ZombieTricks {
  constructor(survival) {
    this.s = survival
    this._puddles = []
    // Acid globs in the air, and acid puddles (each with an id, for the
    // guests - netAcid / fromNet).
    this._globs = []
    this._acid = []
    this._acidId = 0
    this._burnIn = 0
    this._toldAcid = false
    this._toldBurrow = false
    // Armored zombies' armor and its falling pieces (ArmoredZombies.js).
    this.armor = new ArmoredZombies(survival)
    // My walking speed, times this (a slime puddle underfoot) - read by
    // BuildTryMode.
    this.slow = 1
  }

  // One zombie's trick for this frame (the host / alone). player: who
  // it's after. -> its speed multiplier.
  tick(zb, dt, player) {
    const kind = traitsOf(zb)
    let pace = 1
    if (zb.called > 0) {
      zb.called -= dt
      zb.flank = 0
      pace *= CALLED_MULT
    }
    if (kind?.scream) pace *= this._screamer(zb, dt, player)
    if (kind?.hides) pace *= this._lurker(zb, dt, player)
    if (kind?.spits) pace *= this._spitter(zb, dt, player)
    if (kind?.burrows) pace *= this._burrower(zb, dt, player)
    this.look(zb, dt)
    return pace
  }

  _screamer(zb, dt, player) {
    zb.screamCd = (zb.screamCd ?? 1.5) - dt
    if (zb.yell > 0) {
      zb.yell -= dt
      // It stands still to scream.
      return 0
    }
    const d = Math.hypot(player.x - zb.x, player.z - zb.z)
    if (player.idle || zb.screamCd > 0 || d > SCREAM_SEE || Math.abs(player.y - zb.y) > 6) return 1
    zb.yell = SCREAM_TIME
    zb.screamCd = SCREAM_EVERY
    audioEngine.playZombieScream?.(this.s._panTo(zb.x, zb.z, zb.y + 1.5))
    for (const o of this.s.zombies) {
      if (o === zb || o.health <= 0) continue
      if (Math.hypot(o.x - zb.x, o.z - zb.z) < SCREAM_CALL) o.called = CALLED_TIME
    }
    if (!player.remote) this.s._message(t('buildPlayScreamerCalled'))
    return 0
  }

  _lurker(zb, dt, player) {
    if (zb.hidden === undefined) zb.hidden = true
    if (zb.hidden) {
      const d = Math.hypot(player.x - zb.x, player.z - zb.z)
      // Hit by something (a shot, a blast - BuildSurvival.damageZombie;
      // not sunburn, or every lurker would leap out by day).
      if (zb.hit || (!player.idle && d < POUNCE_RANGE && Math.abs(player.y - zb.y) < 2)) {
        zb.hidden = false
        zb.pounce = POUNCE_TIME
        if (zb.onGround) {
          zb.vy = POUNCE_JUMP
          zb.onGround = false
        }
        audioEngine.playZombieMoan?.(1.3, this.s._panTo(zb.x, zb.z, zb.y + 1.5))
        return POUNCE_MULT
      }
      // Is it in cover? (Checked twice a second - reading blocks.)
      if ((zb._coverIn = (zb._coverIn || 0) - dt) <= 0) {
        zb._coverIn = 0.5
        zb.cover = this._inCover(zb)
      }
      // The hint: now and then a few leaves rustle off it.
      if ((zb._rustle = (zb._rustle ?? 1 + Math.random() * 3) - dt) <= 0) {
        zb._rustle = 2.5 + Math.random() * 2
        this._rustle(zb)
      }
      return HIDE_PACE
    }
    if (zb.pounce > 0) {
      zb.pounce -= dt
      return POUNCE_MULT
    }
    return 1
  }

  _spitter(zb, dt, player) {
    zb.spitCd = (zb.spitCd ?? 2 + Math.random() * 2) - dt
    // Which way its target is running (to spit a little ahead of them).
    if (zb._px !== undefined && dt > 0) {
      const k = 1 - Math.exp(-6 * dt)
      zb._pvx += (THREE.MathUtils.clamp((player.x - zb._px) / dt, -9, 9) - zb._pvx) * k
      zb._pvz += (THREE.MathUtils.clamp((player.z - zb._pz) / dt, -9, 9) - zb._pvz) * k
    } else zb._pvx = zb._pvz = 0
    zb._px = player.x
    zb._pz = player.z
    if (zb.spitWind > 0) {
      zb.spitWind -= dt
      if (zb.spitWind <= 0) this._spit(zb, player)
      // It stands still to spit.
      return 0
    }
    const d = Math.hypot(player.x - zb.x, player.z - zb.z)
    if (player.idle || zb.spitCd > 0 || d < SPIT_MIN || d > SPIT_RANGE || Math.abs(player.y - zb.y) > 6) return 1
    zb.spitWind = SPIT_WIND
    zb.spitCd = SPIT_EVERY
    return 0
  }

  _burrower(zb, dt, player) {
    if (zb.under === undefined) {
      zb.under = true
      zb.burrowCd = BURROW_CD
    }
    const d = Math.hypot(player.x - zb.x, player.z - zb.z)
    if (zb.under) {
      // Shot (or blasted): forced out, dazed.
      if (zb.dug) {
        this._surface(zb, true)
        return 0
      }
      if (!player.idle && d < POP_RANGE && Math.abs(player.y - zb.y) < 2) {
        this._surface(zb, false)
        return POP_MULT
      }
      if (!this._toldBurrow && !player.remote && !player.idle && d < TELL_NEAR) {
        this._toldBurrow = true
        this.s._message(t('buildPlayBurrowerNear'), 4)
      }
      return BURROW_PACE
    }
    if (zb.dazed > 0) {
      zb.dazed -= dt
      return 0
    }
    if (zb.rush > 0) {
      zb.rush -= dt
      return POP_MULT
    }
    zb.burrowCd -= dt
    if (zb.burrowCd <= 0 && zb.onGround && !zb.roped && !(zb.frozen > 0) && (player.idle || d > REBURROW_FAR)) {
      zb.under = true
      zb.dug = false
    }
    return 1
  }

  // Up out of the ground. forced: shot out of it - it stands there dazed;
  // else it springs up beside you and lunges.
  _surface(zb, forced) {
    zb.under = false
    zb.dug = false
    zb.burrowCd = BURROW_CD
    if (forced) zb.dazed = DAZE_TIME
    else {
      zb.rush = POP_RUSH
      if (zb.onGround) {
        zb.vy = POP_JUMP
        zb.onGround = false
      }
    }
  }

  // Dirt flying up round a burrower (going down, or bursting up).
  _dirt(zb, n) {
    const fx = this.s._fx
    if (!fx) return
    const B = this.s.B
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const out = 0.8 + Math.random() * 2.2
      fx.emit('pixel', zb.x * B, (zb.y + 0.3) * B, zb.z * B, { life: 0.6 + Math.random() * 0.4, from: 0.22, to: 0.06, gravity: 12, drag: 0.4, stretch: 1, color: DIRT[i % DIRT.length], vel: new THREE.Vector3(Math.cos(a) * out * B, (2 + Math.random() * 4) * B, Math.sin(a) * out * B) })
    }
  }

  // Draw a burrower (everyone, from zb.under): the bump and its trail
  // under ground; up top, climbing out of the hole.
  _lookBurrow(zb, m, dt) {
    const B = this.s.B
    const under = !!zb.under
    if (!zb.mound) {
      zb.mound = makeMound(B)
      zb.group.add(zb.mound)
      zb._wasUnder = under
      zb._emerge = under ? 0 : 1
      zb._rootY = m.root.position.y
    }
    if (zb._wasUnder !== under) {
      zb._wasUnder = under
      this._dirt(zb, under ? 14 : 36)
      audioEngine.playBurrow?.(this.s._panTo(zb.x, zb.z, zb.y + 1.5))
      if (!under) zb._emerge = 0
    }
    // Hit box: just the bump under ground.
    zb.tall = (traitsOf(zb)?.tall || 1) * (under ? UNDER_TALL : 1)
    zb.mound.visible = under
    m.root.visible = !under
    if (zb.glow) zb.glow.visible = !under
    if (zb.shineFx) zb.shineFx.visible = !under
    if (!under) {
      zb._emerge = Math.min(1, (zb._emerge ?? 1) + dt / EMERGE_TIME)
      m.root.position.y = zb._rootY - (1 - zb._emerge) * 1.6 * B
      return
    }
    // Sliding along: the bump heaves, dirt kicks up behind it.
    const moved = Math.hypot(zb.x - (zb._mx ?? zb.x), zb.z - (zb._mz ?? zb.z))
    zb._mx = zb.x
    zb._mz = zb.z
    zb._heave = (zb._heave || 0) + dt * 9
    zb.mound.scale.set(1, 1 + Math.sin(zb._heave) * 0.15, 1)
    if (moved > 0.0005 && (zb._trail = (zb._trail || 0) - dt) <= 0) {
      zb._trail = 0.12
      this._dirt(zb, 2)
    }
    if (moved > 0.0005 && (zb._digSnd = (zb._digSnd ?? Math.random()) - dt) <= 0) {
      zb._digSnd = 0.7 + Math.random() * 0.4
      const me = this.s.bodyPos?.()
      if (me && Math.hypot(me.x - zb.x, me.z - zb.z) < 20) audioEngine.playBurrow?.(this.s._panTo(zb.x, zb.z, zb.y + 1.5), true)
    }
  }

  // The glob leaves its mouth for where `player` is heading.
  _spit(zb, player) {
    const lead = 0.5
    const tx = player.x + (zb._pvx || 0) * lead
    const tz = player.z + (zb._pvz || 0) * lead
    const ty = this.s._groundUnder?.(tx, player.y + 0.5, tz) ?? player.y
    const d = Math.hypot(tx - zb.x, tz - zb.z)
    this._launch({ id: ++this._acidId, x: zb.x, y: zb.y + 1.7, z: zb.z, tx, ty, tz, t: 0, T: 0.45 + d / 22 })
    audioEngine.playSpit?.(this.s._panTo(zb.x, zb.z, zb.y + 1.5))
  }

  _launch(gl) {
    const B = this.s.B
    if (!globGeo) globGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32)
    gl.mesh = new THREE.Mesh(globGeo, new THREE.MeshBasicMaterial({ map: acidPicture() }))
    gl.mesh.scale.setScalar(B)
    this.s.bm.scene.add(gl.mesh)
    this._placeGlob(gl)
    this._globs.push(gl)
  }

  _placeGlob(gl) {
    const B = this.s.B
    const k = Math.min(1, gl.t / gl.T)
    const arc = (ARC_HIGH + Math.hypot(gl.tx - gl.x, gl.tz - gl.z) * 0.08) * 4 * k * (1 - k)
    gl.mesh.position.set((gl.x + (gl.tx - gl.x) * k) * B, (gl.y + (gl.ty + 0.2 - gl.y) * k + arc) * B, (gl.z + (gl.tz - gl.z) * k) * B)
    gl.mesh.rotation.set(gl.t * 9, gl.t * 7, 0)
  }

  // An acid puddle (where a glob landed, or from the host).
  _addAcid(id, x, y, z, left, splash) {
    const B = this.s.B
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(ACID_RADIUS * 2 * B, ACID_RADIUS * 2 * B),
      new THREE.MeshBasicMaterial({ map: acidPicture(), transparent: true, opacity: 0.9, depthWrite: false, alphaTest: 0.05 }),
    )
    mesh.rotation.x = -Math.PI / 2
    // A hair above a slime puddle, so the two never flicker.
    mesh.position.set(x * B, (y + 0.04) * B, z * B)
    mesh.renderOrder = 2
    this.s.bm.scene.add(mesh)
    this._acid.push({ id, x, y, z, left, mesh, fizz: Math.random() })
    if (!splash) return
    audioEngine.playAcidSplat?.(this.s._panTo(x, z))
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2
      const r = Math.random() * ACID_RADIUS
      this.s._fx?.slime((x + Math.cos(a) * r) * B, (y + 0.3) * B, (z + Math.sin(a) * r) * B)
    }
  }

  // Is (x, y, z) in an acid puddle?
  inAcid(x, y, z) {
    return this._acid.some((p) => p.left > 0 && Math.hypot(x - p.x, z - p.z) < ACID_RADIUS && Math.abs(y - p.y) < 1)
  }

  // The host's acid for the guests: globs [id, x, y, z, tx, ty, tz, t, T]
  // and puddles [id, x, y, z, left] (zombieSnapshot `acid`).
  netAcid() {
    if (!this._globs.length && !this._acid.length) return null
    const r = (v) => +v.toFixed(2)
    return {
      g: this._globs.map((o) => [o.id, r(o.x), r(o.y), r(o.z), r(o.tx), r(o.ty), r(o.tz), r(o.t), r(o.T)]),
      p: this._acid.map((o) => [o.id, r(o.x), r(o.y), r(o.z), r(o.left)]),
    }
  }

  // Not the host: the host's acid (null = none left).
  fromNet(a) {
    const globs = Array.isArray(a?.g) ? a.g : []
    const pools = Array.isArray(a?.p) ? a.p : []
    const ok = (row, n) => Array.isArray(row) && row.length >= n && row.every((v) => Number.isFinite(v))
    for (const row of globs.slice(0, 40)) {
      if (!ok(row, 9)) continue
      const [id, x, y, z, tx, ty, tz, tt, T] = row
      // Already flying here, or already landed here.
      if (this._globs.some((o) => o.id === id) || this._acid.some((o) => o.id === id)) continue
      this._launch({ id, x, y, z, tx, ty, tz, t: tt, T: Math.max(0.1, T) })
    }
    const seen = new Set()
    for (const row of pools.slice(0, 40)) {
      if (!ok(row, 5)) continue
      const [id, x, y, z, left] = row
      seen.add(id)
      const have = this._acid.find((o) => o.id === id)
      if (have) have.left = Math.min(have.left, left)
      else if (!this._globs.some((o) => o.id === id)) this._addAcid(id, x, y, z, Math.min(ACID_TIME, left), false)
    }
    // Gone at the host (dried up, or a new run): gone here. (A glob that
    // just landed here waits for the host's next word.)
    for (const p of this._acid.filter((o) => !seen.has(o.id) && o.left < ACID_TIME - 1.5)) this._drop(p)
    this._acid = this._acid.filter((o) => o.mesh)
  }

  // Grass underfoot, or leaves round its body.
  _inCover(zb) {
    const bm = this.s.bm
    const x = Math.floor(zb.x)
    const y = Math.floor(zb.y + 0.01)
    const z = Math.floor(zb.z)
    if (COVER_BLOCKS.test(bm.getBlockAt(x, y - 1, z) || '')) return true
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (const dy of [0, 1]) if (/leaves/.test(bm.getBlockAt(x + dx, y + dy, z + dz) || '')) return true
    }
    return false
  }

  _rustle(zb) {
    const B = this.s.B
    for (let i = 0; i < 4; i++) {
      this.s._fx?.leaf((zb.x + (Math.random() - 0.5) * 0.6) * B, (zb.y + 0.6 + Math.random() * 0.5) * B, (zb.z + (Math.random() - 0.5) * 0.6) * B)
    }
  }

  // Draw a zombie's trick (everyone, from zb.hidden / zb.yell / zb.spitWind
  // or the host's snapshot): a lurker's fade and crouch, a screamer's
  // yell, a spitter rearing back.
  look(zb, dt) {
    const m = zb.monster
    if (!m) return
    if (traitsOf(zb)?.scream) m.screaming = zb.yell > 0
    if (traitsOf(zb)?.spits) m.spitting = zb.spitWind > 0 ? Math.max(0.01, Math.min(1, zb.spitWind / SPIT_WIND)) : 0
    if (traitsOf(zb)?.burrows) this._lookBurrow(zb, m, dt)
    if (traitsOf(zb)?.armored) this.armor.look(zb)
    if (!traitsOf(zb)?.hides) return
    const hidden = zb.hidden !== false
    const want = hidden ? (zb.cover ? HIDE_COVER : HIDE_OPEN) : 1
    const k = 1 - Math.exp(-(hidden ? 3 : 12) * dt)
    zb.fade = zb.fade === undefined ? want : zb.fade + (want - zb.fade) * k
    for (const mat of m.materials) mat.opacity = zb.fade
    const crouch = hidden ? CROUCH : 1
    m.body.scale.y += (crouch * m.body.scale.x - m.body.scale.y) * k
    // No name tag, glow or shine to give it away while it hides.
    if (zb.glow) zb.glow.visible = !hidden
    if (zb.shineFx) zb.shineFx.visible = !hidden
  }

  // A bloater burst (BuildSurvival._burst): a slime puddle under it.
  burst(z) {
    if (!traitsOf(z)?.slime) return
    const B = this.s.B
    const ground = this.s._groundUnder?.(z.x, z.y + 0.5, z.z) ?? z.y
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(SLIME_RADIUS * 2 * B, SLIME_RADIUS * 2 * B),
      new THREE.MeshLambertMaterial({ map: slimePicture(), transparent: true, opacity: 0.85, depthWrite: false, alphaTest: 0.05 }),
    )
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(z.x * B, (ground + 0.03) * B, z.z * B)
    mesh.renderOrder = 2
    this.s.bm.scene.add(mesh)
    this._puddles.push({ x: z.x, y: ground, z: z.z, left: SLIME_TIME, mesh })
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2
      const r = Math.random() * SLIME_RADIUS
      this.s._fx?.slime((z.x + Math.cos(a) * r) * B, (ground + 0.4) * B, (z.z + Math.sin(a) * r) * B)
    }
  }

  // Puddles fade away; one under me slows me down (acid burns too).
  // Globs fly and land.
  update(dt) {
    this.slow = 1
    this.armor.update(dt)
    this._updateAcid(dt)
    if (!this._puddles.length) return
    const me = this.s.dead ? null : this.s.bodyPos()
    for (const p of this._puddles) {
      p.left -= dt
      p.mesh.material.opacity = 0.85 * Math.min(1, p.left / SLIME_FADE)
      if (me && Math.hypot(me.x - p.x, me.z - p.z) < SLIME_RADIUS && Math.abs(me.y - p.y) < 1) this.slow = Math.min(this.slow, SLIME_SLOW)
    }
    for (const p of this._puddles.filter((o) => o.left <= 0)) this._drop(p)
    this._puddles = this._puddles.filter((o) => o.left > 0)
  }

  _updateAcid(dt) {
    for (const gl of this._globs) {
      gl.t += dt
      if (gl.t < gl.T) {
        this._placeGlob(gl)
        continue
      }
      // Landed: a puddle.
      this._addAcid(gl.id, gl.tx, gl.ty, gl.tz, ACID_TIME, true)
      this._dropGlob(gl)
    }
    this._globs = this._globs.filter((o) => o.mesh)
    if (!this._acid.length) return
    const B = this.s.B
    const me = this.s.dead || this.s.spectating ? null : this.s.bodyPos()
    let burning = false
    for (const p of this._acid) {
      p.left -= dt
      p.mesh.material.opacity = 0.9 * Math.min(1, Math.max(0, p.left) / SLIME_FADE)
      // A bubble now and then.
      if ((p.fizz -= dt) <= 0) {
        p.fizz = 0.4 + Math.random() * 0.6
        const a = Math.random() * Math.PI * 2
        const r = Math.random() * ACID_RADIUS * 0.8
        this.s._fx?.slime((p.x + Math.cos(a) * r) * B, (p.y + 0.1) * B, (p.z + Math.sin(a) * r) * B)
      }
      if (me && p.left > 0 && Math.hypot(me.x - p.x, me.z - p.z) < ACID_RADIUS && Math.abs(me.y - p.y) < 1) burning = true
    }
    for (const p of this._acid.filter((o) => o.left <= 0)) this._drop(p)
    this._acid = this._acid.filter((o) => o.mesh)
    if (!burning) {
      this._burnIn = 0
      return
    }
    this.slow = Math.min(this.slow, ACID_SLOW)
    // Burns once a second, starting the moment you step in.
    this._burnIn -= dt
    if (this._burnIn > 0) return
    this._burnIn = 1
    this.s._hurtPlayer?.(zombieDamage(this.s.wave || 1) * (this.s.cfg?.zombieDamageMult ?? 1) * ACID_HURT)
    audioEngine.playAcidSplat?.(0, true)
    if (!this._toldAcid) {
      this._toldAcid = true
      this.s._message(t('buildPlaySpitterAcid'), 3)
    }
  }

  _dropGlob(gl) {
    if (!gl.mesh) return
    gl.mesh.removeFromParent()
    gl.mesh.material.dispose()
    gl.mesh = null
  }

  _drop(p) {
    if (!p.mesh) return
    p.mesh.removeFromParent()
    p.mesh.geometry.dispose()
    p.mesh.material.dispose()
    p.mesh = null
  }

  clear() {
    this.armor.clear()
    for (const p of this._puddles) this._drop(p)
    this._puddles = []
    for (const p of this._acid) this._drop(p)
    this._acid = []
    for (const gl of this._globs) this._dropGlob(gl)
    this._globs = []
    this._burnIn = 0
    this._toldAcid = false
    this._toldBurrow = false
    this.slow = 1
  }
}
