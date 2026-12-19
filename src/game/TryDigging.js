// Try Map: digging, cracks, broken block bits and shot windows.
// Split out of BuildTryMode.js (2026-12-18, pure move); `tm` is the BuildTryMode.
import * as THREE from 'three'
import { audioEngine } from './Audio.js'
import { BREAK_LOOKS, CRACK_LOOKS, DIG_LOOKS, DIG_REACH, DIG_STAGES, GRAVITY, SHARDS_PER_WINDOW, SHARD_LIFE } from './BuildTryMode.js'

// --- Windows: the first shot cracks a glass block, the second breaks it,
// and after that shots go through the hole. Only for this try - exit()
// puts every broken window back, and saves always count them as there
// (BuildMode._snapshot reads brokenWindows()). ---
export function _shootWindow(tm) {
  const bm = tm.bm
  bm.camera.updateMatrixWorld()
  bm._raycaster.setFromCamera({ x: 0, y: 0 }, bm.camera)
  const hit = bm._raycastGridAligned()
  if (!hit) return
  const [x, y, z] = hit.existingBlock
  const type = bm.getBlockAt(x, y, z)
  if (!bm._isWindowType(type)) return
  const key = bm._key(x, y, z)
  if (!tm._cracked.has(key)) {
    tm._cracked.set(key, { x, y, z, look: Math.floor(Math.random() * CRACK_LOOKS) })
    tm._rebuildCracks()
    audioEngine.playGlassCrack()
    return
  }
  tm._cracked.delete(key)
  tm._rebuildCracks()
  tm._broken.set(key, { x, y, z, type })
  bm._suppressUndoRecording = true
  bm.removeBlock(x, y, z)
  bm._suppressUndoRecording = false
  tm._spawnShards(x, y, z, type)
  audioEngine.playGlassBreak()
  // On a server the others see it broken too.
  if (bm.survival?.active) bm.survival._recordEdit(x, y, z, '')
}

// Everything broken this try except the open world's land (saves never
// hold that - it grows back from its seed).
export function brokenWindows(tm) {
  return [...tm._broken.values()].filter((b) => !b.terrain)
}

// The scene was cleared (another slot loaded, map reset): nothing to
// put back any more.
export function forgetWindows(tm) {
  tm._stopDig()
  tm._broken.clear()
  tm._cracked.clear()
  tm._rebuildCracks()
  tm._clearShards()
}

export function _restoreWindows(tm) {
  const bm = tm.bm
  bm._suppressUndoRecording = true
  for (const [key, b] of tm._broken) {
    if (bm.getBlockAt(b.x, b.y, b.z)) continue
    bm.placeBlock(b.x, b.y, b.z, b.type, false, b.state)
    // The open world's own land goes back to being land.
    if (b.terrain && bm.world) {
      bm.world.removed.delete(key)
      bm.world.terrainKeys.add(key)
    }
  }
  bm._suppressUndoRecording = false
  tm.forgetWindows()
}

// --- Breaking blocks while playing (2026-10-17, Gaymi: "make them all
// breakable but with speed like how long the blocks should break like
// stone should take longer to break compared to wood"): hold the fire
// button on a block within DIG_REACH and it cracks, then breaks after
// BuildMode.breakSeconds of holding. Looking at another block starts
// over. Like the windows, only for this try: exit() puts them back. ---
export function _updateDigging(tm, dt) {
  const bm = tm.bm
  const play = bm.survival
  const busy = !tm.active || !bm._fireHeld || bm.menuOpen || bm.gameMenuOpen || (play?.active && (play.dead || play._picking))
  let hit = busy ? null : tm._digTarget()
  // Tower Defense's map can't be broken (TowerDefense.js); Deathmatch's
  // can (true: asking about breaking, not building).
  if (hit && play?.active && play._protects(hit.x, hit.y, hit.z, true)) hit = null
  if (!hit) {
    tm._stopDig()
    return
  }
  if (tm._dig?.key !== hit.key || tm._dig.type !== hit.type) tm._dig = { ...hit, t: 0 }
  tm._dig.t += dt
  if (tm._dig.t >= tm._dig.need) {
    // Deathmatch breaks its own blocks (they grow back, DeathmatchBlocks.js).
    if (play?.active && play.party?.mineBlock(hit.x, hit.y, hit.z)) {
      tm._stopDig()
      return
    }
    // A 2-wide block (Train Track) breaks as one piece: one comes back.
    const mate = bm.twoWideMate(hit.x, hit.y, hit.z)
    tm.breakBlock(hit.x, hit.y, hit.z)
    if (mate) tm.breakQuietly(...mate)
    // In a game, what you break goes into your inventory.
    if (play?.active) play.onBlockMined(hit.type, hit.x, hit.y, hit.z)
    if (mate && play?.active) play.onMateMined(...mate)
    tm._stopDig()
    return
  }
  tm._showDigCrack(tm._dig, tm._dig.t / tm._dig.need)
}

