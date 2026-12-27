// Getting into a game: Play and the Map Editor (fading out, loading
// BuildMode, entering/leaving), the Game Mode picks that become the run's
// config, difficulty, and the editor's automatic resolution.
//
// Moved out of Game.js (2026-10-16, bit by bit - see CLAUDE.md). Plain functions
// taking `game`, all state on the Game instance; Game.js keeps a one-line
// stand-in for each, so callers are unchanged.
import { blockPausedMode } from './PausedModes.js'
import { DM_WEATHER_PRESETS, DM_WEATHER_ALL, dmTimePick, dmWeatherPick } from './DeathmatchNight.js'
import { DIFFICULTY_PRESETS, EDITOR_FADE_OUT_MS, FADE_IN_FAST_MS, FADE_IN_SLOW_MS, FADE_LAG_FRAME_MS, FADE_LAG_LOAD_MS, PLAY_FADE_MS, saveSettings } from './Game.js'
import { seedFromText } from './OpenWorld.js'
import { PlayNet } from './PlayNet.js'
import { loadEarthTerrain } from './EarthTerrain.js'
import { playConfig } from './PlayRules.js'
import { DM_MODES_FFA, DM_MODES_TEAM } from './DeathmatchModes.js'
import { rankLine } from './DeathmatchRanked.js'
import { t } from './i18n.js'
import { fadeTip } from './GameplayAssist.js'
import { isFirstGame } from './PlayOnboarding.js'
import { GRAPHICS_LEVELS } from './GraphicsLevels.js'
import { dropBuyUndo } from './BuyUndo.js'

export function _bindDifficulty(game) {
  for (const btn of game.difficultyBtns) {
    btn.classList.toggle('active', btn.dataset.difficulty === game.settings.difficulty)
    btn.addEventListener('click', () => {
      const id = btn.dataset.difficulty
      if (!DIFFICULTY_PRESETS[id]) return
      game.settings.difficulty = id
      saveSettings(game.settings)
      game.difficulty = DIFFICULTY_PRESETS[id]
      for (const b of game.difficultyBtns) b.classList.toggle('active', b === btn)
    })
  }
}

// Game Modes grid (Choose Your Challenge) - single-select like Choose
// Class's role/loadout buttons above, not the general checkbox mutators
// list. Locked (Coming Soon) entries carry a real `disabled` attribute
// in the HTML, so they never reach this click handler at all - no extra
// guard needed here for those. zombieDefense/bossHunt/zombieRush each
// just flip the matching settings.mutators.* flag Map 1's run setup
// (PlayRules.playConfig) reads.
export function _bindGameModeSelect(game) {
  for (const btn of game.gameModeSelectBtns) {
    btn.classList.toggle('active', btn.dataset.gameMode === game.settings.selectedGameMode)
    btn.addEventListener('click', () => {
      const mode = btn.dataset.gameMode
      const wasZombieRush = game.settings.selectedGameMode === 'zombieRush'
      const isZombieRush = mode === 'zombieRush'
      game.settings.selectedGameMode = mode
      game.settings.mutators.zombieDefense = mode === 'zombieDefense'
      game.settings.mutators.bossHunt = mode === 'bossHunt'
      game.settings.mutators.zombieRush = isZombieRush
      // Zombie Rush's "limited resources" - reuses Iron Mode's existing
      // no-Trader/no-Shop-spending restriction rather than a new one.
      // Only touched on an actual enter/exit of Zombie Rush (not on
      // every click, e.g. re-clicking the already-active tile or
      // switching between two other modes) - forcing it on remembers
      // whatever the player's own Iron Mode checkbox was set to first,
      // so leaving Zombie Rush restores their real preference instead
      // of always resetting it to off. Also re-syncs the actual
      // checkbox in the Mutators panel, which otherwise silently
      // disagreed with settings.mutators.ironMode.
      if (isZombieRush && !wasZombieRush) {
        game._ironModeBeforeZombieRush = game.settings.mutators.ironMode
        game.settings.mutators.ironMode = true
      } else if (!isZombieRush && wasZombieRush) {
        game.settings.mutators.ironMode = game._ironModeBeforeZombieRush ?? false
      }
      if (game.mutatorIronMode) game.mutatorIronMode.checked = game.settings.mutators.ironMode
      saveSettings(game.settings)
      for (const b of game.gameModeSelectBtns) b.classList.toggle('active', b === btn)
      game._dmModeShow?.()
    })
  }
  _bindTdmSize(game)
  _bindDmMap(game)
  _bindDmMode(game)
  _bindDmBots(game)
  _bindDmRound(game)
  _bindDmNight(game)
  _bindDmRanked(game)
}

// Deathmatch's Match row (2026-12-02, DeathmatchRanked.js): Casual or
// Ranked (settings.dmRanked). Ranked plays fixed rules, so the rows it
// sets itself (mode, bots, round length, kill target, power-ups) are
// greyed out and can't be clicked while it's on. The line under the row
// shows your rank. Picking one also picks Deathmatch unless a Deathmatch
// is already picked.
const RANKED_LOCKS = ['dm-mode-row', 'dm-bot-row', 'dm-round-row', 'dm-target-row', 'dm-power-row']
function _bindDmRanked(game) {
  const row = document.getElementById('dm-ranked-row')
  if (!row || row.dataset.bound) return
  row.dataset.bound = '1'
  const btns = row.querySelectorAll('.dm-ranked-btn')
  const show = () => {
    const on = game.settings.dmRanked === true
    for (const b of btns) b.classList.toggle('active', (b.dataset.dmRanked === 'ranked') === on)
    for (const id of RANKED_LOCKS) {
      const r = document.getElementById(id)
      if (!r) continue
      r.classList.toggle('dm-ranked-lock', on)
      for (const el of r.querySelectorAll('button, input, select')) el.disabled = on
    }
    const line = document.getElementById('dm-rank-line')
    if (line) line.textContent = rankLine(game.careerStats)
  }
  game._dmRankedShow = show
  for (const b of btns) {
    b.addEventListener('click', () => {
      game.settings.dmRanked = b.dataset.dmRanked === 'ranked'
      saveSettings(game.settings)
      show()
      if (!['deathmatch', 'teamDeathmatch'].includes(game.settings.selectedGameMode)) document.getElementById('game-mode-deathmatch')?.click()
    })
  }
  show()
}

