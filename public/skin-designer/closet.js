// The Closet (2026-12-24, Gaymi: "make it more like a dress up game"): tap
// clothes to wear them, in Design a Skin's Dress Up tab. The drawing tools
// are the Draw tab; Fashion Show and Photo Booth are in closet-show.js.
//
// How it fits the drawing tools: the skin picture (the atlas in index.html)
// stays the one truth. A look (which item is worn in each slot) is painted
// into it by closet-paint.js, its 3D pieces come from shared/doll-clothes.js,
// and the look itself hides in the picture's unused strip - so saving, Undo,
// slots, Send, the Gallery and share links work with no code of their own.
//
// Someone's own drawing is never thrown away by dressing it: `look.owned`
// says which areas (face, hair, torso, coat, legs) the Closet has painted.
// Areas it hasn't are copied from `under`, the picture as it was. Drawing on
// a dressed character hands every area back to the drawing (`owned` empties);
// the next item tapped takes over just its own area again.
import { armJoint, bodyShape, buildClothes, BUILDS, BUILD_LIMITS, cleanBuild, fitGeometry, legJoint, PLAIN_BUILD, typicalWeight, stampLook, readLook, patternTile, quant, mix, tone, PATTERNS, MY_OWN, FADE, HEAD_Y } from './shared/doll-clothes.js'
import { paintLook } from './closet-paint.js'
import { ITEMS, SHELVES, SLOT_NAMES, KEEP_ON, CAN_PATTERN, HAIR_PATTERNS, ONE_COLOR, SKINS, HAIR_COLORS, COLORS, LOOKS } from './closet-items.js'
import { startShow } from './closet-show.js'

const ALL_AREAS = ['face', 'hair', 'torso', 'coat', 'legs']
// The areas an item paints (nothing listed: it's only 3D).
const AREAS = {
  body: ALL_AREAS, eyes: ['face'], mouth: ['face'], lashes: ['face'], shadow: ['face'], blush: ['face'], gems: ['face'], hair: ['hair'], bangs: ['hair'], nails: ['torso', 'coat'], wrist: ['torso', 'coat'],
  top: ['torso', 'coat'], bottom: ['torso', 'coat', 'legs'], dress: ['torso', 'coat', 'legs'], coat: ['coat'], socks: ['legs'], shoes: ['legs'],
}
// The Closet paints at 8x: round eyes and real lace need the pixels.
const PAINT_RES = 8
const MODE_KEY = 'skindesigner-mode-v1'
const UNITS_KEY = 'skindesigner-units-v1'
const OUTFITS_KEY = 'skindesigner-outfits-v1'
const MAX_OUTFITS = 40
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const $ = (id) => document.getElementById(id)
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e }
const button = (cls, text, on) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', on); return b }
const pickOne = (list) => list[Math.floor(Math.random() * list.length)]
const copy = (x) => JSON.parse(JSON.stringify(x))
const itemOf = (slot, id) => ITEMS[slot]?.find((i) => i.id === id)

// How the camera frames each slot's cards: [height it looks at, distance,
// turn, sideways].
const VIEWS = {
  eyes: [25.7, 21, 0], mouth: [24.6, 17, 0], lashes: [25.7, 20, 0], shadow: [25.9, 20, 0], blush: [25, 20, 0], gems: [25, 20, 0], bangs: [26.4, 25, 0], glasses: [25.8, 27, 0.3],
  hair: [23.4, 46, 0.5], hat: [29.4, 32, 0.35], ears: [29.6, 33, 0.3], neck: [20.5, 17, 0.2], top: [16.4, 24, 0.35], coat: [15.5, 28, 0.35], dress: [10.5, 41, 0.4], bottom: [6, 32, 0.4],
  socks: [3, 24, 0.5], shoes: [0.7, 25, 0.6], nails: [11.6, 9, 0.45, 5.6], wrist: [13.6, 17, 0.45, 5.4], hand: [11, 34, -0.7, -5], back: [15, 52, Math.PI - 0.45], tail: [9, 36, Math.PI - 0.7], look: [14.6, 80, 0.35], build: [14.6, 80, 0.45],
  // Things that need their own frame.
  'hand:4': [21, 52, -0.35, -5], 'hand:7': [15.5, 36, -0.35, -5.5], 'hand:8': [17, 36, -0.35, -5.5], 'hand:2': [14, 34, -0.35, -5.5], 'neck:4': [18.5, 26, 0.2], 'neck:7': [20, 22, 0.2],
}

// ---------- The doll: painted body parts + 3D clothes, posed together ----------
const JOINTS = { head: [0, 22, 0], torso: [0, 10, 0], armR: [6, 22, 0], armL: [-6, 22, 0], legR: [2, 10, 0], legL: [-2, 10, 0] }
export class Doll {
  constructor(THREE, group) {
    this.THREE = THREE
    this.group = group
    this.painted = [...group.children].filter((m) => m.isMesh)
    this.holder = new THREE.Group()
    this.clothes = new THREE.Group()
    this.holder.add(this.clothes)
    group.add(this.holder)
    this.at = {}
    for (const k in JOINTS) this.clothes.add(this.at[k] = new THREE.Group())
    this._q = new THREE.Quaternion()
    this._e = new THREE.Euler()
    this._v = new THREE.Vector3()
    this.slim = false
    this.shape = null
    this.full = true // the real height; false = everybody the same (Draw)
    this.pose({})
  }

  // The painted parts in this body's shape. Each keeps its plain geometry, to
  // start from again (the arm switch hands it a new one).
  fit() {
    const hw = this.slim ? 1.5 : 2
    for (const m of this.painted) {
      const u = m.userData, at = u.boxKey
      if (m.geometry !== u.fitted) { if (u.plain && u.plain !== m.geometry) u.plain.dispose(); u.plain = m.geometry; u.fittedAs = '' }
      const as = this.shape && at !== 'head' ? JSON.stringify([hw, this.shape]) : ''
      if (as === u.fittedAs && u.fitted) continue
      if (u.fitted && u.fitted !== u.plain) u.fitted.dispose()
      m.geometry = u.fitted = as ? fitGeometry(u.plain.clone(), at, this.shape, { hw, dy: at === 'torso' ? 16 : -6 }) : u.plain
      u.fittedAs = as
    }
  }

  dress(look, slim) {
    // Drawing calls this on every stroke; the 3D parts only change with the look.
    const key = look ? JSON.stringify([slim, look.own, look.slots, look.build]) : ''
    const same = key === this.key
    this.key = key
    this.slim = slim
    this.shape = bodyShape(look?.build)
    this.fit()
    if (same) return this.pose(this.posed)
    for (const k in this.at) for (const m of [...this.at[k].children]) { this.at[k].remove(m); m.geometry.dispose(); m.material.dispose() }
    if (look) for (const m of buildClothes(this.THREE, look, { slim })) this.at[m.userData.closetAt].add(m)
    this.pose(this.posed)
  }

