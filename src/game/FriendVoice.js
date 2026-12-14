// Friends Voice Chat (2026-12-14, Twentieth idea list #10). Talk out loud
// with friends who are in the same server game. Gaymi's safety picks:
// - Signed-in players only, and the first time it's turned on, an "I am
//   13 or older" check (Settings > Audio > Friends Voice Chat, off until
//   then). Under 13: no voice at all.
// - Friends only: the server (api/_lib/voice.js) checks both players'
//   sign-ins and that each has the other on their Friend List.
// - Mute + Report on every friend in the voice box. Report sends the
//   team a report (who, when, the reason picked - LiveConfig.reportPlayer,
//   where 'voice') and mutes them for you. No sound is ever recorded or
//   stored anywhere.
// - Voice goes straight between the two browsers (WebRTC), so each can see
//   the other's internet address (Terms + Privacy Policy say so). A free
//   public helper (a Google "STUN" server) tells each browser its own
//   address; it never hears the sound.
// - Open mic: once the mic is on it stays on until you switch it off (the
//   box's button, or the Voice Mic key, "." by default). A red "MIC ON"
//   light shows the whole time, so you always know you can be heard.
//
// Owned by PlayNet (net.voice): its sync carries syncBody() and hands the
// answer to apply(). Nothing here runs unless the setting is on.
import { t } from './i18n.js'
import { saveSettings, _escapeHtml } from './Game.js'
import { reportPlayer } from './LiveConfig.js'

const ICE = [{ urls: 'stun:stun.l.google.com:19302' }]
// How long to wait for the browser to find its ways in (then send anyway).
const GATHER_MS = 2500
// A connection that hasn't worked by now is closed and tried again.
const RETRY_MS = 20000
export const REPORT_REASONS = ['mean', 'rude', 'scary', 'spam', 'other']

// May this player use voice at all? (signed in + the 13+ check done)
export function voiceAllowed(game) {
  return !!(game?._cloudUid && game.settings?.friendVoiceAge)
}
export function voiceWanted(game) {
  return !!(game?.settings?.friendVoice && voiceAllowed(game))
}

// Settings > Audio > Friends Voice Chat turned on: checks sign-in and asks
// the age question once. -> true if it may stay on.
export function confirmVoiceOn(game, ask = (text) => window.confirm(text)) {
  if (!game?._cloudUid) {
    game?._showHomepageToast?.(t('voiceNeedSignIn'))
    return false
  }
  if (game.settings.friendVoiceAge) return true
  if (!ask(t('voiceAgeConfirm'))) return false
  game.settings.friendVoiceAge = true
  saveSettings(game.settings)
  return true
}

async function idToken() {
  if (typeof window !== 'undefined' && window.__voiceTokenForTests) return window.__voiceTokenForTests
  const { ensureApp } = await import('./CloudSync.js')
  const { auth } = await ensureApp()
  return auth?.currentUser ? auth.currentUser.getIdToken() : null
}

// Waits (at most GATHER_MS) until the browser has found all its ways in.
function gathered(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise((done) => {
    const end = () => {
      pc.removeEventListener('icegatheringstatechange', check)
      clearTimeout(timer)
      done()
    }
    const check = () => { if (pc.iceGatheringState === 'complete') end() }
    const timer = setTimeout(end, GATHER_MS)
    pc.addEventListener('icegatheringstatechange', check)
  })
}

export class FriendVoice {
  constructor(net, game) {
    this.net = net
    this.game = game
    this.peers = new Map() // pid -> { uid, pc, sender, audio, level, at, made }
    this._out = []
    this._wasOn = false
    this._ok = false
    this._tok = null
    this._tokAsked = false
    this.micOn = false
    this.stream = null
    this.box = null
    this._need = ''
  }

  get muted() {
    const m = this.game.settings.voiceMuted
    return Array.isArray(m) ? m : []
  }

  // What this sync tells the server (null: nothing - voice was never on).
  syncBody() {
    const on = voiceWanted(this.game) && !this.net.lobby
    if (!on) {
      if (!this._wasOn) return null
      this._wasOn = false
      this._ok = false
      this.stop()
      return { on: false }
    }
    this._wasOn = true
    this._showBox()
    if (!this._ok && !this._tok && !this._tokAsked) {
      this._tokAsked = true
      idToken().then((tok) => { this._tok = tok }).catch(() => {}).finally(() => { this._tokAsked = false })
    }
    const fr = (this.game.settings.savedFriends || []).map((f) => f?.uid).filter((u) => typeof u === 'string')
    const body = { on: true, fr, sig: this._out.splice(0, 6) }
    if (!this._ok && this._tok) body.tok = this._tok
    return body
  }

