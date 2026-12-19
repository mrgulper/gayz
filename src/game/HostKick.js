// Host Kick (2026-12-19, twenty-third idea list #10): a custom lobby's host
// removes a player from it. From the pause menu (Kick a Player,
// PlayPauseMenu.openKick) or the Waiting Room's card (WaitingRoom.js); the
// button asks for a second tap. Whoever is removed can't come back until
// the host presses Let Back In or the lobby ends.
//
// The server decides who may (api/_lib/servers.js mayKick: whoever made the
// lobby, or its host once they've left) and says so by sending the list of
// removed players (`net.kicked`, null = not you). PlayNet sends `_kick` /
// `_unkick` with its next sync. A removed player's own sync gets the error
// 'kicked' and their game carries on alone, like when a server is lost.
import { t } from './i18n.js'
import { streamerName } from './SocialSettings.js'

const SURE_MS = 4000

export function canKick(surv) {
  const net = surv?.net
  return !!(net && !net.closed && net.custom && net.kicked)
}

const armed = (net, pid) => net.kickArm?.pid === pid && performance.now() < net.kickArm.until

// What the button says now.
export function kickLabel(net, pid) {
  return t(net._kickedByMe.has(pid) ? 'kickBusy' : armed(net, pid) ? 'kickSure' : 'kickBtn')
}

// The first press asks, the second one does it.
export function pressKick(net, pid) {
  if (!net.kicked || !net.players.has(pid) || net._kickedByMe.has(pid)) return
  if (!armed(net, pid)) {
    net.kickArm = { pid, until: performance.now() + SURE_MS }
    return
  }
  net.kickArm = null
  net._kickedByMe.add(pid)
  net._kick.push(pid)
}

export function letBackIn(net, id) {
  if (!net.kicked?.some((k) => k.id === id)) return
  net.kicked = net.kicked.filter((k) => k.id !== id)
  net._unkick.push(id)
}

// The pause menu's page: drawn again only when something on it changed.
export function renderKick(surv, box, again = false) {
  const net = surv?.net
  if (!box || !canKick(surv)) return
  const name = (nick) => streamerName(net.game?.settings, String(nick || 'Survivor').slice(0, 20))
  const here = [...net.players].filter(([, p]) => !p.own).map(([pid, p]) => ({ pid, name: name(p.nick), text: kickLabel(net, pid) }))
  const out = net.kicked.map((k) => ({ id: k.id, name: name(k.n), text: t('kickUndo') }))
  const key = JSON.stringify([here, out])
  if (!again && box._key === key) return
  box._key = key
  const focused = box.contains(document.activeElement) ? document.activeElement.dataset.who : ''
  const make = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text })
  const row = (who, p, press) => {
    const el = make('div', 'hc-row', '')
    const b = make('button', 'kick-btn', p.text)
    b.type = 'button'
    b.dataset.who = who
    b.disabled = net._kickedByMe.has(who)
    b.setAttribute('aria-label', `${p.text} ${p.name}`)
    b.addEventListener('click', () => {
      press(net, who)
      renderKick(surv, box)
    })
    el.append(make('span', 'hc-name', p.name), b)
    return el
  }
  box.replaceChildren(...(here.length ? here.map((p) => row(p.pid, p, pressKick)) : [make('p', 'hc-note', t('kickAlone'))]))
  if (out.length) box.append(make('p', 'kick-sub', t('kickOutHeading')), ...out.map((p) => row(p.id, p, letBackIn)))
  if (focused) box.querySelector(`[data-who="${focused}"]`)?.focus()
}
