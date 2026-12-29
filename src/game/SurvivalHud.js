// Play: the HUD, messages, XP bar and unlock pop-ups.
// Split out of BuildSurvival.js (2026-12-18, pure move); `surv` is the BuildSurvival.
import { audioEngine } from './Audio.js'
import { MSG_QUEUE_MAX, MSG_QUEUE_STALE } from './BuildSurvival.js'
import { COSMETICS, cosmeticName, newlyUnlocked, nextUnlock, nextUnlockText } from './Cosmetics.js'
import { DEFENSE_WAVES, EXTRACTION_HOLD, FUEL_CANS } from './PlayRules.js'
import { money } from './SocialSettings.js'
import { SPEEDRUN_WAVES } from './Speedrun.js'
import { TD_WAVES } from './TowerDefense.js'
import { xpToNextLevel } from './Xp.js'
import { t } from './i18n.js'

export function _ensureHud(surv) {
  if (surv._hud) return
  const hud = document.createElement('div')
  hud.id = 'build-play-hud'
  hud.innerHTML = `
    <div id="build-play-wave"><span class="top-bar-ground" aria-hidden="true"></span><span class="top-bar-ground" aria-hidden="true"></span><span id="build-play-wave-text"></span></div>
    <div id="build-play-msg"></div>
    <div id="build-play-health"><div id="build-play-health-fill"></div><span id="build-play-health-text"></span></div>
    <div id="build-play-ammo"></div>
    <div id="build-play-hurt"></div>
    <div id="loot-flash" aria-hidden="true"></div>
    <div id="build-play-hitdir" aria-hidden="true"></div>
    <div id="build-play-downed"></div>`
  document.body.appendChild(hud)
  surv._hud = hud
  const over = document.createElement('div')
  over.id = 'build-play-over'
  over.innerHTML = `
    <div class="build-play-over-card">
      <h2 id="build-play-over-title"></h2>
      <p id="build-play-over-text"></p>
      <p id="build-play-over-lives"></p>
      <p id="build-play-over-joke"></p>
      <p id="build-play-over-tip"></p>
      <p id="build-play-over-best"></p>
      <p id="build-play-over-p2" hidden></p>
      <p id="build-play-over-speedrun" hidden></p>
      <p id="build-play-over-unlock"></p>
      <div id="build-play-xp" style="display: none">
        <div class="build-play-xp-row"><b id="build-play-xp-level"></b><span id="build-play-xp-num"></span></div>
        <div class="build-play-xp-track"><i id="build-play-xp-fill"></i></div>
      </div>
      <div class="build-play-over-btns">
        <button type="button" id="build-play-again-btn"></button>
        <button type="button" id="build-play-back-btn"></button>
      </div>
    </div>
    <div id="build-play-levelup" role="dialog" aria-modal="true" style="display: none">
      <div class="build-play-levelup-card">
        <p id="build-play-levelup-title"></p>
        <div id="build-play-levelup-num"></div>
        <p id="build-play-levelup-reward"></p>
        <button type="button" id="build-play-levelup-ok"></button>
      </div>
    </div>`
  document.body.appendChild(over)
  surv._overEl = over
  over.querySelector('#build-play-levelup-ok').addEventListener('click', () => {
    over.querySelector('#build-play-levelup').style.display = 'none'
  })
  over.querySelector('#build-play-again-btn').addEventListener('click', () => {
    // The story with friends: again from Mission 1 (GoldFogNet.js).
    if (surv.goldFog?.online) {
      surv.goldFog.online.pressAgain()
      try { surv.bm.renderer.domElement.requestPointerLock()?.catch(() => {}) } catch { /* not available */ }
      return
    }
    // On a server: back on your feet in the same game.
    if (surv.net && !surv.net.closed) {
      // Out of lives (LivesRule.js): watch, or the host's new round.
      if (surv.lives?.onAgain()) return
      surv._respawn()
      try { surv.bm.renderer.domElement.requestPointerLock()?.catch(() => {}) } catch { /* not available */ }
      return
    }
    const fromMenu = surv.fromMenu
    // Couch Co-op carries on: same kind, same controller (stop() drops it).
    const couch = surv.couch ? { padIndex: surv.couch.padIndex, equal: surv.couch.equal, skinId: surv.couch.gear?.skinId } : null
    // Raid Again: the same friend's camp (CampRaid.js).
    const raid = surv.raid?.info || null
    // The Gold Fog story: the next mission, or this one again (GoldFog.js).
    const fog = surv.goldFog ? surv.goldFog.againMission() : null
    const part = surv.goldFog?.againPart() || 0
    surv.stop()
    if (raid) surv.bm._raidNext = raid
    if (fog !== null && surv.bm.game) surv.bm.game._goldFogNext = { mission: fog, part }
    surv._couchAgain = couch
    surv.start({ fromMenu })
    try { surv.bm.renderer.domElement.requestPointerLock()?.catch(() => {}) } catch { /* not available */ }
  })
  over.querySelector('#build-play-back-btn').addEventListener('click', () => {
    const fromMenu = surv.fromMenu
    surv.stop()
    if (fromMenu && surv.bm.game?._exitBuildMode) surv.bm.game._exitBuildMode()
  })
}