// Deathmatch's mode row (Game Mode > Deathmatch, DeathmatchModes.js):
// Gun Game, One in the Chamber, Juggernaut (free for all only), Kill
// Confirmed (Team Deathmatch only), Classic, Sharpshooter Roulette,
// Hardpoint (both). Picking one picks a Deathmatch it fits; picking the
// other Deathmatch puts a mode that doesn't fit back to Classic. Saved as
// settings.dmVariant.
const DM_TEAM_MODES = DM_MODES_TEAM.filter((m) => !DM_MODES_FFA.includes(m))
const DM_FFA_MODES = DM_MODES_FFA.filter((m) => !DM_MODES_TEAM.includes(m))
function _bindDmMode(game) {
  const row = document.getElementById('dm-mode-row')
  if (!row || row.dataset.bound) return
  row.dataset.bound = '1'
  const btns = [...row.querySelectorAll('[data-dm-mode]')]
  const show = () => {
    const mode = game.settings.selectedGameMode
    let id = btns.some((b) => b.dataset.dmMode === game.settings.dmVariant) ? game.settings.dmVariant : 'classic'
    const team = DM_TEAM_MODES.includes(id)
    if ((mode === 'teamDeathmatch' && DM_FFA_MODES.includes(id)) || (mode === 'deathmatch' && team)) {
      id = 'classic'
      game.settings.dmVariant = id
      saveSettings(game.settings)
    }
    for (const b of btns) b.classList.toggle('active', b.dataset.dmMode === id)
  }
  game._dmModeShow = show
  for (const b of btns) {
    b.addEventListener('click', () => {
      const id = b.dataset.dmMode
      game.settings.dmVariant = id
      saveSettings(game.settings)
      const mode = game.settings.selectedGameMode
      if (DM_TEAM_MODES.includes(id)) {
        if (mode !== 'teamDeathmatch') document.getElementById('game-mode-team-deathmatch')?.click()
      } else if (DM_FFA_MODES.includes(id) || !['deathmatch', 'teamDeathmatch'].includes(mode)) {
        if (mode !== 'deathmatch') document.getElementById('game-mode-deathmatch')?.click()
      }
      show()
    })
  }
  show()
}

// Deathmatch's map row (Game Mode > Deathmatch): Small Town, Military
// Base, Docks, Rooftops, Supermarket, Castle, Floating Islands, Pirate Cove,
// Space Station, Jungle Temple or Snowy Village, for both Deathmatches. Picking one also picks Deathmatch unless a
// Deathmatch is already picked. Saved as settings.dmMap.
function _bindDmMap(game) {
  const row = document.getElementById('dm-map-row')
  if (!row || row.dataset.bound) return
  row.dataset.bound = '1'
  // (The buttons are the map list - DeathmatchMaps.js stays out of the
  // homepage's download; an unknown saved id shows Small Town.)
  const btns = [...row.querySelectorAll('[data-dm-map]')]
  // Custom: your filled Map Editor slots, with their pictures (read from
  // storage only when the row shows, never per frame).
  const pick = document.getElementById('dm-custom-pick')
  const slotRow = document.getElementById('dm-custom-row')
  const none = document.getElementById('dm-custom-none')
  const filled = () => {
    const out = []
    for (let i = 0; i < 10; i++) {
      try {
        if (localStorage.getItem(`buildmode-slot-${i}`)) out.push({ i, thumb: localStorage.getItem(`buildmode-thumb-${i}`) })
      } catch {
        // No storage - no slots.
      }
    }
    return out
  }
  const showSlots = () => {
    if (!pick || !slotRow) return
    pick.hidden = game.settings.dmMap !== 'custom'
    if (pick.hidden) return
    const slots = filled()
    if (slots.length && !slots.some((s) => s.i === game.settings.dmCustomSlot)) {
      game.settings.dmCustomSlot = slots[0].i
      saveSettings(game.settings)
    }
    slotRow.replaceChildren(...slots.map(({ i, thumb }) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'tdm-size-btn dm-custom-btn'
      b.dataset.dmSlot = String(i)
      b.textContent = t('buildSlotName', { n: i + 1 })
      b.setAttribute('aria-label', t('dmCustomSlotAria', { n: i + 1 }))
      // Only a data: picture from this device's own save (never put in HTML).
      if (typeof thumb === 'string' && thumb.startsWith('data:image/')) {
        b.classList.add('has-thumb')
        b.style.backgroundImage = `url("${thumb.replace(/["\\]/g, '')}")`
      }
      b.classList.toggle('active', i === game.settings.dmCustomSlot)
      b.addEventListener('click', () => {
        game.settings.dmCustomSlot = i
        saveSettings(game.settings)
        showSlots()
      })
      return b
    }))
    slotRow.hidden = !slots.length
    if (none) none.hidden = !!slots.length
  }
  const show = () => {
    const id = btns.some((b) => b.dataset.dmMap === game.settings.dmMap) ? game.settings.dmMap : 'smallTown'
    for (const b of btns) b.classList.toggle('active', b.dataset.dmMap === id)
    showSlots()
  }
  game._dmMapShow = show
  for (const b of btns) {
    b.addEventListener('click', () => {
      game.settings.dmMap = b.dataset.dmMap
      saveSettings(game.settings)
      show()
      if (!['deathmatch', 'teamDeathmatch'].includes(game.settings.selectedGameMode)) document.getElementById('game-mode-deathmatch')?.click()
    })
  }
  show()
}

