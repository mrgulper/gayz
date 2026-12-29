// Our own models of the 15 weapons that used to be downloaded ones
// (2026-12-29, Gaymi: "for the gun models can you make them instead").
// GunKit.js has the tools and says how to read the numbers: centimetres,
// f = forward from the back end, y = up from the middle of the barrel,
// x = to the right. (The other six are in BuiltWeapons.js.)
import * as THREE from 'three'
import { gunKit } from './GunKit.js'

const TAU = Math.PI * 2

// Havoc: an AK-47. Steel body, oiled red wood, the bent magazine.
function rifle() {
  const k = gunKit()
  // Stock, its steel butt plate, and the tang screwed into it.
  k.cut([[0.6, -3.4], [0.6, -15.3], [2.6, -15.2], [13, -9.9], [22, -6.6], [26, -6], [26, -1], [21, -1.1]], 4, 'redwood', { r: 1.1 })
  k.box(0, 0.8, -15.4, -3.3, 3.6, 'steel', { r: 0.25 })
  k.box(22, 26.5, -1.4, -0.7, 2.2, 'blued')
  // Receiver, the ribbed cover on it.
  k.cut([[25.5, -6.2], [25.5, 0.4], [51, 0.4], [51, -4.6], [48, -6.2]], 3.4, 'blued', { r: 0.25 })
  k.box(26, 47.5, -0.6, 2.7, 3.1, 'blued', { r: 1.3 })
  k.ribs(29, 45, 6, 0.6, 2.9, 3.3, 'blued')
  k.box(37, 45.5, -0.9, 1, 3.5, 'hole', { x: 0.05, r: 0.1 })
  k.box(37.4, 45.2, -0.6, 0.8, 3.6, 'bright', { x: 0.05, r: 0.3 })
  // The charging handle and the long safety lever, on the right.
  k.pin(43.8, 0.2, 1.5, 4, 0.42, 'bright')
  k.cut([[29, -1.4], [30.5, -0.2], [41, -2.3], [41, -3.1], [30, -2.4]], 0.4, 'steel', { x: 1.85, r: 0.1 })
  k.pins(30, -1.6, 1.95, 0.55, 'steel')
  for (const [f, y] of [[27.5, -4.6], [35.5, -4.9], [48.5, -2.2], [48.5, -4]]) k.pins(f, y, 1.8, 0.32, 'steel')
  // Rear sight, handguards, gas tube.
  k.cut([[47.5, 0], [47.5, 3], [49, 4.1], [54, 3.6], [54, 0]], 2.8, 'blued')
  k.box(48.2, 53.6, 3.9, 4.4, 1.3, 'steel', { pitch: -0.08, r: 0.1 })
  k.box(48, 48.7, 4.1, 5, 1.5, 'steel', { r: 0.1 })
  k.cut([[51, -3.3], [51, 0.9], [66.5, 0.9], [66.5, -2.6], [60, -3.7]], 4.5, 'redwood', { r: 1.2 })
  k.box(54, 66, 1.3, 4.5, 3.5, 'redwood', { r: 1.45 })
  for (const f of [56.5, 60, 63.5]) k.box(f - 1, f + 1, 1.7, 2.5, 3.65, 'hole', { r: 0.3 })
  k.box(66.3, 67.6, -2.8, 4.4, 3.8, 'blued', { r: 0.6 })
  k.rod(67, 71, 1, 'blued', { y: 2.9 })
  // Barrel, gas block, front sight, slanted nose.
  k.rod(50, 87, 0.78, 'steel')
  k.cut([[69.5, -1.2], [69.5, 1.2], [70.2, 4], [73, 4], [73.4, 0.6], [73.4, -1.2]], 2, 'blued')
  k.box(78.5, 82, -1.1, 1.2, 2, 'blued', { r: 0.4 })
  k.cut([[79, 1], [79.6, 4.4], [81, 4.4], [81.6, 1]], 1.1, 'blued')
  for (const x of [-0.75, 0.75]) k.box(79.6, 81, 4.2, 5.7, 0.25, 'blued', { x, r: 0.08 })
  k.post(80.3, 4, 5.5, 0.14, 'bright')
  k.rod(83, 87.6, 1.12, 'blued', { seg: 8 })
  k.box(84, 86.8, 0.75, 1.3, 1, 'hole', { r: 0.1 })
  k.bore(87.6, 0.5)
  k.rod(66, 83, 0.26, 'bright', { y: -1.75 })
  // Magazine, its catch, the trigger, the grip.
  k.magazine(44, -4.6, 20.5, 6.6, 2.7, 0.72, 'steel', { lean: 0.12 })
  k.box(39.4, 40.4, -8.2, -5.4, 1.2, 'steel', { pitch: 0.25 })
  k.trigger(32.6, 40, -6.1, 'steel', 3.4)
  k.cut([[27.6, -5.9], [33, -5.9], [31.8, -10], [30.6, -15.8], [28.8, -16.6], [26.2, -15.9], [27.2, -10.5]], 3, 'redwood', { r: 0.9, smooth: true })
  return k.finish(0.95)
}

