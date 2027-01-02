// Player roles in the game (2026-12-20): the small icons beside names
// (chat, leaderboards, profiles, the homepage name plate, name tags over
// heads in servers), hiding your own badges, VIP by gems, and the Staff
// page button. The list is RoleList.js; the server is api/_lib/roles.js;
// the Staff page itself is StaffPage.js.
//
// Badges come from the server only (LiveConfig's `roles`), never from what
// a player's own page says, so nobody can give themselves a badge.
import { signInToken } from './PlayerIdOwner.js'
import { t } from './i18n.js'
import { _escapeHtml } from './Game.js'
import { liveRoles, myLiveRoles, liveCall } from './LiveConfig.js'
import * as THREE from 'three'
import { MOB_HEIGHT } from './PlayRules.js'
import { ROLE_BY_ID, ROLE_GLYPHS, shownRoleIds, staffRoleOf, cleanIcon, cleanColor } from './RoleList.js'

// How often a signed-in player's page asks whether VIP by gems is theirs.
const VIP_EVERY_MS = 10 * 60 * 1000

let byUid = new Map()
let byPid = new Map()
let builtFrom = null

function rebuild() {
  const list = liveRoles()
  if (list === builtFrom) return
  builtFrom = list
  byUid = new Map()
  byPid = new Map()
  for (const e of list) {
    if (!e || typeof e !== 'object' || !Array.isArray(e.r)) continue
    const entry = { r: shownRoleIds(e.r), c: e.c || null }
    if (!entry.r.length) continue
    if (typeof e.p === 'string') byPid.set(e.p, entry)
    for (const u of Array.isArray(e.u) ? e.u : []) if (typeof u === 'string') byUid.set(u, entry)
  }
}

// A role's name in the player's language (Custom: the team's own name).
export function roleName(id, custom) {
  if (id === 'custom' && custom?.name) return String(custom.name)
  const key = `roleName_${id}`
  const s = t(key)
  return s && s !== key ? s : ROLE_BY_ID[id]?.name || id
}

// The picture and colours of a badge (Custom: the team's own picks).
function lookOf(id, custom) {
  const r = ROLE_BY_ID[id]
  if (!r) return null
  if (id === 'custom') return { glyph: cleanIcon(custom?.icon) || r.glyph, color: cleanColor(custom?.color) || r.color, dark: false }
  return { glyph: r.glyph, color: r.color, dark: !!r.dark }
}

