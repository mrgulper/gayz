// Draw & Guess (PartyDraw.js): the board grid, how a line / circle / fill
// lands on it, and the ready-made doodle a bot draws for each word.
//
// The board is W x H cells, one character each ('0' = empty, '1'-'9' =
// COLORS). A doodle is a list of strokes "color:Shape:numbers", drawn in
// order. Shapes (x 0-39 left to right, y 0-24 top to bottom):
//   L x1,y1,x2,y2   a line          C cx,cy,r      a ring
//   FC cx,cy,r      a filled circle R x1,y1,x2,y2  a box outline
//   F x1,y1,x2,y2   a filled box    P x,y,x,y,...  a line through points
//   FP x,y,x,y,...  a filled shape  A cx,cy,r      the top half of a ring
//   FA cx,cy,r      a filled top half              S cx,cy,r a star
// A '2' after the shape (L2, P2) makes it thick.
// Color 0 rubs out, so a doodle can cut shapes (the moon).
export const W = 40
export const H = 25
export const CELLS = W * H
export const COLORS = ['#f4f1e8', '#1d1d22', '#e2412f', '#f28c28', '#f6cf2e', '#3fae49', '#3a74e0', '#8a4fd6', '#8a5a2b', '#f27ab6']

// Index = word number - 1 (dgW_1 is DOODLES[0]).
export const DOODLES = [
  // 1 cat
  '1:C:20,14,7|1:L:14,9,15,3|1:L:15,3,19,7|1:L:26,9,25,3|1:L:25,3,21,7|1:FC:17,12,0|1:FC:23,12,0|9:FC:20,15,0|1:L:18,17,22,17|1:L:9,14,15,15|1:L:9,18,15,17|1:L:25,15,31,14|1:L:25,17,31,18',
  // 2 house
  '8:R:10,11,30,23|2:P2:8,12,20,3,32,12|1:R:17,16,22,23|6:F:24,14,27,17',
  // 3 sun
  '4:FC:20,12,5|3:L2:20,1,20,4|3:L2:20,20,20,23|3:L2:9,12,12,12|3:L2:28,12,31,12|3:L:13,5,15,7|3:L:27,5,25,7|3:L:13,19,15,17|3:L:27,19,25,17',
  // 4 tree
  '8:F:18,15,21,24|5:FC:20,9,7',
  // 5 fish
  '3:FP:8,12,14,6,24,6,30,12,24,18,14,18|3:FP:30,12,36,6,36,18|1:FC:13,10,0|1:L:20,8,20,16',
  // 6 car
  '2:F:6,12,34,18|2:P2:11,12,14,7,26,7,29,12|6:F:15,8,19,11|6:F:21,8,25,11|1:FC:12,19,3|1:FC:28,19,3',
  // 7 pizza
  '4:FP:8,4,32,4,20,23|8:L2:8,3,32,3|2:FC:15,7,2|2:FC:24,7,2|2:FC:20,13,2',
  // 8 apple
  '2:FC:20,14,8|8:L2:20,6,21,2|5:FP:22,4,27,2,25,6',
  // 9 flower
  '5:L2:20,13,20,24|5:L:20,19,15,16|5:L:20,20,25,17|9:FC:20,5,3|9:FC:16,9,3|9:FC:24,9,3|9:FC:20,13,3|4:FC:20,9,2',
  // 10 moon
  '4:FC:19,12,9|0:FC:24,9,8',
  // 11 star
  '4:S:20,13,11',
  // 12 boat
  '8:FP:6,15,34,15,29,21,11,21|1:L2:20,3,20,15|2:FP:21,4,30,13,21,13|6:L2:2,23,38,23',
  // 13 ice cream
  '3:FP:14,11,26,11,20,24|8:L:16,13,22,19|8:L:24,13,18,19|9:FC:20,8,6|2:FC:20,1,1',
  // 14 rainbow
  '2:A:20,22,17|3:A:20,22,15|4:A:20,22,13|5:A:20,22,11|6:A:20,22,9|7:A:20,22,7',
  // 15 snowman
  '1:C:20,18,6|1:C:20,8,4|1:FC:18,7,0|1:FC:22,7,0|3:L:20,9,24,10|1:F:17,1,23,3|1:L2:15,4,25,4|1:L:14,15,9,12|1:L:26,15,31,12',
  // 16 umbrella
  '6:FA:20,12,12|1:L2:20,12,20,22|1:P2:20,22,19,23,17,23,16,22',
  // 17 heart
  '2:FC:15,9,5|2:FC:25,9,5|2:FP:10,11,30,11,20,22',
  // 18 ghost
  '1:A:20,11,8|1:L:12,11,12,21|1:L:28,11,28,21|1:P:12,21,15,18,18,21,21,18,24,21,28,18|1:FC:17,10,1|1:FC:23,10,1|1:C:20,15,1',
  // 19 cake
  '9:F:10,13,30,22|2:L2:10,17,30,17|6:L2:15,8,15,12|6:L2:20,8,20,12|6:L2:25,8,25,12|3:FC:15,6,0|3:FC:20,6,0|3:FC:25,6,0|1:L:7,23,33,23',
  // 20 rocket
  '6:FP:20,1,25,8,25,19,15,19,15,8|0:FC:20,10,2|2:FP:15,13,10,21,15,19|2:FP:25,13,30,21,25,19|3:FP:16,20,24,20,20,24',
  // 21 banana
  '4:P2:7,5,11,13,18,18,26,17,33,11|4:P2:8,5,14,11,21,13,28,12,33,11|8:FC:7,5,0|8:FC:33,11,0',
  // 22 key
  '4:C:9,12,5|4:L2:14,12,35,12|4:L2:28,12,28,17|4:L2:33,12,33,16',
  // 23 cloud
  '6:FC:13,14,5|6:FC:21,10,6|6:FC:28,14,5|6:F:12,15,30,19',
  // 24 mushroom
  '2:FA:20,13,11|0:FC:14,9,1|0:FC:22,6,1|0:FC:26,10,1|1:R:16,13,24,22|8:L:16,23,24,23',
  // 25 snake
  '5:P2:3,18,9,10,15,18,21,10,27,18,32,12|5:FC:34,11,2|1:FC:35,10,0|2:L:36,12,38,13',
  // 26 glasses
  '1:C:13,13,5|1:C:27,13,5|1:L2:18,12,22,12|1:L:8,11,3,8|1:L:32,11,37,8',
  // 27 balloon
  '2:FC:20,9,7|2:FP:18,17,22,17,20,15|1:P:20,17,18,20,21,22,19,24',
  // 28 clock
  '1:C:20,12,10|1:L2:20,12,20,5|1:L2:20,12,26,14|1:FC:20,3,0|1:FC:29,12,0|1:FC:20,21,0|1:FC:11,12,0',
  // 29 spider
  '1:FC:20,12,4|1:L:17,10,10,4|1:L:16,12,8,11|1:L:16,14,9,18|1:L:17,15,12,22|1:L:23,10,30,4|1:L:24,12,32,11|1:L:24,14,31,18|1:L:23,15,28,22|2:FC:19,11,0|2:FC:21,11,0',
  // 30 crown
  '4:FP:9,20,9,7,14,13,20,4,26,13,31,7,31,20|2:FC:15,17,1|6:FC:20,17,1|5:FC:25,17,1',
  // 31 zombie (Tazbot.io)
  '5:F:13,2,27,13|1:F:16,6,17,7|1:F:23,6,24,7|1:L:17,11,23,11|6:F:15,14,25,24|5:F:4,15,14,16|5:F:26,15,36,16',
  // 32 train
  '2:F:6,9,26,18|2:F:26,4,34,18|1:F:9,3,12,8|0:F:28,6,32,10|1:FC:11,20,3|1:FC:20,20,3|1:FC:30,20,3|8:L:2,24,38,24|1:C:10,0,1',
  // 33 UFO
  '4:FP:15,16,25,16,31,24,9,24|6:FA:20,10,6|7:FP:5,13,12,9,28,9,35,13,28,17,12,17|4:FC:12,13,0|4:FC:20,13,0|4:FC:28,13,0',
  // 34 campfire
  '8:L2:9,23,31,17|8:L2:9,17,31,23|3:FP:13,19,20,3,27,19|4:FP:17,19,20,9,23,19',
  // 35 chest
  '8:F:8,8,32,22|1:R:8,8,32,22|1:L:8,13,32,13|4:F:18,11,22,16|1:FC:20,14,0',
  // 36 blimp
  '7:FP:4,11,9,5,29,5,34,11,29,17,9,17|7:FP:32,9,38,4,38,18,32,13|1:L:17,17,17,19|1:L:23,17,23,19|1:F:15,19,25,22|0:L:9,11,27,11',
  // 37 pet egg
  '9:FP:20,1,26,6,28,13,26,20,20,23,14,20,12,13,14,6|7:FC:17,9,1|7:FC:23,13,2|7:FC:18,18,1',
  // 38 bus
  '4:F:3,5,37,19|6:F:6,7,10,11|6:F:13,7,17,11|6:F:20,7,24,11|6:F:27,7,31,11|1:R:33,7,36,18|1:FC:10,20,3|1:FC:29,20,3',
  // 39 jetpack
  '6:F:11,4,18,18|6:F:22,4,29,18|8:L2:18,8,22,8|8:L2:18,14,22,14|3:FP:11,19,18,19,14,24|3:FP:22,19,29,19,25,24',
  // 40 bomb
  '1:FC:18,14,8|1:F:16,5,20,7|8:P2:18,4,22,2,27,3|4:FC:29,2,1|3:FC:31,4,0|0:FC:15,11,1',
]
export const WORDS = DOODLES.length

