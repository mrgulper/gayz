// Speed pass (2026-12-30): far land drawn simply, camp decorations glued,
// quicker zombie paths. None of it may change what you see or where a
// zombie walks.
import { test, expect } from '@playwright/test'
import { gotoAndWaitForGame } from './helpers.js'

const startGame = (page) => page.evaluate(async () => {
  const g = window.__game
  g.__testNoDraw = true
  g.settings.graphicsLevel = 'realistic'
  g.settings.graphicsLevelAuto = false
  await g._enterBuildMode({ map: 'map3', play: true })
  const s = g.buildMode.survival
  s._spawnTimer = Infinity
  s.onboard.starter = false
})

test('far land is drawn with fewer triangles on the same corners, and gets its detail back up close', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startGame(page)
  const r = await page.evaluate(() => {
    const g = window.__game
    const bm = g.buildMode
    const ch = bm._chunks
    g._tick = () => {}
    bm._applyGraphicsLook()
    // A little hill high up, away from everything.
    const at = { x: 300, z: 300 }
    for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) bm._placeBlockInner(at.x + x, 120, at.z + z, 'grass')
    bm._placeBlockInner(at.x + 2, 121, at.z + 2, 'grass')
    const key = `${at.x >> 4},${120 >> 4},${at.z >> 4}`
    const look = (away) => {
      ch.cullTo(at.x + away, at.z, 200)
      ch.dirty.add(key)
      ch.flush(bm._chunkCells)
      const c = ch.chunks.get(key)
      const pts = new Set()
      let tris = 0
      for (const m of c.meshes) {
        tris += m.geometry.index.count / 3
        const p = m.geometry.attributes.position
        for (let i = 0; i < p.count; i++) pts.add([p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(4)).join())
      }
      return { far: c.far, tris, pts }
    }
    const near = look(0)
    const far = look(120)
    const out = { near: near.far, far: far.far, fewer: near.tris / far.tris, moved: [...far.pts].filter((p) => !near.pts.has(p)).length, points: far.pts.size }
    // Walking back: it asks for its detail again by itself, and the other way.
    ch.lazy.clear()
    ch.cullTo(at.x + 20, at.z, 200)
    out.asksNear = ch.lazy.has(key)
    look(0)
    ch.lazy.clear()
    ch.cullTo(at.x + 66, at.z, 200) // 62 blocks from its edge: between 56 and 68
    out.staysInGap = !ch.lazy.has(key)
    ch.cullTo(at.x + 120, at.z, 200)
    out.asksFar = ch.lazy.has(key)
    // Split screen upside down: everything in full.
    ch.cullTo(at.x + 120, at.z, 200, { plain: false })
    ch.dirty.add(key)
    ch.flush(bm._chunkCells)
    out.full = ch.chunks.get(key).far
    return out
  })
  expect(r.near).toBe(false)
  expect(r.far).toBe(true)
  expect(r.fewer).toBeGreaterThan(5)
  expect(r.points).toBeGreaterThan(20)
  expect(r.moved).toBe(0)
  expect([r.asksNear, r.staysInGap, r.asksFar, r.full]).toEqual([true, true, true, false])
})

test('zombie paths: the quick way gives exactly the old answer, and rests while nothing changes', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startGame(page)
  const r = await page.evaluate(() => {
    const g = window.__game
    const s = g.buildMode.survival
    const bm = s.bm
    g._tick = () => {}
    const P = bm.tryMode.pos
    const quick = s._cellCode
    const out = { sizes: [], diff: 0 }
    for (const [dx, dz] of [[0, 0], [40, 10], [-60, 30], [90, -70]]) {
      const x = Math.floor(P.x + dx), z = Math.floor(P.z + dz)
      let y = 60
      while (y > -10 && !s._standable(x, y, z)) y--
      // (The second one is far outside the first one's block of cells.)
      const from = [[x, y, z], [x + 7, y, z - 3], [x + 150, y, z]]
      s._rebuildFlow(from)
      const a = s._flow
      s._cellCode = (i, j, k) => (bm._cellIsLadder(i, j, k) ? -1 : bm._cellSolidTop(i, j, k))
      s._rebuildFlow(from)
      delete s._cellCode
      if (s._cellCode !== quick) out.diff += 1000
      out.sizes.push(a.size)
      if (a.size !== s._flow.size) out.diff++
      for (const [k, v] of s._flow) if (a.get(k) !== v) out.diff++
    }
    // A block placed or broken counts as a change.
    const rev = bm._blocks.rev
    bm._placeBlockInner(300, 120, 300, 'stone')
    out.placed = bm._blocks.rev > rev
    const rev2 = bm._blocks.rev
    bm._blocks.deleteAt(300, 120, 300)
    out.broken = bm._blocks.rev > rev2
    return out
  })
  expect(r.diff).toBe(0)
  expect(Math.max(...r.sizes)).toBeGreaterThan(1000)
  expect([r.placed, r.broken]).toEqual([true, true])
})

test('camp decorations: boxes that never move are one shape, the ones that do are left alone', async ({ page }) => {
  await gotoAndWaitForGame(page)
  await startGame(page)
  const r = await page.evaluate(async () => {
    const s = window.__game.buildMode.survival
    for (let i = 0; i < 200 && !s.camp?.trophies?.group; i++) await new Promise((f) => setTimeout(f, 50))
    const c = s.camp
    const meshes = (g) => { let n = 0; g?.traverse((o) => { if (o.isMesh) n++ }); return n }
    const glued = c.trophies.group.children.find((o) => o.isMesh && o.material.vertexColors)
    const colours = new Set()
    const col = glued.geometry.attributes.color
    for (let i = 0; i < col.count; i++) colours.add([col.getX(i), col.getY(i), col.getZ(i)].map((v) => v.toFixed(3)).join())
    const out = {
      trophies: meshes(c.trophies.group), labels: c.trophies.labels.every((l) => l.parent === c.trophies.group), colours: colours.size,
      seeds: !c.feeder?.group || c.feeder.seedBox.parent === c.feeder.group,
      fish: !c.aquarium?.group || c.aquarium.fish.every((f) => Object.values(f).filter((o) => o?.isObject3D).every((o) => !!o.parent)),
      zoo: !c.zoo?.group || c.zoo.zombies.every((z) => z.group.parent === c.zoo.group),
    }
    // Put away and built again without trouble.
    c.trophies.dispose()
    c.trophies.build()
    out.again = meshes(c.trophies.group)
    return out
  })
  expect(r.trophies).toBeLessThan(5)
  expect(r.colours).toBeGreaterThan(4)
  expect([r.labels, r.seeds, r.fish, r.zoo]).toEqual([true, true, true, true])
  expect(r.again).toBe(r.trophies)
})