  // How much further away the camera has to be to see all of this height, and
  // the hands of a wide body.
  view() { return Math.max(1, this.tall / 1.06, 1 + 0.8 * ((this.shape?.top || 1) - 1.25)) }

  // p: { armR: [x, y, z] turns, ..., lean: [x, y, z], y: lift }. Everything
  // turns round its own joint; nothing given = standing straight, exactly
  // where the painting tools expect the parts.
  pose(p) {
    this.posed = p
    const armX = armJoint(this.shape, this.slim ? 1.5 : 2), legX = legJoint(this.shape)
    const set = (key, obj, x, y, z) => {
      const [jx, jy, jz] = key === 'armR' ? [armX, 22, 0] : key === 'armL' ? [-armX, 22, 0] : key === 'legR' ? [legX, 10, 0] : key === 'legL' ? [-legX, 10, 0] : JOINTS[key]
      this._q.setFromEuler(this._e.set(...(p[key] || [0, 0, 0])))
      this._v.set(x - jx, y - jy, z - jz).applyQuaternion(this._q)
      obj.position.set(jx + this._v.x, jy + this._v.y, jz + this._v.z)
      obj.quaternion.copy(this._q)
    }
    for (const m of this.painted) { const b = m.userData.rest, k = m.userData.boxKey; set(k, m, k.startsWith('arm') ? Math.sign(b[0]) * armX : k.startsWith('leg') ? Math.sign(b[0]) * legX : b[0], b[1], b[2]) }
    set('head', this.at.head, 0, HEAD_Y, 0)
    set('torso', this.at.torso, 0, 0, 0)
    for (const k of ['armR', 'armL']) set(k, this.at[k], k === 'armR' ? armX : -armX, 22, 0)
    set('legR', this.at.legR, legX, 10, 0); set('legL', this.at.legL, -legX, 10, 0)
    this.group.rotation.x = p.lean?.[0] || 0
    this.group.rotation.z = p.lean?.[2] || 0
    // Feet stay on the rug (y -2), whatever the height.
    this.tall = this.full ? this.shape?.tall || 1 : 1
    this.group.scale.setScalar(this.tall)
    this.group.position.y = (p.y || 0) + 2 * (this.tall - 1)
  }
}

