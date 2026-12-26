// Zombie Maker (2026-11-30, Gaymi picked it from the big-ideas list;
// answers: pick parts, points to spend, show up in my waves + Horde Boss
// drops + a Zombie Book page + servers I host, up to 6 kept on this device).
//
// Inventory > Zombie Book > My Zombies: make up to MAX_DESIGNS zombies.
// Each one picks:
// - a body: any monster kind (ZombieKinds.js, not the spider - an animal),
// - a colour (swatches or Custom): the body's skin pictures are recoloured
//   (hue swapped, shading kept - eyes, teeth and glowing parts stay),
// - a hat (FunnyZombies.js) or none, and a build (thin / normal / wide -
//   still 2 blocks tall),
// - Speed, Health and Hit levels (0-4) and one special (Burst, Scream,
//   Sneak, Climb - each SPECIAL_COST), out of BUDGET points, so nobody
//   makes an unbeatable one,
// - a name (bad words swapped) and whether it joins my waves.
//
// Waves: now and then (CUSTOM_CHANCE, from MONSTER_FROM_WAVE) one of mine
// with "In my waves" on joins (BuildSurvival._spawnZombie) - alone or on a
// server I host. It walks with its body's moves, its own numbers and its
// special (traitsOf). Others on the server build it from the snapshot's
// `cz` (codeOf: body.colour.hat.build.levels.special) and `cn` (its name).
// Horde Boss (PartyHorde.js): my zombies are extra drops (keys 4-9).
// Homemade zombies can't be caught or tamed (pets keep their look, and a
// pet can't carry one yet).
//
// Saved in localStorage (DESIGNS_KEY), so Cloud Save carries it. Never
// trusted when read back (cleanDesign). All the numbers are guesses.
import * as THREE from 'three'
import { MONSTER_KINDS, makeMonster } from './ZombieKinds.js'
import { HAT_KINDS, makeHat, disposeHat } from './FunnyZombies.js'
import { MOB_HEIGHT } from './PlayRules.js'
import { _censorText } from './Game.js'
import { t } from './i18n.js'
import { privateInfoIn } from './PrivateInfo.js'
import { TAG_W, TAG_H } from './ZombieNames.js'

