// Clan HQ (2026-12-03, third 12-02 idea list #7). One shared base per
// clan that every member can build and decorate:
//
// - The build: clanHq/{clanId} holds a Map Editor map (same save string
//   as Share Map). My Clan > Open Clan HQ loads it into the Shared Map
//   slot (sharedInfo.hq = clanId). Any member can build there and press
//   Save to Clan HQ in the Map Editor menu; it can also save one of your
//   own slots over the HQ. Last save wins - if someone else saved after
//   you opened it, you're asked first (editedBy says who).
// - The banner: colour, pattern, emblem and emblem colour, picked by the
//   owner or an elder (the rules check that too). Drawn on a canvas in
//   My Clan and flown on a pole next to the HQ's Player Start.
// - The trophy wall: TROPHIES are earned from the clan's stats (members,
//   this month's XP, Clan War points, the HQ build itself, the banner).
//   Once earned they're kept in the doc's `tr` list, so a new month
//   doesn't take them away. Shown in My Clan and as cups on a shelf in
//   the HQ.
//
// Every number here is a guess.
import * as THREE from 'three'
import * as CloudSync from './CloudSync.js'
import { t } from './i18n.js'
import { BLOCK_SIZE } from './BlockShapes.js'
import { SHARED_SLOT, MAP3_SLOT, SHARED_INFO_KEY } from './BuildSaves.js'

export const HQ_MAX_DATA = 900000
export const HQ_BIG_BLOCKS = 1000
export const COLORS = ['#b3262d', '#e8742a', '#f2c230', '#2f7d32', '#1f9e8f', '#1f4f9e', '#5c2d91', '#d14f9c', '#f2f2f2', '#1b1b1b']
export const PATTERNS = ['plain', 'band', 'pale', 'cross', 'diagonal', 'chevron']
export const EMBLEMS = ['skull', 'star', 'heart', 'crown', 'bolt', 'paw']
export const DEFAULT_BANNER = { bg: 0, p: 1, e: 0, ec: 8 }

// tier 0 bronze, 1 silver, 2 gold. need(s): s = { members, monthXp,
// weekPts, monthPts (hundredths, like ClanWar), hqBlocks, banner }.
export const TROPHIES = [
  { id: 'hq', tier: 0, need: (s) => s.hqBlocks > 0 },
  { id: 'banner', tier: 0, need: (s) => !!s.banner },
  { id: 'crew5', tier: 0, need: (s) => s.members >= 5 },
  { id: 'xp10k', tier: 0, need: (s) => s.monthXp >= 10000 },
  { id: 'war100', tier: 0, need: (s) => s.weekPts >= 10000 },
  { id: 'hqBig', tier: 1, need: (s) => s.hqBlocks >= HQ_BIG_BLOCKS },
  { id: 'crew10', tier: 1, need: (s) => s.members >= 10 },
  { id: 'xp50k', tier: 1, need: (s) => s.monthXp >= 50000 },
  { id: 'war1000', tier: 2, need: (s) => s.monthPts >= 100000 },
  { id: 'crew25', tier: 2, need: (s) => s.members >= 25 },
  { id: 'xp250k', tier: 2, need: (s) => s.monthXp >= 250000 },
]
const TROPHY_IDS = new Set(TROPHIES.map((x) => x.id))
const TIER_COLORS = ['#b8733a', '#c9ccd1', '#f2c230']

function api(game) {
  return game?.__clanHqBackendForTests || CloudSync
}

function nick(game) {
  return String(game?.settings?.nickname || 'Survivor').slice(0, 24) || 'Survivor'
}

function int(v, max) {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null
}

// Banners come from the database (or localStorage): untrusted.
export function fixBanner(b) {
  if (!b || typeof b !== 'object') return null
  const bg = int(b.bg, COLORS.length - 1)
  const p = int(b.p, PATTERNS.length - 1)
  const e = int(b.e, EMBLEMS.length - 1)
  const ec = int(b.ec, COLORS.length - 1)
  if (bg === null || p === null || e === null || ec === null) return null
  return { bg, p, e, ec }
}

export function fixTrophies(list) {
  return Array.isArray(list) ? [...new Set(list.filter((id) => TROPHY_IDS.has(id)))] : []
}