// Scrapper: an M1911 pistol.
function pistol() {
  const k = gunKit()
  // Slide: flat sides, a rounded top, grip lines at the back.
  k.cut([[0.6, -0.9], [0.9, 1.5], [1.4, 1.85], [21, 1.85], [21.6, 1.4], [21.6, -0.9]], 2.35, 'steel', { r: 0.45 })
  k.ribs(1.7, 5, 9, -0.6, 1.3, 2.5, 'blued', { pitch: 0.12 })
  k.box(9.4, 14, 0.4, 1.95, 1.7, 'hole', { x: 0.5, r: 0.15 })
  k.box(9.6, 13.8, 0.3, 1.8, 1.7, 'bright', { x: 0.45, r: 0.5 })
  k.rod(20.8, 21.9, 0.86, 'bright', { y: 0.45 })
  k.rod(15, 22.2, 0.62, 'bright', { y: 0.45 })
  k.bore(22.2, 0.42, { y: 0.45 })
  k.rod(20.9, 21.8, 0.5, 'blued', { y: -0.95 })
  // Sights.
  k.box(1.5, 2.7, 1.8, 2.35, 1.5, 'black', { r: 0.1 })
  for (const x of [-0.5, 0.5]) k.box(1.5, 2.5, 2.25, 2.7, 0.45, 'black', { x, r: 0.06 })
  k.cut([[19, 1.8], [20.2, 2.6], [20.6, 2.6], [20.6, 1.8]], 0.36, 'black', { r: 0.06 })
  // Frame, dust cover, tail.
  k.cut([[-0.6, -1], [-0.9, -0.5], [0.4, -0.5], [19.6, -0.8], [19.8, -2.3], [12, -2.6], [11.6, -3], [5.9, -3], [3.4, -12.7], [-2, -12.7], [0.7, -4], [0.6, -2.2], [-1.5, -1.6]], 1.95, 'steel', { r: 0.3 })
  // Hammer, thumb safety, slide stop, magazine button.
  k.cut([[-0.4, -0.4], [-1.3, 0.5], [-1.7, 1.4], [-1, 1.7], [-0.2, 0.9], [0.8, 0]], 0.7, 'blued', { r: 0.12 })
  k.pin(-0.95, 1.1, -0.42, 0.42, 0.3, 'hole')
  k.box(0.6, 3, -1.4, -0.8, 0.4, 'blued', { x: -1.2, r: 0.1 })
  k.box(7, 10.8, -1.5, -0.9, 0.35, 'blued', { x: -1.15, r: 0.1 })
  k.pins(10.4, -1.3, 1.2, 0.3, 'bright')
  k.pin(6.3, -4.1, -1.2, -0.9, 0.4, 'bright')
  // Walnut grips with a diamond round each screw.
  for (const x of [-1.15, 1.15]) {
    k.cut([[1.4, -3.4], [5.5, -3.4], [3.2, -12.1], [-1.3, -12.1], [0.9, -5]], 0.75, 'walnut', { x, r: 0.3 })
    for (const [f, y] of [[4, -4.6], [1.5, -11]]) k.pin(f, y, x * 1.3, x * 1.36, 0.36, 'bright', 6)
    k.ribs(0.9, 4, 7, -9.7, -6, 0.1, 'hole', { x: x * 1.31, pitch: -0.26 })
  }
  k.box(-2.1, 3.4, -13.4, -12.6, 1.8, 'blued', { r: 0.2 })
  k.trigger(5.4, 11.4, -2.8, 'steel', 2.7, 'bright')
  return k.finish(0.3)
}

// Outlaw: a big nickel six-shooter.
function revolver() {
  const k = gunKit()
  // Barrel with a full lug under it and a rib with slots on top.
  k.rod(12, 30, 0.98, 'bright')
  k.cut([[12, -2.6], [12, -0.2], [30, -0.2], [30, -1.4], [28.4, -2.6]], 1.5, 'bright', { r: 0.45 })
  k.box(12, 30, 0.6, 1.75, 0.95, 'bright', { r: 0.12 })
  for (let f = 14; f < 28; f += 3) k.box(f, f + 1.7, 0.85, 1.4, 1.1, 'hole', { r: 0.2 })
  k.cut([[26.6, 1.7], [28.6, 2.9], [29.4, 2.9], [29.4, 1.7]], 0.4, 'black', { r: 0.06 })
  k.box(27.7, 29.2, 2.3, 2.85, 0.45, 'red', { r: 0.05 })
  k.ring(29.95, 0, 0.75, 0.22, 'bright')
  k.bore(30, 0.58)
  k.rod(13, 21, 0.36, 'steel', { y: -1.65 })
  // Frame round the drum.
  k.cut([[1.5, -4.2], [1, -1], [2.4, 1.7], [12.6, 1.7], [13, -3], [11, -4.4]], 2.1, 'bright', { r: 0.35, holes: [[[4.6, -3.2], [11.4, -3.2], [11.4, 1], [4.6, 1]]] })
  k.box(1.4, 3.4, 1.5, 2.3, 1.4, 'black', { r: 0.12 })
  // The drum: six flutes, six brass cartridges.
  k.rod(4.9, 11.1, 2.15, 'steel', { y: -1.05, seg: 30 })
  k.rod(10.6, 11.25, 1.9, 'bright', { y: -1.05, r1: 1.7, seg: 30 })
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU
    k.rod(6.4, 11.2, 0.5, 'hole', { x: Math.sin(a) * 2.02, y: -1.05 + Math.cos(a) * 2.02 })
    const b = a + TAU / 12
    k.rod(4.6, 4.95, 0.55, 'brass', { x: Math.sin(b) * 1.35, y: -1.05 + Math.cos(b) * 1.35 })
    k.pin(5.7, -1.05, 0, 0.01, 0.01, 'hole')
  }
  // Hammer, latch, side screws.
  k.cut([[1.6, 0.4], [-0.2, 1.8], [-1.2, 2.9], [-0.4, 3.2], [1, 2.3], [2.6, 1.6]], 0.8, 'steel', { r: 0.12 })
  k.box(1.6, 3.8, -1.4, -0.5, 0.4, 'steel', { x: -1.2, r: 0.12 })
  for (const [f, y] of [[2.2, -3], [10.4, -3.8], [4, -3.7]]) k.pin(f, y, 1, 1.16, 0.3, 'steel')
  k.trigger(3.6, 10.6, -4, 'bright', 3, 'steel')
  // Walnut grip, a gold medal on each side.
  k.cut([[1.2, -0.7], [3.8, -4], [3.6, -5.4], [2.2, -8], [1.2, -12], [0.4, -14], [-2.6, -14.2], [-4.4, -13], [-3, -9.5], [-1, -5], [-0.6, -2]], 2.9, 'walnut', { r: 1.1, smooth: true })
  for (const s of [-1, 1]) k.pin(0.6, -4.8, s * 1.3, s * 1.5, 0.55, 'brass', 20)
  return k.finish(0.36)
}