// Deathmatch's bot difficulty row (Game Mode > Deathmatch): Easy, Normal,
// Hard, or Custom - a box for 25 to 200 (percent of Normal). For both
// Deathmatches; picking one also picks Deathmatch unless a Deathmatch is
// already picked. Saved as settings.dmBotSkill (PartyDeathmatch.js uses it).
const DM_BOT_PRESETS = [50, 100, 150]
function _bindDmBots(game) {
  const row = document.getElementById('dm-bot-row')
  const box = document.getElementById('dm-bot-input')
  if (!row || !box || row.dataset.bound) return
  row.dataset.bound = '1'
  const btns = row.querySelectorAll('.dm-bot-btn')
  let custom = !DM_BOT_PRESETS.includes(game.settings.dmBotSkill)
  const show = () => {
    const n = game.settings.dmBotSkill
    for (const b of btns) b.classList.toggle('active', b.dataset.dmBot === 'custom' ? custom : !custom && Number(b.dataset.dmBot) === n)
    box.hidden = !custom
    box.value = String(n)
    box.setAttribute('aria-label', t('dmBotAria'))
  }
  const pickMode = () => {
    if (!['deathmatch', 'teamDeathmatch'].includes(game.settings.selectedGameMode)) document.getElementById('game-mode-deathmatch')?.click()
  }
  for (const b of btns) {
    b.addEventListener('click', () => {
      custom = b.dataset.dmBot === 'custom'
      if (!custom) game.settings.dmBotSkill = Number(b.dataset.dmBot)
      saveSettings(game.settings)
      show()
      pickMode()
      if (custom) box.focus()
    })
  }
  box.addEventListener('change', () => {
    const n = Math.round(Number(box.value))
    game.settings.dmBotSkill = Number.isFinite(n) && box.value !== '' ? Math.max(25, Math.min(200, n)) : 100
    saveSettings(game.settings)
    show()
    pickMode()
  })
  show()
}

// Deathmatch round settings (2026-11-29, Game Mode > Deathmatch,
// DeathmatchRound.js): round length 3 / 5 / 10 min or Custom (1-30), kill
// target Off / 25 / 50 or Custom (5-200), power-ups On / Off. Like the bot
// row: picking one also picks Deathmatch unless a Deathmatch is picked.
function _bindDmRound(game) {
  const pickMode = () => {
    if (!['deathmatch', 'teamDeathmatch'].includes(game.settings.selectedGameMode)) document.getElementById('game-mode-deathmatch')?.click()
  }
  _presetRow(game, { row: 'dm-round-row', box: 'dm-round-input', attr: 'dmRound', key: 'dmRoundMin', presets: [3, 5, 10], min: 1, max: 30, def: 5, aria: 'dmRoundAria', pickMode })
  _presetRow(game, { row: 'dm-target-row', box: 'dm-target-input', attr: 'dmTarget', key: 'dmKillTarget', presets: [0, 25, 50], min: 5, max: 200, def: 25, aria: 'dmTargetAria', pickMode })
  const row = document.getElementById('dm-power-row')
  if (!row || row.dataset.bound) return
  row.dataset.bound = '1'
  const btns = row.querySelectorAll('.dm-power-btn')
  const show = () => {
    for (const b of btns) b.classList.toggle('active', (b.dataset.dmPower === 'on') === (game.settings.dmPowerUps !== false))
  }
  for (const b of btns) {
    b.addEventListener('click', () => {
      game.settings.dmPowerUps = b.dataset.dmPower === 'on'
      saveSettings(game.settings)
      show()
      pickMode()
    })
  }
  show()
}