  // The server's answer.
  apply(v) {
    if (!v || !this._wasOn) return
    this._ok = !!v.ok
    this._need = v.need || ''
    if (this._need === 'signin') this._tok = null
    const now = performance.now()
    const want = new Map((v.peers || []).map((p) => [p.pid, p.uid]))
    // Gone (left, turned voice off, unfriended): hang up.
    for (const pid of [...this.peers.keys()]) if (!want.has(pid)) this._hangUp(pid)
    for (const [pid, uid] of want) {
      let p = this.peers.get(pid)
      if (p && !p.live && now - p.made > RETRY_MS) {
        this._hangUp(pid)
        p = null
      }
      if (!p) {
        p = this._peer(pid, uid)
        // The one with the smaller id starts the call.
        if (String(this.net.auth?.playerId || '') < pid) this._offer(p)
      }
    }
    for (const n of v.sig || []) this._note(n)
    this._render()
  }

  _peer(pid, uid) {
    const pc = new RTCPeerConnection({ iceServers: ICE })
    const tr = pc.addTransceiver('audio', { direction: 'sendrecv' })
    const p = { pid, uid, pc, sender: tr.sender, audio: null, level: 0, made: performance.now(), live: false }
    if (this.micOn && this.stream) tr.sender.replaceTrack(this.stream.getAudioTracks()[0] || null).catch(() => {})
    pc.ontrack = (e) => {
      const audio = new Audio()
      audio.autoplay = true
      audio.srcObject = e.streams[0] || new MediaStream([e.track])
      p.audio = audio
      this._volume(p)
      audio.play().catch(() => {})
      this._meter(p, audio.srcObject)
    }
    pc.onconnectionstatechange = () => {
      p.live = pc.connectionState === 'connected'
      if (pc.connectionState === 'failed') p.made = 0
      this._render()
    }
    this.peers.set(pid, p)
    return p
  }

  async _offer(p) {
    try {
      await p.pc.setLocalDescription(await p.pc.createOffer())
      await gathered(p.pc)
      if (this.peers.get(p.pid) === p) this._out.push({ to: p.pid, k: 'o', d: p.pc.localDescription.sdp })
    } catch { /* tried again after RETRY_MS */ }
  }

  async _note({ from, k, d }) {
    const p = this.peers.get(from)
    if (!p) return
    try {
      if (k === 'o') {
        await p.pc.setRemoteDescription({ type: 'offer', sdp: d })
        await p.pc.setLocalDescription(await p.pc.createAnswer())
        await gathered(p.pc)
        if (this.peers.get(from) === p) this._out.push({ to: from, k: 'a', d: p.pc.localDescription.sdp })
      } else if (k === 'a' && p.pc.signalingState === 'have-local-offer') {
        await p.pc.setRemoteDescription({ type: 'answer', sdp: d })
      }
    } catch { /* tried again after RETRY_MS */ }
  }

  _hangUp(pid) {
    const p = this.peers.get(pid)
    if (!p) return
    this.peers.delete(pid)
    try { p.pc.close() } catch { /* already closed */ }
    if (p.audio) {
      p.audio.pause()
      p.audio.srcObject = null
    }
    p.meter?.disconnect?.()
  }

  // How loud they are: Settings > Audio > Friends Voice Volume, and Mute.
  _volume(p) {
    if (!p.audio) return
    p.audio.muted = this.muted.includes(p.uid)
    p.audio.volume = Math.max(0, Math.min(1, (Number(this.game.settings.friendVoiceVolume ?? 100) / 100) * (Number(this.game.settings.masterVolume ?? 100) / 100)))
  }

  // A little "talking" light: how loud their voice is right now.
  _meter(p, stream) {
    try {
      this._ctx ||= new (window.AudioContext || window.webkitAudioContext)()
      const src = this._ctx.createMediaStreamSource(stream)
      const an = this._ctx.createAnalyser()
      an.fftSize = 256
      src.connect(an)
      p.meter = src
      p.analyser = an
    } catch { /* no meter - the voice still plays */ }
  }

  _talking(an) {
    if (!an) return false
    const buf = new Uint8Array(an.fftSize)
    an.getByteTimeDomainData(buf)
    let peak = 0
    for (const v of buf) peak = Math.max(peak, Math.abs(v - 128))
    return peak > 10
  }

  // Mic on/off (the box's button, the Voice Mic key).
  async toggleMic() {
    if (!voiceWanted(this.game) || this.net.lobby) {
      this.net.survival?._message?.(t(voiceAllowed(this.game) ? 'voiceTurnOnFirst' : 'voiceNeedSignIn'), 3)
      return false
    }
    if (this.micOn) {
      this.micOn = false
      for (const p of this.peers.values()) p.sender.replaceTrack(null).catch(() => {})
      this.stream?.getTracks().forEach((tr) => tr.stop())
      this.stream = null
      this._render()
      return true
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    } catch {
      this.net.survival?._message?.(t('voiceMicBlocked'), 4)
      return false
    }
    this.micOn = true
    const track = this.stream.getAudioTracks()[0] || null
    for (const p of this.peers.values()) p.sender.replaceTrack(track).catch(() => {})
    this._meter(this._mineMeter = {}, this.stream)
    this._render()
    return true
  }

  // Friend's name and Player ID from my Friend List.
  _friend(uid) {
    return (this.game.settings.savedFriends || []).find((f) => f?.uid === uid) || null
  }