// What the clan has earned right now (not counting ones kept from before).
export function earnedNow(s) {
  return TROPHIES.filter((x) => x.need(s)).map((x) => x.id)
}

// --- the banner picture ---

function emblemPath(ctx, kind, cx, cy, r) {
  ctx.beginPath()
  if (kind === 'star') {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      const rr = i % 2 ? r * 0.45 : r
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)
    }
    ctx.closePath()
  } else if (kind === 'heart') {
    ctx.moveTo(cx, cy + r * 0.9)
    ctx.bezierCurveTo(cx - r * 1.4, cy - r * 0.1, cx - r * 0.7, cy - r * 1.1, cx, cy - r * 0.4)
    ctx.bezierCurveTo(cx + r * 0.7, cy - r * 1.1, cx + r * 1.4, cy - r * 0.1, cx, cy + r * 0.9)
  } else if (kind === 'crown') {
    ctx.moveTo(cx - r, cy + r * 0.6)
    ctx.lineTo(cx - r, cy - r * 0.6)
    ctx.lineTo(cx - r * 0.5, cy)
    ctx.lineTo(cx, cy - r * 0.8)
    ctx.lineTo(cx + r * 0.5, cy)
    ctx.lineTo(cx + r, cy - r * 0.6)
    ctx.lineTo(cx + r, cy + r * 0.6)
    ctx.closePath()
  } else if (kind === 'bolt') {
    ctx.moveTo(cx + r * 0.2, cy - r)
    ctx.lineTo(cx - r * 0.6, cy + r * 0.15)
    ctx.lineTo(cx - r * 0.05, cy + r * 0.15)
    ctx.lineTo(cx - r * 0.3, cy + r)
    ctx.lineTo(cx + r * 0.6, cy - r * 0.2)
    ctx.lineTo(cx + r * 0.05, cy - r * 0.2)
    ctx.closePath()
  } else if (kind === 'paw') {
    ctx.ellipse(cx, cy + r * 0.35, r * 0.5, r * 0.42, 0, 0, Math.PI * 2)
    for (const [dx, dy] of [[-0.62, -0.2], [-0.24, -0.62], [0.24, -0.62], [0.62, -0.2]]) {
      ctx.moveTo(cx + dx * r + r * 0.2, cy + dy * r)
      ctx.ellipse(cx + dx * r, cy + dy * r, r * 0.2, r * 0.25, 0, 0, Math.PI * 2)
    }
  } else {
    // skull: round head + jaw, eyes cut out after the fill
    ctx.arc(cx, cy - r * 0.15, r * 0.8, 0, Math.PI * 2)
    ctx.rect(cx - r * 0.45, cy + r * 0.3, r * 0.9, r * 0.6)
  }
}