export const DESIGNS_KEY = 'gayz-my-zombies'
export const MAX_DESIGNS = 6
export const BUDGET = 6
export const SPECIAL_COST = 2
export const MAX_LEVEL = 4
export const CUSTOM_CHANCE = 0.15
export const NAME_MAX = 16
// Monster heads are bigger than a plain zombie's: so are their hats.
const HAT_SCALE = 1.3
// What each level does to its speed / health / hit (2 = a regular zombie).
export const LEVEL_MULT = [0.6, 0.8, 1, 1.3, 1.6]
export const BODIES = Object.keys(MONSTER_KINDS).filter((k) => k !== 'spider')
export const SPECIALS = ['', 'burst', 'scream', 'sneak', 'climb']
export const BUILDS = { t: 0.8, n: 1, w: 1.25 }
export const COLORS = ['#6f8a4a', '#b3352a', '#3a6ab3', '#7a4ab3', '#e07ab8', '#d4a52c', '#8a8a8a', '#2a2a2a']
// One zombie as a short code for servers: body.colour.hat.build.levels.special.
export const CODE_RE = /^([a-z]{2,12})\.([0-9a-f]{6})\.([a-z]{1,12})\.([ntw])\.([0-4])([0-4])([0-4])\.([0-4])$/
const NAME_RE = /[^\p{L}\p{N} '!?-]/gu

const clampLevel = (v) => (Number.isInteger(v) && v >= 0 && v <= MAX_LEVEL ? v : 2)

// Points a zombie uses (levels + its special).
export function spent(d) {
  return d.sp + d.hp + d.hit + (d.special ? SPECIAL_COST : 0)
}

export function cleanName(s) {
  const name = String(s ?? '').replace(NAME_RE, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)
  return privateInfoIn(name) ? '' : _censorText(name).slice(0, NAME_MAX)
}

// A design with only known values (from the save, or made up new).
export function cleanDesign(d, i = 0) {
  if (!d || typeof d !== 'object') return null
  const out = {
    id: typeof d.id === 'string' && /^m[a-z0-9]{1,16}$/.test(d.id) ? d.id : `m${i}${Date.now().toString(36)}`,
    name: cleanName(d.name) || t('makerDefaultName'),
    body: BODIES.includes(d.body) ? d.body : 'hunched',
    color: typeof d.color === 'string' && /^#[0-9a-f]{6}$/i.test(d.color) ? d.color.toLowerCase() : COLORS[0],
    hat: HAT_KINDS.includes(d.hat) ? d.hat : '',
    build: Object.hasOwn(BUILDS, d.build) ? d.build : 'n',
    sp: clampLevel(d.sp),
    hp: clampLevel(d.hp),
    hit: clampLevel(d.hit),
    special: SPECIALS.includes(d.special) ? d.special : '',
    waves: d.waves !== false,
  }
  // Over budget (an edited save): back to the plain spread, no special.
  if (spent(out) > BUDGET) Object.assign(out, { sp: 2, hp: 2, hit: 2, special: '' })
  return out
}

export function newDesign() {
  return cleanDesign({ body: BODIES[Math.floor(Math.random() * 8)], color: COLORS[Math.floor(Math.random() * COLORS.length)], sp: 2, hp: 2, hit: 2 })
}

export function loadDesigns() {
  let data
  try {
    data = JSON.parse(localStorage.getItem(DESIGNS_KEY) || '[]')
  } catch {
    data = []
  }
  return (Array.isArray(data) ? data : []).slice(0, MAX_DESIGNS).map(cleanDesign).filter(Boolean)
}

export function saveDesigns(list) {
  try {
    localStorage.setItem(DESIGNS_KEY, JSON.stringify(list.slice(0, MAX_DESIGNS)))
  } catch {
    // Full storage: not remembered.
  }
}

// The short code (no name) - see CODE_RE.
export function codeOf(d) {
  return `${d.body}.${d.color.slice(1)}.${d.hat || 'x'}.${d.build}.${d.sp}${d.hp}${d.hit}.${SPECIALS.indexOf(d.special)}`
}

// A design from a code (and name) another player sent: null if it's not real.
export function fromCode(code, name) {
  const m = typeof code === 'string' && CODE_RE.exec(code)
  if (!m || !BODIES.includes(m[1])) return null
  const d = cleanDesign({ name: typeof name === 'string' ? name : '', body: m[1], color: `#${m[2]}`, hat: m[3] === 'x' ? '' : m[3], build: m[4], sp: Number(m[5]), hp: Number(m[6]), hit: Number(m[7]), special: SPECIALS[Number(m[8])] })
  return d && codeOf(d) === code ? d : null
}

// How it plays: like a MONSTER_KINDS entry (hp / speed / damage, its
// body's size and its special).
export function traits(d) {
  const body = MONSTER_KINDS[d.body] || {}
  return {
    hp: LEVEL_MULT[d.hp],
    speed: LEVEL_MULT[d.sp],
    damage: LEVEL_MULT[d.hit],
    tall: body.tall || 1,
    wide: (body.wide || 1) * BUILDS[d.build],
    ...(d.special === 'burst' ? { burst: 3.5, slime: true } : {}),
    ...(d.special === 'scream' ? { scream: true } : {}),
    ...(d.special === 'sneak' ? { hides: true, see: true } : {}),
    ...(d.special === 'climb' ? { climbs: true } : {}),
  }
}

// A zombie's kind numbers - its own when it's homemade.
export function traitsOf(z) {
  return z?.custom ? z.custom.traits : MONSTER_KINDS[z?.kind]
}

// One of mine with "In my waves" on, at random (null = none).
export function pickWaveDesign() {
  const list = loadDesigns().filter((d) => d.waves)
  return list.length ? list[Math.floor(Math.random() * list.length)] : null
}

// --- Recolouring ---

function hsl(r, g, b) {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const dd = max - min
  const s = l > 0.5 ? dd / (2 - max - min) : dd / (max + min)
  let h
  if (max === r) h = (g - b) / dd + (g < b ? 6 : 0)
  else if (max === g) h = (b - r) / dd + 2
  else h = (r - g) / dd + 4
  return [h * 60, s, l]
}

function rgb(h, s, l) {
  const c = new THREE.Color().setHSL(h / 360, s, l, THREE.LinearSRGBColorSpace)
  return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)]
}

