// Glues the boxes of a camp decoration that never move into one shape
// (2026-12-30). The trophy room alone was 82 little boxes, each its own
// drawing job for the graphics card: about 480 jobs a frame near camp, as
// many as the zombies and the animals together. Glued, a decoration is one
// job per glow colour.
//
//   this.group = g
//   glueStill(this, g)
//
// What moves, hides or changes colour stays as it is: a decoration can only
// do that to a part it keeps hold of, so every mesh or material reachable
// from `owner` is left out. So are see-through parts, pictures and signs,
// and anything inside a group of its own (only g's direct children count).
import * as THREE from 'three'

// Ways out of the decoration into the rest of the game.
const OUTSIDE = new Set(['camp', 'bm', 's', 'game', 'scene', 'survival', 'group', 'lagoon'])
const DEEP = 4

function heldBy(owner) {
  const held = new Set()
  const seen = new Set()
  const look = (o, deep) => {
    if (!o || typeof o !== 'object' || seen.has(o)) return
    seen.add(o)
    if (o.isObject3D || o.isMaterial) {
      held.add(o)
      if (o.material) for (const m of [].concat(o.material)) held.add(m)
      return
    }
    if (deep === 0 || ArrayBuffer.isView(o) || (typeof Node !== 'undefined' && o instanceof Node)) return
    if (o instanceof Map || o instanceof Set) for (const v of o.values()) look(v, deep - 1)
    else for (const k of Object.keys(o)) if (!OUTSIDE.has(k)) look(o[k], deep - 1)
  }
  look(owner, DEEP)
  return held
}

const plain = (m) => m?.type === 'MeshLambertMaterial' && !m.transparent && m.visible && !m.map && !m.emissiveMap && !m.alphaMap && !m.vertexColors && !m.wireframe && m.side === THREE.FrontSide && m.depthWrite && m.depthTest

export function glueStill(owner, group) {
  const held = heldBy(owner)
  const lots = new Map() // what has to be the same -> its meshes
  const used = new Map() // material -> how many of the group's meshes use it
  group.traverse((o) => { for (const m of [].concat(o.material || [])) used.set(m, (used.get(m) || 0) + 1) })
  for (const o of group.children) {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.children.length || !o.visible || held.has(o)) continue
    const m = o.material
    if (Array.isArray(m) || !plain(m) || held.has(m) || !o.geometry.attributes.normal || o.name || Object.keys(o.userData).length) continue
    const key = [m.emissive.getHex(), m.emissiveIntensity, m.flatShading, m.fog, o.castShadow, o.receiveShadow, o.renderOrder, o.layers.mask].join()
    if (!lots.has(key)) lots.set(key, [])
    lots.get(key).push(o)
  }
  for (const list of lots.values()) {
    if (list.length < 2) continue
    const first = list[0]
    const mesh = new THREE.Mesh(glue(list), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: first.material.emissive, emissiveIntensity: first.material.emissiveIntensity, flatShading: first.material.flatShading, fog: first.material.fog }))
    mesh.castShadow = first.castShadow
    mesh.receiveShadow = first.receiveShadow
    mesh.renderOrder = first.renderOrder
    mesh.layers.mask = first.layers.mask
    for (const o of list) {
      group.remove(o)
      o.geometry.dispose()
      const left = used.get(o.material) - 1
      used.set(o.material, left)
      if (!left) o.material.dispose()
    }
    group.add(mesh)
  }
}

// One geometry from many meshes, each where it stood, its colour on every
// corner.
function glue(list) {
  let corners = 0, picks = 0
  for (const o of list) {
    const n = o.geometry.attributes.position.count
    corners += n
    picks += o.geometry.index ? o.geometry.index.count : n
  }
  const pos = new Float32Array(corners * 3), nrm = new Float32Array(corners * 3), col = new Float32Array(corners * 3)
  const idx = corners > 65535 ? new Uint32Array(picks) : new Uint16Array(picks)
  const v = new THREE.Vector3()
  const turn = new THREE.Matrix3()
  let c = 0, p = 0
  for (const o of list) {
    o.updateMatrix()
    turn.getNormalMatrix(o.matrix)
    const { position, normal } = o.geometry.attributes
    const flip = o.matrix.determinant() < 0
    const from = c
    for (let i = 0; i < position.count; i++, c++) {
      v.fromBufferAttribute(position, i).applyMatrix4(o.matrix).toArray(pos, c * 3)
      v.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize().toArray(nrm, c * 3)
      o.material.color.toArray(col, c * 3)
    }
    const index = o.geometry.index
    const n = index ? index.count : position.count
    // (Mirrored: the corners the other way round, or it shows inside out.)
    for (let i = 0; i < n; i++, p++) {
      const k = flip ? i - (i % 3) + (2 - (i % 3)) : i
      idx[p] = from + (index ? index.getX(k) : k)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.setIndex(new THREE.BufferAttribute(idx, 1))
  return geo
}