// Buzzsaw: an M134 minigun.
function minigun() {
  const k = gunKit()
  // Six barrels in three clamps.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU
    const o = { x: Math.sin(a) * 2.9, y: Math.cos(a) * 2.9 }
    k.rod(33, 82, 0.95, 'blued', { ...o, seg: 14 })
    k.rod(80, 82.4, 1.12, 'steel', { ...o, seg: 14 })
    k.bore(82.4, 0.62, o)
  }
  k.rod(33, 78, 1.1, 'steel')
  for (const [f, r] of [[36, 4.7], [56, 4.4], [75, 4.4]]) {
    k.rod(f, f + 1.8, r, 'steel', { seg: 30 })
    k.ring(f + 0.9, 0, r, 0.22, 'black')
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * TAU
      k.rod(f - 0.2, f + 2, 0.4, 'bright', { x: Math.sin(a) * 3.7, y: Math.cos(a) * 3.7, seg: 6 })
    }
  }
  // The round housing, its bands and cooling slots.
  k.turned([[12, 0], [12, 4.6], [13, 5.2], [20, 5.2], [21, 5.8], [29, 5.8], [30, 5.2], [35, 4.9], [36, 0]], 'black', { seg: 32 })
  for (const f of [14, 16, 18]) k.ring(f, 0, 5.2, 0.2, 'steel')
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU
    k.box(22.5, 27.5, -0.45, 0.45, 0.5, 'hole', { x: Math.cos(a) * 5.75, r: 0.2, roll: 0 })
    k.rod(21.4, 21.9, 0.4, 'bright', { x: Math.sin(a) * 5.3, y: Math.cos(a) * 5.3, seg: 6 })
  }
  // Motor on the left, the feeder on the right with its belt.
  k.rod(13, 26, 2.5, 'steel', { x: -5, y: 5, seg: 24 })
  k.rod(12.2, 13.2, 2.1, 'yellow', { x: -5, y: 5, seg: 24 })
  k.ring(25.5, 5, 2.45, 0.25, 'black', { x: -5 })
  k.box(20, 30, -4.5, 3.2, 4.5, 'black', { x: 6.2, r: 0.7 })
  for (let i = 0; i < 9; i++) {
    const t = i / 8
    const x = 8 + Math.sin(t * 1.5) * 4.6
    const y = 1 - t * 10.5
    k.rod(21, 27.4, 0.62, 'brass', { x, y, seg: 12 })
    k.rod(27.4, 29.6, 0.5, 'copper', { x, y, r1: 0.12, seg: 12 })
    k.box(22, 23.6, y - 0.7, y + 0.7, 1.5, 'black', { x, r: 0.2 })
  }
  // Back plate, two handles, the carrying handle.
  k.box(8, 13, -5, 5, 7, 'black', { r: 0.8 })
  k.box(7.4, 8.2, -3.4, 3.4, 5, 'yellow', { r: 0.2 })
  for (const x of [-4.4, 4.4]) {
    k.tube([[9, 4, x], [3, 4.2, x], [1.4, 2.6, x], [1.4, -3, x], [3, -4.4, x], [9, -4.2, x]], 0.7, 'steel')
    k.post(1.4, -2.8, 2.6, 1.15, 'rubber', { x })
  }
  k.tube([[14, 5, 0], [15, 9.2, 0], [18, 10.4, 0], [28, 10.4, 0], [31, 9.2, 0], [32, 5, 0]], 0.75, 'steel')
  k.rod(18, 28, 1.2, 'rubber', { y: 10.4 })
  return k.finish(0.8)
}

// Boomstick: a pump shotgun with spare shells on its side.
function shotgun() {
  const k = gunKit()
  k.cut([[1, -3], [1, -14.8], [4, -14.6], [18, -8.8], [24, -9.6], [27.4, -8.6], [30, -4.6], [35, -3.6], [35, 0.2], [30, -0.4]], 4, 'walnut', { r: 1.2 })
  k.box(0, 1.6, -15, -2.8, 3.9, 'rubber', { r: 0.4 })
  // Receiver.
  k.cut([[34, -4.6], [33.4, 0], [35.5, 2.2], [55, 2.2], [56, 1.6], [56, -4.2], [54, -4.8]], 3.6, 'blued', { r: 0.7 })
  k.box(43, 51.5, -0.7, 1.5, 3.7, 'hole', { x: 0.06, r: 0.3 })
  k.box(43.5, 51, -0.4, 1.3, 3.75, 'bright', { x: 0.05, r: 0.6 })
  for (const [f, y] of [[37.5, -3.4], [42, -3.6]]) k.pins(f, y, 1.9, 0.4, 'steel')
  k.pins(36.4, 0.9, 1.0, 0.4, 'red')
  // Shell holder: four red shells.
  k.box(37, 48.2, -3.6, -1.2, 0.8, 'plastic', { x: -2.1, r: 0.15 })
  for (let i = 0; i < 4; i++) {
    const f = 38.4 + i * 2.8
    k.post(f, -4, 1.8, 1.02, 'red', { x: -3, seg: 16 })
    k.post(f, -5, -3.9, 1.08, 'brass', { x: -3, seg: 16 })
  }
  // Barrel over the tube, the rib with its bead, the band.
  k.rod(55, 100, 1.12, 'blued', { y: 0.7 })
  k.bore(100, 0.9, { y: 0.7 })
  k.box(56, 99, 1.9, 2.2, 0.8, 'blued', { r: 0.08 })
  for (let f = 58; f < 98; f += 4) k.box(f, f + 0.7, 1.4, 2, 0.6, 'blued', { r: 0.05 })
  k.ball(98.4, 2.5, 0.42, 'brass')
  k.rod(55, 93, 1.2, 'steel', { y: -2.3 })
  k.turned([[92, 0], [92, 1.4], [95, 1.35], [95.6, 0.8], [95.6, 0]], 'blued', { y: -2.3 })
  k.box(89, 91, -3.8, 1.8, 1.4, 'blued', { r: 0.4 })
  // The pump, ribbed all round.
  k.box(63, 83, -4.5, -0.6, 4.4, 'walnut', { r: 1.7 })
  for (let i = 0; i < 9; i++) k.box(65 + i * 1.9, 65.9 + i * 1.9, -4.75, -0.8, 4.65, 'walnut', { r: 0.4 })
  k.box(56, 64, -1.9, -1.4, 3, 'steel', { r: 0.1 })
  k.trigger(35.4, 43.5, -4.5, 'blued', 3.4)
  return k.finish(0.95)
}

