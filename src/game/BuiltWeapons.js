// The weapons with no model file, built here from smooth shapes (rounded
// boxes, tubes, turned and cut-out pieces) - 2026-12-24, Gaymi: "the gun
// models should be better". Until then they were plain boxes.
//
// All point along -z like a gun's muzzle, with the back end a little behind
// the origin, so the hands (BuildTryMode._findHandSpots) and the side-on
// Inventory pictures fit them. Sizes match the old box ones.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

// (A little darker than the colour's own number: the gun light is strong.)
const DIM = 0.68
const mat = (color, roughness, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(metalness > 0.5 ? 1 : DIM), roughness, metalness, ...extra })

// Wood with its grain drawn on (one small picture per colour).
const GRAIN = new Map()
// along: the grain runs along a tube or a cut-out board.
function wood(color, roughness = 0.55, along = false) {
  const key = `${color}${along}`
  let map = GRAIN.get(key)
  if (!map) {
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 128
    const g = c.getContext('2d')
    g.fillStyle = `#${color.toString(16).padStart(6, '0')}`
    g.fillRect(0, 0, 64, 128)
    let seed = color % 9973
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280)
    for (let i = 0; i < 46; i++) {
      const x = rnd() * 64
      const w = rnd() * 5
      g.strokeStyle = rnd() < 0.7 ? 'rgba(35,16,4,0.28)' : 'rgba(255,220,170,0.16)'
      g.lineWidth = 0.6 + rnd() * 1.4
      g.beginPath()
      g.moveTo(x, 0)
      g.bezierCurveTo(x + w, 40, x - w, 85, x + w * 0.4, 128)
      g.stroke()
    }
    map = new THREE.CanvasTexture(c)
    map.colorSpace = THREE.SRGBColorSpace
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.anisotropy = 8
    if (along) map.rotation = Math.PI / 2
    GRAIN.set(key, map)
  }
  return new THREE.MeshStandardMaterial({ map, color: new THREE.Color(DIM, DIM, DIM), roughness, metalness: 0 })
}

function kit() {
  const group = new THREE.Group()
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m)
    mesh.position.set(x, y, z)
    mesh.rotation.set(rx, ry, rz)
    group.add(mesh)
    return mesh
  }
  const block = (w, h, d, m, x, y, z, r = 0.012, rx = 0, rz = 0) => add(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), m, x, y, z, rx, 0, rz)
  // A rod along z (turn it with rx).
  const rod = (r, len, m, x, y, z, rx = 0, rz = 0, r2 = r) => add(new THREE.CylinderGeometry(r2, r, len, 14), m, x, y, z, Math.PI / 2 + rx, 0, rz)
  // A bent tube through points.
  const tube = (pts, r, m, closed = false, seg = 40) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed), seg, r, 10, closed), m)
  const finish = () => {
    group.traverse((o) => {
      if (!o.isMesh) return
      o.castShadow = false
      o.frustumCulled = false
    })
    return group
  }
  return { group, add, block, rod, tube, finish }
}

// A flat shape cut out of a board, standing up along z: pts are [z, y].
function cutOut(pts, thick, smooth, bevel = 0.004) {
  const s = new THREE.Shape()
  const v = pts.map(([z, y]) => new THREE.Vector2(z, y))
  if (smooth) {
    const c = new THREE.SplineCurve([...v, v[0]]).getPoints(64)
    s.setFromPoints(c)
  } else s.setFromPoints(v)
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 12 })
  g.translate(0, 0, -thick / 2)
  // (Shape x -> world z, its depth -> world x.)
  g.rotateY(-Math.PI / 2)
  return g
}

// The Boomerang: a carved, polished wooden V standing up, a blue band
// painted round each arm. A throw lays it flat (PlayThrow).
export function makeBoomerang() {
  const { add, block, finish } = kit()
  const w = wood(0xb8743a, 0.4, true)
  const band = mat(0x2f7fd6, 0.35)
  const cream = mat(0xf0e2c0, 0.45)
  add(cutOut([[-0.325, -0.055], [-0.3, -0.018], [-0.16, 0.058], [-0.03, 0.118], [0.02, 0.1], [0.075, 0.02], [0.112, -0.062], [0.1, -0.09], [0.068, -0.082], [0.03, 0.005], [-0.025, 0.055], [-0.14, 0.004], [-0.285, -0.06]], 0.014, true, 0.006), w)
  for (const [y, z, rx] of [[-0.007, -0.232, -0.42], [-0.022, 0.07, 1.08]]) {
    block(0.03, 0.062, 0.03, band, 0, y, z, 0.006, rx)
    block(0.0305, 0.0625, 0.006, cream, 0, y, z, 0.002, rx)
  }
  return finish()
}