// Draws the banner (a hanging cloth with a V cut at the bottom) filling
// the canvas. Also used for the 3D flag's texture.
export function drawBanner(canvas, banner) {
  const b = fixBanner(banner) || DEFAULT_BANNER
  const ctx = canvas.getContext('2d')
  const w = canvas.width
  const h = canvas.height
  const bg = COLORS[b.bg]
  const fg = COLORS[b.ec]
  ctx.clearRect(0, 0, w, h)
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(w, 0)
  ctx.lineTo(w, h)
  ctx.lineTo(w / 2, h * 0.8)
  ctx.lineTo(0, h)
  ctx.closePath()
  ctx.fillStyle = bg
  ctx.fill()
  ctx.clip()
  // Pattern in a softer mix of the emblem colour.
  ctx.fillStyle = fg
  ctx.globalAlpha = 0.45
  const p = PATTERNS[b.p]
  if (p === 'band') ctx.fillRect(0, h * 0.12, w, h * 0.14)
  else if (p === 'pale') ctx.fillRect(w * 0.38, 0, w * 0.24, h)
  else if (p === 'cross') {
    ctx.fillRect(w * 0.42, 0, w * 0.16, h)
    ctx.fillRect(0, h * 0.4, w, h * 0.12)
  } else if (p === 'diagonal') {
    ctx.beginPath()
    ctx.moveTo(0, h * 0.15)
    ctx.lineTo(w * 0.2, 0)
    ctx.lineTo(w, h * 0.65)
    ctx.lineTo(w, h * 0.85)
    ctx.closePath()
    ctx.fill()
  } else if (p === 'chevron') {
    ctx.beginPath()
    ctx.moveTo(0, h * 0.55)
    ctx.lineTo(w / 2, h * 0.3)
    ctx.lineTo(w, h * 0.55)
    ctx.lineTo(w, h * 0.7)
    ctx.lineTo(w / 2, h * 0.45)
    ctx.lineTo(0, h * 0.7)
    ctx.closePath()
    ctx.fill()
  }
  ctx.globalAlpha = 1
  // Emblem with a dark outline so it reads on any colour.
  const kind = EMBLEMS[b.e]
  const cx = w / 2
  const cy = h * 0.4
  const r = w * 0.26
  emblemPath(ctx, kind, cx, cy, r)
  ctx.fillStyle = fg
  ctx.fill(kind === 'paw' ? 'evenodd' : 'nonzero')
  ctx.lineWidth = Math.max(1.5, w / 48)
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'
  ctx.stroke()
  if (kind === 'skull') {
    ctx.fillStyle = bg
    for (const dx of [-0.32, 0.32]) {
      ctx.beginPath()
      ctx.arc(cx + dx * r, cy - r * 0.1, r * 0.2, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillRect(cx - r * 0.25, cy + r * 0.55, r * 0.12, r * 0.35)
    ctx.fillRect(cx + r * 0.13, cy + r * 0.55, r * 0.12, r * 0.35)
  }
  ctx.restore()
  // Rod across the top.
  ctx.fillStyle = '#6b4a2b'
  ctx.fillRect(0, 0, w, Math.max(3, h * 0.04))
}

// --- My Clan's Clan HQ card ---

function $(id) {
  return document.getElementById(id)
}

function trophyHtml(owned) {
  return TROPHIES.map((x) => {
    const has = owned.includes(x.id)
    return `<div class="clan-hq-trophy${has ? ' earned' : ''}" data-trophy="${x.id}" title="${t(`hqTrophyHint_${x.id}`)}">`
      + `<span class="clan-hq-cup" style="--cup:${TIER_COLORS[x.tier]}"></span>`
      + `<span class="clan-hq-trophy-name">${t(`hqTrophy_${x.id}`)}</span></div>`
  }).join('')
}

function swatchRow(kind, list, value) {
  return list.map((c, i) => kind === 'p' || kind === 'e'
    ? `<button type="button" class="clan-hq-pick${i === value ? ' active' : ''}" data-k="${kind}" data-v="${i}">${t(kind === 'p' ? `hqPattern_${c}` : `hqEmblem_${c}`)}</button>`
    : `<button type="button" class="clan-hq-swatch${i === value ? ' active' : ''}" data-k="${kind}" data-v="${i}" style="background:${c}" aria-label="${c}"></button>`).join('')
}

function renderBannerEditor(game) {
  const box = $('clan-hq-banner-editor')
  const d = game._hqBannerDraft
  if (!box || !d) return
  box.innerHTML = `<p class="clan-hq-label">${t('hqBannerColor')}</p><div class="clan-hq-row">${swatchRow('bg', COLORS, d.bg)}</div>`
    + `<p class="clan-hq-label">${t('hqBannerPattern')}</p><div class="clan-hq-row">${swatchRow('p', PATTERNS, d.p)}</div>`
    + `<p class="clan-hq-label">${t('hqBannerEmblem')}</p><div class="clan-hq-row">${swatchRow('e', EMBLEMS, d.e)}</div>`
    + `<p class="clan-hq-label">${t('hqBannerEmblemColor')}</p><div class="clan-hq-row">${swatchRow('ec', COLORS, d.ec)}</div>`
    + `<div class="clan-hq-row"><button type="button" id="clan-hq-banner-save" class="mini-action-btn">${t('hqBannerSave')}</button>`
    + `<button type="button" id="clan-hq-banner-cancel" class="mini-action-btn">${t('hqBannerCancel')}</button></div>`
  const canvas = $('clan-hq-banner')
  if (canvas) drawBanner(canvas, d)
}

// Fills the card. info = { clanId, clanName, canManage, members, stats }.
// Reads clanHq/{clanId} once, adds newly earned trophies to it.
export async function renderClanHqCard(game, info) {
  const card = $('clan-hq-card')
  if (!card) return
  const { clanId } = info
  let hq
  try {
    hq = await api(game).fetchClanHq(clanId)
  } catch {
    hq = null
  }
  if (game.settings.clanId !== clanId) return
  hq = hq || {}
  const banner = fixBanner(hq.banner)
  const blocks = int(hq.blockCount, 200000) || 0
  const stats = info.stats || {}
  const kept = fixTrophies(hq.tr)
  const now = earnedNow({
    members: info.members || 0,
    monthXp: Number(stats.monthXp) || 0,
    weekPts: Number(stats.weekPts) || 0,
    monthPts: Number(stats.monthPts) || 0,
    hqBlocks: typeof hq.data === 'string' ? blocks : 0,
    banner,
  })
  const fresh = now.filter((id) => !kept.includes(id))
  const owned = [...kept, ...fresh]
  if (fresh.length && game._cloudUid) {
    api(game).saveClanHq(clanId, { tr: owned }).catch(() => {})
    game._showHomepageToast?.(t('hqTrophyNew', { name: t(`hqTrophy_${fresh[0]}`) }))
  }
  game._clanHq = { clanId, clanName: info.clanName, hq, banner, owned, canManage: !!info.canManage }
  const canvas = $('clan-hq-banner')
  if (canvas) drawBanner(canvas, banner || DEFAULT_BANNER)
  const status = $('clan-hq-status')
  if (status) {
    status.textContent = typeof hq.data === 'string'
      ? t('hqStatusBuilt', { name: String(hq.editedBy || '?').slice(0, 24), n: blocks.toLocaleString() })
      : t('hqStatusEmpty')
  }
  const bannerBtn = $('clan-hq-banner-btn')
  if (bannerBtn) bannerBtn.style.display = info.canManage ? '' : 'none'
  const editor = $('clan-hq-banner-editor')
  if (editor) editor.hidden = true
  game._hqBannerDraft = null
  const wall = $('clan-hq-trophies')
  if (wall) wall.innerHTML = trophyHtml(owned)
  const count = $('clan-hq-trophy-count')
  if (count) count.textContent = t('hqTrophyCount', { n: owned.length, max: TROPHIES.length })
}

export function bindClanHqCard(game) {
  game._renderClanHqCard = (info) => renderClanHqCard(game, info)
  $('clan-hq-open-btn')?.addEventListener('click', () => openClanHq(game))
  $('clan-hq-banner-btn')?.addEventListener('click', () => {
    const hq = game._clanHq
    if (!hq?.canManage) return
    game._hqBannerDraft = { ...(hq.banner || DEFAULT_BANNER) }
    $('clan-hq-banner-editor').hidden = false
    renderBannerEditor(game)
  })
  $('clan-hq-banner-editor')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('button')
    if (!btn || !game._hqBannerDraft) return
    if (btn.dataset.k) {
      game._hqBannerDraft[btn.dataset.k] = Number(btn.dataset.v)
      renderBannerEditor(game)
    } else if (btn.id === 'clan-hq-banner-cancel') {
      game._hqBannerDraft = null
      $('clan-hq-banner-editor').hidden = true
      drawBanner($('clan-hq-banner'), game._clanHq?.banner || DEFAULT_BANNER)
    } else if (btn.id === 'clan-hq-banner-save') {
      await saveBanner(game, game._hqBannerDraft)
    }
  })
}