export function startCloset(app) {
  const { THREE, renderer, scene } = app
  const doll = new Doll(THREE, app.characterGroup)
  let look = null // what's worn, or null: just a skin
  let under = null // the drawing below the clothes (a canvas), when some areas aren't ours
  let loaded = true // the next sync is a new picture (opened, undone...), not an edit
  let composing = false
  let lastSig = 0
  let lastSize = 0
  let emptySlot = false // dressed the first time it's really looked at
  let mode = 'closet'
  let shelf = 'looks'
  let active = '' // the slot the colour rows are for
  let spin = 0 // the happy twirl after putting something on
  const listeners = []

  // ---------- The picture ----------
  function signature() {
    const S = app.size(), d = new Uint32Array(app.ctx.getImageData(0, 0, S, S).data.buffer), r = S / 64
    let h = 2166136261
    for (let i = 0; i < d.length; i++) {
      const x = (i % S) / r, y = i / S / r
      if (x >= 56 && y >= 16 && y < 48) continue
      h = Math.imul(h ^ d[i], 16777619)
    }
    return h >>> 0
  }
  const isBlank = () => { const S = app.size(), d = new Uint32Array(app.ctx.getImageData(0, 0, S, S).data.buffer); return !d.some((v) => v) }
  const stripEmpty = () => { const r = app.size() / 64; return app.ctx.getImageData(56 * r, 16 * r, 1, 1).data[3] === 0 }

  // Called after every change to the picture (index.html's syncAfterEdit).
  function synced() {
    if (composing) return
    if (loaded) {
      loaded = false
      look = readLook(app.ctx, app.res())
      under = null
      lastSig = signature()
      lastSize = app.size()
      // Tazbot.io loads this page hidden, ahead of time: no work until it shows.
      emptySlot = !look && mode !== 'draw' && isBlank()
      doll.dress(look, app.slim())
      if (look) app.showOuter()
      return changed()
    }
    if (!look) return doll.dress(null, app.slim())
    if (stripEmpty()) { // Generate or Clear all: a new skin
      look = null
      under = null
      doll.dress(null, app.slim())
      return changed()
    }
    const sig = signature()
    if (app.size() !== lastSize) { // the Pixels buttons: same picture, new size
      lastSize = app.size()
      lastSig = sig
      under = null
    } else if (sig !== lastSig) {
      // Drawn on: it's the player's picture now, the 3D pieces stay on.
      look.owned = {}
      under = null
      lastSig = sig
    }
    stampLook(app.ctx, app.res(), look)
    doll.dress(look, app.slim())
    changed()
  }

  function compose() {
    composing = true
    try {
      const all = ALL_AREAS.every((a) => look.owned[a])
      if (all) under = null
      else if (!under) {
        under = document.createElement('canvas')
        under.width = under.height = app.size()
        under.getContext('2d').drawImage(app.ctx.canvas, 0, 0)
        stampLook(under.getContext('2d'), app.res(), null)
      }
      if (app.res() < PAINT_RES) app.setRes(PAINT_RES, false)
      const S = app.size()
      app.ctx.clearRect(0, 0, S, S)
      if (!all) { app.ctx.imageSmoothingEnabled = false; app.ctx.drawImage(under, 0, 0, S, S) }
      paintLook(app.ctx, app.res(), look, { slim: app.slim() })
      stampLook(app.ctx, app.res(), look)
      app.syncAfterEdit()
      app.scheduleSave()
      app.showOuter()
      lastSig = signature()
      lastSize = app.size()
    } finally { composing = false }
    doll.dress(look, app.slim())
    changed()
  }

  // The arm switch: the clothes are painted again in the new shape.
  function rearm() {
    if (!look || !ALL_AREAS.some((a) => look.owned[a])) return false
    if (under) app.convertArms(under.getContext('2d'), app.slim())
    compose()
    return true
  }

  const changed = () => { drawPanel(); for (const fn of listeners) fn() }

  // ---------- Dressing ----------
  // Takes over an area: from now on the Closet paints it, starting from the
  // colours the drawing already had.
  function own(areas) {
    if (!areas) return
    const s = look.slots
    const fresh = areas.filter((a) => !look.owned[a])
    if (!fresh.length) return
    if (!s.body) {
      const c = app.detectColors()
      s.body = { id: 1, c: quant(c.skin || '#ffccaa'), c2: '#000000', p: 0 }
      if (fresh.includes('face') && !s.eyes) s.eyes = { id: 1, c: quant(c.eye || '#5599dd'), c2: quant(tone(c.eye || '#5599dd', 0.5)), p: 0 }
      if (areas === ALL_AREAS && !s.hair && c.hair) s.hair = { id: 1, c: quant(c.hair), c2: '#ffaacc', p: 0 }
    }
    for (const a of fresh) look.owned[a] = true
  }

  function edit(fn, { undo = true } = {}) {
    if (undo) app.pushUndo()
    if (!look) look = { owned: {}, own: '0000000000000000', slots: {} }
    fn(look.slots)
    compose()
  }

  function wear(slot, item, { twirl = true } = {}) {
    active = slot
    const now = look?.slots[slot]
    if (now?.id === item.id) {
      if (KEEP_ON.has(slot)) return drawPanel()
      return edit((s) => { delete s[slot]; if (hasPaint(slot)) own(AREAS[slot]); active = '' })
    }
    edit((s) => {
      own(AREAS[slot])
      // Hair and bangs keep the colour already picked; so does a new pattern.
      const c = slot === 'hair' && now ? now : { c: item.c, c2: item.c2, p: item.p }
      s[slot] = { id: item.id, c: c.c, c2: c.c2, p: c.p || 0 }
      if (slot === 'mouth' && now) s.mouth.c = now.c
      if (slot === 'dress') { delete s.top; delete s.bottom }
      if (slot === 'top' || slot === 'bottom') delete s.dress
      if (slot === 'hair' && !s.bangs) s.bangs = { id: 1, c: '#000000', c2: '#000000', p: 0 }
    })
    if (twirl && !calm() && !['eyes', 'mouth', 'lashes', 'shadow', 'blush', 'gems', 'bangs', 'nails', 'body'].includes(slot)) spin = 1
    sparkle()
  }
  const hasPaint = (slot) => !!AREAS[slot] && AREAS[slot].some((a) => look.owned[a])

  function recolor(slot, change, opts) {
    if (!look?.slots[slot]) return
    edit((s) => { Object.assign(s[slot], change); own(AREAS[slot]) }, opts)
  }

  function wearLook(slots, opts) {
    edit(() => {
      // The first Closet look gets slim arms; after that the arm switch decides.
      if (!look?.slots.body) app.setSlim(true)
      look = { owned: Object.fromEntries(ALL_AREAS.map((a) => [a, true])), own: look?.own || '0000000000000000', slots: copy(slots), ...(look?.build ? { build: look.build } : {}) }
    }, opts)
    if (!calm()) spin = 1
    sparkle()
  }
  // A ready-made look keeps your own skin, so it still looks like you.
  function fullLook(l, body) {
    return { body: body || look?.slots.body || { id: 1, c: pickOne(SKINS.slice(0, 8)), c2: '#000000', p: 0 }, ...l.slots }
  }
  // A skin colour. On somebody's own drawing the drawn skin is recoloured.
  function skinColor(c, opts = {}) {
    if (look && ALL_AREAS.every((a) => look.owned[a])) return recolor('body', { c }, opts)
    if (opts.undo !== false) app.pushUndo()
    app.recolorSkin(c)
    under = null
    if (look?.slots.body) { look.slots.body.c = c; return compose() }
    app.syncAfterEdit()
    app.scheduleSave()
    changed()
  }

  // An empty slot opens with somebody already in it.
  function firstLook() {
    emptySlot = false
    app.setSlim(true)
    look = { owned: Object.fromEntries(ALL_AREAS.map((a) => [a, true])), own: '0000000000000000', slots: copy(fullLook(pickOne(LOOKS))) }
    compose()
  }

  // Surprise Me: things that go together - one set of colours, one mood.
  function surprise() {
    const base = pickOne(LOOKS), mood = pickOne(base.tags)
    const palette = [pickOne(COLORS.slice(1, 28)), pickOne(COLORS.slice(0, 4)), pickOne(COLORS.slice(1, 25))]
    const s = {}
    const add = (slot, chance = 1) => {
      if (Math.random() > chance) return
      const inMood = ITEMS[slot].filter((i) => i.tags.includes(mood))
      const i = pickOne(inMood.length && Math.random() < 0.7 ? inMood : ITEMS[slot])
      const dye = Math.random() < 0.6
      s[slot] = { id: i.id, c: dye ? palette[0] : i.c, c2: dye ? palette[1] : i.c2, p: 0 }
    }
    s.body = look?.slots.body || { id: 1, c: pickOne(SKINS.slice(0, 8)), c2: '#000000', p: 0 }
    const natural = Math.random() < 0.55
    add('hair'); Object.assign(s.hair, { c: natural ? pickOne(HAIR_COLORS.slice(0, 10)) : pickOne(HAIR_COLORS.slice(10)), c2: palette[2], p: natural ? 0 : pickOne([0, 1, 1, 2, 4]) })
    s.bangs = { id: pickOne(ITEMS.bangs).id, c: '#000000', c2: '#000000', p: 0 }
    add('eyes'); const e = pickOne(ITEMS.eyes); Object.assign(s.eyes, { c: e.c, c2: e.c2 })
    const m = pickOne(ITEMS.mouth); s.mouth = { id: m.id, c: m.c, c2: m.c2, p: 0 }
    s.lashes = { id: pickOne(ITEMS.lashes).id, c: '#331122', c2: '#331122', p: 0 }
    for (const [slot, chance] of [['blush', 0.7], ['shadow', 0.55], ['gems', 0.4], ['nails', 0.6]]) { if (Math.random() < chance) { const i = pickOne(ITEMS[slot]); s[slot] = { id: i.id, c: i.c, c2: i.c2, p: 0 } } }
    if (Math.random() < 0.5) { add('dress'); if (Math.random() < 0.4) s.dress.p = pickOne([2, 3, 4, 7, 10, FADE]) } else { add('top'); add('bottom'); s.bottom.c = palette[2]; if (Math.random() < 0.4) s.bottom.p = pickOne([1, 2, 5, 6]) ; add('coat', 0.3) }
    add('shoes'); add('socks', 0.5)
    if (Math.random() < 0.6) add('hat'); else add('ears', 0.7)
    add('neck', 0.5); add('wrist', 0.4); add('glasses', 0.2); add('hand', 0.45); add('back', 0.35); add('tail', s.ears ? 0.5 : 0.08)
    wearLook(s)
  }

  // Smart Edit ("make the hair pink") on something from the Closet: changes
  // the item's colour, so its 3D part follows. False = not ours, paint it.
  function smartEdit(a) {
    const s = look?.slots
    if (!s || !['color', 'shade', 'tint', 'skinTone'].includes(a.type)) return false
    const slot = { hair: 'hair', shirt: s.dress ? 'dress' : 'top', pants: s.dress ? 'dress' : 'bottom', skirt: s.dress ? 'dress' : 'bottom', outfit: s.dress ? 'dress' : 'top', shoe: 'shoes', eye: 'eyes', hat: 'hat', skin: 'body' }[a.type === 'skinTone' ? 'skin' : a.part]
    if (!slot || !s[slot]) return false
    const from = s[slot].c
    const to = a.type === 'skinTone' ? app.skinTone(a.idx) : a.type === 'color' ? a.hex : a.type === 'tint' ? mix(from, a.hex, a.amt) : tone(from, a.dir * 0.2)
    if (!to) return false
    // Drawn over: the 3D part takes the colour here, the drawing gets
    // recoloured the usual way.
    if (AREAS[slot] && !AREAS[slot].every((x) => look.owned[x])) { s[slot].c = quant(to); return false }
    recolor(slot, { c: quant(to), ...(slot === 'eyes' ? { c2: quant(tone(to, 0.5)) } : {}) }, { undo: false })
    return true
  }

  // Color +/- and Lighter/Darker on the Draw tab: the 3D pieces go along.
  function shiftColors(fn) {
    if (!look) return
    for (const s of Object.values(look.slots)) { s.c = quant(fn(s.c)); s.c2 = quant(fn(s.c2)) }
  }

  // ---------- The panel ----------
  const root = $('closetPanel')
  const rail = el('div', 'cl-rail'), body = el('div', 'cl-body'), dye = el('div', 'cl-dye'), foot = el('div', 'cl-foot')
  root.append(rail, body, dye, foot)
  rail.setAttribute('role', 'tablist')

  // Card pictures: the real item on a plain doll, drawn a few at a time with
  // the stage's own 3D view, then kept.
  const pictures = new Map(), queue = []
  let thumb = null
  function makeThumb() {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const tex = new THREE.CanvasTexture(canvas)
    tex.magFilter = tex.minFilter = THREE.NearestFilter
    tex.flipY = false
    tex.colorSpace = THREE.SRGBColorSpace
    const group = app.buildCharacter(tex)
    const sc = new THREE.Scene()
    for (const l of scene.children.filter((o) => o.isLight)) sc.add(l.clone())
    sc.add(group)
    const d = new Doll(THREE, group)
    return { slim: app.slim(), ctx: canvas.getContext('2d', { willReadFrequently: true }), tex, scene: sc, doll: d, camera: new THREE.PerspectiveCamera(26, 1, 0.5, 200) }
  }
  function picture(key, look, view) {
    let p = pictures.get(key)
    if (!p) {
      p = { canvas: document.createElement('canvas'), look, view }
      p.canvas.width = p.canvas.height = 160
      pictures.set(key, p)
      queue.push(p)
    }
    const c = el('canvas', 'cl-pic')
    c.width = c.height = 160
    p.show = [...(p.show || []).filter((x) => x.isConnected), c]
    if (p.done) c.getContext('2d').drawImage(p.canvas, 0, 0)
    return c
  }
  const plainLook = (slot, item) => {
    const slots = { body: { id: 1, c: '#ffddcc', c2: '#ffddcc', p: 0 }, eyes: { id: 1, c: '#885544', c2: '#ddaa77', p: 0 }, mouth: { id: 1, c: '#dd6677', c2: '#dd6677', p: 0 } }
    if (slot !== 'hair') slots.hair = { id: slot === 'bangs' ? 3 : ['hat', 'ears'].includes(slot) ? 3 : ['neck', 'top', 'coat', 'back', 'tail', 'dress', 'glasses'].includes(slot) ? 7 : 3, c: '#bb8866', c2: '#ffaacc', p: 0 }
    slots.bangs = { id: ['eyes', 'lashes', 'shadow', 'gems', 'blush', 'mouth'].includes(slot) ? 6 : 1, c: '#000000', c2: '#000000', p: 0 }
    if (slot === 'coat') slots.top = { id: 1, c: '#ffffff', c2: '#ffffff', p: 6 }
    slots[slot] = { id: item.id, c: item.c, c2: item.c2, p: item.p || 0 }
    return slots
  }
  // What the body type cards wear: close-fitting, so the shape shows.
  const wornPlain = (slot, id, c, c2) => ({ [slot]: { id, c, c2, p: 0 } })
  const BODY_SLOTS = { ...plainLook('top', itemOf('top', 1)), ...wornPlain('top', 1, '#ffffff', '#ff77aa'), ...wornPlain('bottom', 2, '#7788cc', '#ffffff'), ...wornPlain('shoes', 1, '#ff77aa', '#ffffff') }
  const itemPicture = (slot, item) => picture(`${slot}:${item.id}`, { slots: plainLook(slot, item) }, VIEWS[`${slot}:${item.id}`] || VIEWS[slot] || VIEWS.look)
  function drawPictures() {
    const cv = renderer.domElement, px = Math.min(320, cv.width, cv.height)
    if (px < 40) return
    thumb ||= makeThumb()
    const ratio = renderer.getPixelRatio()
    for (let n = 0; n < 2 && queue.length; n++) {
      // What's on the open shelf first.
      const at = Math.max(0, queue.findIndex((p) => p.show?.some((c) => c.isConnected)))
      const p = queue.splice(at, 1)[0]
      const full = { owned: Object.fromEntries(ALL_AREAS.map((a) => [a, true])), own: p.look.own || '', slots: p.look.slots, build: p.look.build }
      thumb.ctx.clearRect(0, 0, 512, 512)
      paintLook(thumb.ctx, 8, full, { slim: thumb.slim })
      thumb.tex.needsUpdate = true
      thumb.doll.dress(full, thumb.slim)
      thumb.doll.pose({ armR: [0, 0, 0.12], armL: [0, 0, -0.12] })
      const [y, dist, turn, x = 0] = p.view
      thumb.camera.position.set(x + Math.sin(turn) * dist, y + dist * 0.12, Math.cos(turn) * dist)
      thumb.camera.lookAt(x, y, 0)
      renderer.setViewport(0, 0, px / ratio, px / ratio)
      renderer.setScissor(0, 0, px / ratio, px / ratio)
      renderer.setScissorTest(true)
      renderer.render(thumb.scene, thumb.camera)
      const g = p.canvas.getContext('2d')
      g.clearRect(0, 0, 160, 160)
      g.imageSmoothingQuality = 'high'
      g.drawImage(cv, 0, cv.height - px, px, px, 0, 0, 160, 160)
      p.done = true
      for (const c of p.show || []) { const h = c.getContext('2d'); h.clearRect(0, 0, 160, 160); h.drawImage(p.canvas, 0, 0) }
      p.show = []
    }
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, cv.width / ratio, cv.height / ratio)
  }

  function card(name, pic, on, worn) {
    const b = button('cl-card' + (worn ? ' worn' : ''), '', on)
    b.setAttribute('aria-pressed', worn ? 'true' : 'false')
    b.append(pic, el('span', 'cl-name', name))
    return b
  }

  let drawn = ''
  function drawPanel() {
    if (mode !== 'closet') return
    for (const b of rail.children) { b.classList.toggle('active', b.dataset.shelf === shelf); b.setAttribute('aria-selected', b.dataset.shelf === shelf ? 'true' : 'false') }
    const s = look?.slots || {}
    // Same shelf: only the "worn" marks change, so nothing jumps.
    const outfits = shelf === 'mine' ? JSON.stringify(loadOutfits().map((o) => o.at)) : ''
    if (drawn !== shelf + outfits) {
      drawn = shelf + outfits
      body.replaceChildren()
      body.scrollTop = 0
      const sh = SHELVES.find((x) => x.key === shelf)
      if (shelf === 'looks') {
        const grid = section('Ready-made looks')
        grid.classList.add('big')
        for (const l of LOOKS) {
          const c = card(l.name, picture('look:' + l.name, { slots: { body: { id: 1, c: SKINS[1 + (LOOKS.indexOf(l) * 3) % 7], c2: '#000000', p: 0 }, ...l.slots } }, VIEWS.look), () => wearLook(fullLook(l)))
          grid.append(c)
        }
      } else if (shelf === 'mine') drawOutfits()
      else if (shelf === 'body') drawBuild()
      else for (const slot of sh.slots) {
        const grid = section(SLOT_NAMES[slot])
        if (slot === 'body') { grid.className = 'cl-swatches'; swatches(grid, SKINS, 'body', 'c'); continue }
        for (const item of ITEMS[slot]) { const c = card(item.name, itemPicture(slot, item), () => wear(slot, item)); c.dataset.item = `${slot}:${item.id}`; grid.append(c) }
      }
    }
    for (const c of body.querySelectorAll('[data-item]')) {
      const [slot, id] = c.dataset.item.split(':')
      const on = s[slot]?.id === +id
      c.classList.toggle('worn', on)
      c.setAttribute('aria-pressed', on ? 'true' : 'false')
    }
    if (shelf === 'body') showBuild()
    for (const b of body.querySelectorAll('.cl-swatches [data-c]')) b.classList.toggle('active', s.body?.c === b.dataset.c)
    drawDye()
  }
  function section(title) {
    const grid = el('div', 'cl-grid')
    body.append(el('h3', 'cl-title', title), grid)
    return grid
  }

  // ---------- Colours and patterns ----------
  let dragging = false
  function swatches(box, colors, slot, key) {
    for (const c of colors) {
      const b = button('cl-dot', '', () => { active = slot; if (slot === 'body') skinColor(c); else recolor(slot, { [key]: c }) })
      b.style.background = c
      b.dataset.c = c
      b.title = c
      b.setAttribute('aria-label', 'Color ' + c)
      box.append(b)
    }
    // Any colour you like. One Undo step per visit to the colour picker.
    const own_ = el('label', 'cl-dot cl-any')
    own_.title = 'Any color'
    const input = el('input')
    input.type = 'color'
    input.setAttribute('aria-label', 'Pick any color')
    let frame = 0
    input.addEventListener('input', () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const first = !dragging
        dragging = true
        active = slot
        const c = quant(input.value)
        if (slot === 'body') skinColor(c, { undo: first }); else recolor(slot, { [key]: c }, { undo: first })
      })
    })
    input.addEventListener('change', () => { setTimeout(() => { dragging = false; dyeKey = ''; drawDye() }, 60) })
    own_.append(input)
    box.append(own_)
    return input
  }
  let dyeKey = ''
  function drawDye() {
    if (dragging) return
    const sh = SHELVES.find((x) => x.key === shelf)
    let slot = active
    if (!sh.slots.includes(slot) || !look?.slots[slot]) slot = sh.slots.find((k) => k !== 'body' && look?.slots[k]) || ''
    if (slot === 'bangs') slot = look?.slots.hair ? 'hair' : ''
    const s = look?.slots[slot]
    const key = s ? JSON.stringify([slot, s, look.own]) : shelf
    if (key === dyeKey && dye.children.length) return
    dyeKey = key
    const scroll = [...dye.querySelectorAll('.cl-row')].map((r) => r.scrollLeft)
    dye.replaceChildren()
    if (!s) { dye.append(el('p', 'cl-hint', shelf === 'looks' ? 'Tap a look to wear it. Then change anything you like.' : shelf === 'mine' ? 'Outfits you save stay here.' : shelf === 'body' ? 'Friends see this in games too. Looks only.' : 'Tap something to wear it. Then pick its colors here.')); return }
    dye.append(el('div', 'cl-dye-name', itemOf(slot, s.id)?.name || SLOT_NAMES[slot]))
    const colors = slot === 'hair' ? HAIR_COLORS : COLORS
    const row = (label, k) => {
      const r = el('div', 'cl-row'), wrap = el('div', 'cl-line')
      const input = swatches(r, colors, slot, k)
      input.value = s[k]
      for (const b of r.querySelectorAll('[data-c]')) b.classList.toggle('active', b.dataset.c === s[k])
      if (!r.querySelector('.active')) { const any = r.querySelector('.cl-any'); any.classList.add('active', 'set'); any.style.background = s[k] }
      wrap.append(el('span', 'cl-label', label), r)
      dye.append(wrap)
    }
    row('Color', 'c')
    const one = ONE_COLOR.has(slot) || ONE_COLOR.has(`${slot}:${s.id}`)
    if (!one) row('Second', 'c2')
    if (slot === 'hair' || CAN_PATTERN.has(slot)) {
      const names = slot === 'hair' ? HAIR_PATTERNS : PATTERNS
      const r = el('div', 'cl-row'), wrap = el('div', 'cl-line')
      names.forEach((name, p) => {
        const b = button('cl-pattern' + (p === s.p ? ' active' : ''), '', () => {
          if (p === MY_OWN && slot !== 'hair') return openGrid(slot)
          recolor(slot, { p })
        })
        b.title = name
        b.setAttribute('aria-label', name)
        b.append(patternPicture(slot, p, s))
        if (p === MY_OWN && slot !== 'hair') b.append(el('span', 'cl-pen', 'Draw'))
        r.append(b)
      })
      wrap.append(el('span', 'cl-label', 'Pattern'), r)
      dye.append(wrap)
    }
    dye.querySelectorAll('.cl-row').forEach((r, i) => { r.scrollLeft = scroll[i] || 0 })
  }
  function patternPicture(slot, p, s) {
    const c = el('canvas')
    c.width = c.height = 48
    const g = c.getContext('2d')
    if (slot === 'hair' || p === FADE) {
      const f = g.createLinearGradient(0, 0, slot === 'hair' && p === 3 ? 48 : 0, slot === 'hair' && p === 3 ? 0 : 48)
      const stops = { 0: [[0, s.c], [1, s.c]], 1: [[0.2, s.c], [1, s.c2]], 3: [[0.5, s.c2], [0.5, s.c]], 4: [[0.66, s.c], [0.66, s.c2]], 5: [[0, '#ff6b81'], [0.3, '#ffe066'], [0.6, '#7bd88f'], [1, '#b197fc']] }[p] || [[0, s.c], [1, s.c2]]
      if (slot === 'hair' && p === 2) { g.fillStyle = s.c; g.fillRect(0, 0, 48, 48); g.fillStyle = s.c2; for (const x of [6, 20, 34]) g.fillRect(x, 0, 6, 48); return c }
      for (const [at, col] of stops) f.addColorStop(at, col)
      g.fillStyle = f
      g.fillRect(0, 0, 48, 48)
    } else g.drawImage(patternTile(p, s.c, s.c2, look.own), 0, 0)
    return c
  }

  // Draw your own pattern: an 8x8 grid that repeats over the cloth.
  function openGrid(slot) {
    const s = look.slots[slot]
    const bits = Array.from({ length: 64 }, (_, i) => !!(parseInt(look.own.slice(Math.floor(i / 8) * 2, Math.floor(i / 8) * 2 + 2), 16) & (128 >> (i % 8))))
    if (!bits.some(Boolean)) for (const i of [9, 10, 13, 14, 16, 17, 18, 19, 20, 21, 22, 23, 25, 26, 27, 28, 29, 30, 34, 35, 36, 37, 43, 44]) bits[i] = true // a heart to start from
    const box = $('patternOverlay'), grid = $('patternGrid')
    grid.replaceChildren()
    grid.style.background = s.c
    let drawing = null
    const set = (cell, i, on) => { bits[i] = on; cell.style.background = on ? s.c2 : 'transparent' }
    bits.forEach((on, i) => { const cell = el('i'); cell.dataset.i = i; grid.append(cell); set(cell, i, on) })
    const at = (e) => { const c = document.elementFromPoint(e.clientX, e.clientY); return c?.parentElement === grid ? c : null }
    grid.onpointerdown = (e) => { const c = at(e); if (!c) return; drawing = !bits[+c.dataset.i]; set(c, +c.dataset.i, drawing); grid.setPointerCapture(e.pointerId) }
    grid.onpointermove = (e) => { if (drawing === null) return; const c = at(e); if (c) set(c, +c.dataset.i, drawing) }
    grid.onpointerup = grid.onpointercancel = () => { drawing = null }
    $('patternClear').onclick = () => [...grid.children].forEach((c, i) => set(c, i, false))
    $('patternCancel').onclick = () => { box.hidden = true }
    $('patternDone').onclick = () => {
      box.hidden = true
      let hex = ''
      for (let y = 0; y < 8; y++) hex += bits.slice(y * 8, y * 8 + 8).reduce((n, on, x) => n | (on ? 128 >> x : 0), 0).toString(16).padStart(2, '0')
      edit((sl) => { look.own = hex; sl[slot].p = MY_OWN; own(AREAS[slot]) })
    }
    box.hidden = false
  }

  // ---------- Body type, height and weight ----------
  let imperial = /-(US|LR|MM)$/i.test(navigator.language || '')
  try { const u = localStorage.getItem(UNITS_KEY); if (u) imperial = u === 'us' } catch { /* private window */ }
  const feet = (cm) => { const i = Math.round(cm / 2.54); return `${Math.floor(i / 12)}'${i % 12}"` }
  const buildNow = () => ({ ...(look?.build || PLAIN_BUILD) })
  const samePlain = (b) => b.t === PLAIN_BUILD.t && b.h === PLAIN_BUILD.h && b.w === PLAIN_BUILD.w
  // Each slider step is one inch or cm, one pound or kg: what the label says.
  const UNITS = {
    h: { name: 'Height', us: { to: (cm) => Math.round(cm / 2.54), from: (i) => i * 2.54, text: feet, min: 48, max: 84 }, metric: { to: (cm) => cm, from: (cm) => cm, text: (cm) => cm + ' cm', min: BUILD_LIMITS.h[0], max: BUILD_LIMITS.h[1] } },
    w: { name: 'Weight', us: { to: (lb) => lb, from: (lb) => lb, text: (lb) => lb + ' lb', min: BUILD_LIMITS.w[0], max: BUILD_LIMITS.w[1] }, metric: { to: (lb) => Math.round(lb * 0.45359), from: (kg) => kg / 0.45359, text: (lb) => Math.round(lb * 0.45359) + ' kg', min: 32, max: 181 } },
  }
  let sliding = null // the build while a slider is held, before it's kept
  let slideFrame = 0
  // Only the hidden strip changes, never the picture: a drawing stays as it is.
  function keepBuild(b) {
    sliding = null
    cancelAnimationFrame(slideFrame)
    b = cleanBuild(b)
    const now = buildNow()
    if (b.t === now.t && b.h === now.h && b.w === now.w) { doll.dress(look, app.slim()); return showBuild() }
    app.pushUndo()
    if (!look) look = { owned: {}, own: '0000000000000000', slots: {} }
    if (samePlain(b)) delete look.build; else look.build = b
    lastSig = signature()
    lastSize = app.size()
    stampLook(app.ctx, app.res(), look)
    app.syncAfterEdit()
    app.scheduleSave()
  }
  function previewBuild(b) {
    sliding = cleanBuild(b)
    showBuild()
    cancelAnimationFrame(slideFrame)
    slideFrame = requestAnimationFrame(() => { if (sliding) doll.dress({ own: '', slots: {}, ...look, build: sliding }, app.slim()) })
  }
  const buildUi = {}
  function drawBuild() {
    const grid = section('Body type')
    grid.classList.add('cl-builds')
    BUILDS.forEach((T, t) => {
      const c = card(T.name, picture('build:' + t, { build: { t, h: PLAIN_BUILD.h, w: typicalWeight(t, PLAIN_BUILD.h) }, slots: BODY_SLOTS }, VIEWS.build), () => {
        const h = buildNow().h
        keepBuild({ t, h, w: typicalWeight(t, h) })
        if (!calm()) spin = 1
      })
      c.dataset.build = t
      grid.append(c)
    })
    const box = section('Height and weight')
    box.className = 'cl-build'
    for (const key of ['h', 'w']) {
      const row = el('label', 'cl-slide'), out = el('output'), input = el('input')
      input.type = 'range'
      input.step = 1
      input.dataset.key = key
      input.setAttribute('aria-label', UNITS[key].name)
      const read = () => ({ ...(sliding || buildNow()), [key]: Math.round(UNITS[key][imperial ? 'us' : 'metric'].from(+input.value)) })
      input.addEventListener('input', () => previewBuild(read()))
      input.addEventListener('change', () => keepBuild(read()))
      row.append(el('span', '', UNITS[key].name), input, out)
      box.append(row)
      buildUi[key] = { input, out }
    }
    const units = el('div', 'cl-units')
    units.setAttribute('role', 'group')
    units.setAttribute('aria-label', 'Units')
    for (const [us, name] of [[true, 'ft / lb'], [false, 'cm / kg']]) {
      const b = button('tbtn', name, () => {
        imperial = us
        try { localStorage.setItem(UNITS_KEY, us ? 'us' : 'metric') } catch { /* private window */ }
        showBuild()
      })
      b.dataset.us = us ? '1' : ''
      units.append(b)
    }
    units.append(button('tbtn', 'Reset', () => keepBuild(PLAIN_BUILD)))
    box.append(units)
  }
  function showBuild() {
    if (shelf !== 'body' || !buildUi.h?.input.isConnected) return
    const b = sliding || buildNow()
    for (const c of body.querySelectorAll('[data-build]')) { const on = +c.dataset.build === b.t; c.classList.toggle('worn', on); c.setAttribute('aria-pressed', on ? 'true' : 'false') }
    for (const key of ['h', 'w']) {
      const u = UNITS[key][imperial ? 'us' : 'metric'], { input, out } = buildUi[key]
      input.min = u.min
      input.max = u.max
      if (!sliding) input.value = u.to(b[key])
      out.textContent = u.text(b[key])
      input.setAttribute('aria-valuetext', out.textContent)
    }
    for (const x of body.querySelectorAll('.cl-units [data-us]')) { const on = !!x.dataset.us === imperial; x.classList.toggle('active', on); x.setAttribute('aria-pressed', on ? 'true' : 'false') }
  }

  // ---------- Outfits you saved ----------
  function loadOutfits() { try { const l = JSON.parse(localStorage.getItem(OUTFITS_KEY) || '[]'); return Array.isArray(l) ? l.filter((o) => o?.look?.slots) : [] } catch { return [] } }
  function keepOutfits(list) { try { localStorage.setItem(OUTFITS_KEY, JSON.stringify(list)); return true } catch { return false } }
  function saveOutfit() {
    if (!look) return toast('Put something on first.')
    const list = loadOutfits()
    if (list.length >= MAX_OUTFITS) return toast('Your closet is full. Remove an outfit first.')
    list.unshift({ at: Date.now(), look: { own: look.own, slots: copy(look.slots) } })
    toast(keepOutfits(list) ? 'Saved in Mine.' : 'This device has no room left to save it.')
    drawPanel()
  }
  function drawOutfits() {
    const list = loadOutfits()
    const grid = section('My outfits')
    grid.classList.add('big')
    if (!list.length) { grid.replaceWith(el('p', 'cl-hint', 'Nothing saved yet. Dress up, then press Save outfit.')); return }
    list.forEach((o, i) => {
      const wrap = el('div', 'cl-mine')
      const c = card('Outfit ' + (list.length - i), picture('mine:' + o.at, { own: o.look.own, slots: { body: { id: 1, c: '#ffddcc', c2: '#000000', p: 0 }, ...o.look.slots } }, VIEWS.look), () => {
        wearLook(o.look.slots.body ? o.look.slots : fullLook({ slots: o.look.slots }))
        if (o.look.own && o.look.own !== look.own) edit(() => { look.own = o.look.own }, { undo: false })
      })
      const x = button('cl-x', '\u00d7', () => {
        // Two taps, so one slip can't throw an outfit away.
        if (!x.classList.contains('sure')) { x.classList.add('sure'); x.textContent = 'Remove?'; setTimeout(() => { x.classList.remove('sure'); x.textContent = '\u00d7' }, 2500); return }
        keepOutfits(loadOutfits().filter((q) => q.at !== o.at))
        drawPanel()
      })
      x.setAttribute('aria-label', 'Remove this outfit')
      wrap.append(c, x)
      grid.append(wrap)
    })
  }

  // ---------- Little extras ----------
  let toastTimer = 0
  function toast(text) {
    const t = $('closetToast')
    t.textContent = text
    t.classList.add('show')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => t.classList.remove('show'), 1900)
  }
  // A few hearts and stars pop round the character.
  function sparkle(n = 12) {
    if (calm() || !root.offsetParent) return
    const box = $('sparkles')
    for (let i = 0; i < n; i++) {
      const p = el('i', i % 3 ? 'star' : 'heart')
      const a = Math.random() * Math.PI * 2, r = 22 + Math.random() * 24
      p.style.cssText = `left:${50 + Math.cos(a) * r * 0.6}%;top:${50 + Math.sin(a) * r}%;--dx:${Math.cos(a) * 34}px;--dy:${Math.sin(a) * 34 - 22}px;--s:${0.6 + Math.random() * 0.9};animation-delay:${Math.random() * 0.15}s;color:${pickOne(['#ff5599', '#ffcc33', '#ffffff', '#cc99ff', '#77ddee'])}`
      box.append(p)
      setTimeout(() => p.remove(), 1100)
    }
  }

  // Brighter than the painting light, so pinks look pink.
  const lights = scene.children.filter((o) => o.isLight).map((l) => [l, l.intensity])
  const brighten = () => { for (const [l, was] of lights) l.intensity = mode === 'draw' ? was : was * (l.isAmbientLight ? 2.3 : 1.5) }

  // A soft round rug under the feet, only while dressing up.
  const rug = new THREE.Mesh(new THREE.CircleGeometry(12.5, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.28, depthWrite: false }))
  rug.rotation.x = -Math.PI / 2
  rug.position.y = -2.05
  scene.add(rug)

  // Somebody tall: the camera backs off, however it was turned or zoomed.
  let framed = 1
  function reframe() {
    const v = mode === 'draw' ? 1 : doll.view()
    if (v === framed) return
    const { position } = app.camera, { target } = app.controls, k = v / framed
    position.sub(target).multiplyScalar(k)
    position.add(target.multiplyScalar(k))
    framed = v
  }

  function setMode(next, { keep = true } = {}) {
    mode = next
    document.body.dataset.mode = next
    for (const b of document.querySelectorAll('.mode-tabs [data-mode]')) { b.classList.toggle('active', b.dataset.mode === next); b.setAttribute('aria-selected', b.dataset.mode === next ? 'true' : 'false') }
    if (keep) try { localStorage.setItem(MODE_KEY, next === 'draw' ? 'draw' : 'closet') } catch { /* private window */ }
    rug.visible = next === 'closet' || next === 'booth'
    brighten()
    doll.group.rotation.y = 0
    spin = 0
    doll.full = next !== 'draw'
    doll.pose({})
    show.entered(next)
    reframe()
    if (next === 'draw') { doll.clothes.visible = $('part-clothes').classList.contains('active'); app.modeChanged() } else {
      doll.clothes.visible = true
      app.modeChanged()
      emptySlot = !look && isBlank()
      if (look) app.showOuter()
      drawPanel()
    }
  }

  const REST = { armR: [0, 0, 0.1], armL: [0, 0, -0.1] }
  function wide() { const s = look?.slots; return s?.dress && [1, 2].includes(s.dress.id) ? 0.34 : s?.dress || [5, 10].includes(s?.bottom?.id) ? 0.22 : 0.1 }
  let time = 0
  // Every frame, before the stage is drawn.
  function tick(dt) {
    if (mode === 'draw') return
    if (emptySlot) firstLook()
    reframe()
    if (queue.length) drawPictures()
    time += dt
    if (show.tick(dt)) return
    const still = calm(), w = wide(), b = still ? 0 : Math.sin(time * 1.9)
    REST.armR[2] = w + b * 0.02
    REST.armL[2] = -w - b * 0.02
    const holding = look?.slots.hand
    REST.armL[0] = holding ? -0.35 : 0
    REST.head = [b * 0.012, 0, still ? 0 : Math.sin(time * 0.7) * 0.03]
    REST.y = still ? 0 : (b + 1) * 0.07
    if (spin > 0) {
      spin = Math.max(0, spin - dt / 0.75)
      const e = 1 - spin * spin * (3 - 2 * spin)
      doll.group.rotation.y = e * Math.PI * 2
      REST.y += Math.sin(e * Math.PI) * 1.6
      if (!spin) doll.group.rotation.y = 0
    }
    doll.pose(REST)
  }

  // Tapping the character opens the shelf for what you tapped.
  function tapped(raycaster) {
    if (mode !== 'closet') return
    const hit = raycaster.intersectObject(doll.group, true).find((h) => h.object.visible)
    if (!hit) return
    const o = hit.object.userData, y = (hit.point.y + 2) / doll.tall - 2, s = look?.slots || {}
    if (o.closetPart === 'hat') shelf = 'hats'
    else if (o.closetPart === 'back') shelf = 'wings'
    else if (o.closetPart === 'hand') shelf = 'extras'
    else if (y > 22) shelf = o.closetAt || y > 28.5 || hit.point.z < 2 ? 'hair' : 'face'
    else if (y < 1.5) shelf = 'shoes'
    else if (s.dress) shelf = 'dresses'
    else shelf = y > 12 ? 'tops' : 'bottoms'
    drawPanel()
  }

  // ---------- Buttons ----------
  for (const sh of SHELVES) {
    const b = button('cl-shelf', '', () => { shelf = sh.key; drawPanel() })
    b.dataset.shelf = sh.key
    b.setAttribute('role', 'tab')
    const l = LOOKS[sh.key === 'mine' ? 5 : 0]
    b.append(sh.key === 'body' ? picture('build:0', { slots: BODY_SLOTS }, VIEWS.build) : sh.pic ? itemPicture(sh.pic[0], itemOf(...sh.pic)) : picture('look:' + l.name, { slots: { body: { id: 1, c: SKINS[1 + (LOOKS.indexOf(l) * 3) % 7], c2: '#000000', p: 0 }, ...l.slots } }, VIEWS.look), el('span', '', sh.name))
    rail.append(b)
  }
  const startOver = () => { edit(() => { look = { owned: Object.fromEntries(ALL_AREAS.map((a) => [a, true])), own: look?.own || '0000000000000000', ...(look?.build ? { build: look.build } : {}), slots: { body: look.slots.body || { id: 1, c: '#ffccaa', c2: '#000000', p: 0 }, eyes: look.slots.eyes || { id: 1, c: '#5599dd', c2: '#99ddff', p: 0 }, mouth: look.slots.mouth || { id: 1, c: '#dd6677', c2: '#dd6677', p: 0 }, ...(look.slots.hair ? { hair: look.slots.hair, bangs: look.slots.bangs } : {}) } } }) }
  foot.append(
    button('tbtn', 'Surprise me', surprise),
    button('tbtn', 'Take it all off', startOver),
    button('tbtn', 'Save outfit', saveOutfit),
    button('tbtn', 'Post to Gallery', () => $('postToGalleryBtn').click()),
    button('tbtn primary', 'Wear it in Tazbot.io', () => $('sendToGayzBtn').click()),
  )
  if (window.parent === window) foot.children[3].hidden = true
  // Little room (a phone, or the game's own panel): choosing something slides
  // the tabs out of the way, so the character and the closet are both in view.
  root.addEventListener('click', () => {
    const page = document.documentElement, stage = document.querySelector('.stage').getBoundingClientRect()
    if (page.scrollHeight - innerHeight > 40 && Math.abs(stage.top) > 24) scrollBy({ top: stage.top - 4, behavior: calm() ? 'auto' : 'smooth' })
  })
  for (const b of document.querySelectorAll('.mode-tabs [data-mode]')) b.addEventListener('click', () => setMode(b.dataset.mode))
  $('part-clothes').addEventListener('click', (e) => { e.currentTarget.classList.toggle('active'); doll.clothes.visible = e.currentTarget.classList.contains('active') })

  const show = startShow({
    ...app, doll, setMode, toast, sparkle, calm, getLook: () => look, onChange: (fn) => listeners.push(fn),
    openShelf: (k) => { shelf = k; drawPanel() },
  })
  let first = 'closet'
  try { if (localStorage.getItem(MODE_KEY) === 'draw') first = 'draw' } catch { /* private window */ }
  // Only the tabs: the skin itself loads right after this.
  mode = first
  doll.full = first !== 'draw'
  document.body.dataset.mode = first
  for (const b of document.querySelectorAll('.mode-tabs [data-mode]')) b.classList.toggle('active', b.dataset.mode === first)
  rug.visible = first === 'closet'
  brighten()
  // A step back: tall hats, big wings and wide gowns fit in the picture.
  if (first === 'closet') { app.camera.position.set(0, 23, 66); app.controls.target.set(0, 15.2, 0) }

  // For tests.
  window.__closet = { look: () => look, wear: (slot, id) => wear(slot, itemOf(slot, id)), recolor, keepBuild, wearLook: (n) => wearLook(fullLook(LOOKS.find((l) => l.name === n))), surprise, setMode, show, pending: () => queue.length, doll, camera: app.camera, controls: app.controls }

  return { synced, load: () => { loaded = true }, rearm, smartEdit, shiftColors, tick, tapped, mode: () => mode }
}
