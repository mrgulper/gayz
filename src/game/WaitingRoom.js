// Waiting Room (2026-12-19, twenty-third idea list #6): a custom lobby rule
// (LobbyRules `wait`). Everyone who joins picks a weapon, then waits in the
// #play-wait-room card: who's here, who's ready, a Ready button, and for
// the host a Start button (it works before everyone is ready, and alone).
// Until then nothing in the game moves: no waves, rounds, animals or
// damage (BuildSurvival.update stops at hold()). Owned by BuildSurvival
// (`s.waitRoom`).
//
// The server decides (api/_lib/servers.js): players/{pid}/rdy, and `go` on
// the server once its host starts - so a new host can start it too, and
// whoever joins later walks straight into the running game. PlayNet keeps
// `started`, `ready` (mine), `readyOf` (everyone's) and `goAsked`.
// While waiting, a host with a hidden tab stays the host: they're probably
// sending the invite link.
import { t } from './i18n.js'
import { audioEngine } from './Audio.js'
import { changedRules } from './LobbyRules.js'
import { modeName, ruleChip } from './CustomLobbyUI.js'
import { canKick, kickLabel, pressKick } from './HostKick.js'
import { streamerName } from './SocialSettings.js'
import { copyText } from './ShareCodes.js'

export class WaitingRoom {
  constructor(survival) {
    this.s = survival
    this._held = false
    this._drawn = ''
  }

  // Is the game being held for the host? (An invisible owner only watches.)
  get on() {
    const s = this.s
    return !!(s.active && s.net && !s.net.closed && !s.net.started && s.ownerMode !== 'ghost')
  }

  // Every frame, before the rest of the game. -> true: stop there.
  hold(dt) {
    const s = this.s
    if (!this.on) {
      if (this._held) this._go()
      return false
    }
    this._held = true
    s.net.update(Math.min(dt, 0.25))
    // Nobody walks or shoots behind the card.
    s.bm._keys?.clear()
    s.bm._fireHeld = false
    if (s._picking || s.bm.menuOpen || s.bm.pickerOpen) this._hide()
    else this._render()
    return true
  }

  _go() {
    this._held = false
    this._hide()
    const s = this.s
    s._message(t('waitGo'), 3)
    try { audioEngine.playSpecial?.('bell') } catch { /* no audio */ }
    if (s.bm.menuOpen || s.bm.pickerOpen || s._picking) return
    // (Works for the host's click; the others click once to aim.)
    try { s.bm.renderer.domElement.requestPointerLock()?.catch(() => {}) } catch { /* not available */ }
  }

  _click(e) {
    const net = this.s.net
    const what = e.target.closest('[data-wait]')?.dataset.wait
    if (!what || !net) return
    if (what === 'ready') net.ready = !net.ready
    else if (what === 'start' && net.isHost) net.goAsked = true
    else if (what === 'kick') pressKick(net, e.target.closest('[data-pid]').dataset.pid)
    else if (what === 'leave') return this.s.bm.gameMenu._leave()
    else if (what === 'invite') {
      const link = `${location.origin}/?join=${encodeURIComponent(net.serverId)}`
      copyText(link).then((ok) => { this._note = ok ? t('playInviteCopied') : link })
    }
    this._render()
  }

  _people() {
    const { net, bm } = this.s
    const out = [{ name: t('partyYou'), host: net.isHost, ready: net.ready }]
    for (const [pid, p] of net.players) out.push({ pid, kick: canKick(this.s) && !p.own ? kickLabel(net, pid) : '', name: streamerName(bm.game?.settings, String(p.nick || 'Survivor').slice(0, 20)), host: pid === net.hostId, ready: !!net.readyOf[pid] })
    return out
  }

  _render() {
    const { net } = this.s
    const people = this._people()
    const others = people.filter((p) => !p.host)
    const ready = others.filter((p) => p.ready).length
    const all = ready === others.length
    const hint = !net.isHost ? t('waitHintGuest') : !others.length ? t('waitHintAlone') : all ? t('waitHintAll') : t('waitHintHost')
    const key = JSON.stringify([people, net.isHost, net.goAsked, this._note, net.mode])
    let el = document.getElementById('play-wait-room')
    if (el && key === this._drawn && el.style.display === 'flex') return
    if (!el) {
      el = document.createElement('div')
      el.id = 'play-wait-room'
      document.body.appendChild(el)
    }
    this._drawn = key
    el.onclick = (e) => this._click(e)
    // Drawn again whenever someone changes: the button in use stays in use.
    const on = el.contains(document.activeElement) ? document.activeElement.dataset : {}
    const focused = on.wait ? `[data-wait="${on.wait}"]${on.pid ? `[data-pid="${on.pid}"]` : ''}` : ''
    const make = (tag, cls, text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text })
    const button = (what, text, main = false) => {
      const b = make('button', main ? 'pwp-weapon active' : 'pwp-weapon', text)
      b.type = 'button'
      b.dataset.wait = what
      return b
    }
    const box = make('div', 'pwp-card-box')
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-modal', 'true')
    box.setAttribute('aria-label', t('waitTitle'))
    const chips = make('div', 'wait-chips')
    for (const text of [modeName(net.mode), ...changedRules(net.rules).filter(([k]) => k !== 'wait').map(ruleChip)]) chips.append(make('span', 'lobby-chip', text))
    const rows = make('div', 'wait-rows')
    for (const p of people) {
      const row = make('div', p.ready || p.host ? 'wait-row ready' : 'wait-row')
      row.append(make('span', 'wait-name', p.name), make('span', 'wait-state', p.host ? t('waitHost') : p.ready ? `✓ ${t('waitReady')}` : t('waitNotReady')))
      if (p.kick) {
        const b = button('kick', p.kick)
        b.className = 'wait-kick'
        b.dataset.pid = p.pid
        b.setAttribute('aria-label', `${p.kick} ${p.name}`)
        row.append(b)
      }
      rows.append(row)
    }
    const main = net.isHost
      ? button('start', net.goAsked ? t('waitStarting') : others.length && !all ? t('waitStartAnyway', { n: ready, all: others.length }) : t('waitStart'), true)
      : button('ready', t(net.ready ? 'waitUnready' : 'waitReadyBtn'), !net.ready)
    main.disabled = net.isHost && net.goAsked
    const buttons = make('div', 'pick-buttons')
    buttons.append(main, button('invite', t('waitInvite')), button('leave', t('playPauseLeave')))
    const note = make('p', 'pwp-hint wait-note', this._note || '')
    note.setAttribute('role', 'status')
    box.append(make('h2', '', t('waitTitle')), make('p', 'pwp-hint', hint), chips, rows, buttons, note)
    el.replaceChildren(box)
    el.style.display = 'flex'
    if (focused) el.querySelector(focused)?.focus()
  }

  _hide() {
    const el = document.getElementById('play-wait-room')
    if (el) el.style.display = 'none'
  }

  // A new game, or leaving one.
  clear() {
    this._held = false
    this._note = ''
    this._hide()
  }
}