function badgeSvg(look) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="${ROLE_GLYPHS[look.glyph] || ''}"/></svg>`
}

// The badges of a uid or Player ID: { r: [ids], c } or null.
export function badgesFor({ uid, pid } = {}) {
  rebuild()
  return (uid && byUid.get(uid)) || (pid && byPid.get(pid)) || null
}

// Icons as HTML, ready to sit right before (or after) a name. The role's
// name is the tooltip (hover) and what screen readers say; a tap on a
// phone shows it too (bindBadgeTaps).
export function badgesHtml(entry) {
  if (!entry || !Array.isArray(entry.r) || !entry.r.length) return ''
  const icons = entry.r
    .map((id) => {
      const look = lookOf(id, entry.c)
      if (!look) return ''
      const name = roleName(id, entry.c)
      return `<span class="role-badge role-badge-${_escapeHtml(id)}${look.dark ? ' role-badge-dark' : ''}" title="${_escapeHtml(name)}" aria-label="${_escapeHtml(name)}" role="img" style="--role-color:${look.color}">${badgeSvg(look)}</span>`
    })
    .join('')
  return `<span class="role-badges">${icons}</span>`
}

export function badgesHtmlFor(who) {
  return badgesHtml(badgesFor(who))
}

// The badges as a little picture over a name tag in servers (PlayNet.js),
// or null. Drawn on a canvas from the same pictures.
export function badgeSprite(rl, rc, B) {
  const ids = shownRoleIds(rl)
  if (!ids.length || typeof document === 'undefined' || typeof Path2D === 'undefined') return null
  const SIZE = 64
  const GAP = 10
  const c = document.createElement('canvas')
  c.width = ids.length * SIZE + (ids.length - 1) * GAP
  c.height = SIZE
  const ctx = c.getContext('2d')
  ids.forEach((id, i) => {
    const look = lookOf(id, rc)
    const x = i * (SIZE + GAP)
    ctx.fillStyle = look.color
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.roundRect ? ctx.roundRect(x + 2, 2, SIZE - 4, SIZE - 4, 14) : ctx.rect(x + 2, 2, SIZE - 4, SIZE - 4)
    ctx.fill()
    ctx.stroke()
    ctx.save()
    ctx.translate(x + 12, 12)
    ctx.scale(40 / 24, 40 / 24)
    ctx.fillStyle = look.dark ? '#1a1206' : '#ffffff'
    ctx.fill(new Path2D(ROLE_GLYPHS[look.glyph] || ''), 'evenodd')
    ctx.restore()
  })
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
  const h = 0.34 * B
  sprite.scale.set((h * c.width) / SIZE, h, 1)
  sprite.position.y = (MOB_HEIGHT + 0.85) * B
  sprite.userData.roleBadges = true
  return sprite
}

// Puts (or updates) a badges span right after a name element.
export function setBadgesBeside(el, who) {
  if (!el?.parentNode) return
  let span = el.nextElementSibling?.classList?.contains('role-badges-after') ? el.nextElementSibling : null
  const html = badgesHtmlFor(who)
  if (!html) {
    span?.remove()
    return
  }
  if (!span) {
    span = document.createElement('span')
    span.className = 'role-badges-after'
    el.after(span)
  }
  span.innerHTML = html
}

// On a name plate the badges go in front of the level box (2027-01-02,
// Gaymi: "it should be in front of the lvl"). True when they changed.
function setBadgesOnPlate(plate, who) {
  let span = plate.querySelector('.nameplate-badges')
  const html = badgesHtmlFor(who)
  if ((span?.innerHTML || '') === html) return false
  if (!html) span.remove()
  else {
    if (!span) {
      span = document.createElement('span')
      span.className = 'nameplate-badges'
      plate.prepend(span)
    }
    span.innerHTML = html
  }
  plate.classList.toggle('has-badges', !!html)
  return true
}

// The owner wears a crown in servers when their Owner badge shows.
export function showsOwner(rl) {
  return shownRoleIds(rl).includes('owner')
}

// My own record: { roles, hidden, custom, signedIn } or null.
export function myRoles() {
  return myLiveRoles()
}

export function myStaffRole() {
  const mine = myRoles()
  return mine ? staffRoleOf(mine.roles) : null
}

function applyMine(game) {
  const pid = game.settings?.playerId
  let changed = false
  document.querySelectorAll('.nameplate').forEach((el) => { changed = setBadgesOnPlate(el, { pid, uid: game._cloudUid }) || changed })
  // The homepage name shrinks to make room.
  if (changed) game._fitPlayerShowcaseTitle?.()
  setBadgesBeside(document.getElementById('profile-public-name-value'), { pid, uid: game._cloudUid })
}

// Hide or show my own badges (Staff page / Profile). `hidden` = role ids.
export async function setMyHidden(game, hidden) {
  const tok = await signInToken()
  if (!tok) throw new Error('signin')
  return liveCall({ action: 'roleHide', tok, pid: game.settings.playerId, hidden })
}

// VIP by gems: when my gems look like enough, the server checks my cloud
// save and gives VIP if it really is. At most every VIP_EVERY_MS.
let lastVipAsk = 0
async function maybeClaimVip(game) {
  const mine = myRoles()
  if (mine?.roles?.includes('vip')) return
  const now = Date.now()
  if (now - lastVipAsk < VIP_EVERY_MS || !game._cloudUid) return
  if ((Number(game.gems) || 0) < 1) return
  lastVipAsk = now
  const tok = await signInToken()
  if (!tok) return
  const r = await liveCall({ action: 'vip', tok, pid: game.settings.playerId, nick: game.settings.nickname || '' }).catch(() => null)
  if (r?.vip) game._showLoreToast?.(t('roleVipEarned'))
}

// Once, at startup.
export function bindRoles(game) {
  if (typeof window === 'undefined') return
  const refresh = () => {
    applyMine(game)
    maybeClaimVip(game).catch(() => {})
  }
  window.addEventListener('gayz-live', refresh)
  // For tests: the badges a uid / Player ID gets.
  game.__roleBadgesHtml = badgesHtmlFor
  // A badge's name on a tap (phones have no hover).
  document.addEventListener('click', (e) => {
    const b = e.target?.closest?.('.role-badge')
    if (!b || !b.title || !window.matchMedia?.('(hover: none)').matches) return
    game._showLoreToast?.(b.title)
  })
  refresh()
}
