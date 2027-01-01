// The Geode Table at camp (2026-12-07, the eighteenth idea list #3).
// Owned by BuildCamp (`camp.geodes`), only in Play. Each player's own;
// nothing goes online. Never a light.
//
// - A stone table with a hammer and a cracked geode on it, squeezed in on
//   one free block like the Morse Radio (the camp is full).
// - Use it: a pop-up (CampScreen.js) - how many geodes you carry, a big
//   "Crack one!" button (or Space), the gem that came out with its real
//   fact, and the Gem Book (every gem; found ones in colour with how
//   many; tap one to read its fact again).
// - Geodes come from mining underground (Geodes.js digForGeode).
// Fixed sizes, so the pop-up never grows or shrinks.
import * as THREE from 'three'
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { findCampSpot, makeLabel, spotCenter, openCampBlock } from './CampTrophies.js'
import { openScreen } from './CampScreen.js'
import { GEMS, GEM_BY_ID, GEODE_KEY, NEW_COINS, DUP_COINS, MAX_HELD, loadGeodes, crackGeode, digForGeode, gemName, geodeSvg, gemsFound } from './Geodes.js'
import { glueStill } from './GlueStill.js'

const USE_R = 1.8
const CRACK_MS = 450 // the shake before the halves open

const sfx = (id) => { try { audioEngine.playSpecial?.(id) } catch { /* no audio */ } }

export class CampGeodes {
  constructor(camp) {
    this.camp = camp
    this.group = null
    this.spot = null
    this.last = null
  }

  get s() {
    return this.camp.s
  }

  get B() {
    return this.camp.B
  }

  build(avoid = []) {
    if (this.group) return
    const s = this.s
    if (s.party || s.td || s.escape) return
    const roomy = avoid.map((o) => (o.wide <= 2 ? { ...o, wide: 5 } : o))
    const closer = (w) => avoid.map((o) => (o.wide <= 3 ? { ...o, wide: w } : o))
    this.spot = findCampSpot(this.camp, 1, 1, roomy) || openCampBlock(this.camp, avoid) || openCampBlock(this.camp, closer(5)) || openCampBlock(this.camp, closer(4)) || openCampBlock(this.camp, closer(3))
    // The camp is full: squeeze in a bit closer to the other stations.
    if (!this.spot) this.spot = openCampBlock(this.camp, closer(2), 3) || openCampBlock(this.camp, closer(2), 2.5) || openCampBlock(this.camp, closer(1), 2) || openCampBlock(this.camp, closer(1), 1.8) || openCampBlock(this.camp, closer(1), 1.6) || openCampBlock(this.camp, closer(1), 1.4) || openCampBlock(this.camp, closer(1), 1.2)
    if (!this.spot) return
    const B = this.B
    const g = new THREE.Group()
    const stone = new THREE.MeshLambertMaterial({ color: 0x8a8680 })
    const darkStone = new THREE.MeshLambertMaterial({ color: 0x6a665f })
    const wood = new THREE.MeshLambertMaterial({ color: 0x7a4e2a })
    const metal = new THREE.MeshLambertMaterial({ color: 0x9a9a9a })
    const crystal = new THREE.MeshLambertMaterial({ color: 0x9a5ad0, emissive: 0x2a0c40 })
    // A stone slab on a stone block.
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.5 * B, 0.62 * B, 0.4 * B), darkStone)
    base.position.set(0, 0.31 * B, 0)
    g.add(base)
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.86 * B, 0.1 * B, 0.6 * B), stone)
    top.position.set(0, 0.67 * B, 0)
    g.add(top)
    // Two halves of a cracked geode, purple inside, facing up.
    for (const x of [-0.2, 0.06]) {
      const half = new THREE.Mesh(new THREE.BoxGeometry(0.22 * B, 0.1 * B, 0.22 * B), stone)
      half.position.set(x * B, 0.77 * B, 0)
      g.add(half)
      const inner = new THREE.Mesh(new THREE.BoxGeometry(0.15 * B, 0.02 * B, 0.15 * B), crystal)
      inner.position.set(x * B, 0.83 * B, 0)
      g.add(inner)
      for (const [dx, dz] of [[-0.03, -0.03], [0.03, 0.02], [0, 0.04]]) {
        const spike = new THREE.Mesh(new THREE.BoxGeometry(0.03 * B, 0.07 * B, 0.03 * B), crystal)
        spike.position.set((x + dx) * B, 0.86 * B, dz * B)
        g.add(spike)
      }
    }
    // A whole geode waiting its turn, and a little hammer.
    const whole = new THREE.Mesh(new THREE.BoxGeometry(0.16 * B, 0.15 * B, 0.16 * B), darkStone)
    whole.position.set(0.3 * B, 0.795 * B, -0.14 * B)
    g.add(whole)
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.3 * B, 0.03 * B, 0.03 * B), wood)
    handle.position.set(0.24 * B, 0.735 * B, 0.18 * B)
    handle.rotation.y = 0.35
    g.add(handle)
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.05 * B, 0.06 * B, 0.12 * B), metal)
    head.position.set(0.37 * B, 0.75 * B, 0.13 * B)
    head.rotation.y = 0.35
    g.add(head)
    const sign = makeLabel(t('gdSign'), 384, 44, '#e3c8ff')
    sign.scale.set(1.1 * B, 0.25 * B, 1)
    sign.position.set(0, 1.5 * B, 0)
    g.add(sign)
    const mid = spotCenter(this.spot)
    g.position.set(mid.x * B, 0, mid.z * B)
    g.rotation.y = this.spot.rot
    this.camp.bm.scene.add(g)
    this.group = g
    glueStill(this, g)
  }

  update() {}

  near() {
    if (!this.group) return false
    const p = this.camp.bm.tryMode.pos
    const m = spotCenter(this.spot)
    const dx = m.x - p.x
    const dz = m.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > USE_R || p.y > 3) return false
    if (d < 0.8) return true
    const yaw = this.camp.bm._yaw
    return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d > 0.5
  }

  prompt() {
    const n = loadGeodes().held
    return n ? t('gdPrompt', { n }) : t('gdPromptNone')
  }

  // The Use key (BuildCamp.use). -> true if it was the table.
  use() {
    if (!this.near()) return false
    this.last = openGeodeTable(this.s)
    return true
  }

  dispose() {
    if (!this.group) return
    this.group.removeFromParent()
    this.group.traverse((o) => {
      if (!o.isMesh && !o.isSprite) return
      o.geometry?.dispose?.()
      for (const m of [].concat(o.material)) {
        m.map?.dispose?.()
        m.dispose()
      }
    })
    this.group = null
    this.spot = null
  }
}