// Clears the big message at once (a panel opening over the middle).
export function _hideMessage(surv) {
  const el = document.getElementById('build-play-msg')
  if (el) el.style.opacity = '0'
  surv._msgLeft = 0
  surv._bannerLeft = 0
}

// In a first game the big messages wait while the controls hint is up,
// then the ones that waited take turns (2026-11-27 check-up: the hint,
// the Zombie Train news and four Zombie Book lines all landed at once -
// on phones on top of each other). Otherwise a new message replaces the
// old one, as before.
// A Zombie Card came in (ZombieCards.giveCard's result or null): say so after `ms`.
export function _cardFound(surv, got, ms = 0) {
  if (!got) return
  const key = got.isNew ? 'zcFoundNew' : 'zcFound'
  setTimeout(() => surv.active && surv._message(t(key, { card: t(`zcName_${got.id}`) }), 4), ms)
}

// `stale` (optional): returns true once a waiting message no longer fits.
export function _message(surv, text, seconds = 2.5, stale = null) {
  // (A banner made this very frame shows first: the message flashed up,
  // was cut off and came back - 2026-12-29.)
  if (surv.onboard?.hintBusy() || surv._msgQueue?.length || surv._bannerLeft > 0 || surv.lootFx?.bannerNext) {
    const q = (surv._msgQueue ||= [])
    if (q.length < MSG_QUEUE_MAX && !q.some((m) => m[0] === text)) q.push([text, seconds, surv._msgClock || 0, stale])
    return
  }
  surv._showMessage(text, seconds)
}

// Too important to wait or to stand behind a tip ("Everybody is down!"):
// the waiting ones and the controls hint go.
export function _urgentMessage(surv, text, seconds) {
  surv._msgQueue = []
  if (surv.onboard?.hintBusy()) surv.onboard.endHint()
  surv._showMessage(text, seconds)
}

// Loot news (ZombieLoot.js) is about right now: it shows at once instead
// of behind the waiting messages ("Fire Bullets! 10 seconds" came 7 s
// late, as it ran out - 5th first-5-minutes check, 2026-12-18). While the
// controls hint is up it goes first in the line.
export function _lootMessage(surv, text, seconds = 2.5, stale = null) {
  // (A rare drop's banner is up: right after it.)
  if (surv.onboard?.hintBusy() || surv._bannerLeft > 0) return _nextUp(surv, [text, seconds, surv._msgClock || 0, stale])
  surv._showMessage(text, seconds)
  surv._justSaid = [text, seconds, surv._msgClock || 0, stale]
}

// First in the line of waiting messages.
function _nextUp(surv, msg) {
  const q = (surv._msgQueue ||= [])
  for (let i = q.length - 1; i >= 0; i--) if (q[i][3]?.()) q.splice(i, 1)
  q.unshift(msg)
  if (q.length > MSG_QUEUE_MAX) q.pop()
}