// The block under the crosshair, if it's near enough and can break.
export function _digTarget(tm) {
  const bm = tm.bm
  bm.camera.updateMatrixWorld()
  bm._raycaster.setFromCamera({ x: 0, y: 0 }, bm.camera)
  const hit = bm._raycastGridAligned()
  if (!hit) return null
  let [x, y, z] = hit.existingBlock
  const B = tm.B
  const c = bm.camera.position
  if (Math.hypot((x + 0.5) * B - c.x, (y + 0.5) * B - c.y, (z + 0.5) * B - c.z) > DIG_REACH * B) return null
  // A door's top half breaks the whole door, from its bottom half.
  if (bm.shapeOf(bm.getBlockAt(x, y, z)) === 'doortop') y -= 1
  const type = bm.getBlockAt(x, y, z)
  const need = bm.breakSeconds(type)
  if (!Number.isFinite(need)) return null
  return { key: bm._key(x, y, z), x, y, z, type, need }
}

export function breakBlock(tm, x, y, z) {
  const bm = tm.bm
  const type = bm.getBlockAt(x, y, z)
  if (!type) return
  const key = bm._key(x, y, z)
  if (tm._cracked.delete(key)) tm._rebuildCracks()
  tm._broken.set(key, { x, y, z, type, state: bm._blockStateOf(x, y, z), terrain: !!bm.world?.isTerrain(key) })
  bm._suppressUndoRecording = true
  bm.removeBlock(x, y, z)
  bm._suppressUndoRecording = false
  tm.breakEffects(x, y, z, type)
}

// The bits flying and the sound of block `type` breaking at (x, y, z)
// (breakBlock; Deathmatch's breakable maps, DeathmatchBlocks.js).
export function breakEffects(tm, x, y, z, type) {
  const bm = tm.bm
  const glass = bm._isWindowType(type)
  tm._spawnShards(x, y, z, type, glass ? null : Math.floor(Math.random() * BREAK_LOOKS.length))
  if (glass) audioEngine.playGlassBreak()
  else if (!audioEngine.playBlockBreak?.(bm.breakSeconds(type) < 1)) audioEngine.playFootstep(false, bm.breakSeconds(type) < 1 ? 'grass' : 'default')
}

// A crack picture on block (x, y, z) (Deathmatch: a block shot but not
// broken yet), or none (on false). Same pictures as a cracked window.
export function markCracked(tm, x, y, z, on = true) {
  const key = tm.bm._key(x, y, z)
  if (on && !tm._cracked.has(key)) tm._cracked.set(key, { x, y, z, look: Math.floor(Math.random() * CRACK_LOOKS) })
  else if (!on && tm._cracked.has(key)) tm._cracked.delete(key)
  else return
  tm._rebuildCracks()
}

// Another player broke it (a server's shared blocks): gone here too, and
// put back at the end like my own - no sound or bits flying.
export function breakQuietly(tm, x, y, z) {
  const bm = tm.bm
  const type = bm.getBlockAt(x, y, z)
  if (!type) return
  const key = bm._key(x, y, z)
  if (tm._cracked.delete(key)) tm._rebuildCracks()
  if (!tm._broken.has(key)) tm._broken.set(key, { x, y, z, type, state: bm._blockStateOf(x, y, z), terrain: !!bm.world?.isTerrain(key) })
  const was = bm._suppressUndoRecording
  bm._suppressUndoRecording = true
  bm.removeBlock(x, y, z)
  bm._suppressUndoRecording = was
}