const cell = (x, y) => (x >= 0 && x < W && y >= 0 && y < H ? y * W + x : -1)

// The cells a straight line from (x1, y1) to (x2, y2) passes through.
export function lineCells(x1, y1, x2, y2) {
  const out = []
  x1 = Math.round(x1)
  y1 = Math.round(y1)
  x2 = Math.round(x2)
  y2 = Math.round(y2)
  const dx = Math.abs(x2 - x1)
  const dy = -Math.abs(y2 - y1)
  const sx = x1 < x2 ? 1 : -1
  const sy = y1 < y2 ? 1 : -1
  let err = dx + dy
  for (let i = 0; i < 200; i++) {
    out.push([x1, y1])
    if (x1 === x2 && y1 === y2) break
    const e2 = 2 * err
    if (e2 >= dy) {
      err += dy
      x1 += sx
    }
    if (e2 <= dx) {
      err += dx
      y1 += sy
    }
  }
  return out
}

// One spot with the brush: 1 cell, or a plus of 5 when thick.
export function brush(x, y, thick) {
  const pts = thick ? [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] : [[0, 0]]
  return pts.map(([a, b]) => cell(x + a, y + b)).filter((i) => i >= 0)
}

function inPoly(px, py, pts) {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]
    const [xj, yj] = pts[j]
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function pairs(n) {
  const out = []
  for (let i = 0; i + 1 < n.length; i += 2) out.push([n[i], n[i + 1]])
  return out
}