const hueGap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))
const recoloured = new Map()

// The picture with its main colour swapped for `color`; the odd ones out
// (eyes, teeth, wounds) stay. Kept per picture and colour.
function recolour(tex, color) {
  const key = `${tex.uuid}|${color}`
  if (recoloured.has(key)) return recoloured.get(key)
  const src = tex.image
  let out = tex
  try {
    const w = src.width
    const h = src.height
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const g = c.getContext('2d')
    g.drawImage(src, 0, 0)
    const img = g.getImageData(0, 0, w, h)
    const px = img.data
    // Its main hue: the busiest of 12 buckets, by how colourful.
    const buckets = new Array(12).fill(0)
    const all = []
    for (let i = 0; i < px.length; i += 4) {
      const v = hsl(px[i], px[i + 1], px[i + 2])
      all.push(v)
      buckets[Math.floor(v[0] / 30) % 12] += v[1]
    }
    const top = buckets.indexOf(Math.max(...buckets))
    const domH = top * 30 + 15
    const grey = buckets[top] / all.length < 0.1
    const mine = (v) => (grey ? v[1] < 0.2 : v[1] >= 0.08 && hueGap(v[0], domH) <= 45)
    const picked = all.filter(mine)
    const domS = picked.reduce((n, v) => n + v[1], 0) / Math.max(1, picked.length) || 0.3
    const domL = picked.reduce((n, v) => n + v[2], 0) / Math.max(1, picked.length) || 0.4
    const [tH, tS, tL] = hsl(...new THREE.Color(color).toArray().map((n) => n * 255))
    all.forEach((v, j) => {
      if (!mine(v)) return
      const s = Math.min(1, tS * (grey ? 1 : v[1] / domS))
      const l = Math.max(0.03, Math.min(0.95, v[2] * (tL / domL)))
      const [r, gg, b] = rgb(tH, s, l)
      px[j * 4] = r
      px[j * 4 + 1] = gg
      px[j * 4 + 2] = b
    })
    g.putImageData(img, 0, 0)
    out = new THREE.CanvasTexture(c)
    out.magFilter = THREE.NearestFilter
    out.minFilter = THREE.NearestFilter
    out.generateMipmaps = false
    out.colorSpace = THREE.SRGBColorSpace
  } catch {
    // Can't read the picture: it keeps its own colour.
  }
  recoloured.set(key, out)
  return out
}

// A homemade zombie, `height` world units tall: makeMonster's body,
// recoloured, built wider or thinner, maybe a hat. Same shape as
// makeMonster's result (update, dispose...).
export function makeCustomMonster(d, height) {
  const m = makeMonster(d.body, height, { see: d.special === 'sneak' })
  for (const mat of m.materials) {
    // Glowing parts (halos, lures) keep their own light.
    if (mat.isMeshLambertMaterial && mat.map) mat.map = recolour(mat.map, d.color)
  }
  // Wider or thinner around a wrapper (the lurker crouch scales m.body).
  const wrap = new THREE.Group()
  const inner = m.root.children[0]
  m.root.remove(inner)
  wrap.add(inner)
  m.root.add(wrap)
  wrap.scale.set(BUILDS[d.build], 1, BUILDS[d.build])
  let hat = null
  if (d.hat) {
    hat = makeHat(d.hat)
    if (hat) {
      // Hats are made for the 32-tall zombie body: sat on the top of
      // its head (or of its body when it has no head).
      const holder = new THREE.Group()
      holder.scale.setScalar((MOB_HEIGHT / 32) * HAT_SCALE)
      hat.position.y = 0
      holder.add(hat)
      const head = m.nodes.head || m.nodes.float || m.nodes.body || m.nodes.torso
      if (head?.geometry) {
        head.geometry.computeBoundingBox()
        const bb = head.geometry.boundingBox
        holder.position.set((bb.min.x + bb.max.x) / 2, bb.max.y, (bb.min.z + bb.max.z) / 2)
        head.add(holder)
      } else {
        inner.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(inner)
        holder.position.y = box.max.y / (height / MOB_HEIGHT)
        inner.add(holder)
      }
    }
  }
  const dispose = m.dispose
  m.dispose = () => {
    dispose()
    if (hat) disposeHat(hat)
  }
  return m
}