// Deathmatch's Time and Weather rows (2026-11-29, DeathmatchNight.js).
// Time: Normal / Day / Sunset / Night / Lights Out, or Custom - a box for
// the hour (0-23). Weather: Normal / Clear / Rain / Fog / Storm / Snow, or
// Custom - a list of every weather. Like the other rows: picking one also
// picks Deathmatch unless a Deathmatch is already picked.
function _bindDmNight(game) {
  const pickMode = () => {
    if (!['deathmatch', 'teamDeathmatch'].includes(game.settings.selectedGameMode)) document.getElementById('game-mode-deathmatch')?.click()
  }
  const tRow = document.getElementById('dm-time-row')
  const tBox = document.getElementById('dm-time-input')
  if (tRow && tBox && !tRow.dataset.bound) {
    tRow.dataset.bound = '1'
    const btns = tRow.querySelectorAll('.dm-time-btn')
    let custom = Number.isInteger(game.settings.dmTime)
    const show = () => {
      const v = dmTimePick(game.settings.dmTime)
      for (const b of btns) b.classList.toggle('active', b.dataset.dmTime === 'custom' ? custom : !custom && b.dataset.dmTime === v)
      tBox.hidden = !custom
      tBox.value = String(Number.isInteger(v) ? v : 22)
      tBox.setAttribute('aria-label', t('dmTimeAria'))
    }
    for (const b of btns) {
      b.addEventListener('click', () => {
        custom = b.dataset.dmTime === 'custom'
        game.settings.dmTime = custom ? (Number.isInteger(game.settings.dmTime) ? game.settings.dmTime : 22) : b.dataset.dmTime
        saveSettings(game.settings)
        show()
        pickMode()
        if (custom) tBox.focus()
      })
    }
    tBox.addEventListener('change', () => {
      const n = Math.round(Number(tBox.value))
      game.settings.dmTime = Number.isFinite(n) && tBox.value !== '' ? Math.max(0, Math.min(23, n)) : 22
      saveSettings(game.settings)
      show()
      pickMode()
    })
    show()
  }
  const wRow = document.getElementById('dm-weather-row')
  const sel = document.getElementById('dm-weather-select')
  if (wRow && sel && !wRow.dataset.bound) {
    wRow.dataset.bound = '1'
    const btns = wRow.querySelectorAll('.dm-weather-btn')
    let custom = !DM_WEATHER_PRESETS.includes(dmWeatherPick(game.settings.dmWeather))
    const fill = () => {
      sel.replaceChildren(...DM_WEATHER_ALL.map((w) => {
        const o = document.createElement('option')
        o.value = w
        o.textContent = t(`buildWeather_${w}`)
        return o
      }))
    }
    const show = () => {
      const v = dmWeatherPick(game.settings.dmWeather)
      for (const b of btns) b.classList.toggle('active', b.dataset.dmWeather === 'custom' ? custom : !custom && b.dataset.dmWeather === v)
      sel.hidden = !custom
      fill()
      sel.value = DM_WEATHER_ALL.includes(v) ? v : 'blizzard'
      sel.setAttribute('aria-label', t('dmWeatherAria'))
    }
    for (const b of btns) {
      b.addEventListener('click', () => {
        custom = b.dataset.dmWeather === 'custom'
        const was = dmWeatherPick(game.settings.dmWeather)
        game.settings.dmWeather = custom ? (DM_WEATHER_PRESETS.includes(was) ? 'blizzard' : was) : b.dataset.dmWeather
        saveSettings(game.settings)
        show()
        pickMode()
        if (custom) sel.focus()
      })
    }
    sel.addEventListener('change', () => {
      game.settings.dmWeather = dmWeatherPick(sel.value)
      saveSettings(game.settings)
      show()
      pickMode()
    })
    show()
  }
}

// A row of number presets plus Custom (a number box, min..max).
function _presetRow(game, o) {
  const row = document.getElementById(o.row)
  const box = document.getElementById(o.box)
  if (!row || !box || row.dataset.bound) return
  row.dataset.bound = '1'
  const btns = row.querySelectorAll('button')
  let custom = !o.presets.includes(game.settings[o.key])
  const show = () => {
    const n = game.settings[o.key]
    for (const b of btns) b.classList.toggle('active', b.dataset[o.attr] === 'custom' ? custom : !custom && Number(b.dataset[o.attr]) === n)
    box.hidden = !custom
    box.value = String(n || o.def)
    box.setAttribute('aria-label', t(o.aria))
  }
  for (const b of btns) {
    b.addEventListener('click', () => {
      custom = b.dataset[o.attr] === 'custom'
      if (!custom) game.settings[o.key] = Number(b.dataset[o.attr])
      else if (!(game.settings[o.key] >= o.min)) game.settings[o.key] = o.def
      saveSettings(game.settings)
      show()
      o.pickMode()
      if (custom) box.focus()
    })
  }
  box.addEventListener('change', () => {
    const n = Math.round(Number(box.value))
    game.settings[o.key] = Number.isFinite(n) && box.value !== '' ? Math.max(o.min, Math.min(o.max, n)) : o.def
    saveSettings(game.settings)
    show()
    o.pickMode()
  })
  show()
}

// Team Deathmatch's size row (Game Mode > Deathmatch): 2v2, 4v4, or
// Custom - a box for 1 to 4 players a side. Picking one also picks Team
// Deathmatch. Saved as settings.tdmSize (players a side).
function _bindTdmSize(game) {
  const row = document.getElementById('tdm-size-row')
  const box = document.getElementById('tdm-size-input')
  if (!row || !box || row.dataset.bound) return
  row.dataset.bound = '1'
  const btns = row.querySelectorAll('.tdm-size-btn')
  let custom = ![2, 4].includes(game.settings.tdmSize)
  const show = () => {
    const n = game.settings.tdmSize
    for (const b of btns) b.classList.toggle('active', b.dataset.tdmSize === 'custom' ? custom : !custom && Number(b.dataset.tdmSize) === n)
    box.hidden = !custom
    box.value = String(n)
    box.setAttribute('aria-label', t('tdmSizeAria'))
  }
  const pickMode = () => {
    if (game.settings.selectedGameMode !== 'teamDeathmatch') document.getElementById('game-mode-team-deathmatch')?.click()
  }
  for (const b of btns) {
    b.addEventListener('click', () => {
      custom = b.dataset.tdmSize === 'custom'
      if (!custom) game.settings.tdmSize = Number(b.dataset.tdmSize)
      saveSettings(game.settings)
      show()
      pickMode()
      if (custom) box.focus()
    })
  }
  box.addEventListener('change', () => {
    const n = Math.round(Number(box.value))
    game.settings.tdmSize = Number.isFinite(n) ? Math.max(1, Math.min(4, n)) : 4
    saveSettings(game.settings)
    show()
    pickMode()
  })
  show()
}

