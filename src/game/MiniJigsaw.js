// Photo Jigsaw in the Minigames tab, in 3D (2026-12-11, batch 4 of the
// Minigames move - docs/notes/minigames.md). It used to be a camp table
// with a flat pop-up (CampJigsaw.js, 2026-11-29); the rules are the same.
//
// - Pick: your last 6 Photo Mode pictures (PhotoAlbum.js, kept on this
//   device) stand in frames on the table, with the practice picture
//   (always there). Tap one. In front, four wooden size blocks: Easy 3x3 /
//   Medium 4x4 / Hard 6x6 / Custom; Custom shows a Rows and a Columns block
//   (tap to count up, 2-8 each). Start.
// - Play: the picture cut into real pieces lying on the table, shuffled so
//   none starts in its place. Tap a piece (it lifts), then another: they
//   swap. A piece in its right place locks (green edge). Peek shows the
//   whole picture over the board.
// - No coins (coins only exist inside a zombie run): your best time per
//   size is kept on this device in JIG_KEY ({ best: { "4x4": seconds } },
//   the camp table's key, so old best times carry over). Untrusted when
//   read.
// Every number is a guess.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { makeTouch } from './MiniHands.js'
import { listPhotos, rememberPhoto, clearPhotos, MAX_PHOTOS } from './PhotoAlbum.js'

export const JIG_KEY = 'gayz-photo-jigsaw'
export const SIZES = [['easy', 3, 3], ['medium', 4, 4], ['hard', 6, 6]]
export const CUSTOM_MIN = 2
export const CUSTOM_MAX = 8
const IMAGE_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/
const BOARD = 6.4 // the board's longer side (3D units)
const LIFT = 0.35 // a picked piece floats this high

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export const sizeKey = (rows, cols) => `${rows}x${cols}`
export const validSize = (rows, cols) => [rows, cols].every((n) => Number.isInteger(n) && n >= CUSTOM_MIN && n <= CUSTOM_MAX)

// The saved best times, cleaned (anything odd is dropped).
export function loadJig() {
  const out = { best: {} }
  try {
    const raw = JSON.parse(localStorage.getItem(JIG_KEY) || '{}')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
    for (const [k, v] of Object.entries(raw.best && typeof raw.best === 'object' ? raw.best : {})) {
      if (/^[2-8]x[2-8]$/.test(k) && Number.isFinite(v) && v > 0 && v < 1e6) out.best[k] = v
    }
  } catch { /* a broken value starts over */ }
  return out
}

function saveJig(data) {
  try { localStorage.setItem(JIG_KEY, JSON.stringify({ best: data.best })) } catch { /* storage full or blocked */ }
}