// Its name tag: the name, and "Homemade" under it.
const tagCache = new Map()
export function customTagMaterial(name, label = t('makerTagLabel')) {
  const key = `${name}|${label}`
  if (tagCache.has(key)) return tagCache.get(key)
  const c = document.createElement('canvas')
  c.width = TAG_W
  c.height = TAG_H
  const g = c.getContext('2d')
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = 'bold 34px sans-serif'
  const w = Math.min(TAG_W - 4, Math.max(g.measureText(name).width, 90) + 28)
  g.fillStyle = 'rgba(0, 0, 0, 0.45)'
  g.beginPath()
  g.roundRect((TAG_W - w) / 2, 2, w, TAG_H - 4, 16)
  g.fill()
  g.lineWidth = 5
  g.strokeStyle = 'rgba(0, 0, 0, 0.8)'
  g.fillStyle = '#ffffff'
  g.strokeText(name, TAG_W / 2, 27, TAG_W - 12)
  g.fillText(name, TAG_W / 2, 27, TAG_W - 12)
  g.font = 'bold 28px sans-serif'
  g.fillStyle = '#ff9ad5'
  g.strokeText(label, TAG_W / 2, 60, TAG_W - 12)
  g.fillText(label, TAG_W / 2, 60, TAG_W - 12)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false })
  if (tagCache.size >= 30) {
    const [oldKey, old] = tagCache.entries().next().value
    old.map.dispose()
    old.dispose()
    tagCache.delete(oldKey)
  }
  tagCache.set(key, mat)
  return mat
}

// The homemade parts of a zombie made in BuildSurvival._makeZombie:
// { custom: { design, traits, code } } for the zombie.
export function customLook(d) {
  return { design: d, traits: traits(d), code: codeOf(d) }
}

// A few words about it, for its card.
export function designTraits(d) {
  const out = []
  if (d.hp >= 3) out.push(t('bookTraitTough'))
  else if (d.hp <= 1) out.push(t('bookTraitWeak'))
  if (d.sp >= 3) out.push(t('bookTraitFast'))
  else if (d.sp <= 1) out.push(t('bookTraitSlow'))
  if (d.hit >= 3) out.push(t('bookTraitHitsHard'))
  if (d.special === 'burst') out.push(t('bookTraitBursts'))
  if (d.special === 'scream') out.push(t('bookTraitScreams'))
  if (d.special === 'sneak') out.push(t('bookTraitHides'))
  if (d.special === 'climb') out.push(t('makerTraitClimbs'))
  return out.join(' · ') || t('bookTraitPlain')
}

// --- Pictures and the live preview ---

function fitCamera(camera, holder) {
  const box = new THREE.Box3().setFromObject(holder)
  const center = box.getCenter(new THREE.Vector3())
  const size = box.getSize(new THREE.Vector3())
  const fit = Math.max(size.y, size.x / camera.aspect) * 1.15
  const dist = fit / 2 / Math.tan((camera.fov * Math.PI) / 360) + size.z / 2
  camera.position.set(center.x, center.y + dist * 0.1, center.z + dist)
  camera.lookAt(center)
}

function stage(canvas, w, h) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(w, h, false)
  renderer.setClearColor(0x000000, 0)
  const scene = new THREE.Scene()
  scene.add(new THREE.AmbientLight(0xffffff, 1.6))
  const sun = new THREE.DirectionalLight(0xffffff, 1.8)
  sun.position.set(2, 4, 5)
  scene.add(sun)
  const camera = new THREE.PerspectiveCamera(30, w / h, 0.01, 50)
  return { renderer, scene, camera }
}