// The Slingshot: a polished wooden Y with a wrapped grip, a rubber band
// pulled back to a leather pouch with a pebble in it.
export function makeSlingshot() {
  const { group, add, rod, tube, block, finish } = kit()
  const w = wood(0x9a6232, 0.45, true)
  const wrap = mat(0x54331d, 0.8)
  const band = mat(0xb03326, 0.5)
  const pouch = mat(0x6e4a2c, 0.75)
  const stone = mat(0x9a9a95, 0.85)
  tube([[0, -0.125, -0.115], [0, -0.06, -0.12], [0, -0.008, -0.12]], 0.018, w)
  for (const x of [-1, 1]) {
    tube([[0, -0.012, -0.12], [x * 0.03, 0.012, -0.12], [x * 0.047, 0.045, -0.12], [x * 0.047, 0.082, -0.12]], 0.0135, w)
    add(new THREE.SphereGeometry(0.0135, 14, 10), w, x * 0.047, 0.082, -0.12)
    // The band's lashing at the tip, then the band back to the pouch.
    add(new THREE.CylinderGeometry(0.0165, 0.0165, 0.014, 14), band, x * 0.047, 0.068, -0.12)
    tube([[x * 0.047, 0.069, -0.106], [x * 0.03, 0.065, -0.04], [x * 0.012, 0.062, 0.022]], 0.0042, band)
  }
  // Leather wound round the grip.
  for (let i = 0; i < 6; i++) add(new THREE.TorusGeometry(0.0185, 0.0055, 8, 18), wrap, 0, -0.112 + i * 0.0125, -0.1165, Math.PI / 2 + 0.12)
  block(0.044, 0.028, 0.012, pouch, 0, 0.062, 0.032, 0.006)
  add(new THREE.IcosahedronGeometry(0.014, 2), stone, 0, 0.066, 0.021)
  rod(0.019, 0.008, wrap, 0, -0.127, -0.115, Math.PI / 2)
  // Its Y doesn't show side-on: the Inventory picture turns it (InventoryUI).
  group.userData.thumbYaw = 0.85
  return finish()
}

