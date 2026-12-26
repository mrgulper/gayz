// The first miners' wall painting (Lanternside.js, 2026-12-26): the First
// Gem, whole, with the fog curled up asleep inside it, and little miners with
// lamps standing round. Drawn like old cave paint, on a canvas.
import * as THREE from 'three'

export function paintFirstGem() {
  const W = 1024
  const H = 604
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const q = cv.getContext('2d')
  const line = (color, w) => {
    q.strokeStyle = color
    q.lineWidth = w
    q.lineJoin = q.lineCap = 'round'
  }
  q.fillStyle = '#c9a678'
  q.fillRect(0, 0, W, H)
  // Old stone: blotches and cracks (always the same ones).
  for (let i = 0; i < 420; i++) {
    q.fillStyle = i % 3 ? 'rgba(120,80,45,0.07)' : 'rgba(255,235,200,0.08)'
    q.beginPath()
    q.arc((i * 197) % W, (i * 131) % H, 8 + ((i * 13) % 46), 0, 7)
    q.fill()
  }
  // Rays from the gem.
  const cx = W / 2
  const cy = 300
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2
    line(i % 2 ? 'rgba(232,160,40,0.75)' : 'rgba(178,70,30,0.6)', 9)
    q.beginPath()
    q.moveTo(cx + Math.cos(a) * 250, cy + Math.sin(a) * 232)
    q.lineTo(cx + Math.cos(a) * (i % 2 ? 320 : 292), cy + Math.sin(a) * (i % 2 ? 292 : 268))
    q.stroke()
  }
  // The gem: eight sides, four colours, one for each Heart Gem.
  const side = (i) => {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2
    return [cx + Math.cos(a) * 205, cy + Math.sin(a) * 222]
  }
  const tint = ['#4aa3d8', '#57b98a', '#c9543c', '#e9e2cf']
  for (let i = 0; i < 8; i++) {
    q.fillStyle = tint[Math.floor(i / 2)]
    q.beginPath()
    q.moveTo(cx, cy)
    q.lineTo(...side(i))
    q.lineTo(...side(i + 1))
    q.closePath()
    q.fill()
    line('#4a2a18', 6)
    q.stroke()
  }
  line('#3a1f12', 13)
  q.beginPath()
  for (let i = 0; i <= 8; i++) q.lineTo(...side(i))
  q.stroke()
  // The fog, curled up in the middle like a cat.
  q.fillStyle = '#f1c44a'
  q.beginPath()
  q.arc(cx, cy, 122, 0, 7)
  q.fill()
  line('#a8691a', 11)
  q.beginPath()
  for (let k = 0; k < 90; k++) {
    const a = k * 0.16
    q.lineTo(cx + Math.cos(a) * (116 - k * 0.92), cy + Math.sin(a) * (116 - k * 0.92))
  }
  q.stroke()
  q.fillStyle = '#f7d873'
  q.beginPath()
  q.arc(cx - 44, cy + 34, 47, 0, 7)
  q.fill()
  line('#5a3310', 7)
  for (const s of [-1, 1]) {
    q.beginPath()
    q.arc(cx - 44 + s * 18, cy + 30, 9, 0.2, Math.PI - 0.2)
    q.stroke()
  }
  q.beginPath()
  q.arc(cx - 44, cy + 49, 8, 0.3, Math.PI - 0.3)
  q.stroke()
  q.fillStyle = '#5a3310'
  q.font = 'bold 40px Georgia, serif'
  for (const [k, z] of [[26, 0], [34, 1], [42, 2]]) {
    q.font = `bold ${k}px Georgia, serif`
    q.fillText('z', cx + 8 + z * 26, cy - 18 - z * 26)
  }
  // The miners: little figures with hats and lamps, arms up.
  const miner = (x, y, s, up) => {
    line('#5a2414', 9 * s)
    const go = (...pts) => {
      q.beginPath()
      for (const [a, b] of pts) q.lineTo(x + a * s, y + b * s)
      q.stroke()
    }
    go([0, -52], [0, -18])
    go([-16, 6], [0, -18], [16, 6])
    go([-24, up ? -70 : -28], [0, -44], [24, up ? -66 : -30])
    q.fillStyle = '#5a2414'
    q.beginPath()
    q.arc(x, y - 66 * s, 12 * s, 0, 7)
    q.fill()
    q.fillRect(x - 17 * s, y - 76 * s, 34 * s, 6 * s)
    q.fillStyle = '#f4b52e'
    q.beginPath()
    q.arc(x + 24 * s, y - (up ? 78 : 22) * s, 9 * s, 0, 7)
    q.fill()
  }
  ;[[70, 540, 1.15, 1], [150, 566, 1, 0], [226, 540, 1.1, 1], [118, 420, 0.75, 0], [800, 540, 1.1, 1], [880, 566, 1, 0], [956, 540, 1.15, 1], [908, 420, 0.75, 1]].forEach((m) => miner(...m))
  line('#7a3a1c', 8)
  q.strokeRect(12, 12, W - 24, H - 24)
  const map = new THREE.CanvasTexture(cv)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}