// Farsight: a heavy sniper rifle in a green stock.
function awp() {
  const k = gunKit()
  // Thumbhole stock, cheek rest, thick rubber pad.
  k.cut([[1.5, -2.4], [1.5, -13.6], [5, -13.8], [16, -10.5], [24, -9.4], [25.6, -14.6], [27.4, -16.4], [31, -16], [32.4, -13], [33.4, -7.4], [47, -6.6], [72, -5], [73, -4], [73, -0.8], [34, -0.8], [29, -1.9], [20, -1.9]], 4.4, 'olive', { r: 0.9, holes: [[[17.5, -4.4], [26, -4.4], [27, -6.4], [25.4, -7.8], [18.5, -8]]] })
  k.box(0, 1.8, -13.8, -2.2, 4.1, 'rubber', { r: 0.5 })
  k.box(6, 20, -2.4, 0.4, 3.2, 'olive', { r: 1.2 })
  for (const f of [8.5, 17.5]) k.pins(f, -3.6, 2.35, 0.6, 'black', 6)
  k.ribs(28.4, 32.2, 5, -14.6, -8.6, 4.55, 'plastic')
  for (const f of [52, 57, 62, 67]) k.box(f, f + 3, -3.6, -2.4, 4.5, 'hole', { r: 0.4 })
  // Action, bolt, magazine.
  k.rod(33, 56, 1.75, 'blued', { y: 0.3 })
  k.box(33, 55, -1.4, 0.4, 3.3, 'blued', { r: 0.3 })
  k.box(41, 49, -0.4, 1.9, 2.2, 'hole', { x: 0.9, r: 0.3 })
  k.rod(29.5, 49, 0.95, 'bright', { y: 0.3 })
  k.rod(28.6, 30.6, 1.2, 'blued', { y: 0.3 })
  k.tube([[37, 0.3, 1.2], [36.6, -0.6, 3.4], [36.2, -2.2, 4.9]], 0.42, 'bright', { seg: 12 })
  k.ball(36.1, -2.7, 1.05, 'black', { x: 5.2 })
  k.magazine(47, -5.4, 6.4, 8, 2.6, 0, 'black', { rib: false })
  k.trigger(34.6, 42, -6.8, 'black', 3, 'bright')
  // Long fluted barrel and its brake.
  k.rod(55, 111, 1.35, 'blued', { y: 0.3, r1: 1.05 })
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU
    k.rod(66, 102, 0.26, 'hole', { x: Math.sin(a) * 1.12, y: 0.3 + Math.cos(a) * 1.12, seg: 6 })
  }
  k.box(110, 118.5, -1.2, 1.8, 3.4, 'black', { r: 0.6 })
  for (const f of [111.5, 113.8, 116.1]) k.box(f, f + 1.2, -0.7, 1.3, 3.6, 'hole', { r: 0.2 })
  k.bore(118.5, 0.7, { y: 0.3 })
  // Scope on a rail.
  k.rail(35, 57, 1.8, 'black')
  k.scope(30, 63, 5.6, 1.55, 'black', 1.75)
  // Bipod, folded forward.
  k.box(71, 74.5, -3.4, -1.2, 5, 'black', { r: 0.4 })
  for (const x of [-2, 2]) {
    k.rod(73, 94, 0.55, 'black', { x, y: -3 })
    k.rod(90, 97, 0.4, 'steel', { x, y: -3 })
    k.ball(97.4, -3, 0.9, 'rubber', { x })
  }
  return k.finish(1.2)
}

// Dragonbreath: a flamethrower. Red tank, copper pipes, a pilot flame.
function flamethrower() {
  const k = gunKit()
  // The fuel tank behind the grip, a warning band, a gauge.
  k.turned([[0, 0], [0.6, 2.8], [2.6, 4.5], [22, 4.5], [24, 2.8], [24.6, 0]], 'red', { y: -1.6, seg: 30 })
  for (const f of [4.4, 19]) k.rod(f, f + 1.2, 4.68, 'steel', { y: -1.6, seg: 30 })
  k.rod(8.6, 15.2, 4.6, 'yellow', { y: -1.6, seg: 30 })
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU
    k.box(9, 14.8, -0.55, 0.55, 0.12, 'black', { x: Math.cos(a) * 4.6, r: 0.02, pitch: 0.5 })
    if (i === 0) k.pin(21.6, 1.8, 0, 0.1, 0.1, 'steel')
  }
  k.post(12, 2.6, 3.2, 1.1, 'brass')
  // Body.
  k.cut([[24, -4], [24, 2.4], [27, 3.4], [47, 3.4], [50, 2], [50, -3.4], [46, -4.4]], 4.2, 'black', { r: 0.7 })
  k.pin(31, 0.6, -2.4, -2.05, 1.5, 'brass', 22)
  k.pin(31, 0.6, -2.46, -2.38, 1.2, 'white', 22)
  k.box(30.8, 31.2, 0.5, 1.6, 0.06, 'red', { x: -2.5, r: 0.02, pitch: 0.5 })
  for (let i = 0; i < 4; i++) k.box(37 + i * 2.4, 38.3 + i * 2.4, -1.6, 1.8, 4.35, 'hole', { r: 0.3 })
  for (const [f, y] of [[26, -2.8], [48, -2.4], [48, 1.4], [26, 1.6]]) k.pins(f, y, 2.25, 0.45, 'bright', 6)
  // The long nozzle in a heat shield full of holes.
  k.rod(49, 84, 1.25, 'steel')
  k.rod(52, 76, 2.3, 'blued', { seg: 24 })
  for (let f = 54; f < 75; f += 3.4) for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + (f % 2)
    k.ball(f, Math.cos(a) * 1.95, 0.62, 'hole', { x: Math.sin(a) * 1.95 })
  }
  for (const f of [51.4, 75.6]) k.rod(f, f + 1.1, 2.6, 'steel', { seg: 24 })
  k.turned([[83, 1.2], [84, 2], [89.4, 2.9], [90, 2.9], [90, 2.4], [85, 1.4], [83, 0]], 'copper')
  k.bore(85.4, 1.35)
  // Pilot light under the nozzle.
  k.tube([[48, -3.4, 0], [56, -4.4, 0], [78, -4.2, 0], [85, -3.8, 0]], 0.42, 'copper')
  k.rod(84, 88.4, 0.75, 'steel', { y: -3.8 })
  k.turned([[88.3, 0], [88.4, 0.5], [89.2, 0.6], [91, 0]], 'fire', { y: -3.8, seg: 12 })
  // Fuel hoses from the tank.
  k.tube([[21, 2.6, 1.5], [26, 6, 2], [36, 6.4, 2], [47, 4.6, 1.4], [52, 2.4, 0.8]], 0.62, 'rubber', { seg: 40 })
  k.tube([[21, -4, -2.6], [28, -6, -2.9], [40, -5.6, -2.7], [49, -2.4, -1.2]], 0.5, 'copper', { seg: 40 })
  // Grips.
  k.trigger(32.4, 39.5, -4.2, 'steel', 3.2, 'red')
  k.cut([[27, -4], [32.4, -4], [31, -9.4], [30, -14.4], [25.4, -14.4], [26, -9]], 3, 'plastic', { r: 0.8 })
  k.cut([[55.6, -4.6], [60.4, -4.6], [59.8, -9], [60.2, -13.4], [55.8, -13.4], [56.2, -9]], 3, 'plastic', { r: 0.9 })
  k.ribs(56, 60, 4, -12.6, -6, 3.15, 'rubber')
  return k.finish(0.9)
}