// Card pictures, by code: blob URLs, drawn a few at a time.
const pics = new Map()
let drawing = null
export function designPictures(list) {
  const want = list.filter((d) => !pics.has(codeOf(d)))
  if (!want.length) return Promise.resolve(false)
  if (drawing) return drawing.then(() => designPictures(list))
  drawing = (async () => {
    const W = 120
    const H = 140
    let st
    try {
      st = stage(document.createElement('canvas'), W, H)
      for (const d of want) {
        const m = makeCustomMonster(d, 2)
        const holder = new THREE.Group()
        holder.add(m.root)
        holder.rotation.y = 0.5
        st.scene.add(holder)
        holder.updateMatrixWorld(true)
        fitCamera(st.camera, holder)
        st.renderer.render(st.scene, st.camera)
        const url = await new Promise((resolve) => st.renderer.domElement.toBlob((b) => resolve(b ? URL.createObjectURL(b) : null), 'image/png'))
        if (url) pics.set(codeOf(d), url)
        st.scene.remove(holder)
        m.dispose()
      }
    } catch (err) {
      console.warn('Zombie Maker pictures failed', err)
    } finally {
      st?.renderer.dispose()
      st?.renderer.forceContextLoss()
      drawing = null
    }
    return true
  })()
  return drawing
}

export function pictureOf(d) {
  return pics.get(codeOf(d)) || null
}

// The editor's spinning zombie, while the canvas is on screen.
class Preview {
  constructor(canvas) {
    this.canvas = canvas
    this.st = stage(canvas, canvas.width, canvas.height)
    this.holder = new THREE.Group()
    this.st.scene.add(this.holder)
    this.m = null
    this.code = ''
    this._last = performance.now()
    this._loop = () => this.frame()
    this._raf = requestAnimationFrame(this._loop)
  }

  show(d) {
    const code = codeOf(d)
    if (code === this.code) return
    this.code = code
    if (this.m) {
      this.holder.remove(this.m.root)
      this.m.dispose()
    }
    this.m = makeCustomMonster(d, 2)
    this.holder.add(this.m.root)
    this.holder.updateMatrixWorld(true)
    fitCamera(this.st.camera, this.holder)
  }

  frame() {
    if (!this.canvas.isConnected || !this.canvas.offsetParent) return this.stop()
    const now = performance.now()
    const dt = Math.min(0.1, (now - this._last) / 1000)
    this._last = now
    this.holder.rotation.y += dt * 0.8
    this.m?.update(dt, 1.2)
    this.st.renderer.render(this.st.scene, this.st.camera)
    this._raf = requestAnimationFrame(this._loop)
  }

  stop() {
    cancelAnimationFrame(this._raf)
    this.m?.dispose()
    this.m = null
    this.st.renderer.dispose()
    this.st.renderer.forceContextLoss()
    if (preview === this) preview = null
  }
}
let preview = null

// --- Inventory > Zombie Book > My Zombies ---

const byId = (id) => document.getElementById(id)
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
let editing = null // { d, isNew, confirmDelete }

export function renderMaker() {
  const title = byId('zombie-maker-title')
  if (!title) return
  const list = loadDesigns()
  title.textContent = t('makerTitle', { n: list.length, max: MAX_DESIGNS })
  byId('zombie-maker-how').textContent = t('makerHow', { n: BUDGET })
  const cards = byId('zombie-maker-cards')
  const editor = byId('zombie-maker-editor')
  cards.style.display = editing ? 'none' : ''
  editor.style.display = editing ? '' : 'none'
  if (editing) return renderEditor(editor)
  cards.innerHTML = list.map((d, i) => {
    const pic = pictureOf(d)
    const img = pic ? `<img src="${pic}" alt="" draggable="false" />` : '<span class="zombie-book-blank"></span>'
    return `<button type="button" class="perk-option team-card zombie-book-card zombie-maker-card" data-i="${i}">
      ${img}
      <span class="team-card-name">${esc(d.name)}</span>
      <span class="team-card-type">${esc(designTraits(d))}</span>
      <span class="zombie-maker-waves${d.waves ? ' on' : ''}">${esc(t(d.waves ? 'makerInWaves' : 'makerNotInWaves'))}</span>
    </button>`
  }).join('') + (list.length < MAX_DESIGNS
    ? `<button type="button" class="perk-option team-card zombie-book-card zombie-maker-card zombie-maker-new" data-i="new">
      <span class="zombie-maker-plus">+</span>
      <span class="team-card-name">${esc(t('makerNew'))}</span>
    </button>`
    : '')
  if (list.some((d) => !pictureOf(d))) designPictures(list).then((drew) => { if (drew && cards.offsetParent && !editing) renderMaker() })
}