// The Bow: a laminated recurve bow held upright, limbs curving away from
// you, a leather grip, and an arrow with feathers on the string.
export function makeBow() {
  const { add, block, rod, tube, finish } = kit()
  const w = wood(0x8a4a1e, 0.35)
  const pale = wood(0xc99a58, 0.4)
  const grip = mat(0x3b2a20, 0.75)
  const cord = mat(0xe8e0cc, 0.8)
  const shaft = wood(0xc89a5a, 0.6)
  const steel = mat(0xc3cad2, 0.22, 1)
  const fins = mat(0xd9433a, 0.7, 0, { side: THREE.DoubleSide })
  const Z = -0.14
  const at = (u, off = 0) => [0, u * 0.25, Z - (1 - u * u) * 0.075 + u ** 6 * -0.035 + off]
  // Each limb: a strip that gets thinner towards its tip, pale wood inside.
  for (const s of [-1, 1]) {
    for (const [m, off, wide, thick] of [[w, 0, 0.03, 0.013], [pale, 0.009, 0.027, 0.005]]) {
      const N = 18
      const pos = []
      const uv = []
      const idx = []
      for (let i = 0; i <= N; i++) {
        const u = s * (0.1 + (0.9 * i) / N)
        const k = 1 - (0.55 * i) / N
        const [, y, z] = at(u, off * k)
        const hw = (wide / 2) * k
        const ht = (thick / 2) * (0.6 + 0.4 * k)
        for (const [x, dz] of [[-hw, -ht], [hw, -ht], [hw, ht], [-hw, ht]]) {
          pos.push(x, y, z + dz)
          uv.push(x * 12 + dz * 20, i / 6)
        }
        if (i < N) for (let q = 0; q < 4; q++) {
          const a = i * 4 + q
          const b = i * 4 + ((q + 1) % 4)
          if (s > 0) idx.push(a, a + 4, b, b, a + 4, b + 4)
          else idx.push(a, b, a + 4, b, b + 4, a + 4)
        }
      }
      let g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      g.setIndex(idx)
      g = g.toNonIndexed()
      g.computeVertexNormals()
      const strip = add(g, m)
      strip.material.side = THREE.DoubleSide
    }
    // The tip the string loops over, and bindings by the grip.
    const tip = at(s)
    block(0.016, 0.022, 0.018, grip, 0, tip[1], tip[2], 0.005)
    const b = at(s * 0.2)
    block(0.036, 0.012, 0.03, cord, 0, b[1], b[2] + 0.002, 0.005)
  }
  block(0.036, 0.095, 0.036, grip, 0, 0, at(0)[2] + 0.004, 0.012)
  const end = at(1)
  // The string, drawn back a touch by the arrow.
  tube([[0, end[1], end[2]], [0, 0.004, end[2] + 0.03], [0, -end[1], end[2]]], 0.0022, cord, false, 24)
  const back = end[2] + 0.03
  const len = back - at(0)[2] + 0.2
  rod(0.0048, len, shaft, 0, 0.004, back - len / 2)
  add(new THREE.ConeGeometry(0.012, 0.042, 4), steel, 0, 0.004, back - len - 0.018, -Math.PI / 2, Math.PI / 4)
  rod(0.0062, 0.012, fins, 0, 0.004, back - 0.004)
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + Math.PI / 2
    const f = add(cutOut([[-0.075, 0.004], [-0.05, 0.02], [-0.012, 0.022], [-0.018, 0.004]], 0.0008, false, 0.0004), fins, 0, 0.004, back)
    f.rotation.z = a - Math.PI / 2
  }
  return finish()
}

// The Chainsaw: a rounded orange engine with vents and a pull cord, a
// bent top handle, a back grip with its trigger, and a long steel bar with
// a chain of teeth all the way round.
export function makeChainsaw() {
  const { add, block, rod, tube, finish } = kit()
  const orange = mat(0xe8651a, 0.32, 0.05)
  const cream = mat(0xe9e2d2, 0.4)
  const dark = mat(0x232427, 0.6, 0.1)
  const rubber = mat(0x18191b, 0.85)
  const steel = mat(0xc6ccd2, 0.24, 1)
  const chain = mat(0x6d7178, 0.35, 1)
  block(0.12, 0.13, 0.22, orange, 0, 0, 0.03, 0.03)
  block(0.1, 0.05, 0.16, cream, 0, 0.062, 0.03, 0.018)
  // Side covers: the clutch (bar side) and the starter with its vents.
  block(0.02, 0.085, 0.14, dark, -0.062, -0.012, -0.02, 0.009)
  add(new THREE.CylinderGeometry(0.043, 0.043, 0.018, 24), dark, 0.062, 0, 0.04, 0, 0, Math.PI / 2)
  for (let i = 0; i < 5; i++) block(0.006, 0.05 - Math.abs(i - 2) * 0.011, 0.005, orange, 0.072, 0, 0.04 + (i - 2) * 0.013, 0.002)
  rod(0.006, 0.03, rubber, 0.068, 0.055, 0.075, Math.PI / 2, Math.PI / 2)
  // Exhaust, fuel caps, two bar nuts.
  block(0.05, 0.04, 0.02, steel, 0.02, -0.02, -0.088, 0.006)
  for (const z of [0.0, 0.09]) rod(0.014, 0.012, dark, -0.066, 0.036, z, 0, Math.PI / 2).rotation.set(0, 0, Math.PI / 2)
  for (const z of [-0.055, -0.02]) add(new THREE.CylinderGeometry(0.008, 0.008, 0.008, 6), steel, -0.074, -0.012, z, 0, 0, Math.PI / 2)
  // The top handle, bent from one tube, and the hand guard before it.
  tube([[0, 0.05, -0.068], [0, 0.11, -0.062], [0, 0.128, -0.03], [0, 0.13, 0.04], [0, 0.122, 0.09], [0, 0.06, 0.104]], 0.0125, rubber)
  block(0.09, 0.075, 0.01, dark, 0, 0.09, -0.092, 0.005, 0.25)
  // The back grip: a loop with a trigger.
  tube([[0, 0.035, 0.125], [0, 0.045, 0.17], [0, 0.025, 0.21], [0, -0.03, 0.212], [0, -0.05, 0.17], [0, -0.05, 0.125]], 0.014, rubber)
  block(0.008, 0.026, 0.012, orange, 0, 0.03, 0.165, 0.003, 0.3)
  // The bar (a long plate with a round nose) and its chain.
  const from = -0.07
  const to = -0.55
  const R = 0.034
  const y0 = -0.01
  const outline = (r) => {
    const p = [[from, y0 - r], [from, y0 + r]]
    for (let i = 0; i <= 14; i++) {
      const a = Math.PI / 2 + (Math.PI * i) / 14
      p.push([to + r + Math.cos(a) * r, y0 + Math.sin(a) * r])
    }
    return p
  }
  add(cutOut(outline(R), 0.008, false, 0.002), steel)
  for (const z of [-0.16, -0.27, -0.38]) block(0.0135, 0.012, 0.06, dark, 0, y0, z, 0.006)
  // Links round the edge, every other one with a tooth.
  const path = []
  for (let z = from - 0.01; z > to + R; z -= 0.017) path.push([z, y0 + R + 0.004, 0])
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / 6
    path.push([to + R + Math.cos(a) * (R + 0.004), y0 + Math.sin(a) * (R + 0.004), a - Math.PI / 2])
  }
  for (let z = to + R + 0.012; z < from; z += 0.017) path.push([z, y0 - R - 0.004, Math.PI])
  const link = new RoundedBoxGeometry(0.016, 0.009, 0.0145, 1, 0.002)
  const tooth = cutOut([[-0.007, 0], [-0.005, 0.0125], [0.006, 0.006], [0.007, 0]], 0.01, false, 0.001)
  const links = new THREE.InstancedMesh(link, chain, path.length)
  const teeth = new THREE.InstancedMesh(tooth, steel, Math.ceil(path.length / 2))
  const o = new THREE.Object3D()
  path.forEach(([z, y, a], i) => {
    o.position.set(0, y, z)
    o.rotation.set(-a, 0, 0)
    o.updateMatrix()
    links.setMatrixAt(i, o.matrix)
    if (i % 2 === 0) teeth.setMatrixAt(i / 2, o.matrix)
  })
  for (const m of [links, teeth]) add(m.geometry, m.material).removeFromParent()
  return finishInstanced(finish(), [links, teeth])
}