// Skybreaker: an RPG-7 with its rocket in.
function rocket() {
  const k = gunKit()
  // Tube, the wide cone at the back, the wooden heat guard.
  k.turned([[0, 4.6], [0.6, 4.8], [7, 3], [14, 2.1], [80, 2.1], [80, 1.7], [14, 1.7], [0, 4.2]], 'steel', { seg: 28 })
  k.turned([[0.2, 0], [0.3, 4], [7, 1.8]], 'hole', { seg: 24 })
  k.turned([[22, 2.1], [22.4, 3.1], [24, 3.4], [50, 3.4], [51.6, 3.1], [52, 2.1]], 'redwood', { seg: 28 })
  for (const f of [26, 47]) k.ring(f, 0, 3.4, 0.3, 'steel')
  for (const f of [16, 56, 78]) k.ring(f, 0, 2.1, 0.32, 'blued')
  // The rocket: motor, round green head, its point.
  k.rod(79, 85, 1.8, 'tan')
  k.turned([[84.6, 1.8], [87, 2.2], [92, 4], [94, 4.3], [97, 4.2], [107, 1.7], [109, 1.3], [109.4, 0]], 'green', { seg: 30 })
  k.ring(94.4, 0, 4.28, 0.18, 'yellow')
  k.turned([[109, 1.2], [110, 1.1], [111.6, 0.9], [112, 0.4], [113.4, 0.3], [113.5, 0]], 'bright', { seg: 18 })
  // Sights: iron ones and the optic on the left.
  k.cut([[58, 1.8], [58.4, 6.4], [59.4, 6.4], [60, 1.8]], 1, 'blued', { r: 0.12 })
  k.cut([[74, 1.8], [74.6, 6.4], [75.4, 6.4], [76, 1.8]], 0.8, 'blued', { r: 0.12 })
  k.box(54, 63, 1.4, 3, 1, 'steel', { x: -2.6, r: 0.2 })
  k.box(54, 63, 3, 8, 2.6, 'black', { x: -3.4, r: 0.7 })
  k.rod(48, 55, 1.1, 'black', { x: -3.4, y: 6.2, r1: 1.2 })
  k.rod(46.6, 48.4, 1.5, 'rubber', { x: -3.4, y: 6.2 })
  k.rod(62.8, 63.15, 1, 'glass', { x: -3.4, y: 6.2 })
  // Trigger housing, hammer, both grips.
  k.box(55, 67, -4.6, -1.6, 2.4, 'blued', { r: 0.4 })
  k.cut([[54, -1.8], [52.6, -3.4], [53.6, -4.4], [55.6, -3.2]], 0.9, 'bright', { r: 0.12 })
  k.trigger(58.6, 65.4, -4.4, 'steel', 3)
  k.cut([[54.4, -4.2], [59, -4.2], [58, -9], [57.4, -14], [53, -14], [53.6, -9]], 2.8, 'redwood', { r: 0.8 })
  k.box(38, 43, -4.8, -2.4, 2.4, 'steel', { r: 0.3 })
  k.cut([[38.4, -4.4], [42.8, -4.4], [42.6, -9], [43, -13.6], [38.4, -13.6], [38.8, -9]], 2.8, 'redwood', { r: 0.9 })
  // Its strap.
  k.tube([[19, -2.2, 0], [26, -6.6, 0], [34, -7.4, 0], [52, -6.4, 1.4], [70, -5.4, 1], [77, -2.2, 0]], 0.36, 'leather', { seg: 40 })
  return k.finish(1.1)
}

// Quill: a hunting crossbow, loaded.
function crossbow() {
  const k = gunKit()
  k.cut([[1.4, -1.4], [1.4, -13], [4, -13.2], [12, -9], [21, -7.6], [22.4, -13], [24, -15], [28, -14.8], [29, -12], [29.8, -6], [36, -5], [66, -4.4], [68, -3], [68, -0.6], [30, -0.6], [24, -1]], 3.6, 'plastic', { r: 0.8, holes: [[[7, -3.6], [18, -3.6], [18, -5.8], [12, -6.6], [7, -9]]] })
  k.box(0, 1.6, -13.4, -1.2, 3.7, 'rubber', { r: 0.4 })
  k.box(5, 18, -1.8, 0.3, 2.8, 'leather', { r: 0.9 })
  // The track the bolt slides on, the trigger box.
  k.box(28, 72, -0.8, 0.5, 2.5, 'steel', { r: 0.2 })
  for (const x of [-0.75, 0.75]) k.box(36, 72, 0.3, 0.95, 0.5, 'bright', { x, r: 0.08 })
  k.box(28, 38, -0.6, 2.6, 3.1, 'black', { r: 0.6 })
  for (const f of [30, 35.6]) k.pins(f, 1, 1.65, 0.35, 'bright', 6)
  k.trigger(29.6, 36.6, -5.2, 'black', 3, 'bright')
  // The block the bow sits in, and the foot loop.
  k.box(67, 74, -3.4, 0.6, 5.4, 'black', { r: 0.6 })
  k.tube([[73, -1.4, 2.2], [80, -1.4, 2.6], [83, -1.4, 0], [80, -1.4, -2.6], [73, -1.4, -2.2]], 0.42, 'steel')
  // Limbs swept back, a wheel on each tip, the strings pulled to the latch.
  for (const s of [-1, 1]) {
    for (const y of [-0.5, -2]) {
      k.tube([[71, y, s * 2.4], [72.4, y, s * 9], [70.6, y, s * 16], [65.4, y, s * 21]], 0.62, 'olive', { seg: 24 })
      k.tube([[70.6, y, s * 2.4], [71.6, y, s * 6]], 0.95, 'black', { seg: 8 })
    }
    k.post(65, -2.5, 0.2, 1.9, 'bright', { x: s * 21, seg: 22 })
    k.post(65, -2.6, 0.3, 0.55, 'black', { x: s * 21 })
    k.tube([[65.4, -0.5, s * 22.6], [52, 0.2, s * 12], [38.4, 0.75, s * 0.4]], 0.17, 'white', { seg: 10, sides: 6 })
    k.tube([[63.4, -1.8, s * 21], [64, -1.8, 0], [63.4, -1.8, -s * 21]], 0.13, 'white', { seg: 8, sides: 6 })
  }
  // The bolt, three feathers, a steel point.
  k.rod(38.6, 77, 0.38, 'black', { y: 1.15 })
  k.turned([[77, 0.4], [78, 0.62], [81.4, 0]], 'bright', { y: 1.15, seg: 10 })
  for (const [x, y, roll] of [[0, 1.9, 0], [0.55, 0.95, 2.1], [-0.55, 0.95, -2.1]]) k.cut([[39.6, 0], [40, 1], [43, 1], [45.6, 0]], 0.12, x ? 'white' : 'orange', { x, y: y - 0.3, r: 0.02, roll })
  // Scope.
  k.rail(29, 38, 2.5, 'black')
  k.scope(22, 44, 6.2, 1.35, 'black', 1.45)
  // Spare bolts under the track.
  k.box(52, 60, -6.4, -4.2, 4.6, 'black', { r: 0.4 })
  for (const x of [-1.5, 0, 1.5]) {
    k.rod(40, 70, 0.3, 'olive', { x, y: -6 })
    k.turned([[70, 0.32], [71, 0.5], [73.4, 0]], 'bright', { x, y: -6, seg: 10 })
    k.box(40.5, 45, -6.9, -5.1, 0.12, 'orange', { x, r: 0.02 })
  }
  return k.finish(0.8)
}