function stat(key, label, d) {
  const dots = Array.from({ length: MAX_LEVEL + 1 }, (_, i) => `<i class="${i <= d[key] ? 'on' : ''}"></i>`).join('')
  return `<div class="zm-row"><span class="zm-label">${esc(label)}</span>
    <button type="button" class="mini-action-btn zm-step" data-stat="${key}" data-step="-1" aria-label="-">&minus;</button>
    <span class="zm-dots">${dots}</span>
    <button type="button" class="mini-action-btn zm-step" data-stat="${key}" data-step="1" aria-label="+">+</button></div>`
}

function chips(field, items, current) {
  return items.map(([v, label, extra = '']) => `<button type="button" class="tdm-size-btn zm-chip${v === current ? ' active' : ''}" data-f="${field}" data-v="${esc(v)}"${extra}>${label}</button>`).join('')
}

function renderEditor(box) {
  const d = editing.d
  const left = BUDGET - spent(d)
  const custom = !COLORS.includes(d.color)
  box.innerHTML = `<div class="zm-top">
      <canvas class="zm-preview" width="180" height="210"></canvas>
      <div class="zm-side">
        <input type="text" class="nickname-input zm-name" maxlength="${NAME_MAX}" value="${esc(d.name)}" placeholder="${esc(t('makerNamePh'))}" autocomplete="off" />
        <label class="zm-check"><input type="checkbox" class="audio-checkbox zm-waves"${d.waves ? ' checked' : ''} /> ${esc(t('makerWavesToggle'))}</label>
        <div class="zm-points${left === 0 ? ' full' : ''}">${esc(t('makerPoints', { n: left, max: BUDGET }))}</div>
      </div>
    </div>
    <div class="zm-row zm-wrap"><span class="zm-label">${esc(t('makerBody'))}</span><div class="zm-chips">${chips('body', BODIES.map((b) => [b, esc(t(`book_${b}`))]), d.body)}</div></div>
    <div class="zm-row zm-wrap"><span class="zm-label">${esc(t('makerColor'))}</span><div class="zm-chips">${chips('color', COLORS.map((c) => [c, `<span class="zm-swatch" style="background:${c}"></span>`, ` aria-label="${c}"`]), d.color)}
      <label class="tdm-size-btn zm-chip zm-custom${custom ? ' active' : ''}"><input type="color" class="zm-color" value="${d.color}" /> ${esc(t('makerCustom'))}</label></div></div>
    <div class="zm-row zm-wrap"><span class="zm-label">${esc(t('makerHat'))}</span><div class="zm-chips">${chips('hat', [['', esc(t('makerNone'))], ...HAT_KINDS.map((h) => [h, esc(t(`makerHat_${h}`))])], d.hat)}</div></div>
    <div class="zm-row zm-wrap"><span class="zm-label">${esc(t('makerBuild'))}</span><div class="zm-chips">${chips('build', [['t', esc(t('makerThin'))], ['n', esc(t('makerNormal'))], ['w', esc(t('makerWide'))]], d.build)}</div></div>
    ${stat('sp', t('makerSpeed'), d)}
    ${stat('hp', t('makerHealth'), d)}
    ${stat('hit', t('makerHit'), d)}
    <div class="zm-row zm-wrap"><span class="zm-label">${esc(t('makerSpecial', { n: SPECIAL_COST }))}</span><div class="zm-chips">${chips('special', SPECIALS.map((s) => [s, esc(t(s ? `makerSp_${s}` : 'makerNone'))]), d.special)}</div></div>
    <p class="zm-tip">${esc(t(d.special ? `makerSpTip_${d.special}` : 'makerSpTip'))}</p>
    <div class="zm-buttons">
      <button type="button" class="mini-action-btn zm-save">${esc(t('makerSave'))}</button>
      ${editing.isNew ? '' : `<button type="button" class="mini-action-btn zm-delete">${esc(t(editing.confirmDelete ? 'makerDeleteSure' : 'makerDelete'))}</button>`}
      <button type="button" class="mini-action-btn zm-back">${esc(t('makerBack'))}</button>
    </div>`
  const canvas = box.querySelector('.zm-preview')
  if (preview && preview.canvas !== canvas) preview.stop()
  try {
    if (!preview) preview = new Preview(canvas)
    preview.show(d)
  } catch {
    // No WebGL: no spinning preview.
  }
}