// A rare drop's banner (LootFx.js): the middle message in its rarity's
// colour, on a ribbon. Nothing takes its place until it has been read;
// what was said in the same moment ("Lucky Guard...") comes right after.
export function _lootBanner(surv, text, rgb, seconds = 2.4) {
  if (surv.onboard?.hintBusy()) return _nextUp(surv, [text, seconds, surv._msgClock || 0, null, rgb])
  const said = surv._justSaid
  if (said && surv._msgLeft > 0 && (surv._msgClock || 0) - said[2] < 0.3) _nextUp(surv, said)
  surv._showMessage(text, seconds, rgb)
}

// rgb ("r, g, b"): a rare drop's banner.
export function _showMessage(surv, text, seconds, rgb = '') {
  const el = document.getElementById('build-play-msg')
  if (!el) return
  el.classList.remove('loot-big')
  // Chinese and Hindi fit fewer letters on a line.
  el.classList.toggle('long', !rgb && text.length * (/[\u0900-\u097f\u3000-\u9fff]/.test(text) ? 1.6 : 1) > 90)
  if (rgb) {
    el.style.setProperty('--loot-rgb', rgb)
    void el.offsetWidth
    el.classList.add('loot-big')
  }
  surv._bannerLeft = rgb ? seconds : 0
  surv._justSaid = rgb ? null : [text, seconds, surv._msgClock || 0, null]
  el.textContent = text
  el.style.opacity = '1'
  surv._msgLeft = seconds
}

// Each frame: the next waiting message once the screen is clear.
// Old or no-longer-true ones are dropped, never shown late.
export function _nextMessage(surv, dt = 0) {
  surv._msgClock = (surv._msgClock || 0) + dt
  const q = surv._msgQueue
  if (!q?.length) return
  for (let i = q.length - 1; i >= 0; i--) {
    const [, , at, stale] = q[i]
    if (surv._msgClock - at > MSG_QUEUE_STALE || stale?.()) q.splice(i, 1)
  }
  if (!q.length || surv._msgLeft > 0 || surv.onboard?.hintBusy() || surv.lootFx?.bannerNext) return
  const [text, seconds, , , rgb] = q.shift()
  surv._showMessage(text, seconds, rgb)
}