// Instanced pieces as plain merged meshes: copies, pictures and gun skins
// only know ordinary ones.
function finishInstanced(group, list) {
  const m4 = new THREE.Matrix4()
  for (const inst of list) {
    const src = inst.geometry.index ? inst.geometry.toNonIndexed() : inst.geometry
    const n = src.attributes.position.count
    const pos = new Float32Array(n * 3 * inst.count)
    const nor = new Float32Array(n * 3 * inst.count)
    const uv = new Float32Array(n * 2 * inst.count)
    const v = new THREE.Vector3()
    const nm = new THREE.Matrix3()
    for (let i = 0; i < inst.count; i++) {
      inst.getMatrixAt(i, m4)
      nm.getNormalMatrix(m4)
      for (let k = 0; k < n; k++) {
        v.fromBufferAttribute(src.attributes.position, k).applyMatrix4(m4).toArray(pos, (i * n + k) * 3)
        v.fromBufferAttribute(src.attributes.normal, k).applyMatrix3(nm).normalize().toArray(nor, (i * n + k) * 3)
      }
      if (src.attributes.uv) uv.set(src.attributes.uv.array, i * n * 2)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    const mesh = new THREE.Mesh(g, inst.material)
    mesh.castShadow = false
    mesh.frustumCulled = false
    group.add(mesh)
    inst.dispose()
  }
  return group
}

// The Lasso: a coil of twisted rope held up in the hand, tied with a
// leather strap, the open loop hanging below it.
export function makeLasso() {
  const { group, add, tube, block, finish } = kit()
  // Rope: its twist is drawn on.
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d')
  g.fillStyle = '#c39a5c'
  g.fillRect(0, 0, 32, 32)
  g.lineWidth = 5
  g.strokeStyle = '#8a6438'
  for (const x of [-32, -16, 0, 16, 32]) {
    g.beginPath()
    g.moveTo(x, 34)
    g.lineTo(x + 34, -2)
    g.stroke()
  }
  const twist = (n) => {
    const tx = new THREE.CanvasTexture(c)
    tx.colorSpace = THREE.SRGBColorSpace
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping
    tx.repeat.set(n, 1)
    tx.anisotropy = 8
    return mat(0xffffff, 0.9, 0, { map: tx })
  }
  const coil = twist(22)
  for (let i = 0; i < 4; i++) add(new THREE.TorusGeometry(0.058 + (i % 2) * 0.004, 0.0075, 10, 40), coil, 0, 0.02 + (i % 2) * 0.002, -0.094 - i * 0.012)
  block(0.03, 0.022, 0.062, mat(0x5a3419, 0.7), 0, 0.08, -0.112, 0.008)
  tube([[0.045, -0.02, -0.12], [0.058, -0.055, -0.125], [0.05, -0.09, -0.12], [0.068, -0.105, -0.12]], 0.007, twist(7))
  const loop = add(new THREE.TorusGeometry(0.052, 0.007, 10, 40), twist(20), 0.075, -0.142, -0.12)
  loop.scale.set(1, 0.72, 1)
  add(new THREE.SphereGeometry(0.0125, 12, 10), twist(2), 0.068, -0.105, -0.12)
  // Its rings face you: the Inventory picture turns it side-on.
  group.userData.thumbYaw = 1.2
  return finish()
}

// Old Sparkle, the story's golden gun (OldSparkle.js): a big revolver Tess
// put together from what she had - a scratched steel frame, tape round a
// wooden grip - with one thing on it that's pure polished gold: the barrel.
// (Its scope, battery and crown are there but hidden till you win them,
// OldSparkle.js.)
export function makeSparkle() {
  const { group, add, block, rod, tube, finish } = kit()
  const gold = mat(0xf2b524, 0.16, 1)
  const rose = mat(0xffdf86, 0.2, 1)
  const steel = mat(0x7d838c, 0.38, 1)
  const dark = mat(0x34373d, 0.5, 0.8)
  const grip = wood(0x7a4522, 0.4)
  const tape = mat(0x3f6fae, 0.85)
  const bore = mat(0x0c0a08, 0.95)
  // The barrel: long, eight-sided, a ring at the mouth and one halfway.
  const Y = 0.036
  add(new THREE.CylinderGeometry(0.0245, 0.0245, 0.27, 8), gold, 0, Y, -0.235, Math.PI / 2, Math.PI / 8)
  rod(0.0295, 0.022, rose, 0, Y, -0.366)
  rod(0.0285, 0.012, rose, 0, Y, -0.235)
  rod(0.0285, 0.014, rose, 0, Y, -0.112)
  rod(0.0135, 0.004, bore, 0, Y, -0.3778)
  // A rib along the top with the front sight; the rod under it.
  block(0.011, 0.012, 0.25, gold, 0, Y + 0.0275, -0.235, 0.003)
  block(0.006, 0.02, 0.022, rose, 0, Y + 0.04, -0.352, 0.002)
  rod(0.0095, 0.17, steel, 0, Y - 0.037, -0.185)
  rod(0.0125, 0.02, dark, 0, Y - 0.037, -0.275)
  // The frame, open in the middle for the drum.
  block(0.044, 0.02, 0.135, steel, 0, Y + 0.032, -0.042, 0.007)
  block(0.044, 0.026, 0.13, steel, 0, Y - 0.052, -0.042, 0.008)
  block(0.046, 0.1, 0.028, steel, 0, Y - 0.01, -0.098, 0.008)
  block(0.046, 0.1, 0.04, steel, 0, Y - 0.01, 0.022, 0.01)
  // The drum: six chambers cut along it.
  rod(0.041, 0.074, dark, 0, Y - 0.008, -0.045)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6
    rod(0.0085, 0.05, steel, Math.cos(a) * 0.0395, Y - 0.008 + Math.sin(a) * 0.0395, -0.052)
    rod(0.0085, 0.003, gold, Math.cos(a) * 0.026, Y - 0.008 + Math.sin(a) * 0.026, -0.0065)
  }
  // The scope: gold, on two steel feet, a blue eye at the back.
  const whole = [...group.children]
  rod(0.0175, 0.12, gold, 0, Y + 0.078, -0.05)
  rod(0.0235, 0.03, rose, 0, Y + 0.078, -0.118)
  rod(0.022, 0.022, rose, 0, Y + 0.078, 0.014)
  rod(0.0185, 0.004, mat(0x3aa8ff, 0.1, 0.2), 0, Y + 0.078, -0.1345)
  rod(0.0175, 0.004, mat(0x3aa8ff, 0.1, 0.2), 0, Y + 0.078, 0.0265)
  add(new THREE.CylinderGeometry(0.009, 0.009, 0.02, 12), rose, 0, Y + 0.1, -0.05)
  for (const z of [-0.085, -0.015]) block(0.014, 0.024, 0.014, steel, 0, Y + 0.052, z, 0.002)
  const scope = new THREE.Group()
  scope.name = 'sparkle-scope'
  scope.visible = false
  for (const o of group.children.filter((c) => !whole.includes(c))) scope.add(o)
  group.add(scope)
  const later = (name, make) => {
    const was = [...group.children]
    make()
    const g = new THREE.Group()
    g.name = name
    g.visible = false
    for (const o of group.children.filter((c) => !was.includes(c))) g.add(o)
    group.add(g)
  }
  // The battery: a blue cell in a gold cage under the barrel, two wires.
  later('sparkle-battery', () => {
    const cell = new THREE.MeshStandardMaterial({ color: 0x5ad4ff, emissive: 0x1c8cff, emissiveIntensity: 1.3, roughness: 0.25 })
    rod(0.021, 0.085, cell, 0, Y - 0.062, -0.2)
    for (const z of [-0.24, -0.2, -0.16]) rod(0.0245, 0.008, gold, 0, Y - 0.062, z)
    rod(0.0125, 0.014, rose, 0, Y - 0.062, -0.25)
    for (const x of [-0.016, 0.016]) tube([[x, Y - 0.06, -0.16], [x * 1.9, Y - 0.052, -0.12], [x * 1.6, Y - 0.03, -0.09]], 0.0036, tape)
  })
  // The crown, round the mouth of the barrel: five points, five gems.
  later('sparkle-crown', () => {
    const gem = [0xff4a6a, 0x3aa8ff, 0x3aff8a]
    rod(0.0345, 0.016, gold, 0, Y, -0.352)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      add(new THREE.ConeGeometry(0.0085, 0.034, 6), gold, Math.cos(a) * 0.0335, Y + Math.sin(a) * 0.0335, -0.374, -Math.PI / 2)
      add(new THREE.SphereGeometry(0.0055, 8, 6), new THREE.MeshStandardMaterial({ color: gem[i % 3], emissive: gem[i % 3], emissiveIntensity: 0.7, roughness: 0.2 }), Math.cos(a) * 0.037, Y + Math.sin(a) * 0.037, -0.35)
    }
  })
  // Rear sight, hammer, trigger and its guard.
  block(0.022, 0.01, 0.012, dark, 0, Y + 0.046, 0.016, 0.002)
  block(0.012, 0.036, 0.016, dark, 0, Y + 0.036, 0.052, 0.004, 0.55)
  tube([[0, Y - 0.062, -0.058], [0, Y - 0.1, -0.046], [0, Y - 0.106, -0.018], [0, Y - 0.086, 0.012]], 0.0042, steel)
  tube([[0, Y - 0.062, -0.024], [0, Y - 0.082, -0.026], [0, Y - 0.094, -0.034]], 0.0038, dark, false, 12)
  // The grip, bent back, blue tape wound round it.
  add(cutOut([[0.0, 0.0], [0.05, 0.012], [0.072, -0.03], [0.1, -0.105], [0.086, -0.122], [0.048, -0.116], [0.03, -0.06], [0.008, -0.028]], 0.032, true, 0.006), grip, 0, Y - 0.05, 0.004)
  for (let i = 0; i < 3; i++) block(0.047, 0.012, 0.05, tape, 0, Y - 0.105 - i * 0.0135, 0.05 + i * 0.0055, 0.004, -0.32)
  // Tess's star on the side.
  for (const x of [-0.0235, 0.0235]) add(new THREE.CylinderGeometry(0.011, 0.011, 0.003, 5), gold, x, Y - 0.026, 0.022, 0, 0, Math.PI / 2)
  return finish()
}
