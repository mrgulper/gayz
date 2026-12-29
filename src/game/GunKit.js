// The workshop our own weapon models are made in (2026-12-29, Gaymi: "for
// the gun models can you make them instead"). Before, 15 of them were other
// people's downloaded models (4 MB); OwnGuns.js now draws every one from
// shapes with these tools.
//
// A gun is written down in centimetres, like a side-on drawing: f = how far
// forward from its back end, y = up from the middle of the barrel, x = to
// the right. finish(len) scales it so it is `len` long in the game, points
// it down -z and leaves its back a fifth behind the origin (what
// TryArms._findHandSpots and the Inventory pictures expect), and joins all
// pieces of one material into one mesh: a gun is about 6 draws, not 80.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const H = Math.PI / 2
const UV = 0.05 // the small pictures repeat every 20 cm
const EDGE = 1.5 // corners of metal parts are rubbed this much brighter

// ---------- materials ----------

const seeded = (seed) => () => ((seed = (seed * 9301 + 49297) % 233280) / 233280)
const pictures = new Map()
function picture(kind) {
  if (pictures.has(kind)) return pictures.get(kind)
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  c.gunPicture = true // Lite Textures may halve it
  const g = c.getContext('2d')
  const rnd = seeded(kind.length * 977 + 13)
  g.fillStyle = kind === 'wood' ? '#d8d0c8' : '#dcdcdc'
  g.fillRect(0, 0, S, S)
  // Everything is drawn twice where it crosses the side, so it repeats.
  if (kind === 'wood') {
    for (let i = 0; i < 150; i++) {
      const y = rnd() * S
      const a = 1.5 + rnd() * 5
      const ph = rnd() * 6
      g.strokeStyle = rnd() < 0.72 ? `rgba(40,20,8,${0.1 + rnd() * 0.28})` : `rgba(255,240,215,${0.1 + rnd() * 0.2})`
      g.lineWidth = 0.6 + rnd() * 2.2
      g.beginPath()
      for (let x = 0; x <= S; x += 8) g.lineTo(x, y + Math.sin((x / S) * Math.PI * 2 + ph) * a)
      g.stroke()
    }
    for (let i = 0; i < 260; i++) {
      g.fillStyle = 'rgba(35,16,5,0.4)'
      g.fillRect(rnd() * S, rnd() * S, 4 + rnd() * 9, 0.8)
    }
  } else if (kind === 'grip') {
    // Moulded plastic: a fine pebble.
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.3)'
      g.fillRect(rnd() * S, rnd() * S, 1.6, 1.6)
    }
  } else {
    // Machined metal: faint cloudy patches, hairline scratches.
    for (let i = 0; i < 60; i++) {
      const x = rnd() * S
      const y = rnd() * S
      const r = 14 + rnd() * 40
      const l = rnd() < 0.5 ? '0,0,0' : '255,255,255'
      for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r)
        gr.addColorStop(0, `rgba(${l},0.1)`)
        gr.addColorStop(1, `rgba(${l},0)`)
        g.fillStyle = gr
        g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2)
      }
    }
    for (let i = 0; i < 90; i++) {
      const x = rnd() * S
      const y = rnd() * S
      g.strokeStyle = `rgba(255,255,255,${0.12 + rnd() * 0.3})`
      g.lineWidth = 0.5 + rnd() * 0.5
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + (rnd() - 0.3) * 34, y + (rnd() - 0.5) * 9)
      g.stroke()
    }
  }
  const tx = new THREE.CanvasTexture(c)
  tx.colorSpace = THREE.SRGBColorSpace
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping
  tx.anisotropy = 8
  pictures.set(kind, tx)
  return tx
}