// The crack on the block being broken: this dig's own pattern (picked
// when it starts), spreading out from its impact point as it gets closer.
export function _showDigCrack(tm, dig, progress) {
  const bm = tm.bm
  const B = tm.B
  if (!tm._digMesh) {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.01, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    tm._digMesh = new THREE.Mesh(new THREE.BufferGeometry(), mat)
    tm._digMesh.renderOrder = 2
  }
  if (dig.look === undefined) {
    dig.look = Math.floor(Math.random() * DIG_LOOKS)
    tm._digMesh.geometry.dispose()
    tm._digMesh.geometry = tm._digCrackShape(dig)
  }
  const stage = Math.min(DIG_STAGES, 1 + Math.floor(progress * DIG_STAGES))
  const map = tm._digCrackTexture(dig.look, stage, bm._isWindowType(dig.type))
  if (tm._digMesh.material.map !== map) {
    tm._digMesh.material.map = map
    tm._digMesh.material.needsUpdate = true
  }
  if (!tm._digMesh.parent) bm.scene.add(tm._digMesh)
  tm._digMesh.position.set((dig.x + 0.5) * B, (dig.y + 0.5) * B, (dig.z + 0.5) * B)
  tm._digMesh.material.opacity = 0.55 + 0.45 * progress
  tm._digMesh.visible = true
}

// The crack's shape: the block's 6 faces a hair outside it, each with
// the picture turned a random way. On the bumpy graphics levels the top
// follows the block's lumps - a flat box top sat under them, so only
// the sides showed the crack (2026-10-26, Gaymi: "only 1 side breaks
// not all sides").
export function _digCrackShape(tm, dig) {
  const B = tm.B
  const e = 0.006
  const lumps = tm.bm._chunks?.lumpyTopPoints?.(dig.x, dig.y, dig.z)
  const pos = []
  const uv = []
  const idx = []
  const turnUv = (u, v, t) => (t === 0 ? [u, v] : t === 1 ? [1 - v, u] : t === 2 ? [1 - u, 1 - v] : [v, 1 - u])
  // Each face: a grid of (n+1)^2 points from point(i/n, j/n).
  const face = (n, point) => {
    const t = Math.floor(Math.random() * 4)
    const base = pos.length / 3
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const [x, y, z, u, v] = point(i, j)
        pos.push((x - 0.5) * B, (y - 0.5) * B, (z - 0.5) * B)
        uv.push(...turnUv(u, v, t))
      }
    }
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = base + j * (n + 1) + i
        idx.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1)
      }
    }
  }
  const lo = -e
  const hi = 1 + e
  // Real-life ground (RealGround.js): the crack follows its rounded,
  // lumpy faces, a hair outside each.
  const real = tm.bm._chunks?.realFaceGrids?.(dig.x, dig.y, dig.z)
  const REAL_N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
  if (real) {
    real.forEach((g, fi) => face(3, (i, j) => {
      const p = g[j * 4 + i]
      const n = REAL_N[fi]
      return [p[0] + n[0] * e, p[1] + n[1] * e, p[2] + n[2] * e, i / 3, j / 3]
    }))
  }
  // Outward-facing winding: for each, (i, j) runs so a x b points out.
  else {
    face(1, (i, j) => [hi, lo + j * (hi - lo), hi - i * (hi - lo), i, j]) // +x
    face(1, (i, j) => [lo, lo + j * (hi - lo), lo + i * (hi - lo), i, j]) // -x
    face(1, (i, j) => [lo + i * (hi - lo), lo, lo + j * (hi - lo), i, j]) // -y
    face(1, (i, j) => [lo + i * (hi - lo), lo + j * (hi - lo), hi, i, j]) // +z
    face(1, (i, j) => [hi - i * (hi - lo), lo + j * (hi - lo), lo, i, j]) // -z
    if (lumps) face(3, (i, j) => { const [u, v, h] = lumps[(3 - j) * 4 + i]; return [u, h + e, v, i / 3, j / 3] }) // +y, lumpy
    else face(1, (i, j) => [lo + i * (hi - lo), hi, hi - j * (hi - lo), i, j]) // +y
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  return geo
}

// Dig cracks: look (pattern), stage (how far grown), dark lines on solid
// blocks or white on glass. Tiny pictures, made once each.
export function _digCrackTexture(tm, look, stage, glass) {
  tm._digTextures = tm._digTextures || new Map()
  const key = `${look}:${stage}:${glass ? 1 : 0}`
  if (!tm._digTextures.has(key)) tm._digTextures.set(key, tm._crackTexture(100 + look, stage / DIG_STAGES, glass ? null : ['rgba(18,14,10,0.9)', 'rgba(255,255,255,0.18)']))
  return tm._digTextures.get(key)
}