export async function saveBanner(game, draft) {
  const hq = game._clanHq
  const banner = fixBanner(draft)
  if (!hq || !banner || !hq.canManage || !game._cloudUid) return false
  try {
    await api(game).saveClanHq(hq.clanId, { banner })
  } catch {
    game._showHomepageToast?.(t('hqSaveFailed'))
    return false
  }
  hq.banner = banner
  game._hqBannerDraft = null
  $('clan-hq-banner-editor').hidden = true
  drawBanner($('clan-hq-banner'), banner)
  // The banner trophy, straight away.
  if (!hq.owned.includes('banner')) {
    hq.owned = [...hq.owned, 'banner']
    api(game).saveClanHq(hq.clanId, { tr: hq.owned }).catch(() => {})
    const wall = $('clan-hq-trophies')
    if (wall) wall.innerHTML = trophyHtml(hq.owned)
  }
  game._showHomepageToast?.(t('hqBannerSaved'))
  return true
}

function rememberShared(bm) {
  try {
    localStorage.setItem(SHARED_INFO_KEY, JSON.stringify(bm.sharedInfo))
  } catch {
    // Only the slot's name is lost.
  }
}

// My Clan > Open Clan HQ: the HQ in the Shared Map slot (an empty plot if
// nobody has built it yet).
export async function openClanHq(game) {
  const toast = (key, vars) => game._showHomepageToast?.(t(key, vars))
  const clanId = game.settings?.clanId
  if (!game._cloudUid || !clanId) return toast('hqSignIn'), false
  if (game._clanHqLoading) return false
  game._clanHqLoading = true
  let hq
  try {
    toast('hqLoading')
    hq = await api(game).fetchClanHq(clanId)
  } catch {
    hq = undefined
  } finally {
    game._clanHqLoading = false
  }
  if (hq === undefined) return toast('hqLoadFailed'), false
  const clanName = String(game.settings.clanName || game._clanHq?.clanName || 'Clan').slice(0, 24)
  game._closeAllMenuPanels?.()
  await game._enterBuildMode()
  const bm = game.buildMode
  const info = { name: t('hqMapName', { name: clanName }).slice(0, 30), creatorNickname: String(hq?.editedBy || clanName).slice(0, 24), code: null }
  const ok = hq && typeof hq.data === 'string' && hq.data.length <= HQ_MAX_DATA
    ? bm.loadSharedData('blank', hq.data, info)
    : bm.loadSharedData('blank', '', info, { blocks: [] })
  if (!ok) return toast('hqLoadFailed'), false
  bm.sharedInfo.hq = clanId
  bm.sharedInfo.hqAt = Number(hq?.updatedAt) || 0
  bm.sharedInfo.hqBanner = fixBanner(hq?.banner)
  bm.sharedInfo.hqTr = fixTrophies(hq?.tr)
  rememberShared(bm)
  bm.clanHqDecor?.reset()
  toast(hq && typeof hq.data === 'string' ? 'hqOpened' : 'hqOpenedEmpty')
  return true
}