function onMakerClick(e) {
  const card = e.target.closest('.zombie-maker-card')
  if (card) {
    const list = loadDesigns()
    const i = card.dataset.i
    editing = i === 'new' ? { d: newDesign(), isNew: true } : list[Number(i)] ? { d: { ...list[Number(i)] }, isNew: false, i: Number(i) } : null
    renderMaker()
    return
  }
  if (!editing) return
  const d = editing.d
  const chip = e.target.closest('.zm-chip[data-f]')
  const step = e.target.closest('.zm-step')
  if (chip) {
    const f = chip.dataset.f
    const v = chip.dataset.v
    if (f === 'special' && v && !d.special && spent(d) + SPECIAL_COST > BUDGET) return flashPoints()
    d[f] = v
  } else if (step) {
    const k = step.dataset.stat
    const n = d[k] + Number(step.dataset.step)
    if (n < 0 || n > MAX_LEVEL) return
    if (n > d[k] && spent(d) >= BUDGET) return flashPoints()
    d[k] = n
  } else if (e.target.closest('.zm-save')) {
    d.name = cleanName(byId('zombie-maker-editor').querySelector('.zm-name').value) || t('makerDefaultName')
    const list = loadDesigns()
    const clean = cleanDesign(d)
    if (editing.isNew) list.push(clean)
    else list[editing.i] = clean
    saveDesigns(list)
    editing = null
  } else if (e.target.closest('.zm-delete')) {
    if (!editing.confirmDelete) editing.confirmDelete = true
    else {
      const list = loadDesigns()
      list.splice(editing.i, 1)
      saveDesigns(list)
      editing = null
    }
  } else if (e.target.closest('.zm-back')) editing = null
  else return
  if (editing) editing.d.name = byId('zombie-maker-editor').querySelector('.zm-name')?.value ?? editing.d.name
  renderMaker()
}

function flashPoints() {
  const el = byId('zombie-maker-editor')?.querySelector('.zm-points')
  if (!el) return
  el.classList.remove('flash')
  void el.offsetWidth
  el.classList.add('flash')
}

export function bindMakerUI() {
  const page = byId('zombie-book-page')
  if (!page) return
  page.addEventListener('click', onMakerClick)
  page.addEventListener('input', (e) => {
    if (!editing) return
    if (e.target.classList.contains('zm-color')) {
      editing.d.color = e.target.value.toLowerCase()
      editing.d.name = page.querySelector('.zm-name')?.value ?? editing.d.name
      preview?.show(editing.d)
      page.querySelector('.zm-custom')?.classList.add('active')
      page.querySelectorAll('.zm-chip[data-f="color"]').forEach((b) => b.classList.remove('active'))
    } else if (e.target.classList.contains('zm-name')) editing.d.name = e.target.value
  })
  page.addEventListener('change', (e) => {
    if (editing && e.target.classList.contains('zm-waves')) editing.d.waves = e.target.checked
  })
  // Typing a name doesn't move or shoot.
  page.addEventListener('keydown', (e) => {
    if (e.target.classList?.contains('zm-name')) e.stopPropagation()
  })
}

// Leaving the book: drop any half-made zombie.
export function closeMaker() {
  editing = null
  preview?.stop()
}