export function _stopDig(tm) {
  tm._dig = null
  if (tm._digMesh) tm._digMesh.visible = false
}

// Pixel-art cracks, drawn once each: CRACK_LOOKS different ones - an
// impact point somewhere near the middle, 4-7 cracks running out from
// it with kinks and branches, and on some a spider web of rings.
// amount (0-1): how much of it is drawn, nearest the impact point first;
// colors: [line, edge] (white lines with a dark edge for glass).
export function _crackTexture(_tm, look, amount = 1, colors = null) {
  const [lineColor, edgeColor] = colors || ['rgba(255,255,255,0.95)', 'rgba(40,50,60,0.45)']
  const c = document.createElement('canvas')
  c.width = c.height = 16
  const ctx = c.getContext('2d')
  let seed = 1013 + look * 7919
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
  const dot = (px, py, color) => {
    if (px < 0 || py < 0 || px > 15 || py > 15) return
    ctx.fillStyle = color
    ctx.fillRect(px, py, 1, 1)
  }
  // Lines are collected first, then drawn nearest the impact point first.
  const segs = []
  const line = (x0, y0, x1, y1) => segs.push([x0, y0, x1, y1])
  const cx = 5 + rand() * 6
  const cy = 5 + rand() * 6
  const arms = 4 + Math.floor(rand() * 4)
  const armPoints = []
  for (let i = 0; i < arms; i++) {
    let ang = (i / arms) * Math.PI * 2 + (rand() - 0.5) * 0.8
    let x = cx
    let y = cy
    const pts = []
    while (x >= 0 && x <= 15 && y >= 0 && y <= 15) {
      const step = 1.5 + rand() * 2
      const nx = x + Math.cos(ang) * step
      const ny = y + Math.sin(ang) * step
      line(x, y, nx, ny)
      pts.push([nx, ny])
      // A side branch now and then.
      if (rand() < 0.22) {
        const ba = ang + (rand() < 0.5 ? -1 : 1) * (0.6 + rand() * 0.5)
        line(nx, ny, nx + Math.cos(ba) * (2 + rand() * 2), ny + Math.sin(ba) * (2 + rand() * 2))
      }
      x = nx
      y = ny
      ang += (rand() - 0.5) * 0.6
    }
    armPoints.push(pts)
  }
  // A spider web: rings joining neighbouring cracks.
  if (look % 2 === 1) {
    for (const ring of [1, 2]) {
      for (let i = 0; i < arms; i++) {
        const p = armPoints[i][ring]
        const q = armPoints[(i + 1) % arms][ring]
        if (p && q && rand() < 0.8) line(p[0], p[1], q[0], q[1])
      }
    }
  }
  segs.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy))
  for (const [x0, y0, x1, y1] of segs.slice(0, Math.ceil(segs.length * amount))) {
    const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
    for (let j = 0; j <= n; j++) {
      const px = Math.round(x0 + ((x1 - x0) * j) / n)
      const py = Math.round(y0 + ((y1 - y0) * j) / n)
      dot(px + 1, py, edgeColor)
      dot(px, py, lineColor)
    }
  }
  dot(Math.round(cx), Math.round(cy), lineColor)
  const tex = new THREE.CanvasTexture(c)
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// Cracked windows get a crack drawn on every face (one InstancedMesh,
// a hair bigger than the block so it shows on top).
export function _rebuildCracks(tm) {
  const bm = tm.bm
  for (const mesh of tm._crackMeshes || []) {
    bm.scene.remove(mesh)
    mesh.geometry.dispose()
    mesh.dispose()
  }
  tm._crackMeshes = []
  if (!tm._cracked.size) return
  tm._crackMaterials = tm._crackMaterials || []
  const B = tm.B
  const size = B * 1.01
  const byLook = new Map()
  for (const c of tm._cracked.values()) {
    const look = c.look || 0
    if (!byLook.has(look)) byLook.set(look, [])
    byLook.get(look).push(c)
  }
  const m = new THREE.Matrix4()
  for (const [look, cells] of byLook) {
    if (!tm._crackMaterials[look]) {
      tm._crackMaterials[look] = new THREE.MeshBasicMaterial({ map: tm._crackTexture(look), transparent: true, alphaTest: 0.1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    }
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(size, size, size), tm._crackMaterials[look], cells.length)
    cells.forEach(({ x, y, z }, i) => {
      m.makeTranslation((x + 0.5) * B, (y + 0.5) * B, (z + 0.5) * B)
      mesh.setMatrixAt(i, m)
    })
    mesh.renderOrder = 2
    bm.scene.add(mesh)
    tm._crackMeshes.push(mesh)
  }
}

// Shard shapes: a square, a thin sliver, a triangle and a small chip.
export function _shardShapes(tm) {
  if (tm._shardGeometries) return tm._shardGeometries
  const B = tm.B
  const tri = new THREE.CylinderGeometry(B * 0.1, B * 0.1, B * 0.02, 3)
  tri.rotateX(Math.PI / 2)
  tm._shardGeometries = [
    new THREE.BoxGeometry(B * 0.14, B * 0.14, B * 0.02),
    new THREE.BoxGeometry(B * 0.05, B * 0.24, B * 0.02),
    tri,
    new THREE.BoxGeometry(B * 0.07, B * 0.06, B * 0.02),
  ]
  return tm._shardGeometries
}

// lookIndex: which BREAK_LOOKS (random when left out).
export function _spawnShards(tm, x, y, z, type, lookIndex = null) {
  const B = tm.B
  const scene = tm.bm.scene
  const shapes = tm._shardShapes()
  let mats = tm._shardMaterials.get(type)
  if (!mats) {
    const color = tm.bm._blockColor(type)
    // The glass's own colour, plus a paler glint for a few pieces (solid
    // blocks broken while playing: their colour and a darker one).
    const glass = tm.bm._isWindowType(type)
    mats = glass ? [
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75 }),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.6), transparent: true, opacity: 0.9 }),
    ] : [
      new THREE.MeshBasicMaterial({ color }),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(0.7) }),
    ]
    tm._shardMaterials.set(type, mats)
  }
  const look = BREAK_LOOKS[lookIndex ?? Math.floor(Math.random() * BREAK_LOOKS.length)]
  tm._lastBreakLook = look.name
  // Flying away from the shooter.
  const cam = tm.bm.camera.position
  const cx = (x + 0.5) * B
  const cy = (y + 0.5) * B
  const cz = (z + 0.5) * B
  const away = new THREE.Vector3(cx - cam.x, 0, cz - cam.z).normalize()
  const n = Math.round(SHARDS_PER_WINDOW * look.count)
  for (let i = 0; i < n; i++) {
    const shard = new THREE.Mesh(shapes[Math.floor(Math.random() * shapes.length)], mats[Math.random() < 0.2 ? 1 : 0])
    shard.position.set(cx + (Math.random() - 0.5) * B * 0.8, cy + (Math.random() - 0.5) * B * 0.8, cz + (Math.random() - 0.5) * B * 0.8)
    shard.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)
    const size = look.sizes[0] + Math.random() * (look.sizes[1] - look.sizes[0])
    scene.add(shard)
    tm._shards.push({
      mesh: shard,
      size,
      vel: new THREE.Vector3(
        away.x * look.out + (Math.random() - 0.5) * look.spread,
        Math.random() * look.up,
        away.z * look.out + (Math.random() - 0.5) * look.spread,
      ).multiplyScalar(B),
      spin: new THREE.Vector3(Math.random() * look.spin, Math.random() * look.spin, Math.random() * look.spin),
      life: SHARD_LIFE * (0.7 + Math.random() * 0.3),
    })
    shard.scale.setScalar(size)
  }
}

export function _updateShards(tm, dt) {
  if (!tm._shards.length) return
  const g = GRAVITY * 0.6 * tm.B
  tm._shards = tm._shards.filter((s) => {
    s.life -= dt
    if (s.life <= 0) {
      tm.bm.scene.remove(s.mesh)
      return false
    }
    s.vel.y -= g * dt
    s.mesh.position.addScaledVector(s.vel, dt)
    s.mesh.rotation.x += s.spin.x * dt
    s.mesh.rotation.y += s.spin.y * dt
    s.mesh.scale.setScalar((s.size || 1) * Math.min(1, s.life * 3))
    return true
  })
}

export function _clearShards(tm) {
  for (const s of tm._shards) tm.bm.scene.remove(s.mesh)
  tm._shards = []
}