// Map Editor menu > Save to Clan HQ.
export async function saveToClanHq(bm) {
  const game = bm.game
  const toast = (key, vars) => game?._showHomepageToast?.(t(key, vars))
  const uid = game?._cloudUid
  const clanId = game?.settings?.clanId
  if (!uid) return toast('hqSignIn'), false
  if (!clanId) return toast('hqNoClan'), false
  if (bm.activeSlot === MAP3_SLOT) return toast('hqNoMap3'), false
  const isHq = bm.activeSlot === SHARED_SLOT && bm.sharedInfo?.hq === clanId
  if (bm.activeSlot === SHARED_SLOT && !isHq) return toast('hqOwnSlot'), false
  let current
  try {
    current = await api(game).fetchClanHq(clanId)
  } catch {
    return toast('hqSaveFailed'), false
  }
  if (!isHq) {
    if (!window.confirm(t('hqReplaceConfirm'))) return false
  } else if (current && typeof current.data === 'string' && Number(current.updatedAt) > (bm.sharedInfo.hqAt || 0) && current.editedByUid !== uid) {
    if (!window.confirm(t('hqNewerConfirm', { name: String(current.editedBy || '?').slice(0, 24) }))) return false
  }
  const { data, blockCount } = bm._shareData()
  if (data.length > HQ_MAX_DATA) return toast('shareTooLarge'), false
  const now = Date.now()
  const clanName = String(game.settings.clanName || 'Clan').slice(0, 30) || 'Clan'
  try {
    await api(game).saveClanHq(clanId, { name: clanName, data, blockCount: Math.min(200000, blockCount), editedBy: nick(game), editedByUid: uid, updatedAt: now })
  } catch {
    return toast('hqSaveFailed'), false
  }
  if (isHq) {
    bm.sharedInfo.hqAt = now
    rememberShared(bm)
  }
  toast('hqSaved')
  return true
}

// --- the banner pole and trophy shelf in the HQ ---