// The pop-up. Returns its state (M) so tests can drive it:
// M.crack(rand) -> the result, M.show(id), M.got, M.sel.
export function openGeodeTable(s) {
  const M = { got: null, sel: null, timer: 0 }
  const el = {}
  const render = () => {
    if (!el.count) return
    const v = loadGeodes()
    el.count.textContent = t('gdHeld', { n: v.held })
    el.btn.disabled = v.held < 1 || !!M.timer
    const g = M.got
    const show = M.sel || g?.id
    el.pic.innerHTML = geodeSvg(M.timer ? null : show)
    el.pic.classList.toggle('shake', !!M.timer)
    if (M.timer) {
      el.result.textContent = t('gdCracking')
      el.fact.textContent = ''
    } else if (show) {
      el.result.textContent = g && !M.sel ? (g.isNew ? t('gdNew', { gem: gemName(g.id), n: g.coins }) : t('gdAgain', { gem: gemName(g.id), n: g.coins })) : gemName(show)
      el.fact.textContent = t(`gdFact_${show}`)
    } else {
      el.result.textContent = v.held ? t('gdReady') : t('gdNone')
      el.fact.textContent = t('gdHow')
    }
    el.result.classList.toggle('won', !!(g?.isNew && !M.sel && !M.timer))
    el.book.querySelector('.gd-book-title').textContent = t('gdBook', { n: gemsFound(v), total: GEMS.length })
    for (const b of el.book.querySelectorAll('[data-gem]')) {
      const id = b.dataset.gem
      const c = v.found[id] || 0
      b.disabled = !c
      b.classList.toggle('sel', id === show)
      b.style.setProperty('--gem', c ? GEM_BY_ID.get(id).color : '#555')
      b.querySelector('.gd-name').textContent = c ? gemName(id) : '?'
      b.querySelector('.gd-n').textContent = c ? `×${c}` : ''
    }
  }
  M.crack = (rand = Math.random) => {
    if (M.timer) return null
    const r = crackGeode(rand)
    if (!r) return null
    M.got = r
    M.sel = null
    if (s?.active) {
      s._earn?.(r.coins, 'minigames')
      s._renderHud?.()
    } else r.coins = 0
    if (r.all) s?.bm?.game?.achievements?.unlock?.('rock_hound')
    sfx('detectorFound')
    M.timer = setTimeout(() => {
      M.timer = 0
      if (r.isNew) sfx('chime')
      render()
    }, CRACK_MS)
    render()
    return r
  }
  M.show = (id) => {
    if (!loadGeodes().found[id]) return
    M.sel = id
    render()
  }
  const onKey = (e, down) => {
    if (down && e.code === 'Space' && !e.repeat) M.crack()
  }
  M.state = openScreen(s, {
    title: t('gdTitle'),
    onKey,
    onClose: () => {
      clearTimeout(M.timer)
      M.timer = 0
    },
    build(body) {
      el.count = document.createElement('p')
      el.count.className = 'camp-screen-note gd-count'
      el.pic = document.createElement('div')
      el.pic.className = 'gd-big'
      el.result = document.createElement('b')
      el.result.className = 'gd-result'
      el.fact = document.createElement('p')
      el.fact.className = 'camp-screen-note gd-fact'
      el.btn = document.createElement('button')
      el.btn.type = 'button'
      el.btn.className = 'gd-crack'
      el.btn.textContent = t('gdCrack')
      el.btn.addEventListener('click', () => M.crack())
      el.book = document.createElement('div')
      el.book.className = 'gd-book'
      el.book.innerHTML = `<b class="gd-book-title"></b><div class="gd-grid">${GEMS.map((g) => `<button type="button" data-gem="${g.id}"><i class="gd-dot"></i><span class="gd-name"></span><small class="gd-n"></small></button>`).join('')}</div>`
      el.book.addEventListener('click', (e) => {
        const id = e.target.closest('[data-gem]')?.dataset.gem
        if (id) M.show(id)
      })
      const coins = document.createElement('p')
      coins.className = 'camp-screen-note'
      coins.textContent = t('gdCoins', { n: NEW_COINS, d: DUP_COINS })
      body.append(el.count, el.pic, el.result, el.fact, el.btn, el.book, coins)
      render()
    },
  })
  return M
}

// For tests driving the built game (`camp.geodes.lib`).
CampGeodes.prototype.lib = { GEMS, GEODE_KEY, NEW_COINS, DUP_COINS, MAX_HELD, loadGeodes, crackGeode, digForGeode, openGeodeTable }
