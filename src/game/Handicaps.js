// Handicaps (2026-12-19, twenty-second idea list #9): a custom lobby's host
// gives each player their own strength, so friends of different skill can
// play together. One number per player (HANDICAP_PICK in LobbyRules.js):
// their health and the damage they do are both multiplied by it.
//
// Set from the pause menu (Handicaps, host only, in the modes where health
// and damage count). The host's sync sends the list (`hc`, { pid: mult },
// cleaned by cleanHandicaps), the server keeps it on servers/{id}/hc and
// hands it to everyone; each screen applies its own player's (cfg, on top
// of the lobby's rules) and says in the chat what changed, so nobody has a
// secret boost. Deathmatch and Duel Arena keep health on the host, so they
// ask handicapOf() for a player's full health.
//
// Stronger players earn less, like easy rules do (rewardMult) - weaker
// ones never earn more.
import { t } from './i18n.js'
import { HANDICAP_PICK, cleanHandicap, cleanHandicaps, rewardMult } from './LobbyRules.js'
import { addChatSystemLine } from './ChatUI.js'
import { streamerName } from './SocialSettings.js'

const GAME_MODES = ['classic', 'shrinkingZone', 'towerDefense', 'zombieBoss', 'deathmatch', 'teamDeathmatch', 'duelArena']

// A player's strength in this game (1 = normal).
export function handicapOf(surv, pid) {
  return surv?.net?.hc?.[pid] || 1
}

// Can I set them here?
export function canSetHandicaps(surv) {
  const net = surv?.net
  return !!(net?.custom && net.isHost && !net.closed && GAME_MODES.includes(surv.cfg?.mode))
}

// My own strength into the game (on top of the lobby's rules).
export function applyMyHandicap(surv) {
  const rules = surv?.lobbyRules
  const mult = rules && GAME_MODES.includes(surv.cfg?.mode) ? handicapOf(surv, surv.net?.playerId) : 1
  if (!rules || mult === (surv._handicap || 1)) return
  surv._handicap = mult
  const mine = { ...rules, hp: Math.max(5, Math.round(rules.hp * mult)), dmg: rules.dmg * mult }
  const was = surv.maxHealth
  surv.maxHealth = Math.max(5, was + mine.hp - surv.cfg.maxHealth)
  surv.cfg.maxHealth = mine.hp
  surv.cfg.damageMult = mine.dmg
  // The same share of health as before.
  if (surv.health > 0) surv.health = Math.max(1, surv.health * (surv.maxHealth / was))
  surv.rewardMult = Math.min(rewardMult(rules), rewardMult(mine))
  surv.cfg.coinMult = surv.rewardMult
  surv._renderHud?.()
}

// A new list, from the host (me or the sync).
export function setHandicaps(net, list) {
  const old = net.hc || {}
  const now = cleanHandicaps(list)
  net.hc = now
  for (const pid of new Set([...Object.keys(old), ...Object.keys(now)])) {
    const n = now[pid] || 1
    if (n === (old[pid] || 1)) continue
    if (pid === net.playerId) addChatSystemLine(net.game, t('handicapYou', { n: Math.round(n * 100) }))
    else if (net.players.has(pid)) addChatSystemLine(net.game, t('handicapThem', { name: nameOf(net, pid), n: Math.round(n * 100) }))
  }
  if (net.survival) applyMyHandicap(net.survival)
}

const nameOf = (net, pid) => streamerName(net.game?.settings, String(net.players.get(pid)?.nick || 'Survivor').slice(0, 20))

// The host picked a strength for someone.
export function pickHandicap(net, pid, value) {
  if (!net.isHost) return
  const list = { ...net.hc, [pid]: cleanHandicap(value) }
  if (list[pid] === 1) delete list[pid]
  setHandicaps(net, list)
  net.hcDirty = true
}

// Someone who dropped out and came back has a new id: under the same
// nickname they get their old one's strength (or cup points) back. Keeps
// `names` (id -> nickname) up to date; returns the [old id, new id] pairs.
// The default nickname doesn't count - that's lots of people.
export function cameBack(net, names, has) {
  const here = new Map([...net.players].map(([pid, p]) => [pid, String(p.nick || '')]))
  const out = []
  for (const [pid, nick] of here) {
    if (names.has(pid)) continue
    for (const [old, was] of names) {
      if (was !== nick || !nick || nick === 'Survivor' || here.has(old) || old === net.playerId || !has(old)) continue
      out.push([old, pid])
      names.delete(old)
      break
    }
  }
  for (const [pid, nick] of here) names.set(pid, nick)
  return out
}

// After every sync (PlayNet._apply). list: what the server sent a guest.
export function syncHandicaps(net, list) {
  if (!net.custom) return
  if (!net.isHost && list) setHandicaps(net, list)
  const names = net.hcNames || (net.hcNames = new Map())
  const back = cameBack(net, names, (id) => !!net.hc[id])
  if (net.isHost && back.length) {
    const next = { ...net.hc }
    for (const [old, pid] of back) {
      next[pid] = next[old]
      delete next[old]
    }
    setHandicaps(net, next)
    net.hcDirty = true
  }
  applyMyHandicap(net.survival)
}

// --- the pause menu's page (PlayPauseMenu.openHandicaps) ---

const pct = (v) => `${Math.round(v * 100)}%`

function row(net, pid, name) {
  const p = HANDICAP_PICK
  const value = net.hc[pid] || 1
  const custom = !p.choices.includes(value)
  const el = document.createElement('div')
  el.className = 'hc-row'
  el.dataset.pid = pid
  const label = document.createElement('span')
  label.className = 'hc-name'
  label.textContent = name
  const sel = document.createElement('select')
  sel.className = 'nickname-input hc-select'
  sel.setAttribute('aria-label', name)
  for (const c of p.choices) sel.add(new Option(c === 1 ? t('handicapNormal') : pct(c), String(c), false, !custom && c === value))
  sel.add(new Option(t('lobbyCustomChoice'), 'custom', false, custom))
  const num = document.createElement('input')
  Object.assign(num, { type: 'number', className: 'nickname-input hc-number', min: p.min * 100, max: p.max * 100, step: p.step * 100, value: Math.round(value * 100), hidden: !custom })
  num.setAttribute('aria-label', `${name} %`)
  sel.addEventListener('change', () => {
    num.hidden = sel.value !== 'custom'
    if (num.hidden) {
      pickHandicap(net, pid, Number(sel.value))
      num.value = String(Math.round((net.hc[pid] || 1) * 100))
    } else num.focus()
  })
  num.addEventListener('change', () => {
    pickHandicap(net, pid, Number(num.value) / 100)
    num.value = String(Math.round((net.hc[pid] || 1) * 100))
  })
  el.append(label, sel, num)
  return el
}

// Draws the rows again only when who's here changed (an open picker stays open).
export function renderHandicaps(surv, box, again = false) {
  const net = surv?.net
  if (!net || !box) return
  const ids = [net.playerId, ...net.players.keys()]
  const key = ids.join()
  if (!again && box._key === key) return
  box._key = key
  box.textContent = ''
  for (const pid of ids) box.append(row(net, pid, pid === net.playerId ? t('partyYou') : nameOf(net, pid)))
  if (ids.length < 2) {
    const note = document.createElement('p')
    note.className = 'hc-note'
    note.textContent = t('handicapAlone')
    box.append(note)
  }
}