// Shown while the Shared Map slot holds your clan's HQ; built next to the
// Player Start (or where you stood when it opened). Meshes only, nothing
// to walk on.
export class ClanHqDecor {
  constructor(bm) {
    this.bm = bm
    this.group = null
    this._key = ''
    this._t = 0
  }

  reset() {
    this.clear()
    this._key = ''
  }

  clear() {
    if (!this.group) return
    this.bm.scene.remove(this.group)
    this.group.traverse((o) => {
      o.geometry?.dispose()
      if (o.material) {
        o.material.map?.dispose()
        o.material.dispose()
      }
    })
    this.group = null
  }

  _wanted() {
    const bm = this.bm
    const info = bm.sharedInfo
    return bm.active && bm.activeSlot === SHARED_SLOT && info?.hq && info.hq === bm.game?.settings?.clanId ? info : null
  }

  update(dt) {
    const info = this._wanted()
    if (!info) return this.clear()
    const key = `${info.hq}|${JSON.stringify(info.hqBanner)}|${(info.hqTr || []).join()}`
    if (key !== this._key || !this.group) {
      this.clear()
      this._key = key
      this._build(info)
    }
    this._t += dt
    if (this._flag) this._flag.rotation.y = Math.sin(this._t * 1.3) * 0.12
  }

  _build(info) {
    const bm = this.bm
    const B = BLOCK_SIZE
    const start = bm.survival?._findBlocks?.('playerstart')?.[0]
    const sx = start ? start[0] : Math.floor(bm.camera.position.x / B)
    const sz = start ? start[2] : Math.floor(bm.camera.position.z / B)
    const sy = start ? start[1] : 1
    const g = new THREE.Group()
    g.name = 'clan-hq-decor'
    g.position.set((sx + 0.5) * B, sy * B, (sz + 0.5) * B)
    // Banner pole 3 blocks to the right.
    const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.9 })
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * B, 0.06 * B, 4 * B, 8), wood)
    pole.position.set(3 * B, 2 * B, 0)
    g.add(pole)
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.12 * B, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf2c230, metalness: 0.6, roughness: 0.35 }))
    knob.position.set(3 * B, 4.05 * B, 0)
    g.add(knob)
    const canvas = document.createElement('canvas')
    canvas.width = 96
    canvas.height = 128
    drawBanner(canvas, info.hqBanner || DEFAULT_BANNER)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    const flag = new THREE.Group()
    flag.position.set(3 * B, 3.8 * B, 0)
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.2 * B, 1.6 * B), new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 }))
    cloth.position.set(0.65 * B, -0.8 * B, 0)
    flag.add(cloth)
    g.add(flag)
    this._flag = flag
    // Trophy shelf 3 blocks to the left: a back board and two shelves,
    // a cup for each trophy earned, empty stands for the rest.
    const back = new THREE.Mesh(new THREE.BoxGeometry(3.2 * B, 2.2 * B, 0.12 * B), wood.clone())
    back.position.set(-3 * B, 1.1 * B, -0.25 * B)
    g.add(back)
    const owned = fixTrophies(info.hqTr)
    const perRow = 6
    for (let row = 0; row < 2; row++) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(3.2 * B, 0.08 * B, 0.45 * B), wood.clone())
      shelf.position.set(-3 * B, (0.35 + row * 1) * B, 0)
      g.add(shelf)
    }
    TROPHIES.forEach((x, i) => {
      const row = Math.floor(i / perRow)
      const col = i % perRow
      const px = -3 * B + (col - (perRow - 1) / 2) * 0.5 * B
      const py = (0.39 + row * 1) * B
      const has = owned.includes(x.id)
      const mat = new THREE.MeshStandardMaterial({ color: has ? TIER_COLORS[x.tier] : 0x555555, metalness: has ? 0.7 : 0.1, roughness: has ? 0.3 : 0.9 })
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.22 * B, 0.08 * B, 0.22 * B), mat)
      base.position.set(px, py + 0.04 * B, 0)
      g.add(base)
      if (!has) return
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * B, 0.04 * B, 0.18 * B, 6), mat)
      stem.position.set(px, py + 0.17 * B, 0)
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * B, 0.06 * B, 0.22 * B, 10), mat)
      cup.position.set(px, py + 0.37 * B, 0)
      g.add(stem, cup)
    })
    bm.scene.add(g)
    this.group = g
  }
}
