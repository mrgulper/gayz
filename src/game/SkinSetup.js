// Skin setup (moved out of Game.js, 2026-12-01): putting the player's saved,
// default or imported skin on the menu character, and the Design a Skin page's
// messages.
import * as GalleryUI from './GalleryUI.js'
import { SKIN_DESIGNER_ORIGIN } from './Game.js'
import { DEFAULT_SKIN_DATA_URL, loadSkinTexture } from './MenuAvatar3D.js'
import { saveSettings } from './SettingsStore.js'

// Restores a previously-uploaded skin on page load - async (image
// decode), so the avatar briefly shows the default character first,
// same as any other image that takes a moment to load in.
export async function _applyStoredSkin(game) {
  let skin
  try {
    skin = await loadSkinTexture(game.settings.customSkinDataUrl)
  } catch {
    // Corrupted/unreadable stored data - fall back to default rather
    // than getting stuck, and stop treating it as set so game doesn't
    // retry forever on every future load.
    game.settings.customSkinDataUrl = null
    saveSettings(game.settings)
    return
  }
  if (game._menuAvatar3D) game._menuAvatar3D.setSkin(skin)
  game._updateMenuAvatarPhoto(skin)
}

// The actual default look for every player who hasn't uploaded their
// own skin - a real skin file (public/images/default-skin.png), not
// the old hand-guessed flat-color character. That flat-color builder
// (see MenuAvatar3D.js's buildCharacter with no skin argument) still
// renders first and stays as the fallback if this fails to load, same
// "briefly shows default, then swaps in" pattern as an uploaded skin.
export async function _applyDefaultBundledSkin(game) {
  let skin
  try {
    // Embedded data URL, not a '/images/default-skin.png' network fetch -
    // no request round trip means game resolves within a frame or two
    // instead of tens/hundreds of ms, closing most of the gap where the
    // old flat-color placeholder used to be visible on reload (the rest
    // is covered by MenuAvatar3D's own hide-until-revealed canvas).
    skin = await loadSkinTexture(DEFAULT_SKIN_DATA_URL)
  } catch {
    if (game._menuAvatar3D) game._menuAvatar3D.reveal()
    return
  }
  if (game._menuAvatar3D) game._menuAvatar3D.setSkin(skin)
  game._updateMenuAvatarPhoto(skin)
}

// Reads a ?importskin=<base64 PNG, no data: prefix> param - the Tazbot.io
// Character Skin Designer tool's "Send to Tazbot.io" button builds this link
// so a custom skin can be applied without a manual download+upload round
// trip. loadSkinTexture() itself is the validation step here (rejects
// anything that isn't a real decodable image), not a hand-rolled check -
// same untrusted-URL-input caution as any other link parameter, just
// async since image decoding is.
export function _checkImportSkinCode(game) {
  const raw = new URLSearchParams(location.search).get('importskin')
  if (!raw) return
  // decodeURIComponent here is redundant - URLSearchParams.get() already
  // decodes the param - but harmless on its own (a clean base64 string
  // has no % in it for game to act on). Kept rather than pulled, since a
  // real, separately-confirmed bug (see the dataUrl note below) was
  // initially mistaken for game on first read - worth a name to warn the
  // next person off going down that same dead end again.
  const raw2 = decodeURIComponent(raw)
  const dataUrl = `data:image/png;base64,${raw2}`
  game._applyImportedSkin(dataUrl).finally(() => {
    // One-shot - strip the (very long) param so a refresh doesn't try to
    // re-apply it and so the URL bar doesn't stay full of base64 forever.
    const clean = new URL(location.href)
    clean.searchParams.delete('importskin')
    history.replaceState(null, '', clean)
  })
}

// "Send to Tazbot.io" inside the embedded Skin Designer posts the skin here
// instead of opening a second game tab - that second tab was how skins
// got lost on phones (the original tab, still holding the old settings,
// saved over the new skin when you went back to it). Only accepted from
// our own designer iframe; loadSkinTexture() still validates the image.
export function _bindSkinDesignerMessages(game) {
  window.addEventListener('message', (event) => {
    if (event.origin !== SKIN_DESIGNER_ORIGIN) return
    if (!game.skindesignerFrame || event.source !== game.skindesignerFrame.contentWindow) return
    const data = event.data
    // Design a Skin's Post to Gallery (2026-10-13).
    if (data && data.type === 'gayz-gallery-skin' && typeof data.dataUrl === 'string' && data.dataUrl.length <= 1500000) {
      game._closeSkinDesignerPanel()
      GalleryUI.startSkinPost(game, data.dataUrl, typeof data.name === 'string' ? data.name : '')
      return
    }
    if (!data || data.type !== 'gayz-import-skin' || typeof data.dataUrl !== 'string') return
    // HD skins (up to 1024 wide, 16x) are bigger files than 64-wide ones.
    if (!data.dataUrl.startsWith('data:image/png;base64,') || data.dataUrl.length > 1500000) return
    game._closeSkinDesignerPanel()
    game._applyImportedSkin(data.dataUrl)
  })
}
