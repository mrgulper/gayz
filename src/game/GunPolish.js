// The room a gun's metal mirrors (2026-12-24, Gaymi: "the gun models should
// be better"): a dark photo studio with a few bright lamps, so edges catch a
// clean line of light (the plain white room before it made every black gun
// look foggy grey). The colours and wear are the models' own (GunKit.js).
import * as THREE from 'three'

// What a gun's metal mirrors (one per renderer: call once, keep it).
// size: pixels per side of the room's picture (smaller is quicker).
export function gunStudio(renderer, size = 256) {
  const room = new THREE.Scene()
  const add = (w, h, d, x, y, z, hex, power, side = THREE.FrontSide) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(power), side }))
    m.position.set(x, y, z)
    room.add(m)
  }
  add(20, 12, 20, 0, 0, 0, 0x8d96a3, 0.42, THREE.BackSide)
  // The floor and a warm bounce off it.
  add(20, 0.1, 20, 0, -5.9, 0, 0x6b5a48, 0.4)
  // A big soft lamp overhead, a tall strip each side, a cool one behind.
  add(7, 0.1, 9, 0, 5.8, -1, 0xffffff, 7)
  add(0.1, 8, 1.6, -9.8, 0.5, -2, 0xfff1dd, 11)
  add(0.1, 8, 1.6, 9.8, 0.5, 2, 0xeaf2ff, 10)
  add(10, 1.2, 0.1, 0, 3.2, 9.8, 0xdfeaff, 9)
  add(6, 3, 0.1, 2, 2, -9.8, 0xffffff, 4)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const texture = pmrem.fromScene(room, 0.015, 0.1, 100, { size }).texture
  pmrem.dispose()
  room.traverse((o) => {
    o.geometry?.dispose()
    o.material?.dispose()
  })
  return texture
}