// Thumper: a six-shot grenade launcher with a big drum.
function launcher() {
  const k = gunKit()
  // Stock on a tube.
  k.rod(6, 27, 1.3, 'steel', { y: -1.4 })
  k.cut([[1, 0.8], [1, -11.6], [4, -11.8], [6.4, -8], [15, -4.4], [15, 0.8]], 3.4, 'plastic', { r: 0.8, holes: [[[5, -3.4], [11.6, -3.4], [6.4, -6.2]]] })
  k.box(0, 1.4, -12, 1, 3.6, 'rubber', { r: 0.4 })
  // Frame over and under the drum.
  k.box(24.6, 29, -6.6, 5.4, 4.4, 'black', { r: 0.7 })
  k.box(27, 50, 4.6, 6.6, 3, 'black', { r: 0.5 })
  k.box(27, 50, -8.2, -6.6, 2.8, 'black', { r: 0.4 })
  k.box(47.6, 51, -8, 6.4, 4.8, 'black', { r: 0.7 })
  // The drum, its six chambers with gold-nosed grenades.
  k.rod(29.4, 47.2, 6, 'green', { y: -1, seg: 36 })
  for (const f of [30, 38, 46]) k.ring(f, -1, 6, 0.22, 'black')
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU
    const o = { x: Math.sin(a) * 3.8, y: -1 + Math.cos(a) * 3.8 }
    k.rod(28.9, 29.5, 1.8, 'brass', o)
    k.rod(28.8, 29, 0.6, 'steel', o)
    const b = a + TAU / 12
    k.rod(31, 45.6, 1.05, 'black', { x: Math.sin(b) * 5.75, y: -1 + Math.cos(b) * 5.75, seg: 14 })
    if (i) k.turned([[47, 1.7], [48.6, 1.3], [49.2, 0]], 'brass', { ...o, seg: 16 })
  }
  // Fat barrel.
  k.rod(50, 74, 2.5, 'black', { y: 2.4, seg: 26 })
  for (const f of [52, 72.4]) k.rod(f, f + 1.6, 2.85, 'steel', { y: 2.4, seg: 26 })
  k.bore(74.05, 2, { y: 2.4 })
  // Rails, the round sight, the front grip.
  k.rail(28, 50, 6.5, 'black')
  k.box(33, 41, 7.2, 8.6, 2.6, 'black', { r: 0.3 })
  k.rod(33, 41.4, 2, 'black', { y: 10.2, seg: 24 })
  k.rod(32.94, 33, 1.6, 'glass', { y: 10.2 })
  k.rod(41.4, 41.46, 1.7, 'glass', { y: 10.2 })
  k.pin(37, 10.2, 2, 3, 0.9, 'steel')
  k.box(53, 70, -1.6, 0.2, 2.6, 'black', { r: 0.4 })
  k.cut([[58, -1.2], [63.2, -1.2], [62.4, -6], [63, -11.4], [58.2, -11.4], [58.8, -6]], 3.2, 'plastic', { r: 1 })
  k.ribs(58.8, 62.6, 4, -10.6, -3, 3.35, 'rubber')
  k.trigger(27.4, 34.4, -8, 'steel', 3.1, 'bright')
  k.cut([[21.6, -5.4], [27.6, -5.4], [27.4, -9], [25.4, -17], [20.6, -17], [21.4, -10]], 3.2, 'plastic', { r: 0.9 })
  return k.finish(0.75)
}

// Whisper: an MP5-SD, the quiet one.
function suppressedsmg() {
  const k = gunKit()
  // Stock.
  k.cut([[1.2, 1.4], [1.2, -10.6], [3.4, -10.8], [7, -6.4], [19, -3.4], [20, -3], [20, 1.8]], 3.3, 'plastic', { r: 0.8 })
  k.box(0, 1.5, -11, 1.8, 3.5, 'rubber', { r: 0.4 })
  // Pressed-steel receiver: a rounded top half and flat sides with ribs.
  k.box(19, 48, -1.6, 2.4, 3.2, 'black', { r: 1.4 })
  k.cut([[19.4, -3.6], [19.4, 0.4], [48, 0.4], [48, -2.6], [38, -3.2]], 2.7, 'black', { r: 0.3 })
  k.box(22, 45, 0.5, 1, 3.4, 'black', { r: 0.2 })
  k.box(33, 39, -0.7, 0.8, 3.3, 'hole', { x: 0.06, r: 0.2 })
  k.box(33.3, 38.6, -0.5, 0.6, 3.36, 'bright', { x: 0.05, r: 0.3 })
  // Cocking tube and its handle.
  k.rod(47, 60, 1.05, 'black', { y: 3 })
  k.tube([[54, 3.2, -0.8], [54.2, 3.8, -2.6], [54.8, 4, -3.8]], 0.42, 'steel', { seg: 10 })
  k.rod(58.6, 60.4, 1.2, 'steel', { y: 3 })
  // The long fat silencer in its ribbed grip.
  k.rod(47.4, 59, 2.35, 'plastic', { seg: 26 })
  for (let f = 48.4; f < 58.4; f += 1.5) k.rod(f, f + 0.75, 2.55, 'plastic', { seg: 26 })
  k.rod(58.8, 78.6, 2.05, 'blued', { seg: 28 })
  k.turned([[78.4, 2.05], [79.4, 1.8], [79.6, 1.2], [79.6, 0]], 'blued', { seg: 28 })
  k.rod(59, 60.2, 2.25, 'steel', { seg: 28 })
  k.bore(79.62, 0.5)
  // Sights: a ring with a post, the turning drum.
  k.box(57.4, 59.4, 3.6, 4.6, 1.2, 'black', { r: 0.2 })
  k.ring(58.4, 5.5, 1.15, 0.24, 'black')
  k.post(58.4, 4.4, 5.6, 0.14, 'bright')
  k.box(22, 26.6, 2.1, 3.4, 1.8, 'black', { r: 0.2 })
  k.pins(24.3, 4.2, 0.95, 1, 'steel', 18)
  k.post(24.3, 3.6, 5.2, 0.8, 'black')
  // Lower: grip, selector, trigger, magazine.
  k.cut([[20.6, -3], [20.6, -4.8], [24, -5.2], [23, -9.6], [21.4, -14.8], [22.8, -15.6], [26.4, -14.8], [28, -9], [29.2, -5.4], [37.4, -5], [37.4, -3]], 2.9, 'plastic', { r: 0.7 })
  k.pins(25, -4, 1.6, 0.6, 'steel')
  k.box(25, 28, -4.2, -3.7, 0.3, 'bright', { x: -1.6, r: 0.1, pitch: 0.4 })
  k.box(23.2, 24, -4.9, -4.4, 0.1, 'red', { x: -1.5, r: 0.02 })
  k.trigger(28.4, 35.6, -4.9, 'plastic', 3, 'bright')
  k.box(37.2, 43.6, -5, -2, 2.8, 'black', { r: 0.3 })
  k.magazine(40.4, -4, 17.5, 4.4, 2, 0.42, 'blued', { lean: 0.04 })
  return k.finish(0.7)
}