const LOOKS = {
  steel: [0x5b6068, 0.36, 0.9, 'metal'], // gunmetal
  blued: [0x33373f, 0.36, 0.9, 'metal'], // nearly black, blue sheen
  black: [0x24262a, 0.5, 0.55, 'metal'], // painted black
  bright: [0xc9ced4, 0.24, 1, 'metal'],
  brass: [0xd9a441, 0.28, 1, 'metal'],
  copper: [0xb8693c, 0.32, 1, 'metal'],
  plastic: [0x1d1e21, 0.72, 0, 'grip'],
  rubber: [0x131416, 0.9, 0, 'grip'],
  olive: [0x4a5233, 0.62, 0.05, 'grip'],
  tan: [0x8c7449, 0.65, 0.05, 'grip'],
  walnut: [0x5e3319, 0.42, 0, 'wood'],
  redwood: [0x74351a, 0.38, 0, 'wood'],
  leather: [0x5b3418, 0.72, 0, 'grip'],
  red: [0xa81f18, 0.36, 0.25, 'metal'],
  orange: [0xd9691a, 0.4, 0.15, 'metal'],
  yellow: [0xd8a91c, 0.45, 0.1, 'metal'],
  green: [0x4d6034, 0.5, 0.25, 'metal'],
  white: [0xd8d8d2, 0.5, 0, 'grip'],
  hole: [0x050505, 1, 0, null],
  glass: [0x24508c, 0.06, 0.6, null],
  violetSteel: [0x4a4360, 0.3, 0.9, 'metal'],
  violet: [0x2a0b4e, 0.35, 0, null, 0xa64dff, 2],
  fire: [0x3a1004, 0.4, 0, null, 0xff7a1c, 1.6],
}
const materials = new Map()
function material(name) {
  if (!materials.has(name)) {
    const [color, roughness, metalness, pic, glow, power] = LOOKS[name]
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, map: pic ? picture(pic) : null, vertexColors: true })
    if (glow) {
      m.emissive.setHex(glow)
      m.emissiveIntensity = power
    }
    m.name = name
    m.envMapIntensity = 1.1
    materials.set(name, m)
  }
  return materials.get(name)
}

// ---------- shapes ----------