export function _renderHud(surv) {
  const set = (id, text) => {
    const el = document.getElementById(id)
    if (el) el.textContent = text
  }
  // The kills this wave still needs.
  const alive = surv._toSpawn
  const mode = surv.cfg?.mode
  // World Map: no waves - where you are and how long you've explored.
  if (surv.cfg?.noZombies) {
    const s = Math.floor((performance.now() - (surv._startedAt || 0)) / 1000)
    set('build-play-wave-text', surv.horde ? surv.horde.hudText() : surv.takeBack ? surv.takeBack.hudText() : surv.zboss ? surv.zboss.hudText() : surv.infection ? surv.infection.hudText() : surv.party ? surv.party.hudText() : surv.training ? surv.training.hudText() : surv.goldFog ? surv.goldFog.hudText() : surv.escape ? `${surv.escape.hudText()} · ${t('campCoins', { n: money(surv.bm.game?.settings, surv.coins) })} · ${t('buildPlayTime', { t: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` })}` : `${t('topBarModeWorldMap')} · ${t('campCoins', { n: money(surv.bm.game?.settings, surv.coins) })} · ${t('buildPlayTime', { t: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` })}`)
  }
  const waveText = mode === 'zombieDefense' || surv.speedrun || surv.td ? t('buildPlayWaveOf', { n: Math.max(1, surv.wave), max: surv.speedrun ? SPEEDRUN_WAVES : surv.td ? TD_WAVES : DEFENSE_WAVES }) : t('buildPlayWave', { n: Math.max(1, surv.wave) })
  const secs = Math.floor((performance.now() - (surv._startedAt || 0)) / 1000)
  const timeText = mode === 'zombieRush' ? ` · ${t('buildPlayTime', { t: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` })}` : ''
  let extractText = ''
  if (mode === 'zombieExtraction') {
    const ex = surv._extract
    const fuel = surv.fuel
    if (!ex && !fuel?.placed) extractText = ` · ${t('fuelLooking')}`
    else if (!ex) extractText = ` · ${t('fuelHud', { n: fuel.got, m: FUEL_CANS, d: Math.round(fuel.nearest() ?? 0) })}`
    else if (ex.takeoff != null) extractText = ` · ${t('extractionTakeOff')}`
    else if (!ex.landed) extractText = ` · ${t('extractionComing')}`
    else if (ex.hold > 0) extractText = ` · ${t('extractionHolding', { s: Math.ceil(EXTRACTION_HOLD - ex.hold) })}`
    else extractText = ` · ${t('extractionDistance', { n: Math.round(ex.dist ?? 0) })}`
  }
  if (surv.zone) extractText = ` · ${surv.zone.hudText()}`
  if (surv.td) extractText = ` · ${surv.td.hudText()}`
  const serverText = surv.net && !surv.net.closed ? ` · ${t('serverHudLine', { name: surv.net.name, n: surv.net.players.size + 1 })}` : ''
  // Between waves: when the next one comes, not "0 left" (that read as
  // a wave over with nothing killed).
  const leftText = alive === 0 && surv._breakTimer > 0 ? t('buildPlayNextWaveIn', { n: Math.ceil(surv._breakTimer) }) : t('buildPlayZombiesLeft', { n: alive })
  if (!surv.cfg?.noZombies) set('build-play-wave-text', `${waveText} · ${leftText}${surv.td ? '' : ` · ${t('buildPlayKills', { n: surv.kills })}`}${surv.camp || surv.td ? ` · ${t('campCoins', { n: money(surv.bm.game?.settings, surv.coins) })}` : ''}${timeText}${extractText}${serverText}`)
  // A mode's own health (Deathmatch, PartyDeathmatch.myHp) shows instead.
  const modeHp = surv.party?.ext?.myHp?.() ?? null
  const hpNow = modeHp ?? surv.health
  // (Deathmatch's Tough perk: more than 100.)
  const hpMax = modeHp !== null ? surv.party?.ext?.myMaxHp?.() || 100 : surv.maxHealth || 100
  const fill = document.getElementById('build-play-health-fill')
  if (fill) fill.style.width = `${Math.max(0, Math.min(100, (hpNow / hpMax) * 100))}%`
  set('build-play-health-text', `${Math.max(0, Math.ceil(hpNow))}${modeHp === null && surv.armor > 0 ? ` + ${Math.ceil(surv.armor)}` : ''}`)
  // The Flamethrower burns fuel, not bullets (2026-10-17): a fuel tank
  // bar and how many spare tanks are left instead of "99 / 300".
  const ammoEl = document.getElementById('build-play-ammo')
  if (surv.weapon.fuel && ammoEl) {
    const pct = Math.max(0, Math.min(100, (surv.mag / (surv.magSize() || 1)) * 100))
    const tanks = Number.isFinite(surv.reserve) ? Math.floor(surv.reserve / (surv.weapon.mag || 1)) : '∞'
    const label = surv._reloadLeft > 0 ? t('buildPlayRefueling') : t('buildPlayFuel')
    ammoEl.innerHTML = `<span class="fuel-tank"><span class="fuel-label">${label}</span><span class="fuel-bar"><span style="width:${pct.toFixed(1)}%"></span></span><span class="fuel-spare">${t('buildPlayFuelSpare', { n: tanks })}</span></span>`
    return
  }
  // Empty hands (or a rod, a pie, blocks) in a party mode: no "Fang" (the knife's name) there.
  if (surv.party?.handsOnly && !surv.party.ext?.gunName) return set('build-play-ammo', '')
  const ammo = Number.isFinite(surv.mag) ? `${surv.mag} / ${Number.isFinite(surv.reserve) ? surv.reserve : '∞'}` : surv.gunName(surv.weaponId, 'weaponMelee')
  set('build-play-ammo', surv._reloadLeft > 0 ? t('buildPlayReloading') : `${ammo}${surv.fireRounds?.hudText() || ''}`)
}

// Reasons to come back (2026-10-31): a hat or cape this game unlocked
// pops up on the card ("New hat unlocked!"); otherwise the one you're
// closest to ("3 more games for the Red Cape!"). Homepage games only
// (the ones that count toward them).
export function _showUnlock(_surv, before, after, won = false) {
  const el = document.getElementById('build-play-over-unlock')
  if (!el) return
  el.classList.remove('new')
  const fresh = before && after ? newlyUnlocked(before, after) : []
  if (fresh.length) {
    const id = fresh[0]
    el.textContent = `${t(COSMETICS[id].slot === 'hat' ? 'unlockNewHat' : 'unlockNewCape', { name: cosmeticName(id) })} ${t('unlockWearHint')}`
    void el.offsetWidth
    el.classList.add('new')
    try { audioEngine.playLevelUp?.() } catch { /* no audio */ }
  } else el.textContent = before && after ? nextUnlockText(nextUnlock(after, won ? ['deaths'] : [])) : ''
  el.style.display = el.textContent ? '' : 'none'
}

// Kirka-style XP bar on the You Died card (2026-10-26, Gaymi): it fills
// from where your level was to where it is now; each time it reaches
// the end it starts again, and once it's done a LEVEL UP card pops up
// with the new level and the coins it gave (ProgressUI 'end').
export function _showXpBar(surv, reward) {
  const box = document.getElementById('build-play-xp')
  if (!box) return
  cancelAnimationFrame(surv._xpAnim || 0)
  document.getElementById('build-play-levelup').style.display = 'none'
  const from = reward?.levelBefore
  const to = reward?.levelAfter
  if (!from || !to || !reward.xp) { box.style.display = 'none'; return }
  box.style.display = ''
  const levelEl = document.getElementById('build-play-xp-level')
  const numEl = document.getElementById('build-play-xp-num')
  const fill = document.getElementById('build-play-xp-fill')
  const fmt = (n) => Math.round(n).toLocaleString()
  // One stretch per level the bar passes through: from a to b XP into it.
  const legs = []
  for (let lv = from.level; lv <= to.level; lv++) {
    legs.push({ lv, a: lv === from.level ? from.into : 0, b: lv === to.level ? to.into : xpToNextLevel(lv) })
  }
  const draw = (lv, into) => {
    const need = xpToNextLevel(lv)
    levelEl.textContent = t('levelsLevel', { n: lv })
    numEl.textContent = t('levelsProgress', { into: fmt(into), need: fmt(need), next: lv + 1 })
    fill.style.width = `${Math.min(100, (into / need) * 100)}%`
  }
  let leg = 0
  let start = performance.now()
  const LEG_MS = 900
  const step = (now) => {
    const L = legs[leg]
    const k = Math.min(1, (now - start) / LEG_MS)
    draw(L.lv, L.a + (L.b - L.a) * (1 - (1 - k) * (1 - k)))
    if (k < 1) { surv._xpAnim = requestAnimationFrame(step); return }
    if (leg < legs.length - 1) {
      leg++
      start = now
      surv._xpAnim = requestAnimationFrame(step)
      return
    }
    if (to.level > from.level) surv._showLevelUp(to.level, reward.levelCoins)
  }
  draw(from.level, from.into)
  surv._xpAnim = requestAnimationFrame(step)
}

export function _showLevelUp(_surv, level, coins) {
  const pop = document.getElementById('build-play-levelup')
  if (!pop) return
  document.getElementById('build-play-levelup-title').textContent = t('levelUpTitle')
  document.getElementById('build-play-levelup-num').textContent = String(level)
  document.getElementById('build-play-levelup-reward').textContent = coins ? t('levelUpReward', { n: coins.toLocaleString() }) : ''
  document.getElementById('build-play-levelup-ok').textContent = t('levelUpOk')
  pop.style.display = 'flex'
  try { audioEngine.playLevelUp?.() } catch { /* no audio */ }
}