// Void Ripper: a rail gun from nowhere. Violet light runs between the rails.
function voidripper() {
  const k = gunKit()
  // Back: an angular shell with a glowing cell in it.
  k.cut([[0, 1.8], [0, -9], [3.4, -10], [9, -5.6], [20, -4.8], [20, 3], [8, 3.6]], 3.8, 'violetSteel', { r: 0.6, holes: [[[4.4, -1.4], [15, -1], [15, -3], [8, -3.2], [4.4, -5.6]]] })
  k.box(-0.8, 0.8, -9.4, 2, 3.9, 'rubber', { r: 0.4 })
  k.cut([[18, -5.4], [17, 0], [20, 4.4], [44, 4.8], [50, 2.6], [52, -1], [50, -5], [40, -6.2]], 5, 'violetSteel', { r: 1 })
  k.cut([[20, 2.6], [22, 5.6], [40, 6], [44, 4]], 2.6, 'black', { r: 0.6 })
  k.box(23, 41, -1.6, 1.2, 5.3, 'black', { r: 0.6 })
  for (let i = 0; i < 6; i++) k.box(24 + i * 2.9, 25.6 + i * 2.9, -1.1, 0.7, 5.45, 'violet', { r: 0.3, pitch: 0 })
  for (const [f, y] of [[20.6, -3.8], [45.6, -4], [47, 1.6], [21.6, 2.6]]) k.pins(f, y, 2.6, 0.5, 'bright', 6)
  // The two rails, held apart by claws, the light between them.
  for (const s of [-1, 1]) {
    k.cut([[46, s * 1.5], [46, s * 4], [52, s * 4.2], [88, s * 3.1], [95, s * 1.7], [95, s * 1.1]], 2.6, 'violetSteel', { r: 0.5 })
    k.box(52, 90, s * 1.35 - 0.2, s * 1.35 + 0.2, 1.7, 'copper', { r: 0.1 })
    for (let f = 56; f < 84; f += 5) k.box(f, f + 2, s * 3 - 0.8, s * 3 + 0.8, 3, 'black', { r: 0.25, pitch: s * -0.03 })
  }
  k.rod(50, 91, 0.55, 'violet', { r1: 0.25 })
  for (const f of [55, 67, 79]) {
    k.ring(f, 0, 1.15, 0.26, 'violet')
    for (const x of [-1.75, 1.75]) k.box(f - 1, f + 1, -3.2, 3.2, 0.7, 'black', { x, r: 0.25 })
  }
  k.ball(49.6, 0, 1.5, 'violet')
  // Cable, sight, grips.
  for (const x of [-2.3, 2.3]) k.tube([[22, 4, x], [32, 6.4, x * 1.1], [46, 5.6, x * 0.9], [58, 3.8, x * 0.6]], 0.42, 'rubber', { seg: 30 })
  k.box(27, 38, 5.6, 7, 1.6, 'black', { r: 0.3 })
  k.box(28, 29, 6.8, 9.4, 2.6, 'black', { r: 0.25 })
  k.box(27.9, 28.1, 7.3, 9, 1.9, 'violet', { r: 0.05 })
  k.trigger(27.6, 35, -5.6, 'steel', 3.2, 'violet')
  k.cut([[21.4, -4.6], [27.6, -5], [27, -9], [25.4, -15.4], [20.4, -15], [21, -9]], 3.2, 'plastic', { r: 0.9 })
  k.cut([[49, -4], [58, -3.6], [57, -7.4], [51, -7.6]], 3, 'plastic', { r: 0.8 })
  return k.finish(0.95)
}