// n pieces shuffled so none is in its own place (n >= 2).
export function shuffleOrder(n, rand = Math.random) {
  const order = [...Array(n).keys()]
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  // Any piece left in its place swaps with the next one along.
  for (let i = 0; i < n; i++) {
    if (order[i] !== i) continue
    const j = (i + 1) % n
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

export const solved = (order) => order.every((p, i) => p === i)

// Seconds as "1:05".
export const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

// The practice picture: a little camp scene drawn here, always on the list.
let _practice = null
export function practicePicture() {
  if (_practice) return _practice
  const c = document.createElement('canvas')
  c.width = 640
  c.height = 400
  const x = c.getContext('2d')
  const sky = x.createLinearGradient(0, 0, 0, 260)
  sky.addColorStop(0, '#4fa3e8')
  sky.addColorStop(1, '#bfe3ff')
  x.fillStyle = sky
  x.fillRect(0, 0, 640, 400)
  x.fillStyle = '#ffd23f'
  x.fillRect(510, 40, 70, 70)
  x.fillStyle = '#ffffff'
  for (const [cx, cy] of [[80, 70], [250, 50], [390, 95]]) {
    x.fillRect(cx, cy, 90, 22)
    x.fillRect(cx + 20, cy - 16, 50, 18)
  }
  x.fillStyle = '#5fae3c'
  x.fillRect(0, 250, 640, 150)
  x.fillStyle = '#7a4a24'
  x.fillRect(0, 330, 640, 70)
  // A blocky tree, a cabin and a campfire.
  x.fillStyle = '#6b3f1d'
  x.fillRect(90, 180, 24, 80)
  x.fillStyle = '#2f7d2a'
  x.fillRect(50, 120, 104, 70)
  x.fillStyle = '#b5773e'
  x.fillRect(300, 170, 170, 100)
  x.fillStyle = '#8a2f22'
  x.beginPath()
  x.moveTo(285, 175)
  x.lineTo(385, 110)
  x.lineTo(485, 175)
  x.fill()
  x.fillStyle = '#4a2e16'
  x.fillRect(365, 210, 40, 60)
  x.fillStyle = '#9fd8ff'
  x.fillRect(318, 195, 32, 28)
  x.fillRect(420, 195, 32, 28)
  x.fillStyle = '#555555'
  x.fillRect(540, 285, 60, 12)
  x.fillStyle = '#ff6a2a'
  x.fillRect(552, 255, 36, 30)
  x.fillStyle = '#ffd23f'
  x.fillRect(562, 265, 16, 20)
  _practice = { id: 'practice', url: c.toDataURL('image/jpeg', 0.9) }
  return _practice
}

// A wooden block's top: a word on it (redrawn when it changes).
function labelTexture(text, on) {
  const cv = document.createElement('canvas')
  cv.width = 256
  cv.height = 96
  const x = cv.getContext('2d')
  x.fillStyle = on ? '#ffd23f' : '#c8945a'
  x.fillRect(0, 0, 256, 96)
  x.strokeStyle = on ? '#8a6a00' : '#6a4422'
  x.lineWidth = 8
  x.strokeRect(4, 4, 248, 88)
  x.fillStyle = '#2a1a0c'
  x.font = 'bold 34px system-ui, sans-serif'
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.fillText(text, 128, 50, 236)
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

const freeGroup = (g) => {
  if (!g) return
  g.removeFromParent()
  g.traverse((o) => {
    o.geometry?.dispose?.()
    for (const m of [].concat(o.material || [])) {
      m.map?.dispose?.()
      m.dispose?.()
    }
  })
}

export function makeJigsaw() {
  const G = {
    id: 'jigsaw',
    title: t('jigTitle'),
    help: t('mgJigHelp'),
    // First person (2026-12-12): you stand at the table over the board;
    // your right hand reaches to what you tap and hovers over a picked piece.
    view: { fp: { eye: [0, 6.4, 6.6], at: [0, 0, -0.4], fov: 58, turn: 0.45 } },
    lib: { JIG_KEY, SIZES, validSize, loadJig, shuffleOrder, solved, clock, practicePicture, sizeKey, album: { rememberPhoto, listPhotos, clearPhotos, MAX_PHOTOS } },
    stage: null,
    phase: 'pick', // pick -> play
    photos: [],
    choice: { photo: 'practice', size: 'easy', rows: 5, cols: 5 },
    puzzle: null, // { url, rows, cols, order, sel, moves, start, end, aspect, result }
    peek: false,
    ready: null, // a promise: the photos are listed
  }
  let pickGroup = null
  let playGroup = null
  let pieces = [] // pieces[slot] = { mesh, edge }
  let peekMesh = null
  let lastNote = ''
  let spots = new Map() // photo frames and blocks, by their pick data (for your hand)
  const tapR = makeTouch('R')
  const handAt = new THREE.Vector3()

  // Real time (tests swap it).
  G.now = () => performance.now()

  G.pictures = () => [...G.photos, practicePicture()]

  // The rows and columns picked right now.
  G.pickedSize = () => {
    const pre = SIZES.find(([id]) => id === G.choice.size)
    return pre ? { rows: pre[1], cols: pre[2] } : { rows: G.choice.rows, cols: G.choice.cols }
  }

  const buttons = () => {
    if (!G.stage) return
    if (G.phase === 'pick') G.stage.buttons([{ label: t('jigStart'), act: () => G.start(), on: true }])
    else {
      G.stage.buttons([
        { label: t('mgJigPeek'), act: () => G.setPeek(!G.peek), on: G.peek },
        { label: t('jigNew'), act: () => G.toPick() },
      ])
    }
  }

  // --- the pick view: photo frames + size blocks ---

  const buildPick = () => {
    wasTall = portrait()
    freeGroup(pickGroup)
    pickGroup = new THREE.Group()
    spots = new Map()
    const wood = new THREE.MeshStandardMaterial({ color: 0x3a2412, roughness: 0.8 })
    const pics = G.pictures()
    // On a tall phone screen: photos in rows of 4, sizes in two rows of 2.
    const tall = portrait()
    const per = tall ? 4 : 7
    const step = 1.6
    pics.forEach((p, i) => {
      const inRow = Math.min(per, pics.length - Math.floor(i / per) * per)
      const x = ((i % per) - (inRow - 1) / 2) * step
      const zRow = tall ? Math.floor(i / per) * 1.5 - 3.6 : -2.2
      const on = p.id === G.choice.photo
      const frame = new THREE.Group()
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.0, 0.08), on ? new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0x5a4400 }) : wood)
      back.castShadow = true
      const tex = new THREE.TextureLoader().load(IMAGE_RE.test(p.url) ? p.url : practicePicture().url)
      tex.colorSpace = THREE.SRGBColorSpace
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.85), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }))
      face.position.z = 0.045
      frame.add(back, face)
      frame.position.set(x, 0.62 + (on ? 0.25 : 0), zRow)
      frame.rotation.x = -0.35
      G.stage.pickable(frame, { photo: p.id })
      spots.set(JSON.stringify({ photo: p.id }), frame)
      pickGroup.add(frame)
      // A little stand under it.
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), wood)
      stand.position.set(x, 0.06, zRow + 0.15)
      pickGroup.add(stand)
    })
    // The size blocks, then Rows / Columns for Custom.
    const block = (label, on, x, z, data) => {
      const top = new THREE.MeshStandardMaterial({ map: labelTexture(label, on), roughness: 0.7 })
      const side = new THREE.MeshStandardMaterial({ color: on ? 0xc8a02a : 0x8a5a2e, roughness: 0.8 })
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.35, 0.8), [side, side, top, side, side, side])
      m.position.set(x, 0.18 + (on ? 0.12 : 0), z)
      m.castShadow = m.receiveShadow = true
      G.stage.pickable(m, data)
      spots.set(JSON.stringify(data), m)
      pickGroup.add(m)
    }
    const ids = [...SIZES.map(([s]) => s), 'custom']
    ids.forEach((id, i) => {
      const pre = SIZES.find(([s]) => s === id)
      const label = pre ? t('jigSizeN', { name: t(`jigSize_${id}`), n: pre[1] * pre[2] }) : t('jigSize_custom')
      if (tall) block(label, G.choice.size === id, (i % 2 ? 1 : -1) * 1.2, 0 + Math.floor(i / 2) * 1.1, { size: id })
      else block(label, G.choice.size === id, (i - 1.5) * 2.35, 0.9, { size: id })
    })
    if (G.choice.size === 'custom') {
      const z = tall ? 2.5 : 2.3
      block(`${t('jigRows')}: ${G.choice.rows}`, false, -1.25, z, { more: 'rows' })
      block(`${t('jigCols')}: ${G.choice.cols}`, false, 1.25, z, { more: 'cols' })
    }
    G.stage.root.add(pickGroup)
  }

  // A tall phone screen (the stage's view is narrower than it is high).
  const portrait = () => (G.stage?.camera.aspect || 1) < 0.85
  let wasTall = null

  const dropPicks = (group) => group?.traverse((o) => G.stage?.unpick(o))

  const showPick = () => {
    dropPicks(pickGroup)
    if (G.stage) buildPick()
  }

  G.choosePhoto = (id) => {
    if (G.phase !== 'pick' || !G.pictures().some((p) => p.id === id)) return false
    G.choice.photo = id
    sfx('click')
    showPick()
    return true
  }
  G.chooseSize = (id) => {
    if (G.phase !== 'pick' || ![...SIZES.map(([s]) => s), 'custom'].includes(id)) return false
    G.choice.size = id
    sfx('click')
    showPick()
    return true
  }
  // Count Rows or Columns up by one (back to 2 after 8).
  G.more = (k) => {
    if (G.phase !== 'pick' || G.choice.size !== 'custom' || !['rows', 'cols'].includes(k)) return false
    G.choice[k] = G.choice[k] >= CUSTOM_MAX ? CUSTOM_MIN : G.choice[k] + 1
    sfx('click')
    showPick()
    return true
  }

  G.toPick = () => {
    G.phase = 'pick'
    G.puzzle = null
    G.peek = false
    dropPicks(playGroup)
    freeGroup(playGroup)
    playGroup = null
    pieces = []
    peekMesh = null
    showPick()
    buttons()
  }

  // --- the play view: the pieces on a board ---

  // Starts a puzzle with what's picked (or the given picture and size).
  G.start = async ({ url = null, rows = null, cols = null } = {}) => {
    const size = rows && cols ? { rows, cols } : G.pickedSize()
    if (!validSize(size.rows, size.cols)) return false
    const pic = url || G.pictures().find((p) => p.id === G.choice.photo)?.url || practicePicture().url
    if (!IMAGE_RE.test(pic)) return false
    const img = await new Promise((resolve) => {
      const im = new Image()
      im.onload = () => resolve(im)
      im.onerror = () => resolve(null)
      im.src = pic
    })
    const aspect = img?.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1.6
    G.puzzle = {
      url: pic,
      rows: size.rows,
      cols: size.cols,
      order: shuffleOrder(size.rows * size.cols),
      sel: -1,
      moves: 0,
      start: G.now(),
      end: 0,
      aspect: Math.max(0.5, Math.min(2.4, aspect)),
      result: null,
    }
    G.phase = 'play'
    G.peek = false
    dropPicks(pickGroup)
    freeGroup(pickGroup)
    pickGroup = null
    if (G.stage) buildPlay(img)
    buttons()
    sfx('pop')
    return true
  }

  // Board size and where slot i's middle is.
  const dims = () => {
    const P = G.puzzle
    const w = P.aspect >= 1 ? BOARD : BOARD * P.aspect
    const h = P.aspect >= 1 ? BOARD / P.aspect : BOARD
    return { w, h, pw: w / P.cols, ph: h / P.rows }
  }
  const slotPos = (i) => {
    const P = G.puzzle
    const { w, h, pw, ph } = dims()
    return { x: -w / 2 + ((i % P.cols) + 0.5) * pw, z: -h / 2 + (Math.floor(i / P.cols) + 0.5) * ph }
  }

  const buildPlay = (img) => {
    freeGroup(playGroup)
    playGroup = new THREE.Group()
    const P = G.puzzle
    const { w, h, pw, ph } = dims()
    const tray = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.16, h + 0.5), new THREE.MeshStandardMaterial({ color: 0x5a3818, roughness: 0.85 }))
    tray.position.y = 0.08
    tray.receiveShadow = true
    playGroup.add(tray)
    const tex = img ? new THREE.Texture(img) : new THREE.TextureLoader().load(P.url)
    tex.colorSpace = THREE.SRGBColorSpace
    if (img) tex.needsUpdate = true
    const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })
    pieces = []
    for (let i = 0; i < P.order.length; i++) {
      const geo = new THREE.BoxGeometry(pw - 0.04, 0.12, ph - 0.04)
      const edge = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.7, emissive: 0x000000 })
      const mesh = new THREE.Mesh(geo, [edge, edge, top, edge, edge, edge])
      mesh.castShadow = mesh.receiveShadow = true
      G.stage.pickable(mesh, { slot: i })
      playGroup.add(mesh)
      pieces.push({ mesh, edge, y: 0.22 })
    }
    // Peek: the whole picture floating over the board.
    peekMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.92, depthWrite: false }))
    peekMesh.rotation.x = -Math.PI / 2
    peekMesh.position.y = 0.9
    peekMesh.visible = false
    playGroup.add(peekMesh)
    G.stage.root.add(playGroup)
    paintPieces()
  }

  // Each slot's top shows the piece on it (its UVs), edges show locked / picked.
  const paintPieces = () => {
    const P = G.puzzle
    if (!P) return
    pieces.forEach(({ mesh, edge }, i) => {
      const p = P.order[i]
      const c = p % P.cols
      const r = Math.floor(p / P.cols)
      const uv = mesh.geometry.attributes.uv
      for (let k = 8; k < 12; k++) {
        const u0 = k % 2 // BoxGeometry top: 8 (0,1), 9 (1,1), 10 (0,0), 11 (1,0)
        const v0 = k < 10 ? 1 : 0
        uv.setXY(k, (c + u0) / P.cols, 1 - (r + 1 - v0) / P.rows)
      }
      uv.needsUpdate = true
      const ok = p === i
      edge.color.setHex(ok ? 0x5fd35f : 0xe8dcc0)
      edge.emissive.setHex(i === P.sel ? 0x6a5000 : ok ? 0x0a3a0a : 0x000000)
    })
  }

  G.setPeek = (on) => {
    if (G.phase !== 'play') return false
    G.peek = !!on
    if (peekMesh) peekMesh.visible = G.peek
    buttons()
    return true
  }

  // Tap a board slot: pick it, or swap it with the one picked.
  G.tap = (i) => {
    const P = G.puzzle
    if (!P || P.end || !Number.isInteger(i) || i < 0 || i >= P.order.length) return false
    if (P.order[i] === i) return false
    if (P.sel < 0 || P.sel === i) {
      P.sel = P.sel === i ? -1 : i
      sfx('click')
      paintPieces()
      return true
    }
    const j = P.sel
    ;[P.order[i], P.order[j]] = [P.order[j], P.order[i]]
    P.sel = -1
    P.moves++
    sfx(P.order[i] === i || P.order[j] === j ? 'chime' : 'pop')
    if (solved(P.order)) G.finish()
    paintPieces()
    return true
  }

  // Every piece home: the time and the best time.
  G.finish = () => {
    const P = G.puzzle
    P.end = G.now()
    P.sel = -1
    const sec = Math.max(0.1, Math.round((P.end - P.start) / 100) / 10)
    const k = sizeKey(P.rows, P.cols)
    const data = loadJig()
    const record = !data.best[k] || sec < data.best[k]
    if (record) data.best[k] = sec
    saveJig(data)
    P.result = { sec, record }
    sfx('firework')
    paintPieces()
  }

  G.pick = (d) => {
    if (!d) return
    tapR.touchObj(d.slot !== undefined ? pieces[d.slot]?.mesh : spots.get(JSON.stringify(d))) // your hand reaches there
    if (d.photo !== undefined) G.choosePhoto(d.photo)
    else if (d.size) G.chooseSize(d.size)
    else if (d.more) G.more(d.more)
    else if (d.slot !== undefined) G.tap(d.slot)
  }

  const noteText = () => {
    if (G.phase === 'pick') {
      const { rows, cols } = G.pickedSize()
      const best = loadJig().best[sizeKey(rows, cols)]
      const head = t(G.photos.length ? 'jigPickPhoto' : 'jigNoPhotos')
      return `${head}  ·  ${t('jigPieces', { n: rows * cols })} · ${best ? t('jigBest', { time: clock(best) }) : t('jigNoBest')}`
    }
    const P = G.puzzle
    if (!P) return ''
    if (P.end) {
      const r = P.result || {}
      return t('jigDone', { time: clock(r.sec || 0), moves: P.moves }) + (r.record ? ` ${t('jigRecord')}` : '')
    }
    const sec = (G.now() - P.start) / 1000
    const left = P.order.filter((p, i) => p !== i).length
    return t('jigPlaying', { time: clock(sec), moves: P.moves, left })
  }

  G.build = (stage) => {
    G.stage = stage
    buildPick()
    buttons()
    G.ready = listPhotos().catch(() => []).then((list) => {
      if (!G.stage) return
      G.photos = (list || []).filter((p) => IMAGE_RE.test(p.url)).slice(0, MAX_PHOTOS)
      if (!G.photos.some((p) => p.id === G.choice.photo)) G.choice.photo = G.photos[0]?.id ?? 'practice'
      if (G.phase === 'pick') showPick()
    })
  }

  G.update = (dt) => {
    // The screen turned: lay the pick view out again.
    if (G.phase === 'pick' && wasTall !== null && portrait() !== wasTall) showPick()
    const P = G.puzzle
    if (P && pieces.length) {
      const k = Math.min(1, dt * 14)
      pieces.forEach((pc, i) => {
        const want = i === P.sel ? 0.22 + LIFT : 0.22
        pc.y += (want - pc.y) * k
        const at = slotPos(i)
        pc.mesh.position.set(at.x, pc.y, at.z)
      })
    }
    // Your right hand reaches to a tap, else hovers over the picked piece.
    const hands = G.stage?.hands
    if (hands) {
      if (!tapR.step(G.stage, dt)) {
        const sel = P && P.sel >= 0 ? pieces[P.sel]?.mesh : null
        if (sel) {
          sel.getWorldPosition(handAt)
          hands.aim('R', handAt, G.stage.camera, 0.85)
          hands.set('R', { push: 0.12 })
        } else hands.rest('R')
      }
      hands.rest('L')
    }
    const text = noteText()
    if (text !== lastNote && G.stage) {
      lastNote = text
      G.stage.note(text)
    }
  }

  G.key = (e, down) => {
    if (e.code === 'KeyP' && G.phase === 'play') {
      if (!e.repeat) G.setPeek(down)
      return true
    }
    if ((e.code === 'Enter' || e.code === 'Space') && G.phase === 'pick') {
      if (down && !e.repeat) G.start()
      return true
    }
    return false
  }

  G.dispose = () => {
    G.stage = null
    pieces = []
    pickGroup = null
    playGroup = null
    peekMesh = null
  }
  return G
}

// The card's line: your best time on the first size you've done.
export function jigsawCard() {
  const best = loadJig().best
  for (const [, r, c] of SIZES) {
    const sec = best[sizeKey(r, c)]
    if (sec) return t('mgJigCard', { time: clock(sec), size: sizeKey(r, c) })
  }
  const any = Object.entries(best)[0]
  return any ? t('mgJigCard', { time: clock(any[1]), size: any[0] }) : t('jigNoBest')
}