// The editor's code (BuildMode.js and everything it imports) - one
// download shared by the idle preload and _enterBuildMode.
export function _preloadBuildMode(game) {
  if (!game._buildModeImport) {
    game._buildModeImport = import('./BuildMode.js')
    game._buildModeImport.catch(() => { game._buildModeImport = null })
  }
  return game._buildModeImport
}

// Build Mode - a standalone block-placing sandbox (see BuildMode.js's own
// comment), reachable from the homepage. Reuses this.menu's existing
// hide/show pattern (same as starting a real run) rather than a new panel.
// map: 'map3' opens the ready-made Map 3 city (Map3Generator.js); 'map2'
// leaves it for the player's own slots. Omitted keeps the last slot.
// play: start Play (zombie waves, BuildSurvival.js) on it straight away -
// Game Mode's Map 3 + the Play button.
// server: a server joined or made from the Global panel (ServerBrowser.js)
// - the run is played with the others on it (PlayNet.js).
// replay: a Game Replay to watch (ReplayTheater.js): its land, no zombies.
export async function _enterBuildMode(game, { map, play = false, server = null, replay = null } = {}) {
  // A second click while the code is still downloading does nothing.
  if (game._enteringBuildMode) return
  if (play && !server && !replay && blockPausedMode(game)) return
  // A Shop buy can't be undone once a game starts (BuyUndo.js); the
  // game recap card closes too (SessionRecap.js).
  dropBuyUndo()
  game.sessionRecap?.hide()
  // No "Loading Map Editor..." screen any more (2026-10-10, Gaymi: "dont
  // make it loading game just load the game"): the homepage stays up
  // while the code loads (already fetched in the background, see
  // _preloadBuildMode) and is hidden in the same frame the map appears.
  // Play fades the screen to black first and does the heavy part (the
  // code, building Map 1) while it's dark, then fades back in on the map
  // - a smooth fade instead of the homepage freezing for a moment
  // (2026-10-10, "make it just slowly fade when it's loading instead of
  // making the page lag").
  game._enteringBuildMode = true
  try {
    // The Map Editor fades too (2026-10-12): a quick dip to black, then
    // a fade back in whose speed follows how heavy the load was.
    game._fadeStartedAt = performance.now()
    await game._fadeScreen(1, play ? PLAY_FADE_MS : EDITOR_FADE_OUT_MS)
    if (typeof game.buildMode.enter !== 'function') {
      const { BuildMode } = await game._preloadBuildMode()
      game.buildMode = new BuildMode(game.renderer, game)
    }
    // The World Map mode's real land (EarthTerrain.js) loads while the
    // screen is dark, so you (and friends joining) are never placed on
    // land that changes once it arrives.
    if (play && (server?.world?.earth || replay?.world?.earth || (!server && game._playConfig?.()?.mode === 'worldMap'))) await loadEarthTerrain()
  } catch (e) {
    game._fadeScreen(0)
    throw e
  } finally {
    game._enteringBuildMode = false
  }
  // Every other nav button routes through trackAndOpen/_open*Panel(),
  // which calls _closeAllMenuPanels() first (see that function's own
  // comment on the z-index/stacking bug game prevents). Build Mode
  // isn't one of those panels (it hides game.menu itself instead), but
  // the panels themselves are siblings of #menu, not children of it -
  // hiding #menu does NOT hide an already-open panel. Currently
  // unreachable through a normal click (every panel sits at a higher
  // z-index than #menu and blocks the nav button underneath), but
  // calling it here too is a one-line no-op the rest of the time and
  // closes the gap for any future path that reaches _enterBuildMode()
  // without going through a blocked nav click first.
  game._closeAllMenuPanels()
  // Deferred a tick (queueMicrotask, not called inline here) - the
  // _closeAllMenuPanels() call above, when it actually closes something
  // (e.g. entering from the Map 2 tile in the Game Mode panel), flips a
  // routable panel's display:none, which _bindPanelRouting's own
  // MutationObserver reacts to on its OWN microtask by pushing '/' (no
  // routable panel reads as "open" anymore - Build Mode isn't one of
  // _routes). That observer microtask was queued first (the mutation
  // happened above, before game line), so an inline pushState here would
  // still lose the race and get silently overwritten back to '/' the
  // instant the observer's callback ran. Queueing game one as its own
  // microtask puts it strictly after the observer's in the same FIFO
  // queue, so '/map-editor' is the last write and actually sticks -
  // verified live (was reproducibly overwritten back to '/' without
  // game). Harmless no-op when entered from the bare homepage nav
  // button instead (nothing closes, no mutation, no race to lose).
  // Playing (Play, joining or making a server) isn't the Map Editor, so
  // the address bar never says /map-editor then (2026-10-26, Gaymi: "just
  // make it show gayz vercel app then the join") - PlayNet adds ?join=.
  queueMicrotask(() => {
    if (play) {
      if (location.pathname === '/map-editor') history.replaceState({}, '', '/')
    } else if (location.pathname !== '/map-editor') history.pushState({}, '', '/map-editor')
  })
  // A homepage toast still fading out (e.g. the backup reminder) would
  // otherwise sit over the editor.
  if (game.loreToast) game.loreToast.classList.remove('show')
  // Build Mode is a standalone sandbox with its own scene/camera, but it
  // reuses the same shared renderer/DOM as the zombie survival game (see
  // BuildMode.js's own comment) - so any real-run HUD element that was
  // left visible (health/armor, weather overlay, etc.) sits on top of it
  // with nothing to cover it, since #menu is hidden here too.
  // Chat stays with you in the Map Editor and Try Map (Enter to type).
  game.chatPanel.style.display = 'flex'
  document.body.classList.add('build-mode-on')
  // The weather overlays start hidden; the Map Editor's own weather
  // (BuildSky.js) switches them on once it's open.
  if (game.rainOverlayEl) game.rainOverlayEl.style.display = 'none'
  if (game.rainOverlayHardEl) game.rainOverlayHardEl.style.display = 'none'
  if (game.snowOverlayEl) game.snowOverlayEl.style.display = 'none'
  if (game.snowOverlayHardEl) game.snowOverlayHardEl.style.display = 'none'
  // Exit/Save/Export/Import etc. now live inside #build-menu, which
  // BuildMode.js's own enter()/exit() shows/hides (see toggleMenu) -
  // same pattern already used for its hotbar/slot-picker/tool buttons,
  // nothing left for Game.js to individually toggle here.
  // No auto requestPointerLock() here any more - the mouse used to get
  // captured the instant Build Mode opened, before the player had even
  // gotten oriented. It now starts free; clicking into the viewport
  // acquires it (see BuildMode.js's _onPointerDown), and Escape releases
  // it again at any time (see _onKeyDownPicker).
  if (game._shopTryOn) game._endShopTryOn(false)
  game.menu.style.display = 'none'
  const current = game.buildMode.activeSlot
  const slot = map === 'map3' ? 'map3' : map === 'map2' && current === 'map3' ? 0 : undefined
  game.buildMode.enter({ slot })
  // Map 1's open world grows new land every game (OpenWorld.js) - the
  // same land for everyone on a server, made from its id, and the same land
  // again for a run saved from the pause menu (BuildSurvival.saveRun).
  // (BuildSurvival through the loaded editor - BuildMode.js loads lazily.)
  const savedSeed = play && !server && !replay ? game.buildMode.survival?.constructor.savedRun?.()?.seed : null
  // A game made joinable with Invite Friends carries its own world (seed,
  // and the World Map mode's Earth) - see api/_lib/servers.js cleanWorld.
  if (server?.world?.earth || replay?.world?.earth) game.buildMode.world?.setEarth(true)
  game.buildMode.world?.reseed(replay?.world ? replay.world.seed : replay?.sid ? seedFromText(replay.sid) : server?.world ? server.world.seed : server?.serverId ? seedFromText(server.serverId) : savedSeed ?? undefined)
  // The 3D canvas isn't resized on the homepage (_onResize) - catch up now.
  if (game._sizeDirty) game._onResize()
  if (play && replay) game.buildMode.survival.start({ theater: replay })
  else if (play) game.buildMode.survival.start({ fromMenu: true, net: server ? new PlayNet(game, server) : null })
  game._applyRenderScale()
  if (play) openLand(game).catch(() => {}).then(() => game._fadeScreen(0))
  else game._fadeScreen(0)
  // A boss bar left over from a run would otherwise sit over the editor.
  // FPS readout in the top-left corner (the save slot buttons moved into
  // the Escape menu), shown whenever the gameplay one would be.
  game.fpsEl.style.left = '16px'
  game.fpsEl.style.top = '16px'
  game.fpsEl.style.transform = ''
  game.fpsEl.style.opacity = game.settings.hudFpsCounter ? '1' : '0'
  game._fpsFrameCount = 0
  game._fpsLastUpdate = performance.now()
  // Opening the editor builds every chunk - don't judge fps on that.
  game._editorResHoldUntil = performance.now() + 2000
}