function starPts(cx, cy, r) {
  const out = []
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const rr = i % 2 ? r * 0.42 : r
    out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr])
  }
  return out
}

// One stroke -> its cells, in drawing order (so a bot's pen moves along
// it like a real one).
export function strokeCells(stroke) {
  const [shape0, nums] = [stroke.shape, stroke.n]
  const thick = shape0.endsWith('2')
  const shape = thick ? shape0.slice(0, -1) : shape0
  const out = []
  const add = (list) => {
    for (const [x, y] of list) for (const i of brush(x, y, thick)) out.push(i)
  }
  const path = (pts, close) => {
    for (let i = 0; i + 1 < pts.length; i++) add(lineCells(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]))
    if (close && pts.length > 2) add(lineCells(pts.at(-1)[0], pts.at(-1)[1], pts[0][0], pts[0][1]))
  }
  const fill = (test, x1, y1, x2, y2) => {
    for (let y = Math.max(0, Math.floor(y1)); y <= Math.min(H - 1, Math.ceil(y2)); y++) {
      for (let x = Math.max(0, Math.floor(x1)); x <= Math.min(W - 1, Math.ceil(x2)); x++) if (test(x, y)) out.push(cell(x, y))
    }
  }
  const ring = (cx, cy, r, top) => {
    const pts = []
    const steps = Math.max(12, Math.round(r * 7))
    for (let i = 0; i <= steps; i++) {
      const a = top ? Math.PI + (i * Math.PI) / steps : (i * 2 * Math.PI) / steps
      pts.push([Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r)])
    }
    path(pts, false)
  }
  if (shape === 'L') path(pairs(nums), false)
  else if (shape === 'P') path(pairs(nums), false)
  else if (shape === 'C') ring(nums[0], nums[1], nums[2], false)
  else if (shape === 'A') ring(nums[0], nums[1], nums[2], true)
  else if (shape === 'R') path([[nums[0], nums[1]], [nums[2], nums[1]], [nums[2], nums[3]], [nums[0], nums[3]]], true)
  else if (shape === 'F') fill(() => true, nums[0], nums[1], nums[2], nums[3])
  else if (shape === 'FC') {
    const [cx, cy, r] = nums
    fill((x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= (r + 0.5) ** 2, cx - r, cy - r, cx + r, cy + r)
  } else if (shape === 'FA') {
    const [cx, cy, r] = nums
    fill((x, y) => y <= cy && (x - cx) ** 2 + (y - cy) ** 2 <= (r + 0.5) ** 2, cx - r, cy - r, cx + r, cy)
  } else if (shape === 'FP' || shape === 'S') {
    const pts = shape === 'S' ? starPts(nums[0], nums[1], nums[2]) : pairs(nums)
    const xs = pts.map((p) => p[0])
    const ys = pts.map((p) => p[1])
    fill((x, y) => inPoly(x + 0.5, y + 0.5, pts), Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))
    path(pts.map(([x, y]) => [Math.round(x), Math.round(y)]), true)
  }
  return out.filter((i) => i >= 0)
}

// A word's doodle as a list of [cell, color] paints, in order (repeats
// dropped).
export function doodlePaints(word) {
  const src = DOODLES[word] || ''
  const out = []
  for (const part of src.split('|')) {
    const [c, shape, n] = part.split(':')
    if (!shape) continue
    const color = Math.max(0, Math.min(9, Number(c) || 0))
    const seen = new Set()
    for (const i of strokeCells({ shape, n: (n || '').split(',').map(Number) })) {
      if (seen.has(i)) continue
      seen.add(i)
      out.push([i, color])
    }
  }
  return out
}