export function gunKit() {
  const pieces = new Map() // material name -> geometries

  // o: { x, y, f } moves it, { pitch, yaw, roll } turns it (radians, about
  // its own middle; pitch > 0 = front up).
  const put = (geo, m, { x = 0, y = 0, f = 0, pitch = 0, yaw = 0, roll = 0 } = {}) => {
    const g = geo.index ? geo.toNonIndexed() : geo
    if (pitch || yaw || roll) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')))
    g.translate(x, y, -f)
    if (!pieces.has(m)) pieces.set(m, [])
    pieces.get(m).push(g)
  }

  // A rounded box from f0 to f1 and y0 to y1, w wide.
  const box = (f0, f1, y0, y1, w, m, { x = 0, r = 0.25, ...turn } = {}) => {
    const d = f1 - f0
    const h = y1 - y0
    put(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.05, h / 2.05, d / 2.05)), m, { x, y: (y0 + y1) / 2, f: (f0 + f1) / 2, ...turn })
  }
  // A side-on outline [[f, y], ...] cut out of a board w thick. smooth: a
  // curve through the points. holes: outlines cut out of it.
  const cut = (pts, w, m, { x = 0, r = 0.3, smooth = false, holes = [], ...turn } = {}) => {
    const line = (list) => {
      const v = list.map(([a, b]) => new THREE.Vector2(a, b))
      return smooth ? new THREE.CatmullRomCurve3(v.map((p) => new THREE.Vector3(p.x, p.y, 0)), true, 'centripetal').getPoints(list.length * 6).slice(0, -1).map((p) => new THREE.Vector2(p.x, p.y)) : v
    }
    const s = new THREE.Shape(line(pts))
    for (const h of holes) s.holes.push(new THREE.Path(line(h)))
    const b = Math.min(r, w / 2.1)
    const g = new THREE.ExtrudeGeometry(s, { depth: w - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 8 })
    g.translate(0, 0, b - w / 2)
    g.rotateY(H)
    put(g, m, { x, ...turn })
  }
  // A rod along the barrel; r1: its radius at the front.
  const rod = (f0, f1, r, m, { x = 0, y = 0, r1 = r, seg = 20, open = false, ...turn } = {}) => {
    const g = new THREE.CylinderGeometry(r1, r, f1 - f0, seg, 1, open)
    g.rotateX(-H)
    put(g, m, { x, y, f: (f0 + f1) / 2, ...turn })
  }
  // A turned piece round the barrel's line: [[f, radius], ...].
  const turned = (pts, m, { x = 0, y = 0, seg = 24, ...turn } = {}) => {
    const g = new THREE.LatheGeometry(pts.map(([f, r]) => new THREE.Vector2(Math.max(r, 0.001), f)), seg)
    g.rotateX(-H)
    put(g, m, { x, y, ...turn })
  }
  // A pin across the gun, x0 to x1.
  const pin = (f, y, x0, x1, r, m, seg = 14) => {
    const g = new THREE.CylinderGeometry(r, r, Math.abs(x1 - x0), seg)
    g.rotateZ(H)
    put(g, m, { x: (x0 + x1) / 2, y, f })
  }
  // The same pin showing on both sides.
  const pins = (f, y, half, r, m, seg = 14) => pin(f, y, -half, half, r, m, seg)
  // A post standing up.
  const post = (f, y0, y1, r, m, { x = 0, r1 = r, seg = 14, ...turn } = {}) => put(new THREE.CylinderGeometry(r1, r, y1 - y0, seg), m, { x, y: (y0 + y1) / 2, f, ...turn })
  // A bent tube through [f, y, x] points.
  const tube = (pts, r, m, { seg = 28, sides = 9, closed = false } = {}) => put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([f, y, x = 0]) => new THREE.Vector3(x, y, -f)), closed, 'centripetal'), seg, r, sides, closed), m)
  const ring = (f, y, R, r, m, { x = 0, ...turn } = {}) => put(new THREE.TorusGeometry(R, r, 8, 26), m, { x, y, f, ...turn })
  const ball = (f, y, r, m, { x = 0 } = {}) => put(new THREE.SphereGeometry(r, 16, 12), m, { x, y, f })

  // ----- parts many guns share -----
  // The dark hole in a barrel's end.
  const bore = (f, r, o = {}) => rod(f - 0.05, f + 0.03, r, 'hole', o)
  // Trigger and the guard round it: from f0 (back) to f1, hanging from y.
  const trigger = (f0, f1, y, m, drop = 3.2, inner = 'steel') => {
    tube([[f0, y], [f0 + 0.3, y - drop * 0.85], [(f0 + f1) / 2, y - drop], [f1 - 0.6, y - drop * 0.8], [f1, y]], 0.24, m)
    const c = (f0 + f1) / 2 + 0.3
    tube([[c, y + 0.2], [c - 0.1, y - drop * 0.3], [c + 0.5, y - drop * 0.68]], 0.24, inner, { seg: 10 })
  }
  // A slotted sight rail on top.
  const rail = (f0, f1, y, m, w = 2.1) => {
    box(f0, f1, y, y + 0.4, w * 0.75, m, { r: 0.08 })
    for (let f = f0 + 0.1; f + 0.55 <= f1; f += 1) box(f, f + 0.55, y + 0.35, y + 0.95, w, m, { r: 0.1 })
  }
  // Thin raised lines across a side (slide serrations, grip ribs).
  const ribs = (f0, f1, n, y0, y1, w, m, turn = {}) => {
    const step = (f1 - f0) / n
    for (let i = 0; i < n; i++) box(f0 + i * step, f0 + i * step + step * 0.55, y0, y1, w, m, { r: 0.06, ...turn })
  }
  // A magazine whose top middle is at (f, y): `long` down, `deep` front to
  // back, bending forward `bend` radians on the way.
  const magazine = (f, y, long, deep, w, bend, m, { lean = 0, rib = true, base = m } = {}) => {
    const N = 10
    const side = (a, b) => {
      const front = []
      const back = []
      let cf = f
      let cy = y
      for (let i = 0; i <= N; i++) {
        const an = lean + (bend * i) / N
        const [sx, sy] = [Math.cos(an), Math.sin(an)]
        front.push([cf + sx * a, cy + sy * a])
        back.push([cf + sx * b, cy + sy * b])
        cf += Math.sin(an) * (long / N)
        cy -= Math.cos(an) * (long / N)
      }
      return [...front, ...back.reverse()]
    }
    cut(side(deep / 2, -deep / 2), w, m, { r: 0.25 })
    if (rib) for (const [a, b] of [[deep * 0.36, deep * 0.2], [deep * 0.08, -deep * 0.08], [-deep * 0.2, -deep * 0.36]]) cut(side(a, b), w + 0.35, m, { r: 0.12 })
    const an = lean + bend
    let cf = f
    let cy = y
    for (let i = 0; i <= N; i++) {
      const q = lean + (bend * Math.min(i, N)) / N
      if (i < N) {
        cf += Math.sin(q) * (long / N)
        cy -= Math.cos(q) * (long / N)
      }
    }
    box(cf - deep / 2 - 0.2, cf + deep / 2 + 0.2, cy - 0.35, cy + 0.35, w + 0.5, base, { r: 0.15, pitch: an })
  }
  // A telescopic sight from f0 to f1 on two rings.
  const scope = (f0, f1, y, r, m, big = 1.45) => {
    const L = f1 - f0
    turned([[f0, 0], [f0, r * 1.25], [f0 + L * 0.2, r * 1.25], [f0 + L * 0.26, r], [f1 - L * 0.34, r], [f1 - L * 0.22, r * big], [f1, r * big], [f1, 0]], m, { y })
    rod(f0 - 0.04, f0 + 0.02, r * 1.05, 'glass', { y })
    rod(f1 - 0.02, f1 + 0.04, r * big * 0.86, 'glass', { y })
    ring(f0 + 0.1, y, r * 1.18, 0.14, 'rubber')
    ring(f1 - 0.1, y, r * big, 0.12, m)
    const c = f0 + L * 0.45
    box(c - 1.3, c + 1.3, y - r * 1.15, y + r * 1.15, r * 2.3, m, { r: 0.4 })
    post(c, y + r, y + r + 1.1, 0.85, m)
    pin(c, y, r, r + 1.1, 0.85, m, 18)
    for (const f of [f0 + L * 0.3, f1 - L * 0.4]) {
      ring(f, y, r + 0.12, 0.28, 'black')
      box(f - 0.55, f + 0.55, y - r - 1.5, y - r + 0.2, r * 1.5, 'black', { r: 0.12 })
    }
  }

  const finish = (len) => {
    const box3 = new THREE.Box3()
    for (const list of pieces.values()) for (const g of list) {
      g.computeBoundingBox()
      box3.union(g.boundingBox)
    }
    const k = len / (box3.max.z - box3.min.z)
    const mid = box3.getCenter(new THREE.Vector3())
    const group = new THREE.Group()
    for (const [name, list] of pieces) {
      const n = list.reduce((a, g) => a + g.attributes.position.count, 0)
      const pos = new Float32Array(n * 3)
      const nor = new Float32Array(n * 3)
      const uv = new Float32Array(n * 2)
      const col = new Float32Array(n * 3)
      const worn = LOOKS[name][2] > 0.5
      let i = 0
      for (const g of list) {
        const P = g.attributes.position
        const N = g.attributes.normal
        // Small flat faces that lean = the rounded corners of a flat part.
        const flat = g.userData.round !== true
        for (let v = 0; v < P.count; v++, i++) {
          const [px, py, pz] = [P.getX(v), P.getY(v), P.getZ(v)]
          const [nx, ny, nz] = [N.getX(v), N.getY(v), N.getZ(v)]
          pos.set([(px - mid.x) * k, (py - mid.y) * k, (pz - mid.z) * k - len * 0.3], i * 3)
          nor.set([nx, ny, nz], i * 3)
          const [ax, ay, az] = [Math.abs(nx), Math.abs(ny), Math.abs(nz)]
          if (ax >= ay && ax >= az) uv.set([pz * UV, py * UV], i * 2)
          else if (ay >= az) uv.set([pz * UV, px * UV + 0.37], i * 2)
          else uv.set([px * UV + 0.21, py * UV], i * 2)
          // Undersides are a little darker (no light reaches them).
          let s = 1 - Math.max(0, -ny) * 0.28
          if (worn && flat) s *= 1 + (EDGE - 1) * Math.min(1, Math.max(0, 0.97 - Math.max(ax, ay, az)) * 4)
          col.set([s, s, s], i * 3)
        }
        g.dispose()
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
      const mesh = new THREE.Mesh(geo, material(name))
      mesh.castShadow = false
      mesh.frustumCulled = false
      group.add(mesh)
    }
    return group
  }

  // Round pieces have no corners to rub bright.
  const round = (fn) => (...a) => {
    const had = new Set([...pieces.values()].flat())
    fn(...a)
    for (const list of pieces.values()) for (const g of list) if (!had.has(g)) g.userData.round = true
  }
  return {
    box, cut, rod: round(rod), turned: round(turned), pin: round(pin), pins: round(pins), post: round(post), tube: round(tube), ring: round(ring), ball: round(ball),
    bore: round(bore), trigger: round(trigger), rail, ribs, magazine, scope, finish,
  }
}