// The land round you is built while the screen is still black, a slice per
// frame (BlockChunks.rush), so opening a game never freezes; the rest fills
// in, nearest first, right after. LAND_WAIT_MS: however slow, show it then.
const LAND_READY_BLOCKS = 40
const LAND_WAIT_MS = 8000
// ...but never with holes this close to you (a very weak computer).
const LAND_MUST_BLOCKS = 24
const LAND_REST_MS = 3000
async function openLand(game) {
  const bm = game.buildMode
  const chunks = bm._chunks
  if (!chunks) return
  chunks.rush(true)
  const stop = performance.now() + LAND_WAIT_MS
  const frame = () => new Promise((r) => requestAnimationFrame(r))
  do await frame()
  while (bm.survival?.active && performance.now() < stop && chunks.waitingNear(bm._chunkCells, bm.tryMode.pos.x, bm.tryMode.pos.z, LAND_READY_BLOCKS))
  if (bm.survival?.active) {
    chunks.finishNear(bm._chunkCells, bm.tryMode.pos.x, bm.tryMode.pos.z, LAND_MUST_BLOCKS)
    bm._shadowsDirty = true
  }
  chunks.rush(false, LAND_REST_MS)
  // The fps up to here says nothing about the device.
  game._editorResHoldUntil = performance.now() + LAND_REST_MS
  game._gfxSlow = 0
}