// Bulldog: a belt-fed machine gun.
function gpmg() {
  const k = gunKit()
  k.cut([[1.4, 1.6], [1.4, -11], [4, -11.2], [14, -6.4], [26, -4.6], [26, 2.6], [10, 2.4]], 4, 'plastic', { r: 1 })
  k.box(0, 1.8, -11.2, 1.8, 4, 'rubber', { r: 0.4 })
  // Receiver, the feed cover with its latch.
  k.cut([[25, -5], [25, 2.4], [58, 2.4], [58, -4], [50, -5]], 4.2, 'blued', { r: 0.35 })
  k.cut([[31, 2], [32, 4.6], [35, 5.4], [54, 5.4], [57, 3.4], [57, 2]], 5, 'black', { r: 0.7 })
  k.ribs(37, 52, 5, 4.6, 5.7, 3.6, 'black')
  k.box(30, 32.4, 2.6, 4.2, 2, 'steel', { r: 0.2 })
  for (const [f, y] of [[28, -3.4], [34, -3.6], [46, -3.4], [55, -2.6], [55, 0.8], [28, 1]]) k.pins(f, y, 2.25, 0.42, 'steel')
  k.box(36, 46, -1, 0.6, 4.4, 'hole', { x: 0.06, r: 0.2 })
  k.tube([[43, -0.4, 2.2], [43, -0.6, 4], [43, -1.6, 5]], 0.5, 'bright', { seg: 10 })
  // The belt: brass rounds from the box up into the left side.
  k.box(37, 53, -14.4, -5.4, 7.6, 'olive', { x: -2.6, r: 0.6 })
  k.box(36.8, 53.2, -6.6, -5, 7.9, 'olive', { x: -2.6, r: 0.3 })
  k.box(44, 46, -8.4, -5.8, 0.6, 'steel', { x: -6.6, r: 0.15 })
  for (let i = 0; i < 9; i++) {
    const t = i / 8
    const x = -2.2 - Math.sin(t * 2.5) * 3.8
    const y = 2 - t * 7.6
    k.rod(40, 46.4, 0.62, 'brass', { x, y, seg: 12 })
    k.rod(46.4, 47.6, 0.6, 'brass', { x, y, r1: 0.42, seg: 12 })
    k.rod(47.6, 50, 0.4, 'copper', { x, y, r1: 0.08, seg: 12 })
    k.box(41.4, 43.4, y - 0.66, y + 0.66, 1.45, 'black', { x, r: 0.2 })
  }
  // Barrel, gas tube, handguard, carrying handle.
  k.rod(57, 104, 1.15, 'steel', { y: 0.8 })
  for (let f = 60; f < 72; f += 1.5) k.rod(f, f + 0.7, 1.5, 'blued', { y: 0.8 })
  k.rod(57, 88, 1, 'blued', { y: -2.1 })
  k.box(57, 78, -4.4, -0.9, 4.4, 'plastic', { r: 1.1 })
  for (let f = 60; f < 76; f += 3.2) k.box(f, f + 1.8, -3.2, -2, 4.55, 'hole', { r: 0.3 })
  k.box(85, 89, -3.4, 2.2, 2.4, 'blued', { r: 0.4 })
  k.tube([[60, 1.8, 0], [60.4, 5, -1], [62, 6.8, -1.6], [71, 6.8, -1.6]], 0.45, 'steel')
  k.rod(63, 71.6, 1.05, 'plastic', { x: -1.6, y: 6.8 })
  // Nose, sights.
  k.turned([[103, 1.2], [104, 1.7], [110, 1.9], [110, 0]], 'blued', { y: 0.8 })
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU
    k.box(105, 109, 0.45, 1.15, 0.5, 'hole', { x: Math.cos(a) * 1.75, r: 0.2 })
  }
  k.bore(110, 0.7, { y: 0.8 })
  k.cut([[98, 1.4], [98.8, 6], [100, 6], [101, 1.4]], 0.7, 'blued', { r: 0.1 })
  k.box(33.4, 34.2, 5, 7.2, 2, 'steel', { r: 0.12 })
  // Bipod, folded back along the barrel.
  k.box(89, 92, -2.6, 0, 4.2, 'blued', { r: 0.4 })
  for (const x of [-2.5, 2.5]) {
    k.rod(68, 91, 0.6, 'steel', { x, y: -5, pitch: 0.12 })
    k.box(65.6, 68.6, -7.4, -5.6, 1.4, 'steel', { x, r: 0.3 })
  }
  k.trigger(32.6, 39.5, -4.8, 'steel', 3.3, 'bright')
  k.cut([[27, -4.6], [32.6, -4.6], [31.4, -9.4], [30.4, -15.6], [25.8, -15.6], [26.4, -9.4]], 3.2, 'plastic', { r: 0.9 })
  return k.finish(1.1)
}

// Fang: a combat knife with a leather grip.
function melee() {
  const k = gunKit()
  // Blade: the back straight, a clipped point, a dark groove along it.
  k.cut([[12.4, -1.65], [12.4, 1.55], [22.4, 1.55], [26.4, 0.55], [30.4, -0.4], [27.6, -1.3], [24.4, -1.8]], 0.44, 'bright', { r: 0.16 })
  k.box(13.6, 23.4, 0.3, 0.9, 0.5, 'blued', { r: 0.2 })
  // Guard, stacked leather rings, pommel.
  k.box(11.4, 12.4, -2.7, 2.5, 1.6, 'blued', { r: 0.4 })
  for (let i = 0; i < 10; i++) {
    const w = 1.32 + Math.sin((i / 9) * Math.PI) * 0.22 - (i % 3 === 1 ? 0.1 : 0)
    k.turned([[1.6 + i * 0.98, 0], [1.6 + i * 0.98, w - 0.14], [1.75 + i * 0.98, w], [2.4 + i * 0.98, w], [2.56 + i * 0.98, w - 0.14], [2.56 + i * 0.98, 0]], i % 3 === 1 ? 'black' : 'leather', { seg: 18 })
  }
  k.turned([[0, 0], [0, 1.3], [0.3, 1.6], [1.4, 1.6], [1.7, 1.3], [1.7, 0]], 'blued', { seg: 22 })
  k.pins(0.85, 0, 1.62, 0.3, 'brass')
  return tilt(k.finish(0.34), 0.75)
}

// Cleaver: a tomahawk. The edge faces down, so it leads when you swing.
function tomahawk() {
  const k = gunKit()
  // Handle: black, a wrapped grip, a lanyard hole.
  k.cut([[0, -0.9], [0.6, 1.5], [3, 1.3], [16, 0.9], [34, 1], [39.6, 1.2], [39.6, -1.2], [34, -1], [16, -1.2], [4, -1.8], [1, -2]], 1.9, 'walnut', { r: 0.6 })
  for (let i = 0; i < 9; i++) k.box(3 + i * 1.45, 4.1 + i * 1.45, -1.75 + i * 0.05, 1.5 - i * 0.04, 2.2, 'leather', { r: 0.45, pitch: 0.16 })
  k.pins(1.7, -0.3, 1, 0.42, 'brass')
  // Head: a sweeping edge, a spike behind, two bolts.
  k.cut([[34.4, -1], [33.4, -4], [31, -8.4], [35, -9.8], [40, -9.9], [44, -8.6], [42, -4.6], [41.2, -1], [41.2, 1.2], [39.4, 2], [38.4, 8.4], [36.6, 2], [34.4, 1.2]], 1.3, 'blued', { r: 0.35, holes: [[[36, -3.4], [39.6, -3.4], [40, -5.6], [35.4, -5.6]]] })
  k.cut([[30.7, -8.2], [32.4, -7.7], [36, -8.7], [40, -8.8], [42.8, -7.8], [44.4, -8.7], [40, -10.5], [35, -10.4]], 1.4, 'bright', { r: 0.55 })
  k.cut([[38.4, 9], [39.1, 4.4], [37.3, 4.4]], 0.7, 'bright', { r: 0.25 })
  for (const f of [36, 39.4]) k.pins(f, 0, 1.15, 0.5, 'bright', 6)
  k.box(40.8, 42.6, -1.5, 1.5, 2, 'blued', { r: 0.3 })
  return tilt(k.finish(0.45), 0.9)
}

// Blades are tipped up so they read as held, not poking straight away
// from the camera.
function tilt(model, by) {
  const tilted = new THREE.Group()
  tilted.rotation.x = by
  tilted.add(model)
  const group = new THREE.Group()
  group.add(tilted)
  return group
}

export const OWN_GUNS = { rifle, pistol, revolver, minigun, shotgun, awp, flamethrower, rocket, crossbow, launcher, suppressedsmg, voidripper, gpmg, melee, tomahawk }
