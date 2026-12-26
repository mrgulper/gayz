import './game/ThreeFixes.js'
import './style.css'
import './shop.css'
import './play-pause.css'
import './theme-clean.css'
import './play-biome.css'
import './play-learn.css'
import './offline.css'
import './brand.css'
import './consoleBridge.js'
import { Game } from './game/Game.js'
import { preBootCloudSync } from './game/CloudPreBoot.js'
import { reloadBindings } from './game/Keybinds.js'
import { applyUiTheme } from './game/CleanTheme.js'
import { startMenuRain } from './game/MenuRain.js'
import { startMenuWater } from './game/MenuWater.js'
import { preloadWeaponModels } from './game/Viewmodels.js'
import { installOfflineGuards, registerServiceWorker } from './game/Offline.js'
import { listenForInstall } from './game/InstallApp.js'
import { startLiveConfig } from './game/LiveConfig.js'
import { initPausedModes } from './game/PausedModes.js'
import { startPlayStats } from './game/PlayStats.js'
import { startPlayerVoice } from './game/PlayerVoice.js'
import { bindHallOfFame } from './game/HallOfFame.js'
import { bindRoles } from './game/Roles.js'
import { bindStaffPage } from './game/StaffPage.js'
import { loadLanguage } from './game/i18n.js'

// The saved language (Mandarin/Hindi/Spanish are their own files now - see
// i18n.js) starts downloading straight away, and again after the cloud pull
// in case that brought a different one from another device.
function savedLanguage() {
  try { return JSON.parse(localStorage.getItem('gayz-settings') || 'null')?.language || 'en' } catch { return 'en' }
}

// The homepage rain and the moving water on the road start straight away -
// they need nothing from the game.
startMenuRain(document.getElementById('menu-bg-rain'))
startMenuWater(document.getElementById('menu-bg-water'))

// The gun models (Try Map holds one, Inventory > Weapons draws them) start
// downloading now but the game no longer waits for them (2026-10-27: ~4 MB
// kept the homepage unclickable for seconds on a phone connection) -
// WeaponCatalog swaps them in when they arrive.
preloadWeaponModels()
// The test site (TestSite.js) lets people in first. `__TEST_SITE__` is false
// in the real game, so none of it is even in that build.
const testSite = __TEST_SITE__ ? import('./game/TestSite.js') : null
const letIn = testSite ? testSite.then((m) => m.enterTestSite()) : Promise.resolve()
Promise.all([
  // Pulls this account's cloud save into localStorage before anything
  // reads it, so another device's progress never needs a reload to show
  // up (see CloudPreBoot.js). Never rejects; capped at a few seconds.
  letIn.then(preBootCloudSync).then(() => loadLanguage(savedLanguage())),
  loadLanguage(savedLanguage()),
]).finally(() => {
  // No blocking full-page loading screen anymore (there used to be one
  // here, masking both the asset preload above and a ~10-frame GPU-
  // warmup stall after construction - see git history if that's ever
  // needed again). The homepage's own static HTML/CSS now paints
  // immediately on page load instead of being hidden behind an overlay;
  // it just isn't interactive yet until this Promise.all resolves and
  // Game() finishes constructing, same as any ordinary page where
  // JS attaches behavior after the markup is already visible. The
  // tradeoff: the GPU-warmup stall this used to mask is no longer
  // hidden - a real, brief freeze may be visible right after the page
  // becomes interactive, on slower hardware especially.
  reloadBindings()
  // The pre-boot pull may have just brought this account's theme in from
  // another device - switch before the game paints anything else.
  try {
    const settings = JSON.parse(localStorage.getItem('gayz-settings') || 'null')
    applyUiTheme(settings)
  } catch { /* unreadable settings - keep the early script's choice */ }
  const game = new Game()
  installOfflineGuards(game)
  listenForInstall()
  // The banner, event switches and bans (LiveConfig.js).
  startLiveConfig(game)
  initPausedModes(game)
  // Anonymous play counts (PlayStats.js).
  startPlayStats(game)
  // Feedback box, polls and error reports (PlayerVoice.js).
  startPlayerVoice(game)
  // The Hall of Fame (homepage link + General tab).
  bindHallOfFame(game)
  // Role badges beside names, and the Staff page (Roles.js, StaffPage.js).
  bindRoles(game)
  bindStaffPage(game)
  testSite?.then((m) => m.startTestSite(game))
})

// Keeps the whole game on the device so it plays with no internet
// (Offline.js, src/sw.js).
registerServiceWorker()