// Fades #play-fade (a black cover over everything) in (1) or out (0).
// Resolves once the fade has finished and the screen has painted, so
// work done after `await this._fadeScreen(1)` happens behind black. Fading
// out waits two frames first, so the map's first frame is already drawn.
export async function _fadeScreen(game, to, ms = PLAY_FADE_MS) {
  let el = document.getElementById('play-fade')
  if (!el) {
    el = document.createElement('div')
    el.id = 'play-fade'
    document.body.appendChild(el)
  }
  const frame = () => new Promise((r) => requestAnimationFrame((t) => r(t)))
  if (to) {
    // A tip on the black while a game loads (Settings > Gameplay > Game Tips).
    if (ms === PLAY_FADE_MS) fadeTip(el, game.settings, isFirstGame(game))
    else el.querySelector('.play-fade-tip')?.replaceChildren()
    el.style.transitionDuration = ms + 'ms'
    el.style.display = 'block'
    void el.offsetWidth
    el.classList.add('on')
    await new Promise((r) => setTimeout(r, ms))
    await frame()
    await frame()
    return
  }
  // Fading back in: slowly if the load was heavy or the first frames on
  // the map are still slow (it would stutter otherwise), quickly if not
  // (2026-10-12, "make it slowly fade in if it's lagging, if not just
  // make it fade in faster").
  const loadMs = performance.now() - (game._fadeStartedAt || performance.now())
  let last = await frame()
  let slowest = 0
  for (let i = 0; i < 4; i++) {
    const t = await frame()
    slowest = Math.max(slowest, t - last)
    last = t
  }
  const lagging = loadMs > FADE_LAG_LOAD_MS || slowest > FADE_LAG_FRAME_MS
  const inMs = lagging ? FADE_IN_SLOW_MS : FADE_IN_FAST_MS
  game._lastFadeIn = { loadMs: Math.round(loadMs), slowest: Math.round(slowest), inMs }
  el.style.transitionDuration = inMs + 'ms'
  el.classList.remove('on')
  setTimeout(() => {
    if (!el.classList.contains('on')) el.style.display = 'none'
  }, inMs)
}

// The run settings for a Map 1 run from the homepage: Game Mode's
// Difficulty / Game Modes / Challenges & Mutators, plus
// the Upgrades bought with Legacy Points (PlayRules.js).
export function _playConfig(game) {
  return {
    ...playConfig({
      difficulty: DIFFICULTY_PRESETS[game.settings.difficulty] || DIFFICULTY_PRESETS.normal,
      gameMode: game.settings.selectedGameMode,
      mutators: game.settings.mutators,
      purchased: game.metaProgress.purchased,
    }),
    // Read by achievements (what the run was played on).
    difficulty: game.settings.difficulty,
  }
}

export function _exitBuildMode(game) {
  game.buildMode.exit()
  // A pet tamed in that game can stand on the homepage now (HomePet.js).
  game._refreshHomePet?.()
  game._topBar?.hide()
  game.chatPanel.style.display = 'none'
  document.body.classList.remove('build-mode-on')
  game._applyRenderScale()
  game.fpsEl.style.left = '6px'
  game.fpsEl.style.top = '6px'
  game.fpsEl.style.transform = ''
  game.fpsEl.style.opacity = game.settings.homepageFpsCounter ? '1' : '0'
  document.exitPointerLock()
  // Defensive reset, not just un-suspending - a stray real jump/fall
  // velocity firing for real the instant _tick() resumes calling
  // game.player.update() again would be a jarring launch off the
  // homepage's own spawn point.
  game.menu.style.display = ''
  if (location.pathname === '/map-editor') history.pushState({}, '', '/')
  // Back on the homepage: a new personal best's confetti waits for this
  // (ProgressUI _updateBestStatsDisplay only fires it outside a game).
  game._updateBestStatsDisplay()
  // Back on the homepage - say so if a newer version was deployed.
  game._checkForUpdate()
  // What you did in that game (SessionRecap.js).
  game.sessionRecap?.showPending()
}

// Recommended Difficulty hint - only shown once a difficulty has at
// least MIN_RUNS_FOR_HINT runs logged (career-wide, never resets), so
// it never guesses off a single unlucky/lucky run. Flags the current
// difficulty specifically when its own death rate is high, nudging
// toward Normal rather than computing a full skill rating.
export function _updateRecommendedDifficultyHint(game) {
  if (!game.recommendedDifficultyHint) return
  const MIN_RUNS_FOR_HINT = 3
  const current = game.careerStats.difficultyStats[game.settings.difficulty]
  if (!current || current.runs < MIN_RUNS_FOR_HINT) {
    game.recommendedDifficultyHint.style.display = 'none'
    return
  }
  const deathRate = current.deaths / current.runs
  if (deathRate >= 0.8 && game.settings.difficulty !== 'easy') {
    game.recommendedDifficultyHint.textContent = t('recommendedDifficultyEasier')
    game.recommendedDifficultyHint.style.display = ''
  } else if (deathRate <= 0.2 && game.settings.difficulty !== 'apex') {
    game.recommendedDifficultyHint.textContent = t('recommendedDifficultyHarder')
    game.recommendedDifficultyHint.style.display = ''
  } else {
    game.recommendedDifficultyHint.style.display = 'none'
  }
}

