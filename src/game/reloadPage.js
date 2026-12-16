// A reload the game itself asks for. Sets a flag first so Game.js's
// "Leave site?" warning (shown while a game is being played) stays quiet.
export function reloadPage() {
  window.__gayzSelfReload = true
  window.location.reload()
}