  _mute(uid, on) {
    const list = this.muted.filter((u) => u !== uid)
    if (on) list.push(uid)
    this.game.settings.voiceMuted = list.slice(-200)
    saveSettings(this.game.settings)
    for (const p of this.peers.values()) this._volume(p)
    this._render()
  }

  // Report: pick a reason, it goes to the team, and they're muted for me.
  _report(uid) {
    const f = this._friend(uid)
    const name = f?.name || '?'
    const menu = this.box?.querySelector('.fv-report')
    if (!menu) return
    menu.hidden = false
    menu.innerHTML = `<div class="fv-report-title">${_escapeHtml(t('voiceReportWhy', { name }))}</div>`
      + REPORT_REASONS.map((r) => `<button type="button" class="fv-btn" data-fv-reason="${r}">${_escapeHtml(t(`voiceReason_${r}`))}</button>`).join('')
      + `<button type="button" class="fv-btn fv-cancel" data-fv-reason="">${_escapeHtml(t('voiceReportCancel'))}</button>`
    menu.dataset.uid = uid
  }

  _sendReport(uid, reason) {
    const f = this._friend(uid)
    const name = f?.name || ''
    this._mute(uid, true)
    const say = (key) => this.net.survival?._message?.(t(key, { name }), 4)
    if (!f?.playerId) return say('voiceReportedMuted')
    reportPlayer(this.game, { target: f.playerId, targetName: name, where: 'voice', text: `Voice chat: ${reason}` })
      .then(() => say('voiceReported'))
      .catch(() => say('liveReportFailed'))
  }

  _showBox() {
    if (this.box) return
    const box = document.createElement('div')
    box.id = 'friend-voice'
    box.className = 'friend-voice'
    box.innerHTML = '<button type="button" class="fv-mic" data-fv="mic"></button><div class="fv-list"></div><div class="fv-report" hidden></div>'
    box.addEventListener('pointerdown', (e) => e.stopPropagation())
    box.addEventListener('click', (e) => {
      e.stopPropagation()
      const b = e.target.closest('button')
      if (!b) return
      if (b.dataset.fv === 'mic') this.toggleMic()
      else if (b.dataset.fvMute) this._mute(b.dataset.fvMute, !this.muted.includes(b.dataset.fvMute))
      else if (b.dataset.fvReport) this._report(b.dataset.fvReport)
      else if ('fvReason' in b.dataset) {
        const menu = box.querySelector('.fv-report')
        if (b.dataset.fvReason) this._sendReport(menu.dataset.uid, b.dataset.fvReason)
        menu.hidden = true
      }
    })
    document.body.appendChild(box)
    this.box = box
    this._render()
    this._tick = setInterval(() => this._lights(), 150)
  }

  _render() {
    const box = this.box
    if (!box) return
    const mic = box.querySelector('.fv-mic')
    mic.classList.toggle('on', this.micOn)
    mic.innerHTML = `<span class="fv-dot"></span>${_escapeHtml(t(this.micOn ? 'voiceMicOn' : 'voiceMicOff'))}`
    mic.title = t('voiceMicHint')
    const list = box.querySelector('.fv-list')
    const rows = [...this.peers.values()].map((p) => {
      const f = this._friend(p.uid)
      const muted = this.muted.includes(p.uid)
      return `<div class="fv-row" data-pid="${_escapeHtml(p.pid)}"><span class="fv-talk"></span><span class="fv-name">${_escapeHtml(f?.name || '?')}${p.live ? '' : ` <i>${_escapeHtml(t('voiceConnecting'))}</i>`}</span>`
        + `<button type="button" class="fv-btn" data-fv-mute="${_escapeHtml(p.uid)}">${_escapeHtml(t(muted ? 'voiceUnmute' : 'voiceMute'))}</button>`
        + `<button type="button" class="fv-btn" data-fv-report="${_escapeHtml(p.uid)}">${_escapeHtml(t('voiceReport'))}</button></div>`
    })
    const empty = this._need === 'muted' ? t('voiceTeamMuted') : this._need === 'signin' ? t('voiceNeedSignIn') : t('voiceNoFriends')
    list.innerHTML = rows.length ? rows.join('') : `<div class="fv-empty">${_escapeHtml(empty)}</div>`
  }

  // Talking lights, a few times a second.
  _lights() {
    if (!this.box) return
    for (const p of this.peers.values()) {
      const row = this.box.querySelector(`.fv-row[data-pid="${CSS.escape(p.pid)}"] .fv-talk`)
      row?.classList.toggle('on', !this.muted.includes(p.uid) && this._talking(p.analyser))
    }
    this.box.querySelector('.fv-mic')?.classList.toggle('talking', this.micOn && this._talking(this._mineMeter?.analyser))
  }

  stop() {
    for (const pid of [...this.peers.keys()]) this._hangUp(pid)
    if (this.micOn) {
      this.micOn = false
      this.stream?.getTracks().forEach((tr) => tr.stop())
      this.stream = null
    }
    this._mineMeter?.meter?.disconnect?.()
    this._mineMeter = null
    clearInterval(this._tick)
    this.box?.remove()
    this.box = null
    this._ctx?.close?.().catch(() => {})
    this._ctx = null
  }
}