// Every render of the main scene goes through here - the per-frame one in
// _tick and the portrait capture - so they
// all use the same path and therefore the same compiled shader variants
// (three.js compiles a separate variant of every material for rendering
// straight to the canvas vs. into a render target, since tone mapping/
// color space conversion happen in-shader only for the former; warming up
// one path and then playing on the other would compile every material
// again on the first frames of a run).
//
// The composer only earns its keep when a post effect is actually on.
// With bloom/AO/motion blur all off (the default - LOW_QUALITY_MODE keeps
// bloom off, AO and motion blur are opt-in), it still rendered the whole
// scene into an offscreen target and then copied that to the screen in a
// second fullscreen OutputPass - an extra full-resolution read+write every
// frame for an identical image, since rendering straight to the canvas
// applies the same toneMapping/outputColorSpace OutputPass exists to apply
// to an offscreen target.
// Nothing left for Auto Quality to give up and still under MIN_FPS in a
// game (2026-10-31, "smooth on weak devices"): after SLOW_SAMPLES slow
// half-seconds in a row-ish (a good one takes two back), the graphics
// level the game picked steps down one (never one the player picked, and
// never below Potato), with a note saying where to change it.
export const MIN_FPS = 30
const SLOW_SAMPLES = 40
const LOWER_HOLD_MS = 30000
// Really slow (under 25 or 20 fps): each sample counts for more and the next step
// comes sooner - 13 fps for half a minute is too long (2026-12-27).
const VERY_SLOW_MS = 50
const VERY_SLOW_COUNT = 5
const QUITE_SLOW_MS = 40
const QUITE_SLOW_COUNT = 3
const VERY_SLOW_HOLD_MS = 6000
// The page's own work takes this much of each frame: the processor is the
// slow part, and drawing fewer pixels only makes the picture blurry.
const CPU_BOUND = 0.7
export function _autoLowerGraphics(game, msPerFrame, now) {
  const s = game.settings
  if (msPerFrame < 1000 / MIN_FPS || !_canAutoLower(game) || now < (game._gfxLowerHold || 0)) return false
  const at = GRAPHICS_LEVELS.indexOf(s.graphicsLevel)
  const verySlow = msPerFrame > VERY_SLOW_MS
  game._gfxSlow = (game._gfxSlow || 0) + (verySlow ? VERY_SLOW_COUNT : msPerFrame > QUITE_SLOW_MS ? QUITE_SLOW_COUNT : 1)
  if (game._gfxSlow < SLOW_SAMPLES) return false
  game._gfxSlow = 0
  game._gfxLowerHold = now + (verySlow ? VERY_SLOW_HOLD_MS : LOWER_HOLD_MS)
  const level = GRAPHICS_LEVELS[at - 1]
  game._applyGraphicsLevel(level)
  s.graphicsLevelAuto = true
  saveSettings(s)
  // Quietly in the Training Ground: the note covered its tips (2026-11-27).
  if (!game.buildMode.survival.training && !game.buildMode.survival.goldFog) game.buildMode.survival._message?.(t('gfxAutoLowered', { level: t(`gfxLevel${level.charAt(0).toUpperCase()}${level.slice(1)}`) }), 5)
  return true
}

// In a game, on a level the game picked itself, with one below it.
function _canAutoLower(game) {
  const s = game.settings
  const auto = s.graphicsLevelAuto === true || (s.graphicsLevelAuto == null && s.graphicsLevel === game._deviceGraphicsLevel)
  return !!game.buildMode?.survival?.active && auto && GRAPHICS_LEVELS.indexOf(s.graphicsLevel) > 0
}

// Map editor auto resolution (Auto Quality setting) - holds 60 fps by
// giving up high-DPI extra pixels when frames run slow, and taking them
// back once there's headroom. Called every ~500ms with the average frame
// time. Steps down fast (one slow sample), steps up slowly (after 6 good
// samples, never within 20s of a step down), so it settles instead of
// bouncing.
export function _updateEditorResScale(game, msPerFrame, now, jsMs = 0) {
  if (!game.settings.autoQuality || now < (game._editorResHoldUntil || 0)) return
  const scale = game._editorResScale ?? 1
  // Slow = well over the frame time the player asked for (60 fps, or
  // their FPS Cap) - a 30 cap must not read as "too slow" forever.
  const targetMs = game.settings.fpsCap > 0 ? 1000 / game.settings.fpsCap : 1000 / 60
  // A step that wouldn't change the real pixel ratio (already at the
  // floor) is skipped entirely.
  const down = Math.max(0.25, scale - 0.125)
  // In Real Life keeps at least one pixel per screen pixel (2026-10-26,
  // Gaymi: it "gets kinda blurry") - it only gives up Retina sharpness.
  const floor = game.settings.graphicsLevel === 'irl' ? 1 : 0
  const canLower = scale > 0.25 && game._editorPixelRatio(down) < game._editorPixelRatio(scale) - 1e-3 && game._editorPixelRatio(down) >= floor - 1e-3
  // Sharpness first (2026-10-18, Gaymi: "the gameplay feels very blurry"):
  // a slow device draws less of the map before it drops any pixels, and
  // gets its pixels back before its view distance.
  if (msPerFrame > targetMs * 1.11) {
    game._editorResGood = 0
    if (game.buildMode.stepAutoView(-1)) {
      game._editorResHoldUntil = now + 2000
      game._editorResUpAfter = now + 20000
    } else if (canLower && !(jsMs > msPerFrame * CPU_BOUND && _canAutoLower(game))) {
      game._editorResScale = down
      game._editorResUpAfter = now + 20000
      // Draw straight away - a resize clears the canvas, and waiting for
      // the next frame would show one black frame.
      if (game._applyRenderScale()) game.buildMode.render()
    } else _autoLowerGraphics(game, msPerFrame, now)
  } else if (msPerFrame < targetMs * 1.05) {
    game._gfxSlow = Math.max(0, (game._gfxSlow || 0) - 2)
    game._editorResGood = (game._editorResGood || 0) + 1
    if (game._editorResGood >= 6 && now > (game._editorResUpAfter || 0)) {
      game._editorResGood = 0
      if (scale < 1) {
        game._editorResScale = Math.min(1, scale + 0.125)
        if (game._applyRenderScale()) game.buildMode.render()
        game._editorResUpAfter = now + 20000
      } else if (game.buildMode.stepAutoView(1)) {
        game._editorResUpAfter = now + 20000
      }
    }
  } else {
    game._editorResGood = 0
  }
}
